// HULPFORM-001 — комплексна перевірка міні-довідки SiteBouwer, мосту форм v4 і довідки до CRM,
// Центру сповіщень (служба 'hub'), помилок публікації та зворотного пошуку Пошта ↔ CRM.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { SERVICE_HOSTS } from '../../backend/deployment-identiteit';
import { sourceOfAudit } from '../../backend/site-activiteit';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import { behandelPubliekeFormulierInzending, createSiteBouwerCmsRoutes } from '../../backend/sitebouwer-cms-routes';
import {
  behandelPubliekeHulpInzending,
  createSiteBouwerHulpRoutes,
  geheugenSiteBouwerHulpOpslag,
  meldSiteBouwerPublicatieFout,
  verwerkSiteBouwerCrmEnMeldingBrug,
} from '../../backend/sitebouwer-hulp-brug';
import { createSiteBouwerHostRoutes } from '../../backend/sitebouwer-host-routes';
import { createSiteBouwerRoutes } from '../../backend/sitebouwer-routes';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import { zoekKlantVoorEmailInLade } from '../../backend/mail-bruggen';
import { dienstVoorSoort } from '../../shared/melding-link';
import { herkenSubdomein } from '../../shared/meldingen-ecosysteem/tolk';
import { standaardMeldingen } from '../../shared/menu-meldingen-voorkeuren';
import { standaardFormulierSchema } from '../../shared/sitebouwer-cms';
import {
  SITEBOUWER_HULP_VLAG,
  genereerHulpAntwoord,
  valideerHulpVraagInvoer,
  zoekHulpKaarten,
} from '../../shared/sitebouwer-hulp-model';

const WORTEL = process.cwd();
const parseJson = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

async function scenarioModelEnValidatie(): Promise<void> {
  assert.equal(SITEBOUWER_HULP_VLAG, 'sitebouwer-hulp-v1');
  assert.ok(zoekHulpKaarten('CRM', 'formulieren').length > 0);
  assert.ok(zoekHulpKaarten('publiceren', 'publicatie').length > 0);

  const spam = valideerHulpVraagInvoer({
    afzenderNaam: 'Бот',
    afzenderEmail: 'bot@example.com',
    onderwerp: 'Спам',
    vraagTekst: 'Текст',
    __hp_website: 'https://spam.invalid',
  });
  assert.equal(spam.ok, false);
  if (!spam.ok) assert.equal(spam.isSpam, true);

  const ok = valideerHulpVraagInvoer({
    afzenderNaam: 'Олена Коваль',
    afzenderEmail: 'OLENA@EXAMPLE.COM',
    onderwerp: 'Помилка публікації сайту',
    vraagTekst: 'Де переглянути код помилки після натискання Опублікувати?',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.genormaliseerd.afzenderEmail, 'olena@example.com');
    assert.ok(genereerHulpAntwoord(ok.genormaliseerd.onderwerp, ok.genormaliseerd.vraagTekst, 'uk').includes('Центр'));
    assert.ok(genereerHulpAntwoord(ok.genormaliseerd.onderwerp, ok.genormaliseerd.vraagTekst, 'nl').includes('Meldingencentrum'));
  }
}

async function scenarioPubliekFormulierCrmEnMelding(): Promise<void> {
  const siteOpslag = geheugenSiteBouwerOpslag();
  const lade = { userId: 'eigenaar-1', ruimte: 'prive' as const };
  const doc = await siteOpslag.maakSite(lade, { titel: 'Вітрина', sjabloonId: 'blanco', taal: 'uk' });
  await siteOpslag.publiceerSite(lade, doc.site.id, 'Старт');

  const cmsOpslag = geheugenSiteBouwerCmsOpslag({
    vindSiteOpSlug: async (slug) => {
      const g = await siteOpslag.haalGepubliceerdeSiteOpSlug(slug);
      return g ? { id: g.doc.site.id, status: g.doc.site.status } : null;
    },
  });
  const schemaBasis = standaardFormulierSchema(doc.site.id, 'uk');
  const form = await cmsOpslag.maakFormulier(lade, {
    siteId: doc.site.id,
    sleutel: schemaBasis.sleutel,
    titel: 'Запис на консультацію',
    velden: schemaBasis.velden,
    stappen: schemaBasis.stappen,
    instellingen: schemaBasis.instellingen,
  });

  const crmKlanten: Array<{ id: string; naam: string; mail: string }> = [];
  const schrijfCalls: Array<{ bewerking: string; velden: Record<string, unknown> }> = [];
  const graafKoppelingen: Array<Record<string, unknown>> = [];
  const ecosysteemEvents: Array<Record<string, unknown>> = [];
  const belMeldingen: Array<{ userId: string; kind: string; title: string; link?: string }> = [];

  const pubRes = await behandelPubliekeFormulierInzending(
    {
      event: { headers: { 'x-forwarded-for': '198.51.100.12' } },
      body: {
        formulierId: form.id,
        bronPad: '/contact',
        waarden: {
          naam: 'Тарас Шевчук',
          email: 'taras.shevchuk@example.com',
          bericht: 'Хочу замовити консультацію щодо сайту.',
          gdpr: true,
        },
      },
    },
    {
      opslag: cmsOpslag,
      rateLimitFn: async () => ({ ok: true, hits: 1, limit: 30, retryAfter: 0 }),
      auditFn: async () => ({ id: 'aud-1', seq: 1, hash: 'h1' }),
      vlagPubliekAan: async () => true,
      crmLeadFn: async (payload) =>
        verwerkSiteBouwerCrmEnMeldingBrug(
          {
            ownerUserId: payload.ownerUserId,
            ruimte: 'prive',
            bronSoort: 'formulier',
            bronId: payload.inzendingId,
            siteId: payload.siteId,
            titel: payload.formulierTitel,
            contact: payload.contact,
            berichtTekst: String(payload.waarden.bericht || payload.formulierTitel),
            bronPad: payload.bronPad,
            crmSync: true,
          },
          {
            kluisStandFn: async () => 'open',
            leesKlantgegevensFn: async () => ({ klanten: crmKlanten as never[], kansen: [], momenten: [], taken: [] }),
            schrijfKlantopdrachtFn: async (_l, bewerking, velden) => {
              schrijfCalls.push({ bewerking, velden });
              const nieuwId = '11111111-1111-4111-8111-111111111111';
              crmKlanten.push({
                id: nieuwId,
                naam: String(velden.naam || ''),
                mail: String(velden.mail || ''),
              });
              return { id: nieuwId };
            },
            ecosysteemAanFn: async () => true,
            registreerKoppelingFn: async (_l, p) => {
              graafKoppelingen.push(p as unknown as Record<string, unknown>);
              return { ok: true, hergebruikt: false };
            },
            slaGebeurtenisOpFn: async (_l, invoer) => {
              ecosysteemEvents.push(invoer);
              return { id: 'ev-form-1' } as never;
            },
            meldingVoorkeurenFn: async () => standaardMeldingen(),
            meldFn: async (userId, kind, title, _msg, link) => {
              belMeldingen.push({ userId, kind, title, link });
            },
            koppelInDbFn: async () => undefined,
          },
        ),
    },
  );

  assert.equal(pubRes.statusCode, 200);
  const pubJson = parseJson(pubRes.body);
  assert.equal(pubJson.ok, true);
  assert.equal(pubJson.klantId, undefined);

  assert.equal(schrijfCalls.length, 1);
  assert.equal(schrijfCalls[0].bewerking, 'aanvraag');
  assert.equal(crmKlanten[0].mail, 'taras.shevchuk@example.com');
  assert.equal(graafKoppelingen.length, 1);
  assert.equal(ecosysteemEvents.length, 1);
  assert.equal(ecosysteemEvents[0].subdomein, 'hub');
  assert.equal(ecosysteemEvents[0].bron, 'sitebouwer');
  assert.equal(belMeldingen[0].kind, 'sitebouwer_inzending');
  assert.equal(belMeldingen[0].link, `https://${SERVICE_HOSTS.crm}/klanten?klant=11111111-1111-4111-8111-111111111111`);

  const routes = createSiteBouwerCmsRoutes({
    requireSession: async () => ({ user: { id: 'eigenaar-1' } }),
    vlagAan: async () => true,
    opslag: cmsOpslag,
    ladeFn: async (u) => ({ userId: u, ruimte: 'prive' }),
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 90, retryAfter: 0 }),
  });
  const overzichtRes = await routes['POST /api/owner/sitebouwer/formulieren/inzendingen/overzicht'][0]({
    event: {},
    body: { siteId: doc.site.id },
  });
  const overzichtData = parseJson(overzichtRes.body);
  const inz = (overzichtData.inzendingen as Array<Record<string, unknown>>)[0];
  assert.equal(inz.klantId, '11111111-1111-4111-8111-111111111111');
  assert.equal(inz.klantHref, '/klanten?klant=11111111-1111-4111-8111-111111111111');
  assert.equal(inz.meldingEventId, 'ev-form-1');
  assert.equal(inz.meldingHref, '/melding?gebeurtenis=ev-form-1');
}

async function scenarioMiniHulpEnKluisFallback(): Promise<void> {
  let kluisOpen = false;
  const crmKlanten: Array<{ id: string; naam: string; mail: string }> = [];
  const meldingEvents: Array<Record<string, unknown>> = [];
  const helpOpslag = geheugenSiteBouwerHulpOpslag(async ({ siteSlug }) =>
    siteSlug === 'mijn-site'
      ? { ownerUserId: 'eigenaar-2', ruimte: 'prive', siteId: '22222222-2222-4222-8222-222222222222', taal: 'uk' }
      : null,
  );

  const brugDeps = {
    kluisStandFn: async () => (kluisOpen ? ('open' as const) : ('gesloten' as const)),
    leesKlantgegevensFn: async () => ({ klanten: crmKlanten as never[], kansen: [], momenten: [], taken: [] }),
    schrijfKlantopdrachtFn: async (_l: unknown, _b: unknown, velden: Record<string, unknown>) => {
      const id = '33333333-3333-4333-8333-333333333333';
      crmKlanten.push({ id, naam: String(velden.naam || ''), mail: String(velden.mail || '') });
      return { id };
    },
    ecosysteemAanFn: async () => true,
    registreerKoppelingFn: async () => ({ ok: true, hergebruikt: false }),
    slaGebeurtenisOpFn: async (_l: unknown, invoer: Record<string, unknown>) => {
      meldingEvents.push(invoer);
      return { id: `ev-hulp-${meldingEvents.length}` } as never;
    },
    meldingVoorkeurenFn: async () => standaardMeldingen(),
    meldFn: async () => undefined,
    koppelInDbFn: async () => undefined,
  };

  const pubHulpRes = await behandelPubliekeHulpInzending(
    {
      event: { headers: { 'x-forwarded-for': '203.0.113.55' } },
      body: {
        siteSlug: 'mijn-site',
        afzenderNaam: 'Ірина Мельник',
        afzenderEmail: 'iryna@example.com',
        onderwerp: 'Не працює форма CRM',
        vraagTekst: 'Що робити, якщо сховище ключів було зачинене?',
      },
    },
    {
      vlagPubliekAan: async () => true,
      opslag: helpOpslag,
      rateLimitFn: async () => ({ ok: true, hits: 1, limit: 20, retryAfter: 0 }),
      auditFn: async () => ({ id: 'ah-1', seq: 1, hash: 'hh1' }),
      brugDeps,
    },
  );

  assert.equal(pubHulpRes.statusCode, 200);
  const pubData = parseJson(pubHulpRes.body);
  assert.equal(pubData.ok, true);
  assert.equal(pubData.meldingEventId, 'ev-hulp-1');
  assert.equal(crmKlanten.length, 0);
  assert.equal(meldingEvents[0].subdomein, 'hub');

  let vlagAan = false;
  const ownerHulpRoutes = createSiteBouwerHulpRoutes({
    requireSession: async () => ({ user: { id: 'eigenaar-2' } }),
    vlagAan: async () => vlagAan,
    opslag: helpOpslag,
    ladeFn: async (u) => ({ userId: u, ruimte: 'prive' }),
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 90, retryAfter: 0 }),
    auditFn: async () => ({ id: 'ah-2', seq: 2, hash: 'hh2' }),
    brugDeps,
  });

  const vlagUitRes = await ownerHulpRoutes['POST /api/owner/sitebouwer/hulp/overzicht'][0]({ event: {}, body: {} });
  assert.equal(vlagUitRes.statusCode, 403);
  assert.equal(parseJson(vlagUitRes.body).error, 'VLAG_UIT');

  vlagAan = true;
  kluisOpen = true;
  const syncRes = await ownerHulpRoutes['POST /api/owner/sitebouwer/hulp/crm-sync'][0]({
    event: {},
    body: { vraagId: pubData.vraagId },
  });
  assert.equal(syncRes.statusCode, 200);
  const syncData = parseJson(syncRes.body);
  const bijgewerkteVraag = syncData.vraag as Record<string, unknown>;
  assert.equal(bijgewerkteVraag.klantId, '33333333-3333-4333-8333-333333333333');
  assert.equal(bijgewerkteVraag.klantHref, '/klanten?klant=33333333-3333-4333-8333-333333333333');
}

async function scenarioHubClassificatieEnPublicatieFout(): Promise<void> {
  assert.equal(sourceOfAudit('vitrine.formulier.ingezonden'), 'hub');
  assert.equal(sourceOfAudit('vitrine.hulp.ingezonden'), 'hub');
  assert.equal(sourceOfAudit('owner.sitebouwer.publicatie.fout'), 'hub');
  assert.equal(sourceOfAudit('sitebouwer.site.aangemaakt'), 'hub');
  assert.equal(dienstVoorSoort('owner.sitebouwer.publicatie.fout'), 'hub');
  assert.equal(herkenSubdomein('sitebouwer', ''), 'hub');

  const auditLogs: Array<{ action: string; result?: string }> = [];
  const events: Array<Record<string, unknown>> = [];
  const meldingen: Array<{ kind: string; title: string }> = [];

  const foutRoutes = createSiteBouwerRoutes({
    requireSession: async () => ({ user: { id: 'eigenaar-3' } }),
    vlagAan: async () => true,
    opslag: geheugenSiteBouwerOpslag(),
    ladeFn: async (u) => ({ userId: u, ruimte: 'prive' }),
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 20, retryAfter: 0 }),
    publicatieFoutFn: async (invoer) =>
      meldSiteBouwerPublicatieFout(invoer, {
        auditFn: async (a) => {
          auditLogs.push({ action: a.action, result: a.result });
          return { id: 'a-fout', seq: 1, hash: 'hf' };
        },
        slaGebeurtenisOpFn: async (_l, ev) => {
          events.push(ev);
          return { id: 'ev-pub-fout-1' } as never;
        },
        meldingVoorkeurenFn: async () => standaardMeldingen(),
        meldFn: async (_u, kind, title) => {
          meldingen.push({ kind, title });
        },
      }),
  });

  const pubFoutRes = await foutRoutes['POST /api/owner/sitebouwer/site/publiceren'][0]({
    event: {},
    body: { siteId: 'onbestaand-site-id' },
  });
  assert.equal(pubFoutRes.statusCode, 404);
  assert.deepEqual(auditLogs[0], { action: 'owner.sitebouwer.publicatie.fout', result: 'failure' });
  assert.equal(events[0].subdomein, 'hub');
  assert.equal(events[0].soort, 'owner.sitebouwer.publicatie.fout');
  assert.equal(meldingen[0].kind, 'sitebouwer_publicatie_fout');

  const hostRoutes = createSiteBouwerHostRoutes({
    requireSession: async () => ({ user: { id: 'eigenaar-3' } }),
    vlagAan: async () => true,
    vlagPubliekAan: async () => true,
    magBewerkenFn: async () => true,
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 30, retryAfter: 0 }),
    opslag: {
      publiceer: async () => {
        throw new Error('TEST_HOST_PUBLICATIE_FOUT');
      },
    } as never,
    publicatieFoutFn: async (invoer) =>
      meldSiteBouwerPublicatieFout(invoer, {
        auditFn: async () => ({ id: 'a-hf', seq: 2, hash: 'hhf' }),
        slaGebeurtenisOpFn: async (_l, ev) => {
          events.push(ev);
          return { id: 'ev-host-fout' } as never;
        },
        meldingVoorkeurenFn: async () => ({ ...standaardMeldingen(), aan: false }),
        meldFn: async (_u, kind, title) => {
          meldingen.push({ kind, title });
        },
      }),
  });

  await assert.rejects(
    () => hostRoutes['POST /api/owner/sitebouwer/host/publiceren'][0]({ event: {}, body: {} }),
    /TEST_HOST_PUBLICATIE_FOUT/,
  );
  assert.equal(events.length, 2);
  assert.equal(meldingen.length, 1);
}

async function scenarioMailCrmOmgekeerdZoeken(): Promise<void> {
  const match = await zoekKlantVoorEmailInLade(
    { userId: 'eigenaar-4', ruimte: 'prive' },
    'Taras.Shevchuk@example.com',
    {
      kluisStandFn: async () => 'open',
      leesKlantgegevensFn: async () => ({
        klanten: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            naam: 'Тарас Шевчук',
            mail: 'taras.shevchuk@example.com',
            organisatie: '',
            telefoon: '',
            aangemaakt: Date.now(),
            versie: 1,
          },
        ],
        kansen: [],
        momenten: [],
        taken: [],
      }),
    },
  );

  assert.notEqual(match, null);
  assert.equal(match?.klantId, '44444444-4444-4444-8444-444444444444');
  assert.ok(match?.href.includes('/klanten?klant=44444444-4444-4444-8444-444444444444'));
  assert.equal(match?.bron, 'crm');
}

async function scenarioIntegratiePunten(): Promise<void> {
  const studioSrc = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerStudio.tsx'), 'utf8');
  const formPaneelSrc = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerFormulierenPaneel.tsx'), 'utf8');
  const startSrc = readFileSync(join(WORTEL, 'server/start.ts'), 'utf8');
  const indexSrc = readFileSync(join(WORTEL, 'backend/index.ts'), 'utf8');

  assert.ok(studioSrc.includes('BouwerHulpPaneel'));
  assert.ok(formPaneelSrc.includes('BouwerHulpPaneel'));
  assert.ok(formPaneelSrc.includes('klantHrefVoor'));
  assert.ok(startSrc.includes('crmLeadFn'));
  assert.ok(startSrc.includes('/api/vitrine/hulp/inzending'));
  assert.ok(indexSrc.includes('createSiteBouwerHulpRoutes'));
  assert.ok(indexSrc.includes('verwerkSiteBouwerCrmEnMeldingBrug'));
}

if (process.env.VITEST) {
  const { describe, it } = await import('vitest');
  describe('HULPFORM-001: SiteBouwer форма + міні-довідка + CRM + Пошта + Центр сповіщень', () => {
    it('модель міні-довідки фільтрує картки, блокує honeypot і формує двомовну відповідь', scenarioModelEnValidatie);
    it('публічна форма v4 миттєво створює картку в CRM, запис у графі екосистеми та сповіщення hub', scenarioPubliekFormulierCrmEnMelding);
    it('міні-довідка безпечно працює при зачиненій Sleutelkluis і досинхронізує CRM після розблокування', scenarioMiniHulpEnKluisFallback);
    it('виправляє службу hub для sitebouwer/vitrine і фіксує помилки публікації в Центрі сповіщень', scenarioHubClassificatieEnPublicatieFout);
    it('Пошта ↔ CRM: знаходить картку клієнта за адресою відправника в CRM без падіння', scenarioMailCrmOmgekeerdZoeken);
    it('усі точки входу в студії, маршрутах і сервері правильно підʼєднані', scenarioIntegratiePunten);
  });
}

export async function main(): Promise<number> {
  const { check, einde } = checker('hulpform-001-sitebouwer-crm-meldingen');
  for (const [naam, fn] of [
    ['модель міні-довідки й валідація', scenarioModelEnValidatie],
    ['публічна форма v4 → CRM + граф + Центр сповіщень hub', scenarioPubliekFormulierCrmEnMelding],
    ['міні-довідка + безпечний фолбек Sleutelkluis + crm-sync', scenarioMiniHulpEnKluisFallback],
    ['служба hub у site-activiteit та помилки публікації в Центрі сповіщень', scenarioHubClassificatieEnPublicatieFout],
    ['зворотний пошук Пошта ↔ CRM', scenarioMailCrmOmgekeerdZoeken],
    ['точки входу студії, маршрутів і server/start.ts', scenarioIntegratiePunten],
  ] as const) {
    let ok = true;
    let fout = '';
    try {
      await fn();
    } catch (e) {
      ok = false;
      fout = e instanceof Error ? e.message : String(e);
    }
    check(naam, ok, fout);
  }
  return einde();
}
