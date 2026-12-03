-- 0356 — Прапорець справжнього показника пам’яті на картці «Сервер» (GEHEUGEN-001, 03.12.2026).
-- 0356 — Functievlag van de echte geheugenweergave op de kaart «Server» (GEHEUGEN-001, 03.12.2026).
-- Початковий стан вимкнено за правилом VLAG-001; опис не довший за 300 символів. Прапорець вмикає вигляд, а не право.
-- Нічого не видаляється. Повторний запуск безпечний.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  ('tech-server-geheugen-v1',
   'Справжня зайнятість пам’яті на картці «Сервер»: без кешу у відсотках, окремо кеш і запас на диску. | Echte geheugenbezetting op de kaart «Server»: percentage zonder cache, cache en wisselgeheugen apart.',
   false, false)
ON CONFLICT (sleutel) DO NOTHING;
