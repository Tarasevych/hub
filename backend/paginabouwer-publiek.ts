// Paginabouwer — publieke paginarenderer (/p/:slug, /p/:slug/:blad, /p/:slug/sitemap.xml),
// zandbak-hydratatiescript (/p/:slug/zandbak.js), formulierontvanger en actieve eigen-domeinhaak.

import { SERVICE_HOSTS } from './deployment-identiteit';
import { journaalSchrijf } from './beheer-journaal';
import { PAGINABOUWER_LIMIETEN, schoonTekst } from '../shared/paginabouwer-model';
import {
  ZANDBAK_HULP_SCRIPT,
  compileerBladCss,
  compileerBladNaarHtml,
  escapeHtml,
} from '../shared/paginabouwer-uitvoer';
import type { BouwerTaal } from '../shared/paginabouwer-sjablonen';
import {
  actiefEigenDomeinVoorSlug,
  leesPubliekeSiteOpDomein,
  leesPubliekeSiteOpSlug,
  slaPubliekeInzendingOp,
  type PubliekeSite,
} from './paginabouwer-opslag';

export const PUBLIEK_CSP =
  "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: https:; frame-src blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export interface PubliekAntwoord {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface PubliekInvoer {
  pathname: string;
  method: string;
  host?: string;
  rawBody?: string;
  contentType?: string;
  origin?: string;
  referer?: string;
  ip?: string;
}

export interface PubliekDeps {
  leesOpSlug?: typeof leesPubliekeSiteOpSlug;
  leesOpDomein?: typeof leesPubliekeSiteOpDomein;
  actiefDomein?: typeof actiefEigenDomeinVoorSlug;
  slaInzendingOp?: typeof slaPubliekeInzendingOp;
  audit?: typeof journaalSchrijf;
}

const APP_HOST_SET = new Set<string>(Object.values(SERVICE_HOSTS));
const LOOPBACK_HOSTS = new Set<string>(['127.0.0.1', 'localhost', '[::1]']);

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function htmlAntwoord(body: string, status = 200): PubliekAntwoord {
  return {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': PUBLIEK_CSP,
      'Cache-Control': status === 200 ? 'public, max-age=30' : 'no-store',
    },
    body,
  };
}

function tekstAntwoord(body: string, status = 404, contentType = 'text/plain; charset=utf-8'): PubliekAntwoord {
  return {
    status,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    },
    body,
  };
}

function jsonAntwoord(data: unknown, status = 200): PubliekAntwoord {
  return {
    status,
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  };
}

function isToegestanePubliekeOrigin(invoer: {
  origin?: string;
  referer?: string;
  host?: string;
  actiefEigenDomein: string | null;
}): boolean {
  let kandidaat = String(invoer.origin || '').trim();
  if (!kandidaat && invoer.referer) {
    try {
      kandidaat = new URL(String(invoer.referer)).origin;
    } catch {
      kandidaat = '';
    }
  }
  if (!kandidaat) return false;
  let parsed: URL;
  try {
    parsed = new URL(kandidaat);
  } catch {
    return false;
  }
  const origHost = parsed.hostname.toLowerCase();
  const reqHost = String(invoer.host || '').toLowerCase().replace(/:\d+$/, '');

  if (parsed.protocol === 'https:') {
    if (APP_HOST_SET.has(origHost)) return true;
    if (invoer.actiefEigenDomein && origHost === invoer.actiefEigenDomein) return true;
    return false;
  }

  if (
    parsed.protocol === 'http:' &&
    process.env.NODE_ENV !== 'production' &&
    LOOPBACK_HOSTS.has(origHost) &&
    LOOPBACK_HOSTS.has(reqHost)
  ) {
    return true;
  }

  return false;
}

function renderSiteSitemap(site: PubliekeSite, basisUrl: string): string {
  const schoonBasis = basisUrl.replace(/\/+$/, '');
  const urls = site.bladen.map((b) => {
    const loc = b.isStartpagina ? schoonBasis : `${schoonBasis}/${b.padSlug}`;
    return `  <url><loc>${escapeHtml(loc)}</loc></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

function veiligDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

type CompileerBladCssFn = (
  boom: PubliekeSite['bladen'][number]['boom'],
  thema: PubliekeSite['thema'],
  opties?: { bladSlug?: string; zonderBasis?: boolean },
) => string;

function renderSiteCss(site: PubliekeSite): string {
  const compileerCss: CompileerBladCssFn = compileerBladCss;
  return site.bladen
    .map((b, i) => compileerCss(b.boom, site.thema, { bladSlug: b.padSlug, zonderBasis: i > 0 }))
    .join('\n\n');
}

function taalUitSite(site: PubliekeSite): BouwerTaal {
  const lang = site.seo?.taal || site.seo?.lang;
  return lang === 'uk' ? 'uk' : 'nl';
}

function renderBlad(
  site: PubliekeSite,
  bladPad: string | undefined,
  opties: {
    basisPad: string;
    stijlHref: string;
    zandbakScriptHref: string;
    formulierActie: string;
  },
): PubliekAntwoord {
  const blad = !bladPad
    ? site.bladen.find((b) => b.isStartpagina) ?? site.bladen[0]
    : site.bladen.find((b) => b.padSlug === bladPad.toLowerCase());

  if (!blad) {
    return tekstAntwoord('Pagina niet gevonden', 404);
  }

  const htmlInvoer: Parameters<typeof compileerBladNaarHtml>[0] & { padSlug?: string } = {
    titel: `${blad.titel} — ${site.titel}`,
    beschrijving: blad.seo?.beschrijving || site.beschrijving,
    taal: taalUitSite(site),
    thema: site.thema,
    boom: blad.boom,
    padSlug: blad.padSlug,
    bladenMenu: site.bladen.map((b) => ({
      padSlug: b.padSlug,
      titel: b.titel,
      isStartpagina: b.isStartpagina,
    })),
    basisPad: opties.basisPad,
    cmsGegevens: site.cmsGegevens,
    inlineStijl: false,
    stijlHref: opties.stijlHref,
    zandbakScriptHref: opties.zandbakScriptHref,
    formulierActie: opties.formulierActie,
  };
  const { html } = compileerBladNaarHtml(htmlInvoer);

  return htmlAntwoord(html, 200);
}

async function verwerkFormulierInsturen(
  slug: string,
  invoer: PubliekInvoer,
  deps: PubliekDeps,
): Promise<PubliekAntwoord> {
  const raw = String(invoer.rawBody || '');
  if (Buffer.byteLength(raw, 'utf8') > 65_536) {
    return jsonAntwoord({ ok: false, error: 'BODY_TOO_LARGE' }, 413);
  }

  const media = String(invoer.contentType || '').split(';')[0].trim().toLowerCase();
  const isJson = media === 'application/json' || /^application\/[a-z0-9.+-]+\+json$/.test(media);
  const isForm = media === 'application/x-www-form-urlencoded';
  if (!isJson && !isForm) {
    return jsonAntwoord({ ok: false, error: 'UNSUPPORTED_MEDIA_TYPE' }, 415);
  }

  let ruweVelden: Record<string, unknown> = {};
  if (isJson) {
    try {
      const parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonAntwoord({ ok: false, error: 'JSON_ONGELDIG' }, 400);
      }
      ruweVelden = parsed as Record<string, unknown>;
    } catch {
      return jsonAntwoord({ ok: false, error: 'JSON_ONGELDIG' }, 400);
    }
  } else {
    const params = new URLSearchParams(raw);
    for (const [k, v] of params.entries()) {
      if ((k === '_valstrik' || k === '_hp') && String(ruweVelden[k] ?? '').trim() !== '') {
        continue;
      }
      ruweVelden[k] = v;
    }
  }

  const leesSlug = deps.leesOpSlug ?? leesPubliekeSiteOpSlug;
  const site = await leesSlug(slug);
  if (!site) {
    return jsonAntwoord({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
  }

  const leesActiefDomein = deps.actiefDomein ?? actiefEigenDomeinVoorSlug;
  const actiefDomein = await leesActiefDomein(slug);

  if (
    !isToegestanePubliekeOrigin({
      origin: invoer.origin,
      referer: invoer.referer,
      host: invoer.host,
      actiefEigenDomein: actiefDomein,
    })
  ) {
    return jsonAntwoord({ ok: false, error: 'CSRF_ORIGIN_DENIED' }, 403);
  }

  const reqHost = String(invoer.host || '').toLowerCase().replace(/:\d+$/, '');
  const isEigenHost = Boolean(actiefDomein && reqHost === actiefDomein);
  const terugUrl = isEigenHost ? '/?ingezonden=1' : `/p/${site.slug}?ingezonden=1`;

  // Honeypotcontrole (_valstrik / _hp): beide onafhankelijk bewaken, stil negeren bij gevulde valstrik
  const heeftValstrik =
    String(ruweVelden._valstrik ?? '').trim() !== '' ||
    String(ruweVelden._hp ?? '').trim() !== '';
  if (heeftValstrik) {
    if (isForm) {
      return {
        status: 303,
        headers: { Location: terugUrl, 'Cache-Control': 'no-store' },
        body: '',
      };
    }
    return jsonAntwoord({ ok: true }, 200);
  }

  const waarden: Record<string, string> = {};
  let totaalTekens = 0;
  for (const [k, v] of Object.entries(ruweVelden)) {
    if (Object.keys(waarden).length >= PAGINABOUWER_LIMIETEN.maxFormulierVelden) break;
    if (k.startsWith('_') || k === 'constructor' || k === 'prototype') continue;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k)) continue;
    const tekst = schoonTekst(typeof v === 'string' ? v : String(v ?? ''), 2000);
    if (!tekst) continue;
    totaalTekens += tekst.length;
    if (totaalTekens > 4000) {
      return jsonAntwoord({ ok: false, error: 'FORMULIER_TE_LANG' }, 400);
    }
    waarden[k] = tekst;
  }

  if (Object.keys(waarden).length === 0) {
    return jsonAntwoord({ ok: false, error: 'FORMULIER_LEEG' }, 400);
  }

  const slaOp = deps.slaInzendingOp ?? slaPubliekeInzendingOp;
  const opgeslagen = await slaOp({ slug: site.slug, waarden });
  if (!opgeslagen) {
    return jsonAntwoord({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
  }

  const audit = deps.audit ?? journaalSchrijf;
  await audit({
    actie: 'owner.hub.paginabouwer.formulier_ontvangen',
    actor: null,
    eigenaar: opgeslagen.userId,
    service: 'hub',
    doel: { soort: 'paginabouwer', id: opgeslagen.ruimteId, naam: site.slug },
    details: {
      ruimte: opgeslagen.ruimte,
      gegevenId: opgeslagen.gegevenId,
      velden: Object.keys(waarden),
    },
  });

  if (isForm) {
    return {
      status: 303,
      headers: { Location: terugUrl, 'Cache-Control': 'no-store' },
      body: '',
    };
  }
  return jsonAntwoord({ ok: true, id: opgeslagen.gegevenId }, 200);
}

export async function publiekePaginabouwerAntwoord(
  invoer: PubliekInvoer,
  deps: PubliekDeps = {},
): Promise<PubliekAntwoord> {
  const method = String(invoer.method || 'GET').toUpperCase();
  const pathname = String(invoer.pathname || '');

  const formMatch = /^\/api\/publiek\/paginabouwer\/([^/]+)\/insturen$/.exec(pathname);
  if (formMatch) {
    if (method !== 'POST') {
      return jsonAntwoord({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
    }
    const formSlug = veiligDecode(formMatch[1]);
    if (formSlug === null) {
      return jsonAntwoord({ ok: false, error: 'SLUG_ONGELDIG' }, 400);
    }
    return verwerkFormulierInsturen(formSlug, invoer, deps);
  }

  const pageMatch = /^\/p\/([^/]+)(?:\/([^/]+))?$/.exec(pathname);
  if (!pageMatch) {
    return tekstAntwoord('Niet gevonden', 404);
  }
  if (method !== 'GET' && method !== 'HEAD') {
    return tekstAntwoord('Method not allowed', 405);
  }

  const rawSlug = veiligDecode(pageMatch[1]);
  if (rawSlug === null) {
    return tekstAntwoord('Niet gevonden', 400);
  }
  const slug = rawSlug.toLowerCase();
  const sub = pageMatch[2] ? veiligDecode(pageMatch[2]) : undefined;
  if (sub === null) {
    return tekstAntwoord('Niet gevonden', 400);
  }

  const leesSlug = deps.leesOpSlug ?? leesPubliekeSiteOpSlug;
  const site = await leesSlug(slug);
  if (!site) {
    return tekstAntwoord('Site niet gevonden', 404);
  }

  if (sub === 'stijl.css') {
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/css; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
      body: renderSiteCss(site),
    };
  }

  if (sub === 'zandbak.js') {
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
      body: ZANDBAK_HULP_SCRIPT,
    };
  }

  if (sub === 'sitemap.xml') {
    const host = String(invoer.host || SERVICE_HOSTS.hub).replace(/:\d+$/, '');
    const basisUrl = `https://${host}/p/${site.slug}`;
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
      body: renderSiteSitemap(site, basisUrl),
    };
  }

  return renderBlad(site, sub, {
    basisPad: `/p/${site.slug}`,
    stijlHref: `/p/${site.slug}/stijl.css`,
    zandbakScriptHref: `/p/${site.slug}/zandbak.js`,
    formulierActie: `/api/publiek/paginabouwer/${site.slug}/insturen`,
  });
}

export async function eigenDomeinPaginabouwerAntwoord(
  invoer: { host: string; pathname: string; method: string },
  deps: PubliekDeps = {},
): Promise<PubliekAntwoord | null> {
  const host = String(invoer.host || '').trim().toLowerCase().replace(/:\d+$/, '');
  const leesDomein = deps.leesOpDomein ?? leesPubliekeSiteOpDomein;
  const site = await leesDomein(host);
  if (!site) return null;

  const method = String(invoer.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return tekstAntwoord('Method not allowed', 405);
  }

  const pathname = String(invoer.pathname || '/');
  if (pathname === '/stijl.css') {
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/css; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
      body: renderSiteCss(site),
    };
  }
  if (pathname === '/zandbak.js') {
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
      body: ZANDBAK_HULP_SCRIPT,
    };
  }
  if (pathname === '/sitemap.xml') {
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
      body: renderSiteSitemap(site, `https://${host}`),
    };
  }

  let bladPad: string | undefined;
  if (pathname === '/' || pathname === '/index.html') {
    bladPad = undefined;
  } else {
    const clean = pathname.replace(/^\/+/, '').replace(/\.html$/i, '');
    if (!clean || clean.includes('/')) {
      return tekstAntwoord('Pagina niet gevonden', 404);
    }
    const decodedClean = veiligDecode(clean);
    if (decodedClean === null) {
      return tekstAntwoord('Niet gevonden', 400);
    }
    bladPad = decodedClean;
  }

  return renderBlad(site, bladPad, {
    basisPad: `https://${host}`,
    stijlHref: '/stijl.css',
    zandbakScriptHref: '/zandbak.js',
    formulierActie: `/api/publiek/paginabouwer/${site.slug}/insturen`,
  });
}
