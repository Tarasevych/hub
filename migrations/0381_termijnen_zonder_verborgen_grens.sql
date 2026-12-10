-- 0381 TERMIJN-001 (10.12.2026, besluit van de eigenaar t525u / t527u / t528u): «Завжди» = echt zonder einde, overal.
--
-- WAT ER WAS (verborgen grenzen):
--   • app.ai_grants: expires_at NOT NULL, CHECK ai_grants_max_duur (≤ 90 dagen) — «altijd» kreeg in de code stil 30 dagen
--     (GRANT_LIMITS.alwaysDefaultDays) en hoogstens 90 dagen, terwijl het scherm «Завжди» zei.
--   • app.mcp_oauth_tokens: access_expires_at / refresh_expires_at NOT NULL — de duur «altijd» werd «nu + 100 jaar» (NOOIT_SEC).
-- WAT ER NU IS:
--   • ai_grants.termijn ('1d','7d','30d','90d','altijd'; NULL = rij van vóór deze migratie, met minuten gekozen).
--     expires_at NULL ⇔ termijn 'altijd'. Eindige termijnen blijven ≤ 90 dagen (de grootste keuze is 90 dagen).
--   • mcp_oauth_tokens: beide eindes NULL mogen alleen bij duur 'altijd'; bestaande «altijd»-tokens krijgen NULL (geen 100 jaar meer).
--   • ai_grants.capability kent de mogelijkheden van de agent «ПАІ» (platform 'proactief'): mail.read, mail.draft, mail.send,
--     calendar.read, calendar.write, ai.extern.
-- Stoppen blijft zoals het was: intrekken (revoked_at) en «Стоп» (blockUser) werken ook op rijen zonder einde.
-- Idempotent. Terugdraaien: rijen met expires_at NULL eerst intrekken/een einde geven, dan de oude CHECK's terugzetten.

ALTER TABLE app.ai_grants ADD COLUMN IF NOT EXISTS termijn text;
ALTER TABLE app.ai_grants ALTER COLUMN expires_at DROP NOT NULL;
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_vervalt_later;
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_max_duur;
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_termijn_id;
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_einde_past_bij_termijn;
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_vervalt_later CHECK (expires_at IS NULL OR expires_at > granted_at);
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_max_duur CHECK (expires_at IS NULL OR expires_at <= granted_at + interval '90 days');
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_termijn_id CHECK (termijn IS NULL OR termijn IN ('1d', '7d', '30d', '90d', 'altijd'));
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_einde_past_bij_termijn CHECK ((expires_at IS NULL) = (termijn IS NOT DISTINCT FROM 'altijd'));
ALTER TABLE app.ai_grants DROP CONSTRAINT IF EXISTS ai_grants_capability_check;
ALTER TABLE app.ai_grants ADD CONSTRAINT ai_grants_capability_check CHECK (capability IN (
  'browser.read', 'browser.navigate', 'browser.interact', 'browser.screenshot', 'browser.console', 'browser.debug', 'browser.script',
  'machine.read', 'machine.write', 'machine.exec', 'machine.docker',
  'mail.read', 'mail.draft', 'mail.send', 'calendar.read', 'calendar.write', 'ai.extern'));

DO $$ BEGIN
  IF to_regclass('app.mcp_oauth_tokens') IS NOT NULL THEN
    ALTER TABLE app.mcp_oauth_tokens ALTER COLUMN access_expires_at DROP NOT NULL;
    ALTER TABLE app.mcp_oauth_tokens ALTER COLUMN refresh_expires_at DROP NOT NULL;
    UPDATE app.mcp_oauth_tokens SET access_expires_at = NULL, refresh_expires_at = NULL WHERE duur = 'altijd' AND revoked_at IS NULL;
    ALTER TABLE app.mcp_oauth_tokens DROP CONSTRAINT IF EXISTS mcp_oauth_tokens_zonder_einde_alleen_altijd;
    ALTER TABLE app.mcp_oauth_tokens ADD CONSTRAINT mcp_oauth_tokens_zonder_einde_alleen_altijd
      CHECK ((access_expires_at IS NOT NULL AND refresh_expires_at IS NOT NULL) OR duur = 'altijd');
  END IF;
END $$;

-- Agenttokens (WebSocket-agents): het token volgt voortaan de langste toestemming (backend/ai-toestemmingen.ts addGrants);
-- bij «Завжди» is het einde NULL. Zonder toestemming blijft de vaste 30 dagen van het koppelen gelden.
ALTER TABLE app.agents ALTER COLUMN token_expires_at DROP NOT NULL;

-- Agenttokens tvh_ («Підключити вручну»): de mens kiest de termijn; «Завжди» = expires_at NULL (backend/mcp-console.ts tokenMinuten).
DO $$ BEGIN
  IF to_regclass('app.mcp_console_tokens') IS NOT NULL THEN
    ALTER TABLE app.mcp_console_tokens ALTER COLUMN expires_at DROP NOT NULL;
  END IF;
END $$;

-- ПАІ (0380): ook de termijn 90 dagen (shared/proactief/model.ts TERMIJNEN = SITE_TERMIJNEN).
DO $$
DECLARE c text;
BEGIN
  IF to_regclass('app.proactief_toestemming') IS NOT NULL THEN
    FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'app.proactief_toestemming'::regclass AND contype = 'c'
               AND pg_get_constraintdef(oid) LIKE '%termijn = ANY%' AND pg_get_constraintdef(oid) NOT LIKE '%verloopt_op%' LOOP
      EXECUTE format('ALTER TABLE app.proactief_toestemming DROP CONSTRAINT %I', c);
    END LOOP;
    ALTER TABLE app.proactief_toestemming ADD CONSTRAINT proactief_toestemming_termijn_id CHECK (termijn IN ('1d', '7d', '30d', '90d', 'altijd'));
  END IF;
END $$;
