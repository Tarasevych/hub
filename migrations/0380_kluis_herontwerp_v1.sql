-- 0380 — Оновлення та переробка «Сховища секретів», «Реєстру підключень» і «Майстра підключень» (kluis-wizard-herontwerp-v1, 10.12.2026).
-- 0380 — Herontwerp van kluis, verbindingen en koppelwizard met duplicaatdetectie, notities en .age-voorback-ups (kluis-wizard-herontwerp-v1, 10-12-2026).

-- 1) Прапорець функції (типово вимкнений згідно з VLAG-001 / VLAG-002).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'kluis-wizard-herontwerp-v1',
  'Єдиний стиль карток сховища, підключень і майстра, виявлення дублікатів, коментарі блоків та резервне .age копіювання. | Herontwerp van kluis, verbindingen en wizard met duplicaatdetectie, notities en .age-voorback-ups.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Блокові нотатки-коментарі для сховища, підключень і майстра (R4).
CREATE TABLE IF NOT EXISTS app.kluis_notities (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id   text        NOT NULL CHECK (owner_user_id <> ''),
  record_scope    text        NOT NULL CHECK (record_scope IN ('vault', 'connection', 'wizard')),
  record_key      text        NOT NULL CHECK (record_key <> ''),
  author_user_id  text        NOT NULL CHECK (author_user_id <> ''),
  tekst           text        NOT NULL CHECK (char_length(tekst) BETWEEN 1 AND 1500),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  edited_at       timestamptz
);

CREATE INDEX IF NOT EXISTS kluis_notities_scope_idx
  ON app.kluis_notities (owner_user_id, record_scope, record_key, created_at ASC);

REVOKE ALL ON TABLE app.kluis_notities FROM PUBLIC;
ALTER TABLE app.kluis_notities ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.kluis_notities FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kluis_notities_systeem_en_eigenaar ON app.kluis_notities;
CREATE POLICY kluis_notities_systeem_en_eigenaar ON app.kluis_notities
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      record_scope = 'vault'
      AND owner_user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      record_scope = 'vault'
      AND owner_user_id = NULLIF(current_setting('app.user_id', true), '')
      AND author_user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );

-- 3) Кластери дублікатів і стани конфліктів сховища (R2).
CREATE TABLE IF NOT EXISTS app.kluis_conflicten (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id         text        NOT NULL CHECK (owner_user_id <> ''),
  cluster_key           text        NOT NULL CHECK (cluster_key <> ''),
  canonical_record_id   text        NULL,
  deprecated_record_ids jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(deprecated_record_ids) = 'array'),
  conflict_kind         text        NOT NULL CHECK (conflict_kind IN (
    'identical_duplicate', 'value_conflict', 'metadata_drift',
    'shadowed_by_env', 'format_mismatch', 'status_conflict'
  )),
  status                text        NOT NULL CHECK (status IN ('open', 'resolved', 'deprecated')),
  resolution_action     text,
  backup_path           text,
  resolved_by           text,
  details               jsonb       NOT NULL DEFAULT '{}'::jsonb,
  detected_at           timestamptz NOT NULL DEFAULT now(),
  resolved_at           timestamptz,
  UNIQUE (owner_user_id, cluster_key),
  CHECK (status = 'open' OR (canonical_record_id IS NOT NULL AND canonical_record_id <> ''))
);

REVOKE ALL ON TABLE app.kluis_conflicten FROM PUBLIC;
ALTER TABLE app.kluis_conflicten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.kluis_conflicten FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kluis_conflicten_systeem_en_eigenaar ON app.kluis_conflicten;
CREATE POLICY kluis_conflicten_systeem_en_eigenaar ON app.kluis_conflicten
  USING (
    current_user::text <> 'mijnruimte_app'
    OR owner_user_id = NULLIF(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR owner_user_id = NULLIF(current_setting('app.user_id', true), '')
  );

-- 4) Права ролей: доступ до app.kluis_notities та app.kluis_conflicten виключно через mijnruimte_system (getPool('systeem')).
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    REVOKE ALL ON app.kluis_notities, app.kluis_conflicten FROM mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.kluis_notities, app.kluis_conflicten TO mijnruimte_system;
  END IF;
END $r$;
