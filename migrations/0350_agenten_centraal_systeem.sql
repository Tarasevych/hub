-- 0350 — Центральна система керування агентами ШІ Mijn Ruimte (AGENTEN-001, 01.12.2026).
-- 0350 — Centraal AI-agentenbeheersysteem van Mijn Ruimte (AGENTEN-001, 01.12.2026).
-- Шість адитивних таблиць під суворим рядковим захистом (ENABLE + FORCE ROW LEVEL SECURITY) за (user_id, ruimte):
--   1) app.ai_agent_instellingen       — розширені налаштування, призупинення, строк доступу й дозволені служби кожного агента.
--   2) app.ai_kennis_bronnen           — спільна й особиста модель знань про Mijn Ruimte з прив'язкою доступу до агентів.
--   3) app.ai_samenwerking_sessies     — сесії контрольованої взаємодії між агентами із захистом від циклів.
--   4) app.ai_samenwerking_stappen     — послідовні й паралельні кроки взаємодії, перевірка результатів і повторне виконання.
--   5) app.ai_automatisering_stromen   — контрольовані робочі послідовності автоматизації з вимогами до прав та строками.
--   6) app.ai_automatisering_runs      — журнал і покроковий стан реального серверного виконання послідовностей.

CREATE TABLE IF NOT EXISTS app.ai_agent_instellingen (
  user_id                 text        NOT NULL CHECK (user_id <> ''),
  ruimte                  text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  agent_slug              text        NOT NULL CHECK (agent_slug ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  weergave_naam           text        NOT NULL DEFAULT '' CHECK (char_length(weergave_naam) <= 80),
  icoon_id                text        NOT NULL DEFAULT '' CHECK (char_length(icoon_id) <= 64),
  beschrijving            text        NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 1000),
  kleur                   text        NOT NULL DEFAULT 'standaard' CHECK (kleur IN ('standaard', 'blauw', 'groen', 'amber', 'paars', 'koraal', 'leisteen')),
  gepauzeerd              boolean     NOT NULL DEFAULT false,
  gepauzeerd_reden        text        NOT NULL DEFAULT '' CHECK (char_length(gepauzeerd_reden) <= 300),
  gepauzeerd_op           timestamptz,
  toegang_verloopt_op     timestamptz,
  toegestane_diensten     text[]      NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(toegestane_diensten, 1), 0) <= 32),
  werkruimte_ids          uuid[]      NOT NULL DEFAULT '{}'::uuid[] CHECK (coalesce(array_length(werkruimte_ids, 1), 0) <= 32),
  kennis_toegang          jsonb       NOT NULL DEFAULT '{"structuur":true,"documentatie":true,"diensten":true,"regels":true,"taken":true,"persoonlijk":false,"technisch":false}'::jsonb CHECK (jsonb_typeof(kennis_toegang) = 'object'),
  meldingen_instellingen  jsonb       NOT NULL DEFAULT '{"goedkeuring":true,"fouten":true,"overdracht":true,"automatisering":true}'::jsonb CHECK (jsonb_typeof(meldingen_instellingen) = 'object'),
  systeem_instructie      text        NOT NULL DEFAULT '' CHECK (char_length(systeem_instructie) <= 4000),
  aangemaakt_op           timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ruimte, agent_slug)
);

CREATE INDEX IF NOT EXISTS ai_agent_instellingen_lade_idx
  ON app.ai_agent_instellingen (user_id, ruimte, bijgewerkt_op DESC);

COMMENT ON TABLE app.ai_agent_instellingen IS
  'Uitgebreide instellingen per AI-agent, gebruiker en ruimte: weergavenaam, icoon, pauzestand, vervaldatum, toegestane diensten en kennistoegang.';

ALTER TABLE app.ai_agent_instellingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_agent_instellingen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_agent_instellingen_eigen ON app.ai_agent_instellingen;
CREATE POLICY ai_agent_instellingen_eigen ON app.ai_agent_instellingen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

CREATE TABLE IF NOT EXISTS app.ai_kennis_bronnen (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             text        NOT NULL CHECK (user_id <> ''),
  ruimte              text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  sleutel             text        NOT NULL CHECK (sleutel ~ '^[a-z0-9][a-z0-9._:-]{1,95}$'),
  afdeling            text        NOT NULL DEFAULT 'documentatie' CHECK (afdeling IN ('structuur', 'documentatie', 'diensten', 'regels', 'taken', 'persoonlijk', 'technisch')),
  titel_uk            text        NOT NULL CHECK (char_length(titel_uk) BETWEEN 1 AND 200),
  titel_nl            text        NOT NULL CHECK (char_length(titel_nl) BETWEEN 1 AND 200),
  samenvatting_uk     text        NOT NULL DEFAULT '' CHECK (char_length(samenvatting_uk) <= 800),
  samenvatting_nl     text        NOT NULL DEFAULT '' CHECK (char_length(samenvatting_nl) <= 800),
  inhoud_uk           text        NOT NULL CHECK (char_length(inhoud_uk) BETWEEN 1 AND 48000),
  inhoud_nl           text        NOT NULL CHECK (char_length(inhoud_nl) BETWEEN 1 AND 48000),
  bron_pad            text        NOT NULL DEFAULT '' CHECK (char_length(bron_pad) <= 300),
  bron_hash           text        NOT NULL DEFAULT '' CHECK (char_length(bron_hash) <= 64),
  versie              integer     NOT NULL DEFAULT 1 CHECK (versie >= 1),
  toegestane_agenten  text[]      NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(toegestane_agenten, 1), 0) <= 20),
  tags                text[]      NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(tags, 1), 0) <= 24),
  actief              boolean     NOT NULL DEFAULT true,
  geindexeerd_op      timestamptz NOT NULL DEFAULT now(),
  aangemaakt_op       timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, sleutel)
);

CREATE INDEX IF NOT EXISTS ai_kennis_bronnen_lade_idx
  ON app.ai_kennis_bronnen (user_id, ruimte, afdeling, bijgewerkt_op DESC);

COMMENT ON TABLE app.ai_kennis_bronnen IS
  'Geïndexeerde kennisbronnen over Mijn Ruimte en gebruikersdocumenten per ruimte met scheiding van persoonlijke en technische kennis en agentrechten.';

ALTER TABLE app.ai_kennis_bronnen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_kennis_bronnen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_kennis_bronnen_eigen ON app.ai_kennis_bronnen;
CREATE POLICY ai_kennis_bronnen_eigen ON app.ai_kennis_bronnen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

CREATE TABLE IF NOT EXISTS app.ai_samenwerking_sessies (
  id                            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                       text        NOT NULL CHECK (user_id <> ''),
  ruimte                        text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  taak_sleutel                  text        NOT NULL DEFAULT '' CHECK (char_length(taak_sleutel) <= 120),
  titel                         text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 200),
  doel                          text        NOT NULL DEFAULT '' CHECK (char_length(doel) <= 4000),
  koordinator_agent             text        NOT NULL CHECK (koordinator_agent ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  deelnemers                    text[]      NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(deelnemers, 1), 0) <= 14),
  uitvoer_modus                 text        NOT NULL DEFAULT 'volgorde' CHECK (uitvoer_modus IN ('volgorde', 'parallel')),
  gedeelde_context_toegestaan   boolean     NOT NULL DEFAULT false,
  context_sleutels              text[]      NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(context_sleutels, 1), 0) <= 24),
  status                        text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'bezig', 'wacht_op_controle', 'afgerond', 'geannuleerd', 'mislukt')),
  keten_diepte                  integer     NOT NULL DEFAULT 1 CHECK (keten_diepte BETWEEN 1 AND 5),
  max_stappen                   integer     NOT NULL DEFAULT 12 CHECK (max_stappen BETWEEN 1 AND 25),
  aangemaakt_op                 timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op                 timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_samenwerking_sessies_lade_idx
  ON app.ai_samenwerking_sessies (user_id, ruimte, status, bijgewerkt_op DESC);

COMMENT ON TABLE app.ai_samenwerking_sessies IS
  'Gecontroleerde samenwerkingssessies tussen AI-agenten met lusbescherming, volgorde/parallelle modus en uitdrukkelijke contextdeling.';

ALTER TABLE app.ai_samenwerking_sessies ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_samenwerking_sessies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_samenwerking_sessies_eigen ON app.ai_samenwerking_sessies;
CREATE POLICY ai_samenwerking_sessies_eigen ON app.ai_samenwerking_sessies
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

CREATE TABLE IF NOT EXISTS app.ai_samenwerking_stappen (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  sessie_id         uuid        NOT NULL REFERENCES app.ai_samenwerking_sessies(id) ON DELETE CASCADE,
  user_id           text        NOT NULL CHECK (user_id <> ''),
  ruimte            text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  volgorde          integer     NOT NULL DEFAULT 1 CHECK (volgorde BETWEEN 1 AND 25),
  parallel_groep    text        NOT NULL DEFAULT '' CHECK (char_length(parallel_groep) <= 40),
  van_agent         text        NOT NULL CHECK (van_agent ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  naar_agent        text        NOT NULL CHECK (naar_agent ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  opdracht          text        NOT NULL CHECK (char_length(opdracht) BETWEEN 1 AND 4000),
  mogelijkheid_id   text        NOT NULL DEFAULT '' CHECK (char_length(mogelijkheid_id) <= 120),
  status            text        NOT NULL DEFAULT 'wacht' CHECK (status IN ('wacht', 'bezig', 'wacht_op_controle', 'goedgekeurd', 'afgewezen', 'geannuleerd', 'mislukt')),
  resultaat         text        NOT NULL DEFAULT '' CHECK (char_length(resultaat) <= 8000),
  controle_notitie  text        NOT NULL DEFAULT '' CHECK (char_length(controle_notitie) <= 1000),
  poging            integer     NOT NULL DEFAULT 1 CHECK (poging BETWEEN 1 AND 10),
  duur_ms           integer     NOT NULL DEFAULT 0 CHECK (duur_ms >= 0),
  aangemaakt_op     timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_samenwerking_stappen_sessie_idx
  ON app.ai_samenwerking_stappen (sessie_id, volgorde ASC);
CREATE INDEX IF NOT EXISTS ai_samenwerking_stappen_lade_idx
  ON app.ai_samenwerking_stappen (user_id, ruimte, bijgewerkt_op DESC);

COMMENT ON TABLE app.ai_samenwerking_stappen IS
  'Stappen van een samenwerkingssessie met resultaatcontrole, heruitvoering en koppeling aan agent, gebruiker en taak.';

ALTER TABLE app.ai_samenwerking_stappen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_samenwerking_stappen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_samenwerking_stappen_eigen ON app.ai_samenwerking_stappen;
CREATE POLICY ai_samenwerking_stappen_eigen ON app.ai_samenwerking_stappen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

CREATE TABLE IF NOT EXISTS app.ai_automatisering_stromen (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           text        NOT NULL CHECK (user_id <> ''),
  ruimte            text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  slug              text        NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  titel             text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 200),
  doel              text        NOT NULL DEFAULT '' CHECK (char_length(doel) <= 2000),
  agent_slug        text        NOT NULL CHECK (agent_slug ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  sjabloon_id       text        NOT NULL DEFAULT '' CHECK (char_length(sjabloon_id) <= 64),
  stappen           jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stappen) = 'array'),
  vereiste_rechten  text[]      NOT NULL DEFAULT '{}'::text[] CHECK (coalesce(array_length(vereiste_rechten, 1), 0) <= 32),
  start_voorwaarde  text        NOT NULL DEFAULT 'handmatig' CHECK (start_voorwaarde IN ('handmatig', 'interval', 'gebeurtenis')),
  interval_minuten  integer     NOT NULL DEFAULT 0 CHECK (interval_minuten BETWEEN 0 AND 10080),
  stop_voorwaarde   text        NOT NULL DEFAULT 'bij_bevestiging' CHECK (stop_voorwaarde IN ('bij_fout', 'bij_bevestiging', 'voltooid')),
  tijdslimiet_sec   integer     NOT NULL DEFAULT 120 CHECK (tijdslimiet_sec BETWEEN 10 AND 600),
  geldig_tot        timestamptz,
  status            text        NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'gepauzeerd', 'ingetrokken')),
  laatste_run_op    timestamptz,
  aangemaakt_op     timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, slug)
);

CREATE INDEX IF NOT EXISTS ai_automatisering_stromen_lade_idx
  ON app.ai_automatisering_stromen (user_id, ruimte, status, bijgewerkt_op DESC);

COMMENT ON TABLE app.ai_automatisering_stromen IS
  'Gecontroleerde automatiseringsstromen voor AI-agenten met doel, vereiste rechten, start-/stopvoorwaarden en looptijden.';

ALTER TABLE app.ai_automatisering_stromen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_automatisering_stromen FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_automatisering_stromen_eigen ON app.ai_automatisering_stromen;
CREATE POLICY ai_automatisering_stromen_eigen ON app.ai_automatisering_stromen
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

CREATE TABLE IF NOT EXISTS app.ai_automatisering_runs (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  stroom_id         uuid        NOT NULL REFERENCES app.ai_automatisering_stromen(id) ON DELETE CASCADE,
  user_id           text        NOT NULL CHECK (user_id <> ''),
  ruimte            text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  agent_slug        text        NOT NULL CHECK (agent_slug ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  gestart_door      text        NOT NULL DEFAULT 'gebruiker' CHECK (char_length(gestart_door) <= 80),
  status            text        NOT NULL DEFAULT 'bezig' CHECK (status IN ('bezig', 'wacht_op_bevestiging', 'geslaagd', 'gestopt', 'geannuleerd', 'mislukt')),
  stap_resultaten   jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stap_resultaten) = 'array'),
  bevestiging_id    text        NOT NULL DEFAULT '' CHECK (char_length(bevestiging_id) <= 80),
  fout_code         text        NOT NULL DEFAULT '' CHECK (char_length(fout_code) <= 80),
  gestart_op        timestamptz NOT NULL DEFAULT now(),
  afgerond_op       timestamptz
);

CREATE INDEX IF NOT EXISTS ai_automatisering_runs_stroom_idx
  ON app.ai_automatisering_runs (stroom_id, gestart_op DESC);
CREATE INDEX IF NOT EXISTS ai_automatisering_runs_lade_idx
  ON app.ai_automatisering_runs (user_id, ruimte, gestart_op DESC);

COMMENT ON TABLE app.ai_automatisering_runs IS
  'Uitvoeringsgeschiedenis en goedkeuringsstatus van gecontroleerde automatiseringsstromen onder strikte RLS.';

ALTER TABLE app.ai_automatisering_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ai_automatisering_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_automatisering_runs_eigen ON app.ai_automatisering_runs;
CREATE POLICY ai_automatisering_runs_eigen ON app.ai_automatisering_runs
  USING (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker())
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR user_id = app.huidige_gebruiker());

DO $r$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.ai_agent_instellingen,
      app.ai_kennis_bronnen,
      app.ai_samenwerking_sessies,
      app.ai_samenwerking_stappen,
      app.ai_automatisering_stromen,
      app.ai_automatisering_runs
    TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.ai_agent_instellingen,
      app.ai_kennis_bronnen,
      app.ai_samenwerking_sessies,
      app.ai_samenwerking_stappen,
      app.ai_automatisering_stromen,
      app.ai_automatisering_runs
    TO mijnruimte_system;
  END IF;
END
$r$;
