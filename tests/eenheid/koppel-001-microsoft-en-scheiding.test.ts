// KOPPEL-001: чорноскринькова перевірка Microsoft OAuth / Entra ID, валідації Application (client) ID,
// живої самоперевірки Entra (AADSTS), xms_edov, блокування вимкнених провайдерів, розділення адмінки та клієнта
// (id.tarasevych.com/aanmeldmethoden vs admin/sso) і хабу інтеграцій на 11 субдоменах (vlag koppel-scheiding-v1).
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign as cryptoSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getPool } from '../../server/platform/pg';
import { db } from '../../server/platform';
import { ownerVaultBewarenIntern } from '../../backend/api-platform-kluis';
import {
  aanmeldKoppelRoutes,
  aanbiedersVoorToegangsSnapshot,
  externIdentiteit,
  isAanbiederVoorGebruikers,
  zelftestUitvoeren,
} from '../../backend/aanmeld-koppel';
import {
  aanbiederSleutelMetaOphalen,
  aanbiederSleutelsBewaren,
  aanbiederSleutelsOphalen,
  wisAanmeldSleutelsCache,
  zetAanmeldSleutelsTestOverride,
} from '../../backend/aanmeld-sleutels';
import { aanmeldMethodenRoutes, extraWegenVoor } from '../../backend/aanmelden-methoden';
import { laatsteWegFout, registreerAanmeldVlag } from '../../backend/aanmeld-wegen';
import { accessSnapshot } from '../../backend/toegangslaag';
import { adminIntegratieRoutes } from '../../backend/beheer-integraties';
import { aanmeldAanbieder } from '../../shared/aanmeld-vnext-model';
import { cloudVnextAanbieder } from '../../shared/cloud-vnext-model';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen';
import { actieVoorPad } from '../../shared/stap-op-acties';
import { beschrijfStapOp } from '../../shared/stap-op-beschrijving';
import { MENU_PAGINAS } from '../../shared/menu-model';
import { WERKBLAD_REGISTER } from '../../shared/werkblad-register';
import { isTechModule, TECH_OPENBAAR } from '../../shared/tech-bundels';
import { checker } from './hulp/nep-google';

type RuwAntwoord = { statusCode: number; headers?: Record<string, string | string[]>; multiValueHeaders?: Record<string, string[]>; body: string };

const b64u = (v: Buffer | string) => (typeof v === 'string' ? Buffer.from(v) : v).toString('base64url');

const ENV_KEYS = [
  'OWNER_EMAIL',
  'OWNER_VAULT_ENCRYPTION_KEY_V1',
  'AANMELD_TERUG_BASIS',
  'AANMELD_MICROSOFT_BASIS',
  'AANMELD_MICROSOFT_CLIENT_ID',
  'AANMELD_MICROSOFT_CLIENT_SECRET',
  'AANMELD_MICROSOFT_TENANT',
  'AANMELD_GITHUB_CLIENT_ID',
  'AANMELD_GITHUB_CLIENT_SECRET',
];

async function nepMicrosoftOidcServer(opts: { clientId: string; clientSecret: string }) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'kid-koppel-ms-1';
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>), kid, alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { sub: string; email?: string; preferredUsername?: string; name?: string; tid?: string; xmsEdov?: unknown }>();
  let baseUrl = '';

  const srv: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      const pad = u.pathname;
      const send = (code: number, data: unknown) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (pad === '/common/discovery/v2.0/keys' || pad === '/consumers/discovery/v2.0/keys' || pad === '/organizations/discovery/v2.0/keys') {
        return send(200, { keys: [jwk] });
      }
      if ((pad === '/common/oauth2/v2.0/token' || pad === '/consumers/oauth2/v2.0/token' || pad === '/organizations/oauth2/v2.0/token') && req.method === 'POST') {
        const form = Object.fromEntries(new URLSearchParams(raw));
        if (form.client_id !== opts.clientId || form.client_secret !== opts.clientSecret) {
          return send(401, { error: 'invalid_client' });
        }
        const entry = codes.get(form.code || '');
        if (!entry) return send(400, { error: 'invalid_grant' });
        codes.delete(form.code || '');
        const nowS = Math.floor(Date.now() / 1000);
        const claims: Record<string, unknown> = {
          iss: `${baseUrl}/${entry.tid || '9188040d-6c67-4c5b-b112-36a304b66dad'}/v2.0`,
          aud: opts.clientId,
          sub: entry.sub,
          tid: entry.tid || '9188040d-6c67-4c5b-b112-36a304b66dad',
          iat: nowS,
          exp: nowS + 600,
          nonce: 'nonce-koppel-ms',
        };
        if (entry.email !== undefined) claims.email = entry.email;
        if (entry.preferredUsername !== undefined) claims.preferred_username = entry.preferredUsername;
        if (entry.name !== undefined) claims.name = entry.name;
        if (entry.xmsEdov !== undefined) claims.xms_edov = entry.xmsEdov;
        const h = b64u(JSON.stringify({ alg: 'RS256', kid }));
        const p = b64u(JSON.stringify(claims));
        const sig = b64u(cryptoSign('sha256', Buffer.from(`${h}.${p}`), privateKey));
        return send(200, { token_type: 'Bearer', id_token: `${h}.${p}.${sig}` });
      }
      return send(404, { error: 'not_found', pad });
    });
  });

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const port = (srv.address() as { port: number }).port;
  baseUrl = `http://127.0.0.1:${port}`;
  return {
    url: baseUrl,
    geefCode: (code: string, v: { sub: string; email?: string; preferredUsername?: string; name?: string; tid?: string; xmsEdov?: unknown }) => codes.set(code, v),
    sluit: () => new Promise<void>((resolve) => srv.close(() => resolve())),
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('koppel-001-microsoft-en-scheiding');
  const pool = getPool('systeem');
  const sfx = randomBytes(4).toString('hex');
  const oudEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  const origineleFetch = globalThis.fetch;

  for (const k of ENV_KEYS) delete process.env[k];
  process.env.AANMELD_TERUG_BASIS = 'https://id.eenheid.test';
  if (!oudEnv.OWNER_VAULT_ENCRYPTION_KEY_V1) {
    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = randomBytes(32).toString('hex');
  } else {
    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = oudEnv.OWNER_VAULT_ENCRYPTION_KEY_V1;
  }

  const aangemaakteUsers: string[] = [];
  const herstelVaultRijen: Array<{ id: string; record: Record<string, unknown> }> = [];
  let oudeBeleidRij: { id: string; record: Record<string, unknown> } | null = null;
  let hadBeleidRij = false;

  const maakUser = async (email: string, name: string, role: 'owner' | 'admin' | 'member', status = 'approved') => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb)`,
      [id, JSON.stringify({ email, name, role, status, createdAt: Date.now(), lastLoginAt: Date.now() })],
    );
    aangemaakteUsers.push(id);
    return id;
  };

  let oidcSrv: Awaited<ReturnType<typeof nepMicrosoftOidcServer>> | null = null;
  let realOwnerId = '';
  let realOwnerEmail = '';

  try {
    // Попередній стан політики Microsoft (для відновлення в finally)
    const oudeBeleidRes = await pool.query(`SELECT id, data FROM app.records WHERE tbl = 'aanmeld_aanbieder_beleid_v1' AND data->>'aanbieder' = 'microsoft' LIMIT 1`);
    if (oudeBeleidRes.rows[0]) {
      hadBeleidRij = true;
      oudeBeleidRij = { id: String(oudeBeleidRes.rows[0].id), record: oudeBeleidRes.rows[0].data as Record<string, unknown> };
    }
    await pool.query(`DELETE FROM app.records WHERE tbl = 'aanmeld_zelftest_v1' AND data->>'aanbieder' = 'microsoft'`);

    // Визначаємо або створюємо схваленого owner без OWNER_EMAIL для перевірки реальної БД та eigenaarId()
    const bestaandeOwner = await pool.query(
      `SELECT id, data->>'email' AS email FROM app.records
       WHERE tbl = 'users' AND COALESCE(data->>'status','') = 'approved' AND COALESCE(data->>'role','') = 'owner'
       ORDER BY created_at ASC LIMIT 1`,
    );
    if (bestaandeOwner.rows[0]?.id) {
      realOwnerId = String(bestaandeOwner.rows[0].id);
      realOwnerEmail = String(bestaandeOwner.rows[0].email || `owner-${sfx}@eenheid.test`);
    } else {
      realOwnerEmail = `koppel-owner-${sfx}@eenheid.test`;
      realOwnerId = await maakUser(realOwnerEmail, 'Koppel Власник', 'owner');
    }

    const adminUserId = await maakUser(`koppel-admin-${sfx}@eenheid.test`, 'Koppel Адмін', 'admin');
    const memberUserId = await maakUser(`koppel-member-${sfx}@eenheid.test`, 'Koppel Учасник', 'member');
    const pendingUserId = await maakUser(`koppel-pending-${sfx}@eenheid.test`, 'Koppel Очікує', 'member', 'pending');

    // Зберігаємо наявні записи owner_vault_v1 для aanmeld-microsoft-* і github-* щоб чисто відновити після тесту
    const testVaultKeys = [
      'aanmeld-microsoft-client-id',
      'aanmeld-microsoft-client-secret',
      'aanmeld-microsoft-tenant',
      'github-oauth',
      'aanmeld-github-client-id',
      'aanmeld-github-client-secret',
    ];
    const oudeVault = await pool.query(
      `SELECT id, data FROM app.records
       WHERE tbl = 'owner_vault_v1' AND data->>'ownerUserId' = $1
         AND data->>'keyName' = ANY($2)`,
      [realOwnerId, testVaultKeys],
    );
    for (const r of oudeVault.rows) {
      herstelVaultRijen.push({ id: String(r.id), record: r.data as Record<string, unknown> });
    }
    await pool.query(
      `DELETE FROM app.records
       WHERE tbl = 'owner_vault_v1' AND data->>'ownerUserId' = $1
         AND data->>'keyName' = ANY($2)`,
      [realOwnerId, testVaultKeys],
    );

    const msUuid1 = '11111111-2222-4333-8444-555555555555';
    const msUuid2 = '22222222-3333-4444-8555-666666666666';
    const msUuid3 = '33333333-4444-4555-8666-777777777777';
    const msSecret1 = `ms8Q~SecretValueOne_${sfx}_long`;
    const msSecret2 = `ms8Q~SecretValueTwo_${sfx}_long`;

    // ========================================================================
    // 1. Збереження, читання, валідація client_id, partial env/vault та eigenaarId()
    // ========================================================================
    const verwachtFout = async (fn: () => Promise<unknown>, code: string) => {
      try {
        await fn();
        return false;
      } catch (e) {
        return (e as Error)?.message === code;
      }
    };

    // 1a. clientId === clientSecret -> SLEUTEL_ONGELDIG
    check(
      '1a Microsoft: clientId === clientSecret відхиляється з SLEUTEL_ONGELDIG',
      await verwachtFout(
        () => aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: msUuid1, clientSecret: msUuid1, tenant: 'common' }),
        'SLEUTEL_ONGELDIG',
      ),
    );

    // 1b. clientId із символом '~' -> SLEUTEL_ONGELDIG
    check(
      '1b Microsoft: clientId зі знаком «~» (формат секрету) відхиляється з SLEUTEL_ONGELDIG',
      await verwachtFout(
        () => aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: `abc~${sfx}`, clientSecret: msSecret1, tenant: 'common' }),
        'SLEUTEL_ONGELDIG',
      ),
    );

    // 1c. Не-UUID clientId без AANMELD_MICROSOFT_BASIS -> SLEUTEL_ONGELDIG
    check(
      '1c Microsoft: не-UUID clientId без AANMELD_MICROSOFT_BASIS відхиляється з SLEUTEL_ONGELDIG',
      await verwachtFout(
        () => aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: 'not-a-uuid-id', clientSecret: msSecret1, tenant: 'common' }),
        'SLEUTEL_ONGELDIG',
      ),
    );

    // 1d. Із AANMELD_MICROSOFT_BASIS (режим моку) не-UUID mock clientId дозволено
    process.env.AANMELD_MICROSOFT_BASIS = 'http://127.0.0.1:19999';
    const mockSave = await aanbiederSleutelsBewaren(realOwnerId, {
      id: 'microsoft',
      clientId: 'ms-mock-client-01',
      clientSecret: msSecret1,
      tenant: 'common',
    });
    const mockLees = await aanbiederSleutelsOphalen('microsoft');
    check(
      '1d Microsoft mock-режим: при AANMELD_MICROSOFT_BASIS дозволено mock clientId',
      mockSave.ok === true && mockLees.clientId === 'ms-mock-client-01' && mockLees.bron === 'kluis',
    );
    delete process.env.AANMELD_MICROSOFT_BASIS;
    await aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', wis: true });

    // 1e. Повне збереження UUID у реальному сховищі БЕЗ OWNER_EMAIL + часткове оновлення зі збереженням секрету
    const saveReal1 = await aanbiederSleutelsBewaren(realOwnerId, {
      id: 'microsoft',
      clientId: msUuid1,
      clientSecret: msSecret1,
      tenant: 'organizations',
    });
    const readReal1 = await aanbiederSleutelsOphalen('microsoft');
    const savePartial = await aanbiederSleutelsBewaren(realOwnerId, {
      id: 'microsoft',
      clientId: msUuid2,
      tenant: 'consumers',
    });
    const readPartial = await aanbiederSleutelsOphalen('microsoft');
    const metaReal = await aanbiederSleutelMetaOphalen('microsoft');
    check(
      '1e Реальна БД без OWNER_EMAIL: eigenaarId() читає ключі; часткове оновлення clientId/tenant зберігає старий секрет',
      saveReal1.ok &&
        readReal1.clientId === msUuid1 &&
        savePartial.ok &&
        readPartial.clientId === msUuid2 &&
        readPartial.clientSecret === msSecret1 &&
        readPartial.tenant === 'consumers' &&
        metaReal.clientId === msUuid2 &&
        metaReal.tenant === 'consumers' &&
        metaReal.heeftSecret === true &&
        metaReal.bron === 'vault' &&
        !('clientSecret' in metaReal),
      `id=${readPartial.clientId} ten=${readPartial.tenant} bron=${metaReal.bron}`,
    );

    // 1f. Частковий env + vault merge у aanbiederSleutelsOphalen + wisAanmeldSleutelsCache
    process.env.AANMELD_MICROSOFT_CLIENT_ID = msUuid3;
    const mergedEnv = await aanbiederSleutelsOphalen('microsoft');
    delete process.env.AANMELD_MICROSOFT_CLIENT_ID;
    wisAanmeldSleutelsCache('microsoft');
    const backToVault = await aanbiederSleutelsOphalen('microsoft');
    check(
      '1f Частковий env (лише CLIENT_ID) доповнюється секретом зі сховища; wisAanmeldSleutelsCache повертає чисті значення сховища',
      mergedEnv.bron === 'omgeving' &&
        mergedEnv.clientId === msUuid3 &&
        mergedEnv.clientSecret === msSecret1 &&
        backToVault.bron === 'kluis' &&
        backToVault.clientId === msUuid2 &&
        backToVault.clientSecret === msSecret1,
    );

    // 1g. Валідація tenant Microsoft: невалідне одиночне слово -> TENANT_ONGELDIG (паритет із sleutelVormFouten),
    //     а 'common', UUID і домен 'contoso.onmicrosoft.com' успішно зберігаються.
    const tenantInvalidFout = await verwachtFout(
      () => aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: msUuid2, clientSecret: msSecret1, tenant: 'invalidword' }),
      'TENANT_ONGELDIG',
    );
    const { sleutelVormFouten } = await import('../../backend/aanmeld-koppel');
    process.env.AANMELD_MICROSOFT_TENANT = 'invalidword';
    const envTenantVormFouten = await sleutelVormFouten('microsoft');
    delete process.env.AANMELD_MICROSOFT_TENANT;
    const tenantUuid = '9188040d-6c67-4c5b-b112-36a304b66dad';
    await aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: msUuid2, tenant: 'common' });
    const tenCommon = (await aanbiederSleutelsOphalen('microsoft')).tenant;
    await aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: msUuid2, tenant: tenantUuid });
    const tenUuid = (await aanbiederSleutelsOphalen('microsoft')).tenant;
    await aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: msUuid2, tenant: 'contoso.onmicrosoft.com' });
    const tenDomein = (await aanbiederSleutelsOphalen('microsoft')).tenant;
    // Відновлюємо tenant='consumers' для подальших тестів (3b/3d)
    await aanbiederSleutelsBewaren(realOwnerId, { id: 'microsoft', clientId: msUuid2, tenant: 'consumers' });
    check(
      '1g Tenant Microsoft: "invalidword" -> TENANT_ONGELDIG (паритет із sleutelVormFouten), а common/UUID/домен дозволено',
      tenantInvalidFout &&
        envTenantVormFouten.some((f) => f.includes('AANMELD_MICROSOFT_TENANT')) &&
        tenCommon === 'common' &&
        tenUuid === tenantUuid &&
        tenDomein === 'contoso.onmicrosoft.com',
      `common=${tenCommon} uuid=${tenUuid} dom=${tenDomein}`,
    );

    // 1h. gedeeld-github: часткове оновлення clientId для github без clientSecret зберігає секрет із github-oauth
    const ghOldId = `Ov23liOld_${sfx}`;
    const ghNewId = `Ov23liNew_${sfx}`;
    const ghSecret = `gho_SharedSecret_${sfx}_1234567890`;
    await ownerVaultBewarenIntern(realOwnerId, 'github-oauth', 'github-oauth', 'github-oauth', JSON.stringify({ clientId: ghOldId, clientSecret: ghSecret }));
    wisAanmeldSleutelsCache('github');
    const ghVooraf = await aanbiederSleutelsOphalen('github');
    await aanbiederSleutelsBewaren(realOwnerId, { id: 'github', clientId: ghNewId, clientSecret: '' });
    const ghNa = await aanbiederSleutelsOphalen('github');
    const ghMeta = await aanbiederSleutelMetaOphalen('github');
    check(
      '1h gedeeld-github: оновлення лише clientId для GitHub зберігає clientSecret зі сховища',
      ghVooraf.bron === 'gedeeld-github' &&
        ghVooraf.uitGedeeldGithub === true &&
        ghVooraf.clientId === ghOldId &&
        ghNa.bron === 'kluis' &&
        ghNa.clientId === ghNewId &&
        ghNa.clientSecret === ghSecret &&
        !ghNa.uitGedeeldGithub &&
        ghMeta.clientId === ghNewId &&
        ghMeta.heeftSecret === true &&
        ghMeta.bron === 'vault',
      `voor=${ghVooraf.bron} na=${ghNa.bron}:${ghNa.clientId} secretLen=${ghNa.clientSecret.length}`,
    );

    // ========================================================================
    // 2. Жива Entra-перевірка (zelftestUitvoeren('microsoft')) + xms_edov
    // ========================================================================
    const { publicKey: msPub } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const msJwk = { ...(msPub.export({ format: 'jwk' }) as Record<string, unknown>), kid: 'ms-live-1', alg: 'RS256', use: 'sig' };

    const mockEntraTokenProbe = (probeStatus: number, probeBody: Record<string, unknown>) => {
      globalThis.fetch = (async (input: unknown) => {
        const u = String(input);
        if (u.includes('/discovery/v2.0/keys')) {
          return new Response(JSON.stringify({ keys: [msJwk] }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (u.includes('/oauth2/v2.0/token')) {
          return new Response(JSON.stringify(probeBody), { status: probeStatus, headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;
    };

    const msAanbieder = aanmeldAanbieder('microsoft')!;

    mockEntraTokenProbe(400, {
      error: 'unauthorized_client',
      error_description: 'AADSTS700016: Application with identifier was not found in the directory.',
    });
    const zClientFout = await zelftestUitvoeren(msAanbieder);
    check(
      '2a Entra probe: AADSTS700016 / unauthorized_client -> zelftest=fout, code=MS_CLIENT_ONGELDIG',
      zClientFout.zelftest === 'fout' && zClientFout.code === 'MS_CLIENT_ONGELDIG',
      JSON.stringify(zClientFout),
    );

    mockEntraTokenProbe(401, {
      error: 'invalid_client',
      error_description: 'AADSTS7000215: Invalid client secret provided.',
    });
    const zSecretFout = await zelftestUitvoeren(msAanbieder);
    check(
      '2b Entra probe: AADSTS7000215 -> zelftest=fout, code=MS_SECRET_ONGELDIG',
      zSecretFout.zelftest === 'fout' && zSecretFout.code === 'MS_SECRET_ONGELDIG',
      JSON.stringify(zSecretFout),
    );

    mockEntraTokenProbe(400, {
      error: 'invalid_grant',
      error_description: 'AADSTS70000: The provided value for the input parameter code is not valid.',
    });
    const zOk = await zelftestUitvoeren(msAanbieder);
    check(
      '2c Entra probe: invalid_grant -> zelftest=ok, code=VERBINDING_OK',
      zOk.zelftest === 'ok' && zOk.code === 'VERBINDING_OK',
      JSON.stringify(zOk),
    );

    globalThis.fetch = origineleFetch;

    // 2d. xms_edov у oauthTerug('microsoft') (через externIdentiteit)
    oidcSrv = await nepMicrosoftOidcServer({ clientId: msUuid2, clientSecret: msSecret1 });
    process.env.AANMELD_MICROSOFT_BASIS = oidcSrv.url;
    const edovCases: Array<{ naam: string; xmsEdov: unknown; verwacht: boolean }> = [
      { naam: 'false', xmsEdov: false, verwacht: false },
      { naam: '0', xmsEdov: 0, verwacht: false },
      { naam: "'false'", xmsEdov: 'false', verwacht: false },
      { naam: 'true', xmsEdov: true, verwacht: true },
      { naam: '1', xmsEdov: 1, verwacht: true },
      { naam: "'true'", xmsEdov: 'true', verwacht: true },
      { naam: 'undefined (fallback за @)', xmsEdov: undefined, verwacht: true },
    ];
    for (const c of edovCases) {
      const code = `edov-${randomBytes(4).toString('hex')}`;
      oidcSrv.geefCode(code, {
        sub: `sub-${c.naam}`,
        email: `gebruiker-${sfx}@voorbeeld.nl`,
        name: 'MS Gebruiker',
        xmsEdov: c.xmsEdov,
      });
      const uit = await externIdentiteit('microsoft', { code }, { verifier: 'verifier-edov', nonce: 'nonce-koppel-ms' });
      check(
        `2d xms_edov=${c.naam} -> emailVerified=${c.verwacht}`,
        uit.emailVerified === c.verwacht && uit.email === `gebruiker-${sfx}@voorbeeld.nl`,
        `kreeg ${String(uit.emailVerified)}`,
      );
    }
    delete process.env.AANMELD_MICROSOFT_BASIS;

    // ========================================================================
    // 3. DIENSTEN, admin vs klant payload, authorize URL client_id, voorGebruikers & lockout
    // ========================================================================
    const vlagMap = new Map<string, boolean>([
      ['aanmelden-extern', true],
      ['aanmelden-github-en-kluis-v1', true],
      ['aanmelden-passkey', false],
      ['aanmelden-wachtwoord', false],
    ]);
    registreerAanmeldVlag(async (_uid, sleutel) => vlagMap.get(sleutel) === true);

    const txStore = new Map<string, { methode: string }>();
    const methDeps = {
      vlagAan: async (_uid: string, s: string) => vlagMap.get(s) === true,
      vlagPubliek: async (s: string) => vlagMap.get(s) === true,
      start: async (_rc: unknown, _o: unknown, methode: string) => {
        const tid = `tx-${randomBytes(6).toString('hex')}`;
        txStore.set(tid, { methode });
        return { transactieId: tid, setCookie: `mr_bind_${methode}=1; HttpOnly` };
      },
      bindingKlopt: async (_rc: unknown, tid: string, methode: string) => txStore.get(tid)?.methode === methode,
      voltooien: async (_rc: unknown, o: { userId: string }) => ({
        antwoord: { statusCode: 200, headers: {}, body: JSON.stringify({ ok: true }) },
        sessieId: `s-${o.userId}`,
      }),
    };
    const methRoutes = aanmeldMethodenRoutes(methDeps);

    const maakKoppelRoutes = (user: { id: string; email?: string; role: string; status?: string }, service = 'identity', allowStepUp = true) =>
      aanmeldKoppelRoutes(
        async () => ({ user: { id: user.id, email: user.email, role: user.role, status: user.status || 'approved' }, service }),
        { stepUp: allowStepUp ? async () => null : undefined },
      );

    const roepKoppel = async (
      routes: ReturnType<typeof maakKoppelRoutes>,
      key: string,
      opts: { body?: Record<string, unknown>; params?: Record<string, string> } = {},
    ) => {
      const h = routes[key][0] as unknown as (rc: unknown) => Promise<RuwAntwoord>;
      return h({
        event: { headers: {}, requestContext: { http: { sourceIp: '127.0.0.1' } } },
        headers: {},
        params: opts.params || {},
        query: {},
        body: opts.body || {},
      });
    };

    const roepExternStart = async (id: string) => {
      const h = methRoutes['POST /api/aanmelden/extern/start'][0] as unknown as (rc: unknown) => Promise<RuwAntwoord>;
      return h({
        event: { headers: {}, requestContext: { http: { sourceIp: '127.0.0.1' } } },
        headers: {},
        query: {},
        body: { id },
        rawBody: JSON.stringify({ id }),
      });
    };

    // 3a. DIENSTEN: admin, identity, hub, id дозволені; cloud відхилено (403 OWNER_CLOUD_SESSION_REQUIRED)
    const allowedServices = ['admin', 'identity', 'hub', 'id'];
    const serviceResults = await Promise.all(
      allowedServices.map(async (svc) => (await roepKoppel(maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, svc), 'POST /api/owner/aanmeld/vnext/aanbieders')).statusCode),
    );
    const cloudDenied = await roepKoppel(maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'cloud'), 'POST /api/owner/aanmeld/vnext/aanbieders');
    check(
      '3a DIENSTEN дозволяє admin/identity/hub/id і відхиляє cloud (403 OWNER_CLOUD_SESSION_REQUIRED)',
      serviceResults.every((s) => s === 200) &&
        cloudDenied.statusCode === 403 &&
        JSON.parse(cloudDenied.body).error === 'OWNER_CLOUD_SESSION_REQUIRED',
      `statuses=${serviceResults.join(',')} cloud=${cloudDenied.statusCode}:${cloudDenied.body}`,
    );

    // 3b. Admin view повертає clientId & tenant (без clientSecret) та zelftestCode, а weergave:'klant' зрізає їх (і zelftestCode)
    mockEntraTokenProbe(400, { error: 'unauthorized_client', error_description: 'AADSTS700016: missing' });
    await roepKoppel(maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'admin'), 'POST /api/owner/aanmeld/vnext/zelftest', {
      body: { id: 'microsoft' },
    });
    globalThis.fetch = origineleFetch;

    const adminViewRes = await roepKoppel(maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'admin'), 'POST /api/owner/aanmeld/vnext/aanbieders');
    const adminViewJson = JSON.parse(adminViewRes.body) as {
      aanbieders: Array<Record<string, unknown>>;
      admin: boolean;
      kanBeheer: boolean;
    };
    const msAdmin = adminViewJson.aanbieders.find((x) => x.id === 'microsoft')!;
    const ghAdmin = adminViewJson.aanbieders.find((x) => x.id === 'github')!;

    const klantViewRes = await roepKoppel(maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'identity'), 'POST /api/owner/aanmeld/vnext/aanbieders', {
      body: { weergave: 'klant' },
    });
    const klantViewJson = JSON.parse(klantViewRes.body) as {
      aanbieders: Array<Record<string, unknown>>;
      admin: boolean;
      kanBeheer: boolean;
    };
    const msKlant = klantViewJson.aanbieders.find((x) => x.id === 'microsoft')!;
    const aanmeldModelBron = readFileSync('shared/aanmeld-vnext-model.ts', 'utf8');
    check(
      '3b aanbieders: адмін показує clientId/tenant/heeftSecret/zelftestCode (без секретів); weergave=klant прибирає ключі й zelftestCode',
      adminViewJson.admin === true &&
        msAdmin.clientId === msUuid2 &&
        msAdmin.tenant === 'consumers' &&
        msAdmin.heeftSecret === true &&
        msAdmin.zelftest === 'fout' &&
        msAdmin.zelftestCode === 'MS_CLIENT_ONGELDIG' &&
        ghAdmin.bron === 'kluis' &&
        ghAdmin.clientId === ghNewId &&
        ghAdmin.heeftSecret === true &&
        !adminViewRes.body.includes(msSecret1) &&
        !adminViewRes.body.includes(ghSecret) &&
        klantViewJson.admin === false &&
        klantViewJson.kanBeheer === true &&
        msKlant.clientId === undefined &&
        msKlant.tenant === undefined &&
        msKlant.heeftSecret === undefined &&
        msKlant.zelftestCode === undefined &&
        !klantViewRes.body.includes('zelftestCode') &&
        !klantViewRes.body.includes('MS_CLIENT_ONGELDIG') &&
        aanmeldModelBron.includes('zelftestCode?: string') &&
        Array.isArray(msKlant.sleutels) &&
        (msKlant.sleutels as unknown[]).length === 0,
    );

    // 3c. Запис живої OK-самоперевірки в БД, потім POST /api/aanmelden/extern/start і POST /api/owner/aanmeld/vnext/start
    //     мають віддавати налаштований Application (client) ID у URL авторизації Entra
    mockEntraTokenProbe(400, { error: 'invalid_grant', error_description: 'AADSTS70000: ok' });
    const ownerZelftestRes = await roepKoppel(maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'admin'), 'POST /api/owner/aanmeld/vnext/zelftest', {
      body: { id: 'microsoft' },
    });
    globalThis.fetch = origineleFetch;
    check('3c адмін-самоперевірка Microsoft зберігає zelftest=ok', ownerZelftestRes.statusCode === 200 && JSON.parse(ownerZelftestRes.body).zelftest === 'ok');

    // Регулярний користувач стартує extern/start та vnext/start без OWNER_EMAIL — отримує client_id=msUuid2
    const extStartOk = await roepExternStart('microsoft');
    const extStartUrl = new URL(JSON.parse(extStartOk.body).url as string);
    const vnextStartMember = await roepKoppel(maakKoppelRoutes({ id: memberUserId, role: 'member' }, 'identity'), 'POST /api/owner/aanmeld/vnext/start', {
      body: { id: 'microsoft' },
    });
    const vnextStartUrl = new URL(JSON.parse(vnextStartMember.body).url as string);
    check(
      '3d extern/start та vnext/start підставляють налаштований Application (client) ID (UUID) у URL Microsoft Entra',
      extStartOk.statusCode === 200 &&
        extStartUrl.origin === 'https://login.microsoftonline.com' &&
        extStartUrl.pathname === '/consumers/oauth2/v2.0/authorize' &&
        extStartUrl.searchParams.get('client_id') === msUuid2 &&
        vnextStartMember.statusCode === 200 &&
        vnextStartUrl.searchParams.get('client_id') === msUuid2 &&
        !extStartOk.body.includes(msSecret1),
      `ext=${extStartUrl.toString()}`,
    );

    // Невалідний override через env -> extern/start відхиляє чисто (SLEUTEL_ONGELDIG / METHODE_UIT)
    process.env.AANMELD_MICROSOFT_CLIENT_ID = msSecret1;
    process.env.AANMELD_MICROSOFT_CLIENT_SECRET = msSecret1;
    const extInvalid = await roepExternStart('microsoft');
    delete process.env.AANMELD_MICROSOFT_CLIENT_ID;
    delete process.env.AANMELD_MICROSOFT_CLIENT_SECRET;
    wisAanmeldSleutelsCache('microsoft');
    check(
      '3e Невалідна конфігурація (clientId === clientSecret) відхиляється на extern/start без витоку URL',
      extInvalid.statusCode >= 400 && !JSON.parse(extInvalid.body).url,
      `${extInvalid.statusCode}:${extInvalid.body}`,
    );

    // 3f. Політика aanbieders/:id/beleid: owner-only, step-up protected, hub заборонено
    const beleidZonderStepUp = await roepKoppel(
      maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'admin', false),
      'POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid',
      { params: { id: 'microsoft' }, body: { voorGebruikers: false } },
    );
    const beleidDoorAdmin = await roepKoppel(
      maakKoppelRoutes({ id: adminUserId, role: 'admin' }, 'admin', true),
      'POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid',
      { params: { id: 'microsoft' }, body: { voorGebruikers: false } },
    );
    const beleidOpHub = await roepKoppel(
      maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'hub', true),
      'POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid',
      { params: { id: 'microsoft' }, body: { voorGebruikers: false } },
    );
    const beleidUit = await roepKoppel(
      maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'admin', true),
      'POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid',
      { params: { id: 'microsoft' }, body: { voorGebruikers: false } },
    );
    check(
      '3f beleid: вимагає step-up і ролі owner на admin/identity, забороняє non-owner admin та hub',
      beleidZonderStepUp.statusCode === 403 &&
        JSON.parse(beleidZonderStepUp.body).error === 'STEP_UP_REQUIRED' &&
        beleidDoorAdmin.statusCode === 403 &&
        JSON.parse(beleidDoorAdmin.body).error === 'ALLEEN_EIGENAAR' &&
        beleidOpHub.statusCode === 403 &&
        JSON.parse(beleidOpHub.body).error === 'OWNER_ADMIN_SESSION_REQUIRED' &&
        beleidUit.statusCode === 200 &&
        JSON.parse(beleidUit.body).voorGebruikers === false,
    );

    // 3g. Коли voorGebruikers=false: клієнтський extern/start та vnext/start -> 403 AANBIEDER_UITGESCHAKELD, але owner може тестувати!
    const extDisabled = await roepExternStart('microsoft');
    const vnextMemberDisabled = await roepKoppel(
      maakKoppelRoutes({ id: memberUserId, role: 'member' }, 'identity'),
      'POST /api/owner/aanmeld/vnext/start',
      { body: { id: 'microsoft' } },
    );
    const vnextOwnerTest = await roepKoppel(
      maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'identity'),
      'POST /api/owner/aanmeld/vnext/start',
      { body: { id: 'microsoft' } },
    );
    const snapMember = await aanbiedersVoorToegangsSnapshot({ id: memberUserId, role: 'member' }, false);
    const msSnapMember = snapMember.find((x) => x.id === 'microsoft')!;
    check(
      '3g voorGebruikers=false: блокує extern/start і звичайного користувача (403 AANBIEDER_UITGESCHAKELD), але дозволяє owner тестувати vnext/start',
      extDisabled.statusCode === 403 &&
        JSON.parse(extDisabled.body).error === 'AANBIEDER_UITGESCHAKELD' &&
        vnextMemberDisabled.statusCode === 403 &&
        JSON.parse(vnextMemberDisabled.body).error === 'AANBIEDER_UITGESCHAKELD' &&
        vnextOwnerTest.statusCode === 200 &&
        Boolean(JSON.parse(vnextOwnerTest.body).url) &&
        msSnapMember.status === 'uitgeschakeld' &&
        msSnapMember.uitgeschakeldDoorBeheer === true &&
        !msSnapMember.actieKoppelUrl,
    );

    // 3h. Захист від блокування (lockout protection): вимкнений адміністратором Microsoft НЕ рятує від LAST_LOGIN_METHOD_PROTECTED
    await db.add('aanmeld_koppelingen_v1', [
      {
        ownerUserId: memberUserId,
        aanbieder: 'microsoft',
        subject: `9188040d-6c67-4c5b-b112-36a304b66dad:lock-${sfx}`,
        label: 'lo…@voorbeeld.nl',
        op: new Date().toISOString(),
      },
    ]);
    const extraUit = await extraWegenVoor(methDeps, memberUserId);
    const laatstFoutUit = await laatsteWegFout({ id: memberUserId, email: `koppel-member-${sfx}@eenheid.test`, role: 'member' }, 'google');
    const accSnapUit = await accessSnapshot({ id: memberUserId, email: `koppel-member-${sfx}@eenheid.test`, role: 'member' }, false);

    // Вмикаємо назад voorGebruikers=true -> тепер Microsoft знову рахується як запасний робочий спосіб
    await roepKoppel(
      maakKoppelRoutes({ id: realOwnerId, role: 'owner' }, 'admin', true),
      'POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid',
      { params: { id: 'microsoft' }, body: { voorGebruikers: true } },
    );
    const extraAan = await extraWegenVoor(methDeps, memberUserId);
    const laatstFoutAan = await laatsteWegFout({ id: memberUserId, email: `koppel-member-${sfx}@eenheid.test`, role: 'member' }, 'google');
    const accSnapAan = await accessSnapshot({ id: memberUserId, email: `koppel-member-${sfx}@eenheid.test`, role: 'member' }, false);

    check(
      '3h Lockout protection: вимкнений провайдер виключений з extraWegenVoor / laatsteWegFout / usableCount',
      !extraUit.includes('microsoft') &&
        laatstFoutUit === 'LAST_LOGIN_METHOD_PROTECTED' &&
        accSnapUit.usableCount === 0 &&
        (await isAanbiederVoorGebruikers('microsoft')) === true &&
        extraAan.includes('microsoft') &&
        laatstFoutAan === '' &&
        accSnapAan.usableCount >= 1,
      `uit=${extraUit.join(',')}:${laatstFoutUit}:${accSnapUit.usableCount} aan=${extraAan.join(',')}:${laatstFoutAan}:${accSnapAan.usableCount}`,
    );

    // 3i. Step-up draft continuity (including beheer false->true flip) & non-rememberable policy rule
    const formulierBron = readFileSync('src/aanmeld-vnext/onderdelen/AanbiederSleutelFormulier.tsx', 'utf8');
    const schrijfBlok = formulierBron.slice(
      formulierBron.indexOf('const schrijfOntwerp ='),
      formulierBron.indexOf('const zelftestHintTekst ='),
    );
    const beheerEffectBlok = formulierBron.slice(
      formulierBron.indexOf('if (!beheer) {'),
      formulierBron.indexOf('if (!beheer || !isOAuth) return;'),
    );
    const nietBeheerTak = beheerEffectBlok.slice(0, beheerEffectBlok.indexOf('if (hersteldSleutelRef.current !== sleutelNaam)'));
    const stapOpBeschr = beschrijfStapOp('onbekend', '/api/owner/aanmeld/vnext/aanbieders/microsoft/beleid');

    const gDraft = globalThis as Record<string, unknown>;
    const origWinDraft = Object.getOwnPropertyDescriptor(gDraft, 'window');
    const origLocDraft = Object.getOwnPropertyDescriptor(gDraft, 'location');
    const origDocDraft = Object.getOwnPropertyDescriptor(gDraft, 'document');
    const origSessDraft = Object.getOwnPropertyDescriptor(gDraft, 'sessionStorage');
    const origLocalDraft = Object.getOwnPropertyDescriptor(gDraft, 'localStorage');
    let formulierHtml = '';
    let catalogusKlantHtml = '';
    try {
      const store = new Map<string, string>([
        ['amv-sleutel-ontwerp:microsoft:anon|gebruiker', JSON.stringify({ open: true, clientId: 'draft-ms-client-uuid', tenant: 'contoso.onmicrosoft.com' })],
      ]);
      const fakeSess = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      };
      const fakeLocal = {
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
      };
      const fakeLoc = new URL('https://admin.tarasevych.com/sso');
      const slugMap: Record<string, string> = { agents: 'agenten', integrations: 'integraties', verbindingen: 'verbindingen', overview: 'overzicht', sso: 'sso' };
      const domainMap: Record<string, string> = {
        hub: 'hub.tarasevych.com', ai: 'ai.tarasevych.com', mail: 'mail.tarasevych.com', cloud: 'cloud.tarasevych.com',
        github: 'github.tarasevych.com', crm: 'crm.tarasevych.com', huis: 'huis.tarasevych.com', identity: 'id.tarasevych.com',
        api: 'api.tarasevych.com', admin: 'admin.tarasevych.com', mcp: 'mcp.tarasevych.com',
      };
      const tabsMap = Object.fromEntries(Object.keys(domainMap).map((k) => [k, ['overview']]));
      tabsMap.hub = ['overview', 'integrations'];
      tabsMap.mcp = ['overview', 'agents'];
      tabsMap.ai = ['workspace', 'verbindingen'];
      const runtimeMock = {
        serviceIds: Object.keys(domainMap),
        publicServiceIds: ['hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'mcp'],
        domains: domainMap,
        defaults: Object.fromEntries(Object.keys(domainMap).map((k) => [k, 'overview'])),
        tabs: tabsMap,
        isService: (v: unknown) => String(v || '') in domainMap,
        serviceForHostname: () => 'admin',
        safeTab: (_s: string, v: unknown) => String(v || 'overview'),
        resolve: () => ({ service: 'admin', tab: 'sso', host: 'admin.tarasevych.com', path: '/sso', production: true }),
        canonicalUrl: (target: string, tab = '') => `https://${domainMap[target] || 'hub.tarasevych.com'}/${slugMap[tab] || tab}`,
        replaceLegacy: () => false,
        idForTab: (v: unknown) => String(v || ''),
        tabSlug: (id: unknown) => slugMap[String(id || '')] || String(id || ''),
      };
      Object.defineProperty(gDraft, 'location', { value: fakeLoc, configurable: true, writable: true });
      Object.defineProperty(gDraft, 'document', { value: { documentElement: { lang: 'nl' }, querySelectorAll: () => [], addEventListener: () => undefined, removeEventListener: () => undefined }, configurable: true, writable: true });
      Object.defineProperty(gDraft, 'sessionStorage', { value: fakeSess, configurable: true, writable: true });
      Object.defineProperty(gDraft, 'localStorage', { value: fakeLocal, configurable: true, writable: true });
      Object.defineProperty(gDraft, 'window', {
        value: {
          __TSV_CANONICAL_SERVICE__: runtimeMock,
          location: fakeLoc,
          sessionStorage: fakeSess,
          localStorage: fakeLocal,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          setTimeout: () => 0,
          clearTimeout: () => undefined,
          setInterval: () => 0,
          clearInterval: () => undefined,
        },
        configurable: true,
        writable: true,
      });

      const { default: AanbiederSleutelFormulier } = await import('../../src/aanmeld-vnext/onderdelen/AanbiederSleutelFormulier');
      const { default: AanbiederCatalogus } = await import('../../src/aanmeld-vnext/onderdelen/AanbiederCatalogus');
      formulierHtml = renderToStaticMarkup(
        createElement(AanbiederSleutelFormulier, {
          id: 'microsoft',
          lang: 'nl',
          context: {},
          beheer: true,
          klaar: false,
          clientId: 'server-ms-client-uuid',
          tenant: 'common',
          heeftSecret: true,
          onHerladen: async () => undefined,
          onStartUrl: () => undefined,
        }),
      );
      catalogusKlantHtml = renderToStaticMarkup(
        createElement(AanbiederCatalogus, {
          lang: 'nl',
          context: {},
          zonder: ['telegram'],
          beheer: true,
          adminWeergave: false,
        }),
      );
    } finally {
      if (origWinDraft) Object.defineProperty(gDraft, 'window', origWinDraft); else delete gDraft.window;
      if (origLocDraft) Object.defineProperty(gDraft, 'location', origLocDraft); else delete gDraft.location;
      if (origDocDraft) Object.defineProperty(gDraft, 'document', origDocDraft); else delete gDraft.document;
      if (origSessDraft) Object.defineProperty(gDraft, 'sessionStorage', origSessDraft); else delete gDraft.sessionStorage;
      if (origLocalDraft) Object.defineProperty(gDraft, 'localStorage', origLocalDraft); else delete gDraft.localStorage;
    }

    check(
      '3i AanbiederSleutelFormulier: чернетка у sessionStorage без секретів переживає beheer false->true і перекриває серверні пропи',
      formulierBron.includes('amv-sleutel-ontwerp:') &&
        formulierBron.includes('required={!heeftSecret}') &&
        schrijfBlok.includes('open: true') &&
        schrijfBlok.includes('clientId: ontwerp.clientId') &&
        schrijfBlok.includes('tenant: ontwerp.tenant') &&
        !/sessionStorage\.setItem[\s\S]*(?:clientSecret|privateKey)/.test(schrijfBlok) &&
        nietBeheerTak.includes("hersteldSleutelRef.current = ''") &&
        !nietBeheerTak.includes('schrijfOntwerp') &&
        beheerEffectBlok.includes('leesOntwerp(sleutelNaam)') &&
        beheerEffectBlok.includes('if (leesOntwerp(sleutelNaam)) return;') &&
        formulierHtml.includes('value="draft-ms-client-uuid"') &&
        formulierHtml.includes('value="contoso.onmicrosoft.com"') &&
        !formulierHtml.includes('value="server-ms-client-uuid"') &&
        actieVoorPad('/api/owner/aanmeld/vnext/aanbieders/microsoft/beleid') === 'onbekend' &&
        stapOpBeschr.bekend === true &&
        Boolean(stapOpBeschr.uk) &&
        Boolean(stapOpBeschr.nl),
    );

    // ========================================================================
    // 4. Розділення адмінки та клієнта + консолідація 11 субдоменів
    // ========================================================================
    // 4a. ToegangslaagWeergave (id.*) vs BeheerConsoleWeergave (admin/sso), включно з режимом vlag=OFF
    const toegangsBron = readFileSync('src/ToegangslaagWeergave.tsx', 'utf8');
    const toegangsPanelenBron = readFileSync('src/toegangslaag-panelen.tsx', 'utf8');
    const panelenBron = readFileSync('src/aanmeld-vnext/AanmeldVnextPanelen.tsx', 'utf8');
    const beheerBron = readFileSync('src/BeheerConsoleWeergave.tsx', 'utf8');
    check(
      '4a id.tarasevych.com передає adminWeergave={false} (і mode!=="identity" при vlag=OFF), а admin/sso монтує adminWeergave={true}',
      toegangsBron.includes('adminWeergave={false}') &&
        toegangsBron.includes("adminWeergave={mode!=='identity'}") &&
        toegangsPanelenBron.includes('adminWeergave={p.adminWeergave}') &&
        panelenBron.includes("weergave: 'klant'") &&
        panelenBron.includes('beheer={adminWeergave && Boolean') &&
        beheerBron.includes('<AanbiederCatalogus') &&
        beheerBron.includes('adminWeergave={true}') &&
        !catalogusKlantHtml.includes('data-amv-sleutel=') &&
        !catalogusKlantHtml.includes('data-amv-zelftestknop='),
    );

    // 4b. POST /api/owner/integraties/klant-overzicht
    const mkIntegratieRoutes = (authUit: { errorCode: string } | { user: { id: string; email?: string; role?: string; status?: string }; service: string }) =>
      adminIntegratieRoutes(
        async () => ({ errorCode: 'FORBIDDEN' }),
        async () => authUit as never,
      );
    const roepKlantOverzicht = async (routes: ReturnType<typeof mkIntegratieRoutes>) => {
      const h = routes['POST /api/owner/integraties/klant-overzicht'][0] as unknown as (rc: unknown) => Promise<RuwAntwoord>;
      return h({ event: { headers: {} }, body: {} });
    };

    const koUnauth = await roepKlantOverzicht(mkIntegratieRoutes({ errorCode: 'UNAUTHORIZED' }));
    const koPending = await roepKlantOverzicht(mkIntegratieRoutes({ user: { id: pendingUserId, email: `koppel-pending-${sfx}@eenheid.test`, role: 'member', status: 'pending' }, service: 'hub' }));
    const koMember = await roepKlantOverzicht(mkIntegratieRoutes({ user: { id: memberUserId, email: `koppel-member-${sfx}@eenheid.test`, role: 'member', status: 'approved' }, service: 'hub' }));
    process.env.OWNER_EMAIL = realOwnerEmail;
    const koOwner = await roepKlantOverzicht(mkIntegratieRoutes({ user: { id: realOwnerId, email: realOwnerEmail, role: 'owner', status: 'approved' }, service: 'hub' }));
    delete process.env.OWNER_EMAIL;

    const koMemberJson = JSON.parse(koMember.body) as {
      ok: boolean;
      heeftApiRecht: boolean;
      kanBeheer: boolean;
      categorieen: Array<{ id: string; items: Array<{ id: string; merk: string; status: string }> }>;
    };
    const koOwnerJson = JSON.parse(koOwner.body) as typeof koMemberJson;
    const catIds = koMemberJson.categorieen.map((c) => c.id).join(',');
    const gevoeligeEnvTokens = ['AANMELD_MICROSOFT_CLIENT_SECRET', 'GOOGLE_OAUTH_CLIENT_SECRET', 'MICROSOFT_GRAPH_CLIENT_SECRET', 'CLOUD_ONEDRIVE_', msSecret1, msSecret2];
    check(
      '4b POST /api/owner/integraties/klant-overzicht повертає 4 категорії для hub без секретів та назв env-змінних',
      koUnauth.statusCode === 403 &&
        koPending.statusCode === 403 &&
        JSON.parse(koPending.body).error === 'ACCOUNT_NOT_APPROVED' &&
        koMember.statusCode === 200 &&
        koMemberJson.ok === true &&
        catIds === 'identiteit,ai,diensten,api-kluis' &&
        koMemberJson.kanBeheer === false &&
        koMemberJson.heeftApiRecht === false &&
        (koMemberJson.categorieen.find((c) => c.id === 'api-kluis')?.items.length ?? -1) === 0 &&
        koOwner.statusCode === 200 &&
        koOwnerJson.kanBeheer === true &&
        koOwnerJson.heeftApiRecht === true &&
        (koOwnerJson.categorieen.find((c) => c.id === 'api-kluis')?.items.length ?? 0) >= 2 &&
        gevoeligeEnvTokens.every((t) => !koMember.body.includes(t) && !koOwner.body.includes(t)),
      `cats=${catIds}`,
    );

    // 4c. KlantIntegratieOverzicht, TECH_OPENBAAR, canonical-service.js, menu-model, werkblad-register, App.tsx, migratie 0369
    const klantUiBron = readFileSync('src/integraties/KlantIntegratieOverzicht.tsx', 'utf8');
    const canonicalJs = readFileSync('public/canonical-service.js', 'utf8');
    const appBron = readFileSync('src/App.tsx', 'utf8');
    const omlijstingBron = readFileSync('src/CanoniekOmlijsting.tsx', 'utf8');
    const mig0369 = readFileSync('migrations/0369_koppel_beheer_klant_scheiding_v1.sql', 'utf8');
    check(
      '4c KlantIntegratieOverzicht (<MerkLogo>, TECH_OPENBAAR), hub/integrations (integraties) та прапорець koppel-scheiding-v1',
      klantUiBron.includes('<MerkLogo') &&
        klantUiBron.includes('/api/owner/integraties/klant-overzicht') &&
        TECH_OPENBAAR.includes('src/integraties/KlantIntegratieOverzicht.tsx') &&
        !isTechModule('src/integraties/KlantIntegratieOverzicht.tsx') &&
        canonicalJs.includes("integrations:'integraties'") &&
        MENU_PAGINAS.hub.includes('integrations') &&
        WERKBLAD_REGISTER.some((r) => r.id === 'pg:hub/integrations') &&
        appBron.includes('KlantIntegratieOverzicht') &&
        appBron.includes("!koppelScheidingAan && hubTab === 'integrations'") &&
        omlijstingBron.includes("r.dienst==='hub'&&r.pagina==='integrations'&&!koppelScheidingAan") &&
        mig0369.includes("'koppel-scheiding-v1'") &&
        /\bfalse\s*,\s*false\b/i.test(mig0369) &&
        Boolean(VLAG_UITLEG['koppel-scheiding-v1']) &&
        VLAG_REGELS['koppel-scheiding-v1']?.groep === 'integraties-api' &&
        VLAG_REGELS['koppel-scheiding-v1']?.status === 'experimenteel',
    );

    // 4d. Відокремлення клієнта від адмін-деталей на всіх суміжних субдоменах
    const strookBron = readFileSync('src/integraties/IntegratieStrook.tsx', 'utf8');
    const cloudIntBron = readFileSync('src/cloud-vnext/onderdelen/Integraties.tsx', 'utf8');
    const mailVensterBron = readFileSync('src/mail/MailKoppelVenster.tsx', 'utf8');
    const mailHubBron = readFileSync('src/MailAccountsHub.tsx', 'utf8');
    const indexBron = readFileSync('backend/index.ts', 'utf8');
    const githubBron = readFileSync('src/GitHubWeergave.tsx', 'utf8');
    const spiegelBron = readFileSync('src/github/SpiegelEnBrugPaneel.tsx', 'utf8');

    const g = globalThis as Record<string, unknown>;
    const vorigWindow = Object.getOwnPropertyDescriptor(g, 'window');
    const vorigLocation = Object.getOwnPropertyDescriptor(g, 'location');
    const vorigDocument = Object.getOwnPropertyDescriptor(g, 'document');
    let rAddrTech = '';
    let rAddrKlant = '';
    let rAddrUit = '';
    try {
      const slugMap: Record<string, string> = { agents: 'agenten', integrations: 'integraties', verbindingen: 'verbindingen', overview: 'overzicht' };
      const domainMap: Record<string, string> = { mcp: 'mcp.tarasevych.com', hub: 'hub.tarasevych.com', ai: 'ai.tarasevych.com' };
      const runtimeMock = {
        serviceIds: ['hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'identity', 'api', 'admin', 'mcp'],
        publicServiceIds: ['hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'mcp'],
        domains: domainMap,
        defaults: { hub: 'overview', ai: 'workspace', mcp: 'overview' },
        tabs: { hub: ['overview', 'integrations'], mcp: ['overview', 'agents'], ai: ['workspace', 'verbindingen'] },
        isService: (v: unknown) => String(v || '') in domainMap,
        serviceForHostname: () => 'hub',
        safeTab: (_s: string, v: unknown) => String(v || 'overview'),
        resolve: () => ({ service: 'hub', tab: 'overview', host: 'hub.tarasevych.com', path: '/', production: true }),
        canonicalUrl: (target: string, tab = '') => `https://${domainMap[target] || 'hub.tarasevych.com'}/${slugMap[tab] || tab}`,
        replaceLegacy: () => false,
        idForTab: (v: unknown) => String(v || ''),
        tabSlug: (id: unknown) => slugMap[String(id || '')] || String(id || ''),
      };
      const fakeLoc = new URL('https://hub.tarasevych.com/');
      Object.defineProperty(g, 'location', { value: fakeLoc, configurable: true, writable: true });
      Object.defineProperty(g, 'document', { value: { documentElement: { lang: 'nl' } }, configurable: true, writable: true });
      Object.defineProperty(g, 'window', { value: { __TSV_CANONICAL_SERVICE__: runtimeMock, location: fakeLoc }, configurable: true, writable: true });
      const { ruimteVerbindAdres } = await import('../../src/RuimteStrook');
      rAddrTech = ruimteVerbindAdres('nl', { koppelScheiding: true, technisch: true });
      rAddrKlant = ruimteVerbindAdres('nl', { koppelScheiding: true, technisch: false });
      rAddrUit = ruimteVerbindAdres('nl', { koppelScheiding: false });
    } finally {
      if (vorigWindow) Object.defineProperty(g, 'window', vorigWindow); else delete g.window;
      if (vorigLocation) Object.defineProperty(g, 'location', vorigLocation); else delete g.location;
      if (vorigDocument) Object.defineProperty(g, 'document', vorigDocument); else delete g.document;
    }

    check(
      '4d Розділення клієнта і адмінки у IntegratieStrook, cloud, mail, github та RuimteStrook',
      strookBron.includes("useVlag('koppel-scheiding-v1', false)") &&
        strookBron.includes("canonicalServiceUrl('hub', 'integrations', lang, true)") &&
        cloudIntBron.includes('beheer = false') &&
        cloudIntBron.includes('if (!beheer)') &&
        mailVensterBron.includes('MAIL_PROVIDER_GATES_INCOMPLETE') &&
        !mailVensterBron.includes('provider.missing') &&
        mailHubBron.includes('MAIL_PROVIDER_GATES_INCOMPLETE') &&
        indexBron.includes('publiekMailProvider=(p:MailProviderReadiness,isOwner:boolean):MailProviderReadiness=>isOwner?p:{...p,missing:[]}') &&
        githubBron.includes('eigenaar && kluisDoel') &&
        /eigenaar\s*\?\s*tr\('Шлях до робочої теки на пристрої \(наприклад, \/srv\/projecten\/app\)'/.test(spiegelBron) &&
        spiegelBron.includes('{eigenaar ? (') &&
        spiegelBron.includes("stuurApparaatOpdracht('deploy')") &&
        rAddrTech === 'https://mcp.tarasevych.com/agenten#technisch' &&
        rAddrKlant === 'https://hub.tarasevych.com/integraties' &&
        rAddrUit === 'https://ai.tarasevych.com/verbindingen',
      `rAddr=${rAddrTech}|${rAddrKlant}|${rAddrUit}`,
    );

    // 4e. Cloud-vNext client isolation & SleutelsChecklist (SSR renderToStaticMarkup)
    const oneDriveAanbieder = cloudVnextAanbieder('onedrive')!;
    let checklistKlantUit = '';
    let checklistKlantKlaar = '';
    let checklistBeheer = '';
    let bronOneDriveHtml = '';
    let bronDropboxHtml = '';
    let bronBoxHtml = '';
    const gCloud = globalThis as Record<string, unknown>;
    const origWinCloud = Object.getOwnPropertyDescriptor(gCloud, 'window');
    const origLocCloud = Object.getOwnPropertyDescriptor(gCloud, 'location');
    const origDocCloud = Object.getOwnPropertyDescriptor(gCloud, 'document');
    const origSessCloud = Object.getOwnPropertyDescriptor(gCloud, 'sessionStorage');
    try {
      const fakeCloudLoc = new URL('https://cloud.tarasevych.com/');
      const cloudDom = {
        hub: 'hub.tarasevych.com', ai: 'ai.tarasevych.com', mail: 'mail.tarasevych.com', cloud: 'cloud.tarasevych.com',
        github: 'github.tarasevych.com', crm: 'crm.tarasevych.com', huis: 'huis.tarasevych.com', identity: 'id.tarasevych.com',
        api: 'api.tarasevych.com', admin: 'admin.tarasevych.com', mcp: 'mcp.tarasevych.com',
      };
      const cloudRuntime = {
        serviceIds: Object.keys(cloudDom),
        publicServiceIds: ['hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'mcp'],
        domains: cloudDom,
        defaults: Object.fromEntries(Object.keys(cloudDom).map((k) => [k, 'overview'])),
        tabs: Object.fromEntries(Object.keys(cloudDom).map((k) => [k, ['overview']])),
        isService: (v: unknown) => String(v || '') in cloudDom,
        serviceForHostname: () => 'cloud',
        safeTab: (_s: string, v: unknown) => String(v || 'overview'),
        resolve: () => ({ service: 'cloud', tab: 'overview', host: 'cloud.tarasevych.com', path: '/', production: true }),
        canonicalUrl: (target: string, tab = '') => `https://${(cloudDom as Record<string, string>)[target] || 'cloud.tarasevych.com'}/${tab}`,
        replaceLegacy: () => false,
        idForTab: (v: unknown) => String(v || ''),
        tabSlug: (id: unknown) => String(id || ''),
      };
      const noopSess = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
      Object.defineProperty(gCloud, 'location', { value: fakeCloudLoc, configurable: true, writable: true });
      Object.defineProperty(gCloud, 'document', { value: { documentElement: { lang: 'nl' }, querySelectorAll: () => [], addEventListener: () => undefined, removeEventListener: () => undefined }, configurable: true, writable: true });
      Object.defineProperty(gCloud, 'sessionStorage', { value: noopSess, configurable: true, writable: true });
      Object.defineProperty(gCloud, 'window', {
        value: {
          __TSV_CANONICAL_SERVICE__: cloudRuntime,
          location: fakeCloudLoc,
          sessionStorage: noopSess,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          setTimeout: () => 0,
          clearTimeout: () => undefined,
          setInterval: () => 0,
          clearInterval: () => undefined,
        },
        configurable: true,
        writable: true,
      });

      const { SleutelsChecklist } = await import('../../src/cloud-vnext/onderdelen/Integraties');
      const { default: Bron } = await import('../../src/cloud-vnext/onderdelen/Bron');

      checklistKlantUit = renderToStaticMarkup(
        createElement(SleutelsChecklist, {
          lang: 'nl',
          aanbieder: oneDriveAanbieder,
          m4: { stagingAan: false, aanbieders: [{ id: 'onedrive', sleutelsAanwezig: false, accounts: [] }] },
          beheer: false,
        }),
      );
      checklistKlantKlaar = renderToStaticMarkup(
        createElement(SleutelsChecklist, {
          lang: 'nl',
          aanbieder: oneDriveAanbieder,
          m4: { stagingAan: true, aanbieders: [{ id: 'onedrive', sleutelsAanwezig: true, accounts: [] }] },
          beheer: false,
        }),
      );
      checklistBeheer = renderToStaticMarkup(
        createElement(SleutelsChecklist, {
          lang: 'nl',
          aanbieder: oneDriveAanbieder,
          m4: { stagingAan: false, aanbieders: [{ id: 'onedrive', sleutelsAanwezig: false, accounts: [] }] },
          beheer: true,
        }),
      );
      bronOneDriveHtml = renderToStaticMarkup(
        createElement(Bron, { lang: 'nl', bron: 'onedrive', naarTab: () => undefined }),
      );
      bronDropboxHtml = renderToStaticMarkup(
        createElement(Bron, { lang: 'nl', bron: 'dropbox', naarTab: () => undefined }),
      );
      bronBoxHtml = renderToStaticMarkup(
        createElement(Bron, { lang: 'nl', bron: 'box', naarTab: () => undefined }),
      );
    } finally {
      if (origWinCloud) Object.defineProperty(gCloud, 'window', origWinCloud); else delete gCloud.window;
      if (origLocCloud) Object.defineProperty(gCloud, 'location', origLocCloud); else delete gCloud.location;
      if (origDocCloud) Object.defineProperty(gCloud, 'document', origDocCloud); else delete gCloud.document;
      if (origSessCloud) Object.defineProperty(gCloud, 'sessionStorage', origSessCloud); else delete gCloud.sessionStorage;
    }
    check(
      '4e Cloud-vNext клієнтська ізоляція: Integraties (!beheer), Bron та SleutelsChecklist не розкривають назви env-змінних клієнту',
      cloudIntBron.includes("!(a.stand === 'sleutels-nodig' && !beheer)") &&
        checklistKlantUit.includes('Instelling door de beheerder vereist') &&
        !checklistKlantUit.includes('ONEDRIVE_CLIENT_ID') &&
        checklistKlantKlaar === '' &&
        checklistBeheer.includes('ONEDRIVE_CLIENT_ID') &&
        checklistBeheer.includes('ONEDRIVE_CLIENT_SECRET') &&
        !bronOneDriveHtml.includes('ONEDRIVE_CLIENT_ID') &&
        !bronDropboxHtml.includes('CLOUD_DROPBOX_CLIENT_') &&
        !bronBoxHtml.includes('CLOUD_BOX_CLIENT_'),
    );
  } finally {
    globalThis.fetch = origineleFetch;
    zetAanmeldSleutelsTestOverride(null);
    await oidcSrv?.sluit().catch(() => undefined);

    if (realOwnerId) {
      await pool.query(
        `DELETE FROM app.records
         WHERE tbl = 'owner_vault_v1' AND data->>'ownerUserId' = $1
           AND data->>'keyName' = ANY($2)`,
        [realOwnerId, [
          'aanmeld-microsoft-client-id',
          'aanmeld-microsoft-client-secret',
          'aanmeld-microsoft-tenant',
          'github-oauth',
          'aanmeld-github-client-id',
          'aanmeld-github-client-secret',
        ]],
      ).catch(() => undefined);
      for (const r of herstelVaultRijen) {
        await pool.query(`INSERT INTO app.records (tbl, id, data) VALUES ('owner_vault_v1', $1, $2::jsonb)`, [r.id, JSON.stringify(r.record)]).catch(() => undefined);
      }
    }

    await pool.query(`DELETE FROM app.records WHERE tbl = 'aanmeld_aanbieder_beleid_v1' AND data->>'aanbieder' = 'microsoft'`).catch(() => undefined);
    if (hadBeleidRij && oudeBeleidRij) {
      await pool.query(`INSERT INTO app.records (tbl, id, data) VALUES ('aanmeld_aanbieder_beleid_v1', $1, $2::jsonb)`, [oudeBeleidRij.id, JSON.stringify(oudeBeleidRij.record)]).catch(() => undefined);
    }
    await pool.query(`DELETE FROM app.records WHERE tbl = 'aanmeld_zelftest_v1' AND data->>'aanbieder' = 'microsoft'`).catch(() => undefined);

    if (aangemaakteUsers.length) {
      await pool.query(`DELETE FROM app.records WHERE tbl IN ('aanmeld_koppelingen_v1', 'aanmeld_states_v1') AND data->>'ownerUserId' = ANY($1)`, [aangemaakteUsers]).catch(() => undefined);
      await pool.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1)`, [aangemaakteUsers]).catch(() => undefined);
    }

    for (const [k, v] of Object.entries(oudEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    wisAanmeldSleutelsCache();
  }

  return einde();
}
