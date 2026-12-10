// SAMENHANG-002 (10.12.2026, t529u) — samenhang over de hele site tegen een echte Postgres:
//   1. sleutel tvh_ met einde terwijl de rechten geen einde hebben → conflict met de BESTAANDE route /api/mcp/tokens/vernieuwen;
//      die route (met step-up) uitvoeren → oude sleutel dood, nieuwe zonder einde, conflict weg;
//   2. apparaat met toestemming «Завжди» en een apparaatsleutel met einde (oude rij) → conflict met /api/owner/ai/grants/add;
//      die route uitvoeren → sleutel zonder einde, conflict weg;
//   3. stille uren tegen de briefing, vlaggen die elkaar nodig hebben, filter per plek;
//   4. «Стоп» van de eigenaar → alles onbeschikbaar, alleen de eigenaar kan het opheffen;
//   5. elke oplossingActie is een geregistreerde route, en de controle van de interface (leesSamenhang) laat alles heel.
import { randomBytes, randomUUID } from 'node:crypto';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('samenhang-achterkant-20261210');
  if (!process.env.DATABASE_URL && !process.env.DATABASE_URL_SYSTEM) { console.log('OVERGESLAGEN: geen database'); return einde(); }
  const { closePool, getPool } = await import('../../server/platform/pg');
  const grants = await import('../../backend/ai-toestemmingen');
  const store = await import('../../backend/connectors-opslag');
  const { sha256, randomToken } = await import('../../backend/connectors-crypto');
  const con = await import('../../backend/mcp-console');
  const { createAgentRoutes } = await import('../../backend/connectors-routes');
  const { zetSamenhangDeps } = await import('../../backend/samenhang/feiten');
  const { samenhangVoor, samenhangRoutes, SAMENHANG_ROUTE } = await import('../../backend/samenhang/routes');
  const { bouwSamenhang, inStilleUren } = await import('../../backend/samenhang/kern');
  const { leesSamenhang } = await import('../../shared/samenhang');
  const sys = getPool('systeem');
  const U = 'samenhang-' + randomBytes(6).toString('hex');
  const hosts = { hub: 'hub.tarasevych.com', mcp: 'mcp.tarasevych.com', admin: 'admin.tarasevych.com' };
  zetSamenhangDeps({ hosts, vlaggen: async () => ({}), telegram: async () => ({ koppelingen: 0, metMeldingen: 0 }), stil: async () => null, pai: async () => null });
  await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [U, { email: U + '@test.invalid', role: 'member', status: 'approved', entitlements: ['api-platform'] }]);
  const gebruiker = { id: U, email: U + '@test.invalid', role: 'user', status: 'approved', entitlements: ['api-platform'] };
  let stapOp = false;
  const nodig = { statusCode: 403, headers: {}, body: JSON.stringify({ error: 'STEP_UP_REQUIRED' }) };
  const mcpRoutes: any = con.mcpConsoleRoutes((async () => ({ user: gebruiker, service: 'mcp' })) as never, { stepUp: async () => (stapOp ? null : nodig as never) });
  const agentRoutes: any = createAgentRoutes({ requireSession: async () => ({ user: gebruiker, service: 'mcp' }) as never,
    respond: (d: unknown, st = 200) => ({ statusCode: st, body: JSON.stringify(d) }), fail: (m: string, st = 400) => ({ statusCode: st, body: JSON.stringify({ error: m }) }),
    audit: async () => undefined, body: (b: unknown) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}), stepUp: async () => (stapOp ? null : nodig) });
  const alle = { ...mcpRoutes, ...agentRoutes };
  const voerUit = async (route: string, lichaam: Record<string, unknown>) => {
    const h = alle['POST ' + route];
    if (!h) return { status: 404, data: null as any };
    const res: any = await h[0]({ event: { headers: {} }, body: lichaam, params: {} } as any);
    let data: any = null; try { data = JSON.parse(res.body); } catch { /* leeg */ }
    return { status: res.statusCode, data };
  };
  const routesGezien: string[] = [];
  try {
    // ------------------------------------------------------------------ 1. sleutel tvh_
    const tok = await con.issuePriveToken(U, 'Claude · ноутбук', null, '30d');
    let s = await samenhangVoor(U, false, 'sleutels');
    const item = s.items.find((i) => i.id === 'sleutel:' + tok.id);
    const c = item?.conflicten.find((x) => x.met === 'sleutel:' + tok.id);
    const a = c?.oplossingActie;
    if (a) routesGezien.push(a.route);
    check('1. tvh_ 30 d + rechten zonder einde → conflict «deels», met beperkend, reden, deepLink #tokens en de route van de sleutelpagina',
      item?.staat === 'deels' && !!c && /agents#tokens$/.test(String(c.deepLink)) && a?.route === '/api/mcp/tokens/vernieuwen' && a.stapOp === true
      && (a.lichaam as any).id === String(tok.id) && (a.lichaam as any).termijn === 'altijd' && a.gevolgen.aan.length === 1 && a.gevolgen.uit.length === 1, JSON.stringify(c));
    const gelezen = leesSamenhang(JSON.parse(JSON.stringify(s)));
    check('1. de controle van de interface (leesSamenhang) houdt conflict en oplossing heel',
      !!gelezen?.items.find((i) => i.id === 'sleutel:' + tok.id)?.conflicten[0]?.oplossingActie);
    const zonder = await voerUit(a!.route, a!.lichaam);
    stapOp = true;
    const met = await voerUit(a!.route, a!.lichaam);
    stapOp = false;
    const nieuwId = String(met.data?.token?.id ?? '');
    check('1. dezelfde route: zonder step-up 403, met step-up nieuwe sleutel (één keer getoond) zonder einde',
      zonder.status === 403 && met.status === 200 && /^tvh_/.test(String(met.data?.token?.token)) && met.data?.token?.expiresAt === null && met.data?.vervangen === tok.id, JSON.stringify(met));
    const oudDood = !(await con.agentTokenVanGebruiker(U, String(tok.id)));
    const nieuwLeeft = !!(await con.agentTokenVanGebruiker(U, nieuwId));
    const rechten = (await sys.query("SELECT onderwerp_id FROM app.ai_toegang WHERE soort = 'agenttoken' AND onderwerp_id = ANY($1)", [[String(tok.id), nieuwId]])).rows.map((r) => r.onderwerp_id);
    s = await samenhangVoor(U, false, 'sleutels');
    check('1. daarna: oude sleutel dood, nieuwe leeft met dezelfde rechten, conflict weg',
      oudDood && nieuwLeeft && rechten.length === 1 && rechten[0] === nieuwId && !s.items.some((i) => i.id === 'sleutel:' + tok.id)
      && s.items.find((i) => i.id === 'sleutel:' + nieuwId)?.conflicten.length === 0, JSON.stringify(rechten));
    check('1. onbekende termijn → TERMIJN_KEUZE_NODIG', (stapOp = true, (await voerUit('/api/mcp/tokens/vernieuwen', { id: nieuwId, termijn: '5j' })).data?.error === 'TERMIJN_KEUZE_NODIG'));
    stapOp = false;

    // ------------------------------------------------------------------ 2. apparaat
    const agent = await store.createAgent(U, 'pc-kantoor', 'windows', sha256(randomToken(32)), {});
    await grants.addGrants(U, U, [{ agentId: agent.id, capability: 'machine.read', termijn: 'altijd' }], { steppedUp: false });
    s = await samenhangVoor(U, false, 'toegang');
    check('2. «Завжди» via de route: de apparaatsleutel groeit mee → geen conflict', s.items.find((i) => i.id === 'toegang:' + agent.id)?.conflicten.length === 0);
    await sys.query("UPDATE app.agents SET token_expires_at = now() + interval '5 days' WHERE id = $1", [agent.id]);
    s = await samenhangVoor(U, false, 'toegang');
    const ti = s.items.find((i) => i.id === 'toegang:' + agent.id);
    const tc = ti?.conflicten.find((x) => x.met === 'apparaatsleutel:' + agent.id);
    if (tc?.oplossingActie) routesGezien.push(tc.oplossingActie.route);
    check('2. oude apparaatsleutel met einde tegen «Завжди» → conflict met /api/owner/ai/grants/add (termijn altijd, step-up)',
      ti?.staat === 'deels' && tc?.oplossingActie?.route === '/api/owner/ai/grants/add' && tc.oplossingActie.stapOp
      && (tc.oplossingActie.lichaam as any).grants?.[0]?.termijn === 'altijd', JSON.stringify(tc));
    stapOp = true;
    const r2 = await voerUit(tc!.oplossingActie!.route, tc!.oplossingActie!.lichaam);
    stapOp = false;
    const tokTot = (await sys.query('SELECT token_expires_at FROM app.agents WHERE id = $1', [agent.id])).rows[0]?.token_expires_at;
    s = await samenhangVoor(U, false, 'toegang');
    check('2. dezelfde route uitgevoerd → apparaatsleutel zonder einde, conflict weg',
      r2.status === 200 && tokTot === null && s.items.find((i) => i.id === 'toegang:' + agent.id)?.conflicten.length === 0, JSON.stringify(r2));

    // ------------------------------------------------------------------ 3. pure regels
    check('3. stille uren: 07:30 in 22:00–08:00 ja, 09:00 nee, uit = nee',
      inStilleUren('07:30', { aan: true, van: '22:00', tot: '08:00' }) && !inStilleUren('09:00', { aan: true, van: '22:00', tot: '08:00' }) && !inStilleUren('07:30', { aan: false, van: '22:00', tot: '08:00' }));
    const basis = { nu: Date.now(), isEigenaar: false, geblokkeerd: null, agenten: [], sleutels: [], verbindingen: [], telegram: { koppelingen: 1, metMeldingen: 0 },
      stil: { aan: true, van: '22:00', tot: '08:00' },
      vlaggen: [
        { sleutel: 'proactief-v1', aan: true, vereist: [], functie: ['ПАІ', 'PAI'] as const },
        { sleutel: 'proactief-briefing-v1', aan: false, vereist: ['proactief-v1'], functie: ['Брифінг', 'Briefing'] as const },
        { sleutel: 'proactief-briefing-telegram-v1', aan: true, vereist: ['proactief-briefing-v1'], functie: ['Брифінг у Telegram', 'Briefing in Telegram'] as const },
      ],
      pai: { ingesteld: true, motor: 'regels' as const, briefingTijd: '07:30', motoren: [] } };
    let items = bouwSamenhang(basis as never, hosts);
    const vlagC = items.find((i) => i.id === 'vlag:proactief-briefing-telegram-v1');
    check('3. vlag aan terwijl wat ze nodig heeft uit staat → onbeschikbaar, alleen de eigenaar, conflict met de andere vlag',
      vlagC?.staat === 'onbeschikbaar' && vlagC.wieKan === 'eigenaar' && vlagC.conflicten[0]?.met === 'vlag:proactief-briefing-v1');
    check('3. Telegram zonder recht «Сповіщення» → uit met reden; briefing in Telegram onbeschikbaar',
      items.find((i) => i.id === 'telegram.meldingen')?.staat === 'uit' && items.find((i) => i.id === 'briefing.telegram')?.staat === 'onbeschikbaar');
    basis.vlaggen[1].aan = true;
    items = bouwSamenhang(basis as never, hosts);
    const br = items.find((i) => i.id === 'briefing');
    check('3. briefing om 07:30 in stille uren → «deels», conflict met meldingen.stille-uren en link naar #melding',
      br?.staat === 'deels' && br.conflicten[0]?.met === 'meldingen.stille-uren' && /instellingen#melding$/.test(String(br.conflicten[0].deepLink)));
    basis.pai.briefingTijd = '09:00';
    check('3. briefing om 09:00 → geen conflict', bouwSamenhang(basis as never, hosts).find((i) => i.id === 'briefing')?.conflicten.length === 0);
    const meld = await samenhangVoor(U, false, 'meldingen');
    check('3. filter per plek: «meldingen» bevat geen sleutels of toestemmingen', !meld.items.some((i) => i.id.startsWith('sleutel:') || i.id.startsWith('toegang:')));

    // ------------------------------------------------------------------ 4. «Стоп» van de eigenaar
    await grants.blockUser(U, U, 'test');
    s = await samenhangVoor(U, false, undefined);
    const stop = s.items.find((i) => i.id === 'stop.ai');
    check('4. «Стоп» van de eigenaar → stop.ai onbeschikbaar, alleen eigenaar, met reden',
      stop?.staat === 'onbeschikbaar' && stop.wieKan === 'eigenaar' && !!stop.reden);

    // ------------------------------------------------------------------ 5. routes bestaan, route samenhang zelf
    check('5. elke oplossingActie is een geregistreerde route (geen verzonnen of dubbele)', routesGezien.length === 2 && routesGezien.every((r) => !!alle['POST ' + r]), routesGezien.join(','));
    const sr: any = samenhangRoutes({ requireSession: (async () => ({ user: gebruiker })) as never });
    const res: any = await sr['GET ' + SAMENHANG_ROUTE][0]({ event: { headers: {} }, body: {}, query: { plek: 'toegang' } });
    const fout: any = await sr['GET ' + SAMENHANG_ROUTE][0]({ event: { headers: {} }, body: {}, query: { plek: 'onzin' } });
    check('5. GET ' + SAMENHANG_ROUTE + '?plek=toegang: 200 met items; onbekende plek 400',
      res.statusCode === 200 && Array.isArray(JSON.parse(res.body).items) && fout.statusCode === 400, String(res.body).slice(0, 200));
    void randomUUID;
  } finally {
    zetSamenhangDeps(null);
    await sys.query('DELETE FROM app.ai_grants WHERE user_id = $1', [U]).catch(() => undefined);
    await sys.query('DELETE FROM app.ai_toegang WHERE user_id = $1', [U]).catch(() => undefined);
    await sys.query('DELETE FROM app.mcp_console_tokens WHERE user_id = $1', [U]).catch(() => undefined);
    await sys.query('DELETE FROM app.agents WHERE user_id = $1', [U]).catch(() => undefined);
    await sys.query('DELETE FROM app.user_ai_settings WHERE user_id = $1', [U]).catch(() => undefined);
    await closePool().catch(() => undefined);
  }
  return einde();
}
