// SITEBOUWER-001 — детермінований компілятор статичного HTML/CSS, пісочниця віджетів (blob/srcdoc без allow-same-origin)
// та експорт у автономний ZIP-архів через fflate (нуль залежності від node:* — працює і в браузері, і на сервері).
import { strToU8, zipSync } from 'fflate';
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

function verzamelCssEnRender(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  basisPad: string,
  taal: BouwerTaal,
): { bodyHtml: string; css: string } {
  const cssRegels: string[] = [
    `:root{--sb-bg:${thema.achtergrond};--sb-surf:${thema.oppervlak};--sb-fg:${thema.tekst};--sb-muted:${thema.gedempt};--sb-pri:${thema.primair};--sb-sec:${thema.secundair};--sb-line:${thema.rand};--sb-r:${thema.straalPx}px}`,
    `*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${thema.tekstLettertype};line-height:1.5}`,
    `h1,h2,h3,h4,h5,h6{font-family:${thema.kopLettertype};margin:0}`,
    `.sb-wrap{margin:0 auto;width:100%}.sb-knop{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;transition:background .18s ease,color .18s ease,transform .18s ease}.sb-kaart{display:grid;gap:8px}.sb-menu{display:flex;flex-wrap:wrap;gap:16px}.sb-menu a{color:inherit;text-decoration:none}.sb-menu a:hover{text-decoration:underline}.sb-form{display:grid;gap:12px}.sb-form label{display:grid;gap:6px;font-size:14px;font-weight:600}.sb-form input,.sb-form textarea{padding:10px 12px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}.sb-gal{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px}.sb-gal-item{border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:16px;background:var(--sb-surf)}`,
    `.sb-zandbak{width:100%;border:0;display:block;min-height:100px}`,
  ];

  let imgIdx = 0;

  const renderEl = (el: SiteElement): string => {
    const kl = `sb-el-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    cssRegels.push(...cssRegelsVoorEl(kl, el));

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
        const attr = imgIdx === 0 ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
        imgIdx += 1;
        return `<img class="${kl}" src="${escHtml(src)}" alt="${escHtml(el.alt || '')}" ${attr} style="max-width:100%;object-fit:cover" />`;
      }
      case 'vorm':
        return `<span class="${kl}" style="display:inline-block">${escHtml(el.tekst || '')}</span>`;
      case 'kaart':
        return `<article class="sb-kaart ${kl}"><h3>${escHtml(el.tekst || '')}</h3>${el.subtekst ? `<p style="margin:0;opacity:.85">${escHtml(el.subtekst)}</p>` : ''}</article>`;
      case 'menu':
        return `<nav class="sb-menu ${kl}" aria-label="${escHtml(el.tekst || 'Navigatie')}">${(el.items || []).map((it) => `<a href="${escHtml(veiligeHref(it.tekst || '#'))}">${escHtml(it.titel)}</a>`).join('')}</nav>`;
      case 'galerij':
        return `<div class="sb-gal ${kl}">${(el.items || []).map((it) => `<article class="sb-gal-item"><strong>${escHtml(it.titel)}</strong>${it.tekst ? `<p style="margin:6px 0 0;opacity:.8">${escHtml(it.tekst)}</p>` : ''}</article>`).join('')}</div>`;
      case 'formulier':
        return `<form class="sb-form ${kl}" onsubmit="return false"><strong style="font-size:18px">${escHtml(el.tekst || '')}</strong>${(el.velden || []).map((v) => `<label>${escHtml(v.label)}${v.type === 'textarea' ? '<textarea rows="3"></textarea>' : `<input type="${escHtml(v.type)}" ${v.verplicht ? 'required' : ''} />`}</label>`).join('')}<button type="submit" class="sb-knop" style="padding:12px 18px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600">${escHtml(el.subtekst || (taal === 'uk' ? 'Надіслати' : 'Verzenden'))}</button></form>`;
      case 'container':
        return `<div class="${kl}" style="display:flex;flex-wrap:wrap;gap:${el.stijl.gapPx ?? 14}px">${(el.kinderen || []).map(renderEl).join('')}</div>`;
      case 'widget-zandbak': {
        const srcdoc = escHtml(bouwZandbakHtml({ id: el.id, html: el.zandbak?.html || '', css: el.zandbak?.css || '', js: el.zandbak?.js || '' }));
        const h = Math.min(1200, Math.max(80, el.zandbak?.hoogtePx ?? 180));
        return `<iframe class="sb-zandbak ${kl}" sandbox="allow-scripts" title="${escHtml(el.naam || 'Widget')}" style="height:${h}px" srcdoc="${srcdoc}"></iframe>`;
      }
    }
  };

  const renderSectie = (s: SiteSectie): string => {
    const kl = `sb-sec-${s.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const innerDisplay = s.indeling === 'raster'
      ? `display:grid;grid-template-columns:repeat(${Math.max(1, s.kolommen ?? 3)},minmax(0,1fr));gap:${s.gapPx}px`
      : s.indeling === 'rij'
        ? `display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:${s.gapPx}px`
        : s.indeling === 'vrij'
          ? `position:relative;min-height:${s.minHoogtePx}px`
          : `display:flex;flex-direction:column;align-items:flex-start;gap:${s.gapPx}px`;
    const dynCls = s.indeling === 'raster' ? 'sb-raster-dyn' : s.indeling === 'rij' ? 'sb-rij-dyn' : '';
    cssRegels.push(`.${kl}{background:${s.verloop || s.achtergrond};color:${s.tekstKleur || thema.tekst};padding:${s.paddingY}px ${s.paddingX}px;${s.verdelerOnder ? `border-bottom:1px solid ${thema.rand};` : ''}min-height:${s.minHoogtePx}px}`);
    cssRegels.push(`.${kl}-inner{max-width:${s.maxBreedtePx}px;${innerDisplay}}`);
    const tag = s.semantiek === 'header' || s.semantiek === 'footer' || s.semantiek === 'nav' || s.semantiek === 'aside' ? s.semantiek : 'section';
    return `<${tag} class="${kl}"><div class="sb-wrap ${kl}-inner ${dynCls}">${s.kinderen.map(renderEl).join('')}</div></${tag}>`;
  };

  const bodyHtml = pagina.secties.map(renderSectie).join('\n');
  cssRegels.push('@media(max-width:900px){.sb-wrap.sb-raster-dyn{grid-template-columns:repeat(2,minmax(0,1fr))}}');
  cssRegels.push('@media(max-width:640px){.sb-wrap.sb-raster-dyn{grid-template-columns:1fr}.sb-wrap.sb-rij-dyn{flex-direction:column;align-items:flex-start}}');
  return { bodyHtml, css: cssRegels.join('\n') };
}

export interface StatischeUitvoer {
  bestanden: Record<string, string>;
}

/** Компілює повний SiteDocument у автономний набір статичних HTML/CSS/XML/JSON файлів. */
export function compileerSiteNaarStatisch(
  doc: SiteDocument,
  opties: { basisPad?: string } = {},
): StatischeUitvoer {
  const basisPad = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const bestanden: Record<string, string> = {};
  const cssDelen = new Set<string>();
  const sitemapUrls: string[] = [];

  for (const pag of doc.paginas) {
    const { bodyHtml, css } = verzamelCssEnRender(pag, doc.site.thema, basisPad, doc.site.taal);
    for (const r of css.split('\n')) cssDelen.add(r);
    const padNaam = pag.isHome || pag.pad === '/' ? 'index.html' : `${pag.pad.replace(/^\/+/, '')}/index.html`;
    const cssHref = basisPad ? `${basisPad}/assets/site.css` : (pag.isHome || pag.pad === '/' ? 'assets/site.css' : '../assets/site.css');
    const html = `<!DOCTYPE html>
<html lang="${doc.site.taal}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(pag.seo.titel || pag.titel || doc.site.titel)}</title>
<meta name="description" content="${escHtml(pag.seo.beschrijving || doc.site.beschrijving)}" />
<link rel="stylesheet" href="${escHtml(cssHref)}" />
</head>
<body>
<main>
${bodyHtml}
</main>
</body>
</html>`;
    bestanden[padNaam] = html;
    sitemapUrls.push(`${basisPad}${pag.pad}`);
  }

  bestanden['assets/site.css'] = [...cssDelen].join('\n');
  bestanden['robots.txt'] = `User-agent: *\nAllow: /\n`;
  bestanden['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls.map((u) => `  <url><loc>${escHtml(u || '/')}</loc></url>`).join('\n')}\n</urlset>\n`;
  bestanden['project.sitebouwer.json'] = `${JSON.stringify(doc, null, 2)}\n`;

  return { bestanden };
}

/** Пакує статичний сайт і відкритий JSON-проєкт у реальний ZIP-архів (fflate) без жодних серверних секретів. */
export function maakSiteZip(doc: SiteDocument): Uint8Array {
  const { bestanden } = compileerSiteNaarStatisch(doc);
  const entries: Record<string, Uint8Array> = {};
  for (const [pad, inhoud] of Object.entries(bestanden)) {
    entries[pad] = strToU8(inhoud);
  }
  return zipSync(entries, { level: 6 });
}
