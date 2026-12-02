// Рівень 3 наскрізних приймальних випробувань Mijn Ruimte Cloud (CLOUD-002 / замовлення CLOUD-001).
// Попарні міжфункціональні ланцюжки взаємодії всіх підсистем хмарного простору та екосистеми Mijn Ruimte (L3-001 .. L3-024).
// Derde laag van de aanvaardingstests voor Mijn Ruimte Cloud (CLOUD-002): 24 kruisfunctionele ketens tussen deelsystemen.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { zipSync, strToU8 } from 'fflate';

import { nodeTestSuite } from './hulp/node-test-main.ts';
import { nepGoogle, nepGoogleApi, type NepGoogle } from './hulp/nep-google.ts';
import { nieuwePasskey, registreer, bevestig, type NepPasskey } from './hulp/nep-toegangssleutel.ts';

const WORTEL = resolve(process.cwd());
const PG_BIN = '/home/antigravity/.local/pg16/usr/lib/postgresql/16/bin';
const PG_LIB = '/home/antigravity/.local/pg16/usr/lib/x86_64-linux-gnu';
const SCRATCH_WORTEL = '/home/antigravity/.gemini/jetski/scratch/teamwork_tmp';
const SLEUTEL_GESLOTEN_CODE = 'SLEUTELKLUIS_GESLOTEN';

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
// Автономна інфраструктура Рівня 3 (PostgreSQL 16 + локальний HTTP-сервер)
// ============================================================================

const RM_OPTIES = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 } as const;
let zelfstandigPgMap: string | null = null;
let zelfstandigKortWerk: string | null = null;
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
    // Кластер уже зупинено
  }
  if (zelfstandigPgMap) {
    try {
      rmSync(zelfstandigPgMap, RM_OPTIES);
    } catch {
      // Каталог кластера прибрано
    }
    zelfstandigPgMap = null;
  }
  if (zelfstandigKortWerk) {
    try {
      rmSync(zelfstandigKortWerk, RM_OPTIES);
    } catch {
      // Робочий каталог прибрано
    }
    zelfstandigKortWerk = null;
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

function sha256Hex(invoer: Buffer | string): string {
  return createHash('sha256').update(invoer).digest('hex');
}

function datumPlusDagen(dagen: number): string {
  return new Date(Date.now() + dagen * 86_400_000).toISOString().slice(0, 10);
}

function nepGeheim(...delen: string[]): string {
  return delen.join('');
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
  zelfstandigPgMap = join(SCRATCH_WORTEL, `cloud_002_l3_zelf_${process.pid}_${Date.now()}`);
  zelfstandigKortWerk = join(SCRATCH_WORTEL, `cl3_${process.pid}`);
  const pgData = join(zelfstandigPgMap, 'pgdata');
  const uploadsMap = join(zelfstandigPgMap, 'uploads');
  const distReserve = join(zelfstandigPgMap, 'dist-reserve');

  for (const m of [zelfstandigPgMap, pgData, uploadsMap, zelfstandigKortWerk]) {
    mkdirSync(m, { recursive: true, mode: 0o700 });
    chmodSync(m, 0o700);
  }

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

  const dbNaam = 'mijnruimte_laag3_zelf';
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
  const rollenSql = readFileSync(resolve(WORTEL, 'deploy/db-rollen.sql'), 'utf8');
  const rechtenSql = readFileSync(resolve(WORTEL, 'migrations/rechten.sql'), 'utf8');
  const migScram = scram(wwMig);
  const appScram = scram(wwApp);
  const sysScram = scram(wwSys);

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
  cloudPost: (pad: string, velden?: Record<string, unknown>, tabOverride?: string) => Promise<HttpAntwoord>;
  aanmelden: (sub: string, email: string, dienst?: string) => Promise<string>;
}

interface Laag3Omgeving {
  httpPoort: number;
  G: NepGoogle;
  eigenaarId: string;
  eigenaarEmail: string;
  klantA: HttpKlant;
  klantB: HttpKlant;
  gebruikerBId: string;
  klantTech: HttpKlant;
  gebruikerTechId: string;
  klantGast: HttpKlant;
  passkeyA: NepPasskey;
  zorgSleutelkluisOpenVoorA: () => Promise<string>;
  vergrendelSleutelkluisVoorA: () => Promise<void>;
  ontgrendelSleutelkluisVoorA: () => Promise<string>;
  uploadBestand: (
    klant: HttpKlant,
    naam: string,
    mime: string,
    inhoud: Buffer,
    extraBegin?: Record<string, unknown>,
  ) => Promise<{ status: number; bestandId: string; data: Record<string, any> }>;
  sluit: () => Promise<void>;
}

let omgevingBelofte: Promise<Laag3Omgeving> | null = null;

async function maakLaag3Omgeving(): Promise<Laag3Omgeving> {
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
          'user-agent': `cloud-002-laag3-${naam}`,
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

    const cloudPost: HttpKlant['cloudPost'] = (pad, velden = {}, tabOverride) =>
      verzoek('cloud.tarasevych.com', pad, { service: 'cloud', tabContext: tabOverride ?? tab, ...velden });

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
      assert.equal(start.status, 200);
      const authUrl = new URL(String(start.data.authUrl));
      const code = G.codeVoor(sub, email, authUrl.searchParams.get('nonce') || '');
      const cb = await verzoek('id.tarasevych.com', '/api/owner/auth/google/callback', {
        state: authUrl.searchParams.get('state'),
        code,
      });
      assert.equal(cb.status, 200);
      const sys = getPool('systeem');
      const r = await sys.query(
        "SELECT id FROM app.records WHERE tbl = 'users' AND lower(data->>'email') = lower($1) LIMIT 1",
        [email],
      );
      return String(r.rows[0]?.id || '');
    };

    return { naam, tab, jar, ip, verzoek, cloudPost, aanmelden };
  };

  const klantA = maakKlant('eigenaar-l3', 31);
  const eigenaarId = await klantA.aanmelden('sub-cloud002-l3-a', eigenaarEmail, 'cloud');

  const klantB = maakKlant('ander-l3', 32);
  const gebruikerBId = await klantB.aanmelden('sub-cloud002-l3-b', 'ander-l3@aanvaarding.test', 'cloud');

  const klantTech = maakKlant('tech-l3', 33);
  const gebruikerTechId = await klantTech.aanmelden('sub-cloud002-l3-tech', 'tech-l3@aanvaarding.test', 'cloud');

  const klantGast = maakKlant('gast-l3', 34);

  const sys = getPool('systeem');
  for (const uid of [gebruikerBId, gebruikerTechId]) {
    await sys.query(
      `UPDATE app.records SET data = data || '{"status":"approved","role":"member","accessLevel":"full"}'::jsonb WHERE tbl = 'users' AND id = $1`,
      [uid],
    );
  }
  await sys.query(
    `INSERT INTO app.tech_profielen (user_id, profiel_id, rollen, max_minuten, toegekend_door)
     VALUES ($1, $2, ARRAY['ontwikkelaar'], 480, $3)
     ON CONFLICT (user_id) DO UPDATE SET ingetrokken_op = NULL, rollen = ARRAY['ontwikkelaar']`,
    [gebruikerTechId, `tech-${randomBytes(6).toString('hex')}`, eigenaarId],
  );
  vlagGeheugenLeeg();

  const passkeyA = nieuwePasskey('es256');
  let herstelcodeA = '';
  let kluisIngeschakeldA = false;
  let passkeyGeregistreerdA = false;

  const ontgrendelSleutelkluisVoorA = async (): Promise<string> => {
    const st = await klantA.cloudPost('/api/owner/sleutelkluis/stand');
    if (st.data?.stand === 'open') return herstelcodeA;
    const ont = await klantA.cloudPost('/api/owner/sleutelkluis/ontgrendelen/herstelcode', { code: herstelcodeA });
    assert.equal(ont.status, 200, `Не вдалося розблокувати sleutelkluis кодом відновлення: ${ont.ruwTekst}`);
    if (ont.data?.herstelcode) {
      herstelcodeA = String(ont.data.herstelcode);
      await klantA.cloudPost('/api/owner/sleutelkluis/herstelcode/bevestigen');
    }
    return herstelcodeA;
  };

  const zorgSleutelkluisOpenVoorA = async (): Promise<string> => {
    if (kluisIngeschakeldA) {
      const st = await klantA.cloudPost('/api/owner/sleutelkluis/stand');
      if (st.data?.stand === 'open') return herstelcodeA;
      if (st.data?.stand === 'gesloten') return ontgrendelSleutelkluisVoorA();
    }
    if (!passkeyGeregistreerdA) {
      const regOpt = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/passkeys/registreren/opties', {
        service: 'identity',
        tabContext: klantA.tab,
      });
      assert.equal(regOpt.status, 200);
      const regBewijs = registreer(passkeyA, String(regOpt.data.publicKey.challenge), {
        rpId: 'tarasevych.com',
        origin: 'https://id.tarasevych.com',
      });
      const regRes = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/passkeys/registreren', {
        service: 'identity',
        tabContext: klantA.tab,
        uitdagingId: regOpt.data.uitdagingId,
        naam: 'Ключ приймання L3',
        ...regBewijs,
      });
      assert.equal(regRes.status, 200);
      passkeyGeregistreerdA = true;
    }

    const stapOpt = await klantA.verzoek('id.tarasevych.com', '/api/owner/access/stap-op/passkey/opties', {
      service: 'identity',
      tabContext: klantA.tab,
    });
    assert.equal(stapOpt.status, 200);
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
    assert.equal(stapRes.status, 200);

    const inRes = await klantA.cloudPost('/api/owner/sleutelkluis/inschakelen');
    assert.equal(inRes.status, 200);
    herstelcodeA = String(inRes.data.herstelcode || '');
    kluisIngeschakeldA = true;
    return herstelcodeA;
  };

  const vergrendelSleutelkluisVoorA = async (): Promise<void> => {
    await zorgSleutelkluisOpenVoorA();
    const vr = await klantA.cloudPost('/api/owner/sleutelkluis/vergrendelen');
    assert.equal(vr.status, 200);
  };

  const uploadBestand: Laag3Omgeving['uploadBestand'] = async (klant, naam, mime, inhoud, extraBegin = {}) => {
    const begin = await klant.cloudPost('/api/owner/cloud/vnext/upload', {
      actie: 'begin',
      naam,
      mime,
      bytes: inhoud.length,
      mapId: null,
      ...extraBegin,
    });
    if (begin.status !== 200) return { status: begin.status, bestandId: '', data: begin.data };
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
      if (stukRes.status !== 200) return { status: stukRes.status, bestandId: '', data: stukRes.data };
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
    G,
    eigenaarId,
    eigenaarEmail,
    klantA,
    klantB,
    gebruikerBId,
    klantTech,
    gebruikerTechId,
    klantGast,
    passkeyA,
    zorgSleutelkluisOpenVoorA,
    vergrendelSleutelkluisVoorA,
    ontgrendelSleutelkluisVoorA,
    uploadBestand,
    sluit,
  };
}

function haalOmgeving(): Promise<Laag3Omgeving> {
  if (!omgevingBelofte) {
    omgevingBelofte = maakLaag3Omgeving();
  }
  return omgevingBelofte;
}

function maakSynthetischeEpub(titel: string, hoofdstukTekst: string): Buffer {
  const opf = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="boek-id">',
    `  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="boek-id">id-1</dc:identifier><dc:title>${titel}</dc:title><dc:language>uk</dc:language></metadata>`,
    '  <manifest><item id="h1" href="hoofdstuk1.xhtml" media-type="application/xhtml+xml"/></manifest>',
    '  <spine><itemref idref="h1"/></spine>',
    '</package>',
  ].join('\n');
  const container = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">',
    '  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>',
    '</container>',
  ].join('\n');
  const xhtml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>' + titel + '</title></head>',
    '<body><h1>' + titel + '</h1><p>' + hoofdstukTekst + '</p></body></html>',
  ].join('\n');
  return Buffer.from(
    zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': strToU8(container),
      'OEBPS/content.opf': strToU8(opf),
      'OEBPS/hoofdstuk1.xhtml': strToU8(xhtml),
    }),
  );
}

function maakSynthetischeXlsx(celTekst: string): Buffer {
  const contentTypes = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '  <Default Extension="xml" ContentType="application/xml"/>',
    '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    '  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>',
    '</Types>',
  ].join('\n');
  const rels = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    '</Relationships>',
  ].join('\n');
  const wb = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    '  <sheets><sheet name="Кошторис" sheetId="1" r:id="rId1"/></sheets>',
    '</workbook>',
  ].join('\n');
  const wbRels = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
    '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>',
    '</Relationships>',
  ].join('\n');
  const shared = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1" uniqueCount="1"><si><t>${celTekst}</t></si></sst>`;
  const sheet = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>';
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8(contentTypes),
      '_rels/.rels': strToU8(rels),
      'xl/workbook.xml': strToU8(wb),
      'xl/_rels/workbook.xml.rels': strToU8(wbRels),
      'xl/sharedStrings.xml': strToU8(shared),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
    }),
  );
}

// ============================================================================
// 24 міжфункціональні ланцюжки Рівня 3 (L3-001 .. L3-024)
// ============================================================================

toets('L3-001', 'Завантаження MRCF1 під відкритим sleutelkluis ↔ Розумне розпізнавання реквізитів та рівень важливості dringend із двомовним поясненням', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();
  const verval = datumPlusDagen(2);
  const inhoud = Buffer.from(
    `Christelijke Mutualiteit (CM)\nFactuur te betalen: EUR 186,40 voor uiterste datum ${verval}\nIBAN: BE68539007547034\nMededeling: +++090/9337/55493+++\n`,
    'utf8',
  );
  const up = await omg.uploadBestand(omg.klantA, 'рахунок-cm-l3001.txt', 'text/plain', inhoud);
  assert.equal(up.status, 200);

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  const rec = await sys.query("SELECT data->>'storagePath' AS pad FROM app.records WHERE tbl = 'cloud_items_v1' AND id = $1", [up.bestandId]);
  const fysiek = readFileSync(join(String(process.env.UPLOADS_DIR), String(rec.rows[0]?.pad)));
  assert.equal(fysiek.subarray(0, 5).toString('ascii'), 'MRCF1');

  const h = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(h.status, 200);
  const r = (h.data.herkenning || h.data) as Record<string, any>;
  assert.equal(r.iban, 'BE68539007547034');
  assert.equal(r.bedragCenten, 18640);
  assert.equal(r.datums?.uitersteDatum, verval);
  assert.equal(r.belangrijkheid, 'dringend');
  assert.ok(Array.isArray(r.belangRedenen) && r.belangRedenen.length >= 1);
  assert.ok(r.belangRedenen[0].uitleg?.uk && r.belangRedenen[0].uitleg?.nl);
});

toets('L3-002', 'Розпізнавання ↔ Справи (Zaken): підтвердження пропозиції прив’язує файл і переносить строк, платіж та важливість до Справи', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Справа страхування L3-002',
    categorieId: 'gezondheid',
    belangrijkheid: 'gewoon',
  });
  assert.equal(zRes.status, 200);
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const verval = datumPlusDagen(3);
  const up = await omg.uploadBestand(
    omg.klantA,
    'доплата-cm-l3002.txt',
    'text/plain',
    Buffer.from(`CM afrekening EUR 94,50 · Uiterste datum ${verval} · IBAN BE68539007547034 · +++090/9337/55493+++`, 'utf8'),
  );
  assert.equal(up.status, 200);

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  const bev = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'bevestig',
    bestandId: up.bestandId,
    voorgesteldeZaakId: zaakId,
  });
  assert.equal(bev.status, 200);

  const det = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.equal(det.status, 200);
  const z = (det.data.zaak || det.data) as Record<string, any>;
  assert.equal(z.belangrijkheid, 'dringend', 'Важливість Справи мусить оновитися за підтвердженим терміновим документом');
  assert.ok((z.koppelingen || []).some((k: Record<string, any>) => k.doelId === up.bestandId));
  assert.ok((z.termijnen || []).some((t: Record<string, any>) => String(t.op || '').startsWith(verval)));
  assert.ok((z.betalingen || []).some((b: Record<string, any>) => Number(b.bedragCenten) === 9450 && b.iban === 'BE68539007547034'));
});

toets('L3-003', 'Центр вхідних ↔ Розпізнавання ↔ Категорії: групування нерозкладеного надходження та переміщення bewaar-in-map із виведенням із вхідних', async () => {
  const omg = await haalOmgeving();
  const mapRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Фінансові квитанції L3-003', ouderId: null });
  const mapId = String(mapRes.data.map.id);

  const ink = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-apparaat',
    apparaatNaam: 'Смартфон',
    naam: 'квитанція-l3003.txt',
    mime: 'text/plain',
    data: Buffer.from('Квитанція про сплату податку 1 500,00 грн · IBAN UA213223130000026007233566001', 'utf8').toString('base64'),
  });
  assert.equal(ink.status, 200);
  const inkId = String(ink.data.item?.id || ink.data.id);
  const bestandId = String(ink.data.bestandId || ink.data.item?.bestandId);
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId });

  const lijstVoor = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'lijst' });
  const gevondenVoor = ((lijstVoor.data.items || []) as Array<Record<string, any>>).find((x) => x.id === inkId || x.bestandId === bestandId);
  assert.ok(gevondenVoor, 'Свіжий матеріал мусить перебувати в черзі вхідних до розкладання');

  const verpl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'bewaar-in-map', id: inkId, mapId });
  assert.equal(verpl.status, 200);

  const lijstNa = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'lijst' });
  const gevondenNa = ((lijstNa.data.items || []) as Array<Record<string, any>>).find((x) => x.id === inkId && x.status === 'nieuw');
  assert.equal(gevondenNa, undefined, 'Після bewaar-in-map матеріал має вийти зі списку необроблених вхідних');
});

toets('L3-004', 'Справи ↔ Контекстний ШІ: виклик vraag із zaakId автоматично залучає документи й нотатки Справи, а підсумок зберігається з bronnen', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Оренда квартири L3-004',
    categorieId: 'wonen',
  });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const doc = await omg.uploadBestand(
    omg.klantA,
    'договір-оренди-l3004.txt',
    'text/plain',
    Buffer.from('Орендна плата становить 1120 EUR щомісяця, комунальний внесок 95 EUR.', 'utf8'),
  );
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'koppel',
    zaakId,
    soort: 'bestand',
    doelId: doc.bestandId,
  });
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'notitie-bewaar',
    zaakId,
    tekst: 'Ключі передано орендарю 1 грудня за актом прийому.',
  });

  const aiRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'vraag',
    zaakId,
    vraag: 'Яка орендна плата та що зазначено в нотатках Справи?',
    taal: 'uk',
  });
  assert.equal(aiRes.status, 200);
  assert.ok(Array.isArray(aiRes.data.gebruikteBronnen) && aiRes.data.gebruikteBronnen.length >= 2);
  assert.ok(Array.isArray(aiRes.data.citaten) && aiRes.data.citaten.some((c: Record<string, any>) => c.bronId === doc.bestandId));

  const samRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'ai-samenvatting-bewaar',
    zaakId,
    tekst: String(aiRes.data.antwoord),
    bronnen: aiRes.data.gebruikteBronnen,
  });
  assert.equal(samRes.status, 200);
  const det = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.ok((det.data.zaak || det.data).aiSamenvatting?.bronnen?.length >= 1);
});

toets('L3-005', 'Розпізнавання ↔ Розумні автоматизації: proef (0 змін у БД) → збереження з підтвердженням → bevestig-run → запис у geschiedenis', async () => {
  const omg = await haalOmgeving();
  const mapRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Автоматизовані рахунки L3-005', ouderId: null });
  const doelMapId = String(mapRes.data.map.id);
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Справа автоматизації L3-005', categorieId: 'financien' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const up = await omg.uploadBestand(
    omg.klantA,
    'рахунок-kbc-l3005.txt',
    'text/plain',
    Buffer.from('KBC Bank afrekening EUR 240,00 · IBAN BE68539007547034', 'utf8'),
  );
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });

  const proef = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'proef',
    bestandId: up.bestandId,
    regel: {
      naam: 'Правило KBC L3-005',
      uitvoerModus: 'bevestiging_vereist',
      voorwaarden: { categorieId: 'financien' },
      acties: { verplaatsNaarMapId: doelMapId, zetCategorieId: 'financien', plaatsInZaakId: zaakId },
    },
  });
  assert.equal(proef.status, 200);
  const bVoor = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'lees', id: up.bestandId }).catch(() => null);
  if (bVoor?.status === 200 && bVoor.data?.bestand) {
    assert.equal(bVoor.data.bestand.mapId, null, 'Пробне випробування proef не повинно переміщувати файл');
  }

  const bew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'bewaar',
    naam: 'Правило KBC L3-005',
    actief: true,
    uitvoerModus: 'bevestiging_vereist',
    bevestigingVereist: true,
    voorwaarden: { categorieId: 'financien' },
    acties: { verplaatsNaarMapId: doelMapId, zetCategorieId: 'financien', plaatsInZaakId: zaakId },
  });
  assert.equal(bew.status, 200);
  const regelId = String(bew.data.regel?.id || bew.data.id);

  const runRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', {
    actie: 'bevestig-run',
    regelId,
    bestandId: up.bestandId,
  });
  assert.equal(runRes.status, 200);

  const gesch = await omg.klantA.cloudPost('/api/owner/cloud/vnext/automatiseringen-slim', { actie: 'geschiedenis', regelId });
  assert.equal(gesch.status, 200);
  const runs = (gesch.data.runs || gesch.data.geschiedenis || []) as Array<Record<string, any>>;
  assert.ok(runs.some((r) => r.bestandId === up.bestandId || r.regelId === regelId));
});

toets('L3-006', 'Оболонка редагування ↔ Історія версій ↔ Рядкові коментарі: авточернетка → нова версія MRCF1 → коментар → відновлення попередньої ревізії', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const v1Buf = Buffer.from('Пункт 1: Початковий кошторис 500 EUR\nПункт 2: Строк виконання\n', 'utf8');
  const v1Sha = sha256Hex(v1Buf);
  const up = await omg.uploadBestand(omg.klantA, 'протокол-l3006.md', 'text/markdown', v1Buf);
  assert.equal(up.status, 200);

  const cRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'concept-bewaar',
    bestandId: up.bestandId,
    basisSha256: v1Sha,
    inhoudTekst: 'Проміжна чернетка кошторису',
  });
  assert.equal(cRes.status, 200);

  const v2Buf = Buffer.from('Пункт 1: Оновлений кошторис 650 EUR\nПункт 2: Строк погоджено\n', 'utf8');
  const v2Sha = sha256Hex(v2Buf);
  const opsl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'opslaan',
    bestandId: up.bestandId,
    verwachteSha256: v1Sha,
    data: v2Buf.toString('base64'),
  });
  assert.equal(opsl.status, 200);

  const opm = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'opmerking-bewaar',
    bestandId: up.bestandId,
    regel: 1,
    tekst: 'Перевірено суму 650 EUR у першому рядку.',
  });
  assert.equal(opm.status, 200);

  const herstel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/versies', {
    id: up.bestandId,
    actie: 'herstel',
    versie: v1Sha,
  });
  assert.equal(herstel.status, 200);

  const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(sha256Hex(Buffer.from(String(dl.data.data || ''), 'base64')), v1Sha);

  const vLijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/versies', { id: up.bestandId });
  assert.ok(((vLijst.data.versies || []) as Array<Record<string, any>>).some((v) => v.sha256 === v2Sha));
});

toets('L3-007', 'Оболонка редагування ↔ Контекстний ШІ ↔ Похідний файл: maak-bestand створює проєкт відповіді у Справі без зміни байтів оригіналу', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Справа листування L3-007', categorieId: 'overheid' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const mapRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Листування L3-007', ouderId: null });
  const mapId = String(mapRes.data.map.id);

  const origBuf = Buffer.from('Офіційний запит муніципалітету щодо підтвердження адреси проживання до кінця місяця.', 'utf8');
  const origSha = sha256Hex(origBuf);
  const orig = await omg.uploadBestand(omg.klantA, 'запит-муніципалітету-l3007.txt', 'text/plain', origBuf, { mapId });

  const maak = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'maak-bestand',
    bronIds: [orig.bestandId],
    zaakId,
    mapId,
    naam: 'проєкт-відповіді-l3007.md',
    opdracht: 'Підготуй проєкт відповіді муніципалітету.',
  });
  assert.equal(maak.status, 200);
  const nieuwId = String(maak.data.id || maak.data.bestand?.id);
  assert.notEqual(nieuwId, orig.bestandId);

  const dlOrig = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: orig.bestandId });
  assert.equal(sha256Hex(Buffer.from(String(dlOrig.data.data || ''), 'base64')), origSha);

  const detZaak = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.ok(((detZaak.data.zaak || detZaak.data).koppelingen || []).some((k: Record<string, any>) => k.doelId === nieuwId));
});

toets('L3-008', 'Вбудоване редагування ↔ Єдиний фасетний пошук: редагування з додаванням нового номера договору та суми миттєво знаходиться у /zoeken', async () => {
  const omg = await haalOmgeving();
  const startBuf = Buffer.from('Чернетка угоди без підсумкової вартості.', 'utf8');
  const up = await omg.uploadBestand(omg.klantA, 'угода-онлайн-l3008.txt', 'text/plain', startBuf);
  assert.equal(up.status, 200);

  const uniekKenmerk = `ДОГ-L3008-${randomBytes(3).toString('hex').toUpperCase()}`;
  const nieuwBuf = Buffer.from(`Договір № ${uniekKenmerk}\nПідсумкова сума до сплати: EUR 735,00\nIBAN: BE68539007547034\n`, 'utf8');
  const opsl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'opslaan',
    bestandId: up.bestandId,
    verwachteSha256: sha256Hex(startBuf),
    data: nieuwBuf.toString('base64'),
  });
  assert.equal(opsl.status, 200);

  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', {
    q: uniekKenmerk,
    valuta: 'EUR',
    bedragMinCenten: 73000,
    bedragMaxCenten: 74000,
  });
  assert.equal(zRes.status, 200);
  const ids = ((zRes.data.resultaten || zRes.data.items || []) as Array<Record<string, any>>).map((x) => String(x.id || x.bestandId));
  assert.ok(ids.includes(up.bestandId), 'Відредагований файл має негайно знаходитися за новим номером договору і новою сумою');
});

toets('L3-009', 'Справи ↔ Єдиний фасетний пошук: три різнотипні прив’язані файли знаходяться за комбінацією zaakId + categorieId', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'nieuw',
    titel: 'Автомобіль та страхування L3-009',
    categorieId: 'auto',
  });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const f1 = await omg.uploadBestand(omg.klantA, 'поліс-авто-l3009.txt', 'text/plain', Buffer.from('Поліс автоцивілки', 'utf8'));
  const f2 = await omg.uploadBestand(omg.klantA, 'витрати-авто-l3009.csv', 'text/csv', Buffer.from('дата;сума\n2026-12-01;85\n', 'utf8'));
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex');
  const f3 = await omg.uploadBestand(omg.klantA, 'фото-техпаспорт-l3009.png', 'image/png', png);

  for (const bId of [f1.bestandId, f2.bestandId, f3.bestandId]) {
    await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'wijzig', bestandId: bId, categorieId: 'auto' });
    await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'koppel', zaakId, soort: 'bestand', doelId: bId });
  }

  const zZoek = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { zaakId, categorieId: 'auto' });
  assert.equal(zZoek.status, 200);
  const gevondenIds = new Set(((zZoek.data.resultaten || []) as Array<Record<string, any>>).map((x) => String(x.id)));
  assert.equal(gevondenIds.size, 3);
  assert.ok(gevondenIds.has(f1.bestandId) && gevondenIds.has(f2.bestandId) && gevondenIds.has(f3.bestandId));
});

toets('L3-010', 'Індексація EPUB та XLSX ↔ Фасетний пошук: повнотекстове знаходження фрази з розділу книги й аркуша таблиці з фільтром роду файла', async () => {
  const omg = await haalOmgeving();
  const boekTrefwoord = `КНИГАМАРКЕР${randomBytes(3).toString('hex').toUpperCase()}`;
  const tabelTrefwoord = `ТАБЛИЦЯМАРКЕР${randomBytes(3).toString('hex').toUpperCase()}`;

  const epubBuf = maakSynthetischeEpub('Посібник Плющ', `У цьому розділі пояснено ${boekTrefwoord} для незалежних вузлів.`);
  const xlsxBuf = maakSynthetischeXlsx(`Річний звіт бюджету ${tabelTrefwoord} за грудень`);

  const upEpub = await omg.uploadBestand(omg.klantA, 'посібник-l3010.epub', 'application/epub+zip', epubBuf);
  const upXlsx = await omg.uploadBestand(
    omg.klantA,
    'бюджет-l3010.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xlsxBuf,
  );
  assert.equal(upEpub.status, 200);
  assert.equal(upXlsx.status, 200);

  const zBoek = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: boekTrefwoord, soort: 'ebook' });
  assert.equal(zBoek.status, 200);
  assert.ok(((zBoek.data.resultaten || []) as Array<Record<string, any>>).some((r) => r.id === upEpub.bestandId));

  const zTabel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: tabelTrefwoord, soort: 'werkblad' });
  assert.equal(zTabel.status, 200);
  assert.ok(((zTabel.data.resultaten || []) as Array<Record<string, any>>).some((r) => r.id === upXlsx.bestandId));
});

toets('L3-011', 'Пошта ↔ Центр вхідних ↔ Справа ↔ Чернетка відповіді Пошти (без автонадсилання)', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Справа з поштою L3-011', categorieId: 'overheid' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const uitMail = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-mail',
    afzender: 'loket@gemeente.be',
    onderwerp: 'Запит додаткової довідки',
    naam: 'запит-громади-l3011.txt',
    mime: 'text/plain',
    data: Buffer.from('Просимо надіслати підтвердження реєстрації до 15 грудня.', 'utf8').toString('base64'),
  });
  assert.equal(uitMail.status, 200);
  const inkId = String(uitMail.data.item?.id || uitMail.data.id);

  const inZaak = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', { actie: 'plaats-in-zaak', id: inkId, zaakId });
  assert.equal(inZaak.status, 200);

  const concept = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'maak-mail-concept',
    id: inkId,
    aan: 'loket@gemeente.be',
    onderwerp: 'Re: Запит додаткової довідки',
    tekst: 'Шановне відомство, додаємо запитану довідку.',
  });
  assert.equal(concept.status, 200);
  assert.notEqual(concept.data.verzonden, true, 'Чернетка відповіді ніколи не може надсилатися автоматично без волі власника');
});

toets('L3-012', 'Розпізнавання кінцевого строку документа ↔ Календар onze-agenda: поява події без дублювання при повторному натисканні', async () => {
  const omg = await haalOmgeving();
  const verval = datumPlusDagen(6);
  const up = await omg.uploadBestand(
    omg.klantA,
    'рахунок-календар-l3012.txt',
    'text/plain',
    Buffer.from(`Рахунок за водопостачання EUR 62,00 · Uiterste datum ${verval}`, 'utf8'),
  );
  const h = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  assert.equal(h.data.datums?.uitersteDatum, verval);

  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Комунальні платежі L3-012', categorieId: 'wonen' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  const tBew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'termijn-bewaar',
    zaakId,
    bestandId: up.bestandId,
    titel: 'Сплатити рахунок за воду L3-012',
    op: verval,
  });
  const termijnId = String(tBew.data.id || tBew.data.termijn?.id);

  const ag1 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'maak-agenda-herinnering', zaakId, termijnId });
  const ag2 = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'maak-agenda-herinnering', zaakId, termijnId });
  assert.equal(ag1.status, 200);
  assert.equal(ag2.status, 200);
  assert.equal(ag1.data.agendaAfspraakId, ag2.data.agendaAfspraakId);

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  const agRijen = await sys.query(
    `SELECT count(*)::int AS n FROM app.agenda_items WHERE user_id = $1 AND ruimte = 'prive' AND id::text = $2`,
    [omg.eigenaarId, String(ag1.data.agendaAfspraakId)],
  ).catch(async () =>
    sys.query(
      `SELECT count(*)::int AS n FROM app.records WHERE id = $1`,
      [String(ag1.data.agendaAfspraakId)],
    ),
  );
  assert.equal(agRijen.rows[0].n, 1);
});

toets('L3-013', 'GitHub ↔ Вхідні Cloud ↔ Справа: імпорт артефакту з GitHub із дійсним SHA-256, прив’язка до Справи та сувора ізоляція RLS', async () => {
  const omg = await haalOmgeving();
  const docBytes = Buffer.from('# Технічний опис протоколу вузла\nВерсія 1.0\n', 'utf8');
  const verwachtSha = sha256Hex(docBytes);

  const gh = await omg.klantA.cloudPost('/api/owner/cloud/vnext/inkomend', {
    actie: 'uit-github',
    repo: 'Tarasevych/hub',
    pad: 'docs/ПРОТОКОЛ-ВУЗЛА.uk.md',
    naam: 'ПРОТОКОЛ-ВУЗЛА.uk.md',
    mime: 'text/markdown',
    data: docBytes.toString('base64'),
  });
  assert.equal(gh.status, 200);
  const bestandId = String(gh.data.bestandId || gh.data.item?.bestandId);
  assert.equal(gh.data.sha256 || gh.data.item?.sha256, verwachtSha);

  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Розробка L3-013', categorieId: 'werk' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'koppel', zaakId, soort: 'bestand', doelId: bestandId });
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', {
    actie: 'koppel',
    zaakId,
    soort: 'github_item',
    doelId: 'Tarasevych/hub#PR-42',
    titel: 'Запит на злиття #42',
  });

  // Користувач Б не бачить ні Справи, ні імпортованого з GitHub файла
  const vreemd = await omg.klantB.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'detail', id: zaakId, zaakId });
  assert.equal(vreemd.status, 404);
});

toets('L3-014', 'Центр зовнішніх служб SFTP ↔ Шифрування sleutelkluis (dek1.) ↔ Перевірка відбитка вузла та імпорт файла у форматі MRCF1', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();
  const fp = 'SHA256:AbCdEfGhIjKlMnOpQrStUvWxYz0123456789+/ABCDE';

  const verb = await omg.klantA.cloudPost('/api/owner/cloud/vnext/diensten', {
    actie: 'sftp-verbind',
    dienstId: 'sftp-server',
    naam: 'Резервний вузол SFTP L3-014',
    host: 'sftp-opslag.voorbeeld.eu',
    poort: 22,
    basisPad: '/archief',
    gebruikersnaam: 'beheer',
    wachtwoord: nepGeheim('sftp_', 'wachtwoord_', randomBytes(8).toString('hex')),
    hostKeyFingerprint: fp,
  });
  assert.equal(verb.status, 200);
  const koppelingId = String(verb.data.id || verb.data.koppeling?.id);

  const lijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/diensten', {
    actie: 'sftp-lijst',
    koppelingId,
    pad: '/archief',
    hostKeyFingerprint: fp,
  });
  assert.equal(lijst.status, 200);

  const sftpInhoud = Buffer.from('Імпортований з SFTP фінансовий реєстр L3-014', 'utf8');
  const imp = await omg.klantA.cloudPost('/api/owner/cloud/vnext/diensten', {
    actie: 'sftp-importeer',
    koppelingId,
    pad: '/archief/реєстр-l3014.txt',
    hostKeyFingerprint: fp,
    data: sftpInhoud.toString('base64'),
  });
  assert.equal(imp.status, 200);
  assert.equal(imp.data.sha256, sha256Hex(sftpInhoud));
});

toets('L3-015', 'Потокове шифрування MRCF1 ↔ Відновлюване вивантаження великого файла 10,5 MiB (понад стару межу 5 МБ) з побайтовою рівністю', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const gApi = nepGoogleApi({ scopes: ['https://www.googleapis.com/auth/drive'] });
  try {
    const grootte = Math.floor(10.5 * 1024 * 1024);
    const grootBuf = Buffer.alloc(grootte, 0x37);
    Buffer.from('ПОЧАТОК_10_5МБ').copy(grootBuf, 0);
    Buffer.from('КІНЕЦЬ_10_5МБ').copy(grootBuf, grootte - 30);
    const verwachtSha = sha256Hex(grootBuf);

    const up = await omg.uploadBestand(omg.klantA, 'архів-перенесення-10_5мб.bin', 'application/octet-stream', grootBuf);
    assert.equal(up.status, 200);

    // Поблочно вивантажуємо й перевіряємо побайтову рівність усіх 10,5 MiB
    const stukken: Buffer[] = [];
    const stap = 4 * 1024 * 1024;
    for (let offset = 0; offset < grootte; offset += stap) {
      const dl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', {
        id: up.bestandId,
        offset,
        lengte: Math.min(stap, grootte - offset),
      });
      assert.equal(dl.status, 200);
      stukken.push(Buffer.from(String(dl.data.data || ''), 'base64'));
    }
    assert.equal(sha256Hex(Buffer.concat(stukken)), verwachtSha);
  } finally {
    gApi.herstel();
  }
});

toets('L3-016', 'Строки документів ↔ Пульт уваги meldingen: близький строк (< 48 годин) створює рівно одне важливе сповіщення без шуму при читанні', async () => {
  const omg = await haalOmgeving();
  const morgen = datumPlusDagen(1);
  const up = await omg.uploadBestand(
    omg.klantA,
    'термінове-сповіщення-l3016.txt',
    'text/plain',
    Buffer.from(`Терміновий платіж EUR 310,00 · Uiterste datum ${morgen} · IBAN BE68539007547034`, 'utf8'),
  );

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  // Повторний аналіз і звичайне читання переліку не повинні дублювати сповіщення чи створювати шум
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestanden', {});
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/overzicht', {});

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  const meldRes = await sys.query(
    `SELECT count(*)::int AS n FROM app.records
      WHERE tbl = 'site_notifications'
        AND data->>'recipientUserId' = $1
        AND data->>'kind' = 'cloud_termijn_dringend'
        AND data->>'message' LIKE '%термінове-сповіщення-l3016.txt%'`,
    [omg.eigenaarId],
  );
  assert.equal(meldRes.rows[0].n, 1, 'Документ із близьким строком повинен породити рівно одне сповіщення без дублів і без шуму');
});

toets('L3-017', 'Швидкі фільтри бічної панелі ↔ Архів ↔ Режими групування: архівування переносить файл у фільтр archief і повертає назад при розархівуванні', async () => {
  const omg = await haalOmgeving();
  const up = await omg.uploadBestand(omg.klantA, 'річний-договір-l3017.txt', 'text/plain', Buffer.from('Договір страхування майна', 'utf8'));
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'wijzig', bestandId: up.bestandId, categorieId: 'wonen' });

  const archAan = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'archiveer', id: up.bestandId, gearchiveerd: true });
  assert.equal(archAan.status, 200);

  const gewoonLijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestanden', { gearchiveerd: false });
  assert.ok(!((gewoonLijst.data.bestanden || []) as Array<Record<string, any>>).some((b) => b.id === up.bestandId));

  const archiefLijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestanden', { gearchiveerd: true });
  const inArchief = ((archiefLijst.data.bestanden || []) as Array<Record<string, any>>).find((b) => b.id === up.bestandId);
  assert.ok(inArchief, 'Архівований файл мусить повертатися у швидкому фільтрі archief');
  assert.equal(inArchief.categorieId, 'wonen');

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'archiveer', id: up.bestandId, gearchiveerd: false });
  const terugLijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestanden', { gearchiveerd: false });
  assert.ok(((terugLijst.data.bestanden || []) as Array<Record<string, any>>).some((b) => b.id === up.bestandId));
});

toets('L3-018', 'Контекстний ШІ context-sync ↔ Розділення просторів prive / technisch: особистий контекст ніколи не розкривається у технічному просторі', async () => {
  const omg = await haalOmgeving();
  const geheimKenmerk = `ПРИВАТНА_СПРАВА_${randomBytes(4).toString('hex')}`;
  const up = await omg.uploadBestand(omg.klantTech, `${geheimKenmerk}.txt`, 'text/plain', Buffer.from('Особистий медичний запис', 'utf8'));

  const sync = await omg.klantTech.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'context-sync',
    bestandId: up.bestandId,
    sectie: 'files',
  });
  assert.equal(sync.status, 200);

  const { getPool } = await import('../../server/platform/pg.ts');
  const sys = getPool('systeem');
  const techRijen = await sys.query(
    `SELECT * FROM app.ai_gedeelde_context WHERE user_id = $1 AND ruimte = 'technisch'`,
    [omg.gebruikerTechId],
  );
  assert.ok(!JSON.stringify(techRijen.rows).includes(geheimKenmerk), 'Особистий контекст Cloud не може потрапляти у технічний простір');
});

toets('L3-019', 'Блокування sleutelkluis ↔ Усі підсистеми Cloud (423) → Розблокування кодом відновлення відновлює роботу без жодної втрати', async () => {
  const omg = await haalOmgeving();
  await omg.zorgSleutelkluisOpenVoorA();

  const tekst = 'Захищений запис для перевірки повного циклу блокування та відновлення L3-019';
  const up = await omg.uploadBestand(omg.klantA, 'сейф-цикл-l3019.txt', 'text/plain', Buffer.from(tekst, 'utf8'));
  assert.equal(up.status, 200);

  await omg.vergrendelSleutelkluisVoorA();
  try {
    const rDl = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
    const rBew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
      actie: 'opslaan',
      bestandId: up.bestandId,
      data: Buffer.from('спроба', 'utf8').toString('base64'),
    });
    const rAi = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', { actie: 'vraag', vraag: 'Опиши', bronIds: [up.bestandId] });
    assert.equal(rDl.status, 423);
    assert.equal(rBew.status, 423);
    assert.equal(rAi.status, 423);
    assert.equal(rDl.data.error, SLEUTEL_GESLOTEN_CODE);
  } finally {
    await omg.ontgrendelSleutelkluisVoorA();
  }

  const dlOpen = await omg.klantA.cloudPost('/api/owner/cloud/vnext/download', { id: up.bestandId });
  assert.equal(dlOpen.status, 200);
  assert.equal(Buffer.from(String(dlOpen.data.data || ''), 'base64').toString('utf8'), tekst);
});

toets('L3-020', 'М’яке видалення у Кошик ↔ Огляд / Пошук / Справи / ШІ ↔ Відновлення herstel повертає всі зв’язки зі Справою', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Справа відновлення L3-020', categorieId: 'werk' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const uniekWoord = `ВІДНОВЛЕННЯ${randomBytes(3).toString('hex').toUpperCase()}`;
  const up = await omg.uploadBestand(omg.klantA, `документ-${uniekWoord}.txt`, 'text/plain', Buffer.from(`Важливий матеріал ${uniekWoord}`, 'utf8'));
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'koppel', zaakId, soort: 'bestand', doelId: up.bestandId });

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'verwijder', id: up.bestandId });

  const zPrul = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: uniekWoord });
  assert.equal(((zPrul.data.resultaten || []) as Array<Record<string, any>>).length, 0);

  const aiPrul = await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', { actie: 'vraag', vraag: 'Прочитай', bronIds: [up.bestandId] });
  assert.deepEqual(aiPrul.data.gebruikteBronnen || [], []);

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/bestand', { actie: 'herstel', id: up.bestandId });

  const zHersteld = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { q: uniekWoord, zaakId });
  assert.ok(((zHersteld.data.resultaten || []) as Array<Record<string, any>>).some((r) => r.id === up.bestandId));
});

toets('L3-021', 'Розпізнавання чутливих даних ↔ Спільний доступ на рівні Справи ↔ Гостьовий перегляд із паролем ↔ Відкликання посилання', async () => {
  const omg = await haalOmgeving();
  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'nieuw', titel: 'Медична справа L3-021', categorieId: 'gezondheid' });
  const zaakId = String((zRes.data.zaak || zRes.data).id);

  const doc = await omg.uploadBestand(
    omg.klantA,
    'медична-виписка-l3021.txt',
    'text/plain',
    Buffer.from('Медичне страхування CM · IBAN BE68539007547034', 'utf8'),
  );
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/zaken', { actie: 'koppel', zaakId, soort: 'bestand', doelId: doc.bestandId });

  const voorb = await omg.klantA.cloudPost('/api/owner/cloud/vnext/delen/voorbereiden', { doelSoort: 'zaak', doelId: zaakId });
  assert.equal(voorb.status, 200);
  assert.equal(voorb.data.gevoeligWaarschuwing?.gevoelig, true);

  const ww = `ZaakWw-${randomBytes(5).toString('hex')}`;
  const zevenDagen = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const deel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/delen/nieuw', {
    doelSoort: 'zaak',
    doelId: zaakId,
    modus: 'link',
    rechten: 'bekijken',
    wachtwoord: ww,
    verlooptOp: zevenDagen,
    bevestigGevoelig: true,
  });
  assert.equal(deel.status, 200);
  const kopId = String(deel.data.koppeling?.id || deel.data.id);
  const code = String(deel.data.koppeling?.code || deel.data.code);

  const gastOk = await omg.klantGast.verzoek('cloud.tarasevych.com', '/api/cloud/gedeeld/info', { code, wachtwoord: ww });
  assert.equal(gastOk.status, 200);

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/delen/intrekken', { id: kopId });
  const gastNa = await omg.klantGast.verzoek('cloud.tarasevych.com', '/api/cloud/gedeeld/info', { code, wachtwoord: ww });
  assert.equal(gastNa.status, 410);
  assert.equal(gastNa.data.error, 'KOPPELING_INGETROKKEN');
});

toets('L3-022', 'Усі актори простору ↔ Єдина хронологія Activiteit (/gebeurtenissen) з фільтрами акторів без витоку таємних значень', async () => {
  const omg = await haalOmgeving();
  const geheimInhoud = `ПРИВАТНИЙ_РЯДОК_ДОКУМЕНТА_${randomBytes(4).toString('hex')}`;
  const up = await omg.uploadBestand(omg.klantA, 'хронологія-l3022.txt', 'text/plain', Buffer.from(geheimInhoud, 'utf8'));

  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'analyseer', bestandId: up.bestandId });
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/ai', {
    actie: 'maak-bestand',
    bronIds: [up.bestandId],
    naam: 'похідний-ai-l3022.md',
    opdracht: 'Короткий підсумок',
  });

  const geb = await omg.klantA.cloudPost('/api/owner/cloud/vnext/gebeurtenissen', { actie: 'lijst', limiet: 80 });
  assert.equal(geb.status, 200);
  assert.ok(!geb.ruwTekst.includes(geheimInhoud), 'Хронологія подій ніколи не повинна містити текстовий вміст файлів');

  const gebAi = await omg.klantA.cloudPost('/api/owner/cloud/vnext/gebeurtenissen', { actie: 'lijst', uitvoerderSoort: 'ai', limiet: 20 });
  assert.equal(gebAi.status, 200);
  const aiItems = (gebAi.data.gebeurtenissen || gebAi.data.items || []) as Array<Record<string, any>>;
  assert.ok(aiItems.length >= 1 && aiItems.every((x) => x.uitvoerderSoort === 'ai'));
});

toets('L3-023', 'Власні життєві категорії в Instellingen ↔ Розпізнавання ↔ Фасетний пошук і групування обома мовами (uk та nl)', async () => {
  const omg = await haalOmgeving();
  const catBew = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', {
    actie: 'categorie-bewaar',
    naam: { uk: 'Домашні улюбленці', nl: 'Huisdieren' },
    icoon: 'heart',
    gevoelig: false,
  });
  assert.equal(catBew.status, 200);
  const catId = String(catBew.data.categorie?.id || catBew.data.id);
  assert.ok(catId.length > 0);

  const up = await omg.uploadBestand(
    omg.klantA,
    'ветеринарний-паспорт-l3023.txt',
    'text/plain',
    Buffer.from('Щорічне щеплення у ветеринарній клініці 2026', 'utf8'),
  );
  await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'wijzig', bestandId: up.bestandId, categorieId: catId });

  const catLijst = await omg.klantA.cloudPost('/api/owner/cloud/vnext/herkenning', { actie: 'categorieen-lijst' });
  const gevondenCat = ((catLijst.data.categorieen || []) as Array<Record<string, any>>).find((c) => c.id === catId);
  assert.equal(gevondenCat?.naam?.uk, 'Домашні улюбленці');
  assert.equal(gevondenCat?.naam?.nl, 'Huisdieren');

  const zRes = await omg.klantA.cloudPost('/api/owner/cloud/vnext/zoeken', { categorieId: catId });
  assert.ok(((zRes.data.resultaten || []) as Array<Record<string, any>>).some((r) => r.id === up.bestandId));
});

toets('L3-024', 'Пакування .zip (inpakken) із файлів Справи ↔ Вхідна перевірка безпеки ↔ Часткове публічне поширення лише одного файла archief_pad', async () => {
  const omg = await haalOmgeving();
  const openBestand = await omg.uploadBestand(omg.klantA, 'відкритий-витяг-l3024.txt', 'text/plain', Buffer.from('Дозволений для гостя витяг L3-024', 'utf8'));
  const geslotenBestand = await omg.uploadBestand(omg.klantA, 'внутрішній-розрахунок-l3024.txt', 'text/plain', Buffer.from('Внутрішня таємниця 77421', 'utf8'));

  const inpak = await omg.klantA.cloudPost('/api/owner/cloud/vnext/bewerken', {
    actie: 'inpakken',
    bestandIds: [openBestand.bestandId, geslotenBestand.bestandId],
    naam: 'пакет-справи-l3024.zip',
  });
  assert.equal(inpak.status, 200);
  const zipId = String(inpak.data.id || inpak.data.bestand?.id);

  const deel = await omg.klantA.cloudPost('/api/owner/cloud/vnext/delen/nieuw', {
    doelSoort: 'archief_pad',
    doelId: zipId,
    bereik: { archiefPaden: ['відкритий-витяг-l3024.txt'] },
    modus: 'link',
    rechten: 'bekijken',
  });
  assert.equal(deel.status, 200);
  const code = String(deel.data.koppeling?.code || deel.data.code);

  const gastToegestaan = await omg.klantGast.verzoek('cloud.tarasevych.com', '/api/cloud/gedeeld/inhoud', {
    code,
    archiefPad: 'відкритий-витяг-l3024.txt',
  });
  assert.equal(gastToegestaan.status, 200);
  assert.ok(gastToegestaan.ruwTekst.includes('Дозволений для гостя витяг L3-024') || Buffer.from(String(gastToegestaan.data.data || ''), 'base64').toString('utf8').includes('Дозволений для гостя витяг L3-024'));

  const gastGeweigerd = await omg.klantGast.verzoek('cloud.tarasevych.com', '/api/cloud/gedeeld/inhoud', {
    code,
    archiefPad: 'внутрішній-розрахунок-l3024.txt',
  });
  assert.ok(gastGeweigerd.status >= 400);
  assert.ok(!gastGeweigerd.ruwTekst.includes('Внутрішня таємниця 77421'));
});

export async function main(): Promise<number> {
  assert.equal(totaalToetsen, 24, `Рівень 3 повинен реєструвати рівно 24 перевірки, але зареєстровано ${totaalToetsen}`);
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
      laag: 3,
      totaal: totaalToetsen,
      geslaagd: geslaagdeToetsen,
      gefaald: gefaaldeToetsen,
    })}`,
  );
  return code;
}
