// SITEBOUWER-009 — глобальна система дизайну «Бренд»: палітра (2 основні × 3 відтінки з блокуванням + 4 акценти),
// живий WCAG AA/AAA аудит контрасту, 9 токенів типографіки (H1-H6, P1-P3), 3×4×6 конструктор кнопок.
// Чистий модуль (без Node-модулів, без DOM).
import type { SiteDocument, SiteElement, SiteThemaTokens } from './sitebouwer-model';

export interface KleurTint {
  hex: string;
  vergrendeld: boolean;
}

export interface MerkKleurSlot {
  basisHex: string;
  tinten: [KleurTint, KleurTint, KleurTint];
}

export type TypoTokenId = 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6' | 'P1' | 'P2' | 'P3';
export type KnopVariant = 'primair' | 'secundair' | 'extra';
export type KnopStaat = 'regulier' | 'zweef' | 'actief' | 'uitgeschakeld';

export const KNOP_ACCORDEONS = [
  'vulling',
  'rand',
  'hoekradius',
  'schaduw',
  'intervallen',
  'indeling',
] as const;
export type KnopAccordeonId = typeof KNOP_ACCORDEONS[number];

export interface TypoTokenWaarde {
  lettertype: string;
  groottePx: number;
  mobielGroottePx: number;
  gewicht: number;
  regelhoogte: number;
  letterSpatieringPx: number;
  tekstTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
}

export interface KnopStaatStijl {
  vulling: Record<string, string>;
  rand: Record<string, string>;
  hoekradius: Record<string, string>;
  schaduw: Record<string, string>;
  intervallen: Record<string, string>;
  indeling: Record<string, string>;
}

export interface MerkOntwerpSysteem {
  primair: [MerkKleurSlot, MerkKleurSlot];
  accenten: [string, string, string, string];
  opgeslagenKleuren: string[];
  typografie: Record<TypoTokenId, TypoTokenWaarde>;
  knoppen: Record<KnopVariant, Record<KnopStaat, KnopStaatStijl>>;
  kaderPreset: Record<string, string>;
  lijnPreset: Record<string, string>;
}

export const TYPO_TOKEN_VOLGORDE: readonly TypoTokenId[] = [
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P1', 'P2', 'P3',
];

export const KNOP_VARIANTEN: readonly KnopVariant[] = ['primair', 'secundair', 'extra'];
export const KNOP_STATEN: readonly KnopStaat[] = ['regulier', 'zweef', 'actief', 'uitgeschakeld'];

function parseerHex(raw: string): [number, number, number] | null {
  const s = String(raw || '').trim();
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  const m6 = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s);
  if (m6) {
    const h = m6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s);
  if (rgb) {
    return [Math.min(255, Number(rgb[1])), Math.min(255, Number(rgb[2])), Math.min(255, Number(rgb[3]))];
  }
  return null;
}

function naarHex(r: number, g: number, b: number): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

function mengHex(hexA: string, hexB: string, fractieB: number): string {
  const a = parseerHex(hexA) ?? [15, 118, 110];
  const b = parseerHex(hexB) ?? [255, 255, 255];
  const t = Math.max(0, Math.min(1, fractieB));
  return naarHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  );
}

function relLuminantie([r, g, b]: [number, number, number]): number {
  const k = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b);
}

/** Обчислює коефіцієнт контрасту WCAG 2.2 (AA 4.5:1 / AA Large 3.0:1 / AAA 7.0:1). */
export function controleerContrast(
  fgHex: string,
  bgHex: string,
): { ratio: number; aaNormaal: boolean; aaGroot: boolean; aaaNormaal: boolean } {
  const fg = parseerHex(fgHex);
  const bg = parseerHex(bgHex);
  if (!fg || !bg) {
    return { ratio: 1, aaNormaal: false, aaGroot: false, aaaNormaal: false };
  }
  const l1 = relLuminantie(fg);
  const l2 = relLuminantie(bg);
  const licht = Math.max(l1, l2);
  const donker = Math.min(l1, l2);
  const ratio = Number(((licht + 0.05) / (donker + 0.05)).toFixed(2));
  return {
    ratio,
    aaNormaal: ratio >= 4.5,
    aaGroot: ratio >= 3.0,
    aaaNormaal: ratio >= 7.0,
  };
}

/** Авто-підбір кольору тексту в 1 клік до досягнення minRatio (за замовчуванням >= 4.5:1). */
export function losContrastOp(fgHex: string, bgHex: string, doelRatio = 4.5): string {
  if (controleerContrast(fgHex, bgHex).ratio >= doelRatio) return fgHex;
  const bg = parseerHex(bgHex);
  if (!bg) return '#0f172a';
  const bgLum = relLuminantie(bg);
  const naarWit = bgLum < 0.35;
  const doelHex = naarWit ? '#ffffff' : '#0f172a';

  for (let stap = 1; stap <= 24; stap++) {
    const kandidaat = mengHex(fgHex, doelHex, stap / 24);
    if (controleerContrast(kandidaat, bgHex).ratio >= doelRatio) return kandidaat;
  }
  if (controleerContrast(doelHex, bgHex).ratio >= doelRatio) return doelHex;
  return controleerContrast('#ffffff', bgHex).ratio >= controleerContrast('#000000', bgHex).ratio
    ? '#ffffff'
    : '#000000';
}

/** Генерує 3 похідні відтінки світності, зберігаючи заблоковані (`vergrendeld: true`). */
export function berekenTintenVoorBasis(
  basisHex: string,
  bestaande?: [KleurTint, KleurTint, KleurTint],
): [KleurTint, KleurTint, KleurTint] {
  const b = /^#[0-9a-f]{3,8}$/i.test(basisHex) ? basisHex : '#0f766e';
  const berekend: [string, string, string] = [
    mengHex(b, '#ffffff', 0.82),
    mengHex(b, '#ffffff', 0.45),
    mengHex(b, '#0f172a', 0.35),
  ];
  return [0, 1, 2].map((i) => {
    const oud = bestaande?.[i];
    if (oud && oud.vergrendeld) return { hex: oud.hex, vergrendeld: true };
    return { hex: berekend[i], vergrendeld: false };
  }) as [KleurTint, KleurTint, KleurTint];
}

/** Оновлює основний колір бренду (слот 0 або 1) зі збереженням заблокованих відтінків. */
export function werkMerkPrimairKleurBij(
  merk: MerkOntwerpSysteem,
  slotIndex: 0 | 1,
  nieuweBasisHex: string,
): MerkOntwerpSysteem {
  const nieuwSlot: MerkKleurSlot = {
    basisHex: nieuweBasisHex,
    tinten: berekenTintenVoorBasis(nieuweBasisHex, merk.primair[slotIndex].tinten),
  };
  const primair: [MerkKleurSlot, MerkKleurSlot] = slotIndex === 0
    ? [nieuwSlot, merk.primair[1]]
    : [merk.primair[0], nieuwSlot];
  return { ...merk, primair };
}

function maakKnopStaten(
  basisBg: string,
  basisFg: string,
  randKleur: string,
  straalPx: number,
): Record<KnopStaat, KnopStaatStijl> {
  const hoverBg = mengHex(basisBg, '#0f172a', 0.16);
  const actiefBg = mengHex(basisBg, '#0f172a', 0.28);
  const basisStaat = (bg: string, fg: string, border: string, schaduw: string, opacity = '1'): KnopStaatStijl => ({
    vulling: { achtergrond: bg, tekstKleur: fg, opacity },
    rand: { breedtePx: border === 'transparent' ? '0' : '1.5', kleur: border, stijl: 'solid' },
    hoekradius: { straalPx: `${straalPx}` },
    schaduw: { css: schaduw },
    intervallen: { paddingX: '22', paddingY: '12', gapPx: '8' },
    indeling: { icoonPlaats: 'links', breedteModus: 'auto' },
  });
  return {
    regulier: basisStaat(basisBg, basisFg, randKleur, '0 6px 16px rgba(15, 23, 42, 0.10)'),
    zweef: basisStaat(hoverBg, basisFg, randKleur, '0 10px 24px rgba(15, 23, 42, 0.18)'),
    actief: basisStaat(actiefBg, basisFg, randKleur, '0 3px 10px rgba(15, 23, 42, 0.14)'),
    uitgeschakeld: basisStaat('#e2e8f0', '#64748b', '#cbd5e1', 'none', '0.65'),
  };
}

export function maakStandaardMerkSysteem(thema?: Partial<SiteThemaTokens>): MerkOntwerpSysteem {
  const p1 = thema?.primair || '#0f766e';
  const p2 = thema?.secundair || '#1e293b';
  const kopFont = thema?.kopLettertype || 'Georgia, "Times New Roman", serif';
  const tekstFont = thema?.tekstLettertype || '"Segoe UI", system-ui, -apple-system, sans-serif';
  const straal = typeof thema?.straalPx === 'number' ? thema.straalPx : 12;

  const btnFg1 = losContrastOp('#ffffff', p1, 4.5);
  const secFg = losContrastOp(p1, '#ffffff', 4.5);
  const extraBg = '#f1f5f9';
  const extraFg = losContrastOp('#0f172a', extraBg, 4.5);

  return {
    primair: [
      { basisHex: p1, tinten: berekenTintenVoorBasis(p1) },
      { basisHex: p2, tinten: berekenTintenVoorBasis(p2) },
    ],
    accenten: [p1, p2, '#f59e0b', '#0ea5e9'],
    opgeslagenKleuren: [p1, p2, '#0f172a', '#ffffff', '#f8fafc'],
    typografie: {
      H1: { lettertype: kopFont, groottePx: 48, mobielGroottePx: 32, gewicht: 700, regelhoogte: 1.12, letterSpatieringPx: -0.6, tekstTransform: 'none' },
      H2: { lettertype: kopFont, groottePx: 36, mobielGroottePx: 26, gewicht: 700, regelhoogte: 1.18, letterSpatieringPx: -0.3, tekstTransform: 'none' },
      H3: { lettertype: kopFont, groottePx: 28, mobielGroottePx: 22, gewicht: 600, regelhoogte: 1.24, letterSpatieringPx: -0.1, tekstTransform: 'none' },
      H4: { lettertype: kopFont, groottePx: 22, mobielGroottePx: 19, gewicht: 600, regelhoogte: 1.3, letterSpatieringPx: 0, tekstTransform: 'none' },
      H5: { lettertype: tekstFont, groottePx: 18, mobielGroottePx: 17, gewicht: 600, regelhoogte: 1.35, letterSpatieringPx: 0.2, tekstTransform: 'none' },
      H6: { lettertype: tekstFont, groottePx: 15, mobielGroottePx: 15, gewicht: 700, regelhoogte: 1.4, letterSpatieringPx: 0.8, tekstTransform: 'uppercase' },
      P1: { lettertype: tekstFont, groottePx: 19, mobielGroottePx: 17, gewicht: 400, regelhoogte: 1.65, letterSpatieringPx: 0, tekstTransform: 'none' },
      P2: { lettertype: tekstFont, groottePx: 16, mobielGroottePx: 15, gewicht: 400, regelhoogte: 1.6, letterSpatieringPx: 0, tekstTransform: 'none' },
      P3: { lettertype: tekstFont, groottePx: 14, mobielGroottePx: 14, gewicht: 400, regelhoogte: 1.5, letterSpatieringPx: 0.1, tekstTransform: 'none' },
    },
    knoppen: {
      primair: maakKnopStaten(p1, btnFg1, 'transparent', straal),
      secundair: {
        regulier: {
          vulling: { achtergrond: '#ffffff', tekstKleur: secFg, opacity: '1' },
          rand: { breedtePx: '1.5', kleur: p1, stijl: 'solid' },
          hoekradius: { straalPx: `${straal}` },
          schaduw: { css: 'none' },
          intervallen: { paddingX: '22', paddingY: '12', gapPx: '8' },
          indeling: { icoonPlaats: 'links', breedteModus: 'auto' },
        },
        zweef: {
          vulling: { achtergrond: mengHex(p1, '#ffffff', 0.88), tekstKleur: secFg, opacity: '1' },
          rand: { breedtePx: '1.5', kleur: p1, stijl: 'solid' },
          hoekradius: { straalPx: `${straal}` },
          schaduw: { css: '0 6px 14px rgba(15, 23, 42, 0.08)' },
          intervallen: { paddingX: '22', paddingY: '12', gapPx: '8' },
          indeling: { icoonPlaats: 'links', breedteModus: 'auto' },
        },
        actief: {
          vulling: { achtergrond: mengHex(p1, '#ffffff', 0.78), tekstKleur: secFg, opacity: '1' },
          rand: { breedtePx: '1.5', kleur: p1, stijl: 'solid' },
          hoekradius: { straalPx: `${straal}` },
          schaduw: { css: 'none' },
          intervallen: { paddingX: '22', paddingY: '12', gapPx: '8' },
          indeling: { icoonPlaats: 'links', breedteModus: 'auto' },
        },
        uitgeschakeld: {
          vulling: { achtergrond: '#f8fafc', tekstKleur: '#94a3b8', opacity: '0.65' },
          rand: { breedtePx: '1.5', kleur: '#cbd5e1', stijl: 'solid' },
          hoekradius: { straalPx: `${straal}` },
          schaduw: { css: 'none' },
          intervallen: { paddingX: '22', paddingY: '12', gapPx: '8' },
          indeling: { icoonPlaats: 'links', breedteModus: 'auto' },
        },
      },
      extra: maakKnopStaten(extraBg, extraFg, '#cbd5e1', straal),
    },
    kaderPreset: {
      achtergrond: thema?.oppervlak || '#f8fafc',
      randKleur: thema?.rand || '#cbd5e1',
      randDiktePx: '1',
      hoekradiusPx: `${straal}`,
      paddingPx: '24',
      schaduw: '0 8px 24px rgba(15, 23, 42, 0.06)',
    },
    lijnPreset: {
      kleur: thema?.rand || '#cbd5e1',
      diktePx: '1',
      stijl: 'solid',
      breedte: '100%',
    },
  };
}

export const BRAND_KITS_V2: readonly { id: string; naam: { uk: string; nl: string }; merk: MerkOntwerpSysteem }[] = [
  {
    id: 'harmony-warm',
    naam: { uk: 'Гармонія Світла', nl: 'Harmonie Licht' },
    merk: maakStandaardMerkSysteem({ primair: '#0f766e', secundair: '#115e59', oppervlak: '#f4f7f6', rand: '#cbd5e1', straalPx: 14 }),
  },
  {
    id: 'oceaan-ruimte',
    naam: { uk: 'Океанський Простір', nl: 'Oceaan Ruimte' },
    merk: maakStandaardMerkSysteem({ primair: '#1d4ed8', secundair: '#0369a1', oppervlak: '#ffffff', rand: '#cbd5e1', straalPx: 12 }),
  },
  {
    id: 'grafiet-studio',
    naam: { uk: 'Графітова Студія', nl: 'Grafiet Studio' },
    merk: maakStandaardMerkSysteem({ primair: '#0284c7', secundair: '#4f46e5', oppervlak: '#f1f5f9', rand: '#94a3b8', straalPx: 16 }),
  },
  {
    id: 'smaragd-natuur',
    naam: { uk: 'Смарагдова Природа', nl: 'Smaragd Natuur' },
    merk: maakStandaardMerkSysteem({ primair: '#15803d', secundair: '#0f766e', oppervlak: '#f0fdf4', rand: '#bbf7d0', straalPx: 18 }),
  },
  {
    id: 'amber-atelier',
    naam: { uk: 'Тепле Ательє', nl: 'Warm Atelier' },
    merk: maakStandaardMerkSysteem({ primair: '#b45309', secundair: '#78350f', oppervlak: '#fffbeb', rand: '#fde68a', straalPx: 10 }),
  },
  {
    id: 'helder-minimaal',
    naam: { uk: 'Чистий Мінімалізм', nl: 'Helder Minimaal' },
    merk: maakStandaardMerkSysteem({ primair: '#18181b', secundair: '#52525b', oppervlak: '#ffffff', rand: '#e4e4e7', straalPx: 8 }),
  },
];

const veiligCssWaarde = (v: string): string => String(v || '').replace(/[;{}<>]/g, '').trim();

/** Генерує CSS-змінні бренду та класи для 3 варіантів × 4 станів × 6 груп кнопок (без !important). */
export function genereerMerkCssVariabelen(merk: MerkOntwerpSysteem): string {
  const regels: string[] = [':root {'];
  regels.push(`  --sb-merk-primair-1: ${veiligCssWaarde(merk.primair[0].basisHex)};`);
  merk.primair[0].tinten.forEach((t, idx) => {
    regels.push(`  --sb-merk-primair-1-tint-${idx + 1}: ${veiligCssWaarde(t.hex)};`);
  });
  regels.push(`  --sb-merk-primair-2: ${veiligCssWaarde(merk.primair[1].basisHex)};`);
  merk.primair[1].tinten.forEach((t, idx) => {
    regels.push(`  --sb-merk-primair-2-tint-${idx + 1}: ${veiligCssWaarde(t.hex)};`);
  });
  merk.accenten.forEach((hex, idx) => {
    regels.push(`  --sb-merk-accent-${idx + 1}: ${veiligCssWaarde(hex)};`);
  });

  for (const tok of TYPO_TOKEN_VOLGORDE) {
    const t = merk.typografie[tok];
    const k = tok.toLowerCase();
    regels.push(`  --sb-typo-${k}-font: ${veiligCssWaarde(t.lettertype)};`);
    regels.push(`  --sb-typo-${k}-size: ${Number(t.groottePx) || 16}px;`);
    regels.push(`  --sb-typo-${k}-mobile-size: ${Number(t.mobielGroottePx) || 14}px;`);
    regels.push(`  --sb-typo-${k}-weight: ${Number(t.gewicht) || 400};`);
    regels.push(`  --sb-typo-${k}-lh: ${Number(t.regelhoogte) || 1.5};`);
    regels.push(`  --sb-typo-${k}-ls: ${Number(t.letterSpatieringPx) || 0}px;`);
    regels.push(`  --sb-typo-${k}-transform: ${veiligCssWaarde(t.tekstTransform || 'none')};`);
  }

  regels.push(`  --sb-kader-bg: ${veiligCssWaarde(merk.kaderPreset.achtergrond || '#f8fafc')};`);
  regels.push(`  --sb-kader-rand: ${veiligCssWaarde(merk.kaderPreset.randKleur || '#cbd5e1')};`);
  regels.push(`  --sb-kader-straal: ${veiligCssWaarde(merk.kaderPreset.hoekradiusPx || '12')}px;`);
  regels.push(`  --sb-lijn-kleur: ${veiligCssWaarde(merk.lijnPreset.kleur || '#cbd5e1')};`);
  regels.push(`  --sb-lijn-dikte: ${veiligCssWaarde(merk.lijnPreset.diktePx || '1')}px;`);
  regels.push('}');

  for (const variant of KNOP_VARIANTEN) {
    for (const staat of KNOP_STATEN) {
      const s = merk.knoppen[variant][staat];
      const pseudo = staat === 'regulier' ? '' : staat === 'zweef' ? ':hover' : staat === 'actief' ? ':active' : ':disabled';
      const padX = Number(s.intervallen.paddingX) || 20;
      const padY = Number(s.intervallen.paddingY) || 12;
      const randB = Number(s.rand.breedtePx) || 0;
      const straal = Number(s.hoekradius.straalPx) || 10;
      const gap = Number(s.intervallen.gapPx) || 8;
      regels.push(
        `.sb-knop-${variant}${pseudo} {` +
        ` background: ${veiligCssWaarde(s.vulling.achtergrond || merk.primair[0].basisHex)};` +
        ` color: ${veiligCssWaarde(s.vulling.tekstKleur || '#ffffff')};` +
        ` opacity: ${veiligCssWaarde(s.vulling.opacity || '1')};` +
        ` border: ${randB}px ${veiligCssWaarde(s.rand.stijl || 'solid')} ${veiligCssWaarde(s.rand.kleur || 'transparent')};` +
        ` border-radius: ${straal}px;` +
        ` box-shadow: ${veiligCssWaarde(s.schaduw.css || 'none')};` +
        ` padding: ${padY}px ${padX}px;` +
        ` gap: ${gap}px;` +
        ` display: inline-flex; align-items: center; justify-content: center;` +
        ` flex-direction: ${s.indeling.icoonPlaats === 'rechts' ? 'row-reverse' : 'row'};` +
        ` width: ${s.indeling.breedteModus === 'volledig' ? '100%' : 'auto'};` +
        ` }`,
      );
    }
  }

  return regels.join('\n');
}

function matchElementMetTypoToken(el: SiteElement, token: TypoTokenId): boolean {
  if (el.stijl.typoToken) return el.stijl.typoToken === token;
  if (token.startsWith('H')) {
    const niv = Number(token.slice(1));
    return el.soort === 'kop' && (el.niveau ?? 2) === niv;
  }
  if (el.soort !== 'tekst') return false;
  const g = el.stijl.groottePx ?? 16;
  if (token === 'P1') return g >= 18;
  if (token === 'P3') return g <= 14;
  return g > 14 && g < 18;
}

/**
 * Пакетне каскадне оновлення типографіки токену (H1..H6, P1..P3) по всьому документу.
 * Елементи з `lokaleTypoOverschrijving: true` зберігають свої локальні стилі недоторканими.
 */
export function pasTypoCascadeToe(
  doc: SiteDocument,
  token: TypoTokenId,
  merkOverride?: MerkOntwerpSysteem,
): SiteDocument {
  const merk = merkOverride ?? doc.site.merkSysteem ?? maakStandaardMerkSysteem(doc.site.thema);
  const t = merk.typografie[token];
  if (!t) return doc;

  const pasElementenToe = (lijst: readonly SiteElement[]): SiteElement[] =>
    lijst.map((el) => {
      const kinderen = el.kinderen?.length ? pasElementenToe(el.kinderen) : undefined;
      if (el.stijl.lokaleTypoOverschrijving === true) {
        return kinderen ? { ...el, kinderen } : el;
      }
      if (!matchElementMetTypoToken(el, token)) {
        return kinderen ? { ...el, kinderen } : el;
      }
      const gewichtNorm = ([400, 500, 600, 700, 800].includes(t.gewicht) ? t.gewicht : 600) as 400 | 500 | 600 | 700 | 800;
      return {
        ...el,
        ...(kinderen ? { kinderen } : {}),
        stijl: {
          ...el.stijl,
          typoToken: token,
          lettertype: t.lettertype,
          groottePx: t.groottePx,
          gewicht: gewichtNorm,
          regelhoogte: t.regelhoogte,
          letterSpatieringPx: t.letterSpatieringPx,
          tekstTransform: t.tekstTransform ?? 'none',
          perApparaat: {
            ...(el.stijl.perApparaat ?? {}),
            telefoon: {
              ...(el.stijl.perApparaat?.telefoon ?? {}),
              groottePx: Math.max(token.startsWith('P') ? 14 : 16, t.mobielGroottePx),
            },
          },
        },
      };
    });

  return {
    ...doc,
    site: {
      ...doc.site,
      merkSysteem: merk,
      thema: {
        ...doc.site.thema,
        ...(token === 'H1' ? { kopLettertype: t.lettertype } : {}),
        ...(token === 'P2' ? { tekstLettertype: t.lettertype } : {}),
      },
    },
    paginas: doc.paginas.map((p) => ({
      ...p,
      secties: p.secties.map((s) => ({
        ...s,
        kinderen: pasElementenToe(s.kinderen),
      })),
    })),
  };
}
