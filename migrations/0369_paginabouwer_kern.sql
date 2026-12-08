-- 0369 — Відкритий візуальний конструктор сайтів і порталу «Paginabouwer» (BOUWER-001): схема БД, примусовий FORCE RLS і прапорець функцій.
-- 0369 — Open visuele paginabouwer «Paginabouwer» (BOUWER-001): databaseschema, strikte FORCE RLS en functieschakelaar.

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'paginabouwer-v1',
  'Відкритий візуальний конструктор сайтів і порталу «Мій простір» (Paginabouwer) з CMS, знімками та ШІ-майстром. | Open visuele paginabouwer voor losse webstekken en Mijn Ruimte-portaal met CMS, opnamen en AI-assistent.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Простори сайтів і порталів (окрема публічна одиниця у межах user_id + ruimte).
CREATE TABLE IF NOT EXISTS app.paginabouwer_ruimtes (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug                  text        NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  titel                 text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 160),
  beschrijving          text        NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 500),
  soort                 text        NOT NULL DEFAULT 'los' CHECK (soort IN ('los', 'portaal')),
  portaal_werkruimte_id text        NULL CHECK (portaal_werkruimte_id IS NULL OR char_length(portaal_werkruimte_id) <= 120),
  eigen_domein          text        NULL CHECK (eigen_domein IS NULL OR (char_length(eigen_domein) <= 253 AND eigen_domein ~ '^[a-z0-9.-]+$')),
  thema                 jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(thema) = 'object'),
  seo                   jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(seo) = 'object'),
  gepubliceerd          boolean     NOT NULL DEFAULT false,
  gepubliceerd_op       timestamptz NULL,
  versie                integer     NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT paginabouwer_ruimtes_slug_uniq UNIQUE (slug),
  CONSTRAINT paginabouwer_ruimtes_eigenaar_uniq UNIQUE (id, user_id, ruimte)
);

CREATE UNIQUE INDEX IF NOT EXISTS paginabouwer_ruimtes_domein_uniq
  ON app.paginabouwer_ruimtes (eigen_domein)
  WHERE eigen_domein IS NOT NULL;

CREATE INDEX IF NOT EXISTS paginabouwer_ruimtes_gebruiker_idx
  ON app.paginabouwer_ruimtes (user_id, ruimte, bijgewerkt_op DESC);

-- 3) Сторінки (аркуші) в межах простору Paginabouwer.
CREATE TABLE IF NOT EXISTS app.paginabouwer_bladen (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ruimte_id          uuid        NOT NULL,
  user_id            text        NOT NULL CHECK (user_id <> ''),
  ruimte             text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  pad_slug           text        NOT NULL CHECK (pad_slug ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  titel              text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 160),
  is_startpagina     boolean     NOT NULL DEFAULT false,
  volgorde           integer     NOT NULL DEFAULT 0,
  boom               jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(boom) = 'object'),
  gepubliceerde_boom jsonb       NULL CHECK (gepubliceerde_boom IS NULL OR jsonb_typeof(gepubliceerde_boom) = 'object'),
  seo                jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(seo) = 'object'),
  versie             integer     NOT NULL DEFAULT 1 CHECK (versie >= 1),
  aangemaakt_op      timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT paginabouwer_bladen_ruimte_fk
    FOREIGN KEY (ruimte_id, user_id, ruimte)
    REFERENCES app.paginabouwer_ruimtes(id, user_id, ruimte)
    ON DELETE CASCADE,
  CONSTRAINT paginabouwer_bladen_pad_uniq UNIQUE (ruimte_id, pad_slug)
);

CREATE UNIQUE INDEX IF NOT EXISTS paginabouwer_bladen_start_uniq
  ON app.paginabouwer_bladen (ruimte_id)
  WHERE is_startpagina = true;

CREATE INDEX IF NOT EXISTS paginabouwer_bladen_volgorde_idx
  ON app.paginabouwer_bladen (ruimte_id, volgorde ASC, aangemaakt_op ASC);

-- 4) Знімки версій (для миттєвого відкоту й історії публікацій).
CREATE TABLE IF NOT EXISTS app.paginabouwer_opnamen (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ruimte_id     uuid        NOT NULL,
  user_id       text        NOT NULL CHECK (user_id <> ''),
  ruimte        text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  reden         text        NOT NULL DEFAULT 'handmatig' CHECK (reden IN ('handmatig', 'publicatie', 'ai', 'voor_terugdraai', 'portaal_koppeling')),
  label         text        NOT NULL DEFAULT '' CHECK (char_length(label) <= 160),
  pakket        jsonb       NOT NULL CHECK (jsonb_typeof(pakket) = 'object'),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT paginabouwer_opnamen_ruimte_fk
    FOREIGN KEY (ruimte_id, user_id, ruimte)
    REFERENCES app.paginabouwer_ruimtes(id, user_id, ruimte)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS paginabouwer_opnamen_tijd_idx
  ON app.paginabouwer_opnamen (ruimte_id, aangemaakt_op DESC);

-- 5) Колекції CMS і вхідні заявки форм.
CREATE TABLE IF NOT EXISTS app.paginabouwer_collecties (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ruimte_id     uuid        NOT NULL,
  user_id       text        NOT NULL CHECK (user_id <> ''),
  ruimte        text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug          text        NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,62}$'),
  naam          text        NOT NULL CHECK (char_length(naam) BETWEEN 1 AND 120),
  soort         text        NOT NULL DEFAULT 'collectie' CHECK (soort IN ('collectie', 'inzendingen')),
  velden        jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(velden) = 'array'),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT paginabouwer_collecties_ruimte_fk
    FOREIGN KEY (ruimte_id, user_id, ruimte)
    REFERENCES app.paginabouwer_ruimtes(id, user_id, ruimte)
    ON DELETE CASCADE,
  CONSTRAINT paginabouwer_collecties_slug_uniq UNIQUE (ruimte_id, slug),
  CONSTRAINT paginabouwer_collecties_ref_uniq UNIQUE (id, ruimte_id, user_id, ruimte)
);

-- 6) Рядки даних CMS та отримані форми.
CREATE TABLE IF NOT EXISTS app.paginabouwer_gegevens (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  collectie_id  uuid        NOT NULL,
  ruimte_id     uuid        NOT NULL,
  user_id       text        NOT NULL CHECK (user_id <> ''),
  ruimte        text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  waarden       jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(waarden) = 'object'),
  gepubliceerd  boolean     NOT NULL DEFAULT true,
  volgorde      integer     NOT NULL DEFAULT 0,
  bron          text        NOT NULL DEFAULT 'beheer' CHECK (bron IN ('beheer', 'formulier', 'import')),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT paginabouwer_gegevens_collectie_fk
    FOREIGN KEY (collectie_id, ruimte_id, user_id, ruimte)
    REFERENCES app.paginabouwer_collecties(id, ruimte_id, user_id, ruimte)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS paginabouwer_gegevens_collectie_idx
  ON app.paginabouwer_gegevens (collectie_id, gepubliceerd, volgorde ASC, aangemaakt_op DESC);

-- 7) Закриття PUBLIC + примусовий FORCE RLS (fail-closed: user_id + ruimte) на всіх 5 таблицях.
REVOKE ALL ON TABLE app.paginabouwer_ruimtes FROM PUBLIC;
ALTER TABLE app.paginabouwer_ruimtes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.paginabouwer_ruimtes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS paginabouwer_ruimtes_eigen ON app.paginabouwer_ruimtes;
CREATE POLICY paginabouwer_ruimtes_eigen ON app.paginabouwer_ruimtes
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

REVOKE ALL ON TABLE app.paginabouwer_bladen FROM PUBLIC;
ALTER TABLE app.paginabouwer_bladen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.paginabouwer_bladen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS paginabouwer_bladen_eigen ON app.paginabouwer_bladen;
CREATE POLICY paginabouwer_bladen_eigen ON app.paginabouwer_bladen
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

REVOKE ALL ON TABLE app.paginabouwer_opnamen FROM PUBLIC;
ALTER TABLE app.paginabouwer_opnamen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.paginabouwer_opnamen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS paginabouwer_opnamen_eigen ON app.paginabouwer_opnamen;
CREATE POLICY paginabouwer_opnamen_eigen ON app.paginabouwer_opnamen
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

REVOKE ALL ON TABLE app.paginabouwer_collecties FROM PUBLIC;
ALTER TABLE app.paginabouwer_collecties ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.paginabouwer_collecties FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS paginabouwer_collecties_eigen ON app.paginabouwer_collecties;
CREATE POLICY paginabouwer_collecties_eigen ON app.paginabouwer_collecties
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

REVOKE ALL ON TABLE app.paginabouwer_gegevens FROM PUBLIC;
ALTER TABLE app.paginabouwer_gegevens ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.paginabouwer_gegevens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS paginabouwer_gegevens_eigen ON app.paginabouwer_gegevens;
CREATE POLICY paginabouwer_gegevens_eigen ON app.paginabouwer_gegevens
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

-- 8) Права для ролей застосунку та системи.
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.paginabouwer_ruimtes,
      app.paginabouwer_bladen,
      app.paginabouwer_opnamen,
      app.paginabouwer_collecties,
      app.paginabouwer_gegevens
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.paginabouwer_ruimtes,
      app.paginabouwer_bladen,
      app.paginabouwer_opnamen,
      app.paginabouwer_collecties,
      app.paginabouwer_gegevens
    TO mijnruimte_system;
  END IF;
END $r$;
