-- 0379 — Постквантовий щит (PQC-001): прапорець функції, таблиці політики захисту, гібридних ключів ML-KEM-768 + ML-DSA-65 та паралельних аудитів, під FORCE RLS.
-- 0379 — Postkwantumschild (PQC-001): functievlag, tabellen voor beveiligingsbeleid, hybride sleutels ML-KEM-768 + ML-DSA-65 en parallelle audits, onder FORCE RLS.

-- 1) Прапорець функції (типово вимкнений згідно з VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'postkwantum-schild-v1',
  'Постквантовий криптографічний щит: гібридні ключі ML-KEM-768 і ML-DSA-65, капсули даних і паралельний аудит піддоменів та вузлів',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Політика постквантового захисту на пару (user_id, ruimte).
CREATE TABLE IF NOT EXISTS app.postkwantum_beleid (
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  profiel text NOT NULL DEFAULT 'hybride_aanbevolen' CHECK (profiel IN ('waarneming', 'hybride_aanbevolen', 'streng_postkwantum')),
  hybride_handtekening_verplicht boolean NOT NULL DEFAULT true,
  vereis_pq_backups boolean NOT NULL DEFAULT false,
  waarschuw_klassieke_sleutels boolean NOT NULL DEFAULT true,
  automatische_audit boolean NOT NULL DEFAULT true,
  audit_interval_uren integer NOT NULL DEFAULT 12 CHECK (audit_interval_uren IN (6, 12, 24)),
  export_hybride_ondertekenen boolean NOT NULL DEFAULT true,
  reden text NOT NULL DEFAULT '',
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ruimte)
);

-- 3) Гібридні постквантові ключі вузлів атестації та особистих капсул даних.
CREATE TABLE IF NOT EXISTS app.postkwantum_sleutels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  doel text NOT NULL CHECK (doel IN ('knooppunt_attest', 'account_capsule')),
  label text NOT NULL DEFAULT '',
  algoritme_kem text NOT NULL DEFAULT 'x25519+ml-kem-768',
  algoritme_dsa text NOT NULL DEFAULT 'ed25519+ml-dsa-65',
  x25519_publiek_spki text NOT NULL,
  mlkem768_publiek_spki text NOT NULL,
  ed25519_publiek_spki text NOT NULL,
  mldsa65_publiek_spki text NOT NULL,
  vingerafdruk_sha256 text NOT NULL,
  geheim_envelop text NOT NULL,
  actief boolean NOT NULL DEFAULT true,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  ingetrokken_op timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_postkwantum_sleutels_eigenaar
  ON app.postkwantum_sleutels (user_id, ruimte, doel, actief, aangemaakt_op DESC);

-- 4) Історія паралельних аудитів піддоменів і вузлів із гібридним атестатом.
CREATE TABLE IF NOT EXISTS app.postkwantum_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'technisch' CHECK (ruimte IN ('prive', 'technisch')),
  bereik text NOT NULL CHECK (bereik IN ('volledig', 'subdomeinen', 'knooppunten', 'subdomein', 'knooppunt', 'account')),
  doel_id text NOT NULL DEFAULT 'alle',
  score integer NOT NULL CHECK (score >= 0 AND score <= 100),
  kwantum_gereed integer NOT NULL DEFAULT 0,
  totaal_doelen integer NOT NULL DEFAULT 0,
  samenvatting jsonb NOT NULL DEFAULT '{}'::jsonb,
  handtekening jsonb NULL,
  uitgevoerd_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_postkwantum_audits_eigenaar
  ON app.postkwantum_audits (user_id, ruimte, uitgevoerd_op DESC);

-- 5) Закриття PUBLIC та суворий FORCE RLS за (user_id, ruimte) для всіх трьох таблиць.
REVOKE ALL ON TABLE app.postkwantum_beleid FROM PUBLIC;
ALTER TABLE app.postkwantum_beleid ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.postkwantum_beleid FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS postkwantum_beleid_eigen ON app.postkwantum_beleid;
CREATE POLICY postkwantum_beleid_eigen ON app.postkwantum_beleid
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

REVOKE ALL ON TABLE app.postkwantum_sleutels FROM PUBLIC;
ALTER TABLE app.postkwantum_sleutels ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.postkwantum_sleutels FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS postkwantum_sleutels_eigen ON app.postkwantum_sleutels;
CREATE POLICY postkwantum_sleutels_eigen ON app.postkwantum_sleutels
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

REVOKE ALL ON TABLE app.postkwantum_audits FROM PUBLIC;
ALTER TABLE app.postkwantum_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.postkwantum_audits FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS postkwantum_audits_eigen ON app.postkwantum_audits;
CREATE POLICY postkwantum_audits_eigen ON app.postkwantum_audits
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.postkwantum_beleid TO mijnruimte_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.postkwantum_sleutels TO mijnruimte_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.postkwantum_audits TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.postkwantum_beleid TO mijnruimte_system;
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.postkwantum_sleutels TO mijnruimte_system;
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.postkwantum_audits TO mijnruimte_system;
  END IF;
END $r$;
