// Kleurwaarden van de 4 actieve paletten: «Кольоровий» (per sectie), «Макет» (warm goud), «Біла класика» en «Чорна класика»
// (elk in licht én donker, met subdomeinkleuren). Uit deze tabel worden src/thema/paletten.css en de opstartregels in
// index.html gemaakt (scripts/thema-css.mjs); de eenheidstest bewaakt dat ze gelijk blijven en WCAG AA ≥ 4,5:1 halen.
import { ACCENTEN, ACCENT_KLEUREN, DIENST_ACCENT } from '../../shared/menu-model';

export const SECTIES = ['hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'identity', 'api', 'admin', 'mcp'] as const;
export type Sectie = typeof SECTIES[number];
export type Waarden = { bg: string; panel: string; surface: string; surface2: string; line: string; text: string; muted: string; faint: string; accent: string; accentText: string; accentSoft: string };

const hex = (h: string) => { const v = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)); };
const naarHex = (c: number[]) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
/** a met aandeel t over b gelegd. */
export const meng = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return naarHex(x.map((v, i) => v * t + y[i] * (1 - t))); };
const lum = (h: string) => { const [r, g, b] = hex(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Donkerder/lichter tot het contrast tegen `tegen` minstens `min` is (zelfde tint). */
const totContrast = (kleur: string, tegen: string, min: number, richting: '#000000' | '#ffffff') => { let k = kleur; for (let i = 0; i < 40 && contrast(k, tegen) < min; i++) k = meng(richting, k, 0.06); return k; };

/** @deprecated Legacy compat export for backend/ontwerp-context.ts until Wave B cleanup; not emitted in paletCss/bootCss. */
export const PUUR: { licht: Waarden; donker: Waarden } = {
  licht: { bg: '#ffffff', panel: '#ffffff', surface: '#f5f5f5', surface2: '#ebebeb', line: '#d4d4d4', text: '#000000', muted: '#404040', faint: '#595959', accent: '#111111', accentText: '#ffffff', accentSoft: '#eeeeee' },
  donker: { bg: '#000000', panel: '#000000', surface: '#0d0d0d', surface2: '#1a1a1a', line: '#333333', text: '#ffffff', muted: '#c2c2c2', faint: '#9e9e9e', accent: '#ffffff', accentText: '#000000', accentSoft: '#1f1f1f' },
};

/** Studio «Макет» — warm goud (WCAG AA in licht én donker). */
export const MAQUETTE: { licht: Waarden; donker: Waarden } = {
  licht: { bg: '#f6f3ec', panel: '#ffffff', surface: '#f2ede3', surface2: '#e8e1d2', line: '#d5cbb8', text: '#1d1912', muted: '#524838', faint: '#635847', accent: '#855800', accentText: '#ffffff', accentSoft: '#f5ead1' },
  donker: { bg: '#12100d', panel: '#1b1813', surface: '#231f19', surface2: '#2d2820', line: '#423a2e', text: '#f6f1e7', muted: '#c8beae', faint: '#a89d8b', accent: '#e8b84b', accentText: '#141008', accentSoft: '#352b17' },
};

export const KLASSIEK_WIT: Waarden = {
  bg: '#f6f7f9', panel: '#ffffff', surface: '#f1f3f6', surface2: '#e7eaf0', line: '#d5dae2',
  text: '#111418', muted: '#3f4753', faint: '#525b68', accent: '#181c24', accentText: '#ffffff', accentSoft: '#ebedf2',
};

export const KLASSIEK_WIT_MODI: { licht: Waarden; donker: Waarden } = {
  licht: KLASSIEK_WIT,
  donker: {
    bg: '#12151a', panel: '#191d24', surface: '#20252e', surface2: '#282e39', line: '#373f4d',
    text: '#f3f5f8', muted: '#bcc4d0', faint: '#9ca5b4', accent: '#e5e9f0', accentText: '#12151a', accentSoft: '#252b36',
  },
};

export const KLASSIEK_ZWART: Waarden = {
  bg: '#0c0e12', panel: '#14171d', surface: '#1a1e26', surface2: '#222731', line: '#2e3542',
  text: '#f3f4f6', muted: '#b8c0cc', faint: '#9aa3b2', accent: '#f3f4f6', accentText: '#0c0e12', accentSoft: '#202530',
};

export const KLASSIEK_ZWART_MODI: { licht: Waarden; donker: Waarden } = {
  licht: {
    bg: '#f3f4f6', panel: '#ffffff', surface: '#eceef2', surface2: '#e2e5eb', line: '#cfd4dd',
    text: '#0c0e12', muted: '#3b414c', faint: '#4f5664', accent: '#14171d', accentText: '#ffffff', accentSoft: '#e6e9ef',
  },
  donker: KLASSIEK_ZWART,
};

export function klassiekWaarden(soort: 'klassiek-wit' | 'klassiek-zwart', s: Sectie): { licht: Waarden; donker: Waarden } {
  const basis = soort === 'klassiek-wit' ? KLASSIEK_WIT_MODI : KLASSIEK_ZWART_MODI;
  const k = ACCENT_KLEUREN[DIENST_ACCENT[s]];
  const L = k.licht.hoofd, D = k.donker.hoofd;
  const softL = meng(L, '#ffffff', 0.14);
  const accentL = totContrast(totContrast(totContrast(L, '#ffffff', 4.6, '#000000'), basis.licht.bg, 4.6, '#000000'), softL, 4.6, '#000000');
  const softD = meng(D, basis.donker.panel, 0.2);
  const accentD = totContrast(totContrast(D, basis.donker.panel, 4.6, '#ffffff'), softD, 4.6, '#ffffff');
  return {
    licht: { ...basis.licht, accent: accentL, accentText: '#ffffff', accentSoft: softL },
    donker: { ...basis.donker, accent: accentD, accentText: '#10161c', accentSoft: softD },
  };
}

export function kleurWaarden(s: Sectie): { licht: Waarden; donker: Waarden } {
  const k = ACCENT_KLEUREN[DIENST_ACCENT[s]];
  const L = k.licht.hoofd, D = k.donker.hoofd;
  const bgL = meng(L, '#f7f8fa', 0.05), panelL = meng(L, '#ffffff', 0.02);
  const accentL = totContrast(totContrast(L, '#ffffff', 4.6, '#000000'), bgL, 4.6, '#000000');
  const softL = meng(L, '#ffffff', 0.14);
  const bgD = meng(D, '#14181d', 0.05), panelD = meng(D, '#20262d', 0.06);
  const softD = meng(D, '#20262d', 0.2);
  return {
    licht: { bg: bgL, panel: panelL, surface: meng(L, '#f1f3f5', 0.06), surface2: meng(L, '#e7ebef', 0.1), line: meng(L, '#d5dbe1', 0.16), text: '#17212b', muted: '#4b5563', faint: '#5f6873', accent: totContrast(accentL, softL, 4.6, '#000000'), accentText: '#ffffff', accentSoft: softL },
    donker: { bg: bgD, panel: panelD, surface: meng(D, '#29313a', 0.08), surface2: meng(D, '#35404b', 0.1), line: meng(D, '#46515c', 0.14), text: '#f3f6f8', muted: '#c3cbd5', faint: '#aeb9c4', accent: totContrast(D, softD, 4.6, '#ffffff'), accentText: '#10161c', accentSoft: softD },
  };
}

const vars = (w: Waarden) => `--bg:${w.bg};--panel:${w.panel};--surface:${w.surface};--surface2:${w.surface2};--line:${w.line};--text:${w.text};--muted:${w.muted};--faint:${w.faint};--accent:${w.accent};--accentText:${w.accentText};--accent-soft:${w.accentSoft}`;
const mqVlakVars = (w: Waarden, donker: boolean) =>
  `color-scheme:${donker ? 'dark' : 'light'};--mq-bg:${w.bg};--mq-bg-2:${w.panel};--mq-oppervlak:${w.panel};--mq-oppervlak-2:${w.surface};--mq-tekst:${w.text};--mq-gedempt:${w.muted};--mq-stil:${w.faint};--mq-held-bg:${w.panel};--mq-held-tekst:${w.text};--mq-held-gedempt:${w.muted};--mq-held-stil:${w.faint};--mq-zijbalk-glas:${w.panel};--mq-bovenbalk-glas:${w.bg};--mq-rail-glas:${w.panel};--mq-popover-glas:${w.panel}`;
const mqAccentVars = (w: Waarden) =>
  `--mq-accent:${w.accent};--mq-accent-op:${w.accentText};--mq-nacht-accent:${w.accent};--mq-kaart-accent:${w.accent};--mq-knop-primair-bg:${w.accent};--mq-knop-primair-tekst:${w.accentText}`;
const boot = (w: Waarden) => `--boot-bg:${w.bg};--boot-panel:${w.panel};--boot-line:${w.line};--boot-text:${w.text};--boot-muted:${w.muted};--boot-accent:${w.accent}`;

/** Regels voor de app (overschrijven de thema-variabelen; html.palet-… weegt zwaarder dan .canonical-chrome.theme-…). */
export function paletCss(): string {
  const r: string[] = ['/* GEGENEREERD door scripts/thema-css.mjs uit src/thema/paletten.ts — niet met de hand wijzigen. */'];
  const kleurBasis = kleurWaarden('hub');
  r.push(`html.palet-kleur.theme-light,html.palet-kleur .theme-light{${vars(kleurBasis.licht)};--shadow:rgba(22,31,41,.12)}`);
  r.push(`html.palet-kleur.theme-dark,html.palet-kleur .theme-dark{${vars(kleurBasis.donker)};--shadow:rgba(0,0,0,.32)}`);
  r.push(`html.palet-maquette.theme-light,html.palet-maquette .theme-light{${vars(MAQUETTE.licht)};${mqAccentVars(MAQUETTE.licht)};--shadow:rgba(42,33,16,.09)}`);
  r.push(`html.palet-maquette.theme-dark,html.palet-maquette .theme-dark{${vars(MAQUETTE.donker)};${mqAccentVars(MAQUETTE.donker)};--shadow:rgba(0,0,0,.30)}`);
  r.push(`html.palet-klassiek-wit.theme-light,html.palet-klassiek-wit .theme-light{${vars(KLASSIEK_WIT_MODI.licht)};--shadow:rgba(15,23,42,.05)}`);
  r.push(`html.palet-klassiek-wit.theme-dark,html.palet-klassiek-wit .theme-dark,html.palet-klassiek-wit.donker{${vars(KLASSIEK_WIT_MODI.donker)};${mqVlakVars(KLASSIEK_WIT_MODI.donker, true)};${mqAccentVars(KLASSIEK_WIT_MODI.donker)};--shadow:rgba(0,0,0,.28)}`);
  r.push(`html.palet-klassiek-zwart.theme-light,html.palet-klassiek-zwart .theme-light{${vars(KLASSIEK_ZWART_MODI.licht)};${mqVlakVars(KLASSIEK_ZWART_MODI.licht, false)};${mqAccentVars(KLASSIEK_ZWART_MODI.licht)};--shadow:rgba(15,23,42,.06)}`);
  r.push(`html.palet-klassiek-zwart.theme-dark,html.palet-klassiek-zwart .theme-dark,html.palet-klassiek-zwart.donker{${vars(KLASSIEK_ZWART_MODI.donker)};--shadow:rgba(0,0,0,.32)}`);
  for (const s of SECTIES) {
    const w = kleurWaarden(s), sel = `html.palet-kleur[data-presentation-service="${s}"]`;
    r.push(`${sel}.theme-light,${sel} .theme-light{${vars(w.licht)}}`);
    r.push(`${sel}.theme-dark,${sel} .theme-dark{${vars(w.donker)}}`);
    for (const klassiek of ['klassiek-wit', 'klassiek-zwart'] as const) {
      const kw = klassiekWaarden(klassiek, s), ksel = `html.palet-${klassiek}[data-presentation-service="${s}"]`;
      r.push(`${ksel}.theme-light,${ksel} .theme-light{${vars(kw.licht)};${mqAccentVars(kw.licht)}}`);
      r.push(`${ksel}.theme-dark,${ksel} .theme-dark,${ksel}.donker{${vars(kw.donker)};${mqAccentVars(kw.donker)}}`);
    }
  }
  for (const a of ACCENTEN) {
    const ak = ACCENT_KLEUREN[a];
    r.push(`html:is(.palet-klassiek-wit,.palet-klassiek-zwart).theme-light :is(.canonical-chrome,.zijbalk-voorbeeld) [data-accent="${a}"]:not(#_mq):not(#_mq2),html:is(.palet-klassiek-wit,.palet-klassiek-zwart) .theme-light :is(.canonical-chrome,.zijbalk-voorbeeld) [data-accent="${a}"]:not(#_mq):not(#_mq2){--a:${ak.licht.hoofd};--a2:${ak.licht.sub}}`);
    r.push(`html:is(.palet-klassiek-wit,.palet-klassiek-zwart).theme-dark :is(.canonical-chrome,.zijbalk-voorbeeld) [data-accent="${a}"]:not(#_mq):not(#_mq2),html:is(.palet-klassiek-wit,.palet-klassiek-zwart) .theme-dark :is(.canonical-chrome,.zijbalk-voorbeeld) [data-accent="${a}"]:not(#_mq):not(#_mq2){--a:${ak.donker.hoofd};--a2:${ak.donker.sub}}`);
  }
  return `${r.join('\n')}\n`;
}
/** Regels voor het opstartscherm (index.html), zodat het eerste beeld al het juiste palet heeft. */
export function bootCss(): string {
  const kleurBasis = kleurWaarden('hub');
  const r = [
    `html.palet-kleur.theme-light{${boot(kleurBasis.licht)}}`,
    `html.palet-kleur.theme-dark{${boot(kleurBasis.donker)}}`,
    `html.palet-maquette.theme-light{${boot(MAQUETTE.licht)}}`,
    `html.palet-maquette.theme-dark{${boot(MAQUETTE.donker)}}`,
    `html.palet-klassiek-wit.theme-light{${boot(KLASSIEK_WIT_MODI.licht)}}`,
    `html.palet-klassiek-wit.theme-dark{${boot(KLASSIEK_WIT_MODI.donker)}}`,
    `html.palet-klassiek-zwart.theme-light{${boot(KLASSIEK_ZWART_MODI.licht)}}`,
    `html.palet-klassiek-zwart.theme-dark{${boot(KLASSIEK_ZWART_MODI.donker)}}`,
  ];
  for (const s of SECTIES) {
    const w = kleurWaarden(s), sel = `html.palet-kleur[data-presentation-service="${s}"]`;
    r.push(`${sel}.theme-light{${boot(w.licht)}}`, `${sel}.theme-dark{${boot(w.donker)}}`);
    for (const klassiek of ['klassiek-wit', 'klassiek-zwart'] as const) {
      const kw = klassiekWaarden(klassiek, s), ksel = `html.palet-${klassiek}[data-presentation-service="${s}"]`;
      r.push(`${ksel}.theme-light{${boot(kw.licht)}}`, `${ksel}.theme-dark{${boot(kw.donker)}}`);
    }
  }
  return r.join('');
}
