-- 0370 — Конструктор сайтів і сторінок SiteBouwer (SITEBOUWER-001, Етап 1): прапорець, сайти, сторінки та ревізії під FORCE RLS.
-- 0370 — Site- en paginabouwer SiteBouwer (SITEBOUWER-001, fase 1): schakelaar, sites, pagina's en revisies onder FORCE RLS.

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'sitebouwer-v1',
  'Візуальний конструктор сайтів і сторінок у стилі Wix Harmony (Етап 1: полотно, ШІ-майстер, пісочниця, аудит і експорт). | Visuele site- en paginabouwer in Wix Harmony-stijl (fase 1: doek, AI-assistent, zandbak, controle en export).',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Сайти конструктора.
CREATE TABLE IF NOT EXISTS app.sitebouwer_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{1,46}[a-z0-9])?$'),
  titel text NOT NULL,
  beschrijving text NOT NULL DEFAULT '',
  taal text NOT NULL DEFAULT 'uk' CHECK (taal IN ('uk', 'nl')),
  thema_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(thema_json) = 'object'),
  masters_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(masters_json) = 'object'),
  gepubliceerde_revisie_id uuid,
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'gepubliceerd', 'gearchiveerd')),
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_sites_eigenaar
  ON app.sitebouwer_sites (user_id, ruimte, bijgewerkt_op DESC);

-- 3) Сторінки сайту.
CREATE TABLE IF NOT EXISTS app.sitebouwer_paginas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  pad text NOT NULL,
  titel text NOT NULL,
  volgorde integer NOT NULL DEFAULT 0,
  is_home boolean NOT NULL DEFAULT false,
  is_404 boolean NOT NULL DEFAULT false,
  seo_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(seo_json) = 'object'),
  secties_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(secties_json) = 'array'),
  versie integer NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, pad)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_paginas_volgorde
  ON app.sitebouwer_paginas (site_id, volgorde);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_paginas_eigenaar
  ON app.sitebouwer_paginas (user_id, ruimte, site_id);

-- 4) Незмінні знімки ревізій (ручне збереження, ШІ, публікація).
CREATE TABLE IF NOT EXISTS app.sitebouwer_revisies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bron text NOT NULL DEFAULT 'handmatig' CHECK (bron IN ('handmatig', 'ai', 'publicatie')),
  omschrijving text NOT NULL DEFAULT '',
  document_json jsonb NOT NULL CHECK (jsonb_typeof(document_json) = 'object'),
  aangemaakt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_revisies_site
  ON app.sitebouwer_revisies (site_id, aangemaakt_op DESC);

-- 5) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_sites FROM PUBLIC;
ALTER TABLE app.sitebouwer_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_sites FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_sites_eigen ON app.sitebouwer_sites;
CREATE POLICY sitebouwer_sites_eigen ON app.sitebouwer_sites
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

REVOKE ALL ON TABLE app.sitebouwer_paginas FROM PUBLIC;
ALTER TABLE app.sitebouwer_paginas ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_paginas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_paginas_eigen ON app.sitebouwer_paginas;
CREATE POLICY sitebouwer_paginas_eigen ON app.sitebouwer_paginas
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

REVOKE ALL ON TABLE app.sitebouwer_revisies FROM PUBLIC;
ALTER TABLE app.sitebouwer_revisies ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_revisies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_revisies_eigen ON app.sitebouwer_revisies;
CREATE POLICY sitebouwer_revisies_eigen ON app.sitebouwer_revisies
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
      app.sitebouwer_sites,
      app.sitebouwer_paginas,
      app.sitebouwer_revisies
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_sites,
      app.sitebouwer_paginas,
      app.sitebouwer_revisies
    TO mijnruimte_system;
  END IF;
END $r$;
