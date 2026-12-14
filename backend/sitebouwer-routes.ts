// SITEBOUWER-001 (Етап 1) — захищені маршрути конструктора сайтів і сторінок `/api/owner/sitebouwer/*`.
// Виконує ізоляцію за (user_id, ruimte), перевірку прапорця `sitebouwer-v1` (ін’єктовано з backend/index.ts), rate limiting та аудит.
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import type { Lade } from '../shared/ruimte-scheiding';
import { genereerSiteAiVoorstel } from './sitebouwer-ai';
import { meldSiteBouwerPublicatieFout, type PublicatieFoutMeldingInvoer } from './sitebouwer-hulp-brug';
import {
  SiteBouwerFout,
  berekenPaginaSignature,
  berekenSiteSignature,
  pgSiteBouwerOpslag,
  type SiteBouwerOpslag,
} from './sitebouwer-opslag';
import { pgSiteBouwerAanbodOpslag, type SiteBouwerAanbodOpslag } from './sitebouwer-aanbod';
import { pgSiteBouwerBlogOpslag, type SiteBouwerBlogOpslag } from './sitebouwer-blog';
import { pgSiteBouwerCmsOpslag, type SiteBouwerCmsOpslag } from './sitebouwer-cms-opslag';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import {
  STANDAARD_BLOG_INSTELLINGEN,
  demoBlogBerichtenVoorSite,
  renderBlogLijstHtml,
  renderBlogPostHtml,
  type BlogBericht,
} from '../shared/sitebouwer-blog';
import { renderCmsDetailHtml, resolveerDynamischeCmsRoute } from '../shared/sitebouwer-cms';
import { compileerSiteNaarStatisch, escHtml } from '../shared/sitebouwer-compiler';
import type { MerkOntwerpSysteem } from '../shared/sitebouwer-merk';
import { normaliseerRedirectPad } from '../shared/sitebouwer-seo';
import type { BouwerTaal, SiteDocument, SitePagina, SiteSectie, SiteThemaTokens } from '../shared/sitebouwer-model';
import type { MeertaligConfig } from '../shared/sitebouwer-meertalig';
import { SITE_SJABLONEN, type SiteSjabloonId } from '../shared/sitebouwer-sjablonen';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerOpslag;
  cmsOpslag?: Pick<SiteBouwerCmsOpslag, 'haalPubliekeSiteGegevens'>;
  blogOpslag?: Pick<SiteBouwerBlogOpslag, 'haalPubliekeBlogBerichten' | 'haalPubliekBlogBerichtOpSlug'>;
  aanbodOpslag?: Pick<SiteBouwerAanbodOpslag, 'haalPubliekeLijst'>;
  aiFn?: typeof genereerSiteAiVoorstel;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
  publicatieFoutFn?: (invoer: PublicatieFoutMeldingInvoer) => Promise<unknown>;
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

export function createSiteBouwerRoutes(deps: SiteBouwerRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerOpslag;
  const cmsOpslag = deps.cmsOpslag ?? (!deps.opslag ? pgSiteBouwerCmsOpslag : undefined);
  const blogOpslag = deps.blogOpslag ?? (!deps.opslag ? pgSiteBouwerBlogOpslag : undefined);
  const aanbodOpslag = deps.aanbodOpslag ?? (!deps.opslag ? pgSiteBouwerAanbodOpslag : undefined);
  const aiFn = deps.aiFn ?? genereerSiteAiVoorstel;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const publicatieFoutFn = deps.publicatieFoutFn ?? meldSiteBouwerPublicatieFout;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 90) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return { fout: json({ ok: false, error: 'VLAG_UIT', messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.', messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.' }, 403) };
    }
    const lim = await rlFn(`sitebouwer:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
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
    'POST /api/owner/sitebouwer/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const sites = await opslag.lijstSites(r.lade);
        return json({ ok: true, ruimte: r.lade.ruimte, sites });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/site/maken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'maken', 25);
      if ('fout' in r) return r.fout;
      try {
        const geldigeSjablonen = new Set<string>(SITE_SJABLONEN.map((s) => s.id));
        const sjabloonId = (geldigeSjablonen.has(String(r.body.sjabloonId))
          ? String(r.body.sjabloonId)
          : 'zakelijk') as SiteSjabloonId;
        const doc = await opslag.maakSite(r.lade, {
          titel: String(r.body.titel || 'Мій новий сайт'),
          slug: typeof r.body.slug === 'string' ? r.body.slug : undefined,
          sjabloonId,
          merkId: typeof r.body.merkId === 'string' ? r.body.merkId : undefined,
          taal: (r.body.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.site.gemaakt', r.lade, { siteId: doc.site.id, slug: doc.site.slug });
        return json({ ok: true, doc });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/site/importeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'importeren', 15);
      if ('fout' in r) return r.fout;
      try {
        if (!opslag.importeerSite) return json({ ok: false, error: 'IMPORT_NIET_ONDERSTEUND' }, 400);
        const doc = await opslag.importeerSite(r.lade, r.body.doc as SiteDocument);
        await audit(r.auth.user.id, 'owner.sitebouwer.site.geimporteerd', r.lade, { siteId: doc.site.id, slug: doc.site.slug, paginas: doc.paginas.length });
        return json({ ok: true, doc });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/site/laden': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'laden', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const res = await opslag.laadSite(r.lade, siteId);
        if (!res) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        return json({
          ok: true,
          doc: res.doc,
          revisies: res.revisies,
          signature: res.signature ?? berekenSiteSignature(res.doc.site),
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/site/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bewaren', 60);
      if ('fout' in r) return r.fout;
      try {
        const site = await opslag.bewaarSiteMeta(r.lade, {
          siteId: String(r.body.siteId || ''),
          verwachteVersie: r.body.verwachteVersie !== undefined ? Number(r.body.verwachteVersie) : undefined,
          basedOnSignature: typeof r.body.basedOnSignature === 'string' ? r.body.basedOnSignature : undefined,
          titel: typeof r.body.titel === 'string' ? r.body.titel : undefined,
          beschrijving: typeof r.body.beschrijving === 'string' ? r.body.beschrijving : undefined,
          slug: typeof r.body.slug === 'string' ? r.body.slug : undefined,
          taal: r.body.taal === 'nl' ? 'nl' : r.body.taal === 'uk' ? 'uk' : undefined,
          thema: r.body.thema && typeof r.body.thema === 'object' ? (r.body.thema as SiteThemaTokens) : undefined,
          merkSysteem: r.body.merkSysteem && typeof r.body.merkSysteem === 'object'
            ? (r.body.merkSysteem as MerkOntwerpSysteem)
            : undefined,
          talen: r.body.talen && typeof r.body.talen === 'object' ? (r.body.talen as MeertaligConfig) : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.site.bewaard', r.lade, { siteId: site.id, versie: site.versie });
        return json({ ok: true, site, signature: site.signature ?? berekenSiteSignature(site) });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/pagina/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'pagina-bewaren', 120);
      if ('fout' in r) return r.fout;
      try {
        const initiatorOrigin = r.body.initiatorOrigin === 'autosave' || r.body.bron === 'autosave'
          ? 'autosave'
          : r.body.initiatorOrigin === 'ai' || r.body.bron === 'ai'
            ? 'ai'
            : 'handmatig';
        const res = await opslag.bewaarPagina(r.lade, {
          siteId: String(r.body.siteId || ''),
          paginaId: String(r.body.paginaId || ''),
          verwachteVersie: r.body.verwachteVersie !== undefined ? Number(r.body.verwachteVersie) : undefined,
          basedOnSignature: typeof r.body.basedOnSignature === 'string' ? r.body.basedOnSignature : undefined,
          titel: typeof r.body.titel === 'string' ? r.body.titel : undefined,
          pad: typeof r.body.pad === 'string' ? r.body.pad : undefined,
          seo: r.body.seo && typeof r.body.seo === 'object' ? (r.body.seo as SitePagina['seo']) : undefined,
          seoUitgebreid: r.body.seoUitgebreid && typeof r.body.seoUitgebreid === 'object' ? (r.body.seoUitgebreid as SitePagina['seoUitgebreid']) : undefined,
          lightboxen: Array.isArray(r.body.lightboxen) ? (r.body.lightboxen as SitePagina['lightboxen']) : undefined,
          toegang: r.body.toegang && typeof r.body.toegang === 'object' ? (r.body.toegang as SitePagina['toegang']) : undefined,
          gidsLijnen: Array.isArray(r.body.gidsLijnen) ? (r.body.gidsLijnen as SitePagina['gidsLijnen']) : undefined,
          overlayRooster: r.body.overlayRooster && typeof r.body.overlayRooster === 'object'
            ? (r.body.overlayRooster as SitePagina['overlayRooster'])
            : undefined,
          secties: Array.isArray(r.body.secties) ? (r.body.secties as SiteSectie[]) : [],
          bron: initiatorOrigin,
          initiatorOrigin,
        });
        if (initiatorOrigin !== 'autosave') {
          await audit(r.auth.user.id, 'owner.sitebouwer.pagina.bewaard', r.lade, { siteId: r.body.siteId, paginaId: res.pagina.id, versie: res.pagina.versie });
        }
        return json({
          ok: true,
          pagina: res.pagina,
          revisie: res.revisie ?? null,
          signature: res.signature ?? berekenPaginaSignature(res.pagina),
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/pagina/autosave': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'pagina-autosave', 180);
      if ('fout' in r) return r.fout;
      try {
        const res = await opslag.bewaarPagina(r.lade, {
          siteId: String(r.body.siteId || ''),
          paginaId: String(r.body.paginaId || ''),
          verwachteVersie: r.body.verwachteVersie !== undefined ? Number(r.body.verwachteVersie) : undefined,
          basedOnSignature: typeof r.body.basedOnSignature === 'string' ? r.body.basedOnSignature : undefined,
          titel: typeof r.body.titel === 'string' ? r.body.titel : undefined,
          pad: typeof r.body.pad === 'string' ? r.body.pad : undefined,
          seo: r.body.seo && typeof r.body.seo === 'object' ? (r.body.seo as SitePagina['seo']) : undefined,
          seoUitgebreid: r.body.seoUitgebreid && typeof r.body.seoUitgebreid === 'object' ? (r.body.seoUitgebreid as SitePagina['seoUitgebreid']) : undefined,
          lightboxen: Array.isArray(r.body.lightboxen) ? (r.body.lightboxen as SitePagina['lightboxen']) : undefined,
          toegang: r.body.toegang && typeof r.body.toegang === 'object' ? (r.body.toegang as SitePagina['toegang']) : undefined,
          gidsLijnen: Array.isArray(r.body.gidsLijnen) ? (r.body.gidsLijnen as SitePagina['gidsLijnen']) : undefined,
          overlayRooster: r.body.overlayRooster && typeof r.body.overlayRooster === 'object'
            ? (r.body.overlayRooster as SitePagina['overlayRooster'])
            : undefined,
          secties: Array.isArray(r.body.secties) ? (r.body.secties as SiteSectie[]) : [],
          bron: 'autosave',
          initiatorOrigin: 'autosave',
        });
        return json({
          ok: true,
          pagina: res.pagina,
          revisie: res.revisie ?? null,
          signature: res.signature ?? berekenPaginaSignature(res.pagina),
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/pagina/toevoegen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'pagina-toevoegen', 30);
      if ('fout' in r) return r.fout;
      try {
        const pagina = await opslag.voegPaginaToe(r.lade, {
          siteId: String(r.body.siteId || ''),
          titel: String(r.body.titel || 'Нова сторінка'),
          pad: String(r.body.pad || '/pagina'),
        });
        return json({ ok: true, pagina });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/pagina/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'pagina-verwijderen', 30);
      if ('fout' in r) return r.fout;
      try {
        const gewist = await opslag.verwijderPagina(r.lade, {
          siteId: String(r.body.siteId || ''),
          paginaId: String(r.body.paginaId || ''),
        });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/revisie/herstellen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'revisie-herstellen', 20);
      if ('fout' in r) return r.fout;
      try {
        const doc = await opslag.herstelRevisie(r.lade, {
          siteId: String(r.body.siteId || ''),
          revisieId: String(r.body.revisieId || ''),
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.revisie.hersteld', r.lade, { siteId: doc.site.id, revisieId: r.body.revisieId });
        return json({ ok: true, doc });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/site/publiceren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'publiceren', 20);
      if ('fout' in r) return r.fout;
      const siteId = String(r.body.siteId || '');
      try {
        const res = await opslag.publiceerSite(
          r.lade,
          siteId,
          typeof r.body.omschrijving === 'string' ? r.body.omschrijving : undefined,
        );
        await audit(r.auth.user.id, 'owner.sitebouwer.site.gepubliceerd', r.lade, { siteId: res.site.id, slug: res.site.slug, revisieId: res.revisie.id });
        return json({ ok: true, site: res.site, revisie: res.revisie, publiekeUrl: `/s/${res.site.slug}` });
      } catch (e) {
        await publicatieFoutFn({ userId: r.auth.user.id, ruimte: r.lade.ruimte, bron: 'sitebouwer', siteId, fout: e }).catch(() => undefined);
        return afhandelen(e);
      }
    }],

    'POST /api/owner/sitebouwer/site/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 15);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const gewist = await opslag.verwijderSite(r.lade, siteId);
        if (!gewist) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.site.verwijderd', r.lade, { siteId });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/voorvertoning': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'voorvertoning', 120);
      if ('fout' in r) return r.fout;
      try {
        let doc: SiteDocument | null = null;
        if (r.body.doc && typeof r.body.doc === 'object') {
          const kandidaat = r.body.doc as SiteDocument;
          if (kandidaat.site && Array.isArray(kandidaat.paginas)) {
            doc = kandidaat;
          }
        }
        if (!doc) {
          const siteId = String(r.body.siteId || '');
          const slug = String(r.body.slug || '');
          const geladen = siteId
            ? await opslag.laadSite(r.lade, siteId)
            : (slug && opslag.laadSiteOpSlug ? await opslag.laadSiteOpSlug(r.lade, slug) : null);
          doc = geladen?.doc ?? null;
        }
        if (!doc) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);

        const pubGegevens = cmsOpslag?.haalPubliekeSiteGegevens
          ? await cmsOpslag.haalPubliekeSiteGegevens(doc.site.id).catch(() => ({ cmsCollecties: [], cmsItems: [], formulieren: [] }))
          : { cmsCollecties: [], cmsItems: [], formulieren: [] };
        const pubAanbod = aanbodOpslag?.haalPubliekeLijst
          ? await aanbodOpslag.haalPubliekeLijst({ siteId: doc.site.id }).catch(() => null)
          : null;
        const blogRes = blogOpslag?.haalPubliekeBlogBerichten
          ? await blogOpslag.haalPubliekeBlogBerichten(doc.site.id, { inclusiefConcept: true }).catch(() => null)
          : null;
        const blogBerichten: BlogBericht[] = blogRes?.berichten?.length
          ? blogRes.berichten
          : demoBlogBerichtenVoorSite(doc.site.id, doc.site.taal);
        const blogInstellingen = blogRes?.instellingen ?? STANDAARD_BLOG_INSTELLINGEN;

        const uitvoer = compileerSiteNaarStatisch(doc, {
          basisPad: '',
          actieUrlFormulieren: '/api/vitrine/inzending',
          actieUrlAanbod: '/api/vitrine/aanbod/bestellen',
          cmsCollecties: pubGegevens.cmsCollecties,
          cmsItems: pubGegevens.cmsItems,
          formulieren: pubGegevens.formulieren,
          aanbodItems: pubAanbod?.items ?? [],
          blogBerichten,
          blogInstellingen,
        });

        const normPad = normaliseerRedirectPad(r.body.pad || '/') || '/';
        const statischeMimes: Record<string, string> = {
          '/assets/site.css': 'text/css; charset=utf-8',
          '/assets/brand.css': 'text/css; charset=utf-8',
          '/assets/site.js': 'application/javascript; charset=utf-8',
          '/assets/zoek-index.json': 'application/json; charset=utf-8',
          '/robots.txt': 'text/plain; charset=utf-8',
          '/sitemap_index.xml': 'application/xml; charset=utf-8',
          '/sitemap-paginas.xml': 'application/xml; charset=utf-8',
          '/sitemap-blog.xml': 'application/xml; charset=utf-8',
          '/sitemap.xml': 'application/xml; charset=utf-8',
          '/llms.txt': 'text/plain; charset=utf-8',
          '/SKILL.md': 'text/markdown; charset=utf-8',
          '/.well-known/site-mcp.json': 'application/json; charset=utf-8',
          '/rss.xml': 'application/rss+xml; charset=utf-8',
          '/atom.xml': 'application/atom+xml; charset=utf-8',
        };
        const mime = statischeMimes[normPad];
        if (mime) {
          const bestandSleutel = normPad.slice(1);
          const inhoud = uitvoer.bestanden[bestandSleutel] ?? '';
          return json({ ok: true, status: 200, pad: normPad, contentType: mime, html: inhoud, body: inhoud });
        }

        const htmlKey = normPad === '/' ? 'index.html' : `${normPad.replace(/^\/+/, '')}/index.html`;
        if (uitvoer.bestanden[htmlKey]) {
          const html = uitvoer.bestanden[htmlKey];
          return json({
            ok: true,
            status: 200,
            pad: normPad,
            contentType: 'text/html; charset=utf-8',
            html,
            body: html,
            bestandenSleutels: Object.keys(uitvoer.bestanden),
          });
        }

        // Попередній перегляд блогу (/blog та /post/:slug — завжди доступні, без 404/400)
        if (normPad === '/blog') {
          const html = renderBlogLijstHtml(doc, blogBerichten, blogInstellingen, { basisPad: '' });
          return json({ ok: true, status: 200, pad: normPad, contentType: 'text/html; charset=utf-8', html, body: html });
        }
        const postMatch = normPad.match(/^\/post\/([^/]+)$/);
        if (postMatch) {
          let postSlug = postMatch[1];
          try { postSlug = decodeURIComponent(postSlug); } catch { /* neem ruwe waarde */ }
          const nu = new Date().toISOString();
          const bestaandePost = blogBerichten.find((p) => p.slug === postSlug) ?? {
            id: `preview-${postSlug}`,
            siteId: doc.site.id,
            slug: postSlug,
            titel: postSlug.replace(/-/g, ' '),
            samenvatting: doc.site.beschrijving || doc.site.titel,
            inhoudHtml: `<p>${escHtml(doc.site.beschrijving || doc.site.titel)}</p>`,
            omslagUrl: '',
            categorie: blogInstellingen.standaardCategorie || 'Огляд',
            tags: [],
            auteurNaam: doc.site.titel,
            status: 'concept' as const,
            leestijdMin: 2,
            weergaven: 1,
            likes: 0,
            gepubliceerdOp: null,
            aangemaaktOp: nu,
            bijgewerktOp: nu,
          };
          const html = renderBlogPostHtml(doc, bestaandePost, [], blogInstellingen, {
            basisPad: '',
            actieUrlReactie: '/api/vitrine/blog/reactie',
            actieUrlInteractie: '/api/vitrine/blog/interactie',
          });
          return json({ ok: true, status: 200, pad: normPad, contentType: 'text/html; charset=utf-8', html, body: html });
        }

        // Динамічні CMS-сторінки (/<collectie>/<slug>) у режимі попереднього перегляду
        const cmsHit = resolveerDynamischeCmsRoute(normPad, pubGegevens.cmsCollecties, pubGegevens.cmsItems, { inclusiefConcept: true });
        if (cmsHit) {
          const html = renderCmsDetailHtml(doc, cmsHit.collectie, cmsHit.item, { basisPad: '', inclusiefConcept: true });
          return json({ ok: true, status: 200, pad: normPad, contentType: 'text/html; charset=utf-8', html, body: html });
        }

        const pag404 = doc.paginas.find((p) => p.is404);
        const key404 = pag404 ? (pag404.pad === '/' ? 'index.html' : `${pag404.pad.replace(/^\/+/, '')}/index.html`) : '';
        const html404 = (key404 && uitvoer.bestanden[key404]) || uitvoer.bestanden['index.html'] || '';
        return json({
          ok: true,
          status: 404,
          pad: normPad,
          contentType: 'text/html; charset=utf-8',
          html: html404,
          body: html404,
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/ai/voorstel': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'ai', 30);
      if ('fout' in r) return r.fout;
      try {
        const pagina = r.body.pagina as SitePagina;
        const thema = r.body.thema as SiteThemaTokens;
        if (!pagina || !Array.isArray(pagina.secties) || !thema) {
          return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        }
        const uit = await aiFn({
          userId: r.auth.user.id,
          opdracht: String(r.body.opdracht || ''),
          pagina,
          thema,
          geselecteerdSectieId: typeof r.body.geselecteerdSectieId === 'string' ? r.body.geselecteerdSectieId : null,
          geselecteerdElementId: typeof r.body.geselecteerdElementId === 'string' ? r.body.geselecteerdElementId : null,
          modus: r.body.modus === 'zandbak' ? 'zandbak' : 'blokken',
          motorVoorkeur: (['auto', 'byok', 'ollama', 'offline'].includes(String(r.body.motorVoorkeur))
            ? String(r.body.motorVoorkeur)
            : 'auto') as 'auto' | 'byok' | 'ollama' | 'offline',
          taal: (r.body.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.ai.voorstel', r.lade, { bron: uit.bron, modus: r.body.modus === 'zandbak' ? 'zandbak' : 'blokken' });
        return json(uit);
      } catch (e) { return afhandelen(e); }
    }],
  };
}
