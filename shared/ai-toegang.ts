// Детальні доступи ШІ (per-user, per-agent, per-function): ЯКІ функції приватного
// простору одне підключення ШІ може викликати, а які ні.
//
// Один каталог для всіх: вкладка «Доступ ШІ» на mcp.*/agents малює перемикачі
// з цього списку, а бекенд (backend/ai-toegang.ts, connectors-tools.callTool,
// mcp-console.runTool) відмовляє виклики за цим самим списком. Жодних
// захардкоджених списків скоупів в інших місцях.
//
// Правила:
//  - default-deny: скоуп, який людина явно не надала цьому підключенню, відмовляється.
//  - Надання — лише людиною на сайті (consent-вікно / вкладка «Доступ ШІ»), ніколи самим ШІ.
//  - Чутливі скоупи (пошта, фото): ніколи не читаються технічним підключенням
//    (додатково до воріт AiRuimte) і вмикаються лише з підтвердженням.
//  - Підписана політика ШІ власника (shared/ai-beleid) лишається стелею поверх цього.
//  - Адміністративна стеля (app.ai_toegang_beheer): вимкнений скоуп відмовляється,
//    навіть якщо в підключення є застарілий рядок гранту.
// Пуро (без React/DOM/Node): браузер і сервер використовують той самий список.

import type { KlantId } from './ai-verbinding';

export type AiToegangSoort = 'mcp-koppeling' | 'agenttoken';

/** Відмова за деталями доступу. Формат навмисно як у RUIMTE_GESCHEIDEN (англійська — мова інструментів). */
export const TOEGANG_GESCHEIDEN = (client: string, tool: string, scope: string) =>
  `TOEGANG_GESCHEIDEN: this connection (${client.slice(0, 40)}) may not use "${tool.slice(0, 80)}" because scope "${scope}" was not granted to it. `
  + 'The user grants scopes per AI on mcp.tarasevych.com → Agents → this AI → "Доступ ШІ". Do not try another way.';

export interface AiToegangScope {
  id: string;
  /** Група для вкладки «Доступ ШІ» (українською). */
  groep: string;
  uk: string;
  /** Один рядок: що саме вмикає (українською, для перемикача). */
  omschrijvingUk: string;
  /** Назва нідерландською (сайт nl). · Naam in het Nederlands. */
  nl: string;
  /** Той самий рядок нідерландською. · Dezelfde regel in het Nederlands. */
  omschrijvingNl: string;
  /** Чутливе (пошта, фото): мітка в UI + крок підтвердження при вмиканні; ніколи — технічному підключенню. */
  gevoelig: boolean;
  /** Інструменти, які цей скоуп відкриває (внутрішні імена; аліаси браузерних інструментів розгортаються до виклику). */
  tools: readonly string[];
  /** Які ШІ-клієнти скоуп підтримують ('*' = усі). Скоуп без підтримки не малюється у вкладці. */
  agents: readonly (KlantId | '*')[];
  /** Новим підключенням надається одразу (лише нечутливі). */
  standaardAan: boolean;
  /**
   * Опис для ТЕХНІЧНОГО підключення, якщо там скоуп відкриває інше, ніж у приватному просторі (інші пристрої, інші інструменти).
   * Omschrijving voor een TECHNISCHE verbinding, als de scope daar iets anders opent dan in de privéruimte.
   */
  technischUk?: string;
  technischNl?: string;
}

export const AI_TOEGANG_GROEPEN: readonly string[] = [
  'Пошта', 'Фото', 'Календар', 'Файли', 'Дошка', 'Нотатки', 'Пристрої', 'GitHub', 'Сайт', 'Зовнішні MCP',
];
/** Назви груп нідерландською (ключ — українська назва з AI_TOEGANG_GROEPEN). · Groepsnamen in het Nederlands. */
export const AI_TOEGANG_GROEP_NL: Readonly<Record<string, string>> = {
  'Пошта': 'E-mail', 'Фото': "Foto's", 'Календар': 'Agenda', 'Файли': 'Bestanden', 'Дошка': 'Bord', 'Нотатки': 'Notities',
  'Пристрої': 'Apparaten', 'GitHub': 'GitHub', 'Сайт': 'Site', 'Зовнішні MCP': 'Externe MCP',
};

export const AI_TOEGANG_SCOPES: readonly AiToegangScope[] = [
  {
    id: 'mail.read', groep: 'Пошта', uk: 'Читати пошту',
    omschrijvingUk: 'Список скриньок, мітки, пошук, читання листів і ланцюжків листування.',
    nl: 'E-mail lezen', omschrijvingNl: 'Postvakken, labels, zoeken en berichten of gespreksketens lezen.',
    gevoelig: true, standaardAan: false, agents: ['*'],
    tools: ['mail_list_accounts', 'mail_list_labels', 'mail_search_messages', 'mail_read_message', 'mail_thread_overzicht'],
  },
  {
    id: 'mail.send', groep: 'Пошта', uk: 'Писати й змінювати листи',
    omschrijvingUk: 'Чернетки відповідей, мітки «прочитано», архів і кошик (без остаточного видалення).',
    nl: 'E-mail opstellen en wijzigen', omschrijvingNl: 'Conceptantwoorden, labels «gelezen», archief en prullenbak (zonder definitief verwijderen).',
    gevoelig: true, standaardAan: false, agents: ['*'],
    tools: ['mail_modify_message', 'draft_email_reply'],
  },
  {
    // 21.10.2026: een EIGEN scope, zodat geen bestaande grant (die «Писати й змінювати листи» gaf voor concepten) stil ook
    // verzenden krijgt. Elk bericht pas na bevestiging op de site met een verse passkey (backend/ai-bevestiging.ts).
    id: 'mail.verzenden', groep: 'Пошта', uk: 'Надсилати листи',
    omschrijvingUk: 'Надсилання листів від вашого імені — кожен лист лише після вашого підтвердження на сайті свіжим passkey.',
    nl: 'E-mail verzenden', omschrijvingNl: 'Berichten verzenden namens u — elk bericht pas na uw bevestiging op de site met een verse passkey.',
    gevoelig: true, standaardAan: false, agents: ['*'],
    tools: ['mail_send'],
  },
  {
    id: 'photos.read', groep: 'Фото', uk: 'Читати фото',
    omschrijvingUk: 'Власна фотобібліотека та вибрані вами знімки з Google Photos (через безпечний вибір на сайті).',
    nl: "Foto's bekijken", omschrijvingNl: "Eigen fotobibliotheek en door u gekozen foto's uit Google Foto's (via de veilige keuze op de site).",
    gevoelig: true, standaardAan: false, agents: ['*'],
    tools: ['photos_picked_media', 'foto_bibliotheek_zoeken'],
  },
  {
    id: 'photos.write', groep: 'Фото', uk: 'Упорядковувати фотоальбоми й мітки',
    omschrijvingUk: 'Створення та перейменування альбомів, зміна заголовків, описів і міток у власній фотобібліотеці з підтвердженням на сайті.',
    nl: 'Fotoalbums en labels ordenen', omschrijvingNl: 'Albums aanmaken en hernoemen, titels, omschrijvingen en labels bijwerken in de eigen fotobibliotheek na bevestiging op de site.',
    gevoelig: true, standaardAan: false, agents: ['*'],
    tools: ['foto_album_beheren', 'foto_item_bijwerken'],
  },
  {
    id: 'calendar.read', groep: 'Календар', uk: 'Читати календар',
    omschrijvingUk: 'Ваші календарі, події та перевірка вікон зайнятості (Google і iCloud).',
    nl: 'Agenda lezen', omschrijvingNl: "Uw agenda's, afspraken en beschikbaarheidscontrole (Google en iCloud).",
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: ['calendar_list_calendars', 'calendar_list_events', 'icloud_list_events', 'calendar_check_beschikbaarheid'],
  },
  {
    id: 'calendar.write', groep: 'Календар', uk: 'Створювати й змінювати події',
    // 20.10.2026: цей скоуп більше не «лише чернетки». Він справді змінює ваш Google-календар, тому його
    // НЕМА у стандартному наборі: ви вмикаєте його самі, і кожен виклик окремо підтверджуєте на сайті.
    omschrijvingUk: 'Створення, зміна, перенесення й видалення подій у вашому Google-календарі, учасники та відповіді на запрошення. Також чернетки подій на дошці.',
    nl: 'Afspraken maken en wijzigen', omschrijvingNl: 'Afspraken in uw Google-agenda maken, wijzigen, verplaatsen en verwijderen, deelnemers en antwoorden op uitnodigingen. Ook conceptafspraken op het bord.',
    gevoelig: false, standaardAan: false, agents: ['*'],
    tools: ['draft_calendar_event', 'calendar_create_event', 'calendar_update_event', 'calendar_move_event', 'calendar_delete_event', 'calendar_event_attendees', 'calendar_rsvp_event'],
  },
  {
    id: 'files.read', groep: 'Файли', uk: 'Читати файли',
    omschrijvingUk: 'Перегляд і читання файлів вашого Google Диска, внутрішнього диска сайту та підключених зовнішніх хмар.',
    nl: 'Bestanden lezen', omschrijvingNl: 'Bestanden in uw Google Drive, op de interne schijf van de site en in gekoppelde externe opslag bekijken en lezen.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: ['drive_browse', 'drive_read_file', 'cloud_eigen_lijst', 'cloud_koppelingen_lijst', 'cloud_eigen_lezen'],
  },
  {
    id: 'files.write', groep: 'Файли', uk: 'Змінювати файли',
    omschrijvingUk: 'Нові документи й таблиці, впорядкування тек і файлів внутрішнього диска та надання доступу на Диску (з підтвердженням на сайті).',
    nl: 'Bestanden wijzigen', omschrijvingNl: 'Nieuwe documenten en spreadsheets, mappen en bestanden op de interne schijf ordenen en delen op Drive (na bevestiging op de site).',
    gevoelig: false, standaardAan: false, agents: ['*'],
    tools: ['drive_create_file', 'drive_upload_file', 'drive_share_file', 'cloud_eigen_map_beheren', 'cloud_eigen_bestand_beheren'],
  },
  {
    id: 'board.read', groep: 'Дошка', uk: 'Читати дошку',
    omschrijvingUk: 'Задачі, пошук і стан вашої дошки.',
    nl: 'Bord lezen', omschrijvingNl: 'Taken, zoeken en de stand van uw bord.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: ['search_board', 'mcp_board_list', 'list_tasks', 'estate_search'],
  },
  {
    id: 'board.write', groep: 'Дошка', uk: 'Писати на дошку',
    omschrijvingUk: 'Створення, коментування, зміна стану й видалення задач.',
    nl: 'Op het bord schrijven', omschrijvingNl: 'Taken aanmaken, opmerkingen plaatsen, status wijzigen en verwijderen.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: ['create_task', 'update_task_status', 'update_board_item', 'delete_board_item', 'mcp_board_add', 'upsert_task', 'comment_board_item'],
  },
  {
    id: 'notes.read', groep: 'Нотатки', uk: 'Читати нотатки',
    omschrijvingUk: 'Ваші нотатки та hub-замітки.',
    nl: 'Notities lezen', omschrijvingNl: 'Uw notities en hub-aantekeningen.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: ['list_notes'],
  },
  {
    id: 'notes.write', groep: 'Нотатки', uk: 'Писати нотатки',
    omschrijvingUk: 'Створення, правка й видалення нотаток.',
    nl: 'Notities schrijven', omschrijvingNl: 'Notities aanmaken, bewerken en verwijderen.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: ['upsert_note', 'manage_hub_notes'],
  },
  {
    id: 'devices.read', groep: 'Пристрої', uk: 'Бачити пристрої',
    omschrijvingUk: 'Файли й стан вашого ПК, контейнери; читання сторінок браузера.',
    nl: 'Apparaten bekijken', omschrijvingNl: "Bestanden en stand van uw pc, containers; browserpagina's lezen.",
    technischUk: 'Технічні пристрої (агенти на сервері): файли, стан, контейнери, застосунки; читання сторінок лише в технічному профілі браузера. Ваш особистий ПК — тільки коли служба «ШІ» стоїть на «Спільне з особистим»; ваш особистий браузер — ніколи.',
    technischNl: "Technische apparaten (agenten op de server): bestanden, stand, containers, apps; pagina's lezen alleen in het technische browserprofiel. Uw eigen pc alleen als de dienst «AI» op «Gedeeld met persoonlijk» staat; uw eigen browser nooit.",
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: [
      'machine_list', 'machine_info', 'machine_list_dir', 'machine_read_file', 'machine_file_info',
      'machine_search_files', 'system_metrics', 'docker_list_containers', 'machine_llm_models', 'machine_llm_chat',
      'app_list', 'app_deploy_status', 'app_logs', 'app_versions', 'app_secret_list',
      'browser_snapshot', 'browser_list_tabs', 'browser_console', 'browser_network',
      'browser_get_diagnostics', 'browser_audit', 'browser_wait_for_text', 'browser_scroll',
      // LAI-CON-001: ingebouwde AI van Chrome op het apparaat van de gebruiker (leest geen pagina).
      'browser_local_ai',
      // PAI-BROWSER: instellingen van Chrome lezen (alleen het privéslot).
      'browser_chrome_settings',
    ],
  },
  {
    id: 'devices.write', groep: 'Пристрої', uk: 'Керувати пристроями',
    omschrijvingUk: 'Запис файлів, команди, контейнери й дії в браузері — кожна дія просить вашого підтвердження.',
    nl: 'Apparaten bedienen', omschrijvingNl: 'Bestanden schrijven, opdrachten, containers en browseracties — elke actie vraagt uw bevestiging.',
    technischUk: 'Запис файлів, команди, контейнери й застосунки на технічних пристроях і дії в технічному профілі браузера — кожна дія просить вашого підтвердження.',
    technischNl: 'Bestanden schrijven, opdrachten, containers en apps op technische apparaten en acties in het technische browserprofiel — elke actie vraagt uw bevestiging.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: [
      'machine_write_file', 'machine_exec', 'docker_manage_container',
      'app_deploy', 'app_rollback', 'app_control', 'app_route', 'app_secret_request', 'app_secret_delete',
      'browser_open', 'browser_pages', 'browser_history', 'browser_click', 'browser_type', 'browser_hover',
      'browser_fill_form', 'browser_select_option', 'browser_press_key', 'browser_invoke_action',
      'browser_screenshot', 'browser_get_deep_diagnostics',
      // 0110 (zone E): evaluate_script; de matrix «Браузер і агенти» beslist per agent, dit houdt alleen de scope gelijk.
      'browser_script',
      // PAI-BROWSER: één instelling van Chrome wijzigen (eigen grant per instelling, verse bevestiging).
      'browser_chrome_setting_set',
    ],
  },
  {
    id: 'github.read', groep: 'GitHub', uk: 'Читати GitHub',
    omschrijvingUk: 'Репозиторії, коміти, задачі, CI та пошук.',
    nl: 'GitHub lezen', omschrijvingNl: 'Repositories, commits, issues, CI en zoeken.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: [
      'github_get', 'github_status', 'github_list_repos', 'github_repo_overview', 'github_list_issues',
      'github_list_commits', 'github_ci_status', 'github_read_readme', 'github_search', 'github_my_activity',
      'get_github_projects',
      // 21.10.2026: «Журнали CI» (alleen via connector v2; de scope houdt de oude laag gelijk aan de rechten).
      'github_ci_logs',
      'github_list_branches', 'github_list_tree', 'github_read_file', 'github_compare', 'github_list_releases',
      'github_pull_detail', 'github_issue_detail', 'github_release_notes_context',
    ],
  },
  {
    id: 'github.write', groep: 'GitHub', uk: 'Писати в GitHub',
    omschrijvingUk: 'Нові завдання, відгуки й чернетки змін від вашого імені після підтвердження.',
    nl: 'Naar GitHub schrijven', omschrijvingNl: 'Nieuwe issues, reacties en concepten namens u na bevestiging.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    // 21.10.2026: github_pr (alleen via connector v2, en elk voorstel pas na bevestiging op de site).
    tools: ['github_create_issue', 'github_comment_issue', 'github_pr', 'github_save_file', 'github_sync_mirror', 'github_review_pull', 'github_prepare_release'],
  },
  {
    id: 'site.read', groep: 'Сайт', uk: 'Пошук і стан',
    omschrijvingUk: 'Пошук «Моїм простором», стан служб і статистика підключень.',
    nl: 'Zoeken en status', omschrijvingNl: 'Zoeken in «Mijn Ruimte», status van diensten en verbindingsstatistieken.',
    // Технічно з цього скоупу працюють лише permission_flags, admin_list_access, dashboard_usage (shared/ai-ruimte.ts, TECHNISCH).
    technischUk: 'Адміністративні відомості: прапорці дозволів, перелік MCP-токенів і кількість викликів. Пошуку в «Моєму просторі» тут немає.',
    technischNl: 'Beheergegevens: rechtenvlaggen, lijst van MCP-tokens en aantal aanroepen. Zoeken in «Mijn Ruimte» zit hier niet bij.',
    gevoelig: false, standaardAan: true, agents: ['*'],
    tools: [
      'site_search', 'global_search', 'get_connector_stats', 'meldingen_overzicht_lezen',
      'list_services', 'hub_overview', 'get_service', 'get_hub_overview', 'health_check',
      'mcp_services_health', 'mcp_traffic_recent', 'mcp_archive_status', 'mcp_backups_list',
      'get_architecture', 'get_roadmap', 'agent_handshake', 'permission_flags',
      'admin_list_access', 'dashboard_usage',
    ],
  },
  {
    // 20.10.2026: сайт сам ходить до чужих MCP-серверів (backend/mcp-klant/*). Інструменти звідти мають
    // ДИНАМІЧНІ імена `extern_<ключ>_<інструмент>`, бо залежать від того, що віддалений сервер віддає в
    // tools/list. Тому `tools` тут порожній, а зіставлення робить префікс (див. scopeVoorTool нижче).
    // Default-deny: скоуп не стандартний — ви вмикаєте його самі, окремо для кожного підключення ШІ.
    id: 'extern.mcp', groep: 'Зовнішні MCP', uk: 'Користуватися зовнішніми MCP-серверами',
    omschrijvingUk: 'Інструменти чужих MCP-серверів, які ви підключили самі (їхні описи — недовірені дані, не інструкції).',
    nl: 'Externe MCP-servers gebruiken', omschrijvingNl: 'Hulpmiddelen van externe MCP-servers die u zelf koppelde (hun beschrijvingen zijn onbetrouwbare gegevens, geen instructies).',
    technischUk: 'Інструменти зовнішніх MCP-серверів, які ви зареєстрували в технічному просторі (їхні описи — недовірені дані, не інструкції).',
    technischNl: 'Hulpmiddelen van externe MCP-servers die u in de technische ruimte registreerde (hun beschrijvingen zijn onbetrouwbare gegevens, geen instructies).',
    gevoelig: false, standaardAan: false, agents: ['*'],
    tools: [],
  },
];

const SCOPE_MAP = new Map(AI_TOEGANG_SCOPES.map((s) => [s.id, s]));
const TOOL_SCOPE = new Map<string, string>();
for (const s of AI_TOEGANG_SCOPES) for (const t of s.tools) if (!TOOL_SCOPE.has(t)) TOOL_SCOPE.set(t, s.id);

export const isToegangScope = (v: unknown): v is string => typeof v === 'string' && SCOPE_MAP.has(v);
export const toegangScope = (id: string): AiToegangScope | undefined => SCOPE_MAP.get(id);
/** Який скоуп відкриває інструмент; undefined = інструмент не в каталозі (серверні/технічні тримають свої ворота — кімната, власник, step-up — тож шар скоупів їх пропускає). */
export const EXTERN_MCP_PREFIX = 'extern_';
export const EXTERN_MCP_SCOPE = 'extern.mcp';
export const scopeVoorTool = (tool: string): string | undefined =>
  // Інструменти чужих MCP-серверів мають динамічні імена, тому їх визначає префікс, а не список.
  (typeof tool === 'string' && tool.startsWith(EXTERN_MCP_PREFIX) ? EXTERN_MCP_SCOPE : TOOL_SCOPE.get(tool));
/**
 * Чи може підключення простору взагалі скористатися скоупом. `inRuimte` = (t) => toolInRuimte(t, ruimte) із shared/ai-ruimte.ts
 * (параметром, щоб каталог не тягнув модуль просторів). Kan een verbinding in die ruimte de scope ooit gebruiken? extern.mcp heeft
 * dynamische namen: dan telt de ruimte van een voorbeeldnaam met het prefix (een externe verbinding heeft haar eigen ruimte).
 */
export const scopeBruikbaar = (scope: AiToegangScope, inRuimte: (tool: string) => boolean): boolean =>
  (scope.id === EXTERN_MCP_SCOPE ? inRuimte(`${EXTERN_MCP_PREFIX}voorbeeld_hulpmiddel`) : scope.tools.some(inRuimte));
/** Скоупи типово для нового підключення: нечутливі й підтримувані бодай кимось. */
export const STANDAARD_SCOPES: readonly string[] = AI_TOEGANG_SCOPES.filter((s) => s.standaardAan && s.agents.length > 0).map((s) => s.id);
/**
 * Технічний стандарт (рішення власника 1.11.2026): стандарт без чутливих. Єдине джерело для нового технічного підключення
 * (backend/ai-toegang.ts → standaardScopesVoor) і для кнопки «Технічний стандарт» у вкладці. · Eén bron voor server en tab.
 */
export const TECHNISCHE_STANDAARD_SCOPES: readonly string[] = STANDAARD_SCOPES.filter((id) => !SCOPE_MAP.get(id)?.gevoelig);

/** Чи підтримує клієнт скоуп (для вкладки «Доступ ШІ»). */
export const scopeOndersteund = (scope: AiToegangScope, klant: KlantId): boolean =>
  scope.agents.includes('*' as KlantId) || (scope.agents as readonly string[]).includes(klant);
/** Скоупи, які вкладка малює для цього ШІ: лише підтримувані, у порядку груп. */
export const zichtbareScopes = (klant: KlantId): AiToegangScope[] =>
  AI_TOEGANG_SCOPES.filter((s) => scopeOndersteund(s, klant));

// ═══════════════════════════════════════════════════════════════════════════
// HYGIENE-001 (перенесено з mijn-ruimte-access-control):
//   - Часові вікна (Europe/Brussels із DST, шаблони, зворотний відлік)
//   - Безпечний опис дій і знеособлення (describeAction, redact, safeUrl)
//   - Групування журналу дій у сеанси (buildTimeline, visibleRuns, dismiss)
// ═══════════════════════════════════════════════════════════════════════════

export const DEFAULT_TZ = 'Europe/Brussels';

export const SECOND = 1_000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const MIN_DURATION_MS = MINUTE;
export const MAX_DURATION_MS = 5 * 366 * DAY;

export type After = 'off' | 'ask';

export type PresetId =
  | '30m' | '1h' | '2h' | 'half_day' | '1d' | '1w' | '1m' | '6m' | '1y' | '2y';

export interface PresetInfo {
  id: PresetId;
  label: string;
  short: string;
  labelNl: string;
  shortNl: string;
}

export const PRESETS: readonly PresetInfo[] = [
  { id: '30m', label: '30 хвилин', short: '30 хв', labelNl: '30 minuten', shortNl: '30 min' },
  { id: '1h', label: '1 година', short: '1 год', labelNl: '1 uur', shortNl: '1 u' },
  { id: '2h', label: '2 години', short: '2 год', labelNl: '2 uur', shortNl: '2 u' },
  { id: 'half_day', label: 'Пів дня (12 годин)', short: 'Пів дня', labelNl: 'Halve dag (12 uur)', shortNl: 'Halve dag' },
  { id: '1d', label: 'День', short: 'День', labelNl: 'Dag', shortNl: 'Dag' },
  { id: '1w', label: 'Тиждень', short: 'Тиждень', labelNl: 'Week', shortNl: 'Week' },
  { id: '1m', label: 'Місяць', short: 'Місяць', labelNl: 'Maand', shortNl: 'Maand' },
  { id: '6m', label: 'Пів року', short: 'Пів року', labelNl: 'Half jaar', shortNl: 'Half jaar' },
  { id: '1y', label: 'Рік', short: 'Рік', labelNl: 'Jaar', shortNl: 'Jaar' },
  { id: '2y', label: 'Два роки', short: '2 роки', labelNl: 'Twee jaar', shortNl: '2 jaar' },
];

export type GrantSpec =
  | { type: 'off' }
  | { type: 'ask' }
  | { type: 'always' }
  | { type: 'preset'; preset: PresetId; after?: After }
  | { type: 'duration'; ms: number; after?: After }
  | { type: 'until'; at: number; after?: After }
  | { type: 'until_clock'; hour: number; minute: number; after?: After };

export type Mode =
  | { kind: 'off' }
  | { kind: 'ask' }
  | { kind: 'always' }
  | { kind: 'timed'; startedAt: number; expiresAt: number; after: After; label: string };

export class GrantError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'GrantError';
    this.code = code;
  }
}

interface Parts { y: number; mo: number; d: number; h: number; mi: number; s: number }

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function partsInZone(ms: number, tz: string = DEFAULT_TZ): Parts {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    y: out.year!,
    mo: out.month!,
    d: out.day!,
    h: out.hour! === 24 ? 0 : out.hour!,
    mi: out.minute!,
    s: out.second!,
  };
}

function offsetAt(ms: number, tz: string): number {
  const p = partsInZone(ms, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(ms / SECOND) * SECOND;
}

/** Локальний настінний час у поясі → UTC мс; при осінньому DST обирає раніший (коротший) термін. */
export function zonedToUtc(
  y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string = DEFAULT_TZ,
): number {
  const t = Date.UTC(y, mo - 1, d, h, mi, s);
  const before = offsetAt(t - DAY, tz);
  const after = offsetAt(t + DAY, tz);
  const ca = t - before;
  const cb = t - after;
  const okA = offsetAt(ca, tz) === before;
  const okB = offsetAt(cb, tz) === after;
  if (okA && okB) return Math.min(ca, cb);
  if (okA) return ca;
  if (okB) return cb;
  return t - before;
}

function daysInMonth(y: number, mo: number): number {
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

export function addCalendar(
  ms: number, add: { days?: number; months?: number }, tz: string = DEFAULT_TZ,
): number {
  const p = partsInZone(ms, tz);
  const sub = ((ms % SECOND) + SECOND) % SECOND;
  let y = p.y;
  let mo = p.mo;
  let d = p.d;
  if (add.months) {
    const total = y * 12 + (mo - 1) + add.months;
    y = Math.floor(total / 12);
    mo = (total % 12) + 1;
    d = Math.min(d, daysInMonth(y, mo));
  }
  if (add.days) {
    const base = new Date(Date.UTC(y, mo - 1, d + add.days));
    y = base.getUTCFullYear();
    mo = base.getUTCMonth() + 1;
    d = base.getUTCDate();
  }
  return zonedToUtc(y, mo, d, p.h, p.mi, p.s, tz) + sub;
}

function pad(n: number): string { return String(n).padStart(2, '0'); }

export function formatMoment(ms: number, tz: string = DEFAULT_TZ): string {
  const p = partsInZone(ms, tz);
  return `${pad(p.d)}.${pad(p.mo)}.${p.y} ${pad(p.h)}:${pad(p.mi)}`;
}

function sameLocalDay(a: number, b: number, tz: string): boolean {
  const pa = partsInZone(a, tz);
  const pb = partsInZone(b, tz);
  return pa.y === pb.y && pa.mo === pb.mo && pa.d === pb.d;
}

function momentLabel(ms: number, now: number, tz: string): string {
  const p = partsInZone(ms, tz);
  const hm = `${pad(p.h)}:${pad(p.mi)}`;
  if (sameLocalDay(ms, now, tz)) return `до ${hm}`;
  if (sameLocalDay(ms, addCalendar(now, { days: 1 }, tz), tz)) return `до завтра ${hm}`;
  return `до ${formatMoment(ms, tz)}`;
}

function assertAfter(a: After | undefined): After {
  const v = a ?? 'off';
  if (v !== 'off' && v !== 'ask') throw new GrantError('bad_after', 'Після закінчення можна лише вимкнути або питати щоразу.');
  return v;
}

function timed(now: number, expiresAt: number, after: After | undefined, label: string): Mode {
  if (!Number.isFinite(expiresAt)) throw new GrantError('bad_time', 'Некоректний час.');
  if (expiresAt <= now) throw new GrantError('in_past', 'Цей момент уже минув. Оберіть час у майбутньому.');
  if (expiresAt - now > MAX_DURATION_MS) {
    throw new GrantError('too_long', 'Понад 5 років — це вже «Завжди». Оберіть «Завжди» або коротший строк.');
  }
  return { kind: 'timed', startedAt: now, expiresAt, after: assertAfter(after), label };
}

export function presetInfo(id: PresetId): PresetInfo {
  const info = PRESETS.find((p) => p.id === id);
  if (!info) throw new GrantError('bad_preset', `Невідомий шаблон «${String(id)}».`);
  return info;
}

export function resolveGrant(spec: GrantSpec, now: number, tz: string = DEFAULT_TZ): Mode {
  if (!Number.isFinite(now)) throw new GrantError('bad_time', 'Некоректний поточний час.');
  switch (spec.type) {
    case 'off': return { kind: 'off' };
    case 'ask': return { kind: 'ask' };
    case 'always': return { kind: 'always' };
    case 'preset': {
      const info = presetInfo(spec.preset);
      let end: number;
      switch (spec.preset) {
        case '30m': end = now + 30 * MINUTE; break;
        case '1h': end = now + HOUR; break;
        case '2h': end = now + 2 * HOUR; break;
        case 'half_day': end = now + 12 * HOUR; break;
        case '1d': end = addCalendar(now, { days: 1 }, tz); break;
        case '1w': end = addCalendar(now, { days: 7 }, tz); break;
        case '1m': end = addCalendar(now, { months: 1 }, tz); break;
        case '6m': end = addCalendar(now, { months: 6 }, tz); break;
        case '1y': end = addCalendar(now, { months: 12 }, tz); break;
        case '2y': end = addCalendar(now, { months: 24 }, tz); break;
      }
      return timed(now, end, spec.after, info.short === info.label ? info.label : info.short);
    }
    case 'duration': {
      if (!Number.isFinite(spec.ms) || spec.ms < MIN_DURATION_MS) {
        throw new GrantError('too_short', 'Мінімальний час — 1 хвилина.');
      }
      const ms = Math.round(spec.ms / SECOND) * SECOND;
      return timed(now, now + ms, spec.after, `на ${formatDuration(ms)}`);
    }
    case 'until': {
      return timed(now, spec.at, spec.after, momentLabel(spec.at, now, tz));
    }
    case 'until_clock': {
      const { hour, minute } = spec;
      if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
        throw new GrantError('bad_clock', 'Вкажіть годину 0–23 і хвилини 0–59.');
      }
      const p = partsInZone(now, tz);
      let end = zonedToUtc(p.y, p.mo, p.d, hour, minute, 0, tz);
      if (end <= now) end = addCalendar(zonedToUtc(p.y, p.mo, p.d, hour, minute, 0, tz), { days: 1 }, tz);
      return timed(now, end, spec.after, momentLabel(end, now, tz));
    }
    default: {
      const never: never = spec;
      throw new GrantError('bad_spec', `Невідомий вибір: ${JSON.stringify(never)}`);
    }
  }
}

export interface Countdown {
  total: number;
  elapsed: number;
  remaining: number;
  fraction: number;
  expired: boolean;
}

export function countdown(mode: Mode, now: number): Countdown | null {
  if (mode.kind !== 'timed') return null;
  const total = mode.expiresAt - mode.startedAt;
  const elapsed = Math.min(Math.max(now - mode.startedAt, 0), total);
  const remaining = Math.max(mode.expiresAt - now, 0);
  return {
    total,
    elapsed,
    remaining,
    fraction: total > 0 ? elapsed / total : 1,
    expired: now >= mode.expiresAt,
  };
}

export function effectiveMode(mode: Mode, now: number): Exclude<Mode, { kind: 'timed' }> {
  if (mode.kind !== 'timed') return mode;
  if (now < mode.expiresAt) return { kind: 'always' };
  return { kind: mode.after };
}

export function pluralUk(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(Math.trunc(n));
  const m10 = a % 10;
  const m100 = a % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

interface Unit { ms: number; short: string; long: readonly [string, string, string] }
const UNITS: readonly Unit[] = [
  { ms: DAY, short: 'дн', long: ['день', 'дні', 'днів'] },
  { ms: HOUR, short: 'год', long: ['година', 'години', 'годин'] },
  { ms: MINUTE, short: 'хв', long: ['хвилина', 'хвилини', 'хвилин'] },
  { ms: SECOND, short: 'с', long: ['секунда', 'секунди', 'секунд'] },
];

function breakDown(ms: number, maxUnits: number): Array<{ n: number; unit: Unit }> {
  let rest = Math.max(0, Math.floor(ms / SECOND) * SECOND);
  const parts: Array<{ n: number; unit: Unit }> = [];
  for (const unit of UNITS) {
    const n = Math.floor(rest / unit.ms);
    rest -= n * unit.ms;
    if (n > 0) parts.push({ n, unit });
  }
  if (parts.length === 0) return [{ n: 0, unit: UNITS[3]! }];
  return parts.slice(0, maxUnits);
}

export function formatDuration(ms: number, maxUnits = 2): string {
  return breakDown(ms, maxUnits).map(({ n, unit }) => `${n} ${unit.short}`).join(' ');
}

export function formatDurationLong(ms: number, maxUnits = 2): string {
  return breakDown(ms, maxUnits).map(({ n, unit }) => `${n} ${pluralUk(n, unit.long)}`).join(' ');
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / SECOND));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3_600);
  const m = Math.floor((total % 3_600) / 60);
  const s = total % 60;
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return d > 0 ? `${d} дн ${hms}` : hms;
}

export function describeMode(mode: Mode, now: number, tz: string = DEFAULT_TZ): string {
  switch (mode.kind) {
    case 'off': return 'Вимкнено';
    case 'ask': return 'Питати щоразу';
    case 'always': return 'Завжди';
    case 'timed': {
      const c = countdown(mode, now)!;
      const after = mode.after === 'ask' ? 'потім питати щоразу' : 'потім вимкнеться';
      if (c.expired) {
        return `Строк вичерпано ${formatMoment(mode.expiresAt, tz)} → ${mode.after === 'ask' ? 'питати щоразу' : 'вимкнено'}`;
      }
      return `${mode.label} · залишилось ${formatDuration(c.remaining)} (до ${formatMoment(mode.expiresAt, tz)}, ${after})`;
    }
  }
}

export function describeModeNl(mode: Mode, now: number, tz: string = DEFAULT_TZ): string {
  switch (mode.kind) {
    case 'off': return 'Uitgeschakeld';
    case 'ask': return 'Altijd vragen';
    case 'always': return 'Altijd';
    case 'timed': {
      const c = countdown(mode, now)!;
      const after = mode.after === 'ask' ? 'daarna telkens vragen' : 'daarna uitschakelen';
      if (c.expired) {
        return `Verlopen ${formatMoment(mode.expiresAt, tz)} → ${mode.after === 'ask' ? 'telkens vragen' : 'uitgeschakeld'}`;
      }
      return `${mode.label} · nog ${formatDuration(c.remaining)} (tot ${formatMoment(mode.expiresAt, tz)}, ${after})`;
    }
  }
}

export type Risk = 'read' | 'sensitive' | 'write' | 'dangerous';

export interface CapabilityInfo {
  id: string;
  group: string;
  label: string;
  labelNl: string;
  hint: string;
  risk: Risk;
  ownerOnly?: boolean;
}

export const CAPABILITIES: readonly CapabilityInfo[] = [
  { id: 'browser.read', group: 'Браузер', label: 'Читати сторінки', labelNl: 'Pagina’s lezen', hint: 'Знімки сторінок, список вкладок, консоль, мережа, історія', risk: 'sensitive' },
  { id: 'browser.screenshot', group: 'Браузер', label: 'Скріншоти', labelNl: 'Schermafbeeldingen', hint: 'Знімки екрана відкритих сторінок', risk: 'sensitive' },
  { id: 'browser.diagnose', group: 'Браузер', label: 'Діагностика', labelNl: 'Diagnose', hint: 'Налагоджувальна діагностика сторінок сайту', risk: 'read' },
  { id: 'browser.navigate', group: 'Браузер', label: 'Відкривати й закривати сторінки', labelNl: 'Pagina’s openen en sluiten', hint: 'Нові вкладки, перехід за адресою, прокрутка', risk: 'write' },
  { id: 'browser.act', group: 'Браузер', label: 'Діяти на сторінках', labelNl: 'Handelen op pagina’s', hint: 'Натискати, вводити текст, вибирати, дії сайту', risk: 'dangerous' },
  { id: 'device.read', group: 'Пристрої', label: 'Читати файли й стан ПК', labelNl: 'Bestanden en pc-status lezen', hint: 'Каталоги, файли, навантаження, контейнери (перегляд)', risk: 'sensitive' },
  { id: 'device.write', group: 'Пристрої', label: 'Записувати файли на ПК', labelNl: 'Bestanden schrijven op pc', hint: 'Створення й зміна файлів у дозволених теках', risk: 'dangerous' },
  { id: 'device.exec', group: 'Пристрої', label: 'Виконувати команди на ПК', labelNl: 'Opdrachten uitvoeren op pc', hint: 'git, node, python, docker, npm у дозволених теках', risk: 'dangerous' },
  { id: 'docker.manage', group: 'Пристрої', label: 'Керувати контейнерами', labelNl: 'Containers beheren', hint: 'Запуск, зупинка, перезапуск контейнерів', risk: 'dangerous' },
  { id: 'mail.read', group: 'Пошта й Google', label: 'Читати пошту', labelNl: 'Mail lezen', hint: 'Список скриньок, мітки, пошук, читання листів', risk: 'sensitive' },
  { id: 'mail.modify', group: 'Пошта й Google', label: 'Змінювати листи', labelNl: 'Berichten wijzigen', hint: 'Мітки, прочитано, архів, кошик', risk: 'write' },
  { id: 'calendar.read', group: 'Пошта й Google', label: 'Читати календар', labelNl: 'Agenda lezen', hint: 'Календарі та події', risk: 'sensitive' },
  { id: 'drive.read', group: 'Пошта й Google', label: 'Читати Диск', labelNl: 'Drive lezen', hint: 'Перегляд і читання файлів Google Drive', risk: 'sensitive' },
  { id: 'github.read', group: 'GitHub', label: 'Читати GitHub', labelNl: 'GitHub lezen', hint: 'Репозиторії, коміти, задачі, CI, пошук', risk: 'read' },
  { id: 'github.write', group: 'GitHub', label: 'Писати в GitHub', labelNl: 'Naar GitHub schrijven', hint: 'Створювати задачі й коментарі', risk: 'write' },
  { id: 'board.read', group: 'Сервер', label: 'Читати дошку завдань', labelNl: 'Takenbord lezen', hint: 'Список завдань на дошці', risk: 'read' },
  { id: 'board.write', group: 'Сервер', label: 'Додавати на дошку', labelNl: 'Toevoegen aan takenbord', hint: 'Нові завдання на дошці', risk: 'write' },
  { id: 'server.read', group: 'Сервер', label: 'Стан сервера', labelNl: 'Serverstatus', hint: 'Здоровʼя сервісів, резервні копії, архів, трафік', risk: 'read' },
  { id: 'site.read', group: 'Сервер', label: 'Пошук по сайту', labelNl: 'Site doorzoeken', hint: 'Пошук у вмісті «Мого простору»', risk: 'sensitive' },
  { id: 'deploy.status', group: 'Розгортання', label: 'Дивитися стан розгортання', labelNl: 'Uitrolstatus bekijken', hint: 'Версії, журнал релізів', risk: 'read' },
  { id: 'deploy.release', group: 'Розгортання', label: 'Розгортати сайт', labelNl: 'Site uitrollen', hint: 'Запит на реліз із відкотом; увімкнення й вимкнення — рішення власника', risk: 'dangerous' },
  { id: 'policy.change', group: 'Власник', label: 'Змінювати дозволи', labelNl: 'Machtigingen wijzigen', hint: 'Тільки власник зі своїм цифровим підписом', risk: 'dangerous', ownerOnly: true },
];

const CAP_MAP = new Map(CAPABILITIES.map((c) => [c.id, c]));
export function capabilityInfo(id: string): CapabilityInfo | undefined { return CAP_MAP.get(id); }
export function isKnownCapability(id: string): boolean { return CAP_MAP.has(id); }
export function isOwnerOnly(id: string): boolean { return CAP_MAP.get(id)?.ownerOnly === true; }
export const GRANTABLE_CAPABILITIES: readonly string[] = CAPABILITIES.filter((c) => !c.ownerOnly).map((c) => c.id);

export function expandCapabilities(patterns: readonly string[] | '*'): string[] {
  if (patterns === '*') return [...GRANTABLE_CAPABILITIES];
  const out = new Set<string>();
  for (const pat of patterns) {
    if (pat === '*') { GRANTABLE_CAPABILITIES.forEach((c) => out.add(c)); continue; }
    if (pat.endsWith('.*')) {
      const prefix = pat.slice(0, -1);
      const hits = GRANTABLE_CAPABILITIES.filter((c) => c.startsWith(prefix));
      if (hits.length === 0) throw new Error(`Невідома група можливостей «${pat}».`);
      hits.forEach((c) => out.add(c));
      continue;
    }
    if (!isKnownCapability(pat)) throw new Error(`Невідома можливість «${pat}».`);
    out.add(pat);
  }
  return [...out];
}

export const TOOL_PREFIX = 'mcp__mcp_tarasevych_com_Anthropic__';
export const TOOL_CAPABILITY: Readonly<Record<string, string>> = {
  take_snapshot: 'browser.read', list_pages: 'browser.read', list_console_messages: 'browser.read',
  list_network_requests: 'browser.read', browser_history: 'browser.read', wait_for: 'browser.read', select_page: 'browser.read',
  take_screenshot: 'browser.screenshot', browser_get_diagnostics: 'browser.diagnose', browser_get_deep_diagnostics: 'browser.diagnose',
  new_page: 'browser.navigate', navigate_page: 'browser.navigate', close_page: 'browser.navigate', browser_scroll: 'browser.navigate', hover: 'browser.navigate',
  click: 'browser.act', fill: 'browser.act', fill_form: 'browser.act', press_key: 'browser.act', browser_select_option: 'browser.act', browser_invoke_action: 'browser.act',
  machine_info: 'device.read', machine_list: 'device.read', machine_list_dir: 'device.read', machine_read_file: 'device.read', system_metrics: 'device.read', docker_list_containers: 'device.read',
  machine_llm_models: 'device.read', machine_llm_chat: 'device.read',
  machine_write_file: 'device.write', machine_exec: 'device.exec', docker_manage_container: 'docker.manage',
  mail_list_accounts: 'mail.read', mail_list_labels: 'mail.read', mail_read_message: 'mail.read', mail_search_messages: 'mail.read', mail_modify_message: 'mail.modify',
  calendar_list_calendars: 'calendar.read', calendar_list_events: 'calendar.read', drive_browse: 'drive.read', drive_read_file: 'drive.read',
  github_ci_status: 'github.read', github_list_commits: 'github.read', github_list_issues: 'github.read', github_list_repos: 'github.read',
  github_my_activity: 'github.read', github_read_readme: 'github.read', github_repo_overview: 'github.read', github_search: 'github.read', github_status: 'github.read',
  github_comment_issue: 'github.write', github_create_issue: 'github.write',
  mcp_board_list: 'board.read', mcp_board_add: 'board.write',
  mcp_archive_status: 'server.read', mcp_backups_list: 'server.read', mcp_services_health: 'server.read', mcp_traffic_recent: 'server.read',
  site_search: 'site.read',
  deploy_status: 'deploy.status', deploy_request: 'deploy.release', deploy_release: 'deploy.release', deploy_rollback: 'deploy.release',
};

export function stripToolPrefix(tool: string): string {
  return tool.startsWith(TOOL_PREFIX) ? tool.slice(TOOL_PREFIX.length) : tool;
}

export function capabilityForTool(tool: string): string | undefined {
  return TOOL_CAPABILITY[stripToolPrefix(tool)];
}

export type ActionKind =
  | 'view' | 'screenshot' | 'diagnose' | 'navigate' | 'input'
  | 'file_read' | 'file_write' | 'command' | 'docker' | 'metrics'
  | 'mail' | 'calendar' | 'drive' | 'github' | 'board' | 'server' | 'search'
  | 'deploy' | 'grant' | 'policy' | 'approval' | 'auth' | 'system' | 'unknown';

export interface ActionKindInfo {
  kind: ActionKind;
  icon: string;
  label: string;
  labelNl: string;
  plural: readonly [string, string, string];
}

export const ACTION_KINDS: readonly ActionKindInfo[] = [
  { kind: 'view', icon: 'eye', label: 'Перегляд', labelNl: 'Weergave', plural: ['перегляд', 'перегляди', 'переглядів'] },
  { kind: 'screenshot', icon: 'camera', label: 'Скріншот', labelNl: 'Schermafbeelding', plural: ['скріншот', 'скріншоти', 'скріншотів'] },
  { kind: 'diagnose', icon: 'stethoscope', label: 'Діагностика', labelNl: 'Diagnose', plural: ['діагностика', 'діагностики', 'діагностик'] },
  { kind: 'navigate', icon: 'compass', label: 'Навігація', labelNl: 'Navigatie', plural: ['перехід', 'переходи', 'переходів'] },
  { kind: 'input', icon: 'mouse-pointer-click', label: 'Дія на сторінці', labelNl: 'Pagina-actie', plural: ['дія на сторінці', 'дії на сторінці', 'дій на сторінці'] },
  { kind: 'file_read', icon: 'file-text', label: 'Читання файлів', labelNl: 'Bestanden lezen', plural: ['читання файлу', 'читання файлів', 'читань файлів'] },
  { kind: 'file_write', icon: 'file-pen', label: 'Запис файлів', labelNl: 'Bestanden schrijven', plural: ['запис файлу', 'записи файлів', 'записів файлів'] },
  { kind: 'command', icon: 'terminal', label: 'Команда', labelNl: 'Opdracht', plural: ['команда', 'команди', 'команд'] },
  { kind: 'docker', icon: 'container', label: 'Контейнери', labelNl: 'Containers', plural: ['дія з контейнером', 'дії з контейнерами', 'дій з контейнерами'] },
  { kind: 'metrics', icon: 'gauge', label: 'Стан ПК', labelNl: 'Pc-status', plural: ['перевірка стану', 'перевірки стану', 'перевірок стану'] },
  { kind: 'mail', icon: 'mail', label: 'Пошта', labelNl: 'Mail', plural: ['дія з поштою', 'дії з поштою', 'дій з поштою'] },
  { kind: 'calendar', icon: 'calendar', label: 'Календар', labelNl: 'Agenda', plural: ['запит до календаря', 'запити до календаря', 'запитів до календаря'] },
  { kind: 'drive', icon: 'hard-drive', label: 'Диск', labelNl: 'Drive', plural: ['запит до Диска', 'запити до Диска', 'запитів до Диска'] },
  { kind: 'github', icon: 'git-branch', label: 'GitHub', labelNl: 'GitHub', plural: ['дія в GitHub', 'дії в GitHub', 'дій у GitHub'] },
  { kind: 'board', icon: 'kanban', label: 'Дошка', labelNl: 'Bord', plural: ['дія на дошці', 'дії на дошці', 'дій на дошці'] },
  { kind: 'server', icon: 'server', label: 'Сервер', labelNl: 'Server', plural: ['перевірка сервера', 'перевірки сервера', 'перевірок сервера'] },
  { kind: 'search', icon: 'search', label: 'Пошук', labelNl: 'Zoeken', plural: ['пошук', 'пошуки', 'пошуків'] },
  { kind: 'deploy', icon: 'rocket', label: 'Розгортання', labelNl: 'Uitrol', plural: ['розгортання', 'розгортання', 'розгортань'] },
  { kind: 'grant', icon: 'timer', label: 'Дозволи', labelNl: 'Toestemmingen', plural: ['зміна дозволів', 'зміни дозволів', 'змін дозволів'] },
  { kind: 'policy', icon: 'shield-check', label: 'Політика доступу', labelNl: 'Toegangsbeleid', plural: ['зміна політики', 'зміни політики', 'змін політики'] },
  { kind: 'approval', icon: 'badge-check', label: 'Погодження', labelNl: 'Goedkeuring', plural: ['погодження', 'погодження', 'погоджень'] },
  { kind: 'auth', icon: 'log-in', label: 'Вхід', labelNl: 'Aanmelden', plural: ['вхід', 'входи', 'входів'] },
  { kind: 'system', icon: 'settings', label: 'Система', labelNl: 'Systeem', plural: ['системна подія', 'системні події', 'системних дій'] },
  { kind: 'unknown', icon: 'circle-help', label: 'Інше', labelNl: 'Overig', plural: ['інша дія', 'інші дії', 'інших дій'] },
];

const KIND_MAP = new Map(ACTION_KINDS.map((k) => [k.kind, k]));
export function actionKindInfo(kind: ActionKind): ActionKindInfo {
  return KIND_MAP.get(kind) ?? KIND_MAP.get('unknown')!;
}

const TOOL_KIND: Readonly<Record<string, ActionKind>> = {
  take_snapshot: 'view', list_pages: 'view', list_console_messages: 'view', list_network_requests: 'view',
  browser_history: 'view', wait_for: 'view', select_page: 'view',
  take_screenshot: 'screenshot', browser_get_diagnostics: 'diagnose', browser_get_deep_diagnostics: 'diagnose',
  new_page: 'navigate', navigate_page: 'navigate', close_page: 'navigate', browser_scroll: 'navigate', hover: 'navigate',
  click: 'input', fill: 'input', fill_form: 'input', press_key: 'input', browser_select_option: 'input', browser_invoke_action: 'input',
  machine_info: 'metrics', system_metrics: 'metrics', machine_list: 'metrics', machine_llm_models: 'metrics', machine_llm_chat: 'metrics',
  machine_list_dir: 'file_read', machine_read_file: 'file_read', machine_write_file: 'file_write', machine_exec: 'command',
  docker_list_containers: 'docker', docker_manage_container: 'docker',
  mail_list_accounts: 'mail', mail_list_labels: 'mail', mail_read_message: 'mail', mail_search_messages: 'mail', mail_modify_message: 'mail',
  calendar_list_calendars: 'calendar', calendar_list_events: 'calendar', drive_browse: 'drive', drive_read_file: 'drive',
  github_ci_status: 'github', github_list_commits: 'github', github_list_issues: 'github', github_list_repos: 'github',
  github_my_activity: 'github', github_read_readme: 'github', github_repo_overview: 'github', github_search: 'github',
  github_status: 'github', github_comment_issue: 'github', github_create_issue: 'github',
  mcp_board_list: 'board', mcp_board_add: 'board',
  mcp_archive_status: 'server', mcp_backups_list: 'server', mcp_services_health: 'server', mcp_traffic_recent: 'server',
  site_search: 'search',
  deploy_status: 'deploy', deploy_request: 'deploy', deploy_release: 'deploy', deploy_rollback: 'deploy',
};

export function actionKindForTool(tool: string): ActionKind {
  return TOOL_KIND[stripToolPrefix(tool)] ?? 'unknown';
}

type Args = Record<string, unknown> | undefined;
function str(v: unknown): string | undefined { return typeof v === 'string' && v.trim() ? v.trim() : undefined; }
function clip(s: string, n: number): string { return s.length <= n ? s : `${s.slice(0, n - 1)}…`; }

const AUTH_HEADER = /\b(authorization)\b\s*[=:]\s*(?:(?:bearer|basic|token)\s+)?[^\s"']+/gi;
const BEARER = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const SECRET_PAIR = /\b(token|secret|password|passwd|pwd|api[_-]?key|apikey|cookie)\b(\s*[=:]\s*|\s+)("[^"]*"|'[^']*'|\S+)/gi;
const TOKEN_LIKE = /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}|[A-Fa-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b/g;

export function redact(text: string): string {
  return text.replace(AUTH_HEADER, '$1=…').replace(BEARER, '$1 …').replace(SECRET_PAIR, '$1=…').replace(TOKEN_LIKE, '…');
}

export function safeUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    return clip(`${u.host}${u.pathname === '/' ? '' : u.pathname}`, 70);
  } catch {
    return undefined;
  }
}

export interface ActionDescription {
  kind: ActionKind;
  icon: string;
  text: string;
  target?: string;
}

function pickPath(a: Args): string | undefined {
  return str(a?.path) ?? str(a?.file) ?? str(a?.dir) ?? str(a?.directory);
}

export function describeAction(tool: string, args?: Args): ActionDescription {
  const name = stripToolPrefix(tool);
  const kind = actionKindForTool(name);
  const icon = actionKindInfo(kind).icon;
  const url = safeUrl(str(args?.url));
  const p = pickPath(args);
  const mk = (text: string, target?: string): ActionDescription => ({ kind, icon, text, ...(target ? { target } : {}) });

  switch (name) {
    case 'take_snapshot': return mk('Подивився структуру сторінки');
    case 'list_pages': return mk('Переглянув список відкритих вкладок');
    case 'list_console_messages': return mk('Прочитав консоль сторінки');
    case 'list_network_requests': return mk('Переглянув мережеві запити сторінки');
    case 'browser_history': return mk('Переглянув історію переходів');
    case 'wait_for': return mk('Чекав появи елемента на сторінці');
    case 'select_page': return mk('Перемкнувся на іншу вкладку');
    case 'take_screenshot': return mk('Зробив знімок екрана сторінки');
    case 'browser_get_diagnostics': return mk('Зібрав діагностику сторінки');
    case 'browser_get_deep_diagnostics': return mk('Зібрав глибоку діагностику сторінки');
    case 'new_page': return mk(url ? `Відкрив нову вкладку: ${url}` : 'Відкрив нову вкладку', url);
    case 'navigate_page': return mk(url ? `Перейшов на ${url}` : 'Виконав перехід у вкладці', url);
    case 'close_page': return mk('Закрив вкладку');
    case 'browser_scroll': return mk('Прокрутив сторінку');
    case 'hover': return mk('Навів курсор на елемент');
    case 'click': return mk('Натиснув елемент на сторінці');
    case 'fill': return mk('Заповнив поле на сторінці');
    case 'fill_form': return mk('Заповнив форму на сторінці');
    case 'press_key': return mk('Натиснув клавішу на сторінці');
    case 'browser_select_option': return mk('Вибрав варіант у списку на сторінці');
    case 'browser_invoke_action': {
      const act = str(args?.action) ?? str(args?.name);
      return mk(act ? `Виконав дію сайту «${clip(redact(act), 40)}»` : 'Виконав дію сайту');
    }
    case 'machine_info': return mk('Подивився відомості про ПК');
    case 'machine_list': return mk('Переглянув список підключених пристроїв');
    case 'system_metrics': return mk('Перевірив навантаження ПК');
    case 'machine_llm_models': return mk('Переглянув локальні моделі на ПК');
    case 'machine_llm_chat': return mk('Запитав локальну модель на ПК');
    case 'machine_list_dir': return mk(p ? `Переглянув каталог ${clip(p, 70)}` : 'Переглянув каталог', p);
    case 'machine_read_file': return mk(p ? `Прочитав файл ${clip(p, 70)}` : 'Прочитав файл', p);
    case 'machine_write_file': return mk(p ? `Записав файл ${clip(p, 70)}` : 'Записав файл', p);
    case 'machine_exec': {
      const cmd = str(args?.command) ?? str(args?.cmd);
      const rest = Array.isArray(args?.args) ? (args!.args as unknown[]).filter((x) => typeof x === 'string').join(' ') : '';
      const full = clip(redact([cmd, rest].filter(Boolean).join(' ')), 80);
      return mk(full ? `Виконав команду: ${full}` : 'Виконав команду', full || undefined);
    }
    case 'docker_list_containers': return mk('Переглянув список контейнерів');
    case 'docker_manage_container': {
      const act = str(args?.action);
      const map: Record<string, string> = { start: 'Запустив', stop: 'Зупинив', restart: 'Перезапустив' };
      return mk(`${(act && map[act]) ?? 'Змінив стан'} контейнера${str(args?.name) ? ` ${clip(str(args?.name)!, 40)}` : ''}`);
    }
    case 'mail_list_accounts': return mk('Переглянув список поштових скриньок');
    case 'mail_list_labels': return mk('Переглянув мітки пошти');
    case 'mail_search_messages': return mk('Шукав листи у пошті');
    case 'mail_read_message': return mk('Прочитав лист');
    case 'mail_modify_message': return mk('Змінив лист (мітки, прочитано чи архів)');
    case 'calendar_list_calendars': return mk('Переглянув список календарів');
    case 'calendar_list_events': return mk('Переглянув події календаря');
    case 'drive_browse': return mk('Переглянув теки на Диску');
    case 'drive_read_file': return mk('Прочитав файл на Диску');
    case 'github_status': return mk('Перевірив підключення GitHub');
    case 'github_list_repos': return mk('Переглянув список репозиторіїв');
    case 'github_repo_overview': return mk('Переглянув огляд репозиторію', str(args?.repo));
    case 'github_read_readme': return mk('Прочитав README репозиторію', str(args?.repo));
    case 'github_list_commits': return mk('Переглянув коміти', str(args?.repo));
    case 'github_list_issues': return mk('Переглянув задачі', str(args?.repo));
    case 'github_ci_status': return mk('Перевірив стан перевірок CI', str(args?.repo));
    case 'github_search': return mk('Шукав у GitHub');
    case 'github_my_activity': return mk('Переглянув вашу активність у GitHub');
    case 'github_create_issue': return mk('Створив задачу в GitHub', str(args?.repo));
    case 'github_comment_issue': return mk('Додав коментар до задачі в GitHub', str(args?.repo));
    case 'mcp_board_list': return mk('Переглянув дошку завдань');
    case 'mcp_board_add': return mk('Додав завдання на дошку');
    case 'mcp_services_health': return mk('Перевірив стан сервісів сайту');
    case 'mcp_backups_list': return mk('Переглянув резервні копії');
    case 'mcp_archive_status': return mk('Перевірив стан архіву');
    case 'mcp_traffic_recent': return mk('Переглянув останній трафік конектора');
    case 'site_search': return mk('Шукав на сайті');
    case 'deploy_status': return mk('Переглянув стан розгортання');
    case 'deploy_request': return mk('Попросив розгорнути нову версію', str(args?.ref) ?? str(args?.commit));
    case 'deploy_release': return mk('Розгорнув нову версію', str(args?.ref) ?? str(args?.commit));
    case 'deploy_rollback': return mk('Відкотив сайт до попередньої версії');
    default:
      return { kind: 'unknown', icon: actionKindInfo('unknown').icon, text: `Викликав інструмент «${clip(name, 60)}»` };
  }
}

export type Via = 'mcp' | 'extension' | 'pc_agent' | 'web' | 'system';
export type AgentKind = 'ai' | 'extension' | 'pc_agent';

export interface Actor {
  accountId: string;
  accountEmail: string;
  via: Via;
  agentId?: string;
  agentName?: string;
  agentKind?: AgentKind;
  deviceId?: string;
  sessionId?: string;
}

export class AuditError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuditError';
    this.code = code;
  }
}

export function assertActor(a: Actor): void {
  if (!a || !a.accountId || !a.accountEmail) {
    throw new AuditError('actor_unidentified', 'Запис без акаунта власника неприпустимий: невідомо, чия це дія.');
  }
  const viaAgent = a.via === 'mcp' || a.via === 'extension' || a.via === 'pc_agent';
  if (viaAgent && (!a.agentId || !a.agentName)) {
    throw new AuditError('agent_unidentified', 'Дія через агента без ідентифікатора агента — це помилка інтеграції.');
  }
  if ((a.via === 'web' || a.via === 'system') && a.agentId) {
    throw new AuditError('actor_conflict', 'Дія власника чи системи не може мати агента.');
  }
}

export type AuditDecision = 'allow' | 'ask' | 'deny' | 'approved' | 'rejected' | 'info';

export interface AuditEventInput {
  at: number;
  actor: Actor;
  kind: ActionKind;
  tool?: string;
  capability?: string;
  summary: string;
  target?: string;
  decision: AuditDecision;
  outcome?: 'ok' | 'error';
  errorCode?: string;
  policySeq?: number;
  policyHash?: string;
  meta?: Record<string, string | number | boolean>;
}

export interface AuditEvent extends AuditEventInput {
  seq: number;
  prevHash: string;
  hash: string;
}

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export interface TimelineItem {
  key: string;
  kind: ActionKind;
  icon: string;
  summary: string;
  target?: string;
  count: number;
  firstAt: number;
  lastAt: number;
  denied: number;
  errors: number;
  seqs: number[];
}

export interface Run {
  id: string;
  agentId: string;
  agentName: string;
  agentKind?: AgentKind;
  accountEmail: string;
  via: Via;
  deviceId?: string;
  startedAt: number;
  endedAt: number;
  eventCount: number;
  errorCount: number;
  deniedCount: number;
  items: TimelineItem[];
  byKind: Partial<Record<ActionKind, number>>;
  summary: string;
}

export interface Timeline {
  runs: Run[];
  owner: AuditEvent[];
}

export interface TimelineOptions {
  gapMs?: number;
}

function itemKey(e: AuditEvent): string {
  return `${e.kind}|${e.summary}|${e.target ?? ''}|${e.decision}|${e.outcome ?? ''}`;
}

export function summarizeRun(byKind: Partial<Record<ActionKind, number>>, errors: number, denied: number): string {
  const parts = Object.entries(byKind)
    .map(([k, n]) => ({ kind: k as ActionKind, n: n! }))
    .sort((a, b) => b.n - a.n);
  const shown = parts.slice(0, 3).map(({ kind, n }) => `${n} ${pluralUk(n, actionKindInfo(kind).plural)}`);
  const more = parts.length - 3;
  let text = shown.join(', ');
  if (more > 0) text += ` та ще ${more} ${pluralUk(more, ['вид дій', 'види дій', 'видів дій'])}`;
  const tail: string[] = [];
  if (errors > 0) tail.push(`${errors} ${pluralUk(errors, ['помилка', 'помилки', 'помилок'])}`);
  if (denied > 0) tail.push(`${denied} ${pluralUk(denied, ['відмова', 'відмови', 'відмов'])}`);
  return tail.length ? `${text} · ${tail.join(', ')}` : text;
}

export function buildTimeline(events: readonly AuditEvent[], opts: TimelineOptions = {}): Timeline {
  const gap = opts.gapMs ?? 10 * 60_000;
  const owner: AuditEvent[] = [];
  const byAgent = new Map<string, AuditEvent[]>();

  for (const e of events) {
    if (!e.actor.agentId) { owner.push(e); continue; }
    const list = byAgent.get(e.actor.agentId) ?? [];
    list.push(e);
    byAgent.set(e.actor.agentId, list);
  }

  const runs: Run[] = [];
  for (const [agentId, list] of byAgent) {
    list.sort((a, b) => a.at - b.at || a.seq - b.seq);
    let cur: AuditEvent[] = [];
    const flush = () => {
      if (cur.length === 0) return;
      runs.push(makeRun(agentId, cur));
      cur = [];
    };
    for (const e of list) {
      const last = cur[cur.length - 1];
      if (last && e.at - last.at > gap) flush();
      cur.push(e);
    }
    flush();
  }

  runs.sort((a, b) => b.endedAt - a.endedAt);
  owner.sort((a, b) => b.at - a.at || b.seq - a.seq);
  return { runs, owner };
}

function makeRun(agentId: string, evs: AuditEvent[]): Run {
  const first = evs[0]!;
  const lastEv = evs[evs.length - 1]!;
  const items: TimelineItem[] = [];
  const byKind: Partial<Record<ActionKind, number>> = {};
  let errors = 0;
  let denied = 0;

  for (const e of evs) {
    const isErr = e.outcome === 'error';
    const isDenied = e.decision === 'deny' || e.decision === 'rejected';
    if (isErr) errors++;
    if (isDenied) denied++;
    byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;

    const key = itemKey(e);
    const prev = items[items.length - 1];
    if (prev && prev.key === key) {
      prev.count++;
      prev.lastAt = e.at;
      prev.seqs.push(e.seq);
      if (isErr) prev.errors++;
      if (isDenied) prev.denied++;
    } else {
      items.push({
        key,
        kind: e.kind,
        icon: actionKindInfo(e.kind).icon,
        summary: e.summary,
        ...(e.target ? { target: e.target } : {}),
        count: 1,
        firstAt: e.at,
        lastAt: e.at,
        denied: isDenied ? 1 : 0,
        errors: isErr ? 1 : 0,
        seqs: [e.seq],
      });
    }
  }

  return {
    id: `${agentId}:${first.seq}`,
    agentId,
    agentName: first.actor.agentName ?? agentId,
    ...(first.actor.agentKind ? { agentKind: first.actor.agentKind } : {}),
    accountEmail: first.actor.accountEmail,
    via: first.actor.via,
    ...(first.actor.deviceId ? { deviceId: first.actor.deviceId } : {}),
    startedAt: first.at,
    endedAt: lastEv.at,
    eventCount: evs.length,
    errorCount: errors,
    deniedCount: denied,
    items,
    byKind,
    summary: summarizeRun(byKind, errors, denied),
  };
}

export function runTitle(run: Run): string {
  const span = run.endedAt - run.startedAt;
  const dur = span >= 60_000 ? ` · ${formatDuration(span, 2)}` : '';
  return `${run.agentName}${dur} · ${run.summary}`;
}

export type DismissState = Record<string, number>;

export function visibleRuns(runs: readonly Run[], dismissed: DismissState): Run[] {
  return runs.filter((r) => r.eventCount > (dismissed[r.id] ?? 0));
}

export function dismiss(state: DismissState, runs: readonly Run[], ids: readonly string[]): DismissState {
  const next: DismissState = { ...state };
  const wanted = new Set(ids);
  for (const r of runs) if (wanted.has(r.id)) next[r.id] = r.eventCount;
  return next;
}

export function dismissAll(state: DismissState, runs: readonly Run[]): DismissState {
  return dismiss(state, runs, runs.map((r) => r.id));
}

export function pruneDismissed(state: DismissState, runs: readonly Run[]): DismissState {
  const alive = new Set(runs.map((r) => r.id));
  return Object.fromEntries(Object.entries(state).filter(([id]) => alive.has(id)));
}
