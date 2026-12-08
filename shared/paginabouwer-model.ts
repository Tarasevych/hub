// Paginabouwer — gedeeld gegevensmodel, validatie, opschoning en WCAG-contrastberekening.
// Zuiver TypeScript (geen DOM, geen React, geen Node-ingebouwde modules): draait identiek in browser en server.

export const PAGINABOUWER_VLAG = 'paginabouwer-v1' as const;
export const PAGINABOUWER_BOOM_VERSIE = 1 as const;

export const PAGINABOUWER_APPARATEN = ['computer', 'tablet', 'telefoon'] as const;
export type BouwerApparaat = typeof PAGINABOUWER_APPARATEN[number];

export const PAGINABOUWER_APPARAAT_BREEDTE: Record<BouwerApparaat, number> = {
  computer: 1200,
  tablet: 768,
  telefoon: 375,
};

export const PAGINABOUWER_INDELINGEN = ['vrij', 'rij', 'kolom', 'raster'] as const;
export type BouwerIndeling = typeof PAGINABOUWER_INDELINGEN[number];

export const PAGINABOUWER_KNOOP_SOORTEN = [
  'kop',
  'tekst',
  'knop',
  'afbeelding',
  'vorm',
  'doos',
  'kolommen',
  'kaart',
  'herhaler',
  'formulier',
  'navigatie',
  'accordeon',
  'prijzen',
  'scheider',
  'zandbak',
] as const;
export type BouwerKnoopSoort = typeof PAGINABOUWER_KNOOP_SOORTEN[number];

export const PAGINABOUWER_LIMIETEN = {
  maxKnopenPerBlad: 450,
  maxDiepte: 8,
  maxTekstLengte: 12_000,
  maxZandbakHtmlBytes: 32_768,
  maxZandbakCssBytes: 16_384,
  maxZandbakJsBytes: 16_384,
  maxBladenPerRuimte: 40,
  maxCollectiesPerRuimte: 20,
  maxFormulierVelden: 20,
  maxItemsPerKnoop: 40,
  maxBodyBytes: 600_000,
} as const;

export type BouwerKleurVlak =
  | { soort: 'effen'; kleur: string }
  | { soort: 'verloop'; hoek: number; van: string; naar: string };

export type BouwerSchaduw = 'geen' | 'licht' | 'middel' | 'diep';
export type BouwerRandStijl = 'solid' | 'dashed' | 'dotted';
export type BouwerUitlijning = 'start' | 'midden' | 'eind' | 'uitgerekt';
export type BouwerVerdeling = 'start' | 'midden' | 'eind' | 'tussen';
export type BouwerTekstUitlijning = 'links' | 'midden' | 'rechts';
export type BouwerLettergewicht = 400 | 500 | 600 | 700 | 800;

export interface BouwerStijl {
  x?: number;
  y?: number;
  breedte?: number;
  hoogte?: number;
  z?: number;
  minHoogte?: number;
  indeling?: BouwerIndeling;
  kolommen?: number;
  gat?: number;
  uitlijning?: BouwerUitlijning;
  verdeling?: BouwerVerdeling;
  opvulling?: [number, number, number, number];
  marge?: [number, number, number, number];
  achtergrond?: string | BouwerKleurVlak;
  dekking?: number;
  kleur?: string;
  lettertype?: string;
  tekstgrootte?: number;
  lettergewicht?: BouwerLettergewicht;
  regelhoogte?: number;
  letterafstand?: number;
  tekstUitlijning?: BouwerTekstUitlijning;
  straal?: number;
  randBreedte?: number;
  randKleur?: string;
  randStijl?: BouwerRandStijl;
  schaduw?: BouwerSchaduw;
}

export type BouwerZweefStijl = Partial<
  Pick<BouwerStijl, 'achtergrond' | 'kleur' | 'randKleur' | 'schaduw' | 'dekking'>
> & {
  schaal?: number;
  verschuivingY?: number;
};

export interface BouwerAnimatie {
  soort: 'geen' | 'opkomen' | 'schuif_omhoog' | 'inzoomen' | 'zweef_puls';
  duurMs?: number;
  vertragingMs?: number;
}

export interface BouwerActie {
  soort: 'geen' | 'url' | 'blad' | 'anker' | 'portaal_dienst';
  doel: string;
  nieuwTabblad?: boolean;
}

export interface BouwerCmsKoppeling {
  collectieSlug: string;
  veld?: string;
  limiet?: number;
  sortering?: 'volgorde' | 'nieuwste';
}

export interface BouwerApparaatOverride {
  verborgen?: boolean;
  stijl?: Partial<BouwerStijl>;
}

export interface BouwerFormulierVeld {
  sleutel: string;
  label: string;
  soort: 'tekst' | 'email' | 'telefoon' | 'lang_tekst' | 'keuze';
  verplicht?: boolean;
  opties?: string[];
}

export interface BouwerZandbakInhoud {
  html: string;
  css: string;
  js: string;
  hoogte?: number;
  titel?: string;
}

export interface BouwerInhoudItem {
  id: string;
  titel: string;
  tekst?: string;
  prijs?: string;
  kenmerken?: string[];
  uitgelicht?: boolean;
  url?: string;
}

export interface BouwerKnoopInhoud {
  tekst?: string;
  kopNiveau?: 1 | 2 | 3 | 4;
  label?: string;
  prijs?: string;
  url?: string;
  alt?: string;
  vorm?: 'rechthoek' | 'cirkel' | 'pil' | 'golf';
  icoon?: string;
  items?: BouwerInhoudItem[];
  velden?: BouwerFormulierVeld[];
  knopTekst?: string;
  succesTekst?: string;
  zandbak?: BouwerZandbakInhoud;
  portaalBlokId?: string;
}

export interface BouwerKnoop {
  id: string;
  soort: BouwerKnoopSoort;
  naam?: string;
  vergrendeld?: boolean;
  verborgen?: boolean;
  stijl: BouwerStijl;
  zweefStijl?: BouwerZweefStijl;
  animatie?: BouwerAnimatie;
  actie?: BouwerActie;
  cmsKoppeling?: BouwerCmsKoppeling;
  perApparaat?: Partial<Record<BouwerApparaat, BouwerApparaatOverride>>;
  inhoud: BouwerKnoopInhoud;
  kinderen?: BouwerKnoop[];
}

export interface BladBoom {
  v: 1;
  achtergrond?: string | BouwerKleurVlak;
  maximaleBreedte?: number;
  wortels: BouwerKnoop[];
}

export interface SiteThema {
  primair: string;
  secundair: string;
  achtergrond: string;
  oppervlak: string;
  tekst: string;
  gedempt: string;
  kopFont: string;
  tekstFont: string;
  basisStraal: number;
  modus: 'licht' | 'donker';
}

export interface ContrastOordeel {
  ratio: number;
  aa: boolean;
  aaa: boolean;
  niveau: 'AAA' | 'AA' | 'ONVOLDOENDE';
}

const KNOOP_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
export const COLLECTIE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,62}$/;
export const RUIMTE_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const VELD_SLEUTEL_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const HEX_KLEUR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_KLEUR_RE = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;
const HSL_KLEUR_RE = /^hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;
const LETTERTYPE_RE = /^[a-zA-Z0-9\s,'"-]{1,100}$/;
const DATA_AFBEELDING_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const UTF8_ENCODER = new TextEncoder();

const klem = (n: number, min: number, max: number): number => Math.min(Math.max(n, min), max);
const eindig = (v: unknown, terug: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : terug);
const rondKlem = (v: unknown, min: number, max: number, terug: number): number =>
  Math.round(klem(eindig(v, terug), min, max));

let idTeller = 0;

/** Genereert een veilige knoop-ID conform ^[a-zA-Z0-9_-]{1,64}$. */
export function maakKnoopId(voorvoegsel = 'kn'): string {
  const schoonVoor = voorvoegsel.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'kn';
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') {
    return `${schoonVoor}-${c.randomUUID().slice(0, 8)}`;
  }
  idTeller = (idTeller + 1) % 1_000_000;
  return `${schoonVoor}-${Date.now().toString(36)}-${idTeller.toString(36)}`;
}

/** Schoont tekst door NUL- en stuurtekens te strippen (behoudt \n en \t voor rijke teksten). */
export function schoonTekst(s: unknown, maxLen: number = PAGINABOUWER_LIMIETEN.maxTekstLengte): string {
  if (typeof s !== 'string') return '';
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, Math.max(0, maxLen));
}

function breekUtf8OpBytes(tekst: string, maxBytes: number): string {
  if (!tekst || maxBytes <= 0) return '';
  if (UTF8_ENCODER.encode(tekst).length <= maxBytes) return tekst;
  let laag = 0;
  let hoog = tekst.length;
  while (laag < hoog) {
    const mid = Math.ceil((laag + hoog) / 2);
    if (UTF8_ENCODER.encode(tekst.slice(0, mid)).length <= maxBytes) laag = mid;
    else hoog = mid - 1;
  }
  if (laag > 0) {
    const code = tekst.charCodeAt(laag - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      laag -= 1;
    }
  }
  return tekst.slice(0, laag);
}

/** Strenge URL-validatie: alleen https/http, enkelvoudig relatieve /, #anker, mailto:, tel:, en veilige bitmap data:image. */
export function isVeiligeUrl(url: string, staRelatiefToe = true): boolean {
  if (typeof url !== 'string') return false;
  const t = url.trim();
  if (!t || t.length > 4096) return false;
  // Blokkeer stuurtekens / witruimte in schema-prefixen (zoals "java\tscript:")
  if (/[\u0000-\u001F\u007F]/.test(t)) return false;
  if (t.startsWith('#')) return t.length > 1 && !/\s/.test(t);
  if (t.startsWith('/')) {
    if (!staRelatiefToe) return false;
    // Weiger protocol-relatieve URL's (//evil.example) of backslash-ontwijking (/\)
    return !t.startsWith('//') && !t.startsWith('/\\');
  }
  const lager = t.toLowerCase();
  if (lager.startsWith('https://') || lager.startsWith('http://')) {
    try {
      const parsed = new URL(t);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }
  if (lager.startsWith('mailto:') || lager.startsWith('tel:')) {
    return t.length > (lager.startsWith('mailto:') ? 7 : 4) && !/[<>"'\s]/.test(t);
  }
  if (lager.startsWith('data:image/')) {
    return DATA_AFBEELDING_RE.test(t) && t.length <= 250_000;
  }
  return false;
}

/** Strenge kleurvalidatie: #RGB, #RRGGBB, #RRGGBBAA, rgb(...), rgba(...), hsl(...), hsla(...), of transparent. */
export function isVeiligeKleur(kleur: string): boolean {
  if (typeof kleur !== 'string') return false;
  const t = kleur.trim();
  if (!t || t.length > 64) return false;
  if (/[;{}\\()]*url\s*\(|expression\s*\(|[;{}]/i.test(t)) return false;
  if (t.toLowerCase() === 'transparent') return true;
  if (HEX_KLEUR_RE.test(t)) return true;
  if (RGB_KLEUR_RE.test(t)) {
    const nums = t.match(/\d+/g);
    if (!nums || nums.length < 3) return false;
    return Number(nums[0]) <= 255 && Number(nums[1]) <= 255 && Number(nums[2]) <= 255;
  }
  if (HSL_KLEUR_RE.test(t)) return true;
  return false;
}

function normaliseerKleurVlak(raw: unknown): string | BouwerKleurVlak | undefined {
  if (typeof raw === 'string') {
    const t = raw.trim();
    return isVeiligeKleur(t) ? t : undefined;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  if (o.soort === 'effen' && typeof o.kleur === 'string' && isVeiligeKleur(o.kleur)) {
    return { soort: 'effen', kleur: o.kleur.trim() };
  }
  if (
    o.soort === 'verloop'
    && typeof o.van === 'string' && isVeiligeKleur(o.van)
    && typeof o.naar === 'string' && isVeiligeKleur(o.naar)
  ) {
    return {
      soort: 'verloop',
      hoek: rondKlem(o.hoek, 0, 360, 135),
      van: o.van.trim(),
      naar: o.naar.trim(),
    };
  }
  return undefined;
}

function normaliseerVierZijden(raw: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  return [
    rondKlem(raw[0], -200, 400, 0),
    rondKlem(raw[1], -200, 400, 0),
    rondKlem(raw[2], -200, 400, 0),
    rondKlem(raw[3], -200, 400, 0),
  ];
}

function normaliseerLettertype(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const t = raw.trim();
  if (!t || !LETTERTYPE_RE.test(t)) return undefined;
  if (/url\(|expression|[;{}<>]/i.test(t)) return undefined;
  return t;
}

const GELDIGE_INDELINGEN = new Set<string>(PAGINABOUWER_INDELINGEN);
const GELDIGE_UITLIJNING = new Set<string>(['start', 'midden', 'eind', 'uitgerekt']);
const GELDIGE_VERDELING = new Set<string>(['start', 'midden', 'eind', 'tussen']);
const GELDIGE_TEKST_UITLIJNING = new Set<string>(['links', 'midden', 'rechts']);
const GELDIGE_LETTERGEWICHTEN = new Set<number>([400, 500, 600, 700, 800]);
const GELDIGE_RAND_STIJLEN = new Set<string>(['solid', 'dashed', 'dotted']);
const GELDIGE_SCHADUWEN = new Set<string>(['geen', 'licht', 'middel', 'diep']);

export function normaliseerStijl(raw: unknown): BouwerStijl {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const uit: BouwerStijl = {};

  if (typeof o.x === 'number' && Number.isFinite(o.x)) uit.x = rondKlem(o.x, -4000, 12000, 0);
  if (typeof o.y === 'number' && Number.isFinite(o.y)) uit.y = rondKlem(o.y, -4000, 12000, 0);
  if (typeof o.breedte === 'number' && Number.isFinite(o.breedte)) uit.breedte = rondKlem(o.breedte, 16, 4000, 200);
  if (typeof o.hoogte === 'number' && Number.isFinite(o.hoogte)) uit.hoogte = rondKlem(o.hoogte, 16, 4000, 60);
  if (typeof o.z === 'number' && Number.isFinite(o.z)) uit.z = rondKlem(o.z, 0, 9999, 1);
  if (typeof o.minHoogte === 'number' && Number.isFinite(o.minHoogte)) uit.minHoogte = rondKlem(o.minHoogte, 16, 4000, 60);

  if (typeof o.indeling === 'string' && GELDIGE_INDELINGEN.has(o.indeling)) {
    uit.indeling = o.indeling as BouwerIndeling;
  }
  if (typeof o.kolommen === 'number' && Number.isFinite(o.kolommen)) uit.kolommen = rondKlem(o.kolommen, 1, 12, 3);
  if (typeof o.gat === 'number' && Number.isFinite(o.gat)) uit.gat = rondKlem(o.gat, 0, 120, 16);
  if (typeof o.uitlijning === 'string' && GELDIGE_UITLIJNING.has(o.uitlijning)) {
    uit.uitlijning = o.uitlijning as BouwerUitlijning;
  }
  if (typeof o.verdeling === 'string' && GELDIGE_VERDELING.has(o.verdeling)) {
    uit.verdeling = o.verdeling as BouwerVerdeling;
  }

  const opvulling = normaliseerVierZijden(o.opvulling);
  if (opvulling) uit.opvulling = opvulling;
  const marge = normaliseerVierZijden(o.marge);
  if (marge) uit.marge = marge;

  const achtergrond = normaliseerKleurVlak(o.achtergrond);
  if (achtergrond !== undefined) uit.achtergrond = achtergrond;

  if (typeof o.dekking === 'number' && Number.isFinite(o.dekking)) {
    uit.dekking = Math.round(klem(o.dekking, 0, 1) * 100) / 100;
  }
  if (typeof o.kleur === 'string' && isVeiligeKleur(o.kleur)) uit.kleur = o.kleur.trim();
  const lt = normaliseerLettertype(o.lettertype);
  if (lt) uit.lettertype = lt;
  if (typeof o.tekstgrootte === 'number' && Number.isFinite(o.tekstgrootte)) {
    uit.tekstgrootte = rondKlem(o.tekstgrootte, 10, 120, 16);
  }
  if (typeof o.lettergewicht === 'number' && GELDIGE_LETTERGEWICHTEN.has(o.lettergewicht)) {
    uit.lettergewicht = o.lettergewicht as BouwerLettergewicht;
  }
  if (typeof o.regelhoogte === 'number' && Number.isFinite(o.regelhoogte)) {
    uit.regelhoogte = Math.round(klem(o.regelhoogte, 0.9, 3) * 100) / 100;
  }
  if (typeof o.letterafstand === 'number' && Number.isFinite(o.letterafstand)) {
    uit.letterafstand = Math.round(klem(o.letterafstand, -4, 24) * 10) / 10;
  }
  if (typeof o.tekstUitlijning === 'string' && GELDIGE_TEKST_UITLIJNING.has(o.tekstUitlijning)) {
    uit.tekstUitlijning = o.tekstUitlijning as BouwerTekstUitlijning;
  }

  if (typeof o.straal === 'number' && Number.isFinite(o.straal)) uit.straal = rondKlem(o.straal, 0, 200, 8);
  if (typeof o.randBreedte === 'number' && Number.isFinite(o.randBreedte)) uit.randBreedte = rondKlem(o.randBreedte, 0, 24, 1);
  if (typeof o.randKleur === 'string' && isVeiligeKleur(o.randKleur)) uit.randKleur = o.randKleur.trim();
  if (typeof o.randStijl === 'string' && GELDIGE_RAND_STIJLEN.has(o.randStijl)) {
    uit.randStijl = o.randStijl as BouwerRandStijl;
  }
  if (typeof o.schaduw === 'string' && GELDIGE_SCHADUWEN.has(o.schaduw)) {
    uit.schaduw = o.schaduw as BouwerSchaduw;
  }

  return uit;
}

function normaliseerZweefStijl(raw: unknown): BouwerZweefStijl | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const uit: BouwerZweefStijl = {};
  const achtergrond = normaliseerKleurVlak(o.achtergrond);
  if (achtergrond !== undefined) uit.achtergrond = achtergrond;
  if (typeof o.kleur === 'string' && isVeiligeKleur(o.kleur)) uit.kleur = o.kleur.trim();
  if (typeof o.randKleur === 'string' && isVeiligeKleur(o.randKleur)) uit.randKleur = o.randKleur.trim();
  if (typeof o.schaduw === 'string' && GELDIGE_SCHADUWEN.has(o.schaduw)) uit.schaduw = o.schaduw as BouwerSchaduw;
  if (typeof o.dekking === 'number' && Number.isFinite(o.dekking)) {
    uit.dekking = Math.round(klem(o.dekking, 0, 1) * 100) / 100;
  }
  if (typeof o.schaal === 'number' && Number.isFinite(o.schaal)) {
    uit.schaal = Math.round(klem(o.schaal, 0.85, 1.2) * 100) / 100;
  }
  if (typeof o.verschuivingY === 'number' && Number.isFinite(o.verschuivingY)) {
    uit.verschuivingY = rondKlem(o.verschuivingY, -24, 24, 0);
  }
  return Object.keys(uit).length ? uit : undefined;
}

const GELDIGE_ANIMATIES = new Set<string>(['geen', 'opkomen', 'schuif_omhoog', 'inzoomen', 'zweef_puls']);
function normaliseerAnimatie(raw: unknown): BouwerAnimatie | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.soort !== 'string' || !GELDIGE_ANIMATIES.has(o.soort)) return undefined;
  const uit: BouwerAnimatie = { soort: o.soort as BouwerAnimatie['soort'] };
  if (typeof o.duurMs === 'number' && Number.isFinite(o.duurMs)) uit.duurMs = rondKlem(o.duurMs, 80, 3000, 360);
  if (typeof o.vertragingMs === 'number' && Number.isFinite(o.vertragingMs)) {
    uit.vertragingMs = rondKlem(o.vertragingMs, 0, 3000, 0);
  }
  return uit;
}

const GELDIGE_ACTIES = new Set<string>(['geen', 'url', 'blad', 'anker', 'portaal_dienst']);
function normaliseerActie(raw: unknown): BouwerActie | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.soort !== 'string' || !GELDIGE_ACTIES.has(o.soort)) return undefined;
  const doelRaw = schoonTekst(o.doel, 2048);
  if (o.soort === 'geen') return { soort: 'geen', doel: '' };
  if (o.soort === 'url') {
    if (!isVeiligeUrl(doelRaw, true)) return undefined;
    return { soort: 'url', doel: doelRaw, ...(o.nieuwTabblad === true ? { nieuwTabblad: true } : {}) };
  }
  if (o.soort === 'blad') {
    const slug = doelRaw.replace(/^\/+/, '').toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) return undefined;
    return { soort: 'blad', doel: slug };
  }
  if (o.soort === 'anker') {
    const anker = doelRaw.startsWith('#') ? doelRaw : `#${doelRaw}`;
    if (!/^#[a-zA-Z0-9_-]{1,64}$/.test(anker)) return undefined;
    return { soort: 'anker', doel: anker };
  }
  // portaal_dienst
  if (!/^[a-z0-9:/_-]{1,80}$/i.test(doelRaw)) return undefined;
  return { soort: 'portaal_dienst', doel: doelRaw };
}

function normaliseerCmsKoppeling(raw: unknown): BouwerCmsKoppeling | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.collectieSlug !== 'string') return undefined;
  const slug = o.collectieSlug.trim().toLowerCase();
  if (!COLLECTIE_SLUG_RE.test(slug)) return undefined;
  const uit: BouwerCmsKoppeling = { collectieSlug: slug };
  if (typeof o.veld === 'string' && VELD_SLEUTEL_RE.test(o.veld.trim())) uit.veld = o.veld.trim();
  if (typeof o.limiet === 'number' && Number.isFinite(o.limiet)) uit.limiet = rondKlem(o.limiet, 1, 50, 12);
  if (o.sortering === 'volgorde' || o.sortering === 'nieuwste') uit.sortering = o.sortering;
  return uit;
}

const GELDIGE_VELD_SOORTEN = new Set<string>(['tekst', 'email', 'telefoon', 'lang_tekst', 'keuze']);
function normaliseerFormulierVelden(raw: unknown): BouwerFormulierVeld[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const uit: BouwerFormulierVeld[] = [];
  const gezien = new Set<string>();
  for (const item of raw) {
    if (uit.length >= PAGINABOUWER_LIMIETEN.maxFormulierVelden) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const sleutel = schoonTekst(o.sleutel, 40).replace(/[^a-zA-Z0-9_-]/g, '');
    const label = schoonTekst(o.label, 120);
    if (!sleutel || !label || gezien.has(sleutel)) continue;
    gezien.add(sleutel);
    const soort = typeof o.soort === 'string' && GELDIGE_VELD_SOORTEN.has(o.soort)
      ? (o.soort as BouwerFormulierVeld['soort'])
      : 'tekst';
    const veld: BouwerFormulierVeld = { sleutel, label, soort };
    if (o.verplicht === true) veld.verplicht = true;
    if (soort === 'keuze' && Array.isArray(o.opties)) {
      const opties = o.opties
        .map((x) => schoonTekst(x, 80))
        .filter(Boolean)
        .slice(0, 20);
      if (opties.length) veld.opties = opties;
    }
    uit.push(veld);
  }
  return uit;
}

function normaliseerInhoudItems(raw: unknown): BouwerInhoudItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const uit: BouwerInhoudItem[] = [];
  for (let i = 0; i < raw.length && uit.length < PAGINABOUWER_LIMIETEN.maxItemsPerKnoop; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === 'string' && KNOOP_ID_RE.test(o.id) ? o.id : `item-${i + 1}`;
    const titel = schoonTekst(o.titel, 240);
    if (!titel) continue;
    const schoon: BouwerInhoudItem = { id, titel };
    const tekst = schoonTekst(o.tekst, 2000);
    if (tekst) schoon.tekst = tekst;
    const prijs = schoonTekst(o.prijs, 80);
    if (prijs) schoon.prijs = prijs;
    if (Array.isArray(o.kenmerken)) {
      const kenmerken = o.kenmerken.map((k) => schoonTekst(k, 160)).filter(Boolean).slice(0, 16);
      if (kenmerken.length) schoon.kenmerken = kenmerken;
    }
    if (o.uitgelicht === true) schoon.uitgelicht = true;
    if (typeof o.url === 'string' && isVeiligeUrl(o.url, true)) schoon.url = o.url.trim();
    uit.push(schoon);
  }
  return uit;
}

function normaliseerZandbakInhoud(raw: unknown): BouwerZandbakInhoud | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const html = breekUtf8OpBytes(
    typeof o.html === 'string' ? o.html.replace(/\u0000/g, '') : '',
    PAGINABOUWER_LIMIETEN.maxZandbakHtmlBytes,
  );
  const css = breekUtf8OpBytes(
    typeof o.css === 'string' ? o.css.replace(/\u0000/g, '') : '',
    PAGINABOUWER_LIMIETEN.maxZandbakCssBytes,
  );
  const js = breekUtf8OpBytes(
    typeof o.js === 'string' ? o.js.replace(/\u0000/g, '') : '',
    PAGINABOUWER_LIMIETEN.maxZandbakJsBytes,
  );
  const uit: BouwerZandbakInhoud = { html, css, js };
  if (typeof o.hoogte === 'number' && Number.isFinite(o.hoogte)) {
    uit.hoogte = rondKlem(o.hoogte, 120, 1600, 320);
  }
  const titel = schoonTekst(o.titel, 120);
  if (titel) uit.titel = titel;
  return uit;
}

const GELDIGE_VORMEN = new Set<string>(['rechthoek', 'cirkel', 'pil', 'golf']);
function normaliseerInhoud(raw: unknown, soort: BouwerKnoopSoort): BouwerKnoopInhoud {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const uit: BouwerKnoopInhoud = {};

  if (typeof o.tekst === 'string') uit.tekst = schoonTekst(o.tekst, PAGINABOUWER_LIMIETEN.maxTekstLengte);
  if (o.kopNiveau === 1 || o.kopNiveau === 2 || o.kopNiveau === 3 || o.kopNiveau === 4) {
    uit.kopNiveau = o.kopNiveau;
  }
  if (typeof o.label === 'string') {
    const label = schoonTekst(o.label, 240);
    if (label) uit.label = label;
  }
  if (typeof o.prijs === 'string') {
    const prijs = schoonTekst(o.prijs, 80);
    if (prijs) uit.prijs = prijs;
  }
  if (typeof o.url === 'string' && isVeiligeUrl(o.url, true)) {
    uit.url = o.url.trim();
  }
  if (typeof o.alt === 'string') {
    const alt = schoonTekst(o.alt, 400);
    if (alt) uit.alt = alt;
  }
  if (typeof o.vorm === 'string' && GELDIGE_VORMEN.has(o.vorm)) {
    uit.vorm = o.vorm as BouwerKnoopInhoud['vorm'];
  }
  if (typeof o.icoon === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(o.icoon.trim())) {
    uit.icoon = o.icoon.trim();
  }
  const items = normaliseerInhoudItems(o.items);
  if (items) uit.items = items;
  const velden = normaliseerFormulierVelden(o.velden);
  if (velden) uit.velden = velden;
  if (typeof o.knopTekst === 'string') {
    const kt = schoonTekst(o.knopTekst, 120);
    if (kt) uit.knopTekst = kt;
  }
  if (typeof o.succesTekst === 'string') {
    const st = schoonTekst(o.succesTekst, 300);
    if (st) uit.succesTekst = st;
  }
  if (soort === 'zandbak') {
    uit.zandbak = normaliseerZandbakInhoud(o.zandbak) ?? { html: '', css: '', js: '', hoogte: 280 };
  } else if (o.zandbak !== undefined) {
    const zb = normaliseerZandbakInhoud(o.zandbak);
    if (zb) uit.zandbak = zb;
  }
  if (typeof o.portaalBlokId === 'string' && /^[a-zA-Z0-9:_./-]{1,120}$/.test(o.portaalBlokId.trim())) {
    uit.portaalBlokId = o.portaalBlokId.trim();
  }

  return uit;
}

function normaliseerPerApparaat(
  raw: unknown,
): Partial<Record<BouwerApparaat, BouwerApparaatOverride>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const uit: Partial<Record<BouwerApparaat, BouwerApparaatOverride>> = {};
  for (const app of PAGINABOUWER_APPARATEN) {
    const sub = o[app];
    if (!sub || typeof sub !== 'object' || Array.isArray(sub)) continue;
    const s = sub as Record<string, unknown>;
    const ov: BouwerApparaatOverride = {};
    if (s.verborgen === true) ov.verborgen = true;
    if (s.verborgen === false) ov.verborgen = false;
    if (s.stijl && typeof s.stijl === 'object' && !Array.isArray(s.stijl)) {
      const stijl = normaliseerStijl(s.stijl);
      if (Object.keys(stijl).length) ov.stijl = stijl;
    }
    if (ov.verborgen !== undefined || ov.stijl) uit[app] = ov;
  }
  return Object.keys(uit).length ? uit : undefined;
}

const GELDIGE_SOORTEN = new Set<string>(PAGINABOUWER_KNOOP_SOORTEN);

function normaliseerKnoopRecursief(
  raw: unknown,
  diepte: number,
  teller: { aantal: number },
  gezienIds: Set<string>,
): BouwerKnoop | null {
  if (diepte > PAGINABOUWER_LIMIETEN.maxDiepte) return null;
  if (teller.aantal >= PAGINABOUWER_LIMIETEN.maxKnopenPerBlad) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const o = raw as Record<string, unknown>;
  if (typeof o.soort !== 'string' || !GELDIGE_SOORTEN.has(o.soort)) return null;
  const soort = o.soort as BouwerKnoopSoort;

  let id = typeof o.id === 'string' && KNOOP_ID_RE.test(o.id) ? o.id : maakKnoopId(soort.slice(0, 4));
  while (gezienIds.has(id)) {
    id = maakKnoopId(soort.slice(0, 4));
  }
  gezienIds.add(id);
  teller.aantal += 1;

  const knoop: BouwerKnoop = {
    id,
    soort,
    stijl: normaliseerStijl(o.stijl),
    inhoud: normaliseerInhoud(o.inhoud, soort),
  };

  const naam = schoonTekst(o.naam, 80);
  if (naam) knoop.naam = naam;
  if (o.vergrendeld === true) knoop.vergrendeld = true;
  if (o.verborgen === true) knoop.verborgen = true;

  const zweefStijl = normaliseerZweefStijl(o.zweefStijl);
  if (zweefStijl) knoop.zweefStijl = zweefStijl;

  const animatie = normaliseerAnimatie(o.animatie);
  if (animatie) knoop.animatie = animatie;

  const actie = normaliseerActie(o.actie);
  if (actie) knoop.actie = actie;

  const cmsKoppeling = normaliseerCmsKoppeling(o.cmsKoppeling);
  if (cmsKoppeling) knoop.cmsKoppeling = cmsKoppeling;

  const perApparaat = normaliseerPerApparaat(o.perApparaat);
  if (perApparaat) knoop.perApparaat = perApparaat;

  if (Array.isArray(o.kinderen) && diepte < PAGINABOUWER_LIMIETEN.maxDiepte) {
    const kinderen: BouwerKnoop[] = [];
    for (const kindRaw of o.kinderen) {
      if (teller.aantal >= PAGINABOUWER_LIMIETEN.maxKnopenPerBlad) break;
      const kind = normaliseerKnoopRecursief(kindRaw, diepte + 1, teller, gezienIds);
      if (kind) kinderen.push(kind);
    }
    if (kinderen.length) knoop.kinderen = kinderen;
  }

  return knoop;
}

/** Normaliseert en saneert een volledige paginaboom (idempotent). */
export function normaliseerBladBoom(raw: unknown): BladBoom {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const teller = { aantal: 0 };
  const gezienIds = new Set<string>();
  const wortels: BouwerKnoop[] = [];
  if (Array.isArray(o.wortels)) {
    for (const w of o.wortels) {
      if (teller.aantal >= PAGINABOUWER_LIMIETEN.maxKnopenPerBlad) break;
      const knoop = normaliseerKnoopRecursief(w, 1, teller, gezienIds);
      if (knoop) wortels.push(knoop);
    }
  }
  const uit: BladBoom = {
    v: PAGINABOUWER_BOOM_VERSIE,
    maximaleBreedte: rondKlem(o.maximaleBreedte, 320, 2400, 1200),
    wortels,
  };
  const achtergrond = normaliseerKleurVlak(o.achtergrond);
  if (achtergrond !== undefined) uit.achtergrond = achtergrond;
  return uit;
}

export function standaardBladBoom(): BladBoom {
  return {
    v: PAGINABOUWER_BOOM_VERSIE,
    maximaleBreedte: 1200,
    achtergrond: '#ffffff',
    wortels: [],
  };
}

export function standaardSiteThema(): SiteThema {
  return {
    primair: '#2563eb',
    secundair: '#0ea5e9',
    achtergrond: '#ffffff',
    oppervlak: '#f8fafc',
    tekst: '#0f172a',
    gedempt: '#475569',
    kopFont: 'Inter, system-ui, -apple-system, sans-serif',
    tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
    basisStraal: 12,
    modus: 'licht',
  };
}

/** Normaliseert een site-thema naar veilige kleuren, lettertypes en grenzen. */
export function normaliseerSiteThema(raw: unknown): SiteThema {
  const std = standaardSiteThema();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return std;
  const o = raw as Record<string, unknown>;
  const modus = o.modus === 'donker' ? 'donker' : 'licht';
  const donkerStandaard = modus === 'donker';
  const kleurOf = (val: unknown, fallback: string): string =>
    typeof val === 'string' && isVeiligeKleur(val) ? val.trim() : fallback;
  return {
    primair: kleurOf(o.primair, std.primair),
    secundair: kleurOf(o.secundair, std.secundair),
    achtergrond: kleurOf(o.achtergrond, donkerStandaard ? '#0f172a' : std.achtergrond),
    oppervlak: kleurOf(o.oppervlak, donkerStandaard ? '#1e293b' : std.oppervlak),
    tekst: kleurOf(o.tekst, donkerStandaard ? '#f8fafc' : std.tekst),
    gedempt: kleurOf(o.gedempt, donkerStandaard ? '#cbd5e1' : std.gedempt),
    kopFont: normaliseerLettertype(o.kopFont) ?? std.kopFont,
    tekstFont: normaliseerLettertype(o.tekstFont) ?? std.tekstFont,
    basisStraal: rondKlem(o.basisStraal, 0, 32, std.basisStraal),
    modus,
  };
}

/** Diepe kloon van een BladBoom zonder mutatie van het origineel. */
export function kloonBladBoom(boom: BladBoom): BladBoom {
  return JSON.parse(JSON.stringify(boom)) as BladBoom;
}

/** Zoekt een knoop op id in de boom. */
export function vindKnoop(boom: BladBoom, knoopId: string): BouwerKnoop | null {
  const stapel: BouwerKnoop[] = [...boom.wortels];
  while (stapel.length) {
    const k = stapel.shift()!;
    if (k.id === knoopId) return k;
    if (k.kinderen?.length) stapel.unshift(...k.kinderen);
  }
  return null;
}

/** Telt alle knopen in een boom. */
export function telKnopen(boom: BladBoom): number {
  let n = 0;
  const stapel: BouwerKnoop[] = [...boom.wortels];
  while (stapel.length) {
    const k = stapel.shift()!;
    n += 1;
    if (k.kinderen?.length) stapel.push(...k.kinderen);
  }
  return n;
}

// ---------- WCAG 2.x contrastberekening ----------

interface RgbKleur {
  r: number;
  g: number;
  b: number;
  a: number;
}

function hslNaarRgb(h: number, s: number, l: number): [number, number, number] {
  const sn = klem(s, 0, 100) / 100;
  const ln = klem(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0, g1 = 0, b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = ln - c / 2;
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function ontleedKleur(kleur: string): RgbKleur | null {
  if (typeof kleur !== 'string') return null;
  const t = kleur.trim();
  if (!isVeiligeKleur(t)) return null;
  if (t.toLowerCase() === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (t.startsWith('#')) {
    const hex = t.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(t);
  if (rgbMatch) {
    return {
      r: klem(Number(rgbMatch[1]), 0, 255),
      g: klem(Number(rgbMatch[2]), 0, 255),
      b: klem(Number(rgbMatch[3]), 0, 255),
      a: rgbMatch[4] !== undefined ? klem(Number(rgbMatch[4]), 0, 1) : 1,
    };
  }
  const hslMatch = /^hsla?\(\s*(\d+)(?:deg)?\s*,\s*(\d+)%\s*,\s*(\d+)%(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(t);
  if (hslMatch) {
    const [r, g, b] = hslNaarRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
    return {
      r,
      g,
      b,
      a: hslMatch[4] !== undefined ? klem(Number(hslMatch[4]), 0, 1) : 1,
    };
  }
  return null;
}

function relatieveLuminantie(r: number, g: number, b: number): number {
  const kanaal = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanaal(r) + 0.7152 * kanaal(g) + 0.0722 * kanaal(b);
}

/** Berekent de WCAG 2.x contrastverhouding tussen voorgrond- en achtergrondkleur (1..21), of null bij ongeldige kleur. */
export function berekenWcagContrast(voorHex: string, achterHex: string): number | null {
  const achter = ontleedKleur(achterHex);
  const voor = ontleedKleur(voorHex);
  if (!achter || !voor) return null;

  // Compositing van eventuele alfa op achtergrond (en achter op wit bij transparantie)
  const bgR = achter.a < 1 ? achter.r * achter.a + 255 * (1 - achter.a) : achter.r;
  const bgG = achter.a < 1 ? achter.g * achter.a + 255 * (1 - achter.a) : achter.g;
  const bgB = achter.a < 1 ? achter.b * achter.a + 255 * (1 - achter.a) : achter.b;

  const fgR = voor.a < 1 ? voor.r * voor.a + bgR * (1 - voor.a) : voor.r;
  const fgG = voor.a < 1 ? voor.g * voor.a + bgG * (1 - voor.a) : voor.g;
  const fgB = voor.a < 1 ? voor.b * voor.a + bgB * (1 - voor.a) : voor.b;

  const l1 = relatieveLuminantie(fgR, fgG, fgB);
  const l2 = relatieveLuminantie(bgR, bgG, bgB);
  const licht = Math.max(l1, l2);
  const donker = Math.min(l1, l2);
  return Math.round(((licht + 0.05) / (donker + 0.05)) * 100) / 100;
}

/** Geeft een WCAG AA/AAA-oordeel voor normale (4.5/7) of grote tekst (3/4.5). */
export function contrastOordeel(ratio: number, grootTekst = false): ContrastOordeel {
  const veiligRatio = Number.isFinite(ratio) ? Math.max(1, Math.round(ratio * 100) / 100) : 1;
  const drempelAa = grootTekst ? 3 : 4.5;
  const drempelAaa = grootTekst ? 4.5 : 7;
  const aa = veiligRatio >= drempelAa;
  const aaa = veiligRatio >= drempelAaa;
  return {
    ratio: veiligRatio,
    aa,
    aaa,
    niveau: aaa ? 'AAA' : aa ? 'AA' : 'ONVOLDOENDE',
  };
}
