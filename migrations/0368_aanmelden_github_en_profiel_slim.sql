-- 0368 — Розумний вхід через GitHub (вибір прав), веб-сховище ключів, життєвий цикл профілю й сигнали спорідненості (AANMELD-001, 08.12.2026).
-- 0368 — Slim aanmelden via GitHub (rechtenkeuze), webkluis voor sleutels, profiellevenscyclus en verwantschapssignalen (AANMELD-001, 08-12-2026).

-- 1) Прапорець за замовчуванням вимкнений (правило VLAG-001).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  (
    'aanmelden-github-en-kluis-v1',
    'Вхід і реєстрація через GitHub з вибором прав, веб-ключі OAuth, мультиакаунт, споріднені профілі та автовидалення. | Aanmelden via GitHub met rechtenkeuze, OAuth-webkluis, multi-account, verwante profielen en auto-verwijdering.',
    false,
    false
  )
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Життєвий цикл профілю: налаштування автовидалення через неактивність (8 опцій) та метадані об'єднання.
CREATE TABLE IF NOT EXISTS app.profiel_levenscyclus (
  user_id                text        PRIMARY KEY CHECK (user_id <> ''),
  inactiviteit_beleid    text        NOT NULL DEFAULT 'nooit' CHECK (inactiviteit_beleid IN ('1m', '3m', '6m', '1y', '2y', '5y', '10y', 'nooit')),
  laatst_actief_op       timestamptz NOT NULL DEFAULT now(),
  samengevoegd_naar      text        NULL,
  uit_samenvoeging_bron  text        NULL,
  weergave_keuze         text        NULL CHECK (weergave_keuze IS NULL OR weergave_keuze IN ('doel', 'bron', 'standaard')),
  genegeerde_verwanten   jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(genegeerde_verwanten) = 'array'),
  bijgewerkt_op          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS profiel_levenscyclus_inactiviteit_idx
  ON app.profiel_levenscyclus (inactiviteit_beleid, laatst_actief_op);

REVOKE ALL ON TABLE app.profiel_levenscyclus FROM PUBLIC;
ALTER TABLE app.profiel_levenscyclus ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.profiel_levenscyclus FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiel_levenscyclus_eigen ON app.profiel_levenscyclus;
CREATE POLICY profiel_levenscyclus_eigen ON app.profiel_levenscyclus
  USING (
    current_user::text <> 'mijnruimte_app'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')
  );

-- 3) Захешовані HMAC-сигнали профілю для виявлення споріднених акаунтів без зберігання відкритих даних між профілями.
CREATE TABLE IF NOT EXISTS app.profiel_signalen (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text        NOT NULL CHECK (user_id <> ''),
  soort           text        NOT NULL CHECK (soort IN ('email', 'naam', 'handle', 'geboortedatum', 'telefoon', 'apparaat', 'ip_prefix', 'dienst', 'koppeling')),
  hash            text        NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  label_masker    text        NOT NULL DEFAULT '' CHECK (char_length(label_masker) <= 160),
  gewicht         integer     NOT NULL DEFAULT 10 CHECK (gewicht BETWEEN 1 AND 100),
  laatst_gezien_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, soort, hash)
);

CREATE INDEX IF NOT EXISTS profiel_signalen_hash_idx
  ON app.profiel_signalen (soort, hash);

CREATE INDEX IF NOT EXISTS profiel_signalen_user_idx
  ON app.profiel_signalen (user_id, laatst_gezien_op DESC);

REVOKE ALL ON TABLE app.profiel_signalen FROM PUBLIC;
ALTER TABLE app.profiel_signalen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.profiel_signalen FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiel_signalen_eigen ON app.profiel_signalen;
CREATE POLICY profiel_signalen_eigen ON app.profiel_signalen
  USING (
    current_user::text <> 'mijnruimte_app'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    current_user::text <> 'mijnruimte_app'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')
  );

DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.profiel_levenscyclus, app.profiel_signalen TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.profiel_levenscyclus, app.profiel_signalen TO mijnruimte_system;
  END IF;
END $r$;
