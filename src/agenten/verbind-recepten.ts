// «Підключити <ШІ>» — ÉÉN recept per AI-client, actueel (oktober 2026), eerlijk over wat er wel en niet in één klik kan.
//
// Klacht van de eigenaar (20.10.2026): «інтерфейс для підключення всіх ШІ-агентів пропав, немає можливості інтегрувати повноцінне
// підключення з сайтами виробників». De pagina van één agent toonde zijn adres en de rechtenkiezer, maar geen grote knop en geen
// stappen voor juist DIE client. Hier staat per client:
//   • de knop die het meest «in één klik» is dat de maker ECHT aanbiedt (deeplink van Cursor en VS Code, kopieerbare opdracht
//     van Claude Code, de instellingenpagina van claude.ai en ChatGPT);
//   • de stappen daarna, in gewone woorden;
//   • een eerlijke grens waar de maker geen eigen MCP-server toelaat (consumenten-Gemini, Grok) — dan geen verzonnen knop.
// Het adres komt ALTIJD uit agentUrl(slug) (shared/connector-v2/agenten.ts): nooit /mcp, nooit /ai/<agent>, nooit een token
// plakken waar OAuth bestaat (de site registreert clients zelf: Dynamic Client Registration, RFC 7591).
// Puur: geen React, geen DOM (btoa/encodeURIComponent bestaan in de browser én in node ≥ 16) — de test leest dit ook.
import { agentUrl, type AgentSlug } from '../../shared/connector-v2/agenten';

import { CURSOR_DASHBOARD_PLUGINS, CURSOR_LOKALE_MAP, CURSOR_PLUGIN_REPO, cursorLokaleOpdracht } from '../../shared/connector-v2/koppelaar-cursor';
export type Tweetalig = readonly [uk: string, nl: string];
// 'sleutel' (03.12.2026, ZCode): de knop maakt bij de site een handmatige sleutel tvh_ voor deze ene agent en toont hem één keer.
export type KnopSoort = 'deeplink' | 'web' | 'opdracht' | 'config' | 'sleutel';
export type ReceptKnop = {
  soort: KnopSoort;
  /** Wat er op de grote knop staat. */
  label: Tweetalig;
  /** deeplink/web: het adres dat de knop opent (nieuw tabblad voor web). */
  href?: string;
  /** opdracht/config: de tekst die de knop op het klembord zet. */
  kopieer?: string;
  /** Korte toelichting onder de knop. */
  uitleg?: Tweetalig;
};
export type Recept = {
  slug: AgentSlug;
  /** De naam van de MCP-server zoals de client hem toont. */
  serverNaam: string;
  /** Grote knop(pen): de eerste is de hoofdknop. Leeg = de maker heeft geen weg (zie `grens`). */
  knoppen: ReceptKnop[];
  /** De stappen na de knop, voor een mens. */
  stappen: Tweetalig[];
  /** Eerlijke grens: wat deze client (nog) niet kan. */
  grens?: Tweetalig;
  /** Wat de maker vraagt (abonnement, rol), zodat niemand vergeefs probeert. */
  vereist?: Tweetalig;
};

export const SERVER_NAAM = 'mijn-ruimte';

/** Base64-url van een UTF-8-tekst, zoals de deeplink van Cursor hem verwacht (gewone base64, geen url-variant). */
export function base64(tekst: string): string {
  const bytes = new TextEncoder().encode(tekst);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Cursor: cursor://anysphere.cursor-deeplink/mcp/install?name=<naam>&config=<base64 van {"url": …}> (officiële «Add to Cursor»-knop). */
export const cursorDeeplink = (slug: AgentSlug) => `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(SERVER_NAAM)}&config=${encodeURIComponent(base64(JSON.stringify({ url: agentUrl(slug) })))}`;
/** VS Code (Copilot): vscode:mcp/install?<url-gecodeerde JSON {name,type:'http',url}> (officiële «Install in VS Code»-knop). */
export const vscodeDeeplink = (slug: AgentSlug, insiders = false) => `${insiders ? 'vscode-insiders' : 'vscode'}:mcp/install?${encodeURIComponent(JSON.stringify({ name: SERVER_NAAM, type: 'http', url: agentUrl(slug) }))}`;
/** Claude Code: één opdracht in de terminal; OAuth gebeurt in de browser bij het eerste gebruik (/mcp in Claude Code). */
export const claudeCodeOpdracht = (slug: AgentSlug) => `claude mcp add --transport http ${SERVER_NAAM} ${agentUrl(slug)}`;
/** De lokale serverinstelling en de OAuth-aanmelding zijn twee afzonderlijke stappen. */
export const codexCliOpdracht = (slug: AgentSlug) => `codex mcp add ${SERVER_NAAM} --url ${agentUrl(slug)}`;
const codexAanmelden = `codex mcp login ${SERVER_NAAM}`;
const codexControleren = `codex mcp get ${SERVER_NAAM}`;
export const codexTomlConfig = (slug: AgentSlug) => `[mcp_servers.${SERVER_NAAM}]\nurl = "${agentUrl(slug)}"\n`;
/** Gemini CLI: ~/.gemini/settings.json → mcpServers.<naam>.httpUrl (OAuth wordt automatisch ontdekt, RFC 9728). */
export const geminiCliConfig = (slug: AgentSlug) => JSON.stringify({ mcpServers: { [SERVER_NAAM]: { httpUrl: agentUrl(slug) } } }, null, 2);
/**
 * Antigravity (bron: antigravity.google/docs/mcp.md, gelezen 03.12.2026): ~/.gemini/config/mcp_config.json (globaal) of
 * <werkruimte>/.agents/mcp_config.json → mcpServers.<naam>.serverUrl. NIET httpUrl en NIET ~/.gemini/settings.json: dat is de vorm
 * van Gemini CLI en Antigravity leest hem niet. Streamable HTTP; OAuth wordt zelf ontdekt (RFC 9728) en dynamisch geregistreerd.
 */
export const antigravityConfig = (slug: AgentSlug) => JSON.stringify({ mcpServers: { [SERVER_NAAM]: { serverUrl: agentUrl(slug) } } }, null, 2);
/** Antigravity: canonieke opslagplaats van Mijn Ruimte (.agents/skills/, /mr en de Verbind-brug). */
export const ANTIGRAVITY_REPO_URL = 'https://github.com/Tarasevych/hub';
export const ANTIGRAVITY_PLUGIN_URL = ANTIGRAVITY_REPO_URL;
export const antigravityVerbindOpdracht = (slug: AgentSlug = 'antigravity') =>
  `node .agents/skills/mijn-ruimte/scripts/mijn-ruimte Verbind --url ${agentUrl(slug)}`;
export const antigravityPluginOpdracht = () => antigravityVerbindOpdracht('antigravity');
// ZCode (Z.ai, 03.12.2026): ~/.zcode/cli/config.json of <project>/.zcode/config.json → mcp.servers → { type: 'http', url, headers }.
// Bron: https://zcode.z.ai/en/docs/mcp-services. De sleutel staat er alleen in als de mens hem zelf net maakte (knop 'sleutel').
export const ZCODE_SLEUTEL_PLEK = 'tvh_ВСТАВТЕ_КЛЮЧ';
export const ZCODE_DOCS_URL = 'https://zcode.z.ai/en/docs/mcp-services';
/** Wat ZCode in «Add plugin marketplace» als bron aanneemt (GitHub owner/repo). */
export const ZCODE_MARKT = 'Tarasevych/mijn-ruimte-antigravity';
export const zcodeConfig = (slug: AgentSlug, sleutel: string = ZCODE_SLEUTEL_PLEK) =>
  JSON.stringify({ mcp: { servers: { [SERVER_NAAM]: { type: 'http', url: agentUrl(slug), headers: { Authorization: `Bearer ${sleutel}` } } } } }, null, 2);
/** Gewone mcp.json (Cursor, Cline en andere clients die een bestand lezen). */
export const mcpJsonConfig = (slug: AgentSlug) => JSON.stringify({ mcpServers: { [SERVER_NAAM]: { url: agentUrl(slug) } } }, null, 2);
/** Windsurf (Cascade): ~/.codeium/windsurf/mcp_config.json → mcpServers.<naam>.serverUrl. */
export const windsurfConfig = (slug: AgentSlug) => JSON.stringify({ mcpServers: { [SERVER_NAAM]: { serverUrl: agentUrl(slug) } } }, null, 2);
/** Cline / Roo Code: cline_mcp_settings.json → mcpServers.<naam> з type: streamableHttp. */
export const clineConfig = (slug: AgentSlug) => JSON.stringify({ mcpServers: { [SERVER_NAAM]: { type: 'streamableHttp', url: agentUrl(slug) } } }, null, 2);
/** OpenCode: ~/.config/opencode/opencode.json → mcp.<naam> з type: remote та OAuth. */
export const opencodeConfig = (slug: AgentSlug) => JSON.stringify({ $schema: 'https://opencode.ai/config.json', mcp: { [SERVER_NAAM]: { type: 'remote', url: agentUrl(slug), enabled: true, oauth: {} } } }, null, 2);
export const opencodeCliOpdracht = (slug: AgentSlug) => `opencode mcp add ${SERVER_NAAM} --url ${agentUrl(slug)}`;

export const CLAUDE_CONNECTORS_URL = 'https://claude.ai/settings/connectors';
// ChatGPT (25.10.2026, nagekeken in developers.openai.com/api/docs/guides/developer-mode): het menu heet nu «Settings → Apps»,
// maar de handleiding van OpenAI zelf linkt «Settings → Apps» nog naar #settings/Connectors en «Advanced settings → Developer
// mode» naar #settings/Connectors/Advanced. Dus deze twee adressen, geen verzonnen nieuwe.
export const CHATGPT_CONNECTORS_URL = 'https://chatgpt.com/#settings/Connectors';
export const CHATGPT_GEAVANCEERD_URL = 'https://chatgpt.com/#settings/Connectors/Advanced';
// Microsoft Copilot Studio (16.11.2026): het adres uit Microsoft Learn; de consumentenversie copilot.microsoft.com kent geen eigen MCP.
export const COPILOT_STUDIO_URL = 'https://copilotstudio.microsoft.com';

const PLAK = (naam: string): Tweetalig => [`Вставте адресу конектора (вона скопійована кнопкою вище) у ${naam}.`, `Plak het connectoradres (de knop hierboven kopieert het) in ${naam}.`];
const DOZVIL: Tweetalig = ['Клієнт відкриє цей сайт у вікні «Дозволити»: ви вже ввійшли — перевірте дозволи й натисніть «Дозволити». Жодного client id чи маркера доступу вводити не треба: сайт реєструє клієнта сам.', 'De client opent deze site in het venster «Toestaan»: u bent al aangemeld — controleer de rechten en klik «Toestaan». Geen client-id of toegangssleutel nodig: de site registreert de client zelf.'];
const KLAAR: Tweetalig = ['Готово: підключення з’явиться вгорі цієї сторінки зі станом і датою; відкликати можна будь-коли.', 'Klaar: de koppeling verschijnt bovenaan deze pagina met stand en datum; intrekken kan altijd.'];

/** KOPPELAAR-CURSOR-001: welke vlaggen het recept kent. Zonder opties (of met de vlag uit) blijft elk recept zoals in de vorige uitgave. */
export type ReceptOpties = { cursorV1?: boolean };

/**
 * KOPPELAAR-CURSOR-001 (03.12.2026, vlag koppelaar-cursor-v1): het recept voor Cursor met de plug-in. Bronnen: cursor.com/docs/plugins
 * (Team marketplaces, Import from a repository; lokaal ~/.cursor/plugins/local), cursor.com/docs/context/mcp (url, OAuth, vaste
 * terugkeeradressen), cursor.com/docs/context/mcp/install-links (deeplink). De hoofdknop is een webadres: werkt ook op de telefoon.
 */
export function cursorReceptV1(): Recept {
  const slug: AgentSlug = 'cursor';
  return {
    slug, serverNaam: SERVER_NAAM,
    knoppen: [
      { soort: 'web', label: ['Відкрити кабінет Cursor', 'Dashboard van Cursor openen'], href: CURSOR_DASHBOARD_PLUGINS, uitleg: ['Кабінет Cursor → Plugins & MCPs → Team marketplaces → New marketplace → Import from a repository. Працює на тарифах Teams і Enterprise.', 'Dashboard van Cursor → Plugins & MCPs → Team marketplaces → New marketplace → Import from a repository. Werkt op Teams en Enterprise.'] },
      { soort: 'opdracht', label: ['Скопіювати адресу репозиторію плагіна', 'Adres van de plug-inrepository kopiëren'], kopieer: CURSOR_PLUGIN_REPO, uitleg: ['Вставте цю адресу в «Import from a repository». У репозиторії два плагіни: mijn-ruimte (вхід OAuth) і mijn-ruimte-sleutel (ключ для хмарних агентів).', 'Plak dit adres in «Import from a repository». De repository bevat twee plug-ins: mijn-ruimte (OAuth) en mijn-ruimte-sleutel (sleutel voor cloudagenten).'] },
      { soort: 'deeplink', label: ['Лише сервер MCP (один клік)', 'Alleen de MCP-server (één klik)'], href: cursorDeeplink(slug), uitleg: ['Без плагіна: Cursor на комп\'ютері відкриється й запропонує встановити сервер «mijn-ruimte».', 'Zonder plug-in: Cursor op de computer opent en stelt voor de server «mijn-ruimte» te installeren.'] },
      { soort: 'opdracht', label: ['Скопіювати команду для плагіна на своєму комп\'ютері', 'Opdracht voor de plug-in op uw eigen computer kopiëren'], kopieer: cursorLokaleOpdracht(), uitleg: [`Без тарифу команди: команда кладе плагін у ${CURSOR_LOKALE_MAP}; потім у Cursor виконайте Developer: Reload Window.`, `Zonder teamabonnement: de opdracht zet de plug-in in ${CURSOR_LOKALE_MAP}; voer daarna in Cursor Developer: Reload Window uit.`] },
      { soort: 'sleutel', label: ['Створити ключ для Cursor', 'Sleutel voor Cursor maken'], uitleg: ['Ключ tvh_ показують один раз. Він діє лише на адресі /cursor, 30 днів, і дає лише безпечне читання приватного простору. Вводьте його лише в кабінеті Cursor: плагін mijn-ruimte-sleutel → Configure.', 'De tvh_-sleutel wordt één keer getoond. Hij werkt alleen op /cursor, 30 dagen, en geeft alleen veilig lezen in de privéruimte. Vul hem alleen in het dashboard van Cursor in: plug-in mijn-ruimte-sleutel → Configure.'] },
    ],
    stappen: [
      [`Натисніть «Відкрити кабінет Cursor» → Team marketplaces → New marketplace → Import from a repository → вставте ${CURSOR_PLUGIN_REPO} → задайте доступ → збережіть.`, `Klik «Dashboard van Cursor openen» → Team marketplaces → New marketplace → Import from a repository → plak ${CURSOR_PLUGIN_REPO} → stel de toegang in → bewaar.`],
      ['У Cursor відкрийте Customize → знайдіть «Mijn Ruimte» → Install → оберіть «користувач».', 'Open in Cursor Customize → zoek «Mijn Ruimte» → Install → kies «gebruiker».'],
      ['Біля сервера plugin-mijn-ruimte-mijn-ruimte натисніть вхід: Cursor відкриє цей сайт.', 'Klik bij de server plugin-mijn-ruimte-mijn-ruimte op aanmelden: Cursor opent deze site.'],
      DOZVIL,
      ['Для хмарних агентів Cursor: створіть ключ кнопкою вище й вставте його в кабінеті Cursor у плагін mijn-ruimte-sleutel → Configure.', 'Voor cloudagenten van Cursor: maak een sleutel met de knop hierboven en vul hem in het dashboard van Cursor in bij de plug-in mijn-ruimte-sleutel → Configure.'],
      KLAAR,
    ],
    grens: ['Чесно: ринки команди в кабінеті Cursor є лише на тарифах Teams і Enterprise. Без них — плагін на своєму комп\'ютері (команда вище) або лише сервер MCP одним кліком. В офіційний ринок Cursor плагін потрапляє лише після перевірки командою Cursor.', 'Eerlijk: teammarkten in het dashboard van Cursor bestaan alleen op Teams en Enterprise. Anders: de plug-in op uw eigen computer (opdracht hierboven) of alleen de MCP-server met één klik. In de officiële markt van Cursor komt de plug-in pas na beoordeling door Cursor.'],
    vereist: ['Працює, коли власник увімкнув прапорець koppelaar-cursor-v1: технічний профіль → смуга технічного режиму → «Перемикачі функцій». Тоді для Cursor діють лише дві документовані адреси повернення входу.', 'Werkt als de eigenaar de vlag koppelaar-cursor-v1 aanzette: technisch profiel → technische balk → «Functieschakelaars». Dan gelden voor Cursor alleen de twee gedocumenteerde terugkeeradressen.'],
  };
}

export function recept(slug: AgentSlug, opties: ReceptOpties = {}): Recept {
  if (slug === 'cursor' && opties.cursorV1) return cursorReceptV1();
  const url = agentUrl(slug);
  switch (slug) {
    case 'claude': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'web', label: ['Відкрити Claude → Connectors', 'Claude → Connectors openen'], href: CLAUDE_CONNECTORS_URL, uitleg: ['claude.ai і Claude Desktop: Settings → Connectors → «Add custom connector».', 'claude.ai en Claude Desktop: Settings → Connectors → «Add custom connector».'] },
        { soort: 'opdracht', label: ['Скопіювати команду для Claude Code', 'Opdracht voor Claude Code kopiëren'], kopieer: claudeCodeOpdracht(slug), uitleg: ['Термінал: одна команда; при першому зверненні Claude Code відкриє браузер для входу.', 'Terminal: één opdracht; bij het eerste gebruik opent Claude Code de browser om aan te melden.'] },
      ],
      stappen: [
        [`У Claude: Settings → Connectors → «Add custom connector» → Name: будь-яка, Remote MCP server URL: ${url}. Поля OAuth client id / secret лишіть порожніми.`, `In Claude: Settings → Connectors → «Add custom connector» → Name: naar keuze, Remote MCP server URL: ${url}. OAuth client-id / secret leeg laten.`],
        ['Натисніть «Add», потім «Connect» біля нового конектора.', 'Klik «Add» en daarna «Connect» bij de nieuwe connector.'],
        DOZVIL, KLAAR,
      ],
      vereist: ['Власні конектори в claude.ai доступні на платних планах (Pro/Max/Team/Enterprise); Claude Code — на будь-якому плані з Claude Code.', 'Eigen connectors in claude.ai bestaan op de betaalde plannen (Pro/Max/Team/Enterprise); Claude Code op elk plan met Claude Code.'],
    };
    // 25.10.2026 — volgens OpenAI (developer mode-handleiding + help-artikel 12584461, oktober 2026): «Connectors» heet nu «Apps»;
    // eerst Developer mode aan onder Settings → Apps → Advanced settings, dan «Create app» naast Advanced settings (die knop bestaat
    // alleen in Developer mode); OAuth met dynamic client registration (geen client-id/secret); in een nieuw gesprek de app kiezen in
    // het menu met hulpmiddelen of hem noemen. Alleen ChatGPT op het web; volledige MCP met schrijven is bèta voor Business/Enterprise/Edu.
    case 'gpt': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'web', label: ['Відкрити ChatGPT → Settings → Apps', 'ChatGPT → Settings → Apps openen'], href: CHATGPT_CONNECTORS_URL, uitleg: ['Лише ChatGPT у браузері (chatgpt.com): Settings → Apps. У мобільних застосунках ChatGPT власних застосунків (MCP) немає.', 'Alleen ChatGPT in de browser (chatgpt.com): Settings → Apps. In de mobiele ChatGPT-apps bestaan eigen apps (MCP) niet.'] },
      ],
      stappen: [
        // Eén grote knop (Settings → Apps); de directe weg naar de schakelaar staat als adres in de stap (geen tweede, kleine knop).
        [`Увімкніть режим розробника: Settings → Apps → Advanced settings → «Developer mode» (пряма адреса з довідки OpenAI: ${CHATGPT_GEAVANCEERD_URL}).`, `Zet de ontwikkelaarsmodus aan: Settings → Apps → Advanced settings → «Developer mode» (direct adres uit de handleiding van OpenAI: ${CHATGPT_GEAVANCEERD_URL}).`],
        [`Натисніть «Create app» поруч із Advanced settings (кнопка є лише в режимі розробника): Name — будь-яка, адреса MCP-сервера — ${url}, Authentication — OAuth. Client id / secret не потрібні: ChatGPT реєструється на сайті сам (dynamic client registration).`, `Klik «Create app» naast Advanced settings (die knop is er alleen in de ontwikkelaarsmodus): Name naar keuze, adres van de MCP-server ${url}, Authentication OAuth. Geen client-id / secret nodig: ChatGPT registreert zich zelf bij de site (dynamic client registration).`],
        DOZVIL,
        ['У новій розмові виберіть цей застосунок у меню інструментів («+» → Developer mode) або прямо назвіть його в запиті — інакше ChatGPT його не викликатиме.', 'Kies de app in een nieuw gesprek in het menu met hulpmiddelen («+» → Developer mode) of noem hem gewoon in uw vraag — anders roept ChatGPT hem niet aan.'],
        KLAAR,
      ],
      // 8.3: eerlijk over de plannen (OpenAI, oktober 2026). Op Plus/Pro kunnen schrijvende hulpmiddelen uitvallen; lezen werkt.
      vereist: [
        'Лише ChatGPT у браузері, плани Pro, Plus, Business, Enterprise або Education; у мобільних застосунках ChatGPT і в безкоштовному плані цього немає. За даними OpenAI (жовтень 2026), повний MCP із діями запису та змін — бета лише для Business і Enterprise/Edu (у Business режим розробника вмикає адміністратор, в Enterprise/Edu адміністратор надає доступ), а Pro підключає MCP лише з правами читання. Тож на Plus/Pro інструменти, що пишуть або змінюють (лист, файл, команда), у ChatGPT можуть не працювати; читання працює.',
        'Alleen ChatGPT in de browser, met Pro, Plus, Business, Enterprise of Education; in de mobiele ChatGPT-apps en in het gratis plan bestaat dit niet. Volgens OpenAI (oktober 2026) is volledige MCP met schrijf- en wijzigacties een bèta voor alleen Business en Enterprise/Edu (in Business zet een beheerder de ontwikkelaarsmodus aan, in Enterprise/Edu geeft een beheerder toegang), en Pro koppelt MCP alleen met leesrechten. Op Plus/Pro werken hulpmiddelen die schrijven of wijzigen (mail, bestand, opdracht) in ChatGPT dus mogelijk niet; lezen werkt wel.',
      ],
    };
    case 'codex': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'opdracht', label: ['Скопіювати команду додавання', 'Opdracht voor toevoegen kopiëren'], kopieer: codexCliOpdracht(slug) },
        { soort: 'opdracht', label: ['Скопіювати команду входу', 'Aanmeldopdracht kopiëren'], kopieer: codexAanmelden },
        { soort: 'opdracht', label: ['Скопіювати команду перевірки', 'Controleopdracht kopiëren'], kopieer: codexControleren },
        { soort: 'config', label: ['Скопіювати блок для config.toml', 'Blok voor config.toml kopiëren'], kopieer: codexTomlConfig(slug) },
      ],
      stappen: [
        [`Якщо сервер уже додано, перевірте його адресу командою «${codexControleren}». Для першого підключення виконайте в терміналі «${codexCliOpdracht(slug)}» або додайте блок у ~/.codex/config.toml.`,
          `Staat de server er al? Controleer het adres met «${codexControleren}». Voer voor een nieuwe koppeling «${codexCliOpdracht(slug)}» uit in de terminal of voeg het blok toe aan ~/.codex/config.toml.`],
        [`Якщо браузер не відкрився або потрібно ввійти знову, виконайте «${codexAanmelden}».`,
          `Opent de browser niet of wilt u zich opnieuw aanmelden? Voer dan ${codexAanmelden} uit.`],
        ['У браузері перевірте обліковий запис і дозволи. Якщо погоджуєтеся, натисніть «Дозволити».',
          'Controleer in de browser het account en de rechten. Klik op «Toestaan» als u akkoord gaat.'],
        ['Поверніться до картки Codex і натисніть «Оновити стан». У розділі «Стан» перевірте, які інструменти доступні. Технічний доступ надається окремо.',
          'Ga terug naar Codex en klik op «Vernieuwen». Bekijk bij «Status» welke hulpmiddelen beschikbaar zijn. Technische toegang wordt apart verleend.'],
      ],
      vereist: ['Працює у відкритому клієнті OpenAI Codex CLI та в розширенні Codex для середовища розробки з вашою підпискою ChatGPT або власним ключем OpenAI.', 'Werkt in de open OpenAI Codex CLI en in de Codex-extensie voor uw IDE met uw ChatGPT-abonnement of uw eigen OpenAI-sleutel.'],
    };
    case 'cursor': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'deeplink', label: ['Додати в Cursor (один клік)', 'Toevoegen aan Cursor (één klik)'], href: cursorDeeplink(slug), uitleg: ['Офіційне посилання «Add to Cursor»: Cursor відкриється й запропонує встановити сервер.', 'De officiële «Add to Cursor»-link: Cursor opent en stelt voor de server te installeren.'] },
        { soort: 'config', label: ['Скопіювати mcp.json', 'mcp.json kopiëren'], kopieer: mcpJsonConfig(slug), uitleg: ['Запасний шлях: Settings → Tools & MCP → «New MCP server» → вставте цей JSON у mcp.json.', 'Reserveweg: Settings → Tools & MCP → «New MCP server» → plak deze JSON in mcp.json.'] },
      ],
      stappen: [
        ['Натисніть кнопку: Cursor спитає, чи встановити MCP-сервер «mijn-ruimte». Підтвердьте.', 'Klik op de knop: Cursor vraagt of hij de MCP-server «mijn-ruimte» mag installeren. Bevestig.'],
        ['У списку MCP біля сервера з’явиться «Needs login» → натисніть, Cursor відкриє браузер.', 'In de MCP-lijst staat bij de server «Needs login» → klik, Cursor opent de browser.'],
        DOZVIL, KLAAR,
      ],
    };
    case 'copilot': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'deeplink', label: ['Встановити у VS Code (один клік)', 'Installeren in VS Code (één klik)'], href: vscodeDeeplink(slug), uitleg: ['Офіційне посилання «Install in VS Code» для Copilot (agent mode).', 'De officiële «Install in VS Code»-link voor Copilot (agent mode).'] },
        { soort: 'deeplink', label: ['VS Code Insiders', 'VS Code Insiders'], href: vscodeDeeplink(slug, true) },
      ],
      stappen: [
        ['VS Code відкриється й спитає, чи додати MCP-сервер «mijn-ruimte» (HTTP). Підтвердьте — він потрапить у mcp.json.', 'VS Code opent en vraagt of hij de MCP-server «mijn-ruimte» (HTTP) mag toevoegen. Bevestig — hij komt in mcp.json.'],
        ['Запустіть сервер (Start) — VS Code запропонує «Allow» для входу через браузер.', 'Start de server (Start) — VS Code stelt «Allow» voor om via de browser aan te melden.'],
        DOZVIL,
        ['Copilot у github.com (coding agent): Repository → Settings → Copilot → Coding agent → MCP configuration — той самий JSON з полем "url".', 'Copilot op github.com (coding agent): Repository → Settings → Copilot → Coding agent → MCP configuration — dezelfde JSON met het veld "url".'],
        KLAAR,
      ],
      // 16.11.2026: het adres /copilot is nu van Microsoft Copilot; GitHub Copilot heeft /githubcopilot. Wie VS Code eerder koppelde, moet opnieuw.
      grens: [
        `Адреса GitHub Copilot тепер ${url} (раніше закінчувалась на /copilot — та адреса відтепер належить Microsoft Copilot). Якщо ви підключали VS Code раніше, додайте сервер заново кнопкою вище: старе підключення за старою адресою більше не працює.`,
        `Het adres van GitHub Copilot is nu ${url} (vroeger eindigde het op /copilot — dat adres is voortaan van Microsoft Copilot). Koppelde u VS Code eerder, voeg de server dan opnieuw toe met de knop hierboven: de oude koppeling op het oude adres werkt niet meer.`,
      ],
    };
    case 'gemini': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'config', label: ['Скопіювати settings.json для Gemini CLI', 'settings.json voor Gemini CLI kopiëren'], kopieer: geminiCliConfig(slug), uitleg: ['Gemini CLI (термінал): ~/.gemini/settings.json → mcpServers. Вхід OAuth CLI знаходить сам.', 'Gemini CLI (terminal): ~/.gemini/settings.json → mcpServers. De OAuth-aanmelding vindt de CLI zelf.'] },
      ],
      stappen: [
        ['Вставте JSON у ~/.gemini/settings.json (або об’єднайте з наявним mcpServers) і перезапустіть gemini.', 'Plak de JSON in ~/.gemini/settings.json (of voeg hem bij de bestaande mcpServers) en start gemini opnieuw.'],
        ['У CLI: /mcp auth mijn-ruimte — відкриється браузер.', 'In de CLI: /mcp auth mijn-ruimte — de browser opent.'],
        DOZVIL, KLAAR,
      ],
      grens: ['Чесно: споживчий застосунок Gemini (gemini.google.com, мобільний Gemini) станом на жовтень 2026 не дає додати власний MCP-сервер — кнопки «відкрити Gemini» тут нема, бо вона нічого б не підключила. Працює Gemini CLI (і Code Assist у VS Code через той самий settings.json).', 'Eerlijk: de consumenten-app Gemini (gemini.google.com, mobiele Gemini) laat in oktober 2026 geen eigen MCP-server toe — er staat hier geen knop «Gemini openen», want die zou niets koppelen. Gemini CLI werkt wel (en Code Assist in VS Code via hetzelfde settings.json).'],
    };
    case 'grok': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'config', label: ['Скопіювати mcp.json', 'mcp.json kopiëren'], kopieer: mcpJsonConfig(slug), uitleg: ['Для клієнтів і агентів на моделях xAI, що читають mcp.json (наприклад, Grok CLI, редактори з підтримкою MCP).', 'Voor clients en agents op xAI-modellen die mcp.json lezen (bijvoorbeeld Grok CLI, editors met MCP-ondersteuning).'] },
      ],
      stappen: [
        ['Якщо у вашій версії Grok є поле «Custom MCP server / Add connector» — вставте адресу вище; клієнт сам пройде вхід OAuth.', 'Heeft uw versie van Grok een veld «Custom MCP server / Add connector» — plak dan het adres hierboven; de client doorloopt zelf de OAuth-aanmelding.'],
        DOZVIL, KLAAR,
      ],
      grens: ['Чесно: у споживчому Grok (grok.com, застосунок X) станом на жовтень 2026 немає поля для власного MCP-сервера з OAuth — тут нема кнопки «відкрити Grok», бо вона нічого б не підключила. Якщо клієнт на моделі Grok приймає лише заголовок Authorization, створіть ключ доступу в розділі «Ключі доступу» нижче.', 'Eerlijk: consumenten-Grok (grok.com, de X-app) heeft in oktober 2026 geen veld voor een eigen MCP-server met OAuth — er staat hier geen knop «Grok openen», want die zou niets koppelen. Neemt een client op een Grok-model alleen een Authorization-kop aan, maak dan hieronder bij «Toegangssleutels» een toegangssleutel aan.'],
    };
    case 'antigravity': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'config', label: ['Скопіювати mcp_config.json для Antigravity', 'mcp_config.json voor Antigravity kopiëren'], kopieer: antigravityConfig(slug), uitleg: ['Глобальний файл "~/.gemini/config/mcp_config.json" (для всіх проєктів) або ".agents/mcp_config.json" (для одного проєкту): поле "serverUrl" із власною адресою /antigravity; вхід OAuth 2.1 Antigravity виявляє автоматично (RFC 9728).', 'Globaal bestand "~/.gemini/config/mcp_config.json" (voor alle projecten) of ".agents/mcp_config.json" (voor één project): veld "serverUrl" met het eigen adres /antigravity; de OAuth 2.1-aanmelding ontdekt Antigravity zelf (RFC 9728).'] },
        { soort: 'opdracht', label: ['Скопіювати команду автоматичного підключення мосту', 'Opdracht voor automatische brugkoppeling kopiëren'], kopieer: antigravityVerbindOpdracht(slug), uitleg: ['Термінал у корені сховища або одноразовий сценарій koppel-antigravity-eenmalig.ps1: автоматично записує "serverUrl" у "~/.gemini/config/mcp_config.json" без видалення інших серверів.', 'Terminal in de wortel van de opslagplaats of het eenmalige script koppel-antigravity-eenmalig.ps1: schrijft "serverUrl" automatisch in "~/.gemini/config/mcp_config.json" zonder andere servers te wissen.'] },
        { soort: 'web', label: ['Відкрити канонічне сховище проєкту', 'Canonieke projectopslagplaats openen'], href: ANTIGRAVITY_REPO_URL, uitleg: ['Канонічне сховище Tarasevych/hub із навичками ".agents/skills/", головною навичкою /mr та мостом "mijn-ruimte".', 'Canonieke opslagplaats Tarasevych/hub met de vaardigheden in ".agents/skills/", hoofdvaardigheid /mr en de "mijn-ruimte"-brug.'] },
      ],
      stappen: [
        [`Додайте скопійований блок із полем "serverUrl" (${url}) до ~/.gemini/config/mcp_config.json або виконайте одноразовий сценарій koppel-antigravity-eenmalig.ps1 чи команду мосту "Verbind".`, `Voeg het gekopieerde blok met "serverUrl" (${url}) toe aan ~/.gemini/config/mcp_config.json of voer het eenmalige script koppel-antigravity-eenmalig.ps1 of de opdracht "Verbind" uit.`],
        ['У настільному застосунку Antigravity виконайте одноразовий вхід OAuth 2.1 одним натисканням просто з картки модуля в чаті або в налаштуваннях модулів — відкриється вікно згоди (жодних маркерів доступу у файлах і жодного пошуку приватного домену в публічному каталозі розширень Google).', 'Start in de bureaubladtoepassing van Antigravity de eenmalige OAuth 2.1-aanmelding met één klik vanuit de modulekaart in de chat of in de module-instellingen — het toestemmingsvenster opent (geen toegangssleutels in bestanden en geen zoekopdracht naar een privédomein in de openbare Google-marktplaats).'],
        ['У вікні «Дозволити» на цьому сайті перевірте обрані дозволи й натисніть «Дозволити»: сайт реєструє клієнта сам.', 'Controleer in het venster «Toestaan» op deze site de gekozen rechten en klik op «Toestaan»: de site registreert de client zelf.'],
        ['Працюйте в чаті Antigravity звичайним текстом або через головну точку входу /mr — агент автоматично підбирає потрібні навички та отримує живий серверний стан одним викликом mijn_ruimte_start_context.', 'Werk in de Antigravity-chat met gewone tekst of via de hoofdingang /mr — de agent kiest automatisch de juiste vaardigheden en haalt de actuele serverstaat op met één aanroep van mijn_ruimte_start_context.'],
        KLAAR,
      ],
      grens: ['Чесно: Antigravity читає "serverUrl" ("Streamable HTTP") у ~/.gemini/config/mcp_config.json; "httpUrl" і ~/.gemini/settings.json належать Gemini CLI і тут не працюють.', 'Eerlijk: Antigravity leest "serverUrl" ("Streamable HTTP") in ~/.gemini/config/mcp_config.json; "httpUrl" en ~/.gemini/settings.json horen bij Gemini CLI en werken hier niet.'],
    };
    // KOPPELAARS-001 (03.12.2026): ZCode. Hoofdweg = handmatige sleutel tvh_ (alleen geldig op /zcode, 30 dagen, alleen veilig lezen).
    // OAuth alleen via loopback (RFC 8252): ZCode documenteert geen eigen terugkeeradres, dus dat verzinnen we niet.
    case 'zcode': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'sleutel', label: ['Створити ключ для ZCode', 'Sleutel voor ZCode maken'], uitleg: ['Ключ tvh_ показують один раз. Він діє лише на адресі /zcode, 30 днів, і дає лише безпечне читання приватного простору. Відкликати можна на цій сторінці.', 'De tvh_-sleutel wordt één keer getoond. Hij werkt alleen op /zcode, 30 dagen, en geeft alleen veilig lezen in de privéruimte. Intrekken kan op deze pagina.'] },
        { soort: 'config', label: ['Скопіювати налаштування для ZCode', 'Instellingen voor ZCode kopiëren'], kopieer: zcodeConfig(slug), uitleg: ['~/.zcode/cli/config.json (усі проєкти) або .zcode/config.json (лише цей проєкт): блок mcp.servers. Замініть tvh_ВСТАВТЕ_КЛЮЧ на свій ключ.', '~/.zcode/cli/config.json (alle projecten) of .zcode/config.json (alleen dit project): blok mcp.servers. Vervang tvh_ВСТАВТЕ_КЛЮЧ door uw sleutel.'] },
        { soort: 'opdracht', label: ['Скопіювати адресу ринку плагінів', 'Adres van de plug-inmarkt kopiëren'], kopieer: ZCODE_MARKT, uitleg: ['Або плагін: ZCode → Plugin Marketplace → Add → Add plugin marketplace → вставте цю адресу → Install «mijn-ruimte», потім ключ у полі «Ключ tvh_ для ZCode» (приховане поле налаштувань плагіна).', 'Of de plug-in: ZCode → Plugin Marketplace → Add → Add plugin marketplace → plak dit adres → Install «mijn-ruimte», daarna de sleutel in het veld «Ключ tvh_ для ZCode» (verborgen veld in de instellingen van de plug-in).'] },
      ],
      stappen: [
        ['Натисніть «Створити ключ для ZCode» і скопіюйте ключ tvh_… одразу: вдруге його не покажуть.', 'Klik op «Sleutel voor ZCode maken» en kopieer de sleutel tvh_… meteen: hij wordt maar één keer getoond.'],
        [`Вставте налаштування з адресою ${agentUrl(slug)} і своїм ключем у ~/.zcode/cli/config.json → mcp.servers (або встановіть плагін з ринку ${ZCODE_MARKT} і вставте ключ у його налаштуваннях).`, `Zet de instellingen met het adres ${agentUrl(slug)} en uw sleutel in ~/.zcode/cli/config.json → mcp.servers (of installeer de plug-in uit de markt ${ZCODE_MARKT} en zet de sleutel in zijn instellingen).`],
        ['Якщо ви поклали налаштування в .zcode/config.json проєкту, ZCode під’єднає сервер лише після кнопки «Trust» у вікні довіри до проєкту.', 'Staan de instellingen in .zcode/config.json van een project, dan koppelt ZCode de server pas na de knop «Trust» in het vertrouwensvenster van het project.'],
        KLAAR,
      ],
      grens: ['Чесно: ZCode не документує власну адресу повернення OAuth. Тому основний шлях — ключ tvh_ у заголовку Authorization; вхід OAuth можливий лише через локальну адресу loopback (RFC 8252). Ключ дає лише безпечне читання приватного простору.', 'Eerlijk: ZCode documenteert geen eigen OAuth-terugkeeradres. Daarom is de hoofdweg een tvh_-sleutel in de kop Authorization; OAuth kan alleen via een lokaal loopback-adres (RFC 8252). De sleutel geeft alleen veilig lezen in de privéruimte.'],
      vereist: ['Працює, лише коли власник увімкнув прапорець koppelaar-zcode-v1: технічний профіль → смуга технічного режиму → «Перемикачі функцій».', 'Werkt alleen als de eigenaar de vlag koppelaar-zcode-v1 aanzette: technisch profiel → technische balk → «Functieschakelaars».'],
    };
    case 'autoclaw': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'opdracht', label: ['Скопіювати команду мосту AutoClaw', 'Opdracht voor AutoClaw-brug kopiëren'], kopieer: `node .agents/skills/mijn-ruimte/scripts/mijn-ruimte Verbind --url ${url}`, uitleg: ['Термінал у корені сховища Mijn Ruimte (або встановленого модуля mijn-ruimte): одна команда налаштовує двосторонній міст AutoClaw (Z.ai / GLM-5.3-flashX-Legal) та правничу перевірку джерел.', 'Terminal in de wortel van de Mijn Ruimte-opslagplaats (of de geïnstalleerde module mijn-ruimte): één opdracht stelt de tweerichtingsbrug van AutoClaw (Z.ai / GLM-5.3-flashX-Legal) en juridische broncontrole in.'] },
        { soort: 'config', label: ['Скопіювати mcp.json для AutoClaw', 'mcp.json voor AutoClaw kopiëren'], kopieer: mcpJsonConfig(slug), uitleg: ['Налаштування MCP у настільному застосунку AutoClaw: підключення за власною адресою /autoclaw із автовиявленням OAuth 2.1 (RFC 9728).', 'MCP-instellingen in de AutoClaw-bureaubladtoepassing: koppeling op het eigen adres /autoclaw met automatische OAuth 2.1-ontdekking (RFC 9728).'] },
      ],
      stappen: [
        [`У настільному застосунку AutoClaw (https://autoclaw.z.ai/) відкрийте налаштування MCP або виконайте скопійовану команду з адресою ${url}.`, `Open in de AutoClaw-bureaubladtoepassing (https://autoclaw.z.ai/) de MCP-instellingen of voer de gekopieerde opdracht met het adres ${url} uit.`],
        ['Оберіть модель GLM-5.3-flashX-Legal (для правничої практики й дослівної перевірки договорів) або основну модель GLM для багатоагентної координації.', 'Kies het model GLM-5.3-flashX-Legal (voor de juridische praktijk en letterlijke contractcontrole) of het algemene GLM-model voor samenwerking tussen meerdere agenten.'],
        DOZVIL, KLAAR,
      ],
    };
    case 'windsurf': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'config', label: ['Скопіювати mcp_config.json для Windsurf', 'mcp_config.json voor Windsurf kopiëren'], kopieer: windsurfConfig(slug), uitleg: ['Windsurf (Cascade): вставте блок у ~/.codeium/windsurf/mcp_config.json або через Manage MCPs → View raw config.', 'Windsurf (Cascade): plak het blok in ~/.codeium/windsurf/mcp_config.json of via Manage MCPs → View raw config.'] },
      ],
      stappen: [
        [`У редакторі Windsurf відкрийте панель Cascade → значок молотка (MCP) → Configure → вставте скопійований JSON з адресою ${url}.`, `Open in Windsurf het Cascade-paneel → hamerpictogram (MCP) → Configure → plak de gekopieerde JSON met het adres ${url}.`],
        ['Натисніть Refresh біля сервера «mijn-ruimte» — Windsurf автоматично відкриє оглядач для OAuth-входу.', 'Klik op Refresh bij server «mijn-ruimte» — Windsurf opent vanzelf de browser voor OAuth-aanmelding.'],
        DOZVIL, KLAAR,
      ],
    };
    case 'cline': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'config', label: ['Скопіювати cline_mcp_settings.json для Cline', 'cline_mcp_settings.json voor Cline kopiëren'], kopieer: clineConfig(slug), uitleg: ['Cline / Roo Code у VS Code чи Cursor: конфігурація streamableHttp для власної адреси /cline.', 'Cline / Roo Code in VS Code of Cursor: streamableHttp-configuratie voor het eigen adres /cline.'] },
      ],
      stappen: [
        [`У панелі Cline відкрийте MCP Servers → Configure → Configure MCP Servers → додайте блок у cline_mcp_settings.json (адреса ${url}).`, `Open in het Cline-paneel MCP Servers → Configure → Configure MCP Servers → voeg het blok toe in cline_mcp_settings.json (adres ${url}).`],
        ['Збережіть файл і підтвердьте підключення через OAuth 2.1 або вкажіть резервний ключ доступу в заголовку Authorization, якщо розширення працює в автономному середовищі.', 'Bewaar het bestand en bevestig via OAuth 2.1 of gebruik een reservetoegangssleutel in de Authorization-kop als de extensie zonder bladeraar draait.'],
        DOZVIL, KLAAR,
      ],
    };
    case 'devin': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'config', label: ['Скопіювати налаштування MCP для Devin', 'MCP-configuratie voor Devin kopiëren'], kopieer: mcpJsonConfig(slug), uitleg: ['Cognition Devin (app.devin.ai): Settings → MCP Servers → Add MCP Server (HTTP / OAuth).', 'Cognition Devin (app.devin.ai): Settings → MCP Servers → Add MCP Server (HTTP / OAuth).'] },
      ],
      stappen: [
        [`На сторінці Devin (https://app.devin.ai) перейдіть до Settings → MCP Servers → Add MCP Server і вкажіть URL ${url}.`, `Ga op Devin (https://app.devin.ai) naar Settings → MCP Servers → Add MCP Server en vul URL ${url} in.`],
        ['Увімкніть OAuth-авторизацію (Dynamic Client Registration) та запустіть перевірку з’єднання.', 'Schakel OAuth-autorisatie (Dynamic Client Registration) in en start de verbindingscontrole.'],
        DOZVIL, KLAAR,
      ],
    };
    case 'opencode': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'opdracht', label: ['Скопіювати команду для OpenCode', 'Opdracht voor OpenCode kopiëren'], kopieer: opencodeCliOpdracht(slug), uitleg: ['Термінал OpenCode: одна команда підключає віддалений сервер /opencode з автовиявленням OAuth.', 'OpenCode-terminal: één opdracht koppelt de externe server /opencode met automatische OAuth-ontdekking.'] },
        { soort: 'config', label: ['Скопіювати opencode.json', 'opencode.json kopiëren'], kopieer: opencodeConfig(slug), uitleg: ['Альтернатива: додайте секцію mcp.mijn-ruimte до ~/.config/opencode/opencode.json або opencode.json у проєкті.', 'Alternatief: voeg sectie mcp.mijn-ruimte toe aan ~/.config/opencode/opencode.json of opencode.json in uw project.'] },
      ],
      stappen: [
        [`Виконайте в терміналі скопійовану команду або додайте блок із адресою ${url} до ~/.config/opencode/opencode.json.`, `Voer in de terminal de gekopieerde opdracht uit of voeg het blok met het adres ${url} toe aan ~/.config/opencode/opencode.json.`],
        ['Запустіть opencode auth або першу дію MCP — клієнт відкриє оглядач для OAuth-підтвердження.', 'Voer opencode auth uit of start de eerste MCP-actie — de client opent de browser voor OAuth-bevestiging.'],
        DOZVIL, KLAAR,
      ],
    };
    // 16.11.2026: Microsoft Copilot ≠ GitHub Copilot. Stappen en veldnamen letterlijk uit Microsoft Learn («Connect your agent to an
    // existing Model Context Protocol (MCP) server», Copilot Studio). Hier NIET tegen een echte tenant getest: dat vraagt een werkaccount.
    case 'mscopilot': return {
      slug, serverNaam: SERVER_NAAM,
      knoppen: [
        { soort: 'web', label: ['Відкрити Copilot Studio', 'Copilot Studio openen'], href: COPILOT_STUDIO_URL, uitleg: ['Microsoft Copilot Studio (copilotstudio.microsoft.com): тут створюють агента й додають йому інструменти. У звичайному Microsoft Copilot (copilot.microsoft.com) власного MCP-сервера додати не можна.', 'Microsoft Copilot Studio (copilotstudio.microsoft.com): hier maakt u een agent en geeft u die hulpmiddelen. In de gewone Microsoft Copilot (copilot.microsoft.com) kunt u geen eigen MCP-server toevoegen.'] },
      ],
      stappen: [
        ['У Copilot Studio відкрийте свого агента (або створіть нового) і перевірте, що в його налаштуваннях увімкнено генеративну оркестрацію (generative orchestration) — без неї інструменти MCP не викликаються.', 'Open in Copilot Studio uw agent (of maak een nieuwe) en controleer dat in de instellingen generatieve orkestratie (generative orchestration) aan staat — zonder die worden MCP-hulpmiddelen niet aangeroepen.'],
        [`Перейдіть на вкладку Tools → «Add a tool» → «New tool» → «Model Context Protocol». Заповніть: Server name — ${SERVER_NAAM}, Server description — кілька слів про ваш простір, Server URL — ${url}.`, `Ga naar het tabblad Tools → «Add a tool» → «New tool» → «Model Context Protocol». Vul in: Server name ${SERVER_NAAM}, Server description een paar woorden over uw ruimte, Server URL ${url}.`],
        ['В Authentication виберіть «OAuth 2.0», тип — «Dynamic discovery», і натисніть «Create». Client id і secret не потрібні: Copilot Studio сам знаходить адреси входу й реєструється на сайті.', 'Kies bij Authentication «OAuth 2.0», type «Dynamic discovery», en klik «Create». Geen client-id of secret nodig: Copilot Studio vindt de aanmeldadressen zelf en registreert zich bij de site.'],
        ['У вікні «Add tool» натисніть «Create a new connection» і ввійдіть: відкриється цей сайт із вікном «Дозволити» — перевірте дозволи й підтвердьте. Потім «Add to agent».', 'Klik in het venster «Add tool» op «Create a new connection» en meld u aan: deze site opent met het venster «Toestaan» — controleer de rechten en bevestig. Daarna «Add to agent».'],
        KLAAR,
      ],
      vereist: [
        'Лише робочий або навчальний обліковий запис Microsoft із доступом до Copilot Studio; з особистим обліковим записом і в споживчому Microsoft Copilot це не працює. Сервер підключається лише через Streamable HTTP. Кроки взято з довідки Microsoft (листопад 2026); на справжньому робочому обліковому записі це підключення ще не перевірено.',
        'Alleen een werk- of schoolaccount van Microsoft met toegang tot Copilot Studio; met een persoonlijk account en in de consumentenversie van Microsoft Copilot werkt dit niet. De server koppelt alleen via Streamable HTTP. De stappen komen uit de handleiding van Microsoft (november 2026); op een echt werkaccount is deze koppeling nog niet getest.',
      ],
    };
  }
  // Onbereikbaar (alle slugs staan hierboven), maar TypeScript wil een pad: zonder knop, met het kale adres.
  return { slug, serverNaam: SERVER_NAAM, knoppen: [{ soort: 'config', label: ['Скопіювати mcp.json', 'mcp.json kopiëren'], kopieer: mcpJsonConfig(slug) }], stappen: [PLAK(url), DOZVIL, KLAAR] };
}

/** Heeft deze client een echte «één klik» van de maker (deeplink of een opdracht die alles doet)? */
export const heeftEenKlik = (slug: AgentSlug, opties: ReceptOpties = {}): boolean => recept(slug, opties).knoppen.some((k) => k.soort === 'deeplink' || k.soort === 'opdracht');
