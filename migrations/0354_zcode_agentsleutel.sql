-- KOPPELAARS-001 (03.12.2026) · Ключ tvh_ для ZCode прив'язується до одного агента.
-- Sleutel tvh_ voor ZCode wordt aan één agent gebonden.
--
-- Нова колонка agent у app.mcp_console_tokens. Порожнє значення (NULL) = звичайний ключ дошки, як і досі.
-- Значення 'zcode' = ключ діє ЛИШЕ на адресі /zcode і ніде більше (не на /mcp, не на інших агентах, не у дверях).
-- Nieuwe kolom agent. NULL = gewone sleutel van het bord, zoals voorheen. 'zcode' = de sleutel werkt ALLEEN op /zcode.
--
-- Лише додавання: нічого не видаляється й не перейменовується. Відкат: колонку можна лишити (NULL для всіх старих рядків),
-- код без цієї колонки її просто не читає. Terugdraaien: de kolom mag blijven; oude code leest haar niet.
ALTER TABLE app.mcp_console_tokens ADD COLUMN IF NOT EXISTS agent text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_console_tokens_agent_check') THEN
    ALTER TABLE app.mcp_console_tokens ADD CONSTRAINT mcp_console_tokens_agent_check CHECK (agent IS NULL OR agent IN ('zcode'));
  END IF;
END $$;

COMMENT ON COLUMN app.mcp_console_tokens.agent IS
  'KOPPELAARS-001: NULL = gewone bordsleutel; zcode = sleutel alleen geldig op https://mcp.tarasevych.com/zcode (vlag koppelaar-zcode-v1).';
