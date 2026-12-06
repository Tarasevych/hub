-- 0358 — Прапорець вибору способу підключення ПК (PCKOP-001, 04.12.2026).
-- 0358 — Functievlag voor de keuze van koppelmethode voor de pc (PCKOP-001, 04.12.2026).
--
-- Прапорець pc-koppelen-v1, початково вимкнений (правило VLAG-001). Лише додавання. Повторний запуск безпечний.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  ('pc-koppelen-v1',
   'Підключення ПК з вибором способу (Windows, macOS, Linux) і одноразовим кодом. | PC koppelen met keuze van methode (Windows, macOS, Linux) en een eenmalige code.',
   false, false)
ON CONFLICT (sleutel) DO NOTHING;
