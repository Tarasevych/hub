-- 0392 — ONTWERP-001: повне вилучення 8 раніше заархівованих (0388) перемикачів зі статусом opruimen із app.feature_flags.
-- 0392 — ONTWERP-001: definitieve verwijdering van de 8 eerder gearchiveerde (0388) opruimen-vlaggen uit app.feature_flags.

DELETE FROM app.feature_flags WHERE sleutel IN (
  'identiteit-account-atelier',
  'identiteit-account-maquette',
  'sitebouwer-vnext-v1',
  'uitrol-keten-v1',
  'accountmenu-v2',
  'tech-ruimtes-v2-schaduw',
  'menu-kalender-foto-eigen',
  'aanmeldmethoden-kaart-v2'
);
