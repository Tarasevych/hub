-- 0372 — SiteBouwer (Етап 3): перенаправлення 301/302 та прив’язка власних доменів (vitrine) під суворим FORCE RLS.
-- 0372 — SiteBouwer (fase 3): 301/302-omleidingen en eigen-domeinkoppelingen (vitrine) onder strikte FORCE RLS.

-- 1) Правила перенаправлення (301/302) для опублікованих сайтів.
CREATE TABLE IF NOT EXISTS app.sitebouwer_redirects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  van_pad text NOT NULL,
  naar_pad text NOT NULL,
  status_code integer NOT NULL DEFAULT 301 CHECK (status_code IN (301, 302)),
  taal_code text NOT NULL DEFAULT '',
  actief boolean NOT NULL DEFAULT true,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, van_pad)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_redirects_site
  ON app.sitebouwer_redirects (site_id, actief, van_pad);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_redirects_eigenaar
  ON app.sitebouwer_redirects (user_id, ruimte, site_id);

-- 2) Прив’язка власних доменів і піддоменів до опублікованої вітрини (DOMEIN-001 vitrine).
CREATE TABLE IF NOT EXISTS app.sitebouwer_domein_koppelingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  domein_host text NOT NULL UNIQUE,
  is_primair boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'wacht', 'uit')),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_domein_koppelingen_eigenaar
  ON app.sitebouwer_domein_koppelingen (user_id, ruimte, site_id);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_domein_koppelingen_site
  ON app.sitebouwer_domein_koppelingen (site_id, is_primair);

-- 3) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_redirects FROM PUBLIC;
ALTER TABLE app.sitebouwer_redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_redirects FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_redirects_eigen ON app.sitebouwer_redirects;
CREATE POLICY sitebouwer_redirects_eigen ON app.sitebouwer_redirects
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

REVOKE ALL ON TABLE app.sitebouwer_domein_koppelingen FROM PUBLIC;
ALTER TABLE app.sitebouwer_domein_koppelingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_domein_koppelingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_domein_koppelingen_eigen ON app.sitebouwer_domein_koppelingen;
CREATE POLICY sitebouwer_domein_koppelingen_eigen ON app.sitebouwer_domein_koppelingen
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

-- 4) Ідемпотентні права для ролей застосунку та системи.
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_redirects,
      app.sitebouwer_domein_koppelingen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_redirects,
      app.sitebouwer_domein_koppelingen
    TO mijnruimte_system;
  END IF;
END $r$;
