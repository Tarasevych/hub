// SITEBOUWER-001 (Етап 3) — власні домени (vitrine), перенаправлення 301/302, SEO-оптимізатор «До / Після» та публічний обробник вітрини.
// Гарантує ізоляцію даних (user_id, ruimte) під FORCE RLS, суворий VITRINE_CSP та нуль реп’яшків порталу на публічних відповідях.
import { randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout, pgSiteBouwerOpslag, type SiteBouwerOpslag } from './sitebouwer-opslag';
import { pgSiteBouwerCmsOpslag, type SiteBouwerCmsOpslag } from './sitebouwer-cms-opslag';
import { pgSiteBouwerAanbodOpslag, type SiteBouwerAanbodOpslag } from './sitebouwer-aanbod';
import { pgSiteBouwerBlogOpslag, type SiteBouwerBlogOpslag } from './sitebouwer-blog';
import { canoniekDomein } from '../shared/domein-idna';
import type { HostDoel } from '../shared/eigen-domeinen-model';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  STANDAARD_BLOG_INSTELLINGEN,
  renderBlogLijstHtml,
  renderBlogPostHtml,
} from '../shared/sitebouwer-blog';
import { renderCmsDetailHtml, resolveerDynamischeCmsRoute } from '../shared/sitebouwer-cms';
import { compileerSiteNaarStatisch, escHtml } from '../shared/sitebouwer-compiler';
import { valideerPagina, type BouwerTaal, type SiteDocument, type SitePagina } from '../shared/sitebouwer-model';
import {
  bouwPaginaSeoMetaHtml,
  genereerSeoOptimalisatieVoorstellen,
  normaliseerRedirectPad,
  pasAlleSeoVoorstellenToe,
  voegRedirectVeiligToe,
  zoekRedirectVoorPad,
  type RedirectRegel,
  type SeoUitgebreid,
  type SeoVoorstel,
} from '../shared/sitebouwer-seo';

export const VITRINE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: https://tile.openstreetmap.org; media-src 'self' https: data: blob:; font-src 'self' data:; connect-src 'self'; frame-src blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export interface DomeinKoppeling {
  id: string;
  siteId: string;
  domeinHost: string;
  isPrimair: boolean;
  status: 'actief' | 'wacht' | 'uit';
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface SiteBouwerVitrineOpslag {
  lijstRedirects(lade: Lade, siteId: string): Promise<RedirectRegel[]>;
  zetRedirect(lade: Lade, siteId: string, invoer: Partial<RedirectRegel>): Promise<RedirectRegel>;
  verwijderRedirect(lade: Lade, siteId: string, redirectId: string): Promise<boolean>;
  lijstDomeinen(lade: Lade, siteId: string): Promise<DomeinKoppeling[]>;
  koppelDomein(lade: Lade, siteId: string, invoer: { domeinHost: string; isPrimair?: boolean; status?: DomeinKoppeling['status'] }): Promise<DomeinKoppeling>;
  ontkoppelDomein(lade: Lade, siteId: string, koppelingId: string): Promise<boolean>;
  haalGepubliceerdeSiteOpHost(host: string): Promise<{ doc: SiteDocument; redirects: RedirectRegel[]; domeinHost: string } | null>;
  haalRedirectsVoorSiteId(siteId: string): Promise<RedirectRegel[]>;
}

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function normaliseerHost(raw: string): string {
  const zonderPoort = String(raw || '').trim().toLowerCase().split(':')[0];
  const c = canoniekDomein(zonderPoort, { minLabels: 2, systeemToestaan: true });
  return c.ok ? c.ascii : zonderPoort;
}

/** Сховище вітрини в пам’яті з ізоляцією за (userId, ruimte) — для швидких одиничних тестів. */
export function geheugenSiteBouwerVitrineOpslag(siteOpslag?: SiteBouwerOpslag): SiteBouwerVitrineOpslag {
  type OpgeslagenRedirect = RedirectRegel & { siteId: string; eigenaarKey: string };
  type OpgeslagenDomein = DomeinKoppeling & { eigenaarKey: string; siteSlug?: string; siteLade?: Lade };

  const redirects = new Map<string, OpgeslagenRedirect>();
  const domeinen = new Map<string, OpgeslagenDomein>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  const controleerEigenaar = async (lade: Lade, siteId: string): Promise<SiteDocument | null> => {
    if (!siteOpslag) return null;
    const geladen = await siteOpslag.laadSite(lade, siteId);
    if (!geladen) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    return geladen.doc;
  };

  return {
    async lijstRedirects(lade, siteId) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      return [...redirects.values()]
        .filter((r) => r.eigenaarKey === k && r.siteId === siteId)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => kloon(regel));
    },

    async zetRedirect(lade, siteId, invoer) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      const bestaande = [...redirects.values()]
        .filter((r) => r.eigenaarKey === k && r.siteId === siteId)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => regel);
      const res = voegRedirectVeiligToe(bestaande, invoer);
      if (!res.ok) {
        throw new SiteBouwerFout(res.code, 400, res.fout);
      }
      // Синхронно з UNIQUE (site_id, van_pad) у PostgreSQL: замінюємо неактивний запис із тим самим vanPad.
      for (const [bestaandeId, r] of redirects.entries()) {
        if (r.eigenaarKey === k && r.siteId === siteId && r.vanPad === res.regel.vanPad && bestaandeId !== res.regel.id) {
          redirects.delete(bestaandeId);
        }
      }
      const id = res.regel.id || randomUUID();
      const opgeslagen: OpgeslagenRedirect = { ...res.regel, id, siteId, eigenaarKey: k };
      redirects.set(id, opgeslagen);
      const { siteId: _s, eigenaarKey: _e, ...uit } = opgeslagen;
      return kloon(uit);
    },

    async verwijderRedirect(lade, siteId, redirectId) {
      const r = redirects.get(redirectId);
      if (!r || r.eigenaarKey !== sleutel(lade) || r.siteId !== siteId) return false;
      redirects.delete(redirectId);
      return true;
    },

    async lijstDomeinen(lade, siteId) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      return [...domeinen.values()]
        .filter((d) => d.eigenaarKey === k && d.siteId === siteId)
        .map(({ eigenaarKey: _e, siteSlug: _sl, ...info }) => kloon(info));
    },

    async koppelDomein(lade, siteId, invoer) {
      const doc = await controleerEigenaar(lade, siteId);
      const chk = canoniekDomein(invoer.domeinHost, { minLabels: 2 });
      if (!chk.ok) {
        throw new SiteBouwerFout(chk.code, 400, chk);
      }
      const host = chk.ascii;
      const k = sleutel(lade);
      for (const bestaand of domeinen.values()) {
        if (bestaand.domeinHost === host && bestaand.siteId !== siteId) {
          throw new SiteBouwerFout('DOMEIN_AL_GEKOPPELD', 409);
        }
      }
      const nu = new Date().toISOString();
      if (invoer.isPrimair) {
        for (const d of domeinen.values()) {
          if (d.eigenaarKey === k && d.siteId === siteId) d.isPrimair = false;
        }
      }
      const bestaandEigen = [...domeinen.values()].find((d) => d.eigenaarKey === k && d.siteId === siteId && d.domeinHost === host);
      if (bestaandEigen) {
        bestaandEigen.isPrimair = invoer.isPrimair ?? bestaandEigen.isPrimair;
        bestaandEigen.status = invoer.status ?? bestaandEigen.status;
        bestaandEigen.bijgewerktOp = nu;
        const { eigenaarKey: _e, siteSlug: _sl, ...uit } = bestaandEigen;
        return kloon(uit);
      }
      const nieuw: OpgeslagenDomein = {
        id: randomUUID(),
        siteId,
        domeinHost: host,
        isPrimair: invoer.isPrimair === true,
        status: invoer.status ?? 'actief',
        aangemaaktOp: nu,
        bijgewerktOp: nu,
        eigenaarKey: k,
        siteSlug: doc?.site.slug,
        siteLade: kloon(lade),
      };
      domeinen.set(nieuw.id, nieuw);
      const { eigenaarKey: _e, siteSlug: _sl, siteLade: _ld, ...uit } = nieuw;
      return kloon(uit);
    },

    async ontkoppelDomein(lade, siteId, koppelingId) {
      const d = domeinen.get(koppelingId);
      if (!d || d.eigenaarKey !== sleutel(lade) || d.siteId !== siteId) return false;
      domeinen.delete(koppelingId);
      return true;
    },

    async haalGepubliceerdeSiteOpHost(host) {
      const norm = normaliseerHost(host);
      const match = [...domeinen.values()].find((d) => d.domeinHost === norm && d.status === 'actief');
      if (!match || !siteOpslag) return null;
      let slug = match.siteSlug || '';
      if (match.siteLade) {
        const huidig = await siteOpslag.laadSite(match.siteLade, match.siteId).catch(() => null);
        if (huidig?.doc.site.slug) slug = huidig.doc.site.slug;
      }
      if (!slug) return null;
      const doc = await siteOpslag.haalGepubliceerdeSiteOpSlug(slug);
      if (!doc) return null;
      const rdrs = [...redirects.values()]
        .filter((r) => r.siteId === match.siteId && r.actief)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => kloon(regel));
      return { doc, redirects: rdrs, domeinHost: match.domeinHost };
    },

    async haalRedirectsVoorSiteId(siteId) {
      return [...redirects.values()]
        .filter((r) => r.siteId === siteId && r.actief)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => kloon(regel));
    },
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

const mapRedirectRow = (r: Record<string, unknown>): RedirectRegel => ({
  id: String(r.id),
  vanPad: String(r.van_pad),
  naarPad: String(r.naar_pad),
  statusCode: Number(r.status_code) === 302 ? 302 : 301,
  taalCode: String(r.taal_code || ''),
  ...(r.is_prefix === true ? { isPrefix: true } : {}),
  actief: r.actief === true,
});

const mapDomeinRow = (r: Record<string, unknown>): DomeinKoppeling => ({
  id: String(r.id),
  siteId: String(r.site_id),
  domeinHost: String(r.domein_host),
  isPrimair: r.is_primair === true,
  status: (['actief', 'wacht', 'uit'].includes(String(r.status)) ? String(r.status) : 'actief') as DomeinKoppeling['status'],
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
  bijgewerktOp: new Date(String(r.bijgewerkt_op)).toISOString(),
});

export const pgSiteBouwerVitrineOpslag: SiteBouwerVitrineOpslag = {
  async lijstRedirects(lade, siteId) {
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT id, van_pad, naar_pad, status_code, taal_code, is_prefix, actief
         FROM app.sitebouwer_redirects
         WHERE site_id = $1 AND user_id = $2 AND ruimte = $3
         ORDER BY aangemaakt_op ASC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapRedirectRow);
    });
  },

  async zetRedirect(lade, siteId, invoer) {
    return metLade(lade, async (q) => {
      const eigenaar = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!eigenaar) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      const bestaande = (await q(
        `SELECT id, van_pad, naar_pad, status_code, taal_code, is_prefix, actief
         FROM app.sitebouwer_redirects WHERE site_id = $1 AND user_id = $2 AND ruimte = $3`,
        [siteId, lade.userId, lade.ruimte],
      )).rows.map(mapRedirectRow);

      const val = voegRedirectVeiligToe(bestaande, invoer);
      if (!val.ok) throw new SiteBouwerFout(val.code, 400, val.fout);

      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (typeof invoer.id === 'string' && uuidRe.test(invoer.id.trim())) {
        const upd = (await q(
          `UPDATE app.sitebouwer_redirects
           SET van_pad = $5,
               naar_pad = $6,
               status_code = $7,
               taal_code = $8,
               is_prefix = $9,
               actief = $10
           WHERE id = $1::uuid AND site_id = $2 AND user_id = $3 AND ruimte = $4
           RETURNING id, van_pad, naar_pad, status_code, taal_code, is_prefix, actief`,
          [invoer.id.trim(), siteId, lade.userId, lade.ruimte, val.regel.vanPad, val.regel.naarPad, val.regel.statusCode, val.regel.taalCode || '', val.regel.isPrefix === true, val.regel.actief],
        )).rows[0];
        if (!upd) throw new SiteBouwerFout('REDIRECT_NIET_GEVONDEN', 404);
        return mapRedirectRow(upd);
      }

      const r = (await q(
        `INSERT INTO app.sitebouwer_redirects (user_id, ruimte, site_id, van_pad, naar_pad, status_code, taal_code, is_prefix, actief)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (site_id, van_pad) DO UPDATE
           SET naar_pad = EXCLUDED.naar_pad,
               status_code = EXCLUDED.status_code,
               taal_code = EXCLUDED.taal_code,
               is_prefix = EXCLUDED.is_prefix,
               actief = EXCLUDED.actief
         WHERE app.sitebouwer_redirects.user_id = $1 AND app.sitebouwer_redirects.ruimte = $2
         RETURNING id, van_pad, naar_pad, status_code, taal_code, is_prefix, actief`,
        [lade.userId, lade.ruimte, siteId, val.regel.vanPad, val.regel.naarPad, val.regel.statusCode, val.regel.taalCode || '', val.regel.isPrefix === true, val.regel.actief],
      )).rows[0];
      return mapRedirectRow(r);
    });
  },

  async verwijderRedirect(lade, siteId, redirectId) {
    return metLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.sitebouwer_redirects WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [redirectId, siteId, lade.userId, lade.ruimte],
      );
      return (res.rowCount ?? 0) > 0;
    });
  },

  async lijstDomeinen(lade, siteId) {
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT id, site_id, domein_host, is_primair, status, aangemaakt_op, bijgewerkt_op
         FROM app.sitebouwer_domein_koppelingen
         WHERE site_id = $1 AND user_id = $2 AND ruimte = $3
         ORDER BY is_primair DESC, aangemaakt_op ASC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapDomeinRow);
    });
  },

  async koppelDomein(lade, siteId, invoer) {
    const chk = canoniekDomein(invoer.domeinHost, { minLabels: 2 });
    if (!chk.ok) throw new SiteBouwerFout(chk.code, 400, chk);

    return metLade(lade, async (q) => {
      const eigenaar = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!eigenaar) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      if (invoer.isPrimair) {
        await q(
          `UPDATE app.sitebouwer_domein_koppelingen SET is_primair = false, bijgewerkt_op = now()
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND is_primair = true`,
          [siteId, lade.userId, lade.ruimte],
        );
      }

      const status = invoer.status ?? 'actief';
      try {
        const r = (await q(
          `INSERT INTO app.sitebouwer_domein_koppelingen (user_id, ruimte, site_id, domein_host, is_primair, status)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (domein_host) DO UPDATE
             SET is_primair = EXCLUDED.is_primair,
                 status = EXCLUDED.status,
                 bijgewerkt_op = now()
           WHERE app.sitebouwer_domein_koppelingen.user_id = $1
             AND app.sitebouwer_domein_koppelingen.ruimte = $2
             AND app.sitebouwer_domein_koppelingen.site_id = $3
           RETURNING id, site_id, domein_host, is_primair, status, aangemaakt_op, bijgewerkt_op`,
          [lade.userId, lade.ruimte, siteId, chk.ascii, invoer.isPrimair === true, status],
        )).rows[0];
        if (!r) throw new SiteBouwerFout('DOMEIN_AL_GEKOPPELD', 409);
        return mapDomeinRow(r);
      } catch (err) {
        const code = String((err as { code?: string })?.code || '');
        if (code === '23505') throw new SiteBouwerFout('DOMEIN_AL_GEKOPPELD', 409);
        throw err;
      }
    });
  },

  async ontkoppelDomein(lade, siteId, koppelingId) {
    return metLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.sitebouwer_domein_koppelingen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [koppelingId, siteId, lade.userId, lade.ruimte],
      );
      return (res.rowCount ?? 0) > 0;
    });
  },

  async haalGepubliceerdeSiteOpHost(host) {
    const norm = normaliseerHost(host);
    if (!norm) return null;
    const sys = getPool('systeem');
    const row = (await sys.query(
      `SELECT k.site_id, k.domein_host, r.document_json
       FROM app.sitebouwer_domein_koppelingen k
       JOIN app.sitebouwer_sites s ON s.id = k.site_id
       JOIN app.sitebouwer_revisies r ON r.id = s.gepubliceerde_revisie_id
       WHERE k.domein_host = $1 AND k.status = 'actief' AND s.status = 'gepubliceerd'
       LIMIT 1`,
      [norm],
    )).rows[0];
    if (!row?.document_json) return null;
    const redirects = await pgSiteBouwerVitrineOpslag.haalRedirectsVoorSiteId(String(row.site_id));
    return {
      doc: row.document_json as SiteDocument,
      redirects,
      domeinHost: String(row.domein_host),
    };
  },

  async haalRedirectsVoorSiteId(siteId) {
    const sys = getPool('systeem');
    const { rows } = await sys.query(
      `SELECT id, van_pad, naar_pad, status_code, taal_code, is_prefix, actief
       FROM app.sitebouwer_redirects
       WHERE site_id = $1 AND actief = true
       ORDER BY aangemaakt_op ASC`,
      [siteId],
    );
    return rows.map(mapRedirectRow);
  },
};

// ---------------------------------------------------------------------------
// Публічний обробник запитів вітрини (без реп’яшків порталу, із суворим VITRINE_CSP)
// ---------------------------------------------------------------------------

export interface VitrineVerzoekInvoer {
  host: string;
  pad: string;
  methode?: string;
  hostDoel?: HostDoel | null;
  slugFallback?: string | null;
}

export interface VitrineAntwoord {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function injecteerSeoMeta(html: string, metaHtml: string): string {
  const markerRe = /<!-- sb:seo:begin -->[\s\S]*?<!-- sb:seo:end -->/i;
  if (markerRe.test(html)) {
    return html.replace(markerRe, () => `<!-- sb:seo:begin -->\n${metaHtml}\n<!-- sb:seo:end -->`);
  }
  const re = /<title>[\s\S]*?<\/title>\s*<meta name="description"[^>]*\/>/i;
  if (re.test(html)) {
    return html.replace(re, () => metaHtml);
  }
  return html.replace('</head>', () => `${metaHtml}\n</head>`);
}

function vitrineFoutHtml(titel: string, bericht: string): string {
  return `<!DOCTYPE html>\n<html lang="uk">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(titel)}</title>\n</head>\n<body style="font-family:system-ui,sans-serif;padding:48px 24px;text-align:center;color:#0f172a">\n<h1>${escHtml(titel)}</h1>\n<p>${escHtml(bericht)}</p>\n</body>\n</html>`;
}

/** Обробляє вхідний HTTP-запит публічної вітрини (власний домен або /s/<slug>). Повертає 200 / 301 / 302 / 404 / 405 без жодних cookie порталу. */
export async function behandelVitrineVerzoek(
  invoer: VitrineVerzoekInvoer,
  deps: {
    vitrineOpslag?: SiteBouwerVitrineOpslag;
    siteOpslag?: SiteBouwerOpslag;
    cmsOpslag?: Pick<SiteBouwerCmsOpslag, 'haalPubliekeSiteGegevens'>;
    blogOpslag?: Pick<SiteBouwerBlogOpslag, 'haalPubliekeBlogBerichten' | 'haalPubliekBlogBerichtOpSlug'>;
    aanbodOpslag?: Pick<SiteBouwerAanbodOpslag, 'haalPubliekeLijst'>;
  } = {},
): Promise<VitrineAntwoord> {
  const vitrineOpslag = deps.vitrineOpslag ?? pgSiteBouwerVitrineOpslag;
  const siteOpslag = deps.siteOpslag ?? pgSiteBouwerOpslag;
  const cmsOpslag = deps.cmsOpslag ?? (!deps.vitrineOpslag ? pgSiteBouwerCmsOpslag : undefined);
  const blogOpslag = deps.blogOpslag ?? (!deps.vitrineOpslag ? pgSiteBouwerBlogOpslag : undefined);
  const aanbodOpslag = deps.aanbodOpslag ?? (!deps.vitrineOpslag ? pgSiteBouwerAanbodOpslag : undefined);
  const methode = String(invoer.methode || 'GET').toUpperCase();
  const basisKoppen = {
    'Content-Security-Policy': VITRINE_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  if (methode !== 'GET' && methode !== 'HEAD') {
    return {
      status: 405,
      headers: { ...basisKoppen, 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' },
      body: 'Method not allowed',
    };
  }

  if (invoer.hostDoel && invoer.hostDoel.dienst !== 'vitrine' && !invoer.slugFallback) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Вітрину не налаштовано для цього хоста.'),
    };
  }

  const host = normaliseerHost(invoer.host);
  let gevonden = host ? await vitrineOpslag.haalGepubliceerdeSiteOpHost(host).catch(() => null) : null;

  if (!gevonden) {
    const slug = invoer.slugFallback || (invoer.hostDoel?.dienst === 'vitrine' ? invoer.hostDoel.doelPadCode : '');
    if (slug) {
      const doc = await siteOpslag.haalGepubliceerdeSiteOpSlug(slug).catch(() => null);
      if (doc) {
        const redirects = await vitrineOpslag.haalRedirectsVoorSiteId(doc.site.id).catch(() => []);
        gevonden = { doc, redirects, domeinHost: host };
      }
    }
  }

  if (!gevonden) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Сайт не знайдено або ще не опубліковано.'),
    };
  }

  const { doc, redirects } = gevonden;
  const ruwPad = String(invoer.pad || '/');
  const normPad = normaliseerRedirectPad(ruwPad);
  if (!normPad) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Некоректний шлях сторінки.'),
    };
  }

  const basisPad = invoer.slugFallback ? `/s/${doc.site.slug}` : '';
  const basisUrl = host ? `https://${host}` : undefined;
  const originUrl = basisUrl || 'https://tarasevych.com';
  const canonicalBasisUrl = basisUrl ? `${basisUrl}${basisPad}` : undefined;

  // 1) Спершу перевіряємо 301/302 перенаправлення
  const redirectHit = zoekRedirectVoorPad(redirects, normPad);
  if (redirectHit) {
    const schoonDoel = redirectHit.naarPad.replace(/[\r\n\u0000-\u001f\u007f]/g, '');
    const doelLocatie = basisPad && schoonDoel.startsWith('/')
      ? `${basisPad}${schoonDoel === '/' ? '' : schoonDoel}`
      : schoonDoel;
    return {
      status: redirectHit.statusCode,
      headers: {
        ...basisKoppen,
        Location: doelLocatie,
        'Cache-Control': redirectHit.statusCode === 301 ? 'public, max-age=60' : 'no-store',
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: methode === 'HEAD' ? '' : `Redirect ${redirectHit.statusCode} -> ${doelLocatie}`,
    };
  }

  const pubGegevens = cmsOpslag?.haalPubliekeSiteGegevens
    ? await cmsOpslag.haalPubliekeSiteGegevens(doc.site.id).catch(() => ({ cmsCollecties: [], cmsItems: [], formulieren: [] }))
    : { cmsCollecties: [], cmsItems: [], formulieren: [] };
  const pubAanbod = aanbodOpslag?.haalPubliekeLijst
    ? await aanbodOpslag.haalPubliekeLijst({ siteId: doc.site.id }).catch(() => null)
    : null;
  const pubBlog = blogOpslag?.haalPubliekeBlogBerichten
    ? await blogOpslag.haalPubliekeBlogBerichten(doc.site.id).catch(() => null)
    : null;

  const uitvoer = compileerSiteNaarStatisch(doc, {
    basisPad,
    basisUrl,
    mcpBasisUrl: originUrl,
    actieUrlFormulieren: '/api/vitrine/inzending',
    actieUrlAanbod: '/api/vitrine/aanbod/bestellen',
    cmsCollecties: pubGegevens.cmsCollecties,
    cmsItems: pubGegevens.cmsItems,
    formulieren: pubGegevens.formulieren,
    aanbodItems: pubAanbod?.items ?? [],
    blogBerichten: pubBlog?.berichten,
    blogInstellingen: pubBlog?.instellingen ?? STANDAARD_BLOG_INSTELLINGEN,
  });

  // 2) Статичні ресурси, SEO/GEO-маніфести, фіди та WebMCP (ідентично для власних доменів і /s/<slug>)
  const statischeRouteTypes: Record<string, string> = {
    '/assets/site.css': 'text/css; charset=utf-8',
    '/assets/brand.css': 'text/css; charset=utf-8',
    '/assets/site.js': 'application/javascript; charset=utf-8',
    '/assets/zoek-index.json': 'application/json; charset=utf-8',
    '/sitemap_index.xml': 'application/xml; charset=utf-8',
    '/sitemap-paginas.xml': 'application/xml; charset=utf-8',
    '/sitemap-blog.xml': 'application/xml; charset=utf-8',
    '/llms.txt': 'text/plain; charset=utf-8',
    '/SKILL.md': 'text/markdown; charset=utf-8',
    '/.well-known/site-mcp.json': 'application/json; charset=utf-8',
    '/rss.xml': 'application/rss+xml; charset=utf-8',
    '/atom.xml': 'application/atom+xml; charset=utf-8',
  };
  if (statischeRouteTypes[normPad]) {
    const sleutel = normPad.slice(1);
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': statischeRouteTypes[normPad], 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : (uitvoer.bestanden[sleutel] || ''),
    };
  }

  if (normPad === '/sitemap.xml') {
    const xml = basisUrl
      ? `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${doc.paginas
          .filter((p) => !p.seo.noIndex && !p.is404)
          .map((p) => `  <url><loc>${escHtml(`${basisUrl}${basisPad}${p.pad === '/' ? '' : p.pad}` || '/')}</loc></url>`)
          .join('\n')}\n</urlset>\n`
      : (uitvoer.bestanden['sitemap.xml'] || '');
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : xml,
    };
  }

  if (normPad === '/robots.txt') {
    const robots = uitvoer.bestanden['robots.txt']
      || (basisUrl ? `User-agent: *\nAllow: /\nSitemap: ${basisUrl}${basisPad}/sitemap.xml\n` : 'User-agent: *\nAllow: /\n');
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : robots,
    };
  }

  // 3) Сторінки сайту, блог (/blog, /post/<slug>) та динамічні CMS-сторінки (/<collectie>/<slug>)
  const htmlKey = normPad === '/' ? 'index.html' : `${normPad.replace(/^\/+/, '')}/index.html`;
  const pagina = doc.paginas.find((p) => (normaliseerRedirectPad(p.pad) || '/') === normPad);
  let directUitvoerHtml = uitvoer.bestanden[htmlKey] || '';

  if (!pagina && !directUitvoerHtml) {
    const postMatch = normPad.match(/^\/post\/([^/]+)$/);
    if (postMatch && blogOpslag?.haalPubliekBlogBerichtOpSlug) {
      let postSlug = postMatch[1];
      try { postSlug = decodeURIComponent(postSlug); } catch { /* neem ruwe waarde */ }
      const postRes = await blogOpslag.haalPubliekBlogBerichtOpSlug(doc.site.id, postSlug).catch(() => null);
      if (postRes) {
        directUitvoerHtml = renderBlogPostHtml(doc, postRes.bericht, postRes.reacties, postRes.instellingen, {
          basisPad,
          basisUrl: canonicalBasisUrl,
          actieUrlReactie: '/api/vitrine/blog/reactie',
          actieUrlInteractie: '/api/vitrine/blog/interactie',
        });
      }
    } else if (normPad === '/blog' && pubBlog?.berichten?.length) {
      directUitvoerHtml = renderBlogLijstHtml(doc, pubBlog.berichten, pubBlog.instellingen, {
        basisPad,
        basisUrl: canonicalBasisUrl,
      });
    } else {
      const cmsHit = resolveerDynamischeCmsRoute(normPad, pubGegevens.cmsCollecties, pubGegevens.cmsItems);
      if (cmsHit) {
        directUitvoerHtml = renderCmsDetailHtml(doc, cmsHit.collectie, cmsHit.item, {
          basisPad,
        });
      }
    }
  }

  if (!pagina && !directUitvoerHtml) {
    const pag404 = doc.paginas.find((p) => p.is404);
    if (pag404) {
      const key404 = pag404.pad === '/' ? 'index.html' : `${pag404.pad.replace(/^\/+/, '')}/index.html`;
      const html404 = injecteerSeoMeta(
        uitvoer.bestanden[key404] || vitrineFoutHtml('404', 'Сторінку не знайдено.'),
        bouwPaginaSeoMetaHtml({ doc, pagina: pag404, basisUrl: canonicalBasisUrl }),
      );
      return {
        status: 404,
        headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        body: methode === 'HEAD' ? '' : html404,
      };
    }
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Сторінку не знайдено / Pagina niet gevonden.'),
    };
  }

  const ruweHtml = directUitvoerHtml;
  if (!ruweHtml) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Сторінку не знайдено.'),
    };
  }

  const verrijktHtml = pagina
    ? injecteerSeoMeta(
        ruweHtml,
        bouwPaginaSeoMetaHtml({
          doc,
          pagina,
          seo: { ...(pagina.seo as SeoUitgebreid), ...(pagina.seoUitgebreid || {}) },
          basisUrl: canonicalBasisUrl,
        }),
      )
    : ruweHtml;

  return {
    status: 200,
    headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
    body: methode === 'HEAD' ? '' : verrijktHtml,
  };
}

// ---------------------------------------------------------------------------
// Захищені маршрути керування доменами, перенаправленнями та SEO (/api/owner/sitebouwer/vitrine/*)
// ---------------------------------------------------------------------------

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerVitrineRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerOpslag;
  vitrineOpslag?: SiteBouwerVitrineOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerVitrineRoutes(deps: SiteBouwerVitrineRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerOpslag;
  const vitrineOpslag = deps.vitrineOpslag ?? pgSiteBouwerVitrineOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutel: string, maxPerMin = 60) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json(
          {
            ok: false,
            error: 'VLAG_UIT',
            messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer-vitrine:${sleutel}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  const afhandelen = (err: unknown) => {
    if (err instanceof SiteBouwerFout) {
      return json({ ok: false, error: err.code, details: err.details ?? null }, err.status);
    }
    throw err;
  };

  const audit = async (userId: string, action: string, lade: Lade, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details: { ...details, ruimte: lade.ruimte },
    }).catch(() => undefined);
  };

  return {
    'POST /api/owner/sitebouwer/vitrine/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 90);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const geladen = await opslag.laadSite(r.lade, siteId);
        if (!geladen) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        const [redirects, domeinen] = await Promise.all([
          vitrineOpslag.lijstRedirects(r.lade, siteId),
          vitrineOpslag.lijstDomeinen(r.lade, siteId),
        ]);
        return json({ ok: true, ruimte: r.lade.ruimte, redirects, domeinen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/redirect/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'redirect-opslaan', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const regel = await vitrineOpslag.zetRedirect(r.lade, siteId, {
          id: typeof r.body.id === 'string' ? r.body.id : undefined,
          vanPad: String(r.body.vanPad || ''),
          naarPad: String(r.body.naarPad || ''),
          statusCode: Number(r.body.statusCode) === 302 ? 302 : 301,
          taalCode: typeof r.body.taalCode === 'string' ? r.body.taalCode : '',
          isPrefix: r.body.isPrefix === true,
          actief: r.body.actief !== false,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.redirect', r.lade, { siteId, vanPad: regel.vanPad, naarPad: regel.naarPad, statusCode: regel.statusCode });
        return json({ ok: true, regel });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/redirect/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'redirect-verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const redirectId = String(r.body.redirectId || '');
        const gewist = await vitrineOpslag.verwijderRedirect(r.lade, siteId, redirectId);
        if (!gewist) return json({ ok: false, error: 'REDIRECT_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.redirect.verwijderd', r.lade, { siteId, redirectId });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/domein/koppelen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'domein-koppelen', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const koppeling = await vitrineOpslag.koppelDomein(r.lade, siteId, {
          domeinHost: String(r.body.domeinHost || ''),
          isPrimair: r.body.isPrimair === true,
          status: r.body.status === 'wacht' ? 'wacht' : r.body.status === 'uit' ? 'uit' : 'actief',
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.domein.gekoppeld', r.lade, { siteId, domeinHost: koppeling.domeinHost });
        return json({ ok: true, koppeling });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/domein/ontkoppelen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'domein-ontkoppelen', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const koppelingId = String(r.body.koppelingId || '');
        const gewist = await vitrineOpslag.ontkoppelDomein(r.lade, siteId, koppelingId);
        if (!gewist) return json({ ok: false, error: 'DOMEIN_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.domein.ontkoppeld', r.lade, { siteId, koppelingId });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/seo/optimaliseren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'seo-optimaliseren', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const paginaId = String(r.body.paginaId || '');
        const geladen = await opslag.laadSite(r.lade, siteId);
        if (!geladen) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        const opgeslagenPagina = geladen.doc.paginas.find((p) => p.id === paginaId);
        const bodyPagina = r.body.pagina && typeof r.body.pagina === 'object' && !Array.isArray(r.body.pagina)
          ? (r.body.pagina as SitePagina)
          : undefined;
        let pagina = opgeslagenPagina;
        if (bodyPagina) {
          const chk = valideerPagina(bodyPagina);
          if (!chk.ok) return json({ ok: false, error: 'PAGINA_ONGELDIG', details: chk.fouten }, 400);
          pagina = bodyPagina;
        }
        if (!pagina || !Array.isArray(pagina.secties)) {
          return json({ ok: false, error: 'PAGINA_NIET_GEVONDEN' }, 404);
        }
        const taal: BouwerTaal = r.body.taal === 'nl' ? 'nl' : r.body.taal === 'uk' ? 'uk' : geladen.doc.site.taal;
        const voorstellen: SeoVoorstel[] = genereerSeoOptimalisatieVoorstellen(geladen.doc, pagina, taal);
        const toegepast = r.body.toepassen === true
          ? pasAlleSeoVoorstellenToe(pagina, voorstellen)
          : { pagina, toegepastAantal: 0 };
        let resultaatPagina = toegepast.pagina;
        if (r.body.toepassen === true && toegepast.toegepastAantal > 0) {
          if (r.body.opslaan !== false && opgeslagenPagina && (!bodyPagina || r.body.opslaan === true)) {
            const bewaard = await opslag.bewaarPagina(r.lade, {
              siteId,
              paginaId: opgeslagenPagina.id,
              verwachteVersie: opgeslagenPagina.versie,
              titel: toegepast.pagina.titel,
              seo: toegepast.pagina.seo,
              secties: toegepast.pagina.secties,
              bron: 'ai',
            });
            resultaatPagina = bewaard.pagina;
          }
          await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.seo', r.lade, { siteId, paginaId: resultaatPagina.id, toegepastAantal: toegepast.toegepastAantal });
        }
        return json({
          ok: true,
          voorstellen,
          toegepastAantal: toegepast.toegepastAantal,
          voor: pagina.seo,
          na: resultaatPagina.seo,
          pagina: resultaatPagina,
        });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
