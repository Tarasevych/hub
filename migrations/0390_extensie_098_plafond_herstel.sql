-- 0390 — EXT098-001 (25.12.2026): розширення оглядача 0.9.8 — відновлення строків політики до 366 днів / 527040 хв
-- та нові типи команд оглядача ('browser.tab_group', 'browser.action_log').
-- Browserextensie 0.9.8 — herstel van verouderde beleidsplafonds (30 dagen / 480 minuten uit 0073) naar 366 dagen / 527040 minuten
-- en toevoeging van de opdrachttypes 'browser.tab_group' en 'browser.action_log' aan app.agent_commands.
--
-- Waarom / Чому:
--   1) Rijen in app.extensie_beleid die vóór 0110/EXTUI-001 werden aangemaakt (zoals het eigenaarsaccount) hielden de oude
--      standaardwaarden prive_max_dagen = 30 en technisch_max_minuten = 480 (8 uur), waardoor elke gekozen termijn (1 maand,
--      1 jaar, zonder tijdslimiet) stil werd afgekapt op 8 uur. We herstellen deze oude plafonds voor de eigenaar en voor rijen
--      zonder handmatige beperkingsnotitie.
--   2) De nieuwe opdrachttypes 'browser.tab_group' (tabbladgroepen per agentkleur) en 'browser.action_log' (leesbaar actie- en
--      foutoverzicht van de extensie voor diagnose door AI-agenten en beheerder) moeten in agent_commands_type_check staan.
-- Idempotent: tweemaal uitvoeren geeft hetzelfde resultaat.

UPDATE app.extensie_beleid
   SET prive_max_dagen = CASE
         WHEN prive_max_dagen <= 30 THEN 366
         ELSE prive_max_dagen
       END,
       technisch_max_minuten = CASE
         WHEN technisch_max_minuten <= 480 THEN 527040
         ELSE technisch_max_minuten
       END
 WHERE (prive_max_dagen <= 30 OR technisch_max_minuten <= 480)
   AND (
     COALESCE(btrim(notitie), '') = ''
     OR EXISTS (
       SELECT 1
         FROM app.records r
        WHERE r.tbl = 'users'
          AND r.id = app.extensie_beleid.user_id
          AND r.data->>'role' = 'owner'
     )
   );

ALTER TABLE app.agent_commands DROP CONSTRAINT IF EXISTS agent_commands_type_check;
ALTER TABLE app.agent_commands ADD CONSTRAINT agent_commands_type_check
  CHECK (type IN (
                  'fs.read', 'fs.list', 'fs.stat', 'fs.search', 'fs.write', 'exec', 'sys.info', 'docker.ps',
                  'docker.manage', 'sys.metrics', 'browser.snapshot', 'browser.navigate', 'browser.invoke',
                  'browser.click', 'browser.type', 'browser.diagnostics', 'browser.screenshot', 'browser.tabs',
                  'browser.history', 'browser.scroll', 'browser.wait', 'browser.select', 'browser.key',
                  'browser.deep_diagnostics', 'browser.console', 'browser.network', 'browser.hover',
                  'browser.fill_form', 'browser.pages', 'browser.self_test', 'browser.audit', 'browser.script',
                  'browser.lokale_ai', 'browser.tab_group', 'browser.action_log',
                  'apps.deploy', 'apps.status', 'apps.list',
                  'apps.logs', 'apps.versions', 'apps.rollback', 'apps.control', 'apps.route', 'apps.secret.list',
                  'apps.secret.set', 'apps.secret.delete'));
