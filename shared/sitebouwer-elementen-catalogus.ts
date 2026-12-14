// SITEBOUWER-009 — повний каталог із 16 категорій елементів Blueprint, санітизатори багатого тексту / SVG / Lottie JSON.
// Чистий модуль: без node:*, без DOM, без Array.at, без String.replaceAll.
import { AFBEELDING_MASKERS, zoekAfbeeldingMasker } from './sitebouwer-maskers';
import {
  maakId,
  veiligeHref,
  type BouwerTaal,
  type SiteElement,
  type SiteThemaTokens,
} from './sitebouwer-model';

export interface ElementVariantDef {
  id: string;
  titel: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
}

export interface ElementCategorieDef {
  id: string;
  titel: { uk: string; nl: string };
  soorten: string[];
  varianten: readonly ElementVariantDef[];
}

const STANDAARD_THEMA: SiteThemaTokens = {
  merkId: 'harmony-warm',
  naam: 'Гармонія Світла · Harmonie Licht',
  primair: '#0f766e',
  secundair: '#115e59',
  achtergrond: '#ffffff',
  oppervlak: '#f4f7f6',
  tekst: '#0f172a',
  gedempt: '#475569',
  rand: '#cbd5e1',
  kopLettertype: 'Georgia, "Times New Roman", serif',
  tekstLettertype: '"Segoe UI", system-ui, -apple-system, sans-serif',
  straalPx: 14,
  schaduw: 'zacht',
};

const t = (taal: BouwerTaal, uk: string, nl: string): string => (taal === 'uk' ? uk : nl);

function contrastVoor(hex: string): string {
  const s = String(hex || '').replace('#', '');
  if (s.length === 6) {
    const r = parseInt(s.slice(0, 2), 16);
    const g = parseInt(s.slice(2, 4), 16);
    const b = parseInt(s.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum > 0.62) return '#0f172a';
  }
  return '#ffffff';
}

// ---------------- Санітизатор багатого тексту (RTE) ----------------

const TOEGESTANE_RTE_TAGS = new Set([
  'strong', 'em', 'b', 'i', 'u', 's', 'a', 'span', 'blockquote', 'ul', 'ol', 'li', 'br', 'p',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

const GEVAARLIJKE_BLOK_TAGS = /<(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const ZELFSLUITENDE_GEVAAR_TAGS = /<(script|style|iframe|object|embed|svg|meta|link|base|template)\b[^>]*\/?>/gi;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;

function saneerInlineCss(raw: string): string {
  const toegestaan = [
    'color', 'background-color', 'font-family', 'font-size', 'line-height', 'letter-spacing',
    'text-transform', 'text-shadow', '-webkit-text-stroke', 'font-weight', 'font-style', 'text-decoration',
  ];
  const delen = String(raw || '').split(';');
  const schoon: string[] = [];
  for (const deel of delen) {
    const idx = deel.indexOf(':');
    if (idx < 0) continue;
    const eig = deel.slice(0, idx).trim().toLowerCase();
    const val = deel.slice(idx + 1).trim();
    if (!toegestaan.includes(eig)) continue;
    if (/url\s*\(|expression\s*\(|javascript:|vbscript:|behavior:/i.test(val)) continue;
    if (!val || /[<>]/.test(val)) continue;
    schoon.push(`${eig}: ${val}`);
  }
  return schoon.join('; ');
}

function saneerRteAttributen(tag: string, rawAttrs: string): string {
  if (!rawAttrs.trim()) return '';
  const attrRe = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const uit: string[] = [];
  let targetBlank = false;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const naam = m[1].toLowerCase();
    const waarde = m[2] ?? m[3] ?? m[4] ?? '';
    if (naam.startsWith('on')) continue;

    if (tag === 'a') {
      if (naam === 'href') {
        const veilig = veiligeHref(waarde);
        uit.push(`href="${veilig.replace(/"/g, '&quot;')}"`);
      } else if (naam === 'target' && (waarde === '_blank' || waarde === '_self')) {
        targetBlank = waarde === '_blank';
        uit.push(`target="${waarde}"`);
      } else if (naam === 'rel') {
        const relSchoon = waarde.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
        if (relSchoon) uit.push(`rel="${relSchoon}"`);
      }
    } else if (tag === 'span') {
      if (naam === 'style') {
        const css = saneerInlineCss(waarde);
        if (css) uit.push(`style="${css.replace(/"/g, '&quot;')}"`);
      } else if (naam === 'class') {
        const cls = waarde.replace(/[^a-zA-Z0-9_\s-]/g, '').trim();
        if (cls) uit.push(`class="${cls}"`);
      } else if (naam === 'dir' && (waarde === 'ltr' || waarde === 'rtl')) {
        uit.push(`dir="${waarde}"`);
      }
    } else if (
      (tag === 'blockquote' || tag === 'p' || /^h[1-6]$/.test(tag))
      && naam === 'dir'
      && (waarde === 'ltr' || waarde === 'rtl')
    ) {
      uit.push(`dir="${waarde}"`);
    }
  }
  if (tag === 'a' && targetBlank && !uit.some((a) => a.startsWith('rel='))) {
    uit.push('rel="noopener noreferrer"');
  }
  return uit.length ? ` ${uit.join(' ')}` : '';
}

/**
 * Санітизатор багатого тексту: видаляє `<script>`, `on*`, небезпечні URI (`javascript:`, `data:`),
 * дозволяючи лише `strong, em, b, i, u, s, a, span, ul, ol, li, br, p, h1..h6, blockquote`.
 */
export function saneerRijkeTekstHtml(rawHtml: string): string {
  const zonderGevaar = String(rawHtml || '')
    .replace(HTML_COMMENT_RE, '')
    .replace(GEVAARLIJKE_BLOK_TAGS, '')
    .replace(ZELFSLUITENDE_GEVAAR_TAGS, '');

  return zonderGevaar.replace(/<\/?([a-zA-Z0-9]+)\b([^>]*)>/g, (vol, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!TOEGESTANE_RTE_TAGS.has(tag)) return '';
    if (vol.startsWith('</')) return `</${tag}>`;
    if (tag === 'br') return '<br />';
    const attrs = saneerRteAttributen(tag, rawAttrs || '');
    return `<${tag}${attrs}>`;
  });
}

// ---------------- Санітизатор SVG-векторів (перефарбовувані іконки та графіка) ----------------

const TOEGESTANE_SVG_TAGS = new Set([
  'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse',
  'g', 'defs', 'clippath', 'lineargradient', 'radialgradient', 'stop', 'title', 'desc',
]);

const TOEGESTANE_SVG_ATTRS = new Set([
  'viewbox', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'd', 'cx', 'cy', 'r', 'rx', 'ry',
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'transform', 'opacity',
  'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'offset',
  'stop-color', 'stop-opacity', 'id', 'aria-hidden', 'role', 'focusable',
]);

/** Очищує SVG-розмітку від скриптів, foreignObject, подій on* та зовнішніх посилань. */
export function saneerSvgBron(rawSvg: string): string {
  const ruw = String(rawSvg || '')
    .replace(HTML_COMMENT_RE, '')
    .replace(/<(script|foreignobject|iframe|object|embed|style|animate|set)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|foreignobject|iframe|object|embed|style|animate|set)\b[^>]*\/?>/gi, '');

  const uit = ruw.replace(/<\/?([a-zA-Z0-9:-]+)\b([^>]*?)(\/?)>/g, (vol, rawTag: string, rawAttrs: string, selfClose: string) => {
    const tag = rawTag.toLowerCase();
    if (!TOEGESTANE_SVG_TAGS.has(tag)) return '';
    if (vol.startsWith('</')) return `</${tag}>`;

    const attrRe = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    const attrs: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(rawAttrs || '')) !== null) {
      const naam = m[1].toLowerCase();
      const val = (m[2] ?? m[3] ?? m[4] ?? '').trim();
      if (naam.startsWith('on') || naam === 'href' || naam === 'xlink:href') continue;
      if (!TOEGESTANE_SVG_ATTRS.has(naam)) continue;
      if (/javascript:|vbscript:|data:|url\s*\(|expression\s*\(/i.test(val)) continue;
      const veiligeVal = val.replace(/["<>]/g, '');
      const echteNaam = naam === 'viewbox' ? 'viewBox' : naam;
      attrs.push(`${echteNaam}="${veiligeVal}"`);
    }
    if (tag === 'svg' && !attrs.some((a) => a.startsWith('viewBox='))) {
      attrs.push('viewBox="0 0 64 64"');
    }
    const sluit = selfClose === '/' || vol.endsWith('/>') ? ' /' : '';
    return `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}${sluit}>`;
  }).trim();

  if (!uit.toLowerCase().includes('<svg')) {
    return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><circle cx="32" cy="32" r="24" /></svg>';
  }
  return uit;
}

// ---------------- Санітизатор та модель Lottie JSON (підмножина без lottie-web) ----------------

export interface LottieVormItem {
  soort: 'cirkel' | 'rechthoek' | 'pad';
  kleur: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dx?: number;
  dy?: number;
  schaalStart?: number;
  schaalEinde?: number;
  rotatieGraden?: number;
  opacityStart?: number;
  opacityEinde?: number;
  padD?: string;
}

export interface LottieAnimatieSubset {
  v?: string;
  nm?: string;
  w: number;
  h: number;
  fr: number;
  ip: number;
  op: number;
  vormen: LottieVormItem[];
}

const GEVAARLIJKE_JSON_SLEUTELS = new Set(['__proto__', 'constructor', 'prototype']);

function klemGetal(v: unknown, min: number, max: number, def: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}

function veiligeKleurUitLottie(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim())) {
    return v.trim();
  }
  if (Array.isArray(v) && v.length >= 3) {
    const nums = v.slice(0, 3).map((x) => Number(x));
    if (nums.every((n) => Number.isFinite(n))) {
      const schaal = nums.every((n) => n <= 1) ? 255 : 1;
      const r = Math.round(klemGetal(nums[0] * schaal, 0, 255, 15));
      const g = Math.round(klemGetal(nums[1] * schaal, 0, 255, 118));
      const b = Math.round(klemGetal(nums[2] * schaal, 0, 255, 110));
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }
  }
  return fallback;
}

/** Валідує та очищує Lottie JSON у безпечну підмножину для чисто-JS рендерера без lottie-web. */
export function saneerLottieJson(rawJson: string): { ok: boolean; data: LottieAnimatieSubset | null; fout?: string } {
  const tekst = String(rawJson || '').trim();
  if (!tekst || tekst.length > 120_000) {
    return { ok: false, data: null, fout: 'LOTTIE_JSON_LEEG_OF_TE_GROOT' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(tekst, (key, val) => (GEVAARLIJKE_JSON_SLEUTELS.has(key) ? undefined : val));
  } catch {
    return { ok: false, data: null, fout: 'LOTTIE_JSON_ONGELDIG' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, data: null, fout: 'LOTTIE_OBJECT_VEREIST' };
  }
  const obj = parsed as Record<string, unknown>;
  const w = Math.round(klemGetal(obj.w, 32, 1024, 160));
  const h = Math.round(klemGetal(obj.h, 32, 1024, 160));
  const fr = klemGetal(obj.fr, 1, 120, 30);
  const ip = klemGetal(obj.ip, 0, 3600, 0);
  const op = Math.max(ip + 1, klemGetal(obj.op, 2, 7200, 60));

  const vormen: LottieVormItem[] = [];
  if (Array.isArray(obj.vormen)) {
    for (const v of obj.vormen.slice(0, 24)) {
      if (!v || typeof v !== 'object') continue;
      const item = v as Record<string, unknown>;
      const soort = item.soort === 'rechthoek' || item.soort === 'pad' ? item.soort : 'cirkel';
      vormen.push({
        soort,
        kleur: veiligeKleurUitLottie(item.kleur, '#0f766e'),
        x: klemGetal(item.x, -w, w * 2, w / 2),
        y: klemGetal(item.y, -h, h * 2, h / 2),
        w: klemGetal(item.w, 4, w, 40),
        h: klemGetal(item.h, 4, h, 40),
        dx: klemGetal(item.dx, -w, w, 0),
        dy: klemGetal(item.dy, -h, h, 0),
        schaalStart: klemGetal(item.schaalStart, 0.1, 3, 0.85),
        schaalEinde: klemGetal(item.schaalEinde, 0.1, 3, 1.15),
        rotatieGraden: klemGetal(item.rotatieGraden, -720, 720, 0),
        opacityStart: klemGetal(item.opacityStart, 0, 1, 0.7),
        opacityEinde: klemGetal(item.opacityEinde, 0, 1, 1),
        ...(typeof item.padD === 'string' && /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/.test(item.padD)
          ? { padD: item.padD.slice(0, 600) }
          : {}),
      });
    }
  } else if (Array.isArray(obj.layers)) {
    // Підтримка стандартної структури шарів Lottie (ks + shapes)
    for (const layerRaw of obj.layers.slice(0, 24)) {
      if (!layerRaw || typeof layerRaw !== 'object') continue;
      const layer = layerRaw as Record<string, unknown>;
      const ks = (layer.ks && typeof layer.ks === 'object' ? layer.ks : {}) as Record<string, unknown>;
      const posArr = Array.isArray((ks.p as Record<string, unknown> | undefined)?.k)
        ? ((ks.p as Record<string, unknown>).k as unknown[])
        : [w / 2, h / 2];
      const lx = typeof posArr[0] === 'number' ? klemGetal(posArr[0], 0, w, w / 2) : w / 2;
      const ly = typeof posArr[1] === 'number' ? klemGetal(posArr[1], 0, h, h / 2) : h / 2;
      let kleur = '#0f766e';
      let soort: 'cirkel' | 'rechthoek' = 'cirkel';
      let sw = 48;
      let sh = 48;
      if (Array.isArray(layer.shapes)) {
        for (const shp of layer.shapes) {
          if (!shp || typeof shp !== 'object') continue;
          const sObj = shp as Record<string, unknown>;
          if (sObj.ty === 'rc') soort = 'rechthoek';
          if (sObj.ty === 'fl' && sObj.c && typeof sObj.c === 'object') {
            kleur = veiligeKleurUitLottie((sObj.c as Record<string, unknown>).k, kleur);
          }
          if (sObj.s && typeof sObj.s === 'object' && Array.isArray((sObj.s as Record<string, unknown>).k)) {
            const sk = (sObj.s as Record<string, unknown>).k as unknown[];
            sw = klemGetal(sk[0], 8, w, 48);
            sh = klemGetal(sk[1], 8, h, 48);
          }
        }
      }
      vormen.push({
        soort,
        kleur,
        x: lx,
        y: ly,
        w: sw,
        h: sh,
        dx: 0,
        dy: -8,
        schaalStart: 0.9,
        schaalEinde: 1.08,
        rotatieGraden: typeof layer.ind === 'number' && layer.ind % 2 === 0 ? 15 : 0,
        opacityStart: 0.72,
        opacityEinde: 1,
      });
    }
  }

  if (vormen.length === 0) {
    vormen.push({
      soort: 'cirkel',
      kleur: '#0f766e',
      x: w / 2,
      y: h / 2,
      w: Math.round(w * 0.42),
      h: Math.round(h * 0.42),
      schaalStart: 0.85,
      schaalEinde: 1.15,
      opacityStart: 0.75,
      opacityEinde: 1,
    });
  }

  return {
    ok: true,
    data: {
      ...(typeof obj.v === 'string' ? { v: obj.v.slice(0, 20) } : {}),
      ...(typeof obj.nm === 'string' ? { nm: obj.nm.slice(0, 60) } : {}),
      w,
      h,
      fr,
      ip,
      op,
      vormen,
    },
  };
}

export const STANDAARD_LOTTIE_JSON = JSON.stringify({
  v: '5.7.4',
  nm: 'PulsHarmonie',
  w: 160,
  h: 160,
  fr: 30,
  ip: 0,
  op: 60,
  vormen: [
    { soort: 'cirkel', kleur: '#0f766e', x: 80, y: 80, w: 96, h: 96, schaalStart: 0.82, schaalEinde: 1.08, opacityStart: 0.25, opacityEinde: 0.55 },
    { soort: 'cirkel', kleur: '#14b8a6', x: 80, y: 80, w: 54, h: 54, schaalStart: 0.94, schaalEinde: 1.04, opacityStart: 0.85, opacityEinde: 1 },
    { soort: 'rechthoek', kleur: '#ffffff', x: 80, y: 80, w: 22, h: 22, rotatieGraden: 90, schaalStart: 0.9, schaalEinde: 1.05, opacityStart: 0.9, opacityEinde: 1 },
  ],
});

const STANDAARD_SVG_ICOON = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M32 8l7 14 15 2-11 11 3 15-14-7-14 7 3-15L10 24l15-2z" /></svg>';
const STANDAARD_SVG_VECTOR = '<svg viewBox="0 0 120 80" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="10" y="10" width="100" height="60" rx="14" opacity="0.2" fill="currentColor" /><path d="M24 54 C42 22, 78 62, 96 26" stroke-linecap="round" /><circle cx="96" cy="26" r="5" fill="currentColor" /></svg>';

// ---------------- 16 Категорій елементів Blueprint ----------------

export const ELEMENT_CATEGORIEEN: readonly ElementCategorieDef[] = [
  {
    id: 'tekst',
    titel: { uk: 'Текст і заголовки', nl: 'Tekst & Koppen' },
    soorten: ['kop', 'tekst', 'blockquote'],
    varianten: [
      { id: 'h1', titel: { uk: 'Головний заголовок H1', nl: 'Hoofdkop H1' }, beschrijving: { uk: 'Великий заголовок першого рівня', nl: 'Prominente H1-paginakop' } },
      { id: 'kop', titel: { uk: 'Заголовок розділу H2', nl: 'Sectiekop H2' }, beschrijving: { uk: 'Підзаголовок для секцій', nl: 'Structuurkop voor secties' } },
      { id: 'tekst', titel: { uk: 'Абзац тексту', nl: 'Alineatekst' }, beschrijving: { uk: 'Основний текстовий блок з RTE', nl: 'Broodtekstblok met inline RTE' } },
      { id: 'blockquote', titel: { uk: 'Цитата (Blockquote)', nl: 'Citaat (Blockquote)' }, beschrijving: { uk: 'Семантичне виділення цитати', nl: 'Semantisch citaatblok' } },
    ],
  },
  {
    id: 'afbeelding',
    titel: { uk: 'Зображення і маски', nl: 'Afbeeldingen & Maskers' },
    soorten: ['afbeelding', 'afbeelding-masker', 'afbeelding-fit', 'afbeelding-prop'],
    varianten: [
      { id: 'afbeelding', titel: { uk: 'Фото (Fill + Focal)', nl: 'Afbeelding (Fill)' }, beschrijving: { uk: 'Заповнення з фокусною точкою', nl: 'Vullend met brandpunt' } },
      { id: 'afbeelding-fit', titel: { uk: 'Фото (Fit / Contain)', nl: 'Afbeelding (Fit)' }, beschrijving: { uk: 'Повний кадр без обрізання', nl: 'Volledig kader zonder bijsnijden' } },
      { id: 'afbeelding-prop', titel: { uk: 'Пропорційне фото', nl: 'Proportioneel beeld' }, beschrijving: { uk: 'Зберігає природні пропорції', nl: 'Behoudt beeldverhouding' } },
      { id: 'afbeelding-masker', titel: { uk: 'Фото з векторною маскою', nl: 'Afbeelding met masker' }, beschrijving: { uk: '48 SVG/CSS масок форми', nl: '48 SVG/CSS-vormmaskers' } },
    ],
  },
  {
    id: 'knop',
    titel: { uk: 'Кнопки дії', nl: 'Knoppen' },
    soorten: ['knop-primair', 'knop-secundair', 'knop-extra'],
    varianten: [
      { id: 'knop-primair', titel: { uk: 'Основна кнопка', nl: 'Primaire knop' }, beschrijving: { uk: 'Головний заклик до дії бренду', nl: 'Hoofdactieknop van het merk' } },
      { id: 'knop-secundair', titel: { uk: 'Другорядна кнопка', nl: 'Secundaire knop' }, beschrijving: { uk: 'Контурний акцентний стиль', nl: 'Secundaire omlijnde knop' } },
      { id: 'knop-extra', titel: { uk: 'Додаткова кнопка', nl: 'Extra knop' }, beschrijving: { uk: 'М’яка нейтральна кнопка', nl: 'Subtiele extra knop' } },
    ],
  },
  {
    id: 'grafiek',
    titel: { uk: 'Графіка та SVG-вектори', nl: 'Grafiek & Vectoren' },
    soorten: ['vorm', 'icoon', 'vector', 'lijn'],
    varianten: [
      { id: 'icoon', titel: { uk: 'SVG-іконка (перефарбовувана)', nl: 'SVG-icoon (kleurbaar)' }, beschrijving: { uk: 'Безпечний вектор через currentColor', nl: 'Veilige vector met currentColor' } },
      { id: 'vector', titel: { uk: 'Векторна ілюстрація', nl: 'Vectorillustratie' }, beschrijving: { uk: 'Декоративний SVG-елемент', nl: 'Decoratief SVG-element' } },
      { id: 'vorm', titel: { uk: 'Бейдж / Пілюля', nl: 'Vorm / Pilbadge' }, beschrijving: { uk: 'Акцентна плашка чи фігура', nl: 'Accentlabel of vorm' } },
      { id: 'lijn', titel: { uk: 'Розділова лінія', nl: 'Scheidingslijn' }, beschrijving: { uk: 'Горизонтальний роздільник', nl: 'Horizontale lijn' } },
    ],
  },
  {
    id: 'blog',
    titel: { uk: 'Блог і публікації', nl: 'Blog & Artikelen' },
    soorten: ['blog-feed', 'blog-kaart'],
    varianten: [
      { id: 'blog-feed', titel: { uk: 'Стрічка публікацій блогу', nl: 'Blogoverzicht' }, beschrijving: { uk: 'Динамічні картки статей', nl: 'Dynamisch overzicht van berichten' } },
      { id: 'blog-kaart', titel: { uk: 'Картка статті', nl: 'Artikelkaart' }, beschrijving: { uk: 'Заголовок, автор та час читання', nl: 'Titel, auteur en leestijd' } },
    ],
  },
  {
    id: 'kader',
    titel: { uk: 'Кадри та контейнери', nl: 'Kaders & Containers' },
    soorten: ['container', 'stack-h', 'stack-v', 'slideshow', 'tabs'],
    varianten: [
      { id: 'container', titel: { uk: 'Вільний контейнер', nl: 'Container' }, beschrijving: { uk: 'Група дочірніх елементів', nl: 'Groep voor elementen' } },
      { id: 'stack-h', titel: { uk: 'Горизонтальний стек', nl: 'Horizontale stapel' }, beschrijving: { uk: 'Гнучке вирівнювання в ряд', nl: 'Flexibele rij-uitlijning' } },
      { id: 'stack-v', titel: { uk: 'Вертикальний стек', nl: 'Verticale stapel' }, beschrijving: { uk: 'Упорядкований вертикальний потік', nl: 'Verticale kolomstapel' } },
      { id: 'slideshow', titel: { uk: 'Слайдшоу', nl: 'Diavoorstelling' }, beschrijving: { uk: 'Інтерактивна зміна слайдів', nl: 'Interactieve diashow' } },
      { id: 'tabs', titel: { uk: 'Вкладки (Tabs)', nl: 'Tabbladen (Tabs)' }, beschrijving: { uk: 'Доступні вкладки з ARIA', nl: 'Toegankelijke tabbladen' } },
    ],
  },
  {
    id: 'video-audio',
    titel: { uk: 'Відео та аудіо', nl: 'Video & Audio' },
    soorten: ['video', 'audio', 'achtergrond-video'],
    varianten: [
      { id: 'video', titel: { uk: 'Відеоплеєр', nl: 'Videospeler' }, beschrijving: { uk: 'Відео зі статичним постером', nl: 'Video met statische poster' } },
      { id: 'audio', titel: { uk: 'Аудіоплеєр', nl: 'Audiospeler' }, beschrijving: { uk: 'Подкаст або звуковий трек', nl: 'Podcast of geluidsfragment' } },
      { id: 'achtergrond-video', titel: { uk: 'Фонове відео з паузою', nl: 'Achtergrondvideo met pauze' }, beschrijving: { uk: 'Постер + кнопка Пауза/Старт', nl: 'Poster + toegankelijke pauzeknop' } },
    ],
  },
  {
    id: 'formulier',
    titel: { uk: 'Форми та підписки', nl: 'Formulieren' },
    soorten: ['formulier', 'nieuwsbrief'],
    varianten: [
      { id: 'formulier', titel: { uk: 'Контактна форма', nl: 'Contactformulier' }, beschrijving: { uk: 'Поля заявки з валідацією', nl: 'Aanvraagformulier met validatie' } },
      { id: 'nieuwsbrief', titel: { uk: 'Підписка на новини', nl: 'Nieuwsbriefformulier' }, beschrijving: { uk: 'Компактна форма e-mail підписки', nl: 'Compact aanmeldformulier' } },
    ],
  },
  {
    id: 'menu-zoeken',
    titel: { uk: 'Меню, навігація і пошук', nl: 'Menu’s & Site-zoeken' },
    soorten: ['menu-horizontaal', 'menu-verticaal', 'breadcrumbs', 'mobiel-menu', 'site-zoeken'],
    varianten: [
      { id: 'menu-horizontaal', titel: { uk: 'Горизонтальне меню', nl: 'Horizontaal menu' }, beschrijving: { uk: 'Навігація для шапки сайту', nl: 'Navigatiebalk voor de koptekst' } },
      { id: 'menu-verticaal', titel: { uk: 'Вертикальне меню', nl: 'Verticaal menu' }, beschrijving: { uk: 'Список посилань для футера чи колонки', nl: 'Linklijst voor zijbalk of voettekst' } },
      { id: 'breadcrumbs', titel: { uk: 'Хлібні крихти', nl: 'Kruimelpad' }, beschrijving: { uk: 'Шлях навігації по сторінках', nl: 'Navigatiepad (breadcrumbs)' } },
      { id: 'mobiel-menu', titel: { uk: 'Мобільне меню (діалог)', nl: 'Mobiel hamburgermenu' }, beschrijving: { uk: 'Доступний role="dialog" з Escape', nl: 'Toegankelijke role="dialog" met Escape' } },
      { id: 'site-zoeken', titel: { uk: 'Миттєвий пошук по сайту', nl: 'Direct site-zoeken' }, beschrijving: { uk: 'Клієнтський фільтр без затримок', nl: 'Directe zoekwidget over pagina’s' } },
    ],
  },
  {
    id: 'lightbox',
    titel: { uk: 'Спливні вікна (Lightbox)', nl: 'Lightbox' },
    soorten: ['lightbox-knop', 'lightbox-kaart'],
    varianten: [
      { id: 'lightbox-knop', titel: { uk: 'Кнопка запуску Lightbox', nl: 'Lightbox-knop' }, beschrijving: { uk: 'Відкриває модальне вікно role="dialog"', nl: 'Opent toegankelijke dialoog' } },
      { id: 'lightbox-kaart', titel: { uk: 'Картка із тригером Lightbox', nl: 'Lightbox-kaart' }, beschrijving: { uk: 'Інтерактивна картка зі спливним деталем', nl: 'Kaart die lightbox opent' } },
    ],
  },
  {
    id: 'lijst-repeater',
    titel: { uk: 'Списки, репітери та FAQ', nl: 'Lijsten, Repeaters & FAQ' },
    soorten: ['repeater', 'accordeon', 'stappen'],
    varianten: [
      { id: 'repeater', titel: { uk: 'CMS-репітер (синхронізований)', nl: 'CMS-repeater' }, beschrijving: { uk: 'Синхронізує шаблон картки з CMS', nl: 'Synchroniseert kaartsjabloon met CMS' } },
      { id: 'accordeon', titel: { uk: 'Акордеон / FAQ', nl: 'Accordeon / FAQ' }, beschrijving: { uk: 'Згортання питань із aria-expanded', nl: 'Uitklapvragen met aria-expanded' } },
      { id: 'stappen', titel: { uk: 'Покроковий список', nl: 'Stappenlijst' }, beschrijving: { uk: 'Нумеровані етапи процесу', nl: 'Genummerd stappenplan' } },
    ],
  },
  {
    id: 'galerij',
    titel: { uk: 'Галереї', nl: 'Galerijen' },
    soorten: ['galerij-raster', 'galerij-masonry', 'galerij-carrousel'],
    varianten: [
      { id: 'galerij-raster', titel: { uk: 'Галерея-сітка (Grid)', nl: 'Rastergalerij' }, beschrijving: { uk: 'Рівна сітка з відкриттям Lightbox', nl: 'Strak raster met lightbox' } },
      { id: 'galerij-masonry', titel: { uk: 'Мозаїчна галерея (Masonry)', nl: 'Masonry-galerij' }, beschrijving: { uk: 'Каскадні картки різної висоти', nl: 'Speelse verspringende kolommen' } },
      { id: 'galerij-carrousel', titel: { uk: 'Карусель робіт', nl: 'Carrouselgalerij' }, beschrijving: { uk: 'Горизонтальна стрічка слайдів', nl: 'Horizontale galerijband' } },
    ],
  },
  {
    id: 'sociaal',
    titel: { uk: 'Соціальні мережі та шеринг', nl: 'Sociaal & Delen' },
    soorten: ['sociaal-links', 'deel-knoppen'],
    varianten: [
      { id: 'sociaal-links', titel: { uk: 'Панель соцмереж', nl: 'Sociale kanalen' }, beschrijving: { uk: 'Посилання на профілі бренду', nl: 'Links naar sociale profielen' } },
      { id: 'deel-knoppen', titel: { uk: 'Кнопки «Поділитися»', nl: 'Deelknoppen' }, beschrijving: { uk: 'Копіювання лінку та швидке поширення', nl: 'Link kopiëren en delen' } },
    ],
  },
  {
    id: 'animatie-lottie',
    titel: { uk: 'Анімації та Lottie JSON', nl: 'Animaties & Lottie' },
    soorten: ['animatie-reveal', 'lottie'],
    varianten: [
      { id: 'animatie-reveal', titel: { uk: 'Блок з анімацією появи', nl: 'Animatieblok (Reveal)' }, beschrijving: { uk: '24 ефекти появи при прокрутці', nl: '24 scrolleffecten met fallback' } },
      { id: 'lottie', titel: { uk: 'Lottie JSON (без зовнішніх SDK)', nl: 'Lottie JSON-animatie' }, beschrijving: { uk: 'Векторний рушій з prefers-reduced-motion', nl: 'Zuivere JS-speler met reduced-motion' } },
    ],
  },
  {
    id: 'kaart-inbedden',
    titel: { uk: 'Карти OSM і код-пісочниця', nl: 'Kaarten & Code-inbedding' },
    soorten: ['kaart-osm', 'widget-zandbak'],
    varianten: [
      { id: 'kaart-osm', titel: { uk: 'Інтерактивна карта OpenStreetMap', nl: 'Interactieve OpenStreetMap' }, beschrijving: { uk: 'Тайли OSM + масштаб без платних ключів', nl: 'OSM-tegels en zoom zonder API-sleutel' } },
      { id: 'widget-zandbak', titel: { uk: 'Вбудований HTML/CSS/JS віджет', nl: 'Code-widget (zandbak)' }, beschrijving: { uk: 'Ізольований iframe sandbox="allow-scripts"', nl: 'Geïsoleerde iframe sandbox="allow-scripts"' } },
    ],
  },
  {
    id: 'ai-aanbod',
    titel: { uk: 'Пропозиції, запис і ШІ-блоки', nl: 'Aanbod, Afspraak & AI' },
    soorten: ['aanbod-kaart', 'afspraak-kaart'],
    varianten: [
      { id: 'aanbod-kaart', titel: { uk: 'Картка послуги / товару', nl: 'Aanbodkaart' }, beschrijving: { uk: 'Інтеграція з вітриною замовлень', nl: 'Direct gekoppeld aan aanbodengine' } },
      { id: 'afspraak-kaart', titel: { uk: 'Картка запису на консультацію', nl: 'Afspraakkaart' }, beschrijving: { uk: 'Тривалість, формат і перехід до бронювання', nl: 'Duur, kanaal en boekingsknop' } },
    ],
  },
];

/**
 * Створює повністю валідний `SiteElement` для будь-якої з 16 категорій Blueprint та її варіанта.
 */
export function maakStandaardElementVoorCategorie(
  categorieId: string,
  variantId: string,
  taal: BouwerTaal,
  thema: SiteThemaTokens = STANDAARD_THEMA,
): SiteElement {
  const fgOpPrimair = contrastVoor(thema.primair);
  const v = String(variantId || '').toLowerCase();
  const c = String(categorieId || '').toLowerCase();

  // Маска з 48 SVG/CSS масок (наприклад variantId = 'masker-cirkel' або 'afbeelding-masker')
  if (c === 'afbeelding' || v.startsWith('afbeelding') || v.startsWith('masker-')) {
    const maskerSleutel = v.startsWith('masker-') ? v.slice(7) : v === 'afbeelding-masker' ? 'boog-kader' : 'geen';
    const masker = zoekAfbeeldingMasker(maskerSleutel) ?? AFBEELDING_MASKERS[0];
    const passen: 'fill' | 'fit' | 'proportional' = v === 'afbeelding-fit'
      ? 'fit'
      : v === 'afbeelding-prop'
        ? 'proportional'
        : 'fill';
    return {
      id: maakId('el'),
      soort: 'afbeelding',
      variantSoort: v || 'afbeelding',
      naam: masker.id !== 'geen' ? masker.naam[taal] : t(taal, 'Зображення', 'Afbeelding'),
      alt: t(taal, 'Ілюстрація розділу', 'Sectie-afbeelding'),
      src: '',
      stijl: {
        achtergrond: thema.oppervlak,
        randKleur: thema.rand,
        randDiktePx: masker.id === 'geen' ? 1 : 0,
        straalPx: thema.straalPx,
        hoogte: passen === 'proportional' ? 'auto' : '220px',
        afbeeldingPassen: passen,
        focalPoint: { x: 50, y: 50 },
        maskerId: masker.id,
      },
    };
  }

  if (c === 'tekst' || v === 'h1' || v === 'kop' || v === 'tekst' || v === 'blockquote') {
    if (v === 'h1' || v === 'kop') {
      const niv: 1 | 2 = v === 'h1' ? 1 : 2;
      return {
        id: maakId('el'),
        soort: 'kop',
        variantSoort: v,
        tagNaam: v === 'h1' ? 'h1' : 'h2',
        niveau: niv,
        tekst: v === 'h1'
          ? t(taal, 'Головний заголовок вашої сторінки', 'Hoofdkop van uw pagina')
          : t(taal, 'Заголовок нового розділу', 'Nieuwe sectiekop'),
        stijl: {
          groottePx: v === 'h1' ? 44 : 32,
          gewicht: 700,
          regelhoogte: 1.18,
          tekstKleur: thema.tekst,
          typoToken: v === 'h1' ? 'H1' : 'H2',
        },
      };
    }
    if (v === 'blockquote') {
      const citaat = t(
        taal,
        'Якісний дизайн починається зі структури, доступності й поваги до уваги читача.',
        'Sterk ontwerp begint met helderheid, toegankelijkheid en respect voor de lezer.',
      );
      return {
        id: maakId('el'),
        soort: 'tekst',
        variantSoort: 'blockquote',
        tagNaam: 'blockquote',
        tekst: citaat,
        rijkeTekstHtml: saneerRijkeTekstHtml(`<blockquote dir="ltr"><em>${citaat}</em></blockquote>`),
        stijl: {
          groottePx: 18,
          regelhoogte: 1.6,
          tekstKleur: thema.tekst,
          achtergrond: thema.oppervlak,
          randKleur: thema.primair,
          randDiktePx: 2,
          paddingPx: 18,
          straalPx: thema.straalPx,
        },
      };
    }
    return {
      id: maakId('el'),
      soort: 'tekst',
      variantSoort: 'tekst',
      tagNaam: 'p',
      tekst: t(
        taal,
        'Двічі клацніть, щоб редагувати текст прямо на полотні з форматуванням і посиланнями.',
        'Dubbelklik om deze tekst rechtstreeks op het doek te bewerken met opmaak en links.',
      ),
      stijl: { groottePx: 16, gewicht: 400, regelhoogte: 1.65, tekstKleur: thema.gedempt, typoToken: 'P2' },
    };
  }

  if (c === 'knop' || v.startsWith('knop-')) {
    const knopVariant = v === 'knop-secundair' ? 'secundair' : v === 'knop-extra' ? 'extra' : 'primair';
    const isSec = knopVariant === 'secundair';
    const isExtra = knopVariant === 'extra';
    return {
      id: maakId('el'),
      soort: 'knop',
      variantSoort: v || 'knop-primair',
      tekst: isSec
        ? t(taal, 'Дізнатися більше', 'Meer informatie')
        : isExtra
          ? t(taal, 'Деталі', 'Details')
          : t(taal, 'Розпочати зараз', 'Nu starten'),
      actie: { soort: 'anker', doel: '#contact' },
      stijl: {
        knopVariant,
        achtergrond: isSec ? thema.achtergrond : isExtra ? thema.oppervlak : thema.primair,
        tekstKleur: isSec || isExtra ? thema.tekst : fgOpPrimair,
        randKleur: isSec ? thema.primair : isExtra ? thema.rand : 'transparent',
        randDiktePx: isSec || isExtra ? 1.5 : 0,
        straalPx: thema.straalPx,
        paddingPx: 14,
        minHoogte: 44,
        groottePx: 15,
        gewicht: 600,
      },
    };
  }

  if (c === 'grafiek' || v === 'icoon' || v === 'vector' || v === 'vorm' || v === 'lijn') {
    if (v === 'icoon' || v === 'vector') {
      const svg = saneerSvgBron(v === 'icoon' ? STANDAARD_SVG_ICOON : STANDAARD_SVG_VECTOR);
      return {
        id: maakId('el'),
        soort: 'vorm',
        variantSoort: v,
        naam: v === 'icoon' ? t(taal, 'SVG-іконка', 'SVG-icoon') : t(taal, 'Векторна графіка', 'Vectorafbeelding'),
        tekst: '',
        svgBron: svg,
        stijl: {
          tekstKleur: thema.primair,
          w: v === 'icoon' ? 56 : 160,
          minHoogte: v === 'icoon' ? 56 : 96,
          paddingPx: 8,
        },
        meta: { recolorable: true, svgKleur: thema.primair },
      };
    }
    if (v === 'lijn') {
      return {
        id: maakId('el'),
        soort: 'vorm',
        variantSoort: 'lijn',
        vorm: 'lijn',
        naam: t(taal, 'Розділова лінія', 'Scheidingslijn'),
        tekst: '',
        stijl: {
          breedte: '100%',
          hoogte: '2px',
          minHoogte: 2,
          achtergrond: thema.rand,
        },
      };
    }
    return {
      id: maakId('el'),
      soort: 'vorm',
      variantSoort: 'vorm',
      vorm: 'pil',
      tekst: t(taal, 'Новинка', 'Nieuw'),
      stijl: {
        achtergrond: thema.primair,
        tekstKleur: fgOpPrimair,
        straalPx: 999,
        paddingPx: 10,
        groottePx: 13,
        gewicht: 600,
      },
    };
  }

  if (c === 'blog' || v === 'blog-feed' || v === 'blog-kaart') {
    if (v === 'blog-kaart') {
      return {
        id: maakId('el'),
        soort: 'kaart',
        variantSoort: 'blog-kaart',
        naam: t(taal, 'Картка статті блогу', 'Blogartikelkaart'),
        tekst: t(taal, 'Як побудувати швидкий сайт без зайвих трекерів', 'Een snelle site bouwen zonder overbodige trackers'),
        subtekst: t(taal, '5 хв читання · Редакція', '5 min leestijd · Redactie'),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 20,
        },
        meta: { categorie: 'Gids', leestijdMin: 5 },
      };
    }
    return {
      id: maakId('el'),
      soort: 'repeater',
      variantSoort: 'blog-feed',
      naam: t(taal, 'Стрічка блогу', 'Blogfeed'),
      tekst: t(taal, 'Останні публікації', 'Laatste artikelen'),
      cmsBinding: {
        id: maakId('rep'),
        collectieSleutel: 'blog',
        titel: t(taal, 'Стрічка блогу', 'Blogartikelen'),
        indeling: 'kaarten',
        kolommen: 3,
        limiet: 6,
        alleenGepubliceerd: true,
        veldMapping: {
          titelVeld: 'titel',
          subtekstVeld: 'samenvatting',
          afbeeldingVeld: 'omslagUrl',
          datumVeld: 'gepubliceerdOp',
          badgeVeld: 'categorie',
        },
        leegTekst: t(taal, 'Додайте першу статтю у вкладці «Блог».', 'Voeg uw eerste bericht toe via het tabblad Blog.'),
      },
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        straalPx: thema.straalPx,
        paddingPx: 18,
      },
    };
  }

  if (c === 'kader' || v === 'container' || v === 'stack-h' || v === 'stack-v' || v === 'slideshow' || v === 'tabs') {
    if (v === 'slideshow') {
      return {
        id: maakId('el'),
        soort: 'container',
        variantSoort: 'slideshow',
        naam: t(taal, 'Слайдшоу', 'Diavoorstelling'),
        tekst: t(taal, 'Слайдшоу', 'Diavoorstelling'),
        items: [
          { id: maakId('sl'), titel: t(taal, 'Слайд 1 · Головна ідея', 'Dia 1 · Hoofdidee'), tekst: t(taal, 'Чистий візуальний акцент із керованою швидкістю.', 'Heldere presentatie met instelbare snelheid.') },
          { id: maakId('sl'), titel: t(taal, 'Слайд 2 · Переваги', 'Dia 2 · Voordelen'), tekst: t(taal, 'Плавне перемикання без важких бібліотек.', 'Vloeiende overgangen zonder zware scripts.') },
          { id: maakId('sl'), titel: t(taal, 'Слайд 3 · Результат', 'Dia 3 · Resultaat'), tekst: t(taal, 'Повна підтримка клавіатури та доступності.', 'Volledige toetsenbord- en schermlezerondersteuning.') },
        ],
        stijl: {
          indeling: 'kolom',
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 20,
        },
        meta: { autoPlayMs: 4500, toonPijlen: true, toonStippen: true },
        kinderen: [],
      };
    }
    if (v === 'tabs') {
      return {
        id: maakId('el'),
        soort: 'container',
        variantSoort: 'tabs',
        naam: t(taal, 'Вкладки (Tabs)', 'Tabbladen'),
        tekst: t(taal, 'Вкладки інформації', 'Informatietabs'),
        items: [
          { id: maakId('tb'), titel: t(taal, 'Огляд', 'Overzicht'), tekst: t(taal, 'Ключова інформація про продукт чи послугу в першій вкладці.', 'Kerninformatie over uw product of dienst op het eerste tabblad.') },
          { id: maakId('tb'), titel: t(taal, 'Характеристики', 'Specificaties'), tekst: t(taal, 'Технічні параметри, терміни та стандарти якості.', 'Technische specificaties, levertijden en kwaliteitsnormen.') },
          { id: maakId('tb'), titel: t(taal, 'Умови', 'Voorwaarden'), tekst: t(taal, 'Прозорі умови співпраці та підтримки.', 'Heldere samenwerkings- en ondersteuningsvoorwaarden.') },
        ],
        stijl: {
          indeling: 'kolom',
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
        meta: { actiefTabIdx: 0 },
        kinderen: [],
      };
    }
    const indeling = v === 'stack-v' ? 'kolom' : 'rij';
    return {
      id: maakId('el'),
      soort: 'container',
      variantSoort: v || 'container',
      naam: v === 'stack-h' ? t(taal, 'Горизонтальний стек', 'Horizontale stapel') : v === 'stack-v' ? t(taal, 'Вертикальний стек', 'Verticale stapel') : t(taal, 'Контейнер', 'Container'),
      stijl: {
        indeling,
        gapPx: 14,
        paddingPx: 18,
        achtergrond: thema.oppervlak,
        randKleur: thema.rand,
        randDiktePx: 1,
        straalPx: thema.straalPx,
      },
      kinderen: [
        {
          id: maakId('el'),
          soort: 'kop',
          niveau: 3,
          tekst: t(taal, 'Заголовок у кадрі', 'Kop in kader'),
          stijl: { groottePx: 20, gewicht: 600, tekstKleur: thema.tekst },
        },
        {
          id: maakId('el'),
          soort: 'tekst',
          tekst: t(taal, 'Вкладений елемент усередині контейнера.', 'Genest element binnen de container.'),
          stijl: { groottePx: 15, tekstKleur: thema.gedempt },
        },
      ],
    };
  }

  if (c === 'video-audio' || v === 'video' || v === 'audio' || v === 'achtergrond-video') {
    if (v === 'achtergrond-video') {
      return {
        id: maakId('el'),
        soort: 'container',
        variantSoort: 'achtergrond-video',
        naam: t(taal, 'Фонове відео секції', 'Achtergrondvideo'),
        tekst: t(taal, 'Динамічний фон зі статичним постером', 'Dynamische achtergrond met statische poster'),
        stijl: {
          indeling: 'kolom',
          achtergrond: thema.secundair,
          tekstKleur: '#ffffff',
          straalPx: thema.straalPx,
          paddingPx: 28,
          minHoogte: 220,
        },
        meta: {
          videoSrc: '',
          poster: '',
          gedempt: true,
          lus: true,
          toonPauzeKnop: true,
        },
        kinderen: [
          {
            id: maakId('el'),
            soort: 'kop',
            niveau: 2,
            tekst: t(taal, 'Заголовок поверх фонового відео', 'Kop boven achtergrondvideo'),
            stijl: { groottePx: 28, gewicht: 700, tekstKleur: '#ffffff' },
          },
        ],
      };
    }
    if (v === 'audio') {
      return {
        id: maakId('el'),
        soort: 'kaart',
        variantSoort: 'audio',
        naam: t(taal, 'Аудіоплеєр', 'Audiospeler'),
        tekst: t(taal, 'Аудіозапис або подкаст', 'Audiofragment of podcast'),
        subtekst: t(taal, 'Вкажіть аудіофайл із медіатеки в інспекторі', 'Koppel een audiobestand uit uw mediabibliotheek'),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
        meta: { audioSrc: '', duur: '03:20' },
      };
    }
    return {
      id: maakId('el'),
      soort: 'kaart',
      variantSoort: 'video',
      naam: t(taal, 'Відеоплеєр', 'Videospeler'),
      tekst: t(taal, 'Презентаційне відео', 'Presentatievideo'),
      subtekst: t(taal, 'Підтримка MP4/WebM зі статичним постером', 'Ondersteuning voor MP4/WebM met statische poster'),
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        randDiktePx: 1,
        straalPx: thema.straalPx,
        paddingPx: 18,
      },
      meta: { videoSrc: '', poster: '', controls: true },
    };
  }

  if (c === 'formulier' || v === 'formulier' || v === 'nieuwsbrief') {
    if (v === 'nieuwsbrief') {
      return {
        id: maakId('el'),
        soort: 'formulier',
        variantSoort: 'nieuwsbrief',
        naam: t(taal, 'Форма підписки', 'Nieuwsbriefformulier'),
        tekst: t(taal, 'Підпишіться на оновлення', 'Blijf op de hoogte'),
        subtekst: t(taal, 'Підписатися', 'Aanmelden'),
        velden: [
          { id: 'email', label: t(taal, 'Ваш e-mail', 'Uw e-mailadres'), type: 'email', verplicht: true },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 20,
        },
      };
    }
    return {
      id: maakId('el'),
      soort: 'formulier',
      variantSoort: 'formulier',
      tekst: t(taal, 'Залишити заявку', 'Aanvraag versturen'),
      subtekst: t(taal, 'Надіслати повідомлення', 'Bericht verzenden'),
      velden: [
        { id: 'naam', label: t(taal, 'Ваше ім’я', 'Uw naam'), type: 'text', verplicht: true },
        { id: 'email', label: t(taal, 'Електронна пошта', 'E-mailadres'), type: 'email', verplicht: true },
        { id: 'bericht', label: t(taal, 'Повідомлення', 'Bericht'), type: 'textarea', verplicht: false },
      ],
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        randDiktePx: 1,
        straalPx: thema.straalPx,
        paddingPx: 24,
      },
    };
  }

  if (c === 'menu-zoeken' || v.startsWith('menu-') || v === 'breadcrumbs' || v === 'mobiel-menu' || v === 'site-zoeken') {
    if (v === 'site-zoeken') {
      return {
        id: maakId('el'),
        soort: 'menu',
        variantSoort: 'site-zoeken',
        naam: t(taal, 'Миттєвий пошук по сайту', 'Direct site-zoeken'),
        tekst: t(taal, 'Пошук по сторінках…', 'Zoek op de site…'),
        items: [],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 10,
        },
        meta: { instantFilter: true, placeholder: t(taal, 'Швидкий пошук по сайту…', 'Direct zoeken op de site…') },
      };
    }
    const navVariant = v === 'menu-verticaal'
      ? 'verticaal'
      : v === 'breadcrumbs'
        ? 'breadcrumbs'
        : v === 'mobiel-menu'
          ? 'mobiel-dialog'
          : 'horizontaal';
    return {
      id: maakId('el'),
      soort: 'menu',
      variantSoort: navVariant,
      naam: navVariant === 'mobiel-dialog'
        ? t(taal, 'Мобільне меню (діалог)', 'Mobiel menu (dialoog)')
        : navVariant === 'breadcrumbs'
          ? t(taal, 'Хлібні крихти', 'Kruimelpad')
          : t(taal, 'Навігація сайту', 'Sitenavigatie'),
      tekst: t(taal, 'Навігація сайту', 'Sitenavigatie'),
      items: navVariant === 'breadcrumbs'
        ? [
          { id: maakId('nav'), titel: t(taal, 'Головна', 'Start'), tekst: '/' },
          { id: maakId('nav'), titel: t(taal, 'Послуги', 'Diensten'), tekst: '#diensten' },
          { id: maakId('nav'), titel: t(taal, 'Поточна сторінка', 'Huidige pagina'), tekst: '#' },
        ]
        : [
          { id: maakId('nav'), titel: t(taal, 'Головна', 'Start'), tekst: '/' },
          { id: maakId('nav'), titel: t(taal, 'Послуги', 'Diensten'), tekst: '#diensten' },
          { id: maakId('nav'), titel: t(taal, 'Тарифи', 'Tarieven'), tekst: '#tarieven' },
          { id: maakId('nav'), titel: t(taal, 'Контакти', 'Contact'), tekst: '#contact' },
        ],
      stijl: { tekstKleur: thema.tekst, groottePx: 15, gewicht: 500 },
      ...(navVariant === 'mobiel-dialog' ? { meta: { role: 'dialog', hamburgerLabel: t(taal, 'Відкрити меню', 'Menu openen') } } : {}),
    };
  }

  if (c === 'lightbox' || v.startsWith('lightbox-')) {
    const lbId = maakId('lb');
    if (v === 'lightbox-kaart') {
      return {
        id: maakId('el'),
        soort: 'kaart',
        variantSoort: 'lightbox-trigger',
        naam: t(taal, 'Картка Lightbox', 'Lightbox-kaart'),
        tekst: t(taal, 'Детальна інформація у вікні', 'Meer details in venster'),
        subtekst: t(taal, 'Натисніть, щоб відкрити спливне вікно', 'Klik om het dialoogvenster te openen'),
        actie: { soort: 'anker', doel: `#sb-lb-${lbId}` },
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 20,
        },
        meta: {
          lightboxId: lbId,
          role: 'dialog',
          titel: t(taal, 'Деталі пропозиції', 'Details van het aanbod'),
          tekst: t(taal, 'Повна інформація відкривається у доступному модальному вікні (Escape закриває).', 'Alle details openen in een toegankelijk dialoogvenster (Escape sluit).'),
        },
      };
    }
    return {
      id: maakId('el'),
      soort: 'knop',
      variantSoort: 'lightbox-trigger',
      naam: t(taal, 'Кнопка Lightbox', 'Lightbox-knop'),
      tekst: t(taal, 'Відкрити деталі', 'Bekijk details'),
      actie: { soort: 'anker', doel: `#sb-lb-${lbId}` },
      stijl: {
        achtergrond: thema.primair,
        tekstKleur: fgOpPrimair,
        straalPx: thema.straalPx,
        paddingPx: 14,
        minHoogte: 44,
        gewicht: 600,
      },
      meta: {
        lightboxId: lbId,
        role: 'dialog',
        titel: t(taal, 'Швидкий перегляд', 'Snelle weergave'),
        tekst: t(taal, 'Спливне вікно працює без перевантаження сторінки та підтримує клавішу Escape.', 'Dit venster opent direct en is met Escape te sluiten.'),
      },
    };
  }

  if (c === 'lijst-repeater' || v === 'repeater' || v === 'accordeon' || v === 'stappen') {
    if (v === 'accordeon') {
      return {
        id: maakId('el'),
        soort: 'kaart',
        variantSoort: 'accordeon',
        naam: t(taal, 'Акордеон / FAQ', 'Accordeon / FAQ'),
        tekst: t(taal, 'Часті запитання', 'Veelgestelde vragen'),
        items: [
          { id: maakId('acc'), titel: t(taal, 'Як швидко можна запустити сайт?', 'Hoe snel staat mijn website live?'), tekst: t(taal, 'Публікація займає кілька секунд, а експорт ZIP завжди доступний без обмежень.', 'Publiceren duurt seconden en u kunt op elk moment een statische ZIP exporteren.') },
          { id: maakId('acc'), titel: t(taal, 'Чи працює редактор на мобільному екрані?', 'Werkt de editor ook op kleinere schermen?'), tekst: t(taal, 'Так, усі панелі адаптуються нижче 820 px без перекриття полотна.', 'Ja, alle panelen schalen onder 820 px als compacte lades.') },
          { id: maakId('acc'), titel: t(taal, 'Чи можна підключити власний домен?', 'Kan ik mijn eigen domein koppelen?'), tekst: t(taal, 'Так, підтримуються власні домени, редиректи 301/302 та автоматичний sitemap.', 'Ja, eigen domeinen, 301/302-redirects en sitemaps zijn inbegrepen.') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
        meta: { ariaExpanded: true, allowMultiple: false },
      };
    }
    if (v === 'stappen') {
      return {
        id: maakId('el'),
        soort: 'container',
        variantSoort: 'stappen',
        naam: t(taal, 'Покроковий список', 'Stappenlijst'),
        stijl: { indeling: 'kolom', gapPx: 12, paddingPx: 16, achtergrond: thema.oppervlak, straalPx: thema.straalPx },
        kinderen: [
          { id: maakId('el'), soort: 'kaart', tekst: t(taal, '1. Бриф і структура', '1. Intake en structuur'), subtekst: t(taal, 'Визначення цілей і сторінок.', 'Bepalen van doelen en pagina’s.'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 14 } },
          { id: maakId('el'), soort: 'kaart', tekst: t(taal, '2. Дизайн і контент', '2. Ontwerp en inhoud'), subtekst: t(taal, 'Палітра бренду, фото та тексти.', 'Merkstijl, beelden en teksten.'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 14 } },
          { id: maakId('el'), soort: 'kaart', tekst: t(taal, '3. Публікація', '3. Publicatie'), subtekst: t(taal, 'Запуск на власному домені.', 'Livegang op eigen domein.'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 14 } },
        ],
      };
    }
    return {
      id: maakId('el'),
      soort: 'repeater',
      variantSoort: 'repeater',
      naam: t(taal, 'Динамічний список CMS', 'Dynamische CMS-lijst'),
      tekst: t(taal, 'Колекція елементів CMS', 'CMS-collectie'),
      cmsBinding: {
        id: maakId('rep'),
        collectieSleutel: 'producten',
        titel: t(taal, 'Актуальні позиції', 'Actueel aanbod'),
        indeling: 'kaarten',
        kolommen: 3,
        limiet: 6,
        alleenGepubliceerd: true,
        veldMapping: {
          titelVeld: 'titel',
          subtekstVeld: 'samenvatting',
          afbeeldingVeld: 'afbeelding',
          prijsVeld: 'prijs',
          datumVeld: 'datum',
          badgeVeld: 'categorie',
        },
        leegTekst: t(taal, 'Опублікуйте записи у вкладці CMS, щоб показати їх тут.', 'Publiceer items in het CMS-tabblad om ze hier te tonen.'),
      },
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        straalPx: thema.straalPx,
        paddingPx: 16,
      },
    };
  }

  if (c === 'galerij' || v.startsWith('galerij-')) {
    const galVariant = v === 'galerij-masonry' ? 'masonry' : v === 'galerij-carrousel' ? 'carrousel' : 'raster';
    return {
      id: maakId('el'),
      soort: 'galerij',
      variantSoort: galVariant,
      naam: t(taal, 'Галерея проєктів', 'Projectgalerij'),
      tekst: t(taal, 'Добірка робіт', 'Selectie van werk'),
      items: [
        { id: maakId('gal'), titel: t(taal, 'Проєкт А', 'Project A'), tekst: t(taal, 'Чистий дизайн і швидкість', 'Strak ontwerp en snelheid') },
        { id: maakId('gal'), titel: t(taal, 'Проєкт Б', 'Project B'), tekst: t(taal, 'Адаптивна вітрина послуг', 'Responsieve dienstenetale') },
        { id: maakId('gal'), titel: t(taal, 'Проєкт В', 'Project C'), tekst: t(taal, 'Повний контроль без трекерів', 'Volledige regie zonder trackers') },
      ],
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        straalPx: thema.straalPx,
        paddingPx: 16,
      },
      meta: { indeling: galVariant, kolommen: 3, openLightbox: true },
    };
  }

  if (c === 'sociaal' || v === 'sociaal-links' || v === 'deel-knoppen') {
    const isDeel = v === 'deel-knoppen';
    return {
      id: maakId('el'),
      soort: 'menu',
      variantSoort: isDeel ? 'deel-knoppen' : 'sociaal-links',
      naam: isDeel ? t(taal, 'Кнопки поширення', 'Deelknoppen') : t(taal, 'Соціальні мережі', 'Sociale netwerken'),
      tekst: isDeel ? t(taal, 'Поділитися сторінкою', 'Pagina delen') : t(taal, 'Ми у соцмережах', 'Volg ons'),
      items: isDeel
        ? [
          { id: maakId('soc'), titel: t(taal, 'Скопіювати посилання', 'Link kopiëren'), tekst: '#deel-kopieer' },
          { id: maakId('soc'), titel: 'E-mail', tekst: 'mailto:?subject=Mijn%20Site' },
          { id: maakId('soc'), titel: 'LinkedIn', tekst: 'https://www.linkedin.com' },
        ]
        : [
          { id: maakId('soc'), titel: 'LinkedIn', tekst: 'https://www.linkedin.com' },
          { id: maakId('soc'), titel: 'Instagram', tekst: 'https://www.instagram.com' },
          { id: maakId('soc'), titel: 'YouTube', tekst: 'https://www.youtube.com' },
          { id: maakId('soc'), titel: 'GitHub', tekst: 'https://github.com' },
        ],
      stijl: { tekstKleur: thema.primair, groottePx: 14, gewicht: 600 },
    };
  }

  if (c === 'animatie-lottie' || v === 'animatie-reveal' || v === 'lottie') {
    if (v === 'lottie') {
      return {
        id: maakId('el'),
        soort: 'vorm',
        variantSoort: 'lottie',
        naam: t(taal, 'Lottie JSON анімація', 'Lottie JSON-animatie'),
        tekst: '',
        lottieJson: STANDAARD_LOTTIE_JSON,
        stijl: {
          achtergrond: thema.oppervlak,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          w: 160,
          minHoogte: 160,
          paddingPx: 10,
        },
        meta: { loop: true, autoplay: true },
      };
    }
    return {
      id: maakId('el'),
      soort: 'kaart',
      variantSoort: 'animatie-reveal',
      naam: t(taal, 'Анімований блок', 'Geanimeerd blok'),
      tekst: t(taal, 'Плавна поява при прокрутці', 'Vloeiende verschijning bij scrollen'),
      subtekst: t(taal, 'Автоматичний показ при швидкій прокрутці та підтримка reduced-motion.', 'Direct zichtbaar bij snel scrollen en met ondersteuning voor reduced-motion.'),
      animatie: { soort: 'fade-up', duurMs: 520, vertragingMs: 0 },
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        randDiktePx: 1,
        straalPx: thema.straalPx,
        paddingPx: 20,
      },
    };
  }

  if (c === 'kaart-inbedden' || v === 'kaart-osm' || v === 'widget-zandbak') {
    if (v === 'widget-zandbak') {
      return {
        id: maakId('el'),
        soort: 'widget-zandbak',
        naam: t(taal, 'Інтерактивний калькулятор вартості', 'Interactieve prijscalculator'),
        zandbak: {
          html: `<div class="calc">\n  <h3>${t(taal, 'Оцінка вартості проєкту', 'Kostenraming')}</h3>\n  <label>${t(taal, 'Кількість сторінок', 'Aantal pagina’s')}: <strong id="pVal">3</strong></label>\n  <input id="pages" type="range" min="1" max="15" value="3" />\n  <div class="res"><span>${t(taal, 'Орієнтовно', 'Richtprijs')}:</span> <strong id="totaal">€ 450</strong></div>\n</div>`,
          css: `.calc{font-family:system-ui,sans-serif;padding:18px;border-radius:14px;background:${thema.oppervlak};color:${thema.tekst};border:1px solid ${thema.rand};display:grid;gap:10px}.calc h3{margin:0;font-size:17px}.calc input{width:100%;accent-color:${thema.primair}}.res{display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid ${thema.rand};font-size:16px}`,
          js: `const r=document.getElementById('pages'),pv=document.getElementById('pVal'),tv=document.getElementById('totaal');r.addEventListener('input',()=>{pv.textContent=r.value;tv.textContent='€ '+(Number(r.value)*150);});`,
          hoogtePx: 190,
        },
        stijl: { achtergrond: thema.oppervlak, straalPx: thema.straalPx },
      };
    }
    return {
      id: maakId('el'),
      soort: 'kaart',
      variantSoort: 'osm-kaart',
      naam: t(taal, 'Карта OpenStreetMap', 'OpenStreetMap-kaart'),
      tekst: t(taal, 'Наша локація на карті', 'Onze locatie op de kaart'),
      subtekst: 'Brussel · 50.8503° N, 4.3517° E',
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        randDiktePx: 1,
        straalPx: thema.straalPx,
        paddingPx: 12,
        minHoogte: 260,
      },
      meta: {
        lat: 50.8503,
        lon: 4.3517,
        zoom: 13,
        markerLabel: t(taal, 'Наш офіс', 'Ons kantoor'),
        tileUrlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      },
    };
  }

  if (c === 'ai-aanbod' || v === 'aanbod-kaart' || v === 'afspraak-kaart') {
    if (v === 'afspraak-kaart') {
      return {
        id: maakId('el'),
        soort: 'kaart',
        variantSoort: 'afspraak-kaart',
        naam: t(taal, 'Запис на консультацію', 'Consultatie-afspraak'),
        tekst: t(taal, 'Ознайомча консультація · 30 хв', 'Kennismakingsgesprek · 30 min'),
        subtekst: t(taal, 'Онлайн відеозустріч або в офісі · Безкоштовно', 'Online videogesprek of op locatie · Gratis'),
        actie: { soort: 'anker', doel: '#contact' },
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.primair,
          randDiktePx: 1.5,
          straalPx: thema.straalPx,
          paddingPx: 20,
        },
        meta: { duurMin: 30, kanaal: 'online' },
      };
    }
    return {
      id: maakId('el'),
      soort: 'kaart',
      variantSoort: 'aanbod-kaart',
      naam: t(taal, 'Картка пропозиції', 'Aanbodkaart'),
      tekst: t(taal, 'Базовий пакет супроводу · € 95', 'Basispakket advies · € 95'),
      subtekst: t(taal, 'Повний аудит і план впровадження за 48 годин.', 'Volledige audit en actieplan binnen 48 uur.'),
      aanbodSlug: 'basis-pakket',
      stijl: {
        achtergrond: thema.oppervlak,
        tekstKleur: thema.tekst,
        randKleur: thema.rand,
        randDiktePx: 1,
        straalPx: thema.straalPx,
        paddingPx: 20,
      },
      meta: { prijsCent: 9500, valuta: 'EUR' },
    };
  }

  return {
    id: maakId('el'),
    soort: 'kaart',
    variantSoort: v || 'kaart',
    tekst: t(taal, 'Ключова перевага', 'Belangrijkste voordeel'),
    subtekst: t(taal, 'Короткий опис послуги або цінності для відвідувача.', 'Korte beschrijving van uw dienst of meerwaarde.'),
    stijl: {
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      randKleur: thema.rand,
      randDiktePx: 1,
      straalPx: thema.straalPx,
      paddingPx: 20,
    },
  };
}
