// Єдина система опису можливостей Mijn Ruimte (AGENTEN-001, Розділ 3).
// Eén canoniek mogelijkhedenregister van Mijn Ruimte (AGENTEN-001, Hoofdstuk 3).
//
// Цей модуль розширює канонічний каталог з'єднувача v2 (shared/connector-v2/catalogus.ts) без дублювання списків:
// кожна службова операція має повний машинозчитуваний опис (маршрут, тип операції, параметри, результат,
// вимоги до дозволів, рівень ризику, підтвердження, джерело реалізації, сумісні агенти, стан, версію та причину обмеження).
// Чистий спільний модуль: використовується сервером, MCP tools/list, MCP tools/call, клієнтським інтерфейсом,
// діагностикою, адміністративним оглядом і перевірками сумісності.

import { V2_AGENTEN, type AgentSlug } from './agenten';
import { V2_GROEPEN, V2_OPTIES, type GroepId, type Kant, type Risico, type Soort, type V2Optie } from './catalogus';
import { toolNaam } from './namen';
import { scopeVoorTool } from '../ai-toegang';

export const AGENTEN_SYSTEEM_TOOL_NAMEN: readonly string[] = Object.freeze([
  'mail_thread_overzicht',
  'calendar_check_beschikbaarheid',
  'foto_bibliotheek_zoeken',
  'foto_album_beheren',
  'foto_item_bijwerken',
  'cloud_eigen_lezen',
  'cloud_eigen_map_beheren',
  'cloud_eigen_bestand_beheren',
  'meldingen_overzicht_lezen',
  'kennis_mijn_ruimte_zoeken',
  'kennis_mijn_ruimte_opslaan',
  'agenten_mogelijkheden_lezen',
  'agenten_samenwerking_lezen',
  'agenten_samenwerking_starten',
  'agenten_automatisering_beheren',
]);

export const AGENTEN_SYSTEEM_SCHRIJF_TOOL_NAMEN: readonly string[] = Object.freeze([
  'foto_album_beheren',
  'foto_item_bijwerken',
  'cloud_eigen_map_beheren',
  'cloud_eigen_bestand_beheren',
  'kennis_mijn_ruimte_opslaan',
  'agenten_samenwerking_starten',
  'agenten_automatisering_beheren',
]);

export type OperatieSoort = Soort | 'uitvoeren';
export type BevestigingSoort = 'geen' | 'gebruiker_klik' | 'passkey_eigenaar';
export type MogelijkheidStaat = 'actief' | 'beperkt' | 'in-ontwikkeling';

export interface MogelijkheidParameterSamenvatting {
  readonly naam: string;
  readonly type: string;
  readonly verplicht: boolean;
  readonly uk: string;
  readonly nl: string;
}

export interface MogelijkheidVereisteRechten {
  readonly v2Key: string;
  readonly internNaam: string | null;
  readonly kant: Kant;
  readonly scope: string | null;
  readonly eigenaarVereist: boolean;
  readonly technischProfielVereist: boolean;
  readonly gevoelig: boolean;
}

export interface MijnRuimteMogelijkheid {
  /** Унікальний ідентифікатор можливості у вигляді `<id>:<kant>`. */
  readonly key: string;
  readonly id: string;
  /** Людська назва двома мовами. */
  readonly titel: Readonly<{ uk: string; nl: string }>;
  /** Призначення та наслідки двома мовами. */
  readonly doel: Readonly<{ uk: string; nl: string }>;
  /** Категорія служби в Mijn Ruimte. */
  readonly categorie: GroepId;
  readonly categorieLabel: Readonly<{ uk: string; nl: string }>;
  /** Піддомен і додаткова служба Mijn Ruimte (`mail`, `cloud`, `github`, `ai`, `hub`, `admin`, `mcp`). */
  readonly dienstId: string;
  /** Реальний серверний маршрут або канал виконання. */
  readonly serverRoute: string;
  /** Тип операції (`lezen`, `schrijven`, `wissen`, `uitvoeren`). */
  readonly operatieSoort: OperatieSoort;
  /** Схема або перелік параметрів (на сервері збагачується живою JSON Schema інструмента). */
  readonly parameters: readonly MogelijkheidParameterSamenvatting[];
  /** Тип поверненого результату. */
  readonly resultaatVorm: string;
  /** Повні вимоги до дозволів. */
  readonly vereisteRechten: MogelijkheidVereisteRechten;
  /** Рівень ризику. */
  readonly risico: Risico;
  /** Необхідність підтвердження людиною. */
  readonly bevestiging: BevestigingSoort;
  /** Джерело фактичної серверної реалізації. */
  readonly implementatieBron: string;
  /** Перелік сумісних агентів із 14 канонічних клієнтів. */
  readonly compatibeleAgenten: readonly AgentSlug[];
  /** Чесний стан реалізації (ніколи не `actief` без реального серверного обробника). */
  readonly staat: MogelijkheidStaat;
  /** Версія контракту можливості. */
  readonly versie: string;
  /** Чесне пояснення обмеження виробника або контуру безпеки, якщо є. */
  readonly beperkingReden: Readonly<{ uk: string; nl: string }> | null;
}

const ALLE_SLUGS: readonly AgentSlug[] = Object.freeze(V2_AGENTEN.map((a) => a.slug));

const PASSKEY_BEVESTIGING = new Set<string>([
  'mail_send', 'drive_share_file', 'github_pr', 'app_domain', 'users_manage', 'flags_manage',
  'uitrol_voorstel_begin', 'uitrol_voorstel_stuk', 'uitrol_voorstel_klaar', 'uitrol_github_ophalen',
]);

const UITVOER_OPERATIES = new Set<string>([
  'machine_exec', 'docker_manage_container', 'app_deploy', 'app_control', 'app_rollback',
  'browser_script', 'browser_invoke_action', 'agenten_automatisering_beheren', 'agenten_samenwerking_starten',
]);

/** Точна прив'язка кожного внутрішнього інструмента до його реального серверного маршруту та файлу реалізації. */
const ROUTE_EN_BRON: Readonly<Record<string, { route: string; bron: string; resultaat?: string }>> = Object.freeze({
  v2_whoami: { route: 'MCP /<agent> -> whoami', bron: 'backend/connector-v2.ts', resultaat: 'structured_json:account_en_verbinding' },
  site_search: { route: 'POST /api/owner/global-search', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:zoekresultaten' },
  list_services: { route: 'POST /api/mcp/spiegel/services', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:dienstenlijst' },
  get_service: { route: 'POST /api/mcp/spiegel/service', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:dienststatus' },
  get_hub_overview: { route: 'POST /api/mcp/spiegel/hub', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:hub_overzicht' },
  mcp_services_health: { route: 'POST /api/mcp/health', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:gezondheid' },
  mcp_traffic_recent: { route: 'POST /api/mcp/traffic', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:verkeerslog' },
  get_connector_stats: { route: 'POST /api/mcp/spiegel/stats', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:tokenstatistiek' },
  mcp_archive_status: { route: 'POST /api/mcp/archive/status', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:archiefstatus' },
  mcp_backups_list: { route: 'POST /api/mcp/backups', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:backuplijst' },
  meldingen_overzicht_lezen: { route: 'POST /api/owner/agenten-systeem/meldingen/overzicht', bron: 'backend/agenten-systeem.ts', resultaat: 'json:meldingen_en_goedkeuringen' },

  // Пошта
  mail_list_accounts: { route: 'POST /api/owner/mail/google-suite/accounts', bron: 'backend/mail-gmail.ts', resultaat: 'json:mailaccounts' },
  mail_list_labels: { route: 'POST /api/owner/mail/google-suite/labels', bron: 'backend/mail-gmail.ts', resultaat: 'json:maillabels' },
  mail_search_messages: { route: 'POST /api/owner/mail/google-suite/messages', bron: 'backend/mail-gmail.ts', resultaat: 'json:berichtlijst' },
  mail_read_message: { route: 'POST /api/owner/mail/google-suite/message', bron: 'backend/mail-gmail.ts', resultaat: 'json:berichtinhoud' },
  mail_thread_overzicht: { route: 'POST /api/owner/mail/google-suite/messages', bron: 'backend/mail-gmail.ts', resultaat: 'json:gesprek_en_bijlagen' },
  mail_modify_message: { route: 'POST /api/owner/mail/google-suite/message/modify', bron: 'backend/mail-gmail.ts', resultaat: 'json:wijzigingsstatus' },
  draft_email_reply: { route: 'POST /api/owner/mail/compose/draft/save', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:conceptbericht' },
  mail_send: { route: 'Bevestiging + Gmail verzendpoort', bron: 'backend/dev-rechten-gebruiker.ts', resultaat: 'json:verzendbewijs' },

  // Календар
  calendar_list_calendars: { route: 'POST /api/owner/cloud/google-suite/calendar/calendars', bron: 'backend/google-suite-agenda-fotos.ts', resultaat: 'json:agendalijst' },
  calendar_list_events: { route: 'POST /api/owner/cloud/google-suite/calendar/events', bron: 'backend/google-suite-agenda-fotos.ts', resultaat: 'json:afsprakenlijst' },
  calendar_check_beschikbaarheid: { route: 'POST /api/owner/agenda/overzicht', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:beschikbaarheid' },
  icloud_list_events: { route: 'CalDAV iCloud agendapoort', bron: 'backend/dev-rechten-gebruiker.ts', resultaat: 'json:icloud_afspraken' },
  draft_calendar_event: { route: 'POST /api/mcp/board', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:conceptafspraak' },
  calendar_create_event: { route: 'POST /api/owner/agenda/gebeurtenis/aanmaken', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:agenda_mutatie' },
  calendar_update_event: { route: 'POST /api/owner/agenda/gebeurtenis/wijzigen', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:agenda_mutatie' },
  calendar_move_event: { route: 'POST /api/owner/agenda/gebeurtenis/verplaatsen', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:agenda_mutatie' },
  calendar_delete_event: { route: 'POST /api/owner/agenda/gebeurtenis/verwijderen', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:agenda_mutatie' },
  calendar_event_attendees: { route: 'POST /api/owner/agenda/gebeurtenis/deelnemers', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:agenda_mutatie' },
  calendar_rsvp_event: { route: 'POST /api/owner/agenda/gebeurtenis/antwoord', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:agenda_mutatie' },

  // Файли та Фото
  drive_browse: { route: 'POST /api/owner/cloud/google-suite/drive/browse', bron: 'backend/cloud-platform.ts', resultaat: 'json:drive_items' },
  drive_read_file: { route: 'POST /api/owner/cloud/google-suite/drive/file', bron: 'backend/cloud-platform.ts', resultaat: 'json:drive_inhoud' },
  drive_create_file: { route: 'Google Drive aanmaakpoort', bron: 'backend/dev-rechten-gebruiker.ts', resultaat: 'json:drive_bestand' },
  drive_upload_file: { route: 'Google Drive uploadpoort', bron: 'backend/dev-rechten-gebruiker.ts', resultaat: 'json:drive_bestand' },
  drive_share_file: { route: 'Bevestiging + Google Drive deelpoort', bron: 'backend/dev-rechten-gebruiker.ts', resultaat: 'json:drive_deellink' },
  cloud_eigen_lijst: { route: 'POST /api/owner/cloud/vnext/bestanden', bron: 'backend/cloud-vnext-bestanden.ts', resultaat: 'json:schijf_items' },
  cloud_koppelingen_lijst: { route: 'POST /api/owner/cloud/vnext/integraties', bron: 'backend/cloud-vnext-integraties.ts', resultaat: 'json:cloud_integraties' },
  cloud_eigen_lezen: { route: 'POST /api/owner/cloud/vnext/download', bron: 'backend/cloud-vnext-bestanden.ts', resultaat: 'json:schijf_inhoud' },
  cloud_eigen_map_beheren: { route: 'POST /api/owner/cloud/vnext/map', bron: 'backend/cloud-vnext-bestanden.ts', resultaat: 'json:map_mutatie' },
  cloud_eigen_bestand_beheren: { route: 'POST /api/owner/cloud/vnext/bestand', bron: 'backend/cloud-vnext-bestanden.ts', resultaat: 'json:bestand_mutatie' },
  photos_picked_media: { route: 'Google Photos Picker API', bron: 'backend/dev-rechten-gebruiker.ts', resultaat: 'json:gekozen_fotos' },
  foto_bibliotheek_zoeken: { route: 'POST /api/owner/foto/bibliotheek', bron: 'backend/foto-dienst.ts', resultaat: 'json:fotobibliotheek' },
  foto_album_beheren: { route: 'POST /api/owner/foto/album', bron: 'backend/foto-dienst.ts', resultaat: 'json:fotoalbum' },
  foto_item_bijwerken: { route: 'POST /api/owner/foto/item', bron: 'backend/foto-dienst.ts', resultaat: 'json:foto_item' },

  // Дошка та нотатки
  search_board: { route: 'POST /api/mcp/board/search', bron: 'backend/mcp-console.ts', resultaat: 'json:borditems' },
  mcp_board_list: { route: 'POST /api/mcp/board/list', bron: 'backend/mcp-console.ts', resultaat: 'json:bordoverzicht' },
  create_task: { route: 'POST /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:bordtaak' },
  mcp_board_add: { route: 'POST /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:borditem' },
  update_task_status: { route: 'PATCH /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:bordstatus' },
  update_board_item: { route: 'PATCH /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:borditem' },
  delete_board_item: { route: 'PATCH /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:verwijderd' },
  manage_hub_notes: { route: 'POST/PATCH /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:hub_notities' },
  comment_board_item: { route: 'POST /api/mcp/board', bron: 'backend/mcp-console.ts', resultaat: 'json:bordopmerking' },

  // Медіа й платежі
  image_generate: { route: 'POST /api/owner/media/afbeelding', bron: 'backend/media-generator.ts', resultaat: 'json:gegenereerde_afbeelding' },
  diagram_generate: { route: 'POST /api/owner/media/diagram', bron: 'backend/site-hulpmiddelen.ts', resultaat: 'json:mermaid_bestand' },
  screenshot_design: { route: 'POST /api/owner/media/ontwerp-context', bron: 'backend/ontwerp-context.ts', resultaat: 'json:ontwerp_tokens' },
  payments_list: { route: 'POST /api/owner/betalingen/stripe', bron: 'backend/betalingen-stripe.ts', resultaat: 'json:stripe_overzicht' },

  // Екосистема, Знання, Навички, Пам'ять, Взаємодія й Автоматизація
  ecosysteem_context_list: { route: 'POST /api/owner/ai/ecosysteem/context/lijst', bron: 'backend/ai-ecosysteem.ts', resultaat: 'json:context_items' },
  ecosysteem_context_save: { route: 'POST /api/owner/ai/ecosysteem/context/opslaan', bron: 'backend/ai-ecosysteem.ts', resultaat: 'json:context_item' },
  ecosysteem_agent_overdracht: { route: 'POST /api/owner/ai/ecosysteem/overdracht/aanmaken', bron: 'backend/ai-ecosysteem.ts', resultaat: 'json:overdracht' },
  ecosysteem_ruimte_uitbreiding: { route: 'POST /api/owner/ai/ecosysteem/uitbreiding/opslaan', bron: 'backend/ai-ecosysteem.ts', resultaat: 'json:uitbreiding' },
  vaardigheden_aanbevelen: { route: 'POST /api/owner/vaardigheden/aanbevelen', bron: 'backend/vaardigheden-routes.ts', resultaat: 'json:vaardigheden' },
  vaardigheden_opslaan: { route: 'POST /api/owner/vaardigheden/opslaan', bron: 'backend/vaardigheden-routes.ts', resultaat: 'json:vaardigheid' },
  geheugen_stroom_zoeken: { route: 'POST /api/owner/ai/geheugen/pakket', bron: 'backend/geheugen-stroom.ts', resultaat: 'json:geheugenpakket' },
  geheugen_stroom_bewaren: { route: 'POST /api/owner/ai/geheugen/opslaan', bron: 'backend/geheugen-stroom.ts', resultaat: 'json:geheugenknoop' },
  geheugen_stroom_verbinden: { route: 'POST /api/owner/ai/geheugen/relatie', bron: 'backend/geheugen-stroom.ts', resultaat: 'json:geheugenrelatie' },
  geheugen_agent_bots_overzicht: { route: 'POST /api/owner/ai/geheugen/bots/overzicht', bron: 'backend/geheugen-agent-bots.ts', resultaat: 'json:agentbots_wachtrij' },
  geheugen_agent_bots_bezorgen: { route: 'POST /api/owner/ai/geheugen/bots/bezorgen', bron: 'backend/geheugen-agent-bots.ts', resultaat: 'json:bezorgbewijs' },
  geheugen_taak_lezen: { route: 'POST /api/owner/ai/geheugen/taken/overzicht', bron: 'backend/geheugen-taken.ts', resultaat: 'json:doorlopende_taken' },
  geheugen_taak_opslaan: { route: 'POST /api/owner/ai/geheugen/taken/opslaan', bron: 'backend/geheugen-taken.ts', resultaat: 'json:doorlopende_taak' },
  geheugen_taak_overdracht: { route: 'POST /api/owner/ai/geheugen/taken/overdragen', bron: 'backend/geheugen-taken.ts', resultaat: 'json:taak_overdracht' },
  kennis_mijn_ruimte_zoeken: { route: 'POST /api/owner/agenten-systeem/kennis/zoeken', bron: 'backend/agenten-systeem.ts', resultaat: 'json:kennisbronnen' },
  kennis_mijn_ruimte_opslaan: { route: 'POST /api/owner/agenten-systeem/kennis/opslaan', bron: 'backend/agenten-systeem.ts', resultaat: 'json:kennisbron' },
  agenten_mogelijkheden_lezen: { route: 'POST /api/owner/agenten-systeem/mogelijkheden', bron: 'backend/agenten-systeem.ts', resultaat: 'json:mogelijkhedenregister' },
  agenten_samenwerking_lezen: { route: 'POST /api/owner/agenten-systeem/samenwerking/overzicht', bron: 'backend/agenten-systeem.ts', resultaat: 'json:samenwerkingssessies' },
  agenten_samenwerking_starten: { route: 'POST /api/owner/agenten-systeem/samenwerking/starten', bron: 'backend/agenten-systeem.ts', resultaat: 'json:samenwerking_stap' },
  agenten_automatisering_beheren: { route: 'POST /api/owner/agenten-systeem/automatisering/uitvoeren', bron: 'backend/agenten-systeem.ts', resultaat: 'json:automatiseringsrun' },
  github_pull_detail: { route: 'POST /api/owner/github/werkruimte/pr/detail', bron: 'backend/github-bruggen.ts', resultaat: 'json:github_pr_detail' },
  github_issue_detail: { route: 'POST /api/owner/github/werkruimte/zaak/detail', bron: 'backend/github-bruggen.ts', resultaat: 'json:github_issue_detail' },
  github_release_notes_context: { route: 'POST /api/owner/github/werkruimte/uitgave/context', bron: 'backend/github-bruggen.ts', resultaat: 'json:github_uitgave_context' },
  github_review_pull: { route: 'Bevestiging + POST /api/owner/github/werkruimte/pr/beoordelen', bron: 'backend/github-bruggen.ts', resultaat: 'json:github_beoordeling' },
  github_prepare_release: { route: 'Bevestiging + POST /api/owner/github/werkruimte/uitgave/concept', bron: 'backend/github-bruggen.ts', resultaat: 'json:github_uitgave_concept' },
  tg_centrum_lezen: { route: 'POST /api/owner/telegram-centrum/overzicht', bron: 'backend/telegram-centrum.ts', resultaat: 'json:tg_centrum_overzicht' },
  tg_centrum_post: { route: 'Bevestiging + POST /api/owner/telegram-centrum/items/publiceer', bron: 'backend/telegram-centrum.ts', resultaat: 'json:tg_centrum_post' },
  tg_centrum_sync: { route: 'Bevestiging + POST /api/owner/telegram-centrum/items/opslaan', bron: 'backend/telegram-centrum.ts', resultaat: 'json:tg_centrum_sync' },
  mijn_ruimte_start_context: { route: 'POST /api/owner/ai/eenheid/start-context', bron: 'backend/mcp-start-context.ts', resultaat: 'json:start_context_pakket' },
  externe_mcp_overzicht: { route: 'POST /api/owner/ai/eenheid/externe-mcp', bron: 'backend/mcp-start-context.ts', resultaat: 'json:externe_mcp_overzicht' },
});

function leidRouteEnBronAf(o: V2Optie): { route: string; bron: string; resultaat: string } {
  const id = o.intern || o.id;
  const bekend = ROUTE_EN_BRON[id];
  if (bekend) {
    return { route: bekend.route, bron: bekend.bron, resultaat: bekend.resultaat ?? 'json:gestructureerd' };
  }
  if (id.startsWith('github_')) {
    return {
      route: id === 'github_get' ? 'GET https://api.github.com/*' : `POST /api/owner/github/${id.replace(/^github_/, '').replace(/_/g, '/')}`,
      bron: 'backend/github-platform.ts',
      resultaat: 'json:github_antwoord',
    };
  }
  if (id.startsWith('browser_')) {
    return {
      route: `WebSocket extensie -> ${id.replace(/^browser_/, 'browser.')}`,
      bron: 'backend/connectors-hulpmiddelen.ts',
      resultaat: 'json:browser_uitvoer',
    };
  }
  if (id.startsWith('machine_') || id.startsWith('docker_') || id === 'system_metrics') {
    return {
      route: `WebSocket apparaat-agent -> ${id}`,
      bron: 'backend/connectors-hulpmiddelen.ts',
      resultaat: 'json:apparaat_uitvoer',
    };
  }
  if (id.startsWith('app_')) {
    return {
      route: id === 'app_domain' ? 'POST /api/owner/apps/eigen-domein' : `WebSocket apparaat-agent -> apps.${id.replace(/^app_/, '')}`,
      bron: id === 'app_domain' ? 'backend/dev-mg-bevestiging.ts' : 'backend/connectors-hulpmiddelen.ts',
      resultaat: 'json:app_status',
    };
  }
  if (id.startsWith('uitrol_')) {
    return {
      route: id === 'uitrol_github_ophalen' ? 'POST /api/owner/uitrol/github/ophalen' : `MCP uitrolpoort -> ${id}`,
      bron: 'backend/uitrol-goedkeuring.ts',
      resultaat: 'json:uitrol_voorstel',
    };
  }
  if (id.startsWith('orch_')) {
    return {
      route: `POST /api/owner/orch/${id.replace(/^orch_/, '')}`,
      bron: 'backend/orch-hulpmiddelen.ts',
      resultaat: 'json:orch_status',
    };
  }
  if (id.startsWith('klimop_')) {
    return {
      route: `MCP klimoppoort -> ${id}`,
      bron: 'backend/klimop-hulpmiddelen.ts',
      resultaat: 'json:klimop_bewijs',
    };
  }
  if (['audit_read', 'siem_status', 'users_manage', 'flags_manage'].includes(id)) {
    return {
      route: `MCP beheerpoort -> ${id}`,
      bron: 'backend/ai-beheer-hulpmiddelen.ts',
      resultaat: 'json:beheer_voorstel',
    };
  }
  if (['get_live_release', 'list_releases', 'read_release_file', 'get_system_health', 'get_admin_view'].includes(id)) {
    return {
      route: id === 'get_admin_view' ? 'POST /api/owner/admin/*' : `POST /api/mcp/spiegel/${id.replace(/^(get_|list_|read_)/, '')}`,
      bron: 'backend/site-hulpmiddelen.ts',
      resultaat: 'json:systeem_overzicht',
    };
  }
  return { route: `MCP /<agent> -> ${id}`, bron: 'backend/connector-v2.ts', resultaat: 'json:gestructureerd' };
}

function beperkingVoorOptie(o: V2Optie): Readonly<{ uk: string; nl: string }> | null {
  const id = o.intern || o.id;
  if (id === 'photos_picked_media') {
    return {
      uk: 'Згідно з політикою Google Photos API сторонні застосунки бачать лише знімки, які ви явно вибрали у сеансі Google Photos Picker; для повного каталогу використовуйте власну фотобібліотеку Mijn Ruimte.',
      nl: 'Volgens het beleid van Google Photos API zien externe toepassingen alleen opnamen die u uitdrukkelijk selecteerde via Google Photos Picker; gebruik voor uw volledige collectie de eigen fotobibliotheek van Mijn Ruimte.',
    };
  }
  if (id === 'browser_script') {
    return {
      uk: 'Працює виключно у технічному слоті розширення оглядача на вкладках із активним технічним профілем, розблокованих ключем доступу власника.',
      nl: 'Werkt uitsluitend in het technische slot van de browserextensie op tabbladen met actief technisch profiel die met de passkey van de eigenaar zijn ontgrendeld.',
    };
  }
  if (id === 'get_admin_view') {
    return {
      uk: 'Вимагає окремого обмеженого в часі делегування від імені власника, підтвердженого ключем доступу на сайті.',
      nl: 'Vereist een afzonderlijke in tijd begrensde machtiging namens de eigenaar, bevestigd met een passkey op de site.',
    };
  }
  if (o.kant === 'beheer') {
    return {
      uk: 'Доступно лише власникові платформи за одночасно активного технічного профілю та увімкненої служби ШІ у технічному просторі.',
      nl: 'Uitsluitend beschikbaar voor de platformeigenaar terwijl zowel het technische profiel als de AI-dienst in de technische ruimte actief zijn.',
    };
  }
  if (PASSKEY_BEVESTIGING.has(id)) {
    return {
      uk: 'Сам агент лише формує запит; дія виконується на сервері виключно після окремого підтвердження власником на сайті.',
      nl: 'De agent maakt uitsluitend een verzoek aan; uitvoering op de server gebeurt pas na afzonderlijke bevestiging door de eigenaar op de site.',
    };
  }
  return null;
}

function bevestigingVan(o: V2Optie): BevestigingSoort {
  const id = o.intern || o.id;
  if (PASSKEY_BEVESTIGING.has(id)) return 'passkey_eigenaar';
  if (o.soort === 'schrijven' || o.soort === 'wissen' || id === 'get_connector_stats') return 'gebruiker_klik';
  return 'geen';
}

function operatieVan(o: V2Optie): OperatieSoort {
  const id = o.intern || o.id;
  if (UITVOER_OPERATIES.has(id)) return 'uitvoeren';
  return o.soort;
}

function bouwMogelijkheid(o: V2Optie): MijnRuimteMogelijkheid {
  const groep = V2_GROEPEN.find((g) => g.id === o.groep);
  const { route, bron, resultaat } = leidRouteEnBronAf(o);
  const beperking = beperkingVoorOptie(o);
  const staat: MogelijkheidStaat = o.status !== 'actief' || !o.intern
    ? 'in-ontwikkeling'
    : (o.id === 'photos_picked_media' || o.id === 'browser_script' || o.id === 'get_admin_view' ? 'beperkt' : 'actief');
  const scope = o.intern ? (scopeVoorTool(o.intern) ?? null) : null;
  return Object.freeze({
    key: o.key,
    id: o.id,
    titel: Object.freeze({ uk: o.uk[0], nl: o.nl[0] }),
    doel: Object.freeze({
      uk: [o.uk[1], o.uk[2]].filter(Boolean).join(' '),
      nl: [o.nl[1], o.nl[2]].filter(Boolean).join(' '),
    }),
    categorie: o.groep,
    categorieLabel: Object.freeze({
      uk: groep ? groep.uk : o.groep,
      nl: groep ? groep.nl : o.groep,
    }),
    dienstId: o.dienst ?? o.sub,
    serverRoute: route,
    operatieSoort: operatieVan(o),
    parameters: Object.freeze([]),
    resultaatVorm: resultaat,
    vereisteRechten: Object.freeze({
      v2Key: o.key,
      internNaam: o.intern,
      kant: o.kant,
      scope,
      eigenaarVereist: o.kant === 'beheer',
      technischProfielVereist: o.kant === 'beheer',
      gevoelig: o.gevoelig,
    }),
    risico: o.risico,
    bevestiging: bevestigingVan(o),
    implementatieBron: bron,
    compatibeleAgenten: ALLE_SLUGS,
    staat,
    versie: AGENTEN_SYSTEEM_TOOL_NAMEN.includes(o.id) ? '2.1.0' : '2.0.0',
    beperkingReden: beperking,
  });
}

/** Єдиний канонічний реєстр усіх можливостей Mijn Ruimte, згенерований безпосередньо з V2_OPTIES без дублювання. */
export const MOGELIJKHEDEN_REGISTER: readonly MijnRuimteMogelijkheid[] = Object.freeze(
  V2_OPTIES.map(bouwMogelijkheid),
);

const REGISTER_PER_KEY = new Map<string, MijnRuimteMogelijkheid>(
  MOGELIJKHEDEN_REGISTER.map((m) => [m.key, m]),
);

export function mogelijkheidOpKey(key: string): MijnRuimteMogelijkheid | undefined {
  return REGISTER_PER_KEY.get(key);
}

export function mogelijkhedenVoorAgent(
  slug: AgentSlug,
  opties: { kant?: Kant; categorie?: GroepId; dienst?: string; alleenActief?: boolean } = {},
): Array<MijnRuimteMogelijkheid & { mcpToolNaam: string }> {
  return MOGELIJKHEDEN_REGISTER
    .filter((m) => {
      if (!m.compatibeleAgenten.includes(slug)) return false;
      if (opties.kant && m.vereisteRechten.kant !== opties.kant) return false;
      if (opties.categorie && m.categorie !== opties.categorie) return false;
      if (opties.dienst && m.dienstId !== opties.dienst && m.categorie !== opties.dienst) return false;
      if (opties.alleenActief && m.staat === 'in-ontwikkeling') return false;
      return true;
    })
    .map((m) => {
      const basisOptie = V2_OPTIES.find((o) => o.key === m.key)!;
      return { ...m, mcpToolNaam: toolNaam(basisOptie, slug) };
    });
}

/** Список канонічних служб Mijn Ruimte для фільтрації та прив'язки дозволів агента. */
export interface MijnRuimteDienstKoppeling {
  readonly id: string;
  readonly uk: string;
  readonly nl: string;
  readonly groepen: readonly GroepId[];
}

export const MIJN_RUIMTE_DIENSTEN_CATALOGUS: readonly MijnRuimteDienstKoppeling[] = Object.freeze([
  { id: 'mail', uk: 'Пошта та листування', nl: 'E-mail en gesprekken', groepen: ['mail'] },
  { id: 'agenda', uk: 'Календар і події', nl: 'Agenda en afspraken', groepen: ['agenda'] },
  { id: 'fotos', uk: 'Власна фотобібліотека й знімки', nl: 'Fotobibliotheek en opnamen', groepen: ['bestanden'] },
  { id: 'bestanden', uk: 'Файли, внутрішній диск і хмари', nl: 'Bestanden, interne schijf en cloud', groepen: ['bestanden'] },
  { id: 'bord', uk: 'Дошка завдань і нотатки', nl: 'Takenbord en notities', groepen: ['bord'] },
  { id: 'github', uk: 'Сховища та код GitHub', nl: 'GitHub-opslagplaatsen en code', groepen: ['github'] },
  { id: 'browser', uk: 'Розширення оглядача', nl: 'Browserextensie', groepen: ['browser'] },
  { id: 'apparaten', uk: 'Пристрої, термінал і контейнери', nl: 'Apparaten, terminal en containers', groepen: ['apparaten'] },
  { id: 'apps', uk: 'Додатки, знання, навички й пам’ять', nl: 'Toepassingen, kennis, vaardigheden en geheugen', groepen: ['apps'] },
  { id: 'media', uk: 'Дизайн, схеми й генерація зображень', nl: 'Ontwerp, schema’s en afbeeldingen', groepen: ['media'] },
  { id: 'account', uk: 'Профіль, пошук і сповіщення', nl: 'Profiel, zoeken en meldingen', groepen: ['account', 'ruimte'] },
  { id: 'betalingen', uk: 'Платежі та рахунки', nl: 'Betalingen en facturen', groepen: ['betalingen'] },
  { id: 'beheer', uk: 'Сервер, випуски й координація', nl: 'Server, uitgaven en coördinatie', groepen: ['server', 'releases'] },
]);

export function isFotoMogelijkheidId(id: string): boolean {
  return id.startsWith('foto_') || id === 'photos_picked_media' || id.startsWith('dev.photos');
}

/** Чи дозволена можливість поточним переліком дозволених служб агента (порожній перелік = без додаткового обмеження за службами). */
export function optieToegestaanDoorDiensten(optie: Pick<V2Optie, 'id' | 'groep'>, toegestaneDiensten: readonly string[]): boolean {
  if (!toegestaneDiensten.length) return true;
  if (optie.id === 'v2_whoami') return true;
  const actief = new Set(toegestaneDiensten);
  if (optie.groep === 'bestanden') {
    return isFotoMogelijkheidId(optie.id) ? actief.has('fotos') : actief.has('bestanden');
  }
  if (actief.has(optie.groep)) return true;
  for (const d of MIJN_RUIMTE_DIENSTEN_CATALOGUS) {
    if (d.id === 'fotos' || d.id === 'bestanden') continue;
    if (actief.has(d.id) && d.groepen.includes(optie.groep)) return true;
  }
  return false;
}

