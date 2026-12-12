-- 0382 — UITROL-006: адміністративний чат коментарів випусків R1–R14 під прапорцем uitrol-opmerkingen-v1 (12.12.2026).
-- 0382 — UITROL-006: administratieve uitrolopmerkingen R1–R14 achter functievlag uitrol-opmerkingen-v1 (12-12-2026).

-- 1) Прапорець можливості (типово вимкнений згідно з VLAG-001 / VLAG-002).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'uitrol-opmerkingen-v1',
  'Адміністративний чат коментарів випусків: повнотекстовий пошук між випусками, повна історія правок, підписаний журнал прочитання, присутність, захист від спаму, ескалація за строком відповіді та клавіатурні скорочення. | Administratieve uitrolopmerkingen met zoeken over uitrollen, volledige bewerkingsgeschiedenis, ondertekend leesbewijs, aanwezigheid, spambeveiliging, SLA-escalatie en sneltoetsen.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Основна таблиця коментарів випусків (R1–R14, м’яке видалення з аудит-позначкою, відкладена публікація, позначка модерації та ескалація).
CREATE TABLE IF NOT EXISTS app.uitrol_opmerkingen (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  uitrol_sleutel      text        NOT NULL CHECK (char_length(uitrol_sleutel) BETWEEN 1 AND 120),
  versie              text        NOT NULL DEFAULT '' CHECK (char_length(versie) <= 64),
  auteur_id           text        NOT NULL CHECK (auteur_id <> ''),
  auteur_naam         text        NOT NULL DEFAULT '' CHECK (char_length(auteur_naam) <= 160),
  auteur_rol          text        NOT NULL DEFAULT 'owner' CHECK (auteur_rol IN ('owner', 'admin', 'moderator', 'user')),
  toon                text        NOT NULL DEFAULT 'note' CHECK (toon IN ('note', 'ok', 'warn', 'danger', 'idea')),
  tekst               text        NOT NULL CHECK (char_length(tekst) BETWEEN 1 AND 12000),
  antwoord_op_id      uuid        NULL REFERENCES app.uitrol_opmerkingen(id) ON DELETE SET NULL,
  citaat_tekst        text        NOT NULL DEFAULT '' CHECK (char_length(citaat_tekst) <= 2000),
  bijlagen            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(bijlagen) = 'array'),
  takenlijst          jsonb       NULL,
  vastgezet           boolean     NOT NULL DEFAULT false,
  gepland_voor        timestamptz NULL,
  geplaatst_op        timestamptz NOT NULL DEFAULT now(),
  bewerkt_op          timestamptz NULL,
  verwijderd_op       timestamptz NULL,
  verwijderd_door     text        NULL,
  moderatie_vlag      boolean     NOT NULL DEFAULT false,
  moderatie_door      text        NULL,
  sla_afgehandeld_door text       NULL,
  sla_afgehandeld_op  timestamptz NULL,
  escalatie_rol       text        NULL CHECK (escalatie_rol IS NULL OR escalatie_rol IN ('moderator', 'admin', 'owner')),
  escalatie_op        timestamptz NULL
);

CREATE INDEX IF NOT EXISTS uitrol_opmerkingen_sleutel_tijd_idx
  ON app.uitrol_opmerkingen (uitrol_sleutel, geplaatst_op ASC);

CREATE INDEX IF NOT EXISTS uitrol_opmerkingen_sla_idx
  ON app.uitrol_opmerkingen (toon, geplaatst_op ASC)
  WHERE verwijderd_op IS NULL AND sla_afgehandeld_op IS NULL;

CREATE INDEX IF NOT EXISTS uitrol_opmerkingen_zoek_idx
  ON app.uitrol_opmerkingen USING gin (to_tsvector('simple', coalesce(tekst, '') || ' ' || coalesce(auteur_naam, '') || ' ' || coalesce(versie, '')));

-- 3) Незмінна історія попередніх версій коментарів (R8).
CREATE TABLE IF NOT EXISTS app.uitrol_opmerking_versies (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  opmerking_id    uuid        NOT NULL REFERENCES app.uitrol_opmerkingen(id) ON DELETE CASCADE,
  versie_nr       integer     NOT NULL CHECK (versie_nr >= 1),
  oude_tekst      text        NOT NULL CHECK (char_length(oude_tekst) BETWEEN 1 AND 12000),
  oude_toon       text        NOT NULL DEFAULT 'note' CHECK (oude_toon IN ('note', 'ok', 'warn', 'danger', 'idea')),
  bewerkt_door    text        NOT NULL CHECK (bewerkt_door <> ''),
  bewaard_op      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opmerking_id, versie_nr)
);

CREATE INDEX IF NOT EXISTS uitrol_opmerking_versies_opmerking_idx
  ON app.uitrol_opmerking_versies (opmerking_id, versie_nr ASC);

-- 4) Емодзі-реакції учасників на коментарі.
CREATE TABLE IF NOT EXISTS app.uitrol_opmerking_reacties (
  opmerking_id    uuid        NOT NULL REFERENCES app.uitrol_opmerkingen(id) ON DELETE CASCADE,
  gebruiker_id    text        NOT NULL CHECK (gebruiker_id <> ''),
  gebruiker_naam  text        NOT NULL DEFAULT '' CHECK (char_length(gebruiker_naam) <= 160),
  emoji           text        NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 24),
  aangemaakt_op   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (opmerking_id, gebruiker_id, emoji)
);

-- 5) Квитанції прочитання коментарів для аудиту (R8).
CREATE TABLE IF NOT EXISTS app.uitrol_opmerking_gelezen (
  opmerking_id    uuid        NOT NULL REFERENCES app.uitrol_opmerkingen(id) ON DELETE CASCADE,
  gebruiker_id    text        NOT NULL CHECK (gebruiker_id <> ''),
  gebruiker_naam  text        NOT NULL DEFAULT '' CHECK (char_length(gebruiker_naam) <= 160),
  gebruiker_rol   text        NOT NULL DEFAULT 'owner' CHECK (gebruiker_rol IN ('owner', 'admin', 'moderator', 'user')),
  gelezen_op      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (opmerking_id, gebruiker_id)
);

-- 6) Налаштування гілки обговорення та чернетки між пристроями (R9, R10).
CREATE TABLE IF NOT EXISTS app.uitrol_discussie_instellingen (
  uitrol_sleutel      text        PRIMARY KEY CHECK (char_length(uitrol_sleutel) BETWEEN 1 AND 120),
  vertraagd_seconden  integer     NOT NULL DEFAULT 0 CHECK (vertraagd_seconden IN (0, 10, 30, 60, 120)),
  gedempte_deelnemers jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(gedempte_deelnemers) = 'array'),
  kopieer_beveiligd   boolean     NOT NULL DEFAULT false,
  concepten           jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(concepten) = 'object'),
  bijgewerkt_op       timestamptz NOT NULL DEFAULT now()
);

-- 7) Суворий захист доступу на рівні рядків (FORCE RLS: лише системна роль адміністративного контуру).
REVOKE ALL ON TABLE
  app.uitrol_opmerkingen,
  app.uitrol_opmerking_versies,
  app.uitrol_opmerking_reacties,
  app.uitrol_opmerking_gelezen,
  app.uitrol_discussie_instellingen
FROM PUBLIC;

ALTER TABLE app.uitrol_opmerkingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_opmerkingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uitrol_opmerkingen_systeem ON app.uitrol_opmerkingen;
CREATE POLICY uitrol_opmerkingen_systeem ON app.uitrol_opmerkingen
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

ALTER TABLE app.uitrol_opmerking_versies ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_opmerking_versies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uitrol_opmerking_versies_systeem ON app.uitrol_opmerking_versies;
CREATE POLICY uitrol_opmerking_versies_systeem ON app.uitrol_opmerking_versies
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

ALTER TABLE app.uitrol_opmerking_reacties ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_opmerking_reacties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uitrol_opmerking_reacties_systeem ON app.uitrol_opmerking_reacties;
CREATE POLICY uitrol_opmerking_reacties_systeem ON app.uitrol_opmerking_reacties
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

ALTER TABLE app.uitrol_opmerking_gelezen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_opmerking_gelezen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uitrol_opmerking_gelezen_systeem ON app.uitrol_opmerking_gelezen;
CREATE POLICY uitrol_opmerking_gelezen_systeem ON app.uitrol_opmerking_gelezen
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

ALTER TABLE app.uitrol_discussie_instellingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_discussie_instellingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uitrol_discussie_instellingen_systeem ON app.uitrol_discussie_instellingen;
CREATE POLICY uitrol_discussie_instellingen_systeem ON app.uitrol_discussie_instellingen
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');
