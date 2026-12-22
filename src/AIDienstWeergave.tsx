import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Blocks,
  Bot,
  Cpu,
  FolderLock,
  Layers,
  LayoutDashboard,
  MessageSquare,
  PlugZap,
  Send,
  Server,
  Sparkles,
  Workflow,
  Wrench,
} from 'lucide-react';
import ProductEmptyState from './ProductLegeToestand';
import { canonicalNavigationUrl, routeLang, sharedRouteSnapshot, writeLocalTab } from './canoniek-navigatie';
import { RichtingBand } from './weergave/Weergave';

import { aiVerbindingenNaar } from '../shared/ai-agent-bord';
import { zichtbareV2Agenten } from './connector-v2/zichtbare-agenten';
import { MaquetteAnkerRail, MaquetteHeld, abonneerOpenLaag, type MaquetteAnkerItem, type MaquetteHeldStatistiek } from './maquette-kern';
import { useIsMaquette } from './thema/gebruikThema';
import { useVlag } from './functievlag-lezen';
import { useAgentAnkers } from './agenten/anker-bron';
import { AGENTEN_SYSTEEM_VLAG } from '../shared/agenten-systeem-model';
import { TELEGRAM_CENTRUM_VLAG } from '../shared/telegram-centrum-model';
import './agenten/agenten.css';
import './ai-werkruimte-maquette.css';
import './agenten/ai-ingangen-pictogrammen.css';

/** Werkgebied «ШІ для вас» (punt 13, 19.10.2026): startstaat uit echte feiten, chat, startvragen, alle hulpmiddelen. */
const AiWerkruimte = lazy(() => import('./AiWerkruimte'));
const AiEcosysteemPaneel = lazy(() => import('./ai-ecosysteem/AiEcosysteemPaneel'));
const AgentenCentraalSysteem = lazy(() => import('./agenten/centraal/AgentenCentraalSysteem'));
const TelegramCentrumPagina = lazy(() => import('./telegram-centrum/TelegramCentrumPagina'));

type Tr = (uk: string, nl: string) => string;
type Props = { tab: string; tr: Tr; userName: string; workspaceName: string; /** AI-02: alleen de eigenaar beheert de sleutelkluis (api.*); anderen gaan naar de hub. */ eigenaar?: boolean };
type AiWerkTab = 'workspace' | 'agents' | 'runs' | 'workflows' | 'telegram';

const AI_MODAAL_SELECTOR =
  "[data-mq-laag-open='1'], .venster-achter, .venster:not([hidden]), .modal-backdrop, dialog[open], [role='dialog'][aria-modal='true']";

const AI_HELD_TEKSTEN: Record<AiWerkTab, {
  boven: readonly [string, string];
  voor: readonly [string, string];
  cursief: readonly [string, string];
  beschrijving: readonly [string, string];
}> = {
  workspace: {
    boven: ['ПРОСТІР ШТУЧНОГО ІНТЕЛЕКТУ · AI.TARASEVYCH.COM', 'AI-RUIMTE · AI.TARASEVYCH.COM'],
    voor: ['Робоча бесіда та', 'Werkgesprek en'],
    cursief: ['живі інструменти.', 'levende hulpmiddelen.'],
    beschrijving: [
      'Ваш особистий помічник на власному сервері: ставте запитання у бесіді, обирайте готові підказки, додавайте спільний контекст між завданнями та керуйте дозволеними службами.',
      'Uw persoonlijke assistent op uw eigen server: stel vragen in het gesprek, kies kant-en-klare startvragen, stuur gedeelde werkcontext mee en bedien vrijgegeven diensten.',
    ],
  },
  agents: {
    boven: ['АГЕНТНІ ПРОСТОРИ · AI.TARASEVYCH.COM', 'AGENTWERKRUIMTES · AI.TARASEVYCH.COM'],
    voor: ['Ізольовані межі для', 'Geïsoleerde grenzen voor'],
    cursief: ['кожного агента.', 'elke agent.'],
    beschrijving: [
      'Визначайте окремі середовища комп’ютера, оглядача чи сервера з чітким переліком дозволених файлів і служб та приєднуйте потрібних помічників у межах вашого простору.',
      'Bepaal afzonderlijke omgevingen voor computer, browser of server met strikte grenzen voor bestanden en diensten, en koppel uw assistenten veilig binnen uw ruimte.',
    ],
  },
  runs: {
    boven: ['ПРОЦЕСИ ТА СПІВПРАЦЯ · AI.TARASEVYCH.COM', 'PROCESSEN EN SAMENWERKING · AI.TARASEVYCH.COM'],
    voor: ['Спільний контекст і', 'Gedeelde context en'],
    cursief: ['передача завдань.', 'taakoverdracht.'],
    beschrijving: [
      'Зберігайте напрацьовані відомості між окремими завданнями й координуйте послідовну передачу роботи від одного агента до іншого без втрати змісту.',
      'Bewaar opgebouwde inzichten tussen afzonderlijke taken en stem de overdracht van werk tussen agenten nauwkeurig af zonder contextverlies.',
    ],
  },
  workflows: {
    boven: ['СЦЕНАРІЇ ТА САМОСТІЙНІСТЬ · AI.TARASEVYCH.COM', 'WERKSTROMEN EN ZELFBEHEER · AI.TARASEVYCH.COM'],
    voor: ['Власні сценарії та', 'Eigen werkstromen en'],
    cursief: ['відкрита основа.', 'open fundament.'],
    beschrijving: [
      'Налаштовуйте швидкі наскрізні потоки дій між службами вашого облікового запису та керуйте пакетом для незалежного розгортання на власному обладнанні.',
      'Richt doorlopende werkstromen in tussen de diensten van uw account en beheer het open pakket voor zelfstandige plaatsing op eigen apparatuur.',
    ],
  },
  telegram: {
    boven: ['ТЕЛЕГРАМ-ЦЕНТР · AI.TARASEVYCH.COM', 'TELEGRAM-CENTRUM · AI.TARASEVYCH.COM'],
    voor: ['Канали, ідеї та', 'Kanalen, ideeën en'],
    cursief: ['автономний ШІ-бот.', 'autonome AI-bot.'],
    beschrijving: [
      'Підключайте ботів (24/7 серверне шифрування), канали й гілки, синхронізуйте ідеї, чеклисти та 20 пунктів аудиту, запускайте ШІ з конекторами й радар новин.',
      'Koppel bots (24/7 serverversleuteling), kanalen en topics, synchroniseer ideeën, checklists en 20 auditpunten, draai de AI-bot en volg nieuws.',
    ],
  },
};

// An empty screen has to say what the next step is. Both routes go through the
// existing canonical navigation: an in-app hop on the technical host, a real
// navigation on the production subdomains.
export const openIntegrations = () => {
  const lang = routeLang();
  location.assign(canonicalNavigationUrl('api', 'verbindingen', lang));
};
/** G2: «Відкрити сховище ключів» moet naar de kluis (api.*\/vault), niet naar de koppelingen. Optioneel met ?doel=... voorgeselecteerd. */
export const openVault = (doel?: unknown) => {
  const lang = routeLang();
  const basis = canonicalNavigationUrl('api', 'vault', lang);
  const q = typeof doel === 'string' && /^[a-z0-9-]+$/.test(doel)
    ? `${basis.includes('?') ? '&' : '?'}doel=${encodeURIComponent(doel)}`
    : '';
  location.assign(`${basis}${q}`);
};

/** Adres van de hub «Підключення ШІ» (mcp.*\/agents) met tabblad. */
export const hubUrl = (hubTab: string) => `${canonicalNavigationUrl('mcp', 'agents', routeLang()).replace(/#.*$/, '')}#${hubTab}`;

/**
 * ai.*\/verbindingen («Підключення ШІ», 19.10.2026): alles over AI-toegang staat nu op ÉÉN plek, de hub op mcp.*\/agents. Dit adres
 * blijft werken en leidt erheen: #bord (standaard) → #ai, #connectors → #connectors, #tech → #technisch. De componenten van de
 * vroegere hub (VerbindingenHub, AgentBord, ConnectorsTab, TechVerbindingen) leven daar verder.
 */
function NaarHub({ tr }: { tr: Tr }) {
  const doel = hubUrl(aiVerbindingenNaar(typeof location !== 'undefined' ? location.hash : ''));
  useEffect(() => { location.replace(doel); }, [doel]);
  return <p className='ai-naar-hub' data-naar-hub={doel}><a href={doel}>{tr('Підключення ШІ тепер в одному місці — відкрити', 'AI-koppelingen staan nu op één plek — openen')}</a></p>;
}

/** Volwaardige schermen voor agents / runs / workflows binnen het open AI-ecosysteem (11.11.2026). */
function AiOnderdeel({ tab, tr }: { tab: 'agents' | 'runs' | 'workflows'; tr: Tr }) {
  const uk = routeLang() !== 'nl';
  const band = <div className='ai-richting'><RichtingBand richting='ai' uk={uk} /></div>;
  return (
    <>
      {band}
      {/* BREEDTE-002: op «Агенти» staat de catalogus van AI-kaarten (AgentCatalogus) in het paneel hieronder — geen aparte rij «Підключити». */}
      <Suspense fallback={null}>
        <AiEcosysteemPaneel modus={tab} tr={tr} band={null} hubUrl={hubUrl} />
      </Suspense>
    </>
  );
}

/**
 * «Ключа моделі ще немає»: dezelfde lege staat als voorheen, met de volgende stap per rol (AI-02). De eigenaar beheert de
 * kluis op api.*; iedere andere mens koppelt zijn eigen AI (Claude, Grok…) via een connector in de hub. Het werkgebied
 * gebruikt dit blok ook binnen de chat, zodat er nergens twee verschillende antwoorden op dezelfde vraag staan.
 */
function GeenSleutel({ tr, eigenaar, ingebed = false }: { tr: Tr; eigenaar: boolean; ingebed?: boolean }) {
  const titel = ingebed
    ? tr('Підключіть ключ моделі для відповідей чату', 'Koppel een modelsleutel voor antwoorden in de chat')
    : tr('ШІ для вас', 'AI voor u');
  const niveau: 'h1' | 'h2' = ingebed ? 'h2' : 'h1';
  return eigenaar ? <ProductEmptyState
    icon={Bot}
    headingLevel={niveau}
    title={titel}
    description={tr(
      'Додайте свій ключ Anthropic у сховищі секретів (API → Сховище секретів), і тут одразу запрацює чат, який керує вашими підключеними інструментами та пристроями.',
      'Voeg uw eigen Anthropic-sleutel toe in de geheimenkluis (API → Geheimenkluis); dan werkt hier direct de chat die uw gekoppelde hulpmiddelen en apparaten bedient.',
    )}
    actionLabel={tr('Відкрити сховище', 'Kluis openen')}
    onAction={openVault}
  /> : <ProductEmptyState
    icon={Bot}
    headingLevel={niveau}
    title={titel}
    description={tr(
      'Чат на сайті потребує ключа Anthropic, який додає власник сервера. Щоб ШІ (Claude, ChatGPT, Grok…) працював із вашими даними вже зараз, підключіть його через з’єднувач у розділі «Підключення ШІ».',
      'De chat op de site heeft een Anthropic-sleutel nodig die de eigenaar van de server toevoegt. Om een AI (Claude, ChatGPT, Grok…) nu al met uw gegevens te laten werken, koppelt u hem via een connector in «AI-koppelingen».',
    )}
    actionLabel={tr('Підключити ШІ', 'AI koppelen')}
    onAction={() => location.assign(hubUrl('connectors'))}
  />;
}

function AIServiceInhoud({
  tab,
  tr,
  eigenaar,
  agentenSysteemAan,
  telegramCentrumAan,
}: {
  tab: string;
  tr: Tr;
  eigenaar?: boolean;
  agentenSysteemAan?: boolean;
  telegramCentrumAan?: boolean;
}) {
  const isMaquette = useIsMaquette();
  const koppelScheiding = useVlag('koppel-scheiding-v1', false);
  const agentAnkers = useAgentAnkers();
  const centraalActief = tab === 'agents' && Boolean(agentenSysteemAan);
  const toonAnkerRail = isMaquette || centraalActief;
  const [laagOpen, setLaagOpen] = useState(false);
  const [werkWeergave, setWerkWeergave] = useState<'werk' | 'middelen'>('werk');
  const [onderdeelAnker, setOnderdeelAnker] = useState<string>('');
  const lang: 'uk' | 'nl' = routeLang() === 'nl' ? 'nl' : 'uk';
  const uk = lang !== 'nl';
  const isOnderdeel = tab === 'agents' || tab === 'runs' || tab === 'workflows';
  const actieveTab: AiWerkTab = tab === 'telegram' ? 'telegram' : isOnderdeel ? tab : 'workspace';

  const gaNaarAiTab = useCallback((doel: string) => {
    const huidigeTaal = routeLang();
    if (doel === 'verbindingen') {
      location.assign(hubUrl('ai'));
      return;
    }
    if (sharedRouteSnapshot().service === 'ai') {
      writeLocalTab('ai', doel, huidigeTaal);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }
    location.assign(canonicalNavigationUrl('ai', doel, huidigeTaal));
  }, []);

  const stuurWerkWeergave = useCallback(
    (modus: 'werk' | 'middelen') => {
      setWerkWeergave(modus);
      if (actieveTab !== 'workspace') {
        gaNaarAiTab('workspace');
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent('tsv:ai-werk-weergave', { detail: modus }));
        }, 60);
        return;
      }
      window.dispatchEvent(new CustomEvent('tsv:ai-werk-weergave', { detail: modus }));
      document.querySelector<HTMLElement>('.aiw')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [actieveTab, gaNaarAiTab],
  );

  const springNaarSectie = useCallback((ankerId: string, selector: string) => {
    setOnderdeelAnker(ankerId);
    const el = document.querySelector<HTMLElement>(selector);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    setOnderdeelAnker('');
  }, [actieveTab]);

  useEffect(() => {
    const bijStand = (event: Event) => {
      const detail = (event as CustomEvent<'werk' | 'middelen'>).detail;
      if (detail === 'werk' || detail === 'middelen') {
        setWerkWeergave(detail);
      }
    };
    window.addEventListener('tsv:ai-werk-stand', bijStand);
    return () => window.removeEventListener('tsv:ai-werk-stand', bijStand);
  }, []);

  useEffect(() => {
    if (!toonAnkerRail || typeof document === 'undefined') {
      setLaagOpen(false);
      return;
    }
    return abonneerOpenLaag(AI_MODAAL_SELECTOR, setLaagOpen, {
      wortel: 'documentElement',
      attributeFilter: ['open', 'hidden', 'class', 'aria-modal', 'data-mq-laag-open'],
    });
  }, [toonAnkerRail, tab]);

  const statistieken = useMemo<ReadonlyArray<MaquetteHeldStatistiek>>(
    () => [
      { waarde: zichtbareV2Agenten().length, label: tr('Зовнішніх агентів', 'Externe agenten') },
      { waarde: 4, label: tr('Робочі розділи', 'Werkonderdelen') },
      { waarde: eigenaar === true ? tr('Власник', 'Eigenaar') : tr('Учасник', 'Deelnemer'), label: tr('Рівень доступу', 'Toegangsniveau') },
      { waarde: tr('Ізольовано', 'Geïsoleerd'), label: tr('Межі простору', 'Ruimtegrenzen') },
    ],
    [eigenaar, tr],
  );

  const ankerItems = useMemo<ReadonlyArray<MaquetteAnkerItem>>(() => {
    if (actieveTab === 'agents') {
      return [
        {
          id: 'agents',
          label: tr('Агенти та простори', 'Agenten en werkruimtes'),
          icoon: Cpu,
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          badge: zichtbareV2Agenten().length,
          actiefBij: ['agents-ingangen', 'agents-ruimtes'],
          kinderen: [
            {
              id: 'agents-ingangen',
              label: tr('Каталог ШІ', 'AI-catalogus'),
              icoon: PlugZap,
              onActie: () => springNaarSectie('agents-ingangen', "[data-agent-catalogus='1']"),
            },
            {
              id: 'agents-ruimtes',
              label: tr('Розширені налаштування', 'Geavanceerd'),
              icoon: FolderLock,
              onActie: () => {
                // Ізольовані простори згорнуто в «Розширені налаштування» — перехід із меню розгортає блок.
                document.querySelector<HTMLDetailsElement>("[data-aie-uitgebreid='1']")?.setAttribute('open', '');
                springNaarSectie('agents-ruimtes', "[data-aie-uitgebreid='1']");
              },
            },
          ],
        },
        { id: 'workspace', label: tr('Робоча область', 'Werkgebied'), icoon: LayoutDashboard },
        { id: 'runs', label: tr('Процеси', 'Processen'), icoon: ArrowRightLeft },
        { id: 'workflows', label: tr('Сценарії', 'Werkstromen'), icoon: Workflow },
        { id: 'verbindingen', label: tr('Підключення ШІ', 'AI-koppelingen'), icoon: PlugZap },
      ];
    }

    if (actieveTab === 'runs') {
      return [
        {
          id: 'runs',
          label: tr('Процеси та контекст', 'Processen en context'),
          icoon: ArrowRightLeft,
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          actiefBij: ['runs-context', 'runs-overdracht'],
          kinderen: [
            {
              id: 'runs-context',
              label: tr('Спільний контекст', 'Gedeelde werkcontext'),
              icoon: Layers,
              onActie: () => springNaarSectie('runs-context', "[data-aie-context-sectie='1']"),
            },
            {
              id: 'runs-overdracht',
              label: tr('Передача завдань', 'Taakoverdracht'),
              icoon: ArrowRightLeft,
              onActie: () => springNaarSectie('runs-overdracht', "[data-aie-overdrachten-sectie='1']"),
            },
          ],
        },
        { id: 'workspace', label: tr('Робоча область', 'Werkgebied'), icoon: LayoutDashboard },
        { id: 'agents', label: tr('Агенти', 'Agenten'), icoon: Cpu, badge: zichtbareV2Agenten().length },
        { id: 'workflows', label: tr('Сценарії', 'Werkstromen'), icoon: Workflow },
        { id: 'verbindingen', label: tr('Підключення ШІ', 'AI-koppelingen'), icoon: PlugZap },
      ];
    }

    if (actieveTab === 'workflows') {
      return [
        {
          id: 'workflows',
          label: tr('Сценарії та основа', 'Werkstromen en basis'),
          icoon: Workflow,
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          actiefBij: ['workflows-uitbreiding', 'workflows-zelfhost'],
          kinderen: [
            {
              id: 'workflows-uitbreiding',
              label: tr('Розширення простору', 'Ruimte-uitbreidingen'),
              icoon: Blocks,
              onActie: () => springNaarSectie('workflows-uitbreiding', "[data-aie-uitbreidingen-sectie='1']"),
            },
            {
              id: 'workflows-zelfhost',
              label: tr('Власне обладнання', 'Eigen apparatuur'),
              icoon: Server,
              onActie: () => springNaarSectie('workflows-zelfhost', "[data-aie-zelf-host-sectie='1']"),
            },
          ],
        },
        { id: 'workspace', label: tr('Робоча область', 'Werkgebied'), icoon: LayoutDashboard },
        { id: 'agents', label: tr('Агенти', 'Agenten'), icoon: Cpu, badge: zichtbareV2Agenten().length },
        { id: 'runs', label: tr('Процеси', 'Processen'), icoon: ArrowRightLeft },
        { id: 'verbindingen', label: tr('Підключення ШІ', 'AI-koppelingen'), icoon: PlugZap },
      ];
    }

    return [
      {
        id: 'ai-voor-u',
        label: tr('ШІ для вас', 'AI voor u'),
        icoon: Sparkles,
        soort: 'groep',
        openStandaard: true,
        kiesbaar: false,
        actiefBij: ['werk-werk', 'werk-middelen'],
        kinderen: [
          {
            id: 'werk-werk',
            label: tr('Робота', 'Werken'),
            icoon: MessageSquare,
            onActie: () => stuurWerkWeergave('werk'),
          },
          {
            id: 'werk-middelen',
            label: tr('Усі інструменти', 'Alle hulpmiddelen'),
            icoon: Wrench,
            onActie: () => stuurWerkWeergave('middelen'),
          },
        ],
      },
      {
        id: 'workspace',
        label: tr('Робоча область', 'Werkgebied'),
        icoon: LayoutDashboard,
        onActie: () => stuurWerkWeergave('werk'),
      },
      { id: 'agents', label: tr('Агенти', 'Agenten'), icoon: Cpu, badge: zichtbareV2Agenten().length },
      { id: 'runs', label: tr('Процеси', 'Processen'), icoon: ArrowRightLeft },
      { id: 'workflows', label: tr('Сценарії', 'Werkstromen'), icoon: Workflow },
      ...(telegramCentrumAan ? [{ id: 'telegram', label: tr('Телеграм-центр', 'Telegram-centrum'), icoon: Send }] : []),
      { id: 'verbindingen', label: tr('Підключення ШІ', 'AI-koppelingen'), icoon: PlugZap },
    ];
  }, [actieveTab, springNaarSectie, stuurWerkWeergave, telegramCentrumAan, tr]);

  const actiefAnker =
    actieveTab === 'workspace'
      ? (werkWeergave === 'middelen' ? 'werk-middelen' : 'werk-werk')
      : (onderdeelAnker || actieveTab);

  const kiesAiAnker = useCallback(
    (id: string) => {
      if (id.startsWith('ag-tab-')) {
        agentAnkers.ga?.(id.slice('ag-tab-'.length));
        return;
      }
      gaNaarAiTab(id);
    },
    [agentAnkers, gaNaarAiTab],
  );

  const railItems = centraalActief ? (agentAnkers.groepen ?? []) : ankerItems;
  const railActief = centraalActief
    ? (agentAnkers.actief ? `ag-tab-${agentAnkers.actief}` : '')
    : actiefAnker;

  if (!isMaquette) {
    if (centraalActief) {
      return (
        <div className='ai-centraal-schil mq-schil' data-mq-dienst='ai' data-ai-tab='agents'>
          {!laagOpen && railItems.length > 0 ? (
            <MaquetteAnkerRail
              lang={lang}
              opslagSleutel='ai-anker'
              titel={tr('На цій сторінці', 'Op deze pagina')}
              ondertitel={tr('Перетягніть до зручного краю', 'Sleep naar een gewenste rand')}
              items={railItems}
              actief={railActief}
              onKies={kiesAiAnker}
            />
          ) : null}
          <Suspense fallback={null}>
            <AgentenCentraalSysteem tr={tr} eigenaarProp={eigenaar} />
          </Suspense>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'flex-end', marginTop: '12px', fontSize: '0.86rem' }}>
            <a href={canonicalNavigationUrl('mcp', 'agents', lang)}>{tr('Перейти до ШІ-мосту та MCP', 'Naar AI-brug en MCP')}</a>
            {koppelScheiding ? <a href={canonicalNavigationUrl('hub', 'integrations', lang)}>{tr('Усі підключення в хабі', 'Alle koppelingen in de hub')}</a> : null}
          </div>
        </div>
      );
    }
    if (tab === 'agents' || tab === 'runs' || tab === 'workflows') return <AiOnderdeel tab={tab} tr={tr} />;
    if (tab === 'telegram') {
      return (
        <Suspense fallback={null}>
          <TelegramCentrumPagina tr={tr} />
        </Suspense>
      );
    }
    // Etap 3: altijd zichtbaar in welke richting deze dienst werkt (site → AI), met een verwijzing naar de brug AI → site.
    const band = <div className='ai-richting'><RichtingBand richting='ai' uk={uk} /></div>;
    return (
      <Suspense fallback={<>{band}</>}>
        <AiWerkruimte tr={tr} eigenaar={eigenaar === true} band={band} geenSleutel={<GeenSleutel tr={tr} eigenaar={eigenaar === true} />} geenSleutelIngebed={<GeenSleutel tr={tr} eigenaar={eigenaar === true} ingebed />} />
      </Suspense>
    );
  }

  const held = centraalActief
    ? {
        boven: ['ЦЕНТРАЛЬНА СИСТЕМА АГЕНТІВ ШІ · AI.TARASEVYCH.COM', 'CENTRAAL AI-AGENTENSYSTEEM · AI.TARASEVYCH.COM'] as const,
        voor: ['Керування агентами,', 'Beheer van agenten,'] as const,
        cursief: ['можливостями та службами.', 'mogelijkheden en diensten.'] as const,
        beschrijving: [
          'Єдине середовище керування всіма підключеними агентами ШІ, їхніми дозволами, інструментами MCP, знаннями про Mijn Ruimte, навичками, пам’яттю, взаємодією та контрольованою автоматизацією.',
          'Centrale werkomgeving voor het beheren van alle gekoppelde AI-agenten, hun rechten, MCP-hulpmiddelen, kennis over Mijn Ruimte, vaardigheden, geheugen, samenwerking en gecontroleerde automatisering.',
        ] as const,
      }
    : AI_HELD_TEKSTEN[actieveTab];
  const primair =
    actieveTab === 'workspace'
      ? { label: tr('Агенти та простори', 'Agenten en werkruimtes'), onClick: () => gaNaarAiTab('agents') }
      : { label: tr('До робочої бесіди', 'Naar het werkgesprek'), onClick: () => gaNaarAiTab('workspace') };
  const secundair =
    actieveTab === 'agents'
      ? { label: tr('Процеси та передачі', 'Processen en overdracht'), onClick: () => gaNaarAiTab('runs') }
      : actieveTab === 'runs'
        ? { label: tr('Сценарії та випуск', 'Werkstromen en uitrol'), onClick: () => gaNaarAiTab('workflows') }
        : { label: koppelScheiding ? tr('Усі підключення', 'Alle koppelingen') : tr('Осередок підключень', 'Koppelcentrum'), onClick: () => location.assign(koppelScheiding ? canonicalNavigationUrl('hub', 'integrations', lang) : hubUrl('ai')) };

  const band = <div className='ai-richting'><RichtingBand richting='ai' uk={uk} /></div>;

  return (
    <div className='mq-schil ai-maquette-wikkel' data-mq-dienst='ai' data-ai-tab={actieveTab}>
      <MaquetteHeld
        key={`ai-held-${actieveTab}`}
        id='ai-maquette-held'
        dienst='ai'
        lang={lang}
        modus={actieveTab === 'workspace' ? 'compact' : 'volledig'}
        opslagSleutel={`ai-${actieveTab}`}
        bovenregel={tr(held.boven[0], held.boven[1])}
        titelVoor={tr(held.voor[0], held.voor[1])}
        titelCursief={held.cursief ? tr(held.cursief[0], held.cursief[1]) : ''}
        beschrijving={tr(held.beschrijving[0], held.beschrijving[1])}
        statistieken={statistieken}
        primair={primair}
        secundair={secundair}
      />
      {!laagOpen && railItems.length > 0 ? (
        <MaquetteAnkerRail
          lang={lang}
          opslagSleutel='ai-anker'
          titel={centraalActief ? tr('На цій сторінці', 'Op deze pagina') : tr('Навігація', 'Navigatie')}
          ondertitel={tr('Перетягніть до зручного краю', 'Sleep naar een gewenste rand')}
          items={railItems}
          actief={railActief}
          onKies={kiesAiAnker}
        />
      ) : null}
      <div className='ai-maquette-inhoud'>
        {centraalActief ? (
          <>
            <Suspense fallback={null}>
              <AgentenCentraalSysteem tr={tr} eigenaarProp={eigenaar} />
            </Suspense>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'flex-end', marginTop: '12px', fontSize: '0.86rem' }}>
              <a href={canonicalNavigationUrl('mcp', 'agents', lang)}>{tr('Перейти до ШІ-мосту та MCP', 'Naar AI-brug en MCP')}</a>
              {koppelScheiding ? <a href={canonicalNavigationUrl('hub', 'integrations', lang)}>{tr('Усі підключення в хабі', 'Alle koppelingen in de hub')}</a> : null}
            </div>
          </>
        ) : tab === 'telegram' ? (
          <Suspense fallback={null}>
            <TelegramCentrumPagina tr={tr} />
          </Suspense>
        ) : isOnderdeel ? (
          <AiOnderdeel tab={tab} tr={tr} />
        ) : (
          <Suspense fallback={<>{band}</>}>
            <AiWerkruimte tr={tr} eigenaar={eigenaar === true} band={band} geenSleutel={<GeenSleutel tr={tr} eigenaar={eigenaar === true} />} geenSleutelIngebed={<GeenSleutel tr={tr} eigenaar={eigenaar === true} ingebed />} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export default function AIServiceView({ tab, tr, eigenaar }: Props) {
  const agentenSysteemAan = useVlag(AGENTEN_SYSTEEM_VLAG, false);
  const telegramCentrumAan = useVlag(TELEGRAM_CENTRUM_VLAG, false);
  if (tab === 'verbindingen') return <NaarHub tr={tr} />;
  return <AIServiceInhoud tab={tab} tr={tr} eigenaar={eigenaar} agentenSysteemAan={agentenSysteemAan} telegramCentrumAan={telegramCentrumAan} />;
}
