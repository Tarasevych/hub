// DOMEIN-001, частина 4.9 — макетна сторінка для знімків екрана: справжні компоненти, підставний клієнт, без мережі.
// DOMEIN-001, deel 4.9 — maquettepagina voor schermbeelden: echte componenten, nepclient, geen netwerk.
// Адреса: index.html?thema=light|dark&palet=maquette|klassiek-wit|klassiek-zwart|violet|kleur|grifel|puur
//         &scene=overzicht|aandacht|filters|zone|records|kaarten|momentopnamen|koppeling|bind|hulp|hulpzone|subvorm|toevoegen|vormtype|vormttl|vormwijzig&taal=uk|nl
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
import { DOMEINEN, Z, U, PLAN, PLAN_HANDMATIG, nu, wacht, VARIABELEN, ZONES, r, st, STANDEN, SVG } from './maquette-gegevens';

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
  // Частина 4.12: форма запису · deel 4.12: recordformulier
  vormtype: { domeinId: 'd1', tab: 'zone' }, vormttl: { domeinId: 'd1', tab: 'zone' }, vormwijzig: { domeinId: 'd1', tab: 'zone' },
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
