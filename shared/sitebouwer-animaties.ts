// SITEBOUWER-004 + SITEBOUWER-009 — анімації появи (24 пресети), SVG-роздільники секцій, Lightbox,
// Smart Guides (7 px), 8-точковий ресайз, а також Vitrine CSS/JS рантайм (assets/site.js без <script>).
// Чистий модуль: без node:*, без DOM, без Array.at, без String.replaceAll, без !important.
import {
  REVEAL_ANIMATIES_V2,
} from './sitebouwer-maskers';
import {
  isVeiligeKleur,
  veiligeHref,
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
} from './sitebouwer-model';

export type AnimatieSoort =
  | 'geen'
  | 'fade-in'
  | 'fade-up'
  | 'fade-down'
  | 'fade-left'
  | 'fade-right'
  | 'slide-links'
  | 'slide-rechts'
  | 'slide-up'
  | 'slide-down'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-bounce'
  | 'flip-x'
  | 'flip-y'
  | 'rotate-in'
  | 'blur-in'
  | 'clip-curtain-up'
  | 'clip-curtain-left'
  | 'clip-circle'
  | 'float-soft'
  | 'parallax-scroll'
  | 'stagger-children'
  | 'skew-reveal';

export interface AnimatieInstelling {
  soort: AnimatieSoort;
  duurMs: number;
  vertragingMs: number;
}

export type VerdelerSoort = 'geen' | 'golf' | 'schuin' | 'boog' | 'zigzag';

export interface SectieVerdeler {
  soort: VerdelerSoort;
  kleur: string;
  hoogtePx: number;
  omgekeerd?: boolean;
}

export interface SiteLightbox {
  id: string;
  naam: string;
  titel: string;
  tekst: string;
  knopTekst: string;
  knopHref: string;
  trigger: 'knop' | 'tijd';
  vertragingSec?: number;
  achtergrond: string;
  tekstKleur: string;
}

export interface CanvasRechthoek {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ResizeGreep = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export interface SmartGuideLijn {
  as: 'x' | 'y';
  positie: number;
  bron: 'rand' | 'midden';
}

export interface SmartGuidesResultaat {
  x: number;
  y: number;
  lijnen: SmartGuideLijn[];
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c] || c);

const veiligeCssSelector = (raw: string): string => {
  const s = String(raw || '').trim().replace(/[^a-zA-Z0-9_.\-#\s-]/g, '');
  return s || '.sb-anim';
};

const veiligId = (raw: string): string =>
  String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'lb';

const ANIMATIE_SOORTEN: ReadonlyArray<AnimatieSoort> = REVEAL_ANIMATIES_V2.map((a) => a.id as AnimatieSoort);

const VERDELER_SOORTEN: ReadonlyArray<VerdelerSoort> = [
  'geen', 'golf', 'schuin', 'boog', 'zigzag',
];

export function normaliseerAnimatie(instelling?: Partial<AnimatieInstelling> | null): AnimatieInstelling {
  const soort = instelling?.soort && ANIMATIE_SOORTEN.includes(instelling.soort) ? instelling.soort : 'geen';
  const duurMs = Math.min(3000, Math.max(120, Math.round(Number(instelling?.duurMs) || 550)));
  const vertragingMs = Math.min(3000, Math.max(0, Math.round(Number(instelling?.vertragingMs) || 0)));
  return { soort, duurMs, vertragingMs };
}

export function normaliseerVerdeler(verdeler?: Partial<SectieVerdeler> | null): SectieVerdeler {
  const soort = verdeler?.soort && VERDELER_SOORTEN.includes(verdeler.soort) ? verdeler.soort : 'geen';
  const kleur = verdeler?.kleur && isVeiligeKleur(verdeler.kleur) ? verdeler.kleur.trim() : '#ffffff';
  const hoogtePx = Math.min(240, Math.max(20, Math.round(Number(verdeler?.hoogtePx) || 56)));
  return { soort, kleur, hoogtePx, omgekeerd: Boolean(verdeler?.omgekeerd) };
}

const ALLE_REVEAL_KEYFRAMES = [
  '@keyframes sb-fade-in{from{opacity:0}to{opacity:1}}',
  '@keyframes sb-fade-up{from{opacity:0;transform:translate3d(0,24px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-fade-down{from{opacity:0;transform:translate3d(0,-24px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-fade-left{from{opacity:0;transform:translate3d(-24px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-fade-right{from{opacity:0;transform:translate3d(24px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-links{from{opacity:0;transform:translate3d(-28px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-rechts{from{opacity:0;transform:translate3d(28px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-up{from{opacity:0;transform:translate3d(0,36px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-down{from{opacity:0;transform:translate3d(0,-36px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-zoom-in{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}',
  '@keyframes sb-zoom-out{from{opacity:0;transform:scale(1.08)}to{opacity:1;transform:scale(1)}}',
  '@keyframes sb-zoom-bounce{0%{opacity:0;transform:scale(.84)}65%{opacity:1;transform:scale(1.03)}100%{opacity:1;transform:scale(1)}}',
  '@keyframes sb-flip-x{from{opacity:0;transform:perspective(700px) rotateX(24deg)}to{opacity:1;transform:perspective(700px) rotateX(0)}}',
  '@keyframes sb-flip-y{from{opacity:0;transform:perspective(700px) rotateY(-24deg)}to{opacity:1;transform:perspective(700px) rotateY(0)}}',
  '@keyframes sb-rotate-in{from{opacity:0;transform:rotate(-6deg) scale(.94)}to{opacity:1;transform:rotate(0) scale(1)}}',
  '@keyframes sb-blur-in{from{opacity:0;filter:blur(8px)}to{opacity:1;filter:blur(0)}}',
  '@keyframes sb-clip-curtain-up{from{opacity:0;clip-path:inset(100% 0 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes sb-clip-curtain-left{from{opacity:0;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes sb-clip-circle{from{opacity:0;clip-path:circle(8% at 50% 50%)}to{opacity:1;clip-path:circle(100% at 50% 50%)}}',
  '@keyframes sb-float-soft{0%{transform:translate3d(0,0,0)}50%{transform:translate3d(0,-6px,0)}100%{transform:translate3d(0,0,0)}}',
  '@keyframes sb-parallax-scroll{from{opacity:0;transform:translate3d(0,18px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-stagger-children{from{opacity:0;transform:translate3d(0,16px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-skew-reveal{from{opacity:0;transform:skewY(2deg) translate3d(0,18px,0)}to{opacity:1;transform:skewY(0) translate3d(0,0,0)}}',
];

/** Генерує детермінований CSS анімацій та повагу до prefers-reduced-motion без жодного !important. */
export function bouwAnimatiesCss(
  items: ReadonlyArray<{ selector: string; animatie?: Partial<AnimatieInstelling> | null }>,
): string {
  const regels: string[] = [...ALLE_REVEAL_KEYFRAMES];

  const actieveSelectors: string[] = [];
  const gezieneSelectors = new Set<string>();
  for (const item of items) {
    const norm = normaliseerAnimatie(item.animatie);
    if (norm.soort === 'geen') continue;
    const sel = veiligeCssSelector(item.selector);
    if (!gezieneSelectors.has(sel)) {
      gezieneSelectors.add(sel);
      actieveSelectors.push(sel);
    }
    const extra = norm.soort === 'float-soft' ? ' infinite alternate' : ' both';
    regels.push(
      `${sel}{animation:sb-${norm.soort} ${norm.duurMs}ms cubic-bezier(.22,.61,.36,1) ${norm.vertragingMs}ms${extra}}`,
    );
  }

  const reduceDoel = actieveSelectors.length ? actieveSelectors.join(',') : '.sb-anim';
  regels.push(
    `@media (prefers-reduced-motion: reduce){${reduceDoel}{animation:none;transition:none;opacity:1;transform:none;filter:none;clip-path:none}}`,
  );
  return regels.join('\n');
}

/** Генерує повний CSS для анімацій появи, Sticky Scroll Cards, діалогового мобільного меню, Lightbox, вкладок, слайдшоу, акордеону, фонового відео, Lottie та OSM-карти. */
export function bouwVitrineAnimatiesCss(doc: SiteDocument): string {
  const regels: string[] = [...ALLE_REVEAL_KEYFRAMES];
  const animItems: Array<{ selector: string; animatie?: Partial<AnimatieInstelling> | null }> = [];

  const verzamelElementen = (lijst: readonly SiteElement[]) => {
    for (const el of lijst) {
      if (el.animatie && el.animatie.soort !== 'geen') {
        const kl = `.sb-el-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        animItems.push({ selector: kl, animatie: el.animatie });
      }
      if (el.kinderen?.length) verzamelElementen(el.kinderen);
    }
  };

  for (const pag of doc.paginas) {
    for (const sec of pag.secties) {
      if (sec.animatie && sec.animatie.soort !== 'geen') {
        const kl = `.sb-sec-${sec.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
        animItems.push({ selector: kl, animatie: sec.animatie });
      }
      verzamelElementen(sec.kinderen);
    }
  }

  // Прогресивні стани появи через IntersectionObserver (ніколи не застрягає на opacity:0 без JS чи при швидкій прокрутці)
  regels.push(
    '.sb-reveal{opacity:1;transition:opacity .28s ease,transform .28s ease}',
    '.is-sb-anim-klaar .sb-reveal:not(.is-sb-zichtbaar){opacity:0}',
    '.is-sb-anim-klaar .sb-reveal.is-sb-zichtbaar{opacity:1}',
  );

  for (const r of REVEAL_ANIMATIES_V2) {
    if (r.id === 'geen') continue;
    const inf = r.id === 'float-soft' ? ' infinite alternate' : ' both';
    regels.push(
      `.is-sb-anim-klaar .${r.cssClass}.is-sb-zichtbaar{animation:sb-${r.id} var(--sb-anim-duur,${r.standaardDuurMs}ms) cubic-bezier(.22,.61,.36,1) var(--sb-anim-vertraging,0ms)${inf}}`,
    );
  }

  if (animItems.length > 0) {
    for (const it of animItems) {
      const norm = normaliseerAnimatie(it.animatie);
      if (norm.soort !== 'geen') {
        regels.push(`${veiligeCssSelector(it.selector)}{--sb-anim-duur:${norm.duurMs}ms;--sb-anim-vertraging:${norm.vertragingMs}ms}`);
      }
    }
  }

  // Sticky Scroll Cards
  regels.push(
    '.sb-sticky-kaarten{display:grid;gap:24px;position:relative}',
    '.sb-sticky-kaart{position:sticky;top:var(--sb-sticky-top,24px);z-index:2}',
  );

  // Доступне мобільне меню (role="dialog")
  regels.push(
    '.sb-mobiel-trigger{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px;border:1px solid var(--sb-line,#cbd5e1);background:var(--sb-surf,#f8fafc);color:inherit;font:inherit;font-weight:600;cursor:pointer}',
    '.sb-mobiel-nav-dialog{position:fixed;inset:0;z-index:90;display:none;align-items:stretch;justify-content:flex-end}',
    '.sb-mobiel-nav-dialog.is-open{display:flex}',
    '.sb-mobiel-nav-backdrop{position:absolute;inset:0;background:rgba(15,23,42,.56)}',
    '.sb-mobiel-nav-paneel{position:relative;z-index:1;width:min(340px,88vw);height:100%;padding:24px;background:var(--sb-bg,#ffffff);color:var(--sb-fg,#0f172a);display:flex;flex-direction:column;gap:14px;overflow-y:auto;box-shadow:-12px 0 36px rgba(15,23,42,.24)}',
    '.sb-mobiel-nav-sluit{align-self:flex-end;width:36px;height:36px;border-radius:999px;border:1px solid var(--sb-line,#cbd5e1);background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer}',
    '.sb-mobiel-nav-links{display:grid;gap:10px}',
    '.sb-mobiel-nav-links a{padding:10px 12px;border-radius:8px;text-decoration:none;color:inherit;font-weight:600;background:var(--sb-surf,#f8fafc)}',
  );

  // Lightbox (модальний стан .is-open на додачу до :target)
  regels.push(
    '.sb-lb-overlay{position:fixed;inset:0;z-index:95;display:none;align-items:center;justify-content:center;padding:24px;background:rgba(15,23,42,.62)}',
    '.sb-lb-overlay.is-open,.sb-lb-overlay:target{display:flex}',
  );

  // Вкладки (Tabs), Слайдшоу (Slideshow), Акордеон (FAQ), Пошук по сайту
  regels.push(
    '.sb-tabs{display:grid;gap:12px;width:100%}',
    '.sb-tabs-lijst{display:flex;flex-wrap:wrap;gap:6px;border-bottom:1px solid var(--sb-line,#cbd5e1);padding-bottom:8px}',
    '.sb-tab-knop{padding:8px 14px;border-radius:8px;border:1px solid var(--sb-line,#cbd5e1);background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer}',
    '.sb-tab-knop[aria-selected="true"]{background:var(--sb-pri,#0f766e);border-color:var(--sb-pri,#0f766e);color:#ffffff}',
    '.sb-tab-paneel[hidden]{display:none}',
    '.sb-slideshow{position:relative;display:grid;gap:12px;width:100%}',
    '.sb-slide{display:none;padding:16px;border-radius:var(--sb-r,12px);border:1px solid var(--sb-line,#cbd5e1);background:var(--sb-bg,#ffffff)}',
    '.sb-slide.is-actief{display:grid;gap:6px}',
    '.sb-slide-bediening{display:flex;align-items:center;justify-content:space-between;gap:10px}',
    '.sb-slide-bediening button{padding:6px 12px;border-radius:8px;border:1px solid var(--sb-line,#cbd5e1);background:var(--sb-bg,#ffffff);color:inherit;cursor:pointer;font:inherit}',
    '.sb-slide-stippen{display:flex;gap:6px;align-items:center}',
    '.sb-slide-stip{width:10px;height:10px;border-radius:999px;border:0;padding:0;background:var(--sb-line,#cbd5e1);cursor:pointer}',
    '.sb-slide-stip.is-actief{background:var(--sb-pri,#0f766e)}',
    '.sb-accordeon{display:grid;gap:8px;width:100%}',
    '.sb-accordeon-item{border:1px solid var(--sb-line,#cbd5e1);border-radius:var(--sb-r,10px);overflow:hidden;background:var(--sb-bg,#ffffff)}',
    '.sb-accordeon-knop{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border:0;background:transparent;color:inherit;font:inherit;font-weight:600;text-align:left;cursor:pointer}',
    '.sb-accordeon-paneel{padding:0 16px 14px;opacity:.88}',
    '.sb-accordeon-paneel[hidden]{display:none}',
    '.sb-site-zoeken{position:relative;display:grid;gap:8px;width:100%;max-width:420px}',
    '.sb-zoeken-invoer{width:100%;padding:9px 12px;border-radius:8px;border:1px solid var(--sb-line,#cbd5e1);background:var(--sb-bg,#ffffff);color:var(--sb-fg,#0f172a);font:inherit}',
    '.sb-zoeken-resultaten{display:grid;gap:6px}',
    '.sb-zoeken-item{display:grid;gap:2px;padding:9px 12px;border-radius:8px;border:1px solid var(--sb-line,#cbd5e1);background:var(--sb-surf,#f8fafc);color:inherit;text-decoration:none}',
  );

  // Фонове відео, Lottie, OSM-карта
  regels.push(
    '.sb-bg-video-wrap{position:relative;overflow:hidden}',
    '.sb-bg-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:none}',
    '.sb-bg-video-inhoud{position:relative;z-index:1}',
    '.sb-bg-video-pauze{position:absolute;right:12px;bottom:12px;z-index:2;padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.4);background:rgba(15,23,42,.72);color:#ffffff;font-size:12px;cursor:pointer}',
    '.sb-lottie-doek{display:inline-flex;align-items:center;justify-content:center;max-width:100%}',
    '.sb-lottie-canvas{display:block;max-width:100%;height:auto}',
    '.sb-osm-kaart{position:relative;width:100%;min-height:240px;border-radius:var(--sb-r,12px);overflow:hidden;border:1px solid var(--sb-line,#cbd5e1);background:#e2e8f0;user-select:none;touch-action:none}',
    '.sb-osm-tegels{position:absolute;inset:0;overflow:hidden;cursor:grab}',
    '.sb-osm-tegel{position:absolute;width:256px;height:256px;pointer-events:none}',
    '.sb-osm-marker{position:absolute;left:50%;top:50%;transform:translate(-50%,-100%);font-size:24px;line-height:1;pointer-events:none;z-index:3}',
    '.sb-osm-bediening{position:absolute;top:10px;right:10px;z-index:4;display:grid;gap:4px}',
    '.sb-osm-bediening button{width:30px;height:30px;border-radius:6px;border:1px solid rgba(15,23,42,.2);background:#ffffff;color:#0f172a;font-weight:700;cursor:pointer}',
    '.sb-osm-bron{position:absolute;left:8px;bottom:6px;z-index:4;padding:2px 6px;border-radius:4px;background:rgba(255,255,255,.86);color:#0f172a;font-size:11px}',
  );

  // Повага до prefers-reduced-motion без !important
  regels.push(
    '@media (prefers-reduced-motion: reduce){.sb-reveal,.is-sb-anim-klaar .sb-reveal,.is-sb-anim-klaar .sb-reveal:not(.is-sb-zichtbaar),.is-sb-anim-klaar .sb-reveal.is-sb-zichtbaar{animation:none;transition:none;opacity:1;transform:none;filter:none;clip-path:none}}',
  );

  return regels.join('\n');
}

interface ZoekIndexItem {
  titel: string;
  pad: string;
  tekst: string;
}

function bouwZoekIndexUitDoc(doc: SiteDocument, basisPad: string): ZoekIndexItem[] {
  const schoonBasis = String(basisPad || '').replace(/\/+$/, '');
  const uit: ZoekIndexItem[] = [];
  const verzamelTekst = (lijst: readonly SiteElement[], acc: string[]) => {
    for (const el of lijst) {
      if (el.tekst) acc.push(el.tekst);
      if (el.subtekst) acc.push(el.subtekst);
      if (el.kinderen?.length) verzamelTekst(el.kinderen, acc);
    }
  };
  for (const pag of doc.paginas) {
    if (pag.is404) continue;
    const stukken: string[] = [];
    for (const s of pag.secties) {
      if (s.naam) stukken.push(s.naam);
      verzamelTekst(s.kinderen, stukken);
    }
    const relPad = pag.isHome || pag.pad === '/' ? '/' : pag.pad;
    const href = schoonBasis ? `${schoonBasis}${relPad === '/' ? '' : relPad}` : relPad;
    uit.push({
      titel: pag.titel || doc.site.titel,
      pad: href || '/',
      tekst: stukken.join(' ').replace(/\s+/g, ' ').trim().slice(0, 420),
    });
  }
  return uit;
}

/**
 * Генерує чистий ванільний JS-файл для зовнішнього підключення (`assets/site.js`) БЕЗ обгортки `<script>`:
 * - IntersectionObserver reveal із миттєвим фолбеком при швидкій прокрутці;
 * - доступне мобільне меню (`role="dialog"` + Escape);
 * - миттєвий пошук по сайту;
 * - вкладки (Tabs), слайдшоу, акордеони (`aria-expanded`), Lightbox (`Escape`), пауза фонового відео;
 * - чисто-JS Lottie JSON рендерер та інтерактивна карта OpenStreetMap (без сторонніх бібліотек).
 */
export function bouwVitrineInteractieJs(doc: SiteDocument, basisPad = ''): string {
  const zoekIndex = bouwZoekIndexUitDoc(doc, basisPad);
  const veiligeIndexJson = JSON.stringify(zoekIndex)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

  const delen: string[] = [
    '(() => {',
    "  'use strict';",
    `  const SB_ZOEK_INDEX = ${veiligeIndexJson};`,
    "  const reduceMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;",
    '',
    '  // 1. Анімації появи (IntersectionObserver + миттєвий фолбек при швидкій прокрутці)',
    "  const revealEls = Array.from(document.querySelectorAll('.sb-reveal, [data-sb-reveal]'));",
    '  const markZichtbaar = (el) => { if (el && el.classList) el.classList.add("is-sb-zichtbaar"); };',
    '  if (revealEls.length > 0) {',
    '    if (reduceMotion) {',
    '      revealEls.forEach(markZichtbaar);',
    '    } else {',
    "      document.documentElement.classList.add('is-sb-anim-klaar');",
    '      const controleerViewport = () => {',
    '        const vh = window.innerHeight || 900;',
    '        for (let i = 0; i < revealEls.length; i++) {',
    '          const el = revealEls[i];',
    "          if (el.classList.contains('is-sb-zichtbaar')) continue;",
    '          const r = el.getBoundingClientRect();',
    '          if (r.top <= vh + 140) markZichtbaar(el);',
    '        }',
    '      };',
    "      if (typeof IntersectionObserver === 'function') {",
    '        const io = new IntersectionObserver((entries) => {',
    '          for (let i = 0; i < entries.length; i++) {',
    '            if (entries[i].isIntersecting || entries[i].boundingClientRect.top <= (window.innerHeight || 900)) {',
    '              markZichtbaar(entries[i].target);',
    '              io.unobserve(entries[i].target);',
    '            }',
    '          }',
    "        }, { rootMargin: '120px 0px', threshold: 0.01 });",
    '        revealEls.forEach((el) => io.observe(el));',
    '      } else {',
    '        revealEls.forEach(markZichtbaar);',
    '      }',
    '      controleerViewport();',
    "      window.addEventListener('scroll', controleerViewport, { passive: true });",
    '      window.setTimeout(controleerViewport, 500);',
    '      window.setTimeout(() => revealEls.forEach(markZichtbaar), 1800);',
    '    }',
    '  }',
    '',
    '  // 2. Мобільне меню (role="dialog") та Escape',
    "  const mobTriggers = document.querySelectorAll('[data-sb-mobiel-trigger]');",
    '  mobTriggers.forEach((btn) => {',
    "    const doelId = btn.getAttribute('data-sb-mobiel-trigger');",
    '    const dlg = doelId ? document.getElementById(doelId) : null;',
    '    if (!dlg) return;',
    '    const sluit = () => {',
    "      dlg.classList.remove('is-open');",
    "      dlg.setAttribute('hidden', '');",
    "      btn.setAttribute('aria-expanded', 'false');",
    '      btn.focus();',
    '    };',
    "    btn.addEventListener('click', () => {",
    "      dlg.removeAttribute('hidden');",
    "      dlg.classList.add('is-open');",
    "      btn.setAttribute('aria-expanded', 'true');",
    "      const sluitBtn = dlg.querySelector('[data-sb-mobiel-sluit]');",
    '      if (sluitBtn && sluitBtn.focus) sluitBtn.focus();',
    '    });',
    "    dlg.querySelectorAll('[data-sb-mobiel-sluit], a').forEach((node) => node.addEventListener('click', sluit));",
    "    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') sluit(); });",
    '  });',
    '',
    '  // 3. Миттєвий пошук по сайту (Instant Site Search)',
    "  document.querySelectorAll('[data-sb-site-zoeken]').forEach((wrap) => {",
    "    const inp = wrap.querySelector('[data-sb-zoeken-invoer]');",
    "    const resBox = wrap.querySelector('[data-sb-zoeken-resultaten]');",
    '    if (!inp || !resBox) return;',
    '    const tekenResultaten = () => {',
    "      const q = String(inp.value || '').trim().toLowerCase();",
    "      while (resBox.firstChild) resBox.removeChild(resBox.firstChild);",
    '      if (!q) return;',
    '      const hits = SB_ZOEK_INDEX.filter((it) => (it.titel + " " + it.tekst + " " + it.pad).toLowerCase().indexOf(q) >= 0).slice(0, 6);',
    '      if (hits.length === 0) {',
    "        const leeg = document.createElement('small');",
    "        leeg.textContent = 'Нічого не знайдено / Geen resultaten';",
    '        resBox.appendChild(leeg);',
    '        return;',
    '      }',
    '      hits.forEach((it) => {',
    "        const a = document.createElement('a');",
    "        a.className = 'sb-zoeken-item';",
    "        a.setAttribute('href', it.pad || '/');",
    "        const strong = document.createElement('strong');",
    '        strong.textContent = it.titel;',
    "        const sm = document.createElement('small');",
    '        sm.textContent = it.tekst.slice(0, 110);',
    '        a.appendChild(strong);',
    '        a.appendChild(sm);',
    '        resBox.appendChild(a);',
    '      });',
    '    };',
    "    inp.addEventListener('input', tekenResultaten);",
    '  });',
    '',
    '  // 4. Вкладки (Tabs)',
    "  document.querySelectorAll('[data-sb-tabs]').forEach((tabsEl) => {",
    "    const knoppen = Array.from(tabsEl.querySelectorAll('[data-sb-tab-knop]'));",
    "    const panelen = Array.from(tabsEl.querySelectorAll('[data-sb-tab-paneel]'));",
    '    const kies = (idx) => {',
    '      knoppen.forEach((k, i) => {',
    "        k.setAttribute('aria-selected', i === idx ? 'true' : 'false');",
    "        k.setAttribute('tabindex', i === idx ? '0' : '-1');",
    '      });',
    '      panelen.forEach((p, i) => {',
    "        if (i === idx) p.removeAttribute('hidden'); else p.setAttribute('hidden', '');",
    '      });',
    '    };',
    '    knoppen.forEach((k, idx) => {',
    "      k.addEventListener('click', () => kies(idx));",
    "      k.addEventListener('keydown', (e) => {",
    "        if (e.key === 'ArrowRight') { const n = (idx + 1) % knoppen.length; kies(n); knoppen[n].focus(); }",
    "        if (e.key === 'ArrowLeft') { const p = (idx - 1 + knoppen.length) % knoppen.length; kies(p); knoppen[p].focus(); }",
    '      });',
    '    });',
    '  });',
    '',
    '  // 5. Слайдшоу (Slideshow)',
    "  document.querySelectorAll('[data-sb-slideshow]').forEach((box) => {",
    "    const slides = Array.from(box.querySelectorAll('.sb-slide'));",
    "    const dots = Array.from(box.querySelectorAll('[data-sb-slide-dot]'));",
    '    if (slides.length === 0) return;',
    '    let actief = 0;',
    '    const toon = (idx) => {',
    '      actief = (idx + slides.length) % slides.length;',
    "      slides.forEach((s, i) => s.classList.toggle('is-actief', i === actief));",
    "      dots.forEach((d, i) => d.classList.toggle('is-actief', i === actief));",
    '    };',
    "    const prev = box.querySelector('[data-sb-slide-prev]');",
    "    const next = box.querySelector('[data-sb-slide-next]');",
    "    if (prev) prev.addEventListener('click', () => toon(actief - 1));",
    "    if (next) next.addEventListener('click', () => toon(actief + 1));",
    "    dots.forEach((d, i) => d.addEventListener('click', () => toon(i)));",
    "    const autoMs = Number(box.getAttribute('data-sb-autoplay') || '0');",
    '    if (autoMs >= 1500 && !reduceMotion && slides.length > 1) {',
    '      window.setInterval(() => toon(actief + 1), autoMs);',
    '    }',
    '  });',
    '',
    '  // 6. Акордеони / FAQ (aria-expanded)',
    "  document.querySelectorAll('[data-sb-accordeon-knop]').forEach((btn) => {",
    "    btn.addEventListener('click', () => {",
    "      const open = btn.getAttribute('aria-expanded') === 'true';",
    "      const ctrlId = btn.getAttribute('aria-controls');",
    '      const paneel = ctrlId ? document.getElementById(ctrlId) : null;',
    "      btn.setAttribute('aria-expanded', open ? 'false' : 'true');",
    '      if (paneel) {',
    "        if (open) paneel.setAttribute('hidden', ''); else paneel.removeAttribute('hidden');",
    '      }',
    '    });',
    '  });',
    '',
    '  // 7. Lightbox тригери та закриття по Escape',
    '  let laatsteLbTrigger = null;',
    '  const sluitAlleLightboxen = () => {',
    "    document.querySelectorAll('[data-sb-lb-dialog].is-open, .sb-lb-overlay.is-open').forEach((d) => d.classList.remove('is-open'));",
    '    if (laatsteLbTrigger && laatsteLbTrigger.focus) { laatsteLbTrigger.focus(); laatsteLbTrigger = null; }',
    '  };',
    "  document.querySelectorAll('[data-sb-lb-trigger]').forEach((tr) => {",
    "    tr.addEventListener('click', (e) => {",
    "      const id = tr.getAttribute('data-sb-lb-trigger');",
    "      const dlg = id ? (document.getElementById('sb-lb-' + id) || document.getElementById(id)) : null;",
    '      if (!dlg) return;',
    '      e.preventDefault();',
    '      laatsteLbTrigger = tr;',
    "      dlg.classList.add('is-open');",
    "      const sluit = dlg.querySelector('[data-sb-lb-sluit], .sb-lb-sluit');",
    '      if (sluit && sluit.focus) sluit.focus();',
    '    });',
    '  });',
    "  document.querySelectorAll('[data-sb-lb-sluit], .sb-lb-overlay .sb-lb-sluit, .sb-lb-overlay .sb-lb-backdrop').forEach((el) => {",
    "    el.addEventListener('click', (e) => { e.preventDefault(); sluitAlleLightboxen(); });",
    '  });',
    "  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') sluitAlleLightboxen(); });",
    '',
    '  // 8. Фонове відео (Пауза / Старт + повага до reduced-motion)',
    "  document.querySelectorAll('[data-sb-bg-video-knop]').forEach((btn) => {",
    "    const wrap = btn.closest('.sb-bg-video-wrap');",
    "    const vid = wrap ? wrap.querySelector('video') : null;",
    '    if (!vid) return;',
    '    if (reduceMotion) {',
    '      try { vid.pause(); } catch {}',
    "      btn.setAttribute('aria-pressed', 'true');",
    '    }',
    "    btn.addEventListener('click', () => {",
    '      if (vid.paused) {',
    '        try { vid.play(); } catch {}',
    "        btn.setAttribute('aria-pressed', 'false');",
    "        btn.textContent = '⏸';",
    '      } else {',
    '        try { vid.pause(); } catch {}',
    "        btn.setAttribute('aria-pressed', 'true');",
    "        btn.textContent = '▶';",
    '      }',
    '    });',
    '  });',
    '',
    '  // 9. Чисто-JS Lottie JSON рендерер на Canvas (без lottie-web)',
    "  document.querySelectorAll('[data-sb-lottie]').forEach((wrap) => {",
    "    const raw = wrap.getAttribute('data-sb-lottie') || '';",
    "    const canvas = wrap.querySelector('canvas');",
    '    if (!raw || !canvas || !canvas.getContext) return;',
    '    let data = null;',
    '    try { data = JSON.parse(raw); } catch { return; }',
    '    if (!data || typeof data !== "object") return;',
    '    const ctx = canvas.getContext("2d");',
    '    if (!ctx) return;',
    '    const w = Math.max(32, Number(data.w) || 160);',
    '    const h = Math.max(32, Number(data.h) || 160);',
    '    canvas.width = w; canvas.height = h;',
    '    const vormen = Array.isArray(data.vormen) ? data.vormen : [{ soort: "cirkel", kleur: "#0f766e", x: w / 2, y: h / 2, w: w * 0.45, h: h * 0.45, schaalStart: 0.85, schaalEinde: 1.1 }];',
    '    const duurMs = Math.max(400, ((Number(data.op) || 60) - (Number(data.ip) || 0)) / (Number(data.fr) || 30) * 1000);',
    '    const tekenFrame = (tNorm) => {',
    '      const ping = 0.5 - 0.5 * Math.cos(tNorm * Math.PI * 2);',
    '      ctx.clearRect(0, 0, w, h);',
    '      for (let i = 0; i < vormen.length; i++) {',
    '        const v = vormen[i];',
    '        const sc = (Number(v.schaalStart) || 1) + ((Number(v.schaalEinde) || 1) - (Number(v.schaalStart) || 1)) * ping;',
    '        const op = (Number(v.opacityStart) || 1) + ((Number(v.opacityEinde) || 1) - (Number(v.opacityStart) || 1)) * ping;',
    '        const rot = ((Number(v.rotatieGraden) || 0) * ping) * Math.PI / 180;',
    '        ctx.save();',
    '        ctx.globalAlpha = Math.max(0, Math.min(1, op));',
    '        ctx.translate((Number(v.x) || w / 2) + (Number(v.dx) || 0) * ping, (Number(v.y) || h / 2) + (Number(v.dy) || 0) * ping);',
    '        ctx.rotate(rot);',
    '        ctx.scale(sc, sc);',
    '        ctx.fillStyle = String(v.kleur || "#0f766e");',
    '        const vw = Number(v.w) || 40; const vh = Number(v.h) || 40;',
    '        if (v.soort === "rechthoek") {',
    '          ctx.fillRect(-vw / 2, -vh / 2, vw, vh);',
    '        } else {',
    '          ctx.beginPath(); ctx.ellipse(0, 0, vw / 2, vh / 2, 0, 0, Math.PI * 2); ctx.fill();',
    '        }',
    '        ctx.restore();',
    '      }',
    '    };',
    '    if (reduceMotion) { tekenFrame(0.35); return; }',
    '    let start = 0;',
    '    const stap = (ts) => {',
    '      if (!start) start = ts;',
    '      const p = ((ts - start) % duurMs) / duurMs;',
    '      tekenFrame(p);',
    '      window.requestAnimationFrame(stap);',
    '    };',
    '    window.requestAnimationFrame(stap);',
    '  });',
    '',
    '  // 10. Інтерактивна карта OpenStreetMap (slippy tiles, панорамування та масштаб без Leaflet/API-ключів)',
    "  document.querySelectorAll('[data-sb-osm-kaart]').forEach((kaart) => {",
    "    const tegelLaag = kaart.querySelector('[data-sb-osm-tegels]');",
    '    if (!tegelLaag) return;',
    "    let lat = Math.max(-85, Math.min(85, Number(kaart.getAttribute('data-lat')) || 50.8503));",
    "    let lon = Math.max(-180, Math.min(180, Number(kaart.getAttribute('data-lon')) || 4.3517));",
    "    let zoom = Math.max(2, Math.min(18, Math.round(Number(kaart.getAttribute('data-zoom')) || 13)));",
    '    const latNaarY = (la, z) => {',
    '      const rad = la * Math.PI / 180;',
    '      return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * Math.pow(2, z);',
    '    };',
    '    const lonNaarX = (lo, z) => (lo + 180) / 360 * Math.pow(2, z);',
    '    const xNaarLon = (x, z) => x / Math.pow(2, z) * 360 - 180;',
    '    const yNaarLat = (y, z) => {',
    '      const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z);',
    '      return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));',
    '    };',
    '    const teken = () => {',
    '      const bw = kaart.clientWidth || 360; const bh = kaart.clientHeight || 240;',
    '      const cx = lonNaarX(lon, zoom); const cy = latNaarY(lat, zoom);',
    '      const tx0 = Math.floor(cx); const ty0 = Math.floor(cy);',
    '      const offX = (cx - tx0) * 256; const offY = (cy - ty0) * 256;',
    '      const n = Math.pow(2, zoom);',
    '      while (tegelLaag.firstChild) tegelLaag.removeChild(tegelLaag.firstChild);',
    '      for (let dx = -1; dx <= 1; dx++) {',
    '        for (let dy = -1; dy <= 1; dy++) {',
    '          const tx = ((tx0 + dx) % n + n) % n;',
    '          const ty = ty0 + dy;',
    '          if (ty < 0 || ty >= n) continue;',
    "          const img = document.createElement('img');",
    "          img.className = 'sb-osm-tegel';",
    "          img.alt = '';",
    "          img.loading = 'lazy';",
    "          img.src = 'https://tile.openstreetmap.org/' + zoom + '/' + tx + '/' + ty + '.png';",
    "          img.style.left = Math.round(bw / 2 - offX + dx * 256) + 'px';",
    "          img.style.top = Math.round(bh / 2 - offY + dy * 256) + 'px';",
    '          tegelLaag.appendChild(img);',
    '        }',
    '      }',
    '    };',
    '    teken();',
    "    kaart.querySelectorAll('[data-sb-osm-zoom]').forEach((zb) => {",
    "      zb.addEventListener('click', () => {",
    "        const delta = Number(zb.getAttribute('data-sb-osm-zoom') || '0');",
    '        zoom = Math.max(2, Math.min(18, zoom + delta));',
    '        teken();',
    '      });',
    '    });',
    '    let sleepStart = null;',
    "    tegelLaag.addEventListener('pointerdown', (e) => { sleepStart = { x: e.clientX, y: e.clientY, cx: lonNaarX(lon, zoom), cy: latNaarY(lat, zoom) }; });",
    "    window.addEventListener('pointermove', (e) => {",
    '      if (!sleepStart) return;',
    '      const dx = (sleepStart.x - e.clientX) / 256; const dy = (sleepStart.y - e.clientY) / 256;',
    '      lon = Math.max(-180, Math.min(180, xNaarLon(sleepStart.cx + dx, zoom)));',
    '      lat = Math.max(-85, Math.min(85, yNaarLat(sleepStart.cy + dy, zoom)));',
    '      teken();',
    '    });',
    "    window.addEventListener('pointerup', () => { sleepStart = null; });",
    '  });',
    '',
    '  // 11. Копіювання посилання для кнопок «Поділитися»',
    "  document.querySelectorAll('[data-sb-deel-kopieer]').forEach((btn) => {",
    "    btn.addEventListener('click', (e) => {",
    '      e.preventDefault();',
    '      if (navigator.clipboard && navigator.clipboard.writeText) {',
    '        navigator.clipboard.writeText(window.location.href).catch(() => {});',
    '      }',
    '    });',
    '  });',
    '})();',
  ];

  return delen.join('\n');
}

/** Генерує адаптивний декоративний SVG-роздільник на нижній межі секції. */
export function bouwSectieVerdelerSvg(verdeler?: Partial<SectieVerdeler> | null): string {
  const v = normaliseerVerdeler(verdeler);
  if (v.soort === 'geen') return '';

  let pad = '';
  if (v.soort === 'golf') {
    pad = 'M0,48 C240,116 480,0 720,56 C960,112 1080,28 1200,52 L1200,120 L0,120 Z';
  } else if (v.soort === 'schuin') {
    pad = 'M0,16 L1200,108 L1200,120 L0,120 Z';
  } else if (v.soort === 'boog') {
    pad = 'M0,120 Q600,0 1200,120 Z';
  } else {
    pad = 'M0,84 L120,36 L240,84 L360,36 L480,84 L600,36 L720,84 L840,36 L960,84 L1080,36 L1200,84 L1200,120 L0,120 Z';
  }

  const transformStijl = v.omgekeerd ? ';transform:scaleX(-1)' : '';
  return `<div class="sb-verdeler" aria-hidden="true" style="width:100%;line-height:0;overflow:hidden;margin-top:-1px"><svg viewBox="0 0 1200 120" preserveAspectRatio="none" style="display:block;width:100%;height:${v.hoogtePx}px${transformStijl}"><path d="${pad}" fill="${esc(v.kleur)}" /></svg></div>`;
}

/** Генерує чисто-CSS спливні вікна (Lightbox) на базі :target та прапорця без жодного <script> (сумісно з VITRINE_CSP). */
export function bouwLightboxHtmlEnCss(
  lightboxes: ReadonlyArray<SiteLightbox>,
  taal: BouwerTaal = 'uk',
): { html: string; css: string; triggerKnoppenHtml: string } {
  if (!lightboxes.length) return { html: '', css: '', triggerKnoppenHtml: '' };

  const sluitLabel = taal === 'uk' ? 'Закрити вікно' : 'Venster sluiten';
  const cssRegels: string[] = [
    '@keyframes sb-lb-vertraagd{0%{opacity:0;pointer-events:none;visibility:hidden}100%{opacity:1;pointer-events:auto;visibility:visible}}',
    '.sb-lb-chk{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px}',
    '.sb-lb-overlay{position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;padding:24px;background:rgba(15,23,42,.62)}',
    '.sb-lb-overlay:target,.sb-lb-overlay.is-open{display:flex}',
    '.sb-lb-overlay.is-tijd{display:flex;opacity:0;visibility:hidden;pointer-events:none;animation:sb-lb-vertraagd 150ms ease-out var(--sb-lb-wacht,4s) forwards}',
    '.sb-lb-chk:checked + .sb-lb-overlay.is-tijd{display:none}',
    '.sb-lb-backdrop{position:absolute;inset:0;cursor:default}',
    '.sb-lb-kaart{position:relative;z-index:1;max-width:480px;width:100%;border-radius:18px;padding:28px;box-shadow:0 24px 60px rgba(15,23,42,.28);display:grid;gap:14px}',
    '.sb-lb-sluit{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font-size:20px;line-height:1;background:rgba(148,163,184,.2);color:inherit;cursor:pointer}',
    '.sb-lb-cta{display:inline-flex;align-items:center;justify-content:center;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600;background:#0f766e;color:#ffffff;justify-self:start}',
    '.sb-lb-trigger{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:10px;border:1px solid rgba(148,163,184,.4);text-decoration:none;font-weight:600;color:inherit}',
    '@media (prefers-reduced-motion: reduce){.sb-lb-overlay.is-tijd{animation:none;opacity:1;visibility:visible;pointer-events:auto}}',
  ];

  const htmlDelen: string[] = [];
  const triggerDelen: string[] = [];
  const gezieneIds = new Set<string>();

  for (const lb of lightboxes) {
    const basisId = veiligId(lb.id);
    let id = basisId;
    let suffix = 2;
    while (gezieneIds.has(id)) {
      id = `${basisId}-${suffix}`;
      suffix += 1;
    }
    gezieneIds.add(id);
    const bg = isVeiligeKleur(lb.achtergrond) ? lb.achtergrond.trim() : '#ffffff';
    const fg = isVeiligeKleur(lb.tekstKleur) ? lb.tekstKleur.trim() : '#0f172a';
    const href = veiligeHref(lb.knopHref);
    const wachtSec = Math.min(30, Math.max(1, Math.round(Number(lb.vertragingSec) || 4)));

    if (lb.trigger === 'knop') {
      triggerDelen.push(
        `<a class="sb-lb-trigger" href="#sb-lb-${id}" data-sb-lb-trigger="${id}">${esc(lb.naam || lb.titel)}</a>`,
      );
      htmlDelen.push(
        `<div id="sb-lb-${id}" class="sb-lb-overlay" data-sb-lb-dialog role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<a class="sb-lb-backdrop" href="#sb-lb-sluit" data-sb-lb-sluit aria-label="${esc(sluitLabel)}"></a>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<a class="sb-lb-sluit" href="#sb-lb-sluit" data-sb-lb-sluit aria-label="${esc(sluitLabel)}">×</a>` +
            `<h3 id="sb-lb-t-${id}" style="margin:0;padding-right:32px">${esc(lb.titel)}</h3>` +
            `<p style="margin:0;opacity:.88">${esc(lb.tekst)}</p>` +
            (lb.knopTekst ? `<a class="sb-lb-cta" href="${esc(href)}">${esc(lb.knopTekst)}</a>` : '') +
          `</div>` +
        `</div>`,
      );
    } else {
      const chkId = `sb-lb-chk-${id}`;
      htmlDelen.push(
        `<input class="sb-lb-chk" type="checkbox" id="${chkId}" />` +
        `<div id="sb-lb-${id}" class="sb-lb-overlay is-tijd" data-sb-lb-dialog style="--sb-lb-wacht:${wachtSec}s" role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<label class="sb-lb-backdrop" for="${chkId}" data-sb-lb-sluit aria-label="${esc(sluitLabel)}"></label>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<label class="sb-lb-sluit" for="${chkId}" data-sb-lb-sluit aria-label="${esc(sluitLabel)}">×</label>` +
            `<h3 id="sb-lb-t-${id}" style="margin:0;padding-right:32px">${esc(lb.titel)}</h3>` +
            `<p style="margin:0;opacity:.88">${esc(lb.tekst)}</p>` +
            (lb.knopTekst ? `<a class="sb-lb-cta" href="${esc(href)}">${esc(lb.knopTekst)}</a>` : '') +
          `</div>` +
        `</div>`,
      );
    }
  }

  return {
    html: htmlDelen.join('\n'),
    css: cssRegels.join('\n'),
    triggerKnoppenHtml: triggerDelen.join('\n'),
  };
}

/** Обчислює прилипання Smart Guides (поріг 7 px) по краях і центрах сусідніх елементів. */
export function berekenSmartGuides(
  actiefRect: CanvasRechthoek,
  overigeRects: readonly CanvasRechthoek[],
  drempelPx = 7,
): SmartGuidesResultaat {
  const drempel = Math.max(0, drempelPx);
  let besteDx = drempel + 1;
  let besteX = Math.max(0, Math.round(actiefRect.x));
  let xLijn: SmartGuideLijn | null = null;

  let besteDy = drempel + 1;
  let besteY = Math.max(0, Math.round(actiefRect.y));
  let yLijn: SmartGuideLijn | null = null;

  const aw = Math.max(1, actiefRect.w);
  const ah = Math.max(1, actiefRect.h);
  const aLinks = actiefRect.x;
  const aMiddenX = actiefRect.x + aw / 2;
  const aRechts = actiefRect.x + aw;
  const aBoven = actiefRect.y;
  const aMiddenY = actiefRect.y + ah / 2;
  const aOnder = actiefRect.y + ah;

  for (const r of overigeRects) {
    if (actiefRect.id && r.id && actiefRect.id === r.id) continue;
    const rw = Math.max(1, r.w);
    const rh = Math.max(1, r.h);

    const xKandidaten: Array<{ mijn: number; doel: number; nieuwX: number; bron: 'rand' | 'midden' }> = [
      { mijn: aLinks, doel: r.x, nieuwX: r.x, bron: 'rand' },
      { mijn: aLinks, doel: r.x + rw, nieuwX: r.x + rw, bron: 'rand' },
      { mijn: aRechts, doel: r.x, nieuwX: r.x - aw, bron: 'rand' },
      { mijn: aRechts, doel: r.x + rw, nieuwX: r.x + rw - aw, bron: 'rand' },
      { mijn: aMiddenX, doel: r.x + rw / 2, nieuwX: r.x + rw / 2 - aw / 2, bron: 'midden' },
    ];
    for (const k of xKandidaten) {
      const afst = Math.abs(k.mijn - k.doel);
      if (afst <= drempel && afst < besteDx && k.nieuwX >= 0) {
        besteDx = afst;
        besteX = Math.round(k.nieuwX);
        xLijn = { as: 'x', positie: Math.round(k.doel), bron: k.bron };
      }
    }

    const yKandidaten: Array<{ mijn: number; doel: number; nieuwY: number; bron: 'rand' | 'midden' }> = [
      { mijn: aBoven, doel: r.y, nieuwY: r.y, bron: 'rand' },
      { mijn: aBoven, doel: r.y + rh, nieuwY: r.y + rh, bron: 'rand' },
      { mijn: aOnder, doel: r.y, nieuwY: r.y - ah, bron: 'rand' },
      { mijn: aOnder, doel: r.y + rh, nieuwY: r.y + rh - ah, bron: 'rand' },
      { mijn: aMiddenY, doel: r.y + rh / 2, nieuwY: r.y + rh / 2 - ah / 2, bron: 'midden' },
    ];
    for (const k of yKandidaten) {
      const afst = Math.abs(k.mijn - k.doel);
      if (afst <= drempel && afst < besteDy && k.nieuwY >= 0) {
        besteDy = afst;
        besteY = Math.round(k.nieuwY);
        yLijn = { as: 'y', positie: Math.round(k.doel), bron: k.bron };
      }
    }
  }

  const lijnen: SmartGuideLijn[] = [];
  if (xLijn) lijnen.push(xLijn);
  if (yLijn) lijnen.push(yLijn);
  return { x: besteX, y: besteY, lijnen };
}

/** Безпечно обчислює нові координати й розміри при перетягуванні будь-якої з 8 ручок масштабування. */
export function klemResizeRechthoek(
  startRect: CanvasRechthoek,
  greep: ResizeGreep,
  dx: number,
  dy: number,
  opties: { minW?: number; minH?: number; maxW?: number; maxH?: number; rasterPx?: number } = {},
): CanvasRechthoek {
  const minW = Math.max(24, opties.minW ?? 48);
  const minH = Math.max(24, opties.minH ?? 32);
  const maxW = Math.max(minW, opties.maxW ?? 2400);
  const maxH = Math.max(minH, opties.maxH ?? 2400);
  const snap = (v: number) => (opties.rasterPx && opties.rasterPx > 1 ? Math.round(v / opties.rasterPx) * opties.rasterPx : Math.round(v));

  let x = startRect.x;
  let y = startRect.y;
  let w = startRect.w;
  let h = startRect.h;

  if (greep.includes('e')) {
    w = Math.min(maxW, Math.max(minW, snap(startRect.w + dx)));
  }
  if (greep.includes('s')) {
    h = Math.min(maxH, Math.max(minH, snap(startRect.h + dy)));
  }
  if (greep.includes('w')) {
    const minShift = startRect.w - maxW;
    const maxShift = startRect.w - minW;
    const shift = Math.max(minShift, Math.min(maxShift, Math.max(-startRect.x, snap(dx))));
    x = Math.max(0, startRect.x + shift);
    w = Math.min(maxW, Math.max(minW, startRect.w - shift));
  }
  if (greep.includes('n')) {
    const minShift = startRect.h - maxH;
    const maxShift = startRect.h - minH;
    const shift = Math.max(minShift, Math.min(maxShift, Math.max(-startRect.y, snap(dy))));
    y = Math.max(0, startRect.y + shift);
    h = Math.min(maxH, Math.max(minH, startRect.h - shift));
  }

  return {
    ...(startRect.id ? { id: startRect.id } : {}),
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
  };
}
