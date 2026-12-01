-- 0348 — Прапорець центральної системи керування агентами ШІ Mijn Ruimte (AGENTEN-001, 01.12.2026).
-- 0348 — Functievlag voor het centrale AI-agentenbeheersysteem van Mijn Ruimte (AGENTEN-001, 01.12.2026).
-- Початковий стан вимкнено за правилом VLAG-001; опис не перевищує 300 символів.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'agenten-systeem-v1',
  'Центральна система керування агентами ШІ, єдиний реєстр можливостей, знання Mijn Ruimte, взаємодія агентів і контрольована автоматизація. | Centraal AI-agentensysteem, mogelijkhedenregister, Mijn Ruimte-kennis, samenwerking en gecontroleerde automatisering.',
  false, false
)
ON CONFLICT (sleutel) DO NOTHING;
