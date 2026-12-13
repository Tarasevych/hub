-- SITEBOUWER-006: посилення перевірки talen_json та сховище живого редагування існуючого сайту Mijn Ruimte (HostSiteOntwerp).
-- Normaliseer oudere dubbel-geserialiseerde talen_json-rijen en voeg CHECK toe.
DO $$
DECLARE r record;
DECLARE parsed jsonb;
BEGIN
  IF to_regclass('app.sitebouwer_sites') IS NOT NULL THEN
    FOR r IN SELECT id, talen_json FROM app.sitebouwer_sites WHERE jsonb_typeof(talen_json) = 'string' LOOP
      BEGIN
        parsed := (r.talen_json #>> '{}')::jsonb;
        IF jsonb_typeof(parsed) <> 'object' THEN
          parsed := '{}'::jsonb;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        parsed := '{}'::jsonb;
      END;
      UPDATE app.sitebouwer_sites SET talen_json = parsed WHERE id = r.id;
    END LOOP;
    ALTER TABLE app.sitebouwer_sites DROP CONSTRAINT IF EXISTS chk_sitebouwer_talen_json;
    ALTER TABLE app.sitebouwer_sites ADD CONSTRAINT chk_sitebouwer_talen_json CHECK (jsonb_typeof(talen_json) = 'object');
  END IF;
END $$;

-- Таблиця оформлення, перевизначень елементів, вставлених секцій і додаткових сторінок самого сайту Mijn Ruimte.
CREATE TABLE IF NOT EXISTS app.sitebouwer_host_ontwerpen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  omgeving_sleutel text NOT NULL UNIQUE DEFAULT 'hoofd',
  concept_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  gepubliceerd_json jsonb,
  status text NOT NULL DEFAULT 'concept',
  versie integer NOT NULL DEFAULT 1,
  bijgewerkt_door text NOT NULL DEFAULT '',
  gepubliceerd_op timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_sitebouwer_host_status CHECK (status IN ('concept', 'gepubliceerd')),
  CONSTRAINT chk_sitebouwer_host_concept CHECK (jsonb_typeof(concept_json) = 'object'),
  CONSTRAINT chk_sitebouwer_host_gepub CHECK (gepubliceerd_json IS NULL OR jsonb_typeof(gepubliceerd_json) = 'object')
);

-- Незмінні знімки історії змін нашого сайту для безпечного відкату.
CREATE TABLE IF NOT EXISTS app.sitebouwer_host_revisies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ontwerp_id uuid NOT NULL REFERENCES app.sitebouwer_host_ontwerpen(id) ON DELETE CASCADE,
  bron text NOT NULL DEFAULT 'handmatig',
  omschrijving text NOT NULL DEFAULT '',
  document_json jsonb NOT NULL,
  auteur_id text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_sitebouwer_host_rev_bron CHECK (bron IN ('handmatig', 'ai', 'publicatie', 'reset')),
  CONSTRAINT chk_sitebouwer_host_rev_doc CHECK (jsonb_typeof(document_json) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_sitebouwer_host_rev_ontwerp
  ON app.sitebouwer_host_revisies (ontwerp_id, aangemaakt_op DESC);

-- Рядковий захист: запис і читання йдуть через серверну роль mijnruimte_system після перевірки прав власника/адміністратора.
REVOKE ALL ON TABLE app.sitebouwer_host_ontwerpen FROM PUBLIC;
ALTER TABLE app.sitebouwer_host_ontwerpen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_host_ontwerpen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_host_ontwerpen_systeem ON app.sitebouwer_host_ontwerpen;
CREATE POLICY sitebouwer_host_ontwerpen_systeem ON app.sitebouwer_host_ontwerpen
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

REVOKE ALL ON TABLE app.sitebouwer_host_revisies FROM PUBLIC;
ALTER TABLE app.sitebouwer_host_revisies ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sitebouwer_host_revisies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sitebouwer_host_revisies_systeem ON app.sitebouwer_host_revisies;
CREATE POLICY sitebouwer_host_revisies_systeem ON app.sitebouwer_host_revisies
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');

DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    REVOKE ALL ON TABLE app.sitebouwer_host_ontwerpen, app.sitebouwer_host_revisies FROM mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.sitebouwer_host_ontwerpen,
      app.sitebouwer_host_revisies
    TO mijnruimte_system;
  END IF;
END $r$;
