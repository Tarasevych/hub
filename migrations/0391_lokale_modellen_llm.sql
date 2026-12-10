-- PAI-BROWSER stap 4: een lokaal taalmodel (Ollama) op het eigen apparaat, via de bestaande pc-agent.
-- Uitgebreid bestaand: app.ai_grants (capability 'llm.run') en app.agent_commands (types 'llm.models', 'llm.chat').
-- Geen nieuwe tabel: het recht, de termijn, de stopknop en het journaal blijven die van ai_grants.
--
-- Capability-lijst = unie van 0110 + 0381 (achterkant: mail.*, calendar.*, ai.extern) + 'llm.run',
-- zodat de volgorde van samenvoegen met de achterkant-tak niets breekt.
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_capability_check;
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_capability_check CHECK (capability IN (
  'browser.read', 'browser.navigate', 'browser.interact', 'browser.screenshot', 'browser.console', 'browser.debug', 'browser.script',
  'machine.read', 'machine.write', 'machine.exec', 'machine.docker',
  'mail.read', 'mail.draft', 'mail.send', 'calendar.read', 'calendar.write', 'ai.extern',
  'llm.run'));

-- Opdrachttypes: de lijst van 0287 + 'llm.models', 'llm.chat'.
ALTER TABLE app.agent_commands DROP CONSTRAINT IF EXISTS agent_commands_type_check;
ALTER TABLE app.agent_commands ADD CONSTRAINT agent_commands_type_check
  CHECK (type IN (
                  'fs.read', 'fs.list', 'fs.stat', 'fs.search', 'fs.write', 'exec', 'sys.info', 'docker.ps',
                  'docker.manage', 'sys.metrics', 'browser.snapshot', 'browser.navigate', 'browser.invoke',
                  'browser.click', 'browser.type', 'browser.diagnostics', 'browser.screenshot', 'browser.tabs',
                  'browser.history', 'browser.scroll', 'browser.wait', 'browser.select', 'browser.key',
                  'browser.deep_diagnostics', 'browser.console', 'browser.network', 'browser.hover',
                  'browser.fill_form', 'browser.pages', 'browser.self_test', 'browser.audit', 'browser.script', 'browser.lokale_ai',
                  'apps.deploy', 'apps.status', 'apps.list',
                  'apps.logs', 'apps.versions', 'apps.rollback', 'apps.control', 'apps.route', 'apps.secret.list',
                  'apps.secret.set', 'apps.secret.delete',
                  'llm.models', 'llm.chat'));
