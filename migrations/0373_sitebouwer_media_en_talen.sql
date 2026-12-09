-- 0373 — Медіатека SiteBouwer з перевіркою magic-bytes та багатомовні налаштування сайтів (SITEBOUWER-004, Етап 4).
-- 0373 — Mediabibliotheek van SiteBouwer met magic-bytes-controle en meertalige site-instellingen (SITEBOUWER-004, fase 4).

-- 1) Таблиця медіафайлів конструктора під суворим FORCE RLS за (user_id, ruimte).
CREATE TABLE IF NOT EXISTS app.sitebouwer_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  bestandsnaam text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/png','image/jpeg','image/webp','image/avif','image/gif')),
  bytes integer NOT NULL CHECK (bytes > 0 AND bytes <= 2097152),
  breedte integer,
  hoogte integer,
  alt_tekst text NOT NULL DEFAULT '',
  data_uri text NOT NULL,
  sha256 text NOT NULL,
  aangemaakt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_media_site
  ON app.sitebouwer_media (user_id, ruimte, site_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_media_sha
  ON app.sitebouwer_media (site_id, sha256);

-- 2) Адитивне поле для багатомовних варіантів відвідувацьких сайтів (без руйнівних змін схеми).
ALTER TABLE app.sitebouwer_sites
  ADD COLUMN IF NOT EXISTS talen_json jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_media FROM PUBLIC;
ALTER TABLE app.sitebouwer_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_media FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_media_eigen ON app.sitebouwer_media;
CREATE POLICY sitebouwer_media_eigen ON app.sitebouwer_media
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_media TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_media TO mijnruimte_system;
  END IF;
END $r$;
