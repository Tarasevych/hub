-- 0346 — Поштові профілі власних доменів (MTA-STS, DKIM), поштові псевдоніми та розширення mail_imap_koppeling (DOMEIN-001, 30.11.2026).
-- 0346 — E-mailprofielen voor eigen domeinen (MTA-STS, DKIM), e-mailaliassen en uitbreiding van mail_imap_koppeling (DOMEIN-001, 30.11.2026).

-- Профіль поштової служби власного домену (налаштування MTA-STS, TLS-RPT, селекторів і ключів DKIM під dek1.).
CREATE TABLE IF NOT EXISTS app.eigen_domein_mail_profiel (
  domein_id uuid PRIMARY KEY,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  modus text NOT NULL DEFAULT 'geen' CHECK (modus IN ('geen', 'externe_dienst', 'eigen_knooppunt_stalwart')),
  aanbieder text NOT NULL DEFAULT 'handmatig' CHECK (aanbieder IN ('handmatig', 'cloudflare_routing', 'migadu', 'purelymail', 'fastmail', 'admtools_mail', 'zoho', 'mailboxorg', 'proton', 'stalwart')),
  mail_api_geheim_envelop text CHECK (mail_api_geheim_envelop IS NULL OR mail_api_geheim_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  dkim_prive_envelop text CHECK (dkim_prive_envelop IS NULL OR dkim_prive_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  dkim_selectoren jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(dkim_selectoren) = 'array'),
  mta_sts_modus text NOT NULL DEFAULT 'uit' CHECK (mta_sts_modus IN ('uit', 'testing', 'enforce', 'none')),
  mta_sts_policy_versie text NOT NULL DEFAULT '' CHECK (mta_sts_policy_versie ~ '^([A-Za-z0-9]{1,32})?$'),
  mta_sts_mx jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(mta_sts_mx) = 'array'),
  mta_sts_max_age integer NOT NULL DEFAULT 86400 CHECK (mta_sts_max_age BETWEEN 3600 AND 31557600),
  tls_rpt_rua text NOT NULL DEFAULT '' CHECK (length(tls_rpt_rua) <= 320),
  laatste_dns_diagnose jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(laatste_dns_diagnose) = 'object'),
  gecontroleerd_op timestamptz,
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eigen_domein_mail_profiel_domein_fk FOREIGN KEY (domein_id, user_id, ruimte) REFERENCES app.eigen_domeinen(id, user_id, ruimte) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS eigen_domein_mail_profiel_gebruiker_ruimte_idx
  ON app.eigen_domein_mail_profiel (user_id, ruimte);

-- Облік поштових скриньок, псевдонімів і правил пересилання власного (зокрема кириличного) домену.
CREATE TABLE IF NOT EXISTS app.eigen_domein_mail_aliassen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domein_id uuid NOT NULL,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  lokaal_deel text NOT NULL CHECK (length(lokaal_deel) BETWEEN 1 AND 64 AND lokaal_deel !~ '[[:space:]@[:cntrl:]]'),
  vereist_smtputf8 boolean NOT NULL DEFAULT false,
  soort text NOT NULL CHECK (soort IN ('postvak', 'alias', 'doorsturen', 'vangnet')),
  doel_adressen jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(doel_adressen) = 'array'),
  externe_regel_ref text NOT NULL DEFAULT '' CHECK (length(externe_regel_ref) <= 200),
  actief boolean NOT NULL DEFAULT true,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eigen_domein_mail_aliassen_domein_fk FOREIGN KEY (domein_id, user_id, ruimte) REFERENCES app.eigen_domeinen(id, user_id, ruimte) ON DELETE CASCADE,
  CONSTRAINT eigen_domein_mail_aliassen_smtputf8_check CHECK (vereist_smtputf8 = true OR octet_length(lokaal_deel) = char_length(lokaal_deel)),
  UNIQUE (domein_id, lokaal_deel)
);

CREATE INDEX IF NOT EXISTS eigen_domein_mail_aliassen_gebruiker_ruimte_idx
  ON app.eigen_domein_mail_aliassen (user_id, ruimte, domein_id);

-- Доповнювальне розширення app.mail_imap_koppeling окремими інструкціями ALTER TABLE для підключення серверів власних доменів.
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS eigen_domein_id uuid;
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS imap_host text;
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS imap_poort integer;
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS smtp_host text;
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS smtp_poort integer;
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS smtp_tls_modus text;
ALTER TABLE app.mail_imap_koppeling ADD COLUMN IF NOT EXISTS smtputf8_steun boolean NOT NULL DEFAULT false;

DO $mail_imap_eigen_domein$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mail_imap_koppeling_eigen_domein_fk'
      AND conrelid = 'app.mail_imap_koppeling'::regclass
  ) THEN
    ALTER TABLE app.mail_imap_koppeling
      ADD CONSTRAINT mail_imap_koppeling_eigen_domein_fk
      FOREIGN KEY (eigen_domein_id, user_id, ruimte)
      REFERENCES app.eigen_domeinen(id, user_id, ruimte)
      ON DELETE SET NULL (eigen_domein_id);
  END IF;
END
$mail_imap_eigen_domein$;

ALTER TABLE app.mail_imap_koppeling DROP CONSTRAINT IF EXISTS mail_imap_koppeling_imap_host_check;
ALTER TABLE app.mail_imap_koppeling ADD CONSTRAINT mail_imap_koppeling_imap_host_check
  CHECK (imap_host IS NULL OR length(imap_host) BETWEEN 4 AND 253);

ALTER TABLE app.mail_imap_koppeling DROP CONSTRAINT IF EXISTS mail_imap_koppeling_imap_poort_check;
ALTER TABLE app.mail_imap_koppeling ADD CONSTRAINT mail_imap_koppeling_imap_poort_check
  CHECK (imap_poort IS NULL OR imap_poort IN (993, 143));

ALTER TABLE app.mail_imap_koppeling DROP CONSTRAINT IF EXISTS mail_imap_koppeling_smtp_host_check;
ALTER TABLE app.mail_imap_koppeling ADD CONSTRAINT mail_imap_koppeling_smtp_host_check
  CHECK (smtp_host IS NULL OR length(smtp_host) BETWEEN 4 AND 253);

ALTER TABLE app.mail_imap_koppeling DROP CONSTRAINT IF EXISTS mail_imap_koppeling_smtp_poort_check;
ALTER TABLE app.mail_imap_koppeling ADD CONSTRAINT mail_imap_koppeling_smtp_poort_check
  CHECK (smtp_poort IS NULL OR smtp_poort IN (465, 587));

ALTER TABLE app.mail_imap_koppeling DROP CONSTRAINT IF EXISTS mail_imap_koppeling_smtp_tls_modus_check;
ALTER TABLE app.mail_imap_koppeling ADD CONSTRAINT mail_imap_koppeling_smtp_tls_modus_check
  CHECK (smtp_tls_modus IS NULL OR smtp_tls_modus IN ('implicit', 'starttls'));

CREATE INDEX IF NOT EXISTS mail_imap_koppeling_eigen_domein_idx
  ON app.mail_imap_koppeling (eigen_domein_id)
  WHERE eigen_domein_id IS NOT NULL;

-- Примусова ізоляція рядків за користувачем і простором для поштового профілю та псевдонімів.
ALTER TABLE app.eigen_domein_mail_profiel ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_mail_profiel FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_mail_profiel_isolatie ON app.eigen_domein_mail_profiel;
CREATE POLICY eigen_domein_mail_profiel_isolatie ON app.eigen_domein_mail_profiel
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

ALTER TABLE app.eigen_domein_mail_aliassen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_mail_aliassen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_mail_aliassen_isolatie ON app.eigen_domein_mail_aliassen;
CREATE POLICY eigen_domein_mail_aliassen_isolatie ON app.eigen_domein_mail_aliassen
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

-- Спускові обробники bijgewerkt_op та миттєвого сповіщення політики MTA-STS при зміні поштового профілю.
DROP TRIGGER IF EXISTS eigen_domein_mail_profiel_bijgewerkt_op_trg ON app.eigen_domein_mail_profiel;
CREATE TRIGGER eigen_domein_mail_profiel_bijgewerkt_op_trg
  BEFORE UPDATE ON app.eigen_domein_mail_profiel
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_zet_bijgewerkt_op();

DROP TRIGGER IF EXISTS eigen_domein_mail_profiel_wijziging_trg ON app.eigen_domein_mail_profiel;
CREATE TRIGGER eigen_domein_mail_profiel_wijziging_trg
  AFTER INSERT OR UPDATE OR DELETE ON app.eigen_domein_mail_profiel
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_meld_wijziging();

DO $rechten$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.eigen_domein_mail_profiel,
      app.eigen_domein_mail_aliassen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.eigen_domein_mail_profiel,
      app.eigen_domein_mail_aliassen
    TO mijnruimte_system;
  END IF;
END
$rechten$;
