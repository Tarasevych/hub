// SITEBOUWER-002 (Етап 2) — захищені маршрути CMS, вертикалей, форм v4 `/api/owner/sitebouwer/{cms,formulieren}/*`
// та публічний прийом заявок `/api/vitrine/inzending` (honeypot + rate limit + міст CRM).
import { createHash } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import type { Lade } from '../shared/ruimte-scheiding';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';
import {
  pgSiteBouwerCmsOpslag,
  type SiteBouwerCmsOpslag,
} from './sitebouwer-cms-opslag';
import {
  CMS_VERTICALEN,
  exporteerCmsCsv,
  exporteerCmsJson,
  exporteerInzendingenCsv,
  type CmsFilterRegel,
  type CmsItemStatus,
  type CmsRechten,
  type CmsVeld,
  type CmsVerticalId,
  type FormulierInstellingenV4,
  type FormulierInzending,
  type FormulierStapV4,
  type FormulierVeldV4,
} from '../shared/sitebouwer-cms';
import { veiligeHref, type BouwerTaal } from '../shared/sitebouwer-model';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface CrmLeadUitkomst {
  klantId?: string;
  klantHref?: string;
  meldingEventId?: string;
  meldingHref?: string;
  crmStatus?: string;
}

export interface CrmLeadPayload {
  ownerUserId: string;
  ruimte: string;
  siteId: string;
  formulierId: string;
  formulierTitel: string;
  inzendingId: string;
  contact: FormulierInzending['contact'];
  waarden: Record<string, unknown>;
  bronPad?: string;
  crmSync?: boolean;
}

export interface SiteBouwerCmsRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerCmsOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
  crmLeadFn?: (payload: CrmLeadPayload) => Promise<CrmLeadUitkomst | void>;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
const parseVersie = (v: unknown): number => (v === undefined || v === null || v === '' ? 1 : Number(v));

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerCmsRoutes(deps: SiteBouwerCmsRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerCmsOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 90) => {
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
    const lim = await rlFn(`sitebouwer:cms:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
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
    'POST /api/owner/sitebouwer/cms/collecties/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'col-overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const collecties = await opslag.lijstCollecties(r.lade, siteId);
        return json({ ok: true, ruimte: r.lade.ruimte, collecties });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/collecties/maken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'col-maken', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const collectie = await opslag.maakCollectie(r.lade, {
          siteId,
          sleutel: String(r.body.sleutel || r.body.naam || ''),
          naam: String(r.body.naam || ''),
          omschrijving: typeof r.body.omschrijving === 'string' ? r.body.omschrijving : undefined,
          verticalId: typeof r.body.verticalId === 'string' ? (r.body.verticalId as CmsVerticalId) : undefined,
          velden: Array.isArray(r.body.velden) ? (r.body.velden as CmsVeld[]) : [],
          rechten: r.body.rechten && typeof r.body.rechten === 'object' ? (r.body.rechten as Partial<CmsRechten>) : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.collectie.gemaakt', r.lade, { siteId: collectie.siteId, collectieId: collectie.id });
        return json({ ok: true, collectie });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/collecties/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'col-bewaren', 60);
      if ('fout' in r) return r.fout;
      try {
        const collectie = await opslag.bewaarCollectie(r.lade, {
          siteId: String(r.body.siteId || ''),
          collectieId: String(r.body.collectieId || ''),
          verwachteVersie: parseVersie(r.body.verwachteVersie),
          naam: typeof r.body.naam === 'string' ? r.body.naam : undefined,
          omschrijving: typeof r.body.omschrijving === 'string' ? r.body.omschrijving : undefined,
          velden: Array.isArray(r.body.velden) ? (r.body.velden as CmsVeld[]) : undefined,
          rechten: r.body.rechten && typeof r.body.rechten === 'object' ? (r.body.rechten as Partial<CmsRechten>) : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.collectie.bewaard', r.lade, { siteId: collectie.siteId, collectieId: collectie.id, versie: collectie.versie });
        return json({ ok: true, collectie });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/collecties/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'col-verwijderen', 25);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const collectieId = String(r.body.collectieId || '');
        const gewist = await opslag.verwijderCollectie(r.lade, siteId, collectieId);
        if (gewist) await audit(r.auth.user.id, 'owner.sitebouwer.cms.collectie.verwijderd', r.lade, { siteId, collectieId });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/vertical/installeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'vertical', 25);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const verticalId = String(r.body.verticalId || '') as CmsVerticalId;
        if (!CMS_VERTICALEN.some((v) => v.id === verticalId)) {
          return json({ ok: false, error: 'ONBEKENDE_VERTICAL' }, 400);
        }
        const res = await opslag.zaaiVerticalCollectie(r.lade, {
          siteId,
          verticalId,
          taal: (r.body.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal,
          overschrijf: r.body.overschrijf === true,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.vertical.geinstalleerd', r.lade, { siteId: res.collectie.siteId, verticalId, collectieId: res.collectie.id });
        return json({ ok: true, collectie: res.collectie, items: res.items });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const status = r.body.status === 'concept' || r.body.status === 'gepubliceerd' ? r.body.status : 'alle';
        const res = await opslag.lijstItems(r.lade, {
          siteId: String(r.body.siteId || ''),
          collectieId: String(r.body.collectieId || ''),
          status,
          zoek: typeof r.body.zoek === 'string' ? r.body.zoek : undefined,
          filter: Array.isArray(r.body.filter) ? (r.body.filter as CmsFilterRegel[]) : undefined,
          sorteer: r.body.sorteer && typeof r.body.sorteer === 'object'
            ? (r.body.sorteer as { veld: string; richting: 'asc' | 'desc' })
            : undefined,
          pagina: typeof r.body.pagina === 'number' ? r.body.pagina : undefined,
          limiet: typeof r.body.limiet === 'number' ? r.body.limiet : undefined,
        });
        return json({ ok: true, items: res.items, totaal: res.totaal });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/maken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-maken', 90);
      if ('fout' in r) return r.fout;
      try {
        const item = await opslag.maakItem(r.lade, {
          siteId: String(r.body.siteId || ''),
          collectieId: String(r.body.collectieId || ''),
          slug: typeof r.body.slug === 'string' ? r.body.slug : undefined,
          status: r.body.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
          waarden: bObj(r.body.waarden),
          volgorde: typeof r.body.volgorde === 'number' ? r.body.volgorde : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.item.gemaakt', r.lade, { siteId: item.siteId, collectieId: item.collectieId, itemId: item.id });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-bewaren', 120);
      if ('fout' in r) return r.fout;
      try {
        const item = await opslag.bewaarItem(r.lade, {
          siteId: String(r.body.siteId || ''),
          collectieId: String(r.body.collectieId || ''),
          itemId: String(r.body.itemId || ''),
          verwachteVersie: parseVersie(r.body.verwachteVersie),
          slug: typeof r.body.slug === 'string' ? r.body.slug : undefined,
          waarden: bObj(r.body.waarden),
          volgorde: typeof r.body.volgorde === 'number' ? r.body.volgorde : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.item.bewaard', r.lade, { siteId: item.siteId, collectieId: item.collectieId, itemId: item.id, versie: item.versie });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/publiceren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-publiceren', 60);
      if ('fout' in r) return r.fout;
      try {
        const res = await opslag.publiceerCmsItems(r.lade, {
          siteId: String(r.body.siteId || ''),
          collectieId: String(r.body.collectieId || ''),
          itemIds: Array.isArray(r.body.itemIds) ? r.body.itemIds.map(String) : undefined,
          actie: r.body.actie === 'depubliceer' ? 'depubliceer' : 'publiceer',
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.items.gepubliceerd', r.lade, {
          siteId: r.body.siteId,
          collectieId: r.body.collectieId,
          bijgewerkt: res.bijgewerkt,
          actie: r.body.actie === 'depubliceer' ? 'depubliceer' : 'publiceer',
        });
        return json({ ok: true, bijgewerkt: res.bijgewerkt, items: res.items });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-verwijderen', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const collectieId = String(r.body.collectieId || '');
        const itemId = String(r.body.itemId || '');
        const gewist = await opslag.verwijderItem(r.lade, siteId, collectieId, itemId);
        if (gewist) await audit(r.auth.user.id, 'owner.sitebouwer.cms.item.verwijderd', r.lade, { siteId, collectieId, itemId });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/importeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-importeren', 20);
      if ('fout' in r) return r.fout;
      try {
        const formaat = r.body.formaat === 'json' ? 'json' : 'csv';
        const standaardStatus = r.body.standaardStatus === 'gepubliceerd' || r.body.standaardStatus === 'concept'
          ? (r.body.standaardStatus as CmsItemStatus)
          : undefined;
        const res = await opslag.importeerItemsBulk(r.lade, {
          siteId: String(r.body.siteId || ''),
          collectieId: String(r.body.collectieId || ''),
          formaat,
          inhoud: String(r.body.inhoud || ''),
          standaardStatus,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.cms.items.geimporteerd', r.lade, { formaat, aangemaakt: res.aangemaakt });
        return json({ ok: true, aangemaakt: res.aangemaakt, fouten: res.fouten, items: res.items });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/cms/items/exporteren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'items-exporteren', 30);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const collectieId = String(r.body.collectieId || '');
        const col = await opslag.laadCollectie(r.lade, siteId, collectieId);
        if (!col) return json({ ok: false, error: 'COLLECTIE_NIET_GEVONDEN' }, 404);
        const { items } = await opslag.lijstItems(r.lade, { siteId, collectieId, status: 'alle' });
        const formaat = r.body.formaat === 'json' ? 'json' : 'csv';
        const inhoud = formaat === 'json' ? exporteerCmsJson(col, items) : exporteerCmsCsv(col, items);
        return json({
          ok: true,
          formaat,
          inhoud,
          bestandsnaam: `${col.sleutel}.${formaat}`,
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'form-overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const formulieren = await opslag.lijstFormulieren(r.lade, String(r.body.siteId || ''));
        return json({ ok: true, ruimte: r.lade.ruimte, formulieren });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/maken': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'form-maken', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const formulier = await opslag.maakFormulier(r.lade, {
          siteId,
          sleutel: String(r.body.sleutel || r.body.titel || ''),
          titel: String(r.body.titel || ''),
          omschrijving: typeof r.body.omschrijving === 'string' ? r.body.omschrijving : undefined,
          velden: Array.isArray(r.body.velden) ? (r.body.velden as FormulierVeldV4[]) : [],
          stappen: Array.isArray(r.body.stappen) ? (r.body.stappen as FormulierStapV4[]) : [],
          instellingen: r.body.instellingen && typeof r.body.instellingen === 'object'
            ? (r.body.instellingen as Partial<FormulierInstellingenV4>)
            : undefined,
          actief: r.body.actief !== false,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.formulier.gemaakt', r.lade, { siteId: formulier.siteId, formulierId: formulier.id });
        return json({ ok: true, formulier });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'form-bewaren', 60);
      if ('fout' in r) return r.fout;
      try {
        const formulier = await opslag.bewaarFormulier(r.lade, {
          siteId: String(r.body.siteId || ''),
          formulierId: String(r.body.formulierId || ''),
          verwachteVersie: parseVersie(r.body.verwachteVersie),
          titel: typeof r.body.titel === 'string' ? r.body.titel : undefined,
          omschrijving: typeof r.body.omschrijving === 'string' ? r.body.omschrijving : undefined,
          velden: Array.isArray(r.body.velden) ? (r.body.velden as FormulierVeldV4[]) : undefined,
          stappen: Array.isArray(r.body.stappen) ? (r.body.stappen as FormulierStapV4[]) : undefined,
          instellingen: r.body.instellingen && typeof r.body.instellingen === 'object'
            ? (r.body.instellingen as Partial<FormulierInstellingenV4>)
            : undefined,
          actief: typeof r.body.actief === 'boolean' ? r.body.actief : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.formulier.bewaard', r.lade, { siteId: formulier.siteId, formulierId: formulier.id, versie: formulier.versie });
        return json({ ok: true, formulier });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'form-verwijderen', 25);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const formulierId = String(r.body.formulierId || '');
        const gewist = await opslag.verwijderFormulier(r.lade, siteId, formulierId);
        if (gewist) await audit(r.auth.user.id, 'owner.sitebouwer.formulier.verwijderd', r.lade, { siteId, formulierId });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/inzendingen/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'inz-overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const inzendingen = await opslag.lijstInzendingen(r.lade, {
          siteId: String(r.body.siteId || ''),
          formulierId: typeof r.body.formulierId === 'string' ? r.body.formulierId : undefined,
          status: (['nieuw', 'gelezen', 'afgehandeld', 'spam', 'alle'].includes(String(r.body.status))
            ? String(r.body.status)
            : 'alle') as FormulierInzending['status'] | 'alle',
        });
        return json({ ok: true, inzendingen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/inzendingen/status': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'inz-status', 60);
      if ('fout' in r) return r.fout;
      try {
        const status = String(r.body.status || '') as FormulierInzending['status'];
        if (!['nieuw', 'gelezen', 'afgehandeld', 'spam'].includes(status)) {
          return json({ ok: false, error: 'ONGELDIGE_STATUS' }, 400);
        }
        const siteId = String(r.body.siteId || '');
        const inzendingId = String(r.body.inzendingId || '');
        const inzending = await opslag.wijzigInzendingStatus(r.lade, { siteId, inzendingId, status });
        if (!inzending) return json({ ok: false, error: 'INZENDING_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.inzending.status', r.lade, { siteId, inzendingId, status });
        return json({ ok: true, inzending });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/inzendingen/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'inz-verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const inzendingId = String(r.body.inzendingId || '');
        const gewist = await opslag.verwijderInzending(r.lade, siteId, inzendingId);
        if (gewist) await audit(r.auth.user.id, 'owner.sitebouwer.inzending.verwijderd', r.lade, { siteId, inzendingId });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/inzendingen/crm-sync': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'inz-crm-sync', 30);
      if ('fout' in r) return r.fout;
      try {
        if (!deps.crmLeadFn) {
          return json({ ok: false, error: 'CRM_BRUG_NIET_GECONFIGUREERD' }, 503);
        }
        const siteId = String(r.body.siteId || '');
        const inzendingId = String(r.body.inzendingId || '');
        const lijst = await opslag.lijstInzendingen(r.lade, { siteId });
        const inz = lijst.find((it) => it.id === inzendingId);
        if (!inz) return json({ ok: false, error: 'INZENDING_NIET_GEVONDEN' }, 404);
        const form = await opslag.laadFormulier(r.lade, siteId, inz.formulierId);
        const brug = await deps.crmLeadFn({
          ownerUserId: r.lade.userId,
          ruimte: r.lade.ruimte,
          siteId,
          formulierId: inz.formulierId,
          formulierTitel: form?.titel || 'Форма сайту',
          inzendingId: inz.id,
          contact: inz.contact,
          waarden: inz.waarden,
          bronPad: inz.bronPad,
          crmSync: true,
        });
        const bijgewerkt =
          brug && opslag.koppelInzending
            ? (await opslag.koppelInzending(r.lade, inz.id, {
                klantId: brug.klantId,
                meldingEventId: brug.meldingEventId,
              })) ?? inz
            : inz;
        await audit(r.auth.user.id, 'owner.sitebouwer.inzending.crm_sync', r.lade, {
          siteId,
          inzendingId,
          klantId: brug?.klantId || '',
        });
        return json({ ok: true, inzending: bijgewerkt, brug: brug ?? null });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/inzendingen/exporteren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'inz-exporteren', 30);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const formulierId = String(r.body.formulierId || '');
        const form = await opslag.laadFormulier(r.lade, siteId, formulierId);
        if (!form) return json({ ok: false, error: 'FORMULIER_NIET_GEVONDEN' }, 404);
        const inzendingen = await opslag.lijstInzendingen(r.lade, { siteId, formulierId });
        return json({
          ok: true,
          inhoud: exporteerInzendingenCsv(form, inzendingen),
          bestandsnaam: `${form.sleutel}-inzendingen.csv`,
        });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/formulieren/test-inzending': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'form-test', 60);
      if ('fout' in r) return r.fout;
      try {
        if (!opslag.noteerTestInzending) {
          return json({ ok: false, error: 'TEST_MODUS_NIET_ONDERSTEUND' }, 501);
        }
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const waarden = r.body.waarden && typeof r.body.waarden === 'object' && !Array.isArray(r.body.waarden)
          ? (r.body.waarden as Record<string, unknown>)
          : r.body;
        const res = await opslag.noteerTestInzending(r.lade, {
          siteId,
          formulierId: typeof r.body.formulierId === 'string' ? r.body.formulierId : undefined,
          formulierSleutel: typeof r.body.formulierSleutel === 'string' ? r.body.formulierSleutel : undefined,
          waarden,
          bronPad: typeof r.body.bronPad === 'string' ? r.body.bronPad : '/voorvertoning',
        });
        if (!res.ok) {
          return json({ ok: false, error: res.error, details: res.details ?? null }, res.status);
        }
        // Важливо: тестовий режим пропускає бойові побічні дії CRM і Пошти.
        await audit(r.auth.user.id, 'owner.sitebouwer.formulieren.test', r.lade, {
          siteId: res.formulier.siteId,
          formulierId: res.formulier.id,
          inzendingId: res.inzending.id,
        });
        return json({
          ok: true,
          isTestModus: true,
          inzendingId: res.inzending.id,
          inzending: res.inzending,
          bericht: res.formulier.instellingen.succesBericht,
          doorstuurUrl: null,
        });
      } catch (e) { return afhandelen(e); }
    }],
  };
}

function haalClientIp(event: Record<string, unknown>): string {
  const headers = (event.headers || {}) as Record<string, string | undefined>;
  const h = (naam: string) => String(headers[naam] || headers[naam.toLowerCase()] || headers[naam.toUpperCase()] || '');
  const rc = (event.requestContext || {}) as { http?: { sourceIp?: string } };
  const sourceIp = String(rc.http?.sourceIp || '').trim();
  const cf = h('cf-connecting-ip').trim();
  const xff = h('x-forwarded-for').split(',')[0].trim();
  return sourceIp || cf || xff || 'onbekend';
}

/** Публічний обробник відвідувачів `POST /api/vitrine/inzending` (honeypot + rate limit + CRM-міст). */
export async function behandelPubliekeFormulierInzending(
  ctx: Ctx,
  deps: {
    opslag?: SiteBouwerCmsOpslag;
    rateLimitFn?: typeof rateLimit;
    auditFn?: typeof auditToevoegen;
    vlagPubliekAan?: () => Promise<boolean>;
    crmLeadFn?: (payload: CrmLeadPayload) => Promise<CrmLeadUitkomst | void>;
    meldingZonderCrmFn?: (payload: CrmLeadPayload) => Promise<CrmLeadUitkomst | void>;
  } = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) {
      return json({ ok: false, error: 'VLAG_UIT' }, 403);
    }
  }

  const opslag = deps.opslag ?? pgSiteBouwerCmsOpslag;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const body = bObj(ctx.body);
  const ipHash = createHash('sha256').update(haalClientIp(ctx.event)).digest('hex').slice(0, 24);
  const sleutel = String(body.formulierId || body.formulierSleutel || 'algemeen').slice(0, 60);

  const ipLim = await rlFn(`vitrine:inzending-ip:${ipHash}`, 30, 60);
  if (!ipLim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: ipLim.retryAfter }, 429);
  }
  const lim = await rlFn(`vitrine:inzending:${ipHash}:${sleutel}`, 15, 60);
  if (!lim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);
  }

  const ruweWaarden = body.waarden && typeof body.waarden === 'object' && !Array.isArray(body.waarden)
    ? (body.waarden as Record<string, unknown>)
    : body;
  // Захист: неавтентифікований відвідувач на публічному маршруті ніколи не може активувати isTestModus чи обійти CRM.
  const waarden = { ...ruweWaarden };
  delete waarden.isTestModus;
  delete waarden.is_test_modus;
  const res = await opslag.noteerPubliekeInzending({
    siteId: typeof body.siteId === 'string' ? body.siteId : undefined,
    siteSlug: typeof body.siteSlug === 'string' ? body.siteSlug : undefined,
    formulierId: typeof body.formulierId === 'string' ? body.formulierId : undefined,
    formulierSleutel: typeof body.formulierSleutel === 'string' ? body.formulierSleutel : undefined,
    waarden,
    bronPad: typeof body.bronPad === 'string' ? body.bronPad : '/',
    ipHash,
  });

  if (!res.ok) {
    return json({ ok: false, error: res.error, details: res.details ?? null }, res.status);
  }

  const leadPayload: CrmLeadPayload = {
    ownerUserId: res.ownerUserId,
    ruimte: res.ruimte,
    siteId: res.formulier.siteId,
    formulierId: res.formulier.id,
    formulierTitel: res.formulier.titel,
    inzendingId: res.inzending.id,
    contact: res.inzending.contact,
    waarden: res.inzending.waarden,
    bronPad: res.inzending.bronPad,
    crmSync: res.formulier.instellingen.crmSync !== false,
  };
  let brugUit: CrmLeadUitkomst | void = undefined;
  if (res.formulier.instellingen.crmSync !== false && deps.crmLeadFn) {
    brugUit = await deps.crmLeadFn(leadPayload).catch(() => undefined);
  } else if (deps.meldingZonderCrmFn) {
    brugUit = await deps.meldingZonderCrmFn(leadPayload).catch(() => undefined);
  }
  if (brugUit && opslag.koppelInzending && (brugUit.klantId || brugUit.meldingEventId)) {
    await opslag
      .koppelInzending(
        { userId: res.ownerUserId, ruimte: res.ruimte === 'technisch' ? 'technisch' : 'prive' },
        res.inzending.id,
        { klantId: brugUit.klantId, meldingEventId: brugUit.meldingEventId },
      )
      .catch(() => undefined);
  }

  await auditFn({
    ownerId: res.ownerUserId,
    actorId: 'vitrine-bezoeker',
    action: 'vitrine.formulier.ingezonden',
    type: 'sitebouwer',
    result: 'success',
    details: {
      siteId: res.formulier.siteId,
      formulierId: res.formulier.id,
      inzendingId: res.inzending.id,
      ruimte: res.ruimte,
    },
  }).catch(() => undefined);

  const rawDoorstuur = res.formulier.instellingen.doorstuurUrl?.trim();
  const veiligeDoorstuur = rawDoorstuur ? veiligeHref(rawDoorstuur) : '';
  return json({
    ok: true,
    inzendingId: res.inzending.id,
    bericht: res.formulier.instellingen.succesBericht,
    doorstuurUrl: veiligeDoorstuur && veiligeDoorstuur !== '#' ? veiligeDoorstuur : null,
  });
}
