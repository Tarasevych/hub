// Охоронний периметр розумного простору Mijn Ruimte Cloud (CLOUD-002, CLD-SEC-001..010).
// Beveiligingsrand van Mijn Ruimte Cloud (CLOUD-002): bestandskeuring, SVG-neutralisatie, archiefgrenzen,
// veilige downloadkoppen, SSRF-bescherming met IP-vastzetting, RBAC-controles en gevoelige-inhoudsdetectie.

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Gunzip, Inflate } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { error } from '../server/platform';
import { can, denyMutation, rbacWeigeringVastleggen, rejectForeignOwnerUserId } from './rbac';
import {
  mimeToegestaan,
  schoneNaam,
  veiligeMime,
  veiligUploadMime,
  type CloudVeiligheidStatus,
} from '../shared/cloud-vnext-model';
import {
  scanGevoeligeInhoudVoorDelen,
  type GevoeligeScanUitkomst,
} from '../shared/geheim-patronen';

export const ONVEILIGE_UITVOERBARE_EXT = /\.(?:exe|dll|msi|scr|bat|cmd|com|pif|vbs|vbe|wsf|wsh|hta|cpl|msc|ps1|psm1|apk|appimage|elf)$/i;

/**
 * Визначає за першими байтами справжній двійковий виконуваний образ операційної системи
 * (ELF, Mach-O, скомпільований байткод Java .class, PE/COFF із заголовком PE\0\0 або класичний двійковий образ DOS MZ).
 * Звичайний текст на зразок 'MZ ...' ніколи не дає хибного спрацьовування.
 */
export function heeftUitvoerbareSignatuur(kop?: Uint8Array | Buffer | null): boolean {
  if (!kop || kop.length < 4) return false;
  // ELF: 0x7F 'E' 'L' 'F'
  if (kop[0] === 0x7f && kop[1] === 0x45 && kop[2] === 0x4c && kop[3] === 0x46) {
    return kop.length < 6 || ((kop[4] === 1 || kop[4] === 2) && (kop[5] === 1 || kop[5] === 2));
  }
  // Mach-O 32/64-бітні образи
  if (
    (kop[0] === 0xcf && kop[1] === 0xfa && kop[2] === 0xed && kop[3] === 0xfe) ||
    (kop[0] === 0xfe && kop[1] === 0xed && kop[2] === 0xfa && kop[3] === 0xcf) ||
    (kop[0] === 0xce && kop[1] === 0xfa && kop[2] === 0xed && kop[3] === 0xfe) ||
    (kop[0] === 0xfe && kop[1] === 0xed && kop[2] === 0xfa && kop[3] === 0xce)
  ) {
    return true;
  }
  // Mach-O Universal Binary або Java .class: 0xCA 0xFE 0xBA 0xBE
  if (kop[0] === 0xca && kop[1] === 0xfe && kop[2] === 0xba && kop[3] === 0xbe && kop.length >= 8) {
    const getal4 = ((kop[4] << 24) | (kop[5] << 16) | (kop[6] << 8) | kop[7]) >>> 0;
    const majorJava = (kop[6] << 8) | kop[7];
    if ((getal4 >= 1 && getal4 <= 20) || (kop[4] === 0 && kop[5] === 0 && majorJava >= 45 && majorJava <= 90)) {
      return true;
    }
  }
  // Windows PE/COFF або двійковий заголовок виконуваного образу DOS MZ
  if (kop[0] === 0x4d && kop[1] === 0x5a) {
    if (kop.length >= 64) {
      const peOffset = (kop[0x3c] | (kop[0x3d] << 8) | (kop[0x3e] << 16) | (kop[0x3f] << 24)) >>> 0;
      if (peOffset >= 64 && peOffset + 4 <= kop.length) {
        if (kop[peOffset] === 0x50 && kop[peOffset + 1] === 0x45 && kop[peOffset + 2] === 0x00 && kop[peOffset + 3] === 0x00) {
          return true;
        }
      }
    }
    if (
      kop.length >= 4
      && kop[3] <= 0x03
      && (kop[2] === 0x90 || kop[2] === 0x00 || kop[2] === 0x50 || kop[2] === 0x80)
      && (kop.length < 6 || kop[5] === 0x00)
    ) {
      return true;
    }
  }
  return false;
}

export type CloudMagischeSoort =
  | 'uitvoerbaar'
  | 'script_shebang'
  | 'actieve_opmaak'
  | 'pdf'
  | 'png'
  | 'jpeg'
  | 'gif'
  | 'webp'
  | 'bmp'
  | 'zip_familie'
  | 'gzip'
  | '7z'
  | 'rar'
  | 'tar'
  | 'tiff_of_raw'
  | 'onbekend';

/**
 * Розпізнає фактичну родину формату за початковими магічними байтами вмісту.
 */
export function herkenMagischeSignatuur(kop?: Uint8Array | Buffer | null): CloudMagischeSoort {
  if (!kop || kop.length === 0) return 'onbekend';
  if (heeftUitvoerbareSignatuur(kop)) return 'uitvoerbaar';
  if (kop.length >= 2 && kop[0] === 0x23 && kop[1] === 0x21) return 'script_shebang';
  if (kop.length >= 5 && kop[0] === 0x25 && kop[1] === 0x50 && kop[2] === 0x44 && kop[3] === 0x46 && kop[4] === 0x2d) {
    return 'pdf';
  }
  if (
    kop.length >= 8
    && kop[0] === 0x89 && kop[1] === 0x50 && kop[2] === 0x4e && kop[3] === 0x47
    && kop[4] === 0x0d && kop[5] === 0x0a && kop[6] === 0x1a && kop[7] === 0x0a
  ) {
    return 'png';
  }
  if (kop.length >= 3 && kop[0] === 0xff && kop[1] === 0xd8 && kop[2] === 0xff) {
    return 'jpeg';
  }
  if (
    kop.length >= 6
    && kop[0] === 0x47 && kop[1] === 0x49 && kop[2] === 0x46 && kop[3] === 0x38
    && (kop[4] === 0x37 || kop[4] === 0x39) && kop[5] === 0x61
  ) {
    return 'gif';
  }
  if (
    kop.length >= 12
    && kop[0] === 0x52 && kop[1] === 0x49 && kop[2] === 0x46 && kop[3] === 0x46
    && kop[8] === 0x57 && kop[9] === 0x45 && kop[10] === 0x42 && kop[11] === 0x50
  ) {
    return 'webp';
  }
  if (kop.length >= 14 && kop[0] === 0x42 && kop[1] === 0x4d && kop[6] === 0 && kop[7] === 0 && kop[8] === 0 && kop[9] === 0) {
    return 'bmp';
  }
  if (
    kop.length >= 4
    && kop[0] === 0x50 && kop[1] === 0x4b
    && ((kop[2] === 0x03 && kop[3] === 0x04) || (kop[2] === 0x05 && kop[3] === 0x06) || (kop[2] === 0x07 && kop[3] === 0x08))
  ) {
    return 'zip_familie';
  }
  if (kop.length >= 2 && kop[0] === 0x1f && kop[1] === 0x8b) {
    return 'gzip';
  }
  if (
    kop.length >= 6
    && kop[0] === 0x37 && kop[1] === 0x7a && kop[2] === 0xbc && kop[3] === 0xaf && kop[4] === 0x27 && kop[5] === 0x1c
  ) {
    return '7z';
  }
  if (
    kop.length >= 7
    && kop[0] === 0x52 && kop[1] === 0x61 && kop[2] === 0x72 && kop[3] === 0x21 && kop[4] === 0x1a && kop[5] === 0x07
  ) {
    return 'rar';
  }
  if (
    kop.length >= 262
    && kop[257] === 0x75 && kop[258] === 0x73 && kop[259] === 0x74 && kop[260] === 0x61 && kop[261] === 0x72
  ) {
    return 'tar';
  }
  if (
    kop.length >= 4
    && ((kop[0] === 0x49 && kop[1] === 0x49 && kop[2] === 0x2a && kop[3] === 0x00)
      || (kop[0] === 0x4d && kop[1] === 0x4d && kop[2] === 0x00 && kop[3] === 0x2a))
  ) {
    return 'tiff_of_raw';
  }
  let tekstStart = 0;
  if (kop.length >= 3 && kop[0] === 0xef && kop[1] === 0xbb && kop[2] === 0xbf) tekstStart = 3;
  const voorstuk = Buffer.from(kop.subarray(tekstStart, Math.min(kop.length, tekstStart + 256)))
    .toString('utf8')
    .trimStart();
  if (/^(?:<!doctype\s+html\b|<html[\s>]|<script[\s>]|<\?php\b)/i.test(voorstuk)) {
    return 'actieve_opmaak';
  }
  return 'onbekend';
}

const NIET_TEKST_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'heic', 'heif', 'avif',
  'tif', 'tiff', 'dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'rw2',
  'pdf', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'asice',
  'zip', 'gz', 'tgz', 'tar', '7z', 'rar',
  'mp4', 'webm', 'mov', 'mkv', 'm4v', 'mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus',
]);

const VERWACHTE_MAGIE_PER_EXT: Readonly<Record<string, readonly CloudMagischeSoort[]>> = Object.freeze({
  pdf: ['pdf'],
  png: ['png'],
  jpg: ['jpeg'],
  jpeg: ['jpeg'],
  gif: ['gif'],
  webp: ['webp'],
  bmp: ['bmp'],
  zip: ['zip_familie'],
  docx: ['zip_familie'],
  xlsx: ['zip_familie'],
  pptx: ['zip_familie'],
  odt: ['zip_familie'],
  ods: ['zip_familie'],
  odp: ['zip_familie'],
  epub: ['zip_familie'],
  asice: ['zip_familie'],
  gz: ['gzip'],
  tgz: ['gzip'],
  '7z': ['7z'],
  rar: ['rar'],
  tar: ['tar'],
  tif: ['tiff_of_raw'],
  tiff: ['tiff_of_raw'],
  dng: ['tiff_of_raw'],
  cr2: ['tiff_of_raw'],
  nef: ['tiff_of_raw'],
  arw: ['tiff_of_raw'],
});

function isNietTekstBestand(ext: string, mime: string): boolean {
  if (NIET_TEKST_EXT.has(ext)) return true;
  if (!mime) return false;
  if (mime.startsWith('image/') && !mime.includes('svg')) return true;
  if (mime === 'application/pdf' || mime.startsWith('video/') || mime.startsWith('audio/')) return true;
  if (
    mime === 'application/zip'
    || mime === 'application/gzip'
    || mime === 'application/x-tar'
    || mime === 'application/epub+zip'
    || mime.includes('openxmlformats-officedocument')
    || mime.includes('oasis.opendocument')
  ) {
    return true;
  }
  return false;
}

export type BestandKeuringUitkomst =
  | {
      ok: true;
      naam: string;
      veiligeMime: string;
      origineleMime: string;
      veiligheidStatus: CloudVeiligheidStatus;
      veiligheidCodes: string[];
    }
  | {
      ok: false;
      foutCode: 'NAAM_ONGELDIG' | 'BESTAND_UITVOERBAAR_GEWEIGERD' | 'MIME_NIET_TOEGESTAAN' | 'BESTAND_SIGNATUUR_AFWIJKING';
    };

/**
 * Перевіряє назву файла, MIME-тип і необов'язковий початковий зріз байтів на вході до Хмари.
 * Якщо `strikteMime === true`, активні браузерні MIME відхиляються з `MIME_NIET_TOEGESTAAN`.
 * Якщо `strikteMime === false`, безпечні вебформати (.svg, .html, .js, .ts, .xml) нейтралізуються до неактивного `text/plain`.
 */
export function keurCloudBestandInvoer(
  naamRauw: unknown,
  mimeRauw: unknown,
  opties: { strikteMime?: boolean; kopBytes?: Uint8Array | Buffer | null } = {},
): BestandKeuringUitkomst {
  const naam = schoneNaam(naamRauw);
  if (!naam) return { ok: false, foutCode: 'NAAM_ONGELDIG' };

  const origineleMime = String(mimeRauw ?? '').split(';')[0].trim().toLowerCase().slice(0, 160);
  const ext = (naam.toLowerCase().match(/\.([a-z0-9]{1,10})$/)?.[1] || '');

  // Застарілі браузерні плагіни та серверні інтерпретатори відхиляються з MIME_NIET_TOEGESTAAN у всіх режимах
  if (
    ext === 'swf'
    || /^(?:application\/x-shockwave-flash|text\/vbscript|application\/x-httpd-[a-z0-9.+-]+)$/i.test(origineleMime)
  ) {
    return { ok: false, foutCode: 'MIME_NIET_TOEGESTAAN' };
  }

  if (ONVEILIGE_UITVOERBARE_EXT.test(naam) || heeftUitvoerbareSignatuur(opties.kopBytes)) {
    return { ok: false, foutCode: 'BESTAND_UITVOERBAAR_GEWEIGERD' };
  }

  let signatuurWaarschuwing = false;
  if (opties.kopBytes && opties.kopBytes.length > 0) {
    const magie = herkenMagischeSignatuur(opties.kopBytes);
    if (magie === 'uitvoerbaar') {
      return { ok: false, foutCode: 'BESTAND_UITVOERBAAR_GEWEIGERD' };
    }
    if (isNietTekstBestand(ext, origineleMime)) {
      if (magie === 'script_shebang') {
        return { ok: false, foutCode: 'BESTAND_UITVOERBAAR_GEWEIGERD' };
      }
      if (magie === 'actieve_opmaak') {
        return { ok: false, foutCode: 'BESTAND_SIGNATUUR_AFWIJKING' };
      }
      const verwacht = VERWACHTE_MAGIE_PER_EXT[ext];
      if (verwacht) {
        if (magie !== 'onbekend' && !verwacht.includes(magie)) {
          return { ok: false, foutCode: 'BESTAND_SIGNATUUR_AFWIJKING' };
        }
        if (magie === 'onbekend') {
          signatuurWaarschuwing = true;
        }
      }
    }
  }

  if (opties.strikteMime) {
    if (!mimeToegestaan(origineleMime)) {
      return { ok: false, foutCode: 'MIME_NIET_TOEGESTAAN' };
    }
    const schoon = veiligeMime(origineleMime);
    const geneutraliseerd = schoon !== origineleMime;
    const codes: string[] = [];
    if (geneutraliseerd) codes.push('XML_NAAR_PLATTE_TEKST');
    if (signatuurWaarschuwing) codes.push('SIGNATUUR_NIET_BEVESTIGD');
    return {
      ok: true,
      naam,
      veiligeMime: schoon,
      origineleMime,
      veiligheidStatus: geneutraliseerd ? 'geneutraliseerd' : signatuurWaarschuwing ? 'waarschuwing' : 'veilig',
      veiligheidCodes: codes,
    };
  }

  const um = veiligUploadMime(origineleMime, naam);
  if (!mimeToegestaan(um)) {
    return { ok: false, foutCode: 'MIME_NIET_TOEGESTAAN' };
  }
  const schoon = veiligeMime(um);
  const actiefInvoer = /\.(?:svg|html|htm|xhtml|xml|js|mjs|cjs|jsx|ts|tsx|sh)$/i.test(naam) || (Boolean(origineleMime) && schoon !== origineleMime);
  const codes: string[] = [];
  if (actiefInvoer) codes.push('ACTIEVE_INHOUD_GENEUTRALISEERD');
  if (signatuurWaarschuwing) codes.push('SIGNATUUR_NIET_BEVESTIGD');
  return {
    ok: true,
    naam,
    veiligeMime: schoon,
    origineleMime: origineleMime || schoon,
    veiligheidStatus: actiefInvoer ? 'geneutraliseerd' : signatuurWaarschuwing ? 'waarschuwing' : 'veilig',
    veiligheidCodes: codes,
  };
}

/**
 * Лінійне очищення вмісту SVG перед безпечним переглядом: прибирає <script>, <foreignObject>, <iframe>, <object>, <embed>,
 * обробники подій on*= та схеми javascript:/vbscript:/data:text/html. Жодного квадратичного регулярного виразу.
 */
export function neutraliseerSvgTekst(svgRauw: string, maxLengte = 2 * 1024 * 1024): string {
  let s = String(svgRauw || '').replace(/\u0000/g, '').slice(0, maxLengte);
  const verbodenBlokken = ['script', 'foreignobject', 'iframe', 'object', 'embed'] as const;
  for (const tag of verbodenBlokken) {
    let uit = '';
    let pos = 0;
    const lager = s.toLowerCase();
    while (pos < s.length) {
      const openIdx = lager.indexOf(`<${tag}`, pos);
      if (openIdx < 0) {
        uit += s.slice(pos);
        break;
      }
      const na = openIdx + 1 + tag.length;
      const teken = na < lager.length ? lager.charCodeAt(na) : 32;
      const isWoord = (teken >= 97 && teken <= 122) || (teken >= 48 && teken <= 57) || teken === 45 || teken === 95;
      if (isWoord) {
        uit += s.slice(pos, na);
        pos = na;
        continue;
      }
      uit += s.slice(pos, openIdx);
      const sluitEind = lager.indexOf(`</${tag}`, na);
      if (sluitEind >= 0) {
        const gt = lager.indexOf('>', sluitEind + 2 + tag.length);
        pos = gt >= 0 ? gt + 1 : s.length;
      } else {
        const zelfSluit = lager.indexOf('>', na);
        pos = zelfSluit >= 0 ? zelfSluit + 1 : s.length;
      }
    }
    s = uit;
  }
  // Прибираємо атрибути подій on<naam>= та небезпечні посилання javascript:/vbscript:
  s = s.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/((?:xlink:)?href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi, '$1="#"');
  return s;
}

export const schoonSvgVoorVoorbeeld = neutraliseerSvgTekst;

/**
 * Додає захисні HTTP-заголовки видачі файлів (проти підміни типу MIME, кешування приватних даних та виконання активного вмісту в оглядачі).
 * Тіло JSON-відповіді залишається повністю незмінним для всіх клієнтів і тестів.
 */
export function metVeiligeDownloadKoppen<T extends { headers: Record<string, string> }>(
  res: T,
  bestandsnaam: string,
): T {
  const schoon = String(bestandsnaam || 'bestand').replace(/[\u0000-\u001f\u007f/\\]+/g, '_').trim() || 'bestand';
  const ascii = schoon.replace(/["\\]/g, '_').replace(/[^\x20-\x7e]/g, '_').slice(0, 180) || 'bestand';
  const utf8 = encodeURIComponent(schoon.slice(0, 200));
  res.headers['X-Content-Type-Options'] = 'nosniff';
  res.headers['Content-Disposition'] = `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
  res.headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
  res.headers['Cache-Control'] = 'private, no-store';
  return res;
}

/** Перевіряє відносний шлях елемента в архіві на відсутність виходу за межі каталогу (`..`, абсолютні префікси, нуль-байти). */
export function isVeiligArchiefPad(rauwPad: string): boolean {
  const p = String(rauwPad || '').replace(/\\/g, '/').trim();
  if (!p || p.length > 600 || /[\u0000-\u001f]/.test(p)) return false;
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) return false;
  const delen = p.replace(/\/+$/g, '').split('/');
  return delen.length > 0 && delen.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

export const CLOUD_ARCHIEF_GRENZEN = Object.freeze({
  maxInvoerBytes: 64 * 1024 * 1024,
  maxTotaalUitgepaktBytes: 128 * 1024 * 1024,
  maxBestandBytes: 64 * 1024 * 1024,
  maxItems: 2500,
  maxVerhouding: 200,
  verhoudingDrempelBytes: 64 * 1024,
  maxDiepte: 3,
});

const KANTOOR_CONTAINER_EXT = /\.(?:docx|xlsx|pptx|odt|ods|odp|epub|asice|apk|jar|whl)$/i;
const CONTROLEERBAAR_ARCHIEF_EXT = /\.(?:zip|tar|tgz|gz)$/i;

/** Повертає true для архівів (.zip, .tar, .tar.gz, .tgz, .gz), але false для офісних документів та електронних книг (.docx, .epub тощо). */
export function isControleerbaarArchiefNaam(naam: string): boolean {
  const lager = String(naam || '').trim().toLowerCase();
  if (!lager || KANTOOR_CONTAINER_EXT.test(lager)) return false;
  return CONTROLEERBAAR_ARCHIEF_EXT.test(lager);
}

/**
 * Перевіряє потік TAR на наявність символьних або жорстких посилань (typeflag '1' | '2') та системних спецвузлів ('3' | '4' | '6').
 */
export function bevatTarSymlink(tarBuf: Uint8Array | Buffer): boolean {
  const b = Buffer.isBuffer(tarBuf) ? tarBuf : Buffer.from(tarBuf.buffer, tarBuf.byteOffset, tarBuf.byteLength);
  let pos = 0;
  const leesOctaal = (vanaf: number, lengte: number): number => {
    const einde = Math.min(b.length, vanaf + lengte);
    let nul = vanaf;
    while (nul < einde && b[nul] !== 0) nul += 1;
    const s = b.subarray(vanaf, nul).toString('utf8').trim().replace(/[^0-7]/g, '');
    return s ? parseInt(s, 8) : 0;
  };
  while (pos + 512 <= b.length) {
    let leeg = true;
    for (let i = 0; i < 512; i += 1) {
      if (b[pos + i] !== 0) { leeg = false; break; }
    }
    if (leeg) break;
    const soortTeken = b[pos + 156] === 0 ? '0' : String.fromCharCode(b[pos + 156]);
    if (soortTeken === '1' || soortTeken === '2' || soortTeken === '3' || soortTeken === '4' || soortTeken === '6') {
      return true;
    }
    const grootte = leesOctaal(pos + 124, 12);
    if (grootte < 0) break;
    const blokken = Math.ceil(grootte / 512);
    const volgende = pos + 512 + blokken * 512;
    if (volgende <= pos || pos + 512 + grootte > b.length) break;
    pos = volgende;
  }
  return false;
}

/**
 * Потокове розпакування GZIP блоками по 4096 байтів із жорстким контролем реального розміру та коефіцієнта стиснення (> 200x).
 */
export function ontpakGzipBegrensd(
  ingepakt: Uint8Array | Buffer,
  maxUitBytes = CLOUD_ARCHIEF_GRENZEN.maxTotaalUitgepaktBytes,
  maxVerhouding = CLOUD_ARCHIEF_GRENZEN.maxVerhouding,
): Buffer {
  if (!ingepakt || ingepakt.byteLength < 10 || ingepakt[0] !== 0x1f || ingepakt[1] !== 0x8b) {
    throw new Error('ARCHIEF_BESCHADIGD');
  }
  const stukken: Buffer[] = [];
  let uitTotaal = 0;
  let eindGezien = false;
  const verhoudingLimiet = Math.max(1, ingepakt.byteLength) * maxVerhouding;
  const gz = new Gunzip((stuk, laatste) => {
    if (stuk && stuk.byteLength > 0) {
      uitTotaal += stuk.byteLength;
      if (uitTotaal > maxUitBytes) throw new Error('ARCHIEF_TE_GROOT');
      if (uitTotaal > CLOUD_ARCHIEF_GRENZEN.verhoudingDrempelBytes && uitTotaal > verhoudingLimiet) {
        throw new Error('ARCHIEF_BOM_GEWEIGERD');
      }
      stukken.push(Buffer.from(stuk));
    }
    if (laatste) eindGezien = true;
  });
  try {
    for (let pos = 0; pos < ingepakt.byteLength; pos += 4096) {
      const einde = Math.min(ingepakt.byteLength, pos + 4096);
      gz.push(ingepakt.subarray(pos, einde), einde === ingepakt.byteLength);
    }
  } catch (err) {
    const code = String((err as Error)?.message || '');
    if (code === 'ARCHIEF_TE_GROOT' || code === 'ARCHIEF_BOM_GEWEIGERD') throw err;
    throw new Error('ARCHIEF_BESCHADIGD');
  }
  if (!eindGezien) throw new Error('ARCHIEF_BESCHADIGD');
  return Buffer.concat(stukken, uitTotaal);
}

export type VeiligZipItem = {
  ruwPad: string;
  isMap: boolean;
  ongepaktBytes: number;
  ingepaktBytes: number;
  mtimeIso: string | null;
  kopBytes: Uint8Array;
  inhoud: Uint8Array | null;
};

function dosDatumTijdNaarIso(dosDatum: number, dosTijd: number): string | null {
  if (!dosDatum) return null;
  const jaar = ((dosDatum >> 9) & 0x7f) + 1980;
  const maand = (dosDatum >> 5) & 0x0f;
  const dag = dosDatum & 0x1f;
  const uur = (dosTijd >> 11) & 0x1f;
  const min = (dosTijd >> 5) & 0x3f;
  const sec = (dosTijd & 0x1f) * 2;
  if (maand < 1 || maand > 12 || dag < 1 || dag > 31) return null;
  const d = new Date(Date.UTC(jaar, maand - 1, dag, uur, min, sec));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/**
 * Потоковий перевіряльник та розпаковувач ZIP без довіри до поля `originalSize` у заголовку:
 *   • відсікає символьні посилання Unix (`0o120000`) і спецпристрої → `ARCHIEF_SYMLINK_GEWEIGERD`;
 *   • відсікає перевищення кількості записів (`> 2 500`) → `ARCHIEF_TE_VEEL_ITEMS`;
 *   • відсікає вкладеність архівів `> 3` → `ARCHIEF_TE_DIEP`;
 *   • потоково проганяє кожен потік Deflate чанками по 4096 байтів і лінійно рахує справжні розпаковані байти
 *     (коефіцієнт стиснення `> 200x` при `> 64 КіБ` → `ARCHIEF_BOM_GEWEIGERD`, навіть якщо заголовок ZIP сфальсифіковано!);
 *   • зберігає перші 512 байтів кожного вкладеного файла (`kopBytes`) для перевірки на приховані виконувані файли без переповнення пам'яті.
 */
export function ontpakZipVeilig(
  bufIn: Uint8Array | Buffer,
  opties: {
    alleenLijst?: boolean;
    padFilter?: (ruwPad: string) => boolean;
    teller?: { items: number; uitgepaktBytes: number };
    diepte?: number;
  } = {},
): VeiligZipItem[] {
  const diepte = opties.diepte ?? 1;
  if (diepte > CLOUD_ARCHIEF_GRENZEN.maxDiepte) throw new Error('ARCHIEF_TE_DIEP');
  const buf = bufIn instanceof Uint8Array ? bufIn : new Uint8Array(bufIn);
  if (buf.byteLength > CLOUD_ARCHIEF_GRENZEN.maxInvoerBytes) throw new Error('ARCHIEF_TE_GROOT');
  if (buf.byteLength < 22) throw new Error('ARCHIEF_BESCHADIGD');

  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocdPos = -1;
  const minEocd = Math.max(0, buf.byteLength - 65557);
  for (let i = buf.byteLength - 22; i >= minEocd; i -= 1) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      const commLen = dv.getUint16(i + 20, true);
      if (i + 22 + commLen <= buf.byteLength) {
        eocdPos = i;
        break;
      }
    }
  }
  if (eocdPos < 0) throw new Error('ARCHIEF_BESCHADIGD');

  const cdGrootte = dv.getUint32(eocdPos + 12, true);
  const cdOffset = dv.getUint32(eocdPos + 16, true);
  if (cdOffset + cdGrootte > eocdPos) throw new Error('ARCHIEF_BESCHADIGD');

  const teller = opties.teller ?? { items: 0, uitgepaktBytes: 0 };
  const archiefVerhoudingLimiet = Math.max(1, buf.byteLength) * CLOUD_ARCHIEF_GRENZEN.maxVerhouding;
  const tekstDec = new TextDecoder('utf-8', { fatal: false });
  const uit: VeiligZipItem[] = [];

  let pos = cdOffset;
  const cdEind = cdOffset + cdGrootte;
  while (pos < cdEind) {
    if (pos + 46 > cdEind || dv.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('ARCHIEF_BESCHADIGD');
    }
    const vlaggen = dv.getUint16(pos + 8, true);
    const methode = dv.getUint16(pos + 10, true);
    const dosTijd = dv.getUint16(pos + 12, true);
    const dosDatum = dv.getUint16(pos + 14, true);
    const ingepakt = dv.getUint32(pos + 20, true);
    const ongepaktKop = dv.getUint32(pos + 24, true);
    const naamLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commLen = dv.getUint16(pos + 32, true);
    const externeAttr = dv.getUint32(pos + 38, true);
    const lokaalOffset = dv.getUint32(pos + 42, true);
    const volgendePos = pos + 46 + naamLen + extraLen + commLen;
    if (volgendePos > cdEind) throw new Error('ARCHIEF_BESCHADIGD');

    if ((vlaggen & 0x01) !== 0 || (methode !== 0 && methode !== 8)) {
      throw new Error('ARCHIEF_BESCHADIGD');
    }

    const unixSoort = (externeAttr >>> 16) & 0o170000;
    if (
      unixSoort === 0o120000
      || unixSoort === 0o020000
      || unixSoort === 0o060000
      || unixSoort === 0o010000
      || unixSoort === 0o140000
    ) {
      throw new Error('ARCHIEF_SYMLINK_GEWEIGERD');
    }

    teller.items += 1;
    if (teller.items > CLOUD_ARCHIEF_GRENZEN.maxItems) {
      throw new Error('ARCHIEF_TE_VEEL_ITEMS');
    }

    if (ongepaktKop === 0xffffffff || ingepakt === 0xffffffff || lokaalOffset === 0xffffffff) {
      throw new Error('ARCHIEF_TE_GROOT');
    }
    if (ongepaktKop > CLOUD_ARCHIEF_GRENZEN.maxBestandBytes) {
      throw new Error('ARCHIEF_TE_GROOT');
    }
    if (
      ongepaktKop > CLOUD_ARCHIEF_GRENZEN.verhoudingDrempelBytes
      && ongepaktKop > Math.max(1, ingepakt) * CLOUD_ARCHIEF_GRENZEN.maxVerhouding
    ) {
      throw new Error('ARCHIEF_BOM_GEWEIGERD');
    }

    const ruwPad = tekstDec.decode(buf.subarray(pos + 46, pos + 46 + naamLen));
    const isMap = ruwPad.endsWith('/') || unixSoort === 0o040000;

    if (lokaalOffset + 30 > cdOffset || dv.getUint32(lokaalOffset, true) !== 0x04034b50) {
      throw new Error('ARCHIEF_BESCHADIGD');
    }
    const lokNaamLen = dv.getUint16(lokaalOffset + 26, true);
    const lokExtraLen = dv.getUint16(lokaalOffset + 28, true);
    const dataStart = lokaalOffset + 30 + lokNaamLen + lokExtraLen;
    const dataEind = dataStart + ingepakt;
    if (dataEind > cdOffset) throw new Error('ARCHIEF_BESCHADIGD');

    if (isMap) {
      uit.push({
        ruwPad,
        isMap: true,
        ongepaktBytes: 0,
        ingepaktBytes: ingepakt,
        mtimeIso: dosDatumTijdNaarIso(dosDatum, dosTijd),
        kopBytes: new Uint8Array(0),
        inhoud: null,
      });
      pos = volgendePos;
      continue;
    }

    const genestArchief = isControleerbaarArchiefNaam(ruwPad);
    const bewaarVolledig = genestArchief || (!opties.alleenLijst && (!opties.padFilter || opties.padFilter(ruwPad)));
    const itemVerhoudingLimiet = Math.max(1, ingepakt) * CLOUD_ARCHIEF_GRENZEN.maxVerhouding;

    let echtUitgepakt = 0;
    const kopDelen: Buffer[] = [];
    let kopVerzameld = 0;
    const inhoudDelen: Buffer[] = [];

    const verwerkStuk = (stuk: Uint8Array) => {
      if (!stuk || stuk.byteLength === 0) return;
      echtUitgepakt += stuk.byteLength;
      teller.uitgepaktBytes += stuk.byteLength;
      if (echtUitgepakt > CLOUD_ARCHIEF_GRENZEN.maxBestandBytes || teller.uitgepaktBytes > CLOUD_ARCHIEF_GRENZEN.maxTotaalUitgepaktBytes) {
        throw new Error('ARCHIEF_TE_GROOT');
      }
      if (
        (echtUitgepakt > CLOUD_ARCHIEF_GRENZEN.verhoudingDrempelBytes && echtUitgepakt > itemVerhoudingLimiet)
        || (teller.uitgepaktBytes > CLOUD_ARCHIEF_GRENZEN.verhoudingDrempelBytes && teller.uitgepaktBytes > archiefVerhoudingLimiet)
      ) {
        throw new Error('ARCHIEF_BOM_GEWEIGERD');
      }
      if (kopVerzameld < 512) {
        const nodig = Math.min(512 - kopVerzameld, stuk.byteLength);
        kopDelen.push(Buffer.from(stuk.subarray(0, nodig)));
        kopVerzameld += nodig;
      }
      if (bewaarVolledig) {
        inhoudDelen.push(Buffer.from(stuk));
      }
    };

    if (methode === 0) {
      verwerkStuk(buf.subarray(dataStart, dataEind));
    } else {
      let eindGezien = false;
      const inf = new Inflate((stuk, laatste) => {
        verwerkStuk(stuk);
        if (laatste) eindGezien = true;
      });
      try {
        if (dataStart === dataEind) {
          inf.push(new Uint8Array(0), true);
        } else {
          for (let p = dataStart; p < dataEind; p += 4096) {
            const einde = Math.min(dataEind, p + 4096);
            inf.push(buf.subarray(p, einde), einde === dataEind);
          }
        }
      } catch (err) {
        const code = String((err as Error)?.message || '');
        if (
          code === 'ARCHIEF_TE_GROOT'
          || code === 'ARCHIEF_BOM_GEWEIGERD'
          || code === 'ARCHIEF_TE_VEEL_ITEMS'
          || code === 'ARCHIEF_SYMLINK_GEWEIGERD'
          || code === 'ARCHIEF_TE_DIEP'
        ) {
          throw err;
        }
        throw new Error('ARCHIEF_BESCHADIGD');
      }
      if (!eindGezien) throw new Error('ARCHIEF_BESCHADIGD');
    }

    const volledigBuf = bewaarVolledig ? Buffer.concat(inhoudDelen, echtUitgepakt) : null;
    if (genestArchief && volledigBuf) {
      if (diepte + 1 > CLOUD_ARCHIEF_GRENZEN.maxDiepte) throw new Error('ARCHIEF_TE_DIEP');
      const lagerPad = ruwPad.toLowerCase();
      if (lagerPad.endsWith('.zip')) {
        ontpakZipVeilig(volledigBuf, { alleenLijst: true, teller, diepte: diepte + 1 });
      } else if (lagerPad.endsWith('.gz') || lagerPad.endsWith('.tgz')) {
        const ontpaktGz = ontpakGzipBegrensd(volledigBuf, CLOUD_ARCHIEF_GRENZEN.maxBestandBytes, CLOUD_ARCHIEF_GRENZEN.maxVerhouding);
        if ((lagerPad.endsWith('.tar.gz') || lagerPad.endsWith('.tgz')) && bevatTarSymlink(ontpaktGz)) {
          throw new Error('ARCHIEF_SYMLINK_GEWEIGERD');
        }
      } else if (lagerPad.endsWith('.tar')) {
        if (bevatTarSymlink(volledigBuf)) throw new Error('ARCHIEF_SYMLINK_GEWEIGERD');
      }
    }

    uit.push({
      ruwPad,
      isMap: false,
      ongepaktBytes: echtUitgepakt,
      ingepaktBytes: ingepakt,
      mtimeIso: dosDatumTijdNaarIso(dosDatum, dosTijd),
      kopBytes: kopDelen.length ? Buffer.concat(kopDelen, kopVerzameld) : new Uint8Array(0),
      inhoud: !opties.alleenLijst && (!opties.padFilter || opties.padFilter(ruwPad)) ? volledigBuf : null,
    });

    pos = volgendePos;
  }

  return uit;
}

// ------------------------------------------------------------------------------------------------ Захист від SSRF (IPv4 + IPv6 + прив'язка IP)
export function isPrivaatOfGereserveerdIp(ipRauw: string): boolean {
  const ip = String(ipRauw || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const soort = isIP(ip);
  if (soort === 4) {
    const delen = ip.split('.').map(Number);
    if (delen.length !== 4 || delen.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = delen;
    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (включно з метаданими 169.254.169.254)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 еталонні тести мереж
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // групове мовлення та зарезервовані адреси
    return false;
  }
  if (soort === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // fe80::/10 link-local
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA приватні мережі
    if (ip.startsWith('ff')) return true; // групове мовлення
    if (ip.startsWith('2001:db8:')) return true; // документаційний діапазон
    // Вбудований IPv4 у IPv6 (::ffff:127.0.0.1 або ::ffff:7f00:1)
    const v4Match = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (v4Match) return isPrivaatOfGereserveerdIp(v4Match[1]);
    const v4Hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (v4Hex) {
      const hi = parseInt(v4Hex[1], 16);
      const lo = parseInt(v4Hex[2], 16);
      return isPrivaatOfGereserveerdIp(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
    }
    return false;
  }
  return true;
}

/**
 * Перевіряє зовнішній вузол для WebDAV / S3 / SFTP проти підроблення серверних запитів (SSRF) і повертає прив'язану IP-адресу.
 * Якщо хоча б один A/AAAA запис домену вказує на приватну або локальну мережу сервера — запит блокується з `SSRF_PRIVAAT_ADRES_GEWEIGERD`.
 */
export async function valideerEnPinExterneHost(
  hostOfUrl: string,
  opties: { eisHttps?: boolean; resolver?: (host: string) => Promise<Array<{ address: string; family: number }>> } = {},
): Promise<{ host: string; gepindeIp: string; familie: 4 | 6 }> {
  let host = String(hostOfUrl || '').trim();
  if (!host) throw new Error('HOST_ONGELDIG');
  if (host.includes('://')) {
    let parsed: URL;
    try {
      parsed = new URL(host);
    } catch {
      throw new Error('URL_ONGELDIG');
    }
    if (opties.eisHttps !== false && parsed.protocol !== 'https:') {
      throw new Error('ALLEEN_HTTPS_TOEGESTAAN');
    }
    if (parsed.username || parsed.password) {
      throw new Error('URL_GEEN_INLOGGEGEVENS');
    }
    host = parsed.hostname;
  }
  const schoonHost = host.replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (!schoonHost || schoonHost === 'localhost' || schoonHost.endsWith('.localhost') || schoonHost.endsWith('.local') || schoonHost.endsWith('.internal')) {
    throw new Error('SSRF_PRIVAAT_ADRES_GEWEIGERD');
  }
  if (isIP(schoonHost)) {
    if (isPrivaatOfGereserveerdIp(schoonHost)) throw new Error('SSRF_PRIVAAT_ADRES_GEWEIGERD');
    return { host: schoonHost, gepindeIp: schoonHost, familie: isIP(schoonHost) === 6 ? 6 : 4 };
  }
  const losOp = opties.resolver ?? ((h: string) => lookup(h, { all: true, verbatim: true }));
  const adressen = await losOp(schoonHost).catch(() => []);
  if (!adressen.length) throw new Error('HOST_NIET_GEVONDEN');
  for (const a of adressen) {
    if (isPrivaatOfGereserveerdIp(a.address)) {
      throw new Error('SSRF_PRIVAAT_ADRES_GEWEIGERD');
    }
  }
  const eerste = adressen[0];
  return {
    host: schoonHost,
    gepindeIp: eerste.address,
    familie: eerste.family === 6 ? 6 : 4,
  };
}

// ------------------------------------------------------------------------------------------------ RBAC та захист від чужого ownerUserId
export function controleerCloudVerzoekRechten(
  user: { id?: string; email?: string; role?: string; status?: string; accessLevel?: string },
  body: unknown,
  eisSchrijfrecht: boolean,
) {
  const vreemd = rejectForeignOwnerUserId(user, body);
  if (vreemd) return vreemd;
  if (!can(user, 'cloud.read')) {
    void rbacWeigeringVastleggen({ userId: String(user?.id || ''), recht: 'cloud.read', reden: 'RBAC_FORBIDDEN' });
    return error('RBAC_FORBIDDEN', 403);
  }
  if (eisSchrijfrecht) {
    const geweigerd = denyMutation(user, 'cloud.write');
    if (geweigerd) return geweigerd;
  }
  return undefined;
}

// ------------------------------------------------------------------------------------------------ Чутливі реквізити перед спільним доступом
/**
 * Перевіряє буфер файла, назву та категорію на чутливі реквізити (IBAN, РНОКПП України, реєстровий номер Бельгії, ключі, медицина, документи особи)
 * перед створенням зовнішнього посилання спільного доступу.
 */
export async function beoordeelGevoeligBestandVoorDelen(
  data: Buffer,
  opties: { naam: string; mime: string; soort: string; categorieId?: string | null },
): Promise<GevoeligeScanUitkomst> {
  const isTekst =
    opties.soort === 'tekst' ||
    opties.soort === 'code' ||
    opties.soort === 'notitie' ||
    opties.mime.startsWith('text/') ||
    opties.mime === 'application/json' ||
    opties.mime === 'application/xml';

  if (isTekst) {
    const tekst = data.subarray(0, Math.min(data.length, 250_000)).toString('utf8');
    return scanGevoeligeInhoudVoorDelen(tekst, {
      bestandsnaam: opties.naam,
      categorieId: opties.categorieId ?? null,
      isBinair: false,
    });
  }

  if (opties.soort === 'pdf' && data.length > 0 && data.length <= 8 * 1024 * 1024) {
    // Витягуємо читабельний текстовий потік нестиснених фрагментів PDF + перевіряємо кількість сторінок без запуску важкого OCR
    let ruwePdfTekst = '';
    try {
      await PDFDocument.load(data, { ignoreEncryption: true });
      ruwePdfTekst = data.subarray(0, Math.min(data.length, 250_000)).toString('latin1');
    } catch {
      ruwePdfTekst = '';
    }
    const heeftTekstPatroon = /(?:IBAN|BE\d{2}|UA\d{2}|РНОКПП|Rijksregisternummer|BEGIN [A-Z ]*PRIVATE KEY)/i.test(ruwePdfTekst);
    return scanGevoeligeInhoudVoorDelen(heeftTekstPatroon ? ruwePdfTekst : '', {
      bestandsnaam: opties.naam,
      categorieId: opties.categorieId ?? null,
      isBinair: !heeftTekstPatroon,
    });
  }

  const kopTekst = data.subarray(0, Math.min(data.length, 65_536)).toString('utf8');
  return scanGevoeligeInhoudVoorDelen(kopTekst, {
    bestandsnaam: opties.naam,
    categorieId: opties.categorieId ?? null,
    isBinair: true,
  });
}
