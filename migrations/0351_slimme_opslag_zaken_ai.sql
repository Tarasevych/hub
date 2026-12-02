-- 0349 — Розумний цифровий простір Хмари: прапорець VLAG-001, 16 реляційних таблиць (категорії, справи, файли, версії,
-- розпізнавання документів України та Бельгії, вхідні матеріали, коментарі, автоматизації, SFTP, події та налаштування)
-- із примусовим захистом на рівні рядків за користувачем і простором (CLOUD-002, 01.12.2026).
-- 0349 — Slimme digitale Cloud-werkruimte: functievlag VLAG-001, 16 relationele tabellen (categorieën, zaken, bestanden,
-- versies, herkenning, postvak in, opmerkingen, automatiseringen, SFTP, gebeurtenissen en instellingen) onder verplichte
-- rijbeveiliging per gebruiker en ruimte (CLOUD-002, 01.12.2026).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES (
  'cloud-slimme-ruimte-v1',
  'Розумний цифровий простір Хмари: фонове авторозпізнавання та правила сортування нових документів. | Slimme Cloud-werkruimte: automatische achtergrondherkenning en sorteerregels voor nieuwe documenten.',
  false, false
)
ON CONFLICT (sleutel) DO NOTHING;

-- 1. Життєві та власні категорії простору Хмари.
CREATE TABLE IF NOT EXISTS app.cloud_categorieen (
  user_id        text        NOT NULL CHECK (user_id <> ''),
  ruimte         text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  id             text        NOT NULL CHECK (char_length(id) BETWEEN 1 AND 64 AND id ~ '^[a-z0-9][a-z0-9_-]*$'),
  naam_uk        text        NOT NULL CHECK (char_length(naam_uk) BETWEEN 1 AND 120),
  naam_nl        text        NOT NULL CHECK (char_length(naam_nl) BETWEEN 1 AND 120),
  beschrijving   text        NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 600),
  kleur          text        NOT NULL DEFAULT 'var(--accent)' CHECK (char_length(kleur) <= 64),
  icoon          text        NOT NULL DEFAULT 'folder' CHECK (char_length(icoon) <= 48),
  trefwoorden    text[]      NOT NULL DEFAULT '{}'::text[],
  gevoelig       boolean     NOT NULL DEFAULT false,
  is_systeem     boolean     NOT NULL DEFAULT false,
  actief         boolean     NOT NULL DEFAULT true,
  volgorde       integer     NOT NULL DEFAULT 100 CHECK (volgorde BETWEEN 0 AND 10000),
  aangemaakt_op  timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ruimte, id)
);
CREATE INDEX IF NOT EXISTS cloud_categorieen_lade_idx
  ON app.cloud_categorieen (user_id, ruimte, actief, volgorde ASC);

-- 2. Справи / життєві та робочі досьє (Zaken).
CREATE TABLE IF NOT EXISTS app.cloud_zaken (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              text        NOT NULL CHECK (user_id <> ''),
  ruimte               text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  titel                text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 200),
  beschrijving         text        NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 4000),
  categorie_id         text        CHECK (categorie_id IS NULL OR char_length(categorie_id) <= 64),
  status               text        NOT NULL DEFAULT 'actief' CHECK (status IN ('actief', 'wacht', 'afgerond', 'gearchiveerd')),
  belangrijkheid       text        NOT NULL DEFAULT 'gewoon' CHECK (belangrijkheid IN ('dringend', 'belangrijk', 'aandacht', 'gewoon')),
  belang_redenen       jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(belang_redenen) = 'array' AND pg_column_size(belang_redenen) <= 16384),
  kleur                text        NOT NULL DEFAULT 'var(--accent)' CHECK (char_length(kleur) <= 64),
  icoon                text        NOT NULL DEFAULT 'briefcase' CHECK (char_length(icoon) <= 48),
  legacy_workspace_id  text        CHECK (legacy_workspace_id IS NULL OR char_length(legacy_workspace_id) <= 200),
  ai_bronnen           jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(ai_bronnen) = 'array' AND pg_column_size(ai_bronnen) <= 32768),
  verzegeld_inhoud     text        NOT NULL DEFAULT '',
  gearchiveerd_op      timestamptz,
  aangemaakt_op        timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_zaken_lade_status_idx
  ON app.cloud_zaken (user_id, ruimte, status, bijgewerkt_op DESC);
CREATE INDEX IF NOT EXISTS cloud_zaken_lade_categorie_idx
  ON app.cloud_zaken (user_id, ruimte, categorie_id) WHERE categorie_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS cloud_zaken_legacy_ws_uidx
  ON app.cloud_zaken (user_id, ruimte, legacy_workspace_id) WHERE legacy_workspace_id IS NOT NULL;

-- 3. Індексовані метадані файлів Хмари (синхронізовані з cloud_items_v1 у app.records).
CREATE TABLE IF NOT EXISTS app.cloud_bestanden_meta (
  id                   text        PRIMARY KEY CHECK (char_length(id) BETWEEN 1 AND 200),
  user_id              text        NOT NULL CHECK (user_id <> ''),
  ruimte               text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  map_id               text        CHECK (map_id IS NULL OR char_length(map_id) <= 200),
  zaak_id              uuid        REFERENCES app.cloud_zaken(id) ON DELETE SET NULL,
  legacy_workspace_id  text        CHECK (legacy_workspace_id IS NULL OR char_length(legacy_workspace_id) <= 200),
  categorie_id         text        CHECK (categorie_id IS NULL OR char_length(categorie_id) <= 64),
  kind                 text        NOT NULL DEFAULT 'file' CHECK (kind IN ('file', 'note', 'link')),
  naam                 text        NOT NULL CHECK (char_length(naam) BETWEEN 1 AND 240),
  originele_naam       text        NOT NULL DEFAULT '' CHECK (char_length(originele_naam) <= 300),
  beschrijving         text        NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 2000),
  soort                text        NOT NULL DEFAULT 'overig' CHECK (soort IN ('afbeelding', 'video', 'audio', 'document', 'werkblad', 'presentatie', 'pdf', 'archief', 'code', 'tekst', 'notitie', 'link', 'overig')),
  mime                 text        NOT NULL DEFAULT 'application/octet-stream' CHECK (char_length(mime) <= 160),
  originele_mime       text        NOT NULL DEFAULT '' CHECK (char_length(originele_mime) <= 160),
  bytes                bigint      NOT NULL DEFAULT 0 CHECK (bytes >= 0),
  sha256               text        NOT NULL DEFAULT '' CHECK (sha256 = '' OR char_length(sha256) = 64),
  opslag_pad           text        NOT NULL DEFAULT '' CHECK (char_length(opslag_pad) <= 512),
  fdek_omslag          text        NOT NULL DEFAULT '' CHECK (char_length(fdek_omslag) <= 4096),
  versleuteld          boolean     NOT NULL DEFAULT false,
  versies_aantal       integer     NOT NULL DEFAULT 0 CHECK (versies_aantal >= 0),
  bron                 text        NOT NULL DEFAULT 'eigen' CHECK (char_length(bron) <= 80),
  bron_url             text        NOT NULL DEFAULT '' CHECK (char_length(bron_url) <= 2048),
  favoriet             boolean     NOT NULL DEFAULT false,
  belangrijkheid       text        NOT NULL DEFAULT 'gewoon' CHECK (belangrijkheid IN ('dringend', 'belangrijk', 'aandacht', 'gewoon')),
  belang_redenen       jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(belang_redenen) = 'array' AND pg_column_size(belang_redenen) <= 16384),
  actie_nodig          boolean     NOT NULL DEFAULT false,
  document_datum       date,
  vervaldatum          date,
  bedrag_centen        bigint,
  valuta               text        NOT NULL DEFAULT '' CHECK (char_length(valuta) <= 8),
  veiligheid_status    text        NOT NULL DEFAULT 'veilig' CHECK (veiligheid_status IN ('veilig', 'geneutraliseerd', 'waarschuwing')),
  veiligheid_codes     text[]      NOT NULL DEFAULT '{}'::text[],
  tags                 text[]      NOT NULL DEFAULT '{}'::text[],
  blind_tokens         text[]      NOT NULL DEFAULT '{}'::text[],
  verzegeld_kern       text        NOT NULL DEFAULT '',
  gearchiveerd_op      timestamptz,
  verwijderd_op        timestamptz,
  geopend_op           timestamptz,
  records_synced_op    timestamptz NOT NULL DEFAULT now(),
  aangemaakt_op        timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.cloud_bestanden_meta
  ADD COLUMN IF NOT EXISTS beschrijving text NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 2000);
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_lade_map_idx
  ON app.cloud_bestanden_meta (user_id, ruimte, map_id, bijgewerkt_op DESC) WHERE verwijderd_op IS NULL;
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_lade_prullenbak_idx
  ON app.cloud_bestanden_meta (user_id, ruimte, verwijderd_op DESC) WHERE verwijderd_op IS NOT NULL;
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_lade_zaak_idx
  ON app.cloud_bestanden_meta (user_id, ruimte, zaak_id, bijgewerkt_op DESC) WHERE zaak_id IS NOT NULL AND verwijderd_op IS NULL;
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_lade_cat_idx
  ON app.cloud_bestanden_meta (user_id, ruimte, categorie_id, belangrijkheid, bijgewerkt_op DESC) WHERE verwijderd_op IS NULL;
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_lade_verval_idx
  ON app.cloud_bestanden_meta (user_id, ruimte, vervaldatum ASC) WHERE vervaldatum IS NOT NULL AND verwijderd_op IS NULL;
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_lade_sha_idx
  ON app.cloud_bestanden_meta (user_id, ruimte, sha256) WHERE sha256 <> '' AND verwijderd_op IS NULL;
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_tags_gin
  ON app.cloud_bestanden_meta USING GIN (tags);
CREATE INDEX IF NOT EXISTS cloud_bestanden_meta_blind_gin
  ON app.cloud_bestanden_meta USING GIN (blind_tokens);

-- 4. Повна історія версій та окремі чернетки автозбереження файлів.
CREATE TABLE IF NOT EXISTS app.cloud_versies (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  bestand_id         text        NOT NULL REFERENCES app.cloud_bestanden_meta(id) ON DELETE CASCADE,
  user_id            text        NOT NULL CHECK (user_id <> ''),
  ruimte             text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  volgnr             integer     NOT NULL CHECK (volgnr >= 0),
  is_concept         boolean     NOT NULL DEFAULT false,
  opslag_pad         text        NOT NULL DEFAULT '' CHECK (char_length(opslag_pad) <= 512),
  fdek_omslag        text        NOT NULL DEFAULT '' CHECK (char_length(fdek_omslag) <= 4096),
  versleuteld        boolean     NOT NULL DEFAULT false,
  bytes              bigint      NOT NULL DEFAULT 0 CHECK (bytes >= 0),
  sha256             text        NOT NULL DEFAULT '' CHECK (sha256 = '' OR char_length(sha256) = 64),
  mime               text        NOT NULL DEFAULT 'application/octet-stream' CHECK (char_length(mime) <= 160),
  auteur_naam        text        NOT NULL DEFAULT '' CHECK (char_length(auteur_naam) <= 160),
  reden              text        NOT NULL DEFAULT 'handmatig' CHECK (reden IN ('upload', 'vervangen', 'bewerkt', 'concept', 'hersteld', 'handmatig')),
  notitie            text        NOT NULL DEFAULT '' CHECK (char_length(notitie) <= 500),
  verzegeld_concept  text        NOT NULL DEFAULT '',
  aangemaakt_op      timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_versies_bestand_idx
  ON app.cloud_versies (bestand_id, is_concept, volgnr DESC, aangemaakt_op DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cloud_versies_concept_uidx
  ON app.cloud_versies (bestand_id) WHERE is_concept = true;
CREATE INDEX IF NOT EXISTS cloud_versies_lade_idx
  ON app.cloud_versies (user_id, ruimte, aangemaakt_op DESC);

-- 5. Розпізнавання змісту, реквізитів України / Бельгії, дублікатів і важливості документа.
CREATE TABLE IF NOT EXISTS app.cloud_herkenning (
  bestand_id            text         PRIMARY KEY REFERENCES app.cloud_bestanden_meta(id) ON DELETE CASCADE,
  user_id               text         NOT NULL CHECK (user_id <> ''),
  ruimte                text         NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  stand                 text         NOT NULL DEFAULT 'voorstel' CHECK (stand IN ('wacht', 'voorstel', 'bevestigd', 'afgewezen')),
  document_soort        text         NOT NULL DEFAULT 'algemeen' CHECK (char_length(document_soort) BETWEEN 1 AND 80),
  taal                  text         NOT NULL DEFAULT '' CHECK (char_length(taal) <= 16),
  categorie_id          text         CHECK (categorie_id IS NULL OR char_length(categorie_id) <= 64),
  voorgestelde_zaak_id  uuid         REFERENCES app.cloud_zaken(id) ON DELETE SET NULL,
  voorgestelde_map_id   text         CHECK (voorgestelde_map_id IS NULL OR char_length(voorgestelde_map_id) <= 200),
  belangrijkheid        text         NOT NULL DEFAULT 'gewoon' CHECK (belangrijkheid IN ('dringend', 'belangrijk', 'aandacht', 'gewoon')),
  belang_redenen        jsonb        NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(belang_redenen) = 'array' AND pg_column_size(belang_redenen) <= 16384),
  actie_nodig           boolean      NOT NULL DEFAULT false,
  duplicaat_van_id      text         CHECK (duplicaat_van_id IS NULL OR char_length(duplicaat_van_id) <= 200),
  duplicaat_soort       text         NOT NULL DEFAULT '' CHECK (duplicaat_soort IN ('', 'exact_sha256', 'inhoud_gelijkend', 'nieuwe_versie')),
  bedrag_centen         bigint,
  valuta                text         NOT NULL DEFAULT '' CHECK (char_length(valuta) <= 8),
  ogm_geldig            boolean,
  document_datum        date,
  geldig_tot            date,
  uiterste_datum        date,
  zekerheid             numeric(4,3) NOT NULL DEFAULT 0.500 CHECK (zekerheid >= 0 AND zekerheid <= 1),
  herkomst              text         NOT NULL DEFAULT 'deterministisch' CHECK (herkomst IN ('deterministisch', 'ai', 'gebruiker')),
  blind_tokens          text[]       NOT NULL DEFAULT '{}'::text[],
  open_samenvatting     jsonb        NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(open_samenvatting) = 'object' AND pg_column_size(open_samenvatting) <= 32768),
  verzegeld_velden      text         NOT NULL DEFAULT '',
  aangemaakt_op         timestamptz  NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_herkenning_lade_stand_idx
  ON app.cloud_herkenning (user_id, ruimte, stand, bijgewerkt_op DESC);
CREATE INDEX IF NOT EXISTS cloud_herkenning_lade_uiterste_idx
  ON app.cloud_herkenning (user_id, ruimte, uiterste_datum ASC) WHERE uiterste_datum IS NOT NULL;
CREATE INDEX IF NOT EXISTS cloud_herkenning_blind_gin
  ON app.cloud_herkenning USING GIN (blind_tokens);

-- 6. Універсальні міжслужбові зв'язки Справи (файли, листи, події календаря, задачі, нотатки, GitHub, посилання).
CREATE TABLE IF NOT EXISTS app.cloud_zaak_koppelingen (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  zaak_id        uuid        NOT NULL REFERENCES app.cloud_zaken(id) ON DELETE CASCADE,
  user_id        text        NOT NULL CHECK (user_id <> ''),
  ruimte         text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bron_soort     text        NOT NULL CHECK (bron_soort IN ('cloud_bestand', 'bestand', 'map', 'mail_bericht', 'mail', 'agenda_afspraak', 'agenda', 'bord_taak', 'taak', 'notitie', 'contact', 'github_item', 'github', 'externe_bron', 'externe_link')),
  bron_id        text        NOT NULL CHECK (char_length(bron_id) BETWEEN 1 AND 300),
  postvak_id     text        NOT NULL DEFAULT '' CHECK (char_length(postvak_id) <= 300),
  rol            text        NOT NULL DEFAULT 'bijlage' CHECK (char_length(rol) <= 64),
  titel_hint     text        NOT NULL DEFAULT '' CHECK (char_length(titel_hint) <= 300),
  meta           jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(meta) = 'object' AND pg_column_size(meta) <= 16384),
  aangemaakt_op  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (zaak_id, bron_soort, bron_id)
);
CREATE INDEX IF NOT EXISTS cloud_zaak_koppelingen_lade_idx
  ON app.cloud_zaak_koppelingen (user_id, ruimte, zaak_id, aangemaakt_op DESC);
CREATE INDEX IF NOT EXISTS cloud_zaak_koppelingen_bron_idx
  ON app.cloud_zaak_koppelingen (user_id, ruimte, bron_soort, bron_id);

-- 7. Ключові дати, строки дії документів та нагадування Справи.
CREATE TABLE IF NOT EXISTS app.cloud_zaak_termijnen (
  id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  zaak_id                 uuid        NOT NULL REFERENCES app.cloud_zaken(id) ON DELETE CASCADE,
  bestand_id              text        REFERENCES app.cloud_bestanden_meta(id) ON DELETE SET NULL,
  user_id                 text        NOT NULL CHECK (user_id <> ''),
  ruimte                  text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  titel                   text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 240),
  soort                   text        NOT NULL DEFAULT 'deadline' CHECK (soort IN ('deadline', 'vervaldatum', 'afspraak', 'verlenging', 'herinnering')),
  belangrijkheid          text        NOT NULL DEFAULT 'belangrijk' CHECK (belangrijkheid IN ('dringend', 'belangrijk', 'aandacht', 'gewoon')),
  op_datum                timestamptz NOT NULL,
  herinnering_dagen_voor  integer     NOT NULL DEFAULT 7 CHECK (herinnering_dagen_voor BETWEEN 0 AND 365),
  agenda_event_id         text        NOT NULL DEFAULT '' CHECK (char_length(agenda_event_id) <= 240),
  bord_taak_id            text        NOT NULL DEFAULT '' CHECK (char_length(bord_taak_id) <= 240),
  afgerond_op             timestamptz,
  aangemaakt_op           timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_zaak_termijnen_open_idx
  ON app.cloud_zaak_termijnen (user_id, ruimte, op_datum ASC) WHERE afgerond_op IS NULL;

-- 8. Фінансові записи, рахунки, платежі й структуровані призначення Справи.
CREATE TABLE IF NOT EXISTS app.cloud_zaak_betalingen (
  id                          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  zaak_id                     uuid        NOT NULL REFERENCES app.cloud_zaken(id) ON DELETE CASCADE,
  bestand_id                  text        REFERENCES app.cloud_bestanden_meta(id) ON DELETE SET NULL,
  user_id                     text        NOT NULL CHECK (user_id <> ''),
  ruimte                      text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  begunstigde                 text        NOT NULL DEFAULT '' CHECK (char_length(begunstigde) <= 200),
  bedrag_centen               bigint      NOT NULL CHECK (bedrag_centen >= 0),
  valuta                      text        NOT NULL DEFAULT 'EUR' CHECK (char_length(valuta) BETWEEN 3 AND 8),
  iban                        text        NOT NULL DEFAULT '' CHECK (char_length(iban) <= 42),
  gestructureerde_mededeling  text        NOT NULL DEFAULT '' CHECK (char_length(gestructureerde_mededeling) <= 40),
  referentie                  text        NOT NULL DEFAULT '' CHECK (char_length(referentie) <= 160),
  uiterste_datum              date,
  status                      text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'te_betalen', 'betaald', 'betwist', 'terugbetaling', 'geannuleerd')),
  betaald_op                  timestamptz,
  bewijs_bestand_id           text        REFERENCES app.cloud_bestanden_meta(id) ON DELETE SET NULL,
  aangemaakt_op               timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_zaak_betalingen_lade_idx
  ON app.cloud_zaak_betalingen (user_id, ruimte, status, uiterste_datum ASC);

-- 9. Співучасники Справи з розмежуванням прав.
CREATE TABLE IF NOT EXISTS app.cloud_zaak_leden (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  zaak_id         uuid        NOT NULL REFERENCES app.cloud_zaken(id) ON DELETE CASCADE,
  user_id         text        NOT NULL CHECK (user_id <> ''),
  ruimte          text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  lid_email       text        NOT NULL CHECK (char_length(lid_email) BETWEEN 3 AND 200),
  lid_user_id     text        CHECK (lid_user_id IS NULL OR char_length(lid_user_id) <= 200),
  lid_naam        text        NOT NULL DEFAULT '' CHECK (char_length(lid_naam) <= 160),
  rol             text        NOT NULL DEFAULT 'lezer' CHECK (rol IN ('eigenaar', 'bewerker', 'lezer', 'bekijken', 'reageren')),
  toegekend_door  text        NOT NULL DEFAULT '' CHECK (char_length(toegekend_door) <= 200),
  aangemaakt_op   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (zaak_id, lid_email)
);
CREATE INDEX IF NOT EXISTS cloud_zaak_leden_ontvanger_idx
  ON app.cloud_zaak_leden (lid_email, zaak_id);

-- 10. Центр вхідних матеріалів (Postvak In) із підтримкою дій одного натискання та відкладання.
CREATE TABLE IF NOT EXISTS app.cloud_inkomend (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                text        NOT NULL CHECK (user_id <> ''),
  ruimte                 text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  bestand_id             text        REFERENCES app.cloud_bestanden_meta(id) ON DELETE CASCADE,
  bron_kanaal            text        NOT NULL CHECK (bron_kanaal IN ('upload', 'mail', 'telegram', 'scanner', 'apparaat', 'github', 'gedeeld', 'webdav', 'sftp', 'externe_dienst')),
  bron_ref               text        NOT NULL DEFAULT '' CHECK (char_length(bron_ref) <= 300),
  titel                  text        NOT NULL CHECK (char_length(titel) BETWEEN 1 AND 240),
  afzender               text        NOT NULL DEFAULT '' CHECK (char_length(afzender) <= 200),
  stand                  text        NOT NULL DEFAULT 'nieuw' CHECK (stand IN ('nieuw', 'uitgesteld', 'verwerkt', 'gearchiveerd')),
  uitgesteld_tot         timestamptz,
  voorstel_categorie_id  text        CHECK (voorstel_categorie_id IS NULL OR char_length(voorstel_categorie_id) <= 64),
  voorstel_zaak_id       uuid        REFERENCES app.cloud_zaken(id) ON DELETE SET NULL,
  voorstel_map_id        text        CHECK (voorstel_map_id IS NULL OR char_length(voorstel_map_id) <= 200),
  voorstel_actie         text        NOT NULL DEFAULT 'beoordelen' CHECK (char_length(voorstel_actie) <= 64),
  belangrijkheid         text        NOT NULL DEFAULT 'gewoon' CHECK (belangrijkheid IN ('dringend', 'belangrijk', 'aandacht', 'gewoon')),
  belang_redenen         jsonb       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(belang_redenen) = 'array' AND pg_column_size(belang_redenen) <= 16384),
  meta                   jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(meta) = 'object' AND pg_column_size(meta) <= 16384),
  verwerkt_op            timestamptz,
  aangemaakt_op          timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_inkomend_wachtrij_idx
  ON app.cloud_inkomend (user_id, ruimte, stand, aangemaakt_op DESC);
CREATE INDEX IF NOT EXISTS cloud_inkomend_uitgesteld_idx
  ON app.cloud_inkomend (user_id, ruimte, uitgesteld_tot ASC) WHERE stand = 'uitgesteld' AND uitgesteld_tot IS NOT NULL;

-- 11. Приватні коментарі та анотації до файлів, сторінок, рядків і Справ.
CREATE TABLE IF NOT EXISTS app.cloud_opmerkingen (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          text        NOT NULL CHECK (user_id <> ''),
  ruimte           text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  doel_soort       text        NOT NULL CHECK (doel_soort IN ('bestand', 'zaak')),
  doel_id          text        NOT NULL CHECK (char_length(doel_id) BETWEEN 1 AND 200),
  versie_id        uuid        REFERENCES app.cloud_versies(id) ON DELETE SET NULL,
  anker            jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(anker) = 'object' AND pg_column_size(anker) <= 4096),
  auteur_user_id   text        CHECK (auteur_user_id IS NULL OR char_length(auteur_user_id) <= 200),
  auteur_naam      text        NOT NULL DEFAULT '' CHECK (char_length(auteur_naam) <= 160),
  verzegeld_tekst  text        NOT NULL CHECK (verzegeld_tekst <> ''),
  opgelost         boolean     NOT NULL DEFAULT false,
  opgelost_op      timestamptz,
  aangemaakt_op    timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_opmerkingen_doel_idx
  ON app.cloud_opmerkingen (user_id, ruimte, doel_soort, doel_id, aangemaakt_op ASC);

-- 12. Зрозумілі людині правила розумної автоматизації (із підтримкою пробного прогону).
CREATE TABLE IF NOT EXISTS app.cloud_slimme_automatiseringen (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text        NOT NULL CHECK (user_id <> ''),
  ruimte                text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  naam                  text        NOT NULL CHECK (char_length(naam) BETWEEN 1 AND 160),
  beschrijving          text        NOT NULL DEFAULT '' CHECK (char_length(beschrijving) <= 600),
  actief                boolean     NOT NULL DEFAULT true,
  stand                 text        NOT NULL DEFAULT 'actief' CHECK (stand IN ('actief', 'gepauzeerd', 'concept')),
  uitvoer_modus         text        NOT NULL DEFAULT 'automatisch' CHECK (uitvoer_modus IN ('automatisch', 'bevestiging_vereist')),
  voorwaarden           jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(voorwaarden) = 'object' AND pg_column_size(voorwaarden) <= 32768),
  acties                jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(acties) = 'object' AND pg_column_size(acties) <= 32768),
  prioriteit            integer     NOT NULL DEFAULT 100 CHECK (prioriteit BETWEEN 1 AND 10000),
  laatst_uitgevoerd_op  timestamptz,
  laatst_status         text        NOT NULL DEFAULT '' CHECK (char_length(laatst_status) <= 40),
  uitvoeringen_aantal   integer     NOT NULL DEFAULT 0 CHECK (uitvoeringen_aantal >= 0),
  aangemaakt_op         timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_slimme_automatiseringen_lade_idx
  ON app.cloud_slimme_automatiseringen (user_id, ruimte, stand, prioriteit ASC);

-- 13. Журнал реальних та пробних (proef) запусків автоматизацій.
CREATE TABLE IF NOT EXISTS app.cloud_automatisering_runs (
  id                     bigserial   PRIMARY KEY,
  regel_id               uuid        NOT NULL REFERENCES app.cloud_slimme_automatiseringen(id) ON DELETE CASCADE,
  user_id                text        NOT NULL CHECK (user_id <> ''),
  ruimte                 text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  proef                  boolean     NOT NULL DEFAULT false,
  bestand_id             text        CHECK (bestand_id IS NULL OR char_length(bestand_id) <= 200),
  getroffen_bestand_ids  text[]      NOT NULL DEFAULT '{}'::text[],
  resultaat              text        NOT NULL CHECK (resultaat IN ('voorgesteld', 'uitgevoerd', 'overgeslagen', 'geweigerd', 'mislukt', 'fout')),
  fout_code              text        NOT NULL DEFAULT '' CHECK (char_length(fout_code) <= 80),
  details                jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 32768),
  aangemaakt_op          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_automatisering_runs_lade_idx
  ON app.cloud_automatisering_runs (user_id, ruimte, aangemaakt_op DESC);
CREATE INDEX IF NOT EXISTS cloud_automatisering_runs_regel_idx
  ON app.cloud_automatisering_runs (regel_id, aangemaakt_op DESC);

-- 14. Зашифровані підключення SFTP / NAS та персональні ключі зовнішніх служб у межах простору.
CREATE TABLE IF NOT EXISTS app.cloud_sftp_koppelingen (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  text        NOT NULL CHECK (user_id <> ''),
  ruimte                   text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  soort                    text        NOT NULL DEFAULT 'sftp' CHECK (soort IN ('sftp', 'synology-sftp', 'persoonlijke-sleutel')),
  dienst_id                text        NOT NULL DEFAULT 'sftp-server' CHECK (char_length(dienst_id) BETWEEN 1 AND 80),
  naam                     text        NOT NULL CHECK (char_length(naam) BETWEEN 1 AND 160),
  host                     text        NOT NULL DEFAULT '' CHECK (char_length(host) <= 255),
  poort                    integer     NOT NULL DEFAULT 22 CHECK (poort BETWEEN 1 AND 65535),
  basis_pad                text        NOT NULL DEFAULT '/' CHECK (char_length(basis_pad) BETWEEN 1 AND 400),
  gebruikersnaam           text        NOT NULL DEFAULT '' CHECK (char_length(gebruikersnaam) <= 160),
  host_sleutel_fingerprint text        NOT NULL DEFAULT '' CHECK (char_length(host_sleutel_fingerprint) <= 200),
  auth_wijze               text        NOT NULL DEFAULT 'wachtwoord' CHECK (auth_wijze IN ('wachtwoord', 'ssh-sleutel', 'api-sleutel')),
  geheim_envelop           text        NOT NULL CHECK (char_length(geheim_envelop) <= 16384),
  status                   text        NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'reauth_required', 'revoked')),
  laatst_gecontroleerd_op  timestamptz,
  aangemaakt_op            timestamptz NOT NULL DEFAULT now(),
  bijgewerkt_op            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ruimte, dienst_id, host, poort, gebruikersnaam)
);
CREATE INDEX IF NOT EXISTS cloud_sftp_koppelingen_lade_idx
  ON app.cloud_sftp_koppelingen (user_id, ruimte, bijgewerkt_op DESC);

-- 15. Єдина хронологія подій хмарного простору (людина, спільний доступ, автоматизація, ШІ, безпека).
CREATE TABLE IF NOT EXISTS app.cloud_gebeurtenissen (
  id                bigserial   PRIMARY KEY,
  user_id           text        NOT NULL CHECK (user_id <> ''),
  ruimte            text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  actie             text        NOT NULL CHECK (char_length(actie) BETWEEN 3 AND 120),
  categorie         text        NOT NULL CHECK (categorie IN ('bestand', 'map', 'zaak', 'delen', 'inkomend', 'herkenning', 'automatisering', 'ai', 'externe_dienst', 'beveiliging')),
  ernst             text        NOT NULL DEFAULT 'gewoon' CHECK (ernst IN ('gewoon', 'aandacht', 'kritiek')),
  uitvoerder_soort  text        NOT NULL DEFAULT 'gebruiker' CHECK (uitvoerder_soort IN ('gebruiker', 'eigenaar', 'lid', 'gast', 'ai', 'agent', 'automatisering', 'publiek', 'systeem')),
  uitvoerder_label  text        NOT NULL DEFAULT '' CHECK (char_length(uitvoerder_label) <= 160),
  doel_soort        text        NOT NULL DEFAULT 'bestand' CHECK (char_length(doel_soort) <= 48),
  doel_id           text        NOT NULL DEFAULT '' CHECK (char_length(doel_id) <= 200),
  doel_naam         text        NOT NULL DEFAULT '' CHECK (char_length(doel_naam) <= 240),
  zaak_id           uuid        REFERENCES app.cloud_zaken(id) ON DELETE SET NULL,
  resultaat         text        NOT NULL DEFAULT 'ok' CHECK (resultaat IN ('ok', 'geweigerd', 'fout', 'waarschuwing')),
  audit_seq         bigint,
  details           jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 16384),
  aangemaakt_op     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cloud_gebeurtenissen_lade_tijd_idx
  ON app.cloud_gebeurtenissen (user_id, ruimte, aangemaakt_op DESC, id DESC);
CREATE INDEX IF NOT EXISTS cloud_gebeurtenissen_doel_idx
  ON app.cloud_gebeurtenissen (user_id, ruimte, doel_soort, doel_id, aangemaakt_op DESC);
CREATE INDEX IF NOT EXISTS cloud_gebeurtenissen_cat_idx
  ON app.cloud_gebeurtenissen (user_id, ruimte, categorie, aangemaakt_op DESC);

-- 16. Єдині налаштування розумного простору Хмари та сповіщень подій у розрізі (user_id, ruimte).
CREATE TABLE IF NOT EXISTS app.cloud_ruimte_instellingen (
  user_id                          text        NOT NULL CHECK (user_id <> ''),
  ruimte                           text        NOT NULL DEFAULT 'prive' CHECK (ruimte IN ('prive', 'technisch')),
  standaard_weergave               text        NOT NULL DEFAULT 'lijst' CHECK (standaard_weergave IN ('lijst', 'raster', 'galerij', 'op-datum', 'op-categorie', 'op-zaak', 'op-bron', 'op-label')),
  standaard_snelfilter             text        NOT NULL DEFAULT 'alle' CHECK (standaard_snelfilter IN ('alle', 'favorieten', 'recent', 'archief', 'inkomend', 'gedeeld', 'externe-diensten', 'prullenbak')),
  zijbalk_ingeklapt                boolean     NOT NULL DEFAULT false,
  auto_herkenning_aan              boolean     NOT NULL DEFAULT true,
  auto_categoriestelling_aan       boolean     NOT NULL DEFAULT true,
  ai_context_toegestaan            boolean     NOT NULL DEFAULT true,
  ai_standaard_model               text        NOT NULL DEFAULT '' CHECK (char_length(ai_standaard_model) <= 120),
  duplicaat_waarschuwing_aan       boolean     NOT NULL DEFAULT true,
  gevoelig_delen_waarschuwing_aan  boolean     NOT NULL DEFAULT true,
  delen_standaard_dagen            integer     NOT NULL DEFAULT 30 CHECK (delen_standaard_dagen BETWEEN 1 AND 3650),
  delen_standaard_rechten          text        NOT NULL DEFAULT 'bekijken' CHECK (delen_standaard_rechten IN ('bekijken', 'downloaden', 'bewerken')),
  herinnering_dagen_voor           integer     NOT NULL DEFAULT 14 CHECK (herinnering_dagen_voor BETWEEN 1 AND 180),
  prullenbak_bewaar_dagen          integer     NOT NULL DEFAULT 30 CHECK (prullenbak_bewaar_dagen BETWEEN 1 AND 365),
  meld_publiek_bekeken             boolean     NOT NULL DEFAULT true,
  meld_publiek_gedownload          boolean     NOT NULL DEFAULT true,
  meld_ai_actie                    boolean     NOT NULL DEFAULT true,
  meld_automatisering              boolean     NOT NULL DEFAULT false,
  meld_termijn_nadert              boolean     NOT NULL DEFAULT true,
  telegram_doorsturen              boolean     NOT NULL DEFAULT false,
  bijgewerkt_op                    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ruimte)
);

-- Адитивне розширення таблиці app.cloud_deel_koppelingen (0210): підтвердження чутливих реквізитів,
-- запечатана обгортка ключа файла для спільного посилання та підтримка поширення Справ ('zaak') і спільного редагування ('bewerken').
ALTER TABLE app.cloud_deel_koppelingen
  ADD COLUMN IF NOT EXISTS gevoelig_bevestigd boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gevoelig_codes text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS deel_fdek_zegel text NOT NULL DEFAULT '' CHECK (char_length(deel_fdek_zegel) <= 262144);

DO $deel_check$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'app.cloud_deel_koppelingen'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%doel_soort%'
  LOOP
    EXECUTE format('ALTER TABLE app.cloud_deel_koppelingen DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE app.cloud_deel_koppelingen
    ADD CONSTRAINT cloud_deel_koppelingen_doel_soort_check
    CHECK (doel_soort IN ('bestand', 'map', 'selectie', 'bestand_deel', 'archief_pad', 'zaak'));

  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'app.cloud_deel_koppelingen'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%rechten%'
  LOOP
    EXECUTE format('ALTER TABLE app.cloud_deel_koppelingen DROP CONSTRAINT %I', r.conname);
  END LOOP;
  ALTER TABLE app.cloud_deel_koppelingen
    ADD CONSTRAINT cloud_deel_koppelingen_rechten_check
    CHECK (rechten IN ('bekijken', 'downloaden', 'bewerken'));
END
$deel_check$;

-- Автоматична синхронізація записів cloud_items_v1 у app.records з реляційною таблицею app.cloud_bestanden_meta.
CREATE OR REPLACE FUNCTION app.cloud_spiegel_item_uit_records()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
AS $fn$
DECLARE
  d jsonb;
  eigenaar text;
  ruimte_w text;
  kind_w text;
  naam_w text;
  orig_naam text;
  beschr_w text;
  mime_w text;
  orig_mime_w text;
  m_lager text;
  naam_lager text;
  ext_w text;
  soort_w text;
  bytes_w bigint;
  sha_w text;
  pad_w text;
  fdek_w text;
  bron_w text;
  veilig_st text;
  veilig_arr text[];
  versies_n integer;
  aangemaakt timestamptz;
  bijgewerkt timestamptz;
  geopend timestamptz;
  verwijderd timestamptz;
  tags_arr text[];
BEGIN
  IF current_setting('app.cloud_spiegel_bezig', true) = '1' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.tbl = 'cloud_items_v1' THEN
      PERFORM set_config('app.cloud_spiegel_bezig', '1', true);
      DELETE FROM app.cloud_bestanden_meta WHERE id = OLD.id;
      PERFORM set_config('app.cloud_spiegel_bezig', '0', true);
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.tbl <> 'cloud_items_v1' THEN
    RETURN NEW;
  END IF;

  d := COALESCE(NEW.data, '{}'::jsonb);
  eigenaar := btrim(COALESCE(d->>'ownerUserId', NEW.owner_id, ''));
  IF eigenaar = '' THEN
    RETURN NEW;
  END IF;

  ruimte_w := CASE WHEN d->>'ruimte' = 'technisch' THEN 'technisch' ELSE 'prive' END;
  kind_w := CASE WHEN d->>'kind' IN ('note', 'link') THEN d->>'kind' ELSE 'file' END;
  orig_naam := left(btrim(COALESCE(d->>'originalName', '')), 300);
  naam_w := left(COALESCE(NULLIF(btrim(COALESCE(d->>'title', '')), ''), NULLIF(orig_naam, ''), 'Без назви'), 240);
  beschr_w := left(COALESCE(d->>'description', ''), 2000);
  mime_w := left(btrim(COALESCE(d->>'mimeType', '')), 160);
  orig_mime_w := left(btrim(COALESCE(d->>'origineleMime', '')), 160);
  m_lager := lower(mime_w);
  naam_lager := lower(COALESCE(NULLIF(orig_naam, ''), naam_w));
  ext_w := COALESCE((regexp_match(naam_lager, '\.([a-z0-9]{1,8})$'))[1], '');

  soort_w := CASE
    WHEN kind_w = 'note' THEN 'notitie'
    WHEN kind_w = 'link' THEN 'link'
    WHEN d->>'soort' IN ('afbeelding', 'video', 'audio', 'document', 'werkblad', 'presentatie', 'pdf', 'archief', 'code', 'tekst', 'notitie', 'link', 'overig') THEN d->>'soort'
    WHEN m_lager = 'application/epub+zip' OR ext_w IN ('epub', 'djvu', 'djv', 'fb2', 'mobi') THEN 'document'
    WHEN m_lager LIKE 'image/%' OR m_lager LIKE 'model/%' OR ext_w IN ('dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'rw2', 'stl', 'obj', 'gltf', 'glb', 'dxf', 'step', 'stp', 'iges', 'igs', 'svg', 'heic', 'heif', 'avif', 'bmp', 'tif', 'tiff', 'ico') THEN 'afbeelding'
    WHEN m_lager LIKE 'video/%' OR ext_w IN ('mov', 'mkv', 'm4v', 'avi') THEN 'video'
    WHEN m_lager LIKE 'audio/%' OR ext_w IN ('m4a', 'flac', 'aac', 'opus') THEN 'audio'
    WHEN m_lager = 'application/pdf' OR ext_w = 'pdf' THEN 'pdf'
    WHEN m_lager ~ '(spreadsheetml|oasis\.opendocument\.spreadsheet|ms-excel)' OR ext_w IN ('xlsx', 'xls', 'ods', 'csv', 'tsv') THEN 'werkblad'
    WHEN m_lager ~ '(presentationml|oasis\.opendocument\.presentation|ms-powerpoint)' OR ext_w IN ('pptx', 'ppt', 'odp') THEN 'presentatie'
    WHEN m_lager ~ '(wordprocessingml|oasis\.opendocument\.text|msword|rtf)' OR ext_w IN ('docx', 'doc', 'odt', 'rtf') THEN 'document'
    WHEN m_lager ~ '(zip|x-7z|x-rar|vnd\.rar|gzip|x-tar|x-bzip|x-xz|zstd)' OR naam_lager LIKE '%.tar.gz' OR naam_lager LIKE '%.tar.bz2' OR naam_lager LIKE '%.tar.xz' OR ext_w IN ('zip', '7z', 'rar', 'gz', 'tgz', 'tar', 'bz2', 'tbz2', 'xz', 'txz', 'zst', 'iso') THEN 'archief'
    WHEN m_lager ~ '(javascript|typescript|json|xml|x-sh|x-python)' OR ext_w IN ('js', 'ts', 'tsx', 'jsx', 'mjs', 'cjs', 'mts', 'cts', 'py', 'sh', 'json', 'xml', 'yml', 'yaml', 'sql', 'css', 'scss', 'less', 'html', 'htm', 'xhtml', 'vue', 'svelte', 'astro', 'toml', 'ini', 'go', 'rs', 'java', 'kt', 'c', 'cpp', 'h', 'cs', 'php', 'rb') THEN 'code'
    WHEN m_lager = 'text/markdown' OR ext_w = 'md' THEN 'tekst'
    WHEN m_lager LIKE 'text/%' OR ext_w IN ('txt', 'log', 'env') THEN 'tekst'
    ELSE 'overig'
  END;

  BEGIN
    bytes_w := GREATEST(0, COALESCE((d->>'sizeBytes')::bigint, 0));
  EXCEPTION WHEN OTHERS THEN
    bytes_w := 0;
  END;

  sha_w := lower(btrim(COALESCE(d->>'sha256', '')));
  IF char_length(sha_w) <> 64 THEN sha_w := ''; END IF;
  pad_w := left(btrim(COALESCE(d->>'storagePath', '')), 512);
  fdek_w := left(btrim(COALESCE(d->>'fdekOmslag', '')), 4096);
  bron_w := left(COALESCE(NULLIF(btrim(COALESCE(d->>'bron', '')), ''), CASE WHEN kind_w = 'note' THEN 'notitie' WHEN kind_w = 'link' THEN 'link' ELSE 'capture' END), 80);
  veilig_st := CASE WHEN d->>'veiligheidStatus' IN ('veilig', 'geneutraliseerd', 'waarschuwing') THEN d->>'veiligheidStatus' ELSE 'veilig' END;
  versies_n := CASE WHEN jsonb_typeof(d->'versies') = 'array' THEN jsonb_array_length(d->'versies') ELSE 0 END;

  IF jsonb_typeof(d->'veiligheidCodes') = 'array' THEN
    SELECT COALESCE(array_agg(left(x, 80)), '{}'::text[])
      INTO veilig_arr
      FROM jsonb_array_elements_text(d->'veiligheidCodes') AS t(x)
     WHERE btrim(x) <> '';
  ELSE
    veilig_arr := '{}'::text[];
  END IF;

  BEGIN
    aangemaakt := CASE WHEN (d->>'createdAt') ~ '^\d+$' AND (d->>'createdAt')::bigint > 0 THEN to_timestamp((d->>'createdAt')::double precision / 1000.0) ELSE COALESCE(NEW.created_at, now()) END;
  EXCEPTION WHEN OTHERS THEN
    aangemaakt := now();
  END;

  BEGIN
    bijgewerkt := CASE WHEN (d->>'updatedAt') ~ '^\d+$' AND (d->>'updatedAt')::bigint > 0 THEN to_timestamp((d->>'updatedAt')::double precision / 1000.0) ELSE COALESCE(NEW.updated_at, aangemaakt) END;
  EXCEPTION WHEN OTHERS THEN
    bijgewerkt := aangemaakt;
  END;

  BEGIN
    geopend := CASE WHEN (d->>'openedAt') ~ '^\d+$' AND (d->>'openedAt')::bigint > 0 THEN to_timestamp((d->>'openedAt')::double precision / 1000.0) ELSE NULL END;
  EXCEPTION WHEN OTHERS THEN
    geopend := NULL;
  END;

  BEGIN
    verwijderd := CASE WHEN NULLIF(btrim(COALESCE(d->>'verwijderdOp', '')), '') IS NOT NULL THEN (d->>'verwijderdOp')::timestamptz ELSE NULL END;
  EXCEPTION WHEN OTHERS THEN
    verwijderd := NULL;
  END;

  IF jsonb_typeof(d->'tags') = 'array' THEN
    SELECT COALESCE(array_agg(left(x, 60)), '{}'::text[])
      INTO tags_arr
      FROM jsonb_array_elements_text(d->'tags') AS t(x)
     WHERE btrim(x) <> '';
  ELSE
    tags_arr := '{}'::text[];
  END IF;

  PERFORM set_config('app.cloud_spiegel_bezig', '1', true);
  INSERT INTO app.cloud_bestanden_meta (
    id, user_id, ruimte, map_id, legacy_workspace_id, kind, naam, originele_naam, beschrijving,
    soort, mime, originele_mime, bytes, sha256, opslag_pad, fdek_omslag, versleuteld, versies_aantal,
    bron, bron_url, favoriet, veiligheid_status, veiligheid_codes, tags,
    verwijderd_op, geopend_op, records_synced_op, aangemaakt_op, bijgewerkt_op
  ) VALUES (
    left(NEW.id, 200),
    eigenaar,
    ruimte_w,
    NULLIF(left(btrim(COALESCE(d->>'mapId', '')), 200), ''),
    NULLIF(left(btrim(COALESCE(d->>'workspaceId', '')), 200), ''),
    kind_w,
    naam_w,
    orig_naam,
    beschr_w,
    soort_w,
    mime_w,
    orig_mime_w,
    bytes_w,
    sha_w,
    pad_w,
    fdek_w,
    COALESCE((d->>'versleuteld')::boolean, false),
    versies_n,
    bron_w,
    left(btrim(COALESCE(d->>'sourceUrl', '')), 2048),
    COALESCE((d->>'favoriet')::boolean, false),
    veilig_st,
    veilig_arr,
    tags_arr,
    verwijderd,
    geopend,
    now(),
    aangemaakt,
    bijgewerkt
  )
  ON CONFLICT (id) DO UPDATE SET
    user_id             = EXCLUDED.user_id,
    ruimte              = EXCLUDED.ruimte,
    map_id              = EXCLUDED.map_id,
    legacy_workspace_id = EXCLUDED.legacy_workspace_id,
    kind                = EXCLUDED.kind,
    naam                = EXCLUDED.naam,
    originele_naam      = EXCLUDED.originele_naam,
    beschrijving        = EXCLUDED.beschrijving,
    soort               = EXCLUDED.soort,
    mime                = EXCLUDED.mime,
    originele_mime      = CASE WHEN EXCLUDED.originele_mime <> '' THEN EXCLUDED.originele_mime ELSE app.cloud_bestanden_meta.originele_mime END,
    bytes               = EXCLUDED.bytes,
    sha256              = CASE WHEN EXCLUDED.sha256 <> '' THEN EXCLUDED.sha256 ELSE app.cloud_bestanden_meta.sha256 END,
    opslag_pad          = EXCLUDED.opslag_pad,
    fdek_omslag         = CASE WHEN EXCLUDED.fdek_omslag <> '' THEN EXCLUDED.fdek_omslag ELSE app.cloud_bestanden_meta.fdek_omslag END,
    versleuteld         = EXCLUDED.versleuteld OR app.cloud_bestanden_meta.versleuteld,
    versies_aantal      = EXCLUDED.versies_aantal,
    bron                = EXCLUDED.bron,
    bron_url            = EXCLUDED.bron_url,
    favoriet            = EXCLUDED.favoriet,
    veiligheid_status   = CASE WHEN EXCLUDED.veiligheid_status <> 'veilig' THEN EXCLUDED.veiligheid_status ELSE app.cloud_bestanden_meta.veiligheid_status END,
    veiligheid_codes    = CASE WHEN cardinality(EXCLUDED.veiligheid_codes) > 0 THEN EXCLUDED.veiligheid_codes ELSE app.cloud_bestanden_meta.veiligheid_codes END,
    tags                = EXCLUDED.tags,
    verwijderd_op       = EXCLUDED.verwijderd_op,
    geopend_op          = COALESCE(EXCLUDED.geopend_op, app.cloud_bestanden_meta.geopend_op),
    records_synced_op   = now(),
    bijgewerkt_op       = EXCLUDED.bijgewerkt_op;
  PERFORM set_config('app.cloud_spiegel_bezig', '0', true);

  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS cloud_records_spiegel_trg ON app.records;
CREATE TRIGGER cloud_records_spiegel_trg
  AFTER INSERT OR UPDATE OR DELETE ON app.records
  FOR EACH ROW
  EXECUTE FUNCTION app.cloud_spiegel_item_uit_records();

-- Одноразове ідемпотентне наповнення app.cloud_bestanden_meta вже наявними записами cloud_items_v1.
INSERT INTO app.cloud_bestanden_meta (
  id, user_id, ruimte, map_id, legacy_workspace_id, kind, naam, originele_naam, beschrijving,
  soort, mime, bytes, sha256, opslag_pad, fdek_omslag, versleuteld, versies_aantal, bron, bron_url, favoriet,
  verwijderd_op, geopend_op, aangemaakt_op, bijgewerkt_op
)
SELECT
  left(r.id, 200),
  btrim(COALESCE(r.data->>'ownerUserId', r.owner_id, '')),
  CASE WHEN r.data->>'ruimte' = 'technisch' THEN 'technisch' ELSE 'prive' END,
  NULLIF(left(btrim(COALESCE(r.data->>'mapId', '')), 200), ''),
  NULLIF(left(btrim(COALESCE(r.data->>'workspaceId', '')), 200), ''),
  CASE WHEN r.data->>'kind' IN ('note', 'link') THEN r.data->>'kind' ELSE 'file' END,
  left(COALESCE(NULLIF(btrim(COALESCE(r.data->>'title', '')), ''), NULLIF(btrim(COALESCE(r.data->>'originalName', '')), ''), 'Без назви'), 240),
  left(btrim(COALESCE(r.data->>'originalName', '')), 300),
  left(COALESCE(r.data->>'description', ''), 2000),
  CASE
    WHEN r.data->>'kind' = 'note' THEN 'notitie'
    WHEN r.data->>'kind' = 'link' THEN 'link'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) = 'application/epub+zip' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(epub|djvu|djv|fb2|mobi)$' THEN 'document'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) LIKE 'image/%' OR lower(COALESCE(r.data->>'mimeType', '')) LIKE 'model/%' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(dng|cr2|cr3|nef|arw|orf|rw2|stl|obj|gltf|glb|dxf|step|stp|iges|igs|svg|heic|heif|avif|bmp|tif|tiff|ico)$' THEN 'afbeelding'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) LIKE 'video/%' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(mov|mkv|m4v|avi)$' THEN 'video'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) LIKE 'audio/%' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(m4a|flac|aac|opus)$' THEN 'audio'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) = 'application/pdf' OR lower(COALESCE(r.data->>'originalName', '')) LIKE '%.pdf' THEN 'pdf'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) ~ '(spreadsheetml|oasis\.opendocument\.spreadsheet|ms-excel)' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(xlsx|xls|ods|csv|tsv)$' THEN 'werkblad'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) ~ '(presentationml|oasis\.opendocument\.presentation|ms-powerpoint)' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(pptx|ppt|odp)$' THEN 'presentatie'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) ~ '(wordprocessingml|oasis\.opendocument\.text|msword|rtf)' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(docx|doc|odt|rtf)$' THEN 'document'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) ~ '(zip|x-7z|x-rar|vnd\.rar|gzip|x-tar|x-bzip|x-xz|zstd)' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(tar\.gz|tar\.bz2|tar\.xz|zip|7z|rar|gz|tgz|tar|bz2|tbz2|xz|txz|zst|iso)$' THEN 'archief'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) ~ '(javascript|typescript|json|xml|x-sh|x-python)' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(js|ts|tsx|jsx|mjs|cjs|mts|cts|py|sh|json|xml|yml|yaml|sql|css|scss|less|html|htm|xhtml|vue|svelte|astro|toml|ini|go|rs|java|kt|c|cpp|h|cs|php|rb)$' THEN 'code'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) = 'text/markdown' OR lower(COALESCE(r.data->>'originalName', '')) LIKE '%.md' THEN 'tekst'
    WHEN lower(COALESCE(r.data->>'mimeType', '')) LIKE 'text/%' OR lower(COALESCE(r.data->>'originalName', '')) ~ '\.(txt|log|env)$' THEN 'tekst'
    ELSE 'overig'
  END,
  left(btrim(COALESCE(r.data->>'mimeType', '')), 160),
  CASE WHEN (r.data->>'sizeBytes') ~ '^\d+$' THEN GREATEST(0, (r.data->>'sizeBytes')::bigint) ELSE 0 END,
  CASE WHEN char_length(btrim(COALESCE(r.data->>'sha256', ''))) = 64 THEN lower(btrim(r.data->>'sha256')) ELSE '' END,
  left(btrim(COALESCE(r.data->>'storagePath', '')), 512),
  left(btrim(COALESCE(r.data->>'fdekOmslag', '')), 4096),
  COALESCE((r.data->>'versleuteld')::boolean, false),
  CASE WHEN jsonb_typeof(r.data->'versies') = 'array' THEN jsonb_array_length(r.data->'versies') ELSE 0 END,
  left(COALESCE(NULLIF(btrim(COALESCE(r.data->>'bron', '')), ''), CASE WHEN r.data->>'kind' = 'note' THEN 'notitie' WHEN r.data->>'kind' = 'link' THEN 'link' ELSE 'capture' END), 80),
  left(btrim(COALESCE(r.data->>'sourceUrl', '')), 2048),
  COALESCE((r.data->>'favoriet')::boolean, false),
  CASE WHEN (r.data->>'verwijderdOp') ~ '^\d{4}-\d{2}-\d{2}T' THEN (r.data->>'verwijderdOp')::timestamptz ELSE NULL END,
  CASE WHEN (r.data->>'openedAt') ~ '^\d+$' AND (r.data->>'openedAt')::bigint > 0 THEN to_timestamp((r.data->>'openedAt')::double precision / 1000.0) ELSE NULL END,
  CASE WHEN (r.data->>'createdAt') ~ '^\d+$' AND (r.data->>'createdAt')::bigint > 0 THEN to_timestamp((r.data->>'createdAt')::double precision / 1000.0) ELSE COALESCE(r.created_at, now()) END,
  CASE WHEN (r.data->>'updatedAt') ~ '^\d+$' AND (r.data->>'updatedAt')::bigint > 0 THEN to_timestamp((r.data->>'updatedAt')::double precision / 1000.0) ELSE COALESCE(r.updated_at, now()) END
FROM app.records r
WHERE r.tbl = 'cloud_items_v1'
  AND btrim(COALESCE(r.data->>'ownerUserId', r.owner_id, '')) <> ''
ON CONFLICT (id) DO UPDATE SET
  soort        = CASE WHEN app.cloud_bestanden_meta.soort = 'overig' THEN EXCLUDED.soort ELSE app.cloud_bestanden_meta.soort END,
  beschrijving = CASE WHEN app.cloud_bestanden_meta.beschrijving = '' THEN EXCLUDED.beschrijving ELSE app.cloud_bestanden_meta.beschrijving END;

-- Примусовий захист на рівні рядків (ENABLE + FORCE ROW LEVEL SECURITY) для всіх 16 нових таблиць Хмари
-- з одночасною перевіркою ідентифікатора користувача та активного простору ('prive' | 'technisch').
DO $rls$
DECLARE
  t text;
  tabellen CONSTANT text[] := ARRAY[
    'cloud_categorieen',
    'cloud_zaken',
    'cloud_bestanden_meta',
    'cloud_versies',
    'cloud_herkenning',
    'cloud_zaak_koppelingen',
    'cloud_zaak_termijnen',
    'cloud_zaak_betalingen',
    'cloud_zaak_leden',
    'cloud_inkomend',
    'cloud_opmerkingen',
    'cloud_slimme_automatiseringen',
    'cloud_automatisering_runs',
    'cloud_sftp_koppelingen',
    'cloud_gebeurtenissen',
    'cloud_ruimte_instellingen'
  ];
BEGIN
  FOREACH t IN ARRAY tabellen LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', t || '_eigen', t);
    EXECUTE format($pol$
      CREATE POLICY %I ON app.%I
        USING (
          current_user::text <> 'mijnruimte_app'
          OR (
            user_id = app.huidige_gebruiker()
            AND (
              NULLIF(current_setting('app.ruimte', true), '') IS NULL
              OR ruimte = current_setting('app.ruimte', true)
            )
          )
        )
        WITH CHECK (
          current_user::text <> 'mijnruimte_app'
          OR (
            user_id = app.huidige_gebruiker()
            AND (
              NULLIF(current_setting('app.ruimte', true), '') IS NULL
              OR ruimte = current_setting('app.ruimte', true)
            )
          )
        )
    $pol$, t || '_eigen', t);
  END LOOP;
END
$rls$;

DO $rechten0349$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.cloud_categorieen,
      app.cloud_zaken,
      app.cloud_bestanden_meta,
      app.cloud_versies,
      app.cloud_herkenning,
      app.cloud_zaak_koppelingen,
      app.cloud_zaak_termijnen,
      app.cloud_zaak_betalingen,
      app.cloud_zaak_leden,
      app.cloud_inkomend,
      app.cloud_opmerkingen,
      app.cloud_slimme_automatiseringen,
      app.cloud_automatisering_runs,
      app.cloud_sftp_koppelingen,
      app.cloud_gebeurtenissen,
      app.cloud_ruimte_instellingen
    TO mijnruimte_app;
    GRANT USAGE, SELECT ON SEQUENCE
      app.cloud_automatisering_runs_id_seq,
      app.cloud_gebeurtenissen_id_seq
    TO mijnruimte_app;
    GRANT EXECUTE ON FUNCTION app.cloud_spiegel_item_uit_records() TO mijnruimte_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      app.cloud_categorieen,
      app.cloud_zaken,
      app.cloud_bestanden_meta,
      app.cloud_versies,
      app.cloud_herkenning,
      app.cloud_zaak_koppelingen,
      app.cloud_zaak_termijnen,
      app.cloud_zaak_betalingen,
      app.cloud_zaak_leden,
      app.cloud_inkomend,
      app.cloud_opmerkingen,
      app.cloud_slimme_automatiseringen,
      app.cloud_automatisering_runs,
      app.cloud_sftp_koppelingen,
      app.cloud_gebeurtenissen,
      app.cloud_ruimte_instellingen
    TO mijnruimte_system;
    GRANT USAGE, SELECT ON SEQUENCE
      app.cloud_automatisering_runs_id_seq,
      app.cloud_gebeurtenissen_id_seq
    TO mijnruimte_system;
    GRANT EXECUTE ON FUNCTION app.cloud_spiegel_item_uit_records() TO mijnruimte_system;
  END IF;
END
$rechten0349$;
