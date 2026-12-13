-- 0377 — Форма зворотного зв’язку та міні-довідка SiteBouwer (HULPFORM-001): прапорець, сховище звернень і зв’язок із CRM та Центром сповіщень під FORCE RLS.
-- 0377 — Feedbackformulier en mini-help van SiteBouwer (HULPFORM-001): functievlag, aanvragenopslag en koppeling met CRM en Meldingencentrum onder FORCE RLS.

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001 / VLAG-002).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'sitebouwer-hulp-v1',
  'Міні-довідка та форма зворотного зв’язку SiteBouwer із миттєвим мостом у CRM, Пошту й Центр сповіщень. | Mini-help en feedbackformulier in SiteBouwer met directe koppeling naar CRM, Post en Meldingencentrum.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Таблиця звернень міні-довідки та зворотного зв’язку SiteBouwer.
CREATE TABLE IF NOT EXISTS app.sitebouwer_hulpvragen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  site_id uuid REFERENCES app.sitebouwer_sites(id) ON DELETE CASCADE,
  klant_id text NOT NULL DEFAULT '',
  afzender_naam text NOT NULL DEFAULT '',
  afzender_email text NOT NULL DEFAULT '',
  onderwerp text NOT NULL DEFAULT '',
  vraag_tekst text NOT NULL DEFAULT '',
  ai_antwoord text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'nieuw' CHECK (status IN ('nieuw', 'gelezen', 'beantwoord', 'afgehandeld', 'spam')),
  melding_event_id text NOT NULL DEFAULT '',
  crm_status text NOT NULL DEFAULT 'niet_geprobeerd' CHECK (crm_status IN ('gekoppeld', 'kluis_gesloten', 'overgeslagen', 'fout', 'niet_geprobeerd')),
  klant_href text NOT NULL DEFAULT '',
  bron_pad text NOT NULL DEFAULT '/',
  ip_hash text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_hulpvragen_eigenaar
  ON app.sitebouwer_hulpvragen (user_id, ruimte, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_hulpvragen_site
  ON app.sitebouwer_hulpvragen (site_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_hulpvragen_email
  ON app.sitebouwer_hulpvragen (user_id, ruimte, lower(afzender_email));

-- 3) Зворотний зв’язок заявок форм v4 із карткою клієнта CRM та подією Центру сповіщень (лише додавання колонок зі стандартним значенням).
ALTER TABLE app.sitebouwer_inzendingen ADD COLUMN IF NOT EXISTS klant_id text NOT NULL DEFAULT '';
ALTER TABLE app.sitebouwer_inzendingen ADD COLUMN IF NOT EXISTS melding_event_id text NOT NULL DEFAULT '';

-- 4) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.sitebouwer_hulpvragen FROM PUBLIC;
ALTER TABLE app.sitebouwer_hulpvragen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_hulpvragen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_hulpvragen_eigen ON app.sitebouwer_hulpvragen;
CREATE POLICY sitebouwer_hulpvragen_eigen ON app.sitebouwer_hulpvragen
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_hulpvragen TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.sitebouwer_hulpvragen TO mijnruimte_system;
  END IF;
END $r$;
