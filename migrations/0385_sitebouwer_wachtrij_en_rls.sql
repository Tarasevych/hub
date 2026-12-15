-- 0385 — Черга автоматизацій SiteBouwer, хеші сесій статистики та FORCE RLS для diagnose_meldingen (SITEBOUWER-011).
-- 0385 — Wachtrij voor SiteBouwer-automatiseringen, sessiehashes voor statistiek en FORCE RLS voor diagnose_meldingen (SITEBOUWER-011).

-- 1) Нова таблиця: черги відкладених та асинхронних дій автоматизацій SiteBouwer.
CREATE TABLE IF NOT EXISTS app.sitebouwer_automatisering_wachtrij (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  automatisering_id uuid NOT NULL REFERENCES app.sitebouwer_automatiseringen(id) ON DELETE CASCADE,
  knoop_id text NOT NULL DEFAULT '',
  actie_soort text NOT NULL,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(config_json) = 'object'),
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload_json) = 'object'),
  uitvoeren_op timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'wachtend' CHECK (status IN ('wachtend', 'bezig', 'voltooid', 'mislukt')),
  pogingen integer NOT NULL DEFAULT 0 CHECK (pogingen >= 0),
  foutmelding text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  afgerond_op timestamptz
);

-- 2) Індекси для вибірки активних задач черги та ізоляції за (user_id, ruimte, site_id).
CREATE INDEX IF NOT EXISTS idx_sitebouwer_wachtrij_actief
  ON app.sitebouwer_automatisering_wachtrij (status, uitvoeren_op)
  WHERE status = 'wachtend';

CREATE INDEX IF NOT EXISTS idx_sitebouwer_wachtrij_eigenaar
  ON app.sitebouwer_automatisering_wachtrij (user_id, ruimte, site_id);

-- 3) Закриття публічного доступу й примусова ізоляція рядків (FORCE RLS) для черги автоматизацій.
REVOKE ALL ON TABLE app.sitebouwer_automatisering_wachtrij FROM PUBLIC;
ALTER TABLE app.sitebouwer_automatisering_wachtrij ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_automatisering_wachtrij FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'app'
      AND tablename = 'sitebouwer_automatisering_wachtrij'
      AND policyname = 'sitebouwer_automatisering_wachtrij_eigen'
  ) THEN
    CREATE POLICY sitebouwer_automatisering_wachtrij_eigen
      ON app.sitebouwer_automatisering_wachtrij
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
  END IF;
END $$;

-- 4) Ідемпотентні права для ролей застосунку та системи.
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatisering_wachtrij TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_automatisering_wachtrij TO mijnruimte_system;
  END IF;
END $r$;

-- 5) Аддитивне розширення статистики відвідувань для збереження унікальних хешів сесій за добу.
ALTER TABLE app.sitebouwer_bezoeken_statistiek
  ADD COLUMN IF NOT EXISTS sessie_hashes_json jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF to_regclass('app.sitebouwer_bezoeken_statistiek') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'app.sitebouwer_bezoeken_statistiek'::regclass
        AND conname = 'chk_sitebouwer_bezoeken_sessie_hashes_arr'
    ) THEN
    ALTER TABLE app.sitebouwer_bezoeken_statistiek
      ADD CONSTRAINT chk_sitebouwer_bezoeken_sessie_hashes_arr
      CHECK (jsonb_typeof(sessie_hashes_json) = 'array');
  END IF;
END $$;

-- 6) Примусова ізоляція рядків (FORCE RLS) для app.diagnose_meldingen, безпечна для перевірки у тіньовій схемі.
DO $$
BEGIN
  IF to_regclass('app.diagnose_meldingen') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE app.diagnose_meldingen ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE app.diagnose_meldingen FORCE ROW LEVEL SECURITY';
  END IF;
END $$;
