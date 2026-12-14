// SITEBOUWER-005 + SITEBOUWER-009 — детермінований компілятор статичного HTML/CSS/JS,
// пісочниця віджетів (srcdoc без allow-same-origin), бренд-CSS-змінні, 1cqw-контейнерні запити, 3 брейкпойнти,
// 48 масок зображень, фокусна точка (Edge Case 2), захист від переповнення (Edge Case 1),
// усі 16 категорій елементів Blueprint, блог/CMS-підмаршрути, SEO/GEO/WebMCP та автономний ZIP (fflate, лише чистий JS).
import { strToU8, zipSync } from 'fflate';
import {
  renderAanbodKaartHtml,
  type AanbodKaartItem,
} from './sitebouwer-aanbod-model';
import {
  filterCmsItemsOpToegang,
  renderCmsDetailHtml,
  renderCmsRepeaterHtml,
  renderFormulierV4Html,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from './sitebouwer-cms';
import {
  saneerLottieJson,
  saneerRijkeTekstHtml,
  saneerSvgBron,
} from './sitebouwer-elementen-catalogus';
import {
  bouwAnimatiesCss,
  bouwLightboxHtmlEnCss,
  bouwSectieVerdelerSvg,
  bouwVitrineAnimatiesCss,
  bouwVitrineInteractieJs,
  type AnimatieInstelling,
  type SiteLightbox,
} from './sitebouwer-animaties';
import {
  STANDAARD_BLOG_INSTELLINGEN,
  demoBlogBerichtenVoorSite,
  genereerAtomXml,
  genereerRssXml,
  renderBlogLijstHtml,
  renderBlogPostHtml,
  type BlogBericht,
  type BlogInstellingen,
  type BlogReactie,
} from './sitebouwer-blog';
import { bouwMediaProxyUrl } from './sitebouwer-foto-studio';
import { zoekAfbeeldingMasker } from './sitebouwer-maskers';
import {
  bouwTaalWisselaarHtmlEnCss,
  pasTaalVariantToeOpDocument,
  type BezoekerTaal,
} from './sitebouwer-meertalig';
import {
  genereerMerkCssVariabelen,
  maakStandaardMerkSysteem,
} from './sitebouwer-merk';
import {
  bouwPaginaSeoMetaHtml,
  genereerBlogSitemapXml,
  genereerLlmsTxt,
  genereerPaginasSitemapXml,
  genereerRobotsTxt,
  genereerSiteSkillMd,
  genereerSitemapIndexXml,
  genereerWebMcpManifest,
  type SeoAlternate,
} from './sitebouwer-seo';
import {
  layoutVoorApparaat,
  stijlVoorApparaat,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escHtml = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c] || c);

/** Огортає кастомний HTML/CSS/JS віджет у самодостатній документ пісочниці зі суворим CSP та повідомленням про висоту. */
export function bouwZandbakHtml(zandbak: { id: string; html: string; css: string; js: string }): string {
  const veiligId = escHtml(zandbak.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const veiligeCss = String(zandbak.css || '').replace(/<\/style>/gi, '<\\/style>');
  const veiligeJs = String(zandbak.js || '').replace(/<\/script>/gi, '<\\/script>');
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

function veiligeCssWaarde(v: unknown): string {
  return String(v ?? '').replace(/[;{}<>]/g, '').trim();
}

function formaatVierHoek(vals?: [number, number, number, number]): string | null {
  if (!Array.isArray(vals) || vals.length !== 4) return null;
  return `${Math.round(Number(vals[0]) || 0)}px ${Math.round(Number(vals[1]) || 0)}px ${Math.round(Number(vals[2]) || 0)}px ${Math.round(Number(vals[3]) || 0)}px`;
}

function cssRegelsVoorEl(klasse: string, el: SiteElement, inVrijSectie = false): string[] {
  const lijst: string[] = [];
  const vormCss = (app: BouwerApparaat) => {
    const s = app === 'computer' ? el.stijl : stijlVoorApparaat(el.stijl, app);
    const l = layoutVoorApparaat(el, app);
    const decls: string[] = [];

    if (s.achtergrond) decls.push(`background:${veiligeCssWaarde(s.achtergrond)}`);
    if (s.verloop) decls.push(`background:${veiligeCssWaarde(s.verloop)}`);
    if (s.tekstKleur) decls.push(`color:${veiligeCssWaarde(s.tekstKleur)}`);
    if (s.randKleur || s.randDiktePx !== undefined) {
      decls.push(`border:${Math.max(0, s.randDiktePx ?? 1)}px solid ${veiligeCssWaarde(s.randKleur || 'currentColor')}`);
    }
    if (s.straalPx !== undefined) decls.push(`border-radius:${Math.max(0, s.straalPx)}px`);

    const padStr = formaatVierHoek(l.padding ?? s.padding);
    if (padStr) decls.push(`padding:${padStr}`);
    else if (s.paddingPx !== undefined) decls.push(`padding:${Math.max(0, s.paddingPx)}px`);

    const marStr = formaatVierHoek(l.margin ?? s.margin);
    if (marStr) decls.push(`margin:${marStr}`);
    else if (s.marginOnderPx !== undefined) decls.push(`margin-bottom:${Math.max(0, s.marginOnderPx)}px`);

    if (s.lettertype) decls.push(`font-family:${veiligeCssWaarde(s.lettertype)}`);
    if (s.groottePx !== undefined) decls.push(`font-size:${Math.max(11, s.groottePx)}px`);
    if (s.gewicht !== undefined) decls.push(`font-weight:${s.gewicht}`);
    if (s.regelhoogte !== undefined) decls.push(`line-height:${s.regelhoogte}`);
    if (s.letterSpatieringPx !== undefined) decls.push(`letter-spacing:${s.letterSpatieringPx}px`);
    if (s.tekstTransform && s.tekstTransform !== 'none') decls.push(`text-transform:${s.tekstTransform}`);
    if (s.tekstUitlijning) decls.push(`text-align:${s.tekstUitlijning}`);
    if (s.tekstSchaduw) decls.push(`text-shadow:${veiligeCssWaarde(s.tekstSchaduw)}`);
    if (s.tekstRandPx && s.tekstRandPx > 0) {
      decls.push(`-webkit-text-stroke:${s.tekstRandPx}px ${veiligeCssWaarde(s.tekstRandKleur || 'currentColor')}`);
    }
    if (s.richting) decls.push(`direction:${s.richting}`);

    if (l.minHoogte) decls.push(`min-height:${veiligeCssWaarde(l.minHoogte)}`);
    else if (s.minHoogte !== undefined) decls.push(`min-height:${Math.max(2, s.minHoogte)}px`);
    if (l.maxHoogte ?? s.maxHoogte) decls.push(`max-height:${veiligeCssWaarde(l.maxHoogte ?? s.maxHoogte)}`);
    if (l.hoogte ?? s.hoogte) decls.push(`height:${veiligeCssWaarde(l.hoogte ?? s.hoogte)}`);
    if (l.breedte ?? s.breedte) decls.push(`width:${veiligeCssWaarde(l.breedte ?? s.breedte)}`);
    if (l.minBreedte ?? s.minBreedte) decls.push(`min-width:${veiligeCssWaarde(l.minBreedte ?? s.minBreedte)}`);
    if (l.maxBreedte ?? s.maxBreedte) decls.push(`max-width:${veiligeCssWaarde(l.maxBreedte ?? s.maxBreedte)}`);

    if (l.gridKolomStart !== undefined || l.gridKolomSpan !== undefined) {
      const start = l.gridKolomStart ?? 'auto';
      const span = l.gridKolomSpan ? `span ${Math.max(1, l.gridKolomSpan)}` : 'span 1';
      decls.push(`grid-column:${start} / ${span}`);
    }
    if (l.gridRijStart !== undefined || l.gridRijSpan !== undefined) {
      const start = l.gridRijStart ?? 'auto';
      const span = l.gridRijSpan ? `span ${Math.max(1, l.gridRijSpan)}` : 'span 1';
      decls.push(`grid-row:${start} / ${span}`);
    }
    if (l.order !== undefined) decls.push(`order:${Math.round(l.order)}`);
    if (l.zIndex !== undefined) decls.push(`z-index:${Math.round(l.zIndex)}`);
    if (l.rotatieGraden !== undefined && l.rotatieGraden !== 0) {
      decls.push(`transform:rotate(${Number(l.rotatieGraden)}deg)`);
    }
    if (l.opacity !== undefined) decls.push(`opacity:${l.opacity}`);
    if (l.vastgepind) {
      decls.push(`position:sticky;top:${Math.max(0, Math.round(el.stickyTopPx ?? s.stickyTopPx ?? 16))}px;z-index:${Math.max(5, l.zIndex ?? 10)}`);
    }

    if (inVrijSectie && (l.vrijX !== undefined || l.vrijY !== undefined)) {
      const vx = Math.max(0, Number(l.vrijX ?? 0));
      const vy = Math.max(0, Number(l.vrijY ?? 0));
      decls.push(`position:absolute;left:${vx}px;top:${vy}px`);
      if (l.vrijBreedte !== undefined && !l.breedte && !s.breedte) {
        decls.push(`width:${Math.max(24, Number(l.vrijBreedte))}px`);
      }
      if (l.vrijHoogte !== undefined && !l.hoogte && !s.hoogte) {
        decls.push(`min-height:${Math.max(20, Number(l.vrijHoogte))}px`);
      }
    }

    if (s.schaduw === 'zacht') decls.push('box-shadow:0 8px 24px rgba(15,23,42,.08)');
    else if (s.schaduw === 'sterk') decls.push('box-shadow:0 16px 40px rgba(15,23,42,.18)');

    if (el.soort === 'afbeelding') {
      const passen = s.afbeeldingPassen === 'fit' ? 'contain' : 'cover';
      decls.push(`object-fit:${passen}`);
      const fx = Math.max(0, Math.min(100, Number(s.focalPoint?.x ?? 50)));
      const fy = Math.max(0, Math.min(100, Number(s.focalPoint?.y ?? 50)));
      decls.push(`object-position:${fx}% ${fy}%`);
      if (s.maskerId && s.maskerId !== 'geen') {
        const masker = zoekAfbeeldingMasker(s.maskerId);
        if (masker && masker.clipPathCss !== 'none') {
          decls.push(`clip-path:${masker.clipPathCss}`);
        }
      }
    }

    return decls.join(';');
  };

  const base = vormCss('computer');
  if (base) lijst.push(`.${klasse}{${base}}`);
  if (el.stijl.hoverAchtergrond || el.stijl.hoverTekstKleur || el.stijl.hoverSchaal) {
    const h: string[] = [];
    if (el.stijl.hoverAchtergrond) h.push(`background:${veiligeCssWaarde(el.stijl.hoverAchtergrond)}`);
    if (el.stijl.hoverTekstKleur) h.push(`color:${veiligeCssWaarde(el.stijl.hoverTekstKleur)}`);
    if (el.stijl.hoverSchaal) h.push(`transform:scale(${Number(el.stijl.hoverSchaal)})`);
    lijst.push(`.${klasse}:hover{${h.join(';')}}`);
  }
  if (el.stijl.perApparaat?.tablet || el.layoutByBreakpoint?.tablet) {
    const tab = vormCss('tablet');
    if (tab) lijst.push(`@media(max-width:1024px){.${klasse}{${tab}}}`);
  }
  if (el.stijl.perApparaat?.telefoon || el.layoutByBreakpoint?.telefoon) {
    const tel = vormCss('telefoon');
    if (tel) lijst.push(`@media(max-width:560px){.${klasse}{${tel}}}`);
  }
  const verborgenTab = el.stijl.verborgenOp?.includes('tablet') || el.layoutByBreakpoint?.tablet?.verborgen;
  const verborgenTel = el.stijl.verborgenOp?.includes('telefoon') || el.layoutByBreakpoint?.telefoon?.verborgen;
  const verborgenPc = el.stijl.verborgenOp?.includes('computer');
  if (verborgenTab) lijst.push(`@media(min-width:561px) and (max-width:1024px){.${klasse}{display:none}}`);
  if (verborgenTel) lijst.push(`@media(max-width:560px){.${klasse}{display:none}}`);
  if (verborgenPc) lijst.push(`@media(min-width:1025px){.${klasse}{display:none}}`);
  return lijst;
}

export interface CompileerOpties {
  basisPad?: string;
  basisUrl?: string;
  mcpBasisUrl?: string;
  actieUrlFormulieren?: string;
  actieUrlAanbod?: string;
  actieUrlBlogReactie?: string;
  actieUrlBlogInteractie?: string;
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  formulieren?: readonly SiteFormulierSchema[];
  aanbodItems?: readonly AanbodKaartItem[];
  blogBerichten?: readonly BlogBericht[];
  blogReacties?: readonly BlogReactie[];
  blogInstellingen?: BlogInstellingen;
  gebruikDemoBlogFallback?: boolean;
}

function schatOsmTegelCoords(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return { x: ((x % n) + n) % n, y: Math.max(0, Math.min(n - 1, y)) };
}

function verzamelCssEnRender(
  doc: SiteDocument,
  pagina: SitePagina,
  thema: SiteThemaTokens,
  basisPad: string,
  taal: BouwerTaal,
  siteSlug: string,
  blogPosts: readonly BlogBericht[],
  opties: CompileerOpties,
): { bodyHtml: string; css: string } {
  const cssRegels: string[] = [
    `:root{--sb-bg:${thema.achtergrond};--sb-surf:${thema.oppervlak};--sb-fg:${thema.tekst};--sb-muted:${thema.gedempt};--sb-pri:${thema.primair};--sb-sec:${thema.secundair};--sb-line:${thema.rand};--sb-r:${thema.straalPx}px}`,
    `*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${thema.tekstLettertype};line-height:1.5;overflow-x:clip}`,
    `main{display:flex;flex-direction:column;min-height:100vh;width:100%;min-width:0;max-width:100%;overflow-x:clip}`,
    `h1,h2,h3,h4,h5,h6{font-family:${thema.kopLettertype};margin:0}`,
    `h1,h2,h3,h4,h5,h6,p,blockquote,li,a,span,.sb-kaart,.sb-wrap{overflow-wrap:break-word;word-break:normal;min-width:0;max-width:100%}`,
    `blockquote{margin:0;padding-left:16px;border-left:3px solid var(--sb-pri)}`,
    `.sb-sec{container-type:inline-size;--sb-ref-width:1280;--scaling-factor:1cqw;width:100%;min-width:0;max-width:100%;position:relative}`,
    `footer.sb-sec{margin-top:auto}`,
    `@media(max-width:1024px){.sb-sec{--sb-ref-width:768}}`,
    `@media(max-width:560px){.sb-sec{--sb-ref-width:390}}`,
    `.sb-wrap{margin:0 auto;width:100%;min-width:0;max-width:100%}.sb-knop{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;transition:background .18s ease,color .18s ease,transform .18s ease}.sb-kaart{display:grid;gap:8px}.sb-menu{display:flex;flex-wrap:wrap;gap:16px}.sb-menu.is-verticaal{flex-direction:column;gap:8px}.sb-menu a{color:inherit;text-decoration:none}.sb-menu a:hover{text-decoration:underline}.sb-breadcrumbs{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px}.sb-breadcrumbs a{color:inherit;text-decoration:none}.sb-form{display:grid;gap:12px}.sb-form label{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form input,.sb-form textarea{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-gal{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px}.sb-gal-masonry{display:block;columns:3 220px;column-gap:16px}.sb-gal-masonry .sb-gal-item{break-inside:avoid;margin-bottom:16px}.sb-gal-carrousel{display:flex;overflow-x:auto;gap:16px;scroll-snap-type:x mandatory}.sb-gal-carrousel .sb-gal-item{flex:0 0 min(320px,84%);scroll-snap-align:start}.sb-gal-item{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;background:var(--sb-surf)}`,
    `.sb-zandbak{width:100%;border:0;display:block;min-height:100px}`,
    `.sb-cms-repeater{width:100%;display:grid;gap:16px}.sb-cms-kaart{display:grid;gap:8px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-cms-badge{display:inline-block;justify-self:start;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sb-pri);color:#fff}.sb-cms-prijs{font-size:16px;color:var(--sb-pri)}.sb-cms-link{justify-self:start;color:var(--sb-pri);font-weight:600;text-decoration:none}.sb-cms-tabel{width:100%;border-collapse:collapse}.sb-cms-tabel th,.sb-cms-tabel td{padding:10px 12px;border-bottom:1px solid var(--sb-line);text-align:left}`,
    `.sb-form-v4{display:grid;gap:14px}.sb-form-stap{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;display:grid;gap:12px}.sb-form-veld{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form-veld input,.sb-form-veld textarea,.sb-form-veld select{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-form-groep{border:1px solid var(--sb-line);border-radius:8px;padding:12px;display:grid;gap:8px}.sb-form-optie,.sb-form-gdpr{display:flex;align-items:center;gap:8px;font-weight:500}.sb-form-submit{padding:12px 20px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start}`,
    `.sb-taal-balk{display:flex;justify-content:flex-end;padding:8px 20px;border-bottom:1px solid var(--sb-line);background:var(--sb-surf)}.sb-lb-triggers{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:14px 20px}`,
    `.sb-aanbod-rooster{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;width:100%}.sb-aanbod-kaart{display:grid;gap:10px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-aanbod-kop{display:flex;align-items:center;justify-content:space-between;gap:8px}.sb-aanbod-badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sb-pri);color:#fff}.sb-aanbod-prijs{font-size:16px;color:var(--sb-pri)}.sb-aanbod-titel{margin:0;font-size:18px}.sb-aanbod-tekst{margin:0;opacity:.85}.sb-aanbod-form{display:grid;gap:8px;position:relative}.sb-aanbod-veld{display:grid;gap:4px;font-size:13px;font-weight:600}.sb-aanbod-veld input{padding:8px 10px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-aanbod-knop{padding:10px 16px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start}`,
    `.sb-blog-rooster{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;width:100%}.sb-blog-kaart{display:grid;gap:8px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-blog-kaart-img{width:100%;height:170px;object-fit:cover;border-radius:8px}.sb-blog-kaart h3{margin:0;font-size:18px}.sb-blog-kaart h3 a{color:inherit;text-decoration:none}.sb-blog-kaart h3 a:hover{text-decoration:underline}`,
    `.sb-svg-grafiek{display:inline-flex;align-items:center;justify-content:center}.sb-svg-grafiek svg{width:100%;height:auto;max-width:100%;display:block}.sb-lijn{border:0;height:1px;background:var(--sb-line);width:100%;margin:0}`,
  ];

  const animItems: Array<{ selector: string; animatie?: Partial<AnimatieInstelling> | null }> = [];
  const extraLightboxen: SiteLightbox[] = [];
  let imgIdx = 0;

  const revealAttr = (anim?: Partial<AnimatieInstelling> | null): { cls: string; attr: string } => {
    if (!anim || anim.soort === 'geen') return { cls: '', attr: '' };
    return {
      cls: ` sb-reveal sb-anim-${escHtml(anim.soort)}`,
      attr: ` data-sb-reveal="${escHtml(anim.soort)}"`,
    };
  };

  const renderEl = (el: SiteElement, inVrijSectie = false): string => {
    const kl = `sb-el-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    cssRegels.push(...cssRegelsVoorEl(kl, el, inVrijSectie));
    if (el.animatie && el.animatie.soort !== 'geen') {
      animItems.push({ selector: `.${kl}`, animatie: el.animatie });
    }
    const rev = revealAttr(el.animatie);

    switch (el.soort) {
      case 'kop': {
        const tag = el.tagNaam && /^h[1-6]$/.test(el.tagNaam) ? el.tagNaam : `h${Math.min(6, Math.max(1, el.niveau ?? 2))}`;
        const inhoud = el.rijkeTekstHtml ? saneerRijkeTekstHtml(el.rijkeTekstHtml) : escHtml(el.tekst || '');
        return `<${tag} class="${kl}${rev.cls}"${rev.attr}>${inhoud}</${tag}>`;
      }
      case 'tekst': {
        const tag = el.tagNaam === 'blockquote' ? 'blockquote' : 'p';
        const inhoud = el.rijkeTekstHtml ? saneerRijkeTekstHtml(el.rijkeTekstHtml) : escHtml(el.tekst || '');
        return `<${tag} class="${kl}${rev.cls}"${rev.attr}>${inhoud}</${tag}>`;
      }
      case 'knop': {
        const variantCls = el.stijl.knopVariant ? ` sb-knop-${escHtml(el.stijl.knopVariant)}` : '';
        const lbId = el.meta && typeof el.meta.lightboxId === 'string' ? el.meta.lightboxId.replace(/[^a-zA-Z0-9_-]/g, '') : '';
        if (el.variantSoort === 'lightbox-trigger' && lbId) {
          extraLightboxen.push({
            id: lbId,
            naam: el.naam || el.tekst || 'Lightbox',
            titel: String(el.meta?.titel || el.tekst || ''),
            tekst: String(el.meta?.tekst || ''),
            knopTekst: el.tekst || (taal === 'uk' ? 'Закрити' : 'Sluiten'),
            knopHref: '#sb-lb-sluit',
            trigger: 'knop',
            achtergrond: thema.achtergrond,
            tekstKleur: thema.tekst,
          });
          return `<a class="sb-knop${variantCls} ${kl}${rev.cls}" href="#sb-lb-${escHtml(lbId)}" data-sb-lb-trigger="${escHtml(lbId)}"${rev.attr}>${escHtml(el.tekst || (taal === 'uk' ? 'Відкрити' : 'Openen'))}</a>`;
        }
        const href = el.actie?.soort === 'pagina' && el.actie.doel
          ? `${basisPad}${el.actie.doel === '/' ? '' : el.actie.doel}`
          : veiligeHref(el.actie?.doel || '#');
        const ext = el.actie?.nieuwTabblad ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="sb-knop${variantCls} ${kl}${rev.cls}" href="${escHtml(href)}"${ext}${rev.attr}>${escHtml(el.tekst || (taal === 'uk' ? 'Дія' : 'Actie'))}</a>`;
      }
      case 'afbeelding': {
        let src = veiligeAfbeeldingSrc(el.src);
        if (!src && el.meta && typeof el.meta.mediaId === 'string' && el.meta.mediaId) {
          src = bouwMediaProxyUrl(el.meta.mediaId, {
            w: Number(el.stijl.w) || 800,
            h: Number(el.stijl.minHoogte) || 500,
            fx: Number(el.stijl.focalPoint?.x ?? 50),
            fy: Number(el.stijl.focalPoint?.y ?? 50),
          });
        }
        if (!src) return `<div class="${kl}${rev.cls}" role="img" aria-label="${escHtml(el.alt || 'Afbeelding')}" style="display:flex;align-items:center;justify-content:center;opacity:.65"${rev.attr}>${escHtml(el.alt || 'Зображення')}</div>`;
        const attr = imgIdx === 0 ? 'fetchpriority="high" decoding="sync"' : 'loading="lazy" decoding="async"';
        imgIdx += 1;
        const fx = Math.max(0, Math.min(100, Number(el.stijl.focalPoint?.x ?? 50)));
        const fy = Math.max(0, Math.min(100, Number(el.stijl.focalPoint?.y ?? 50)));
        const fit = el.stijl.afbeeldingPassen === 'fit' ? 'contain' : 'cover';
        const masker = el.stijl.maskerId && el.stijl.maskerId !== 'geen' ? zoekAfbeeldingMasker(el.stijl.maskerId) : undefined;
        const clipCss = masker && masker.clipPathCss !== 'none' ? `;clip-path:${masker.clipPathCss}` : '';
        return `<img class="${kl}${rev.cls}" src="${escHtml(src)}" alt="${escHtml(el.alt || '')}" ${attr} style="max-width:100%;object-fit:${fit};object-position:${fx}% ${fy}%${clipCss}"${rev.attr} />`;
      }
      case 'vorm': {
        if (el.variantSoort === 'lottie' || el.lottieJson) {
          const parsed = saneerLottieJson(el.lottieJson || '');
          const dataJson = parsed.ok && parsed.data ? JSON.stringify(parsed.data) : '{}';
          return `<div class="sb-lottie-doek ${kl}${rev.cls}" data-sb-lottie="${escHtml(dataJson)}"${rev.attr}><canvas class="sb-lottie-canvas" aria-label="${escHtml(el.naam || 'Animatie')}"></canvas></div>`;
        }
        if (el.svgBron) {
          return `<span class="sb-svg-grafiek ${kl}${rev.cls}" aria-hidden="true"${rev.attr}>${saneerSvgBron(el.svgBron)}</span>`;
        }
        if (el.vorm === 'lijn' || el.variantSoort === 'lijn') {
          return `<hr class="sb-lijn ${kl}${rev.cls}"${rev.attr} />`;
        }
        return `<span class="${kl}${rev.cls}" style="display:inline-block"${rev.attr}>${escHtml(el.tekst || '')}</span>`;
      }
      case 'kaart': {
        if (el.aanbodSlug) {
          const aanbodItem = opties.aanbodItems?.find((it) => it.slug === el.aanbodSlug && it.actief !== false);
          if (aanbodItem) {
            return `<div class="${kl}${rev.cls}"${rev.attr}>${renderAanbodKaartHtml(aanbodItem, {
              taal,
              siteSlug,
              actieUrl: opties.actieUrlAanbod ?? '/api/vitrine/aanbod/bestellen',
              bronPad: pagina.pad,
            })}</div>`;
          }
        }
        if (el.variantSoort === 'accordeon') {
          const itemsHtml = (el.items || [])
            .map((it, idx) => {
              const pId = `sb-acc-p-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`;
              const open = idx === 0;
              return `<div class="sb-accordeon-item"><button type="button" class="sb-accordeon-knop" data-sb-accordeon-knop aria-expanded="${open ? 'true' : 'false'}" aria-controls="${escHtml(pId)}"><span>${escHtml(it.titel)}</span><span aria-hidden="true">+</span></button><div id="${escHtml(pId)}" class="sb-accordeon-paneel" data-sb-accordeon-paneel${open ? '' : ' hidden'}>${escHtml(it.tekst || '')}</div></div>`;
            })
            .join('');
          return `<div class="sb-accordeon ${kl}${rev.cls}" data-sb-accordeon${rev.attr}>${itemsHtml}</div>`;
        }
        if (el.variantSoort === 'osm-kaart') {
          const lat = Number(el.meta?.lat ?? 50.8503);
          const lon = Number(el.meta?.lon ?? 4.3517);
          const zoom = Math.max(2, Math.min(18, Math.round(Number(el.meta?.zoom ?? 13))));
          const label = String(el.meta?.markerLabel || el.tekst || 'Locatie');
          const tc = schatOsmTegelCoords(lat, lon, zoom);
          const tegelSrc = `https://tile.openstreetmap.org/${zoom}/${tc.x}/${tc.y}.png`;
          return `<div class="sb-osm-kaart ${kl}${rev.cls}" data-sb-osm-kaart data-lat="${lat}" data-lon="${lon}" data-zoom="${zoom}" data-label="${escHtml(label)}" role="region" aria-label="${escHtml(label)}"${rev.attr}>` +
            `<div class="sb-osm-tegels" data-sb-osm-tegels><img class="sb-osm-tegel" src="${escHtml(tegelSrc)}" alt="${escHtml(label)}" loading="lazy" style="left:calc(50% - 128px);top:calc(50% - 128px)" /></div>` +
            `<div class="sb-osm-marker" data-sb-osm-marker title="${escHtml(label)}">📍</div>` +
            `<div class="sb-osm-bediening"><button type="button" data-sb-osm-zoom="1" aria-label="${taal === 'uk' ? 'Наблизити' : 'Inzoomen'}">+</button><button type="button" data-sb-osm-zoom="-1" aria-label="${taal === 'uk' ? 'Віддалити' : 'Uitzoomen'}">−</button></div>` +
            `<div class="sb-osm-bron">© OpenStreetMap</div></div>`;
        }
        if (el.variantSoort === 'video') {
          const vSrc = veiligeHref(el.meta?.videoSrc || '');
          const poster = veiligeAfbeeldingSrc(el.meta?.poster || '');
          return `<figure class="sb-kaart ${kl}${rev.cls}"${rev.attr}><strong>${escHtml(el.tekst || '')}</strong>${vSrc && vSrc !== '#' ? `<video controls preload="metadata"${poster ? ` poster="${escHtml(poster)}"` : ''} src="${escHtml(vSrc)}" style="width:100%;border-radius:8px"></video>` : `<p style="margin:0;opacity:.8">${escHtml(el.subtekst || '')}</p>`}</figure>`;
        }
        if (el.variantSoort === 'audio') {
          const aSrc = veiligeHref(el.meta?.audioSrc || '');
          return `<figure class="sb-kaart ${kl}${rev.cls}"${rev.attr}><strong>${escHtml(el.tekst || '')}</strong>${aSrc && aSrc !== '#' ? `<audio controls preload="metadata" src="${escHtml(aSrc)}" style="width:100%"></audio>` : `<p style="margin:0;opacity:.8">${escHtml(el.subtekst || '')}</p>`}</figure>`;
        }
        if (el.variantSoort === 'lightbox-trigger') {
          const lbId = String(el.meta?.lightboxId || el.id).replace(/[^a-zA-Z0-9_-]/g, '');
          extraLightboxen.push({
            id: lbId,
            naam: el.naam || el.tekst || 'Lightbox',
            titel: String(el.meta?.titel || el.tekst || ''),
            tekst: String(el.meta?.tekst || el.subtekst || ''),
            knopTekst: taal === 'uk' ? 'Закрити' : 'Sluiten',
            knopHref: '#sb-lb-sluit',
            trigger: 'knop',
            achtergrond: thema.achtergrond,
            tekstKleur: thema.tekst,
          });
          return `<article class="sb-kaart ${kl}${rev.cls}"${rev.attr}><h3>${escHtml(el.tekst || '')}</h3>${el.subtekst ? `<p style="margin:0;opacity:.85">${escHtml(el.subtekst)}</p>` : ''}<a class="sb-knop" href="#sb-lb-${escHtml(lbId)}" data-sb-lb-trigger="${escHtml(lbId)}">${escHtml(taal === 'uk' ? 'Детальніше' : 'Meer info')}</a></article>`;
        }
        return `<article class="sb-kaart ${kl}${rev.cls}"${rev.attr}><h3>${escHtml(el.tekst || '')}</h3>${el.subtekst ? `<p style="margin:0;opacity:.85">${escHtml(el.subtekst)}</p>` : ''}</article>`;
      }
      case 'menu': {
        if (el.variantSoort === 'site-zoeken') {
          const ph = String(el.meta?.placeholder || el.tekst || (taal === 'uk' ? 'Пошук по сайту…' : 'Zoeken op site…'));
          return `<div class="sb-site-zoeken ${kl}${rev.cls}" data-sb-site-zoeken${rev.attr}><input type="search" class="sb-zoeken-invoer" data-sb-zoeken-invoer placeholder="${escHtml(ph)}" aria-label="${escHtml(ph)}" /><div class="sb-zoeken-resultaten" data-sb-zoeken-resultaten role="region" aria-live="polite"></div></div>`;
        }
        if (el.variantSoort === 'mobiel-dialog') {
          const dlgId = `sb-mob-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
          const btnLabel = String(el.meta?.hamburgerLabel || (taal === 'uk' ? 'Відкрити меню' : 'Menu openen'));
          const sluitLabel = taal === 'uk' ? 'Закрити меню' : 'Menu sluiten';
          const links = (el.items || []).map((it) => {
            const href = it.tekst && it.tekst.startsWith('/') && !it.tekst.startsWith('//')
              ? `${basisPad}${it.tekst === '/' ? '' : it.tekst}`
              : veiligeHref(it.tekst || '#');
            return `<a href="${escHtml(href)}">${escHtml(it.titel)}</a>`;
          }).join('');
          return `<div class="${kl}${rev.cls}"${rev.attr}><button type="button" class="sb-mobiel-trigger" data-sb-mobiel-trigger="${escHtml(dlgId)}" aria-expanded="false" aria-controls="${escHtml(dlgId)}">☰ ${escHtml(btnLabel)}</button><div id="${escHtml(dlgId)}" class="sb-mobiel-nav-dialog" role="dialog" aria-modal="true" aria-label="${escHtml(el.tekst || 'Menu')}" data-sb-mobiel-dialog hidden><div class="sb-mobiel-nav-backdrop" data-sb-mobiel-sluit></div><div class="sb-mobiel-nav-paneel"><button type="button" class="sb-mobiel-nav-sluit" data-sb-mobiel-sluit aria-label="${escHtml(sluitLabel)}">×</button><nav class="sb-mobiel-nav-links">${links}</nav></div></div></div>`;
        }
        if (el.variantSoort === 'deel-knoppen') {
          const links = (el.items || []).map((it) => {
            if (it.tekst === '#deel-kopieer') {
              return `<button type="button" class="sb-knop" data-sb-deel-kopieer>${escHtml(it.titel)}</button>`;
            }
            return `<a href="${escHtml(veiligeHref(it.tekst || '#'))}" target="_blank" rel="noopener noreferrer">${escHtml(it.titel)}</a>`;
          }).join('');
          return `<nav class="sb-menu ${kl}${rev.cls}" aria-label="${escHtml(el.tekst || 'Delen')}"${rev.attr}>${links}</nav>`;
        }
        if (el.variantSoort === 'breadcrumbs') {
          const links = (el.items || []).map((it, i, arr) => {
            const sep = i < arr.length - 1 ? ' <span aria-hidden="true">/</span> ' : '';
            return `<a href="${escHtml(veiligeHref(it.tekst || '#'))}">${escHtml(it.titel)}</a>${sep}`;
          }).join('');
          return `<nav class="sb-breadcrumbs ${kl}${rev.cls}" aria-label="Breadcrumb"${rev.attr}>${links}</nav>`;
        }
        const vert = el.variantSoort === 'verticaal' ? ' is-verticaal' : '';
        return `<nav class="sb-menu${vert} ${kl}${rev.cls}" aria-label="${escHtml(el.tekst || 'Navigatie')}"${rev.attr}>${(el.items || []).map((it) => `<a href="${escHtml(veiligeHref(it.tekst || '#'))}">${escHtml(it.titel)}</a>`).join('')}</nav>`;
      }
      case 'galerij': {
        const galCls = el.variantSoort === 'masonry'
          ? 'sb-gal-masonry'
          : el.variantSoort === 'carrousel'
            ? 'sb-gal-carrousel'
            : 'sb-gal';
        return `<div class="${galCls} ${kl}${rev.cls}"${rev.attr}>${(el.items || []).map((it) => `<article class="sb-gal-item">${it.src && veiligeAfbeeldingSrc(it.src) ? `<img src="${escHtml(veiligeAfbeeldingSrc(it.src))}" alt="${escHtml(it.titel)}" loading="lazy" style="width:100%;height:150px;object-fit:cover;border-radius:8px;margin-bottom:8px" />` : ''}<strong>${escHtml(it.titel)}</strong>${it.tekst ? `<p style="margin:6px 0 0;opacity:.8">${escHtml(it.tekst)}</p>` : ''}</article>`).join('')}</div>`;
      }
      case 'repeater': {
        const binding = el.cmsBinding;
        if (el.variantSoort === 'blog-feed' || binding?.collectieSleutel === 'blog') {
          return `<div class="${kl}${rev.cls}"${rev.attr}>${binding?.titel ? `<h3 class="sb-cms-kop">${escHtml(binding.titel)}</h3>` : ''}${renderBlogLijstHtml(doc, blogPosts, { basisPad })}</div>`;
        }
        const col = binding ? opties.cmsCollecties?.find((c) => c.sleutel === binding.collectieSleutel) : undefined;
        if (binding && col) {
          const colItems = (opties.cmsItems || []).filter((it) => it.collectieId === col.id);
          return `<div class="${kl}${rev.cls}"${rev.attr}>${renderCmsRepeaterHtml(binding, col, colItems, { taal, thema })}</div>`;
        }
        const leeg = binding?.leegTekst || (taal === 'uk' ? 'Колекцію CMS ще не підключено.' : 'CMS-collectie nog niet gekoppeld.');
        return `<section class="sb-cms-repeater ${kl}${rev.cls}" data-collectie="${escHtml(binding?.collectieSleutel || '')}"${rev.attr}>${binding?.titel ? `<h3 class="sb-cms-kop">${escHtml(binding.titel)}</h3>` : ''}<p class="sb-cms-leeg">${escHtml(leeg)}</p></section>`;
      }
      case 'formulier': {
        const formV4 = el.formulierId
          ? opties.formulieren?.find((f) => f.id === el.formulierId || f.sleutel === el.formulierId)
          : undefined;
        if (formV4) {
          return `<div class="${kl}${rev.cls}"${rev.attr}>${renderFormulierV4Html(formV4, {
            taal,
            actieUrl: opties.actieUrlFormulieren ?? '/api/vitrine/inzending',
            siteSlug,
          })}</div>`;
        }
        const actieAttr = opties.actieUrlFormulieren
          ? `method="post" action="${escHtml(veiligeHref(opties.actieUrlFormulieren))}"`
          : 'onsubmit="return false"';
        return `<form class="sb-form ${kl}${rev.cls}" ${actieAttr}${rev.attr}><strong style="font-size:18px">${escHtml(el.tekst || '')}</strong>${(el.velden || []).map((v) => `<label>${escHtml(v.label)}${v.type === 'textarea' ? `<textarea name="${escHtml(v.id)}" rows="3"></textarea>` : `<input name="${escHtml(v.id)}" type="${escHtml(v.type)}" ${v.verplicht ? 'required' : ''} />`}</label>`).join('')}<button type="submit" class="sb-knop" style="padding:12px 18px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600">${escHtml(el.subtekst || (taal === 'uk' ? 'Надіслати' : 'Verzenden'))}</button></form>`;
      }
      case 'container': {
        if (el.variantSoort === 'slideshow') {
          const slides = (el.items || []).map((it, idx) => `<div class="sb-slide${idx === 0 ? ' is-actief' : ''}"><strong>${escHtml(it.titel)}</strong>${it.tekst ? `<p style="margin:0">${escHtml(it.tekst)}</p>` : ''}</div>`).join('');
          const stippen = (el.items || []).map((_, idx) => `<button type="button" class="sb-slide-stip${idx === 0 ? ' is-actief' : ''}" data-sb-slide-dot="${idx}" aria-label="Slide ${idx + 1}"></button>`).join('');
          const autoMs = Number(el.meta?.autoPlayMs ?? 0);
          return `<div class="sb-slideshow ${kl}${rev.cls}" data-sb-slideshow data-sb-autoplay="${autoMs}"${rev.attr}>${slides}<div class="sb-slide-bediening"><button type="button" data-sb-slide-prev aria-label="Previous">‹</button><div class="sb-slide-stippen">${stippen}</div><button type="button" data-sb-slide-next aria-label="Next">›</button></div></div>`;
        }
        if (el.variantSoort === 'tabs') {
          const baseId = el.id.replace(/[^a-zA-Z0-9_-]/g, '');
          const knoppen = (el.items || []).map((it, idx) => `<button type="button" role="tab" class="sb-tab-knop" data-sb-tab-knop="${idx}" aria-selected="${idx === 0 ? 'true' : 'false'}" aria-controls="sb-tp-${escHtml(baseId)}-${idx}">${escHtml(it.titel)}</button>`).join('');
          const panelen = (el.items || []).map((it, idx) => `<div id="sb-tp-${escHtml(baseId)}-${idx}" role="tabpanel" class="sb-tab-paneel" data-sb-tab-paneel="${idx}"${idx === 0 ? '' : ' hidden'}>${escHtml(it.tekst || '')}</div>`).join('');
          return `<div class="sb-tabs ${kl}${rev.cls}" data-sb-tabs${rev.attr}><div class="sb-tabs-lijst" role="tablist">${knoppen}</div>${panelen}</div>`;
        }
        if (el.variantSoort === 'achtergrond-video') {
          const vSrc = veiligeHref(el.meta?.videoSrc || '');
          const poster = veiligeAfbeeldingSrc(el.meta?.poster || '');
          const vidTag = vSrc && vSrc !== '#'
            ? `<video class="sb-bg-video"${poster ? ` poster="${escHtml(poster)}"` : ''} autoplay muted loop playsinline src="${escHtml(vSrc)}"></video>`
            : poster
              ? `<img class="sb-bg-video" src="${escHtml(poster)}" alt="" />`
              : '';
          return `<div class="sb-bg-video-wrap ${kl}${rev.cls}"${rev.attr}>${vidTag}<div class="sb-bg-video-inhoud">${(el.kinderen || []).map((k) => renderEl(k, false)).join('')}</div><button type="button" class="sb-bg-video-pauze" data-sb-bg-video-knop aria-pressed="false" aria-label="${taal === 'uk' ? 'Пауза / Старт відео' : 'Video pauzeren/afspelen'}">⏸</button></div>`;
        }
        const vrij = el.stijl.indeling === 'vrij';
        const flexStyle = vrij
          ? 'position:relative;min-height:140px'
          : `display:flex;flex-direction:${el.stijl.indeling === 'kolom' ? 'column' : 'row'};flex-wrap:wrap;gap:${el.stijl.gapPx ?? 14}px`;
        return `<div class="${kl}${rev.cls}" style="${flexStyle}"${rev.attr}>${(el.kinderen || []).map((k) => renderEl(k, vrij)).join('')}</div>`;
      }
      case 'widget-zandbak': {
        const srcdoc = escHtml(bouwZandbakHtml({ id: el.id, html: el.zandbak?.html || '', css: el.zandbak?.css || '', js: el.zandbak?.js || '' }));
        const h = Math.min(1200, Math.max(80, el.zandbak?.hoogtePx ?? 180));
        return `<iframe class="sb-zandbak ${kl}${rev.cls}" sandbox="allow-scripts" title="${escHtml(el.naam || 'Widget')}" style="height:${h}px" srcdoc="${srcdoc}"${rev.attr}></iframe>`;
      }
    }
  };

  const renderSectie = (s: SiteSectie): string => {
    const kl = `sb-sec-${s.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    if (s.animatie && s.animatie.soort !== 'geen') {
      animItems.push({ selector: `.${kl}`, animatie: s.animatie });
    }
    const rev = revealAttr(s.animatie);
    const isVrij = s.indeling === 'vrij';
    const innerDisplay = s.indeling === 'raster'
      ? `display:grid;grid-template-columns:repeat(${Math.max(1, s.kolommen ?? 3)},minmax(0,1fr));gap:${s.gapPx}px`
      : s.indeling === 'rij'
        ? `display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:${s.gapPx}px`
        : isVrij
          ? `position:relative;min-height:${s.minHoogtePx}px`
          : `display:flex;flex-direction:column;align-items:flex-start;gap:${s.gapPx}px`;
    const dynCls = s.indeling === 'raster' ? 'sb-raster-dyn' : s.indeling === 'rij' ? 'sb-rij-dyn' : '';
    const borderBottom = s.verdelerOnder === true ? `border-bottom:1px solid ${thema.rand};` : '';
    const stickyCss = s.vastgepind ? `position:sticky;top:${Math.max(0, Math.round(s.stickyTopPx ?? 0))}px;z-index:40;` : '';
    cssRegels.push(`.${kl}{background:${veiligeCssWaarde(s.verloop || s.achtergrond)};color:${veiligeCssWaarde(s.tekstKleur || thema.tekst)};padding:${s.paddingY}px ${s.paddingX}px;${borderBottom}${stickyCss}min-height:${s.minHoogtePx}px}`);
    cssRegels.push(`.${kl}-inner{max-width:${s.maxBreedtePx}px;${innerDisplay}}`);

    if (s.perApparaat?.tablet) {
      const t = s.perApparaat.tablet;
      const tPad = `${t.paddingY ?? s.paddingY}px ${t.paddingX ?? s.paddingX}px`;
      cssRegels.push(`@media(max-width:1024px){.${kl}{padding:${tPad}}${t.kolommen && s.indeling === 'raster' ? `.${kl}-inner{grid-template-columns:repeat(${Math.max(1, t.kolommen)},minmax(0,1fr));gap:${t.gapPx ?? s.gapPx}px}` : ''}}`);
    }
    if (s.perApparaat?.telefoon) {
      const m = s.perApparaat.telefoon;
      const mPad = `${m.paddingY ?? s.paddingY}px ${m.paddingX ?? s.paddingX}px`;
      cssRegels.push(`@media(max-width:560px){.${kl}{padding:${mPad}}${m.kolommen && s.indeling === 'raster' ? `.${kl}-inner{grid-template-columns:repeat(${Math.max(1, m.kolommen)},minmax(0,1fr));gap:${m.gapPx ?? s.gapPx}px}` : ''}}`);
    }
    if (s.verborgenOp?.includes('tablet')) cssRegels.push(`@media(min-width:561px) and (max-width:1024px){.${kl}{display:none}}`);
    if (s.verborgenOp?.includes('telefoon')) cssRegels.push(`@media(max-width:560px){.${kl}{display:none}}`);
    if (s.verborgenOp?.includes('computer')) cssRegels.push(`@media(min-width:1025px){.${kl}{display:none}}`);

    const tag = s.semantiek === 'header' || s.semantiek === 'footer' || s.semantiek === 'nav' || s.semantiek === 'aside' ? s.semantiek : 'section';
    const bovenSvg = s.verdelerBoven && s.verdelerBoven.soort !== 'geen' ? bouwSectieVerdelerSvg(s.verdelerBoven) : '';
    const onderSvg = typeof s.verdelerOnder === 'object' && s.verdelerOnder !== null && s.verdelerOnder.soort !== 'geen'
      ? bouwSectieVerdelerSvg(s.verdelerOnder)
      : '';

    let bgVideoHtml = '';
    let bgWrapCls = '';
    if (s.achtergrondVideo && (s.achtergrondVideo.src || s.achtergrondVideo.poster)) {
      const vSrc = veiligeHref(s.achtergrondVideo.src);
      const poster = veiligeAfbeeldingSrc(s.achtergrondVideo.poster || '');
      bgWrapCls = ' sb-bg-video-wrap';
      bgVideoHtml = `${vSrc && vSrc !== '#' ? `<video class="sb-bg-video"${poster ? ` poster="${escHtml(poster)}"` : ''} autoplay${s.achtergrondVideo.gedempt !== false ? ' muted' : ''}${s.achtergrondVideo.lus !== false ? ' loop' : ''} playsinline src="${escHtml(vSrc)}"></video>` : ''}<button type="button" class="sb-bg-video-pauze" data-sb-bg-video-knop aria-pressed="false" aria-label="${taal === 'uk' ? 'Пауза / Старт відео' : 'Video pauzeren/afspelen'}">⏸</button>`;
    }

    return `${bovenSvg}<${tag} class="sb-sec ${kl}${bgWrapCls}${rev.cls}"${rev.attr}>${bgVideoHtml}<div class="sb-wrap ${kl}-inner ${dynCls} sb-bg-video-inhoud">${s.kinderen.map((k) => renderEl(k, isVrij)).join('')}</div></${tag}>${onderSvg}`;
  };

  let bodyHtml = pagina.secties.map(renderSectie).join('\n');

  const alleLightboxen = [...(pagina.lightboxen || []), ...extraLightboxen];
  if (alleLightboxen.length) {
    const lb = bouwLightboxHtmlEnCss(alleLightboxen, taal);
    for (const r of lb.css.split('\n')) {
      if (r.trim()) cssRegels.push(r);
    }
    if (pagina.lightboxen?.length && lb.triggerKnoppenHtml) {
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

  cssRegels.push('@media(max-width:1024px){.sb-wrap.sb-raster-dyn{grid-template-columns:repeat(2,minmax(0,1fr))}}');
  cssRegels.push('@media(max-width:560px){.sb-wrap.sb-raster-dyn{grid-template-columns:1fr}.sb-wrap.sb-rij-dyn{flex-direction:column;align-items:flex-start}}');
  return { bodyHtml, css: cssRegels.join('\n') };
}

export interface StatischeUitvoer {
  bestanden: Record<string, string>;
}

function verzamelElementTekstVoorZoek(lijst: readonly SiteElement[], acc: string[]): void {
  for (const el of lijst) {
    if (el.tekst) acc.push(el.tekst);
    if (el.subtekst) acc.push(el.subtekst);
    if (el.kinderen?.length) verzamelElementTekstVoorZoek(el.kinderen, acc);
  }
}

/** Компілює повний SiteDocument (бренд-CSS, 1cqw, 3 брейкпойнти, 16 категорій, CMS, блог, форми, SEO/GEO/WebMCP, assets/site.js) у статичні файли без inline <script>. */
export function compileerSiteNaarStatisch(
  doc: SiteDocument,
  opties: CompileerOpties = {},
): StatischeUitvoer {
  const basisPad = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const basisUrl = opties.basisUrl ? opties.basisUrl.replace(/\/+$/, '') : '';
  const effBasisUrl = basisUrl ? `${basisUrl}${basisPad}` : `https://tarasevych.com${basisPad || `/s/${doc.site.slug}`}`;
  const mcpBasisUrl = opties.mcpBasisUrl
    ? opties.mcpBasisUrl.replace(/\/+$/, '')
    : (basisUrl || 'https://tarasevych.com');
  const bestanden: Record<string, string> = {};
  const cssDelen = new Set<string>();
  const sitemapUrls: string[] = [];

  const merk = doc.site.merkSysteem ?? maakStandaardMerkSysteem(doc.site.thema);
  const merkCss = genereerMerkCssVariabelen(merk);
  bestanden['assets/brand.css'] = `${merkCss}\n`;
  for (const r of merkCss.split('\n')) {
    if (r.trim()) cssDelen.add(r);
  }
  const animVitrineCss = bouwVitrineAnimatiesCss(doc);
  for (const r of animVitrineCss.split('\n')) {
    if (r.trim()) cssDelen.add(r);
  }

  const heeftBlogOpPagina = doc.paginas.some((p) =>
    p.secties.some((s) => s.kinderen.some((k) => k.variantSoort === 'blog-feed' || k.variantSoort === 'blog-kaart' || k.cmsBinding?.collectieSleutel === 'blog')),
  );
  const ruwePosts = opties.blogBerichten && opties.blogBerichten.length > 0
    ? opties.blogBerichten
    : (opties.gebruikDemoBlogFallback || heeftBlogOpPagina)
      ? demoBlogBerichtenVoorSite(doc.site.id, doc.site.taal)
      : [];
  const pubPosts = ruwePosts.filter((p) => p.status === 'gepubliceerd');
  const blogInstellingen = opties.blogInstellingen ?? STANDAARD_BLOG_INSTELLINGEN;
  const blogReacties = opties.blogReacties ?? [];

  const zoekIndex: Array<{ pad: string; titel: string; beschrijving: string; tekst: string }> = [];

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
      const { bodyHtml, css } = verzamelCssEnRender(
        taalDoc,
        pag,
        taalDoc.site.thema,
        `${basisPad}${taalPrefix}`,
        renderTaal,
        taalDoc.site.slug,
        pubPosts,
        opties,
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
      const brandCssHref = basisPad ? `${basisPad}/assets/brand.css` : `${relPrefix}assets/brand.css`;
      const cssHref = basisPad ? `${basisPad}/assets/site.css` : `${relPrefix}assets/site.css`;
      const jsHref = basisPad ? `${basisPad}/assets/site.js` : `${relPrefix}assets/site.js`;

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

      const html = `<!DOCTYPE html>
<html lang="${escHtml(actTaal)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<!-- sb:seo:begin -->
${seoMeta}
<!-- sb:seo:end -->
<link rel="stylesheet" href="${escHtml(brandCssHref)}" />
<link rel="stylesheet" href="${escHtml(cssHref)}" />
</head>
<body>
<main class="sb-pagina-doek">
${taalBalkHtml}${bodyHtml}
</main>
<script defer src="${escHtml(jsHref)}"></script>
</body>
</html>`;
      bestanden[padNaam] = html;

      if (!pag.seo.noIndex && !pag.is404) {
        const urlPad = pag.isHome || pag.pad === '/' ? `${taalPrefix || '/'}` : `${taalPrefix}${pag.pad}`;
        sitemapUrls.push(`${basisUrl}${basisPad}${urlPad}`);
        const acc: string[] = [];
        for (const s of pag.secties) {
          if (s.naam) acc.push(s.naam);
          verzamelElementTekstVoorZoek(s.kinderen, acc);
        }
        zoekIndex.push({
          pad: basisPad ? `${basisPad}${urlPad === '/' ? '' : urlPad}` : (urlPad || '/'),
          titel: pag.titel || taalDoc.site.titel,
          beschrijving: pag.seo.beschrijving || '',
          tekst: acc.join(' ').replace(/\s+/g, ' ').trim().slice(0, 600),
        });
      }
    }
  }

  // Блог-сторінки (/post/<slug>)
  for (const post of pubPosts) {
    const reactiesVanPost = blogReacties.filter((r) => r.berichtId === post.id);
    const padNaam = `post/${post.slug}/index.html`;
    bestanden[padNaam] = renderBlogPostHtml(doc, post, reactiesVanPost, blogInstellingen, {
      basisPad: basisPad || '',
      basisUrl: basisUrl ? `${basisUrl}${basisPad}` : undefined,
      actieUrlReactie: '/api/vitrine/blog/reactie',
      actieUrlInteractie: '/api/vitrine/blog/interactie',
    });
    zoekIndex.push({
      pad: `${basisPad}/post/${post.slug}`,
      titel: post.titel,
      beschrijving: post.samenvatting,
      tekst: post.samenvatting,
    });
  }

  // Публічні динамічні CMS-сторінки (/<collectie>/<slug>) — підтримка 'iedereen' і 'publiek' з фільтром доступу рядків
  const publiekeCollecties = (opties.cmsCollecties || []).filter((c) => {
    const recht = String(c.rechten?.lezen || '');
    return recht === 'iedereen' || recht === 'publiek';
  });
  for (const col of publiekeCollecties) {
    const gepubliceerdeItems = (opties.cmsItems || []).filter((it) => it.collectieId === col.id && it.status === 'gepubliceerd');
    const colItems = filterCmsItemsOpToegang(gepubliceerdeItems, col.rechten, { ingelogd: false, isEigenaar: false });
    for (const item of colItems) {
      const padNaam = `${col.sleutel}/${item.slug}/index.html`;
      bestanden[padNaam] = renderCmsDetailHtml(doc, col, item, { basisPad });
    }
  }

  bestanden['assets/site.css'] = [...cssDelen].join('\n');
  bestanden['assets/site.js'] = bouwVitrineInteractieJs(doc, basisPad);
  bestanden['assets/zoek-index.json'] = `${JSON.stringify(zoekIndex, null, 2)}\n`;
  bestanden['robots.txt'] = genereerRobotsTxt(doc, effBasisUrl);
  bestanden['sitemap_index.xml'] = genereerSitemapIndexXml(doc, effBasisUrl, pubPosts);
  bestanden['sitemap-paginas.xml'] = genereerPaginasSitemapXml(doc, effBasisUrl);
  bestanden['sitemap-blog.xml'] = genereerBlogSitemapXml(doc, effBasisUrl, pubPosts);
  bestanden['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls.map((u) => `  <url><loc>${escHtml(u || '/')}</loc></url>`).join('\n')}\n</urlset>\n`;
  bestanden['llms.txt'] = genereerLlmsTxt(doc, effBasisUrl, pubPosts);
  bestanden['SKILL.md'] = genereerSiteSkillMd(doc, effBasisUrl, mcpBasisUrl);
  bestanden['.well-known/site-mcp.json'] = `${JSON.stringify(genereerWebMcpManifest(doc, effBasisUrl, mcpBasisUrl), null, 2)}\n`;
  bestanden['rss.xml'] = genereerRssXml(doc, pubPosts, effBasisUrl);
  bestanden['atom.xml'] = genereerAtomXml(doc, pubPosts, effBasisUrl);
  bestanden['project.sitebouwer.json'] = `${JSON.stringify(doc, null, 2)}\n`;

  return { bestanden };
}

/** Пакує статичний сайт і відкритий JSON-проєкт у реальний ZIP-архів (fflate) без жодного коду редактора чи серверних секретів. */
export function maakSiteZip(doc: SiteDocument, opties: CompileerOpties = {}): Uint8Array {
  const { bestanden } = compileerSiteNaarStatisch(doc, opties);
  const entries: Record<string, Uint8Array> = {};
  for (const [pad, inhoud] of Object.entries(bestanden)) {
    entries[pad] = strToU8(inhoud);
  }
  return zipSync(entries, { level: 6 });
}
