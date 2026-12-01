// DOMEIN-001, редизайн «Власні домени» — випробування нових чистих помічників і вигляду: стани словами з порадою,
// зведення, фільтри, множина, розбір експорту BIND (збіг із серверним читачем), пігулки й примітка, таблиця записів,
// стилі лише на змінних теми, без демонстраційних даних прототипу в коді.
// DOMEIN-001, herontwerp — tests van de nieuwe helpers en weergave: standen in woorden met advies, overzicht, filters,
// meervoud, BIND-export lezen (gelijk aan de serverlezer), pillen en notitie, recordtabel, alleen themavariabelen.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { zoneBestandMaken, zoneBestandLezen } from '../../backend/dns-aanbieders/bind';
import type { DnsRecord } from '../../backend/dns-aanbieders/poort';
import {
  STAND_TEKSTEN, HERSTEL, standSleutel, hostSoorten, domeinHosts, eersteProbleem, domeinOordeel, overzichtTellen, domeinPast,
  GEEN_FILTER, meervoud, zoneTekstLezen, standTekst, type StandUi, type StandWaarde, type StandClient,
} from '../../src/domeinen/eigen-domein-stand-client';
import type { DnsClient, DomeinUi } from '../../src/domeinen/eigen-domein-dns-client';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const uk = (a: string) => a;
const nl = (_a: string, b: string) => b;
const s = (toon: StandUi['toon'], code: string, soort: StandUi['soort'] = 'dns'): StandUi => ({ soort, host: 'x', toon, code, waarden: ['203.0.113.50'], gecontroleerdOp: '2026-11-30T12:00:00Z' });

export async function main() {
  // ------------------------------------------------------------------------------------------- A: woorden
  const korte = Object.values(STAND_TEKSTEN).map((x) => x[0]);
  check('teksten: korte woorden beginnen met een hoofdletter', korte.every((k) => k[0] === k[0]!.toLocaleUpperCase('uk')), korte.filter((k) => k[0] !== k[0]!.toLocaleUpperCase('uk')).join(','));
  check('teksten: geen technische afkortingen in korte woorden', korte.every((k) => !/\b(NXDOMAIN|HTTP|TLS|MX|AAAA|CNAME|RCODE|ERR|SSL)\b/.test(k)), korte.join(','));
  check('teksten: korte woorden kort (≤ 22 tekens)', korte.every((k) => k.length <= 22), korte.filter((k) => k.length > 22).join(','));
  const fout = Object.entries(STAND_TEKSTEN).filter(([c]) => /DNS_(WIJST_ELDERS|GEEN_RECORD)|TLS_(VERLOPEN|GEEN_VERBINDING)|BEREIK_GEEN_ANTWOORD/.test(c)).map(([c]) => c);
  check('herstel: elke foutcode met advies', fout.length >= 4 && fout.every((c) => HERSTEL[c] && HERSTEL[c]![0].length > 10 && HERSTEL[c]![1].length > 10), fout.filter((c) => !HERSTEL[c]).join(','));
  check('herstel: DNS-fouten verwijzen naar kant-en-klare records', HERSTEL.STAND_DNS_WIJST_ELDERS?.[2] === 'gereed' && HERSTEL.STAND_DNS_GEEN_RECORD?.[2] === 'gereed');
  check('standTekst: nieuw kort woord', standTekst(s('goed', 'STAND_DNS_WIJST_HIER'), uk).kort === 'Вказує сюди' && standTekst(null, uk).kort === 'ще не перевірено');

  // ------------------------------------------------------------------------------------------- B: overzicht en filters
  const D: DomeinUi[] = [
    { id: 'a', domeinAscii: 'a.nl', domeinUnicode: 'a.nl', status: 'actief', ruimte: 'prive', aanbieder: 'desec', etiket: 'deSEC', subdomeinen: [{ ascii: 'shop', unicode: 'shop', dienst: 'vitrine', actief: true }] },
    { id: 'b', domeinAscii: 'xn--80aswg.xn--j1amh', domeinUnicode: 'сайт.укр', status: 'actief', ruimte: 'technisch', aanbieder: null, etiket: null, subdomeinen: [{ ascii: 'xn--80a1acn3a', unicode: 'пошта', dienst: 'mail', actief: true }] },
    { id: 'c', domeinAscii: 'c.eu', domeinUnicode: 'c.eu', status: 'wacht_op_txt', ruimte: 'prive', aanbieder: null, etiket: null },
  ];
  check('hosts: top vier controles, mail-sub zonder bereik', JSON.stringify(domeinHosts(D[1]!)) === JSON.stringify([{ sub: '', soorten: ['dns', 'tls', 'bereik', 'mail'] }, { sub: 'xn--80a1acn3a', soorten: ['dns', 'tls', 'mail'] }]));
  check('hosts: overige sub met bereik', JSON.stringify(hostSoorten('vitrine')) === JSON.stringify(['dns', 'tls', 'bereik']));
  const st: Record<string, StandWaarde> = {};
  for (const h of domeinHosts(D[0]!)) for (const x of h.soorten) st[standSleutel('a', h.sub, x)] = s('goed', 'STAND_DNS_WIJST_HIER', x);
  st[standSleutel('a', 'shop', 'dns')] = s('fout', 'STAND_DNS_WIJST_ELDERS');
  st[standSleutel('a', 'shop', 'tls')] = s('fout', 'STAND_TLS_GEEN_VERBINDING', 'tls');
  st[standSleutel('b', '', 'dns')] = s('goed', 'STAND_DNS_WIJST_HIER');
  st[standSleutel('b', '', 'tls')] = 'bezig';
  st[standSleutel('b', '', 'mail')] = s('wacht', 'STAND_MAIL_GEEN_MX', 'mail');
  const oa = domeinOordeel(D[0]!, st), ob = domeinOordeel(D[1]!, st), oc = domeinOordeel(D[2]!, st);
  check('oordeel: twee problemen bij a', oa.toon === 'fout' && oa.problemen === 2 && oa.gecontroleerd === 7 && oa.totaal === 7, JSON.stringify(oa));
  check('oordeel: b nog bezig, niets fout', ob.toon === 'bezig' && ob.problemen === 0 && ob.gecontroleerd === 2, JSON.stringify(ob));
  check('oordeel: niet actief zonder controles', oc.toon === 'inactief' && oc.totaal === 0);
  check('eerste probleem: DNS gaat voor', eersteProbleem({ tls: s('fout', 'X', 'tls'), dns: s('fout', 'Y') }, ['dns', 'tls']) === 'dns' && eersteProbleem({ dns: s('goed', 'Y') }, ['dns']) === null);
  const tel = overzichtTellen(D, st);
  check('overzicht: echte cijfers', tel.domeinen === 3 && tel.subdomeinen === 2 && tel.aandacht === 1 && tel.inactief === 1 && tel.koppelingen === 1 && tel.gecontroleerd === 9 && tel.deel === Math.round((7 / 9) * 100), JSON.stringify(tel));
  check('overzicht: niets gecontroleerd → geen percentage', overzichtTellen(D, {}).deel === null);
  const past = (f: Partial<typeof GEEN_FILTER>) => D.filter((d) => domeinPast(d, { ...GEEN_FILTER, ...f }, st)).map((d) => d.id).join('');
  check('filter: zoeken op Unicode-subdomein', past({ zoek: 'пошта' }) === 'b');
  check('filter: zoeken op Punycode', past({ zoek: 'XN--80A1ACN3A' }) === 'b');
  check('filter: zoeken op aanbieder', past({ zoek: 'desec' }) === 'a');
  check('filter: standen', past({ stand: 'aandacht' }) === 'a' && past({ stand: 'goed' }) === 'b' && past({ stand: 'inactief' }) === 'c');
  check('filter: ruimte en beheer', past({ ruimte: 'technisch' }) === 'b' && past({ beheer: 'koppeling' }) === 'a' && past({ beheer: 'handmatig' }) === 'bc');
  check('meervoud: uk', [1, 2, 5, 11, 21, 22, 25, 112].map((n) => meervoud(n, ['домен', 'домени', 'доменів'], ['domein', 'domeinen'], uk)).join(',') === 'домен,домени,доменів,доменів,домен,домени,доменів,доменів');
  check('meervoud: nl', meervoud(1, ['a', 'b', 'c'], ['domein', 'domeinen'], nl) === 'domein' && meervoud(3, ['a', 'b', 'c'], ['domein', 'domeinen'], nl) === 'domeinen');

  // ------------------------------------------------------------------------------------------- C: BIND-export lezen
  const zone = 'xn--80aswg.xn--j1amh';
  const records: DnsRecord[] = [
    { naam: zone, type: 'A', waarde: '198.51.100.24', ttl: 300 },
    { naam: zone, type: 'AAAA', waarde: '2001:db8::24', ttl: 300 },
    { naam: `www.${zone}`, type: 'CNAME', waarde: `${zone}.`, ttl: 3600 },
    { naam: `xn--80a1acn3a.${zone}`, type: 'MX', waarde: 'mx.mail.example.', ttl: 3600, prioriteit: 10 },
    { naam: zone, type: 'TXT', waarde: 'v=spf1 include:_spf.mail.example -all', ttl: 3600 },
    { naam: `_dmarc.${zone}`, type: 'TXT', waarde: 'v=DMARC1; p=quarantine; rua="mailto:x@y"', ttl: 3600 },
    { naam: zone, type: 'CAA', waarde: '0 issue "letsencrypt.org"', ttl: 3600 },
    { naam: `_sip._tcp.${zone}`, type: 'SRV', waarde: '5 5060 sip.example.', ttl: 3600, prioriteit: 20 },
  ];
  const tekst = zoneBestandMaken(zone, records);
  const server = zoneBestandLezen(tekst, zone).records.map((r) => ({ naam: r.naam, type: r.type, waarde: r.waarde, ttl: r.ttl, prioriteit: r.prioriteit }));
  const client = zoneTekstLezen(tekst, zone).map((r) => ({ naam: r.naam, type: r.type, waarde: r.waarde, ttl: r.ttl, prioriteit: r.prioriteit }));
  const norm = (x: typeof client) => JSON.stringify(x.map((r) => ({ ...r, naam: r.naam.toLowerCase(), waarde: r.waarde.replace(/\.$/, ''), prioriteit: r.prioriteit ?? null })).sort((a, b) => `${a.naam}${a.type}${a.waarde}`.localeCompare(`${b.naam}${b.type}${b.waarde}`)));
  check('BIND: client leest de export als de serverlezer', norm(client) === norm(server), `${norm(client)}\n${norm(server)}`);
  check('BIND: aantal en prioriteit', client.length === 8 && client.find((r) => r.type === 'MX')?.prioriteit === 10 && client.find((r) => r.type === 'SRV')?.prioriteit === 20);
  check('BIND: TXT met puntkomma en aanhalingstekens heel', client.some((r) => r.waarde === 'v=DMARC1; p=quarantine; rua="mailto:x@y"'));
  check('BIND: commentaar, lege regels en $TTL', JSON.stringify(zoneTekstLezen('; kop\n\n$TTL 600\n@ IN A 192.0.2.1\nwww 60 IN A 192.0.2.2', 'v.nl')) === JSON.stringify([{ naam: 'v.nl', type: 'A', waarde: '192.0.2.1', ttl: 600 }, { naam: 'www.v.nl', type: 'A', waarde: '192.0.2.2', ttl: 60 }]));
  check('BIND: kapotte regel overgeslagen', zoneTekstLezen('@ 300 IN A\nwww IN CNAME v.nl.', 'v.nl').length === 1);

  // ------------------------------------------------------------------------------------------- D: weergave
  // Мінімальне оточення оглядача для модулів, що читають window під час завантаження. · Minimale browseromgeving.
  const g = globalThis as Record<string, unknown>;
  if (!g.window) {
    const niets = () => {};
    const opslag = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, key: () => null, length: 0, clear: () => m.clear() }; };
    Object.assign(g, {
      window: globalThis, addEventListener: niets, removeEventListener: niets, dispatchEvent: () => true,
      location: { origin: 'https://proef.invalid', hostname: 'proef.invalid', host: 'proef.invalid', protocol: 'https:', pathname: '/', search: '', hash: '', href: 'https://proef.invalid/' },
      document: { addEventListener: niets, removeEventListener: niets, documentElement: { style: {}, classList: { contains: () => false, add: niets, remove: niets }, lang: 'uk' }, body: {}, visibilityState: 'visible', cookie: '' },
      __TSV_CANONICAL_SERVICE__: new Proxy({}, { get: (_d, k) => (k === 'serviceIds' || k === 'publicServiceIds' ? [] : k === 'domains' || k === 'defaults' || k === 'tabs' ? {} : () => '') }),
      sessionStorage: opslag(), localStorage: opslag(), matchMedia: () => ({ matches: false, addEventListener: niets, removeEventListener: niets }),
    });
  }
  const { StandChips, HostStand } = await import('../../src/domeinen/DomeinBoom');
  const { default: DnsRecords } = await import('../../src/domeinen/DnsRecords');
  const { default: EigenDomeinenDns } = await import('../../src/domeinen/EigenDomeinenDns');
  const chips = renderToString(createElement(StandChips, { t: uk, soorten: ['dns', 'tls', 'mail'], gekozen: null, onKies: () => {},
    waarden: { dns: s('goed', 'STAND_DNS_WIJST_HIER'), tls: s('fout', 'STAND_TLS_GEEN_VERBINDING', 'tls') } }));
  check('pillen: soort en woord, «зараз» in aria-label', chips.includes('edd-chip is-goed') && chips.includes('edd-chip is-fout') && chips.includes('edd-chip is-stil') && chips.includes('Вказує сюди') && chips.includes('Немає з’єднання') && /aria-label="DNS: зараз Вказує сюди/.test(chips));
  check('pillen: groep met naam en aria-pressed', chips.includes('role="group"') && (chips.match(/aria-pressed="false"/g) || []).length === 3);
  const host = renderToString(createElement(HostStand, { t: uk, domeinId: 'a', sub: 'shop', soorten: ['dns', 'tls', 'bereik'], standen: st, controleer: () => {}, onGereed: () => {} }));
  check('notitie: eerste probleem meteen zichtbaar met advies', host.includes('edd-notitie is-fout') && host.includes('DNS: Вказує не туди') && host.includes(HERSTEL.STAND_DNS_WIJST_ELDERS![0]));
  check('notitie: knoppen herstellen en opnieuw', host.includes('Виправити: готові записи') && host.includes('Перевірити ще раз'));
  const rustig = renderToString(createElement(HostStand, { t: uk, domeinId: 'a', soorten: ['dns'], standen: st, controleer: () => {}, onGereed: () => {} }));
  check('notitie: niets mis → geen notitie', !rustig.includes('edd-notitie'));
  const dc = { bindUit: async () => ({ bestandsnaam: 'x', tekst: '' }) } as unknown as DnsClient;
  const rec = renderToString(createElement(DnsRecords, { t: uk, c: dc, domein: D[0]!, onBewerk: () => {} }));
  check('recordtabel: zoeken, kolommen, compact, eerst laden', rec.includes('id="edd-records-zoek"') && rec.includes('Колонки') && rec.includes('aria-pressed="true"') && rec.includes('Читаю записи зони'));
  const sc = { status: async () => { throw new Error('geen netwerk'); }, favicon: async () => ({ geen: true, reden: 'x' }), subdomeinMaken: async () => { throw new Error('x'); } } as unknown as StandClient;
  const lijstClient = { lijst: async () => [], bindUit: dc.bindUit } as unknown as DnsClient;
  const pagina = renderToString(createElement(EigenDomeinenDns, { lang: 'uk', tabContext: 't', sourceOrigin: 'https://x', vlagAan: true, client: lijstClient, standClient: sc }));
  check('pagina: kop, omschrijving, knop «Додати домен», één «?»', pagina.includes('<h1 id="edd-kop-domeinen"') && pagina.includes('Керування доменами, адресами та станом служб.') && pagina.includes('Додати домен') && (pagina.match(/aria-expanded/g) || []).length === 1);
  const paginaNl = renderToString(createElement(EigenDomeinenDns, { lang: 'nl', tabContext: 't', sourceOrigin: 'https://x', vlagAan: true, client: lijstClient, standClient: sc }));
  check('pagina nl: zonder Cyrillisch', paginaNl.includes('Eigen domeinen') && paginaNl.includes('Domein toevoegen') && !/\p{Script=Cyrillic}/u.test(paginaNl));

  // ------------------------------------------------------------------------------------------- E: bron en stijl
  const css = readFileSync('src/domeinen/eigen-domeinen.css', 'utf8');
  const deel = css.slice(css.indexOf('Редизайн за прототипом'));
  const kleuren = deel.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) || [];
  check('css herontwerp: alleen themavariabelen, geen vaste kleuren', deel.length > 1000 && kleuren.length === 0, kleuren.join(','));
  check('css herontwerp: geen !important en geen position: fixed', !/!important|position:\s*fixed/.test(deel));
  const bron = ['EigenDomeinenDns.tsx', 'DnsRecords.tsx', 'DomeinBoom.tsx', 'eigen-domein-stand-client.ts'].map((f) => readFileSync(`src/domeinen/${f}`, 'utf8')).join('\n');
  check('geen demogegevens uit het prototype in de code', !/tarasevych\.nl|werkplaats\.be|сайт\.укр|xn--80aswg|78\s?%/.test(bron));
  check('server ongewijzigd: geen nieuwe route voor toevoegen', !/domein_toevoegen|DNS_API\.toevoegen/.test(bron));

  const f = resultaten.filter((r) => !r.ok);
  console.log(`${resultaten.length - f.length}/${resultaten.length} geslaagd (domein-001-ontwerp)`);
  if (f.length) process.exitCode = 1;
}
