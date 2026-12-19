// SITEBOUWER-001 (Етап 1) — канонічна документна модель візуального конструктора сайтів і сторінок.
// Pure module (geen node:*, geen DOM, geen vlaggen-import): використовується в браузері, на сервері та в тестах.
import {
  BLOKKEN_SCHEMA, MAAT_AUTO, STANDAARD_INDELING,
  type Blok, type BlokInhoud, type Kleur, type Knoop, type Onderdeel,
} from './werkblad-blokken';
import type { CmsRepeaterBinding } from './sitebouwer-cms';
import type { AnimatieInstelling, ScrollEffectInstelling, SectieVerdeler, SiteLightbox } from './sitebouwer-animaties';
import type { FocalPoint, FotoBewerkingSpec } from './sitebouwer-fotostudio-en-geo';
import type { SeoUitgebreid } from './sitebouwer-seo';
import type { MeertaligConfig } from './sitebouwer-meertalig';
import type {
  KnopPresetId,
  KnopStaatNaam,
  KnopStaatStijl,
  MerkSysteemTokens,
  TekstTransformSoort,
  TypografieTokenId,
} from './sitebouwer-merk';
import type { GridContainerLayout, GridItemLayout } from './sitebouwer-rooster';

export const SITEBOUWER_VLAG = 'sitebouwer-v1';
export const SITEBOUWER_SCHEMA = 1;
export const SITEBOUWER_SCHEMA_VNEXT = 2;

export const SITEBOUWER_LIMIETEN = {
  maxDiepte: 6,
  maxKnopenPerPagina: 1500,
  maxSectiesPerPagina: 80,
  maxPaginasPerSite: 100,
  maxBoomBytes: 2_097_152,
  maxWidgetBytes: 65_536,
  maxTekstLengte: 12_000,
} as const;

export type BouwerTaal = 'uk' | 'nl';
export type BouwerApparaat = 'computer' | 'tablet' | 'telefoon';
export type SiteStatus = 'concept' | 'gepubliceerd' | 'gearchiveerd';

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
  minHoogte?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotatie?: number;
  z?: number;
  paddingPx?: number;
  marginOnderPx?: number;
  gapPx?: number;
  indeling?: 'kolom' | 'rij' | 'raster' | 'vrij';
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
  groottePx?: number;
  gewicht?: 400 | 500 | 600 | 700 | 800;
  regelhoogte?: number;
  tekstUitlijning?: 'left' | 'center' | 'right';
  hoverAchtergrond?: string;
  hoverTekstKleur?: string;
  hoverRandKleur?: string;
  hoverSchaduw?: 'geen' | 'zacht' | 'sterk' | string;
  hoverSchaal?: number;
  hoverStijl?: HoverStijl;
  disabled?: boolean;
  rooster?: GridItemLayout;
  lettertype?: string;
  letterAfstandPx?: number;
  tekstTransform?: TekstTransformSoort;
  tekstSchaduw?: string;
  tekstOmtrek?: string;
  schriftRichting?: 'ltr' | 'rtl' | 'auto';
  vastgezet?: boolean | 'boven' | 'onder';
  maskerId?: string;
  maskerFocus?: { x: number; y: number };
  afbeeldingModus?: 'cover' | 'contain' | 'fill' | 'none';
  knopStaten?: Partial<Record<KnopStaatNaam, KnopStaatStijl>>;
  knopPreset?: KnopPresetId | string;
  typografieToken?: TypografieTokenId;
  handmatigeTypografieOverride?: boolean;
  minBreedtePx?: number;
  maxBreedtePx?: number;
  marginBovenPx?: number;
  achtergrondBlurPx?: number;
};

export type SemantischeTekstTag =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'p'
  | 'span'
  | 'blockquote';

export interface HoverStijl {
  achtergrond?: string;
  tekstKleur?: string;
  randKleur?: string;
  randDiktePx?: number;
  schaduw?: 'geen' | 'zacht' | 'sterk' | string;
  schaal?: number;
}

export interface ScrollTriggerInstelling {
  trigger?: 'direct' | 'scroll' | 'sticky';
  drempel?: number;
  eenmalig?: boolean;
  vertragingMs?: number;
}

export interface StickyKaartenInstelling {
  ingeschakeld: boolean;
  topOffsetPx?: number;
  stapPx?: number;
}

export interface ElementStijl extends ElementStijlBasis {
  verborgenOp?: BouwerApparaat[];
  perApparaat?: Partial<Record<'tablet' | 'telefoon', Partial<ElementStijlBasis>>>;
}

export const SITE_ELEMENT_SOORTEN = [
  'kop',
  'tekst',
  'knop',
  'afbeelding',
  'vorm',
  'container',
  'kaart',
  'menu',
  'galerij',
  'formulier',
  'repeater',
  'widget-zandbak',
  'icoon',
  'verdeler',
  'diashow',
  'tabs',
  'accordeon',
  'video',
  'audio',
  'lottie',
  'kaart-osm',
  'zoekbalk',
  'sociaal',
  'blog-lijst',
  'aanbod',
  'boeking',
] as const;

export type SiteElementSoort = (typeof SITE_ELEMENT_SOORTEN)[number];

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
  niveau?: 1 | 2 | 3 | 4 | 5 | 6;
  tekst?: string;
  rijkTekstHtml?: string;
  semantischeTag?: SemantischeTekstTag;
  subtekst?: string;
  src?: string;
  mediaId?: string;
  alt?: string;
  fotoBewerkingen?: FotoBewerkingSpec;
  focalPoint?: FocalPoint;
  lcpPrioriteit?: boolean;
  vorm?: 'rechthoek' | 'pil' | 'cirkel' | 'lijn';
  actie?: ElementActie;
  velden?: FormulierVeld[];
  items?: GalerijItem[];
  zandbak?: ZandbakBron;
  cmsBinding?: CmsRepeaterBinding;
  formulierId?: string;
  aanbodSlug?: string;
  animatie?: AnimatieInstelling;
  scrollEffect?: ScrollEffectInstelling;
  scrollTrigger?: ScrollTriggerInstelling;
  stickyKaarten?: boolean | StickyKaartenInstelling;
  hoverStijl?: HoverStijl;
  disabled?: boolean;
  knopIcoon?: string;
  lottieJson?: string;
  stijl: ElementStijl;
  vergrendeld?: boolean;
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
  indeling: 'kolom' | 'rij' | 'raster' | 'vrij';
  kolommen?: number;
  maxBreedtePx: number;
  minHoogtePx: number;
  paddingY: number;
  paddingX: number;
  gapPx: number;
  achtergrond: string;
  verloop?: string;
  tekstKleur?: string;
  animatie?: AnimatieInstelling;
  verdelerBoven?: SectieVerdeler;
  verdelerOnder?: boolean | SectieVerdeler;
  kinderen: SiteElement[];
  verborgenOp?: BouwerApparaat[];
  perApparaat?: Partial<Record<'tablet' | 'telefoon', SectieApparaatOverride>>;
  roosterContainer?: GridContainerLayout;
  achtergrondVideo?: string | { src: string; poster?: string; lus?: boolean; gedempt?: boolean; alt?: string; toonPauzeKnop?: boolean };
  categorie?: string;
  isGlobaal?: boolean;
  globaalSleutel?: string;
  stickyKaarten?: boolean | StickyKaartenInstelling;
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
  merkSysteem?: MerkSysteemTokens;
  versie: number;
}

export interface SiteDocument {
  schema: typeof SITEBOUWER_SCHEMA | typeof SITEBOUWER_SCHEMA_VNEXT;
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

/** Безпечна генерація короткого стабільного ідентифікатора без залежності від node:crypto. */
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

export function stijlVoorApparaat(stijl: ElementStijl, apparaat: BouwerApparaat): ElementStijlBasis {
  const { verborgenOp: _v, perApparaat, ...basis } = stijl;
  if (apparaat === 'computer' || !perApparaat) return basis;
  const naTablet = perApparaat.tablet ? { ...basis, ...perApparaat.tablet } : basis;
  if (apparaat === 'tablet') return naTablet;
  return perApparaat.telefoon ? { ...naTablet, ...perApparaat.telefoon } : naTablet;
}

export function sectieVoorApparaat(sectie: SiteSectie, apparaat: BouwerApparaat): SiteSectie {
  if (apparaat === 'computer' || !sectie.perApparaat) return sectie;
  const naTablet = sectie.perApparaat.tablet ? { ...sectie, ...sectie.perApparaat.tablet } : sectie;
  if (apparaat === 'tablet') return naTablet;
  return sectie.perApparaat.telefoon ? { ...naTablet, ...sectie.perApparaat.telefoon } : naTablet;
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
      if (el.rijkTekstHtml && el.rijkTekstHtml.length > 50_000) {
        fouten.push(`RIJK_TEKST_TE_LANG:${el.id}`);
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
  if (!doc || (doc.schema !== SITEBOUWER_SCHEMA && doc.schema !== SITEBOUWER_SCHEMA_VNEXT)) fouten.push('SCHEMA_ONGELDIG');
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

function kloonStijlBasis(basis: Partial<ElementStijlBasis>): Partial<ElementStijlBasis> {
  return {
    ...basis,
    ...(basis.hoverStijl ? { hoverStijl: { ...basis.hoverStijl } } : {}),
    ...(basis.rooster
      ? {
          rooster: {
            ...basis.rooster,
            ...(basis.rooster.perApparaat
              ? {
                  perApparaat: {
                    ...(basis.rooster.perApparaat.tablet ? { tablet: { ...basis.rooster.perApparaat.tablet } } : {}),
                    ...(basis.rooster.perApparaat.telefoon ? { telefoon: { ...basis.rooster.perApparaat.telefoon } } : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(basis.maskerFocus ? { maskerFocus: { ...basis.maskerFocus } } : {}),
    ...(basis.knopStaten
      ? {
          knopStaten: Object.fromEntries(
            Object.entries(basis.knopStaten).map(([k, v]) => [k, v ? { ...v } : v]),
          ) as ElementStijlBasis['knopStaten'],
        }
      : {}),
  };
}

function kloonElementStijl(stijl: ElementStijl): ElementStijl {
  const gekloondBasis = kloonStijlBasis(stijl) as ElementStijl;
  return {
    ...gekloondBasis,
    ...(stijl.verborgenOp ? { verborgenOp: [...stijl.verborgenOp] } : {}),
    ...(stijl.perApparaat
      ? {
          perApparaat: {
            ...(stijl.perApparaat.tablet ? { tablet: kloonStijlBasis(stijl.perApparaat.tablet) } : {}),
            ...(stijl.perApparaat.telefoon ? { telefoon: kloonStijlBasis(stijl.perApparaat.telefoon) } : {}),
          },
        }
      : {}),
  };
}

function kloonElementDiep(el: SiteElement, offsetPos = false, overrideId?: string): SiteElement {
  return {
    ...el,
    id: overrideId ?? el.id,
    ...(el.fotoBewerkingen ? { fotoBewerkingen: { ...el.fotoBewerkingen } } : {}),
    ...(el.focalPoint ? { focalPoint: { ...el.focalPoint } } : {}),
    ...(el.actie ? { actie: { ...el.actie } } : {}),
    ...(el.velden ? { velden: el.velden.map((v) => ({ ...v })) } : {}),
    ...(el.items ? { items: el.items.map((it) => ({ ...it })) } : {}),
    ...(el.zandbak ? { zandbak: { ...el.zandbak } } : {}),
    ...(el.cmsBinding ? { cmsBinding: { ...el.cmsBinding } } : {}),
    ...(el.animatie
      ? {
          animatie: {
            ...el.animatie,
            ...(el.animatie.scrollEffect ? { scrollEffect: { ...el.animatie.scrollEffect } } : {}),
          },
        }
      : {}),
    ...(el.scrollEffect ? { scrollEffect: { ...el.scrollEffect } } : {}),
    ...(el.scrollTrigger ? { scrollTrigger: { ...el.scrollTrigger } } : {}),
    ...(el.stickyKaarten && typeof el.stickyKaarten === 'object'
      ? { stickyKaarten: { ...el.stickyKaarten } }
      : {}),
    ...(el.hoverStijl ? { hoverStijl: { ...el.hoverStijl } } : {}),
    stijl: {
      ...kloonElementStijl(el.stijl),
      ...(offsetPos
        ? {
            x: el.stijl.x !== undefined ? el.stijl.x + 18 : undefined,
            y: el.stijl.y !== undefined ? el.stijl.y + 18 : undefined,
          }
        : {}),
    },
    ...(el.kinderen ? { kinderen: el.kinderen.map((k) => kloonElementDiep(k, offsetPos)) } : {}),
  };
}

function kloonSectieProps(sec: SiteSectie): Omit<SiteSectie, 'id' | 'kinderen'> {
  const { id: _id, kinderen: _k, ...rest } = sec;
  return {
    ...rest,
    ...(sec.animatie
      ? {
          animatie: {
            ...sec.animatie,
            ...(sec.animatie.scrollEffect ? { scrollEffect: { ...sec.animatie.scrollEffect } } : {}),
          },
        }
      : {}),
    ...(sec.verdelerBoven && typeof sec.verdelerBoven === 'object' ? { verdelerBoven: { ...sec.verdelerBoven } } : {}),
    ...(sec.verdelerOnder && typeof sec.verdelerOnder === 'object' ? { verdelerOnder: { ...sec.verdelerOnder } } : {}),
    ...(sec.verborgenOp ? { verborgenOp: [...sec.verborgenOp] } : {}),
    ...(sec.perApparaat
      ? {
          perApparaat: {
            ...(sec.perApparaat.tablet ? { tablet: { ...sec.perApparaat.tablet } } : {}),
            ...(sec.perApparaat.telefoon ? { telefoon: { ...sec.perApparaat.telefoon } } : {}),
          },
        }
      : {}),
    ...(sec.roosterContainer
      ? {
          roosterContainer: {
            ...sec.roosterContainer,
            ...(sec.roosterContainer.perApparaat
              ? {
                  perApparaat: {
                    ...(sec.roosterContainer.perApparaat.tablet ? { tablet: { ...sec.roosterContainer.perApparaat.tablet } } : {}),
                    ...(sec.roosterContainer.perApparaat.telefoon ? { telefoon: { ...sec.roosterContainer.perApparaat.telefoon } } : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(sec.achtergrondVideo && typeof sec.achtergrondVideo === 'object'
      ? { achtergrondVideo: { ...sec.achtergrondVideo } }
      : {}),
    ...(sec.stickyKaarten && typeof sec.stickyKaarten === 'object' ? { stickyKaarten: { ...sec.stickyKaarten } } : {}),
  };
}

/** Без втрат оновлює документ конструктора зі схеми v1 до v2 (`SITEBOUWER_SCHEMA_VNEXT`) без мутації оригіналу. */
export function migreerDocumentNaarVnext(doc: SiteDocument): SiteDocument {
  const kopie = JSON.parse(JSON.stringify(doc)) as SiteDocument;
  const migreerElement = (el: SiteElement): SiteElement => kloonElementDiep(el, false);
  const migreerSectie = (sec: SiteSectie): SiteSectie => ({
    ...kloonSectieProps(sec),
    id: sec.id,
    kinderen: Array.isArray(sec.kinderen) ? sec.kinderen.map(migreerElement) : [],
  });
  return {
    ...kopie,
    schema: SITEBOUWER_SCHEMA_VNEXT,
    site: { ...kopie.site, thema: { ...kopie.site.thema } },
    paginas: Array.isArray(kopie.paginas)
      ? kopie.paginas.map((p) => ({
          ...p,
          seo: { ...p.seo },
          secties: Array.isArray(p.secties) ? p.secties.map(migreerSectie) : [],
        }))
      : [],
  };
}

function bepaalGlobaleSectieSleutel(s: SiteSectie): string {
  if (s.globaalSleutel && s.globaalSleutel.trim()) return s.globaalSleutel.trim();
  if (s.semantiek === 'header') return 'globaal:header';
  if (s.semantiek === 'footer') return 'globaal:footer';
  const schoonNaam = String(s.naam || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `globaal:${s.semantiek}:${schoonNaam || s.id}`;
}

function verzamelElementIds(lijst: readonly SiteElement[], doel: Set<string>): void {
  for (const el of lijst) {
    if (el.id) doel.add(el.id);
    if (el.kinderen?.length) verzamelElementIds(el.kinderen, doel);
  }
}

function kloonElementenMetUniekeIds(
  lijst: readonly SiteElement[],
  gebruikteIds: Set<string>,
  paginaSuffix: string,
): SiteElement[] {
  return lijst.map((el) => {
    let nieuwId = el.id;
    if (!nieuwId || gebruikteIds.has(nieuwId)) {
      const schoonBasis = `${nieuwId || 'el'}-${paginaSuffix}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 30) || 'el';
      let kandidaat = schoonBasis;
      let teller = 2;
      while (gebruikteIds.has(kandidaat)) {
        kandidaat = `${schoonBasis.slice(0, 26)}-${teller}`;
        teller += 1;
      }
      nieuwId = kandidaat;
    }
    gebruikteIds.add(nieuwId);
    const kopie = kloonElementDiep(el, false, nieuwId);
    if (kopie.kinderen?.length) {
      kopie.kinderen = kloonElementenMetUniekeIds(kopie.kinderen, gebruikteIds, paginaSuffix);
    }
    return kopie;
  });
}

/**
 * Синхронізує глобальні секції (`isGlobaal` або `isMaster`) зі зміненої сторінки на всі відповідні
 * глобальні секції інших сторінок документа, зберігаючи унікальні ID секцій кожної сторінки
 * та вирівнюючи канонічний `globaalSleutel`.
 */
export function synchroniseerGlobaleSecties(doc: SiteDocument, gewijzigdePaginaId: string): SiteDocument {
  if (!doc || !Array.isArray(doc.paginas)) return doc;
  const bronPagina = doc.paginas.find((p) => p.id === gewijzigdePaginaId);
  if (!bronPagina || !Array.isArray(bronPagina.secties)) return doc;

  const globaleBronnen = bronPagina.secties
    .filter((s) => Boolean(s.isGlobaal || s.isMaster))
    .map((s) => ({
      sectie: s,
      sleutel: bepaalGlobaleSectieSleutel(s),
    }));

  if (globaleBronnen.length === 0) return doc;

  return {
    ...doc,
    paginas: doc.paginas.map((pagina, pagIdx) => {
      if (pagina.id === gewijzigdePaginaId) {
        let gewijzigd = false;
        const volgendeSecties = pagina.secties.map((sec) => {
          if (!sec.isGlobaal && !sec.isMaster) return sec;
          const sleutel = bepaalGlobaleSectieSleutel(sec);
          if (sec.globaalSleutel === sleutel && sec.isGlobaal !== undefined) return sec;
          gewijzigd = true;
          return {
            ...sec,
            isGlobaal: sec.isGlobaal ?? Boolean(sec.isMaster),
            globaalSleutel: sleutel,
          };
        });
        return gewijzigd ? { ...pagina, secties: volgendeSecties } : pagina;
      }

      if (!Array.isArray(pagina.secties) || pagina.secties.length === 0) return pagina;

      const koppelingPerBron = new Map<number, SiteSectie>();
      const gebruikteDoelIndices = new Set<number>();

      for (let doelIdx = 0; doelIdx < pagina.secties.length; doelIdx += 1) {
        const doelSec = pagina.secties[doelIdx];
        const doelIsGlobaal = Boolean(doelSec.isGlobaal || doelSec.isMaster);
        const doelSleutel = doelSec.globaalSleutel?.trim() || (doelIsGlobaal ? bepaalGlobaleSectieSleutel(doelSec) : '');

        let gematchteBron = globaleBronnen.find(
          (b, i) => !koppelingPerBron.has(i) && Boolean(doelSec.globaalSleutel?.trim()) && b.sleutel === doelSec.globaalSleutel?.trim(),
        );
        if (!gematchteBron) {
          gematchteBron = globaleBronnen.find((b, i) => !koppelingPerBron.has(i) && b.sectie.id === doelSec.id);
        }
        if (!gematchteBron && doelIsGlobaal) {
          gematchteBron = globaleBronnen.find((b, i) => !koppelingPerBron.has(i) && b.sleutel === doelSleutel);
        }
        if (!gematchteBron && doelIsGlobaal && (doelSec.semantiek === 'header' || doelSec.semantiek === 'footer')) {
          gematchteBron = globaleBronnen.find(
            (b, i) => !koppelingPerBron.has(i) && b.sectie.semantiek === doelSec.semantiek,
          );
        }

        if (gematchteBron) {
          const bronIdx = globaleBronnen.indexOf(gematchteBron);
          koppelingPerBron.set(bronIdx, doelSec);
          gebruikteDoelIndices.add(doelIdx);
        }
      }

      if (gebruikteDoelIndices.size === 0) return pagina;

      const gebruikteIds = new Set<string>();
      for (let i = 0; i < pagina.secties.length; i += 1) {
        const sec = pagina.secties[i];
        if (sec.id) gebruikteIds.add(sec.id);
        if (!gebruikteDoelIndices.has(i)) {
          verzamelElementIds(sec.kinderen, gebruikteIds);
        }
      }

      const paginaSuffix = (pagina.id || `p${pagIdx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(-8) || `p${pagIdx + 1}`;
      const volgendeSecties = pagina.secties.map((doelSec, doelIdx) => {
        if (!gebruikteDoelIndices.has(doelIdx)) return doelSec;
        const doelIsGlobaal = Boolean(doelSec.isGlobaal || doelSec.isMaster);
        const doelSleutel = doelSec.globaalSleutel?.trim() || (doelIsGlobaal ? bepaalGlobaleSectieSleutel(doelSec) : '');
        const match =
          globaleBronnen.find((b) => Boolean(doelSec.globaalSleutel?.trim()) && b.sleutel === doelSec.globaalSleutel?.trim()) ||
          globaleBronnen.find((b) => b.sectie.id === doelSec.id) ||
          (doelIsGlobaal ? globaleBronnen.find((b) => b.sleutel === doelSleutel) : undefined) ||
          (doelIsGlobaal && (doelSec.semantiek === 'header' || doelSec.semantiek === 'footer')
            ? globaleBronnen.find((b) => b.sectie.semantiek === doelSec.semantiek)
            : undefined);
        if (!match) return doelSec;

        const bronProps = kloonSectieProps(match.sectie);
        return {
          ...bronProps,
          id: doelSec.id,
          isMaster: Boolean(match.sectie.isMaster),
          isGlobaal: match.sectie.isGlobaal ?? Boolean(match.sectie.isMaster),
          globaalSleutel: match.sleutel,
          kinderen: kloonElementenMetUniekeIds(match.sectie.kinderen, gebruikteIds, paginaSuffix),
        };
      });

      return { ...pagina, secties: volgendeSecties };
    }),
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
  const gekloond = kloonElementDiep(el, true, maakId('el'));
  if (el.kinderen?.length) {
    gekloond.kinderen = el.kinderen.map(kloonElementNieuwId);
  }
  return gekloond;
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
