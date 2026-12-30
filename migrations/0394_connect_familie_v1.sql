-- 0394 — Пілот «Connect для родини» (P0–P1, CONNECT-001, 30.12.2026):
--   1. Типово вимкнений прапорець connect-familie-v1 (aan = false, standaard = false).
--   2. Розширення CHECK doel_dienst у app.eigen_domein_routes для окремої служби 'connect' (connect.<domein>).
--   3. Адитивні таблиці Connect під примусовим рядковим захистом (ENABLE + FORCE ROW LEVEL SECURITY)
--      без обходу current_user <> 'mijnruimte_app' та з роздільними політиками читання і запису:
--      ворота й ризики пілоту (T18, T20, T48), фізичні активи Edge Box (T23), інциденти й простої (T29),
--      родинні ролі та згоди з 0 % комісії платформи (T03, T36, T58, T62), поіменні транспортні доступи пристроїв
--      без відкритих секретів із глобальною унікальністю активного slot_poort (T05, T15, T62), локальні паузи вузла (T04, T08, T14),
--      спільні пули квот зі стелею verbruikt_bytes + gereserveerd_bytes <= limiet_bytes і бронювання
--      під SELECT ... FOR UPDATE (T02, T49), строкові частки вузлів із видимістю для активного оператора й господаря (T63)
--      та повторостійкі інтервали трафіку (T13, T16).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'connect-familie-v1',
  'Окрема служба Connect для родини (connect.tarasevych.com): незалежний вебвхід, поіменні пристрої, спільна квота та локальна пауза вузла.',
  false,
  false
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
  toegestane_diensten text[] NOT NULL DEFAULT ARRAY['connect','identity','hub']::text[] CHECK (cardinality(toegestane_diensten) >= 1 AND cardinality(toegestane_diensten) <= 12),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ruimte, familie_eigenaar_id, user_id, rol)
);

ALTER TABLE app.connect_familie_leden
  ADD COLUMN IF NOT EXISTS toegestane_diensten text[] NOT NULL DEFAULT ARRAY['connect','identity','hub']::text[];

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

CREATE UNIQUE INDEX IF NOT EXISTS connect_toegangen_actieve_slot_poort_uniek
  ON app.connect_toegangen (slot_poort)
  WHERE status <> 'ingetrokken' AND slot_poort IS NOT NULL;

-- 6. Локальні паузи домашнього вузла та пріоритет домашнього каналу з повторостійкою синхронізацією після повернення API (T04, T08, T14).
CREATE TABLE IF NOT EXISTS app.connect_knooppunt_pauzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  familie_eigenaar_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  knooppunt_id text NOT NULL CHECK (length(knooppunt_id) BETWEEN 2 AND 80),
  actief boolean NOT NULL DEFAULT true,
  gepauzeerd_op_utc timestamptz NOT NULL,
  hervat_op_utc timestamptz,
  reden text NOT NULL CHECK (length(reden) BETWEEN 1 AND 300),
  thuis_voorrang_actief boolean NOT NULL DEFAULT false,
  verloopt_op_utc timestamptz,
  verloopt_op timestamptz GENERATED ALWAYS AS (verloopt_op_utc) STORED,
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
  CHECK (verbruikt_bytes >= 0 AND gereserveerd_bytes >= 0 AND verbruikt_bytes + gereserveerd_bytes <= limiet_bytes),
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
  interval_gedekt_bytes bigint NOT NULL DEFAULT 0 CHECK (interval_gedekt_bytes >= 0 AND interval_gedekt_bytes <= lease_bytes),
  status text NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'bevroren', 'afgestemd')),
  verloopt_op timestamptz NOT NULL,
  afgestemd_op timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pool_id, lease_sleutel)
);

CREATE INDEX IF NOT EXISTS connect_knooppunt_leases_pool_idx
  ON app.connect_knooppunt_leases (pool_id, knooppunt_id, status);

-- 10. Повторостійкі інтервали споживання трафіку за (knooppunt_id, boot_id, volgnummer) зі стійкістю до скидання лічильника в 0 (T13, T16).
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

-- Скасування будь-яких типових прав PUBLIC для всіх 10 таблиць Connect.
REVOKE ALL ON TABLE app.connect_risicos_en_poorten FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_actieven FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_incidenten FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_familie_leden FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_toegangen FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_knooppunt_pauzes FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_quota_pools FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_allocaties FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_knooppunt_leases FROM PUBLIC;
REVOKE ALL ON TABLE app.connect_gebruik_intervallen FROM PUBLIC;

-- Захисні тригери цілісності полів при UPDATE під роллю без BYPASSRLS:
--   1. connect_familie_leden: забороняє змінювати familie_eigenaar_id чи ruimte та забороняє учаснику
--      самовільно підвищувати свою роль, ліміт лінії або переводити запис у статус 'actief'.
CREATE OR REPLACE FUNCTION app.connect_familie_leden_bewaak_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  heeft_bypass boolean;
  huidig_user text;
BEGIN
  IF NEW.familie_eigenaar_id IS DISTINCT FROM OLD.familie_eigenaar_id
     OR NEW.ruimte IS DISTINCT FROM OLD.ruimte THEN
    RAISE EXCEPTION 'connect_familie_leden: familie_eigenaar_id en ruimte zijn onveranderlijk';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) INTO heeft_bypass;

  IF NOT heeft_bypass THEN
    huidig_user := NULLIF(current_setting('app.user_id', true), '');
    IF huidig_user IS DISTINCT FROM OLD.familie_eigenaar_id THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.rol IS DISTINCT FROM OLD.rol
         OR NEW.lijn_limiet_bytes IS DISTINCT FROM OLD.lijn_limiet_bytes
         OR NEW.toegestane_diensten IS DISTINCT FROM OLD.toegestane_diensten
         OR NEW.uitnodiging_code_hash IS DISTINCT FROM OLD.uitnodiging_code_hash THEN
        RAISE EXCEPTION 'connect_familie_leden: deelnemer mag alleen eigen toestemming of uittreding bijwerken';
      END IF;
      IF OLD.status <> 'actief' AND NEW.status = 'actief' THEN
        RAISE EXCEPTION 'connect_familie_leden: deelnemer mag uitnodiging niet zelfstandig activeren zonder codecontrole';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS connect_familie_leden_bewaak_update_trg ON app.connect_familie_leden;
CREATE TRIGGER connect_familie_leden_bewaak_update_trg
  BEFORE UPDATE ON app.connect_familie_leden
  FOR EACH ROW
  EXECUTE FUNCTION app.connect_familie_leden_bewaak_update();

--   2. connect_quota_pools: забороняє змінювати власника пулу, простір, період або стелю limiet_bytes
--      будь-кому, крім самого власника пулу (оператор може змінювати лише лічильники звірки в межах стелі).
CREATE OR REPLACE FUNCTION app.connect_quota_pools_bewaak_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  heeft_bypass boolean;
  huidig_user text;
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.ruimte IS DISTINCT FROM OLD.ruimte
     OR NEW.periode_sleutel IS DISTINCT FROM OLD.periode_sleutel THEN
    RAISE EXCEPTION 'connect_quota_pools: eigenaar, ruimte en periode_sleutel zijn onveranderlijk';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) INTO heeft_bypass;

  IF NOT heeft_bypass THEN
    huidig_user := NULLIF(current_setting('app.user_id', true), '');
    IF huidig_user IS DISTINCT FROM OLD.user_id
       AND NEW.limiet_bytes IS DISTINCT FROM OLD.limiet_bytes THEN
      RAISE EXCEPTION 'connect_quota_pools: alleen de pooleigenaar mag limiet_bytes wijzigen';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS connect_quota_pools_bewaak_update_trg ON app.connect_quota_pools;
CREATE TRIGGER connect_quota_pools_bewaak_update_trg
  BEFORE UPDATE ON app.connect_quota_pools
  FOR EACH ROW
  EXECUTE FUNCTION app.connect_quota_pools_bewaak_update();

--   3. connect_actieven: забороняє змінювати простір та забороняє господарю (gastheer) змінювати власника,
--      серійний код, назву або призначення інших ролей чи оживляти втрачене/відкликане обладнання.
CREATE OR REPLACE FUNCTION app.connect_actieven_bewaak_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  heeft_bypass boolean;
  huidig_user text;
BEGIN
  IF NEW.ruimte IS DISTINCT FROM OLD.ruimte THEN
    RAISE EXCEPTION 'connect_actieven: ruimte is onveranderlijk';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)
  ) INTO heeft_bypass;

  IF NOT heeft_bypass THEN
    huidig_user := NULLIF(current_setting('app.user_id', true), '');
    IF huidig_user IS DISTINCT FROM OLD.eigenaar_user_id THEN
      IF OLD.status NOT IN ('actief', 'gepauzeerd') THEN
        RAISE EXCEPTION 'connect_actieven: verloren of ingetrokken actief kan niet door gastheer worden gewijzigd';
      END IF;
      IF NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.eigenaar_user_id IS DISTINCT FROM OLD.eigenaar_user_id
         OR NEW.gastheer_user_id IS DISTINCT FROM OLD.gastheer_user_id
         OR NEW.betaler_user_id IS DISTINCT FROM OLD.betaler_user_id
         OR NEW.operator_user_id IS DISTINCT FROM OLD.operator_user_id
         OR NEW.naam IS DISTINCT FROM OLD.naam
         OR NEW.serie_code IS DISTINCT FROM OLD.serie_code
         OR NEW.status NOT IN ('actief', 'gepauzeerd', 'verloren') THEN
        RAISE EXCEPTION 'connect_actieven: gastheer mag alleen status of verliesmelding bijwerken';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS connect_actieven_bewaak_update_trg ON app.connect_actieven;
CREATE TRIGGER connect_actieven_bewaak_update_trg
  BEFORE UPDATE ON app.connect_actieven
  FOR EACH ROW
  EXECUTE FUNCTION app.connect_actieven_bewaak_update();

-- Примусова ізоляція рядків (FORCE ROW LEVEL SECURITY) для всіх 10 таблиць Connect (T15, T69*).
-- Жодних винятків за current_user <> 'mijnruimte_app': роль mijnruimte_system має BYPASSRLS,
-- а будь-яка інша роль без BYPASSRLS і без контексту app.user_id бачить рівно 0 рядків.

-- 1. app.connect_risicos_en_poorten
ALTER TABLE app.connect_risicos_en_poorten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_risicos_en_poorten FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_risicos_en_poorten_isolatie ON app.connect_risicos_en_poorten;
DROP POLICY IF EXISTS connect_risicos_en_poorten_lezen ON app.connect_risicos_en_poorten;
DROP POLICY IF EXISTS connect_risicos_en_poorten_invoegen ON app.connect_risicos_en_poorten;
DROP POLICY IF EXISTS connect_risicos_en_poorten_bijwerken ON app.connect_risicos_en_poorten;
DROP POLICY IF EXISTS connect_risicos_en_poorten_verwijderen ON app.connect_risicos_en_poorten;

CREATE POLICY connect_risicos_en_poorten_lezen ON app.connect_risicos_en_poorten
  FOR SELECT
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  );

CREATE POLICY connect_risicos_en_poorten_invoegen ON app.connect_risicos_en_poorten
  FOR INSERT
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  );

CREATE POLICY connect_risicos_en_poorten_bijwerken ON app.connect_risicos_en_poorten
  FOR UPDATE
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  );

CREATE POLICY connect_risicos_en_poorten_verwijderen ON app.connect_risicos_en_poorten
  FOR DELETE
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  );

-- 2. app.connect_actieven
ALTER TABLE app.connect_actieven ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_actieven FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_actieven_isolatie ON app.connect_actieven;
DROP POLICY IF EXISTS connect_actieven_lezen ON app.connect_actieven;
DROP POLICY IF EXISTS connect_actieven_invoegen ON app.connect_actieven;
DROP POLICY IF EXISTS connect_actieven_bijwerken ON app.connect_actieven;
DROP POLICY IF EXISTS connect_actieven_verwijderen ON app.connect_actieven;

CREATE POLICY connect_actieven_lezen ON app.connect_actieven
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      NULLIF(current_setting('app.user_id', true), '') IN (user_id, gastheer_user_id, betaler_user_id, operator_user_id)
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_actieven.eigenaar_user_id
          AND l.ruimte = app.connect_actieven.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol IN ('gastheer', 'operator')
      )
    )
  );

CREATE POLICY connect_actieven_invoegen ON app.connect_actieven
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND eigenaar_user_id = NULLIF(current_setting('app.user_id', true), '')
  );

CREATE POLICY connect_actieven_bijwerken ON app.connect_actieven
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR (
        gastheer_user_id = NULLIF(current_setting('app.user_id', true), '')
        AND status IN ('actief', 'gepauzeerd')
      )
    )
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = eigenaar_user_id
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR (
        gastheer_user_id = NULLIF(current_setting('app.user_id', true), '')
        AND status IN ('actief', 'gepauzeerd', 'verloren')
      )
    )
  );

CREATE POLICY connect_actieven_verwijderen ON app.connect_actieven
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND eigenaar_user_id = NULLIF(current_setting('app.user_id', true), '')
  );

-- 3. app.connect_incidenten
ALTER TABLE app.connect_incidenten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_incidenten FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_incidenten_isolatie ON app.connect_incidenten;
DROP POLICY IF EXISTS connect_incidenten_lezen ON app.connect_incidenten;
DROP POLICY IF EXISTS connect_incidenten_invoegen ON app.connect_incidenten;
DROP POLICY IF EXISTS connect_incidenten_bijwerken ON app.connect_incidenten;
DROP POLICY IF EXISTS connect_incidenten_verwijderen ON app.connect_incidenten;

CREATE POLICY connect_incidenten_lezen ON app.connect_incidenten
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.id = app.connect_incidenten.actief_id
          AND a.ruimte = app.connect_incidenten.ruimte
          AND NULLIF(current_setting('app.user_id', true), '') IN (a.eigenaar_user_id, a.gastheer_user_id)
      )
    )
  );

CREATE POLICY connect_incidenten_invoegen ON app.connect_incidenten
  FOR INSERT
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_actieven a
      WHERE a.id = app.connect_incidenten.actief_id
        AND a.ruimte = app.connect_incidenten.ruimte
        AND NULLIF(current_setting('app.user_id', true), '') IN (a.eigenaar_user_id, a.gastheer_user_id)
    )
  );

CREATE POLICY connect_incidenten_bijwerken ON app.connect_incidenten
  FOR UPDATE
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  );

CREATE POLICY connect_incidenten_verwijderen ON app.connect_incidenten
  FOR DELETE
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    AND ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
  );

-- 4. app.connect_familie_leden
ALTER TABLE app.connect_familie_leden ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_familie_leden FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_familie_leden_isolatie ON app.connect_familie_leden;
DROP POLICY IF EXISTS connect_familie_leden_lezen ON app.connect_familie_leden;
DROP POLICY IF EXISTS connect_familie_leden_invoegen ON app.connect_familie_leden;
DROP POLICY IF EXISTS connect_familie_leden_bijwerken ON app.connect_familie_leden;
DROP POLICY IF EXISTS connect_familie_leden_verwijderen ON app.connect_familie_leden;

CREATE POLICY connect_familie_leden_lezen ON app.connect_familie_leden
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
  );

CREATE POLICY connect_familie_leden_invoegen ON app.connect_familie_leden
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
  );

CREATE POLICY connect_familie_leden_bijwerken ON app.connect_familie_leden
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        AND status = 'actief'
      )
    )
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        AND status IN ('actief', 'uitgetreden')
        AND rol <> 'eigenaar'
      )
    )
  );

CREATE POLICY connect_familie_leden_verwijderen ON app.connect_familie_leden
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
  );

-- 5. app.connect_toegangen
ALTER TABLE app.connect_toegangen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_toegangen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_toegangen_isolatie ON app.connect_toegangen;
DROP POLICY IF EXISTS connect_toegangen_lezen ON app.connect_toegangen;
DROP POLICY IF EXISTS connect_toegangen_invoegen ON app.connect_toegangen;
DROP POLICY IF EXISTS connect_toegangen_bijwerken ON app.connect_toegangen;
DROP POLICY IF EXISTS connect_toegangen_verwijderen ON app.connect_toegangen;

CREATE POLICY connect_toegangen_lezen ON app.connect_toegangen
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
  );

CREATE POLICY connect_toegangen_invoegen ON app.connect_toegangen
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_toegangen.familie_eigenaar_id
          AND l.ruimte = app.connect_toegangen.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol IN ('familie', 'gastheer')
      )
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.eigenaar_user_id = app.connect_toegangen.familie_eigenaar_id
          AND a.ruimte = app.connect_toegangen.ruimte
          AND a.gastheer_user_id = NULLIF(current_setting('app.user_id', true), '')
          AND a.status IN ('actief', 'gepauzeerd')
      )
    )
  );

CREATE POLICY connect_toegangen_bijwerken ON app.connect_toegangen
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR (
        user_id = NULLIF(current_setting('app.user_id', true), '')
        AND (
          EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = app.connect_toegangen.familie_eigenaar_id
              AND l.ruimte = app.connect_toegangen.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND (
                (l.status = 'actief' AND l.rol IN ('familie', 'gastheer'))
                OR (app.connect_toegangen.status = 'ingetrokken' AND l.status IN ('actief', 'uitgetreden', 'ingetrokken'))
              )
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = app.connect_toegangen.familie_eigenaar_id
              AND a.ruimte = app.connect_toegangen.ruimte
              AND a.gastheer_user_id = NULLIF(current_setting('app.user_id', true), '')
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
      )
    )
  );

CREATE POLICY connect_toegangen_verwijderen ON app.connect_toegangen
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND NULLIF(current_setting('app.user_id', true), '') IN (user_id, familie_eigenaar_id)
  );

-- 6. app.connect_knooppunt_pauzes
ALTER TABLE app.connect_knooppunt_pauzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_knooppunt_pauzes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_knooppunt_pauzes_isolatie ON app.connect_knooppunt_pauzes;
DROP POLICY IF EXISTS connect_knooppunt_pauzes_lezen ON app.connect_knooppunt_pauzes;
DROP POLICY IF EXISTS connect_knooppunt_pauzes_invoegen ON app.connect_knooppunt_pauzes;
DROP POLICY IF EXISTS connect_knooppunt_pauzes_bijwerken ON app.connect_knooppunt_pauzes;
DROP POLICY IF EXISTS connect_knooppunt_pauzes_verwijderen ON app.connect_knooppunt_pauzes;

CREATE POLICY connect_knooppunt_pauzes_lezen ON app.connect_knooppunt_pauzes
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND l.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
      )
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.eigenaar_user_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND a.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.operator_user_id)
          AND a.status IN ('actief', 'gepauzeerd')
      )
    )
  );

CREATE POLICY connect_knooppunt_pauzes_invoegen ON app.connect_knooppunt_pauzes
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND l.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol IN ('gastheer', 'operator')
      )
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.eigenaar_user_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND a.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.operator_user_id)
          AND a.status IN ('actief', 'gepauzeerd')
      )
    )
  );

CREATE POLICY connect_knooppunt_pauzes_bijwerken ON app.connect_knooppunt_pauzes
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND l.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol IN ('gastheer', 'operator')
      )
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.eigenaar_user_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND a.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.operator_user_id)
          AND a.status IN ('actief', 'gepauzeerd')
      )
    )
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND l.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol IN ('gastheer', 'operator')
      )
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.eigenaar_user_id = app.connect_knooppunt_pauzes.familie_eigenaar_id
          AND a.ruimte = app.connect_knooppunt_pauzes.ruimte
          AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.operator_user_id)
          AND a.status IN ('actief', 'gepauzeerd')
      )
    )
  );

CREATE POLICY connect_knooppunt_pauzes_verwijderen ON app.connect_knooppunt_pauzes
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND familie_eigenaar_id = NULLIF(current_setting('app.user_id', true), '')
  );

-- 7. app.connect_quota_pools
ALTER TABLE app.connect_quota_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_quota_pools FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_quota_pools_isolatie ON app.connect_quota_pools;
DROP POLICY IF EXISTS connect_quota_pools_lezen ON app.connect_quota_pools;
DROP POLICY IF EXISTS connect_quota_pools_invoegen ON app.connect_quota_pools;
DROP POLICY IF EXISTS connect_quota_pools_bijwerken ON app.connect_quota_pools;
DROP POLICY IF EXISTS connect_quota_pools_verwijderen ON app.connect_quota_pools;

CREATE POLICY connect_quota_pools_lezen ON app.connect_quota_pools
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_quota_pools.user_id
          AND l.ruimte = app.connect_quota_pools.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
      )
      OR EXISTS (
        SELECT 1 FROM app.connect_actieven a
        WHERE a.eigenaar_user_id = app.connect_quota_pools.user_id
          AND a.ruimte = app.connect_quota_pools.ruimte
          AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.betaler_user_id, a.operator_user_id)
          AND a.status IN ('actief', 'gepauzeerd')
      )
    )
  );

CREATE POLICY connect_quota_pools_invoegen ON app.connect_quota_pools
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
  );

CREATE POLICY connect_quota_pools_bijwerken ON app.connect_quota_pools
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_quota_pools.user_id
          AND l.ruimte = app.connect_quota_pools.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol = 'operator'
      )
    )
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_familie_leden l
        WHERE l.familie_eigenaar_id = app.connect_quota_pools.user_id
          AND l.ruimte = app.connect_quota_pools.ruimte
          AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
          AND l.status = 'actief'
          AND l.rol = 'operator'
      )
    )
  );

CREATE POLICY connect_quota_pools_verwijderen ON app.connect_quota_pools
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
  );

-- 8. app.connect_allocaties
ALTER TABLE app.connect_allocaties ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_allocaties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_allocaties_isolatie ON app.connect_allocaties;
DROP POLICY IF EXISTS connect_allocaties_lezen ON app.connect_allocaties;
DROP POLICY IF EXISTS connect_allocaties_invoegen ON app.connect_allocaties;
DROP POLICY IF EXISTS connect_allocaties_bijwerken ON app.connect_allocaties;
DROP POLICY IF EXISTS connect_allocaties_verwijderen ON app.connect_allocaties;

CREATE POLICY connect_allocaties_lezen ON app.connect_allocaties
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND (
      user_id = NULLIF(current_setting('app.user_id', true), '')
      OR EXISTS (
        SELECT 1 FROM app.connect_quota_pools p
        WHERE p.id = app.connect_allocaties.pool_id
          AND p.ruimte = app.connect_allocaties.ruimte
          AND (
            p.user_id = NULLIF(current_setting('app.user_id', true), '')
            OR EXISTS (
              SELECT 1 FROM app.connect_familie_leden l
              WHERE l.familie_eigenaar_id = p.user_id
                AND l.ruimte = p.ruimte
                AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
                AND l.status = 'actief'
                AND l.rol = 'operator'
            )
          )
      )
    )
  );

CREATE POLICY connect_allocaties_invoegen ON app.connect_allocaties
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_allocaties.pool_id
        AND p.ruimte = app.connect_allocaties.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
              AND l.rol IN ('familie', 'gastheer', 'operator')
          )
        )
    )
  );

CREATE POLICY connect_allocaties_bijwerken ON app.connect_allocaties
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_allocaties.pool_id
        AND p.ruimte = app.connect_allocaties.ruimte
        AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_allocaties.pool_id
        AND p.ruimte = app.connect_allocaties.ruimte
        AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

CREATE POLICY connect_allocaties_verwijderen ON app.connect_allocaties
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_allocaties.pool_id
        AND p.ruimte = app.connect_allocaties.ruimte
        AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

-- 9. app.connect_knooppunt_leases (Вада №3: активні operator та gastheer бачать і звіряють частки цієї родини).
ALTER TABLE app.connect_knooppunt_leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_knooppunt_leases FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_knooppunt_leases_isolatie ON app.connect_knooppunt_leases;
DROP POLICY IF EXISTS connect_knooppunt_leases_lezen ON app.connect_knooppunt_leases;
DROP POLICY IF EXISTS connect_knooppunt_leases_invoegen ON app.connect_knooppunt_leases;
DROP POLICY IF EXISTS connect_knooppunt_leases_bijwerken ON app.connect_knooppunt_leases;
DROP POLICY IF EXISTS connect_knooppunt_leases_verwijderen ON app.connect_knooppunt_leases;

CREATE POLICY connect_knooppunt_leases_lezen ON app.connect_knooppunt_leases
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_knooppunt_leases.pool_id
        AND p.ruimte = app.connect_knooppunt_leases.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
              AND l.rol IN ('operator', 'gastheer')
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = p.user_id
              AND a.ruimte = p.ruimte
              AND NULLIF(current_setting('app.user_id', true), '') IN (a.operator_user_id, a.gastheer_user_id)
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
    )
  );

CREATE POLICY connect_knooppunt_leases_invoegen ON app.connect_knooppunt_leases
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_knooppunt_leases.pool_id
        AND p.ruimte = app.connect_knooppunt_leases.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
              AND l.rol IN ('operator', 'gastheer')
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = p.user_id
              AND a.ruimte = p.ruimte
              AND NULLIF(current_setting('app.user_id', true), '') IN (a.operator_user_id, a.gastheer_user_id)
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
    )
  );

CREATE POLICY connect_knooppunt_leases_bijwerken ON app.connect_knooppunt_leases
  FOR UPDATE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_knooppunt_leases.pool_id
        AND p.ruimte = app.connect_knooppunt_leases.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
              AND l.rol IN ('operator', 'gastheer')
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = p.user_id
              AND a.ruimte = p.ruimte
              AND NULLIF(current_setting('app.user_id', true), '') IN (a.operator_user_id, a.gastheer_user_id)
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
    )
  )
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_knooppunt_leases.pool_id
        AND p.ruimte = app.connect_knooppunt_leases.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
              AND l.rol IN ('operator', 'gastheer')
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = p.user_id
              AND a.ruimte = p.ruimte
              AND NULLIF(current_setting('app.user_id', true), '') IN (a.operator_user_id, a.gastheer_user_id)
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
    )
  );

CREATE POLICY connect_knooppunt_leases_verwijderen ON app.connect_knooppunt_leases
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_knooppunt_leases.pool_id
        AND p.ruimte = app.connect_knooppunt_leases.ruimte
        AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

-- 10. app.connect_gebruik_intervallen
ALTER TABLE app.connect_gebruik_intervallen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.connect_gebruik_intervallen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS connect_gebruik_intervallen_isolatie ON app.connect_gebruik_intervallen;
DROP POLICY IF EXISTS connect_gebruik_intervallen_lezen ON app.connect_gebruik_intervallen;
DROP POLICY IF EXISTS connect_gebruik_intervallen_invoegen ON app.connect_gebruik_intervallen;
DROP POLICY IF EXISTS connect_gebruik_intervallen_verwijderen ON app.connect_gebruik_intervallen;

CREATE POLICY connect_gebruik_intervallen_lezen ON app.connect_gebruik_intervallen
  FOR SELECT
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_gebruik_intervallen.pool_id
        AND p.ruimte = app.connect_gebruik_intervallen.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = p.user_id
              AND a.ruimte = p.ruimte
              AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.operator_user_id)
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
    )
  );

CREATE POLICY connect_gebruik_intervallen_invoegen ON app.connect_gebruik_intervallen
  FOR INSERT
  WITH CHECK (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND user_id = NULLIF(current_setting('app.user_id', true), '')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_gebruik_intervallen.pool_id
        AND p.ruimte = app.connect_gebruik_intervallen.ruimte
        AND (
          p.user_id = NULLIF(current_setting('app.user_id', true), '')
          OR EXISTS (
            SELECT 1 FROM app.connect_familie_leden l
            WHERE l.familie_eigenaar_id = p.user_id
              AND l.ruimte = p.ruimte
              AND l.user_id = NULLIF(current_setting('app.user_id', true), '')
              AND l.status = 'actief'
              AND l.rol IN ('familie', 'gastheer', 'operator')
          )
          OR EXISTS (
            SELECT 1 FROM app.connect_actieven a
            WHERE a.eigenaar_user_id = p.user_id
              AND a.ruimte = p.ruimte
              AND NULLIF(current_setting('app.user_id', true), '') IN (a.gastheer_user_id, a.operator_user_id)
              AND a.status IN ('actief', 'gepauzeerd')
          )
        )
    )
  );

CREATE POLICY connect_gebruik_intervallen_verwijderen ON app.connect_gebruik_intervallen
  FOR DELETE
  USING (
    ruimte = COALESCE(NULLIF(current_setting('app.ruimte', true), ''), 'prive')
    AND EXISTS (
      SELECT 1 FROM app.connect_quota_pools p
      WHERE p.id = app.connect_gebruik_intervallen.pool_id
        AND p.ruimte = app.connect_gebruik_intervallen.ruimte
        AND p.user_id = NULLIF(current_setting('app.user_id', true), '')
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
    GRANT EXECUTE ON FUNCTION
      app.connect_familie_leden_bewaak_update(),
      app.connect_quota_pools_bewaak_update(),
      app.connect_actieven_bewaak_update()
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
    GRANT EXECUTE ON FUNCTION
      app.connect_familie_leden_bewaak_update(),
      app.connect_quota_pools_bewaak_update(),
      app.connect_actieven_bewaak_update()
    TO mijnruimte_system;
  END IF;
END
$rechten$;
