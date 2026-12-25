-- 0391 — SNELHEID-001 (25.12.2026): прискорення відкриття сторінок, дельта-індекс потоку сповіщень
-- та наскрізна неперервність робочого стану між піддоменами й пристроями (werkstaat-continuiteit-v1).
-- 0391 — SNELHEID-001: snellere paginastart, delta-index voor de meldingenstroom en doorlopende werkstaat
-- tussen subdomeinen en apparaten (werkstaat-continuiteit-v1, standaard UIT volgens VLAG-001).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'werkstaat-continuiteit-v1',
  'Наскрізне збереження підменю, тумблерів, місця зупинки й зашифрованих чернеток між піддоменами та пристроями. | Doorlopend behoud van submenu’s, schakelaars, laatste plek en versleutelde concepten.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

DO $$
BEGIN
  IF to_regclass('app.melding_ecosysteem_gebeurtenissen') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_melding_eco_geb_user_ruimte_bijgewerkt ON app.melding_ecosysteem_gebeurtenissen (user_id, ruimte, bijgewerkt_op DESC)';
  END IF;
END $$;
