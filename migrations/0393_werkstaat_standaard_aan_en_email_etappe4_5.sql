-- 0393 — Увімкнення наскрізної неперервності робочого стану (werkstaat-continuiteit-v1),
-- збереження порожніх тек бібліотеки медіа конструктора сайтів та таблиці Етапів 4–5 ADR-001
-- (аварійна заморозка каналу доставки, поріг неактивності пристроїв, ротація ключів DKIM і захист від чужих реєстрацій).
-- 0393 — Standaard inschakeling van werkstaat-continuiteit-v1, persistente lege mediamappen in SiteBouwer
-- en tabellen voor ADR-001 Etappes 4–5 (noodbevriezing, inactiviteitsdrempel, DKIM-sleutelrotatie en registratieblokkades).

-- 1) Увімкнення прапорця наскрізної пам’яті стану між піддоменами й пристроями за правилом VLAG-001.
UPDATE app.feature_flags
SET aan = true,
    standaard = true
WHERE sleutel = 'werkstaat-continuiteit-v1'
  AND gearchiveerd_op IS NULL;

-- 2) Серверне збереження порожніх тек у бібліотеці медіа конструктора сайтів (SITEBOUWER).
ALTER TABLE app.sitebouwer_sites
  ADD COLUMN IF NOT EXISTS media_mappen_json jsonb NOT NULL DEFAULT '["/","/held","/blog","/producten"]'::jsonb;

DO $chk_mappen$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_sitebouwer_sites_media_mappen_array'
      AND conrelid = 'app.sitebouwer_sites'::regclass
  ) THEN
    ALTER TABLE app.sitebouwer_sites
      ADD CONSTRAINT chk_sitebouwer_sites_media_mappen_array
      CHECK (jsonb_typeof(media_mappen_json) = 'array');
  END IF;
END $chk_mappen$;

-- 3) Стан керування поштовим каналом доставки (ADR-001 §5.1–5.2, §9.3, §10.8):
-- аварійна заморозка черги, поріг неактивності пристроїв (типово 90 днів), режим новачка та лічильник послідовних збоїв.
CREATE TABLE IF NOT EXISTS app.email_kanaal_bestuur (
  id                     text        PRIMARY KEY DEFAULT 'globaal' CHECK (id = 'globaal'),
  kanaal_bevroren        boolean     NOT NULL DEFAULT false,
  bevroren_op            timestamptz,
  bevroren_door          text        NOT NULL DEFAULT '' CHECK (length(bevroren_door) <= 120),
  bevroren_reden         text        NOT NULL DEFAULT '' CHECK (length(bevroren_reden) <= 300),
  inactief_dagen         smallint    NOT NULL DEFAULT 90 CHECK (inactief_dagen BETWEEN 7 AND 730),
  beginner_modus         boolean     NOT NULL DEFAULT true,
  opeenvolgende_fouten   smallint    NOT NULL DEFAULT 0 CHECK (opeenvolgende_fouten >= 0),
  laatste_alarm_op       timestamptz,
  bijgewerkt_op          timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app.email_kanaal_bestuur (id)
VALUES ('globaal')
ON CONFLICT (id) DO NOTHING;

-- 4) Життєвий цикл і ротація ключів підпису DKIM із 48-годинним вікном перевірки старого ключа (ADR-001 §5.2 п.4).
CREATE TABLE IF NOT EXISTS app.email_dkim_sleutels (
  selector               text        PRIMARY KEY CHECK (selector ~ '^[a-z0-9]{4,32}$'),
  domein                 text        NOT NULL DEFAULT 'bevestiging.id.tarasevych.com' CHECK (length(domein) BETWEEN 4 AND 190),
  algoritme              text        NOT NULL DEFAULT 'ed25519-sha256' CHECK (algoritme IN ('ed25519-sha256', 'rsa-sha256')),
  publieke_sleutel_txt   text        NOT NULL CHECK (length(publieke_sleutel_txt) BETWEEN 16 AND 2048),
  prive_sleutel_enc      text        NOT NULL,
  key_version            smallint    NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  status                 text        NOT NULL DEFAULT 'wacht_op_dns' CHECK (
    status IN ('wacht_op_dns', 'actief', 'verificatie_48u', 'ingetrokken')
  ),
  dns_geverifieerd_op    timestamptz,
  geactiveerd_op         timestamptz,
  behouden_tot           timestamptz,
  aangemaakt_door        text        NOT NULL DEFAULT '' CHECK (length(aangemaakt_door) <= 120),
  aangemaakt_op          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_dkim_sleutels_status
  ON app.email_dkim_sleutels (status, aangemaakt_op DESC);

-- 5) Тимчасова відмова від повторних реєстраційних листів на 30 днів після «Це не я» у сцені registratie (ADR-001 §10.7).
CREATE TABLE IF NOT EXISTS app.email_registratie_blokkades (
  doel_email_hash        text        PRIMARY KEY CHECK (length(doel_email_hash) BETWEEN 32 AND 128),
  geblokkeerd_tot        timestamptz NOT NULL,
  aangemaakt_op          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_registratie_blokkades_verloopt
  ON app.email_registratie_blokkades (geblokkeerd_tot);

-- 6) Сувора ізоляція доступу (FORCE RLS, виключно системна роль mijnruimte_system, як у 0387).
REVOKE ALL ON TABLE
  app.email_kanaal_bestuur,
  app.email_dkim_sleutels,
  app.email_registratie_blokkades
FROM PUBLIC;

ALTER TABLE app.email_kanaal_bestuur ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_kanaal_bestuur FORCE ROW LEVEL SECURITY;
ALTER TABLE app.email_dkim_sleutels ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_dkim_sleutels FORCE ROW LEVEL SECURITY;
ALTER TABLE app.email_registratie_blokkades ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_registratie_blokkades FORCE ROW LEVEL SECURITY;

DO $pol$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'email_kanaal_bestuur',
    'email_dkim_sleutels',
    'email_registratie_blokkades'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'app' AND tablename = t AND policyname = t || '_systeem_alleen'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON app.%I USING (current_user::text <> ''mijnruimte_app'') WITH CHECK (current_user::text <> ''mijnruimte_app'')',
        t || '_systeem_alleen',
        t
      );
    END IF;
  END LOOP;
END $pol$;

DO $rollen$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    REVOKE ALL ON
      app.email_kanaal_bestuur,
      app.email_dkim_sleutels,
      app.email_registratie_blokkades
    FROM mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.email_kanaal_bestuur,
      app.email_dkim_sleutels,
      app.email_registratie_blokkades
    TO mijnruimte_system;
  END IF;
END $rollen$;
