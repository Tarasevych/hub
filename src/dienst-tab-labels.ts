// Namen van de pagina's (tabs) van elke dienst, zodat het zijmenu de pagina's van een ANDERE dienst kan tonen
// zonder die dienst eerst te laden. De id's komen uit canonical-service (serviceTabs).
type Pair = readonly [string, string];

const LABELS: Record<string, Pair> = {
  klanten: ['Клієнти', 'Klanten'], overeenkomsten: ['Угоди', 'Overeenkomsten'], inzichten: ['Показники', 'Inzichten'],
  assistenten: ['Помічники', 'Assistenten'], koppelingen: ['Підключення', 'Koppelingen'],
  overview: ['Огляд', 'Overzicht'], recent: ['Останні', 'Recent'], tasks: ['Завдання', 'Taken'], calendar: ['Календар', 'Agenda'], notes: ['Нотатки', 'Notities'], zoek: ['Пошук', 'Zoeken'], sites: ['Сайти', 'Sites'],
  workspace: ['Робочий простір', 'Werkruimte'], agents: ['Агенти', 'Agenten'], runs: ['Запуски', 'Runs'], workflows: ['Процеси', 'Workflows'], telegram: ['Телеграм-центр', 'Telegram-centrum'], verbindingen: ['Підключення ШІ', 'AI-koppelingen'],
  mailboxes: ['Усі поштові скриньки', 'Alle postbussen'], inbox: ['Вхідні', 'Postvak IN'], starred: ['З зірочкою', 'Met ster'], snoozed: ['Відкладені', 'Gesnoozed'], sent: ['Надіслані', 'Verzonden'], drafts: ['Чернетки', 'Concepten'],
  archive: ['Архів', 'Archief'], labels: ['Мітки', 'Labels'], accounts: ['Облікові записи', 'Accounts'], local: ['Локальні', 'Lokaal'], unread: ['Непрочитані', 'Ongelezen'],
  all: ['Усі', 'Alle'], important: ['Важливі', 'Belangrijk'], spam: ['Спам', 'Spam'], trash: ['Кошик', 'Prullenbak'], subscriptions: ['Підписки', 'Abonnementen'],
  scheduled: ['Заплановані', 'Gepland'], settings: ['Налаштування', 'Instellingen'], contacts: ['Контакти й відправники', 'Contacten en afzenders'],
  workspaces: ['Простори', 'Werkruimtes'], capture: ['Захоплення', 'Vastleggen'], search: ['Пошук', 'Zoeken'], photos: ['Фото', "Foto's"], google: ['Диск Google', 'Google Drive'],
  onedrive: ['OneDrive', 'OneDrive'], dropbox: ['Dropbox', 'Dropbox'],
  repositories: ['Сховища', 'Repositories'], code: ['Код і редактор', 'Code en editor'], issues: ['Задачі', 'Vraagstukken'], pulls: ['Запити на злиття', 'Samenvoegingen'],
  actions: ['Конвеєри перевірок', 'CI-werkstromen'], releases: ['Випуски', 'Uitgaven'], sync: ['Дзеркало й пристрої', 'Spiegel en apparaten'],
  projects: ['Проєкти', 'Projecten'], documentation: ['Документація', 'Documentatie'], research: ['Дослідження', 'Onderzoek'], activity: ['Активність', 'Activiteit'],
  personalization: ['Персоналізація', 'Personalisatie'], menu: ['Меню', 'Menu'], themes: ['Вигляд і кольори', 'Weergave en kleuren'], languages: ['Мови', 'Talen'], widgets: ['Віджети', 'Widgets'], melding: ['Сповіщення', 'Meldingen'],
  sharing: ['Спільний доступ', 'Delen'], identity: ['Ідентичність', 'Identiteit'], account: ['Обліковий запис', 'Account'], sessions: ['Сесії', 'Sessies'], methods: ['Способи входу', 'Aanmeldmethoden'],
  security: ['Безпека', 'Beveiliging'], recovery: ['Відновлення', 'Herstel'], netwerken: ['Соціальні мережі', 'Sociale netwerken'], domeinen: ['Власні домени', 'Eigen domeinen'],
  vault: ['Сховище', 'Kluis'], oauth: ['Авторизація', 'OAuth'], access: ['Доступ', 'Toegang'], webhooks: ['Вебвиклики', 'Webhooks'], events: ['Події', 'Gebeurtenissen'], logs: ['Журнали', 'Logboeken'],
  import: ['Імпорт', 'Import'], reconciliation: ['Звірка', 'Afstemming'],
  contour: ['Секрети й ключі', 'Geheimen en sleutels'], updates: ['Оновлення', 'Updates'], ai: ['Доступ ШІ', 'AI-toegang'], apps: ['Застосунки', 'Apps'], devices: ['Пристрої', 'Apparaten'], sso: ['Єдиний вхід', 'Eenmalige aanmelding'], directories: ['Інтеграції', 'Integraties'], roles: ['Ролі', 'Rollen'],
  diagnostics: ['Діагностика', 'Diagnostiek'], audit: ['Аудит', 'Audit'],
  dashboard: ['Панель розгортання', 'Uitroloverzicht'], services: ['Сервіси', 'Diensten'], tools: ['Інструменти', 'Hulpmiddelen'], board: ['Дошка', 'Bord'], playground: ['Пісочниця', 'Zandbak'], traffic: ['Трафік', 'Verkeer'],
  connect: ['Підключення', 'Koppelen'], roadmap: ['Дорожня карта', 'Routekaart'], download: ['Завантаження', 'Ophalen'],
  // HUIS-001 (10.11.2026): ці вкладки не мали підпису — у чужому меню стояло англійське «Rooms», «Energy», «Files»…
  // Dezelfde paren als shared/huis-model.ts (HUIS_TAB_LABEL) en de tabstrook in VerenigdDienstApp.
  rooms: ['Кімнати', 'Kamers'], scenes: ['Сцени', 'Scènes'], automations: ['Автоматизації', 'Automatiseringen'], energy: ['Енергія', 'Energie'],
  integrations: ['Інтеграції', 'Integraties'], assistant: ['ШІ-помічник', 'AI-assistent'], showroom: ['Вітрина', 'Toonzaal'], planner: ['Калькулятор', 'Planner'],
  files: ['Мої файли', 'Mijn bestanden'],
  shared: ['Спільний доступ', 'Gedeeld'],
  family: ['Родина й ролі', 'Familie en rollen'],
  quota: ['Спільна квота', 'Gedeeld quotum'],
  node: ['Вузол і пауза', 'Knooppunt en pauze'],
  history: ['Історія та вихід', 'Geschiedenis en vertrek'],
};

/** Контекстні підписи вкладок (усувають розбіжності між боковим меню, пошуком і самою сторінкою сервісу). */
const DIENST_TAB_LABELS: Record<string, Pair> = {
  'ai/workspace': ['Робоча область', 'Werkgebied'],
  'ai/runs': ['Запуски', 'Uitvoeringen'],
  'ai/workflows': ['Сценарії', 'Werkstromen'],
  'ai/telegram': ['Телеграм-центр', 'Telegram-centrum'],
  'ai/verbindingen': ['Підключення ШІ', 'AI-koppelingen'],
  'mail/starred': ['Із зірочкою', 'Met ster'],
  'mail/snoozed': ['Відкладені', 'Uitgesteld'],
  'mail/all': ['Уся пошта', 'Alle e-mail'],
  'mail/subscriptions': ['Керування підписками', 'Abonnementen beheren'],
  'mail/local': ['Приватні', 'Privé'],
  'cloud/workspaces': ['Робочі простори', 'Werkruimtes'],
  'cloud/capture': ['Швидко зберегти', 'Snel opslaan'],
  'cloud/inbox': ['Швидкий вхід', 'Snelle invoer'],
  'github/research': ['Пошук', 'Onderzoek'],
  'github/accounts': ['Підключення', 'Accounts'],
  'huis/activity': ['Події', 'Gebeurtenissen'],
  'identity/widgets': ['Блоки', 'Blokken'],
  'identity/melding': ['Сповіщення', 'Meldingen'],
  'identity/sharing': ['Доступ', 'Toegang'],
  'api/verbindingen': ['Програмні підключення', 'API-koppelingen'],
  'api/vault': ['Сховище секретів', 'Geheimenkluis'],
  'api/access': ['Програмний доступ', 'API-toegang'],
  'api/reconciliation': ['Фактична реалізація', 'Feitelijke implementatie'],
  'admin/access': ['Користувачі та доступ', 'Gebruikers en toegang'],
  'admin/apps': ['Додатки та авторизація', 'Apps en OAuth'],
  'admin/directories': ['Інтеграції', 'Integraties'],
  'admin/audit': ['Журнал', 'Logboek'],
  'mcp/agents': ['Підключення ШІ', 'AI-koppelingen'],
  'mcp/apps': ['Додатки', 'Apps'],
  'mcp/connect': ['Підключити', 'Verbinden'],
  'mcp/roadmap': ['Що далі', 'Wat hierna'],
  'mcp/download': ['Архів на ПК', 'Archief op de pc'],
  'mcp/verbindingen': ['Технічні підключення', 'Technische verbindingen'],
  'connect/overview': ['Огляд', 'Overzicht'],
  'connect/devices': ['Пристрої', 'Apparaten'],
  'connect/family': ['Родина й ролі', 'Familie en rollen'],
  'connect/quota': ['Спільна квота', 'Gedeeld quotum'],
  'connect/node': ['Вузол і пауза', 'Knooppunt en pauze'],
  'connect/history': ['Історія та вихід', 'Geschiedenis en vertrek'],
};

const titleCase = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]+/g, ' ');

export function serviceTabLabel(tab: string, lang: 'uk' | 'nl', dienst?: string): string {
  const pair = (dienst ? DIENST_TAB_LABELS[`${dienst}/${tab}`] : undefined) || LABELS[tab];
  return pair ? pair[lang === 'uk' ? 0 : 1] : titleCase(tab);
}
