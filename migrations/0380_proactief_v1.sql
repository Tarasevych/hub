-- 0380 — Проактивний AI-асистент (ПАІ), перша версія: налаштування, правила, дозволи, журнал, пропозиції (PROACTIEF-002, 10.12.2026).
-- 0380 — Proactieve AI-assistent (ПАІ), eerste versie: instelling, regels, toestemmingen, journaal, voorstellen (PROACTIEF-002, 10.12.2026).
-- Ontwerp: docs/proactieve-assistent/ADR-001.uk.md §2. Inzichten krijgen GEEN eigen tabel: ze gaan naar app.melding_ecosysteem_gebeurtenissen (kanaal «proactief»).
--
-- Strikte RLS ZONDER uitzondering voor de beheerder: ENABLE + FORCE en één beleid «user_id = app.huidige_gebruiker()» voor alle rollen
-- onder RLS. Let op: mijnruimte_system heeft BYPASSRLS (rechten.sql); de servercode leest deze tabellen daarom ALLEEN via
-- alsGebruiker(userId, …) als mijnruimte_app (backend/proactief/opslag.ts) en weigert te werken als de rollen niet gescheiden zijn.
-- Geen plafond op termijnen: verloopt_op NULL = «Завжди» (zonder einde). De enige CHECK is samenhang: «altijd» ⇔ geen einde.

-- 1) Vlaggen, alle zes standaard UIT (regel VLAG-001, zoals 0367).
INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage) VALUES
  ('proactief-v1', 'AI-асистент: головний перемикач (майстер, журнал, центр конфіденційності). | AI-assistent: hoofdschakelaar (wizard, journaal, privacycentrum).', false, false, 0),
  ('proactief-prijs-mail-v1', 'AI-асистент: зміна ціни з заголовків листів. | AI-assistent: prijswijzigingen uit e-mailkoppen.', false, false, 0),
  ('proactief-agenda-overlap-v1', 'AI-асистент: накладки в календарі. | AI-assistent: overlappende afspraken.', false, false, 0),
  ('proactief-briefing-v1', 'AI-асистент: ранковий брифінг на сайті. | AI-assistent: ochtendbriefing op de site.', false, false, 0),
  ('proactief-briefing-telegram-v1', 'AI-асистент: брифінг у Telegram (окремий дозвіл). | AI-assistent: briefing in Telegram (aparte toestemming).', false, false, 0)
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
  soort         text        NOT NULL CHECK (soort IN ('prijs-mail', 'agenda-overlap', 'ochtend-briefing', 'advertentie-mail')),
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

-- 4) Toestemmingen: wie, welk recht, uit welke bron, tot wanneer (NULL = zonder einde), ingetrokken, verse login-bevestiging.
CREATE TABLE IF NOT EXISTS app.proactief_toestemming (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            text        NOT NULL,
  ruimte             text        NOT NULL DEFAULT 'prive' CHECK (ruimte = 'prive'),
  bron               text        NOT NULL CHECK (bron ~ '^(mail|agenda):[A-Za-z0-9_.:@-]{1,120}$|^telegram$|^analyse$'),
  recht              text        NOT NULL CHECK (recht IN ('lezen.koppen', 'lezen.inhoud', 'concept.mail', 'mail.verzenden', 'agenda.verplaatsen', 'kanaal.telegram', 'analyse.extern')),
  termijn            text        NOT NULL CHECK (termijn IN ('1d', '7d', '30d', 'altijd')),
  verleend_op        timestamptz NOT NULL DEFAULT now(),
  verloopt_op        timestamptz,
  ingetrokken_op     timestamptz,
  stap_op_at         timestamptz,
  stap_op_methode    text        CHECK (stap_op_methode IS NULL OR length(stap_op_methode) <= 40),
  verlopen_gemeld_op timestamptz,
  CONSTRAINT proactief_toestemming_termijn_einde CHECK ((termijn = 'altijd') = (verloopt_op IS NULL)),
  CONSTRAINT proactief_toestemming_uniek UNIQUE (user_id, bron, recht)
);

-- 5) Journaal: wat de assistent deed, zonder inhoud van brieven. Bewaard 30 dagen (opruimen in de ronde).
CREATE TABLE IF NOT EXISTS app.proactief_journaal (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text        NOT NULL,
  ruimte          text        NOT NULL DEFAULT 'prive' CHECK (ruimte = 'prive'),
  regel_id        uuid,
  soort           text        NOT NULL CHECK (soort IN ('controle', 'vondst', 'voorstel', 'besluit', 'automatisch', 'telegram', 'instelling', 'fout', 'stop')),
  samenvatting    jsonb       NOT NULL CHECK (jsonb_typeof(samenvatting) = 'array'),
  aantal          integer     NOT NULL DEFAULT 0 CHECK (aantal >= 0),
  gebeurtenis_id  uuid,
  voorstel_id     uuid,
  toestemming_id  uuid,
  terugdraaibaar  boolean     NOT NULL DEFAULT false,
  op              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proactief_journaal_gebruiker_idx ON app.proactief_journaal (user_id, op DESC);

-- 6) Voorstellen (acties naar buiten). parameters ALLEEN als v1./dek1.-geheimschrift (zoals app.ai_bevestiging); de client krijgt alleen beschrijving en hash.
CREATE TABLE IF NOT EXISTS app.proactief_voorstel (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text        NOT NULL,
  ruimte          text        NOT NULL DEFAULT 'prive' CHECK (ruimte = 'prive'),
  regel_id        uuid        NOT NULL,
  gebeurtenis_id  uuid,
  soort           text        NOT NULL CHECK (soort IN ('mail.concept', 'mail.verzenden', 'agenda.verplaatsen')),
  bron            text        NOT NULL,
  bron_sleutel    text        NOT NULL CHECK (length(bron_sleutel) BETWEEN 1 AND 180),
  titel           jsonb       NOT NULL CHECK (jsonb_typeof(titel) = 'array'),
  samenvatting    jsonb       NOT NULL CHECK (jsonb_typeof(samenvatting) = 'array'),
  details         jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(details) = 'array'),
  risico          text        NOT NULL CHECK (risico IN ('laag', 'midden', 'hoog')),
  parameters      text        NOT NULL CHECK (parameters ~ '^(v1|dek1)\.'),
  hash            text        NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  status          text        NOT NULL CHECK (status IN ('wacht-op-eigenaar', 'goedgekeurd', 'bezig', 'uitgevoerd', 'mislukt', 'afgewezen', 'verlopen')),
  aangemaakt_op   timestamptz NOT NULL DEFAULT now(),
  verloopt_op     timestamptz NOT NULL,
  besloten_op     timestamptz,
  besloten_door   text        CHECK (besloten_door IS NULL OR besloten_door IN ('eigenaar', 'toestemming')),
  toestemming_id  uuid,
  uitkomst        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT proactief_voorstel_bron_uniek UNIQUE (user_id, bron_sleutel)
);
CREATE INDEX IF NOT EXISTS proactief_voorstel_gebruiker_idx ON app.proactief_voorstel (user_id, status, aangemaakt_op DESC);

-- 7) Strikte RLS op alle vijf tabellen, zonder uitzondering «current_user <> 'mijnruimte_app'».
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['proactief_instelling', 'proactief_regel', 'proactief_toestemming', 'proactief_journaal', 'proactief_voorstel'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', t || '_eigen', t);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR ALL USING (user_id = app.huidige_gebruiker()) WITH CHECK (user_id = app.huidige_gebruiker() AND ruimte = ''prive'')', t || '_eigen', t);
  END LOOP;
END $$;
