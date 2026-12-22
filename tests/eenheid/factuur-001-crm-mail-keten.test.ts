// FACTUUR-001 (09.12.2026) — інтеграційні та контрактні тести:
//   1) Прапорець `eenvoudige-facturen-v1` (типово вимкнений), міграція 0376 + FORCE RLS + права;
//   2) Перевикористання `maakBegroting` і `leesHonderdsten` у моделі рахунків без дублювання обчислень;
//   3) Наскрізний ланцюжок: створення рахунку з картки клієнта CRM -> надсилання Поштою -> посилання з листа -> позначка «Оплачено» -> 360°-досьє CRM + Пошта + Сповіщення в 1 клік;
//   4) Прозорість ШІ в Пошті: позначка «Оброблено ШІ / Verwerkt door AI», деталі, «Виправити / Corrigeren» (без втрати оригіналу) і «Скасувати обробку ШІ / terugdraaien»;
//   5) Межа клієнт↔сервер, відсутність `position: fixed` у нових стилях і чистота української та нідерландської мов.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { maakBegroting } from '../../shared/klantrelatie-begroting';
import {
  EENVOUDIGE_FACTUREN_VLAG,
  berekenFactuurTotalen,
  leesHonderdsten,
  stelFactuurMailInhoudOp,
} from '../../shared/eenvoudige-factuur-model';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen';
import { ACTIE_LABELS } from '../../shared/beheer-journaal';
import { MELDING_SOORTEN } from '../../shared/melding-soorten';
import { MELDINGEN } from '../../shared/meldingen-catalogus';
import {
  corrigeerMailAiVerwerking,
  draaiMailAiVerwerkingTerug,
  eenvoudigeFacturenRoutes,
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
} from '../../backend/klantrelatiebeheer-dossier';
import type { Klantsessie } from '../../backend/klantrelatiebeheer-toegang';
import { SERVICE_HOSTS } from '../../backend/uitrol-identiteit';
import { interpreteerGebeurtenis } from '../../shared/meldingen-ecosysteem/tolk';

const lees = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const VERBODEN_CYRILLISCH = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

const TEST_KLANT_ID = '11111111-2222-4333-8444-555555555555';

function maakGeheugenAdapters() {
  const facturenMap = new Map<string, Record<string, unknown>>();
  const aiMap = new Map<string, Record<string, unknown>>();
  const koppelingen: Array<Record<string, unknown>> = [];
  const gebeurtenissen: Array<Record<string, unknown>> = [];
  const meldingen: Array<{ userId: string; kind: string; title: string; message: string; link?: string }> = [];
  const journaal: Array<Record<string, unknown>> = [];
  const verzondenMails: Array<{ id: string; to: string[]; subject: string; text: string }> = [];

  const adapters: FactuurAdapters = {
    vlagAan: async () => true,
    leesKlant: async (_lade, klantId) =>
      klantId === TEST_KLANT_ID
        ? { id: TEST_KLANT_ID, naam: 'Тарас Мельник', mail: 'taras@klant.example' }
        : null,
    verzendMail: async (_uid, input, _reqId) => {
      const id = `msg-factuur-${verzondenMails.length + 1}`;
      verzondenMails.push({
        id,
        to: Array.isArray(input.to) ? input.to : [String(input.to || '')],
        subject: input.subject || '',
        text: input.plainText || '',
      });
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
    schrijfJournaal: async (invoer) => {
      journaal.push(invoer);
      return { ok: true };
    },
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
          row.status = row.status === 'betaald' ? 'betaald' : 'verzonden';
          row.mail_bericht_id = mailId;
          row.mail_account_id = accId;
          row.verzonden_op = row.verzonden_op || now;
          row.bijgewerkt_op = now;
          return { rows: [row as R] };
        }
        if (s.startsWith('UPDATE app.crm_eenvoudige_facturen') && s.includes("status = 'betaald'")) {
          const [uid, ruimte, fid] = params;
          const row = facturenMap.get(String(fid));
          if (!row || row.user_id !== uid || row.ruimte !== ruimte) return { rows: [] };
          const now = new Date().toISOString();
          row.status = 'betaald';
          row.betaald_op = row.betaald_op || now;
          row.bijgewerkt_op = now;
          return { rows: [row as R] };
        }
        if (s.startsWith('SELECT * FROM app.crm_eenvoudige_facturen')) {
          const uid = params[0];
          const ruimte = params[1];
          let lijst = [...facturenMap.values()].filter((r) => r.user_id === uid && r.ruimte === ruimte);
          if (s.includes('AND id = $3')) {
            lijst = lijst.filter((r) => r.id === params[2]);
          } else if (s.includes('AND mail_bericht_id = $3')) {
            lijst = lijst.filter((r) => r.mail_bericht_id === params[2]);
          } else if (s.includes('klant_id = $3')) {
            lijst = lijst.filter((r) => r.klant_id === params[2]);
          }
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
          row.bijgewerkt_op = new Date().toISOString();
          return { rows: [row as R] };
        }
        if (s.startsWith('UPDATE app.mail_ai_verwerkingen') && s.includes("status = 'teruggedraaid'")) {
          const [uid, ruimte, id] = params;
          const row = aiMap.get(String(id));
          if (!row || row.user_id !== uid || row.ruimte !== ruimte) return { rows: [] };
          row.status = 'teruggedraaid';
          row.bijgewerkt_op = new Date().toISOString();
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

  return { adapters, koppelingen, gebeurtenissen, meldingen, journaal, verzondenMails };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('factuur-001-crm-mail-keten');
  const lade: FactuurLade = { userId: 'owner-u1', ruimte: 'prive' };

  // ------------------------------------------------------------------ 1. Прапорець і міграція
  const mig = lees('migrations/0376_eenvoudige_facturen_v1.sql');
  const rechten = lees('migrations/rechten.sql');
  check(
    'прапорець eenvoudige-facturen-v1 зареєстрований у vlaggen.ts та типово вимкнений у міграції 0376',
    EENVOUDIGE_FACTUREN_VLAG === 'eenvoudige-facturen-v1'
      && Boolean(VLAG_UITLEG['eenvoudige-facturen-v1'])
      && Boolean(VLAG_REGELS['eenvoudige-facturen-v1'])
      && mig.includes("'eenvoudige-facturen-v1'")
      && /false,\s*false/.test(mig)
      && mig.includes('ON CONFLICT (sleutel) DO NOTHING'),
  );
  check(
    'міграція 0376 створює таблиці з ENABLE/FORCE ROW LEVEL SECURITY і правами в rechten.sql',
    mig.includes('app.crm_eenvoudige_facturen')
      && mig.includes('app.mail_ai_verwerkingen')
      && mig.includes('ENABLE ROW LEVEL SECURITY')
      && mig.includes('FORCE ROW LEVEL SECURITY')
      && rechten.includes('app.crm_eenvoudige_facturen')
      && rechten.includes('app.mail_ai_verwerkingen'),
  );
  check(
    'журнал і каталог сповіщень містять усі події рахунків і прозорості ШІ',
    Boolean(ACTIE_LABELS['owner.factuur.aangemaakt'])
      && Boolean(ACTIE_LABELS['owner.factuur.verzonden'])
      && Boolean(ACTIE_LABELS['owner.factuur.betaald'])
      && Boolean(ACTIE_LABELS['owner.mail.ai_verwerking.gecorrigeerd'])
      && Boolean(ACTIE_LABELS['owner.mail.ai_verwerking.teruggedraaid'])
      && Boolean(MELDING_SOORTEN.factuur_verzonden)
      && Boolean(MELDING_SOORTEN.factuur_betaald)
      && MELDINGEN.some((m) => m.id === 'bel.eenvoudige-facturen.factuur-verzonden')
      && MELDINGEN.some((m) => m.id === 'bel.eenvoudige-facturen.factuur-betaald'),
  );

  // ------------------------------------------------------------------ 2. Повторне використання maakBegroting і leesHonderdsten
  const prijsCent = leesHonderdsten('125,50');
  const btwHonderd = leesHonderdsten('21');
  const verwacht = maakBegroting(2, prijsCent ?? 0, 1000, btwHonderd ?? 0);
  const berekend = berekenFactuurTotalen([
    { omschrijving: 'Супровід CRM', aantal: 2, stukprijsCent: prijsCent ?? 0, kortingHonderdsten: 1000, btwHonderdsten: btwHonderd ?? 0 },
  ]);
  check(
    'berekenFactuurTotalen перевикористовує maakBegroting і дає тотожні суми/ПДВ',
    prijsCent === 12550
      && btwHonderd === 2100
      && verwacht !== null
      && berekend !== null
      && berekend.subtotaalCent === verwacht.netto
      && berekend.btwCent === verwacht.belastingbedrag
      && berekend.totaalCent === verwacht.totaal,
  );

  // ------------------------------------------------------------------ 3. Ланцюжок CRM <-> Пошта <-> Сповіщення
  const { adapters, koppelingen, gebeurtenissen, meldingen, journaal, verzondenMails } = maakGeheugenAdapters();
  zetEenvoudigeFacturenVlagVoorTest(true);
  try {
    const concept = await maakEenvoudigeFactuur(
      lade,
      {
        klantId: TEST_KLANT_ID,
        titel: 'Консультація грудня',
        regels: [{ omschrijving: 'Година консультації', aantal: 2, stukprijsCent: 10000, btwHonderdsten: 2100 }],
        notitie: 'Оплата протягом 14 днів',
      },
      adapters,
    );
    check(
      'створення рахунку з картки CRM формує чернетку (concept), суму 24200 і звʼязок klant <-> factuur',
      concept.status === 'concept'
        && concept.subtotaalCent === 20000
        && concept.btwCent === 4200
        && concept.totaalCent === 24200
        && concept.routes.crm === `/klanten?klant=${TEST_KLANT_ID}&factuur=${concept.id}`
        && koppelingen.some((k) => (k.bron as { soort?: string })?.soort === 'klant' && (k.doel as { soort?: string; id?: string })?.soort === 'factuur' && (k.doel as { id?: string })?.id === concept.id)
        && journaal.some((j) => j.actie === 'owner.factuur.aangemaakt'),
    );

    const mailInhoud = stelFactuurMailInhoudOp(concept, { naam: 'Тарас Мельник', mail: 'taras@klant.example' }, 'uk');
    check(
      'шаблон листа містить номер рахунку, суму до сплати та примітку',
      mailInhoud.onderwerp.includes(concept.factuurnummer) && mailInhoud.tekst.includes('242,00') && mailInhoud.tekst.includes('Оплата протягом 14 днів'),
    );

    const verzonden = await stuurFactuurPerMail(lade, { factuurId: concept.id, taal: 'uk' }, adapters);
    const verzondenGeb = gebeurtenissen.find((g) => g.soort === 'owner.factuur.verzonden');
    const verzondenTolk = verzondenGeb ? interpreteerGebeurtenis(verzondenGeb as never, 'prive') : null;
    const verwachteCrmUrl = `https://${SERVICE_HOSTS.crm}/klanten?klant=${TEST_KLANT_ID}&factuur=${verzonden.id}`;
    check(
      'надсилання Поштою переводить рахунок у verzonden, фіксує mailBerichtId і пише валідний GebeurtenisInvoer + meld із посиланнями в 1 клік',
      verzonden.status === 'verzonden'
        && Boolean(verzonden.mailBerichtId)
        && verzonden.verzondenOp !== null
        && verzondenMails.length === 1
        && verzondenMails[0].to[0] === 'taras@klant.example'
        && verzonden.routes.mail === `/mail?ruimte=prive&bericht=${verzonden.mailBerichtId}&factuur=${verzonden.id}`
        && koppelingen.some((k) => (k.bron as { soort?: string })?.soort === 'factuur' && (k.doel as { soort?: string; id?: string })?.soort === 'bericht' && (k.doel as { id?: string })?.id === verzonden.mailBerichtId)
        && Boolean(verzondenTolk)
        && verzondenTolk!.titel.includes(verzonden.factuurnummer)
        && !verzondenTolk!.titel.includes('Подія системи')
        && Boolean(verzondenTolk!.bericht)
        && verzondenTolk!.externeSleutel === `factuur-verzonden:${verzonden.id}`
        && verzondenTolk!.meta?.link === verwachteCrmUrl
        && verzondenTolk!.acties.some((a) => a.id === 'crm' && a.href === verwachteCrmUrl)
        && verzondenTolk!.acties.some((a) => a.id === 'mail' && typeof a.href === 'string' && a.href.includes(verzonden.mailBerichtId))
        && meldingen.some((m) => m.kind === 'factuur_verzonden' && m.link === verwachteCrmUrl),
    );

    const uitMail = await facturenVoorBericht(lade, verzonden.mailBerichtId, adapters);
    check(
      'із повʼязаного листа Пошти в 1 клік видно рахунок і картку клієнта CRM',
      uitMail.length === 1
        && uitMail[0].id === verzonden.id
        && uitMail[0].routes.crm.includes(`klant=${TEST_KLANT_ID}`)
        && uitMail[0].routes.crm.includes(`factuur=${verzonden.id}`),
    );

    const betaald = await markeerFactuurBetaald(lade, verzonden.id, adapters);
    const betaaldGeb = gebeurtenissen.find((g) => g.soort === 'owner.factuur.betaald');
    const betaaldTolk = betaaldGeb ? interpreteerGebeurtenis(betaaldGeb as never, 'prive') : null;
    check(
      'позначка «Оплачено» оновлює статус на betaald, betaaldOp і формує валідний GebeurtenisInvoer + meld із переходами в усі 3 боки',
      betaald.status === 'betaald'
        && betaald.betaaldOp !== null
        && Boolean(betaaldTolk)
        && betaaldTolk!.titel.includes(betaald.factuurnummer)
        && !betaaldTolk!.titel.includes('Подія системи')
        && Boolean(betaaldTolk!.bericht)
        && betaaldTolk!.externeSleutel === `factuur-betaald:${betaald.id}`
        && betaaldTolk!.acties.some((a) => a.id === 'crm' && a.href === verwachteCrmUrl)
        && betaaldTolk!.acties.some((a) => a.id === 'mail' && typeof a.href === 'string' && a.href.includes(betaald.mailBerichtId))
        && betaaldTolk!.acties.some((a) => a.id === 'melding' && typeof a.href === 'string' && a.href.includes('bron=factuur'))
        && meldingen.some((m) => m.kind === 'factuur_betaald' && m.link === verwachteCrmUrl),
    );

    // 360-досьє клієнта CRM із рахунками
    zetKlantDossierVlagVoorTest(true);
    try {
      const dossierRes = await bouwKlantDossier360(
        lade,
        { id: 'owner-u1', role: 'owner' },
        '11111111-2222-4333-8444-555555555555',
        '',
        {
          kluisStand: async () => 'open',
          sleutelIsOpen: () => true,
          leesCrmGegevens: async () => ({
            klanten: [{ id: TEST_KLANT_ID, naam: 'Тарас Мельник', mail: 'taras@klant.example', telefoon: '', bedrijf: '', notitie: '', aangemaakt: 1, versie: 1 }],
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
        },
      );
      check(
        'bouwKlantDossier360 повертає оплачений рахунок з клікабельними посиланнями на CRM, Пошту й Сповіщення',
        dossierRes.ok
          && dossierRes.facturen.length === 1
          && dossierRes.facturen[0].status === 'betaald'
          && Boolean(dossierRes.facturen[0].routes.mail)
          && dossierRes.facturen[0].routes.meldingen.includes('bron=factuur'),
      );
    } finally {
      zetKlantDossierVlagVoorTest(null);
    }

    // ------------------------------------------------------------------ 4. Пошта ↔ ШІ: прозорість, виправлення, скасування
    const aiRec = await registreerMailAiVerwerking(
      lade,
      {
        accountId: 'acc-1',
        berichtId: verzonden.mailBerichtId,
        soort: 'vertaling',
        actorNaam: 'ШІ-перекладач Пошти',
        motorId: 'gemini-3-pro',
        doelTaal: 'nl',
        watGewijzigd: 'Переклад листа нідерландською',
        origineelTekst: 'Вітаємо! Просимо оплатити рахунок.',
        resultaatTekst: 'Hallo! Gelieve de factuur te betalen.',
      },
      adapters,
    );
    check(
      'registreerMailAiVerwerking зберігає обробку ШІ зі збереженим оригіналом і статусом actief',
      aiRec.status === 'actief'
        && aiRec.origineelTekst === 'Вітаємо! Просимо оплатити рахунок.'
        && aiRec.resultaatTekst === 'Hallo! Gelieve de factuur te betalen.',
    );

    const gecorrigeerd = await corrigeerMailAiVerwerking(
      lade,
      aiRec.id,
      'Beste klant, gelieve de factuur binnen 14 dagen te betalen.',
      adapters,
    );
    check(
      'corrigeerMailAiVerwerking зберігає виправлення без втрати оригіналу',
      gecorrigeerd.status === 'gecorrigeerd'
        && gecorrigeerd.gecorrigeerdTekst.includes('binnen 14 dagen')
        && gecorrigeerd.origineelTekst === 'Вітаємо! Просимо оплатити рахунок.',
    );

    const teruggedraaid = await draaiMailAiVerwerkingTerug(lade, aiRec.id, adapters);
    const naLijst = await lijstMailAiVerwerkingen(lade, verzonden.mailBerichtId, adapters);
    check(
      'draaiMailAiVerwerkingTerug скасовує обробку ШІ, зберігаючи запис та оригінал',
      teruggedraaid.status === 'teruggedraaid'
        && naLijst[0]?.status === 'teruggedraaid'
        && naLijst[0]?.origineelTekst === 'Вітаємо! Просимо оплатити рахунок.',
    );

    // ------------------------------------------------------------------ 5. HTTP-маршрути
    const sessieCrm: Klantsessie = async () => ({
      service: 'crm',
      user: { id: 'owner-u1', status: 'approved', role: 'owner', accessLevel: 'owner' },
      tab: 'tab-1',
    });
    const routes = eenvoudigeFacturenRoutes(sessieCrm, adapters);
    const maakHandler = routes['POST /api/owner/facturen/maak'][0] as (ctx: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
    const regAiHandler = routes['POST /api/owner/mail/ai-verwerking/registreren'][0] as (ctx: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
    const rMaak = await maakHandler({
      event: {},
      body: { klantId: TEST_KLANT_ID, titel: 'HTTP-рахунок', regels: [{ omschrijving: 'Послуга', aantal: 1, stukprijsCent: 5000, btwHonderdsten: 2100 }] },
    });
    const rAi = await regAiHandler({
      event: {},
      body: { berichtId: 'msg-http-1', soort: 'samenvatting', watGewijzigd: 'Резюме листа', origineelTekst: 'Довгий текст листа', resultaatTekst: 'Короткий підсумок' },
    });
    const rMaakBody = JSON.parse(rMaak.body || '{}') as { factuur?: { id?: string } };
    const rAiBody = JSON.parse(rAi.body || '{}') as { verwerking?: { id?: string } };
    check(
      'маршрути /api/owner/facturen/maak та /api/owner/mail/ai-verwerking/registreren відповідають 200 OK',
      rMaak.statusCode === 200 && Boolean(rMaakBody.factuur?.id)
        && rAi.statusCode === 200 && Boolean(rAiBody.verwerking?.id),
    );
  } finally {
    zetEenvoudigeFacturenVlagVoorTest(null);
  }

  // ------------------------------------------------------------------ 6. Контракти UI, CSS та мовний закон
  const uiBestanden = [
    'shared/eenvoudige-factuur-model.ts',
    'backend/eenvoudige-facturen.ts',
    'src/klantrelatiebeheer/FactuurPaneel.tsx',
    'src/klantrelatiebeheer/KlantDossier360.tsx',
    'src/mail/AiVerwerkingKenteken.tsx',
    'src/mail/AiVertalingBalk.tsx',
    'src/mail/ContextPaneel.tsx',
    'src/mail/MailDienstBruggen.tsx',
  ];
  const srcZonderNode = ['src/klantrelatiebeheer/FactuurPaneel.tsx', 'src/mail/AiVerwerkingKenteken.tsx', 'src/mail/AiVertalingBalk.tsx', 'src/mail/ContextPaneel.tsx', 'src/mail/MailDienstBruggen.tsx']
    .every((f) => !lees(f).includes('node:'));
  const taalZuiver = uiBestanden.every((f) => !VERBODEN_CYRILLISCH.test(lees(f)));
  const klCss = lees('src/klantrelatiebeheer/klantrelatiebeheer.css');
  const aiCss = lees('src/mail/ai-vertaling-balk.css');
  const badgeBron = lees('src/mail/AiVerwerkingKenteken.tsx');
  const balkBron = lees('src/mail/AiVertalingBalk.tsx');
  const ctxBron = lees('src/mail/ContextPaneel.tsx');
  check(
    'UI-компоненти не містять node:* імпортів, position: fixed і дотримуються мовного закону',
    srcZonderNode
      && taalZuiver
      && !klCss.includes('position: fixed')
      && !klCss.includes('position:fixed')
      && !aiCss.includes('position: fixed')
      && badgeBron.includes('Оброблено ШІ')
      && badgeBron.includes('Corrigeren')
      && badgeBron.includes('AI-bewerking terugdraaien')
      && balkBron.includes('AiVerwerkingBadge')
      && ctxBron.includes('AiVerwerkingBadge'),
  );

  return einde();
}
