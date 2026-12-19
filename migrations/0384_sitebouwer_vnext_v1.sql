-- 0384 — Конструктор сайтів SiteBouwer vNext (SITEBOUWER-008): прапорець, розширення сайтів/колекцій/форм/медіа/перенаправлень, блог, автоматизації та приватна аналітика під FORCE RLS.
-- 0384 — SiteBouwer vNext (SITEBOUWER-008): schakelaar, uitbreidingen voor sites/collecties/formulieren/media/omleidingen, blog, automatiseringen en privacyvriendelijke statistiek onder FORCE RLS.

-- 1) Прапорець можливості за замовчуванням вимкнений (правило VLAG-001; довжина omschrijving <= 300 символів згідно з 0038_feature_flags.sql).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'sitebouwer-vnext-v1',
  'SiteBouwer vNext: 3 брейкпоінти, бренд-токени, CMS/Блог, Фотостудія, автоматизації й Self-Hosted. | SiteBouwer vNext: 3 breekpunten, merkset, CMS/Blog, Fotostudio, automatiseringen en Self-Hosted.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Аддитивне розширення наявних таблиць SiteBouwer зі значеннями за замовчуванням.
ALTER TABLE app.sitebouwer_sites
  ADD COLUMN IF NOT EXISTS merk_tokens_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS aangepaste_code_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS robots_txt text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS privacy_instellingen_json jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE app.sitebouwer_cms_collecties
  ADD COLUMN IF NOT EXISTS dynamische_route text NOT NULL DEFAULT '';

ALTER TABLE app.sitebouwer_formulieren
  ADD COLUMN IF NOT EXISTS voorwaardelijke_regels_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS voorbeeld_modus boolean NOT NULL DEFAULT false;

ALTER TABLE app.sitebouwer_media
  ADD COLUMN IF NOT EXISTS map_pad text NOT NULL DEFAULT '/',
  ADD COLUMN IF NOT EXISTS verwijderd_op timestamptz,
  ADD COLUMN IF NOT EXISTS tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS focal_point_json jsonb NOT NULL DEFAULT '{"x":50,"y":50}'::jsonb,
  ADD COLUMN IF NOT EXISTS bewerkingen_json jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE app.sitebouwer_redirects
  ADD COLUMN IF NOT EXISTS is_prefix boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_sites'::regclass
      AND conname = 'chk_sitebouwer_sites_merk_tokens_obj'
  ) THEN
    ALTER TABLE app.sitebouwer_sites
      ADD CONSTRAINT chk_sitebouwer_sites_merk_tokens_obj
      CHECK (jsonb_typeof(merk_tokens_json) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_sites'::regclass
      AND conname = 'chk_sitebouwer_sites_aangepaste_code_obj'
  ) THEN
    ALTER TABLE app.sitebouwer_sites
      ADD CONSTRAINT chk_sitebouwer_sites_aangepaste_code_obj
      CHECK (jsonb_typeof(aangepaste_code_json) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_sites'::regclass
      AND conname = 'chk_sitebouwer_sites_privacy_inst_obj'
  ) THEN
    ALTER TABLE app.sitebouwer_sites
      ADD CONSTRAINT chk_sitebouwer_sites_privacy_inst_obj
      CHECK (jsonb_typeof(privacy_instellingen_json) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_formulieren'::regclass
      AND conname = 'chk_sitebouwer_formulieren_regels_arr'
  ) THEN
    ALTER TABLE app.sitebouwer_formulieren
      ADD CONSTRAINT chk_sitebouwer_formulieren_regels_arr
      CHECK (jsonb_typeof(voorwaardelijke_regels_json) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_media'::regclass
      AND conname = 'chk_sitebouwer_media_tags_arr'
  ) THEN
    ALTER TABLE app.sitebouwer_media
      ADD CONSTRAINT chk_sitebouwer_media_tags_arr
      CHECK (jsonb_typeof(tags_json) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_media'::regclass
      AND conname = 'chk_sitebouwer_media_focal_obj'
  ) THEN
    ALTER TABLE app.sitebouwer_media
      ADD CONSTRAINT chk_sitebouwer_media_focal_obj
      CHECK (jsonb_typeof(focal_point_json) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.sitebouwer_media'::regclass
      AND conname = 'chk_sitebouwer_media_bewerkingen_obj'
  ) THEN
    ALTER TABLE app.sitebouwer_media
      ADD CONSTRAINT chk_sitebouwer_media_bewerkingen_obj
      CHECK (jsonb_typeof(bewerkingen_json) = 'object');
  END IF;
END $$;

-- 3) Нова таблиця: статті блогу сайту.
CREATE TABLE IF NOT EXISTS app.sitebouwer_blog_berichten (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  slug text NOT NULL CHECK (char_length(slug) BETWEEN 1 AND 180),
  titel text NOT NULL,
  samenvatting text NOT NULL DEFAULT '',
  inhoud_html text NOT NULL DEFAULT '',
  omslag_media_url text NOT NULL DEFAULT '',
  auteur_naam text NOT NULL DEFAULT '',
  categorie text NOT NULL DEFAULT '',
  tags_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags_json) = 'array'),
  leestijd_min integer NOT NULL DEFAULT 1 CHECK (leestijd_min >= 0),
  weergaven integer NOT NULL DEFAULT 0 CHECK (weergaven >= 0),
  likes integer NOT NULL DEFAULT 0 CHECK (likes >= 0),
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'gepubliceerd')),
  gepubliceerd_op timestamptz,
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, slug)
);

-- 4) Нова таблиця: коментарі до статей блогу з премодерацією.
CREATE TABLE IF NOT EXISTS app.sitebouwer_blog_reacties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  bericht_id uuid NOT NULL REFERENCES app.sitebouwer_blog_berichten(id) ON DELETE CASCADE,
  auteur_naam text NOT NULL DEFAULT '',
  auteur_email text NOT NULL DEFAULT '',
  inhoud text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'in_afwachting' CHECK (status IN ('in_afwachting', 'goedgekeurd', 'spam')),
  aangemaakt_op timestamptz NOT NULL DEFAULT now()
);

-- 5) Нова таблиця: візуальні потоки автоматизацій сайту.
CREATE TABLE IF NOT EXISTS app.sitebouwer_automatiseringen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  naam text NOT NULL,
  actief boolean NOT NULL DEFAULT true,
  trigger_soort text NOT NULL DEFAULT 'formulier_inzending',
  trigger_config_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(trigger_config_json) = 'object'),
  knopen_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(knopen_json) = 'array'),
  randen_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(randen_json) = 'array'),
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  uitvoeringen_teller integer NOT NULL DEFAULT 0 CHECK (uitvoeringen_teller >= 0),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

-- 6) Нова таблиця: журнал запусків автоматизацій сайту.
CREATE TABLE IF NOT EXISTS app.sitebouwer_automatisering_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  automatisering_id uuid NOT NULL REFERENCES app.sitebouwer_automatiseringen(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'bezig' CHECK (status IN ('bezig', 'geslaagd', 'mislukt', 'overgeslagen')),
  bron_gebeurtenis text NOT NULL DEFAULT '',
  stappen_log_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stappen_log_json) = 'array'),
  fout_tekst text NOT NULL DEFAULT '',
  gestart_op timestamptz NOT NULL DEFAULT now(),
  voltooid_op timestamptz
);

-- 7) Нова таблиця: приватна щоденна статистика відвідувань без збереження сирих мережевих адрес.
CREATE TABLE IF NOT EXISTS app.sitebouwer_bezoeken_statistiek (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  dag date NOT NULL DEFAULT CURRENT_DATE,
  pad text NOT NULL DEFAULT '/',
  apparaat text NOT NULL DEFAULT 'computer' CHECK (apparaat IN ('computer', 'tablet', 'telefoon')),
  verwijzer_domein text NOT NULL DEFAULT '',
  weergaven_teller integer NOT NULL DEFAULT 0 CHECK (weergaven_teller >= 0),
  unieke_sessies_hash_teller integer NOT NULL DEFAULT 0 CHECK (unieke_sessies_hash_teller >= 0),
  UNIQUE (site_id, dag, pad, apparaat, verwijzer_domein)
);

-- 8) Індекси для швидкого відбору в межах сайту й ізольованого простору (user_id, ruimte).
CREATE INDEX IF NOT EXISTS idx_sitebouwer_media_map
  ON app.sitebouwer_media (site_id, map_pad)
  WHERE verwijderd_op IS NULL;

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_berichten_site_status
  ON app.sitebouwer_blog_berichten (site_id, status, gepubliceerd_op DESC, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_berichten_eigenaar
  ON app.sitebouwer_blog_berichten (user_id, ruimte, site_id);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_berichten_categorie
  ON app.sitebouwer_blog_berichten (site_id, categorie)
  WHERE status = 'gepubliceerd';

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_reacties_bericht
  ON app.sitebouwer_blog_reacties (bericht_id, status, aangemaakt_op ASC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_reacties_eigenaar
  ON app.sitebouwer_blog_reacties (user_id, ruimte, site_id);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_automatiseringen_site_actief
  ON app.sitebouwer_automatiseringen (site_id, actief, trigger_soort);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_automatiseringen_eigenaar
  ON app.sitebouwer_automatiseringen (user_id, ruimte, site_id);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_automatisering_runs_auto
  ON app.sitebouwer_automatisering_runs (automatisering_id, gestart_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_automatisering_runs_eigenaar
  ON app.sitebouwer_automatisering_runs (user_id, ruimte, site_id, status);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_bezoeken_statistiek_site_dag
  ON app.sitebouwer_bezoeken_statistiek (site_id, dag DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_bezoeken_statistiek_eigenaar
  ON app.sitebouwer_bezoeken_statistiek (user_id, ruimte, site_id, dag DESC);

-- 9) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte) на всіх 5 нових таблицях.
REVOKE ALL ON TABLE
  app.sitebouwer_blog_berichten,
  app.sitebouwer_blog_reacties,
  app.sitebouwer_automatiseringen,
  app.sitebouwer_automatisering_runs,
  app.sitebouwer_bezoeken_statistiek
FROM PUBLIC;

ALTER TABLE app.sitebouwer_blog_berichten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_blog_berichten FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_blog_berichten_eigen ON app.sitebouwer_blog_berichten;
CREATE POLICY sitebouwer_blog_berichten_eigen ON app.sitebouwer_blog_berichten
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

ALTER TABLE app.sitebouwer_blog_reacties ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_blog_reacties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_blog_reacties_eigen ON app.sitebouwer_blog_reacties;
CREATE POLICY sitebouwer_blog_reacties_eigen ON app.sitebouwer_blog_reacties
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

ALTER TABLE app.sitebouwer_automatiseringen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_automatiseringen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_automatiseringen_eigen ON app.sitebouwer_automatiseringen;
CREATE POLICY sitebouwer_automatiseringen_eigen ON app.sitebouwer_automatiseringen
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

ALTER TABLE app.sitebouwer_automatisering_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_automatisering_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_automatisering_runs_eigen ON app.sitebouwer_automatisering_runs;
CREATE POLICY sitebouwer_automatisering_runs_eigen ON app.sitebouwer_automatisering_runs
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

ALTER TABLE app.sitebouwer_bezoeken_statistiek ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_bezoeken_statistiek FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_bezoeken_statistiek_eigen ON app.sitebouwer_bezoeken_statistiek;
CREATE POLICY sitebouwer_bezoeken_statistiek_eigen ON app.sitebouwer_bezoeken_statistiek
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

-- 10) Ідемпотентні права для ролей застосунку та системи.
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_blog_berichten,
      app.sitebouwer_blog_reacties,
      app.sitebouwer_automatiseringen,
      app.sitebouwer_automatisering_runs,
      app.sitebouwer_bezoeken_statistiek
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_blog_berichten,
      app.sitebouwer_blog_reacties,
      app.sitebouwer_automatiseringen,
      app.sitebouwer_automatisering_runs,
      app.sitebouwer_bezoeken_statistiek
    TO mijnruimte_system;
  END IF;
END $r$;
