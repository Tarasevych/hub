// DOMEIN-001, Віха 4, частина 4.7 — випробування перехідника adm.tools і режиму NIC.UA (читання з uadns.com, картки) на
// знеособлених формах відповідей; справжніх звернень немає: мережу й розв'язувач DNS замінено підставними функціями.
// DOMEIN-001, mijlpaal 4, deel 4.7 — tests van de adapter adm.tools en van NIC.UA; geen echte verzoeken of DNS-vragen.
import { voerPlanUit, DnsFout, controleerVerzoek, type DnsFetch, type DnsRecord, type DnsType } from '../../backend/dns-aanbieders/poort';
import { AdmtoolsAanbieder, vanAdmtools, naarAdmtools, zonderTtlWijzigingen } from '../../backend/dns-aanbieders/admtools';
import { NicuaAanbieder, NICUA_STANDAARD_NAMEN, type NicuaAntwoord, type NicuaResolver } from '../../backend/dns-aanbieders/nicua';
import { koppelingFabriek, ADAPTERS_KLAAR, type KoppelingRij } from '../../backend/eigen-domein-dns-bronnen';
import { maakDnsDienst, type DnsBronnen, type DomeinRij } from '../../backend/eigen-domein-dns';
import { DNS_AANBIEDERS } from '../../backend/dns-aanbieders/poort';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const Z = 'voorbeeld.com.ua';
const TOKEN = 'proeftokenadmtools0000000000000000000000';
type Oproep = { methode: string; url: string; koppen: Record<string, string>; velden: URLSearchParams };
const codeVan = async (f: () => Promise<unknown>) => { try { await f(); return ''; } catch (e) { return e instanceof DnsFout ? e.code : `ANDERS:${(e as Error).message}`; } };
const vind = (z: DnsRecord[], naam: string, type: string) => z.filter((r) => r.naam === naam && r.type === type);
const gewenst = [{ naam: '@', type: 'A', waarde: '192.0.2.1', ttl: 3600 }, { naam: 'www', type: 'CNAME', waarde: `nieuw.${Z}`, ttl: 3600 }, { naam: '_dmarc', type: 'TXT', waarde: 'v=DMARC1; p=none', ttl: 3600 }];

// ---------------------------------------------------------------------------------------- adm.tools
type AR = { id: string; domain_id: string; record: string; type: string; data: string; priority: string };
const ar = (id: number, record: string, type: string, data: string, priority = '0'): AR => ({ id: String(id), domain_id: '777777', record, type, data, priority });
function nepAdm(start: AR[], o: { resterend?: (n: number) => number; mislukt?: boolean; status?: number; lijstAlsArray?: boolean } = {}) {
  let records = start.map((r) => ({ ...r }));
  let teller = 3000;
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    const velden = new URLSearchParams(init.body || '');
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, velden });
    const n = oproepen.length;
    const headers = { get: (k: string) => (k.toLowerCase() === 'x-ratelimit-remaining' ? String(o.resterend ? o.resterend(n) : 59) : null) };
    const r = (status: number, j: unknown) => ({ status, text: async () => JSON.stringify(j), headers });
    if (o.status) return r(o.status, { result: false });
    if (init.headers?.Authorization !== `Bearer ${TOKEN}`) return r(200, { result: false, messages: { error: ['Невірний токен'] } });
    if (o.mislukt) return r(200, { result: false, messages: { error: ['fout'] } });
    const actie = new URL(url).pathname.replace(/^\/action\/|\/$/g, '');
    if (actie === 'dns/list') return r(200, { result: true, response: { list: o.lijstAlsArray ? [{ name: Z, domain_id: 777777 }] : { [Z]: { domain_id: 777777, name: Z }, 'ander.com.ua': { domain_id: 1 } } }, messages: [] });
    if (actie === 'dns/records_list') return velden.get('domain_id') === '777777' ? r(200, { result: true, response: { list: records }, messages: [] }) : r(200, { result: false });
    if (actie === 'dns/record_add') { records.push(ar(++teller, velden.get('record')!, velden.get('type')!, velden.get('data')!, velden.get('priority') || '0')); return r(200, { result: true, response: { id: teller }, messages: [] }); }
    if (actie === 'dns/record_delete') { records = records.filter((x) => x.id !== velden.get('subdomain_id')); return r(200, { result: true, messages: [] }); }
    return r(200, { result: false });
  };
  return { f, oproepen, records: () => records };
}
const ADM_ZONE: AR[] = [
  ar(1, '@', 'NS', 'ns1.ukraine.com.ua.'), ar(2, '@', 'NS', 'ns2.ukraine.com.ua.'),
  ar(3, '@', 'A', '192.0.2.1'), ar(4, '@', 'MX', 'mail.ukraine.com.ua.', '10'), ar(5, '@', 'TXT', 'v=spf1 include:_spf.ukraine.com.ua ~all'),
  ar(6, 'www', 'CNAME', `oud.${Z}.`), ar(7, `ftp.${Z}`, 'A', '192.0.2.5'), ar(8, '_sip._tcp', 'SRV', '5 5060 sip.voorbeeld.com.ua', '10'), ar(9, '@', 'PTR', 'x'),
];

// ---------------------------------------------------------------------------------------- NIC.UA
function nepUadns(zone: Record<string, Partial<Record<DnsType, NicuaAntwoord>>>, o: { geweigerd?: boolean } = {}) {
  const vragen: Array<{ naam: string; type: DnsType }> = [];
  const r: NicuaResolver = async (naam, type) => {
    vragen.push({ naam, type });
    if (o.geweigerd) return { status: 'geweigerd' };
    return zone[naam]?.[type] ?? { status: 'leeg' };
  };
  return { r, vragen };
}
const UA = 'voorbeeld.ua';
const UA_ZONE: Record<string, Partial<Record<DnsType, NicuaAntwoord>>> = {
  [UA]: { A: { status: 'ok', waarden: [{ waarde: '192.0.2.1', ttl: 300 }] }, NS: { status: 'ok', waarden: [{ waarde: 'ns10.uadns.com' }, { waarde: 'ns11.uadns.com' }, { waarde: 'ns12.uadns.com' }] }, MX: { status: 'ok', waarden: [{ waarde: 'mx.ander.nl', prioriteit: 10 }] }, TXT: { status: 'ok', waarden: [{ waarde: 'v=spf1 -all' }] } },
  [`www.${UA}`]: { CNAME: { status: 'ok', waarden: [{ waarde: `oud.${UA}` }] } },
  [`eigen.${UA}`]: { AAAA: { status: 'ok', waarden: [{ waarde: '2001:db8::1', ttl: 600 }] } },
};

export async function main() {
  // --- adm.tools
  check('adm.tools: token met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new AdmtoolsAanbieder('kort')) === 'DNS_SLEUTEL_ONGELDIG');
  {
    const n = nepAdm(ADM_ZONE);
    const zone = await new AdmtoolsAanbieder(TOKEN, null, n.f).leesZone(Z);
    check('adm.tools: eerst dns/list (domain_id op naam), dan records_list met domain_id', n.oproepen[0]!.url === 'https://adm.tools/action/dns/list/' && n.oproepen[1]!.url === 'https://adm.tools/action/dns/records_list/' && n.oproepen[1]!.velden.get('domain_id') === '777777');
    check('adm.tools: Bearer-kop en form-urlencoded, token niet in het lichaam', n.oproepen.every((o) => o.koppen.Authorization === `Bearer ${TOKEN}` && o.koppen['Content-Type'] === 'application/x-www-form-urlencoded' && !o.velden.toString().includes(TOKEN)));
    check('adm.tools lezen: «@» → zone, volledige naam ftp.<zone> herkend', vind(zone, Z, 'A').length === 1 && vind(zone, `ftp.${Z}`, 'A').length === 1);
    check('adm.tools lezen: MX met prioriteit, CNAME zonder eindpunt', vind(zone, Z, 'MX')[0]?.prioriteit === 10 && vind(zone, `www.${Z}`, 'CNAME')[0]?.waarde === `oud.${Z}`);
    check('adm.tools lezen: PTR overgeslagen, id bewaard', !zone.some((r) => (r.type as string) === 'PTR') && vind(zone, `www.${Z}`, 'CNAME')[0]?.id === '6');
    const arr = nepAdm(ADM_ZONE, { lijstAlsArray: true });
    check('adm.tools: dns/list als lijst werkt ook', (await new AdmtoolsAanbieder(TOKEN, null, arr.f).leesZone(Z)).length === zone.length);
    const vast = nepAdm(ADM_ZONE);
    await new AdmtoolsAanbieder(TOKEN, '777777', vast.f).leesZone(Z);
    check('adm.tools: met domainId geen dns/list', vast.oproepen.length === 1 && vast.oproepen[0]!.url.endsWith('/dns/records_list/'));
  }
  {
    const n = nepAdm(ADM_ZONE);
    const u = await voerPlanUit({ aanbieder: new AdmtoolsAanbieder(TOKEN, '777777', n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const schrijf = n.oproepen.filter((o) => /record_(add|delete)/.test(o.url));
    check('adm.tools pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('adm.tools: record_delete met subdomain_id = id van het record (6)', schrijf[0]?.url.endsWith('/dns/record_delete/') && schrijf[0]!.velden.get('subdomain_id') === '6' && !schrijf[0]!.velden.has('domain_id'));
    const c = schrijf.find((o) => o.velden.get('type') === 'CNAME');
    check('adm.tools: record_add met domain_id, relatieve naam en doel met eindpunt', c?.velden.get('domain_id') === '777777' && c?.velden.get('record') === 'www' && c?.velden.get('data') === `nieuw.${Z}.` && c?.velden.get('priority') === '0');
    const t = schrijf.find((o) => o.velden.get('type') === 'TXT');
    check('adm.tools: TXT zonder aanhalingstekens', t?.velden.get('record') === '_dmarc' && t?.velden.get('data') === 'v=DMARC1; p=none');
    check('adm.tools: A ongewijzigd, MX/NS/SPF niet aangeraakt', schrijf.length === 3 && n.records().filter((r) => ['MX', 'NS'].includes(r.type)).length === 3);
  }
  {
    const oud: DnsRecord = { naam: Z, type: 'A', waarde: '192.0.2.1', ttl: 3600, id: '3' };
    const p = zonderTtlWijzigingen({ toevoegen: [{ ...oud, ttl: 300, id: undefined }], verwijderen: [oud], ongewijzigd: 0, samenvatting: '' });
    check('adm.tools: alleen-TTL-wijziging vervalt (TTL niet in deze API)', p.toevoegen.length === 0 && p.verwijderen.length === 0);
    const n = nepAdm(ADM_ZONE);
    await new AdmtoolsAanbieder(TOKEN, '777777', n.f).pasToe(Z, { toevoegen: [{ ...oud, ttl: 300, id: undefined }], verwijderen: [oud], ongewijzigd: 0, samenvatting: '' });
    check('adm.tools: alleen-TTL-wijziging → geen verzoeken', n.oproepen.length === 0);
    const s = nepAdm(ADM_ZONE);
    const srv: DnsRecord = { naam: `_xmpp._tcp.${Z}`, type: 'SRV', waarde: '5 5222 xmpp.voorbeeld.com.ua', prioriteit: 10, ttl: 3600 };
    check('adm.tools: SRV schrijven → DNS_TYPE_NIET_ONDERSTEUND vóór elke schrijfactie', await codeVan(() => new AdmtoolsAanbieder(TOKEN, '777777', s.f).pasToe(Z, { toevoegen: [srv], verwijderen: [{ ...oud }], ongewijzigd: 0, samenvatting: '' })) === 'DNS_TYPE_NIET_ONDERSTEUND' && !s.oproepen.some((o) => /record_(add|delete)/.test(o.url)));
    check('adm.tools lezen: SRV wel gelezen', vanAdmtools(ar(8, '_sip._tcp', 'SRV', '5 5060 sip.voorbeeld.com.ua', '10'), Z)?.prioriteit === 10);
    check('naarAdmtools: MX met priority', naarAdmtools({ naam: Z, type: 'MX', waarde: 'mx.voorbeeld.com.ua', prioriteit: 5, ttl: 3600 }, Z, '1').priority === '5');
  }
  {
    const n = nepAdm(ADM_ZONE, { resterend: (k) => (k >= 2 ? 2 : 59) });
    const a = new AdmtoolsAanbieder(TOKEN, null, n.f);
    check('adm.tools: X-RateLimit-Remaining ≤ 2 → DNS_AANBIEDER_TE_VEEL vóór het volgende verzoek', await codeVan(async () => { await a.leesZone(Z); await a.leesZone(Z); }) === 'DNS_AANBIEDER_TE_VEEL' && n.oproepen.length === 2);
    const m = nepAdm(ADM_ZONE, { mislukt: true });
    check('adm.tools: result=false bij 200 → DNS_AANBIEDER_FOUT', await codeVan(() => new AdmtoolsAanbieder(TOKEN, '777777', m.f).leesZone(Z)) === 'DNS_AANBIEDER_FOUT');
    const g = nepAdm(ADM_ZONE, { status: 401 });
    check('adm.tools: 401 → DNS_AANBIEDER_SLEUTEL_GEWEIGERD', await codeVan(() => new AdmtoolsAanbieder(TOKEN, '777777', g.f).leesZone(Z)) === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
    const onbekend = nepAdm(ADM_ZONE);
    check('adm.tools: domein niet in dns/list → DNS_ZONE_NIET_GEVONDEN', await codeVan(() => new AdmtoolsAanbieder(TOKEN, null, onbekend.f).leesZone('elders.com.ua')) === 'DNS_ZONE_NIET_GEVONDEN');
    check('0 €: adm.tools domain/register en billing geweigerd vóór het netwerk', await codeVan(async () => controleerVerzoek('admtools', 'POST', 'https://adm.tools/action/domain/register/', '')) === 'BETAALDE_ACTIE_GEBLOKKEERD' && await codeVan(async () => controleerVerzoek('admtools', 'POST', 'https://adm.tools/action/billing/pay/', '')) === 'BETAALDE_ACTIE_GEBLOKKEERD');
  }

  // --- NIC.UA
  {
    const n = nepUadns(UA_ZONE);
    const a = new NicuaAanbieder(n.r, ['eigen']);
    const zone = await a.leesZone(UA);
    check('NIC.UA lezen: A met TTL, NS ×3, MX, TXT van de zonetop', vind(zone, UA, 'A')[0]?.ttl === 300 && vind(zone, UA, 'NS').length === 3 && vind(zone, UA, 'MX')[0]?.prioriteit === 10 && vind(zone, UA, 'TXT')[0]?.waarde === 'v=spf1 -all');
    check('NIC.UA lezen: CNAME www, extra naam «eigen» uit de configuratie', vind(zone, `www.${UA}`, 'CNAME')[0]?.waarde === `oud.${UA}` && vind(zone, `eigen.${UA}`, 'AAAA').length === 1);
    check('NIC.UA lezen: na CNAME geen andere typen voor die naam', n.vragen.filter((v) => v.naam === `www.${UA}`).map((v) => v.type).join() === 'A,AAAA,CNAME');
    check('NIC.UA lezen: NS alleen voor de zonetop gevraagd', n.vragen.filter((v) => v.type === 'NS').every((v) => v.naam === UA));
    check('NIC.UA: standaardnamen bevatten _dmarc en _imaps._tcp', NICUA_STANDAARD_NAMEN.includes('_dmarc') && NICUA_STANDAARD_NAMEN.includes('_imaps._tcp'));
    check('NIC.UA: ongeldige extra naam wordt genegeerd', !(new NicuaAanbieder(n.r, ['a b', '../x']) as unknown as { namen: string[] }).namen.some((x) => /\s|\//.test(x)));
  }
  {
    const n = nepUadns(UA_ZONE, { geweigerd: true });
    check('NIC.UA: REFUSED → DNS_NICUA_NS_NIET_ACTIEF (409)', await codeVan(() => new NicuaAanbieder(n.r).leesZone(UA)) === 'DNS_NICUA_NS_NIET_ACTIEF');
  }
  {
    const n = nepUadns(UA_ZONE);
    const a = new NicuaAanbieder(n.r);
    const u = await voerPlanUit({ aanbieder: a, zone: UA, gewenst, momentopname: async () => 'm' });
    check('NIC.UA pijplijn: kaarten in plaats van schrijven, controle toont wat nog ontbreekt', u.toegepast && !u.gecontroleerd && a.kaarten.length > 0 && u.ontbrekend.some((r) => r.type === 'TXT'));
    const kaart = a.kaarten.find((k) => k.type === 'CNAME' && k.actie === 'toevoegen');
    check('NIC.UA kaart: CNAME met afsluitende punt en relatieve naam', kaart?.naamRelatief === 'www' && kaart?.waarde === `nieuw.${Z}.`);
    check('NIC.UA: oude www als «verwijderen»-kaart', a.kaarten.some((k) => k.actie === 'verwijderen' && k.type === 'CNAME' && k.waarde === `oud.${UA}.`));
    check('0 €: api.nic.ua staat dicht (geen enkel pad)', await codeVan(async () => controleerVerzoek('nicua', 'GET', 'https://api.nic.ua/domains', '')) === 'BETAALDE_ACTIE_GEBLOKKEERD');
  }

  // --- fabriek en dienst
  const d: DomeinRij = { id: '11111111-2222-4333-8444-555555555555', userId: 'u1', ruimte: 'prive', domeinAscii: UA, status: 'actief', dnsKoppelingId: '22222222-2222-4333-8444-555555555555' };
  const k = (aanbieder: string, openbareConfig: Record<string, unknown> = {}): KoppelingRij => ({ id: d.dnsKoppelingId!, aanbieder, openbareConfig, geheimEnvelop: 'dek1.a.b.c', ingetrokken: false });
  check('fabriek: alle 10 aanbieders hebben een adapter', DNS_AANBIEDERS.every((a) => (ADAPTERS_KLAAR as readonly string[]).includes(a)) && ADAPTERS_KLAAR.length === 10);
  check('fabriek: adm.tools uit JSON {authToken, domainId}', (await koppelingFabriek({ lees: async () => k('admtools'), ontzegel: async () => JSON.stringify({ authToken: TOKEN, domainId: '777777' }) })(d))?.id === 'admtools');
  {
    let ontzegeld = 0;
    const n = nepUadns(UA_ZONE);
    const a = await koppelingFabriek({ lees: async () => k('nicua', { namen: ['eigen'] }), ontzegel: async () => { ontzegeld++; return ''; }, nicuaResolver: async () => n.r })(d);
    check('fabriek: NIC.UA zonder het geheim te openen', a?.id === 'nicua' && ontzegeld === 0);
    const b: DnsBronnen = { vlagAan: async () => true, domein: async () => d, aanbieder: async () => a, momentopnameOpslaan: async () => 'm', momentopname: async () => null, laatsteMomentopname: async () => null,
      momentopnamen: async () => [], rateLimit: async () => ({ ok: true }), audit: async () => undefined };
    const u = await maakDnsDienst(b).plan({ userId: 'u1', body: { domeinId: d.id, gewenst } });
    const plan = u.data.plan as { handmatig: boolean; kaarten?: unknown[] };
    check('dienst: NIC.UA-plan als handmatig met kaarten', u.status === 200 && plan.handmatig === true && Array.isArray(plan.kaarten) && plan.kaarten.length > 0);
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-admtools-nicua)`);
  return mis ? 1 : 0;
}
