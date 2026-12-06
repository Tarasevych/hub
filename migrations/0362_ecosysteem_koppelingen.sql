-- 0362 — Ядро просторів (13 служб), прапорець та граф зв'язків між ресурсами (KERN-GRAF-001, 07.12.2026).
-- 0362 — Ruimteskern (13 diensten), functievlag en graaf van ecosysteemkoppelingen (KERN-GRAF-001, 07.12.2026).

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  (
    'ecosysteem-koppelingen-v1',
    'Граф міжслужбових зв''язків (mr://) та панель пов''язаних елементів у 9 службах. | Graaf van dienstoverstijgende koppelingen (mr://) en balk met gekoppelde middelen in 9 diensten.',
    false,
    false
  )
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Розширюємо обмеження app.ruimte_dienst_stand.dienst до всіх 13 служб.
DO $$
DECLARE
  c_naam text;
BEGIN
  IF to_regclass('app.ruimte_dienst_stand') IS NOT NULL THEN
    FOR c_naam IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = 'app.ruimte_dienst_stand'::regclass
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ~ '\ydienst\y'
    LOOP
      EXECUTE format('ALTER TABLE app.ruimte_dienst_stand DROP CONSTRAINT IF EXISTS %I', c_naam);
    END LOOP;

    ALTER TABLE app.ruimte_dienst_stand DROP CONSTRAINT IF EXISTS ruimte_dienst_stand_dienst_check;
    ALTER TABLE app.ruimte_dienst_stand
      ADD CONSTRAINT ruimte_dienst_stand_dienst_check
      CHECK (dienst IN (
        'mail', 'cloud', 'agenda', 'contacten', 'ai', 'bord', 'github',
        'notities', 'crm', 'huis', 'social', 'afstemming', 'geheugen'
      ));
  END IF;
END $$;

-- 3) Таблиця міжслужбових зв'язків у межах (user_id, ruimte).
CREATE TABLE IF NOT EXISTS app.ecosysteem_koppelingen (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bron_uri              text        NOT NULL CHECK (bron_uri ~ '^mr://' AND char_length(bron_uri) <= 320),
  bron_dienst           text        NOT NULL CHECK (bron_dienst ~ '^[a-z0-9_-]{1,32}$'),
  bron_soort            text        NOT NULL CHECK (bron_soort ~ '^[a-z0-9_-]{1,40}$'),
  bron_id               text        NOT NULL CHECK (bron_id <> '' AND char_length(bron_id) <= 240),
  doel_uri              text        NOT NULL CHECK (doel_uri ~ '^mr://' AND char_length(doel_uri) <= 320),
  doel_dienst           text        NOT NULL CHECK (doel_dienst ~ '^[a-z0-9_-]{1,32}$'),
  doel_soort            text        NOT NULL CHECK (doel_soort ~ '^[a-z0-9_-]{1,40}$'),
  doel_id               text        NOT NULL CHECK (doel_id <> '' AND char_length(doel_id) <= 240),
  relatie               text        NOT NULL CHECK (relatie ~ '^[a-z0-9_]{1,40}$'),
  titel                 text        NOT NULL DEFAULT '' CHECK (char_length(titel) <= 300),
  metadata              jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  idempotentie_sleutel  text        NOT NULL CHECK (idempotentie_sleutel <> '' AND char_length(idempotentie_sleutel) <= 200),
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ecosysteem_koppelingen_geen_zelflus CHECK (bron_uri <> doel_uri),
  CONSTRAINT ecosysteem_koppelingen_idempotentie_uniq UNIQUE (user_id, ruimte, idempotentie_sleutel),
  CONSTRAINT ecosysteem_koppelingen_rand_uniq UNIQUE (user_id, ruimte, bron_uri, doel_uri, relatie)
);

CREATE INDEX IF NOT EXISTS ecosysteem_koppelingen_bron_idx
  ON app.ecosysteem_koppelingen (user_id, ruimte, bron_uri, bijgewerkt_op DESC);

CREATE INDEX IF NOT EXISTS ecosysteem_koppelingen_doel_idx
  ON app.ecosysteem_koppelingen (user_id, ruimte, doel_uri, bijgewerkt_op DESC);

CREATE INDEX IF NOT EXISTS ecosysteem_koppelingen_relatie_idx
  ON app.ecosysteem_koppelingen (user_id, ruimte, relatie);

COMMENT ON TABLE app.ecosysteem_koppelingen IS
  'Graaf van ecosysteemkoppelingen (mr:// URI) per gebruiker en ruimte onder strikte RLS (user_id + ruimte).';

REVOKE ALL ON TABLE app.ecosysteem_koppelingen FROM PUBLIC;
ALTER TABLE app.ecosysteem_koppelingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ecosysteem_koppelingen FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ecosysteem_koppelingen_eigen ON app.ecosysteem_koppelingen;
CREATE POLICY ecosysteem_koppelingen_eigen ON app.ecosysteem_koppelingen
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
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.ecosysteem_koppelingen TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.ecosysteem_koppelingen TO mijnruimte_system;
  END IF;
END $r$;
