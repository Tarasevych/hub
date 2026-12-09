-- 0376 (FACTUUR-001): Прості рахунки в CRM, зв’язок із Поштою та облік прозорої обробки ШІ в Пошті.
-- 0376 (FACTUUR-001): Eenvoudige facturen in CRM, koppeling met Post en registratie van transparante AI-verwerking in Post.

-- 1) Прапорець створюється вимкненим за замовчуванням (VLAG-001 / VLAG-002).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'eenvoudige-facturen-v1',
  'Прості рахунки з картки клієнта CRM, надсилання Поштою, позначка оплати та прозорий стан обробки ШІ в Пошті. | Eenvoudige facturen vanuit het CRM-klantdossier, verzenden via Post, betaalmarkering en transparante AI-verwerking in Post.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Таблиця простих рахунків CRM під примусовим рядковим захистом (user_id + ruimte).
CREATE TABLE IF NOT EXISTS app.crm_eenvoudige_facturen (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  klant_id              text        NOT NULL CHECK (klant_id <> ''),
  factuurnummer         text        NOT NULL CHECK (factuurnummer <> ''),
  titel                 text        NOT NULL DEFAULT '',
  regels_json           jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(regels_json) = 'array'),
  subtotaal_cent        bigint      NOT NULL DEFAULT 0 CHECK (subtotaal_cent >= 0),
  btw_cent              bigint      NOT NULL DEFAULT 0 CHECK (btw_cent >= 0),
  totaal_cent           bigint      NOT NULL DEFAULT 0 CHECK (totaal_cent >= 0),
  valuta                text        NOT NULL DEFAULT 'EUR' CHECK (valuta ~ '^[A-Z]{3}$'),
  status                text        NOT NULL DEFAULT 'concept' CHECK (status IN ('concept', 'verzonden', 'betaald')),
  mail_bericht_id       text        NOT NULL DEFAULT '',
  mail_account_id       text        NOT NULL DEFAULT '',
  ai_verwerking_id      text        NOT NULL DEFAULT '',
  notitie               text        NOT NULL DEFAULT '',
  idempotentie_sleutel  text        NOT NULL DEFAULT '',
  verzonden_op          timestamptz,
  betaald_op            timestamptz,
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_eenvoudige_facturen_nummer_uniq UNIQUE (user_id, ruimte, factuurnummer)
);

CREATE UNIQUE INDEX IF NOT EXISTS crm_eenvoudige_facturen_idemp_idx
  ON app.crm_eenvoudige_facturen (user_id, ruimte, idempotentie_sleutel)
  WHERE idempotentie_sleutel <> '';

CREATE INDEX IF NOT EXISTS crm_eenvoudige_facturen_klant_idx
  ON app.crm_eenvoudige_facturen (user_id, ruimte, klant_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS crm_eenvoudige_facturen_mail_idx
  ON app.crm_eenvoudige_facturen (user_id, ruimte, mail_bericht_id)
  WHERE mail_bericht_id <> '';

REVOKE ALL ON TABLE app.crm_eenvoudige_facturen FROM PUBLIC;
ALTER TABLE app.crm_eenvoudige_facturen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.crm_eenvoudige_facturen FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crm_eenvoudige_facturen_eigen ON app.crm_eenvoudige_facturen;
CREATE POLICY crm_eenvoudige_facturen_eigen ON app.crm_eenvoudige_facturen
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

-- 3) Журнал прозорої обробки листів ШІ з можливістю виправлення й скасування без втрати оригіналу.
CREATE TABLE IF NOT EXISTS app.mail_ai_verwerkingen (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  account_id            text        NOT NULL DEFAULT '',
  bericht_id            text        NOT NULL CHECK (bericht_id <> ''),
  soort                 text        NOT NULL CHECK (soort IN ('vertaling', 'samenvatting', 'sortering', 'concept')),
  actor_naam            text        NOT NULL DEFAULT '',
  motor_id              text        NOT NULL DEFAULT '',
  doel_taal             text        NOT NULL DEFAULT '',
  wat_gewijzigd         text        NOT NULL DEFAULT '',
  origineel_tekst       text        NOT NULL DEFAULT '',
  resultaat_tekst       text        NOT NULL DEFAULT '',
  gecorrigeerd_tekst    text        NOT NULL DEFAULT '',
  status                text        NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'gecorrigeerd', 'teruggedraaid')),
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mail_ai_verwerkingen_bericht_idx
  ON app.mail_ai_verwerkingen (user_id, ruimte, bericht_id, bijgewerkt_op DESC);

REVOKE ALL ON TABLE app.mail_ai_verwerkingen FROM PUBLIC;
ALTER TABLE app.mail_ai_verwerkingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.mail_ai_verwerkingen FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mail_ai_verwerkingen_eigen ON app.mail_ai_verwerkingen;
CREATE POLICY mail_ai_verwerkingen_eigen ON app.mail_ai_verwerkingen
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
      app.crm_eenvoudige_facturen,
      app.mail_ai_verwerkingen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.crm_eenvoudige_facturen,
      app.mail_ai_verwerkingen
    TO mijnruimte_system;
  END IF;
END $r$;
