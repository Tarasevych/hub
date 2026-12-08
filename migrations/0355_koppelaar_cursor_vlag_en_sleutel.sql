-- 0355 — Прапорець з'єднувача Cursor і ключ tvh_, прив'язаний до Cursor (KOPPELAAR-CURSOR-001, 03.12.2026).
-- 0355 — Functievlag van de koppelaar Cursor en een aan Cursor gebonden tvh_-sleutel (KOPPELAAR-CURSOR-001, 03.12.2026).
--
-- 1. Прапорець koppelaar-cursor-v1, початково вимкнений (правило VLAG-001); опис не довший за 300 символів.
-- 2. Обмеження колонки app.mcp_console_tokens.agent (міграція 0354) тепер знає й 'cursor'. Ключ з agent = 'cursor' діє ЛИШЕ на
--    адресі /cursor і лише з увімкненим прапорцем. Старі рядки не змінюються (NULL = звичайний ключ дошки, 'zcode' = ZCode).
-- Лише додавання: нічого не видаляється, крім заміни одного обмеження ширшим. Повторний запуск безпечний.
-- Відкат: старий код значення 'cursor' не створює і не читає; обмеження можна лишити.
-- Не перевірено на живому Postgres (бази в цьому середовищі немає).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  ('koppelaar-cursor-v1',
   'Плагін Cursor, суворі адреси повернення OAuth Cursor і ключ tvh_ для /cursor. | Cursor-plug-in, strikte OAuth-terugkeeradressen van Cursor en tvh_-sleutel voor /cursor.',
   false, false)
ON CONFLICT (sleutel) DO NOTHING;

-- Колонку agent створює міграція 0354 (тут її не дублюємо). · De kolom agent maakt migratie 0354 (hier niet nog eens).
DO $cursor_sleutel$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_console_tokens_agent_check') THEN
    ALTER TABLE app.mcp_console_tokens DROP CONSTRAINT mcp_console_tokens_agent_check;
  END IF;
  ALTER TABLE app.mcp_console_tokens ADD CONSTRAINT mcp_console_tokens_agent_check CHECK (agent IS NULL OR agent IN ('zcode', 'cursor'));
END $cursor_sleutel$;

COMMENT ON COLUMN app.mcp_console_tokens.agent IS
  'NULL = gewone bordsleutel; zcode = alleen /zcode (vlag koppelaar-zcode-v1, 0354); cursor = alleen /cursor (vlag koppelaar-cursor-v1, 0355).';
