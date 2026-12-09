-- 0378 — Вітрина товарів та послуг у SiteBouwer (AANBOD-001): картка пропозиції з переходом у CRM або бронювання, під FORCE RLS.
-- 0378 — Aanbodkaart voor producten/diensten in SiteBouwer (AANBOD-001) met koppeling naar CRM of afspraak, onder FORCE RLS.

-- 1) Прапорець функції (типово вимкнений для безпечного поетапного запуску).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage, gebruikers)
VALUES (
  'sitebouwer-aanbod-v1',
  'Вітрина товарів та послуг у SiteBouwer без окремого магазину з переходом у CRM або бронювання',
  false,
  false,
  0,
  '[]'::jsonb
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Таблиця карток пропозицій (товарів та послуг) сайту під суворим FORCE RLS за (user_id, ruimte).
CREATE TABLE IF NOT EXISTS app.sitebouwer_aanbod_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid NOT NULL REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?$'),
  titel text NOT NULL,
  samenvatting text NOT NULL DEFAULT '',
  soort text NOT NULL DEFAULT 'dienst' CHECK (soort IN ('product', 'dienst')),
  prijs_cent integer NOT NULL DEFAULT 0 CHECK (prijs_cent >= 0),
  valuta text NOT NULL DEFAULT 'EUR' CHECK (valuta ~ '^[A-Z]{3}$'),
  bestel_doel text NOT NULL DEFAULT 'crm' CHECK (bestel_doel IN ('crm', 'afspraak')),
  afspraak_slug text NOT NULL DEFAULT '',
  actief boolean NOT NULL DEFAULT true,
  volgorde integer NOT NULL DEFAULT 0,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_aanbod_site_actief
  ON app.sitebouwer_aanbod_items (site_id, actief, volgorde, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_aanbod_eigenaar
  ON app.sitebouwer_aanbod_items (user_id, ruimte, site_id);

-- 3) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_aanbod_items FROM PUBLIC;
ALTER TABLE app.sitebouwer_aanbod_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_aanbod_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_aanbod_items_eigen ON app.sitebouwer_aanbod_items;
CREATE POLICY sitebouwer_aanbod_items_eigen ON app.sitebouwer_aanbod_items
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_aanbod_items TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_aanbod_items TO mijnruimte_system;
  END IF;
END $r$;
