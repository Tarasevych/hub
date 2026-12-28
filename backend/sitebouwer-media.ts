// SITEBOUWER-004 / SITEBOUWER-008 — медіатека конструктора: перевірка magic-bytes (PNG/JPEG/GIF/WebP/AVIF),
// папки, кошик (soft-delete), теги, точка фокусу, рецепти Фотостудії, конфігуровані квоти без штучного ліміту 50 файлів,
// ізоляція за (user_id, ruimte) і локальний Image-Proxy (0 €) з ETag, Cache-Control, LQIP і пам’яттєвим/дисковим кешем.
// Без прямого імпорту `vlaggen` — `vlagAan` передається через `deps`.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { verwerkAfbeeldingBytes } from './sitebouwer-beeld-verwerker';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  STANDAARD_FOCAL_POINT,
  STANDAARD_FOTO_BEWERKING,
  bouwVitrineMediaProxyUrl,
  normaliseerFocalPoint,
  normaliseerFotoBewerkingSpec,
  normaliseerMapPad,
  normaliseerMediaTags,
  parseerVitrineMediaProxyPad,
  type FocalPoint,
  type FotoBewerkingSpec,
} from '../shared/sitebouwer-fotostudio-en-geo';
import { knipVeilig } from '../shared/tekst-veilig';

export const MAX_MEDIA_BESTAND_BYTES = 2 * 1024 * 1024; // 2 МБ (відповідає CHECK у міграції 0373)
export const MAX_MEDIA_PER_SITE_AANTAL = 500; // Безпечна межа без штучного SaaS-ліміту 50 файлів
export const MAX_MEDIA_PER_SITE_BYTES = 25 * 1024 * 1024; // 25 МБ

export type ToegestaneMediaMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/avif'
  | 'image/gif';

export type MagicBytesResultaat =
  | { ok: true; mime: ToegestaneMediaMime; extensie: string }
  | { ok: false; reden: string };

export interface MediaBestandItem {
  id: string;
  siteId: string;
  bestandsnaam: string;
  mimeType: ToegestaneMediaMime;
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  dataUri: string;
  sha256: string;
  aangemaaktOp: string;
  mapPad: string;
  verwijderdOp: string | null;
  tags: string[];
  focalPoint: FocalPoint;
  bewerkingen: FotoBewerkingSpec;
  proxyUrl: string;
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

/** Перевіряє справжній бінарний заголовок файлу (magic-bytes). Відхиляє SVG, HTML, EXE, ZIP тощо. */
export function herkenAfbeeldingMagicBytes(bytes: Uint8Array): MagicBytesResultaat {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) {
    return { ok: false, reden: 'BESTAND_TE_KLEIN' };
  }
  if (bytes.byteLength > MAX_MEDIA_BESTAND_BYTES) {
    return { ok: false, reden: 'BESTAND_TE_GROOT' };
  }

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

  if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return { ok: false, reden: 'UITVOERBAAR_BESTAND_NIET_TOEGESTAAN' };
  }
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return { ok: false, reden: 'ELF_NIET_TOEGESTAAN' };
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return { ok: false, reden: 'ZIP_NIET_TOEGESTAAN' };
  }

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

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, mime: 'image/jpeg', extensie: 'jpg' };
  }

  const gifHdr = ascii(bytes, 0, 6);
  if (gifHdr === 'GIF87a' || gifHdr === 'GIF89a') {
    return { ok: true, mime: 'image/gif', extensie: 'gif' };
  }

  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { ok: true, mime: 'image/webp', extensie: 'webp' };
  }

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

export function decodeBase64NaarBytes(invoer: string): Uint8Array | null {
  const raw = String(invoer || '').trim();
  if (!raw) return null;
  const comma = raw.indexOf(',');
  const b64 = raw.startsWith('data:') && comma > 0 ? raw.slice(comma + 1) : raw;
  const schoon = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(schoon)) return null;
  const geschat = Math.floor((schoon.length * 3) / 4);
  if (geschat > MAX_MEDIA_BESTAND_BYTES + 16) return null;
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

const verrijkProxyUrl = (item: Omit<MediaBestandItem, 'proxyUrl'>): MediaBestandItem => ({
  ...item,
  proxyUrl: bouwVitrineMediaProxyUrl(item.id, {
    w: item.breedte ?? 800,
    h: item.hoogte ?? 600,
    focusX: item.focalPoint.x,
    focusY: item.focalPoint.y,
    naam: item.bestandsnaam,
  }),
});

export interface MediaLijstFilter {
  mapPad?: string;
  prullenbak?: 'actief' | 'alleen' | 'alle';
  tag?: string;
  zoek?: string;
}

export interface MediaOpslagOpties {
  limieten?: {
    maxAantal?: number;
    maxBytes?: number;
  };
  isSiteGepubliceerd?: (siteId: string) => Promise<boolean> | boolean;
  uploadsDir?: string;
}

export interface MediaLijstResultaat {
  items: MediaBestandItem[];
  totaalBytes: number;
  maxBytes: number;
  maxAantal: number;
  mappen?: string[];
  prullenbakAantal?: number;
}

export interface SiteBouwerMediaOpslag {
  lijstMedia(lade: Lade, siteId: string, filter?: MediaLijstFilter): Promise<MediaLijstResultaat>;
  voegMediaToe(
    lade: Lade,
    invoer: {
      siteId: string;
      bestandsnaam: string;
      bytes: Uint8Array;
      breedte?: number | null;
      hoogte?: number | null;
      altTekst?: string;
      mapPad?: string;
      tags?: string[] | string;
      focalPoint?: Partial<FocalPoint>;
      bewerkingen?: Partial<FotoBewerkingSpec> | null;
    },
  ): Promise<MediaBestandItem>;
  verwijderMedia(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<boolean>;
  werkAltTekstBij(lade: Lade, invoer: { siteId: string; mediaId: string; altTekst: string }): Promise<MediaBestandItem | null>;
  werkMediaMetadataBij(
    lade: Lade,
    invoer: {
      siteId: string;
      mediaId: string;
      altTekst?: string;
      mapPad?: string;
      tags?: string[] | string;
      focalPoint?: Partial<FocalPoint>;
      bewerkingen?: Partial<FotoBewerkingSpec> | null;
    },
  ): Promise<MediaBestandItem | null>;
  naarPrullenbak(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<MediaBestandItem | null>;
  herstelUitPrullenbak(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<MediaBestandItem | null>;
  leegPrullenbak(lade: Lade, siteId: string): Promise<number>;
  maakMap?(lade: Lade, invoer: { siteId: string; mapPad: string }): Promise<string[]>;
  haalPubliekeMediaOpId?(mediaId: string): Promise<{ item: MediaBestandItem; bytes: Uint8Array } | null>;
}

const STANDAARD_MEDIA_MAPPEN = ['/', '/held', '/blog', '/producten'] as const;

const filterItems = (alle: MediaBestandItem[], filter?: MediaLijstFilter): MediaBestandItem[] => {
  const modus = filter?.prullenbak ?? 'actief';
  const mapFilter = filter?.mapPad ? normaliseerMapPad(filter.mapPad) : null;
  const tagFilter = filter?.tag ? filter.tag.trim().toLowerCase() : '';
  const zoekFilter = filter?.zoek ? filter.zoek.trim().toLowerCase() : '';

  return alle.filter((it) => {
    const inPrul = Boolean(it.verwijderdOp);
    if (modus === 'actief' && inPrul) return false;
    if (modus === 'alleen' && !inPrul) return false;
    if (mapFilter && mapFilter !== '/' && it.mapPad !== mapFilter && !it.mapPad.startsWith(`${mapFilter}/`)) {
      return false;
    }
    if (tagFilter && !it.tags.some((t) => t.toLowerCase() === tagFilter)) {
      return false;
    }
    if (zoekFilter) {
      const matchNaam = it.bestandsnaam.toLowerCase().includes(zoekFilter);
      const matchAlt = it.altTekst.toLowerCase().includes(zoekFilter);
      const matchTag = it.tags.some((t) => t.toLowerCase().includes(zoekFilter));
      if (!matchNaam && !matchAlt && !matchTag) return false;
    }
    return true;
  });
};

/** Сховище медіафайлів у пам’яті з ізоляцією (userId, ruimte), папками, кошиком, тегами й Фотостудією. */
export function geheugenSiteBouwerMediaOpslag(opties: MediaOpslagOpties = {}): SiteBouwerMediaOpslag {
  type OpgeslagenMedia = MediaBestandItem & { eigenaarKey: string };
  const perSite = new Map<string, OpgeslagenMedia[]>();
  const mappenPerSite = new Map<string, Set<string>>();
  const opId = new Map<string, OpgeslagenMedia>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;
  const siteSleutel = (l: Lade, siteId: string) => `${sleutel(l)}::${siteId}`;
  const effMaxAantal = opties.limieten?.maxAantal ?? MAX_MEDIA_PER_SITE_AANTAL;
  const effMaxBytes = opties.limieten?.maxBytes ?? MAX_MEDIA_PER_SITE_BYTES;

  const stripEigenaar = ({ eigenaarKey: _e, ...rest }: OpgeslagenMedia): MediaBestandItem => ({
    ...rest,
    tags: [...rest.tags],
    focalPoint: { ...rest.focalPoint },
    bewerkingen: { ...rest.bewerkingen, cropRect: { ...rest.bewerkingen.cropRect } },
  });

  return {
    async lijstMedia(lade, siteId, filter) {
      const lijst = perSite.get(siteSleutel(lade, siteId)) ?? [];
      const alle = lijst
        .slice()
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp))
        .map(stripEigenaar);
      const totaalBytes = alle.reduce((acc, it) => acc + it.bytes, 0);
      const prullenbakAantal = alle.filter((it) => Boolean(it.verwijderdOp)).length;
      const extraMappen = [...(mappenPerSite.get(siteSleutel(lade, siteId)) ?? [])];
      const mappen = [...new Set(['/', ...STANDAARD_MEDIA_MAPPEN, ...extraMappen, ...alle.filter((it) => !it.verwijderdOp).map((it) => it.mapPad)])].sort();
      return {
        items: filterItems(alle, filter),
        totaalBytes,
        maxBytes: effMaxBytes,
        maxAantal: Number.isFinite(effMaxAantal) ? effMaxAantal : 100_000,
        mappen,
        prullenbakAantal,
      };
    },

    async voegMediaToe(lade, invoer) {
      if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
      const magic = herkenAfbeeldingMagicBytes(invoer.bytes);
      if (!magic.ok) throw new SiteBouwerFout(magic.reden, 400);

      const sk = siteSleutel(lade, invoer.siteId);
      let huidige = perSite.get(sk);
      if (!huidige) {
        huidige = [];
        perSite.set(sk, huidige);
      }

      if (Number.isFinite(effMaxAantal) && huidige.length >= effMaxAantal) {
        throw new SiteBouwerFout('MEDIA_AANTAL_QUOTUM', 400);
      }
      let huidigBytes = 0;
      for (let i = 0; i < huidige.length; i += 1) huidigBytes += huidige[i].bytes;
      if (Number.isFinite(effMaxBytes) && huidigBytes + invoer.bytes.byteLength > effMaxBytes) {
        throw new SiteBouwerFout('MEDIA_QUOTUM_OVERSCHREDEN', 400);
      }

      const id = randomUUID();
      const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
      const dataUri = `data:${magic.mime};base64,${Buffer.from(invoer.bytes).toString('base64')}`;
      const bestandsnaam = schoneBestandsnaam(invoer.bestandsnaam, magic.extensie);
      const breedte = typeof invoer.breedte === 'number' && invoer.breedte > 0 ? Math.round(invoer.breedte) : null;
      const hoogte = typeof invoer.hoogte === 'number' && invoer.hoogte > 0 ? Math.round(invoer.hoogte) : null;
      const focalPoint = normaliseerFocalPoint(invoer.focalPoint);
      const bewerkingen = normaliseerFotoBewerkingSpec(invoer.bewerkingen);

      const basis: OpgeslagenMedia = {
        eigenaarKey: sleutel(lade),
        ...verrijkProxyUrl({
          id,
          siteId: invoer.siteId,
          bestandsnaam,
          mimeType: magic.mime,
          bytes: invoer.bytes.byteLength,
          breedte,
          hoogte,
          altTekst: knipVeilig(invoer.altTekst ?? '', 300),
          dataUri,
          sha256,
          aangemaaktOp: new Date().toISOString(),
          mapPad: normaliseerMapPad(invoer.mapPad ?? '/'),
          verwijderdOp: null,
          tags: normaliseerMediaTags(invoer.tags),
          focalPoint,
          bewerkingen,
        }),
      };
      huidige.push(basis);
      opId.set(id, basis);
      return stripEigenaar(basis);
    },

    async verwijderMedia(lade, invoer) {
      const lijst = perSite.get(siteSleutel(lade, invoer.siteId));
      if (!lijst) return false;
      const idx = lijst.findIndex((it) => it.id === invoer.mediaId);
      if (idx < 0) return false;
      lijst.splice(idx, 1);
      opId.delete(invoer.mediaId);
      return true;
    },

    async werkAltTekstBij(lade, invoer) {
      return this.werkMediaMetadataBij(lade, {
        siteId: invoer.siteId,
        mediaId: invoer.mediaId,
        altTekst: invoer.altTekst,
      });
    },

    async werkMediaMetadataBij(lade, invoer) {
      const lijst = perSite.get(siteSleutel(lade, invoer.siteId));
      const gevonden = lijst?.find((it) => it.id === invoer.mediaId);
      if (!gevonden) return null;
      if (invoer.altTekst !== undefined) gevonden.altTekst = knipVeilig(invoer.altTekst, 300);
      if (invoer.mapPad !== undefined) gevonden.mapPad = normaliseerMapPad(invoer.mapPad);
      if (invoer.tags !== undefined) gevonden.tags = normaliseerMediaTags(invoer.tags);
      if (invoer.focalPoint !== undefined) {
        gevonden.focalPoint = normaliseerFocalPoint(invoer.focalPoint);
        gevonden.proxyUrl = bouwVitrineMediaProxyUrl(gevonden.id, {
          w: gevonden.breedte ?? 800,
          h: gevonden.hoogte ?? 600,
          focusX: gevonden.focalPoint.x,
          focusY: gevonden.focalPoint.y,
          naam: gevonden.bestandsnaam,
        });
      }
      if (invoer.bewerkingen !== undefined) {
        gevonden.bewerkingen = normaliseerFotoBewerkingSpec(invoer.bewerkingen);
      }
      return stripEigenaar(gevonden);
    },

    async naarPrullenbak(lade, invoer) {
      const lijst = perSite.get(siteSleutel(lade, invoer.siteId));
      const gevonden = lijst?.find((it) => it.id === invoer.mediaId);
      if (!gevonden) return null;
      if (!gevonden.verwijderdOp) {
        gevonden.verwijderdOp = new Date().toISOString();
      }
      return stripEigenaar(gevonden);
    },

    async herstelUitPrullenbak(lade, invoer) {
      const lijst = perSite.get(siteSleutel(lade, invoer.siteId));
      const gevonden = lijst?.find((it) => it.id === invoer.mediaId);
      if (!gevonden) return null;
      gevonden.verwijderdOp = null;
      return stripEigenaar(gevonden);
    },

    async leegPrullenbak(lade, siteId) {
      const sk = siteSleutel(lade, siteId);
      const lijst = perSite.get(sk);
      if (!lijst) return 0;
      const teWissen = lijst.filter((it) => Boolean(it.verwijderdOp));
      for (const it of teWissen) opId.delete(it.id);
      perSite.set(sk, lijst.filter((it) => !it.verwijderdOp));
      return teWissen.length;
    },

    async maakMap(lade, invoer) {
      if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
      const pad = normaliseerMapPad(invoer.mapPad || '/');
      const sk = siteSleutel(lade, invoer.siteId);
      let s = mappenPerSite.get(sk);
      if (!s) {
        s = new Set<string>(STANDAARD_MEDIA_MAPPEN);
        mappenPerSite.set(sk, s);
      }
      if (pad && pad !== '/') s.add(pad);
      const lijst = perSite.get(sk) ?? [];
      return [...new Set(['/', ...s, ...lijst.filter((it) => !it.verwijderdOp).map((it) => it.mapPad)])].sort();
    },

    async haalPubliekeMediaOpId(mediaId) {
      const gevonden = opId.get(mediaId);
      if (!gevonden || gevonden.verwijderdOp) return null;
      if (opties.isSiteGepubliceerd) {
        const ok = await opties.isSiteGepubliceerd(gevonden.siteId);
        if (!ok) return null;
      }
      const bytes = decodeBase64NaarBytes(gevonden.dataUri);
      if (!bytes) return null;
      return { item: stripEigenaar(gevonden), bytes };
    },
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

const parseJsonSafe = <T>(raw: unknown, fallback: T): T => {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) as T; } catch { return fallback; }
  }
  return fallback;
};

const mapMediaRij = (r: Record<string, unknown>): MediaBestandItem => {
  const fp = normaliseerFocalPoint(parseJsonSafe<Partial<FocalPoint>>(r.focal_point_json, STANDAARD_FOCAL_POINT));
  const bewerkingen = normaliseerFotoBewerkingSpec(parseJsonSafe<Partial<FotoBewerkingSpec>>(r.bewerkingen_json, STANDAARD_FOTO_BEWERKING));
  const tags = normaliseerMediaTags(parseJsonSafe<unknown[]>(r.tags_json, []));
  return verrijkProxyUrl({
    id: String(r.id),
    siteId: String(r.site_id),
    bestandsnaam: String(r.bestandsnaam),
    mimeType: String(r.mime_type) as ToegestaneMediaMime,
    bytes: Number(r.bytes || 0),
    breedte: r.breedte !== null && r.breedte !== undefined ? Number(r.breedte) : null,
    hoogte: r.hoogte !== null && r.hoogte !== undefined ? Number(r.hoogte) : null,
    altTekst: String(r.alt_tekst || ''),
    dataUri: String(r.data_uri || ''),
    sha256: String(r.sha256 || ''),
    aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
    mapPad: normaliseerMapPad(r.map_pad ?? '/'),
    verwijderdOp: r.verwijderd_op ? new Date(String(r.verwijderd_op)).toISOString() : null,
    tags,
    focalPoint: fp,
    bewerkingen,
  });
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_LIJST_COLS = `id, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, sha256, aangemaakt_op, map_pad, verwijderd_op, tags_json, focal_point_json, bewerkingen_json`;
const MEDIA_COLS = `id, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, sha256, aangemaakt_op, map_pad, verwijderd_op, tags_json, focal_point_json, bewerkingen_json`;

const MIME_EXT: Record<ToegestaneMediaMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
};

const veiligeGebruikerSegment = (userId: string): string => {
  const s = String(userId || '').trim().replace(/[/\\]+/g, '_').replace(/\.\./g, '_');
  return s || 'onbekend';
};

const resolveMediaUploadsDir = (optDir?: string): string => {
  const raw = (optDir !== undefined ? optDir : process.env.UPLOADS_DIR || '').trim();
  return raw ? raw.replace(/[/\\]+$/, '') : '';
};

const siteMediaBestandPad = (uploadsDir: string, userId: string, mediaId: string, ext: string): string =>
  join(uploadsDir, 'sitebouwer-media', veiligeGebruikerSegment(userId), `${mediaId}.${ext}`);

const probeerMediaBestandVerwijderen = (uploadsDir: string, userId: string, mediaId: string, mimeType: string): void => {
  if (!uploadsDir) return;
  const ext = MIME_EXT[mimeType as ToegestaneMediaMime];
  const kandidaten = ext ? [ext] : Object.values(MIME_EXT);
  for (const e of kandidaten) {
    const pad = siteMediaBestandPad(uploadsDir, userId, mediaId, e);
    try {
      if (existsSync(pad)) unlinkSync(pad);
    } catch {
      /* negeer opschonen van niet-bestaand schijfbestand */
    }
  }
};

export function maakPgSiteBouwerMediaOpslag(opties: MediaOpslagOpties = {}): SiteBouwerMediaOpslag {
  const effMaxAantal = opties.limieten?.maxAantal ?? Number.POSITIVE_INFINITY;
  const effMaxBytes = opties.limieten?.maxBytes ?? MAX_MEDIA_PER_SITE_BYTES;
  const uploadsDir = () => resolveMediaUploadsDir(opties.uploadsDir);

  return {
    async lijstMedia(lade, siteId, filter) {
      if (!UUID_RE.test(siteId)) {
        return {
          items: [],
          totaalBytes: 0,
          maxBytes: effMaxBytes,
          maxAantal: Number.isFinite(effMaxAantal) ? effMaxAantal : 100_000,
          mappen: ['/'],
          prullenbakAantal: 0,
        };
      }
      return metLade(lade, async (q) => {
        const { rows } = await q(
          `SELECT ${MEDIA_LIJST_COLS}
           FROM app.sitebouwer_media
           WHERE user_id = $1 AND ruimte = $2 AND site_id = $3
           ORDER BY aangemaakt_op DESC
           LIMIT 5000`,
          [lade.userId, lade.ruimte, siteId],
        );
        const alle = rows.map(mapMediaRij);
        const totaalBytes = alle.filter((it) => !it.verwijderdOp).reduce((acc, it) => acc + it.bytes, 0);
        const prullenbakAantal = alle.filter((it) => Boolean(it.verwijderdOp)).length;
        let opgeslagenMappen: string[] = [...STANDAARD_MEDIA_MAPPEN];
        try {
          const siteRij = (await q(
            `SELECT media_mappen_json FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [siteId, lade.userId, lade.ruimte],
          )).rows[0];
          const ruweMappen = parseJsonSafe<unknown[]>(siteRij?.media_mappen_json, []);
          if (Array.isArray(ruweMappen) && ruweMappen.length > 0) {
            opgeslagenMappen = ruweMappen.map((m) => normaliseerMapPad(String(m || '/'))).filter(Boolean);
          }
        } catch {
          /* резерв для тестових схем до застосування міграції 0393 */
        }
        const mappen = [...new Set(['/', ...STANDAARD_MEDIA_MAPPEN, ...opgeslagenMappen, ...alle.filter((it) => !it.verwijderdOp).map((it) => it.mapPad)])].sort();
        return {
          items: filterItems(alle, filter),
          totaalBytes,
          maxBytes: effMaxBytes,
          maxAantal: Number.isFinite(effMaxAantal) ? effMaxAantal : 100_000,
          mappen,
          prullenbakAantal,
        };
      });
    },

    async voegMediaToe(lade, invoer) {
      if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
      if (!UUID_RE.test(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const magic = herkenAfbeeldingMagicBytes(invoer.bytes);
      if (!magic.ok) throw new SiteBouwerFout(magic.reden, 400);

      const mediaId = randomUUID();
      const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
      const bestandsnaam = schoneBestandsnaam(invoer.bestandsnaam, magic.extensie);
      const altTekst = knipVeilig(invoer.altTekst ?? '', 300);
      const breedte = typeof invoer.breedte === 'number' && invoer.breedte > 0 ? Math.round(invoer.breedte) : null;
      const hoogte = typeof invoer.hoogte === 'number' && invoer.hoogte > 0 ? Math.round(invoer.hoogte) : null;
      const mapPad = normaliseerMapPad(invoer.mapPad ?? '/');
      const tags = normaliseerMediaTags(invoer.tags);
      const focalPoint = normaliseerFocalPoint(invoer.focalPoint);
      const bewerkingen = normaliseerFotoBewerkingSpec(invoer.bewerkingen);

      const uDir = uploadsDir();
      let schijfPad = '';
      if (uDir) {
        const doel = siteMediaBestandPad(uDir, lade.userId, mediaId, magic.extensie);
        try {
          mkdirSync(join(uDir, 'sitebouwer-media', veiligeGebruikerSegment(lade.userId)), { recursive: true });
          writeFileSync(doel, invoer.bytes);
          schijfPad = doel;
        } catch {
          schijfPad = '';
        }
      }
      // Якщо оригінал збережено на диску, не роздуваємо таблицю БД багатомегабайтною base64-стрічкою
      const dataUri = schijfPad
        ? ''
        : `data:${magic.mime};base64,${Buffer.from(invoer.bytes).toString('base64')}`;

      try {
        return await metLade(lade, async (q) => {
          const siteOk = (await q(
            `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
            [invoer.siteId, lade.userId, lade.ruimte],
          )).rows[0];
          if (!siteOk) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

          const statRij = (await q(
            `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(bytes), 0)::bigint AS totaal
             FROM app.sitebouwer_media WHERE user_id = $1 AND ruimte = $2 AND site_id = $3 AND verwijderd_op IS NULL`,
            [lade.userId, lade.ruimte, invoer.siteId],
          )).rows[0];

          if (Number.isFinite(effMaxAantal) && Number(statRij?.cnt || 0) >= effMaxAantal) {
            throw new SiteBouwerFout('MEDIA_AANTAL_QUOTUM', 400);
          }
          if (Number.isFinite(effMaxBytes) && Number(statRij?.totaal || 0) + invoer.bytes.byteLength > effMaxBytes) {
            throw new SiteBouwerFout('MEDIA_QUOTUM_OVERSCHREDEN', 400);
          }

          const ins = (await q(
            `INSERT INTO app.sitebouwer_media
               (id, user_id, ruimte, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, sha256, map_pad, tags_json, focal_point_json, bewerkingen_json)
             VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb, $16::jsonb)
             RETURNING ${MEDIA_LIJST_COLS}`,
            [
              mediaId,
              lade.userId,
              lade.ruimte,
              invoer.siteId,
              bestandsnaam,
              magic.mime,
              invoer.bytes.byteLength,
              breedte,
              hoogte,
              altTekst,
              dataUri,
              sha256,
              mapPad,
              JSON.stringify(tags),
              JSON.stringify(focalPoint),
              JSON.stringify(bewerkingen),
            ],
          )).rows[0];
          return mapMediaRij(ins);
        });
      } catch (err) {
        if (schijfPad) {
          try { unlinkSync(schijfPad); } catch { /* negeer */ }
        }
        throw err;
      }
    },

    async verwijderMedia(lade, invoer) {
      if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return false;
      const gewist = await metLade(lade, async (q) => {
        const r = await q(
          `DELETE FROM app.sitebouwer_media
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
           RETURNING id, user_id, mime_type`,
          [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
        );
        return r.rows[0] as { id: string; user_id: string; mime_type: string } | undefined;
      });
      if (!gewist) return false;
      probeerMediaBestandVerwijderen(uploadsDir(), String(gewist.user_id || lade.userId), String(gewist.id), String(gewist.mime_type || ''));
      return true;
    },

    async werkAltTekstBij(lade, invoer) {
      return this.werkMediaMetadataBij(lade, {
        siteId: invoer.siteId,
        mediaId: invoer.mediaId,
        altTekst: invoer.altTekst,
      });
    },

    async werkMediaMetadataBij(lade, invoer) {
      if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
      return metLade(lade, async (q) => {
        const cur = (await q(
          `SELECT ${MEDIA_COLS}
           FROM app.sitebouwer_media
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
          [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        if (!cur) return null;
        const huidig = mapMediaRij(cur);
        const alt = invoer.altTekst !== undefined ? knipVeilig(invoer.altTekst, 300) : huidig.altTekst;
        const mapPad = invoer.mapPad !== undefined ? normaliseerMapPad(invoer.mapPad) : huidig.mapPad;
        const tags = invoer.tags !== undefined ? normaliseerMediaTags(invoer.tags) : huidig.tags;
        const focal = invoer.focalPoint !== undefined ? normaliseerFocalPoint(invoer.focalPoint) : huidig.focalPoint;
        const bew = invoer.bewerkingen !== undefined ? normaliseerFotoBewerkingSpec(invoer.bewerkingen) : huidig.bewerkingen;

        const r = (await q(
          `UPDATE app.sitebouwer_media
           SET alt_tekst = $5,
               map_pad = $6,
               tags_json = $7::jsonb,
               focal_point_json = $8::jsonb,
               bewerkingen_json = $9::jsonb
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
           RETURNING ${MEDIA_COLS}`,
          [
            invoer.mediaId,
            invoer.siteId,
            lade.userId,
            lade.ruimte,
            alt,
            mapPad,
            JSON.stringify(tags),
            JSON.stringify(focal),
            JSON.stringify(bew),
          ],
        )).rows[0];
        return r ? mapMediaRij(r) : null;
      });
    },

    async naarPrullenbak(lade, invoer) {
      if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
      return metLade(lade, async (q) => {
        const r = (await q(
          `UPDATE app.sitebouwer_media
           SET verwijderd_op = COALESCE(verwijderd_op, now())
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
           RETURNING ${MEDIA_COLS}`,
          [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        return r ? mapMediaRij(r) : null;
      });
    },

    async herstelUitPrullenbak(lade, invoer) {
      if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
      return metLade(lade, async (q) => {
        const r = (await q(
          `UPDATE app.sitebouwer_media
           SET verwijderd_op = NULL
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
           RETURNING ${MEDIA_COLS}`,
          [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        return r ? mapMediaRij(r) : null;
      });
    },

    async leegPrullenbak(lade, siteId) {
      if (!UUID_RE.test(siteId)) return 0;
      const gewist = await metLade(lade, async (q) => {
        const r = await q(
          `DELETE FROM app.sitebouwer_media
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND verwijderd_op IS NOT NULL
           RETURNING id, user_id, mime_type`,
          [siteId, lade.userId, lade.ruimte],
        );
        return r.rows as Array<{ id: string; user_id: string; mime_type: string }>;
      });
      const uDir = uploadsDir();
      for (const row of gewist) {
        probeerMediaBestandVerwijderen(uDir, String(row.user_id || lade.userId), String(row.id), String(row.mime_type || ''));
      }
      return gewist.length;
    },

    async maakMap(lade, invoer) {
      if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
      if (!UUID_RE.test(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const pad = normaliseerMapPad(invoer.mapPad || '/');
      return metLade(lade, async (q) => {
        const siteOk = (await q(
          `SELECT id FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
          [invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        if (!siteOk) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
        let huidigeMappen: string[] = [...STANDAARD_MEDIA_MAPPEN];
        try {
          const siteRij = (await q(
            `SELECT media_mappen_json FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
            [invoer.siteId, lade.userId, lade.ruimte],
          )).rows[0];
          const ruwe = parseJsonSafe<unknown[]>(siteRij?.media_mappen_json, []);
          if (Array.isArray(ruwe) && ruwe.length > 0) {
            huidigeMappen = ruwe.map((m) => normaliseerMapPad(String(m || '/'))).filter(Boolean);
          }
          const bijgewerkt = [...new Set(['/', ...STANDAARD_MEDIA_MAPPEN, ...huidigeMappen, ...(pad ? [pad] : [])])]
            .slice(0, 120)
            .sort();
          await q(
            `UPDATE app.sitebouwer_sites SET media_mappen_json = $1::jsonb, bijgewerkt_op = now()
             WHERE id = $2 AND user_id = $3 AND ruimte = $4`,
            [JSON.stringify(bijgewerkt), invoer.siteId, lade.userId, lade.ruimte],
          );
          return bijgewerkt;
        } catch {
          return [...new Set(['/', ...STANDAARD_MEDIA_MAPPEN, ...(pad ? [pad] : [])])].sort();
        }
      });
    },

    async haalPubliekeMediaOpId(mediaId) {
      if (!UUID_RE.test(mediaId)) return null;
      const sys = getPool('systeem');
      const mCols = MEDIA_COLS.split(',').map((c) => `m.${c.trim()}`).join(', ');
      const row = (await sys.query(
        `SELECT m.user_id, ${mCols}
         FROM app.sitebouwer_media m
         JOIN app.sitebouwer_sites s ON s.id = m.site_id
         WHERE m.id = $1::uuid AND m.verwijderd_op IS NULL AND s.status = 'gepubliceerd'
         LIMIT 1`,
        [mediaId],
      )).rows[0];
      if (!row) return null;
      const item = mapMediaRij(row);
      const uDir = uploadsDir();
      if (uDir) {
        const ext = MIME_EXT[item.mimeType];
        const kandidaten = ext ? [ext] : Object.values(MIME_EXT);
        for (const e of kandidaten) {
          const pad = siteMediaBestandPad(uDir, String(row.user_id || ''), item.id, e);
          try {
            if (existsSync(pad)) {
              const buf = readFileSync(pad);
              if (buf.byteLength > 0) {
                return { item, bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
              }
            }
          } catch {
            /* безпечний фолбек на data_uri */
          }
        }
      }
      const bytes = decodeBase64NaarBytes(item.dataUri);
      if (!bytes) return null;
      return { item, bytes };
    },
  };
}

export const pgSiteBouwerMediaOpslag: SiteBouwerMediaOpslag = maakPgSiteBouwerMediaOpslag();

// ---------------------------------------------------------------------------
// Локальний Image-Proxy (0 €) з ETag, Cache-Control, LQIP і пам’яттєвим/дисковим кешем
// ---------------------------------------------------------------------------

export interface VitrineMediaProxyAntwoord {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

interface ProxyCacheEntry {
  etag: string;
  mimeType: string;
  bytes: Buffer;
  lqip: boolean;
}

const proxyGeheugenCache = new Map<string, ProxyCacheEntry>();
const MAX_PROXY_CACHE_ITEMS = 128;

function zetProxyGeheugenCache(sleutel: string, entry: ProxyCacheEntry): void {
  if (proxyGeheugenCache.has(sleutel)) proxyGeheugenCache.delete(sleutel);
  proxyGeheugenCache.set(sleutel, entry);
  if (proxyGeheugenCache.size > MAX_PROXY_CACHE_ITEMS) {
    const oudste = proxyGeheugenCache.keys().next().value;
    if (oudste) proxyGeheugenCache.delete(oudste);
  }
}

/** Обслуговує публічний маршрут `/api/vitrine/media/:id/v1/fill/:params/:naam` без зовнішніх платних сервісів. */
export async function behandelVitrineMediaProxyVerzoek(
  invoer: {
    pad: string;
    methode?: string;
    ifNoneMatch?: string;
    accept?: string;
    lqip?: boolean;
  },
  deps: {
    mediaOpslag?: Pick<SiteBouwerMediaOpslag, 'haalPubliekeMediaOpId'>;
    cacheDir?: string;
  } = {},
): Promise<VitrineMediaProxyAntwoord> {
  const methode = String(invoer.methode || 'GET').toUpperCase();
  const basisKoppen = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  if (methode !== 'GET' && methode !== 'HEAD') {
    return {
      status: 405,
      headers: { ...basisKoppen, Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' },
      body: Buffer.from('Method not allowed'),
    };
  }

  const parsed = parseerVitrineMediaProxyPad(invoer.pad);
  if (!parsed.ok) {
    return {
      status: 400,
      headers: { ...basisKoppen, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' },
      body: Buffer.from(JSON.stringify({ ok: false, error: parsed.code })),
    };
  }

  const { mediaId, w, h, focusX, focusY, kwaliteit, formaat } = parsed.params;
  const isLqip = Boolean(invoer.lqip || /[?&]lqip=1\b/i.test(invoer.pad) || kwaliteit <= 25);
  const acceptL = String(invoer.accept || '').toLowerCase();
  const doelFormaat: 'webp' | 'png' = formaat === 'png'
    ? 'png'
    : formaat === 'auto' && acceptL.includes('image/png') && !acceptL.includes('image/webp') && !acceptL.includes('image/*') && !acceptL.includes('*/*')
      ? 'png'
      : 'webp';
  const mediaOpslag = deps.mediaOpslag ?? pgSiteBouwerMediaOpslag;
  const gevonden = mediaOpslag.haalPubliekeMediaOpId
    ? await mediaOpslag.haalPubliekeMediaOpId(mediaId).catch(() => null)
    : null;

  if (!gevonden) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' },
      body: Buffer.from(JSON.stringify({ ok: false, error: 'MEDIA_NIET_GEVONDEN' })),
    };
  }

  const bewHash = createHash('sha256').update(JSON.stringify(gevonden.item.bewerkingen)).digest('hex').slice(0, 8);
  const paramSleutel = `${mediaId}:${w}x${h}:${focusX}_${focusY}:q${kwaliteit}:${formaat}:${doelFormaat}:${isLqip ? 'lqip' : 'std'}:${bewHash}:${gevonden.item.sha256}`;
  const cacheHash = createHash('sha256').update(paramSleutel).digest('hex').slice(0, 24);
  const etag = `"sb-${cacheHash}"`;
  const uitDim = isLqip
    ? { w: Math.min(24, Math.max(1, w)), h: Math.max(1, Math.round((Math.min(24, Math.max(1, w)) * h) / Math.max(1, w))) }
    : { w, h };

  const reqEtag = String(invoer.ifNoneMatch || '').trim();
  if (reqEtag && (reqEtag === etag || reqEtag === `W/${etag}` || reqEtag === '*')) {
    return {
      status: 304,
      headers: {
        ...basisKoppen,
        ETag: etag,
        'Cache-Control': 'public, max-age=86400',
        Vary: 'Accept',
      },
      body: Buffer.alloc(0),
    };
  }

  let cacheBron: 'HIT_MEM' | 'HIT_DISK' | 'MISS' = 'MISS';
  let entry = proxyGeheugenCache.get(cacheHash);
  if (entry && entry.etag === etag) {
    cacheBron = 'HIT_MEM';
  } else if (deps.cacheDir) {
    const diskPad = join(deps.cacheDir, `${cacheHash}.bin`);
    try {
      if (existsSync(diskPad)) {
        const buf = readFileSync(diskPad);
        if (buf.byteLength > 0) {
          const herkend = herkenAfbeeldingMagicBytes(buf);
          const mimeType = herkend.ok ? herkend.mime : gevonden.item.mimeType;
          entry = { etag, mimeType, bytes: buf, lqip: isLqip };
          zetProxyGeheugenCache(cacheHash, entry);
          cacheBron = 'HIT_DISK';
        }
      }
    } catch {
      /* безпечний пропуск недоступного дискового кешу */
    }
  }

  if (!entry) {
    const verwerkt = verwerkAfbeeldingBytes(gevonden.bytes, {
      doelBreedte: w,
      doelHoogte: h,
      focusX,
      focusY,
      kwaliteit,
      formaat: doelFormaat,
      lqip: isLqip,
      bewerkingen: gevonden.item.bewerkingen,
    });
    const outBuf = verwerkt ? verwerkt.bytes : Buffer.from(gevonden.bytes);
    const outMime = verwerkt ? verwerkt.mimeType : gevonden.item.mimeType;
    entry = { etag, mimeType: outMime, bytes: outBuf, lqip: isLqip };
    zetProxyGeheugenCache(cacheHash, entry);
    if (deps.cacheDir) {
      try {
        mkdirSync(deps.cacheDir, { recursive: true });
        writeFileSync(join(deps.cacheDir, `${cacheHash}.bin`), outBuf);
      } catch {
        /* не блокуємо відповідь, якщо диск тимчасово недоступний */
      }
    }
  }

  return {
    status: 200,
    headers: {
      ...basisKoppen,
      'Content-Type': entry.mimeType,
      'Content-Length': String(entry.bytes.byteLength),
      ETag: etag,
      'Cache-Control': 'public, max-age=86400',
      Vary: 'Accept',
      'X-SiteBouwer-Proxy-Cache': cacheBron,
      'X-SiteBouwer-Media-Dimensions': `${uitDim.w}x${uitDim.h}`,
      'X-SiteBouwer-Media-Focus': `${focusX},${focusY}`,
      ...(isLqip ? { 'X-SiteBouwer-LQIP': '1' } : {}),
    },
    body: methode === 'HEAD' ? Buffer.alloc(0) : entry.bytes,
  };
}

export function createVitrineMediaProxyRoutes(deps: {
  mediaOpslag?: Pick<SiteBouwerMediaOpslag, 'haalPubliekeMediaOpId'>;
  cacheDir?: string;
} = {}) {
  const afhandelen = async (ctx: { event: Record<string, unknown> }, methode: 'GET' | 'HEAD') => {
    const reqUrl = String(ctx.event.path || ctx.event.url || '');
    const qs = (ctx.event.queryStringParameters && typeof ctx.event.queryStringParameters === 'object'
      ? ctx.event.queryStringParameters
      : {}) as Record<string, unknown>;
    const rawQ = String(ctx.event.rawQueryString || '');
    const padMetQuery = rawQ && !reqUrl.includes('?') ? `${reqUrl}?${rawQ}` : reqUrl;
    const headers = (ctx.event.headers && typeof ctx.event.headers === 'object' ? ctx.event.headers : {}) as Record<string, unknown>;
    const res = await behandelVitrineMediaProxyVerzoek(
      {
        pad: padMetQuery,
        methode,
        ifNoneMatch: String(headers['if-none-match'] || headers['If-None-Match'] || ''),
        accept: String(headers.accept || headers.Accept || ''),
        lqip: String(qs.lqip || '') === '1',
      },
      deps,
    );
    return { statusCode: res.status, headers: res.headers, body: res.body };
  };
  return {
    'GET /api/vitrine/media/:id/v1/fill/:params/:naam': [async (ctx: { event: Record<string, unknown> }) => afhandelen(ctx, 'GET')],
    'HEAD /api/vitrine/media/:id/v1/fill/:params/:naam': [async (ctx: { event: Record<string, unknown> }) => afhandelen(ctx, 'HEAD')],
  };
}

// ---------------------------------------------------------------------------
// Захищені маршрути медіатеки власника (/api/owner/sitebouwer/media/*)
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
        const filter: MediaLijstFilter = {
          mapPad: typeof r.body.mapPad === 'string' ? r.body.mapPad : undefined,
          prullenbak: r.body.prullenbak === 'alleen' ? 'alleen' : r.body.prullenbak === 'alle' ? 'alle' : 'actief',
          tag: typeof r.body.tag === 'string' ? r.body.tag : undefined,
          zoek: typeof r.body.zoek === 'string' ? r.body.zoek : undefined,
        };
        const res = await opslag.lijstMedia(r.lade, siteId, filter);
        return json({ ok: true, ruimte: r.lade.ruimte, ...res });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/uploaden': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'uploaden', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const bestandsnaam = String(r.body.bestandsnaam || 'afbeelding');
        const rawB64 = String(r.body.dataBase64 || r.body.dataUri || '');
        const bytes = decodeBase64NaarBytes(rawB64);
        if (!bytes) return json({ ok: false, error: 'ONGELDIGE_MEDIA_DATA' }, 400);
        const item = await opslag.voegMediaToe(r.lade, {
          siteId,
          bestandsnaam,
          bytes,
          breedte: typeof r.body.breedte === 'number' ? r.body.breedte : null,
          hoogte: typeof r.body.hoogte === 'number' ? r.body.hoogte : null,
          altTekst: typeof r.body.altTekst === 'string' ? r.body.altTekst : '',
          mapPad: typeof r.body.mapPad === 'string' ? r.body.mapPad : '/',
          tags: Array.isArray(r.body.tags) || typeof r.body.tags === 'string' ? (r.body.tags as string[] | string) : [],
          focalPoint: r.body.focalPoint && typeof r.body.focalPoint === 'object' ? (r.body.focalPoint as Partial<FocalPoint>) : undefined,
          bewerkingen: r.body.bewerkingen && typeof r.body.bewerkingen === 'object' ? (r.body.bewerkingen as Partial<FotoBewerkingSpec>) : undefined,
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

    'POST /api/owner/sitebouwer/media/bijwerken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bijwerken', 90);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const bijgewerkt = await opslag.werkMediaMetadataBij(r.lade, {
          siteId,
          mediaId,
          altTekst: typeof r.body.altTekst === 'string' ? r.body.altTekst : undefined,
          mapPad: typeof r.body.mapPad === 'string' ? r.body.mapPad : undefined,
          tags: Array.isArray(r.body.tags) || typeof r.body.tags === 'string' ? (r.body.tags as string[] | string) : undefined,
          focalPoint: r.body.focalPoint && typeof r.body.focalPoint === 'object' ? (r.body.focalPoint as Partial<FocalPoint>) : undefined,
          bewerkingen: r.body.bewerkingen && typeof r.body.bewerkingen === 'object' ? (r.body.bewerkingen as Partial<FotoBewerkingSpec>) : undefined,
        });
        if (!bijgewerkt) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.bewerkt', r.lade, { siteId, mediaId });
        return json({ ok: true, item: bijgewerkt });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/prullenbak': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'prullenbak', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const item = await opslag.naarPrullenbak(r.lade, { siteId, mediaId });
        if (!item) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.prullenbak', r.lade, { siteId, mediaId });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/herstellen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'herstellen', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const item = await opslag.herstelUitPrullenbak(r.lade, { siteId, mediaId });
        if (!item) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.hersteld', r.lade, { siteId, mediaId });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/prullenbak/legen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'prullenbak-legen', 30);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const verwijderdAantal = await opslag.leegPrullenbak(r.lade, siteId);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.prullenbak_geledigd', r.lade, { siteId, verwijderdAantal });
        return json({ ok: true, verwijderdAantal });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mediaId = String(r.body.mediaId || '');
        if (!siteId || !mediaId) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const gewist = await opslag.verwijderMedia(r.lade, { siteId, mediaId });
        if (!gewist) return json({ ok: false, error: 'MEDIA_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.media.verwijderd', r.lade, { siteId, mediaId });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/voorraad': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'voorraad', 120);
      if ('fout' in r) return r.fout;
      return json({ ok: true, kaarten: MEDIA_VOORRAAD_KAARTEN });
    }],

    'POST /api/owner/sitebouwer/media/map-aanmaken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'map-aanmaken', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const mapPad = normaliseerMapPad(String(r.body.mapPad || '/'));
        if (!siteId || !mapPad || mapPad === '/') return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const mappen = opslag.maakMap
          ? await opslag.maakMap(r.lade, { siteId, mapPad })
          : ['/', mapPad].sort();
        await audit(r.auth.user.id, 'owner.sitebouwer.media.map_aangemaakt', r.lade, { siteId, mapPad });
        return json({ ok: true, mappen, mapPad });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
