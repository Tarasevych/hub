// Тести безпеки SAST-16 — перевірка всіх 8 зауважень незалежного аудитора.
import pg from 'pg';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { db } from '../../server/platform';
import { codewoordControleren, codewoordLoginVastleggen, codewoordZetten } from '../../backend/codewoord';
import { CODEWOORD_LOGIN_MS } from '../../shared/codewoord-poort';
import { normaliseerCodewoord } from '../../shared/codewoord';
import { aanmeldMethodenRoutes, ipVan, isTrustedProxyIp } from '../../backend/aanmelden-methoden';
import { actieVoorPad } from '../../shared/stap-op-acties';
import { beschrijfStapOp } from '../../shared/stap-op-beschrijving';
import { maakKluisReservekopie, VERWACHTE_AGE_ONTVANGER } from '../../backend/kluis-reservekopie';
import { createApiPlatformVaultRoutes, encryptValue } from '../../backend/api-platform-kluis';
import { impersonatieRoutes } from '../../backend/impersonatie-routes';
import { createOwnerHandoffRoutes } from '../../backend/eigenaar-sessie-overdracht';
import { aanmeldKoppelRoutes, neemTelegramHashIn } from '../../backend/aanmeld-koppel';
import { stateVerbruiken } from '../../backend/github-koppeling-opslag';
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
  process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:5432/test_auditor';
  const origQuery = pg.Pool.prototype.query;

  try {
    // ---------------- Зауваження 1: CODEWOORD_PEPER — безпечна міграція legacy-хешів і м'який fallback ----------------
    {
      let opgeslagen: Record<string, unknown> | null = null;
      const updates: Array<{ sql: string; params: unknown[] }> = [];
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string, params: unknown[] = []) => {
        if (sql.includes('SELECT data FROM app.records')) {
          return { rows: opgeslagen ? [{ data: opgeslagen }] : [], rowCount: opgeslagen ? 1 : 0 };
        }
        if (sql.includes('INSERT INTO app.records')) {
          opgeslagen = JSON.parse(String(params[2])) as Record<string, unknown>;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('UPDATE app.records')) {
          updates.push({ sql, params });
          if (sql.includes('RETURNING data')) {
            return { rows: opgeslagen ? [{ data: opgeslagen }] : [], rowCount: opgeslagen ? 1 : 0 };
          }
          if (sql.includes("'peperVersie', 1") && opgeslagen) {
            opgeslagen = {
              ...opgeslagen,
              salt: params[4],
              hash: params[5],
              peperVersie: 1,
              mislukt: 0,
              geblokkeerdTot: 0,
            };
          }
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      };

      const prevEnv = process.env.NODE_ENV;
      const prevPeper = process.env.CODEWOORD_PEPER;
      const prevVereist = process.env.CODEWOORD_PEPER_VEREIST;

      try {
        // 1a: legacy-хеш без перцю (створений до додавання CODEWOORD_PEPER)
        const woord = 'МоєСтареСлово2026!';
        const salt = randomBytes(16);
        const legacyHash = scryptSync(`${normaliseerCodewoord(woord)}\0`, salt, 32, { N: 16384, r: 8, p: 1 });
        opgeslagen = {
          userId: 'u-mig',
          salt: salt.toString('base64url'),
          hash: legacyHash.toString('base64url'),
          n: 16384, r: 8, p: 1,
          mislukt: 0, geblokkeerdTot: 0, updatedAt: Date.now(),
        };

        // У production БЕЗ CODEWOORD_PEPER (і без CODEWOORD_PEPER_VEREIST=1) — вхід НЕ ламається
        process.env.NODE_ENV = 'production';
        delete process.env.CODEWOORD_PEPER;
        delete process.env.CODEWOORD_PEPER_VEREIST;
        const okZonderPeper = await codewoordControleren('u-mig', woord);
        check(okZonderPeper.ok === true, 'Зауваження 1: без CODEWOORD_PEPER у production legacy-вхід не заблоковано');

        // У строгому режимі CODEWOORD_PEPER_VEREIST=1 без CODEWOORD_PEPER -> помилка
        process.env.CODEWOORD_PEPER_VEREIST = '1';
        let strictErr = '';
        try { await codewoordZetten('u-mig', 'НовеДовгеСлово2026!', 'm@test.be'); } catch (e) { strictErr = (e as Error).message; }
        check(strictErr === 'CODEWOORD_PEPER_ONTBREEKT', 'Зауваження 1: CODEWOORD_PEPER_VEREIST=1 без перцю кидає CODEWOORD_PEPER_ONTBREEKT');
        delete process.env.CODEWOORD_PEPER_VEREIST;

        // 1b: увімкнули CODEWOORD_PEPER -> legacy-хеш проходить перевірку і прозоро мігрує на peperVersie=1
        process.env.CODEWOORD_PEPER = 'nieuw-productie-peper';
        const migrated = await codewoordControleren('u-mig', woord);
        check(migrated.ok === true && opgeslagen?.peperVersie === 1 && opgeslagen?.hash !== legacyHash.toString('base64url'),
          'Зауваження 1: legacy-хеш прозоро перехешовано з CODEWOORD_PEPER (peperVersie=1)');

        // Повторний вхід вже проходить через новий peppered hash
        const afterMig = await codewoordControleren('u-mig', woord);
        check(afterMig.ok === true, 'Зауваження 1: повторний вхід після міграції працює з перцем');
      } finally {
        process.env.NODE_ENV = prevEnv;
        if (prevPeper === undefined) delete process.env.CODEWOORD_PEPER; else process.env.CODEWOORD_PEPER = prevPeper;
        if (prevVereist === undefined) delete process.env.CODEWOORD_PEPER_VEREIST; else process.env.CODEWOORD_PEPER_VEREIST = prevVereist;
      }
    }

    // ---------------- Зауваження 2: TRUSTED_PROXY_IPS — реальна топологія cloudflared (127.0.0.1) + Docker CIDR ----------------
    {
      const prevTrust = process.env.TRUSTED_PROXY_IPS;
      try {
        // 2a: реальна топологія server/start.ts (cloudflared -> 127.0.0.1:8080 -> buildEvent ставить sourceIp = clientIp)
        const prodRc = {
          event: {
            headers: { 'x-forwarded-for': '203.0.113.44', 'cf-connecting-ip': '203.0.113.44' },
            requestContext: { http: { sourceIp: '203.0.113.44' } },
          },
        } as unknown as RouterContext;
        check(ipVan(prodRc) === '203.0.113.44', 'Зауваження 2: продакшн-топологія server/start.ts повертає реальний IP клієнта');

        // 2b: конфігурована підмережа Docker-мосту через TRUSTED_PROXY_IPS
        process.env.TRUSTED_PROXY_IPS = '172.18.0.0/16, 10.10.0.5';
        check(isTrustedProxyIp('172.18.0.2') === true && isTrustedProxyIp('10.10.0.5') === true && isTrustedProxyIp('192.168.1.5') === false,
          'Зауваження 2: isTrustedProxyIp підтримує CIDR і точні IP з TRUSTED_PROXY_IPS');
        const dockerRc = {
          event: {
            headers: { 'x-forwarded-for': '1.1.1.1, 198.51.100.99' },
            requestContext: { http: { sourceIp: '172.18.0.2' } },
          },
        } as unknown as RouterContext;
        check(ipVan(dockerRc) === '198.51.100.99', 'Зауваження 2: через довірений Docker-міст береться найправіший IP');
      } finally {
        if (prevTrust === undefined) delete process.env.TRUSTED_PROXY_IPS; else process.env.TRUSTED_PROXY_IPS = prevTrust;
      }
    }

    // ---------------- Зауваження 3: Сумісність фронтенду з step-up для PAT ----------------
    {
      const pad = '/api/owner/api-platform/tokens/create';
      const actie = actieVoorPad(pad);
      const beschr = beschrijfStapOp(actie, pad);
      check(actie === 'onbekend', 'Зауваження 3: PAT tokens/create має actie=onbekend (не запам’ятовується на 12 год)');
      check(beschr.bekend === true && beschr.uk.includes('PAT') && beschr.nl.includes('PAT'),
        'Зауваження 3: вікно підтвердження має явний двомовний опис uk+nl для PAT tokens/create');
    }

    // ---------------- Зауваження 4: Реальний maakKluisReservekopie + vault/:id/delete без стаба ----------------
    {
      const tmp = mkdtempSync(path.join(tmpdir(), 'sast16-kluis-'));
      const pubFile = path.join(tmp, 'ontvanger.age.pub');
      const backupDir = path.join(tmp, 'backups');
      writeFileSync(pubFile, VERWACHTE_AGE_ONTVANGER + '\n', 'utf8');
      const prevPub = process.env.KLUIS_BACKUP_AGE_PUB_FILE;
      const prevDir = process.env.KLUIS_PREBACKUP_DIR;
      const prevOwner = process.env.OWNER_EMAIL;
      const prevVaultKey = process.env.OWNER_VAULT_ENCRYPTION_KEY_V1;
      process.env.KLUIS_BACKUP_AGE_PUB_FILE = pubFile;
      process.env.KLUIS_PREBACKUP_DIR = backupDir;
      process.env.OWNER_EMAIL = 'owner@tarasevych.com';
      process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = 'a'.repeat(64);

      const origGet = db.get;
      const origDel = db.delete;
      const origList = db.list;
      const origUpd = db.update;
      const origConnect = pg.Pool.prototype.connect;
      try {
        const envl = encryptValue('geheim-test-waarde', 'a'.repeat(64), 'u-own', 'TEST_SLEUTEL');
        // 4a: прямий виклик РЕАЛЬНОГО maakKluisReservekopie з plaintext: null
        const prevPoolQ = pg.Pool.prototype.query;
        (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
          if (typeof sql === 'string' && sql.includes('app.audit_toevoegen')) {
            return { rows: [{ id: 'audit-1', seq: 1, hash: 'h1' }], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        };
        const directRes = await maakKluisReservekopie({
          ownerUserId: 'u-own',
          actorUserId: 'u-own',
          actorEmail: 'owner@tarasevych.com',
          clusterKey: 'test-cluster',
          reason: 'delete',
          records: [{
            id: 'v-1',
            keyName: 'TEST_SLEUTEL',
            purpose: 'custom',
            plaintext: null,
            decryptError: false,
            envelope: { ...envl, keySource: 'env' },
          }],
        });
        check(directRes.ok === true && existsSync(directRes.backupPath), 'Зауваження 4: реальний maakKluisReservekopie приймає plaintext:null і створює .json.age');
        pg.Pool.prototype.query = prevPoolQ;
        if (directRes.ok) {
          const rawAge = readFileSync(directRes.backupPath, 'utf8');
          check(rawAge.startsWith('age-encryption.org/v1') && !rawAge.includes('geheim-test-waarde'),
            'Зауваження 4: файл бекапу є справжнім шифротекстом age без відкритого тексту');
        }

        // 4b: реальний маршрут POST /api/owner/api-platform/vault/:id/delete (maakKluisReservekopie — 100% реальний!)
        const nuStep = Date.now();
        (db as unknown as Record<string, unknown>).get = async () => ([{
          id: 'v-1',
          ownerUserId: 'u-own',
          keyName: 'TEST_SLEUTEL',
          purpose: 'custom',
          usedBy: 'custom',
          ...envl,
          keySource: 'env',
          createdAt: nuStep - 1000,
          updatedAt: nuStep,
        }]);
        (db as unknown as Record<string, unknown>).list = async (tbl: string) => {
          if (tbl === 'owner_step_up_v1') {
            return {
              items: [{
                id: 'stap-op:u-own',
                userId: 'u-own',
                sessies: { 's-1': nuStep },
                sterkSessies: { 's-1': nuStep },
                passkeySessies: { 's-1': nuStep },
                methodes: { 's-1': 'passkey' },
              }],
            };
          }
          return { items: [] };
        };
        (db as unknown as Record<string, unknown>).update = async () => [true];
        (db as unknown as Record<string, unknown>).delete = async () => 1;
        (pg.Pool.prototype as unknown as Record<string, unknown>).connect = async () => ({
          query: async () => ({ rows: [], rowCount: 0 }),
          release: () => undefined,
        });
        (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
          if (sql.includes('SELECT data FROM app.records')) {
            return {
              rows: [{
                data: {
                  userId: 'u-own',
                  sessies: { 's-1': nuStep },
                  sterkSessies: { 's-1': nuStep },
                  passkeySessies: { 's-1': nuStep },
                  methodes: { 's-1': 'passkey' },
                },
              }],
              rowCount: 1,
            };
          }
          if (sql.includes('app.audit_toevoegen')) {
            return { rows: [{ id: 'audit-1', seq: 1, hash: 'h1' }], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        };

        const vRoutes = createApiPlatformVaultRoutes({
          requireSession: async () => ({
            user: { id: 'u-own', email: 'owner@tarasevych.com', role: 'owner', status: 'approved' },
            service: 'admin',
            session: { id: 's-1', userId: 'u-own', createdAt: Date.now(), authenticatedAt: Date.now(), authMethod: 'passkey' },
          }),
          respond: (data, status = 200) => ({ statusCode: status, headers: {}, body: JSON.stringify(data) }),
          fail: (msg, status = 400) => ({ statusCode: status, headers: {}, body: JSON.stringify({ ok: false, error: msg }) }),
          audit: async () => undefined,
          body: (b) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}),
        });
        const delRes = await vRoutes['POST /api/owner/api-platform/vault/:id/delete'][0]({
          event: { headers: { host: 'admin.tarasevych.com' } },
          params: { id: 'v-1' },
          body: {},
        });
        const delBody = JSON.parse(delRes.body) as Record<string, unknown>;
        check(delRes.statusCode === 200 && delBody.ok === true && delBody.deletedId === 'v-1' && !('backupPath' in delBody),
          'Зауваження 4: vault/:id/delete повертає 200 без backupPath і не падає з 500 KLUIS_BACKUP_MISLUKT');
      } finally {
        (db as unknown as Record<string, unknown>).get = origGet;
        (db as unknown as Record<string, unknown>).delete = origDel;
        (db as unknown as Record<string, unknown>).list = origList;
        (db as unknown as Record<string, unknown>).update = origUpd;
        pg.Pool.prototype.connect = origConnect;
        if (prevPub === undefined) delete process.env.KLUIS_BACKUP_AGE_PUB_FILE; else process.env.KLUIS_BACKUP_AGE_PUB_FILE = prevPub;
        if (prevDir === undefined) delete process.env.KLUIS_PREBACKUP_DIR; else process.env.KLUIS_PREBACKUP_DIR = prevDir;
        if (prevOwner === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prevOwner;
        if (prevVaultKey === undefined) delete process.env.OWNER_VAULT_ENCRYPTION_KEY_V1; else process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = prevVaultKey;
        rmSync(tmp, { recursive: true, force: true });
      }
    }

    // ---------------- Зауваження 5: impersonatie-routes передає tab(b); жертва має доступ без техпрофілю ----------------
    {
      const sessieId = '22222222-2222-4222-8222-222222222222';
      const tab = 'b'.repeat(48);
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes('FROM app.impersonatie_sessies')) {
          return {
            rows: [{
              id: sessieId,
              beheerder_id: 'u-ex-admin',
              doel_id: 'u-victim',
              beheerder_tab: createHash('sha256').update(tab).digest('hex'),
              status: 'beeindigd',
              eind_op: new Date(Date.now() - 1000).toISOString(),
            }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      };

      const routesVictim = impersonatieRoutes(
        async () => ({ user: { id: 'u-victim', email: 'v@test.be', role: 'user', status: 'approved' }, service: 'hub' }),
        { meld: async () => undefined },
      );
      const rVictim = await routesVictim['POST /api/impersonatie/journaal'][0]({
        event: {},
        body: { id: sessieId, tabContext: '' },
      } as never);
      check(rVictim.statusCode === 200, 'Зауваження 5: POST /api/impersonatie/journaal дає жертві (doel_id===u.id) доступ без техпрофілю');

      const routesExAdmin = impersonatieRoutes(
        async () => ({ user: { id: 'u-ex-admin', email: 'ex@test.be', role: 'user', status: 'approved' }, service: 'hub' }),
        { meld: async () => undefined },
      );
      const rExAdmin = await routesExAdmin['POST /api/impersonatie/journaal'][0]({
        event: {},
        body: { id: sessieId, tabContext: tab },
      } as never);
      check(rExAdmin.statusCode === 403, 'Зауваження 5: POST /api/impersonatie/journaal блокує колишнього адміна без техпрофілю');
    }

    // ---------------- Зауваження 6: Handoff retiredAt, stand.updatedAt, Max-Age clamping ----------------
    {
      const store = new Map<string, Array<Record<string, unknown>>>();
      const origAdd = db.add, origTakeOne = db.takeOne, origGet = db.get, origList = db.list;
      let seq = 1;
      (db as unknown as Record<string, unknown>).add = async (tbl: string, items: Array<Record<string, unknown>>) => {
        const list = store.get(tbl) || [];
        const ids: string[] = [];
        for (const it of items) { const id = `${tbl}-${seq++}`; list.push({ id, ...it }); ids.push(id); }
        store.set(tbl, list);
        return ids;
      };
      (db as unknown as Record<string, unknown>).takeOne = async (tbl: string, filter: Record<string, unknown>) => {
        const list = store.get(tbl) || [];
        const idx = list.findIndex((r) => Object.entries(filter).every(([k, v]) => r[k] === v));
        if (idx < 0) return null;
        return list.splice(idx, 1)[0];
      };
      (db as unknown as Record<string, unknown>).get = async (tbl: string, ids: string[]) => {
        const list = store.get(tbl) || [];
        return ids.map((id) => list.find((r) => r.id === id)).filter(Boolean);
      };
      (db as unknown as Record<string, unknown>).list = async (tbl: string) => ({ items: store.get(tbl) || [] });

      try {
        const now = Date.now();
        let currentAuth: Record<string, unknown> = {
          user: { id: 'u-h', status: 'approved' },
          session: { grantId: 'g1', authenticatedAt: now - 10_000, absoluteExpiresAt: now + 300_000, authMethod: 'passkey' },
        };
        const hRoutes = createOwnerHandoffRoutes({
          requireSession: async () => currentAuth as never,
          respond: (d, s = 200) => ({ statusCode: s, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }),
          fail: (m, s = 400) => ({ statusCode: s, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: m }) }),
          audit: async () => undefined,
          body: (b) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}),
        });

        const maakEnWissel = async (userRecord: Record<string, unknown>, revStand: Array<Record<string, unknown>> = []) => {
          store.set('users', [userRecord]);
          store.set('owner_revocation_state_v1', revStand);
          currentAuth = {
            user: { id: 'u-h', status: 'approved' },
            session: { grantId: 'g1', authenticatedAt: now - 10_000, absoluteExpiresAt: now + 300_000, authMethod: 'passkey' },
          };
          const cr = await hRoutes['POST /api/owner/session/handoff/create'][0]({ event: { headers: { host: 'id.tarasevych.com' } }, body: { target: 'hub' } });
          const code = new URL(JSON.parse(cr.body).url).searchParams.get('handoff') || '';
          const ck = String(cr.headers['Set-Cookie'] || '').split(';')[0];
          currentAuth = { errorCode: 'NO_SESSION' };
          return hRoutes['POST /api/owner/session/handoff/redeem'][0]({ event: { headers: { host: 'hub.tarasevych.com', cookie: ck } }, body: { code } });
        };

        // 6a: retiredAt > 0 -> 401
        const rRetired = await maakEnWissel({ id: 'u-h', email: 'h@t.be', role: 'user', status: 'approved', retiredAt: now - 100 });
        check(rRetired.statusCode === 401, 'Зауваження 6: retiredAt > 0 відхиляється 401');

        // 6b: stand.updatedAt >= handoff.createdAt -> 401
        const rRevoked = await maakEnWissel({ id: 'u-h', email: 'h@t.be', role: 'user', status: 'approved' }, [{ userId: 'u-h', epoch: 5, updatedAt: Date.now() + 5000 }]);
        check(rRevoked.statusCode === 401, 'Зауваження 6: відкликання (stand.updatedAt >= createdAt) відхиляється 401');

        // 6c: Max-Age обмежено залишком (~300s, не 30 днів)
        const rClamped = await maakEnWissel({ id: 'u-h', email: 'h@t.be', role: 'user', status: 'approved' });
        const maxAge = Number(/Max-Age=(\d+)/.exec(String(rClamped.headers['Set-Cookie'] || ''))?.[1] || 0);
        check(rClamped.statusCode === 200 && maxAge > 250 && maxAge <= 305, `Зауваження 6: cookie Max-Age=${maxAge}s обмежено залишком absoluteExpiresAt-now`);
      } finally {
        (db as unknown as Record<string, unknown>).add = origAdd;
        (db as unknown as Record<string, unknown>).takeOne = origTakeOne;
        (db as unknown as Record<string, unknown>).get = origGet;
        (db as unknown as Record<string, unknown>).list = origList;
      }
    }

    // ---------------- Зауваження 7: очищення aanmeld_tg_replay_v1 і атомарний db.takeOne у stateVerbruiken ----------------
    {
      const seenSql: string[] = [];
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        seenSql.push(sql);
        if (sql.includes('INSERT INTO app.records')) return { rows: [{ id: 'tg-replay:x' }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      };
      await neemTelegramHashIn('hash-cleanup-test', 1_700_000_000_000);
      check(seenSql.some((s) => s.includes("DELETE FROM app.records WHERE tbl = 'aanmeld_tg_replay_v1'") && s.includes("verlooptOp")),
        'Зауваження 7: neemTelegramHashIn виконує DELETE прострочених записів aanmeld_tg_replay_v1');

      const origTakeOne = db.takeOne;
      let takeOneCalls = 0;
      const stateVal = 'atomic-gh-state';
      const stateH = createHash('sha256').update(stateVal).digest('hex');
      let present = true;
      (db as unknown as Record<string, unknown>).takeOne = async (_tbl: string, filter: Record<string, unknown>) => {
        takeOneCalls += 1;
        if (present && filter.stateHash === stateH) {
          present = false;
          return { stateHash: stateH, userId: 'u-1', sessieHash: 's', host: 'hub.tarasevych.com', ruimte: 'prive', clientId: 'c', scopeGevraagd: 'repo', verifierZegel: '', aangemaaktOp: Date.now(), verlooptOp: Date.now() + 60_000 };
        }
        return null;
      };
      try {
        const [r1, r2] = await Promise.all([stateVerbruiken(stateVal), stateVerbruiken(stateVal)]);
        check(takeOneCalls === 2 && Boolean(r1) && r2 === null, 'Зауваження 7: stateVerbruiken використовує атомарний db.takeOne (лише 1 із 2 паралельних викликів перемагає)');
      } finally {
        (db as unknown as Record<string, unknown>).takeOne = origTakeOne;
      }
    }

    // ---------------- Раунд 2: критичний баг isTrustedProxyIp ----------------
    {
      const prevTrust = process.env.TRUSTED_PROXY_IPS;
      try {
        // Порожній префікс "172.18.0.0/", /0 "0.0.0.0/0", зайві сегменти "172.18.0.0/16/abc" НЕ дають довіри
        process.env.TRUSTED_PROXY_IPS = '172.18.0.0/,0.0.0.0/0,172.18.0.0/16/abc';
        check(
          isTrustedProxyIp('203.0.113.50') === false && isTrustedProxyIp('172.18.0.5') === false && isTrustedProxyIp('10.0.0.1') === false,
          'Раунд 2 (критичний): "172.18.0.0/", "0.0.0.0/0" і "172.18.0.0/16/abc" НЕ дають довіри',
        );

        // Симетрична нормалізація ::ffff: з обох боків
        process.env.TRUSTED_PROXY_IPS = '::ffff:172.18.0.2,::ffff:10.20.0.0/16';
        check(
          isTrustedProxyIp('172.18.0.2') === true &&
          isTrustedProxyIp('::ffff:172.18.0.2') === true &&
          isTrustedProxyIp('10.20.5.9') === true &&
          isTrustedProxyIp('::ffff:10.20.5.9') === true &&
          isTrustedProxyIp('172.18.0.3') === false,
          'Раунд 2 (критичний): ::ffff:172.18.0.2 та ::ffff:10.20.0.0/16 працюють симетрично для IPv4 і IPv4-mapped IPv6',
        );
      } finally {
        if (prevTrust === undefined) delete process.env.TRUSTED_PROXY_IPS; else process.env.TRUSTED_PROXY_IPS = prevTrust;
      }
    }

    // ---------------- Раунд 2 (#3.4): CODEWOORD_PEPER з пробілами на краях (.trim() узгоджено) ----------------
    {
      const prevPeper = process.env.CODEWOORD_PEPER;
      let storedRow: Record<string, unknown> | null = null;
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string, params: unknown[] = []) => {
        if (sql.includes('INSERT INTO app.records')) {
          storedRow = JSON.parse(String(params[2])) as Record<string, unknown>;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('SELECT data FROM app.records') || (sql.includes('UPDATE app.records') && sql.includes('RETURNING data'))) {
          return { rows: storedRow ? [{ data: storedRow }] : [], rowCount: storedRow ? 1 : 0 };
        }
        return { rows: [], rowCount: 0 };
      };
      try {
        process.env.CODEWOORD_PEPER = '   peper-trim-test-999   ';
        const setRes = await codewoordZetten('u-trim', 'МоєДовгеСлово2026!', 'trim@example.com');
        // Перевіряємо з чистим (без пробілів) CODEWOORD_PEPER — має збігтися, бо обидва використовують .trim()
        process.env.CODEWOORD_PEPER = 'peper-trim-test-999';
        const okTrim = await codewoordControleren('u-trim', 'МоєДовгеСлово2026!');
        check(setRes === 'OK' && okTrim.ok === true, 'Раунд 2 (#3.4): CODEWOORD_PEPER з пробілами на краях узгоджено обрізається через .trim()');
      } finally {
        if (prevPeper === undefined) delete process.env.CODEWOORD_PEPER; else process.env.CODEWOORD_PEPER = prevPeper;
      }
    }

    // ---------------- Раунд 2 (#3.5): codewoordLoginVastleggen атомарно чистить прострочені та обмежує до 40 ----------------
    {
      let capturedSql = '';
      let capturedParams: unknown[] = [];
      // Симуляція JSONB loginSessies із 45 свіжими + 2 простроченими записами
      const nu = Date.now();
      const fakeSessies: Record<string, number> = {
        'old-expired-1': nu - CODEWOORD_LOGIN_MS - 10_000,
        'old-expired-2': nu - CODEWOORD_LOGIN_MS - 50_000,
      };
      for (let i = 1; i <= 45; i++) {
        fakeSessies[`sess-${i}`] = nu - (50 - i) * 1000;
      }
      let resultSessies: Record<string, number> = {};
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string, params: unknown[] = []) => {
        capturedSql = sql;
        capturedParams = params;
        // Виконуємо точну семантику SQL-запиту над fakeSessies
        const patch = JSON.parse(String(params[2])) as Record<string, number>;
        const grens = Number(params[4]);
        const merged = { ...fakeSessies, ...patch };
        const kept = Object.entries(merged)
          .filter(([, ts]) => Number.isFinite(ts) && ts > grens)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 40);
        resultSessies = Object.fromEntries(kept);
        return { rows: [], rowCount: 1 };
      };
      await codewoordLoginVastleggen('u-cap', 'sess-new-1');
      check(
        capturedSql.includes('jsonb_each_text') &&
        capturedSql.includes('jsonb_object_agg') &&
        capturedSql.includes('LIMIT 40') &&
        capturedSql.includes('$5::bigint') &&
        typeof capturedParams[4] === 'number' &&
        Object.keys(resultSessies).length === 40 &&
        !('old-expired-1' in resultSessies) &&
        !('old-expired-2' in resultSessies) &&
        'sess-new-1' in resultSessies,
        'Раунд 2 (#3.5): codewoordLoginVastleggen в одному атомарному UPDATE чистить прострочені (>30 діб) та обмежує loginSessies до 40 записів',
      );
    }

    // ---------------- Раунд 2 (#3.6): рівно 1 виклик koppelingVoorProfielBewaren для actie=nieuw + github + aanmelden-en-code ----------------
    {
      let koppelingWrites = 0;
      const { createCipheriv } = await import('node:crypto');
      const { externKeuzeSleutel } = await import('../../backend/aanmelden-methoden');
      const sleutel = externKeuzeSleutel();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', sleutel, iv);
      cipher.setAAD(Buffer.from('aanmelden-extern-keuze-v1', 'utf8'));
      const pakketObj = {
        aanbieder: 'github',
        bereik: 'aanmelden-en-code',
        uit: {
          subject: 'gh-sub-999',
          email: 'new-gh@example.com',
          emailVerified: true,
          naam: 'Новий Гітхаб',
          label: 'newgh',
          accessToken: 'gho_fake_test_token_123',
        },
        gebonden: [],
      };
      const enc = Buffer.concat([cipher.update(JSON.stringify(pakketObj), 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      const payloadStr = `${iv.toString('base64url')}.${enc.toString('base64url')}.${tag.toString('base64url')}`;
      let keuzeRow: { aanbieder: string; transactieId: string; pakket: string } | null = {
        aanbieder: 'github',
        transactieId: 'tx-r2-1',
        pakket: payloadStr,
      };

      const origList = db.list;
      const origAdd = db.add;
      const origUpdate = db.update;
      (db as unknown as Record<string, unknown>).list = async () => ({ items: [] });
      (db as unknown as Record<string, unknown>).add = async (tbl: string) => {
        if (tbl === 'aanmeld_koppelingen_v1') koppelingWrites += 1;
        return [{ id: 'kop-1' }];
      };
      (db as unknown as Record<string, unknown>).update = async (tbl: string) => {
        if (tbl === 'aanmeld_koppelingen_v1') koppelingWrites += 1;
        return [true];
      };
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes("data->>'keuzeHash'") && sql.includes('SELECT data FROM app.records')) {
          return { rows: keuzeRow ? [{ data: keuzeRow }] : [], rowCount: keuzeRow ? 1 : 0 };
        }
        if (sql.includes("data->>'keuzeHash'") && sql.includes('UPDATE app.records')) {
          const r = keuzeRow;
          keuzeRow = null;
          return { rows: r ? [{ data: r }] : [], rowCount: r ? 1 : 0 };
        }
        return { rows: [], rowCount: 0 };
      };
      try {
        const mRoutes = aanmeldMethodenRoutes({
          vlagPubliek: async () => true,
          vlagAan: async () => true,
          start: async () => ({ transactieId: 'tx-r2-1', setCookie: '' }),
          bindingKlopt: async () => true,
          voltooien: async () => ({ antwoord: { statusCode: 200, headers: {}, body: JSON.stringify({ ok: true }) }, sessieId: 's-r2-1' }),
          nieuwExternProfiel: async () => ({ userId: 'u-new-gh', status: 'approved' }),
        });
        const res = await mRoutes['POST /api/aanmelden/extern/voltooien'][0]({
          event: { headers: {}, requestContext: { http: { sourceIp: '198.51.100.77' } } },
          body: { id: 'keuze-r2-1', actie: 'nieuw' },
        } as unknown as Parameters<typeof mRoutes['POST /api/aanmelden/extern/voltooien'][0]>[0]);
        check(
          res.statusCode === 200 && koppelingWrites === 1,
          `Раунд 2 (#3.6): actie=nieuw + github + aanmelden-en-code + approved викликає koppelingVoorProfielBewaren рівно 1 раз (факт=${koppelingWrites})`,
        );
      } finally {
        (db as unknown as Record<string, unknown>).list = origList;
        (db as unknown as Record<string, unknown>).add = origAdd;
        (db as unknown as Record<string, unknown>).update = origUpdate;
      }
    }

    // ---------------- Раунд 2 (#3.7): /vnext/aanbieders/:id/beleid вимагає isOwnerEmail ----------------
    {
      const prevOwnerEmail = process.env.OWNER_EMAIL;
      process.env.OWNER_EMAIL = 'echte-eigenaar@tarasevych.com';
      try {
        const kRoutes = aanmeldKoppelRoutes(
          async () => ({
            user: { id: 'u-fake-owner', email: 'ander@example.com', role: 'owner', status: 'approved' },
            service: 'admin',
          }),
          { stepUp: async () => null },
        );
        const beleidRes = await kRoutes['POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid'][0]({
          event: { headers: { host: 'admin.tarasevych.com' } },
          params: { id: 'github' },
          body: { voorGebruikers: true },
        } as unknown as Parameters<typeof kRoutes['POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid'][0]>[0]);
        const beleidBody = JSON.parse(beleidRes.body) as { error?: string };
        check(
          beleidRes.statusCode === 403 && beleidBody.error === 'ALLEEN_EIGENAAR',
          'Раунд 2 (#3.7): /vnext/aanbieders/:id/beleid відхиляє 403 ALLEEN_EIGENAAR для role=owner із чужою поштою',
        );
      } finally {
        if (prevOwnerEmail === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prevOwnerEmail;
      }
    }

    // ---------------- Раунд 2 (#3.8): eigenaar-sessie-overdracht reused:true фільтрує existing.user через publicUser allowlist ----------------
    {
      const origTakeOne = db.takeOne;
      const code = 'handoff-reused-code-123';
      const codeHash = createHash('sha256').update(code).digest('hex');
      const { handoffBindingVoorAanmaken } = await import('../../backend/overdracht-binding');
      const bindInfo = handoffBindingVoorAanmaken({ headers: {} });
      const bindingHash = bindInfo.bindingHash;
      const bindCookie = String(bindInfo.setCookie || '').split(';')[0];
      (db as unknown as Record<string, unknown>).takeOne = async () => ({
        id: 'hf-1',
        codeHash,
        userId: 'u-reused',
        service: 'hub',
        expiresAt: Date.now() + 60_000,
        bindingHash,
      });
      try {
        const hRoutes = createOwnerHandoffRoutes({
          requireSession: async () => ({
            user: {
              id: 'u-reused',
              email: 'reused@tarasevych.com',
              name: 'Павло',
              role: 'owner',
              status: 'approved',
              passwordHash: 'SECRET_HASH_MUST_NOT_LEAK',
              totpSecret: 'SECRET_TOTP_MUST_NOT_LEAK',
              recoveryCodes: ['code1', 'code2'],
            } as unknown as { id: string; email?: string; name?: string; role?: string; status: string },
          }),
          respond: (data, status = 200) => ({ statusCode: status, headers: {}, body: JSON.stringify(data) }),
          fail: (msg, status = 400) => ({ statusCode: status, headers: {}, body: JSON.stringify({ ok: false, error: msg }) }),
          audit: async () => undefined,
          body: (b) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}),
        });
        const rRes = await hRoutes['POST /api/owner/session/handoff/redeem'][0]({
          event: { headers: { host: 'hub.tarasevych.com', cookie: bindCookie } },
          body: { code },
        });
        const rBody = JSON.parse(rRes.body) as { ok?: boolean; reused?: boolean; user?: Record<string, unknown> };
        const userKeys = Object.keys(rBody.user || {}).sort().join(',');
        check(
          rRes.statusCode === 200 &&
          rBody.reused === true &&
          userKeys === 'email,id,name,role,status' &&
          !('passwordHash' in (rBody.user || {})) &&
          !('totpSecret' in (rBody.user || {})) &&
          !('recoveryCodes' in (rBody.user || {})),
          `Раунд 2 (#3.8): handoff reused:true повертає лише allowlist-поля (факт: ${userKeys}) без чутливих полів`,
        );
      } finally {
        (db as unknown as Record<string, unknown>).takeOne = origTakeOne;
      }
    }
  } finally {
    pg.Pool.prototype.query = origQuery;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prevDbUrl;
  }

  console.log(`Аудитор-підсумок: ${fouten === 0 ? 'УСІ ПРОЙДЕНО' : `${fouten} помилок`}`);
  return fouten === 0 ? 0 : 1;
}
