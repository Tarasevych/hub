-- 0366 — Повний доступ (MCP v2, OAuth 2.1 PKCE, /api/v1 запис), шина подій та вебвиклики (TOEGANG-BUS-001, 07.12.2026).
-- 0366 — Volledige toegang (MCP v2, OAuth 2.1 PKCE, /api/v1 schrijven), gebeurtenissenbus en webhooks (TOEGANG-BUS-001, 07.12.2026).

-- 1) Прапорці за замовчуванням вимкнені (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  (
    'mcp-v2-volledig-ecosysteem-v1',
    'Повний набір інструментів екосистеми в MCP v2 (нотатки, задачі, CRM, некритичний дім, пошук, пам''ять, звірка, зв''язки). | Volledige ecosysteemset in MCP v2 (notities, taken, CRM, niet-kritiek huis, zoeken, geheugen, afstemming, koppelingen).',
    false,
    false
  ),
  (
    'mcp-klant-oauth-v1',
    'OAuth 2.1 + PKCE (S256) для зовнішніх MCP-серверів із шифрованим зберіганням токенів у сховищі власника. | OAuth 2.1 + PKCE (S256) voor externe MCP-servers met versleutelde tokenopslag in de eigenaarskluis.',
    false,
    false
  ),
  (
    'api-v1-schrijf-en-webhooks-v1',
    'Розширені права читання й ідемпотентного запису /api/v1, транзакційна шина подій та вхідні/вихідні HMAC-вебвиклики. | Uitgebreide lees- en idempotente schrijfrechten in /api/v1, transactionele gebeurtenissenbus en inkomende/uitgaande HMAC-webhooks.',
    false,
    false
  )
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Транзакційна шина подій екосистеми (outbox у межах user_id + ruimte).
CREATE TABLE IF NOT EXISTS app.ecosysteem_gebeurtenissen (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  gebeurtenis_soort     text        NOT NULL CHECK (gebeurtenis_soort <> '' AND char_length(gebeurtenis_soort) <= 120),
  bron_dienst           text        NOT NULL CHECK (bron_dienst <> '' AND char_length(bron_dienst) <= 40),
  bron_uri              text        NOT NULL DEFAULT '' CHECK (char_length(bron_uri) <= 320),
  payload               jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  idempotentie_sleutel  text        CHECK (idempotentie_sleutel IS NULL OR (idempotentie_sleutel <> '' AND char_length(idempotentie_sleutel) <= 200)),
  keten_id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  diepte                integer     NOT NULL DEFAULT 0 CHECK (diepte BETWEEN 0 AND 5),
  status                text        NOT NULL DEFAULT 'nieuw' CHECK (status IN ('nieuw', 'bezig', 'afgeleverd', 'mislukt', 'dood')),
  pogingen              integer     NOT NULL DEFAULT 0 CHECK (pogingen >= 0),
  volgende_poging_op    timestamptz NOT NULL DEFAULT now(),
  laatste_fout          text        NOT NULL DEFAULT '' CHECK (char_length(laatste_fout) <= 240),
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  verwerkt_op           timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS ecosysteem_gebeurtenissen_idemp_idx
  ON app.ecosysteem_gebeurtenissen (user_id, ruimte, idempotentie_sleutel)
  WHERE idempotentie_sleutel IS NOT NULL;

CREATE INDEX IF NOT EXISTS ecosysteem_gebeurtenissen_wachtrij_idx
  ON app.ecosysteem_gebeurtenissen (status, volgende_poging_op, aangemaakt_op);

CREATE INDEX IF NOT EXISTS ecosysteem_gebeurtenissen_lade_idx
  ON app.ecosysteem_gebeurtenissen (user_id, ruimte, aangemaakt_op DESC);

REVOKE ALL ON TABLE app.ecosysteem_gebeurtenissen FROM PUBLIC;
ALTER TABLE app.ecosysteem_gebeurtenissen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ecosysteem_gebeurtenissen FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ecosysteem_gebeurtenissen_eigen ON app.ecosysteem_gebeurtenissen;
CREATE POLICY ecosysteem_gebeurtenissen_eigen ON app.ecosysteem_gebeurtenissen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

-- 3) Реєстр вхідних і вихідних HMAC-вебвикликів.
CREATE TABLE IF NOT EXISTS app.api_webhooks (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        text        NOT NULL CHECK (user_id <> ''),
  ruimte         text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  richting       text        NOT NULL CHECK (richting IN ('in', 'uit')),
  naam           text        NOT NULL CHECK (naam <> '' AND char_length(naam) <= 120),
  doel_url       text        NOT NULL DEFAULT '' CHECK (char_length(doel_url) <= 2000),
  gebeurtenissen text[]      NOT NULL DEFAULT ARRAY[]::text[],
  geheim_envelop text        NOT NULL CHECK (geheim_envelop <> '' AND char_length(geheim_envelop) <= 2000),
  actief         boolean     NOT NULL DEFAULT true,
  aangemaakt_op  timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS api_webhooks_lade_idx
  ON app.api_webhooks (user_id, ruimte, richting, actief);

REVOKE ALL ON TABLE app.api_webhooks FROM PUBLIC;
ALTER TABLE app.api_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.api_webhooks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_webhooks_eigen ON app.api_webhooks;
CREATE POLICY api_webhooks_eigen ON app.api_webhooks
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

-- 4) Сеанси OAuth 2.1 + PKCE (S256) зовнішнього MCP-клієнта.
CREATE TABLE IF NOT EXISTS app.mcp_klant_oauth_sessies (
  state                 text        PRIMARY KEY CHECK (state <> '' AND char_length(state) <= 200),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  verbinding_id         text        NOT NULL DEFAULT '',
  code_verifier_envelop text        NOT NULL CHECK (code_verifier_envelop <> ''),
  code_challenge        text        NOT NULL CHECK (code_challenge <> ''),
  client_id             text        NOT NULL CHECK (client_id <> ''),
  redirect_uri          text        NOT NULL CHECK (redirect_uri ~ '^https://' AND char_length(redirect_uri) <= 2000),
  token_url             text        NOT NULL DEFAULT '',
  revocation_url        text        NOT NULL DEFAULT '',
  resource_uri          text        NOT NULL DEFAULT '',
  scopes                text[]      NOT NULL DEFAULT ARRAY[]::text[],
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  verloopt_op           timestamptz NOT NULL,
  verbruikt_op          timestamptz
);

CREATE INDEX IF NOT EXISTS mcp_klant_oauth_sessies_lade_idx
  ON app.mcp_klant_oauth_sessies (user_id, ruimte, verloopt_op);

REVOKE ALL ON TABLE app.mcp_klant_oauth_sessies FROM PUBLIC;
ALTER TABLE app.mcp_klant_oauth_sessies ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.mcp_klant_oauth_sessies FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mcp_klant_oauth_sessies_eigen ON app.mcp_klant_oauth_sessies;
CREATE POLICY mcp_klant_oauth_sessies_eigen ON app.mcp_klant_oauth_sessies
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

-- 5) Ідемпотентність запису для /api/v1.
CREATE TABLE IF NOT EXISTS app.api_idempotentie (
  idempotency_key text        NOT NULL CHECK (idempotency_key <> '' AND char_length(idempotency_key) <= 200),
  user_id         text        NOT NULL CHECK (user_id <> ''),
  ruimte          text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  route           text        NOT NULL CHECK (route <> '' AND char_length(route) <= 200),
  request_sha256  text        NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  status_code     integer     NOT NULL CHECK (status_code BETWEEN 100 AND 599),
  response_json   jsonb       NOT NULL DEFAULT '{}'::jsonb,
  aangemaakt_op   timestamptz NOT NULL DEFAULT now(),
  verloopt_op     timestamptz NOT NULL,
  PRIMARY KEY (user_id, ruimte, route, idempotency_key)
);

CREATE INDEX IF NOT EXISTS api_idempotentie_verloop_idx
  ON app.api_idempotentie (verloopt_op);

REVOKE ALL ON TABLE app.api_idempotentie FROM PUBLIC;
ALTER TABLE app.api_idempotentie ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.api_idempotentie FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_idempotentie_eigen ON app.api_idempotentie;
CREATE POLICY api_idempotentie_eigen ON app.api_idempotentie
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.ecosysteem_gebeurtenissen,
      app.api_webhooks,
      app.mcp_klant_oauth_sessies,
      app.api_idempotentie
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.ecosysteem_gebeurtenissen,
      app.api_webhooks,
      app.mcp_klant_oauth_sessies,
      app.api_idempotentie
    TO mijnruimte_system;
  END IF;
END $r$;
