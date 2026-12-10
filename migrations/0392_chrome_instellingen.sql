-- PAI-BROWSER stap 6: instellingen van Chrome via de extensie (chrome.privacy, chrome.contentSettings).
-- Uitgebreid bestaand: app.ai_grants krijgt capability 'browser.chrome' (één instelling per grant in scope.instellingen; eigenaar,
-- termijn, knop «Stop» en journaal blijven die van ai_grants) en app.agent_commands de types 'browser.chrome_lezen' en
-- 'browser.chrome_instelling'. Geen nieuwe tabel.
-- Capability-lijst = 0391 + 'browser.chrome' (0391 bevat al de rechten van de achterkant uit 0381).
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_capability_check;
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_capability_check CHECK (capability IN (
  'browser.read', 'browser.navigate', 'browser.interact', 'browser.screenshot', 'browser.console', 'browser.debug', 'browser.script',
  'machine.read', 'machine.write', 'machine.exec', 'machine.docker',
  'mail.read', 'mail.draft', 'mail.send', 'calendar.read', 'calendar.write', 'ai.extern',
  'llm.run', 'browser.chrome'));

-- Een grant 'browser.chrome' draagt precies één instelling.
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_chrome_een_instelling;
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_chrome_een_instelling CHECK (
  capability <> 'browser.chrome'
  OR (jsonb_typeof(scope -> 'instellingen') = 'array' AND jsonb_array_length(scope -> 'instellingen') = 1));

-- Opdrachttypes: de lijst van 0391 + 'browser.chrome_lezen', 'browser.chrome_instelling'.
ALTER TABLE app.agent_commands DROP CONSTRAINT IF EXISTS agent_commands_type_check;
ALTER TABLE app.agent_commands ADD CONSTRAINT agent_commands_type_check
  CHECK (type IN (
                  'fs.read', 'fs.list', 'fs.stat', 'fs.search', 'fs.write', 'exec', 'sys.info', 'docker.ps',
                  'docker.manage', 'sys.metrics', 'browser.snapshot', 'browser.navigate', 'browser.invoke',
                  'browser.click', 'browser.type', 'browser.diagnostics', 'browser.screenshot', 'browser.tabs',
                  'browser.history', 'browser.scroll', 'browser.wait', 'browser.select', 'browser.key',
                  'browser.deep_diagnostics', 'browser.console', 'browser.network', 'browser.hover',
                  'browser.fill_form', 'browser.pages', 'browser.self_test', 'browser.audit', 'browser.script', 'browser.lokale_ai',
                  'browser.chrome_lezen', 'browser.chrome_instelling',
                  'apps.deploy', 'apps.status', 'apps.list',
                  'apps.logs', 'apps.versions', 'apps.rollback', 'apps.control', 'apps.route', 'apps.secret.list',
                  'apps.secret.set', 'apps.secret.delete',
                  'llm.models', 'llm.chat'));
