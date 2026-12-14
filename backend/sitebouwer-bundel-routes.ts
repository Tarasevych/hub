// SITEBOUWER-009 (Блок 1 + Блок 6) — маршрути експорту/імпорту портативного пакету `.sitebouwer-bundel.zip`
// та експорту статичного сайту `/api/owner/sitebouwer/{bundel/exporteren,bundel/importeren,statisch/exporteren}`.
// Ізоляція за (user_id, ruimte) під FORCE RLS; прапорець передається ін’єкцією через deps.vlagAan.
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  maakSiteBundelZip,
  pakSiteBundelZipUit,
  valideerEnNormaliseerBundelObject,
  type SiteBouwerBundelInhoud,
} from '../shared/sitebouwer-bundel';
import { STANDAARD_BLOG_INSTELLINGEN, type BlogBericht } from '../shared/sitebouwer-blog';
import type { CmsItem } from '../shared/sitebouwer-cms';
import { maakSiteZip } from '../shared/sitebouwer-compiler';
import { normaliseerSlug, type SiteDocument } from '../shared/sitebouwer-model';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { pgSiteBouwerAanbodOpslag, type SiteBouwerAanbodOpslag } from './sitebouwer-aanbod';
import { pgSiteBouwerAutomatiseringOpslag, type SiteBouwerAutomatiseringOpslag } from './sitebouwer-automatisering';
import { pgSiteBouwerBlogOpslag, type SiteBouwerBlogOpslag } from './sitebouwer-blog';
import { pgSiteBouwerCmsOpslag, type SiteBouwerCmsOpslag } from './sitebouwer-cms-opslag';
import { pgSiteBouwerMediaOpslag, type SiteBouwerMediaOpslag } from './sitebouwer-media';
import { SiteBouwerFout, pgSiteBouwerOpslag, type SiteBouwerOpslag } from './sitebouwer-opslag';
import { pgSiteBouwerVitrineOpslag, type SiteBouwerVitrineOpslag } from './sitebouwer-vitrine';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerBundelRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerOpslag;
  cmsOpslag?: Pick<
    SiteBouwerCmsOpslag,
    'lijstCollecties' | 'lijstItems' | 'lijstFormulieren' | 'maakCollectie' | 'maakItem' | 'maakFormulier' | 'haalPubliekeSiteGegevens'
  >;
  blogOpslag?: Pick<
    SiteBouwerBlogOpslag,
    'haalInstellingen' | 'bewaarInstellingen' | 'lijstBerichten' | 'bewaarBericht' | 'haalPubliekeBlogBerichten'
  >;
  vitrineOpslag?: Pick<SiteBouwerVitrineOpslag, 'lijstRedirects' | 'zetRedirect'>;
  aanbodOpslag?: Pick<SiteBouwerAanbodOpslag, 'haalPubliekeLijst'>;
  automatiseringOpslag?: Pick<SiteBouwerAutomatiseringOpslag, 'lijstAutomatiseringen' | 'bewaarAutomatisering'>;
  mediaOpslag?: Pick<SiteBouwerMediaOpslag, 'lijstMedia' | 'voegMediaToe'> & {
    haalPubliekMediaBestand?: SiteBouwerMediaOpslag['haalPubliekMediaBestand'];
  };
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
}

const MAX_BUNDEL_ZIP_BYTES = 25 * 1024 * 1024;
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerBundelRoutes(deps: SiteBouwerBundelRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerOpslag;
  const cmsOpslag = deps.cmsOpslag ?? (!deps.opslag ? pgSiteBouwerCmsOpslag : undefined);
  const blogOpslag = deps.blogOpslag ?? (!deps.opslag ? pgSiteBouwerBlogOpslag : undefined);
  const vitrineOpslag = deps.vitrineOpslag ?? (!deps.opslag ? pgSiteBouwerVitrineOpslag : undefined);
  const aanbodOpslag = deps.aanbodOpslag ?? (!deps.opslag ? pgSiteBouwerAanbodOpslag : undefined);
  const automatiseringOpslag = deps.automatiseringOpslag ?? (!deps.opslag ? pgSiteBouwerAutomatiseringOpslag : undefined);
  const mediaOpslag = deps.mediaOpslag ?? (!deps.opslag ? pgSiteBouwerMediaOpslag : undefined);
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 30) => {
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
    const lim = await rlFn(`sitebouwer-bundel:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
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
    'POST /api/owner/sitebouwer/bundel/exporteren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bundel-exporteren', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const geladen = await opslag.laadSite(r.lade, siteId);
        if (!geladen) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        const doc = geladen.doc;

        const collecties = cmsOpslag ? await cmsOpslag.lijstCollecties(r.lade, doc.site.id).catch(() => []) : [];
        const alleItems: CmsItem[] = [];
        if (cmsOpslag) {
          for (const col of collecties) {
            const res = await cmsOpslag
              .lijstItems(r.lade, { siteId: doc.site.id, collectieId: col.id, status: 'alle', pagina: 1, limiet: 500 })
              .catch(() => ({ items: [], totaal: 0 }));
            alleItems.push(...res.items);
          }
        }
        const formulieren = cmsOpslag ? await cmsOpslag.lijstFormulieren(r.lade, doc.site.id).catch(() => []) : [];
        const blogInstellingen = blogOpslag
          ? await blogOpslag.haalInstellingen(r.lade, doc.site.id).catch(() => STANDAARD_BLOG_INSTELLINGEN)
          : STANDAARD_BLOG_INSTELLINGEN;
        const blogBerichten = blogOpslag
          ? await blogOpslag.lijstBerichten(r.lade, doc.site.id, { status: 'alle' }).catch(() => [])
          : [];
        const redirects = vitrineOpslag
          ? await vitrineOpslag.lijstRedirects(r.lade, doc.site.id).catch(() => [])
          : [];
        const automatiseringen = automatiseringOpslag
          ? await automatiseringOpslag.lijstAutomatiseringen(r.lade, doc.site.id).catch(() => [])
          : [];
        const mediaRes = mediaOpslag
          ? await mediaOpslag.lijstMedia(r.lade, doc.site.id).catch(() => ({ items: [] }))
          : { items: [] };
        const mediaVoorBundel = await Promise.all(
          mediaRes.items.map(async (m) => {
            let binair: Uint8Array | undefined;
            if (!m.dataUri && mediaOpslag?.haalPubliekMediaBestand) {
              const geladenMedia = await mediaOpslag.haalPubliekMediaBestand(m.id, m.variantSleutel).catch(() => null);
              if (geladenMedia?.bytes) binair = new Uint8Array(geladenMedia.bytes);
            }
            return {
              id: m.id,
              bestandsnaam: m.bestandsnaam,
              mimeType: m.mimeType,
              bytes: m.bytes,
              breedte: m.breedte,
              hoogte: m.hoogte,
              altTekst: m.altTekst,
              sha256: m.sha256,
              dataUri: m.dataUri || undefined,
              ...(binair ? { binair } : {}),
              ...(typeof m.focalX === 'number' || typeof m.focalY === 'number'
                ? { focalPoint: { x: m.focalX ?? 50, y: m.focalY ?? 50 } }
                : {}),
            };
          }),
        );

        const zipBytes = maakSiteBundelZip({
          doc,
          cmsCollecties: collecties,
          cmsItems: alleItems,
          formulieren,
          blogInstellingen,
          blogBerichten,
          automatiseringen,
          redirects,
          media: mediaVoorBundel,
        });

        await audit(r.auth.user.id, 'owner.sitebouwer.bundel.exporteren', r.lade, {
          siteId: doc.site.id,
          slug: doc.site.slug,
          bytes: zipBytes.byteLength,
          paginas: doc.paginas.length,
        });

        return json({
          ok: true,
          siteId: doc.site.id,
          slug: doc.site.slug,
          formaat: 'sitebouwer-bundel-v2',
          bestandsnaam: `${normaliseerSlug(doc.site.slug || 'site')}.sitebouwer-bundel.zip`,
          mime: 'application/zip',
          bytes: zipBytes.byteLength,
          dataBase64: Buffer.from(zipBytes).toString('base64'),
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/bundel/importeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bundel-importeren', 15);
      if ('fout' in r) return r.fout;
      try {
        if (!opslag.importeerSite) {
          return json({ ok: false, error: 'IMPORT_NIET_ONDERSTEUND' }, 400);
        }

        let bundel: SiteBouwerBundelInhoud;
        if (typeof r.body.zipBase64 === 'string' && r.body.zipBase64.trim()) {
          const ruw = r.body.zipBase64.trim();
          const geschatBytes = Math.floor((ruw.length * 3) / 4);
          if (geschatBytes > MAX_BUNDEL_ZIP_BYTES) {
            return json({ ok: false, error: 'BUNDEL_TE_GROOT' }, 413);
          }
          const zipBytes = new Uint8Array(Buffer.from(ruw, 'base64'));
          if (zipBytes.byteLength > MAX_BUNDEL_ZIP_BYTES) {
            return json({ ok: false, error: 'BUNDEL_TE_GROOT' }, 413);
          }
          const uitgepakt = pakSiteBundelZipUit(zipBytes);
          if (!uitgepakt.ok) {
            return json({ ok: false, error: uitgepakt.code, details: uitgepakt.fouten }, 400);
          }
          bundel = uitgepakt.bundel;
        } else if (r.body.bundel && typeof r.body.bundel === 'object') {
          const gevalideerd = valideerEnNormaliseerBundelObject(r.body.bundel);
          if (!gevalideerd.ok) {
            return json({ ok: false, error: gevalideerd.code, details: gevalideerd.fouten }, 400);
          }
          bundel = gevalideerd.bundel;
        } else {
          return json({ ok: false, error: 'ONGELDIGE_BUNDEL_INVOER' }, 400);
        }

        const teImporterenDoc: SiteDocument = JSON.parse(JSON.stringify(bundel.site)) as SiteDocument;
        if (typeof r.body.nieuweSlug === 'string' && r.body.nieuweSlug.trim()) {
          teImporterenDoc.site.slug = normaliseerSlug(r.body.nieuweSlug.trim());
        }
        if (typeof r.body.nieuweTitel === 'string' && r.body.nieuweTitel.trim()) {
          teImporterenDoc.site.titel = r.body.nieuweTitel.trim().slice(0, 140);
        }

        const doc = await opslag.importeerSite(r.lade, teImporterenDoc);

        // Відновлюємо CMS-колекції та записи зі зіставленням ID
        const collectieIdKaart = new Map<string, string>();
        let cmsCollectiesGeimporteerd = 0;
        let cmsItemsGeimporteerd = 0;
        if (cmsOpslag) {
          for (const col of bundel.cms.collecties) {
            const aangemaakt = await cmsOpslag
              .maakCollectie(r.lade, {
                siteId: doc.site.id,
                sleutel: col.sleutel,
                naam: col.naam,
                omschrijving: col.omschrijving,
                verticalId: col.verticalId ?? null,
                velden: col.velden,
                rechten: col.rechten,
              })
              .catch(() => null);
            if (aangemaakt) {
              collectieIdKaart.set(col.id, aangemaakt.id);
              cmsCollectiesGeimporteerd += 1;
            }
          }
          for (const item of bundel.cms.items) {
            const doelColId = collectieIdKaart.get(item.collectieId);
            if (!doelColId) continue;
            const gemaakt = await cmsOpslag
              .maakItem(r.lade, {
                siteId: doc.site.id,
                collectieId: doelColId,
                slug: item.slug,
                status: item.status,
                waarden: item.waarden,
                volgorde: item.volgorde,
              })
              .catch(() => null);
            if (gemaakt) cmsItemsGeimporteerd += 1;
          }
          for (const form of bundel.formulieren) {
            await cmsOpslag
              .maakFormulier(r.lade, {
                siteId: doc.site.id,
                sleutel: form.sleutel,
                titel: form.titel,
                omschrijving: form.omschrijving,
                velden: form.velden,
                stappen: form.stappen,
                instellingen: form.instellingen,
                actief: form.actief,
              })
              .catch(() => null);
          }
        }

        let blogBerichtenGeimporteerd = 0;
        if (blogOpslag) {
          await blogOpslag.bewaarInstellingen(r.lade, doc.site.id, bundel.blog.instellingen).catch(() => null);
          for (const post of bundel.blog.berichten) {
            const bewaard = await blogOpslag
              .bewaarBericht(r.lade, {
                siteId: doc.site.id,
                slug: post.slug,
                titel: post.titel,
                samenvatting: post.samenvatting,
                inhoudHtml: post.inhoudHtml,
                omslagUrl: post.omslagUrl,
                auteurNaam: post.auteurNaam,
                categorie: post.categorie,
                tags: post.tags,
                aanbodSlugs: post.aanbodSlugs,
                afspraakSlug: post.afspraakSlug,
                status: post.status,
              })
              .catch(() => null);
            if (bewaard) blogBerichtenGeimporteerd += 1;
          }
        }

        let redirectsGeimporteerd = 0;
        if (vitrineOpslag) {
          for (const redir of bundel.seo.redirects) {
            const opgeslagen = await vitrineOpslag
              .zetRedirect(r.lade, doc.site.id, {
                vanPad: redir.vanPad,
                naarPad: redir.naarPad,
                statusCode: redir.statusCode,
                taalCode: redir.taalCode,
                isPrefix: redir.isPrefix,
                actief: redir.actief,
              })
              .catch(() => null);
            if (opgeslagen) redirectsGeimporteerd += 1;
          }
        }

        let automatiseringenGeimporteerd = 0;
        if (automatiseringOpslag) {
          for (const auto of bundel.automatiseringen) {
            const opgeslagen = await automatiseringOpslag
              .bewaarAutomatisering(r.lade, {
                siteId: doc.site.id,
                sleutel: auto.sleutel,
                titel: auto.titel,
                omschrijving: auto.omschrijving,
                triggerSoort: auto.triggerSoort,
                triggerConfig: auto.triggerConfig,
                knopen: auto.knopen,
                verbindingen: auto.verbindingen,
                actief: auto.actief,
              })
              .catch(() => null);
            if (opgeslagen) automatiseringenGeimporteerd += 1;
          }
        }

        let mediaGeimporteerd = 0;
        if (mediaOpslag) {
          for (const m of bundel.media) {
            let bytes: Uint8Array | null = m.padInZip && bundel.mediaBestanden[m.padInZip]
              ? bundel.mediaBestanden[m.padInZip]
              : null;
            if (!bytes && typeof m.dataUri === 'string') {
              const comma = m.dataUri.indexOf(',');
              if (m.dataUri.startsWith('data:') && comma > 0) {
                try {
                  bytes = new Uint8Array(Buffer.from(m.dataUri.slice(comma + 1), 'base64'));
                } catch {
                  bytes = null;
                }
              }
            }
            if (!bytes || bytes.byteLength === 0) continue;
            const opgeslagen = await mediaOpslag
              .voegMediaToe(r.lade, {
                siteId: doc.site.id,
                bestandsnaam: m.bestandsnaam,
                bytes,
                breedte: m.breedte,
                hoogte: m.hoogte,
                altTekst: m.altTekst,
                focalX: m.focalPoint?.x,
                focalY: m.focalPoint?.y,
              })
              .catch(() => null);
            if (opgeslagen) mediaGeimporteerd += 1;
          }
        }

        await audit(r.auth.user.id, 'owner.sitebouwer.bundel.importeren', r.lade, {
          siteId: doc.site.id,
          slug: doc.site.slug,
          paginas: doc.paginas.length,
          cmsCollectiesGeimporteerd,
          cmsItemsGeimporteerd,
          blogBerichtenGeimporteerd,
          automatiseringenGeimporteerd,
          redirectsGeimporteerd,
          mediaGeimporteerd,
        });

        return json({
          ok: true,
          doc,
          tellingen: bundel.manifest.tellingen,
          geimporteerd: {
            paginas: doc.paginas.length,
            cmsCollecties: cmsCollectiesGeimporteerd,
            cmsItems: cmsItemsGeimporteerd,
            blogBerichten: blogBerichtenGeimporteerd,
            automatiseringen: automatiseringenGeimporteerd,
            redirects: redirectsGeimporteerd,
            media: mediaGeimporteerd,
          },
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/statisch/exporteren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'statisch-exporteren', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const geladen = await opslag.laadSite(r.lade, siteId);
        if (!geladen) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        const doc = geladen.doc;

        const basisUrl = typeof r.body.basisUrl === 'string' && /^https?:\/\//i.test(r.body.basisUrl.trim())
          ? r.body.basisUrl.trim().replace(/\/+$/, '')
          : undefined;
        const basisPad = typeof r.body.basisPad === 'string' ? r.body.basisPad.trim() : '';

        const pubGegevens = cmsOpslag?.haalPubliekeSiteGegevens
          ? await cmsOpslag.haalPubliekeSiteGegevens(doc.site.id).catch(() => ({ cmsCollecties: [], cmsItems: [], formulieren: [] }))
          : { cmsCollecties: [], cmsItems: [], formulieren: [] };
        const pubAanbod = aanbodOpslag?.haalPubliekeLijst
          ? await aanbodOpslag.haalPubliekeLijst({ siteId: doc.site.id }).catch(() => null)
          : null;
        const blogRes = blogOpslag?.haalPubliekeBlogBerichten
          ? await blogOpslag.haalPubliekeBlogBerichten(doc.site.id, { inclusiefConcept: r.body.inclusiefConcept === true }).catch(() => null)
          : null;
        const blogBerichten: BlogBericht[] | undefined = blogRes?.berichten;

        const zipBytes = maakSiteZip(doc, {
          basisUrl,
          basisPad,
          actieUrlFormulieren: '/api/vitrine/inzending',
          actieUrlAanbod: '/api/vitrine/aanbod/bestellen',
          cmsCollecties: pubGegevens.cmsCollecties,
          cmsItems: pubGegevens.cmsItems,
          formulieren: pubGegevens.formulieren,
          aanbodItems: pubAanbod?.items ?? [],
          blogBerichten,
          blogInstellingen: blogRes?.instellingen ?? STANDAARD_BLOG_INSTELLINGEN,
        });

        await audit(r.auth.user.id, 'owner.sitebouwer.statisch.exporteren', r.lade, {
          siteId: doc.site.id,
          slug: doc.site.slug,
          bytes: zipBytes.byteLength,
        });

        return json({
          ok: true,
          siteId: doc.site.id,
          slug: doc.site.slug,
          bestandsnaam: `${normaliseerSlug(doc.site.slug || 'site')}-statisch.zip`,
          mime: 'application/zip',
          bytes: zipBytes.byteLength,
          dataBase64: Buffer.from(zipBytes).toString('base64'),
        });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
