-- 0367 — Міжслужбові робочі потоки ШІ, передплатник шини подій, миттєвий вимикач і суворий FORCE RLS (KLIMOPECO-001, 07.12.2026).
-- 0367 — Ecosysteem-werkstromen, gebeurtenissenbus-abonnee, noodstop en strikte FORCE RLS (KLIMOPECO-001, 07.12.2026).

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'ecosysteem-werkstromen-v1',
  'Конструктор міжслужбових робочих потоків у межах простору (Lade), передплатник шини подій із захистом від циклів і миттєвий вимикач. | Werkstromenbouwer tussen diensten binnen de ruimte (Lade), gebeurtenissenbus-abonnee met lusbewaking en noodstop.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Ідемпотентне розширення наявних таблиць 0350 без створення паралельних дублікатів.
ALTER TABLE app.ai_automatisering_stromen
  ADD COLUMN IF NOT EXISTS ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  ADD COLUMN IF NOT EXISTS trigger_soort text,
  ADD COLUMN IF NOT EXISTS trigger_filter jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS voorwaarden jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS noodstop boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_per_uur integer NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.ai_automatisering_stromen'::regclass
      AND conname = 'ai_automatisering_stromen_trigger_filter_obj'
  ) THEN
    ALTER TABLE app.ai_automatisering_stromen
      ADD CONSTRAINT ai_automatisering_stromen_trigger_filter_obj
      CHECK (jsonb_typeof(trigger_filter) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.ai_automatisering_stromen'::regclass
      AND conname = 'ai_automatisering_stromen_voorwaarden_arr'
  ) THEN
    ALTER TABLE app.ai_automatisering_stromen
      ADD CONSTRAINT ai_automatisering_stromen_voorwaarden_arr
      CHECK (jsonb_typeof(voorwaarden) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.ai_automatisering_stromen'::regclass
      AND conname = 'ai_automatisering_stromen_max_per_uur_chk'
  ) THEN
    ALTER TABLE app.ai_automatisering_stromen
      ADD CONSTRAINT ai_automatisering_stromen_max_per_uur_chk
      CHECK (max_per_uur BETWEEN 1 AND 360);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS ai_automatisering_stromen_trigger_idx
  ON app.ai_automatisering_stromen (user_id, ruimte, start_voorwaarde, trigger_soort, status, noodstop);

ALTER TABLE app.ai_automatisering_runs
  ADD COLUMN IF NOT EXISTS ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  ADD COLUMN IF NOT EXISTS gebeurtenis_id uuid,
  ADD COLUMN IF NOT EXISTS keten_id uuid,
  ADD COLUMN IF NOT EXISTS diepte integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fout_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS uitkomst jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.ai_automatisering_runs'::regclass
      AND conname = 'ai_automatisering_runs_diepte_chk'
  ) THEN
    ALTER TABLE app.ai_automatisering_runs
      ADD CONSTRAINT ai_automatisering_runs_diepte_chk
      CHECK (diepte >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.ai_automatisering_runs'::regclass
      AND conname = 'ai_automatisering_runs_uitkomst_obj'
  ) THEN
    ALTER TABLE app.ai_automatisering_runs
      ADD CONSTRAINT ai_automatisering_runs_uitkomst_obj
      CHECK (jsonb_typeof(uitkomst) = 'object');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ai_automatisering_runs_stroom_geb_uniq
  ON app.ai_automatisering_runs (stroom_id, gebeurtenis_id)
  WHERE gebeurtenis_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ai_automatisering_runs_keten_idx
  ON app.ai_automatisering_runs (user_id, ruimte, keten_id, stroom_id)
  WHERE keten_id IS NOT NULL;

-- 3) Закриття PUBLIC + примусовий FORCE RLS за зразком 0312 (fail-closed: user_id + ruimte).
REVOKE ALL ON TABLE app.ai_automatisering_stromen FROM PUBLIC;
ALTER TABLE app.ai_automatisering_stromen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_automatisering_stromen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_automatisering_stromen_eigen ON app.ai_automatisering_stromen;
CREATE POLICY ai_automatisering_stromen_eigen ON app.ai_automatisering_stromen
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

REVOKE ALL ON TABLE app.ai_automatisering_runs FROM PUBLIC;
ALTER TABLE app.ai_automatisering_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_automatisering_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_automatisering_runs_eigen ON app.ai_automatisering_runs;
CREATE POLICY ai_automatisering_runs_eigen ON app.ai_automatisering_runs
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
      app.ai_automatisering_stromen,
      app.ai_automatisering_runs
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.ai_automatisering_stromen,
      app.ai_automatisering_runs
    TO mijnruimte_system;
  END IF;
END $r$;
