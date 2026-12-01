// DOMEIN-001, Віха 4, частина 4.5 — випробування перехідників Porkbun і TransIP на знеособлених формах відповідей із публічної
// документації; справжніх звернень немає, мережу замінено підставною функцією. Ключ RSA створюється в самому тесті.
// DOMEIN-001, mijlpaal 4, deel 4.5 — tests van de adapters Porkbun en TransIP; geen echte verzoeken; de RSA-sleutel wordt in de test gemaakt.
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { voerPlanUit, DnsFout, type DnsFetch, type DnsRecord } from '../../backend/dns-aanbieders/poort';
import { PorkbunAanbieder, vanPorkbun, naarPorkbun, PORKBUN_MIN_TTL } from '../../backend/dns-aanbieders/porkbun';
import { TransipAanbieder, vanTransip, naarTransip, transipTtl } from '../../backend/dns-aanbieders/transip';
import { koppelingFabriek, ADAPTERS_KLAAR, type KoppelingRij } from '../../backend/eigen-domein-dns-bronnen';
import type { DomeinRij } from '../../backend/eigen-domein-dns';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const Z = 'voorbeeld.nl';
const PK = `pk1_${'0'.repeat(64)}`, SK = `sk1_${'1'.repeat(64)}`;
type Oproep = { methode: string; url: string; koppen: Record<string, string>; body: any; ruw: string };
const codeVan = async (f: () => Promise<unknown>) => { try { await f(); return ''; } catch (e) { return e instanceof DnsFout ? e.code : `ANDERS:${(e as Error).message}`; } };
const antwoord = (status: number, json: unknown) => ({ status, text: async () => (json === undefined ? '' : JSON.stringify(json)), headers: { get: () => null } });
const vind = (z: DnsRecord[], naam: string, type: string) => z.filter((r) => r.naam === naam && r.type === type);
const gewenst = [{ naam: '@', type: 'A', waarde: '192.0.2.1', ttl: 600 }, { naam: 'www', type: 'CNAME', waarde: 'nieuw.voorbeeld.nl', ttl: 600 }, { naam: '_dmarc', type: 'TXT', waarde: 'v=DMARC1; p=none', ttl: 600 }];

// ---------------------------------------------------------------------------------------- Porkbun
type PbR = { id: string; name: string; type: string; content: string; ttl: string; prio: string | null; notes: string };
const pb = (id: number, name: string, type: string, content: string, ttl = '600', prio: string | null = null): PbR => ({ id: String(id), name, type, content, ttl, prio, notes: '' });
function nepPorkbun(start: PbR[], o: { status?: number; fout?: boolean } = {}) {
  let records = start.map((r) => ({ ...r }));
  let teller = 500000;
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : {};
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body, ruw: init.body || '' });
    if (o.status) return antwoord(o.status, { status: 'ERROR', message: 'Invalid API key. (002)' });
    if (body.apikey !== PK || body.secretapikey !== SK) return antwoord(400, { status: 'ERROR', message: 'Invalid API key. (002)' });
    if (o.fout) return antwoord(200, { status: 'ERROR', message: 'iets' });
    const p = new URL(url).pathname;
    let m: RegExpExecArray | null;
    if (/\/dns\/retrieve\//.test(p)) return antwoord(200, { status: 'SUCCESS', cloudflare: 'enabled', records });
    if (/\/dns\/create\//.test(p)) { const id = String(++teller); const fq = body.name ? `${body.name}.${Z}` : Z; records.push(pb(Number(id), fq, body.type, body.content, body.ttl, body.prio ?? null)); return antwoord(200, { status: 'SUCCESS', id: Number(id) }); }
    if ((m = /\/dns\/delete\/[^/]+\/(\d+)$/.exec(p))) { records = records.filter((r) => r.id !== m![1]); return antwoord(200, { status: 'SUCCESS' }); }
    return antwoord(400, { status: 'ERROR' });
  };
  return { f, oproepen, records: () => records };
}
const PB_ZONE: PbR[] = [
  pb(1, Z, 'NS', 'curitiba.ns.porkbun.com', '86400'), pb(2, Z, 'NS', 'fortaleza.ns.porkbun.com', '86400'),
  pb(3, Z, 'A', '192.0.2.1'), pb(4, Z, 'MX', 'mx.ander.nl', '600', '10'), pb(5, Z, 'TXT', 'v=spf1 -all'),
  pb(6, `www.${Z}`, 'CNAME', 'oud.voorbeeld.nl'), pb(7, `_sip._tcp.${Z}`, 'SRV', '5 5060 sip.voorbeeld.nl', '600', '10'),
  pb(8, Z, 'CAA', '0 issue "letsencrypt.org"'), pb(9, Z, 'ALIAS', 'pixie.porkbun.com'),
];

// ---------------------------------------------------------------------------------------- TransIP
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const TOKEN = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzUxMiJ9.proef.handtekening';
type TE = { name: string; expire: number; type: string; content: string };
function nepTransip(start: TE[], o: { slechteHandtekening?: boolean } = {}) {
  let entries = start.map((e) => ({ ...e }));
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body, ruw: init.body || '' });
    const p = new URL(url).pathname;
    if (p === '/v6/auth') {
      const v = createVerify('RSA-SHA512'); v.update(init.body || ''); v.end();
      const ok = !o.slechteHandtekening && v.verify(publicKey, init.headers?.Signature || '', 'base64');
      return ok ? antwoord(201, { token: TOKEN }) : antwoord(401, { error: 'Invalid signature' });
    }
    if (init.headers?.Authorization !== `Bearer ${TOKEN}`) return antwoord(401, { error: 'Your access token has been revoked.' });
    if (init.method === 'GET') return antwoord(200, { dnsEntries: entries });
    const e = body.dnsEntry as TE;
    if (init.method === 'POST') { entries.push(e); return antwoord(201, undefined); }
    if (init.method === 'DELETE') {
      const voor = entries.length;
      entries = entries.filter((x) => !(x.name === e.name && x.type === e.type && x.content === e.content && x.expire === e.expire));
      return voor === entries.length ? antwoord(404, { error: 'not found' }) : antwoord(204, undefined);
    }
    return antwoord(405, {});
  };
  return { f, oproepen, entries: () => entries };
}
const TR_ZONE: TE[] = [
  { name: '@', expire: 86400, type: 'NS', content: 'ns0.transip.net.' }, { name: '@', expire: 86400, type: 'NS', content: 'ns1.transip.nl.' },
  { name: '@', expire: 300, type: 'A', content: '192.0.2.1' },
  { name: '@', expire: 3600, type: 'MX', content: '10 mx.ander.nl.' },
  { name: '@', expire: 3600, type: 'TXT', content: 'v=spf1 -all' },
  { name: 'www', expire: 3600, type: 'CNAME', content: 'oud' },
  { name: 'kaal', expire: 3600, type: 'CNAME', content: '@' },
  { name: '_sip._tcp', expire: 3600, type: 'SRV', content: '10 5 5060 sip.voorbeeld.nl.' },
  { name: '@', expire: 3600, type: 'CAA', content: '0 issue "letsencrypt.org"' },
  { name: '@', expire: 3600, type: 'SSHFP', content: '1 1 abcdef' },
];

export async function main() {
  // --- Porkbun
  check('Porkbun: sleutels met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new PorkbunAanbieder('pk1_x', SK)) === 'DNS_SLEUTEL_ONGELDIG' && await codeVan(async () => new PorkbunAanbieder(PK, 'geheim')) === 'DNS_SLEUTEL_ONGELDIG');
  {
    const n = nepPorkbun(PB_ZONE);
    const zone = await new PorkbunAanbieder(PK, SK, n.f).leesZone(Z);
    check('Porkbun lezen: volledige namen, TTL als tekst → getal', vind(zone, Z, 'NS').length === 2 && vind(zone, Z, 'NS')[0]!.ttl === 86400 && vind(zone, `www.${Z}`, 'CNAME')[0]?.waarde === 'oud.voorbeeld.nl');
    check('Porkbun lezen: MX-prioriteit uit prio, SRV «gewicht poort doel»', vind(zone, Z, 'MX')[0]?.prioriteit === 10 && vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.waarde === '5 5060 sip.voorbeeld.nl');
    check('Porkbun lezen: ALIAS (onbekend type) overgeslagen, id bewaard', !zone.some((r) => (r.type as string) === 'ALIAS') && vind(zone, Z, 'A')[0]?.id === '3');
    check('Porkbun: één POST naar /dns/retrieve met sleutels alleen in het lichaam', n.oproepen.length === 1 && n.oproepen[0]!.methode === 'POST' && new URL(n.oproepen[0]!.url).pathname === `/api/json/v3/dns/retrieve/${Z}` && !n.oproepen[0]!.url.includes(SK) && !JSON.stringify(n.oproepen[0]!.koppen).includes(SK));
  }
  {
    const n = nepPorkbun(PB_ZONE);
    const u = await voerPlanUit({ aanbieder: new PorkbunAanbieder(PK, SK, n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const schrijf = n.oproepen.filter((o) => !o.url.includes('/retrieve/'));
    check('Porkbun pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('Porkbun: eerst delete van oude www (id 6), dan create', schrijf[0]?.url.endsWith(`/dns/delete/${Z}/6`) && schrijf.slice(1).every((o) => o.url.endsWith(`/dns/create/${Z}`)) && schrijf.length === 3);
    const c = schrijf.find((o) => o.body.type === 'CNAME');
    check('Porkbun: create met relatieve naam en TTL als tekst', c?.body.name === 'www' && c?.body.content === 'nieuw.voorbeeld.nl' && c?.body.ttl === '600');
    const t = schrijf.find((o) => o.body.type === 'TXT');
    check('Porkbun: TXT zonder aanhalingstekens', t?.body.name === '_dmarc' && t?.body.content === 'v=DMARC1; p=none');
    check('Porkbun: A, MX, NS en CAA niet aangeraakt', n.records().filter((r) => ['A', 'MX', 'NS', 'CAA'].includes(r.type)).length === 5);
  }
  {
    check('naarPorkbun: TTL onder 600 → 600, zonetop leeg, MX met prio', JSON.stringify(naarPorkbun({ naam: Z, type: 'MX', waarde: 'mx.voorbeeld.nl', ttl: 60, prioriteit: 5 }, Z)) === JSON.stringify({ name: '', type: 'MX', content: 'mx.voorbeeld.nl', ttl: String(PORKBUN_MIN_TTL), prio: '5' }));
    check('vanPorkbun: onbekend type → null', vanPorkbun(pb(1, Z, 'HTTPS', 'x'), Z) === null);
    const n = nepPorkbun(PB_ZONE);
    check('Porkbun: verwijderen zonder id → DNS_RECORD_ID_ONTBREEKT, niets verstuurd', await codeVan(() => new PorkbunAanbieder(PK, SK, n.f).pasToe(Z, { toevoegen: [], verwijderen: [{ naam: Z, type: 'A', waarde: '192.0.2.1', ttl: 600 }], ongewijzigd: 0, samenvatting: '' })) === 'DNS_RECORD_ID_ONTBREEKT' && n.oproepen.length === 0);
  }
  {
    const n = nepPorkbun(PB_ZONE, { status: 400 });
    const e = await codeVan(() => new PorkbunAanbieder(PK, SK, n.f).leesZone(Z));
    check('Porkbun: 400 → DNS_AANBIEDER_FOUT zonder sleutels in de melding', e === 'DNS_AANBIEDER_FOUT' && !e.includes(SK));
    const s = nepPorkbun(PB_ZONE, { fout: true });
    check('Porkbun: status ERROR bij 200 → DNS_AANBIEDER_FOUT', await codeVan(() => new PorkbunAanbieder(PK, SK, s.f).leesZone(Z)) === 'DNS_AANBIEDER_FOUT');
  }

  // --- TransIP
  check('TransIP: ongeldige PEM → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new TransipAanbieder('mens', 'geen sleutel')) === 'DNS_SLEUTEL_ONGELDIG');
  check('TransIP: ongeldige login → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new TransipAanbieder('mens met spaties', PEM)) === 'DNS_SLEUTEL_ONGELDIG');
  {
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    check('TransIP: geen RSA-sleutel → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new TransipAanbieder('mens', ec)) === 'DNS_SLEUTEL_ONGELDIG');
  }
  {
    const a = new TransipAanbieder('mens', PEM);
    const { body, handtekening } = a.maakAanmelding('0123456789abcdef0123456789abcdef');
    const v = createVerify('RSA-SHA512'); v.update(body); v.end();
    const j = JSON.parse(body);
    check('TransIP: handtekening RSA-SHA512 over het exacte lichaam', v.verify(publicKey, handtekening, 'base64'));
    check('TransIP: lichaam met login, nonce, read_only=false, 30 minuten, global_key', j.login === 'mens' && j.nonce === '0123456789abcdef0123456789abcdef' && j.read_only === false && j.expiration_time === '30 minutes' && j.global_key === true);
    check('TransIP: elke aanmelding een nieuwe nonce', JSON.parse(a.maakAanmelding().body).nonce !== JSON.parse(a.maakAanmelding().body).nonce);
  }
  {
    const n = nepTransip(TR_ZONE);
    const zone = await new TransipAanbieder('mens', PEM, n.f).leesZone(Z);
    check('TransIP: eerst POST /v6/auth met Signature, dan GET met Bearer', n.oproepen[0]!.url === 'https://api.transip.nl/v6/auth' && !!n.oproepen[0]!.koppen.Signature && n.oproepen[1]!.koppen.Authorization === `Bearer ${TOKEN}`);
    check('TransIP: privésleutel nooit verstuurd', n.oproepen.every((o) => !o.ruw.includes('PRIVATE KEY') && !JSON.stringify(o.koppen).includes('PRIVATE KEY')));
    check('TransIP lezen: «@» → zonenaam, expire → TTL', vind(zone, Z, 'A')[0]?.ttl === 300 && vind(zone, Z, 'NS').length === 2);
    check('TransIP lezen: relatief doel «oud» → oud.voorbeeld.nl, «@» → zone', vind(zone, `www.${Z}`, 'CNAME')[0]?.waarde === 'oud.voorbeeld.nl' && vind(zone, `kaal.${Z}`, 'CNAME')[0]?.waarde === Z);
    check('TransIP lezen: MX en SRV uit content', vind(zone, Z, 'MX')[0]?.prioriteit === 10 && vind(zone, Z, 'MX')[0]?.waarde === 'mx.ander.nl' && vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.prioriteit === 10 && vind(zone, `_sip._tcp.${Z}`, 'SRV')[0]?.waarde === '5 5060 sip.voorbeeld.nl');
    check('TransIP lezen: SSHFP (onbekend type) overgeslagen', !zone.some((r) => (r.type as string) === 'SSHFP') && vanTransip({ name: '@', expire: 60, type: 'SSHFP', content: 'x' }, Z) === null);
  }
  {
    const n = nepTransip(TR_ZONE);
    const u = await voerPlanUit({ aanbieder: new TransipAanbieder('mens', PEM, n.f), zone: Z, gewenst, momentopname: async () => 'm' });
    const schrijf = n.oproepen.filter((o) => o.methode === 'POST' || o.methode === 'DELETE').filter((o) => !o.url.endsWith('/auth'));
    check('TransIP pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('TransIP: één aanmelding voor de hele pijplijn', n.oproepen.filter((o) => o.url.endsWith('/auth')).length === 1);
    check('TransIP: A (300 → 600 vraagt 3600) verwijderd met de exacte gelezen vorm', schrijf.some((o) => o.methode === 'DELETE' && o.body.dnsEntry.type === 'A' && o.body.dnsEntry.expire === 300));
    check('TransIP: oude www verwijderd met content «oud» zoals gelezen', schrijf.some((o) => o.methode === 'DELETE' && o.body.dnsEntry.name === 'www' && o.body.dnsEntry.content === 'oud'));
    const c = schrijf.find((o) => o.methode === 'POST' && o.body.dnsEntry.type === 'CNAME');
    check('TransIP: nieuwe CNAME met absoluut doel en toegestane expire', c?.body.dnsEntry.name === 'www' && c?.body.dnsEntry.content === 'nieuw.voorbeeld.nl.' && c?.body.dnsEntry.expire === 3600);
    check('TransIP: eerst alle DELETE, dan POST', schrijf.findIndex((o) => o.methode === 'POST') > schrijf.map((o) => o.methode).lastIndexOf('DELETE'));
    check('TransIP: MX, TXT van de zonetop, NS en CAA niet aangeraakt', !schrijf.some((o) => ['MX', 'NS', 'CAA'].includes(o.body.dnsEntry.type) || (o.body.dnsEntry.type === 'TXT' && o.body.dnsEntry.name === '@')));
  }
  {
    check('transipTtl: 1 → 60, 600 → 3600, 100000 → 86400', transipTtl(1) === 60 && transipTtl(600) === 3600 && transipTtl(100000) === 86400);
    const srv = naarTransip({ naam: `_sip._tcp.${Z}`, type: 'SRV', waarde: '5 5060 sip.voorbeeld.nl', prioriteit: 10, ttl: 3600 }, Z);
    check('naarTransip: SRV «prio gewicht poort doel.»', srv.content === '10 5 5060 sip.voorbeeld.nl.' && srv.name === '_sip._tcp');
    const n = nepTransip(TR_ZONE, { slechteHandtekening: true });
    check('TransIP: geweigerde aanmelding → DNS_AANBIEDER_SLEUTEL_GEWEIGERD', await codeVan(() => new TransipAanbieder('mens', PEM, n.f).leesZone(Z)) === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
  }

  // --- 0 € en fabriek
  {
    const n1 = nepPorkbun(PB_ZONE), n2 = nepTransip(TR_ZONE);
    await voerPlanUit({ aanbieder: new PorkbunAanbieder(PK, SK, n1.f), zone: Z, gewenst, momentopname: async () => 'm' });
    await voerPlanUit({ aanbieder: new TransipAanbieder('mens', PEM, n2.f), zone: Z, gewenst, momentopname: async () => 'm' });
    check('0 €: alleen api.porkbun.com/dns en api.transip.nl/v6/{auth,domains/<zone>/dns}', [...n1.oproepen, ...n2.oproepen].every((o) => { const u = new URL(o.url); return (u.host === 'api.porkbun.com' && /^\/api\/json\/v3\/dns\/(retrieve|create|delete)\//.test(u.pathname)) || (u.host === 'api.transip.nl' && (u.pathname === '/v6/auth' || u.pathname === `/v6/domains/${Z}/dns`)); }));
  }
  const d: DomeinRij = { id: '11111111-2222-4333-8444-555555555555', userId: 'u1', ruimte: 'prive', domeinAscii: Z, status: 'actief', dnsKoppelingId: '22222222-2222-4333-8444-555555555555' };
  const k = (aanbieder: string): KoppelingRij => ({ id: d.dnsKoppelingId!, aanbieder, openbareConfig: {}, geheimEnvelop: 'dek1.a.b.c', ingetrokken: false });
  check('fabriek: ADAPTERS_KLAAR bevat porkbun en transip', (ADAPTERS_KLAAR as readonly string[]).includes('porkbun') && (ADAPTERS_KLAAR as readonly string[]).includes('transip'));
  check('fabriek: Porkbun uit JSON {apikey, secretapikey}', (await koppelingFabriek({ lees: async () => k('porkbun'), ontzegel: async () => JSON.stringify({ apikey: PK, secretapikey: SK }) })(d))?.id === 'porkbun');
  check('fabriek: TransIP uit JSON {login, privateKey}', (await koppelingFabriek({ lees: async () => k('transip'), ontzegel: async () => JSON.stringify({ login: 'mens', privateKey: PEM }) })(d))?.id === 'transip');
  check('fabriek: Porkbun met kaal geheim → DNS_SLEUTEL_ONGELDIG', await codeVan(() => koppelingFabriek({ lees: async () => k('porkbun'), ontzegel: async () => PK })(d)) === 'DNS_SLEUTEL_ONGELDIG');

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-porkbun-transip)`);
  return mis ? 1 : 0;
}
