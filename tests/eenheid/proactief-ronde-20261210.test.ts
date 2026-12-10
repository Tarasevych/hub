// PROACTIEF-002 (10.12.2026) — regels en de cron-ronde van de Proactieve AI-assistent: prijswijziging, overlap in de agenda,
// «Оголошення», idempotentie (tweede ronde = geen dubbele inzichten), wizard niet af = niets gelezen, geen leesrecht = niets
// gelezen, gekozen motor weg = regel stopt zonder stille vervanging, weigering zonder gescheiden rollen, limiet en foutisolatie.
import { randomUUID } from 'node:crypto';
import { checker } from './hulp/nep-google';
import { closePool, getPool } from '../../server/platform/pg';

const { check, einde } = checker('proactief-ronde-20261210');

export async function main(): Promise<number> {
  const { analyseerAdvertentie, domeinenVan } = await import('../../backend/proactief/advertentie-herkenning');
  const { analyseerPrijs, bedragenUit, bedragenInVolgorde } = await import('../../backend/proactief/prijs-herkenning');
  const { overlappen } = await import('../../backend/proactief/agenda-overlap');
  // ---- zuivere regels
  check('bedragen: «€ 59,99» en «1.234,56 EUR»', bedragenUit('Nieuw tarief € 59,99').some((b) => b.waarde === 59.99) && bedragenUit('Totaal 1.234,56 EUR').some((b) => b.waarde === 1234.56));
  const p = analyseerPrijs({ soort: 'prijs-mail', onderwerp: 'Uw nieuwe prijs: € 59,99 i.p.v. € 54,99', afzenderDomein: 'telenet.be', datum: 0, bedragen: bedragenInVolgorde('€ 59,99 i.p.v. € 54,99') });
  check('prijs: «59,99 i.p.v. 54,99» = van 54,99 naar 59,99', p.gewijzigd && p.oud === 54.99 && p.nieuw === 59.99, JSON.stringify(p));
  check('overlap: 10:00-11:00 en 10:30-11:30 = 30 minuten; aansluitend = geen overlap',
    overlappen([{ id: 'a', start: 0, einde: 3600e3 }, { id: 'b', start: 1800e3, einde: 5400e3 }, { id: 'c', start: 5400e3, einde: 7200e3 }]).length === 1
    && overlappen([{ id: 'a', start: 0, einde: 3600e3 }, { id: 'b', start: 1800e3, einde: 5400e3 }])[0].minuten === 30);
  const crit = { sites: ['2dehands.be', 'immoweb.be'], prijsMax: 300000, plaats: 'Gent', trefwoorden: ['appartement'] };
  check('advertentie: Immoweb, Gent, appartement, € 245.000 → treffer', analyseerAdvertentie({ onderwerp: 'Nieuw appartement in Gent € 245.000', afzenderDomein: 'mail.immoweb.be', datum: 0 }, crit).treffer);
  check('advertentie: 2ememain.be telt als 2dehands.be', domeinenVan('2dehands.be').includes('2ememain.be') && analyseerAdvertentie({ onderwerp: 'appartement Gent 900 €', afzenderDomein: '2ememain.be', datum: 0 }, crit).treffer);
  check('advertentie: te duur, andere plaats, andere site → geen treffer',
    analyseerAdvertentie({ onderwerp: 'appartement Gent € 450.000', afzenderDomein: 'immoweb.be', datum: 0 }, crit).reden === 'te-duur'
    && analyseerAdvertentie({ onderwerp: 'appartement Brugge € 200.000', afzenderDomein: 'immoweb.be', datum: 0 }, crit).reden === 'andere-plaats'
    && analyseerAdvertentie({ onderwerp: 'appartement Gent € 200.000', afzenderDomein: 'zimmo.be', datum: 0 }, crit).reden === 'andere-site');

  const { proactiefRonde, proactiefCron } = await import('../../backend/proactief/ronde');
  const { zetPoortDeps } = await import('../../backend/proactief/poort');
  // ---- weigering zonder gescheiden rollen (geen database nodig: er wordt niets gelezen)
  zetPoortDeps({ rollenGescheiden: () => false });
  let gelezen = 0;
  const geweigerd = await proactiefRonde(25, Date.now(), async () => { gelezen++; return ['x']; });
  check('rollen niet gescheiden → ronde weigert, leest zelfs de lijst van accounts niet', geweigerd.ok === false && geweigerd.reden === 'rollen' && gelezen === 0);
  zetPoortDeps(null);
  if (!process.env.DATABASE_URL_APP) { console.log('OVERGESLAGEN proactief-ronde (integratie): geen DATABASE_URL_APP'); return einde(); }

  const { zetMailDeps } = await import('../../backend/proactief/bronnen-mail');
  const { zetAgendaDeps } = await import('../../backend/proactief/bronnen-agenda');
  const { zetMelder } = await import('../../backend/proactief/inzichten');
  const { zetOllamaDeps } = await import('../../backend/proactief/motor-ollama');
  const { verleen, trekIn } = await import('../../backend/proactief/toestemming');
  const { lijstJournaal } = await import('../../backend/proactief/journaal');
  const { auditLijst } = await import('../../server/platform/audit');
  const sys = getPool('systeem');
  const A = 'rd-a-' + randomUUID(), B = 'rd-b-' + randomUUID(), C = 'rd-c-' + randomUUID();
  const nu = Date.now();
  const vlaggen: Record<string, boolean> = { 'proactief-v1': true, 'proactief-prijs-mail-v1': true, 'proactief-agenda-overlap-v1': true };
  zetPoortDeps({ vlaggen: async () => vlaggen as never, rollenGescheiden: () => true });
  const meldingen: Array<{ userId: string; invoer: Record<string, unknown> }> = [];
  zetMelder(async (userId, invoer) => { meldingen.push({ userId, invoer }); return { id: randomUUID() }; });
  let mailLezingen = 0;
  const post: Record<string, Array<{ id: string; onderwerp: string; afzenderDomein: string; datum: number; begin?: string }>> = {
    'mail:gmail:a1': [
      { id: 'm1', onderwerp: 'Wijziging van uw tarief', afzenderDomein: 'telenet.be', datum: nu - 3600e3, begin: 'Vanaf 1 januari betaalt u € 59,99 i.p.v. € 54,99 per maand.' },
      { id: 'm2', onderwerp: 'Nieuw appartement in Gent € 245.000', afzenderDomein: 'immoweb.be', datum: nu - 1800e3 },
      { id: 'm3', onderwerp: 'Vergadering morgen', afzenderDomein: 'werk.example', datum: nu - 600e3 },
    ],
  };
  zetMailDeps({ koppen: async (_u, bron) => { mailLezingen++; return post[bron] || []; } });
  const iso = (t: number) => new Date(t).toISOString();
  const morgen = nu + 86400e3;
  zetAgendaDeps({ items: async () => [
    { id: 'e1', bron: 'google', agendaId: 'primary', titel: 'Tandarts', begin: iso(morgen), einde: iso(morgen + 3600e3), heleDag: false, etag: '"1"', schrijfbaar: true },
    { id: 'e2', bron: 'google', agendaId: 'primary', titel: 'Overleg', begin: iso(morgen + 1800e3), einde: iso(morgen + 5400e3), heleDag: false, etag: '"2"', schrijfbaar: true },
  ] as never });
  zetOllamaDeps({ motoren: async () => [] });

  try {
    for (const u of [A, B, C]) await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [u, { email: u + '@test.invalid', role: 'member', status: 'approved' }]);
    // A: ingericht met regels; B: wizard niet af; C: ingericht met Ollama (dat er niet is)
    await sys.query("INSERT INTO app.proactief_instelling (user_id, ingesteld_op, analyse_motor) VALUES ($1, now(), 'regels'), ($2, NULL, NULL), ($3, now(), 'ollama')", [A, B, C]);
    // Leesrecht via de gedeelde toestemmingen (app.ai_grants, agent ПАІ), niet via een eigen tabel.
    const leesrecht = (u: string) => verleen(null, u, { bron: 'mail:gmail:a1', recht: 'lezen.koppen', termijn: 'altijd' }, null, nu, 'Gmail');
    await leesrecht(A); await leesrecht(C);
    const regel = async (u: string, soort: string, bronnen: string[], criteria: Record<string, unknown>) => String((await sys.query("INSERT INTO app.proactief_regel (user_id, soort, aan, bronnen, criteria, interval_min, volgende_op) VALUES ($1, $2, true, $3::jsonb, $4::jsonb, 60, now() - interval '1 minute') RETURNING id", [u, soort, JSON.stringify(bronnen), JSON.stringify(criteria)])).rows[0].id);
    const rPrijs = await regel(A, 'prijs-mail', ['mail:gmail:a1'], {});
    const rAdv = await regel(A, 'advertenties', ['mail:gmail:a1'], { sites: ['immoweb.be'], plaats: 'Gent', prijsMax: 300000 });
    const rAgenda = await regel(A, 'agenda-overlap', ['agenda:google'], { vensterDagen: 3 });
    await regel(B, 'prijs-mail', ['mail:gmail:a1'], {});
    const rC = await regel(C, 'prijs-mail', ['mail:gmail:a1'], {});

    const t1 = await proactiefRonde(25, nu, async () => [B, A, C]);
    const vanA = meldingen.filter((m) => m.userId === A);
    check('ronde: drie accounts bekeken, A en C hadden werk, B niet', t1.ok && t1.bekeken === 3 && t1.metWerk === 2 && t1.fouten === 0, JSON.stringify(t1));
    check('prijs: één inzicht «ціна зросла» met kanaal proactief, externe sleutel en regelId in meta', vanA.filter((m) => m.invoer.bron === 'proactief:prijs-mail').length === 1
      && vanA.some((m) => m.invoer.kanaal === 'proactief' && /зросла/.test(String(m.invoer.titel)) && String(m.invoer.externeSleutel).startsWith('proactief:prijs-mail:') && (m.invoer.meta as any).regelId === rPrijs));
    check('advertenties: één inzicht voor de Immoweb-melding', vanA.filter((m) => m.invoer.bron === 'proactief:advertenties').length === 1 && vanA.some((m) => (m.invoer.meta as any).regelId === rAdv));
    check('agenda: één inzicht over de overlap van 30 minuten', vanA.filter((m) => m.invoer.bron === 'proactief:agenda-overlap').length === 1 && vanA.some((m) => /30/.test(String(m.invoer.titel)) && (m.invoer.meta as any).regelId === rAgenda));
    check('elk inzicht heeft uitleg, de knop «Відкрити джерело» en een Nederlandse tekst in meta', vanA.every((m) => String(m.invoer.uitleg).length > 20 && (m.invoer.acties as any[]).some((a) => a.id === 'proactief.bron-openen') && !!(m.invoer.meta as any).nl?.titel));
    check('B (wizard niet af): geen melding, geen post gelezen voor B', meldingen.every((m) => m.userId !== B));
    const jB = await sys.query("SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action LIKE 'owner.proactief.journaal.%' AND details->'samenvatting'->>0 LIKE 'Пропущено%'", [B]);
    check('B: één journaalregel «пропущено: майстер не завершено»', Number(jB.rows[0].n) === 1);
    // Het gedeelde journaal (app.audit) krijgt de regels van ПАІ: zichtbaar in het algemene journaal én in de ПАІ-weergave.
    const algemeen = (await auditLijst({ ownerId: B, limit: 50 } as never)).items as Array<{ action?: string }>;
    const eigenJ = await lijstJournaal(B, {});
    check('gedeeld journaal: de regel van ПАІ staat in het algemene journaal (app.audit, owner.proactief.journaal.*)', algemeen.some((x) => String(x.action || '').startsWith('owner.proactief.journaal.')), JSON.stringify(algemeen.slice(0, 2)));
    check('gedeeld journaal: dezelfde regel verschijnt in de ПАІ-weergave (lijstJournaal), met uk- en nl-tekst', eigenJ.rijen.length >= 1 && eigenJ.rijen.every((x) => !!x.samenvatting[0] && !!x.samenvatting[1]));

    // C: Ollama niet ingericht → regel stopt, melding «потрібна ваша дія», geen stille overstap op regels
    const c = (await sys.query('SELECT aan, gestopt_op FROM app.proactief_regel WHERE id = $1', [rC])).rows[0];
    const vanC = meldingen.filter((m) => m.userId === C);
    check('C: gekozen motor (Ollama) niet bruikbaar → regel gestopt, geen prijsinzicht, wel «потрібна ваша дія»', c.aan === false && c.gestopt_op != null && !vanC.some((m) => m.invoer.bron === 'proactief:prijs-mail') && vanC.some((m) => m.invoer.bron === 'proactief:motor' && /Потрібна ваша дія/.test(String(m.invoer.titel))));

    // tweede ronde meteen: regels zijn nog niet aan de beurt; daarna geforceerd: geen dubbele inzichten
    const voor = meldingen.length;
    const lezingenVoor = mailLezingen;
    await proactiefRonde(25, nu + 60e3, async () => [A, B, C]);
    check('ronde 2 binnen het interval: geen post gelezen, geen nieuwe meldingen', mailLezingen === lezingenVoor && meldingen.length === voor);
    await sys.query("UPDATE app.proactief_regel SET volgende_op = now() - interval '1 minute' WHERE user_id = $1", [A]);
    await proactiefRonde(25, nu + 120e3, async () => [A]);
    check('ronde 3 (zelfde post opnieuw): idempotent, geen enkele nieuwe melding', meldingen.length === voor, String(meldingen.length - voor));
    const jB2 = await sys.query("SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action LIKE 'owner.proactief.journaal.%' AND details->'samenvatting'->>0 LIKE 'Пропущено%'", [B]);
    check('B: ook na drie rondes nog steeds één regel «пропущено» (hoogstens één per dag)', Number(jB2.rows[0].n) === 1);

    // leesrecht ingetrokken → niets gelezen
    await trekIn(null, A, { bron: 'mail:gmail:a1' });
    await sys.query("UPDATE app.proactief_regel SET volgende_op = now() - interval '1 minute' WHERE user_id = $1", [A]);
    post['mail:gmail:a1'].push({ id: 'm4', onderwerp: 'Nieuwe prijs € 70,00', afzenderDomein: 'proximus.be', datum: nu });
    const l4 = mailLezingen;
    await proactiefRonde(25, nu + 180e3, async () => [A]);
    check('zonder geldige «lezen.koppen» wordt de postbus niet gelezen', mailLezingen === l4);

    // «Стоп» voor alle AI (app.user_ai_settings.blocked_at): ook met een geldig leesrecht leest ПАІ niets.
    await leesrecht(A);
    await sys.query("INSERT INTO app.user_ai_settings (user_id, blocked_at) VALUES ($1, now()) ON CONFLICT (user_id) DO UPDATE SET blocked_at = now()", [A]);
    await sys.query("UPDATE app.proactief_regel SET volgende_op = now() - interval '1 minute' WHERE user_id = $1", [A]);
    const l5 = mailLezingen;
    await proactiefRonde(25, nu + 200e3, async () => [A]);
    check('geblokkeerd (blocked_at): ronde leest niets, ook met een geldige toestemming', mailLezingen === l5);
    await sys.query("UPDATE app.user_ai_settings SET blocked_at = NULL WHERE user_id = $1", [A]);

    // limiet en foutisolatie
    zetMailDeps({ koppen: async () => { throw new Error('IMAP weg'); } });
    await leesrecht(A);
    await sys.query("UPDATE app.proactief_regel SET volgende_op = now() - interval '1 minute', aan = true WHERE user_id IN ($1, $2)", [A, C]);
    await sys.query("UPDATE app.proactief_instelling SET analyse_motor = 'regels' WHERE user_id = $1", [C]);
    const t4 = await proactiefRonde(1, nu + 240e3, async () => [A, C]);
    check('limiet 1: na één account met werk stopt de ronde; een kapotte postbus breekt de ronde niet', t4.ok && t4.metWerk === 1 && t4.bekeken === 1 && t4.fouten === 0, JSON.stringify(t4));
    const jFout = await sys.query("SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action = 'owner.proactief.journaal.fout'", [A]);
    check('kapotte postbus staat als «fout» in het journaal, zonder inhoud', Number(jFout.rows[0].n) >= 1);
    const cron = await proactiefCron({ payload: { limiet: 2 } });
    check('cron-handler geeft 200 met de telling', cron.statusCode === 200 && JSON.parse(cron.body).ok === true);
    const inhoud = await sys.query("SELECT count(*)::int AS n FROM app.audit WHERE owner_id = ANY($1) AND action LIKE 'owner.proactief.%' AND (details::text ILIKE '%telenet%tarief%' OR details::text ILIKE '%Vanaf 1 januari%')", [[A, C]]);
    check('het journaal bevat geen onderwerpen of tekst van brieven', Number(inhoud.rows[0].n) === 0);
  } finally {
    for (const u of [A, B, C]) {
      // app.audit is alleen-toevoegen (zo ontworpen): de journaalregels van deze wegwerp-accounts blijven staan.
      for (const t of ['ai_bevestiging', 'ai_grants', 'user_ai_settings', 'agents', 'proactief_regel', 'proactief_instelling']) await sys.query('DELETE FROM app.' + t + ' WHERE user_id = $1', [u]).catch(() => undefined);
      await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [u]).catch(() => undefined);
    }
    zetPoortDeps(null); zetMailDeps(null); zetAgendaDeps(null); zetMelder(null); zetOllamaDeps(null);
    await closePool();
  }
  return einde();
}
