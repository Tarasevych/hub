-- 0383 — UITROL-007: повна заміна блоку «Останні розгортання» за еталоном uitrol-recent-prototype.html під прапорцем uitrol-recent-v3 (12.12.2026).
-- 0383 — UITROL-007: volledige vervanging van het blok «Laatste uitrollen» volgens uitrol-recent-prototype.html achter functievlag uitrol-recent-v3 (12-12-2026).

-- 1) Прапорець можливості (типово вимкнений згідно з VLAG-001 / VLAG-002; довжина опису <= 300 символів згідно з 0038_feature_flags.sql).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'uitrol-recent-v3',
  'Новий блок «Останні розгортання» з конвеєром, творчим чатом коментарів, оглядом напрацювань і мобільним підтвердженням. | Nieuw blok «Laatste uitrollen» met stappenband, creatieve opmerkingenchat, verkenning en mobiele bevestiging.',
  false,
  false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Розширений структурований стан творчих вкладень коментаря (таблиці, аудіохвилі з мітками часу, полотно анотацій, формули, графіки).
ALTER TABLE app.uitrol_opmerkingen
  ADD COLUMN IF NOT EXISTS rijke_staat jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(rijke_staat) = 'object');

-- 3) Реєстр напрацювань колег («Огляд · Напрацювання колег» / «Verkennen · Artefacten van collega’s») для адаптації під випуски.
CREATE TABLE IF NOT EXISTS app.uitrol_verkennen_artefacten (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  sleutel             text        NOT NULL UNIQUE CHECK (char_length(sleutel) BETWEEN 1 AND 120),
  soort               text        NOT NULL DEFAULT 'config' CHECK (soort IN ('config', 'checklist', 'prompt', 'script')),
  titel_uk            text        NOT NULL CHECK (char_length(titel_uk) BETWEEN 1 AND 240),
  titel_nl            text        NOT NULL DEFAULT '' CHECK (char_length(titel_nl) <= 240),
  samenvatting_uk     text        NOT NULL DEFAULT '' CHECK (char_length(samenvatting_uk) <= 1200),
  samenvatting_nl     text        NOT NULL DEFAULT '' CHECK (char_length(samenvatting_nl) <= 1200),
  inhoud              text        NOT NULL DEFAULT '' CHECK (char_length(inhoud) <= 24000),
  auteur_id           text        NOT NULL DEFAULT 'owner' CHECK (auteur_id <> ''),
  auteur_naam         text        NOT NULL DEFAULT '' CHECK (char_length(auteur_naam) <= 160),
  etiketten           jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(etiketten) = 'array'),
  aanpassingen_teller integer     NOT NULL DEFAULT 0 CHECK (aanpassingen_teller >= 0),
  aangemaakt_op       timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS uitrol_verkennen_artefacten_soort_idx
  ON app.uitrol_verkennen_artefacten (soort, bijgewerkt_op DESC);

-- 4) Суворий захист доступу на рівні рядків (FORCE RLS: лише системна роль адміністративного контуру).
REVOKE ALL ON TABLE app.uitrol_verkennen_artefacten FROM PUBLIC;

ALTER TABLE app.uitrol_verkennen_artefacten ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.uitrol_verkennen_artefacten FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS uitrol_verkennen_artefacten_systeem ON app.uitrol_verkennen_artefacten;
CREATE POLICY uitrol_verkennen_artefacten_systeem ON app.uitrol_verkennen_artefacten
  USING (current_user::text <> 'mijnruimte_app')
  WITH CHECK (current_user::text <> 'mijnruimte_app');
