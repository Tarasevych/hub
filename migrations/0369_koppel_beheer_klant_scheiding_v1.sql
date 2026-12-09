-- KOPPEL-001: розмежування адмін-конфігурації та клієнтського хабу інтеграцій
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'koppel-scheiding-v1',
  'Розмежування керування ключами (admin) та єдиного клієнтського хабу інтеграцій (hub/integraties, cloud, mail, github, huis, api) | Scheiding van sleutelbeheer (admin) en een gecentraliseerde klant-integratiehub (hub/integraties, cloud, mail, github, huis, api)',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;
