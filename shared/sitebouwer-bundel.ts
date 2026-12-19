// SITEBOUWER-008 (Трек 8A: SB-VNEXT-67, SB-VNEXT-68) — портативний пакет проєкту `.sitebouwer-bundel.zip`
// (документ v2, дизайн-система, 3 брейкпоінти, CMS, блог, форми v4, автоматизації, редіректи, SEO/GEO, медіа)
// та перевірка статичного HTML/CSS без JS-коду редактора.
// Чистий модуль: без node:*, без DOM, без Array.prototype.at, без String.prototype.replaceAll, без імпорту vlaggen.
import { strFromU8, strToU8, unzipSync, zipSync, type UnzipFileInfo } from 'fflate';
import type { AanbodKaartItem } from './sitebouwer-aanbod-model';
import { valideerAutomatiseringDag, type SiteAutomatisering } from './sitebouwer-automatiseringen';
import type { BlogBericht } from './sitebouwer-blog-en-formulieren-v2';
import {
  sanitiseerRijkTekst,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from './sitebouwer-cms';
import {
  compileerSiteNaarStatisch,
  maakSiteZip,
  sanitiseerRijkTekstHtml,
  type CompileerOpties,
} from './sitebouwer-compiler';
import {
  normaliseerFocalPoint,
  normaliseerFotoBewerkingSpec,
  normaliseerMapPad,
  normaliseerMediaTags,
  type BlogBerichtVoorGeo,
  type DynamischeRouteVoorGeo,
  type FocalPoint,
  type FotoBewerkingSpec,
} from './sitebouwer-fotostudio-en-geo';
import { themaNaarMerkSysteem } from './sitebouwer-merk';
import {
  SITEBOUWER_LIMIETEN,
  SITEBOUWER_SCHEMA,
  SITEBOUWER_SCHEMA_VNEXT,
  maakId,
  migreerDocumentNaarVnext,
  normaliseerSlug,
  sectieVoorApparaat,
  stijlVoorApparaat,
  valideerSiteDocument,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerTaal,
  type ElementStijlBasis,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
} from './sitebouwer-model';
import {
  losRoosterContainerOp,
  losRoosterItemOp,
  sectieNaarGridContainerLayout,
  type GridContainerLayoutBasis,
  type GridItemLayoutBasis,
} from './sitebouwer-rooster';
import {
  sanitiseerAangepasteCode,
  type AangepasteCodeSlots,
  type RedirectRegel,
} from './sitebouwer-seo';
import { BRAND_KITS } from './sitebouwer-sjablonen';

export const SITEBOUWER_BUNDEL_FORMAAT = 'sitebouwer-bundel-v2' as const;
export const SITEBOUWER_BUNDEL_EXTENSIE = '.sitebouwer-bundel.zip' as const;

export const SITEBOUWER_BUNDEL_LIMIETEN = {
  maxArchiefBytes: 64 * 1024 * 1024, // 64 МБ на стиснутий архів
  maxBestanden: 2000, // щонайбільше 2000 записів у ZIP
  maxEnkelBestandBytes: 25 * 1024 * 1024, // 25 МБ на окремий розпакований файл
  maxTotaalUitgepaktBytes: 100 * 1024 * 1024, // 100 МБ сумарно після розпакування
} as const;

export const SITEBOUWER_BUNDEL_BESTANDEN = [
  'manifest.json',
  'document.json',
  'cms-collecties.json',
  'cms-items.json',
  'blog-berichten.json',
  'formulieren.json',
  'automatiseringen.json',
  'redirects.json',
  'seo-geo.json',
  'media-manifest.json',
] as const;

export const EDITOR_RUNTIME_PATRONEN = [
  'BouwerStudio',
  'HostEditorShell',
  'BouwerCanvas',
  'BouwerInspecteur',
  'BouwerMeertaligEnImportPaneel',
  'BouwerOverlegLaag',
  'BouwerRijkeOnderdelen',
  'HostDomApplicator',
  'ProseMirror',
  '/api/owner/',
  '@vite',
  'react-dom/client',
  '/@react-refresh',
  'vite/client',
  'sitebouwer-client',
] as const;

const GEVAARLIJKE_SLEUTELS = new Set(['__proto__', 'constructor', 'prototype']);
const CTRL_RE = /[\u0000-\u001f\u007f]/g;
const MAX_JSON_DIEPTE = 64;

export interface SiteBundelInhoudsopgaveItem {
  pad: string;
  bytes: number;
  fnv1a32: string;
  crc32: string;
}

export interface SiteBundelManifest {
  formaat: typeof SITEBOUWER_BUNDEL_FORMAAT;
  schemaVersie: typeof SITEBOUWER_SCHEMA_VNEXT;
  geexporteerdOp: string;
  siteId: string;
  slug: string;
  titel: string;
  taal: BouwerTaal;
  bronVersie?: number;
  teller: {
    paginas: number;
    cmsCollecties: number;
    cmsItems: number;
    blogBerichten: number;
    formulieren: number;
    automatiseringen: number;
    redirects: number;
    mediaBestanden: number;
    aanbodItems?: number;
  };
  inhoudsopgave: SiteBundelInhoudsopgaveItem[];
}

export interface SectieBreakpointLayout {
  sectie: Partial<SiteSectie>;
  rooster: GridContainerLayoutBasis;
}

export interface ElementBreakpointLayout {
  stijl: ElementStijlBasis;
  rooster: GridItemLayoutBasis;
}

export interface PaginaBreakpointsSnapshot {
  secties: Record<string, Record<'computer' | 'tablet' | 'telefoon', SectieBreakpointLayout>>;
  elementen: Record<string, Record<'computer' | 'tablet' | 'telefoon', ElementBreakpointLayout>>;
}

export interface SiteLayoutByBreakpoint {
  referentieBreedtes: { computer: 1280; tablet: 768; telefoon: 390 };
  paginas: Record<string, PaginaBreakpointsSnapshot>;
}

export interface SiteBundelSeoGeoData {
  canonicalBaseUrl?: string;
  aangepasteRobotsTxt?: string;
  aangepasteCode?: AangepasteCodeSlots;
  privacyInstellingen?: Record<string, unknown>;
  dynamischeRoutes?: DynamischeRouteVoorGeo[];
  llmsTxt?: string;
  webMcpManifest?: Record<string, unknown>;
}

export interface SiteBundelMediaInvoer {
  id: string;
  bestandsnaam: string;
  mimeType: string;
  bytes?: number;
  data?: Uint8Array;
  dataUri?: string;
  breedte?: number | null;
  hoogte?: number | null;
  altTekst?: string;
  sha256?: string;
  mapPad?: string;
  tags?: string[];
  focalPoint?: FocalPoint;
  bewerkingen?: Partial<FotoBewerkingSpec>;
  oorspronkelijkeUrl?: string;
}

export interface SiteBundelMediaBestand {
  id: string;
  bestandsnaam: string;
  padInBundel: string;
  mimeType: string;
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  sha256: string;
  mapPad: string;
  tags: string[];
  focalPoint: FocalPoint;
  bewerkingen?: Partial<FotoBewerkingSpec>;
  oorspronkelijkeUrl?: string;
}

export interface SiteBundelInvoer {
  doc: SiteDocument;
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  blogBerichten?: readonly BlogBericht[];
  formulieren?: readonly SiteFormulierSchema[];
  automatiseringen?: readonly SiteAutomatisering[];
  redirects?: readonly RedirectRegel[];
  aanbodItems?: readonly AanbodKaartItem[];
  seoGeo?: SiteBundelSeoGeoData;
  media?: readonly SiteBundelMediaInvoer[];
  geexporteerdOp?: string;
}

export interface UitgepakteSiteBundel {
  ok: boolean;
  manifest?: SiteBundelManifest;
  doc?: SiteDocument;
  layoutByBreakpoint?: SiteLayoutByBreakpoint;
  cmsCollecties: CmsCollectie[];
  cmsItems: CmsItem[];
  blogBerichten: BlogBericht[];
  formulieren: SiteFormulierSchema[];
  automatiseringen: SiteAutomatisering[];
  redirects: RedirectRegel[];
  aanbodItems: AanbodKaartItem[];
  seoGeo: SiteBundelSeoGeoData;
  mediaManifest: SiteBundelMediaBestand[];
  mediaBlobs: Record<string, Uint8Array>;
  mediaBestanden: Array<SiteBundelMediaBestand & { data: Uint8Array }>;
  waarschuwingen: string[];
  fouten: string[];
}

export interface StatischeNulJsControleResultaat {
  ok: boolean;
  fouten: string[];
  gecontroleerdeBestanden: number;
  aantalHtmlPaginas: number;
  heeftViewportMeta: boolean;
  heeftCss: boolean;
  heeftResponsieveRegels: boolean;
  gevondenEditorReferenties: string[];
}

const CRC32_TABEL = (() => {
  const tabel = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tabel[i] = c >>> 0;
  }
  return tabel;
})();

/** Обчислює контрольну суму CRC-32 (IEEE 802.3) у 8-символьному шістнадцятковому вигляді. */
export function berekenCrc32Hex(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABEL[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/** Обчислює детермінований 32-бітний хеш FNV-1a у 8-символьному шістнадцятковому вигляді. */
export function berekenFnv1a32Hex(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const BASE64_ALFABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_OMGEKEERD = (() => {
  const map = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64_ALFABET.length; i += 1) {
    map[BASE64_ALFABET.charCodeAt(i)] = i;
  }
  return map;
})();

function decodeerBase64UitDataUri(dataUri: string): Uint8Array | null {
  const m = /^data:[^;,]+(?:;[^;,]+)*;base64,([a-zA-Z0-9+/=\s]+)$/i.exec(String(dataUri || '').trim());
  if (!m) return null;
  const schoon = m[1].replace(/\s+/g, '');
  if (!schoon || schoon.length % 4 !== 0) return null;
  const padding = schoon.endsWith('==') ? 2 : schoon.endsWith('=') ? 1 : 0;
  const uitLengte = (schoon.length / 4) * 3 - padding;
  const uit = new Uint8Array(uitLengte);
  let outIdx = 0;

  for (let i = 0; i < schoon.length; i += 4) {
    const c0 = schoon.charCodeAt(i);
    const c1 = schoon.charCodeAt(i + 1);
    const c2 = schoon.charCodeAt(i + 2);
    const c3 = schoon.charCodeAt(i + 3);
    const b0 = c0 < 128 ? BASE64_OMGEKEERD[c0] : -1;
    const b1 = c1 < 128 ? BASE64_OMGEKEERD[c1] : -1;
    const b2 = c2 === 61 ? 0 : c2 < 128 ? BASE64_OMGEKEERD[c2] : -1;
    const b3 = c3 === 61 ? 0 : c3 < 128 ? BASE64_OMGEKEERD[c3] : -1;
    if (b0 < 0 || b1 < 0 || b2 < 0 || b3 < 0) return null;

    const blok = (b0 << 18) | (b1 << 12) | (b2 << 6) | b3;
    if (outIdx < uitLengte) {
      uit[outIdx] = (blok >> 16) & 0xff;
      outIdx += 1;
    }
    if (c2 !== 61 && outIdx < uitLengte) {
      uit[outIdx] = (blok >> 8) & 0xff;
      outIdx += 1;
    }
    if (c3 !== 61 && outIdx < uitLengte) {
      uit[outIdx] = blok & 0xff;
      outIdx += 1;
    }
  }
  return uit;
}

/** Рекурсивно очищує розпарсений JSON від ключів прототипного забруднення (`__proto__`, `constructor`, `prototype`). */
export function ontsmetJsonWaarde<T = unknown>(waarde: unknown, diepte = 0): T {
  if (diepte > MAX_JSON_DIEPTE) return null as T;
  if (waarde === null || waarde === undefined) return waarde as T;
  if (typeof waarde !== 'object') return waarde as T;
  if (Array.isArray(waarde)) {
    return waarde.map((item) => ontsmetJsonWaarde(item, diepte + 1)) as unknown as T;
  }
  const resultaat: Record<string, unknown> = {};
  const bron = waarde as Record<string, unknown>;
  for (const sleutel of Object.keys(bron)) {
    if (GEVAARLIJKE_SLEUTELS.has(sleutel)) continue;
    resultaat[sleutel] = ontsmetJsonWaarde(bron[sleutel], diepte + 1);
  }
  return resultaat as T;
}

/** Безпечно розбирає JSON-рядок із захистом від забруднення прототипів. */
export function parseerVeiligeJson<T = unknown>(raw: string): { ok: true; waarde: T } | { ok: false; fout: string } {
  try {
    const parsed = JSON.parse(raw, (sleutel, val) => (GEVAARLIJKE_SLEUTELS.has(sleutel) ? undefined : val));
    return { ok: true, waarde: ontsmetJsonWaarde<T>(parsed) };
  } catch {
    return { ok: false, fout: 'JSON_ONGELDIG' };
  }
}

/** Перевіряє відносний шлях запису в ZIP-архіві на zip-slip, зворотні скісні риси, нульові байти та диски Windows. */
export function controleerVeiligZipPad(rawPad: string): { ok: true; pad: string; isMap: boolean } | { ok: false; reden: string } {
  if (!rawPad || typeof rawPad !== 'string') {
    return { ok: false, reden: 'LEEG_PAD' };
  }
  if (rawPad.includes('\0') || CTRL_RE.test(rawPad)) {
    return { ok: false, reden: 'BESTURINGSTEKENS_IN_PAD' };
  }
  if (rawPad.includes('\\')) {
    return { ok: false, reden: 'BACKSLASH_IN_PAD' };
  }
  if (rawPad.startsWith('/')) {
    return { ok: false, reden: 'ABSOLUTE_PAD' };
  }
  if (/^[a-zA-Z]:/.test(rawPad)) {
    return { ok: false, reden: 'WINDOWS_SCHIJFLETTER' };
  }

  const isMap = rawPad.endsWith('/');
  const kern = isMap ? rawPad.slice(0, -1) : rawPad;
  if (!kern) {
    return { ok: false, reden: 'LEEG_PAD' };
  }
  const delen = kern.split('/');
  for (const deel of delen) {
    if (!deel || deel === '.' || deel === '..' || GEVAARLIJKE_SLEUTELS.has(deel)) {
      return { ok: false, reden: 'PAD_TRAVERSAL' };
    }
  }
  return { ok: true, pad: rawPad, isMap };
}

function maakVeiligeMediaBestandsnaam(
  id: string,
  bestandsnaam: string,
  gezien: Set<string>,
): string {
  const ruw = String(bestandsnaam || 'bestand')
    .replace(CTRL_RE, '')
    .split('/').pop()
    ?.split('\\').pop() || 'bestand';
  const schoon = ruw
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || `${normaliseerSlug(id)}.bin`;

  const puntIdx = schoon.lastIndexOf('.');
  const stam = puntIdx > 0 ? schoon.slice(0, puntIdx) : schoon;
  const ext = puntIdx > 0 ? schoon.slice(puntIdx) : '';

  let kandidaat = `media/${schoon}`;
  let teller = 2;
  while (gezien.has(kandidaat)) {
    kandidaat = `media/${stam}-${teller}${ext}`;
    teller += 1;
  }
  gezien.add(kandidaat);
  return kandidaat;
}

function bouwLayoutByBreakpointSnapshot(doc: SiteDocument): SiteLayoutByBreakpoint {
  const paginas: Record<string, PaginaBreakpointsSnapshot> = {};

  const verzamelElementen = (
    lijst: readonly SiteElement[],
    doel: Record<string, Record<'computer' | 'tablet' | 'telefoon', ElementBreakpointLayout>>,
  ) => {
    for (const el of lijst) {
      doel[el.id] = {
        computer: {
          stijl: stijlVoorApparaat(el.stijl, 'computer'),
          rooster: losRoosterItemOp(el.stijl.rooster, 'computer'),
        },
        tablet: {
          stijl: stijlVoorApparaat(el.stijl, 'tablet'),
          rooster: losRoosterItemOp(el.stijl.rooster, 'tablet'),
        },
        telefoon: {
          stijl: stijlVoorApparaat(el.stijl, 'telefoon'),
          rooster: losRoosterItemOp(el.stijl.rooster, 'telefoon'),
        },
      };
      if (el.kinderen?.length) {
        verzamelElementen(el.kinderen, doel);
      }
    }
  };

  for (const pag of doc.paginas) {
    const sectiesSnap: Record<string, Record<'computer' | 'tablet' | 'telefoon', SectieBreakpointLayout>> = {};
    const elementenSnap: Record<string, Record<'computer' | 'tablet' | 'telefoon', ElementBreakpointLayout>> = {};

    for (const sec of pag.secties) {
      const maakSecSnapshot = (app: 'computer' | 'tablet' | 'telefoon'): SectieBreakpointLayout => {
        const s = sectieVoorApparaat(sec, app);
        return {
          sectie: {
            indeling: s.indeling,
            kolommen: s.kolommen,
            maxBreedtePx: s.maxBreedtePx,
            minHoogtePx: s.minHoogtePx,
            paddingY: s.paddingY,
            paddingX: s.paddingX,
            gapPx: s.gapPx,
            verborgenOp: s.verborgenOp,
          },
          rooster: losRoosterContainerOp(sectieNaarGridContainerLayout(sec), app),
        };
      };

      sectiesSnap[sec.id] = {
        computer: maakSecSnapshot('computer'),
        tablet: maakSecSnapshot('tablet'),
        telefoon: maakSecSnapshot('telefoon'),
      };

      verzamelElementen(sec.kinderen, elementenSnap);
    }

    paginas[pag.id] = {
      secties: sectiesSnap,
      elementen: elementenSnap,
    };
  }

  return {
    referentieBreedtes: { computer: 1280, tablet: 768, telefoon: 390 },
    paginas,
  };
}

function saneerElementVoorBundel(el: SiteElement, waarschuwingen: string[]): SiteElement {
  let actie = el.actie;
  if (actie?.soort === 'url' && actie.doel) {
    const veilig = veiligeHref(actie.doel);
    if (veilig !== actie.doel.trim()) {
      waarschuwingen.push(`GESANEERD_URL:${el.id}`);
      actie = { ...actie, doel: veilig };
    }
  }
  let src = el.src;
  if (el.soort === 'afbeelding' && src) {
    const veilig = veiligeAfbeeldingSrc(src);
    if (!veilig) {
      waarschuwingen.push(`GESANEERD_AFBEELDING:${el.id}`);
      src = '';
    } else {
      src = veilig;
    }
  }
  const items = Array.isArray(el.items)
    ? el.items.map((it) => {
        let nextTekst = it.tekst;
        if (el.soort === 'menu' && typeof nextTekst === 'string') {
          const veilig = veiligeHref(nextTekst);
          if (veilig !== nextTekst.trim()) {
            waarschuwingen.push(`GESANEERD_MENU_URL:${el.id}`);
          }
          nextTekst = veilig;
        } else if (typeof nextTekst === 'string') {
          nextTekst = nextTekst.slice(0, 600);
        }
        let nextSrc = it.src;
        if (typeof nextSrc === 'string' && nextSrc) {
          const veilig = veiligeAfbeeldingSrc(nextSrc);
          if (!veilig) {
            waarschuwingen.push(`GESANEERD_ITEM_AFBEELDING:${el.id}`);
            nextSrc = '';
          } else {
            nextSrc = veilig;
          }
        }
        return {
          ...it,
          titel: String(it.titel || '').slice(0, 200),
          ...(nextTekst !== undefined ? { tekst: nextTekst } : {}),
          ...(nextSrc !== undefined ? { src: nextSrc } : {}),
        };
      })
    : undefined;

  const rijkTekstHtml = typeof el.rijkTekstHtml === 'string' && el.rijkTekstHtml.trim()
    ? sanitiseerRijkTekstHtml(el.rijkTekstHtml)
    : undefined;

  return {
    ...el,
    id: String(el.id || maakId('el')),
    tekst: typeof el.tekst === 'string' ? el.tekst.slice(0, SITEBOUWER_LIMIETEN.maxTekstLengte) : el.tekst,
    ...(rijkTekstHtml !== undefined ? { rijkTekstHtml } : {}),
    ...(el.fotoBewerkingen ? { fotoBewerkingen: normaliseerFotoBewerkingSpec(el.fotoBewerkingen) } : {}),
    ...(el.focalPoint ? { focalPoint: normaliseerFocalPoint(el.focalPoint) } : {}),
    stijl: el.stijl && typeof el.stijl === 'object' ? { ...el.stijl } : {},
    ...(actie ? { actie } : {}),
    ...(src !== undefined ? { src } : {}),
    ...(items ? { items } : {}),
    ...(Array.isArray(el.kinderen) ? { kinderen: el.kinderen.map((k) => saneerElementVoorBundel(k, waarschuwingen)) } : {}),
  };
}

function normaliseerBundelDocument(
  ruw: unknown,
  waarschuwingen: string[],
): { ok: true; doc: SiteDocument; layoutByBreakpoint?: SiteLayoutByBreakpoint } | { ok: false; fouten: string[] } {
  if (!ruw || typeof ruw !== 'object' || Array.isArray(ruw)) {
    return { ok: false, fouten: ['BUNDEL_DOCUMENT_ONGELDIG'] };
  }
  const obj = ruw as Partial<SiteDocument> & { layoutByBreakpoint?: SiteLayoutByBreakpoint };
  if (
    (obj.schema !== SITEBOUWER_SCHEMA && obj.schema !== SITEBOUWER_SCHEMA_VNEXT)
    || !obj.site
    || typeof obj.site !== 'object'
    || !Array.isArray(obj.paginas)
  ) {
    return { ok: false, fouten: ['BUNDEL_DOCUMENT_SCHEMA_ONGELDIG'] };
  }

  const thema = obj.site.thema && typeof obj.site.thema === 'object' ? obj.site.thema : BRAND_KITS[0];
  const merkSysteem = obj.site.merkSysteem && typeof obj.site.merkSysteem === 'object'
    ? obj.site.merkSysteem
    : themaNaarMerkSysteem(thema);

  const voorlopig: SiteDocument = {
    schema: SITEBOUWER_SCHEMA_VNEXT,
    site: {
      id: String(obj.site.id || maakId('site')),
      slug: normaliseerSlug(String(obj.site.slug || obj.site.titel || 'site')),
      titel: String(obj.site.titel || 'Site').trim().slice(0, 180) || 'Site',
      beschrijving: String(obj.site.beschrijving || '').slice(0, 400),
      taal: obj.site.taal === 'nl' ? 'nl' : 'uk',
      status: obj.site.status === 'gepubliceerd' || obj.site.status === 'gearchiveerd' ? obj.site.status : 'concept',
      thema,
      merkSysteem,
      versie: typeof obj.site.versie === 'number' && Number.isFinite(obj.site.versie) && obj.site.versie >= 1
        ? Math.round(obj.site.versie)
        : 1,
    },
    paginas: obj.paginas.map((p: SitePagina, idx: number) => ({
      ...p,
      id: String(p.id || maakId('pag')),
      pad: String(p.pad || (idx === 0 ? '/' : `/pagina-${idx + 1}`)),
      titel: String(p.titel || `Pagina ${idx + 1}`).slice(0, 180),
      volgorde: typeof p.volgorde === 'number' && Number.isFinite(p.volgorde) ? p.volgorde : idx,
      isHome: Boolean(p.isHome || p.pad === '/'),
      seo: p.seo && typeof p.seo === 'object'
        ? {
            titel: String(p.seo.titel || ''),
            beschrijving: String(p.seo.beschrijving || ''),
            ...(typeof p.seo.noIndex === 'boolean' ? { noIndex: p.seo.noIndex } : {}),
          }
        : { titel: String(p.titel || ''), beschrijving: '' },
      secties: Array.isArray(p.secties)
        ? p.secties.map((s: SiteSectie) => ({
            ...s,
            id: String(s.id || maakId('sec')),
            kinderen: Array.isArray(s.kinderen) ? s.kinderen.map((el) => saneerElementVoorBundel(el, waarschuwingen)) : [],
          }))
        : [],
      versie: typeof p.versie === 'number' && Number.isFinite(p.versie) && p.versie >= 1 ? Math.round(p.versie) : 1,
    })),
    ...(obj.talen && typeof obj.talen === 'object' ? { talen: obj.talen } : {}),
  };

  if (voorlopig.paginas.length > 0 && !voorlopig.paginas.some((p) => p.isHome)) {
    voorlopig.paginas[0].isHome = true;
  }

  const gemigreerd = migreerDocumentNaarVnext(voorlopig);
  const check = valideerSiteDocument(gemigreerd);
  if (!check.ok) {
    return { ok: false, fouten: check.fouten };
  }
  return {
    ok: true,
    doc: gemigreerd,
    layoutByBreakpoint: obj.layoutByBreakpoint,
  };
}

/**
 * Експортує повний проєкт SiteBouwer vNext у портативний безвтратний архів `.sitebouwer-bundel.zip`
 * (документ v2 з `merkSysteem` і 3 брейкпоінтами, CMS, блог, форми v4, автоматизації, редіректи, SEO/GEO та бінарні медіафайли).
 */
export function maakSiteBouwerBundelZip(invoer: SiteBundelInvoer): Uint8Array {
  const gemigreerd = migreerDocumentNaarVnext(invoer.doc);
  const docVoorBundel: SiteDocument = {
    ...gemigreerd,
    schema: SITEBOUWER_SCHEMA_VNEXT,
    site: {
      ...gemigreerd.site,
      merkSysteem: gemigreerd.site.merkSysteem ?? themaNaarMerkSysteem(gemigreerd.site.thema),
    },
  };
  const layoutByBreakpoint = bouwLayoutByBreakpointSnapshot(docVoorBundel);

  const cmsCollecties = [...(invoer.cmsCollecties ?? [])];
  const cmsItems = [...(invoer.cmsItems ?? [])];
  const blogBerichten = [...(invoer.blogBerichten ?? [])];
  const formulieren = [...(invoer.formulieren ?? [])];
  const automatiseringen = [...(invoer.automatiseringen ?? [])];
  const redirects = [...(invoer.redirects ?? [])];
  const aanbodItems = [...(invoer.aanbodItems ?? [])];
  const seoGeo: SiteBundelSeoGeoData = invoer.seoGeo ? { ...invoer.seoGeo } : {};

  const mediaManifest: SiteBundelMediaBestand[] = [];
  const gezieneMediaPaden = new Set<string>();
  const inhoudBestanden: Record<string, Uint8Array> = {};

  for (const item of invoer.media ?? []) {
    const padInBundel = maakVeiligeMediaBestandsnaam(item.id, item.bestandsnaam, gezieneMediaPaden);
    const ruweBytes = item.data instanceof Uint8Array
      ? item.data
      : item.dataUri
        ? decodeerBase64UitDataUri(item.dataUri)
        : null;
    const bytes = ruweBytes ? new Uint8Array(ruweBytes) : new Uint8Array(0);
    if (ruweBytes) {
      inhoudBestanden[padInBundel] = bytes;
    }
    mediaManifest.push({
      id: item.id,
      bestandsnaam: item.bestandsnaam,
      padInBundel,
      mimeType: item.mimeType || 'application/octet-stream',
      bytes: bytes.byteLength || item.bytes || 0,
      breedte: item.breedte ?? null,
      hoogte: item.hoogte ?? null,
      altTekst: String(item.altTekst ?? ''),
      sha256: String(item.sha256 ?? ''),
      mapPad: normaliseerMapPad(item.mapPad ?? '/'),
      tags: normaliseerMediaTags(item.tags ?? []),
      focalPoint: normaliseerFocalPoint(item.focalPoint),
      ...(item.bewerkingen ? { bewerkingen: normaliseerFotoBewerkingSpec(item.bewerkingen) } : {}),
      ...(item.oorspronkelijkeUrl ? { oorspronkelijkeUrl: item.oorspronkelijkeUrl } : {}),
    });
  }

  const schrijfJson = (naam: string, data: unknown) => {
    inhoudBestanden[naam] = strToU8(`${JSON.stringify(data, null, 2)}\n`);
  };

  schrijfJson('document.json', {
    ...docVoorBundel,
    layoutByBreakpoint,
  });
  schrijfJson('cms-collecties.json', cmsCollecties);
  schrijfJson('cms-items.json', cmsItems);
  schrijfJson('blog-berichten.json', blogBerichten);
  schrijfJson('formulieren.json', formulieren);
  schrijfJson('automatiseringen.json', automatiseringen);
  schrijfJson('redirects.json', redirects);
  schrijfJson('cms/aanbod.json', aanbodItems);
  schrijfJson('seo-geo.json', seoGeo);
  schrijfJson('media-manifest.json', mediaManifest);

  const inhoudsopgave: SiteBundelInhoudsopgaveItem[] = Object.keys(inhoudBestanden)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((pad) => {
      const data = inhoudBestanden[pad];
      return {
        pad,
        bytes: data.byteLength,
        fnv1a32: berekenFnv1a32Hex(data),
        crc32: berekenCrc32Hex(data),
      };
    });

  const manifest: SiteBundelManifest = {
    formaat: SITEBOUWER_BUNDEL_FORMAAT,
    schemaVersie: SITEBOUWER_SCHEMA_VNEXT,
    geexporteerdOp: invoer.geexporteerdOp || new Date().toISOString(),
    siteId: docVoorBundel.site.id,
    slug: docVoorBundel.site.slug,
    titel: docVoorBundel.site.titel,
    taal: docVoorBundel.site.taal,
    bronVersie: docVoorBundel.site.versie,
    teller: {
      paginas: docVoorBundel.paginas.length,
      cmsCollecties: cmsCollecties.length,
      cmsItems: cmsItems.length,
      blogBerichten: blogBerichten.length,
      formulieren: formulieren.length,
      automatiseringen: automatiseringen.length,
      redirects: redirects.length,
      mediaBestanden: mediaManifest.length,
      aanbodItems: aanbodItems.length,
    },
    inhoudsopgave,
  };

  const archiefEntries: Record<string, Uint8Array> = {
    'manifest.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
    ...inhoudBestanden,
  };

  return zipSync(archiefEntries, { level: 6 });
}

function leesVeiligUitZip(
  zipBytes: Uint8Array,
  alleenManifest = false,
): {
  ok: true;
  bestanden: Record<string, Uint8Array>;
  alleNamen: string[];
} | {
  ok: false;
  fouten: string[];
} {
  if (!(zipBytes instanceof Uint8Array) || zipBytes.byteLength === 0) {
    return { ok: false, fouten: ['BUNDEL_ZIP_LEEG'] };
  }
  if (zipBytes.byteLength > SITEBOUWER_BUNDEL_LIMIETEN.maxArchiefBytes) {
    return { ok: false, fouten: ['BUNDEL_ARCHIEF_TE_GROOT'] };
  }

  const alleNamen: string[] = [];
  let aantal = 0;
  let gedeclareerdTotaal = 0;
  let filterFout: string | null = null;

  let uitgepakt: Record<string, Uint8Array>;
  try {
    uitgepakt = unzipSync(zipBytes, {
      filter: (file: UnzipFileInfo) => {
        if (filterFout) return false;
        aantal += 1;
        if (aantal > SITEBOUWER_BUNDEL_LIMIETEN.maxBestanden) {
          filterFout = 'BUNDEL_TE_VEEL_BESTANDEN';
          return false;
        }
        const padCheck = controleerVeiligZipPad(file.name);
        if (!padCheck.ok) {
          filterFout = `BUNDEL_ONVEILIG_PAD:${padCheck.reden}:${file.name.slice(0, 80)}`;
          return false;
        }
        if (padCheck.isMap) {
          return false;
        }
        if (file.originalSize > SITEBOUWER_BUNDEL_LIMIETEN.maxEnkelBestandBytes) {
          filterFout = `BUNDEL_BESTAND_TE_GROOT:${file.name.slice(0, 80)}`;
          return false;
        }
        gedeclareerdTotaal += Math.max(0, file.originalSize);
        if (gedeclareerdTotaal > SITEBOUWER_BUNDEL_LIMIETEN.maxTotaalUitgepaktBytes) {
          filterFout = 'BUNDEL_TOTAAL_TE_GROOT';
          return false;
        }
        alleNamen.push(file.name);
        if (alleenManifest) {
          return file.name === 'manifest.json';
        }
        return true;
      },
    });
  } catch {
    return { ok: false, fouten: [filterFout || 'BUNDEL_ZIP_ONGELDIG'] };
  }

  if (filterFout) {
    return { ok: false, fouten: [filterFout] };
  }

  let echtTotaal = 0;
  const veiligeBestanden: Record<string, Uint8Array> = {};
  for (const naam of Object.keys(uitgepakt)) {
    const check = controleerVeiligZipPad(naam);
    if (!check.ok) {
      return { ok: false, fouten: [`BUNDEL_ONVEILIG_PAD:${check.reden}:${naam.slice(0, 80)}`] };
    }
    if (check.isMap) continue;
    const inhoud = uitgepakt[naam];
    if (inhoud.byteLength > SITEBOUWER_BUNDEL_LIMIETEN.maxEnkelBestandBytes) {
      return { ok: false, fouten: [`BUNDEL_BESTAND_TE_GROOT:${naam.slice(0, 80)}`] };
    }
    echtTotaal += inhoud.byteLength;
    if (echtTotaal > SITEBOUWER_BUNDEL_LIMIETEN.maxTotaalUitgepaktBytes) {
      return { ok: false, fouten: ['BUNDEL_TOTAAL_TE_GROOT'] };
    }
    veiligeBestanden[naam] = inhoud;
  }

  return { ok: true, bestanden: veiligeBestanden, alleNamen };
}

/** Швидко перевіряє, чи є ZIP-архів портативним пакетом `.sitebouwer-bundel.zip` (`manifest.json` + `document.json`). */
export function isSiteBouwerBundelZip(zipBytes: Uint8Array): boolean {
  const res = leesVeiligUitZip(zipBytes, true);
  if (!res.ok) return false;
  const manifestBytes = res.bestanden['manifest.json'];
  if (!manifestBytes) return false;
  if (!res.alleNamen.includes('document.json')) return false;
  const parsed = parseerVeiligeJson<Partial<SiteBundelManifest>>(strFromU8(manifestBytes));
  return parsed.ok && parsed.waarde?.formaat === SITEBOUWER_BUNDEL_FORMAAT;
}

function legeUitpakFout(fouten: string[], waarschuwingen: string[] = []): UitgepakteSiteBundel {
  return {
    ok: false,
    cmsCollecties: [],
    cmsItems: [],
    blogBerichten: [],
    formulieren: [],
    automatiseringen: [],
    redirects: [],
    aanbodItems: [],
    seoGeo: {},
    mediaManifest: [],
    mediaBlobs: {},
    mediaBestanden: [],
    waarschuwingen,
    fouten,
  };
}

/**
 * Безпечно розпаковує та перевіряє `.sitebouwer-bundel.zip`:
 * блокує zip-slip (`..`, `\`, абсолютні шляхи, диски Windows), zip-бомби й забруднення прототипів.
 */
export function pakSiteBouwerBundelUit(zipBytes: Uint8Array): UitgepakteSiteBundel {
  const waarschuwingen: string[] = [];
  const gelezen = leesVeiligUitZip(zipBytes, false);
  if (!gelezen.ok) {
    return legeUitpakFout(gelezen.fouten, waarschuwingen);
  }

  const { bestanden } = gelezen;
  const manifestBytes = bestanden['manifest.json'];
  const docBytes = bestanden['document.json'];
  if (!manifestBytes) {
    return legeUitpakFout(['BUNDEL_MANIFEST_ONTBREEKT'], waarschuwingen);
  }
  if (!docBytes) {
    return legeUitpakFout(['BUNDEL_DOCUMENT_ONTBREEKT'], waarschuwingen);
  }

  const manifestParsed = parseerVeiligeJson<SiteBundelManifest>(strFromU8(manifestBytes));
  if (!manifestParsed.ok || !manifestParsed.waarde || manifestParsed.waarde.formaat !== SITEBOUWER_BUNDEL_FORMAAT) {
    return legeUitpakFout(['BUNDEL_FORMAAT_ONGELDIG'], waarschuwingen);
  }
  const manifest = manifestParsed.waarde;

  if (Array.isArray(manifest.inhoudsopgave)) {
    for (const item of manifest.inhoudsopgave) {
      if (!item || typeof item.pad !== 'string') continue;
      const padCheck = controleerVeiligZipPad(item.pad);
      if (!padCheck.ok || padCheck.isMap) {
        return legeUitpakFout([`BUNDEL_INHOUDSOPGAVE_ONVEILIG_PAD:${String(item.pad).slice(0, 60)}`], waarschuwingen);
      }
      const bytes = bestanden[item.pad];
      if (!bytes) {
        return legeUitpakFout([`BUNDEL_BESTAND_ONTBREEKT:${item.pad}`], waarschuwingen);
      }
      if (typeof item.bytes === 'number' && bytes.byteLength !== item.bytes) {
        return legeUitpakFout([`BUNDEL_GROOTTE_MISMATCH:${item.pad}`], waarschuwingen);
      }
      if (item.crc32 && berekenCrc32Hex(bytes) !== item.crc32) {
        return legeUitpakFout([`BUNDEL_CRC_MISMATCH:${item.pad}`], waarschuwingen);
      }
      if (item.fnv1a32 && berekenFnv1a32Hex(bytes) !== item.fnv1a32) {
        return legeUitpakFout([`BUNDEL_FNV_MISMATCH:${item.pad}`], waarschuwingen);
      }
    }
  }

  const docParsed = parseerVeiligeJson<unknown>(strFromU8(docBytes));
  if (!docParsed.ok) {
    return legeUitpakFout(['BUNDEL_DOCUMENT_JSON_ONGELDIG'], waarschuwingen);
  }
  const docNorm = normaliseerBundelDocument(docParsed.waarde, waarschuwingen);
  if (!docNorm.ok) {
    return legeUitpakFout(docNorm.fouten, waarschuwingen);
  }

  const leesJsonArray = <T>(pad: string): { ok: true; items: T[] } | { ok: false; fout: string } => {
    const raw = bestanden[pad];
    if (!raw) return { ok: true, items: [] };
    const parsed = parseerVeiligeJson<unknown>(strFromU8(raw));
    if (!parsed.ok) return { ok: false, fout: `BUNDEL_JSON_ONGELDIG:${pad}` };
    if (!Array.isArray(parsed.waarde)) return { ok: false, fout: `BUNDEL_LIJST_VERWACHT:${pad}` };
    return { ok: true, items: parsed.waarde as T[] };
  };

  const cmsColRes = leesJsonArray<CmsCollectie>('cms-collecties.json');
  const cmsItemsRes = leesJsonArray<CmsItem>('cms-items.json');
  const blogRes = leesJsonArray<BlogBericht>('blog-berichten.json');
  const formRes = leesJsonArray<SiteFormulierSchema>('formulieren.json');
  const autoRes = leesJsonArray<SiteAutomatisering>('automatiseringen.json');
  const redirRes = leesJsonArray<RedirectRegel>('redirects.json');
  const aanbodPad = bestanden['cms/aanbod.json']
    ? 'cms/aanbod.json'
    : bestanden['site-bundel/cms/aanbod.json']
      ? 'site-bundel/cms/aanbod.json'
      : bestanden['aanbod.json']
        ? 'aanbod.json'
        : null;
  const aanbodRes = aanbodPad ? leesJsonArray<AanbodKaartItem>(aanbodPad) : ({ ok: true, items: [] as AanbodKaartItem[] });
  const mediaManRes = leesJsonArray<SiteBundelMediaBestand>('media-manifest.json');

  const jsonFouten = [cmsColRes, cmsItemsRes, blogRes, formRes, autoRes, redirRes, aanbodRes, mediaManRes]
    .filter((r): r is { ok: false; fout: string } => !r.ok)
    .map((r) => r.fout);
  if (jsonFouten.length > 0) {
    return legeUitpakFout(jsonFouten, waarschuwingen);
  }

  let seoGeo: SiteBundelSeoGeoData = {};
  if (bestanden['seo-geo.json']) {
    const seoParsed = parseerVeiligeJson<unknown>(strFromU8(bestanden['seo-geo.json']));
    if (!seoParsed.ok || !seoParsed.waarde || typeof seoParsed.waarde !== 'object' || Array.isArray(seoParsed.waarde)) {
      return legeUitpakFout(['BUNDEL_JSON_ONGELDIG:seo-geo.json'], waarschuwingen);
    }
    const ruwSeo = seoParsed.waarde as SiteBundelSeoGeoData;
    seoGeo = {
      ...ruwSeo,
      ...(ruwSeo.aangepasteCode
        ? { aangepasteCode: sanitiseerAangepasteCode(ruwSeo.aangepasteCode).slots }
        : {}),
    };
  }

  const blogBerichten: BlogBericht[] = (blogRes as { ok: true; items: BlogBericht[] }).items.map((b) => ({
    ...b,
    inhoudHtml: sanitiseerRijkTekst(b.inhoudHtml || ''),
    omslagMediaUrl: b.omslagMediaUrl ? veiligeAfbeeldingSrc(b.omslagMediaUrl) : '',
  }));

  const automatiseringen = (autoRes as { ok: true; items: SiteAutomatisering[] }).items.map((a) => {
    const dagCheck = valideerAutomatiseringDag(a.knopen || [], a.randen || []);
    if (!dagCheck.ok) {
      waarschuwingen.push(`AUTOMATISERING_DAG_WAARSCHUWING:${a.id}`);
    }
    return a;
  });

  const redirects: RedirectRegel[] = (redirRes as { ok: true; items: RedirectRegel[] }).items.map((r) => ({
    ...r,
    statusCode: r.statusCode === 302 ? 302 : 301,
    actief: Boolean(r.actief),
  }));

  const mediaBlobs: Record<string, Uint8Array> = {};
  for (const pad of Object.keys(bestanden)) {
    if (pad.startsWith('media/')) {
      mediaBlobs[pad] = bestanden[pad];
    }
  }

  const mediaManifest: SiteBundelMediaBestand[] = [];
  const mediaBestanden: Array<SiteBundelMediaBestand & { data: Uint8Array }> = [];
  for (const item of (mediaManRes as { ok: true; items: SiteBundelMediaBestand[] }).items) {
    const padCheck = controleerVeiligZipPad(String(item.padInBundel || ''));
    if (!padCheck.ok || padCheck.isMap || !padCheck.pad.startsWith('media/')) {
      return legeUitpakFout([`BUNDEL_ONVEILIG_MEDIA_PAD:${String(item.padInBundel || '').slice(0, 60)}`], waarschuwingen);
    }
    const blob = mediaBlobs[padCheck.pad] ?? new Uint8Array(0);
    const normItem: SiteBundelMediaBestand = {
      ...item,
      padInBundel: padCheck.pad,
      bytes: blob.byteLength || item.bytes || 0,
      mapPad: normaliseerMapPad(item.mapPad ?? '/'),
      tags: normaliseerMediaTags(item.tags ?? []),
      focalPoint: normaliseerFocalPoint(item.focalPoint),
      ...(item.bewerkingen ? { bewerkingen: normaliseerFotoBewerkingSpec(item.bewerkingen) } : {}),
    };
    mediaManifest.push(normItem);
    mediaBestanden.push({ ...normItem, data: blob });
  }

  return {
    ok: true,
    manifest,
    doc: docNorm.doc,
    layoutByBreakpoint: docNorm.layoutByBreakpoint,
    cmsCollecties: (cmsColRes as { ok: true; items: CmsCollectie[] }).items,
    cmsItems: (cmsItemsRes as { ok: true; items: CmsItem[] }).items,
    blogBerichten,
    formulieren: (formRes as { ok: true; items: SiteFormulierSchema[] }).items,
    automatiseringen,
    redirects,
    aanbodItems: (aanbodRes as { ok: true; items: AanbodKaartItem[] }).items,
    seoGeo,
    mediaManifest,
    mediaBlobs,
    mediaBestanden,
    waarschuwingen,
    fouten: [],
  };
}

/** Перетворює масив `BlogBericht` на компактні метадані для статичного SEO/GEO-компілятора. */
export function blogBerichtenNaarGeo(berichten: readonly BlogBericht[]): BlogBerichtVoorGeo[] {
  return berichten.map((b) => ({
    slug: b.slug,
    titel: b.titel,
    samenvatting: b.samenvatting,
    inhoudHtml: b.inhoudHtml,
    omslagMediaUrl: b.omslagMediaUrl,
    auteurNaam: b.auteurNaam,
    categorie: b.categorie,
    tags: b.tags,
    leestijdMin: b.leestijdMin,
    status: b.status,
    gepubliceerdOp: b.gepubliceerdOp ?? undefined,
    bijgewerktOp: b.bijgewerktOp,
  }));
}

/**
 * SB-VNEXT-68: Компілює сайт у чистий статичний HTML/CSS/GEO ZIP-архів із нульовим JavaScript-рантаймом редактора.
 */
export function maakNulJsStatischeSiteZip(
  doc: SiteDocument,
  opties: CompileerOpties = {},
): Uint8Array {
  return maakSiteZip(doc, opties);
}

/**
 * Зручний компілятор статичної вітрини (`0 KB editor JS`) безпосередньо з повної моделі або розпакованого пакета.
 */
export function maakNulJsStatischeSiteZipVanBundel(
  invoer: Pick<SiteBundelInvoer, 'doc' | 'cmsCollecties' | 'cmsItems' | 'blogBerichten' | 'formulieren' | 'seoGeo'> & {
    aanbodItems?: readonly AanbodKaartItem[];
  },
  extraOpties: Omit<CompileerOpties, 'cmsCollecties' | 'cmsItems' | 'formulieren' | 'blogBerichten'> = {},
): Uint8Array {
  return maakSiteZip(invoer.doc, {
    ...extraOpties,
    cmsCollecties: invoer.cmsCollecties,
    cmsItems: invoer.cmsItems,
    formulieren: invoer.formulieren,
    aanbodItems: invoer.aanbodItems,
    blogBerichten: invoer.blogBerichten ? blogBerichtenNaarGeo(invoer.blogBerichten) : undefined,
    dynamischeRoutes: extraOpties.dynamischeRoutes ?? invoer.seoGeo?.dynamischeRoutes,
    aangepasteCode: extraOpties.aangepasteCode ?? invoer.seoGeo?.aangepasteCode,
    aangepasteRobotsTxt: extraOpties.aangepasteRobotsTxt ?? invoer.seoGeo?.aangepasteRobotsTxt,
    basisUrl: extraOpties.basisUrl ?? invoer.seoGeo?.canonicalBaseUrl,
  });
}

/**
 * Перевіряє статичний ZIP-архів (`SB-VNEXT-68`) на відсутність будь-яких посилань на редактор (`BouwerStudio`, `HostEditorShell`,
 * `BouwerCanvas`, `BouwerInspecteur`, `@vite`, `react-dom/client`), наявність адаптивного `viewport` та CSS із брейкпоінтами.
 */
export function controleerNulEditorRuntimeInStatischeZip(zipBytes: Uint8Array): StatischeNulJsControleResultaat {
  const gelezen = leesVeiligUitZip(zipBytes, false);
  if (!gelezen.ok) {
    return {
      ok: false,
      fouten: gelezen.fouten,
      gecontroleerdeBestanden: 0,
      aantalHtmlPaginas: 0,
      heeftViewportMeta: false,
      heeftCss: false,
      heeftResponsieveRegels: false,
      gevondenEditorReferenties: [],
    };
  }

  const fouten: string[] = [];
  const gevondenEditorReferenties: string[] = [];
  const namen = Object.keys(gelezen.bestanden);
  let aantalHtmlPaginas = 0;
  let alleHtmlHebbenViewport = true;
  let heeftCss = false;
  let heeftResponsieveRegels = false;

  for (const naam of namen) {
    const laag = naam.toLowerCase();
    const isToegestaneStorefrontJs = laag === 'assets/site.js';
    if (!isToegestaneStorefrontJs && (laag.endsWith('.js') || laag.endsWith('.mjs') || laag.endsWith('.jsx') || laag.endsWith('.tsx'))) {
      fouten.push(`VERBODEN_JS_BESTAND:${naam}`);
      continue;
    }
    if (!isToegestaneStorefrontJs && !/\.(html?|css|json|xml|txt|webmanifest)$/i.test(laag)) continue;

    const tekst = strFromU8(gelezen.bestanden[naam]);
    for (const patroon of EDITOR_RUNTIME_PATRONEN) {
      if (tekst.includes(patroon)) {
        const hit = `${naam}:${patroon}`;
        gevondenEditorReferenties.push(hit);
        fouten.push(`EDITOR_RUNTIME_GEVONDEN:${hit}`);
      }
    }

    if (laag.endsWith('.html') || laag.endsWith('.htm')) {
      aantalHtmlPaginas += 1;
      if (!/<meta\s+name="viewport"\s+content="width=device-width,\s*initial-scale=1"/i.test(tekst)) {
        alleHtmlHebbenViewport = false;
        fouten.push(`VIEWPORT_META_ONTBREEKT:${naam}`);
      }
      const scriptBlockRe = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
      let bm: RegExpExecArray | null;
      let restZonderSluit = tekst;
      while ((bm = scriptBlockRe.exec(tekst)) !== null) {
        const attrs = bm[1] || '';
        const body = (bm[2] || '').trim();
        const isJsonLd = /type\s*=\s*["']application\/ld\+json["']/i.test(attrs);
        const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
        const isSchoonSiteJs = Boolean(
          srcMatch
          && /^(?:(?:\.\.\/)*|\/(?:[a-zA-Z0-9_-]+\/)*)assets\/site\.js(?:[?#][^"']*)?$/i.test(srcMatch[1])
          && !/\btype\s*=\s*["']?module["']?/i.test(attrs)
          && body === '',
        );
        if (!isJsonLd && !isSchoonSiteJs) {
          fouten.push(`UITVOERBAAR_SCRIPT_IN_HTML:${naam}`);
        }
        restZonderSluit = restZonderSluit.split(bm[0]).join('');
      }
      const openScriptRe = /<script\b([^>]*)>/gi;
      let om: RegExpExecArray | null;
      while ((om = openScriptRe.exec(restZonderSluit)) !== null) {
        const attrs = om[1] || '';
        if (!/type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) {
          fouten.push(`UITVOERBAAR_SCRIPT_IN_HTML:${naam}`);
        }
      }
    }

    if (laag.endsWith('.css')) {
      heeftCss = true;
      if (/@media\s*\(/i.test(tekst)) {
        heeftResponsieveRegels = true;
      }
    }
  }

  if (aantalHtmlPaginas === 0) {
    alleHtmlHebbenViewport = false;
    fouten.push('GEEN_HTML_PAGINAS');
  }
  if (!heeftCss) {
    fouten.push('GEEN_CSS_BESTAND');
  }
  if (!heeftResponsieveRegels) {
    fouten.push('GEEN_RESPONSIEVE_MEDIA_REGELS');
  }

  return {
    ok: fouten.length === 0,
    fouten,
    gecontroleerdeBestanden: namen.length,
    aantalHtmlPaginas,
    heeftViewportMeta: alleHtmlHebbenViewport,
    heeftCss,
    heeftResponsieveRegels,
    gevondenEditorReferenties,
  };
}

export const importeerSiteBouwerBundelZip = pakSiteBouwerBundelUit;

export { compileerSiteNaarStatisch };
