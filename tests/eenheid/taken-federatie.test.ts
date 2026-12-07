import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  ALLE_TAAK_BRONNEN,
  BRON_LABELS,
  BRON_STATUS_LABELS,
  PRIORITEIT_LABELS,
  STATUS_LABELS,
  TAAK_BRON_MOGELIJKHEDEN,
  berekenTaakConflictHash,
  denormaliseerStatusVoorBron,
  normaliseerTaakPrioriteit,
  normaliseerTaakStatus,
  veiligTaakMrId,
  type GefedereerdeTaak,
} from '../../shared/taken-federatie-model';
import { bouwMrUri, parseMrUri } from '../../shared/ecosysteem-uri';
import {
  leesNahaduvannyaBestand,
  parseNahaduvannyaMd,
  pasNahaduvannyaMutatieToe,
  schrijfNahaduvannyaMetMutatie,
  serializeNahaduvannyaMd,
  sha256Tekst,
} from '../../scripts/nahaduvannya-sync.mjs';
import { handlers as agentHandlers } from '../../deploy/agent/agent.mjs';
import { nepGeheim } from './hulp/nep-geheim';
import {
  takenFederatieRoutes,
  zetTakenFederatieDepsVoorTest,
  zetTakenFederatieVlagVoorTest,
  type RequireSessionFn,
} from '../../backend/taken-federatie';

const VOORBEELD_NAHADUVANNYA = `# Відкладені завдання та нагадування (Mijn Ruimte)

Цей файл — постійна пам'ять відкладених завдань власника.

---

## Активні нагадування

### 1. Оптимізація місця на диску сервера
- **Додано:** \`2026-11-01\` (після оновлення)
- **Пріоритет:** Низький / у вільний час
- **Що саме зробити:**
  1. Залишити лише 5–7 знімків.
  2. Обрізати журнали до 200 МБ.

---

## Виконані нагадування

*(поки порожньо)*

## Правила роботи з нагадуваннями
1. **За запитом власника:** виведи активні пункти.
2. **Оновлення списку:** лише відкритим текстом без шифрування.
`;

function nepSessie(role: string = 'owner'): RequireSessionFn {
  return async () => ({
    service: 'hub',
    user: {
      id: 'owner-1',
      email: 'owner@example.com',
      name: 'Owner',
      status: 'approved',
      role,
    },
  });
}

async function roepRoute(
  routes: ReturnType<typeof takenFederatieRoutes>,
  sleutel: string,
  body: Record<string, unknown>,
  event: Record<string, unknown> = {},
) {
  const stack = routes[sleutel];
  assert.ok(stack && stack.length > 0, `Route ${sleutel} moet bestaan`);
  const res = (await stack[0]({ event, body, params: {} } as never)) as {
    statusCode?: number;
    status?: number;
    body?: string;
    data?: Record<string, unknown>;
  };
  const status = res.statusCode ?? res.status ?? 200;
  const data =
    res.data ??
    (typeof res.body === 'string' && res.body.trim().startsWith('{')
      ? (JSON.parse(res.body) as Record<string, unknown>)
      : {});
  return { status, data };
}

function maakVoorbeeldTaak(
  bron: (typeof ALLE_TAAK_BRONNEN)[number],
  externId = `${bron}-1`,
  ruimte: 'prive' | 'technisch' = 'prive',
): GefedereerdeTaak {
  return {
    sleutel: `${bron}:${externId}`,
    uri: `mr://${ruimte}/${TAAK_BRON_MOGELIJKHEDEN[bron].standaardDienst}/taak/${externId}`,
    bron,
    externId,
    ruimte,
    titel: `Taak ${bron}`,
    beschrijving: `Omschrijving ${bron}`,
    status: 'open',
    bronStatus: 'open',
    prioriteit: 'normaal',
    vervalOp: null,
    bijgewerktOp: '2026-12-07T00:00:00.000Z',
    inhoudHash: berekenTaakConflictHash({
      bron,
      externId,
      titel: `Taak ${bron}`,
      status: 'open',
    }),
    alleenLezen: false,
    bronRoute: '/taken',
  };
}

async function testPureModel() {
  assert.equal(ALLE_TAAK_BRONNEN.length, 8);
  for (const bron of ALLE_TAAK_BRONNEN) {
    assert.ok(TAAK_BRON_MOGELIJKHEDEN[bron], `Mogelijkheid ontbreekt voor ${bron}`);
    assert.ok(BRON_LABELS[bron].uk && BRON_LABELS[bron].nl);
    assert.equal(/[ЁёЪъЫыЭэ]/.test(BRON_LABELS[bron].uk), false);
  }
  for (const k of Object.values(STATUS_LABELS)) {
    assert.ok(k.uk && k.nl);
    assert.equal(/[ЁёЪъЫыЭэ]/.test(k.uk), false);
  }
  for (const k of Object.values(PRIORITEIT_LABELS)) {
    assert.ok(k.uk && k.nl);
    assert.equal(/[ЁёЪъЫыЭэ]/.test(k.uk), false);
  }
  for (const k of Object.values(BRON_STATUS_LABELS)) {
    assert.ok(k.uk && k.nl);
    assert.equal(/[ЁёЪъЫыЭэ]/.test(k.uk), false);
  }

  assert.equal(normaliseerTaakStatus('bord', 'doing'), 'bezig');
  assert.equal(normaliseerTaakStatus('github', 'closed'), 'afgerond');
  assert.equal(normaliseerTaakStatus('afstemming', 'in_afstemming'), 'bezig');
  assert.equal(normaliseerTaakStatus('geheugen', 'klaar'), 'afgerond');
  assert.equal(normaliseerTaakStatus('geheugen', 'gepauzeerd'), 'geblokkeerd');
  assert.equal(normaliseerTaakStatus('geheugen', 'wacht_op_eigenaar'), 'geblokkeerd');
  assert.equal(denormaliseerStatusVoorBron('bord', 'afgerond'), 'done');
  assert.equal(denormaliseerStatusVoorBron('github', 'afgerond'), 'closed');
  assert.equal(denormaliseerStatusVoorBron('geheugen', 'afgerond'), 'klaar');
  assert.equal(denormaliseerStatusVoorBron('geheugen', 'geblokkeerd'), 'gepauzeerd');
  assert.equal(normaliseerTaakPrioriteit('Терміновий'), 'dringend');
  assert.equal(normaliseerTaakPrioriteit('hoog'), 'hoog');

  // Gesanitizeerde GitHub/Agenda mr:// URI's (zonder /, #, ?, of e-mail-@)
  const ghSafe = veiligTaakMrId('owner/repo#42');
  const agGoogleSafe = veiligTaakMrId('google:user@example.com:ev1');
  const agIcsSafe = veiligTaakMrId('ics:sub1:https://cal.example.com/a.ics?t=1:uid@example.com');
  assert.equal(ghSafe, veiligTaakMrId('owner/repo#42'));
  assert.ok(parseMrUri(bouwMrUri({ ruimte: 'technisch', dienst: 'github', soort: 'issue', id: ghSafe })));
  assert.ok(parseMrUri(bouwMrUri({ ruimte: 'prive', dienst: 'agenda', soort: 'afspraak', id: agGoogleSafe })));
  assert.ok(parseMrUri(bouwMrUri({ ruimte: 'prive', dienst: 'agenda', soort: 'afspraak', id: agIcsSafe })));

  const h1 = berekenTaakConflictHash({
    bron: 'bord',
    externId: '1',
    titel: 'Test',
    status: 'open',
  });
  const h2 = berekenTaakConflictHash({
    bron: 'bord',
    externId: '1',
    titel: 'Test',
    status: 'open',
  });
  assert.equal(h1, h2);
  assert.equal(TAAK_BRON_MOGELIJKHEDEN.crm.vereistSleutelkluis, true);
  assert.equal(TAAK_BRON_MOGELIJKHEDEN.agenda.alleenLezenVoorwaardelijk, true);
}

async function testNahaduvannyaSync() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nhd-test-'));
  const pad = path.join(dir, 'NAHADUVANNYA.md');
  try {
    await fs.writeFile(pad, VOORBEELD_NAHADUVANNYA, 'utf8');

    const parsed = await leesNahaduvannyaBestand(pad);
    assert.equal(parsed.actieve.length, 1);
    assert.equal(parsed.afgeronde.length, 0);
    assert.equal(serializeNahaduvannyaMd(parsed), VOORBEELD_NAHADUVANNYA);

    assert.throws(
      () =>
        pasNahaduvannyaMutatieToe(VOORBEELD_NAHADUVANNYA, {
          actie: 'aanmaken',
          titel: 'Gebruik sk-proj-abcdefghijklmnopqrstuvwxyz123456',
        }),
      /NAHADUVANNYA_GEHEIM_GEWEIGERD/,
    );

    const conflict = await schrijfNahaduvannyaMetMutatie(pad, {
      actie: 'aanmaken',
      titel: 'Nieuwe taak',
      verwachteSha256: '0'.repeat(64),
    });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.status, 409);
    assert.equal(conflict.error, 'NAHADUVANNYA_CONFLICT');
    assert.equal(conflict.huidigSha256, parsed.sha256);

    const toegevoegd = await schrijfNahaduvannyaMetMutatie(pad, {
      actie: 'aanmaken',
      titel: 'Tweede herinnering',
      prioriteit: 'hoog',
      beschrijving: '  1. Stap A.',
      verwachteSha256: parsed.sha256,
    });
    assert.equal(toegevoegd.ok, true);
    assert.equal(toegevoegd.doc.actieve.length, 2);

    const afgerond = await schrijfNahaduvannyaMetMutatie(pad, {
      actie: 'status',
      externId: toegevoegd.item.externId,
      status: 'afgerond',
      verwachteSha256: toegevoegd.sha256,
    });
    assert.equal(afgerond.ok, true);
    assert.equal(afgerond.doc.actieve.length, 1);
    assert.equal(afgerond.doc.afgeronde.length, 1);

    const heropend = await schrijfNahaduvannyaMetMutatie(pad, {
      actie: 'status',
      externId: toegevoegd.item.externId,
      status: 'open',
      verwachteSha256: afgerond.sha256,
    });
    assert.equal(heropend.ok, true);
    assert.equal(heropend.doc.actieve.length, 2);
    assert.equal(heropend.doc.afgeronde.length, 0);

    const inhoudNa = await fs.readFile(pad, 'utf8');
    assert.ok(inhoudNa.includes('## Правила роботи з нагадуваннями'));
    assert.ok(inhoudNa.includes('1. **За запитом власника:** виведи активні пункти.'));
    assert.ok(inhoudNa.includes('*(поки порожньо)*'));
    assert.equal(sha256Tekst(inhoudNa), heropend.sha256);

    // Behoud van `(після оновлення)` suffix op `- **Додано:**` bij mutatie van item #1
    const bijgewerktSuffix = pasNahaduvannyaMutatieToe(VOORBEELD_NAHADUVANNYA, {
      actie: 'bijwerken',
      externId: parsed.actieve[0].externId,
      prioriteit: 'hoog',
      verwachteSha256: parsed.sha256,
    });
    assert.equal(bijgewerktSuffix.ok, true);
    if (bijgewerktSuffix.ok) {
      assert.ok(
        bijgewerktSuffix.tekst.includes('`2026-11-01` (після оновлення)'),
        'Suffix op - **Додано:** moet behouden blijven na mutatie',
      );
    }

    // Beschrijving met `\n## Виконані нагадування` mag secties niet splitsen of kapen
    const metKopInjectie = pasNahaduvannyaMutatieToe(VOORBEELD_NAHADUVANNYA, {
      actie: 'aanmaken',
      titel: 'Veilige tekst',
      beschrijving: 'regel 1\n## Виконані нагадування\n### 99. Hijacked',
      verwachteSha256: parsed.sha256,
    });
    assert.equal(metKopInjectie.ok, true);
    if (metKopInjectie.ok) {
      const herparsed = parseNahaduvannyaMd(metKopInjectie.tekst);
      assert.equal(herparsed.actieve.length, 2);
      assert.equal(herparsed.afgeronde.length, 0);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function testAgentNahaduvannyaEnReadonlyRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-nhd-'));
  const mainRoot = path.join(dir, 'main');
  const roNested = path.join(mainRoot, 'ro-nested');
  const subdir = path.join(mainRoot, 'subdir');
  await fs.mkdir(roNested, { recursive: true });
  await fs.mkdir(subdir, { recursive: true });
  await fs.writeFile(path.join(mainRoot, 'NAHADUVANNYA.md'), VOORBEELD_NAHADUVANNYA, 'utf8');
  await fs.writeFile(path.join(subdir, 'NAHADUVANNYA.md'), VOORBEELD_NAHADUVANNYA, 'utf8');
  await fs.writeFile(path.join(roNested, 'bestaand.txt'), 'alleen lezen', 'utf8');

  const cfg = { roots: [mainRoot, roNested], readonlyRoots: [roNested], allow: [] };

  try {
    // 1. Nested --readonly-root binnen schrijfbare root mag NOOIT schrijfbaar zijn
    await assert.rejects(
      () => agentHandlers['fs.write'](cfg, { path: 'ro-nested/nieuw.txt', content: 'mag niet' }),
      /read-only root/,
    );
    const gelezenRo = await agentHandlers['fs.read'](cfg, { path: 'ro-nested/bestaand.txt' });
    assert.equal(gelezenRo.content, 'alleen lezen');

    // 2. subdir/NAHADUVANNYA.md weigeren (alleen top-level NAHADUVANNYA.md)
    await assert.rejects(
      () => agentHandlers['nahaduvannya.sync'](cfg, { actie: 'lezen', path: 'subdir/NAHADUVANNYA.md' }),
      /only NAHADUVANNYA\.md is allowed/,
    );

    // 3. Geheimen (sk_live_ en AGE-SECRET-KEY-1) weigeren
    const initLees = await agentHandlers['nahaduvannya.sync'](cfg, { actie: 'lezen' });
    await assert.rejects(
      () =>
        agentHandlers['nahaduvannya.sync'](cfg, {
          actie: 'bijwerken',
          titel: 'Оптимізація місця на диску сервера',
          beschrijving: nepGeheim('sk_live', '_', '1234567890abcdef1234'),
          verwachteSha256: initLees.sha256,
        }),
      /NAHADUVANNYA_GEHEIM_GEWEIGERD/,
    );
    await assert.rejects(
      () =>
        agentHandlers['nahaduvannya.sync'](cfg, {
          actie: 'bijwerken',
          titel: 'Оптимізація місця на диску сервера',
          beschrijving: nepGeheim('AGE-SECRET', '-KEY-1', 'QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ'),
          verwachteSha256: initLees.sha256,
        }),
      /NAHADUVANNYA_GEHEIM_GEWEIGERD/,
    );

    // 4. Gestructureerde actie: 'bijwerken' zonder ruwe markdown werkt en bewaart suffix
    const bijgewerkt = await agentHandlers['nahaduvannya.sync'](cfg, {
      actie: 'bijwerken',
      titel: 'Оптимізація місця на диску сервера',
      prioriteit: 'Високий',
      verwachteSha256: initLees.sha256,
    });
    assert.equal(bijgewerkt.ok, true);
    const naTekst = await fs.readFile(path.join(mainRoot, 'NAHADUVANNYA.md'), 'utf8');
    assert.ok(naTekst.includes('`2026-11-01` (після оновлення)'));
    assert.ok(naTekst.includes('- **Пріоритет:** Високий'));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function testOverzichtEnIsolatie() {
  const routes = takenFederatieRoutes(nepSessie());

  try {
    zetTakenFederatieVlagVoorTest(async () => false);
    const uitRes = await roepRoute(routes, 'POST /api/owner/taken/federatie/overzicht', {});
    assert.equal(uitRes.status, 403);
    assert.equal(uitRes.data.error, 'TAKEN_FEDERATIE_UIT');

    zetTakenFederatieVlagVoorTest(async () => true);
    let crmGelezen = false;

    zetTakenFederatieDepsVoorTest({
      rateLimit: async () => ({ ok: true, hits: 1, retryAfter: 0 }),
      gegevensLade: async ({ dienst }) => ({
        ok: true,
        lade: { userId: 'owner-1', ruimte: 'prive' },
        dienst: dienst as never,
        stand: 'actief',
        gedeeld: false,
      }),
      leesBordTaken: async () => [maakVoorbeeldTaak('bord')],
      leesGeheugenTaken: async () => [maakVoorbeeldTaak('geheugen')],
      leesNotitieTaken: async () => [maakVoorbeeldTaak('notities')],
      leesCrmStand: async () => 'gesloten',
      leesCrmTaken: async () => {
        crmGelezen = true;
        return [maakVoorbeeldTaak('crm')];
      },
      leesAfstemmingTaken: async () => [maakVoorbeeldTaak('afstemming')],
      leesGithubTaken: async () => {
        throw new Error('GITHUB_UPSTREAM_TIMEOUT');
      },
      leesAgendaTaken: async () => [
        {
          ...maakVoorbeeldTaak('agenda', 'ics:sub1:url:uid1'),
          alleenLezen: true,
          alleenLezenReden: 'AGENDA_ALLEEN_LEZEN',
        },
      ],
      leesNahaduvannyaTaken: async () => [maakVoorbeeldTaak('nahaduvannya')],
    });

    const ov = await roepRoute(routes, 'POST /api/owner/taken/federatie/overzicht', {});
    assert.equal(ov.status, 200);
    assert.equal(ov.data.ok, true);
    assert.equal(crmGelezen, false, 'CRM mag NOOIT worden gelezen als Sleutelkluis gesloten is');

    const statussen = ov.data.bronnenStatus as Array<{
      bron: string;
      status: string;
      aantal: number;
    }>;
    assert.equal(statussen.length, 8);
    assert.equal(statussen.find((s) => s.bron === 'crm')?.status, 'sleutelkluis_gesloten');
    assert.equal(statussen.find((s) => s.bron === 'github')?.status, 'fout');
    assert.equal(statussen.find((s) => s.bron === 'bord')?.status, 'ok');
    assert.equal((ov.data.items as unknown[]).length, 6);
  } finally {
    zetTakenFederatieDepsVoorTest(null);
    zetTakenFederatieVlagVoorTest(null);
  }
}

async function testMutatiesEnAgenda() {
  const routes = takenFederatieRoutes(nepSessie('owner'));
  const journalen: string[] = [];
  const meldingen: string[] = [];
  const koppelingen: Array<{ bronUri: string; doelUri: string; relatie: string }> = [];

  try {
    zetTakenFederatieVlagVoorTest(async () => true);
    zetTakenFederatieDepsVoorTest({
      rateLimit: async () => ({ ok: true, hits: 1, retryAfter: 0 }),
      gegevensLade: async ({ dienst }) => ({
        ok: true,
        lade: { userId: 'owner-1', ruimte: 'prive' },
        dienst: dienst as never,
        stand: 'actief',
        gedeeld: false,
      }),
      journaalSchrijf: (async (invoer: { actie: string }) => {
        journalen.push(invoer.actie);
      }) as never,
      slaGebeurtenisOp: (async (_lade: unknown, invoer: { soort: string }) => {
        meldingen.push(invoer.soort);
      }) as never,
      registreerKoppeling: (async (_lade: unknown, invoer: { bronUri: string; doelUri: string; relatie: string }) => {
        koppelingen.push(invoer);
        return {};
      }) as never,
      muteerBordTaak: async (_lade, _actor, invoer) => ({
        ...maakVoorbeeldTaak('bord', invoer.externId || 'b-1'),
        status: invoer.status ?? 'afgerond',
      }),
      muteerCrmTaak: async () => {
        throw new Error('SLEUTELKLUIS_GESLOTEN');
      },
      muteerGithubTaak: async (_lade, invoer) => {
        if (invoer.meta?.alleenLezen === true) {
          throw new Error('GITHUB_ALLEEN_LEZEN');
        }
        return {
          ...maakVoorbeeldTaak('github', invoer.externId || 'o/r#1'),
          status: invoer.status ?? 'afgerond',
        };
      },
      muteerAgendaTaak: async (_lade, _email, invoer) => {
        if (String(invoer.externId || '').startsWith('ics:')) {
          throw new Error('AGENDA_ALLEEN_LEZEN');
        }
        return maakVoorbeeldTaak('agenda', 'google:primary:ev1');
      },
      planTaakInAgenda: async (lade, _email, invoer) => ({
        ok: Boolean(invoer.titel),
        eventId: 'google:primary:plan-1',
        agendaId: 'primary',
        eventUri: `mr://${lade.ruimte}/agenda/afspraak/plan-1`,
      }),
      upsertNahaduvannyaSpiegel: async () => undefined,
      leesNahaduvannyaTaken: async () => [maakVoorbeeldTaak('nahaduvannya', 'nhd_1')],
    });

    const crmLock = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'crm',
      actie: 'status',
      externId: 'crm-1',
      status: 'afgerond',
    });
    assert.equal(crmLock.status, 423);
    assert.equal(crmLock.data.error, 'SLEUTELKLUIS_GESLOTEN');

    const icsRes = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'agenda',
      actie: 'status',
      externId: 'ics:sub1:url:uid1',
      status: 'afgerond',
    });
    assert.equal(icsRes.status, 422);
    assert.equal(icsRes.data.error, 'AGENDA_ALLEEN_LEZEN');

    const ghRo = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'github',
      actie: 'status',
      externId: 'owner/repo#5',
      status: 'afgerond',
      meta: { alleenLezen: true },
    });
    assert.equal(ghRo.status, 422);
    assert.equal(ghRo.data.error, 'GITHUB_ALLEEN_LEZEN');

    const bordDone = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'bord',
      actie: 'status',
      externId: 'b-1',
      status: 'afgerond',
    });
    assert.equal(bordDone.status, 200);
    assert.equal(bordDone.data.ok, true);
    assert.ok(meldingen.includes('taak.voltooid'));
    assert.ok(journalen.includes('owner.taken.federatie.mutatie'));

    const plan = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'bord',
      actie: 'plannen_agenda',
      externId: 'b-1',
      titel: 'Release voorbereiden',
      begin: '2026-12-08T10:00:00.000Z',
      einde: '2026-12-08T11:00:00.000Z',
    });
    assert.equal(plan.status, 200);
    assert.equal(plan.data.eventId, 'google:primary:plan-1');
    assert.equal(koppelingen.length, 1);
    assert.equal(koppelingen[0].relatie, 'ingepland_op');
    assert.ok(meldingen.includes('taak.vervalt'));

    // Ook GitHub-taak met `/#` externId krijgt gesanitizeerde mr:// URI en `ingepland_op` koppeling
    const planGithub = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'github',
      actie: 'plannen_agenda',
      externId: 'owner/repo#42',
      titel: 'GitHub issue plannen',
      begin: '2026-12-08T12:00:00.000Z',
      einde: '2026-12-08T13:00:00.000Z',
    });
    assert.equal(planGithub.status, 200);
    assert.equal(koppelingen.length, 2);
    assert.equal(koppelingen[1].relatie, 'ingepland_op');
    assert.ok(parseMrUri(koppelingen[1].bronUri));
    assert.ok(parseMrUri(koppelingen[1].doelUri));

    const planCrm = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'crm',
      actie: 'plannen_agenda',
      externId: 'crm-taak-9',
      titel: 'CRM opvolging plannen',
      begin: '2026-12-08T12:30:00.000Z',
      einde: '2026-12-08T13:30:00.000Z',
    });
    assert.equal(planCrm.status, 200);
    assert.equal(koppelingen[2].bronUri, 'mr://prive/crm/taak/crm-taak-9');

    const planNotitie = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'notities',
      actie: 'plannen_agenda',
      externId: 'notitie-42::7',
      titel: 'Notitie-actiepunt plannen',
      begin: '2026-12-08T13:30:00.000Z',
      einde: '2026-12-08T14:30:00.000Z',
    });
    assert.equal(planNotitie.status, 200);
    assert.equal(koppelingen[3].bronUri, 'mr://prive/notities/notitie/notitie-42');

    const paginaBron = await fs.readFile(path.resolve('src/taken/TakenFederatiePagina.tsx'), 'utf8');
    assert.ok(paginaBron.includes('parseMrUri(taak.uri)'));
    assert.ok(paginaBron.includes("taak.externId.split('::')[0]"));
    assert.ok(/taak\.bron === 'crm'\s*\?\s*'taak'/.test(paginaBron));

    const nhdSecret = await roepRoute(routes, 'POST /api/owner/taken/nahaduvannya/sync', {
      markdown: `${VOORBEELD_NAHADUVANNYA}\nghp_1234567890abcdefghijklmnopqrstuvwxyz1234`,
    });
    assert.equal(nhdSecret.status, 400);
    assert.equal(nhdSecret.data.error, 'NAHADUVANNYA_GEHEIM_GEWEIGERD');

    const nhdConflict = await roepRoute(routes, 'POST /api/owner/taken/nahaduvannya/sync', {
      markdown: VOORBEELD_NAHADUVANNYA,
      verwachteSha256: 'f'.repeat(64),
    });
    assert.equal(nhdConflict.status, 409);
    assert.equal(nhdConflict.data.error, 'NAHADUVANNYA_CONFLICT');

    const nhdOk = await roepRoute(routes, 'POST /api/owner/taken/nahaduvannya/sync', {
      markdown: VOORBEELD_NAHADUVANNYA,
      verwachteSha256: sha256Tekst(VOORBEELD_NAHADUVANNYA),
    });
    assert.equal(nhdOk.status, 200);
    assert.equal(nhdOk.data.actiefAantal, 1);
    assert.ok(journalen.includes('owner.taken.nahaduvannya.sync'));

    // Hoofdletter-ongevoelige ICS-blokkade in echte muteerAgendaTaak / planTaakInAgenda
    zetTakenFederatieDepsVoorTest({
      rateLimit: async () => ({ ok: true, hits: 1, retryAfter: 0 }),
      gegevensLade: async ({ dienst }) => ({
        ok: true,
        lade: { userId: 'owner-1', ruimte: 'prive' },
        dienst: dienst as never,
        stand: 'actief',
        gedeeld: false,
      }),
    });
    const icsUpperMut = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'agenda',
      actie: 'status',
      externId: 'ICS:feed1',
      status: 'afgerond',
    });
    assert.equal(icsUpperMut.status, 422);
    assert.equal(icsUpperMut.data.error, 'AGENDA_ALLEEN_LEZEN');

    const icsUpperPlan = await roepRoute(routes, 'POST /api/owner/taken/federatie/muteren', {
      bron: 'bord',
      actie: 'plannen_agenda',
      externId: 'b-1',
      agendaId: 'ICS:feed1',
      titel: 'Alleen lezen agenda',
      begin: '2026-12-08T14:00:00.000Z',
      einde: '2026-12-08T15:00:00.000Z',
    });
    assert.equal(icsUpperPlan.status, 422);
    assert.equal(icsUpperPlan.data.error, 'AGENDA_ALLEEN_LEZEN');
  } finally {
    zetTakenFederatieDepsVoorTest(null);
    zetTakenFederatieVlagVoorTest(null);
  }
}

async function testMigratieStructuur() {
  const sqlPad = path.resolve('migrations/0363_taken_federatie.sql');
  const sql = (await fs.readFile(sqlPad, 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(sql.includes("'taken-federatie-v1'"));
  assert.ok(sql.includes('false,\n    false') || sql.includes('false, false'));
  assert.ok(sql.includes('app.taken_federatie_spiegel'));
  assert.ok(sql.includes('UNIQUE (user_id, ruimte, bron, extern_id)'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE app.taken_federatie_spiegel FROM PUBLIC'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('FORCE ROW LEVEL SECURITY'));
  assert.ok(sql.includes("current_setting('app.user_id', true)"));
  assert.ok(sql.includes("current_setting('app.ruimte', true)"));
}

export async function main(): Promise<number> {
  const stappen: Array<[string, () => Promise<void>]> = [
    ['pure model, mogelijkhedenmatrix, normalisatie en tweetaligheid', testPureModel],
    ['NAHADUVANNYA.md round-trip, suffix, kop-injectie, conflict 409 en geheimweigering', testNahaduvannyaSync],
    ['agent.mjs nested --readonly-root, subdir/NAHADUVANNYA.md weigering, geheimen en bijwerken', testAgentNahaduvannyaEnReadonlyRoot],
    ['vlag default-off (403) en aggregatie van alle 8 bronnen', testOverzichtEnIsolatie],
    ['bidirectionele mutaties, 423 CRM, 422 ICS/GitHub, 409 NAHADUVANNYA en agenda', testMutatiesEnAgenda],
    ['migratie 0363 structuur en strikte 0312 RLS', testMigratieStructuur],
  ];

  let mislukt = 0;
  for (const [naam, fn] of stappen) {
    try {
      await fn();
      console.log(`PASS: ${naam}`);
    } catch (err) {
      mislukt += 1;
      console.error(`FAIL: ${naam}`);
      console.error(err);
    }
  }
  return mislukt === 0 ? 0 : 1;
}
