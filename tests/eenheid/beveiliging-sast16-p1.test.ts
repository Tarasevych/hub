// Тести безпеки SAST-16 (група P1: #5, #6, #7, #8).
import pg from 'pg';
import { createHash } from 'node:crypto';
import { db } from '../../server/platform';
import { codewoordLoginVastleggen, codewoordRoutes, codewoordZetten } from '../../backend/codewoord';
import { createApiPlatformRoutes, apiPlatformLiveTokenCount, apiPlatformTokensForOwner } from '../../backend/api-platform-tokens';
import { apiPlatformVaultCount, apiPlatformVaultItems } from '../../backend/api-platform-kluis';
import { band, sessieJournaal } from '../../backend/impersonatie';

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
    // ---------------- #5: codewoord (approved check, loginSessies reset, atomic jsonb_set, production peper) ----------------
    {
      const queries: Array<{ sql: string; params: unknown[] }> = [];
      let opgeslagen: Record<string, unknown> | null = null;
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });
        if (sql.includes('SELECT data FROM app.records')) {
          return { rows: opgeslagen ? [{ data: opgeslagen }] : [], rowCount: opgeslagen ? 1 : 0 };
        }
        if (sql.includes('INSERT INTO app.records')) {
          opgeslagen = JSON.parse(String(params[2])) as Record<string, unknown>;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('UPDATE app.records')) {
          return { rows: opgeslagen ? [{ data: opgeslagen }] : [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      };

      // #5a: POST /api/owner/session/codewoord відхиляє несхвалений акаунт
      const routes = codewoordRoutes({
        requireSession: async () => ({ user: { id: 'u-pending', email: 'p@test.be', status: 'pending' } }),
        fail: (code, status) => ({ statusCode: status, headers: {}, body: JSON.stringify({ error: code }) }),
        ok: (data) => ({ statusCode: 200, headers: {}, body: JSON.stringify(data) }),
        body: (b) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}),
        stepUp: async () => null,
      });
      const resPending = await routes['POST /api/owner/session/codewoord'][0]({ event: {}, body: { woord: 'МоєДовгеСлово2026!' } } as never);
      check(resPending.statusCode === 403 && resPending.body.includes('ACCOUNT_NOT_APPROVED'), '#5 pending-акаунт не може викликати POST /api/owner/session/codewoord');

      // #5b: CODEWOORD_PEPER обов'язковий у production
      const prevNodeEnv = process.env.NODE_ENV;
      const prevPeper = process.env.CODEWOORD_PEPER;
      process.env.NODE_ENV = 'production';
      delete process.env.CODEWOORD_PEPER;
      process.env.CODEWOORD_PEPER_VEREIST = '1';
      let peperFout = '';
      try {
        await codewoordZetten('u-1', 'МоєДовгеСлово2026!', 'u@test.be');
      } catch (e) {
        peperFout = (e as Error).message;
      }
      delete process.env.CODEWOORD_PEPER_VEREIST;
      process.env.NODE_ENV = prevNodeEnv;
      if (prevPeper === undefined) delete process.env.CODEWOORD_PEPER; else process.env.CODEWOORD_PEPER = prevPeper;
      check(peperFout === 'CODEWOORD_PEPER_ONTBREEKT', '#5 у строгому режимі CODEWOORD_PEPER_VEREIST=1 без перцю викидається помилка');

      // #5c: codewoordZetten скидає старі loginSessies (порожній об'єкт {})
      process.env.CODEWOORD_PEPER = 'test-peper';
      opgeslagen = null;
      const zetOk = await codewoordZetten('u-1', 'МоєДовгеСлово2026!', 'u@test.be');
      check(zetOk === 'OK' && opgeslagen !== null, '#5 перше встановлення кодового слова успішне');
      (opgeslagen as Record<string, unknown>).loginSessies = { 'oude-sessie-1': Date.now() };
      const wijzigOk = await codewoordZetten('u-1', 'НовеСильнеСлово2027!', 'u@test.be', 'МоєДовгеСлово2026!');
      check(wijzigOk === 'OK', '#5 зміна кодового слова успішна');
      const ls = (opgeslagen as Record<string, unknown>).loginSessies as Record<string, unknown>;
      check(ls && Object.keys(ls).length === 0, '#5 зміна кодового слова скидає попередні loginSessies');

      // #5d: codewoordLoginVastleggen робить атомарний UPDATE без попереднього SELECT
      queries.length = 0;
      await codewoordLoginVastleggen('u-1', 'sessie-A', 'sessie-B');
      check(
        queries.length === 1 &&
          queries[0].sql.includes("COALESCE(data->'loginSessies', '{}'::jsonb) || $3::jsonb") &&
          queries[0].sql.includes("COALESCE(data->>'hash', '') <> ''"),
        '#5 codewoordLoginVastleggen виконує атомарний jsonb_set з об’єднанням ||',
      );
      if (prevPeper === undefined) delete process.env.CODEWOORD_PEPER; else process.env.CODEWOORD_PEPER = prevPeper;
    }

    // ---------------- #6: PAT tokens/create вимагає step-up (gevoelig) ----------------
    {
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes('COUNT(*)')) return { rows: [{ cnt: 0 }], rowCount: 1 };
        // Порожня таблиця підтверджень step-up -> gevoelig має відмовити
        return { rows: [], rowCount: 0 };
      };
      const prevOwner = process.env.OWNER_EMAIL;
      const origList = db.list;
      const origConnect = pg.Pool.prototype.connect;
      process.env.OWNER_EMAIL = 'owner@tarasevych.com';
      (db as unknown as Record<string, unknown>).list = async () => ({ items: [] });
      (pg.Pool.prototype as unknown as Record<string, unknown>).connect = async () => ({
        query: async () => ({ rows: [], rowCount: 0 }),
        release: () => undefined,
      });
      try {
        const routes = createApiPlatformRoutes({
          requireSession: async () => ({
            user: { id: 'u-owner', email: 'owner@tarasevych.com', role: 'owner', status: 'approved' },
            service: 'api',
            session: { id: 's-1', authenticatedAt: Date.now() - 3600_000, authMethod: 'google' },
          }),
          respond: (data, status = 200) => ({ statusCode: status, headers: {}, body: JSON.stringify(data) }),
          fail: (msg, status = 400) => ({ statusCode: status, headers: {}, body: JSON.stringify({ error: msg }) }),
          audit: async () => undefined,
          body: (b) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}),
        });
        const res = await routes['POST /api/owner/api-platform/tokens/create'][0]({
          event: {},
          body: { label: 'Атака без step-up', scopes: ['identity.me.read'] },
        });
        check(res.statusCode === 403 && res.body.includes('STEP_UP'), '#6 створення PAT без свіжого step-up блокується 403 із кодом STEP_UP_* (а не API_RECHT_VEREIST)');
      } finally {
        (db as unknown as Record<string, unknown>).list = origList;
        pg.Pool.prototype.connect = origConnect;
        if (prevOwner === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prevOwner;
      }
    }

    // ---------------- #7: impersonatie — sessieJournaal вимагає vereisTech; lopend перевіряє статус цілі ----------------
    {
      const sessieId = '11111111-1111-4111-8111-111111111111';
      const tab = 'a'.repeat(48);
      const tabH = createHash('sha256').update(tab).digest('hex');

      // #7a: колишній адміністратор без активного техпрофілю не може читати чужий журнал
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes('FROM app.impersonatie_sessies')) {
          return {
            rows: [{
              id: sessieId,
              beheerder_id: 'u-ex-admin',
              doel_id: 'u-slachtoffer',
              beheerder_tab: tabH,
              status: 'actief',
              eind_op: new Date(Date.now() + 600_000).toISOString(),
              doel_status: 'approved',
              doel_role: 'user',
              doel_deleted: 0,
            }],
            rowCount: 1,
          };
        }
        // Немає активного техпрофілю
        return { rows: [], rowCount: 0 };
      };

      let journaalFout = '';
      try {
        await sessieJournaal({ id: 'u-ex-admin', email: 'ex@test.be', role: 'user' }, sessieId, tab);
      } catch (e) {
        journaalFout = (e as { code?: string }).code || (e as Error).message;
      }
      check(Boolean(journaalFout), '#7 колишній адміністратор без техпрофілю отримує відмову в sessieJournaal');

      // Жертва (doel_id === u.id) все ще може переглядати власний журнал без техпрофілю
      const eigenJournaal = await sessieJournaal({ id: 'u-slachtoffer', email: 's@test.be', role: 'user' }, sessieId, '');
      check(eigenJournaal.sessie.id === sessieId, '#7 сам користувач (ціль) може переглядати свій журнал');

      // #7b: lopend блокує активну імперсонацію, якщо цільовий користувач став blocked або owner
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string) => {
        if (sql.includes('FROM app.impersonatie_sessies')) {
          return {
            rows: [{
              id: sessieId,
              beheerder_id: 'u-admin',
              doel_id: 'u-slachtoffer',
              beheerder_tab: tabH,
              status: 'actief',
              eind_op: new Date(Date.now() + 600_000).toISOString(),
              doel_status: 'blocked',
              doel_role: 'user',
              doel_email: 's@test.be',
              doel_deleted: 0,
            }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      };
      let lopendFout = '';
      try {
        await band({ id: 'u-admin', email: 'admin@test.be', role: 'admin' }, tab, sessieId);
      } catch (e) {
        lopendFout = (e as { code?: string }).code || (e as Error).message;
      }
      check(lopendFout === 'IMPERSONATIE_BEEINDIGD', '#7 lopend негайно зупиняє імперсонацію при блокуванні цілі');
    }

    // ---------------- #8: прямий SQL замість limit: 100 ----------------
    {
      const seenSql: string[] = [];
      (pg.Pool.prototype as unknown as Record<string, unknown>).query = async (sql: string, params: unknown[] = []) => {
        seenSql.push(`${sql} :: ${JSON.stringify(params)}`);
        if (sql.includes('COUNT(*)')) return { rows: [{ cnt: 121 }], rowCount: 1 };
        return { rows: [{ id: 'row-1', data: { ownerUserId: 'u-1', keyName: 'K1', updatedAt: 1, createdAt: 1, revokedAt: 0, expiresAt: Date.now() + 60_000 } }], rowCount: 1 };
      };

      const vCount = await apiPlatformVaultCount('u-1');
      check(vCount === 121, '#8 apiPlatformVaultCount рахує прямим SQL COUNT(*) > 100');
      const vItems = await apiPlatformVaultItems('u-1');
      check(vItems.length === 1 && seenSql.some((s) => s.includes('LIMIT $3') && s.includes('170')), '#8 apiPlatformVaultItems використовує SQL LIMIT MAX_ITEMS+50');
      const tItems = await apiPlatformTokensForOwner('u-1');
      check(tItems.length === 1 && seenSql.some((s) => s.includes('revokedAt') && s.includes('LIMIT 500')), '#8 apiPlatformTokensForOwner сортує активні спочатку з LIMIT 500');
      const tCount = await apiPlatformLiveTokenCount('u-1');
      check(tCount === 121 && seenSql.some((s) => s.includes('COUNT(*)') && s.includes('expiresAt')), '#8 apiPlatformLiveTokenCount рахує активні токени прямим SQL COUNT(*)');
    }
  } finally {
    pg.Pool.prototype.query = origQuery;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prevDbUrl;
  }

  console.log(`P1 підсумок: ${fouten === 0 ? 'УСІ ПРОЙДЕНО' : `${fouten} помилок`}`);
  return fouten === 0 ? 0 : 1;
}
