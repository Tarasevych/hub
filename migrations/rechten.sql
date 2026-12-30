-- rechten.sql: rechten van de drie databaserollen (beveiliging fase 2). GEEN genummerde migratie: wordt na
-- elke migratierun opnieuw uitgevoerd (server/migrate.ts) en door deploy/db-rollen.sql. Idempotent; doet
-- niets zolang de rollen niet bestaan (dan werkt alles met de oude ene rol, zoals vroeger).
--   mijnruimte_app     alleen DML op app.records (onder RLS) + lezen van de RLS-instellingen;
--                      app.audit: geen tabelrechten, alleen EXECUTE op app.audit_toevoegen (audit-fix 4).
--   mijnruimte_system  DML op alle tabellen (BYPASSRLS), behalve: app.audit alleen lezen (toevoegen via
--                      app.audit_toevoegen, verwijderen via app.audit_verwijderen), app.audit_kop en
--                      app.audit_beheerders alleen lezen, schema_migrations, rls_instellingen en
--                      rls_gedeelde_tabellen alleen lezen.
DO $rechten$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT USAGE ON SCHEMA app TO mijnruimte_app;
    IF to_regclass('app.records') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.records TO mijnruimte_app;
    END IF;
    -- 0077 (GitHub-koppeling): github_koppeling_v1 en github_oauth_state_v1 zijn logische tabellen IN app.records, dus ze
    -- vallen onder dit ene recht en onder de policy's van 0007/0033 — er hoort hier geen aparte GRANT bij. Ze staan in de
    -- RLS-groep «verbindingen», zodat een versleutelde GitHub-token of een openstaande OAuth-state nooit bij een ander
    -- account te lezen is zodra die groep op 'aan' staat.
    -- 0009: Local Machine Connector. Onder RLS (policy op user_id); het WebSocket-kanaal en het koppelen van een
    -- agent lopen via de systeemrol, de eigenaar-UI via deze rol.
    IF to_regclass('app.agents') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.agents, app.agent_pairing_codes, app.agent_commands TO mijnruimte_app; END IF;
    -- 0017-0020 (veilig-agenten-0.4): toestemmingen, AI-instellingen, MCP-bord/tokens/log en diagnose-archief. Alleen via de app-rol
    -- met app.user_id (strikte RLS: altijd eigen rijen). Geen DELETE op grants: intrekken = revoked_at (spoor blijft).
    IF to_regclass('app.ai_grants') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE ON app.user_ai_settings, app.ai_grants TO mijnruimte_app;
      REVOKE DELETE ON app.ai_grants FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.mcp_console_items') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.mcp_console_items TO mijnruimte_app;
      GRANT SELECT, INSERT, UPDATE ON app.mcp_console_tokens TO mijnruimte_app;
      GRANT SELECT, INSERT, DELETE ON app.mcp_console_log TO mijnruimte_app;
    END IF;
    IF to_regclass('app.browser_diag_archive') IS NOT NULL THEN GRANT SELECT, INSERT, DELETE ON app.browser_diag_archive TO mijnruimte_app; END IF;
    -- 0127: notities vNext (zelfde rechten als het bord: eigen rijen onder RLS).
    IF to_regclass('app.notities') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.notities, app.notities_mappen, app.notities_revisies TO mijnruimte_app;
      GRANT USAGE, SELECT ON SEQUENCE app.notities_revisies_id_seq TO mijnruimte_app;
    END IF;
    -- 0128/0131: huis vNext (lid van de woning onder RLS + SECURITY DEFINER helpers zonder kringloop).
    IF to_regclass('app.huis_woningen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.huis_woningen, app.huis_leden, app.huis_ruimtes, app.huis_integraties, app.huis_apparaten, app.huis_toestanden, app.huis_opdrachten, app.huis_scenes, app.huis_automatiseringen, app.huis_gebeurtenissen, app.huis_voorstellen TO mijnruimte_app;
      GRANT USAGE, SELECT ON SEQUENCE app.huis_gebeurtenissen_id_seq TO mijnruimte_app;
    END IF;
    IF to_regprocedure('app.huis_is_lid(uuid)') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.huis_is_lid(uuid), app.huis_is_eigenaar(uuid) TO mijnruimte_app;
    END IF;
    -- 0022: goedkeuren van updates (voorbereiders, voorstellen, WebAuthn-challenges): alleen de systeemrol, nooit de app-rol.
    IF to_regclass('app.uitrol_voorstellen') IS NOT NULL THEN REVOKE ALL ON app.uitrol_voorbereiders, app.uitrol_voorstellen, app.goedkeur_uitdagingen FROM mijnruimte_app; END IF;
    -- 0047: geschiedenis van uitrollen (runs en logregels): alleen de systeemrol.
    IF to_regclass('app.uitrol_runs') IS NOT NULL THEN REVOKE ALL ON app.uitrol_runs, app.uitrol_run_regels FROM mijnruimte_app; END IF;
    -- 0081: pogingen die niet tot een installatie kwamen (ook afbrekingen die de browser meldde): alleen de systeemrol.
    IF to_regclass('app.uitrol_pogingen') IS NOT NULL THEN REVOKE ALL ON app.uitrol_pogingen FROM mijnruimte_app; END IF;
    -- 0282: slimme uitrolstroom (notities, controlelijsten, bewijs van controles): uitsluitend systeemrol (beheercontour) onder FORCE RLS.
    IF to_regclass('app.uitrol_stroom_notities') IS NOT NULL THEN
      REVOKE ALL ON app.uitrol_stroom_notities, app.uitrol_stroom_controlelijsten, app.uitrol_stroom_bewijzen FROM mijnruimte_app;
    END IF;
    -- 0105: besluiten van de eigenaar met passkey (terugdraaien, externe MCP-hosts): lezen onder RLS (eigen rijen), schrijven alleen de systeemrol.
    IF to_regclass('app.eigenaar_besluiten') IS NOT NULL THEN
      GRANT SELECT ON app.eigenaar_besluiten TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.eigenaar_besluiten FROM mijnruimte_app;
    END IF;
    -- 0112 (zone F): werkblad per lade — de app-rol leest en schrijft eigen rijen onder RLS (zelfde vorm als 0103 zoek_geschiedenis).
    IF to_regclass('app.werkblad_indeling') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.werkblad_indeling TO mijnruimte_app; END IF;
    -- 0114/0116 (Werkblad v3 + blokken): lade/laag/items/plekken, eigen rijen onder RLS (zelfde vorm als 0112).
    IF to_regclass('app.werkblad_items') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.werkblad_v3_lade, app.werkblad_layout, app.werkblad_items TO mijnruimte_app; END IF;
    IF to_regclass('app.werkblad_plekken') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.werkblad_plekken TO mijnruimte_app; END IF;
    -- 0207: AI-ecosysteem (geïsoleerde agent-werkruimtes, gedeelde context, overdrachten en ruimte-uitbreidingen): eigen rijen onder RLS.
    IF to_regclass('app.ai_agent_werkruimtes') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.ai_agent_werkruimtes, app.ai_gedeelde_context, app.ai_agent_overdrachten, app.ai_ruimte_uitbreidingen TO mijnruimte_app;
    END IF;
    -- 0115: technische ruimtes v2 (alleen lezen onder RLS voor app-rol).
    IF to_regclass('app.tech_ruimte_sessies') IS NOT NULL THEN
      GRANT SELECT ON app.tech_ruimte_sessies, app.tech_ruimte_tabs, app.tech_ruimte_ai TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.tech_ruimte_sessies, app.tech_ruimte_tabs, app.tech_ruimte_ai FROM mijnruimte_app;
    END IF;
    -- 0117-0119: cloud overdracht-jobs, move-proofs en share-receipts (alleen lezen onder RLS voor app-rol).
    IF to_regclass('app.cloud_overdracht_jobs') IS NOT NULL THEN GRANT SELECT ON app.cloud_overdracht_jobs TO mijnruimte_app; END IF;
    IF to_regclass('app.cloud_move_proofs') IS NOT NULL THEN GRANT SELECT ON app.cloud_move_proofs TO mijnruimte_app; END IF;
    IF to_regclass('app.cloud_share_receipts') IS NOT NULL THEN GRANT SELECT ON app.cloud_share_receipts TO mijnruimte_app; END IF;
    -- 0061: archieven van releases en GitHub-publicatie: alleen de systeemrol.
    IF to_regclass('app.uitrol_github_publicaties') IS NOT NULL THEN REVOKE ALL ON app.uitrol_github_instellingen, app.uitrol_github_publicaties FROM mijnruimte_app; END IF;
    -- 0023: passkeys per gebruiker (Aanmeldmethoden). Onder strikte RLS (altijd eigen rijen, app.user_id).
    IF to_regclass('app.passkeys') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.passkeys, app.passkey_uitdagingen TO mijnruimte_app; END IF;
    -- 0024: gebruikscontext en notities (eigen rijen, RLS); wijzigingen alleen lezen (schrijven doet de systeemrol).
    IF to_regclass('app.toegang_gebruik') IS NOT NULL THEN
      GRANT SELECT, INSERT, DELETE ON app.toegang_gebruik TO mijnruimte_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.toegang_notities TO mijnruimte_app;
      GRANT SELECT ON app.toegang_wijzigingen TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.toegang_wijzigingen FROM mijnruimte_app;
    END IF;
    -- 0025: toegangscodes voor anderen: de app-rol leest alleen (eigen rijen, RLS); schrijven doet de systeemrol.
    IF to_regclass('app.toegangscodes') IS NOT NULL THEN
      GRANT SELECT ON app.toegangscodes, app.gast_sessies, app.toegangscode_log TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.toegangscodes, app.gast_sessies, app.toegangscode_log FROM mijnruimte_app;
    END IF;
    -- 0030: technische profielen en activeringen: de app-rol leest alleen (eigen rijen, RLS); schrijven doet de systeemrol.
    IF to_regclass('app.tech_profielen') IS NOT NULL THEN
      GRANT SELECT ON app.tech_profielen, app.tech_activaties TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.tech_profielen, app.tech_activaties FROM mijnruimte_app;
    END IF;
    -- 0032: diagnoseverslagen: de app-rol leest alleen eigen rijen; schrijven doet de systeemrol.
    IF to_regclass('app.diagnose_meldingen') IS NOT NULL THEN
      GRANT SELECT ON app.diagnose_meldingen TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.diagnose_meldingen FROM mijnruimte_app;
    END IF;
    -- 0040: cursor van de SIEM-export: niets voor de app-rol.
    IF to_regclass('app.siem_export') IS NOT NULL THEN REVOKE ALL ON app.siem_export FROM mijnruimte_app; END IF;
    -- 0070: toegangssleutels voor /assets/tech/ en accountdiagnose: niets voor de app-rol (alleen de systeemrol).
    IF to_regclass('app.tech_asset_toegang') IS NOT NULL THEN REVOKE ALL ON app.tech_asset_toegang, app.diagnostiek_account_uitslagen FROM mijnruimte_app; END IF;
    -- 0038: feature flags en tests van testers: niets voor de app-rol (lezen en schrijven via de systeemrol, backend/flags.ts).
    IF to_regclass('app.feature_flags') IS NOT NULL THEN REVOKE ALL ON app.feature_flags, app.feature_flag_tests FROM mijnruimte_app; END IF;
    -- 0034: tellers van de beleidsdienst (schaduw): niets voor de app-rol.
    IF to_regclass('app.beleid_schaduw') IS NOT NULL THEN REVOKE ALL ON app.beleid_schaduw FROM mijnruimte_app; END IF;
    -- 0035: ondersteuning met toestemming: de app-rol leest alleen eigen rijen (als aanvrager of doel); schrijven doet de systeemrol.
    -- 0093/0100 (zoekkern): de index, de stand per bron en het woordenboek van de eigenaar — via de app-rol onder RLS
    -- (user_id = app.huidige_gebruiker()); de wachtrij en de OCR-cache (0096) blijven van de systeemrol (cron).
    IF to_regclass('app.zoek_objecten') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_objecten TO mijnruimte_app;
      GRANT USAGE, SELECT ON SEQUENCE app.zoek_objecten_id_seq TO mijnruimte_app;
    END IF;
    IF to_regclass('app.zoek_bron_stand') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_bron_stand TO mijnruimte_app; END IF;
    IF to_regclass('app.zoek_synoniemen_eigenaar') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_synoniemen_eigenaar TO mijnruimte_app; END IF;
    IF to_regclass('app.zoek_ocr_tekst') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_ocr_tekst TO mijnruimte_app; END IF;
    IF to_regclass('app.zoek_geschiedenis') IS NOT NULL THEN GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_geschiedenis TO mijnruimte_app; END IF;
    IF to_regclass('app.ondersteuning_verzoeken') IS NOT NULL THEN
      GRANT SELECT ON app.ondersteuning_verzoeken TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.ondersteuning_verzoeken FROM mijnruimte_app;
    END IF;
    -- 0068: «Подивитися як користувач»: de app-rol leest alleen eigen rijen; schrijven en controleren doet de systeemrol.
    IF to_regclass('app.impersonatie_sessies') IS NOT NULL THEN
      GRANT SELECT ON app.impersonatie_sessies TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.impersonatie_sessies FROM mijnruimte_app;
    END IF;
    -- 0069: uitgegeven SSH-certificaten: de app-rol leest alleen eigen rijen; uitgeven en intrekken schrijft de systeemrol.
    IF to_regclass('app.ssh_ca_certificaten') IS NOT NULL THEN
      GRANT SELECT ON app.ssh_ca_certificaten TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.ssh_ca_certificaten FROM mijnruimte_app;
    END IF;
    -- 0036: terminalsessies: de app-rol leest alleen eigen rijen (zonder opname-inhoud via routes); schrijven doet de systeemrol.
    IF to_regclass('app.terminal_sessies') IS NOT NULL THEN
      GRANT SELECT ON app.terminal_sessies TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.terminal_sessies FROM mijnruimte_app;
    END IF;
    -- 0113 (zone G): opdracht-terminal: eigen rijen lezen onder RLS; schrijven alleen de systeemrol.
    IF to_regclass('app.terminal_opdrachten') IS NOT NULL THEN
      GRANT SELECT ON app.terminal_opdrachten TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.terminal_opdrachten FROM mijnruimte_app;
    END IF;
    -- 0067: extern bureaublad (verbindingen, toegestane hosts, sessies): de app-rol leest alleen eigen rijen; schrijven doet de systeemrol.
    IF to_regclass('app.remote_verbindingen') IS NOT NULL THEN
      GRANT SELECT ON app.remote_verbindingen, app.remote_instellingen, app.remote_sessies TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.remote_verbindingen, app.remote_instellingen, app.remote_sessies FROM mijnruimte_app;
    END IF;
    -- 0072: ontgrendelingen van de browserextensie: de app-rol leest alleen eigen rijen; ontgrendelen en intrekken schrijft de systeemrol.
    IF to_regclass('app.extensie_ontgrendelingen') IS NOT NULL THEN
      GRANT SELECT ON app.extensie_ontgrendelingen TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.extensie_ontgrendelingen FROM mijnruimte_app;
    END IF;
    -- 0073: beleid van de browserextensie per gebruiker: de app-rol leest alleen de eigen rij; wijzigen (eigenaar/users.manage) doet de systeemrol.
    IF to_regclass('app.extensie_beleid') IS NOT NULL THEN
      GRANT SELECT ON app.extensie_beleid TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.extensie_beleid FROM mijnruimte_app;
    END IF;
    -- 0110 (zone E): matrix «Браузер і агенти» per gebruiker: de app-rol leest alleen eigen rijen; schrijven doet de systeemrol.
    IF to_regclass('app.extensie_matrix') IS NOT NULL THEN
      GRANT SELECT ON app.extensie_matrix TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.extensie_matrix FROM mijnruimte_app;
    END IF;
    -- 0031: weergave (простий/розширений): de app-rol leest alleen de eigen rij; schrijven doet de systeemrol.
    IF to_regclass('app.ui_weergave') IS NOT NULL THEN
      GRANT SELECT ON app.ui_weergave TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.ui_weergave FROM mijnruimte_app;
    END IF;
    -- 0064: afzenders per account (mail): eigen rijen lezen/schrijven onder RLS; de voortgang van de eerste controle schrijft de systeemrol.
    IF to_regclass('app.mail_afzenders') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.mail_afzenders TO mijnruimte_app;
      GRANT SELECT ON app.mail_afzender_audit TO mijnruimte_app;
      REVOKE INSERT, UPDATE, DELETE ON app.mail_afzender_audit FROM mijnruimte_app;
    END IF;
    -- 0074: contacten en afzenders: DNS-bewijs en de voortgang van de volledige controle per mailbox — eigen rijen onder RLS
    -- (de voortgang wordt in dezelfde transactie als de contactrijen geschreven, zodat hervatten nooit dubbel telt).
    IF to_regclass('app.mail_contacten_scan') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.mail_domein_dns, app.mail_contacten_scan TO mijnruimte_app;
    END IF;
    -- 0075: de bewaarde keuze «запам'ятати вибір» van de controle (automatisch / overslaan / vragen): eigen rij onder RLS.
    IF to_regclass('app.mail_contacten_scan_beleid') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE ON app.mail_contacten_scan_beleid TO mijnruimte_app;
    END IF;
    -- 0076: de tweerichtingsagenda. Eigen rijen onder RLS: de band lokaal <-> Google met de idempotentie-sleutels,
    -- de externe abonnementen (.ics / CalDAV; het CalDAV-wachtwoord staat versleuteld in de kolom `geheim`) en hun
    -- spiegel. DELETE hoort erbij: de gebruiker mag een abonnement en zijn afspraken werkelijk weghalen.
    IF to_regclass('app.agenda_koppeling') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.agenda_koppeling, app.agenda_abonnement, app.agenda_externe_gebeurtenis TO mijnruimte_app;
    END IF;
    -- 0207 & 0208: AI-ecosysteem en tweerichtings-GitHub-werkruimte onder RLS per gebruiker en ruimte.
    IF to_regclass('app.ai_agent_werkruimtes') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.ai_agent_werkruimtes, app.ai_gedeelde_context, app.ai_agent_overdrachten, app.ai_ruimte_uitbreidingen TO mijnruimte_app;
    END IF;
    IF to_regclass('app.github_spiegel_repos') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.github_spiegel_repos, app.github_spiegel_gebeurtenissen, app.github_bord_koppelingen, app.github_eenklik_manifesten TO mijnruimte_app;
    END IF;
    -- 0210: gedeelde koppelingen en weergave-/downloadlogboek van Cloud vNext onder RLS per eigenaar en ruimte.
    IF to_regclass('app.cloud_deel_koppelingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.cloud_deel_koppelingen, app.cloud_deel_gebeurtenissen TO mijnruimte_app;
      GRANT USAGE, SELECT ON SEQUENCE app.cloud_deel_gebeurtenissen_id_seq TO mijnruimte_app;
    END IF;
    -- 0278 (GEMINI-002): екосистема споживчих сповіщень («застосунок у застосунку») під RLS за користувачем і простором.
    IF to_regclass('app.melding_ecosysteem_profiel') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.melding_ecosysteem_profiel, app.melding_ecosysteem_gebeurtenissen, app.melding_ecosysteem_actie_log TO mijnruimte_app;
    END IF;
    -- 0279: екосистема навичок, прив'язок до агентів та версійних ревізій під RLS.
    IF to_regclass('app.vaardigheden_eigen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.vaardigheden_eigen, app.vaardigheden_agent_stand, app.vaardigheden_revisies TO mijnruimte_app;
    END IF;
    -- 0283 (UITROL-002): Telegram-архівування та прийом GitHub-випусків — суто адміністративний контур через mijnruimte_system.
    IF to_regclass('app.uitrol_telegram_instellingen') IS NOT NULL THEN
      REVOKE ALL ON app.uitrol_telegram_instellingen, app.uitrol_telegram_archief, app.uitrol_github_ontvangen, app.uitrol_github_webhook_leveringen FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.uitrol_telegram_updates') IS NOT NULL THEN
      REVOKE ALL ON app.uitrol_telegram_updates FROM mijnruimte_app;
    END IF;
    -- 0280 (stroom-geheugen): Стрім пам’яті — жива, версійна й простір-ізольована пам’ять ШІ під RLS за користувачем і простором.
    IF to_regclass('app.geheugen_stroom_knopen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.geheugen_stroom_knopen, app.geheugen_stroom_relaties, app.geheugen_stroom_gebeurtenissen TO mijnruimte_app;
      GRANT USAGE, SELECT ON SEQUENCE app.geheugen_stroom_gebeurtenissen_id_seq TO mijnruimte_app;
    END IF;
    -- 0281 (stroom-geheugen): окремі Telegram-боти по агентах і черга доставлення пам’яті під RLS за користувачем і простором.
    IF to_regclass('app.geheugen_agent_bots') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.geheugen_agent_bots, app.geheugen_telegram_bezorging TO mijnruimte_app;
    END IF;
    -- 0284 (stroom-geheugen): наскрізні задачі та кроки передачі естафети між сесіями й 13 агентами під RLS.
    IF to_regclass('app.geheugen_taken') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.geheugen_taken, app.geheugen_taak_stappen TO mijnruimte_app;
    END IF;
    -- 0300 (REESTR-LOGO-001): власні знаки користувача читає й записує виключно системна роль (backend/merk-gebruiker.ts).
    IF to_regclass('app.merk_gebruiker') IS NOT NULL THEN
      REVOKE ALL ON app.merk_gebruiker FROM mijnruimte_app;
    END IF;
    -- 0304 (UPD-011): ключі уповноважених осіб для оновлень і реєстр змін випусків — контур керування через mijnruimte_system.
    IF to_regclass('app.uitrol_beheer_sleutels') IS NOT NULL THEN
      REVOKE ALL ON app.uitrol_beheer_sleutels FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.uitrol_release_wijzigingen') IS NOT NULL THEN
      REVOKE ALL ON app.uitrol_release_wijzigingen FROM mijnruimte_app;
    END IF;
    -- 0306 / 0311 (UPD-013, CONSOL-001): реєстр вузлів і перерозподілів розподіленого зберігання — контур керування через mijnruimte_system під примусовим рядковим захистом.
    IF to_regclass('app.verdeelde_opslag_knopen') IS NOT NULL THEN
      REVOKE ALL ON app.verdeelde_opslag_knopen, app.verdeelde_opslag_rotaties FROM mijnruimte_app;
    END IF;
    -- 0310 (KLANT-001): зашифрований реєстр взаємин із клієнтами — власні рядки за користувачем і простором під примусовим рядковим захистом.
    IF to_regclass('app.klantrelatieboek') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.klantrelatieboek TO mijnruimte_app;
    END IF;
    -- 0313..0318 (CONSOL-001 / Віха M3): мости Пошти, зв'язки Нотаток і Календаря та зовнішні джерела Фото (власні рядки під примусовим рядковим захистом); зашифровані підключення WebDAV і OAuth M4 — лише системна роль.
    IF to_regclass('app.mail_dienstbruggen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.mail_dienstbruggen TO mijnruimte_app;
    END IF;
    IF to_regclass('app.notities_agenda_koppelingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.notities_agenda_koppelingen TO mijnruimte_app;
    END IF;
    IF to_regclass('app.cloud_webdav_koppelingen') IS NOT NULL THEN
      REVOKE ALL ON app.cloud_webdav_koppelingen FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.cloud_oauth_flows_m4') IS NOT NULL THEN
      REVOKE ALL ON app.cloud_oauth_flows_m4, app.cloud_provider_accounts_m4 FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.foto_externe_bronnen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.foto_externe_bronnen TO mijnruimte_app;
    END IF;
    -- 0319, 0320, 0324 (CONSOL-001 / Віха M4): власні ярлики Робочого столу v3, служба Соціальних мереж та зашифровані перехідники інтеграцій під примусовим FORCE RLS за (user_id, ruimte).
    IF to_regclass('app.werkblad_usr_items') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.werkblad_usr_items TO mijnruimte_app;
    END IF;
    IF to_regclass('app.sociale_netwerken') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sociale_netwerken TO mijnruimte_app;
    END IF;
    IF to_regclass('app.integratie_adapter_koppeling') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.integratie_adapter_koppeling TO mijnruimte_app;
    END IF;
    -- 0344..0346 (DOMEIN-001): власні домени, маршрути, квитки сеансу PKCE, постачальники DNS, знімки зони та поштові профілі й псевдоніми під примусовим FORCE RLS за (user_id, ruimte); політика квот — лише системна роль.
    IF to_regclass('app.eigen_domeinen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.eigen_domeinen,
        app.eigen_domein_routes,
        app.eigen_domein_sessie_kaartjes
      TO mijnruimte_app;
    END IF;
    IF to_regclass('app.eigen_domein_beleid') IS NOT NULL THEN
      REVOKE ALL ON app.eigen_domein_beleid FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.eigen_domein_dns_koppeling') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.eigen_domein_dns_koppeling,
        app.eigen_domein_dns_momentopnamen
      TO mijnruimte_app;
    END IF;
    IF to_regclass('app.eigen_domein_mail_profiel') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.eigen_domein_mail_profiel,
        app.eigen_domein_mail_aliassen
      TO mijnruimte_app;
    END IF;
    IF to_regprocedure('app.eigen_domeinen_zet_bijgewerkt_op()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.eigen_domeinen_zet_bijgewerkt_op() TO mijnruimte_app;
    END IF;
    IF to_regprocedure('app.eigen_domeinen_meld_wijziging()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.eigen_domeinen_meld_wijziging() TO mijnruimte_app;
    END IF;
    -- 0348 (GITHUB-001): профілі облікових записів GitHub, зв'язки з Календарем та Поштою під примусовим FORCE RLS за (user_id, ruimte).
    IF to_regclass('app.github_account_profielen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.github_account_profielen,
        app.github_agenda_koppelingen,
        app.github_mail_koppelingen
      TO mijnruimte_app;
    END IF;
    -- 0350 (AGENTEN-001): центральна система керування агентами ШІ, модель знань Mijn Ruimte, взаємодія агентів і контрольована автоматизація під примусовим FORCE RLS за (user_id, ruimte).
    IF to_regclass('app.ai_agent_instellingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.ai_agent_instellingen,
        app.ai_kennis_bronnen,
        app.ai_samenwerking_sessies,
        app.ai_samenwerking_stappen,
        app.ai_automatisering_stromen,
        app.ai_automatisering_runs
      TO mijnruimte_app;
    END IF;
    IF to_regclass('app.ecosysteem_koppelingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.ecosysteem_koppelingen TO mijnruimte_app;
    END IF;
    -- 0363..0366 (TAKENFED-001, VERRIJK-001, ZOEK-KENNIS-001, TOEGANGBUS-001): nieuwe ecosysteemtabellen onder FORCE RLS.
    IF to_regclass('app.taken_federatie_spiegel') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.taken_federatie_spiegel TO mijnruimte_app;
    END IF;
    IF to_regclass('app.huis_mqtt_koppelingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.huis_mqtt_koppelingen TO mijnruimte_app;
    END IF;
    IF to_regclass('app.zoek_vectoren') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_vectoren TO mijnruimte_app;
    END IF;
    IF to_regclass('app.ecosysteem_gebeurtenissen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.ecosysteem_gebeurtenissen,
        app.api_webhooks,
        app.mcp_klant_oauth_sessies,
        app.api_idempotentie
      TO mijnruimte_app;
    END IF;
    -- 0367 (KLIMOPECO-001): uitgebreide werkstromen en runs onder strikte (user_id, ruimte) FORCE RLS.
    IF to_regclass('app.ai_automatisering_stromen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.ai_automatisering_stromen,
        app.ai_automatisering_runs
      TO mijnruimte_app;
    END IF;
    -- 0368 (AANMELD-001): profiellevenscyclus en gehashte verwantschapssignalen onder FORCE RLS.
    IF to_regclass('app.profiel_levenscyclus') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.profiel_levenscyclus,
        app.profiel_signalen
      TO mijnruimte_app;
    END IF;
    -- 0370 (SITEBOUWER-001): visuele site- en paginabouwer onder strikte (user_id, ruimte) FORCE RLS.
    IF to_regclass('app.sitebouwer_sites') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_sites,
        app.sitebouwer_paginas,
        app.sitebouwer_revisies
      TO mijnruimte_app;
    END IF;
    -- 0371 (SITEBOUWER-002): CMS-collecties, items, formulieren v4 en inzendingen onder FORCE RLS.
    IF to_regclass('app.sitebouwer_cms_collecties') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_cms_collecties,
        app.sitebouwer_cms_items,
        app.sitebouwer_formulieren,
        app.sitebouwer_inzendingen
      TO mijnruimte_app;
    END IF;
    -- 0372 (SITEBOUWER-003): 301/302-omleidingen en eigen-domeinkoppelingen (vitrine) onder FORCE RLS.
    IF to_regclass('app.sitebouwer_redirects') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_redirects,
        app.sitebouwer_domein_koppelingen
      TO mijnruimte_app;
    END IF;
    -- 0373 (SITEBOUWER-004): mediabibliotheek onder FORCE RLS.
    IF to_regclass('app.sitebouwer_media') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_media TO mijnruimte_app;
    END IF;
    -- 0375 (AFSPRAAK-001): afspraakprofielen en boekingen onder strikte (user_id, ruimte) FORCE RLS.
    IF to_regclass('app.afspraak_profielen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.afspraak_profielen,
        app.afspraak_boekingen
      TO mijnruimte_app;
    END IF;
    -- 0394 (CONNECT-001): Connect voor familie onder strikte FORCE RLS.
    IF to_regclass('app.connect_quota_pools') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.connect_risicos_en_poorten,
        app.connect_actieven,
        app.connect_incidenten,
        app.connect_familie_leden,
        app.connect_toegangen,
        app.connect_knooppunt_pauzes,
        app.connect_quota_pools,
        app.connect_allocaties,
        app.connect_knooppunt_leases,
        app.connect_gebruik_intervallen
      TO mijnruimte_app;
    END IF;
    IF to_regprocedure('app.connect_familie_leden_bewaak_update()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.connect_familie_leden_bewaak_update() TO mijnruimte_app;
    END IF;
    IF to_regprocedure('app.connect_quota_pools_bewaak_update()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.connect_quota_pools_bewaak_update() TO mijnruimte_app;
    END IF;
    IF to_regprocedure('app.connect_actieven_bewaak_update()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.connect_actieven_bewaak_update() TO mijnruimte_app;
    END IF;
    -- 0374 (SITEBOUWER-006): het live ontwerp van onze hoofdsite wordt uitsluitend via de systeemrol en geautoriseerde beheerroutes beheerd.
    IF to_regclass('app.sitebouwer_host_ontwerpen') IS NOT NULL THEN
      REVOKE ALL ON app.sitebouwer_host_ontwerpen, app.sitebouwer_host_revisies FROM mijnruimte_app;
    END IF;
    -- 0376 (FACTUUR-001): прості рахунки CRM та журнал прозорої обробки листів ШІ під примусовим (user_id, ruimte) FORCE RLS.
    IF to_regclass('app.crm_eenvoudige_facturen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.crm_eenvoudige_facturen TO mijnruimte_app;
    END IF;
    IF to_regclass('app.mail_ai_verwerkingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.mail_ai_verwerkingen TO mijnruimte_app;
    END IF;
    -- 0377 (HULPFORM-001): mini-help en feedbackformulier van SiteBouwer onder strikte (user_id, ruimte) FORCE RLS.
    IF to_regclass('app.sitebouwer_hulpvragen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_hulpvragen TO mijnruimte_app;
    END IF;
    -- 0378 (AANBOD-001): etalagekaarten voor producten en diensten onder FORCE RLS.
    IF to_regclass('app.sitebouwer_aanbod_items') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_aanbod_items TO mijnruimte_app;
    END IF;
    -- 0384 (SITEBOUWER-008): blogberichten, blogreacties, automatiseringen, runs en privacyvriendelijke bezoekstatistiek onder strikte (user_id, ruimte) FORCE RLS.
    IF to_regclass('app.sitebouwer_blog_berichten') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_blog_berichten TO mijnruimte_app;
    END IF;
    IF to_regclass('app.sitebouwer_blog_reacties') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_blog_reacties TO mijnruimte_app;
    END IF;
    IF to_regclass('app.sitebouwer_automatiseringen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatiseringen TO mijnruimte_app;
    END IF;
    IF to_regclass('app.sitebouwer_automatisering_runs') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatisering_runs TO mijnruimte_app;
    END IF;
    IF to_regclass('app.sitebouwer_bezoeken_statistiek') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_bezoeken_statistiek TO mijnruimte_app;
    END IF;
    IF to_regclass('app.sitebouwer_automatisering_wachtrij') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatisering_wachtrij TO mijnruimte_app;
    END IF;
    -- 0386 (TELEGRAM-010): Телеграм-центр, канали, ідеї, чеклисти та історія вебхуків (під FORCE RLS за user_id та ruimte).
    IF to_regclass('app.tg_centrum_bots') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.tg_centrum_bots,
        app.tg_centrum_kanalen,
        app.tg_centrum_items,
        app.tg_centrum_updates
      TO mijnruimte_app;
    END IF;
    IF to_regclass('app.tg_centrum_updates_id_seq') IS NOT NULL THEN
      GRANT USAGE, SELECT ON SEQUENCE app.tg_centrum_updates_id_seq TO mijnruimte_app;
    END IF;
    -- 0380 (kluis-wizard-herontwerp-v1): notities en conflicten van de kluis gaan uitsluitend via de systeemrol onder FORCE RLS.
    IF to_regclass('app.kluis_notities') IS NOT NULL THEN
      REVOKE ALL ON app.kluis_notities, app.kluis_conflicten FROM mijnruimte_app;
    END IF;
    -- 0382/0383 (uitrol-opmerkingen-v1 / uitrol-recent-v3): administratieve uitrolopmerkingen en verkenning gaan uitsluitend via de systeemrol onder FORCE RLS.
    IF to_regclass('app.uitrol_opmerkingen') IS NOT NULL THEN
      REVOKE ALL ON
        app.uitrol_opmerkingen,
        app.uitrol_opmerking_versies,
        app.uitrol_opmerking_reacties,
        app.uitrol_opmerking_gelezen,
        app.uitrol_discussie_instellingen
      FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.uitrol_verkennen_artefacten') IS NOT NULL THEN
      REVOKE ALL ON app.uitrol_verkennen_artefacten FROM mijnruimte_app;
    END IF;
    -- 0387/0393 (ADR-001 Етапи 1–5): таблиці підтвердження входу електронною поштою, керування каналом і ротації DKIM — виключно через mijnruimte_system під FORCE RLS.
    IF to_regclass('app.email_aanmeld_codes') IS NOT NULL THEN
      REVOKE ALL ON
        app.email_bezorging_profielen,
        app.email_aanmeld_codes,
        app.email_wachtrij,
        app.email_code_blokkades,
        app.kritieke_wijziging_verzoeken
      FROM mijnruimte_app;
    END IF;
    IF to_regclass('app.email_kanaal_bestuur') IS NOT NULL THEN
      REVOKE ALL ON
        app.email_kanaal_bestuur,
        app.email_dkim_sleutels,
        app.email_registratie_blokkades
      FROM mijnruimte_app;
    END IF;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO mijnruimte_app;
    IF to_regclass('app.rls_instellingen') IS NOT NULL THEN GRANT SELECT ON app.rls_instellingen, app.rls_gedeelde_tabellen TO mijnruimte_app; END IF;
    -- 0033: RLS-groepen: de app leest, schakelen doet alleen root (db-rollen-instellen.sh rls-groep).
    IF to_regclass('app.rls_groepen') IS NOT NULL THEN GRANT SELECT ON app.rls_groepen TO mijnruimte_app; REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.rls_groepen FROM mijnruimte_app; END IF;
    -- 0066: schakelaars van de beschermingen en het zetten van de RLS-stand: nooit de app-rol.
    IF to_regclass('app.beveiliging_schakelaars') IS NOT NULL THEN REVOKE ALL ON app.beveiliging_schakelaars FROM mijnruimte_app; END IF;
    IF to_regprocedure('app.rls_afdwingen_zetten(text)') IS NOT NULL THEN REVOKE ALL ON FUNCTION app.rls_afdwingen_zetten(text) FROM PUBLIC, mijnruimte_app; END IF;
    -- Audit-fix 9: de users-trigger telt (audit-modus) via deze functie; de app kan rls_audit zelf niet schrijven.
    IF to_regprocedure('app.rls_audit_noteren(text, text, text)') IS NOT NULL THEN GRANT EXECUTE ON FUNCTION app.rls_audit_noteren(text, text, text) TO mijnruimte_app; END IF;
    IF to_regclass('app.audit') IS NOT NULL THEN
      -- Audit-fix 4: geen directe INSERT meer (vervalste rijen met eigen seq/hash braken de keten). Alleen via
      -- app.audit_toevoegen (SECURITY DEFINER); niet lezen, wijzigen of verwijderen.
      REVOKE ALL ON app.audit FROM mijnruimte_app;
      IF to_regclass('app.audit_kop') IS NOT NULL THEN REVOKE ALL ON app.audit_kop FROM mijnruimte_app; END IF;
      IF to_regclass('app.audit_beheerders') IS NOT NULL THEN REVOKE ALL ON app.audit_beheerders FROM mijnruimte_app; END IF;
      GRANT EXECUTE ON FUNCTION app.audit_toevoegen(text, text, text, text, text, jsonb, text, text, text) TO mijnruimte_app;
      REVOKE EXECUTE ON FUNCTION app.audit_verwijderen(text, text, timestamptz, text) FROM PUBLIC, mijnruimte_app;
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT USAGE ON SCHEMA app TO mijnruimte_system;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO mijnruimte_system;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO mijnruimte_system;
    IF to_regclass('app.uitrol_stroom_notities') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.uitrol_stroom_notities, app.uitrol_stroom_controlelijsten, app.uitrol_stroom_bewijzen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.uitrol_telegram_instellingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.uitrol_telegram_instellingen, app.uitrol_telegram_archief, app.uitrol_github_ontvangen, app.uitrol_github_webhook_leveringen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.uitrol_telegram_updates') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.uitrol_telegram_updates TO mijnruimte_system;
    END IF;
    IF to_regclass('app.merk_gebruiker') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.merk_gebruiker TO mijnruimte_system;
    END IF;
    IF to_regclass('app.uitrol_beheer_sleutels') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.uitrol_beheer_sleutels TO mijnruimte_system;
    END IF;
    IF to_regclass('app.uitrol_release_wijzigingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.uitrol_release_wijzigingen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.verdeelde_opslag_knopen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.verdeelde_opslag_knopen, app.verdeelde_opslag_rotaties TO mijnruimte_system;
    END IF;
    IF to_regclass('app.klantrelatieboek') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.klantrelatieboek TO mijnruimte_system;
    END IF;
    IF to_regclass('app.eigen_domeinen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.eigen_domeinen,
        app.eigen_domein_routes,
        app.eigen_domein_sessie_kaartjes
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.eigen_domein_beleid') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.eigen_domein_beleid TO mijnruimte_system;
    END IF;
    IF to_regclass('app.eigen_domein_dns_koppeling') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.eigen_domein_dns_koppeling,
        app.eigen_domein_dns_momentopnamen
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.eigen_domein_mail_profiel') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.eigen_domein_mail_profiel,
        app.eigen_domein_mail_aliassen
      TO mijnruimte_system;
    END IF;
    IF to_regprocedure('app.eigen_domeinen_zet_bijgewerkt_op()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.eigen_domeinen_zet_bijgewerkt_op() TO mijnruimte_system;
    END IF;
    IF to_regprocedure('app.eigen_domeinen_meld_wijziging()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.eigen_domeinen_meld_wijziging() TO mijnruimte_system;
    END IF;
    IF to_regclass('app.github_account_profielen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.github_account_profielen,
        app.github_agenda_koppelingen,
        app.github_mail_koppelingen
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.ai_agent_instellingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.ai_agent_instellingen,
        app.ai_kennis_bronnen,
        app.ai_samenwerking_sessies,
        app.ai_samenwerking_stappen,
        app.ai_automatisering_stromen,
        app.ai_automatisering_runs
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.ecosysteem_koppelingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.ecosysteem_koppelingen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.taken_federatie_spiegel') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.taken_federatie_spiegel TO mijnruimte_system;
    END IF;
    IF to_regclass('app.huis_mqtt_koppelingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.huis_mqtt_koppelingen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.zoek_vectoren') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_vectoren TO mijnruimte_system;
    END IF;
    IF to_regclass('app.ecosysteem_gebeurtenissen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.ecosysteem_gebeurtenissen,
        app.api_webhooks,
        app.mcp_klant_oauth_sessies,
        app.api_idempotentie
      TO mijnruimte_system;
    END IF;
    -- 0367 (KLIMOPECO-001): uitgebreide werkstromen en runs voor de achtergrond-abonnee.
    IF to_regclass('app.ai_automatisering_stromen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.ai_automatisering_stromen,
        app.ai_automatisering_runs
      TO mijnruimte_system;
    END IF;
    -- 0368 (AANMELD-001): profiellevenscyclus en gehashte verwantschapssignalen.
    IF to_regclass('app.profiel_levenscyclus') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.profiel_levenscyclus,
        app.profiel_signalen
      TO mijnruimte_system;
    END IF;
    -- 0370..0373 (SITEBOUWER-001..004): SiteBouwer-tabellen ook voor de systeemrol (publieke weergave /s/:slug, vitrine en formulierinzendingen).
    IF to_regclass('app.sitebouwer_sites') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_sites,
        app.sitebouwer_paginas,
        app.sitebouwer_revisies
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_cms_collecties') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_cms_collecties,
        app.sitebouwer_cms_items,
        app.sitebouwer_formulieren,
        app.sitebouwer_inzendingen
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_redirects') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_redirects,
        app.sitebouwer_domein_koppelingen
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_media') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_media TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_host_ontwerpen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.sitebouwer_host_ontwerpen,
        app.sitebouwer_host_revisies
      TO mijnruimte_system;
    END IF;
    -- 0375 (AFSPRAAK-001): publieke boekingspagina /afspraak/:slug en tweerichtingskoppeling ook via de systeemrol.
    IF to_regclass('app.afspraak_profielen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.afspraak_profielen,
        app.afspraak_boekingen
      TO mijnruimte_system;
    END IF;
    -- 0376 (FACTUUR-001): eenvoudige facturen en AI-transparantie in Post.
    IF to_regclass('app.crm_eenvoudige_facturen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.crm_eenvoudige_facturen,
        app.mail_ai_verwerkingen
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_hulpvragen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_hulpvragen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_aanbod_items') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_aanbod_items TO mijnruimte_system;
    END IF;
    -- 0384 (SITEBOUWER-008): SiteBouwer vNext-tabellen ook voor de systeemrol (publieke blog, reacties, automatiseringen en privacyvriendelijke tellingen).
    IF to_regclass('app.sitebouwer_blog_berichten') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_blog_berichten TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_blog_reacties') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_blog_reacties TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_automatiseringen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatiseringen TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_automatisering_runs') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatisering_runs TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_bezoeken_statistiek') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_bezoeken_statistiek TO mijnruimte_system;
    END IF;
    IF to_regclass('app.sitebouwer_automatisering_wachtrij') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatisering_wachtrij TO mijnruimte_system;
    END IF;
    -- 0386 (TELEGRAM-010): Телеграм-центр (вебхуки та розклад працюють через mijnruimte_system і користувача під FORCE RLS).
    IF to_regclass('app.tg_centrum_bots') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.tg_centrum_bots,
        app.tg_centrum_kanalen,
        app.tg_centrum_items,
        app.tg_centrum_updates
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.tg_centrum_updates_id_seq') IS NOT NULL THEN
      GRANT USAGE, SELECT ON SEQUENCE app.tg_centrum_updates_id_seq TO mijnruimte_system;
    END IF;
    IF to_regclass('app.kluis_notities') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.kluis_notities, app.kluis_conflicten TO mijnruimte_system;
    END IF;
    IF to_regclass('app.uitrol_opmerkingen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.uitrol_opmerkingen,
        app.uitrol_opmerking_versies,
        app.uitrol_opmerking_reacties,
        app.uitrol_opmerking_gelezen,
        app.uitrol_discussie_instellingen
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.uitrol_verkennen_artefacten') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON app.uitrol_verkennen_artefacten TO mijnruimte_system;
    END IF;
    IF to_regclass('app.email_aanmeld_codes') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.email_bezorging_profielen,
        app.email_aanmeld_codes,
        app.email_wachtrij,
        app.email_code_blokkades,
        app.kritieke_wijziging_verzoeken
      TO mijnruimte_system;
    END IF;
    IF to_regclass('app.email_kanaal_bestuur') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.email_kanaal_bestuur,
        app.email_dkim_sleutels,
        app.email_registratie_blokkades
      TO mijnruimte_system;
    END IF;
    -- 0389 (MAILGROEP-001): єдина багатопровайдерна пошта, дерева груп, збережені метадані відключених каналів і групові розсилки.
    IF to_regclass('app.mail_groepen') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.mail_groepen,
        app.mail_berichten_index,
        app.mail_groepsverzendingen,
        app.mail_groepsverzending_ontvangers
      TO mijnruimte_system;
    END IF;
    -- 0394 (CONNECT-001): Connect для родини — повний доступ системної ролі.
    IF to_regclass('app.connect_quota_pools') IS NOT NULL THEN
      GRANT SELECT, INSERT, UPDATE, DELETE ON
        app.connect_risicos_en_poorten,
        app.connect_actieven,
        app.connect_incidenten,
        app.connect_familie_leden,
        app.connect_toegangen,
        app.connect_knooppunt_pauzes,
        app.connect_quota_pools,
        app.connect_allocaties,
        app.connect_knooppunt_leases,
        app.connect_gebruik_intervallen
      TO mijnruimte_system;
    END IF;
    IF to_regprocedure('app.connect_familie_leden_bewaak_update()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.connect_familie_leden_bewaak_update() TO mijnruimte_system;
    END IF;
    IF to_regprocedure('app.connect_quota_pools_bewaak_update()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.connect_quota_pools_bewaak_update() TO mijnruimte_system;
    END IF;
    IF to_regprocedure('app.connect_actieven_bewaak_update()') IS NOT NULL THEN
      GRANT EXECUTE ON FUNCTION app.connect_actieven_bewaak_update() TO mijnruimte_system;
    END IF;
    IF to_regclass('app.schema_migrations') IS NOT NULL THEN
      REVOKE INSERT, UPDATE, DELETE ON app.schema_migrations FROM mijnruimte_system;
    END IF;
    -- De RLS-stand en de allowlist wijzigt alleen het rollenscript (postgres/migrator), nooit de app zelf.
    IF to_regclass('app.rls_instellingen') IS NOT NULL THEN REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.rls_instellingen, app.rls_gedeelde_tabellen FROM mijnruimte_system; END IF;
    -- 0033: ook de systeemrol (dus de site) kan RLS-groepen niet schakelen; alleen lezen voor het overzicht.
    IF to_regclass('app.rls_groepen') IS NOT NULL THEN REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.rls_groepen FROM mijnruimte_system; GRANT SELECT ON app.rls_groepen TO mijnruimte_system; END IF;
    -- 0066: de site zet de globale RLS-stand alleen via deze functie (eigenaar + techprofiel + passkey, backend/beveiliging-schakelaars.ts).
    -- Veilig: de systeemrol heeft BYPASSRLS; de stand beperkt alleen mijnruimte_app. rls_instellingen zelf blijft alleen-lezen.
    IF to_regprocedure('app.rls_afdwingen_zetten(text)') IS NOT NULL THEN GRANT EXECUTE ON FUNCTION app.rls_afdwingen_zetten(text) TO mijnruimte_system; END IF;
    IF to_regclass('app.audit') IS NOT NULL THEN
      REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.audit FROM mijnruimte_system;
      IF to_regclass('app.audit_kop') IS NOT NULL THEN REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.audit_kop FROM mijnruimte_system; END IF;
      -- Wie audit mag verwijderen, bepaalt alleen postgres/de migrator (db-rollen-instellen.sh audit-beheerder).
      IF to_regclass('app.audit_beheerders') IS NOT NULL THEN REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.audit_beheerders FROM mijnruimte_system; END IF;
      GRANT EXECUTE ON FUNCTION app.audit_toevoegen(text, text, text, text, text, jsonb, text, text, text) TO mijnruimte_system;
      GRANT EXECUTE ON FUNCTION app.audit_verwijderen(text, text, timestamptz, text) TO mijnruimte_system;
    END IF;
  END IF;
END
$rechten$;

-- Audit-fix 10: hoogstens één eigenaar-account (role 'owner') — ook bij twee gelijktijdige eerste aanmeldingen.
-- Staat hier (niet in een genummerde migratie) zodat hij alsnog wordt aangemaakt zodra een dubbele (verouderde)
-- eigenaar is opgeschoond: de app degradeert die bij het opstarten en bij aanmelden; de volgende migratierun
-- (of db-rollen-instellen.sh instellen) maakt de index dan aan.
DO $een_eigenaar$
BEGIN
  IF to_regclass('app.records_een_eigenaar') IS NULL AND to_regclass('app.records') IS NOT NULL THEN
    IF (SELECT count(*) FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner') <= 1 THEN
      CREATE UNIQUE INDEX records_een_eigenaar ON app.records ((tbl)) WHERE tbl = 'users' AND data->>'role' = 'owner';
    ELSE
      RAISE WARNING 'meer dan één eigenaar-account: unieke index records_een_eigenaar nog niet aangemaakt (zie deploy/RUNBOOK-AUDIT-FIXES.md)';
    END IF;
  END IF;
END
$een_eigenaar$;
