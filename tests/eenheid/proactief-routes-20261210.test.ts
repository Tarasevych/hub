// PROACTIEF-002 (10.12.2026) — routes van de Proactieve AI-assistent (stap 3): poorten 401/403/409, wizard, toestemmingen
// (ook «Завжди» = zonder einddatum, met verse sterke bevestiging die één keer telt), alles stoppen en de ECHTE motorstatus
// (Ollama: niet ingericht / onbereikbaar / model ontbreekt / klaar; extern: sleutel en toestemming).
// Integratie: lokale PostgreSQL met gescheiden rollen (DATABASE_URL_APP ≠ DATABASE_URL_SYSTEM); zonder → overgeslagen.
import { randomUUID } from 'node:crypto';
import { checker } from './hulp/nep-google';
import { closePool, getPool } from '../../server/platform/pg';

const { check, einde } = checker('proactief-routes-20261210');

export async function main(): Promise<number> {
  const { proactiefRoutes, zetRuimteDeps, ALLE_ROUTES } = await import('../../backend/proactief/routes');
  const { PROACTIEF_ROUTE_NAMEN } = await import('../../shared/proactief/contract');
  const MOTOR_STATUS_ROUTE = 'motor/status';
  check('alle 16 routes van het contract zijn er (ook motor/status en journaal/terugdraaien)', PROACTIEF_ROUTE_NAMEN.every((n) => ALLE_ROUTES.includes(n)) && ALLE_ROUTES.includes(MOTOR_STATUS_ROUTE) && ALLE_ROUTES.includes('journaal/terugdraaien') && ALLE_ROUTES.length === 16);
  if (!process.env.DATABASE_URL_APP) { console.log('OVERGESLAGEN proactief-routes (integratie): geen DATABASE_URL_APP'); return einde(); }

  const { zetPoortDeps } = await import('../../backend/proactief/poort');
  const { zetOllamaDeps } = await import('../../backend/proactief/motor-ollama');
  const { zetExternDeps } = await import('../../backend/proactief/motor-extern');
  const { zetMailDeps } = await import('../../backend/proactief/bronnen-mail');
  const { zetAgendaDeps } = await import('../../backend/proactief/bronnen-agenda');
  const { zetTelegramBronDeps } = await import('../../backend/proactief/bronnen');
  const { passkeyStapOpVastleggen, sterkeStapOpGeldig } = await import('../../backend/stap-op');

  const sys = getPool('systeem');
  const A = 'pr-a-' + randomUUID(), B = 'pr-b-' + randomUUID();
  let vlaggen: Record<string, boolean> = {};
  let rollen = true;
  zetPoortDeps({ vlaggen: async () => vlaggen as never, rollenGescheiden: () => rollen });
  zetMailDeps({ bronnen: async () => [{ id: 'mail:gmail:acc1', soort: 'mail', label: 'test@voorbeeld.invalid', bruikbaar: true }], koppen: async () => [] });
  zetAgendaDeps({ items: async () => [] });
  zetTelegramBronDeps({ chats: async () => 0 });
  zetOllamaDeps({ motoren: async () => [] });
  let sleutel = false;
  zetExternDeps({ heeftSleutel: async () => sleutel, sleutel: async () => null });
  let ruimte: 'prive' | 'technisch' = 'prive';
  zetRuimteDeps(async () => ruimte);

  const sessie = { id: 'sess-' + randomUUID(), createdAt: Date.now() };
  const auth = { user: { id: A, email: A + '@test.invalid', role: 'member', status: 'approved' }, service: 'mcp', session: sessie, tabSession: null };
  let zonderSessie = false;
  const routes = proactiefRoutes({
    requireSession: async (event) => (zonderSessie ? { errorCode: 'OWNER_SESSION_REQUIRED' } : (event as { wie?: string }).wie === 'B' ? { ...auth, user: { ...auth.user, id: B } } : auth) as never,
    sterkeStapOp: async (_c, a) => ((await sterkeStapOpGeldig(a as never)) ? null : { statusCode: 403, headers: {}, body: JSON.stringify({ error: 'STEP_UP_STRONG_REQUIRED' }) } as never),
  });
  const roep = async (naam: string, body: Record<string, unknown> = {}, wie = 'A') => {
    const r = await routes['POST /api/owner/proactief/' + naam][0]({ event: { headers: {}, wie }, body, params: {} } as never) as { statusCode: number; body: string };
    let data: any = {}; try { data = JSON.parse(r.body); } catch { /* leeg */ }
    return { status: r.statusCode, data };
  };

  try {
    for (const u of [A, B]) await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [u, { email: u + '@test.invalid', role: 'member', status: 'approved' }]);

    // ---- poorten
    zonderSessie = true;
    const s401 = await Promise.all(ALLE_ROUTES.map((n) => roep(n)));
    zonderSessie = false;
    check('zonder sessie → 401 op elke route', s401.every((r) => r.status === 401));
    const uit = await roep('overzicht');
    check('hoofdvlag uit: overzicht → 200 { vlagAan: false } (de interface verbergt zich)', uit.status === 200 && uit.data.vlagAan === false && uit.data.ok === true, JSON.stringify(uit.data));
    const uitRest = await Promise.all(ALLE_ROUTES.filter((n) => n !== 'overzicht').map((n) => roep(n)));
    check('hoofdvlag uit: alle andere routes → 403 PROACTIEF_VLAG_UIT', uitRest.every((r) => r.status === 403 && r.data.error === 'PROACTIEF_VLAG_UIT'));
    vlaggen = { 'proactief-v1': true };
    rollen = false;
    const r1 = await roep('overzicht');
    check('rollen niet gescheiden (BYPASSRLS-pool) → 403 PROACTIEF_VLAG_UIT met reden «rollen», niets gelezen', r1.status === 403 && r1.data.error === 'PROACTIEF_VLAG_UIT' && r1.data.reden === 'rollen', JSON.stringify(r1.data));
    rollen = true;
    ruimte = 'technisch';
    const tech = await roep('overzicht');
    ruimte = 'prive';
    check('technisch tabblad → 403 PROACTIEF_RUIMTE_TECHNISCH', tech.status === 403 && tech.data.error === 'PROACTIEF_RUIMTE_TECHNISCH');
    const wiz = await Promise.all(['regel/opslaan', 'journaal', 'voorstellen', 'briefing', 'journaal/terugdraaien'].map((n) => roep(n)));
    check('wizard niet afgerond → 409 PROACTIEF_INSTELLEN_NODIG (regels, journaal, voorstellen, briefing)', wiz.every((r) => r.status === 409 && r.data.error === 'PROACTIEF_INSTELLEN_NODIG'), JSON.stringify(wiz.map((r) => r.data.error)));

    // ---- overzicht en wizard: niets voorgekozen
    const o = await roep('overzicht');
    check('overzicht: geen voorgekozen motor, assistent uit tot de wizard klaar is, stap «welkom»', o.status === 200 && o.data.instelling.motor === null && o.data.instelling.ingesteldOp === null && o.data.wizardStap === 'welkom', JSON.stringify(o.data.instelling));
    check('overzicht: alle drie de motoren, altijd; regels beschikbaar, ollama en extern eerlijk niet ingericht', o.data.motoren?.length === 3 && o.data.motoren.find((m: any) => m.id === 'regels')?.beschikbaarheid === 'beschikbaar' && o.data.motoren.find((m: any) => m.id === 'ollama')?.beschikbaarheid === 'niet-ingericht');
    check('overzicht: bronnen post, agenda, telegram en analyse', ['mail:gmail:acc1', 'agenda:google', 'telegram', 'analyse'].every((id) => o.data.bronnen.some((b: any) => b.id === id)));
    const afrondTeVroeg = await roep('instellen/afronden');
    check('afronden zonder gekozen motor → 409 PROACTIEF_MOTOR_NIET_GEKOZEN', afrondTeVroeg.status === 409 && afrondTeVroeg.data.error === 'PROACTIEF_MOTOR_NIET_GEKOZEN');
    const ol = await roep('instellen/opslaan', { motor: 'ollama' });
    check('Ollama kiezen zonder ingerichte Ollama → 409 PROACTIEF_MOTOR_NIET_BESCHIKBAAR', ol.status === 409 && ol.data.error === 'PROACTIEF_MOTOR_NIET_BESCHIKBAAR');
    const fout = await roep('instellen/opslaan', { briefingTijd: '25:00' });
    check('ongeldige tijd → 400, geen stille vervanging', fout.status === 400);
    const ok = await roep('instellen/opslaan', { motor: 'regels', briefingTijd: '07:00' });
    check('regels + 07:00 opslaan', ok.status === 200 && ok.data.instelling.motor === 'regels' && ok.data.instelling.briefingTijd === '07:00');

    // ---- toestemmingen
    const koppen = await roep('toestemming/verlenen', { bron: 'mail:gmail:acc1', recht: 'lezen.koppen', termijn: '30d' });
    check('lezen.koppen 30 dagen: zonder verse bevestiging, einde = nu + 30 dagen', koppen.status === 200 && Math.abs(koppen.data.toestemming.verlooptOp - Date.now() - 30 * 86400000) < 120000, JSON.stringify(koppen.data));
    const zonder = await roep('toestemming/verlenen', { bron: 'mail:gmail:acc1', recht: 'mail.verzenden', termijn: 'altijd' });
    check('mail.verzenden «Завжди» zonder verse sterke bevestiging → 403 STEP_UP_STRONG_REQUIRED, niets opgeslagen', zonder.status === 403 && zonder.data.error === 'STEP_UP_STRONG_REQUIRED');
    await passkeyStapOpVastleggen(auth as never);
    const altijd = await roep('toestemming/verlenen', { bron: 'mail:gmail:acc1', recht: 'mail.verzenden', termijn: 'altijd' });
    check('na verse bevestiging: «Завжди» = verlooptOp null, stand «altijd» — geen verborgen grens', altijd.status === 200 && altijd.data.toestemming.verlooptOp === null && altijd.data.toestemming.stand === 'altijd', JSON.stringify(altijd.data));
    check('de bevestiging is verbruikt: één bevestiging = één toestemming', !(await sterkeStapOpGeldig(auth as never)));
    const nogEens = await roep('toestemming/verlenen', { bron: 'agenda:google', recht: 'agenda.verplaatsen', termijn: '1d' });
    check('volgende hoog-risico toestemming vraagt opnieuw een bevestiging', nogEens.status === 403 && nogEens.data.error === 'STEP_UP_STRONG_REQUIRED');
    const scheef = await roep('toestemming/verlenen', { bron: 'agenda:google', recht: 'mail.verzenden', termijn: '1d' });
    check('recht dat niet bij de bron past → 400 PROACTIEF_TOESTEMMING_ONGELDIG', scheef.status === 400 && scheef.data.error === 'PROACTIEF_TOESTEMMING_ONGELDIG');
    const termijn = await roep('toestemming/verlenen', { bron: 'mail:gmail:acc1', recht: 'lezen.koppen', termijn: '90d' });
    check('onbekende termijn → 400 PROACTIEF_TERMIJN_ONGELDIG', termijn.status === 400 && termijn.data.error === 'PROACTIEF_TERMIJN_ONGELDIG');
    const oB = await roep('overzicht', {}, 'B');
    check('B ziet geen enkele toestemming of instelling van A', oB.status === 200 && oB.data.toestemmingen.length === 0 && oB.data.instelling.motor === null);

    // ---- afronden en wizard
    const af = await roep('instellen/afronden');
    check('afronden met regels → ingesteldOp gezet; wizard klaar', af.status === 200 && typeof af.data.instelling.ingesteldOp === 'number', JSON.stringify(af.data));
    const o2 = await roep('overzicht');
    check('overzicht na afronden: wizardStap null, 2 toestemmingen', o2.data.wizardStap === null && o2.data.toestemmingen.length === 2);

    // ---- motorstatus: echte controles
    let ollamaAntwoord: () => Promise<Response> = async () => new Response(JSON.stringify({ models: [{ name: 'llama3.1:8b' }] }), { status: 200 });
    const rij = { id: 'o1', soort: 'ollama', naam: 'Ollama', url: 'http://10.0.0.5:11434', model: 'llama3.1:8b', aan: true, heeftSleutel: false } as never;
    zetOllamaDeps({ motoren: async () => [rij], fetch: (async () => ollamaAntwoord()) as never });
    const st1 = await roep(MOTOR_STATUS_ROUTE, { opnieuw: true, service: 'hub', tabContext: 'x', sourceOrigin: 'https://hub.voorbeeld.invalid' });
    const ol1 = st1.data.statussen?.find((m: any) => m.motor === 'ollama');
    check('Ollama bereikbaar en model aanwezig → «werkt», geen instellenPad; de extra velden service, tabContext en sourceOrigin worden aanvaard', st1.status === 200 && ol1?.code === 'werkt' && ol1.instellenPad === null && st1.data.statussen.length === 3 && !('intern' in ol1), JSON.stringify(st1.data));
    ollamaAntwoord = async () => new Response(JSON.stringify({ models: [{ name: 'mistral:7b' }] }), { status: 200 });
    zetOllamaDeps({ motoren: async () => [rij], fetch: (async () => ollamaAntwoord()) as never });
    const st2 = await roep(MOTOR_STATUS_ROUTE, { opnieuw: true });
    const ol2 = st2.data.statussen?.find((m: any) => m.motor === 'ollama');
    check('model ontbreekt → «model-ontbreekt» met het echte adres van de motorinstellingen', ol2?.code === 'model-ontbreekt' && /^https:\/\/mcp\..+\/agents#technisch$/.test(ol2.instellenPad), JSON.stringify(ol2));
    zetOllamaDeps({ motoren: async () => [rij], fetch: (async () => { throw new Error('ECONNREFUSED'); }) as never });
    const st3 = await roep(MOTOR_STATUS_ROUTE, { opnieuw: true });
    check('server weg → «geen-verbinding»', st3.data.statussen.find((m: any) => m.motor === 'ollama')?.code === 'geen-verbinding');
    const st4 = await roep(MOTOR_STATUS_ROUTE, {});
    const ex4 = st4.data.statussen.find((m: any) => m.motor === 'extern');
    check('extern zonder eigen sleutel → «geen-sleutel» met het adres van de kluis', ex4?.code === 'geen-sleutel' && /^https:\/\/api\..+\/vault/.test(ex4.instellenPad), JSON.stringify(ex4));
    sleutel = true;
    const st5 = await roep(MOTOR_STATUS_ROUTE, {});
    const ex5 = st5.data.statussen.find((m: any) => m.motor === 'extern');
    check('extern met sleutel maar zonder toestemming → «werkt», detail zegt dat er nog niets naar buiten gaat', ex5?.code === 'werkt' && /згода/.test(ex5.detail?.[0] || ''), JSON.stringify(ex5));
    await passkeyStapOpVastleggen(auth as never);
    const ext = await roep('toestemming/verlenen', { bron: 'analyse', recht: 'analyse.extern', termijn: '7d' });
    const st6 = await roep(MOTOR_STATUS_ROUTE, {});
    const ex6 = st6.data.statussen.find((m: any) => m.motor === 'extern');
    check('na toestemming «analyse.extern» → «werkt», detail «перевірено щойно»', ext.status === 200 && ex6?.code === 'werkt' && /щойно/.test(ex6.detail?.[0] || ''), JSON.stringify(ex6));
    const ex = await roep('instellen/opslaan', { motor: 'extern', externAanbieder: 'anthropic' });
    check('extern kiezen met aanbieder en toestemming → opgeslagen', ex.status === 200 && ex.data.instelling.motor === 'extern');

    // ---- intrekken en alles stoppen
    const tr = await roep('toestemming/intrekken', { bron: 'analyse' });
    check('intrekken per bron', tr.status === 200 && tr.data.ingetrokken === 1);
    const st7 = await roep(MOTOR_STATUS_ROUTE, {});
    check('na intrekken: detail zegt weer dat de toestemming nodig is (niets meer naar buiten)', /згода/.test(st7.data.statussen.find((m: any) => m.motor === 'extern')?.detail?.[0] || ''));
    const stop = await roep('alles-stoppen');
    check('alles stoppen: overige toestemmingen ingetrokken', stop.status === 200 && stop.data.toestemmingenIngetrokken === 2, JSON.stringify(stop.data));
    const j = await sys.query("SELECT count(*)::int AS n FROM app.proactief_journaal WHERE user_id = $1", [A]);
    check('elke wijziging staat in het journaal van A', Number(j.rows[0].n) >= 7, String(j.rows[0].n));
  } finally {
    for (const u of [A, B]) {
      for (const t of ['proactief_voorstel', 'proactief_journaal', 'proactief_toestemming', 'proactief_regel', 'proactief_instelling']) await sys.query('DELETE FROM app.' + t + ' WHERE user_id = $1', [u]).catch(() => undefined);
      await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [u]).catch(() => undefined);
    }
    zetPoortDeps(null); zetOllamaDeps(null); zetExternDeps(null); zetMailDeps(null); zetAgendaDeps(null); zetTelegramBronDeps(null); zetRuimteDeps(null);
    await closePool();
  }
  return einde();
}
