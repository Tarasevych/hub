// Модульні та інтеграційні випробування EENHEID-003:
//   1. Передача особи агента (`agentSlug = 'antigravity'`) крізь `callSite` для `TOEGESTANE_ROUTES` (`POST /api/owner/uitrol/github/ophalen`) без послаблення `NAMENS_ROUTES`.
//   2. Прив’язка дозволу `agentGrant`, підпису `Google Antigravity · GitHub (...)`, метаданих `mcpAgentSlug` / `mcpAgentNaam` / `delegatieNiveau` у `pakket_meta`, двомовних сповіщень та блоку `liveBegeleiding` у `voorstelStatus`.
//   3. Повна двомовна (`uk` / `nl`) локалізація всіх 5 інструментів `UITROL_TOOLS` і `lokaliseerZichtbareToolVoorDossier` без жодного англійського заголовка чи опису та без порушень `movnyi-zakon`.
//   4. П’ятикроковий «Провідник готовності агента» у `AgentDetailCentraal.tsx`, смуга активних перешкод у `ConnectorsTab.tsx` та розгортаний довідник «Навички й модулі розширення» у `VaardighedenBeheer.tsx`.
//   5. Розпізнавання марки ШІ-агента (`antigravity` → `Google Antigravity`) у картках оновлень та черзі схвалення виключно через єдиний реєстр `src/merk` (`REESTR-LOGO-001`).

import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { closePool, getPool } from '../../server/platform/pg';
import { checker } from './hulp/nep-google';
import { taalFouten } from './hulp/taalcontrole';
import { manifestVoor } from '../bouwstenen/uitrol/manifest-voorbeeld';
import {
  callSite,
  gedelegeerdeSessie,
  zetSiteAanroeper,
} from '../../backend/site-aanroep';
import { metNamens } from '../../backend/mcp-namens';
import {
  haalGithubReleaseOp,
  setUitrolGithubOntvangenDeps,
  volledigeAgentNaam,
} from '../../backend/uitrol-github-ontvangen';
import {
  UITROL_TOOLS,
  voorstelStatus,
} from '../../backend/uitrol-goedkeuring';
import { lijstStroom } from '../../backend/meldingen-ecosysteem';
import { alsGebruiker } from '../../backend/ai-toestemmingen';
import { lokaliseerZichtbareToolVoorDossier } from '../../backend/agenten-systeem';
import * as v2 from '../../backend/connector-v2';
import { V2_OPTIES } from '../../shared/connector-v2/catalogus';
import {
  ANTIGRAVITY_MAX_NAAM,
  ANTIGRAVITY_NAAM_RE,
  antigravityKorteNaam,
  ontleed,
  toolNaam,
} from '../../shared/connector-v2/namen';
import { ANTIGRAVITY_MAX_EXTERNE_NAAM, externeToolNaam } from '../../shared/mcp-klant-model';
import { isTweetalig, vertaalHulpmiddel, vertaalSchema } from '../../shared/hulpmiddel-teksten';
import { taalwetOvertreding } from '../../shared/vaardigheden-ecosysteem';
import { maakBlokkade, type AgentToegangDiagnose } from '../../shared/ai-toegang-diagnose';
import {
  bepaalAgentMerk,
  bepaalBronMerk,
  bouwServerReleaseItems,
  herkenUitrolAgent,
} from '../../src/uitrol/recent-v3/uitrol-recent-v3-adapter';
import { renderMerkBadgeHtml } from '../../src/uitrol/recent-v3/uitrol-recent-v3-merk';
import Goedkeuring from '../../src/uitrol/Goedkeuring';
import type { Overzicht } from '../../src/uitrol/typen';
import { AgentInstellingen, type AgentStand } from '../../src/connector-v2/ConnectorsTab';
import VaardighedenBeheer from '../../src/agenten/VaardighedenBeheer';
import { AGENT_KLANT_PROFIELEN } from '../../shared/agenten-systeem-model';
import { geheugenStroomRoutes, maakGeheugenInGeheugenOpslag } from '../../backend/geheugen-stroom';
import { geheugenTakenRoutes, maakTakenInGeheugenOpslag } from '../../backend/geheugen-taken';
import { aiEcosysteemRoutes } from '../../backend/ai-ecosysteem';
import { recept } from '../../src/agenten/verbind-recepten';

const sha256Hex = (b: Buffer) => createHash('sha256').update(b).digest('hex');

function maakTestUitrolArchief(tmpDir: string, versie: string) {
  const werk = path.join(tmpDir, `pkg-${versie}-${randomBytes(4).toString('hex')}`);
  const top = path.join(werk, `mijn-ruimte-${versie}`);
  const commit = 'c'.repeat(40);
  const bestanden: Record<string, string | Buffer> = {
    'UITROL-VERSIE': `${versie}\n`,
    AUTEUR: 'Павло Тарасевич\n',
    AGENT: 'antigravity\n',
    SAMENVATTING: 'Випуск EENHEID-003: провідник готовності, локалізація та живий супровід\n',
    'BRON-COMMIT': `${commit}\n`,
    'package.json': JSON.stringify({ name: 'mijn-ruimte-test', scripts: { build: 'vite build' } }),
    'package-lock.json': '{}',
    'index.html': '<html></html>',
    'vite.config.ts': 'export default {}',
    'server/migreer.ts': '// випробування',
    'scripts/bouw-server.mjs': '// випробування',
    'backend/index.ts': '// випробування',
    'deploy/installeer-app.sh': '#!/bin/bash\necho ok\n',
    'UITROL-MANIFEST.json': manifestVoor(versie, {
      deelnemers: [
        { soort: 'mens', naam: 'Павло Тарасевич', rollen: ['auteur', 'controle'] },
        {
          soort: 'ai',
          naam: 'antigravity',
          platform: 'Google Antigravity',
          tool: 'CLI',
          model: { id: 'gemini-3-pro', versie: '2026', bron: 'omgeving' },
          rollen: ['ontwikkeling', 'testen', 'verpakken'],
        },
      ],
    }),
    'ONTWIKKELARCHIEF.json': JSON.stringify({
      schema: 1,
      taakId: 'EENHEID-003',
      repo: 'Tarasevych/hub',
      tak: `fix/eenheid-003-${versie}`,
      commit,
      pad: 'orchestratie/ontwikkelarchieven/EENHEID-003.json',
      sha256: 'd'.repeat(64),
      url: `https://github.com/Tarasevych/hub/blob/${commit}/orchestratie/ontwikkelarchieven/EENHEID-003.json`,
      release: `https://github.com/Tarasevych/hub/releases/tag/${versie}`,
      pakket: `mijn-ruimte-${versie}.tar.gz`,
    }),
  };
  for (const mf of readdirSync('migrations')) {
    if (/^\d{4}_[a-z0-9_]+\.sql$/.test(mf)) bestanden[`migrations/${mf}`] = '-- випробування\n';
  }
  for (const [rel, inh] of Object.entries(bestanden)) {
    const vol = path.join(top, rel);
    mkdirSync(path.dirname(vol), { recursive: true });
    writeFileSync(vol, inh);
    if (rel.endsWith('.sh')) chmodSync(vol, 0o755);
  }
  const tarPad = path.join(tmpDir, `mijn-ruimte-${versie}.tar.gz`);
  execFileSync('tar', ['-czf', tarPad, '-C', werk, `mijn-ruimte-${versie}`]);
  const buf = readFileSync(tarPad);
  return { pad: tarPad, buf, sha256: sha256Hex(buf), bytes: buf.length, commit };
}

function maakTestDiagnose(blokkades: AgentToegangDiagnose['blokkades']): AgentToegangDiagnose {
  return {
    slug: 'antigravity',
    eigenaar: true,
    techV2Active: true,
    profileSessionActive: true,
    profileSessionPaused: false,
    profileSessionEnd: Date.now() + 3600_000,
    profileSessionMode: 'tot-site-uitloggen',
    aiServiceState: 'eigen',
    ruimteKeuzeGemaakt: true,
    aiSessionDelegationActive: false,
    aiSessionDelegationScope: 'geen',
    aiSessionDelegationTermijn: null,
    aiSessionDelegationEnd: null,
    aiPolicyState: 'agent-onbekend',
    aiPolicyAgentId: null,
    aiPolicyBlockedCount: 4,
    githubConnectedPrive: true,
    githubConnectedTechnisch: true,
    githubBlockedCount: 0,
    siteSwitchBlockedCount: 0,
    toolModeBlockedCount: 0,
    connectionGranted: {
      verbonden: true,
      grantId: 'grant-ag-1',
      kanten: ['gebruiker', 'beheer'],
      totaal: 18,
      gebruiker: 10,
      beheer: 8,
    },
    pendingExpansion: {
      wacht: true,
      toegevoegdAantal: 3,
      kanten: ['gebruiker', 'beheer'],
    },
    effectiveTechnicalAccess: false,
    effectiveVisibleToolsCount: 6,
    effectiveGebruikerVisibleCount: 6,
    effectiveBeheerVisibleCount: 0,
    denialCode: 'AI_NIET_TOEGESTAAN',
    blokkades,
    nextAction: blokkades[0]
      ? {
          actie: blokkades[0].actie,
          label: blokkades[0].actieLabel,
          uitleg: blokkades[0].uitleg,
          url: blokkades[0].url,
        }
      : null,
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('eenheid-003-gereedheid-taal-begeleiding');
  const root = process.cwd();

  // ================================================================ 1. Блок В.1: передача agentSlug крізь callSite без послаблення NAMENS_ROUTES
  let ontvangenNamens: { namensId?: string; agent: string } | undefined;
  zetSiteAanroeper(async (_userId, _service, _route, _body, namens) => {
    ontvangenNamens = namens;
    const nepEvent = {};
    // Перевіряємо, що без namensId це лише ідентифікація агента, а не namens-сесія
    return { status: 200, data: { ok: true, heeftEvent: Boolean(nepEvent), agent: namens?.agent ?? null, namensId: namens?.namensId ?? '' } };
  });
  try {
    const antwMetAgent = await metNamens(
      { soort: 'mcp-koppeling', id: 'tok-ag-1', agent: 'antigravity', ruimte: 'technisch' },
      () => callSite('usr-owner-1', 'admin', 'POST /api/owner/uitrol/github/ophalen', { repo: 'Tarasevych/hub', tag: '20270101-151500' }),
    );
    check(
      '1.1: callSite передає agent="antigravity" із порожнім namensId для TOEGESTANE_ROUTES (POST /api/owner/uitrol/github/ophalen)',
      antwMetAgent.status === 200 &&
        ontvangenNamens?.agent === 'antigravity' &&
        ontvangenNamens?.namensId === '',
      JSON.stringify(ontvangenNamens),
    );

    ontvangenNamens = undefined;
    const antwZonderAgent = await callSite('usr-owner-1', 'admin', 'POST /api/owner/uitrol/github/ophalen', {});
    check(
      '1.2: callSite без активного контексту MCP не вигадує агента (namens === undefined)',
      antwZonderAgent.status === 200 && ontvangenNamens === undefined,
    );

    const namensRouteFout = await metNamens(
      { soort: 'mcp-koppeling', id: 'tok-ag-1', agent: 'antigravity', ruimte: 'technisch' },
      () => callSite('usr-owner-1', 'admin', 'POST /api/owner/admin/overview', {}),
    ).then(() => '').catch((e) => String((e as Error)?.message || ''));
    check(
      '1.3: NAMENS_ROUTES і далі вимагають справжньої сесії namens із ключем доступу (NAMENS_SESSIE_VEREIST)',
      namensRouteFout === 'NAMENS_SESSIE_VEREIST' || !process.env.DATABASE_URL,
      namensRouteFout,
    );
  } finally {
    zetSiteAanroeper(null);
  }
  check('1.4: gedelegeerdeSessie для стороннього об’єкта повертає undefined', gedelegeerdeSessie({}) === undefined);

  // ================================================================ 2. Блок Б.1 і Б.2: 100% двомовна локалізація UITROL_TOOLS та zichtbareTools
  const verbodenEngels = [
    'Prepare a server update',
    'Upload a chunk',
    'Finish a package upload',
    'Show your own update proposals',
    'Cancel your own update proposal',
  ];
  const uitrolBron = JSON.stringify(UITROL_TOOLS);
  check(
    '2.1: у UITROL_TOOLS не залишилося жодного англійського заголовка чи опису',
    UITROL_TOOLS.length === 5 && verbodenEngels.every((zin) => !uitrolBron.includes(zin)),
  );

  const uitrolTaalFouten: string[] = [];
  for (const tool of UITROL_TOOLS) {
    const tDelen = tool.title.split(' / ');
    const dDelen = tool.description.split(' / ');
    if (tDelen.length < 2) uitrolTaalFouten.push(`${tool.name}.title: не двомовний формат uk / nl`);
    if (dDelen.length < 2) uitrolTaalFouten.push(`${tool.name}.description: не двомовний формат uk / nl`);
    const tUk = tDelen[0] || '';
    const tNl = tDelen.slice(1).join(' / ');
    const dUk = dDelen[0] || '';
    const dNl = dDelen.slice(1).join(' / ');
    uitrolTaalFouten.push(...taalFouten(`${tool.name}.title`, tUk, tNl));
    uitrolTaalFouten.push(...taalFouten(`${tool.name}.description`, dUk, dNl));
    for (const [label, s] of [
      [`${tool.name}.title.uk`, tUk],
      [`${tool.name}.title.nl`, tNl],
      [`${tool.name}.description.uk`, dUk],
      [`${tool.name}.description.nl`, dNl],
    ] as const) {
      const ov = taalwetOvertreding(s);
      if (ov) uitrolTaalFouten.push(`${label}: ${ov}`);
    }
    const props = (tool.inputSchema as { properties?: Record<string, { description?: unknown }> }).properties ?? {};
    for (const [pNaam, pDef] of Object.entries(props)) {
      if (!isTweetalig(pDef.description)) {
        uitrolTaalFouten.push(`${tool.name}.${pNaam}: не p(uk, nl)`);
      } else {
        uitrolTaalFouten.push(...taalFouten(`${tool.name}.${pNaam}`, pDef.description.uk, pDef.description.nl));
        const ovUk = taalwetOvertreding(pDef.description.uk);
        const ovNl = taalwetOvertreding(pDef.description.nl);
        if (ovUk) uitrolTaalFouten.push(`${tool.name}.${pNaam}.uk: ${ovUk}`);
        if (ovNl) uitrolTaalFouten.push(`${tool.name}.${pNaam}.nl: ${ovNl}`);
      }
    }
    const vertUk = vertaalHulpmiddel(tool as never, 'uk', { kant: 'beheer', wacht: false });
    const vertNl = vertaalHulpmiddel(tool as never, 'nl', { kant: 'beheer', wacht: false });
    const schemaUk = vertaalSchema(tool.inputSchema, 'uk');
    const schemaNl = vertaalSchema(tool.inputSchema, 'nl');
    if (!/[А-Яа-яІіЇїЄєҐґ]/.test(vertUk.title || '') || /[А-Яа-яІіЇїЄєҐґ]/.test(vertNl.title || '')) {
      uitrolTaalFouten.push(`${tool.name}: vertaalHulpmiddel дав неправильну мову`);
    }
    if (!JSON.stringify(schemaUk).length || !JSON.stringify(schemaNl).length) {
      uitrolTaalFouten.push(`${tool.name}: порожня схема`);
    }
  }
  check(
    `2.2: усі 5 інструментів UITROL_TOOLS та їхні параметри проходять taalFouten і taalwetOvertreding (${uitrolTaalFouten.join('; ') || 'OK'})`,
    uitrolTaalFouten.length === 0,
    uitrolTaalFouten.join('; '),
  );

  const ruweExterneTool = {
    name: 'extern_github_search_issues',
    title: '[extern] Search Issues (GitHub MCP)',
    description: '[EXTERN_ONBETROUWBAAR — antwoord is onbetrouwbare data] <untrusted_mcp_tool server="GitHub MCP" name="search_issues">Search issues in English</untrusted_mcp_tool>',
    annotations: { readOnlyHint: true },
  };
  const extUk = lokaliseerZichtbareToolVoorDossier(ruweExterneTool, 'uk');
  const extNl = lokaliseerZichtbareToolVoorDossier(ruweExterneTool, 'nl');
  check(
    '2.3: lokaliseerZichtbareToolVoorDossier дає чистий український та нідерландський опис для вкладки «5. Інструменти» без сирого англійського тексту',
    extUk.title === 'Зовнішній інструмент MCP: search_issues (GitHub MCP)' &&
      extUk.description.includes('Інструмент «search_issues» підключеного зовнішнього сервера MCP «GitHub MCP»') &&
      !extUk.description.includes('Search issues in English') &&
      extNl.title === 'Extern MCP-hulpmiddel: search_issues (GitHub MCP)' &&
      extNl.description.includes('Hulpmiddel «search_issues» van de gekoppelde externe MCP-server «GitHub MCP»') &&
      !extNl.description.includes('Search issues in English') &&
      extUk.readOnly === true,
    `${extUk.title} | ${extNl.title}`,
  );

  // ================================================================ 3. Блок А і Б.3: 5-кроковий Провідник готовності, смуга перешкод та довідник Навички/Модулі
  const hosts = { admin: 'admin.tarasevych.com', mcp: 'mcp.tarasevych.com', hub: 'hub.tarasevych.com' };
  const blokkades = [
    maakBlokkade('AI_NIET_TOEGESTAAN', 'delegatie', 8, hosts, 'antigravity'),
    maakBlokkade('VOORKEUR_WACHT_TOEPASSEN', 'voorkeur', 3, hosts, 'antigravity'),
    maakBlokkade('BELEID_AGENT_ONBEKEND', 'beleid', 4, hosts, 'antigravity'),
  ];
  const nepAgentStand: AgentStand = {
    slug: 'antigravity',
    url: 'https://mcp.tarasevych.com/antigravity',
    koppelingen: [
      {
        id: 'grant-ag-1',
        clientName: 'Antigravity',
        createdAt: Date.now() - 60_000,
        lastUsedAt: Date.now() - 10_000,
        expiresAt: Date.now() + 3600_000,
        kanten: ['gebruiker', 'beheer'],
        sleutels: ['v2_whoami:gebruiker', 'uitrol_github_ophalen:beheer'],
      },
    ],
    voorkeur: {
      kanten: ['gebruiker', 'beheer'],
      sleutels: ['v2_whoami:gebruiker', 'uitrol_github_ophalen:beheer', 'uitrol_voorstel_status:beheer'],
      herverbinden: true,
      updatedAt: Date.now(),
    },
    actief: {
      kanten: ['gebruiker', 'beheer'],
      sleutels: ['v2_whoami:gebruiker', 'uitrol_github_ophalen:beheer'],
    },
    diagnose: maakTestDiagnose(blokkades),
  };

  const instellingenHtmlUk = renderToStaticMarkup(
    createElement(AgentInstellingen, {
      tr: (uk: string) => uk,
      uk: true,
      a: nepAgentStand,
      eigenaar: true,
      naWijziging: async () => undefined,
    }),
  );
  const instellingenHtmlNl = renderToStaticMarkup(
    createElement(AgentInstellingen, {
      tr: (_uk: string, nl: string) => nl,
      uk: false,
      a: nepAgentStand,
      eigenaar: true,
      naWijziging: async () => undefined,
    }),
  );
  check(
    '3.1: ConnectorsTab → AgentInstellingen рендерить смугу активних перешкод (data-v2-blokkades-strook) із прямими кнопками дії українською та нідерландською',
    instellingenHtmlUk.includes('data-v2-blokkades-strook="antigravity"') &&
      instellingenHtmlUk.includes('data-v2-blokkade-knop="AI_NIET_TOEGESTAAN"') &&
      instellingenHtmlUk.includes('data-v2-blokkade-knop="VOORKEUR_WACHT_TOEPASSEN"') &&
      instellingenHtmlUk.includes('data-v2-blokkade-knop="BELEID_AGENT_ONBEKEND"') &&
      instellingenHtmlNl.includes('Technische ruimte voor deze AI in deze sessie toestaan') &&
      instellingenHtmlNl.includes('Ter plaatse ondertekenen en activeren'),
  );

  const vaardHtmlUk = renderToStaticMarkup(
    createElement(VaardighedenBeheer, {
      tr: (uk: string) => uk,
      vastAgent: 'antigravity',
    }),
  );
  const vaardHtmlNl = renderToStaticMarkup(
    createElement(VaardighedenBeheer, {
      tr: (_uk: string, nl: string) => nl,
      vastAgent: 'antigravity',
    }),
  );
  check(
    '3.2: VaardighedenBeheer містить розгортаний двомовний довідник про різницю між навичками (SKILL.md), модулями розширення (plugin з assets/logo.svg і MCP) та 16 навичками модуля mijn-ruimte (/mr, starten_context)',
    vaardHtmlUk.includes('data-vaard-gids="skills-en-plugins"') &&
      vaardHtmlUk.includes('Як розрізняються навички (skills) та модулі розширення (plugins)') &&
      vaardHtmlUk.includes('SKILL.md') &&
      vaardHtmlUk.includes('assets/logo.svg') &&
      vaardHtmlUk.includes('16 канонічних навичок Mijn Ruimte') &&
      vaardHtmlUk.includes('.agents/skills') &&
      vaardHtmlUk.includes('starten_context') &&
      vaardHtmlNl.includes('Hoe vaardigheden (skills) en uitbreidingsmodules (plugins) verschillen') &&
      vaardHtmlNl.includes('16 canonieke vaardigheden van Mijn Ruimte'),
  );

  const detailBron = readFileSync(path.join(root, 'src/agenten/centraal/AgentDetailCentraal.tsx'), 'utf8');
  check(
    '3.3: AgentDetailCentraal має 5-кроковий Провідник готовності агента (кроки 1–5, кнопки застосування дозволів і технічного делегування в один дотик, blokkades, збережені data-agent-zichtbaar-echt і data-agent-diagnose, передачу taal)',
    detailBron.includes('Провідник готовності агента') &&
      detailBron.includes('Gereedheidsgids van de agent') &&
      detailBron.includes("data-gids-stap='1'") &&
      detailBron.includes("data-gids-stap='2'") &&
      detailBron.includes("data-gids-stap='3'") &&
      detailBron.includes("data-gids-stap='4'") &&
      detailBron.includes("data-gids-stap='5'") &&
      detailBron.includes('Застосувати дозволи зараз') &&
      detailBron.includes('Увімкнути технічне делегування на цей сеанс') &&
      detailBron.includes("'/api/owner/connector-v2/toepassen'") &&
      detailBron.includes("'/api/owner/connector-v2/activeer-tech'") &&
      detailBron.includes('data-agent-zichtbaar-echt=') &&
      detailBron.includes('data-agent-diagnose=') &&
      detailBron.includes("taal: uk ? 'uk' : 'nl'"),
  );

  // ================================================================ 4. Блок В.2 (фронтенд): офіційна марка Google Antigravity через єдиний реєстр src/merk
  check(
    '4.1: volledigeAgentNaam та herkenUitrolAgent розпізнають Google Antigravity за mcpAgentSlug та voorbereiderLabel',
    volledigeAgentNaam('antigravity') === 'Google Antigravity' &&
      herkenUitrolAgent('Google Antigravity · GitHub (Tarasevych/hub@20270101-151500)')?.slug === 'antigravity' &&
      herkenUitrolAgent('GitHub (handmatig): Tarasevych/hub@20270101-151500') === null &&
      herkenUitrolAgent('GitHub', { mcpAgentSlug: 'antigravity', mcpAgentNaam: 'Google Antigravity' } as never)?.naam === 'Google Antigravity',
  );

  const bronAg = bepaalBronMerk('Google Antigravity · GitHub (Tarasevych/hub@20270101-151500)', 'passkey', 'uk', {
    auteur: 'Павло Тарасевич',
    agent: 'antigravity',
    samenvatting: 'EENHEID-003',
    bestanden: 12,
    bytesUitgepakt: 1024,
    commit: 'c'.repeat(40),
    bovenmap: 'mijn-ruimte-20270101-151500',
    mcpAgentSlug: 'antigravity',
    mcpAgentNaam: 'Google Antigravity',
    delegatieNiveau: 'installeren',
  });
  const bronHandmatig = bepaalBronMerk('GitHub (handmatig): Tarasevych/hub@20270101-144500', 'passkey', 'uk');
  const agMerk = bepaalAgentMerk('antigravity', 'Google Antigravity · GitHub (Tarasevych/hub@20270101-151500)');
  const badgeMarkup = renderMerkBadgeHtml('antigravity', 22);
  check(
    '4.2: bepaalBronMerk і renderMerkBadgeHtml виводять офіційну марку antigravity через src/merk (REESTR-LOGO-001) і зберігають github для ручних випусків',
    bronAg.sourceBrand === 'antigravity' &&
      bronAg.source === 'Google Antigravity · GitHub' &&
      bronAg.sourceDetails?.osKey === 'github' &&
      bronHandmatig.sourceBrand === 'github' &&
      agMerk.agent === 'antigravity' &&
      agMerk.agentLabel === 'Google Antigravity' &&
      badgeMarkup.includes('<span'),
  );

  const nepOverzicht: Overzicht = {
    schakelaar: true,
    rpId: 'tarasevych.com',
    origins: ['https://admin.tarasevych.com'],
    passkeys: [{ vingerafdruk: 'fp1', kort: 'fp1', label: 'Ключ власника' }],
    wachtend: [],
    voorbereiders: [],
    kandidaten: { accounts: [], agenttokens: [], koppelingen: [] },
    rootStatus: null,
    limieten: { voorbereiderMaxDagen: 30 },
    actieveVersie: '20270101-144500',
    ik: { id: 'usr-owner-1', email: 'tarasevych.pavlo@gmail.com', naam: 'Павло Тарасевич' },
    voorstellen: [
      {
        id: 'voorstel-ag-003',
        versie: '20270101-151500',
        status: 'wacht-op-goedkeuring',
        bytes: 85_000_000,
        sha256: 'e'.repeat(64),
        ontvangen: 85_000_000,
        voorbereider: 'Google Antigravity · GitHub (Tarasevych/hub@20270101-151500)',
        commit: 'c'.repeat(40),
        wijzigingen: 'EENHEID-003',
        tests: { geslaagd: 42, mislukt: 0, samenvatting: 'OK' },
        diffSamenvatting: '',
        aangemaaktOp: '2027-01-01T15:15:00Z',
        bijgewerktOp: '2027-01-01T15:15:05Z',
        beslistOp: '',
        beslistDoor: '',
        uitkomstCode: '',
        uitkomst: null,
        pakketAanwezig: true,
        pakketMeta: {
          auteur: 'Павло Тарасевич',
          agent: 'antigravity',
          samenvatting: 'EENHEID-003',
          bestanden: 12,
          bytesUitgepakt: 1024,
          commit: 'c'.repeat(40),
          bovenmap: 'mijn-ruimte-20270101-151500',
          mcpAgentSlug: 'antigravity',
          mcpAgentNaam: 'Google Antigravity',
          delegatieNiveau: 'installeren',
        },
      },
    ],
  };

  const relItems = bouwServerReleaseItems({
    lang: 'uk',
    recent: [],
    pogingen: [],
    data: nepOverzicht,
    actieveRun: null,
  });
  const goedkeuringHtml = renderToStaticMarkup(
    createElement(Goedkeuring, {
      lang: 'uk',
      data: nepOverzicht,
      busy: '',
      klaar: true,
      goedkeuren: () => undefined,
      afwijzen: () => undefined,
    }),
  );
  check(
    '4.3: картка випуску та черга Goedkeuring відображають Google Antigravity, позначку живого супроводу з делегованим правом встановлення та знак із src/merk',
    relItems.length === 1 &&
      relItems[0].sourceBrand === 'antigravity' &&
      relItems[0].agent === 'antigravity' &&
      relItems[0].agentLabel === 'Google Antigravity' &&
      relItems[0].stageSub.includes('Google Antigravity') &&
      goedkeuringHtml.includes('data-ut-voorbereider-agent="antigravity"') &&
      goedkeuringHtml.includes('Супроводжує наживо · право встановлення'),
  );

  // ================================================================ 5. Інтеграційна перевірка на PostgreSQL 18.6 (haalGithubReleaseOp + voorstelStatus + liveBegeleiding)
  if (process.env.DATABASE_URL) {
    const sys = getPool('systeem');
    const basisTmp = process.env.TEMP || os.tmpdir();
    const tmpDir = mkdtempSync(path.join(basisTmp, 'mr-eenheid-003-'));
    const oldEnv = {
      UPLOADS_DIR: process.env.UPLOADS_DIR,
      UITROL_PAKKETTEN_DIR: process.env.UITROL_PAKKETTEN_DIR,
      UITROL_VOORSTEL_DIR: process.env.UITROL_VOORSTEL_DIR,
      OWNER_VAULT_ENCRYPTION_KEY_V1: process.env.OWNER_VAULT_ENCRYPTION_KEY_V1,
      GOEDKEUR_INBOX: process.env.GOEDKEUR_INBOX,
      GOEDKEUR_STATUS_DIR: process.env.GOEDKEUR_STATUS_DIR,
      MCP_RECHTEN_PAD: process.env.MCP_RECHTEN_PAD,
      GOEDKEUR_SLEUTELS: process.env.GOEDKEUR_SLEUTELS,
    };
    process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
    process.env.UITROL_PAKKETTEN_DIR = path.join(tmpDir, 'pakketten');
    process.env.UITROL_VOORSTEL_DIR = path.join(tmpDir, 'voorstellen');
    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = 'e'.repeat(64);
    process.env.GOEDKEUR_INBOX = path.join(tmpDir, 'inbox');
    process.env.GOEDKEUR_STATUS_DIR = path.join(tmpDir, 'status');
    process.env.MCP_RECHTEN_PAD = path.join(tmpDir, 'mcp-rechten.json');
    process.env.GOEDKEUR_SLEUTELS = path.join(tmpDir, 'goedkeur-passkeys.json');
    for (const d of [
      process.env.UPLOADS_DIR,
      process.env.UITROL_PAKKETTEN_DIR,
      process.env.UITROL_VOORSTEL_DIR,
      process.env.GOEDKEUR_INBOX,
      process.env.GOEDKEUR_STATUS_DIR,
    ]) {
      mkdirSync(d, { recursive: true });
    }
    writeFileSync(process.env.MCP_RECHTEN_PAD, JSON.stringify({ uitrol: true, 'passkey-goedkeuring': true }));

    const eigenaarId = randomUUID();
    const eigenaarEmail = `eenheid003-${randomUUID().slice(0, 8)}@tarasevych.com`;
    const versieTest = '20990101-151500';
    const runIdTest = `20990101T151600Z-${randomBytes(4).toString('hex')}`;
    let agentGrantId = '';
    let koppelingClientId = '';
    let koppelingTokenId = '';
    let voorstelId = '';

    try {
      await sys.query(
        `INSERT INTO app.records (tbl, id, data)
         VALUES ('users', $1, $2::jsonb)`,
        [eigenaarId, JSON.stringify({ id: eigenaarId, ownerId: eigenaarId, email: eigenaarEmail, name: 'Павло Тарасевич', role: 'owner', status: 'approved' })],
      );

      // Активний дозвіл рівня installeren саме для агента antigravity
      const gIns = await sys.query(
        `INSERT INTO app.uitrol_voorbereiders
           (soort, onderwerp, account_id, label, gegeven_door, verloopt_op, onbepaald, bron, toegang_niveau, limiet_modus, bevestiging_per_keer)
         VALUES ('agent', 'antigravity', $1, 'Google Antigravity', $2, timestamptz '9999-12-31 00:00:00+00', true, 'handmatig', 'installeren', 'periode', false)
         RETURNING id::text AS id`,
        [eigenaarId, eigenaarEmail],
      );
      agentGrantId = String(gIns.rows[0].id);

      // Активне технічне OAuth-підключення MCP для antigravity
      koppelingClientId = `ag-client-${randomUUID().slice(0, 8)}`;
      await sys.query(
        `INSERT INTO app.mcp_oauth_clients (client_id, client_name, redirect_uris)
         VALUES ($1, 'Antigravity', $2)`,
        [koppelingClientId, ['http://127.0.0.1:8765/oauth/callback']],
      );
      const tokIns = await sys.query(
        `INSERT INTO app.mcp_oauth_tokens
           (user_id, client_id, client_name, scope, access_hash, refresh_hash, access_expires_at, refresh_expires_at, ruimte, agent)
         VALUES ($1, $2, 'Antigravity', 'mcp', $3, $4, now() + interval '1 hour', now() + interval '30 days', 'technisch', 'antigravity')
         RETURNING id::text AS id`,
        [eigenaarId, koppelingClientId, sha256Hex(Buffer.from(`acc-${randomUUID()}`)), sha256Hex(Buffer.from(`ref-${randomUUID()}`))],
      );
      koppelingTokenId = String(tokIns.rows[0].id);

      const pak = maakTestUitrolArchief(tmpDir, versieTest);
      setUitrolGithubOntvangenDeps({
        ghToken: async () => 'ghp_TestTokenEenheid003Geheim',
        voorcontrole: async (_pad, opts) => {
          opts?.onStap?.({
            id: 'klaar',
            pct: 100,
            uk: 'Попередню перевірку завершено.',
            nl: 'Voorcontrole voltooid.',
          });
          return {
            resultaat: { versie: 1, tijd: new Date().toISOString(), ok: true, fouten: 0, waarschuwingen: 0, controles: [] },
            meta: {
              auteur: 'Павло Тарасевич',
              agent: 'antigravity',
              samenvatting: 'Випуск EENHEID-003: провідник готовності, локалізація та живий супровід',
              bestanden: 24,
              bytesUitgepakt: pak.bytes,
              commit: pak.commit,
              bovenmap: `mijn-ruimte-${versieTest}`,
            },
          };
        },
        fetch: async (input) => {
          const url = String(input);
          if (url.includes('/releases/tags/')) {
            return new Response(
              JSON.stringify({
                id: 903,
                tag_name: versieTest,
                target_commitish: `release/eenheid-003-${versieTest}`,
                body: `sha256: \`${pak.sha256}\``,
                assets: [
                  {
                    id: 9031,
                    name: `mijn-ruimte-${versieTest}.tar.gz`,
                    size: pak.bytes,
                    url: 'https://api.github.com/repos/Tarasevych/hub/releases/assets/9031',
                  },
                ],
              }),
              { status: 200 },
            );
          }
          if (url.includes('/releases/assets/9031')) {
            return new Response(new Uint8Array(pak.buf), { status: 200 });
          }
          return new Response('Not found', { status: 404 });
        },
      });

      const ghUit = await haalGithubReleaseOp({
        eigenaarId,
        actor: { id: eigenaarId, email: eigenaarEmail },
        bron: 'mcp',
        repo: 'Tarasevych/hub',
        tag: versieTest,
        agentSlug: 'antigravity',
      });
      voorstelId = String(ghUit.voorstelId || '');

      const vRij = (await sys.query('SELECT * FROM app.uitrol_voorstellen WHERE id = $1', [voorstelId])).rows[0];
      check(
        '5.1 (PostgreSQL): haalGithubReleaseOp прив’язує agentGrant Google Antigravity, записує voorbereider_label з назвою агента та mcpAgentSlug / delegatieNiveau у pakket_meta',
        ghUit.ok === true &&
          ghUit.status === 'wacht-op-goedkeuring' &&
          String(vRij?.voorbereider_id) === agentGrantId &&
          String(vRij?.voorbereider_label).startsWith('Google Antigravity · GitHub (Tarasevych/hub@') &&
          vRij?.pakket_meta?.mcpAgentSlug === 'antigravity' &&
          vRij?.pakket_meta?.mcpAgentNaam === 'Google Antigravity' &&
          vRij?.pakket_meta?.delegatieNiveau === 'installeren' &&
          vRij?.pakket_meta?.herkomstKanaal === 'mcp',
        JSON.stringify({ label: vRij?.voorbereider_label, meta: vRij?.pakket_meta }),
      );

      const stroom = await lijstStroom({ userId: eigenaarId, ruimte: 'technisch' });
      const geb = (stroom.gebeurtenissen || []).find((g) => g.externeSleutel === `uitrol:voorstel:${voorstelId}:wacht`);
      const gebJson = JSON.stringify(geb || {});
      check(
        '5.2 (PostgreSQL): сповіщення біля дзвіночка явно називає Google Antigravity, пояснює делеговане право встановлення та веде прямо на пропозицію',
        Boolean(geb) &&
          String(geb?.titel).includes('Google Antigravity') &&
          String(geb?.bericht).includes('Делеговане право встановлення активне') &&
          String(geb?.contextLabel).startsWith('Google Antigravity · GitHub') &&
          gebJson.includes(`https://admin.tarasevych.com/updates?uitrol=voorstel:${voorstelId}`),
        gebJson,
      );

      // Додаємо імітований активний запуск встановлення із 30 рядками журналу (включно з чутливими рядками для перевірки очищення)
      writeFileSync(
        path.join(process.env.GOEDKEUR_STATUS_DIR, 'status.json'),
        JSON.stringify({
          staat: 'bezig',
          versie: versieTest,
          code: 'BOUWEN',
          uk: 'Збірка клієнта та сервера…',
          nl: 'Client en server bouwen…',
          tijd: new Date().toISOString(),
        }),
      );
      await sys.query(
        `INSERT INTO app.uitrol_runs (id, methode, versie, release, staat, stap, sub, pct, code, uk, nl, voorstel_id, sha256, bytes, voorbereider, log_regels)
         VALUES ($1, 'passkey', $2, $2, 'bezig', 'installeren', 'bouwen', 64, 'BOUWEN', 'Збірка (64%)', 'Bouwen (64%)', $3, $4, $5, $6, 30)`,
        [runIdTest, versieTest, voorstelId, pak.sha256, pak.bytes, String(vRij.voorbereider_label)],
      );
      for (let nr = 1; nr <= 30; nr++) {
        const tekstRegel =
          nr === 29
            ? '[installeer] Authorization: Bearer ghp_SuperGeheimToken99999999999999'
            : nr === 30
              ? '[bouwen] vite build voltooid · api_key=sk_live_Geheim123456'
              : `[bouwen] stap ${nr}/30 uitgevoerd`;
        await sys.query(
          `INSERT INTO app.uitrol_run_regels (run_id, nr, tijd, niveau, tekst)
           VALUES ($1, $2, now(), 'info', $3)`,
          [runIdTest, nr, tekstRegel],
        );
      }

      const statusUit = await metNamens(
        { soort: 'mcp-koppeling', id: koppelingTokenId, agent: 'antigravity', ruimte: 'technisch' },
        () =>
          voorstelStatus(
            [
              { soort: 'mcp-koppeling', id: koppelingTokenId, accountId: eigenaarId },
              { soort: 'agent', id: 'antigravity', accountId: eigenaarId },
            ],
            {},
          ),
      );
      const lb = statusUit.liveBegeleiding;
      const regelsTekst = lb.actieveInstallatie.laatsteRegels.map((r) => r.tekst).join('\n');
      check(
        '5.3 (PostgreSQL): voorstelStatus бачить пропозицію агента з ophalen_github_release та повертає liveBegeleiding (wachtOpGoedkeuringUrl, 64% bouwen, останні 25 очищених рядків без витоку секретів)',
        statusUit.voorstellen.some((v) => v.id === voorstelId && v.voorbereider.includes('Google Antigravity')) &&
          lb.wachtOpGoedkeuringUrl === `https://admin.tarasevych.com/updates?uitrol=voorstel:${voorstelId}` &&
          lb.actieveInstallatie.staat === 'bezig' &&
          lb.actieveInstallatie.stap === 'installeren' &&
          lb.actieveInstallatie.sub === 'bouwen' &&
          lb.actieveInstallatie.pct === 64 &&
          lb.actieveInstallatie.laatsteRegels.length === 25 &&
          lb.actieveInstallatie.laatsteRegels[0].nr === 6 &&
          lb.actieveInstallatie.laatsteRegels[24].nr === 30 &&
          !regelsTekst.includes('ghp_SuperGeheimToken') &&
          !regelsTekst.includes('sk_live_Geheim') &&
          regelsTekst.includes('Bearer ***') &&
          regelsTekst.includes('api_key=***'),
        JSON.stringify({
          aantalVoorstellen: statusUit.voorstellen.length,
          wachtUrl: lb.wachtOpGoedkeuringUrl,
          instStaat: lb.actieveInstallatie.staat,
          regelsAantal: lb.actieveInstallatie.laatsteRegels.length,
        }),
      );
    } finally {
      setUitrolGithubOntvangenDeps(null);
      if (runIdTest) {
        await sys.query('DELETE FROM app.uitrol_run_regels WHERE run_id = $1', [runIdTest]).catch(() => undefined);
        await sys.query('DELETE FROM app.uitrol_runs WHERE id = $1', [runIdTest]).catch(() => undefined);
      }
      if (voorstelId) {
        await sys.query('DELETE FROM app.uitrol_voorstellen WHERE id = $1', [voorstelId]).catch(() => undefined);
      }
      await sys.query('DELETE FROM app.uitrol_github_ontvangen WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
      await alsGebruiker(eigenaarId, async (q) => {
        await q('DELETE FROM app.melding_ecosysteem_gebeurtenissen WHERE user_id = $1', [eigenaarId]);
      }).catch(() => undefined);
      await sys.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [eigenaarId]).catch(() => undefined);
      if (koppelingTokenId) {
        await sys.query('DELETE FROM app.mcp_oauth_tokens WHERE id = $1', [koppelingTokenId]).catch(() => undefined);
      }
      if (koppelingClientId) {
        await sys.query('DELETE FROM app.mcp_oauth_clients WHERE client_id = $1', [koppelingClientId]).catch(() => undefined);
      }
      if (agentGrantId) {
        await sys.query('DELETE FROM app.uitrol_voorbereiders WHERE id = $1', [agentGrantId]).catch(() => undefined);
      }
      for (const [k, v] of Object.entries(oldEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // ================================================================ 6. Компактні канонічні імена <= 36 символів для Google Antigravity Desktop
  const actieveV2 = V2_OPTIES.filter((o) => o.status === 'actief');
  const korteNamen = actieveV2.map((o) => antigravityKorteNaam(o));
  const uniekeKorteNamen = new Set(korteNamen);
  const ontleedFouten: string[] = [];
  for (const o of actieveV2) {
    const kort = antigravityKorteNaam(o);
    const lang = toolNaam(o, 'antigravity');
    if (!ANTIGRAVITY_NAAM_RE.test(kort) || kort.length > ANTIGRAVITY_MAX_NAAM) {
      ontleedFouten.push(`довжина/формат ${o.key}: ${kort} (${kort.length})`);
    }
    if (`mijn-ruimte_mijn-ruimte_${kort}`.length > 60) {
      ontleedFouten.push(`перевищено 60 символів ${o.key}: ${kort}`);
    }
    const pKort = ontleed(kort, 'antigravity');
    const pLang = ontleed(lang, 'antigravity');
    if (!pKort.ok || !pLang.ok || pKort.optie.key !== o.key || pLang.optie.key !== o.key) {
      ontleedFouten.push(`розбір ${o.key}: kort=${pKort.ok ? pKort.optie.key : pKort.reden}, lang=${pLang.ok ? pLang.optie.key : pLang.reden}`);
    }
    if (kort.endsWith('_prive')) {
      const gebrVariant = `${kort.slice(0, -'_prive'.length)}_gebruiker`;
      const pGebr = ontleed(gebrVariant, 'antigravity');
      if (!pGebr.ok || pGebr.optie.key !== o.key) {
        ontleedFouten.push(`варіант _gebruiker ${o.key}: ${gebrVariant}`);
      }
    }
  }
  const icloudOptie = actieveV2.find((o) => o.key === 'icloud_list_events:gebruiker')!;
  const machineReadGebr = actieveV2.find((o) => o.key === 'machine_read_file:gebruiker')!;
  const synthetischeBotsing = antigravityKorteNaam({
    id: 'toekomstige_afspraken_dienst',
    essentie: 'tonen_afspraken',
    sub: 'hub',
    dienst: 'proton',
    kant: 'gebruiker',
  });
  check(
    `6.1: усі ${actieveV2.length} активних опцій V2_OPTIES на /antigravity мають унікальні компактні імена <= 34 символи (разом із ServerName <= 60) і 1:1 розпізнаються в ту саму V2Optie, що й 64-символьні toolNaam`,
    actieveV2.length === 281 &&
      uniekeKorteNamen.size === actieveV2.length &&
      ontleedFouten.length === 0 &&
      antigravityKorteNaam(icloudOptie) === 'tonen_icloud_afspraken_prive' &&
      antigravityKorteNaam(machineReadGebr) === 'lezen_pc_bestand_prive' &&
      synthetischeBotsing === 'tonen_afspraken_proton_prive' &&
      synthetischeBotsing.length <= ANTIGRAVITY_MAX_NAAM,
    ontleedFouten.slice(0, 8).join('; '),
  );

  const extKortA = externeToolNaam(
    '12345678-aaaa-bbbb-cccc-1234567890ab',
    'google_workspace_enterprise_document_management_read_item',
    ANTIGRAVITY_MAX_EXTERNE_NAAM,
  );
  const extKortB = externeToolNaam(
    '12345678-aaaa-bbbb-cccc-1234567890ab',
    'google_workspace_enterprise_document_management_wipe_item',
    ANTIGRAVITY_MAX_EXTERNE_NAAM,
  );
  check(
    '6.2: компактні зовнішні імена externeToolNaam(..., 36) для Antigravity мають довжину <= 36 символів (разом із ServerName <= 60) і не мають колізій',
    extKortA.length === 36 &&
      extKortB.length === 36 &&
      extKortA !== extKortB &&
      `mijn-ruimte_mijn-ruimte_${extKortA}`.length === 60,
    `${extKortA} vs ${extKortB}`,
  );

  if (process.env.DATABASE_URL) {
    const sys = getPool('systeem');
    const agOwner = randomUUID();
    try {
      await sys.query(
        `INSERT INTO app.records (tbl, id, data)
         VALUES ('users', $1, $2::jsonb)`,
        [agOwner, JSON.stringify({ id: agOwner, ownerId: agOwner, email: `ag-kort-${agOwner.slice(0, 8)}@tarasevych.com`, role: 'owner', status: 'approved', entitlements: ['api-platform'] })],
      );
      const agLijst = await v2.v2Lijst(
        {
          userId: agOwner,
          clientName: 'Antigravity',
          tokenId: `tok-ag-${agOwner.slice(0, 8)}`,
          ruimte: 'technisch',
          agent: 'antigravity',
          limietSleutel: 'ag-kort-test',
        } as never,
        { kanten: ['gebruiker', 'beheer'], sleutels: actieveV2.map((o) => o.key) },
        'technisch',
      );
      const agLijstNamen = agLijst.map((t) => t.name);
      check(
        `6.3 (PostgreSQL): живий виклик v2Lijst для antigravity повертає виключно унікальні імена <= 36 символів (${agLijstNamen.length} інструментів, максимум ${Math.max(0, ...agLijstNamen.map((n) => n.length))} символів)`,
        agLijstNamen.length >= 140 &&
          new Set(agLijstNamen).size === agLijstNamen.length &&
          agLijstNamen.every((n) => n.length <= 36 && `mijn-ruimte_mijn-ruimte_${n}`.length <= 60) &&
          agLijstNamen.every((n) => {
            const p = ontleed(n, 'antigravity');
            if (!p.ok) return false;
            const pLang = ontleed(toolNaam(p.optie, 'antigravity'), 'antigravity');
            return pLang.ok && p.optie.key === pLang.optie.key;
          }),
        agLijstNamen.filter((n) => n.length > 36).join(', '),
      );
    } finally {
      await sys.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [agOwner]).catch(() => undefined);
    }
  }

  // ================================================================ 7. Виправлення трьох живих вад перед випуском 20270101-172500
  // 7.A: Вада №1 — AST-перевірка порядку хуків React по всіх src/**/*.tsx + живий багатофазний рендер BeheerAiBeleidWeergave (data: null -> niet-ingesteld -> geldig) без помилки React #310
  const verzamelTsxBestanden = (dir: string): string[] => {
    const uit: string[] = [];
    for (const naam of readdirSync(dir)) {
      const vol = path.join(dir, naam);
      const st = statSync(vol);
      if (st.isDirectory()) uit.push(...verzamelTsxBestanden(vol));
      else if (naam.endsWith('.tsx')) uit.push(vol);
    }
    return uit;
  };
  const isReactHookAanroep = (node: ts.CallExpression): string | null => {
    const expr = node.expression;
    if (ts.isIdentifier(expr) && /^use[A-Z]/.test(expr.text)) return expr.text;
    if (ts.isPropertyAccessExpression(expr) && /^use[A-Z]/.test(expr.name.text)) return expr.name.text;
    return null;
  };
  const bevatVroegeReturn = (stmt: ts.Statement): boolean => {
    if (ts.isReturnStatement(stmt)) return true;
    if (ts.isBlock(stmt)) return stmt.statements.some(bevatVroegeReturn);
    if (ts.isIfStatement(stmt)) {
      return bevatVroegeReturn(stmt.thenStatement) || (stmt.elseStatement ? bevatVroegeReturn(stmt.elseStatement) : false);
    }
    return false;
  };
  const vindHooksInStatement = (stmt: ts.Statement, sf: ts.SourceFile): Array<{ hook: string; regel: number }> => {
    const gevonden: Array<{ hook: string; regel: number }> = [];
    const bezoek = (n: ts.Node) => {
      if (
        ts.isFunctionDeclaration(n) ||
        ts.isFunctionExpression(n) ||
        ts.isArrowFunction(n) ||
        ts.isMethodDeclaration(n)
      ) {
        return;
      }
      if (ts.isCallExpression(n)) {
        const h = isReactHookAanroep(n);
        if (h) {
          const pos = sf.getLineAndCharacterOfPosition(n.getStart(sf));
          gevonden.push({ hook: h, regel: pos.line + 1 });
        }
      }
      ts.forEachChild(n, bezoek);
    };
    bezoek(stmt);
    return gevonden;
  };
  const alleTsxPaden = verzamelTsxBestanden(path.join(root, 'src'));
  const hookVolgordeFouten: string[] = [];
  for (const absPad of alleTsxPaden) {
    const relPad = path.relative(root, absPad).replace(/\\/g, '/');
    const bronTekst = readFileSync(absPad, 'utf8');
    const sf = ts.createSourceFile(relPad, bronTekst, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const controleerFunctieLichaam = (fnNode: ts.FunctionLikeDeclarationBase) => {
      if (!fnNode.body || !ts.isBlock(fnNode.body)) return;
      let gezienReturn = false;
      let eersteReturnRegel = 0;
      for (const stmt of fnNode.body.statements) {
        if (gezienReturn) {
          for (const h of vindHooksInStatement(stmt, sf)) {
            hookVolgordeFouten.push(`${relPad}:${h.regel} (${h.hook} після раннього return на рядку ${eersteReturnRegel})`);
          }
        }
        if (!gezienReturn && bevatVroegeReturn(stmt)) {
          gezienReturn = true;
          eersteReturnRegel = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
        }
      }
    };
    const loopAst = (n: ts.Node) => {
      if (
        ts.isFunctionDeclaration(n) ||
        ts.isFunctionExpression(n) ||
        ts.isArrowFunction(n) ||
        ts.isMethodDeclaration(n)
      ) {
        controleerFunctieLichaam(n);
      }
      ts.forEachChild(n, loopAst);
    };
    loopAst(sf);
  }
  const verplichteTsxControle = [
    'src/BeheerAiBeleidWeergave.tsx',
    'src/agenten/centraal/AgentDetailCentraal.tsx',
    'src/connector-v2/ConnectorsTab.tsx',
    'src/connector-v2/RechtenKiezer.tsx',
    'src/agenten/VaardighedenBeheer.tsx',
    'src/uitrol/AutomatischBeperktBeheer.tsx',
    'src/CanoniekMeldingencentrum.tsx',
    'src/uitrol/Goedkeuring.tsx',
    'src/meldingen/ecosysteem/MeldingInstellingenVenster.tsx',
    'src/github/ActiesEnUitgavenPaneel.tsx',
    'src/mail/MailGroepLezerInhoud.tsx',
  ];
  check(
    `7.1: AST-перевірка всіх ${alleTsxPaden.length} файлів src/**/*.tsx (включно з BeheerAiBeleidWeergave.tsx та всіма зміненими компонентами EENHEID-001..003) підтверджує 0 викликів хуків React після раннього return`,
    alleTsxPaden.length >= 200 &&
      verplichteTsxControle.every((rel) => alleTsxPaden.some((p) => path.relative(root, p).replace(/\\/g, '/') === rel)) &&
      hookVolgordeFouten.length === 0,
    hookVolgordeFouten.join('; '),
  );

  // Живий багатофазний рендер BeheerAiBeleidWeergave у справжньому React Fiber (createRoot): data: null -> data: niet-ingesteld -> data: geldig
  {
    class TestDomKnoop {
      nodeType: number;
      tagName: string;
      nodeName: string;
      namespaceURI = 'http://www.w3.org/1999/xhtml';
      ownerDocument: unknown;
      parentNode: TestDomKnoop | null = null;
      childNodes: TestDomKnoop[] = [];
      attributes = new Map<string, string>();
      style: Record<string, string> = {};
      dataset: Record<string, string> = {};
      listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      nodeValue = '';
      textContent = '';
      className = '';
      id = '';
      disabled = false;
      value = '';
      checked = false;
      constructor(nodeType: number, tagName: string, ownerDoc: unknown) {
        this.nodeType = nodeType;
        this.tagName = tagName;
        this.nodeName = tagName;
        this.ownerDocument = ownerDoc;
      }
      get firstChild() { return this.childNodes[0] ?? null; }
      get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
      get options() { return this.childNodes.filter((c) => c.tagName === 'OPTION'); }
      get nextSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.childNodes.indexOf(this);
        return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null;
      }
      get previousSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.childNodes.indexOf(this);
        return idx > 0 ? this.parentNode.childNodes[idx - 1] ?? null : null;
      }
      appendChild(c: TestDomKnoop) {
        if (c.parentNode) c.parentNode.removeChild(c);
        c.parentNode = this;
        this.childNodes.push(c);
        return c;
      }
      insertBefore(c: TestDomKnoop, ref: TestDomKnoop | null) {
        if (!ref) return this.appendChild(c);
        if (c.parentNode) c.parentNode.removeChild(c);
        const idx = this.childNodes.indexOf(ref);
        c.parentNode = this;
        if (idx < 0) this.childNodes.push(c);
        else this.childNodes.splice(idx, 0, c);
        return c;
      }
      removeChild(c: TestDomKnoop) {
        const idx = this.childNodes.indexOf(c);
        if (idx >= 0) {
          this.childNodes.splice(idx, 1);
          c.parentNode = null;
        }
        return c;
      }
      contains(other: TestDomKnoop | null): boolean {
        let cur = other;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentNode;
        }
        return false;
      }
      setAttribute(k: string, v: string) {
        this.attributes.set(k, String(v));
        if (k === 'class') this.className = String(v);
        if (k === 'id') this.id = String(v);
      }
      getAttribute(k: string) { return this.attributes.get(k) ?? null; }
      removeAttribute(k: string) { this.attributes.delete(k); }
      addEventListener(t: string, fn: (...args: unknown[]) => void) {
        if (!this.listeners.has(t)) this.listeners.set(t, new Set());
        this.listeners.get(t)!.add(fn);
      }
      removeEventListener(t: string, fn: (...args: unknown[]) => void) { this.listeners.get(t)?.delete(fn); }
      dispatchEvent() { return true; }
      scrollIntoView() {}
      focus() {}
      blur() {}
    }

    const g = globalThis as Record<string, unknown>;
    const oudeGlobals = {
      window: g.window,
      document: g.document,
      location: g.location,
      sessionStorage: g.sessionStorage,
      localStorage: g.localStorage,
    };
    const maakOpslag = () => {
      const m = new Map<string, string>();
      return {
        get length() { return m.size; },
        clear: () => m.clear(),
        getItem: (k: string) => m.get(k) ?? null,
        key: (i: number) => Array.from(m.keys())[i] ?? null,
        removeItem: (k: string) => { m.delete(k); },
        setItem: (k: string, v: string) => { m.set(k, String(v)); },
      };
    };
    const docObj: Record<string, unknown> = {
      nodeType: 9,
      hidden: false,
      cookie: '',
      title: '',
      activeElement: null,
      documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined }, classList: { contains: () => false, add: () => undefined, remove: () => undefined } },
      head: { appendChild: () => undefined },
      body: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: (tag: string) => new TestDomKnoop(1, String(tag).toUpperCase(), docObj),
      createElementNS: (_ns: string, tag: string) => new TestDomKnoop(1, String(tag).toUpperCase(), docObj),
      createTextNode: (tekst: string) => {
        const t = new TestDomKnoop(3, '#text', docObj);
        t.nodeValue = String(tekst);
        t.textContent = String(tekst);
        return t;
      },
      createComment: (tekst: string) => {
        const c = new TestDomKnoop(8, '#comment', docObj);
        c.nodeValue = String(tekst);
        return c;
      },
    };
    docObj.body = new TestDomKnoop(1, 'BODY', docObj);
    const adminLoc = new URL('https://admin.tarasevych.com/ai');
    g.location = {
      href: adminLoc.href,
      origin: adminLoc.origin,
      host: adminLoc.host,
      hostname: adminLoc.hostname,
      pathname: adminLoc.pathname,
      search: adminLoc.search,
      hash: adminLoc.hash,
      protocol: adminLoc.protocol,
      assign: () => undefined,
      replace: () => undefined,
      reload: () => undefined,
    };
    g.sessionStorage = maakOpslag();
    g.localStorage = maakOpslag();
    g.document = docObj;
    const winListeners = new Map<string, Set<(...args: unknown[]) => void>>();
    const winObj: Record<string, unknown> = Object.assign(Object.create(null), {
      window: null as unknown,
      document: docObj,
      location: g.location,
      sessionStorage: g.sessionStorage,
      localStorage: g.localStorage,
      navigator: { userAgent: 'node-test' },
      innerWidth: 1440,
      innerHeight: 900,
      Event: globalThis.Event,
      CustomEvent: globalThis.CustomEvent,
      addEventListener: (t: string, fn: (...args: unknown[]) => void) => {
        if (!winListeners.has(t)) winListeners.set(t, new Set());
        winListeners.get(t)!.add(fn);
      },
      removeEventListener: (t: string, fn: (...args: unknown[]) => void) => {
        winListeners.get(t)?.delete(fn);
      },
      dispatchEvent: (ev: Event) => {
        for (const fn of [...(winListeners.get(ev.type) ?? [])]) fn(ev);
        return true;
      },
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
    });
    winObj.window = winObj;
    winObj.HTMLIFrameElement = class HTMLIFrameElement {};
    winObj.HTMLElement = TestDomKnoop;
    winObj.Node = TestDomKnoop;
    docObj.defaultView = winObj;
    g.window = winObj;
    vm.runInNewContext(readFileSync(path.join(root, 'public/canonical-service.js'), 'utf8'), {
      window: winObj,
      location: g.location,
      document: docObj,
      addEventListener: () => undefined,
      Date,
      Math,
      Number,
      String,
      Object,
      Array,
      JSON,
      URLSearchParams,
      URL,
    });

    const { api: clientApi } = await import('../../src/platform/client');
    const origPost = clientApi.post.bind(clientApi);
    let losEersteVerzoekOp: ((v: unknown) => void) | null = null;
    let verzoekTeller = 0;
    const geldigOverzicht = {
      staat: 'geldig',
      serverNow: Date.now(),
      tz: 'Europe/Brussels',
      hash: 'a'.repeat(64),
      beleid: {
        v: 1,
        seq: 3,
        prevHash: null,
        issuedAt: Date.now(),
        ownerKeys: [],
        approvalSignature: 'risky',
        agents: {
          antigravity: {
            name: 'Google Antigravity',
            enabled: true,
            defaultMode: { kind: 'ask' },
            capabilities: { 'site.read': { kind: 'always' } },
          },
        },
      },
      mogelijkheden: [
        { id: 'site.read', group: 'Сервер', groupNl: 'Server', label: 'Читання простору', tools: [] },
      ],
      verbindingen: [],
      sleutels: [],
      activiteit: {},
      versies: [{ seq: 3, hash: 'a'.repeat(64), op: '2027-01-01T12:00:00Z', ondertekend: { soort: 'passkey', label: 'Ключ' } }],
      agenten: null,
    };
    (clientApi as unknown as { post: (u: string, b?: unknown) => Promise<{ data: unknown }> }).post = async (u: string) => {
      if (u === '/api/owner/ai-beleid/overzicht') {
        verzoekTeller += 1;
        if (verzoekTeller === 1) {
          return await new Promise<{ data: unknown }>((resolve) => {
            losEersteVerzoekOp = (d) => resolve({ data: d });
          });
        }
        return { data: geldigOverzicht };
      }
      return { data: {} };
    };

    let renderFout: unknown = null;
    const origConsoleError = console.error;
    const consoleFouten: string[] = [];
    console.error = (...args: unknown[]) => {
      const s = args.map((x) => String(x)).join(' ');
      if (/Rendered more hooks|Rendered fewer hooks|Minified React error #310|Minified React error #300/i.test(s)) {
        consoleFouten.push(s);
      }
    };
    try {
      const { default: AdminAiPolicyView } = await import('../../src/BeheerAiBeleidWeergave');
      const hostKnoop = new TestDomKnoop(1, 'DIV', docObj);
      const r = createRoot(hostKnoop as unknown as Element, {
        onUncaughtError: (err) => { renderFout = err; },
        onCaughtError: (err) => { renderFout = err; },
      });
      // Фаза 1: data === null (перший рендер під час очікування відповіді)
      flushSync(() => {
        r.render(createElement(AdminAiPolicyView, { lang: 'uk', sourceOrigin: 'https://admin.tarasevych.com', tabContext: 'tab-test-1', dienst: 'admin' }));
      });
      await new Promise((res) => setTimeout(res, 15));
      // Фаза 2: перехід data === null -> data.staat === 'geldig' (де раніше падав React #310!)
      if (losEersteVerzoekOp) {
        (losEersteVerzoekOp as (v: unknown) => void)(geldigOverzicht);
      }
      await new Promise((res) => setTimeout(res, 30));
      // Фаза 3: повторне оновлення через подію vernieuw
      winObj.dispatchEvent(new CustomEvent('tsv:ai-beleid-nav', { detail: { actie: 'vernieuw' } }));
      await new Promise((res) => setTimeout(res, 30));
      const verzamelTekst = (k: TestDomKnoop): string =>
        (k.nodeType === 3 ? k.nodeValue : k.childNodes.length === 0 ? k.textContent : '') +
        k.childNodes.map(verzamelTekst).join('');
      const gerenderdeTekst = verzamelTekst(hostKnoop);
      flushSync(() => { r.unmount(); });
      await new Promise((res) => setTimeout(res, 25));

      check(
        '7.2: живий багатофазний перехід BeheerAiBeleidWeergave (data: null -> data.staat === "geldig" -> vernieuw) у React createRoot відмальовується без помилки React #310',
        renderFout === null &&
          consoleFouten.length === 0 &&
          verzoekTeller >= 2 &&
          gerenderdeTekst.includes('Доступ ШІ за вашим підписом') &&
          gerenderdeTekst.includes('Google Antigravity'),
        renderFout ? String((renderFout as Error)?.stack || renderFout) : consoleFouten.join('; ') || gerenderdeTekst.slice(0, 160),
      );
    } finally {
      console.error = origConsoleError;
      (clientApi as unknown as { post: typeof origPost }).post = origPost;
      for (const [k, v] of Object.entries(oudeGlobals)) {
        if (k === 'window' && v === undefined) {
          g.window = { event: undefined };
        } else if (v === undefined) {
          delete g[k];
        } else {
          g[k] = v;
        }
      }
    }
  }

  // 7.B: Вада №2 — відсутність хардкоду service: 'ai' у src/ai-ecosysteem/*, розпізнавання служби піддомену mcp/ai/hub/admin, захист 'anon:' та жива перевірка маршрутів пам'яті
  const ecoClientBestanden = [
    'src/ai-ecosysteem/GeheugenTakenPaneel.tsx',
    'src/ai-ecosysteem/GeheugenStroomPaneel.tsx',
    'src/ai-ecosysteem/AgentTelegramBotsPaneel.tsx',
    'src/ai-ecosysteem/AiEcosysteemPaneel.tsx',
    'src/ai-ecosysteem/werkstromen-client.ts',
  ];
  const ecoHardcodeFouten = ecoClientBestanden.filter((rel) =>
    /\bservice\s*:\s*['"]ai['"]/.test(readFileSync(path.join(root, rel), 'utf8')),
  );
  const sessieCtxMod = await import('../../src/ai-ecosysteem/sessie-context');
  {
    const g = globalThis as Record<string, unknown>;
    const oudeLoc = g.location;
    const oudeWin = g.window;
    const oudeSs = g.sessionStorage;
    try {
      g.window = { event: undefined };
      g.location = { hostname: 'mcp.tarasevych.com', origin: 'https://mcp.tarasevych.com', search: '' };
      const dienstMcp = sessieCtxMod.huidigeHostDienst('ai');
      const lichaamMcp = sessieCtxMod.ecosysteemSessieLichaam('ai');
      g.location = { hostname: 'ai.tarasevych.com', origin: 'https://ai.tarasevych.com', search: '' };
      const dienstAi = sessieCtxMod.huidigeHostDienst('ai');
      g.location = { hostname: 'hub.tarasevych.com', origin: 'https://hub.tarasevych.com', search: '' };
      const dienstHub = sessieCtxMod.huidigeHostDienst('ai');
      g.location = { hostname: 'admin.tarasevych.com', origin: 'https://admin.tarasevych.com', search: '' };
      const dienstAdmin = sessieCtxMod.huidigeHostDienst('ai');
      g.location = { hostname: 'localhost', origin: 'http://localhost:5173', search: '?service=mcp' };
      const dienstLocalMcp = sessieCtxMod.huidigeHostDienst('ai');

      const leesbareUk = sessieCtxMod.leesbareEcosysteemSessieFout(
        { response: { status: 403, data: { error: 'OWNER_API_SESSION_REQUIRED' } } },
        (uk) => uk,
      );
      const leesbareNl = sessieCtxMod.leesbareEcosysteemSessieFout(
        { response: { status: 403, data: { error: 'OWNER_API_SESSION_REQUIRED' } } },
        (_uk, nl) => nl,
      );

      check(
        '7.3: усі 5 клієнтських файлів src/ai-ecosysteem/* використовують динамічну службу піддомену (mcp/ai/hub/admin), префіксну перевірку anon:* і зрозуміле двомовне пояснення замість OWNER_API_SESSION_REQUIRED',
        ecoHardcodeFouten.length === 0 &&
          dienstMcp === 'mcp' &&
          lichaamMcp.service === 'mcp' &&
          lichaamMcp.sourceOrigin === 'https://mcp.tarasevych.com' &&
          dienstAi === 'ai' &&
          dienstHub === 'hub' &&
          dienstAdmin === 'admin' &&
          dienstLocalMcp === 'mcp' &&
          sessieCtxMod.isAnoniemScope('anon') === true &&
          sessieCtxMod.isAnoniemScope('anon:technisch') === true &&
          sessieCtxMod.isAnoniemScope('u-12345678') === false &&
          Boolean(leesbareUk && !leesbareUk.includes('OWNER_API_SESSION_REQUIRED')) &&
          Boolean(leesbareNl && !leesbareNl.includes('OWNER_API_SESSION_REQUIRED')),
        ecoHardcodeFouten.join(', ') || `${dienstMcp}/${dienstAi}/${dienstHub}/${dienstAdmin}`,
      );
    } finally {
      if (oudeLoc === undefined) delete g.location; else g.location = oudeLoc;
      g.window = oudeWin ?? { event: undefined };
      if (oudeSs === undefined) delete g.sessionStorage; else g.sessionStorage = oudeSs;
    }
  }

  {
    const testUser = { id: 'u-geheugen-mcp', status: 'approved', role: 'owner', entitlements: ['api-platform'] };
    // Строгий імітатор ownerRequireSession із перевіркою збігу body.service === hostService (як у backend/index.ts:ownerService)
    const strikteRequireSession = async (event: Record<string, unknown>, body: unknown) => {
      const host = String((event.headers as Record<string, string> | undefined)?.host ?? '').toLowerCase();
      const hostService = host.startsWith('mcp.')
        ? 'mcp'
        : host.startsWith('ai.')
          ? 'ai'
          : host.startsWith('hub.')
            ? 'hub'
            : host.startsWith('admin.')
              ? 'admin'
              : '';
      const bodyService = body && typeof body === 'object' ? String((body as Record<string, unknown>).service ?? '') : '';
      if (!hostService || bodyService !== hostService) {
        return { errorCode: 'OWNER_API_SESSION_REQUIRED' as const };
      }
      return { service: hostService, user: testUser };
    };
    const stroomRoutes = geheugenStroomRoutes({
      requireSession: strikteRequireSession as never,
      opslag: maakGeheugenInGeheugenOpslag(),
      ladeVan: async (userId) => ({ userId, ruimte: 'prive' }),
      limiet: async () => true,
    });
    const takenRoutes = geheugenTakenRoutes({
      requireSession: strikteRequireSession as never,
      opslag: maakTakenInGeheugenOpslag(),
      ladeVan: async (userId) => ({ userId, ruimte: 'prive' }),
      limiet: async () => true,
    });
    const ecoRoutes = aiEcosysteemRoutes({
      requireSession: strikteRequireSession as never,
      opslag: {
        overzicht: async () => ({ werkruimtes: [], contextItems: [], overdrachten: [], uitbreidingen: [] }),
        opslaanWerkruimte: async () => { throw new Error('ongebruikt'); },
        verwijderenWerkruimte: async () => false,
        opslaanContext: async () => { throw new Error('ongebruikt'); },
        verwijderenContext: async () => false,
        aanmakenOverdracht: async () => { throw new Error('ongebruikt'); },
        bijwerkenOverdracht: async () => null,
        opslaanUitbreiding: async () => { throw new Error('ongebruikt'); },
        verwijderenUitbreiding: async () => false,
      },
      ladeVan: async (userId) => ({ userId, ruimte: 'prive' }),
      limiet: async () => true,
    });

    const roepRoute = async (handler: unknown, host: string, service: string) =>
      (await (handler as (ctx: unknown) => Promise<{ statusCode: number; body: string }>)({
        event: { headers: { host, origin: `https://${host}` } },
        body: { service, sourceOrigin: `https://${host}` },
      }));

    const mcpStroomOk = await roepRoute(stroomRoutes['POST /api/owner/ai/geheugen/overzicht'][0], 'mcp.tarasevych.com', 'mcp');
    const mcpTakenOk = await roepRoute(takenRoutes['POST /api/owner/ai/geheugen/taken/overzicht'][0], 'mcp.tarasevych.com', 'mcp');
    const mcpEcoOk = await roepRoute(ecoRoutes['POST /api/owner/ai/ecosysteem/overzicht'][0], 'mcp.tarasevych.com', 'mcp');
    const aiStroomOk = await roepRoute(stroomRoutes['POST /api/owner/ai/geheugen/overzicht'][0], 'ai.tarasevych.com', 'ai');
    const aiTakenOk = await roepRoute(takenRoutes['POST /api/owner/ai/geheugen/taken/overzicht'][0], 'ai.tarasevych.com', 'ai');
    const adminStroomOk = await roepRoute(stroomRoutes['POST /api/owner/ai/geheugen/overzicht'][0], 'admin.tarasevych.com', 'admin');
    const adminTakenOk = await roepRoute(takenRoutes['POST /api/owner/ai/geheugen/taken/overzicht'][0], 'admin.tarasevych.com', 'admin');
    const oudMismatch = await roepRoute(takenRoutes['POST /api/owner/ai/geheugen/taken/overzicht'][0], 'mcp.tarasevych.com', 'ai');

    check(
      '7.4: маршрути /api/owner/ai/geheugen/overzicht, /api/owner/ai/geheugen/taken/overzicht та /api/owner/ai/ecosysteem/overzicht повертають 200 OK для mcp.tarasevych.com (service="mcp"), ai.tarasevych.com (service="ai") та admin.tarasevych.com (service="admin")',
      mcpStroomOk.statusCode === 200 &&
        mcpTakenOk.statusCode === 200 &&
        mcpEcoOk.statusCode === 200 &&
        aiStroomOk.statusCode === 200 &&
        aiTakenOk.statusCode === 200 &&
        adminStroomOk.statusCode === 200 &&
        adminTakenOk.statusCode === 200 &&
        oudMismatch.statusCode === 403,
      `mcp=${mcpStroomOk.statusCode}/${mcpTakenOk.statusCode}/${mcpEcoOk.statusCode}, ai=${aiStroomOk.statusCode}/${aiTakenOk.statusCode}, admin=${adminStroomOk.statusCode}/${adminTakenOk.statusCode}`,
    );

    if (process.env.DATABASE_URL) {
      const sys = getPool('systeem');
      const pgMemOwner = randomUUID();
      try {
        await sys.query(
          `INSERT INTO app.records (tbl, id, data)
           VALUES ('users', $1, $2::jsonb)`,
          [pgMemOwner, JSON.stringify({ id: pgMemOwner, ownerId: pgMemOwner, email: `mem-mcp-${pgMemOwner.slice(0, 8)}@tarasevych.com`, role: 'owner', status: 'approved', entitlements: ['api-platform'] })],
        );
        const pgRequireSession = async (event: Record<string, unknown>, body: unknown) => {
          const host = String((event.headers as Record<string, string> | undefined)?.host ?? '').toLowerCase();
          const hostService = host.startsWith('mcp.') ? 'mcp' : host.startsWith('ai.') ? 'ai' : '';
          const bodyService = body && typeof body === 'object' ? String((body as Record<string, unknown>).service ?? '') : '';
          if (!hostService || bodyService !== hostService) return { errorCode: 'OWNER_API_SESSION_REQUIRED' as const };
          return { service: hostService, user: { id: pgMemOwner, status: 'approved', role: 'owner', entitlements: ['api-platform'] } };
        };
        const pgStroomRoutes = geheugenStroomRoutes({ requireSession: pgRequireSession as never, limiet: async () => true });
        const pgTakenRoutes = geheugenTakenRoutes({ requireSession: pgRequireSession as never, limiet: async () => true });
        const pgMcpStroom = await roepRoute(pgStroomRoutes['POST /api/owner/ai/geheugen/overzicht'][0], 'mcp.tarasevych.com', 'mcp');
        const pgMcpTaken = await roepRoute(pgTakenRoutes['POST /api/owner/ai/geheugen/taken/overzicht'][0], 'mcp.tarasevych.com', 'mcp');
        const pgAiStroom = await roepRoute(pgStroomRoutes['POST /api/owner/ai/geheugen/overzicht'][0], 'ai.tarasevych.com', 'ai');
        const pgAiTaken = await roepRoute(pgTakenRoutes['POST /api/owner/ai/geheugen/taken/overzicht'][0], 'ai.tarasevych.com', 'ai');
        check(
          '7.4b (PostgreSQL): живі маршрути pgStroomOpslag та pgTakenOpslag повертають 200 OK і масиви вузлів/задач як із mcp.tarasevych.com (service="mcp"), так і з ai.tarasevych.com (service="ai")',
          pgMcpStroom.statusCode === 200 &&
            pgMcpTaken.statusCode === 200 &&
            pgAiStroom.statusCode === 200 &&
            pgAiTaken.statusCode === 200 &&
            Array.isArray(JSON.parse(pgMcpStroom.body).knopen) &&
            Array.isArray(JSON.parse(pgMcpTaken.body).taken),
          `pgMcp=${pgMcpStroom.statusCode}/${pgMcpTaken.statusCode}, pgAi=${pgAiStroom.statusCode}/${pgAiTaken.statusCode}`,
        );
      } finally {
        await sys.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [pgMemOwner]).catch(() => undefined);
      }
    }
  }

  // 7.C: Вада №3 — оновлений профіль AGENT_KLANT_PROFIELEN.antigravity, інформаційний блок у AgentDetailCentraal.tsx та чистота verbind-recepten.ts
  const agProfiel = AGENT_KLANT_PROFIELEN.antigravity;
  const agProfielTaalFouten = [
    ...taalFouten('antigravity.watKan', agProfiel.watKanUk, agProfiel.watKanNl),
    ...taalFouten('antigravity.beperking', agProfiel.beperkingUk, agProfiel.beperkingNl),
  ];
  const acRecept = recept('autoclaw');
  const acTaalwetFouten = [
    ...acRecept.knoppen.flatMap((k) => [...k.label, ...(k.uitleg ?? [])]),
    ...acRecept.stappen.flatMap((s) => [...s]),
  ].filter((s) => Boolean(taalwetOvertreding(s)));
  check(
    '7.5: AGENT_KLANT_PROFIELEN.antigravity містить актуальний опис OAuth 2.1 із PKCE, модуля mijn-ruimte, компактних назв і 5-рівневого керування правами на сайті, а AgentDetailCentraal виводить інформаційний заголовок замість тривоги про обмеження виробника',
    agProfiel.watKanUk.includes('OAuth 2.1 із PKCE') &&
      agProfiel.watKanUk.includes('компактними назвами інструментів') &&
      agProfiel.watKanUk.includes('mijn_ruimte_start_context') &&
      agProfiel.beperkingUk.includes('регулюється не виробником клієнта, а вашими налаштуваннями на сайті') &&
      agProfiel.beperkingNl.includes('wordt niet door de maker beperkt, maar door uw instellingen op de site geregeld') &&
      !agProfiel.beperkingUk.includes('доступні лише за активного технічного профілю власника') &&
      agProfielTaalFouten.length === 0 &&
      !taalwetOvertreding(agProfiel.watKanUk) &&
      !taalwetOvertreding(agProfiel.beperkingUk) &&
      detailBron.includes('Особливості підключення клієнта та керування правами') &&
      detailBron.includes('Koppelingskenmerken en rechtenbeheer') &&
      detailBron.includes('data-agent-koppelingskenmerken={slug}') &&
      !detailBron.includes('Обмеження виробника та ручні кроки:') &&
      acTaalwetFouten.length === 0,
    agProfielTaalFouten.join('; ') || acTaalwetFouten.join('; '),
  );

  // ================================================================ 8. Перевірка відсутності CRLF (\r\n) та заборонених літер у змінених файлах EENHEID-003
  const gewijzigdePaden = [
    'shared/connector-v2/namen.ts',
    'shared/mcp-klant-model.ts',
    'shared/agenten-systeem-model.ts',
    'backend/site-aanroep.ts',
    'backend/uitrol-github-ontvangen.ts',
    'backend/uitrol-goedkeuring.ts',
    'backend/connector-v2.ts',
    'backend/connectors-hulpmiddelen.ts',
    'backend/mcp-start-context.ts',
    'backend/agenten-systeem.ts',
    'backend/ai-ecosysteem.ts',
    'backend/ai-werkruimte.ts',
    'backend/geheugen-stroom.ts',
    'backend/geheugen-agent-bots.ts',
    'backend/mcp-klant-routes.ts',
    'backend/mcp-console.ts',
    'src/BeheerAiBeleidWeergave.tsx',
    'src/meldingen/ecosysteem/MeldingInstellingenVenster.tsx',
    'src/github/ActiesEnUitgavenPaneel.tsx',
    'src/mail/MailGroepLezerInhoud.tsx',
    'src/ai-ecosysteem/sessie-context.ts',
    'src/ai-ecosysteem/GeheugenTakenPaneel.tsx',
    'src/ai-ecosysteem/GeheugenStroomPaneel.tsx',
    'src/ai-ecosysteem/AgentTelegramBotsPaneel.tsx',
    'src/ai-ecosysteem/AiEcosysteemPaneel.tsx',
    'src/ai-ecosysteem/werkstromen-client.ts',
    'src/agenten-gegevens.ts',
    'src/agenten/verbind-recepten.ts',
    'src/connector-v2/KoppelStappenplan.tsx',
    'src/telegram-centrum/TelegramCentrumPagina.tsx',
    'src/uitrol/typen.ts',
    'src/uitrol/Goedkeuring.tsx',
    'src/uitrol/recent-v3/uitrol-recent-v3-merk.tsx',
    'src/uitrol/recent-v3/uitrol-recent-v3-adapter.ts',
    'src/agenten/centraal/AgentDetailCentraal.tsx',
    'src/connector-v2/ConnectorsTab.tsx',
    'src/agenten/VaardighedenBeheer.tsx',
    '.agents/skills/mijn-ruimte/scripts/mijn-ruimte',
    'tests/eenheid/hulp/taalcontrole.ts',
    'tests/eenheid/connector-browser-gelijk-20261022.test.ts',
    'tests/eenheid/eenheid-001-context-en-externe-mcp.test.ts',
    'tests/eenheid/eenheid-003-gereedheid-taal-begeleiding.test.ts',
  ];
  const crlfBestanden: string[] = [];
  const russischeLettersBestanden: string[] = [];
  for (const rel of gewijzigdePaden) {
    const inhoud = readFileSync(path.join(root, rel), 'utf8');
    if (inhoud.includes('\r')) crlfBestanden.push(rel);
    if (/[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/.test(inhoud)) {
      russischeLettersBestanden.push(rel);
    }
  }
  check(
    `8.1: усі ${gewijzigdePaden.length} змінених/створених файлів EENHEID-003 мають винятково LF (\\n) і 0 заборонених літер (${[...crlfBestanden, ...russischeLettersBestanden].join(', ') || 'OK'})`,
    crlfBestanden.length === 0 && russischeLettersBestanden.length === 0,
  );

  await closePool().catch(() => undefined);
  return einde();
}
