-- 0383 — ПАІ op de gedeelde diensten van de site (besluit eigenaar 10.12.2026; t531u: geen parallelle kopieën).
--   • toestemmingen  → app.ai_grants (agent «ПАІ», platform 'proactief'; mogelijkheden mail.read/mail.draft/mail.send/calendar.write/ai.extern,
--                      scope { bron, recht }) — zelfde termijnen, «Стоп», blokkeren en intrekken als voor elke AI;
--   • voorstellen    → app.ai_bevestiging (soorten proactief.*), met een eigen, langere wachttijd «чекає власника»: tot 7 dagen
--                      (shared/proactief/model.ts VOORSTEL_WACHT_DAGEN). Andere soorten houden hun 30 minuten;
--   • journaal       → het gedeelde journaal app.audit (owner.proactief.*): alleen toevoegen, hashketen.
-- De tabellen proactief_toestemming, proactief_journaal en proactief_voorstel van de eerste versie van 0380 (nooit uitgerold) verdwijnen.

DROP TABLE IF EXISTS app.proactief_voorstel;
DROP TABLE IF EXISTS app.proactief_journaal;
DROP TABLE IF EXISTS app.proactief_toestemming;

-- ai_bevestiging: de termijncontrole kent de soort. Het oude, naamloze CHECK (≤ 31 minuten) wordt vervangen door één met naam.
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'app.ai_bevestiging'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%verloopt_op%' LOOP
    EXECUTE format('ALTER TABLE app.ai_bevestiging DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE app.ai_bevestiging ADD CONSTRAINT ai_bevestiging_termijn CHECK (
  verloopt_op > aangemaakt_op
  AND verloopt_op <= aangemaakt_op + CASE WHEN soort LIKE 'proactief.%' THEN interval '7 days 1 minute' ELSE interval '31 minutes' END
);

-- Ontdubbelen van voorstellen (zelfde vondst = zelfde verzoek): optionele bronsleutel per mens.
ALTER TABLE app.ai_bevestiging ADD COLUMN IF NOT EXISTS bron_sleutel text CHECK (bron_sleutel IS NULL OR length(bron_sleutel) BETWEEN 1 AND 180);
CREATE UNIQUE INDEX IF NOT EXISTS ai_bevestiging_bron_sleutel_uniek ON app.ai_bevestiging (user_id, bron_sleutel) WHERE bron_sleutel IS NOT NULL;
CREATE INDEX IF NOT EXISTS ai_bevestiging_soort_idx ON app.ai_bevestiging (user_id, soort, aangemaakt_op DESC);
