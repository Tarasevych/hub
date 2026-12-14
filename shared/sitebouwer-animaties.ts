// SITEBOUWER-004 / 008 — 22+ анімації появи, Scroll Effects (IntersectionObserver + prefers-reduced-motion),
// SVG-роздільники секцій, чисто-CSS спливні вікна (Lightbox), напрямні Smart Guides (7 px) та 8-точкове масштабування.
// Pure module (без node:*, без DOM, без Array.at, без String.replaceAll, без імпорту vlaggen, без !important).
import {
  isVeiligeKleur,
  veiligeHref,
  type BouwerTaal,
} from './sitebouwer-model';

export type AnimatieSoort =
  | 'geen'
  | 'fade-in'
  | 'fade-up'
  | 'fade-down'
  | 'fade-links'
  | 'fade-rechts'
  | 'zoom-in'
  | 'zoom-uit'
  | 'slide-links'
  | 'slide-rechts'
  | 'slide-omhoog'
  | 'slide-omlaag'
  | 'flip-x'
  | 'flip-y'
  | 'bounce-in'
  | 'veer-op'
  | 'zwaai-in'
  | 'draai-in'
  | 'onthul-links'
  | 'onthul-omhoog'
  | 'vervaag-scherp'
  | 'pop-elastic'
  | 'glijd-zacht';

export type ScrollEffectSoort =
  | 'geen'
  | 'reveal-zichtbaar'
  | 'parallax-subtiel'
  | 'parallax-diep'
  | 'schaal-op-scroll'
  | 'sticky-kaart'
  | 'vervaag-uit'
  | 'draai-subtiel'
  | 'horizontaal-glijden';

export interface ScrollEffectInstelling {
  soort: ScrollEffectSoort;
  intensiteitPct?: number;
  eenmalig?: boolean;
  drempel?: number;
}

export interface AnimatieInstelling {
  soort: AnimatieSoort;
  duurMs: number;
  vertragingMs: number;
  trigger?: 'direct' | 'scroll';
  eenmalig?: boolean;
  scrollEffect?: ScrollEffectInstelling;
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

export const ANIMATIE_SOORTEN: ReadonlyArray<AnimatieSoort> = [
  'geen',
  'fade-in',
  'fade-up',
  'fade-down',
  'fade-links',
  'fade-rechts',
  'zoom-in',
  'zoom-uit',
  'slide-links',
  'slide-rechts',
  'slide-omhoog',
  'slide-omlaag',
  'flip-x',
  'flip-y',
  'bounce-in',
  'veer-op',
  'zwaai-in',
  'draai-in',
  'onthul-links',
  'onthul-omhoog',
  'vervaag-scherp',
  'pop-elastic',
  'glijd-zacht',
];

export const SCROLL_EFFECT_SOORTEN: ReadonlyArray<ScrollEffectSoort> = [
  'geen',
  'reveal-zichtbaar',
  'parallax-subtiel',
  'parallax-diep',
  'schaal-op-scroll',
  'sticky-kaart',
  'vervaag-uit',
  'draai-subtiel',
  'horizontaal-glijden',
];

const VERDELER_SOORTEN: ReadonlyArray<VerdelerSoort> = [
  'geen', 'golf', 'schuin', 'boog', 'zigzag',
];

export function normaliseerScrollEffect(effect?: Partial<ScrollEffectInstelling> | null): ScrollEffectInstelling {
  const soort = effect?.soort && SCROLL_EFFECT_SOORTEN.includes(effect.soort) ? effect.soort : 'geen';
  const intensiteitPct = Math.min(100, Math.max(0, Math.round(Number(effect?.intensiteitPct ?? 50))));
  const drempel = Math.min(0.9, Math.max(0.02, Number(effect?.drempel ?? 0.12)));
  return {
    soort,
    intensiteitPct,
    eenmalig: effect?.eenmalig !== false,
    drempel,
  };
}

export function normaliseerAnimatie(instelling?: Partial<AnimatieInstelling> | null): AnimatieInstelling {
  const soort = instelling?.soort && ANIMATIE_SOORTEN.includes(instelling.soort) ? instelling.soort : 'geen';
  const duurMs = Math.min(3000, Math.max(120, Math.round(Number(instelling?.duurMs) || 550)));
  const vertragingMs = Math.min(3000, Math.max(0, Math.round(Number(instelling?.vertragingMs) || 0)));
  const basis: AnimatieInstelling = { soort, duurMs, vertragingMs };
  if (instelling?.trigger) basis.trigger = instelling.trigger;
  if (instelling?.eenmalig !== undefined) basis.eenmalig = Boolean(instelling.eenmalig);
  if (instelling?.scrollEffect) basis.scrollEffect = normaliseerScrollEffect(instelling.scrollEffect);
  return basis;
}

export function normaliseerVerdeler(verdeler?: Partial<SectieVerdeler> | null): SectieVerdeler {
  const soort = verdeler?.soort && VERDELER_SOORTEN.includes(verdeler.soort) ? verdeler.soort : 'geen';
  const kleur = verdeler?.kleur && isVeiligeKleur(verdeler.kleur) ? verdeler.kleur.trim() : '#ffffff';
  const hoogtePx = Math.min(240, Math.max(20, Math.round(Number(verdeler?.hoogtePx) || 56)));
  return { soort, kleur, hoogtePx, omgekeerd: Boolean(verdeler?.omgekeerd) };
}

const KEYFRAMES_22: readonly string[] = [
  '@keyframes sb-fade-in{from{opacity:0}to{opacity:1}}',
  '@keyframes sb-fade-up{from{opacity:0;transform:translate3d(0,24px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-fade-down{from{opacity:0;transform:translate3d(0,-24px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-fade-links{from{opacity:0;transform:translate3d(-24px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-fade-rechts{from{opacity:0;transform:translate3d(24px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-zoom-in{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}',
  '@keyframes sb-zoom-uit{from{opacity:0;transform:scale(1.08)}to{opacity:1;transform:scale(1)}}',
  '@keyframes sb-slide-links{from{opacity:0;transform:translate3d(-36px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-rechts{from{opacity:0;transform:translate3d(36px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-omhoog{from{opacity:0;transform:translate3d(0,36px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-slide-omlaag{from{opacity:0;transform:translate3d(0,-36px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
  '@keyframes sb-flip-x{from{opacity:0;transform:perspective(720px) rotateX(24deg)}to{opacity:1;transform:perspective(720px) rotateX(0)}}',
  '@keyframes sb-flip-y{from{opacity:0;transform:perspective(720px) rotateY(-24deg)}to{opacity:1;transform:perspective(720px) rotateY(0)}}',
  '@keyframes sb-bounce-in{0%{opacity:0;transform:scale(.85) translate3d(0,18px,0)}65%{opacity:1;transform:scale(1.03) translate3d(0,-4px,0)}100%{opacity:1;transform:scale(1) translate3d(0,0,0)}}',
  '@keyframes sb-veer-op{0%{opacity:0;transform:translate3d(0,30px,0) scale(.96)}70%{opacity:1;transform:translate3d(0,-5px,0) scale(1.01)}100%{opacity:1;transform:translate3d(0,0,0) scale(1)}}',
  '@keyframes sb-zwaai-in{from{opacity:0;transform:rotate(-3deg) translate3d(0,16px,0)}to{opacity:1;transform:rotate(0) translate3d(0,0,0)}}',
  '@keyframes sb-draai-in{from{opacity:0;transform:rotate(-6deg) scale(.95)}to{opacity:1;transform:rotate(0) scale(1)}}',
  '@keyframes sb-onthul-links{from{opacity:0;clip-path:inset(0 100% 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes sb-onthul-omhoog{from{opacity:0;clip-path:inset(100% 0 0 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}',
  '@keyframes sb-vervaag-scherp{from{opacity:0;filter:blur(8px);transform:scale(.98)}to{opacity:1;filter:blur(0);transform:scale(1)}}',
  '@keyframes sb-pop-elastic{0%{opacity:0;transform:scale(.78)}72%{opacity:1;transform:scale(1.04)}100%{opacity:1;transform:scale(1)}}',
  '@keyframes sb-glijd-zacht{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:translate3d(0,0,0)}}',
];

/** Генерує детермінований CSS 22+ анімацій і Scroll Effects із повагою до prefers-reduced-motion без !important. */
export function bouwAnimatiesCss(
  items: ReadonlyArray<{ selector: string; animatie?: Partial<AnimatieInstelling> | null }>,
): string {
  const regels: string[] = [...KEYFRAMES_22];

  const actieveSelectors: string[] = [];
  const gezieneSelectors = new Set<string>();
  let heeftScrollEffect = false;

  for (const item of items) {
    const norm = normaliseerAnimatie(item.animatie);
    const sel = veiligeCssSelector(item.selector);
    if (norm.soort !== 'geen') {
      if (!gezieneSelectors.has(sel)) {
        gezieneSelectors.add(sel);
        actieveSelectors.push(sel);
      }
      if (norm.trigger === 'scroll') {
        regels.push(
          `${sel}.sb-scroll-wacht{opacity:0}`,
          `${sel}.sb-scroll-wacht.is-zichtbaar,${sel}.is-zichtbaar{opacity:1;animation:sb-${norm.soort} ${norm.duurMs}ms cubic-bezier(.22,.61,.36,1) ${norm.vertragingMs}ms both}`,
        );
        heeftScrollEffect = true;
      } else {
        regels.push(
          `${sel}{animation:sb-${norm.soort} ${norm.duurMs}ms cubic-bezier(.22,.61,.36,1) ${norm.vertragingMs}ms both}`,
        );
      }
    }
    if (norm.scrollEffect && norm.scrollEffect.soort !== 'geen') {
      heeftScrollEffect = true;
      if (!gezieneSelectors.has(sel)) {
        gezieneSelectors.add(sel);
        actieveSelectors.push(sel);
      }
    }
  }

  if (heeftScrollEffect) {
    regels.push(bouwScrollEffectenCss());
  }

  const reduceDoel = actieveSelectors.length ? actieveSelectors.join(',') : '.sb-anim';
  regels.push(
    `@media (prefers-reduced-motion: reduce){${reduceDoel},.sb-scroll-wacht{animation:none;transition:none;opacity:1;transform:none;filter:none;clip-path:none}}`,
  );
  return regels.join('\n');
}

/** Генерує чисті CSS-класи для ефектів прокручування (IntersectionObserver) без зависання при швидкій прокрутці. */
export function bouwScrollEffectenCss(): string {
  return [
    '.sb-scroll-reveal{transition:opacity .48s cubic-bezier(.22,.61,.36,1),transform .48s cubic-bezier(.22,.61,.36,1)}',
    '.sb-scroll-reveal.sb-scroll-wacht:not(.is-zichtbaar){opacity:0;transform:translate3d(0,22px,0)}',
    '.sb-scroll-reveal.is-zichtbaar{opacity:1;transform:translate3d(0,0,0)}',
    '.sb-scroll-parallax-subtiel{transition:transform .38s ease-out;transform:translate3d(0,var(--sb-parallax-y,0px),0)}',
    '.sb-scroll-parallax-diep{transition:transform .32s ease-out;transform:translate3d(0,calc(var(--sb-parallax-y,0px) * 1.8),0)}',
    '.sb-scroll-schaal{transition:opacity .46s ease,transform .46s cubic-bezier(.22,.61,.36,1)}',
    '.sb-scroll-schaal.sb-scroll-wacht:not(.is-zichtbaar){opacity:0;transform:scale(.93)}',
    '.sb-scroll-schaal.is-zichtbaar{opacity:1;transform:scale(1)}',
    '.sb-scroll-sticky{position:sticky;top:18px;z-index:4}',
    '.sb-scroll-vervaag{transition:opacity .45s ease}',
    '.sb-scroll-vervaag.sb-scroll-wacht:not(.is-zichtbaar){opacity:.35}',
    '.sb-scroll-vervaag.is-zichtbaar{opacity:1}',
    '.sb-scroll-draai{transition:opacity .48s ease,transform .48s cubic-bezier(.22,.61,.36,1)}',
    '.sb-scroll-draai.sb-scroll-wacht:not(.is-zichtbaar){opacity:0;transform:rotate(-2.5deg) translate3d(0,14px,0)}',
    '.sb-scroll-draai.is-zichtbaar{opacity:1;transform:rotate(0) translate3d(0,0,0)}',
    '.sb-scroll-glijden{transition:opacity .48s ease,transform .48s cubic-bezier(.16,1,.3,1)}',
    '.sb-scroll-glijden.sb-scroll-wacht:not(.is-zichtbaar){opacity:0;transform:translate3d(-24px,0,0)}',
    '.sb-scroll-glijden.is-zichtbaar{opacity:1;transform:translate3d(0,0,0)}',
    '@media (prefers-reduced-motion: reduce){.sb-scroll-reveal,.sb-scroll-parallax-subtiel,.sb-scroll-parallax-diep,.sb-scroll-schaal,.sb-scroll-vervaag,.sb-scroll-draai,.sb-scroll-glijden{transition:none;transform:none;opacity:1}}',
  ].join('\n');
}

/** Повертає налаштування IntersectionObserver для плавного виявлення без пропусків при швидкій прокрутці. */
export function maakScrollObserverOpties(effect?: Partial<ScrollEffectInstelling> | null): {
  rootMargin: string;
  threshold: number[];
} {
  const norm = normaliseerScrollEffect(effect);
  return {
    rootMargin: '80px 0px 80px 0px',
    threshold: [0, Math.min(0.5, norm.drempel ?? 0.12)],
  };
}

/**
 * Чистий оцінювач видимості для IntersectionObserver: позначає елементи як видимі не лише при перетині,
 * але й якщо користувач швидко проскролив їх вище вьюпорту (top <= viewportHoogte), щоб уникнути зависання на opacity:0.
 */
export function bepaalScrollZichtbaarheid(
  items: ReadonlyArray<{ id: string; top: number; bottom?: number; isIntersecting?: boolean }>,
  viewportHoogte = 900,
  alZichtbaar?: ReadonlySet<string>,
  eenmalig = true,
): Record<string, boolean> {
  const uitkomst: Record<string, boolean> = {};
  const grens = Math.max(100, Number(viewportHoogte) || 900);
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (eenmalig && alZichtbaar?.has(it.id)) {
      uitkomst[it.id] = true;
      continue;
    }
    const voorbijOfInBeeld = Boolean(it.isIntersecting) || it.top <= grens * 1.05;
    uitkomst[it.id] = voorbijOfInBeeld;
  }
  return uitkomst;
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
    '.sb-lb-overlay:target{display:flex}',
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
        `<a class="sb-lb-trigger" href="#sb-lb-${id}">${esc(lb.naam || lb.titel)}</a>`,
      );
      htmlDelen.push(
        `<div id="sb-lb-${id}" class="sb-lb-overlay" role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<a class="sb-lb-backdrop" href="#sb-lb-sluit" aria-label="${esc(sluitLabel)}"></a>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<a class="sb-lb-sluit" href="#sb-lb-sluit" aria-label="${esc(sluitLabel)}">×</a>` +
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
        `<div id="sb-lb-${id}" class="sb-lb-overlay is-tijd" style="--sb-lb-wacht:${wachtSec}s" role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<label class="sb-lb-backdrop" for="${chkId}" aria-label="${esc(sluitLabel)}"></label>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<label class="sb-lb-sluit" for="${chkId}" aria-label="${esc(sluitLabel)}">×</label>` +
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
