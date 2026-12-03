// DOMEIN-001 — спільний макетний набір даних сторінки «Власні домени»: для знімків екрана (harnas.tsx) і для
// самостійного перегляду (perehliad.tsx). Вигадані домени, документаційні адреси (RFC 5737/3849), жодних секретів.
// DOMEIN-001 — gedeelde maquettegegevens voor schermbeelden en de losse voorvertoning; verzonnen, geen geheimen.
import type { DomeinUi, PlanUi, DnsRecordUi } from '../../src/domeinen/eigen-domein-dns-client';
import type { StandUi, StandSoortUi } from '../../src/domeinen/eigen-domein-stand-client';
export const DOMEINEN: DomeinUi[] = [
  { id: 'd1', domeinAscii: 'tarasevych.nl', domeinUnicode: 'tarasevych.nl', status: 'actief', ruimte: 'prive', aanbieder: 'desec', etiket: 'Особистий deSEC',
    subdomeinen: [{ ascii: 'www', unicode: 'www', dienst: 'hub', actief: true }, { ascii: 'shop', unicode: 'shop', dienst: 'vitrine', actief: true }] },
  { id: 'd2', domeinAscii: 'xn--80aswg.xn--j1amh', domeinUnicode: 'сайт.укр', status: 'actief', ruimte: 'prive', aanbieder: null, etiket: null,
    subdomeinen: [{ ascii: 'xn--80a1acn3a', unicode: 'пошта', dienst: 'mail', actief: true }] },
  { id: 'd3', domeinAscii: 'werkplaats.be', domeinUnicode: 'werkplaats.be', status: 'actief', ruimte: 'technisch', aanbieder: 'cloudflare', etiket: 'Cloudflare' },
  { id: 'd4', domeinAscii: 'nieuw-project.eu', domeinUnicode: 'nieuw-project.eu', status: 'wacht_op_txt', ruimte: 'prive', aanbieder: null, etiket: null },
];
export const r = (naam: string, type: string, waarde: string, ttl = 3600, prioriteit?: number): DnsRecordUi => ({ naam, type, waarde, ttl, ...(prioriteit !== undefined ? { prioriteit } : {}) });
export const Z = 'tarasevych.nl';
export const PLAN: PlanUi = {
  samenvatting: '+3 −2 =9', ongewijzigd: 9, handmatig: false,
  verwijderen: [r(Z, 'A', '203.0.113.10'), r(`www.${Z}`, 'CNAME', 'oud.hosting.example.')],
  toevoegen: [r(Z, 'A', '198.51.100.24', 300), r(`www.${Z}`, 'CNAME', `${Z}.`), r(Z, 'TXT', 'v=spf1 include:_spf.mail.example -all')],
};
export const U = 'xn--80aswg.xn--j1amh';
export const PLAN_HANDMATIG: PlanUi = {
  samenvatting: '+2 −1 =4', ongewijzigd: 4, handmatig: true,
  verwijderen: [r(U, 'A', '203.0.113.7')], toevoegen: [r(U, 'A', '198.51.100.40'), r(U, 'MX', `mail.${U}.`, 3600, 10)],
  kaarten: [
    { actie: 'verwijderen', naam: U, naamRelatief: '@', type: 'A', waarde: '203.0.113.7', ttl: 3600 },
    { actie: 'toevoegen', naam: U, naamRelatief: '@', type: 'A', waarde: '198.51.100.40', ttl: 3600 },
    { actie: 'toevoegen', naam: U, naamRelatief: '@', type: 'MX', waarde: `mail.${U}.`, ttl: 3600, prioriteit: 10 },
  ],
};
export const nu = Date.parse('2026-11-30T12:40:00Z');
export const wacht = () => new Promise((ok) => setTimeout(ok, 30));
export const VARIABELEN = { ipv4: '198.51.100.24', ipv6: '2001:db8::24', cnameDoel: 'app.mijnruimte.example.', appNaam: ['Мій простір', 'Mijn ruimte'] as [string, string] };
// Зони у форматі серверного експорту (backend/dns-aanbieders/bind.ts): ім’я, TTL, IN, тип, значення через табуляцію.
export const ZONES: Record<string, string> = {
  d1: [`$ORIGIN ${Z}.`, '$TTL 3600', '@\t300\tIN\tA\t198.51.100.24', '@\t300\tIN\tAAAA\t2001:db8::24', 'www\t3600\tIN\tCNAME\ttarasevych.nl.',
    'shop\t3600\tIN\tA\t203.0.113.50', '@\t3600\tIN\tMX\t10 mx1.mail.example.', '@\t3600\tIN\tMX\t20 mx2.mail.example.',
    '@\t3600\tIN\tTXT\t"v=spf1 include:_spf.mail.example -all"', '_dmarc\t3600\tIN\tTXT\t"v=DMARC1; p=quarantine; rua=mailto:dmarc@tarasevych.nl"',
    'mijnruimte-dkim._domainkey\t3600\tIN\tTXT\t"v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo="', '@\t3600\tIN\tCAA\t0 issue "letsencrypt.org"'].join('\n'),
  d2: [`$ORIGIN ${U}.`, '$TTL 3600', '@\t3600\tIN\tA\t198.51.100.40', 'xn--80a1acn3a\t3600\tIN\tMX\t10 mx.mail.example.', '@\t3600\tIN\tTXT\t"mijnruimte-verificatie=7f3a"'].join('\n'),
};

// Підставні живі стани: різні тони, щоб видно було всі кольори. · Nepstanden met alle tonen.
export const st = (toon: StandUi['toon'], code: string, waarden: string[] = [], dagen?: number) => ({ toon, code, waarden, dagen });
export const STANDEN: Record<string, Partial<Record<StandSoortUi, ReturnType<typeof st>>>> = {
  'd1|': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('goed', 'STAND_TLS_GELDIG', [], 63), bereik: st('goed', 'STAND_BEREIK_OK', ['200']), mail: st('goed', 'STAND_MAIL_MX', ['10 mx1.mail.example.']) },
  'd1|www': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('goed', 'STAND_TLS_GELDIG', [], 63), bereik: st('wacht', 'STAND_BEREIK_DOORGESTUURD', ['301', 'tarasevych.nl']) },
  'd1|shop': { dns: st('fout', 'STAND_DNS_WIJST_ELDERS', ['203.0.113.50']), tls: st('fout', 'STAND_TLS_GEEN_VERBINDING', ['203.0.113.50']), bereik: st('fout', 'STAND_BEREIK_GEEN_ANTWOORD', ['203.0.113.50']) },
  'd2|': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('wacht', 'STAND_TLS_BIJNA_VERLOPEN', [], 6), bereik: st('goed', 'STAND_BEREIK_OK', ['200']), mail: st('stil', 'STAND_MAIL_GEEN_MX') },
  'd2|xn--80a1acn3a': { dns: st('fout', 'STAND_DNS_GEEN_RECORD'), tls: st('fout', 'STAND_TLS_GEEN_VERBINDING', ['198.51.100.24']), mail: st('goed', 'STAND_MAIL_MX', ['10 mx.mail.example.']) },
  'd3|': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('goed', 'STAND_TLS_GELDIG', [], 41), bereik: st('goed', 'STAND_BEREIK_OK', ['200']), mail: st('stil', 'STAND_MAIL_GEEN_MX') },
};
// Значок сайту tarasevych.nl — макетне зображення (кольори належать «сайтові», не інтерфейсу). · Maquette-favicon.
export const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0e6f67"/><path d="M8 10h16v3h-6.5v11h-3V13H8z" fill="#fff"/></svg>`;
