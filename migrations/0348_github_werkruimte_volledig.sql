-- 0348 — Повна інтеграція робочого простору GitHub у Моєму просторі: прапорець нововведення за VLAG-001,
-- збережені профілі облікових записів і дозволених сховищ, двосторонній міст із Календарем та реєстр зв'язків із Поштою (GITHUB-001, 01.12.2026).
-- 0348 — Volledige GitHub-werkruimte in Mijn Ruimte: functievlag volgens VLAG-001,
-- bewaarde accountprofielen en toegestane opslagplaatsen, tweerichtingsbrug met Agenda en koppelingsregister voor Post (GITHUB-001, 01.12.2026).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'github-werkruimte-volledig',
  'Єдиний інтегрований робочий простір GitHub із живим контекстом ШІ, мостами пошти, календаря, сповіщень, пристроїв та адмінпанеллю. | Geïntegreerde GitHub-werkruimte met AI-context, post-, agenda-, meldings-, apparaat- en beheerbruggen.',
  false, false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 1. Профілі підключених облікових записів GitHub користувача в розрізі просторів ('prive' | 'technisch').
-- Маркер доступу зберігається винятково запечатаним через zegelPad; відкриті ключі чи таємниці сюди ніколи не записуються.
CREATE TABLE IF NOT EXISTS app.github_account_profielen (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  text        NOT NULL CHECK (user_id <> ''),
  ruimte                   text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  login                    text        NOT NULL CHECK (char_length(login) BETWEEN 1 AND 80),
  naam                     text        NOT NULL DEFAULT '' CHECK (char_length(naam) <= 160),
  account_soort            text        NOT NULL DEFAULT 'User' CHECK (account_soort IN ('User', 'Organization', 'Bot')),
  avatar_url               text        NOT NULL DEFAULT '' CHECK (char_length(avatar_url) <= 500),
  via                      text        NOT NULL CHECK (via IN ('oauth', 'app', 'pat')),
  scopes                   text[]      NOT NULL DEFAULT '{}'::text[],
  toegestane_repos         text[]      NOT NULL DEFAULT '{}'::text[],
  token_zegel              text        NOT NULL DEFAULT '' CHECK (char_length(token_zegel) <= 4096),
  vernieuwing_zegel        text        NOT NULL DEFAULT '' CHECK (char_length(vernieuwing_zegel) <= 4096),
  installatie_id           bigint      NOT NULL DEFAULT 0,
  verloopt_op              timestamptz,
  actief                   boolean     NOT NULL DEFAULT false,
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, login, via)
);
CREATE INDEX IF NOT EXISTS github_account_profielen_lade_idx
  ON app.github_account_profielen (user_id, ruimte, actief DESC, bijgewerkt_op DESC);

-- 2. Двосторонній реєстр зв'язків об'єктів GitHub (завдання, запит на злиття, етап, випуск) із подіями Календаря у межах простору.
CREATE TABLE IF NOT EXISTS app.github_agenda_koppelingen (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  text        NOT NULL CHECK (user_id <> ''),
  ruimte                   text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  sleutel                  text        NOT NULL CHECK (char_length(sleutel) BETWEEN 4 AND 200),
  bron_soort               text        NOT NULL CHECK (bron_soort IN ('issue', 'pull', 'milestone', 'release')),
  full_name                text        NOT NULL CHECK (full_name ~ '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$'),
  nummer                   integer     NOT NULL DEFAULT 0 CHECK (nummer >= 0),
  titel                    text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 300),
  vervaldatum              timestamptz NOT NULL,
  tijdzone                 text        NOT NULL DEFAULT 'Europe/Brussels' CHECK (char_length(tijdzone) BETWEEN 2 AND 80),
  agenda_id                text        NOT NULL DEFAULT 'primary' CHECK (char_length(agenda_id) BETWEEN 1 AND 240),
  event_id                 text        NOT NULL DEFAULT '' CHECK (char_length(event_id) <= 240),
  event_bron               text        NOT NULL DEFAULT 'google' CHECK (event_bron IN ('google', 'caldav', 'ics', 'lokaal')),
  doel_url                 text        NOT NULL DEFAULT '' CHECK (char_length(doel_url) <= 500),
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, sleutel)
);
CREATE INDEX IF NOT EXISTS github_agenda_koppelingen_lade_idx
  ON app.github_agenda_koppelingen (user_id, ruimte, vervaldatum ASC);

-- 3. Безвмістовий реєстр зв'язків між об'єктами GitHub та листами Пошти (без збереження приватного тексту листів).
CREATE TABLE IF NOT EXISTS app.github_mail_koppelingen (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  text        NOT NULL CHECK (user_id <> ''),
  ruimte                   text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  sleutel                  text        NOT NULL CHECK (char_length(sleutel) BETWEEN 4 AND 200),
  full_name                text        NOT NULL CHECK (full_name ~ '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$'),
  doel_soort               text        NOT NULL CHECK (doel_soort IN ('issue', 'pull', 'release', 'ci', 'mention', 'review')),
  nummer                   integer     NOT NULL DEFAULT 0 CHECK (nummer >= 0),
  account_id               text        NOT NULL CHECK (char_length(account_id) BETWEEN 1 AND 300),
  message_id               text        NOT NULL CHECK (char_length(message_id) BETWEEN 1 AND 300),
  onderwerp_kort           text        NOT NULL DEFAULT '' CHECK (char_length(onderwerp_kort) <= 240),
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, sleutel)
);
CREATE INDEX IF NOT EXISTS github_mail_koppelingen_lade_idx
  ON app.github_mail_koppelingen (user_id, ruimte, full_name, aangemaakt_op DESC);

ALTER TABLE app.github_account_profielen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.github_account_profielen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS github_account_profielen_eigen ON app.github_account_profielen;
CREATE POLICY github_account_profielen_eigen ON app.github_account_profielen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

ALTER TABLE app.github_agenda_koppelingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.github_agenda_koppelingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS github_agenda_koppelingen_eigen ON app.github_agenda_koppelingen;
CREATE POLICY github_agenda_koppelingen_eigen ON app.github_agenda_koppelingen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

ALTER TABLE app.github_mail_koppelingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.github_mail_koppelingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS github_mail_koppelingen_eigen ON app.github_mail_koppelingen;
CREATE POLICY github_mail_koppelingen_eigen ON app.github_mail_koppelingen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.github_account_profielen,
      app.github_agenda_koppelingen,
      app.github_mail_koppelingen
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.github_account_profielen,
      app.github_agenda_koppelingen,
      app.github_mail_koppelingen
    TO mijnruimte_system;
  END IF;
END
$r$;
