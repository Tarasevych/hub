// SITEBOUWER-004 (Етап 4) — відкритий імпорт сайтів і сторінок (ZIP / project.sitebouwer.json / статичний HTML)
// з обов’язковим очищенням небезпечних тегів (<script>, <iframe>, on*=, javascript:, data:text/html).
// Чистий модуль: без node:*, без DOM, сумісний із базовою ES-бібліотекою.
import { strFromU8, unzipSync } from 'fflate';
import {
  SITEBOUWER_BUNDEL_LIMIETEN,
  controleerVeiligZipPad,
  isSiteBouwerBundelZip,
  ontsmetJsonWaarde,
  pakSiteBouwerBundelUit,
  type UitgepakteSiteBundel,
} from './sitebouwer-bundel';
import {
  SITEBOUWER_LIMIETEN,
  SITEBOUWER_SCHEMA,
  SITEBOUWER_SCHEMA_VNEXT,
  maakId,
  normaliseerSlug,
  valideerPagina,
  valideerSiteDocument,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';
import { BRAND_KITS } from './sitebouwer-sjablonen';

export interface ImportResultaat {
  ok: boolean;
  bron: 'json' | 'zip' | 'html';
  doc?: SiteDocument;
  bundel?: UitgepakteSiteBundel;
  isBundel?: boolean;
  waarschuwingen: string[];
  fouten: string[];
}

const MAX_ZIP_BESTANDEN = 80;
const MAX_ZIP_TEKST_BYTES = 10 * 1024 * 1024;

const decodeEntities = (s: string): string =>
  s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });

const stripTags = (html: string): string =>
  decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Видаляє небезпечні конструкції (<script>, <iframe>, <object>, <embed>, on*=, javascript:, data:text/html). */
export function schoonHtmlVanGevaar(html: string): { schoon: string; verwijderd: string[] } {
  const verwijderd: string[] = [];
  let uit = String(html || '');

  const verwijderBlok = (re: RegExp, label: string) => {
    if (re.test(uit)) {
      verwijderd.push(label);
      uit = uit.replace(re, ' ');
    }
  };

  verwijderBlok(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, 'script');
  verwijderBlok(/<script\b[^>]*\/?>/gi, 'script-tag');
  verwijderBlok(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, 'iframe');
  verwijderBlok(/<iframe\b[^>]*\/?>/gi, 'iframe-tag');
  verwijderBlok(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, 'object');
  verwijderBlok(/<embed\b[^>]*\/?>/gi, 'embed');
  verwijderBlok(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, 'style');
  verwijderBlok(/<!--[\s\S]*?-->/g, 'comment');

  if (/(?:^|[\s"'/])on[a-z]+\s*=/i.test(uit)) {
    verwijderd.push('on*-event');
    uit = uit.replace(/(\s|["'])on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  }

  if (/(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i.test(uit)) {
    verwijderd.push('gevaarlijke-url');
    uit = uit
      .replace(/(href|src)\s*=\s*"\s*(?:javascript|vbscript)\s*:[^"]*"/gi, '$1="#"')
      .replace(/(href|src)\s*=\s*'\s*(?:javascript|vbscript)\s*:[^']*'/gi, "$1='#'")
      .replace(/(href|src)\s*=\s*"\s*data\s*:\s*text\/html[^"]*"/gi, '$1="#"')
      .replace(/(href|src)\s*=\s*'\s*data\s*:\s*text\/html[^']*'/gi, "$1='#'");
  }

  return { schoon: uit, verwijderd };
}

function haalAttr(attrs: string, naam: string): string {
  const re = new RegExp(`\\b${naam}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrs);
  if (!m) return '';
  return decodeEntities(m[1] ?? m[2] ?? m[3] ?? '').trim();
}

function extraheerElementenUitBlok(blokHtml: string, thema: SiteThemaTokens, waarschuwingen: string[]): SiteElement[] {
  const elementen: SiteElement[] = [];
  const tokenRe = /<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>|<(p|blockquote|li)\b[^>]*>([\s\S]*?)<\/\3>|<a\b([^>]*)>([\s\S]*?)<\/a>|<img\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(blokHtml)) !== null) {
    if (elementen.length >= 60) break;

    if (match[1]) {
      const niveau = Math.min(6, Math.max(1, Number(match[1].slice(1)) || 2)) as 1 | 2 | 3 | 4 | 5 | 6;
      const tekst = stripTags(match[2]).slice(0, SITEBOUWER_LIMIETEN.maxTekstLengte);
      if (tekst) {
        elementen.push({
          id: maakId('el'),
          soort: 'kop',
          niveau,
          tekst,
          stijl: {
            groottePx: niveau === 1 ? 40 : niveau === 2 ? 30 : 22,
            gewicht: niveau <= 2 ? 700 : 600,
            tekstKleur: thema.tekst,
          },
        });
      }
    } else if (match[3]) {
      const tekst = stripTags(match[4]).slice(0, SITEBOUWER_LIMIETEN.maxTekstLengte);
      if (tekst) {
        elementen.push({
          id: maakId('el'),
          soort: 'tekst',
          tekst,
          stijl: { groottePx: 16, regelhoogte: 1.6, tekstKleur: thema.gedempt },
        });
      }
    } else if (match[5] !== undefined) {
      const attrs = match[5];
      const ruwHref = haalAttr(attrs, 'href');
      const veilig = veiligeHref(ruwHref);
      if (ruwHref && veilig === '#' && !ruwHref.startsWith('#')) {
        waarschuwingen.push(`STRIPPED_LINK:${ruwHref.slice(0, 60)}`);
      }
      const tekst = stripTags(match[6]).slice(0, 140) || 'Link';
      elementen.push({
        id: maakId('el'),
        soort: 'knop',
        tekst,
        actie: {
          soort: veilig.startsWith('#') ? 'anker' : veilig.startsWith('/') ? 'pagina' : 'url',
          doel: veilig,
        },
        stijl: {
          achtergrond: thema.primair,
          tekstKleur: '#ffffff',
          straalPx: thema.straalPx,
          paddingPx: 12,
          minHoogte: 44,
          gewicht: 600,
        },
      });
    } else if (match[7] !== undefined) {
      const attrs = match[7];
      const ruwSrc = haalAttr(attrs, 'src');
      const veiligSrc = veiligeAfbeeldingSrc(ruwSrc);
      const alt = haalAttr(attrs, 'alt').slice(0, 300);
      if (ruwSrc && !veiligSrc) {
        waarschuwingen.push(`STRIPPED_IMG:${ruwSrc.slice(0, 60)}`);
      }
      elementen.push({
        id: maakId('el'),
        soort: 'afbeelding',
        src: veiligSrc,
        alt,
        stijl: {
          achtergrond: thema.oppervlak,
          straalPx: thema.straalPx,
          hoogte: '220px',
        },
      });
    }
  }

  return elementen;
}

interface GeextraheerdBlok {
  tag: string;
  innerHtml: string;
}

function extraheerTopLevelSecties(kernHtml: string): GeextraheerdBlok[] {
  const tagRe = /<(\/?)(header|main|section|article|aside|footer|nav)\b([^>]*)>/gi;
  const blokken: GeextraheerdBlok[] = [];
  const stack: string[] = [];
  let currentTag = '';
  let innerStart = -1;
  let m: RegExpExecArray | null;

  const duwBlok = (tag: string, innerHtml: string) => {
    if (tag === 'main' && /<(?:header|section|article|aside|footer|nav)\b/i.test(innerHtml)) {
      const genest = extraheerTopLevelSecties(innerHtml);
      if (genest.length) {
        blokken.push(...genest);
        return;
      }
    }
    blokken.push({ tag, innerHtml });
  };

  while ((m = tagRe.exec(kernHtml)) !== null) {
    const isSluit = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrs = m[3] || '';
    if (!isSluit && /\/\s*$/.test(attrs)) continue;

    if (!isSluit) {
      stack.push(tag);
      if (stack.length === 1) {
        currentTag = tag;
        innerStart = m.index + m[0].length;
      }
    } else if (stack.length > 0) {
      let gevonden = -1;
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i] === tag) {
          gevonden = i;
          break;
        }
      }
      if (gevonden >= 0) {
        stack.length = gevonden;
        if (stack.length === 0 && innerStart >= 0) {
          duwBlok(currentTag, kernHtml.slice(innerStart, m.index));
          innerStart = -1;
          currentTag = '';
        }
      }
    }
  }

  if (stack.length > 0 && innerStart >= 0 && currentTag) {
    duwBlok(currentTag, kernHtml.slice(innerStart));
  }
  return blokken;
}

/** Перетворює довільний статичний HTML на безпечну валідовану SitePagina без <script>, on*= та небезпечних URL. */
export function importeerSchoneHtmlNaarPagina(
  html: string,
  opties: { pad?: string; titel?: string; taal?: BouwerTaal; thema?: SiteThemaTokens; isHome?: boolean; volgorde?: number } = {},
): { pagina: SitePagina; waarschuwingen: string[] } {
  const thema = opties.thema ?? BRAND_KITS[0];
  const taal = opties.taal ?? 'uk';
  const { schoon, verwijderd } = schoonHtmlVanGevaar(html);
  const waarschuwingen = verwijderd.map((v) => `STRIPPED:${v}`);

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(schoon);
  const descMatch = /<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i.exec(schoon);
  const metaDesc = descMatch ? haalAttr(descMatch[0], 'content') : '';
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(schoon);
  const kernHtml = bodyMatch ? bodyMatch[1] : schoon;

  const secties: SiteSectie[] = [];
  for (const blok of extraheerTopLevelSecties(kernHtml)) {
    if (secties.length >= SITEBOUWER_LIMIETEN.maxSectiesPerPagina) break;
    const tag = blok.tag;
    const semantiek: SiteSectie['semantiek'] =
      tag === 'header' || tag === 'footer' || tag === 'nav' || tag === 'aside' || tag === 'main'
        ? tag
        : 'section';
    const kinderen = extraheerElementenUitBlok(blok.innerHtml, thema, waarschuwingen);
    if (!kinderen.length) continue;
    secties.push({
      id: maakId('sec'),
      naam: semantiek === 'header' ? (taal === 'uk' ? 'Шапка' : 'Kopbalk') : semantiek === 'footer' ? (taal === 'uk' ? 'Футер' : 'Voettekst') : `${taal === 'uk' ? 'Секція' : 'Sectie'} ${secties.length + 1}`,
      semantiek,
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 160,
      paddingY: 36,
      paddingX: 24,
      gapPx: 16,
      achtergrond: secties.length % 2 === 0 ? thema.achtergrond : thema.oppervlak,
      tekstKleur: thema.tekst,
      kinderen,
    });
  }

  if (!secties.length) {
    const kinderen = extraheerElementenUitBlok(kernHtml, thema, waarschuwingen);
    if (!kinderen.length) {
      const losseTekst = stripTags(kernHtml).slice(0, SITEBOUWER_LIMIETEN.maxTekstLengte);
      if (losseTekst) {
        kinderen.push({
          id: maakId('el'),
          soort: 'tekst',
          tekst: losseTekst,
          stijl: { groottePx: 16, tekstKleur: thema.tekst },
        });
      }
    }
    secties.push({
      id: maakId('sec'),
      naam: taal === 'uk' ? 'Імпортована секція' : 'Geïmporteerde sectie',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 180,
      paddingY: 40,
      paddingX: 24,
      gapPx: 16,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen,
    });
  }

  const padDelen = String(opties.pad || '/')
    .toLowerCase()
    .split('/')
    .map((d) => d.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48))
    .filter(Boolean);
  const pad = padDelen.length ? `/${padDelen.join('/')}` : '/';
  const pagTitel = (opties.titel || (titleMatch ? stripTags(titleMatch[1]) : '') || (taal === 'uk' ? 'Імпортована сторінка' : 'Geïmporteerde pagina')).slice(0, 140);

  const pagina: SitePagina = {
    id: maakId('pag'),
    pad,
    titel: pagTitel,
    volgorde: opties.volgorde ?? 0,
    isHome: opties.isHome ?? pad === '/',
    seo: {
      titel: pagTitel,
      beschrijving: metaDesc.slice(0, 320),
    },
    secties,
    versie: 1,
  };

  return { pagina, waarschuwingen };
}

function saneerElementVoorImport(el: SiteElement, waarschuwingen: string[]): SiteElement {
  let actie = el.actie;
  if (actie?.soort === 'url' && actie.doel) {
    const veilig = veiligeHref(actie.doel);
    if (veilig !== actie.doel.trim()) {
      waarschuwingen.push(`SANITIZED_URL:${el.id}`);
      actie = { ...actie, doel: veilig };
    }
  }
  let src = el.src;
  if (el.soort === 'afbeelding' && src) {
    const veilig = veiligeAfbeeldingSrc(src);
    if (!veilig) {
      waarschuwingen.push(`SANITIZED_IMG:${el.id}`);
      src = '';
    } else {
      src = veilig;
    }
  }
  const items = Array.isArray(el.items)
    ? el.items.map((it) => {
        let nextTekst = it.tekst;
        if (el.soort === 'menu' && typeof nextTekst === 'string') {
          const veilig = veiligeHref(nextTekst);
          if (veilig !== nextTekst.trim()) {
            waarschuwingen.push(`SANITIZED_MENU_URL:${el.id}`);
          }
          nextTekst = veilig;
        } else if (typeof nextTekst === 'string') {
          nextTekst = nextTekst.slice(0, 600);
        }
        let nextItemSrc = it.src;
        if (typeof nextItemSrc === 'string' && nextItemSrc) {
          const veilig = veiligeAfbeeldingSrc(nextItemSrc);
          if (!veilig) {
            waarschuwingen.push(`SANITIZED_ITEM_IMG:${el.id}`);
            nextItemSrc = '';
          } else {
            nextItemSrc = veilig;
          }
        }
        return {
          ...it,
          titel: String(it.titel || '').slice(0, 200),
          ...(nextTekst !== undefined ? { tekst: nextTekst } : {}),
          ...(nextItemSrc !== undefined ? { src: nextItemSrc } : {}),
        };
      })
    : undefined;
  return {
    ...el,
    id: el.id || maakId('el'),
    tekst: el.tekst ? el.tekst.slice(0, SITEBOUWER_LIMIETEN.maxTekstLengte) : el.tekst,
    ...(actie ? { actie } : {}),
    ...(src !== undefined ? { src } : {}),
    ...(items ? { items } : {}),
    ...(el.kinderen ? { kinderen: el.kinderen.map((k) => saneerElementVoorImport(k, waarschuwingen)) } : {}),
  };
}

/** Відновлює та валідує повний SiteDocument із відкритого JSON-файлу `project.sitebouwer.json` (v1 або v2). */
export function importeerSiteUitJson(rawJson: string | unknown): ImportResultaat {
  const waarschuwingen: string[] = [];
  let parsed: unknown = rawJson;
  if (typeof rawJson === 'string') {
    try {
      parsed = JSON.parse(rawJson, (sleutel, waarde) => (
        sleutel === '__proto__' || sleutel === 'constructor' || sleutel === 'prototype' ? undefined : waarde
      ));
    } catch {
      return { ok: false, bron: 'json', waarschuwingen, fouten: ['JSON_ONGELDIG'] };
    }
  }
  parsed = ontsmetJsonWaarde(parsed);
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, bron: 'json', waarschuwingen, fouten: ['DOCUMENT_ONGELDIG'] };
  }
  const obj = parsed as Partial<SiteDocument>;
  if ((obj.schema !== SITEBOUWER_SCHEMA && obj.schema !== SITEBOUWER_SCHEMA_VNEXT) || !obj.site || !Array.isArray(obj.paginas)) {
    return { ok: false, bron: 'json', waarschuwingen, fouten: ['SCHEMA_OF_STRUCTUUR_ONGELDIG'] };
  }

  const gesaneerd: SiteDocument = {
    schema: obj.schema === SITEBOUWER_SCHEMA_VNEXT ? SITEBOUWER_SCHEMA_VNEXT : SITEBOUWER_SCHEMA,
    site: {
      id: String(obj.site.id || maakId('site')),
      slug: normaliseerSlug(String(obj.site.slug || obj.site.titel || 'geimporteerd')),
      titel: String(obj.site.titel || 'Geïmporteerde site').trim().slice(0, 180) || 'Site',
      beschrijving: String(obj.site.beschrijving || '').slice(0, 400),
      taal: obj.site.taal === 'nl' ? 'nl' : 'uk',
      status: 'concept',
      thema: obj.site.thema && typeof obj.site.thema === 'object' ? obj.site.thema : BRAND_KITS[0],
      ...(obj.site.merkSysteem && typeof obj.site.merkSysteem === 'object' ? { merkSysteem: obj.site.merkSysteem } : {}),
      versie: 1,
    },
    paginas: obj.paginas.map((p, idx) => ({
      id: String(p.id || maakId('pag')),
      pad: String(p.pad || (idx === 0 ? '/' : `/pagina-${idx + 1}`)),
      titel: String(p.titel || `Pagina ${idx + 1}`).slice(0, 180),
      volgorde: typeof p.volgorde === 'number' ? p.volgorde : idx,
      isHome: Boolean(p.isHome || p.pad === '/'),
      is404: Boolean(p.is404),
      seo: p.seo && typeof p.seo === 'object' ? p.seo : { titel: String(p.titel || ''), beschrijving: '' },
      ...(p.seoUitgebreid && typeof p.seoUitgebreid === 'object' ? { seoUitgebreid: p.seoUitgebreid } : {}),
      ...(Array.isArray(p.lightboxen) ? { lightboxen: p.lightboxen } : {}),
      ...(p.toegang && typeof p.toegang === 'object' ? { toegang: p.toegang } : {}),
      secties: Array.isArray(p.secties)
        ? p.secties.map((s) => ({
            ...s,
            id: String(s.id || maakId('sec')),
            kinderen: Array.isArray(s.kinderen) ? s.kinderen.map((el) => saneerElementVoorImport(el, waarschuwingen)) : [],
          }))
        : [],
      versie: 1,
    })),
    ...(obj.talen && typeof obj.talen === 'object' ? { talen: obj.talen } : {}),
  };

  if (gesaneerd.paginas.length > 0 && !gesaneerd.paginas.some((p) => p.isHome)) {
    gesaneerd.paginas[0].isHome = true;
  }

  const check = valideerSiteDocument(gesaneerd);
  if (!check.ok) {
    return { ok: false, bron: 'json', waarschuwingen, fouten: check.fouten };
  }
  return { ok: true, bron: 'json', doc: gesaneerd, waarschuwingen, fouten: [] };
}

function padVanZipHtmlNaam(naam: string): string {
  const norm = naam.replace(/\\/g, '/').replace(/^\/+/, '');
  const zonderRoot = norm.replace(/^[^/]+\/(?=index\.html$)/i, '');
  if (/^index\.html?$/i.test(zonderRoot) || /^index\.html?$/i.test(norm)) return '/';
  const zonderExt = norm.replace(/\/index\.html?$/i, '').replace(/\.html?$/i, '');
  const delen = zonderExt
    .split('/')
    .filter(Boolean)
    .map((d) => d.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .slice(0, 2);
  return delen.length ? `/${delen.join('/')}` : '/';
}

/** Імпортує сайт із ZIP-архіву (`.sitebouwer-bundel.zip`, `project.sitebouwer.json` або набір статичних HTML-сторінок) через fflate. */
export function importeerSiteUitZip(
  zipBytes: Uint8Array,
  opties: { standaardTitel?: string; taal?: BouwerTaal } = {},
): ImportResultaat {
  const waarschuwingen: string[] = [];
  if (!(zipBytes instanceof Uint8Array) || zipBytes.byteLength === 0) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['ZIP_LEEG'] };
  }
  if (zipBytes.byteLength > SITEBOUWER_BUNDEL_LIMIETEN.maxArchiefBytes) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['ZIP_TE_GROOT'] };
  }

  if (isSiteBouwerBundelZip(zipBytes)) {
    const bundel = pakSiteBouwerBundelUit(zipBytes);
    if (!bundel.ok || !bundel.doc) {
      return {
        ok: false,
        bron: 'zip',
        isBundel: true,
        bundel,
        waarschuwingen: bundel.waarschuwingen,
        fouten: bundel.fouten,
      };
    }
    return {
      ok: true,
      bron: 'zip',
      isBundel: true,
      doc: bundel.doc,
      bundel,
      waarschuwingen: bundel.waarschuwingen,
      fouten: [],
    };
  }

  let uitgepakt: Record<string, Uint8Array>;
  try {
    uitgepakt = unzipSync(zipBytes);
  } catch {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['ZIP_ONGELDIG'] };
  }

  const namen = Object.keys(uitgepakt);
  if (namen.length === 0) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['ZIP_LEEG'] };
  }
  if (namen.length > MAX_ZIP_BESTANDEN) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['ZIP_TE_VEEL_BESTANDEN'] };
  }

  let totaalBytes = 0;
  for (const n of namen) {
    const padCheck = controleerVeiligZipPad(n);
    if (!padCheck.ok) {
      return { ok: false, bron: 'zip', waarschuwingen, fouten: [`ZIP_ONVEILIG_PAD:${padCheck.reden}`] };
    }
    totaalBytes += uitgepakt[n]?.byteLength ?? 0;
    if (totaalBytes > MAX_ZIP_TEKST_BYTES) {
      return { ok: false, bron: 'zip', waarschuwingen, fouten: ['ZIP_TE_GROOT'] };
    }
  }

  const projectSleutel = namen.find((n) => !n.includes('__MACOSX') && /(?:^|\/)project\.sitebouwer\.json$/i.test(n));
  if (projectSleutel) {
    const jsonTekst = strFromU8(uitgepakt[projectSleutel]);
    const res = importeerSiteUitJson(jsonTekst);
    return { ...res, bron: 'zip' };
  }

  const htmlNamen = namen
    .filter((n) => /\.html?$/i.test(n) && !n.includes('__MACOSX'))
    .sort((a, b) => {
      const aHome = /(?:^|\/)index\.html?$/i.test(a) ? 0 : 1;
      const bHome = /(?:^|\/)index\.html?$/i.test(b) ? 0 : 1;
      return aHome - bHome || a.localeCompare(b);
    })
    .slice(0, SITEBOUWER_LIMIETEN.maxPaginasPerSite);

  if (!htmlNamen.length) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['GEEN_HTML_OF_PROJECT_JSON'] };
  }

  const taal = opties.taal ?? 'uk';
  const thema = BRAND_KITS[0];
  const paginas: SitePagina[] = [];
  const gezienePaden = new Set<string>();

  for (const naam of htmlNamen) {
    const html = strFromU8(uitgepakt[naam]);
    let pad = padVanZipHtmlNaam(naam);
    if (gezienePaden.has(pad)) {
      pad = `/pagina-${paginas.length + 1}`;
    }
    gezienePaden.add(pad);
    const { pagina, waarschuwingen: pagWaarsch } = importeerSchoneHtmlNaarPagina(html, {
      pad,
      taal,
      thema,
      isHome: pad === '/' || paginas.length === 0,
      volgorde: paginas.length,
    });
    const pCheck = valideerPagina(pagina);
    if (pCheck.ok) {
      paginas.push(pagina);
      waarschuwingen.push(...pagWaarsch);
    } else {
      waarschuwingen.push(`PAGINA_OVERGESLAGEN:${naam}`);
    }
  }

  if (!paginas.length) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: ['GEEN_GELDIGE_PAGINAS_IN_ZIP'] };
  }
  if (!paginas.some((p) => p.isHome)) paginas[0].isHome = true;

  const titel = (opties.standaardTitel || paginas[0].titel || 'Імпортований сайт').slice(0, 180);
  const doc: SiteDocument = {
    schema: SITEBOUWER_SCHEMA,
    site: {
      id: maakId('site'),
      slug: normaliseerSlug(titel),
      titel,
      beschrijving: paginas[0].seo.beschrijving || '',
      taal,
      status: 'concept',
      thema,
      versie: 1,
    },
    paginas,
  };

  const docCheck = valideerSiteDocument(doc);
  if (!docCheck.ok) {
    return { ok: false, bron: 'zip', waarschuwingen, fouten: docCheck.fouten };
  }
  return { ok: true, bron: 'zip', doc, waarschuwingen, fouten: [] };
}
