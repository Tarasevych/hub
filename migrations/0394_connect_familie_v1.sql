-- 0394 — Пілот «Connect для родини» (P0–P1, CONNECT-001, 30.12.2026):
--   1. Типово вимкнений прапорець connect-familie-v1 (aan = false, standaard = false).
--   2. Розширення CHECK doel_dienst у app.eigen_domein_routes для окремої служби 'connect' (connect.<domein>).
--   3. Адитивні таблиці Connect під примусовим рядковим захистом (ENABLE + FORCE ROW LEVEL SECURITY):
--      ворота й ризики пілоту (T18, T20, T48), фізичні активи Edge Box (T23), інциденти й простої (T29),
--      родинні ролі та згоди з 0 % комісії платформи (T03, T36, T58, T62), поіменні транспортні доступи пристроїв
--      без відкритих секретів (T05, T15, T62), локальні паузи вузла (T04, T08, T14), спільні пули квот і бронювання
--      під SELECT ... FOR UPDATE (T02, T49), строкові частки вузлів (T63) та ідемпотентні інтервали трафіку (T13, T16).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage, gebruikers)
VALUES (
  'connect-familie-v1',
  'Окрема служба Connect для родини (connect.tarasevych.com): незалежний вебвхід, поіменні пристрої, спільна квота та локальна пауза вузла.',
  false,
  false,
  0,
  '{}'::text[]
)
ON CONFLICT (sleutel) DO NOTHING;

-- Додати 'connect' до переліку дозволених цільових служб власних доменів (режими А, Б, В з міграції 0344).
ALTER TABLE app.eigen_domein_routes DROP CONSTRAINT IF EXISTS eigen_domein_routes_doel_dienst_check;
ALTER TABLE app.eigen_domein_routes ADD CONSTRAINT eigen_domein_routes_doel_dienst_check CHECK (
  doel_dienst IN (
    'hub', 'identity', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'connect',
    'api', 'admin', 'mcp', 'gedeeld_map', 'vitrine'
  )
);

-- 1. Ворота зупинки пілоту, реєстр критичних ризиків та життєвий цикл шаблонів (T18, T20, T48, T50).
CREATE TABLE IF NOT EXISTS app.connect_risicos_en_poorten (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  soort text NOT NULL CHECK (soort IN ('herstel_poort', 'risico', 'sjabloon')),
  code text NOT NULL CHECK (length(code) BETWEEN 2 AND 80 AND code ~ '^[a-z0-9][a-z0-9._:-]*$'),
  titel text NOT NULL CHECK (length(titel) BETWEEN 2 AND 240),
  verantwoordelijke text NOT NULL DEFAULT '' CHECK (length(verantwoordelijke) <= 160),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'gesloten', 'actief', 'uitgeschakeld')),
  limiet_tekst text NOT NULL DEFAULT '' CHECK (length(limiet_tekst) <= 300),
  bewijs_pad text NOT NULL DEFAULT '' CHECK (length(bewijs_pad) <= 400),
  gegevens jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(gegevens) = 'object' AND pg_column_size(gegevens) <= 16384),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, soort, code)
);

CREATE INDEX IF NOT EXISTS connect_risicos_en_poorten_user_idx
  ON app.connect_risicos_en_poorten (user_id, ruimte, soort, status);

-- 2. Реєстр фізичних активів Edge Box із розмежуванням власника обладнання, господаря місця, платника й оператора (T23).
CREATE TABLE IF NOT EXISTS app.connect_actieven (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  naam text NOT NULL CHECK (length(naam) BETWEEN 2 AND 160),
  serie_code text NOT NULL CHECK (length(serie_code) BETWEEN 2 AND 80),
  eigenaar_user_id text NOT NULL,
  gastheer_user_id text,
  betaler_user_id text,
  operator_user_id text,
  status text NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'gepauzeerd', 'verloren', 'ingetrokken')),
  verlies_gemeld_op timestamptz,
  verlies_reden text NOT NULL DEFAULT '' CHECK (length(verlies_reden) <= 400),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id = eigenaar_user_id),
  UNIQUE (user_id, ruimte, serie_code)
);

CREATE INDEX IF NOT EXISTS connect_actieven_rollen_idx
  ON app.connect_actieven (user_id, gastheer_user_id, betaler_user_id, operator_user_id);

-- 3. Журнал інцидентів активів та окремих інтервалів простою служб (1 втрата активу → N простоїв служб без подвійного обліку, T29).
CREATE TABLE IF NOT EXISTS app.connect_incidenten (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  actief_id uuid NOT NULL REFERENCES app.connect_actieven(id) ON DELETE CASCADE,
  titel text NOT NULL CHECK (length(titel) BETWEEN 2 AND 240),
  actief_verlies boolean NOT NULL DEFAULT false,
  dienst_storingen jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(dienst_storingen) = 'array' AND pg_column_size(dienst_storingen) <= 16384),
  aangemaakt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS connect_incidenten_actief_idx
  ON app.connect_incidenten (user_id, actief_id, aangemaakt_op DESC);

-- 4. Родинні учасники, вузькі ролі, по-рольові згоди та безкоштовний статут 0 % комісії платформи (T03, T36, T58, T62).
CREATE TABLE IF NOT EXISTS app.connect_familie_leden (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  familie_eigenaar_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  rol text NOT NULL CHECK (rol IN ('eigenaar', 'familie', 'gastheer', 'sponsor', 'operator')),
  status text NOT NULL DEFAULT 'actief' CHECK (status IN ('uitgenodigd', 'actief', 'uitgetreden', 'ingetrokken')),
  uitnodiging_email text NOT NULL DEFAULT '' CHECK (length(uitnodiging_email) <= 254),
  uitnodiging_code_hash text CHECK (uitnodiging_code_hash IS NULL OR uitnodiging_code_hash ~ '^[0-9a-f]{64}$'),
  uitnodiging_verloopt_op timestamptz,
  toestemming_spiegel boolean NOT NULL DEFAULT false,
  toestemming_relais boolean NOT NULL DEFAULT false,
  toestemming_betaald boolean NOT NULL DEFAULT false,
  platform_vergoeding_bps integer NOT NULL DEFAULT 0 CHECK (platform_vergoeding_bps = 0),
  lijn_limiet_bytes bigint NOT NULL DEFAULT 0 CHECK (lijn_limiet_bytes >= 0),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (familie_eigenaar_id, user_id, rol)
);

CREATE INDEX IF NOT EXISTS connect_familie_leden_user_idx
  ON app.connect_familie_leden (user_id, status);

CREATE INDEX IF NOT EXISTS connect_familie_leden_eigenaar_idx
  ON app.connect_familie_leden (familie_eigenaar_id, status);

-- 5. Поіменні транспортні доступи пристроїв (Телефон А, Телефон Б) без відкритих секретів у базі (T05, T15, T48, T62).
CREATE TABLE IF NOT EXISTS app.connect_toegangen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  familie_eigenaar_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  apparaat_naam text NOT NULL CHECK (length(apparaat_naam) BETWEEN 1 AND 120),
  motor_soort text NOT NULL DEFAULT 'mtg-2.3.0' CHECK (length(motor_soort) BETWEEN 2 AND 40),
  geheim_hash text NOT NULL CHECK (geheim_hash ~ '^[0-9a-f]{64}$'),
  geheim_envelop text NOT NULL DEFAULT '' CHECK (length(geheim_envelop) <= 2048),
  slot_poort integer CHECK (slot_poort IS NULL OR (slot_poort BETWEEN 1024 AND 65535 AND slot_poort <> 8091)),
  metriek_poort integer CHECK (metriek_poort IS NULL OR (metriek_poort BETWEEN 1024 AND 65535 AND metriek_poort <> 8091)),
  status text NOT NULL DEFAULT 'wacht_op_bevestiging' CHECK (status IN ('wacht_op_bevestiging', 'actief', 'ingetrokken')),
  verloopt_op timestamptz,
  ingetrokken_op timestamptz,
  ingetrokken_reden text NOT NULL DEFAULT '' CHECK (length(ingetrokken_reden) <= 300),
  rotatie_volgnummer integer NOT NULL DEFAULT 1 CHECK (rotatie_volgnummer >= 1),
  sjabloon_code text NOT NULL DEFAULT '' CHECK (length(sjabloon_code) <= 80),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS connect_toegangen_user_idx
  ON app.connect_toegangen (user_id, familie_eigenaar_id, status);

-- 6. Локальні паузи домашнього вузла та пріоритет домашнього каналу з ідемпотентною синхронізацією після повернення API (T04, T08, T14).
CREATE TABLE IF NOT EXISTS app.connect_knooppunt_pauzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  familie_eigenaar_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  knooppunt_id text NOT NULL CHECK (length(knooppunt_id) BETWEEN 2 AND 80),
  gepauzeerd_op_utc timestamptz NOT NULL,
  hervat_op_utc timestamptz,
  reden text NOT NULL CHECK (length(reden) BETWEEN 1 AND 300),
  thuis_voorrang_actief boolean NOT NULL DEFAULT false,
  verloopt_op_utc timestamptz,
  bron_gebeurtenis_id text NOT NULL CHECK (length(bron_gebeurtenis_id) BETWEEN 2 AND 120),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (knooppunt_id, bron_gebeurtenis_id)
);

CREATE INDEX IF NOT EXISTS connect_knooppunt_pauzes_familie_idx
  ON app.connect_knooppunt_pauzes (familie_eigenaar_id, gepauzeerd_op_utc DESC);

-- 7. Спільні родинні пули квот трафіку, повністю незалежні від файлової квоти Cloud vNext (T02, T49).
CREATE TABLE IF NOT EXISTS app.connect_quota_pools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  periode_sleutel text NOT NULL CHECK (length(periode_sleutel) BETWEEN 4 AND 40),
  periode_start timestamptz NOT NULL,
  periode_eind timestamptz NOT NULL,
  limiet_bytes bigint NOT NULL CHECK (limiet_bytes >= 0),
  gereserveerd_bytes bigint NOT NULL DEFAULT 0 CHECK (gereserveerd_bytes >= 0),
  verbruikt_bytes bigint NOT NULL DEFAULT 0 CHECK (verbruikt_bytes >= 0),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CHECK (gereserveerd_bytes <= limiet_bytes),
  CHECK (periode_eind > periode_start),
  UNIQUE (user_id, ruimte, periode_sleutel)
);

-- 8. Атомарні бронювання частки квоти з ключем повторостійкості під SELECT ... FOR UPDATE (T49).
CREATE TABLE IF NOT EXISTS app.connect_allocaties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL REFERENCES app.connect_quota_pools(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  idempotency_sleutel text NOT NULL CHECK (length(idempotency_sleutel) BETWEEN 4 AND 120),
  bytes bigint NOT NULL CHECK (bytes > 0),
  knooppunt_id text NOT NULL DEFAULT '' CHECK (length(knooppunt_id) <= 80),
  status text NOT NULL DEFAULT 'bevestigd' CHECK (status IN ('bevestigd', 'vrijgegeven')),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pool_id, idempotency_sleutel)
);

CREATE INDEX IF NOT EXISTS connect_allocaties_user_idx
  ON app.connect_allocaties (user_id, pool_id, aangemaakt_op DESC);

-- 9. Строкові локальні частки вузлів (leases) для роботи під час розриву мережі без перевитрати пулу (T63).
CREATE TABLE IF NOT EXISTS app.connect_knooppunt_leases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL REFERENCES app.connect_quota_pools(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  knooppunt_id text NOT NULL CHECK (length(knooppunt_id) BETWEEN 2 AND 80),
  lease_sleutel text NOT NULL CHECK (length(lease_sleutel) BETWEEN 4 AND 120),
  lease_bytes bigint NOT NULL CHECK (lease_bytes > 0),
  verbruikt_bytes bigint NOT NULL DEFAULT 0 CHECK (verbruikt_bytes >= 0 AND verbruikt_bytes <= lease_bytes),
  status text NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'bevroren', 'afgestemd')),
  verloopt_op timestamptz NOT NULL,
  afgestemd_op timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pool_id, lease_sleutel)
);

CREATE INDEX IF NOT EXISTS connect_knooppunt_leases_pool_idx
  ON app.connect_knooppunt_leases (pool_id, knooppunt_id, status);

-- 10. Ідемпотентні інтервали споживання трафіку за (knooppunt_id, boot_id, volgnummer) зі стійкістю до скидання лічильника в 0 (T13, T16).
CREATE TABLE IF NOT EXISTS app.connect_gebruik_intervallen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL REFERENCES app.connect_quota_pools(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  knooppunt_id text NOT NULL CHECK (length(knooppunt_id) BETWEEN 2 AND 80),
  boot_id text NOT NULL CHECK (length(boot_id) BETWEEN 2 AND 80),
  volgnummer bigint NOT NULL CHECK (volgnummer >= 0),
  rx_bytes bigint NOT NULL CHECK (rx_bytes >= 0),
  tx_bytes bigint NOT NULL CHECK (tx_bytes >= 0),
  klant_bytes bigint NOT NULL DEFAULT 0 CHECK (klant_bytes >= 0),
  regio_code text NOT NULL DEFAULT 'ONBEKEND' CHECK (length(regio_code) BETWEEN 2 AND 32),
  periode_start timestamptz NOT NULL,
  periode_eind timestamptz NOT NULL,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  CHECK (periode_eind >= periode_start),
  UNIQUE (knooppunt_id, boot_id, volgnummer)
);

CREATE INDEX IF NOT EXISTS connect_gebruik_intervallen_pool_idx
  ON app.connect_gebruik_intervallen (pool_id, periode_start DESC);

-- Примусова ізоляція рядків (FORCE ROW LEVEL SECURITY) для всіх 10 таблиць Connect (T15, T69*).
ALTER TABLE app.connect_risicos_en_poorten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_risicos_en_poorten FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_risicos_en_poorten_isolatie ON app.connect_risicos_en_poorten;
CREATE POLICY connect_risicos_en_poorten_isolatie ON app.connect_risicos_en_poorten
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    )
  );

ALTER TABLE app.connect_actieven ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_actieven FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_actieven_isolatie ON app.connect_actieven;
CREATE POLICY connect_actieven_isolatie ON app.connect_actieven
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, gastheer_user_id, betaler_user_id, operator_user_id)
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, gastheer_user_id)
    )
  );

ALTER TABLE app.connect_incidenten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_incidenten FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_incidenten_isolatie ON app.connect_incidenten;
CREATE POLICY connect_incidenten_isolatie ON app.connect_incidenten
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    )
  );

ALTER TABLE app.connect_familie_leden ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_familie_leden FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_familie_leden_isolatie ON app.connect_familie_leden;
CREATE POLICY connect_familie_leden_isolatie ON app.connect_familie_leden
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
    )
  );

ALTER TABLE app.connect_toegangen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_toegangen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_toegangen_isolatie ON app.connect_toegangen;
CREATE POLICY connect_toegangen_isolatie ON app.connect_toegangen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
    )
  );

ALTER TABLE app.connect_knooppunt_pauzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_knooppunt_pauzes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_knooppunt_pauzes_isolatie ON app.connect_knooppunt_pauzes;
CREATE POLICY connect_knooppunt_pauzes_isolatie ON app.connect_knooppunt_pauzes
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND (
        NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
        OR EXISTS (
          SELECT 1 FROM app.connect_familie_leden l
          WHERE l.familie_eigenaar_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
            AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
            AND l.status = 'actief'
        )
      )
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
    )
  );

ALTER TABLE app.connect_quota_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_quota_pools FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_quota_pools_isolatie ON app.connect_quota_pools;
CREATE POLICY connect_quota_pools_isolatie ON app.connect_quota_pools
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        OR EXISTS (
          SELECT 1 FROM app.connect_familie_leden l
          WHERE l.familie_eigenaar_id = app.connect_quota_pools.user_id
            AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
            AND l.status = 'actief'
        )
      )
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        OR EXISTS (
          SELECT 1 FROM app.connect_familie_leden l
          WHERE l.familie_eigenaar_id = app.connect_quota_pools.user_id
            AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
            AND l.status = 'actief'
        )
      )
    )
  );

ALTER TABLE app.connect_allocaties ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_allocaties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_allocaties_isolatie ON app.connect_allocaties;
CREATE POLICY connect_allocaties_isolatie ON app.connect_allocaties
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        OR EXISTS (
          SELECT 1 FROM app.connect_quota_pools p
          WHERE p.id = app.connect_allocaties.pool_id
            AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
        )
      )
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

ALTER TABLE app.connect_knooppunt_leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_knooppunt_leases FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_knooppunt_leases_isolatie ON app.connect_knooppunt_leases;
CREATE POLICY connect_knooppunt_leases_isolatie ON app.connect_knooppunt_leases
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        OR EXISTS (
          SELECT 1 FROM app.connect_quota_pools p
          WHERE p.id = app.connect_knooppunt_leases.pool_id
            AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
        )
      )
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

ALTER TABLE app.connect_gebruik_intervallen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_gebruik_intervallen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_gebruik_intervallen_isolatie ON app.connect_gebruik_intervallen;
CREATE POLICY connect_gebruik_intervallen_isolatie ON app.connect_gebruik_intervallen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        OR EXISTS (
          SELECT 1 FROM app.connect_quota_pools p
          WHERE p.id = app.connect_gebruik_intervallen.pool_id
            AND (
              p.user_id = NULLIF(current_setting('app.user_id', true), '')
              OR EXISTS (
                SELECT 1 FROM app.connect_familie_leden l
                WHERE l.familie_eigenaar_id = p.user_id
                  AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
                  AND l.status = 'actief'
              )
            )
        )
      )
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
      AND user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

DO $rechten$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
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
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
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
END
$rechten$;
