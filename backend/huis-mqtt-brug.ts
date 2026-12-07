// Міст MQTT / Zigbee2MQTT для «Розумного дому» (VERRIJK-001, міграція 0364, прапорець huis-levende-regels-v1).
// Приймає визначення пристроїв та оновлення станів із тем MQTT і Zigbee2MQTT у таблиці app.huis_apparaten та
// app.huis_toestanden (kwaliteit = 'gemeten'), використовуючи прив’язки з app.huis_mqtt_koppelingen.
// MQTT / Zigbee2MQTT-brug voor Huis vNext: apparaten en waargenomen toestanden (kwaliteit = 'gemeten') vastleggen.

import { error, json } from '../server/platform';
import { getPool } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import { alsGebruiker } from './ai-toestemmingen';
import { cloudVlagAan } from './cloud-vlaggen-poort';
import { denyMutation } from './rbac';
import {
  KRITIEKE_SOORTEN,
  isKritiek,
  type Mogelijkheid,
  type MogelijkheidSoort,
} from '../shared/huis-model';

export const HUIS_LEVENDE_REGELS_VLAG = 'huis-levende-regels-v1';

export type MqttProtocol = 'mqtt' | 'zigbee2mqtt';

export type Zigbee2MqttExpose = {
  type?: string;
  property?: string;
  name?: string;
  unit?: string;
  access?: number;
  value_min?: number;
  value_max?: number;
  features?: Zigbee2MqttExpose[];
};

export type Zigbee2MqttApparaatDefinitie = {
  ieee_address?: string;
  friendly_name?: string;
  type?: string;
  supported?: boolean;
  power_source?: string;
  definition?: {
    vendor?: string;
    model?: string;
    exposes?: Zigbee2MqttExpose[];
  };
};

export type MqttKoppeling = {
  id: string;
  woningId: string;
  protocol: MqttProtocol;
  topic: string;
  apparaatId: string | null;
  eigenschap: string;
  eenheid: string;
  metadata: Record<string, unknown>;
  actief: boolean;
  bijgewerktOp: string;
};

export type MqttDbUitvoerder = (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>;

export type MqttBrugDeps = {
  q?: MqttDbUitvoerder;
  nu?: () => Date;
  vlagAan?: (userId: string) => Promise<boolean>;
};

const MAX_MQTT_PAYLOAD_BYTES = 64 * 1024;
const MAX_DEVICES_BATCH = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EIGENSCHAP_NAAR_MOGELIJKHEID: Readonly<Record<string, { soort: MogelijkheidSoort; kenmerk: string; eenheid: string }>> = Object.freeze({
  state: { soort: 'aan_uit', kenmerk: 'aan', eenheid: '' },
  aan: { soort: 'aan_uit', kenmerk: 'aan', eenheid: '' },
  brightness: { soort: 'helderheid', kenmerk: 'helderheid', eenheid: '%' },
  helderheid: { soort: 'helderheid', kenmerk: 'helderheid', eenheid: '%' },
  color_temp: { soort: 'kleurtemperatuur', kenmerk: 'kleurtemperatuur', eenheid: 'K' },
  kleurtemperatuur: { soort: 'kleurtemperatuur', kenmerk: 'kleurtemperatuur', eenheid: 'K' },
  temperature: { soort: 'temperatuur', kenmerk: 'temperatuur', eenheid: '°C' },
  temperatuur: { soort: 'temperatuur', kenmerk: 'temperatuur', eenheid: '°C' },
  current_heating_setpoint: { soort: 'doeltemperatuur', kenmerk: 'doeltemperatuur', eenheid: '°C' },
  occupied_heating_setpoint: { soort: 'doeltemperatuur', kenmerk: 'doeltemperatuur', eenheid: '°C' },
  doeltemperatuur: { soort: 'doeltemperatuur', kenmerk: 'doeltemperatuur', eenheid: '°C' },
  humidity: { soort: 'vochtigheid', kenmerk: 'vochtigheid', eenheid: '%' },
  vochtigheid: { soort: 'vochtigheid', kenmerk: 'vochtigheid', eenheid: '%' },
  power: { soort: 'vermogen', kenmerk: 'vermogen', eenheid: 'W' },
  vermogen: { soort: 'vermogen', kenmerk: 'vermogen', eenheid: 'W' },
  energy: { soort: 'energie', kenmerk: 'energie', eenheid: 'kWh' },
  energie: { soort: 'energie', kenmerk: 'energie', eenheid: 'kWh' },
  contact: { soort: 'contact', kenmerk: 'contact', eenheid: '' },
  occupancy: { soort: 'beweging', kenmerk: 'beweging', eenheid: '' },
  motion: { soort: 'beweging', kenmerk: 'beweging', eenheid: '' },
  beweging: { soort: 'beweging', kenmerk: 'beweging', eenheid: '' },
  water_leak: { soort: 'water', kenmerk: 'water', eenheid: '' },
  water: { soort: 'water', kenmerk: 'water', eenheid: '' },
  smoke: { soort: 'rook', kenmerk: 'rook', eenheid: '' },
  rook: { soort: 'rook', kenmerk: 'rook', eenheid: '' },
  co: { soort: 'gas', kenmerk: 'gas', eenheid: '' },
  gas: { soort: 'gas', kenmerk: 'gas', eenheid: '' },
  position: { soort: 'positie', kenmerk: 'positie', eenheid: '%' },
  positie: { soort: 'positie', kenmerk: 'positie', eenheid: '%' },
  lock: { soort: 'vergrendeld', kenmerk: 'vergrendeld', eenheid: '' },
  lock_state: { soort: 'vergrendeld', kenmerk: 'vergrendeld', eenheid: '' },
  vergrendeld: { soort: 'vergrendeld', kenmerk: 'vergrendeld', eenheid: '' },
  alarm: { soort: 'alarm', kenmerk: 'alarm', eenheid: '' },
  siren: { soort: 'alarm', kenmerk: 'alarm', eenheid: '' },
  battery: { soort: 'batterij', kenmerk: 'batterij', eenheid: '%' },
  batterij: { soort: 'batterij', kenmerk: 'batterij', eenheid: '%' },
});

function vlakExposes(exposes: Zigbee2MqttExpose[], diepte = 0): Zigbee2MqttExpose[] {
  if (diepte > 3 || !Array.isArray(exposes)) return [];
  const uit: Zigbee2MqttExpose[] = [];
  for (const e of exposes) {
    if (!e || typeof e !== 'object') continue;
    if (e.property || e.name) uit.push(e);
    if (Array.isArray(e.features) && e.features.length) {
      uit.push(...vlakExposes(e.features, diepte + 1));
    }
  }
  return uit;
}

/** Vertaalt Zigbee2MQTT `exposes`-definities naar het canonieke Huis-apparaatmodel. */
export function vertaalZigbee2MqttExposes(exposes: Zigbee2MqttExpose[]): {
  mogelijkheden: Mogelijkheid[];
  soort: string;
  kritiek: boolean;
  eigenschappen: Array<{ eigenschap: string; kenmerk: string; eenheid: string }>;
} {
  const vlak = vlakExposes(exposes);
  const mogelijkheden: Mogelijkheid[] = [];
  const gezienSoort = new Set<string>();
  const eigenschappen: Array<{ eigenschap: string; kenmerk: string; eenheid: string }> = [];
  const gezienEig = new Set<string>();
  let apparaatSoort = 'sensor';

  for (const ex of vlak) {
    const rawProp = String(ex.property || ex.name || '').trim().toLowerCase();
    if (!rawProp) continue;
    const map = EIGENSCHAP_NAAR_MOGELIJKHEID[rawProp];
    const soort: MogelijkheidSoort = map?.soort ?? 'meting';
    const kenmerk = map?.kenmerk ?? rawProp.slice(0, 64);
    const eenheid = String(ex.unit ?? map?.eenheid ?? '').slice(0, 24);
    const access = typeof ex.access === 'number' ? ex.access : 1;
    const schrijven = (access & 2) === 2;
    const lezen = (access & 1) === 1 || !schrijven;
    const isKrit = KRITIEKE_SOORTEN.includes(soort);

    if (ex.type === 'light') apparaatSoort = 'light';
    else if (ex.type === 'switch' && apparaatSoort === 'sensor') apparaatSoort = 'switch';
    else if (ex.type === 'lock') apparaatSoort = 'lock';
    else if (ex.type === 'climate') apparaatSoort = 'climate';
    else if (ex.type === 'cover') apparaatSoort = 'cover';

    if (!gezienSoort.has(soort)) {
      gezienSoort.add(soort);
      mogelijkheden.push({
        soort,
        lezen,
        schrijven,
        ...(eenheid ? { eenheid } : {}),
        ...(typeof ex.value_min === 'number' && typeof ex.value_max === 'number'
          ? { bereik: [ex.value_min, ex.value_max] as [number, number] }
          : {}),
        ...(isKrit ? { kritiek: true } : {}),
      });
    }
    if (!gezienEig.has(rawProp)) {
      gezienEig.add(rawProp);
      eigenschappen.push({ eigenschap: rawProp, kenmerk, eenheid });
    }
  }

  return {
    mogelijkheden,
    soort: apparaatSoort,
    kritiek: isKritiek(mogelijkheden),
    eigenschappen,
  };
}

/** Normaliseert ruwe MQTT / Zigbee2MQTT-veldwaarden naar canonieke waarden van `app.huis_toestanden`. */
export function vertaalMqttWaardeVoorKenmerk(kenmerk: string, raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  const k = kenmerk.toLowerCase();
  if (k === 'aan' || k === 'vergrendeld' || k === 'alarm' || k === 'contact' || k === 'beweging' || k === 'rook' || k === 'gas' || k === 'water') {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0;
    const s = String(raw).trim().toUpperCase();
    if (s === 'ON' || s === 'TRUE' || s === '1' || s === 'LOCK' || s === 'LOCKED' || s === 'OPEN' || s === 'DETECTED' || s === 'ARMED') return true;
    if (s === 'OFF' || s === 'FALSE' || s === '0' || s === 'UNLOCK' || s === 'UNLOCKED' || s === 'CLOSED' || s === 'CLEAR' || s === 'DISARMED') return false;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return trimmed.slice(0, 240);
  }
  if (typeof raw === 'boolean') return raw;
  return String(raw).slice(0, 240);
}

/** Valideert topic (geen wildcards of null-bytes) en parsed JSON/scalaire payload begrensd. */
export function ontleedMqttTopicEnPayload(
  topic: string,
  payload: string | Buffer | Record<string, unknown> | unknown[],
): { topic: string; object: Record<string, unknown> } {
  const schoonTopic = String(topic || '').trim();
  if (!schoonTopic || schoonTopic.length > 256 || /[\0+#]/.test(schoonTopic)) {
    throw new Error('MQTT_TOPIC_ONGELDIG');
  }
  if (typeof payload === 'object' && !Buffer.isBuffer(payload) && payload !== null) {
    const tekst = JSON.stringify(payload);
    if (Buffer.byteLength(tekst, 'utf8') > MAX_MQTT_PAYLOAD_BYTES) throw new Error('MQTT_PAYLOAD_TE_GROOT');
    if (Array.isArray(payload)) {
      return { topic: schoonTopic, object: { _lijst: payload } };
    }
    return { topic: schoonTopic, object: payload as Record<string, unknown> };
  }
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
  if (buf.byteLength > MAX_MQTT_PAYLOAD_BYTES) throw new Error('MQTT_PAYLOAD_TE_GROOT');
  const tekst = buf.toString('utf8').trim();
  if (!tekst) return { topic: schoonTopic, object: {} };
  if (tekst.startsWith('{') || tekst.startsWith('[')) {
    try {
      const parsed = JSON.parse(tekst);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { topic: schoonTopic, object: parsed as Record<string, unknown> };
      }
      return { topic: schoonTopic, object: { _lijst: parsed } };
    } catch {
      throw new Error('MQTT_JSON_ONGELDIG');
    }
  }
  return { topic: schoonTopic, object: { value: tekst } };
}

function koppelingUitRij(r: Record<string, unknown>): MqttKoppeling {
  return {
    id: String(r.id),
    woningId: String(r.woning_id),
    protocol: r.protocol === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'mqtt',
    topic: String(r.topic || ''),
    apparaatId: r.apparaat_id ? String(r.apparaat_id) : null,
    eigenschap: String(r.eigenschap || ''),
    eenheid: String(r.eenheid || ''),
    metadata: (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>,
    actief: r.actief !== false,
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : new Date().toISOString(),
  };
}

const voerQueryUit = async <T>(
  deps: MqttBrugDeps,
  werk: (q: MqttDbUitvoerder) => Promise<T>,
  userId?: string,
): Promise<T> => {
  if (deps.q) return werk(deps.q);
  if (userId) return alsGebruiker(userId, (q) => werk(q as unknown as MqttDbUitvoerder));
  const pool = getPool('systeem');
  return werk((sql, params) => pool.query(sql, params) as unknown as Promise<{ rows: Array<Record<string, unknown>>; rowCount?: number | null }>);
};

async function upsertMqttApparaat(
  q: MqttDbUitvoerder,
  woningId: string,
  apparaat: {
    bronId: string;
    naam: string;
    soort: string;
    fabrikant: string;
    model: string;
    mogelijkheden: Mogelijkheid[];
    kritiek: boolean;
    nuIso: string;
  },
): Promise<string> {
  const bestaand = await q(
    `SELECT id::text AS id FROM app.huis_apparaten
      WHERE woning_id = $1::uuid AND integratie_id IS NULL AND bron_id = $2
      LIMIT 1`,
    [woningId, apparaat.bronId],
  );
  if (bestaand.rows[0]?.id) {
    const id = String(bestaand.rows[0].id);
    await q(
      `UPDATE app.huis_apparaten
          SET naam = $2, soort = $3, fabrikant = $4, model = $5,
              mogelijkheden = $6::jsonb, kritiek = $7, online = true,
              laatst_gezien = $8::timestamptz, updated_at = now()
        WHERE id = $1::uuid`,
      [
        id,
        apparaat.naam.slice(0, 120),
        apparaat.soort,
        apparaat.fabrikant.slice(0, 80),
        apparaat.model.slice(0, 80),
        JSON.stringify(apparaat.mogelijkheden),
        apparaat.kritiek,
        apparaat.nuIso,
      ],
    );
    return id;
  }
  const ingevoegd = await q(
    `INSERT INTO app.huis_apparaten
       (woning_id, integratie_id, bron_id, naam, soort, fabrikant, model, mogelijkheden, kritiek, online, laatst_gezien)
     VALUES ($1::uuid, NULL, $2, $3, $4, $5, $6, $7::jsonb, $8, true, $9::timestamptz)
     RETURNING id::text AS id`,
    [
      woningId,
      apparaat.bronId,
      apparaat.naam.slice(0, 120),
      apparaat.soort,
      apparaat.fabrikant.slice(0, 80),
      apparaat.model.slice(0, 80),
      JSON.stringify(apparaat.mogelijkheden),
      apparaat.kritiek,
      apparaat.nuIso,
    ],
  );
  return String(ingevoegd.rows[0]?.id || '');
}

async function slaGemetenToestandOp(
  q: MqttDbUitvoerder,
  woningId: string,
  apparaatId: string,
  kenmerk: string,
  waarde: unknown,
  eenheid: string,
  waargenomenIso: string,
): Promise<void> {
  await q(
    `INSERT INTO app.huis_toestanden
       (apparaat_id, woning_id, kenmerk, waarde, eenheid, waargenomen_op, ontvangen_op, kwaliteit, versie)
     VALUES ($1::uuid, $2::uuid, $3, $4::jsonb, $5, $6::timestamptz, now(), 'gemeten', 1)
     ON CONFLICT (apparaat_id, kenmerk) DO UPDATE
       SET waarde = EXCLUDED.waarde,
           eenheid = COALESCE(NULLIF(EXCLUDED.eenheid, ''), app.huis_toestanden.eenheid),
           waargenomen_op = EXCLUDED.waargenomen_op,
           ontvangen_op = now(),
           kwaliteit = 'gemeten',
           versie = app.huis_toestanden.versie + 1`,
    [apparaatId, woningId, kenmerk, JSON.stringify(waarde), eenheid, waargenomenIso],
  );
}

/** Slaat één MQTT/Zigbee2MQTT-topic-binding op in `app.huis_mqtt_koppelingen` (RLS-veilig via `huis_is_lid`). */
export async function registreerMqttKoppeling(
  userId: string,
  woningId: string,
  invoer: {
    protocol: MqttProtocol;
    topic: string;
    apparaatId?: string | null;
    eigenschap: string;
    eenheid?: string;
    metadata?: Record<string, unknown>;
    actief?: boolean;
  },
  deps: MqttBrugDeps = {},
): Promise<MqttKoppeling> {
  if (!UUID_RE.test(woningId)) throw new Error('WONING_ONGELDIG');
  const protocol: MqttProtocol = invoer.protocol === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'mqtt';
  const topic = String(invoer.topic || '').trim();
  if (!topic || topic.length > 256 || /[\0+#]/.test(topic)) throw new Error('MQTT_TOPIC_ONGELDIG');
  const eigenschap = String(invoer.eigenschap || '').trim().slice(0, 80);
  if (!eigenschap) throw new Error('MQTT_EIGENSCHAP_VEREIST');
  const apparaatId = invoer.apparaatId && UUID_RE.test(invoer.apparaatId) ? invoer.apparaatId : null;
  const eenheid = String(invoer.eenheid || '').trim().slice(0, 24);
  const actief = invoer.actief !== false;
  const metadata = invoer.metadata && typeof invoer.metadata === 'object' ? invoer.metadata : {};

  return voerQueryUit(
    deps,
    async (q) => {
      const { rows } = await q(
        `INSERT INTO app.huis_mqtt_koppelingen
           (woning_id, protocol, topic, apparaat_id, eigenschap, eenheid, metadata, actief, bijgewerkt_op)
         VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6, $7::jsonb, $8, now())
         ON CONFLICT (woning_id, protocol, topic, eigenschap) DO UPDATE
           SET apparaat_id = COALESCE(EXCLUDED.apparaat_id, app.huis_mqtt_koppelingen.apparaat_id),
               eenheid = EXCLUDED.eenheid,
               metadata = EXCLUDED.metadata,
               actief = EXCLUDED.actief,
               bijgewerkt_op = now()
         RETURNING *`,
        [woningId, protocol, topic, apparaatId, eigenschap, eenheid, JSON.stringify(metadata), actief],
      );
      return koppelingUitRij(rows[0]);
    },
    userId,
  );
}

export async function lijstMqttKoppelingen(
  userId: string,
  woningId: string,
  deps: MqttBrugDeps = {},
): Promise<MqttKoppeling[]> {
  if (!UUID_RE.test(woningId)) throw new Error('WONING_ONGELDIG');
  return voerQueryUit(
    deps,
    async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.huis_mqtt_koppelingen WHERE woning_id = $1::uuid ORDER BY protocol, topic, eigenschap`,
        [woningId],
      );
      return rows.map(koppelingUitRij);
    },
    userId,
  );
}

/** Verwerkt een Zigbee2MQTT `bridge/devices`-lijst en legt apparaten + topic-koppelingen vast. */
export async function verwerkZigbee2MqttApparaten(
  woningId: string,
  apparaten: Zigbee2MqttApparaatDefinitie[],
  deps: MqttBrugDeps = {},
  userId?: string,
): Promise<{ verwerkt: number; kritiekeApparaten: number; apparaatIds: string[] }> {
  if (!UUID_RE.test(woningId)) throw new Error('WONING_ONGELDIG');
  const nuIso = (deps.nu ? deps.nu() : new Date()).toISOString();
  const lijst = apparaten.slice(0, MAX_DEVICES_BATCH);

  return voerQueryUit(
    deps,
    async (q) => {
      let verwerkt = 0;
      let kritiekeApparaten = 0;
      const apparaatIds: string[] = [];

      for (const dev of lijst) {
        if (!dev || typeof dev !== 'object') continue;
        if (dev.type === 'Coordinator') continue;
        const friendly = String(dev.friendly_name || dev.ieee_address || '').trim();
        if (!friendly) continue;
        const bronId = `z2m:${String(dev.ieee_address || friendly).trim()}`;
        const exposes = Array.isArray(dev.definition?.exposes) ? dev.definition!.exposes! : [];
        const vertaald = vertaalZigbee2MqttExposes(exposes);
        const apparaatId = await upsertMqttApparaat(q, woningId, {
          bronId,
          naam: friendly,
          soort: vertaald.soort,
          fabrikant: String(dev.definition?.vendor || 'Zigbee2MQTT'),
          model: String(dev.definition?.model || ''),
          mogelijkheden: vertaald.mogelijkheden,
          kritiek: vertaald.kritiek,
          nuIso,
        });
        if (!apparaatId) continue;
        apparaatIds.push(apparaatId);
        verwerkt += 1;
        if (vertaald.kritiek) kritiekeApparaten += 1;

        const topic = `zigbee2mqtt/${friendly}`;
        for (const eig of vertaald.eigenschappen) {
          await q(
            `INSERT INTO app.huis_mqtt_koppelingen
               (woning_id, protocol, topic, apparaat_id, eigenschap, eenheid, metadata, actief, bijgewerkt_op)
             VALUES ($1::uuid, 'zigbee2mqtt', $2, $3::uuid, $4, $5, $6::jsonb, true, now())
             ON CONFLICT (woning_id, protocol, topic, eigenschap) DO UPDATE
               SET apparaat_id = EXCLUDED.apparaat_id,
                   eenheid = EXCLUDED.eenheid,
                   metadata = EXCLUDED.metadata,
                   actief = true,
                   bijgewerkt_op = now()`,
            [
              woningId,
              topic,
              apparaatId,
              eig.eigenschap,
              eig.eenheid,
              JSON.stringify({ kenmerk: eig.kenmerk, ieee: dev.ieee_address || '' }),
            ],
          );
        }
      }
      return { verwerkt, kritiekeApparaten, apparaatIds };
    },
    userId,
  );
}

/** Verwerkt één binnengekomen MQTT- of Zigbee2MQTT-bericht en schrijft waarnemingen met `kwaliteit = 'gemeten'`. */
export async function verwerkMqttBericht(
  woningId: string,
  bericht: {
    protocol: MqttProtocol;
    topic: string;
    payload: string | Buffer | Record<string, unknown> | unknown[];
    waargenomenOp?: string;
  },
  deps: MqttBrugDeps = {},
  userId?: string,
): Promise<{ bijgewerkteToestanden: number; apparaten: string[] }> {
  if (!UUID_RE.test(woningId)) throw new Error('WONING_ONGELDIG');
  const protocol: MqttProtocol = bericht.protocol === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'mqtt';
  const { topic, object } = ontleedMqttTopicEnPayload(bericht.topic, bericht.payload);

  if (protocol === 'zigbee2mqtt' && topic === 'zigbee2mqtt/bridge/devices' && Array.isArray(object._lijst)) {
    const res = await verwerkZigbee2MqttApparaten(
      woningId,
      object._lijst as Zigbee2MqttApparaatDefinitie[],
      deps,
      userId,
    );
    return { bijgewerkteToestanden: 0, apparaten: res.apparaatIds };
  }

  const nuIso = bericht.waargenomenOp && !Number.isNaN(Date.parse(bericht.waargenomenOp))
    ? new Date(bericht.waargenomenOp).toISOString()
    : (deps.nu ? deps.nu() : new Date()).toISOString();

  return voerQueryUit(
    deps,
    async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.huis_mqtt_koppelingen
          WHERE woning_id = $1::uuid AND protocol = $2 AND topic = $3 AND actief = true`,
        [woningId, protocol, topic],
      );
      const koppelingen = rows.map(koppelingUitRij);
      const geupdateApparaten = new Set<string>();
      let bijgewerkteToestanden = 0;

      for (const k of koppelingen) {
        if (!k.apparaatId) continue;
        const ruweWaarde = Object.prototype.hasOwnProperty.call(object, k.eigenschap)
          ? object[k.eigenschap]
          : Object.prototype.hasOwnProperty.call(object, 'value') && koppelingen.length === 1
            ? object.value
            : undefined;
        if (ruweWaarde === undefined) continue;

        const map = EIGENSCHAP_NAAR_MOGELIJKHEID[k.eigenschap.toLowerCase()];
        const kenmerk = String(k.metadata.kenmerk || map?.kenmerk || k.eigenschap).slice(0, 64);
        const eenheid = k.eenheid || map?.eenheid || '';
        const genormaliseerd = vertaalMqttWaardeVoorKenmerk(kenmerk, ruweWaarde);

        await q(
          `UPDATE app.huis_apparaten SET online = true, laatst_gezien = $2::timestamptz, updated_at = now()
            WHERE id = $1::uuid AND woning_id = $3::uuid`,
          [k.apparaatId, nuIso, woningId],
        );
        await slaGemetenToestandOp(q, woningId, k.apparaatId, kenmerk, genormaliseerd, eenheid, nuIso);
        geupdateApparaten.add(k.apparaatId);
        bijgewerkteToestanden += 1;
      }

      return { bijgewerkteToestanden, apparaten: [...geupdateApparaten] };
    },
    userId,
  );
}

// ---------------------------------------------------------------- routes achter huis-levende-regels-v1
type SessionOk = { user: { id: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
const DIENSTEN = ['huis', 'hub'] as const;

export function huisMqttBrugRoutes(
  requireSession: RequireSession,
  deps: MqttBrugDeps = {},
): Record<string, RouterMiddleware[]> {
  const poort = (
    schrijf: boolean,
    run: (auth: SessionOk, b: Record<string, unknown>) => Promise<ReturnType<typeof json>>,
  ): RouterMiddleware[] => [
    (async (raw: unknown) => {
      const ctx = raw as Ctx;
      const auth = await requireSession(ctx.event, ctx.body);
      if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
      if (!(DIENSTEN as readonly string[]).includes(auth.service)) return error('OWNER_HUIS_SESSION_REQUIRED', 403);
      if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
      const aan = deps.vlagAan
        ? await deps.vlagAan(auth.user.id).catch(() => false)
        : await cloudVlagAan(HUIS_LEVENDE_REGELS_VLAG, auth.user.id).catch(() => false);
      if (!aan) return error('HUIS_LEVENDE_REGELS_UIT', 404);
      if (schrijf) {
        const geweigerd = denyMutation(auth.user, 'workspace.write');
        if (geweigerd) return geweigerd;
      }
      const b = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
      try {
        return await run(auth, b);
      } catch (e) {
        const code = String((e as Error)?.message || '');
        if (/^[A-Z][A-Z0-9_]{2,45}$/.test(code)) return error(code, 400);
        return error('HUIS_MQTT_FOUT', 500);
      }
    }) as unknown as RouterMiddleware,
  ];

  return {
    'POST /api/owner/huis/vnext/mqtt/koppelingen': poort(false, async (auth, b) => {
      const woningId = String(b.woningId || '');
      if (b.actie === 'opslaan') {
        const geweigerd = denyMutation(auth.user, 'workspace.write');
        if (geweigerd) return geweigerd;
        const koppeling = await registreerMqttKoppeling(
          auth.user.id,
          woningId,
          {
            protocol: b.protocol === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'mqtt',
            topic: String(b.topic || ''),
            apparaatId: typeof b.apparaatId === 'string' ? b.apparaatId : null,
            eigenschap: String(b.eigenschap || ''),
            eenheid: typeof b.eenheid === 'string' ? b.eenheid : '',
            actief: b.actief !== false,
          },
          deps,
        );
        return json({ ok: true, koppeling });
      }
      const koppelingen = await lijstMqttKoppelingen(auth.user.id, woningId, deps);
      return json({ ok: true, koppelingen });
    }),
    'POST /api/owner/huis/vnext/mqtt/verwerken': poort(true, async (auth, b) => {
      const woningId = String(b.woningId || '');
      const protocol: MqttProtocol = b.protocol === 'zigbee2mqtt' ? 'zigbee2mqtt' : 'mqtt';
      const topic = String(b.topic || '');
      const payload = (b.payload ?? {}) as string | Record<string, unknown> | unknown[];
      const res = await verwerkMqttBericht(woningId, { protocol, topic, payload }, deps, auth.user.id);
      return json({ ok: true, ...res });
    }),
  };
}
