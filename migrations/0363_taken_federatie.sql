-- 0363 — Федерація завдань (8 джерел) та дзеркало NAHADUVANNYA.md (TAKENFED-001, 07.12.2026).
-- 0363 — Takenfederatie (8 bronnen) en spiegel voor NAHADUVANNYA.md (TAKENFED-001, 07.12.2026).

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  (
    'taken-federatie-v1',
    'Федерація завдань із 8 джерел та безпечна двостороння синхронізація NAHADUVANNYA.md. | Takenfederatie over 8 bronnen en veilige tweerichtingssynchronisatie met NAHADUVANNYA.md.',
    false,
    false
  )
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Дзеркало завдань федерації та стану NAHADUVANNYA.md у межах (user_id, ruimte).
CREATE TABLE IF NOT EXISTS app.taken_federatie_spiegel (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        text        NOT NULL CHECK (user_id <> ''),
  ruimte         text        NOT NULL CHECK (ruimte IN ('prive', 'technisch')),
  bron           text        NOT NULL CHECK (bron ~ '^[a-z0-9_-]{1,32}$'),
  extern_id      text        NOT NULL CHECK (extern_id <> '' AND char_length(extern_id) <= 240),
  titel          text        NOT NULL CHECK (char_length(titel) <= 500),
  status         text        NOT NULL CHECK (char_length(status) <= 64),
  prioriteit     text        NOT NULL DEFAULT 'normaal' CHECK (char_length(prioriteit) <= 32),
  verval_op      timestamptz,
  inhoud_hash    text        NOT NULL CHECK (inhoud_hash <> '' AND char_length(inhoud_hash) <= 128),
  metadata       jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  bijgewerkt_op  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, bron, extern_id)
);

CREATE INDEX IF NOT EXISTS taken_federatie_spiegel_lijst_idx
  ON app.taken_federatie_spiegel (user_id, ruimte, bron, status, bijgewerkt_op DESC);

CREATE INDEX IF NOT EXISTS taken_federatie_spiegel_verval_idx
  ON app.taken_federatie_spiegel (user_id, ruimte, verval_op)
  WHERE verval_op IS NOT NULL;

COMMENT ON TABLE app.taken_federatie_spiegel IS
  'Spiegel voor gefedereerde taken en NAHADUVANNYA.md-synchronisatie per gebruiker en ruimte onder strikte 0312 RLS.';

REVOKE ALL ON TABLE app.taken_federatie_spiegel FROM PUBLIC;
ALTER TABLE app.taken_federatie_spiegel ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.taken_federatie_spiegel FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS taken_federatie_spiegel_eigen ON app.taken_federatie_spiegel;
CREATE POLICY taken_federatie_spiegel_eigen ON app.taken_federatie_spiegel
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.taken_federatie_spiegel TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.taken_federatie_spiegel TO mijnruimte_system;
  END IF;
END $r$;
