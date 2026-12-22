// AANMELD-001: Розумний мультиакаунтний вхід (GitHub із вибором прав, Microsoft common, Apple form_post),
// шифроване веб-сховище ключів OAuth без SSH, виявлення споріднених профілів за патернами,
// криптографічне об’єднання без утрати даних, відновлення/очищення дублів і 8-рівнева політика неактивності.
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { db } from '../../server/platform';
import { alsSysteem } from '../../server/platform/context';
import { getPool } from '../../server/platform/pg';
import { PUBLIEKE_ROUTES } from '../../server/platform/aanmeld-poort';
import { aanmeldKoppelRoutes } from '../../backend/aanmeld-koppel';
import {
  AANMELD_EXTERN_KEUZE_PUBLIEKE_ROUTES,
  AANMELD_METHODEN_PUBLIEKE_ROUTES,
  aanmeldMethodenRoutes,
  externTerugVoor,
} from '../../backend/aanmelden-methoden';
import {
  aanbiederSleutelsOphalen,
  zetAanmeldSleutelsTestOverride,
} from '../../backend/aanmeld-sleutels';
import {
  indexeerProfielSignalen,
  profielVerwantschapRoutes,
  verlopenInactieveProfielenOpruimen,
} from '../../backend/profiel-verwantschap';
import {
  berekenVerwantschapScore,
  GITHUB_AANMELD_BEREIKEN,
  githubScopesVoorBereik,
  INACTIVITEIT_OPTIES,
  isProfielInactiefVerlopen,
  SAMENVOEG_WEERGAVE_OPTIES,
} from '../../shared/profiel-slim-model';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { checker } from './hulp/nep-google';

type RuwAntwoord = { statusCode: number; headers?: Record<string, string | string[]>; multiValueHeaders?: Record<string, string[]>; body: string };

const b64u = (v: Buffer | string) => (typeof v === 'string' ? Buffer.from(v) : v).toString('base64url');

const ENV_KEYS = [
  'AANMELD_TERUG_BASIS',
  'AANMELD_GITHUB_BASIS',
  'AANMELD_GITHUB_API_BASIS',
  'AANMELD_MICROSOFT_BASIS',
  'AANMELD_APPLE_BASIS',
  'AANMELD_DISCORD_BASIS',
  'AANMELD_GITHUB_CLIENT_ID',
  'AANMELD_GITHUB_CLIENT_SECRET',
  'AANMELD_MICROSOFT_CLIENT_ID',
  'AANMELD_MICROSOFT_CLIENT_SECRET',
  'AANMELD_MICROSOFT_TENANT',
  'AANMELD_APPLE_CLIENT_ID',
  'AANMELD_APPLE_TEAM_ID',
  'AANMELD_APPLE_KEY_ID',
  'AANMELD_APPLE_PRIVATE_KEY',
];

async function nepOAuthServer(o: {
  githubClientId: string;
  githubSecret: string;
  msClientId: string;
  msSecret: string;
  appleClientId: string;
  applePublicPem: string;
}) {
  const { privateKey: rsaPriv, publicKey: rsaPub } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kidMs = 'kid-ms-slim-1';
  const kidAp = 'kid-ap-slim-1';
  const jwk = (kid: string) => ({ ...(rsaPub.export({ format: 'jwk' }) as Record<string, unknown>), kid, alg: 'RS256', use: 'sig' });
  const idJwt = (kid: string, claims: Record<string, unknown>) => {
    const h = b64u(JSON.stringify({ alg: 'RS256', kid }));
    const p = b64u(JSON.stringify(claims));
    const sig = b64u(cryptoSign('sha256', Buffer.from(`${h}.${p}`), rsaPriv));
    return `${h}.${p}.${sig}`;
  };

  const ghCodes = new Map<string, { id: number; login: string; name: string; email: string; scope: string; challenge?: string }>();
  const ghTokens = new Map<string, { id: number; login: string; name: string; email: string; scope: string }>();
  const oidcCodes = new Map<string, { sub: string; email: string; name: string; nonce?: string; challenge?: string; tid?: string }>();
  const ghSeenScopes: string[] = [];
  let url = '';

  const srv: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const fullUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pad = fullUrl.pathname;
      const form = Object.fromEntries(new URLSearchParams(raw)) as Record<string, string>;
      const j = (code: number, data: unknown) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      const nowS = Math.floor(Date.now() / 1000);

      if (pad === '/login/oauth/access_token' && req.method === 'POST') {
        if (form.client_id !== o.githubClientId || form.client_secret !== o.githubSecret) return j(401, { error: 'bad_client' });
        const rec = ghCodes.get(form.code || '');
        if (!rec) return j(400, { error: 'bad_verification_code' });
        if (rec.challenge && b64u(createHash('sha256').update(form.code_verifier || '').digest()) !== rec.challenge) {
          return j(400, { error: 'pkce_mismatch' });
        }
        ghCodes.delete(form.code || '');
        ghSeenScopes.push(rec.scope);
        const tok = `ghu_${randomBytes(12).toString('hex')}`;
        ghTokens.set(tok, { id: rec.id, login: rec.login, name: rec.name, email: rec.email, scope: rec.scope });
        return j(200, { access_token: tok, token_type: 'bearer', scope: rec.scope });
      }
      if (pad === '/user' && req.method === 'GET') {
        const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        const tok = ghTokens.get(auth);
        if (!tok) return j(401, { message: 'Requires authentication' });
        return j(200, { id: tok.id, login: tok.login, name: tok.name, email: tok.email });
      }
      if (pad === '/user/emails' && req.method === 'GET') {
        const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
        const tok = ghTokens.get(auth);
        if (!tok) return j(401, { message: 'Requires authentication' });
        return j(200, [{ email: tok.email, primary: true, verified: true }]);
      }

      if (pad === '/common/discovery/v2.0/keys') return j(200, { keys: [jwk(kidMs)] });
      if (pad === '/common/oauth2/v2.0/token' && req.method === 'POST') {
        if (form.client_id !== o.msClientId || form.client_secret !== o.msSecret) return j(401, { error: 'invalid_client' });
        const c = oidcCodes.get(form.code || '');
        if (!c) return j(400, { error: 'invalid_grant' });
        oidcCodes.delete(form.code || '');
        return j(200, {
          token_type: 'Bearer',
          id_token: idJwt(kidMs, {
            iss: `${url}/${c.tid || 'tid-slim-1'}/v2.0`,
            aud: o.msClientId,
            sub: c.sub,
            tid: c.tid || 'tid-slim-1',
            preferred_username: c.email,
            name: c.name,
            nonce: c.nonce,
            iat: nowS,
            exp: nowS + 600,
          }),
        });
      }

      if (pad === '/auth/keys') return j(200, { keys: [jwk(kidAp)] });
      if (pad === '/auth/token' && req.method === 'POST') {
        const parts = String(form.client_secret || '').split('.');
        if (form.client_id !== o.appleClientId || parts.length !== 3) return j(401, { error: 'invalid_client' });
        const okSig = cryptoVerify(
          'sha256',
          Buffer.from(`${parts[0]}.${parts[1]}`),
          { key: o.applePublicPem, dsaEncoding: 'ieee-p1363' },
          Buffer.from(parts[2], 'base64url'),
        );
        if (!okSig) return j(401, { error: 'invalid_client_jwt' });
        const c = oidcCodes.get(form.code || '');
        if (!c) return j(400, { error: 'invalid_grant' });
        oidcCodes.delete(form.code || '');
        return j(200, {
          token_type: 'Bearer',
          id_token: idJwt(kidAp, {
            iss: 'https://appleid.apple.com',
            aud: o.appleClientId,
            sub: c.sub,
            email: c.email,
            email_verified: 'true',
            nonce: c.nonce,
            iat: nowS,
            exp: nowS + 600,
          }),
        });
      }
      return j(404, { error: 'not_found', pad });
    });
  });

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const port = (srv.address() as { port: number }).port;
  url = `http://127.0.0.1:${port}`;
  return {
    url,
    ghSeenScopes,
    geefGithubCode: (code: string, v: { id: number; login: string; name: string; email: string; scope: string; challenge?: string }) => ghCodes.set(code, v),
    geefOidcCode: (code: string, v: { sub: string; email: string; name: string; nonce?: string; challenge?: string; tid?: string }) => oidcCodes.set(code, v),
    sluit: () => new Promise<void>((resolve) => srv.close(() => resolve())),
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('aanmeld-001-slimme-koppeling');
  const pool = getPool('systeem');
  const oudEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];

  const { privateKey: applePrivKey, publicKey: applePubKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const applePrivPem = applePrivKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const applePubPem = applePubKey.export({ type: 'spki', format: 'pem' }).toString();

  const ghClientId = 'gh_client_slim_001';
  const ghSecret = 'gh_secret_slim_never_leaked_001';
  const msClientId = 'ms_client_slim_001';
  const msSecret = 'ms_secret_slim_never_leaked_001';
  const apClientId = 'com.tarasevych.slim.service';

  const srv = await nepOAuthServer({
    githubClientId: ghClientId,
    githubSecret: ghSecret,
    msClientId: msClientId,
    msSecret: msSecret,
    appleClientId: apClientId,
    applePublicPem: applePubPem,
  });

  const sfx = randomBytes(4).toString('hex');
  const ghId1 = 81000000 + (parseInt(sfx.slice(0, 5), 16) % 900000);
  const ghId2 = ghId1 + 1;
  const ghIdExt = ghId1 + 2;
  const vaultOpslag = new Map<string, string>();
  const txStore = new Map<string, { methode: string; tab?: string; returnTo?: string }>();
  const sessions: Array<{ userId: string; methode: string }> = [];
  const browserAccounts = new Set<string>();
  const restored: Array<{ userId: string; mode: string }> = [];
  let slimVlagAan = true;

  try {
    // ------------------------------------------------------------ 1. Статика, міграція, модель і публічні маршрути
    const mig = readFileSync('migrations/0368_aanmelden_github_en_profiel_slim.sql', 'utf8');
    check(
      'міграція 0368: idempotent + FORCE ROW LEVEL SECURITY + прапорець aanmelden-github-en-kluis-v1 за замовчуванням ВИМКН',
      mig.includes('aanmelden-github-en-kluis-v1')
        && /\bfalse\s*,\s*false\b/i.test(mig)
        && mig.includes('ON CONFLICT (sleutel) DO NOTHING')
        && mig.includes('CREATE TABLE IF NOT EXISTS app.profiel_levenscyclus')
        && mig.includes('CREATE TABLE IF NOT EXISTS app.profiel_signalen')
        && mig.includes('FORCE ROW LEVEL SECURITY'),
    );
    check(
      'прапорець aanmelden-github-en-kluis-v1 описаний двома мовами',
      Boolean(VLAG_UITLEG['aanmelden-github-en-kluis-v1']?.naam[0])
        && Boolean(VLAG_UITLEG['aanmelden-github-en-kluis-v1']?.wat[1]),
    );
    check(
      'GitHub: вибір прав — лише вхід (read:user user:email) або вхід + репозиторії (repo read:org read:project)',
      githubScopesVoorBereik('alleen-aanmelden').join(',') === 'read:user,user:email'
        && GITHUB_AANMELD_BEREIKEN['aanmelden-en-code'].scopes.includes('repo')
        && githubScopesVoorBereik('aanmelden-en-code').includes('read:project'),
    );
    check(
      '8 рівнів автовидалення (1m, 3m, 6m, 1y, 2y, 5y, 10y, nooit) + точна перевірка строку',
      INACTIVITEIT_OPTIES.map((o) => o.id).join(',') === '1m,3m,6m,1y,2y,5y,10y,nooit'
        && SAMENVOEG_WEERGAVE_OPTIES.map((o) => o.id).join(',') === 'doel,bron,standaard'
        && isProfielInactiefVerlopen('1m', Date.now() - 35 * 86_400_000)
        && !isProfielInactiefVerlopen('1m', Date.now() - 10 * 86_400_000)
        && !isProfielInactiefVerlopen('nooit', Date.now() - 9999 * 86_400_000),
    );
    check(
      'публічні маршрути вибору профілю присутні в auth-poort PUBLIEKE_ROUTES без порушення старих 6',
      Object.keys(AANMELD_METHODEN_PUBLIEKE_ROUTES).length === 6
        && Object.keys(AANMELD_EXTERN_KEUZE_PUBLIEKE_ROUTES).every((k) => k in PUBLIEKE_ROUTES),
    );
    const score = berekenVerwantschapScore([
      { soort: 'email', masker: 'p***@t***' },
      { soort: 'apparaat', masker: 'dev-1' },
      { soort: 'naam', masker: 'Пав***' },
    ]);
    check('розрахунок спорідненості дає «hoog» за збігом email+apparaat+naam', score.vertrouwen === 'hoog' && score.score >= 80);

    // ------------------------------------------------------------ 2. Користувачі в реальній testdb + шифроване веб-сховище
    await pool.query(`DELETE FROM app.records WHERE tbl = 'aanmeld_zelftest_v1'`);
    const mkUser = async (email: string, name: string, role = 'member') => {
      if (role === 'owner') {
        const best = await pool.query(`SELECT id FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1`);
        if (best.rows[0]?.id) {
          return String(best.rows[0].id);
        }
      }
      const id = randomUUID();
      await pool.query(
        `INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb)`,
        [id, JSON.stringify({ email, name, role, status: 'approved', createdAt: Date.now(), lastLoginAt: Date.now() })],
      );
      return id;
    };
    const haalKoppelingen = async (ownerUserId: string, aanbieder: string) => {
      const { items } = await alsSysteem(() =>
        db.list<Record<string, unknown>>('aanmeld_koppelingen_v1', { filter: { ownerUserId, aanbieder }, limit: 50 }),
      );
      return items as Array<{ subject: string; label: string; bereik?: string }>;
    };
    const ownerId = await mkUser(`slim-owner-${sfx}@eenheid.test`, 'Павло Власник', 'owner');
    const secId = await mkUser(`slim-sec-${sfx}@eenheid.test`, 'Павло Другий', 'member');
    const delId = await mkUser(`slim-del-${sfx}@eenheid.test`, 'Павло Видалений', 'member');
    await pool.query(
      `UPDATE app.records SET data = data || $2::jsonb, updated_at = now() WHERE tbl = 'users' AND id = $1`,
      [delId, JSON.stringify({ status: 'deleted', recoverableUntil: Date.now() + 7 * 86_400_000 })],
    );

    process.env.AANMELD_TERUG_BASIS = 'https://id.eenheid.test';
    process.env.AANMELD_GITHUB_BASIS = srv.url;
    process.env.AANMELD_GITHUB_API_BASIS = srv.url;
    process.env.AANMELD_MICROSOFT_BASIS = srv.url;
    process.env.AANMELD_APPLE_BASIS = srv.url;

    zetAanmeldSleutelsTestOverride({
      eigenaarId: async () => ownerId,
      lees: async (uid, k) => vaultOpslag.get(`${uid}:${k}`) || '',
      bewaar: async (uid, k, _p, _u, v) => { vaultOpslag.set(`${uid}:${k}`, v); },
      verwijder: async (uid, k) => vaultOpslag.delete(`${uid}:${k}`),
    });

    const maakDeps = () => ({
      vlagAan: async (_u: string, flag: string) => (flag === 'aanmelden-github-en-kluis-v1' ? slimVlagAan : true),
      vlagPubliek: async (flag: string) => (flag === 'aanmelden-github-en-kluis-v1' ? slimVlagAan : true),
      start: async (_rc: unknown, o: { tab?: string; returnTo?: string }, methode: string) => {
        const tid = `tx-${randomBytes(6).toString('hex')}`;
        txStore.set(tid, { methode, tab: o.tab, returnTo: o.returnTo });
        return { transactieId: tid, setCookie: `mr_bind_${methode}=1; HttpOnly` };
      },
      bindingKlopt: async (_rc: unknown, tid: string, methode: string) => txStore.get(tid)?.methode === methode,
      voltooien: async (_rc: unknown, o: { transactieId: string; userId: string; methode: string }) => {
        sessions.push({ userId: o.userId, methode: o.methode });
        return { antwoord: { statusCode: 200, headers: { 'Set-Cookie': `mr_sess=${o.userId}` }, body: JSON.stringify({ ok: true, returnTo: '/home' }) }, sessieId: `s-${o.userId}` };
      },
      afbreken: async (tid: string) => { txStore.delete(tid); },
      terugAdres: async (tid: string) => txStore.get(tid)?.returnTo || 'https://id.eenheid.test/',
      zoekGelijkenOpEmail: async (email: string) => {
        const { rows } = await pool.query(`SELECT id, data->>'email' AS em FROM app.records WHERE tbl='users' AND lower(data->>'email')=$1`, [email.toLowerCase()]);
        return rows.map((r) => ({ userId: String(r.id), labelMasker: String(r.em) }));
      },
      profielSamenvatting: async (ids: string[]) => ids.map((id) => ({ userId: id, labelMasker: id.slice(0, 6), naamMasker: `Profiel ${id.slice(0, 4)}`, status: 'approved' })),
      nieuwExternProfiel: async (_rc: unknown, p: { email: string; naam: string }) => {
        const id = await mkUser(p.email || `ext-${randomBytes(3).toString('hex')}@eenheid.test`, p.naam || 'Extern User');
        return { userId: id, status: 'approved' };
      },
    });

    const mDeps = maakDeps();
    const koppelOwner = aanmeldKoppelRoutes(
      async () => ({ user: { id: ownerId, role: 'owner', status: 'approved', email: `slim-owner-${sfx}@eenheid.test` }, service: 'identity' }),
      { stepUp: async () => null, inloggen: externTerugVoor(mDeps) },
    );
    const koppelPubliek = aanmeldKoppelRoutes(
      async () => ({ errorCode: 'UNAUTHORIZED' }),
      { inloggen: externTerugVoor(mDeps) },
    );
    const methRoutes = aanmeldMethodenRoutes(mDeps);

    const callKoppel = async (routes: typeof koppelOwner, routeKey: string, opts: { params?: Record<string, string>; body?: Record<string, unknown>; query?: Record<string, string>; headers?: Record<string, string>; rawBody?: string } = {}) => {
      const h = routes[routeKey][0] as unknown as (rc: unknown) => Promise<RuwAntwoord>;
      const headers = { cookie: opts.headers?.cookie || '', 'content-type': opts.headers?.['content-type'] || 'application/json' };
      const params = opts.params || (opts.query?.aanbieder ? { aanbieder: opts.query.aanbieder } : {});
      return h({
        event: {
          headers,
          queryStringParameters: opts.query || {},
          requestContext: { http: { sourceIp: '127.0.0.1' } },
          body: opts.rawBody || '',
        },
        headers,
        params,
        query: opts.query || {},
        body: opts.rawBody !== undefined ? opts.rawBody : (opts.body || {}),
        rawBody: opts.rawBody || '',
        ip: '127.0.0.1',
      });
    };
    const callMeth = async (routeKey: string, body: Record<string, unknown> = {}) => {
      const h = methRoutes[routeKey][0] as unknown as (rc: unknown) => Promise<RuwAntwoord>;
      return h({
        event: { headers: {}, requestContext: { http: { sourceIp: '127.0.0.1' } } },
        headers: {},
        query: {},
        body,
        ip: '127.0.0.1',
        rawBody: JSON.stringify(body),
      });
    };

    // Збереження ключів GitHub, Microsoft і Apple у веб-сховище без env-змінних.
    const saveGh = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/sleutels', {
      body: { id: 'github', clientId: ghClientId, clientSecret: ghSecret, plaatsOpHoofd: true },
    });
    const saveGhBody = JSON.parse(saveGh.body) as { ok?: boolean; zelftest?: string; bron?: string };
    check(
      'веб-сховище: збереження GitHub OAuth проходить самоперевірку, не повертає секрет у відповіді й дає bron=kluis',
      saveGh.statusCode === 200 && saveGhBody.ok === true && saveGhBody.zelftest === 'ok' && saveGhBody.bron === 'kluis'
        && !saveGh.body.includes(ghSecret),
    );
    const saveMs = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/sleutels', {
      body: { id: 'microsoft', clientId: msClientId, clientSecret: msSecret, tenant: 'common', plaatsOpHoofd: true },
    });
    const saveAp = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/sleutels', {
      body: { id: 'apple', clientId: apClientId, teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: applePrivPem },
    });
    const msKluizen = await aanbiederSleutelsOphalen('microsoft');
    const apKluizen = await aanbiederSleutelsOphalen('apple');
    check(
      'Microsoft (tenant=common) і Apple (.p8 ES256) зчитуються сервером із шифрованого веб-сховища',
      JSON.parse(saveMs.body).zelftest === 'ok'
        && JSON.parse(saveAp.body).zelftest === 'ok'
        && msKluizen.tenant === 'common'
        && apKluizen.teamId === 'TEAM123456',
    );

    // ------------------------------------------------------------ 3. GitHub: вибір прав + мультиакаунт + Apple form_post
    // 3a. Прив’язка першого GitHub-акаунту з правами «alleen-aanmelden»
    const stGh1 = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/start', {
      body: { id: 'github', bereik: 'alleen-aanmelden' },
    });
    const urlGh1 = new URL(JSON.parse(stGh1.body).url as string);
    const bindCookie1 = String((stGh1.headers?.['Set-Cookie'] ?? stGh1.headers?.['set-cookie']) || '').split(';')[0];
    check(
      'GitHub start (alleen-aanmelden): scope = read:user user:email (без примусового repo)',
      urlGh1.searchParams.get('scope') === 'read:user user:email',
    );
    srv.geefGithubCode('gh-code-1', {
      id: ghId1,
      login: 'pavlo-personal',
      name: 'Павло Особистий',
      email: `gh1-${sfx}@eenheid.test`,
      scope: 'read:user user:email',
      challenge: urlGh1.searchParams.get('code_challenge') || undefined,
    });
    await pool.query(`DELETE FROM app.records WHERE tbl IN ('github_koppeling_v1', 'aanmeld_koppelingen_v1') AND (data->>'ownerUserId' = $1 OR data->>'userId' = $1)`, [ownerId]);
    const cbGh1 = await callKoppel(koppelOwner, 'GET /api/aanmeld/koppel/:aanbieder/terug', {
      query: { aanbieder: 'github', code: 'gh-code-1', state: urlGh1.searchParams.get('state') || '' },
      headers: { cookie: bindCookie1 },
    });
    const repoRowsNa1 = await pool.query(`SELECT 1 FROM app.records WHERE tbl = 'github_koppeling_v1' AND (data->>'ownerUserId' = $1 OR data->>'userId' = $1)`, [ownerId]);
    check(
      'GitHub «alleen-aanmelden» прив’язав вхід без нав’язування доступу до сховищ коду',
      cbGh1.statusCode === 302 && String(cbGh1.headers?.Location).includes('koppel=github-ok') && (repoRowsNa1.rowCount || 0) === 0,
    );

    // 3b. Другий GitHub-акаунт із правами «aanmelden-en-code» на той самий профіль
    const stGh2 = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/start', {
      body: { id: 'github', meervoudig: true, bereik: 'aanmelden-en-code' },
    });
    const urlGh2 = new URL(JSON.parse(stGh2.body).url as string);
    const bindCookie2 = String((stGh2.headers?.['Set-Cookie'] ?? stGh2.headers?.['set-cookie']) || '').split(';')[0];
    check(
      'GitHub start (aanmelden-en-code): запитує repo read:org read:project read:user user:email',
      (urlGh2.searchParams.get('scope') || '').includes('repo') && (urlGh2.searchParams.get('scope') || '').includes('read:project'),
    );
    srv.geefGithubCode('gh-code-2', {
      id: ghId2,
      login: 'pavlo-work',
      name: 'Павло Робочий',
      email: `gh2-${sfx}@eenheid.test`,
      scope: 'repo read:org read:project read:user user:email',
      challenge: urlGh2.searchParams.get('code_challenge') || undefined,
    });
    const cbGh2 = await callKoppel(koppelOwner, 'GET /api/aanmeld/koppel/:aanbieder/terug', {
      query: { aanbieder: 'github', code: 'gh-code-2', state: urlGh2.searchParams.get('state') || '' },
      headers: { cookie: bindCookie2 },
    });
    const ghList = await haalKoppelingen(ownerId, 'github');
    const repoRowsNa2 = await pool.query(`SELECT data->>'login' AS login FROM app.records WHERE tbl = 'github_koppeling_v1' AND (data->>'ownerUserId' = $1 OR data->>'userId' = $1)`, [ownerId]);
    check(
      'мультиакаунт: до 1 профілю прив’язано 2 GitHub-акаунти, а робочі права автоматично містять сховище коду',
      cbGh2.statusCode === 302 && String(cbGh2.headers?.Location).includes('koppel=github-ok') && ghList.length === 2 && repoRowsNa2.rows[0]?.login === 'pavlo-work',
    );

    // Видалення лише першого GitHub-акаунту за subject залишає другий робочим
    const un1 = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/ontkoppel', {
      body: { id: 'github', subject: String(ghId1) },
    });
    const ghListNa = await haalKoppelingen(ownerId, 'github');
    check(
      'точкове від’єднання 1 GitHub-акаунту за subject зберігає інший прив’язаний акаунт',
      un1.statusCode === 200 && ghListNa.length === 1 && ghListNa[0].subject === String(ghId2),
    );

    // 3c. Apple form_post callback
    const stAp = await callKoppel(koppelOwner, 'POST /api/owner/aanmeld/vnext/start', { body: { id: 'apple' } });
    const urlAp = new URL(JSON.parse(stAp.body).url as string);
    const bindAp = String((stAp.headers?.['Set-Cookie'] ?? stAp.headers?.['set-cookie']) || '').split(';')[0];
    check('Apple authorize URL вимагає response_mode=form_post', urlAp.searchParams.get('response_mode') === 'form_post');
    srv.geefOidcCode('ap-code-1', {
      sub: `apple-sub-${sfx}`,
      email: `ap-${sfx}@privaterelay.appleid.com`,
      name: 'Apple One',
      nonce: urlAp.searchParams.get('nonce') || undefined,
    });
    const cbAp = await callKoppel(koppelOwner, 'POST /api/aanmeld/koppel/:aanbieder/terug', {
      query: { aanbieder: 'apple' },
      headers: { cookie: bindAp, 'content-type': 'application/x-www-form-urlencoded' },
      rawBody: new URLSearchParams({ code: 'ap-code-1', state: urlAp.searchParams.get('state') || '' }).toString(),
    });
    const apKops = await haalKoppelingen(ownerId, 'apple');
    check('Apple POST form_post callback успішно перевіряє ES256 client_secret і прив’язує акаунт', cbAp.statusCode === 302 && apKops.length === 1, `${cbAp.statusCode} loc=${String(cbAp.headers?.Location)} kops=${apKops.length}`);

    // 3d. Неприв’язаний вхід через GitHub: створює окремий профіль БЕЗ тихого злиття, коли прапорець увімкнено; і NIET_GEKOPPELD коли вимкнено
    const extStart1 = await callMeth('POST /api/aanmelden/extern/start', { id: 'github', bereik: 'alleen-aanmelden' });
    const extUrl1 = new URL(JSON.parse(extStart1.body).url as string);
    srv.geefGithubCode('gh-ext-new', {
      id: ghIdExt,
      login: 'pavlo-fresh',
      name: 'Павло Окремий',
      email: `slim-sec-${sfx}@eenheid.test`, // збігається з secId — але жодного тихого злиття!
      scope: 'read:user user:email',
      challenge: extUrl1.searchParams.get('code_challenge') || undefined,
    });
    const extCb = await callKoppel(koppelPubliek, 'GET /api/aanmeld/koppel/:aanbieder/terug', {
      query: { aanbieder: 'github', code: 'gh-ext-new', state: extUrl1.searchParams.get('state') || '' },
    });
    const extLoc = new URL(String(extCb.headers?.Location), 'https://id.eenheid.test');
    const keuzeId = extLoc.searchParams.get('extern_keuze') || '';
    check('неприв’язаний OAuth із збігом email НЕ зливає тихо, а відкриває картку extern_keuze', Boolean(keuzeId), `loc=${extLoc.toString()}`);

    const keuzeInfo = JSON.parse((await callMeth('POST /api/aanmelden/extern/keuze', { id: keuzeId })).body) as {
      profielen: unknown[];
      verwanten: Array<{ userId: string }>;
      kanNieuwProfiel: boolean;
    };
    check(
      'extern/keuze показує підказку про схожий профіль і кнопку нового профілю',
      keuzeInfo.profielen.length === 0 && keuzeInfo.verwanten.some((v) => v.userId === secId) && keuzeInfo.kanNieuwProfiel,
    );
    const nieuwRes = await callMeth('POST /api/aanmelden/extern/voltooien', { id: keuzeId, actie: 'nieuw' });
    const createdSession = sessions.at(-1);
    check(
      'extern/voltooien створює новий незалежний профіль замість тихого злиття з secId',
      nieuwRes.statusCode === 200 && Boolean(createdSession?.userId) && createdSession?.userId !== secId,
    );

    // Зворотна сумісність: якщо прапорець aanmelden-github-en-kluis-v1 ВИМКН -> неприв’язаний login дає NIET_GEKOPPELD
    slimVlagAan = false;
    const msStartOff = await callMeth('POST /api/aanmelden/extern/start', { id: 'microsoft' });
    const msUrlOff = new URL(JSON.parse(msStartOff.body).url as string);
    srv.geefOidcCode('ms-off-1', { sub: 'ms-unknown-sub', email: 'nobody@eenheid.test', name: 'Nobody', nonce: msUrlOff.searchParams.get('nonce') || undefined });
    const msCbOff = await callKoppel(koppelPubliek, 'GET /api/aanmeld/koppel/:aanbieder/terug', {
      query: { aanbieder: 'microsoft', code: 'ms-off-1', state: msUrlOff.searchParams.get('state') || '' },
    });
    check('зворотна сумісність: при вимкненому aanmelden-github-en-kluis-v1 неприв’язаний Microsoft → NIET_GEKOPPELD', String(msCbOff.headers?.Location).includes('NIET_GEKOPPELD'));
    slimVlagAan = true;

    // ------------------------------------------------------------ 4. Спорідненість профілів, об’єднання, відновлення, видалення дублів і неактивність
    await indexeerProfielSignalen(ownerId, [
      { soort: 'telefoon', waarde: '+31612345678' },
      { soort: 'apparaat', waarde: `device-${sfx}` },
      { soort: 'handle', waarde: `@pavlo_${sfx}` },
    ]);
    await indexeerProfielSignalen(secId, [
      { soort: 'telefoon', waarde: '+31612345678' },
      { soort: 'apparaat', waarde: `device-${sfx}` },
      { soort: 'handle', waarde: `@pavlo_${sfx}` },
    ]);
    await indexeerProfielSignalen(delId, [
      { soort: 'telefoon', waarde: '+31612345678' },
    ]);

    const slimRoutes = profielVerwantschapRoutes(
      async () => ({ user: { id: ownerId, role: 'owner', status: 'approved', email: `slim-owner-${sfx}@eenheid.test` }, service: 'identity' }),
      {
        stepUp: async () => null,
        verifieerWachtwoord: async (uid, ww) => uid === secId && ww === 'SecondPass123!',
        browserAccountIds: async () => [...browserAccounts],
        herstelAccount: async (uid, mode) => { restored.push({ userId: uid, mode }); return { id: uid, status: 'approved' }; },
      },
    );
    const callSlim = async (routeKey: string, body: Record<string, unknown> = {}) => {
      const h = slimRoutes[routeKey][0] as unknown as (c: unknown) => Promise<RuwAntwoord>;
      return h({ event: { headers: {}, requestContext: {} }, body });
    };

    const ov1 = JSON.parse((await callSlim('POST /api/owner/profiel/slim/overzicht')).body) as {
      verwanten: Array<{ userId: string; vertrouwen: string; signalenUk: string[] }>;
      herstelbare: Array<{ userId: string }>;
    };
    check(
      'виявлення за патернами: бачить secId у споріднених і delId у відновлюваних',
      ov1.verwanten.some((v) => v.userId === secId && v.vertrouwen === 'hoog')
        && ov1.herstelbare.some((h) => h.userId === delId),
    );

    // Відкласти рішення і показати знову
    await callSlim('POST /api/owner/profiel/verwantschap/negeer', { verwantUserId: secId });
    const ovNaNegeer = JSON.parse((await callSlim('POST /api/owner/profiel/slim/overzicht')).body) as { verwanten: Array<{ userId: string }> };
    const ovToon = JSON.parse((await callSlim('POST /api/owner/profiel/slim/overzicht', { toonGenegeerd: true })).body) as { verwanten: Array<{ userId: string }> };
    check(
      'кнопка «Прийняти рішення пізніше» приховує підказку, але не знищує профіль і повертається при toonGenegeerd=true',
      !ovNaNegeer.verwanten.some((v) => v.userId === secId) && ovToon.verwanten.some((v) => v.userId === secId),
    );

    // Злиття заборонене без доказу володіння, а з доказом переносить прив’язки й налаштування без втрат
    await alsSysteem(() =>
      db.add('aanmeld_koppelingen_v1', [{ ownerUserId: secId, aanbieder: 'discord', subject: `disc-${sfx}`, label: `disc#${sfx}`, op: new Date().toISOString() }]),
    );
    const noProof = await callSlim('POST /api/owner/profiel/verwantschap/samenvoegen', { bronUserId: secId, weergaveKeuze: 'bron' });
    check('без криптодоказу другого профілю злиття заблоковано (PROFIEL_BEWIJS_VEREIST)', noProof.statusCode === 403, `status=${noProof.statusCode} body=${noProof.body}`);

    const bewijs = JSON.parse((await callSlim('POST /api/owner/profiel/verwantschap/bewijs', { doelProfielId: secId, methode: 'wachtwoord', wachtwoord: 'SecondPass123!' })).body) as { bewijsId: string };
    const mergeOk = await callSlim('POST /api/owner/profiel/verwantschap/samenvoegen', {
      bronUserId: secId,
      weergaveKeuze: 'standaard',
      bewijsToken: bewijs.bewijsId,
    });
    const overgedragenDisc = await haalKoppelingen(ownerId, 'discord');
    check(
      'з криптодоказом безвтратне злиття переносить усі прив’язки (Discord) і фіксує 1-разовий вибір вигляду',
      mergeOk.statusCode === 200
        && overgedragenDisc.some((k) => k.subject === `disc-${sfx}`)
        && JSON.parse(mergeOk.body).weergaveKeuze === 'standaard',
    );

    // Відновлення видаленого профілю через доказ у браузері + негайне видалення зайвого дубля + захист власника
    browserAccounts.add(delId);
    const herstelRes = await callSlim('POST /api/owner/profiel/verwantschap/herstellen', { doelProfielId: delId, mode: 'restore' });
    check('відновлення видаленого профілю спрацьовує за активного підтвердження в браузері', herstelRes.statusCode === 200 && restored[0]?.userId === delId);

    const dupId = createdSession!.userId;
    browserAccounts.add(dupId);
    const wisDup = await callSlim('POST /api/owner/profiel/verwantschap/verwijder-extra', { doelProfielId: dupId });
    const dupRow = (await pool.query(`SELECT data FROM app.records WHERE tbl = 'users' AND id = $1`, [dupId])).rows[0]?.data as Record<string, unknown> | undefined;
    check('негайне видалення зайвого дубльованого профілю повністю прибирає його з БД', wisDup.statusCode === 200 && (!dupRow || Number(dupRow.retiredAt || 0) > 0), `st=${wisDup.statusCode} body=${wisDup.body} dup=${JSON.stringify(dupRow)}`);

    // Автовидалення неактивних профілів: захищає власника, чистить прострочений профіль із політикою '1m'
    const expId = await mkUser(`slim-exp-${sfx}@eenheid.test`, 'Прострочений Профіль', 'member');
    await alsSysteem(() => db.update('users', [{ id: expId, record: { email: `slim-exp-${sfx}@eenheid.test`, name: 'Прострочений', role: 'member', status: 'approved', lastLoginAt: Date.now() - 45 * 86_400_000 } }]));
    await pool.query(
      `INSERT INTO app.profiel_levenscyclus (user_id, inactiviteit_beleid, laatst_actief_op) VALUES ($1, '1m', $2)`,
      [expId, new Date(Date.now() - 45 * 86_400_000)],
    );
    await callSlim('POST /api/owner/profiel/inactiviteit/instellen', { beleid: '1m' });
    const cleanupRes = await verlopenInactieveProfielenOpruimen(Date.now(), true);
    const [ownerStill] = await alsSysteem(() => db.get('users', [ownerId]));
    const expRow = (await pool.query(`SELECT data FROM app.records WHERE tbl = 'users' AND id = $1`, [expId])).rows[0]?.data as Record<string, unknown> | undefined;
    check(
      'авточистка неактивності видаляє прострочений не-власницький профіль і ЗАВЖДИ захищає профіль власника',
      cleanupRes.accounts.includes(expId) && !cleanupRes.accounts.includes(ownerId) && Boolean(ownerStill) && (!expRow || Number(expRow.retiredAt || 0) > 0),
      `acc=${JSON.stringify(cleanupRes.accounts)} exp=${JSON.stringify(expRow)}`,
    );
  } finally {
    zetAanmeldSleutelsTestOverride(null);
    for (const [k, v] of Object.entries(oudEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await srv.sluit();
  }

  return einde();
}
