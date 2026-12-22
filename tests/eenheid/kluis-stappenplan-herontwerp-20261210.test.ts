// Acceptatie- en regressietests voor kluis-wizard-herontwerp-v1 (R1–R6, 10.12.2026).
// Gebruikt de synthetische fixtures in T:\mijn-ruimte\tijdelijke-bestanden\kluis-wizard-fixtures-20261210\ (alleen lezen)
// en een tijdelijke submap in os.tmpdir() voor .age-voorback-ups (KLUIS_PREBACKUP_DIR), opgeschoond in finally.
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiPlatformVaultRoutes, encryptValue, kiesKanoniekeKluisRij, revealHostAllowed } from '../../backend/api-platform-kluis';
import { apiPlatformConnectionCards } from '../../backend/api-platform-verbindingen';
import { appSleutel, doelAanwezig, setKoppelingKluis } from '../../backend/github-koppeling-opslag';
import { kluisConflictenRoutes } from '../../backend/kluis-conflicten';
import { kluisNotitiesRoutes } from '../../backend/kluis-notities';
import { maakKluisReservekopie } from '../../backend/kluis-reservekopie';
import { kluisSleutelStatusRoutes } from '../../backend/kluis-sleutel-status';
import { googleStapOpVastleggen, passkeyStapOpVastleggen, stapOpVerbruiken, totpStapOpVastleggen } from '../../backend/stap-op';
import { assetCookieVoor, sleutelUitCookie, wisCookie } from '../../backend/tech-bundels';
import { activeren as techActiveren, profielVan as techProfielVan } from '../../backend/tech-profiel';
import { registreerMethodenBron } from '../../backend/toegang-context';
import { createAccessPlaneRoutes } from '../../backend/toegangslaag';
import { db } from '../../server/platform';
import { sealWithEnvKey } from '../../server/platform/beveiliging';
import { closePool, getPool } from '../../server/platform/pg';
import { gidsVoorDoel } from '../../src/kluis/KluisHulpZweefvenster';
import { formulierNaarKluis, foutVeldVoorServerCode } from '../../shared/geheimen-formulier';
import { bouwAppSleutelTekst, leesAppSleutel, valideerGithubAppInvoer } from '../../shared/github-koppeling';
import { clusterKluisVariants, type ConflictVariant } from '../../shared/kluis-conflicten';
import { checker } from './hulp/nep-google';

const FIXTURES_DIR = 'T:\\mijn-ruimte\\tijdelijke-bestanden\\kluis-wizard-fixtures-20261210';
const leesFixture = (naam: string) => readFileSync(join(FIXTURES_DIR, naam), 'utf8');

type Res = { statusCode: number; body: string };
const leesRes = (r: unknown) => {
  const x = r as Res;
  let data: any = null;
  try {
    data = JSON.parse(x.body || 'null');
  } catch {
    data = x.body;
  }
  return { status: Number(x.statusCode || 200), data, raw: String(x.body || '') };
};

export async function main(): Promise<number> {
  const { check, einde } = checker('kluis-wizard-herontwerp-20261210');

  const envOud = { ...process.env };
  const tempRoot = mkdtempSync(join(tmpdir(), 'kluis-herontwerp-20261210-'));
  const prebackupDir = join(tempRoot, 'prebackups');
  mkdirSync(prebackupDir, { recursive: true });

  const validRsaPem = leesFixture('github-app-valid-rsa.pem').trim();
  const invalidEcPem = leesFixture('github-app-invalid-ec.pem').trim();
  const corruptPem = leesFixture('github-app-corrupt.pem').trim();
  const ghIds = JSON.parse(leesFixture('github-app-identifiers.json')) as {
    valid: { numericAppId: string; clientIdDot: string; clientIdCompact: string };
    invalid: { oauthClientIdAsAppId: string; empty: string; malformed: string };
  };
  const conflictFixtures = JSON.parse(leesFixture('kluis-conflicten-fixtures.json')) as {
    clusters: Array<{
      clusterId: string;
      purpose: string;
      conflictKind: string;
      records: Array<Record<string, any>>;
    }>;
  };

  // Pure checks (altijd uitvoerbaar zonder DB)
  {
    // R5: Stappenplan.tsx contract (geen gecombineerde textarea voor GitHub App, wel App ID + .pem upload)
    const wizardSrc = readFileSync('src/integraties/Stappenplan.tsx', 'utf8');
    check(
      'R5 Stappenplan.tsx: geen gecombineerde raw <textarea> voor GitHub App; wel apart App ID/Client ID veld + .pem upload',
      !/<textarea\b/i.test(wizardSrc) &&
        wizardSrc.includes("data-wizard-github-app='twee-velden'") &&
        wizardSrc.includes("data-wizard-veld='github-app-identifier'") &&
        wizardSrc.includes("data-wizard-veld='github-app-pem-upload'") &&
        wizardSrc.includes("'wizard-veld': 'github-app-pem'") &&
        wizardSrc.includes("focusVeld='identifier'") &&
        wizardSrc.includes("focusVeld='privateKey'") &&
        wizardSrc.includes('kopieerMetMelding') &&
        wizardSrc.includes('SLEUTEL_RESERVE')
    );

    const gidsId = gidsVoorDoel('github-app', 'identifier');
    const gidsPem = gidsVoorDoel('github-app', 'privateKey');
    check(
      'R1/R5 KluisHulpPopover: gidsVoorDoel focust per veld (identifier vs privateKey) met aparte titel, focusStap en docs',
      gidsId.titelUk !== gidsPem.titelUk &&
        gidsId.focusStap === 1 &&
        gidsPem.focusStap === 1 &&
        gidsId.links.some((l) => l.href.includes('generating-a-json-web-token')) &&
        gidsPem.links.some((l) => l.href.includes('managing-private-keys'))
    );

    const apiViewSrc = readFileSync('src/ApiPlatformWeergave.tsx', 'utf8');
    const geheimenSrc = readFileSync('src/geheimen/Geheimen.tsx', 'utf8');
    const kluisKaartSrc = readFileSync('src/kluis/KluisKaart.tsx', 'utf8');
    const kluisTaalSrc = readFileSync('src/kluis/kluis-taal.ts', 'utf8');
    check(
      'R1/R2/R3 UI-consistentie: ApiPlatformWeergave (herontwerpVlag subtitle & VaultStaat actief), Geheimen (kiesClusterHoofd), KluisKaart (geen dubbele titel) en klembord-terugval aanwezig',
      apiViewSrc.includes('herontwerpVlag?tr(') &&
        apiViewSrc.includes("s==='actief'||s==='zonder-termijn'") &&
        !apiViewSrc.includes("s==='ingesteld'") &&
        geheimenSrc.includes('kiesClusterHoofd') &&
        kluisKaartSrc.includes('toonCodeNaastTitel') &&
        kluisTaalSrc.includes("execCommand('copy')")
    );

    // R5: validatie GitHub App met synthetische RSA/EC/corrupt PEM en numerieke + Iv... + Ov23... IDs
    const okNum = valideerGithubAppInvoer({ identifier: ghIds.valid.numericAppId, privateKey: validRsaPem });
    const okDot = valideerGithubAppInvoer({ identifier: ghIds.valid.clientIdDot, privateKey: validRsaPem });
    const okCompact = valideerGithubAppInvoer({ identifier: ghIds.valid.clientIdCompact, privateKey: validRsaPem });
    check(
      'R5 GitHub App validatie: accepteert numeriek App ID (987654), Iv1.* en Iv23li* met RSA PEM',
      okNum.ok &&
        okNum.kind === 'app_id' &&
        okDot.ok &&
        okDot.kind === 'client_id' &&
        okCompact.ok &&
        okCompact.kind === 'client_id' &&
        Boolean(leesAppSleutel(okNum.ok ? okNum.tekst : '')) &&
        Boolean(leesAppSleutel(okDot.ok ? okDot.tekst : '')) &&
        Boolean(leesAppSleutel(okCompact.ok ? okCompact.tekst : ''))
    );

    const errOauth = valideerGithubAppInvoer({ identifier: ghIds.invalid.oauthClientIdAsAppId, privateKey: validRsaPem });
    const errEc = valideerGithubAppInvoer({ identifier: ghIds.valid.numericAppId, privateKey: invalidEcPem });
    const pkcs8EcPem = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    }).privateKey;
    const errPkcs8Ec = valideerGithubAppInvoer({ identifier: ghIds.valid.numericAppId, privateKey: pkcs8EcPem });
    const errCorrupt = valideerGithubAppInvoer({ identifier: ghIds.valid.numericAppId, privateKey: corruptPem });
    const formOauth = formulierNaarKluis({ doel: 'github-app', identifier: ghIds.invalid.oauthClientIdAsAppId, privateKey: validRsaPem });
    const formEc = formulierNaarKluis({ doel: 'github-app', identifier: ghIds.valid.numericAppId, privateKey: invalidEcPem });
    check(
      'R5 GitHub App validatie: weigert Ov23... OAuth ID, EC PRIVATE KEY (SEC1 & PKCS#8) en corrupt PEM met expliciete foutcodes',
      !errOauth.ok &&
        errOauth.code === 'GITHUB_APP_OAUTH_ID_VERKEERD_VELD' &&
        errOauth.veld === 'identifier' &&
        !errEc.ok &&
        errEc.code === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' &&
        errEc.veld === 'privateKey' &&
        !errPkcs8Ec.ok &&
        errPkcs8Ec.code === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' &&
        errPkcs8Ec.veld === 'privateKey' &&
        !errCorrupt.ok &&
        (errCorrupt.code === 'GITHUB_APP_PEM_ONGELDIG' || errCorrupt.code === 'GITHUB_APP_SLEUTEL_ONLEESBAAR') &&
        !formOauth.ok &&
        formOauth.code === 'GITHUB_APP_OAUTH_ID_VERKEERD_VELD' &&
        !formEc.ok &&
        formEc.code === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' &&
        foutVeldVoorServerCode('GITHUB_APP_OAUTH_ID_VERKEERD_VELD', 'github-app') === 'appId' &&
        foutVeldVoorServerCode('GITHUB_APP_EC_KEY_NIET_ONDERSTEUND', 'github-app') === 'privateKey'
    );

    // R2: pure clustering op alle 3 conflict-datasets
    const variants: ConflictVariant[] = conflictFixtures.clusters.flatMap((c) =>
      c.records.map((r) => ({
        recordId: String(r.recordId || r.id),
        keyName: String(r.keyName || r.naam),
        purpose: String(r.purpose || r.doel),
        usedBy: String(r.usedBy || r.purpose || r.doel),
        source: (r.source || 'vault') as ConflictVariant['source'],
        updatedAt: Number(r.updatedAt || Date.now()),
        createdAt: Number(r.createdAt || Date.now()),
        rotatedAt: Number(r.rotatedAt || r.createdAt || Date.now()),
        lastEditedBy: r.lastEditedBy,
        meta: r.meta,
        status: (r.status || 'active') as ConflictVariant['status'],
        // Voor telegram in deze pure check simuleren we het nog-niet-gearchiveerde conflict (deprecated: false),
        // naast het reeds gemarkeerde record uit de fixture.
        deprecated: c.purpose === 'telegram' ? false : Boolean(r.deprecated),
        isCanonical: Boolean(r.isCanonical),
        decryptError: Boolean(r.decryptError),
        formatError: r.formatError,
        fingerprintShort: String(r.fingerprintShort || ''),
        parsedIdentity: r.parsedIdentity,
      }))
    );
    const clustered = clusterKluisVariants(variants, new Map(), { includeSingletons: false });
    const byPurpose = new Map(clustered.clusters.map((cl) => [cl.purpose, cl]));
    check(
      'R2 pure clustering: detecteert github-app (value_conflict), telegram (status_conflict/format_mismatch) en microsoft (metadata_drift)',
      byPurpose.get('github-app')?.conflictKind === 'value_conflict' &&
        (byPurpose.get('telegram')?.conflictKind === 'status_conflict' ||
          byPurpose.get('telegram')?.conflictKind === 'format_mismatch') &&
        byPurpose.get('microsoft')?.conflictKind === 'metadata_drift' &&
        clustered.summary.openConflicts >= 2
    );

    // Regressie Gate 2: shadowed_by_env opgelost cluster blijft 'resolved' in volgende runs
    const shadowVariants: ConflictVariant[] = [
      {
        recordId: 'v-openai-1',
        keyName: 'OPENAI_API_KEY',
        purpose: 'openai',
        usedBy: 'openai',
        source: 'vault',
        updatedAt: 1000,
        createdAt: 1000,
        rotatedAt: 1000,
        meta: { geldigVan: '', geldigTot: '', soort: 'ai', van: 'OpenAI', verantwoordelijke: '', notitie: '' },
        status: 'active',
        deprecated: false,
        isCanonical: true,
        fingerprintShort: 'abcd1234',
      },
      {
        recordId: 'env:OPENAI_API_KEY',
        keyName: 'OPENAI_API_KEY',
        purpose: 'openai',
        usedBy: 'env',
        source: 'env',
        updatedAt: 2000,
        createdAt: 2000,
        rotatedAt: 2000,
        meta: { geldigVan: '', geldigTot: '', soort: '', van: '', verantwoordelijke: '', notitie: '' },
        status: 'active',
        deprecated: false,
        isCanonical: false,
        fingerprintShort: 'env',
      },
    ];
    const shadowResMap = new Map([
      ['purpose:openai', {
        clusterKey: 'purpose:openai',
        canonicalRecordId: 'v-openai-1',
        deprecatedRecordIds: [],
        status: 'resolved' as const,
        resolutionAction: 'promote_canonical',
        resolvedAt: 1500,
      }],
    ]);
    const shadowOut = clusterKluisVariants(shadowVariants, shadowResMap, { includeSingletons: true });
    const shadowCluster = shadowOut.clusters.find((c) => c.clusterKey === 'purpose:openai');
    check(
      'R2 regressie: opgelost shadowed_by_env cluster blijft status=resolved bij herhaalde evaluatie',
      shadowCluster?.status === 'resolved' && shadowCluster?.conflictKind === 'shadowed_by_env' && shadowCluster?.envShadowed === true
    );

    // R6: :8091 local preview guard unit checks (incl. cf-connecting-ip, cf-ray en lege sourceIp afwijzing)
    const prevFlag = process.env.MR_LOKAAL_VOORVERTONING;
    process.env.MR_LOKAAL_VOORVERTONING = '1';
    const allow127 = revealHostAllowed({ headers: { host: '127.0.0.1:8091' }, requestContext: { http: { sourceIp: '127.0.0.1' } } });
    const allowLocalhost = revealHostAllowed({ headers: { host: 'localhost:8091' }, requestContext: { http: { sourceIp: '::1' } } });
    const denyRemoteIp = revealHostAllowed({ headers: { host: '127.0.0.1:8091' }, requestContext: { http: { sourceIp: '203.0.113.9' } } });
    const denyEmptyIp = revealHostAllowed({ headers: { host: '127.0.0.1:8091' }, requestContext: { http: {} } });
    const denyCfIp = revealHostAllowed({ headers: { host: '127.0.0.1:8091', 'cf-connecting-ip': '127.0.0.1' }, requestContext: { http: { sourceIp: '127.0.0.1' } } });
    const denyCfRay = revealHostAllowed({ headers: { host: '127.0.0.1:8091', 'cf-ray': 'abc123' }, requestContext: { http: { sourceIp: '127.0.0.1' } } });
    const denyWrongHost = revealHostAllowed({ headers: { host: 'hub.tarasevych.com' }, requestContext: { http: { sourceIp: '127.0.0.1' } } });
    process.env.MR_LOKAAL_VOORVERTONING = '0';
    const denyFlagOff = revealHostAllowed({ headers: { host: '127.0.0.1:8091' }, requestContext: { http: { sourceIp: '127.0.0.1' } } });
    const allowProdAdmin = revealHostAllowed({ headers: { host: 'admin.tarasevych.com' }, requestContext: { http: { sourceIp: '203.0.113.9' } } });
    if (prevFlag === undefined) delete process.env.MR_LOKAAL_VOORVERTONING;
    else process.env.MR_LOKAAL_VOORVERTONING = prevFlag;
    check(
      'R6 revealHostAllowed: 127.0.0.1:8091 / localhost:8091 alleen met MR_LOKAAL_VOORVERTONING=1, loopback IP, zonder cf-connecting-ip/cf-ray en zonder lege sourceIp',
      allow127 && allowLocalhost && !denyRemoteIp && !denyEmptyIp && !denyCfIp && !denyCfRay && !denyWrongHost && !denyFlagOff && allowProdAdmin
    );
  }

  if (!process.env.DATABASE_URL_SYSTEM && !process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN DB-scenario: geen DATABASE_URL');
    rmSync(tempRoot, { recursive: true, force: true });
    return einde();
  }

  // Zorg dat alle benodigde lokale test-env aanwezig zijn (zonder iets in het pakket te wijzigen)
  const TEST_VAULT_KEY =
    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 ||
    'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
  const TEST_TOTP_KEY =
    process.env.TOTP_ENCRYPTION_KEY_V1 ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = TEST_VAULT_KEY;
  process.env.TOTP_ENCRYPTION_KEY_V1 = TEST_TOTP_KEY;
  process.env.KLUIS_PREBACKUP_DIR = prebackupDir;
  if (!existsSync('T:\\mijn-ruimte\\hulpmiddelen\\age\\backup-ontvanger.age.pub')) {
    const tmpPub = join(tempRoot, 'backup-ontvanger.age.pub');
    const { writeFileSync } = await import('node:fs');
    writeFileSync(tmpPub, 'age1st2ew4cecq2slgrx6vg22wzhwmfxqt706cdmlv5tuqwa49nk4cks0hjrmk\n', 'utf8');
    process.env.KLUIS_BACKUP_AGE_PUB_FILE = tmpPub;
  }
  delete process.env.STAP_OP_UIT;

  const tag = randomBytes(4).toString('hex');
  const ownerEmail = `kwh-owner-${tag}@example.test`;
  process.env.OWNER_EMAIL = ownerEmail;

  const sysPool = getPool('systeem');
  const ownerId = `kwh-owner-${tag}`;
  const adminReadUserId = `kwh-admin-${tag}`;
  const memberUserId = `kwh-member-${tag}`;
  const apiMemberUserId = `kwh-apimem-${tag}`;
  const userIdsToClean: string[] = [ownerId, adminReadUserId, memberUserId, apiMemberUserId];
  const auditEvents: Array<{ userId: string; action: string; result: string; details?: Record<string, unknown> }> = [];

  const ownerUser = {
    id: ownerId,
    email: ownerEmail,
    name: 'Test Eigenaar',
    role: 'owner',
    status: 'approved',
    entitlements: ['api-platform'],
  };
  const adminReadUser = {
    id: adminReadUserId,
    email: `admin-read-${tag}@example.test`,
    name: 'Admin Lezer',
    role: 'member',
    status: 'approved',
    entitlements: [],
  };
  const memberUser = {
    id: memberUserId,
    email: `member-${tag}@example.test`,
    name: 'Gewoon Lid',
    role: 'member',
    status: 'approved',
    entitlements: [],
  };
  const apiMemberUser = {
    id: apiMemberUserId,
    email: `api-member-${tag}@example.test`,
    name: 'API Lid Geen Beheer',
    role: 'member',
    status: 'approved',
    entitlements: ['api-platform'],
  };

  let currentActor: typeof ownerUser = ownerUser;
  let currentService = 'api';
  let currentSession = { id: `sess-${tag}`, createdAt: Date.now(), userId: ownerId };
  let currentAdminCap: 'admin.read' | 'apps.manage' | 'directories.manage' | '' = 'admin.read';

  const makeAuth = () => ({ user: currentActor, session: currentSession, service: currentService });
  const depsCommon = {
    requireSession: async () => makeAuth() as any,
    adminContext: async (_ev: Record<string, unknown>, _b: unknown, cap: string) => {
      if (currentActor.id === ownerId && currentService === 'admin') {
        return { ...makeAuth(), adminRole: 'owner', capabilities: ['admin.read', 'apps.manage', 'directories.manage'] };
      }
      if (currentActor.id === adminReadUserId && currentAdminCap === cap && currentService === 'admin') {
        return { ...makeAuth(), adminRole: 'auditor', capabilities: [cap] };
      }
      return { errorCode: 'OWNER_ADMIN_REQUIRED' };
    },
    respond: (data: unknown, status = 200) => ({ statusCode: status, body: JSON.stringify(data) }),
    fail: (message: string, status = 400, extra?: Record<string, unknown>) => ({
      statusCode: status,
      body: JSON.stringify({ error: message, ...(extra || {}) }),
    }),
    audit: async (userId: string, action: string, result: string, details?: Record<string, unknown>) => {
      auditEvents.push({ userId, action, result, details });
    },
    body: (b: unknown) => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {}),
  };

  const vaultRoutes = createApiPlatformVaultRoutes(depsCommon) as Record<string, any[]>;
  const statusRoutes = kluisSleutelStatusRoutes(depsCommon) as Record<string, any[]>;
  const conflictRoutes = kluisConflictenRoutes(depsCommon) as Record<string, any[]>;
  const notitiesRoutes = kluisNotitiesRoutes(depsCommon) as Record<string, any[]>;
  const accessRoutes = createAccessPlaneRoutes(depsCommon) as Record<string, any[]>;

  const call = async (
    routesObj: Record<string, any[]>,
    route: string,
    body: Record<string, unknown> = {},
    opts: { params?: Record<string, string>; host?: string; sourceIp?: string } = {}
  ) => {
    const res = await routesObj[route][0]({
      event: {
        headers: { host: opts.host || 'api.tarasevych.com', origin: `https://${opts.host || 'api.tarasevych.com'}` },
        requestContext: { http: { sourceIp: opts.sourceIp || '127.0.0.1' } },
      },
      body: { service: currentService, ...body },
      params: opts.params || {},
    });
    return leesRes(res);
  };

  registreerMethodenBron(async () => ({ passkey: true, totp: true, herstelcode: false }));

  // Zaai gebruikers in app.records (voor foto/naam lookup en eigenaarUserId())
  const now = Date.now();
  await sysPool.query(
    `INSERT INTO app.records (tbl, id, data) VALUES
     ('users', $1, $2::jsonb),
     ('users', $3, $4::jsonb),
     ('users', $5, $6::jsonb),
     ('users', $7, $8::jsonb)`,
    [
      ownerId,
      JSON.stringify({ email: ownerUser.email, name: ownerUser.name, picture: 'https://lh3.googleusercontent.com/a/test-owner=s96-c', role: 'member', status: 'approved', entitlements: ['api-platform'], createdAt: now, updatedAt: now }),
      adminReadUserId,
      JSON.stringify({ email: adminReadUser.email, name: adminReadUser.name, picture: 'javascript:alert(1)', role: 'member', status: 'approved', entitlements: [], createdAt: now, updatedAt: now }),
      memberUserId,
      JSON.stringify({ email: memberUser.email, name: memberUser.name, picture: '', role: 'member', status: 'approved', entitlements: [], createdAt: now, updatedAt: now }),
      apiMemberUserId,
      JSON.stringify({ email: apiMemberUser.email, name: apiMemberUser.name, picture: '', role: 'member', status: 'approved', entitlements: ['api-platform'], createdAt: now, updatedAt: now }),
    ]
  );

  try {
    // ------------------------------------------------------------------ R1: Governance & sleutel-status
    const migSql = readFileSync('migrations/0380_kluis_herontwerp_v1.sql', 'utf8');
    const flagRes = await sysPool.query(
      `SELECT sleutel, aan, standaard FROM app.feature_flags WHERE sleutel = 'kluis-wizard-herontwerp-v1'`
    );
    check(
      'R1 Governance: migratie 0380 zet kluis-wizard-herontwerp-v1 standaard UIT (false, false) en DB standaard=false',
      /kluis-wizard-herontwerp-v1[\s\S]{0,300}false,\s*false/i.test(migSql) &&
        flagRes.rows.length === 1 &&
        flagRes.rows[0].standaard === false,
      JSON.stringify(flagRes.rows[0] || null)
    );

    // Unauthorized member (zonder api-platform en zonder admin.read) krijgt 403
    currentActor = memberUser;
    currentService = 'api';
    const stUnauth = await call(statusRoutes, 'POST /api/owner/kluis/sleutel-status');
    check('R1 sleutel-status: onbevoegde gebruiker krijgt 403', stUnauth.status === 403);

    // Verkeerde service ('hub') krijgt 403
    currentActor = ownerUser;
    currentService = 'hub';
    const stWrongSvc = await call(statusRoutes, 'POST /api/owner/kluis/sleutel-status');
    check('R1 sleutel-status: verkeerde service (hub) krijgt 403', stWrongSvc.status === 403);

    // admin.read gebruiker op admin service mag sleutel-status lezen; test fallback & active & missing zonder geheimen te lekken
    currentActor = adminReadUser;
    currentService = 'admin';
    currentAdminCap = 'admin.read';
    delete process.env.GITHUB_KOPPELING_SLEUTEL_V1;
    delete process.env.MAIL_TOKEN_ENCRYPTION_KEY_V1;
    process.env.TOTP_ENCRYPTION_KEY_V1 = TEST_TOTP_KEY;
    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = TEST_VAULT_KEY;

    const stFallback = await call(statusRoutes, 'POST /api/owner/kluis/sleutel-status');
    const keysFb: Array<{ envName: string; mode: string; fallbackTarget?: string }> = stFallback.data?.keys || [];
    const kVault = keysFb.find((k) => k.envName === 'OWNER_VAULT_ENCRYPTION_KEY_V1');
    const kGh = keysFb.find((k) => k.envName === 'GITHUB_KOPPELING_SLEUTEL_V1');
    const kTotp = keysFb.find((k) => k.envName === 'TOTP_ENCRYPTION_KEY_V1');
    const kMailTok = keysFb.find((k) => k.envName === 'MAIL_TOKEN_ENCRYPTION_KEY_V1');
    check(
      'R1 sleutel-status: active (OWNER_VAULT), fallback (GITHUB_KOPPELING -> TOTP), missing (MAIL_TOKEN), en geen sleutelbytes gelekt',
      stFallback.status === 200 &&
        stFallback.data?.ok === true &&
        kVault?.mode === 'active' &&
        kTotp?.mode === 'active' &&
        kGh?.mode === 'fallback' &&
        kGh?.fallbackTarget === 'TOTP_ENCRYPTION_KEY_V1' &&
        kMailTok?.mode === 'missing' &&
        !stFallback.raw.includes(TEST_VAULT_KEY) &&
        !stFallback.raw.includes(TEST_TOTP_KEY),
      JSON.stringify({ kVault: kVault?.mode, kTotp: kTotp?.mode, kGh, kMailTok: kMailTok?.mode })
    );

    // Met GITHUB_KOPPELING_SLEUTEL_V1 gezet -> mode === 'active'
    const TEST_GH_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    process.env.GITHUB_KOPPELING_SLEUTEL_V1 = TEST_GH_KEY;
    const stGhActive = await call(statusRoutes, 'POST /api/owner/kluis/sleutel-status');
    const kGhActive = (stGhActive.data?.keys || []).find((k: any) => k.envName === 'GITHUB_KOPPELING_SLEUTEL_V1');
    check(
      'R1 sleutel-status: met GITHUB_KOPPELING_SLEUTEL_V1 gezet -> mode=active zonder lekkage',
      stGhActive.status === 200 && kGhActive?.mode === 'active' && !stGhActive.raw.includes(TEST_GH_KEY),
      JSON.stringify(kGhActive)
    );
    delete process.env.GITHUB_KOPPELING_SLEUTEL_V1;

    // Herstel naar owner op api-service
    currentActor = ownerUser;
    currentService = 'api';
    currentSession = { id: `sess-${tag}`, createdAt: Date.now(), userId: ownerId };

    // ------------------------------------------------------------------ R5 /vault/save duplicate guard & R3 Direct edit + reveal + delete
    const ghVal1 = bouwAppSleutelTekst({ identifier: ghIds.valid.numericAppId, privateKey: validRsaPem });
    const ghVal2 = bouwAppSleutelTekst({ identifier: ghIds.valid.clientIdDot, privateKey: validRsaPem });

    await passkeyStapOpVastleggen(makeAuth());
    const save1 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app',
      purpose: 'github-app',
      value: ghVal1,
      meta: { soort: 'service', van: 'GitHub App (987654)', verantwoordelijke: 'Test Eigenaar', geldigTot: '2027-11-01' },
    });
    const ghId1 = String(save1.data?.item?.id || '');
    check('R3/R5 opslaan github-app lukt (200)', save1.status === 200 && Boolean(ghId1));

    // Tweede andere naam op zelfde purpose -> 409 OWNER_VAULT_DUPLICATE_CONFLICT
    const saveDup409 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app-sleutel',
      purpose: 'github-app',
      value: ghVal2,
    });
    check(
      'R5 /vault/save weigert stil duplicaat met 409 OWNER_VAULT_DUPLICATE_CONFLICT',
      saveDup409.status === 409 && saveDup409.data?.error === 'OWNER_VAULT_DUPLICATE_CONFLICT' && saveDup409.data?.clusterKey === 'purpose:github-app',
      JSON.stringify(saveDup409.data)
    );

    // Negatieve /vault/save checks voor GitHub App (EC PEM, Ov23..., corrupt PEM)
    const saveEcFail = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app-bad-ec',
      purpose: 'github-app',
      value: bouwAppSleutelTekst({ identifier: ghIds.valid.numericAppId, privateKey: invalidEcPem }),
      allowDuplicate: true,
    });
    const saveOvFail = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app-bad-ov',
      purpose: 'github-app',
      value: `client_id: ${ghIds.invalid.oauthClientIdAsAppId}\n${validRsaPem}`,
      allowDuplicate: true,
    });
    const saveCorruptFail = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app-bad-corrupt',
      purpose: 'github-app',
      value: bouwAppSleutelTekst({ identifier: ghIds.valid.numericAppId, privateKey: corruptPem }),
      allowDuplicate: true,
    });
    const pkcs8EcPemRoute = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    }).privateKey;
    const savePkcs8EcFail = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app-bad-pkcs8-ec',
      purpose: 'github-app',
      value: bouwAppSleutelTekst({ identifier: ghIds.valid.numericAppId, privateKey: pkcs8EcPemRoute }),
      allowDuplicate: true,
    });
    check(
      'R5 /vault/save weigert EC PEM (SEC1 & PKCS#8), Ov23... OAuth ID en corrupt PEM (400)',
      saveEcFail.status === 400 &&
        saveEcFail.data?.error === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' &&
        savePkcs8EcFail.status === 400 &&
        savePkcs8EcFail.data?.error === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' &&
        saveOvFail.status === 400 &&
        saveOvFail.data?.error === 'GITHUB_APP_OAUTH_ID_VERKEERD_VELD' &&
        saveCorruptFail.status === 400,
      JSON.stringify({ ec: saveEcFail.data, pkcs8Ec: savePkcs8EcFail.data, ov: saveOvFail.data, corrupt: saveCorruptFail })
    );

    const pkcs8EcEnv = encryptValue(
      bouwAppSleutelTekst({ identifier: ghIds.valid.numericAppId, privateKey: pkcs8EcPemRoute }),
      process.env.OWNER_VAULT_ENCRYPTION_KEY_V1!,
      ownerId,
      'github-app-pkcs8-legacy'
    );
    const [pkcs8VaultId] = await db.add('owner_vault_v1', [{
      ownerUserId: ownerId,
      keyName: 'github-app-pkcs8-legacy',
      purpose: 'github-app',
      usedBy: 'github-app',
      algorithm: pkcs8EcEnv.algorithm,
      keyVersion: pkcs8EcEnv.keyVersion,
      keySource: 'OWNER_VAULT_ENCRYPTION_KEY_V1',
      ciphertext: pkcs8EcEnv.ciphertext,
      iv: pkcs8EcEnv.iv,
      authTag: pkcs8EcEnv.authTag,
      meta: { geldigVan: '2026-12-10', geldigTot: '2027-12-10', soort: 'service', van: 'Legacy PKCS8 EC', verantwoordelijke: 'Test Eigenaar', notitie: '' },
      gemeld: {},
      deprecated: false,
      createdAt: Date.now() - 5000,
      updatedAt: Date.now() - 5000,
      rotatedAt: Date.now() - 5000,
    }]);
    const lijstMetPkcs8Ec = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/lijst', { includeSingletons: false });
    const ghClusterPkcs8 = (lijstMetPkcs8Ec.data?.clusters || []).find((c: any) => c.clusterKey === 'purpose:github-app');
    const pkcs8Variant = (ghClusterPkcs8?.variants || []).find((v: any) => v.recordId === pkcs8VaultId);
    check(
      'R2/R5 regressie: /conflicten/lijst meldt GITHUB_APP_EC_KEY_NIET_ONDERSTEUND voor opgeslagen PKCS#8 EC-sleutel',
      lijstMetPkcs8Ec.status === 200 && pkcs8Variant?.formatError === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND',
      JSON.stringify({ status: lijstMetPkcs8Ec.status, pkcs8Variant })
    );
    await db.delete('owner_vault_v1', [pkcs8VaultId]);

    // Opslaan met allowDuplicate: true (om conflict-cluster in DB te testen)
    await passkeyStapOpVastleggen(makeAuth());
    const save2 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'github-app-sleutel',
      purpose: 'github-app',
      value: ghVal2,
      allowDuplicate: true,
      meta: { soort: 'service', van: 'GitHub App (Iv1)', verantwoordelijke: 'Admin Lezer', geldigTot: '2027-12-03' },
    });
    const ghId2 = String(save2.data?.item?.id || '');
    check('R5 /vault/save met allowDuplicate=true bewaart tweede variant voor conflictbeheer', save2.status === 200 && Boolean(ghId2) && ghId2 !== ghId1);

    // Zaai ook 'telegram' (actief + verlopen/corrupt) en 'microsoft' (identieke waarde, afwijkende metadata)
    await passkeyStapOpVastleggen(makeAuth());
    const tgSave1 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'TELEGRAM_BOT_TOKEN',
      purpose: 'telegram',
      value: '123456789:SYNTHETIC_ACTIVE_TELEGRAM_TOKEN_ALPHA',
      meta: { soort: 'service', van: 'Telegram Bot', verantwoordelijke: 'Test Eigenaar', geldigTot: '2027-06-01' },
    });
    const tgId1 = String(tgSave1.data?.item?.id || '');
    // Voeg tweede telegram-rij met corrupte/verlopen staat toe (direct via db.add om format/decrypt/expired conflict te simuleren)
    const [tgId2] = await db.add('owner_vault_v1', [{
      ownerUserId: ownerId,
      keyName: 'telegram_bot_legacy',
      purpose: 'telegram',
      usedBy: 'telegram',
      algorithm: 'AES-256-GCM',
      keyVersion: 1,
      keySource: 'OWNER_VAULT_ENCRYPTION_KEY_V1',
      ciphertext: 'Y29ycnVwdA',
      iv: 'AAAAAAAAAAAAAAAA',
      authTag: 'AAAAAAAAAAAAAAAAAAAAAA',
      meta: { geldigVan: '2026-01-01', geldigTot: '2026-06-01', soort: 'service', van: 'Telegram Legacy', verantwoordelijke: 'Oud', notitie: 'Verlopen' },
      gemeld: {},
      deprecated: false,
      createdAt: now - 86_400_000,
      updatedAt: now - 86_400_000,
      rotatedAt: now - 86_400_000,
    }]);

    // Microsoft dubbele identieke waarde met metadata-drift
    await passkeyStapOpVastleggen(makeAuth());
    const msSave1 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'MICROSOFT_CLIENT_SECRET',
      purpose: 'microsoft',
      value: 'ms-synthetic-shared-secret-value-0001',
      meta: { soort: 'service', van: 'Entra ID', verantwoordelijke: 'Test Eigenaar', geldigTot: '2027-01-15' },
    });
    const msId1 = String(msSave1.data?.item?.id || '');
    await passkeyStapOpVastleggen(makeAuth());
    const msSave2 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'microsoft-entra-secret',
      purpose: 'microsoft',
      value: 'ms-synthetic-shared-secret-value-0001',
      allowDuplicate: true,
      meta: { soort: 'service', van: 'Graph Mail', verantwoordelijke: 'Admin Lezer', geldigTot: '2027-11-20' },
    });
    const msId2 = String(msSave2.data?.item?.id || '');

    // purpose: 'other' mag WEL meerdere records opslaan zonder 409
    await passkeyStapOpVastleggen(makeAuth());
    const other1 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'eigen-sleutel-1',
      purpose: 'other',
      value: 'eigen-waarde-1',
    });
    await passkeyStapOpVastleggen(makeAuth());
    const other2 = await call(vaultRoutes, 'POST /api/owner/api-platform/vault/save', {
      name: 'eigen-sleutel-2',
      purpose: 'other',
      value: 'eigen-waarde-2',
    });
    check('R5 purpose=other staat meerdere losse sleutels toe zonder 409', other1.status === 200 && other2.status === 200);

    // ------------------------------------------------------------------ R2: Conflicten lijst, canonieke keuzes, vergelijk, oplossen
    const countVoorLijst = (await db.list('owner_vault_v1', { filter: { ownerUserId: ownerId }, limit: 100 })).items.length;
    const lijstRes = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/lijst', { includeSingletons: false });
    const countNaLijst = (await db.list('owner_vault_v1', { filter: { ownerUserId: ownerId }, limit: 100 })).items.length;
    const dbConflicten = await sysPool.query(
      `SELECT cluster_key, conflict_kind, status FROM app.kluis_conflicten WHERE owner_user_id = $1`,
      [ownerId]
    );
    const openKeys = new Set(dbConflicten.rows.filter((r: any) => r.status === 'open').map((r: any) => r.cluster_key));
    check(
      'R2 /conflicten/lijst: detecteert en bewaart open clusters in app.kluis_conflicten zonder auto-verwijdering en zonder plaintext',
      lijstRes.status === 200 &&
        lijstRes.data?.plaintextReturned === false &&
        countNaLijst === countVoorLijst &&
        openKeys.has('purpose:github-app') &&
        openKeys.has('purpose:telegram') &&
        openKeys.has('purpose:microsoft') &&
        auditEvents.some((e) => e.action === 'owner.kluis.conflict.detected'),
      JSON.stringify({ openKeys: [...openKeys], summary: lijstRes.data?.summary })
    );

    // Verbindingen & github-koppeling-opslag kiezen canoniek record
    const connCards = await apiPlatformConnectionCards(ownerId, ownerUser.email);
    const tgCard = connCards.find((c) => c.id === 'telegram');
    setKoppelingKluis(null);
    const ghAppGelezen = await appSleutel(ownerId);
    const ghAanwezig = await doelAanwezig(ownerId, 'github-app');
    const canonGh = kiesKanoniekeKluisRij(
      [{ id: ghId1, keyName: 'github-app', purpose: 'github-app', updatedAt: 100 }, { id: ghId2, keyName: 'github-app-sleutel', purpose: 'github-app', updatedAt: 200 }],
      'github-app',
      ghId1
    );
    check(
      'R2 canonieke lezing: apiPlatformConnectionCards (telegram) en github-koppeling-opslag (appSleutel) gebruiken canoniek record',
      tgCard?.status === 'configured' &&
        tgCard?.hasConflict === true &&
        tgCard?.vaultName === 'TELEGRAM_BOT_TOKEN' &&
        ghAanwezig === true &&
        ghAppGelezen !== null &&
        canonGh?.id === ghId1,
      JSON.stringify({ tgCard, ghAppFound: Boolean(ghAppGelezen), canonId: canonGh?.id })
    );

    // /conflicten/vergelijk zonder includeSecrets -> 200 zonder secrets
    const vergMeta = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/vergelijk', {
      clusterKey: 'purpose:github-app',
      includeSecrets: false,
    });
    check(
      'R2 /conflicten/vergelijk zonder secrets: 200 met metadata/fingerprints, plaintextReturned=false',
      vergMeta.status === 200 &&
        vergMeta.data?.plaintextReturned === false &&
        !vergMeta.raw.includes(validRsaPem.slice(30, 70))
    );

    // /conflicten/vergelijk met includeSecrets=true ZONDER step-up -> 403
    const vergNoStep = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/vergelijk', {
      clusterKey: 'purpose:github-app',
      includeSecrets: true,
      confirm: 'REVEAL_SECRET',
    });
    check('R2 /conflicten/vergelijk met includeSecrets zonder step-up -> 403 STEP_UP_STRONG_REQUIRED', vergNoStep.status === 403 && vergNoStep.data?.error === 'STEP_UP_STRONG_REQUIRED');

    // /conflicten/vergelijk met includeSecrets=true MET step-up -> 200, revealedValue aanwezig, geaudit
    await passkeyStapOpVastleggen(makeAuth());
    const vergMetStep = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/vergelijk', {
      clusterKey: 'purpose:github-app',
      includeSecrets: true,
      confirm: 'REVEAL_SECRET',
    });
    const vergOpnieuw = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/vergelijk', {
      clusterKey: 'purpose:github-app',
      includeSecrets: true,
      confirm: 'REVEAL_SECRET',
    });
    check(
      'R2 /conflicten/vergelijk met step-up toont beide waarden, auditeert owner.api.vault.revealed, en is eenmalig',
      vergMetStep.status === 200 &&
        vergMetStep.data?.plaintextReturned === true &&
        vergMetStep.data?.variants?.some((v: any) => v.recordId === ghId1 && v.revealedValue === ghVal1) &&
        vergMetStep.data?.variants?.some((v: any) => v.recordId === ghId2 && v.revealedValue === ghVal2) &&
        auditEvents.some((e) => e.action === 'owner.api.vault.revealed' && e.details?.clusterKey === 'purpose:github-app') &&
        vergOpnieuw.status === 403
    );

    // /conflicten/oplossen zonder step-up -> 403
    const oplNoStep = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/oplossen', {
      clusterKey: 'purpose:microsoft',
      actie: 'merge_meta',
      canonicalRecordId: msId1,
      targetRecordIds: [msId2],
    });
    check('R2 /conflicten/oplossen zonder step-up -> 403 STEP_UP_STRONG_REQUIRED', oplNoStep.status === 403);

    // delete_deprecated zonder CONFIRM_ARCHIVE_DELETE -> 400
    const oplNoConf = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/oplossen', {
      clusterKey: 'purpose:telegram',
      actie: 'delete_deprecated',
      canonicalRecordId: tgId1,
      targetRecordIds: [tgId2],
      confirmation: 'WRONG',
    });
    check('R2 /conflicten/oplossen delete_deprecated zonder CONFIRM_ARCHIVE_DELETE -> 400', oplNoConf.status === 400 && oplNoConf.data?.error === 'KLUIS_DELETE_CONFIRMATION_REQUIRED');

    // Abort-check: als age-pub ontbreekt OF afwijkende age-ontvanger heeft -> geweigerd en geen record gewijzigd
    const prevPubEnv = process.env.KLUIS_BACKUP_AGE_PUB_FILE;
    const wrongPubFile = join(tempRoot, 'wrong-recipient.age.pub');
    // Geldige bech32 age1-sleutel (niet gelijk aan age1st2ew4c...) voor negatieve controle
    writeFileSync(wrongPubFile, 'age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p\n', 'utf8');
    process.env.KLUIS_BACKUP_AGE_PUB_FILE = wrongPubFile;
    const mismatchRes = await maakKluisReservekopie({
      ownerUserId: ownerId,
      actorUserId: ownerId,
      clusterKey: 'purpose:microsoft',
      reason: 'merge_meta',
      records: [{ id: msId1, keyName: 'MICROSOFT_CLIENT_SECRET', purpose: 'microsoft' }],
    });
    process.env.KLUIS_BACKUP_AGE_PUB_FILE = join(tempRoot, 'bestaat-niet.age.pub');
    await passkeyStapOpVastleggen(makeAuth());
    const oplBackupFail = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/oplossen', {
      clusterKey: 'purpose:microsoft',
      actie: 'merge_meta',
      canonicalRecordId: msId1,
      targetRecordIds: [msId2],
      mergedMeta: { geldigTot: '2027-11-20', notitie: 'Samengevoegd' },
    });
    const ms2NaFail = (await db.get<Record<string, any>>('owner_vault_v1', [msId2]))[0];
    if (prevPubEnv === undefined) delete process.env.KLUIS_BACKUP_AGE_PUB_FILE;
    else process.env.KLUIS_BACKUP_AGE_PUB_FILE = prevPubEnv;
    check(
      'R2 maakKluisReservekopie weigert verkeerde ontvanger (KLUIS_BACKUP_AGE_RECIPIENT_MISMATCH) en /oplossen breekt af met 500 KLUIS_BACKUP_MISLUKT bij ontbrekende sleutel',
      !mismatchRes.ok &&
        mismatchRes.error === 'KLUIS_BACKUP_AGE_RECIPIENT_MISMATCH' &&
        oplBackupFail.status === 500 &&
        oplBackupFail.data?.error === 'KLUIS_BACKUP_MISLUKT' &&
        ms2NaFail?.deprecated === false,
      JSON.stringify({ mismatchRes, oplBackupFail })
    );

    // Geldige merge_meta op microsoft -> .age bestand aangemaakt + canonieke meta bijgewerkt + target deprecated + audit
    await passkeyStapOpVastleggen(makeAuth());
    const oplMerge = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/oplossen', {
      clusterKey: 'purpose:microsoft',
      actie: 'merge_meta',
      canonicalRecordId: msId1,
      targetRecordIds: [msId2],
      mergedMeta: { geldigTot: '2027-11-20', notitie: 'Samengevoegd uit duplicaat' },
    });
    const mergeBackupOk =
      typeof oplMerge.data?.backupPath === 'string' &&
      existsSync(oplMerge.data.backupPath) &&
      readFileSync(oplMerge.data.backupPath, 'latin1').startsWith('age-encryption.org/v1\n-> X25519 ');
    const ms1Na = (await db.get<Record<string, any>>('owner_vault_v1', [msId1]))[0];
    const ms2Na = (await db.get<Record<string, any>>('owner_vault_v1', [msId2]))[0];
    check(
      'R2 merge_meta: maakt geldig .age-voorback-upbestand, werkt canoniek record bij, markeert duplicaat deprecated, auditeert resolved',
      oplMerge.status === 200 &&
        oplMerge.data?.status === 'resolved' &&
        mergeBackupOk &&
        ms1Na?.meta?.geldigTot === '2027-11-20' &&
        ms2Na?.deprecated === true &&
        ms2Na?.canonicalId === msId1 &&
        auditEvents.some((e) => e.action === 'owner.kluis.conflict.resolved' && e.details?.clusterKey === 'purpose:microsoft'),
      JSON.stringify({ status: oplMerge.status, data: oplMerge.data, mergeBackupOk })
    );

    // Geldige delete_deprecated op telegram -> .age voorback-up + verwijderd uit DB + canoniek blijft
    await passkeyStapOpVastleggen(makeAuth());
    const oplDel = await call(conflictRoutes, 'POST /api/owner/kluis/conflicten/oplossen', {
      clusterKey: 'purpose:telegram',
      actie: 'delete_deprecated',
      canonicalRecordId: tgId1,
      targetRecordIds: [tgId2],
      confirmation: 'CONFIRM_ARCHIVE_DELETE',
    });
    const tg2Weg = (await db.get('owner_vault_v1', [tgId2]))[0];
    const tg1Blijft = (await db.get('owner_vault_v1', [tgId1]))[0];
    check(
      'R2 delete_deprecated: maakt .age-voorback-upbestand vóór verwijdering, verwijdert corrupt/verlopen record en behoudt canoniek record',
      oplDel.status === 200 &&
        typeof oplDel.data?.backupPath === 'string' &&
        existsSync(oplDel.data.backupPath) &&
        !tg2Weg &&
        Boolean(tg1Blijft)
    );

    // ------------------------------------------------------------------ R3: Direct edit, metadata preservation, roundtrip, negative auth & delete pre-backup
    const eigen1Id = String(other1.data?.item?.id || '');
    const eigen1Voor = (await db.get<Record<string, any>>('owner_vault_v1', [eigen1Id]))[0]!;

    // Pure metadata edit -> geen step-up vereist, ciphertext/iv/authTag identiek, version +1
    const editMetaOnly = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/edit',
      { meta: { notitie: 'Alleen metadata aangepast', verantwoordelijke: 'Test Eigenaar' } },
      { params: { id: eigen1Id } }
    );
    const eigen1NaMeta = (await db.get<Record<string, any>>('owner_vault_v1', [eigen1Id]))[0]!;
    check(
      'R3 /vault/:id/edit (alleen metadata): geen step-up vereist; ciphertext, iv en authTag exact behouden',
      editMetaOnly.status === 200 &&
        eigen1NaMeta.version === Number(eigen1Voor.version || 1) + 1 &&
        eigen1NaMeta.ciphertext === eigen1Voor.ciphertext &&
        eigen1NaMeta.iv === eigen1Voor.iv &&
        eigen1NaMeta.authTag === eigen1Voor.authTag
    );

    // Secret edit -> vereist step-up, overschrijft in-place zonder duplicaat, roundtrip via reveal
    const editSecretNoStep = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/edit',
      { value: 'eigen-waarde-overschreven-123' },
      { params: { id: eigen1Id } }
    );
    check('R3 /vault/:id/edit (nieuw geheim) zonder step-up -> 403 STEP_UP_STRONG_REQUIRED', editSecretNoStep.status === 403);

    const countVoorEdit = (await db.list('owner_vault_v1', { filter: { ownerUserId: ownerId }, limit: 100 })).items.length;
    await passkeyStapOpVastleggen(makeAuth());
    const editSecretOk = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/edit',
      { value: 'eigen-waarde-overschreven-123', expectedVersion: eigen1NaMeta.version },
      { params: { id: eigen1Id } }
    );
    const countNaEdit = (await db.list('owner_vault_v1', { filter: { ownerUserId: ownerId }, limit: 100 })).items.length;
    check(
      'R3 /vault/:id/edit (nieuw geheim) met step-up overschrijft in-place zonder duplicaat',
      editSecretOk.status === 200 && countNaEdit === countVoorEdit && editSecretOk.data?.item?.version === eigen1NaMeta.version + 1
    );

    // Regressie Gate 2: gelijktijdige /vault/:id/edit met dezelfde expectedVersion -> één 200, één 409 OWNER_VAULT_VERSION_CONFLICT
    const vSync = Number(editSecretOk.data?.item?.version || 0);
    const [raceA, raceB] = await Promise.all([
      call(vaultRoutes, 'POST /api/owner/api-platform/vault/:id/edit', { meta: { notitie: 'Race A' }, expectedVersion: vSync }, { params: { id: eigen1Id } }),
      call(vaultRoutes, 'POST /api/owner/api-platform/vault/:id/edit', { meta: { notitie: 'Race B' }, expectedVersion: vSync }, { params: { id: eigen1Id } }),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    const raceConflict = raceA.status === 409 ? raceA : raceB;
    check(
      'R3 regressie: gelijktijdige /vault/:id/edit met dezelfde expectedVersion geeft [200, 409] OWNER_VAULT_VERSION_CONFLICT',
      raceStatuses[0] === 200 && raceStatuses[1] === 409 && raceConflict.data?.error === 'OWNER_VAULT_VERSION_CONFLICT',
      JSON.stringify({ raceStatuses, conflictData: raceConflict.data })
    );

    // Negatieve auth voor reveal:
    // 1) Foute TOTP via /api/owner/access/stap-op gevolgd door reveal -> mislukt en reveal blijft 403
    const totpSecretB32 = 'JBSWY3DPEHPK3PXP';
    await db.add('identity_totp_v1', [{
      userId: ownerId,
      secretEnc: sealWithEnvKey('TOTP_ENCRYPTION_KEY_V1', totpSecretB32, `identity-totp:v1:${ownerId}`),
      confirmed: true,
      createdAt: now,
      updatedAt: now,
    }]);
    const wrongTotp = await call(accessRoutes, 'POST /api/owner/access/stap-op', { code: '000000' });
    const revAfterWrongTotp = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/reveal',
      { confirm: 'REVEAL_SECRET' },
      { params: { id: eigen1Id } }
    );
    check(
      'R3 negatieve auth: foute TOTP weigert stap-op (400) en reveal blijft geblokkeerd (403)',
      wrongTotp.status === 400 && wrongTotp.data?.error === 'ACCESS_TOTP_INVALID' && revAfterWrongTotp.status === 403 && !revAfterWrongTotp.raw.includes('eigen-waarde-overschreven-123'),
      JSON.stringify({ wrongTotp, revStatus: revAfterWrongTotp.status })
    );

    // 2) Verlopen step-up (> 5 min geleden) -> reveal 403
    await totpStapOpVastleggen(makeAuth(), 'totp');
    const stepRows = await db.list<Record<string, any>>('owner_step_up_v1', { filter: { userId: ownerId }, limit: 10 });
    for (const sr of stepRows.items) {
      const { id: srid, ...rest } = sr;
      const oudTijd = Date.now() - 10 * 60_000;
      const sessies: Record<string, number> = {};
      const sterkSessies: Record<string, number> = {};
      for (const k of Object.keys(rest.sessies || {})) sessies[k] = oudTijd;
      for (const k of Object.keys(rest.sterkSessies || {})) sterkSessies[k] = oudTijd;
      await db.update('owner_step_up_v1', [{ id: srid, record: { ...rest, sessies, sterkSessies, updatedAt: oudTijd } }]);
    }
    const revExpired = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/reveal',
      { confirm: 'REVEAL_SECRET' },
      { params: { id: eigen1Id } }
    );
    check('R3 negatieve auth: verlopen step-up (> 5 min) weigert reveal (403)', revExpired.status === 403 && !revExpired.raw.includes('eigen-waarde-overschreven-123'));

    // 3) Geldige passkey step-up -> reveal geeft exact de bewerkte waarde terug + uitgebreid audit-detail
    await passkeyStapOpVastleggen(makeAuth());
    const revOk = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/reveal',
      { confirm: 'REVEAL_SECRET' },
      { params: { id: eigen1Id } }
    );
    const revAudit = auditEvents.find(
      (e) => e.action === 'owner.api.vault.revealed' && e.result === 'success' && e.details?.recordId === eigen1Id
    );
    check(
      'R3 roundtrip & audit: reveal geeft bewerkte waarde terug en logt who/when/method/recordId zonder plaintext',
      revOk.status === 200 &&
        revOk.data?.revealedValue === 'eigen-waarde-overschreven-123' &&
        Boolean(revAudit?.details?.actorUserId) &&
        Boolean(revAudit?.details?.timestamp) &&
        revAudit?.details?.method === 'passkey' &&
        revAudit?.details?.recordId === eigen1Id &&
        !JSON.stringify(revAudit).includes('eigen-waarde-overschreven-123')
    );

    // 4) R6 end-to-end reveal via 127.0.0.1:8091 met en zonder MR_LOKAAL_VOORVERTONING
    process.env.MR_LOKAAL_VOORVERTONING = '1';
    await passkeyStapOpVastleggen(makeAuth());
    const revLocalOk = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/reveal',
      { confirm: 'REVEAL_SECRET' },
      { params: { id: eigen1Id }, host: '127.0.0.1:8091', sourceIp: '127.0.0.1' }
    );
    const revLocalRemoteDenied = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/reveal',
      { confirm: 'REVEAL_SECRET' },
      { params: { id: eigen1Id }, host: '127.0.0.1:8091', sourceIp: '203.0.113.5' }
    );
    process.env.MR_LOKAAL_VOORVERTONING = '0';
    const revLocalFlagDenied = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/reveal',
      { confirm: 'REVEAL_SECRET' },
      { params: { id: eigen1Id }, host: '127.0.0.1:8091', sourceIp: '127.0.0.1' }
    );
    check(
      'R6 /vault/:id/reveal op :8091: staat alleen loopback toe met MR_LOKAAL_VOORVERTONING=1, weigert niet-loopback en uitgeschakelde vlag',
      revLocalOk.status === 200 &&
        revLocalOk.data?.revealedValue === 'eigen-waarde-overschreven-123' &&
        revLocalRemoteDenied.status === 403 &&
        revLocalRemoteDenied.data?.error === 'OWNER_VAULT_REVEAL_HOST_FORBIDDEN' &&
        revLocalFlagDenied.status === 403 &&
        revLocalFlagDenied.data?.error === 'OWNER_VAULT_REVEAL_HOST_FORBIDDEN'
    );

    // 5) /vault/:id/delete maakt .age voorback-up vóór verwijderen
    await passkeyStapOpVastleggen(makeAuth());
    const delEigen = await call(
      vaultRoutes,
      'POST /api/owner/api-platform/vault/:id/delete',
      {},
      { params: { id: eigen1Id } }
    );
    const eigen1Weg = (await db.get('owner_vault_v1', [eigen1Id]))[0];
    check(
      'R3 /vault/:id/delete: maakt .age-voorback-upbestand en verwijdert record uit owner_vault_v1',
      delEigen.status === 200 &&
        typeof delEigen.data?.backupPath === 'string' &&
        existsSync(delEigen.data.backupPath) &&
        !eigen1Weg
    );

    // ------------------------------------------------------------------ R4: Block-Level Comments & ACLs
    currentActor = ownerUser;
    currentService = 'api';
    const noteAddVault = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'vault',
      recordKey: ghId1,
      tekst: 'Перевірено ключі для github-app / Gecontroleerd voor github-app',
    });
    const vaultNoteId = String(noteAddVault.data?.item?.id || '');
    check(
      'R4 notitie toevoegen (vault): voegt auteur naam, veilige foto en timestamp toe + audit',
      noteAddVault.status === 200 &&
        Boolean(vaultNoteId) &&
        noteAddVault.data?.item?.auteur?.naam === ownerUser.name &&
        /^https:\/\/lh3\.googleusercontent\.com\//.test(String(noteAddVault.data?.item?.auteur?.foto || '')) &&
        Number(noteAddVault.data?.item?.createdAt) > 0 &&
        noteAddVault.data?.item?.canEdit === true &&
        auditEvents.some((e) => e.action === 'owner.kluis.notitie.toegevoegd' && e.details?.notitieId === vaultNoteId)
    );

    // Non-owner admin.read krijgt 403 op 'vault' notities
    currentActor = adminReadUser;
    currentService = 'admin';
    currentAdminCap = 'admin.read';
    const adminReadVaultList = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/lijst', {
      recordScope: 'vault',
      recordKey: ghId1,
    });
    const adminReadVaultAdd = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'vault',
      recordKey: ghId1,
      tekst: 'Mag niet op vault',
    });
    check(
      'R4 ACL: niet-eigenaar met admin.read krijgt 403 op vault-notities (lijst en toevoegen)',
      adminReadVaultList.status === 403 && adminReadVaultAdd.status === 403
    );

    // Onbevoegd gewoon lid krijgt 403 op 'connection' en 'wizard' notities
    currentActor = memberUser;
    currentService = 'api';
    const memberConnList = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/lijst', {
      recordScope: 'connection',
      recordKey: 'telegram',
    });
    const memberWizAdd = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'wizard',
      recordKey: 'github-app',
      tekst: 'Mag niet op wizard',
    });
    check(
      'R4 ACL: gewoon lid zonder api-platform of beheerrecht krijgt 403 op connection- en wizard-notities',
      memberConnList.status === 403 && memberWizAdd.status === 403
    );

    // Regressie: api-platform lid zonder admin-bevoegdheid dat service='admin', recordScope='connection' stuurt
    // mag eigenaar-notities op 'connection' niet lezen/schrijven (altijd strikt beperkt tot eigen apiMemberUser.id)
    currentActor = ownerUser;
    currentService = 'api';
    const ownerConnAdd = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'connection',
      recordKey: 'telegram',
      tekst: 'Eigenaar-notitie voor telegram-verbinding',
    });
    const ownerConnNoteId = String(ownerConnAdd.data?.item?.id || '');
    currentActor = apiMemberUser;
    currentService = 'admin';
    const apiMemConnListViaAdmin = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/lijst', {
      recordScope: 'connection',
      recordKey: 'telegram',
    });
    const apiMemConnAddViaAdmin = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'connection',
      recordKey: 'telegram',
      tekst: 'Eigen notitie van apiMemberUser',
    });
    const apiMemConnEditOwner = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/bewerken', {
      id: ownerConnNoteId,
      tekst: 'Mag eigenaar-notitie niet wijzigen',
    });
    check(
      'R4 regressie ACL: api-platform lid met service=admin op scope=connection ziet/schrijft alleen onder eigen userId, nooit ownerId',
      ownerConnAdd.status === 200 &&
        apiMemConnListViaAdmin.status === 200 &&
        !(apiMemConnListViaAdmin.data?.items || []).some((n: any) => n.id === ownerConnNoteId || n.ownerUserId === ownerId) &&
        apiMemConnAddViaAdmin.status === 200 &&
        apiMemConnAddViaAdmin.data?.item?.ownerUserId === apiMemberUser.id &&
        apiMemConnEditOwner.status === 403,
      JSON.stringify({
        ownerConnAdd: ownerConnAdd.status,
        listItems: apiMemConnListViaAdmin.data?.items,
        addedOwner: apiMemConnAddViaAdmin.data?.item?.ownerUserId,
        editStatus: apiMemConnEditOwner.status,
      })
    );

    // Regressie Gate 2: api-platform lid zonder admin-bevoegdheid krijgt 403 op 'wizard' notities
    currentActor = apiMemberUser;
    currentService = 'api';
    const apiMemWizList = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/lijst', {
      recordScope: 'wizard',
      recordKey: 'github-app',
    });
    const apiMemWizAdd = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'wizard',
      recordKey: 'github-app',
      tekst: 'Mag niet zonder beheerrecht',
    });
    check(
      'R4 regressie ACL: niet-beheerder met alleen api-platform krijgt 403 op wizard-notities',
      apiMemWizList.status === 403 && apiMemWizAdd.status === 403
    );

    // admin.read gebruiker (User B) plaatst notitie op 'wizard' (toegestaan, foto 'javascript:...' opgeschoond)
    currentActor = adminReadUser;
    currentService = 'admin';
    const adminWizAdd = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/toevoegen', {
      recordScope: 'wizard',
      recordKey: 'github-app',
      tekst: 'Opmerking van admin-lezer over GitHub App',
    });
    const wizNoteId = String(adminWizAdd.data?.item?.id || '');
    check(
      'R4 wizard-notitie door admin.read: lukt (200) en ontsmet onveilige foto-URL',
      adminWizAdd.status === 200 && Boolean(wizNoteId) && adminWizAdd.data?.item?.auteur?.foto === ''
    );

    // Eigenaar (User A) mag notitie van User B niet bewerken/verwijderen -> 403 NOTITIE_ALLEEN_AUTEUR
    currentActor = ownerUser;
    currentService = 'admin';
    const otherEditDenied = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/bewerken', {
      id: wizNoteId,
      tekst: 'Overwritten by other user',
    });
    const otherDelDenied = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/verwijderen', {
      id: wizNoteId,
    });
    check(
      'R4 ACL: andere gebruiker krijgt 403 NOTITIE_ALLEEN_AUTEUR bij bewerken of verwijderen van andermans notitie',
      otherEditDenied.status === 403 &&
        otherEditDenied.data?.error === 'NOTITIE_ALLEEN_AUTEUR' &&
        otherDelDenied.status === 403 &&
        otherDelDenied.data?.error === 'NOTITIE_ALLEEN_AUTEUR'
    );

    // Auteur (User B) kan eigen notitie wel bewerken en verwijderen + audit
    currentActor = adminReadUser;
    currentService = 'admin';
    const ownEditOk = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/bewerken', {
      id: wizNoteId,
      tekst: 'Bijgewerkte opmerking door auteur',
    });
    const ownDelOk = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/verwijderen', {
      id: wizNoteId,
    });
    const listNaDel = await call(notitiesRoutes, 'POST /api/owner/kluis/notities/lijst', {
      recordScope: 'wizard',
      recordKey: 'github-app',
    });
    check(
      'R4 auteur: eigen notitie bewerken (editedAt gezet) en verwijderen lukt met auditregels',
      ownEditOk.status === 200 &&
        ownEditOk.data?.item?.tekst === 'Bijgewerkte opmerking door auteur' &&
        ownEditOk.data?.item?.editedAt !== null &&
        ownDelOk.status === 200 &&
        !(listNaDel.data?.items || []).some((n: any) => n.id === wizNoteId) &&
        auditEvents.some((e) => e.action === 'owner.kluis.notitie.bewerkt' && e.details?.notitieId === wizNoteId) &&
        auditEvents.some((e) => e.action === 'owner.kluis.notitie.verwijderd' && e.details?.notitieId === wizNoteId)
    );

    // Regressie :8091 tech-asset cookie: lokaal=true gebruikt tsv_tech_assets zonder __Secure-/Domain, lokaal=false weigert die
    const fakeTechTok = randomBytes(32).toString('base64url');
    const lokaalAccepted = sleutelUitCookie(`tsv_tech_assets=${fakeTechTok}`, true) === fakeTechTok;
    const prodRejected = sleutelUitCookie(`tsv_tech_assets=${fakeTechTok}`, false) === '';
    await techProfielVan(ownerUser as never);
    const techTabCtx = randomBytes(24).toString('hex');
    const techAct = await techActiveren(ownerUser as never, techTabCtx, 15, 'kluis-wizard regressie cookie', {
      id: randomUUID(),
      createdAt: Date.now() - 1000,
    });
    const cookieLokaal = await assetCookieVoor('', { id: techAct.id, eind: techAct.eind }, ownerId, Date.now(), true);
    const cookieProd = await assetCookieVoor('', { id: techAct.id, eind: techAct.eind }, ownerId, Date.now(), false);
    const wisLokaal = wisCookie(true);
    check(
      'R6 regressie tech-bundels cookie: lokaal=true zet/accepteert tsv_tech_assets (zonder __Secure-/Domain), lokaal=false weigert',
      lokaalAccepted &&
        prodRejected &&
        typeof cookieLokaal === 'string' &&
        cookieLokaal.startsWith('tsv_tech_assets=') &&
        !/__Secure-|Domain=|;\s*Secure\b/i.test(cookieLokaal) &&
        typeof cookieProd === 'string' &&
        cookieProd.startsWith('__Secure-tsv_tech_assets=') &&
        /;\s*Secure\b/i.test(cookieProd) &&
        wisLokaal.startsWith('tsv_tech_assets=;'),
      JSON.stringify({ lokaalAccepted, prodRejected, cookieLokaal: String(cookieLokaal).slice(0, 80), cookieProd: String(cookieProd).slice(0, 80) })
    );

    // Check dat .age prebackups zijn aangemaakt in tempRoot/prebackups (en niet op R:\)
    const prefiles = readdirSync(prebackupDir).filter((f) => f.endsWith('.json.age'));
    check('R2/R3 .age voorback-ups aangemaakt in KLUIS_PREBACKUP_DIR', prefiles.length >= 3, `aantal=${prefiles.length}`);

    await stapOpVerbruiken(makeAuth()).catch(() => undefined);
  } catch (err) {
    check('onverwachte fout', false, String((err as Error)?.stack || err).slice(0, 700));
  } finally {
    setKoppelingKluis(null);
    const vRows = await db.list<Record<string, unknown>>('owner_vault_v1', { filter: { ownerUserId: ownerId }, limit: 200 }).catch(() => ({ items: [] as Array<{ id: string }> }));
    if (vRows.items.length) await db.delete('owner_vault_v1', vRows.items.map((r: any) => r.id)).catch(() => undefined);
    const sRows = await db.list<Record<string, unknown>>('owner_step_up_v1', { filter: { userId: ownerId }, limit: 20 }).catch(() => ({ items: [] as Array<{ id: string }> }));
    if (sRows.items.length) await db.delete('owner_step_up_v1', sRows.items.map((r: any) => r.id)).catch(() => undefined);
    const tRows = await db.list<Record<string, unknown>>('identity_totp_v1', { filter: { userId: ownerId }, limit: 20 }).catch(() => ({ items: [] as Array<{ id: string }> }));
    if (tRows.items.length) await db.delete('identity_totp_v1', tRows.items.map((r: any) => r.id)).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.tech_asset_toegang WHERE user_id = $1`, [ownerId]).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.tech_activaties WHERE user_id = $1`, [ownerId]).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.tech_profielen WHERE user_id = $1`, [ownerId]).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.kluis_notities WHERE owner_user_id = ANY($1::text[]) OR author_user_id = ANY($1::text[])`, [userIdsToClean]).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.kluis_conflicten WHERE owner_user_id = $1`, [ownerId]).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.login_lockouts WHERE subject = $1`, [`stap-op:${ownerId}`]).catch(() => undefined);
    await sysPool.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])`, [userIdsToClean]).catch(() => undefined);
    rmSync(tempRoot, { recursive: true, force: true });
    for (const k of Object.keys(process.env)) {
      if (!(k in envOud)) delete process.env[k];
    }
    for (const [k, v] of Object.entries(envOud)) {
      if (v !== undefined) process.env[k] = v;
    }
    await closePool();
  }

  return einde();
}
