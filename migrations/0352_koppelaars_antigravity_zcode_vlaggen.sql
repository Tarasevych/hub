-- 0352 — Прапорці з'єднувачів /zcode і /antigravity v2 (KOPPELAARS-001, 03.12.2026).
-- 0352 — Functievlaggen van de koppelaars /zcode en /antigravity v2 (KOPPELAARS-001, 03.12.2026).
-- Початковий стан вимкнено за правилом VLAG-001; опис не перевищує 300 символів. Прапорець вмикає функцію, а не право.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  ('koppelaar-zcode-v1',
   'З''єднувач ZCode за власною адресою /zcode і картка в Агенти → Конектори. | Koppelaar ZCode op het eigen adres /zcode en kaart in Agenten → Connectors.',
   false, false),
  ('koppelaar-antigravity-v2',
   'Новий рецепт Antigravity (mcp_config.json, serverUrl) і посилання на плагін mijn-ruimte. | Nieuw Antigravity-recept (mcp_config.json, serverUrl) en verwijzing naar de plug-in mijn-ruimte.',
   false, false)
ON CONFLICT (sleutel) DO NOTHING;
