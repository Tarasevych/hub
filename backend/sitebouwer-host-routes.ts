// SITEBOUWER-006 — маршрути живого візуального редактора нашого існуючого сайту Mijn Ruimte.
// Працює на базі прапорця `sitebouwer-v1`: відвідувачі бачать лише опублікований шар, а власник / адмін / уповноважена особа
// з правом `diensten.beheren` може редагувати сайт наживо на місці, публікувати, відкатувати ревізії та запускати ШІ.
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { genereerSiteAiVoorstel } from './sitebouwer-ai';
import { meldSiteBouwerPublicatieFout, type PublicatieFoutMeldingInvoer } from './sitebouwer-hulp-brug';
import {
  pgHostOntwerpOpslag,
  type HostOntwerpOpslag,
} from './sitebouwer-host-opslag';
import { SiteBouwerFout } from './sitebouwer-opslag';
import {
  HOST_OMGEVING_HOOFD,
  HOST_SITE_SCHEMA,
  haalHostPagina,
  normaliseerHostPaginaSleutel,
  pasHostThemaEnMerkToe,
  telHostWijzigingen,
  valideerHostOntwerp,
  voegHostAangepastePaginaToe,
  type HostInvoegSectie,
  type HostSiteOntwerp,
} from '../shared/sitebouwer-host-model';
import type { BouwerTaal, SitePagina, SiteThemaTokens } from '../shared/sitebouwer-model';
import { themaVoor } from '../shared/sitebouwer-sjablonen';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerHostRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  vlagPubliekAan: () => Promise<boolean>;
  magBewerkenFn: (user: { id: string; email?: string; role?: string }) => Promise<boolean>;
  opslag?: HostOntwerpOpslag;
  aiFn?: typeof genereerSiteAiVoorstel;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
  publicatieFoutFn?: (invoer: PublicatieFoutMeldingInvoer) => Promise<unknown>;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

export function createSiteBouwerHostRoutes(deps: SiteBouwerHostRouteDeps) {
  const opslag = deps.opslag ?? pgHostOntwerpOpslag;
  const aiFn = deps.aiFn ?? genereerSiteAiVoorstel;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const publicatieFoutFn = deps.publicatieFoutFn ?? meldSiteBouwerPublicatieFout;

  const bewerkerToegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 90) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json({
          ok: false,
          error: 'VLAG_UIT',
          messageUk: 'Прапорець конструктора сайтів (sitebouwer-v1) ще вимкнений.',
          messageNl: 'De functievlag sitebouwer-v1 is nog uitgeschakeld.',
        }, 403),
      };
    }
    const mag = await deps.magBewerkenFn(auth.user).catch(() => false);
    if (!mag) {
      return {
        fout: json({
          ok: false,
          error: 'HOST_EDITOR_VERBODEN',
          messageUk: 'Редагувати головний сайт може лише власник, адміністратор або уповноважена особа з правом керування службами.',
          messageNl: 'Alleen de eigenaar, beheerder of gemachtigde met dienstenbeheer mag de hoofdsite live bewerken.',
        }, 403),
      };
    }
    const lim = await rlFn(`sitebouwer-host:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    return { auth, body: bObj(ctx.body) };
  };

  const afhandelen = (err: unknown) => {
    if (err instanceof SiteBouwerFout) {
      return json({ ok: false, error: err.code, details: err.details ?? null }, err.status);
    }
    throw err;
  };

  const audit = async (userId: string, action: string, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details,
    }).catch(() => undefined);
  };

  return {
    /** Повертає опублікований шар для відвідувачів + повну чернетку й історію для авторизованого редактора. */
    'POST /api/sitebouwer/host/actief': [async (ctx: Ctx) => {
      const auth = await deps.requireSession(ctx.event, ctx.body).catch(() => ({ errorCode: 'UNAUTHORIZED' as const }));
      const pubAan = await deps.vlagPubliekAan().catch(() => false);
      if ('errorCode' in auth) {
        if (!pubAan) return json({ ok: true, actief: false, magBewerken: false, gepubliceerd: null });
        const gepubliceerd = await opslag.haalGepubliceerd(HOST_OMGEVING_HOOFD);
        return json({ ok: true, actief: true, magBewerken: false, gepubliceerd });
      }
      const userAan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
      if (!userAan && !pubAan) {
        return json({ ok: true, actief: false, magBewerken: false, gepubliceerd: null });
      }
      const mag = userAan ? await deps.magBewerkenFn(auth.user).catch(() => false) : false;
      if (!mag) {
        const gepubliceerd = await opslag.haalGepubliceerd(HOST_OMGEVING_HOOFD);
        return json({ ok: true, actief: true, magBewerken: false, gepubliceerd });
      }
      const staat = await opslag.laadActief(HOST_OMGEVING_HOOFD);
      const body = bObj(ctx.body);
      const pagSl = typeof body.paginaSleutel === 'string' && body.paginaSleutel
        ? normaliseerHostPaginaSleutel(body.paginaSleutel)
        : undefined;
      return json({
        ok: true,
        actief: true,
        magBewerken: true,
        concept: staat.concept,
        gepubliceerd: staat.gepubliceerd,
        revisies: staat.revisies,
        status: staat.status,
        wijzigingen: telHostWijzigingen(staat.concept, pagSl),
      });
    }],

    'POST /api/owner/sitebouwer/host/bewaren': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'bewaren', 120);
      if ('fout' in r) return r.fout;
      try {
        const ruwDoc = r.body.doc as HostSiteOntwerp | undefined;
        if (!ruwDoc || typeof ruwDoc !== 'object') {
          return json({ ok: false, error: 'HOST_ONTWERP_ONTBREEKT' }, 400);
        }
        const doc: HostSiteOntwerp = {
          ...ruwDoc,
          schema: HOST_SITE_SCHEMA,
          omgevingSleutel: HOST_OMGEVING_HOOFD,
        };
        const chk = valideerHostOntwerp(doc);
        if (!chk.ok) return json({ ok: false, error: 'HOST_ONTWERP_ONGELDIG', details: chk.fouten }, 400);

        const verwachteVersie = Number(r.body.verwachteVersie ?? doc.versie ?? 1);
        const bron = r.body.bron === 'ai' ? 'ai' : 'handmatig';
        const stats = telHostWijzigingen(doc);
        const autoOmschrijving = bron === 'ai'
          ? 'Оновлення сайту через ШІ-майстер'
          : `Правки: ${stats.allePaginasTotaal} · сторінки: ${stats.aangepastePaginas}`;
        const omschrijving = typeof r.body.omschrijving === 'string' && r.body.omschrijving.trim()
          ? r.body.omschrijving.trim().slice(0, 200)
          : autoOmschrijving;
        const uit = await opslag.bewaarConcept({
          omgevingSleutel: HOST_OMGEVING_HOOFD,
          doc,
          verwachteVersie,
          auteurId: r.auth.user.id,
          bron,
          omschrijving,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.host.bewaard', {
          versie: uit.concept.versie,
          bron,
          aantalPaginas: Object.keys(uit.concept.paginas).length,
          aantalAangepastePaginas: uit.concept.aangepastePaginas.length,
        });
        return json({ ok: true, ...uit });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/host/revisies': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'revisies', 60);
      if ('fout' in r) return r.fout;
      try {
        const revisies = opslag.lijstRevisies
          ? await opslag.lijstRevisies(HOST_OMGEVING_HOOFD)
          : (await opslag.laadActief(HOST_OMGEVING_HOOFD)).revisies;
        return json({ ok: true, revisies });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/host/pagina/maken': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'pagina-maken', 40);
      if ('fout' in r) return r.fout;
      try {
        const titel = String(r.body.titel || '').trim();
        if (!titel) return json({ ok: false, error: 'PAGINA_TITEL_VEREIST' }, 400);
        const staat = await opslag.laadActief(HOST_OMGEVING_HOOFD);
        const taal = (r.body.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal;
        const gemaakt = voegHostAangepastePaginaToe(staat.concept, {
          titel,
          pad: typeof r.body.pad === 'string' ? r.body.pad : undefined,
          sjabloonId: typeof r.body.sjabloonId === 'string' ? r.body.sjabloonId : undefined,
          taal,
          seoBeschrijving: typeof r.body.seoBeschrijving === 'string' ? r.body.seoBeschrijving : undefined,
        });
        const uit = await opslag.bewaarConcept({
          omgevingSleutel: HOST_OMGEVING_HOOFD,
          doc: gemaakt.ontwerp,
          verwachteVersie: staat.concept.versie,
          auteurId: r.auth.user.id,
          bron: 'handmatig',
          omschrijving: `Створено власну сторінку «${gemaakt.pagina.titel}»`,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.host.pagina.gemaakt', {
          paginaId: gemaakt.pagina.id,
          pad: gemaakt.pagina.pad,
          versie: uit.concept.versie,
        });
        return json({ ok: true, pagina: gemaakt.pagina, ...uit });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/host/publiceren': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'publiceren', 30);
      if ('fout' in r) return r.fout;
      try {
        const omschrijving = typeof r.body.omschrijving === 'string' && r.body.omschrijving.trim()
          ? r.body.omschrijving.trim().slice(0, 200)
          : 'Публікація живого оформлення Mijn Ruimte';
        const uit = await opslag.publiceer({
          omgevingSleutel: HOST_OMGEVING_HOOFD,
          auteurId: r.auth.user.id,
          omschrijving,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.host.gepubliceerd', {
          versie: uit.gepubliceerd.versie,
          revisieId: uit.revisie.id,
        });
        return json({ ok: true, ...uit });
      } catch (e) {
        await publicatieFoutFn({ userId: r.auth.user.id, ruimte: 'prive', bron: 'sitebouwer-host', siteId: HOST_OMGEVING_HOOFD, fout: e }).catch(() => undefined);
        return afhandelen(e);
      }
    }],

    'POST /api/owner/sitebouwer/host/revisie/herstellen': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'herstellen', 25);
      if ('fout' in r) return r.fout;
      try {
        const revisieId = String(r.body.revisieId || '');
        if (!revisieId) return json({ ok: false, error: 'REVISIE_ID_VEREIST' }, 400);
        const uit = await opslag.herstelRevisie({
          omgevingSleutel: HOST_OMGEVING_HOOFD,
          revisieId,
          auteurId: r.auth.user.id,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.host.revisie.hersteld', {
          revisieId,
          versie: uit.concept.versie,
        });
        return json({ ok: true, ...uit });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/host/reset': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'reset', 15);
      if ('fout' in r) return r.fout;
      try {
        const ookPublicatie = Boolean(r.body.ookPublicatie);
        const uit = await opslag.resetNaarStandaard({
          omgevingSleutel: HOST_OMGEVING_HOOFD,
          auteurId: r.auth.user.id,
          ookPublicatie,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.host.gereset', {
          ookPublicatie,
          versie: uit.concept.versie,
        });
        return json({ ok: true, ...uit });
      } catch (e) { return afhandelen(e); }
    }],

    /** ШІ-майстер на льоту прямо на вибраній сторінці нашого існуючого сайту: створює/оновлює розділи, віджети й тему. */
    'POST /api/owner/sitebouwer/host/ai': [async (ctx: Ctx) => {
      const r = await bewerkerToegang(ctx, 'ai', 30);
      if ('fout' in r) return r.fout;
      try {
        const opdracht = String(r.body.opdracht || '').trim();
        if (!opdracht) return json({ ok: false, error: 'OPDRACHT_LEEG' }, 400);
        const paginaSleutel = normaliseerHostPaginaSleutel(String(r.body.paginaSleutel || 'hub:overview'));
        const ontwerp = r.body.doc as HostSiteOntwerp | undefined;
        if (!ontwerp || typeof ontwerp !== 'object') return json({ ok: false, error: 'HOST_ONTWERP_ONTBREEKT' }, 400);

        const customPaginaId = typeof r.body.customPaginaId === 'string' && r.body.customPaginaId ? r.body.customPaginaId : null;
        const customPag = customPaginaId
          ? (ontwerp.aangepastePaginas || []).find((p) => p.id === customPaginaId) ?? null
          : null;

        const basisThema: SiteThemaTokens = {
          ...themaVoor('harmony-warm'),
          ...(ontwerp.thema || {}),
        };
        const pagOntwerp = haalHostPagina(ontwerp, paginaSleutel);
        const virtueelPagina: SitePagina = customPag ?? {
          id: `host-${paginaSleutel}`,
          pad: '/',
          titel: paginaSleutel,
          volgorde: 0,
          isHome: true,
          seo: { titel: paginaSleutel, beschrijving: '' },
          secties: pagOntwerp.secties.map((s) => s.sectie),
          versie: 1,
        };
        const taal = (r.body.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal;
        const modus = r.body.modus === 'widget' || r.body.modus === 'thema' ? r.body.modus : 'pagina';
        const aiModus = modus === 'widget' ? 'zandbak' : 'blokken';
        const motorVoorkeur = r.body.motorVoorkeur === 'offline' ? 'offline' : 'auto';
        const aiUit = await aiFn({
          userId: r.auth.user.id,
          opdracht: modus === 'thema' ? `Оновити кольори та стиль теми сайту: ${opdracht}` : opdracht,
          pagina: virtueelPagina,
          thema: basisThema,
          geselecteerdSectieId: typeof r.body.geselecteerdSectieId === 'string' ? r.body.geselecteerdSectieId : null,
          geselecteerdElementId: typeof r.body.geselecteerdElementId === 'string' ? r.body.geselecteerdElementId : null,
          modus: aiModus,
          motorVoorkeur,
          taal,
        });

        const plaats = (['boven-held', 'onder-held', 'boven-inhoud', 'onder-inhoud', 'voet'].includes(String(r.body.plaats))
          ? String(r.body.plaats)
          : 'onder-held') as HostInvoegSectie['plaats'];

        // Лишаємо власні кольори Mijn Ruimte недоторканими, якщо зміна стосується секції/віджета, а не палітри теми
        let volgendeThema: HostSiteOntwerp['thema'] = ontwerp.thema || {};
        if (modus === 'thema') {
          volgendeThema = aiUit.voorbeeldThema;
        } else {
          const themaDiff: Partial<SiteThemaTokens> = {};
          for (const [k, v] of Object.entries(aiUit.voorbeeldThema)) {
            if ((basisThema as unknown as Record<string, unknown>)[k] !== v) {
              (themaDiff as Record<string, unknown>)[k] = v;
            }
          }
          if (Object.keys(themaDiff).length > 0) {
            volgendeThema = { ...volgendeThema, ...themaDiff };
          }
        }

        let kandidaatDoc: HostSiteOntwerp;
        const bijgewerktThemaEnMerk = Object.keys(volgendeThema).length > 0
          ? pasHostThemaEnMerkToe(ontwerp, volgendeThema)
          : ontwerp;
        if (customPag) {
          kandidaatDoc = {
            ...bijgewerktThemaEnMerk,
            schema: HOST_SITE_SCHEMA,
            thema: volgendeThema,
            aangepastePaginas: (ontwerp.aangepastePaginas || []).map((pg) => (pg.id === customPag.id ? aiUit.voorbeeldPagina : pg)),
          };
        } else {
          const bestaandMap = new Map(pagOntwerp.secties.map((s) => [s.sectie.id, s]));
          const nieuwSecties: HostInvoegSectie[] = aiUit.voorbeeldPagina.secties.map((sec, i) => {
            const oud = bestaandMap.get(sec.id);
            return oud ? { ...oud, sectie: sec } : { id: sec.id, plaats, volgorde: i, sectie: sec };
          });
          kandidaatDoc = {
            ...bijgewerktThemaEnMerk,
            schema: HOST_SITE_SCHEMA,
            thema: volgendeThema,
            paginas: {
              ...ontwerp.paginas,
              [paginaSleutel]: {
                ...pagOntwerp,
                secties: nieuwSecties,
              },
            },
          };
        }
        await audit(r.auth.user.id, 'owner.sitebouwer.host.ai', {
          paginaSleutel,
          modus,
          bron: aiUit.bron,
          operaties: aiUit.voorstel.operaties.length,
        });
        return json({
          ok: true,
          bron: aiUit.bron,
          samenvatting: aiUit.voorstel.samenvatting,
          voorbeeldDoc: kandidaatDoc,
        });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
