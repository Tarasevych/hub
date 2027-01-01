-- 0395 — Єдине вікно контексту ШІ-агентів і проксі зовнішніх MCP на з’єднувачі v2 (EENHEID-001, 01.01.2027):
--   Типово вимкнений прапорець mcp-eenheid-context-v1 (aan = false, standaard = false) згідно з VLAG-001.

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'mcp-eenheid-context-v1',
  'Єдиний стартовий мета-інструмент контексту й авторозподілу навичок ШІ та проксіювання підключених зовнішніх серверів MCP через з’єднувач mcp.tarasevych.com/<agent>.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;
