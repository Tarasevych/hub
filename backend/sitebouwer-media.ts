// SITEBOUWER-004 + SITEBOUWER-009 (Блок 6) — медіатека конструктора:
// перевірка magic-bytes (растрові, відео, аудіо, Lottie JSON, санітизований SVG, PDF до 100 МБ),
// вкладені теки, кошик з відновленням, фотостудія (фокусна точка, рецепт, похідні варіанти),
// конфігурована/безлімітна квота в PostgreSQL та локальний дисковий медіапроксі (без sharp).
// Без прямого імпорту `vlaggen` — `vlagAan` передається через `deps`.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { error, json } from '../server/platform';
import { getPool } from '../server/platform/pg';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import type { Lade } from '../shared/ruimte-scheiding';
import { normaliseerFotoStudioRecept, type FotoStudioRecept } from '../shared/sitebouwer-foto-studio';
import { knipVeilig } from '../shared/tekst-veilig';

export const MAX_MEDIA_BESTAND_BYTES = 2 * 1024 * 1024; // 2 МБ (збережено для зворотної сумісності тестів 004)
export const MAX_MEDIA_PER_SITE_AANTAL = 50;
export const MAX_MEDIA_PER_SITE_BYTES = 25 * 1024 * 1024; // 25 МБ
export const MAX_UITGEBREIDE_MEDIA_BYTES = 104_857_600; // 100 МБ (відповідає CHECK у міграції 0385)

export type ToegestaneMediaMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/avif'
  | 'image/gif'
  | 'image/svg+xml'
  | 'video/mp4'
  | 'video/webm'
  | 'audio/mpeg'
  | 'audio/ogg'
  | 'audio/wav'
  | 'application/json'
  | 'application/pdf';

export type MagicBytesResultaat =
  | { ok: true; mime: ToegestaneMediaMime; extensie: string }
  | { ok: false; reden: string };

export interface MediaMapItem {
  id: string;
  siteId: string;
  bovenMapId: string | null;
  naam: string;
  pad: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface MediaBestandItem {
  id: string;
  siteId: string;
  mapId?: string | null;
  bestandsnaam: string;
  mimeType: ToegestaneMediaMime;
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  dataUri: string;
  opslagPad?: string;
  sha256: string;
  focalX?: number;
  focalY?: number;
  studioRecept?: FotoStudioRecept | null;
  bronMediaId?: string | null;
  variantSleutel?: string;
  verwijderdOp?: string | null;
  aangemaaktOp: string;
}

export interface MediaVoorraadKaart {
  id: string;
  titel: { uk: string; nl: string };
  categorie: { uk: string; nl: string };
  achtergrond: string;
  tekstKleur: string;
  accent: string;
  alt: { uk: string; nl: string };
}

/** 6 вбудованих чистих абстрактних фонових обкладинок без SVG і зовнішніх трекерів. */
export const MEDIA_VOORRAAD_KAARTEN: readonly MediaVoorraadKaart[] = [
  {
    id: 'voorraad-smaragd-golf',
    titel: { uk: 'Смарагдовий градієнт', nl: 'Smaragd verloop' },
    categorie: { uk: 'Фон Hero', nl: 'Hero-achtergrond' },
    achtergrond: 'linear-gradient(135deg, #0f766e 0%, #115e59 55%, #134e4a 100%)',
    tekstKleur: '#f0fdfa',
    accent: '#2dd4bf',
    alt: { uk: 'Глибокий смарагдовий абстрактний градієнт', nl: 'Diepe smaragdgroene abstracte achtergrond' },
  },
  {
    id: 'voorraad-oceaan-diepte',
    titel: { uk: 'Океанський горизонт', nl: 'Oceaanhorizon' },
    categorie: { uk: 'Бізнес', nl: 'Zakelijk' },
    achtergrond: 'linear-gradient(135deg, #1d4ed8 0%, #0369a1 50%, #0f172a 100%)',
    tekstKleur: '#f8fafc',
    accent: '#38bdf8',
    alt: { uk: 'Синій абстрактний градієнт океану', nl: 'Blauw abstract oceaanverloop' },
  },
  {
    id: 'voorraad-zand-warmte',
    titel: { uk: 'Теплий камінь', nl: 'Warme zandsteen' },
    categorie: { uk: 'Мінімалізм', nl: 'Minimaal' },
    achtergrond: 'linear-gradient(135deg, #f5f5f4 0%, #e7e5e4 55%, #d6d3d1 100%)',
    tekstKleur: '#1c1917',
    accent: '#0f766e',
    alt: { uk: 'Світлий теплий мінеральний фон', nl: 'Lichte warme minerale achtergrond' },
  },
  {
    id: 'voorraad-grafiet-studio',
    titel: { uk: 'Графітова студія', nl: 'Grafietstudio' },
    categorie: { uk: 'Портфоліо', nl: 'Portfolio' },
    achtergrond: 'linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #334155 100%)',
    tekstKleur: '#f8fafc',
    accent: '#818cf8',
    alt: { uk: 'Темний графітовий студійний фон', nl: 'Donkere grafietachtergrond voor portfolio' },
  },
  {
    id: 'voorraad-indigo-aurora',
    titel: { uk: 'Північне сяйво', nl: 'Noorderlicht' },
    categorie: { uk: 'Продукт', nl: 'Product' },
    achtergrond: 'linear-gradient(135deg, #312e81 0%, #4c1d95 52%, #0f766e 100%)',
    tekstKleur: '#f5f3ff',
    accent: '#c084fc',
    alt: { uk: 'Абстрактний індиго-бірюзовий градієнт', nl: 'Abstract indigo-turkoois verloop' },
  },
  {
    id: 'voorraad-munt-licht',
    titel: { uk: 'Свіжа м’ята', nl: 'Frisse munt' },
    categorie: { uk: 'Екологія', nl: 'Natuur' },
    achtergrond: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 55%, #a7f3d0 100%)',
    tekstKleur: '#064e3b',
    accent: '#059669',
    alt: { uk: 'М’який світло-зелений абстрактний фон', nl: 'Zachte lichtgroene abstracte achtergrond' },
  },
];

const ascii = (bytes: Uint8Array, start: number, len: number): string => {
  let out = '';
  const end = Math.min(bytes.length, start + len);
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
};

/** Перевіряє справжній бінарний заголовок растрового зображення (magic-bytes). Відхиляє SVG, HTML, EXE, ZIP тощо. */
export function herkenAfbeeldingMagicBytes(bytes: Uint8Array, maxBytes = MAX_MEDIA_BESTAND_BYTES): MagicBytesResultaat {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) {
    return { ok: false, reden: 'BESTAND_TE_KLEIN' };
  }
  if (bytes.byteLength > maxBytes) {
    return { ok: false, reden: 'BESTAND_TE_GROOT' };
  }

  // Явно блокуємо текстові SVG/XML/HTML-підробки (початок буфера, щоб не хибно відхиляти JPEG/PNG із XMP-метаданими)
  const kopTekst = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 256)))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  if (
    kopTekst.startsWith('<svg')
    || kopTekst.startsWith('<?xml')
    || kopTekst.startsWith('<!doctype')
    || kopTekst.startsWith('<html')
    || kopTekst.startsWith('<script')
  ) {
    return { ok: false, reden: 'SVG_OF_HTML_NIET_TOEGESTAAN' };
  }

  // Блокуємо виконувані файли MZ (PE/EXE) та ELF, а також ZIP
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return { ok: false, reden: 'UITVOERBAAR_BESTAND_NIET_TOEGESTAAN' };
  }
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return { ok: false, reden: 'ELF_NIET_TOEGESTAAN' };
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return { ok: false, reden: 'ZIP_NIET_TOEGESTAAN' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89
    && bytes[1] === 0x50
    && bytes[2] === 0x4e
    && bytes[3] === 0x47
    && bytes[4] === 0x0d
    && bytes[5] === 0x0a
    && bytes[6] === 0x1a
    && bytes[7] === 0x0a
  ) {
    return { ok: true, mime: 'image/png', extensie: 'png' };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, mime: 'image/jpeg', extensie: 'jpg' };
  }

  // GIF87a / GIF89a
  const gifHdr = ascii(bytes, 0, 6);
  if (gifHdr === 'GIF87a' || gifHdr === 'GIF89a') {
    return { ok: true, mime: 'image/gif', extensie: 'gif' };
  }

  // WebP: RIFF....WEBP
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { ok: true, mime: 'image/webp', extensie: 'webp' };
  }

  // AVIF: ISO BMFF ....ftypavif / ....ftypavis / ....ftypmif1...avif
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const major = ascii(bytes, 8, 4);
    if (major === 'avif' || major === 'avis') {
      return { ok: true, mime: 'image/avif', extensie: 'avif' };
    }
    if (major === 'mif1' || major === 'msf1') {
      const ftypGrootte = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
      const boxEinde = ftypGrootte >= 16 ? Math.min(bytes.length, ftypGrootte, 128) : Math.min(bytes.length, 64);
      for (let pos = 16; pos + 4 <= boxEinde; pos += 4) {
        const merk = ascii(bytes, pos, 4);
        if (merk === 'avif' || merk === 'avis') {
          return { ok: true, mime: 'image/avif', extensie: 'avif' };
        }
      }
    }
  }

  if (kopTekst.includes('<svg')) {
    return { ok: false, reden: 'SVG_OF_HTML_NIET_TOEGESTAAN' };
  }

  return { ok: false, reden: 'ONBEKEND_FORMAAT' };
}

/** Розширений перевіряльник для Блоку 6: растрові зображення + MP4/WebM + MP3/OGG/WAV + Lottie JSON + безпечний SVG + PDF (до 100 МБ). */
export function herkenUitgebreideMediaMagicBytes(
  bytes: Uint8Array,
  maxBytes = MAX_UITGEBREIDE_MEDIA_BYTES,
  hintBestandsnaam = '',
): MagicBytesResultaat {
  const basis = herkenAfbeeldingMagicBytes(bytes, maxBytes);
  if (basis.ok) return basis;
  if (basis.reden === 'BESTAND_TE_GROOT' || basis.reden === 'BESTAND_TE_KLEIN') return basis;
  if (
    basis.reden === 'UITVOERBAAR_BESTAND_NIET_TOEGESTAAN'
    || basis.reden === 'ELF_NIET_TOEGESTAAN'
    || basis.reden === 'ZIP_NIET_TOEGESTAAN'
  ) {
    return basis;
  }

  // MP4: ISO BMFF ....ftypisom / mp42 / iso2 / M4V / avc1
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const major = ascii(bytes, 8, 4);
    if (['isom', 'mp41', 'mp42', 'iso2', 'iso5', 'M4V ', 'avc1'].includes(major)) {
      return { ok: true, mime: 'video/mp4', extensie: 'mp4' };
    }
  }

  // WebM: EBML header 1A 45 DF A3 + 'webm'
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const hdr = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 64))).toString('latin1').toLowerCase();
    if (hdr.includes('webm')) {
      return { ok: true, mime: 'video/webm', extensie: 'webm' };
    }
  }

  // WAV: RIFF....WAVE
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') {
    return { ok: true, mime: 'audio/wav', extensie: 'wav' };
  }

  // OGG: OggS
  if (ascii(bytes, 0, 4) === 'OggS') {
    return { ok: true, mime: 'audio/ogg', extensie: 'ogg' };
  }

  // MP3: ID3 or MPEG sync frame (FF FB / FF F3 / FF F2)
  if (ascii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2))) {
    return { ok: true, mime: 'audio/mpeg', extensie: 'mp3' };
  }

  // PDF: %PDF-
  if (ascii(bytes, 0, 5) === '%PDF-') {
    return { ok: true, mime: 'application/pdf', extensie: 'pdf' };
  }

  const tekst = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 2_097_152)))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trim();

  // HTML та скрипти завжди заборонені
  const laag = tekst.toLowerCase();
  if (laag.startsWith('<!doctype') || laag.startsWith('<html') || laag.startsWith('<script')) {
    return { ok: false, reden: 'SVG_OF_HTML_NIET_TOEGESTAAN' };
  }

  // Санітизований SVG (лише коли розширення .svg або явний кореневий <svg>, без скриптів/on*/foreignObject)
  if (laag.startsWith('<svg') || (laag.startsWith('<?xml') && laag.includes('<svg'))) {
    if (
      /<script/i.test(tekst)
      || /\son[a-z]+\s*=/i.test(tekst)
      || /javascript:/i.test(tekst)
      || /<foreignObject/i.test(tekst)
      || /<iframe/i.test(tekst)
    ) {
      return { ok: false, reden: 'ONVEILIGE_SVG_GEWEIGERD' };
    }
    return { ok: true, mime: 'image/svg+xml', extensie: 'svg' };
  }

  // Lottie / JSON (до 2 МБ тексту)
  if ((tekst.startsWith('{') && tekst.endsWith('}')) || (tekst.startsWith('[') && tekst.endsWith(']'))) {
    if (bytes.byteLength <= 2 * 1024 * 1024 && !/__proto__|constructor|<script/i.test(tekst)) {
      try {
        JSON.parse(tekst);
        if (hintBestandsnaam.toLowerCase().endsWith('.json') || tekst.includes('"layers"') || tekst.includes('"v"')) {
          return { ok: true, mime: 'application/json', extensie: 'json' };
        }
      } catch {
        // невалідний JSON
      }
    }
  }

  return basis;
}

export function decodeBase64NaarBytes(invoer: string, maxBytes = MAX_MEDIA_BESTAND_BYTES): Uint8Array | null {
  const raw = String(invoer || '').trim();
  if (!raw) return null;
  const comma = raw.indexOf(',');
  const b64 = raw.startsWith('data:') && comma > 0 ? raw.slice(comma + 1) : raw;
  const schoon = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(schoon)) return null;
  const geschat = Math.floor((schoon.length * 3) / 4);
  if (geschat > maxBytes + 64) return null;
  const buf = Buffer.from(schoon, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

const schoneBestandsnaam = (naam: string, extensie: string): string => {
  const basis = knipVeilig(naam, 120)
    .replace(/[/\\:*?"<>|]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return basis || `afbeelding.${extensie}`;
};

export interface MediaLijstResultaat {
  items: MediaBestandItem[];
  totaalBytes: number;
  maxBytes: number | null;
  maxAantal: number | null;
}

export interface MediaOpslagOpties {
  maxAantal?: number | null;
  maxBytes?: number | null;
  maxBestandBytes?: number;
  staUitgebreidToe?: boolean;
  opslagDir?: string;
}

export interface SiteBouwerMediaOpslag {
  lijstMedia(
    lade: Lade,
    siteId: string,
    opties?: { mapId?: string | null; prullenbak?: boolean; zoek?: string; soort?: string },
  ): Promise<MediaLijstResultaat>;
  voegMediaToe(
    lade: Lade,
    invoer: {
      siteId: string;
      bestandsnaam: string;
      bytes: Uint8Array;
      breedte?: number | null;
      hoogte?: number | null;
      altTekst?: string;
      mapId?: string | null;
      focalX?: number;
      focalY?: number;
      studioRecept?: FotoStudioRecept | null;
      bronMediaId?: string | null;
      variantSleutel?: string;
    },
  ): Promise<MediaBestandItem>;
  verwijderMedia(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<boolean>;
  herstelMedia?(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<MediaBestandItem | null>;
  verwijderMediaDefinitief?(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<boolean>;
  verplaatsNaarMap?(lade: Lade, invoer: { siteId: string; mediaId: string; mapId: string | null }): Promise<MediaBestandItem | null>;
  werkAltTekstBij(lade: Lade, invoer: { siteId: string; mediaId: string; altTekst: string }): Promise<MediaBestandItem | null>;
  werkStudioBij?(
    lade: Lade,
    invoer: {
      siteId: string;
      mediaId: string;
      focalX?: number;
      focalY?: number;
      studioRecept?: FotoStudioRecept | null;
      altTekst?: string;
      afgeleideBytes?: Uint8Array;
      afgeleideNaam?: string;
      breedte?: number | null;
      hoogte?: number | null;
      variantSleutel?: string;
    },
  ): Promise<{ item: MediaBestandItem; variant?: MediaBestandItem } | null>;
  lijstMappen?(lade: Lade, siteId: string): Promise<MediaMapItem[]>;
  maakMap?(lade: Lade, invoer: { siteId: string; naam: string; bovenMapId?: string | null }): Promise<MediaMapItem>;
  verwijderMap?(lade: Lade, invoer: { siteId: string; mapId: string }): Promise<boolean>;
  haalPubliekMediaBestand?(
    mediaId: string,
    variantSleutel?: string,
  ): Promise<{ bytes: Buffer; mimeType: ToegestaneMediaMime; sha256: string; bestandsnaam: string } | null>;
}

const leesEnvGetalOfNull = (naam: string, standaard: number | null): number | null => {
  const raw = String(process.env[naam] ?? '').trim();
  if (!raw) return standaard;
  if (raw === '0' || raw.toLowerCase() === 'unlimited' || raw.toLowerCase() === 'null') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : standaard;
};

const bytesVanDataUri = (dataUri: string): Buffer | null => {
  const comma = dataUri.indexOf(',');
  if (!dataUri.startsWith('data:') || comma < 0) return null;
  try {
    return Buffer.from(dataUri.slice(comma + 1), 'base64');
  } catch {
    return null;
  }
};

function mediaSoortKomtOvereen(mime: string, soort: string): boolean {
  if (!soort || soort === 'alle') return true;
  if (soort === 'afbeelding') return mime.startsWith('image/');
  if (soort === 'video') return mime.startsWith('video/');
  if (soort === 'audio') return mime.startsWith('audio/');
  if (soort === 'lottie') return mime === 'application/json';
  if (soort === 'document') return mime === 'application/pdf';
  return true;
}

/**
 * Сховище медіафайлів у пам’яті з ізоляцією (userId, ruimte).
 * За виклику без аргументів зберігає квоти 50 файлів / 25 МБ / 2 МБ на файл для сумісності з `sitebouwer-004.test.ts`.
 */
export function geheugenSiteBouwerMediaOpslag(opties: MediaOpslagOpties = {}): SiteBouwerMediaOpslag {
  const maxAantal = opties.maxAantal === undefined ? MAX_MEDIA_PER_SITE_AANTAL : opties.maxAantal;
  const maxBytes = opties.maxBytes === undefined ? MAX_MEDIA_PER_SITE_BYTES : opties.maxBytes;
  const maxBestandBytes = opties.maxBestandBytes ?? (opties.staUitgebreidToe ? MAX_UITGEBREIDE_MEDIA_BYTES : MAX_MEDIA_BESTAND_BYTES);
  const staUitgebreidToe = opties.staUitgebreidToe === true;

  const items: Array<MediaBestandItem & { eigenaarKey: string }> = [];
  const mappen: Array<MediaMapItem & { eigenaarKey: string }> = [];
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  return {
    async lijstMedia(lade, siteId, filterOpties = {}) {
      const k = sleutel(lade);
      const prullenbak = filterOpties.prullenbak === true;
      const zoek = String(filterOpties.zoek || '').trim().toLowerCase();
      const soort = String(filterOpties.soort || '');
      const heeftMapFilter = filterOpties.mapId !== undefined;

      const alleActiefVoorQuotum = items.filter((it) => it.eigenaarKey === k && it.siteId === siteId && !it.verwijderdOp);
      const totaalBytes = alleActiefVoorQuotum.reduce((acc, it) => acc + it.bytes, 0);

      const gefilterd = items
        .filter((it) => {
          if (it.eigenaarKey !== k || it.siteId !== siteId) return false;
          if (prullenbak) return Boolean(it.verwijderdOp);
          if (it.verwijderdOp) return false;
          if (heeftMapFilter && (it.mapId ?? null) !== (filterOpties.mapId ?? null)) return false;
          if (zoek && !it.bestandsnaam.toLowerCase().includes(zoek) && !it.altTekst.toLowerCase().includes(zoek)) return false;
          if (soort && !mediaSoortKomtOvereen(it.mimeType, soort)) return false;
          return true;
        })
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp))
        .map(({ eigenaarKey: _e, ...rest }) => ({ ...rest }));

      return {
        items: gefilterd,
        totaalBytes,
        maxBytes,
        maxAantal,
      };
    },

    async voegMediaToe(lade, invoer) {
      if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
      const magic = staUitgebreidToe
        ? herkenUitgebreideMediaMagicBytes(invoer.bytes, maxBestandBytes, invoer.bestandsnaam)
        : herkenAfbeeldingMagicBytes(invoer.bytes, maxBestandBytes);
      if (!magic.ok) throw new SiteBouwerFout(magic.reden, 400);

      const k = sleutel(lade);
      const huidige = items.filter((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && !it.verwijderdOp);
      if (maxAantal !== null && huidige.length >= maxAantal) {
        throw new SiteBouwerFout('MEDIA_AANTAL_QUOTUM', 400);
      }
      const huidigBytes = huidige.reduce((acc, it) => acc + it.bytes, 0);
      if (maxBytes !== null && huidigBytes + invoer.bytes.byteLength > maxBytes) {
        throw new SiteBouwerFout('MEDIA_QUOTUM_OVERSCHREDEN', 400);
      }

      const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
      const dataUri = `data:${magic.mime};base64,${Buffer.from(invoer.bytes).toString('base64')}`;
      const focalX = typeof invoer.focalX === 'number' && Number.isFinite(invoer.focalX) ? Math.min(100, Math.max(0, invoer.focalX)) : 50;
      const focalY = typeof invoer.focalY === 'number' && Number.isFinite(invoer.focalY) ? Math.min(100, Math.max(0, invoer.focalY)) : 50;

      const nieuw: MediaBestandItem & { eigenaarKey: string } = {
        eigenaarKey: k,
        id: randomUUID(),
        siteId: invoer.siteId,
        mapId: invoer.mapId ?? null,
        bestandsnaam: schoneBestandsnaam(invoer.bestandsnaam, magic.extensie),
        mimeType: magic.mime,
        bytes: invoer.bytes.byteLength,
        breedte: typeof invoer.breedte === 'number' && invoer.breedte > 0 ? Math.round(invoer.breedte) : null,
        hoogte: typeof invoer.hoogte === 'number' && invoer.hoogte > 0 ? Math.round(invoer.hoogte) : null,
        altTekst: knipVeilig(invoer.altTekst ?? '', 300),
        dataUri,
        sha256,
        focalX,
        focalY,
        studioRecept: invoer.studioRecept ? normaliseerFotoStudioRecept(invoer.studioRecept) : null,
        bronMediaId: invoer.bronMediaId ?? null,
        variantSleutel: invoer.variantSleutel ? knipVeilig(invoer.variantSleutel, 120) : '',
        verwijderdOp: null,
        aangemaaktOp: new Date().toISOString(),
      };
      items.push(nieuw);
      const { eigenaarKey: _e, ...pub } = nieuw;
      return { ...pub };
    },

    async verwijderMedia(lade, invoer) {
      const k = sleutel(lade);
      const gevonden = items.find((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId && !it.verwijderdOp);
      if (!gevonden) return false;
      gevonden.verwijderdOp = new Date().toISOString();
      return true;
    },

    async herstelMedia(lade, invoer) {
      const k = sleutel(lade);
      const gevonden = items.find((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId && Boolean(it.verwijderdOp));
      if (!gevonden) return null;
      gevonden.verwijderdOp = null;
      const { eigenaarKey: _e, ...pub } = gevonden;
      return { ...pub };
    },

    async verwijderMediaDefinitief(lade, invoer) {
      const k = sleutel(lade);
      const idx = items.findIndex((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId);
      if (idx < 0) return false;
      items.splice(idx, 1);
      return true;
    },

    async verplaatsNaarMap(lade, invoer) {
      const k = sleutel(lade);
      const gevonden = items.find((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId);
      if (!gevonden) return null;
      gevonden.mapId = invoer.mapId ?? null;
      const { eigenaarKey: _e, ...pub } = gevonden;
      return { ...pub };
    },

    async werkAltTekstBij(lade, invoer) {
      const k = sleutel(lade);
      const gevonden = items.find((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId);
      if (!gevonden) return null;
      gevonden.altTekst = knipVeilig(invoer.altTekst, 300);
      const { eigenaarKey: _e, ...pub } = gevonden;
      return { ...pub };
    },

    async werkStudioBij(lade, invoer) {
      const k = sleutel(lade);
      const gevonden = items.find((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId);
      if (!gevonden) return null;
      if (typeof invoer.focalX === 'number' && Number.isFinite(invoer.focalX)) {
        gevonden.focalX = Math.min(100, Math.max(0, invoer.focalX));
      }
      if (typeof invoer.focalY === 'number' && Number.isFinite(invoer.focalY)) {
        gevonden.focalY = Math.min(100, Math.max(0, invoer.focalY));
      }
      if (invoer.studioRecept !== undefined) {
        gevonden.studioRecept = invoer.studioRecept ? normaliseerFotoStudioRecept(invoer.studioRecept) : null;
      }
      if (typeof invoer.altTekst === 'string') {
        gevonden.altTekst = knipVeilig(invoer.altTekst, 300);
      }

      let variant: MediaBestandItem | undefined;
      if (invoer.afgeleideBytes && invoer.afgeleideBytes.byteLength >= 12) {
        variant = await this.voegMediaToe(lade, {
          siteId: invoer.siteId,
          bestandsnaam: invoer.afgeleideNaam || `crop-${gevonden.bestandsnaam}`,
          bytes: invoer.afgeleideBytes,
          breedte: invoer.breedte,
          hoogte: invoer.hoogte,
          altTekst: gevonden.altTekst,
          mapId: gevonden.mapId ?? null,
          focalX: gevonden.focalX,
          focalY: gevonden.focalY,
          studioRecept: gevonden.studioRecept,
          bronMediaId: gevonden.id,
          variantSleutel: invoer.variantSleutel || `${invoer.breedte || 0}x${invoer.hoogte || 0}`,
        });
      }

      const { eigenaarKey: _e, ...pub } = gevonden;
      return { item: { ...pub }, ...(variant ? { variant } : {}) };
    },

    async lijstMappen(lade, siteId) {
      const k = sleutel(lade);
      return mappen
        .filter((m) => m.eigenaarKey === k && m.siteId === siteId)
        .sort((a, b) => a.pad.localeCompare(b.pad))
        .map(({ eigenaarKey: _e, ...rest }) => ({ ...rest }));
    },

    async maakMap(lade, invoer) {
      const k = sleutel(lade);
      const naam = knipVeilig(invoer.naam, 80).replace(/[/\\]/g, '-').trim();
      if (!naam) throw new SiteBouwerFout('MAP_NAAM_ONGELDIG', 400);
      const boven = invoer.bovenMapId ? mappen.find((m) => m.eigenaarKey === k && m.siteId === invoer.siteId && m.id === invoer.bovenMapId) : null;
      const pad = boven ? `${boven.pad === '/' ? '' : boven.pad}/${naam}` : `/${naam}`;
      const bestaat = mappen.find((m) => m.eigenaarKey === k && m.siteId === invoer.siteId && m.bovenMapId === (boven?.id ?? null) && m.naam.toLowerCase() === naam.toLowerCase());
      if (bestaat) throw new SiteBouwerFout('MAP_BESTAAT_AL', 409);
      const nu = new Date().toISOString();
      const nieuw: MediaMapItem & { eigenaarKey: string } = {
        eigenaarKey: k,
        id: randomUUID(),
        siteId: invoer.siteId,
        bovenMapId: boven?.id ?? null,
        naam,
        pad,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      mappen.push(nieuw);
      const { eigenaarKey: _e, ...pub } = nieuw;
      return { ...pub };
    },

    async verwijderMap(lade, invoer) {
      const k = sleutel(lade);
      const idx = mappen.findIndex((m) => m.eigenaarKey === k && m.siteId === invoer.siteId && m.id === invoer.mapId);
      if (idx < 0) return false;
      mappen.splice(idx, 1);
      for (const it of items) {
        if (it.eigenaarKey === k && it.siteId === invoer.siteId && it.mapId === invoer.mapId) {
          it.mapId = null;
        }
      }
      return true;
    },

    async haalPubliekMediaBestand(mediaId, variantSleutel) {
      const variantMatch = variantSleutel
        ? items.find((it) => it.bronMediaId === mediaId && it.variantSleutel === variantSleutel && !it.verwijderdOp)
        : undefined;
      const doel = variantMatch ?? items.find((it) => it.id === mediaId && !it.verwijderdOp);
      if (!doel) return null;
      const buf = bytesVanDataUri(doel.dataUri);
      if (!buf) return null;
      return {
        bytes: buf,
        mimeType: doel.mimeType,
        sha256: doel.sha256,
        bestandsnaam: doel.bestandsnaam,
      };
    },
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

const mapMediaRij = (r: Record<string, unknown>): MediaBestandItem => ({
  id: String(r.id),
  siteId: String(r.site_id),
  mapId: r.map_id ? String(r.map_id) : null,
  bestandsnaam: String(r.bestandsnaam),
  mimeType: String(r.mime_type) as ToegestaneMediaMime,
  bytes: Number(r.bytes || 0),
  breedte: r.breedte !== null && r.breedte !== undefined ? Number(r.breedte) : null,
  hoogte: r.hoogte !== null && r.hoogte !== undefined ? Number(r.hoogte) : null,
  altTekst: String(r.alt_tekst || ''),
  dataUri: String(r.data_uri || ''),
  opslagPad: r.opslag_pad ? String(r.opslag_pad) : '',
  sha256: String(r.sha256 || ''),
  focalX: r.focal_x !== null && r.focal_x !== undefined ? Number(r.focal_x) : 50,
  focalY: r.focal_y !== null && r.focal_y !== undefined ? Number(r.focal_y) : 50,
  studioRecept: r.studio_recept_json && typeof r.studio_recept_json === 'object' && Object.keys(r.studio_recept_json as object).length > 0
    ? normaliseerFotoStudioRecept(r.studio_recept_json)
    : null,
  bronMediaId: r.bron_media_id ? String(r.bron_media_id) : null,
  variantSleutel: r.variant_sleutel ? String(r.variant_sleutel) : '',
  verwijderdOp: r.verwijderd_op ? new Date(String(r.verwijderd_op)).toISOString() : null,
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
});

const mapMapRij = (r: Record<string, unknown>): MediaMapItem => ({
  id: String(r.id),
  siteId: String(r.site_id),
  bovenMapId: r.boven_map_id ? String(r.boven_map_id) : null,
  naam: String(r.naam),
  pad: String(r.pad || '/'),
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
  bijgewerktOp: new Date(String(r.bijgewerkt_op)).toISOString(),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const schrijfMediaNaarSchijfIndienGeconfigureerd = (siteId: string, mediaId: string, bytes: Uint8Array, ext: string): string => {
  const dir = String(process.env.SITEBOUWER_MEDIA_DIR || '').trim();
  if (!dir) return '';
  try {
    const sub = join(resolve(dir), siteId.replace(/[^a-zA-Z0-9_-]/g, ''));
    mkdirSync(sub, { recursive: true });
    const bestand = `${mediaId}.${ext}`;
    const pad = join(sub, bestand);
    writeFileSync(pad, bytes);
    return pad;
  } catch {
    return '';
  }
};

export const pgSiteBouwerMediaOpslag: SiteBouwerMediaOpslag = {
  async lijstMedia(lade, siteId, filterOpties = {}) {
    const maxBytes = leesEnvGetalOfNull('SITEBOUWER_MEDIA_MAX_BYTES', null);
    const maxAantal = leesEnvGetalOfNull('SITEBOUWER_MEDIA_MAX_AANTAL', null);
    if (!UUID_RE.test(siteId)) {
      return { items: [], totaalBytes: 0, maxBytes, maxAantal };
    }
    return metLade(lade, async (q) => {
      const prullenbak = filterOpties.prullenbak === true;
      const voorwaarden = ['user_id = $1', 'ruimte = $2', 'site_id = $3'];
      const params: unknown[] = [lade.userId, lade.ruimte, siteId];
      if (prullenbak) {
        voorwaarden.push('verwijderd_op IS NOT NULL');
      } else {
        voorwaarden.push('verwijderd_op IS NULL');
      }
      if (!prullenbak && filterOpties.mapId !== undefined) {
        if (filterOpties.mapId === null) {
          voorwaarden.push('map_id IS NULL');
        } else if (UUID_RE.test(filterOpties.mapId)) {
          params.push(filterOpties.mapId);
          voorwaarden.push(`map_id = $${params.length}`);
        }
      }
      const { rows } = await q(
        `SELECT id, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
                focal_x, focal_y, studio_recept_json, bron_media_id, variant_sleutel, verwijderd_op, aangemaakt_op
         FROM app.sitebouwer_media
         WHERE ${voorwaarden.join(' AND ')}
         ORDER BY aangemaakt_op DESC
         LIMIT 300`,
        params,
      );
      const stat = (await q(
        `SELECT COALESCE(SUM(bytes), 0)::bigint AS totaal FROM app.sitebouwer_media WHERE user_id = $1 AND ruimte = $2 AND site_id = $3 AND verwijderd_op IS NULL`,
        [lade.userId, lade.ruimte, siteId],
      )).rows[0];
      const zoek = String(filterOpties.zoek || '').trim().toLowerCase();
      const soort = String(filterOpties.soort || '');
      const items = rows
        .map(mapMediaRij)
        .filter((it) => (!zoek || it.bestandsnaam.toLowerCase().includes(zoek) || it.altTekst.toLowerCase().includes(zoek))
          && (!soort || mediaSoortKomtOvereen(it.mimeType, soort)));
      return {
        items,
        totaalBytes: Number(stat?.totaal || 0),
        maxBytes,
        maxAantal,
      };
    });
  },

  async voegMediaToe(lade, invoer) {
    if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
    if (!UUID_RE.test(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const maxBestandBytes = leesEnvGetalOfNull('SITEBOUWER_MEDIA_MAX_BESTAND_BYTES', MAX_UITGEBREIDE_MEDIA_BYTES) ?? MAX_UITGEBREIDE_MEDIA_BYTES;
    const magic = herkenUitgebreideMediaMagicBytes(invoer.bytes, maxBestandBytes, invoer.bestandsnaam);
    if (!magic.ok) throw new SiteBouwerFout(magic.reden, 400);

    const maxBytes = leesEnvGetalOfNull('SITEBOUWER_MEDIA_MAX_BYTES', null);
    const maxAantal = leesEnvGetalOfNull('SITEBOUWER_MEDIA_MAX_AANTAL', null);
    const mediaId = randomUUID();
    const opslagPad = schrijfMediaNaarSchijfIndienGeconfigureerd(invoer.siteId, mediaId, invoer.bytes, magic.extensie);
    const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
    const dataUri = opslagPad && invoer.bytes.byteLength > 2 * 1024 * 1024
      ? ''
      : `data:${magic.mime};base64,${Buffer.from(invoer.bytes).toString('base64')}`;
    const bestandsnaam = schoneBestandsnaam(invoer.bestandsnaam, magic.extensie);
    const altTekst = knipVeilig(invoer.altTekst ?? '', 300);
    const breedte = typeof invoer.breedte === 'number' && invoer.breedte > 0 ? Math.round(invoer.breedte) : null;
    const hoogte = typeof invoer.hoogte === 'number' && invoer.hoogte > 0 ? Math.round(invoer.hoogte) : null;
    const mapId = invoer.mapId && UUID_RE.test(invoer.mapId) ? invoer.mapId : null;
    const focalX = typeof invoer.focalX === 'number' && Number.isFinite(invoer.focalX) ? Math.min(100, Math.max(0, invoer.focalX)) : 50;
    const focalY = typeof invoer.focalY === 'number' && Number.isFinite(invoer.focalY) ? Math.min(100, Math.max(0, invoer.focalY)) : 50;
    const studioRecept = invoer.studioRecept ? normaliseerFotoStudioRecept(invoer.studioRecept) : {};
    const bronMediaId = invoer.bronMediaId && UUID_RE.test(invoer.bronMediaId) ? invoer.bronMediaId : null;
    const variantSleutel = invoer.variantSleutel ? knipVeilig(invoer.variantSleutel, 120) : '';

    return metLade(lade, async (q) => {
      const siteOk = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
        [invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!siteOk) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      if (maxAantal !== null || maxBytes !== null) {
        const statRij = (await q(
          `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(bytes), 0)::bigint AS totaal
           FROM app.sitebouwer_media WHERE user_id = $1 AND ruimte = $2 AND site_id = $3 AND verwijderd_op IS NULL`,
          [lade.userId, lade.ruimte, invoer.siteId],
        )).rows[0];

        if (maxAantal !== null && Number(statRij?.cnt || 0) >= maxAantal) {
          throw new SiteBouwerFout('MEDIA_AANTAL_QUOTUM', 400);
        }
        if (maxBytes !== null && Number(statRij?.totaal || 0) + invoer.bytes.byteLength > maxBytes) {
          throw new SiteBouwerFout('MEDIA_QUOTUM_OVERSCHREDEN', 400);
        }
      }

      const ins = (await q(
        `INSERT INTO app.sitebouwer_media
           (id, user_id, ruimte, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
            focal_x, focal_y, focal_point_json, studio_recept_json, bron_media_id, variant_sleutel)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb, $18::jsonb, $19, $20)
         RETURNING id, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
                   focal_x, focal_y, studio_recept_json, bron_media_id, variant_sleutel, verwijderd_op, aangemaakt_op`,
        [
          mediaId,
          lade.userId,
          lade.ruimte,
          invoer.siteId,
          mapId,
          bestandsnaam,
          magic.mime,
          invoer.bytes.byteLength,
          breedte,
          hoogte,
          altTekst,
          dataUri,
          opslagPad,
          sha256,
          focalX,
          focalY,
          JSON.stringify({ x: focalX, y: focalY }),
          JSON.stringify(studioRecept),
          bronMediaId,
          variantSleutel,
        ],
      )).rows[0];
      return mapMediaRij(ins);
    });
  },

  async verwijderMedia(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `UPDATE app.sitebouwer_media
         SET verwijderd_op = now()
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 AND verwijderd_op IS NULL`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async herstelMedia(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
    return metLade(lade, async (q) => {
      const r = (await q(
        `UPDATE app.sitebouwer_media
         SET verwijderd_op = NULL
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 AND verwijderd_op IS NOT NULL
         RETURNING id, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
                   focal_x, focal_y, studio_recept_json, bron_media_id, variant_sleutel, verwijderd_op, aangemaakt_op`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      return r ? mapMediaRij(r) : null;
    });
  },

  async verwijderMediaDefinitief(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_media
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async verplaatsNaarMap(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
    const mapId = invoer.mapId && UUID_RE.test(invoer.mapId) ? invoer.mapId : null;
    return metLade(lade, async (q) => {
      const r = (await q(
        `UPDATE app.sitebouwer_media
         SET map_id = $5
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING id, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
                   focal_x, focal_y, studio_recept_json, bron_media_id, variant_sleutel, verwijderd_op, aangemaakt_op`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte, mapId],
      )).rows[0];
      return r ? mapMediaRij(r) : null;
    });
  },

  async werkAltTekstBij(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
    return metLade(lade, async (q) => {
      const alt = knipVeilig(invoer.altTekst, 300);
      const r = (await q(
        `UPDATE app.sitebouwer_media
         SET alt_tekst = $5
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING id, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
                   focal_x, focal_y, studio_recept_json, bron_media_id, variant_sleutel, verwijderd_op, aangemaakt_op`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte, alt],
      )).rows[0];
      return r ? mapMediaRij(r) : null;
    });
  },

  async werkStudioBij(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
    const item = await metLade(lade, async (q) => {
      const huidig = (await q(
        `SELECT focal_x, focal_y, studio_recept_json, alt_tekst, map_id, bestandsnaam
         FROM app.sitebouwer_media WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!huidig) return null;

      const fx = typeof invoer.focalX === 'number' && Number.isFinite(invoer.focalX) ? Math.min(100, Math.max(0, invoer.focalX)) : Number(huidig.focal_x ?? 50);
      const fy = typeof invoer.focalY === 'number' && Number.isFinite(invoer.focalY) ? Math.min(100, Math.max(0, invoer.focalY)) : Number(huidig.focal_y ?? 50);
      const recept = invoer.studioRecept !== undefined
        ? (invoer.studioRecept ? normaliseerFotoStudioRecept(invoer.studioRecept) : {})
        : (huidig.studio_recept_json ?? {});
      const alt = typeof invoer.altTekst === 'string' ? knipVeilig(invoer.altTekst, 300) : String(huidig.alt_tekst || '');

      const upd = (await q(
        `UPDATE app.sitebouwer_media
         SET focal_x = $5, focal_y = $6, focal_point_json = $7::jsonb, studio_recept_json = $8::jsonb, alt_tekst = $9
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING id, site_id, map_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, opslag_pad, sha256,
                   focal_x, focal_y, studio_recept_json, bron_media_id, variant_sleutel, verwijderd_op, aangemaakt_op`,
        [
          invoer.mediaId,
          invoer.siteId,
          lade.userId,
          lade.ruimte,
          fx,
          fy,
          JSON.stringify({ x: fx, y: fy }),
          JSON.stringify(recept),
          alt,
        ],
      )).rows[0];
      return upd ? mapMediaRij(upd) : null;
    });
    if (!item) return null;

    let variant: MediaBestandItem | undefined;
    if (invoer.afgeleideBytes && invoer.afgeleideBytes.byteLength >= 12) {
      variant = await this.voegMediaToe(lade, {
        siteId: invoer.siteId,
        bestandsnaam: invoer.afgeleideNaam || `crop-${item.bestandsnaam}`,
        bytes: invoer.afgeleideBytes,
        breedte: invoer.breedte,
        hoogte: invoer.hoogte,
        altTekst: item.altTekst,
        mapId: item.mapId ?? null,
        focalX: item.focalX,
        focalY: item.focalY,
        studioRecept: item.studioRecept,
        bronMediaId: item.id,
        variantSleutel: invoer.variantSleutel || `${invoer.breedte || 0}x${invoer.hoogte || 0}`,
      });
    }
    return { item, ...(variant ? { variant } : {}) };
  },

  async lijstMappen(lade, siteId) {
    if (!UUID_RE.test(siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT id, site_id, boven_map_id, naam, pad, aangemaakt_op, bijgewerkt_op
         FROM app.sitebouwer_media_mappen
         WHERE user_id = $1 AND ruimte = $2 AND site_id = $3
         ORDER BY pad ASC`,
        [lade.userId, lade.ruimte, siteId],
      );
      return rows.map(mapMapRij);
    });
  },

  async maakMap(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const naam = knipVeilig(invoer.naam, 80).replace(/[/\\]/g, '-').trim();
    if (!naam) throw new SiteBouwerFout('MAP_NAAM_ONGELDIG', 400);
    const bovenMapId = invoer.bovenMapId && UUID_RE.test(invoer.bovenMapId) ? invoer.bovenMapId : null;
    return metLade(lade, async (q) => {
      let bovenPad = '';
      if (bovenMapId) {
        const b = (await q(
          `SELECT pad FROM app.sitebouwer_media_mappen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
          [bovenMapId, invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        if (!b) throw new SiteBouwerFout('MAP_NIET_GEVONDEN', 404);
        bovenPad = String(b.pad || '').replace(/\/+$/, '');
      }
      const pad = `${bovenPad}/${naam}`;
      const ins = (await q(
        `INSERT INTO app.sitebouwer_media_mappen (user_id, ruimte, site_id, boven_map_id, naam, pad)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, site_id, boven_map_id, naam, pad, aangemaakt_op, bijgewerkt_op`,
        [lade.userId, lade.ruimte, invoer.siteId, bovenMapId, naam, pad],
      )).rows[0];
      return mapMapRij(ins);
    });
  },

  async verwijderMap(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mapId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_media_mappen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.mapId, invoer.siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async haalPubliekMediaBestand(mediaId, variantSleutel) {
    if (!UUID_RE.test(mediaId)) return null;
    const sys = getPool('systeem');
    let row: Record<string, unknown> | undefined;
    if (variantSleutel) {
      row = (await sys.query(
        `SELECT mime_type, data_uri, opslag_pad, sha256, bestandsnaam
         FROM app.sitebouwer_media
         WHERE bron_media_id = $1 AND variant_sleutel = $2 AND verwijderd_op IS NULL
         ORDER BY aangemaakt_op DESC LIMIT 1`,
        [mediaId, variantSleutel],
      )).rows[0];
    }
    if (!row) {
      row = (await sys.query(
        `SELECT mime_type, data_uri, opslag_pad, sha256, bestandsnaam
         FROM app.sitebouwer_media
         WHERE id = $1 AND verwijderd_op IS NULL
         LIMIT 1`,
        [mediaId],
      )).rows[0];
    }
    if (!row) return null;
    let buf: Buffer | null = null;
    if (row.opslag_pad && existsSync(String(row.opslag_pad))) {
      buf = readFileSync(String(row.opslag_pad));
    } else if (row.data_uri) {
      buf = bytesVanDataUri(String(row.data_uri));
    }
    if (!buf) return null;
    return {
      bytes: buf,
      mimeType: String(row.mime_type) as ToegestaneMediaMime,
      sha256: String(row.sha256 || ''),
      bestandsnaam: String(row.bestandsnaam || 'afbeelding'),
    };
  },
};

// ---------------------------------------------------------------------------
// Локальний дисковий медіапроксі (без native sharp) з ETag/304 та LQIP
// ---------------------------------------------------------------------------

export interface VitrineMediaProxyInvoer {
  mediaId: string;
  mode?: string;
  w: number;
  h: number;
  q?: number;
  fx?: number;
  fy?: number;
  bestandsnaam?: string;
  lqip?: boolean;
  ifNoneMatch?: string;
  opslag?: SiteBouwerMediaOpslag;
  cacheDir?: string;
}

export interface VitrineMediaProxyAntwoord {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

function schoneCacheSleutel(s: string): string {
  return s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

/** Pure-Node обробник локального медіапроксі (дисковий кеш, ETag/304, межі 1..4096, LQIP). */
export async function verwerkVitrineMediaProxyVerzoek(
  invoer: VitrineMediaProxyInvoer,
): Promise<VitrineMediaProxyAntwoord> {
  const opslag = invoer.opslag ?? pgSiteBouwerMediaOpslag;
  const w = Number(invoer.w);
  const h = Number(invoer.h);
  const q = Number.isFinite(Number(invoer.q)) ? Math.min(100, Math.max(10, Math.round(Number(invoer.q)))) : 82;
  const fx = Number.isFinite(Number(invoer.fx)) ? Math.min(100, Math.max(0, Math.round(Number(invoer.fx)))) : 50;
  const fy = Number.isFinite(Number(invoer.fy)) ? Math.min(100, Math.max(0, Math.round(Number(invoer.fy)))) : 50;
  const mode = invoer.mode === 'fit' ? 'fit' : 'fill';

  const basisKoppen: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };

  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || w > 4096 || h < 1 || h > 4096) {
    return {
      status: 400,
      headers: { ...basisKoppen, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: Buffer.from(JSON.stringify({ ok: false, error: 'MEDIA_AFMETINGEN_ONGELDIG' })),
    };
  }

  if (invoer.lqip) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(w)} ${Math.round(h)}" width="${Math.round(w)}" height="${Math.round(h)}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#cbd5e1"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
    const lqipBuf = Buffer.from(svg, 'utf8');
    const etag = `"sb-lqip-${createHash('sha256').update(lqipBuf).digest('hex').slice(0, 16)}"`;
    if (invoer.ifNoneMatch && invoer.ifNoneMatch.includes(etag)) {
      return {
        status: 304,
        headers: { ...basisKoppen, ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' },
        body: Buffer.alloc(0),
      };
    }
    return {
      status: 200,
      headers: {
        ...basisKoppen,
        'Content-Type': 'image/svg+xml; charset=utf-8',
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Length': String(lqipBuf.byteLength),
      },
      body: lqipBuf,
    };
  }

  const cacheRoot = resolve(invoer.cacheDir || process.env.SITEBOUWER_MEDIA_CACHE_DIR || join(tmpdir(), 'sitebouwer-media-cache'));
  const sleutel = schoneCacheSleutel(`${invoer.mediaId}_${mode}_${Math.round(w)}x${Math.round(h)}_q${q}_fp${fx}_${fy}`);
  const cacheBin = join(cacheRoot, `${sleutel}.bin`);
  const cacheMeta = join(cacheRoot, `${sleutel}.json`);

  if (existsSync(cacheBin) && existsSync(cacheMeta)) {
    try {
      const meta = JSON.parse(readFileSync(cacheMeta, 'utf8')) as { mimeType: string; etag: string };
      if (invoer.ifNoneMatch && invoer.ifNoneMatch.includes(meta.etag)) {
        return {
          status: 304,
          headers: { ...basisKoppen, ETag: meta.etag, 'Cache-Control': 'public, max-age=31536000, immutable' },
          body: Buffer.alloc(0),
        };
      }
      const cached = readFileSync(cacheBin);
      return {
        status: 200,
        headers: {
          ...basisKoppen,
          'Content-Type': meta.mimeType || 'application/octet-stream',
          ETag: meta.etag,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Content-Length': String(cached.byteLength),
          'X-Media-Cache': 'HIT',
        },
        body: cached,
      };
    } catch {
      // пошкоджений кеш перезбираємо нижче
    }
  }

  const variantSleutel = `${Math.round(w)}x${Math.round(h)}`;
  const bestand = opslag.haalPubliekMediaBestand
    ? await opslag.haalPubliekMediaBestand(invoer.mediaId, variantSleutel)
    : null;
  if (!bestand) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: Buffer.from(JSON.stringify({ ok: false, error: 'MEDIA_NIET_GEVONDEN' })),
    };
  }

  const etag = `"sb-media-${(bestand.sha256 || createHash('sha256').update(bestand.bytes).digest('hex')).slice(0, 20)}-${sleutel.slice(-16)}"`;
  try {
    mkdirSync(cacheRoot, { recursive: true });
    writeFileSync(cacheBin, bestand.bytes);
    writeFileSync(cacheMeta, JSON.stringify({ mimeType: bestand.mimeType, etag }));
  } catch {
    // дисковий кеш недоступний — віддаємо напряму без збою
  }

  if (invoer.ifNoneMatch && invoer.ifNoneMatch.includes(etag)) {
    return {
      status: 304,
      headers: { ...basisKoppen, ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' },
      body: Buffer.alloc(0),
    };
  }

  return {
    status: 200,
    headers: {
      ...basisKoppen,
      'Content-Type': bestand.mimeType,
      ETag: etag,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Length': String(bestand.bytes.byteLength),
      'X-Media-Cache': 'MISS',
    },
    body: bestand.bytes,
  };
}

/** HTTP-адаптер для `server/start.ts` (`GET /api/vitrine/media/:id/v1/*`). */
export async function behandelVitrineMediaProxy(
  req: Pick<http.IncomingMessage, 'headers' | 'method'>,
  res: Pick<http.ServerResponse, 'writeHead' | 'end' | 'headersSent'>,
  opts: Omit<VitrineMediaProxyInvoer, 'ifNoneMatch'>,
): Promise<VitrineMediaProxyAntwoord> {
  const ifNoneMatch = String(req.headers['if-none-match'] || '');
  const antwoord = await verwerkVitrineMediaProxyVerzoek({ ...opts, ifNoneMatch });
  if (!res.headersSent) {
    res.writeHead(antwoord.status, antwoord.headers);
    res.end(String(req.method || 'GET').toUpperCase() === 'HEAD' ? Buffer.alloc(0) : antwoord.body);
  }
  return antwoord;
}

// ---------------------------------------------------------------------------
// Захищені маршрути медіатеки (/api/owner/sitebouwer/media/*)
// ---------------------------------------------------------------------------

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerMediaRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  mediaOpslag?: SiteBouwerMediaOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerMediaRoutes(deps: SiteBouwerMediaRouteDeps) {
  const opslag = deps.mediaOpslag ?? pgSiteBouwerMediaOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 60) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json(
          {
            ok: false,
            error: 'VLAG_UIT',
            messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer-media:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  const afhandelen = (err: unknown) => {
    if (err instanceof SiteBouwerFout) {
      return json({ ok: false, error: err.code, details: err.details ?? null }, err.status);
    }
    throw err;
  };

  const audit = async (userId: string, action: string, lade: Lade, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details: { ...details, ruimte: lade.ruimte },
    }).catch(() => undefined);
  };

  return {
    'POST /api/owner/sitebouwer/media/lijst': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'lijst', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const res = await opslag.lijstMedia(r.lade, siteId, {
          ...(r.body.mapId !== undefined ? { mapId: r.body.mapId === null ? null : String(r.body.mapId) } : {}),
          ...(r.body.prullenbak === true ? { prullenbak: true } : {}),
          ...(typeof r.body.zoek === 'string' ? { zoek: r.body.zoek } : {}),
          ...(typeof r.body.soort === 'string' ? { soort: r.body.soort } : {}),
        });
        const mappen = opslag.lijstMappen ? await opslag.lijstMappen(r.lade, siteId) : [];
        return json({ ok: true, ruimte: r.lade.ruimte, ...res, mappen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/uploaden': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'uploaden', 30);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const bestandsnaam = String(r.body.bestandsnaam || 'afbeelding');
        const rawB64 = String(r.body.dataBase64 || r.body.dataUri || '');
        const bytes = decodeBase64NaarBytes(rawB64, MAX_UITGEBREIDE_MEDIA_BYTES);
        if (!bytes) return json({ ok: false, error: 'ONGELDIGE_MEDIA_DATA' }, 400);
        const item = await opslag.voegMediaToe(r.lade, {
          siteId,
          bestandsnaam,
          bytes,
          breedte: typeof r.body.breedte === 'number' ? r.body.breedte : null,
          hoogte: typeof r.body.hoogte === 'number' ? r.body.hoogte : null,
          altTekst: typeof r.body.altTekst === 'string' ? r.body.altTekst : '',
          mapId: typeof r.body.mapId === 'string' && r.body.mapId ? r.body.mapId : null,
          focalX: typeof r.body.focalX === 'number' ? r.body.focalX : 50,
          focalY: typeof r.body.focalY === 'number' ? r.body.focalY : 50,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.media.geupload', r.lade, {
          siteId,
          mediaId: item.id,
          mimeType: item.mimeType,
          bytes: item.bytes,
        });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const definitief = r.body.definitief === true;
        const gewist = definitief && opslag.verwijderMediaDefinitief
          ? await opslag.verwijderMediaDefinitief(r.lade, { siteId, mediaId })
          : await opslag.verwijderMedia(r.lade, { siteId, mediaId });
        if (!gewist) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, definitief ? 'owner.sitebouwer.media.prullenbak' : 'owner.sitebouwer.media.verwijderd', r.lade, {
          siteId,
          mediaId,
          definitief,
        });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/herstellen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'herstellen', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId || !opslag.herstelMedia) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const hersteld = await opslag.herstelMedia(r.lade, { siteId, mediaId });
        if (!hersteld) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.prullenbak', r.lade, { siteId, mediaId, actie: 'hersteld' });
        return json({ ok: true, item: hersteld });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/studio/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'studio', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId || !opslag.werkStudioBij) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        let afgeleideBytes: Uint8Array | undefined;
        if (typeof r.body.afgeleideBase64 === 'string' && r.body.afgeleideBase64.trim()) {
          afgeleideBytes = decodeBase64NaarBytes(r.body.afgeleideBase64, MAX_UITGEBREIDE_MEDIA_BYTES) ?? undefined;
        }
        const uit = await opslag.werkStudioBij(r.lade, {
          siteId,
          mediaId,
          focalX: typeof r.body.focalX === 'number' ? r.body.focalX : undefined,
          focalY: typeof r.body.focalY === 'number' ? r.body.focalY : undefined,
          studioRecept: r.body.studioRecept ? normaliseerFotoStudioRecept(r.body.studioRecept) : undefined,
          altTekst: typeof r.body.altTekst === 'string' ? r.body.altTekst : undefined,
          afgeleideBytes,
          afgeleideNaam: typeof r.body.afgeleideNaam === 'string' ? r.body.afgeleideNaam : undefined,
          breedte: typeof r.body.breedte === 'number' ? r.body.breedte : null,
          hoogte: typeof r.body.hoogte === 'number' ? r.body.hoogte : null,
          variantSleutel: typeof r.body.variantSleutel === 'string' ? r.body.variantSleutel : undefined,
        });
        if (!uit) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.bewerken', r.lade, {
          siteId,
          mediaId,
          metAfgeleide: Boolean(uit.variant),
        });
        return json({ ok: true, ...uit });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/mappen/lijst': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'mappen-lijst', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const mappen = opslag.lijstMappen ? await opslag.lijstMappen(r.lade, siteId) : [];
        return json({ ok: true, mappen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/mappen/maken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'mappen-maken', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const naam = String(r.body.naam || '');
        const bovenMapId = typeof r.body.bovenMapId === 'string' && r.body.bovenMapId ? r.body.bovenMapId : null;
        if (!siteId || !naam || !opslag.maakMap) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const map = await opslag.maakMap(r.lade, { siteId, naam, bovenMapId });
        await audit(r.auth.user.id, 'owner.sitebouwer.media.map', r.lade, { siteId, mapId: map.id, pad: map.pad });
        return json({ ok: true, map });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/mappen/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'mappen-verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mapId = String(r.body.mapId || '');
        if (!siteId || !mapId || !opslag.verwijderMap) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const ok = await opslag.verwijderMap(r.lade, { siteId, mapId });
        if (!ok) return json({ ok: false, error: 'MAP_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.map', r.lade, { siteId, mapId, verwijderd: true });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/verplaats': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verplaats', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        const mapId = typeof r.body.mapId === 'string' && r.body.mapId ? r.body.mapId : null;
        if (!siteId || !mediaId || !opslag.verplaatsNaarMap) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const item = await opslag.verplaatsNaarMap(r.lade, { siteId, mediaId, mapId });
        if (!item) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.map', r.lade, { siteId, mediaId, mapId });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/voorraad': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'voorraad', 120);
      if ('fout' in r) return r.fout;
      return json({ ok: true, kaarten: MEDIA_VOORRAAD_KAARTEN });
    }],
  };
}
