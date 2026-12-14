// SITEBOUWER-009 (Блок 6) — портативний пакет сайту `.sitebouwer-bundel.zip` (експорт та імпорт із детермінованим round-trip).
// Pure module (лише чистий JS/TypeScript та fflate, сумісний із браузером і Worker).
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  normaliseerSiteDocumentV2,
  normaliseerSlug,
  valideerSiteDocument,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerTaal,
  type SiteDocument,
} from './sitebouwer-model';
import { maakStandaardMerkSysteem, type MerkOntwerpSysteem } from './sitebouwer-merk';
import {
  sanitiseerRijkTekst,
  valideerCmsCollectie,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from './sitebouwer-cms';
import {
  normaliseerAutomatiseringSleutel,
  type AutomatiseringActieSoort,
  type AutomatiseringKnoop,
  type AutomatiseringKnoopSoort,
  type AutomatiseringTriggerSoort,
  type AutomatiseringVerbinding,
  type SiteAutomatisering,
} from './sitebouwer-automatisering';
import { normaliseerRedirectPad, type RedirectRegel } from './sitebouwer-seo';
import {
  normaliseerBlogInstellingen,
  type BlogBericht,
  type BlogInstellingen,
  type BlogReactie,
} from './sitebouwer-blog';

export const SITEBOUWER_BUNDEL_SCHEMA = 2;
export const SITEBOUWER_BUNDEL_FORMAAT = 'sitebouwer-bundel-v2';

const MAX_BUNDEL_BESTANDEN = 500;
const MAX_BUNDEL_UITGEPAKT_BYTES = 100 * 1024 * 1024;
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

export interface BundelTellingen {
  paginas: number;
  cmsCollecties: number;
  cmsItems: number;
  blogBerichten: number;
  formulieren: number;
  automatiseringen: number;
  redirects: number;
  media: number;
}

export interface BundelManifest {
  schema: 2;
  formaat: 'sitebouwer-bundel-v2';
  siteId: string;
  siteSlug: string;
  siteTitel: string;
  taal: BouwerTaal;
  aangemaaktOp: string;
  tellingen: BundelTellingen;
}

export interface BundelMediaEntry {
  id: string;
  bestandsnaam: string;
  mimeType: string;
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  sha256: string;
  padInZip: string;
  dataUri?: string;
  focalPoint?: { x: number; y: number };
}

export interface BundelBlogSectie {
  instellingen: BlogInstellingen;
  berichten: BlogBericht[];
  reacties: Array<Record<string, unknown>>;
}

export interface BundelSeoSectie {
  redirects: RedirectRegel[];
  domeinen?: string[];
  extra?: Record<string, unknown>;
}

export interface SiteBouwerBundelInhoud {
  manifest: BundelManifest;
  site: SiteDocument;
  merk: MerkOntwerpSysteem;
  cms: {
    collecties: CmsCollectie[];
    items: CmsItem[];
  };
  blog: BundelBlogSectie;
  formulieren: SiteFormulierSchema[];
  automatiseringen: SiteAutomatisering[];
  seo: BundelSeoSectie;
  media: BundelMediaEntry[];
  mediaBestanden: Record<string, Uint8Array>;
}

export interface SiteBouwerBundelExportInvoer {
  doc: SiteDocument;
  merk?: MerkOntwerpSysteem;
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  blogInstellingen?: BlogInstellingen | Record<string, unknown>;
  blogBerichten?: ReadonlyArray<BlogBericht | Record<string, unknown>>;
  blogReacties?: ReadonlyArray<BlogReactie | Record<string, unknown>>;
  formulieren?: readonly SiteFormulierSchema[];
  automatiseringen?: ReadonlyArray<SiteAutomatisering | Record<string, unknown>>;
  redirects?: readonly RedirectRegel[];
  domeinen?: readonly string[];
  seoExtra?: Record<string, unknown>;
  media?: ReadonlyArray<{
    id: string;
    bestandsnaam: string;
    mimeType: string;
    bytes?: number;
    breedte?: number | null;
    hoogte?: number | null;
    altTekst?: string;
    sha256?: string;
    dataUri?: string;
    binair?: Uint8Array;
    focalPoint?: { x: number; y: number };
  }>;
  aangemaaktOp?: string;
}

const B64_ALFABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function u8NaarBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALFABET[(n >> 18) & 63];
    out += B64_ALFABET[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64_ALFABET[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_ALFABET[n & 63] : '=';
  }
  return out;
}

function base64NaarU8(b64: string): Uint8Array {
  const schoon = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!schoon || schoon.length % 4 !== 0) return new Uint8Array(0);
  const pad = schoon.endsWith('==') ? 2 : schoon.endsWith('=') ? 1 : 0;
  const len = (schoon.length / 4) * 3 - pad;
  const uit = new Uint8Array(Math.max(0, len));
  let p = 0;
  for (let i = 0; i < schoon.length; i += 4) {
    const c0 = B64_ALFABET.indexOf(schoon[i]);
    const c1 = B64_ALFABET.indexOf(schoon[i + 1]);
    const c2 = schoon[i + 2] === '=' ? 0 : B64_ALFABET.indexOf(schoon[i + 2]);
    const c3 = schoon[i + 3] === '=' ? 0 : B64_ALFABET.indexOf(schoon[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return new Uint8Array(0);
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (p < uit.length) uit[p++] = (n >> 16) & 255;
    if (p < uit.length) uit[p++] = (n >> 8) & 255;
    if (p < uit.length) uit[p++] = n & 255;
  }
  return uit;
}

function dataUriNaarBytes(dataUri: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataUri || '').trim());
  if (!m) return null;
  const bytes = base64NaarU8(m[2]);
  if (!bytes.length) return null;
  return { mime: m[1].toLowerCase(), bytes };
}

function veiligBundelBestandsnaam(raw: string, fallback = 'bestand.bin'): string {
  const basis = String(raw || '')
    .split('/')
    .pop()!
    .split('\\')
    .pop()!
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return basis && basis !== '.' && basis !== '..' ? basis : fallback;
}

function veiligZipPad(pad: string): boolean {
  if (!pad || pad.length > 240) return false;
  if (pad.indexOf('\0') >= 0 || pad.indexOf('\\') >= 0) return false;
  if (pad.startsWith('/')) return false;
  const delen = pad.split('/');
  for (const d of delen) {
    if (!d || d === '.' || d === '..') return false;
  }
  return true;
}

const GEVAARLIJKE_SLEUTELS = new Set(['__proto__', 'constructor', 'prototype']);

function jsonReviverVeilig(sleutel: string, waarde: unknown): unknown {
  if (GEVAARLIJKE_SLEUTELS.has(sleutel)) return undefined;
  return waarde;
}

export function saneerVeiligObject<T>(waarde: T, diepte = 0): T {
  if (diepte > 32 || waarde === null || waarde === undefined || typeof waarde !== 'object') {
    return waarde;
  }
  if (waarde instanceof Uint8Array || waarde instanceof Date) {
    return waarde;
  }
  if (Array.isArray(waarde)) {
    return waarde.map((item) => saneerVeiligObject(item, diepte + 1)) as unknown as T;
  }
  const uit: Record<string, unknown> = {};
  for (const sleutel of Object.keys(waarde as Record<string, unknown>)) {
    if (GEVAARLIJKE_SLEUTELS.has(sleutel)) continue;
    const val = (waarde as Record<string, unknown>)[sleutel];
    if (val === undefined) continue;
    Object.defineProperty(uit, sleutel, {
      value: saneerVeiligObject(val, diepte + 1),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return uit as T;
}

function kloon<T>(v: T): T {
  const tekst = JSON.stringify(v);
  if (tekst === undefined) return saneerVeiligObject(v);
  return saneerVeiligObject(JSON.parse(tekst, jsonReviverVeilig) as T);
}

function saneerBlogBericht(raw: Record<string, unknown>, siteIdFallback = ''): BlogBericht {
  const slug = normaliseerSlug(String(raw.slug || raw.titel || 'bericht'));
  const omslag = raw.omslagUrl ? veiligeAfbeeldingSrc(raw.omslagUrl) : '';
  const nu = new Date().toISOString();
  const strLijst = (v: unknown, maxLen: number) =>
    Array.isArray(v)
      ? v.map((t) => String(t).replace(CTRL_RE, '').trim().slice(0, maxLen)).filter(Boolean)
      : [];
  const aanbodSlugs = strLijst(raw.aanbodSlugs, 80);
  const afspraakSlug = typeof raw.afspraakSlug === 'string' && raw.afspraakSlug.trim()
    ? normaliseerSlug(raw.afspraakSlug.trim())
    : undefined;
  return {
    id: String(raw.id || `post-${slug}`).slice(0, 80),
    siteId: String(raw.siteId || siteIdFallback).slice(0, 80),
    slug,
    titel: String(raw.titel || 'Bericht').replace(CTRL_RE, '').slice(0, 220),
    samenvatting: String(raw.samenvatting || '').replace(CTRL_RE, '').slice(0, 600),
    inhoudHtml: sanitiseerRijkTekst(raw.inhoudHtml || ''),
    omslagUrl: omslag,
    auteurNaam: String(raw.auteurNaam || 'Redactie').replace(CTRL_RE, '').slice(0, 120),
    categorie: String(raw.categorie || 'Algemeen').replace(CTRL_RE, '').slice(0, 80),
    tags: strLijst(raw.tags, 40),
    ...(aanbodSlugs.length ? { aanbodSlugs } : {}),
    ...(afspraakSlug ? { afspraakSlug } : {}),
    status: raw.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
    leestijdMin: Math.max(1, Math.min(120, Math.round(Number(raw.leestijdMin) || 3))),
    weergaven: Math.max(0, Math.round(Number(raw.weergaven) || 0)),
    likes: Math.max(0, Math.round(Number(raw.likes) || 0)),
    gepubliceerdOp: typeof raw.gepubliceerdOp === 'string' ? raw.gepubliceerdOp : null,
    aangemaaktOp: typeof raw.aangemaaktOp === 'string' ? raw.aangemaaktOp : nu,
    bijgewerktOp: typeof raw.bijgewerktOp === 'string' ? raw.bijgewerktOp : nu,
  };
}

const TOEGESTANE_TRIGGERS = new Set<AutomatiseringTriggerSoort>([
  'formulier.ingezonden',
  'aanbod.bestelling',
  'afspraak.geboekt',
  'blog.reactie',
  'cms.item_gepubliceerd',
  'webhook.inkomend',
]);
const TOEGESTANE_KNOOP_SOORTEN = new Set<AutomatiseringKnoopSoort>(['trigger', 'voorwaarde', 'vertraging', 'actie']);
const TOEGESTANE_ACTIE_SOORTEN = new Set<AutomatiseringActieSoort>([
  'crm.lead',
  'mail.sturen',
  'agenda.afspraak',
  'taak.aanmaken',
  'melding.sturen',
  'werkblad.notitie',
  'http.webhook',
]);

function saneerAutomatisering(rawIn: Record<string, unknown>, siteIdFallback = ''): SiteAutomatisering {
  const raw = saneerVeiligObject(rawIn);
  const ruweKnopen = Array.isArray(raw.knopen) ? raw.knopen : Array.isArray(raw.nodes) ? raw.nodes : [];
  const ruweVerbindingen = Array.isArray(raw.verbindingen)
    ? raw.verbindingen
    : Array.isArray(raw.edges)
      ? raw.edges
      : Array.isArray(raw.randen)
        ? raw.randen
        : [];

  const knopen: AutomatiseringKnoop[] = [];
  for (const item of ruweKnopen) {
    if (!item || typeof item !== 'object') continue;
    const k = item as Record<string, unknown>;
    const soort = TOEGESTANE_KNOOP_SOORTEN.has(k.soort as AutomatiseringKnoopSoort)
      ? (k.soort as AutomatiseringKnoopSoort)
      : 'actie';
    const actieSoort = TOEGESTANE_ACTIE_SOORTEN.has(k.actieSoort as AutomatiseringActieSoort)
      ? (k.actieSoort as AutomatiseringActieSoort)
      : undefined;
    knopen.push({
      id: String(k.id || `k-${knopen.length + 1}`).replace(CTRL_RE, '').slice(0, 80),
      soort,
      label: String(k.label || soort).replace(CTRL_RE, '').slice(0, 140),
      ...(actieSoort ? { actieSoort } : {}),
      x: Number.isFinite(Number(k.x)) ? Math.round(Number(k.x)) : 0,
      y: Number.isFinite(Number(k.y)) ? Math.round(Number(k.y)) : 0,
      config: k.config && typeof k.config === 'object' && !Array.isArray(k.config)
        ? saneerVeiligObject(k.config as Record<string, unknown>)
        : {},
    });
  }

  const verbindingen: AutomatiseringVerbinding[] = [];
  for (const item of ruweVerbindingen) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    const vanKnoopId = String(v.vanKnoopId || v.source || '').replace(CTRL_RE, '').slice(0, 80);
    const naarKnoopId = String(v.naarKnoopId || v.target || '').replace(CTRL_RE, '').slice(0, 80);
    if (!vanKnoopId || !naarKnoopId) continue;
    const tak = v.tak === 'ja' || v.tak === 'nee' || v.tak === 'volgende' ? v.tak : undefined;
    verbindingen.push({
      id: String(v.id || `v-${verbindingen.length + 1}`).replace(CTRL_RE, '').slice(0, 80),
      vanKnoopId,
      naarKnoopId,
      ...(tak ? { tak } : {}),
    });
  }

  const titel = String(raw.titel || raw.naam || 'Automatisering').replace(CTRL_RE, '').slice(0, 160);
  const sleutel = normaliseerAutomatiseringSleutel(String(raw.sleutel || titel || 'flow'));
  const triggerSoort = TOEGESTANE_TRIGGERS.has(raw.triggerSoort as AutomatiseringTriggerSoort)
    ? (raw.triggerSoort as AutomatiseringTriggerSoort)
    : 'formulier.ingezonden';
  const triggerConfig = raw.triggerConfig && typeof raw.triggerConfig === 'object' && !Array.isArray(raw.triggerConfig)
    ? saneerVeiligObject(raw.triggerConfig as Record<string, unknown>)
    : {};
  const nu = new Date().toISOString();

  return {
    id: String(raw.id || '').replace(CTRL_RE, '').slice(0, 80),
    siteId: String(raw.siteId || siteIdFallback).replace(CTRL_RE, '').slice(0, 80),
    sleutel,
    titel,
    omschrijving: String(raw.omschrijving || '').replace(CTRL_RE, '').slice(0, 400),
    triggerSoort,
    triggerConfig,
    knopen,
    verbindingen,
    actief: raw.actief !== false,
    versie: Math.max(1, Math.round(Number(raw.versie) || 1)),
    aangemaaktOp: typeof raw.aangemaaktOp === 'string' ? raw.aangemaaktOp : nu,
    bijgewerktOp: typeof raw.bijgewerktOp === 'string' ? raw.bijgewerktOp : nu,
  };
}

/**
 * Генерує повний детермінований набір файлів для портативного пакету `.sitebouwer-bundel.zip` (schema: 2).
 */
export function exporteerSiteBundelBestanden(invoer: SiteBouwerBundelExportInvoer): Record<string, Uint8Array> {
  const site = normaliseerSiteDocumentV2(invoer.doc);
  const merk = kloon(invoer.merk ?? site.site.merkSysteem ?? maakStandaardMerkSysteem(site.site.thema));
  site.site.merkSysteem = merk;

  const cmsCollecties = kloon([...(invoer.cmsCollecties ?? [])]);
  const cmsItems = kloon([...(invoer.cmsItems ?? [])]);
  const blogInstellingen = normaliseerBlogInstellingen(invoer.blogInstellingen ?? {});
  const blogBerichten = (invoer.blogBerichten ?? []).map((b) =>
    saneerBlogBericht(kloon(b) as unknown as Record<string, unknown>, site.site.id),
  );
  const blogReacties = kloon([...(invoer.blogReacties ?? [])]);
  const formulieren = kloon([...(invoer.formulieren ?? [])]);
  const automatiseringen = (invoer.automatiseringen ?? []).map((a) =>
    saneerAutomatisering(kloon(a) as unknown as Record<string, unknown>, site.site.id),
  );
  const redirects = (invoer.redirects ?? [])
    .map((r) => ({
      ...r,
      vanPad: normaliseerRedirectPad(r.vanPad) || '/',
      naarPad: r.naarPad.startsWith('/') ? normaliseerRedirectPad(r.naarPad) || '/' : veiligeHref(r.naarPad),
      statusCode: (r.statusCode === 302 ? 302 : 301) as 301 | 302,
      actief: r.actief !== false,
    }));

  const mediaEntries: BundelMediaEntry[] = [];
  const mediaBinaries: Record<string, Uint8Array> = {};
  const gezienePaden = new Set<string>();

  for (const m of invoer.media ?? []) {
    const id = String(m.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'media';
    const naam = veiligBundelBestandsnaam(m.bestandsnaam, 'media.bin');
    let padInZip = `media/${id}-${naam}`;
    let idx = 2;
    while (gezienePaden.has(padInZip)) {
      padInZip = `media/${id}-${idx}-${naam}`;
      idx += 1;
    }
    gezienePaden.add(padInZip);

    let bin = m.binair instanceof Uint8Array ? m.binair : undefined;
    let mime = String(m.mimeType || 'application/octet-stream').toLowerCase();
    if (!bin && m.dataUri) {
      const parsed = dataUriNaarBytes(m.dataUri);
      if (parsed) {
        bin = parsed.bytes;
        mime = parsed.mime;
      }
    }
    if (bin && bin.byteLength > 0) {
      mediaBinaries[padInZip] = bin;
    }

    mediaEntries.push({
      id,
      bestandsnaam: naam,
      mimeType: mime,
      bytes: bin ? bin.byteLength : Math.max(0, Math.round(Number(m.bytes) || 0)),
      breedte: typeof m.breedte === 'number' ? m.breedte : null,
      hoogte: typeof m.hoogte === 'number' ? m.hoogte : null,
      altTekst: String(m.altTekst || '').replace(CTRL_RE, '').slice(0, 300),
      sha256: String(m.sha256 || '').slice(0, 128),
      padInZip,
      ...(m.focalPoint ? { focalPoint: { x: Number(m.focalPoint.x) || 50, y: Number(m.focalPoint.y) || 50 } } : {}),
    });
  }

  const manifest: BundelManifest = {
    schema: SITEBOUWER_BUNDEL_SCHEMA,
    formaat: SITEBOUWER_BUNDEL_FORMAAT,
    siteId: site.site.id,
    siteSlug: site.site.slug,
    siteTitel: site.site.titel,
    taal: site.site.taal,
    aangemaaktOp: invoer.aangemaaktOp || new Date().toISOString(),
    tellingen: {
      paginas: site.paginas.length,
      cmsCollecties: cmsCollecties.length,
      cmsItems: cmsItems.length,
      blogBerichten: blogBerichten.length,
      formulieren: formulieren.length,
      automatiseringen: automatiseringen.length,
      redirects: redirects.length,
      media: mediaEntries.length,
    },
  };

  const jsonTekst = (v: unknown) => strToU8(`${JSON.stringify(v, null, 2)}\n`);
  const bestanden: Record<string, Uint8Array> = {
    'manifest.json': jsonTekst(manifest),
    'site.json': jsonTekst(site),
    'merk.json': jsonTekst(merk),
    'cms.json': jsonTekst({ collecties: cmsCollecties, items: cmsItems }),
    'blog.json': jsonTekst({ instellingen: blogInstellingen, berichten: blogBerichten, reacties: blogReacties }),
    'formulieren.json': jsonTekst(formulieren),
    'automatiseringen.json': jsonTekst(automatiseringen),
    'seo.json': jsonTekst({
      redirects,
      ...(invoer.domeinen?.length ? { domeinen: [...invoer.domeinen] } : {}),
      ...(invoer.seoExtra ? { extra: invoer.seoExtra } : {}),
    }),
    'media/index.json': jsonTekst(mediaEntries),
  };

  for (const [pad, bin] of Object.entries(mediaBinaries)) {
    bestanden[pad] = bin;
  }

  return bestanden;
}

/** Пакує портативний пакет сайту у ZIP-архів `.sitebouwer-bundel.zip` (fflate). */
export function maakSiteBundelZip(invoer: SiteBouwerBundelExportInvoer): Uint8Array {
  const bestanden = exporteerSiteBundelBestanden(invoer);
  return zipSync(bestanden, { level: 6 });
}

function leesJsonUitBestand(bestanden: Record<string, Uint8Array>, pad: string): { ok: true; data: unknown } | { ok: false; fout: string } {
  const raw = bestanden[pad];
  if (!raw) return { ok: false, fout: `ONTBREKEND_BESTAND:${pad}` };
  try {
    return { ok: true, data: saneerVeiligObject(JSON.parse(strFromU8(raw), jsonReviverVeilig)) };
  } catch {
    return { ok: false, fout: `ONGELDIGE_JSON:${pad}` };
  }
}

export type BundelUitpakUitkomst =
  | { ok: true; bundel: SiteBouwerBundelInhoud; waarschuwingen: string[] }
  | { ok: false; code: string; fouten: string[] };

/** Розпаковує, перевіряє та санірує об’єкт уже розібраного пакету (без ZIP-контейнера). */
export function valideerEnNormaliseerBundelObject(
  invoer: {
    manifest?: unknown;
    site?: unknown;
    merk?: unknown;
    cms?: unknown;
    blog?: unknown;
    formulieren?: unknown;
    automatiseringen?: unknown;
    seo?: unknown;
    media?: unknown;
    mediaBestanden?: Record<string, Uint8Array>;
  },
): BundelUitpakUitkomst {
  const fouten: string[] = [];
  const waarschuwingen: string[] = [];

  const manObj = saneerVeiligObject(invoer.manifest && typeof invoer.manifest === 'object' ? invoer.manifest : {}) as Record<string, unknown>;
  if (manObj.schema !== undefined && manObj.schema !== 2 && manObj.schema !== 1) {
    return { ok: false, code: 'BUNDEL_SCHEMA_ONGELDIG', fouten: [`SCHEMA_ONGELDIG:${String(manObj.schema)}`] };
  }

  if (!invoer.site || typeof invoer.site !== 'object') {
    return { ok: false, code: 'BUNDEL_SITE_ONTBREEKT', fouten: ['SITE_JSON_ONTBREEKT'] };
  }

  const site = normaliseerSiteDocumentV2(saneerVeiligObject(invoer.site));
  const siteChk = valideerSiteDocument(site);
  if (!siteChk.ok) {
    return { ok: false, code: 'BUNDEL_SITE_ONGELDIG', fouten: siteChk.fouten };
  }

  const merkBasis = maakStandaardMerkSysteem(site.site.thema);
  const merkRaw = invoer.merk && typeof invoer.merk === 'object'
    ? saneerVeiligObject(invoer.merk as Partial<MerkOntwerpSysteem>)
    : undefined;
  const merk: MerkOntwerpSysteem = merkRaw && Array.isArray(merkRaw.primair) && merkRaw.typografie && merkRaw.knoppen
    ? {
        ...merkBasis,
        ...merkRaw,
      }
    : (site.site.merkSysteem ?? merkBasis);
  site.site.merkSysteem = merk;

  // CMS
  const cmsObj = saneerVeiligObject(invoer.cms && typeof invoer.cms === 'object' ? invoer.cms : {}) as Record<string, unknown>;
  const ruweCol = Array.isArray(cmsObj.collecties) ? (cmsObj.collecties as CmsCollectie[]) : [];
  const geldigeCollecties: CmsCollectie[] = [];
  for (const col of ruweCol) {
    const chk = valideerCmsCollectie(col);
    if (chk.ok) geldigeCollecties.push(col);
    else waarschuwingen.push(`CMS_COLLECTIE_OVERGESLAGEN:${String(col?.sleutel || '')}`);
  }
  const colIds = new Set(geldigeCollecties.map((c) => c.id));
  const ruweItems = Array.isArray(cmsObj.items) ? (cmsObj.items as CmsItem[]) : [];
  const geldigeItems = ruweItems.filter((it) => it && typeof it === 'object' && (!colIds.size || colIds.has(it.collectieId)));

  // Blog
  const blogObj = saneerVeiligObject(invoer.blog && typeof invoer.blog === 'object' ? invoer.blog : {}) as Record<string, unknown>;
  const blogBerichten = Array.isArray(blogObj.berichten)
    ? blogObj.berichten.filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object')).map((b) => saneerBlogBericht(b, site.site.id))
    : [];
  const blogReacties = Array.isArray(blogObj.reacties)
    ? blogObj.reacties.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object')).map((r) => saneerVeiligObject(r))
    : [];
  const blogInstellingen = normaliseerBlogInstellingen(blogObj.instellingen);

  // Formulieren
  const formulieren = Array.isArray(invoer.formulieren)
    ? saneerVeiligObject(invoer.formulieren as SiteFormulierSchema[]).filter((f) => f && typeof f === 'object' && typeof f.sleutel === 'string')
    : [];

  // Automatiseringen
  const automatiseringen = Array.isArray(invoer.automatiseringen)
    ? invoer.automatiseringen.filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')).map((a) => saneerAutomatisering(a, site.site.id))
    : [];

  // SEO
  const seoObj = saneerVeiligObject(invoer.seo && typeof invoer.seo === 'object' ? invoer.seo : {}) as Record<string, unknown>;
  const redirects: RedirectRegel[] = [];
  if (Array.isArray(seoObj.redirects)) {
    for (const r of seoObj.redirects) {
      if (!r || typeof r !== 'object') continue;
      const obj = r as Partial<RedirectRegel> & { isPrefix?: boolean };
      const van = normaliseerRedirectPad(obj.vanPad);
      const naar = typeof obj.naarPad === 'string' && obj.naarPad.startsWith('/')
        ? normaliseerRedirectPad(obj.naarPad)
        : veiligeHref(obj.naarPad);
      if (!van || !naar || naar === '#' || van === naar) {
        waarschuwingen.push(`REDIRECT_OVERGESLAGEN:${String(obj.vanPad || '')}`);
        continue;
      }
      redirects.push({
        id: String(obj.id || `rdr-${redirects.length + 1}`),
        vanPad: van,
        naarPad: naar,
        statusCode: obj.statusCode === 302 ? 302 : 301,
        taalCode: typeof obj.taalCode === 'string' ? obj.taalCode.slice(0, 16) : '',
        actief: obj.actief !== false,
        ...(obj.isPrefix ? { isPrefix: true } : {}),
      } as RedirectRegel);
    }
  }

  // Media
  const mediaBestanden = invoer.mediaBestanden ?? {};
  const mediaLijst: BundelMediaEntry[] = [];
  if (Array.isArray(invoer.media)) {
    for (const m of invoer.media) {
      if (!m || typeof m !== 'object') continue;
      const e = m as Partial<BundelMediaEntry>;
      const padInZip = String(e.padInZip || '');
      if (padInZip && !veiligZipPad(padInZip)) {
        waarschuwingen.push(`ONVEILIG_MEDIAPAD:${padInZip}`);
        continue;
      }
      const rawBin = padInZip ? mediaBestanden[padInZip] : undefined;
      const mimeType = String(e.mimeType || 'application/octet-stream').toLowerCase();
      // Блокуємо активний HTML/JS у медіафайлах
      if (mimeType.includes('html') || mimeType.includes('javascript')) {
        waarschuwingen.push(`ONVEILIGE_MEDIA_MIME:${mimeType}`);
        continue;
      }
      let dataUri = typeof e.dataUri === 'string' ? e.dataUri : undefined;
      if (!dataUri && rawBin && rawBin.byteLength > 0 && rawBin.byteLength <= 15 * 1024 * 1024) {
        dataUri = `data:${mimeType};base64,${u8NaarBase64(rawBin)}`;
      }
      mediaLijst.push({
        id: String(e.id || `med-${mediaLijst.length + 1}`).slice(0, 64),
        bestandsnaam: veiligBundelBestandsnaam(String(e.bestandsnaam || 'media.bin')),
        mimeType,
        bytes: rawBin ? rawBin.byteLength : Math.max(0, Math.round(Number(e.bytes) || 0)),
        breedte: typeof e.breedte === 'number' ? e.breedte : null,
        hoogte: typeof e.hoogte === 'number' ? e.hoogte : null,
        altTekst: String(e.altTekst || '').replace(CTRL_RE, '').slice(0, 300),
        sha256: String(e.sha256 || '').slice(0, 128),
        padInZip,
        ...(dataUri ? { dataUri } : {}),
        ...(e.focalPoint && typeof e.focalPoint === 'object'
          ? {
              focalPoint: {
                x: Math.max(0, Math.min(100, Number((e.focalPoint as { x?: unknown }).x) || 50)),
                y: Math.max(0, Math.min(100, Number((e.focalPoint as { y?: unknown }).y) || 50)),
              },
            }
          : {}),
      });
    }
  }

  const manifest: BundelManifest = {
    schema: SITEBOUWER_BUNDEL_SCHEMA,
    formaat: SITEBOUWER_BUNDEL_FORMAAT,
    siteId: site.site.id,
    siteSlug: site.site.slug,
    siteTitel: site.site.titel,
    taal: site.site.taal,
    aangemaaktOp: typeof manObj.aangemaaktOp === 'string' ? manObj.aangemaaktOp : new Date().toISOString(),
    tellingen: {
      paginas: site.paginas.length,
      cmsCollecties: geldigeCollecties.length,
      cmsItems: geldigeItems.length,
      blogBerichten: blogBerichten.length,
      formulieren: formulieren.length,
      automatiseringen: automatiseringen.length,
      redirects: redirects.length,
      media: mediaLijst.length,
    },
  };

  if (fouten.length > 0) {
    return { ok: false, code: 'BUNDEL_ONGELDIG', fouten };
  }

  return {
    ok: true,
    bundel: {
      manifest,
      site,
      merk,
      cms: { collecties: geldigeCollecties, items: geldigeItems },
      blog: { instellingen: blogInstellingen, berichten: blogBerichten, reacties: blogReacties },
      formulieren,
      automatiseringen,
      seo: {
        redirects,
        ...(Array.isArray(seoObj.domeinen) ? { domeinen: seoObj.domeinen.map(String) } : {}),
        ...(seoObj.extra && typeof seoObj.extra === 'object' ? { extra: seoObj.extra as Record<string, unknown> } : {}),
      },
      media: mediaLijst,
      mediaBestanden,
    },
    waarschuwingen,
  };
}

/** Розпаковує та перевіряє `.sitebouwer-bundel.zip` (захист від path traversal, zip bomb та небезпечного вмісту). */
export function pakSiteBundelZipUit(zipBytes: Uint8Array): BundelUitpakUitkomst {
  if (!(zipBytes instanceof Uint8Array) || zipBytes.byteLength < 22) {
    return { ok: false, code: 'BUNDEL_ZIP_ONGELDIG', fouten: ['ZIP_TE_KLEIN'] };
  }

  let uitgepakt: Record<string, Uint8Array>;
  try {
    uitgepakt = unzipSync(zipBytes);
  } catch {
    return { ok: false, code: 'BUNDEL_ZIP_ONGELDIG', fouten: ['ZIP_NIET_UIT_TE_PAKKEN'] };
  }

  const namen = Object.keys(uitgepakt);
  if (namen.length === 0 || namen.length > MAX_BUNDEL_BESTANDEN) {
    return { ok: false, code: 'BUNDEL_TE_VEEL_BESTANDEN', fouten: [`BESTANDEN_AANTAL:${namen.length}`] };
  }

  let totaalBytes = 0;
  for (const pad of namen) {
    if (!veiligZipPad(pad)) {
      return { ok: false, code: 'BUNDEL_PAD_ONVEILIG', fouten: [`ONVEILIG_PAD:${pad}`] };
    }
    totaalBytes += uitgepakt[pad].byteLength;
    if (totaalBytes > MAX_BUNDEL_UITGEPAKT_BYTES) {
      return { ok: false, code: 'BUNDEL_TE_GROOT', fouten: [`UITGEPAKT_LIMIET:${totaalBytes}`] };
    }
  }

  const manifestRes = leesJsonUitBestand(uitgepakt, 'manifest.json');
  if (!manifestRes.ok) {
    return { ok: false, code: 'BUNDEL_MANIFEST_ONGELDIG', fouten: [manifestRes.fout] };
  }
  const siteRes = leesJsonUitBestand(uitgepakt, 'site.json');
  if (!siteRes.ok) {
    return { ok: false, code: 'BUNDEL_SITE_ONTBREEKT', fouten: [siteRes.fout] };
  }

  const leesOptioneel = (pad: string, fallback: unknown) => {
    if (!uitgepakt[pad]) return fallback;
    const r = leesJsonUitBestand(uitgepakt, pad);
    return r.ok ? r.data : fallback;
  };

  const mediaBestanden: Record<string, Uint8Array> = {};
  for (const pad of namen) {
    if (pad.startsWith('media/') && pad !== 'media/index.json') {
      mediaBestanden[pad] = uitgepakt[pad];
    }
  }

  return valideerEnNormaliseerBundelObject({
    manifest: manifestRes.data,
    site: siteRes.data,
    merk: leesOptioneel('merk.json', undefined),
    cms: leesOptioneel('cms.json', {}),
    blog: leesOptioneel('blog.json', {}),
    formulieren: leesOptioneel('formulieren.json', []),
    automatiseringen: leesOptioneel('automatiseringen.json', []),
    seo: leesOptioneel('seo.json', {}),
    media: leesOptioneel('media/index.json', []),
    mediaBestanden,
  });
}
