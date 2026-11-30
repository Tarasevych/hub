// DOMEIN-001, Віха 4, частина 4.10 — випробування живих станів, значка сайту й піддоменів. Мережа лише підставна:
// жодного справжнього звернення назовні. Частина Б — справжня база PostgreSQL.
// DOMEIN-001, mijlpaal 4, deel 4.10 — tests van live standen, favicon en subdomeinen; alleen nepnetwerk; deel B met de echte database.
import {
  STAND_PADEN, isOpenbaarAdres, standHost, maakStandDienst, eigenDomeinStandRoutes, variabelenUitOmgeving,
  type StandBronnen, type DomeinNet, type HttpsAntwoord,
} from '../../backend/eigen-domein-stand';
import { EIGEN_API_VERBODEN } from '../../backend/eigen-domein-brug';
import type { DomeinRij } from '../../backend/eigen-domein-dns';
import { ACTIE_LABELS } from '../../shared/beheer-journaal';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const DID = '11111111-2222-4333-8444-555555555555';
const Z = 'voorbeeld.nl';
const NU = Date.parse('2026-11-30T12:00:00Z');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

type Zone = Record<string, { a?: string[]; aaaa?: string[]; cname?: string[]; mx?: Array<{ exchange: string; priority: number }> }>;
function nepNet(zone: Zone, o: { cert?: Record<string, { geldigTot: string; geautoriseerd: boolean; fout?: string } | 'weg'>; https?: Record<string, HttpsAntwoord | 'weg'> } = {}) {
  const log: string[] = [];
  const net: DomeinNet = {
    a: async (h) => { log.push(`a:${h}`); const v = zone[h]?.a; if (!v) throw Object.assign(new Error('ENODATA'), { code: 'ENODATA' }); return v; },
    aaaa: async (h) => { const v = zone[h]?.aaaa; if (!v) throw new Error('ENODATA'); return v; },
    cname: async (h) => { const v = zone[h]?.cname; if (!v) throw new Error('ENODATA'); return v; },
    mx: async (h) => { const v = zone[h]?.mx; if (!v) throw new Error('ENODATA'); return v; },
    cert: async (ip, host) => { log.push(`cert:${ip}:${host}`); const c = o.cert?.[host]; if (!c || c === 'weg') throw new Error('ECONNREFUSED'); return c; },
    https: async (ip, host, pad, max) => { log.push(`https:${ip}:${host}${pad}:${max}`); const a = o.https?.[`${host}${pad}`]; if (!a || a === 'weg') throw new Error('ETIMEDOUT'); return a; },
  };
  return { net, log };
}
function bronnen(net: DomeinNet, o: { vlag?: boolean; status?: string; ipv4?: string; cname?: string; subs?: Array<{ ascii: string; unicode: string; dienst: string }> } = {}) {
  const log: string[] = []; const audits: string[] = []; const subs = [...(o.subs || [])];
  const d: DomeinRij = { id: DID, userId: 'u1', ruimte: 'prive', domeinAscii: Z, status: o.status || 'actief', dnsKoppelingId: null };
  const b: StandBronnen = {
    vlagAan: async () => o.vlag !== false, domein: async (u, id) => (u === 'u1' && id === DID ? d : null),
    rateLimit: async (s) => { log.push(s); return { ok: true }; }, audit: async (_u, a) => { audits.push(a); },
    net, variabelen: () => ({ ipv4: o.ipv4 ?? '93.184.215.14', ipv6: '', cnameDoel: o.cname ?? '', appNaam: ['Мій простір', 'Mijn ruimte'] }),
    subdomeinen: async () => subs, subdomeinToevoegen: async (_d, s) => { if (subs.some((x) => x.ascii === s.ascii)) return 'bestaat'; subs.push(s); return 'ok'; },
    nu: () => NU,
  };
  return { b, log, audits, subs };
}
const roep = async (b: StandBronnen, soort: 'status' | 'favicon' | 'subdomein', body: Record<string, unknown>, dienst = maakStandDienst(b)) => dienst[soort]({ userId: 'u1', body: { domeinId: DID, ...body } });
const uit = (r: { data: Record<string, unknown> }) => r.data.uitslag as { toon: string; code: string; waarden: string[]; dagen?: number; host: string };

export async function main() {
  // ------------------------------------------------------------------------------------------- A: adressen
  check('adres: openbaar IPv4', isOpenbaarAdres('93.184.215.14') && isOpenbaarAdres('8.8.8.8'));
  check('adres: intern IPv4 verboden', ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.9.9', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '192.0.2.1', '198.51.100.7', '203.0.113.5', '198.18.0.1'].every((i) => !isOpenbaarAdres(i)));
  check('adres: intern IPv6 verboden', ['::1', '::', 'fe80::1', 'fd00::1', 'fc00::2', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '2001:db8::1', 'ff02::1'].every((i) => !isOpenbaarAdres(i)));
  check('adres: openbaar IPv6 en geen tekst', isOpenbaarAdres('2a01:4f8::1') && !isOpenbaarAdres('localhost') && !isOpenbaarAdres('93.184.215'));
  const d: DomeinRij = { id: DID, userId: 'u1', ruimte: 'prive', domeinAscii: Z, status: 'actief', dnsKoppelingId: null };
  check('host: zonder subdomein = domein', standHost(d, '') === Z && standHost(d, undefined) === Z);
  check('host: subdomein blijft binnen het domein', standHost(d, 'app') === `app.${Z}` && standHost(d, 'ander.nl') === `ander.nl.${Z}`);
  check('host: Cyrillisch subdomein → Punycode', standHost(d, 'пошта') === `xn--80a1acn3a.${Z}`, String(standHost(d, 'пошта')));
  check('host: ongeldige tekens → null', standHost(d, 'a/b') === null && standHost(d, '127.0.0.1:80') === null);

  // ------------------------------------------------------------------------------------------- A: DNS
  const zone: Zone = {
    [Z]: { a: ['93.184.215.14'], mx: [{ exchange: `mail.${Z}`, priority: 20 }, { exchange: `mx.${Z}`, priority: 10 }] },
    [`app.${Z}`]: { a: ['93.184.215.99'] }, [`intern.${Z}`]: { a: ['10.0.0.5'] }, [`cn.${Z}`]: { cname: ['nergens.example.'] },
  };
  {
    const { net } = nepNet(zone); const { b, log } = bronnen(net);
    const g = uit(await roep(b, 'status', { soort: 'dns' }));
    check('dns: wijst hierheen → goed', g.toon === 'goed' && g.code === 'STAND_DNS_WIJST_HIER' && g.waarden[0] === '93.184.215.14');
    check('dns: frequentiegrens per mens', log.includes('domein-stand-status:u1'));
    const e = uit(await roep(b, 'status', { soort: 'dns', subdomein: 'app' }));
    check('dns: wijst elders → fout met adres', e.toon === 'fout' && e.code === 'STAND_DNS_WIJST_ELDERS' && e.waarden[0] === '93.184.215.99' && e.host === `app.${Z}`);
    check('dns: geen record', uit(await roep(b, 'status', { soort: 'dns', subdomein: 'leeg' })).code === 'STAND_DNS_GEEN_RECORD');
    check('dns: CNAME zonder adres', uit(await roep(b, 'status', { soort: 'dns', subdomein: 'cn' })).code === 'STAND_DNS_CNAME_ZONDER_ADRES');
    check('dns: intern adres → fout', uit(await roep(b, 'status', { soort: 'dns', subdomein: 'intern' })).code === 'STAND_DNS_INTERN_ADRES');
    const zonder = bronnen(net, { ipv4: '' });
    check('dns: doel onbekend → wacht', uit(await roep(zonder.b, 'status', { soort: 'dns' })).code === 'STAND_DNS_DOEL_ONBEKEND');
    check('soort: onbekend → 400', (await roep(b, 'status', { soort: 'ping' })).data.error === 'STAND_SOORT_ONGELDIG');
    check('subdomein: ongeldig → 400', (await roep(b, 'status', { soort: 'dns', subdomein: 'a b' })).data.error === 'SUBDOMEIN_ONGELDIG');
    const m = uit(await roep(b, 'status', { soort: 'mail' }));
    check('mail: MX gesorteerd op prioriteit', m.toon === 'goed' && m.waarden[0] === `10 mx.${Z}` && m.waarden[1] === `20 mail.${Z}`);
    check('mail: geen MX → stil', uit(await roep(b, 'status', { soort: 'mail', subdomein: 'app' })).code === 'STAND_MAIL_GEEN_MX');
    check('vlag uit → 404 zonder netwerk', (await roep(bronnen(net, { vlag: false }).b, 'status', { soort: 'dns' })).status === 404);
    check('ander mens → DOMEIN_ONBEKEND', (await maakStandDienst(b).status({ userId: 'u2', body: { domeinId: DID, soort: 'dns' } })).data.error === 'DOMEIN_ONBEKEND');
  }

  // ------------------------------------------------------------------------------------------- A: TLS en bereik
  {
    const dag = 86_400_000;
    const { net, log } = nepNet(zone, {
      cert: { [Z]: { geldigTot: new Date(NU + 60 * dag).toISOString(), geautoriseerd: true }, [`app.${Z}`]: { geldigTot: new Date(NU + 5 * dag).toISOString(), geautoriseerd: true } },
      https: { [`${Z}/`]: { status: 301, locatie: `https://www.${Z}/`, type: 'text/html', lichaam: Buffer.alloc(0) }, [`app.${Z}/`]: { status: 200, locatie: '', type: 'text/html', lichaam: Buffer.alloc(0) } },
    });
    const { b } = bronnen(net);
    const t = uit(await roep(b, 'status', { soort: 'tls' }));
    check('tls: geldig met dagen', t.toon === 'goed' && t.code === 'STAND_TLS_GELDIG' && t.dagen === 60);
    check('tls: verbinding met het gevonden openbare adres en de echte naam', log.includes(`cert:93.184.215.14:${Z}`));
    check('tls: bijna verlopen → wacht', uit(await roep(b, 'status', { soort: 'tls', subdomein: 'app' })).code === 'STAND_TLS_BIJNA_VERLOPEN');
    const { net: n2 } = nepNet(zone, { cert: { [Z]: { geldigTot: new Date(NU - dag).toISOString(), geautoriseerd: true }, [`app.${Z}`]: { geldigTot: new Date(NU + 90 * dag).toISOString(), geautoriseerd: false, fout: 'ERR_TLS_CERT_ALTNAME_INVALID' } } });
    const b2 = bronnen(n2).b;
    check('tls: verlopen → fout', uit(await roep(b2, 'status', { soort: 'tls' })).code === 'STAND_TLS_VERLOPEN');
    const o = uit(await roep(b2, 'status', { soort: 'tls', subdomein: 'app' }));
    check('tls: ongeldig met oorzaak', o.code === 'STAND_TLS_ONGELDIG' && o.waarden[0] === 'ERR_TLS_CERT_ALTNAME_INVALID');
    check('tls: geen verbinding', uit(await roep(bronnen(nepNet(zone).net).b, 'status', { soort: 'tls' })).code === 'STAND_TLS_GEEN_VERBINDING');
    const vorig = log.length;
    check('tls: intern adres → geen verbinding geprobeerd', uit(await roep(b, 'status', { soort: 'tls', subdomein: 'intern' })).code === 'STAND_DNS_INTERN_ADRES' && !log.slice(vorig).some((l) => l.startsWith('cert:')));
    const r = uit(await roep(b, 'status', { soort: 'bereik' }));
    check('bereik: doorgestuurd naar ander host → wacht met doel', r.toon === 'wacht' && r.code === 'STAND_BEREIK_DOORGESTUURD' && r.waarden.includes(`www.${Z}`));
    check('bereik: 200 → goed', uit(await roep(b, 'status', { soort: 'bereik', subdomein: 'app' })).code === 'STAND_BEREIK_OK');
    check('bereik: geen antwoord', uit(await roep(bronnen(nepNet(zone).net).b, 'status', { soort: 'bereik' })).code === 'STAND_BEREIK_GEEN_ANTWOORD');
    const { net: n3 } = nepNet(zone, { https: { [`${Z}/`]: { status: 502, locatie: '', type: '', lichaam: Buffer.alloc(0) } } });
    const h = uit(await roep(bronnen(n3).b, 'status', { soort: 'bereik' }));
    check('bereik: HTTP-fout met code', h.code === 'STAND_BEREIK_HTTP_FOUT' && h.waarden[0] === '502');
  }

  // ------------------------------------------------------------------------------------------- A: favicon
  {
    const groot = Buffer.alloc(70000);
    const z2: Zone = { ...zone, [`www.${Z}`]: { a: ['93.184.215.20'] }, [`int.${Z}`]: { a: ['192.168.0.9'] } };
    const { net, log } = nepNet(z2, { https: {
      [`${Z}/favicon.ico`]: { status: 302, locatie: `https://www.${Z}/static/ikoon.png`, type: '', lichaam: Buffer.alloc(0) },
      [`www.${Z}/static/ikoon.png`]: { status: 200, locatie: '', type: 'image/png', lichaam: PNG },
      [`app.${Z}/favicon.ico`]: { status: 200, locatie: '', type: 'text/html', lichaam: Buffer.from('<html>') },
      [`intern.${Z}/favicon.ico`]: { status: 200, locatie: '', type: 'image/png', lichaam: PNG },
    } });
    const { b, log: rl } = bronnen(net);
    const dienst = maakStandDienst(b);
    const f = (await roep(b, 'favicon', {}, dienst)).data;
    check('favicon: redirect gevolgd, data:-adres', String(f.data).startsWith('data:image/png;base64,') && f.bytes === PNG.length);
    check('favicon: grootte begrensd bij het verzoek', log.some((l) => l.endsWith('/static/ikoon.png:65536')));
    check('favicon: frequentiegrens', rl.includes('domein-stand-favicon:u1'));
    const n = log.length;
    const k = (await roep(b, 'favicon', {}, dienst)).data;
    check('favicon: tweede keer uit de kas, zonder netwerk', k.uitKas === true && log.length === n);
    check('favicon: geen afbeelding → geen', (await roep(b, 'favicon', { subdomein: 'app' }, dienst)).data.reden === 'FAVICON_TYPE_ONGELDIG');
    check('favicon: intern adres → niet opgehaald', (await roep(b, 'favicon', { subdomein: 'intern' }, dienst)).data.geen === true && !log.some((l) => l.includes('https:10.0.0.5')));
    const { net: n2, log: l2 } = nepNet(z2, { https: {
      [`${Z}/favicon.ico`]: { status: 301, locatie: 'http://www.voorbeeld.nl/x.png', type: '', lichaam: Buffer.alloc(0) },
      [`app.${Z}/favicon.ico`]: { status: 301, locatie: 'https://127.0.0.1/x.png', type: '', lichaam: Buffer.alloc(0) },
      [`cn.${Z}/favicon.ico`]: { status: 301, locatie: `https://int.${Z}/x.png`, type: '', lichaam: Buffer.alloc(0) },
      [`www.${Z}/favicon.ico`]: { status: 200, locatie: '', type: 'image/png', lichaam: groot },
    } });
    const z3 = { ...z2, [`cn.${Z}`]: { a: ['93.184.215.30'] } };
    const n3 = { ...n2, a: async (h: string) => { const v = z3[h]?.a; if (!v) throw new Error('ENODATA'); return v; } };
    const b2 = bronnen(n3).b;
    check('favicon: redirect naar http geweigerd', (await roep(b2, 'favicon', {})).data.reden === 'FAVICON_DOORVERWIJZING_ONGELDIG');
    check('favicon: redirect naar IP geweigerd', (await roep(b2, 'favicon', { subdomein: 'app' })).data.reden === 'FAVICON_DOORVERWIJZING_ONGELDIG');
    check('favicon: redirect naar intern adres → niet verbonden', (await roep(b2, 'favicon', { subdomein: 'cn' })).data.geen === true && !l2.some((l) => l.includes('192.168.0.9')));
    check('favicon: te groot geweigerd', (await roep(b2, 'favicon', { subdomein: 'www' })).data.reden === 'FAVICON_TE_GROOT');
  }

  // ------------------------------------------------------------------------------------------- A: subdomein
  {
    const { net } = nepNet(zone);
    const { b, audits, subs } = bronnen(net, { cname: 'doel.mijnruimte.example.', subs: [{ ascii: 'app', unicode: 'app', dienst: 'hub' }] });
    const u = await roep(b, 'subdomein', { subdomein: 'Пошта', dienst: 'mail' });
    const s = u.data.subdomein as { ascii: string; unicode: string }; const v = u.data.voorstel as { naam: string; type: string; waarde: string };
    check('subdomein: Cyrillisch toegevoegd (ascii + unicode)', u.status === 200 && s.ascii === 'xn--80a1acn3a' && s.unicode === 'пошта' && subs.length === 2);
    check('subdomein: voorstel CNAME naar het doel uit de variabelen', v.type === 'CNAME' && v.naam === 'xn--80a1acn3a' && v.waarde === 'doel.mijnruimte.example.');
    check('subdomein: journaal en label', audits.includes('owner.domein.dns.subdomein_toegevoegd') && !!ACTIE_LABELS['owner.domein.dns.subdomein_toegevoegd']);
    check('subdomein: bestaat al → 409', (await roep(b, 'subdomein', { subdomein: 'app', dienst: 'hub' })).data.error === 'SUBDOMEIN_BESTAAT');
    check('subdomein: leeg of ongeldig → 400', (await roep(b, 'subdomein', { subdomein: '', dienst: 'hub' })).data.error === 'SUBDOMEIN_ONGELDIG' && (await roep(b, 'subdomein', { subdomein: 'a_b!', dienst: 'hub' })).data.error === 'SUBDOMEIN_ONGELDIG');
    check('subdomein: onbekende dienst → 400', (await roep(b, 'subdomein', { subdomein: 'x', dienst: 'wiki' })).data.error === 'SUBDOMEIN_DIENST_ONGELDIG');
    const zonderDoel = bronnen(net);
    check('subdomein: zonder cname-doel → naar het domein zelf', ((await roep(zonderDoel.b, 'subdomein', { subdomein: 'blog', dienst: 'vitrine' })).data.voorstel as { waarde: string }).waarde === `${Z}.`);
    check('subdomein: domein niet actief → 409', (await roep(bronnen(net, { status: 'wacht_op_txt' }).b, 'subdomein', { subdomein: 'x', dienst: 'hub' })).data.error === 'DOMEIN_NIET_ACTIEF');
    const vol = bronnen(net, { subs: Array.from({ length: 50 }, (_, i) => ({ ascii: `s${i}`, unicode: `s${i}`, dienst: 'hub' })) });
    check('subdomein: grens 50', (await roep(vol.b, 'subdomein', { subdomein: 'nog', dienst: 'hub' })).data.error === 'SUBDOMEIN_TE_VEEL');
  }

  // ------------------------------------------------------------------------------------------- A: variabelen, routes, brug
  const v = variabelenUitOmgeving({ EIGEN_DOMEINEN_DOEL_IPV4: '93.184.215.14', EIGEN_DOMEINEN_DOEL_IPV6: 'geen-ip', EIGEN_DOMEINEN_DOEL_CNAME: 'Doel.Mijnruimte.Example' });
  check('variabelen: geldig ip4, ongeldig ip6 leeg, cname met punt', v.ipv4 === '93.184.215.14' && v.ipv6 === '' && v.cnameDoel === 'doel.mijnruimte.example.');
  check('variabelen: leeg zonder omgeving', variabelenUitOmgeving({}).ipv4 === '' && variabelenUitOmgeving({}).cnameDoel === '');
  check('brug: nieuwe paden verboden op een eigen domein', Object.values(STAND_PADEN).every((p) => EIGEN_API_VERBODEN.test(p)));
  {
    const { net } = nepNet(zone); const { b } = bronnen(net);
    const routes = eigenDomeinStandRoutes({
      requireSession: async (e) => (e.soort === 'eigen' ? { user: { id: 'u1', status: 'approved' }, service: 'identity', session: { scope: 'eigen_domein' } } : e.soort === 'mail' ? { user: { id: 'u1', status: 'approved' }, service: 'mail' } : { user: { id: 'u1', status: 'approved' }, service: 'identity' }),
      respond: (data) => ({ ok: true, data }), fail: (m, st) => ({ ok: false, m, st }), body: (x) => x as Record<string, unknown>, bronnen: () => b,
    });
    const h = routes[`POST ${STAND_PADEN.status}`]![0]!;
    check('routes: drie paden', Object.keys(routes).length === 3);
    check('routes: sessie van een eigen domein → 404', ((await h({ event: { soort: 'eigen' }, body: {} })) as { st: number }).st === 404);
    check('routes: andere dienst → 403', ((await h({ event: { soort: 'mail' }, body: {} })) as { st: number }).st === 403);
    const g = (await h({ event: {}, body: { domeinId: DID, soort: 'dns' } })) as { ok: boolean; data: { uitslag: { code: string } } };
    check('routes: identity → uitslag', g.ok && g.data.uitslag.code === 'STAND_DNS_WIJST_HIER');
  }

  // ------------------------------------------------------------------------------------------- B: echte database
  if (!process.env.DATABASE_URL) console.log('OVERGESLAGEN B: geen DATABASE_URL');
  else {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { pgStandBronnen, pgDnsBronnen } = await import('../../backend/eigen-domein-dns-bronnen');
    const pool = getPool('systeem');
    const userId = 'domein-001-stand-proef'; const ascii = 'stand-proef.nl';
    await pool.query('DELETE FROM app.eigen_domeinen WHERE user_id = $1', [userId]);
    try {
      const { net } = nepNet({});
      const echt = pgStandBronnen(net);
      check('B: echte vlag eigen-domeinen-v1 staat uit', (await echt.vlagAan()) === false);
      check('B: echte route met vlag uit → 404', (await maakStandDienst(echt).status({ userId, body: { domeinId: DID, soort: 'dns' } })).status === 404);
      const { rows: [r] } = await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token, status, txt_bevestigd_op, tls_status) VALUES ($1, 'prive', $2, $2, $3, 'actief', now(), 'actief') RETURNING id::text AS id`, [userId, ascii, `mr-domein-v1=${'f'.repeat(43)}`]);
      const b: StandBronnen = { ...echt, vlagAan: async () => true, rateLimit: async () => ({ ok: true }), audit: async () => {} };
      const u = await maakStandDienst(b).subdomein({ userId, body: { domeinId: r.id, subdomein: 'пошта', dienst: 'mail' } });
      check('B: subdomein opgeslagen', u.status === 200, JSON.stringify(u.data));
      check('B: tweede keer → 409', (await maakStandDienst(b).subdomein({ userId, body: { domeinId: r.id, subdomein: 'пошта', dienst: 'mail' } })).data.error === 'SUBDOMEIN_BESTAAT');
      const lijst = await pgDnsBronnen().domeinen!(userId);
      const s = lijst[0]?.subdomeinen?.[0];
      check('B: lijst toont subdomein en TLS-stand', s?.ascii === 'xn--80a1acn3a' && s.unicode === 'пошта' && s.dienst === 'mail' && lijst[0]?.tls?.status === 'actief');
      check('B: ander mens ziet het niet', (await maakStandDienst(b).subdomein({ userId: 'ander', body: { domeinId: r.id, subdomein: 'x', dienst: 'hub' } })).data.error === 'DOMEIN_ONBEKEND');
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE user_id = $1', [userId]);
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-domein-stand)`);
  return mis ? 1 : 0;
}
