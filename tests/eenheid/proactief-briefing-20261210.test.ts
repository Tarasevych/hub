// PROACTIEF-002 (10.12.2026) — ochtendbriefing van ПАІ via het BESTAANDE Telegram-pad (naarTelegrams) en de stille uren van de mens:
//   1. zonder gekozen briefingtijd: geen briefing (geen standaardtijd);
//   2. tijdens de stille uren: NIETS verstuurd, status «uitgesteld» tot het einde van de stilte; daarna verstuurt de volgende ronde één keer;
//   3. standaard alleen aantallen en tijden in Telegram; titels alleen met «telegramTitels»;
//   4. vlag Telegram uit of telegram-v2 uit → «vlag-uit»; chat zonder recht «Сповіщення» → «geen-recht»; geen chat → «geen-chat»;
//   5. de briefing komt als kaart in het meldingencentrum (proactief:briefing:<datum>) en in het gedeelde journaal; route «briefing».
import { randomUUID } from 'node:crypto';
import { checker } from './hulp/nep-google';
import { closePool, getPool } from '../../server/platform/pg';

export async function main(): Promise<number> {
  const { check, einde } = checker('proactief-briefing-20261210');
  const { telegramTekst, lokaal } = await import('../../backend/proactief/briefing');
  const nep = { datum: '2026-12-10', gegenereerdOp: 0, telegram: { status: 'niet-gevraagd' as const }, blokken: [
    { soort: 'agenda' as const, titel: ['', ''] as [string, string], items: [{ tijd: '09:00', tekst: 'Tandarts' }, { tijd: '09:30', tekst: 'Overleg' }] },
    { soort: 'overlap' as const, titel: ['', ''] as [string, string], items: [{ tijd: '09:00', tekst: 'x' }] },
    { soort: 'voorstellen' as const, titel: ['', ''] as [string, string], items: [] },
    { soort: 'post' as const, titel: ['', ''] as [string, string], items: [{ tijd: null, tekst: 'Зміни цін: 2 / Prijswijzigingen: 2' }, { tijd: null, tekst: 'Оголошення: 1 / Zoekertjes: 1' }] },
  ] };
  const zonder = telegramTekst(nep, false, 'beide');
  check('Telegram standaard: aantallen en tijden, GEEN titels', /Події сьогодні: 2 \(перша о 09:00\)/.test(zonder) && /Afspraken vandaag: 2/.test(zonder) && !/Tandarts/.test(zonder) && /Зміни цін: 2/.test(zonder), zonder);
  check('met «telegramTitels»: titels erbij', /Tandarts/.test(telegramTekst(nep, true, 'uk')));
  check('lokale tijd Europe/Brussels: 10.12.2026 07:30 UTC = 08:30', lokaal(Date.UTC(2026, 11, 10, 7, 30)).tijd === '08:30' && lokaal(Date.UTC(2026, 11, 10, 23, 30)).datum === '2026-12-11');
  if (!process.env.DATABASE_URL_APP) { console.log('OVERGESLAGEN proactief-briefing (integratie): geen DATABASE_URL_APP'); return einde(); }

  const { briefingRonde, briefingVoorRoute, zetBriefingDeps } = await import('../../backend/proactief/briefing');
  const { zetPoortDeps } = await import('../../backend/proactief/poort');
  const { zetAgendaDeps } = await import('../../backend/proactief/bronnen-agenda');
  const { zetMelder } = await import('../../backend/proactief/inzichten');
  const { leesInstelling } = await import('../../backend/proactief/instellen');
  const { metGebruiker } = await import('../../backend/proactief/poort');
  const sys = getPool('systeem');
  const A = 'br-a-' + randomUUID();
  const vlaggen: Record<string, boolean> = { 'proactief-v1': true, 'proactief-briefing-v1': true, 'proactief-briefing-telegram-v1': true };
  let tgV2 = true;
  zetPoortDeps({ vlaggen: async () => vlaggen as never, rollenGescheiden: () => true, telegramV2: async () => tgV2 });
  const meldingen: Array<Record<string, unknown>> = [];
  zetMelder(async (_u, invoer) => { meldingen.push(invoer); return { id: randomUUID() }; });
  const nu0 = Date.now();
  const iso = (t: number) => new Date(t).toISOString();
  zetAgendaDeps({ items: async () => [
    { id: 'e1', bron: 'google', agendaId: 'primary', titel: 'Tandarts', begin: iso(nu0 + 60e3), einde: iso(nu0 + 3600e3), heleDag: false, etag: '"1"', schrijfbaar: true },
    { id: 'e2', bron: 'google', agendaId: 'primary', titel: 'Overleg', begin: iso(nu0 + 1800e3), einde: iso(nu0 + 5400e3), heleDag: false, etag: '"2"', schrijfbaar: true },
  ] as never });
  const verstuurd: string[] = [];
  let koppelingen: Array<{ rechten: string[] }> = [{ rechten: ['meldingen'] }];
  // Stilte van 00:00 tot over drie minuten (lokale klok, zoals stilTot rekent): zo blijft alles op dezelfde dag.
  const over3 = new Date(nu0 + 3 * 60e3);
  const totTekst = String(over3.getHours()).padStart(2, '0') + ':' + String(over3.getMinutes()).padStart(2, '0');
  let stil: unknown = { aan: true, van: '00:00', tot: totTekst };
  zetBriefingDeps({ stuur: async (_u, inhoud) => { verstuurd.push(inhoud('beide')); return 1; }, koppelingen: async () => koppelingen, voorkeuren: async () => ({ stil } as never) });
  const telJ = async (actie: string) => Number((await sys.query('SELECT count(*)::int AS n FROM app.audit WHERE owner_id = $1 AND action = $2', [A, actie])).rows[0].n);

  try {
    await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [A, { email: A + '@test.invalid', role: 'member', status: 'approved' }]);
    await sys.query("INSERT INTO app.proactief_instelling (user_id, ingesteld_op, analyse_motor, briefing_tijd) VALUES ($1, now(), 'regels', NULL)", [A]);
    await sys.query("INSERT INTO app.proactief_regel (user_id, soort, aan, bronnen) VALUES ($1, 'ochtend-briefing', true, '[\"agenda:google\"]')", [A]);
    const inst = () => metGebruiker(A, (q) => leesInstelling(q, A));

    check('zonder gekozen briefingtijd: geen briefing (geen standaardtijd)', (await briefingRonde(A, await inst(), vlaggen as never, nu0)) === false && meldingen.length === 0);
    await sys.query("UPDATE app.proactief_instelling SET briefing_tijd = '00:00' WHERE user_id = $1", [A]);

    // stille uren
    const r1 = await briefingRonde(A, await inst(), vlaggen as never, nu0);
    const b1 = await briefingVoorRoute(A, undefined, nu0);
    check('stille uren: briefing gemaakt, Telegram NIET verstuurd, status «uitgesteld» met einde', r1 && verstuurd.length === 0 && b1?.telegram.status === 'uitgesteld' && (b1.telegram as { tot: number }).tot > nu0, JSON.stringify(b1?.telegram));
    check('briefing: afspraken van vandaag en de overlap', b1!.blokken.find((x) => x.soort === 'agenda')!.items.length === 2 && b1!.blokken.find((x) => x.soort === 'overlap')!.items.length === 1);
    check('kaart in het meldingencentrum met sleutel proactief:briefing:<datum>', meldingen.some((m) => m.externeSleutel === 'proactief:briefing:' + lokaal(nu0).datum && m.kanaal === 'proactief'));
    const tot = (b1!.telegram as { tot: number }).tot;
    check('nog stil: volgende ronde verstuurt niets', (await briefingRonde(A, await inst(), vlaggen as never, nu0 + 60e3)) === false && verstuurd.length === 0);
    stil = { aan: false, van: '00:00', tot: totTekst };
    const tj0 = await telJ('owner.proactief.journaal.telegram');
    const r2 = await briefingRonde(A, await inst(), vlaggen as never, tot + 1000);
    const b2 = await briefingVoorRoute(A, lokaal(nu0).datum, tot + 1000);
    check('na de stilte: één keer verstuurd via het Telegram-pad, status «verstuurd»', r2 && verstuurd.length === 1 && b2?.telegram.status === 'verstuurd', JSON.stringify(b2?.telegram));
    check('in Telegram geen titels (standaard), wel aantallen', !/Tandarts|Overleg/.test(verstuurd[0]) && /Події сьогодні: 2/.test(verstuurd[0]), verstuurd[0]);
    check('gedeeld journaal: regel «telegram» erbij', (await telJ('owner.proactief.journaal.telegram')) === tj0 + 1);
    check('daarna: geen tweede briefing of verzending op dezelfde dag', (await briefingRonde(A, await inst(), vlaggen as never, tot + 120e3)) === false && verstuurd.length === 1);
    check('route: andere dag zonder bewaarde briefing → null (400)', (await briefingVoorRoute(A, '2020-01-01', nu0)) === null && (await briefingVoorRoute(A, 'gisteren', nu0)) === null);

    // vlaggen en rechten (nieuwe dag: toestand leeg maken)
    const is = (t: { status: string; reden?: string }, reden: string) => t.status === 'overgeslagen' && t.reden === reden;
    const opnieuw = async (): Promise<{ status: string; reden?: string }> => { await sys.query("UPDATE app.proactief_regel SET toestand = '{}'::jsonb WHERE user_id = $1", [A]); await briefingRonde(A, await inst(), vlaggen as never, tot + 200e3); return (await briefingVoorRoute(A, undefined, tot + 200e3))!.telegram as { status: string; reden?: string }; };
    tgV2 = false;
    check('telegram-v2 uit → «overgeslagen: vlag-uit», niets verstuurd', is(await opnieuw(), 'vlag-uit') && verstuurd.length === 1);
    tgV2 = true; vlaggen['proactief-briefing-telegram-v1'] = false;
    check('vlag briefing-telegram uit → «vlag-uit»', is(await opnieuw(), 'vlag-uit') && verstuurd.length === 1);
    vlaggen['proactief-briefing-telegram-v1'] = true; koppelingen = [{ rechten: ['aanmelden'] }];
    check('chat zonder recht «Сповіщення» → «geen-recht»', is(await opnieuw(), 'geen-recht') && verstuurd.length === 1);
    koppelingen = [];
    check('geen gekoppelde chat → «geen-chat»', is(await opnieuw(), 'geen-chat') && verstuurd.length === 1);
    vlaggen['proactief-briefing-v1'] = false;
    await sys.query("UPDATE app.proactief_regel SET toestand = '{}'::jsonb WHERE user_id = $1", [A]);
    check('briefingvlag uit → geen briefing', (await briefingRonde(A, await inst(), vlaggen as never, tot + 300e3)) === false);
  } finally {
    for (const t of ['proactief_regel', 'proactief_instelling']) await sys.query('DELETE FROM app.' + t + ' WHERE user_id = $1', [A]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [A]).catch(() => undefined);
    zetPoortDeps(null); zetAgendaDeps(null); zetMelder(null); zetBriefingDeps(null);
    await closePool();
  }
  return einde();
}
