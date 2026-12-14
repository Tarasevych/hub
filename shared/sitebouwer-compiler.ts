// SITEBOUWER-005 — детермінований компілятор статичного HTML/CSS, пісочниця віджетів (blob/srcdoc без allow-same-origin),
// рендеринг CMS-репітерів, форм Schemas v4, SVG-роздільників, анімацій, Lightbox, OpenGraph/JSON-LD, багатомовних варіантів
// та експорт у автономний ZIP-архів через fflate (нуль залежності від node:* — працює і в браузері, і на сервері).
import { strToU8, zipSync } from 'fflate';
import {
  renderAanbodKaartHtml,
  type AanbodKaartItem,
} from './sitebouwer-aanbod-model';
import {
  renderCmsRepeaterHtml,
  renderFormulierV4Html,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from './sitebouwer-cms';
import {
  bouwAnimatiesCss,
  bouwLightboxHtmlEnCss,
  bouwSectieVerdelerSvg,
  type AnimatieInstelling,
} from './sitebouwer-animaties';
import {
  bouwTaalWisselaarHtmlEnCss,
  pasTaalVariantToeOpDocument,
  type BezoekerTaal,
} from './sitebouwer-meertalig';
import {
  bouwPaginaSeoMetaHtml,
  type SeoAlternate,
} from './sitebouwer-seo';
import {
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

function cssRegelsVoorEl(klasse: string, el: SiteElement): string[] {
  const lijst: string[] = [];
  const vormCss = (app: BouwerApparaat) => {
    const s = app === 'computer' ? el.stijl : stijlVoorApparaat(el.stijl, app);
    const decls: string[] = [];
    if (s.achtergrond) decls.push(`background:${s.achtergrond}`);
    if (s.verloop) decls.push(`background:${s.verloop}`);
    if (s.tekstKleur) decls.push(`color:${s.tekstKleur}`);
    if (s.randKleur || s.randDiktePx !== undefined) {
      decls.push(`border:${Math.max(0, s.randDiktePx ?? 1)}px solid ${s.randKleur || 'currentColor'}`);
    }
    if (s.straalPx !== undefined) decls.push(`border-radius:${Math.max(0, s.straalPx)}px`);
    if (s.paddingPx !== undefined) decls.push(`padding:${Math.max(0, s.paddingPx)}px`);
    if (s.groottePx !== undefined) decls.push(`font-size:${Math.max(11, s.groottePx)}px`);
    if (s.gewicht !== undefined) decls.push(`font-weight:${s.gewicht}`);
    if (s.regelhoogte !== undefined) decls.push(`line-height:${s.regelhoogte}`);
    if (s.tekstUitlijning) decls.push(`text-align:${s.tekstUitlijning}`);
    if (s.minHoogte !== undefined) decls.push(`min-height:${Math.max(20, s.minHoogte)}px`);
    if (s.hoogte) decls.push(`height:${s.hoogte}`);
    if (s.breedte) decls.push(`width:${s.breedte}`);
    if (s.doorzichtigheid !== undefined) decls.push(`opacity:${s.doorzichtigheid}`);
    if (s.schaduw === 'zacht') decls.push('box-shadow:0 8px 24px rgba(15,23,42,.08)');
    else if (s.schaduw === 'sterk') decls.push('box-shadow:0 16px 40px rgba(15,23,42,.18)');
    return decls.join(';');
  };

  const base = vormCss('computer');
  if (base) lijst.push(`.${klasse}{${base}}`);
  if (el.stijl.hoverAchtergrond || el.stijl.hoverTekstKleur) {
    const h: string[] = [];
    if (el.stijl.hoverAchtergrond) h.push(`background:${el.stijl.hoverAchtergrond}`);
    if (el.stijl.hoverTekstKleur) h.push(`color:${el.stijl.hoverTekstKleur}`);
    lijst.push(`.${klasse}:hover{${h.join(';')}}`);
  }
  if (el.stijl.perApparaat?.tablet) {
    const tab = vormCss('tablet');
    if (tab) lijst.push(`@media(max-width:1099px){.${klasse}{${tab}}}`);
  }
  if (el.stijl.perApparaat?.telefoon) {
    const tel = vormCss('telefoon');
    if (tel) lijst.push(`@media(max-width:700px){.${klasse}{${tel}}}`);
  }
  if (el.stijl.verborgenOp?.includes('tablet')) lijst.push(`@media(min-width:701px) and (max-width:1099px){.${klasse}{display:none}}`);
  if (el.stijl.verborgenOp?.includes('telefoon')) lijst.push(`@media(max-width:700px){.${klasse}{display:none}}`);
  if (el.stijl.verborgenOp?.includes('computer')) lijst.push(`@media(min-width:1100px){.${klasse}{display:none}}`);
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
}

function verzamelCssEnRender(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  basisPad: string,
  taal: BouwerTaal,
  siteSlug: string,
  opties: CompileerOpties,
): { bodyHtml: string; css: string } {
  const cssRegels: string[] = [
    `:root{--sb-bg:${thema.achtergrond};--sb-surf:${thema.oppervlak};--sb-fg:${thema.tekst};--sb-muted:${thema.gedempt};--sb-pri:${thema.primair};--sb-sec:${thema.secundair};--sb-line:${thema.rand};--sb-r:${thema.straalPx}px}`,
    `*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${thema.tekstLettertype};line-height:1.5}`,
    `h1,h2,h3,h4,h5,h6{font-family:${thema.kopLettertype};margin:0}`,
    `.sb-wrap{margin:0 auto;width:100%}.sb-knop{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;transition:background .18s ease,color .18s ease,transform .18s ease}.sb-kaart{display:grid;gap:8px}.sb-menu{display:flex;flex-wrap:wrap;gap:16px}.sb-menu a{color:inherit;text-decoration:none}.sb-menu a:hover{text-decoration:underline}.sb-form{display:grid;gap:12px}.sb-form label{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form input,.sb-form textarea{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-gal{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px}.sb-gal-item{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;background:var(--sb-surf)}`,
    `.sb-zandbak{width:100%;border:0;display:block;min-height:100px}`,
    `.sb-cms-repeater{width:100%;display:grid;gap:16px}.sb-cms-kaart{display:grid;gap:8px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-cms-badge{display:inline-block;justify-self:start;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sb-pri);color:#fff}.sb-cms-prijs{font-size:16px;color:var(--sb-pri)}.sb-cms-link{justify-self:start;color:var(--sb-pri);font-weight:600;text-decoration:none}.sb-cms-tabel{width:100%;border-collapse:collapse}.sb-cms-tabel th,.sb-cms-tabel td{padding:10px 12px;border-bottom:1px solid var(--sb-line);text-align:left}`,
    `.sb-form-v4{display:grid;gap:14px}.sb-form-stap{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;display:grid;gap:12px}.sb-form-veld{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form-veld input,.sb-form-veld textarea,.sb-form-veld select{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-form-groep{border:1px solid var(--sb-line);border-radius:8px;padding:12px;display:grid;gap:8px}.sb-form-optie,.sb-form-gdpr{display:flex;align-items:center;gap:8px;font-weight:500}.sb-form-submit{padding:12px 20px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start}`,
    `.sb-taal-balk{display:flex;justify-content:flex-end;padding:8px 20px;border-bottom:1px solid var(--sb-line);background:var(--sb-surf)}.sb-lb-triggers{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:14px 20px}`,
    `.sb-aanbod-rooster{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;width:100%}.sb-aanbod-kaart{display:grid;gap:10px;padding:18px;border:1px solid var(--sb-line);border-radius:var(--sb-r);background:var(--sb-surf)}.sb-aanbod-kop{display:flex;align-items:center;justify-content:space-between;gap:8px}.sb-aanbod-badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--sb-pri);color:#fff}.sb-aanbod-prijs{font-size:16px;color:var(--sb-pri)}.sb-aanbod-titel{margin:0;font-size:18px}.sb-aanbod-tekst{margin:0;opacity:.85}.sb-aanbod-form{display:grid;gap:8px;position:relative}.sb-aanbod-veld{display:grid;gap:4px;font-size:13px;font-weight:600}.sb-aanbod-veld input{padding:8px 10px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-aanbod-knop{padding:10px 16px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;justify-self:start}`,
  ];

  const animItems: Array<{ selector: string; animatie?: Partial<AnimatieInstelling> | null }> = [];
  let imgIdx = 0;

  const renderEl = (el: SiteElement): string => {
    const kl = `sb-el-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    cssRegels.push(...cssRegelsVoorEl(kl, el));
    if (el.animatie && el.animatie.soort !== 'geen') {
      animItems.push({ selector: `.${kl}`, animatie: el.animatie });
    }

    switch (el.soort) {
      case 'kop': {
        const tag = `h${Math.min(6, Math.max(1, el.niveau ?? 2))}`;
        return `<${tag} class="${kl}">${escHtml(el.tekst || '')}</${tag}>`;
      }
      case 'tekst':
        return `<p class="${kl}">${escHtml(el.tekst || '')}</p>`;
      case 'knop': {
        const href = el.actie?.soort === 'pagina' && el.actie.doel
          ? `${basisPad}${el.actie.doel === '/' ? '' : el.actie.doel}`
          : veiligeHref(el.actie?.doel || '#');
        const ext = el.actie?.nieuwTabblad ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="sb-knop ${kl}" href="${escHtml(href)}"${ext}>${escHtml(el.tekst || (taal === 'uk' ? 'Дія' : 'Actie'))}</a>`;
      }
      case 'afbeelding': {
        const src = veiligeAfbeeldingSrc(el.src);
        if (!src) return `<div class="${kl}" role="img" aria-label="${escHtml(el.alt || 'Afbeelding')}" style="display:flex;align-items:center;justify-content:center;opacity:.65">${escHtml(el.alt || 'Зображення')}</div>`;
        const attr = imgIdx === 0 ? 'fetchpriority="high" decoding="sync"' : 'loading="lazy" decoding="async"';
        imgIdx += 1;
        return `<img class="${kl}" src="${escHtml(src)}" alt="${escHtml(el.alt || '')}" ${attr} style="max-width:100%;object-fit:cover" />`;
      }
      case 'vorm':
        return `<span class="${kl}" style="display:inline-block">${escHtml(el.tekst || '')}</span>`;
      case 'kaart': {
        if (el.aanbodSlug) {
          const aanbodItem = opties.aanbodItems?.find((it) => it.slug === el.aanbodSlug && it.actief !== false);
          if (aanbodItem) {
            return `<div class="${kl}">${renderAanbodKaartHtml(aanbodItem, {
              taal,
              siteSlug,
              actieUrl: opties.actieUrlAanbod ?? '/api/vitrine/aanbod/bestellen',
              bronPad: pagina.pad,
            })}</div>`;
          }
        }
        return `<article class="sb-kaart ${kl}"><h3>${escHtml(el.tekst || '')}</h3>${el.subtekst ? `<p style="margin:0;opacity:.85">${escHtml(el.subtekst)}</p>` : ''}</article>`;
      }
      case 'menu':
        return `<nav class="sb-menu ${kl}" aria-label="${escHtml(el.tekst || 'Navigatie')}">${(el.items || []).map((it) => `<a href="${escHtml(veiligeHref(it.tekst || '#'))}">${escHtml(it.titel)}</a>`).join('')}</nav>`;
      case 'galerij':
        return `<div class="sb-gal ${kl}">${(el.items || []).map((it) => `<article class="sb-gal-item"><strong>${escHtml(it.titel)}</strong>${it.tekst ? `<p style="margin:6px 0 0;opacity:.8">${escHtml(it.tekst)}</p>` : ''}</article>`).join('')}</div>`;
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
      case 'container':
        return `<div class="${kl}" style="display:flex;flex-wrap:wrap;gap:${el.stijl.gapPx ?? 14}px">${(el.kinderen || []).map(renderEl).join('')}</div>`;
      case 'widget-zandbak': {
        const srcdoc = escHtml(bouwZandbakHtml({ id: el.id, html: el.zandbak?.html || '', css: el.zandbak?.css || '', js: el.zandbak?.js || '' }));
        const h = Math.min(1200, Math.max(80, el.zandbak?.hoogtePx ?? 180));
        return `<iframe class="sb-zandbak ${kl}" sandbox="allow-scripts" title="${escHtml(el.naam || 'Widget')}" style="height:${h}px" srcdoc="${srcdoc}"></iframe>`;
      }
      default:
        return `<div class="${kl}" data-soort="${escHtml(el.soort)}"><h3>${escHtml(el.naam || el.tekst || el.soort)}</h3>${el.subtekst ? `<p>${escHtml(el.subtekst)}</p>` : ''}</div>`;
    }
  };

  const renderSectie = (s: SiteSectie): string => {
    const kl = `sb-sec-${s.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    if (s.animatie && s.animatie.soort !== 'geen') {
      animItems.push({ selector: `.${kl}`, animatie: s.animatie });
    }
    const innerDisplay = s.indeling === 'raster'
      ? `display:grid;grid-template-columns:repeat(${Math.max(1, s.kolommen ?? 3)},minmax(0,1fr));gap:${s.gapPx}px`
      : s.indeling === 'rij'
        ? `display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:${s.gapPx}px`
        : s.indeling === 'vrij'
          ? `position:relative;min-height:${s.minHoogtePx}px`
          : `display:flex;flex-direction:column;align-items:flex-start;gap:${s.gapPx}px`;
    const dynCls = s.indeling === 'raster' ? 'sb-raster-dyn' : s.indeling === 'rij' ? 'sb-rij-dyn' : '';
    const borderBottom = s.verdelerOnder === true ? `border-bottom:1px solid ${thema.rand};` : '';
    cssRegels.push(`.${kl}{background:${s.verloop || s.achtergrond};color:${s.tekstKleur || thema.tekst};padding:${s.paddingY}px ${s.paddingX}px;${borderBottom}min-height:${s.minHoogtePx}px}`);
    cssRegels.push(`.${kl}-inner{max-width:${s.maxBreedtePx}px;${innerDisplay}}`);
    const tag = s.semantiek === 'header' || s.semantiek === 'footer' || s.semantiek === 'nav' || s.semantiek === 'aside' ? s.semantiek : 'section';
    const bovenSvg = s.verdelerBoven && s.verdelerBoven.soort !== 'geen' ? bouwSectieVerdelerSvg(s.verdelerBoven) : '';
    const onderSvg = typeof s.verdelerOnder === 'object' && s.verdelerOnder !== null && s.verdelerOnder.soort !== 'geen'
      ? bouwSectieVerdelerSvg(s.verdelerOnder)
      : '';
    return `${bovenSvg}<${tag} class="${kl}"><div class="sb-wrap ${kl}-inner ${dynCls}">${s.kinderen.map(renderEl).join('')}</div></${tag}>${onderSvg}`;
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

  cssRegels.push('@media(max-width:900px){.sb-wrap.sb-raster-dyn{grid-template-columns:repeat(2,minmax(0,1fr))}}');
  cssRegels.push('@media(max-width:640px){.sb-wrap.sb-raster-dyn{grid-template-columns:1fr}.sb-wrap.sb-rij-dyn{flex-direction:column;align-items:flex-start}}');
  return { bodyHtml, css: cssRegels.join('\n') };
}

export interface StatischeUitvoer {
  bestanden: Record<string, string>;
}

/** Компілює повний SiteDocument (разом із CMS, формами, SEO/JSON-LD, Lightbox, анімаціями та мовами) у статичні файли. */
export function compileerSiteNaarStatisch(
  doc: SiteDocument,
  opties: CompileerOpties = {},
): StatischeUitvoer {
  const basisPad = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const basisUrl = opties.basisUrl ? opties.basisUrl.replace(/\/+$/, '') : '';
  const bestanden: Record<string, string> = {};
  const cssDelen = new Set<string>();
  const sitemapUrls: string[] = [];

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
      const { bodyHtml, css } = verzamelCssEnRender(pag, taalDoc.site.thema, `${basisPad}${taalPrefix}`, renderTaal, taalDoc.site.slug, opties);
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

      const html = `<!DOCTYPE html>
<html lang="${escHtml(actTaal)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<!-- sb:seo:begin -->
${seoMeta}
<!-- sb:seo:end -->
<link rel="stylesheet" href="${escHtml(cssHref)}" />
</head>
<body>
<main>
${taalBalkHtml}${bodyHtml}
</main>
</body>
</html>`;
      bestanden[padNaam] = html;
      if (!pag.seo.noIndex && !pag.is404) {
        const urlPad = pag.isHome || pag.pad === '/' ? `${taalPrefix || '/'}` : `${taalPrefix}${pag.pad}`;
        sitemapUrls.push(`${basisUrl}${basisPad}${urlPad}`);
      }
    }
  }

  bestanden['assets/site.css'] = [...cssDelen].join('\n');
  bestanden['robots.txt'] = `User-agent: *\nAllow: /\n`;
  bestanden['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls.map((u) => `  <url><loc>${escHtml(u || '/')}</loc></url>`).join('\n')}\n</urlset>\n`;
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
