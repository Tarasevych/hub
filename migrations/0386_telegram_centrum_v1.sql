-- 0386 — Телеграм-центр, канали, ідеї, чеклисти, радар новин та автономний ШІ-бот (TELEGRAM-010).
-- 0386 — Telegram-centrum, kanalen, ideeën, checklists, nieuwsradar en autonome AI-bot (TELEGRAM-010).

-- 1) Прапорець функції: типово ВИМКНЕНО для безпеки зворотного розгортання (VLAG-001; omschrijving <= 300 символів згідно з 0038_feature_flags.sql).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'telegram-centrum-v1',
  'Телеграм-центр: 24/7 вебхуки ботів, канали й гілки, чеклисти, радар новин і ШІ-бот. | Telegram-centrum: 24/7 botwebhooks, kanalen en onderwerpen, checklists, nieuwsradar en AI-bot.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Боти Телеграм-центру (токени й секрети зашифровані 24/7 серверною обгорткою AES-256-GCM).
CREATE TABLE IF NOT EXISTS app.tg_centrum_bots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bot_sleutel text NOT NULL UNIQUE,
  naam text NOT NULL,
  bot_username text NOT NULL DEFAULT '',
  bot_tg_id text NOT NULL DEFAULT '',
  token_envelop text NOT NULL,
  webhook_geheim_envelop text NOT NULL,
  ai_agent_slug text NOT NULL DEFAULT 'antigravity',
  autonoom_modus text NOT NULL DEFAULT 'assistent' CHECK (autonoom_modus IN ('alleen_lezen', 'assistent', 'autonoom_bevestigd')),
  toegestane_tg_user_ids text[] NOT NULL DEFAULT '{}',
  toegestane_connectors text[] NOT NULL DEFAULT '{}',
  systeem_prompt text NOT NULL DEFAULT '',
  actief boolean NOT NULL DEFAULT true,
  webhook_actief boolean NOT NULL DEFAULT false,
  laatste_webhook_op timestamptz,
  laatste_fout text NOT NULL DEFAULT '',
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tg_centrum_bots_eigenaar
  ON app.tg_centrum_bots (user_id, ruimte, actief);

-- 3) Підключені канали, супергрупи, гілки (topics) та діалоги з ботом.
CREATE TABLE IF NOT EXISTS app.tg_centrum_kanalen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bot_id uuid REFERENCES app.tg_centrum_bots(id) ON DELETE SET NULL,
  titel text NOT NULL,
  chat_id text NOT NULL,
  thread_id bigint,
  chat_username text NOT NULL DEFAULT '',
  uitnodig_link text NOT NULL DEFAULT '',
  soort text NOT NULL DEFAULT 'kanaal' CHECK (soort IN ('kanaal', 'supergroep', 'onderwerp', 'prive')),
  rol text NOT NULL DEFAULT 'gemengd' CHECK (rol IN ('ideeen', 'nieuws', 'publicaties', 'taken', 'gemengd')),
  auto_sync_taken boolean NOT NULL DEFAULT true,
  auto_ai_antwoord boolean NOT NULL DEFAULT true,
  auto_nieuws_radar boolean NOT NULL DEFAULT false,
  digest_cron text NOT NULL DEFAULT '',
  rss_bronnen text[] NOT NULL DEFAULT '{}',
  laatst_gesynchroniseerd_op timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, chat_id, thread_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tg_centrum_kanalen_uniek_zonder_thread
  ON app.tg_centrum_kanalen (user_id, ruimte, chat_id)
  WHERE thread_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_tg_centrum_kanalen_eigenaar
  ON app.tg_centrum_kanalen (user_id, ruimte, bot_id);

-- 4) Елементи Телеграм-центру: ідеї, задачі, чеклисти, чернетки/публікації, радар новин, дії ШІ.
CREATE TABLE IF NOT EXISTS app.tg_centrum_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  kanaal_id uuid REFERENCES app.tg_centrum_kanalen(id) ON DELETE SET NULL,
  soort text NOT NULL CHECK (soort IN ('idee', 'taak', 'publicatie', 'nieuws', 'checklist', 'ai_actie')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_uitvoering', 'gepland', 'gepubliceerd', 'afgerond', 'gearchiveerd', 'genegeerd')),
  prioriteit text NOT NULL DEFAULT 'normaal' CHECK (prioriteit IN ('laag', 'normaal', 'hoog', 'kritiek')),
  titel text NOT NULL,
  inhoud text NOT NULL DEFAULT '',
  checklist_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checklist_json) = 'array'),
  tags text[] NOT NULL DEFAULT '{}',
  bron_url text NOT NULL DEFAULT '',
  tg_chat_id text NOT NULL DEFAULT '',
  tg_thread_id bigint,
  tg_message_id bigint,
  gekoppelde_taak_uri text NOT NULL DEFAULT '',
  audit_item_nr integer,
  relevantie_score integer NOT NULL DEFAULT 0 CHECK (relevantie_score BETWEEN 0 AND 100),
  ai_samenvatting text NOT NULL DEFAULT '',
  gepland_op timestamptz,
  gepubliceerd_op timestamptz,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata_json) = 'object'),
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tg_centrum_items_eigenaar
  ON app.tg_centrum_items (user_id, ruimte, soort, status, bijgewerkt_op DESC);

CREATE INDEX IF NOT EXISTS idx_tg_centrum_items_gepland
  ON app.tg_centrum_items (status, gepland_op)
  WHERE status = 'gepland';

CREATE INDEX IF NOT EXISTS idx_tg_centrum_items_bron_url
  ON app.tg_centrum_items (user_id, ruimte, bron_url)
  WHERE bron_url <> '';

-- 5) Журнал вхідних оновлень webhook (захист від повторної доставки update_id).
CREATE TABLE IF NOT EXISTS app.tg_centrum_updates (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL,
  ruimte text NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bot_id uuid NOT NULL REFERENCES app.tg_centrum_bots(id) ON DELETE CASCADE,
  update_id bigint NOT NULL,
  chat_id text NOT NULL DEFAULT '',
  thread_id bigint,
  message_id bigint,
  afzender_tg_id text NOT NULL DEFAULT '',
  soort text NOT NULL DEFAULT 'message',
  samenvatting text NOT NULL DEFAULT '',
  ai_antwoord text NOT NULL DEFAULT '',
  ontvangen_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bot_id, update_id)
);

CREATE INDEX IF NOT EXISTS idx_tg_centrum_updates_eigenaar
  ON app.tg_centrum_updates (user_id, ruimte, ontvangen_op DESC);

-- 6) Примусове RLS (FORCE ROW LEVEL SECURITY) для ізоляції за (user_id, ruimte).
REVOKE ALL ON TABLE app.tg_centrum_bots FROM PUBLIC;
REVOKE ALL ON TABLE app.tg_centrum_kanalen FROM PUBLIC;
REVOKE ALL ON TABLE app.tg_centrum_items FROM PUBLIC;
REVOKE ALL ON TABLE app.tg_centrum_updates FROM PUBLIC;

ALTER TABLE app.tg_centrum_bots ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_bots FORCE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_kanalen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_kanalen FORCE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_items FORCE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tg_centrum_updates FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
  pol text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tg_centrum_bots', 'tg_centrum_kanalen', 'tg_centrum_items', 'tg_centrum_updates'] LOOP
    pol := t || '_eigen';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'app' AND tablename = t AND policyname = pol
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON app.%I USING (current_user::text <> ''mijnruimte_app'' OR (user_id = NULLIF(current_setting(''app.user_id'', true), '''') AND ruimte = NULLIF(current_setting(''app.ruimte'', true), ''''))) WITH CHECK (current_user::text <> ''mijnruimte_app'' OR (user_id = NULLIF(current_setting(''app.user_id'', true), '''') AND ruimte = NULLIF(current_setting(''app.ruimte'', true), '''')))',
        pol, t
      );
    END IF;
  END LOOP;
END $$;

-- 7) Ідемпотентні права ролям mijnruimte_app та mijnruimte_system (сумісно з shadow-перевіркою).
DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.tg_centrum_bots, app.tg_centrum_kanalen, app.tg_centrum_items, app.tg_centrum_updates TO mijnruimte_app;
    GRANT USAGE, SELECT ON SEQUENCE app.tg_centrum_updates_id_seq TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON app.tg_centrum_bots, app.tg_centrum_kanalen, app.tg_centrum_items, app.tg_centrum_updates TO mijnruimte_system;
    GRANT USAGE, SELECT ON SEQUENCE app.tg_centrum_updates_id_seq TO mijnruimte_system;
  END IF;
END $r$;
