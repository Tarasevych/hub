// DOMEIN-001, частина 4.9 — макетна сторінка для знімків екрана: справжні компоненти, підставний клієнт, без мережі.
// DOMEIN-001, deel 4.9 — maquettepagina voor schermbeelden: echte componenten, nepclient, geen netwerk.
// Адреса: index.html?thema=light|dark&palet=maquette|klassiek-wit|klassiek-zwart|violet|kleur|grifel|puur
//         &scene=overzicht|aandacht|filters|zone|records|kaarten|momentopnamen|koppeling|bind|hulp|hulpzone|subvorm|toevoegen&taal=uk|nl
// Редизайн: багатша зона для таблиці записів (кілька типів, піддомен .укр), сцена «toevoegen» — панель «Додати домен».
// Частина 4.10: піддомени, живі стани (підставні), значки сайтів, усі палітри сайту (src/thema/kern.ts PALETTEN).
import { createRoot } from 'react-dom/client';
import { Suspense } from 'react';
import '../../src/ontwerp/tokens.css';
import '../../src/maquette-kern/maquette-tokens.css';
import '../../src/maquette-kern/maquette-klassiek.css';
import '../../src/thema/paletten.css';
import EigenDomeinenDns from '../../src/domeinen/EigenDomeinenDns';
import type { DnsClient, DomeinUi, PlanUi, DnsRecordUi } from '../../src/domeinen/eigen-domein-dns-client';
import type { StandClient, StandUi, StandSoortUi, FaviconUi } from '../../src/domeinen/eigen-domein-stand-client';
import type { PaneelTab } from '../../src/domeinen/DnsDomeinPaneel';
import './harnas.css';

const q = new URLSearchParams(location.search);
const palet = q.get('palet') || 'maquette';
// Як useThema: класика завжди світла/темна, фіалкова — «сливові» класи. · Zoals useThema.
const thema = palet === 'klassiek-wit' ? 'light' : palet === 'klassiek-zwart' ? 'dark' : q.get('thema') === 'dark' ? 'dark' : 'light';
const presentatie = palet === 'violet' ? `plum-${thema}` : thema;
const scene = q.get('scene') || 'overzicht';
const lang = q.get('taal') === 'nl' ? 'nl' : 'uk';
const html = document.documentElement;
html.className = '';
html.classList.add(`palet-${palet}`, `theme-${presentatie}`);
if (palet === 'klassiek-wit' || palet === 'klassiek-zwart') { html.classList.add('palet-maquette'); html.dataset.maquetteStijl = 'klassiek'; }
else if (palet === 'maquette') html.dataset.maquetteStijl = 'studio';
document.documentElement.dataset.presentationService = 'identity';
document.documentElement.style.colorScheme = thema;
document.documentElement.lang = lang;

const DOMEINEN: DomeinUi[] = [
  { id: 'd1', domeinAscii: 'tarasevych.nl', domeinUnicode: 'tarasevych.nl', status: 'actief', ruimte: 'prive', aanbieder: 'desec', etiket: 'Особистий deSEC',
    subdomeinen: [{ ascii: 'www', unicode: 'www', dienst: 'hub', actief: true }, { ascii: 'shop', unicode: 'shop', dienst: 'vitrine', actief: true }] },
  { id: 'd2', domeinAscii: 'xn--80aswg.xn--j1amh', domeinUnicode: 'сайт.укр', status: 'actief', ruimte: 'prive', aanbieder: null, etiket: null,
    subdomeinen: [{ ascii: 'xn--80a1acn3a', unicode: 'пошта', dienst: 'mail', actief: true }] },
  { id: 'd3', domeinAscii: 'werkplaats.be', domeinUnicode: 'werkplaats.be', status: 'actief', ruimte: 'technisch', aanbieder: 'cloudflare', etiket: 'Cloudflare' },
  { id: 'd4', domeinAscii: 'nieuw-project.eu', domeinUnicode: 'nieuw-project.eu', status: 'wacht_op_txt', ruimte: 'prive', aanbieder: null, etiket: null },
];
const r = (naam: string, type: string, waarde: string, ttl = 3600, prioriteit?: number): DnsRecordUi => ({ naam, type, waarde, ttl, ...(prioriteit !== undefined ? { prioriteit } : {}) });
const Z = 'tarasevych.nl';
const PLAN: PlanUi = {
  samenvatting: '+3 −2 =9', ongewijzigd: 9, handmatig: false,
  verwijderen: [r(Z, 'A', '203.0.113.10'), r(`www.${Z}`, 'CNAME', 'oud.hosting.example.')],
  toevoegen: [r(Z, 'A', '198.51.100.24', 300), r(`www.${Z}`, 'CNAME', `${Z}.`), r(Z, 'TXT', 'v=spf1 include:_spf.mail.example -all')],
};
const U = 'xn--80aswg.xn--j1amh';
const PLAN_HANDMATIG: PlanUi = {
  samenvatting: '+2 −1 =4', ongewijzigd: 4, handmatig: true,
  verwijderen: [r(U, 'A', '203.0.113.7')], toevoegen: [r(U, 'A', '198.51.100.40'), r(U, 'MX', `mail.${U}.`, 3600, 10)],
  kaarten: [
    { actie: 'verwijderen', naam: U, naamRelatief: '@', type: 'A', waarde: '203.0.113.7', ttl: 3600 },
    { actie: 'toevoegen', naam: U, naamRelatief: '@', type: 'A', waarde: '198.51.100.40', ttl: 3600 },
    { actie: 'toevoegen', naam: U, naamRelatief: '@', type: 'MX', waarde: `mail.${U}.`, ttl: 3600, prioriteit: 10 },
  ],
};
const nu = Date.parse('2026-11-30T12:40:00Z');
const wacht = () => new Promise((ok) => setTimeout(ok, 30));
const VARIABELEN = { ipv4: '198.51.100.24', ipv6: '2001:db8::24', cnameDoel: 'app.mijnruimte.example.', appNaam: ['Мій простір', 'Mijn ruimte'] as [string, string] };
// Зони у форматі серверного експорту (backend/dns-aanbieders/bind.ts): ім’я, TTL, IN, тип, значення через табуляцію.
const ZONES: Record<string, string> = {
  d1: [`$ORIGIN ${Z}.`, '$TTL 3600', '@\t300\tIN\tA\t198.51.100.24', '@\t300\tIN\tAAAA\t2001:db8::24', 'www\t3600\tIN\tCNAME\ttarasevych.nl.',
    'shop\t3600\tIN\tA\t203.0.113.50', '@\t3600\tIN\tMX\t10 mx1.mail.example.', '@\t3600\tIN\tMX\t20 mx2.mail.example.',
    '@\t3600\tIN\tTXT\t"v=spf1 include:_spf.mail.example -all"', '_dmarc\t3600\tIN\tTXT\t"v=DMARC1; p=quarantine; rua=mailto:dmarc@tarasevych.nl"',
    'mijnruimte-dkim._domainkey\t3600\tIN\tTXT\t"v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo="', '@\t3600\tIN\tCAA\t0 issue "letsencrypt.org"'].join('\n'),
  d2: [`$ORIGIN ${U}.`, '$TTL 3600', '@\t3600\tIN\tA\t198.51.100.40', 'xn--80a1acn3a\t3600\tIN\tMX\t10 mx.mail.example.', '@\t3600\tIN\tTXT\t"mijnruimte-verificatie=7f3a"'].join('\n'),
};
const client: DnsClient = {
  lijst: async () => { await wacht(); return DOMEINEN; },
  overzicht: async () => { await wacht(); return { domeinen: DOMEINEN, variabelen: VARIABELEN }; },
  plan: async (id) => { await wacht(); return id === 'd2' ? PLAN_HANDMATIG : PLAN; },
  toepassen: async () => ({ plan: PLAN, toegepast: true, gecontroleerd: true, ontbrekend: [], momentopnameId: 'm9' }),
  momentopnamen: async () => { await wacht(); return [
    { id: 'm3', bron: 'voor_wijziging', samenvatting: '+3 −2 =9', aangemaaktOp: new Date(nu - 36e5).toISOString(), aantal: 11 },
    { id: 'm2', bron: 'bind_import', samenvatting: '+1 −0 =10', aangemaaktOp: new Date(nu - 864e5).toISOString(), aantal: 11 },
    { id: 'm1', bron: 'handmatig', samenvatting: '', aangemaaktOp: new Date(nu - 5 * 864e5).toISOString(), aantal: 10 },
  ]; },
  herstelVoorbeeld: async () => { await wacht(); return { samenvatting: '+2 −3 =8', ongewijzigd: 8, handmatig: false, toevoegen: [r(Z, 'A', '203.0.113.10'), r(`www.${Z}`, 'CNAME', 'oud.hosting.example.')], verwijderen: [r(Z, 'A', '198.51.100.24', 300), r(`www.${Z}`, 'CNAME', `${Z}.`), r(Z, 'TXT', 'v=spf1 include:_spf.mail.example -all')] }; },
  herstel: async () => ({ plan: PLAN, toegepast: true, gecontroleerd: true, ontbrekend: [] }),
  bindUit: async (id) => { await wacht(); const zone = id === 'd2' ? U : Z; return { bestandsnaam: `${zone}.zone`, tekst: ZONES[id] ?? `$ORIGIN ${zone}.\n$TTL 3600\n@\t3600\tIN\tA\t198.51.100.24` }; },
  bindIn: async () => ({ records: [], overgeslagen: 0, momentopnameId: 'm4', plan: PLAN }),
  beschikbaarheid: async (domein) => { await wacht(); return { domein, stand: 'vrij', bron: 'rdap', rdapServer: 'rdap.sidn.nl' }; },
  koppelingStand: async (id) => { await wacht(); return id === 'd1' ? { id: 'k1', aanbieder: 'desec', etiket: 'Особистий deSEC', openbareConfig: {}, laatstGoedOp: new Date(nu - 18e5).toISOString(), laatsteFout: '', aangemaaktOp: new Date(nu - 3 * 864e5).toISOString() } : null; },
  koppelingMaken: async () => ({ koppeling: { id: 'k2', aanbieder: 'desec', etiket: 'deSEC' }, controle: { goed: true, records: 11 } }),
  koppelingIntrekken: async () => true,
};

// Підставні живі стани: різні тони, щоб видно було всі кольори. · Nepstanden met alle tonen.
const st = (toon: StandUi['toon'], code: string, waarden: string[] = [], dagen?: number) => ({ toon, code, waarden, dagen });
const STANDEN: Record<string, Partial<Record<StandSoortUi, ReturnType<typeof st>>>> = {
  'd1|': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('goed', 'STAND_TLS_GELDIG', [], 63), bereik: st('goed', 'STAND_BEREIK_OK', ['200']), mail: st('goed', 'STAND_MAIL_MX', ['10 mx1.mail.example.']) },
  'd1|www': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('goed', 'STAND_TLS_GELDIG', [], 63), bereik: st('wacht', 'STAND_BEREIK_DOORGESTUURD', ['301', 'tarasevych.nl']) },
  'd1|shop': { dns: st('fout', 'STAND_DNS_WIJST_ELDERS', ['203.0.113.50']), tls: st('fout', 'STAND_TLS_GEEN_VERBINDING', ['203.0.113.50']), bereik: st('fout', 'STAND_BEREIK_GEEN_ANTWOORD', ['203.0.113.50']) },
  'd2|': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('wacht', 'STAND_TLS_BIJNA_VERLOPEN', [], 6), bereik: st('goed', 'STAND_BEREIK_OK', ['200']), mail: st('stil', 'STAND_MAIL_GEEN_MX') },
  'd2|xn--80a1acn3a': { dns: st('fout', 'STAND_DNS_GEEN_RECORD'), tls: st('fout', 'STAND_TLS_GEEN_VERBINDING', ['198.51.100.24']), mail: st('goed', 'STAND_MAIL_MX', ['10 mx.mail.example.']) },
  'd3|': { dns: st('goed', 'STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: st('goed', 'STAND_TLS_GELDIG', [], 41), bereik: st('goed', 'STAND_BEREIK_OK', ['200']), mail: st('stil', 'STAND_MAIL_GEEN_MX') },
};
// Значок сайту tarasevych.nl — макетне зображення (кольори належать «сайтові», не інтерфейсу). · Maquette-favicon.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0e6f67"/><path d="M8 10h16v3h-6.5v11h-3V13H8z" fill="#fff"/></svg>`;
const standClient: StandClient = {
  status: async (domeinId, soort, sub = '') => {
    await wacht();
    const w = STANDEN[`${domeinId}|${sub}`]?.[soort] ?? st('stil', 'STAND_DNS_GEEN_RECORD');
    return { soort, host: sub ? `${sub}.${domeinId}` : domeinId, gecontroleerdOp: new Date(nu).toISOString(), ...w } as StandUi;
  },
  favicon: async (domeinId, sub = ''): Promise<FaviconUi> => { await wacht(); return domeinId === 'd1' && !sub ? { data: `data:image/svg+xml;base64,${btoa(SVG)}`, type: 'image/svg+xml', bytes: SVG.length } : { geen: true, reden: 'STAND_BEREIK_HTTP_FOUT' }; },
  subdomeinMaken: async (_d, sub, dienst) => { await wacht(); return { subdomein: { ascii: sub, unicode: sub, dienst }, voorstel: { naam: sub, type: 'CNAME', waarde: VARIABELEN.cnameDoel } }; },
};

const panelen: Record<string, { domeinId: string; tab: PaneelTab } | undefined> = {
  zone: { domeinId: 'd1', tab: 'zone' }, records: { domeinId: 'd1', tab: 'zone' }, kaarten: { domeinId: 'd2', tab: 'zone' },
  momentopnamen: { domeinId: 'd1', tab: 'momentopnamen' }, koppeling: { domeinId: 'd1', tab: 'koppeling' }, bind: { domeinId: 'd1', tab: 'bind' },
  hulpzone: { domeinId: 'd1', tab: 'zone' },
};

function Pagina() {
  const t = (uk: string, nl: string) => (lang === 'nl' ? nl : uk);
  return (
    <div className={`canonical-chrome theme-${presentatie} harnas`}>
      <header className='harnas-kop'>
        <span className='harnas-merk'>{t('Мій простір', 'Mijn ruimte')}</span>
        <nav className='harnas-tabs' aria-label='tabs'>
          <span>{t('Ідентичність', 'Identiteit')}</span><span>{t('Безпека', 'Beveiliging')}</span><span className='is-actief'>{t('Власні домени', 'Eigen domeinen')}</span>
        </nav>
      </header>
      <main className='harnas-inhoud'>
        <Suspense fallback={null}>
          <EigenDomeinenDns lang={lang} tabContext='maquette' sourceOrigin={location.origin} vlagAan client={client} standClient={standClient} beginPaneel={panelen[scene]} beginSub={scene === 'subvorm' ? 'd2' : undefined} beginToevoegen={scene === 'toevoegen'} />
        </Suspense>
      </main>
    </div>
  );
}
createRoot(document.getElementById('wortel')!).render(<Pagina />);
