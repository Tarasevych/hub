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
    const termijn = await roep('toestemming/verlenen', { bron: 'mail:gmail:acc1', recht: 'lezen.koppen', termijn: '5j' });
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
    const j = await sys.query("SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action LIKE 'owner.proactief.journaal.%'", [A]);
    check('elke wijziging staat in het gedeelde journaal (app.audit) van A', Number(j.rows[0].n) >= 7, String(j.rows[0].n));
    const gr = await sys.query("SELECT count(*)::int AS n FROM app.ai_grants g JOIN app.agents a ON a.id = g.agent_id WHERE g.user_id = $1 AND a.platform = 'proactief' AND g.revoked_at IS NULL", [A]);
    check('na alles stoppen: geen actieve grant van ПАІ meer in app.ai_grants', Number(gr.rows[0].n) === 0);
    // ---- voorstellen in de gedeelde wachtrij (ai_bevestiging), besluit met bevestigingId, terugdraaien, gegevens wissen
    const { maakVoorstel, zetUitvoerDeps } = await import('../../backend/proactief/voorstellen');
    let agendaStand = { begin: '2026-12-11T10:00', einde: '2026-12-11T11:00', etag: '"1"' };
    const wijzigingen: string[] = [];
    zetUitvoerDeps({
      email: async () => A + '@test.invalid',
      agendaLees: (async () => ({ vorm: { titel: 'Overleg', ...agendaStand } })) as never,
      agendaWijzig: (async (_c: unknown, w: { vorm: { begin: string; einde: string } }) => { agendaStand = { ...agendaStand, begin: w.vorm.begin, einde: w.vorm.einde, etag: '"' + (wijzigingen.length + 2) + '"' }; wijzigingen.push(w.vorm.begin); return { ok: true }; }) as never,
    });
    const regelId = randomUUID();
    const nieuw = (sleutel: string) => maakVoorstel(A, { regelId, soort: 'agenda.verplaatsen', bron: 'agenda:google', bronSleutel: sleutel, titel: ['Перенести «Overleg»', 'Verplaats «Overleg»'], samenvatting: ['Перетин із «Tandarts».', 'Overlapt met «Tandarts».'], details: [], params: { agendaId: 'primary', gebeurtenisId: 'e2', etag: '"1"', tijdzone: 'Europe/Brussels', oud: { begin: '2026-12-11T10:00', einde: '2026-12-11T11:00' }, nieuw: { begin: '2026-12-11T12:00', einde: '2026-12-11T13:00' } } }, Date.now());
    const v1 = await nieuw('agenda:google:e2:1');
    const v1b = await nieuw('agenda:google:e2:1');
    check('voorstel in de gedeelde wachtrij: «чекає власника» tot 7 dagen; dezelfde bronsleutel = hetzelfde voorstel', !!v1 && v1.nieuw && !v1.automatisch && v1b?.id === v1.id && !v1b.nieuw && v1.verlooptOp - Date.now() > 6.9 * 86400000 && v1.verlooptOp - Date.now() <= 7 * 86400000 + 60000, JSON.stringify({ v1, v1b }));
    const lijst = await roep('voorstellen', { status: 'wacht-op-eigenaar' });
    check('route voorstellen toont het voorstel (id = bevestigingId) met hash', lijst.status === 200 && lijst.data.voorstellen.some((x: any) => x.id === v1!.id && x.hash === v1!.hash), JSON.stringify(lijst.data).slice(0, 300));
    const ov = await roep('overzicht');
    check('overzicht telt het open voorstel uit de gedeelde wachtrij', ov.data.openVoorstellen === 1, String(ov.data.openVoorstellen));
    const zonderStap = await roep('voorstel/besluit', { id: v1!.id, hash: v1!.hash, keuze: 'goedkeuren' });
    check('hoog risico goedkeuren zonder verse sterke bevestiging → 403 STEP_UP_STRONG_REQUIRED, niets gewijzigd', zonderStap.status === 403 && zonderStap.data.error === 'STEP_UP_STRONG_REQUIRED' && wijzigingen.length === 0, JSON.stringify(zonderStap.data));
    const scheefHash = await roep('voorstel/besluit', { id: v1!.id, hash: 'b'.repeat(64), keuze: 'goedkeuren' });
    check('verkeerde hash → geweigerd, niets gewijzigd', scheefHash.status >= 400 && wijzigingen.length === 0);
    await passkeyStapOpVastleggen(auth as never);
    const goed = await roep('voorstel/besluit', { id: v1!.id, hash: v1!.hash, keuze: 'goedkeuren' });
    check('na verse bevestiging: uitgevoerd, bevestigingId = voorstel-id, agenda één keer gewijzigd', goed.status === 200 && goed.data.bevestigingId === v1!.id && goed.data.voorstel.status === 'uitgevoerd' && wijzigingen.length === 1, JSON.stringify(goed.data).slice(0, 400));
    const nogmaals = await roep('voorstel/besluit', { id: v1!.id, hash: v1!.hash, keuze: 'goedkeuren' });
    check('tweede keer goedkeuren: geweigerd (al besloten), niets opnieuw uitgevoerd', nogmaals.status >= 400 && wijzigingen.length === 1, JSON.stringify(nogmaals));
    const j1 = await roep('journaal', {});
    const uitgevoerd = j1.data.rijen?.find((x: any) => x.voorstelId === v1!.id && x.terugdraaibaar);
    check('gedeeld journaal: «besluit» met terugdraaibaar en voorstelId', j1.status === 200 && !!uitgevoerd, JSON.stringify(j1.data.rijen?.slice(0, 2)));
    const terug = await roep('journaal/terugdraaien', { id: uitgevoerd?.id });
    check('terugdraaien via het journaalrecord: oude tijd terug', terug.status === 200 && terug.data.teruggedraaid === true && agendaStand.begin === '2026-12-11T10:00', JSON.stringify(terug));
    const terug2 = await roep('journaal/terugdraaien', { id: v1!.id });
    check('twee keer terugdraaien kan niet', terug2.status >= 400 && wijzigingen.length === 2);
    const v2 = await nieuw('agenda:google:e2:2');
    const afw = await roep('voorstel/besluit', { id: v2!.id, hash: v2!.hash, keuze: 'afwijzen' });
    check('afwijzen: afgewezen, bevestigingId mee, niets uitgevoerd', afw.status === 200 && afw.data.bevestigingId === v2!.id && afw.data.voorstel.status === 'afgewezen' && wijzigingen.length === 2, JSON.stringify(afw.data).slice(0, 300));
    const telA = async () => Number((await sys.query("SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action LIKE 'owner.proactief.journaal.%'", [A])).rows[0].n);
    const voorAudit = await telA();
    const wis = await roep('gegevens/wissen', { wat: ['regels', 'inzichten', 'samenvattingen'] });
    const naAudit = await telA();
    const regelsNa = Number((await sys.query('SELECT count(*)::int AS n FROM app.proactief_regel WHERE user_id = $1', [A])).rows[0].n);
    check('gegevens/wissen: regels, inzichten en briefings weg; journaalrecords blijven (alleen-toevoegen) en krijgen er één bij', wis.status === 200 && regelsNa === 0 && naAudit === voorAudit + 1, JSON.stringify({ wis: wis.data, voorAudit, naAudit, regelsNa }));
    const wisFout = await roep('gegevens/wissen', { wat: ['journaal'] });
    check('gegevens/wissen weigert «journaal»: records van het gedeelde journaal zijn niet te wissen', wisFout.status === 400);
    // «Стоп» voor alle AI (stopAll, POST /api/owner/ai/stop) stopt via bijNoodstop ook de regels van ПАІ en trekt de open voorstellen in.
    const { stopAll } = await import('../../backend/ai-toestemmingen');
    await sys.query("INSERT INTO app.proactief_regel (user_id, soort, aan, bronnen) VALUES ($1, 'prijs-mail', true, '[\"mail:gmail:acc1\"]')", [A]);
    const v3 = await nieuw('agenda:google:e2:3');
    await stopAll(A, A);
    const aanNa = Number((await sys.query('SELECT count(*)::int AS n FROM app.proactief_regel WHERE user_id = $1 AND aan', [A])).rows[0].n);
    const v3Stand = (await sys.query('SELECT status FROM app.ai_bevestiging WHERE id = $1', [v3!.id])).rows[0]?.status;
    check('«Стоп» voor alle AI: regels van ПАІ uit en het open voorstel ingetrokken (bijNoodstop)', aanNa === 0 && v3Stand === 'ingetrokken', JSON.stringify({ aanNa, v3Stand }));
    zetUitvoerDeps(null);

  } finally {
    for (const u of [A, B]) {
      // app.audit is alleen-toevoegen (zo ontworpen): de journaalregels van deze wegwerp-accounts blijven staan.
      for (const t of ['ai_bevestiging', 'ai_grants', 'user_ai_settings', 'agents', 'proactief_regel', 'proactief_instelling']) await sys.query('DELETE FROM app.' + t + ' WHERE user_id = $1', [u]).catch(() => undefined);
      await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [u]).catch(() => undefined);
    }
    zetPoortDeps(null); zetOllamaDeps(null); zetExternDeps(null); zetMailDeps(null); zetAgendaDeps(null); zetTelegramBronDeps(null); zetRuimteDeps(null);
    await closePool();
  }
  return einde();
}
