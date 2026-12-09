-- 0375 — AFSPRAAK-001: публічний запис на зустріч, профілі доступності та бронювання з двостороннім звʼязком (Календар, CRM, Центр сповіщень) під FORCE RLS.
-- 0375 — AFSPRAAK-001: publieke afsprakenboeking, beschikbaarheidsprofielen en boekingen met tweerichtingskoppeling (Agenda, CRM, Meldingencentrum) onder FORCE RLS.

-- 1) Прапорець функції (типово вимкнений, правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'afspraak-boeking-v1',
  'Публічний запис на зустріч із двостороннім звʼязком у Календар, CRM та Центр сповіщень. | Publieke afsprakenboeking met tweerichtingskoppeling naar Agenda, CRM en Meldingencentrum.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Профілі доступності для бронювання зустрічей (/afspraak/:slug).
CREATE TABLE IF NOT EXISTS app.afspraak_profielen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{1,46}[a-z0-9])?$'),
  titel text NOT NULL,
  omschrijving text NOT NULL DEFAULT '',
  duur_minuten integer NOT NULL DEFAULT 30 CHECK (duur_minuten BETWEEN 5 AND 480),
  buffer_minuten integer NOT NULL DEFAULT 10 CHECK (buffer_minuten BETWEEN 0 AND 240),
  tijdzone text NOT NULL DEFAULT 'Europe/Kyiv',
  werkdagen_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(werkdagen_json) = 'array'),
  kalender_doel text NOT NULL DEFAULT 'auto' CHECK (kalender_doel IN ('auto', 'google', 'caldav', 'spiegel')),
  kalender_id text NOT NULL DEFAULT 'primary',
  actief boolean NOT NULL DEFAULT true,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_afspraak_profielen_eigenaar
  ON app.afspraak_profielen (user_id, ruimte, actief, aangemaakt_op DESC);

-- 3) Бронювання зустрічей клієнтів і гостей.
CREATE TABLE IF NOT EXISTS app.afspraak_boekingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  profiel_id uuid NOT NULL REFERENCES app.afspraak_profielen(id) ON DELETE CASCADE,
  klant_id uuid NULL,
  agenda_uid text NULL,
  kalender_bron text NULL CHECK (kalender_bron IS NULL OR kalender_bron IN ('spiegel', 'google', 'caldav')),
  status text NOT NULL DEFAULT 'gepland' CHECK (status IN ('gepland', 'bevestigd', 'geannuleerd', 'afgerond')),
  start_tijd timestamptz NOT NULL,
  eind_tijd timestamptz NOT NULL,
  gast_naam text NOT NULL,
  gast_email text NOT NULL,
  notitie text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_afspraak_boekingen_tijd CHECK (eind_tijd > start_tijd)
);

CREATE INDEX IF NOT EXISTS idx_afspraak_boekingen_eigenaar
  ON app.afspraak_boekingen (user_id, ruimte, start_tijd DESC);

CREATE INDEX IF NOT EXISTS idx_afspraak_boekingen_profiel_tijd
  ON app.afspraak_boekingen (profiel_id, status, start_tijd);

CREATE INDEX IF NOT EXISTS idx_afspraak_boekingen_agenda_uid
  ON app.afspraak_boekingen (user_id, agenda_uid)
  WHERE agenda_uid IS NOT NULL;

-- 4) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte).
REVOKE ALL ON TABLE app.afspraak_profielen FROM PUBLIC;
ALTER TABLE app.afspraak_profielen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.afspraak_profielen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS afspraak_profielen_eigen ON app.afspraak_profielen;
CREATE POLICY afspraak_profielen_eigen ON app.afspraak_profielen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id::text = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id::text = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

REVOKE ALL ON TABLE app.afspraak_boekingen FROM PUBLIC;
ALTER TABLE app.afspraak_boekingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.afspraak_boekingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS afspraak_boekingen_eigen ON app.afspraak_boekingen;
CREATE POLICY afspraak_boekingen_eigen ON app.afspraak_boekingen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id::text = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR (
      user_id::text = NULLIF(current_setting('app.user_id', true), '')
      AND ruimte = NULLIF(current_setting('app.ruimte', true), '')
    )
  );

-- 5) Права ролей бази даних (синхронно з migrations/rechten.sql).
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.afspraak_profielen,
      app.afspraak_boekingen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.afspraak_profielen,
      app.afspraak_boekingen
    TO mijnruimte_system;
  END IF;
END $r$;
