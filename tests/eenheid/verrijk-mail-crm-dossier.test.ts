// VERRIJK-001 / Track 3A (07.12.2026) — модульні та контрактні тести:
//   1) Правила фільтрації листів (`evalueerMailRegels`, `valideerMailFilterVoorwaarden`);
//   2) Швидкі дії Telegram `callback_data` (<= 64 байти), PNG-картка, RFC 8058 one-click unsubscribe та обмежений Snooze;
//   3) Ідемпотентний конвеєр `Mail -> Cloud -> CRM -> Agenda/Taken` + fail-closed `207 SLEUTELKLUIS_GESLOTEN`;
//   4) 360°-досьє клієнта CRM (`/api/owner/klantrelatiebeheer/dossier`) за відкритим DEK (`423 SLEUTELKLUIS_GESLOTEN` при закритому)
//      та перевірка межі клієнт↔сервер і двомовності для `KlantDossier360.tsx`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  BOT_SNOOZE_GRENZEN,
  MAIL_FILTER_GRENZEN,
  MAIL_TRANSPORT_GRENZEN,
  bouwMailCallbackData,
  evalueerMailRegels,
  parseMailCallbackData,
  valideerMailFilterVoorwaarden,
  type MailFilterRegel,
} from '../../shared/mail-acties';
import { bouwMrUri, parseMrUri } from '../../shared/ecosysteem-uri';
import type { EcosysteemKoppelingRij } from '../../backend/ecosysteem-koppelingen';
import {
  bouwMailActieKaartPng,
  bouwMailSnelleActieKaartPakket,
  bouwMailSnelleActieKnoppen,
  parseTelegramMailKnopData,
  zetTelegramMailActiesVlagVoorTest,
} from '../../backend/telegram-aanmelden/actie-kaart';
import {
  legeSnoozeState,
  mailCommandPolicySelfTest,
  planBegrensdeMailSnooze,
  registreerSnoozePogingMislukt,
  valideerRfc8058Unsubscribe,
  voerRfc8058UnsubscribeUit,
  voerTelegramMailActieUit,
  zetMailOpdrachtenVlagVoorTest,
} from '../../backend/mail-opdrachten';
import {
  mailRegelsPijplijnRoutes,
  voerMailRegelsPijplijnUit,
  zetMailPijplijnVlagVoorTest,
  type MailPijplijnAdapters,
  type PijplijnLedgerRij,
} from '../../backend/mail-regels-pijplijn';
import {
  klantDossierRoutes,
  zetKlantDossierVlagVoorTest,
  type KlantDossierAdapters,
} from '../../backend/klantrelatiebeheer-dossier';
import type { Lade } from '../../shared/ruimte-scheiding';

const lees = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const VERBODEN_CYRILLISCH = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('verrijk-mail-crm-dossier');
  const lade: Lade = { userId: 'owner-u1', ruimte: 'prive' };
  const techLade: Lade = { userId: 'owner-u1', ruimte: 'technisch' };

  // ------------------------------------------------------------------ 0. Регресія наявної політики mail-opdrachten
  const basisSelfTests = mailCommandPolicySelfTest();
  check(
    'наявні тести mailCommandPolicySelfTest() проходять без регресій',
    basisSelfTests.every((t) => t.passed),
  );

  // ------------------------------------------------------------------ 1. Правила фільтрації листів
  const ongeldigeVoorwaarde = valideerMailFilterVoorwaarden({ fromEmail: 'geen-email' });
  const legeVoorwaarde = valideerMailFilterVoorwaarden({});
  const geldigeVoorwaarde = valideerMailFilterVoorwaarden({
    fromDomain: 'KLANT.BE',
    subjectContains: 'Factuur',
  });
  check(
    'valideerMailFilterVoorwaarden відхиляє некоректну адресу/порожні умови й нормалізує домен',
    !ongeldigeVoorwaarde.ok &&
      !legeVoorwaarde.ok &&
      geldigeVoorwaarde.ok &&
      geldigeVoorwaarde.conditions.fromDomain === 'klant.be' &&
      geldigeVoorwaarde.conditions.subjectContains === 'factuur',
  );

  const regels: MailFilterRegel[] = [
    {
      id: 'r-low',
      name: 'Загальний домен',
      enabled: true,
      priority: 'low',
      match: 'any',
      conditions: { fromDomain: 'klant.be' },
      updatedAt: 100,
    },
    {
      id: 'r-crit',
      name: 'Терміновий рахунок',
      enabled: true,
      priority: 'critical',
      match: 'all',
      conditions: { fromDomain: 'klant.be', subjectContains: 'factuur' },
      updatedAt: 50,
    },
    {
      id: 'r-disabled',
      name: 'Вимкнене правило',
      enabled: false,
      priority: 'critical',
      match: 'any',
      conditions: { subjectContains: 'factuur' },
      updatedAt: 999,
    },
  ];
  const evalMatch = evalueerMailRegels(regels, {
    senderEmail: 'jan@klant.be',
    subject: 'Nieuwe Factuur #2026-11',
    labelIds: ['INBOX'],
  });
  const evalMiss = evalueerMailRegels(regels, {
    senderEmail: 'nieuws@ander.nl',
    subject: 'Update',
    labelIds: [],
  });
  check(
    'evalueerMailRegels обирає найвищий активний пріоритет і ігнорує вимкнені правила',
    evalMatch.priority === 'critical' &&
      evalMatch.ruleId === 'r-crit' &&
      evalMatch.rank === 4 &&
      evalMiss.priority === 'none' &&
      MAIL_FILTER_GRENZEN.MAX_RULES === 50,
  );

  // ------------------------------------------------------------------ 2. Telegram callback_data (<= 64 байти) та PNG-картка
  const knoppen = bouwMailSnelleActieKnoppen('msg_1234567890', {
    connectionId: 'gmail-primary1',
    taal: 'uk',
    heeftUnsubscribe: true,
  });
  const platteKnoppen = knoppen.flat();
  const alleCallbacksOnder64 = platteKnoppen.every(
    (k) => Buffer.byteLength(k.callback_data, 'utf8') <= 64,
  );
  const parsedEml = parseTelegramMailKnopData(bouwMailCallbackData('eml', 'msg_1234567890', 'gmail-primary1'));
  const parsedArchive = parseTelegramMailKnopData(bouwMailCallbackData('archive', 'msg_1234567890'));
  const parsedTrash = parseTelegramMailKnopData(bouwMailCallbackData('trash', 'msg_1234567890'));
  const parsedSpam = parseTelegramMailKnopData(bouwMailCallbackData('spam', 'msg_1234567890'));
  const parsedUnsub = parseTelegramMailKnopData(bouwMailCallbackData('unsubscribe', 'msg_1234567890'));
  const teGrootParsed = parseTelegramMailKnopData('m.a:' + 'x'.repeat(65));
  const ongeldigParsed = parseTelegramMailKnopData('verkeerd:payload');
  const unsubNaKnoppen = bouwMailSnelleActieKnoppen('msg_1234567890', {
    heeftUnsubscribe: false,
    taal: 'nl',
  });
  const unsubNaParsed = parseTelegramMailKnopData(
    unsubNaKnoppen.flat().find((b) => b.callback_data === 'mail.unsub_na')?.callback_data || '',
  );
  check(
    'Telegram quick actions будують і розбирають callback_data <= 64 байти для eml/archive/trash/spam/unsubscribe',
    platteKnoppen.length === 5 &&
      alleCallbacksOnder64 &&
      parsedEml.ok && !parsedEml.nietBeschikbaar && parsedEml.parsed.actie === 'eml' && parsedEml.parsed.connectionId === 'gmail-primary1' &&
      parsedArchive.ok && !parsedArchive.nietBeschikbaar && parsedArchive.parsed.actie === 'archive' &&
      parsedTrash.ok && !parsedTrash.nietBeschikbaar && parsedTrash.parsed.actie === 'trash' &&
      parsedSpam.ok && !parsedSpam.nietBeschikbaar && parsedSpam.parsed.actie === 'spam' &&
      parsedUnsub.ok && !parsedUnsub.nietBeschikbaar && parsedUnsub.parsed.actie === 'unsubscribe' &&
      !teGrootParsed.ok && teGrootParsed.code === 'CALLBACK_TE_GROOT' &&
      !ongeldigParsed.ok &&
      unsubNaParsed.ok && unsubNaParsed.nietBeschikbaar === true &&
      parseMailCallbackData('m.a:msg_1234567890')?.actie === 'archive',
  );

  zetTelegramMailActiesVlagVoorTest(null);
  const pakketUit = await bouwMailSnelleActieKaartPakket('owner-u1', {
    taal: 'nl',
    accountNaam: 'Pavlo',
    afzenderLabel: 'klant.be',
    messageId: 'msg_1234567890',
  });
  zetTelegramMailActiesVlagVoorTest(() => true);
  const pakketAan = await bouwMailSnelleActieKaartPakket('owner-u1', {
    taal: 'uk',
    accountNaam: 'Павло',
    afzenderLabel: 'klant.be',
    prioriteit: 'critical',
    onderwerpKort: 'Рахунок 2026',
    messageId: 'msg_1234567890',
  });
  const directPng = bouwMailActieKaartPng({
    taal: 'nl',
    accountNaam: 'Pavlo',
    afzenderLabel: 'klant.be',
  });
  check(
    'Telegram mail card пакет закритий за типово вимкненим прапорцем і генерує PNG + кнопки коли увімкнений',
    !pakketUit.ok &&
      pakketUit.code === 'CRM_ECOSYSTEEM_DOSSIER_UIT' &&
      pakketAan.ok &&
      pakketAan.png.subarray(0, 4).toString('hex') === '89504e47' &&
      directPng.subarray(0, 4).toString('hex') === '89504e47',
  );

  // ------------------------------------------------------------------ 3. RFC 8058 One-Click Unsubscribe + Bounded Snooze + Telegram mail executor
  const rfcValid = valideerRfc8058Unsubscribe({
    listUnsubscribe: '<https://lists.example.com/unsub?id=42>',
    listUnsubscribePost: 'List-Unsubscribe=One-Click',
    dkimSignature: 'v=1; a=rsa-sha256; d=example.com; h=from:subject:list-unsubscribe:list-unsubscribe-post; bh=x; b=y',
    dkimPass: true,
  });
  const rfcNoDkim = valideerRfc8058Unsubscribe({
    listUnsubscribe: '<https://lists.example.com/unsub?id=42>',
    listUnsubscribePost: 'List-Unsubscribe=One-Click',
    dkimSignature: 'v=1; a=rsa-sha256; d=example.com; h=from:subject; bh=x; b=y',
    dkimPass: true,
  });
  const rfcSsrf = valideerRfc8058Unsubscribe({
    listUnsubscribe: '<https://127.0.0.1/unsub>',
    listUnsubscribePost: 'List-Unsubscribe=One-Click',
    dkimSignature: 'v=1; h=list-unsubscribe:list-unsubscribe-post',
    dkimPass: true,
  });
  const rfcMultiDkim = valideerRfc8058Unsubscribe({
    listUnsubscribe: '<https://lists.example.com/unsub>',
    listUnsubscribePost: 'List-Unsubscribe=One-Click',
    dkimSignature: ['h=list-unsubscribe:list-unsubscribe-post', 'h=from'],
    dkimPass: true,
  });
  check(
    'RFC 8058 guard вимагає одиночний HTTPS URL, DKIM-покриття обох заголовків та блокує SSRF/кілька підписів',
    rfcValid.ok &&
      !rfcNoDkim.ok &&
      !rfcSsrf.ok &&
      !rfcMultiDkim.ok,
  );

  zetMailOpdrachtenVlagVoorTest(null);
  const unsubUit = await voerRfc8058UnsubscribeUit('owner-u1', {
    listUnsubscribe: '<https://lists.example.com/unsub?id=42>',
    listUnsubscribePost: 'List-Unsubscribe=One-Click',
    dkimSignature: 'v=1; h=list-unsubscribe:list-unsubscribe-post',
    dkimPass: true,
  });
  zetMailOpdrachtenVlagVoorTest(() => true);
  let unsubCalled = false;
  const unsubAan = await voerRfc8058UnsubscribeUit(
    'owner-u1',
    {
      listUnsubscribe: '<https://lists.example.com/unsub?id=42>',
      listUnsubscribePost: 'List-Unsubscribe=One-Click',
      dkimSignature: 'v=1; h=list-unsubscribe:list-unsubscribe-post',
      dkimPass: true,
    },
    async (_url, init) => {
      unsubCalled = init.method === 'POST' && init.body === 'List-Unsubscribe=One-Click';
      return new Response('ok', { status: 200 });
    },
  );

  const tgTrash = await voerTelegramMailActieUit(
    lade,
    bouwMailCallbackData('trash', 'msg_1234567890'),
    {
      runInLade: async (_l, fn) => fn(),
      wijzigBericht: async (_l, actie, id) => ({
        ok: actie === 'trash' && id === 'msg_1234567890',
        nieuweLabels: ['TRASH'],
      }),
    },
  );
  const tgEmlTeGroot = await voerTelegramMailActieUit(
    lade,
    bouwMailCallbackData('eml', 'msg_1234567890'),
    {
      runInLade: async (_l, fn) => fn(),
      haalRfc822: async () => Buffer.alloc(MAIL_TRANSPORT_GRENZEN.MAX_INCOMING_ATTACHMENT_BYTES + 1),
    },
  );
  check(
    'voerRfc8058UnsubscribeUit і voerTelegramMailActieUit закриті прапорцем, поважають межі й виконують trash/unsubscribe',
    !unsubUit.ok && unsubUit.status === 403 &&
      unsubAan.ok && unsubCalled &&
      tgTrash.ok && tgTrash.actie === 'trash' &&
      !tgEmlTeGroot.ok && tgEmlTeGroot.status === 413,
  );

  // Bounded snooze invariant tests
  const nu = 1_765_000_000_000;
  let snzState = legeSnoozeState();
  const badSnz = planBegrensdeMailSnooze(snzState, { messageId: 'msg_00001', untilMs: nu + 1000, nowMs: nu });
  for (let i = 0; i < BOT_SNOOZE_GRENZEN.TRACKED_HARD_LIMIT; i += 1) {
    const r = planBegrensdeMailSnooze(snzState, {
      messageId: `msg_${String(i).padStart(5, '0')}`,
      untilMs: nu + 120_000,
      nowMs: nu,
    });
    if (r.ok) snzState = r.state;
  }
  const overLimitSnz = planBegrensdeMailSnooze(snzState, {
    messageId: 'msg_overflow',
    untilMs: nu + 120_000,
    nowMs: nu,
  });
  let movedToRepair = false;
  for (let attempt = 0; attempt < BOT_SNOOZE_GRENZEN.MAX_ATTEMPTS; attempt += 1) {
    const step = registreerSnoozePogingMislukt(snzState, 'msg_00000', nu + attempt * 1000);
    snzState = step.state;
    movedToRepair = step.movedToRepair;
  }
  check(
    'planBegrensdeMailSnooze дотримується ліміту 48/60 і переносить у repair-чергу після MAX_ATTEMPTS=8',
    !badSnz.ok && badSnz.code === 'INVALID_SNOOZE_TIME' &&
      !overLimitSnz.ok && overLimitSnz.code === 'SNOOZE_LIMIT_REACHED' &&
      movedToRepair &&
      snzState.repair.some((x) => x.messageId === 'msg_00000'),
  );

  // ------------------------------------------------------------------ 4. Конвеєр Mail -> Cloud -> CRM -> Agenda/Taken + 207 SLEUTELKLUIS_GESLOTEN
  const routesPijplijnUit = mailRegelsPijplijnRoutes(async () => ({
    service: 'mail',
    user: { id: 'owner-u1', email: 'owner@example.com', role: 'owner', status: 'approved' },
  }));
  zetMailPijplijnVlagVoorTest(null);
  const respPijplijnUit = await routesPijplijnUit['POST /api/owner/mail/pijplijn/uitvoeren'][0]({
    event: {},
    body: { accountId: 'acc1', messageId: 'msg1', senderEmail: 'klant@bedrijf.be', subject: 'Offerte' },
  } as never) as unknown as { statusCode?: number; body?: string };
  check(
    'маршрут /api/owner/mail/pijplijn/uitvoeren повертає 403 коли прапорець типово вимкнений',
    respPijplijnUit?.statusCode === 403 && String(respPijplijnUit?.body || '').includes('CRM_ECOSYSTEEM_DOSSIER_UIT'),
  );

  // Стан у пам’яті для імітації сховищ без зовнішніх стендів
  const cloudStore: Array<{ id: string; filename: string; sha256: string; bytes: number }> = [];
  const crmStore: Array<{ id: string; naam: string; mail: string; notitie: string }> = [];
  const agendaStore: Array<{ id: string; titel: string }> = [];
  const taakStore: Array<{ id: string; titel: string }> = [];
  const koppelingenStore: EcosysteemKoppelingRij[] = [];
  const ledgerStore = new Map<string, PijplijnLedgerRij>();
  const auditEvents: Array<{ action: string; resultaat: string; details: Record<string, unknown> }> = [];
  let kluisOpen = false;

  const testAdapters: MailPijplijnAdapters = {
    leesRegels: async () => regels,
    bewaarCloudBestand: async (_l, f) => {
      const id = `cloud-file-${cloudStore.length + 1}`;
      const sha256 = 'sha-' + f.filename;
      cloudStore.push({ id, filename: f.filename, sha256, bytes: f.bytes.length });
      return { bestandId: id, sha256, mimeType: f.mimeType, bytes: f.bytes.length };
    },
    kluisStand: async () => (kluisOpen ? 'open' : 'gesloten'),
    sleutelIsOpen: () => kluisOpen,
    verwerkCrm: async (_l, inp) => {
      const bestaand = crmStore.find((c) => c.mail === inp.mail);
      if (bestaand) return { klantId: bestaand.id, bestaand: true };
      const id = '11111111-2222-4333-8444-555555555555';
      crmStore.push({ id, naam: inp.naam, mail: inp.mail, notitie: inp.notitieTekst });
      return { klantId: id, bestaand: false };
    },
    maakAgendaAfspraak: async (_l, inp) => {
      const id = `google:primary:ev-${agendaStore.length + 1}`;
      agendaStore.push({ id, titel: inp.titel });
      return { ok: true, afspraakId: id };
    },
    maakBordTaak: async (_l, inp) => {
      const id = `22222222-3333-4444-8555-666666666666`;
      taakStore.push({ id, titel: inp.titel });
      return { taakId: id };
    },
    registreerKoppeling: async (l, params) => {
      const bronUri = params.bronUri || bouwMrUri({ ruimte: l.ruimte, dienst: params.bron!.dienst!, soort: params.bron!.soort!, id: params.bron!.id! });
      const doelUri = params.doelUri || bouwMrUri({ ruimte: l.ruimte, dienst: params.doel!.dienst!, soort: params.doel!.soort!, id: params.doel!.id! });
      const b = parseMrUri(bronUri)!;
      const d = parseMrUri(doelUri)!;
      const rij: EcosysteemKoppelingRij = {
        id: `k-${koppelingenStore.length + 1}`,
        userId: l.userId,
        ruimte: l.ruimte,
        bronUri,
        bronDienst: b.dienst,
        bronSoort: b.soort,
        bronId: b.id,
        doelUri,
        doelDienst: d.dienst,
        doelSoort: d.soort,
        doelId: d.id,
        relatie: params.relatie as EcosysteemKoppelingRij['relatie'],
        titel: params.titel || '',
        metadata: params.metadata || {},
        idempotentieSleutel: params.idempotentieSleutel || '',
        aangemaaktOp: new Date().toISOString(),
        bijgewerktOp: new Date().toISOString(),
      };
      koppelingenStore.push(rij);
      return rij;
    },
    leesLedger: async (l, sl) => ledgerStore.get(`${l.userId}|${l.ruimte}|${sl}`) ?? null,
    schrijfLedger: async (l, rij) => {
      ledgerStore.set(`${l.userId}|${l.ruimte}|${rij.sleutel}`, rij);
    },
    audit: async (p) => {
      auditEvents.push({ action: 'owner.mail.pijplijn.uitgevoerd', resultaat: p.resultaat, details: p.details });
    },
  };

  // 4A. Fail-closed часткове виконання при закритій Sleutelkluis (207 SLEUTELKLUIS_GESLOTEN)
  kluisOpen = false;
  const partialUit = await voerMailRegelsPijplijnUit(
    lade,
    {
      accountId: 'acc1',
      messageId: 'msg-pipeline-1',
      senderEmail: 'jan@klant.be',
      senderName: 'Jan Janssens',
      subject: 'Factuur 2026-11',
      bijlage: {
        bijlageId: 'att-1',
        filename: 'factuur.pdf',
        mimeType: 'application/pdf',
        bytes: Buffer.from('%PDF-1.4 test'),
      },
      agenda: { titel: 'Opvolgen factuur', datum: '2026-12-10', beginTijd: '10:00' },
      taak: { titel: 'Factuur controleren' },
      idempotentieSleutel: 'idem-pijplijn-001',
    },
    testAdapters,
  );
  check(
    'закрита Sleutelkluis дає часткове завершення 207 SLEUTELKLUIS_GESLOTEN: Mail + Cloud збережені, CRM/Agenda/Taken заблоковані без ПДн поза DEK',
    partialUit.ok === false &&
      partialUit.partial === true &&
      partialUit.statusCode === 207 &&
      partialUit.code === 'SLEUTELKLUIS_GESLOTEN' &&
      partialUit.stappen.mail.status === 'ok' &&
      partialUit.stappen.cloud.status === 'ok' &&
      partialUit.stappen.crm.status === 'sleutelkluis_gesloten' &&
      partialUit.stappen.agenda.status === 'overgeslagen' &&
      partialUit.stappen.taken.status === 'overgeslagen' &&
      cloudStore.length === 1 &&
      crmStore.length === 0 &&
      agendaStore.length === 0 &&
      taakStore.length === 0,
  );

  // 4B. Відновлення після відкриття Sleutelkluis + ідемпотентний повтор
  kluisOpen = true;
  const fullUit = await voerMailRegelsPijplijnUit(
    lade,
    {
      accountId: 'acc1',
      messageId: 'msg-pipeline-1',
      senderEmail: 'jan@klant.be',
      senderName: 'Jan Janssens',
      subject: 'Factuur 2026-11',
      bijlage: {
        bijlageId: 'att-1',
        filename: 'factuur.pdf',
        mimeType: 'application/pdf',
        bytes: Buffer.from('%PDF-1.4 test'),
      },
      agenda: { titel: 'Opvolgen factuur', datum: '2026-12-10', beginTijd: '10:00' },
      taak: { titel: 'Factuur controleren' },
      idempotentieSleutel: 'idem-pijplijn-001',
    },
    testAdapters,
  );
  const herhaaldUit = await voerMailRegelsPijplijnUit(
    lade,
    {
      accountId: 'acc1',
      messageId: 'msg-pipeline-1',
      senderEmail: 'jan@klant.be',
      senderName: 'Jan Janssens',
      subject: 'Factuur 2026-11',
      idempotentieSleutel: 'idem-pijplijn-001',
    },
    testAdapters,
  );
  check(
    'після відкриття Sleutelkluis конвеєр завершує CRM/Agenda/Taken без дублювання Хмари й повторний запуск ідемпотентний',
    fullUit.ok === true &&
      fullUit.statusCode === 200 &&
      fullUit.stappen.cloud.status === 'ok' &&
      fullUit.stappen.cloud.al === true &&
      fullUit.stappen.crm.status === 'ok' &&
      fullUit.stappen.agenda.status === 'ok' &&
      fullUit.stappen.taken.status === 'ok' &&
      cloudStore.length === 1 &&
      crmStore.length === 1 &&
      agendaStore.length === 1 &&
      taakStore.length === 1 &&
      koppelingenStore.length >= 4 &&
      herhaaldUit.al === true &&
      crmStore.length === 1 &&
      agendaStore.length === 1 &&
      taakStore.length === 1 &&
      auditEvents.some((e) => e.action === 'owner.mail.pijplijn.uitgevoerd' && e.resultaat === 'gedeeltelijk') &&
      auditEvents.some((e) => e.action === 'owner.mail.pijplijn.uitgevoerd' && e.resultaat === 'success'),
  );

  // ------------------------------------------------------------------ 5. 360°-досьє клієнта CRM (`/api/owner/klantrelatiebeheer/dossier`)
  const klantId = '11111111-2222-4333-8444-555555555555';
  let dossierAuditCount = 0;
  let dossierKluisOpen = false;

  const dossierAdapters: KlantDossierAdapters = {
    kluisStand: async () => (dossierKluisOpen ? 'open' : 'gesloten'),
    sleutelIsOpen: () => dossierKluisOpen,
    leesCrmGegevens: async () => ({
      klanten: [
        {
          id: klantId,
          aangemaakt: 1765000000000,
          versie: 1,
          naam: 'Jan Janssens',
          organisatie: 'Klant BV',
          mail: 'jan@klant.be',
          telefoon: '+32470112233',
        },
      ],
      kansen: [
        { id: 'k1', klantId, titel: 'Jaarcontract', centen: 250000, fase: 'voorstel', aangemaakt: 1765000001000 },
      ],
      momenten: [
        {
          id: 'm1',
          klantId,
          kansId: 'k1',
          kanaal: 'agenda',
          tekst: 'Kennismaking',
          minuten: 30,
          richting: 'intern',
          afspraakId: 'google:primary:ev-crm-1',
          aangemaakt: 1765000002000,
        },
      ],
      taken: [
        { id: 't1', klantId, kansId: 'k1', titel: 'Offerte sturen', datum: '2026-12-15', klaar: false, aangemaakt: 1765000003000 },
      ],
    }),
    lijstKoppelingen: async (l) => [
      {
        ...koppelingenStore[0]!,
        id: 'kop-mail',
        ruimte: l.ruimte,
        richting: 'inkomend',
        tegenpartijUri: `mr://${l.ruimte}/mail/bericht/msg-pipeline-1`,
        tegenpartijDienst: 'mail',
        tegenpartijSoort: 'bericht',
        tegenpartijId: 'msg-pipeline-1',
        titel: 'Factuur 2026-11',
        route: `/mail?ruimte=${l.ruimte}&soort=bericht&bron=msg-pipeline-1`,
      },
      {
        ...koppelingenStore[0]!,
        id: 'kop-cloud',
        ruimte: l.ruimte,
        richting: 'inkomend',
        tegenpartijUri: `mr://${l.ruimte}/cloud/bestand/cloud-file-1`,
        tegenpartijDienst: 'cloud',
        tegenpartijSoort: 'bestand',
        tegenpartijId: 'cloud-file-1',
        titel: 'factuur.pdf',
        route: `/cloud?ruimte=${l.ruimte}&soort=bestand&bron=cloud-file-1`,
      },
    ],
    dienstToegankelijk: async (_u, l, dienst) => !(l.ruimte === 'technisch' && dienst === 'mail'),
    leesBronnenInLade: async (l, _k, _ids, toegang) => ({
      mails: toegang.mail
        ? [{ id: 'msg-pipeline-1', onderwerp: 'Factuur 2026-11', afzender: 'jan@klant.be', ontvangenOp: '2026-12-06T12:00:00Z', bron: 'postvak', route: `/mail?ruimte=${l.ruimte}&bericht=msg-pipeline-1` }]
        : [],
      bestanden: [{ id: 'cloud-file-1', naam: 'factuur.pdf', mimeType: 'application/pdf', bytes: 1200, bron: 'mail.pijplijn', bijgewerktOp: '2026-12-06T12:01:00Z', route: `/cloud?ruimte=${l.ruimte}&item=cloud-file-1` }],
      afspraken: [{ id: 'google:primary:ev-1', titel: 'Opvolgen factuur', begin: '2026-12-10T10:00', einde: '2026-12-10T11:00', bron: 'google', route: `/agenda?ruimte=${l.ruimte}&afspraak=ev-1` }],
      notities: [{ id: 'not-1', titel: 'Gespreksnotitie', soort: 'tekst', bijgewerktOp: '2026-12-06T12:02:00Z', route: `/notities?ruimte=${l.ruimte}&item=not-1` }],
      taken: [{ id: 'bord-1', titel: 'Factuur controleren', klaar: false, status: 'backlog', termijn: '', bron: 'bord', route: `/bord?ruimte=${l.ruimte}&bron=bord-1` }],
    }),
    audit: async () => {
      dossierAuditCount += 1;
    },
  };

  const dossierRouteMap = klantDossierRoutes(
    async () => ({
      service: 'crm',
      user: { id: 'owner-u1', role: 'owner', status: 'approved', email: 'owner@example.com' },
      tab: 'tab-1',
    }),
    { adapters: dossierAdapters },
  );

  // Прапорець вимкнений -> 403
  zetKlantDossierVlagVoorTest(null);
  const dossierUitResp = await dossierRouteMap['POST /api/owner/klantrelatiebeheer/dossier'][0]({
    event: {},
    body: { klantId },
  } as never) as unknown as { statusCode?: number; body?: string };
  check(
    'маршрут /api/owner/klantrelatiebeheer/dossier повертає 403 при вимкненому прапорці',
    dossierUitResp?.statusCode === 403 && String(dossierUitResp?.body || '').includes('CRM_DOSSIER_UIT'),
  );

  // Прапорець увімкнений, Sleutelkluis замкнена -> 423 SLEUTELKLUIS_GESLOTEN
  zetKlantDossierVlagVoorTest(() => true);
  dossierKluisOpen = false;
  const dossierDichtResp = await dossierRouteMap['POST /api/owner/klantrelatiebeheer/dossier'][0]({
    event: {},
    body: { klantId },
  } as never) as unknown as { statusCode?: number; body?: string };
  check(
    'маршрут /api/owner/klantrelatiebeheer/dossier повертає 423 SLEUTELKLUIS_GESLOTEN коли DEK закритий',
    dossierDichtResp?.statusCode === 423 && String(dossierDichtResp?.body || '').includes('SLEUTELKLUIS_GESLOTEN'),
  );

  // Sleutelkluis відкрита -> 200 із повним 360°-досьє
  dossierKluisOpen = true;
  const dossierOpenResp = await dossierRouteMap['POST /api/owner/klantrelatiebeheer/dossier'][0]({
    event: {},
    body: { klantId },
  } as never) as unknown as { statusCode?: number; body?: string };
  const dossierBody = JSON.parse(String(dossierOpenResp?.body || '{}'));
  check(
    '360°-досьє клієнта агрегує листи, файли, події, нотатки, завдання та mr:// зв’язки при відкритій Sleutelkluis і пише аудит',
    dossierOpenResp?.statusCode === 200 &&
      dossierBody.ok === true &&
      dossierBody.samenvatting?.mails >= 1 &&
      dossierBody.samenvatting?.bestanden >= 1 &&
      dossierBody.samenvatting?.afspraken >= 2 &&
      dossierBody.samenvatting?.notities >= 1 &&
      dossierBody.samenvatting?.taken >= 2 &&
      dossierBody.samenvatting?.koppelingen === 2 &&
      dossierAuditCount === 1,
  );

  // Ізоляція технічної ладе: коли служба mail недоступна в `technisch`, її джерело `afgeschermd`
  const techDossier = await (await import('../../backend/klantrelatiebeheer-dossier')).bouwKlantDossier360(
    techLade,
    { id: 'owner-u1', role: 'owner' },
    klantId,
    '',
    dossierAdapters,
  );
  check(
    'у технічній Lade неприєднана служба позначається як afgeschermd і не видає листи',
    techDossier.bronnenStatus.mail === 'afgeschermd' && techDossier.mails.length === 0,
  );

  // ------------------------------------------------------------------ 6. Межа клієнт↔сервер, GekoppeldeMiddelenBalk і чистота української локалі
  const uiBron = lees('src/klantrelatiebeheer/KlantDossier360.tsx');
  const pijplijnBron = lees('backend/mail-regels-pijplijn.ts');
  const dossierBron = lees('backend/klantrelatiebeheer-dossier.ts');
  check(
    'KlantDossier360.tsx не містить Node-імпортів, монтує GekoppeldeMiddelenBalk і не має заборонених літер',
    !/from ['"]node:/.test(uiBron) &&
      uiBron.includes('GekoppeldeMiddelenBalk') &&
      uiBron.includes('crm-ecosysteem-dossier-v1') &&
      !VERBODEN_CYRILLISCH.test(uiBron) &&
      !VERBODEN_CYRILLISCH.test(pijplijnBron) &&
      !VERBODEN_CYRILLISCH.test(dossierBron),
  );

  return einde();
}
