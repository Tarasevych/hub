-- THINQ-001: huis_integraties.soort mag naast Home Assistant ook LG ThinQ noemen.
-- Business blijft in de adapter PARTNER_VEREIST; de constraint laat de soort alleen toe
-- zodat een latere partnergateway geen tweede migratie van de kolom nodig heeft.
ALTER TABLE app.huis_integraties DROP CONSTRAINT IF EXISTS huis_integraties_soort_check;
ALTER TABLE app.huis_integraties
  ADD CONSTRAINT huis_integraties_soort_check
  CHECK (soort IN ('home-assistant', 'lg-thinq', 'lg-thinq-business'));
