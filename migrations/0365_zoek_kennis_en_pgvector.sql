-- 0365 — Розширений пошук по всіх службах, гібридний семантичний пошук (pgvector) і покривний індекс (ZOEK-KENNIS-001, 07.12.2026).
-- 0365 — Zoeken over alle diensten, hybride semantische zoekfunctie (pgvector) en dekkingsindex (ZOEK-KENNIS-001, 07.12.2026).
--
-- Важливо (нульове знання Sleutelkluis): DEK-захищені джерела ('klant', 'geheugen') НІКОЛИ не записуються у відкритому вигляді
-- до app.zoek_objecten чи app.zoek_vectoren; для них використовується виключно оперативна пам'ять сесії (In-Session Indexering).

-- 1) Прапорці можливостей за замовчуванням вимкнені (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  (
    'zoek-alle-diensten-v1',
    'Розширений пошук по всіх службах екосистеми: нотатки, CRM (лише при відкритому Сховищі ключів), пам''ять, звірка, дім і соцмережі. | Uitgebreid zoeken over alle ecosysteemdiensten: notities, CRM (alleen bij open Sleutelkluis), geheugen, afstemming, huis en sociale kanalen.',
    false,
    false
  ),
  (
    'zoek-semantisch-hybride-v1',
    'Гібридний семантичний пошук (pgvector + RRF + локальний BYOS-векторизатор) і блок «Пов''язані знання вашого простору». | Hybride semantisch zoeken (pgvector + RRF + lokale BYOS-vectorizer) en blok «Verwante kennis van uw ruimte».',
    false,
    false
  )
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Умовне встановлення pgvector (якщо розширення доступне у кластері PostgreSQL).
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pgvector unavailable: %', SQLERRM;
END $$;

-- 3) Окрема побічна таблиця app.zoek_vectoren (не роздуває app.zoek_objecten; тип vector(384) або real[] як запасний варіант).
-- Примітка: app.zoek_objecten.id має тип bigserial (bigint, міграція 0093).
DO $$
DECLARE
  heeft_vector boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'vector') INTO heeft_vector;

  IF to_regclass('app.zoek_vectoren') IS NULL THEN
    IF heeft_vector THEN
      EXECUTE $sql$
        CREATE TABLE app.zoek_vectoren (
          zoek_object_id bigint      PRIMARY KEY REFERENCES app.zoek_objecten(id) ON DELETE CASCADE,
          user_id        text        NOT NULL CHECK (user_id <> ''),
          ruimte         text        NOT NULL CHECK (ruimte IN ('prive', 'technisch')),
          embedding_v1   vector(384) NOT NULL,
          model          text        NOT NULL DEFAULT 'lokaal-hash-tfidf-384-v1' CHECK (char_length(model) BETWEEN 1 AND 120),
          bijgewerkt_op  timestamptz NOT NULL DEFAULT now()
        )
      $sql$;
    ELSE
      EXECUTE $sql$
        CREATE TABLE app.zoek_vectoren (
          zoek_object_id bigint      PRIMARY KEY REFERENCES app.zoek_objecten(id) ON DELETE CASCADE,
          user_id        text        NOT NULL CHECK (user_id <> ''),
          ruimte         text        NOT NULL CHECK (ruimte IN ('prive', 'technisch')),
          embedding_v1   real[]      NOT NULL CHECK (cardinality(embedding_v1) = 384),
          model          text        NOT NULL DEFAULT 'lokaal-hash-tfidf-384-v1' CHECK (char_length(model) BETWEEN 1 AND 120),
          bijgewerkt_op  timestamptz NOT NULL DEFAULT now()
        )
      $sql$;
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS zoek_vectoren_lade_idx
  ON app.zoek_vectoren (user_id, ruimte, bijgewerkt_op DESC);

-- Індекс HNSW для косинусної близькості, якщо pgvector наявний і колонка має тип vector.
DO $$
DECLARE
  is_vector_col boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_extension e
    JOIN information_schema.columns c
      ON c.table_schema = 'app'
     AND c.table_name = 'zoek_vectoren'
     AND c.column_name = 'embedding_v1'
    WHERE e.extname = 'vector'
      AND c.udt_name = 'vector'
  ) INTO is_vector_col;

  IF is_vector_col THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS zoek_vectoren_hnsw_idx ON app.zoek_vectoren USING hnsw (embedding_v1 vector_cosine_ops)';
  END IF;
END $$;

COMMENT ON TABLE app.zoek_vectoren IS
  'Zijtabel voor semantische zoekvectoren (384 dim) onder strikte FORCE RLS per (user_id, ruimte); nooit voor DEK-bronnen (klant/geheugen).';

-- 4) Суворий захист рядків (FORCE RLS, шаблон 0312 fail-closed без COALESCE).
REVOKE ALL ON TABLE app.zoek_vectoren FROM PUBLIC;
ALTER TABLE app.zoek_vectoren ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.zoek_vectoren FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS zoek_vectoren_eigen ON app.zoek_vectoren;
CREATE POLICY zoek_vectoren_eigen ON app.zoek_vectoren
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

-- 5) Покривний індекс на app.zoek_objecten для зменшення читання heap (NAHADUVANNYA.md #1.4).
CREATE INDEX IF NOT EXISTS zoek_objecten_lade_dekking_idx
  ON app.zoek_objecten (user_id, ruimte, bijgewerkt_op DESC)
  INCLUDE (bron, soort, titel);

-- 6) Права для обох ролей (дублюється у migrations/rechten.sql).
DO $rechten$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_vectoren TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.zoek_vectoren TO mijnruimte_system;
  END IF;
END $rechten$;
