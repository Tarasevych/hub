// Спільна модель центральної системи керування агентами ШІ Mijn Ruimte (AGENTEN-001).
// Gedeeld model van het centrale AI-agentenbeheersysteem van Mijn Ruimte (AGENTEN-001).
// Чистий модуль без залежностей від оглядача або вузлового середовища: однаково працює на клієнті та сервері.

import { V2_AGENTEN, type AgentSlug } from './connector-v2/agenten';
import type { AiRuimte } from './ai-ruimte';

export const AGENTEN_SYSTEEM_VLAG = 'agenten-systeem-v1' as const;

export type AgentKleur = 'standaard' | 'blauw' | 'groen' | 'amber' | 'paars' | 'koraal' | 'leisteen';
export const AGENT_KLEUREN: readonly AgentKleur[] = Object.freeze([
  'standaard', 'blauw', 'groen', 'amber', 'paars', 'koraal', 'leisteen',
]);

export const AGENT_KLEUR_LABELS: Readonly<Record<AgentKleur, { uk: string; nl: string }>> = Object.freeze({
  standaard: { uk: 'Типовий акцент', nl: 'Standaardaccent' },
  blauw: { uk: 'Синій', nl: 'Blauw' },
  groen: { uk: 'Зелений', nl: 'Groen' },
  amber: { uk: 'Бурштиновий', nl: 'Amber' },
  paars: { uk: 'Фіолетовий', nl: 'Paars' },
  koraal: { uk: 'Кораловий', nl: 'Koraal' },
  leisteen: { uk: 'Сланцевий', nl: 'Leisteen' },
});

/** Дозволені ідентифікатори піктограм із канонічного реєстру src/merk/ (REESTR-LOGO-001). */
export const AGENT_ICOON_KEUZES: readonly string[] = Object.freeze([
  'claude', 'openai', 'gemini', 'xai', 'github-copilot', 'microsoft-copilot',
  'cursor', 'google', 'github', 'terminal', 'globe', 'shield', 'sparkles', 'bot',
]);

/** 15 обов'язкових розділів керування окремим підключеним агентом (Розділ 7 AGENTEN-001). */
export type AgentBeheerSectieId =
  | 'basis'
  | 'verbinding'
  | 'staat'
  | 'mogelijkheden'
  | 'hulpmiddelen'
  | 'rechten'
  | 'kennis'
  | 'vaardigheden'
  | 'geheugen'
  | 'ruimtes'
  | 'taken'
  | 'integraties'
  | 'meldingen'
  | 'journaal'
  | 'instellingen';

export interface AgentBeheerSectieDef {
  readonly id: AgentBeheerSectieId;
  readonly nummer: number;
  readonly uk: string;
  readonly nl: string;
  readonly doelUk: string;
  readonly doelNl: string;
}

export const AGENT_BEHEER_SECTIES: readonly AgentBeheerSectieDef[] = Object.freeze([
  { id: 'basis', nummer: 1, uk: 'Основні відомості', nl: 'Basisgegevens', doelUk: 'Назва, постачальник, адреса персонального з’єднувача та призначення агента.', doelNl: 'Naam, aanbieder, adres van de persoonlijke verbinder en bestemming van de agent.' },
  { id: 'verbinding', nummer: 2, uk: 'Підключення', nl: 'Verbinding', doelUk: 'Спосіб входу, перевірка сумісності, майстер підключення та повторна авторизація.', doelNl: 'Aanmeldwijze, geschiktheidscontrole, koppelwizard en herautorisatie.' },
  { id: 'staat', nummer: 3, uk: 'Стан', nl: 'Status', doelUk: 'Жива діагностика з’єднання, активність просторів, призупинення та строк дії.', doelNl: 'Actuele verbindingsdiagnose, ruimte-activiteit, pauzestand en geldigheidsduur.' },
  { id: 'mogelijkheden', nummer: 4, uk: 'Можливості', nl: 'Mogelijkheden', doelUk: 'Канонічний реєстр службових операцій та сумісність із цим клієнтом ШІ.', doelNl: 'Canoniek register van dienstenoperaties en geschiktheid voor deze AI-klant.' },
  { id: 'hulpmiddelen', nummer: 5, uk: 'Інструменти', nl: 'Hulpmiddelen', doelUk: 'Фактичний перелік інструментів MCP, видимих агентові просто зараз.', doelNl: 'Werkelijke reeks MCP-hulpmiddelen die nu zichtbaar zijn voor de agent.' },
  { id: 'rechten', nummer: 6, uk: 'Дозволи', nl: 'Rechten', doelUk: 'Гранульовані дозволи на кожну операцію, обмеження за службами та підтвердження дій.', doelNl: 'Fijnmazige rechten per handeling, dienstgrenzen en actiebevestiging.' },
  { id: 'kennis', nummer: 7, uk: 'Знання', nl: 'Kennis', doelUk: 'Дозволені розділи знань про Mijn Ruimte, першоджерела та розмежування особистого й технічного.', doelNl: 'Toegestane kennisafdelingen over Mijn Ruimte, bronnen en scheiding van privé en technisch.' },
  { id: 'vaardigheden', nummer: 8, uk: 'Навички', nl: 'Vaardigheden', doelUk: 'Призначені агентові спільні та особисті модульні навички з перевіркою версій.', doelNl: 'Toegewezen gedeelde en persoonlijke modulaire vaardigheden met versiecontrole.' },
  { id: 'geheugen', nummer: 9, uk: 'Пам’ять', nl: 'Geheugen', doelUk: 'Вузли Стріму пам’яті, факти й рішення, доступні агентові у поточному просторі.', doelNl: 'Knopen in de geheugenstroom, feiten en besluiten binnen de actieve ruimte.' },
  { id: 'ruimtes', nummer: 10, uk: 'Простори', nl: 'Ruimtes', doelUk: 'Приватний і технічний контури даних та прив’язані ізольовані робочі простори.', doelNl: 'Privé- en technische gegevenscontouren en gekoppelde geïsoleerde werkruimtes.' },
  { id: 'taken', nummer: 11, uk: 'Завдання', nl: 'Taken', doelUk: 'Наскрізні задачі, сесії взаємодії з іншими агентами та естафета результатів.', doelNl: 'Doorlopende taken, samenwerkingssessies met andere agenten en resultaatoverdracht.' },
  { id: 'integraties', nummer: 12, uk: 'Інтеграції', nl: 'Integraties', doelUk: 'Доступні агентові підключені служби: пошта, календар, фото, файли, GitHub, пристрої й оглядач.', doelNl: 'Beschikbare gekoppelde diensten: e-mail, agenda, foto’s, bestanden, GitHub, apparaten en browser.' },
  { id: 'meldingen', nummer: 13, uk: 'Сповіщення', nl: 'Meldingen', doelUk: 'Правила сповіщень про очікування підтвердження, збої, передачі та автоматизації.', doelNl: 'Meldingsregels bij wachtende goedkeuringen, storingen, overdrachten en automatiseringen.' },
  { id: 'journaal', nummer: 14, uk: 'Журнал', nl: 'Logboek', doelUk: 'Незмінний журнал викликів, відмов у доступі та змін прав саме цього агента.', doelNl: 'Onveranderlijk logboek van aanroepen, weigeringen en rechtenwijzigingen van deze agent.' },
  { id: 'instellingen', nummer: 15, uk: 'Налаштування', nl: 'Instellingen', doelUk: 'Перейменування, піктограма, власний опис, колір, строк доступу, призупинення й відкликання.', doelNl: 'Hernoemen, icoon, eigen beschrijving, kleur, toegangstermijn, pauzeren en intrekken.' },
]);

/** Розділи центральної системи керування агентами (головна навігація на ai.tarasevych.com/agenten та mcp.tarasevych.com/agenten). */
export type CentraalSysteemSectieId =
  | 'overzicht'
  | 'connectors'
  | 'mogelijkheden'
  | 'kennis'
  | 'vaardigheden'
  | 'geheugen'
  | 'samenwerking'
  | 'automatisering'
  | 'integraties'
  | 'toegang'
  | 'journaal'
  | 'beheer';

export type KoppelMethodeSoort =
  | 'oauth_pkce_web'
  | 'oauth_pkce_lokaal'
  | 'mcp_streamable_http'
  | 'handmatig_config'
  | 'bearer_token'
  | 'pc_agent_ws'
  | 'browser_extensie'
  | 'externe_mcp';

/** Чесний опис сумісності, способів підключення й обмежень кожного клієнта ШІ (Розділ 5). */
export interface AgentKlantProfiel {
  readonly slug: AgentSlug;
  readonly aanbieder: string;
  readonly ondersteundeMethoden: readonly KoppelMethodeSoort[];
  readonly automatischeOauth: boolean;
  readonly handmatigeStapVereist: boolean;
  readonly watKanUk: string;
  readonly watKanNl: string;
  readonly beperkingUk: string;
  readonly beperkingNl: string;
}

export const AGENT_KLANT_PROFIELEN: Readonly<Record<AgentSlug, AgentKlantProfiel>> = Object.freeze({
  claude: {
    slug: 'claude',
    aanbieder: 'Anthropic',
    ondersteundeMethoden: ['oauth_pkce_web', 'oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: false,
    watKanUk: 'Підтримує прямий вхід OAuth 2.1 із PKCE у вебсередовищі та настільній програмі Claude, миттєве оновлення переліку інструментів через потік подій і двомовні схеми параметрів.',
    watKanNl: 'Ondersteunt directe OAuth 2.1 met PKCE in de webomgeving en Claude-bureaubladtoepassing, directe bijwerking van hulpmiddelen via de gebeurtenisstroom en tweetalige parameterschema’s.',
    beperkingUk: 'У Claude Code у терміналі з’єднувач додається командою конфігурації або файлом налаштувань проєкту; сервер не може самостійно змінити локальні налаштування клієнта.',
    beperkingNl: 'In Claude Code in het tekstvenster wordt de verbinder via een configuratieopdracht of projectbestand gekoppeld; de server kan lokale klantinstellingen niet zelf aanpassen.',
  },
  gpt: {
    slug: 'gpt',
    aanbieder: 'OpenAI',
    ondersteundeMethoden: ['oauth_pkce_web', 'mcp_streamable_http'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує підключення персонального з’єднувача MCP через OAuth 2.1 із PKCE у режимі розробника ChatGPT та роботу з усіма дозволеними інструментами до 64 символів у назві.',
    watKanNl: 'Ondersteunt koppeling van de persoonlijke MCP-verbinder via OAuth 2.1 met PKCE in de ontwikkelaarsmodus van ChatGPT en alle toegestane hulpmiddelen tot 64 tekens per naam.',
    beperkingUk: 'OpenAI вимагає одноразово увімкнути режим розробника в налаштуваннях ChatGPT і вставити адресу з’єднувача вручну; підключення одним натисканням без цього кроку виробник не надає.',
    beperkingNl: 'OpenAI vereist dat u eenmalig de ontwikkelaarsmodus in ChatGPT inschakelt en het verbindingsadres handmatig plakt; koppelen met één klik zonder die stap biedt de maker niet.',
  },
  codex: {
    slug: 'codex',
    aanbieder: 'OpenAI',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Працює з локальним середовищем розробки та хмарними завданнями програмування, підтримує читання знань про Mijn Ruimte, гілок GitHub, навичок і передачу завдань через ORCH.',
    watKanNl: 'Werkt met de lokale ontwikkelomgeving en programmeertaken, ondersteunt het lezen van Mijn Ruimte-kennis, GitHub-takken, vaardigheden en taakoverdracht via ORCH.',
    beperkingUk: 'Додайте сервер командою codex mcp add або через config.toml. Потім підтвердьте доступ у браузері. Вибір дозволів на сайті сам по собі не підключає Codex.',
    beperkingNl: 'Voeg de server toe met codex mcp add of via config.toml. Bevestig daarna de toegang in de browser. Alleen rechten kiezen op de site koppelt Codex nog niet.',
  },
  grok: {
    slug: 'grok',
    aanbieder: 'xAI',
    ondersteundeMethoden: ['oauth_pkce_web', 'mcp_streamable_http', 'bearer_token'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує віддалений потік MCP Streamable HTTP та OAuth 2.1 із PKCE для роботи з дозволеними службами пошти, календаря, дошки й пошуку.',
    watKanNl: 'Ondersteunt MCP Streamable HTTP op afstand en OAuth 2.1 met PKCE voor toegestane diensten zoals e-mail, agenda, bord en zoeken.',
    beperkingUk: 'Адресу персонального з’єднувача потрібно додати у розділі зовнішніх інструментів на сайті постачальника xAI.',
    beperkingNl: 'Het adres van de persoonlijke verbinder moet handmatig worden toegevoegd bij externe hulpmiddelen op de site van aanbieder xAI.',
  },
  gemini: {
    slug: 'gemini',
    aanbieder: 'Google',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'У середовищі Gemini CLI підтримує потік MCP Streamable HTTP, авторизацію OAuth із PKCE у браузері та повний набір дозволених інструментів.',
    watKanNl: 'Ondersteunt in Gemini CLI MCP Streamable HTTP, OAuth-aanmelding met PKCE in de browser en de volledige reeks toegestane hulpmiddelen.',
    beperkingUk: 'Звичайний споживчий вебчат gemini.google.com не приймає власних серверів MCP користувача; підключення працює через Gemini CLI або середовище розробника.',
    beperkingNl: 'De gewone consumentenwebchat gemini.google.com accepteert geen eigen MCP-servers; koppelen verloopt via Gemini CLI of een ontwikkelaarsomgeving.',
  },
  copilot: {
    slug: 'copilot',
    aanbieder: 'GitHub',
    ondersteundeMethoden: ['oauth_pkce_web', 'oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує MCP у редакторах VS Code, JetBrains і хмарному агенті GitHub Copilot із розмежуванням прав на кожну операцію.',
    watKanNl: 'Ondersteunt MCP in VS Code, JetBrains en de cloudagent van GitHub Copilot met rechten per afzonderlijke handeling.',
    beperkingUk: 'Потрібно додати запис сервера у файл .vscode/mcp.json або в налаштування сховища GitHub.',
    beperkingNl: 'Vereist het opnemen van het serveradres in .vscode/mcp.json of in de instellingen van de GitHub-opslagplaats.',
  },
  mscopilot: {
    slug: 'mscopilot',
    aanbieder: 'Microsoft',
    ondersteundeMethoden: ['oauth_pkce_web', 'mcp_streamable_http'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує підключення через Copilot Studio як дії протоколу MCP із захищеним входом OAuth 2.1.',
    watKanNl: 'Ondersteunt koppeling via Copilot Studio als MCP-protocolacties met beveiligde OAuth 2.1-aanmelding.',
    beperkingUk: 'Вимагає створення власного з’єднувача у Microsoft Copilot Studio; особистий побутовий чат Microsoft не підключає сторонні MCP без Studio.',
    beperkingNl: 'Vereist een eigen verbinder in Microsoft Copilot Studio; de standaard consumentenchat koppelt geen externe MCP zonder Studio.',
  },
  zcode: {
    slug: 'zcode',
    aanbieder: 'Z.ai',
    ondersteundeMethoden: ['bearer_token', 'handmatig_config', 'mcp_streamable_http', 'oauth_pkce_lokaal'],
    automatischeOauth: false,
    handmatigeStapVereist: true,
    watKanUk: 'Підключається до власної адреси /zcode через Streamable HTTP із ключем tvh_ у заголовку Authorization; за замовчуванням лише безпечне читання приватного простору.',
    watKanNl: 'Koppelt met het eigen adres /zcode via Streamable HTTP met een tvh_-sleutel in de kop Authorization; standaard alleen veilig lezen in de privéruimte.',
    beperkingUk: 'Сервери з .zcode/config.json проєкту під’єднуються лише після кнопки «Trust»; уся можливість прихована, доки вимкнено прапорець koppelaar-zcode-v1.',
    beperkingNl: 'Servers uit .zcode/config.json van een project koppelen pas na de knop «Trust»; de hele mogelijkheid blijft verborgen zolang de vlag koppelaar-zcode-v1 uit staat.',
  },
  cursor: {
    slug: 'cursor',
    aanbieder: 'Anysphere',
    ondersteundeMethoden: ['oauth_pkce_web', 'oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: false,
    watKanUk: 'Підтримує як настільний редактор Cursor, так і хмарні агенти на cursor.com через OAuth 2.1 із автоматичним отриманням переліку інструментів.',
    watKanNl: 'Ondersteunt zowel de bureaubladbewerker Cursor als cloudagenten op cursor.com via OAuth 2.1 met automatische ophaling van hulpmiddelen.',
    beperkingUk: 'Після зміни набору розширених прав у активному сеансі інколи потрібно оновити перелік інструментів у бічній панелі Cursor.',
    beperkingNl: 'Na uitbreiding van rechten tijdens een lopende sessie moet de lijst met hulpmiddelen in Cursor soms even worden ververst.',
  },
  antigravity: {
    slug: 'antigravity',
    aanbieder: 'Google DeepMind',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'pc_agent_ws', 'browser_extensie', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: false,
    watKanUk: 'Повна двостороння інтеграція з Mijn Ruimte: підтримує вхід OAuth 2.1 із PKCE, власний модуль розширення mijn-ruimte з компактними назвами інструментів, головну навичку /mr, стартовий пакет контексту mijn_ruimte_start_context, шину зовнішніх серверів MCP, локальні пристрої, розширення оглядача та делегований супровід оновлень.',
    watKanNl: 'Volledige tweerichtingsintegratie met Mijn Ruimte: ondersteunt OAuth 2.1 met PKCE, de eigen uitbreidingsmodule mijn-ruimte met compacte hulpmiddelnamen, hoofdvaardigheid /mr, startcontext mijn_ruimte_start_context, externe MCP-servers, lokale apparaten, browserextensie en gedelegeerde uitrolbegeleiding.',
    beperkingUk: 'Клієнт читає поле serverUrl (Streamable HTTP) із ~/.gemini/config/mcp_config.json або локального модуля розширення mijn-ruimte. Доступ до технічних операцій і оновлень сервера регулюється не виробником клієнта, а вашими налаштуваннями на сайті: підписаною політикою «Доступ ШІ», гранульованими правами з’єднувача, делегуванням технічного сеансу в один дотик і делегованими правами випусків.',
    beperkingNl: 'De client leest het veld serverUrl (Streamable HTTP) uit ~/.gemini/config/mcp_config.json of de lokale uitbreidingsmodule mijn-ruimte. Toegang tot technische handelingen en serverupdates wordt niet door de maker beperkt, maar door uw instellingen op de site geregeld: het getekende beleid «AI-toegang», rechten per hulpmiddel, sessiedelegatie met één klik en gedelegeerde uitrolrechten.',
  },
  autoclaw: {
    slug: 'autoclaw',
    aanbieder: 'Zhipu',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує стандартний потік MCP Streamable HTTP та локальний зворотний виклик OAuth PKCE.',
    watKanNl: 'Ondersteunt standaard MCP Streamable HTTP en lokale OAuth PKCE-terugkoppeling.',
    beperkingUk: 'Потребує ручного зазначення адреси з’єднувача у налаштуваннях локального клієнта AutoClaw.',
    beperkingNl: 'Vereist handmatige invoer van het verbindingsadres in de lokale AutoClaw-instellingen.',
  },
  windsurf: {
    slug: 'windsurf',
    aanbieder: 'Windsurf',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Працює з інструментами MCP у середовищі Cascade редактора Windsurf із локальною авторизацією OAuth.',
    watKanNl: 'Werkt met MCP-hulpmiddelen binnen Cascade van bewerker Windsurf met lokale OAuth-aanmelding.',
    beperkingUk: 'Адресу сервера потрібно внести у файл mcp_config.json редактора Windsurf; діє внутрішнє обмеження клієнта на загальну кількість активних інструментів.',
    beperkingNl: 'Het serveradres moet in mcp_config.json van Windsurf staan; de klant hanteert een eigen bovengrens voor het aantal actieve hulpmiddelen.',
  },
  cline: {
    slug: 'cline',
    aanbieder: 'Cline',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує підключення віддаленого сервера Streamable HTTP у розширенні Cline для VS Code із підтвердженням кожного запису.',
    watKanNl: 'Ondersteunt koppeling van een Streamable HTTP-server op afstand in de Cline-uitbreiding voor VS Code met bevestiging per schrijfactie.',
    beperkingUk: 'Потрібно додати адресу з’єднувача у налаштуваннях серверів MCP всередині розширення Cline.',
    beperkingNl: 'Het verbindingsadres moet worden toegevoegd bij de MCP-serverinstellingen in de Cline-uitbreiding.',
  },
  devin: {
    slug: 'devin',
    aanbieder: 'Cognition',
    ondersteundeMethoden: ['oauth_pkce_web', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Підтримує хмарний вхід OAuth 2.1 на devin.ai та автономну роботу із завданнями, знаннями й репозиторіями в межах дозволених служб.',
    watKanNl: 'Ondersteunt cloudaanmelding via OAuth 2.1 op devin.ai en zelfstandig werken met taken, kennis en opslagplaatsen binnen toegestane diensten.',
    beperkingUk: 'Підключення налаштовується адміністратором робочого простору Devin у розділі інтеграцій MCP.',
    beperkingNl: 'De koppeling wordt ingericht in de MCP-integraties van de Devin-werkruimte.',
  },
  opencode: {
    slug: 'opencode',
    aanbieder: 'SST',
    ondersteundeMethoden: ['oauth_pkce_lokaal', 'mcp_streamable_http', 'handmatig_config'],
    automatischeOauth: true,
    handmatigeStapVereist: true,
    watKanUk: 'Термінальний агент із відкритим кодом, який підтримує віддалений MCP Streamable HTTP та OAuth PKCE через системний оглядач.',
    watKanNl: 'Openbron-terminalagent met ondersteuning voor MCP Streamable HTTP op afstand en OAuth PKCE via de systeembrowser.',
    beperkingUk: 'Потребує додавання секції mcp у файл opencode.json у корені проєкту або домашній теці.',
    beperkingNl: 'Vereist een mcp-sectie in opencode.json in de projectmap of persoonlijke map.',
  },
});

/** Доступ до розділів знань про Mijn Ruimte для конкретного агента (Розділ 4). Особисті й технічні знання типово вимкнені! */
export interface AgentKennisToegang {
  readonly structuur: boolean;
  readonly documentatie: boolean;
  readonly diensten: boolean;
  readonly regels: boolean;
  readonly taken: boolean;
  readonly persoonlijk: boolean;
  readonly technisch: boolean;
}

export const STANDAARD_KENNIS_TOEGANG: AgentKennisToegang = Object.freeze({
  structuur: true,
  documentatie: true,
  diensten: true,
  regels: true,
  taken: true,
  persoonlijk: false,
  technisch: false,
});

export interface AgentMeldingenInstellingen {
  readonly goedkeuring: boolean;
  readonly fouten: boolean;
  readonly overdracht: boolean;
  readonly automatisering: boolean;
}

export const STANDAARD_MELDINGEN_INSTELLINGEN: AgentMeldingenInstellingen = Object.freeze({
  goedkeuring: true,
  fouten: true,
  overdracht: true,
  automatisering: true,
});

export interface AiAgentInstellingen {
  readonly agentSlug: AgentSlug;
  readonly ruimte: AiRuimte;
  readonly weergaveNaam: string;
  readonly icoonId: string;
  readonly beschrijving: string;
  readonly kleur: AgentKleur;
  readonly gepauzeerd: boolean;
  readonly gepauzeerdReden: string;
  readonly gepauzeerdOp: string | null;
  readonly toegangVerlooptOp: string | null;
  readonly toegestaneDiensten: readonly string[];
  readonly werkruimteIds: readonly string[];
  readonly kennisToegang: AgentKennisToegang;
  readonly meldingenInstellingen: AgentMeldingenInstellingen;
  readonly systeemInstructie: string;
  readonly bijgewerktOp: string | null;
}

export function standaardAgentInstellingen(slug: AgentSlug, ruimte: AiRuimte = 'prive'): AiAgentInstellingen {
  return {
    agentSlug: slug,
    ruimte,
    weergaveNaam: '',
    icoonId: '',
    beschrijving: '',
    kleur: 'standaard',
    gepauzeerd: false,
    gepauzeerdReden: '',
    gepauzeerdOp: null,
    toegangVerlooptOp: null,
    toegestaneDiensten: [],
    werkruimteIds: [],
    kennisToegang: { ...STANDAARD_KENNIS_TOEGANG },
    meldingenInstellingen: { ...STANDAARD_MELDINGEN_INSTELLINGEN },
    systeemInstructie: '',
    bijgewerktOp: null,
  };
}

/** Розділи моделі знань про Mijn Ruimte (Розділ 4). */
export type KennisAfdeling =
  | 'structuur'
  | 'documentatie'
  | 'diensten'
  | 'regels'
  | 'taken'
  | 'persoonlijk'
  | 'technisch';

export const KENNIS_AFDELINGEN: readonly KennisAfdeling[] = Object.freeze([
  'structuur', 'documentatie', 'diensten', 'regels', 'taken', 'persoonlijk', 'technisch',
]);

export const KENNIS_AFDELING_LABELS: Readonly<Record<KennisAfdeling, { uk: string; nl: string; persoonlijk: boolean }>> = Object.freeze({
  structuur: { uk: 'Будова сайту й навігація', nl: 'Site-opbouw en navigatie', persoonlijk: false },
  documentatie: { uk: 'Документація та настанови', nl: 'Documentatie en richtlijnen', persoonlijk: false },
  diensten: { uk: 'Каталог служб і зв’язки', nl: 'Dienstencatalogus en relaties', persoonlijk: false },
  regels: { uk: 'Правила взаємодії й обмеження', nl: 'Samenwerkingsregels en grenzen', persoonlijk: false },
  taken: { uk: 'Контекст поточних завдань', nl: 'Context van lopende taken', persoonlijk: false },
  persoonlijk: { uk: 'Особисті знання простору', nl: 'Persoonlijke ruimtekennis', persoonlijk: true },
  technisch: { uk: 'Технічні знання інфраструктури', nl: 'Technische infrastructuurkennis', persoonlijk: false },
});

export interface MijnRuimteKennisBron {
  readonly id: string;
  readonly sleutel: string;
  readonly ruimte: AiRuimte;
  readonly afdeling: KennisAfdeling;
  readonly titelUk: string;
  readonly titelNl: string;
  readonly samenvattingUk: string;
  readonly samenvattingNl: string;
  readonly inhoudUk: string;
  readonly inhoudNl: string;
  readonly bronPad: string;
  readonly bronHash: string;
  readonly versie: number;
  readonly toegestaneAgenten: readonly string[];
  readonly tags: readonly string[];
  readonly actief: boolean;
  readonly ingebouwd: boolean;
  readonly geindexeerdOp: string;
  readonly bijgewerktOp: string;
}

/** Контрольована взаємодія між агентами (Розділ 9). */
export type SamenwerkingUitvoerModus = 'volgorde' | 'parallel';
export type SamenwerkingSessieStatus = 'open' | 'bezig' | 'wacht_op_controle' | 'afgerond' | 'geannuleerd' | 'mislukt';
export type SamenwerkingStapStatus = 'wacht' | 'bezig' | 'wacht_op_controle' | 'goedgekeurd' | 'afgewezen' | 'geannuleerd' | 'mislukt';

export interface AiSamenwerkingStap {
  readonly id: string;
  readonly sessieId: string;
  readonly volgorde: number;
  readonly parallelGroep: string;
  readonly vanAgent: string;
  readonly naarAgent: string;
  readonly opdracht: string;
  readonly mogelijkheidId: string;
  readonly status: SamenwerkingStapStatus;
  readonly resultaat: string;
  readonly controleNotitie: string;
  readonly poging: number;
  readonly duurMs: number;
  readonly aangemaaktOp: string;
  readonly bijgewerktOp: string;
}

export interface AiSamenwerkingSessie {
  readonly id: string;
  readonly ruimte: AiRuimte;
  readonly taakSleutel: string;
  readonly titel: string;
  readonly doel: string;
  readonly koordinatorAgent: string;
  readonly deelnemers: readonly string[];
  readonly uitvoerModus: SamenwerkingUitvoerModus;
  readonly gedeeldeContextToegestaan: boolean;
  readonly contextSleutels: readonly string[];
  readonly status: SamenwerkingSessieStatus;
  readonly ketenDiepte: number;
  readonly maxStappen: number;
  readonly stappen: readonly AiSamenwerkingStap[];
  readonly aangemaaktOp: string;
  readonly bijgewerktOp: string;
}

/** Перевірка захисту від нескінченних циклів у взаємодії агентів (Розділ 9). */
export function controleerSamenwerkingLus(
  stappen: ReadonlyArray<{ vanAgent: string; naarAgent: string; opdracht: string; parallelGroep?: string }>,
  ketenDiepte = 1,
  maxStappen = 12,
): { ok: true } | { ok: false; code: 'SAMENWERKING_DIEPTE_OVERSCHREDEN' | 'SAMENWERKING_TE_VEEL_STAPPEN' | 'SAMENWERKING_ZELF_LUS' | 'SAMENWERKING_WISSEL_LUS' } {
  if (ketenDiepte < 1 || ketenDiepte > 5) return { ok: false, code: 'SAMENWERKING_DIEPTE_OVERSCHREDEN' };
  if (stappen.length > maxStappen || stappen.length > 25) return { ok: false, code: 'SAMENWERKING_TE_VEEL_STAPPEN' };
  const paarTeller = new Map<string, number>();
  for (let i = 0; i < stappen.length; i++) {
    const s = stappen[i];
    const van = String(s.vanAgent || '').trim().toLowerCase();
    const naar = String(s.naarAgent || '').trim().toLowerCase();
    if (van && van === naar) return { ok: false, code: 'SAMENWERKING_ZELF_LUS' };
    const sleutel = `${van}->${naar}`;
    const n = (paarTeller.get(sleutel) ?? 0) + 1;
    paarTeller.set(sleutel, n);
    // Більше трьох передач між тією самою парою агентів у межах однієї послідовності — ознака неконтрольованого пінг-понгу.
    if (n > 3) return { ok: false, code: 'SAMENWERKING_WISSEL_LUS' };
    if (i >= 2) {
      const v1 = stappen[i - 1];
      const v2 = stappen[i - 2];
      const zelfdeOpdracht = String(s.opdracht || '').trim() === String(v2.opdracht || '').trim();
      if (
        zelfdeOpdracht &&
        String(v1.vanAgent).toLowerCase() === naar &&
        String(v1.naarAgent).toLowerCase() === van &&
        String(v2.vanAgent).toLowerCase() === van &&
        String(v2.naarAgent).toLowerCase() === naar
      ) {
        return { ok: false, code: 'SAMENWERKING_WISSEL_LUS' };
      }
    }
  }
  return { ok: true };
}

/** Контрольована автоматизація (Розділ 11). */
export type AutomatiseringStartVoorwaarde = 'handmatig' | 'interval' | 'gebeurtenis';
export type AutomatiseringStopVoorwaarde = 'bij_fout' | 'bij_bevestiging' | 'voltooid';
export type AutomatiseringStroomStatus = 'actief' | 'gepauzeerd' | 'ingetrokken';
export type AutomatiseringRunStatus = 'bezig' | 'wacht_op_bevestiging' | 'geslaagd' | 'gestopt' | 'geannuleerd' | 'mislukt';

export interface AutomatiseringStapDef {
  readonly volgorde: number;
  readonly mogelijkheidId: string;
  readonly titelUk: string;
  readonly titelNl: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly externeGevolgen: boolean;
}

export interface AiAutomatiseringStroom {
  readonly id: string;
  readonly ruimte: AiRuimte;
  readonly slug: string;
  readonly titel: string;
  readonly doel: string;
  readonly agentSlug: AgentSlug;
  readonly sjabloonId: string;
  readonly stappen: readonly AutomatiseringStapDef[];
  readonly vereisteRechten: readonly string[];
  readonly startVoorwaarde: AutomatiseringStartVoorwaarde;
  readonly intervalMinuten: number;
  readonly stopVoorwaarde: AutomatiseringStopVoorwaarde;
  readonly tijdslimietSec: number;
  readonly geldigTot: string | null;
  readonly status: AutomatiseringStroomStatus;
  readonly laatsteRunOp: string | null;
  readonly aangemaaktOp: string;
  readonly bijgewerktOp: string;
}

export interface AutomatiseringStapResultaat {
  readonly volgorde: number;
  readonly mogelijkheidId: string;
  readonly status: 'geslaagd' | 'wacht_op_bevestiging' | 'geweigerd' | 'mislukt' | 'overgeslagen';
  readonly samenvatting: string;
  readonly duurMs: number;
}

export interface AiAutomatiseringRun {
  readonly id: string;
  readonly stroomId: string;
  readonly ruimte: AiRuimte;
  readonly agentSlug: AgentSlug;
  readonly gestartDoor: string;
  readonly status: AutomatiseringRunStatus;
  readonly stapResultaten: readonly AutomatiseringStapResultaat[];
  readonly bevestigingId: string;
  readonly foutCode: string;
  readonly gestartOp: string;
  readonly afgerondOp: string | null;
}

export interface AutomatiseringSjabloon {
  readonly id: string;
  readonly slug: string;
  readonly titelUk: string;
  readonly titelNl: string;
  readonly doelUk: string;
  readonly doelNl: string;
  readonly ruimte: AiRuimte | 'beide';
  readonly aanbevolenAgent: AgentSlug;
  readonly startVoorwaarde: AutomatiseringStartVoorwaarde;
  readonly stopVoorwaarde: AutomatiseringStopVoorwaarde;
  readonly tijdslimietSec: number;
  readonly stappen: readonly AutomatiseringStapDef[];
}

/** 5 канонічних шаблонів контрольованої автоматизації з Розділу 11. */
export const AUTOMATISERING_SJABLONEN: readonly AutomatiseringSjabloon[] = Object.freeze([
  {
    id: 'berichten-schiften',
    slug: 'nieuwe-berichten-overzicht',
    titelUk: 'Розбір нових повідомлень',
    titelNl: 'Nieuwe berichten schiften',
    doelUk: 'Перевіряє непрочитані листи у підключеній скриньці й готує структуровану нотатку-огляд на Дошці без автоматичного надсилання відповідей.',
    doelNl: 'Controleert ongelezen berichten in het gekoppelde postvak en maakt een overzichtelijke notitie op het Bord zonder automatisch te antwoorden.',
    ruimte: 'prive',
    aanbevolenAgent: 'claude',
    startVoorwaarde: 'handmatig',
    stopVoorwaarde: 'bij_bevestiging',
    tijdslimietSec: 90,
    stappen: [
      {
        volgorde: 1,
        mogelijkheidId: 'mail_search_messages:gebruiker',
        titelUk: 'Знайти нові непрочитані листи',
        titelNl: 'Nieuwe ongelezen berichten zoeken',
        args: { query: 'is:unread newer_than:2d', max_results: 10 },
        externeGevolgen: false,
      },
      {
        volgorde: 2,
        mogelijkheidId: 'search_board:gebruiker',
        titelUk: 'Перевірити наявні огляди на Дошці',
        titelNl: 'Bestaande overzichten op het Bord controleren',
        args: { query: 'Поштовий огляд', kind: 'note' },
        externeGevolgen: false,
      },
    ],
  },
  {
    id: 'dag-samenvatting',
    slug: 'dagelijkse-samenvatting-voorbereiden',
    titelUk: 'Підготовка зведення дня',
    titelNl: 'Dagoverzicht voorbereiden',
    doelUk: 'Збирає актуальні задачі Дошки, найближчі події календаря та вузли Стріму пам’яті у єдиний огляд для користувача.',
    doelNl: 'Verzamelt openstaande bordtaken, eerstvolgende agenda-afspraken en geheugenknopen tot één overzicht voor de gebruiker.',
    ruimte: 'prive',
    aanbevolenAgent: 'claude',
    startVoorwaarde: 'handmatig',
    stopVoorwaarde: 'bij_fout',
    tijdslimietSec: 90,
    stappen: [
      {
        volgorde: 1,
        mogelijkheidId: 'mcp_board_list:gebruiker',
        titelUk: 'Прочитати поточні задачі та нотатки Дошки',
        titelNl: 'Actuele taken en notities op het Bord lezen',
        args: {},
        externeGevolgen: false,
      },
      {
        volgorde: 2,
        mogelijkheidId: 'calendar_list_events:gebruiker',
        titelUk: 'Переглянути найближчі події календаря',
        titelNl: 'Eerstvolgende agenda-afspraken bekijken',
        args: {},
        externeGevolgen: false,
      },
      {
        volgorde: 3,
        mogelijkheidId: 'geheugen_stroom_zoeken:gebruiker',
        titelUk: 'Отримати закріплені пріоритети зі Стріму пам’яті',
        titelNl: 'Vastgezette prioriteiten uit de geheugenstroom ophalen',
        args: { max_items: 8 },
        externeGevolgen: false,
      },
    ],
  },
  {
    id: 'project-status-controle',
    slug: 'projectstatus-en-ci-controle',
    titelUk: 'Перевірка стану проєкту',
    titelNl: 'Projectstatus controleren',
    doelUk: 'Перевіряє підключення GitHub, останні сховища й відкриті наскрізні задачі розробки у поточному просторі.',
    doelNl: 'Controleert de GitHub-koppeling, recente opslagplaatsen en openstaande doorlopende taken in de actieve ruimte.',
    ruimte: 'beide',
    aanbevolenAgent: 'codex',
    startVoorwaarde: 'handmatig',
    stopVoorwaarde: 'bij_fout',
    tijdslimietSec: 120,
    stappen: [
      {
        volgorde: 1,
        mogelijkheidId: 'github_status:gebruiker',
        titelUk: 'Перевірити стан підключення GitHub',
        titelNl: 'Status van de GitHub-koppeling controleren',
        args: {},
        externeGevolgen: false,
      },
      {
        volgorde: 2,
        mogelijkheidId: 'geheugen_taak_lezen:gebruiker',
        titelUk: 'Звірити відкриті наскрізні задачі',
        titelNl: 'Openstaande doorlopende taken vergelijken',
        args: { status: 'bezig', limiet: 20 },
        externeGevolgen: false,
      },
    ],
  },
  {
    id: 'taken-uit-inkomend',
    slug: 'taken-uit-inkomende-gegevens',
    titelUk: 'Створення завдань із вхідних даних',
    titelNl: 'Taken aanmaken uit inkomende gegevens',
    doelUk: 'Звіряє вхідні повідомлення та наявні картки Дошки перед контрольованою постановкою нових завдань без дублікатів.',
    doelNl: 'Vergelijkt inkomende meldingen en bestaande bordkaarten vóór gecontroleerde aanmaak van nieuwe taken zonder dubbels.',
    ruimte: 'prive',
    aanbevolenAgent: 'gpt',
    startVoorwaarde: 'handmatig',
    stopVoorwaarde: 'bij_bevestiging',
    tijdslimietSec: 120,
    stappen: [
      {
        volgorde: 1,
        mogelijkheidId: 'meldingen_overzicht_lezen:gebruiker',
        titelUk: 'Переглянути нові сповіщення простору',
        titelNl: 'Nieuwe meldingen van de ruimte bekijken',
        args: { limiet: 15 },
        externeGevolgen: false,
      },
      {
        volgorde: 2,
        mogelijkheidId: 'search_board:gebruiker',
        titelUk: 'Перевірити відсутність дублікатів на Дошці',
        titelNl: 'Controleren op dubbele items op het Bord',
        args: { kind: 'task' },
        externeGevolgen: false,
      },
    ],
  },
  {
    id: 'agenda-bewaking',
    slug: 'agenda-en-beschikbaarheid-controle',
    titelUk: 'Контроль календарних подій',
    titelNl: 'Agenda-afspraken en beschikbaarheid bewaken',
    doelUk: 'Перевіряє перелік календарів, розклад подій і вікна зайнятості для виявлення накладань у розкладі.',
    doelNl: 'Controleert de agendalijst, geplande afspraken en bezettingsvensters om overlappingen op te sporen.',
    ruimte: 'prive',
    aanbevolenAgent: 'gemini',
    startVoorwaarde: 'handmatig',
    stopVoorwaarde: 'bij_fout',
    tijdslimietSec: 90,
    stappen: [
      {
        volgorde: 1,
        mogelijkheidId: 'calendar_list_calendars:gebruiker',
        titelUk: 'Прочитати перелік підключених календарів',
        titelNl: 'Overzicht van gekoppelde agenda’s lezen',
        args: {},
        externeGevolgen: false,
      },
      {
        volgorde: 2,
        mogelijkheidId: 'calendar_check_beschikbaarheid:gebruiker',
        titelUk: 'Перевірити зайнятість і накладання подій',
        titelNl: 'Beschikbaarheid en overlappingen controleren',
        args: {},
        externeGevolgen: false,
      },
    ],
  },
]);

/** Перевірка рядків на випадкову присутність таємних ключів, паролів або маркерів доступу (Розділ 4, 14). */
const GEHEIM_PATROON = /\b(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[baprs]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{32,}|mcpa_[A-Za-z0-9_-]{24,}|mcpr_[A-Za-z0-9_-]{24,}|tvh_[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)\b/;

export function bevatGevoeligGeheimInAgentSysteem(tekst: unknown): boolean {
  if (typeof tekst !== 'string' || !tekst) return false;
  return GEHEIM_PATROON.test(tekst);
}

/** Усі 14 канонічних ідентифікаторів агентів платформи. */
export const ALLE_AGENT_SLUGS: readonly AgentSlug[] = Object.freeze(V2_AGENTEN.map((a) => a.slug));
