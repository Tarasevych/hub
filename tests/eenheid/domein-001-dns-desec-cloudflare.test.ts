// DOMEIN-001, Віха 4, частина 4.3б — випробування перехідників deSEC і Cloudflare на знеособлених формах відповідей
// з публічної документації (справжніх звернень до постачальників немає: мережу замінено підставною функцією).
// DOMEIN-001, mijlpaal 4, deel 4.3b — tests van de adapters deSEC en Cloudflare op geanonimiseerde antwoordvormen uit de
// openbare documentatie; geen echte verzoeken: het netwerk is vervangen door een nepfunctie.
import { voerPlanUit, berekenPlan, normaliseerRecord, DnsFout, type DnsFetch, type DnsRecord } from '../../backend/dns-aanbieders/poort';
import { DesecAanbieder, DESEC_MIN_TTL, rrsetWijzigingen, vanRrset } from '../../backend/dns-aanbieders/desec';
import { CloudflareAanbieder, vanCloudflare, naarCloudflare } from '../../backend/dns-aanbieders/cloudflare';
import { koppelingFabriek, type KoppelingRij } from '../../backend/eigen-domein-dns-bronnen';
import { maakDnsDienst, type DnsBronnen, type DomeinRij } from '../../backend/eigen-domein-dns';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const Z = 'voorbeeld.nl';
const DESEC_PROEF = 'proefsleutel_desec_00000000000';
const CF_PROEF = 'proefsleutel_cloudflare_000000000000000';
const ZONE_ID = '0123456789abcdef0123456789abcdef';
type Oproep = { methode: string; url: string; koppen: Record<string, string>; body: unknown };
const codeVan = async (f: () => Promise<unknown>) => { try { await f(); return ''; } catch (e) { return e instanceof DnsFout ? e.code : `ANDERS:${(e as Error).message}`; } };

// ------------------------------------------------------------------------------------------- deSEC
type RR = { subname: string; type: string; ttl: number; records: string[] };
function nepDesec(start: RR[], o: { status?: number; tekst?: string; link?: (n: number) => string } = {}) {
  let sets: RR[] = start.map((s) => ({ ...s, records: [...s.records] }));
  const oproepen: Oproep[] = [];
  const f: DnsFetch = async (url, init) => {
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined });
    if (o.status) return { status: o.status, text: async () => o.tekst ?? '{"detail":"Invalid token."}', headers: { get: () => null } };
    if (init.method === 'PATCH') {
      for (const w of JSON.parse(init.body || '[]') as RR[]) {
        sets = sets.filter((s) => !(s.subname === w.subname && s.type === w.type));
        if (w.records.length) sets.push(w);
      }
      return { status: 200, text: async () => JSON.stringify(sets), headers: { get: () => null } };
    }
    const n = oproepen.filter((x) => x.methode === 'GET').length;
    const lijst = o.link ? (n === 1 ? sets.slice(0, 2) : sets.slice(2)) : sets;
    const body = lijst.map((s) => ({ created: '2026-01-01T00:00:00.000000Z', domain: Z, subname: s.subname, name: `${s.subname ? `${s.subname}.` : ''}${Z}.`, type: s.type, records: s.records, ttl: s.ttl, touched: '2026-01-01T00:00:00.000000Z' }));
    return { status: 200, text: async () => JSON.stringify(body), headers: { get: (k: string) => (k === 'link' && o.link ? o.link(n) : null) } };
  };
  return { f, oproepen, sets: () => sets };
}
const DESEC_ZONE: RR[] = [
  { subname: '', type: 'NS', ttl: 3600, records: ['ns1.desec.io.', 'ns2.desec.org.'] },
  { subname: '', type: 'A', ttl: 3600, records: ['192.0.2.1'] },
  { subname: '', type: 'MX', ttl: 3600, records: ['10 mx.ander.nl.'] },
  { subname: '', type: 'TXT', ttl: 3600, records: ['"v=spf1 -all"'] },
  { subname: 'www', type: 'CNAME', ttl: 3600, records: ['oud.voorbeeld.nl.'] },
  { subname: 'sel._domainkey', type: 'TXT', ttl: 3600, records: [`"v=DKIM1; k=rsa; p=${'A'.repeat(240)}" "${'B'.repeat(100)}"`] },
  { subname: '_sip._tcp', type: 'SRV', ttl: 3600, records: ['10 5 5060 sip.voorbeeld.nl.'] },
  { subname: '', type: 'CAA', ttl: 3600, records: ['0 issue "letsencrypt.org"'] },
  { subname: '_25._tcp.mail', type: 'TLSA', ttl: 3600, records: ['3 1 1 abcdef'] },
];

// ------------------------------------------------------------------------------------------- Cloudflare
type CfR = { id: string; name: string; type: string; content?: string; ttl: number; priority?: number; data?: Record<string, unknown>; proxied?: boolean };
function nepCloudflare(start: CfR[], o: { zones?: Array<{ id: string; name: string }>; batchMislukt?: boolean; perPagina?: number } = {}) {
  let records = start.map((r) => ({ ...r }));
  let teller = 100;
  const oproepen: Oproep[] = [];
  const env = (result: unknown, extra: Record<string, unknown> = {}) => ({ status: 200, text: async () => JSON.stringify({ success: true, errors: [], messages: [], result, ...extra }), headers: { get: () => null } });
  const f: DnsFetch = async (url, init) => {
    oproepen.push({ methode: init.method, url, koppen: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined });
    const u = new URL(url);
    if (u.pathname === '/client/v4/zones') return env(o.zones ?? [{ id: ZONE_ID, name: Z }], { result_info: { page: 1, per_page: 20, count: 1, total_count: 1, total_pages: 1 } });
    if (u.pathname.endsWith('/dns_records/batch')) {
      if (o.batchMislukt) return { status: 200, text: async () => JSON.stringify({ success: false, errors: [{ code: 1004, message: 'DNS Validation Error' }] }), headers: { get: () => null } };
      const b = JSON.parse(init.body || '{}') as { deletes: Array<{ id: string }>; posts: Array<Record<string, unknown>> };
      const weg = new Set(b.deletes.map((d) => d.id));
      records = records.filter((r) => !weg.has(r.id));
      const nieuw = b.posts.map((p) => {
        const d = p.data as Record<string, unknown> | undefined;
        return { id: (teller++).toString(16).padStart(32, 'f'), name: String(p.name), type: String(p.type), ttl: Number(p.ttl), priority: p.priority as number | undefined, data: d,
          content: p.type === 'SRV' ? `${d?.weight} ${d?.port} ${d?.target}` : p.type === 'CAA' ? `${d?.flags} ${d?.tag} "${d?.value}"` : String(p.content) };
      });
      records.push(...nieuw);
      return env({ deletes: b.deletes, posts: nieuw });
    }
    const pagina = Number(u.searchParams.get('page') || 1);
    const per = o.perPagina ?? 500;
    const deel = records.slice((pagina - 1) * per, pagina * per);
    return env(deel.map((r) => ({ ...r, proxiable: true, settings: {}, meta: {}, comment: null, tags: [], created_on: '2026-01-01T00:00:00Z', modified_on: '2026-01-01T00:00:00Z' })),
      { result_info: { page: pagina, per_page: per, count: deel.length, total_count: records.length, total_pages: Math.max(1, Math.ceil(records.length / per)) } });
  };
  return { f, oproepen, records: () => records };
}
const id = (n: number) => n.toString(16).padStart(32, 'a');
const CF_ZONE: CfR[] = [
  { id: id(1), name: Z, type: 'A', content: '192.0.2.1', ttl: 1, proxied: true },
  { id: id(2), name: Z, type: 'MX', content: 'mx.ander.nl', priority: 10, ttl: 3600 },
  { id: id(3), name: Z, type: 'TXT', content: '"v=spf1 -all"', ttl: 3600 },
  { id: id(4), name: `www.${Z}`, type: 'CNAME', content: 'oud.voorbeeld.nl', ttl: 1 },
  { id: id(5), name: `_sip._tcp.${Z}`, type: 'SRV', content: '5 5060 sip.voorbeeld.nl', priority: 10, data: { priority: 10, weight: 5, port: 5060, target: 'sip.voorbeeld.nl' }, ttl: 3600 },
  { id: id(6), name: Z, type: 'CAA', content: '0 issue "letsencrypt.org"', data: { flags: 0, tag: 'issue', value: 'letsencrypt.org' }, ttl: 3600 },
  { id: id(7), name: Z, type: 'HTTPS', content: '1 . alpn="h2"', ttl: 300 },
];
const gewenst = [{ naam: '@', type: 'A', waarde: '192.0.2.1', ttl: 300 }, { naam: 'www', type: 'CNAME', waarde: 'nieuw.voorbeeld.nl', ttl: 300 }, { naam: '_dmarc', type: 'TXT', waarde: 'v=DMARC1; p=none', ttl: 300 }];

export async function main() {
  // --- deSEC
  check('deSEC: sleutel met verkeerde vorm → DNS_SLEUTEL_ONGELDIG', await codeVan(async () => new DesecAanbieder('kort')) === 'DNS_SLEUTEL_ONGELDIG');
  {
    const n = nepDesec(DESEC_ZONE);
    const a = new DesecAanbieder(DESEC_PROEF, n.f);
    const zone = await a.leesZone(Z);
    const vind = (naam: string, type: string) => zone.filter((r) => r.naam === naam && r.type === type);
    check('deSEC lezen: NS, A, MX, SPF, CNAME, DKIM, SRV, CAA; TLSA overgeslagen', zone.length === 9 && !zone.some((r) => r.naam.startsWith('_25.')), String(zone.length));
    check('deSEC lezen: MX-prioriteit en doel zonder eindpunt', vind(Z, 'MX')[0]?.prioriteit === 10 && vind(Z, 'MX')[0]?.waarde === 'mx.ander.nl');
    check('deSEC lezen: DKIM-stukken samengevoegd', vind(`sel._domainkey.${Z}`, 'TXT')[0]?.waarde === `v=DKIM1; k=rsa; p=${'A'.repeat(240)}${'B'.repeat(100)}`);
    check('deSEC lezen: SRV-prioriteit los, rest «gewicht poort doel»', vind(`_sip._tcp.${Z}`, 'SRV')[0]?.prioriteit === 10 && vind(`_sip._tcp.${Z}`, 'SRV')[0]?.waarde === '5 5060 sip.voorbeeld.nl');
    check('deSEC: één GET op het toegestane pad met «Token»-kop', n.oproepen.length === 1 && n.oproepen[0]!.url === `https://desec.io/api/v1/domains/${Z}/rrsets/` && n.oproepen[0]!.koppen.Authorization === `Token ${DESEC_PROEF}`);
  }
  {
    const n = nepDesec(DESEC_ZONE);
    const a = new DesecAanbieder(DESEC_PROEF, n.f);
    const u = await voerPlanUit({ aanbieder: a, zone: Z, gewenst, momentopname: async () => 'm' });
    const patch = n.oproepen.find((x) => x.methode === 'PATCH')!;
    const body = patch.body as RR[];
    check('deSEC pijplijn: toegepast en gecontroleerd na opnieuw lezen', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('deSEC: één PATCH met alleen geraakte sets (A, www CNAME, _dmarc TXT)', body.length === 3 && body.every((s) => ['A', 'CNAME', 'TXT'].includes(s.type)) && !body.some((s) => s.type === 'MX' || (s.type === 'TXT' && s.subname === '')), JSON.stringify(body));
    check('deSEC: TTL onder 3600 opgehoogd tot minimum_ttl', body.every((s) => s.ttl === DESEC_MIN_TTL));
    check('deSEC: CNAME vervangen door de volledige nieuwe set met eindpunt', body.find((s) => s.type === 'CNAME')?.records.join() === 'nieuw.voorbeeld.nl.');
    check('deSEC: TXT tussen aanhalingstekens', body.find((s) => s.subname === '_dmarc')?.records[0] === '"v=DMARC1; p=none"');
    check('deSEC: MX, SPF en NS van de zone ongewijzigd', n.sets().some((s) => s.type === 'MX') && n.sets().some((s) => s.type === 'NS' && s.records.length === 2) && n.sets().some((s) => s.type === 'TXT' && s.subname === ''));
  }
  {
    // set verwijderen = lege lijst; een waarde uit een set met twee waarden verwijderen = rest blijft
    const huidig = vanRrset({ subname: '', type: 'A', ttl: 3600, records: ['192.0.2.1', '192.0.2.2'] }, Z);
    const plan = berekenPlan(huidig, [normaliseerRecord({ naam: '@', type: 'A', waarde: '192.0.2.2', ttl: 3600 }, Z)]);
    const w = rrsetWijzigingen(huidig, plan, Z);
    check('deSEC: één waarde uit een set → set met de rest', w.length === 1 && w[0]!.records.join() === '192.0.2.2');
    const leeg = rrsetWijzigingen(vanRrset({ subname: 'oud', type: 'CNAME', ttl: 3600, records: ['x.voorbeeld.nl.'] }, Z), { toevoegen: [], verwijderen: vanRrset({ subname: 'oud', type: 'CNAME', ttl: 3600, records: ['x.voorbeeld.nl.'] }, Z), ongewijzigd: 0, samenvatting: '' }, Z);
    check('deSEC: hele set weg → records []', leeg.length === 1 && leeg[0]!.records.length === 0 && leeg[0]!.subname === 'oud');
  }
  {
    const n = nepDesec(DESEC_ZONE, { link: (k) => (k === 1 ? `<https://desec.io/api/v1/domains/${Z}/rrsets/?cursor=abc>; rel="next"` : '') });
    const zone = await new DesecAanbieder(DESEC_PROEF, n.f).leesZone(Z);
    check('deSEC: paginering via Link rel="next"', n.oproepen.length === 2 && n.oproepen[1]!.url.endsWith('?cursor=abc') && zone.length === 9);
    const vreemd = nepDesec(DESEC_ZONE, { link: () => '<https://kwaad.example/api/v1/domains/x/rrsets/?cursor=1>; rel="next"' });
    await new DesecAanbieder(DESEC_PROEF, vreemd.f).leesZone(Z);
    check('deSEC: «next» naar een andere host wordt genegeerd', vreemd.oproepen.length === 1);
  }
  for (const [status, code] of [[401, 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD'], [404, 'DNS_ZONE_NIET_GEVONDEN'], [429, 'DNS_AANBIEDER_TE_VEEL'], [500, 'DNS_AANBIEDER_FOUT']] as const) {
    const n = nepDesec([], { status });
    let melding = '';
    const c = await codeVan(async () => { try { await new DesecAanbieder(DESEC_PROEF, n.f).leesZone(Z); } catch (e) { melding = (e as Error).message; throw e; } });
    check(`deSEC: HTTP ${status} → ${code}, zonder sleutel of lichaam in de melding`, c === code && !melding.includes(DESEC_PROEF) && !melding.includes('Invalid'));
  }
  {
    const kapot: DnsFetch = async () => ({ status: 200, text: async () => '<html>', headers: { get: () => null } });
    check('deSEC: geen JSON → DNS_AANBIEDER_ANTWOORD_ONGELDIG', await codeVan(() => new DesecAanbieder(DESEC_PROEF, kapot).leesZone(Z)) === 'DNS_AANBIEDER_ANTWOORD_ONGELDIG');
    const netwerk: DnsFetch = async () => { throw new Error('ECONNRESET'); };
    check('deSEC: netwerkfout → DNS_AANBIEDER_ONBEREIKBAAR', await codeVan(() => new DesecAanbieder(DESEC_PROEF, netwerk).leesZone(Z)) === 'DNS_AANBIEDER_ONBEREIKBAAR');
  }

  // --- Cloudflare
  check('Cloudflare: sleutel of zone-id met verkeerde vorm → fout', await codeVan(async () => new CloudflareAanbieder('kort')) === 'DNS_SLEUTEL_ONGELDIG' && await codeVan(async () => new CloudflareAanbieder(CF_PROEF, 'xyz')) === 'DNS_ZONE_ID_ONGELDIG');
  {
    const n = nepCloudflare(CF_ZONE, { perPagina: 4 });
    const a = new CloudflareAanbieder(CF_PROEF, null, n.f);
    const zone = await a.leesZone(Z);
    const vind = (naam: string, type: string) => zone.find((r) => r.naam === naam && r.type === type);
    check('Cloudflare: zone-id opgezocht via GET /zones?name=', n.oproepen[0]!.url.startsWith('https://api.cloudflare.com/client/v4/zones?name=voorbeeld.nl') && n.oproepen[0]!.koppen.Authorization === `Bearer ${CF_PROEF}`);
    check('Cloudflare: twee pagina\'s gelezen (total_pages)', n.oproepen.filter((x) => x.url.includes('/dns_records?')).length === 2 && zone.length === 6, String(zone.length));
    check('Cloudflare: TTL 1 («automatisch») → 300; HTTPS-type overgeslagen', vind(Z, 'A')?.ttl === 300 && !zone.some((r) => (r.type as string) === 'HTTPS'));
    check('Cloudflare: SRV uit data, CAA uit data, TXT zonder aanhalingstekens, id bewaard', vind(`_sip._tcp.${Z}`, 'SRV')?.waarde === '5 5060 sip.voorbeeld.nl' && vind(Z, 'CAA')?.waarde === '0 issue "letsencrypt.org"' && vind(Z, 'TXT')?.waarde === 'v=spf1 -all' && vind(Z, 'A')?.id === id(1));
  }
  {
    const n = nepCloudflare(CF_ZONE);
    const a = new CloudflareAanbieder(CF_PROEF, ZONE_ID, n.f);
    const u = await voerPlanUit({ aanbieder: a, zone: Z, gewenst, momentopname: async () => 'm' });
    const batch = n.oproepen.find((x) => x.url.endsWith('/dns_records/batch'))!;
    const b = batch.body as { deletes: Array<{ id: string }>; posts: Array<Record<string, unknown>> };
    check('Cloudflare: met bewaarde zone-id geen /zones-verzoek', !n.oproepen.some((x) => new URL(x.url).pathname === '/client/v4/zones'));
    check('Cloudflare pijplijn: toegepast en gecontroleerd', u.toegepast && u.gecontroleerd, JSON.stringify(u.ontbrekend));
    check('Cloudflare: één batch — alleen de oude CNAME op id weg, twee posts; A met TTL «automatisch» (= 300) en proxy blijft', batch.methode === 'POST' && b.deletes.map((d) => d.id).join() === id(4) && b.posts.length === 2 && n.records().some((r) => r.id === id(1) && r.proxied === true), JSON.stringify(b));
    check('Cloudflare: nieuwe A en CNAME niet via de proxy, TXT tussen aanhalingstekens', b.posts.filter((p) => p.type !== 'TXT').every((p) => p.proxied === false) && b.posts.find((p) => p.type === 'TXT')?.content === '"v=DMARC1; p=none"');
    check('Cloudflare: MX, SPF, SRV, CAA en HTTPS blijven staan', [1, 2, 3, 5, 6, 7].every((k) => n.records().some((r) => r.id === id(k))));
  }
  {
    check('Cloudflare naar: SRV en CAA als data, MX met priority', JSON.stringify(naarCloudflare(normaliseerRecord({ naam: '_x._tcp', type: 'SRV', prioriteit: 1, waarde: '2 443 doel.voorbeeld.nl', ttl: 300 }, Z)).data) === '{"priority":1,"weight":2,"port":443,"target":"doel.voorbeeld.nl"}'
      && JSON.stringify(naarCloudflare(normaliseerRecord({ naam: '@', type: 'CAA', waarde: '0 issuewild "letsencrypt.org"', ttl: 300 }, Z)).data) === '{"flags":0,"tag":"issuewild","value":"letsencrypt.org"}'
      && naarCloudflare(normaliseerRecord({ naam: '@', type: 'MX', prioriteit: 20, waarde: 'mx.voorbeeld.nl', ttl: 300 }, Z)).priority === 20);
    const lang = 'v=DKIM1; p=' + 'C'.repeat(400);
    const t = naarCloudflare(normaliseerRecord({ naam: 'dkim', type: 'TXT', waarde: lang, ttl: 300 }, Z));
    check('Cloudflare naar: lange TXT in stukken van ≤ 255 octetten', /^"[^"]{255}" "[^"]+"$/.test(String(t.content)));
    check('Cloudflare van: onbekend type → null', vanCloudflare({ id: id(9), name: Z, type: 'SSHFP', content: '1 1 abc', ttl: 300 }, Z) === null);
  }
  {
    const n = nepCloudflare(CF_ZONE, { zones: [{ id: ZONE_ID, name: `ander-${Z}` }] });
    check('Cloudflare: zone met andere naam → DNS_ZONE_NIET_GEVONDEN', await codeVan(() => new CloudflareAanbieder(CF_PROEF, null, n.f).leesZone(Z)) === 'DNS_ZONE_NIET_GEVONDEN');
    const m = nepCloudflare(CF_ZONE, { batchMislukt: true });
    const a = new CloudflareAanbieder(CF_PROEF, ZONE_ID, m.f);
    check('Cloudflare: batch met success=false → DNS_AANBIEDER_FOUT', await codeVan(() => voerPlanUit({ aanbieder: a, zone: Z, gewenst, momentopname: async () => 'm' })) === 'DNS_AANBIEDER_FOUT');
    const zonderId = { toevoegen: [], verwijderen: [normaliseerRecord({ naam: '@', type: 'A', waarde: '192.0.2.1', ttl: 300 }, Z)], ongewijzigd: 0, samenvatting: '' };
    check('Cloudflare: verwijderen zonder id → DNS_RECORD_ID_ONTBREEKT', await codeVan(() => new CloudflareAanbieder(CF_PROEF, ZONE_ID, nepCloudflare([]).f).pasToe(Z, zonderId)) === 'DNS_RECORD_ID_ONTBREEKT');
  }
  {
    // Alle verzoeken van beide adapters passeren de grens van 0 euro: een padfout zou vóór het nepnetwerk breken.
    const n1 = nepDesec(DESEC_ZONE); const n2 = nepCloudflare(CF_ZONE);
    await voerPlanUit({ aanbieder: new DesecAanbieder(DESEC_PROEF, n1.f), zone: Z, gewenst, momentopname: async () => 'm' });
    await voerPlanUit({ aanbieder: new CloudflareAanbieder(CF_PROEF, null, n2.f), zone: Z, gewenst, momentopname: async () => 'm' });
    check('0 €: alleen desec.io en api.cloudflare.com, alleen GET/PATCH/POST op zonepaden', [...n1.oproepen, ...n2.oproepen].every((o) => ['desec.io', 'api.cloudflare.com'].includes(new URL(o.url).host) && /\/(rrsets\/|zones|dns_records(\/batch)?)$/.test(new URL(o.url).pathname)));
  }

  // --- fabriek
  const d: DomeinRij = { id: '11111111-2222-4333-8444-555555555555', userId: 'u1', ruimte: 'prive', domeinAscii: Z, status: 'actief', dnsKoppelingId: '22222222-2222-4333-8444-555555555555' };
  const k = (aanbieder: string, extra: Partial<KoppelingRij> = {}): KoppelingRij => ({ id: d.dnsKoppelingId!, aanbieder, openbareConfig: {}, geheimEnvelop: 'dek1.a.b.c', ingetrokken: false, ...extra });
  {
    const f = koppelingFabriek({ lees: async () => k('desec'), ontzegel: async () => JSON.stringify({ token: DESEC_PROEF }) });
    check('fabriek: zonder koppeling → null (handmatige modus)', (await f({ ...d, dnsKoppelingId: null })) === null);
    check('fabriek: deSEC met JSON-geheim', (await f(d))?.id === 'desec');
    const cf = koppelingFabriek({ lees: async () => k('cloudflare', { openbareConfig: { zoneId: ZONE_ID } }), ontzegel: async () => CF_PROEF });
    check('fabriek: Cloudflare met zoneId uit de openbare configuratie', (await cf(d))?.id === 'cloudflare');
    let ontzegeld = 0;
    const hz = koppelingFabriek({ lees: async () => k('onbekend'), ontzegel: async () => { ontzegeld++; return 'x'; } });
    check('fabriek: onbekende aanbieder zonder adapter → 501 zonder het geheim te openen', await codeVan(() => hz(d)) === 'DNS_AANBIEDER_NIET_BESCHIKBAAR' && ontzegeld === 0);
    const weg = koppelingFabriek({ lees: async () => k('desec', { ingetrokken: true }), ontzegel: async () => DESEC_PROEF });
    check('fabriek: ingetrokken koppeling → DNS_KOPPELING_INGETROKKEN', await codeVan(() => weg(d)) === 'DNS_KOPPELING_INGETROKKEN');
  }
  {
    // gesloten sleutelkluis via de dienst → 423
    const dicht = koppelingFabriek({ lees: async () => k('desec'), ontzegel: async () => { throw Object.assign(new Error('SLEUTELKLUIS_GESLOTEN'), { code: 'SLEUTELKLUIS_GESLOTEN', status: 423 }); } });
    const b: DnsBronnen = { vlagAan: async () => true, domein: async () => d, aanbieder: dicht, momentopnameOpslaan: async () => 'm', momentopname: async () => null, laatsteMomentopname: async () => null,
      momentopnamen: async () => [], rateLimit: async () => ({ ok: true }), audit: async () => undefined };
    const u = await maakDnsDienst(b).plan({ userId: 'u1', body: { domeinId: d.id, gewenst } });
    check('dienst: gesloten sleutelkluis → 423 SLEUTELKLUIS_GESLOTEN', u.status === 423 && u.data.error === 'SLEUTELKLUIS_GESLOTEN');
    const uit = koppelingFabriek({ lees: async () => k('desec'), ontzegel: async () => { throw Object.assign(new Error('SLEUTELKLUIS_UIT'), { code: 'SLEUTELKLUIS_UIT' }); } });
    check('dienst: sleutelkluis uit → 409', (await maakDnsDienst({ ...b, aanbieder: uit }).plan({ userId: 'u1', body: { domeinId: d.id, gewenst } })).status === 409);
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-desec-cloudflare)`);
  return mis ? 1 : 0;
}
