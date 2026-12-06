// DOMEIN-001, Віха 4, частина 4.3 — випробування маршрутів DNS власного домену, межі частоти, журналу й межі знімків (міграція 0347).
// DOMEIN-001, mijlpaal 4, deel 4.3 — tests voor DNS-routes, frequentiegrens, journaal en de grens van momentopnamen (migratie 0347).
// Частина А — підставні джерела; частина Б — справжня база PostgreSQL. · Deel A met nepbronnen; deel B met de echte database.
import { DNS_PADEN, eigenDomeinDnsRoutes, maakDnsDienst, type DnsBronnen, type DomeinRij } from '../../backend/eigen-domein-dns';
import { EIGEN_API_VERBODEN } from '../../backend/eigen-domein-brug';
import { normaliseerRecord, type DnsAanbieder, type DnsRecord, type DnsWijzigingPlan } from '../../backend/dns-aanbieders/poort';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };

const ZONE = 'voorbeeld.nl';
const DID = '11111111-2222-4333-8444-555555555555';
const MID = '99999999-2222-4333-8444-555555555555';
const r = (naam: string, type: string, waarde: string, prioriteit?: number) => normaliseerRecord({ naam, type, waarde, ttl: 3600, prioriteit } as DnsRecord, ZONE);

function nep(o: { vlag?: boolean; limietOk?: boolean; koppeling?: boolean; aanbieder?: 'nep' | 'handmatig'; momentFaalt?: boolean } = {}) {
  const log: string[] = [];
  const audits: Array<{ actie: string; details: Record<string, unknown> }> = [];
  let zone: DnsRecord[] = [r('@', 'A', '192.0.2.1'), r('@', 'MX', 'mx.ander.nl', 10), r('www', 'CNAME', 'oud.voorbeeld.nl')];
  const momenten = new Map<string, DnsRecord[]>([[MID, [r('@', 'A', '192.0.2.1')]]]);
  const domein: DomeinRij = { id: DID, userId: 'u1', ruimte: 'prive', domeinAscii: ZONE, status: 'actief', dnsKoppelingId: o.koppeling ? 'k' : null };
  const aanbieder: DnsAanbieder = {
    id: 'desec',
    leesZone: async () => { log.push('lees'); return zone.map((x) => ({ ...x })); },
    pasToe: async (_z: string, p: DnsWijzigingPlan) => { log.push('schrijf'); const weg = new Set(p.verwijderen.map((x) => `${x.naam}|${x.type}|${x.waarde}`)); zone = [...zone.filter((x) => !weg.has(`${x.naam}|${x.type}|${x.waarde}`)), ...p.toevoegen]; },
  };
  let n = 0;
  const b: DnsBronnen = {
    vlagAan: async () => o.vlag !== false,
    domein: async (u, id) => (u === 'u1' && id === DID ? domein : null),
    aanbieder: async () => (o.koppeling ? (() => { throw Object.assign(new Error('x'), { code: 'X' }); })() : o.aanbieder === 'nep' ? aanbieder : null),
    momentopnameOpslaan: async (_d, bron, records) => { log.push(`moment:${bron}`); if (o.momentFaalt) throw new Error('db'); const id = `aaaaaaaa-2222-4333-8444-${String(++n).padStart(12, '0')}`; momenten.set(id, records); return id; },
    momentopname: async (_d, id) => momenten.get(id) ?? null,
    laatsteMomentopname: async () => [r('@', 'A', '192.0.2.1'), r('www', 'CNAME', 'oud.voorbeeld.nl')],
    momentopnamen: async () => [...momenten.keys()].map((id) => ({ id, bron: 'x', samenvatting: '', aangemaaktOp: '', aantal: 1 })),
    rateLimit: async (s) => { log.push(`limiet:${s}`); return o.limietOk === false ? { ok: false, retryAfter: 42 } : { ok: true }; },
    audit: async (_u, actie, _r, details) => { audits.push({ actie, details }); },
    beschikbaarheid: async (d) => ({ domein: d, stand: 'vrij', bron: 'rdap', rdapServer: 'rdap.sidn.nl' }),
  };
  return { b, log, audits, zone: () => zone, momenten };
}
const gewenst = [{ naam: '@', type: 'A', waarde: '192.0.2.1' }, { naam: 'www', type: 'CNAME', waarde: 'nieuw.voorbeeld.nl' }, { naam: '_dmarc', type: 'TXT', waarde: 'v=DMARC1; p=none' }];

export async function main() {
  // ------------------------------------------------------------------------------------------- A: dienst
  {
    const { b } = nep({ vlag: false });
    const d = maakDnsDienst(b);
    const uit = await Promise.all([d.plan, d.toepassen, d.herstel, d.bind, d.momentopnamen, d.beschikbaarheid].map((f) => f({ userId: 'u1', body: { domeinId: DID } })));
    check('vlag uit: alle zes paden → 404', uit.every((x) => x.status === 404));
  }
  {
    const { b } = nep({ limietOk: false });
    const u = await maakDnsDienst(b).toepassen({ userId: 'u1', body: { domeinId: DID, gewenst } });
    check('frequentiegrens → 429 met retryAfter', u.status === 429 && u.data.retryAfter === 42);
  }
  {
    const { b } = nep();
    const d = maakDnsDienst(b);
    check('ongeldig domeinId → 400', (await d.plan({ userId: 'u1', body: { domeinId: 'x' } })).status === 400);
    check('domein van een ander → 404', (await d.plan({ userId: 'u2', body: { domeinId: DID, gewenst } })).status === 404);
    check('te veel gewenste records → 400', (await d.plan({ userId: 'u1', body: { domeinId: DID, gewenst: Array.from({ length: 201 }, () => gewenst[0]) } })).data.error === 'DNS_GEWENST_ONGELDIG');
    check('record buiten de zone → 400', (await d.plan({ userId: 'u1', body: { domeinId: DID, gewenst: [{ naam: 'kwaad.example.', type: 'A', waarde: '192.0.2.1' }] } })).data.error === 'DNS_NAAM_BUITEN_ZONE');
  }
  {
    const { b, log } = nep();
    const u = await maakDnsDienst(b).plan({ userId: 'u1', body: { domeinId: DID, gewenst } });
    const plan = u.data.plan as { samenvatting: string; handmatig: boolean; kaarten: unknown[] };
    check('plan zonder koppeling: handmatig, kaarten, uit laatste momentopname', u.status === 200 && plan.handmatig && plan.kaarten.length === 3 && plan.samenvatting === '+2 −1 =1', plan.samenvatting);
    check('plan schrijft niets en maakt geen momentopname', !log.some((l) => l.startsWith('moment') || l === 'schrijf'));
  }
  {
    const { b, log, audits, zone } = nep({ aanbieder: 'nep' });
    const d = maakDnsDienst(b);
    const zonder = await d.toepassen({ userId: 'u1', body: { domeinId: DID, gewenst } });
    check('toepassen zonder «verwacht» → 409 DNS_PLAN_VEROUDERD met actueel plan', zonder.status === 409 && zonder.data.error === 'DNS_PLAN_VEROUDERD' && !log.includes('schrijf'));
    const sam = (zonder.data.plan as { samenvatting: string }).samenvatting;
    log.length = 0;
    const met = await d.toepassen({ userId: 'u1', body: { domeinId: DID, gewenst, verwacht: sam } });
    check('toepassen: momentopname vóór schrijven, daarna controle', met.status === 200 && log.indexOf('moment:voor_wijziging') < log.indexOf('schrijf') && log.lastIndexOf('lees') > log.indexOf('schrijf') && met.data.gecontroleerd === true, log.join(','));
    check('toepassen: MX van een ander blijft staan', zone().some((x) => x.type === 'MX') && zone().some((x) => x.naam === '_dmarc.voorbeeld.nl'));
    const a = audits.find((x) => x.actie === 'owner.domein.dns.toegepast');
    check('journaal: alleen codes en tellers, geen recordwaarden', !!a && !JSON.stringify(a.details).includes('DMARC1') && !JSON.stringify(a.details).includes('nieuw.voorbeeld') && a.details.domein === ZONE);
  }
  {
    const { b, log } = nep({ aanbieder: 'nep', momentFaalt: true });
    const d = maakDnsDienst(b);
    const sam = ((await d.plan({ userId: 'u1', body: { domeinId: DID, gewenst } })).data.plan as { samenvatting: string }).samenvatting;
    const u = await d.toepassen({ userId: 'u1', body: { domeinId: DID, gewenst, verwacht: sam } });
    check('momentopname mislukt → 500, niets geschreven', u.status === 500 && u.data.error === 'DNS_MOMENTOPNAME_MISLUKT' && !log.includes('schrijf'));
  }
  {
    const { b, log, zone } = nep({ aanbieder: 'nep' });
    const d = maakDnsDienst(b);
    check('herstel: onbekende momentopname → 404', (await d.herstel({ userId: 'u1', body: { domeinId: DID, momentopnameId: '00000000-2222-4333-8444-555555555555' } })).status === 404);
    const eerst = await d.herstel({ userId: 'u1', body: { domeinId: DID, momentopnameId: MID } });
    check('herstel zonder «verwacht» → 409', eerst.status === 409 && !log.includes('schrijf'));
    const sam = (eerst.data.plan as { samenvatting: string }).samenvatting;
    const u = await d.herstel({ userId: 'u1', body: { domeinId: DID, momentopnameId: MID, verwacht: sam } });
    check('herstel: zone gelijk aan momentopname, eerst momentopname «herstel»', u.status === 200 && u.data.gecontroleerd === true && zone().length === 1 && log.indexOf('moment:herstel') < log.indexOf('schrijf'), `${sam} ${zone().length}`);
  }
  {
    const { b, log } = nep({ aanbieder: 'nep' });
    const d = maakDnsDienst(b);
    const uit = await d.bind({ userId: 'u1', body: { domeinId: DID, actie: 'uitvoer' } });
    check('BIND uitvoer: bestand van de huidige zone', uit.status === 200 && String(uit.data.tekst).startsWith('$ORIGIN voorbeeld.nl.') && uit.data.bestandsnaam === 'voorbeeld.nl.zone');
    const inv = await d.bind({ userId: 'u1', body: { domeinId: DID, actie: 'invoer', tekst: '$ORIGIN voorbeeld.nl.\n@ 3600 IN A 192.0.2.9\n' } });
    check('BIND invoer: momentopname «bind_import» en verschil, zonder schrijven', inv.status === 200 && log.includes('moment:bind_import') && !log.includes('schrijf') && (inv.data.records as unknown[]).length === 1);
    check('BIND: onbekende actie en te lange tekst → 400', (await d.bind({ userId: 'u1', body: { domeinId: DID, actie: 'x' } })).status === 400 && (await d.bind({ userId: 'u1', body: { domeinId: DID, actie: 'invoer', tekst: 'a'.repeat(262145) } })).status === 400);
  }
  {
    const { b } = nep({ koppeling: true });
    const { geenKoppelingen } = await import('../../backend/eigen-domein-dns-bronnen');
    const u = await maakDnsDienst({ ...b, aanbieder: geenKoppelingen }).plan({ userId: 'u1', body: { domeinId: DID, gewenst } });
    check('koppeling zonder adapter → 501 DNS_AANBIEDER_NIET_BESCHIKBAAR', u.status === 501 && u.data.error === 'DNS_AANBIEDER_NIET_BESCHIKBAAR');
  }
  {
    const { b, audits, log } = nep();
    const u = await maakDnsDienst(b).beschikbaarheid({ userId: 'u1', body: { domein: 'vrij.nl' } });
    check('beschikbaarheid: uitslag en journaal met stand, eigen grens', u.status === 200 && (u.data.uitslag as { stand: string }).stand === 'vrij' && audits.some((a) => a.actie === 'owner.domein.rdap.gecontroleerd' && a.details.stand === 'vrij') && log.includes('limiet:eigen-domein-beschikbaarheid:u1'));
  }
  // ------------------------------------------------------------------------------------------- A: routes
  {
    const { b } = nep({ aanbieder: 'nep' });
    let stapOp = 0;
    const routes = eigenDomeinDnsRoutes({
      requireSession: async (ev) => (ev as { auth: never }).auth,
      sterkeStapOp: async () => { stapOp++; return { status: 403, error: 'STEP_UP_REQUIRED' }; },
      respond: (d, s = 200) => ({ status: s, d }), fail: (m, s = 400) => ({ status: s, error: m }), body: (x) => (x || {}) as Record<string, unknown>,
      bronnen: () => b,
    }) as unknown as Record<string, Array<(c: unknown) => Promise<{ status: number; error?: string }>>>;
    const roep = (pad: string, auth: unknown, body: unknown = { domeinId: DID, gewenst }) => routes[`POST ${pad}`]![0]!({ event: { auth }, body });
    const goed = { user: { id: 'u1', status: 'approved' }, service: 'hub', session: { scope: 'ecosystem' } };
    check('routes: zeven paden geregistreerd (ook lijst, deel 4.9)', Object.keys(routes).length === 7 && Object.values(DNS_PADEN).every((p) => routes[`POST ${p}`]));
    check('route: sessie van een eigen domein → 404', (await roep(DNS_PADEN.plan, { ...goed, session: { scope: 'eigen_domein', eigenDomeinId: DID } })).status === 404);
    check('route: dienst mail → 403', (await roep(DNS_PADEN.plan, { ...goed, service: 'mail' })).status === 403);
    check('route: zonder sessie → 401', (await roep(DNS_PADEN.plan, { errorCode: 'OWNER_SESSION_INVALID' })).status === 401);
    check('route: plan zonder sterke bevestiging → 200', (await roep(DNS_PADEN.plan, goed)).status === 200 && stapOp === 0);
    const t = await roep(DNS_PADEN.toepassen, goed);
    const h = await roep(DNS_PADEN.herstel, goed, { domeinId: DID, momentopnameId: MID });
    check('route: toepassen en herstel vragen sterke bevestiging', t.error === 'STEP_UP_REQUIRED' && h.error === 'STEP_UP_REQUIRED' && stapOp === 2);
    const { b: uitB } = nep({ vlag: false });
    const uitR = eigenDomeinDnsRoutes({ requireSession: async () => goed as never, sterkeStapOp: async () => { stapOp++; return { status: 403 }; }, respond: (d) => d, fail: (m, s) => ({ status: s, error: m }), body: (x) => (x || {}) as Record<string, unknown>, bronnen: () => uitB }) as unknown as Record<string, Array<(c: unknown) => Promise<{ status: number }>>>;
    const voor = stapOp;
    check('route: vlag uit → 404 nog vóór de sterke bevestiging', (await uitR[`POST ${DNS_PADEN.toepassen}`]![0]!({ event: {}, body: {} })).status === 404 && stapOp === voor);
  }
  check('brug: DNS- en beschikbaarheidspaden verboden op een eigen domein', Object.values(DNS_PADEN).every((p) => EIGEN_API_VERBODEN.test(p)) && !EIGEN_API_VERBODEN.test('/api/owner/domeinenlijst'));

  // ------------------------------------------------------------------------------------------- B: echte database
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN B: geen DATABASE_URL');
  } else {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { pgDnsBronnen } = await import('../../backend/eigen-domein-dns-bronnen');
    const pool = getPool('systeem');
    const ascii = 'dns-routes-proef.nl';
    const userId = 'domein-001-dns-proef';
    await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
    try {
      const { rows: [d] } = await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token, status, txt_bevestigd_op) VALUES ($1, 'technisch', $2, $2, $3, 'actief', now()) RETURNING id::text AS id`, [userId, ascii, `mr-domein-v1=${'c'.repeat(43)}`]);
      const bron = pgDnsBronnen();
      const rij = await bron.domein(userId, d.id);
      check('B: domein gevonden in ruimte «technisch»', rij?.ruimte === 'technisch' && rij.domeinAscii === ascii && rij.dnsKoppelingId === null);
      check('B: domein van een ander niet gevonden', (await bron.domein('iemand-anders', d.id)) === null);
      const zr = (i: number) => [normaliseerRecord({ naam: '@', type: 'A', waarde: `192.0.2.${i}`, ttl: 3600 } as DnsRecord, ascii)];
      const ids: string[] = [];
      for (let i = 1; i <= 25; i++) ids.push(await bron.momentopnameOpslaan(rij!, 'voor_wijziging', zr(i), `+0 −0 =${i}`));
      const telling = Number((await pool.query('SELECT count(*) AS n FROM app.eigen_domein_dns_momentopnamen WHERE domein_id = $1::uuid', [d.id])).rows[0].n);
      check('B: 25 momentopnamen → 20 bewaard (migratie 0347)', telling === 20, String(telling));
      check('B: de oudste vijf vervallen, de nieuwste blijft', (await bron.momentopname(rij!, ids[0]!)) === null && (await bron.momentopname(rij!, ids[4]!)) === null && (await bron.momentopname(rij!, ids[5]!)) !== null);
      check('B: laatste momentopname = nummer 25', (await bron.laatsteMomentopname(rij!))?.[0]?.waarde === '192.0.2.25');
      const lijst = await bron.momentopnamen(rij!);
      check('B: lijst nieuwste eerst, met aantal en UTC-tijd', lijst.length === 20 && lijst[0]!.id === ids[24] && lijst[0]!.aantal === 1 && /Z$/.test(lijst[0]!.aangemaaktOp));
      await pool.query("UPDATE app.eigen_domein_beleid SET max_momentopnamen_per_domein = 5 WHERE sleutel = 'standaard'");
      try {
        await bron.momentopnameOpslaan(rij!, 'handmatig', zr(99), 'x');
        const n2 = Number((await pool.query('SELECT count(*) AS n FROM app.eigen_domein_dns_momentopnamen WHERE domein_id = $1::uuid', [d.id])).rows[0].n);
        check('B: grens volgt het beleid (5)', n2 === 5, String(n2));
      } finally { await pool.query("UPDATE app.eigen_domein_beleid SET max_momentopnamen_per_domein = 20 WHERE sleutel = 'standaard'"); }
      const { rows: [f] } = await pool.query("SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'eigen_domein_dns_momentopnamen_snoeien'");
      check('B: snoeifunctie SECURITY DEFINER met vaste search_path', f?.prosecdef === true && String(f?.proconfig).includes('search_path=pg_catalog, app'));
      // hele dienst op de echte tabel, handmatige modus
      const dienst = maakDnsDienst({ ...bron, vlagAan: async () => true, rateLimit: async () => ({ ok: true }), audit: async () => undefined });
      const p = await dienst.plan({ userId, body: { domeinId: d.id, gewenst: [{ naam: 'www', type: 'CNAME', waarde: 'doel.voorbeeld.nl' }] } });
      check('B: plan in handmatige modus uit de laatste momentopname', p.status === 200 && (p.data.plan as { handmatig: boolean; samenvatting: string }).samenvatting === '+1 −0 =0', JSON.stringify(p.data).slice(0, 120));
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-routes)`);
  return mis ? 1 : 0;
}
