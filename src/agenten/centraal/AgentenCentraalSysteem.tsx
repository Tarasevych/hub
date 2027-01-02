// Центральна система керування штучним інтелектом та агентами Mijn Ruimte (AGENTEN-001).
// Єдине робоче середовище на https://ai.tarasevych.com/agenten та https://mcp.tarasevych.com/agenten
// (активується прапорцем функції 'agenten-systeem-v1' за правилом VLAG-001).

import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Bell,
  BookOpen,
  Bot,
  Brain,
  Check,
  Cpu,
  FileText,
  FolderLock,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  Pause,
  Play,
  Plug,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { api } from '../../platform/client';
import { sessionBody, standaardAgentenService, useAgentsData, useToolApprovals } from '../../agenten-gegevens';
import { CANONICAL_AUTH_CHANGE } from '../../canoniek-gebeurtenissen';
import { weergaveAccountNu } from '../../gedeelde-voorkeuren';
import { huidigeRuimte, RUIMTE_WISSEL_GEBEURTENIS } from '../../tech/ruimtes/ruimte-signaal';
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
import { welcomePending } from '../../extensie-welkom-opslag';
import { combineer, useExtensieLiveToestand } from '../../extensie/extensie-live';
import { techActief, useTech } from '../../tech/tech-opslag';
import { useIsMaquette } from '../../thema/gebruikThema';
import type { MaquetteAnkerItem } from '../../maquette-kern';
import { isAgentSlug, v2Agent, type AgentSlug } from '../../../shared/connector-v2/agenten';
import {
  AGENT_BEHEER_SECTIES,
  type AgentBeheerSectieId,
  type AiAgentInstellingen,
  type AgentKlantProfiel,
} from '../../../shared/agenten-systeem-model';
import { inRuimte, isoMs, useDeurTokens, useOverzicht } from '../gegevens';
import { isRechtFout, RECHT_UITLEG } from '../fouten';
import { wisAgentAnkers, zetAgentAnkers } from '../anker-bron';
import { koppelVraag, ontgrendelDoel } from '../agenten-hash';
import { matrixInvoer } from '../AgentenPagina';
import HubMatrix from '../HubMatrix';
import Journaal from '../Journaal';
import TabApparaten from '../TabApparaten';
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

const GELDIGE_SECTIE_IDS = new Set<string>(AGENT_BEHEER_SECTIES.map((s) => s.id));
const CENTRAAL_SWR_MS = 15_000;
type CentraalResult = { data: CentraalOverzichtAntwoord | null; fout: unknown };
const centraalCache = new Map<string, { data: CentraalOverzichtAntwoord | null; laatstOp: number; inFlight: Promise<CentraalResult> | null }>();
let centraalGeneratie = 0;
let centraalWindow: unknown = null;

function centraalSleutel(): string {
  const ownerUserId = weergaveAccountNu() || 'anon';
  return `${standaardAgentenService()}:${ownerUserId}:${huidigeRuimte()}`;
}

function wisCentraalCache(): void {
  centraalGeneratie += 1;
  centraalCache.clear();
}

function zorgCentraalLuisteraars(): void {
  if (typeof window === 'undefined' || centraalWindow === window) return;
  centraalWindow = window;
  window.addEventListener(RUIMTE_WISSEL_GEBEURTENIS, wisCentraalCache);
  window.addEventListener(CANONICAL_AUTH_CHANGE, wisCentraalCache);
}
if (typeof window !== 'undefined') zorgCentraalLuisteraars();

async function haalCentraalOverzicht(forceer = false): Promise<CentraalResult> {
  zorgCentraalLuisteraars();
  const sleutel = centraalSleutel();
  const gen = centraalGeneratie;
  let entry = centraalCache.get(sleutel);
  if (!entry) {
    entry = { data: null, laatstOp: 0, inFlight: null };
    centraalCache.set(sleutel, entry);
  }
  if (!forceer && entry.inFlight) return entry.inFlight;
  if (!forceer && entry.data && Date.now() - entry.laatstOp < CENTRAAL_SWR_MS) {
    return { data: entry.data, fout: null };
  }
  const p = api
    .post('/api/owner/agenten-systeem/overzicht', { ...sessionBody() })
    .then((res) => {
      const d = res.data as CentraalOverzichtAntwoord;
      if (gen === centraalGeneratie && centraalCache.get(sleutel) === entry) {
        entry!.data = d;
        entry!.laatstOp = Date.now();
      }
      return { data: d, fout: null };
    })
    .catch((err: unknown) => {
      if (gen === centraalGeneratie && centraalCache.get(sleutel) === entry) {
        entry!.data = null;
        entry!.laatstOp = 0;
      }
      return { data: null, fout: err };
    })
    .finally(() => {
      if (entry!.inFlight === p) entry!.inFlight = null;
    });
  entry.inFlight = p;
  return p;
}

function leesCentraleHash(hashRauw: string): {
  gebied: HoofdGebied;
  agent: AgentSlug | null;
  agentSectie: AgentBeheerSectieId;
  sub: IntegratieSub;
} {
  let h = '';
  try { h = decodeURIComponent(hashRauw.replace(/^#/, '')).split('?')[0]; } catch { h = ''; }
  const [eerste, tweede = '', derde = ''] = h.split('/');
  if (eerste === 'agent' && isAgentSlug(tweede)) {
    // EENHEID-004: #agent/<slug>/toegang = één paneel «Доступ агента», het eerste blok van «3. Стан».
    const sec: AgentBeheerSectieId = derde === 'toegang' ? 'staat' : GELDIGE_SECTIE_IDS.has(derde) ? (derde as AgentBeheerSectieId) : 'basis';
    return { gebied: 'overzicht', agent: tweede, agentSectie: sec, sub: 'diensten' };
  }
  if (eerste === 'integraties' && ['diensten', 'apparaten', 'extensie', 'browser', 'extern', 'matrix', 'massa'].includes(tweede)) {
    const sub: IntegratieSub = tweede === 'extensie' ? 'browser' : (tweede as IntegratieSub);
    return { gebied: 'integraties', agent: null, agentSectie: 'basis', sub };
  }
  if (eerste === 'connectors' || eerste === 'ai') return { gebied: 'integraties', agent: null, agentSectie: 'basis', sub: 'massa' };
  if (eerste === 'apparaten') return { gebied: 'integraties', agent: null, agentSectie: 'basis', sub: 'apparaten' };
  if (eerste === 'extensie' || eerste === 'extension' || eerste === 'extension-lokaal' || eerste === 'browser') {
    return { gebied: 'integraties', agent: null, agentSectie: 'basis', sub: 'browser' };
  }
  if (eerste === 'extern') return { gebied: 'integraties', agent: null, agentSectie: 'basis', sub: 'extern' };
  if (eerste === 'tokens' || eerste === 'toegang') return { gebied: 'toegang', agent: null, agentSectie: 'basis', sub: 'diensten' };
  if (eerste === 'orch' || eerste === 'technisch' || eerste === 'beheer') return { gebied: 'beheer', agent: null, agentSectie: 'basis', sub: 'diensten' };
  if (eerste === 'automatisering' || eerste === 'samenwerking') return { gebied: 'samenwerking', agent: null, agentSectie: 'basis', sub: 'diensten' };
  if (['overzicht', 'mogelijkheden', 'kennis', 'vaardigheden', 'geheugen', 'integraties', 'journaal'].includes(eerste)) {
    return { gebied: eerste as HoofdGebied, agent: null, agentSectie: 'basis', sub: 'diensten' };
  }
  return { gebied: 'overzicht', agent: null, agentSectie: 'basis', sub: 'diensten' };
}

export default function AgentenCentraalSysteem({
  tr,
  eigenaarProp,
}: {
  tr: Tr;
  eigenaarProp?: boolean;
}) {
  const uk = tr('uk', 'nl') === 'uk';
  const isMaquette = useIsMaquette();
  const init = useMemo(() => {
    const search = typeof location !== 'undefined' ? location.search : '';
    const ont = ontgrendelDoel(search, new URLSearchParams());
    const kop = koppelVraag(search, new URLSearchParams());
    if (ont === 'prive' || ont === 'technisch' || ont === '1' || kop === 'prive' || kop === 'technisch' || welcomePending()) {
      return { gebied: 'integraties' as HoofdGebied, agent: null, agentSectie: 'basis' as AgentBeheerSectieId, sub: 'browser' as IntegratieSub };
    }
    return leesCentraleHash(typeof location !== 'undefined' ? location.hash : '');
  }, []);
  const [gebied, setGebied] = useState<HoofdGebied>(init.gebied);
  const [actieveAgent, setActieveAgent] = useState<AgentSlug | null>(init.agent);
  const [agentSectie, setAgentSectie] = useState<AgentBeheerSectieId>(init.agentSectie);
  const [intSub, setIntSub] = useState<IntegratieSub>(init.sub);
  const { agents: alleAgents, pending: allePending, last, reload: reloadAgents, fout: agentsFout } = useAgentsData(tr);
  const { calls, reload: reloadCalls } = useToolApprovals();
  const ov = useOverzicht({ actief: gebied === 'integraties' || gebied === 'journaal' });
  const tok = useDeurTokens({ actief: gebied === 'toegang' || (gebied === 'integraties' && intSub === 'matrix') });
  const tech = useTech();
  const techAan = techActief(tech);
  const liveT = useExtensieLiveToestand();
  const [centraal, setCentraal] = useState<CentraalOverzichtAntwoord | null>(() => centraalCache.get(centraalSleutel())?.data ?? null);
  const [centraalFout, setCentraalFout] = useState<unknown>(null);
  const [zoekAgent, setZoekAgent] = useState('');
  const [agentFilter, setAgentFilter] = useState<'alle' | 'verbonden' | 'gepauzeerd'>('alle');
  const [versie, setVersie] = useState(0);
  const [item, setItem] = useState('');
  const [bezigSlug, setBezigSlug] = useState<string>('');

  const laadCentraal = useCallback(async (forceer = false) => {
    const generatie = centraalGeneratie;
    const { data, fout } = await haalCentraalOverzicht(forceer);
    if (generatie !== centraalGeneratie) return;
    if (fout) {
      setCentraal(null);
      setCentraalFout(fout);
      return;
    }
    setCentraalFout(null);
    if (data) setCentraal(data);
  }, []);

  useEffect(() => {
    void laadCentraal(false);
    const bijContextWissel = () => {
      wisCentraalCache();
      setCentraal(null);
      setCentraalFout(null);
      void laadCentraal(true);
    };
    window.addEventListener(RUIMTE_WISSEL_GEBEURTENIS, bijContextWissel);
    window.addEventListener(CANONICAL_AUTH_CHANGE, bijContextWissel);
    return () => {
      window.removeEventListener(RUIMTE_WISSEL_GEBEURTENIS, bijContextWissel);
      window.removeEventListener(CANONICAL_AUTH_CHANGE, bijContextWissel);
    };
  }, [laadCentraal]);

  useEffect(() => {
    const bijHash = () => {
      const parsed = leesCentraleHash(location.hash);
      setGebied(parsed.gebied);
      setActieveAgent(parsed.agent);
      setAgentSectie(parsed.agentSectie);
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
    const doelSub = subKeuze ?? 'diensten';
    if (subKeuze) setIntSub(subKeuze);
    try {
      const hashPad = nieuw === 'integraties' && subKeuze ? `#integraties/${doelSub}` : `#${nieuw}`;
      history.pushState(null, '', `${location.pathname}${location.search}${hashPad}`);
    } catch { /* без історії */ }
  }, []);

  const openAgent = useCallback((slug: AgentSlug, sec: AgentBeheerSectieId = 'basis', staartOverride?: string) => {
    setActieveAgent(slug);
    setAgentSectie(sec);
    setGebied('overzicht');
    try {
      const staart = staartOverride ?? (sec === 'basis' ? '' : `/${sec}`);
      history.pushState(null, '', `${location.pathname}${location.search}#agent/${slug}${staart}`);
    } catch { /* без історії */ }
  }, []);

  const naActie = useCallback(async () => {
    await Promise.all([
      laadCentraal(true),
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
      await laadCentraal(true);
    } finally {
      setBezigSlug('');
    }
  };

  const eigenaar = centraal?.eigenaar ?? eigenaarProp === true;
  const geenRecht = isRechtFout(ov.fout) || isRechtFout(tok.fout) || isRechtFout(agentsFout) || isRechtFout(centraalFout);

  const navigatie: Array<{ id: HoofdGebied; uk: string; nl: string; icoon: ReactElement }> = useMemo(() => {
    const basis: Array<{ id: HoofdGebied; uk: string; nl: string; icoon: ReactElement }> = [
      { id: 'overzicht', uk: 'Агенти та огляд', nl: 'Agenten en overzicht', icoon: <Bot size={16} /> },
      { id: 'mogelijkheden', uk: 'Реєстр можливостей', nl: 'Mogelijkhedenregister', icoon: <Layers size={16} /> },
      { id: 'kennis', uk: 'Знання Mijn Ruimte', nl: 'Mijn Ruimte-kennis', icoon: <BookOpen size={16} /> },
      { id: 'vaardigheden', uk: 'Навички', nl: 'Vaardigheden', icoon: <Sparkles size={16} /> },
      { id: 'geheugen', uk: 'Пам’ять і завдання', nl: 'Geheugen en taken', icoon: <Brain size={16} /> },
      { id: 'samenwerking', uk: 'Взаємодія й автоматизація', nl: 'Samenwerking en automatisering', icoon: <ArrowRightLeft size={16} /> },
      { id: 'integraties', uk: 'Служби та пристрої', nl: 'Diensten en apparaten', icoon: <Plug size={16} /> },
      { id: 'toegang', uk: 'Доступи й маркери', nl: 'Toegang en sleutels', icoon: <KeyRound size={16} /> },
      { id: 'journaal', uk: 'Журнал дій', nl: 'Actielogboek', icoon: <Activity size={16} /> },
    ];
    if (eigenaar) {
      basis.push({ id: 'beheer', uk: 'Адміністрування та ORCH', nl: 'Beheer en ORCH', icoon: <ShieldCheck size={16} /> });
    }
    return basis;
  }, [eigenaar]);

  const ankerGroepen = useMemo<ReadonlyArray<MaquetteAnkerItem>>(() => {
    if (geenRecht) return [];

    if (actieveAgent) {
      const sectieIconen: Record<AgentBeheerSectieId, ReactElement> = {
        basis: <Bot size={15} />,
        verbinding: <Plug size={15} />,
        staat: <Activity size={15} />,
        mogelijkheden: <Layers size={15} />,
        hulpmiddelen: <Wrench size={15} />,
        rechten: <KeyRound size={15} />,
        kennis: <BookOpen size={15} />,
        vaardigheden: <Sparkles size={15} />,
        geheugen: <Brain size={15} />,
        ruimtes: <FolderLock size={15} />,
        taken: <ArrowRightLeft size={15} />,
        integraties: <Globe size={15} />,
        meldingen: <Bell size={15} />,
        journaal: <FileText size={15} />,
        instellingen: <Settings2 size={15} />,
      };

      const maakDossierGroep = (
        id: string,
        ukTitel: string,
        nlTitel: string,
        icoon: ReactElement,
        sectieIds: ReadonlyArray<AgentBeheerSectieId>,
      ): MaquetteAnkerItem => ({
        id,
        label: tr(ukTitel, nlTitel),
        icoon,
        soort: 'groep',
        kiesbaar: false,
        kinderen: sectieIds.map((sid) => {
          const meta = AGENT_BEHEER_SECTIES.find((x) => x.id === sid)!;
          return {
            id: `ag-tab-agent-sec:${sid}`,
            label: uk ? meta.uk : meta.nl,
            icoon: sectieIconen[sid],
          };
        }),
      });

      return [
        {
          id: 'ag-tab-agent-toegang',
          label: tr('Доступ агента', 'Toegang van de agent'),
          icoon: <KeyRound size={15} />,
        },
        maakDossierGroep('ag-dossier-1', 'Паспорт і з’єднання', 'Paspoort en verbinding', <Bot size={15} />, ['basis', 'verbinding', 'staat']),
        maakDossierGroep('ag-dossier-2', 'Можливості та дозволи', 'Mogelijkheden en rechten', <Layers size={15} />, ['mogelijkheden', 'hulpmiddelen', 'rechten']),
        maakDossierGroep('ag-dossier-3', 'Знання та простори', 'Kennis en ruimtes', <BookOpen size={15} />, ['kennis', 'vaardigheden', 'geheugen', 'ruimtes']),
        maakDossierGroep('ag-dossier-4', 'Завдання та налаштування', 'Taken en instellingen', <Settings2 size={15} />, ['taken', 'integraties', 'meldingen', 'journaal', 'instellingen']),
        {
          id: 'ag-dossier-acties',
          label: tr('Швидкі дії', 'Snelle acties'),
          icoon: <ArrowLeft size={15} />,
          soort: 'groep',
          kiesbaar: false,
          kinderen: [
            { id: 'ag-tab-actie:terug', label: tr('До всіх агентів', 'Naar alle agenten'), icoon: <ArrowLeft size={14} /> },
            { id: 'ag-tab-actie:ververs', label: tr('Оновити стан', 'Vernieuwen'), icoon: <RefreshCw size={14} /> },
          ],
        },
      ];
    }

    const beheerKinderen: MaquetteAnkerItem[] = [
      { id: 'ag-tab-toegang', label: tr('Доступи й маркери', 'Toegang en sleutels'), icoon: <KeyRound size={15} /> },
      { id: 'ag-tab-journaal', label: tr('Журнал дій', 'Actielogboek'), icoon: <Activity size={15} /> },
    ];
    if (eigenaar) {
      beheerKinderen.push({
        id: 'ag-tab-beheer',
        label: tr('Адміністрування та ORCH', 'Beheer en ORCH'),
        icoon: <ShieldCheck size={15} />,
      });
    }

    return [
      {
        id: 'ag-groep-overzicht',
        label: tr('Огляд і можливості', 'Overzicht en mogelijkheden'),
        icoon: <Bot size={15} />,
        soort: 'groep',
        kiesbaar: false,
        kinderen: [
          {
            id: 'ag-tab-overzicht',
            label: tr('Агенти та огляд', 'Agenten en overzicht'),
            icoon: <Bot size={15} />,
          },
          {
            id: 'ag-tab-mogelijkheden',
            label: tr('Реєстр можливостей', 'Mogelijkhedenregister'),
            icoon: <Layers size={15} />,
          },
          {
            id: 'ag-tab-kennis',
            label: tr('Знання Mijn Ruimte', 'Mijn Ruimte-kennis'),
            icoon: <BookOpen size={15} />,
          },
        ],
      },
      {
        id: 'ag-groep-intelligentie',
        label: tr('Навички й автоматизація', 'Vaardigheden en stromen'),
        icoon: <Sparkles size={15} />,
        soort: 'groep',
        kiesbaar: false,
        kinderen: [
          { id: 'ag-tab-vaardigheden', label: tr('Навички', 'Vaardigheden'), icoon: <Sparkles size={15} /> },
          { id: 'ag-tab-geheugen', label: tr('Пам’ять і завдання', 'Geheugen en taken'), icoon: <Brain size={15} /> },
          {
            id: 'ag-tab-samenwerking',
            label: tr('Взаємодія й автоматизація', 'Samenwerking en automatisering'),
            icoon: <ArrowRightLeft size={15} />,
          },
        ],
      },
      {
        id: 'ag-groep-omgeving',
        label: tr('Служби та пристрої', 'Diensten en apparaten'),
        icoon: <Monitor size={15} />,
        soort: 'groep',
        kiesbaar: false,
        kinderen: [
          { id: 'ag-tab-integraties:diensten', label: tr('Служби простору', 'Ruimtediensten'), icoon: <Plug size={15} /> },
          { id: 'ag-tab-integraties:apparaten', label: tr('Пристрої комп’ютера', 'Apparaten'), icoon: <Monitor size={15} /> },
          { id: 'ag-tab-integraties:browser', label: tr('Оглядач і розширення', 'Browser en extensie'), icoon: <Globe size={15} /> },
          { id: 'ag-tab-integraties:extern', label: tr('Зовнішні сервери MCP', 'Externe MCP-servers'), icoon: <Plug size={15} /> },
          { id: 'ag-tab-integraties:massa', label: tr('Масові дозволи з’єднувачів', 'Bulkrechten verbinders'), icoon: <Layers size={15} /> },
          { id: 'ag-tab-integraties:matrix', label: tr('Матриця способів підключення', 'Koppelingsmatrix'), icoon: <Cpu size={15} /> },
        ],
      },
      {
        id: 'ag-groep-beheer',
        label: tr('Координація й безпека', 'Coördinatie en rechten'),
        icoon: <ShieldCheck size={15} />,
        soort: 'groep',
        kiesbaar: false,
        kinderen: beheerKinderen,
      },
      {
        id: 'ag-groep-acties',
        label: tr('Швидкі дії', 'Snelle acties'),
        icoon: <Settings2 size={15} />,
        soort: 'groep',
        kiesbaar: false,
        kinderen: [
          { id: 'ag-tab-actie:boven', label: tr('На початок сторінки', 'Naar boven'), icoon: <ArrowUp size={14} /> },
          { id: 'ag-tab-actie:ververs', label: tr('Оновити стан', 'Vernieuwen'), icoon: <RefreshCw size={14} /> },
        ],
      },
    ];
  }, [actieveAgent, eigenaar, geenRecht, tr, uk]);

  const actiefAnkerSleutel = actieveAgent
    ? `agent-sec:${agentSectie}`
    : gebied === 'integraties'
      ? `integraties:${intSub}`
      : gebied;

  const verwerkAnkerKeuze = useCallback(
    (doel: string) => {
      if (doel === 'actie:terug') {
        gaGebied('overzicht');
        return;
      }
      if (doel === 'actie:boven') {
        document.querySelector<HTMLElement>('[data-acs-systeem="1"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (doel === 'actie:ververs') {
        void naActie();
        return;
      }
      if (doel === 'agent-toegang' && actieveAgent) {
        openAgent(actieveAgent, 'staat', '/toegang');
        window.setTimeout(() => document.querySelector<HTMLElement>(`[data-atp-paneel="${actieveAgent}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
        return;
      }
      if (doel.startsWith('agent-sec:') && actieveAgent) {
        const sec = doel.slice('agent-sec:'.length) as AgentBeheerSectieId;
        if (GELDIGE_SECTIE_IDS.has(sec)) {
          openAgent(actieveAgent, sec);
        }
        return;
      }
      if (doel.startsWith('integraties:')) {
        const sub = doel.slice('integraties:'.length) as IntegratieSub;
        gaGebied('integraties', sub);
        return;
      }
      gaGebied(doel as HoofdGebied);
    },
    [actieveAgent, gaGebied, naActie, openAgent],
  );

  // Синхронізація зі спільним меню якорів («Положення якорів · Розташуйте як зручно» / MaquetteAnkerRail через anker-bron.ts).
  useEffect(() => {
    zetAgentAnkers({
      onderdelen: geenRecht
        ? []
        : navigatie.map((n) => ({
            tab: n.id,
            uk: n.uk,
            nl: n.nl,
            icoon: n.icoon,
          })),
      groepen: ankerGroepen,
      actief: actiefAnkerSleutel,
      ga: verwerkAnkerKeuze,
    });
  }, [actiefAnkerSleutel, ankerGroepen, geenRecht, navigatie, verwerkAnkerKeuze]);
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
      {isMaquette ? (
        <div className='acs-maquette-balk'>
          <span className={`acs-pil ${centraal?.ruimte === 'technisch' ? 'acs-pil-warn' : 'acs-pil-ok'}`}>
            {centraal?.ruimte === 'technisch' ? tr('Технічний контур', 'Technische ruimte') : tr('Приватний контур', 'Privéruimte')}
          </span>
          <div className='acs-kop-acties'>
            <button type='button' className='acs-knop acs-knop-klein' onClick={() => void naActie()} data-acs-ververs='1'>
              <RefreshCw size={14} aria-hidden='true' />
              <span>{tr('Оновити', 'Vernieuwen')}</span>
            </button>
            <AiStopKnop tr={tr} onDone={() => void naActie()} />
          </div>
        </div>
      ) : (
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
                  'Єдине середовище керування всіма підключеними агентами ШІ, їхніми дозволами, інструментами MCP, спільними знаннями про Mijn Ruimte, навичками, пам’яттю, взаємодією та контрольованою автоматизацією.',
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
      )}

      {/* Повноекранне керування одним вибраним агентом (усі 15 розділів перемикаються через «Положення якорів») */}
      {actieveAgent ? (
        <AgentDetailCentraal
          key={`${centraalSleutel()}:${actieveAgent}`}
          tr={tr}
          slug={actieveAgent}
          sectieProp={agentSectie}
          versie={versie}
          terug={() => { gaGebied('overzicht'); void laadCentraal(true); }}
          naarSectie={(doel) => gaGebied(doel as HoofdGebied)}
        />
      ) : null}

      {/* 1. Огляд і центральна панель усіх підтримуваних агентів */}
      {!actieveAgent && gebied === 'overzicht' ? (
        <>
          <div className='acs-stat-rij'>
            <button type='button' className='acs-stat-kaart' onClick={() => setAgentFilter('verbonden')} data-acs-stat='verbonden'>
              <strong>{(centraal?.agenten ?? []).filter((a) => standVanAgent(a).verbonden).length} / {centraal?.agenten?.length ?? 15}</strong>
              <span>{tr('Підключено агентів ШІ', 'Gekoppelde AI-agenten')}</span>
            </button>
            <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('mogelijkheden')} data-acs-stat='mogelijkheden'>
              <strong>{centraal?.mogelijkhedenTotaal ?? 0}</strong>
              <span>{tr('Реєстр можливостей', 'Mogelijkhedenregister')}</span>
            </button>
            <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('integraties', 'diensten')} data-acs-stat='diensten'>
              <strong>{(centraal?.diensten ?? []).filter((d) => d.verbonden).length} / {centraal?.diensten?.length ?? 13}</strong>
              <span>{tr('Активних служб простору', 'Actieve ruimtediensten')}</span>
            </button>
            {eigenaar ? (
              <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('beheer')} data-acs-stat='beheer'>
                <strong>ORCH</strong>
                <span>{tr('Адміністрування та ORCH', 'Beheer en ORCH')}</span>
              </button>
            ) : (
              <button type='button' className='acs-stat-kaart' onClick={() => gaGebied('samenwerking')} data-acs-stat='samenwerking'>
                <strong>{(centraal?.samenwerkingActief ?? 0) + (centraal?.automatiseringActief ?? 0)}</strong>
                <span>{tr('Сесій взаємодії та потоків', 'Samenwerking en stromen')}</span>
              </button>
            )}
          </div>

          {wachtTotaal > 0 ? (
            <section className='acs-kaart' data-acs-wacht={wachtTotaal}>
              <header className='acs-kaart-kop'>
                <div>
                  <h2><AlertTriangle size={18} aria-hidden='true' style={{ color: 'var(--warn)' }} />{tr(`Дії, що чекають вашого підтвердження (${wachtTotaal})`, `Acties die op uw bevestiging wachten (${wachtTotaal})`)}</h2>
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
                    'Кожен агент має ізольовану адресу з’єднувача MCP, власний набір дозволів, обмеження за службами та окремий журнал. Відкрийте будь-якого агента для повного керування за 15 розділами через меню якорів.',
                    'Elke agent heeft een geïsoleerd MCP-adres, eigen rechten, dienstgrenzen en een afzonderlijk logboek. Open een agent voor volledig beheer in 15 onderdelen via het ankermenu.',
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
                  id='acs-zoek-agent'
                  name='zoekAgent'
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
                  ['alle', tr(`Усі ${centraal?.agenten?.length ?? 15}`, `Alle ${centraal?.agenten?.length ?? 15}`)],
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
                const zichtbaarAantal = a.diagnose?.connectionGranted?.verbonden ? a.diagnose.effectiveVisibleToolsCount : null;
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
                        {zichtbaarAantal !== null && (
                          <span>{tr(`Видимих інструментів: ${zichtbaarAantal}`, `Zichtbare hulpmiddelen: ${zichtbaarAantal}`)}</span>
                        )}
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

      {/* 7. Інтеграції служб, пристроїв, розширення оглядача та зовнішніх MCP (підрозділи в групі 07—13 якорів) */}
      {!actieveAgent && gebied === 'integraties' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ruimte-4)' }}>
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
                naarExtensie={() => gaGebied('integraties', 'browser')}
              />
            </section>
          ) : null}

          {intSub === 'browser' || intSub === 'extensie' ? (
            <section className='acs-kaart'>
              <BrowserEnAgenten
                tr={tr}
                verenigd
                agents={priveAgents}
                techAgents={techAan ? techBrowsers : []}
                naActie={naActie}
                versie={versie}
                koppel={koppelParam}
                openSlot={openSlot}
              />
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
              <HubMatrix tr={tr} invoer={matrixData} ga={(doel) => gaGebied(doel === 'tokens' || doel === 'toegang' ? 'toegang' : 'integraties', doel === 'apparaten' || doel === 'browser' || doel === 'extern' ? (doel as IntegratieSub) : doel === 'extensie' ? 'browser' : undefined)} />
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
