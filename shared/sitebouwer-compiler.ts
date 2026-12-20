// SITEBOUWER-005 / SITEBOUWER-008 — детермінований компілятор статичного HTML/CSS (`0 KB editor runtime`),
// повна підтримка всіх 26 видів `SiteElementSoort`, 45 SVG-масок, @container (--sb-schaal), 3 брейкпоінти (1280/768/390),
// перенос слів (overflow-wrap: break-word; min-width: 0), порядок order/grid-row, пісочниця віджетів,
// CMS-репітери, форми v4, Lightbox, SEO/GEO (sitemap_index.xml, robots.txt, llms.txt, WebMCP, RSS) та ZIP через fflate.
// Pure module (без node:*, без Array.prototype.at, без String.prototype.replaceAll, без імпорту vlaggen).
import { strToU8, zipSync } from 'fflate';
import {
  bouwAfspraakHrefVoorAanbod,
  renderAanbodKaartHtml,
  renderAanbodLijstHtml,
  type AanbodKaartItem,
} from './sitebouwer-aanbod-model';
import {
  bouwAnimatiesCss,
  bouwLightboxHtmlEnCss,
  bouwSectieVerdelerSvg,
  genereerStatischeVitrineScript,
  parseerLottieNaarSvgFrame,
  STANDAARD_LOTTIE_JSON,
  type AnimatieInstelling,
} from './sitebouwer-animaties';
import {
  renderCmsRepeaterHtml,
  renderFormulierV4Html,
  sanitiseerRijkTekst,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from './sitebouwer-cms';
import {
  vertaalBlogCategorie,
  type BlogReactie,
} from './sitebouwer-blog-en-formulieren-v2';
import {
  bouwLlmsTxt,
  bouwRobotsTxt,
  bouwRssXml,
  bouwSitemapIndexXml,
  bouwSitemapXml,
  bouwTransformStijlVoorFoto,
  bouwWebMcpManifest,
  normaliseerFocalPoint,
  vindSvgMaskerVorm,
  type BlogBerichtVoorGeo,
  type DynamischeRouteVoorGeo,
} from './sitebouwer-fotostudio-en-geo';
import { VORM_VECTOR_BIBLIOTHEEK } from './sitebouwer-maskers-en-catalogus';
import {
  bouwTaalWisselaarHtmlEnCss,
  pasTaalVariantToeOpDocument,
  type BezoekerTaal,
} from './sitebouwer-meertalig';
import { bouwMerkCssVariabelen } from './sitebouwer-merk';
import {
  stijlVoorApparaat,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type SemantischeTekstTag,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';
import {
  bouwRoosterCssVoorSectie,
  bouwVeiligeTekstWrapCss,
} from './sitebouwer-rooster';
import {
  bouwPaginaSeoMetaHtml,
  sanitiseerAangepasteCode,
  type AangepasteCodeSlots,
  type SeoAlternate,
} from './sitebouwer-seo';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escHtml = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c] || c);

const veiligDomId = (raw: unknown, prefix = 'sb'): string =>
  `${prefix}-${String(raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || 'id'}`;

function veiligeMediaUrl(raw: unknown): string {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s.slice(0, 1000);
  if (/^https:\/\//i.test(s)) return s.slice(0, 1000);
  return '';
}

function schoonCssToken(raw: unknown, fallback = 'inherit'): string {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f{}<>;"\\]/g, '').trim().slice(0, 240);
  if (!s) return fallback;
  if (/@import|expression\s*\(|javascript\s*:/i.test(s)) return fallback;
  return s;
}

/** Огортає кастомний HTML/CSS/JS віджет у самодостатній документ пісочниці зі суворим CSP та повідомленням про висоту. */
export function bouwZandbakHtml(zandbak: { id: string; html: string; css: string; js: string }): string {
  const veiligId = escHtml(zandbak.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const veiligeCss = String(zandbak.css || '').replace(/<\/style\s*>/gi, '<\\/style>');
  const veiligeJs = String(zandbak.js || '').replace(/<\/script\s*>/gi, '<\\/script>');
  return `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: https:; connect-src 'none'; form-action 'none'" />
<style>*,*::before,*::after{box-sizing:border-box}body{margin:0;padding:4px;font-family:system-ui,-apple-system,sans-serif;overflow-x:hidden}${veiligeCss}</style>
</head>
<body>
${zandbak.html || ''}
<script>
(() => {
  const stuur = () => {
    const h = Math.max(48, Math.ceil(document.documentElement.scrollHeight));
    try { parent.postMessage({ type: 'sb-zandbak-hoogte', id: '${veiligId}', hoogte: h }, '*'); } catch {}
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(stuur).observe(document.body);
  window.addEventListener('load', stuur);
  setTimeout(stuur, 60);
  try {
${veiligeJs}
  } catch (err) {
    console.warn('Zandbak widget:', err);
  }
})();
</script>
</body>
</html>`;
}

const schoonCssDeel = (raw: unknown): string =>
  String(raw ?? '').replace(/[{};<>]/g, '').replace(/!important/gi, '').trim();

const TOEGESTANE_SEMANTISCHE_TAGS = new Set<SemantischeTekstTag>([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'blockquote',
]);

const TOEGESTANE_RIJK_TAGS = new Set([
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'a', 'ul', 'ol', 'li', 'p', 'br', 'span', 'blockquote',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'code',
]);

const VEILIGE_RIJK_STIJL_PROPS = new Set([
  'color',
  'background-color',
  'font-size',
  'font-family',
  'line-height',
  'letter-spacing',
  'text-decoration',
  'text-shadow',
  '-webkit-text-stroke',
  'font-weight',
  'font-style',
  'text-align',
]);

function sanitiseerRijkStijlAttribuut(raw: string): string {
  const delen = raw.split(';');
  const veilig: string[] = [];
  for (const deel of delen) {
    const colonIdx = deel.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = deel.slice(0, colonIdx).trim().toLowerCase();
    const val = deel.slice(colonIdx + 1).replace(/!important/gi, '').trim();
    if (!VEILIGE_RIJK_STIJL_PROPS.has(prop)) continue;
    if (!val || val.length > 240) continue;
    if (/url\s*\(|expression\s*\(|@import|javascript\s*:|vbscript\s*:|-moz-binding|[{}<>\\]/i.test(val)) continue;
    veilig.push(`${prop}:${val}`);
  }
  return veilig.join(';');
}

/**
 * Безпечний санітизатор вбудованого форматованого тексту (`rijkTekstHtml`).
 * Дозволяє лише безпечні теги форматування й підмножину стилів, вирізаючи `<script>`, `<iframe>`, `on*` та `javascript:`.
 */
export function sanitiseerRijkTekstHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let invoer = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 50_000);
  if (!invoer.trim()) return '';

  const gevaarlijkBlokRe = /<(script|style|iframe|object|embed|svg|math|noscript|template|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
  for (let pass = 0; pass < 6; pass += 1) {
    const volgende = invoer.replace(/<!--[\s\S]*?-->/g, '').replace(gevaarlijkBlokRe, '');
    if (volgende === invoer) break;
    invoer = volgende;
  }
  invoer = invoer.replace(/<(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*$/gi, '');

  const uit: string[] = [];
  let pos = 0;
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^<>]*)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(invoer)) !== null) {
    if (match.index > pos) {
      uit.push(invoer.slice(pos, match.index).replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    }
    pos = match.index + match[0].length;
    const isSluit = match[1] === '/';
    const tag = match[2].toLowerCase();
    const ruwAttrs = match[3] || '';

    if (!TOEGESTANE_RIJK_TAGS.has(tag)) {
      continue;
    }
    if (tag === 'br') {
      if (!isSluit) uit.push('<br />');
      continue;
    }
    if (isSluit) {
      uit.push(`</${tag}>`);
      continue;
    }

    const attrsOut: string[] = [];
    let heeftHref = false;
    let isBlank = false;
    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(ruwAttrs)) !== null) {
      const aNaam = am[1].toLowerCase();
      const aVal = am[2] ?? am[3] ?? am[4] ?? '';
      if (aNaam.startsWith('on') || aNaam === 'srcdoc' || aNaam === 'formaction') continue;
      if (tag === 'a' && aNaam === 'href') {
        const trim = aVal.trim();
        const veilige = /^\s*(javascript|vbscript|data)\s*:/i.test(trim) ? '#' : veiligeHref(trim);
        attrsOut.push(`href="${escHtml(veilige)}"`);
        heeftHref = true;
      } else if (tag === 'a' && aNaam === 'target' && aVal.trim() === '_blank') {
        attrsOut.push('target="_blank"');
        isBlank = true;
      } else if (aNaam === 'dir' && (aVal === 'ltr' || aVal === 'rtl' || aVal === 'auto')) {
        attrsOut.push(`dir="${aVal}"`);
      } else if (aNaam === 'style') {
        const sCss = sanitiseerRijkStijlAttribuut(aVal);
        if (sCss) attrsOut.push(`style="${escHtml(sCss)}"`);
      }
    }
    if (tag === 'a') {
      if (!heeftHref) attrsOut.push('href="#"');
      if (isBlank) attrsOut.push('rel="noopener noreferrer"');
    }
    uit.push(`<${tag}${attrsOut.length ? ` ${attrsOut.join(' ')}` : ''}>`);
  }

  if (pos < invoer.length) {
    uit.push(invoer.slice(pos).replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  }
  return uit.join('');
}

const scrollKlasseVoorEffect = (soort?: string | null): string => {
  switch (soort) {
    case 'reveal-zichtbaar':
      return 'sb-scroll-reveal sb-scroll-wacht';
    case 'parallax-subtiel':
      return 'sb-scroll-parallax-subtiel';
    case 'parallax-diep':
      return 'sb-scroll-parallax-diep';
    case 'schaal-op-scroll':
      return 'sb-scroll-schaal sb-scroll-wacht';
    case 'sticky-kaart':
      return 'sb-scroll-sticky sb-sticky-kaart';
    case 'vervaag-uit':
      return 'sb-scroll-vervaag sb-scroll-wacht';
    case 'draai-subtiel':
      return 'sb-scroll-draai sb-scroll-wacht';
    case 'horizontaal-glijden':
      return 'sb-scroll-glijden sb-scroll-wacht';
    default:
      return '';
  }
};

function cssRegelsVoorEl(klasse: string, el: SiteElement, opties: { isVrijCanvasChild?: boolean } = {}): string[] {
  const lijst: string[] = [];
  const vormCss = (app: BouwerApparaat) => {
    const s = app === 'computer' ? el.stijl : stijlVoorApparaat(el.stijl, app);
    const decls: string[] = [];
    if (opties.isVrijCanvasChild && app === 'computer') {
      decls.push('position:absolute', `left:${Math.round(s.x ?? 0)}px`, `top:${Math.round(s.y ?? 0)}px`);
    } else if (opties.isVrijCanvasChild && (s.x !== undefined || s.y !== undefined)) {
      if (s.x !== undefined) decls.push(`left:${Math.round(s.x)}px`);
      if (s.y !== undefined) decls.push(`top:${Math.round(s.y)}px`);
    }
    if (s.achtergrond) decls.push(`background:${schoonCssDeel(s.achtergrond)}`);
    if (s.verloop) decls.push(`background:${schoonCssDeel(s.verloop)}`);
    if (s.tekstKleur) decls.push(`color:${schoonCssDeel(s.tekstKleur)}`);
    if (s.randKleur || s.randDiktePx !== undefined) {
      decls.push(`border:${Math.max(0, s.randDiktePx ?? 1)}px solid ${schoonCssDeel(s.randKleur || 'currentColor')}`);
    }
    if (s.straalPx !== undefined) decls.push(`border-radius:${Math.max(0, s.straalPx)}px`);
    if (s.paddingPx !== undefined) decls.push(`padding:${Math.max(0, s.paddingPx)}px`);
    if (s.marginBovenPx !== undefined) decls.push(`margin-top:${Math.round(s.marginBovenPx)}px`);
    if (s.marginOnderPx !== undefined) decls.push(`margin-bottom:${Math.round(s.marginOnderPx)}px`);
    if (s.lettertype) decls.push(`font-family:${schoonCssDeel(s.lettertype)}`);
    if (s.groottePx !== undefined) decls.push(`font-size:${Math.max(11, s.groottePx)}px`);
    if (s.gewicht !== undefined) decls.push(`font-weight:${s.gewicht}`);
    if (s.regelhoogte !== undefined) decls.push(`line-height:${s.regelhoogte}`);
    if (s.letterAfstandPx !== undefined) decls.push(`letter-spacing:${s.letterAfstandPx}px`);
    if (s.tekstTransform) decls.push(`text-transform:${schoonCssDeel(s.tekstTransform)}`);
    if (s.tekstSchaduw && s.tekstSchaduw !== 'geen') {
      decls.push(`text-shadow:${s.tekstSchaduw === 'zacht' ? '0 2px 8px rgba(15,23,42,.24)' : schoonCssDeel(s.tekstSchaduw)}`);
    }
    if (s.tekstOmtrek) decls.push(`-webkit-text-stroke:${schoonCssDeel(s.tekstOmtrek)}`);
    if (s.schriftRichting) decls.push(`direction:${schoonCssDeel(s.schriftRichting)}`);
    if (s.tekstUitlijning) decls.push(`text-align:${schoonCssDeel(s.tekstUitlijning)}`);
    if (s.minBreedtePx !== undefined) decls.push(`min-width:${Math.max(0, s.minBreedtePx)}px`);
    if (s.maxBreedtePx !== undefined) decls.push(`max-width:${Math.max(24, s.maxBreedtePx)}px`);
    if (s.minHoogte !== undefined) decls.push(`min-height:${Math.max(20, s.minHoogte)}px`);
    if (s.hoogte) {
      decls.push(`height:${schoonCssDeel(s.hoogte)}`);
    } else if (s.h !== undefined && Number.isFinite(s.h)) {
      decls.push(`height:${Math.max(20, Math.min(2000, Math.round(s.h)))}px`);
    } else if (el.soort === 'afbeelding' && s.w !== undefined && s.minHoogte !== undefined) {
      decls.push(`height:${Math.max(20, Math.min(2000, Math.round(s.minHoogte)))}px`);
    }
    if (s.breedte) {
      decls.push(`width:${schoonCssDeel(s.breedte)}`);
    } else if (s.w !== undefined && Number.isFinite(s.w)) {
      decls.push(`width:${Math.max(24, Math.min(1280, Math.round(s.w)))}px`);
      decls.push('max-width:100%');
    }
    if (s.doorzichtigheid !== undefined) decls.push(`opacity:${s.doorzichtigheid}`);
    if (s.achtergrondBlurPx && s.achtergrondBlurPx > 0) {
      const b = Math.min(40, Math.round(s.achtergrondBlurPx));
      decls.push(`backdrop-filter:blur(${b}px)`);
    }
    if (s.rotatie) decls.push(`transform:rotate(${s.rotatie}deg)`);
    if (s.z !== undefined) decls.push(`z-index:${Math.round(s.z)}`);
    if (!opties.isVrijCanvasChild && (s.vastgezet === true || s.vastgezet === 'boven')) {
      decls.push('position:sticky', 'top:0');
    } else if (!opties.isVrijCanvasChild && s.vastgezet === 'onder') {
      decls.push('position:sticky', 'bottom:0');
    }
    if (s.schaduw === 'zacht') decls.push('box-shadow:0 8px 24px rgba(15,23,42,.08)');
    else if (s.schaduw === 'sterk') decls.push('box-shadow:0 16px 40px rgba(15,23,42,.18)');
    return decls.join(';');
  };

  const base = vormCss('computer');
  if (base) lijst.push(`.${klasse}{${base}}`);
  const zweven = el.stijl.knopStaten?.zweven;
  const hoverObj = el.hoverStijl ?? el.stijl.hoverStijl;
  const hBg = hoverObj?.achtergrond || el.stijl.hoverAchtergrond || zweven?.vulling?.achtergrond;
  const hFg = hoverObj?.tekstKleur || el.stijl.hoverTekstKleur || zweven?.vulling?.tekstKleur;
  const hRand = hoverObj?.randKleur || el.stijl.hoverRandKleur || zweven?.rand?.kleur;
  const hRandDikte = hoverObj?.randDiktePx ?? zweven?.rand?.diktePx;
  const hSchaduw = hoverObj?.schaduw || el.stijl.hoverSchaduw || zweven?.schaduw?.waarde || zweven?.schaduw?.soort;
  const hSchaal = hoverObj?.schaal ?? el.stijl.hoverSchaal;
  if (hBg || hFg || hRand || hSchaduw || hSchaal) {
    const h: string[] = [];
    if (hBg) h.push(`background:${schoonCssDeel(hBg)}`);
    if (hFg) h.push(`color:${schoonCssDeel(hFg)}`);
    if (hRand) {
      if (hRandDikte !== undefined) {
        h.push(`border:${Math.max(0, hRandDikte)}px solid ${schoonCssDeel(hRand)}`);
      } else {
        h.push(`border-color:${schoonCssDeel(hRand)}`);
      }
    }
    if (hSchaduw === 'zacht') h.push('box-shadow:0 8px 24px rgba(15,23,42,.14)');
    else if (hSchaduw === 'sterk') h.push('box-shadow:0 16px 38px rgba(15,23,42,.24)');
    else if (hSchaduw && hSchaduw !== 'geen') h.push(`box-shadow:${schoonCssDeel(hSchaduw)}`);
    if (hSchaal !== undefined && Number.isFinite(hSchaal)) h.push(`transform:scale(${hSchaal})`);
    if (h.length) lijst.push(`.${klasse}:hover{${h.join(';')}}`);
  }
  const actief = el.stijl.knopStaten?.actief;
  if (actief) {
    const a: string[] = [];
    if (actief.vulling?.achtergrond) a.push(`background:${schoonCssDeel(actief.vulling.achtergrond)}`);
    if (actief.vulling?.tekstKleur) a.push(`color:${schoonCssDeel(actief.vulling.tekstKleur)}`);
    if (actief.rand?.kleur) a.push(`border-color:${schoonCssDeel(actief.rand.kleur)}`);
    if (a.length) lijst.push(`.${klasse}:active{${a.join(';')}}`);
  }
  if (el.disabled || el.stijl.disabled) {
    const uit = el.stijl.knopStaten?.uitgeschakeld;
    const d: string[] = ['opacity:0.55', 'cursor:not-allowed', 'pointer-events:none'];
    if (uit?.vulling?.achtergrond) d.push(`background:${schoonCssDeel(uit.vulling.achtergrond)}`);
    if (uit?.vulling?.tekstKleur) d.push(`color:${schoonCssDeel(uit.vulling.tekstKleur)}`);
    if (uit?.rand?.kleur) d.push(`border-color:${schoonCssDeel(uit.rand.kleur)}`);
    lijst.push(`.${klasse}:disabled,.${klasse}[aria-disabled="true"]{${d.join(';')}}`);
  }
  if (el.stijl.perApparaat?.tablet) {
    const tab = vormCss('tablet');
    if (tab) lijst.push(`@media(max-width:768px){.${klasse}{${tab}}}`);
  }
  if (el.stijl.perApparaat?.telefoon) {
    const tel = vormCss('telefoon');
    if (tel) lijst.push(`@media(max-width:390px){.${klasse}{${tel}}}`);
  }
  if (el.stijl.verborgenOp?.includes('tablet')) lijst.push(`@media(min-width:391px) and (max-width:768px){.${klasse}{display:none}}`);
  if (el.stijl.verborgenOp?.includes('telefoon')) lijst.push(`@media(max-width:390px){.${klasse}{display:none}}`);
  if (el.stijl.verborgenOp?.includes('computer')) lijst.push(`@media(min-width:769px){.${klasse}{display:none}}`);
  return lijst;
}

export interface CompileerOpties {
  basisPad?: string;
  basisUrl?: string;
  actieUrlFormulieren?: string;
  actieUrlAanbod?: string;
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  formulieren?: readonly SiteFormulierSchema[];
  aanbodItems?: readonly AanbodKaartItem[];
  blogBerichten?: readonly BlogBerichtVoorGeo[];
  blogReacties?: readonly BlogReactie[];
  dynamischeRoutes?: readonly DynamischeRouteVoorGeo[];
  aangepasteCode?: AangepasteCodeSlots;
  aangepasteRobotsTxt?: string;
  analyticsBeacon?: boolean;
}

function renderIcoonSvg(naamRaw: unknown, maat = 24): string {
  const n = String(naamRaw ?? '').toLowerCase();
  const s = Math.max(12, Math.min(48, Math.round(maat)));
  if (/hart|heart|серц/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.7-9.6-9C.9 8.7 3 5 6.8 5c2 0 3.7 1 5.2 2.7C13.5 6 15.2 5 17.2 5 21 5 23.1 8.7 21.6 12c-2.1 4.3-9.6 9-9.6 9z"/></svg>`;
  }
  if (/vink|check|галоч/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
  }
  if (/telefoon|phone|тел/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.8 19.8 0 0 1 3.1 5.18 2 2 0 0 1 5.1 3h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L9.1 10.9a16 16 0 0 0 4 4l1.26-1.26a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
  }
  if (/mail|пошт/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>`;
  }
  if (/locatie|mappin|map|карт|місц/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>`;
  }
  if (/download|завантаж/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
  }
  if (/calendar|agenda|календар|запис/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  }
  if (/extern|посилан|nieuw/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
  }
  if (/play|пуск|відтвор/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
  }
  if (/shopping|bag|кошик|winkel/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;
  }
  if (/pijl|arrow|стріл/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg>`;
  }
  if (/sparkle|іскр|зірк/.test(n)) {
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="currentColor" aria-hidden="true"><polygon points="12 2 15 9 22 9.5 16.8 14.2 18.4 21 12 17.3 5.6 21 7.2 14.2 2 9.5 9 9"/></svg>`;
}

function verzamelCssEnRender(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  basisPad: string,
  taal: BouwerTaal,
  siteSlug: string,
  opties: CompileerOpties,
  merkVariabelenCss?: string,
): { bodyHtml: string; defsSvgHtml: string; css: string } {
  const cssRegels: string[] = [
    `:root{--sb-bg:${schoonCssToken(thema.achtergrond, '#ffffff')};--sb-surf:${schoonCssToken(thema.oppervlak, '#f8fafc')};--sb-fg:${schoonCssToken(thema.tekst, '#0f172a')};--sb-muted:${schoonCssToken(thema.gedempt, '#475569')};--sb-pri:${schoonCssToken(thema.primair, '#0f766e')};--sb-sec:${schoonCssToken(thema.secundair, '#14b8a6')};--sb-line:${schoonCssToken(thema.rand, '#e2e8f0')};--sb-r:${Math.max(0, Math.min(999, Math.round(Number(thema.straalPx) || 0)))}px}`,
    ...(merkVariabelenCss ? [merkVariabelenCss] : []),
    `*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${schoonCssToken(thema.tekstLettertype, 'system-ui, sans-serif')};line-height:1.5}`,
    `h1,h2,h3,h4,h5,h6{font-family:${schoonCssToken(thema.kopLettertype, 'system-ui, sans-serif')};margin:0}`,
    bouwVeiligeTekstWrapCss('.sb-wrap, .sb-wrap > *, .sb-kaart, .sb-tekst-veilig, .sb-rooster-item'),
    `.sb-wrap{margin:0 auto;width:100%}.sb-knop{display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;cursor:pointer;transition:background .18s ease,color .18s ease,transform .18s ease}.sb-kaart{display:grid;gap:8px}`,
    `.sb-menu-wrap{position:relative;display:flex;align-items:center;gap:12px}.sb-menu{display:flex;flex-wrap:wrap;gap:16px}.sb-menu a{color:inherit;text-decoration:none}.sb-menu a:hover{text-decoration:underline}`,
    `.sb-mob-menu-chk{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px}.sb-mob-menu-knop{display:none;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid var(--sb-line);cursor:pointer;font-weight:700}.sb-mob-menu-dialoog{display:none}`,
    `.sb-form{display:grid;gap:12px}.sb-form label{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form input,.sb-form textarea{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-gal{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px;width:100%}.sb-gal-item{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;background:var(--sb-surf)}.sb-gal-item img[data-sb-galerij-zoom]{cursor:zoom-in}.sb-gal-carrousel{display:grid;gap:12px;width:100%;overflow:hidden}.sb-gal-venster{overflow:hidden;border-radius:var(--sb-r)}.sb-gal-spoor{display:flex;transition:transform .34s cubic-bezier(.22,.61,.36,1)}.sb-gal-dia{flex:0 0 100%;min-width:100%}.sb-gal-bediening{display:flex;align-items:center;justify-content:space-between;gap:10px}.sb-gal-prev,.sb-gal-next{min-width:40px;min-height:40px;border-radius:999px;border:1px solid var(--sb-line);background:var(--sb-surf);color:inherit;font-size:20px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}`,
    `.sb-lottie-svg{display:block;max-width:100%;height:auto}.sb-lottie-balk{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.sb-lottie-toggle{padding:5px 12px;border-radius:999px;border:1px solid var(--sb-line);background:var(--sb-bg);color:inherit;font-size:12px;font-weight:600;cursor:pointer}.sb-vorm-wrap{display:inline-flex;align-items:center;gap:10px}.sb-vorm-svg{display:block;max-width:100%;height:auto}`,
    `.sb-zandbak{width:100%;border:0;display:block;min-height:100px}`,
    `.sb-cms-repeater{width:100%;display:grid;gap:16px}.sb-cms-kaart{display:grid;gap:8px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-cms-badge{display:inline-block;justify-self:start;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sb-pri);color:#fff}.sb-cms-prijs{font-size:16px;color:var(--sb-pri)}.sb-cms-link{justify-self:start;color:var(--sb-pri);font-weight:600;text-decoration:none}.sb-cms-tabel{width:100%;border-collapse:collapse}.sb-cms-tabel th,.sb-cms-tabel td{padding:10px 12px;border-bottom:1px solid var(--sb-line);text-align:left}`,
    `.sb-form-v4{display:grid;gap:14px}.sb-form-stap{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;display:grid;gap:12px}.sb-form-veld{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form-veld input,.sb-form-veld textarea,.sb-form-veld select{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-form-groep{border:1px solid var(--sb-line);border-radius:8px;padding:12px;display:grid;gap:8px}.sb-form-optie,.sb-form-gdpr{display:flex;align-items:center;gap:8px;font-weight:500}.sb-form-submit{padding:12px 20px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start}`,
    `.sb-taal-balk{display:flex;justify-content:flex-end;padding:8px 20px;border-bottom:1px solid var(--sb-line);background:var(--sb-surf)}.sb-lb-triggers{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:14px 20px}`,
    `.sb-aanbod-rooster{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;width:100%}.sb-aanbod-kaart{display:grid;gap:10px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-aanbod-kop{display:flex;align-items:center;justify-content:space-between;gap:8px}.sb-aanbod-badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sb-pri);color:#fff}.sb-aanbod-prijs{font-size:16px;color:var(--sb-pri)}.sb-aanbod-titel{margin:0;font-size:18px}.sb-aanbod-tekst{margin:0;opacity:.85}.sb-aanbod-form{display:grid;gap:8px;position:relative}.sb-aanbod-veld{display:grid;gap:4px;font-size:13px;font-weight:600}.sb-aanbod-veld input{padding:8px 10px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-aanbod-knop{padding:10px 16px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start}`,
    // vNext компоненти: іконки, розділювачі, слайдшоу, вкладки, акордеон, відео/аудіо, Lottie, OSM, пошук, соцмережі, блог, бронювання
    `.sb-icoon{display:inline-flex;align-items:center;justify-content:center;gap:8px}.sb-el-verdeler{width:100%;height:1px;border:0;background:var(--sb-line);margin:8px 0}`,
    `.sb-diashow{position:relative;width:100%;border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;background:var(--sb-surf)}.sb-dia-radio{position:absolute;opacity:0;pointer-events:none}.sb-dia-slid{display:none;gap:10px}.sb-dia-radio:nth-of-type(1):checked~.sb-dia-spoor .sb-dia-slid:nth-child(1),.sb-dia-radio:nth-of-type(2):checked~.sb-dia-spoor .sb-dia-slid:nth-child(2),.sb-dia-radio:nth-of-type(3):checked~.sb-dia-spoor .sb-dia-slid:nth-child(3),.sb-dia-radio:nth-of-type(4):checked~.sb-dia-spoor .sb-dia-slid:nth-child(4),.sb-dia-radio:nth-of-type(5):checked~.sb-dia-spoor .sb-dia-slid:nth-child(5),.sb-dia-radio:nth-of-type(6):checked~.sb-dia-spoor .sb-dia-slid:nth-child(6){display:grid}.sb-dia-nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.sb-dia-stip{padding:6px 12px;border-radius:999px;border:1px solid var(--sb-line);cursor:pointer;font-size:13px;font-weight:600}`,
    `.sb-tabs{position:relative;width:100%;display:grid;gap:12px}.sb-tab-radio{position:absolute;opacity:0;pointer-events:none}.sb-tab-lijst{display:flex;flex-wrap:wrap;gap:8px;border-bottom:1px solid var(--sb-line);padding-bottom:8px}.sb-tab-kop{padding:8px 14px;border-radius:10px;border:1px solid var(--sb-line);cursor:pointer;font-weight:600;background:var(--sb-surf)}.sb-tab-paneel{display:none;padding:16px;border-radius:var(--sb-r);border:1px solid var(--sb-line);background:var(--sb-surf)}.sb-tab-radio:nth-of-type(1):checked~.sb-tab-inhoud .sb-tab-paneel:nth-child(1),.sb-tab-radio:nth-of-type(2):checked~.sb-tab-inhoud .sb-tab-paneel:nth-child(2),.sb-tab-radio:nth-of-type(3):checked~.sb-tab-inhoud .sb-tab-paneel:nth-child(3),.sb-tab-radio:nth-of-type(4):checked~.sb-tab-inhoud .sb-tab-paneel:nth-child(4),.sb-tab-radio:nth-of-type(5):checked~.sb-tab-inhoud .sb-tab-paneel:nth-child(5),.sb-tab-radio:nth-of-type(6):checked~.sb-tab-inhoud .sb-tab-paneel:nth-child(6){display:block}`,
    `.sb-accordeon{width:100%;display:grid;gap:10px}.sb-acc-item{border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf);padding:12px 16px}.sb-acc-kop{cursor:pointer;font-weight:700;list-style:none}.sb-acc-inhoud{margin-top:8px;opacity:.9}`,
    `.sb-video,.sb-audio-speler{width:100%;max-width:100%;border-radius:var(--sb-r)}.sb-bgvid-wrap{position:relative;overflow:hidden}.sb-bgvid{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:0}.sb-bgvid-chk{position:absolute;opacity:0;pointer-events:none}.sb-bgvid-pauze{position:relative;z-index:2;display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(15,23,42,.72);color:#fff;font-size:12px;font-weight:600;cursor:pointer;margin-bottom:10px}.sb-bgvid-chk:checked~.sb-bgvid{display:none}.sb-bgvid-inhoud{position:relative;z-index:1}`,
    `.sb-lottie,.sb-kaart-osm,.sb-boeking{display:grid;gap:10px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}`,
    `.sb-zoekbalk-wrap{width:100%}.sb-zoekbalk{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.sb-zoekbalk input{flex:1 1 200px;min-width:0;padding:10px 14px;border-radius:var(--sb-r);border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-zoekbalk button{padding:10px 18px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;cursor:pointer}`,
    `.sb-sociaal{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.sb-sociaal-link{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;border:1px solid var(--sb-line);text-decoration:none;color:inherit;font-weight:600;background:var(--sb-surf)}`,
    `.sb-blog-lijst{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;width:100%}.sb-blog-kaart{display:grid;gap:8px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-blog-kaart img{width:100%;height:170px;object-fit:cover;border-radius:10px}`,
  ];

  const animItems: Array<{ selector: string; animatie?: Partial<AnimatieInstelling> | null }> = [];
  const gebruikteMaskers = new Map<string, string>();
  let imgIdx = 0;

  const renderEl = (el: SiteElement, isVrijCanvasChild = false, indexInSectie = 0, secStickyKaarten = false): string => {
    const cleanId = el.id.replace(/[^a-zA-Z0-9_-]/g, '') || 'el';
    const kl = `sb-el-${cleanId}`;
    cssRegels.push(...cssRegelsVoorEl(kl, el, { isVrijCanvasChild }));

    const scrollEff = el.scrollEffect ?? el.animatie?.scrollEffect;
    const isStickyKaart = Boolean(
      secStickyKaarten
      || (typeof el.stickyKaarten === 'boolean' ? el.stickyKaarten : el.stickyKaarten?.ingeschakeld)
      || scrollEff?.soort === 'sticky-kaart',
    );
    const hasScroll = Boolean(
      (scrollEff && scrollEff.soort !== 'geen')
      || el.animatie?.trigger === 'scroll'
      || isStickyKaart,
    );
    if ((el.animatie && el.animatie.soort !== 'geen') || hasScroll) {
      const samengesteldeAnim: Partial<AnimatieInstelling> = {
        soort: el.animatie?.soort ?? 'geen',
        duurMs: el.animatie?.duurMs ?? 550,
        vertragingMs: el.animatie?.vertragingMs ?? 0,
        trigger: el.animatie?.trigger ?? el.scrollTrigger?.trigger === 'scroll' ? 'scroll' : el.animatie?.trigger,
        eenmalig: el.animatie?.eenmalig ?? el.scrollTrigger?.eenmalig,
        ...(scrollEff && scrollEff.soort !== 'geen'
          ? { scrollEffect: scrollEff }
          : isStickyKaart
            ? { scrollEffect: { soort: 'sticky-kaart' } }
            : {}),
      };
      animItems.push({ selector: `.${kl}`, animatie: samengesteldeAnim });
    }

    const scrollClsDelen: string[] = [];
    const effectCls = scrollKlasseVoorEffect(scrollEff?.soort);
    if (effectCls) scrollClsDelen.push(effectCls);
    if (isStickyKaart && !effectCls.includes('sb-sticky-kaart')) {
      scrollClsDelen.push('sb-scroll-sticky', 'sb-sticky-kaart');
    }
    if (el.animatie?.trigger === 'scroll' && !scrollClsDelen.some((c) => c.includes('sb-scroll-wacht'))) {
      scrollClsDelen.push('sb-scroll-wacht');
    }
    const elCls = scrollClsDelen.length ? `${kl} ${scrollClsDelen.join(' ')}` : kl;
    const stickyTopPx = typeof el.stickyKaarten === 'object' && el.stickyKaarten?.topOffsetPx !== undefined
      ? Math.max(0, Math.round(el.stickyKaarten.topOffsetPx))
      : 18 + indexInSectie * 14;
    const stickyStyleAttr = isStickyKaart ? `--sb-sticky-top:${stickyTopPx}px;--sb-sticky-z:${4 + indexInSectie};` : '';
    const elAttr = hasScroll
      ? ` data-sb-scroll="${escHtml(scrollEff?.soort || (isStickyKaart ? 'sticky-kaart' : 'reveal-zichtbaar'))}"`
      : '';

    switch (el.soort) {
      case 'kop': {
        const tag = el.semantischeTag && TOEGESTANE_SEMANTISCHE_TAGS.has(el.semantischeTag)
          ? el.semantischeTag
          : `h${Math.min(6, Math.max(1, el.niveau ?? 2))}`;
        const inhoud = el.rijkTekstHtml && el.rijkTekstHtml.trim()
          ? sanitiseerRijkTekstHtml(el.rijkTekstHtml)
          : escHtml(el.tekst || '');
        return `<${tag} class="sb-tekst-veilig ${elCls}"${elAttr}${stickyStyleAttr ? ` style="${stickyStyleAttr}"` : ''}>${inhoud}</${tag}>`;
      }
      case 'tekst': {
        const tag = el.semantischeTag && TOEGESTANE_SEMANTISCHE_TAGS.has(el.semantischeTag)
          ? el.semantischeTag
          : 'p';
        const inhoud = el.rijkTekstHtml && el.rijkTekstHtml.trim()
          ? sanitiseerRijkTekstHtml(el.rijkTekstHtml)
          : escHtml(el.tekst || '');
        return `<${tag} class="sb-tekst-veilig ${elCls}"${elAttr}${stickyStyleAttr ? ` style="${stickyStyleAttr}"` : ''}>${inhoud}</${tag}>`;
      }
      case 'knop': {
        const isDisabled = Boolean(el.disabled || el.stijl.disabled);
        const indeling = el.stijl.knopStaten?.standaard?.indeling;
        const icoonBron = el.knopIcoon || (indeling === 'icoon' || indeling === 'tekst_en_icoon' ? (el.naam || 'ArrowRight') : undefined);
        const heeftIcoon = Boolean(icoonBron && icoonBron !== 'geen' && icoonBron !== 'none');
        const icoonSvg = heeftIcoon ? renderIcoonSvg(icoonBron, 16) : '';
        const label = escHtml(el.tekst || (taal === 'uk' ? 'Дія' : 'Actie'));
        const inhoud = icoonSvg
          ? (indeling === 'icoon' ? icoonSvg : `<span>${label}</span>${icoonSvg}`)
          : label;
        const ariaLabel = indeling === 'icoon' ? ` aria-label="${label}"` : '';
        if (isDisabled) {
          return `<button type="button" class="sb-knop ${elCls}"${elAttr}${ariaLabel} disabled aria-disabled="true">${inhoud}</button>`;
        }
        const href = el.actie?.soort === 'pagina' && el.actie.doel
          ? `${basisPad}${el.actie.doel === '/' ? '' : el.actie.doel}`
          : veiligeHref(el.actie?.doel || '#');
        const ext = el.actie?.nieuwTabblad ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="sb-knop ${elCls}"${elAttr}${ariaLabel} href="${escHtml(href)}"${ext}>${inhoud}</a>`;
      }
      case 'afbeelding': {
        const src = veiligeAfbeeldingSrc(el.src);
        const masker = vindSvgMaskerVorm(el.stijl.maskerId);
        let clipStijl = '';
        if (masker) {
          const clipId = `sb-clip-${masker.id}`;
          if (!gebruikteMaskers.has(clipId)) {
            gebruikteMaskers.set(clipId, masker.clipPathInnerHtml);
          }
          clipStijl = `;clip-path:url(#${clipId})`;
        }
        const fp = normaliseerFocalPoint(el.focalPoint ?? el.stijl.maskerFocus);
        const fotoTf = bouwTransformStijlVoorFoto(el.fotoBewerkingen, fp);
        const fit = el.stijl.afbeeldingModus ?? 'cover';
        const verhoudingMap: Record<string, string> = {
          '16:9': '16/9',
          '4:3': '4/3',
          '1:1': '1/1',
          '3:4': '3/4',
          '9:16': '9/16',
        };
        const cropAspect = el.fotoBewerkingen?.verhouding && verhoudingMap[el.fotoBewerkingen.verhouding]
          ? `;aspect-ratio:${verhoudingMap[el.fotoBewerkingen.verhouding]}`
          : '';
        const extraTransform = fotoTf.transform !== 'none' ? `;transform:${fotoTf.transform}` : '';
        const extraFilter = fotoTf.filter !== 'none' ? `;filter:${fotoTf.filter}` : '';
        if (!src) {
          return `<div class="${elCls}"${elAttr} role="img" aria-label="${escHtml(el.alt || 'Afbeelding')}" style="display:flex;align-items:center;justify-content:center;opacity:.65${clipStijl}">${escHtml(el.alt || (taal === 'uk' ? 'Зображення' : 'Afbeelding'))}</div>`;
        }
        const isLcp = el.lcpPrioriteit === true || (el.lcpPrioriteit !== false && imgIdx === 0);
        const attr = isLcp ? 'fetchpriority="high" decoding="sync" loading="eager"' : 'loading="lazy" decoding="async"';
        imgIdx += 1;
        return `<img class="${elCls}"${elAttr} src="${escHtml(src)}" alt="${escHtml(el.alt || '')}" ${attr} style="max-width:100%;object-fit:${fit};object-position:${fotoTf.objectPosition}${cropAspect}${extraTransform}${extraFilter}${clipStijl}" />`;
      }
      case 'vorm': {
        if (el.vorm === 'lijn') {
          return `<span class="${elCls}"${elAttr} style="display:block;width:100%;height:2px;padding:0"></span>`;
        }
        const sleutel = String(el.tekst || el.naam || '').trim().toLowerCase();
        const vormDef = VORM_VECTOR_BIBLIOTHEEK.find((v) => v.id === sleutel) || VORM_VECTOR_BIBLIOTHEEK[0];
        const padenHtml = vormDef
          ? vormDef.paden.map((p) => {
              const fill = p.fillMode === 'currentColor' ? 'currentColor' : 'none';
              const stroke = p.strokeMode === 'currentColor' ? 'currentColor' : 'none';
              const sw = p.strokeWidth ? ` stroke-width="${p.strokeWidth}"` : '';
              const op = p.opacity !== undefined && p.opacity < 1 ? ` opacity="${p.opacity}"` : '';
              return `<path d="${escHtml(p.d)}" fill="${fill}" stroke="${stroke}"${sw} stroke-linecap="round" stroke-linejoin="round"${op} />`;
            }).join('')
          : '';
        const extraTekst = el.tekst && !VORM_VECTOR_BIBLIOTHEEK.some((v) => v.id === sleutel)
          ? `<span>${escHtml(el.tekst)}</span>`
          : '';
        const vormStyle = el.vorm === 'cirkel' ? 'border-radius:50%;aspect-ratio:1/1;justify-content:center' : '';
        return `<span class="sb-vorm-wrap ${elCls}"${elAttr}${vormStyle ? ` style="${vormStyle}"` : ''}>${vormDef ? `<svg class="sb-vorm-svg" viewBox="${escHtml(vormDef.viewBox)}" width="64" height="40" aria-hidden="true">${padenHtml}</svg>` : ''}${extraTekst}</span>`;
      }
      case 'icoon': {
        const svg = renderIcoonSvg(el.tekst || el.naam);
        return `<span class="sb-icoon ${elCls}"${elAttr} aria-label="${escHtml(el.alt || el.naam || el.tekst || 'Icoon')}">${svg}${el.subtekst ? `<span>${escHtml(el.subtekst)}</span>` : ''}</span>`;
      }
      case 'verdeler':
        return `<hr class="sb-el-verdeler ${elCls}"${elAttr} />`;
      case 'kaart': {
        if (el.aanbodSlug) {
          const aanbodItem = opties.aanbodItems?.find((it) => it.slug === el.aanbodSlug && it.actief !== false);
          if (aanbodItem) {
            return `<div class="${elCls}"${elAttr} data-sb-zoek-item="1"${stickyStyleAttr ? ` style="${stickyStyleAttr}"` : ''}>${renderAanbodKaartHtml(aanbodItem, {
              taal,
              siteSlug,
              actieUrl: opties.actieUrlAanbod ?? '/api/vitrine/aanbod/bestellen',
              bronPad: pagina.pad,
            })}</div>`;
          }
        }
        const kaartSub = el.rijkTekstHtml && el.rijkTekstHtml.trim()
          ? sanitiseerRijkTekstHtml(el.rijkTekstHtml)
          : (el.subtekst ? escHtml(el.subtekst) : '');
        return `<article class="sb-kaart ${elCls}"${elAttr} data-sb-zoek-item="1"${stickyStyleAttr ? ` style="${stickyStyleAttr}"` : ''}><h3>${escHtml(el.tekst || '')}</h3>${kaartSub ? `<div style="margin:0;opacity:.85">${kaartSub}</div>` : ''}</article>`;
      }
      case 'menu': {
        const linksHtml = (el.items || []).map((it) => {
          const ruw = it.tekst || '#';
          const doel = ruw.startsWith('/') && !ruw.startsWith('//') ? `${basisPad}${ruw === '/' ? '' : ruw}` : veiligeHref(ruw);
          return `<a href="${escHtml(doel)}">${escHtml(it.titel)}</a>`;
        }).join('');
        const chkId = veiligDomId(cleanId, 'sb-mob-nav');
        const openLbl = taal === 'uk' ? 'Відкрити меню' : 'Menu openen';
        const sluitLbl = taal === 'uk' ? 'Закрити меню' : 'Menu sluiten';
        return `<div class="sb-menu-wrap ${elCls}"${elAttr}>` +
          `<input class="sb-mob-menu-chk" type="checkbox" id="${chkId}" />` +
          `<label class="sb-mob-menu-knop" for="${chkId}" aria-label="${escHtml(openLbl)}">☰</label>` +
          `<nav class="sb-menu" aria-label="${escHtml(el.tekst || 'Navigatie')}">${linksHtml}</nav>` +
          `<div class="sb-mob-menu-dialoog" role="dialog" aria-modal="true" aria-label="${escHtml(el.tekst || 'Navigatie')}">` +
            `<label class="sb-mob-menu-sluit" for="${chkId}" aria-label="${escHtml(sluitLbl)}">×</label>` +
            `<nav class="sb-mob-menu-links">${linksHtml}</nav>` +
          `</div>` +
        `</div>`;
      }
      case 'galerij': {
        const galItems = el.items || [];
        const naamL = (el.naam || '').toLowerCase();
        const galModus = naamL.includes('карусел') || naamL.includes('carrousel') || el.stijl.indeling === 'rij'
          ? 'carrousel'
          : naamL.includes('мозаїк') || naamL.includes('mozaiek') || el.stijl.indeling === 'kolom'
            ? 'mozaiek'
            : 'rooster';
        const renderGalKaart = (it: NonNullable<SiteElement['items']>[number], extraCls = '') => {
          const s = veiligeAfbeeldingSrc(it.src);
          return `<article class="sb-gal-item${extraCls}" data-sb-zoek-item="1">${s ? `<img src="${escHtml(s)}" alt="${escHtml(it.titel)}" data-sb-galerij-zoom="1" loading="lazy" style="width:100%;height:${galModus === 'mozaiek' ? 'auto' : '160px'};object-fit:cover;border-radius:8px;margin-bottom:8px" />` : ''}<strong>${escHtml(it.titel)}</strong>${it.tekst ? `<p style="margin:6px 0 0;opacity:.8">${escHtml(it.tekst)}</p>` : ''}</article>`;
        };
        if (galModus === 'carrousel' && galItems.length > 0) {
          const prevLbl = taal === 'uk' ? 'Попередній слайд' : 'Vorige dia';
          const nextLbl = taal === 'uk' ? 'Наступний слайд' : 'Volgende dia';
          return `<div class="sb-gal sb-gal-carrousel ${elCls}"${elAttr} data-sb-slide-idx="0" role="region" aria-roledescription="carousel" aria-label="${escHtml(el.naam || 'Galerij')}">` +
            `<div class="sb-gal-venster"><div class="sb-gal-spoor">${galItems.map((it, idx) => renderGalKaart(it, ` sb-gal-dia${idx === 0 ? ' is-actief' : ''}`)).join('')}</div></div>` +
            `<div class="sb-gal-bediening"><button type="button" class="sb-gal-prev" aria-label="${escHtml(prevLbl)}">&#8249;</button><span>${galItems.length} ${escHtml(taal === 'uk' ? 'слайдів' : 'dia’s')}</span><button type="button" class="sb-gal-next" aria-label="${escHtml(nextLbl)}">&#8250;</button></div>` +
          `</div>`;
        }
        if (galModus === 'mozaiek') {
          const cols = Math.max(1, Math.min(4, el.stijl.kolommen ?? 2));
          return `<div class="sb-gal sb-gal-mozaiek ${elCls}"${elAttr} style="display:block;column-count:${cols};column-gap:16px">${galItems.map((it) => renderGalKaart(it)).join('')}</div>`;
        }
        return `<div class="sb-gal sb-gal-raster ${elCls}"${elAttr}>${galItems.map((it) => renderGalKaart(it)).join('')}</div>`;
      }
      case 'diashow': {
        const slides = (el.items && el.items.length ? el.items : [{ id: 's1', titel: el.tekst || (taal === 'uk' ? 'Слайд 1' : 'Dia 1'), tekst: el.subtekst || '' }]).slice(0, 6);
        const group = `sb-dia-${cleanId}`;
        const radios = slides.map((_s, idx) => `<input class="sb-dia-radio" type="radio" name="${group}" id="${group}-${idx}" ${idx === 0 ? 'checked' : ''} />`).join('');
        const body = slides.map((s) => {
          const im = veiligeAfbeeldingSrc(s.src);
          return `<div class="sb-dia-slid">${im ? `<img src="${escHtml(im)}" alt="${escHtml(s.titel)}" loading="lazy" style="width:100%;max-height:320px;object-fit:cover;border-radius:10px" />` : ''}<strong>${escHtml(s.titel)}</strong>${s.tekst ? `<p style="margin:0;opacity:.85">${escHtml(s.tekst)}</p>` : ''}</div>`;
        }).join('');
        const dots = slides.map((_, idx) => `<label class="sb-dia-stip" for="${group}-${idx}">${idx + 1}</label>`).join('');
        return `<div class="sb-diashow ${kl}" role="region" aria-roledescription="carousel" aria-label="${escHtml(el.naam || el.tekst || 'Slideshow')}">${radios}<div class="sb-dia-spoor">${body}</div><div class="sb-dia-nav">${dots}</div></div>`;
      }
      case 'tabs': {
        const tabs = (el.items && el.items.length ? el.items : [{ id: 't1', titel: el.tekst || (taal === 'uk' ? 'Вкладка 1' : 'Tabblad 1'), tekst: el.subtekst || '' }]).slice(0, 6);
        const group = `sb-tab-${cleanId}`;
        const radios = tabs.map((_, idx) => `<input class="sb-tab-radio" type="radio" name="${group}" id="${group}-${idx}" ${idx === 0 ? 'checked' : ''} />`).join('');
        const headers = tabs.map((t, idx) => `<label class="sb-tab-kop" role="tab" for="${group}-${idx}">${escHtml(t.titel)}</label>`).join('');
        const panels = tabs.map((t) => `<div class="sb-tab-paneel" role="tabpanel"><p style="margin:0">${escHtml(t.tekst || t.titel)}</p></div>`).join('');
        return `<div class="sb-tabs ${kl}">${radios}<div class="sb-tab-lijst" role="tablist">${headers}</div><div class="sb-tab-inhoud">${panels}</div></div>`;
      }
      case 'accordeon': {
        const items = el.items && el.items.length ? el.items : [{ id: 'a1', titel: el.tekst || (taal === 'uk' ? 'Запитання' : 'Vraag'), tekst: el.subtekst || '' }];
        return `<div class="sb-accordeon ${kl}">${items.map((it, idx) => `<details class="sb-acc-item"${idx === 0 ? ' open' : ''}><summary class="sb-acc-kop">${escHtml(it.titel)}</summary><div class="sb-acc-inhoud">${escHtml(it.tekst || '')}</div></details>`).join('')}</div>`;
      }
      case 'video': {
        const vSrc = veiligeMediaUrl(el.src);
        const poster = veiligeAfbeeldingSrc(el.subtekst);
        if (!vSrc) {
          return `<div class="sb-kaart ${kl}"><strong>${escHtml(el.naam || el.tekst || (taal === 'uk' ? 'Відео' : 'Video'))}</strong><small>${escHtml(taal === 'uk' ? 'Вкажіть безпечне відео https://…' : 'Voeg een veilige https://-video toe')}</small></div>`;
        }
        return `<video class="sb-video ${kl}" controls playsinline preload="metadata"${poster ? ` poster="${escHtml(poster)}"` : ''} src="${escHtml(vSrc)}"></video>`;
      }
      case 'audio': {
        const aSrc = veiligeMediaUrl(el.src);
        return `<figure class="sb-audio ${kl}" style="margin:0"><figcaption style="margin-bottom:6px;font-weight:600">${escHtml(el.tekst || el.naam || (taal === 'uk' ? 'Аудіо' : 'Audio'))}</figcaption>${aSrc ? `<audio class="sb-audio-speler" controls preload="metadata" src="${escHtml(aSrc)}"></audio>` : `<small>${escHtml(taal === 'uk' ? 'Аудіофайл ще не вказано' : 'Nog geen audiobestand')}</small>`}</figure>`;
      }
      case 'lottie': {
        const lSrc = veiligeMediaUrl(el.src);
        const ruwLottie = el.lottieJson || (el.src && el.src.trim().startsWith('{') ? el.src : '');
        const frame = parseerLottieNaarSvgFrame(ruwLottie, undefined, { primair: thema.primair, secundair: thema.secundair });
        const payload = ruwLottie && !frame.gebruiktStandaard ? ruwLottie.slice(0, 32_768) : STANDAARD_LOTTIE_JSON;
        const toggleLabel = taal === 'uk' ? 'Пауза / Пуск' : 'Pauze / Start';
        return `<div class="sb-lottie ${elCls}"${elAttr} role="img" aria-label="${escHtml(el.alt || el.tekst || 'Lottie')}" data-sb-lottie="${escHtml(payload)}" data-lottie-src="${escHtml(lSrc)}">${frame.svgHtml}<div class="sb-lottie-balk"><button type="button" class="sb-lottie-toggle" data-sb-lottie-toggle aria-pressed="true">${escHtml(toggleLabel)}</button>${el.tekst ? `<strong>${escHtml(el.tekst)}</strong>` : ''}${el.subtekst ? `<small>${escHtml(el.subtekst)}</small>` : ''}</div></div>`;
      }
      case 'kaart-osm': {
        const coords = escHtml(el.tekst || '50.8503, 4.3517');
        const osmHref = veiligeHref(el.actie?.doel || 'https://www.openstreetmap.org/');
        return `<div class="sb-kaart-osm ${elCls}"${elAttr}>${renderIcoonSvg('locatie')}<strong>${escHtml(el.naam || (taal === 'uk' ? 'Карта (OpenStreetMap)' : 'Kaart (OpenStreetMap)'))}</strong><small>${coords}</small><a class="sb-knop" href="${escHtml(osmHref)}" target="_blank" rel="noopener noreferrer">${escHtml(taal === 'uk' ? 'Відкрити карту' : 'Kaart openen')}</a></div>`;
      }
      case 'zoekbalk': {
        const ph = el.tekst || (taal === 'uk' ? 'Пошук по сайту…' : 'Zoeken op de site…');
        const btn = el.subtekst || (taal === 'uk' ? 'Знайти' : 'Zoeken');
        const zoekActie = `${basisPad}/api/vitrine/zoek`;
        return `<search class="sb-zoekbalk-wrap ${elCls}"${elAttr}><form class="sb-zoekbalk" data-sb-zoek-form="1" method="get" action="${escHtml(zoekActie)}" role="search"><input class="sb-zoek-invoer" data-sb-zoek-invoer="1" type="search" name="q" placeholder="${escHtml(ph)}" aria-label="${escHtml(ph)}" /><input type="hidden" name="siteSlug" value="${escHtml(siteSlug)}" /><button type="submit">${escHtml(btn)}</button></form></search>`;
      }
      case 'sociaal': {
        const links = (el.items && el.items.length ? el.items : [{ id: 'soc1', titel: 'Website', tekst: '/' }])
          .map((it) => `<a class="sb-sociaal-link" href="${escHtml(veiligeHref(it.tekst || '#'))}" rel="noopener noreferrer">${escHtml(it.titel)}</a>`)
          .join('');
        return `<nav class="sb-sociaal ${kl}" aria-label="${escHtml(el.tekst || (taal === 'uk' ? 'Соціальні мережі' : 'Sociale kanalen'))}">${links}</nav>`;
      }
      case 'blog-lijst': {
        const posts = (opties.blogBerichten || []).filter((b) => b.status !== 'concept').slice(0, 6);
        if (!posts.length) {
          return `<div class="sb-blog-lijst ${kl}"><article class="sb-blog-kaart"><strong>${escHtml(el.tekst || (taal === 'uk' ? 'Публікації блогу' : 'Blogartikelen'))}</strong><small>${escHtml(taal === 'uk' ? 'Опублікуйте першу статтю у вкладці Блог.' : 'Publiceer het eerste artikel in Blog.')}</small></article></div>`;
        }
        return `<div class="sb-blog-lijst ${kl}">${posts.map((post) => {
          const img = veiligeAfbeeldingSrc(post.omslagMediaUrl);
          const href = `${basisPad}/bericht/${encodeURIComponent(post.slug)}`;
          const catLbl = vertaalBlogCategorie(post.categorie, taal);
          return `<article class="sb-blog-kaart">${img ? `<img src="${escHtml(img)}" alt="${escHtml(post.titel)}" loading="lazy" />` : ''}${catLbl ? `<span class="sb-cms-badge">${escHtml(catLbl)}</span>` : ''}<h4><a href="${escHtml(href)}" style="color:inherit;text-decoration:none">${escHtml(post.titel)}</a></h4>${post.samenvatting ? `<p style="margin:0;opacity:.85">${escHtml(post.samenvatting)}</p>` : ''}<a class="sb-cms-link" href="${escHtml(href)}">${escHtml(taal === 'uk' ? 'Читати статтю' : 'Artikel lezen')}</a></article>`;
        }).join('')}</div>`;
      }
      case 'aanbod': {
        const matching = el.aanbodSlug
          ? opties.aanbodItems?.filter((it) => it.slug === el.aanbodSlug && it.actief !== false)
          : opties.aanbodItems?.filter((it) => it.actief !== false);
        if (matching?.length) {
          return `<div class="${kl}">${renderAanbodLijstHtml(matching, {
            taal,
            siteSlug,
            actieUrl: opties.actieUrlAanbod ?? '/api/vitrine/aanbod/bestellen',
            bronPad: pagina.pad,
          })}</div>`;
        }
        return `<div class="sb-kaart ${kl}"><strong>${escHtml(el.tekst || (taal === 'uk' ? 'Пропозиції та послуги' : 'Aanbod & diensten'))}</strong></div>`;
      }
      case 'boeking': {
        const slug = String(el.aanbodSlug || el.actie?.doel || 'afspraak').replace(/[^a-zA-Z0-9_-]/g, '');
        const href = el.aanbodSlug
          ? (bouwAfspraakHrefVoorAanbod({ bestelDoel: 'afspraak', afspraakSlug: slug, slug }) || `${basisPad}/afspraak/${slug}`)
          : `${basisPad}/afspraak/${slug}`;
        return `<div class="sb-boeking ${kl}"><strong>${escHtml(el.tekst || (taal === 'uk' ? 'Онлайн-запис' : 'Afspraak boeken'))}</strong>${el.subtekst ? `<p style="margin:0;opacity:.85">${escHtml(el.subtekst)}</p>` : ''}<a class="sb-knop" href="${escHtml(veiligeHref(href))}" style="padding:10px 18px;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start">${escHtml(taal === 'uk' ? 'Обрати час' : 'Tijd kiezen')}</a></div>`;
      }
      case 'repeater': {
        const binding = el.cmsBinding;
        const col = binding ? opties.cmsCollecties?.find((c) => c.sleutel === binding.collectieSleutel) : undefined;
        if (binding && col) {
          const colItems = (opties.cmsItems || []).filter((it) => it.collectieId === col.id);
          return `<div class="${kl}">${renderCmsRepeaterHtml(binding, col, colItems, { taal, thema })}</div>`;
        }
        const leeg = binding?.leegTekst || (taal === 'uk' ? 'Колекцію CMS ще не підключено.' : 'CMS-collectie nog niet gekoppeld.');
        return `<section class="sb-cms-repeater ${kl}" data-collectie="${escHtml(binding?.collectieSleutel || '')}">${binding?.titel ? `<h3 class="sb-cms-kop">${escHtml(binding.titel)}</h3>` : ''}<p class="sb-cms-leeg">${escHtml(leeg)}</p></section>`;
      }
      case 'formulier': {
        const formV4 = el.formulierId
          ? opties.formulieren?.find((f) => f.id === el.formulierId || f.sleutel === el.formulierId)
          : undefined;
        if (formV4) {
          return `<div class="${kl}">${renderFormulierV4Html(formV4, {
            taal,
            actieUrl: opties.actieUrlFormulieren ?? '/api/vitrine/inzending',
            siteSlug,
          })}</div>`;
        }
        const actieAttr = opties.actieUrlFormulieren
          ? `method="post" action="${escHtml(veiligeHref(opties.actieUrlFormulieren))}"`
          : 'onsubmit="return false"';
        return `<form class="sb-form ${kl}" ${actieAttr}><strong style="font-size:18px">${escHtml(el.tekst || '')}</strong>${(el.velden || []).map((v) => `<label>${escHtml(v.label)}${v.type === 'textarea' ? `<textarea name="${escHtml(v.id)}" rows="3"></textarea>` : `<input name="${escHtml(v.id)}" type="${escHtml(v.type)}" ${v.verplicht ? 'required' : ''} />`}</label>`).join('')}<button type="submit" class="sb-knop" style="padding:12px 18px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600">${escHtml(el.subtekst || (taal === 'uk' ? 'Надіслати' : 'Verzenden'))}</button></form>`;
      }
      case 'container': {
        const ind = el.stijl.indeling ?? 'rij';
        const cntStijl = ind === 'raster'
          ? `display:grid;grid-template-columns:repeat(${Math.max(1, el.stijl.kolommen ?? 2)},minmax(0,1fr));gap:${el.stijl.gapPx ?? 14}px`
          : ind === 'kolom'
            ? `display:flex;flex-direction:column;gap:${el.stijl.gapPx ?? 14}px`
            : `display:flex;flex-wrap:wrap;gap:${el.stijl.gapPx ?? 14}px`;
        return `<div class="${elCls}"${elAttr} style="${cntStijl}">${(el.kinderen || []).map((k, kIdx) => renderEl(k, ind === 'vrij', kIdx, false)).join('')}</div>`;
      }
      case 'widget-zandbak': {
        const srcdoc = escHtml(bouwZandbakHtml({ id: el.id, html: el.zandbak?.html || '', css: el.zandbak?.css || '', js: el.zandbak?.js || '' }));
        const h = Math.min(1200, Math.max(80, el.zandbak?.hoogtePx ?? 180));
        return `<iframe class="sb-zandbak ${kl}" sandbox="allow-scripts" title="${escHtml(el.naam || 'Widget')}" style="height:${h}px" srcdoc="${srcdoc}"></iframe>`;
      }
    }
  };

  const renderSectie = (s: SiteSectie): string => {
    const cleanSecId = s.id.replace(/[^a-zA-Z0-9_-]/g, '') || 'sec';
    const kl = `sb-sec-${cleanSecId}`;
    const secStickyKaarten = Boolean(typeof s.stickyKaarten === 'boolean' ? s.stickyKaarten : s.stickyKaarten?.ingeschakeld)
      || s.categorie === 'sticky-kaarten';
    const secScrollEff = s.animatie?.scrollEffect;
    const secHasScroll = Boolean((secScrollEff && secScrollEff.soort !== 'geen') || s.animatie?.trigger === 'scroll' || secStickyKaarten);
    if ((s.animatie && s.animatie.soort !== 'geen') || secHasScroll) {
      animItems.push({
        selector: `.${kl}`,
        animatie: {
          soort: s.animatie?.soort ?? 'geen',
          duurMs: s.animatie?.duurMs ?? 550,
          vertragingMs: s.animatie?.vertragingMs ?? 0,
          trigger: s.animatie?.trigger,
          eenmalig: s.animatie?.eenmalig,
          ...(secScrollEff && secScrollEff.soort !== 'geen'
            ? { scrollEffect: secScrollEff }
            : secStickyKaarten
              ? { scrollEffect: { soort: 'sticky-kaart' } }
              : {}),
        },
      });
    }
    const isVrij = s.indeling === 'vrij' || s.roosterContainer?.vrijeModus === true || s.roosterContainer?.roosterMode === 'vrij';
    const innerDisplay = isVrij
      ? `position:relative;min-height:${s.minHoogtePx}px`
      : s.indeling === 'raster'
        ? `display:grid;grid-template-columns:repeat(${Math.max(1, s.kolommen ?? 3)},minmax(0,1fr));gap:${s.gapPx}px`
        : s.indeling === 'rij'
          ? `display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:${s.gapPx}px`
          : `display:flex;flex-direction:column;align-items:flex-start;gap:${s.gapPx}px`;
    const dynCls = !isVrij && s.indeling === 'raster'
      ? 'sb-raster-dyn'
      : !isVrij && s.indeling === 'rij'
        ? 'sb-rij-dyn'
        : '';
    const borderBottom = s.verdelerOnder === true ? `border-bottom:1px solid ${schoonCssToken(thema.rand, '#e2e8f0')};` : '';
    const secBg = schoonCssToken(s.verloop || s.achtergrond, 'transparent');
    const secFg = schoonCssToken(s.tekstKleur || thema.tekst, '#0f172a');
    cssRegels.push(`.${kl}{background:${secBg};color:${secFg};padding:${s.paddingY}px ${s.paddingX}px;${borderBottom}min-height:${s.minHoogtePx}px}`);
    cssRegels.push(`.${kl}-inner{max-width:${s.maxBreedtePx}px;${innerDisplay}}`);

    const roosterCss = bouwRoosterCssVoorSectie(s, `.${kl}-inner`);
    for (const r of roosterCss.split('\n')) {
      if (r.trim()) cssRegels.push(r);
    }

    const tag = s.semantiek === 'header' || s.semantiek === 'footer' || s.semantiek === 'nav' || s.semantiek === 'aside' ? s.semantiek : 'section';
    const bovenSvg = s.verdelerBoven && s.verdelerBoven.soort !== 'geen' ? bouwSectieVerdelerSvg(s.verdelerBoven) : '';
    const onderSvg = typeof s.verdelerOnder === 'object' && s.verdelerOnder !== null && s.verdelerOnder.soort !== 'geen'
      ? bouwSectieVerdelerSvg(s.verdelerOnder)
      : '';

    const ruwBgVid = typeof s.achtergrondVideo === 'string' ? s.achtergrondVideo : s.achtergrondVideo?.src;
    const bgVidSrc = veiligeMediaUrl(ruwBgVid);
    let bgVidHtml = '';
    let secExtraClass = '';
    if (bgVidSrc) {
      secExtraClass = ' sb-bgvid-wrap';
      const vidChkId = `sb-bgvid-${cleanSecId}`;
      const poster = typeof s.achtergrondVideo === 'object' && s.achtergrondVideo?.poster
        ? veiligeAfbeeldingSrc(s.achtergrondVideo.poster)
        : '';
      const pauzeTxt = taal === 'uk' ? 'Пауза / Відео' : 'Pauze / Video';
      bgVidHtml = `<input class="sb-bgvid-chk" type="checkbox" id="${vidChkId}" />` +
        `<label class="sb-bgvid-pauze" for="${vidChkId}">${escHtml(pauzeTxt)}</label>` +
        `<video class="sb-bgvid" autoplay muted loop playsinline${poster ? ` poster="${escHtml(poster)}"` : ''} src="${escHtml(bgVidSrc)}"></video>`;
    }

    const secScrollCls = scrollKlasseVoorEffect(secScrollEff?.soort);
    if (secScrollCls) secExtraClass += ` ${secScrollCls}`;
    const wrapStickyCls = secStickyKaarten ? ' sb-sticky-kaarten' : '';
    const innerContent = s.kinderen.map((el, idx) => renderEl(el, isVrij, idx, secStickyKaarten)).join('');
    return `${bovenSvg}<${tag} class="${kl}${secExtraClass}">${bgVidHtml}<div class="sb-wrap ${kl}-inner ${dynCls}${wrapStickyCls} sb-bgvid-inhoud">${innerContent}</div></${tag}>${onderSvg}`;
  };

  let bodyHtml = pagina.secties.map(renderSectie).join('\n');

  if (pagina.lightboxen?.length) {
    const lb = bouwLightboxHtmlEnCss(pagina.lightboxen, taal);
    for (const r of lb.css.split('\n')) {
      if (r.trim()) cssRegels.push(r);
    }
    if (lb.triggerKnoppenHtml) {
      bodyHtml += `\n<div class="sb-lb-triggers">${lb.triggerKnoppenHtml}</div>`;
    }
    if (lb.html) {
      bodyHtml += `\n${lb.html}`;
    }
  }

  if (animItems.length > 0) {
    const animCss = bouwAnimatiesCss(animItems);
    for (const r of animCss.split('\n')) {
      if (r.trim()) cssRegels.push(r);
    }
  }

  // 3 брейкпоінти (1280 / 768 / 390) + низька специфічність фолбек-сітки (:where) + мобільне role="dialog" меню
  cssRegels.push(`@media(max-width:1280px){.sb-wrap{max-width:100%}}`);
  cssRegels.push(
    `@media(max-width:768px){:where(.sb-wrap.sb-raster-dyn){grid-template-columns:repeat(2,minmax(0,1fr))}` +
    `.sb-menu{display:none}.sb-mob-menu-knop{display:inline-flex}` +
    `.sb-mob-menu-chk:checked~.sb-mob-menu-dialoog{display:grid;position:fixed;inset:0;z-index:90;background:var(--sb-bg);color:var(--sb-fg);padding:24px;align-content:start;gap:18px}` +
    `.sb-mob-menu-sluit{justify-self:end;min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--sb-line);border-radius:999px;font-size:22px;cursor:pointer}` +
    `.sb-mob-menu-links{display:grid;gap:12px;font-size:18px;font-weight:600}.sb-mob-menu-links a{color:inherit;text-decoration:none;padding:10px 0;border-bottom:1px solid var(--sb-line)}}`,
  );
  cssRegels.push(`@media(max-width:390px){:where(.sb-wrap.sb-raster-dyn){grid-template-columns:1fr}:where(.sb-wrap.sb-rij-dyn){flex-direction:column;align-items:flex-start}}`);
  cssRegels.push(`@media(prefers-reduced-motion:reduce){.sb-bgvid{display:none}}`);

  const defsSvgHtml = gebruikteMaskers.size > 0
    ? `<div class="sb-svg-defs" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden"><svg width="0" height="0">${[...gebruikteMaskers.entries()].map(([id, inner]) => `<defs><clipPath id="${id}" clipPathUnits="objectBoundingBox">${inner}</clipPath></defs>`).join('')}</svg></div>\n`
    : '';

  return { bodyHtml, defsSvgHtml, css: cssRegels.join('\n') };
}

export interface StatischeUitvoer {
  bestanden: Record<string, string>;
}

/** Компілює повний SiteDocument (разом із 26 елементами, CMS, формами, SEO/GEO, Lightbox, анімаціями та мовами) у статичні файли. */
export function compileerSiteNaarStatisch(
  doc: SiteDocument,
  opties: CompileerOpties = {},
): StatischeUitvoer {
  const basisPad = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const basisUrl = opties.basisUrl ? opties.basisUrl.replace(/\/+$/, '') : '';
  const bestanden: Record<string, string> = {};
  const cssDelen = new Set<string>();
  const merkVarCss = doc.site.merkSysteem ? bouwMerkCssVariabelen(doc.site.merkSysteem) : undefined;
  const schoneCode = sanitiseerAangepasteCode(opties.aangepasteCode);

  const hoofdTaal: BezoekerTaal = doc.talen?.hoofdTaal ?? doc.site.taal;
  const geconfigureerdeTalen = doc.talen?.talen?.length
    ? doc.talen.talen.filter((t) => t === hoofdTaal || doc.talen!.varianten[t]?.actief !== false)
    : [hoofdTaal];
  const actieveTalen: BezoekerTaal[] = [...new Set(geconfigureerdeTalen)];
  const meertalig = actieveTalen.length > 1;

  for (const actTaal of actieveTalen) {
    const isHoofd = actTaal === hoofdTaal;
    const taalVariant = doc.talen?.varianten[actTaal];
    const taalDoc = isHoofd || !taalVariant
      ? doc
      : pasTaalVariantToeOpDocument(doc, taalVariant);
    const taalPrefix = isHoofd ? '' : `/${actTaal}`;
    const renderTaal: BouwerTaal = actTaal === 'nl' ? 'nl' : 'uk';

    for (const pag of taalDoc.paginas) {
      const { bodyHtml, defsSvgHtml, css } = verzamelCssEnRender(
        pag,
        taalDoc.site.thema,
        `${basisPad}${taalPrefix}`,
        renderTaal,
        taalDoc.site.slug,
        opties,
        merkVarCss,
      );
      for (const r of css.split('\n')) {
        if (r.trim()) cssDelen.add(r);
      }

      const schonePagPad = pag.isHome || pag.pad === '/' ? '' : pag.pad.replace(/^\/+/, '');
      const padNaam = isHoofd
        ? (schonePagPad ? `${schonePagPad}/index.html` : 'index.html')
        : (schonePagPad ? `${actTaal}/${schonePagPad}/index.html` : `${actTaal}/index.html`);

      const diepte = padNaam.split('/').length - 1;
      const relPrefix = diepte === 0 ? '' : '../'.repeat(diepte);
      const cssHref = basisPad ? `${basisPad}/assets/site.css` : `${relPrefix}assets/site.css`;

      let taalBalkHtml = '';
      const alternates: SeoAlternate[] = [];
      if (meertalig) {
        const padPerTaal: Partial<Record<BezoekerTaal, string>> = {};
        for (const t of actieveTalen) {
          const relPad = pag.isHome || pag.pad === '/' ? '/' : `/${schonePagPad}/`;
          const tPad = t === hoofdTaal ? relPad : `/${t}${relPad}`;
          padPerTaal[t] = basisPad ? `${basisPad}${tPad === '/' ? '' : tPad}` : tPad;
          alternates.push({
            taalCode: t,
            href: basisUrl ? `${basisUrl}${padPerTaal[t]}` : (padPerTaal[t] || '/'),
          });
        }
        alternates.push({
          taalCode: 'x-default',
          href: basisUrl ? `${basisUrl}${padPerTaal[hoofdTaal] || '/'}` : (padPerTaal[hoofdTaal] || '/'),
        });
        const wisselaar = bouwTaalWisselaarHtmlEnCss({
          actieveTaal: actTaal,
          beschikbareTalen: actieveTalen,
          padPerTaal,
          basisPad,
        });
        for (const r of wisselaar.css.split('\n')) {
          if (r.trim()) cssDelen.add(r);
        }
        taalBalkHtml = `<div class="sb-taal-balk">${wisselaar.html}</div>\n`;
      }

      const seoMeta = bouwPaginaSeoMetaHtml({
        doc: taalDoc,
        pagina: pag,
        seo: pag.seoUitgebreid,
        basisUrl: basisUrl ? `${basisUrl}${basisPad}${taalPrefix}` : undefined,
        alternates: alternates.length ? alternates : undefined,
      });

      const headSlot = schoneCode.slots.head ? `\n${schoneCode.slots.head}` : '';
      const bodyStartSlot = schoneCode.slots.bodyStart ? `${schoneCode.slots.bodyStart}\n` : '';
      const bodyEndSlot = schoneCode.slots.bodyEnd ? `\n${schoneCode.slots.bodyEnd}` : '';
      const siteJsHref = basisPad ? `${basisPad}/assets/site.js` : '/assets/site.js';
      const analyticsAttr = opties.analyticsBeacon === true ? ' data-sb-analytics="1"' : '';
      const siteJsTag = `\n<script src="${escHtml(siteJsHref)}" defer></script>`;

      const html = `<!DOCTYPE html>
<html lang="${escHtml(actTaal)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<!-- sb:seo:begin -->
${seoMeta}
<!-- sb:seo:end -->
<link rel="stylesheet" href="${escHtml(cssHref)}" />${headSlot}
</head>
<body data-sb-site-slug="${escHtml(taalDoc.site.slug)}" data-sb-basis-pad="${escHtml(basisPad)}"${analyticsAttr}>
${bodyStartSlot}${defsSvgHtml}<main>
${taalBalkHtml}${bodyHtml}
</main>${bodyEndSlot}${siteJsTag}
</body>
</html>`;
      bestanden[padNaam] = html;
    }
  }

  // Блог та динамічні сторінки CMS у статичній збірці (щоб не було 404 при прямому відкритті)
  const pubBlog = (opties.blogBerichten || []).filter((b) => b.status !== 'concept' && b.slug);
  if (pubBlog.length > 0 && !bestanden['blog/index.html']) {
    const cssHref = basisPad ? `${basisPad}/assets/site.css` : '../assets/site.css';
    const kaarten = pubBlog.map((b) => {
      const img = veiligeAfbeeldingSrc(b.omslagMediaUrl);
      const catLbl = vertaalBlogCategorie(b.categorie, doc.site.taal);
      return `<article class="sb-blog-kaart">${img ? `<img src="${escHtml(img)}" alt="${escHtml(b.titel)}" loading="lazy" />` : ''}${catLbl ? `<span class="sb-cms-badge">${escHtml(catLbl)}</span>` : ''}<h2><a href="${escHtml(`${basisPad}/bericht/${encodeURIComponent(b.slug)}`)}" style="color:inherit;text-decoration:none">${escHtml(b.titel)}</a></h2>${b.samenvatting ? `<p>${escHtml(b.samenvatting)}</p>` : ''}</article>`;
    }).join('\n');
    bestanden['blog/index.html'] = `<!DOCTYPE html>\n<html lang="${escHtml(doc.site.taal)}">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(doc.site.titel)} — Blog</title>\n<link rel="stylesheet" href="${escHtml(cssHref)}" />\n</head>\n<body>\n<main style="max-width:1120px;margin:0 auto;padding:36px 24px">\n<h1>${escHtml(doc.site.taal === 'uk' ? 'Блог' : 'Blog')}</h1>\n<div class="sb-blog-lijst">\n${kaarten}\n</div>\n</main>\n</body>\n</html>`;
    for (const post of pubBlog) {
      const postCssHref = basisPad ? `${basisPad}/assets/site.css` : '../../assets/site.css';
      const img = veiligeAfbeeldingSrc(post.omslagMediaUrl);
      const inhoud = sanitiseerRijkTekst(post.inhoudHtml || post.samenvatting || '');
      const catLbl = vertaalBlogCategorie(post.categorie, doc.site.taal);
      const postReacties = (opties.blogReacties || []).filter(
        (r) => r.status === 'goedgekeurd' && (post.id ? r.berichtId === post.id : false),
      );
      const reactiesLi = postReacties.length
        ? postReacties.map((r) => `<li class="sb-blog-reactie-item"><strong>${escHtml(r.auteurNaam)}</strong> <time datetime="${escHtml(r.aangemaaktOp)}">${escHtml(r.aangemaaktOp.slice(0, 10))}</time><p>${escHtml(r.inhoud)}</p></li>`).join('')
        : `<li class="sb-blog-reactie-leeg">${escHtml(doc.site.taal === 'uk' ? 'Поки що немає схвалених коментарів.' : 'Nog geen goedgekeurde reacties.')}</li>`;
      bestanden[`bericht/${post.slug}/index.html`] = `<!DOCTYPE html>\n<html lang="${escHtml(doc.site.taal)}">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(post.titel)} — ${escHtml(doc.site.titel)}</title>\n<link rel="stylesheet" href="${escHtml(postCssHref)}" />\n</head>\n<body>\n<main style="max-width:820px;margin:0 auto;padding:36px 24px">\n<article class="sb-kaart">\n${catLbl ? `<span class="sb-cms-badge">${escHtml(catLbl)}</span>\n` : ''}<h1>${escHtml(post.titel)}</h1>\n${img ? `<img src="${escHtml(img)}" alt="${escHtml(post.titel)}" style="max-width:100%;border-radius:12px" />` : ''}\n<div>${inhoud}</div>\n</article>\n<section class="sb-blog-reacties" aria-live="polite">\n<h2>${escHtml(doc.site.taal === 'uk' ? 'Коментарі' : 'Reacties')} (${postReacties.length})</h2>\n<ul class="sb-blog-reacties-lijst">${reactiesLi}</ul>\n</section>\n</main>\n</body>\n</html>`;
    }
  }

  for (const dyn of opties.dynamischeRoutes || []) {
    const cleanBase = dyn.basisPad.replace(/^\/+|\/+$/g, '');
    if (!cleanBase) continue;
    for (const item of dyn.items) {
      if (!item.slug) continue;
      const itemKey = `${cleanBase}/${item.slug}/index.html`;
      if (bestanden[itemKey]) continue;
      const depth = itemKey.split('/').length - 1;
      const itemCssHref = basisPad ? `${basisPad}/assets/site.css` : `${'../'.repeat(depth)}assets/site.css`;
      bestanden[itemKey] = `<!DOCTYPE html>\n<html lang="${escHtml(doc.site.taal)}">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(item.titel)} — ${escHtml(doc.site.titel)}</title>\n<link rel="stylesheet" href="${escHtml(itemCssHref)}" />\n</head>\n<body>\n<main style="max-width:860px;margin:0 auto;padding:36px 24px">\n<article class="sb-kaart"><h1>${escHtml(item.titel)}</h1>${item.samenvatting ? `<p>${escHtml(item.samenvatting)}</p>` : ''}</article>\n</main>\n</body>\n</html>`;
    }
  }

  bestanden['assets/site.css'] = [...cssDelen].join('\n');
  bestanden['assets/site.js'] = `${genereerStatischeVitrineScript()}\n`;
  bestanden['robots.txt'] = bouwRobotsTxt({
    basisUrl: basisUrl || undefined,
    basisPad: basisPad || undefined,
    aangepasteRobotsTxt: opties.aangepasteRobotsTxt,
  });
  bestanden['sitemap.xml'] = bouwSitemapXml({
    doc,
    basisUrl: basisUrl || undefined,
    basisPad: basisPad || undefined,
    blogBerichten: pubBlog,
    dynamischeRoutes: opties.dynamischeRoutes,
  });
  bestanden['sitemap_index.xml'] = bouwSitemapIndexXml({
    doc,
    basisUrl: basisUrl || undefined,
    basisPad: basisPad || undefined,
    blogBerichten: pubBlog,
    dynamischeRoutes: opties.dynamischeRoutes,
  });
  bestanden['llms.txt'] = bouwLlmsTxt(doc, {
    basisUrl: basisUrl || undefined,
    basisPad: basisPad || undefined,
    blogBerichten: pubBlog,
    dynamischeRoutes: opties.dynamischeRoutes,
    aanbodItems: opties.aanbodItems,
    cmsCollecties: opties.cmsCollecties,
    cmsItems: opties.cmsItems,
    formulieren: opties.formulieren,
  });
  bestanden['.well-known/mcp.json'] = `${JSON.stringify(
    bouwWebMcpManifest(doc, {
      basisUrl: basisUrl || undefined,
      basisPad: basisPad || undefined,
      heeftBlog: pubBlog.length > 0,
      heeftAanbod: Boolean(opties.aanbodItems?.length),
      formulieren: opties.formulieren,
    }),
    null,
    2,
  )}\n`;
  bestanden['rss.xml'] = bouwRssXml(doc, {
    basisUrl: basisUrl || undefined,
    basisPad: basisPad || undefined,
    blogBerichten: pubBlog,
  });
  bestanden['project.sitebouwer.json'] = `${JSON.stringify(doc, null, 2)}\n`;

  return { bestanden };
}

/** Пакує статичний сайт і відкритий JSON-проєкт у реальний ZIP-архів (fflate) без жодних серверних секретів. */
export function maakSiteZip(doc: SiteDocument, opties: CompileerOpties = {}): Uint8Array {
  const { bestanden } = compileerSiteNaarStatisch(doc, opties);
  const entries: Record<string, Uint8Array> = {};
  for (const [pad, inhoud] of Object.entries(bestanden)) {
    entries[pad] = strToU8(inhoud);
  }
  return zipSync(entries, { level: 6 });
}
