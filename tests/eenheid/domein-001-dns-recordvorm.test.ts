// DOMEIN-001, частина 4.12 — випробування форми запису DNS: перелік типів і причини неактивних, TTL зі списку й межі
// постачальників, перевірка полів із конкретною причиною, форма ↔ запис, набір пари для списку «було → стане» і повний шлях
// форма → рядок → сервер (normaliseerRecord + berekenPlan) без зміни серверної логіки; вигляд форми й мова.
// DOMEIN-001, deel 4.12 — tests van het recordformulier: typen en redenen, TTL-lijst en grenzen per aanbieder, veldcontrole met
// reden, formulier ↔ record, paarset voor de lijst en het hele pad formulier → regel → server zonder serverwijziging.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { zoneBestandLezen } from '../../backend/dns-aanbieders/bind';
import { normaliseerRecord, berekenPlan } from '../../backend/dns-aanbieders/poort';
import {
  ALLE_TYPES, typeStaat, TTL_KEUZES, ttlStaat, ttlSec, LEGE_VORM, controleer, naarRecord, vanRecord, naamAbsoluut, ipv4Fout, ipv6Fout, hostFout,
  paarWijziging, lijstMetSets, kanVerwijderen, type Vorm,
} from '../../src/domeinen/dns-recordvorm';
import { gewenstLezen, gewenstTekst } from '../../src/domeinen/eigen-domein-dns-client';
import { zoneTekstLezen } from '../../src/domeinen/eigen-domein-stand-client';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const uk = (a: string) => a;
const nl = (_a: string, b: string) => b;
const Z = 'voorbeeld.nl';
const ZONE = ['$ORIGIN voorbeeld.nl.', '$TTL 3600', '@ 300 IN A 192.0.2.1', '@ 3600 IN MX 10 mx1.mail.example.', '@ 3600 IN MX 20 mx2.mail.example.',
  'www 3600 IN CNAME voorbeeld.nl.', '@ 3600 IN CAA 0 issue "letsencrypt.org"', '_sip._tcp 3600 IN SRV 10 5 5060 sip.voorbeeld.nl.', '@ 3600 IN TXT "v=spf1 -all"'].join('\n');
const v = (x: Partial<Vorm>): Vorm => ({ ...LEGE_VORM, ...x });
const fout = (x: Partial<Vorm>, veld: string, rijen = zoneTekstLezen(ZONE, Z)) => controleer(v(x), Z, rijen).fouten[veld as 'waarde']?.[0] ?? '';

export async function main() {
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

  // Типи · typen
  check('typen: 21 uit de lijst van Cloudflare, 8 actief', ALLE_TYPES.length === 21 && ALLE_TYPES.filter((t) => typeStaat(t, 'cloudflare').actief).join(',') === 'A,AAAA,CAA,CNAME,MX,NS,SRV,TXT');
  check('typen: elke uitgeschakelde met reden in uk en nl', ALLE_TYPES.filter((t) => !typeStaat(t, null).actief).every((t) => { const r = typeStaat(t, null).reden; return !!r && r[0].length > 20 && r[1].length > 20 && !/\p{Script=Cyrillic}/u.test(r[1]); }));
  check('typen: DS/DNSKEY → DNSSEC, PTR → omgekeerde zone', /DNSSEC/.test(typeStaat('DS', null).reden![0]) && /зворотній/.test(typeStaat('PTR', null).reden![0]));
  check('typen: SRV uit bij namecheap en admtools, aan bij deSEC', !typeStaat('SRV', 'namecheap').actief && !typeStaat('SRV', 'admtools').actief && typeStaat('SRV', 'desec').actief);
  // TTL
  check('TTL: 12 keuzes, automatisch = 3600', TTL_KEUZES.length === 12 && ttlSec('auto') === 3600 && TTL_KEUZES.map((k) => k.label[0]).join(',') === 'Авто,1 хв,2 хв,5 хв,10 хв,15 хв,30 хв,1 год,2 год,5 год,12 год,1 доба');
  check('TTL: deSEC onder 1 uur uit, admin.tools alleen automatisch', !ttlStaat('300', 'desec').actief && ttlStaat('3600', 'desec').actief && !ttlStaat('60', 'admtools').actief && ttlStaat('auto', 'admtools').actief && ttlStaat('60', 'cloudflare').actief);
  // Імена · namen
  check('naam: @, leeg en het domein zelf → apex', ['@', '', ' voorbeeld.nl ', 'voorbeeld.nl.'].every((n) => naamAbsoluut(n, Z).naam === Z));
  check('naam: www en volledige naam', naamAbsoluut('WWW', Z).naam === 'www.voorbeeld.nl' && naamAbsoluut('www.voorbeeld.nl', Z).naam === 'www.voorbeeld.nl');
  check('naam: Unicode → Punycode', naamAbsoluut('пошта', Z).naam === 'xn--80a1acn3a.voorbeeld.nl', naamAbsoluut('пошта', Z).naam);
  check('naam: wildcard en _dmarc', naamAbsoluut('*.app', Z).naam === '*.app.voorbeeld.nl' && naamAbsoluut('_dmarc', Z).naam === '_dmarc.voorbeeld.nl');
  check('naam: concrete redenen', /Порожня частина/.test(naamAbsoluut('a..b', Z).fout?.[0] ?? '') && /«!»/.test(naamAbsoluut('a!b', Z).fout?.[0] ?? '') && /дефісом/.test(naamAbsoluut('-a', Z).fout?.[0] ?? '') && /пробілів/.test(naamAbsoluut('a b', Z).fout?.[0] ?? '') && /на початку/.test(naamAbsoluut('a.*', Z).fout?.[0] ?? ''));
  // Значення · waarden
  check('IPv4: concrete redenen', /не IPv4-адреса/.test(ipv4Fout('198.51.100')?.[0] ?? '') && /«300»/.test(ipv4Fout('1.2.3.300')?.[0] ?? '') && /AAAA/.test(ipv4Fout('2001:db8::1')?.[0] ?? '') && ipv4Fout('198.51.100.24') === null);
  check('IPv6: geldig en ongeldig', ipv6Fout('2001:db8::24') === null && ipv6Fout('::1') === null && ipv6Fout('2001:0db8:0:0:0:0:0:1') === null && /тип A/.test(ipv6Fout('192.0.2.1')?.[0] ?? '') && /раз/.test(ipv6Fout('1::2::3')?.[0] ?? '') && !!ipv6Fout('2001:db8:g::1') && !!ipv6Fout('1:2:3:4:5:6:7'));
  check('doel: IP en URL geweigerd, naam met punt nodig', /не IP-адреса/.test(hostFout('192.0.2.1')?.[0] ?? '') && /https/.test(hostFout('https://x.nl')?.[0] ?? '') && /з крапкою/.test(hostFout('localhost')?.[0] ?? '') && hostFout('app.mijnruimte.example.') === null);
  check('A: privéadres is waarschuwing, geen fout', !fout({ type: 'A', waarde: '192.168.1.5' }, 'waarde') && /Приватна/.test(controleer(v({ type: 'A', waarde: '192.168.1.5' }), Z).waarschuwingen.waarde?.[0] ?? ''));
  check('MX: prioriteit 0–65535', /Пріоритет/.test(fout({ type: 'MX', waarde: 'mx.x.nl', prioriteit: '70000' }, 'prioriteit')) && !fout({ type: 'MX', waarde: 'mx.x.nl', prioriteit: '0' }, 'prioriteit'));
  check('SRV: poort nodig, naamhint', /Порт/.test(fout({ type: 'SRV', naam: '_sip._tcp', waarde: 'sip.x.nl', poort: '' }, 'poort')) && /_служба/.test(controleer(v({ type: 'SRV', naam: 'sip', waarde: 'sip.x.nl', poort: '5060' }), Z).waarschuwingen.naam?.[0] ?? ''));
  check('CAA: iodef vraagt mailto/https, issue een uitgever', /mailto/.test(fout({ type: 'CAA', caaTag: 'iodef', waarde: 'x' }, 'waarde')) && !fout({ type: 'CAA', caaTag: 'iodef', waarde: 'mailto:a@b.nl' }, 'waarde') && !fout({ type: 'CAA', waarde: ';' }, 'waarde') && !fout({ type: 'CAA', waarde: 'sectigo.com' }, 'waarde'));
  check('CNAME: naast andere records waarschuwing', /Поруч із CNAME/.test(controleer(v({ type: 'CNAME', naam: '@', waarde: 'x.nl' }), Z, [{ naam: 'voorbeeld.nl', type: 'A', waarde: '1.2.3.4', ttl: 1 }]).waarschuwingen.naam?.[0] ?? '') || /самому домені/.test(controleer(v({ type: 'CNAME', naam: '@', waarde: 'x.nl' }), Z).waarschuwingen.naam?.[0] ?? ''));
  check('dubbel record geweigerd', /уже є/.test(fout({ type: 'A', naam: '@', waarde: '192.0.2.1' }, 'waarde')));
  check('niet-actief type geweigerd', !!controleer(v({ type: 'PTR', waarde: 'x.nl' }), Z).fouten.type);
  // Форма ↔ запис · formulier ↔ record
  const rijen = zoneTekstLezen(ZONE, Z);
  const caa = rijen.find((r) => r.type === 'CAA')!;
  const vc = vanRecord(caa, Z);
  check('vanRecord CAA: vlag, label, waarde', vc.caaVlag === '0' && vc.caaTag === 'issue' && vc.waarde === 'letsencrypt.org' && vc.naam === '@');
  const srv = vanRecord(rijen.find((r) => r.type === 'SRV')!, Z);
  check('vanRecord SRV: velden', srv.prioriteit === '10' && srv.gewicht === '5' && srv.poort === '5060' && srv.waarde === 'sip.voorbeeld.nl' && srv.naam === '_sip._tcp');
  check('vanRecord TTL 300 en 3600', vanRecord(rijen[0]!, Z).ttl === '300' && vanRecord(rijen[1]!, Z).ttl === 'auto');
  check('naarRecord: Unicode-doel naar Punycode, CAA met aanhalingstekens', naarRecord(v({ type: 'CNAME', naam: 'a', waarde: 'сайт.укр' }), Z).waarde === 'xn--80aswg.xn--j1amh' && naarRecord(v({ type: 'CAA', waarde: 'sectigo.com' }), Z).waarde === '0 issue "sectigo.com"');
  // Набори пар · paarsets
  const nieuwMx = naarRecord(v({ type: 'MX', naam: '@', waarde: 'mx3.mail.example', prioriteit: '30' }), Z);
  const w1 = paarWijziging([], rijen, null, nieuwMx);
  check('paar: nieuw MX neemt beide bestaande mee', w1.sets.length === 1 && w1.sets[0]!.records.length === 3);
  const mx2 = rijen.find((r) => r.type === 'MX' && r.prioriteit === 20)!;
  const w2 = paarWijziging([], rijen, mx2, null);
  check('paar: één van twee MX weg → set zonder dat record', !w2.fout && w2.sets[0]!.records.length === 1 && w2.sets[0]!.records[0]!.prioriteit === 10);
  check('paar: laatste record van een paar → reden, geen set', !!paarWijziging([], rijen, rijen[0]!, null).fout && !kanVerwijderen([], rijen, rijen[0]!) && kanVerwijderen([], rijen, mx2));
  check('paar: naam van het laatste record wijzigen → reden', !!paarWijziging([], rijen, rijen[0]!, { ...naarRecord(v({ type: 'A', naam: 'nieuw', waarde: '192.0.2.9' }), Z) }).fout);
  check('paar: wijzigen gebruikt de lijst als die het paar al heeft', paarWijziging(w1.sets[0]!.records, rijen, mx2, null).sets[0]!.records.length === 2);
  check('lijstMetSets: andere paren blijven', lijstMetSets([{ naam: 'x.voorbeeld.nl', type: 'A', waarde: '192.0.2.7', ttl: 3600 }], w1.sets).length === 4);
  // Повний шлях форма → рядок → сервер · hele pad formulier → regel → server
  const huidig = zoneBestandLezen(ZONE, Z).records;
  const plan = (sets: ReturnType<typeof paarWijziging>['sets']) => {
    const tekst = gewenstTekst(lijstMetSets([], sets), Z);
    const g = gewenstLezen(tekst, Z, uk);
    return { tekst, fouten: g.fouten.length, plan: berekenPlan(huidig, g.records.map((r) => normaliseerRecord(r, Z))) };
  };
  const p1 = plan(w1.sets);
  check('server: nieuw MX → +1 −0, bestaande MX ongewijzigd', p1.fouten === 0 && p1.plan.samenvatting === '+1 −0 =2', `${p1.plan.samenvatting} ${p1.tekst}`);
  const p2 = plan(w2.sets);
  check('server: één MX weg → +0 −1', p2.plan.samenvatting === '+0 −1 =1', p2.plan.samenvatting);
  const caaNieuw = naarRecord({ ...vc, waarde: 'sectigo.com' }, Z);
  const p3 = plan(paarWijziging([], rijen, caa, caaNieuw).sets);
  check('server: CAA wijzigen → +1 −1', p3.plan.samenvatting === '+1 −1 =0' && p3.plan.toevoegen[0]!.waarde === '0 issue "sectigo.com"', `${p3.plan.samenvatting} ${p3.tekst}`);
  const srvNieuw = naarRecord({ ...srv, poort: '5061' }, Z);
  const p4 = plan(paarWijziging([], rijen, rijen.find((r) => r.type === 'SRV')!, srvNieuw).sets);
  check('server: SRV-poort wijzigen → +1 −1', p4.plan.samenvatting === '+1 −1 =0' && p4.plan.toevoegen[0]!.waarde === '5 5061 sip.voorbeeld.nl', `${p4.plan.samenvatting} ${JSON.stringify(p4.plan.toevoegen)}`);
  const txt = naarRecord(v({ type: 'TXT', naam: '@', waarde: 'v=spf1 mx -all' }), Z);
  const p5 = plan(paarWijziging([], rijen, rijen.find((r) => r.type === 'TXT')!, txt).sets);
  check('server: TXT met spaties → +1 −1', p5.plan.samenvatting === '+1 −1 =0' && p5.plan.toevoegen[0]!.waarde === 'v=spf1 mx -all', p5.tekst);
  const p6 = plan(paarWijziging([], rijen, rijen[0]!, naarRecord({ ...vanRecord(rijen[0]!, Z), ttl: '7200' }, Z)).sets);
  check('server: alleen TTL → +1 −1', p6.plan.samenvatting === '+1 −1 =0' && p6.plan.toevoegen[0]!.ttl === 7200);
  // Вигляд · weergave
  const { default: DnsRecordVorm } = await import('../../src/domeinen/DnsRecordVorm');
  const basis = { zone: Z, zoneUnicode: Z, aanbieder: 'desec', variabelen: { ipv4: '198.51.100.24', ipv6: '', cnameDoel: '', appNaam: ['М', 'M'] as [string, string] }, rijen, gewenst: [], onOpslaan: () => {}, onSluit: () => {} };
  const h = renderToString(createElement(DnsRecordVorm, { ...basis, t: uk, lang: 'uk', oud: null }));
  check('vorm: type en TTL als keuzelijst, één (?)', (h.match(/aria-haspopup="listbox"/g) || []).length === 2 && (h.match(/info-tip-knop/g) || []).length === 1);
  check('vorm: zone grijs naast de naam, hint @', h.includes('edd-naam-zone') && h.includes('@ = сам домен'));
  check('vorm: snelle keuze serveradres', h.includes('198.51.100.24') && h.includes('edd-snel'));
  check('vorm: Зберегти en Скасувати, geen Видалити bij nieuw', h.includes('Зберегти') && h.includes('Скасувати') && !h.includes('Видалити'));
  const hw = renderToString(createElement(DnsRecordVorm, { ...basis, t: uk, lang: 'uk', oud: rijen[0]! }));
  check('vorm wijzigen: Видалити uit met reden bij het laatste record', /edd-vorm-weg"[^>]*disabled/.test(hw) && hw.includes('останній запис'));
  const hn = renderToString(createElement(DnsRecordVorm, { ...basis, t: nl, lang: 'nl', oud: mx2 }));
  check('vorm nl: zonder Cyrillisch', hn.includes('Bewaren') && hn.includes('Verwijderen') && !/\p{Script=Cyrillic}/u.test(hn.replace(/<[^>]+>/g, ' ')));

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-recordvorm)`);
  return mis ? 1 : 0;
}
