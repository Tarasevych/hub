-- 0389 — MAILGROEP-001: єдина багатопровайдерна пошта, гнучке ієрархічне групування,
-- метадані відключених скриньок, згорнуті групові розсилки, ліміти та черги сервісів (FORCE RLS).
-- 0389 — MAILGROEP-001: eengemaakte multi-provider mail, flexibele hiërarchische groepering,
-- behouden metadata van ontkoppelde postbussen, samengevouwen groepsverzendingen en aanbiederlimieten.

-- 1) Прапорець функції (типово ВИМКНЕНО за VLAG-001; omschrijving <= 300 символів).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'mail-groepering-v1',
  'Єдина багатопровайдерна пошта з гнучким ієрархічним групуванням, груповими відповідями та лімітами сервісів. | Eengemaakte mail met flexibele hiërarchische groepering, groepsantwoorden en aanbiederlimieten.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Доповнення статусу IMAP/SMTP-підключень для збереження метаданих після відключення.
ALTER TABLE app.mail_imap_koppeling
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'actief';

DO $$
BEGIN
  IF to_regclass('app.mail_imap_koppeling') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'app.mail_imap_koppeling'::regclass
        AND conname = 'chk_mail_imap_koppeling_status'
    ) THEN
    ALTER TABLE app.mail_imap_koppeling
      ADD CONSTRAINT chk_mail_imap_koppeling_status
      CHECK (status IN ('actief', 'ontkoppeld', 'fout'));
  END IF;
END $$;

-- 3) Зв'язок app.mail_queue із груповими відправленнями й транспортом провайдера (Google / Microsoft / SMTP).
ALTER TABLE app.mail_queue
  ADD COLUMN IF NOT EXISTS verzending_id uuid,
  ADD COLUMN IF NOT EXISTS ontvanger_id uuid,
  ADD COLUMN IF NOT EXISTS vervoer_soort text NOT NULL DEFAULT 'google';

CREATE INDEX IF NOT EXISTS mail_queue_verzending_idx
  ON app.mail_queue (user_id, ruimte, verzending_id)
  WHERE verzending_id IS NOT NULL;

-- 4) Користувацьке дерево ієрархічних груп пошти (довільна вкладеність, 0..N належностей, винятки).
CREATE TABLE IF NOT EXISTS app.mail_groepen (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  text        NOT NULL,
  ruimte                   text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  ouder_groep_id           uuid        REFERENCES app.mail_groepen(id) ON DELETE SET NULL,
  naam                     text        NOT NULL CHECK (length(btrim(naam)) BETWEEN 1 AND 120),
  kleur                    text        NOT NULL DEFAULT '#2563eb' CHECK (length(kleur) <= 24),
  icoon                    text        NOT NULL DEFAULT '' CHECK (length(icoon) <= 64),
  beschrijving             text        NOT NULL DEFAULT '' CHECK (length(beschrijving) <= 500),
  filter_json              jsonb       NOT NULL DEFAULT '{"soort":"groep","operator":"ALLE","kinderen":[]}'::jsonb CHECK (jsonb_typeof(filter_json) = 'object'),
  uitgesloten_json         jsonb       NOT NULL DEFAULT '{"afzenders":[],"draden":[],"berichten":[]}'::jsonb CHECK (jsonb_typeof(uitgesloten_json) = 'object'),
  standaard_antwoord_modus text        NOT NULL DEFAULT 'verborgen_bcc' CHECK (standaard_antwoord_modus IN ('verborgen_bcc', 'persoonlijk_1op1', 'open_cc')),
  standaard_kanaal_sleutel text        NOT NULL DEFAULT '' CHECK (length(standaard_kanaal_sleutel) <= 140),
  volgorde                 integer     NOT NULL DEFAULT 0,
  actief                   boolean     NOT NULL DEFAULT true,
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op            timestamptz NOT NULL DEFAULT now(),
  CHECK (ouder_groep_id IS NULL OR ouder_groep_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_mail_groepen_eigenaar
  ON app.mail_groepen (user_id, ruimte, volgorde ASC, aangemaakt_op ASC);

CREATE INDEX IF NOT EXISTS idx_mail_groepen_ouder
  ON app.mail_groepen (user_id, ruimte, ouder_groep_id);

-- 5) Легкий міжпровайдерний індекс листів (не зникає після відключення або втрати токена скриньки).
CREATE TABLE IF NOT EXISTS app.mail_berichten_index (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              text        NOT NULL,
  ruimte               text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  account_sleutel      text        NOT NULL CHECK (length(account_sleutel) BETWEEN 1 AND 140),
  account_id           text        NOT NULL CHECK (length(account_id) BETWEEN 1 AND 140),
  kanaal_soort         text        NOT NULL CHECK (kanaal_soort IN ('google', 'microsoft', 'icloud', 'ukrnet', 'yahoo', 'iua', 'fastmail', 'onlineua', 'proton', 'eigen_domein', 'imap')),
  kanaal_email         text        NOT NULL DEFAULT '' CHECK (length(kanaal_email) <= 320),
  provider_bericht_id  text        NOT NULL CHECK (length(provider_bericht_id) BETWEEN 1 AND 300),
  rfc_bericht_id       text        NOT NULL DEFAULT '' CHECK (length(rfc_bericht_id) <= 320),
  gesprek_id           text        NOT NULL DEFAULT '' CHECK (length(gesprek_id) <= 300),
  afzender_naam        text        NOT NULL DEFAULT '' CHECK (length(afzender_naam) <= 240),
  afzender_email       text        NOT NULL DEFAULT '' CHECK (length(afzender_email) <= 320),
  aan_lijst            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(aan_lijst) = 'array'),
  cc_lijst             jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(cc_lijst) = 'array'),
  onderwerp            text        NOT NULL DEFAULT '' CHECK (length(onderwerp) <= 500),
  uittreksel           text        NOT NULL DEFAULT '' CHECK (length(uittreksel) <= 1200),
  categorie            text        NOT NULL DEFAULT '' CHECK (length(categorie) <= 64),
  ontvangen_op         timestamptz NOT NULL DEFAULT now(),
  ongelezen            boolean     NOT NULL DEFAULT false,
  ster                 boolean     NOT NULL DEFAULT false,
  heeft_bijlage        boolean     NOT NULL DEFAULT false,
  label_ids            jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(label_ids) = 'array'),
  uitgaand             boolean     NOT NULL DEFAULT false,
  verzending_id        uuid,
  kanaal_status        text        NOT NULL DEFAULT 'verbonden' CHECK (kanaal_status IN ('verbonden', 'herverbinden_nodig', 'ontkoppeld', 'kluis_gesloten')),
  aangemaakt_op        timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op        timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mail_berichten_index_uniek
  ON app.mail_berichten_index (user_id, ruimte, account_sleutel, provider_bericht_id);

CREATE INDEX IF NOT EXISTS idx_mail_berichten_index_tijd
  ON app.mail_berichten_index (user_id, ruimte, ontvangen_op DESC);

CREATE INDEX IF NOT EXISTS idx_mail_berichten_index_rfc
  ON app.mail_berichten_index (user_id, ruimte, rfc_bericht_id)
  WHERE rfc_bericht_id <> '';

-- 6) Згорнуті групові та персональні 1-на-1 розсилки (10 000 листів -> 1 охайна картка у списку).
CREATE TABLE IF NOT EXISTS app.mail_groepsverzendingen (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL,
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  groep_id              uuid        REFERENCES app.mail_groepen(id) ON DELETE SET NULL,
  afzender_kanaal_sleutel text      NOT NULL CHECK (length(afzender_kanaal_sleutel) BETWEEN 1 AND 140),
  afzender_account_id   text        NOT NULL CHECK (length(afzender_account_id) BETWEEN 1 AND 140),
  afzender_kanaal_soort text        NOT NULL DEFAULT 'google' CHECK (length(afzender_kanaal_soort) <= 40),
  afzender_email        text        NOT NULL CHECK (length(afzender_email) BETWEEN 3 AND 320),
  modus                 text        NOT NULL CHECK (modus IN ('verborgen_bcc', 'persoonlijk_1op1', 'open_cc')),
  onderwerp_sjabloon    text        NOT NULL CHECK (length(onderwerp_sjabloon) <= 500),
  tekst_sjabloon        text        NOT NULL DEFAULT '' CHECK (length(tekst_sjabloon) <= 40000),
  totaal_ontvangers     integer     NOT NULL DEFAULT 0 CHECK (totaal_ontvangers >= 0),
  verzonden_aantal      integer     NOT NULL DEFAULT 0 CHECK (verzonden_aantal >= 0),
  in_wachtrij_aantal    integer     NOT NULL DEFAULT 0 CHECK (in_wachtrij_aantal >= 0),
  mislukt_aantal        integer     NOT NULL DEFAULT 0 CHECK (mislukt_aantal >= 0),
  geannuleerd_aantal    integer     NOT NULL DEFAULT 0 CHECK (geannuleerd_aantal >= 0),
  beantwoord_aantal     integer     NOT NULL DEFAULT 0 CHECK (beantwoord_aantal >= 0),
  status                text        NOT NULL DEFAULT 'wachtend' CHECK (status IN ('wachtend', 'deels_verzonden', 'gepland_limiet', 'voltooid', 'geannuleerd', 'mislukt')),
  volgende_gepland_op   timestamptz,
  uitleg_uk             text        NOT NULL DEFAULT '' CHECK (length(uitleg_uk) <= 1200),
  uitleg_nl             text        NOT NULL DEFAULT '' CHECK (length(uitleg_nl) <= 1200),
  vluchtplan_json       jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(vluchtplan_json) = 'object'),
  kanalen_json          jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(kanalen_json) = 'array'),
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mail_groepsverzendingen_eigenaar
  ON app.mail_groepsverzendingen (user_id, ruimte, aangemaakt_op DESC);

-- 7) Отримувачі та індивідуальні копії/черги/відповіді в межах групового відправлення.
CREATE TABLE IF NOT EXISTS app.mail_groepsverzending_ontvangers (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              text        NOT NULL,
  ruimte               text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  verzending_id        uuid        NOT NULL REFERENCES app.mail_groepsverzendingen(id) ON DELETE CASCADE,
  ontvanger_email      text        NOT NULL CHECK (length(ontvanger_email) BETWEEN 3 AND 320),
  ontvanger_naam       text        NOT NULL DEFAULT '' CHECK (length(ontvanger_naam) <= 240),
  bedrijf              text        NOT NULL DEFAULT '' CHECK (length(bedrijf) <= 240),
  afzender_kanaal_sleutel text     NOT NULL DEFAULT '' CHECK (length(afzender_kanaal_sleutel) <= 140),
  afzender_email       text        NOT NULL DEFAULT '' CHECK (length(afzender_email) <= 320),
  persoonlijk_onderwerp text       NOT NULL DEFAULT '' CHECK (length(persoonlijk_onderwerp) <= 500),
  persoonlijke_tekst   text        NOT NULL DEFAULT '' CHECK (length(persoonlijke_tekst) <= 40000),
  wachtrij_id          text        NOT NULL DEFAULT '' CHECK (length(wachtrij_id) <= 140),
  status               text        NOT NULL DEFAULT 'in_wachtrij' CHECK (status IN ('in_wachtrij', 'verzonden', 'beantwoord', 'mislukt', 'geannuleerd')),
  gepland_op           timestamptz,
  verzonden_op         timestamptz,
  beantwoord_op        timestamptz,
  fout_code            text        NOT NULL DEFAULT '' CHECK (length(fout_code) <= 120),
  provider_bericht_id  text        NOT NULL DEFAULT '' CHECK (length(provider_bericht_id) <= 300),
  aangemaakt_op        timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mail_groepsverz_ontvangers_lijst
  ON app.mail_groepsverzending_ontvangers (user_id, ruimte, verzending_id, status, aangemaakt_op ASC);

CREATE INDEX IF NOT EXISTS idx_mail_groepsverz_ontvangers_email
  ON app.mail_groepsverzending_ontvangers (user_id, ruimte, lower(ontvanger_email));

-- 8) FORCE ROW LEVEL SECURITY та ізоляція (user_id, ruimte) для всіх 4 нових таблиць.
DO $rls$
DECLARE
  t text;
  pol text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'mail_groepen',
    'mail_berichten_index',
    'mail_groepsverzendingen',
    'mail_groepsverzending_ontvangers'
  ]
  LOOP
    pol := t || '_eigen';
    EXECUTE format('REVOKE ALL ON TABLE app.%I FROM PUBLIC', t);
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'app' AND tablename = t AND policyname = pol
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON app.%I USING (current_user::text <> ''mijnruimte_app'' OR (user_id = NULLIF(current_setting(''app.user_id'', true), '''') AND ruimte = NULLIF(current_setting(''app.ruimte'', true), ''''))) WITH CHECK (current_user::text <> ''mijnruimte_app'' OR (user_id = NULLIF(current_setting(''app.user_id'', true), '''') AND ruimte = NULLIF(current_setting(''app.ruimte'', true), '''')))',
        pol, t
      );
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.%I TO mijnruimte_app', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.%I TO mijnruimte_system', t);
    END IF;
  END LOOP;
END $rls$;
