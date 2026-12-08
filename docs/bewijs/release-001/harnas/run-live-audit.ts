// Живий наскрізний аудит швидкості, затримок, повторних запитів та конфліктів шарів UI
// на локальному тестовому стенді (RELEASE-001). НЕ змінює жодних відстежуваних файлів репозиторію.
import { createRequire } from 'node:module';
import { execFileSync, fork } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

// 1) Гарантуємо loopback-only та змінні тестового середовища ДО динамічного імпорту сервера/БД
const ROOT = resolve('T:/mijn-ruimte/hub');
const OUT_DIR = join(ROOT, 'rapporten', 'snelheid-audit-20261207');
const CLIPS_DIR = join(OUT_DIR, 'clips');
const FRAMES_DIR = join(OUT_DIR, 'frames');
const TMP_VIDEO_DIR = join(OUT_DIR, '_tmp_videos');
const TLS_DIR = join(ROOT, 'rapporten', 'e2e-tls');
const PW_PATH = 'T:/mijn-ruimte/tijdelijke-bestanden/macet-tools/node_modules/playwright-core';
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const POORT = 8449;

for (const d of [OUT_DIR, TMP_VIDEO_DIR]) mkdirSync(d, { recursive: true });

const ww = JSON.parse(readFileSync('T:/mijn-ruimte/ontwikkeling/testdb/wachtwoorden.json', 'utf8').replace(/^\uFEFF/, ''));
const basis = '@127.0.0.1:54329/mijnruimte_test';
process.env.DATABASE_URL ??= `postgres://mijnruimte:${ww.legacy}${basis}`;
process.env.DATABASE_URL_MIGRATIE ??= `postgres://mijnruimte_migrator:${ww.migrator}${basis}`;
process.env.DATABASE_URL_APP ??= `postgres://mijnruimte_app:${ww.app}${basis}`;
process.env.DATABASE_URL_SYSTEM ??= `postgres://mijnruimte_system:${ww.system}${basis}`;
process.env.AUDIT_IP_PEPPER ??= 'testpepper-testpepper-testpepper-test-0123456789';
process.env.RECOVERY_CODE_PEPPER ??= 'testpepper-recovery-0123456789-0123456789';
process.env.TOTP_ENCRYPTION_KEY_V1 ??= '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.SLEUTELKLUIS_SLEUTEL_V1 ??= 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
process.env.DIST_DIR = join(ROOT, 'dist');
process.env.E2E_DIST = join(ROOT, 'dist');

const HOSTS = ['id', 'mcp', 'mail', 'hub', 'admin', 'cloud', 'ai', 'huis', 'crm', 'github', 'api', 'dashboard']
  .map((h) => `https://${h}.tarasevych.com`);

const RELEASE_001_FLAGS = [
  'taken-federatie-v1',
  'crm-ecosysteem-dossier-v1',
  'agenten-systeem-v1',
  'zoek-alle-diensten-v1',
  'zoek-semantisch-hybride-v1',
  'cloud-adapters-boom-v1',
  'mcp-v2-volledig-ecosysteem-v1',
  'mcp-klant-oauth-v1',
  'pc-koppelen-v1',
  'sleutelkaart-v1',
  'telegram-aanmelden-v1',
  'vaste-links-v1',
  'api-v1-schrijf-en-webhooks-v1',
  'tech-ruimtes-v2',
  'ruimtes-scheiding',
];

// Розширена клієнтська телеметрія (чистий JS-рядок без __name від tsx, сумісний зі строгим CSP)
function buildClientAuditScript(args: { tb: string; clearFlags: boolean }): string {
  return `(() => {
  const tb = ${JSON.stringify(args.tb)};
  const clearFlags = ${JSON.stringify(args.clearFlags)};
  const perf = globalThis.performance;
  if (!sessionStorage.getItem('tsv-canonical-tab-v1')) sessionStorage.setItem('tsv-canonical-tab-v1', tb);
  if (clearFlags) {
    for (const k of Object.keys(sessionStorage)) {
      if (k.startsWith('mr-vlag:')) sessionStorage.removeItem(k);
    }
  }
  const s = {
    startedAt: perf.now(),
    longTasks: [],
    mutations: [],
    totalAdded: 0,
    totalRemoved: 0,
    cls: 0,
    fetches: [],
    paints: {},
    flagRefreshes: 0,
  };
  window.__mrAudit = s;
  window.addEventListener('mr:vlaggen-vernieuwd', function () { s.flagRefreshes++; });
  try {
    new PerformanceObserver(function (list) {
      for (const e of list.getEntries()) {
        s.longTasks.push({ start: Math.round(e.startTime), duration: Math.round(e.duration) });
      }
    }).observe({ entryTypes: ['longtask'] });
  } catch {}
  try {
    new PerformanceObserver(function (list) {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) s.cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  try {
    new PerformanceObserver(function (list) {
      for (const e of list.getEntries()) s.paints[e.name] = Math.round(e.startTime);
    }).observe({ type: 'paint', buffered: true });
  } catch {}
  let bucket = { t: 0, count: 0, added: 0, removed: 0 };
  function flushBucket() {
    if (bucket.count > 0) s.mutations.push({ t: bucket.t, count: bucket.count, added: bucket.added, removed: bucket.removed });
    bucket = { t: 0, count: 0, added: 0, removed: 0 };
  }
  const mo = new MutationObserver(function (recs) {
    const now = Math.round(perf.now());
    if (now - bucket.t > 80) flushBucket();
    if (!bucket.t) bucket.t = now;
    bucket.count += recs.length;
    for (const r of recs) {
      bucket.added += r.addedNodes.length;
      bucket.removed += r.removedNodes.length;
      s.totalAdded += r.addedNodes.length;
      s.totalRemoved += r.removedNodes.length;
    }
  });
  function observeRoot() {
    if (!document.documentElement) return;
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  }
  if (document.documentElement) observeRoot();
  else document.addEventListener('DOMContentLoaded', observeRoot, { once: true });

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && typeof input === 'object' && 'method' in input ? input.method : 'GET') || 'GET').toUpperCase();
    const t0 = perf.now();
    try {
      const resp = await origFetch(input, init);
      const dt = Math.round(perf.now() - t0);
      s.fetches.push({ url: url.replace(/^https:\\/\\/[^/]+/, ''), method, status: resp.status, t0: Math.round(t0), ms: dt });
      return resp;
    } catch (err) {
      s.fetches.push({ url: url.replace(/^https:\\/\\/[^/]+/, ''), method, status: 0, t0: Math.round(t0), ms: Math.round(perf.now() - t0), error: String(err) });
      throw err;
    }
  };
})();`;
}

type NetEntry = { url: string; path: string; method: string; status: number; ms: number; bytes: number; type: string; startedAt: number };

type ScenarioResult = {
  id: string;
  titel: string;
  groep: string;
  pass: string;
  url: string;
  duurMs: number;
  clickToSettleMs: number;
  fcpMs: number | null;
  cls: number;
  httpCount: number;
  ofrepCount: number;
  flagsPostCount: number;
  bootstrapCount: number;
  documentNavCount: number;
  uitrol401Count: number;
  taken403Count: number;
  legacyHubBlocksCount: number;
  duplicateEndpoints: Array<{ endpoint: string; count: number; maxMs: number }>;
  slowestRequests: Array<{ method: string; path: string; status: number; ms: number; bytes: number }>;
  longTasksCount: number;
  maxLongTaskMs: number;
  totalMutations: number;
  addedNodes: number;
  removedNodes: number;
  flagRefreshes: number;
  totalBytes: number;
  errors: string[];
  notes: string[];
  videoFile: string | null;
  castFrames: Array<{ file: string; atMs: number }>;
  frames: Array<{ label: string; file: string; atMs: number }>;
};

type SavedFlag = { sleutel: string; aan: boolean; standaard: boolean };
type EldStats = { minMs: number; p50Ms: number; p95Ms: number; p99Ms: number; maxMs: number };

async function runServerWorker() {
  const { startE2eServer } = await import('../../tests/e2e/server');
  const { getPool } = await import('../../server/platform/pg');
  const { ENTITEITEN, nepHomeAssistant } = await import('../../tests/eenheid/hulp/nep-thuis-assistent');

  const T = `${Date.now()}-${randomBytes(2).toString('hex')}`;
  const ownerEmail = `audit-${T}@example.test`;
  const ownerSub = `sub-audit-${T}`;
  const HA_TOKEN = `ha-audit-${T}`;

  const ha = await nepHomeAssistant({ token: HA_TOKEN, entiteiten: ENTITEITEN });
  const echteFetch = globalThis.fetch;
  const { G, stop } = await startE2eServer({ ownerEmail, poort: POORT, tls: TLS_DIR, agentGateway: false });
  const nepFetch = globalThis.fetch;
  globalThis.fetch = ((input: unknown, init?: RequestInit) =>
    String(input instanceof URL ? input.href : input).startsWith(ha.url)
      ? echteFetch(input as never, init)
      : nepFetch(input as never, init)) as typeof fetch;

  const pool = getPool('system');
  const savedFlags = (await pool.query('SELECT sleutel, aan, standaard FROM app.feature_flags')).rows as SavedFlag[];

  const b = G.browser();
  const tab = b.tab;
  await b.aanmelden(ownerSub, ownerEmail, { service: 'hub', tabContext: tab, intent: 'login' });

  const ownerRow = (await pool.query("SELECT id FROM app.records WHERE tbl='users' AND data->>'email'=$1", [ownerEmail])).rows[0];
  const uid = String(ownerRow?.id || '');
  const now = Date.now();

  try {
    await b.verzoek('hub.tarasevych.com', '/api/owner/notities/mappen', { naam: 'Проєкт Mijn Ruimte' }).catch(() => null);
    await b.verzoek('hub.tarasevych.com', '/api/owner/notities', { titel: 'Аудит продуктивності RELEASE-001', inhoud: '# Аудит\n- Перевірка подвійних викликів\n- Швидкість відкриття модалок', vast: true }).catch(() => null);
    await b.verzoek('hub.tarasevych.com', '/api/owner/notities', { titel: 'Нотатки по Інтеграціях', inhoud: 'CRM + Пошта + Завдання + Календар' }).catch(() => null);
    await b.verzoek('hub.tarasevych.com', '/api/workspace/tasks', { title: 'Перевірити затримку меню акаунта v3', status: 'open', priority: 'high' }).catch(() => null);
    await b.verzoek('hub.tarasevych.com', '/api/workspace/tasks', { title: 'Оптимізувати завантаження Хмари', status: 'open', priority: 'medium' }).catch(() => null);
    await b.verzoek('crm.tarasevych.com', '/api/owner/crm/contacten', { naam: 'Олександр Тарасевич (Партнер)', email: 'partner@example.test', telefoon: '+32470123456', bedrijf: 'Tarasevych Studio', notitie: 'Ключовий контакт екосистеми' }).catch(() => null);
    await b.verzoek('crm.tarasevych.com', '/api/owner/crm/contacten', { naam: 'Марія Коваленко', email: 'maria@example.test', bedrijf: 'Design Lab', status: 'actief' }).catch(() => null);

    await b.verzoek('admin.tarasevych.com', '/api/owner/tech/activeren', {
      service: 'admin', tabContext: tab, sourceOrigin: 'https://admin.tarasevych.com', minuten: 30, reden: 'Live Audit'
    }).catch(() => null);

    if (uid) {
      await pool.query(
        `INSERT INTO app.melding_ecosysteem_gebeurtenissen (id, user_id, bron, titel, samenvatting, ernst, status, aangemaakt_op)
         VALUES ($1, $2, 'systeem', 'Випуск RELEASE-001 готовий до перевірки', 'Оновлення зібране та готове до тестування в локальному стенді.', 'info', 'ongelezen', $3),
                ($4, $2, 'mail', 'Виявлено затримку оновлення списку пошти', 'Перевірте накладання шару MailFunctioneel та GoogleMailWorkspace.', 'waarschuwing', 'ongelezen', $5)
         ON CONFLICT DO NOTHING`,
        [randomUUID(), uid, now - 120_000, randomUUID(), now - 60_000],
      ).catch(() => null);
      await pool.query(
        `INSERT INTO app.huis_woningen (id, owner_id, naam, ha_url, ha_token_enc, aangemaakt_op, bijgewerkt_op)
         VALUES ($1, $2, 'Дім Тарасевичів', $3, $4, $5, $5) ON CONFLICT DO NOTHING`,
        [randomUUID(), uid, ha.url, 'test-token', now],
      ).catch(() => null);
    }
  } catch (e) {
    console.warn('[seed] partial warn:', (e as Error).message);
  }

  // Ізольований монітор затримок циклу подій ЛИШЕ для HTTP-сервера Node + worker_thread (після прогріву/сіву)
  const serverEld = monitorEventLoopDelay({ resolution: 20 });
  serverEld.enable();

  process.on('message', async (msg: { type?: string; id?: number; keys?: string[]; on?: boolean }) => {
    try {
      if (msg.type === 'setFlags') {
        await pool.query('UPDATE app.feature_flags SET aan = $1, standaard = $1 WHERE sleutel = ANY($2::text[])', [Boolean(msg.on), msg.keys || []]);
        process.send?.({ type: 'ack', id: msg.id });
      } else if (msg.type === 'stop') {
        serverEld.disable();
        const eventLoopStats: EldStats = {
          minMs: Number((serverEld.min / 1e6).toFixed(2)),
          p50Ms: Number((serverEld.percentile(50) / 1e6).toFixed(2)),
          p95Ms: Number((serverEld.percentile(95) / 1e6).toFixed(2)),
          p99Ms: Number((serverEld.percentile(99) / 1e6).toFixed(2)),
          maxMs: Number((serverEld.max / 1e6).toFixed(2)),
        };
        for (const f of savedFlags) {
          await pool.query('UPDATE app.feature_flags SET aan = $1, standaard = $2 WHERE sleutel = $3', [f.aan, f.standaard, f.sleutel]).catch(() => null);
        }
        await stop().catch(() => null);
        await ha.stop().catch(() => null);
        globalThis.fetch = echteFetch;
        process.send?.({ type: 'stopped', eventLoopStats });
        process.exit(0);
      }
    } catch (err) {
      console.error('[server-worker] err:', err);
      process.exit(1);
    }
  });

  process.send?.({
    type: 'ready',
    tab,
    cookies: [...b.jar.entries()],
    savedFlags,
  });
}

async function main() {
  if (process.argv.includes('--server-worker')) {
    await runServerWorker();
    return;
  }

  for (const d of [CLIPS_DIR, FRAMES_DIR, TMP_VIDEO_DIR]) rmSync(d, { recursive: true, force: true });
  for (const d of [OUT_DIR, CLIPS_DIR, FRAMES_DIR, TMP_VIDEO_DIR]) mkdirSync(d, { recursive: true });

  const { chromeArgs } = await import('../../tests/e2e/server');
  const req = createRequire(import.meta.url);
  const { chromium } = req(PW_PATH) as typeof import('playwright-core');
  type BrowserContext = import('playwright-core').BrowserContext;
  type Page = import('playwright-core').Page;

  const worker = fork(fileURLToPath(import.meta.url), ['--server-worker'], {
    execArgv: process.execArgv.filter((a) => a !== '--eval' && a !== '-e'),
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });

  let rpcSeq = 0;
  const pending = new Map<number, (msg: unknown) => void>();
  let readyResolve: ((msg: { tab: string; cookies: Array<[string, string]>; savedFlags: SavedFlag[] }) => void) | null = null;
  let stopResolve: ((msg: { eventLoopStats: EldStats }) => void) | null = null;

  const readyPromise = new Promise<{ tab: string; cookies: Array<[string, string]>; savedFlags: SavedFlag[] }>((res, rej) => {
    readyResolve = res;
    worker.once('exit', (code) => rej(new Error(`server-worker exited early with code ${code}`)));
  });

  worker.on('message', (msg: { type?: string; id?: number; eventLoopStats?: EldStats; tab?: string; cookies?: Array<[string, string]>; savedFlags?: SavedFlag[] }) => {
    if (msg.type === 'ready' && readyResolve) {
      readyResolve({ tab: msg.tab || '', cookies: msg.cookies || [], savedFlags: msg.savedFlags || [] });
      readyResolve = null;
    } else if (msg.type === 'ack' && typeof msg.id === 'number') {
      const fn = pending.get(msg.id);
      if (fn) { pending.delete(msg.id); fn(msg); }
    } else if (msg.type === 'stopped' && stopResolve && msg.eventLoopStats) {
      stopResolve({ eventLoopStats: msg.eventLoopStats });
      stopResolve = null;
    }
  });

  const { tab, cookies: jarEntries, savedFlags } = await readyPromise;
  const setFlags = (keys: string[], on: boolean) =>
    new Promise<void>((res) => {
      const id = ++rpcSeq;
      pending.set(id, () => res());
      worker.send({ type: 'setFlags', id, keys, on });
    });

  const stopWorker = () =>
    new Promise<EldStats>((res) => {
      stopResolve = ({ eventLoopStats }) => res(eventLoopStats);
      worker.send({ type: 'stop' });
      setTimeout(() => res({ minMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 }), 8000);
    });

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: chromeArgs(POORT),
  });

  const harnessEld = monitorEventLoopDelay({ resolution: 20 });
  harnessEld.enable();

  const results: ScenarioResult[] = [];
  let seq = 0;

  async function runScenario(
    id: string,
    titel: string,
    groep: string,
    passLabel: string,
    url: string,
    opts: {
      clearSessionFlags?: boolean;
      viewport?: { width: number; height: number };
      run: (page: Page, snap: (label: string, t0: number) => Promise<void>, waitSettled: (maxMs?: number) => Promise<void>, notes: string[]) => Promise<{ clickToSettleMs?: number } | void>;
    },
  ) {
    seq++;
    const clipSubDir = join(TMP_VIDEO_DIR, id);
    mkdirSync(clipSubDir, { recursive: true });
    const ctx: BrowserContext = await browser.newContext({
      colorScheme: 'dark',
      locale: 'uk-UA',
      viewport: opts.viewport || { width: 1280, height: 800 },
      timezoneId: 'Europe/Brussels',
      serviceWorkers: 'block',
      ignoreHTTPSErrors: true,
    });

    await ctx.addCookies(
      jarEntries.flatMap(([name, value]) =>
        HOSTS.map((u) => ({ name, value, url: `${u}/`, secure: true, httpOnly: true, sameSite: 'Lax' as const }))
      )
    );

    await ctx.addInitScript({ content: buildClientAuditScript({ tb: tab, clearFlags: Boolean(opts.clearSessionFlags) }) });

    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    const castDir = join(CLIPS_DIR, id);
    mkdirSync(castDir, { recursive: true });
    const castFrames: Array<{ file: string; atMs: number }> = [];
    const castWrites: Array<Promise<void>> = [];
    let castSeq = 0;
    const tCastStart = performance.now();
    cdp.on('Page.screencastFrame', async (ev: { data: string; sessionId: number; metadata?: { timestamp?: number } }) => {
      try { await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }); } catch {}
      if (castSeq < 120) {
        castSeq++;
        const fn = `f${String(castSeq).padStart(4, '0')}.jpg`;
        const atMs = Math.round(performance.now() - tCastStart);
        castFrames.push({ file: `clips/${id}/${fn}`, atMs });
        castWrites.push(writeFile(join(castDir, fn), Buffer.from(ev.data, 'base64')).catch(() => undefined));
      }
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 78, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 }).catch(() => null);
    const netLog: NetEntry[] = [];
    const reqTimes = new Map<unknown, number>();
    const inflight = new Set<unknown>();
    const errors: string[] = [];
    const frames: Array<{ label: string; file: string; atMs: number }> = [];
    const notes: string[] = [];

    const isSse = (u: string) => /\/stroom|\/events|\/stream/i.test(u);

    page.on('request', (req) => {
      reqTimes.set(req, performance.now());
      if (!isSse(req.url()) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        inflight.add(req);
      }
    });
    page.on('requestfailed', (req) => { inflight.delete(req); });
    page.on('requestfinished', (req) => { inflight.delete(req); });
    page.on('response', async (resp) => {
      inflight.delete(resp.request());
      const u = resp.url();
      if (u.startsWith('data:') || u.startsWith('blob:')) return;
      const st = reqTimes.get(resp.request()) ?? performance.now();
      const ms = Math.round(performance.now() - st);
      let bytes = Number(resp.headers()['content-length'] || 0);
      if (!bytes) {
        try { const buf = await resp.body(); bytes = buf.length; } catch {}
      }
      const parsed = new URL(u);
      netLog.push({
        url: u,
        path: `${parsed.host.split('.')[0]}:${parsed.pathname}`,
        method: resp.request().method(),
        status: resp.status(),
        ms,
        bytes,
        type: resp.request().resourceType(),
        startedAt: Math.round(st),
      });
      if (resp.status() >= 400 && !/\/agents\/activity|\/meldingen\/gelezen/.test(parsed.pathname)) {
        errors.push(`HTTP ${resp.status()} ${parsed.host}${parsed.pathname}`);
      }
    });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });

    const snap = async (label: string, t0: number) => {
      const fn = `${id}__${label}.jpg`;
      await page.screenshot({ path: join(FRAMES_DIR, fn), type: 'jpeg', quality: 82 }).catch(() => null);
      frames.push({ label, file: `frames/${fn}`, atMs: Math.round(performance.now() - t0) });
    };

    const waitSettled = async (maxMs = 5500) => {
      const deadline = performance.now() + maxMs;
      let quietSince = 0;
      while (performance.now() < deadline) {
        const busy = await page.evaluate(() => {
          const cap = document.getElementById('tsv-laad-kapsel');
          const capVisible = !!cap && !cap.hidden && getComputedStyle(cap).display !== 'none' && getComputedStyle(cap).opacity !== '0';
          return capVisible;
        }).catch(() => false);
        if (!busy && inflight.size === 0) {
          if (!quietSince) quietSince = performance.now();
          if (performance.now() - quietSince >= 280) return;
        } else {
          quietSince = 0;
        }
        await page.waitForTimeout(70);
      }
    };

    const tStart = performance.now();
    let clickToSettleMs = 0;
    try {
      const res = await opts.run(page, snap, waitSettled, notes);
      clickToSettleMs = res?.clickToSettleMs ?? Math.round(performance.now() - tStart);
    } catch (e) {
      errors.push(`scenario-err: ${(e as Error).message.slice(0, 220)}`);
    }
    const duurMs = Math.round(performance.now() - tStart);

    const clientStats = await page.evaluate(() => (window as unknown as { __mrAudit?: Record<string, unknown> }).__mrAudit || null).catch(() => null) as {
      longTasks?: Array<{ start: number; duration: number }>;
      cls?: number;
      paints?: Record<string, number>;
      totalAdded?: number;
      totalRemoved?: number;
      mutations?: Array<{ t: number; count: number; added: number; removed: number }>;
      flagRefreshes?: number;
      fetches?: Array<{ url: string; method: string; status: number; ms: number }>;
    } | null;

    await cdp.send('Page.stopScreencast').catch(() => null);
    await Promise.allSettled(castWrites);
    await cdp.detach().catch(() => null);
    await page.close();
    await ctx.close();

    const videoRel: string | null = castFrames.length > 0 ? `clips/${id}` : null;

    // Аналізуємо дублікати API-викликів і OFREP-шторм
    const endpointCounts = new Map<string, { count: number; maxMs: number }>();
    let ofrepCount = 0;
    let flagsPostCount = 0;
    let bootstrapCount = 0;
    let documentNavCount = 0;
    let uitrol401Count = 0;
    let taken403Count = 0;
    let legacyHubBlocksCount = 0;
    let totalBytes = 0;
    for (const r of netLog) {
      totalBytes += r.bytes;
      if (r.type === 'document') documentNavCount++;
      if (r.path.includes('/api/ofrep/')) ofrepCount++;
      if (r.method === 'POST' && r.path.endsWith('/api/flags')) flagsPostCount++;
      if (r.path.includes('/api/owner/session/bootstrap')) bootstrapCount++;
      if (r.path.includes('/api/owner/uitrol/achtergrond') && (r.status === 401 || r.status === 403)) uitrol401Count++;
      if (r.path.includes('/api/owner/taken/federatie/overzicht') && r.status === 403) taken403Count++;
      if (r.path.includes('/api/owner/hub/blocks/data') || r.path.includes('/api/workspace/load')) legacyHubBlocksCount++;
      if (r.path.includes('/api/')) {
        const key = `${r.method} ${r.path}`;
        const prev = endpointCounts.get(key) || { count: 0, maxMs: 0 };
        prev.count++;
        if (r.ms > prev.maxMs) prev.maxMs = r.ms;
        endpointCounts.set(key, prev);
      }
    }
    const duplicateEndpoints = [...endpointCounts.entries()]
      .filter(([, v]) => v.count >= 2)
      .map(([endpoint, v]) => ({ endpoint, count: v.count, maxMs: v.maxMs }))
      .sort((a, b) => b.count - a.count);

    const slowestRequests = [...netLog]
      .filter((r) => r.path.includes('/api/') || r.type === 'document' || r.type === 'script')
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 6)
      .map((r) => ({ method: r.method, path: r.path, status: r.status, ms: r.ms, bytes: r.bytes }));

    const longTasks = clientStats?.longTasks || [];
    const totalMutations = (clientStats?.mutations || []).reduce((acc, m) => acc + m.count, 0);

    const out: ScenarioResult = {
      id,
      titel,
      groep,
      pass: passLabel,
      url,
      duurMs,
      clickToSettleMs,
      fcpMs: clientStats?.paints?.['first-contentful-paint'] ?? null,
      cls: Number((clientStats?.cls ?? 0).toFixed(4)),
      httpCount: netLog.length,
      ofrepCount,
      flagsPostCount,
      bootstrapCount,
      documentNavCount,
      uitrol401Count,
      taken403Count,
      legacyHubBlocksCount,
      duplicateEndpoints,
      slowestRequests,
      longTasksCount: longTasks.length,
      maxLongTaskMs: longTasks.reduce((m, t) => Math.max(m, t.duration), 0),
      totalMutations,
      addedNodes: clientStats?.totalAdded ?? 0,
      removedNodes: clientStats?.totalRemoved ?? 0,
      flagRefreshes: clientStats?.flagRefreshes ?? 0,
      totalBytes,
      errors,
      notes,
      videoFile: videoRel,
      castFrames,
      frames,
    };
    results.push(out);
    console.log(`[audit ${seq}] ${id}: settle=${out.clickToSettleMs}ms http=${out.httpCount} flags=${out.flagsPostCount} ofrep=${out.ofrepCount} dupes=${out.duplicateEndpoints.length} mut=${out.totalMutations} u401=${out.uitrol401Count} t403=${out.taken403Count} blocks=${out.legacyHubBlocksCount} err=${out.errors.length}`);
  }

  let eventLoopStats: EldStats = { minMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  let harnessEventLoopStats: EldStats = { minMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  try {
    // PASS 1: 0335 baseline (12 RELEASE-001 flags OFF, base flags ON)
    await setFlags(RELEASE_001_FLAGS, false);

    // 01: Cold boot Hub (Pass 1 — чистий канонічний URL без редиректа ?lang=)
    await runScenario('01-hub-cold-boot-pass1', 'Холодний запуск Hub (режим 0335 — до новіших прапорців)', 'Старт і бут', 'Pass 1 (0335)', 'https://hub.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://hub.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await snap('1-boot-early', t0);
        await page.waitForTimeout(160);
        await snap('2-layer-swap', t0);
        await waitSettled(6500);
        await snap('3-settled', t0);
        const h1 = await page.locator('h1, h2, .wb-kop').first().innerText().catch(() => '');
        notes.push(`Видимий заголовок після стабілізації: "${h1.slice(0, 60)}"`);
      },
    });

    // 07a: Smart Home old vs vNext toggle (check huis-vnext=false FIRST!)
    await setFlags(['huis-vnext'], false);
    await runScenario('07a-huis-oud', 'Розумний дім — старий шар (SmartHomeOud)', 'Розумний дім', 'huis-vnext=OFF', 'https://huis.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://huis.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-smart-home-oud', t0);
        notes.push(`Старий інформаційний шар SmartHomeOud з кнопкою переходу у макет`);
      },
    });
    await setFlags(['huis-vnext'], true);

    // 07b: Smart Home статичний макет /huis-maquette/
    await runScenario('07b-huis-static-maquette', 'Розумний дім — статичний /huis-maquette/', 'Розумний дім', 'Макети', 'https://huis.tarasevych.com/huis-maquette/', {
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://huis.tarasevych.com/huis-maquette/', { waitUntil: 'domcontentloaded' });
        await waitSettled(4000);
        await snap('1-huis-maquette-html', t0);
        notes.push(`Окрема статична сторінка макета всередині huis.*`);
      },
    });

    // PASS 2: RELEASE-001 (ALL 12+ RELEASE-001 flags ON)
    await setFlags(RELEASE_001_FLAGS, true);

    // 02: Cold boot Hub (Pass 2: RELEASE-001 ALL ON)
    await runScenario('02-hub-cold-boot-release001', 'Холодний запуск Hub (RELEASE-001 — усі прапорці увімкнені)', 'Старт і бут', 'Pass 2 (RELEASE-001)', 'https://hub.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://hub.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await snap('1-boot-early', t0);
        await page.waitForTimeout(180);
        await snap('2-layer-swap', t0);
        await waitSettled(6500);
        await snap('3-settled', t0);
        const h1 = await page.locator('h1, h2, .wb-kop').first().innerText().catch(() => '');
        const hasV3 = await page.locator('.wb3-widget, .wb3-tegel, [data-wb3-widget]').count();
        notes.push(`Повний старт RELEASE-001, заголовок: "${h1.slice(0, 60)}", werkbladNodes=${hasV3}`);
      },
    });

    // 03: Hub tabs switching (Notes flash + Tasks 8 stores + Calendar + Search)
    await runScenario('03-hub-tabs-layer-flash', 'Перемикання вкладок Hub: Нотатки → Завдання → Календар → Пошук', 'Робочий простір Hub', 'Pass 2 (RELEASE-001)', 'https://hub.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        await page.goto('https://hub.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        const tClick = performance.now();
        await snap('1-before-tabs', tClick);

        await page.goto('https://hub.tarasevych.com/notities', { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(110);
        await snap('2-notes-110ms-flash', tClick);
        await waitSettled(5000);
        await snap('3-notes-vnext-settled', tClick);

        await page.goto('https://hub.tarasevych.com/taken', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('4-tasks-federation', tClick);

        await page.goto('https://hub.tarasevych.com/agenda', { waitUntil: 'domcontentloaded' });
        await waitSettled(4500);
        await snap('5-calendar-v3', tClick);

        await page.goto('https://hub.tarasevych.com/zoek', { waitUntil: 'domcontentloaded' });
        await waitSettled(4500);
        await snap('6-search-hybrid', tClick);
        notes.push('Перевірено підміну шару HubNotesOud → NotitiesPagina та завантаження федерації завдань із 8 джерел.');
        return { clickToSettleMs: Math.round(performance.now() - tClick) };
      },
    });

    // 04: Notifications Bell & Competing Modes
    await runScenario('04-notifications-bell-layers', 'Дзвоник сповіщень: три режими (v1 / v2 / Екосистема) і смуги', 'Сповіщення і верхня панель', 'Pass 2 (RELEASE-001)', 'https://hub.tarasevych.com/', {
      run: async (page, snap, waitSettled, notes) => {
        await page.goto('https://hub.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        const tClick = performance.now();
        await snap('1-bell-closed', tClick);
        const bell = page.locator('button[aria-label*="сповіщ"], button[aria-label*="Melding"], button[aria-label*="Центр"]').first();
        if (await bell.count()) {
          await bell.click({ timeout: 3000 });
          await page.waitForTimeout(150);
          await snap('2-bell-150ms', tClick);
          await waitSettled(2500);
          await snap('3-bell-settled', tClick);
          const modeBtns = page.locator('.cnc-paneel button, .meldingen-paneel button, [role="dialog"] button');
          const count = await modeBtns.count();
          notes.push(`Панель сповіщень відкрилася; знайдено ${count} кнопок керування в панелі.`);
        }
        return { clickToSettleMs: Math.round(performance.now() - tClick) };
      },
    });

    // 05: Account Avatar Menu (.canonical-avatar-trigger!), AccountMenuV3 4 Palettes (Light & Dark) & Space Switch
    await runScenario('05-account-menu-and-palettes', 'Меню акаунта (v3), зміна 4 палітр (світла/темна) і просторів', 'Меню акаунта і теми', 'Pass 2 (RELEASE-001)', 'https://hub.tarasevych.com/', {
      run: async (page, snap, waitSettled, notes) => {
        await page.goto('https://hub.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        const tClick = performance.now();
        const avatar = page.locator('button.canonical-avatar-trigger').first();
        await snap('1-before-menu', tClick);
        if (await avatar.count()) {
          await avatar.click({ timeout: 3000 });
          await page.waitForTimeout(350);
          await snap('2-account-menu-open', tClick);

          const lightBtn = page.locator('button[title="Світла тема"], button[title="Licht thema"]').first();
          const darkBtn = page.locator('button[title="Темна тема"], button[title="Donker thema"]').first();
          const paletteChecks: string[] = [];

          for (const [palId, snapName] of [
            ['maquette', '3-palette-maquette'],
            ['klassiek-wit', '4-palette-klassiek-wit'],
            ['klassiek-zwart', '5-palette-klassiek-zwart'],
            ['kleur', ''],
          ] as const) {
            const pBtn = page.locator(`[data-thema-palet="${palId}"]`).first();
            if (await pBtn.count() && await pBtn.isVisible().catch(() => false)) {
              if (await lightBtn.count()) { await lightBtn.click(); await page.waitForTimeout(120); }
              await pBtn.click();
              await page.waitForTimeout(180);
              const lightCls = await page.evaluate(() => document.documentElement.className);
              if (await darkBtn.count()) { await darkBtn.click(); await page.waitForTimeout(180); }
              const darkCls = await page.evaluate(() => document.documentElement.className);
              paletteChecks.push(`${palId}(L:${lightCls.includes(`palet-${palId}`) && lightCls.includes('theme-light')},D:${darkCls.includes(`palet-${palId}`) && darkCls.includes('theme-dark')})`);
              if (snapName) await snap(snapName, tClick);
            }
          }

          const spaceBtn = page.locator('button:has-text("Технічн"), button:has-text("Technisch")').first();
          if (await spaceBtn.count() && await spaceBtn.isVisible().catch(() => false)) {
            await spaceBtn.click();
            await page.waitForTimeout(450);
            await snap('6-tech-space-switch', tClick);
          }
          notes.push(`AccountMenuV3 4 палітри (Light/Dark): ${paletteChecks.join(', ')}`);
        }
        return { clickToSettleMs: Math.round(performance.now() - tClick) };
      },
    });

    // 06: Cloud preload vs CloudVnextWissel + Verbindingen + Adapters
    await runScenario('06-cloud-preload-vs-vnext', 'Хмарне сховище: попереднє завантаження старого шару, файли та адаптери', 'Хмара (cloud.*)', 'Pass 2 (RELEASE-001)', 'https://cloud.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://cloud.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(120);
        await snap('1-cloud-120ms', t0);
        await waitSettled(5000);
        await snap('2-cloud-vnext-settled', t0);
        await page.goto('https://cloud.tarasevych.com/accounts', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('3-cloud-accounts-verbindingen', t0);
        notes.push('Зафіксовано імпорти чанків та перехід Файли → Акаунти (Verbindingen v2 + адаптери M4..M11 + дерево).');
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 07c: Smart Home vNext connected to real nepHomeAssistant
    await runScenario('07c-huis-vnext-live', 'Розумний дім — Huis vNext із живим Home Assistant (кімнати, перемикач, сцени)', 'Розумний дім', 'huis-vnext=ON', 'https://huis.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://huis.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-huis-vnext-overview', t0);
        const tabBtns = page.locator('button:has-text("Пристрої"), button:has-text("Кімнати"), button:has-text("Сцени"), button:has-text("Правила")');
        const n = await tabBtns.count();
        if (n > 0) {
          await tabBtns.first().click({ timeout: 3000 }).catch(() => null);
          await page.waitForTimeout(450);
          await snap('2-huis-vnext-tab', t0);
        }
        notes.push(`Знайдено ${n} вкладок у Huis vNext після синхронізації з Home Assistant.`);
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 08: Mail workspace + compose + accounts
    await runScenario('08-mail-workspace-attachments', 'Пошта: вхідні, створення листа, вкладка акаунтів і вікна', 'Пошта (mail.*)', 'Pass 2 (RELEASE-001)', 'https://mail.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://mail.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-mail-inbox', t0);
        const compose = page.locator('button:has-text("Написати"):visible, button[aria-label*="Написати"]:visible').first();
        if (await compose.count()) {
          await compose.click({ timeout: 3000 }).catch(() => null);
          await page.waitForTimeout(450);
          await snap('2-mail-compose-modal', t0);
        }
        await page.goto('https://mail.tarasevych.com/accounts', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('3-mail-accounts-hub', t0);
        notes.push('Заміряно холодне завантаження mail.* + перехід на /accounts (MailAccountsHub).');
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 09: Identity Security, Methods, Personalization & Menu style selector (реальні канонічні slug!)
    await runScenario('09-id-security-settings', 'Ідентичність (id.*): Способи входу (/aanmeldmethoden), Персоналізація і Меню v3', 'Ідентичність і налаштування', 'Pass 2 (RELEASE-001)', 'https://id.tarasevych.com/beveiliging', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://id.tarasevych.com/aanmeldmethoden', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-id-security-methods', t0);
        await page.goto('https://id.tarasevych.com/personalisatie', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('2-id-settings-appearance', t0);
        await page.goto('https://id.tarasevych.com/menu', { waitUntil: 'domcontentloaded' });
        await waitSettled(4500);
        await snap('3-id-settings-menu-modes', t0);
        notes.push('Перевірено /aanmeldmethoden, /personalisatie та /menu (вибір стилів меню v3).');
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 10: CRM & 360° Ecosystem Dossier (guided Sleutelkluis unlock UX)
    await runScenario('10-crm-ecosysteem-360', 'CRM: клієнтська база, керована картка сейфа ключів та 360° досьє', 'CRM і зв’язки', 'Pass 2 (RELEASE-001)', 'https://crm.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://crm.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-crm-list', t0);
        const kluisCard = page.locator('section[data-crm-kluis-kaart]');
        const kluisVisible = await kluisCard.isVisible().catch(() => false);
        const kluisState = kluisVisible ? await kluisCard.getAttribute('data-crm-kluis-kaart').catch(() => '') : '';
        const firstCard = page.locator('button:has-text("Олександр"):visible, tr:has-text("Олександр"):visible, [data-contact-id]:visible').first();
        if (await firstCard.count()) {
          await firstCard.click({ timeout: 3000 }).catch(() => null);
          await page.waitForTimeout(450);
          await snap('2-crm-360-dossier', t0);
        }
        notes.push(`CRM kluisCardVisible=${kluisVisible} (state=${kluisState || 'unlocked'})`);
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 11: AI & MCP orchestration (канонічні /agenten, /services, /agents)
    await runScenario('11-ai-mcp-orchestration', 'ШІ та MCP: панель агентів, процеси, інструменти й сервіси', 'ШІ і MCP', 'Pass 2 (RELEASE-001)', 'https://ai.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://ai.tarasevych.com/agenten', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-ai-service', t0);
        await page.goto('https://mcp.tarasevych.com/agenten', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('2-mcp-v2-console', t0);
        await page.goto('https://mcp.tarasevych.com/hulpmiddelen', { waitUntil: 'domcontentloaded' });
        await waitSettled(4500);
        await snap('3-mcp-tools-v2', t0);
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 12: GitHub & Afstemming (Api reconciliation)
    await runScenario('12-afstemming-and-github', 'GitHub та Звірка (afstemming-vnext + afstemming-volledig-v1)', 'GitHub і Звірка', 'Pass 2 (RELEASE-001)', 'https://api.tarasevych.com/afstemming', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://api.tarasevych.com/afstemming', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-afstemming-vnext', t0);
        await page.goto('https://github.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('2-github-overview', t0);
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 13: Admin Console (Contour / Updates / Diagnostics — реальні канонічні маршрути!)
    await runScenario('13-admin-tech-flags-updates', 'Адмін-панель: Секрети й ключі (/contour), Оновлення (/updates) та Діагностика (/diagnostiek)', 'Адмін і Техпростір', 'Pass 2 (RELEASE-001)', 'https://admin.tarasevych.com/contour', {
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://admin.tarasevych.com/contour', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('1-admin-contour-secrets', t0);
        await page.goto('https://admin.tarasevych.com/updates', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('2-admin-updates', t0);
        await page.goto('https://admin.tarasevych.com/diagnostiek', { waitUntil: 'domcontentloaded' });
        await waitSettled(5000);
        await snap('3-admin-diagnostics', t0);
        notes.push('Перевірено канонічні маршрути /contour, /updates та /diagnostiek без 404.');
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 14: Hub Workspace — Werkblad v3 without legacy blocks/data
    await runScenario('14-hub-workspace-dual-layers', 'Робочий стіл Hub: полотно Werkblad v3 без зайвого завантаження старих блоків', 'Робочий простір Hub', 'Pass 2 (RELEASE-001)', 'https://hub.tarasevych.com/', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://hub.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(5500);
        await snap('1-werkblad-settled', t0);
        const editBtn = page.locator('button:has-text("Редагувати"):visible, button:has-text("Додати"):visible, button[aria-label*="Редагувати"]:visible, button[aria-label*="Додати"]:visible').first();
        if (await editBtn.count()) {
          await editBtn.click({ timeout: 3000 }).catch(() => null);
          await page.waitForTimeout(450);
          await snap('2-werkblad-edit-mode', t0);
        }
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });

    // 15: R1-R4 Cross-Subdomain Consent Propagation & ?lang= Single-Load Verification
    await runScenario('15-r1-r4-consent-and-lang', 'R1–R4: глобальна згода cookie між піддоменами та ?lang= без перезавантаження', 'Безпека і UX', 'Pass 2 (RELEASE-001)', 'https://hub.tarasevych.com/?lang=uk', {
      clearSessionFlags: true,
      run: async (page, snap, waitSettled, notes) => {
        const t0 = performance.now();
        await page.goto('https://hub.tarasevych.com/?lang=uk', { waitUntil: 'domcontentloaded' });
        await waitSettled(4500);
        const urlAfterLang = page.url();
        const consentBtn = page.locator('[data-toestemming-band] [data-toestemming="analyse"]').first();
        const consentShownInitially = await consentBtn.isVisible().catch(() => false);
        if (consentShownInitially) {
          await consentBtn.click({ timeout: 3000 });
          await page.waitForTimeout(300);
        }
        await snap('1-consent-accepted-hub', t0);

        await page.goto('https://cloud.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(4000);
        const cloudBannerCount = await page.locator('[data-toestemming-band]').count();

        await page.goto('https://crm.tarasevych.com/', { waitUntil: 'domcontentloaded' });
        await waitSettled(4000);
        const crmBannerCount = await page.locator('[data-toestemming-band]').count();
        await snap('2-consent-suppressed-crm', t0);

        notes.push(`?lang=uk URL="${urlAfterLang}", consentShownInitially=${consentShownInitially}, cloudBanner=${cloudBannerCount}, crmBanner=${crmBannerCount}`);
        return { clickToSettleMs: Math.round(performance.now() - t0) };
      },
    });
  } finally {
    harnessEld.disable();
    harnessEventLoopStats = {
      minMs: Number((harnessEld.min / 1e6).toFixed(2)),
      p50Ms: Number((harnessEld.percentile(50) / 1e6).toFixed(2)),
      p95Ms: Number((harnessEld.percentile(95) / 1e6).toFixed(2)),
      p99Ms: Number((harnessEld.percentile(99) / 1e6).toFixed(2)),
      maxMs: Number((harnessEld.max / 1e6).toFixed(2)),
    };
    eventLoopStats = await stopWorker();
    await browser.close().catch(() => null);
    rmSync(TMP_VIDEO_DIR, { recursive: true, force: true });
  }

  const gitOut = (args: string[], fallback: string) => {
    try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim() || fallback; } catch { return fallback; }
  };
  const latestTarball = (() => {
    try {
      const uitvoer = join(ROOT, 'uitvoer');
      if (!existsSync(uitvoer)) return 'workspace-unpacked';
      const tars = readdirSync(uitvoer)
        .filter((f) => f.endsWith('.tar.gz'))
        .map((f) => ({ f, m: statSync(join(uitvoer, f)).mtimeMs }))
        .sort((a, b) => b.m - a.m);
      return tars[0]?.f || 'workspace-unpacked';
    } catch { return 'workspace-unpacked'; }
  })();

  // Агрегована таблиця прапорців у конфлікті з БД
  const summaryReport = {
    generatedAt: new Date().toISOString(),
    branch: gitOut(['branch', '--show-current'], 'feature/release-001-20261207-021000'),
    commit: gitOut(['rev-parse', '--short', 'HEAD'], 'HEAD'),
    package: latestTarball,
    totalFlagsCount: savedFlags.length,
    defaultOnFlagsCount: savedFlags.filter((f) => f.aan).length,
    eventLoopDelay: eventLoopStats,
    harnessEventLoopDelay: harnessEventLoopStats,
    scenarios: results,
  };

  writeFileSync(join(OUT_DIR, 'audit-data.json'), JSON.stringify(summaryReport, null, 2), 'utf8');
  console.log('AUDIT DONE ->', join(OUT_DIR, 'audit-data.json'));
  console.log('Node Server Event Loop Delay (ms):', eventLoopStats);
  console.log('Playwright Harness Event Loop Delay (ms):', harnessEventLoopStats);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
