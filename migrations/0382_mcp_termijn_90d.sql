-- MCP-verbindingen: «90 днів» erbij (besluit eigenaar 10.12.2026). Eén lijst overal: shared/termijnen.ts MCP_TERMIJNEN
-- (1u · 8u · 1d · 7d · 30d · 90d · altijd). Alleen de toegestane waarden van de kolom duur worden uitgebreid; niets verandert aan bestaande rijen.
DO $$
BEGIN
  IF to_regclass('app.mcp_oauth_auth') IS NOT NULL THEN
    ALTER TABLE app.mcp_oauth_auth DROP CONSTRAINT IF EXISTS mcp_oauth_auth_duur_id;
    ALTER TABLE app.mcp_oauth_auth ADD CONSTRAINT mcp_oauth_auth_duur_id CHECK (duur IS NULL OR duur IN ('1u', '8u', '1d', '7d', '30d', '90d', 'altijd'));
  END IF;
  IF to_regclass('app.mcp_oauth_tokens') IS NOT NULL THEN
    ALTER TABLE app.mcp_oauth_tokens DROP CONSTRAINT IF EXISTS mcp_oauth_tokens_duur_id;
    ALTER TABLE app.mcp_oauth_tokens ADD CONSTRAINT mcp_oauth_tokens_duur_id CHECK (duur IS NULL OR duur IN ('1u', '8u', '1d', '7d', '30d', '90d', 'altijd'));
  END IF;
END $$;
