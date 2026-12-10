// TERMIJN-001 (10.12.2026, besluit van de eigenaar t525u / t527u / t528u) — elke gekozen termijn werkt van begin tot eind, zonder
// verborgen grens. Tegen een echte Postgres:
//   A. AI-toestemmingen (app.ai_grants) van een apparaat-agent: voor 1 / 7 / 30 / 90 dagen en «Завжди» → de agent mag tot vlak vóór
//      het einde, en precies daarna niet meer; «Завжди» = expires_at NULL, ook na 10 jaar geldig; het agenttoken volgt de toestemming.
//   B. MCP-verbinding (app.mcp_oauth_tokens, /mcp) per gekozen duur: de AI verbindt (ping), het toegangstoken werkt tot het einde en
//      daarna niet; vernieuwen kan binnen het venster en niet erna; «Безстроково» = geen einde, vernieuwen blijft na 20 jaar werken.
//   C. «Стоп» (blockUser) trekt alles meteen in, ook wat zonder einde is.
//   D. Agenttoken tvh_ (backend/mcp-console.ts): elke termijn precies, «Завжди» = expires_at NULL.
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { checker } from './hulp/nep-google';

const DAG_MIN = 1440;

export async function main(): Promise<number> {
  const { check, einde } = checker('termijnen-echt-20261210');
  if (!process.env.DATABASE_URL && !process.env.DATABASE_URL_SYSTEM) { console.log('OVERGESLAGEN: geen database'); return einde(); }
  const { closePool, getPool } = await import('../../server/platform/pg');
  const grants = await import('../../backend/ai-toestemmingen');
  const store = await import('../../backend/connectors-opslag');
  const { sha256, randomToken } = await import('../../backend/connectors-crypto');
  const c = await import('../../backend/mcp-connector');
  const { DUREN } = await import('../../shared/ai-verbinding');
  const { SITE_TERMIJNEN, SITE_TERMIJN_DAGEN } = await import('../../shared/termijnen');
  const sys = getPool('systeem');
  const U = 'termijn-' + randomBytes(6).toString('hex');
  const clients: string[] = [];
  await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [U, { email: U + '@test.invalid', role: 'member', status: 'approved', entitlements: ['api-platform'] }]);
  try {
    // ------------------------------------------------------------------------------------------------ A. ai_grants
    const token = randomToken(32);
    const agent = await store.createAgent(U, 'pc-test', 'windows', sha256(token), {});
    const agentRij = { id: agent.id, user_id: U };
    for (const t of SITE_TERMIJNEN) {
      await grants.revokeGrants(U, U, { agentId: agent.id, reason: 'test' }, { push: false });
      const uit = await grants.addGrants(U, U, [{ agentId: agent.id, capability: 'machine.read', termijn: t }], { steppedUp: false });
      const g = uit.grants[0];
      const ok = async () => (await grants.checkCommand(agentRij, 'fs.read', { path: 'C:/x' }, 'dispatch')).ok;
      if (t === 'altijd') {
        await sys.query("UPDATE app.ai_grants SET granted_at = now() - interval '10 years' WHERE id = $1", [g.id]);
        await sys.query("UPDATE app.agents SET created_at = now() - interval '10 years' WHERE id = $1", [agent.id]);
        const lijst = await grants.listGrants(U);
        const tok = (await sys.query('SELECT token_expires_at FROM app.agents WHERE id = $1', [agent.id])).rows[0]?.token_expires_at;
        check('A. «Завжди»: expires_at NULL, termijn altijd, na 10 jaar nog geldig; agenttoken zonder einde en de agent verbindt',
          g.expires_at === null && g.termijn === 'altijd' && await ok() && lijst.some((x) => x.id === g.id) && tok === null && !!(await store.findAgentByTokenHash(sha256(token))),
          String(g.expires_at) + ' ' + String(tok));
        continue;
      }
      const dagen = SITE_TERMIJN_DAGEN[t];
      const eind = new Date(g.expires_at as Date).getTime() - new Date(g.granted_at).getTime();
      const precies = Math.abs(eind - dagen * 86_400_000) < 5_000;
      // Tijd vooruit: tot 1 minuut vóór het einde, dan 1 minuut erna (granted_at en expires_at samen terug, zodat de CHECK's blijven gelden).
      await sys.query('UPDATE app.ai_grants SET granted_at = granted_at - make_interval(mins => $2), expires_at = expires_at - make_interval(mins => $2) WHERE id = $1', [g.id, dagen * DAG_MIN - 1]);
      const vlakVoor = await ok();
      await sys.query("UPDATE app.ai_grants SET granted_at = granted_at - interval '2 minutes', expires_at = expires_at - interval '2 minutes' WHERE id = $1", [g.id]);
      const vlakNa = await grants.checkCommand(agentRij, 'fs.read', { path: 'C:/x' }, 'dispatch');
      const tok = new Date((await sys.query('SELECT token_expires_at FROM app.agents WHERE id = $1', [agent.id])).rows[0]?.token_expires_at ?? 0).getTime();
      check('A. termijn ' + t + ': einde precies na ' + dagen + ' d; 1 min ervoor geldig, 1 min erna NO_GRANT; agenttoken niet korter dan de termijn',
        precies && vlakVoor && !vlakNa.ok && (vlakNa as { code: string }).code === 'NO_GRANT' && tok >= new Date(g.granted_at).getTime() + dagen * 86_400_000 - 60_000,
        JSON.stringify({ eind, vlakVoor, vlakNa }));
    }
    // zonder keuze → geweigerd (geen verborgen standaard)
    const zonder = await grants.addGrants(U, U, [{ agentId: agent.id, capability: 'machine.read' }], { steppedUp: false }).then(() => 'OK', (e) => e.message);
    check('A. zonder gekozen termijn: TERMIJN_KEUZE_NODIG (geen stille 30 dagen)', zonder === 'TERMIJN_KEUZE_NODIG', zonder);

    // ------------------------------------------------------------------------------------------------ B. MCP-verbindingen per duur
    const red = 'cursor://anysphere.cursor-mcp/oauth/callback';
    const body = (r: { body: string }) => (r.body ? JSON.parse(r.body) : null);
    const kop = (r: { headers: Record<string, string> }, n: string) => Object.entries(r.headers).find(([k]) => k.toLowerCase() === n)?.[1] ?? '';
    const reg = body(await c.registerClient(JSON.stringify({ client_name: 'Cursor', redirect_uris: [red] })));
    clients.push(reg.client_id);
    const ping = async (access: string) => (await c.rpcPost('Bearer ' + access, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }))).statusCode;
    {
      // Eén bron: de deur (los .mjs-bestand) moet precies dezelfde MCP-lijst hebben als shared/termijnen.ts.
      const { MCP_TERMIJNEN } = await import('../../shared/termijnen');
      const { readFileSync } = await import('node:fs');
      const deur = readFileSync(new URL('../../deploy/mcp/server.mjs', import.meta.url), 'utf8');
      const m = /const DUREN = Object\.freeze\(\{([^}]*)\}\)/.exec(deur);
      const kopie = m ? [...m[1].matchAll(/"?([0-9a-z]+)"?:\s*\[([^\]]*)\]/g)].map((x) => [x[1], x[2].split(',').map((n) => Function('return ' + n)())]) : [];
      const zelfde = kopie.length === MCP_TERMIJNEN.length && MCP_TERMIJNEN.every((t, i) => kopie[i][0] === t.id && kopie[i][1][0] === t.accessSec && kopie[i][1][1] === t.vensterDagen);
      check('B. MCP-lijst overal gelijk: 1u · 8u · 1d · 7d · 30d · 90d · altijd (shared/termijnen.ts = DUREN = kopie in de deur)',
        zelfde && DUREN.map((d) => d.id).join(',') === '1u,8u,1d,7d,30d,90d,altijd', JSON.stringify(kopie));
    }
    for (const d of DUREN) {
      const v = randomBytes(32).toString('base64url'); const ch = createHash('sha256').update(v).digest('base64url');
      const a = await c.authorize({ response_type: 'code', client_id: reg.client_id, redirect_uri: red, code_challenge: ch, code_challenge_method: 'S256', state: 's', resource: c.RESOURCE });
      const rid = new URL(kop(a, 'location')).searchParams.get('consent') || '';
      const dec = await c.consentDecide(U, rid, true, d.id);
      const code = 'redirect' in dec ? new URL(dec.redirect).searchParams.get('code') || '' : '';
      const t1 = body(await c.token(new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: v, client_id: reg.client_id, redirect_uri: red }).toString()));
      const rij = (await sys.query('SELECT id, created_at, access_expires_at, refresh_expires_at, venster_vanaf FROM app.mcp_oauth_tokens WHERE access_hash = $1', [sha256(t1.access_token)])).rows[0];
      const verbindt = (await ping(t1.access_token)) === 200;
      if (d.id === 'altijd') {
        await sys.query("UPDATE app.mcp_oauth_tokens SET created_at = now() - interval '20 years', venster_vanaf = now() - interval '20 years' WHERE id = $1", [rij.id]);
        const t2 = body(await c.token(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t1.refresh_token, client_id: reg.client_id }).toString()));
        const na = (await sys.query('SELECT access_expires_at, refresh_expires_at FROM app.mcp_oauth_tokens WHERE id = $1', [rij.id])).rows[0];
        const lijst = await c.listUserGrants(U);
        check('B. MCP «Безстроково»: geen einde (NULL, geen expires_in); na 20 jaar vernieuwt en verbindt de AI nog; de lijst zegt expiresAt null',
          verbindt && rij.access_expires_at === null && rij.refresh_expires_at === null && t1.expires_in === undefined && !!t2?.access_token && na.refresh_expires_at === null && na.access_expires_at === null
          && (await ping(t2.access_token)) === 200 && lijst.some((x) => x.id === rij.id && x.expiresAt === null), JSON.stringify({ t2: !!t2?.access_token, na }));
        continue;
      }
      const toegang = new Date(rij.access_expires_at).getTime() - new Date(rij.created_at).getTime();
      const venster = new Date(rij.refresh_expires_at).getTime() - new Date(rij.created_at).getTime();
      const juist = Math.abs(toegang - d.accessSec * 1000) < 5_000 && Math.abs(venster - d.refreshDagen * 86_400_000) < 5_000;
      await sys.query("UPDATE app.mcp_oauth_tokens SET access_expires_at = now() + interval '2 seconds' WHERE id = $1", [rij.id]);
      const voor = await ping(t1.access_token);
      await sys.query("UPDATE app.mcp_oauth_tokens SET access_expires_at = now() - interval '1 second' WHERE id = $1", [rij.id]);
      const na = await ping(t1.access_token);
      // venster: 1 minuut vóór het einde vernieuwen lukt, 1 minuut erna niet
      await sys.query('UPDATE app.mcp_oauth_tokens SET venster_vanaf = now() - make_interval(mins => $2), refresh_expires_at = now() + interval \'1 minute\' WHERE id = $1', [rij.id, d.refreshDagen * DAG_MIN - 1]);
      const t2 = body(await c.token(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t1.refresh_token, client_id: reg.client_id }).toString()));
      await sys.query('UPDATE app.mcp_oauth_tokens SET venster_vanaf = now() - make_interval(mins => $2) WHERE id = $1', [rij.id, d.refreshDagen * DAG_MIN + 1]);
      const t3 = await c.token(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t2?.refresh_token || '', client_id: reg.client_id }).toString());
      check('B. MCP ' + d.id + ': toegang ' + d.accessSec + ' s en venster ' + d.refreshDagen + ' d precies; werkt tot het einde, daarna 401; vernieuwen vlak vóór het venstereinde ja, erna nee',
        verbindt && juist && voor === 200 && na === 401 && !!t2?.access_token && t3.statusCode === 400, JSON.stringify({ toegang, venster, voor, na, t2: !!t2?.access_token, t3: t3.statusCode }));
    }

    // ------------------------------------------------------------------------------------------------ D. agenttoken tvh_ («вручну»)
    {
      const con = await import('../../backend/mcp-console');
      check('D. zonder keuze: TERMIJN_KEUZE_NODIG (geen stille 30 dagen); een onbekende termijn wordt geweigerd',
        (() => { try { con.tokenMinuten(undefined); return false; } catch (e) { return (e as Error).message === 'TERMIJN_KEUZE_NODIG'; } })() && (() => { try { con.tokenMinuten('5j'); return false; } catch (e) { return (e as Error).message === 'TERMIJN_ONGELDIG'; } })());
      for (const t of SITE_TERMIJNEN) {
        const tok = await con.issuePriveToken(U, 'tvh-' + t, null, t);
        const geldig = async () => !!(await con.agentTokenVanGebruiker(U, String(tok.id)));
        if (t === 'altijd') {
          await sys.query("UPDATE app.mcp_console_tokens SET created_at = now() - interval '20 years' WHERE id = $1", [tok.id]);
          check('D. tvh_ «Завжди»: expiresAt null, na 20 jaar nog geldig', tok.expiresAt === null && await geldig(), String(tok.expiresAt));
          continue;
        }
        const dagen = SITE_TERMIJN_DAGEN[t];
        const lengte = Date.parse(String(tok.expiresAt)) - Date.parse(String(tok.createdAt));
        await sys.query('UPDATE app.mcp_console_tokens SET created_at = created_at - make_interval(mins => $2), expires_at = expires_at - make_interval(mins => $2) WHERE id = $1', [tok.id, dagen * DAG_MIN - 1]);
        const voor = await geldig();
        await sys.query("UPDATE app.mcp_console_tokens SET expires_at = expires_at - interval '2 minutes' WHERE id = $1", [tok.id]);
        const na = await geldig();
        check('D. tvh_ ' + t + ': einde precies na ' + dagen + ' d; 1 min ervoor geldig, erna niet', Math.abs(lengte - dagen * 86_400_000) < 5_000 && voor && !na, JSON.stringify({ lengte, voor, na }));
        await sys.query('UPDATE app.mcp_console_tokens SET revoked_at = now() WHERE id = $1', [tok.id]);
      }
    }
    // ------------------------------------------------------------------------------------------------ C. «Стоп»
    const eenAltijd = (await sys.query("SELECT access_hash FROM app.mcp_oauth_tokens WHERE user_id = $1 AND duur = 'altijd' AND revoked_at IS NULL LIMIT 1", [U])).rows[0];
    await grants.blockUser(U, U, 'test');
    const naStop = await grants.checkCommand(agentRij, 'fs.read', { path: 'C:/x' }, 'dispatch');
    const open = (await sys.query('SELECT count(*)::int AS n FROM app.mcp_oauth_tokens WHERE user_id = $1 AND revoked_at IS NULL', [U])).rows[0].n;
    check('C. «Стоп»: ook zonder einde meteen ingetrokken (toestemming USER_BLOCKED, agenttoken weg, geen open MCP-token)',
      !naStop.ok && (naStop as { code: string }).code === 'USER_BLOCKED' && (await store.findAgentByTokenHash(sha256(token))) === null && open === 0 && !!eenAltijd);
  } finally {
    for (const t of ['ai_grants', 'agents', 'mcp_oauth_tokens', 'mcp_oauth_auth', 'user_ai_settings']) await sys.query('DELETE FROM app.' + t + ' WHERE user_id = $1', [U]).catch(() => undefined);
    for (const id of clients) await sys.query('DELETE FROM app.mcp_oauth_clients WHERE client_id = $1', [id]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [U]).catch(() => undefined);
    await closePool().catch(() => undefined);
  }
  return einde();
}
void randomUUID;
