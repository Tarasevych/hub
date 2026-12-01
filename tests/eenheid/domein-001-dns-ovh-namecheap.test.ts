// DOMEIN-001, Віха 4, частина 4.6 — випробування перехідників OVHcloud і Namecheap на знеособлених формах відповідей із публічної
// документації; справжніх звернень немає, мережу замінено підставною функцією.
// DOMEIN-001, mijlpaal 4, deel 4.6 — tests van de adapters OVHcloud en Namecheap; geen echte verzoeken.
import { createHash } from 'node:crypto';
import { voerPlanUit, DnsFout, controleerVerzoek, type DnsFetch, type DnsRecord } from '../../backend/dns-aanbieders/poort';
import { OvhAanbieder, ovhHandtekening, vanOvh, naarOvh, OVH_STANDAARD_TTL } from '../../backend/dns-aanbieders/ovh';
import { NamecheapAanbieder, leesNamecheapXml, naarNamecheap, splitsDomein } from '../../backend/dns-aanbieders/namecheap';
import { koppelingFabriek, ADAPTERS_KLAAR, type KoppelingRij } from '../../backend/eigen-domein-dns-bronnen';
import type { DomeinRij } from '../../backend/eigen-domein-dns';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const Z = 'voorbeeld.nl';
type Oproep = { methode: string; url: string; koppen: Record<string, string>; body: string };
const codeVan = async (f: () => Promise<unknown>) => { try { await f(); return ''; } catch (e) { return e instanceof DnsFout ? e.code : `ANDERS:${(e as Error).message}`; } };
const antwoordTekst = (status: number, tekst: string) => ({ status, text: async () => tekst, headers: { get: () => null } });
const antwoord = (status: number, json: unknown) => antwoordTekst(status, json === undefined || json === null ? (json === null ? 'null' : '') : JSON.stringify(json));
const vind = (z: DnsRecord[], naam: string, type: string) => z.filter((r) => r.naam === naam && r.type === type);
const gewenst = [{ naam: '@', type: 'A', waarde: '192.0.2.1', ttl: 3600 }, { naam: 'www', type: 'CNAME', waarde: 'nieuw.voorbeeld.nl', ttl: 3600 }, { naam: '_dmarc', type: 'TXT', waarde: 'v=DMARC1; p=none', ttl: 3600 }];

// ---------------------------------------------------------------------------------------- OVH
const OVH = { applicationKey: 'proefAK0000000000', applicationSecret: 'proefAS00000000000000000000000000', consumerKey: 'proefCK00000000000000000000000000' };
const SERVERTIJD = 1_798_000_000;
type OR = { id: number; zone: string; subDomain: string; fieldType: string; target: string; ttl: number };
const ovr = (id: number, subDomain: string, fieldType: string, target: string, ttl = 0): OR => ({ id, zone: Z, subDomain, fieldType, target, ttl });
function nepOvh(start: OR[], o: { status?: number } = {}) {
  let records = start.map((r) => ({ ...r }));
  let teller = 5_000_000_000;
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body: init.body || '' });
    const u = new URL(url);
    if (u.pathname === '/1.0/auth/time') return antwoordTekst(200, String(SERVERTIJD));
    const h = init.headers || {};
    const verwacht = `$1$${createHash('sha1').update(`${OVH.applicationSecret}+${OVH.consumerKey}+${init.method}+${url}+${init.body || ''}+${h['X-Ovh-Timestamp']}`).digest('hex')}`;
    if (h['X-Ovh-Signature'] !== verwacht || h['X-Ovh-Application'] !== OVH.applicationKey || h['X-Ovh-Consumer'] !== OVH.consumerKey) return antwoord(400, { message: 'Invalid signature' });
    if (o.status) return antwoord(o.status, { message: 'This credential is not valid' });
    const m = /^\/1\.0\/domain\/zone\/[^/]+\/(record|refresh)(?:\/(\d+))?$/.exec(u.pathname)!;
    if (m[1] === 'refresh') return antwoord(200, null);
    if (init.method === 'GET' && !m[2]) return antwoord(200, records.map((r) => r.id));
    if (init.method === 'GET') return antwoord(200, records.find((r) => r.id === Number(m[2])));
    if (init.method === 'DELETE') { records = records.filter((r) => r.id !== Number(m[2])); return antwoord(200, null); }
    if (init.method === 'POST') { const b = JSON.parse(init.body!); const r = { id: ++teller, zone: Z, ...b }; records.push(r); return antwoord(200, r); }
    return antwoord(400, {});
  };
  return { f, oproepen, records: () => records };
}
const OVH_ZONE: OR[] = [
  ovr(1, '', 'NS', 'dns200.anycast.me.'), ovr(2, '', 'NS', 'ns200.anycast.me.'),
  ovr(3, '', 'A', '192.0.2.1', 3600), ovr(4, '', 'MX', '1 mx1.mail.ovh.net.'), ovr(5, '', 'TXT', '"v=spf1 include:mx.ovh.com ~all"'),
  ovr(6, 'www', 'CNAME', 'oud'), ovr(7, '_sip._tcp', 'SRV', '10 5 5060 sip.voorbeeld.nl.'),
  ovr(8, '', 'CAA', '0 issue "letsencrypt.org"'), ovr(9, '', 'SPF', '"v=spf1 -all"'), ovr(10, '_autodiscover._tcp', 'DKIM', 'x'),
];

// ---------------------------------------------------------------------------------------- Namecheap
const NC = { apiUser: 'proefmens', apiKey: '0123456789abcdef0123456789abcdef' };
const IP = '198.51.100.7';
type NH = { HostId: string; Name: string; Type: string; Address: string; MXPref: string; TTL: string };
const nh = (HostId: number, Name: string, Type: string, Address: string, TTL = '1800', MXPref = '10'): NH => ({ HostId: String(HostId), Name, Type, Address, MXPref, TTL });
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const omhul = (cmd: string, binnen: string, status = 'OK', fout = '') => `<?xml version="1.0" encoding="utf-8"?>\n<ApiResponse Status="${status}" xmlns="http://api.namecheap.com/xml.response">\n  <Errors>${fout}</Errors>\n  <Warnings />\n  <RequestedCommand>${cmd.toLowerCase()}</RequestedCommand>\n  <CommandResponse Type="${cmd}">${binnen}</CommandResponse>\n  <Server>PROEF</Server>\n  <GMTTimeDifference>--5:00</GMTTimeDifference>\n  <ExecutionTime>0.01</ExecutionTime>\n</ApiResponse>`;
function nepNamecheap(start: NH[], o: { fout?: string; emailType?: string } = {}) {
  let hosts = start.map((h) => ({ ...h }));
  let teller = 900;
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body: init.body || '' });
    const p = new URLSearchParams(init.body || '');
    const cmd = p.get('Command') || '';
    if (o.fout) return antwoordTekst(200, omhul(cmd, '', 'ERROR', `<Error Number="${o.fout}">API Key is invalid or API access has not been enabled</Error>`));
    if (p.get('ApiKey') !== NC.apiKey || p.get('ClientIp') !== IP || p.get('SLD') !== 'voorbeeld' || p.get('TLD') !== 'nl') return antwoordTekst(200, omhul(cmd, '', 'ERROR', '<Error Number="2050900">fout</Error>'));
    if (cmd === 'namecheap.domains.dns.getHosts') {
      const lijst = hosts.map((h) => `<host HostId="${h.HostId}" Name="${xmlEsc(h.Name)}" Type="${h.Type}" Address="${xmlEsc(h.Address)}" MXPref="${h.MXPref}" TTL="${h.TTL}" AssociatedAppTitle="" FriendlyName="" IsActive="true" IsDDNSEnabled="false" />`).join('\n');
      return antwoordTekst(200, omhul(cmd, `<DomainDNSGetHostsResult Domain="${Z}" EmailType="${o.emailType ?? 'MX'}" IsUsingOurDNS="true">\n${lijst}\n</DomainDNSGetHostsResult>`));
    }
    if (cmd === 'namecheap.domains.dns.setHosts') {
      const nieuw: NH[] = [];
      for (let i = 1; p.has(`HostName${i}`); i++) nieuw.push(nh(++teller, p.get(`HostName${i}`)!, p.get(`RecordType${i}`)!, p.get(`Address${i}`)!, p.get(`TTL${i}`) || '1800', p.get(`MXPref${i}`) || '10'));
      hosts = nieuw;
      return antwoordTekst(200, omhul(cmd, `<DomainDNSSetHostsResult Domain="${Z}" IsSuccess="true"><Warnings /></DomainDNSSetHostsResult>`));
    }
    return antwoordTekst(200, omhul(cmd, '', 'ERROR', '<Error Number="1">?</Error>'));
  };
  return { f, oproepen, hosts: () => hosts };
}
const NC_ZONE: NH[] = [
  nh(1, '@', 'A', '192.0.2.1', '3600'), nh(2, '@', 'MX', 'mx.ander.nl.', '1800', '10'), nh(3, '@', 'TXT', 'v=spf1 -all'),
  nh(4, 'www', 'CNAME', 'oud.voorbeeld.nl.'), nh(5, 'oud', 'URL301', 'https://elders.example/'), nh(6, 'blog', 'ALIAS', 'host.elders.example.'),
  nh(7, '@', 'CAA', '0 issue "letsencrypt.org"'), nh(8, 'dkim._domainkey', 'TXT', 'v=DKIM1; k=rsa; p=ABC&DEF'),
];

export async function main() {
  // --- OVH
  check('OVH: handtekening $1$ + SHA1 van AS+CK+METHODE+URL+LICHAAM+TIJD', ovhHandtekening('as', 'ck', 'GET', 'https://eu.api.ovh.com/1.0/x', '', 1) === `$1$${createHash('sha1').update('as+ck+GET+https://eu.api.ovh.com/1.0/x++1').digest('hex')}`);
  check('OVH: sleutels met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new OvhAanbieder({ ...OVH, consumerKey: 'kort' })) === 'DNS_SLEUTEL_ONGELDIG');
  check('OVH: onbekend eindpunt → DNS_EINDPUNT_ONGELDIG', await codeVan(async () => new OvhAanbieder(OVH, 'elders')) === 'DNS_EINDPUNT_ONGELDIG');
  {
    const n = nepOvh(OVH_ZONE);
    const zone = await new OvhAanbieder(OVH, 'eu', n.f, () => SERVERTIJD - 120).leesZone(Z);
    check('OVH: eerst /auth/time, daarna ondertekende verzoeken met servertijd', n.oproepen[0]!.url === 'https://eu.api.ovh.com/1.0/auth/time' && n.oproepen.slice(1).every((o) => o.koppen['X-Ovh-Timestamp'] === String(SERVERTIJD)));
    check('OVH: applicatiegeheim nooit verstuurd', n.oproepen.every((o) => !o.url.includes(OVH.applicationSecret) && !Object.values(o.koppen).includes(OVH.applicationSecret) && !o.body.includes(OVH.applicationSecret)));
    check('OVH lezen: lijst van id en één GET per record', n.oproepen.filter((o) => /\/record\/\d+$/.test(o.url)).length === OVH_ZONE.length);
    check('OVH lezen: TTL 0 → 3600, relatief doel «oud» → oud.voorbeeld.nl', vind(zone, `www.${Z}`, 'CNAME')[0]?.ttl === OVH_STANDAARD_TTL && vind(zone, `www.${Z}`, 'CNAME')[0]?.waarde === 'oud.voorbeeld.nl');
    check('OVH lezen: MX en SRV uit target, TXT zonder aanhalingstekens', vind(zone, Z, 'MX')[0]?.prioriteit === 1 && vind(zone, Z, 'MX')[0]?.waarde === 'mx1.mail.ovh.net' && vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.waarde === '5 5060 sip.voorbeeld.nl' && vind(zone, Z, 'TXT')[0]?.waarde === 'v=spf1 include:mx.ovh.com ~all');
    check('OVH lezen: SPF en DKIM (eigen typen van OVH) overgeslagen', !zone.some((r) => ['SPF', 'DKIM'].includes(r.type as string)) && vanOvh(ovr(1, '', 'DKIM', 'x'), Z) === null);
  }
  {
    const n = nepOvh(OVH_ZONE);
    const u = await voerPlanUit({ aanbieder: new OvhAanbieder(OVH, 'eu', n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const schrijf = n.oproepen.filter((o) => o.methode !== 'GET');
    check('OVH pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('OVH: DELETE oude www (id 6), dan twee POST /record, dan refresh', schrijf.length === 4 && schrijf[0]!.methode === 'DELETE' && schrijf[0]!.url.endsWith('/record/6') && schrijf[1]!.url.endsWith('/record') && schrijf[2]!.url.endsWith('/record') && schrijf[3]!.url.endsWith('/refresh'));
    const c = schrijf.map((o) => (o.body ? JSON.parse(o.body) : null)).find((b) => b?.fieldType === 'CNAME');
    check('OVH: nieuwe CNAME relatief met absoluut doel', c?.subDomain === 'www' && c?.target === 'nieuw.voorbeeld.nl.' && c?.ttl === 3600);
    const t = schrijf.map((o) => (o.body ? JSON.parse(o.body) : null)).find((b) => b?.fieldType === 'TXT');
    check('OVH: TXT tussen aanhalingstekens', t?.subDomain === '_dmarc' && t?.target === '"v=DMARC1; p=none"');
  }
  {
    const r = (x: Partial<DnsRecord>) => ({ naam: Z, ttl: 3600, ...x }) as DnsRecord;
    check('naarOvh: MX en SRV als target', naarOvh(r({ type: 'MX', waarde: 'mx.voorbeeld.nl', prioriteit: 5 }), Z).target === '5 mx.voorbeeld.nl.' && naarOvh(r({ naam: `_sip._tcp.${Z}`, type: 'SRV', waarde: '5 5060 sip.voorbeeld.nl', prioriteit: 10 }), Z).target === '10 5 5060 sip.voorbeeld.nl.');
    const n = nepOvh(OVH_ZONE);
    const a = new OvhAanbieder(OVH, 'eu', n.f);
    check('OVH: geen wijzigingen → geen refresh', (await a.pasToe(Z, { toevoegen: [], verwijderen: [], ongewijzigd: 3, samenvatting: '' }), !n.oproepen.some((o) => o.url.endsWith('/refresh'))));
    check('OVH: verwijderen zonder id → DNS_RECORD_ID_ONTBREEKT', await codeVan(() => a.pasToe(Z, { toevoegen: [], verwijderen: [r({ type: 'A', waarde: '192.0.2.1' })], ongewijzigd: 0, samenvatting: '' })) === 'DNS_RECORD_ID_ONTBREEKT');
    const g = nepOvh(OVH_ZONE, { status: 403 });
    check('OVH: 403 → DNS_AANBIEDER_SLEUTEL_GEWEIGERD', await codeVan(() => new OvhAanbieder(OVH, 'eu', g.f).leesZone(Z)) === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
    const ca = nepOvh(OVH_ZONE);
    await new OvhAanbieder(OVH, 'ca', ca.f).leesZone(Z);
    check('OVH: eindpunt «ca» → ca.api.ovh.com', ca.oproepen.every((o) => new URL(o.url).host === 'ca.api.ovh.com'));
  }

  // --- Namecheap
  check('Namecheap: sleutel met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new NamecheapAanbieder({ ...NC, apiKey: 'kort' }, IP)) === 'DNS_SLEUTEL_ONGELDIG');
  check('Namecheap: zonder geldige ClientIp → DNS_CLIENT_IP_ONGELDIG', await codeVan(async () => new NamecheapAanbieder(NC, '')) === 'DNS_CLIENT_IP_ONGELDIG');
  check('Namecheap: SLD/TLD voor co.uk', JSON.stringify(splitsDomein('voorbeeld.co.uk')) === JSON.stringify({ SLD: 'voorbeeld', TLD: 'co.uk' }));
  {
    const n = nepNamecheap(NC_ZONE);
    const zone = await new NamecheapAanbieder(NC, IP, n.f).leesZone(Z);
    const o = n.oproepen[0]!;
    check('Namecheap: POST naar /xml.response, parameters alleen in het lichaam', o.methode === 'POST' && o.url === 'https://api.namecheap.com/xml.response' && !o.url.includes('ApiKey') && new URLSearchParams(o.body).get('Command') === 'namecheap.domains.dns.getHosts');
    check('Namecheap lezen: MXPref als prioriteit, doel zonder eindpunt', vind(zone, Z, 'MX')[0]?.prioriteit === 10 && vind(zone, Z, 'MX')[0]?.waarde === 'mx.ander.nl' && vind(zone, `www.${Z}`, 'CNAME')[0]?.waarde === 'oud.voorbeeld.nl');
    check('Namecheap lezen: XML-entiteiten ontsnapt (&amp; → &)', vind(zone, `dkim._domainkey.${Z}`, 'TXT')[0]?.waarde === 'v=DKIM1; k=rsa; p=ABC&DEF');
    check('Namecheap lezen: URL301 en ALIAS overgeslagen in de zone', !zone.some((r) => ['URL301', 'ALIAS'].includes(r.type as string)) && zone.length === 6);
  }
  {
    const n = nepNamecheap(NC_ZONE);
    const u = await voerPlanUit({ aanbieder: new NamecheapAanbieder(NC, IP, n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const sets = n.oproepen.filter((o) => new URLSearchParams(o.body).get('Command') === 'namecheap.domains.dns.setHosts');
    const p = new URLSearchParams(sets[0]?.body || '');
    check('Namecheap pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('Namecheap: precies één setHosts', sets.length === 1);
    check('Namecheap: URL301 en ALIAS blijven bewaard bij setHosts', n.hosts().some((h) => h.Type === 'URL301' && h.Name === 'oud' && h.Address === 'https://elders.example/') && n.hosts().some((h) => h.Type === 'ALIAS'));
    check('Namecheap: MX, SPF, DKIM en CAA blijven bewaard', ['MX', 'CAA'].every((t) => n.hosts().some((h) => h.Type === t)) && n.hosts().filter((h) => h.Type === 'TXT').length === 3);
    check('Namecheap: oude www weg, nieuwe www met eindpunt', !n.hosts().some((h) => h.Address === 'oud.voorbeeld.nl.') && n.hosts().some((h) => h.Name === 'www' && h.Address === 'nieuw.voorbeeld.nl.'));
    check('Namecheap: EmailType=MX meegestuurd bij MX-records', p.get('EmailType') === 'MX');
    check('Namecheap: geen HostId in setHosts', ![...p.keys()].some((k) => /HostId/i.test(k)));
  }
  {
    check('naarNamecheap: SRV → DNS_TYPE_NIET_ONDERSTEUND', await codeVan(async () => naarNamecheap({ naam: `_sip._tcp.${Z}`, type: 'SRV', waarde: '5 5060 sip.voorbeeld.nl', prioriteit: 10, ttl: 3600 }, Z)) === 'DNS_TYPE_NIET_ONDERSTEUND');
    const n = nepNamecheap(NC_ZONE, { fout: '1011102' });
    check('Namecheap: fout 1011102 → DNS_AANBIEDER_SLEUTEL_GEWEIGERD zonder sleutel', await codeVan(() => new NamecheapAanbieder(NC, IP, n.f).leesZone(Z)) === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
    check('Namecheap: XML zonder ApiResponse → DNS_AANBIEDER_ANTWOORD_ONGELDIG', await codeVan(async () => leesNamecheapXml('<html>')) === 'DNS_AANBIEDER_ANTWOORD_ONGELDIG');
    check('0 €: Namecheap-opdracht buiten de lijst (domains.create) geweigerd vóór het netwerk', await codeVan(async () => controleerVerzoek('namecheap', 'POST', 'https://api.namecheap.com/xml.response', 'Command=namecheap.domains.create')) === 'BETAALDE_ACTIE_GEBLOKKEERD');
    check('0 €: OVH bestelpad geweigerd vóór het netwerk', await codeVan(async () => controleerVerzoek('ovh', 'POST', 'https://eu.api.ovh.com/1.0/order/cart', '')) === 'BETAALDE_ACTIE_GEBLOKKEERD');
  }
  {
    const n1 = nepOvh(OVH_ZONE), n2 = nepNamecheap(NC_ZONE);
    await voerPlanUit({ aanbieder: new OvhAanbieder(OVH, 'eu', n1.f), zone: Z, gewenst, momentopname: async () => 'm' });
    await voerPlanUit({ aanbieder: new NamecheapAanbieder(NC, IP, n2.f), zone: Z, gewenst, momentopname: async () => 'm' });
    check('0 €: alleen eu.api.ovh.com/1.0/{auth/time,domain/zone} en Namecheap getHosts/setHosts', n1.oproepen.every((o) => { const u = new URL(o.url); return u.host === 'eu.api.ovh.com' && (u.pathname === '/1.0/auth/time' || u.pathname.startsWith(`/1.0/domain/zone/${Z}/`)); })
      && n2.oproepen.every((o) => ['namecheap.domains.dns.getHosts', 'namecheap.domains.dns.setHosts'].includes(new URLSearchParams(o.body).get('Command') || '')));
  }
  const d: DomeinRij = { id: '11111111-2222-4333-8444-555555555555', userId: 'u1', ruimte: 'prive', domeinAscii: Z, status: 'actief', dnsKoppelingId: '22222222-2222-4333-8444-555555555555' };
  const k = (aanbieder: string, openbareConfig: Record<string, unknown> = {}): KoppelingRij => ({ id: d.dnsKoppelingId!, aanbieder, openbareConfig, geheimEnvelop: 'dek1.a.b.c', ingetrokken: false });
  check('fabriek: ADAPTERS_KLAAR bevat ovh en namecheap', (ADAPTERS_KLAAR as readonly string[]).includes('ovh') && (ADAPTERS_KLAAR as readonly string[]).includes('namecheap'));
  check('fabriek: OVH uit JSON-geheim met eindpunt uit de openbare configuratie', (await koppelingFabriek({ lees: async () => k('ovh', { eindpunt: 'ca' }), ontzegel: async () => JSON.stringify(OVH) })(d))?.id === 'ovh');
  check('fabriek: Namecheap met clientIp uit de openbare configuratie', (await koppelingFabriek({ lees: async () => k('namecheap', { clientIp: IP }), ontzegel: async () => JSON.stringify(NC) })(d))?.id === 'namecheap');
  check('fabriek: Namecheap zonder clientIp → DNS_CLIENT_IP_ONGELDIG', await codeVan(() => koppelingFabriek({ lees: async () => k('namecheap'), ontzegel: async () => JSON.stringify(NC) })(d)) === 'DNS_CLIENT_IP_ONGELDIG');

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-ovh-namecheap)`);
  return mis ? 1 : 0;
}
