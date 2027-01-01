// Модульні та інтеграційні випробування EENHEID-002:
//   1. Гасіння завислої капсули `uitrol.gestart` під дзвіночком після завершення встановлення (`uitrol.klaar`/`afgebroken`/`teruggedraaid`/`mislukt`), за `runId`/`uitrolSleutel`, за `actieveVersie` та закриття запису в БД (`status = 'opgelost'`).
//   2. `admin.tarasevych.com` → «Доступ ШІ»: усі 15 канонічних агентів включно з `antigravity` у `PRESET_AGENTEN`, 4 початкові режими (`ask`, `read-always`, `always`, `off`) за один підпис та точний `slug` у блоці `zonderAgent` (`antigravity` замість `google-antigravity`).
//   3. Пряме керування власником політикою `automatisch_beperkt` у «Гнучкі права» (`Voorbereiders.tsx` + `AgentToevoegen.tsx` + `orch-regels`) через штатний підпис ключем доступу власника без зміни root-скриптів `deploy/`.
//   4. Оновлений рецепт підключення Antigravity (`mcp_config.json` зі `"serverUrl"`, команда мосту `Verbind`, канонічне сховище `Tarasevych/hub`, OAuth 2.1, `/mr` та `mijn_ruimte_start_context`) зі збереженням `ZCODE_MARKT`.
//   5 і 6. Доведення розділу «6. Дозволи» (`ConnectorsTab.tsx` + `RechtenKiezer.tsx`): єдина правдива причина технічного делегування без суперечності, кнопка 1-клік `activeer-tech`, компактний стан при відсутності змін, згорнутий блок «Вже було», групування пар просторів без сліпих дублікатів та виразний приклад назви інструмента.
//   7. Перевірка Абсолютного мовного закону (`taalFouten()` = 0, `taalwetOvertreding()` = false, 0 символів `\r`).

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { taalFouten } from './hulp/taalcontrole';
import { detecteerLiveVoortgang } from '../../shared/meldingen-puls/kern';
import type { MeldingEcosysteemGebeurtenis } from '../../shared/meldingen-ecosysteem/model';
import {
  ruimVerouderdeUitrolGestartMeldingenOp,
  sluitUitrolGestartMeldingVoorRun,
} from '../../backend/uitrol-uitvoeringen';
import { slaGebeurtenisOp } from '../../backend/meldingen-ecosysteem';
import { alsGebruiker } from '../../backend/ai-toestemmingen';
import {
  PRESET_AGENTEN,
  bepaalVerbindingAgentId,
  bouwAgentToevoegenOps,
} from '../../src/BeheerAiBeleidWeergave';
import { CAPABILITIES } from '../../shared/ai-beleid/catalogus';
import { assertPolicy, buildDraft, evaluate, type Policy } from '../../shared/ai-beleid/model';
import * as aiBeleidKern from '../../deploy/goedkeuring/ai-beleid-kern.mjs';
import { V2_AGENTEN } from '../../shared/connector-v2/agenten';
import { V2_OPTIES } from '../../shared/connector-v2/catalogus';
import { toolNaam } from '../../shared/connector-v2/namen';
import { WEIGER_UITLEG } from '../../shared/ai-toegang-diagnose';
import { ORCH_CODES, ORCH_ROUTES, type OrchAutomatischBeperktStand } from '../../shared/orch-model';
import { orchRoutes } from '../../backend/orch-routes';
import type { BesluitVoorToepassen } from '../../backend/orch-opslag';
import AutomatischBeperktBeheer, { samenvatAutomatischBeperktStand } from '../../src/uitrol/AutomatischBeperktBeheer';
import {
  ANTIGRAVITY_REPO_URL,
  ZCODE_MARKT,
  antigravityConfig,
  antigravityVerbindOpdracht,
  heeftEenKlik,
  recept,
} from '../../src/agenten/verbind-recepten';
import RechtenKiezer, { groepeerVerschilSleutels } from '../../src/connector-v2/RechtenKiezer';
import { kiesVoorbeeldOptie } from '../../src/connector-v2/ConnectorsTab';
import { taalwetOvertreding } from '../../shared/vaardigheden-ecosysteem';

const lees = (pad: string) => readFileSync(pad, 'utf8');

function maakGebeurtenis(patch: Partial<MeldingEcosysteemGebeurtenis> & { id: string; bron: string; titel: string }): MeldingEcosysteemGebeurtenis {
  const nu = 1_798_800_000_000;
  return {
    id: patch.id,
    userId: patch.userId ?? 'eigenaar-1',
    ruimte: patch.ruimte ?? 'technisch',
    externeSleutel: patch.externeSleutel ?? patch.id,
    kanaal: patch.kanaal ?? 'systeem',
    subdomein: patch.subdomein ?? 'admin',
    bron: patch.bron,
    prioriteit: patch.prioriteit ?? 'normaal',
    status: patch.status ?? 'nieuw',
    titel: patch.titel,
    bericht: patch.bericht ?? '',
    uitleg: patch.uitleg ?? '',
    contextLabel: patch.contextLabel ?? 'Оновлення · 20270101-114500',
    herhalingen: patch.herhalingen ?? 1,
    uitgesteldTot: null,
    bijlagen: [],
    acties: [],
    meta: patch.meta ?? {},
    aiSamenvatting: null,
    aangemaaktOp: patch.aangemaaktOp ?? nu - 120_000,
    bijgewerktOp: patch.bijgewerktOp ?? nu - 120_000,
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('eenheid-002-herstel-ui-beleid-en-puls');
  const nu = 1_798_800_000_000;

  // ================================================================ 1. Вада 1: капсула uitrol.gestart під дзвіночком і закриття в БД
  const runId = '20270101T114500Z-a1b2c3d4';
  const startGeb = maakGebeurtenis({
    id: 'geb-start',
    externeSleutel: `uitrol:run:${runId}:gestart`,
    bron: 'uitrol.gestart',
    titel: 'Розпочато встановлення 20270101-114500 / Installatie 20270101-114500 gestart',
    aangemaaktOp: nu - 180_000,
    bijgewerktOp: nu - 180_000,
    meta: { soort: 'uitrol.gestart', runId, uitrolSleutel: `run:${runId}`, versie: '20270101-114500' },
  });

  const pilActief = detecteerLiveVoortgang([startGeb], 'uk', nu, { actieveVersie: '20261229-180000' });
  check('1.1: поки встановлення справді триває (actieveVersie старіша), капсула показується', pilActief !== null && pilActief.id === 'geb-start');

  const klaarGebUk = maakGebeurtenis({
    id: 'geb-klaar',
    externeSleutel: `uitrol:run:${runId}:klaar:OK`,
    bron: 'uitrol.klaar',
    titel: 'Оновлення 20270101-114500 встановлено',
    aangemaaktOp: nu - 60_000,
    bijgewerktOp: nu - 60_000,
    meta: { soort: 'uitrol.klaar', versie: '20270101-114500' },
  });
  check(
    '1.2: подія uitrol.klaar із заголовком «встановлено» (без слова «завершено» й навіть без runId) гасить капсулу uitrol.gestart за спільним коренем uitrol',
    detecteerLiveVoortgang([klaarGebUk, startGeb], 'uk', nu) === null &&
      detecteerLiveVoortgang([startGeb, klaarGebUk], 'uk', nu) === null,
  );

  for (const [soort, titel] of [
    ['uitrol.teruggedraaid', 'Виконано відкат випуску 20270101-114500'],
    ['uitrol.afgebroken', 'Встановлення 20270101-114500 перервано'],
    ['uitrol.mislukt', 'Помилка встановлення 20270101-114500'],
  ] as const) {
    const eindGeb = maakGebeurtenis({
      id: `geb-${soort}`,
      bron: soort,
      titel,
      aangemaaktOp: nu - 50_000,
      bijgewerktOp: nu - 50_000,
      meta: { soort },
    });
    check(`1.3: кінцева подія ${soort} («${titel}») гасить капсулу uitrol.gestart`, detecteerLiveVoortgang([eindGeb, startGeb], 'uk', nu) === null);
  }

  const zelfdeRunGeb = maakGebeurtenis({
    id: 'geb-zelfde-run',
    bron: 'systeem',
    titel: 'Статус запуску оновлено',
    aangemaaktOp: nu - 180_000,
    bijgewerktOp: nu - 180_000,
    meta: { runId, uitrolSleutel: `run:${runId}`, soort: 'uitrol.klaar' },
  });
  check(
    '1.4: збіг за спільним meta.runId / meta.uitrolSleutel гасить капсулу навіть за однакового bijgewerktOp',
    detecteerLiveVoortgang([startGeb, zelfdeRunGeb], 'uk', nu) === null,
  );

  check(
    '1.5: якщо сервер уже працює на тій самій або новішій actieveVersie, завислий uitrol.gestart не показується',
    detecteerLiveVoortgang([startGeb], 'uk', nu, { actieveVersie: '20270101-114500' }) === null &&
      detecteerLiveVoortgang([startGeb], 'uk', nu, { actieveVersie: '20270101-134500' }) === null,
  );

  // Перевірка SQL-закриття стартового запису в app.melding_ecosysteem_gebeurtenissen
  const uitgevoerdeSql: Array<{ sql: string; params: unknown[] }> = [];
  const nepDb = new Map<string, { status: string; versie: string; bron: string }>([
    [`uitrol:run:${runId}:gestart`, { status: 'nieuw', versie: '20270101-114500', bron: 'uitrol.gestart' }],
    ['uitrol:run:20261229T180000Z-11112222:gestart', { status: 'gelezen', versie: '20261229-180000', bron: 'uitrol.gestart' }],
    ['uitrol:run:20270101T150000Z-99998888:gestart', { status: 'nieuw', versie: '20270101-150000', bron: 'uitrol.gestart' }],
  ]);
  const nepRunner = async (uid: string, fn: (q: (sql: string, params?: unknown[]) => Promise<{ rowCount: number }>) => Promise<number>) =>
    fn(async (sql, params = []) => {
      uitgevoerdeSql.push({ sql, params });
      if (params.length === 3 && typeof params[1] === 'string') {
        const sl = `uitrol:run:${params[1]}:gestart`;
        const rij = nepDb.get(sl);
        if (uid === 'eigenaar-1' && rij && rij.status !== 'opgelost') {
          rij.status = 'opgelost';
          return { rowCount: 1 };
        }
        return { rowCount: 0 };
      }
      if (params.length === 3 && Array.isArray(params[1])) {
        const sleutels = new Set(params[1] as string[]);
        const actieveV = String(params[2] || '');
        let n = 0;
        for (const [k, rij] of nepDb.entries()) {
          if (rij.status === 'opgelost' || rij.status === 'archief') continue;
          if (sleutels.has(k) || (actieveV && rij.versie <= actieveV)) {
            rij.status = 'opgelost';
            n += 1;
          }
        }
        return { rowCount: n };
      }
      return { rowCount: 0 };
    });

  const geslotenEen = await sluitUitrolGestartMeldingVoorRun(
    { eigenaarId: 'eigenaar-1', runId, klaarTijd: '2027-01-01T11:50:00.000Z' },
    nepRunner,
  );
  const geslotenOud = await ruimVerouderdeUitrolGestartMeldingenOp(
    { eigenaarId: 'eigenaar-1', afgerondeRunIds: [runId], actieveVersie: '20270101-114500' },
    nepRunner,
  );
  check(
    '1.6: сервер закриває uitrol:run:<id>:gestart у status=opgelost при завершенні запуску і підчищає старі записи <= actieveVersie, не чіпаючи майбутній активний запуск',
    geslotenEen === 1 &&
      geslotenOud === 1 &&
      nepDb.get(`uitrol:run:${runId}:gestart`)?.status === 'opgelost' &&
      nepDb.get('uitrol:run:20261229T180000Z-11112222:gestart')?.status === 'opgelost' &&
      nepDb.get('uitrol:run:20270101T150000Z-99998888:gestart')?.status === 'nieuw' &&
      uitgevoerdeSql.every((x) => x.sql.includes("ruimte = 'technisch'") && x.sql.includes("SET status = 'opgelost'")),
  );
  check(
    '1.7: CanoniekMeldingencentrum передає відому actieveVersie у detecteerLiveVoortgang без зайвих запитів',
    lees('src/CanoniekMeldingencentrum.tsx').includes('bekendeActieveVersie') &&
      lees('src/CanoniekMeldingencentrum.tsx').includes('{ actieveVersie: bekendeActieveVersie }'),
  );

  if (process.env.DATABASE_URL) {
    const pgTestUser = `eenheid-002-eigenaar-${randomUUID()}`;
    const pgRunAfgerond = '20270101T114500Z-aaaa1111';
    const pgRunOud = '20261229T180000Z-bbbb2222';
    const pgRunActief = '20270101T150000Z-cccc3333';
    try {
      for (const [rId, v] of [
        [pgRunAfgerond, '20270101-114500'],
        [pgRunOud, '20261229-180000'],
        [pgRunActief, '20270101-150000'],
      ] as const) {
        await slaGebeurtenisOp(
          { userId: pgTestUser, ruimte: 'technisch' },
          {
            externeSleutel: `uitrol:run:${rId}:gestart`,
            kanaal: 'systeem',
            subdomein: 'admin',
            bron: 'uitrol.gestart',
            soort: 'uitrol.gestart',
            ernst: 'info',
            titel: `Розпочато встановлення ${v} / Installatie ${v} gestart`,
            bericht: `Запуск ${v}`,
            contextLabel: `Оновлення · ${v}`,
            meta: { uitrolSleutel: `run:${rId}`, runId: rId, versie: v },
          },
        );
      }
      const pgGeslotenEen = await sluitUitrolGestartMeldingVoorRun({
        eigenaarId: pgTestUser,
        runId: pgRunAfgerond,
        klaarTijd: '2027-01-01T11:50:00.000Z',
      });
      const pgGeslotenOud = await ruimVerouderdeUitrolGestartMeldingenOp({
        eigenaarId: pgTestUser,
        afgerondeRunIds: [pgRunAfgerond],
        actieveVersie: '20270101-114500',
      });
      const pgStatussen = await alsGebruiker(pgTestUser, async (q) => {
        const res = await q(
          `SELECT externe_sleutel, status
             FROM app.melding_ecosysteem_gebeurtenissen
            WHERE user_id = $1 AND ruimte = 'technisch'
            ORDER BY externe_sleutel ASC`,
          [pgTestUser],
        );
        return new Map(res.rows.map((r) => [String(r.externe_sleutel), String(r.status)]));
      });
      check(
        '1.8: жива PostgreSQL 18.6 (RLS mijnruimte_app) закриває uitrol:run:<id>:gestart і підчищає версії <= actieveVersie',
        pgGeslotenEen === 1 &&
          pgGeslotenOud === 1 &&
          pgStatussen.get(`uitrol:run:${pgRunAfgerond}:gestart`) === 'opgelost' &&
          pgStatussen.get(`uitrol:run:${pgRunOud}:gestart`) === 'opgelost' &&
          pgStatussen.get(`uitrol:run:${pgRunActief}:gestart`) === 'nieuw',
      );
    } finally {
      await alsGebruiker(pgTestUser, async (q) => {
        await q(`DELETE FROM app.melding_ecosysteem_gebeurtenissen WHERE user_id = $1`, [pgTestUser]);
      });
    }
  }

  // ================================================================ 2. Вада 2: «Доступ ШІ» (PRESET_AGENTEN, 4 режими, точний slug)
  const alleV2Slugs = V2_AGENTEN.map((a) => a.slug);
  const presetIds = PRESET_AGENTEN.map((p) => p.id);
  check(
    '2.1: PRESET_AGENTEN містить усі 15 канонічних агентів V2_AGENTEN (antigravity на першій позиції) + mistral і perplexity',
    PRESET_AGENTEN[0]?.id === 'antigravity' &&
      alleV2Slugs.every((s) => presetIds.includes(s)) &&
      presetIds.includes('mistral') &&
      presetIds.includes('perplexity'),
  );

  check(
    '2.2: bepaalVerbindingAgentId повертає точний antigravity для «Google Antigravity» (з переданим slug і за назвою), а не google-antigravity',
    bepaalVerbindingAgentId({ naam: 'Google Antigravity', slug: 'antigravity' }) === 'antigravity' &&
      bepaalVerbindingAgentId({ naam: 'Google Antigravity', slug: null }) === 'antigravity' &&
      bepaalVerbindingAgentId({ naam: 'OpenAI ChatGPT', slug: 'gpt' }) === 'gpt' &&
      lees('backend/ai-beleid.ts').includes('slug,') &&
      lees('src/BeheerAiBeleidWeergave.tsx').includes("data-zonder-voeg-toe='read-always'"),
  );

  const basisBeleid: Policy = {
    v: 1,
    seq: 0,
    prevHash: null,
    issuedAt: nu - 10_000,
    ownerKeys: [
      {
        id: 'eigenaar-sleutel-1',
        type: 'ed25519',
        publicKey: 'MCowBQYDK2VwAyEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        label: 'Ключ власника',
        addedAt: nu - 20_000,
      },
    ],
    approvalSignature: 'risky',
    agents: {},
  };
  const basisHash = aiBeleidKern.beleidHash(basisBeleid);

  const opsReadAlways = bouwAgentToevoegenOps('antigravity', 'Antigravity', 'read-always', CAPABILITIES).map((s) => s.op);
  const ontwerpReadAlways = buildDraft(basisBeleid, basisHash, opsReadAlways, nu);
  assertPolicy(ontwerpReadAlways);
  check(
    '2.3: початковий режим read-always за один підпис дозволяє всі можливості читання (always) і залишає записувальні на ask',
    aiBeleidKern.beleidFout(ontwerpReadAlways) === null &&
      CAPABILITIES.filter((c) => c.risk === 'read' && c.id !== 'policy.change').every(
        (c) => evaluate(ontwerpReadAlways, 'antigravity', c.id, nu).effect === 'allow',
      ) &&
      evaluate(ontwerpReadAlways, 'antigravity', 'deploy.release', nu).effect === 'ask' &&
      evaluate(ontwerpReadAlways, 'antigravity', 'policy.change', nu).effect === 'deny',
  );

  const opsAlways = bouwAgentToevoegenOps('antigravity', 'Antigravity', 'always', CAPABILITIES).map((s) => s.op);
  const ontwerpAlways = buildDraft(basisBeleid, basisHash, opsAlways, nu);
  assertPolicy(ontwerpAlways);
  check(
    '2.4: початковий режим always за один підпис дозволяє всі можливості (крім policy.change) та явно фіксує deploy.release для синхронізації прав',
    aiBeleidKern.beleidFout(ontwerpAlways) === null &&
      ontwerpAlways.agents.antigravity?.defaultMode.kind === 'always' &&
      Object.prototype.hasOwnProperty.call(ontwerpAlways.agents.antigravity?.capabilities ?? {}, 'deploy.release') &&
      CAPABILITIES.filter((c) => c.id !== 'policy.change').every(
        (c) => evaluate(ontwerpAlways, 'antigravity', c.id, nu).effect === 'allow',
      ) &&
      evaluate(ontwerpAlways, 'antigravity', 'policy.change', nu).code === 'owner_only',
  );

  const opsAsk = bouwAgentToevoegenOps('codex', 'Codex', 'ask', CAPABILITIES).map((s) => s.op);
  const opsOff = bouwAgentToevoegenOps('grok', 'Grok', 'off', CAPABILITIES).map((s) => s.op);
  const ontwerpAskOff = buildDraft(basisBeleid, basisHash, [...opsAsk, ...opsOff], nu);
  check(
    '2.5: початкові режими ask та off працюють у тій самій моделі політики',
    evaluate(ontwerpAskOff, 'codex', 'browser.read', nu).effect === 'ask' &&
      evaluate(ontwerpAskOff, 'grok', 'browser.read', nu).effect === 'deny',
  );

  // ================================================================ 3. Вада 3: пряме керування automatisch_beperkt через orch-regels
  const tmpBasis = process.env.TEMP || tmpdir();
  const werkMap = mkdtempSync(join(tmpBasis, 'mr-eenheid002-orch-'));
  const oudeOrchWortel = process.env.ORCH_WORTEL;
  const oudeOrchInbox = process.env.ORCH_INBOX;
  const oudeStatusDir = process.env.OPDRACHT_STATUS_DIR;
  const oudeRechtenPad = process.env.MCP_RECHTEN_PAD;
  try {
    const repoMap = join(werkMap, 'repo');
    const inboxMap = join(werkMap, 'inbox');
    const statusMap = join(werkMap, 'status');
    mkdirSync(join(repoMap, 'orchestratie'), { recursive: true });
    mkdirSync(join(repoMap, 'scripts', 'orch'), { recursive: true });
    mkdirSync(inboxMap, { recursive: true });
    mkdirSync(statusMap, { recursive: true });

    // Копіюємо мінімальний набір файлів правил та scripts/orch для повноцінної перевірки `orch controleer` на тимчасовому git-репозиторії
    for (const rel of [
      'AGENTS.md',
      'orchestratie/beleid.json',
      'orchestratie/BESLUITEN.md',
      'orchestratie/regels.lock.json',
      'orchestratie/CONTEXT-COMPACT.md',
      'orchestratie/wachtrij.json',
      'orchestratie/geinstalleerd.json',
      'scripts/orch.mjs',
    ]) {
      mkdirSync(join(repoMap, rel, '..'), { recursive: true });
      cpSync(rel, join(repoMap, rel));
    }
    cpSync('scripts/orch', join(repoMap, 'scripts/orch'), { recursive: true });
    cpSync('scripts/vaardigheden', join(repoMap, 'scripts/vaardigheden'), { recursive: true });
    cpSync('.agents/skills', join(repoMap, '.agents/skills'), { recursive: true });
    cpSync('orchestratie/onderwerpen', join(repoMap, 'orchestratie/onderwerpen'), { recursive: true });
    for (const ad of [
      'CLAUDE.md', 'GEMINI.md', '.github/copilot-instructions.md', '.cursorrules', 'CODEX.md', 'GROK.md',
      'ANTIGRAVITY.md', 'AUTOCLAW.md', 'CHATGPT.md', 'WINDSURF.md', 'CLINE.md', 'DEVIN.md', 'OPENCODE.md', 'MSCOPILOT.md',
    ]) {
      mkdirSync(join(repoMap, ad, '..'), { recursive: true });
      cpSync(ad, join(repoMap, ad));
    }

    const g = (...args: string[]) => execFileSync('git', args, { cwd: repoMap, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    g('init', '-q', '-b', 'integratie');
    g('config', 'core.autocrlf', 'false');
    g('add', '-A');
    g('-c', 'user.name=test', '-c', 'user.email=test@mijn-ruimte.invalid', 'commit', '-q', '-m', 'basis');

    const besluitenTabel = new Map<string, BesluitVoorToepassen>();
    const routes = orchRoutes({
      requireSession: async (_ev, body) => {
        const rol = (body as { _rol?: string })?._rol ?? 'owner';
        return rol === 'owner'
          ? { user: { id: 'eigenaar-1', email: 'owner@tarasevych.com', role: 'owner', status: 'approved' }, service: 'admin' }
          : { user: { id: 'gast-1', email: 'gast@example.com', role: 'user', status: 'approved' }, service: 'admin' };
      },
      isOwnerEmail: (em) => em === 'owner@tarasevych.com',
      besluitZoeken: async (_e, id) => besluitenTabel.get(id) ?? null,
    });
    const roepRoute = async (pad: string, body: Record<string, unknown> = {}, rol: 'owner' | 'user' = 'owner') => {
      const h = routes[`POST ${pad}`]![0]!;
      const resp = (await h({ event: {}, body: { ...body, _rol: rol } } as any, async () => undefined as any)) as { statusCode: number; body: string };
      return { status: resp.statusCode, data: JSON.parse(resp.body) };
    };

    // 3.1: Коли ORCH_WORTEL вказує на порожню теку — чесний ORCH_GEEN_REPO з fallback-читанням поточного релізу
    process.env.ORCH_WORTEL = join(werkMap, 'geen-repo');
    process.env.ORCH_INBOX = inboxMap;
    process.env.OPDRACHT_STATUS_DIR = statusMap;
    process.env.MCP_RECHTEN_PAD = join(werkMap, 'geen-mcp-rechten.json');

    const standZonderRepo = await roepRoute(ORCH_ROUTES.automatischBeperktStand);
    const samZonderRepo = samenvatAutomatischBeperktStand('uk', standZonderRepo.data as OrchAutomatischBeperktStand);
    const htmlZonderRepo = renderToStaticMarkup(
      createElement(AutomatischBeperktBeheer, {
        lang: 'uk',
        standInitieel: standZonderRepo.data as OrchAutomatischBeperktStand,
      }),
    );
    check(
      '3.1: без робочої копії ORCH_WORTEL стан чесно повідомляє ORCH_GEEN_REPO і дає пряме посилання на Координація → Правила координації',
      standZonderRepo.status === 200 &&
        standZonderRepo.data.repoAanwezig === false &&
        standZonderRepo.data.code === 'ORCH_GEEN_REPO' &&
        !samZonderRepo.kanDirectOndertekenen &&
        htmlZonderRepo.includes('https://mcp.tarasevych.com/agenten#orch') &&
        htmlZonderRepo.includes('Координація → Правила координації'),
    );

    // 3.2: Не-власник отримує 403 OWNER_REQUIRED
    const geweigerdGast = await roepRoute(ORCH_ROUTES.automatischBeperktVoorstel, { aan: true }, 'user');
    check('3.2: сторонній користувач не може керувати automatisch_beperkt (403 OWNER_REQUIRED)', geweigerdGast.status === 403);

    // 3.3: Повний цикл увімкнення automatisch_beperkt власником + підпис passkey + застосування + вимкнення
    process.env.ORCH_WORTEL = repoMap;
    const standVoor = await roepRoute(ORCH_ROUTES.automatischBeperktStand);
    check(
      '3.3: початковий стан у робочій копії — automatisch_beperkt вимкнено (toegestaan=false, actiefEnOndertekend=false)',
      standVoor.status === 200 && standVoor.data.repoAanwezig === true && standVoor.data.toegestaan === false && standVoor.data.actiefEnOndertekend === false,
    );

    const htmlUit = renderToStaticMarkup(
      createElement(AutomatischBeperktBeheer, {
        lang: 'uk',
        standInitieel: standVoor.data as OrchAutomatischBeperktStand,
      }),
    );
    check(
      '3.4: у Voorbereiders / AgentToevoegen власник бачить стан і кнопку «Дозволити делеговане встановлення (підписати ключем доступу)»',
      htmlUit.includes('Вимкнено — кожне встановлення вимагає вашого ручного ключа доступу') &&
        htmlUit.includes('data-automatisch-beperkt-knop="aanzetten"'),
    );

    const voorstelAan = await roepRoute(ORCH_ROUTES.automatischBeperktVoorstel, { aan: true });
    check(
      '3.5: маршрут automatisch-beperkt-voorstel піднімає patch-версію правил, фіксує рішення в BESLUITEN.md і позначає kritiekGewijzigd=true',
      voorstelAan.status === 200 &&
        voorstelAan.data.voorstel.kritiekGewijzigd === true &&
        voorstelAan.data.voorstel.regelsVersie === '2.0.2',
    );

    const besluitIdAan = randomUUID();
    const vAan = voorstelAan.data.voorstel;
    besluitenTabel.set(besluitIdAan, {
      id: besluitIdAan,
      passkey: 'aabbccddeeff0011',
      inhoud: { regelsVersie: vAan.regelsVersie, hash: vAan.hash, kritiekHash: vAan.kritiekHash, voorstel: vAan.id },
    });
    writeFileSync(
      join(statusMap, 'orch-regels-bevestigd.json'),
      JSON.stringify({
        bevestigingen: [
          {
            regelsVersie: vAan.regelsVersie,
            hash: vAan.hash,
            kritiekHash: vAan.kritiekHash,
            voorstel: vAan.id,
            passkey: 'aabbccddeeff0011',
            label: 'Ключ власника',
            door: 'owner@tarasevych.com',
            besluit: besluitIdAan,
            tijd: '2027-01-01T13:50:00.000Z',
          },
        ],
      }),
    );

    const toegepastAan = await roepRoute(ORCH_ROUTES.regelsToepassen, { id: vAan.id, besluit: besluitIdAan });
    check(
      '3.6: після криптографічного підтвердження passkey та перевірки root створюється гілка regels/2.0.2-* і проходить orch controleer',
      toegepastAan.status === 200 && /^regels\/2\.0\.2-/.test(toegepastAan.data.tak),
    );

    g('merge', '--ff-only', toegepastAan.data.tak);
    const standNaAan = await roepRoute(ORCH_ROUTES.automatischBeperktStand);
    const htmlAan = renderToStaticMarkup(
      createElement(AutomatischBeperktBeheer, {
        lang: 'uk',
        standInitieel: standNaAan.data as OrchAutomatischBeperktStand,
      }),
    );
    check(
      '3.7: після злиття гілки правил стан показує «Увімкнено підписом власника (ключем доступу власника)» та кнопку «Вимкнути делеговане встановлення»',
      standNaAan.data.toegestaan === true &&
        standNaAan.data.eigenaarOndertekend === true &&
        standNaAan.data.eigenaarSoort === 'passkey' &&
        standNaAan.data.actiefEnOndertekend === true &&
        htmlAan.includes('Увімкнено підписом власника') &&
        htmlAan.includes('Вимкнути делеговане встановлення') &&
        htmlAan.includes('data-automatisch-beperkt-knop="uitzetten"'),
    );

    const voorstelUit = await roepRoute(ORCH_ROUTES.automatischBeperktVoorstel, { aan: false });
    check(
      '3.8: власник так само штатно готує пропозицію вимкнення automatisch_beperkt (версія 2.0.3)',
      voorstelUit.status === 200 && voorstelUit.data.voorstel.regelsVersie === '2.0.3' && voorstelUit.data.voorstel.kritiekGewijzigd === true,
    );
  } finally {
    if (oudeOrchWortel === undefined) delete process.env.ORCH_WORTEL; else process.env.ORCH_WORTEL = oudeOrchWortel;
    if (oudeOrchInbox === undefined) delete process.env.ORCH_INBOX; else process.env.ORCH_INBOX = oudeOrchInbox;
    if (oudeStatusDir === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = oudeStatusDir;
    if (oudeRechtenPad === undefined) delete process.env.MCP_RECHTEN_PAD; else process.env.MCP_RECHTEN_PAD = oudeRechtenPad;
    rmSync(werkMap, { recursive: true, force: true });
  }

  // ================================================================ 4. Вада 4: рецепт підключення Antigravity («2. Підключення»)
  const agRecept = recept('antigravity');
  const agTekst = JSON.stringify(agRecept);
  check(
    '4.1: перша кнопка копіює mcp_config.json із serverUrl https://mcp.tarasevych.com/antigravity',
    agRecept.knoppen[0]?.soort === 'config' &&
      agRecept.knoppen[0]?.kopieer === antigravityConfig('antigravity') &&
      JSON.parse(agRecept.knoppen[0]!.kopieer!).mcpServers['mijn-ruimte'].serverUrl === 'https://mcp.tarasevych.com/antigravity',
  );
  check(
    '4.2: друга кнопка копіює команду мосту Verbind --url https://mcp.tarasevych.com/antigravity, третя веде на канонічне сховище Tarasevych/hub',
    agRecept.knoppen[1]?.soort === 'opdracht' &&
      agRecept.knoppen[1]?.kopieer === antigravityVerbindOpdracht('antigravity') &&
      agRecept.knoppen[1]?.kopieer === 'node .agents/skills/mijn-ruimte/scripts/mijn-ruimte Verbind --url https://mcp.tarasevych.com/antigravity' &&
      agRecept.knoppen[2]?.soort === 'web' &&
      agRecept.knoppen[2]?.href === 'https://github.com/Tarasevych/hub' &&
      ANTIGRAVITY_REPO_URL === 'https://github.com/Tarasevych/hub' &&
      heeftEenKlik('antigravity'),
  );
  check(
    '4.3: кроки пояснюють koppel-antigravity-eenmalig.ps1, одноразовий вхід OAuth 2.1 без маркерів у файлах, головну навичку /mr та mijn_ruimte_start_context, а ZCODE_MARKT не зламано',
    agTekst.includes('koppel-antigravity-eenmalig.ps1') &&
      agTekst.includes('OAuth 2.1') &&
      agTekst.includes('/mr') &&
      agTekst.includes('mijn_ruimte_start_context') &&
      !agTekst.includes('mijn-ruimte-antigravity') &&
      ZCODE_MARKT === 'Tarasevych/mijn-ruimte-antigravity',
  );

  // ================================================================ 5 і 6. Вади 5 і 6: «6. Дозволи» (ConnectorsTab + RechtenKiezer)
  const trUk = (uk: string, _nl: string) => uk;
  const trNl = (_uk: string, nl: string) => nl;
  const alleActieveSleutels = V2_OPTIES.filter((o) => o.status === 'actief').map((o) => o.key);
  const delegatieRedenUk = WEIGER_UITLEG.AI_NIET_TOEGESTAAN.uk;

  const htmlOngewijzigd = renderToStaticMarkup(
    createElement(RechtenKiezer, {
      tr: trUk,
      agent: 'antigravity',
      kanten: ['gebruiker', 'beheer'],
      waarde: alleActieveSleutels,
      vorige: alleActieveSleutels,
      onChange: () => undefined,
      techNu: false,
      techNietActiefReden: delegatieRedenUk,
      techActiverenActie: {
        label: 'Увімкнути технічне делегування на цей сеанс',
        bezig: false,
        onClick: () => undefined,
      },
    }),
  );

  check(
    '5.1: відсутня суперечність між верхньою діагностикою та RechtenKiezer — і шапка «Технічний доступ», і чіпи «зараз недоступно» показують точну причину делегування сеансу замість «Технічний профіль вимкнений»',
    htmlOngewijzigd.includes(delegatieRedenUk) &&
      !htmlOngewijzigd.includes('Технічний профіль зараз вимкнений') &&
      !htmlOngewijzigd.includes('Технічний профіль вимкнений:') &&
      htmlOngewijzigd.includes('data-v2-kant-activeer-tech="antigravity"') &&
      htmlOngewijzigd.includes('Увімкнути технічне делегування на цей сеанс'),
  );

  check(
    '5.2: коли змін відносно активного підключення немає (toegevoegd=0, vervalt=0), замість простирадла з 281 рядка показується компактний рядок стану',
    htmlOngewijzigd.includes('data-v2-verschil="ongewijzigd"') &&
      htmlOngewijzigd.includes(`Усі вибрані дозволи (${alleActieveSleutels.length}) вже активні на поточному підключенні.`) &&
      !htmlOngewijzigd.includes('data-v2-verschil="behouden"'),
  );

  const dubbelPaar = ['mijn_ruimte_start_context:gebruiker', 'mijn_ruimte_start_context:beheer', 'machine_list:gebruiker', 'machine_list:beheer'];
  const gegroepeerd = groepeerVerschilSleutels(dubbelPaar);
  check(
    '6.1: groepeerVerschilSleutels об’єднує пари :gebruiker + :beheer однієї дії в один запис з обома просторами (0 сліпих дублікатів)',
    gegroepeerd.length === 2 &&
      gegroepeerd.every((g) => g.keys.length === 2 && g.kanten.includes('gebruiker') && g.kanten.includes('beheer')),
  );

  const htmlMetVerschil = renderToStaticMarkup(
    createElement(RechtenKiezer, {
      tr: trUk,
      agent: 'antigravity',
      kanten: ['gebruiker', 'beheer'],
      waarde: ['v2_whoami:gebruiker', 'machine_list:gebruiker', 'machine_list:beheer'],
      vorige: ['mijn_ruimte_start_context:gebruiker', 'mijn_ruimte_start_context:beheer', 'v2_whoami:gebruiker'],
      onChange: () => undefined,
      techNu: true,
    }),
  );
  check(
    '6.2: коли зміни є, «Буде додано» і «Не буде додано» розгорнуті з мітками просторів («Обидва простори» / «Приватний»), а «Вже було» згорнуте в <details>',
    htmlMetVerschil.includes('data-v2-verschil="toegevoegd"') &&
      htmlMetVerschil.includes('data-v2-verschil="vervalt"') &&
      htmlMetVerschil.includes('<details class="v2-verschil-details">') &&
      !htmlMetVerschil.includes('<details class="v2-verschil-details" open') &&
      htmlMetVerschil.includes('Обидва простори') &&
      htmlMetVerschil.includes('Приватний'),
  );

  const htmlMetVerschilNl = renderToStaticMarkup(
    createElement(RechtenKiezer, {
      tr: trNl,
      agent: 'antigravity',
      kanten: ['gebruiker', 'beheer'],
      waarde: ['machine_list:beheer'],
      vorige: ['v2_whoami:gebruiker', 'machine_list:beheer'],
      onChange: () => undefined,
      techNu: true,
    }),
  );
  check(
    '6.3: нідерландська версія різниці дозволів відображає мітки просторів Privé / Technisch і згорнутий блок Had u al',
    htmlMetVerschilNl.includes('Technisch') && htmlMetVerschilNl.includes('Privé') && htmlMetVerschilNl.includes('Lijst tonen'),
  );

  const vbGekozen = kiesVoorbeeldOptie(['mail_list_accounts:gebruiker', 'v2_whoami:gebruiker']);
  const vbLeeg = kiesVoorbeeldOptie([]);
  check(
    '6.4: kiesVoorbeeldOptie обирає перший фактично ввімкнений інструмент або mijn_ruimte_start_context:gebruiker, а ConnectorsTab має блок з кнопкою копіювання та кнопку activeer-tech',
    vbGekozen?.key === 'mail_list_accounts:gebruiker' &&
      toolNaam(vbGekozen!, 'antigravity').includes('_antigravity_') &&
      vbLeeg?.key === 'mijn_ruimte_start_context:gebruiker' &&
      lees('src/connector-v2/ConnectorsTab.tsx').includes("className='v2-voorbeeld-blok'") &&
      lees('src/connector-v2/ConnectorsTab.tsx').includes('data-v2-activeer-tech={a.slug}'),
  );

  // ================================================================ 7. Абсолютний мовний закон (movnyi-zakon) та LF (\n)
  const taalParen: Array<[string, string, string]> = [
    ...agRecept.knoppen.map((k, i): [string, string, string] => [`ag.knop.${i}.label`, k.label[0], k.label[1]]),
    ...agRecept.knoppen.filter((k) => k.uitleg).map((k, i): [string, string, string] => [`ag.knop.${i}.uitleg`, k.uitleg![0], k.uitleg![1]]),
    ...agRecept.stappen.map((s, i): [string, string, string] => [`ag.stap.${i}`, s[0], s[1]]),
    ['ag.grens', agRecept.grens![0], agRecept.grens![1]],
    ['orch.AUTOMATISCH_BEPERKT_AL_ZO', ORCH_CODES.AUTOMATISCH_BEPERKT_AL_ZO[0], ORCH_CODES.AUTOMATISCH_BEPERKT_AL_ZO[1]],
    ...PRESET_AGENTEN.map((p): [string, string, string] => [`preset.${p.id}`, p.uk, p.nl]),
  ];
  const verzameldeTaalFouten = taalParen.flatMap(([waar, uk, nl]) => taalFouten(waar, uk, nl));
  check(
    '7.1: taalFouten() повертає 0 помилок на всіх нових і оновлених двомовних підписах',
    verzameldeTaalFouten.length === 0,
    verzameldeTaalFouten.join('; '),
  );

  const gewijzigdeBestanden = [
    'shared/meldingen-puls/kern.ts',
    'src/CanoniekMeldingencentrum.tsx',
    'backend/uitrol-uitvoeringen.ts',
    'backend/ai-beleid.ts',
    'src/BeheerAiBeleidWeergave.tsx',
    'shared/orch-model.ts',
    'backend/orch-opslag.ts',
    'backend/orch-routes.ts',
    'src/orch/orch-client.ts',
    'backend/uitrol-goedkeuring.ts',
    'src/uitrol/typen.ts',
    'src/uitrol/AutomatischBeperktBeheer.tsx',
    'src/uitrol/Voorbereiders.tsx',
    'src/uitrol/AgentToevoegen.tsx',
    'src/BeheerUitrolWeergave.tsx',
    'src/agenten/verbind-recepten.ts',
    'src/connector-v2/RechtenKiezer.tsx',
    'src/connector-v2/ConnectorsTab.tsx',
    'src/connector-v2/connector-v2.css',
  ];
  const crlfBestanden = gewijzigdeBestanden.filter((p) => lees(p).includes('\r'));
  const nieuweBestandenVoorTaalwet = [
    'src/uitrol/AutomatischBeperktBeheer.tsx',
    ...taalParen.flatMap(([, uk, nl]) => [uk, nl]),
  ];
  const taalwetSchendingen = nieuweBestandenVoorTaalwet.filter((t) =>
    t === 'src/uitrol/AutomatischBeperktBeheer.tsx' ? taalwetOvertreding(lees(t)) : taalwetOvertreding(t),
  );
  check(
    '7.2: жодного символу CRLF (\\r) і жодного порушення taalwetOvertreding() у нових компонентах та підписах',
    crlfBestanden.length === 0 && taalwetSchendingen.length === 0,
    [...crlfBestanden, ...taalwetSchendingen].join('; '),
  );

  return einde();
}
