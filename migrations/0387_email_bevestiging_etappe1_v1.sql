-- 0387 — ADR-001 (Етап 1): фундамент підтвердження входу електронною поштою (9-й спосіб email_code),
-- таблиці профілів доставки, черги, одноразових кодів із key_version, експоненціальних блокувань,
-- вікна охолодження критичних змін, серверний стан геолокації вікна Telegram і запобіжник сповіщень безпеки.
-- 0387 — ADR-001 (Etappe 1): fundament voor aanmeldbevestiging per e-mail (9e methode email_code),
-- bezorgingsprofielen, wachtrij, eenmalige codes met key_version, blokkades, afkoelingsverzoeken en Telegram-waarborgen.

-- 1) Прапорець функції для 9-го способу входу (типово ВИМКНЕНО за VLAG-001; omschrijving <= 300 символів).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'aanmelden-email-code',
  'Вхід за одноразовим кодом електронної пошти (9-й спосіб, лише після підтвердження адреси). | Aanmelden met een eenmalige e-mailcode (9e methode, uitsluitend na bevestigd e-mailadres).',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Упорядкований перелік профілів доставки електронної пошти (ADR-001 §1.1–1.2).
CREATE TABLE IF NOT EXISTS app.email_bezorging_profielen (
  id                       text        PRIMARY KEY CHECK (id IN ('netcup_smtp_relay', 'local_smtp_relay', 'cloudflare_worker_email')),
  prioriteit               smallint    NOT NULL CHECK (prioriteit BETWEEN 1 AND 10),
  actief                   boolean     NOT NULL DEFAULT false,
  alleen_eigenaar_adressen boolean     NOT NULL DEFAULT false,
  require_tls              boolean     NOT NULL DEFAULT true CHECK (require_tls = true),
  reject_unauthorized      boolean     NOT NULL DEFAULT true CHECK (reject_unauthorized = true),
  config_enc               text        NOT NULL DEFAULT '',
  proef_geslaagd_op        timestamptz,
  laatste_controle_op      timestamptz,
  laatste_fout             text        NOT NULL DEFAULT '' CHECK (length(laatste_fout) <= 500),
  gewijzigd_door           text        NOT NULL DEFAULT '' CHECK (length(gewijzigd_door) <= 120),
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_email_profiel_eigenaar_grens CHECK (
    id = 'netcup_smtp_relay' OR alleen_eigenaar_adressen = true
  )
);

CREATE INDEX IF NOT EXISTS idx_email_bezorging_profielen_volgorde
  ON app.email_bezorging_profielen (prioriteit ASC)
  WHERE actief = true;

INSERT INTO app.email_bezorging_profielen (id, prioriteit, actief, alleen_eigenaar_adressen, require_tls, reject_unauthorized)
VALUES
  ('netcup_smtp_relay', 1, false, false, true, true),
  ('local_smtp_relay', 2, false, true, true, true),
  ('cloudflare_worker_email', 3, false, true, true, true)
ON CONFLICT (id) DO NOTHING;

-- 3) Одноразові коди підтвердження входу електронною поштою (ADR-001 §2.1, §3.2, §10.1).
-- Жодного коду чи одноразового маркера у відкритому вигляді: лише HMAC-SHA-256 та короткочасний конверт AES-256-GCM.
CREATE TABLE IF NOT EXISTS app.email_aanmeld_codes (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              text        NOT NULL,
  transactie_id        text        NOT NULL DEFAULT '' CHECK (length(transactie_id) <= 120),
  context              text        NOT NULL DEFAULT 'nieuw_apparaat' CHECK (
    context IN (
      'nieuw_apparaat',
      'bekend_apparaat',
      'afstand_inlog',
      'email_wijzigen',
      'wachtwoord_herstel',
      'registratie',
      'terugkeer_inactief',
      'stap_op_actie'
    )
  ),
  doel_email_hash      text        NOT NULL CHECK (length(doel_email_hash) BETWEEN 32 AND 128),
  code_hash            text        NOT NULL CHECK (length(code_hash) = 64),
  code_enc             text,
  key_version          smallint    NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  token_ja_hash        text        CHECK (token_ja_hash IS NULL OR length(token_ja_hash) = 64),
  token_nee_hash       text        CHECK (token_nee_hash IS NULL OR length(token_nee_hash) = 64),
  aanmeld_binding_hash text        NOT NULL DEFAULT '' CHECK (length(aanmeld_binding_hash) <= 128),
  ip_hash              text        NOT NULL DEFAULT '' CHECK (length(ip_hash) <= 128),
  idempotency_sleutel  text        CHECK (idempotency_sleutel IS NULL OR length(idempotency_sleutel) <= 80),
  fout_pogingen        smallint    NOT NULL DEFAULT 0 CHECK (fout_pogingen BETWEEN 0 AND 10),
  max_pogingen         smallint    NOT NULL DEFAULT 4 CHECK (max_pogingen BETWEEN 1 AND 10),
  aangemaakt_op        timestamptz NOT NULL DEFAULT now(),
  verloopt_op          timestamptz NOT NULL,
  geopend_op           timestamptz,
  gebruikt_op          timestamptz,
  ingetrokken_op       timestamptz,
  reden                text        NOT NULL DEFAULT '' CHECK (length(reden) <= 80)
);

CREATE INDEX IF NOT EXISTS idx_email_aanmeld_codes_gebruiker
  ON app.email_aanmeld_codes (user_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS idx_email_aanmeld_codes_verloopt
  ON app.email_aanmeld_codes (verloopt_op);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_aanmeld_codes_idempotentie
  ON app.email_aanmeld_codes (user_id, idempotency_sleutel)
  WHERE idempotency_sleutel IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_aanmeld_codes_token_ja
  ON app.email_aanmeld_codes (token_ja_hash)
  WHERE token_ja_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_aanmeld_codes_token_nee
  ON app.email_aanmeld_codes (token_nee_hash)
  WHERE token_nee_hash IS NOT NULL;

-- 4) Пріоритетна черга надсилання листів без відкритого тексту коду (ADR-001 §1.2).
CREATE TABLE IF NOT EXISTS app.email_wachtrij (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  text,
  code_id                  uuid        REFERENCES app.email_aanmeld_codes(id) ON DELETE CASCADE,
  context                  text        NOT NULL DEFAULT 'nieuw_apparaat',
  prioriteit               text        NOT NULL DEFAULT 'kritiek' CHECK (prioriteit IN ('kritiek', 'beveiliging', 'systeem')),
  ontvanger_email_enc      text        NOT NULL,
  eigenaar_adres_bevestigd boolean     NOT NULL DEFAULT false,
  actief_profiel           text        REFERENCES app.email_bezorging_profielen(id) ON DELETE SET NULL,
  metadata_json            jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata_json) = 'object'),
  status                   text        NOT NULL DEFAULT 'wachtend' CHECK (
    status IN ('wachtend', 'bezig', 'verzonden', 'mislukt', 'verlopen', 'bevroren')
  ),
  pogingen                 integer     NOT NULL DEFAULT 0 CHECK (pogingen >= 0),
  volgende_poging_op       timestamptz NOT NULL DEFAULT now(),
  verloopt_op              timestamptz NOT NULL,
  laatste_fout             text        NOT NULL DEFAULT '' CHECK (length(laatste_fout) <= 500),
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  geleverd_op              timestamptz
);

CREATE INDEX IF NOT EXISTS idx_email_wachtrij_actief
  ON app.email_wachtrij (prioriteit, volgende_poging_op)
  WHERE status = 'wachtend';

CREATE INDEX IF NOT EXISTS idx_email_wachtrij_aangemaakt
  ON app.email_wachtrij (aangemaakt_op);

-- 5) Експоненціальні блокування за парою (user_id, ip_hash) без глобального блокування власника (ADR-001 §2.2).
CREATE TABLE IF NOT EXISTS app.email_code_blokkades (
  user_id            text        NOT NULL,
  ip_hash            text        NOT NULL CHECK (length(ip_hash) BETWEEN 16 AND 128),
  escalatie_niveau   smallint    NOT NULL DEFAULT 1 CHECK (escalatie_niveau BETWEEN 1 AND 7),
  fout_reeksen       integer     NOT NULL DEFAULT 1 CHECK (fout_reeksen >= 1),
  handmatig_vereist  boolean     NOT NULL DEFAULT false,
  geblokkeerd_tot    timestamptz NOT NULL,
  laatste_fout_op    timestamptz NOT NULL DEFAULT now(),
  vrijgegeven_op     timestamptz,
  vrijgegeven_door   text        CHECK (vrijgegeven_door IS NULL OR length(vrijgegeven_door) <= 120),
  PRIMARY KEY (user_id, ip_hash)
);

CREATE INDEX IF NOT EXISTS idx_email_code_blokkades_verloopt
  ON app.email_code_blokkades (geblokkeerd_tot);

-- 6) Запити на критичні зміни облікового запису з 1-годинним вікном охолодження (ADR-001 §2.2 п.4, §7.2).
CREATE TABLE IF NOT EXISTS app.kritieke_wijziging_verzoeken (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             text        NOT NULL,
  soort               text        NOT NULL CHECK (
    soort IN (
      'email_wijzigen',
      'wachtwoord_wijzigen',
      'tweede_factor_uit',
      'passkey_ontkoppelen',
      'telegram_ontkoppelen',
      'email_code_uit'
    )
  ),
  doel_methode        text        NOT NULL DEFAULT '' CHECK (length(doel_methode) <= 40),
  payload_json        jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload_json) = 'object'),
  annuleer_token_hash text        NOT NULL UNIQUE CHECK (length(annuleer_token_hash) = 64),
  key_version         smallint    NOT NULL DEFAULT 1 CHECK (key_version >= 1),
  status              text        NOT NULL DEFAULT 'wacht_op_afkoeling' CHECK (
    status IN ('wacht_op_afkoeling', 'uitgevoerd', 'geannuleerd', 'verlopen')
  ),
  aangemaakt_op       timestamptz NOT NULL DEFAULT now(),
  uitvoeren_op        timestamptz NOT NULL DEFAULT (now() + interval '1 hour'),
  afgehandeld_op      timestamptz,
  afgehandeld_reden   text        NOT NULL DEFAULT '' CHECK (length(afgehandeld_reden) <= 120)
);

CREATE INDEX IF NOT EXISTS idx_kritieke_wijziging_gebruiker_actief
  ON app.kritieke_wijziging_verzoeken (user_id, status)
  WHERE status = 'wacht_op_afkoeling';

CREATE INDEX IF NOT EXISTS idx_kritieke_wijziging_planning
  ON app.kritieke_wijziging_verzoeken (uitvoeren_op)
  WHERE status = 'wacht_op_afkoeling';

-- 7) Запобіжник обов'язкових сповіщень безпеки Telegram та серверний стан геолокації вікна входу (ADR-001 §4.1, §8).
ALTER TABLE app.tg_koppelingen
  ADD COLUMN IF NOT EXISTS beveiliging_melding_verplicht boolean NOT NULL DEFAULT true;

ALTER TABLE app.tg_inlog_verzoeken
  ADD COLUMN IF NOT EXISTS gekozen_pos smallint CHECK (gekozen_pos IS NULL OR gekozen_pos BETWEEN 0 AND 4);

ALTER TABLE app.tg_inlog_verzoeken
  ADD COLUMN IF NOT EXISTS gekozen_acc text NOT NULL DEFAULT '' CHECK (length(gekozen_acc) <= 64);

ALTER TABLE app.tg_inlog_verzoeken
  ADD COLUMN IF NOT EXISTS plaats_bevestigd_op timestamptz;

ALTER TABLE app.tg_inlog_verzoeken
  ADD COLUMN IF NOT EXISTS stap text NOT NULL DEFAULT 'wacht' CHECK (
    stap IN ('wacht', 'plaats_nodig', 'code_nodig', 'goedgekeurd', 'afgerond')
  );

-- 8) Сувора ізоляція доступу (FORCE RLS, лише системна роль mijnruimte_system, як у 0202 та 0380).
REVOKE ALL ON TABLE
  app.email_bezorging_profielen,
  app.email_aanmeld_codes,
  app.email_wachtrij,
  app.email_code_blokkades,
  app.kritieke_wijziging_verzoeken
FROM PUBLIC;

ALTER TABLE app.email_bezorging_profielen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_bezorging_profielen FORCE ROW LEVEL SECURITY;
ALTER TABLE app.email_aanmeld_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_aanmeld_codes FORCE ROW LEVEL SECURITY;
ALTER TABLE app.email_wachtrij ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_wachtrij FORCE ROW LEVEL SECURITY;
ALTER TABLE app.email_code_blokkades ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.email_code_blokkades FORCE ROW LEVEL SECURITY;
ALTER TABLE app.kritieke_wijziging_verzoeken ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.kritieke_wijziging_verzoeken FORCE ROW LEVEL SECURITY;

DO $pol$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'email_bezorging_profielen',
    'email_aanmeld_codes',
    'email_wachtrij',
    'email_code_blokkades',
    'kritieke_wijziging_verzoeken'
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
      app.email_bezorging_profielen,
      app.email_aanmeld_codes,
      app.email_wachtrij,
      app.email_code_blokkades,
      app.kritieke_wijziging_verzoeken
    FROM mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.email_bezorging_profielen,
      app.email_aanmeld_codes,
      app.email_wachtrij,
      app.email_code_blokkades,
      app.kritieke_wijziging_verzoeken
    TO mijnruimte_system;
  END IF;
END $rollen$;
