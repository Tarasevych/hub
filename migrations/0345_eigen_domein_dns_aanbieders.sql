-- 0345 — Таблиці зашифрованих з'єднувачів 10 постачальників DNS (суворо під dek1.) та знімків повернення стану зони імен (DOMEIN-001, 30.11.2026).
-- 0345 — Tabellen voor versleutelde koppelingen van 10 DNS-aanbieders (uitsluitend dek1.) en herstelmomentopnamen van de naamzone (DOMEIN-001, 30.11.2026).

-- Зашифровані ключі постачальників DNS користувача (конверт виключно dek1. під особистим ключем даних простору).
CREATE TABLE IF NOT EXISTS app.eigen_domein_dns_koppeling (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  aanbieder text NOT NULL CHECK (aanbieder IN ('cloudflare', 'transip', 'nicua', 'admtools', 'namecheap', 'porkbun', 'hetzner', 'desec', 'ovh', 'digitalocean')),
  etiket text NOT NULL CHECK (length(etiket) BETWEEN 1 AND 80),
  openbare_config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(openbare_config) = 'object' AND pg_column_size(openbare_config) <= 2048),
  geheim_envelop text NOT NULL CHECK (geheim_envelop ~ '^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  klimop_verbinder_contract jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(klimop_verbinder_contract) = 'object'),
  laatst_goed_op timestamptz,
  laatste_fout text NOT NULL DEFAULT '' CHECK (length(laatste_fout) <= 200),
  verloopt_op timestamptz,
  ingetrokken_op timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eigen_domein_dns_koppeling_id_eigenaar_ruimte_uniek UNIQUE (id, user_id, ruimte)
);

CREATE INDEX IF NOT EXISTS eigen_domein_dns_koppeling_gebruiker_ruimte_idx
  ON app.eigen_domein_dns_koppeling (user_id, ruimte, aangemaakt_op DESC);

-- Повторостійке приєднання зовнішнього ключа dns_koppeling_id у таблиці app.eigen_domeinen.
DO $fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'eigen_domeinen_dns_koppeling_fk'
      AND conrelid = 'app.eigen_domeinen'::regclass
  ) THEN
    ALTER TABLE app.eigen_domeinen
      ADD CONSTRAINT eigen_domeinen_dns_koppeling_fk
      FOREIGN KEY (dns_koppeling_id, user_id, ruimte)
      REFERENCES app.eigen_domein_dns_koppeling(id, user_id, ruimte)
      ON DELETE SET NULL (dns_koppeling_id);
  END IF;
END
$fk$;

CREATE INDEX IF NOT EXISTS eigen_domeinen_dns_koppeling_idx
  ON app.eigen_domeinen (dns_koppeling_id)
  WHERE dns_koppeling_id IS NOT NULL;

-- Знімки зони імен перед кожною зміною для перевірки різниці, миттєвого повернення стану та експорту BIND.
CREATE TABLE IF NOT EXISTS app.eigen_domein_dns_momentopnamen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domein_id uuid NOT NULL,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bron text NOT NULL CHECK (bron IN ('voor_wijziging', 'handmatig', 'bind_import', 'herstel')),
  records_json jsonb NOT NULL CHECK (jsonb_typeof(records_json) = 'array' AND pg_column_size(records_json) <= 262144),
  bind_tekst text NOT NULL DEFAULT '' CHECK (length(bind_tekst) <= 262144),
  samenvatting text NOT NULL DEFAULT '' CHECK (length(samenvatting) <= 240),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT eigen_domein_dns_momentopnamen_domein_fk FOREIGN KEY (domein_id, user_id, ruimte) REFERENCES app.eigen_domeinen(id, user_id, ruimte) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS eigen_domein_dns_momentopnamen_domein_idx
  ON app.eigen_domein_dns_momentopnamen (domein_id, aangemaakt_op DESC);

CREATE INDEX IF NOT EXISTS eigen_domein_dns_momentopnamen_gebruiker_ruimte_idx
  ON app.eigen_domein_dns_momentopnamen (user_id, ruimte);

DROP TRIGGER IF EXISTS eigen_domein_dns_koppeling_bijgewerkt_op_trg ON app.eigen_domein_dns_koppeling;
CREATE TRIGGER eigen_domein_dns_koppeling_bijgewerkt_op_trg
  BEFORE UPDATE ON app.eigen_domein_dns_koppeling
  FOR EACH ROW EXECUTE FUNCTION app.eigen_domeinen_zet_bijgewerkt_op();

ALTER TABLE app.eigen_domein_dns_koppeling ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_dns_koppeling FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_dns_koppeling_isolatie ON app.eigen_domein_dns_koppeling;
CREATE POLICY eigen_domein_dns_koppeling_isolatie ON app.eigen_domein_dns_koppeling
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

ALTER TABLE app.eigen_domein_dns_momentopnamen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.eigen_domein_dns_momentopnamen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS eigen_domein_dns_momentopnamen_isolatie ON app.eigen_domein_dns_momentopnamen;
CREATE POLICY eigen_domein_dns_momentopnamen_isolatie ON app.eigen_domein_dns_momentopnamen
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

DO $rechten$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.eigen_domein_dns_koppeling,
      app.eigen_domein_dns_momentopnamen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.eigen_domein_dns_koppeling,
      app.eigen_domein_dns_momentopnamen
    TO mijnruimte_system;
  END IF;
END
$rechten$;
