-- 0384 — SiteBouwer vNext (SITEBOUWER-009, Блок 5): розширені форми (тестовий режим), блог, коментарі та візуальні автоматизації (DAG + cron) під FORCE RLS.
-- 0384 — SiteBouwer vNext (SITEBOUWER-009, blok 5): formulier-testmodus, ingebouwde blog, reacties en visuele automatiseringen (DAG + cron) onder FORCE RLS.

-- 1) Позначка тестового режиму для безпечних перевірок форм у попередньому перегляді без витоку у CRM.
ALTER TABLE app.sitebouwer_inzendingen
  ADD COLUMN IF NOT EXISTS is_test_modus boolean NOT NULL DEFAULT false;

-- 2) Налаштування вбудованого блогу на рівні сайту.
ALTER TABLE app.sitebouwer_sites
  ADD COLUMN IF NOT EXISTS blog_instellingen_json jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3) Таблиця статей блогу (чернетка / опубліковано, категорії, теги, час читання, перегляди, вподобання, пропозиції та бронювання).
CREATE TABLE IF NOT EXISTS app.sitebouwer_blog_berichten (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]([a-z0-9_-]{0,98}[a-z0-9])?$'),
  titel text NOT NULL,
  samenvatting text NOT NULL DEFAULT '',
  inhoud_html text NOT NULL DEFAULT '',
  omslag_url text NOT NULL DEFAULT '',
  auteur_naam text NOT NULL DEFAULT '',
  categorie text NOT NULL DEFAULT 'algemeen',
  tags_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tags_json) = 'array'),
  aanbod_slugs_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(aanbod_slugs_json) = 'array'),
  afspraak_slug text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'gepubliceerd')),
  leestijd_min integer NOT NULL DEFAULT 1 CHECK (leestijd_min >= 1),
  weergaven integer NOT NULL DEFAULT 0 CHECK (weergaven >= 0),
  likes integer NOT NULL DEFAULT 0 CHECK (likes >= 0),
  gepubliceerd_op timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_berichten_site
  ON app.sitebouwer_blog_berichten (site_id, status, gepubliceerd_op DESC, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_berichten_eigenaar
  ON app.sitebouwer_blog_berichten (user_id, ruimte, site_id);

-- 4) Таблиця коментарів та оцінок до статей блогу з модерацією.
CREATE TABLE IF NOT EXISTS app.sitebouwer_blog_reacties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bericht_id uuid NOT NULL REFERENCES app.sitebouwer_blog_berichten(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  auteur_naam text NOT NULL,
  auteur_email text NOT NULL DEFAULT '',
  inhoud text NOT NULL,
  beoordeling integer CHECK (beoordeling IS NULL OR (beoordeling >= 1 AND beoordeling <= 5)),
  status text NOT NULL DEFAULT 'wacht' CHECK (status IN ('wacht', 'goedgekeurd', 'geweigerd', 'spam')),
  ip_hash text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_reacties_bericht
  ON app.sitebouwer_blog_reacties (bericht_id, status, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_blog_reacties_eigenaar
  ON app.sitebouwer_blog_reacties (user_id, ruimte, site_id);

-- 5) Візуальні автоматизації сайту (DAG: тригер -> умова / затримка -> дія).
CREATE TABLE IF NOT EXISTS app.sitebouwer_automatiseringen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  sleutel text NOT NULL CHECK (sleutel ~ '^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?$'),
  titel text NOT NULL,
  omschrijving text NOT NULL DEFAULT '',
  trigger_soort text NOT NULL,
  trigger_config_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(trigger_config_json) = 'object'),
  knopen_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(knopen_json) = 'array'),
  verbindingen_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(verbindingen_json) = 'array'),
  actief boolean NOT NULL DEFAULT true,
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, sleutel)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_automatiseringen_site
  ON app.sitebouwer_automatiseringen (site_id, actief, bijgewerkt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_automatiseringen_eigenaar
  ON app.sitebouwer_automatiseringen (user_id, ruimte, site_id);

-- 6) Черга та журнал запусків автоматизацій (зокрема відкладені вузли vertraging для cron).
CREATE TABLE IF NOT EXISTS app.sitebouwer_automatisering_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  automatisering_id uuid NOT NULL REFERENCES app.sitebouwer_automatiseringen(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  trigger_sleutel text NOT NULL DEFAULT '',
  idempotentie_sleutel text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'wachtend' CHECK (status IN ('wachtend', 'bezig', 'voltooid', 'mislukt', 'geannuleerd')),
  huidige_knoop_id text NOT NULL DEFAULT '',
  context_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(context_json) = 'object'),
  log_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(log_json) = 'array'),
  fout text NOT NULL DEFAULT '',
  uitvoeren_na timestamptz NOT NULL DEFAULT now(),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  afgerond_op timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_auto_runs_due
  ON app.sitebouwer_automatisering_runs (status, uitvoeren_na ASC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_auto_runs_eigenaar
  ON app.sitebouwer_automatisering_runs (user_id, ruimte, site_id, aangemaakt_op DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sitebouwer_auto_runs_idemp
  ON app.sitebouwer_automatisering_runs (automatisering_id, idempotentie_sleutel)
  WHERE idempotentie_sleutel <> '';

-- 7) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_blog_berichten FROM PUBLIC;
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

REVOKE ALL ON TABLE app.sitebouwer_blog_reacties FROM PUBLIC;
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

REVOKE ALL ON TABLE app.sitebouwer_automatiseringen FROM PUBLIC;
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

REVOKE ALL ON TABLE app.sitebouwer_automatisering_runs FROM PUBLIC;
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

-- 8) Ідемпотентні права для ролей застосунку та системи.
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_blog_berichten,
      app.sitebouwer_blog_reacties,
      app.sitebouwer_automatiseringen,
      app.sitebouwer_automatisering_runs
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_blog_berichten,
      app.sitebouwer_blog_reacties,
      app.sitebouwer_automatiseringen,
      app.sitebouwer_automatisering_runs
    TO mijnruimte_system;
  END IF;
END $r$;
