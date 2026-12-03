-- 0343 — Прапорець власних латинських і кириличних доменів користувачів (DOMEIN-001, 30.11.2026).
-- 0343 — Functievlag voor eigen Latijnse en cyrillische domeinen van gebruikers (DOMEIN-001, 30.11.2026).
-- Початковий стан вимкнено за правилом VLAG-001; опис не перевищує 300 символів.
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'eigen-domeinen-v1',
  'Власні латинські та кириличні домени, мовні шляхи, пошта на своєму домені й постачальники DNS. | Eigen Latijnse en cyrillische domeinen, taalpaden, e-mail op eigen domein en DNS-aanbieders.',
  false, false
)
ON CONFLICT (sleutel) DO NOTHING;
