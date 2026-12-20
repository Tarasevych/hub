// SITEBOUWER-008 — глобальна дизайн-система «Бренд» (MerkSysteemTokens):
// розширена палітра (2 основні + 3 похідні з розблокуванням + 4 акцентні + збережені кольори),
// живий розрахунок контрасту WCAG 2.2 AA/AAA та автовиправлення в 1 клік, 9 токенів типографіки з каскадом,
// фірмові пресети кнопок (4 стани × 6 секцій), полів-контейнерів та ліній/роздільників.
// Pure module (без node:*, без DOM, без Array.at, без String.replaceAll, без імпорту vlaggen).
import {
  isVeiligeKleur,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';

export const TYPOGRAFIE_TOKENS_VOLGORDE = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p1', 'p2', 'p3'] as const;
export type TypografieTokenId = (typeof TYPOGRAFIE_TOKENS_VOLGORDE)[number];

export type TekstTransformSoort = 'none' | 'uppercase' | 'lowercase' | 'capitalize';

export interface TypografieTokenDef {
  id: TypografieTokenId;
  naam: { uk: string; nl: string };
  lettertype: string;
  groottePx: number;
  grootteCqw: number;
  gewicht: 400 | 500 | 600 | 700 | 800;
  regelhoogte: number;
  letterAfstandPx: number;
  tekstTransform: TekstTransformSoort;
}

export type MerkTypografieSchaal = Record<TypografieTokenId, TypografieTokenDef>;

export interface MerkAfgeleideKleur {
  kleur: string;
  ontgrendeld?: boolean;
}

export interface MerkPalet {
  primair1: string;
  primair2: string;
  afgeleidLicht: MerkAfgeleideKleur;
  afgeleidZacht: MerkAfgeleideKleur;
  afgeleidDonker: MerkAfgeleideKleur;
  accent1: string;
  accent2: string;
  accent3: string;
  accent4: string;
  aangepasteKleuren: string[];
  achtergrond: string;
  oppervlak: string;
  tekst: string;
  gedempt: string;
  rand: string;
}

export type ContrastNiveau = 'AAA' | 'AA' | 'AA_GROOT' | 'FAAL';

export interface MerkContrastEvaluatie {
  ratio: number;
  afgerond: number;
  aaNormaal: boolean;
  aaaNormaal: boolean;
  aaGroot: boolean;
  aaaGroot: boolean;
  geldig: boolean;
  niveau: ContrastNiveau;
  label: { uk: string; nl: string };
}

export const KNOP_PRESET_IDS = ['primair', 'secundair', 'tertiair'] as const;
export type KnopPresetId = (typeof KNOP_PRESET_IDS)[number];

export const KNOP_STATEN = ['standaard', 'zweven', 'actief', 'uitgeschakeld'] as const;
export type KnopStaatNaam = (typeof KNOP_STATEN)[number];

export const KNOP_INDELINGEN = ['tekst', 'tekst_en_icoon', 'icoon'] as const;
export type KnopIndelingModus = (typeof KNOP_INDELINGEN)[number];

export interface KnopStaatStijl {
  vulling: {
    achtergrond: string;
    tekstKleur: string;
    verloop?: string;
    doorzichtigheid?: number;
  };
  rand: {
    kleur: string;
    diktePx: number;
    stijl: 'solid' | 'dashed' | 'none';
  };
  hoeken: {
    straalPx: number;
  };
  schaduw: {
    soort: 'geen' | 'zacht' | 'sterk';
    waarde?: string;
  };
  afstand: {
    paddingY: number;
    paddingX: number;
    gapPx: number;
    minHoogtePx: number;
  };
  indeling: KnopIndelingModus;
}

export interface KnopPresetStijl {
  id: KnopPresetId;
  naam: { uk: string; nl: string };
  staten: Record<KnopStaatNaam, KnopStaatStijl>;
}

export interface VeldPresetStijl {
  id: string;
  naam: { uk: string; nl: string };
  achtergrond: string;
  tekstKleur: string;
  randKleur: string;
  randDiktePx: number;
  straalPx: number;
  paddingPx: number;
  schaduw: 'geen' | 'zacht' | 'sterk';
  achtergrondBlurPx?: number;
}

export interface LijnPresetStijl {
  id: string;
  naam: { uk: string; nl: string };
  kleur: string;
  diktePx: number;
  stijl: 'solid' | 'dashed' | 'dotted';
  straalPx: number;
  breedtePct: number;
}

export interface MerkSysteemTokens {
  schema: 2;
  merkId: string;
  naam: string;
  palet: MerkPalet;
  typografie: MerkTypografieSchaal;
  knopPresets: Record<KnopPresetId, KnopPresetStijl>;
  veldPresets: VeldPresetStijl[];
  lijnPresets: LijnPresetStijl[];
}

interface RgbaKleur {
  r: number;
  g: number;
  b: number;
  a: number;
}

const MAX_AANGEPASTE_KLEUREN = 48;
const REFERENTIE_BREEDTE_PX = 1280;

function parseerKleur(raw: string): RgbaKleur | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.toLowerCase() === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1];
    return {
      r: parseInt(h[0] + h[0], 16),
      g: parseInt(h[1] + h[1], 16),
      b: parseInt(h[2] + h[2], 16),
      a: 1,
    };
  }

  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const h = m6[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: 1,
    };
  }

  const m8 = /^#([0-9a-f]{8})$/i.exec(s);
  if (m8) {
    const h = m8[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: Math.max(0, Math.min(1, parseInt(h.slice(6, 8), 16) / 255)),
    };
  }

  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i.exec(s);
  if (rgb) {
    return {
      r: Math.max(0, Math.min(255, Number(rgb[1]))),
      g: Math.max(0, Math.min(255, Number(rgb[2]))),
      b: Math.max(0, Math.min(255, Number(rgb[3]))),
      a: rgb[4] !== undefined ? Math.max(0, Math.min(1, Number(rgb[4]))) : 1,
    };
  }

  return null;
}

function rgbNaarHex(r: number, g: number, b: number): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

function mengKleuren(kleurA: string, kleurB: string, aandeelB: number): string {
  const a = parseerKleur(kleurA) ?? { r: 15, g: 118, b: 110, a: 1 };
  const b = parseerKleur(kleurB) ?? { r: 255, g: 255, b: 255, a: 1 };
  const t = Math.max(0, Math.min(1, aandeelB));
  return rgbNaarHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t,
  );
}

function relatieveLuminantie(r: number, g: number, b: number): number {
  const kanaal = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * kanaal(r) + 0.7152 * kanaal(g) + 0.0722 * kanaal(b);
}

function mengVoorgrondOpAchtergrond(fg: RgbaKleur, bg: RgbaKleur): [number, number, number] {
  if (fg.a >= 0.999) return [fg.r, fg.g, fg.b];
  const a = fg.a;
  return [
    fg.r * a + bg.r * (1 - a),
    fg.g * a + bg.g * (1 - a),
    fg.b * a + bg.b * (1 - a),
  ];
}

/** Обчислює точний коефіцієнт контрасту WCAG 2.2 (від 1.0 до 21.0) між двома кольорами. */
export function berekenMerkContrast(voorgrond: string, achtergrond: string): number {
  const fg = parseerKleur(voorgrond);
  const bg = parseerKleur(achtergrond);
  if (!fg || !bg) return 1;
  const effBg: RgbaKleur = bg.a < 0.999
    ? {
        r: bg.r * bg.a + 255 * (1 - bg.a),
        g: bg.g * bg.a + 255 * (1 - bg.a),
        b: bg.b * bg.a + 255 * (1 - bg.a),
        a: 1,
      }
    : bg;
  const [fr, fgG, fb] = mengVoorgrondOpAchtergrond(fg, effBg);
  const l1 = relatieveLuminantie(fr, fgG, fb);
  const l2 = relatieveLuminantie(effBg.r, effBg.g, effBg.b);
  const licht = Math.max(l1, l2);
  const donker = Math.min(l1, l2);
  return (licht + 0.05) / (donker + 0.05);
}

/** Оцінює пару кольорів за рівнями WCAG 2.2 (AA >= 4.5, AAA >= 7.0, великий текст / UI >= 3.0). */
export function evalueerMerkContrast(
  voorgrond: string,
  achtergrond: string,
  grootTekstOfUi = false,
): MerkContrastEvaluatie {
  const ratio = berekenMerkContrast(voorgrond, achtergrond);
  const afgerond = Math.round(ratio * 100) / 100;
  const aaNormaal = ratio >= 4.5;
  const aaaNormaal = ratio >= 7.0;
  const aaGroot = ratio >= 3.0;
  const aaaGroot = ratio >= 4.5;
  const geldig = grootTekstOfUi ? aaGroot : aaNormaal;
  const niveau: ContrastNiveau = aaaNormaal
    ? 'AAA'
    : aaNormaal
      ? 'AA'
      : aaGroot
        ? 'AA_GROOT'
        : 'FAAL';

  const label = niveau === 'AAA'
    ? { uk: `AAA (${afgerond}:1)`, nl: `AAA (${afgerond}:1)` }
    : niveau === 'AA'
      ? { uk: `AA (${afgerond}:1)`, nl: `AA (${afgerond}:1)` }
      : niveau === 'AA_GROOT'
        ? { uk: `Лише великий текст (${afgerond}:1)`, nl: `Alleen grote tekst (${afgerond}:1)` }
        : { uk: `Занизький контраст (${afgerond}:1)`, nl: `Te laag contrast (${afgerond}:1)` };

  return {
    ratio,
    afgerond,
    aaNormaal,
    aaaNormaal,
    aaGroot,
    aaaGroot,
    geldig,
    niveau,
    label,
  };
}

/** Автовиправлення контрастної пари в 1 клік зі збереженням тону переднього плану. */
export function herstelKleurContrastEenKlik(
  voorgrond: string,
  achtergrond: string,
  doelRatio = 4.5,
): { voorgrond: string; achtergrond: string; ratio: number; hersteld: boolean } {
  const veiligDoel = Math.max(3.0, Math.min(18.0, Number(doelRatio) || 4.5));
  const huidigRatio = berekenMerkContrast(voorgrond, achtergrond);
  if (huidigRatio >= veiligDoel) {
    return { voorgrond, achtergrond, ratio: huidigRatio, hersteld: false };
  }

  const bgParsed = parseerKleur(achtergrond) ?? { r: 255, g: 255, b: 255, a: 1 };
  const fgParsed = parseerKleur(voorgrond) ?? { r: 15, g: 23, b: 42, a: 1 };
  const bgHex = rgbNaarHex(bgParsed.r, bgParsed.g, bgParsed.b);
  const bgLum = relatieveLuminantie(bgParsed.r, bgParsed.g, bgParsed.b);

  // Визначаємо вигідніший напрямок контрасту (темний чи світлий полюс).
  const witRatio = berekenMerkContrast('#ffffff', bgHex);
  const zwartRatio = berekenMerkContrast('#000000', bgHex);
  const naarWit = witRatio >= zwartRatio && bgLum < 0.35;
  const doelPool: [number, number, number] = naarWit ? [255, 255, 255] : [15, 23, 42];
  const extreemPool: [number, number, number] = naarWit ? [255, 255, 255] : [0, 0, 0];

  const zoekKleur = (doelRgb: [number, number, number], bgKleur: string): string | null => {
    let lo = 0;
    let hi = 1;
    let beste: string | null = null;
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      const kandidaat = rgbNaarHex(
        fgParsed.r + (doelRgb[0] - fgParsed.r) * mid,
        fgParsed.g + (doelRgb[1] - fgParsed.g) * mid,
        fgParsed.b + (doelRgb[2] - fgParsed.b) * mid,
      );
      if (berekenMerkContrast(kandidaat, bgKleur) >= veiligDoel) {
        beste = kandidaat;
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return beste;
  };

  const gevonden = zoekKleur(doelPool, bgHex) ?? zoekKleur(extreemPool, bgHex);
  if (gevonden) {
    return {
      voorgrond: gevonden,
      achtergrond: bgHex,
      ratio: berekenMerkContrast(gevonden, bgHex),
      hersteld: true,
    };
  }

  // Для високої мети AAA (7.0:1) на середньо-сірому фоні обережно зсуваємо тло в протилежний бік.
  const fgUiterst = naarWit ? '#ffffff' : '#000000';
  const bgDoel: [number, number, number] = naarWit ? [15, 23, 42] : [255, 255, 255];
  let lo = 0;
  let hi = 1;
  let nieuwBg = bgHex;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    const kBg = rgbNaarHex(
      bgParsed.r + (bgDoel[0] - bgParsed.r) * mid,
      bgParsed.g + (bgDoel[1] - bgParsed.g) * mid,
      bgParsed.b + (bgDoel[2] - bgParsed.b) * mid,
    );
    if (berekenMerkContrast(fgUiterst, kBg) >= veiligDoel) {
      nieuwBg = kBg;
      hi = mid;
    } else {
      lo = mid;
    }
  }

  return {
    voorgrond: fgUiterst,
    achtergrond: nieuwBg,
    ratio: berekenMerkContrast(fgUiterst, nieuwBg),
    hersteld: true,
  };
}

/** Автоматично обчислює 3 похідні відтінки на основі основних кольорів бренду. */
export function berekenAfgeleideTinten(
  primair1: string,
  primair2?: string,
): { afgeleidLicht: string; afgeleidZacht: string; afgeleidDonker: string } {
  const basis1 = isVeiligeKleur(primair1) ? primair1.trim() : '#0f766e';
  const basis2 = primair2 && isVeiligeKleur(primair2) ? primair2.trim() : basis1;
  return {
    afgeleidLicht: mengKleuren(basis1, '#ffffff', 0.88),
    afgeleidZacht: mengKleuren(mengKleuren(basis1, basis2, 0.35), '#f8fafc', 0.65),
    afgeleidDonker: mengKleuren(basis1, '#0f172a', 0.52),
  };
}

/** Оновлює палітру бренду, перераховуючи лише заблоковані (не розблоковані вручну) похідні відтінки. */
export function werkMerkPaletBij(palet: MerkPalet, patch: Partial<MerkPalet>): MerkPalet {
  const nieuwP1 = patch.primair1 && isVeiligeKleur(patch.primair1) ? patch.primair1.trim() : palet.primair1;
  const nieuwP2 = patch.primair2 && isVeiligeKleur(patch.primair2) ? patch.primair2.trim() : palet.primair2;
  const berekend = berekenAfgeleideTinten(nieuwP1, nieuwP2);

  const losTintOp = (
    huidig: MerkAfgeleideKleur,
    inkomend: MerkAfgeleideKleur | undefined,
    autoKleur: string,
  ): MerkAfgeleideKleur => {
    const kandidaat = inkomend ?? huidig;
    if (kandidaat.ontgrendeld) {
      return {
        kleur: isVeiligeKleur(kandidaat.kleur) ? kandidaat.kleur.trim() : autoKleur,
        ontgrendeld: true,
      };
    }
    return { kleur: autoKleur, ontgrendeld: false };
  };

  return {
    ...palet,
    ...patch,
    primair1: nieuwP1,
    primair2: nieuwP2,
    afgeleidLicht: losTintOp(palet.afgeleidLicht, patch.afgeleidLicht, berekend.afgeleidLicht),
    afgeleidZacht: losTintOp(palet.afgeleidZacht, patch.afgeleidZacht, berekend.afgeleidZacht),
    afgeleidDonker: losTintOp(palet.afgeleidDonker, patch.afgeleidDonker, berekend.afgeleidDonker),
    aangepasteKleuren: Array.isArray(patch.aangepasteKleuren)
      ? patch.aangepasteKleuren.filter((k) => isVeiligeKleur(k)).slice(0, MAX_AANGEPASTE_KLEUREN)
      : palet.aangepasteKleuren,
  };
}

/** Додає збережений користувацький колір до палітри без дублікатів. */
export function voegAangepasteKleurToe(palet: MerkPalet, kleur: string): MerkPalet {
  const schoon = String(kleur || '').trim();
  if (!isVeiligeKleur(schoon) || schoon === 'transparent' || schoon === 'inherit') return palet;
  const norm = schoon.toLowerCase();
  if (palet.aangepasteKleuren.some((k) => k.toLowerCase() === norm)) return palet;
  return {
    ...palet,
    aangepasteKleuren: [schoon, ...palet.aangepasteKleuren].slice(0, MAX_AANGEPASTE_KLEUREN),
  };
}

const pxNaarCqw = (px: number): number => Math.round((px / REFERENTIE_BREEDTE_PX) * 10000) / 100;

/** Повертає 9 системних токенів типографіки (H1..H6, P1..P3). */
export function standaardTypografieSchaal(
  kopLettertype = 'Georgia, "Times New Roman", serif',
  tekstLettertype = '"Segoe UI", system-ui, -apple-system, sans-serif',
): MerkTypografieSchaal {
  const maak = (
    id: TypografieTokenId,
    uk: string,
    nl: string,
    lettertype: string,
    groottePx: number,
    gewicht: 400 | 500 | 600 | 700 | 800,
    regelhoogte: number,
    letterAfstandPx: number,
    tekstTransform: TekstTransformSoort,
  ): TypografieTokenDef => ({
    id,
    naam: { uk, nl },
    lettertype,
    groottePx,
    grootteCqw: pxNaarCqw(groottePx),
    gewicht,
    regelhoogte,
    letterAfstandPx,
    tekstTransform,
  });

  return {
    h1: maak('h1', 'Заголовок H1', 'Kop H1', kopLettertype, 48, 800, 1.12, -0.8, 'none'),
    h2: maak('h2', 'Заголовок H2', 'Kop H2', kopLettertype, 36, 700, 1.18, -0.4, 'none'),
    h3: maak('h3', 'Заголовок H3', 'Kop H3', kopLettertype, 28, 700, 1.24, -0.2, 'none'),
    h4: maak('h4', 'Заголовок H4', 'Kop H4', kopLettertype, 22, 600, 1.3, 0, 'none'),
    h5: maak('h5', 'Заголовок H5', 'Kop H5', kopLettertype, 18, 600, 1.35, 0, 'none'),
    h6: maak('h6', 'Заголовок H6', 'Kop H6', kopLettertype, 15, 600, 1.4, 0.4, 'uppercase'),
    p1: maak('p1', 'Основний великий (P1)', 'Alinea groot (P1)', tekstLettertype, 18, 400, 1.6, 0, 'none'),
    p2: maak('p2', 'Звичайний текст (P2)', 'Basistekst (P2)', tekstLettertype, 16, 400, 1.6, 0, 'none'),
    p3: maak('p3', 'Дрібний підпис (P3)', 'Kleine tekst (P3)', tekstLettertype, 14, 400, 1.5, 0.1, 'none'),
  };
}

function bepaalTokenVanElement(el: SiteElement): TypografieTokenId | null {
  if (el.stijl.typografieToken) return el.stijl.typografieToken;
  if (el.soort === 'kop') {
    const niv = Math.min(6, Math.max(1, el.niveau ?? 2));
    return `h${niv}` as TypografieTokenId;
  }
  if (el.soort === 'tekst') return 'p2';
  return null;
}

/**
 * Пакетне каскадне оновлення типографіки по всіх сторінках документа.
 * Обов’язково зберігає локальні ручні перевизначення (`stijl.handmatigeTypografieOverride === true`).
 */
export function pasMerkTypografieCascadeToe(
  doc: SiteDocument,
  typografie: MerkTypografieSchaal,
  doelToken?: TypografieTokenId,
): { doc: SiteDocument; bijgewerktAantal: number; behoudenOverridesAantal: number } {
  let bijgewerktAantal = 0;
  let behoudenOverridesAantal = 0;

  const verwerkElement = (el: SiteElement): SiteElement => {
    const gekoppeldeKinderen = el.kinderen?.map(verwerkElement);
    const tokenId = bepaalTokenVanElement(el);
    if (!tokenId || (doelToken && tokenId !== doelToken)) {
      return gekoppeldeKinderen ? { ...el, kinderen: gekoppeldeKinderen } : el;
    }

    if (el.stijl.handmatigeTypografieOverride === true) {
      behoudenOverridesAantal += 1;
      return gekoppeldeKinderen ? { ...el, kinderen: gekoppeldeKinderen } : el;
    }

    const token = typografie[tokenId];
    if (!token) {
      return gekoppeldeKinderen ? { ...el, kinderen: gekoppeldeKinderen } : el;
    }

    bijgewerktAantal += 1;
    return {
      ...el,
      stijl: {
        ...el.stijl,
        typografieToken: tokenId,
        lettertype: token.lettertype,
        groottePx: token.groottePx,
        gewicht: token.gewicht,
        regelhoogte: token.regelhoogte,
        letterAfstandPx: token.letterAfstandPx,
        tekstTransform: token.tekstTransform,
      },
      ...(gekoppeldeKinderen ? { kinderen: gekoppeldeKinderen } : {}),
    };
  };

  const verwerkSectie = (sec: SiteSectie): SiteSectie => ({
    ...sec,
    kinderen: sec.kinderen.map(verwerkElement),
  });

  const verwerkPagina = (pag: SitePagina): SitePagina => ({
    ...pag,
    secties: pag.secties.map(verwerkSectie),
  });

  const nextDoc: SiteDocument = {
    ...doc,
    site: {
      ...doc.site,
      thema: {
        ...doc.site.thema,
        kopLettertype: typografie.h1.lettertype,
        tekstLettertype: typografie.p2.lettertype,
      },
    },
    paginas: doc.paginas.map(verwerkPagina),
  };

  return { doc: nextDoc, bijgewerktAantal, behoudenOverridesAantal };
}

function bouwKnopPresetsVoorPalet(palet: MerkPalet, straalPx: number, schaduw: 'geen' | 'zacht' | 'sterk'): Record<KnopPresetId, KnopPresetStijl> {
  const priContrast = herstelKleurContrastEenKlik('#ffffff', palet.primair1, 4.5);
  const priHoverContrast = herstelKleurContrastEenKlik(priContrast.voorgrond, palet.afgeleidDonker.kleur, 4.5);
  const secContrast = herstelKleurContrastEenKlik(palet.primair1, palet.oppervlak, 4.5);
  const tertContrast = herstelKleurContrastEenKlik(palet.tekst, palet.achtergrond, 4.5);

  const priStandaard: KnopStaatStijl = {
    vulling: { achtergrond: priContrast.achtergrond, tekstKleur: priContrast.voorgrond, doorzichtigheid: 1 },
    rand: { kleur: priContrast.achtergrond, diktePx: 1, stijl: 'solid' },
    hoeken: { straalPx },
    schaduw: { soort: schaduw },
    afstand: { paddingY: 12, paddingX: 22, gapPx: 8, minHoogtePx: 44 },
    indeling: 'tekst',
  };

  const secStandaard: KnopStaatStijl = {
    vulling: { achtergrond: palet.oppervlak, tekstKleur: secContrast.voorgrond, doorzichtigheid: 1 },
    rand: { kleur: secContrast.voorgrond, diktePx: 2, stijl: 'solid' },
    hoeken: { straalPx },
    schaduw: { soort: 'geen' },
    afstand: { paddingY: 12, paddingX: 20, gapPx: 8, minHoogtePx: 44 },
    indeling: 'tekst_en_icoon',
  };

  const tertStandaard: KnopStaatStijl = {
    vulling: { achtergrond: 'transparent', tekstKleur: tertContrast.voorgrond, doorzichtigheid: 1 },
    rand: { kleur: palet.rand, diktePx: 1, stijl: 'dashed' },
    hoeken: { straalPx },
    schaduw: { soort: 'geen' },
    afstand: { paddingY: 10, paddingX: 16, gapPx: 6, minHoogtePx: 44 },
    indeling: 'tekst',
  };

  return {
    primair: {
      id: 'primair',
      naam: { uk: 'Основна кнопка', nl: 'Primaire knop' },
      staten: {
        standaard: priStandaard,
        zweven: {
          ...priStandaard,
          vulling: { achtergrond: priHoverContrast.achtergrond, tekstKleur: priHoverContrast.voorgrond, doorzichtigheid: 1 },
          rand: { kleur: priHoverContrast.achtergrond, diktePx: 1, stijl: 'solid' },
        },
        actief: {
          ...priStandaard,
          vulling: { achtergrond: palet.afgeleidDonker.kleur, tekstKleur: priHoverContrast.voorgrond, doorzichtigheid: 0.95 },
          schaduw: { soort: 'geen' },
        },
        uitgeschakeld: {
          ...priStandaard,
          vulling: { achtergrond: palet.rand, tekstKleur: palet.gedempt, doorzichtigheid: 0.65 },
          rand: { kleur: palet.rand, diktePx: 1, stijl: 'solid' },
          schaduw: { soort: 'geen' },
        },
      },
    },
    secundair: {
      id: 'secundair',
      naam: { uk: 'Другорядна кнопка', nl: 'Secundaire knop' },
      staten: {
        standaard: secStandaard,
        zweven: {
          ...secStandaard,
          vulling: { achtergrond: palet.afgeleidLicht.kleur, tekstKleur: secContrast.voorgrond, doorzichtigheid: 1 },
        },
        actief: {
          ...secStandaard,
          vulling: { achtergrond: palet.afgeleidZacht.kleur, tekstKleur: palet.afgeleidDonker.kleur, doorzichtigheid: 1 },
        },
        uitgeschakeld: {
          ...secStandaard,
          vulling: { achtergrond: palet.oppervlak, tekstKleur: palet.gedempt, doorzichtigheid: 0.55 },
          rand: { kleur: palet.rand, diktePx: 1, stijl: 'solid' },
        },
      },
    },
    tertiair: {
      id: 'tertiair',
      naam: { uk: 'Додаткова кнопка', nl: 'Tertiaire knop' },
      staten: {
        standaard: tertStandaard,
        zweven: {
          ...tertStandaard,
          vulling: { achtergrond: palet.afgeleidLicht.kleur, tekstKleur: tertContrast.voorgrond, doorzichtigheid: 1 },
          rand: { kleur: palet.primair1, diktePx: 1, stijl: 'solid' },
        },
        actief: {
          ...tertStandaard,
          vulling: { achtergrond: palet.afgeleidZacht.kleur, tekstKleur: palet.afgeleidDonker.kleur, doorzichtigheid: 1 },
        },
        uitgeschakeld: {
          ...tertStandaard,
          vulling: { achtergrond: 'transparent', tekstKleur: palet.gedempt, doorzichtigheid: 0.5 },
        },
      },
    },
  };
}

/** Застосовує фірмовий пресет кнопки (включно з 4 станами) до елемента без мутації. */
export function pasKnopPresetToeOpElement(
  el: SiteElement,
  tokens: MerkSysteemTokens,
  presetId: KnopPresetId,
): SiteElement {
  const preset = tokens.knopPresets[presetId] ?? tokens.knopPresets.primair;
  const basis = preset.staten.standaard;
  const zweven = preset.staten.zweven;
  return {
    ...el,
    stijl: {
      ...el.stijl,
      knopPreset: presetId,
      knopStaten: {
        standaard: { ...basis },
        zweven: { ...zweven },
        actief: { ...preset.staten.actief },
        uitgeschakeld: { ...preset.staten.uitgeschakeld },
      },
      achtergrond: basis.vulling.achtergrond,
      tekstKleur: basis.vulling.tekstKleur,
      randKleur: basis.rand.stijl === 'none' ? undefined : basis.rand.kleur,
      randDiktePx: basis.rand.stijl === 'none' ? 0 : basis.rand.diktePx,
      straalPx: basis.hoeken.straalPx,
      schaduw: basis.schaduw.soort,
      paddingPx: basis.afstand.paddingY,
      minHoogte: basis.afstand.minHoogtePx,
      hoverAchtergrond: zweven.vulling.achtergrond,
      hoverTekstKleur: zweven.vulling.tekstKleur,
    },
  };
}

const veiligeCssWaarde = (raw: string): string =>
  String(raw || '').replace(/[{};<>]/g, '').replace(/!important/gi, '').trim();

/** Генерує чистий блок CSS-змінних `--sb-merk-*` для палітри, типографіки та пресетів. */
export function bouwMerkCssVariabelen(tokens: MerkSysteemTokens): string {
  const p = tokens.palet;
  const regels: string[] = [
    `--sb-merk-primair-1:${veiligeCssWaarde(p.primair1)}`,
    `--sb-merk-primair-2:${veiligeCssWaarde(p.primair2)}`,
    `--sb-merk-afgeleid-licht:${veiligeCssWaarde(p.afgeleidLicht.kleur)}`,
    `--sb-merk-afgeleid-zacht:${veiligeCssWaarde(p.afgeleidZacht.kleur)}`,
    `--sb-merk-afgeleid-donker:${veiligeCssWaarde(p.afgeleidDonker.kleur)}`,
    `--sb-merk-accent-1:${veiligeCssWaarde(p.accent1)}`,
    `--sb-merk-accent-2:${veiligeCssWaarde(p.accent2)}`,
    `--sb-merk-accent-3:${veiligeCssWaarde(p.accent3)}`,
    `--sb-merk-accent-4:${veiligeCssWaarde(p.accent4)}`,
    `--sb-merk-achtergrond:${veiligeCssWaarde(p.achtergrond)}`,
    `--sb-merk-oppervlak:${veiligeCssWaarde(p.oppervlak)}`,
    `--sb-merk-tekst:${veiligeCssWaarde(p.tekst)}`,
    `--sb-merk-gedempt:${veiligeCssWaarde(p.gedempt)}`,
    `--sb-merk-rand:${veiligeCssWaarde(p.rand)}`,
  ];

  for (const id of TYPOGRAFIE_TOKENS_VOLGORDE) {
    const t = tokens.typografie[id];
    if (!t) continue;
    regels.push(`--sb-merk-${id}-lettertype:${veiligeCssWaarde(t.lettertype)}`);
    regels.push(`--sb-merk-${id}-grootte:${Math.max(10, t.groottePx)}px`);
    regels.push(`--sb-merk-${id}-grootte-cqw:${Math.max(0.5, t.grootteCqw)}cqw`);
    regels.push(`--sb-merk-${id}-gewicht:${t.gewicht}`);
    regels.push(`--sb-merk-${id}-regelhoogte:${t.regelhoogte}`);
    regels.push(`--sb-merk-${id}-letterafstand:${t.letterAfstandPx}px`);
    regels.push(`--sb-merk-${id}-transform:${veiligeCssWaarde(t.tekstTransform)}`);
  }

  for (const pid of KNOP_PRESET_IDS) {
    const preset = tokens.knopPresets[pid];
    if (!preset) continue;
    for (const staat of KNOP_STATEN) {
      const s = preset.staten[staat];
      if (!s) continue;
      regels.push(`--sb-merk-knop-${pid}-${staat}-bg:${veiligeCssWaarde(s.vulling.achtergrond)}`);
      regels.push(`--sb-merk-knop-${pid}-${staat}-fg:${veiligeCssWaarde(s.vulling.tekstKleur)}`);
      regels.push(`--sb-merk-knop-${pid}-${staat}-rand:${veiligeCssWaarde(s.rand.kleur)}`);
      regels.push(`--sb-merk-knop-${pid}-${staat}-straal:${Math.max(0, s.hoeken.straalPx)}px`);
    }
  }

  for (const veld of tokens.veldPresets) {
    const id = veld.id.replace(/[^a-z0-9-]/gi, '');
    if (!id) continue;
    regels.push(`--sb-merk-veld-${id}-bg:${veiligeCssWaarde(veld.achtergrond)}`);
    regels.push(`--sb-merk-veld-${id}-rand:${veiligeCssWaarde(veld.randKleur)}`);
    regels.push(`--sb-merk-veld-${id}-straal:${Math.max(0, veld.straalPx)}px`);
  }

  for (const lijn of tokens.lijnPresets) {
    const id = lijn.id.replace(/[^a-z0-9-]/gi, '');
    if (!id) continue;
    regels.push(`--sb-merk-lijn-${id}-kleur:${veiligeCssWaarde(lijn.kleur)}`);
    regels.push(`--sb-merk-lijn-${id}-dikte:${Math.max(1, lijn.diktePx)}px`);
  }

  return `:root{${regels.join(';')}}`;
}

/** Конвертує базові токени `SiteThemaTokens` у повну систему `MerkSysteemTokens` vNext. */
export function themaNaarMerkSysteem(thema: SiteThemaTokens): MerkSysteemTokens {
  const primair1 = isVeiligeKleur(thema.primair) ? thema.primair.trim() : '#0f766e';
  const primair2 = isVeiligeKleur(thema.secundair) ? thema.secundair.trim() : '#115e59';
  const achtergrond = isVeiligeKleur(thema.achtergrond) ? thema.achtergrond.trim() : '#ffffff';
  const oppervlak = isVeiligeKleur(thema.oppervlak) ? thema.oppervlak.trim() : '#f4f7f6';
  const tekst = isVeiligeKleur(thema.tekst) ? thema.tekst.trim() : '#0f172a';
  const gedempt = isVeiligeKleur(thema.gedempt) ? thema.gedempt.trim() : '#475569';
  const rand = isVeiligeKleur(thema.rand) ? thema.rand.trim() : '#cbd5e1';
  const afgeleid = berekenAfgeleideTinten(primair1, primair2);

  const palet: MerkPalet = {
    primair1,
    primair2,
    afgeleidLicht: { kleur: afgeleid.afgeleidLicht, ontgrendeld: false },
    afgeleidZacht: { kleur: afgeleid.afgeleidZacht, ontgrendeld: false },
    afgeleidDonker: { kleur: afgeleid.afgeleidDonker, ontgrendeld: false },
    accent1: primair1,
    accent2: primair2,
    accent3: mengKleuren(primair1, '#f59e0b', 0.45),
    accent4: mengKleuren(primair2, '#38bdf8', 0.45),
    aangepasteKleuren: [],
    achtergrond,
    oppervlak,
    tekst,
    gedempt,
    rand,
  };

  const typografie = standaardTypografieSchaal(thema.kopLettertype, thema.tekstLettertype);
  const knopPresets = bouwKnopPresetsVoorPalet(palet, thema.straalPx ?? 12, thema.schaduw ?? 'zacht');

  const veldPresets: VeldPresetStijl[] = [
    {
      id: 'standaard',
      naam: { uk: 'Чиста картка', nl: 'Standaard veld' },
      achtergrond: oppervlak,
      tekstKleur: tekst,
      randKleur: rand,
      randDiktePx: 1,
      straalPx: thema.straalPx ?? 12,
      paddingPx: 22,
      schaduw: thema.schaduw ?? 'zacht',
    },
    {
      id: 'accent',
      naam: { uk: 'Акцентне поле', nl: 'Accentveld' },
      achtergrond: palet.afgeleidLicht.kleur,
      tekstKleur: herstelKleurContrastEenKlik(tekst, palet.afgeleidLicht.kleur, 4.5).voorgrond,
      randKleur: primair1,
      randDiktePx: 1,
      straalPx: Math.max(8, thema.straalPx ?? 12),
      paddingPx: 24,
      schaduw: 'zacht',
    },
    {
      id: 'glas',
      naam: { uk: 'Матове скло', nl: 'Matglasveld' },
      achtergrond: oppervlak,
      tekstKleur: tekst,
      randKleur: rand,
      randDiktePx: 1,
      straalPx: (thema.straalPx ?? 12) + 4,
      paddingPx: 24,
      schaduw: 'sterk',
      achtergrondBlurPx: 14,
    },
  ];

  const lijnPresets: LijnPresetStijl[] = [
    {
      id: 'subtiel',
      naam: { uk: 'Тонка лінія', nl: 'Subtiele lijn' },
      kleur: rand,
      diktePx: 1,
      stijl: 'solid',
      straalPx: 0,
      breedtePct: 100,
    },
    {
      id: 'accent',
      naam: { uk: 'Акцентний роздільник', nl: 'Accentverdeler' },
      kleur: primair1,
      diktePx: 3,
      stijl: 'solid',
      straalPx: 99,
      breedtePct: 36,
    },
    {
      id: 'gestippeld',
      naam: { uk: 'Пунктирна лінія', nl: 'Gestippelde lijn' },
      kleur: gedempt,
      diktePx: 2,
      stijl: 'dashed',
      straalPx: 0,
      breedtePct: 100,
    },
  ];

  return {
    schema: 2,
    merkId: thema.merkId,
    naam: thema.naam,
    palet,
    typografie,
    knopPresets,
    veldPresets,
    lijnPresets,
  };
}

/** Повертає сумісні з v1 `SiteThemaTokens` з розширеної системи бренду. */
export function merkSysteemNaarThema(tokens: MerkSysteemTokens): SiteThemaTokens {
  return {
    merkId: tokens.merkId,
    naam: tokens.naam,
    primair: tokens.palet.primair1,
    secundair: tokens.palet.primair2,
    achtergrond: tokens.palet.achtergrond,
    oppervlak: tokens.palet.oppervlak,
    tekst: tokens.palet.tekst,
    gedempt: tokens.palet.gedempt,
    rand: tokens.palet.rand,
    kopLettertype: tokens.typografie.h1.lettertype,
    tekstLettertype: tokens.typografie.p2.lettertype,
    straalPx: tokens.knopPresets.primair.staten.standaard.hoeken.straalPx,
    schaduw: tokens.knopPresets.primair.staten.standaard.schaduw.soort,
  };
}
