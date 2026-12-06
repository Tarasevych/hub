-- 0356 — Прапорець справжнього показника пам’яті в блоці «Сервер» (GEHSTAND-001, 03.12.2026).
-- 0356 — Functievlag van de echte geheugenstand in het blok «Server» (GEHSTAND-001, 03.12.2026).
--
-- Прапорець geheugenstand-v1, початково вимкнений (правило VLAG-001); опис не довший за 300 символів.
-- З вимкненим прапорцем блок показує попередню цифру (зайнятість разом із кешем). Лише додавання: нічого не видаляється.
-- Повторний запуск безпечний. Відкат: старий код прапорця не читає; рядок можна лишити.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  ('geheugenstand-v1',
   'Справжня зайнятість пам’яті в блоці «Сервер» (без кешу), окремо кеш і запас на диску, підказка «?». | Echte geheugenbezetting in het blok «Server» (zonder cache), apart cache en reserve op schijf, toelichting «?».',
   false, false)
ON CONFLICT (sleutel) DO NOTHING;
