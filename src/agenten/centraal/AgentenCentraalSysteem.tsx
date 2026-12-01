// Центральна система керування штучним інтелектом та агентами Mijn Ruimte (AGENTEN-001).
// Єдине робоче середовище на https://ai.tarasevych.com/agenten та https://mcp.tarasevych.com/agenten
// (активується прапорцем функції 'agenten-systeem-v1' за правилом VLAG-001).

import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Bot,
  Brain,
  Check,
  Cpu,
  KeyRound,
  Layers,
  Pause,
  Play,
  Plug,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody, useAgentsData, useToolApprovals } from '../../agenten-gegevens';
import type { Tr } from '../../mcp-ui';
import Merk from '../../merk/Merk';
import { AiStopKnop } from '../../AiToestemmingen';
import { PendingList } from '../../ApparatenWeergave';
import { ToolApprovals } from '../../McpHulpmiddelenPaneel';
import BevestigingenPaneel from '../../ai-bevestiging/BevestigingenPaneel';
import ConnectorsTab, { standVanAgent, type AgentStand } from '../../connector-v2/ConnectorsTab';
import GeheugenStroomPaneel from '../../ai-ecosysteem/GeheugenStroomPaneel';
import GeheugenTakenPaneel from '../../ai-ecosysteem/GeheugenTakenPaneel';
import BrowserEnAgenten from '../../extensie/BrowserEnAgenten';
import { combineer, useExtensieLiveToestand } from '../../extensie/extensie-live';
import { techActief, useTech } from '../../tech/tech-opslag';
import { isAgentSlug, v2Agent, type AgentSlug } from '../../../shared/connector-v2/agenten';
import type { AiAgentInstellingen, AgentKlantProfiel } from '../../../shared/agenten-systeem-model';
import { inRuimte, isoMs, useDeurTokens, useOverzicht } from '../gegevens';
import { isRechtFout, RECHT_UITLEG } from '../fouten';
import { wisAgentAnkers, zetAgentAnkers } from '../anker-bron';
import { koppelVraag, ontgrendelDoel } from '../agenten-hash';
import { matrixInvoer } from '../AgentenPagina';
import HubMatrix from '../HubMatrix';
import Journaal from '../Journaal';
import TabApparaten from '../TabApparaten';
import TabExtensie from '../TabExtensie';
import TabExternMcp from '../TabExternMcp';
import TabToegang from '../TabToegang';
import TabTokens from '../TabTokens';
import VaardighedenBeheer from '../VaardighedenBeheer';
import MogelijkhedenRegisterPaneel from './MogelijkhedenRegisterPaneel';
import KennisModelPaneel from './KennisModelPaneel';
import SamenwerkingEnAutomatiseringPaneel from './SamenwerkingEnAutomatiseringPaneel';
import AgentDetailCentraal from './AgentDetailCentraal';
import AgentenBeheerPaneel from './AgentenBeheerPaneel';
import './agenten-centraal.css';

type HoofdGebied =
  | 'overzicht'
  | 'mogelijkheden'
  | 'kennis'
  | 'vaardigheden'
  | 'geheugen'
  | 'samenwerking'
  | 'integraties'
  | 'toegang'
  | 'journaal'
  | 'beheer';

type IntegratieSub = 'diensten' | 'apparaten' | 'extensie' | 'browser' | 'extern' | 'matrix' | 'massa';

interface CentraalOverzichtAntwoord {
  ruimte: 'prive' | 'technisch';
  eigenaar: boolean;
  accountEmail: string;
  technischActief: boolean;
  agenten: Array<AgentStand & { instellingen: AiAgentInstellingen; klantProfiel: AgentKlantProfiel }>;
  diensten: Array<{ id: string; uk: string; nl: string; verbonden: boolean; detail: string; aantalMogelijkheden: number }>;
  mogelijkhedenTotaal: number;
  samenwerkingActief: number;
  automatiseringActief: number;
  openGoedkeuringen: number;
}

function leesCentraleHash(hashRauw: string): { gebied: HoofdGebied; agent: AgentSlug | null; sub: IntegratieSub } {
  let h = '';
  try { h = decodeURIComponent(hashRauw.replace(/^#/, '')).split('?')[0]; } catch { h = ''; }
  const [eerste, tweede = ''] = h.split('/');
  if (eerste === 'agent' && isAgentSlug(tweede)) {
    return { gebied: 'overzicht', agent: tweede, sub: 'diensten' };
  }
  if (eerste === 'connectors') return { gebied: 'integraties', agent: null, sub: 'massa' };
  if (eerste === 'apparaten') return { gebied: 'integraties', agent: null, sub: 'apparaten' };
  if (eerste === 'extensie' || eerste === 'extension') return { gebied: 'integraties', agent: null, sub: 'extensie' };
  if (eerste === 'browser') return { gebied: 'integraties', agent: null, sub: 'browser' };
  if (eerste === 'extern') return { gebied: 'integraties', agent: null, sub: 'extern' };
  if (eerste === 'tokens' || eerste === 'toegang') return { gebied: 'toegang', agent: null, sub: 'diensten' };
  if (eerste === 'orch' || eerste === 'technisch' || eerste === 'beheer') return { gebied: 'beheer', agent: null, sub: 'diensten' };
  if (eerste === 'automatisering' || eerste === 'samenwerking') return { gebied: 'samenwerking', agent: null, sub: 'diensten' };
  if (['overzicht', 'mogelijkheden', 'kennis', 'vaardigheden', 'geheugen', 'integraties', 'journaal'].includes(eerste)) {
    return { gebied: eerste as HoofdGebied, agent: null, sub: 'diensten' };
  }
  return { gebied: 'overzicht', agent: null, sub: 'diensten' };
}

export default function AgentenCentraalSysteem({
  tr,
  eigenaarProp,
}: {
  tr: Tr;
  eigenaarProp?: boolean;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const { agents: alleAgents, pending: allePending, last, reload: reloadAgents, fout: agentsFout } = useAgentsData(tr);
  const { calls, reload: reloadCalls } = useToolApprovals();
  const ov = useOverzicht();
  const tok = useDeurTokens();
  const tech = useTech();
  const techAan = techActief(tech);
  const liveT = useExtensieLiveToestand();

  const init = useMemo(() => {
    const ont = ontgrendelDoel(typeof location !== 'undefined' ? location.search : '', new URLSearchParams());
    if (ont === 'prive' || ont === 'technisch') {
      return { gebied: 'integraties' as HoofdGebied, agent: null, sub: 'browser' as IntegratieSub };
    }
    return leesCentraleHash(typeof location !== 'undefined' ? location.hash : '');
  }, []);

  const [gebied, setGebied] = useState<HoofdGebied>(init.gebied);
  const [actieveAgent, setActieveAgent] = useState<AgentSlug | null>(init.agent);
  const [intSub, setIntSub] = useState<IntegratieSub>(init.sub);
  const [centraal, setCentraal] = useState<CentraalOverzichtAntwoord | null>(null);
  const [zoekAgent, setZoekAgent] = useState('');
  const [agentFilter, setAgentFilter] = useState<'alle' | 'verbonden' | 'gepauzeerd'>('alle');
  const [versie, setVersie] = useState(0);
  const [item, setItem] = useState('');
  const [bezigSlug, setBezigSlug] = useState<string>('');

  const laadCentraal = useCallback(async () => {
    try {
      const res = await api.post('/api/owner/agenten-systeem/overzicht', { ...sessionBody() });
      setCentraal(res.data as CentraalOverzichtAntwoord);
    } catch {
      /* помилка прав обробляється нижче через isRechtFout */
    }
  }, []);

  useEffect(() => {
    void laadCentraal();
  }, [laadCentraal]);

  useEffect(() => {
    const bijHash = () => {
      const parsed = leesCentraleHash(location.hash);
      setGebied(parsed.gebied);
      setActieveAgent(parsed.agent);
      setIntSub(parsed.sub);
    };
    window.addEventListener('hashchange', bijHash);
    window.addEventListener('popstate', bijHash);
    return () => {
      window.removeEventListener('hashchange', bijHash);
      window.removeEventListener('popstate', bijHash);
    };
  }, []);

  const gaGebied = useCallback((nieuw: HoofdGebied, subKeuze?: IntegratieSub) => {
    setActieveAgent(null);
    setGebied(nieuw);
    if (subKeuze) setIntSub(subKeuze);
    try {
      history.pushState(null, '', `${location.pathname}${location.search}#${nieuw}`);
    } catch { /* без історії */ }
  }, []);

  const openAgent = useCallback((slug: AgentSlug) => {
    setActieveAgent(slug);
    setGebied('overzicht');
    try {
      history.pushState(null, '', `${location.pathname}${location.search}#agent/${slug}`);
    } catch { /* без історії */ }
  }, []);

  const naActie = useCallback(async () => {
    await Promise.all([
      laadCentraal(),
      reloadAgents().catch(() => undefined),
      ov.laad(),
      tok.laad(),
      reloadCalls().catch(() => undefined),
    ]);
    setVersie((v) => v + 1);
  }, [laadCentraal, reloadAgents, ov.laad, tok.laad, reloadCalls]); // eslint-disable-line react-hooks/exhaustive-deps

  const wisselPauzeSnel = async (slug: AgentSlug, gepauzeerdNu: boolean) => {
    setBezigSlug(slug);
    try {
      await api.post('/api/owner/agenten-systeem/agent/actie', {
        ...sessionBody(),
        agent: slug,
        actie: gepauzeerdNu ? 'hervat' : 'pauzeer',
      });
      await laadCentraal();
    } finally {
      setBezigSlug('');
    }
  };

  const eigenaar = centraal?.eigenaar ?? eigenaarProp === true;
  const geenRecht = isRechtFout(ov.fout) || isRechtFout(tok.fout) || isRechtFout(agentsFout);

  const navigatie: Array<{ id: HoofdGebied; uk: string; nl: string; icoon: ReactElement; teller?: number }> = useMemo(() => {
    const verbondenAantal = (centraal?.agenten ?? []).filter((a) => standVanAgent(a).verbonden).length;
    const basis: Array<{ id: HoofdGebied; uk: string; nl: string; icoon: ReactElement; teller?: number }> = [
      { id: 'overzicht', uk: 'Агенти та огляд', nl: 'Agenten en overzicht', icoon: <Bot size={16} />, teller: verbondenAantal || undefined },
      { id: 'mogelijkheden', uk: 'Реєстр можливостей', nl: 'Mogelijkhedenregister', icoon: <Layers size={16} />, teller: centraal?.mogelijkhedenTotaal },
      { id: 'kennis', uk: 'Знання Mijn Ruimte', nl: 'Mijn Ruimte-kennis', icoon: <BookOpen size={16} /> },
      { id: 'vaardigheden', uk: 'Навички', nl: 'Vaardigheden', icoon: <Sparkles size={16} /> },
      { id: 'geheugen', uk: 'Пам’ять і задачі', nl: 'Geheugen en taken', icoon: <Brain size={16} /> },
      { id: 'samenwerking', uk: 'Взаємодія й автоматизація', nl: 'Samenwerking en automatisering', icoon: <ArrowRightLeft size={16} />, teller: ((centraal?.samenwerkingActief ?? 0) + (centraal?.automatiseringActief ?? 0)) || undefined },
      { id: 'integraties', uk: 'Служби, пристрої й оглядач', nl: 'Diensten, apparaten en browser', icoon: <Plug size={16} /> },
      { id: 'toegang', uk: 'Доступи й маркери', nl: 'Toegang en sleutels', icoon: <KeyRound size={16} /> },
      { id: 'journaal', uk: 'Журнал дій', nl: 'Actielogboek', icoon: <Activity size={16} /> },
    ];
    if (eigenaar) {
      basis.push({ id: 'beheer', uk: 'Адміністрування та ORCH', nl: 'Beheer en ORCH', icoon: <ShieldCheck size={16} /> });
    }
    return basis;
  }, [centraal, eigenaar]);

  // Синхронізація зі спільним меню якорів (MaquetteAnkerRail через anker-bron.ts).
  useEffect(() => {
    zetAgentAnkers({
      onderdelen: geenRecht
        ? []
        : navigatie.map((n) => ({
            tab: n.id,
            uk: n.uk,
            nl: n.nl,
            icoon: n.icoon,
            teller: n.teller,
          })),
      actief: gebied,
      ga: (id: string) => gaGebied(id as HoofdGebied),
    });
  }, [geenRecht, navigatie, gebied, gaGebied]);
  useEffect(() => () => wisAgentAnkers(), []);

  const priveAgents = useMemo(() => inRuimte(alleAgents, 'prive'), [alleAgents]);
  const apparaten = useMemo(
    () => (techAan ? [...priveAgents, ...inRuimte(alleAgents, 'technisch').filter((a) => a.platform !== 'browser')] : priveAgents),
    [priveAgents, alleAgents, techAan],
  );
  const apparatenPending = useMemo(() => allePending.filter((p) => apparaten.some((a) => a.id === p.agentId)), [allePending, apparaten]);
  const techBrowsers = useMemo(() => inRuimte(alleAgents, 'technisch').filter((a) => a.platform === 'browser'), [alleAgents]);
  const tokens = useMemo(() => (tok.data ? inRuimte(tok.data.tokens, 'prive') : null), [tok.data]);
  const overzichtPrive = useMemo(() => (ov.data ? { ...ov.data, oauth: inRuimte(ov.data.oauth, 'prive') } : null), [ov.data]);
  const toolPending = calls.filter((c) => c.status === 'pending_approval');
  const wachtTotaal = apparatenPending.length + toolPending.length + (centraal?.openGoedkeuringen ?? 0);

  const livePrive = useMemo(() => combineer(liveT, undefined, Date.now(), 'prive'), [liveT]);
  const liveTech = useMemo(() => combineer(liveT, undefined, Date.now(), 'technisch'), [liveT]);
  const matrixData = useMemo(() => {
    const nuMs = Date.now();
    const oauthPrive = (overzichtPrive?.oauth ?? []).filter((g) => g.status === 'active').length;
    const oauthTech = inRuimte(ov.data?.oauth, 'technisch').filter((g) => g.status === 'active').length;
    const tokOk = (x: { revokedAt?: string; expiresAt?: string }) => !x.revokedAt && (isoMs(x.expiresAt) ?? 0) > nuMs;
    const pcs = apparaten.filter((a) => a.platform !== 'browser');
    return matrixInvoer({
      techProfiel: techAan,
      oauthPrive,
      oauthTech,
      tokensPrive: (tokens ?? []).filter(tokOk).length,
      tokensTech: inRuimte(tok.data?.tokens, 'technisch').filter(tokOk).length,
      pcTotaal: pcs.length,
      pcMetToestemming: pcs.filter((a) => (ov.data?.toestemmingen[a.id]?.actief ?? 0) > 0).length,
      prive: livePrive,
      technisch: liveTech,
      beleid: (liveT.antwoord as { beleid?: { priveAan?: boolean; technischAan?: boolean; lokaalAan?: boolean } } | null)?.beleid ?? null,
    });
  }, [techAan, overzichtPrive, ov.data, tokens, tok.data, apparaten, livePrive, liveTech, liveT.antwoord]);

  const onderwerpenJournaal = useMemo(() => [
    ...priveAgents.map((a) => ({ id: a.id, naam: a.name, groep: tr('Пристрої й оглядачі', 'Apparaten en browsers') })),
    ...(overzichtPrive?.oauth ?? []).map((g) => ({ id: g.id, naam: g.clientName, groep: tr('Підключені ШІ', 'Gekoppelde AI') })),
  ], [priveAgents, overzichtPrive, tr]);

  const gefilterdeAgenten = useMemo(() => {
    const lijst = centraal?.agenten ?? [];
    const q = zoekAgent.trim().toLowerCase();
    return lijst.filter((a) => {
      const stand = standVanAgent(a);
      if (agentFilter === 'verbonden' && !stand.verbonden) return false;
      if (agentFilter === 'gepauzeerd' && !a.instellingen.gepauzeerd) return false;
      if (q) {
        const tekst = `${a.slug} ${v2Agent(a.slug).naam} ${a.instellingen.weergaveNaam} ${a.instellingen.beschrijving} ${a.klantProfiel.aanbieder}`.toLowerCase();
        if (!tekst.includes(q)) return false;
      }
      return true;
    });
  }, [centraal?.agenten, zoekAgent, agentFilter]);

  if (geenRecht) {
    return (
      <div className='acs-wortel' data-acs-systeem='geen-recht'>
        <section className='acs-kaart'>
          <h2>{tr('Доступ до платформи агентів ще не увімкнено', 'Toegang tot het agentensysteem nog niet ingeschakeld')}</h2>
          <p>{tr(RECHT_UITLEG[0], RECHT_UITLEG[1])}</p>
        </section>
      </div>
    );
  }

  const koppelParam = koppelVraag(typeof location !== 'undefined' ? location.search : '', new URLSearchParams());
  const ontgrendelParam = ontgrendelDoel(typeof location !== 'undefined' ? location.search : '', new URLSearchParams());
  const openSlot: '' | 'prive' | 'technisch' = ontgrendelParam === 'prive' || ontgrendelParam === 'technisch' ? ontgrendelParam : '';

  return (
    <div className='acs-wortel' data-acs-systeem='1' data-acs-gebied={actieveAgent ? `agent:${actieveAgent}` : gebied}>
      <header className='acs-kop'>
        <div className='acs-kop-links'>
          <span className='acs-kop-icoon' aria-hidden='true'><Cpu size={22} /></span>
          <div className='acs-kop-tekst'>
            <div className='acs-kop-boven'>
              <span>MIJN RUIMTE · {tr('ЦЕНТРАЛЬНА СИСТЕМА АГЕНТІВ ШІ', 'CENTRAAL AI-AGENTENSYSTEEM')}</span>
              <span className={`acs-pil ${centraal?.ruimte === 'technisch' ? 'acs-pil-warn' : 'acs-pil-ok'}`}>
                {centraal?.ruimte === 'technisch' ? tr('Технічний контур', 'Technische ruimte') : tr('Приватний контур', 'Privéruimte')}
              </span>
            </div>
            <h1>{tr('Керування агентами, можливостями та службами', 'Beheer van agenten, mogelijkheden en diensten')}</h1>
            <p>
              {tr(
                'Єдине робоче середовище керування всіма підключеними агентами ШІ, їхніми дозволами, інструментами MCP, спільними знаннями про Mijn Ruimte, навичками, пам’яттю, взаємодією та контрольованою автоматизацією.',
                'Centrale werkomgeving voor het beheren van alle gekoppelde AI-agenten, hun rechten, MCP-hulpmiddelen, kennis over Mijn Ruimte, vaardigheden, geheugen, samenwerking en gecontroleerde automatisering.',
              )}
            </p>
          </div>
        </div>
        <div className='acs-kop-acties'>
          <button type='button' className='acs-knop' onClick={() => void naActie()} data-acs-ververs='1'>
            <RefreshCw size={14} aria-hidden='true' />
            <span>{tr('Оновити', 'Vernieuwen')}</span>
          </button>
          <AiStopKnop tr={tr} onDone={() => void naActie()} />
        </div>
      </header>

      <nav className='acs-nav' aria-label={tr('Робочі області системи агентів', 'Werkonderdelen van het agentensysteem')}>
        {navigatie.map((n) => (
          <button
            key={n.id}
            type='button'
            className={`acs-nav-knop${!actieveAgent && gebied === n.id ? ' is-actief' : ''}`}
            data-acs-nav={n.id}
            onClick={() => gaGebied(n.id)}
          >
            {n.icoon}
            <span>{uk ? n.uk : n.nl}</span>
            {n.teller ? <span className='acs-pil'>{n.teller}</span> : null}
          </button>
        ))}
      </nav>

      {/* Повноекранне керування одним вибраним агентом із 15 розділами */}
      {actieveAgent ? (
        <AgentDetailCentraal
          tr={tr}
          slug={actieveAgent}
          terug={() => gaGebied('overzicht')}
          naarSectie={(doel) => gaGebied(doel as HoofdGebied)}
        />
      ) : null}

      {/* 1. Огляд і центральна панель усіх 14 агентів */}
      {!actieveAgent && gebied === 'overzicht' ? (
        <>
          <div className='acs-stat-rij'>
            <button type='button' className='acs-stat-kaart' onClick={() => setAgentFilter('verbonden')} data-acs-stat='verbonden'>
              <strong>{(centraal?.agenten ?? []).filter((a) => standVanAgent(a).verbonden).length} / {centraal?.agenten.length ?? 14}</strong>
              <span>{tr('Підключено агентів ШІ', 'Gekoppelde AI-agenten')}</span>
            </button>
            <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('mogelijkheden')} data-acs-stat='mogelijkheden'>
              <strong>{centraal?.mogelijkhedenTotaal ?? 0}</strong>
              <span>{tr('Операцій у реєстрі можливостей', 'Operaties in mogelijkhedenregister')}</span>
            </button>
            <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('integraties', 'diensten')} data-acs-stat='diensten'>
              <strong>{(centraal?.diensten ?? []).filter((d) => d.verbonden).length} / {centraal?.diensten.length ?? 13}</strong>
              <span>{tr('Активних служб простору', 'Actieve ruimtediensten')}</span>
            </button>
            <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('samenwerking')} data-acs-stat='samenwerking'>
              <strong>{(centraal?.samenwerkingActief ?? 0) + (centraal?.automatiseringActief ?? 0)}</strong>
              <span>{tr('Сесій взаємодії та потоків', 'Samenwerking en stromen')}</span>
            </button>
          </div>

          {wachtTotaal > 0 ? (
            <section className='acs-kaart' data-acs-wacht={wachtTotaal}>
              <header className='acs-kaart-kop'>
                <div>
                  <h2><AlertTriangle size={18} aria-hidden='true' style={{ verticalAlign: 'text-bottom', marginRight: 6, color: 'var(--warn)' }} />{tr(`Дії, що чекають вашого підтвердження (${wachtTotaal})`, `Acties die op uw bevestiging wachten (${wachtTotaal})`)}</h2>
                  <p>{tr('Агенти не виконують небезпечних або зовнішніх дій без вашого явного рішення.', 'Agenten voeren geen schrijfacties of externe handelingen uit zonder uw besluit.')}</p>
                </div>
              </header>
              {apparatenPending.length > 0 ? <PendingList tr={tr} pending={apparatenPending} reload={naActie} compact /> : null}
              {toolPending.length > 0 ? <ToolApprovals tr={tr} calls={calls} reload={reloadCalls} /> : null}
              <BevestigingenPaneel tr={tr} />
            </section>
          ) : null}

          <section className='acs-kaart' data-acs-agenten-overzicht='1'>
            <header className='acs-kaart-kop'>
              <div>
                <h2>{tr('Усі підтримувані агенти та персональні з’єднувачі', 'Alle ondersteunde agenten en persoonlijke verbinders')}</h2>
                <p>
                  {tr(
                    'Кожен агент має ізольовану адресу з’єднувача MCP, власний набір дозволів, обмеження за службами та окремий журнал. Відкрийте будь-якого агента для повного керування за 15 розділами.',
                    'Elke agent heeft een geïsoleerd MCP-adres, eigen rechten, dienstgrenzen en een afzonderlijk logboek. Open een agent voor volledig beheer in 15 onderdelen.',
                  )}
                </p>
              </div>
              <div className='acs-knoppen-rij'>
                <button type='button' className='acs-knop' onClick={() => gaGebied('integraties', 'massa')}>
                  {tr('Масове налаштування прав', 'Bulkrechten voor meerdere agenten')}
                </button>
              </div>
            </header>

            <div className='acs-filter-balk'>
              <div style={{ position: 'relative', flex: '1 1 240px', display: 'flex', alignItems: 'center' }}>
                <Search size={15} aria-hidden='true' style={{ position: 'absolute', left: 12, color: 'var(--muted)', pointerEvents: 'none' }} />
                <input
                  type='search'
                  className='acs-veld acs-veld-zoek'
                  style={{ paddingLeft: 34, width: '100%' }}
                  value={zoekAgent}
                  onChange={(e) => setZoekAgent(e.target.value)}
                  placeholder={tr('Пошук агента за назвою, псевдонімом або виробником…', 'Zoek agent op naam, weergavenaam of aanbieder…')}
                  aria-label={tr('Пошук агента', 'Agent zoeken')}
                />
              </div>
              <div className='acs-knoppen-rij'>
                {([
                  ['alle', tr('Усі 14', 'Alle 14')],
                  ['verbonden', tr('Підключені', 'Verbonden')],
                  ['gepauzeerd', tr('Призупинені', 'Gepauzeerd')],
                ] as const).map(([f, lbl]) => (
                  <button
                    key={f}
                    type='button'
                    className={`acs-knop acs-knop-klein${agentFilter === f ? ' acs-knop-primair' : ''}`}
                    onClick={() => setAgentFilter(f)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className='acs-agenten-raster'>
              {gefilterdeAgenten.map((a) => {
                const basis = v2Agent(a.slug);
                const stand = standVanAgent(a);
                const naam = a.instellingen.weergaveNaam || basis.naam;
                const merk = a.instellingen.icoonId || a.slug;
                const zichtbaarAantal = a.diagnose?.effectiveVisibleToolsCount ?? (a.actief?.sleutels.length ?? 0);
                return (
                  <article
                    key={a.slug}
                    className={`acs-agent-tegel${stand.verbonden ? ' is-verbonden' : ''}${a.instellingen.gepauzeerd ? ' is-gepauzeerd' : ''}`}
                    data-acs-agent-kaart={a.slug}
                  >
                    <div>
                      <div className='acs-agent-boven'>
                        <div className='acs-agent-id'>
                          <Merk merk={merk} naam={naam} maat={34} />
                          <div className='acs-agent-naam'>
                            <strong>{naam}</strong>
                            <small>{a.klantProfiel.aanbieder} · /{a.slug}</small>
                          </div>
                        </div>
                        {a.instellingen.gepauzeerd ? (
                          <span className='acs-pil acs-pil-warn'>{tr('Пауза', 'Pauze')}</span>
                        ) : stand.verbonden ? (
                          <span className='acs-pil acs-pil-ok'><Check size={11} aria-hidden='true' />{uk ? stand.uk : stand.nl}</span>
                        ) : (
                          <span className='acs-pil'>{uk ? stand.uk : stand.nl}</span>
                        )}
                      </div>

                      <p className='acs-agent-uitleg' style={{ marginTop: 10 }}>
                        {a.instellingen.beschrijving || (uk ? a.klantProfiel.watKanUk : a.klantProfiel.watKanNl)}
                      </p>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className='acs-agent-meta'>
                        <span>{tr(`Видимих інструментів: ${zichtbaarAantal}`, `Zichtbare tools: ${zichtbaarAantal}`)}</span>
                        {a.instellingen.toegestaneDiensten.length > 0 ? (
                          <span>{tr(`Служб: ${a.instellingen.toegestaneDiensten.length}`, `Diensten: ${a.instellingen.toegestaneDiensten.length}`)}</span>
                        ) : null}
                      </div>

                      <div className='acs-knoppen-rij'>
                        <button
                          type='button'
                          className='acs-knop acs-knop-klein acs-knop-primair'
                          data-acs-open-agent={a.slug}
                          onClick={() => openAgent(a.slug)}
                        >
                          {stand.verbonden ? tr('Керувати (15 розділів)', 'Beheren (15 secties)') : tr('Підключити й налаштувати', 'Koppelen en instellen')}
                        </button>
                        {stand.verbonden ? (
                          <button
                            type='button'
                            className='acs-knop acs-knop-klein'
                            disabled={bezigSlug === a.slug}
                            onClick={() => void wisselPauzeSnel(a.slug, a.instellingen.gepauzeerd)}
                          >
                            {a.instellingen.gepauzeerd ? <Play size={13} aria-hidden='true' /> : <Pause size={13} aria-hidden='true' />}
                            <span>{a.instellingen.gepauzeerd ? tr('Відновити', 'Hervatten') : tr('Призупинити', 'Pauzeren')}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      ) : null}

      {/* 2. Єдиний реєстр можливостей */}
      {!actieveAgent && gebied === 'mogelijkheden' ? (
        <MogelijkhedenRegisterPaneel tr={tr} />
      ) : null}

      {/* 3. Модель знань Mijn Ruimte */}
      {!actieveAgent && gebied === 'kennis' ? (
        <KennisModelPaneel tr={tr} />
      ) : null}

      {/* 4. Навички */}
      {!actieveAgent && gebied === 'vaardigheden' ? (
        <section className='acs-kaart'>
          <VaardighedenBeheer tr={tr} />
        </section>
      ) : null}

      {/* 5. Пам'ять і наскрізні задачі */}
      {!actieveAgent && gebied === 'geheugen' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }}>
          <section className='acs-kaart'>
            <GeheugenStroomPaneel tr={tr} />
          </section>
          <section className='acs-kaart'>
            <GeheugenTakenPaneel tr={tr} />
          </section>
        </div>
      ) : null}

      {/* 6. Взаємодія та контрольована автоматизація */}
      {!actieveAgent && gebied === 'samenwerking' ? (
        <SamenwerkingEnAutomatiseringPaneel tr={tr} modus='beide' />
      ) : null}

      {/* 7. Інтеграції служб, пристроїв, розширення оглядача та зовнішніх MCP */}
      {!actieveAgent && gebied === 'integraties' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }}>
          <div className='acs-nav' role='tablist' aria-label={tr('Канали служб та пристроїв', 'Dienst- en apparaatkanalen')}>
            {([
              ['diensten', tr('Служби простору (13)', 'Ruimtediensten (13)')],
              ['apparaten', tr(`Пристрої (${apparaten.length})`, `Apparaten (${apparaten.length})`)],
              ['extensie', tr('Розширення оглядача', 'Browserextensie')],
              ['browser', tr('Браузер і агенти', 'Browser en agenten')],
              ['extern', tr('Зовнішні MCP', 'Externe MCP')],
              ['massa', tr('Масові права з’єднувачів', 'Bulkrechten connectors')],
              ['matrix', tr('Матриця способів', 'Kanaalmatrix')],
            ] as const).map(([id, lbl]) => (
              <button
                key={id}
                type='button'
                role='tab'
                aria-selected={intSub === id}
                className={`acs-nav-knop${intSub === id ? ' is-actief' : ''}`}
                data-acs-integratie-tab={id}
                onClick={() => setIntSub(id)}
              >
                <Puzzle size={14} aria-hidden='true' />
                <span>{lbl}</span>
              </button>
            ))}
          </div>

          {intSub === 'diensten' ? (
            <section className='acs-kaart'>
              <header className='acs-kaart-kop'>
                <div>
                  <h2>{tr('Стан підключення всіх служб Mijn Ruimte до системи агентів', 'Koppelingsstatus van alle Mijn Ruimte-diensten')}</h2>
                  <p>{tr('Пошта, календар, власна фотобібліотека, внутрішній диск, дошка завдань, GitHub, оглядач і пристрої доступні агентам за єдиною моделлю прав.', 'E-mail, agenda, fotobibliotheek, interne schijf, takenbord, GitHub, browser en apparaten werken via één rechtenmodel.')}</p>
                </div>
              </header>
              <div className='acs-diensten-raster'>
                {(centraal?.diensten ?? []).map((d) => (
                  <article key={d.id} className='acs-dienst-kaart'>
                    <div>
                      <div className='acs-rij-hoofd'>
                        <strong>{uk ? d.uk : d.nl}</strong>
                        <span className={`acs-pil ${d.verbonden ? 'acs-pil-ok' : ''}`}>
                          {d.verbonden ? tr('Готова', 'Gereed') : tr('Не підключена', 'Niet gekoppeld')}
                        </span>
                      </div>
                      <p className='acs-agent-uitleg' style={{ marginTop: 6 }}>{d.detail}</p>
                    </div>
                    <span className='acs-pil'>{tr(`Можливостей: ${d.aantalMogelijkheden}`, `Mogelijkheden: ${d.aantalMogelijkheden}`)}</span>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {intSub === 'apparaten' ? (
            <section className='acs-kaart'>
              <TabApparaten
                tr={tr}
                agents={apparaten}
                pending={apparatenPending}
                last={last}
                overzicht={overzichtPrive}
                naActie={naActie}
                reload={reloadAgents}
                item={item}
                kies={setItem}
                versie={versie}
                naarExtensie={() => setIntSub('extensie')}
              />
            </section>
          ) : null}

          {intSub === 'extensie' ? (
            <section className='acs-kaart'>
              <TabExtensie
                tr={tr}
                agents={priveAgents}
                techAgents={techAan ? techBrowsers : []}
                naActie={naActie}
                versie={versie}
                koppel={koppelParam}
                naarBrowser={() => setIntSub('browser')}
              />
            </section>
          ) : null}

          {intSub === 'browser' ? (
            <section className='acs-kaart'>
              <BrowserEnAgenten tr={tr} naarExtensie={() => setIntSub('extensie')} openSlot={openSlot} />
            </section>
          ) : null}

          {intSub === 'extern' ? (
            <section className='acs-kaart'>
              <TabExternMcp tr={tr} />
            </section>
          ) : null}

          {intSub === 'massa' ? (
            <section className='acs-kaart'>
              <ConnectorsTab tr={tr} ingebed />
            </section>
          ) : null}

          {intSub === 'matrix' ? (
            <section className='acs-kaart'>
              <HubMatrix tr={tr} invoer={matrixData} ga={(doel) => gaGebied(doel === 'tokens' || doel === 'toegang' ? 'toegang' : 'integraties')} />
            </section>
          ) : null}
        </div>
      ) : null}

      {/* 8. Доступи та маркери */}
      {!actieveAgent && gebied === 'toegang' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }}>
          <section className='acs-kaart'>
            <TabToegang tr={tr} />
          </section>
          <section className='acs-kaart'>
            <TabTokens tr={tr} data={tok.data ? { ...tok.data, tokens: tokens ?? [] } : null} naActie={naActie} item={item} kies={setItem} />
          </section>
        </div>
      ) : null}

      {/* 9. Незмінний журнал усіх дій */}
      {!actieveAgent && gebied === 'journaal' ? (
        <section className='acs-kaart'>
          <Journaal tr={tr} onderwerpen={onderwerpenJournaal} versie={versie} actief />
        </section>
      ) : null}

      {/* 10. Адміністративний розділ та конвеєр ORCH (лише власник) */}
      {!actieveAgent && gebied === 'beheer' && eigenaar ? (
        <AgentenBeheerPaneel tr={tr} techAan={techAan} openAgent={openAgent} />
      ) : null}
    </div>
  );
}
