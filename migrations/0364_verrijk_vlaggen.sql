-- 0364 — Прапорці хвилі 3 (VERRIJK-001) і таблиця прив’язок MQTT / Zigbee2MQTT для «Дому».
-- 0364 — Functievlaggen van golf 3 (VERRIJK-001) en koppelingstabel voor MQTT / Zigbee2MQTT in «Huis».
--
-- Усі 4 прапорці створюються вимкненими за замовчуванням (aan = false, standaard = false; правило VLAG-001).
-- Повторний запуск безпечний (ON CONFLICT DO NOTHING / IF NOT EXISTS / DROP POLICY IF EXISTS).

INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard)
VALUES
  (
    'crm-ecosysteem-dossier-v1',
    'Досьє клієнта з інтеграціями екосистеми (пошта, хмара, завдання) у CRM. | Klantdossier met ecosysteemkoppelingen (mail, cloud, taken) in CRM.',
    false,
    false
  ),
  (
    'cloud-adapters-boom-v1',
    'Живе дерево файлів WebDAV (Nextcloud) / S3 та фонові перенесення між сховищами у Хмарі. | Live mappenboom WebDAV (Nextcloud) / S3 en achtergrondoverdrachten tussen opslagen in Cloud.',
    false,
    false
  ),
  (
    'huis-levende-regels-v1',
    'Міст MQTT / Zigbee2MQTT та виконання некритичних правил «Дому» (без замків і тривог). | MQTT / Zigbee2MQTT-brug en uitvoering van niet-kritieke «Huis»-regels (zonder sloten en alarmen).',
    false,
    false
  ),
  (
    'github-afstemming-stroom-v1',
    'Синхронізація й потік узгодження завдань та змін із GitHub. | Synchronisatie en afstemmingsstroom voor taken en wijzigingen met GitHub.',
    false,
    false
  )
ON CONFLICT (sleutel) DO NOTHING;

CREATE TABLE IF NOT EXISTS app.huis_mqtt_koppelingen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  woning_id uuid NOT NULL,
  protocol text NOT NULL CHECK (protocol IN ('mqtt', 'zigbee2mqtt')),
  topic text NOT NULL,
  apparaat_id uuid,
  eigenschap text NOT NULL,
  eenheid text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  actief boolean NOT NULL DEFAULT true,
  bijgewerkt_op timestamptz NOT NULL DEFAULT now(),
  UNIQUE (woning_id, protocol, topic, eigenschap)
);

CREATE INDEX IF NOT EXISTS idx_huis_mqtt_koppelingen_woning_proto
  ON app.huis_mqtt_koppelingen (woning_id, protocol, actief);

REVOKE ALL ON TABLE app.huis_mqtt_koppelingen FROM PUBLIC;

ALTER TABLE app.huis_mqtt_koppelingen ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.huis_mqtt_koppelingen FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS huis_mqtt_koppelingen_beleid ON app.huis_mqtt_koppelingen;
CREATE POLICY huis_mqtt_koppelingen_beleid
  ON app.huis_mqtt_koppelingen
  USING (current_user::text <> 'mijnruimte_app' OR app.huis_is_lid(woning_id))
  WITH CHECK (current_user::text <> 'mijnruimte_app' OR app.huis_is_lid(woning_id));
