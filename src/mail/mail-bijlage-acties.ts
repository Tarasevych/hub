// Спільні дії з вкладеннями пошти: надійне завантаження, вікно поверх усіх шарів, пересилання,
// додавання у відкритий/згорнутий композитор та структуроване перетягування (MAILGROEP-002).
import type { DragEvent as ReactDragEvent } from 'react';
import { leesBase64 } from '../../shared/bestand-lezen';
import type { MailAttachment } from '../MailBijlageVoorbeeld';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { loadMailAttachmentBlob } from '../mail-bijlage-lader';
import { api } from '../platform/client';
import { vensterBeheer } from '../platform/vensters';
import { mailGroepenWerkruimteBeheer } from './mail-groepen-werkruimte-staat';

export const MAIL_BIJLAGE_SLEEP_MIME = 'application/x-mijn-ruimte-mail-bijlage';
export const MAIL_BIJLAGE_NAAR_ANTWOORD_EVENT = 'mail:bijlage-naar-antwoord';
export const MAIL_OPSTEL_VOEG_BIJLAGE_EVENT = 'mail:compose-attach-existing';

export type MailBijlageSleepPayload = {
  accountId: string;
  cacheAccountId: string;
  messageId: string;
  item: MailAttachment;
  onderwerp?: string;
};

export type MailBijlageNaarAntwoordDetail = {
  doelSleutel?: string;
  vensterId?: string;
  groepId?: string;
  doel?: 'groep' | 'subgroep' | 'bericht' | 'allen';
  blob: Blob;
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export type MailBijlageOpstelItem = {
  id: string;
  filename: string;
  contentType: string;
  bytes: number;
  data: string;
  blob?: Blob;
};

type Taal = 'uk' | 'nl';

let actieveBijlageSleep: MailBijlageSleepPayload | null = null;
let opstelVensterOpenVlag = false;

export function zetOpstelVensterOpen(open: boolean): void {
  opstelVensterOpenVlag = Boolean(open);
}

export function isOpstelVensterOpen(): boolean {
  if (opstelVensterOpenVlag) return true;
  if (typeof document !== 'undefined') {
    return Boolean(document.querySelector('.mail-new-message, [data-dock-venster="mail-nieuw-bericht"]'));
  }
  return false;
}

export function zetActieveBijlageSleep(payload: MailBijlageSleepPayload | null): void {
  actieveBijlageSleep = payload;
  if (typeof document !== 'undefined') {
    if (payload) {
      document.documentElement.setAttribute('data-bijlage-sleep', 'actief');
    } else {
      document.documentElement.removeAttribute('data-bijlage-sleep');
    }
  }
}

export function leesActieveBijlageSleep(): MailBijlageSleepPayload | null {
  return actieveBijlageSleep;
}

export function normaliseerBijlageAccountId(accountId?: string): string {
  const s = String(accountId || '').trim();
  if (!s) return '';
  if (s.startsWith('google:')) return s.slice(7) || s;
  return s;
}

export function schrijfBijlageSleepGegevens(
  dt: DataTransfer | null | undefined,
  payload: MailBijlageSleepPayload,
): void {
  zetActieveBijlageSleep(payload);
  if (!dt) return;
  try {
    dt.effectAllowed = 'copyMove';
    dt.setData(MAIL_BIJLAGE_SLEEP_MIME, JSON.stringify(payload));
    dt.setData('text/plain', payload.item.filename || 'bijlage');
  } catch {
    // деякі переглядачі обмежують setData під час синтетичного тестування
  }
}

export function leesBijlageSleepGegevens(
  dt: DataTransfer | null | undefined,
): MailBijlageSleepPayload | null {
  if (dt) {
    try {
      const raw = dt.getData(MAIL_BIJLAGE_SLEEP_MIME);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MailBijlageSleepPayload>;
        if (parsed && parsed.messageId && parsed.item?.providerAttachmentId) {
          return {
            accountId: String(parsed.accountId || ''),
            cacheAccountId: String(parsed.cacheAccountId || parsed.accountId || ''),
            messageId: String(parsed.messageId),
            item: parsed.item,
            onderwerp: parsed.onderwerp ? String(parsed.onderwerp) : undefined,
          };
        }
      }
    } catch {
      // переходимо на пам’ять поточної вкладки
    }
  }
  return actieveBijlageSleep;
}

export function heeftBijlageSleepInDragEvent(
  e: Pick<ReactDragEvent<HTMLElement>, 'dataTransfer'> | DragEvent,
): boolean {
  if (actieveBijlageSleep) return true;
  const types = e.dataTransfer?.types;
  if (!types) return false;
  try {
    return Array.from(types).includes(MAIL_BIJLAGE_SLEEP_MIME);
  } catch {
    return false;
  }
}

export async function laadBijlageBlobVeilig(opts: {
  context: Record<string, string>;
  accountId: string;
  cacheAccountId?: string;
  messageId: string;
  item: MailAttachment;
}): Promise<{ blob: Blob; contentType: string; sizeBytes: number; filename: string }> {
  const aid = normaliseerBijlageAccountId(opts.accountId) || opts.accountId || 'default';
  const cid = opts.cacheAccountId || aid;
  const r = await loadMailAttachmentBlob({
    context: opts.context,
    accountId: aid,
    cacheAccountId: cid,
    messageId: opts.messageId,
    item: opts.item,
  });
  const contentType = String(
    (opts.item as MailAttachment & { mimeType?: string }).mimeType
      || opts.item.contentType
      || r.contentType
      || r.blob.type
      || 'application/octet-stream',
  );
  const typedBlob =
    r.blob.type === contentType
      ? r.blob
      : new Blob([r.blob], { type: contentType });
  return {
    blob: typedBlob,
    contentType,
    sizeBytes: r.sizeBytes || typedBlob.size,
    filename: opts.item.filename || 'bijlage',
  };
}

export function downloadBlobLokaal(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'bijlage';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function meldBijlageFout(taal: Taal, ukTekst: string, nlTekst: string): void {
  emitCanonicalNotice({
    text: taal === 'nl' ? nlTekst : ukTekst,
    kind: 'error',
    source: 'mail',
  });
}

function brengLaatsteBijlageVensterNaarVoren(): void {
  if (typeof document === 'undefined') return;
  const breng = () => {
    const alle = [...document.querySelectorAll<HTMLElement>('.venster.mail-bijlage-venster[data-venster]')];
    const laatste = alle[alle.length - 1];
    const id = laatste?.dataset.venster;
    if (id) vensterBeheer.naarVoren(id);
  };
  window.requestAnimationFrame(() => {
    breng();
    window.setTimeout(breng, 60);
  });
}

export async function openMailBijlageInVenster(opts: {
  context: Record<string, string>;
  accountId: string;
  cacheAccountId?: string;
  messageId: string;
  item: MailAttachment;
  taal?: Taal;
}): Promise<boolean> {
  const taal = opts.taal || 'uk';
  try {
    const r = await laadBijlageBlobVeilig(opts);
    window.dispatchEvent(
      new CustomEvent('mail:bijlage-venster', {
        detail: {
          blob: r.blob,
          filename: r.filename,
          contentType: r.contentType,
        },
      }),
    );
    brengLaatsteBijlageVensterNaarVoren();
    return true;
  } catch {
    meldBijlageFout(
      taal,
      `Не вдалося відкрити вкладення «${opts.item.filename}» в окремому вікні.`,
      `Kon bijlage ‘${opts.item.filename}’ niet in een apart venster openen.`,
    );
    return false;
  }
}

export type MailDoorstuurBijlageDetail = {
  blob: Blob;
  filename: string;
  contentType: string;
  subject: string;
  verbruikt?: boolean;
};

let wachtendeDoorstuurBijlage: MailDoorstuurBijlageDetail | null = null;

export function neemWachtendeDoorstuurBijlage(): MailDoorstuurBijlageDetail | null {
  const item = wachtendeDoorstuurBijlage;
  wachtendeDoorstuurBijlage = null;
  if (!item || item.verbruikt) return null;
  item.verbruikt = true;
  return item;
}

export async function stuurMailBijlageDoorAlsNieuwBericht(opts: {
  context: Record<string, string>;
  accountId: string;
  cacheAccountId?: string;
  messageId: string;
  item: MailAttachment;
  subject?: string;
  taal?: Taal;
}): Promise<boolean> {
  const taal = opts.taal || 'uk';
  try {
    const r = await laadBijlageBlobVeilig(opts);
    const detail: MailDoorstuurBijlageDetail = {
      blob: r.blob,
      filename: r.filename,
      contentType: r.contentType,
      subject: opts.subject || '',
      verbruikt: false,
    };
    wachtendeDoorstuurBijlage = detail;
    window.dispatchEvent(new CustomEvent('mail:open-compose'));
    window.dispatchEvent(new CustomEvent('mail:compose-with-attachment', { detail }));
    return true;
  } catch {
    meldBijlageFout(
      taal,
      `Не вдалося підготувати вкладення «${opts.item.filename}» для пересилання.`,
      `Kon bijlage ‘${opts.item.filename}’ niet voorbereiden om door te sturen.`,
    );
    return false;
  }
}

export async function voegMailBijlageToeAanOpenOpstel(opts: {
  context: Record<string, string>;
  accountId: string;
  cacheAccountId?: string;
  messageId: string;
  item: MailAttachment;
  taal?: Taal;
}): Promise<boolean> {
  const taal = opts.taal || 'uk';
  try {
    const r = await laadBijlageBlobVeilig(opts);
    window.dispatchEvent(
      new CustomEvent(MAIL_OPSTEL_VOEG_BIJLAGE_EVENT, {
        detail: {
          blob: r.blob,
          filename: r.filename,
          contentType: r.contentType,
        },
      }),
    );
    return true;
  } catch {
    meldBijlageFout(
      taal,
      `Не вдалося додати вкладення «${opts.item.filename}» до відкритого листа.`,
      `Kon bijlage ‘${opts.item.filename}’ niet aan het geopende bericht toevoegen.`,
    );
    return false;
  }
}

type WachtendAntwoordBijlage = MailBijlageNaarAntwoordDetail & { verbruikt?: boolean };
let wachtendeAntwoordBijlagen: WachtendAntwoordBijlage[] = [];

export function neemWachtendeBijlagenVoorAntwoord(
  match: (d: MailBijlageNaarAntwoordDetail) => boolean,
): WachtendAntwoordBijlage[] {
  const gevonden: WachtendAntwoordBijlage[] = [];
  wachtendeAntwoordBijlagen = wachtendeAntwoordBijlagen.filter((item) => {
    if (item.verbruikt) return false;
    if (match(item)) {
      item.verbruikt = true;
      gevonden.push(item);
      return false;
    }
    return true;
  });
  return gevonden;
}

export async function stuurMailBijlageNaarVensterOfGroep(opts: {
  context: Record<string, string>;
  accountId: string;
  cacheAccountId?: string;
  messageId: string;
  item: MailAttachment;
  doelSleutel?: string;
  vensterId?: string;
  groepId?: string;
  doel?: 'groep' | 'subgroep' | 'bericht' | 'allen';
  taal?: Taal;
}): Promise<boolean> {
  const taal = opts.taal || 'uk';
  try {
    if (opts.vensterId) {
      mailGroepenWerkruimteBeheer.herstelVenster(opts.vensterId);
      mailGroepenWerkruimteBeheer.zetVensterIngeklapt(opts.vensterId, false);
    }
    const r = await laadBijlageBlobVeilig(opts);
    const entry: WachtendAntwoordBijlage = {
      doelSleutel: opts.doelSleutel,
      vensterId: opts.vensterId,
      groepId: opts.groepId,
      doel: opts.doel,
      blob: r.blob,
      filename: r.filename,
      contentType: r.contentType,
      sizeBytes: r.sizeBytes,
      verbruikt: false,
    };
    wachtendeAntwoordBijlagen = [...wachtendeAntwoordBijlagen.filter((x) => !x.verbruikt), entry].slice(-10);
    window.dispatchEvent(new CustomEvent(MAIL_BIJLAGE_NAAR_ANTWOORD_EVENT, { detail: entry }));
    window.setTimeout(() => {
      if (!entry.verbruikt) {
        window.dispatchEvent(new CustomEvent(MAIL_BIJLAGE_NAAR_ANTWOORD_EVENT, { detail: entry }));
      }
    }, 40);
    return true;
  } catch {
    meldBijlageFout(
      taal,
      `Не вдалося прикріпити «${opts.item.filename}» до вибраної відповіді.`,
      `Kon ‘${opts.item.filename}’ niet aan het geselecteerde antwoord toevoegen.`,
    );
    return false;
  }
}

// Чистий JS SHA-256 на випадок відсутності crypto.subtle (наприклад, під file://)
function sha256FallbackHex(data: Uint8Array): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLenHi = Math.floor((data.length * 8) / 0x100000000);
  const bitLenLo = (data.length * 8) >>> 0;
  const padLen = ((data.length + 8) & ~63) + 64;
  const padded = new Uint8Array(padLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padLen - 8, bitLenHi, false);
  dv.setUint32(padLen - 4, bitLenLo, false);
  const W = new Uint32Array(64);
  const ror = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < padLen; i += 64) {
    for (let t = 0; t < 16; t += 1) W[t] = dv.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t += 1) {
      const s0 = ror(W[t - 15], 7) ^ ror(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = ror(W[t - 2], 17) ^ ror(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t += 1) {
      const S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map((v) => v.toString(16).padStart(8, '0')).join('');
}

async function berekenSha256Hex(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // переходимо на резервну реалізацію
    }
  }
  return sha256FallbackHex(bytes);
}

export async function laadRawMailEmlBlob(opts: {
  context: Record<string, string>;
  accountId: string;
  messageId: string;
  filename: string;
}): Promise<{ blob: Blob; contentType: string; sizeBytes: number; filename: string }> {
  const aid = normaliseerBijlageAccountId(opts.accountId) || opts.accountId || 'default';
  const parts: BlobPart[] = [];
  const chunkSize = 1024 * 1024;
  let offset = 0;
  let total = 0;
  for (;;) {
    const r = await api.post('/api/owner/mail/google-suite/message/raw', {
      ...opts.context,
      accountId: aid,
      messageId: opts.messageId,
      offset,
      length: chunkSize,
    });
    const d = (r.data || {}) as { data?: string; totalBytes?: number; sizeBytes?: number; nextOffset?: number; done?: boolean };
    const raw = String(d.data || '');
    if (raw) {
      const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      parts.push(bytes);
      offset += bytes.length;
    }
    total = Number(d.totalBytes || d.sizeBytes || total || 0);
    const next = Number(d.nextOffset || offset);
    if (d.done || (total > 0 && next >= total) || !raw) break;
    offset = next;
  }
  const blob = new Blob(parts, { type: 'message/rfc822' });
  return {
    blob,
    contentType: 'message/rfc822',
    sizeBytes: total || blob.size,
    filename: opts.filename || 'message.eml',
  };
}

export async function bewaarBijlageInServerOpslag(opts: {
  context: Record<string, string>;
  accountId: string;
  cacheAccountId?: string;
  messageId: string;
  item: MailAttachment;
  mapId: string | null;
  overrideSource?: { blob: Blob; contentType: string; filename: string };
}): Promise<{ id: string; naam: string; pad: string }> {
  const bron = opts.overrideSource
    ? { ...opts.overrideSource, sizeBytes: opts.overrideSource.blob.size }
    : await laadBijlageBlobVeilig({
        context: opts.context,
        accountId: opts.accountId,
        cacheAccountId: opts.cacheAccountId,
        messageId: opts.messageId,
        item: opts.item,
      });
  const sha256 = await berekenSha256Hex(bron.blob);
  const beginResp = await api.post('/api/owner/cloud/vnext/upload', {
    ...opts.context,
    actie: 'begin',
    naam: bron.filename,
    mime: bron.contentType,
    bytes: bron.blob.size,
    mapId: opts.mapId || null,
  });
  const beginData = (beginResp.data || {}) as { id?: string; stukMax?: number };
  const uploadId = String(beginData.id || '');
  if (!uploadId) throw new Error('SERVER_UPLOAD_BEGIN_FAILED');
  const stukMax = Math.max(65_536, Number(beginData.stukMax || 524_288));
  let offset = 0;
  while (offset < bron.blob.size || offset === 0) {
    const deel = bron.blob.slice(offset, Math.min(bron.blob.size, offset + stukMax));
    const b64 = await leesBase64(deel);
    await api.post('/api/owner/cloud/vnext/upload', {
      ...opts.context,
      actie: 'stuk',
      id: uploadId,
      offset,
      data: b64,
    });
    offset += deel.size;
    if (offset >= bron.blob.size) break;
  }
  const klaarResp = await api.post('/api/owner/cloud/vnext/upload', {
    ...opts.context,
    actie: 'klaar',
    id: uploadId,
    sha256,
  });
  const klaarData = (klaarResp.data || {}) as {
    bestand?: { id?: string; naam?: string; pad?: string };
  };
  return {
    id: String(klaarData.bestand?.id || uploadId),
    naam: String(klaarData.bestand?.naam || bron.filename),
    pad: String(klaarData.bestand?.pad || ''),
  };
}

export async function maakBijlageOpstelItemVanPayload(opts: {
  context: Record<string, string>;
  payload: MailBijlageSleepPayload;
}): Promise<MailBijlageOpstelItem> {
  const bron = await laadBijlageBlobVeilig({
    context: opts.context,
    accountId: opts.payload.accountId,
    cacheAccountId: opts.payload.cacheAccountId,
    messageId: opts.payload.messageId,
    item: opts.payload.item,
  });
  const data = await leesBase64(bron.blob);
  return {
    id: `vk-${opts.payload.messageId}-${opts.payload.item.providerAttachmentId}-${Date.now().toString(36)}`.slice(0, 120),
    filename: bron.filename,
    contentType: bron.contentType,
    bytes: bron.sizeBytes,
    data,
    blob: bron.blob,
  };
}

/** Додає перетягування до всіх компактних і попередньо-переглядових чіпів вкладень у рядках листів без зміни MailBijlageVoorbeeld.tsx */
export function installeerRijBijlageSleepHulp(
  vindInfo: (messageId: string, attachmentId: string) => {
    accountId: string;
    cacheAccountId: string;
    item: MailAttachment;
    onderwerp?: string;
  } | null,
): () => void {
  if (typeof document === 'undefined') return () => {};
  const maakDraggable = (node: HTMLElement | null) => {
    const chip = node?.closest?.('.mail-attachment[data-mail-message-id][data-mail-attachment-id]') as HTMLElement | null;
    if (chip && !chip.draggable) {
      chip.draggable = true;
    }
    return chip;
  };
  const opPointerDown = (e: PointerEvent) => {
    maakDraggable(e.target as HTMLElement | null);
  };
  const opDragStart = (e: DragEvent) => {
    const chip = maakDraggable(e.target as HTMLElement | null);
    if (!chip) return;
    const messageId = chip.getAttribute('data-mail-message-id') || '';
    const attachmentId = chip.getAttribute('data-mail-attachment-id') || '';
    if (!messageId || !attachmentId) return;
    const info = vindInfo(messageId, attachmentId);
    const filename =
      chip.querySelector('.mail-attachment-name > strong')?.textContent?.trim()
      || chip.getAttribute('aria-label')?.split(',')[0]?.trim()
      || 'bijlage';
    const sizeBytes = Number(chip.getAttribute('data-mail-attachment-size') || 0);
    const fallbackItem: MailAttachment = info?.item || {
      providerAttachmentId: attachmentId,
      filename,
      contentType: 'application/octet-stream',
      sizeBytes,
    };
    e.stopPropagation();
    schrijfBijlageSleepGegevens(e.dataTransfer, {
      accountId: info?.accountId || '',
      cacheAccountId: info?.cacheAccountId || info?.accountId || '',
      messageId,
      item: fallbackItem,
      onderwerp: info?.onderwerp,
    });
  };
  const opDragEnd = () => {
    zetActieveBijlageSleep(null);
  };
  document.addEventListener('pointerdown', opPointerDown, true);
  document.addEventListener('dragstart', opDragStart, true);
  document.addEventListener('dragend', opDragEnd, true);
  return () => {
    document.removeEventListener('pointerdown', opPointerDown, true);
    document.removeEventListener('dragstart', opDragStart, true);
    document.removeEventListener('dragend', opDragEnd, true);
  };
}
