// DOMEIN-001, Віха 4, частина 4.4 — випробування перехідників Hetzner (Cloud API) і DigitalOcean на знеособлених формах
// відповідей із публічної документації; справжніх звернень немає, мережу замінено підставною функцією.
// DOMEIN-001, mijlpaal 4, deel 4.4 — tests van de adapters Hetzner en DigitalOcean op geanonimiseerde antwoordvormen;
// geen echte verzoeken: het netwerk is vervangen door een nepfunctie.
import { voerPlanUit, DnsFout, type DnsFetch, type DnsRecord } from '../../backend/dns-aanbieders/poort';
import { HetznerAanbieder, vanHetzner, HETZNER_STANDAARD_TTL } from '../../backend/dns-aanbieders/hetzner';
import { DigitaloceanAanbieder, vanDigitalocean, naarDigitalocean } from '../../backend/dns-aanbieders/digitalocean';
import { koppelingFabriek, ADAPTERS_KLAAR, type KoppelingRij } from '../../backend/eigen-domein-dns-bronnen';
import type { DomeinRij } from '../../backend/eigen-domein-dns';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const Z = 'voorbeeld.nl';
const HZ_PROEF = 'proefsleutelhetzner000000000000000000000000000000000000000000000';
// Не форма dop_v1_ + 64 hex: сканер пакета вважає її справжнім токеном навіть із самих нулів.
const DO_PROEF = 'proef-digitalocean-geen-echte-sleutel';
type Oproep = { methode: string; url: string; koppen: Record<string, string>; body: any };
const codeVan = async (f: () => Promise<unknown>) => { try { await f(); return ''; } catch (e) { return e instanceof DnsFout ? e.code : `ANDERS:${(e as Error).message}`; } };
const antwoord = (status: number, json: unknown) => ({ status, text: async () => (json === undefined ? '' : JSON.stringify(json)), headers: { get: () => null } });
const ACTIE = { action: { id: 1, command: 'set_rrset_records', status: 'running', progress: 0, started: '2026-01-01T00:00:00+00:00', finished: null, resources: [{ id: 42, type: 'zone' }], error: null } };

// ---------------------------------------------------------------------------------------- Hetzner
type HR = { name: string; type: string; ttl: number | null; records: Array<{ value: string; comment?: string | null }> };
function nepHetzner(start: HR[], o: { status?: number; perPagina?: number } = {}) {
  let sets: HR[] = start.map((s) => ({ ...s, records: s.records.map((r) => ({ ...r })) }));
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body });
    if (o.status) return antwoord(o.status, { error: { code: 'unauthorized', message: 'unable to authenticate' } });
    const u = new URL(url);
    const m = /^\/v1\/zones\/([^/]+)\/rrsets(?:\/([^/]+)\/([A-Z]+))?(?:\/actions\/(set_records|change_ttl))?$/.exec(u.pathname);
    if (!m) return antwoord(404, { error: { code: 'not_found' } });
    const [, , naam, type, actie] = m;
    const vind = () => sets.find((s) => s.name === decodeURIComponent(naam!) && s.type === type);
    if (init.method === 'GET') {
      const per = o.perPagina ?? 100, p = Number(u.searchParams.get('page') || 1), last = Math.max(1, Math.ceil(sets.length / per));
      const deel = sets.slice((p - 1) * per, p * per).map((s) => ({ id: `${s.name}/${s.type}`, name: s.name, type: s.type, ttl: s.ttl, labels: {}, protection: { change: false }, records: s.records, zone: 42 }));
      return antwoord(200, { rrsets: deel, meta: { pagination: { page: p, per_page: per, previous_page: p > 1 ? p - 1 : null, next_page: p < last ? p + 1 : null, last_page: last, total_entries: sets.length } } });
    }
    if (init.method === 'POST' && !naam) { sets.push({ name: body.name, type: body.type, ttl: body.ttl, records: body.records }); return antwoord(201, { rrset: body, action: ACTIE.action }); }
    if (init.method === 'POST' && actie === 'set_records') { vind()!.records = body.records; return antwoord(201, ACTIE); }
    if (init.method === 'POST' && actie === 'change_ttl') { vind()!.ttl = body.ttl; return antwoord(201, ACTIE); }
    if (init.method === 'DELETE') { sets = sets.filter((s) => s !== vind()); return antwoord(201, ACTIE); }
    return antwoord(400, {});
  };
  return { f, oproepen, sets: () => sets };
}
const HZ_ZONE: HR[] = [
  { name: '@', type: 'NS', ttl: null, records: [{ value: 'hydrogen.ns.hetzner.com.' }, { value: 'oxygen.ns.hetzner.com.' }, { value: 'helium.ns.hetzner.de.' }] },
  { name: '@', type: 'SOA', ttl: null, records: [{ value: 'hydrogen.ns.hetzner.com. dns.hetzner.com. 2026010100 86400 10800 3600000 3600' }] },
  { name: '@', type: 'A', ttl: 300, records: [{ value: '192.0.2.1', comment: 'web' }] },
  { name: '@', type: 'MX', ttl: 3600, records: [{ value: '10 mx.ander.nl.' }] },
  { name: '@', type: 'TXT', ttl: 3600, records: [{ value: '"v=spf1 -all"' }] },
  { name: 'www', type: 'CNAME', ttl: null, records: [{ value: 'oud.voorbeeld.nl.' }] },
  { name: '_sip._tcp', type: 'SRV', ttl: 3600, records: [{ value: '10 5 5060 sip.voorbeeld.nl.' }] },
  { name: 'oud', type: 'TXT', ttl: 600, records: [{ value: '"weg"' }] },
];

// ---------------------------------------------------------------------------------------- DigitalOcean
type DoR = { id: number; type: string; name: string; data: string; priority: number | null; port: number | null; ttl: number; weight: number | null; flags: number | null; tag: string | null };
const doR = (id: number, type: string, name: string, data: string, extra: Partial<DoR> = {}): DoR => ({ id, type, name, data, priority: null, port: null, ttl: 1800, weight: null, flags: null, tag: null, ...extra });
function nepDo(start: DoR[], o: { status?: number; perPagina?: number; vreemdeVolgende?: boolean } = {}) {
  let records = start.map((r) => ({ ...r }));
  let teller = 9000;
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body });
    if (o.status) return antwoord(o.status, { id: 'unauthorized', message: 'Unable to authenticate you' });
    const u = new URL(url);
    if (init.method === 'GET') {
      const per = o.perPagina ?? 200, p = Number(u.searchParams.get('page') || 1);
      const deel = records.slice((p - 1) * per, p * per);
      const volgende = p * per < records.length ? (o.vreemdeVolgende ? `https://elders.example/v2/domains/${Z}/records?page=${p + 1}` : `https://api.digitalocean.com/v2/domains/${Z}/records?page=${p + 1}&per_page=${per}`) : undefined;
      return antwoord(200, { domain_records: deel, links: volgende ? { pages: { next: volgende } } : {}, meta: { total: records.length } });
    }
    if (init.method === 'POST') { const r = { ...doR(++teller, body.type, body.name, body.data), ...body, id: teller }; records.push(r); return antwoord(201, { domain_record: r }); }
    if (init.method === 'DELETE') { const id = Number(u.pathname.split('/').pop()); records = records.filter((r) => r.id !== id); return antwoord(204, undefined); }
    return antwoord(400, {});
  };
  return { f, oproepen, records: () => records };
}
const DO_ZONE: DoR[] = [
  doR(1, 'SOA', '@', '1800', { ttl: 1800 }),
  doR(2, 'NS', '@', 'ns1.digitalocean.com'), doR(3, 'NS', '@', 'ns2.digitalocean.com'), doR(4, 'NS', '@', 'ns3.digitalocean.com'),
  doR(5, 'A', '@', '192.0.2.1', { ttl: 300 }),
  doR(6, 'MX', '@', 'mx.ander.nl', { priority: 10, ttl: 3600 }),
  doR(7, 'TXT', '@', 'v=spf1 -all', { ttl: 3600 }),
  doR(8, 'CNAME', 'www', 'oud.voorbeeld.nl', { ttl: 3600 }),
  doR(9, 'CNAME', 'kaal', '@', { ttl: 3600 }),
  doR(10, 'SRV', '_sip._tcp', 'sip.voorbeeld.nl', { priority: 10, weight: 5, port: 5060, ttl: 3600 }),
  doR(11, 'CAA', '@', 'letsencrypt.org', { flags: 0, tag: 'issue', ttl: 3600 }),
];

const gewenst = [{ naam: '@', type: 'A', waarde: '192.0.2.1', ttl: 300 }, { naam: 'www', type: 'CNAME', waarde: 'nieuw.voorbeeld.nl', ttl: 300 }, { naam: '_dmarc', type: 'TXT', waarde: 'v=DMARC1; p=none', ttl: 300 }];
const vind = (z: DnsRecord[], naam: string, type: string) => z.filter((r) => r.naam === naam && r.type === type);

export async function main() {
  // --- Hetzner lezen
  check('Hetzner: sleutel met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new HetznerAanbieder('kort')) === 'DNS_SLEUTEL_ONGELDIG');
  {
    const n = nepHetzner(HZ_ZONE);
    const zone = await new HetznerAanbieder(HZ_PROEF, n.f).leesZone(Z);
    check('Hetzner lezen: zonetop «@» → zonenaam, TTL null → 3600', vind(zone, Z, 'NS').length === 3 && vind(zone, Z, 'NS').every((r) => r.ttl === HETZNER_STANDAARD_TTL));
    check('Hetzner lezen: SOA (onbekend type) overgeslagen', !zone.some((r) => (r.type as string) === 'SOA'));
    check('Hetzner lezen: TXT zonder aanhalingstekens, MX-prioriteit los', vind(zone, Z, 'TXT')[0]?.waarde === 'v=spf1 -all' && vind(zone, Z, 'MX')[0]?.prioriteit === 10 && vind(zone, Z, 'MX')[0]?.waarde === 'mx.ander.nl');
    check('Hetzner lezen: SRV «gewicht poort doel»', vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.waarde === '5 5060 sip.voorbeeld.nl');
    check('Hetzner: één GET op api.hetzner.cloud met Bearer-kop', n.oproepen.length === 1 && new URL(n.oproepen[0]!.url).host === 'api.hetzner.cloud' && new URL(n.oproepen[0]!.url).pathname === `/v1/zones/${Z}/rrsets` && n.oproepen[0]!.koppen.Authorization === `Bearer ${HZ_PROEF}`);
    check('Hetzner: vanHetzner met lege naam = zonetop', vanHetzner({ name: '', type: 'A', ttl: 60, records: [{ value: '192.0.2.9' }] }, Z)[0]?.naam === Z);
  }
  {
    const n = nepHetzner(HZ_ZONE, { perPagina: 3 });
    const zone = await new HetznerAanbieder(HZ_PROEF, n.f).leesZone(Z);
    check('Hetzner: pagina’s volgen via meta.pagination.next_page', n.oproepen.length === 3 && zone.some((r) => r.naam === `oud.${Z}`));
  }
  {
    const n = nepHetzner(HZ_ZONE);
    const u = await voerPlanUit({ aanbieder: new HetznerAanbieder(HZ_PROEF, n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const schrijf = n.oproepen.filter((o) => o.methode !== 'GET');
    check('Hetzner pijplijn: toegepast en gecontroleerd na opnieuw lezen', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('Hetzner: www CNAME via set_records met eindpunt', schrijf.some((o) => o.url.endsWith('/rrsets/www/CNAME/actions/set_records') && o.body.records[0].value === 'nieuw.voorbeeld.nl.'));
    check('Hetzner: TTL van www (null → 3600) naar 300 via change_ttl', schrijf.some((o) => o.url.endsWith('/rrsets/www/CNAME/actions/change_ttl') && o.body.ttl === 300));
    check('Hetzner: nieuwe set _dmarc via POST /rrsets met TXT tussen aanhalingstekens', schrijf.some((o) => o.methode === 'POST' && new URL(o.url).pathname === `/v1/zones/${Z}/rrsets` && o.body.name === '_dmarc' && o.body.type === 'TXT' && o.body.ttl === 300 && o.body.records[0].value === '"v=DMARC1; p=none"'));
    check('Hetzner: A ongewijzigd → geen schrijfactie voor A', !schrijf.some((o) => o.url.includes('/rrsets/%40/A') || o.url.includes('/rrsets/@/A')));
    check('Hetzner: MX, SPF, NS en SOA niet aangeraakt', !schrijf.some((o) => /\/(MX|NS|SOA)(\/|$)/.test(o.url) || /%40\/TXT|@\/TXT/.test(o.url)));
    check('Hetzner: alleen toegestane paden en methoden', schrijf.length === 3 && schrijf.every((o) => o.methode === 'POST'));
  }
  {
    const n = nepHetzner(HZ_ZONE);
    const a = new HetznerAanbieder(HZ_PROEF, n.f);
    const huidig = await a.leesZone(Z);
    const oud = vind(huidig, `oud.${Z}`, 'TXT');
    await a.pasToe(Z, { toevoegen: [], verwijderen: oud, ongewijzigd: 0, samenvatting: '' });
    const del = n.oproepen.filter((o) => o.methode === 'DELETE');
    check('Hetzner: hele set weg → DELETE /rrsets/oud/TXT', del.length === 1 && del[0]!.url.endsWith(`/v1/zones/${Z}/rrsets/oud/TXT`) && !n.sets().some((s) => s.name === 'oud'));
  }
  {
    const n = nepHetzner([{ name: '@', type: 'A', ttl: 300, records: [{ value: '192.0.2.1' }, { value: '192.0.2.2' }] }]);
    const a = new HetznerAanbieder(HZ_PROEF, n.f);
    const huidig = await a.leesZone(Z);
    await a.pasToe(Z, { toevoegen: [], verwijderen: huidig.filter((r) => r.waarde === '192.0.2.1'), ongewijzigd: 0, samenvatting: '' });
    const s = n.oproepen.find((o) => o.methode === 'POST');
    check('Hetzner: één waarde uit een set → set_records met de rest, geen change_ttl', !!s && s.url.endsWith('/rrsets/%40/A/actions/set_records') && s.body.records.length === 1 && s.body.records[0].value === '192.0.2.2' && n.oproepen.filter((o) => o.methode === 'POST').length === 1);
  }
  {
    const n = nepHetzner(HZ_ZONE, { status: 401 });
    const e = await codeVan(() => new HetznerAanbieder(HZ_PROEF, n.f).leesZone(Z));
    check('Hetzner: 401 → DNS_AANBIEDER_SLEUTEL_GEWEIGERD zonder sleutel in de melding', e === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD' && !e.includes(HZ_PROEF));
    const kapot: DnsFetch = async () => antwoord(200, { iets: 1 });
    check('Hetzner: antwoord zonder rrsets → DNS_AANBIEDER_ANTWOORD_ONGELDIG', await codeVan(() => new HetznerAanbieder(HZ_PROEF, kapot).leesZone(Z)) === 'DNS_AANBIEDER_ANTWOORD_ONGELDIG');
  }
  {
    const n = nepHetzner(HZ_ZONE);
    const a = new HetznerAanbieder(HZ_PROEF, n.f);
    await a.leesZone(Z);
    check('Hetzner: oude console dns.hetzner.com wordt niet gebruikt', n.oproepen.every((o) => new URL(o.url).host === 'api.hetzner.cloud'));
  }

  // --- DigitalOcean
  check('DigitalOcean: sleutel met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new DigitaloceanAanbieder('x y')) === 'DNS_SLEUTEL_ONGELDIG');
  {
    const n = nepDo(DO_ZONE);
    const zone = await new DigitaloceanAanbieder(DO_PROEF, n.f).leesZone(Z);
    check('DigitalOcean lezen: «@» → zonenaam, SOA overgeslagen', vind(zone, Z, 'NS').length === 3 && !zone.some((r) => (r.type as string) === 'SOA'));
    check('DigitalOcean lezen: CNAME «@» → zonenaam', vind(zone, `kaal.${Z}`, 'CNAME')[0]?.waarde === Z);
    check('DigitalOcean lezen: SRV uit priority/weight/port/data', vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.prioriteit === 10 && vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.waarde === '5 5060 sip.voorbeeld.nl');
    check('DigitalOcean lezen: CAA uit flags/tag/data', vind(zone, Z, 'CAA')[0]?.waarde.replace(/"/g, '') === '0 issue letsencrypt.org', vind(zone, Z, 'CAA')[0]?.waarde);
    check('DigitalOcean lezen: id bewaard', vind(zone, `www.${Z}`, 'CNAME')[0]?.id === '8');
    check('DigitalOcean: GET op api.digitalocean.com met Bearer-kop', n.oproepen.length === 1 && new URL(n.oproepen[0]!.url).pathname === `/v2/domains/${Z}/records` && n.oproepen[0]!.koppen.Authorization === `Bearer ${DO_PROEF}`);
    check('DigitalOcean: onbekend type wordt null', vanDigitalocean(doR(99, 'HTTPS', '@', 'x'), Z) === null);
  }
  {
    const n = nepDo(DO_ZONE, { perPagina: 4 });
    const zone = await new DigitaloceanAanbieder(DO_PROEF, n.f).leesZone(Z);
    check('DigitalOcean: pagina’s volgen via links.pages.next', n.oproepen.length === 3 && vind(zone, Z, 'CAA').length === 1);
    const v = nepDo(DO_ZONE, { perPagina: 4, vreemdeVolgende: true });
    await new DigitaloceanAanbieder(DO_PROEF, v.f).leesZone(Z);
    check('DigitalOcean: «next» naar een andere host wordt niet gevolgd', v.oproepen.length === 1);
  }
  {
    const n = nepDo(DO_ZONE);
    const u = await voerPlanUit({ aanbieder: new DigitaloceanAanbieder(DO_PROEF, n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const schrijf = n.oproepen.filter((o) => o.methode !== 'GET');
    check('DigitalOcean pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('DigitalOcean: eerst DELETE van oude www (id 8), dan POST', schrijf[0]?.methode === 'DELETE' && schrijf[0]!.url.endsWith('/records/8') && schrijf.slice(1).every((o) => o.methode === 'POST'));
    const cname = schrijf.find((o) => o.body?.type === 'CNAME');
    check('DigitalOcean: nieuwe CNAME relatief + doel met eindpunt', cname?.body.name === 'www' && cname?.body.data === 'nieuw.voorbeeld.nl.' && cname?.body.ttl === 300);
    const txt = schrijf.find((o) => o.body?.type === 'TXT');
    check('DigitalOcean: TXT zonder aanhalingstekens', txt?.body.name === '_dmarc' && txt?.body.data === 'v=DMARC1; p=none');
    check('DigitalOcean: A ongewijzigd, MX/NS/CAA niet aangeraakt', !schrijf.some((o) => o.body && ['A', 'MX', 'NS', 'CAA'].includes(o.body.type)) && schrijf.length === 3);
  }
  {
    const r = (x: Partial<DnsRecord>) => ({ naam: Z, ttl: 3600, ...x }) as DnsRecord;
    check('naarDigitalocean: MX met priority en eindpunt', JSON.stringify(naarDigitalocean(r({ type: 'MX', waarde: 'mx.voorbeeld.nl', prioriteit: 5 }), Z)) === JSON.stringify({ type: 'MX', name: '@', ttl: 3600, data: 'mx.voorbeeld.nl.', priority: 5 }));
    const srv = naarDigitalocean(r({ naam: `_sip._tcp.${Z}`, type: 'SRV', waarde: '5 5060 sip.voorbeeld.nl', prioriteit: 10 }), Z);
    check('naarDigitalocean: SRV in losse velden', srv.name === '_sip._tcp' && srv.weight === 5 && srv.port === 5060 && srv.data === 'sip.voorbeeld.nl.' && srv.priority === 10);
    const caa = naarDigitalocean(r({ type: 'CAA', waarde: '0 issue "letsencrypt.org"' }), Z);
    check('naarDigitalocean: CAA in flags/tag/data', caa.flags === 0 && caa.tag === 'issue' && caa.data === 'letsencrypt.org');
  }
  {
    const n = nepDo(DO_ZONE);
    const a = new DigitaloceanAanbieder(DO_PROEF, n.f);
    check('DigitalOcean: verwijderen zonder id → DNS_RECORD_ID_ONTBREEKT, niets geschreven', await codeVan(() => a.pasToe(Z, { toevoegen: [], verwijderen: [{ naam: Z, type: 'A', waarde: '192.0.2.1', ttl: 300 } as DnsRecord], ongewijzigd: 0, samenvatting: '' })) === 'DNS_RECORD_ID_ONTBREEKT' && n.oproepen.length === 0);
    const f = nepDo(DO_ZONE, { status: 429 });
    check('DigitalOcean: 429 → DNS_AANBIEDER_TE_VEEL', await codeVan(() => new DigitaloceanAanbieder(DO_PROEF, f.f).leesZone(Z)) === 'DNS_AANBIEDER_TE_VEEL');
  }

  // --- 0 € en fabriek
  {
    const n1 = nepHetzner(HZ_ZONE), n2 = nepDo(DO_ZONE);
    await voerPlanUit({ aanbieder: new HetznerAanbieder(HZ_PROEF, n1.f), zone: Z, gewenst, momentopname: async () => 'm' });
    await voerPlanUit({ aanbieder: new DigitaloceanAanbieder(DO_PROEF, n2.f), zone: Z, gewenst, momentopname: async () => 'm' });
    check('0 €: alleen api.hetzner.cloud en api.digitalocean.com op zonepaden', [...n1.oproepen, ...n2.oproepen].every((o) => { const u = new URL(o.url); return (u.host === 'api.hetzner.cloud' && u.pathname.startsWith(`/v1/zones/${Z}/rrsets`)) || (u.host === 'api.digitalocean.com' && u.pathname.startsWith(`/v2/domains/${Z}/records`)); }));
  }
  const d: DomeinRij = { id: '11111111-2222-4333-8444-555555555555', userId: 'u1', ruimte: 'prive', domeinAscii: Z, status: 'actief', dnsKoppelingId: '22222222-2222-4333-8444-555555555555' };
  const k = (aanbieder: string): KoppelingRij => ({ id: d.dnsKoppelingId!, aanbieder, openbareConfig: {}, geheimEnvelop: 'dek1.a.b.c', ingetrokken: false });
  check('fabriek: ADAPTERS_KLAAR bevat hetzner en digitalocean', (ADAPTERS_KLAAR as readonly string[]).includes('hetzner') && (ADAPTERS_KLAAR as readonly string[]).includes('digitalocean'));
  check('fabriek: Hetzner met JSON-geheim', (await koppelingFabriek({ lees: async () => k('hetzner'), ontzegel: async () => JSON.stringify({ token: HZ_PROEF }) })(d))?.id === 'hetzner');
  check('fabriek: DigitalOcean met kaal geheim', (await koppelingFabriek({ lees: async () => k('digitalocean'), ontzegel: async () => DO_PROEF })(d))?.id === 'digitalocean');
  check('fabriek: ongeldig geheim → DNS_SLEUTEL_ONGELDIG', await codeVan(() => koppelingFabriek({ lees: async () => k('hetzner'), ontzegel: async () => 'kort' })(d)) === 'DNS_SLEUTEL_ONGELDIG');

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-hetzner-digitalocean)`);
  return mis ? 1 : 0;
}
