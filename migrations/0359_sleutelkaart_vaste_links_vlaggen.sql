-- 0359 — Прапорці карти ключів і сталих посилань (SLEUTELKAART-001, 05.12.2026).
-- 0359 — Functievlaggen voor de sleutelkaart en de vaste links (SLEUTELKAART-001, 05.12.2026).
--
-- Прапорці sleutelkaart-v1 і vaste-links-v1, початково вимкнені (правило VLAG-001). Лише додавання: нічого не видаляється.
-- Повторний запуск безпечний. Відкат: старий код прапорців не читає; рядки можна лишити.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  ('sleutelkaart-v1',
   'Вкладка «Карта ключів» на сторінці «Секрети й ключі»: які дані, яким ключем, де ключ, хто відкриває, як відновити. | Tabblad «Sleutelkaart» op «Geheimen en sleutels»: welke gegevens, welke sleutel, waar, wie opent, herstel.',
   false, false),
  ('vaste-links-v1',
   'Сталі посилання /go/<назва>, що завжди ведуть на поточне місце сторінки, і вкладка з їх переліком. | Vaste links /go/<naam> die altijd naar de huidige plaats van een pagina leiden, en een tabblad met de lijst.',
   false, false)
ON CONFLICT (sleutel) DO NOTHING;
