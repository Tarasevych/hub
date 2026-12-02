// Рівень 1 наскрізних приймальних випробувань Mijn Ruimte Cloud (CLOUD-002 / замовлення CLOUD-001).
// Базові позитивні перевірки всіх 15 можливостей архітектурного плану та всіх 17 розділів запиту власника (L1-001 .. L1-096).
// Eerste laag van de aanvaardingstests voor Mijn Ruimte Cloud (CLOUD-002): basisdekking van alle 15 mogelijkheden (96 toetsen).

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { zipSync, gzipSync, strToU8 } from 'fflate';

import { nodeTestSuite } from './hulp/node-test-main.ts';
import { nepGoogle, type NepGoogle } from './hulp/nep-google.ts';
import { nieuwePasskey, registreer, bevestig, type NepPasskey } from './hulp/nep-toegangssleutel.ts';
import { nepBrowser } from './hulp/nep-browser.ts';
import { taalFouten } from './hulp/taalcontrole.ts';

import { MENU_PAGINAS } from '../../shared/menu-model.ts';
import { SLEUTELKLUIS_REGISTER } from '../../shared/sleutelkluis.ts';
import { VLAG_UITLEG } from '../../shared/vlaggen.ts';
import { cloudSoort, veiligUploadMime } from '../../shared/cloud-vnext-model.ts';
import { paginaIcoon } from '../../shared/werkblad-register.ts';

const WORTEL = resolve(process.cwd());
const PG_BIN = '/home/antigravity/.local/pg16/usr/lib/postgresql/16/bin';
const PG_LIB = '/home/antigravity/.local/pg16/usr/lib/x86_64-linux-gnu';
const SCRATCH_WORTEL = '/home/antigravity/.gemini/jetski/scratch/teamwork_tmp';

const { test: rauweTest, main: basisMain } = nodeTestSuite();

let totaalToetsen = 0;
let geslaagdeToetsen = 0;
let gefaaldeToetsen = 0;

function toets(id: string, titel: string, fn: () => Promise<void> | void): void {
  totaalToetsen += 1;
  rauweTest(`${id}: ${titel}`, async () => {
    try {
      await fn();
      geslaagdeToetsen += 1;
    } catch (fout) {
      gefaaldeToetsen += 1;
      throw fout;
    }
  });
}

// ============================================================================
// Автономна інфраструктура тестування (БД PostgreSQL 16 + HTTP + динамічні модулі)
// ============================================================================

const RM_OPTIES = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 } as const;
const bundelWortelMap = process.env.CLOUD_AANVAARDING_WERK_MAP || SCRATCH_WORTEL;
const bundelSessieMap = join(bundelWortelMap, `cloud_002_dyn_l1_${process.pid}_${Date.now()}`);
let zelfstandigPgMap: string | null = null;
let zelfstandigKortTmp: string | null = null;
let zelfstandigPgEnv: NodeJS.ProcessEnv = { ...process.env };
let zelfstandigOpgeruimd = false;

function ruimZelfstandigOp(): void {
  if (zelfstandigOpgeruimd) return;
  zelfstandigOpgeruimd = true;
  try {
    if (zelfstandigPgMap && existsSync(join(zelfstandigPgMap, 'pgdata', 'PG_VERSION'))) {
      spawnSync(join(PG_BIN, 'pg_ctl'), ['-D', join(zelfstandigPgMap, 'pgdata'), '-m', 'immediate', 'stop'], {
        env: zelfstandigPgEnv,
        stdio: 'ignore',
        timeout: 10_000,
      });
    }
  } catch {
    // Безпечне завершення при виході
  }
  if (zelfstandigPgMap) {
    try {
      rmSync(zelfstandigPgMap, RM_OPTIES);
    } catch {
      // Тимчасову теку кластера прибрано
    }
    zelfstandigPgMap = null;
  }
  if (zelfstandigKortTmp) {
    try {
      rmSync(zelfstandigKortTmp, RM_OPTIES);
    } catch {
      // Коротку тимчасову теку прибрано
    }
    zelfstandigKortTmp = null;
  }
  try {
    rmSync(bundelSessieMap, RM_OPTIES);
  } catch {
    // Теку динамічних складань прибрано
  }
}

process.once('exit', ruimZelfstandigOp);
for (const [signaal, uitgangsCode] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
] as const) {
  process.once(signaal, () => {
    ruimZelfstandigOp();
    process.exit(uitgangsCode);
  });
}
process.on('uncaughtException', (fout) => {
  if (process.listenerCount('uncaughtException') <= 1) {
    console.error('[помилка] Неперехоплений виняток на Рівні 1:', fout);
    ruimZelfstandigOp();
    process.exit(1);
  }
});
process.on('unhandledRejection', (reden) => {
  if (process.listenerCount('unhandledRejection') <= 1) {
    console.error('[помилка] Необроблена відмова обіцянки на Рівні 1:', reden);
    ruimZelfstandigOp();
    process.exit(1);
  }
});

function bereidBundelMapVoor(): void {
  if (!existsSync(bundelSessieMap)) {
    mkdirSync(bundelWortelMap, { recursive: true, mode: 0o700 });
    mkdirSync(bundelSessieMap, { recursive: true, mode: 0o700 });
    chmodSync(bundelSessieMap, 0o700);
    const modKoppeling = join(bundelSessieMap, 'node_modules');
    if (!existsSync(modKoppeling)) {
      symlinkSync(resolve(WORTEL, 'node_modules'), modKoppeling, 'dir');
    }
  }
}

function leesVeilig(relatiefPad: string): string | null {
  const volPad = resolve(WORTEL, relatiefPad);
  if (!existsSync(volPad)) return null;
  return readFileSync(volPad, 'utf8');
}

function eisBestand(relatiefPad: string): string {
  const inhoud = leesVeilig(relatiefPad);
  assert.ok(inhoud !== null, `Очікуваний файл ще не створено на диску: ${relatiefPad}`);
  return inhoud;
}

const geladenModules = new Map<string, Promise<Record<string, unknown>>>();

async function laadTsModule<T = Record<string, unknown>>(
  relatiefPad: string,
  modus: 'node' | 'browser' = 'node',
): Promise<T> {
  const volPad = resolve(WORTEL, relatiefPad);
  assert.ok(existsSync(volPad), `Очікуваний модуль ще не створено на диску: ${relatiefPad}`);
  if (modus === 'browser' || relatiefPad.startsWith('src/')) {
    nepBrowser('https://cloud.tarasevych.com', 'uk');
  }
  bereidBundelMapVoor();
  const wijzigTijd = statSync(volPad).mtimeMs;
  const sleutel = `${relatiefPad}:${modus}:${wijzigTijd}`;
  let belofte = geladenModules.get(sleutel);
  if (!belofte) {
    belofte = (async () => {
      const veiligeNaam = relatiefPad.replace(/[^a-zA-Z0-9_-]/g, '_');
      const uitPad = join(bundelSessieMap, `${veiligeNaam}_${ geladenModules.size }.mjs`);
      await build({
        entryPoints: [volPad],
        outfile: uitPad,
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node24',
        packages: 'external',
        jsx: 'automatic',
        loader: {
          '.css': 'empty',
          '.svg': 'text',
          '.png': 'empty',
          '.jpg': 'empty',
          '.webp': 'empty',
          '.woff2': 'empty',
          '.woff': 'empty',
        },
        banner: {
          js: `import { createRequire as __mrReq } from 'node:module'; const require = __mrReq(${JSON.stringify(resolve(WORTEL, 'package.json'))});`,
        },
        logLevel: 'silent',
      });
      return (await import(pathToFileURL(uitPad).href)) as Record<string, unknown>;
    })();
    geladenModules.set(sleutel, belofte);
  }
  return (await belofte) as T;
}

function sha256Hex(invoer: Buffer | string): string {
  return createHash('sha256').update(invoer).digest('hex');
}

function datumPlusDagen(dagen: number): string {
  const d = new Date(Date.now() + dagen * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function kiesVrijePoort(): Promise<number> {
  return new Promise((ok, mis) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      const p = typeof a === 'object' && a ? a.port : 0;
      s.close((err) => (err ? mis(err) : ok(p)));
    });
    s.on('error', mis);
  });
}

async function zorgVoorZelfstandigePostgres(): Promise<void> {
  if (process.env.CLOUD_002_AANVAARDING_PG_ACTIEF === '1' && process.env.DATABASE_URL_APP) {
    return;
  }
  mkdirSync(SCRATCH_WORTEL, { recursive: true, mode: 0o700 });
  zelfstandigPgMap = join(SCRATCH_WORTEL, `cloud_002_l1_zelf_${process.pid}_${Date.now()}`);
  zelfstandigKortTmp = join(SCRATCH_WORTEL, `cl1_${process.pid}`);
  const pgData = join(zelfstandigPgMap, 'pgdata');
  const uploadsMap = join(zelfstandigPgMap, 'uploads');
  const distReserve = join(zelfstandigPgMap, 'dist-reserve');

  mkdirSync(zelfstandigPgMap, { recursive: true, mode: 0o700 });
  chmodSync(zelfstandigPgMap, 0o700);
  mkdirSync(pgData, { recursive: true, mode: 0o700 });
  chmodSync(pgData, 0o700);
  mkdirSync(uploadsMap, { recursive: true, mode: 0o700 });
  chmodSync(uploadsMap, 0o700);
  mkdirSync(zelfstandigKortTmp, { recursive: true, mode: 0o700 });
  chmodSync(zelfstandigKortTmp, 0o700);

  let distMap = resolve(WORTEL, 'dist');
  if (!existsSync(join(distMap, 'index.html'))) {
    mkdirSync(distReserve, { recursive: true, mode: 0o700 });
    writeFileSync(join(distReserve, 'index.html'), '<!doctype html><html lang="uk"><title>Mijn Ruimte</title></html>\n');
    distMap = distReserve;
  }

  const poort = await kiesVrijePoort();
  const ldPad = process.env.LD_LIBRARY_PATH ? `${PG_LIB}:${process.env.LD_LIBRARY_PATH}` : PG_LIB;
  zelfstandigPgEnv = {
    ...process.env,
    LD_LIBRARY_PATH: ldPad,
    PGHOST: '127.0.0.1',
    PGPORT: String(poort),
    LC_ALL: 'C',
    TMPDIR: zelfstandigKortTmp,
    TMP: zelfstandigKortTmp,
    TEMP: zelfstandigKortTmp,
  };

  execFileSync(
    join(PG_BIN, 'initdb'),
    ['-D', pgData, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C', '--no-sync'],
    { env: zelfstandigPgEnv, stdio: 'pipe' },
  );
  appendFileSync(
    join(pgData, 'postgresql.conf'),
    [
      '',
      "unix_socket_directories = ''",
      "listen_addresses = '127.0.0.1'",
      `port = ${poort}`,
      'jit = off',
      'fsync = off',
      'synchronous_commit = off',
      'full_page_writes = off',
      'max_connections = 80',
      'shared_buffers = 128MB',
      'client_min_messages = warning',
      'log_min_messages = warning',
      '',
    ].join('\n'),
  );
  execFileSync(join(PG_BIN, 'pg_ctl'), ['-D', pgData, '-l', join(pgData, 'postgres.log'), '-w', 'start'], {
    env: zelfstandigPgEnv,
    stdio: 'pipe',
  });

  const dbNaam = 'mijnruimte_laag1_zelf';
  execFileSync(join(PG_BIN, 'createdb'), ['-h', '127.0.0.1', '-p', String(poort), '-U', 'postgres', dbNaam], {
    env: zelfstandigPgEnv,
    stdio: 'pipe',
  });

  const hex = () => randomBytes(32).toString('hex');
  const scram = (ww: string) =>
    execFileSync(process.execPath, [resolve(WORTEL, 'deploy/scram-verifier.mjs')], {
      input: ww,
      encoding: 'utf8',
      env: zelfstandigPgEnv,
    }).trim();

  const wwMig = `mig_${hex().slice(0, 24)}`;
  const wwApp = `app_${hex().slice(0, 24)}`;
  const wwSys = `sys_${hex().slice(0, 24)}`;
  const migScram = scram(wwMig);
  const appScram = scram(wwApp);
  const sysScram = scram(wwSys);
  const rollenSql = readFileSync(resolve(WORTEL, 'deploy/db-rollen.sql'), 'utf8');
  const rechtenSql = readFileSync(resolve(WORTEL, 'migrations/rechten.sql'), 'utf8');

  execFileSync(
    join(PG_BIN, 'psql'),
    ['-h', '127.0.0.1', '-p', String(poort), '-U', 'postgres', '-d', dbNaam, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
    {
      input: [
        '\\set legacy_rol postgres',
        `\\set migrator_scram ${migScram}`,
        `\\set app_scram ${appScram}`,
        `\\set systeem_scram ${sysScram}`,
        rollenSql,
        'CREATE EXTENSION IF NOT EXISTS pgcrypto;',
        'CREATE EXTENSION IF NOT EXISTS unaccent;',
        'CREATE EXTENSION IF NOT EXISTS pg_trgm;',
        'CREATE EXTENSION IF NOT EXISTS btree_gin;',
      ].join('\n'),
      env: zelfstandigPgEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );

  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${poort}/${dbNaam}`;
  process.env.DATABASE_URL_MIGRATIE = process.env.DATABASE_URL;
  process.env.MIGRATIONS_DIR = resolve(WORTEL, 'migrations');

  const { migrate } = await import('../../server/migrate.ts');
  const { closePool } = await import('../../server/platform/pg.ts');
  const echteLog = console.log;
  console.log = () => {};
  try {
    await migrate();
  } finally {
    console.log = echteLog;
    await closePool();
  }

  execFileSync(
    join(PG_BIN, 'psql'),
    ['-h', '127.0.0.1', '-p', String(poort), '-U', 'postgres', '-d', dbNaam, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
    {
      input: [
        '\\set legacy_rol postgres',
        `\\set migrator_scram ${migScram}`,
        `\\set app_scram ${appScram}`,
        `\\set systeem_scram ${sysScram}`,
        rollenSql,
        rechtenSql,
        "SELECT app.rls_afdwingen_zetten('aan');",
        "UPDATE app.beveiliging_schakelaars SET stand = 'aan', gewijzigd_op = now() WHERE sleutel IN ('rls', 'auth-poort');",
      ].join('\n'),
      env: zelfstandigPgEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );

  const urlSys = `postgres://mijnruimte_system:${wwSys}@127.0.0.1:${poort}/${dbNaam}`;
  const urlApp = `postgres://mijnruimte_app:${wwApp}@127.0.0.1:${poort}/${dbNaam}`;
  const urlMig = `postgres://mijnruimte_migrator:${wwMig}@127.0.0.1:${poort}/${dbNaam}`;

  Object.assign(process.env, {
    CLOUD_002_AANVAARDING_PG_ACTIEF: '1',
    DATABASE_URL: urlSys,
    DATABASE_URL_SYSTEM: urlSys,
    DATABASE_URL_APP: urlApp,
    DATABASE_URL_MIGRATIE: urlMig,
    REQUIRE_SEPARATE_APP_DB_ROLE: '1',
    E2E_LOKALE_LIMIETEN: '1',
    UPLOADS_DIR: uploadsMap,
    DIST_DIR: distMap,
    OWNER_EMAIL: 'eigenaar-cloud002@aanvaarding.test',
    TOTP_ENCRYPTION_KEY_V1: hex(),
    SLEUTELKLUIS_SLEUTEL_V1: hex(),
    RUIMTE_BINDING_SLEUTEL_V1: hex(),
    MAIL_APP_WACHTWOORD_SLEUTEL_V1: hex(),
    MAIL_TOKEN_ENCRYPTION_KEY_V1: hex(),
    CLOUD_OAUTH_TOKEN_ENCRYPTION_KEY_V1: hex(),
    GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1: hex(),
    GITHUB_KOPPELING_SLEUTEL_V1: hex(),
    AGENDA_ABONNEMENT_SLEUTEL_V1: hex(),
    AI_BEVESTIGING_SLEUTEL_V1: hex(),
    OWNER_VAULT_ENCRYPTION_KEY_V1: hex(),
    EIGEN_DOMEIN_PKCE_SLEUTEL_V1: hex(),
    RECOVERY_CODE_PEPPER: hex(),
    AUDIT_IP_PEPPER: hex(),
    SESSION_PEPPER: hex(),
    SESSION_SECRET: hex(),
    AFZENDER_BEELD_PEPPER: hex(),
    TELEGRAM_AANMELD_PEPER: hex(),
  });
}

interface HttpAntwoord {
  status: number;
  data: Record<string, any>;
  ruwTekst: string;
  ruwBuffer: Buffer;
  koppen: http.IncomingHttpHeaders;
}

interface HttpKlant {
  naam: string;
  tab: string;
  jar: Map<string, string>;
  ip: string;
  verzoek: (
    dienstHost: string,
    pad: string,
    lichaam?: unknown,
    opties?: { methode?: string; origin?: string; zonderCookie?: boolean; extraKoppen?: Record<string, string> },
  ) => Promise<HttpAntwoord>;
  cloudPost: (pad: string, velden?: Record<string, unknown>) => Promise<HttpAntwoord>;
  aanmelden: (sub: string, email: string, dienst?: string) => Promise<string>;
}

interface AanvaardingOmgeving {
  httpPoort: number;
  httpServer: http.Server;
  G: NepGoogle;
  eigenaarEmail: string;
  eigenaarId: string;
  klantA: HttpKlant;
  klantZonderKluis: HttpKlant;
  klantZonderKluisId: string;
  klantTech: HttpKlant;
  klantTechId: string;
  passkeyA: NepPasskey;
  herstelcodeA: string;
  kluisIngeschakeldA: boolean;
  maakKlant: (naam: string, ipSuffix: number) => HttpKlant;
  zorgSleutelkluisOpenVoorA: () => Promise<{ herstelcode: string }>;
  uploadBestand: (
    klant: HttpKlant,
    naam: string,
    mime: string,
    inhoud: Buffer,
    extraBegin?: Record<string, unknown>,
  ) => Promise<{ status: number; bestandId: string; data: Record<string, any> }>;
  sluit: () => Promise<void>;
}

let omgevingBelofte: Promise<AanvaardingOmgeving> | null = null;

async function maakAanvaardingOmgeving(): Promise<AanvaardingOmgeving> {
  await zorgVoorZelfstandigePostgres();
  const eigenaarEmail = process.env.OWNER_EMAIL || 'eigenaar-cloud002@aanvaarding.test';
  const G = await nepGoogle({ ownerEmail: eigenaarEmail });

  const { createServer } = await import('../../server/start.ts');
  const { schakelaarsVerversen } = await import('../../server/platform/schakelaars.ts');
  const { getPool, closePool } = await import('../../server/platform/pg.ts');
  const { vlagGeheugenLeeg } = await import('../../backend/vlaggen.ts');

  await schakelaarsVerversen().catch(() => undefined);

  const echteLog = console.log;
  const httpServer = createServer();
  const httpPoort = await new Promise<number>((ok, mis) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const a = httpServer.address();
      ok(typeof a === 'object' && a ? a.port : 0);
    });
    httpServer.on('error', mis);
  });

  const maakKlant = (naam: string, ipSuffix: number): HttpKlant => {
    const jar = new Map<string, string>();
    const tab = randomBytes(24).toString('hex');
    const ip = `198.51.100.${ipSuffix}`;

    const neemCookiesOp = (setCookieHeader: string | string[] | undefined) => {
      if (!setCookieHeader) return;
      const lijst = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
      for (const ruw of lijst) {
        for (const deel of ruw.split(/,\s*(?=[^;,\s]+=)/)) {
          const [paar] = deel.split(';');
          const idx = paar.indexOf('=');
          if (idx <= 0) continue;
          const sl = paar.slice(0, idx).trim();
          const wr = paar.slice(idx + 1).trim();
          if (/Max-Age=0\b/i.test(deel) || !wr) jar.delete(sl);
          else jar.set(sl, wr);
        }
      }
    };

    const verzoek: HttpKlant['verzoek'] = (dienstHost, pad, lichaam = {}, opties = {}) =>
      new Promise<HttpAntwoord>((ok, mis) => {
        const methode = (opties.methode || 'POST').toUpperCase();
        const payload = methode === 'GET' || methode === 'HEAD' ? '' : JSON.stringify(lichaam ?? {});
        const koppen: Record<string, string> = {
          host: dienstHost,
          origin: opties.origin ?? `https://${dienstHost}`,
          'user-agent': `cloud-002-laag1-${naam}`,
          'cf-connecting-ip': ip,
          connection: 'close',
          ...(methode === 'GET' || methode === 'HEAD'
            ? {}
            : { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }),
          ...(opties.extraKoppen || {}),
        };
        if (!opties.zonderCookie && jar.size > 0) {
          koppen.cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
        }

        // Приглушуємо рядки доступу HTTP-сервера під час масових запитів, щоб не засмічувати вивід
        const vorigeLog = console.log;
        console.log = (...args: unknown[]) => {
          const eerste = String(args[0] ?? '');
          if (/^(GET|POST|PUT|DELETE|HEAD)\s+\S+\.tarasevych\.com\s+/.test(eerste)) return;
          vorigeLog(...args);
        };

        const req = http.request(
          { host: '127.0.0.1', port: httpPoort, method: methode, path: pad, agent: false, headers: koppen },
          (res) => {
            const stukken: Buffer[] = [];
            res.on('data', (d) => stukken.push(Buffer.from(d)));
            res.on('end', () => {
              console.log = vorigeLog;
              neemCookiesOp(res.headers['set-cookie']);
              const ruwBuffer = Buffer.concat(stukken);
              const ruwTekst = ruwBuffer.toString('utf8');
              let data: Record<string, any> = {};
              try {
                data = ruwTekst ? JSON.parse(ruwTekst) : {};
              } catch {
                data = {};
              }
              ok({ status: res.statusCode || 0, data, ruwTekst, ruwBuffer, koppen: res.headers });
            });
          },
        );
        req.on('error', (err) => {
          console.log = vorigeLog;
          mis(err);
        });
        if (payload) req.write(payload);
        req.end();
      });

    const cloudPost: HttpKlant['cloudPost'] = (pad, velden = {}) =>
      verzoek('cloud.tarasevych.com', pad, { service: 'cloud', tabContext: tab, ...velden });

    const aanmelden: HttpKlant['aanmelden'] = async (sub, email, dienst = 'cloud') => {
      const host = `${dienst === 'identity' ? 'id' : dienst}.tarasevych.com`;
      const start = await verzoek(host, '/api/owner/identity/transactions/create', {
        service: dienst,
        tabContext: tab,
        flowMode: 'redirect',
        returnTo: `https://${host}/`,
        locale: 'uk',
        intent: 'login',
        remember: false,
      });
      assert.equal(start.status, 200, `Помилка старту входу для ${email}: ${start.ruwTekst}`);
      const authUrl = new URL(String(start.data.authUrl));
      const code = G.codeVoor(sub, email, authUrl.searchParams.get('nonce') || '');
      const cb = await verzoek('id.tarasevych.com', '/api/owner/auth/google/callback', {
        state: authUrl.searchParams.get('state'),
        code,
      });
      assert.equal(cb.status, 200, `Помилка зворотного виклику входу для ${email}: ${cb.ruwTekst}`);
      const sys = getPool('systeem');
      const r = await sys.query(
        "SELECT id FROM app.records WHERE tbl = 'users' AND lower(data->>'email') = lower($1) LIMIT 1",
        [email],
      );
      return String(r.rows[0]?.id || '');
    };

    return { naam, tab, jar, ip, verzoek, cloudPost, aanmelden };
  };

  const klantA = maakKlant('eigenaar-a', 11);
  const eigenaarId = await klantA.aanmelden('sub-cloud002-eigenaar-a', eigenaarEmail, 'cloud');

  const klantZonderKluis = maakKlant('lid-zonder-kluis', 12);
  const klantZonderKluisId = await klantZonderKluis.aanmelden('sub-cloud002-zonder-kluis', 'lid-open@aanvaarding.test', 'cloud');

  const klantTech = maakKlant('lid-tech', 13);
  const klantTechId = await klantTech.aanmelden('sub-cloud002-lid-tech', 'tech-lid-l1@aanvaarding.test', 'cloud');

  const sys = getPool('systeem');
  for (const uid of [klantZonderKluisId, klantTechId]) {
    await sys.query(
      `UPDATE app.records SET data = data || '{"status":"approved","role":"member","accessLevel":"full"}'::jsonb WHERE tbl = 'users' AND id = $1`,
      [uid],
    );
  }
  await sys.query(
    `INSERT INTO app.tech_profielen (user_id, profiel_id, rollen, max_minuten, toegekend_door)
     VALUES ($1, $2, ARRAY['ontwikkelaar'], 480, $3)
     ON CONFLICT (user_id) DO UPDATE SET ingetrokken_op = NULL, rollen = ARRAY['ontwikkelaar']`,
    [klantTechId, `tech-${randomBytes(6).toString('hex')}`, eigenaarId],
  );
  vlagGeheugenLeeg();

  const passkeyA = nieuwePasskey('es256');
  let herstelcodeA = '';
  let kluisIngeschakeldA = false;
  let passkeyGeregistreerdA = false;

  const zorgSleutelkluisOpenVoorA = async (): Promise<{ herstelcode: string }> => {
    if (kluisIngeschakeldA) {
      const st = await klantA.cloudPost('/api/owner/sleutelkluis/stand');
      if (st.data?.stand === 'open') return { herstelcode: herstelcodeA };
      if (st.data?.stand === 'uit') {
        kluisIngeschakeldA = false;
      } else {
        const ont = await klantA.cloudPost('/api/owner/sleutelkluis/ontgrendelen/herstelcode', { code: herstelcodeA });
        if (ont.status === 200 && ont.data?.herstelcode) {
          herstelcodeA = String(ont.data.herstelcode);
          await klantA.cloudPost('/api/owner/sleutelkluis/herstelcode/bevestigen');
        }
        return { herstelcode: herstelcodeA };
      }
    }

    if (!passkeyGeregistreerdA) {
      const regOpt = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/passkeys/registreren/opties', {
        service: 'identity',
        tabContext: klantA.tab,
      });
      assert.equal(regOpt.status, 200, `Параметри реєстрації ключа доступу: ${regOpt.ruwTekst}`);
      const regBewijs = registreer(passkeyA, String(regOpt.data.publicKey.challenge), {
        rpId: 'tarasevych.com',
        origin: 'https://id.tarasevych.com',
      });
      const regRes = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/passkeys/registreren', {
        service: 'identity',
        tabContext: klantA.tab,
        uitdagingId: regOpt.data.uitdagingId,
        naam: 'Ключ приймання L1',
        ...regBewijs,
      });
      assert.equal(regRes.status, 200, `Реєстрація ключа доступу: ${regRes.ruwTekst}`);
      passkeyGeregistreerdA = true;
    }

    const stapOpt = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/stap-op/passkey/opties', {
      service: 'identity',
      tabContext: klantA.tab,
    });
    assert.equal(stapOpt.status, 200, `Параметри сильного підтвердження: ${stapOpt.ruwTekst}`);
    const assertie = bevestig(passkeyA, String(stapOpt.data.publicKey.challenge), {
      rpId: 'tarasevych.com',
      origin: 'https://id.tarasevych.com',
    });
    const stapRes = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/stap-op/passkey', {
      service: 'identity',
      tabContext: klantA.tab,
      uitdagingId: stapOpt.data.uitdagingId,
      assertie,
    });
    assert.equal(stapRes.status, 200, `Сильне підтвердження ключем доступу: ${stapRes.ruwTekst}`);

    const inRes = await klantA.cloudPost('/api/owner/sleutelkluis/inschakelen');
    assert.equal(inRes.status, 200, `Увімкнення сховища ключів: ${inRes.ruwTekst}`);
    herstelcodeA = String(inRes.data.herstelcode || '');
    kluisIngeschakeldA = true;
    return { herstelcode: herstelcodeA };
  };

  const uploadBestand: AanvaardingOmgeving['uploadBestand'] = async (
    klant,
    naam,
    mime,
    inhoud,
    extraBegin = {},
  ) => {
    const begin = await klant.cloudPost('/api/owner/cloud/vnext/upload', {
      actie: 'begin',
      naam,
      mime,
      bytes: inhoud.length,
      mapId: null,
      ...extraBegin,
    });
    if (begin.status !== 200) {
      return { status: begin.status, bestandId: '', data: begin.data };
    }
    const sessieId = String(begin.data.id);
    const stukMax = Number(begin.data.stukMax) || 4 * 1024 * 1024;
    for (let offset = 0; offset < inhoud.length; offset += stukMax) {
      const deel = inhoud.subarray(offset, Math.min(inhoud.length, offset + stukMax));
      const stukRes = await klant.cloudPost('/api/owner/cloud/vnext/upload', {
        actie: 'stuk',
        id: sessieId,
        offset,
        data: deel.toString('base64'),
      });
      if (stukRes.status !== 200) {
        return { status: stukRes.status, bestandId: '', data: stukRes.data };
      }
    }
    const klaar = await klant.cloudPost('/api/owner/cloud/vnext/upload', {
      actie: 'klaar',
      id: sessieId,
      sha256: sha256Hex(inhoud),
      ...(extraBegin.vervangId ? { vervangId: extraBegin.vervangId } : {}),
    });
    const bestandId = String(klaar.data?.bestand?.id || klaar.data?.id || '');
    return { status: klaar.status, bestandId, data: klaar.data };
  };

  const sluit = async () => {
    console.log = echteLog;
    httpServer.closeIdleConnections?.();
    httpServer.closeAllConnections?.();
    await new Promise<void>((r) => httpServer.close(() => r()));
    G.herstel();
    await closePool().catch(() => undefined);
    ruimZelfstandigOp();
  };

  return {
    httpPoort,
    httpServer,
    G,
    eigenaarEmail,
    eigenaarId,
    klantA,
    klantZonderKluis,
    klantZonderKluisId,
    klantTech,
    klantTechId,
    passkeyA,
    get herstelcodeA() {
      return herstelcodeA;
    },
    get kluisIngeschakeldA() {
      return kluisIngeschakeldA;
    },
    maakKlant,
    zorgSleutelkluisOpenVoorA,
    uploadBestand,
    sluit,
  };
}

function haalOmgeving(): Promise<AanvaardingOmgeving> {
  if (!omgevingBelofte) {
    omgevingBelofte = maakAanvaardingOmgeving();
  }
  return omgevingBelofte;
}

function zoekFysiekeBestanden(wortelMap: string): string[] {
  if (!existsSync(wortelMap)) return [];
  const uit: string[] = [];
  for (const e of readdirSync(wortelMap, { withFileTypes: true })) {
    const p = join(wortelMap, e.name);
    if (e.isDirectory()) {
      if (e.name.startsWith('.vnext-sessies')) continue;
      uit.push(...zoekFysiekeBestanden(p));
    } else if (e.isFile()) {
      uit.push(p);
    }
  }
  return uit;
}

function maakEenvoudigeTarGz(bestandsNaam: string, inhoud: Buffer): Buffer {
  const kop = Buffer.alloc(512, 0);
  kop.write(bestandsNaam, 0, Math.min(100, Buffer.byteLength(bestandsNaam)), 'utf8');
  kop.write('0000644\0', 100, 8, 'ascii');
  kop.write('0001000\0', 108, 8, 'ascii');
  kop.write('0001000\0', 116, 8, 'ascii');
  kop.write(`${inhoud.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
  kop.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`, 136, 12, 'ascii');
  kop.fill(0x20, 148, 156);
  kop[156] = '0'.charCodeAt(0);
  kop.write('ustar\0', 257, 6, 'ascii');
  kop.write('00', 263, 2, 'ascii');
  let som = 0;
  for (let i = 0; i < 512; i += 1) som += kop[i];
  kop.write(`${som.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  const rest = inhoud.length % 512 === 0 ? 0 : 512 - (inhoud.length % 512);
  const tarBuf = Buffer.concat([kop, inhoud, Buffer.alloc(rest, 0), Buffer.alloc(1024, 0)]);
  return Buffer.from(gzipSync(new Uint8Array(tarBuf)));
}

function maakSynthetischePkcs7Der(): Buffer {
  // OID 1.2.840.113549.1.7.2 (pkcs7-signedData): 06 09 2a 86 48 86 f7 0d 01 07 02
  const oidSignedData = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02]);
  const signerTekst = Buffer.from('Підписувач: Тестовий КНЕДП Дія Україна · 2026-12-01T10:00:00Z', 'utf8');
  const octet = Buffer.concat([Buffer.from([0x04, signerTekst.length]), signerTekst]);
  const binnen = Buffer.concat([oidSignedData, Buffer.from([0xa0, octet.length]), octet]);
  return Buffer.concat([Buffer.from([0x30, binnen.length]), binnen]);
}

function maakSynthetischeRawDng(): Buffer {
  // Мінімальний коректний заголовок TIFF із прямим порядком байтів ('II*\0'), полями Make (0x010f), Model (0x0110), ImageWidth (0x0100), ImageLength (0x0101) та вбудованим JPEG
  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
  const modelStr = Buffer.from('MijnRuimte CamRAW\0', 'ascii');
  const buf = Buffer.alloc(256 + jpeg.length, 0);
  buf.write('II', 0, 'ascii');
  buf.writeUInt16LE(42, 2);
  buf.writeUInt32LE(8, 4); // зміщення першого IFD = 8
  const aantalTags = 4;
  buf.writeUInt16LE(aantalTags, 8);
  let pos = 10;
  const schrijfTag = (tag: number, type: number, aantal: number, waardeOfOffset: number) => {
    buf.writeUInt16LE(tag, pos);
    buf.writeUInt16LE(type, pos + 2);
    buf.writeUInt32LE(aantal, pos + 4);
    buf.writeUInt32LE(waardeOfOffset, pos + 8);
    pos += 12;
  };
  schrijfTag(0x0100, 4, 1, 4000); // ImageWidth = 4000
  schrijfTag(0x0101, 4, 1, 3000); // ImageLength = 3000
  schrijfTag(0x0110, 2, modelStr.length, 120); // Model @ 120
  schrijfTag(0x8827, 3, 1, 400); // PhotographicSensitivity (ISO) = 400
  buf.writeUInt32LE(0, pos); // кінець ланцюжка IFD
  modelStr.copy(buf, 120);
  jpeg.copy(buf, 200);
  return buf;
}

// ============================================================================
// Група 1. Можливість #1: Спільні типізовані контракти та прапорець VLAG-001
// ============================================================================

toets('L1-001', 'Прапорець CLOUD_SLIMME_RUIMTE_VLAG оголошений у shared/cloud-slimme-model.ts і зареєстрований у shared/vlaggen.ts двома мовами', async () => {
  const slimme = await laadTsModule<Record<string, any>>('shared/cloud-slimme-model.ts');
  assert.equal(slimme.CLOUD_SLIMME_RUIMTE_VLAG, 'cloud-slimme-ruimte-v1');
  const vlagMod = await laadTsModule<{ VLAG_UITLEG: Record<string, any> }>('shared/vlaggen.ts');
  const uitleg = vlagMod.VLAG_UITLEG['cloud-slimme-ruimte-v1'] ?? VLAG_UITLEG['cloud-slimme-ruimte-v1'];
  assert.ok(uitleg, 'Прапорець cloud-slimme-ruimte-v1 відсутній у VLAG_UITLEG');
  const ukTekst = Array.isArray(uitleg.naam) ? uitleg.naam[0] : uitleg.uk;
  const nlTekst = Array.isArray(uitleg.naam) ? uitleg.naam[1] : uitleg.nl;
  assert.ok(typeof ukTekst === 'string' && ukTekst.trim().length > 5, 'Бракує українського опису прапорця у VLAG_UITLEG');
  assert.ok(typeof nlTekst === 'string' && nlTekst.trim().length > 5, 'Бракує нідерландського опису прапорця у VLAG_UITLEG');
});

toets('L1-002', 'Константи навігації визначають 11 основних розділів, 8 швидких фільтрів та 8 режимів відображення з підписами uk/nl', async () => {
  const slimme = await laadTsModule<Record<string, any>>('shared/cloud-slimme-model.ts');
  const bronTekst = eisBestand('shared/cloud-slimme-model.ts');

  const verwachteSecties = [
    'overview', 'files', 'inbox', 'workspaces', 'search',
    'assistant', 'accounts', 'automations', 'shared', 'activity', 'settings',
  ];
  const verwachteFilters = [
    'alle', 'favorieten', 'recent', 'archief',
    'inkomend', 'gedeeld', 'externe-diensten', 'prullenbak',
  ];
  const verwachteWeergaven = [
    'lijst', 'raster', 'galerij', 'op-datum',
    'op-categorie', 'op-zaak', 'op-bron', 'op-label',
  ];

  for (const s of verwachteSecties) {
    assert.ok(bronTekst.includes(`'${s}'`) || bronTekst.includes(`"${s}"`), `У shared/cloud-slimme-model.ts відсутній розділ '${s}'`);
  }
  for (const f of verwachteFilters) {
    assert.ok(bronTekst.includes(`'${f}'`) || bronTekst.includes(`"${f}"`), `У shared/cloud-slimme-model.ts відсутній швидкий фільтр '${f}'`);
  }
  for (const w of verwachteWeergaven) {
    assert.ok(bronTekst.includes(`'${w}'`) || bronTekst.includes(`"${w}"`), `У shared/cloud-slimme-model.ts відсутній режим відображення '${w}'`);
  }

  const waarden = Object.values(slimme);
  const heeftElf = waarden.some((v) => Array.isArray(v) && v.length === 11);
  const heeftAcht = waarden.filter((v) => Array.isArray(v) && v.length === 8).length >= 2;
  assert.ok(heeftElf, 'Очікується експортований перелік рівно з 11 основних розділів Cloud');
  assert.ok(heeftAcht, 'Очікуються експортовані переліки з 8 швидких фільтрів та 8 режимів відображення');
});

toets('L1-003', 'Контракт важливості (4 рівні) та 8 базових життєвих категорій із двомовними назвами й ознакою чутливості', async () => {
  const slimme = await laadTsModule<Record<string, any>>('shared/cloud-slimme-model.ts');
  const bronTekst = eisBestand('shared/cloud-slimme-model.ts');
  for (const b of ['dringend', 'belangrijk', 'aandacht', 'gewoon']) {
    assert.ok(bronTekst.includes(b), `Відсутній рівень важливості '${b}'`);
  }
  const catLijst = slimme.STANDAARD_CLOUD_CATEGORIEEN as Array<Record<string, any>> | undefined;
  assert.ok(Array.isArray(catLijst) && catLijst.length >= 8, 'STANDAARD_CLOUD_CATEGORIEEN має містити щонайменше 8 базових категорій');
  const verwachtIds = ['gezondheid', 'financien', 'overheid', 'wonen', 'auto', 'onderwijs', 'werk', 'persoonlijk'];
  for (const cid of verwachtIds) {
    const gevonden = catLijst.find((c) => (c.id || c.sleutel) === cid);
    assert.ok(gevonden, `Відсутня базова категорія '${cid}' у STANDAARD_CLOUD_CATEGORIEEN`);
    const ukNaam = gevonden.naam?.uk ?? gevonden.titel?.uk ?? gevonden.label?.uk ?? gevonden.uk;
    const nlNaam = gevonden.naam?.nl ?? gevonden.titel?.nl ?? gevonden.label?.nl ?? gevonden.nl;
    assert.ok(typeof ukNaam === 'string' && ukNaam.length >= 3, `Категорія '${cid}' не має української назви`);
    assert.ok(typeof nlNaam === 'string' && nlNaam.length >= 3, `Категорія '${cid}' не має нідерландської назви`);
  }
  for (const gevoeligId of ['gezondheid', 'financien', 'overheid']) {
    const gevondenCat: Record<string, any> | undefined = catLijst.find((x: Record<string, any>) => (x.id || x.sleutel) === gevoeligId);
    assert.equal(Boolean(gevondenCat?.gevoelig), true, `Категорія '${gevoeligId}' мусить мати ознаку чутливості gevoelig: true`);
  }
});

toets('L1-004', 'Класифікація форматів безпомилково розпізнає всі 12 родин форматів з §5 (включно з EPUB та 3D/CAD)', async () => {
  const vnextMod = await laadTsModule<{ cloudSoort: typeof cloudSoort }>('shared/cloud-vnext-model.ts');
  const fn = vnextMod.cloudSoort;
  const monsters: Array<[string, string]> = [
    ['application/pdf', 'рахунок.pdf'],
    ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'договір.docx'],
    ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'кошторис.xlsx'],
    ['text/csv', 'виписка.csv'],
    ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'огляд.pptx'],
    ['text/markdown', 'нотатка.md'],
    ['image/svg+xml', 'схема.svg'],
    ['image/x-adobe-dng', 'знімок.dng'],
    ['video/mp4', 'запис.mp4'],
    ['audio/mpeg', 'голос.mp3'],
    ['application/x-7z-compressed', 'пакет.7z'],
    ['application/json', 'налаштування.json'],
    ['text/typescript', 'модуль.ts'],
    ['application/epub+zip', 'книга.epub'],
    ['model/stl', 'деталь.stl'],
    ['image/vnd.dxf', 'креслення.dxf'],
  ];
  for (const [mime, naam] of monsters) {
    const soort = fn(mime, naam);
    assert.ok(typeof soort === 'string' && soort.length > 0, `Порожній рід для ${naam}`);
    if (naam.endsWith('.epub') || naam.endsWith('.stl') || naam.endsWith('.dxf') || naam.endsWith('.dng')) {
      assert.notEqual(soort, 'overig', `Формат ${naam} все ще класифікується як безликий 'overig' замість предметної родини`);
    }
  }
  const zoekFormatenTekst = eisBestand('shared/zoek-formaten.ts');
  assert.ok(zoekFormatenTekst.includes('epub'), 'shared/zoek-formaten.ts має підтримувати електронні книги .epub');
});

toets('L1-005', 'Єдиний каталог shared/cloud-externe-catalogus.ts містить 7 предметних груп та 8 полів стану на кожну службу без оманливих позначок', async () => {
  const catMod = await laadTsModule<Record<string, any>>('shared/cloud-externe-catalogus.ts');
  const waarden = Object.values(catMod);
  const groepenLijst = waarden.find(
    (v) => Array.isArray(v) && v.length === 7 && v.every((g) => g && typeof g === 'object'),
  ) as Array<Record<string, any>> | undefined;
  const dienstenLijst = waarden.find(
    (v) => Array.isArray(v) && v.length >= 25 && v.every((d) => d && typeof d === 'object' && ('groep' in d || 'groepId' in d)),
  ) as Array<Record<string, any>> | undefined;

  assert.ok(groepenLijst && groepenLijst.length === 7, 'Каталог зовнішніх служб повинен визначати рівно 7 предметних груп (§4)');
  assert.ok(dienstenLijst && dienstenLijst.length >= 25, 'Каталог зовнішніх служб повинен містити повний перелік служб ЄС, України та Бельгії');

  const gevondenGroepen = new Set(dienstenLijst.map((d) => String(d.groep || d.groepId)));
  assert.equal(gevondenGroepen.size, 7, 'Усі 7 груп мусять бути представлені у записах служб');

  for (const d of dienstenLijst) {
    const id = String(d.id || d.sleutel || '');
    assert.ok(id.length > 0, 'Кожна служба мусить мати ідентифікатор');
    const naamTweetalig = d.naamTweetalig ?? d.naam;
    assert.ok(naamTweetalig?.uk && naamTweetalig?.nl, `Служба '${id}' повинна мати двомовну назву { uk, nl }`);
    assert.ok(typeof (d.merk || d.merkSleutel) === 'string' && String(d.merk || d.merkSleutel).length > 0, `Служба '${id}' повинна мати ключ знака merk`);
    assert.ok(typeof (d.standaardStatus || d.stand || d.beschikbaarheid || d.status) === 'string', `Служба '${id}' повинна мати чесний стан доступності`);
    assert.ok(d.richting !== undefined, `Служба '${id}' повинна вказувати напрям обміну (richting)`);
    const werkt = d.watWerktNu ?? d.mogelijkheden;
    const grenzen = d.beperkingenEnEerlijkheid ?? d.beperkingen;
    assert.ok(werkt?.uk && werkt?.nl, `Служба '${id}' повинна мати двомовний опис реальних можливостей`);
    assert.ok(grenzen?.uk && grenzen?.nl, `Служба '${id}' повинна мати двомовний опис обмежень постачальника`);
    assert.ok(d.verbindingsWijze || d.controleWijze || d.verificatieWijze || d.verbindingWijze, `Служба '${id}' повинна описувати спосіб з'єднання`);
    assert.notEqual(d.gekoppeld, true, `Служба '${id}' у статичному каталозі не може бути типово позначена підключеною без перевірки сервера`);
    if ('gekoppeldStandaard' in d) {
      assert.equal(d.gekoppeldStandaard, false);
    }
  }
});

toets('L1-006', 'Спільні модулі shared/cloud-slimme-model.ts та shared/cloud-externe-catalogus.ts зберігають 100% чистоту межі клієнт-сервер', async () => {
  for (const pad of ['shared/cloud-slimme-model.ts', 'shared/cloud-externe-catalogus.ts']) {
    const inhoud = eisBestand(pad);
    assert.ok(!/from\s+['"](?:node:|fs|path|crypto|pg|http|net|child_process)/.test(inhoud), `Модуль ${pad} імпортує серверний пакет Node.js`);
    await build({
      entryPoints: [resolve(WORTEL, pad)],
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'esm',
      packages: 'external',
      logLevel: 'silent',
    });
  }
});

// ============================================================================
// Група 2. Можливість #2: Реляційна схема БД PostgreSQL з примусовим RLS
// ============================================================================

toets('L1-007', 'Нова міграція Cloud виконується на чистому кластері PostgreSQL 16 і створює всі цільові реляційні таблиці app.cloud_*', async () => {
  await haalOmgeving();
  const migBestanden = readdirSync(resolve(WORTEL, 'migrations')).filter((f) => /^03[4-9]\d_.*\.sql$/.test(f) && Number(f.slice(0, 4)) >= 349);
  assert.ok(migBestanden.length >= 1, 'У теці migrations/ ще не створено міграцію 0349+ для розумного простору Cloud');

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  const tabellenRes = await sys.query("SELECT tablename FROM pg_tables WHERE schemaname = 'app' AND tablename LIKE 'cloud_%'");
  const namen = new Set(tabellenRes.rows.map((r) => String(r.tablename)));

  const verplichteTabellen = [
    'cloud_bestanden_meta',
    'cloud_versies',
    'cloud_herkenning',
    'cloud_categorieen',
    'cloud_zaken',
    'cloud_zaak_koppelingen',
    'cloud_zaak_termijnen',
    'cloud_zaak_betalingen',
    'cloud_zaak_leden',
    'cloud_inkomend',
    'cloud_opmerkingen',
    'cloud_slimme_automatiseringen',
    'cloud_automatisering_runs',
    'cloud_sftp_koppelingen',
    'cloud_gebeurtenissen',
    'cloud_ruimte_instellingen',
  ];
  for (const t of verplichteTabellen) {
    assert.ok(namen.has(t), `Відсутня обов'язкова реляційна таблиця app.${t}`);
  }
});

toets('L1-008', 'Кожна нова реляційна таблиця app.cloud_* має ENABLE + FORCE ROW LEVEL SECURITY та стовпці (user_id, ruimte)', async () => {
  await haalOmgeving();
  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');

  const doelTabellen = [
    'cloud_bestanden_meta',
    'cloud_versies',
    'cloud_herkenning',
    'cloud_categorieen',
    'cloud_zaken',
    'cloud_zaak_koppelingen',
    'cloud_zaak_termijnen',
    'cloud_zaak_betalingen',
    'cloud_zaak_leden',
    'cloud_inkomend',
    'cloud_opmerkingen',
    'cloud_slimme_automatiseringen',
    'cloud_automatisering_runs',
    'cloud_sftp_koppelingen',
    'cloud_gebeurtenissen',
    'cloud_ruimte_instellingen',
  ];
  const rlsRes = await sys.query(
    `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app' AND c.relname = ANY($1::text[])`,
    [doelTabellen],
  );
  assert.equal(rlsRes.rows.length, doelTabellen.length, 'Не всі цільові таблиці app.cloud_* присутні у pg_class');

  for (const r of rlsRes.rows) {
    assert.equal(r.relrowsecurity, true, `Таблиця app.${r.relname} не має ENABLE ROW LEVEL SECURITY`);
    assert.equal(r.relforcerowsecurity, true, `Таблиця app.${r.relname} не має FORCE ROW LEVEL SECURITY`);

    const kolRes = await sys.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'app' AND table_name = $1`,
      [r.relname],
    );
    const kols = new Set(kolRes.rows.map((k) => String(k.column_name)));
    assert.ok(kols.has('user_id'), `Таблиця app.${r.relname} не містить стовпця user_id`);
    assert.ok(kols.has('ruimte'), `Таблиця app.${r.relname} не містить стовпця ruimte`);
  }
});

toets('L1-009', 'Сценарій migrations/rechten.sql надає ролі mijnruimte_app права DML на нові таблиці, а прапорець VLAG-001 вставляється вимкненим', async () => {
  await haalOmgeving();
  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');

  for (const tabel of ['cloud_bestanden_meta', 'cloud_herkenning', 'cloud_categorieen', 'cloud_inkomend', 'cloud_opmerkingen', 'cloud_gebeurtenissen']) {
    const p = await sys.query(
      `SELECT has_table_privilege('mijnruimte_app', $1, 'SELECT') AS sel,
              has_table_privilege('mijnruimte_app', $1, 'INSERT') AS ins,
              has_table_privilege('mijnruimte_app', $1, 'UPDATE') AS upd`,
      [`app.${tabel}`],
    );
    const rij = p.rows[0];
    assert.ok(rij?.sel && rij?.ins, `Роль mijnruimte_app не отримала прав DML на app.${tabel} у migrations/rechten.sql`);
  }

  const migBestanden = readdirSync(resolve(WORTEL, 'migrations')).filter((f) => /^03[4-9]\d_.*\.sql$/.test(f) && Number(f.slice(0, 4)) >= 349);
  const migTekst = migBestanden.map((f) => readFileSync(resolve(WORTEL, 'migrations', f), 'utf8')).join('\n');
  assert.ok(migTekst.includes('cloud-slimme-ruimte-v1'), 'Нова міграція має вставляти прапорець cloud-slimme-ruimte-v1');
  assert.ok(/ON\s+CONFLICT\s*\(\s*sleutel\s*\)\s*DO\s+NOTHING/i.test(migTekst), 'Вставка прапорця у міграції мусить мати ON CONFLICT (sleutel) DO NOTHING (VLAG-001)');

  const vlagRij = await sys.query("SELECT aan, standaard FROM app.feature_flags WHERE sleutel = 'cloud-slimme-ruimte-v1'");
  assert.equal(vlagRij.rowCount, 1, 'Прапорець cloud-slimme-ruimte-v1 відсутній у таблиці app.feature_flags');
  assert.equal(vlagRij.rows[0].aan, false, 'За правилом VLAG-001 новий прапорець у міграції мусить мати aan = false');
  assert.equal(vlagRij.rows[0].standaard, false, 'За правилом VLAG-001 новий прапорець у міграції мусить мати standaard = false');
});

toets('L1-010', 'Двостороння сумісність app.cloud_bestanden_meta та колекції cloud_items_v1 при завантаженні та читанні переліку', async () => {
  const omg = await haalOmgeving();
  const inhoud = Buffer.from('Перевірка двосторонньої сумісності реляційної таблиці та запису колекції', 'utf8');
  const up = await omg.uploadBestand(omg.klantZonderKluis, 'сумісність-l1-010.txt', 'text/plain', inhoud);
  assert.equal(up.status, 200, `Завантаження файла повернуло ${up.status}`);
  assert.ok(up.bestandId.length > 0);

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');

  const metaRij = await sys.query('SELECT id, user_id, ruimte FROM app.cloud_bestanden_meta WHERE id = $1', [up.bestandId]);
  assert.equal(metaRij.rowCount, 1, 'Завантажений файл мусить синхронно з’явитися у app.cloud_bestanden_meta');
  assert.equal(metaRij.rows[0].user_id, omg.klantZonderKluisId);

  const recRij = await sys.query("SELECT id FROM app.records WHERE tbl = 'cloud_items_v1' AND id = $1", [up.bestandId]);
  assert.equal(recRij.rowCount, 1, 'Завантажений файл мусить мати сумісний запис у cloud_items_v1');

  const oudId = `oud-item-l1010-${Date.now()}`;
  await sys.query(
    `INSERT INTO app.records (tbl, id, data) VALUES ('cloud_items_v1', $1, $2::jsonb)`,
    [
      oudId,
      JSON.stringify({
        ownerUserId: omg.klantZonderKluisId,
        ruimte: 'prive',
        kind: 'file',
        title: 'старий-запис-без-мета.txt',
        originalName: 'старий-запис-без-мета.txt',
        mimeType: 'text/plain',
        sizeBytes: 12,
        sha256: sha256Hex('старий-запис'),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    ],
  );

  const lijstRes = await omg.klantZonderKluis.cloudPost('/api/owner/cloud/vnext/bestanden', {});
  assert.equal(lijstRes.status, 200);
  const ids = new Set((lijstRes.data.bestanden || []).map((b: Record<string, unknown>) => String(b.id)));
  assert.ok(ids.has(up.bestandId), 'Новий файл присутній у списку bestanden');
  assert.ok(ids.has(oudId), 'Старий запис із cloud_items_v1 прозоро відображається у списку bestanden');
});

toets('L1-011', 'Перенесення технічного простору (overdragen) у LadeUitvoerder зберігає всі попередні версії файлів та записи app.cloud_*', async () => {
  await haalOmgeving();
  const rcaTekst = eisBestand('backend/ruimte-cloud-agenda.ts');
  assert.ok(rcaTekst.includes('versies'), 'LadeUitvoerder у backend/ruimte-cloud-agenda.ts має переносити масив історичних версій versies (CLD-SEC-006)');
  assert.ok(rcaTekst.includes('cloud_bestanden_meta'), 'LadeUitvoerder у backend/ruimte-cloud-agenda.ts має охоплювати нові таблиці app.cloud_*');
});

toets('L1-012', 'Усі 16 нових таблиць app.cloud_* покриті контрактом повного стирання облікового запису в shared/account-wissen.ts (dekking + wisOpdrachten)', async () => {
  await haalOmgeving();
  const wissenMod = await laadTsModule<{
    dekking: (tabel: string, kolommen: readonly string[]) => string;
    wisOpdrachten: (
      tabellen: ReadonlyArray<{ schema: string; tabel: string; kolommen: readonly string[] }>,
      userId: string,
    ) => Array<{ sql: string; params: readonly unknown[] }>;
  }>('shared/account-wissen.ts');
  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');

  const doelTabellen = [
    'cloud_categorieen',
    'cloud_zaken',
    'cloud_bestanden_meta',
    'cloud_versies',
    'cloud_herkenning',
    'cloud_zaak_koppelingen',
    'cloud_zaak_termijnen',
    'cloud_zaak_betalingen',
    'cloud_zaak_leden',
    'cloud_inkomend',
    'cloud_opmerkingen',
    'cloud_slimme_automatiseringen',
    'cloud_automatisering_runs',
    'cloud_sftp_koppelingen',
    'cloud_gebeurtenissen',
    'cloud_ruimte_instellingen',
  ];
  const tabelVormen: Array<{ schema: string; tabel: string; kolommen: string[] }> = [];
  for (const t of doelTabellen) {
    const kRes = await sys.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'app' AND table_name = $1 ORDER BY ordinal_position`,
      [t],
    );
    const kolommen = kRes.rows.map((r) => String(r.column_name));
    assert.ok(kolommen.length > 0, `Таблиця app.${t} відсутня в information_schema.columns`);
    assert.equal(wissenMod.dekking(t, kolommen), 'wissen', `Таблиця app.${t} не класифікується як 'wissen' у shared/account-wissen.ts`);
    tabelVormen.push({ schema: 'app', tabel: t, kolommen });
  }

  const opdrachten = wissenMod.wisOpdrachten(tabelVormen, 'proef-wis-gebruiker');
  for (const t of doelTabellen) {
    assert.ok(
      opdrachten.some(
        (o) =>
          (o.sql.includes(`DELETE FROM app.${t}`) || o.sql.includes(`DELETE FROM "app"."${t}"`)) &&
          o.params[0] === 'proef-wis-gebruiker',
      ),
      `wisOpdrachten не сформував команду DELETE для таблиці app.${t}`,
    );
  }
  assert.ok(
    opdrachten.some((o) => o.sql.includes('UPDATE app.cloud_zaak_leden') || o.sql.includes('UPDATE "app"."cloud_zaak_leden"')),
    'Відсутнє відв’язування lid_user_id у cloud_zaak_leden',
  );
  assert.ok(
    opdrachten.some((o) => o.sql.includes('UPDATE app.cloud_opmerkingen') || o.sql.includes('UPDATE "app"."cloud_opmerkingen"')),
    'Відсутнє відв’язування auteur_user_id у cloud_opmerkingen',
  );
});

// ============================================================================
// Група 3. Можливість #3: Потокове поблокове шифрування MRCF1 та sleutelkluis
// ============================================================================

toets('L1-013', 'Запис Cloud у SLEUTELKLUIS_REGISTER має stand: "dek" та зареєстрований перешифровувач Herversleutelaar', async () => {
  const skMod = await laadTsModule<{ SLEUTELKLUIS_REGISTER: typeof SLEUTELKLUIS_REGISTER }>('shared/sleutelkluis.ts');
  const reg = skMod.SLEUTELKLUIS_REGISTER || SLEUTELKLUIS_REGISTER;
  const cloudIngang = reg.find((r) => r.tabel.includes('cloud_items_v1') || r.tabel.includes('app.storage'));
  assert.ok(cloudIngang, 'Запис Cloud відсутній у SLEUTELKLUIS_REGISTER');
  assert.equal(cloudIngang.stand, 'dek', `Очікувався stand: 'dek' для Cloud у SLEUTELKLUIS_REGISTER, але отримано '${cloudIngang.stand}'`);
  eisBestand('backend/cloud-opslag-versleuteling.ts');
});

toets('L1-014', 'При відкритому sleutelkluis файл зберігається на диску у поблоковому форматі MRCF1 без відкритого тексту й точно розшифровується', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const geheimZin = 'ПРИВАТНИЙ_ТЕКСТ_ПЕРЕВІРКИ_MRCF1_8821_НЕ_ДЛЯ_ВІДКРИТОГО_ДИСКА';
  const inhoud = Buffer.from(`Документ під захистом ключа простору: ${geheimZin}\n`, 'utf8');
  const up = await omg.uploadBestand(omg.klantA, 'зашифрований-mrcf1.txt', 'text/plain', inhoud);
  assert.equal(up.status, 200, `Завантаження при відкритому сейфі: ${JSON.stringify(up.data)}`);

  const uploadsMap = String(process.env.UPLOADS_DIR);
  const paden = zoekFysiekeBestanden(uploadsMap);
  assert.ok(paden.length > 0, 'Фізичний файл мусить бути записаний у UPLOADS_DIR');

  let mrcfGevonden = false;
  for (const p of paden) {
    const ruwOpSchijf = readFileSync(p);
    assert.ok(!ruwOpSchijf.includes(Buffer.from(geheimZin, 'utf8')), `Відкритий текст документа виявлено прямо на диску у файлі ${p}!`);
    if (ruwOpSchijf.subarray(0, 5).toString('ascii') === 'MRCF1') {
      mrcfGevonden = true;
    }
  }
  assert.ok(mrcfGevonden, 'На диску не виявлено зашифрованого файла із сигнатурою заголовка MRCF1');

  const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(dl.status, 200);
  const terugBytes = Buffer.from(String(dl.data.data || ''), 'base64');
  assert.equal(sha256Hex(terugBytes), sha256Hex(inhoud));
  assert.equal(terugBytes.toString('utf8'), inhoud.toString('utf8'));
});

toets('L1-015', 'Багатоблоковий файл розміром 2,5 MiB (3 блоки MRCF1) завантажується і вивантажується з побайтовим збігом SHA-256', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const grootte = Math.floor(2.5 * 1024 * 1024);
  const buf = Buffer.alloc(grootte);
  for (let i = 0; i < grootte; i += 4096) {
    randomBytes(64).copy(buf, i, 0, Math.min(64, grootte - i));
  }
  const verwachtSha = sha256Hex(buf);

  const up = await omg.uploadBestand(omg.klantA, 'багатоблоковий-2_5мб.bin', 'application/octet-stream', buf);
  assert.equal(up.status, 200);
  assert.equal(up.data?.bestand?.sha256, verwachtSha);

  const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(dl.status, 200);
  const ontvangen = Buffer.from(String(dl.data.data || ''), 'base64');
  assert.equal(ontvangen.length, grootte);
  assert.equal(sha256Hex(ontvangen), verwachtSha);
});

toets('L1-016', 'Діапазонне читання leesDeel(offset, lengte) на межі між блоками 0 та 1 MRCF1 повертає точні байти зрізу', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const grootte = 2 * 1024 * 1024 + 131_072;
  const buf = Buffer.alloc(grootte);
  for (let i = 0; i < grootte; i += 1) {
    buf[i] = (i * 31 + 17) & 0xff;
  }
  const up = await omg.uploadBestand(omg.klantA, 'діапазон-mrcf1.bin', 'application/octet-stream', buf);
  assert.equal(up.status, 200);

  const offset = 1_048_500; // перетинає межу 1 MiB (1_048_576)
  const lengte = 2048;
  const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', {
    id: up.bestandId,
    offset,
    lengte,
  });
  assert.equal(dl.status, 200);
  const deel = Buffer.from(String(dl.data.data || ''), 'base64');
  assert.equal(deel.length, lengte);
  assert.deepEqual(deel, buf.subarray(offset, offset + lengte));
});

toets('L1-017', 'Зворотна сумісність при вимкненому сейфі (kluisStand === "uit"): завантаження та читання працюють під серверним конвертом', async () => {
  const omg = await haalOmgeving();
  const standRes = await omg.klantZonderKluis.cloudPost('/api/owner/sleutelkluis/stand');
  assert.equal(standRes.status, 200);
  assert.equal(standRes.data.stand, 'uit');

  const inhoud = Buffer.from('Дані користувача до увімкнення власного сейфа ключів', 'utf8');
  const up = await omg.uploadBestand(omg.klantZonderKluis, 'до-сейфа.txt', 'text/plain', inhoud);
  assert.equal(up.status, 200);

  const dl = await omg.klantZonderKluis.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(dl.status, 200);
  assert.equal(Buffer.from(String(dl.data.data || ''), 'base64').toString('utf8'), inhoud.toString('utf8'));
});

toets('L1-018', 'Перешифрування (Herversleutelaar) після ввімкнення sleutelkluis переводить наявні файли під dek1. зі збереженням sha256', async () => {
  const omg = await haalOmgeving();
  const klHerv = omg.maakKlant('herversleutel-klant', 25);
  const uid = await klHerv.aanmelden('sub-cloud002-herv', 'herversleutel@aanvaarding.test', 'cloud');
  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  await sys.query(
    `UPDATE app.records SET data = data || '{"status":"approved","role":"member","accessLevel":"full"}'::jsonb WHERE tbl = 'users' AND id = $1`,
    [uid],
  );

  const origineel = Buffer.from('Файл створений до ввімкнення сейфа для перевірки перешифрування під DEK', 'utf8');
  const upVoor = await omg.uploadBestand(klHerv, 'для-перешифрування.txt', 'text/plain', origineel);
  assert.equal(upVoor.status, 200);

  const pk = nieuwePasskey('es256');
  const rOpt = await klHerv.verzoek('id.tarasevych.com', '/api/owner/access/passkeys/registreren/opties', {
    service: 'identity',
    tabContext: klHerv.tab,
  });
  const rBewijs = registreer(pk, String(rOpt.data.publicKey.challenge), { rpId: 'tarasevych.com', origin: 'https://id.tarasevych.com' });
  await klHerv.verzoek('id.tarasevych.com', '/api/owner/access/passkeys/registreren', {
    service: 'identity',
    tabContext: klHerv.tab,
    uitdagingId: rOpt.data.uitdagingId,
    naam: 'Ключ перешифрування',
    ...rBewijs,
  });

  const doeSterk = async () => {
    const sOpt = await klHerv.verzoek('id.tarasevych.com', '/api/owner/access/stap-op/passkey/opties', {
      service: 'identity',
      tabContext: klHerv.tab,
    });
    const ass = bevestig(pk, String(sOpt.data.publicKey.challenge), { rpId: 'tarasevych.com', origin: 'https://id.tarasevych.com' });
    await klHerv.verzoek('id.tarasevych.com', '/api/owner/access/stap-op/passkey', {
      service: 'identity',
      tabContext: klHerv.tab,
      uitdagingId: sOpt.data.uitdagingId,
      assertie: ass,
    });
  };

  await doeSterk();
  const inRes = await klHerv.cloudPost('/api/owner/sleutelkluis/inschakelen');
  assert.equal(inRes.status, 200);

  await doeSterk();
  const hervRes = await klHerv.cloudPost('/api/owner/sleutelkluis/herversleutelen', {});
  assert.equal(hervRes.status, 200);

  const metaRij = await sys.query('SELECT * FROM app.cloud_bestanden_meta WHERE id = $1', [upVoor.bestandId]);
  assert.equal(metaRij.rowCount, 1);
  const metaJson = JSON.stringify(metaRij.rows[0]);
  assert.ok(metaJson.includes('dek1.'), 'Після herversleutelen конверт ключа файла в БД мусить мати префікс dek1.');

  const dlNa = await klHerv.cloudPost('/api/owner/cloud/vnext/download', { id: upVoor.bestandId });
  assert.equal(dlNa.status, 200);
  assert.equal(sha256Hex(Buffer.from(String(dlNa.data.data || ''), 'base64')), sha256Hex(origineel));
});

// ============================================================================
// Група 4. Можливість #4: Безпека файлів, архівів, кошика, RBAC та журнал подій
// ============================================================================

toets('L1-019', 'Справжні файли з дійсними початковими байтами формату (PDF, PNG, JPEG, ZIP/DOCX/EPUB) успішно проходять перевірку безпеки', async () => {
  const omg = await haalOmgeving();
  eisBestand('backend/cloud-beveiliging.ts');

  const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'latin1');
  const pngBuf = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex');
  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);
  const docxZip = Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'),
      'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:t>Привіт</w:t></w:p></w:body></w:document>'),
    }),
  );

  for (const [naam, mime, bytes] of [
    ['справжній.pdf', 'application/pdf', pdfBuf],
    ['справжній.png', 'image/png', pngBuf],
    ['справжній.jpg', 'image/jpeg', jpgBuf],
    ['справжній.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', docxZip],
  ] as const) {
    const r = await omg.uploadBestand(omg.klantA, naam, mime, bytes);
    assert.equal(r.status, 200, `Дійсний файл ${naam} не повинен блокуватися: ${JSON.stringify(r.data)}`);
  }
});

toets('L1-020', 'Доброякісні вебфайли та векторна графіка (.svg, .html, .css, .js, .ts, .xml) приймаються як неактивні байти без MIME_NIET_TOEGESTAAN', async () => {
  const omg = await haalOmgeving();
  const monsters: Array<[string, string, string]> = [
    ['піктограма.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/></svg>'],
    ['сторінка.html', 'text/html', '<!doctype html><html lang="uk"><body><h1>Чернетка</h1></body></html>'],
    ['стилі.css', 'text/css', '.kaart { border-radius: 8px; }'],
    ['логіка.js', 'application/javascript', 'export const сума = (a, b) => a + b;\n'],
    ['типи.ts', 'text/typescript', 'export interface Справа { id: string; }\n'],
    ['дані.xml', 'application/xml', '<?xml version="1.0" encoding="UTF-8"?><корінь><елемент>1</елемент></корінь>'],
  ];

  for (const [naam, mime, tekst] of monsters) {
    assert.notEqual(veiligUploadMime(mime, naam), 'text/html');
    const up = await omg.uploadBestand(omg.klantA, naam, mime, Buffer.from(tekst, 'utf8'));
    assert.equal(up.status, 200, `Доброякісний файл ${naam} (${mime}) був відхилений помилкою ${JSON.stringify(up.data)} (CLD-FMT-001)`);
    const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
    assert.equal(dl.status, 200);
    assert.notEqual(dl.data.mime, 'text/html', 'Сервер ніколи не повинен віддавати завантажений .html як активний text/html');
    assert.notEqual(dl.data.mime, 'application/javascript', 'Сервер ніколи не повинен віддавати .js як активний application/javascript');
    assert.notEqual(dl.data.mime, 'image/svg+xml', 'Сервер ніколи не повинен віддавати завантажений .svg як активний image/svg+xml');
    assert.equal(String(dl.koppen['x-content-type-options'] || '').toLowerCase(), 'nosniff');
  }
});

toets('L1-021', 'Доброякісні архіви .zip та .tar.gz проходять перевірку, зберігають 64-символьний sha256 і відкривають дерево вкладень', async () => {
  const omg = await haalOmgeving();
  const zipBuf = Buffer.from(
    zipSync({
      'документи/довідка.txt': strToU8('Зміст вкладеної довідки у ZIP'),
      'документи/таблиця.csv': strToU8('назва,сума\nОренда,850\n'),
    }),
  );
  const tarGzBuf = maakEenvoudigeTarGz('звіт/підсумок.txt', Buffer.from('Підсумок у TAR.GZ', 'utf8'));

  const upZip = await omg.uploadBestand(omg.klantA, 'добрий-пакет.zip', 'application/zip', zipBuf);
  assert.equal(upZip.status, 200);
  assert.match(String(upZip.data?.bestand?.sha256 || ''), /^[a-f0-9]{64}$/);

  const inhZip = await omg.klantA.cloudPost('/api/owner/cloud/vnext/archief', { actie: 'inhoud', id: upZip.bestandId });
  assert.equal(inhZip.status, 200);
  const zipIngangen = (inhZip.data.ingangen || inhZip.data.items || inhZip.data.bestanden) as Array<Record<string, any>> | undefined;
  assert.ok(Array.isArray(zipIngangen) && zipIngangen.filter((x) => !x.map).length === 2, 'Огляд .zip повинен повертати обидва файли у масиві ingangen');

  const upTar = await omg.uploadBestand(omg.klantA, 'добрий-архів.tar.gz', 'application/gzip', tarGzBuf);
  assert.equal(upTar.status, 200);
  assert.match(String(upTar.data?.bestand?.sha256 || ''), /^[a-f0-9]{64}$/);

  const inhTar = await omg.klantA.cloudPost('/api/owner/cloud/vnext/archief', { actie: 'inhoud', id: upTar.bestandId });
  assert.equal(inhTar.status, 200);
  const tarIngangen = (inhTar.data.ingangen || inhTar.data.items || inhTar.data.bestanden) as Array<Record<string, any>> | undefined;
  assert.ok(Array.isArray(tarIngangen) && tarIngangen.filter((x) => !x.map).length === 1, 'Огляд .tar.gz повинен повертати вкладений файл у масиві ingangen');
});

toets('L1-022', 'Життєвий цикл кошика й пошукового індексу: індексація → видалення у кошик (зникає з пошуку) → відновлення (повертається)', async () => {
  const omg = await haalOmgeving();
  const uniekWoord = `УнікальнийКлючКошика${Date.now()}`;
  const up = await omg.uploadBestand(
    omg.klantA,
    `перевірка-кошика-${uniekWoord}.txt`,
    'text/plain',
    Buffer.from(`Важливий документ із ключовим словом ${uniekWoord}`, 'utf8'),
  );
  assert.equal(up.status, 200);

  const zoek1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: uniekWoord });
  assert.equal(zoek1.status, 200, `Маршрут фасетного пошуку /zoeken ще не активний: ${zoek1.ruwTekst}`);
  const lijst1 = (zoek1.data.resultaten || zoek1.data.items || zoek1.data.bestanden || []) as Array<Record<string, any>>;
  assert.ok(lijst1.some((x) => String(x.id || x.bestandId) === up.bestandId), 'Новий файл мусить одразу знаходитися у пошуку');

  const verw = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'verwijder', id: up.bestandId });
  assert.equal(verw.status, 200);

  const zoekInPrullenbak = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: uniekWoord });
  assert.equal(zoekInPrullenbak.status, 200);
  const lijst2 = (zoekInPrullenbak.data.resultaten || zoekInPrullenbak.data.items || zoekInPrullenbak.data.bestanden || []) as Array<Record<string, any>>;
  assert.ok(!lijst2.some((x) => String(x.id || x.bestandId) === up.bestandId), 'Файл у кошику не повинен видаватися у пошуку (CLD-SEC-005)');

  const herst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'herstel', id: up.bestandId });
  assert.equal(herst.status, 200);

  const zoekNaHerstel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: uniekWoord });
  assert.equal(zoekNaHerstel.status, 200);
  const lijst3 = (zoekNaHerstel.data.resultaten || zoekNaHerstel.data.items || zoekNaHerstel.data.bestanden || []) as Array<Record<string, any>>;
  assert.ok(lijst3.some((x) => String(x.id || x.bestandId) === up.bestandId), 'Після відновлення з кошика файл мусить знову знаходитися у пошуку');
});

toets('L1-023', 'Змінювальні дії записуються до app.cloud_gebeurtenissen і мають двомовні назви [uk, nl] у shared/beheer-journaal.ts без "overig"', async () => {
  const omg = await haalOmgeving();
  eisBestand('backend/cloud-gebeurtenissen.ts');

  const up = await omg.uploadBestand(omg.klantA, 'подія-журналу.txt', 'text/plain', Buffer.from('Текст для перевірки журналу подій', 'utf8'));
  assert.equal(up.status, 200);
  const hernRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'hernoem', id: up.bestandId, naam: 'подія-журналу-перейменовано.txt' });
  assert.equal(hernRes.status, 200);

  const gebRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/gebeurtenissen', { actie: 'lijst' });
  assert.equal(gebRes.status, 200, `Маршрут /gebeurtenissen ще не реалізовано: ${gebRes.ruwTekst}`);
  const lijst = (gebRes.data.gebeurtenissen || gebRes.data.items || []) as Array<Record<string, any>>;
  assert.ok(lijst.length >= 2, 'У хронології подій мають бути зафіксовані операції завантаження та перейменування');

  const journaalMod = await laadTsModule<{
    ACTIE_LABELS: Record<string, [string, string]>;
    categorieVan: (code: string) => string;
  }>('shared/beheer-journaal.ts');
  const cloudCodes = Object.keys(journaalMod.ACTIE_LABELS).filter((k) => k.includes('cloud'));
  assert.ok(cloudCodes.length >= 5, 'У ACTIE_LABELS (shared/beheer-journaal.ts) мають бути зареєстровані коди дій Cloud');
  for (const code of cloudCodes) {
    const paar = journaalMod.ACTIE_LABELS[code];
    assert.ok(Array.isArray(paar) && paar[0].length > 2 && paar[1].length > 2, `Код ${code} не має повної пари [uk, nl]`);
    assert.notEqual(journaalMod.categorieVan(code), 'overig', `Код дії ${code} не може мати заборонену категорію 'overig'`);
  }
});

toets('L1-024', 'Підготовка спільного посилання (delen/voorbereiden) повертає gevoeligWaarschuwing: false для звичайного файла і true з профілем 7d для IBAN', async () => {
  const omg = await haalOmgeving();
  const gewoon = await omg.uploadBestand(omg.klantA, 'рецепт-пирога.txt', 'text/plain', Buffer.from('Борошно 300 г, яблука 4 шт, кориця.', 'utf8'));
  const financieel = await omg.uploadBestand(
    omg.klantA,
    'платіж-iban.txt',
    'text/plain',
    Buffer.from('Оплата медичного рахунку на IBAN BE68539007547034, сума EUR 95,00.', 'utf8'),
  );

  const v1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/delen/voorbereiden', {
    doelSoort: 'bestand',
    doelId: gewoon.bestandId,
  });
  assert.equal(v1.status, 200);
  assert.ok(v1.data.gevoeligWaarschuwing && typeof v1.data.gevoeligWaarschuwing === 'object', 'Відповідь delen/voorbereiden має містити поле gevoeligWaarschuwing');
  assert.equal(v1.data.gevoeligWaarschuwing.gevoelig, false);

  const v2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/delen/voorbereiden', {
    doelSoort: 'bestand',
    doelId: financieel.bestandId,
  });
  assert.equal(v2.status, 200);
  assert.equal(v2.data.gevoeligWaarschuwing?.gevoelig, true, 'Документ із дійсним рахунком IBAN мусить викликати gevoeligWaarschuwing.gevoelig === true');
  assert.deepEqual(v2.data.gevoeligWaarschuwing?.aanbevolenProfiel, {
    termijn: '7d',
    rechten: 'bekijken',
    wachtwoordAanbevolen: true,
  });
});

// ============================================================================
// Група 5. Можливість #5: Розумне розпізнавання UA/BE, категорії та 4 рівні важливості
// ============================================================================

toets('L1-025', 'Розпізнавання листа від бельгійської каси CM витягує суму EUR 148,50, IBAN BE68539007547034, дійсний код OGM, кінцевий строк і категорію "gezondheid"', async () => {
  const omg = await haalOmgeving();
  const vervalDatum = datumPlusDagen(3);
  const cmTekst = [
    'Christelijke Mutualiteit (CM) — Afrekening tegemoetkoming en opleg',
    'Documentnummer: CM-2026-88412',
    `Gelieve het bedrag van EUR 148,50 te betalen uiterlijk op ${vervalDatum}.`,
    'Rekeningnummer begunstigde (IBAN): BE68 5390 0754 7034',
    'Gestructureerde mededeling: +++090/9337/55493+++',
  ].join('\n');

  const up = await omg.uploadBestand(omg.klantA, 'cm-afrekening-2026.txt', 'text/plain', Buffer.from(cmTekst, 'utf8'));
  assert.equal(up.status, 200);

  const herk = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'analyseer',
    bestandId: up.bestandId,
  });
  assert.equal(herk.status, 200, `Маршрут /herkenning ще не реалізовано: ${herk.ruwTekst}`);
  const r = (herk.data.herkenning || herk.data.resultaat || herk.data) as Record<string, any>;
  assert.equal(r.taal, 'nl');
  assert.ok(String(r.instelling || '').toUpperCase().includes('CM'), `Очікувалась установа CM, отримано: ${r.instelling}`);
  assert.equal(r.bedragCenten, 14850);
  assert.equal(r.valuta, 'EUR');
  assert.equal(String(r.iban || '').replace(/\s+/g, ''), 'BE68539007547034');
  assert.equal(Boolean(r.ogmGeldig ?? r.gestructureerdeMededeling?.ogmGeldig), true);
  assert.equal(r.datums?.uitersteDatum, vervalDatum);
  assert.equal(r.categorieId, 'gezondheid');
  assert.equal(r.actieNodig, true);
});

toets('L1-026', 'Розпізнавання бельгійських банківських виписок CAMT.053 XML та CODA витягує IBAN BE, валюту EUR, суму в центах і категорію "financien"', async () => {
  const omg = await haalOmgeving();
  const camtXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02">',
    '  <BkToCstmrStmt><Stmt>',
    '    <Id>STMT-2026-011</Id>',
    '    <CreDtTm>2026-11-28T18:00:00Z</CreDtTm>',
    '    <Acct><Id><IBAN>BE68539007547034</IBAN></Id><Ccy>EUR</Ccy></Acct>',
    '    <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1250.75</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-28</Dt></Dt></Bal>',
    '    <Ntry><Amt Ccy="EUR">320.40</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-11-28</Dt></BookgDt></Ntry>',
    '  </Stmt></BkToCstmrStmt>',
    '</Document>',
  ].join('\n');

  const upCamt = await omg.uploadBestand(omg.klantA, 'uittreksel-camt053.xml', 'application/xml', Buffer.from(camtXml, 'utf8'));
  const hCamt = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: upCamt.bestandId });
  assert.equal(hCamt.status, 200);
  const rc = (hCamt.data.herkenning || hCamt.data.resultaat || hCamt.data) as Record<string, any>;
  assert.equal(String(rc.iban || '').replace(/\s+/g, ''), 'BE68539007547034');
  assert.equal(rc.valuta, 'EUR');
  assert.ok(typeof rc.bedragCenten === 'number' && rc.bedragCenten > 0);
  assert.equal(rc.categorieId, 'financien');

  const codaRegels = [
    // Запис 0 (заголовок, рівно 128 символів): дата 281126, банк 735, BIC KREDBEBB, версія '2' на поз. 128
    `0000028112673505        0000000001${'MIJN RUIMTE BEHEER'.padEnd(26, ' ')}${'KREDBEBB'.padEnd(11, ' ')}00403201185 00000${' '.repeat(16)}${' '.repeat(16)}${' '.repeat(7)}2`,
    // Запис 1 (вхідний залишок, рівно 128 символів): структура '2' (BE IBAN), виписка '001', IBAN (34) + 'EUR', знак '0', 1000,000 EUR
    `12001${'BE68539007547034'.padEnd(34, ' ')}EUR0000000001000000271126${'MIJN RUIMTE BEHEER'.padEnd(26, ' ')}${'ZICHTREKENING EUR'.padEnd(35, ' ')}001`,
    // Запис 21 (рух коштів, рівно 128 символів): поз. [10..30] банківський номер (21), [31] знак '0', [32..46] 250,500 EUR, [61] '1', [62..76] '101' + OGM 090933755493
    `2100010000${'000120261128000000001'}0000000000250500281126005000001${'101090933755493'.padEnd(53, ' ')}28112600100 0`,
    // Запис 8 (вихідний залишок, рівно 128 символів): виписка '001', IBAN (34) + 'EUR', знак '0', 1250,500 EUR
    `8001${'BE68539007547034'.padEnd(34, ' ')}EUR0000000001250500281126${' '.repeat(64)}0`,
    // Запис 9 (підсумок, рівно 128 символів): 3 записи, дебет 0, кредит 250,500 EUR, ознака останнього файла '2'
    `9${' '.repeat(15)}000003000000000000000000000000250500${' '.repeat(75)}2`,
  ];
  for (const r of codaRegels) {
    assert.equal(r.length, 128, `Кожен рядок стандарту Febelfin CODA 2.x мусить мати рівно 128 символів (отримано ${r.length})`);
  }
  const codaTekst = codaRegels.join('\n');
  const upCoda = await omg.uploadBestand(omg.klantA, 'uittreksel-2026.cod', 'text/plain', Buffer.from(codaTekst, 'utf8'));
  assert.equal(upCoda.status, 200);
  const hCoda = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: upCoda.bestandId });
  assert.equal(hCoda.status, 200);
  const rd = (hCoda.data.herkenning || hCoda.data.resultaat || hCoda.data) as Record<string, any>;
  assert.equal(rd.valuta, 'EUR');
  assert.equal(rd.categorieId, 'financien');
});

toets('L1-027', 'Розпізнавання українського рахунку-фактури витягує мову uk, валюту UAH, суму 425000 копійок, IBAN UA та ЄДРПОУ', async () => {
  const omg = await haalOmgeving();
  const uiterste = datumPlusDagen(7);
  const uaTekst = [
    'РАХУНОК-ФАКТУРА № Р-2026/419 від 2026-11-30',
    'Постачальник: АТ «Укрпошта», код ЄДРПОУ 21560045',
    'Отримувач платежу IBAN: UA213223130000026007233566001',
    'Сума до сплати: 4 250,00 грн (UAH)',
    `Кінцевий строк оплати: ${uiterste}`,
  ].join('\n');
  const up = await omg.uploadBestand(omg.klantA, 'рахунок-укр-419.txt', 'text/plain', Buffer.from(uaTekst, 'utf8'));
  const h = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(h.status, 200);
  const r = (h.data.herkenning || h.data.resultaat || h.data) as Record<string, any>;
  assert.equal(r.taal, 'uk');
  assert.equal(r.valuta, 'UAH');
  assert.equal(r.bedragCenten, 425000);
  assert.equal(String(r.iban || '').replace(/\s+/g, ''), 'UA213223130000026007233566001');
  assert.ok(['financien', 'overheid'].includes(String(r.categorieId)));
});

toets('L1-028', 'Розпізнавання контейнера українського електронного підпису КЕП .p7s (ASN.1 CMS pkcs7-signedData) визначає вид документа і категорію "overheid"', async () => {
  const omg = await haalOmgeving();
  const p7sBuf = maakSynthetischePkcs7Der();
  const up = await omg.uploadBestand(omg.klantA, 'довідка-дія.pdf.p7s', 'application/pkcs7-signature', p7sBuf);
  assert.equal(up.status, 200);

  const h = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(h.status, 200);
  const r = (h.data.herkenning || h.data.resultaat || h.data) as Record<string, any>;
  assert.equal(r.categorieId, 'overheid');
  assert.ok(String(r.documentSoort || '').length > 0);
});

toets('L1-029', 'Чотири рівні важливості (dringend, belangrijk, aandacht, gewoon) призначаються за реальними ознаками і супроводжуються двомовними belangRedenen', async () => {
  const omg = await haalOmgeving();
  const gevallen: Array<[string, string, string]> = [
    ['терміновий.txt', `Рахунок на сплату EUR 210,00. Кінцевий строк оплати: ${datumPlusDagen(2)}. IBAN BE68539007547034`, 'dringend'],
    ['важливий.txt', `Повідомлення податкової служби FOD Financiën про розрахунок EUR 640,00. Сплатити до ${datumPlusDagen(14)}.`, 'belangrijk'],
    ['до-уваги.txt', 'Проєкт договору про надання консультаційних послуг на новий рік для ознайомлення сторін.', 'aandacht'],
    ['звичайний.txt', 'Список покупок вихідного дня: кава, вівсяне молоко, яблука.', 'gewoon'],
  ];

  for (const [naam, tekst, verwachtNiveau] of gevallen) {
    const up = await omg.uploadBestand(omg.klantA, naam, 'text/plain', Buffer.from(tekst, 'utf8'));
    const h = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
    assert.equal(h.status, 200);
    const r = (h.data.herkenning || h.data.resultaat || h.data) as Record<string, any>;
    assert.equal(r.belangrijkheid, verwachtNiveau, `Для файла ${naam} очікувався рівень '${verwachtNiveau}', але отримано '${r.belangrijkheid}'`);
    assert.ok(Array.isArray(r.belangRedenen) && r.belangRedenen.length >= 1, `Рівень '${verwachtNiveau}' повинен мати непорожній масив belangRedenen`);
    assert.ok(r.belangRedenen[0]?.uitleg?.uk && r.belangRedenen[0]?.uitleg?.nl, 'Кожна причина важливості мусить мати пояснення uk та nl');
  }
});

toets('L1-030', 'Виявлення повторів (duplicaatVanId) при завантаженні другого примірника того самого документа', async () => {
  const omg = await haalOmgeving();
  const inhoud = Buffer.from(`Квитанція про оплату № КВ-${Date.now()} на суму 920,00 грн`, 'utf8');
  const up1 = await omg.uploadBestand(omg.klantA, 'квитанція-оригінал.txt', 'text/plain', inhoud);
  assert.equal(up1.status, 200);
  const h1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up1.bestandId });
  assert.equal(h1.status, 200);

  const up2 = await omg.uploadBestand(omg.klantA, 'квитанція-копія.txt', 'text/plain', inhoud);
  const h2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up2.bestandId });
  assert.equal(h2.status, 200);
  const r2 = (h2.data.herkenning || h2.data.resultaat || h2.data) as Record<string, any>;
  assert.equal(r2.duplicaatVanId, up1.bestandId, 'Розпізнавач мусить вказати duplicaatVanId на перший файл з тим самим вмістом');
});

toets('L1-031', 'Розумна пропозиція сортування (voorstel → bevestig / wijs-af / wijzig) не переміщує файл без підтвердження людини', async () => {
  const omg = await haalOmgeving();
  const mapRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Медичні документи', ouderId: null });
  assert.equal(mapRes.status, 200);
  const doelMapId = String(mapRes.data.map.id);

  const up = await omg.uploadBestand(
    omg.klantA,
    'лист-лікарня.txt',
    'text/plain',
    Buffer.from('Christelijke Mutualiteit (CM) — медичне відшкодування EUR 45,00', 'utf8'),
  );
  const h = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(h.status, 200);
  const r = (h.data.herkenning || h.data.resultaat || h.data) as Record<string, any>;
  assert.equal(r.stand, 'voorstel', 'До рішення людини розпізнавання має перебувати у стані voorstel');

  const wijzig = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'wijzig',
    bestandId: up.bestandId,
    voorgesteldeMapId: doelMapId,
    titelVoorstel: 'Відшкодування CM листопад',
  });
  assert.equal(wijzig.status, 200);

  const bev = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'bevestig',
    bestandId: up.bestandId,
    mapId: doelMapId,
  });
  assert.equal(bev.status, 200);
  const rBev = (bev.data.herkenning || bev.data.resultaat || bev.data) as Record<string, any>;
  assert.equal(rBev.stand, 'bevestigd');

  const up2 = await omg.uploadBestand(omg.klantA, 'лист-відхилення.txt', 'text/plain', Buffer.from('Довідка CM про страхування', 'utf8'));
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up2.bestandId });
  const afw = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'wijs-af', bestandId: up2.bestandId });
  assert.equal(afw.status, 200);
  const rAfw = (afw.data.herkenning || afw.data.resultaat || afw.data) as Record<string, any>;
  assert.equal(rAfw.stand, 'afgewezen');
});

toets('L1-032', 'Змінні життєві категорії: список 8 базових + створення власної двомовної категорії, прив’язка та безпечне видалення', async () => {
  const omg = await haalOmgeving();
  const lijst1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'categorieen-lijst' });
  assert.equal(lijst1.status, 200);
  assert.ok(Array.isArray(lijst1.data.categorieen) && lijst1.data.categorieen.length >= 8);

  const bewaar = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'categorie-bewaar',
    naam: { uk: 'Сімейний архів', nl: 'Familiearchief' },
    naamUk: 'Сімейний архів',
    naamNl: 'Familiearchief',
    kleur: 'var(--ok)',
    kleurToken: 'var(--ok)',
    icoon: 'folder',
    gevoelig: false,
  });
  assert.equal(bewaar.status, 200);
  const eigenCatId = String(bewaar.data.categorie?.id || bewaar.data.id || '');
  assert.ok(eigenCatId.length > 0);

  const up = await omg.uploadBestand(omg.klantA, 'сімейне-фото-опис.txt', 'text/plain', Buffer.from('Спогади літа', 'utf8'));
  assert.equal(up.status, 200);
  const wijzCat = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'wijzig',
    bestandId: up.bestandId,
    categorieId: eigenCatId,
  });
  assert.equal(wijzCat.status, 200);

  const verw = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'categorie-verwijder',
    id: eigenCatId,
  });
  assert.equal(verw.status, 200);

  const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(dl.status, 200, 'Після видалення власної категорії сам файл мусить залишатися цілим і доступним');
});

// ============================================================================
// Група 6. Можливість #6: Серверна підсистема Справ (Zaken / Dossiers)
// ============================================================================

toets('L1-033', 'Створення Справи через POST /api/owner/cloud/vnext/zaken повертає активну Справу і зберігає сумісність із cloud_workspaces_v1', async () => {
  const omg = await haalOmgeving();
  const res = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Медичне страхування CM 2026',
    beschrijving: 'Усі рахунки, виплати та листування зі страховою касою',
    categorieId: 'gezondheid',
    belangrijkheid: 'belangrijk',
  });
  assert.equal(res.status, 200, `Маршрут /zaken ще не реалізовано: ${res.ruwTekst}`);
  const zaak = (res.data.zaak || res.data) as Record<string, any>;
  assert.ok(zaak.id, 'Створена Справа мусить мати ідентифікатор');
  assert.equal(zaak.status, 'actief');
  assert.equal(zaak.categorieId, 'gezondheid');

  const ov = await omg.klantA.cloudPost('/api/owner/cloud/vnext/overzicht', {});
  assert.equal(ov.status, 200);
  const wsIds = new Set((ov.data.workspaces || []).map((w: Record<string, any>) => String(w.id)));
  const zkIds = new Set((ov.data.zaken || []).map((z: Record<string, any>) => String(z.id)));
  assert.ok(zkIds.has(String(zaak.id)) || wsIds.has(String(zaak.id)), 'Нова Справа мусить відображатися у zaken та підтримувати сумісність з workspaces');
});

toets('L1-034', 'Прив’язка та відв’язка різнорідних об’єктів екосистеми до Справи (файл, лист, подія, завдання, GitHub, зовнішнє джерело)', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Справа інтеграційних зв’язків',
    categorieId: 'werk',
  });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const up = await omg.uploadBestand(omg.klantA, 'документ-справи.txt', 'text/plain', Buffer.from('Вміст документа справи', 'utf8'));

  const soorten: Array<[string, string]> = [
    ['cloud_bestand', up.bestandId],
    ['mail_bericht', 'mail-msg-001'],
    ['agenda_afspraak', 'agenda-ev-001'],
    ['bord_taak', 'taak-bord-001'],
    ['github_item', 'Tarasevych/hub#42'],
    ['externe_bron', 'https://cm.be/mijn-dossier'],
  ];

  for (const [soort, refId] of soorten) {
    const k = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
      actie: 'koppel',
      zaakId,
      soort,
      bronSoort: soort,
      doelId: refId,
      bronId: refId,
      titel: `Зв’язок ${soort}`,
      label: `Зв’язок ${soort}`,
    });
    assert.equal(k.status, 200, `Не вдалося прив’язати ${soort}: ${k.ruwTekst}`);
  }

  const det = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.equal(det.status, 200);
  const koppelingen = ((det.data.zaak || det.data).koppelingen || []) as Array<Record<string, any>>;
  assert.ok(koppelingen.length >= 6, `Очікувалося >= 6 прив’язаних об’єктів у Справі, отримано ${koppelingen.length}`);

  const ontk = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'ontkoppel',
    zaakId,
    soort: 'externe_bron',
    bronSoort: 'externe_bron',
    doelId: 'https://cm.be/mijn-dossier',
    bronId: 'https://cm.be/mijn-dossier',
  });
  assert.equal(ontk.status, 200);
});

toets('L1-035', 'Строки та платежі у Справі: збереження кінцевого строку, відмітка виконання та облік рахунку з IBAN і OGM', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Житло та комунальні платежі',
    categorieId: 'wonen',
  });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const termijnDatum = datumPlusDagen(2);

  const tRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'termijn-bewaar',
    zaakId,
    titel: 'Подати показники лічильника',
    datum: termijnDatum,
    op: termijnDatum,
  });
  assert.equal(tRes.status, 200);
  const termijnId = String(tRes.data.termijn?.id || tRes.data.id || '');
  assert.ok(termijnId.length > 0);

  const bRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'betaling-bewaar',
    zaakId,
    begunstigde: 'Luminus / Електропостачання',
    titel: 'Рахунок за електроенергію',
    bedragCenten: 9420,
    valuta: 'EUR',
    iban: 'BE68539007547034',
    gestructureerdeMededeling: '+++090/9337/55493+++',
    uitersteDatum: datumPlusDagen(5),
    status: 'open',
  });
  assert.equal(bRes.status, 200);

  const afv = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'termijn-afvinken',
    zaakId,
    termijnId,
    afgevinkt: true,
  });
  assert.equal(afv.status, 200);
});

toets('L1-036', 'Створення нагадування у Календарі (onze-agenda) зі строку Справи без дублювання при повторному виклику', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Податкова декларація 2026',
    categorieId: 'overheid',
  });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const datum = datumPlusDagen(10);

  const tRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'termijn-bewaar',
    zaakId,
    titel: 'Подати декларацію MyMinfin',
    datum,
    op: datum,
  });
  assert.equal(tRes.status, 200);
  const termijnId = String(tRes.data.termijn?.id || tRes.data.id || '');
  assert.ok(termijnId.length > 0, 'Збережений строк Справи мусить мати непорожній termijnId');

  const ag1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'maak-agenda-herinnering',
    zaakId,
    termijnId,
    datum,
    op: datum,
    titel: 'Нагадування: Подати декларацію MyMinfin',
  });
  assert.equal(ag1.status, 200);

  const ag2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'maak-agenda-herinnering',
    zaakId,
    termijnId,
    datum,
    op: datum,
    titel: 'Нагадування: Подати декларацію MyMinfin',
  });
  assert.equal(ag2.status, 200);

  const leesAgendaId = (d: Record<string, any>): string =>
    String(
      d.agendaAfspraakId ||
        d.afspraakId ||
        d.agendaEventId ||
        d.termijn?.agendaAfspraakId ||
        d.herinnering?.id ||
        d.id ||
        '',
    ).trim();
  const id1 = leesAgendaId(ag1.data);
  const id2 = leesAgendaId(ag2.data);
  assert.ok(id1.length > 0, `Відповідь maak-agenda-herinnering не повернула ідентифікатора події календаря: ${ag1.ruwTekst}`);
  assert.equal(id1, id2, 'Повторний виклик на той самий строк не повинен плодити дублікатів у календарі');
});

toets('L1-037', 'Збереження нотатки та перевіреного підсумку ШІ з масивом джерел (bronnen) у картці Справи', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Справа з нотатками та підсумком ШІ',
    categorieId: 'werk',
  });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const up = await omg.uploadBestand(omg.klantA, 'джерело-підсумку.txt', 'text/plain', Buffer.from('Ключові умови контракту: оплата протягом 14 діб.', 'utf8'));

  const nRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'notitie-bewaar',
    zaakId,
    tekst: 'Узгодити графік постачання з бухгалтерією.',
  });
  assert.equal(nRes.status, 200);

  const aiRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'ai-samenvatting-bewaar',
    zaakId,
    tekst: 'Справа містить умови контракту з 14-денним строком оплати.',
    bronnen: [{ bronId: up.bestandId, bronSoort: 'bestand', naam: 'джерело-підсумку.txt' }],
  });
  assert.equal(aiRes.status, 200);

  const det = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.equal(det.status, 200);
  const z = (det.data.zaak || det.data) as Record<string, any>;
  assert.ok(Array.isArray(z.notities) && z.notities.length >= 1);
  assert.ok(z.aiSamenvatting && Array.isArray(z.aiSamenvatting.bronnen) && z.aiSamenvatting.bronnen.length === 1);
});

toets('L1-038', 'Учасники Справи з ролями (eigenaar, bewerker, lezer), редагування та архівування із записом у хронологію подій', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Спільна сімейна справа',
    categorieId: 'persoonlijk',
  });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const lidRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'lid-bewaar',
    zaakId,
    email: 'lid-open@aanvaarding.test',
    rol: 'lezer',
  });
  assert.equal(lidRes.status, 200);

  const lidWeg = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'lid-verwijder',
    zaakId,
    email: 'lid-open@aanvaarding.test',
  });
  assert.equal(lidWeg.status, 200);

  const arch = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'archiveer',
    id: zaakId,
    zaakId,
  });
  assert.equal(arch.status, 200);

  const det = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.equal(det.status, 200);
  const z = (det.data.zaak || det.data) as Record<string, any>;
  assert.equal(z.status, 'gearchiveerd');
  assert.ok(Array.isArray(z.gebeurtenissen) && z.gebeurtenissen.length >= 2);
});

// ============================================================================
// Група 7. Можливість #7: Серверний Центр вхідних та верстат редагування/архівів/медіа
// ============================================================================

toets('L1-039', 'Багатоджерельне наповнення Центру вхідних матеріалів (завантаження, пошта, GitHub, пристрій) у пріоритизовану чергу', async () => {
  const omg = await haalOmgeving();
  await omg.uploadBestand(omg.klantA, 'вхідний-завантаження.txt', 'text/plain', Buffer.from('Рахунок EUR 80,00 до сплати', 'utf8'));

  const mRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-mail',
    onderwerp: 'Вкладення з пошти від CM',
    afzender: 'info@cm.be',
    naam: 'лист-вкладення.txt',
    mime: 'text/plain',
    data: Buffer.from('Повідомлення страхової каси з пошти', 'utf8').toString('base64'),
  });
  assert.equal(mRes.status, 200, `Маршрут /inkomend ще не реалізовано: ${mRes.ruwTekst}`);

  const ghRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-github',
    repo: 'Tarasevych/hub',
    pad: 'docs/СПЕЦИФІКАЦІЯ.uk.md',
    naam: 'СПЕЦИФІКАЦІЯ.uk.md',
    mime: 'text/markdown',
    data: Buffer.from('# Специфікація з GitHub\n', 'utf8').toString('base64'),
  });
  assert.equal(ghRes.status, 200);

  const apRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-apparaat',
    apparaatNaam: 'Телефон власника',
    naam: 'скан-чека.txt',
    mime: 'text/plain',
    data: Buffer.from('Чек з камери телефона 420 грн', 'utf8').toString('base64'),
  });
  assert.equal(apRes.status, 200);

  const lijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'lijst' });
  assert.equal(lijst.status, 200);
  const items = (lijst.data.items || lijst.data.inkomend || []) as Array<Record<string, any>>;
  assert.ok(items.length >= 3, 'У черзі Центру вхідних мають зібратися надходження з усіх джерел');
});

toets('L1-040', 'Швидкі дії Центру вхідних (частина 1): plaats-in-zaak, bewaar-in-map, maak-taak, maak-herinnering', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Справа для вхідних', categorieId: 'financien' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const mRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Папка вхідних', ouderId: null });
  const mapId = String(mRes.data.map.id);

  const maakInkomend = async (naam: string) => {
    const r = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
      actie: 'uit-apparaat',
      naam,
      mime: 'text/plain',
      data: Buffer.from(`Матеріал ${naam}`, 'utf8').toString('base64'),
    });
    assert.equal(r.status, 200);
    return String(r.data.item?.id || r.data.id || r.data.bestandId);
  };

  const id1 = await maakInkomend('вхід-у-справу.txt');
  const r1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'plaats-in-zaak', id: id1, zaakId });
  assert.equal(r1.status, 200);

  const id2 = await maakInkomend('вхід-у-папку.txt');
  const r2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'bewaar-in-map', id: id2, mapId });
  assert.equal(r2.status, 200);

  const id3 = await maakInkomend('вхід-завдання.txt');
  const r3 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'maak-taak', id: id3, titel: 'Опрацювати рахунок' });
  assert.equal(r3.status, 200);

  const id4 = await maakInkomend('вхід-нагадування.txt');
  const r4 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'maak-herinnering', id: id4, datum: datumPlusDagen(5), titel: 'Перевірити оплату' });
  assert.equal(r4.status, 200);
});

toets('L1-041', 'Швидкі дії Центру вхідних (частина 2): maak-mail-concept (лише чернетка!), voeg-samen, stel-uit, archiveer', async () => {
  const omg = await haalOmgeving();
  const maakInkomend = async (naam: string) => {
    const r = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
      actie: 'uit-mail',
      onderwerp: `Лист ${naam}`,
      afzender: 'dienst@voorbeeld.test',
      naam,
      mime: 'text/plain',
      data: Buffer.from(`Вміст ${naam}`, 'utf8').toString('base64'),
    });
    assert.equal(r.status, 200);
    return String(r.data.item?.id || r.data.id || r.data.bestandId);
  };

  const idMail = await maakInkomend('відповідь-чернетка.txt');
  const rMail = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'maak-mail-concept',
    id: idMail,
    aan: 'dienst@voorbeeld.test',
    onderwerp: 'Re: Уточнення за документом',
    tekst: 'Доброго дня! Надсилаю уточнення.',
  });
  assert.equal(rMail.status, 200);
  assert.notEqual(rMail.data.verzonden, true, 'Дія maak-mail-concept ніколи не повинна автоматично надсилати лист!');

  const idSamen1 = await maakInkomend('сторінка-1.txt');
  const idSamen2 = await maakInkomend('сторінка-2.txt');
  const rSamen = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'voeg-samen',
    ids: [idSamen1, idSamen2],
    titel: 'Об’єднаний пакет вхідних',
  });
  assert.equal(rSamen.status, 200);

  const idUitstel = await maakInkomend('відкласти.txt');
  const uitstelDatum = datumPlusDagen(4);
  const rUitstel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'stel-uit',
    id: idUitstel,
    uitgesteldTot: uitstelDatum,
    totDatum: uitstelDatum,
  });
  assert.equal(rUitstel.status, 200);

  const idArch = await maakInkomend('архівувати.txt');
  const rArch = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'archiveer', id: idArch });
  assert.equal(rArch.status, 200);
});

toets('L1-042', 'Автозбереження чернеток (concept-bewaar / concept-verwerp) та збереження нової версії у MRCF1 через /bewerken (opslaan)', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const startInhoud = Buffer.from('# Початкова версія документа\nРядок 1\n', 'utf8');
  const up = await omg.uploadBestand(omg.klantA, 'редагування-чернетка.md', 'text/markdown', startInhoud);
  assert.equal(up.status, 200);
  const startSha = sha256Hex(startInhoud);

  const conceptTekst = '# Чернетка автозбереження\nПроміжна правка\n';
  const cBew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'concept-bewaar',
    bestandId: up.bestandId,
    basisSha256: startSha,
    inhoudTekst: conceptTekst,
    data: Buffer.from(conceptTekst, 'utf8').toString('base64'),
  });
  assert.equal(cBew.status, 200, `Маршрут /bewerken ще не реалізовано: ${cBew.ruwTekst}`);

  const dlOrig = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(Buffer.from(String(dlOrig.data.data || ''), 'base64').toString('utf8'), startInhoud.toString('utf8'), 'Чернетка не повинна перезаписувати основний файл');

  const leesRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'lees', bestandId: up.bestandId });
  assert.equal(leesRes.status, 200);
  assert.ok(leesRes.data.concept, 'Дія lees мусить повертати наявну чернетку автозбереження');

  const nieuweInhoud = Buffer.from('# Затверджена версія 2\nУзгоджений фінальний текст\n', 'utf8');
  const opsl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'opslaan',
    bestandId: up.bestandId,
    verwachteSha256: startSha,
    data: nieuweInhoud.toString('base64'),
  });
  assert.equal(opsl.status, 200);

  const versiesRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/versies', { id: up.bestandId });
  assert.equal(versiesRes.status, 200);
  assert.ok(Array.isArray(versiesRes.data.versies) && versiesRes.data.versies.length >= 1, 'Попередня версія мусить зберегтися в історії версій');

  const cBew2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'concept-bewaar',
    bestandId: up.bestandId,
    basisSha256: sha256Hex(nieuweInhoud),
    inhoudTekst: 'Тимчасова',
    data: Buffer.from('Тимчасова', 'utf8').toString('base64'),
  });
  assert.equal(cBew2.status, 200);
  const verw = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'concept-verwerp', bestandId: up.bestandId });
  assert.equal(verw.status, 200);
});

toets('L1-043', 'Явна заміна версії файла з іншою назвою (vervangId) та посторінкові й рядкові коментарі у /bewerken', async () => {
  const omg = await haalOmgeving();
  const v1 = await omg.uploadBestand(omg.klantA, 'договір-чернетка.txt', 'text/plain', Buffer.from('Версія 1', 'utf8'));
  assert.equal(v1.status, 200);

  const v2 = await omg.uploadBestand(
    omg.klantA,
    'договір-підписаний-фінал.txt',
    'text/plain',
    Buffer.from('Версія 2 з оновленою назвою файла', 'utf8'),
    { vervangId: v1.bestandId },
  );
  assert.equal(v2.status, 200);
  assert.equal(v2.bestandId, v1.bestandId, 'При передачі vervangId оновлення повинно замінювати версію наявного файла, а не створювати дублікат');

  const opm1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'opmerking-bewaar',
    bestandId: v1.bestandId,
    anker: { soort: 'pagina', pagina: 2 },
    pagina: 2,
    tekst: 'Перевірити реквізити на другій сторінці.',
  });
  assert.equal(opm1.status, 200);
  const opmId = String(opm1.data.opmerking?.id || opm1.data.id || '');

  const opm2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'opmerking-bewaar',
    bestandId: v1.bestandId,
    anker: { soort: 'regels', vanRegel: 14, totRegel: 14 },
    regel: 14,
    tekst: 'Уточнити формулювання у рядку 14.',
  });
  assert.equal(opm2.status, 200);

  const lijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'opmerkingen-lijst', bestandId: v1.bestandId });
  assert.equal(lijst.status, 200);
  assert.ok(Array.isArray(lijst.data.opmerkingen) && lijst.data.opmerkingen.length >= 2);

  const opl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'opmerking-oplossen', bestandId: v1.bestandId, id: opmId, opgelost: true });
  assert.equal(opl.status, 200);

  const weg = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'opmerking-verwijder', bestandId: v1.bestandId, id: opmId });
  assert.equal(weg.status, 200);
});

toets('L1-044', 'Створення архіву .zip на сервері з вибраних файлів (inpakken) та огляд заголовка .7z (zevenzip-info)', async () => {
  const omg = await haalOmgeving();
  const f1 = await omg.uploadBestand(omg.klantA, 'частина-1.txt', 'text/plain', Buffer.from('Перший файл для пакування', 'utf8'));
  const f2 = await omg.uploadBestand(omg.klantA, 'частина-2.txt', 'text/plain', Buffer.from('Другий файл для пакування', 'utf8'));
  const f3 = await omg.uploadBestand(omg.klantA, 'частина-3.csv', 'text/csv', Buffer.from('колонка;значення\nА;10\n', 'utf8'));

  const inpak = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'inpakken',
    bestandIds: [f1.bestandId, f2.bestandId, f3.bestandId],
    naam: 'зібраний-пакет.zip',
    doelMapId: null,
  });
  assert.equal(inpak.status, 200);
  const nieuwZipId = String(inpak.data.bestand?.id || inpak.data.id || '');
  assert.ok(nieuwZipId.length > 0);

  const inh = await omg.klantA.cloudPost('/api/owner/cloud/vnext/archief', { actie: 'inhoud', id: nieuwZipId });
  assert.equal(inh.status, 200);
  const ingangen = (inh.data.ingangen || inh.data.items || inh.data.bestanden || []) as Array<Record<string, any>>;
  assert.equal(ingangen.filter((x) => !x.map).length, 3);

  // Сигнатура 7z: 37 7A BC AF 27 1C + версія 0.4 + 24 байти заголовка
  const zevenZipKop = Buffer.concat([Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04]), Buffer.alloc(24, 0)]);
  const up7z = await omg.uploadBestand(omg.klantA, 'архів-тест.7z', 'application/x-7z-compressed', zevenZipKop);
  assert.equal(up7z.status, 200);

  const info7z = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'zevenzip-info', bestandId: up7z.bestandId });
  assert.equal(info7z.status, 200);
  assert.equal(info7z.data.geldigeSignatuur ?? info7z.data.herkend, true);
  assert.ok(info7z.data.uitleg?.uk && info7z.data.uitleg?.nl, 'Огляд .7z мусить повертати чесне двомовне пояснення');
});

toets('L1-045', 'Розбір фотографічного RAW (raw-info на .dng зі структурою TIFF/EXIF та вбудованим JPEG)', async () => {
  const omg = await haalOmgeving();
  const dngBuf = maakSynthetischeRawDng();
  const up = await omg.uploadBestand(omg.klantA, 'студійний-кадр.dng', 'image/x-adobe-dng', dngBuf);
  assert.equal(up.status, 200);

  const rawRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', { actie: 'raw-info', bestandId: up.bestandId });
  assert.equal(rawRes.status, 200);
  const exif = (rawRes.data.exif || rawRes.data.meta || rawRes.data) as Record<string, any>;
  assert.ok(String(exif.model || exif.camera || '').includes('MijnRuimte'), 'Сервер мусить витягнути модель камери з TIFF/EXIF');
  assert.equal(Number(exif.breedte || exif.width), 4000);
  assert.equal(Number(exif.hoogte || exif.height), 3000);
  assert.ok(typeof rawRes.data.voorbeeldJpeg === 'string' && rawRes.data.voorbeeldJpeg.length > 10, 'raw-info мусить витягувати вбудований JPEG-ескіз');
});

toets('L1-046', 'Поблокове потокове читання мультимедіа понад 32 МБ (media-deel на відео .mp4 розміром 34 MiB) без помилки TE_GROOT', async () => {
  const omg = await haalOmgeving();
  const grootte = 34 * 1024 * 1024;
  const mp4Buf = Buffer.alloc(grootte, 0x41);
  // Заголовок ISO BMFF ftypisom на початку і контрольна позначка у хвості
  Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]).copy(mp4Buf, 0);
  const staartMarkering = Buffer.from('КІНЕЦЬ_ПОТОКОВОГО_ВІДЕО_34МБ', 'utf8');
  staartMarkering.copy(mp4Buf, grootte - staartMarkering.length);

  const up = await omg.uploadBestand(omg.klantA, 'велике-відео-34мб.mp4', 'video/mp4', mp4Buf);
  assert.equal(up.status, 200);

  const kopDeel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'media-deel',
    id: up.bestandId,
    bestandId: up.bestandId,
    offset: 0,
    lengte: 1024 * 1024,
  });
  assert.equal(kopDeel.status, 200, `media-deel повернув помилку замість потокового блоку: ${kopDeel.ruwTekst}`);
  const kopBytes = Buffer.from(String(kopDeel.data.data || ''), 'base64');
  assert.equal(kopBytes.length, 1024 * 1024);
  assert.equal(kopBytes.subarray(4, 8).toString('ascii'), 'ftyp');

  const staartOffset = grootte - 4096;
  const staartDeel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'media-deel',
    id: up.bestandId,
    bestandId: up.bestandId,
    offset: staartOffset,
    lengte: 4096,
  });
  assert.equal(staartDeel.status, 200);
  const staartBytes = Buffer.from(String(staartDeel.data.data || ''), 'base64');
  assert.equal(staartBytes.length, 4096);
  assert.deepEqual(staartBytes.subarray(4096 - staartMarkering.length), staartMarkering);
});

// ============================================================================
// Група 8. Можливість #8: Серверний контекстний ШІ у просторі Cloud
// ============================================================================

toets('L1-047', 'Служба "cloud" дозволена в backend/ai-werkruimte.ts, а POST /api/owner/cloud/vnext/ai (modellen) повертає 5 постачальників екосистеми', async () => {
  const omg = await haalOmgeving();
  const aiWrTekst = eisBestand('backend/ai-werkruimte.ts');
  assert.ok(/DIENSTEN[\s\S]{0,120}['"]cloud['"]/.test(aiWrTekst), "Служба 'cloud' відсутня у списку DIENSTEN в backend/ai-werkruimte.ts (CLD-AI-001)");

  const wrOverzicht = await omg.klantA.cloudPost('/api/owner/ai/werkruimte/overzicht', {});
  assert.equal(wrOverzicht.status, 200, `Виклик /api/owner/ai/werkruimte/overzicht зі сеансом cloud повернув ${wrOverzicht.status}`);

  const modRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', { actie: 'modellen' });
  assert.equal(modRes.status, 200, `Маршрут /api/owner/cloud/vnext/ai ще не реалізовано: ${modRes.ruwTekst}`);
  const modellen = (modRes.data.modellen || modRes.data.aanbieders || []) as Array<Record<string, any>>;
  assert.ok(modellen.length >= 5, 'Каталог моделей Cloud ШІ мусить охоплювати всі 5 постачальників екосистеми');
});

toets('L1-048', 'Багатофайловий контекстний запит ШІ (vraag) повертає відповідь, gebruikteBronnen та структуровані цитати фрагментів', async () => {
  const omg = await haalOmgeving();
  const doc1 = await omg.uploadBestand(
    omg.klantA,
    'договір-оренди-2026.txt',
    'text/plain',
    Buffer.from('Стаття 4: Щомісячна орендна плата становить 950 EUR до 5 числа кожного місяця.', 'utf8'),
  );
  const doc2 = await omg.uploadBestand(
    omg.klantA,
    'таблиця-витрат.csv',
    'text/csv',
    Buffer.from('місяць,сума_євро\nлистопад,950\nгрудень,950\n', 'utf8'),
  );

  const vraagRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'vraag',
    vraag: 'Яка щомісячна сума оренди за договором і таблицею?',
    bronIds: [doc1.bestandId, doc2.bestandId],
    taal: 'uk',
  });
  assert.equal(vraagRes.status, 200);
  assert.ok(typeof vraagRes.data.antwoord === 'string' && vraagRes.data.antwoord.trim().length > 10);
  assert.ok(Array.isArray(vraagRes.data.gebruikteBronnen) && vraagRes.data.gebruikteBronnen.length === 2);
  assert.ok(Array.isArray(vraagRes.data.citaten) && vraagRes.data.citaten.length >= 1, 'Відповідь ШІ мусить містити посилання на процитовані фрагменти');
  const eersteCitaat = vraagRes.data.citaten[0];
  assert.ok(eersteCitaat.bronId && eersteCitaat.fragment !== undefined);
});

toets('L1-049', 'Дія ШІ maak-bestand створює новий похідний файл у Cloud, залишаючи sha256 вихідних джерел абсолютно незмінними', async () => {
  const omg = await haalOmgeving();
  const origBytes = Buffer.from('Офіційний вхідний лист від податкової служби щодо перерахунку.', 'utf8');
  const origSha = sha256Hex(origBytes);
  const bron = await omg.uploadBestand(omg.klantA, 'вхідний-лист-незмінний.txt', 'text/plain', origBytes);

  const maakRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'maak-bestand',
    bronIds: [bron.bestandId],
    naam: 'підсумок-відповідь.md',
    opdracht: 'Підготуй стислий підсумок листа українською мовою.',
    mapId: null,
  });
  assert.equal(maakRes.status, 200);
  const nieuwId = String(maakRes.data.bestand?.id || maakRes.data.id || '');
  assert.ok(nieuwId.length > 0 && nieuwId !== bron.bestandId, 'ШІ мусить створити окремий новий файл з власним ідентифікатором');

  const dlOrig = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: bron.bestandId });
  assert.equal(sha256Hex(Buffer.from(String(dlOrig.data.data || ''), 'base64')), origSha, 'Вихідний файл ніколи не може бути перезаписаний похідною дією ШІ');
});

toets('L1-050', 'Пропозиція зміни важливого документа від ШІ (stel-wijziging-voor) вимагає підтвердження людини через ai-bevestiging.ts', async () => {
  const omg = await haalOmgeving();
  const origBytes = Buffer.from('Важливий контракт № 77-А.', 'utf8');
  const bron = await omg.uploadBestand(omg.klantA, 'важливий-контракт.txt', 'text/plain', origBytes);

  const voorstelRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'stel-wijziging-voor',
    bestandId: bron.bestandId,
    nieuweInhoud: 'Важливий контракт № 77-А зі зміненим пунктом 2.',
    reden: 'Уточнення пункту 2 за запитом власника',
  });
  assert.equal(voorstelRes.status, 200);
  const bevId = String(voorstelRes.data.bevestigingId || voorstelRes.data.voorstelId || voorstelRes.data.id || '');
  assert.ok(bevId.length > 0, 'Пропозиція зміни мусить повертати ідентифікатор очікуваного підтвердження людини');

  const dlOrig = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: bron.bestandId });
  assert.equal(Buffer.from(String(dlOrig.data.data || ''), 'base64').toString('utf8'), origBytes.toString('utf8'), 'До підтвердження людиною оригінал мусить лишатися незмінним');
});

toets('L1-051', 'Синхронізація контексту (context-sync) записує cloud-actieve-werkruimte у app.ai_gedeelde_context із захисною позначкою [ONVERTROUWDE_CLOUD_DATA]', async () => {
  const omg = await haalOmgeving();
  const up = await omg.uploadBestand(omg.klantA, 'активний-контекст.txt', 'text/plain', Buffer.from('Контекстний матеріал для синхронізації', 'utf8'));

  const syncRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'context-sync',
    bestandId: up.bestandId,
    sectie: 'files',
  });
  assert.equal(syncRes.status, 200);

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  const r = await sys.query(
    `SELECT * FROM app.ai_gedeelde_context WHERE user_id = $1 AND ruimte = 'prive'`,
    [omg.eigenaarId],
  );
  const allesTekst = JSON.stringify(r.rows);
  assert.ok(allesTekst.includes('cloud-actieve-werkruimte'), 'Запис cloud-actieve-werkruimte відсутній у app.ai_gedeelde_context');
  assert.ok(allesTekst.includes('ONVERTROUWDE_CLOUD_DATA'), 'Контекст Cloud у app.ai_gedeelde_context мусить мати захисну позначку [ONVERTROUWDE_CLOUD_DATA]');
});

toets('L1-052', 'Інструменти ШІ для власного простору й Справ Cloud у backend/site-hulpmiddelen.ts та shared/hulpmiddel-teksten.ts мають двомовні описи та write: true для змін', async () => {
  const shMod = await laadTsModule<{ SITE_TOOLS: Array<Record<string, any>> }>('backend/site-hulpmiddelen.ts');
  const htMod = await laadTsModule<{
    hulpmiddelTekst: (naam: string) => { titel: { uk: string; nl: string }; uitleg: { uk: string; nl: string } } | undefined;
    isTweetalig: (v: unknown) => v is { uk: string; nl: string };
  }>('shared/hulpmiddel-teksten.ts');
  const cloudTools = (shMod.SITE_TOOLS || []).filter((x) => String(x?.tool?.name || '').startsWith('cloud_'));
  assert.ok(
    cloudTools.length >= 4 && cloudTools.some((x) => /zaken|zaak|herken|inkomend|zoeken|slim/i.test(String(x?.tool?.name || ''))),
    `У SITE_TOOLS ще не додано повний набір інструментів розумного простору й Справ Cloud (CLD-AI-004), знайдено лише: ${cloudTools.map((x) => x.tool.name).join(', ')}`,
  );
  assert.ok(cloudTools.some((x) => x.write === true), 'Серед інструментів cloud_* у SITE_TOOLS мають бути оголошені операції запису з write: true');

  const oudeNamen = new Set(['cloud_eigen_lijst', 'cloud_koppelingen_lijst']);
  for (const d of cloudTools) {
    const naam = String(d.tool.name);
    const tk =
      htMod.hulpmiddelTekst(naam) ??
      (htMod.isTweetalig(d.titel) && htMod.isTweetalig(d.uitleg)
        ? { titel: d.titel, uitleg: d.uitleg }
        : htMod.isTweetalig(d.tool?.title) && htMod.isTweetalig(d.tool?.description)
          ? { titel: d.tool.title, uitleg: d.tool.description }
          : undefined);
    if (tk) {
      const fouten = [
        ...taalFouten(`${naam}.titel`, tk.titel.uk, tk.titel.nl),
        ...taalFouten(`${naam}.uitleg`, tk.uitleg.uk, tk.uitleg.nl),
      ];
      assert.deepEqual(fouten, [], `Мовні помилки в описі інструмента ${naam}: ${fouten.join('; ')}`);
    } else if (!oudeNamen.has(naam)) {
      assert.fail(`Новий інструмент '${naam}' не має двомовного запису { uk, nl } у shared/hulpmiddel-teksten.ts`);
    }
  }
});

// ============================================================================
// Група 9. Можливість #9: Розумні автоматизації, фасетний пошук, 7 груп служб, мости
// ============================================================================

toets('L1-053', 'Створення, перемикання та видалення правила Розумної автоматизації через POST /api/owner/cloud/vnext/automatiseringen-slim', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Автоматична справа CM', categorieId: 'gezondheid' });
  assert.equal(zRes.status, 200, `Маршрут /zaken ще не реалізовано: ${zRes.ruwTekst}`);
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const bew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'bewaar',
    naam: 'Медичні листи CM понад 50 євро',
    actief: true,
    uitvoerModus: 'bevestiging_vereist',
    bevestigingVereist: true,
    voorwaarden: {
      bron: 'mail',
      instellingBevat: 'CM',
      instelling: 'CM',
      categorieId: 'gezondheid',
      bedragMinCenten: 5000,
    },
    acties: {
      zetCategorieId: 'gezondheid',
      plaatsInZaakId: zaakId,
      maakAgendaHerinneringDagenVoor: 3,
    },
  });
  assert.equal(bew.status, 200, `Маршрут /automatiseringen-slim ще не реалізовано: ${bew.ruwTekst}`);
  const regelId = String(bew.data.regel?.id || bew.data.id || '');
  assert.ok(regelId.length > 0);

  const schakelUit = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'schakel',
    id: regelId,
    actief: false,
  });
  assert.equal(schakelUit.status, 200);

  const lijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', { actie: 'lijst' });
  assert.equal(lijst.status, 200);
  assert.ok((lijst.data.regels || lijst.data.automatiseringen || []).some((r: Record<string, any>) => String(r.id) === regelId));

  const verw = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', { actie: 'verwijder', id: regelId });
  assert.equal(verw.status, 200);
});

toets('L1-054', 'Режим ручного підтвердження правила (bevestigingVereist: true) та виконання bevestig-run із записом у geschiedenis', async () => {
  const omg = await haalOmgeving();
  const mapRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Автосортування підтверджене', ouderId: null });
  assert.equal(mapRes.status, 200);
  const doelMapId = String(mapRes.data.map.id);

  const bew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'bewaar',
    naam: 'Сортувати рахунки CM після підтвердження',
    actief: true,
    uitvoerModus: 'bevestiging_vereist',
    bevestigingVereist: true,
    voorwaarden: { instellingBevat: 'CM', instelling: 'CM' },
    acties: { verplaatsNaarMapId: doelMapId },
  });
  assert.equal(bew.status, 200);
  const regelId = String(bew.data.regel?.id || bew.data.id || '');

  const up = await omg.uploadBestand(
    omg.klantA,
    'cm-для-автоправила.txt',
    'text/plain',
    Buffer.from('Christelijke Mutualiteit (CM) — рахунок EUR 75,00', 'utf8'),
  );
  assert.equal(up.status, 200);
  const hRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(hRes.status, 200);

  const bevRun = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'bevestig-run',
    regelId,
    bestandId: up.bestandId,
  });
  assert.equal(bevRun.status, 200);

  const gesch = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', { actie: 'geschiedenis' });
  assert.equal(gesch.status, 200);
  assert.ok(Array.isArray(gesch.data.runs || gesch.data.geschiedenis) && (gesch.data.runs || gesch.data.geschiedenis).length >= 1);
});

toets('L1-055', 'Єдиний фасетний пошук POST /api/owner/cloud/vnext/zoeken фільтрує за категорією, установою, сумою, валютою, номером документа та Справою', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Справа пошуку фасетів', categorieId: 'financien' });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const docTekst = 'FOD Financiën — Податкове повідомлення № FOD-2026-7731 на суму EUR 512,00. IBAN BE68539007547034.';
  const up = await omg.uploadBestand(omg.klantA, 'fod-financien-7731.txt', 'text/plain', Buffer.from(docTekst, 'utf8'));
  assert.equal(up.status, 200);
  const hRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(hRes.status, 200);
  const kopRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'koppel',
    zaakId,
    soort: 'cloud_bestand',
    bronSoort: 'cloud_bestand',
    doelId: up.bestandId,
    bronId: up.bestandId,
    titel: 'Податкове повідомлення FOD',
  });
  assert.equal(kopRes.status, 200);

  const z = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', {
    q: 'FOD-2026-7731',
    valuta: 'EUR',
    bedragMinCenten: 40000,
    bedragMaxCenten: 60000,
    zaakId,
  });
  assert.equal(z.status, 200);
  const res = (z.data.resultaten || z.data.items || z.data.bestanden || []) as Array<Record<string, any>>;
  assert.ok(res.some((r) => String(r.id || r.bestandId) === up.bestandId), 'Фасетний пошук мусить знайти файл за номером документа, діапазоном суми та Справою');
  assert.ok(z.data.facets || z.data.facetten, 'Відповідь фасетного пошуку мусить містити агреговані лічильники фасетів');
});

toets('L1-056', 'Серверний керівний центр 7 груп зовнішніх служб (/diensten overzicht + officieel-document-invoer) повертає чесний стан без витоку таємних ключів', async () => {
  const omg = await haalOmgeving();
  const ov = await omg.klantA.cloudPost('/api/owner/cloud/vnext/diensten', { actie: 'overzicht' });
  assert.equal(ov.status, 200, `Маршрут /diensten ще не реалізовано: ${ov.ruwTekst}`);
  assert.ok(Array.isArray(ov.data.groepen) && ov.data.groepen.length === 7, 'Огляд зовнішніх служб мусить повертати всі 7 предметних груп');
  assert.ok(!/access_token|refresh_token|client_secret/i.test(ov.ruwTekst), 'Відповідь /diensten ніколи не повинна розкривати маркери доступу чи таємні ключі');

  const offInvoer = await omg.klantA.cloudPost('/api/owner/cloud/vnext/diensten', {
    actie: 'officieel-document-invoer',
    dienstId: 'myebox',
    bronDienst: 'myebox',
    naam: 'ebox-bericht-gemeente.txt',
    mime: 'text/plain',
    data: Buffer.from('Повідомлення муніципалітету через My eBox Бельгія', 'utf8').toString('base64'),
  });
  assert.equal(offInvoer.status, 200);
  const ingevoerdSha = String(offInvoer.data.bestand?.sha256 || offInvoer.data.sha256 || '');
  assert.match(ingevoerdSha, /^[a-f0-9]{64}$/);
});

toets('L1-057', 'Двосторонні мости Пошта ↔ Cloud та GitHub ↔ Cloud працюють напряму зі сховищем Cloud без потреби у Google Drive', async () => {
  const omg = await haalOmgeving();
  eisBestand('backend/mail-bruggen.ts');
  eisBestand('backend/github-bruggen.ts');

  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Міст Пошта і GitHub', categorieId: 'werk' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const uitMail = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-mail',
    zaakId,
    onderwerp: ' Акт виконаних робіт',
    afzender: 'partner@bedrijf.be',
    naam: 'акт-робіт.txt',
    mime: 'text/plain',
    data: Buffer.from('Акт виконаних робіт № 19 на суму EUR 1200,00', 'utf8').toString('base64'),
  });
  assert.equal(uitMail.status, 200);

  const ghBytes = Buffer.from('# Журнал змін випуску v2.4\n- Додано підтримку MRCF1\n', 'utf8');
  const uitGh = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-github',
    zaakId,
    repo: 'Tarasevych/hub',
    pad: 'CHANGELOG.md',
    naam: 'CHANGELOG-v2.4.md',
    mime: 'text/markdown',
    data: ghBytes.toString('base64'),
  });
  assert.equal(uitGh.status, 200);
  const ghSha = String(uitGh.data.bestand?.sha256 || uitGh.data.item?.sha256 || '');
  assert.equal(ghSha, sha256Hex(ghBytes));
});

toets('L1-058', 'Інтеграція важливих подій Cloud із Пультом уваги у shared/meldingen-catalogus.ts та shared/beheer-journaal.ts з фільтром шуму RUIS_PATROON', async () => {
  const catMod = await laadTsModule<{
    MELDINGEN: Array<Record<string, any>>;
    MELDING_SCHEMAS: Record<string, unknown>;
  }>('shared/meldingen-catalogus.ts');
  const journaalMod = await laadTsModule<{
    ACTIE_LABELS: Record<string, [string, string]>;
    categorieVan: (code: string) => string;
    isRuis: (code: string) => boolean;
  }>('shared/beheer-journaal.ts');

  const nieuweCloudMeldingen = (catMod.MELDINGEN || []).filter(
    (m) =>
      (typeof m.bestand === 'string' &&
        m.bestand.startsWith('backend/cloud-') &&
        m.bestand !== 'backend/cloud-schrijfrecht.ts') ||
      m.bestand === 'backend/bestanden-delen.ts' ||
      (typeof m.bestand === 'string' && m.bestand.startsWith('src/cloud-vnext/')),
  );
  assert.ok(
    nieuweCloudMeldingen.length >= 1,
    'У MELDINGEN (shared/meldingen-catalogus.ts) ще не зареєстровано жодного нового предметного сповіщення розумного простору Cloud (CLD-INT-008)',
  );
  for (const m of nieuweCloudMeldingen) {
    assert.ok(
      Array.isArray(m.titel) && String(m.titel[0] || '').trim().length > 2 && String(m.titel[1] || '').trim().length > 2,
      `Сповіщення ${m.id} не має двомовного заголовка [uk, nl]`,
    );
    assert.ok(String(m.schema || '') in catMod.MELDING_SCHEMAS, `Сповіщення ${m.id} посилається на невідому схему ${m.schema}`);
  }

  const cloudActies = Object.keys(journaalMod.ACTIE_LABELS).filter((k) => k.startsWith('owner.cloud.'));
  assert.ok(
    cloudActies.some((k) => /zaak|zaken|inkomend|herkenning|automatisering/.test(k)),
    'У ACTIE_LABELS (shared/beheer-journaal.ts) мають бути зареєстровані нові коди дій Справ, Вхідних, Розпізнавання та Автоматизацій Cloud (CLD-INT-008)',
  );
  for (const code of cloudActies) {
    assert.notEqual(journaalMod.categorieVan(code), 'overig', `Код дії ${code} не може мати категорію 'overig'`);
  }
  assert.equal(journaalMod.isRuis('owner.cloud.gebeurtenissen.bekeken'), true, 'Технічний перегляд журналу подій мусить відсікатися через RUIS_PATROON');
});

// ============================================================================
// Група 10. Можливість #10: Клієнтська 11-розділова навігація, бічна панель та мова
// ============================================================================

toets('L1-059', 'Адитивна реєстрація 18 ключів вкладок у MENU_PAGINAS.cloud та public/canonical-service.js з нідерландськими адресами TAB_SLUG', async () => {
  const menuMod = await laadTsModule<{ MENU_PAGINAS: typeof MENU_PAGINAS }>('shared/menu-model.ts');
  const cloudTabs = menuMod.MENU_PAGINAS.cloud;
  const verwacht = [
    'overview', 'files', 'shared', 'workspaces', 'capture', 'inbox', 'search',
    'recent', 'calendar', 'photos', 'accounts', 'google', 'onedrive', 'dropbox',
    'assistant', 'automations', 'activity', 'settings',
  ];
  assert.deepEqual([...cloudTabs], verwacht, 'MENU_PAGINAS.cloud повинен містити всі 14 базових та 4 адитивні вкладки');

  const canonJs = eisBestand('public/canonical-service.js');
  for (const sleutel of ['assistant', 'automations', 'activity', 'settings', 'shared']) {
    assert.ok(canonJs.includes(sleutel), `Ключ вкладки '${sleutel}' відсутній у public/canonical-service.js`);
  }
  for (const slug of ['assistent', 'automatiseringen', 'activiteit', 'instellingen', 'gedeeld']) {
    assert.ok(canonJs.includes(slug), `Нідерландська адреса '/${slug}' відсутня у TAB_SLUG в public/canonical-service.js`);
  }
});

toets('L1-060', 'Унікальні піктограми LOCAL_ICONS.cloud === PAGINA_ICOON.cloud та повні двомовні підписи serviceTabLabel для всіх 18 вкладок', async () => {
  const regMod = await laadTsModule<{ paginaIcoon: typeof paginaIcoon }>('shared/werkblad-register.ts');
  const voorkMod = await laadTsModule<{
    localTabIcon: (s: string, t: string) => string;
    MENU_CATALOG?: Array<{ icon: string }>;
  }>('src/menu-voorkeuren.tsx', 'browser');
  const labelsMod = await laadTsModule<{ serviceTabLabel: (t: string, l: 'uk' | 'nl') => string }>('src/dienst-tab-labels.ts', 'browser');
  const menuMod = await laadTsModule<{ MENU_PAGINAS: typeof MENU_PAGINAS }>('shared/menu-model.ts');

  const tabs = menuMod.MENU_PAGINAS.cloud;
  assert.equal(tabs.length, 18);

  const gezieneIconen = new Set<string>();
  const dienstIconen = new Set((voorkMod.MENU_CATALOG || []).map((item: { icon: string }) => String(item.icon)));

  const verwachteNieuwe: Record<string, string> = {
    assistant: 'ai-access',
    automations: 'workflows',
    activity: 'activity',
    settings: 'tune',
  };

  for (const t of tabs) {
    const ic1 = voorkMod.localTabIcon('cloud', t);
    const ic2 = regMod.paginaIcoon('cloud', t) || paginaIcoon('cloud', t);
    assert.equal(ic1, ic2, `Піктограми localTabIcon та paginaIcoon різняться для вкладки '${t}': ${ic1} !== ${ic2}`);
    assert.ok(!gezieneIconen.has(ic1), `Дублювання піктограми '${ic1}' у підменю Cloud на вкладці '${t}'`);
    gezieneIconen.add(ic1);
    if (t in verwachteNieuwe) {
      assert.equal(ic1, verwachteNieuwe[t]);
      assert.ok(!dienstIconen.has(ic1), `Піктограма нової вкладки '${ic1}' не повинна збігатися з піктограмами головних служб`);
    }

    const uk = labelsMod.serviceTabLabel(t, 'uk');
    const nl = labelsMod.serviceTabLabel(t, 'nl');
    assert.ok(uk.length >= 2 && nl.length >= 2, `Порожній підпис вкладки '${t}'`);
    if (['assistant', 'automations', 'activity', 'settings'].includes(t)) {
      assert.notEqual(uk.toLowerCase(), t, `Український підпис для '${t}' не перекладено (провал у ключ): ${uk}`);
    }
  }
});

toets('L1-061', 'Єдина маршрутизація CloudVnextWissel без перехоплення accounts та без передчасного монтування застарілого екрана', async () => {
  const zonderComm = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  const wisselZonderComm = zonderComm(eisBestand('src/CloudVnextWissel.tsx'));
  const vlagZonderComm = zonderComm(eisBestand('src/cloud-vnext/cloud-vlag.ts'));
  eisBestand('src/verbindingen/VerbindingenCentrum.tsx');

  // CLD-UI-025: вкладка accounts не перехоплюється через VerbindingenCentrum в обхід CloudPagina
  assert.ok(
    !wisselZonderComm.includes('VerbindingenCentrum') &&
      !/props\.tab\s*===\s*['"]accounts['"][\s\S]{0,220}<Verbindingen/.test(wisselZonderComm),
    'CloudVnextWissel не повинен перехоплювати вкладку accounts через VerbindingenCentrum в обхід CloudPagina (CLD-UI-025)',
  );

  // CLD-UI-002: preloadCurrentView у VerenigdDienstApp.tsx не завантажує застарілий CloudFunctioneelWeergave
  const vdaZonderComm = zonderComm(eisBestand('src/VerenigdDienstApp.tsx'));
  const preloadMatch = /const\s+preloadCurrentView\s*=\s*\(\)\s*=>\s*\{[\s\S]*?\n\};/.exec(vdaZonderComm);
  assert.ok(preloadMatch, 'У src/VerenigdDienstApp.tsx не знайдено функцію preloadCurrentView');
  const preloadBlok = preloadMatch[0];
  assert.ok(
    !preloadBlok.includes('./CloudFunctioneelWeergave'),
    'preloadCurrentView у VerenigdDienstApp.tsx досі примусово завантажує застарілий CloudFunctioneelWeergave (CLD-UI-002)',
  );
  assert.ok(
    preloadBlok.includes('./CloudVnextWissel') || preloadBlok.includes('./cloud-vnext/CloudPagina'),
    'preloadCurrentView для служби cloud мусить попередньо завантажувати CloudVnextWissel або CloudPagina (CLD-UI-002)',
  );

  // CLD-UI-001: відсутність початкового мерехтіння <Oud> у свіжій вкладці до відповіді прапорця
  const startMetOudBijLegeSessie =
    /return\s+sessionStorage\.getItem\(SLEUTEL\)\s*===\s*['"]1['"]/.test(vlagZonderComm) &&
    !/===\s*null|==\s*null|!==\s*['"]0['"]/.test(vlagZonderComm + wisselZonderComm);
  assert.equal(
    startMetOudBijLegeSessie,
    false,
    'При порожньому sessionStorage useCloudVnext + CloudVnextWissel досі стартують із хибного false та монтують застарілий <Oud> (CLD-UI-001)',
  );
});

toets('L1-062', 'Внутрішня згортана бічна панель src/cloud-vnext/CloudZijbalk.tsx містить усі 11 розділів та 8 швидких фільтрів головного меню', async () => {
  const zijbalk = eisBestand('src/cloud-vnext/CloudZijbalk.tsx');
  for (const f of ['alle', 'favorieten', 'recent', 'archief', 'inkomend', 'gedeeld', 'externe-diensten', 'prullenbak']) {
    assert.ok(zijbalk.includes(f), `У CloudZijbalk.tsx відсутній швидкий фільтр '${f}'`);
  }
  assert.ok(zijbalk.includes('aria-expanded') || zijbalk.includes('ingeklapt'), 'CloudZijbalk.tsx мусить підтримувати доступний стан згортання');
});

toets('L1-063', 'Керування згортанням бічної панелі клавішею "[" та серверна підтримка фільтра gearchiveerd у маршруті bestanden', async () => {
  const omg = await haalOmgeving();
  const zijbalk = eisBestand('src/cloud-vnext/CloudZijbalk.tsx');
  assert.ok(zijbalk.includes("'['") || zijbalk.includes('"["'), 'CloudZijbalk.tsx мусить підтримувати гарячу клавішу "[" для згортання/розгортання');

  const up = await omg.uploadBestand(omg.klantA, 'архівний-файл-l1063.txt', 'text/plain', Buffer.from('Для архіву', 'utf8'));
  const archActie = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', {
    actie: 'archiveer',
    id: up.bestandId,
    gearchiveerd: true,
  });
  assert.equal(archActie.status, 200, `Дія архівування файла в /bestand повернула ${archActie.status}`);

  const archLijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestanden', { gearchiveerd: true });
  assert.equal(archLijst.status, 200);
  const ids = new Set((archLijst.data.bestanden || []).map((b: Record<string, any>) => String(b.id)));
  assert.ok(ids.has(up.bestandId), 'Архівований файл мусить повертатися за фільтром gearchiveerd: true');
});

toets('L1-064', 'Сумісність усіх 11 розділів із палітрою "Макет" у src/cloud-vnext/CloudPagina.tsx (HELD_TEKST, LABEL, ICOON, OVERLAP_SELECTOR)', async () => {
  const paginaTekst = eisBestand('src/cloud-vnext/CloudPagina.tsx');
  for (const nieuw of ['assistant', 'automations', 'activity', 'settings']) {
    assert.ok(paginaTekst.includes(nieuw), `У CloudPagina.tsx відсутня підтримка розділу '${nieuw}'`);
  }
  assert.ok(paginaTekst.includes('HELD_TEKST'), 'У CloudPagina.tsx має бути збережено словник HELD_TEKST для палітри Макет');
});

toets('L1-065', 'Двомовність клієнтського шару Cloud (uk/nl) у src/cloud-vnext/tekst.ts без локалі "en" та без забороненого жаргону', async () => {
  const tekstInhoud = eisBestand('src/cloud-vnext/tekst.ts');
  assert.ok(!/\blang\s*===\s*['"]en['"]/.test(tekstInhoud), "У src/cloud-vnext/tekst.ts не може бути гілки локалі 'en'");
  const jargonRe = new RegExp(
    [
      ['Те', 'ґи'].join(''),
      ['пре', 'в', "['’]", 'ю'].join(''),
      ['пров', 'айдер'].join(''),
      ['стр', 'імів'].join(''),
    ].join('|'),
    'i',
  );
  assert.ok(!jargonRe.test(tekstInhoud), 'У src/cloud-vnext/tekst.ts виявлено заборонений жаргон');
  assert.ok(tekstInhoud.includes('uk') && tekstInhoud.includes('nl'));
});

toets('L1-066', 'Клавіатурна доступність контекстного меню (.cvn-ctx з getBoundingClientRect і стрілками) та мобільні розміри натискання >= 44px', async () => {
  const bestTekst = eisBestand('src/cloud-vnext/onderdelen/Bestanden.tsx');
  const recTekst = eisBestand('src/cloud-vnext/onderdelen/Recent.tsx');
  const mobCss = eisBestand('src/cloud-vnext/cloud-vnext-mobiel.css');

  assert.ok(
    /clientX\s*===\s*0|currentTarget\.getBoundingClientRect|(?:knop|anker|trigger)[\w.]*\.getBoundingClientRect/.test(bestTekst),
    'Контекстне меню в Bestanden.tsx мусить обчислювати позицію відносно кнопки виклику при відкритті з клавіатури (CLD-UI-023)',
  );
  assert.ok(bestTekst.includes('ArrowDown') && bestTekst.includes('ArrowUp'), 'Контекстне меню мусить підтримувати навігацію стрілками ArrowDown / ArrowUp');
  assert.ok(recTekst.includes("' '") || recTekst.includes('" "') || recTekst.includes('Space'), 'Recent.tsx мусить обробляти натискання клавіші Пробіл поруч із Enter');
  assert.ok(mobCss.includes('44px') || mobCss.includes('--tik-hoogte-mobiel'), 'Мобільна таблиця стилів мусить забезпечувати висоту натискання >= 44px');
});

// ============================================================================
// Група 11. Можливість #11: Головний екран "Огляд" (6 зон) та "Файли" (8 режимів)
// ============================================================================

toets('L1-067', 'Серверна відповідь розумного огляду POST /api/owner/cloud/vnext/overzicht містить дані для всіх 6 зон головного екрана', async () => {
  const omg = await haalOmgeving();
  const ov = await omg.klantA.cloudPost('/api/owner/cloud/vnext/overzicht', {});
  assert.equal(ov.status, 200);
  for (const sleutel of ['stats', 'recent', 'favorieten', 'mappen', 'workspaces', 'zaken', 'terBeoordeling', 'dringend']) {
    assert.ok(sleutel in ov.data, `У відповіді /overzicht відсутнє поле '${sleutel}' для розумного головного екрана`);
  }
});

toets('L1-068', 'Клієнтський компонент Overzicht.tsx відмальовує всі 6 розумних зон головного екрана зі збереженням якірних ідентифікаторів cvn-ov-*', async () => {
  const ovTekst = eisBestand('src/cloud-vnext/onderdelen/Overzicht.tsx');
  assert.ok(ovTekst.includes('cvn-ov-'), 'У Overzicht.tsx мають зберігатися ідентифікатори cvn-ov-*');
  assert.ok(ovTekst.includes('terBeoordeling') && ovTekst.includes('dringend') && ovTekst.includes('zaken'), 'Overzicht.tsx мусить відображати зони На розгляд, Термінові справи та Мої справи');
});

toets('L1-069', 'Перемикач WeergaveKiezer.tsx та Bestanden.tsx реалізують усі 8 режимів відображення файлів зі збереженням BestandKaart, BestandRij, cvn-tabel', async () => {
  const kiezerTekst = eisBestand('src/cloud-vnext/WeergaveKiezer.tsx');
  const bestTekst = eisBestand('src/cloud-vnext/onderdelen/Bestanden.tsx');
  for (const modus of ['lijst', 'raster', 'galerij', 'op-datum', 'op-categorie', 'op-zaak', 'op-bron', 'op-label']) {
    assert.ok(kiezerTekst.includes(modus) || bestTekst.includes(modus), `Режим відображення '${modus}' відсутній у WeergaveKiezer.tsx / Bestanden.tsx`);
  }
  assert.ok(bestTekst.includes('BestandKaart') && bestTekst.includes('BestandRij') && bestTekst.includes('cvn-tabel'));
});

toets('L1-070', 'Детерміноване групування файлів для режимів op-datum, op-categorie, op-zaak, op-bron, op-label зберігає всі елементи без втрат', async () => {
  const kiezerMod = await laadTsModule<Record<string, any>>('src/cloud-vnext/WeergaveKiezer.tsx', 'browser');
  const slimMod = await laadTsModule<Record<string, any>>('shared/cloud-slimme-model.ts');
  const groepeerFn = (kiezerMod.groepeerBestanden || slimMod.groepeerCloudBestanden || slimMod.groepeerBestanden) as
    | ((items: Array<Record<string, any>>, modus: string) => Array<{ sleutel: string; items?: unknown[]; bestanden?: unknown[] }>)
    | undefined;
  assert.equal(typeof groepeerFn, 'function', 'Очікується чиста функція групування файлів groepeerBestanden / groepeerCloudBestanden');

  const proefItems = [
    { id: '1', naam: 'а.pdf', updatedAt: '2026-11-30T10:00:00Z', categorieId: 'gezondheid', zaakId: 'z1', bron: 'mail', tags: ['важливо'] },
    { id: '2', naam: 'б.csv', updatedAt: '2026-11-29T10:00:00Z', categorieId: 'financien', zaakId: null, bron: 'eigen', tags: [] },
  ];
  for (const m of ['op-datum', 'op-categorie', 'op-zaak', 'op-bron', 'op-label']) {
    const groepen = groepeerFn!(proefItems, m);
    assert.ok(Array.isArray(groepen) && groepen.length >= 1, `Порожнє групування для режиму ${m}`);
    const totaalInGroepen = groepen.reduce((s, g) => s + ((g.items || g.bestanden || []).length), 0);
    assert.ok(totaalInGroepen >= proefItems.length, `У режимі ${m} втрачено файли під час групування`);
  }
});

toets('L1-071', 'Живі ліниві мініатюри у BestandKaart.tsx звільняють пам’ять через revokeObjectURL при розмонтуванні', async () => {
  const kaartTekst = eisBestand('src/cloud-vnext/BestandKaart.tsx');
  assert.ok(kaartTekst.includes('miniatuur') || kaartTekst.includes('voorbeeld'), 'BestandKaart.tsx мусить підтримувати відмальовування живих мініатюр');
  assert.ok(kaartTekst.includes('revokeObjectURL') || kaartTekst.includes('miniatuur-maker'), 'BestandKaart.tsx мусить безпечно звільняти ObjectURL мініатюр');
});

toets('L1-072', 'Компонент HerkenningEnBelang.tsx відображає розпізнані реквізити, 4 рівні важливості з belangRedenen та кнопки підтвердження пропозиції', async () => {
  const hbTekst = eisBestand('src/cloud-vnext/HerkenningEnBelang.tsx');
  for (const veld of ['belangrijkheid', 'belangRedenen', 'bevestig', 'wijs-af']) {
    assert.ok(hbTekst.includes(veld) || hbTekst.includes(veld.replace('-', '')), `У HerkenningEnBelang.tsx відсутня обробка '${veld}'`);
  }
});

// ============================================================================
// Група 12. Можливість #12: Універсальна оболонка (12 родин форматів) та Панель ШІ
// ============================================================================

toets('L1-073', 'Єдина клієнтська оболонка CloudBestandWerkbank.tsx об’єднує перегляд, редагування, ШІ, коментарі, версії, vervangId та стан автозбереження', async () => {
  const wbTekst = eisBestand('src/cloud-vnext/CloudBestandWerkbank.tsx');
  assert.ok(wbTekst.includes('lazy(') || wbTekst.includes('React.lazy'), 'CloudBestandWerkbank.tsx мусить ліниво підключати вбудовані редактори');
  for (const kenmerk of ['concept', 'opmerkingen', 'versies', 'vervangId']) {
    assert.ok(wbTekst.includes(kenmerk), `У CloudBestandWerkbank.tsx відсутня інтеграція можливості '${kenmerk}'`);
  }
});

toets('L1-074', 'Підтримка родин форматів 1–5 в оболонці CloudBestandWerkbank.tsx (PDF, DOC/DOCX, XLS/XLSX/CSV, PPT/PPTX, TXT/MD)', async () => {
  const wbTekst = eisBestand('src/cloud-vnext/CloudBestandWerkbank.tsx');
  const gekoppeld = [
    wbTekst.includes('Pdf'),
    wbTekst.includes('RijkDocument') || wbTekst.includes('RichDocument') || wbTekst.includes('docx'),
    wbTekst.includes('Rekenblad') || wbTekst.includes('Spreadsheet') || wbTekst.includes('xlsx') || wbTekst.includes('csv'),
    wbTekst.includes('Presentatie') || wbTekst.includes('Presentation') || wbTekst.includes('pptx'),
    wbTekst.includes('markdown') || wbTekst.includes('tekst') || wbTekst.includes('txt'),
  ];
  assert.ok(gekoppeld.every(Boolean), 'У CloudBestandWerkbank.tsx не підключені всі 5 офісно-текстових родин форматів (PDF, DOCX, XLSX/CSV, PPTX, TXT/MD)');
});

toets('L1-075', 'Підтримка родин форматів 6–9 в оболонці CloudBestandWerkbank.tsx (JPG/PNG/WEBP/SVG, RAW з EXIF, потокове відео та аудіо)', async () => {
  const wbTekst = eisBestand('src/cloud-vnext/CloudBestandWerkbank.tsx');
  assert.ok(wbTekst.includes('svg') || wbTekst.includes('Afbeelding') || wbTekst.includes('Beeld'), 'Відсутня підтримка растрової/векторної графіки в оболонці');
  assert.ok(wbTekst.includes('raw-info') || wbTekst.includes('exif') || wbTekst.includes('raw'), 'Відсутня підтримка фотографічних RAW в оболонці');
  assert.ok(wbTekst.includes('media-deel') || (wbTekst.includes('video') && wbTekst.includes('audio')), 'Відсутня підтримка потокового відео й аудіо в оболонці');
});

toets('L1-076', 'Підтримка родин форматів 10–12 в оболонці CloudBestandWerkbank.tsx (ZIP/7Z/TAR з inpakken, код JSON/XML/YAML/HTML/CSS/JS/TS, EPUB та 3D/CAD)', async () => {
  const wbTekst = eisBestand('src/cloud-vnext/CloudBestandWerkbank.tsx');
  assert.ok(wbTekst.includes('inpakken') || wbTekst.includes('zevenzip') || wbTekst.includes('archief'), 'Відсутня підтримка архівів ZIP/7Z/TAR в оболонці');
  assert.ok(wbTekst.includes('Ebook') || wbTekst.includes('epub'), 'Відсутнє підключення переглядача електронних книг EPUB');
  assert.ok(wbTekst.includes('Cad') || wbTekst.includes('cad') || wbTekst.includes('stl'), 'Відсутнє підключення переглядача 3D/CAD');
});

toets('L1-077', 'Вкладка коментарів (сторінка/рядок, позначка вирішення) та історії версій у CloudBestandWerkbank.tsx', async () => {
  const wbTekst = eisBestand('src/cloud-vnext/CloudBestandWerkbank.tsx');
  assert.ok(wbTekst.includes('opmerking-bewaar') || wbTekst.includes('opmerkingBewaar') || wbTekst.includes('opmerkingen'), 'Відсутнє збереження коментарів у верстаті');
  assert.ok(wbTekst.includes('opmerking-oplossen') || wbTekst.includes('opmerkingOplossen') || wbTekst.includes('opgelost'), 'Відсутня дія вирішення коментаря у верстаті');
});

toets('L1-078', 'Безпечна робота з великими файлами у DetailPaneel.tsx та потоковий обрахунок SHA-256 у cloud-client.ts зі збереженням інваріантів', async () => {
  const dpTekst = eisBestand('src/cloud-vnext/DetailPaneel.tsx');
  const clTekst = eisBestand('src/cloud-vnext/cloud-client.ts');
  for (const inv of ['TE_GROOT', 'downloadMaxBytes', 'bijlage-weergave']) {
    assert.ok(dpTekst.includes(inv), `У DetailPaneel.tsx порушено обов’язковий інваріант '${inv}'`);
  }
  assert.ok(dpTekst.includes('CloudBestandWerkbank') || dpTekst.includes('media-deel') || dpTekst.includes('mediaDeel'), 'DetailPaneel.tsx має інтегрувати верстат та потокове медіа');
  assert.ok(clTekst.includes('shaVanBron') || clTekst.includes('stream') || clTekst.includes('slice'), 'cloud-client.ts має підтримувати безпечний поблоковий обрахунок SHA-256');
});

toets('L1-079', 'Контекстна панель ШІ src/cloud-vnext/CloudAiPaneel.tsx містить швидкі дії, вибір моделі та кошик джерел із кнопкою вилучення (uitgeslotenBronIds)', async () => {
  const aiPaneel = eisBestand('src/cloud-vnext/CloudAiPaneel.tsx');
  assert.ok(aiPaneel.includes('uitgeslotenBronIds'), 'CloudAiPaneel.tsx мусить підтримувати фізичне вилучення джерел через uitgeslotenBronIds');
  assert.ok(aiPaneel.includes('modellen') || aiPaneel.includes('model'), 'CloudAiPaneel.tsx мусить дозволяти вибір моделі ШІ');
  assert.ok(aiPaneel.includes('citaten'), 'CloudAiPaneel.tsx мусить відображати цитати фрагментів');
});

toets('L1-080', 'Повнорозмірний розділ ШІ src/cloud-vnext/onderdelen/AiRuimte.tsx підтримує роботу з кількома файлами/Справами та створення нового файла', async () => {
  const aiRuimte = eisBestand('src/cloud-vnext/onderdelen/AiRuimte.tsx');
  assert.ok(aiRuimte.includes('maak-bestand') || aiRuimte.includes('maakBestand') || aiRuimte.includes('CloudAiPaneel'), 'AiRuimte.tsx мусить підтримувати створення нового похідного файла у Cloud');
});

// ============================================================================
// Група 13. Можливість #13: Клієнтські Справи, Вхідні, Єдиний пошук та поштовий міст
// ============================================================================

toets('L1-081', 'Повноцінний робочий простір Справи ZaakWerkruimte.tsx + Werkruimtes.tsx містить усі секції §8 і зберігає інваріанти тестів', async () => {
  const zwTekst = eisBestand('src/cloud-vnext/ZaakWerkruimte.tsx');
  const wrTekst = eisBestand('src/cloud-vnext/onderdelen/Werkruimtes.tsx');

  for (const sectie of ['termijnen', 'betalingen', 'notities', 'aiSamenvatting', 'leden', 'gebeurtenissen']) {
    assert.ok(zwTekst.includes(sectie), `У ZaakWerkruimte.tsx відсутня секція Справи '${sectie}'`);
  }
  for (const inv of ['/api/owner/cloud/workspaces/create', 'sessieDienst', 'ecosystemTabContext', 'sourceOrigin']) {
    assert.ok(wrTekst.includes(inv), `У Werkruimtes.tsx порушено інваріант '${inv}'`);
  }
});

toets('L1-082', 'Навігаційний зв’язок між Справою (ZaakWerkruimte), списком файлів та Універсальною оболонкою (CloudBestandWerkbank / CloudAiPaneel)', async () => {
  const zwTekst = eisBestand('src/cloud-vnext/ZaakWerkruimte.tsx');
  const cpTekst = eisBestand('src/cloud-vnext/CloudPagina.tsx');
  assert.ok((zwTekst + cpTekst).includes('zaakId'), 'Контекст активної Справи zaakId має передаватися між Справою, верстатом файла та панеллю ШІ');
});

toets('L1-083', 'Клієнтський Центр вхідних PostvakIn.tsx працює через серверний маршрут /inkomend і надає всі 9 швидких дій обробки', async () => {
  const pvTekst = eisBestand('src/cloud-vnext/onderdelen/PostvakIn.tsx');
  assert.ok(pvTekst.includes('inkomend'), 'PostvakIn.tsx мусить підключатися до серверної черги /inkomend');
  for (const actie of ['plaats-in-zaak', 'bewaar-in-map', 'maak-taak', 'maak-herinnering', 'maak-mail-concept', 'voeg-samen', 'stel-uit', 'archiveer']) {
    assert.ok(pvTekst.includes(actie) || pvTekst.includes(actie.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())), `У PostvakIn.tsx відсутня швидка дія '${actie}'`);
  }
});

toets('L1-084', 'Розширений Єдиний пошук Zoeken.tsx містить фасетну панель реквізитів, швидкі дії та всі обов’язкові інваріанти ядра пошуку', async () => {
  const zkTekst = eisBestand('src/cloud-vnext/onderdelen/Zoeken.tsx');
  for (const inv of ["['cloud', 'drive'] as const", '{ cloud: true, drive: true }', 'bronnen: actief', '300', 'CLOUD_VNEXT_LIMIETEN.zoekMax', 'OCR', '5 хвилин']) {
    assert.ok(zkTekst.includes(inv), `У Zoeken.tsx втрачено інваріант '${inv}'`);
  }
  assert.ok(zkTekst.includes('instelling') && (zkTekst.includes('bedrag') || zkTekst.includes('valuta')) && zkTekst.includes('zaakId'), 'Zoeken.tsx мусить містити фасетні фільтри реквізитів');
});

toets('L1-085', 'Швидке збереження Vastleggen.tsx передає великі файли > 6 МБ у overdrachten().voegUploadToe, а Bron.tsx підтримує запис із локальним BronLaag', async () => {
  const vastTekst = eisBestand('src/cloud-vnext/onderdelen/Vastleggen.tsx');
  for (const inv of ['6 * 1024 * 1024', 'cloudClient.capture', 'OVERDRACHT_GRENZEN']) {
    assert.ok(vastTekst.includes(inv), `У Vastleggen.tsx втрачено інваріант '${inv}'`);
  }
  assert.ok(!vastTekst.includes('uploadMaxBytes'), 'У Vastleggen.tsx заборонено вживати ідентифікатор uploadMaxBytes за контрактом тесту');
  assert.ok(vastTekst.includes('voegUploadToe'), 'Vastleggen.tsx мусить скеровувати файли > 6 МБ у поблокову чергу voegUploadToe');

  const bronTekst = eisBestand('src/cloud-vnext/onderdelen/Bron.tsx');
  assert.ok(bronTekst.includes('BronLaag'), 'Bron.tsx мусить зберігати локальний BronLaag');
  assert.ok(!/from\s+['"]\.\.\/Laag['"]/.test(bronTekst), 'Bron.tsx не повинен імпортувати ../Laag');
  assert.ok(bronTekst.includes('hernoem') || bronTekst.includes('verplaats') || bronTekst.includes('upload'), 'Bron.tsx мусить підтримувати операції запису (CLD-UI-017)');
});

toets('L1-086', 'Поштовий діалог src/MailExternOpslaanDialoog.tsx дозволяє зберігати листи та вкладення напряму у власний Mijn Ruimte Cloud / Справу', async () => {
  const mailDialoog = eisBestand('src/MailExternOpslaanDialoog.tsx');
  assert.ok(mailDialoog.includes('inkomend') || mailDialoog.includes('/api/owner/cloud/vnext/') || mailDialoog.includes('zaakId'), 'MailExternOpslaanDialoog.tsx досі зберігає лише у Google Drive замість власного Cloud (CLD-INT-001)');
});

// ============================================================================
// Група 14. Можливість #14: 7-груповий Центр служб, Автоматизації, Доступ, Історія, Налаштування, src/merk/, docs/
// ============================================================================

toets('L1-087', 'Клієнтський Керівний центр зовнішніх служб Integraties.tsx відмальовує 7 груп × 8 полів стану, SFTP та зберігає SleutelsChecklist', async () => {
  const intTekst = eisBestand('src/cloud-vnext/onderdelen/Integraties.tsx');
  const intZonderComm = intTekst.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  assert.ok(intTekst.includes('export function SleutelsChecklist'), 'У Integraties.tsx мусить зберігатися export function SleutelsChecklist');
  assert.ok(intZonderComm.includes('MerkLogo'), 'Integraties.tsx мусить використовувати канонічний компонент MerkLogo');
  assert.ok(
    intZonderComm.includes('cloud-externe-catalogus') ||
      intZonderComm.includes('/vnext/diensten') ||
      intZonderComm.includes('dienstenOverzicht') ||
      intZonderComm.includes('EXTERNE_DIENST'),
    'Integraties.tsx ще не підключений до єдиного 7-групового каталогу зовнішніх служб (CLD-UI-018)',
  );
  assert.ok(
    /\bsftp\b|sftp-verbind|sftpVerbind/i.test(intZonderComm) &&
      (intZonderComm.includes('hostKeyFingerprint') || intZonderComm.includes('vingerafdruk') || intZonderComm.includes('fingerprint')),
    'Integraties.tsx мусить підтримувати підключення SFTP з перевіркою відбитка ключа сервера (CLD-INT-005 / CLD-UI-018)',
  );
});

toets('L1-088', 'Клієнтський розділ Розумних автоматизацій Automatiseringen.tsx містить візуальний конструктор правил, пробний прогін proef та журнал', async () => {
  const autoTekst = eisBestand('src/cloud-vnext/onderdelen/Automatiseringen.tsx');
  assert.ok(autoTekst.includes('proef'), 'Automatiseringen.tsx мусить надавати кнопку пробного випробування правила на прикладі (proef)');
  assert.ok(autoTekst.includes('bevestigingVereist') || autoTekst.includes('bevestig'), 'Automatiseringen.tsx мусить підтримувати режим ручного підтвердження дій');
  assert.ok(autoTekst.includes('geschiedenis'), 'Automatiseringen.tsx мусить відображати історію запусків правил');
});

toets('L1-089', 'Діалог DeelVenster.tsx та Gedeeld.tsx показують попередження чутливості з профілем одного натискання (7d + bekijken + пароль) і поширення Справ', async () => {
  const deelTekst = eisBestand('src/cloud-vnext/DeelVenster.tsx');
  const gedTekst = eisBestand('src/cloud-vnext/onderdelen/Gedeeld.tsx');
  assert.ok(deelTekst.includes('gevoeligWaarschuwing') || deelTekst.includes('aanbevolenProfiel'), 'DeelVenster.tsx мусить показувати попередження конфіденційності gevoeligWaarschuwing (CLD-UI-027)');
  assert.ok((deelTekst + gedTekst).includes('7d') && (deelTekst + gedTekst).includes('bekijken'));
});

toets('L1-090', 'Розділи Activiteit.tsx (/activiteit) та Instellingen.tsx (/instellingen) реалізують хронологію за акторами та керування категоріями й межами ШІ', async () => {
  const actTekst = eisBestand('src/cloud-vnext/onderdelen/Activiteit.tsx');
  const instTekst = eisBestand('src/cloud-vnext/onderdelen/Instellingen.tsx');
  assert.ok(actTekst.includes('gebeurtenissen'), 'Activiteit.tsx мусить відображати єдину хронологію подій простору');
  assert.ok(instTekst.includes('categorie') && instTekst.includes('ai'), 'Instellingen.tsx мусить дозволяти налаштування життєвих категорій та меж дозволів ШІ');
});

toets('L1-091', 'Усі знаки з shared/cloud-externe-catalogus.ts присутні в єдиному реєстрі src/merk/, а в src/cloud-vnext/** імпортується виключно MerkLogo', async () => {
  const catMod = await laadTsModule<Record<string, any>>('shared/cloud-externe-catalogus.ts');
  const tabelMod = await laadTsModule<{ MERKEN: Record<string, unknown> }>('src/merk/merk-tabel.ts');
  const logosMod = await laadTsModule<{ LOGOS: Record<string, unknown> }>('src/merk/merk-logos.ts');
  const offMod = await laadTsModule<{ OFFICIEEL_SLEUTELS: ReadonlySet<string> }>('src/merk/officieel-sleutels.ts');
  const regMod = await laadTsModule<{ merkSleutel: (v: unknown) => string; MERK_DOMEIN: Record<string, string> }>('src/merk/merk-register.ts');

  assert.ok(tabelMod.MERKEN && typeof tabelMod.MERKEN === 'object');
  assert.ok(logosMod.LOGOS && typeof logosMod.LOGOS === 'object');
  assert.ok(offMod.OFFICIEEL_SLEUTELS instanceof Set);

  const diensten = (Object.values(catMod).find(
    (v) => Array.isArray(v) && v.length >= 25 && v.every((d) => d && typeof d === 'object' && ('merk' in d || 'merkSleutel' in d)),
  ) || []) as Array<Record<string, any>>;
  assert.ok(diensten.length >= 25);

  for (const d of diensten) {
    const ruwSleutel = String(d.merk || d.merkSleutel || '');
    const s = regMod.merkSleutel(ruwSleutel);
    const inRegister =
      Boolean(s) &&
      (s in tabelMod.MERKEN || s in logosMod.LOGOS || offMod.OFFICIEEL_SLEUTELS.has(s) || s in regMod.MERK_DOMEIN);
    assert.ok(
      inRegister,
      `Ключ знака '${ruwSleutel}' (нормалізований '${s}') зі служби '${d.id}' відсутній у єдиному реєстрі src/merk/ (MERKEN / LOGOS / OFFICIEEL_SLEUTELS / MERK_DOMEIN)`,
    );
  }

  const loopDoorTsx = (mapPad: string): string[] => {
    const vol = resolve(WORTEL, mapPad);
    if (!existsSync(vol)) return [];
    const uit: string[] = [];
    for (const e of readdirSync(vol, { withFileTypes: true })) {
      const sub = `${mapPad}/${e.name}`;
      if (e.isDirectory()) uit.push(...loopDoorTsx(sub));
      else if (e.name.endsWith('.tsx') || e.name.endsWith('.ts')) uit.push(sub);
    }
    return uit;
  };

  for (const f of loopDoorTsx('src/cloud-vnext')) {
    const t = readFileSync(resolve(WORTEL, f), 'utf8');
    if (t.includes('/merk/')) {
      assert.ok(!/\/merk\/Merk(?:['"]|\.tsx)/.test(t), `Файл ${f} імпортує Merk замість канонічного MerkLogo`);
    }
  }
});

toets('L1-092', 'Нові розділи Cloud зареєстровані у scripts/zoek-ui-catalogus.mjs та shared/zoek-ui-knoppen.generated.ts, а документація docs/ має пари uk + nl', async () => {
  const zoekCatScript = eisBestand('scripts/zoek-ui-catalogus.mjs');
  const zoekGen = eisBestand('shared/zoek-ui-knoppen.generated.ts');
  for (const cloudPlek of [
    'cloud-vnext/onderdelen/Automatiseringen',
    'cloud-vnext/onderdelen/Activiteit',
    'cloud-vnext/onderdelen/Instellingen',
    'cloud-vnext/onderdelen/AiRuimte',
  ]) {
    assert.ok(
      zoekCatScript.includes(cloudPlek) && (zoekGen.includes(cloudPlek) || zoekGen.toLowerCase().includes(cloudPlek.toLowerCase())),
      `Новий розділ ${cloudPlek} не внесено до scripts/zoek-ui-catalogus.mjs та shared/zoek-ui-knoppen.generated.ts (⌘K)`,
    );
  }

  const cloudDocParen = readdirSync(resolve(WORTEL, 'docs'), { recursive: true })
    .map((x) => String(x))
    .filter((x) => /cloud|хмар|slimme-ruimte/i.test(x) && (x.endsWith('.uk.md') || x.endsWith('.nl.md')));
  const ukDocs = cloudDocParen.filter((x) => x.endsWith('.uk.md'));
  const nlDocs = cloudDocParen.filter((x) => x.endsWith('.nl.md'));
  assert.ok(ukDocs.length >= 1 && nlDocs.length >= 1, 'У docs/ мусить бути оновлена парна двомовна документація простору Cloud (.uk.md та .nl.md)');
});

// ============================================================================
// Група 15. Можливість #15: Швидкодія SQL (2000 записів), змінні оформлення tokens.css, прапорець та імена файлів
// ============================================================================

toets('L1-093', 'Швидкодія реляційного SQL-переліку й фільтрації на 2 000 записах у app.cloud_bestanden_meta становить < 150 мс', async () => {
  const omg = await haalOmgeving();
  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');

  const kolRes = await sys.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'cloud_bestanden_meta'`,
  );
  assert.ok((kolRes.rowCount || 0) > 0, 'Таблиця app.cloud_bestanden_meta ще не створена');

  const klPerf = omg.maakKlant('prestatie-klant', 39);
  const perfUid = await klPerf.aanmelden('sub-cloud002-perf', 'prestatie@aanvaarding.test', 'cloud');
  await sys.query(
    `UPDATE app.records SET data = data || '{"status":"approved","role":"member","accessLevel":"full"}'::jsonb WHERE tbl = 'users' AND id = $1`,
    [perfUid],
  );

  // Пакетний засів 2 000 метазаписів для перевірки індексованої фільтрації PostgreSQL
  await sys.query(
    `INSERT INTO app.cloud_bestanden_meta (id, user_id, ruimte, naam, mime, soort, bytes, sha256, categorie_id, belangrijkheid)
     SELECT 'perf-item-' || g::text, $1, 'prive', 'документ-' || g::text || '.pdf', 'application/pdf', 'pdf', 4096,
            repeat('a', 64),
            CASE WHEN g % 4 = 0 THEN 'financien' ELSE 'werk' END,
            CASE WHEN g % 10 = 0 THEN 'dringend' ELSE 'gewoon' END
       FROM generate_series(1, 2000) AS g
     ON CONFLICT (id) DO NOTHING`,
    [perfUid],
  );

  try {
    // Прогрівальний виклик і точний замір часу індексованої вибірки
    await klPerf.cloudPost('/api/owner/cloud/vnext/bestanden', { categorieId: 'financien', belangrijkheid: 'dringend' });
    const t0 = performance.now();
    const res = await klPerf.cloudPost('/api/owner/cloud/vnext/bestanden', {
      categorieId: 'financien',
      belangrijkheid: 'dringend',
    });
    const duurMs = performance.now() - t0;
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.bestanden) && res.data.bestanden.length > 0, 'Фільтрований запит на 2 000 записах мусить повернути збіги');
    assert.ok(duurMs < 150, `Запит переліку на 2 000 записах тривав ${duurMs.toFixed(1)} мс (очікувалося < 150 мс завдяки SQL-індексам)`);
  } finally {
    await sys.query(`DELETE FROM app.cloud_bestanden_meta WHERE user_id = $1 AND id LIKE 'perf-item-%'`, [perfUid]).catch(() => undefined);
  }
});

toets('L1-094', 'Таблиця стилів верстата src/cloud-vnext/cloud-vnext-werkbank.css використовує виключно змінні tokens.css без #hex, !important і position: fixed', async () => {
  const wbCss = eisBestand('src/cloud-vnext/cloud-vnext-werkbank.css');
  const zonderCommentaar = wbCss.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!zonderCommentaar.includes('!important'), 'У cloud-vnext-werkbank.css заборонено використовувати !important');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(zonderCommentaar), 'У cloud-vnext-werkbank.css заборонені сирі #hex-кольори — лише змінні tokens.css');
  assert.ok(!/position\s*:\s*fixed/i.test(zonderCommentaar), 'У cloud-vnext-werkbank.css заборонені нові правила position: fixed');
  assert.ok(zonderCommentaar.includes('var(--'), 'cloud-vnext-werkbank.css мусить опиратися на семантичні змінні оформлення var(--...)');
});

toets('L1-095', 'Прапорець "cloud-slimme-ruimte-v1" при false зберігає всі явні дії користувача, а при true вмикає фоновий автозапуск розпізнавання й правил', async () => {
  const omg = await haalOmgeving();
  const { getPool } = await import('../../server/platform/pg.ts');
  const { vlagGeheugenLeeg } = await import('../../backend/vlaggen.ts');
  const sys = getPool('systeem');

  // 1. Прапорець вимкнений (false) — явні дії розпізнавання й Справ працюють
  await sys.query("UPDATE app.feature_flags SET aan = false, standaard = false WHERE sleutel = 'cloud-slimme-ruimte-v1'");
  vlagGeheugenLeeg();

  const upHandmatig = await omg.uploadBestand(
    omg.klantA,
    'ручне-при-вимкненому-прапорці.txt',
    'text/plain',
    Buffer.from('Christelijke Mutualiteit (CM) — рахунок EUR 60,00', 'utf8'),
  );
  const handRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: upHandmatig.bestandId });
  assert.equal(handRes.status, 200, 'Явна дія користувача мусить працювати при вимкненому фоновому прапорці');

  // 2. Прапорець увімкнений (true) — завантаження нового файла проактивно створює розпізнавання автоматично
  await sys.query(
    `INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage, gebruikers)
     VALUES ('cloud-slimme-ruimte-v1', 'Розумний простір Cloud', true, true, 100, '{}')
     ON CONFLICT (sleutel) DO UPDATE SET aan = true, standaard = true, percentage = 100`,
  );
  vlagGeheugenLeeg();

  const upAuto = await omg.uploadBestand(
    omg.klantA,
    'авто-при-увімкненому-прапорці.txt',
    'text/plain',
    Buffer.from('Christelijke Mutualiteit (CM) — автоматичне розпізнавання EUR 115,00. IBAN BE68539007547034', 'utf8'),
  );
  assert.equal(upAuto.status, 200);

  // Даємо коротке вікно для завершення фонового авторозпізнавання після klaar
  await new Promise((r) => setTimeout(r, 150));
  const leesAuto = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'lees', bestandId: upAuto.bestandId });
  assert.equal(leesAuto.status, 200);
  const rAuto = (leesAuto.data.herkenning || leesAuto.data.resultaat || leesAuto.data) as Record<string, any>;
  assert.equal(rAuto.bedragCenten, 11500, 'При увімкненому прапорці cloud-slimme-ruimte-v1 розпізнавання мусить запускатися автоматично під час завантаження');
});

toets('L1-096', 'Усі імена нових файлів простору Cloud у shared/, backend/, src/cloud-vnext/, migrations/, scripts/ та tests/ відповідають kaart-controle.mjs', async () => {
  const r = spawnSync(process.execPath, [resolve(WORTEL, 'scripts/kaart-controle.mjs')], {
    cwd: WORTEL,
    encoding: 'utf8',
    timeout: 90_000,
    maxBuffer: 32 * 1024 * 1024,
  });
  const uitvoer = `${r.stdout || ''}\n${r.stderr || ''}`;
  assert.equal(r.status, 0, `Сторож імен файлів kaart-controle.mjs виявив порушення:\n${uitvoer}`);

  // Додатково перевіряємо відсутність попереджень на будь-якому файлі нашого завдання
  const waarschuwingRegels = uitvoer
    .split(/\r?\n/)
    .filter((l) => /waarschuwing|попередження/i.test(l) && /cloud-002|slimme|werkbank|zaken|herkenning/i.test(l));
  assert.deepEqual(waarschuwingRegels, [], `Виявлено англомовні попередження в іменах нових файлів: ${waarschuwingRegels.join('; ')}`);
  assert.ok(relative(WORTEL, resolve(WORTEL, 'scripts/cloud-002-aanvaarding.mjs')).endsWith('.mjs'));
});

export async function main(): Promise<number> {
  assert.equal(totaalToetsen, 96, `Рівень 1 повинен реєструвати рівно 96 перевірок, але зареєстровано ${totaalToetsen}`);
  let code = 1;
  try {
    code = await basisMain();
  } finally {
    if (omgevingBelofte) {
      const omg = await omgevingBelofte.catch(() => null);
      await omg?.sluit().catch(() => undefined);
    } else {
      ruimZelfstandigOp();
    }
  }
  console.log(
    `CLOUD_002_LAAG_VERSLAG:${JSON.stringify({
      laag: 1,
      totaal: totaalToetsen,
      geslaagd: geslaagdeToetsen,
      gefaald: gefaaldeToetsen,
    })}`,
  );
  return code;
}
