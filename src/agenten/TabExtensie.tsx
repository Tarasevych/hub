// Hub «Підключення ШІ» → tab «Розширення браузера» з підвкладками.
import { useState } from 'react';
import { ArrowRight, Bug, Globe, ShieldCheck, User, Monitor, Bot, Settings } from 'lucide-react';
import type { Agent } from '../agenten-gegevens';
import type { Tr } from '../mcp-ui';
import BrowserExtensionPanel from '../BrowserExtensiePaneel';
import { openTechVenster, profielVan, techActief, useTech } from '../tech/tech-opslag';
import { combineer, useExtensieLiveToestand, type LokaalDiagnostiek } from '../extensie/extensie-live';
import { DIAG_PAKKET } from '../../shared/extensie-ontgrendeling';
import AgentKleuren from './AgentKleuren';
import LokaleAiPaneel from '../extensie/LokaleAiPaneel';
import AiSitesLevels from '../extensie/AiSitesLevels';
import '../extensie/BrowserEnAgenten.css';
import './agenten-tabbladen-2.css';

type PanelAgents = Parameters<typeof BrowserExtensionPanel>[0]['agentsExtern'];
type SubTab = 'koppel' | 'toegang' | 'ai' | 'technisch';

const DIAG_REGEL: Readonly<Record<LokaalDiagnostiek['stand'], readonly [string, string]>> = Object.freeze({
  ja: ['Дозвіл налагоджувача: є.', 'Debuggerrecht: aanwezig.'],
  nee: ['Дозвіл налагоджувача: немає.', 'Debuggerrecht: niet aanwezig.'],
  'niet-aanvraagbaar': ['Дозвіл налагоджувача: не можна запитати.', 'Debuggerrecht: niet aanvraagbaar.'],
  geweigerd: ['Дозвіл налагоджувача: відхилено.', 'Debuggerrecht: geweigerd.'],
});

export default function TabExtensie({ tr, agents, naActie, koppel, versie }: {
  tr: Tr; agents: Agent[]; naActie: () => void; koppel?: '' | 'prive' | 'technisch'; versie?: string;
}) {
  const tech = useTech();
  const live = useExtensieLiveToestand();
  const profiel = profielVan(tech);
  const techProfiel = tech?.profiel != null;
  const actief = techActief(tech);
  const [sub, setSub] = useState<SubTab>(koppel === 'technisch' ? 'technisch' : 'koppel');

  const prive = agents.filter((a) => a.ruimte === 'prive' || !a.ruimte);
  const technisch = agents.filter((a) => a.ruimte === 'technisch');
  const diag = live.extensie?.diagnostiek ?? null;

  const tabs: { id: SubTab; icoon: React.ReactNode; naam: [string, string] }[] = [
    { id: 'koppel', icoon: <Monitor size={16} />, naam: ['Підключення', 'Koppeling'] },
    { id: 'toegang', icoon: <ShieldCheck size={16} />, naam: ['Доступ', 'Toegang'] },
    { id: 'ai', icoon: <Bot size={16} />, naam: ['ШІ на сайтах', 'AI op sites'] },
    ...(techProfiel ? [{ id: 'technisch' as SubTab, icoon: <Settings size={16} />, naam: ['Технічний', 'Technisch'] as [string, string] }] : []),
  ];

  return (
    <div className='ag-tab ag-ext' data-tab-inhoud='extensie' data-tab-profiel={profiel}>
      <div className='ext-tabs-rij' role='tablist' style={{position:'sticky',top:0,background:'var(--bg,#fff)',zIndex:10,padding:'0.5rem 0'}}>
        {tabs.map((t) => (
          <button key={t.id} type='button' role='tab' aria-selected={sub === t.id}
            className={`ext-tab ${sub === t.id ? 'is-actief' : ''}`}
            onClick={() => setSub(t.id)} data-ext-tab={t.id}>
            {t.icoon}{tr(t.naam[0], t.naam[1])}
          </button>
        ))}
      </div>

      {sub === 'koppel' && (
        <section className='ag-blok' data-ext-sectie='gebruiker'>
          <header className='ag-blok-kop'>
            <h3><User aria-hidden='true' /> {tr('Як користувач', 'Als gebruiker')}</h3>
            <p className='ag-blok-uitleg'>{tr('Підключіть розширення, щоб ШІ бачив ваші сторінки.', 'Koppel de extensie zodat de AI uw pagina’s ziet.')}</p>
          </header>
          <BrowserExtensionPanel tr={tr} part='install' ruimte='prive' autoKoppel={koppel === 'prive'} agentsExtern={prive as unknown as PanelAgents} reloadExtern={naActie} versie={versie} />
          {prive.length ? <ul className='ag-ext-lijst'>{prive.map((a) => <li key={a.id}>{a.naam}</li>)}</ul> : null}
        </section>
      )}

      {sub === 'toegang' && (
        <section className='ag-blok'>
          <p>{tr('Налаштування доступу — у розділі «Браузер і агенти».', 'Toegangsinstellingen staan bij «Browser en agenten».')}</p>
          <button type='button' className='ag-knop' onClick={() => { window.location.hash = 'browser'; }}>
            <ArrowRight size={16} />{tr('Перейти до Браузер і агенти', 'Naar Browser en agenten')}
          </button>
        </section>
      )}

      {sub === 'ai' && (
        <>
          <AiSitesLevels tr={tr} />
          <LokaleAiPaneel tr={tr} keuze={live.extensie?.lokaleAi ?? null} extVersie={live.extensie?.versie ?? ''} extId={live.extensie?.extensieId ?? ''} />
          <AgentKleuren tr={tr} blok />
        </>
      )}

      {sub === 'technisch' && techProfiel && (
        <section className='ag-blok' data-ext-sectie='technisch'>
          <header className='ag-blok-kop'>
            <h3><ShieldCheck aria-hidden='true' /> {tr('Технічний профіль', 'Technisch profiel')}</h3>
            {actief
              ? <p>{tr('Окремий слот для адміністрування.', 'Een apart slot voor beheer.')}</p>
              : <p>{tr('Активуйте технічний профіль.', 'Activeer het technisch profiel.')}</p>}
            {!actief && (
              <button type='button' className='ag-knop ag-knop-primary' onClick={() => openTechVenster('activeren')}>
                <ShieldCheck size={16} />{tr('Активувати', 'Activeren')}
              </button>
            )}
          </header>
          {actief && (
            <>
              <BrowserExtensionPanel tr={tr} part='koppel' ruimte='technisch' autoKoppel={koppel === 'technisch'} agentsExtern={technisch as unknown as PanelAgents} reloadExtern={naActie} versie={versie} />
              {diag && (
                <p className='ag-rij' data-ext-diag={diag.stand}>
                  <Bug size={16} />{tr(DIAG_REGEL[diag.stand][0], DIAG_REGEL[diag.stand][1])}
                </p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
