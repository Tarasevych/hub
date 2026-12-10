-- 0380 — UITROL-005: прапорець єдиного автомата станів і наскрізної телеметрії оновлень (типово вимкнений за VLAG-001).
-- 0380 — UITROL-005: functievlag voor de uniforme toestandsmachine en end-to-end updatetelemetrie (standaard uit conform VLAG-001).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'uitrol-keten-v1',
  'Єдиний автомат станів системи оновлення: безперервна синхронізація етапів, спокійний індикатор рестарту та миттєві сповіщення на /updates',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;
