-- 0371 — SiteBouwer Етап 2 (SITEBOUWER-002): колекції CMS, записи (чернетка/опубліковано), форми v4 та заявки під FORCE RLS.
-- 0371 — SiteBouwer fase 2 (SITEBOUWER-002): CMS-collecties, items (concept/gepubliceerd), formulieren v4 en inzendingen onder FORCE RLS.

-- 1) Колекції CMS.
CREATE TABLE IF NOT EXISTS app.sitebouwer_cms_collecties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  sleutel text NOT NULL CHECK (sleutel ~ '^[a-z0-9]([a-z0-9_-]{0,46}[a-z0-9])?$'),
  naam text NOT NULL,
  omschrijving text NOT NULL DEFAULT '',
  vertical_id text,
  velden_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(velden_json) = 'array'),
  rechten_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(rechten_json) = 'object'),
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, sleutel)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_cms_collecties_site
  ON app.sitebouwer_cms_collecties (site_id, aangemaakt_op);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_cms_collecties_eigenaar
  ON app.sitebouwer_cms_collecties (user_id, ruimte, site_id);

-- 2) Записи (елементи) колекцій CMS з ізоляцією чернетки й опублікованого знімка.
CREATE TABLE IF NOT EXISTS app.sitebouwer_cms_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collectie_id uuid NOT NULL REFERENCES app.sitebouwer_cms_collecties(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'gepubliceerd')),
  waarden_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(waarden_json) = 'object'),
  gepubliceerde_waarden_json jsonb CHECK (gepubliceerde_waarden_json IS NULL OR jsonb_typeof(gepubliceerde_waarden_json) = 'object'),
  volgorde integer NOT NULL DEFAULT 0,
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  gepubliceerd_op timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_cms_items_collectie
  ON app.sitebouwer_cms_items (collectie_id, status, volgorde, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_cms_items_eigenaar
  ON app.sitebouwer_cms_items (user_id, ruimte, site_id);

-- 3) Схеми форм v4.
CREATE TABLE IF NOT EXISTS app.sitebouwer_formulieren (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  sleutel text NOT NULL CHECK (sleutel ~ '^[a-z0-9]([a-z0-9_-]{0,46}[a-z0-9])?$'),
  titel text NOT NULL,
  omschrijving text NOT NULL DEFAULT '',
  schema_versie integer NOT NULL DEFAULT 4 CHECK (schema_versie = 4),
  velden_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(velden_json) = 'array'),
  stappen_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stappen_json) = 'array'),
  instellingen_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(instellingen_json) = 'object'),
  actief boolean NOT NULL DEFAULT true,
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, sleutel)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_formulieren_site
  ON app.sitebouwer_formulieren (site_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_formulieren_eigenaar
  ON app.sitebouwer_formulieren (user_id, ruimte, site_id);

-- 4) Надіслані заявки з форм (вхідні та відфільтровані).
CREATE TABLE IF NOT EXISTS app.sitebouwer_inzendingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  formulier_id uuid NOT NULL REFERENCES app.sitebouwer_formulieren(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  status text NOT NULL DEFAULT 'nieuw' CHECK (status IN ('nieuw', 'gelezen', 'afgehandeld', 'spam')),
  waarden_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(waarden_json) = 'object'),
  contact_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(contact_json) = 'object'),
  bron_pad text NOT NULL DEFAULT '/',
  ip_hash text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_inzendingen_formulier
  ON app.sitebouwer_inzendingen (formulier_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_inzendingen_eigenaar
  ON app.sitebouwer_inzendingen (user_id, ruimte, site_id, status);

-- 5) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_cms_collecties FROM PUBLIC;
ALTER TABLE app.sitebouwer_cms_collecties ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_cms_collecties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_cms_collecties_eigen ON app.sitebouwer_cms_collecties;
CREATE POLICY sitebouwer_cms_collecties_eigen ON app.sitebouwer_cms_collecties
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

REVOKE ALL ON TABLE app.sitebouwer_cms_items FROM PUBLIC;
ALTER TABLE app.sitebouwer_cms_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_cms_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_cms_items_eigen ON app.sitebouwer_cms_items;
CREATE POLICY sitebouwer_cms_items_eigen ON app.sitebouwer_cms_items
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

REVOKE ALL ON TABLE app.sitebouwer_formulieren FROM PUBLIC;
ALTER TABLE app.sitebouwer_formulieren ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_formulieren FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_formulieren_eigen ON app.sitebouwer_formulieren;
CREATE POLICY sitebouwer_formulieren_eigen ON app.sitebouwer_formulieren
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

REVOKE ALL ON TABLE app.sitebouwer_inzendingen FROM PUBLIC;
ALTER TABLE app.sitebouwer_inzendingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_inzendingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_inzendingen_eigen ON app.sitebouwer_inzendingen;
CREATE POLICY sitebouwer_inzendingen_eigen ON app.sitebouwer_inzendingen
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
      app.sitebouwer_cms_collecties,
      app.sitebouwer_cms_items,
      app.sitebouwer_formulieren,
      app.sitebouwer_inzendingen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_cms_collecties,
      app.sitebouwer_cms_items,
      app.sitebouwer_formulieren,
      app.sitebouwer_inzendingen
    TO mijnruimte_system;
  END IF;
END $r$;
