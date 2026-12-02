// Прозоре поблокове потокове шифрування файлів та чутливих полів розумного простору Хмари (MRCF1, CLOUD-002, міграція 0349).
// Transparante stromende blokversleuteling van bestanden en gevoelige velden in Mijn Ruimte Cloud (MRCF1, CLOUD-002, migratie 0349).
//
// БУДОВА КОНТЕЙНЕРА MRCF1 НА ДИСКУ:
//   • [0..7]     8 байтів сигнатури: "MRCF1\0\x01\0" (0x4d 0x52 0x43 0x46 0x31 0x00 0x01 0x00)
//   • [8..11]    uint32BE розмір відкритого блоку (1 048 576 байтів = 1 МіБ)
//   • [12..19]   uint64BE справжня довжина відкритого файла в байтах (origineleBytes)
//   • [20..51]   32 байти випадкової солі конкретного об'єкта (bestandZout)
//   • [52..53]   uint16BE довжина UTF-8 рядка конверта ключа файла (fdekOmslag, <= 456 байтів)
//   • [54..511]  UTF-8 рядок конверта fdekOmslag ('dek1.…' під особистим DEK або 'v1.…' під серверним ключем) + нульове доповнення до 512 байтів
//   • Далі фрейми по 1 МіБ: [12 байтів випадкового IV][16 байтів тегу AES-256-GCM][шифротекст блоку]
//     AAD кожного фрейму: `mrcf1-blok|<bestandZoutHex>|<blokIndex>|<isLaatste:0|1>`.
//     Завдяки незмінній солі об'єкта у фреймах атомарне перенесення файла між просторами або повторне шифрування під новий DEK
//     перезаписує лише 512-байтовий заголовок за O(1) часу без переписування гігабайтних файлів.

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdir, open, rename, rm, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { db, envKey32, error, json, openWithEnvKey, sealWithEnvKey, storage } from '../server/platform';
import { resolveStoragePath } from '../server/platform/opslag';
import { appRolActief, getPool } from '../server/platform/pg';
import { alsSysteem, huidigeContext, isAlleenLezen } from '../server/platform/context';
import type { RouterResponse } from '../server/platform/router';
import { hoortBij, ladeFilter, type Lade } from '../shared/ruimte-scheiding';
import {
  CLOUD_OPSLAG_KLUIS_TABEL,
  SLEUTEL_GESLOTEN_CODE,
  isDekEnvelop,
  isServerEnvelop,
} from '../shared/sleutelkluis';
import {
  SleutelkluisFout,
  herversleutelEnvelop,
  isGeslotenFout,
  isIngeschakeld,
  journaalTellen,
  kluisStand,
  ontzegel,
  ontzegelMetDek,
  registreerHerversleutelaar,
  sleutelOpen,
  verzegel,
  verzegelMetDek,
  type KluisLade,
} from './sleutelkluis';

export const MRCF_MAGIE = Buffer.from([0x4d, 0x52, 0x43, 0x46, 0x31, 0x00, 0x01, 0x00]);
export const MRCF_KOP_BYTES = 512;
export const MRCF_BLOK_KLARE_BYTES = 1024 * 1024; // 1 МіБ відкритих даних на фрейм
export const MRCF_IV_BYTES = 12;
export const MRCF_TAG_BYTES = 16;
export const MRCF_FRAME_OVERHEAD = MRCF_IV_BYTES + MRCF_TAG_BYTES; // 28 байтів на фрейм
export const MRCF_FRAME_BYTES = MRCF_BLOK_KLARE_BYTES + MRCF_FRAME_OVERHEAD;
const MAX_OMSLAG_BYTES = MRCF_KOP_BYTES - 54;

const SERVER_SLEUTEL_KANDIDATEN = [
  'SLEUTELKLUIS_SLEUTEL_V1',
  'CLOUD_WEBDAV_SLEUTEL_V1',
  'TOTP_ENCRYPTION_KEY_V1',
] as const;

function kiesServerSleutelNaam(): string | null {
  for (const naam of SERVER_SLEUTEL_KANDIDATEN) {
    if (envKey32(naam)) return naam;
  }
  return null;
}

function lokaalOntwikkelSleutel(): Buffer {
  return createHash('sha256')
    .update(`mijn-ruimte-cloud-mrcf1-lokaal:${process.env.SESSION_PEPPER || 'ontwikkel'}`)
    .digest();
}

function verzegelServerTerugval(klareTekst: string, aad: string): string {
  const envNaam = kiesServerSleutelNaam();
  if (envNaam) return sealWithEnvKey(envNaam, klareTekst, aad);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CLOUD_SLEUTEL_ONTBREEKT');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', lokaalOntwikkelSleutel(), iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(klareTekst, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `lok1.${iv.toString('base64url')}.${ct.toString('base64url')}.${tag.toString('base64url')}`;
}

function ontzegelServerTerugval(envelop: string, aad: string): string {
  if (envelop.startsWith('lok1.')) {
    if (process.env.NODE_ENV === 'production') throw new Error('CLOUD_SLEUTEL_ONTBREEKT');
    const [, ivB64, ctB64, tagB64, extra] = envelop.split('.');
    if (!ivB64 || ctB64 === undefined || !tagB64 || extra !== undefined) {
      throw new Error('CLOUD_OMSLAG_ONGELDIG');
    }
    const decipher = createDecipheriv('aes-256-gcm', lokaalOntwikkelSleutel(), Buffer.from(ivB64, 'base64url'));
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]).toString('utf8');
  }
  for (const naam of SERVER_SLEUTEL_KANDIDATEN) {
    if (!envKey32(naam)) continue;
    try {
      return openWithEnvKey(naam, envelop, aad);
    } catch {
      // Перевіряємо наступний можливий серверний ключ із переліку
    }
  }
  throw new Error('CLOUD_OMSLAG_NIET_TE_OPENEN');
}

const nulBuffer = (b: Buffer | null | undefined): void => {
  if (b) {
    try { b.fill(0); } catch { /* буфер вже порожній */ }
  }
};

export const fdekOmslagAad = (lade: KluisLade, bestandZoutHex: string): string =>
  `cloud-fdek-v1|${lade.userId}|${lade.ruimte === 'technisch' ? 'technisch' : 'prive'}|${bestandZoutHex}`;

export const mrcfBlokAad = (bestandZoutHex: string, blokIndex: number, isLaatste: boolean): string =>
  `mrcf1-blok|${bestandZoutHex}|${blokIndex}|${isLaatste ? 1 : 0}`;

/** Точна верхня межа розміру файла на диску для заданої межі відкритих байтів (включно з 512-байтовим заголовком і всіма фреймами). */
export function mrcfSchijfGrens(maxKlareBytes: number): number {
  if (!Number.isFinite(maxKlareBytes) || maxKlareBytes <= 0) return MRCF_KOP_BYTES + MRCF_FRAME_OVERHEAD;
  const blokken = Math.max(1, Math.ceil(maxKlareBytes / MRCF_BLOK_KLARE_BYTES));
  return MRCF_KOP_BYTES + maxKlareBytes + blokken * MRCF_FRAME_OVERHEAD;
}

/** Перевіряє за першими 8 байтами, чи є буфер зашифрованим контейнером MRCF1. */
export function isMrcf1Buffer(buf: Uint8Array | Buffer | null | undefined): boolean {
  if (!buf || buf.length < MRCF_KOP_BYTES) return false;
  for (let i = 0; i < MRCF_MAGIE.length; i += 1) {
    if (buf[i] !== MRCF_MAGIE[i]) return false;
  }
  return true;
}

export type MrcfKopInfo = {
  blokGrootte: number;
  origineleBytes: number;
  bestandZout: Buffer;
  bestandZoutHex: string;
  fdekOmslag: string;
};

export function ontleedMrcf1Kop(kopBuf: Uint8Array | Buffer): MrcfKopInfo {
  const b = Buffer.isBuffer(kopBuf) ? kopBuf : Buffer.from(kopBuf.buffer, kopBuf.byteOffset, kopBuf.byteLength);
  if (!isMrcf1Buffer(b)) throw new Error('CLOUD_MRCF_KOP_ONGELDIG');
  const blokGrootte = b.readUInt32BE(8);
  const origBig = b.readBigUInt64BE(12);
  if (blokGrootte < 4096 || blokGrootte > 16 * 1024 * 1024) throw new Error('CLOUD_MRCF_BLOK_ONGELDIG');
  if (origBig > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('CLOUD_MRCF_GROOTTE_ONGELDIG');
  const origineleBytes = Number(origBig);
  const bestandZout = Buffer.from(b.subarray(20, 52));
  const omslagLen = b.readUInt16BE(52);
  if (omslagLen < 10 || omslagLen > MAX_OMSLAG_BYTES) throw new Error('CLOUD_MRCF_OMSLAG_ONGELDIG');
  const fdekOmslag = b.subarray(54, 54 + omslagLen).toString('utf8');
  return {
    blokGrootte,
    origineleBytes,
    bestandZout,
    bestandZoutHex: bestandZout.toString('hex'),
    fdekOmslag,
  };
}

export function bouwMrcf1Kop(origineleBytes: number, bestandZout: Buffer, fdekOmslag: string, blokGrootte = MRCF_BLOK_KLARE_BYTES): Buffer {
  if (bestandZout.length !== 32) throw new Error('CLOUD_MRCF_ZOUT_ONGELDIG');
  const omslagBytes = Buffer.from(fdekOmslag, 'utf8');
  if (omslagBytes.length < 10 || omslagBytes.length > MAX_OMSLAG_BYTES) {
    throw new Error('CLOUD_MRCF_OMSLAG_TE_LANG');
  }
  const kop = Buffer.alloc(MRCF_KOP_BYTES, 0);
  MRCF_MAGIE.copy(kop, 0);
  kop.writeUInt32BE(blokGrootte >>> 0, 8);
  kop.writeBigUInt64BE(BigInt(Math.max(0, Math.floor(origineleBytes))), 12);
  bestandZout.copy(kop, 20);
  kop.writeUInt16BE(omslagBytes.length, 52);
  omslagBytes.copy(kop, 54);
  return kop;
}

async function maakFdekOmslag(lade: KluisLade, fdek: Buffer, bestandZoutHex: string): Promise<string> {
  const aad = fdekOmslagAad(lade, bestandZoutHex);
  const fdekHex = fdek.toString('hex');
  if (await isIngeschakeld(lade)) {
    const dek = sleutelOpen(lade);
    if (!dek) throw new SleutelkluisFout(SLEUTEL_GESLOTEN_CODE, 423);
    return verzegelMetDek(dek, fdekHex, aad);
  }
  return verzegelServerTerugval(fdekHex, aad);
}

async function openFdekUitKop(lade: KluisLade, kop: MrcfKopInfo, voorafGeopendeFdek?: Buffer | null): Promise<Buffer> {
  if (voorafGeopendeFdek && voorafGeopendeFdek.length === 32) {
    return Buffer.from(voorafGeopendeFdek);
  }
  const aad = fdekOmslagAad(lade, kop.bestandZoutHex);
  if (isDekEnvelop(kop.fdekOmslag)) {
    const dek = sleutelOpen(lade);
    if (!dek) throw new SleutelkluisFout(SLEUTEL_GESLOTEN_CODE, 423);
    const hex = ontzegelMetDek(dek, kop.fdekOmslag, aad);
    if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('CLOUD_FDEK_BESCHADIGD');
    return Buffer.from(hex, 'hex');
  }
  const hex = ontzegelServerTerugval(kop.fdekOmslag, aad);
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('CLOUD_FDEK_BESCHADIGD');
  if (await isIngeschakeld(lade)) {
    journaalTellen(lade, 'app.cloud_bestanden_meta', 'serversleutel-gelezen');
  }
  return Buffer.from(hex, 'hex');
}

function versleutelBlok(fdek: Buffer, klareBytes: Uint8Array, bestandZoutHex: string, blokIndex: number, isLaatste: boolean): Buffer {
  const iv = randomBytes(MRCF_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', fdek, iv);
  cipher.setAAD(Buffer.from(mrcfBlokAad(bestandZoutHex, blokIndex, isLaatste), 'utf8'));
  const ct = Buffer.concat([cipher.update(klareBytes), cipher.final()]);
  const tag = cipher.getAuthTag();
  const uit = Buffer.allocUnsafe(MRCF_FRAME_OVERHEAD + ct.length);
  iv.copy(uit, 0);
  tag.copy(uit, MRCF_IV_BYTES);
  ct.copy(uit, MRCF_FRAME_OVERHEAD);
  return uit;
}

function ontsleutelBlok(fdek: Buffer, frameBytes: Uint8Array, bestandZoutHex: string, blokIndex: number, isLaatste: boolean): Buffer {
  if (frameBytes.length < MRCF_FRAME_OVERHEAD) throw new Error('CLOUD_MRCF_FRAME_TE_KORT');
  const buf = Buffer.isBuffer(frameBytes) ? frameBytes : Buffer.from(frameBytes.buffer, frameBytes.byteOffset, frameBytes.byteLength);
  const iv = buf.subarray(0, MRCF_IV_BYTES);
  const tag = buf.subarray(MRCF_IV_BYTES, MRCF_FRAME_OVERHEAD);
  const ct = buf.subarray(MRCF_FRAME_OVERHEAD);
  const decipher = createDecipheriv('aes-256-gcm', fdek, iv, { authTagLength: MRCF_TAG_BYTES });
  decipher.setAAD(Buffer.from(mrcfBlokAad(bestandZoutHex, blokIndex, isLaatste), 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

/** Складаємо буфер MRCF1 у пам'яті (для невеликих файлів <= 64 МіБ або порожніх файлів). */
export async function versleutelNaarMrcf1Buffer(
  lade: KluisLade,
  klareInhoud: Buffer,
): Promise<{ mrcfBuffer: Buffer; fdekOmslag: string; bestandZoutHex: string }> {
  const fdek = randomBytes(32);
  const bestandZout = randomBytes(32);
  const bestandZoutHex = bestandZout.toString('hex');
  try {
    const fdekOmslag = await maakFdekOmslag(lade, fdek, bestandZoutHex);
    const kop = bouwMrcf1Kop(klareInhoud.length, bestandZout, fdekOmslag);
    if (klareInhoud.length === 0) {
      return { mrcfBuffer: kop, fdekOmslag, bestandZoutHex };
    }
    const totaalBlokken = Math.ceil(klareInhoud.length / MRCF_BLOK_KLARE_BYTES);
    const frames: Buffer[] = [kop];
    for (let i = 0; i < totaalBlokken; i += 1) {
      const begin = i * MRCF_BLOK_KLARE_BYTES;
      const einde = Math.min(klareInhoud.length, begin + MRCF_BLOK_KLARE_BYTES);
      const isLaatste = i === totaalBlokken - 1;
      frames.push(versleutelBlok(fdek, klareInhoud.subarray(begin, einde), bestandZoutHex, i, isLaatste));
    }
    return { mrcfBuffer: Buffer.concat(frames), fdekOmslag, bestandZoutHex };
  } finally {
    nulBuffer(fdek);
  }
}

/** Записує буфер у сховище в зашифрованому контейнері MRCF1 (0 відкритих байтів на диску). */
export async function schrijfVersleuteldBufferNaarOpslag(
  lade: Lade,
  storagePath: string,
  klareInhoud: Buffer,
  ownerId: string,
): Promise<{ ok: boolean; fdekOmslag: string }> {
  const { mrcfBuffer, fdekOmslag } = await versleutelNaarMrcf1Buffer(lade, klareInhoud);
  // Завжди передаємо application/octet-stream до storage.write, щоб на диску гарантовано лежали сирі бінарні байти MRCF1.
  const [geschreven] = await storage.write([
    { path: storagePath, content: mrcfBuffer.toString('base64'), contentType: 'application/octet-stream', ownerId },
  ]);
  return { ok: Boolean(geschreven), fdekOmslag };
}

/**
 * Потоково шифрує файл будь-якого розміру (до 32 ГіБ) із тимчасового шляху `bronPad` у сховище без читання всього файла в пам'ять.
 */
export async function schrijfVersleuteldVanPadNaarOpslag(
  lade: Lade,
  bronPad: string,
  storagePath: string,
  ownerId: string,
): Promise<{ ok: boolean; fdekOmslag: string; origineleBytes: number }> {
  const bronStat = await stat(bronPad);
  const origineleBytes = bronStat.size;
  const fdek = randomBytes(32);
  const bestandZout = randomBytes(32);
  const bestandZoutHex = bestandZout.toString('hex');
  const versleuteldTmpPad = `${bronPad}.mrcf1-${randomBytes(6).toString('hex')}`;
  try {
    const fdekOmslag = await maakFdekOmslag(lade, fdek, bestandZoutHex);
    const kop = bouwMrcf1Kop(origineleBytes, bestandZout, fdekOmslag);
    await mkdir(path.dirname(versleuteldTmpPad), { recursive: true, mode: 0o700 });
    const uitFh = await open(versleuteldTmpPad, 'wx', 0o600);
    try {
      await uitFh.write(kop, 0, kop.length, 0);
      if (origineleBytes > 0) {
        const inFh = await open(bronPad, 'r');
        try {
          const leesBuf = Buffer.allocUnsafe(MRCF_BLOK_KLARE_BYTES);
          const totaalBlokken = Math.ceil(origineleBytes / MRCF_BLOK_KLARE_BYTES);
          let schrijfPos = MRCF_KOP_BYTES;
          for (let index = 0; index < totaalBlokken; index += 1) {
            const leesOffset = index * MRCF_BLOK_KLARE_BYTES;
            const verwacht = Math.min(MRCF_BLOK_KLARE_BYTES, origineleBytes - leesOffset);
            let gelezenTotaal = 0;
            while (gelezenTotaal < verwacht) {
              const { bytesRead } = await inFh.read(leesBuf, gelezenTotaal, verwacht - gelezenTotaal, leesOffset + gelezenTotaal);
              if (bytesRead <= 0) throw new Error('CLOUD_BRON_ONVOLLEDIG');
              gelezenTotaal += bytesRead;
            }
            const frame = versleutelBlok(fdek, leesBuf.subarray(0, verwacht), bestandZoutHex, index, index === totaalBlokken - 1);
            await uitFh.write(frame, 0, frame.length, schrijfPos);
            schrijfPos += frame.length;
          }
        } finally {
          await inFh.close();
        }
      }
    } finally {
      await uitFh.close();
    }
    const [geschreven] = await storage.writeVanPad([
      { path: storagePath, vanPad: versleuteldTmpPad, contentType: 'application/octet-stream', ownerId },
    ]);
    return { ok: Boolean(geschreven), fdekOmslag, origineleBytes };
  } finally {
    nulBuffer(fdek);
    await rm(versleuteldTmpPad, { force: true }).catch(() => undefined);
  }
}

/** Розшифровує буфер MRCF1 у пам'яті (або прозоро повертає нешифровані байти старого об'єкта). */
export async function ontsleutelCloudBuffer(
  lade: KluisLade,
  ruweBytes: Buffer | Uint8Array,
  opties: { voorafGeopendeFdek?: Buffer | null } = {},
): Promise<Buffer> {
  const b = Buffer.isBuffer(ruweBytes) ? ruweBytes : Buffer.from(ruweBytes.buffer, ruweBytes.byteOffset, ruweBytes.byteLength);
  if (!isMrcf1Buffer(b)) {
    if (b.length > 0 && (await isIngeschakeld(lade))) {
      journaalTellen(lade, 'app.cloud_bestanden_meta', 'serversleutel-gelezen');
    }
    return b;
  }
  const kop = ontleedMrcf1Kop(b.subarray(0, MRCF_KOP_BYTES));
  if (kop.origineleBytes === 0) {
    // Перевіряємо доступність ключа навіть для порожнього зашифрованого файла (чесний 423 при зачиненому сейфі)
    const fdekLeeg = await openFdekUitKop(lade, kop, opties.voorafGeopendeFdek);
    nulBuffer(fdekLeeg);
    return Buffer.alloc(0);
  }
  const totaalBlokken = Math.ceil(kop.origineleBytes / kop.blokGrootte);
  const verwachteSchijfGrootte = MRCF_KOP_BYTES + kop.origineleBytes + totaalBlokken * MRCF_FRAME_OVERHEAD;
  if (b.length < verwachteSchijfGrootte) throw new Error('CLOUD_MRCF_AFGEKAPT');
  const fdek = await openFdekUitKop(lade, kop, opties.voorafGeopendeFdek);
  try {
    const stukken: Buffer[] = [];
    let pos = MRCF_KOP_BYTES;
    for (let i = 0; i < totaalBlokken; i += 1) {
      const klareLen = Math.min(kop.blokGrootte, kop.origineleBytes - i * kop.blokGrootte);
      const frameLen = MRCF_FRAME_OVERHEAD + klareLen;
      const isLaatste = i === totaalBlokken - 1;
      stukken.push(ontsleutelBlok(fdek, b.subarray(pos, pos + frameLen), kop.bestandZoutHex, i, isLaatste));
      pos += frameLen;
    }
    const uit = Buffer.concat(stukken);
    if (uit.length !== kop.origineleBytes) throw new Error('CLOUD_MRCF_LENGTE_AFWIJKING');
    return uit;
  } finally {
    nulBuffer(fdek);
  }
}

export const ontsleutelMrcf1Buffer = ontsleutelCloudBuffer;

/**
 * Читає повний файл зі сховища з жорстким обмеженням `maxKlareBytes` ДО читання в пам'ять та прозоро розшифровує MRCF1.
 */
export async function leesVersleuteldVolledig(
  lade: Lade,
  storagePath: string,
  maxKlareBytes: number,
  opties: { eigenaar?: string; voorafGeopendeFdek?: Buffer | null } = {},
): Promise<{ data: Buffer; totaalBytes: number; versleuteld: boolean } | { teGroot: true; grootte?: number } | null> {
  let schijfGrens = maxKlareBytes;
  let voorafKopOrigineel: number | null = null;
  try {
    const volPad = resolveStoragePath(storagePath);
    const fh = await open(volPad, 'r');
    try {
      const proef = Buffer.alloc(MRCF_KOP_BYTES);
      const { bytesRead } = await fh.read(proef, 0, MRCF_KOP_BYTES, 0);
      if (bytesRead === MRCF_KOP_BYTES && isMrcf1Buffer(proef)) {
        const k = ontleedMrcf1Kop(proef);
        voorafKopOrigineel = k.origineleBytes;
        if (k.origineleBytes <= maxKlareBytes) {
          schijfGrens = Math.max(maxKlareBytes, mrcfSchijfGrens(k.origineleBytes));
        }
      }
    } finally {
      await fh.close();
    }
  } catch {
    // Якщо файла на диску немає — далі storage.read штатно поверне null
  }
  const [gelezen] = await storage.read([storagePath], { eigenaar: opties.eigenaar ?? lade.userId, maxBytes: schijfGrens });
  if (gelezen?.teGroot) return { teGroot: true, grootte: voorafKopOrigineel ?? gelezen.grootte };
  if (!gelezen || gelezen.content === null) return null;
  const ruw = Buffer.from(gelezen.content, 'base64');
  if (!isMrcf1Buffer(ruw)) {
    if (ruw.length > maxKlareBytes) return { teGroot: true, grootte: ruw.length };
    if (ruw.length > 0 && (await isIngeschakeld(lade))) {
      journaalTellen(lade, 'app.cloud_bestanden_meta', 'serversleutel-gelezen');
    }
    return { data: ruw, totaalBytes: ruw.length, versleuteld: false };
  }
  const kop = ontleedMrcf1Kop(ruw.subarray(0, MRCF_KOP_BYTES));
  if (kop.origineleBytes > maxKlareBytes) return { teGroot: true, grootte: kop.origineleBytes };
  const klaar = await ontsleutelCloudBuffer(lade, ruw, { voorafGeopendeFdek: opties.voorafGeopendeFdek });
  return { data: klaar, totaalBytes: kop.origineleBytes, versleuteld: true };
}

/**
 * Позиційне читання діапазону відкритих байтів `[offset, offset + lengte)` за O(lengte) без читання всього файла у пам'ять!
 * Працює як для зашифрованих контейнерів MRCF1 (до 32 ГіБ), так і для історичних нешифрованих файлів.
 */
export async function leesVersleuteldDeel(
  lade: Lade,
  storagePath: string,
  offset: number,
  lengte: number,
  opties: { eigenaar?: string; voorafGeopendeFdek?: Buffer | null } = {},
): Promise<{ data: Buffer; totaal: number; versleuteld: boolean } | null> {
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(lengte) || lengte < 1) return null;
  const kopDeel = await storage.leesDeel(storagePath, 0, MRCF_KOP_BYTES, { eigenaar: opties.eigenaar ?? lade.userId });
  if (!kopDeel) return null;
  if (!isMrcf1Buffer(kopDeel.data)) {
    const gewoon = await storage.leesDeel(storagePath, offset, lengte, { eigenaar: opties.eigenaar ?? lade.userId });
    if (!gewoon) return null;
    if (gewoon.data.length > 0 && (await isIngeschakeld(lade))) {
      journaalTellen(lade, 'app.cloud_bestanden_meta', 'serversleutel-gelezen');
    }
    return { ...gewoon, versleuteld: false };
  }
  const kop = ontleedMrcf1Kop(kopDeel.data);
  if (offset >= kop.origineleBytes) return null;
  const werkelijkeLengte = Math.min(lengte, kop.origineleBytes - offset);
  const eindExcl = offset + werkelijkeLengte;
  const totaalBlokken = Math.ceil(kop.origineleBytes / kop.blokGrootte);
  const eersteBlok = Math.floor(offset / kop.blokGrootte);
  const laatsteBlok = Math.floor((eindExcl - 1) / kop.blokGrootte);

  const fdek = await openFdekUitKop(lade, kop, opties.voorafGeopendeFdek);
  try {
    const volPad = resolveStoragePath(storagePath);
    const fh = await open(volPad, 'r');
    try {
      const stukken: Buffer[] = [];
      for (let b = eersteBlok; b <= laatsteBlok; b += 1) {
        const klareLen = Math.min(kop.blokGrootte, kop.origineleBytes - b * kop.blokGrootte);
        const frameLen = MRCF_FRAME_OVERHEAD + klareLen;
        const schijfPos = MRCF_KOP_BYTES + b * (kop.blokGrootte + MRCF_FRAME_OVERHEAD);
        const frameBuf = Buffer.allocUnsafe(frameLen);
        let gelezen = 0;
        while (gelezen < frameLen) {
          const { bytesRead } = await fh.read(frameBuf, gelezen, frameLen - gelezen, schijfPos + gelezen);
          if (bytesRead <= 0) throw new Error('CLOUD_MRCF_FRAME_AFGEKAPT');
          gelezen += bytesRead;
        }
        const blokKlaar = ontsleutelBlok(fdek, frameBuf, kop.bestandZoutHex, b, b === totaalBlokken - 1);
        const blokStart = b * kop.blokGrootte;
        const snijVan = Math.max(0, offset - blokStart);
        const snijTot = Math.min(blokKlaar.length, eindExcl - blokStart);
        stukken.push(blokKlaar.subarray(snijVan, snijTot));
      }
      return { data: Buffer.concat(stukken), totaal: kop.origineleBytes, versleuteld: true };
    } finally {
      await fh.close();
    }
  } finally {
    nulBuffer(fdek);
  }
}

// ------------------------------------------------------------------------------------------------ Спільний доступ при зачиненій Sleutelkluis (deel_fdek_zegel)
const deelBundelAad = (lade: Lade, koppelingId: string): string =>
  `cloud-deel-fdek-v1|${lade.userId}|${lade.ruimte}|${koppelingId}`;

/**
 * Під час створення або оновлення спільного посилання у відкритому сеансі власника формує запечатаний набір ключів FDEK
 * лише для конкретних дозволених шляхів цього посилання. Відкликання або видалення посилання назавжди знищує цей конверт.
 */
export async function maakDeelFdekZegel(
  lade: Lade,
  koppelingId: string,
  opslagPaden: string[],
): Promise<string> {
  const uniekePaden = [...new Set(opslagPaden.filter(Boolean))];
  if (!uniekePaden.length) return '';
  const kaart: Record<string, string> = {};
  for (const pad of uniekePaden) {
    const kopDeel = await storage.leesDeel(pad, 0, MRCF_KOP_BYTES, { eigenaar: lade.userId }).catch(() => null);
    if (!kopDeel || !isMrcf1Buffer(kopDeel.data)) continue;
    const kop = ontleedMrcf1Kop(kopDeel.data);
    const fdek = await openFdekUitKop(lade, kop);
    try {
      kaart[pad] = fdek.toString('base64url');
    } finally {
      nulBuffer(fdek);
    }
  }
  if (!Object.keys(kaart).length) return '';
  return verzegelServerTerugval(JSON.stringify(kaart), deelBundelAad(lade, koppelingId));
}

export function openDeelFdekKaart(
  eigenaarLade: Lade,
  koppelingId: string,
  deelFdekZegel: string,
): Map<string, Buffer> {
  const uit = new Map<string, Buffer>();
  if (!deelFdekZegel || !koppelingId) return uit;
  try {
    const jsonTekst = ontzegelServerTerugval(deelFdekZegel, deelBundelAad(eigenaarLade, koppelingId));
    const parsed = JSON.parse(jsonTekst) as Record<string, unknown>;
    for (const [pad, b64] of Object.entries(parsed || {})) {
      if (typeof b64 !== 'string') continue;
      const buf = Buffer.from(b64, 'base64url');
      if (buf.length === 32) uit.set(pad, buf);
    }
  } catch {
    // Пошкоджений або чужий конверт ніколи не відкривається
  }
  return uit;
}

export function wisDeelFdekKaart(kaart: Map<string, Buffer> | undefined): void {
  if (!kaart) return;
  for (const buf of kaart.values()) nulBuffer(buf);
  kaart.clear();
}

// ------------------------------------------------------------------------------------------------ Чутливі реляційні поля та 423 відповідь
export async function verzegelCloudVeld(lade: KluisLade, tabel: string, klareTekst: string, rijId: string, veld = ''): Promise<string> {
  const aad = `cloud-veld-v1|${tabel}|${lade.userId}|${lade.ruimte}|${rijId}|${veld}`;
  const envNaam = kiesServerSleutelNaam();
  if (envNaam || (await isIngeschakeld(lade))) {
    return verzegel(lade, tabel, klareTekst, aad, envNaam || 'TOTP_ENCRYPTION_KEY_V1');
  }
  return verzegelServerTerugval(klareTekst, aad);
}

export async function ontzegelCloudVeld(lade: KluisLade, tabel: string, envelop: string, rijId: string, veld = ''): Promise<string> {
  if (!envelop) return '';
  const aad = `cloud-veld-v1|${tabel}|${lade.userId}|${lade.ruimte}|${rijId}|${veld}`;
  const envNaam = kiesServerSleutelNaam();
  if (isDekEnvelop(envelop) || envNaam) {
    return ontzegel(lade, tabel, envelop, aad, envNaam || 'TOTP_ENCRYPTION_KEY_V1');
  }
  return ontzegelServerTerugval(envelop, aad);
}

export const verzegelCloudTekst = verzegelCloudVeld;
export const ontzegelCloudTekst = ontzegelCloudVeld;

export const isCloudSleutelGeslotenFout = (err: unknown): boolean => isGeslotenFout(err);

/** Канонічна двомовна відповідь HTTP 423 при зачиненому сховищі ключів користувача без розкриття чутливого вмісту. */
export function sleutelkluisGeslotenAntwoord(): RouterResponse {
  return json(
    {
      error: SLEUTEL_GESLOTEN_CODE,
      code: SLEUTEL_GESLOTEN_CODE,
      ontgrendelPad: '/instellingen/toegang#sleutelkluis',
      uitleg: {
        uk: 'Особисте сховище ключів у цьому сеансі зачинене. Розблокуйте його ключем доступу або кодом відновлення, щоб прочитати чи записати зашифровані матеріали Хмари.',
        nl: 'Uw persoonlijke sleutelkluis is in deze sessie gesloten. Ontgrendel haar met uw toegangssleutel of herstelcode om versleutelde Cloud-materialen te lezen of op te slaan.',
      },
    },
    423,
  );
}

export { kluisStand };

// ------------------------------------------------------------------------------------------------ Спільний SQL-помічник простору Хмари з RLS
export async function cloudSql<R extends Record<string, any> = Record<string, any>>(
  lade: Lade,
  sql: string,
  params: unknown[] = [],
  opties: { lezen?: boolean; alsSysteem?: boolean } = {},
): Promise<{ rows: R[]; rowCount: number | null }> {
  if (!opties.lezen && isAlleenLezen()) throw new Error('IMPERSONATIE_ALLEEN_LEZEN');
  if (opties.alsSysteem || !appRolActief()) {
    return getPool('systeem').query(sql, params);
  }
  const client = await getPool('app').connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.user_id', $1, true), set_config('app.ruimte', $2, true), set_config('app.service', 'cloud', true), set_config('app.route', $3, true)",
      [lade.userId, lade.ruimte, String(huidigeContext()?.route || '').slice(0, 200)],
    );
    if (huidigeContext()?.alleenLezen) await client.query('SET LOCAL transaction_read_only = on');
    const res = await client.query(sql, params);
    await client.query('COMMIT');
    return res as { rows: R[]; rowCount: number | null };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

// ------------------------------------------------------------------------------------------------ Перенесення заголовків MRCF1 між просторами (overdragen)
/**
 * Під час передавання замороженого технічного простору власникові сервера перепаковує лише 512-байтовий заголовок MRCF1
 * під новий `(naarLade.userId, naarLade.ruimte)` за O(1) часу, якщо конверт запечатаний серверним ключем.
 */
export async function herschrijfMrcfKopVoorOverdracht(
  storagePath: string,
  vanLade: Lade,
  naarLade: Lade,
): Promise<string | null> {
  try {
    const volPad = resolveStoragePath(storagePath);
    const fh = await open(volPad, 'r+');
    try {
      const kopBuf = Buffer.alloc(MRCF_KOP_BYTES);
      const { bytesRead } = await fh.read(kopBuf, 0, MRCF_KOP_BYTES, 0);
      if (bytesRead < MRCF_KOP_BYTES || !isMrcf1Buffer(kopBuf)) return null;
      const kop = ontleedMrcf1Kop(kopBuf);
      if (isDekEnvelop(kop.fdekOmslag)) {
        const vanDek = sleutelOpen(vanLade);
        if (!vanDek) return null;
        const fdekHex = ontzegelMetDek(vanDek, kop.fdekOmslag, fdekOmslagAad(vanLade, kop.bestandZoutHex));
        const fdek = Buffer.from(fdekHex, 'hex');
        try {
          const nieuwOmslag = await maakFdekOmslag(naarLade, fdek, kop.bestandZoutHex);
          const nieuweKop = bouwMrcf1Kop(kop.origineleBytes, kop.bestandZout, nieuwOmslag, kop.blokGrootte);
          await fh.write(nieuweKop, 0, MRCF_KOP_BYTES, 0);
          return nieuwOmslag;
        } finally {
          nulBuffer(fdek);
        }
      }
      const fdekHex = ontzegelServerTerugval(kop.fdekOmslag, fdekOmslagAad(vanLade, kop.bestandZoutHex));
      const fdek = Buffer.from(fdekHex, 'hex');
      try {
        const nieuwOmslag = await maakFdekOmslag(naarLade, fdek, kop.bestandZoutHex);
        const nieuweKop = bouwMrcf1Kop(kop.origineleBytes, kop.bestandZout, nieuwOmslag, kop.blokGrootte);
        await fh.write(nieuweKop, 0, MRCF_KOP_BYTES, 0);
        return nieuwOmslag;
      } finally {
        nulBuffer(fdek);
      }
    } finally {
      await fh.close();
    }
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------------------------ Повторне шифрування («Перешифрувати мої дані зараз»)
const isTabelOntbreekt = (err: unknown): boolean => (err as { code?: string } | null)?.code === '42P01';

async function herversleutelBestandOpSchijf(lade: KluisLade, dek: Buffer, pad: string): Promise<'al-dek' | 'herversleuteld' | 'overgeslagen'> {
  let volPad: string;
  try {
    volPad = resolveStoragePath(pad);
  } catch {
    return 'overgeslagen';
  }
  const st = await stat(volPad).catch(() => null);
  if (!st || !st.isFile()) return 'overgeslagen';

  if (st.size >= MRCF_KOP_BYTES) {
    const fh = await open(volPad, 'r+');
    try {
      const kopBuf = Buffer.alloc(MRCF_KOP_BYTES);
      const { bytesRead } = await fh.read(kopBuf, 0, MRCF_KOP_BYTES, 0);
      if (bytesRead === MRCF_KOP_BYTES && isMrcf1Buffer(kopBuf)) {
        const kop = ontleedMrcf1Kop(kopBuf);
        if (isDekEnvelop(kop.fdekOmslag)) return 'al-dek';
        const fdekHex = ontzegelServerTerugval(kop.fdekOmslag, fdekOmslagAad(lade, kop.bestandZoutHex));
        const nieuwOmslag = verzegelMetDek(dek, fdekHex, fdekOmslagAad(lade, kop.bestandZoutHex));
        const nieuweKop = bouwMrcf1Kop(kop.origineleBytes, kop.bestandZout, nieuwOmslag, kop.blokGrootte);
        await fh.write(nieuweKop, 0, MRCF_KOP_BYTES, 0);
        await getPool('systeem')
          .query('UPDATE app.cloud_bestanden_meta SET fdek_omslag = $1, versleuteld = true WHERE user_id = $2 AND ruimte = $3 AND opslag_pad = $4', [nieuwOmslag, lade.userId, lade.ruimte, pad])
          .catch(() => undefined);
        await getPool('systeem')
          .query('UPDATE app.cloud_versies SET fdek_omslag = $1, versleuteld = true WHERE user_id = $2 AND ruimte = $3 AND opslag_pad = $4', [nieuwOmslag, lade.userId, lade.ruimte, pad])
          .catch(() => undefined);
        return 'herversleuteld';
      }
    } finally {
      await fh.close();
    }
  }

  // Історичний нешифрований файл на диску: потоково шифруємо в MRCF1 прямо під DEK на тому самому шляху
  const fdek = randomBytes(32);
  const bestandZout = randomBytes(32);
  const bestandZoutHex = bestandZout.toString('hex');
  const tmpPad = path.join(path.dirname(volPad), `.tmp-mrcf-${randomBytes(8).toString('hex')}`);
  try {
    const fdekOmslag = verzegelMetDek(dek, fdek.toString('hex'), fdekOmslagAad(lade, bestandZoutHex));
    const kop = bouwMrcf1Kop(st.size, bestandZout, fdekOmslag);
    const uitFh = await open(tmpPad, 'wx', 0o640);
    try {
      await uitFh.write(kop, 0, kop.length, 0);
      if (st.size > 0) {
        const inFh = await open(volPad, 'r');
        try {
          const buf = Buffer.allocUnsafe(MRCF_BLOK_KLARE_BYTES);
          const totaalBlokken = Math.ceil(st.size / MRCF_BLOK_KLARE_BYTES);
          let pos = MRCF_KOP_BYTES;
          for (let i = 0; i < totaalBlokken; i += 1) {
            const len = Math.min(MRCF_BLOK_KLARE_BYTES, st.size - i * MRCF_BLOK_KLARE_BYTES);
            const { bytesRead } = await inFh.read(buf, 0, len, i * MRCF_BLOK_KLARE_BYTES);
            const frame = versleutelBlok(fdek, buf.subarray(0, bytesRead), bestandZoutHex, i, i === totaalBlokken - 1);
            await uitFh.write(frame, 0, frame.length, pos);
            pos += frame.length;
          }
        } finally {
          await inFh.close();
        }
      }
    } finally {
      await uitFh.close();
    }
    await rename(tmpPad, volPad);
    const nieuwStat = await stat(volPad);
    await getPool('systeem')
      .query('UPDATE app.storage_objects SET content_type = $2, size_bytes = $3, encoding = $4 WHERE path = $1', [pad, 'application/octet-stream', nieuwStat.size, 'base64'])
      .catch(() => undefined);
    await getPool('systeem')
      .query('UPDATE app.cloud_bestanden_meta SET fdek_omslag = $1, versleuteld = true WHERE user_id = $2 AND ruimte = $3 AND opslag_pad = $4', [fdekOmslag, lade.userId, lade.ruimte, pad])
      .catch(() => undefined);
    return 'herversleuteld';
  } catch (err) {
    await unlink(tmpPad).catch(() => undefined);
    throw err;
  } finally {
    nulBuffer(fdek);
  }
}

function herversleutelVeldWaarde(dek: Buffer, envelop: string, aad: string): string {
  if (!envelop || isDekEnvelop(envelop)) return envelop;
  const envNaam = kiesServerSleutelNaam();
  if (isServerEnvelop(envelop) && envNaam) {
    return herversleutelEnvelop(dek, envelop, aad, envNaam);
  }
  const klareTekst = ontzegelServerTerugval(envelop, aad);
  return verzegelMetDek(dek, klareTekst, aad);
}

// 1. Вміст файлів і попередніх версій хмари на диску (через канонічні ladeFilter + hoortBij на cloud_items_v1)
type CloudItemOpslagRij = { ownerUserId?: string; ruimte?: string; storagePath?: string; versies?: Array<{ pad?: string }> };
registreerHerversleutelaar(CLOUD_OPSLAG_KLUIS_TABEL, async (lade, dek) => {
  const sys = getPool('systeem');
  const echteLade: Lade = { userId: lade.userId, ruimte: lade.ruimte === 'technisch' ? 'technisch' : 'prive' };
  const paden = new Set<string>();
  const rijen = await alsSysteem(async () => {
    const uit: CloudItemOpslagRij[] = [];
    let token: string | undefined;
    do {
      const blad = await db.list<CloudItemOpslagRij>('cloud_items_v1', { filter: ladeFilter(echteLade), limit: 1000, ...(token ? { nextToken: token } : {}) });
      for (const r of blad.items) if (hoortBij(r, echteLade)) uit.push(r);
      token = blad.nextToken;
    } while (token && uit.length < 20_000);
    return uit;
  });
  for (const r of rijen) {
    if (r.storagePath) paden.add(String(r.storagePath));
    if (Array.isArray(r.versies)) {
      for (const v of r.versies) if (v?.pad) paden.add(String(v.pad));
    }
  }
  try {
    const rMeta = await sys.query('SELECT opslag_pad FROM app.cloud_bestanden_meta WHERE user_id = $1 AND ruimte = $2 AND opslag_pad <> \'\'', [lade.userId, lade.ruimte]);
    for (const r of rMeta.rows) paden.add(String(r.opslag_pad));
    const rVer = await sys.query('SELECT opslag_pad FROM app.cloud_versies WHERE user_id = $1 AND ruimte = $2 AND opslag_pad <> \'\'', [lade.userId, lade.ruimte]);
    for (const r of rVer.rows) paden.add(String(r.opslag_pad));
  } catch (err) {
    if (!isTabelOntbreekt(err)) throw err;
  }

  let gevonden = 0;
  let herversleuteld = 0;
  for (const pad of paden) {
    const status = await herversleutelBestandOpSchijf(lade, dek, pad);
    if (status === 'herversleuteld') {
      gevonden += 1;
      herversleuteld += 1;
    }
  }
  return { gevonden, herversleuteld };
});

// 2. Реляційні метадані файлів (fdek_omslag, verzegeld_kern)
registreerHerversleutelaar('app.cloud_bestanden_meta', async (lade, dek) => {
  try {
    const sys = getPool('systeem');
    const res = await sys.query(
      `SELECT id, opslag_pad, fdek_omslag, verzegeld_kern
         FROM app.cloud_bestanden_meta
        WHERE user_id = $1 AND ruimte = $2
          AND ((fdek_omslag <> '' AND fdek_omslag NOT LIKE 'dek1.%')
               OR (verzegeld_kern <> '' AND verzegeld_kern NOT LIKE 'dek1.%'))`,
      [lade.userId, lade.ruimte],
    );
    let herversleuteld = 0;
    for (const rij of res.rows) {
      let nieuwFdek = String(rij.fdek_omslag || '');
      if (nieuwFdek && !isDekEnvelop(nieuwFdek) && rij.opslag_pad) {
        await herversleutelBestandOpSchijf(lade, dek, String(rij.opslag_pad));
        const herlezen = await sys.query('SELECT fdek_omslag FROM app.cloud_bestanden_meta WHERE id = $1', [rij.id]);
        nieuwFdek = String(herlezen.rows[0]?.fdek_omslag || nieuwFdek);
      }
      const oudKern = String(rij.verzegeld_kern || '');
      const nieuwKern = oudKern && !isDekEnvelop(oudKern)
        ? herversleutelVeldWaarde(dek, oudKern, `cloud-veld-v1|app.cloud_bestanden_meta|${lade.userId}|${lade.ruimte}|${rij.id}|verzegeld_kern`)
        : oudKern;
      if (nieuwKern !== oudKern || isDekEnvelop(nieuwFdek)) {
        await sys.query('UPDATE app.cloud_bestanden_meta SET verzegeld_kern = $1 WHERE id = $2 AND user_id = $3 AND ruimte = $4', [nieuwKern, rij.id, lade.userId, lade.ruimte]);
        herversleuteld += 1;
      }
    }
    return { gevonden: res.rows.length, herversleuteld };
  } catch (err) {
    if (isTabelOntbreekt(err)) return { gevonden: 0, herversleuteld: 0 };
    throw err;
  }
});

// 3. Історія версій і чернетки автозбереження (fdek_omslag, verzegeld_concept)
registreerHerversleutelaar('app.cloud_versies', async (lade, dek) => {
  try {
    const sys = getPool('systeem');
    const res = await sys.query(
      `SELECT id::text AS id, opslag_pad, fdek_omslag, verzegeld_concept
         FROM app.cloud_versies
        WHERE user_id = $1 AND ruimte = $2
          AND ((fdek_omslag <> '' AND fdek_omslag NOT LIKE 'dek1.%')
               OR (verzegeld_concept <> '' AND verzegeld_concept NOT LIKE 'dek1.%'))`,
      [lade.userId, lade.ruimte],
    );
    let herversleuteld = 0;
    for (const rij of res.rows) {
      if (rij.fdek_omslag && !isDekEnvelop(rij.fdek_omslag) && rij.opslag_pad) {
        await herversleutelBestandOpSchijf(lade, dek, String(rij.opslag_pad));
      }
      const oudConcept = String(rij.verzegeld_concept || '');
      const nieuwConcept = oudConcept && !isDekEnvelop(oudConcept)
        ? herversleutelVeldWaarde(dek, oudConcept, `cloud-veld-v1|app.cloud_versies|${lade.userId}|${lade.ruimte}|${rij.id}|verzegeld_concept`)
        : oudConcept;
      if (nieuwConcept !== oudConcept) {
        await sys.query('UPDATE app.cloud_versies SET verzegeld_concept = $1 WHERE id = $2::uuid AND user_id = $3 AND ruimte = $4', [nieuwConcept, rij.id, lade.userId, lade.ruimte]);
      }
      herversleuteld += 1;
    }
    return { gevonden: res.rows.length, herversleuteld };
  } catch (err) {
    if (isTabelOntbreekt(err)) return { gevonden: 0, herversleuteld: 0 };
    throw err;
  }
});

// 4. Витягнуті чутливі реквізити розпізнавання (verzegeld_velden)
registreerHerversleutelaar('app.cloud_herkenning', async (lade, dek) => {
  try {
    const sys = getPool('systeem');
    const res = await sys.query(
      `SELECT bestand_id, verzegeld_velden
         FROM app.cloud_herkenning
        WHERE user_id = $1 AND ruimte = $2 AND verzegeld_velden <> '' AND verzegeld_velden NOT LIKE 'dek1.%'`,
      [lade.userId, lade.ruimte],
    );
    let herversleuteld = 0;
    for (const rij of res.rows) {
      const nieuw = herversleutelVeldWaarde(dek, String(rij.verzegeld_velden), `cloud-veld-v1|app.cloud_herkenning|${lade.userId}|${lade.ruimte}|${rij.bestand_id}|verzegeld_velden`);
      await sys.query('UPDATE app.cloud_herkenning SET verzegeld_velden = $1 WHERE bestand_id = $2 AND user_id = $3 AND ruimte = $4', [nieuw, rij.bestand_id, lade.userId, lade.ruimte]);
      herversleuteld += 1;
    }
    return { gevonden: res.rows.length, herversleuteld };
  } catch (err) {
    if (isTabelOntbreekt(err)) return { gevonden: 0, herversleuteld: 0 };
    throw err;
  }
});

// 5. Зашифровані підсумки й нотатки справ (verzegeld_inhoud)
registreerHerversleutelaar('app.cloud_zaken', async (lade, dek) => {
  try {
    const sys = getPool('systeem');
    const res = await sys.query(
      `SELECT id::text AS id, verzegeld_inhoud
         FROM app.cloud_zaken
        WHERE user_id = $1 AND ruimte = $2 AND verzegeld_inhoud <> '' AND verzegeld_inhoud NOT LIKE 'dek1.%'`,
      [lade.userId, lade.ruimte],
    );
    let herversleuteld = 0;
    for (const rij of res.rows) {
      const nieuw = herversleutelVeldWaarde(dek, String(rij.verzegeld_inhoud), `cloud-veld-v1|app.cloud_zaken|${lade.userId}|${lade.ruimte}|${rij.id}|verzegeld_inhoud`);
      await sys.query('UPDATE app.cloud_zaken SET verzegeld_inhoud = $1 WHERE id = $2::uuid AND user_id = $3 AND ruimte = $4', [nieuw, rij.id, lade.userId, lade.ruimte]);
      herversleuteld += 1;
    }
    return { gevonden: res.rows.length, herversleuteld };
  } catch (err) {
    if (isTabelOntbreekt(err)) return { gevonden: 0, herversleuteld: 0 };
    throw err;
  }
});

// 6. Зашифровані приватні коментарі (verzegeld_tekst)
registreerHerversleutelaar('app.cloud_opmerkingen', async (lade, dek) => {
  try {
    const sys = getPool('systeem');
    const res = await sys.query(
      `SELECT id::text AS id, verzegeld_tekst
         FROM app.cloud_opmerkingen
        WHERE user_id = $1 AND ruimte = $2 AND verzegeld_tekst <> '' AND verzegeld_tekst NOT LIKE 'dek1.%'`,
      [lade.userId, lade.ruimte],
    );
    let herversleuteld = 0;
    for (const rij of res.rows) {
      const nieuw = herversleutelVeldWaarde(dek, String(rij.verzegeld_tekst), `cloud-veld-v1|app.cloud_opmerkingen|${lade.userId}|${lade.ruimte}|${rij.id}|verzegeld_tekst`);
      await sys.query('UPDATE app.cloud_opmerkingen SET verzegeld_tekst = $1 WHERE id = $2::uuid AND user_id = $3 AND ruimte = $4', [nieuw, rij.id, lade.userId, lade.ruimte]);
      herversleuteld += 1;
    }
    return { gevonden: res.rows.length, herversleuteld };
  } catch (err) {
    if (isTabelOntbreekt(err)) return { gevonden: 0, herversleuteld: 0 };
    throw err;
  }
});

// 7. Облікові дані SFTP/NAS та персональні ключі зовнішніх служб (geheim_envelop)
registreerHerversleutelaar('app.cloud_sftp_koppelingen', async (lade, dek) => {
  try {
    const sys = getPool('systeem');
    const res = await sys.query(
      `SELECT id::text AS id, geheim_envelop
         FROM app.cloud_sftp_koppelingen
        WHERE user_id = $1 AND ruimte = $2 AND geheim_envelop <> '' AND geheim_envelop NOT LIKE 'dek1.%'`,
      [lade.userId, lade.ruimte],
    );
    let herversleuteld = 0;
    for (const rij of res.rows) {
      const nieuw = herversleutelVeldWaarde(dek, String(rij.geheim_envelop), `cloud-veld-v1|app.cloud_sftp_koppelingen|${lade.userId}|${lade.ruimte}|${rij.id}|geheim_envelop`);
      await sys.query('UPDATE app.cloud_sftp_koppelingen SET geheim_envelop = $1 WHERE id = $2::uuid AND user_id = $3 AND ruimte = $4', [nieuw, rij.id, lade.userId, lade.ruimte]);
      herversleuteld += 1;
    }
    return { gevonden: res.rows.length, herversleuteld };
  } catch (err) {
    if (isTabelOntbreekt(err)) return { gevonden: 0, herversleuteld: 0 };
    throw err;
  }
});

/**
 * Обчислює сліпі пошукові відбитки HMAC-SHA256 у межах (userId, ruimte) без збереження відкритих реквізитів у стовпцях індексу.
 */
export async function maakBlindeZoekTokens(lade: KluisLade, termen: readonly string[]): Promise<string[]> {
  const sleutel = envKey32('SLEUTELKLUIS_SLEUTEL_V1') ?? envKey32('RUIMTE_BINDING_SLEUTEL_V1');
  if (!sleutel) return [];
  const domeinSleutel = createHmac('sha256', sleutel)
    .update(`cloud-blind-v1|${lade.userId}|${lade.ruimte}`, 'utf8')
    .digest();
  const uniek = new Set<string>();
  for (const rauw of termen) {
    const schoon = String(rauw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (schoon.length < 2) continue;
    uniek.add(createHmac('sha256', domeinSleutel).update(schoon, 'utf8').digest('hex').slice(0, 32));
    for (const deel of schoon.split(/[\s,.;:/\\|()[\]{}<>+"'-]+/)) {
      if (deel.length >= 3) {
        uniek.add(createHmac('sha256', domeinSleutel).update(deel, 'utf8').digest('hex').slice(0, 32));
      }
    }
    if (uniek.size >= 64) break;
  }
  return [...uniek];
}

// Тримаємо посилання на error у модулі для сумісності експортів маршрутизатора
export const cloudVersleutelingFout = (code: string, status = 400): RouterResponse => error(code, status);
