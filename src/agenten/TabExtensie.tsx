// Hub «Підключення ШІ» → класичний блок «Розширення оглядача» (extensie 0.6–0.9.8, contract EXT-06 §4).
// У центральній системі агентів (AgentenCentraalSysteem) керування підключенням, слотами, сторінками, зовнішніми сайтами ШІ та матрицею
// об’єднано на одному екрані BrowserEnAgenten (Варіант Б, EXT098-001); цей компонент зберігає повну сумісність класичної сторінки та тестів.
import { ArrowRight, Bug, Globe, Palette, ShieldCheck, User } from 'lucide-react';
import type { Agent } from '../agenten-gegevens';
import type { Tr } from '../mcp-ui';
import BrowserExtensionPanel from '../BrowserExtensiePaneel';
import { openTechVenster, profielVan, techActief, useTech } from '../tech/tech-opslag';
import { combineer, useExtensieLiveToestand, type LokaalDiagnostiek } from '../extensie/extensie-live';
import { DIAG_PAKKET } from '../../shared/extensie-ontgrendeling';
import AgentKleuren from './AgentKleuren';
import LokaleAiPaneel from '../extensie/LokaleAiPaneel';
import ExtensieHero from '../extensie/ExtensieHero';
import '../extensie/BrowserEnAgenten.css';
import './agenten-tabbladen-2.css';
import './agenten-toegang-maquette.css';

type PanelAgents = Parameters<typeof BrowserExtensionPanel>[0]['agentsExtern'];

export const DIAG_REGEL: Readonly<Record<LokaalDiagnostiek['stand'], readonly [string, string]>> = Object.freeze({
  ja: ['Дозвіл налагоджувача: є — глибока діагностика доступна в технічному профілі, лише на адмін-сторінках і лише за відкритого доступу.',
    'Debuggerrecht: aanwezig — diepe diagnose kan in het technische profiel, alleen op de beheerpagina’s en alleen bij een open toegang.'],
  nee: ['Дозвіл налагоджувача: немає. Увімкніть глибоку діагностику в налаштуваннях розширення (перемикач сам запитає дозвіл під час натискання).',
    'Debuggerrecht: niet aanwezig. Zet diepe diagnose aan in de instellingen van de extensie (de schakelaar vraagt het recht tijdens de klik).'],
  geweigerd: ['Дозвіл налагоджувача: ви відмовили у вікні Chrome. Натисніть перемикач у налаштуваннях розширення ще раз.',
    'Debuggerrecht: u hebt in het venster van Chrome geweigerd. Zet de schakelaar in de instellingen van de extensie opnieuw aan.'],
  ingetrokken: ['Дозвіл налагоджувача відкликано — глибока діагностика не збирає нічого. Увімкніть перемикач у налаштуваннях розширення ще раз.',
    'Het debuggerrecht is ingetrokken — diepe diagnose verzamelt niets. Zet de schakelaar in de instellingen van de extensie opnieuw aan.'],
  'niet-aanvraagbaar': ['Chrome не дозволяє просити дозвіл налагоджувача на вимогу. Це не помилка розширення: щоб глибока діагностика працювала, встановіть пакет «діагностика» — у ньому дозвіл записаний у маніфесті.',
    'Chrome staat het niet toe het debuggerrecht op verzoek te vragen. Geen fout van de extensie: gebruik voor diepe diagnose het pakket «diagnose» — daarin staat het recht in het manifest.'],
});

export default function TabExtensie({ tr, agents, techAgents = [], naActie, versie = 0, koppel = '', naarBrowser }: {
  tr: Tr; agents: Agent[]; techAgents?: Agent[]; naActie: () => Promise<void>; versie?: number; koppel?: '' | 'prive' | 'technisch';
  naarBrowser?: () => void;
}) {
  const tech = useTech();
  const t = useExtensieLiveToestand();
  const live = combineer(t, undefined, Date.now(), 'prive');
  const techProfiel = live.techProfiel ?? (tech.geladen ? !!tech.profiel : false);
  const actief = techActief(tech);
  const profiel = profielVan(tech);
  const prive = agents.filter((a) => a.platform === 'browser' && (a.ruimte === 'prive' || !a.ruimte));
  const technisch = [...techAgents, ...agents.filter((a) => a.ruimte === 'technisch')].filter((a, i, arr) => a.platform === 'browser' && arr.findIndex((x) => x.id === a.id) === i);
  const diag = live.diagnostiek;

  const blok = (a: Agent) => (
    <li key={a.id} className='ag-kaart ag-ext-slot' data-ext-agent={a.id}>
      <h4 className='ag-ext-naam'>{a.name}</h4>
      <BrowserExtensionPanel tr={tr} part='agent' agentId={a.id} compact versie={versie} agentsExtern={[...prive, ...technisch] as unknown as PanelAgents} reloadExtern={naActie} />
    </li>
  );

  return (
    <div className='ag-tab ag-ext ag2-blokken' data-tab-inhoud='extensie' data-tab-profiel={profiel}>
      <ExtensieHero tr={tr} live={live} />
      <section className='ag-blok' id='extension-lokaal' data-ext-sectie='gebruiker' data-ag-blok='extensie-gebruiker' aria-labelledby='ag-ext-gebruiker'>
        <header className='ag-blok-kop'>
          <h3 className='ag-blok-titel' id='ag-ext-gebruiker'><Globe aria-hidden='true' /> {tr('Як користувач', 'Als gebruiker')}</h3>
          <p className='ag-blok-uitleg'>{tr('Встановіть розширення й підключіть його до свого облікового запису — тоді ШІ зможе працювати з вашими сторінками та дозволеними сайтами ШІ.', 'Installeer de extensie en koppel ze aan uw account — dan kan de AI met uw pagina’s en toegestane AI-sites werken.')}</p>
          <div className='ag-knoppen' data-ext-naar-browser='1'>
            <button type='button' className='ag-knop' onClick={naarBrowser ?? (() => { window.location.hash = 'browser'; })} data-ext-naar-browser-knop='1' title={tr('Що може ШІ, на який строк і для якого агента — усе на одному екрані «Оглядач і розширення».', 'Wat de AI mag, hoe lang en voor welke agent — alles op één scherm «Browser en extensie».')}>
              <ArrowRight size={16} aria-hidden='true' />{tr('Налаштувати, що може ШІ', 'Instellen wat de AI mag')}
            </button>
          </div>
        </header>
        <p className='ag-rij ag2-rij is-let ag-ext-profiel' role='status' data-profiel-tab={profiel}>
          {profiel === 'technisch' ? <ShieldCheck aria-hidden='true' /> : <User aria-hidden='true' />}
          <span>{tr('Профіль цієї вкладки: ', 'Profiel van dit tabblad: ')}<b>{profiel === 'technisch' ? tr('Технічний', 'Technisch') : tr('Користувач', 'Gebruiker')}</b>.{' '}
            {profiel === 'technisch'
              ? tr('Розширення може виконувати технічні команди лише у вкладках із технічним профілем; ваші власні сторінки та сайти ШІ — через приватний слот.', 'De extensie voert technische opdrachten alleen uit in tabbladen met het technisch profiel; uw eigen pagina’s en AI-sites via het privéslot.')
              : tr('ШІ через розширення бачить лише дозволені вами сторінки простору та вибрані сайти ШІ у межах матриці прав.', 'De AI ziet via de extensie alleen de door u toegestane pagina’s en gekozen AI-sites binnen de rechtenmatrix.')}</span>
        </p>
        <div className='ag2-paneel' data-paneel='extensie'>
          <BrowserExtensionPanel tr={tr} part='install' ruimte='prive' autoKoppel={koppel === 'prive'} agentsExtern={prive as unknown as PanelAgents} reloadExtern={naActie} versie={versie} />
        </div>
        {prive.length ? <ul className='ag-ext-lijst ag2-raster' data-lijst='extensie-prive'>{prive.map(blok)}</ul> : null}
      </section>

      <details className='ext-klap' data-ext-klap='agent-kleuren'>
        <summary><span className='ext-klap-icoon' aria-hidden='true'><Palette /></span><span>{tr('Колір кожного агента', 'Kleur per agent')}<small>{tr('Рамка й вказівник цього кольору з’являються на сторінці, коли ШІ в ній читає чи діє', 'Een rand en aanwijzer in deze kleur verschijnen op de pagina als een AI er leest of handelt')}</small></span></summary>
        <div className='ext-klap-inhoud'><AgentKleuren tr={tr} blok /></div>
      </details>

      <LokaleAiPaneel tr={tr} keuze={live.extensie?.lokaleAi ?? null} extVersie={live.extensie?.versie ?? ''} extId={live.extensie?.extensieId ?? ''} />

      {techProfiel ? (
        <section className='ag-blok' data-ext-sectie='technisch' data-ag-blok='extensie-technisch' data-tech-actief={actief ? '1' : '0'} aria-labelledby='ag-ext-technisch'>
          <header className='ag-blok-kop'>
            <h3 className='ag-blok-titel' id='ag-ext-technisch'><ShieldCheck aria-hidden='true' /> {tr('Технічний профіль', 'Technisch profiel')}</h3>
            {actief
              ? <p className='ag-blok-uitleg'>{tr('Окремий слот для адміністрування: власне підключення, розблокування вашим ключем доступу на обраний строк, лише в межах технічних ролей.', 'Een apart slot voor beheer: een eigen koppeling, ontgrendelen met uw passkey voor de gekozen termijn, alleen binnen uw technische rollen.')}</p>
              : <p className='ag-blok-uitleg' data-ext-tech-regel='1'>{tr('Активуйте технічний профіль, щоб підключити технічний слот розширення й розблокувати його своїм ключем доступу.', 'Activeer het technisch profiel om het technische slot van de extensie te koppelen en met uw passkey te ontgrendelen.')}</p>}
            {actief ? null : (
              <div className='ag-knoppen'>
                <button type='button' className='ag-knop ag-knop-primary' data-ext-tech-aan='1' onClick={() => openTechVenster('activeren')}><ShieldCheck size={16} aria-hidden='true' />{tr('Активувати', 'Activeren')}</button>
              </div>
            )}
          </header>
          {actief ? (
            <>
              <div className='ag2-paneel' data-paneel='extensie-technisch'>
                <BrowserExtensionPanel tr={tr} part='koppel' ruimte='technisch' autoKoppel={koppel === 'technisch'} agentsExtern={technisch as unknown as PanelAgents} reloadExtern={naActie} versie={versie} />
              </div>
              {technisch.length ? <ul className='ag-ext-lijst ag2-raster' data-lijst='extensie-technisch'>{technisch.map(blok)}</ul> : null}
              {diag ? (
                <p className='ag-rij ag2-rij is-let' data-ext-diag={diag.stand} role='status'>
                  <Bug size={16} aria-hidden='true' />
                  <span>{tr(DIAG_REGEL[diag.stand][0], DIAG_REGEL[diag.stand][1])}{diag.actief ? tr(' Зараз іде діагностика.', ' Er loopt nu een diagnose.') : ''}</span>
                  {diag.stand === 'niet-aanvraagbaar' || diag.stand === 'geweigerd'
                    ? <a className='ag-knop ag2-link-knop' data-ext-diag-pakket='1' href={`/downloads/${DIAG_PAKKET}`}>{tr('Пакет «діагностика»', 'Pakket «diagnose»')}</a>
                    : null}
                </p>
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
