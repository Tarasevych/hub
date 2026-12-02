#!/usr/bin/env node
// Єдиний ізольований запускач наскрізних приймальних випробувань CLOUD-002 (замовлення CLOUD-001).
// Enige geïsoleerde starter voor de vierlaagse aanvaardingstests van CLOUD-002 (opdracht CLOUD-001).

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const WORTEL = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PG_BIN = '/home/antigravity/.local/pg16/usr/lib/postgresql/16/bin';
const PG_LIB = '/home/antigravity/.local/pg16/usr/lib/x86_64-linux-gnu';
const SCRATCH_WORTEL = process.env.CLOUD_002_SCRATCH_MAP || '/home/antigravity/.gemini/jetski/scratch/teamwork_tmp';

const startTijd = Date.now();
const sessieMap = join(SCRATCH_WORTEL, `cloud_002_pg_${process.pid}_${startTijd}`);
const pgData = join(sessieMap, 'pgdata');
const kortTmp = join(SCRATCH_WORTEL, `c_${process.pid}`);
const werkMap = join(sessieMap, 'werk');
const sjabloonDb = 'mijnruimte_sjabloon';

const ALLE_LAGEN = [
  { laag: 1, bestand: 'cloud-002-aanvaarding-laag1.test.ts', titel: 'Рівень 1 · Базові позитивні перевірки можливостей' },
  { laag: 2, bestand: 'cloud-002-aanvaarding-laag2.test.ts', titel: 'Рівень 2 · Межові, негативні та безпекові перевірки' },
  { laag: 3, bestand: 'cloud-002-aanvaarding-laag3.test.ts', titel: 'Рівень 3 · Міжфункціональні ланцюжки підсистем' },
  { laag: 4, bestand: 'cloud-002-aanvaarding-laag4.test.ts', titel: 'Рівень 4 · Реалістичні життєві сценарії' },
];

const basisLdPad = process.env.LD_LIBRARY_PATH
  ? `${PG_LIB}:${process.env.LD_LIBRARY_PATH}`
  : PG_LIB;

let pgEnv = {
  ...process.env,
  LD_LIBRARY_PATH: basisLdPad,
  LC_ALL: 'C',
};

const RM_OPTIES = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 };

let opgeruimd = false;
let actiefKindProces = null;
let afgeslotenDoorSignaal = false;

export function ruimAllesOp() {
  if (opgeruimd) return;
  opgeruimd = true;

  const kind = actiefKindProces;
  actiefKindProces = null;
  if (kind && kind.exitCode === null) {
    try {
      kind.kill('SIGTERM');
    } catch {
      // Дочірній процес уже міг завершитися
    }
  }

  try {
    if (existsSync(join(pgData, 'PG_VERSION'))) {
      spawnSync(join(PG_BIN, 'pg_ctl'), ['-D', pgData, '-m', 'immediate', 'stop'], {
        env: pgEnv,
        stdio: 'ignore',
        timeout: 10_000,
      });
    }
  } catch {
    // Помилки зупинки під час завершення процесу безпечно пропускаються
  }

  if (kind && kind.pid && kind.exitCode === null) {
    try {
      process.kill(kind.pid, 0);
      process.kill(kind.pid, 'SIGKILL');
    } catch {
      // Процес уже завершився після SIGTERM
    }
  }

  try {
    rmSync(sessieMap, RM_OPTIES);
  } catch {
    // Безпечне очищення каталогу сеансу кластера
  }
  try {
    rmSync(kortTmp, RM_OPTIES);
  } catch {
    // Безпечне очищення короткої тимчасової теки
  }
}

process.once('exit', ruimAllesOp);
for (const [signaal, uitgangsCode] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
]) {
  process.once(signaal, () => {
    afgeslotenDoorSignaal = true;
    ruimAllesOp();
    process.exit(uitgangsCode);
  });
}
process.once('uncaughtException', (fout) => {
  console.error('[помилка] Неперехоплений виняток у запускачі приймання:', fout);
  ruimAllesOp();
  process.exit(1);
});
process.once('unhandledRejection', (reden) => {
  console.error('[помилка] Необроблена відмова обіцянки у запускачі приймання:', reden);
  ruimAllesOp();
  process.exit(1);
});

function hex32() {
  return randomBytes(32).toString('hex');
}

function kiesVrijePoort() {
  return new Promise((ok, mis) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const adres = srv.address();
      const poort = typeof adres === 'object' && adres ? adres.port : 0;
      srv.close((fout) => (fout ? mis(fout) : ok(poort)));
    });
    srv.on('error', mis);
  });
}

function ontleedArgumenten(argv) {
  let zelfcontrole = process.env.E2E_INFRA_SELFCHECK === '1';
  let laagKeuze = 'alle';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--zelfcontrole') {
      zelfcontrole = true;
    } else if (arg === '--laag') {
      const volgende = argv[i + 1];
      if (!volgende) {
        throw new Error('Прапорець --laag потребує значення: 1, 2, 3, 4 або alle.');
      }
      laagKeuze = volgende;
      i += 1;
    } else if (arg.startsWith('--laag=')) {
      laagKeuze = arg.slice('--laag='.length);
    } else {
      throw new Error(`Невідомий аргумент командного рядка: ${arg}`);
    }
  }

  if (!['1', '2', '3', '4', 'alle'].includes(laagKeuze)) {
    throw new Error(`Недійсне значення --laag="${laagKeuze}". Дозволено: 1, 2, 3, 4 або alle.`);
  }

  const gekozenLagen = laagKeuze === 'alle'
    ? ALLE_LAGEN
    : ALLE_LAGEN.filter((x) => String(x.laag) === laagKeuze);

  return { zelfcontrole, laagKeuze, gekozenLagen };
}

function voerPsqlUit(poort, databank, sqlTekst) {
  execFileSync(
    join(PG_BIN, 'psql'),
    ['-h', '127.0.0.1', '-p', String(poort), '-U', 'postgres', '-d', databank, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
    { input: sqlTekst, env: pgEnv, stdio: ['pipe', 'pipe', 'pipe'] },
  );
}

function voerPsqlOpdrachtUit(poort, databank, sqlOpdracht) {
  execFileSync(
    join(PG_BIN, 'psql'),
    ['-h', '127.0.0.1', '-p', String(poort), '-U', 'postgres', '-d', databank, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sqlOpdracht],
    { env: pgEnv, stdio: ['pipe', 'pipe', 'pipe'] },
  );
}

async function bereidSjabloonClusterVoor() {
  mkdirSync(SCRATCH_WORTEL, { recursive: true, mode: 0o700 });
  rmSync(sessieMap, RM_OPTIES);
  rmSync(kortTmp, RM_OPTIES);

  mkdirSync(sessieMap, { recursive: true, mode: 0o700 });
  chmodSync(sessieMap, 0o700);
  mkdirSync(pgData, { recursive: true, mode: 0o700 });
  chmodSync(pgData, 0o700);
  mkdirSync(werkMap, { recursive: true, mode: 0o700 });
  chmodSync(werkMap, 0o700);
  mkdirSync(kortTmp, { recursive: true, mode: 0o700 });
  chmodSync(kortTmp, 0o700);

  const koppelingModules = join(werkMap, 'node_modules');
  if (!existsSync(koppelingModules)) {
    symlinkSync(resolve(WORTEL, 'node_modules'), koppelingModules, 'dir');
  }

  let distMap = resolve(WORTEL, 'dist');
  if (!existsSync(join(distMap, 'index.html'))) {
    distMap = join(werkMap, 'dist-reserve');
    mkdirSync(distMap, { recursive: true, mode: 0o700 });
    writeFileSync(
      join(distMap, 'index.html'),
      '<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>Mijn Ruimte</title></head><body></body></html>\n',
      'utf8',
    );
  }

  const poort = await kiesVrijePoort();
  pgEnv = {
    ...process.env,
    LD_LIBRARY_PATH: basisLdPad,
    PGHOST: '127.0.0.1',
    PGPORT: String(poort),
    LC_ALL: 'C',
    TMPDIR: kortTmp,
    TMP: kortTmp,
    TEMP: kortTmp,
  };

  execFileSync(
    join(PG_BIN, 'initdb'),
    ['-D', pgData, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C', '--no-sync'],
    { env: pgEnv, stdio: 'pipe' },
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
      'max_connections = 90',
      'shared_buffers = 128MB',
      'client_min_messages = warning',
      'log_min_messages = warning',
      '',
    ].join('\n'),
  );

  execFileSync(
    join(PG_BIN, 'pg_ctl'),
    ['-D', pgData, '-l', join(pgData, 'postgres.log'), '-w', 'start'],
    { env: pgEnv, stdio: 'pipe' },
  );

  execFileSync(
    join(PG_BIN, 'createdb'),
    ['-h', '127.0.0.1', '-p', String(poort), '-U', 'postgres', sjabloonDb],
    { env: pgEnv, stdio: 'pipe' },
  );

  const scram = (wachtwoord) =>
    execFileSync(process.execPath, [resolve(WORTEL, 'deploy/scram-verifier.mjs')], {
      input: wachtwoord,
      encoding: 'utf8',
      env: pgEnv,
    }).trim();

  const wwMigrator = `mig_${hex32().slice(0, 24)}`;
  const wwApp = `app_${hex32().slice(0, 24)}`;
  const wwSysteem = `sys_${hex32().slice(0, 24)}`;

  const migratorScram = scram(wwMigrator);
  const appScram = scram(wwApp);
  const systeemScram = scram(wwSysteem);

  const dbRollenInhoud = readFileSync(resolve(WORTEL, 'deploy/db-rollen.sql'), 'utf8');
  const rechtenInhoud = readFileSync(resolve(WORTEL, 'migrations/rechten.sql'), 'utf8');

  // Крок 1: початкове створення трьох ролей та базових розширень на шаблонній базі
  voerPsqlUit(
    poort,
    sjabloonDb,
    [
      '\\set legacy_rol postgres',
      `\\set migrator_scram ${migratorScram}`,
      `\\set app_scram ${appScram}`,
      `\\set systeem_scram ${systeemScram}`,
      dbRollenInhoud,
      'CREATE EXTENSION IF NOT EXISTS pgcrypto;',
      'CREATE EXTENSION IF NOT EXISTS unaccent;',
      'CREATE EXTENSION IF NOT EXISTS pg_trgm;',
      'CREATE EXTENSION IF NOT EXISTS btree_gin;',
    ].join('\n'),
  );

  // Крок 2: складання канонічного мігратора у тимчасову теку без запису в dist-server
  const migUit = join(werkMap, 'migrate-hulp.mjs');
  await build({
    stdin: {
      contents: [
        "export { migrate } from './server/migrate.ts';",
        "export { closePool, getPool, appRolActief } from './server/platform/pg.ts';",
      ].join('\n'),
      resolveDir: WORTEL,
      loader: 'ts',
    },
    outfile: migUit,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    packages: 'external',
    banner: {
      js: `import { createRequire as __mrReq } from 'node:module'; const require = __mrReq(${JSON.stringify(resolve(WORTEL, 'package.json'))});`,
    },
    logLevel: 'warning',
  });

  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${poort}/${sjabloonDb}`;
  process.env.DATABASE_URL_MIGRATIE = process.env.DATABASE_URL;
  process.env.MIGRATIONS_DIR = resolve(WORTEL, 'migrations');

  const migMod = await import(pathToFileURL(migUit).href);
  const echteConsoleLog = console.log;
  console.log = () => {};
  let toegepasteMigraties = [];
  try {
    toegepasteMigraties = await migMod.migrate();
  } finally {
    console.log = echteConsoleLog;
    await migMod.closePool();
  }

  // Крок 3: повторне застосування db-rollen.sql + rechten.sql та вмикання бойового примусу RLS і брами автентифікації
  voerPsqlUit(
    poort,
    sjabloonDb,
    [
      '\\set legacy_rol postgres',
      `\\set migrator_scram ${migratorScram}`,
      `\\set app_scram ${appScram}`,
      `\\set systeem_scram ${systeemScram}`,
      dbRollenInhoud,
      rechtenInhoud,
      "SELECT app.rls_afdwingen_zetten('aan');",
      "UPDATE app.beveiliging_schakelaars SET stand = 'aan', gewijzigd_op = now() WHERE sleutel IN ('rls', 'auth-poort');",
    ].join('\n'),
  );

  voerPsqlOpdrachtUit(
    poort,
    'postgres',
    `ALTER DATABASE ${sjabloonDb} OWNER TO mijnruimte_migrator`,
  );

  const gedeeldeGeheimen = {
    OWNER_EMAIL: 'eigenaar-cloud002@aanvaarding.test',
    TOTP_ENCRYPTION_KEY_V1: hex32(),
    SLEUTELKLUIS_SLEUTEL_V1: hex32(),
    RUIMTE_BINDING_SLEUTEL_V1: hex32(),
    MAIL_APP_WACHTWOORD_SLEUTEL_V1: hex32(),
    MAIL_TOKEN_ENCRYPTION_KEY_V1: hex32(),
    CLOUD_OAUTH_TOKEN_ENCRYPTION_KEY_V1: hex32(),
    GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1: hex32(),
    GITHUB_KOPPELING_SLEUTEL_V1: hex32(),
    AGENDA_ABONNEMENT_SLEUTEL_V1: hex32(),
    AI_BEVESTIGING_SLEUTEL_V1: hex32(),
    OWNER_VAULT_ENCRYPTION_KEY_V1: hex32(),
    EIGEN_DOMEIN_PKCE_SLEUTEL_V1: hex32(),
    RECOVERY_CODE_PEPPER: hex32(),
    AUDIT_IP_PEPPER: hex32(),
    SESSION_PEPPER: hex32(),
    SESSION_SECRET: hex32(),
    AFZENDER_BEELD_PEPPER: hex32(),
    TELEGRAM_AANMELD_PEPER: hex32(),
  };

  return {
    poort,
    wwMigrator,
    wwApp,
    wwSysteem,
    distMap,
    migMod,
    aantalMigraties: toegepasteMigraties.length,
    laatsteMigratie: toegepasteMigraties[toegepasteMigraties.length - 1] || '',
    gedeeldeGeheimen,
  };
}

function maakLaagOmgeving(cluster, dbNaam, uploadsLaag) {
  const { poort, wwMigrator, wwApp, wwSysteem, distMap, gedeeldeGeheimen } = cluster;
  const urlSys = `postgres://mijnruimte_system:${wwSysteem}@127.0.0.1:${poort}/${dbNaam}`;
  const urlApp = `postgres://mijnruimte_app:${wwApp}@127.0.0.1:${poort}/${dbNaam}`;
  const urlMig = `postgres://mijnruimte_migrator:${wwMigrator}@127.0.0.1:${poort}/${dbNaam}`;
  return {
    ...pgEnv,
    ...gedeeldeGeheimen,
    CLOUD_002_AANVAARDING_PG_ACTIEF: '1',
    DATABASE_URL: urlSys,
    DATABASE_URL_SYSTEM: urlSys,
    DATABASE_URL_APP: urlApp,
    DATABASE_URL_MIGRATIE: urlMig,
    REQUIRE_SEPARATE_APP_DB_ROLE: '1',
    E2E_LOKALE_LIMIETEN: '1',
    MIGRATIONS_DIR: resolve(WORTEL, 'migrations'),
    UPLOADS_DIR: uploadsLaag,
    DIST_DIR: distMap,
    CLOUD_AANVAARDING_WERK_MAP: werkMap,
  };
}

function maakVerseLaagDatabank(poort, dbNaam, uploadsLaag) {
  voerPsqlOpdrachtUit(
    poort,
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${sjabloonDb}' AND pid <> pg_backend_pid()`,
  );
  voerPsqlOpdrachtUit(poort, 'postgres', `DROP DATABASE IF EXISTS ${dbNaam}`);
  voerPsqlOpdrachtUit(
    poort,
    'postgres',
    `CREATE DATABASE ${dbNaam} TEMPLATE ${sjabloonDb} OWNER mijnruimte_migrator`,
  );
  rmSync(uploadsLaag, RM_OPTIES);
  mkdirSync(uploadsLaag, { recursive: true, mode: 0o700 });
  chmodSync(uploadsLaag, 0o700);
}

function doeLokaalHttpVerzoek(poort, methode, pad, koppen = {}) {
  return new Promise((ok, mis) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: poort,
        method: methode,
        path: pad,
        agent: false,
        headers: { connection: 'close', ...koppen },
      },
      (res) => {
        const stukken = [];
        res.on('data', (d) => stukken.push(Buffer.from(d)));
        res.on('end', () => {
          const tekst = Buffer.concat(stukken).toString('utf8');
          ok({ status: res.statusCode || 0, tekst, koppen: res.headers });
        });
      },
    );
    req.on('error', mis);
    req.end();
  });
}

async function voerZelfcontroleUit(cluster) {
  console.log('=== Інфраструктурна самоперевірка CLOUD-002 (--zelfcontrole) ===');
  const dbControle = 'mijnruimte_zelfcontrole';
  const uploadsControle = join(sessieMap, 'uploads_zelfcontrole');
  maakVerseLaagDatabank(cluster.poort, dbControle, uploadsControle);

  const omg = maakLaagOmgeving(cluster, dbControle, uploadsControle);
  for (const [sleutel, waarde] of Object.entries(omg)) {
    process.env[sleutel] = waarde;
  }

  await cluster.migMod.closePool();

  if (cluster.migMod.appRolActief() !== true) {
    throw new Error('Самоперевірка провалена: appRolActief() не дорівнює true.');
  }

  const sysPool = cluster.migMod.getPool('systeem');
  const appPool = cluster.migMod.getPool('app');

  const rlsRij = await sysPool.query("SELECT waarde FROM app.rls_instellingen WHERE sleutel = 'afdwingen'");
  const afdwingenStand = rlsRij.rows[0]?.waarde;
  if (afdwingenStand !== 'aan') {
    throw new Error(`Самоперевірка провалена: очікувалося rls_instellingen(afdwingen) = 'aan', отримано '${afdwingenStand}'.`);
  }

  const schakelaars = await sysPool.query(
    "SELECT sleutel, stand FROM app.beveiliging_schakelaars WHERE sleutel IN ('rls', 'auth-poort')",
  );
  for (const verwacht of ['rls', 'auth-poort']) {
    const rij = schakelaars.rows.find((x) => x.sleutel === verwacht);
    if (!rij || rij.stand !== 'aan') {
      throw new Error(`Самоперевірка провалена: перемикач безпеки '${verwacht}' не перебуває у стані 'aan'.`);
    }
  }

  // Перевірка справжньої міжкористувацької ізоляції під роллю mijnruimte_app (FORCE RLS)
  const gebruikerA = 'zelfcontrole-gebruiker-a';
  const gebruikerB = 'zelfcontrole-gebruiker-b';
  const proefRecordId = `zelfcontrole-rec-${Date.now()}`;
  await sysPool.query(
    `INSERT INTO app.records (tbl, id, data) VALUES ('cloud_items_v1', $1, $2::jsonb)`,
    [proefRecordId, JSON.stringify({ ownerUserId: gebruikerA, ruimte: 'prive', title: 'Перевірка ізоляції' })],
  );

  const clientApp = await appPool.connect();
  try {
    await clientApp.query('BEGIN');
    const rolInfo = await clientApp.query('SELECT current_user AS rol');
    if (rolInfo.rows[0]?.rol !== 'mijnruimte_app') {
      throw new Error(`Самоперевірка провалена: очікувалась роль mijnruimte_app, отримано ${rolInfo.rows[0]?.rol}`);
    }
    await clientApp.query("SELECT set_config('app.user_id', $1, true)", [gebruikerB]);
    const zichtbaarVoorB = await clientApp.query(
      `SELECT id FROM app.records WHERE tbl = 'cloud_items_v1' AND id = $1`,
      [proefRecordId],
    );
    if (zichtbaarVoorB.rowCount !== 0) {
      throw new Error('Самоперевірка провалена: користувач Б побачив чужий запис користувача А під mijnruimte_app!');
    }

    await clientApp.query("SELECT set_config('app.user_id', $1, true)", [gebruikerA]);
    const zichtbaarVoorA = await clientApp.query(
      `SELECT id FROM app.records WHERE tbl = 'cloud_items_v1' AND id = $1`,
      [proefRecordId],
    );
    if (zichtbaarVoorA.rowCount !== 1) {
      throw new Error('Самоперевірка провалена: користувач А не зміг прочитати власний запис під mijnruimte_app!');
    }
    await clientApp.query('COMMIT');
  } finally {
    clientApp.release();
  }

  // Підняття справжнього локального HTTP-сервера createServer() із server/start.ts
  const serverBundel = join(werkMap, 'server-start-zelfcontrole.mjs');
  await build({
    stdin: {
      contents: [
        "export { createServer } from './server/start.ts';",
        "export { closePool } from './server/platform/pg.ts';",
      ].join('\n'),
      resolveDir: WORTEL,
      loader: 'ts',
    },
    outfile: serverBundel,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    packages: 'external',
    banner: {
      js: `import { createRequire as __mrReq } from 'node:module'; const require = __mrReq(${JSON.stringify(resolve(WORTEL, 'package.json'))});`,
    },
    logLevel: 'warning',
  });

  const srvMod = await import(pathToFileURL(serverBundel).href);
  const httpSrv = srvMod.createServer();
  const httpPoort = await new Promise((ok, mis) => {
    httpSrv.listen(0, '127.0.0.1', () => {
      const a = httpSrv.address();
      ok(typeof a === 'object' && a ? a.port : 0);
    });
    httpSrv.on('error', mis);
  });

  try {
    const gez = await doeLokaalHttpVerzoek(httpPoort, 'GET', '/__gezondheid', {
      host: 'cloud.tarasevych.com',
    });
    const parsed = JSON.parse(gez.tekst || '{}');
    if (gez.status !== 200 || parsed.ok !== true || parsed.db !== true) {
      throw new Error(`Самоперевірка провалена: /__gezondheid повернув ${gez.status} ${gez.tekst}`);
    }
  } finally {
    httpSrv.closeIdleConnections?.();
    httpSrv.closeAllConnections?.();
    await new Promise((r) => httpSrv.close(() => r(undefined)));
    await srvMod.closePool();
    await cluster.migMod.closePool();
  }

  console.log(`УСПІХ Кластер PostgreSQL 16 (порт ${cluster.poort}), міграцій застосовано: ${cluster.aantalMigraties} (остання: ${cluster.laatsteMigratie})`);
  console.log('УСПІХ Три ролі БД активні (appRolActief() === true, rls_afdwingen = aan, ізоляція mijnruimte_app доведена)');
  console.log(`УСПІХ Локальний HTTP-сервер createServer() відповів кодом 200 на /__gezondheid (порт ${httpPoort})`);

  ruimAllesOp();
  if (existsSync(sessieMap) || existsSync(pgData) || existsSync(kortTmp)) {
    throw new Error('Самоперевірка провалена: тимчасові теки не були повністю видалені після ruimAllesOp().');
  }
  console.log('УСПІХ Завершення ruimAllesOp() чисте: pg_ctl зупинено, тимчасові теки повністю видалено.');
  console.log('=== Самоперевірку інфраструктури успішно завершено (код виходу 0) ===');
}

function haalVerslagUitUitvoer(uitvoerTekst, laagNummer) {
  const regels = String(uitvoerTekst || '').split(/\r?\n/);
  for (let i = regels.length - 1; i >= 0; i -= 1) {
    const r = regels[i].trim();
    if (r.startsWith('CLOUD_002_LAAG_VERSLAG:')) {
      try {
        const obj = JSON.parse(r.slice('CLOUD_002_LAAG_VERSLAG:'.length));
        if (obj && Number(obj.laag) === laagNummer) {
          return {
            laag: laagNummer,
            totaal: Number(obj.totaal) || 0,
            geslaagd: Number(obj.geslaagd) || 0,
            gefaald: Number(obj.gefaald) || 0,
          };
        }
      } catch {
        // Якщо рядок пошкоджений, переходимо до резервного підрахунку
      }
    }
  }
  const passM = /ℹ pass (\d+)/.exec(uitvoerTekst);
  const failM = /ℹ fail (\d+)/.exec(uitvoerTekst);
  const testsM = /ℹ tests (\d+)/.exec(uitvoerTekst);
  if (testsM) {
    const totaal = Number(testsM[1]) || 0;
    const geslaagd = passM ? Number(passM[1]) || 0 : 0;
    const gefaald = failM ? Number(failM[1]) || 0 : Math.max(0, totaal - geslaagd);
    return { laag: laagNummer, totaal, geslaagd, gefaald };
  }
  return null;
}

function voerLaagProcesUit(bestandNaam, laagOmgeving, tijdslimietMs = 240_000) {
  return new Promise((ok) => {
    const stdoutStukken = [];
    const stderrStukken = [];
    let tijdOverschreden = false;
    let afgerond = false;
    let nazoekKillTimer = null;

    const kind = spawn(
      process.execPath,
      [resolve(WORTEL, 'scripts/eenheidstests.mjs'), bestandNaam],
      {
        cwd: WORTEL,
        env: laagOmgeving,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    actiefKindProces = kind;

    if (kind.stdout) {
      kind.stdout.on('data', (stuk) => {
        const buf = Buffer.from(stuk);
        stdoutStukken.push(buf);
        process.stdout.write(buf);
      });
    }
    if (kind.stderr) {
      kind.stderr.on('data', (stuk) => {
        const buf = Buffer.from(stuk);
        stderrStukken.push(buf);
        process.stderr.write(buf);
      });
    }

    const hoofdTimer = setTimeout(() => {
      tijdOverschreden = true;
      try {
        kind.kill('SIGTERM');
      } catch {
        // Пропускаємо, якщо процес уже закрився
      }
      nazoekKillTimer = setTimeout(() => {
        if (kind.exitCode === null) {
          try {
            kind.kill('SIGKILL');
          } catch {
            // Пропускаємо повторне примусове завершення
          }
        }
      }, 1_500);
      nazoekKillTimer.unref?.();
    }, tijdslimietMs);

    const rondAf = (status, signaal, fout) => {
      if (afgerond) return;
      afgerond = true;
      clearTimeout(hoofdTimer);
      if (nazoekKillTimer) clearTimeout(nazoekKillTimer);
      if (actiefKindProces === kind) {
        actiefKindProces = null;
      }
      ok({
        status,
        signaal,
        fout,
        tijdOverschreden,
        stdout: Buffer.concat(stdoutStukken).toString('utf8'),
        stderr: Buffer.concat(stderrStukken).toString('utf8'),
      });
    };

    kind.on('error', (fout) => rondAf(null, null, fout));
    kind.on('close', (code, signaal) => rondAf(code, signaal, null));
  });
}

async function hoofd() {
  const { zelfcontrole, gekozenLagen } = ontleedArgumenten(process.argv.slice(2));
  const cluster = await bereidSjabloonClusterVoor();

  if (zelfcontrole) {
    await voerZelfcontroleUit(cluster);
    return 0;
  }

  console.log('========================================================================================');
  console.log('Наскрізне приймальне випробування Mijn Ruimte Cloud (CLOUD-002 / замовлення CLOUD-001)');
  console.log(`Ізольований PostgreSQL 16 на 127.0.0.1:${cluster.poort} · Міграцій: ${cluster.aantalMigraties} (${cluster.laatsteMigratie})`);
  console.log('========================================================================================');

  const samenvatting = [];
  let eindCode = 0;

  for (const info of gekozenLagen) {
    if (afgeslotenDoorSignaal || opgeruimd) break;

    const padOpSchijf = resolve(WORTEL, 'tests/eenheid', info.bestand);
    console.log(`\n--- Запуск: ${info.titel} (${info.bestand}) ---`);

    if (!existsSync(padOpSchijf)) {
      console.error(`ПОМИЛКА Файл рівня відсутній на диску: tests/eenheid/${info.bestand}`);
      samenvatting.push({
        laag: info.laag,
        bestand: info.bestand,
        staat: 'ВІДСУТНІЙ / ПРОВАЛЕНО',
        totaal: 0,
        geslaagd: 0,
        gefaald: 1,
        duurMs: 0,
      });
      eindCode = 1;
      continue;
    }

    const dbLaag = `mijnruimte_laag${info.laag}`;
    const uploadsLaag = join(sessieMap, `uploads_laag${info.laag}`);
    maakVerseLaagDatabank(cluster.poort, dbLaag, uploadsLaag);
    const laagOmgeving = maakLaagOmgeving(cluster, dbLaag, uploadsLaag);

    if (afgeslotenDoorSignaal || opgeruimd) break;

    const beginMs = Date.now();
    const res = await voerLaagProcesUit(info.bestand, laagOmgeving, 240_000);
    const duurMs = Date.now() - beginMs;

    if (afgeslotenDoorSignaal || opgeruimd) break;

    const gecombineerd = `${res.stdout || ''}\n${res.stderr || ''}`;
    const verslag = haalVerslagUitUitvoer(gecombineerd, info.laag);
    const tijdOverschreden = Boolean(res.tijdOverschreden || (res.fout && res.fout.code === 'ETIMEDOUT'));

    const totaal = verslag ? verslag.totaal : 0;
    const geslaagd = verslag ? verslag.geslaagd : 0;
    const gefaald = verslag ? verslag.gefaald : 1;

    const volledigGeslaagd =
      !tijdOverschreden &&
      res.status === 0 &&
      !res.signaal &&
      verslag !== null &&
      totaal > 0 &&
      gefaald === 0 &&
      geslaagd === totaal;

    if (!volledigGeslaagd) {
      eindCode = 1;
    }

    samenvatting.push({
      laag: info.laag,
      bestand: info.bestand,
      staat: tijdOverschreden
        ? 'ПЕРЕВИЩЕНО ЧАС / ПРОВАЛЕНО'
        : volledigGeslaagd
          ? 'ПРОЙДЕНО'
          : 'ПРОВАЛЕНО',
      totaal,
      geslaagd,
      gefaald: volledigGeslaagd ? 0 : Math.max(1, gefaald),
      duurMs,
    });
  }

  let somTotaal = 0;
  let somGeslaagd = 0;
  let somGefaald = 0;
  for (const r of samenvatting) {
    somTotaal += r.totaal;
    somGeslaagd += r.geslaagd;
    somGefaald += r.gefaald;
  }

  console.log('\n========================================================================================');
  console.log('ЗВЕДЕНА ТАБЛИЦЯ НАСКРІЗНИХ ПРИЙМАЛЬНИХ ВИПРОБУВАНЬ CLOUD-002');
  console.log('----------------------------------------------------------------------------------------');
  console.log('Рівень | Файл випробувань                         | Усього | Успішно | Помилок | Час (с) | Стан');
  console.log('-------+------------------------------------------+--------+---------+---------+---------+------------------------');
  for (const r of samenvatting) {
    const lKol = String(r.laag).padEnd(6, ' ');
    const bKol = r.bestand.padEnd(40, ' ');
    const tKol = String(r.totaal).padStart(6, ' ');
    const gKol = String(r.geslaagd).padStart(7, ' ');
    const fKol = String(r.gefaald).padStart(7, ' ');
    const dKol = (r.duurMs / 1000).toFixed(1).padStart(7, ' ');
    console.log(`${lKol} | ${bKol} | ${tKol} | ${gKol} | ${fKol} | ${dKol} | ${r.staat}`);
  }
  console.log('-------+------------------------------------------+--------+---------+---------+---------+------------------------');
  console.log(
    `РАЗОМ  | ${'Усі вибрані рівні'.padEnd(40, ' ')} | ${String(somTotaal).padStart(6, ' ')} | ${String(somGeslaagd).padStart(7, ' ')} | ${String(somGefaald).padStart(7, ' ')} | ${((Date.now() - startTijd) / 1000).toFixed(1).padStart(7, ' ')} | ${eindCode === 0 ? 'ПРОЙДЕНО (100%)' : 'ПРОВАЛЕНО'}`,
  );
  console.log('========================================================================================');

  return eindCode;
}

const isHoofdIngang = (() => {
  try {
    return Boolean(process.argv[1]) && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isHoofdIngang) {
  let code = 1;
  try {
    code = await hoofd();
  } catch (fout) {
    console.error('[помилка запускача]', fout instanceof Error ? fout.stack || fout.message : String(fout));
    code = 1;
  } finally {
    ruimAllesOp();
  }
  process.exit(code);
}
