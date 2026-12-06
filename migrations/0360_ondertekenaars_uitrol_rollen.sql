-- E2/E3 (06.12.2026) · Ключі підпису агентів і людей + підписані ролі у випуску.
-- Прапорці agent-handtekening-v1 і uitrol-rollen-v1 типово вимкнені.

-- Таблиця ключів підпису (E2)
CREATE TABLE IF NOT EXISTS app.ondertekenaars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  soort text NOT NULL CHECK (soort IN ('mens', 'agent')),
  naam text NOT NULL,
  platform text,
  publieke_sleutel text NOT NULL, -- SSH ed25519 public key
  vingerafdruk text NOT NULL,
  geregistreerd_door uuid REFERENCES app.gebruikers(id),
  aangemaakt timestamptz NOT NULL DEFAULT now(),
  staat text NOT NULL DEFAULT 'actief' CHECK (staat IN ('actief', 'ingetrokken', 'vervangen')),
  vertrouwen text DEFAULT 'basis'
);

-- Ролі у випуску (E3)
CREATE TABLE IF NOT EXISTS app.uitrol_rollen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uitrol_versie text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('gebouwd', 'gecontroleerd', 'geïnstalleerd', 'teruggedraaid')),
  ondertekenaar_id uuid REFERENCES app.ondertekenaars(id),
  handtekening text, -- SSHSIG
  tijdstip timestamptz NOT NULL DEFAULT now(),
  resultaat text
);

-- Прапорці (типово вимкнені)
INSERT INTO app.vlaggen (sleutel, actief, alleen_eigenaar, omschrijving)
VALUES
  ('agent-handtekening-v1', false, false, 'E2: ключі підпису агентів і людей, підписані внески'),
  ('uitrol-rollen-v1', false, false, 'E3: підписані ролі у випуску (зібрав/перевірив/встановив/повернув)')
ON CONFLICT (sleutel) DO NOTHING;

-- RLS базові (тільки власник і агенти з дозволом)
ALTER TABLE app.ondertekenaars ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_rollen ENABLE ROW LEVEL SECURITY;

-- Журнал змін (додати пізніше за потреби)
COMMENT ON TABLE app.ondertekenaars IS 'E2: ключі підпису агентів і людей (SSH ed25519). Прапорець agent-handtekening-v1.';
COMMENT ON TABLE app.uitrol_rollen IS 'E3: підписані ролі у випуску. Прапорець uitrol-rollen-v1.';
