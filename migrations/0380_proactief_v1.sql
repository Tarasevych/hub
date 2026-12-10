-- 0380 — Проактивний AI-асистент (ПАІ), перша версія: налаштування й правила (PROACTIEF-002, 10.12.2026).
-- 0380 — Proactieve AI-assistent (ПАІ), eerste versie: instelling en regels (PROACTIEF-002, 10.12.2026).
-- Ontwerp: docs/proactieve-assistent/ADR-001.uk.md §2. Inzichten krijgen GEEN eigen tabel: ze gaan naar app.melding_ecosysteem_gebeurtenissen (kanaal «proactief»).
--
-- Strikte RLS ZONDER uitzondering voor de beheerder: ENABLE + FORCE en één beleid «user_id = app.huidige_gebruiker()» voor alle rollen
-- onder RLS. Let op: mijnruimte_system heeft BYPASSRLS (rechten.sql); de servercode leest deze tabellen daarom ALLEEN via
-- alsGebruiker(userId, …) als mijnruimte_app (backend/proactief/opslag.ts) en weigert te werken als de rollen niet gescheiden zijn.

-- 1) Vlaggen, alle zes standaard UIT (regel VLAG-001, zoals 0367).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage) VALUES
  ('proactief-v1', 'AI-асистент: головний перемикач (майстер, журнал, центр конфіденційності). | AI-assistent: hoofdschakelaar (wizard, journaal, privacycentrum).', false, false, 0),
  ('proactief-prijs-mail-v1', 'AI-асистент: зміна ціни з заголовків листів. | AI-assistent: prijswijzigingen uit e-mailkoppen.', false, false, 0),
  ('proactief-agenda-overlap-v1', 'AI-асистент: накладки в календарі. | AI-assistent: overlappende afspraken.', false, false, 0),
  ('proactief-briefing-v1', 'AI-асистент: ранковий брифінг на сайті. | AI-assistent: ochtendbriefing op de site.', false, false, 0),
  ('proactief-briefing-telegram-v1', 'AI-асистент: брифінг у Telegram (чати з правом «Сповіщення», тихі години). | AI-assistent: briefing in Telegram (chats met recht «Meldingen», stille uren).', false, false, 0)
ON CONFLICT (sleutel) DO NOTHING;

-- 2) Instelling en wizard. ingesteld_op NULL = wizard niet afgerond: de assistent leest en doet niets. Geen standaardmotor.
CREATE TABLE IF NOT EXISTS app.proactief_instelling (
  user_id           text        PRIMARY KEY,
  ruimte            text        NOT NULL DEFAULT 'prive' CHECK (ruimte = 'prive'),
  ingesteld_op      timestamptz,
  analyse_motor     text        CHECK (analyse_motor IS NULL OR analyse_motor IN ('regels', 'ollama', 'extern')),
  extern_aanbieder  text        CHECK (extern_aanbieder IS NULL OR extern_aanbieder ~ '^[a-z0-9-]{2,40}$'),
  briefing_tijd     text        CHECK (briefing_tijd IS NULL OR briefing_tijd ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  telegram_titels   boolean     NOT NULL DEFAULT false,
  laatste_briefing  date,
  wizard_gemeld_op  timestamptz,
  rollen_gemeld_op  timestamptz,
  bijgewerkt_op     timestamptz NOT NULL DEFAULT now()
);

-- 3) Regels (volgregels). toestand: alleen afgeleide waarden (laatste prijs per leverancier, gezien-sleutels als hash), nooit inhoud van brieven.
CREATE TABLE IF NOT EXISTS app.proactief_regel (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       text        NOT NULL,
  ruimte        text        NOT NULL DEFAULT 'prive' CHECK (ruimte = 'prive'),
  soort         text        NOT NULL CHECK (soort IN ('prijs-mail', 'agenda-overlap', 'ochtend-briefing', 'advertenties')),
  aan           boolean     NOT NULL DEFAULT false,
  bronnen       jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(bronnen) = 'array' AND jsonb_array_length(bronnen) <= 10),
  criteria      jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(criteria) = 'object'),
  toestand      jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(toestand) = 'object'),
  interval_min  integer     NOT NULL DEFAULT 60 CHECK (interval_min BETWEEN 15 AND 1440),
  laatst_op     timestamptz,
  volgende_op   timestamptz,
  gestopt_op    timestamptz,
  aangemaakt_op timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proactief_regel_gebruiker_idx ON app.proactief_regel (user_id, aan, volgende_op);

-- 4–6) GEEN eigen tabellen voor toestemmingen, journaal en voorstellen (besluit eigenaar 10.12.2026, t531u): die lopen via de
-- gedeelde diensten — app.ai_grants (agent «ПАІ», platform 'proactief'), app.ai_bevestiging (soorten proactief.*) en het gedeelde
-- journaal app.audit (owner.proactief.*). Zie 0383.

-- 7) Strikte RLS op beide tabellen, zonder uitzondering «current_user <> 'mijnruimte_app'».
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['proactief_instelling', 'proactief_regel'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', t || '_eigen', t);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR ALL USING (user_id = app.huidige_gebruiker()) WITH CHECK (user_id = app.huidige_gebruiker() AND ruimte = ''prive'')', t || '_eigen', t);
  END LOOP;
END $$;
