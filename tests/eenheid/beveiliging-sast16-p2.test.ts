// Тести безпеки SAST-16 (група P2: #9–#16).
import pg from 'pg';
import { createHash } from 'node:crypto';
import { db } from '../../server/platform';
import { aanmeldMethodenRoutes, externKeuzeSleutel, externTerugVoor } from '../../backend/aanmelden-methoden';
import { callbackUrlVoor, oauthStarten, oauthTerugkeer } from '../../backend/github-oauth';
import { aanmeldKoppelRoutes, neemTelegramHashIn } from '../../backend/aanmeld-koppel';
import { fotoVeilig } from '../../backend/geheimen';
import { vaultKey } from '../../backend/api-platform-kluis';
import { schoonTekst } from '../../backend/api-platform-tokens';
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

export async function main(): Promise<number> {
  const prevDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:5432/test_eenheid';
  const origQuery = pg.Pool.prototype.query;

  try {
    // ---------------- #11: externKeuzeSleutel (ephemeral dev key) & vaultKey (strict Base64) ----------------
    {
      const prevSess = process.env.SESSION_SECRET;
      const prevEnv = process.env.NODE_ENV;
      delete process.env.SESSION_SECRET;
      process.env.NODE_ENV = 'development';
      const k1 = externKeuzeSleutel();
      const hardcoded = createHash('sha256').update('extern-keuze:mijn-ruimte-dev-keuze').digest();
      check(k1.length === 32 && !k1.equals(hardcoded), '#11 externKeuzeSleutel використовує випадковий ephemeral-ключ замість хардкоду');

      process.env.NODE_ENV = 'staging';
      let stgErr = '';
      try { externKeuzeSleutel(); } catch (e) { stgErr = (e as Error).message; }
      check(stgErr === 'EXTERN_KEUZE_SLEUTEL_ONTBREEKT', '#11 у staging без SESSION_SECRET викидається помилка');

      process.env.NODE_ENV = prevEnv;
      if (prevSess === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = prevSess;

      // vaultKey: два різні секрети зі спецсимволами (які в старому Buffer.from(s,'base64') давали однакові 32 байти)
      const sA = 'A'.repeat(43) + '!@#$';
      const sB = 'A'.repeat(43) + '%^&*';
      check(!vaultKey(sA).equals(vaultKey(sB)), '#11 vaultKey не деградує ентропію через нестрогий Base64');
      const validB64 = Buffer.alloc(32, 7).toString('base64');
      check(vaultKey(validB64).equals(Buffer.alloc(32, 7)), '#11 vaultKey приймає коректний строгий Base64 (43 + =)');
    }

    // ---------------- #12: Telegram replay у PostgreSQL + заборона meervoudig ----------------
    {
      const inserted = new Set<string>();
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string, params: unknown[] = []) => {
        if (sql.includes("'aanmeld_tg_replay_v1'")) {
          const id = String(params[0]);
          if (inserted.has(id)) return { rows: [], rowCount: 0 };
          inserted.add(id);
          return { rows: [{ id }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      };

      const first = await neemTelegramHashIn('deadbeef1234');
      const second = await neemTelegramHashIn('deadbeef1234');
      check(first === true && second === false, '#12 neemTelegramHashIn атомарно блокує replay через PostgreSQL');
    }

    // ---------------- #13: fotoVeilig (без svg+xml) та санітизація aanbieder у Location ----------------
    {
      const svgPayload = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"/>').toString('base64');
      const pngPayload = 'data:image/png;base64,' + Buffer.from('fake-png').toString('base64');
      check(fotoVeilig(svgPayload) === '', '#13 fotoVeilig блокує data:image/svg+xml (Stored XSS)');
      check(fotoVeilig(pngPayload) === pngPayload, '#13 fotoVeilig дозволяє data:image/png');

      const koppelRoutes = aanmeldKoppelRoutes(async () => ({ errorCode: 'NO_SESSION' }), { stepUp: async () => null });
      const redirRes = await koppelRoutes['GET /api/aanmeld/koppel/:aanbieder/terug'][0]({
        params: { aanbieder: 'evil&inject=1\r\nX-Bad: yes' },
        query: {},
        event: { headers: {} },
        body: {},
      } as unknown as RouterContext);
      const loc = String(redirRes.headers?.Location || '');
      check(loc.includes('onbekend-fout') && !loc.includes('inject=1') && !loc.includes('X-Bad'), '#13 невалідний aanbieder не потрапляє у заголовок Location');
    }

    // ---------------- #14: GitHub OAuth allowlist host ----------------
    {
      let hostErr = '';
      try { callbackUrlVoor('evil.example.com'); } catch (e) { hostErr = (e as Error).message; }
      check(hostErr === 'GITHUB_OAUTH_HOST_ONJUIST', '#14 callbackUrlVoor відхиляє сторонній host');
      check(callbackUrlVoor('hub.tarasevych.com').startsWith('https://hub.tarasevych.com/'), '#14 callbackUrlVoor приймає дозволений SERVICE_HOSTS');

      const startBad = await oauthStarten('u-1', { sessieToken: 'tok', host: 'attacker.com@hub.tarasevych.com' });
      check(!startBad.ok && startBad.fout === 'GITHUB_OAUTH_HOST_ONJUIST', '#14 oauthStarten відхиляє підмінений host');
    }

    // ---------------- #10: state не списується до перевірки прив'язки браузера / сесії ----------------
    {
      // #10a: github-oauth oauthTerugkeer не викликає db.takeOne при чужій сесії
      const origList = db.list;
      const origTakeOne = db.takeOne;
      let takeOneCalled = 0;
      const stateVal = 'st-test-123';
      const stateHash = createHash('sha256').update(stateVal).digest('hex');
      const goodSessHash = createHash('sha256').update('echte-sessie').digest('hex');
      (db as unknown as Record<string, unknown>).list = async () => ({
        items: [{
          id: 'row-st-1',
          stateHash,
          userId: 'u-slachtoffer',
          sessieHash: goodSessHash,
          host: 'hub.tarasevych.com',
          ruimte: 'prive',
          clientId: 'cid',
          scopeGevraagd: 'repo',
          verifierZegel: '',
          aangemaaktOp: Date.now(),
          verlooptOp: Date.now() + 60_000,
        }],
      });
      (db as unknown as Record<string, unknown>).takeOne = async () => {
        takeOneCalled += 1;
        return null;
      };
      try {
        const resOther = await oauthTerugkeer({
          state: stateVal,
          code: 'c',
          host: 'hub.tarasevych.com',
          sessieToken: 'vreemde-sessie',
          userId: 'u-slachtoffer',
        });
        check(!resOther.ok && resOther.fout === 'GITHUB_OAUTH_STATE_ANDERE_SESSIE' && takeOneCalled === 0, '#10 github-oauth: чужа сесія не списує state жертви (db.takeOne не викликано)');
      } finally {
        (db as unknown as Record<string, unknown>).list = origList;
        (db as unknown as Record<string, unknown>).takeOne = origTakeOne;
      }

      // #10b: aanmelden-methoden wachtwoord/voltooien не списує виклик при чужому браузері
      let updateCalled = 0;
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes('SELECT id, transactie_id')) {
          return { rows: [{ id: 'u1', transactie_id: 'tx-1', uitdaging: '', verifier: '', nonce: '', aanbieder: '' }], rowCount: 1 };
        }
        if (sql.includes('UPDATE app.aanmeld_uitdagingen')) {
          updateCalled += 1;
          return { rows: [], rowCount: 0 };
        }
        return { rows: [], rowCount: 0 };
      };
      const mRoutes = aanmeldMethodenRoutes({
        vlagPubliek: async () => true,
        vlagAan: async () => true,
        start: async () => ({ transactieId: 'tx-1', setCookie: '' }),
        bindingKlopt: async () => false,
        voltooien: async () => ({ statusCode: 200, headers: {}, body: '{}' }),
      });
      const wwRes = await mRoutes['POST /api/aanmelden/wachtwoord/voltooien'][0]({
        event: { headers: {}, requestContext: { http: { sourceIp: '198.51.100.10' } } },
        body: { pogingId: 'poging-1', email: 'a@b.be', password: 'pw' },
      } as unknown as RouterContext);
      check(wwRes.statusCode === 403 && updateCalled === 0, '#10 wachtwoord/voltooien: чужий браузер не списує виклик');

      // #9: externTerugVoor блокує вимкненого провайдера (isAanbiederVoorGebruikers=false)
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes('SELECT 1 FROM app.aanmeld_uitdagingen')) return { rows: [{ '?column?': 1 }], rowCount: 1 };
        if (sql.includes('SELECT id, transactie_id')) return { rows: [{ id: 'e1', transactie_id: 'tx-e1', uitdaging: '', verifier: 'v', nonce: 'n', aanbieder: 'github' }], rowCount: 1 };
        if (sql.includes('UPDATE app.aanmeld_uitdagingen')) return { rows: [{ id: 'e1', transactie_id: 'tx-e1', uitdaging: '', verifier: 'v', nonce: 'n', aanbieder: 'github' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      };
      const origList2 = db.list;
      (db as unknown as Record<string, unknown>).list = async (tbl: string) => {
        if (tbl.includes('beleid')) return { items: [{ id: 'github', aanbieder: 'github', voorGebruikers: false }] };
        return { items: [] };
      };
      try {
        const terugHandler = externTerugVoor({
          vlagPubliek: async () => true,
          vlagAan: async () => true,
          start: async () => ({ transactieId: 'tx-e1', setCookie: '' }),
          bindingKlopt: async () => true,
          voltooien: async () => ({ statusCode: 200, headers: {}, body: '{}' }),
        });
        const extRes = await terugHandler(
          { event: { headers: {}, requestContext: { http: { sourceIp: '198.51.100.11' } } }, body: {} } as unknown as RouterContext,
          'github',
          { state: 'st-ext-1', code: 'c1' },
        );
        check(Boolean(extRes) && extRes!.statusCode === 302 && String(extRes!.headers.Location).includes('AANBIEDER_UITGESCHAKELD'), '#9 externTerugVoor блокує вимкненого провайдера');
      } finally {
        (db as unknown as Record<string, unknown>).list = origList2;
      }
    }

    // ---------------- #15: /vnext/sleutels перевіряє auth.service і isOwnerEmail ----------------
    {
      const prevOwner = process.env.OWNER_EMAIL;
      process.env.OWNER_EMAIL = 'echte-eigenaar@tarasevych.com';
      try {
        const routesWrongSvc = aanmeldKoppelRoutes(
          async () => ({
            user: { id: 'u-1', email: 'echte-eigenaar@tarasevych.com', role: 'owner', status: 'approved' },
            service: 'hub',
          }),
          { stepUp: async () => null },
        );
        const r1 = await routesWrongSvc['POST /api/owner/aanmeld/vnext/sleutels'][0]({
          event: { headers: {} },
          body: { id: 'github' },
        } as unknown as RouterContext);
        check(r1.statusCode === 403 && String(r1.body).includes('OWNER_ADMIN_SESSION_REQUIRED'), '#15 /vnext/sleutels відхиляє сесію не admin/identity');

        const routesWrongEmail = aanmeldKoppelRoutes(
          async () => ({
            user: { id: 'u-2', email: 'ander@tarasevych.com', role: 'owner', status: 'approved' },
            service: 'admin',
          }),
          { stepUp: async () => null },
        );
        const r2 = await routesWrongEmail['POST /api/owner/aanmeld/vnext/sleutels'][0]({
          event: { headers: {} },
          body: { id: 'github' },
        } as unknown as RouterContext);
        check(r2.statusCode === 403 && String(r2.body).includes('ALLEEN_EIGENAAR'), '#15 /vnext/sleutels відхиляє не-власника за isOwnerEmail');
      } finally {
        if (prevOwner === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prevOwner;
      }
    }

    // ---------------- #16: schoonTekst маскує секрети ДО .slice() ----------------
    {
      const prefix = 'A'.repeat(265) + ' ';
      const fakeToken = 'ghp_' + 'x'.repeat(36);
      const uit = schoonTekst(prefix + fakeToken, 280);
      check(!uit.includes('ghp_xxxx'), '#16 schoonTekst маскує токен на межі 280 символів ДО обрізання');
    }
  } finally {
    pg.Pool.prototype.query = origQuery;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prevDbUrl;
  }

  console.log(`P2 підсумок: ${fouten === 0 ? 'УСІ ПРОЙДЕНО' : `${fouten} помилок`}`);
  return fouten === 0 ? 0 : 1;
}
