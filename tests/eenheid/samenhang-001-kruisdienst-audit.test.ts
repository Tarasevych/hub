// SAMENHANG-001 — Наскрізний інтеграційний аудит 7 обовʼязкових пар міжсервісної взаємодії.
// Перевіряє реальні сценарії «створив у А → перевірив у Б, В, Г» поверх зведеного коду A–D.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checker } from './hulp/nep-google';

import { SERVICE_HOSTS } from '../../backend/uitrol-identiteit';
import { sourceOfAudit } from '../../backend/site-activiteit';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import { behandelPubliekeFormulierInzending } from '../../backend/sitebouwer-cms-routes';
import {
  behandelPubliekeHulpInzending,
  geheugenSiteBouwerHulpOpslag,
  meldSiteBouwerPublicatieFout,
  verwerkSiteBouwerCrmEnMeldingBrug,
} from '../../backend/sitebouwer-hulp-brug';
import {
  behandelPubliekeAanbodBestelling,
  geheugenSiteBouwerAanbodOpslag,
  maakStandaardCrmVerbinding,
} from '../../backend/sitebouwer-aanbod';
import {
  annuleerAfspraakBijAgendaVerwijdering,
  behandelPubliekeAfspraakPagina,
  createAfspraakBoekingRoutes,
  geheugenAfspraakBoekingOpslag,
  zetAfspraakBoekingTestDeps,
} from '../../backend/afspraak-boeking';
import {
  corrigeerMailAiVerwerking,
  draaiMailAiVerwerkingTerug,
  facturenVoorBericht,
  lijstEenvoudigeFacturen,
  lijstMailAiVerwerkingen,
  maakEenvoudigeFactuur,
  markeerFactuurBetaald,
  registreerMailAiVerwerking,
  stuurFactuurPerMail,
  zetEenvoudigeFacturenVlagVoorTest,
  type FactuurAdapters,
  type FactuurLade,
} from '../../backend/eenvoudige-facturen';
import {
  bouwKlantDossier360,
  zetKlantDossierVlagVoorTest,
  type KlantDossierAdapters,
} from '../../backend/klantrelatiebeheer-dossier';
import {
  stuurBijlageMeldingNaarTelegram,
  stuurKritiekeMeldingNaarTelegram,
} from '../../backend/bijlage-telegram-melding';
import { standaardWerkdagen } from '../../shared/afspraak-boeking-model';
import { ACTIE_LABELS } from '../../shared/beheer-journaal';
import { interpreteerGebeurtenis, type MeldingEcosysteemGebeurtenis } from '../../shared/meldingen-ecosysteem';
import { dienstVoorSoort, routeerMeldingLink } from '../../shared/melding-link';
import { standaardMeldingen } from '../../shared/menu-meldingen-voorkeuren';
import { standaardFormulierSchema } from '../../shared/sitebouwer-cms';
import { UI_ELEMENTEN } from '../../shared/zoek-ui-knoppen.generated';

const WORTEL = process.cwd();
const parseJson = (raw: string): Record<string, any> => JSON.parse(raw || '{}') as Record<string, any>;

function volgendeWerkdagYmd(): string {
  const nu = new Date();
  for (let i = 1; i <= 14; i += 1) {
    const d = new Date(nu.getTime() + i * 86_400_000);
    const wd = d.getUTCDay();
    if (wd >= 1 && wd <= 5) return d.toISOString().slice(0, 10);
  }
  return '2026-12-16';
}

function maakFactuurKetenAdapters() {
  const facturenMap = new Map<string, Record<string, unknown>>();
  const aiMap = new Map<string, Record<string, unknown>>();
  const koppelingen: Array<Record<string, unknown>> = [];
  const gebeurtenissen: Array<Record<string, unknown>> = [];
  const meldingen: Array<{ userId: string; kind: string; title: string; message: string; link?: string }> = [];

  const adapters: FactuurAdapters = {
    vlagAan: async () => true,
    leesKlant: async () => ({
      id: '11111111-2222-4333-8444-555555555555',
      naam: 'Софія Мельник',
      mail: 'sofiya@klant.example',
      telefoon: '+32470112233',
    }),
    verzendMail: async (_uid, invoer) => {
      const id = 'msg-factuur-audit-1';
      void invoer;
      return { ok: true, id, threadId: `thr-${id}` };
    },
    registreerKoppeling: async (lade, params) => {
      koppelingen.push({ ...lade, ...params });
      return { ok: true };
    },
    schrijfGebeurtenis: async (lade, invoer) => {
      gebeurtenissen.push({ ...lade, ...invoer });
      return { ok: true };
    },
    schrijfMelding: async (userId, kind, title, message, link) => {
      meldingen.push({ userId, kind, title, message, link });
      return { ok: true };
    },
    schrijfJournaal: async () => ({ ok: true }),
    runInLade: async <T>(
      _lade: FactuurLade,
      werk: (q: <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }>) => Promise<T>,
    ): Promise<T> => {
      const q = async <R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<{ rows: R[] }> => {
        const s = sql.trim();
        if (s.startsWith('SAVEPOINT') || s.startsWith('RELEASE SAVEPOINT') || s.startsWith('ROLLBACK TO SAVEPOINT')) {
          return { rows: [] };
        }
        if (s.startsWith('INSERT INTO app.crm_eenvoudige_facturen')) {
          const now = new Date().toISOString();
          const row: Record<string, unknown> = {
            id: params[0],
            user_id: params[1],
            ruimte: params[2],
            klant_id: params[3],
            factuurnummer: params[4],
            titel: params[5],
            regels_json: JSON.parse(String(params[6] || '[]')),
            subtotaal_cent: params[7],
            btw_cent: params[8],
            totaal_cent: params[9],
            valuta: params[10],
            status: 'concept',
            mail_bericht_id: '',
            mail_account_id: params[11] || '',
            ai_verwerking_id: params[12] || '',
            notitie: params[13] || '',
            verzonden_op: null,
            betaald_op: null,
            aangemaakt_op: now,
            bijgewerkt_op: now,
          };
          facturenMap.set(String(row.id), row);
          return { rows: [row as R] };
        }
        if (s.startsWith('UPDATE app.crm_eenvoudige_facturen') && s.includes('mail_bericht_id = $4')) {
          const [uid, ruimte, fid, mailId, accId] = params;
          const row = facturenMap.get(String(fid));
          if (!row || row.user_id !== uid || row.ruimte !== ruimte) return { rows: [] };
          const now = new Date().toISOString();
          row.status = 'verzonden';
          row.mail_bericht_id = mailId;
          row.mail_account_id = accId;
          row.verzonden_op = now;
          row.bijgewerkt_op = now;
          return { rows: [row as R] };
        }
        if (s.startsWith('UPDATE app.crm_eenvoudige_facturen') && s.includes("status = 'betaald'")) {
          const [uid, ruimte, fid] = params;
          const row = facturenMap.get(String(fid));
          if (!row || row.user_id !== uid || row.ruimte !== ruimte) return { rows: [] };
          const now = new Date().toISOString();
          row.status = 'betaald';
          row.betaald_op = now;
          row.bijgewerkt_op = now;
          return { rows: [row as R] };
        }
        if (s.startsWith('SELECT * FROM app.crm_eenvoudige_facturen')) {
          const [uid, ruimte] = params;
          let lijst = [...facturenMap.values()].filter((r) => r.user_id === uid && r.ruimte === ruimte);
          if (s.includes('AND id = $3')) lijst = lijst.filter((r) => r.id === params[2]);
          else if (s.includes('AND mail_bericht_id = $3')) lijst = lijst.filter((r) => r.mail_bericht_id === params[2]);
          else if (s.includes('klant_id = $3')) lijst = lijst.filter((r) => r.klant_id === params[2]);
          return { rows: lijst as R[] };
        }
        if (s.startsWith('INSERT INTO app.mail_ai_verwerkingen')) {
          const now = new Date().toISOString();
          const row: Record<string, unknown> = {
            id: params[0],
            user_id: params[1],
            ruimte: params[2],
            account_id: params[3],
            bericht_id: params[4],
            soort: params[5],
            actor_naam: params[6],
            motor_id: params[7],
            doel_taal: params[8],
            wat_gewijzigd: params[9],
            origineel_tekst: params[10],
            resultaat_tekst: params[11],
            gecorrigeerd_tekst: '',
            status: 'actief',
            aangemaakt_op: now,
            bijgewerkt_op: now,
          };
          aiMap.set(String(row.id), row);
          return { rows: [row as R] };
        }
        if (s.startsWith('UPDATE app.mail_ai_verwerkingen') && s.includes('gecorrigeerd_tekst = $4')) {
          const [uid, ruimte, id, tekst] = params;
          const row = aiMap.get(String(id));
          if (!row || row.user_id !== uid || row.ruimte !== ruimte) return { rows: [] };
          row.gecorrigeerd_tekst = tekst;
          row.status = 'gecorrigeerd';
          return { rows: [row as R] };
        }
        if (s.startsWith('UPDATE app.mail_ai_verwerkingen') && s.includes("status = 'teruggedraaid'")) {
          const [uid, ruimte, id] = params;
          const row = aiMap.get(String(id));
          if (!row || row.user_id !== uid || row.ruimte !== ruimte) return { rows: [] };
          row.status = 'teruggedraaid';
          return { rows: [row as R] };
        }
        if (s.startsWith('SELECT * FROM app.mail_ai_verwerkingen')) {
          const [uid, ruimte, berichtId] = params;
          const lijst = [...aiMap.values()].filter(
            (r) => r.user_id === uid && r.ruimte === ruimte && r.bericht_id === berichtId,
          );
          return { rows: lijst as R[] };
        }
        return { rows: [] };
      };
      return werk(q);
    },
  };

  return { adapters, facturenMap, koppelingen, gebeurtenissen, meldingen };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('samenhang-001-kruisdienst-audit');
  const lade: FactuurLade = { userId: 'audit-owner-1', ruimte: 'prive' };

  // =========================================================================
  // ПАРА 1: Пошта ↔ ШІ-агенти («Оброблено ШІ», деталі, виправлення, скасування)
  // =========================================================================
  {
    const { adapters } = maakFactuurKetenAdapters();
    const orig = 'Beste klant, gelieve factuur F-2026-01 voor vrijdag te voldoen.';
    const aiItem = await registreerMailAiVerwerking(
      lade,
      {
        accountId: 'acc-audit-1',
        berichtId: 'msg-audit-1',
        soort: 'vertaling',
        actorNaam: 'ШІ-перекладач листів',
        motorId: 'lokaal',
        doelTaal: 'uk',
        watGewijzigd: 'Переклад листа українською',
        origineelTekst: orig,
        resultaatTekst: 'Шановний клієнте, оплатіть рахунок F-2026-01 до пʼятниці.',
      },
      adapters,
    );
    const gecorrigeerd = await corrigeerMailAiVerwerking(
      lade,
      aiItem.id,
      'Шановна пані Софіє, оплатіть рахунок F-2026-01 до пʼятниці.',
      adapters,
    );
    const terug = await draaiMailAiVerwerkingTerug(lade, aiItem.id, adapters);
    const lijst = await lijstMailAiVerwerkingen(lade, 'msg-audit-1', adapters);
    const badgeSrc = readFileSync(join(WORTEL, 'src/mail/AiVerwerkingKenteken.tsx'), 'utf8');

    check(
      'Пара 1 (Пошта ↔ ШІ-агенти): позначка «Оброблено ШІ», деталі, «Виправити» та «Скасувати» зі збереженням оригіналу',
      aiItem.status === 'actief'
        && gecorrigeerd?.status === 'gecorrigeerd'
        && gecorrigeerd.origineelTekst === orig
        && terug?.status === 'teruggedraaid'
        && terug.origineelTekst === orig
        && lijst.length === 1
        && badgeSrc.includes('Оброблено ШІ')
        && badgeSrc.includes('Verwerkt door AI'),
    );
  }

  // =========================================================================
  // ПАРА 2: Календар ↔ Запис на зустріч ↔ CRM ↔ Центр сповіщень
  // =========================================================================
  const sharedAfspraakOpslag = geheugenAfspraakBoekingOpslag();
  {
    const mirrorEvents = new Map<string, Record<string, unknown>>();
    const crmMap = new Map<string, { id: string; naam: string; email: string }>();
    const graaf: Array<Record<string, unknown>> = [];
    const gebs: Array<Record<string, unknown>> = [];
    const bellen: Array<{ kind: string; link?: string }> = [];
    const crmNotities: string[] = [];

    const integraties = {
      syncNaarKalender: async (_l: unknown, _p: unknown, b: { id: string; startTijd: string; eindTijd: string }) => {
        const agendaUid = `cal-${b.id.slice(0, 8)}`;
        mirrorEvents.set(agendaUid, { uid: agendaUid, start: b.startTijd, eind: b.eindTijd });
        return { agendaUid, kalenderBron: 'caldav' as const, agendaId: 'primary' };
      },
      verwijderUitKalender: async (_l: unknown, b: { agendaUid: string | null }) => {
        if (b.agendaUid) mirrorEvents.delete(b.agendaUid);
      },
      syncNaarCrm: async (_l: unknown, b: { gastNaam: string; gastEmail: string }) => {
        const id = randomUUID();
        crmMap.set(id, { id, naam: b.gastNaam, email: b.gastEmail });
        return { klantId: id, klantHref: `/klanten?klant=${id}` };
      },
      voegCrmNotitieToe: async (_l: unknown, inv: { tekst: string }) => {
        crmNotities.push(inv.tekst);
      },
      registreerKoppeling: async (_l: unknown, p: Record<string, unknown>) => {
        graaf.push(p);
      },
      slaMeldingOp: async (_l: unknown, inv: Record<string, unknown>) => {
        gebs.push(inv);
        return {} as never;
      },
      meldBel: async (_u: string, kind: string, _t: string, _m: string, link?: string) => {
        bellen.push({ kind, link });
      },
      stuurTelegramOptIn: async () => 0,
      journaal: async () => null,
    };

    zetAfspraakBoekingTestDeps({ opslag: sharedAfspraakOpslag, integraties });
    const routes = createAfspraakBoekingRoutes({
      requireSession: async () => ({
        service: 'hub',
        user: { id: lade.userId, email: 'eigenaar@tarasevych.com', role: 'owner', status: 'approved' },
      }),
      vlagAan: async () => true,
      vlagPubliekAan: async () => true,
      opslag: sharedAfspraakOpslag,
      integraties,
      ladeFn: async () => lade,
      rateLimitFn: async () => ({ ok: true, hits: 1, retryAfter: 0 }),
    });

    const profielRes = parseJson((await routes['POST /api/owner/afspraak/profielen'][0]({
      event: {},
      body: {
        titel: 'Аудитна консультація',
        slug: 'konsultaciya-audit',
        duurMinuten: 30,
        bufferMinuten: 0,
        tijdzone: 'Europe/Kyiv',
        werkdagen: standaardWerkdagen(),
        kalenderDoel: 'auto',
      },
      params: {},
    } as never)).body);

    const dag = volgendeWerkdagYmd();
    const slotsRes = parseJson((await routes['GET /api/vitrine/afspraak/slots'][0]({
      event: {},
      body: {},
      params: {},
      query: { slug: 'konsultaciya-audit', datum: dag },
    } as never)).body);
    const slot = (slotsRes.slots || []).find((s: { beschikbaar: boolean }) => s.beschikbaar);

    const boekRes = parseJson((await routes['POST /api/vitrine/afspraak/boek'][0]({
      event: { headers: { accept: 'application/json' }, requestContext: { http: { sourceIp: '203.0.113.10' } } },
      body: {
        slug: 'konsultaciya-audit',
        startTijd: slot.startTijd,
        eindTijd: slot.eindTijd,
        gastNaam: 'Олена Коваленко',
        gastEmail: 'olena@klant.example',
      },
      params: {},
    } as never)).body);

    const agendaUid = String(boekRes.agendaUid || '');
    const boekingId = String(boekRes.boeking?.id || '');
    const klantId = String(boekRes.klantId || '');
    const gecancelde = await annuleerAfspraakBijAgendaVerwijdering(
      lade,
      { agendaUid, reden: 'Видалено з Календаря' },
      { opslag: sharedAfspraakOpslag, integraties },
    );
    const lijstNa = await sharedAfspraakOpslag.lijstBoekingen(lade, { profielId: profielRes.profiel.id });
    const bijgewerkt = lijstNa.find((x) => x.id === boekingId);

    const ok2 = Boolean(boekingId)
      && Boolean(agendaUid)
      && Boolean(klantId)
      && mirrorEvents.has(agendaUid)
      && crmMap.has(klantId)
      && graaf.length >= 1
      && bellen.every((b) => Boolean(b.link && routeerMeldingLink(b.link)))
      && gecancelde.geannuleerd === true
      && bijgewerkt?.status === 'geannuleerd'
      && crmNotities.length >= 1
      && gebs.some((g) => g.soort === 'owner.afspraak.geannuleerd');
    check(
      'Пара 2 (Календар ↔ Запис на зустріч ↔ CRM ↔ Сповіщення): бронювання та зворотне скасування з Календаря',
      ok2,
    );
  }

  // =========================================================================
  // ПАРА 3: CRM ↔ Пошта ↔ Форми / міні-довідка SiteBouwer ↔ Сповіщення
  // =========================================================================
  {
    const cmsOpslag = geheugenSiteBouwerCmsOpslag();
    const hulpOpslag = geheugenSiteBouwerHulpOpslag(async ({ siteSlug }) =>
      siteSlug === 'mijn-site-audit'
        ? { ownerUserId: lade.userId, ruimte: 'prive', siteId: 'site-audit-c', taal: 'uk' }
        : null,
    );
    const form = await cmsOpslag.maakFormulier(
      lade,
      standaardFormulierSchema('site-audit-c', 'Контактна форма', 'contact-v4'),
    );
    const crmKlanten: Array<{ id: string; naam: string; mail: string }> = [];
    const hubGebs: Array<Record<string, unknown>> = [];
    const hubBellen: Array<{ kind: string; link?: string }> = [];

    const formRes = await behandelPubliekeFormulierInzending(
      {
        event: { headers: { 'x-forwarded-for': '203.0.113.30' } },
        body: {
          formulierId: form.id,
          bronPad: '/contact',
          waarden: {
            naam: 'Тарас Шевчук',
            email: 'taras.audit@example.com',
            bericht: 'Запит на інтеграцію SiteBouwer ↔ CRM.',
            gdpr: true,
          },
        },
      },
      {
        opslag: cmsOpslag,
        rateLimitFn: async () => ({ ok: true, hits: 1, limit: 30, retryAfter: 0 }),
        auditFn: async () => ({ id: 'aud-c1', seq: 1, hash: 'h1' }),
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
              schrijfKlantopdrachtFn: async (_l, _bew, velden) => {
                const id = '11111111-1111-4111-8111-111111111113';
                crmKlanten.push({ id, naam: String(velden.naam || ''), mail: String(velden.mail || '') });
                return { id };
              },
              ecosysteemAanFn: async () => true,
              registreerKoppelingFn: async () => ({ ok: true, hergebruikt: false }),
              slaGebeurtenisOpFn: async (_l, inv) => {
                hubGebs.push(inv);
                return { id: 'ev-hub-1' } as never;
              },
              meldingVoorkeurenFn: async () => standaardMeldingen(),
              meldFn: async (_u, kind, _t, _m, link) => {
                hubBellen.push({ kind, link });
              },
              koppelInDbFn: async () => undefined,
            },
          ),
      },
    );

    const pubFoutRes = await meldSiteBouwerPublicatieFout(
      { userId: lade.userId, ruimte: lade.ruimte, siteId: 'site-audit-c', bron: 'sitebouwer-host', fout: new Error('PUBLICATIE_TEST_FOUT') },
      {
        slaGebeurtenisOpFn: async (_l, inv) => {
          hubGebs.push(inv);
          return { id: 'ev-pub-err-1' } as never;
        },
        meldFn: async (_u, kind, _t, _m, link) => {
          hubBellen.push({ kind, link });
        },
        meldingVoorkeurenFn: async () => standaardMeldingen(),
        auditFn: async () => undefined,
      },
    );

    const hulpRes = await behandelPubliekeHulpInzending(
      {
        event: { headers: { 'x-forwarded-for': '203.0.113.31' } },
        body: { siteSlug: 'mijn-site-audit', afzenderNaam: 'Тарас Шевчук', afzenderEmail: 'taras.audit@example.com', onderwerp: 'Допомога', vraagTekst: 'Де налаштувати домен?' },
      },
      {
        opslag: hulpOpslag,
        vlagPubliekAan: async () => true,
        rateLimitFn: async () => ({ ok: true, hits: 1, limit: 30, retryAfter: 0 }),
        auditFn: async () => undefined,
        brugDeps: {
          kluisStandFn: async () => 'open',
          leesKlantgegevensFn: async () => ({ klanten: crmKlanten as never[], kansen: [], momenten: [], taken: [] }),
          schrijfKlantopdrachtFn: async () => ({ id: crmKlanten[0].id }),
          ecosysteemAanFn: async () => true,
          registreerKoppelingFn: async () => ({ ok: true, hergebruikt: false }),
          slaGebeurtenisOpFn: async (_l, inv) => { hubGebs.push(inv); return { id: 'ev-hulp-1' } as never; },
          meldingVoorkeurenFn: async () => standaardMeldingen(),
          meldFn: async (_u, kind, _t, _m, link) => { hubBellen.push({ kind, link }); },
          koppelInDbFn: async () => undefined,
        },
      },
    );

    const ok3 = formRes.statusCode === 200
      && hulpRes.statusCode === 200
      && Boolean(pubFoutRes.meldingEventId)
      && crmKlanten.length === 1
      && sourceOfAudit('owner.sitebouwer.publicatie.fout') === 'hub'
      && dienstVoorSoort('vitrine.hulp.ingezonden') === 'hub'
      && hubGebs.some((g) => g.soort === 'owner.sitebouwer.publicatie.fout')
      && hubBellen.every((b) => Boolean(b.link && routeerMeldingLink(b.link)));
    check(
      'Пара 3 (CRM ↔ Пошта ↔ Форми / Міні-довідка SiteBouwer ↔ Сповіщення): заявка і помилка публікації потрапляють у CRM і Центр сповіщень зі службою hub',
      ok3,
    );
  }

  // =========================================================================
  // ПАРА 4: CRM ↔ Прості рахунки ↔ Пошта ↔ Центр сповіщень
  // =========================================================================
  {
    zetEenvoudigeFacturenVlagVoorTest(true);
    const { adapters, facturenMap, gebeurtenissen, meldingen } = maakFactuurKetenAdapters();
    const concept = await maakEenvoudigeFactuur(
      lade,
      {
        klantId: '11111111-2222-4333-8444-555555555555',
        titel: 'Місячне обслуговування',
        regels: [{ omschrijving: 'Супровід сайту', aantal: 2, stukprijsCent: 10000, btwHonderdsten: 2100 }],
      },
      adapters,
    );
    const verzonden = await stuurFactuurPerMail(
      lade,
      { factuurId: concept.id, accountId: 'acc-audit-1', onderwerp: `Рахунок ${concept.factuurnummer}` },
      adapters,
    );
    const mailFacturen = await facturenVoorBericht(lade, 'msg-factuur-audit-1', adapters);
    const betaald = await markeerFactuurBetaald(lade, concept.id, adapters);

    const dossierAdapters: KlantDossierAdapters = {
      kluisStand: async () => 'open',
      sleutelIsOpen: () => true,
      leesCrmGegevens: async () => ({
        klanten: [{ id: '11111111-2222-4333-8444-555555555555', naam: 'Софія Мельник', mail: 'sofiya@klant.example', telefoon: '+32470112233', bedrijf: '', notitie: '', aangemaakt: 1, versie: 1 }],
        kansen: [],
        momenten: [],
        taken: [],
      }),
      lijstKoppelingen: async () => [],
      dienstToegankelijk: async () => true,
      leesBronnenInLade: async () => ({ mails: [], bestanden: [], afspraken: [], notities: [], taken: [] }),
      leesFacturen: async (l, kid) => {
        const fac = await lijstEenvoudigeFacturen(l, { klantId: kid }, adapters);
        return fac.map((f) => ({
          id: f.id,
          factuurnummer: f.factuurnummer,
          titel: f.titel,
          totaalCent: f.totaalCent,
          valuta: f.valuta,
          status: f.status,
          mailBerichtId: f.mailBerichtId,
          aiVerwerkingId: f.aiVerwerkingId,
          verzondenOp: f.verzondenOp,
          betaaldOp: f.betaaldOp,
          routes: f.routes,
        }));
      },
      audit: async () => {},
    };
    zetKlantDossierVlagVoorTest(true);
    const dossier = await bouwKlantDossier360(lade, { id: lade.userId, role: 'owner' }, '11111111-2222-4333-8444-555555555555', '', dossierAdapters);
    zetKlantDossierVlagVoorTest(null);
    const betaaldGeb = interpreteerGebeurtenis((gebeurtenissen[1] || {}) as never, 'prive');

    check(
      'Пара 4 (CRM ↔ Прості рахунки ↔ Пошта ↔ Сповіщення): 1-клік перехід у кожен бік + валідний інтерпретований запис',
      concept.status === 'concept'
        && verzonden.status === 'verzonden'
        && mailFacturen.length === 1
        && mailFacturen[0].id === concept.id
        && betaald.status === 'betaald'
        && dossier.ok
        && dossier.facturen.length === 1
        && dossier.facturen[0].routes.mail.includes('msg-factuur-audit-1')
        && !betaaldGeb.titel.includes('Подія системи')
        && Boolean(betaaldGeb.meta?.link)
        && betaaldGeb.acties.every((a) => Boolean(a.href))
        && meldingen.length === 2
        && meldingen.every((m) => Boolean(m.link && routeerMeldingLink(m.link))),
    );
  }

  // =========================================================================
  // ПАРА 5: Вітрина товарів/послуг ↔ CRM / Бронювання (БЕЗ окремого магазину)
  // =========================================================================
  {
    const siteOpslag = geheugenSiteBouwerOpslag();
    const aanbodOpslag = geheugenSiteBouwerAanbodOpslag(siteOpslag);
    const siteDoc = await siteOpslag.maakSite(lade, { titel: 'Вітрина послуг', slug: 'vitrine-audit', taal: 'uk' });
    await siteOpslag.publiceerSite(lade, siteDoc.site.id, 'Публікація для аудиту');

    const dienstKaart = await aanbodOpslag.slaItemOp(lade, siteDoc.site.id, {
      slug: 'konsultaciya-posluga',
      titel: 'Консультація з безпеки',
      samenvatting: 'Жива зустріч 30 хв',
      soort: 'dienst',
      prijsCent: 9000,
      valuta: 'EUR',
      bestelDoel: 'afspraak',
      afspraakSlug: 'konsultaciya-audit',
      actief: true,
    });
    const prodKaart = await aanbodOpslag.slaItemOp(lade, siteDoc.site.id, {
      slug: 'audit-paket',
      titel: 'Стартовий пакет налаштування',
      samenvatting: 'Налаштування під ключ',
      soort: 'product',
      prijsCent: 15000,
      valuta: 'EUR',
      bestelDoel: 'crm',
      actief: true,
    });

    const crmKlanten: Array<{ id: string; naam: string; mail: string }> = [];
    const crmKansen: Array<{ klantId: string; centen: number }> = [];
    const crmVerbinding = maakStandaardCrmVerbinding({
      kluisStandFn: async () => 'open',
      leesKlantgegevensFn: async () => ({ klanten: crmKlanten as never[], kansen: [], momenten: [], taken: [] }),
      schrijfKlantopdrachtFn: async (_l, bewerking, velden) => {
        if (bewerking === 'klant') {
          const id = '11111111-1111-4111-8111-111111111155';
          crmKlanten.push({ id, naam: String(velden.naam || ''), mail: String(velden.mail || '') });
          return { id };
        }
        if (bewerking === 'kans') crmKansen.push({ klantId: String(velden.klantId), centen: Number(velden.centen) });
        return { id: randomUUID() };
      },
    });

    const crmOrder = parseJson((await behandelPubliekeAanbodBestelling(
      {
        event: { headers: {} },
        body: { siteSlug: siteDoc.site.slug, itemSlug: prodKaart.slug, klantNaam: 'Марко Петренко', klantEmail: 'marko@klant.example' },
      },
      {
        opslag: aanbodOpslag,
        vlagPubliekAan: async () => true,
        rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
        crmVerbinding,
        koppelingFn: (async () => ({})) as never,
        gebeurtenisFn: (async () => ({})) as never,
        meldFn: (async () => undefined) as never,
        auditFn: (async () => undefined) as never,
      },
    )).body);

    const afspraakOrder = parseJson((await behandelPubliekeAanbodBestelling(
      {
        event: { headers: {} },
        body: { siteSlug: siteDoc.site.slug, itemSlug: dienstKaart.slug, klantNaam: 'Марко Петренко', klantEmail: 'marko@klant.example' },
      },
      {
        opslag: aanbodOpslag,
        vlagPubliekAan: async () => true,
        rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
        crmVerbinding,
        koppelingFn: (async () => ({})) as never,
        gebeurtenisFn: (async () => ({})) as never,
        meldFn: (async () => undefined) as never,
        auditFn: (async () => undefined) as never,
      },
    )).body);

    // Прямий перехід із картки вітрини на сторінку бронювання /afspraak/<slug>?aanbod=... (гілка A)
    const slugZonderQuery = String(afspraakOrder.afspraakHref || '').split('?')[0].replace(/^\/afspraak\//, '');
    const liveAfspraakPagina = await behandelPubliekeAfspraakPagina(slugZonderQuery, volgendeWerkdagYmd(), {
      vlagPubliekAan: async () => true,
      opslag: sharedAfspraakOpslag,
    });

    check(
      'Пара 5 (Вітрина ↔ CRM / Бронювання): «Замовити» веде в CRM (клієнт + угода) або в живий /afspraak/<slug>',
      crmOrder.ok === true
        && crmOrder.doel === 'crm'
        && crmKlanten.length === 1
        && crmKansen[0]?.centen === 15000
        && afspraakOrder.doel === 'afspraak'
        && afspraakOrder.afspraakHref === '/afspraak/konsultaciya-audit?aanbod=konsultaciya-posluga'
        && liveAfspraakPagina.statusCode === 200
        && liveAfspraakPagina.body.includes('Аудитна консультація'),
    );
  }

  // =========================================================================
  // ПАРА 6: Telegram ↔ Центр сповіщень ↔ Пошта (критичні сповіщення ТІЛЬКИ за opt-in)
  // =========================================================================
  {
    const kritiekeGeb: MeldingEcosysteemGebeurtenis = interpreteerGebeurtenis(
      {
        id: 'kritiek-ev-1',
        externeSleutel: 'audit:kritiek:1',
        ruimte: 'prive',
        bron: 'mail',
        subdomein: 'mail',
        kanaal: 'mail',
        soort: 'owner.mail.storing',
        prioriteit: 'kritiek',
        ernst: 'kritiek',
        status: 'nieuw',
        titel: 'Критичний збій поштового мосту',
        bericht: 'Перевірте налаштування входу в Пошту.',
        link: `https://${SERVICE_HOSTS.mail}/inbox`,
        acties: [{ id: 'open', labelUk: 'Відкрити', labelNl: 'Openen', soort: 'navigeer', href: `https://${SERVICE_HOSTS.mail}/inbox` }],
      },
      'prive',
    );
    const verstuurdeTelegram: Array<{ methode: string; payload: Record<string, unknown> }> = [];
    const ecoSrc = readFileSync(join(WORTEL, 'backend/meldingen-ecosysteem.ts'), 'utf8');

    const zonderOptIn = await stuurKritiekeMeldingNaarTelegram(lade, kritiekeGeb, {
      leesProfielFn: async () => ({ kanalen: { mail: { actief: true, popUp: true, geluid: true, drempelPrioriteit: 'normaal' } } } as never),
      voorkeurenFn: async () => ({ ...standaardMeldingen(), aan: false }),
      botSleutelFn: async () => 'bot-test-token',
      koppelingenFn: async () => [{ id: 'k1', telegram_id: '101', chat_id: '101', rechten: ['meldingen'], site_taal: 'uk' } as never],
      botAanroepFn: async (_s, m, p) => { verstuurdeTelegram.push({ methode: m, payload: p }); return {} as never; },
      journaalFn: async () => null,
    });

    const zonderRecht = await stuurKritiekeMeldingNaarTelegram(lade, kritiekeGeb, {
      leesProfielFn: async () => ({ kanalen: { mail: { actief: true, popUp: true, geluid: true, drempelPrioriteit: 'normaal' } } } as never),
      voorkeurenFn: async () => ({ ...standaardMeldingen(), aan: true }),
      botSleutelFn: async () => 'bot-test-token',
      koppelingenFn: async () => [{ id: 'k1', telegram_id: '101', chat_id: '101', rechten: ['aanmelden'], site_taal: 'uk' } as never],
      botAanroepFn: async (_s, m, p) => { verstuurdeTelegram.push({ methode: m, payload: p }); return {} as never; },
      journaalFn: async () => null,
    });

    const metOptIn = await stuurKritiekeMeldingNaarTelegram(lade, kritiekeGeb, {
      leesProfielFn: async () => ({ kanalen: { mail: { actief: true, popUp: true, geluid: true, drempelPrioriteit: 'normaal' } } } as never),
      voorkeurenFn: async () => ({ ...standaardMeldingen(), aan: true }),
      botSleutelFn: async () => 'bot-test-token',
      koppelingenFn: async () => [{ id: 'k2', telegram_id: '102', chat_id: '102', rechten: ['meldingen'], site_taal: 'uk' } as never],
      botAanroepFn: async (_s, m, p) => { verstuurdeTelegram.push({ methode: m, payload: p }); return {} as never; },
      journaalFn: async () => null,
    });

    const bijlageGeb: MeldingEcosysteemGebeurtenis = {
      ...kritiekeGeb,
      bijlagen: [{ id: 'b1', naam: 'factuur.pdf', mime: 'application/pdf', grootteBytes: 12000 }],
    };
    const bijlageMetOptIn = await stuurBijlageMeldingNaarTelegram(lade, bijlageGeb, {
      vlagAan: async () => true,
      leesProfielFn: async () => ({ kanalen: { mail: { actief: true, popUp: true, geluid: true, drempelPrioriteit: 'normaal' } } } as never),
      botSleutelFn: async () => 'bot-test-token',
      koppelingenFn: async () => [{ id: 'k2', telegram_id: '102', chat_id: '102', rechten: ['meldingen'], site_taal: 'uk' } as never],
      taalFn: async () => ({ taal: 'uk', herkend: true }),
      instellingenFn: async () => ({ afbeeldingen: true } as never),
      botAanroepFn: async (_s, m, p) => { verstuurdeTelegram.push({ methode: m, payload: p }); return {} as never; },
      journaalFn: async () => null,
    });

    check(
      'Пара 6 (Telegram ↔ Центр сповіщень ↔ Пошта): критичне сповіщення лишається в Центрі та йде в Telegram лише за opt-in',
      kritiekeGeb.prioriteit === 'kritiek'
        && Boolean(ACTIE_LABELS['owner.meldingen.kritiek.telegram'])
        && ecoSrc.includes('stuurKritiekeMeldingNaarTelegram')
        && zonderOptIn === 0
        && zonderRecht === 0
        && metOptIn === 1
        && bijlageMetOptIn === 1
        && verstuurdeTelegram.length === 2
        && verstuurdeTelegram[0].methode === 'sendMessage'
        && verstuurdeTelegram[1].methode === 'sendPhoto',
    );
  }

  // =========================================================================
  // ПАРА 7: Усі нові модулі A–D ↔ Пошук по сайту (zoek-ui-catalogus)
  // =========================================================================
  {
    const { genereer, naarTs } = await import(pathToFileURL(join(WORTEL, 'scripts/zoek-ui-catalogus.mjs')).href);
    const vers = naarTs(genereer(WORTEL));
    const opSchijf = readFileSync(join(WORTEL, 'shared/zoek-ui-knoppen.generated.ts'), 'utf8');
    const verwachteBestanden = [
      'BoekingPaneel.tsx',
      'FactuurPaneel.tsx',
      'AiVerwerkingKenteken.tsx',
      'BouwerHulpPaneel.tsx',
      'BouwerAanbodPaneel.tsx',
    ];
    const allesAanwezig = verwachteBestanden.every((naam) =>
      UI_ELEMENTEN.some((el) => el.bestand.endsWith(naam) && Boolean(el.uk) && Boolean(el.nl)),
    );

    check(
      'Пара 7 (Пошук по сайту): усі нові панелі й кнопки A–D індексовані в shared/zoek-ui-knoppen.generated.ts',
      vers === opSchijf && allesAanwezig,
    );
  }

  return einde();
}
