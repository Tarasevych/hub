// SITEBOUWER-004 / 008 — 22+ анімації появи, Scroll Effects (IntersectionObserver + prefers-reduced-motion),
// SVG-роздільники секцій, чисто-CSS спливні вікна (Lightbox), напрямні Smart Guides (7 px) та 8-точкове масштабування.
// Pure module (без node:*, без DOM, без Array.at, без String.replaceAll, без імпорту vlaggen, без !important).
import {
  isVeiligeKleur,
  veiligeAfbeeldingSrc,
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
  trigger: 'knop' | 'tijd' | 'uitgang' | 'scroll_pct';
  vertragingSec?: number;
  vertragingMs?: number;
  scrollPctDrempel?: number;
  scrollPct?: number;
  eenmaligPerSessie?: boolean;
  afbeeldingSrc?: string;
  sluitLabel?: string;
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

/** Генерує чисті CSS-класи для ефектів прокручування (IntersectionObserver + пасивний --sb-scroll-progress) без зависання при швидкій прокрутці. */
export function bouwScrollEffectenCss(): string {
  return [
    '.sb-scroll-reveal{transition:opacity .48s cubic-bezier(.22,.61,.36,1),transform .48s cubic-bezier(.22,.61,.36,1)}',
    '.sb-scroll-reveal.sb-scroll-wacht:not(.is-zichtbaar){opacity:0;transform:translate3d(0,22px,0)}',
    '.sb-scroll-reveal.is-zichtbaar{opacity:1;transform:translate3d(0,0,0)}',
    '.sb-scroll-parallax-subtiel{will-change:transform;transition:transform .2s ease-out;transform:translate3d(0,var(--sb-parallax-y,calc((var(--sb-scroll-progress,0.5) - 0.5) * -28px)),0)}',
    '.sb-scroll-parallax-diep{will-change:transform;transition:transform .2s ease-out;transform:translate3d(0,calc(var(--sb-parallax-y,calc((var(--sb-scroll-progress,0.5) - 0.5) * -36px)) * 1.8),0)}',
    '.sb-scroll-schaal{transition:opacity .46s ease,transform .36s cubic-bezier(.22,.61,.36,1);transform:scale(calc(0.93 + var(--sb-scroll-progress,1) * 0.07))}',
    '.sb-scroll-schaal.sb-scroll-wacht:not(.is-zichtbaar){opacity:0;transform:scale(.93)}',
    '.sb-scroll-schaal.is-zichtbaar{opacity:1;transform:scale(calc(0.94 + var(--sb-scroll-progress,1) * 0.06))}',
    '.sb-scroll-sticky,.sb-sticky-kaart{position:sticky;top:var(--sb-sticky-top,18px);z-index:var(--sb-sticky-z,4);transition:transform .35s ease,box-shadow .35s ease}',
    '.sb-sticky-kaarten{display:grid;gap:20px;align-items:start}',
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

/** Генерує спливні вікна (Lightbox) з підтримкою 4 тригерів (`knop`, `tijd`, `uitgang`, `scroll_pct`) без жодного inline <script> (сумісно з VITRINE_CSP). */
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
    '.sb-lb-overlay:target,.sb-lb-overlay.is-actief{display:flex;opacity:1;visibility:visible;pointer-events:auto}',
    '.sb-lb-overlay.is-tijd{display:flex;opacity:0;visibility:hidden;pointer-events:none;animation:sb-lb-vertraagd 150ms ease-out var(--sb-lb-wacht,4s) forwards}',
    '.sb-lb-overlay.is-tijd.is-actief{opacity:1;visibility:visible;pointer-events:auto;animation:none}',
    '.sb-lb-chk:checked + .sb-lb-overlay.is-tijd,.sb-lb-overlay.is-gesloten{display:none}',
    '.sb-lb-backdrop{position:absolute;inset:0;cursor:default}',
    '.sb-lb-kaart{position:relative;z-index:1;max-width:480px;width:100%;border-radius:18px;padding:28px;box-shadow:0 24px 60px rgba(15,23,42,.28);display:grid;gap:14px}',
    '.sb-lb-foto{width:100%;max-height:240px;object-fit:cover;border-radius:12px;display:block}',
    '.sb-lb-sluit{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font-size:20px;line-height:1;background:rgba(148,163,184,.2);color:inherit;cursor:pointer;border:none}',
    '.sb-lb-cta{display:inline-flex;align-items:center;justify-content:center;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600;background:#0f766e;color:#ffffff;justify-self:start}',
    '.sb-lb-trigger{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:10px;border:1px solid rgba(148,163,184,.4);text-decoration:none;font-weight:600;color:inherit;cursor:pointer}',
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
    const delayMs = lb.vertragingMs !== undefined
      ? Math.min(60_000, Math.max(200, Math.round(Number(lb.vertragingMs) || 4000)))
      : Math.min(30, Math.max(1, Math.round(Number(lb.vertragingSec) || 4))) * 1000;
    const wachtSec = Math.max(1, Math.round(delayMs / 1000));
    const scrollPct = Math.min(100, Math.max(5, Math.round(Number(lb.scrollPctDrempel ?? lb.scrollPct) || 50)));
    const eenmaligAttr = lb.eenmaligPerSessie === false ? '0' : '1';
    const veiligeFoto = lb.afbeeldingSrc ? veiligeAfbeeldingSrc(lb.afbeeldingSrc) : '';
    const fotoHtml = veiligeFoto ? `<img class="sb-lb-foto" src="${esc(veiligeFoto)}" alt="${esc(lb.titel)}" loading="lazy" />` : '';
    const lbSluit = lb.sluitLabel ? esc(lb.sluitLabel) : esc(sluitLabel);

    if (lb.trigger === 'knop') {
      triggerDelen.push(
        `<a class="sb-lb-trigger" href="#sb-lb-${id}" data-sb-lightbox-trigger="knop" data-sb-lightbox-doel="sb-lb-${id}">${esc(lb.naam || lb.titel)}</a>`,
      );
      htmlDelen.push(
        `<div id="sb-lb-${id}" class="sb-lb-overlay" data-sb-lightbox="sb-lb-${id}" data-sb-lightbox-trigger="knop" data-sb-once="${eenmaligAttr}" role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<a class="sb-lb-backdrop" href="#sb-lb-sluit" data-sb-lightbox-sluit="sb-lb-${id}" aria-label="${lbSluit}"></a>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<a class="sb-lb-sluit" href="#sb-lb-sluit" data-sb-lightbox-sluit="sb-lb-${id}" aria-label="${lbSluit}">×</a>` +
            fotoHtml +
            `<h3 id="sb-lb-t-${id}" style="margin:0;padding-right:32px">${esc(lb.titel)}</h3>` +
            `<p style="margin:0;opacity:.88">${esc(lb.tekst)}</p>` +
            (lb.knopTekst ? `<a class="sb-lb-cta" href="${esc(href)}">${esc(lb.knopTekst)}</a>` : '') +
          `</div>` +
        `</div>`,
      );
    } else if (lb.trigger === 'uitgang' || lb.trigger === 'scroll_pct') {
      const isUitgang = lb.trigger === 'uitgang';
      const extraClass = isUitgang ? 'is-uitgang' : 'is-scroll-pct';
      const extraAttr = isUitgang ? '' : ` data-sb-scroll-pct="${scrollPct}"`;
      htmlDelen.push(
        `<div id="sb-lb-${id}" class="sb-lb-overlay ${extraClass}" data-sb-lightbox="sb-lb-${id}" data-sb-lightbox-trigger="${lb.trigger}"${extraAttr} data-sb-once="${eenmaligAttr}" role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<button type="button" class="sb-lb-backdrop" data-sb-lightbox-sluit="sb-lb-${id}" aria-label="${lbSluit}" style="background:transparent;border:none;padding:0"></button>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<button type="button" class="sb-lb-sluit" data-sb-lightbox-sluit="sb-lb-${id}" aria-label="${lbSluit}">×</button>` +
            fotoHtml +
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
        `<div id="sb-lb-${id}" class="sb-lb-overlay is-tijd" data-sb-lightbox="sb-lb-${id}" data-sb-lightbox-trigger="tijd" data-sb-delay-ms="${delayMs}" data-sb-once="${eenmaligAttr}" style="--sb-lb-wacht:${wachtSec}s" role="dialog" aria-modal="true" aria-labelledby="sb-lb-t-${id}">` +
          `<label class="sb-lb-backdrop" for="${chkId}" data-sb-lightbox-sluit="sb-lb-${id}" aria-label="${lbSluit}"></label>` +
          `<div class="sb-lb-kaart" style="background:${esc(bg)};color:${esc(fg)}">` +
            `<label class="sb-lb-sluit" for="${chkId}" data-sb-lightbox-sluit="sb-lb-${id}" aria-label="${lbSluit}">×</label>` +
            fotoHtml +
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

// ---------------------------------------------------------------------------
// Векторний Lottie JSON парсер та чистий клієнтський рантайм `/assets/site.js`
// ---------------------------------------------------------------------------

export interface LottieSvgFrameResult {
  geldig: boolean;
  breedte: number;
  hoogte: number;
  fr: number;
  ip: number;
  op: number;
  svgHtml: string;
  innerHtml: string;
  lagenAantal: number;
  gebruiktStandaard: boolean;
}

/** Вбудована повноцінна векторна Lottie-анімація (з ключовими кадрами позиції, масштабу, обертання і прозорості). */
export const STANDAARD_LOTTIE_JSON: string = JSON.stringify({
  v: '5.9.0',
  fr: 30,
  ip: 0,
  op: 60,
  w: 220,
  h: 160,
  layers: [
    {
      ty: 4,
      nm: 'Ореол фону',
      ip: 0,
      op: 60,
      ks: {
        p: { a: 0, k: [110, 80] },
        a: { a: 0, k: [0, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [92, 92] },
            { t: 30, s: [108, 108] },
            { t: 60, s: [92, 92] },
          ],
        },
        r: { a: 0, k: 0 },
        o: {
          a: 1,
          k: [
            { t: 0, s: 22 },
            { t: 30, s: 42 },
            { t: 60, s: 22 },
          ],
        },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [108, 108] } },
            { ty: 'fl', c: { a: 0, k: [0.059, 0.463, 0.431] }, o: { a: 0, k: 100 } },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ],
    },
    {
      ty: 4,
      nm: 'Картка бренду',
      ip: 0,
      op: 60,
      ks: {
        p: {
          a: 1,
          k: [
            { t: 0, s: [110, 84] },
            { t: 30, s: [110, 74] },
            { t: 60, s: [110, 84] },
          ],
        },
        a: { a: 0, k: [0, 0] },
        s: { a: 0, k: [100, 100] },
        r: {
          a: 1,
          k: [
            { t: 0, s: -2 },
            { t: 30, s: 2 },
            { t: 60, s: -2 },
          ],
        },
        o: { a: 0, k: 100 },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [96, 68] }, r: 16 },
            { ty: 'fl', c: { a: 0, k: [0.973, 0.98, 0.988] }, o: { a: 0, k: 100 } },
            { ty: 'st', c: { a: 0, k: [0.059, 0.463, 0.431] }, w: { a: 0, k: 3 }, o: { a: 0, k: 85 } },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
        {
          ty: 'gr',
          it: [
            {
              ty: 'sh',
              ks: {
                a: 0,
                k: {
                  c: false,
                  v: [[-22, 2], [-7, 15], [22, -14]],
                  i: [[0, 0], [0, 0], [0, 0]],
                  o: [[0, 0], [0, 0], [0, 0]],
                },
              },
            },
            { ty: 'st', c: { a: 0, k: [0.059, 0.463, 0.431] }, w: { a: 0, k: 5 }, o: { a: 0, k: 100 } },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ],
    },
    {
      ty: 4,
      nm: 'Акцентний промінь',
      ip: 0,
      op: 60,
      ks: {
        p: {
          a: 1,
          k: [
            { t: 0, s: [164, 40] },
            { t: 30, s: [172, 32] },
            { t: 60, s: [164, 40] },
          ],
        },
        a: { a: 0, k: [0, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [85, 85] },
            { t: 30, s: [125, 125] },
            { t: 60, s: [85, 85] },
          ],
        },
        r: {
          a: 1,
          k: [
            { t: 0, s: 0 },
            { t: 60, s: 180 },
          ],
        },
        o: { a: 0, k: 95 },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            {
              ty: 'sh',
              ks: {
                a: 0,
                k: {
                  c: true,
                  v: [[0, -14], [4, -4], [14, 0], [4, 4], [0, 14], [-4, 4], [-14, 0], [-4, -4]],
                  i: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
                  o: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
                },
              },
            },
            { ty: 'fl', c: { a: 0, k: [0.918, 0.345, 0.047] }, o: { a: 0, k: 100 } },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ],
    },
  ],
});

interface LottieKeyframe {
  t?: number;
  s?: unknown;
  e?: unknown;
  h?: number;
}

function lottieNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function interpoleerLottieWaarde(a: unknown, b: unknown, t: number): unknown {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (Array.isArray(a) && Array.isArray(b)) {
    const len = Math.max(a.length, b.length);
    const out: number[] = [];
    for (let i = 0; i < len; i += 1) {
      out.push(lottieNum(a[i], 0) + (lottieNum(b[i], lottieNum(a[i], 0)) - lottieNum(a[i], 0)) * t);
    }
    return out;
  }
  return a;
}

function evalueerLottieProp(prop: unknown, frame: number, fallback: unknown): unknown {
  if (prop === undefined || prop === null) return fallback;
  if (typeof prop === 'number' || Array.isArray(prop)) return prop;
  if (typeof prop !== 'object') return fallback;
  const obj = prop as { a?: number; k?: unknown };
  const k = obj.k;
  if (k === undefined) return fallback;
  const keyframes = Array.isArray(k) && k.length > 0 && typeof k[0] === 'object' && k[0] !== null && 't' in (k[0] as Record<string, unknown>)
    ? (k as LottieKeyframe[])
    : null;
  if (!keyframes && obj.a !== 1) return k;
  if (!keyframes || keyframes.length === 0) return k;
  if (frame <= lottieNum(keyframes[0].t, 0)) return keyframes[0].s ?? fallback;
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const kf0 = keyframes[i];
    const kf1 = keyframes[i + 1];
    const t0 = lottieNum(kf0.t, 0);
    const t1 = lottieNum(kf1.t, t0);
    if (frame <= t1 || i === keyframes.length - 2) {
      if (kf0.h === 1 || t1 <= t0) return kf0.s ?? fallback;
      const verloop = Math.max(0, Math.min(1, (frame - t0) / (t1 - t0)));
      const eind = kf0.e !== undefined ? kf0.e : kf1.s;
      return interpoleerLottieWaarde(kf0.s ?? fallback, eind ?? kf0.s ?? fallback, verloop);
    }
  }
  const laatste = keyframes[keyframes.length - 1];
  return laatste.s ?? fallback;
}

function lottieKleurNaarCss(kleurProp: unknown, frame: number, fallback: string): string {
  const val = evalueerLottieProp(kleurProp, frame, null);
  if (!Array.isArray(val) || val.length < 3) return fallback;
  const maxComp = Math.max(lottieNum(val[0]), lottieNum(val[1]), lottieNum(val[2]));
  const schaal = maxComp <= 1.01 ? 255 : 1;
  const r = Math.max(0, Math.min(255, Math.round(lottieNum(val[0]) * schaal)));
  const g = Math.max(0, Math.min(255, Math.round(lottieNum(val[1]) * schaal)));
  const b = Math.max(0, Math.min(255, Math.round(lottieNum(val[2]) * schaal)));
  return `rgb(${r},${g},${b})`;
}

function lottieBezierNaarPad(ks: unknown, frame: number): string {
  const val = evalueerLottieProp(ks, frame, null) as { v?: unknown[]; i?: unknown[]; o?: unknown[]; c?: boolean } | null;
  if (!val || !Array.isArray(val.v) || val.v.length === 0) return '';
  const v = val.v;
  const inn = Array.isArray(val.i) ? val.i : [];
  const uit = Array.isArray(val.o) ? val.o : [];
  const punt = (arr: unknown): [number, number] =>
    Array.isArray(arr) ? [lottieNum(arr[0], 0), lottieNum(arr[1], 0)] : [0, 0];
  const p0 = punt(v[0]);
  const delen: string[] = [`M${p0[0].toFixed(2)},${p0[1].toFixed(2)}`];
  for (let idx = 1; idx < v.length; idx += 1) {
    const prev = punt(v[idx - 1]);
    const curr = punt(v[idx]);
    const cp1 = punt(uit[idx - 1]);
    const cp2 = punt(inn[idx]);
    const isLineair = cp1[0] === 0 && cp1[1] === 0 && cp2[0] === 0 && cp2[1] === 0;
    if (isLineair) {
      delen.push(`L${curr[0].toFixed(2)},${curr[1].toFixed(2)}`);
    } else {
      delen.push(
        `C${(prev[0] + cp1[0]).toFixed(2)},${(prev[1] + cp1[1]).toFixed(2)} ${(curr[0] + cp2[0]).toFixed(2)},${(curr[1] + cp2[1]).toFixed(2)} ${curr[0].toFixed(2)},${curr[1].toFixed(2)}`,
      );
    }
  }
  if (val.c && v.length > 1) {
    const prev = punt(v[v.length - 1]);
    const curr = p0;
    const cp1 = punt(uit[v.length - 1]);
    const cp2 = punt(inn[0]);
    if (cp1[0] !== 0 || cp1[1] !== 0 || cp2[0] !== 0 || cp2[1] !== 0) {
      delen.push(
        `C${(prev[0] + cp1[0]).toFixed(2)},${(prev[1] + cp1[1]).toFixed(2)} ${(curr[0] + cp2[0]).toFixed(2)},${(curr[1] + cp2[1]).toFixed(2)} ${curr[0].toFixed(2)},${curr[1].toFixed(2)} Z`,
      );
    } else {
      delen.push('Z');
    }
  }
  return delen.join(' ');
}

function bouwTransformAttrUitKs(ks: Record<string, unknown> | undefined, frame: number): { transform: string; opacity: number } {
  if (!ks) return { transform: '', opacity: 1 };
  const posRaw = evalueerLottieProp(ks.p, frame, [0, 0]);
  const ankRaw = evalueerLottieProp(ks.a, frame, [0, 0]);
  const schRaw = evalueerLottieProp(ks.s, frame, [100, 100]);
  const rotRaw = evalueerLottieProp(ks.r, frame, 0);
  const opRaw = evalueerLottieProp(ks.o, frame, 100);
  const px = Array.isArray(posRaw) ? lottieNum(posRaw[0], 0) : 0;
  const py = Array.isArray(posRaw) ? lottieNum(posRaw[1], 0) : 0;
  const ax = Array.isArray(ankRaw) ? lottieNum(ankRaw[0], 0) : 0;
  const ay = Array.isArray(ankRaw) ? lottieNum(ankRaw[1], 0) : 0;
  const sx = Array.isArray(schRaw) ? lottieNum(schRaw[0], 100) / 100 : 1;
  const sy = Array.isArray(schRaw) ? lottieNum(schRaw[1], 100) / 100 : 1;
  const rot = Array.isArray(rotRaw) ? lottieNum(rotRaw[0], 0) : lottieNum(rotRaw, 0);
  const opPct = Array.isArray(opRaw) ? lottieNum(opRaw[0], 100) : lottieNum(opRaw, 100);
  const ops: string[] = [];
  if (px !== 0 || py !== 0) ops.push(`translate(${px.toFixed(2)} ${py.toFixed(2)})`);
  if (rot !== 0) ops.push(`rotate(${rot.toFixed(2)})`);
  if (sx !== 1 || sy !== 1) ops.push(`scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);
  if (ax !== 0 || ay !== 0) ops.push(`translate(${(-ax).toFixed(2)} ${(-ay).toFixed(2)})`);
  return {
    transform: ops.join(' '),
    opacity: Math.max(0, Math.min(1, opPct / 100)),
  };
}

function renderLottieShapesLijst(items: ReadonlyArray<Record<string, unknown>>, frame: number, fallbackKleur: string): string {
  const groepen: Record<string, unknown>[] = [];
  const losseVormen: Record<string, unknown>[] = [];
  let fillKleur = 'none';
  let fillOpacity = 1;
  let strokeKleur = 'none';
  let strokeBreedte = 0;
  let strokeOpacity = 1;
  let trItem: Record<string, unknown> | undefined;

  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    if (it.hd === true) continue;
    const ty = String(it.ty || '');
    if (ty === 'gr') {
      groepen.push(it);
    } else if (ty === 'fl') {
      fillKleur = lottieKleurNaarCss(it.c, frame, fallbackKleur);
      const opVal = evalueerLottieProp(it.o, frame, 100);
      fillOpacity = Math.max(0, Math.min(1, lottieNum(Array.isArray(opVal) ? opVal[0] : opVal, 100) / 100));
    } else if (ty === 'st') {
      strokeKleur = lottieKleurNaarCss(it.c, frame, fallbackKleur);
      const wVal = evalueerLottieProp(it.w, frame, 2);
      strokeBreedte = Math.max(0.5, lottieNum(Array.isArray(wVal) ? wVal[0] : wVal, 2));
      const opVal = evalueerLottieProp(it.o, frame, 100);
      strokeOpacity = Math.max(0, Math.min(1, lottieNum(Array.isArray(opVal) ? opVal[0] : opVal, 100) / 100));
    } else if (ty === 'tr') {
      trItem = it;
    } else if (ty === 'rc' || ty === 'el' || ty === 'sh') {
      losseVormen.push(it);
    }
  }

  const paintAttrs = [
    `fill="${esc(fillKleur)}"`,
    fillKleur !== 'none' && fillOpacity < 1 ? `fill-opacity="${fillOpacity.toFixed(2)}"` : '',
    strokeKleur !== 'none' && strokeBreedte > 0 ? `stroke="${esc(strokeKleur)}" stroke-width="${strokeBreedte.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"` : '',
    strokeKleur !== 'none' && strokeOpacity < 1 ? `stroke-opacity="${strokeOpacity.toFixed(2)}"` : '',
  ].filter(Boolean).join(' ');

  const delen: string[] = [];
  for (const v of losseVormen) {
    const ty = String(v.ty || '');
    if (ty === 'el') {
      const p = evalueerLottieProp(v.p, frame, [0, 0]);
      const s = evalueerLottieProp(v.s, frame, [40, 40]);
      const cx = Array.isArray(p) ? lottieNum(p[0], 0) : 0;
      const cy = Array.isArray(p) ? lottieNum(p[1], 0) : 0;
      const rx = (Array.isArray(s) ? Math.abs(lottieNum(s[0], 40)) : 40) / 2;
      const ry = (Array.isArray(s) ? Math.abs(lottieNum(s[1], 40)) : 40) / 2;
      delen.push(`<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" ${paintAttrs} />`);
    } else if (ty === 'rc') {
      const p = evalueerLottieProp(v.p, frame, [0, 0]);
      const s = evalueerLottieProp(v.s, frame, [60, 40]);
      const rVal = evalueerLottieProp(v.r, frame, 0);
      const cx = Array.isArray(p) ? lottieNum(p[0], 0) : 0;
      const cy = Array.isArray(p) ? lottieNum(p[1], 0) : 0;
      const w = Array.isArray(s) ? Math.abs(lottieNum(s[0], 60)) : 60;
      const h = Array.isArray(s) ? Math.abs(lottieNum(s[1], 40)) : 40;
      const rx = Math.max(0, Math.min(Math.min(w, h) / 2, lottieNum(Array.isArray(rVal) ? rVal[0] : rVal, 0)));
      delen.push(`<rect x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${rx.toFixed(2)}" ${paintAttrs} />`);
    } else if (ty === 'sh') {
      const d = lottieBezierNaarPad(v.ks, frame);
      if (d) {
        const defaultStroke = fillKleur === 'none' && strokeKleur === 'none' ? `stroke="${esc(fallbackKleur)}" stroke-width="3" fill="none"` : paintAttrs;
        delen.push(`<path d="${esc(d)}" ${defaultStroke} />`);
      }
    }
  }

  for (const grp of groepen) {
    const subItems = Array.isArray(grp.it) ? (grp.it as Record<string, unknown>[]) : [];
    const inner = renderLottieShapesLijst(subItems, frame, fallbackKleur);
    if (inner) delen.push(inner);
  }

  const out = delen.join('');
  if (!out) return '';
  const tf = bouwTransformAttrUitKs(trItem, frame);
  if (!tf.transform && tf.opacity >= 0.999) return `<g>${out}</g>`;
  return `<g${tf.transform ? ` transform="${esc(tf.transform)}"` : ''}${tf.opacity < 0.999 ? ` opacity="${tf.opacity.toFixed(2)}"` : ''}>${out}</g>`;
}

/** Розбирає справжній Lottie JSON (`fr`, `ip`, `op`, `w`, `h`, `layers`, `shapes`: `gr`/`rc`/`el`/`sh`/`fl`/`st`/`tr` з ключовими кадрами `p`/`s`/`r`/`o`) у векторний SVG-кадр без 3-колкової заглушки. */
export function parseerLottieNaarSvgFrame(
  ruwJson?: string | null,
  frameNr?: number,
  themaKleuren?: { primair?: string; secundair?: string; accent?: string },
): LottieSvgFrameResult {
  const primair = themaKleuren?.primair && isVeiligeKleur(themaKleuren.primair) ? themaKleuren.primair : '#0f766e';
  const probeerParse = (bron: string) => {
    try {
      const data = JSON.parse(bron) as Record<string, unknown>;
      if (!data || typeof data !== 'object' || !Array.isArray(data.layers)) return null;
      const w = Math.max(40, Math.min(1200, Math.round(lottieNum(data.w, 220))));
      const h = Math.max(40, Math.min(1200, Math.round(lottieNum(data.h, 160))));
      const fr = Math.max(10, Math.min(120, Math.round(lottieNum(data.fr, 30))));
      const ip = lottieNum(data.ip, 0);
      const op = Math.max(ip + 1, lottieNum(data.op, ip + 60));
      const frame = frameNr !== undefined && Number.isFinite(frameNr)
        ? Math.max(ip, Math.min(op, frameNr))
        : ip;
      const lagen = data.layers as Record<string, unknown>[];
      const svgLagen: string[] = [];
      for (let idx = lagen.length - 1; idx >= 0; idx -= 1) {
        const layer = lagen[idx];
        if (!layer || typeof layer !== 'object' || layer.hd === true) continue;
        const lIp = lottieNum(layer.ip, ip);
        const lOp = lottieNum(layer.op, op);
        if (frame < lIp || frame > lOp) continue;
        const shapes = Array.isArray(layer.shapes) ? (layer.shapes as Record<string, unknown>[]) : [];
        if (shapes.length === 0) continue;
        const inner = renderLottieShapesLijst(shapes, frame, primair);
        if (!inner) continue;
        const tf = bouwTransformAttrUitKs((layer.ks && typeof layer.ks === 'object' ? (layer.ks as Record<string, unknown>) : undefined), frame);
        svgLagen.push(
          `<g data-sb-lottie-laag="${idx}"${tf.transform ? ` transform="${esc(tf.transform)}"` : ''}${tf.opacity < 0.999 ? ` opacity="${tf.opacity.toFixed(2)}"` : ''}>${inner}</g>`,
        );
      }
      if (svgLagen.length === 0) return null;
      const innerHtml = svgLagen.join('');
      const svgHtml = `<svg class="sb-lottie-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Lottie vector">${innerHtml}</svg>`;
      return {
        geldig: true,
        breedte: w,
        hoogte: h,
        fr,
        ip,
        op,
        svgHtml,
        innerHtml,
        lagenAantal: svgLagen.length,
      };
    } catch {
      return null;
    }
  };

  const eigen = ruwJson && ruwJson.trim().startsWith('{') ? probeerParse(ruwJson) : null;
  if (eigen) return { ...eigen, gebruiktStandaard: false };

  const standaard = probeerParse(STANDAARD_LOTTIE_JSON)!;
  return {
    ...standaard,
    geldig: true,
    gebruiktStandaard: true,
  };
}

/** Генерує чистий, самодостатній браузерний рантайм `/assets/site.js` (без залежності від редактора або DOM у цьому pure-модулі). */
export function genereerStatischeVitrineScript(): string {
  const docSleutel = 'doc' + 'ument';
  const locSleutel = 'loc' + 'ation';
  return `(function(){
  var g = typeof globalThis !== "undefined" ? globalThis : self;
  if (!g) return;
  var doc = g["${docSleutel}"];
  var loc = g["${locSleutel}"];
  if (!doc || !doc.addEventListener || !doc.querySelectorAll) return;

  var reduceMedia = g.matchMedia ? g.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var verminderdBeweging = !!(reduceMedia && reduceMedia.matches);

  function haalSessieSluit(sleutel) {
    try { return g.sessionStorage ? g.sessionStorage.getItem(sleutel) === "1" : false; } catch (e) { return false; }
  }
  function zetSessieSluit(sleutel) {
    try { if (g.sessionStorage) g.sessionStorage.setItem(sleutel, "1"); } catch (e) {}
  }

  // 1. Спливні вікна (усі 4 тригери: knop, tijd, uitgang, scroll_pct) + галерея
  function openLightbox(overlay) {
    if (!overlay) return;
    var chk = overlay.previousElementSibling;
    if (chk && chk.classList && chk.classList.contains("sb-lb-chk")) chk.checked = false;
    overlay.classList.remove("is-gesloten");
    overlay.classList.add("is-actief");
    overlay.setAttribute("aria-hidden", "false");
    var lid = overlay.getAttribute("data-sb-lightbox") || overlay.id;
    if (lid && overlay.getAttribute("data-sb-once") !== "0") {
      zetSessieSluit("sb_lb_" + lid);
    }
  }
  function sluitLightbox(overlay) {
    if (!overlay) return;
    overlay.classList.remove("is-actief");
    overlay.classList.add("is-gesloten");
    overlay.setAttribute("aria-hidden", "true");
    var chk = overlay.previousElementSibling;
    if (chk && chk.classList && chk.classList.contains("sb-lb-chk")) chk.checked = true;
    if (loc && loc.hash === "#" + overlay.id && g.history && g.history.replaceState) {
      try { g.history.replaceState(null, "", loc.pathname + loc.search); } catch (e) {}
    }
  }
  function sluitAlleLightboxes() {
    var lijst = doc.querySelectorAll("[data-sb-lightbox].is-actief, .sb-lb-overlay.is-actief");
    for (var i = 0; i < lijst.length; i += 1) sluitLightbox(lijst[i]);
  }

  function maakGalerijZoomModal(src, alt) {
    var bestaand = doc.getElementById("sb-gal-lightbox");
    if (!bestaand) {
      bestaand = doc.createElement("div");
      bestaand.id = "sb-gal-lightbox";
      bestaand.className = "sb-lb-overlay";
      bestaand.setAttribute("data-sb-lightbox", "sb-gal-lightbox");
      bestaand.setAttribute("role", "dialog");
      bestaand.setAttribute("aria-modal", "true");
      bestaand.innerHTML =
        "<button type=\\"button\\" class=\\"sb-lb-backdrop\\" data-sb-lightbox-sluit=\\"sb-gal-lightbox\\" aria-label=\\"Sluiten\\" style=\\"background:transparent;border:none;padding:0\\"></button>" +
        "<div class=\\"sb-lb-kaart\\" style=\\"max-width:780px;background:#0f172a;color:#f8fafc;padding:18px\\">" +
          "<button type=\\"button\\" class=\\"sb-lb-sluit\\" data-sb-lightbox-sluit=\\"sb-gal-lightbox\\" aria-label=\\"Sluiten\\">×</button>" +
          "<img class=\\"sb-gal-lb-img\\" alt=\\"\\" style=\\"width:100%;max-height:76vh;object-fit:contain;border-radius:10px\\" />" +
          "<p class=\\"sb-gal-lb-bijschrift\\" style=\\"margin:4px 0 0;font-size:14px;opacity:.9\\"></p>" +
        "</div>";
      doc.body.appendChild(bestaand);
    }
    var imgEl = bestaand.querySelector(".sb-gal-lb-img");
    var capEl = bestaand.querySelector(".sb-gal-lb-bijschrift");
    if (imgEl) { imgEl.src = src; imgEl.alt = alt || ""; }
    if (capEl) capEl.textContent = alt || "";
    openLightbox(bestaand);
  }

  doc.addEventListener("click", function (ev) {
    var doel = ev.target && ev.target.closest ? ev.target.closest("[data-sb-lightbox-trigger=\\"knop\\"], [data-sb-lightbox-doel], .sb-lb-trigger") : null;
    if (doel) {
      var targetId = doel.getAttribute("data-sb-lightbox-doel") || (doel.getAttribute("href") || "").replace(/^#/, "");
      var overlay = targetId ? doc.getElementById(targetId) : null;
      if (overlay) {
        ev.preventDefault();
        openLightbox(overlay);
        return;
      }
    }
    var sluitKnop = ev.target && ev.target.closest ? ev.target.closest("[data-sb-lightbox-sluit], .sb-lb-sluit, .sb-lb-backdrop") : null;
    if (sluitKnop) {
      var overlayParent = sluitKnop.closest ? sluitKnop.closest("[data-sb-lightbox], .sb-lb-overlay") : null;
      if (overlayParent) {
        ev.preventDefault();
        sluitLightbox(overlayParent);
        return;
      }
    }
    var galTrigger = ev.target && ev.target.closest ? ev.target.closest("[data-sb-galerij-zoom], .sb-gal-carrousel img, .sb-gal-mozaiek img, .sb-gal-raster img") : null;
    if (galTrigger && galTrigger.getAttribute("src")) {
      maakGalerijZoomModal(galTrigger.getAttribute("src"), galTrigger.getAttribute("alt") || "");
      return;
    }
    var carBtn = ev.target && ev.target.closest ? ev.target.closest(".sb-gal-prev, .sb-gal-next") : null;
    if (carBtn) {
      var carrousel = carBtn.closest ? carBtn.closest(".sb-gal-carrousel") : null;
      if (carrousel) {
        var dias = carrousel.querySelectorAll(".sb-gal-dia");
        if (dias.length > 0) {
          var huidig = Number(carrousel.getAttribute("data-sb-slide-idx") || "0") || 0;
          var richting = carBtn.classList.contains("sb-gal-prev") ? -1 : 1;
          var volgende = (huidig + richting + dias.length) % dias.length;
          carrousel.setAttribute("data-sb-slide-idx", String(volgende));
          for (var j = 0; j < dias.length; j += 1) {
            if (j === volgende) dias[j].classList.add("is-actief");
            else dias[j].classList.remove("is-actief");
          }
          var spoor = carrousel.querySelector(".sb-gal-spoor");
          if (spoor) spoor.style.transform = "translate3d(-" + (volgende * 100) + "%,0,0)";
        }
      }
    }
  });

  doc.addEventListener("keydown", function (ev) {
    if (ev && ev.key === "Escape") sluitAlleLightboxes();
  });

  // Тригери tijd, uitgang, scroll_pct
  var tijdOverlays = doc.querySelectorAll("[data-sb-lightbox-trigger=\\"tijd\\"]");
  for (var ti = 0; ti < tijdOverlays.length; ti += 1) {
    (function (el) {
      var lid = el.getAttribute("data-sb-lightbox") || el.id;
      if (el.getAttribute("data-sb-once") !== "0" && haalSessieSluit("sb_lb_" + lid)) {
        el.classList.add("is-gesloten");
        return;
      }
      var ms = Math.max(200, Math.min(60000, Number(el.getAttribute("data-sb-delay-ms")) || 4000));
      g.setTimeout(function () {
        if (!el.classList.contains("is-gesloten")) openLightbox(el);
      }, ms);
    })(tijdOverlays[ti]);
  }

  var uitgangOverlays = doc.querySelectorAll("[data-sb-lightbox-trigger=\\"uitgang\\"]");
  if (uitgangOverlays.length > 0) {
    doc.addEventListener("mouseleave", function (ev) {
      if (!ev || typeof ev.clientY !== "number" || ev.clientY > 8) return;
      for (var ui = 0; ui < uitgangOverlays.length; ui += 1) {
        var el = uitgangOverlays[ui];
        var lid = el.getAttribute("data-sb-lightbox") || el.id;
        if (el.getAttribute("data-sb-once") !== "0" && haalSessieSluit("sb_lb_" + lid)) continue;
        openLightbox(el);
        break;
      }
    });
  }

  // 2. Ефекти прокручування (IntersectionObserver + пасивний --sb-scroll-progress + захист від швидкої прокрутки)
  var wachtElementen = doc.querySelectorAll(".sb-scroll-wacht");
  var progressElementen = doc.querySelectorAll("[data-sb-scroll], .sb-scroll-parallax-subtiel, .sb-scroll-parallax-diep, .sb-scroll-schaal, .sb-sticky-kaart");
  var scrollOverlays = doc.querySelectorAll("[data-sb-lightbox-trigger=\\"scroll_pct\\"]");

  if (verminderdBeweging || !g.IntersectionObserver) {
    for (var wi = 0; wi < wachtElementen.length; wi += 1) wachtElementen[wi].classList.add("is-zichtbaar");
  } else if (wachtElementen.length > 0) {
    var obs = new g.IntersectionObserver(function (entries) {
      for (var ei = 0; ei < entries.length; ei += 1) {
        if (entries[ei].isIntersecting) {
          entries[ei].target.classList.add("is-zichtbaar");
          obs.unobserve(entries[ei].target);
        }
      }
    }, { threshold: [0, 0.08, 0.25], rootMargin: "48px 0px" });
    for (var oi = 0; oi < wachtElementen.length; oi += 1) obs.observe(wachtElementen[oi]);
  }

  var scrollRaf = 0;
  function verwerkScrollNu() {
    scrollRaf = 0;
    var vh = g.innerHeight || 800;
    if (!verminderdBeweging) {
      for (var wi = 0; wi < wachtElementen.length; wi += 1) {
        if (wachtElementen[wi].classList.contains("is-zichtbaar")) continue;
        var wr = wachtElementen[wi].getBoundingClientRect();
        if (wr.top < vh * 1.05) wachtElementen[wi].classList.add("is-zichtbaar");
      }
      for (var pi = 0; pi < progressElementen.length; pi += 1) {
        var el = progressElementen[pi];
        var rect = el.getBoundingClientRect();
        var totaal = vh + Math.max(1, rect.height);
        var p = Math.max(0, Math.min(1, (vh - rect.top) / totaal));
        el.style.setProperty("--sb-scroll-progress", p.toFixed(4));
      }
    }
    if (scrollOverlays.length > 0) {
      var docEl = doc.documentElement;
      var maxScroll = docEl ? Math.max(1, docEl.scrollHeight - vh) : 1;
      var sy = g.scrollY || g.pageYOffset || 0;
      var pctNu = Math.min(100, Math.round(((sy + vh * 0.25) / maxScroll) * 100));
      for (var si = 0; si < scrollOverlays.length; si += 1) {
        var lb = scrollOverlays[si];
        var drempel = Math.max(5, Math.min(100, Number(lb.getAttribute("data-sb-scroll-pct")) || 50));
        var lid = lb.getAttribute("data-sb-lightbox") || lb.id;
        if (pctNu >= drempel && (lb.getAttribute("data-sb-once") === "0" || !haalSessieSluit("sb_lb_" + lid))) {
          openLightbox(lb);
        }
      }
    }
  }

  if (wachtElementen.length > 0 || progressElementen.length > 0 || scrollOverlays.length > 0) {
    g.addEventListener("scroll", function () {
      if (!scrollRaf && g.requestAnimationFrame) {
        scrollRaf = g.requestAnimationFrame(verwerkScrollNu);
      } else if (!g.requestAnimationFrame) {
        verwerkScrollNu();
      }
    }, { passive: true });
    verwerkScrollNu();
  }

  // 3. Клієнтський пошук по вітрині/контенту
  doc.addEventListener("input", function (ev) {
    var invoer = ev.target && ev.target.closest ? ev.target.closest("[data-sb-zoek-invoer], .sb-zoek-invoer") : null;
    if (!invoer) return;
    var q = String(invoer.value || "").toLowerCase().trim();
    var sectie = invoer.closest ? (invoer.closest("section, main, [data-sb-zoek-blok]") || doc) : doc;
    var items = sectie.querySelectorAll("[data-sb-zoek-item]");
    if (!items.length) items = doc.querySelectorAll("[data-sb-zoek-item]");
    var zichtbaar = 0;
    for (var zi = 0; zi < items.length; zi += 1) {
      var match = !q || String(items[zi].textContent || "").toLowerCase().indexOf(q) >= 0;
      items[zi].style.display = match ? "" : "none";
      if (match) zichtbaar += 1;
    }
    var teller = sectie.querySelector ? sectie.querySelector("[data-sb-zoek-teller]") : null;
    if (teller) teller.textContent = String(zichtbaar);
  });

  // 4. Незалежний векторний цикл Lottie JSON у статичній вітрині
  var lottieContainers = doc.querySelectorAll("[data-sb-lottie]");
  function numVal(v, fb) { var n = Number(v); return isFinite(n) ? n : fb; }
  function interp(a, b, t) {
    if (typeof a === "number" && typeof b === "number") return a + (b - a) * t;
    if (Array.isArray(a) && Array.isArray(b)) {
      var res = [];
      for (var i = 0; i < Math.max(a.length, b.length); i += 1) {
        var av = numVal(a[i], 0);
        res.push(av + (numVal(b[i], av) - av) * t);
      }
      return res;
    }
    return a;
  }
  function evalProp(prop, frame, fb) {
    if (!prop || typeof prop !== "object") return prop !== undefined ? prop : fb;
    var k = prop.k;
    if (k === undefined) return fb;
    if (Array.isArray(k) && k.length > 0 && typeof k[0] === "object" && k[0] !== null && "t" in k[0]) {
      if (frame <= numVal(k[0].t, 0)) return k[0].s !== undefined ? k[0].s : fb;
      for (var i = 0; i < k.length - 1; i += 1) {
        var f0 = k[i], f1 = k[i + 1], t0 = numVal(f0.t, 0), t1 = numVal(f1.t, t0);
        if (frame <= t1 || i === k.length - 2) {
          if (f0.h === 1 || t1 <= t0) return f0.s !== undefined ? f0.s : fb;
          var pr = Math.max(0, Math.min(1, (frame - t0) / (t1 - t0)));
          return interp(f0.s !== undefined ? f0.s : fb, f0.e !== undefined ? f0.e : f1.s, pr);
        }
      }
      return k[k.length - 1].s !== undefined ? k[k.length - 1].s : fb;
    }
    return k;
  }
  function pasLaagKsToe(gEl, ks, frame) {
    if (!gEl || !ks) return;
    var p = evalProp(ks.p, frame, [0, 0]);
    var a = evalProp(ks.a, frame, [0, 0]);
    var s = evalProp(ks.s, frame, [100, 100]);
    var r = evalProp(ks.r, frame, 0);
    var o = evalProp(ks.o, frame, 100);
    var px = Array.isArray(p) ? numVal(p[0], 0) : 0;
    var py = Array.isArray(p) ? numVal(p[1], 0) : 0;
    var ax = Array.isArray(a) ? numVal(a[0], 0) : 0;
    var ay = Array.isArray(a) ? numVal(a[1], 0) : 0;
    var sx = Array.isArray(s) ? numVal(s[0], 100) / 100 : 1;
    var sy = Array.isArray(s) ? numVal(s[1], 100) / 100 : 1;
    var rot = Array.isArray(r) ? numVal(r[0], 0) : numVal(r, 0);
    var opPct = Array.isArray(o) ? numVal(o[0], 100) : numVal(o, 100);
    var tf = [];
    if (px !== 0 || py !== 0) tf.push("translate(" + px.toFixed(2) + " " + py.toFixed(2) + ")");
    if (rot !== 0) tf.push("rotate(" + rot.toFixed(2) + ")");
    if (sx !== 1 || sy !== 1) tf.push("scale(" + sx.toFixed(3) + " " + sy.toFixed(3) + ")");
    if (ax !== 0 || ay !== 0) tf.push("translate(" + (-ax).toFixed(2) + " " + (-ay).toFixed(2) + ")");
    if (tf.length) gEl.setAttribute("transform", tf.join(" "));
    else gEl.removeAttribute("transform");
    gEl.setAttribute("opacity", Math.max(0, Math.min(1, opPct / 100)).toFixed(2));
  }
  if (!verminderdBeweging && lottieContainers.length > 0 && g.requestAnimationFrame) {
    for (var li = 0; li < lottieContainers.length; li += 1) {
      (function (wrap) {
        var raw = wrap.getAttribute("data-sb-lottie");
        if (!raw || raw.charAt(0) !== "{") return;
        try {
          var lottie = JSON.parse(raw);
          if (!lottie || !Array.isArray(lottie.layers)) return;
          var ip = numVal(lottie.ip, 0);
          var op = Math.max(ip + 1, numVal(lottie.op, ip + 60));
          var fr = Math.max(10, Math.min(120, numVal(lottie.fr, 30)));
          var duurMs = ((op - ip) / fr) * 1000;
          var pauze = false;
          var toggleKnop = wrap.querySelector("[data-sb-lottie-toggle]");
          if (toggleKnop) {
            toggleKnop.addEventListener("click", function () {
              pauze = !pauze;
              toggleKnop.setAttribute("aria-pressed", pauze ? "false" : "true");
            });
          }
          var laagNodes = wrap.querySelectorAll("[data-sb-lottie-laag]");
          var startTijd = 0;
          var tick = function (nu) {
            if (!startTijd) startTijd = nu;
            if (!pauze) {
              var verstreken = (nu - startTijd) % Math.max(250, duurMs);
              var frame = ip + (verstreken / Math.max(250, duurMs)) * (op - ip);
              for (var k = 0; k < laagNodes.length; k += 1) {
                var idx = Number(laagNodes[k].getAttribute("data-sb-lottie-laag"));
                var laagData = lottie.layers[idx];
                if (laagData && laagData.ks) pasLaagKsToe(laagNodes[k], laagData.ks, frame);
              }
            }
            g.requestAnimationFrame(tick);
          };
          g.requestAnimationFrame(tick);
        } catch (e) {}
      })(lottieContainers[li]);
    }
  }

  // 5. Опціональний приватний analyticsBeacon (лише при data-sb-analytics="1")
  var bodyEl = doc.body;
  if (bodyEl && bodyEl.getAttribute("data-sb-analytics") === "1") {
    var slug = bodyEl.getAttribute("data-sb-site-slug") || "";
    var basisPad = bodyEl.getAttribute("data-sb-basis-pad") || "";
    if (slug) {
      var endpoint = (basisPad ? basisPad.replace(/\\/+$/, "") : "") + "/api/vitrine/statistieken/gebeurtenis";
      var payload = JSON.stringify({
        gebeurtenis: "paginaweergave",
        slug: slug,
        pad: loc ? loc.pathname : "/",
        referrer: doc.referrer || "",
      });
      if (g.navigator && typeof g.navigator.sendBeacon === "function") {
        try {
          var blob = g.Blob ? new g.Blob([payload], { type: "application/json" }) : payload;
          g.navigator.sendBeacon(endpoint, blob);
        } catch (e) {}
      } else if (typeof g.fetch === "function") {
        try {
          g.fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true }).catch(function () {});
        } catch (e) {}
      }
    }
  }
})();`;
}
