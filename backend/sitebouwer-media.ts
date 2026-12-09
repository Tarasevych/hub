// SITEBOUWER-004 (Етап 4) — медіатека конструктора: перевірка magic-bytes (PNG/JPEG/GIF/WebP/AVIF),
// квоти на сайт (50 файлів / 25 МБ), ізоляція за (user_id, ruimte), сховище в пам’яті/PostgreSQL і захищені маршрути.
// Без прямого імпорту `vlaggen` — `vlagAan` передається через `deps`.
import { createHash, randomUUID } from 'node:crypto';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import type { Lade } from '../shared/ruimte-scheiding';
import { knipVeilig } from '../shared/tekst-veilig';

export const MAX_MEDIA_BESTAND_BYTES = 2 * 1024 * 1024; // 2 МБ (відповідає CHECK у міграції 0373)
export const MAX_MEDIA_PER_SITE_AANTAL = 50;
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

  // Блокуємо виконувані файли MZ (PE/EXE) та ELF, а також ZIP/PDF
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

export interface MediaLijstResultaat {
  items: MediaBestandItem[];
  totaalBytes: number;
  maxBytes: number;
  maxAantal: number;
}

export interface SiteBouwerMediaOpslag {
  lijstMedia(lade: Lade, siteId: string): Promise<MediaLijstResultaat>;
  voegMediaToe(
    lade: Lade,
    invoer: {
      siteId: string;
      bestandsnaam: string;
      bytes: Uint8Array;
      breedte?: number | null;
      hoogte?: number | null;
      altTekst?: string;
    },
  ): Promise<MediaBestandItem>;
  verwijderMedia(lade: Lade, invoer: { siteId: string; mediaId: string }): Promise<boolean>;
  werkAltTekstBij(lade: Lade, invoer: { siteId: string; mediaId: string; altTekst: string }): Promise<MediaBestandItem | null>;
}

/** Сховище медіафайлів у пам’яті з ізоляцією (userId, ruimte) і жорсткими квотами — для модульних тестів. */
export function geheugenSiteBouwerMediaOpslag(): SiteBouwerMediaOpslag {
  const items: Array<MediaBestandItem & { eigenaarKey: string }> = [];
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  return {
    async lijstMedia(lade, siteId) {
      const k = sleutel(lade);
      const gefilterd = items
        .filter((it) => it.eigenaarKey === k && it.siteId === siteId)
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp))
        .map(({ eigenaarKey: _e, ...rest }) => ({ ...rest }));
      const totaalBytes = gefilterd.reduce((acc, it) => acc + it.bytes, 0);
      return {
        items: gefilterd,
        totaalBytes,
        maxBytes: MAX_MEDIA_PER_SITE_BYTES,
        maxAantal: MAX_MEDIA_PER_SITE_AANTAL,
      };
    },

    async voegMediaToe(lade, invoer) {
      if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
      const magic = herkenAfbeeldingMagicBytes(invoer.bytes);
      if (!magic.ok) throw new SiteBouwerFout(magic.reden, 400);

      const k = sleutel(lade);
      const huidige = items.filter((it) => it.eigenaarKey === k && it.siteId === invoer.siteId);
      if (huidige.length >= MAX_MEDIA_PER_SITE_AANTAL) {
        throw new SiteBouwerFout('MEDIA_AANTAL_QUOTUM', 400);
      }
      const huidigBytes = huidige.reduce((acc, it) => acc + it.bytes, 0);
      if (huidigBytes + invoer.bytes.byteLength > MAX_MEDIA_PER_SITE_BYTES) {
        throw new SiteBouwerFout('MEDIA_QUOTUM_OVERSCHREDEN', 400);
      }

      const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
      const dataUri = `data:${magic.mime};base64,${Buffer.from(invoer.bytes).toString('base64')}`;
      const nieuw: MediaBestandItem & { eigenaarKey: string } = {
        eigenaarKey: k,
        id: randomUUID(),
        siteId: invoer.siteId,
        bestandsnaam: schoneBestandsnaam(invoer.bestandsnaam, magic.extensie),
        mimeType: magic.mime,
        bytes: invoer.bytes.byteLength,
        breedte: typeof invoer.breedte === 'number' && invoer.breedte > 0 ? Math.round(invoer.breedte) : null,
        hoogte: typeof invoer.hoogte === 'number' && invoer.hoogte > 0 ? Math.round(invoer.hoogte) : null,
        altTekst: knipVeilig(invoer.altTekst ?? '', 300),
        dataUri,
        sha256,
        aangemaaktOp: new Date().toISOString(),
      };
      items.push(nieuw);
      const { eigenaarKey: _e, ...pub } = nieuw;
      return { ...pub };
    },

    async verwijderMedia(lade, invoer) {
      const k = sleutel(lade);
      const idx = items.findIndex((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId);
      if (idx < 0) return false;
      items.splice(idx, 1);
      return true;
    },

    async werkAltTekstBij(lade, invoer) {
      const k = sleutel(lade);
      const gevonden = items.find((it) => it.eigenaarKey === k && it.siteId === invoer.siteId && it.id === invoer.mediaId);
      if (!gevonden) return null;
      gevonden.altTekst = knipVeilig(invoer.altTekst, 300);
      const { eigenaarKey: _e, ...pub } = gevonden;
      return { ...pub };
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
  bestandsnaam: String(r.bestandsnaam),
  mimeType: String(r.mime_type) as ToegestaneMediaMime,
  bytes: Number(r.bytes || 0),
  breedte: r.breedte !== null && r.breedte !== undefined ? Number(r.breedte) : null,
  hoogte: r.hoogte !== null && r.hoogte !== undefined ? Number(r.hoogte) : null,
  altTekst: String(r.alt_tekst || ''),
  dataUri: String(r.data_uri || ''),
  sha256: String(r.sha256 || ''),
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const pgSiteBouwerMediaOpslag: SiteBouwerMediaOpslag = {
  async lijstMedia(lade, siteId) {
    if (!UUID_RE.test(siteId)) {
      return { items: [], totaalBytes: 0, maxBytes: MAX_MEDIA_PER_SITE_BYTES, maxAantal: MAX_MEDIA_PER_SITE_AANTAL };
    }
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT id, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, sha256, aangemaakt_op
         FROM app.sitebouwer_media
         WHERE user_id = $1 AND ruimte = $2 AND site_id = $3
         ORDER BY aangemaakt_op DESC
         LIMIT 60`,
        [lade.userId, lade.ruimte, siteId],
      );
      const items = rows.map(mapMediaRij);
      const totaalBytes = items.reduce((acc, it) => acc + it.bytes, 0);
      return {
        items,
        totaalBytes,
        maxBytes: MAX_MEDIA_PER_SITE_BYTES,
        maxAantal: MAX_MEDIA_PER_SITE_AANTAL,
      };
    });
  },

  async voegMediaToe(lade, invoer) {
    if (!invoer.siteId) throw new SiteBouwerFout('SITE_ID_ONTBREEKT', 400);
    if (!UUID_RE.test(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const magic = herkenAfbeeldingMagicBytes(invoer.bytes);
    if (!magic.ok) throw new SiteBouwerFout(magic.reden, 400);

    const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
    const dataUri = `data:${magic.mime};base64,${Buffer.from(invoer.bytes).toString('base64')}`;
    const bestandsnaam = schoneBestandsnaam(invoer.bestandsnaam, magic.extensie);
    const altTekst = knipVeilig(invoer.altTekst ?? '', 300);
    const breedte = typeof invoer.breedte === 'number' && invoer.breedte > 0 ? Math.round(invoer.breedte) : null;
    const hoogte = typeof invoer.hoogte === 'number' && invoer.hoogte > 0 ? Math.round(invoer.hoogte) : null;

    return metLade(lade, async (q) => {
      const siteOk = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
        [invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!siteOk) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      const statRij = (await q(
        `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(bytes), 0)::bigint AS totaal
         FROM app.sitebouwer_media WHERE user_id = $1 AND ruimte = $2 AND site_id = $3`,
        [lade.userId, lade.ruimte, invoer.siteId],
      )).rows[0];

      if (Number(statRij?.cnt || 0) >= MAX_MEDIA_PER_SITE_AANTAL) {
        throw new SiteBouwerFout('MEDIA_AANTAL_QUOTUM', 400);
      }
      if (Number(statRij?.totaal || 0) + invoer.bytes.byteLength > MAX_MEDIA_PER_SITE_BYTES) {
        throw new SiteBouwerFout('MEDIA_QUOTUM_OVERSCHREDEN', 400);
      }

      const ins = (await q(
        `INSERT INTO app.sitebouwer_media
           (user_id, ruimte, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, sha256)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, sha256, aangemaakt_op`,
        [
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
        ],
      )).rows[0];
      return mapMediaRij(ins);
    });
  },

  async verwijderMedia(lade, invoer) {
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

  async werkAltTekstBij(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId) || !UUID_RE.test(invoer.mediaId)) return null;
    return metLade(lade, async (q) => {
      const alt = knipVeilig(invoer.altTekst, 300);
      const r = (await q(
        `UPDATE app.sitebouwer_media
         SET alt_tekst = $5
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING id, site_id, bestandsnaam, mime_type, bytes, breedte, hoogte, alt_tekst, data_uri, sha256, aangemaakt_op`,
        [invoer.mediaId, invoer.siteId, lade.userId, lade.ruimte, alt],
      )).rows[0];
      return r ? mapMediaRij(r) : null;
    });
  },
};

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
        const res = await opslag.lijstMedia(r.lade, siteId);
        return json({ ok: true, ruimte: r.lade.ruimte, ...res });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/media/uploaden': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'uploaden', 30);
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
  };
}
