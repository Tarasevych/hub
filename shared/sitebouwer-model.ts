// SITEBOUWER-001 + SITEBOUWER-009 — канонічна документна модель візуального конструктора сайтів і сторінок.
// Pure module (geen Node-modules, geen DOM, geen vlaggen-import): використовується в браузері, на сервері та в тестах.
import {
  BLOKKEN_SCHEMA, MAAT_AUTO, STANDAARD_INDELING,
  type Blok, type BlokInhoud, type Kleur, type Knoop, type Onderdeel,
} from './werkblad-blokken';
import type { CmsRepeaterBinding } from './sitebouwer-cms';
import type { AnimatieInstelling, SectieVerdeler, SiteLightbox } from './sitebouwer-animaties';
import type { SeoUitgebreid } from './sitebouwer-seo';
import type { MeertaligConfig } from './sitebouwer-meertalig';
import type { MerkOntwerpSysteem, TypoTokenId, KnopVariant } from './sitebouwer-merk';

export const SITEBOUWER_VLAG = 'sitebouwer-v1';
export const SITEBOUWER_SCHEMA = 1;
export const SITEBOUWER_SCHEMA_V2 = 2;

export const SITEBOUWER_LIMIETEN = {
  maxDiepte: 6,
  maxKnopenPerPagina: 500,
  maxSectiesPerPagina: 40,
  maxPaginasPerSite: 30,
  maxBoomBytes: 524_288,
  maxWidgetBytes: 65_536,
  maxTekstLengte: 12_000,
} as const;

export const BREAKPOINT_BREEDTE_PX = {
  computer: 1280,
  tablet: 768,
  telefoon: 390,
} as const;

export type BouwerTaal = 'uk' | 'nl';
export type BouwerApparaat = 'computer' | 'tablet' | 'telefoon';
export type SiteStatus = 'concept' | 'gepubliceerd' | 'gearchiveerd';
export type SectieIndeling = 'kolom' | 'rij' | 'raster' | 'vrij';

export interface LayoutBreakpointDelta {
  gridKolomStart?: number;
  gridKolomSpan?: number;
  gridRijStart?: number;
  gridRijSpan?: number;
  breedte?: string;
  hoogte?: string;
  minBreedte?: string;
  maxBreedte?: string;
  minHoogte?: string;
  maxHoogte?: string;
  padding?: [number, number, number, number];
  margin?: [number, number, number, number];
  gapPx?: number;
  order?: number;
  rotatieGraden?: number;
  zIndex?: number;
  opacity?: number;
  verborgen?: boolean;
  vastgepind?: boolean;
  vrijX?: number;
  vrijY?: number;
  vrijBreedte?: number;
  vrijHoogte?: number;
}

export interface PaginasGidsLijn {
  id: string;
  as: 'x' | 'y';
  posPx: number;
  gelocked?: boolean;
}

export type OverlayRasterModus = 'geen' | 'kolommen' | 'blokken' | 'stippen';
export type OverlayRasterZichtbaarheid = 'altijd' | 'tijdens_slepen';

export interface OverlayRoosterInstelling {
  modus: OverlayRasterModus;
  zichtbaarheid: OverlayRasterZichtbaarheid;
}

export interface BouwerSelectieStaat {
  sectieId: string | null;
  elementIds: string[];
  primairElementId: string | null;
}

export type UitlijnAs =
  | 'links'
  | 'middenX'
  | 'rechts'
  | 'boven'
  | 'middenY'
  | 'onder'
  | 'verdeelX'
  | 'verdeelY';

export interface SiteThemaTokens {
  merkId: string;
  naam: string;
  primair: string;
  secundair: string;
  achtergrond: string;
  oppervlak: string;
  tekst: string;
  gedempt: string;
  rand: string;
  kopLettertype: string;
  tekstLettertype: string;
  straalPx: number;
  schaduw: 'geen' | 'zacht' | 'sterk';
}

export interface ElementActie {
  soort: 'geen' | 'pagina' | 'anker' | 'url' | 'formulier';
  doel: string;
  nieuwTabblad?: boolean;
}

export type ElementStijlBasis = {
  breedte?: string;
  hoogte?: string;
  minBreedte?: string;
  maxBreedte?: string;
  minHoogte?: number;
  maxHoogte?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotatie?: number;
  rotatieGraden?: number;
  z?: number;
  zIndex?: number;
  order?: number;
  gridKolomStart?: number;
  gridKolomSpan?: number;
  gridRijStart?: number;
  gridRijSpan?: number;
  paddingPx?: number;
  padding?: [number, number, number, number];
  marginOnderPx?: number;
  margin?: [number, number, number, number];
  gapPx?: number;
  indeling?: SectieIndeling;
  kolommen?: number;
  uitlijning?: 'links' | 'midden' | 'rechts' | 'verdeeld';
  achtergrond?: string;
  verloop?: string;
  tekstKleur?: string;
  randKleur?: string;
  randDiktePx?: number;
  straalPx?: number;
  schaduw?: 'geen' | 'zacht' | 'sterk';
  doorzichtigheid?: number;
  opacity?: number;
  groottePx?: number;
  lettertype?: string;
  gewicht?: 400 | 500 | 600 | 700 | 800;
  regelhoogte?: number;
  letterSpatieringPx?: number;
  tekstTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  tekstUitlijning?: 'left' | 'center' | 'right';
  tekstSchaduw?: string;
  tekstRandPx?: number;
  tekstRandKleur?: string;
  richting?: 'ltr' | 'rtl';
  overflowWrap?: 'break-word' | 'anywhere' | 'normal';
  vastgepind?: boolean;
  stickyTopPx?: number;
  afbeeldingPassen?: 'fill' | 'fit' | 'proportional';
  focalPoint?: { x: number; y: number };
  cropBox?: { x: number; y: number; w: number; h: number };
  maskerId?: string;
  typoToken?: TypoTokenId;
  lokaleTypoOverschrijving?: boolean;
  knopVariant?: KnopVariant;
  hoverAchtergrond?: string;
  hoverTekstKleur?: string;
  hoverSchaal?: number;
};

export interface ElementStijl extends ElementStijlBasis {
  verborgenOp?: BouwerApparaat[];
  perApparaat?: Partial<Record<'tablet' | 'telefoon', Partial<ElementStijlBasis>>>;
}

export type SiteElementSoort =
  | 'kop'
  | 'tekst'
  | 'knop'
  | 'afbeelding'
  | 'vorm'
  | 'container'
  | 'kaart'
  | 'menu'
  | 'galerij'
  | 'formulier'
  | 'repeater'
  | 'widget-zandbak';

export interface FormulierVeld {
  id: string;
  label: string;
  type: 'text' | 'email' | 'tel' | 'textarea';
  verplicht?: boolean;
}

export interface GalerijItem {
  id: string;
  titel: string;
  tekst?: string;
  src?: string;
  prijs?: string;
}

export interface ZandbakBron {
  html: string;
  css: string;
  js: string;
  hoogtePx?: number;
}

export interface SiteElement {
  id: string;
  soort: SiteElementSoort;
  naam?: string;
  variantSoort?: string;
  tagNaam?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span' | 'blockquote';
  niveau?: 1 | 2 | 3 | 4 | 5 | 6;
  tekst?: string;
  rijkeTekstHtml?: string;
  subtekst?: string;
  src?: string;
  alt?: string;
  vorm?: 'rechthoek' | 'pil' | 'cirkel' | 'lijn';
  svgBron?: string;
  lottieJson?: string;
  actie?: ElementActie;
  velden?: FormulierVeld[];
  items?: GalerijItem[];
  zandbak?: ZandbakBron;
  cmsBinding?: CmsRepeaterBinding;
  formulierId?: string;
  aanbodSlug?: string;
  animatie?: AnimatieInstelling;
  stijl: ElementStijl;
  layoutByBreakpoint?: Partial<Record<'tablet' | 'telefoon', LayoutBreakpointDelta>>;
  vastgepind?: boolean;
  stickyTopPx?: number;
  vergrendeld?: boolean;
  meta?: Record<string, unknown>;
  kinderen?: SiteElement[];
}

export interface SectieApparaatOverride {
  kolommen?: number;
  paddingY?: number;
  paddingX?: number;
  gapPx?: number;
  minHoogtePx?: number;
}

export interface SiteSectie {
  id: string;
  naam: string;
  semantiek: 'header' | 'main' | 'section' | 'footer' | 'nav' | 'aside';
  isMaster?: boolean;
  indeling: SectieIndeling;
  kolommen?: number;
  maxBreedtePx: number;
  minHoogtePx: number;
  paddingY: number;
  paddingX: number;
  gapPx: number;
  achtergrond: string;
  verloop?: string;
  tekstKleur?: string;
  achtergrondVideo?: { src: string; poster?: string; gedempt?: boolean; lus?: boolean };
  animatie?: AnimatieInstelling;
  verdelerBoven?: SectieVerdeler;
  verdelerOnder?: boolean | SectieVerdeler;
  kinderen: SiteElement[];
  verborgenOp?: BouwerApparaat[];
  vastgepind?: boolean;
  stickyTopPx?: number;
  perApparaat?: Partial<Record<'tablet' | 'telefoon', SectieApparaatOverride>>;
  layoutByBreakpoint?: Partial<Record<'tablet' | 'telefoon', LayoutBreakpointDelta>>;
}

export interface SitePagina {
  id: string;
  pad: string;
  titel: string;
  volgorde: number;
  isHome: boolean;
  is404?: boolean;
  seo: { titel: string; beschrijving: string; noIndex?: boolean };
  seoUitgebreid?: SeoUitgebreid;
  lightboxen?: SiteLightbox[];
  toegang?: { modus: 'iedereen' | 'ingelogd' | 'wachtwoord'; label?: string };
  gidsLijnen?: PaginasGidsLijn[];
  overlayRooster?: OverlayRoosterInstelling;
  secties: SiteSectie[];
  versie: number;
}

export interface SiteMeta {
  id: string;
  slug: string;
  titel: string;
  beschrijving: string;
  taal: BouwerTaal;
  status: SiteStatus;
  thema: SiteThemaTokens;
  merkSysteem?: MerkOntwerpSysteem;
  versie: number;
}

export interface SiteDocument {
  schema: 1 | 2;
  site: SiteMeta;
  paginas: SitePagina[];
  talen?: MeertaligConfig;
}

export interface SiteRevisieInfo {
  id: string;
  siteId: string;
  bron: 'handmatig' | 'ai' | 'publicatie';
  omschrijving: string;
  aangemaaktOp: string;
}

const SLUG_RE = /^[a-z0-9]([a-z0-9-]{1,46}[a-z0-9])?$/;
const PAD_RE = /^\/([a-z0-9-]{1,48}(\/[a-z0-9-]{1,48})*)?$/;
const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const GELDIGE_INDELINGEN: readonly SectieIndeling[] = ['kolom', 'rij', 'raster', 'vrij'];

/** Безпечна генерація короткого стабільного ідентифікатора без серверного crypto. */
export function maakId(prefix = 'sb'): string {
  const schoonPrefix = prefix.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 10) || 'sb';
  const rand = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
    ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 8)
    : Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  const tijd = Date.now().toString(36).slice(-4);
  return `${schoonPrefix}-${tijd}${rand}`.slice(0, 36);
}

/** Очищує посилання від небезпечних схем (`javascript:`, `vbscript:`, `data:`). */
export function veiligeHref(raw: unknown): string {
  const s = String(raw ?? '').replace(CONTROL_CHARS, '').trim();
  if (!s) return '#';
  if (s.startsWith('#') || (s.startsWith('/') && !s.startsWith('//'))) return s.slice(0, 500);
  if (/^https?:\/\//i.test(s) || /^mailto:/i.test(s) || /^tel:/i.test(s)) return s.slice(0, 1000);
  return '#';
}

/** Дозволяє лише безпечні джерела зображень (`https://`, `/...`, або растровий data:image до 2,9 МБ). */
export function veiligeAfbeeldingSrc(raw: unknown): string {
  const s = String(raw ?? '').replace(CONTROL_CHARS, '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s.slice(0, 1000);
  if (/^https:\/\//i.test(s)) return s.slice(0, 1000);
  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(s) && s.length <= 2_900_000) return s;
  return '';
}

export function isVeiligeKleur(v: unknown, staLeegToe = false): boolean {
  if (v === undefined || v === '') return staLeegToe;
  if (typeof v !== 'string') return false;
  const s = v.trim();
  if (s === 'transparent' || s === 'inherit') return true;
  if (HEX_RE.test(s)) return true;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(s)) return true;
  return false;
}

export function normaliseerSlug(invoer: string): string {
  const s = invoer
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (s.length >= 3 && SLUG_RE.test(s)) return s;
  return `site-${Date.now().toString(36).slice(-5)}`;
}

/**
 * Desktop-first наслідування стилів: `computer` -> `tablet` -> `telefoon`.
 */
export function stijlVoorApparaat(stijl: ElementStijl, apparaat: BouwerApparaat): ElementStijlBasis {
  const { verborgenOp: _v, perApparaat, ...basis } = stijl;
  if (apparaat === 'computer' || !perApparaat) return basis;
  const tab = perApparaat.tablet;
  if (apparaat === 'tablet') return tab ? { ...basis, ...tab } : basis;
  const mob = perApparaat.telefoon;
  return { ...basis, ...(tab ?? {}), ...(mob ?? {}) };
}

/**
 * Desktop-first наслідування layoutByBreakpoint: `computer` -> `tablet` -> `telefoon`.
 */
export function layoutVoorApparaat(el: SiteElement, apparaat: BouwerApparaat): LayoutBreakpointDelta {
  const s = el.stijl;
  const basis: LayoutBreakpointDelta = {
    gridKolomStart: s.gridKolomStart,
    gridKolomSpan: s.gridKolomSpan,
    gridRijStart: s.gridRijStart,
    gridRijSpan: s.gridRijSpan,
    breedte: s.breedte,
    hoogte: s.hoogte,
    minBreedte: s.minBreedte,
    maxBreedte: s.maxBreedte,
    minHoogte: s.minHoogte !== undefined ? `${s.minHoogte}px` : undefined,
    maxHoogte: s.maxHoogte,
    padding: s.padding,
    margin: s.margin,
    gapPx: s.gapPx,
    order: s.order,
    rotatieGraden: s.rotatieGraden ?? s.rotatie,
    zIndex: s.zIndex ?? s.z,
    opacity: s.opacity ?? s.doorzichtigheid,
    verborgen: s.verborgenOp?.includes(apparaat),
    vastgepind: el.vastgepind ?? s.vastgepind,
    vrijX: s.x,
    vrijY: s.y,
    vrijBreedte: s.w,
    vrijHoogte: s.h ?? s.minHoogte,
  };
  if (apparaat === 'computer') return basis;

  const mergeDelta = (acc: LayoutBreakpointDelta, d?: LayoutBreakpointDelta, appOv?: Partial<ElementStijlBasis>): LayoutBreakpointDelta => {
    const uit: LayoutBreakpointDelta = { ...acc };
    if (appOv) {
      if (appOv.gridKolomStart !== undefined) uit.gridKolomStart = appOv.gridKolomStart;
      if (appOv.gridKolomSpan !== undefined) uit.gridKolomSpan = appOv.gridKolomSpan;
      if (appOv.gridRijStart !== undefined) uit.gridRijStart = appOv.gridRijStart;
      if (appOv.gridRijSpan !== undefined) uit.gridRijSpan = appOv.gridRijSpan;
      if (appOv.breedte !== undefined) uit.breedte = appOv.breedte;
      if (appOv.hoogte !== undefined) uit.hoogte = appOv.hoogte;
      if (appOv.minBreedte !== undefined) uit.minBreedte = appOv.minBreedte;
      if (appOv.maxBreedte !== undefined) uit.maxBreedte = appOv.maxBreedte;
      if (appOv.minHoogte !== undefined) uit.minHoogte = `${appOv.minHoogte}px`;
      if (appOv.maxHoogte !== undefined) uit.maxHoogte = appOv.maxHoogte;
      if (appOv.padding !== undefined) uit.padding = appOv.padding;
      if (appOv.margin !== undefined) uit.margin = appOv.margin;
      if (appOv.gapPx !== undefined) uit.gapPx = appOv.gapPx;
      if (appOv.order !== undefined) uit.order = appOv.order;
      if (appOv.rotatieGraden !== undefined || appOv.rotatie !== undefined) uit.rotatieGraden = appOv.rotatieGraden ?? appOv.rotatie;
      if (appOv.zIndex !== undefined || appOv.z !== undefined) uit.zIndex = appOv.zIndex ?? appOv.z;
      if (appOv.opacity !== undefined || appOv.doorzichtigheid !== undefined) uit.opacity = appOv.opacity ?? appOv.doorzichtigheid;
      if (appOv.vastgepind !== undefined) uit.vastgepind = appOv.vastgepind;
      if (appOv.x !== undefined) uit.vrijX = appOv.x;
      if (appOv.y !== undefined) uit.vrijY = appOv.y;
      if (appOv.w !== undefined) uit.vrijBreedte = appOv.w;
      if (appOv.h !== undefined) uit.vrijHoogte = appOv.h;
    }
    if (d) {
      for (const k of Object.keys(d) as (keyof LayoutBreakpointDelta)[]) {
        if (d[k] !== undefined) {
          (uit as Record<string, unknown>)[k] = d[k];
        }
      }
    }
    return uit;
  };

  const naTablet = mergeDelta(basis, el.layoutByBreakpoint?.tablet, s.perApparaat?.tablet);
  if (apparaat === 'tablet') return naTablet;
  return mergeDelta(naTablet, el.layoutByBreakpoint?.telefoon, s.perApparaat?.telefoon);
}

export function sectieVoorApparaat(sectie: SiteSectie, apparaat: BouwerApparaat): SiteSectie {
  if (apparaat === 'computer') return sectie;
  const tab = sectie.perApparaat?.tablet;
  const tabLayout = sectie.layoutByBreakpoint?.tablet;
  const mob = apparaat === 'telefoon' ? sectie.perApparaat?.telefoon : undefined;
  const mobLayout = apparaat === 'telefoon' ? sectie.layoutByBreakpoint?.telefoon : undefined;
  return {
    ...sectie,
    ...(tab ?? {}),
    ...(tabLayout?.gapPx !== undefined ? { gapPx: tabLayout.gapPx } : {}),
    ...(mob ?? {}),
    ...(mobLayout?.gapPx !== undefined ? { gapPx: mobLayout.gapPx } : {}),
  };
}

/** Гарантія нульового горизонтального переповнення для довгих слів і контейнерів. */
export function maakVeiligeTekstLayoutStijl(): Record<string, string | number> {
  return {
    overflowWrap: 'break-word',
    wordBreak: 'normal',
    minWidth: 0,
    maxWidth: '100%',
  };
}

export function telKnopenInSecties(secties: readonly SiteSectie[]): number {
  let totaal = 0;
  const telElementen = (lijst: readonly SiteElement[], diepte: number) => {
    if (diepte > SITEBOUWER_LIMIETEN.maxDiepte + 2) return;
    for (const el of lijst) {
      totaal += 1;
      if (el.kinderen?.length) telElementen(el.kinderen, diepte + 1);
    }
  };
  for (const s of secties) {
    totaal += 1;
    telElementen(s.kinderen, 1);
  }
  return totaal;
}

export function valideerPagina(pagina: SitePagina): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!pagina || typeof pagina !== 'object') return { ok: false, fouten: ['PAGINA_ONGELDIG'] };
  if (!pagina.id || typeof pagina.id !== 'string') fouten.push('PAGINA_ID_ONTBREEKT');
  if (!PAD_RE.test(String(pagina.pad || ''))) fouten.push(`PAGINA_PAD_ONGELDIG:${String(pagina.pad || '')}`);
  if (!Array.isArray(pagina.secties)) {
    fouten.push('PAGINA_SECTIES_GEEN_LIJST');
    return { ok: false, fouten };
  }
  if (pagina.secties.length > SITEBOUWER_LIMIETEN.maxSectiesPerPagina) {
    fouten.push(`TE_VEEL_SECTIES:${pagina.secties.length}`);
  }

  let totaal = 0;
  const gezieneIds = new Set<string>();
  const controleerElementen = (lijst: readonly SiteElement[], diepte: number) => {
    if (diepte > SITEBOUWER_LIMIETEN.maxDiepte) {
      fouten.push(`DIEPTE_OVERSCHREDEN:${diepte}`);
      return;
    }
    for (const el of lijst) {
      totaal += 1;
      if (totaal > SITEBOUWER_LIMIETEN.maxKnopenPerPagina) {
        fouten.push(`TE_VEEL_KNOPEN:${totaal}`);
        return;
      }
      if (!el.id || typeof el.id !== 'string') fouten.push('ELEMENT_ID_ONTBREEKT');
      else if (gezieneIds.has(el.id)) fouten.push(`DUBBEL_ID:${el.id}`);
      else gezieneIds.add(el.id);

      if (el.tekst && el.tekst.length > SITEBOUWER_LIMIETEN.maxTekstLengte) {
        fouten.push(`TEKST_TE_LANG:${el.id}`);
      }
      if (el.actie?.soort === 'url' && el.actie.doel && veiligeHref(el.actie.doel) !== el.actie.doel.trim()) {
        fouten.push(`ONVEILIGE_URL:${el.id}`);
      }
      if (el.soort === 'afbeelding' && el.src && veiligeAfbeeldingSrc(el.src) === '') {
        fouten.push(`ONVEILIGE_AFBEELDING:${el.id}`);
      }
      if (el.soort === 'widget-zandbak' && el.zandbak) {
        const bytes = (el.zandbak.html?.length || 0) + (el.zandbak.css?.length || 0) + (el.zandbak.js?.length || 0);
        if (bytes > SITEBOUWER_LIMIETEN.maxWidgetBytes) {
          fouten.push(`ZANDBAK_TE_GROOT:${el.id}`);
        }
      }
      if (el.kinderen?.length) controleerElementen(el.kinderen, diepte + 1);
    }
  };

  for (const s of pagina.secties) {
    totaal += 1;
    if (!s.id || typeof s.id !== 'string') fouten.push('SECTIE_ID_ONTBREEKT');
    else if (gezieneIds.has(s.id)) fouten.push(`DUBBEL_ID:${s.id}`);
    else gezieneIds.add(s.id);
    if (!Array.isArray(s.kinderen)) { fouten.push(`SECTIE_KINDEREN_ONGELDIG:${s.id}`); continue; }
    controleerElementen(s.kinderen, 1);
  }

  try {
    const grootte = new TextEncoder().encode(JSON.stringify(pagina.secties)).length;
    if (grootte > SITEBOUWER_LIMIETEN.maxBoomBytes) fouten.push(`PAGINA_TE_GROOT:${grootte}`);
  } catch {
    fouten.push('PAGINA_NIET_SERIALISEERBAAR');
  }

  return { ok: fouten.length === 0, fouten };
}

export function valideerSiteDocument(doc: SiteDocument): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!doc || (doc.schema !== SITEBOUWER_SCHEMA && doc.schema !== SITEBOUWER_SCHEMA_V2)) fouten.push('SCHEMA_ONGELDIG');
  if (!doc?.site || !SLUG_RE.test(String(doc.site.slug || ''))) fouten.push('SITE_SLUG_ONGELDIG');
  if (!doc?.site?.titel || doc.site.titel.trim().length < 1) fouten.push('SITE_TITEL_ONTBREEKT');
  if (!Array.isArray(doc?.paginas) || doc.paginas.length === 0) {
    fouten.push('GEEN_PAGINAS');
    return { ok: false, fouten };
  }
  if (doc.paginas.length > SITEBOUWER_LIMIETEN.maxPaginasPerSite) {
    fouten.push(`TE_VEEL_PAGINAS:${doc.paginas.length}`);
  }
  const paden = new Set<string>();
  let homes = 0;
  for (const p of doc.paginas) {
    if (p.isHome) homes += 1;
    if (paden.has(p.pad)) fouten.push(`DUBBEL_PAGINA_PAD:${p.pad}`);
    paden.add(p.pad);
    const pr = valideerPagina(p);
    if (!pr.ok) fouten.push(...pr.fouten.map((f) => `${p.pad}:${f}`));
  }
  if (homes === 0) fouten.push('GEEN_STARTPAGINA');
  return { ok: fouten.length === 0, fouten };
}

const ONVEILIGE_OBJECT_SLEUTELS = new Set(['__proto__', 'constructor', 'prototype']);

function kopieerVeiligObject(raw: unknown, diepte = 0): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const uit: Record<string, unknown> = {};
  for (const [sleutel, waarde] of Object.entries(raw as Record<string, unknown>)) {
    if (ONVEILIGE_OBJECT_SLEUTELS.has(sleutel)) continue;
    if (diepte < 6 && waarde && typeof waarde === 'object') {
      if (Array.isArray(waarde)) {
        uit[sleutel] = waarde.map((item) => (
          item && typeof item === 'object' && !Array.isArray(item)
            ? kopieerVeiligObject(item, diepte + 1)
            : item
        ));
      } else {
        uit[sleutel] = kopieerVeiligObject(waarde, diepte + 1);
      }
    } else {
      uit[sleutel] = waarde;
    }
  }
  return uit;
}

function normaliseerElementV2(raw: unknown): SiteElement {
  const r = kopieerVeiligObject(raw) as Partial<SiteElement>;
  const soort: SiteElementSoort = r.soort || 'tekst';
  const stijlRaw = kopieerVeiligObject(r.stijl) as ElementStijl;
  const actie = r.actie && typeof r.actie === 'object'
    ? {
      soort: r.actie.soort ?? 'geen',
      doel: r.actie.soort === 'url' ? veiligeHref(r.actie.doel) : String(r.actie.doel ?? ''),
      ...(r.actie.nieuwTabblad !== undefined ? { nieuwTabblad: Boolean(r.actie.nieuwTabblad) } : {}),
    }
    : undefined;
  const src = r.src !== undefined ? (soort === 'afbeelding' ? veiligeAfbeeldingSrc(r.src) : String(r.src)) : undefined;
  return {
    ...r,
    id: typeof r.id === 'string' && r.id ? r.id : maakId('el'),
    soort,
    ...(actie ? { actie } : {}),
    ...(src !== undefined ? { src } : {}),
    stijl: { ...stijlRaw },
    ...(Array.isArray(r.kinderen) ? { kinderen: r.kinderen.map(normaliseerElementV2) } : {}),
  };
}

function normaliseerSectieV2(raw: unknown, idx: number): SiteSectie {
  const s = kopieerVeiligObject(raw) as Partial<SiteSectie>;
  const indeling: SectieIndeling = s.indeling && GELDIGE_INDELINGEN.includes(s.indeling) ? s.indeling : 'kolom';
  return {
    id: typeof s.id === 'string' && s.id ? s.id : maakId('sec'),
    naam: typeof s.naam === 'string' && s.naam ? s.naam : `Sectie ${idx + 1}`,
    semantiek: s.semantiek || 'section',
    ...(s.isMaster !== undefined ? { isMaster: Boolean(s.isMaster) } : {}),
    indeling,
    ...(s.kolommen !== undefined ? { kolommen: Math.max(1, Math.min(12, Number(s.kolommen) || 3)) } : {}),
    maxBreedtePx: Number(s.maxBreedtePx) > 0 ? Number(s.maxBreedtePx) : 1160,
    minHoogtePx: Number(s.minHoogtePx) >= 0 ? Number(s.minHoogtePx) : 160,
    paddingY: Number(s.paddingY) >= 0 ? Number(s.paddingY) : 40,
    paddingX: Number(s.paddingX) >= 0 ? Number(s.paddingX) : 24,
    gapPx: Number(s.gapPx) >= 0 ? Number(s.gapPx) : 16,
    achtergrond: isVeiligeKleur(s.achtergrond) ? String(s.achtergrond) : '#ffffff',
    ...(s.verloop ? { verloop: s.verloop } : {}),
    ...(s.tekstKleur && isVeiligeKleur(s.tekstKleur) ? { tekstKleur: s.tekstKleur } : {}),
    ...(s.achtergrondVideo ? { achtergrondVideo: s.achtergrondVideo } : {}),
    ...(s.animatie ? { animatie: s.animatie } : {}),
    ...(s.verdelerBoven ? { verdelerBoven: s.verdelerBoven } : {}),
    ...(s.verdelerOnder !== undefined ? { verdelerOnder: s.verdelerOnder } : {}),
    ...(s.verborgenOp ? { verborgenOp: s.verborgenOp } : {}),
    ...(s.vastgepind !== undefined ? { vastgepind: Boolean(s.vastgepind) } : {}),
    ...(s.stickyTopPx !== undefined ? { stickyTopPx: Number(s.stickyTopPx) } : {}),
    ...(s.perApparaat ? { perApparaat: s.perApparaat } : {}),
    ...(s.layoutByBreakpoint ? { layoutByBreakpoint: s.layoutByBreakpoint } : {}),
    kinderen: Array.isArray(s.kinderen) ? s.kinderen.map(normaliseerElementV2) : [],
  };
}

/** Приймає документи схем 1 та 2 і повертає нормалізований документ vNext (schema 2). */
export function normaliseerSiteDocumentV2(raw: unknown): SiteDocument {
  const r = kopieerVeiligObject(raw) as Partial<SiteDocument>;
  const siteRaw = kopieerVeiligObject(r.site) as Partial<SiteMeta>;
  const themaRaw = kopieerVeiligObject(siteRaw.thema) as Partial<SiteThemaTokens>;

  const thema: SiteThemaTokens = {
    merkId: themaRaw.merkId || 'harmony-warm',
    naam: themaRaw.naam || 'Гармонія Світла · Harmonie Licht',
    primair: isVeiligeKleur(themaRaw.primair) ? String(themaRaw.primair) : '#0f766e',
    secundair: isVeiligeKleur(themaRaw.secundair) ? String(themaRaw.secundair) : '#115e59',
    achtergrond: isVeiligeKleur(themaRaw.achtergrond) ? String(themaRaw.achtergrond) : '#ffffff',
    oppervlak: isVeiligeKleur(themaRaw.oppervlak) ? String(themaRaw.oppervlak) : '#f4f7f6',
    tekst: isVeiligeKleur(themaRaw.tekst) ? String(themaRaw.tekst) : '#0f172a',
    gedempt: isVeiligeKleur(themaRaw.gedempt) ? String(themaRaw.gedempt) : '#475569',
    rand: isVeiligeKleur(themaRaw.rand) ? String(themaRaw.rand) : '#cbd5e1',
    kopLettertype: themaRaw.kopLettertype || 'Georgia, serif',
    tekstLettertype: themaRaw.tekstLettertype || 'system-ui, sans-serif',
    straalPx: typeof themaRaw.straalPx === 'number' ? themaRaw.straalPx : 14,
    schaduw: themaRaw.schaduw || 'zacht',
  };

  const ruwePaginas = Array.isArray(r.paginas) && r.paginas.length > 0
    ? r.paginas
    : [{
      id: maakId('pag'),
      pad: '/',
      titel: 'Start',
      volgorde: 0,
      isHome: true,
      seo: { titel: siteRaw.titel || 'Site', beschrijving: siteRaw.beschrijving || '' },
      secties: [normaliseerSectieV2({}, 0)],
      versie: 1,
    }];

  const gezienePaden = new Set<string>();
  const paginas: SitePagina[] = ruwePaginas.map((pRaw, idx) => {
    const p = kopieerVeiligObject(pRaw) as Partial<SitePagina>;
    let pad = PAD_RE.test(String(p.pad || '')) ? String(p.pad) : (idx === 0 ? '/' : `/pagina-${idx + 1}`);
    if (gezienePaden.has(pad)) pad = `/pagina-${idx + 1}-${maakId('p').slice(-4)}`;
    gezienePaden.add(pad);
    const secties = Array.isArray(p.secties) ? p.secties.map(normaliseerSectieV2) : [];
    const rooster = p.overlayRooster && typeof p.overlayRooster === 'object'
      ? {
        modus: (['geen', 'kolommen', 'blokken', 'stippen'] as const).includes(p.overlayRooster.modus)
          ? p.overlayRooster.modus
          : 'geen',
        zichtbaarheid: (['altijd', 'tijdens_slepen'] as const).includes(p.overlayRooster.zichtbaarheid)
          ? p.overlayRooster.zichtbaarheid
          : 'tijdens_slepen',
      }
      : undefined;
    const gidsLijnen = Array.isArray(p.gidsLijnen)
      ? p.gidsLijnen
        .filter((g) => g && (g.as === 'x' || g.as === 'y') && Number.isFinite(Number(g.posPx)))
        .map((g) => ({
          id: typeof g.id === 'string' && g.id ? g.id : maakId('gids'),
          as: g.as,
          posPx: Math.max(0, Math.round(Number(g.posPx))),
          ...(g.gelocked ? { gelocked: true } : {}),
        }))
      : undefined;

    return {
      id: typeof p.id === 'string' && p.id ? p.id : maakId('pag'),
      pad,
      titel: typeof p.titel === 'string' && p.titel.trim() ? p.titel : `Pagina ${idx + 1}`,
      volgorde: typeof p.volgorde === 'number' ? p.volgorde : idx,
      isHome: Boolean(p.isHome),
      ...(p.is404 ? { is404: true } : {}),
      seo: {
        titel: p.seo?.titel || p.titel || 'Pagina',
        beschrijving: p.seo?.beschrijving || '',
        ...(p.seo?.noIndex ? { noIndex: true } : {}),
      },
      ...(p.seoUitgebreid ? { seoUitgebreid: p.seoUitgebreid } : {}),
      ...(p.lightboxen ? { lightboxen: p.lightboxen } : {}),
      ...(p.toegang ? { toegang: p.toegang } : {}),
      ...(gidsLijnen ? { gidsLijnen } : {}),
      ...(rooster ? { overlayRooster: rooster } : {}),
      secties,
      versie: typeof p.versie === 'number' && p.versie >= 1 ? p.versie : 1,
    };
  });

  if (!paginas.some((p) => p.isHome)) {
    paginas[0] = { ...paginas[0], isHome: true };
  }

  return {
    schema: SITEBOUWER_SCHEMA_V2,
    site: {
      id: typeof siteRaw.id === 'string' && siteRaw.id ? siteRaw.id : maakId('site'),
      slug: normaliseerSlug(String(siteRaw.slug || siteRaw.titel || 'mijn-site')),
      titel: typeof siteRaw.titel === 'string' && siteRaw.titel.trim() ? siteRaw.titel : 'Mijn Site',
      beschrijving: typeof siteRaw.beschrijving === 'string' ? siteRaw.beschrijving : '',
      taal: siteRaw.taal === 'nl' ? 'nl' : 'uk',
      status: siteRaw.status === 'gepubliceerd' || siteRaw.status === 'gearchiveerd' ? siteRaw.status : 'concept',
      thema,
      ...(siteRaw.merkSysteem ? { merkSysteem: siteRaw.merkSysteem } : {}),
      versie: typeof siteRaw.versie === 'number' && siteRaw.versie >= 1 ? siteRaw.versie : 1,
    },
    paginas,
    ...(r.talen ? { talen: r.talen } : {}),
  };
}

export function zoekElement(secties: readonly SiteSectie[], elementId: string): { sectie: SiteSectie; element: SiteElement } | null {
  const zoek = (lijst: readonly SiteElement[]): SiteElement | null => {
    for (const el of lijst) {
      if (el.id === elementId) return el;
      if (el.kinderen?.length) {
        const gevonden = zoek(el.kinderen);
        if (gevonden) return gevonden;
      }
    }
    return null;
  };
  for (const s of secties) {
    const el = zoek(s.kinderen);
    if (el) return { sectie: s, element: el };
  }
  return null;
}

export function zoekElementMetPad(
  secties: readonly SiteSectie[],
  elementId: string,
): { sectie: SiteSectie; keten: SiteElement[]; element: SiteElement } | null {
  const zoek = (lijst: readonly SiteElement[], pad: SiteElement[]): { keten: SiteElement[]; element: SiteElement } | null => {
    for (const el of lijst) {
      if (el.id === elementId) return { keten: [...pad, el], element: el };
      if (el.kinderen?.length) {
        const gevonden = zoek(el.kinderen, [...pad, el]);
        if (gevonden) return gevonden;
      }
    }
    return null;
  };
  for (const s of secties) {
    const res = zoek(s.kinderen, []);
    if (res) return { sectie: s, keten: res.keten, element: res.element };
  }
  return null;
}

export function wijzigElement(
  secties: readonly SiteSectie[],
  elementId: string,
  updater: (el: SiteElement) => SiteElement,
): SiteSectie[] {
  const pasToe = (lijst: readonly SiteElement[]): SiteElement[] =>
    lijst.map((el) => {
      if (el.id === elementId) return updater(el);
      if (el.kinderen?.length) return { ...el, kinderen: pasToe(el.kinderen) };
      return el;
    });
  return secties.map((s) => ({ ...s, kinderen: pasToe(s.kinderen) }));
}

export function verwijderElement(secties: readonly SiteSectie[], elementId: string): SiteSectie[] {
  const filterLijst = (lijst: readonly SiteElement[]): SiteElement[] =>
    lijst
      .filter((el) => el.id !== elementId)
      .map((el) => (el.kinderen?.length ? { ...el, kinderen: filterLijst(el.kinderen) } : el));
  return secties.map((s) => ({ ...s, kinderen: filterLijst(s.kinderen) }));
}

function kloonElementNieuwId(el: SiteElement): SiteElement {
  return {
    ...el,
    id: maakId('el'),
    stijl: {
      ...el.stijl,
      x: el.stijl.x !== undefined ? el.stijl.x + 18 : undefined,
      y: el.stijl.y !== undefined ? el.stijl.y + 18 : undefined,
    },
    kinderen: el.kinderen?.map(kloonElementNieuwId),
  };
}

export function dupliceerElement(secties: readonly SiteSectie[], elementId: string): { secties: SiteSectie[]; nieuwId: string | null } {
  let nieuwId: string | null = null;
  const dup = (lijst: readonly SiteElement[]): SiteElement[] => {
    const uit: SiteElement[] = [];
    for (const el of lijst) {
      if (el.id === elementId) {
        const kopie = kloonElementNieuwId(el);
        nieuwId = kopie.id;
        uit.push(el, kopie);
      } else if (el.kinderen?.length) {
        uit.push({ ...el, kinderen: dup(el.kinderen) });
      } else {
        uit.push(el);
      }
    }
    return uit;
  };
  const next = secties.map((s) => ({ ...s, kinderen: dup(s.kinderen) }));
  return { secties: next, nieuwId };
}

export function voegElementToeAanSectie(secties: readonly SiteSectie[], sectieId: string, nieuw: SiteElement): SiteSectie[] {
  return secties.map((s) => (s.id === sectieId ? { ...s, kinderen: [...s.kinderen, nieuw] } : s));
}

export function verplaatsSectie(secties: readonly SiteSectie[], sectieId: string, richting: -1 | 1): SiteSectie[] {
  const idx = secties.findIndex((s) => s.id === sectieId);
  if (idx < 0) return [...secties];
  const doel = idx + richting;
  if (doel < 0 || doel >= secties.length) return [...secties];
  const kopie = [...secties];
  const [item] = kopie.splice(idx, 1);
  kopie.splice(doel, 0, item);
  return kopie;
}

export function dupliceerSectie(secties: readonly SiteSectie[], sectieId: string): { secties: SiteSectie[]; nieuwId: string | null } {
  const idx = secties.findIndex((s) => s.id === sectieId);
  if (idx < 0) return { secties: [...secties], nieuwId: null };
  const orig = secties[idx];
  const kopie: SiteSectie = {
    ...orig,
    id: maakId('sec'),
    naam: `${orig.naam} (копія)`,
    isMaster: false,
    kinderen: orig.kinderen.map(kloonElementNieuwId),
  };
  const next = [...secties];
  next.splice(idx + 1, 0, kopie);
  return { secties: next, nieuwId: kopie.id };
}

export function verwijderSectie(secties: readonly SiteSectie[], sectieId: string): SiteSectie[] {
  return secties.filter((s) => s.id !== sectieId);
}

/** Групує вибрані елементи секції у контейнер зі збереженням порядку й відносних координат. */
export function groepeerElementen(
  secties: SiteSectie[],
  sectieId: string,
  elementIds: string[],
): SiteSectie[] {
  if (elementIds.length === 0) return secties;
  const doelSet = new Set(elementIds);

  const groepeerInLijst = (lijst: SiteElement[], isVrij: boolean): { lijst: SiteElement[]; gedaan: boolean } => {
    const indices: number[] = [];
    for (let i = 0; i < lijst.length; i++) {
      if (doelSet.has(lijst[i].id)) indices.push(i);
    }
    if (indices.length >= 1) {
      const gegroepeerd = indices.map((i) => lijst[i]);
      const eersteIdx = indices[0];
      const heeftCoords = isVrij || gegroepeerd.some((el) => el.stijl.x !== undefined || el.stijl.y !== undefined);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      if (heeftCoords) {
        for (const el of gegroepeerd) {
          const ex = el.stijl.x ?? 24;
          const ey = el.stijl.y ?? 24;
          const ew = el.stijl.w ?? 200;
          const eh = el.stijl.minHoogte ?? 48;
          if (ex < minX) minX = ex;
          if (ey < minY) minY = ey;
          if (ex + ew > maxX) maxX = ex + ew;
          if (ey + eh > maxY) maxY = ey + eh;
        }
      }
      const container: SiteElement = {
        id: maakId('grp'),
        soort: 'container',
        naam: 'Група · Groep',
        stijl: {
          indeling: heeftCoords ? 'vrij' : 'rij',
          gapPx: 12,
          ...(heeftCoords ? {
            x: minX,
            y: minY,
            w: Math.max(80, maxX - minX),
            minHoogte: Math.max(48, maxY - minY),
          } : {}),
        },
        kinderen: heeftCoords
          ? gegroepeerd.map((el) => ({
            ...el,
            stijl: {
              ...el.stijl,
              x: (el.stijl.x ?? 24) - minX,
              y: (el.stijl.y ?? 24) - minY,
            },
          }))
          : gegroepeerd,
      };
      const uit: SiteElement[] = [];
      for (let i = 0; i < lijst.length; i++) {
        if (i === eersteIdx) uit.push(container);
        if (!doelSet.has(lijst[i].id)) uit.push(lijst[i]);
      }
      return { lijst: uit, gedaan: true };
    }

    let ietsGedaan = false;
    const next = lijst.map((el) => {
      if (!el.kinderen?.length || ietsGedaan) return el;
      const res = groepeerInLijst(el.kinderen, el.stijl.indeling === 'vrij');
      if (res.gedaan) {
        ietsGedaan = true;
        return { ...el, kinderen: res.lijst };
      }
      return el;
    });
    return { lijst: next, gedaan: ietsGedaan };
  };

  return secties.map((s) => {
    if (s.id !== sectieId) return s;
    return { ...s, kinderen: groepeerInLijst(s.kinderen, s.indeling === 'vrij').lijst };
  });
}

/** Розгруповує контейнер назад у батьківський список, відновлюючи координати та порядок. */
export function degroepeerElementen(secties: SiteSectie[], containerId: string): SiteSectie[] {
  const degroepeerInLijst = (lijst: SiteElement[]): { lijst: SiteElement[]; gedaan: boolean } => {
    const uit: SiteElement[] = [];
    let gedaan = false;
    for (const el of lijst) {
      if (!gedaan && el.id === containerId && el.soort === 'container') {
        gedaan = true;
        const cx = el.stijl.x;
        const cy = el.stijl.y;
        const heeftContainerCoords = cx !== undefined || cy !== undefined;
        for (const kind of el.kinderen ?? []) {
          if (heeftContainerCoords) {
            uit.push({
              ...kind,
              stijl: {
                ...kind.stijl,
                ...(kind.stijl.x !== undefined || cx !== undefined ? { x: (cx ?? 0) + (kind.stijl.x ?? 0) } : {}),
                ...(kind.stijl.y !== undefined || cy !== undefined ? { y: (cy ?? 0) + (kind.stijl.y ?? 0) } : {}),
              },
            });
          } else {
            uit.push(kind);
          }
        }
      } else if (!gedaan && el.kinderen?.length) {
        const sub = degroepeerInLijst(el.kinderen);
        if (sub.gedaan) {
          gedaan = true;
          uit.push({ ...el, kinderen: sub.lijst });
        } else {
          uit.push(el);
        }
      } else {
        uit.push(el);
      }
    }
    return { lijst: uit, gedaan };
  };

  return secties.map((s) => ({ ...s, kinderen: degroepeerInLijst(s.kinderen).lijst }));
}

/** Вирівнює або рівномірно розподіляє вибрані елементи по 6 осях + розподіл X/Y. */
export function lijnElementenUit(
  secties: SiteSectie[],
  sectieId: string,
  elementIds: string[],
  as: UitlijnAs,
): SiteSectie[] {
  if (elementIds.length === 0) return secties;
  const doelSet = new Set(elementIds);

  return secties.map((s) => {
    if (s.id !== sectieId) return s;

    const verzamel = (lijst: readonly SiteElement[]): SiteElement[] => {
      const gevonden: SiteElement[] = [];
      for (const el of lijst) {
        if (doelSet.has(el.id)) gevonden.push(el);
        if (el.kinderen?.length) gevonden.push(...verzamel(el.kinderen));
      }
      return gevonden;
    };

    const geselecteerd = verzamel(s.kinderen);
    if (geselecteerd.length === 0) return s;

    const boxen = geselecteerd.map((el) => ({
      id: el.id,
      x: el.stijl.x ?? 24,
      y: el.stijl.y ?? 24,
      w: el.stijl.w ?? 200,
      h: el.stijl.minHoogte ?? 48,
    }));

    const nieuwePos = new Map<string, { x?: number; y?: number; tekstUitlijning?: 'left' | 'center' | 'right' }>();

    if (boxen.length === 1) {
      const b = boxen[0];
      const secW = Math.max(b.w, s.maxBreedtePx || 1140);
      const secH = Math.max(b.h, s.minHoogtePx || 320);
      if (as === 'links') nieuwePos.set(b.id, { x: 0, tekstUitlijning: 'left' });
      else if (as === 'middenX') nieuwePos.set(b.id, { x: Math.round((secW - b.w) / 2), tekstUitlijning: 'center' });
      else if (as === 'rechts') nieuwePos.set(b.id, { x: Math.round(secW - b.w), tekstUitlijning: 'right' });
      else if (as === 'boven') nieuwePos.set(b.id, { y: 0 });
      else if (as === 'middenY') nieuwePos.set(b.id, { y: Math.round((secH - b.h) / 2) });
      else if (as === 'onder') nieuwePos.set(b.id, { y: Math.round(secH - b.h) });
    } else {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const b of boxen) {
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.w > maxX) maxX = b.x + b.w;
        if (b.y + b.h > maxY) maxY = b.y + b.h;
      }
      const middenX = (minX + maxX) / 2;
      const middenY = (minY + maxY) / 2;

      if (as === 'links') {
        for (const b of boxen) nieuwePos.set(b.id, { x: minX, tekstUitlijning: 'left' });
      } else if (as === 'middenX') {
        for (const b of boxen) nieuwePos.set(b.id, { x: Math.max(0, Math.round(middenX - b.w / 2)), tekstUitlijning: 'center' });
      } else if (as === 'rechts') {
        for (const b of boxen) nieuwePos.set(b.id, { x: Math.max(0, Math.round(maxX - b.w)), tekstUitlijning: 'right' });
      } else if (as === 'boven') {
        for (const b of boxen) nieuwePos.set(b.id, { y: minY });
      } else if (as === 'middenY') {
        for (const b of boxen) nieuwePos.set(b.id, { y: Math.max(0, Math.round(middenY - b.h / 2)) });
      } else if (as === 'onder') {
        for (const b of boxen) nieuwePos.set(b.id, { y: Math.max(0, Math.round(maxY - b.h)) });
      } else if (as === 'verdeelX' && boxen.length >= 2) {
        const gesorteerd = [...boxen].sort((a, b) => a.x - b.x);
        const totaalW = gesorteerd.reduce((acc, b) => acc + b.w, 0);
        const span = maxX - minX;
        const gat = gesorteerd.length > 1 ? (span - totaalW) / (gesorteerd.length - 1) : 0;
        let curX = minX;
        for (const b of gesorteerd) {
          nieuwePos.set(b.id, { x: Math.max(0, Math.round(curX)) });
          curX += b.w + gat;
        }
      } else if (as === 'verdeelY' && boxen.length >= 2) {
        const gesorteerd = [...boxen].sort((a, b) => a.y - b.y);
        const totaalH = gesorteerd.reduce((acc, b) => acc + b.h, 0);
        const span = maxY - minY;
        const gat = gesorteerd.length > 1 ? (span - totaalH) / (gesorteerd.length - 1) : 0;
        let curY = minY;
        for (const b of gesorteerd) {
          nieuwePos.set(b.id, { y: Math.max(0, Math.round(curY)) });
          curY += b.h + gat;
        }
      }
    }

    const pasToe = (lijst: readonly SiteElement[]): SiteElement[] =>
      lijst.map((el) => {
        const pos = nieuwePos.get(el.id);
        const bijgewerkteKinderen = el.kinderen?.length ? pasToe(el.kinderen) : undefined;
        if (!pos && !bijgewerkteKinderen) return el;
        return {
          ...el,
          ...(pos ? {
            stijl: {
              ...el.stijl,
              ...(pos.x !== undefined ? { x: pos.x } : {}),
              ...(pos.y !== undefined ? { y: pos.y } : {}),
              ...(pos.tekstUitlijning !== undefined ? { tekstUitlijning: pos.tekstUitlijning } : {}),
            },
          } : {}),
          ...(bijgewerkteKinderen ? { kinderen: bijgewerkteKinderen } : {}),
        };
      });

    return { ...s, kinderen: pasToe(s.kinderen) };
  });
}

/**
 * Детермінований O(N log N) алгоритм авто-стеку секції для планшета (<= 2 кол.) або телефона (1 кол.).
 * Виконується за < 2 мс навіть для 500 елементів.
 */
export function autoStackSectieNaarApparaat(
  sectie: SiteSectie,
  apparaat: 'tablet' | 'telefoon',
): SiteSectie {
  const kinderen = sectie.kinderen;
  const n = kinderen.length;
  const doelKolommen = apparaat === 'telefoon' ? 1 : Math.min(2, Math.max(1, sectie.kolommen ?? 2));
  const rijen = new Float64Array(n);
  const kols = new Float64Array(n);
  const indices: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    indices[i] = i;
    const el = kinderen[i];
    const bp = el.layoutByBreakpoint?.[apparaat];
    const st = el.stijl;
    rijen[i] = bp?.gridRijStart ?? st.gridRijStart ?? st.y ?? i;
    kols[i] = bp?.gridKolomStart ?? st.gridKolomStart ?? st.x ?? i;
  }
  indices.sort((a, b) => (rijen[a] - rijen[b]) || (kols[a] - kols[b]) || (a - b));

  const isTel = apparaat === 'telefoon';
  const nieuweKinderen: SiteElement[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const el = kinderen[indices[i]];
    const kolStart = (i % doelKolommen) + 1;
    const rijStart = ((i / doelKolommen) | 0) + 1;
    const prevBp = el.layoutByBreakpoint;
    const prevApp = el.stijl.perApparaat;
    const basisGrootte = el.stijl.groottePx ?? (el.soort === 'kop' ? 32 : 16);
    const mobGrootte = isTel
      ? (el.soort === 'kop' ? (basisGrootte < 20 ? 20 : basisGrootte > 32 ? 32 : basisGrootte) : (basisGrootte < 14 ? 14 : basisGrootte))
      : basisGrootte;

    const prevDelta = prevBp?.[apparaat];
    const delta: LayoutBreakpointDelta = prevDelta
      ? { ...prevDelta, gridKolomStart: kolStart, gridKolomSpan: 1, gridRijStart: rijStart, gridRijSpan: 1, order: i + 1, breedte: '100%' }
      : { gridKolomStart: kolStart, gridKolomSpan: 1, gridRijStart: rijStart, gridRijSpan: 1, order: i + 1, breedte: '100%' };

    const prevAppDelta = prevApp?.[apparaat];
    const appDelta = prevAppDelta
      ? { ...prevAppDelta, order: i + 1, gridKolomStart: kolStart, gridKolomSpan: 1, gridRijStart: rijStart, gridRijSpan: 1, breedte: '100%', groottePx: mobGrootte }
      : { order: i + 1, gridKolomStart: kolStart, gridKolomSpan: 1, gridRijStart: rijStart, gridRijSpan: 1, breedte: '100%', groottePx: mobGrootte };

    nieuweKinderen[i] = {
      ...el,
      layoutByBreakpoint: prevBp ? { ...prevBp, [apparaat]: delta } : { [apparaat]: delta },
      stijl: {
        ...el.stijl,
        perApparaat: prevApp ? { ...prevApp, [apparaat]: appDelta } : { [apparaat]: appDelta },
      },
    };
  }

  const secGap = isTel ? Math.min(sectie.gapPx, 16) : Math.min(sectie.gapPx, 20);
  const secDelta: LayoutBreakpointDelta = {
    ...(sectie.layoutByBreakpoint?.[apparaat] ?? {}),
    gapPx: secGap,
  };

  return {
    ...sectie,
    kinderen: nieuweKinderen,
    layoutByBreakpoint: {
      ...(sectie.layoutByBreakpoint ?? {}),
      [apparaat]: secDelta,
    },
    perApparaat: {
      ...(sectie.perApparaat ?? {}),
      [apparaat]: {
        ...(sectie.perApparaat?.[apparaat] ?? {}),
        kolommen: doelKolommen,
        paddingX: isTel ? 16 : 20,
        gapPx: secGap,
      },
    },
  };
}

const veiligBlokId = (raw: string, fallback: string) =>
  raw.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || fallback;

const veiligBlokKleur = (raw: string | undefined): Kleur | undefined => {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s as Kleur;
  return undefined;
};

/** Двосторонній адаптер: перетворює секцію SiteBouwer на валідний контейнер BlokInhoud для Werkblad v3. */
export function sectieNaarWerkbladBlok(sectie: SiteSectie): BlokInhoud {
  const kinderen: Knoop[] = [];
  let i = 0;
  for (const el of sectie.kinderen.slice(0, 50)) {
    i += 1;
    const id = veiligBlokId(el.id, `sb-k-${i}`);
    const labelTekst = (el.tekst || el.naam || el.soort).replace(/[<>]/g, '').trim().slice(0, 60) || 'Елемент';
    const onderdeel: Onderdeel = {
      soort: 'onderdeel',
      id,
      itemId: el.soort === 'kop' || el.soort === 'menu' ? 'pg:hub/overview' : 'svc:hub',
      volgorde: i,
      afmeting: { breedte: MAAT_AUTO, hoogte: MAAT_AUTO },
      label: { tonen: 'ja', plaats: 'onder', grootte: 'normaal', tekst: labelTekst },
      uiterlijk: {
        achtergrond: veiligBlokKleur(el.stijl.achtergrond),
        tekstKleur: veiligBlokKleur(el.stijl.tekstKleur),
        straal: el.stijl.straalPx !== undefined ? Math.min(64, Math.max(0, Math.round(el.stijl.straalPx))) : undefined,
      },
    };
    kinderen.push(onderdeel);
  }
  const wortel: Blok = {
    soort: 'blok',
    id: veiligBlokId(sectie.id, 'sb-blok'),
    titel: sectie.naam.slice(0, 60),
    volgorde: 1,
    afmeting: { breedte: MAAT_AUTO, hoogte: MAAT_AUTO },
    indeling: {
      ...STANDAARD_INDELING,
      modus: sectie.indeling === 'rij' ? 'rij' : sectie.indeling === 'kolom' ? 'kolom' : sectie.indeling === 'vrij' ? 'vrij' : 'raster',
      tussenruimte: Math.min(128, Math.max(0, Math.round(sectie.gapPx))),
      binnenrand: Math.min(128, Math.max(0, Math.round(sectie.paddingX))),
      rasterKolommen: sectie.kolommen ? Math.min(12, Math.max(1, sectie.kolommen)) : 'auto',
    },
    uiterlijk: {
      achtergrond: veiligBlokKleur(sectie.achtergrond),
      tekstKleur: veiligBlokKleur(sectie.tekstKleur),
    },
    kinderen,
  };
  return { schema: BLOKKEN_SCHEMA, wortel, bron: 'eigen' };
}

/** Зворотний адаптер: імпортує контейнер Werkblad v3 у секцію SiteBouwer. */
export function werkbladBlokNaarSectie(inhoud: BlokInhoud, taal: BouwerTaal = 'uk'): SiteSectie {
  const w = inhoud.wortel;
  const ind = w.indeling;
  const kinderen: SiteElement[] = w.kinderen.map((k, idx) => {
    const titel = k.soort === 'blok'
      ? (k.titel || (taal === 'uk' ? `Блок ${idx + 1}` : `Blok ${idx + 1}`))
      : (k.label?.tekst || k.itemId);
    return {
      id: maakId('el'),
      soort: k.soort === 'onderdeel' && k.itemId.startsWith('svc:') ? 'knop' : 'kaart',
      tekst: titel,
      subtekst: k.soort === 'onderdeel' ? `Джерело: ${k.itemId}` : undefined,
      stijl: {
        achtergrond: k.uiterlijk?.achtergrond?.startsWith('#') ? k.uiterlijk.achtergrond : '#ffffff',
        tekstKleur: k.uiterlijk?.tekstKleur?.startsWith('#') ? k.uiterlijk.tekstKleur : '#0f172a',
        straalPx: k.uiterlijk?.straal ?? 14,
        paddingPx: 18,
      },
    };
  });
  return {
    id: maakId('sec'),
    naam: w.titel || (taal === 'uk' ? 'Секція з робочого столу' : 'Sectie uit Werkblad'),
    semantiek: 'section',
    indeling: ind.modus === 'rij' ? 'rij' : ind.modus === 'kolom' ? 'kolom' : ind.modus === 'vrij' ? 'vrij' : 'raster',
    kolommen: typeof ind.rasterKolommen === 'number' ? ind.rasterKolommen : 3,
    maxBreedtePx: 1160,
    minHoogtePx: 220,
    paddingY: Math.max(24, ind.binnenrand || 40),
    paddingX: Math.max(16, ind.binnenrand || 24),
    gapPx: Math.max(12, ind.tussenruimte || 18),
    achtergrond: w.uiterlijk?.achtergrond?.startsWith('#') ? w.uiterlijk.achtergrond : '#f8fafc',
    tekstKleur: w.uiterlijk?.tekstKleur?.startsWith('#') ? w.uiterlijk.tekstKleur : '#0f172a',
    kinderen,
  };
}
