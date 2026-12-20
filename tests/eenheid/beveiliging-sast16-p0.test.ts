// Тести безпеки SAST-16 (група P0: #1, #2, #3, #4).
// Перевіряють відтворення кожної атаки та коректність легітимних сценаріїв.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { db } from '../../server/platform';
import { createOwnerHandoffRoutes } from '../../backend/eigenaar-sessie-overdracht';
import { ipVan } from '../../backend/aanmelden-methoden';
import { externIdentiteit } from '../../backend/aanmeld-koppel';
import type { RouterContext } from '../../server/platform/router';

let fouten = 0;
function check(cond: unknown, msg: string) {
  if (!cond) {
    console.error('ПОМИЛКА:', msg);
    fouten += 1;
  } else {
    console.log('OK:', msg);
  }
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export async function main(): Promise<number> {
  // ---------------- #1 та #2: Handoff TTL, authenticatedAt, authMethod, allowlist, publicUser ----------------
  {
    const store = new Map<string, Array<Record<string, unknown>>>();
    const origAdd = db.add;
    const origTakeOne = db.takeOne;
    const origGet = db.get;
    const origList = db.list;

    let seq = 1;
    (db as unknown as Record<string, unknown>).add = async (tbl: string, items: Array<Record<string, unknown>>) => {
      const list = store.get(tbl) || [];
      const ids: string[] = [];
      for (const it of items) {
        const id = `${tbl}-${seq++}`;
        list.push({ id, ...it });
        ids.push(id);
      }
      store.set(tbl, list);
      return ids;
    };
    (db as unknown as Record<string, unknown>).takeOne = async (tbl: string, filter: Record<string, unknown>) => {
      const list = store.get(tbl) || [];
      const idx = list.findIndex((r) => Object.entries(filter).every(([k, v]) => r[k] === v));
      if (idx < 0) return null;
      const [hit] = list.splice(idx, 1);
      return hit;
    };
    (db as unknown as Record<string, unknown>).get = async (tbl: string, ids: string[]) => {
      const list = store.get(tbl) || [];
      return ids.map((id) => list.find((r) => r.id === id)).filter(Boolean);
    };
    (db as unknown as Record<string, unknown>).list = async (tbl: string) => ({
      items: store.get(tbl) || [],
    });

    try {
      const now = Date.now();
      const origAuthAt = now - 20 * 24 * 60 * 60 * 1000;
      const origAbsExp = now + 10 * 24 * 60 * 60 * 1000;

      store.set('users', [{
        id: 'u-1',
        email: 'eigenaar@tarasevych.com',
        name: 'Павло',
        role: 'owner',
        status: 'approved',
        passwordHash: 'geheim-hash-niet-lekken',
        entitlements: ['intern'],
        secretNote: 'prive-notitie',
      }]);

      let currentAuth: Record<string, unknown> = {
        user: { id: 'u-1', status: 'approved' },
        session: {
          grantId: 'g-1',
          authenticatedAt: origAuthAt,
          absoluteExpiresAt: origAbsExp,
          authMethod: 'password',
        },
      };

      const routes = createOwnerHandoffRoutes({
        requireSession: async () => currentAuth as never,
        respond: (data, status = 200) => ({ statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
        fail: (message, status = 400) => ({ statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: false, error: message }) }),
        audit: async () => undefined,
        body: (b) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}),
      });

      const createRes = await routes['POST /api/owner/session/handoff/create'][0]({
        event: { headers: { host: 'id.tarasevych.com' } },
        body: { target: 'hub' },
      });
      check(createRes.statusCode === 200, '#1 create handoff успішний');
      const createdBody = JSON.parse(createRes.body) as { url: string };
      const code = new URL(createdBody.url).searchParams.get('handoff') || '';
      const bindCookie = String(createRes.headers['Set-Cookie'] || '').split(';')[0];
      check(Boolean(code) && Boolean(bindCookie), '#1 отримано code та binding cookie');

      // Імітуємо обмін у новій службі без активної cookie-сесії
      currentAuth = { errorCode: 'NO_SESSION' };
      const tabCtx = 'a'.repeat(48);
      const redeemRes = await routes['POST /api/owner/session/handoff/redeem'][0]({
        event: { headers: { host: 'hub.tarasevych.com', cookie: bindCookie } },
        body: { code, tabContext: tabCtx },
      });
      check(redeemRes.statusCode === 200, '#1 redeem успішний для approved');

      const sessions = store.get('owner_service_sessions_v1') || [];
      const tabSessions = store.get('owner_tab_sessions_v1') || [];
      check(sessions.length === 1, '#1 створено 1 екосистемну сесію');
      check(sessions[0].authenticatedAt === origAuthAt, '#1 authenticatedAt успадковано без підміни');
      check(sessions[0].absoluteExpiresAt === origAbsExp, '#1 absoluteExpiresAt не продовжено на 30 днів');
      check(sessions[0].authMethod === 'password', '#1 authMethod успадковано (не захардкоджено google)');
      check(tabSessions.length === 1 && tabSessions[0].authMethod === 'password' && tabSessions[0].absoluteExpiresAt === origAbsExp, '#1 tabSession також успадковує метадані');

      const setCookie = String(redeemRes.headers['Set-Cookie'] || '');
      const maxAgeMatch = /Max-Age=(\d+)/.exec(setCookie);
      const maxAge = maxAgeMatch ? Number(maxAgeMatch[1]) : 0;
      check(maxAge > 0 && maxAge <= 10 * 24 * 60 * 60 + 5, '#1 cookie Max-Age обмежено залишком TTL');

      // #2: publicUser allowlist
      const redeemBody = JSON.parse(redeemRes.body) as { ok: boolean; user: Record<string, unknown> };
      check(redeemBody.user.email === 'eigenaar@tarasevych.com' && redeemBody.user.role === 'owner', '#2 publicUser містить дозволені поля');
      check(!('passwordHash' in redeemBody.user) && !('entitlements' in redeemBody.user) && !('secretNote' in redeemBody.user), '#2 внутрішні поля users не витікають');

      // #1b: прострочена вихідна сесія блокується у create
      currentAuth = {
        user: { id: 'u-1', status: 'approved' },
        session: { grantId: 'g-1', authenticatedAt: origAuthAt, absoluteExpiresAt: now - 5000, authMethod: 'password' },
      };
      const expRes = await routes['POST /api/owner/session/handoff/create'][0]({
        event: { headers: { host: 'id.tarasevych.com' } },
        body: { target: 'hub' },
      });
      check(expRes.statusCode === 410, '#1 прострочена вихідна сесія відхиляється 410');

      // #1c: зміна статусу на pending блокує redeem для hub
      currentAuth = {
        user: { id: 'u-1', status: 'approved' },
        session: { grantId: 'g-1', authenticatedAt: origAuthAt, absoluteExpiresAt: origAbsExp, authMethod: 'passkey' },
      };
      const createRes2 = await routes['POST /api/owner/session/handoff/create'][0]({
        event: { headers: { host: 'id.tarasevych.com' } },
        body: { target: 'hub' },
      });
      const code2 = new URL(JSON.parse(createRes2.body).url).searchParams.get('handoff') || '';
      const bindCookie2 = String(createRes2.headers['Set-Cookie'] || '').split(';')[0];
      (store.get('users')![0] as Record<string, unknown>).status = 'pending';
      currentAuth = { errorCode: 'NO_SESSION' };
      const pendingRedeem = await routes['POST /api/owner/session/handoff/redeem'][0]({
        event: { headers: { host: 'hub.tarasevych.com', cookie: bindCookie2 } },
        body: { code: code2 },
      });
      check(pendingRedeem.statusCode === 401, '#1 pending-користувач не може обміняти handoff на hub');
    } finally {
      (db as unknown as Record<string, unknown>).add = origAdd;
      (db as unknown as Record<string, unknown>).takeOne = origTakeOne;
      (db as unknown as Record<string, unknown>).get = origGet;
      (db as unknown as Record<string, unknown>).list = origList;
    }
  }

  // ---------------- #3: GitHub verified email & Microsoft nOAuth fail-closed ----------------
  {
    const origFetch = globalThis.fetch;
    const savedEnv = {
      ghId: process.env.AANMELD_GITHUB_CLIENT_ID,
      ghSec: process.env.AANMELD_GITHUB_CLIENT_SECRET,
      msId: process.env.AANMELD_MICROSOFT_CLIENT_ID,
      msSec: process.env.AANMELD_MICROSOFT_CLIENT_SECRET,
      msBasis: process.env.AANMELD_MICROSOFT_BASIS,
    };
    process.env.AANMELD_GITHUB_CLIENT_ID = 'gh-test-id';
    process.env.AANMELD_GITHUB_CLIENT_SECRET = 'gh-test-secret';
    process.env.AANMELD_MICROSOFT_CLIENT_ID = 'ms-test-id';
    process.env.AANMELD_MICROSOFT_CLIENT_SECRET = 'ms-test-secret';
    delete process.env.AANMELD_MICROSOFT_BASIS;

    try {
      // #3a: GitHub з непідтвердженим публічним email
      let ghEmailsResp: Array<{ email: string; primary: boolean; verified: boolean }> = [
        { email: 'owner@tarasevych.com', primary: true, verified: false },
      ];
      globalThis.fetch = (async (input: unknown) => {
        const u = String(input);
        if (u.includes('access_token')) return new Response(JSON.stringify({ access_token: 'gho_test', scope: 'read:user user:email' }), { status: 200 });
        if (u.endsWith('/user/emails')) return new Response(JSON.stringify(ghEmailsResp), { status: 200 });
        if (u.endsWith('/user')) return new Response(JSON.stringify({ id: 777, login: 'aanvaller', email: 'owner@tarasevych.com', name: 'Test' }), { status: 200 });
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const ghUnverified = await externIdentiteit('github', { code: 'c1' }, { verifier: 'v1', nonce: 'n1' });
      check(ghUnverified.emailVerified === false, '#3 GitHub непідтверджений публічний email має emailVerified=false');

      ghEmailsResp = [{ email: 'owner@tarasevych.com', primary: true, verified: true }];
      const ghVerified = await externIdentiteit('github', { code: 'c2' }, { verifier: 'v2', nonce: 'n2' });
      check(ghVerified.emailVerified === true && ghVerified.email === 'owner@tarasevych.com', '#3 GitHub підтверджений через /user/emails має emailVerified=true');

      // #3b: Microsoft nOAuth — організаційний tenant без xms_edov -> fail-closed (false)
      const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
      const maakJwt = (payload: Record<string, unknown>) => {
        const header = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
        const body = b64u(JSON.stringify(payload));
        const sig = sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey).toString('base64url');
        return `${header}.${body}.${sig}`;
      };

      const orgTid = '11111111-2222-3333-4444-555555555555';
      const consTid = '9188040d-6c67-4c5b-b112-36a304b66dad';
      let currentIdToken = '';
      globalThis.fetch = (async (input: unknown) => {
        const u = String(input);
        if (u.includes('/token')) return new Response(JSON.stringify({ id_token: currentIdToken }), { status: 200 });
        if (u.includes('/keys')) return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      const exp = Math.floor(Date.now() / 1000) + 600;
      currentIdToken = maakJwt({
        iss: `https://login.microsoftonline.com/${orgTid}/v2.0`,
        aud: 'ms-test-id',
        exp,
        nonce: 'nonce-1',
        tid: orgTid,
        sub: 'sub-evil',
        email: 'owner@tarasevych.com',
      });
      const msNoEdov = await externIdentiteit('microsoft', { code: 'mc1' }, { verifier: 'mv1', nonce: 'nonce-1' });
      check(msNoEdov.emailVerified === false, '#3 Microsoft org tenant без xms_edov -> emailVerified=false (nOAuth закрито)');

      currentIdToken = maakJwt({
        iss: `https://login.microsoftonline.com/${orgTid}/v2.0`,
        aud: 'ms-test-id',
        exp,
        nonce: 'nonce-2',
        tid: orgTid,
        sub: 'sub-ok',
        email: 'owner@tarasevych.com',
        xms_edov: '1',
      });
      const msWithEdov = await externIdentiteit('microsoft', { code: 'mc2' }, { verifier: 'mv2', nonce: 'nonce-2' });
      check(msWithEdov.emailVerified === true, '#3 Microsoft org tenant з xms_edov=1 -> emailVerified=true');

      currentIdToken = maakJwt({
        iss: `https://login.microsoftonline.com/${consTid}/v2.0`,
        aud: 'ms-test-id',
        exp,
        nonce: 'nonce-3',
        tid: consTid,
        sub: 'sub-cons',
        email: 'persoon@outlook.com',
      });
      const msCons = await externIdentiteit('microsoft', { code: 'mc3' }, { verifier: 'mv3', nonce: 'nonce-3' });
      check(msCons.emailVerified === true, '#3 Microsoft consumers tenant без xms_edov -> emailVerified=true');
    } finally {
      globalThis.fetch = origFetch;
      if (savedEnv.ghId === undefined) delete process.env.AANMELD_GITHUB_CLIENT_ID; else process.env.AANMELD_GITHUB_CLIENT_ID = savedEnv.ghId;
      if (savedEnv.ghSec === undefined) delete process.env.AANMELD_GITHUB_CLIENT_SECRET; else process.env.AANMELD_GITHUB_CLIENT_SECRET = savedEnv.ghSec;
      if (savedEnv.msId === undefined) delete process.env.AANMELD_MICROSOFT_CLIENT_ID; else process.env.AANMELD_MICROSOFT_CLIENT_ID = savedEnv.msId;
      if (savedEnv.msSec === undefined) delete process.env.AANMELD_MICROSOFT_CLIENT_SECRET; else process.env.AANMELD_MICROSOFT_CLIENT_SECRET = savedEnv.msSec;
      if (savedEnv.msBasis === undefined) delete process.env.AANMELD_MICROSOFT_BASIS; else process.env.AANMELD_MICROSOFT_BASIS = savedEnv.msBasis;
    }
  }

  // ---------------- #4: ipVan — захист від підміни X-Forwarded-For ----------------
  {
    const mkRc = (sourceIp: string, headers: Record<string, string>): RouterContext => ({
      event: { headers, requestContext: { http: { sourceIp } } },
    } as unknown as RouterContext);

    check(
      ipVan(mkRc('203.0.113.50', { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' })) === '203.0.113.50',
      '#4 недовірений sourceIp ігнорує підмінений X-Forwarded-For',
    );
    check(
      ipVan(mkRc('127.0.0.1', { 'X-Forwarded-For': '1.2.3.4, 198.51.100.77' })) === '198.51.100.77',
      '#4 довірений проксі бере найправіший IP із X-Forwarded-For',
    );
    check(
      ipVan(mkRc('::ffff:127.0.0.1', { 'CF-Connecting-IP': '198.51.100.88', 'x-forwarded-for': '1.2.3.4' })) === '198.51.100.88',
      '#4 довірений проксі віддає перевагу cf-connecting-ip',
    );
  }

  console.log(`P0 підсумок: ${fouten === 0 ? 'УСІ ПРОЙДЕНО' : `${fouten} помилок`}`);
  return fouten === 0 ? 0 : 1;
}
