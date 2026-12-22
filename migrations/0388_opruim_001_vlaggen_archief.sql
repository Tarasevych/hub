-- 0388 — OPRUIM-001: архівування 4 невикористовуваних прапорців-привидів і 4 виведених із коду перемикачів
-- та очищення прострочених тимчасових рядків у app.feature_flag_tests (ідемпотентно, без втрати робочих даних).
-- 0388 — OPRUIM-001: archivering van 4 ongebruikte spookvlaggen en 4 uit de code gehaalde schakelaars
-- en opschoning van verlopen testrijen in app.feature_flag_tests (idempotent, zonder verlies van werkgegevens).

UPDATE app.feature_flags
SET aan = false,
    standaard = false,
    gearchiveerd_op = COALESCE(gearchiveerd_op, now()),
    gewijzigd_op = now(),
    gewijzigd_door = 'OPRUIM-001'
WHERE sleutel IN (
  'identiteit-account-atelier',
  'identiteit-account-maquette',
  'sitebouwer-vnext-v1',
  'uitrol-keten-v1',
  'accountmenu-v2',
  'tech-ruimtes-v2-schaduw',
  'menu-kalender-foto-eigen',
  'aanmeldmethoden-kaart-v2'
);

DELETE FROM app.feature_flag_tests WHERE tot < now();
