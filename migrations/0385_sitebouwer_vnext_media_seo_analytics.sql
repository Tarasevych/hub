-- 0385 — SiteBouwer vNext (Блок 6): розширення медіатеки (теки, кошик, фотостудія, відео/аудіо/Lottie/PDF до 100 МБ),
-- приватна аналітика без cookie та центр конфіденційності DSAR під суворим FORCE RLS.
-- 0385 — SiteBouwer vNext (Blok 6): uitbreiding van mediabibliotheek (mappen, prullenbak, fotostudio, video/audio/Lottie/PDF tot 100 MB),
-- cookieloze privé-statistieken en DSAR-privacycentrum onder strikte FORCE RLS.

-- 1) Таблиця вкладених тек медіатеки.
CREATE TABLE IF NOT EXISTS app.sitebouwer_media_mappen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  boven_map_id uuid REFERENCES app.sitebouwer_media_mappen(id) ON DELETE CASCADE,
  naam text NOT NULL,
  pad text NOT NULL DEFAULT '/',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, boven_map_id, naam)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_media_mappen_site
  ON app.sitebouwer_media_mappen (user_id, ruimte, site_id, boven_map_id);

-- 2) Адитивне розширення app.sitebouwer_media (з 0373): послаблення CHECK (до 100 МБ + відео/аудіо/JSON/SVG/PDF),
-- м’яке видалення (verwijderd_op), теки (map_id), фокусна точка (focal_x/focal_y) та рецепт фотостудії.
ALTER TABLE app.sitebouwer_media
  DROP CONSTRAINT IF EXISTS sitebouwer_media_mime_type_check;

ALTER TABLE app.sitebouwer_media
  ADD CONSTRAINT sitebouwer_media_mime_type_check
  CHECK (mime_type IN (
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/avif',
    'image/gif',
    'image/svg+xml',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'application/json',
    'application/pdf'
  ));

ALTER TABLE app.sitebouwer_media
  DROP CONSTRAINT IF EXISTS sitebouwer_media_bytes_check;

ALTER TABLE app.sitebouwer_media
  ADD CONSTRAINT sitebouwer_media_bytes_check
  CHECK (bytes > 0 AND bytes <= 104857600);

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS map_id uuid REFERENCES app.sitebouwer_media_mappen(id) ON DELETE SET NULL;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS opslag_pad text NOT NULL DEFAULT '';

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS verwijderd_op timestamptz;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS focal_x real NOT NULL DEFAULT 50;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS focal_y real NOT NULL DEFAULT 50;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS focal_point_json jsonb NOT NULL DEFAULT '{"x":50,"y":50}'::jsonb;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS studio_recept_json jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS bewerkings_historie_json jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS bron_media_id uuid REFERENCES app.sitebouwer_media(id) ON DELETE SET NULL;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS variant_sleutel text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_sitebouwer_media_map_prullenbak
  ON app.sitebouwer_media (user_id, ruimte, site_id, map_id, verwijderd_op);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_media_bron_variant
  ON app.sitebouwer_media (site_id, bron_media_id, variant_sleutel);

-- 3) Адитивне розширення app.sitebouwer_redirects для префіксних правил (/oud/* -> /nieuw).
ALTER TABLE app.sitebouwer_redirects
  ADD COLUMN IF NOT EXISTS is_prefix boolean NOT NULL DEFAULT false;

-- 4) Приватна аналітика без cookie та без ПДн (щоденний ротаційний HMAC-хеш відвідувача).
CREATE TABLE IF NOT EXISTS app.sitebouwer_statistieken (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  dag date NOT NULL DEFAULT CURRENT_DATE,
  pad text NOT NULL DEFAULT '/',
  gebeurtenis text NOT NULL DEFAULT 'pagina_weergave',
  bezoeker_hash text NOT NULL DEFAULT '',
  viewport_bucket text NOT NULL DEFAULT 'desktop' CHECK (viewport_bucket IN ('desktop', 'tablet', 'mobile')),
  referrer_domein text NOT NULL DEFAULT '',
  taal text NOT NULL DEFAULT '',
  aantal integer NOT NULL DEFAULT 1 CHECK (aantal >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_statistieken_site_dag
  ON app.sitebouwer_statistieken (user_id, ruimte, site_id, dag DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_statistieken_gebeurtenis
  ON app.sitebouwer_statistieken (site_id, dag, gebeurtenis);

-- 5) Журнал запитів конфіденційності суб’єктів даних (DSAR: експорт і видалення).
CREATE TABLE IF NOT EXISTS app.sitebouwer_privacy_verzoeken (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  soort text NOT NULL CHECK (soort IN ('export_json', 'export_csv', 'wissen')),
  onderwerp_hash text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'voltooid' CHECK (status IN ('open', 'bezig', 'voltooid', 'geweigerd')),
  samenvatting_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  afgehandeld_op timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_privacy_verzoeken_site
  ON app.sitebouwer_privacy_verzoeken (user_id, ruimte, site_id, aangemaakt_op DESC);

-- 6) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_media_mappen FROM PUBLIC;
ALTER TABLE app.sitebouwer_media_mappen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_media_mappen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_media_mappen_eigen ON app.sitebouwer_media_mappen;
CREATE POLICY sitebouwer_media_mappen_eigen ON app.sitebouwer_media_mappen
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

REVOKE ALL ON TABLE app.sitebouwer_statistieken FROM PUBLIC;
ALTER TABLE app.sitebouwer_statistieken ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_statistieken FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_statistieken_eigen ON app.sitebouwer_statistieken;
CREATE POLICY sitebouwer_statistieken_eigen ON app.sitebouwer_statistieken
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

REVOKE ALL ON TABLE app.sitebouwer_privacy_verzoeken FROM PUBLIC;
ALTER TABLE app.sitebouwer_privacy_verzoeken ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_privacy_verzoeken FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_privacy_verzoeken_eigen ON app.sitebouwer_privacy_verzoeken;
CREATE POLICY sitebouwer_privacy_verzoeken_eigen ON app.sitebouwer_privacy_verzoeken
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

-- 7) Ідемпотентні права для ролей застосунку та системи.
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_media_mappen,
      app.sitebouwer_statistieken,
      app.sitebouwer_privacy_verzoeken
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_media_mappen,
      app.sitebouwer_statistieken,
      app.sitebouwer_privacy_verzoeken
    TO mijnruimte_system;
  END IF;
END $r$;
