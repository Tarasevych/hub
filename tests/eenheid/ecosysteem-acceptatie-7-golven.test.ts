/**
 * Zwarte-doos cross-golf acceptatie- en veiligheidsgrenzentest voor alle 7 golven:
 *   - Golf 0: HYGIENE-001 (geporteerde veiligheidsmodules, mail-acties)
 *   - Golf 1: KERN-GRAF-001 (mr:// URI-graaf, 13 DEELBARE_DIENSTEN, inLade cross-space 'gedeeld' vanuit 'technisch' tab, 0362 FORCE RLS)
 *   - Golf 2: TAKEN-FED-001 (8-bronnen takenfederatie, NAHADUVANNYA.md round-trip, 409 conflict, geheimweigering, 0363 FORCE RLS)
 *   - Golf 3: VERRIJK-001 (fail-closed 207 SLEUTELKLUIS_GESLOTEN pijplijn, integraties-catalogus/register pariteit, KRITIEKE_SOORTEN hard-blokkade, 0364 FORCE RLS)
 *   - Golf 4: ZOEK-KENNIS-001 (zero-knowledge DEK-grens in echte Sleutelkluis + RAM-sessie-index + 0 schijfsporen + maskeerGeheimen, 0365 pgvector/FORCE RLS)
 *   - Golf 5: TOEGANG-BUS-001 (/api/v1 onvoorwaardelijke 403 verboden scopes, PAT 'prive'-pinning, app.api_idempotentie 409, OAuth/bus/webhooks, 0366 FORCE RLS)
 *   - Golf 6: KLIMOP-ECO-001 (werkstromen noodstop, diepte >= 5 & keten_id lusblokkade WERKSTROOM_LUS_GEWEIGERD, passieve klimopOverzicht-pariteit, 0367 FORCE RLS)
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checker } from './hulp/nep-google';
import { nepGeheim } from './hulp/nep-geheim';
import { MELDINGEN } from '../../shared/meldingen-catalogus';
import { SLEUTELKAART } from '../../shared/sleutelkaart';

import {
  ECOSYSTEEM_RELATIES,
  bouwMrUri,
  isMrUri,
  mrUriNaarRoute,
  parseMrUri,
} from '../../shared/ecosysteem-uri';
import {
  DEELBARE_DIENSTEN,
  DIENST_NAAM,
} from '../../shared/ruimte-scheiding';
import {
  ALLE_TAAK_BRONNEN,
  TAAK_BRON_MOGELIJKHEDEN,
  berekenTaakConflictHash,
  type GefedereerdeTaak,
} from '../../shared/taken-federatie-model';
import { INTEGRATIES, integratie } from '../../shared/integraties-catalogus';
import { registerVan } from '../../shared/integraties-register';
import { KRITIEKE_SOORTEN } from '../../shared/huis-model';
import {
  API_PAT_FORBIDDEN_SCOPES,
  API_PAT_V2_READ_SCOPES,
  API_PAT_V2_WRITE_SCOPES,
} from '../../backend/api-platform-contract';
import {
  API_PAT_ALL_ISSUABLE_SCOPES,
  normalizeScopes,
} from '../../backend/api-platform-tokens';
import {
  createApiV1SchrijfRoutes,
  pgIdempotentieStore,
  verwerkMetIdempotentie,
} from '../../backend/api-v1-schrijven';
import {
  ecosysteemKoppelingenRoutes,
  inLade,
  lijstEcosysteemKoppelingen,
  zetEcosysteemKoppelingenVlagVoorTest,
} from '../../backend/ecosysteem-koppelingen';
import {
  dienstZetten,
  gegevensLade,
  keuzeZetten,
} from '../../backend/ruimte-scheiding';
import { tabHash } from '../../backend/tech-profiel';
import {
  takenFederatieRoutes,
  zetTakenFederatieDepsVoorTest,
  zetTakenFederatieVlagVoorTest,
} from '../../backend/taken-federatie';
import {
  leesNahaduvannyaBestand,
  schrijfNahaduvannyaMetMutatie,
  serializeNahaduvannyaMd,
  sha256Tekst,
} from '../../scripts/nahaduvannya-sync.mjs';
import {
  voerMailRegelsPijplijnUit,
  type MailPijplijnAdapters,
  type PijplijnLedgerRij,
} from '../../backend/mail-regels-pijplijn';
import {
  AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK,
  KRITIEK_GEWEIGERD_CODE,
  evalueerEnVoerRegelUit,
  type RegelApparaatInfo,
  type RegelSceneStap,
} from '../../backend/huis-regels-uitvoerder';
import {
  geheugenLeeg,
  inschakelen,
  kluisStand,
  sleutelIsOpen,
  sleutelOpen,
  sleutelOpenen,
  sleutelVergrendelen,
  sleutelVergrendelenVoorGebruiker,
  standCacheLeeg,
} from '../../backend/sleutelkluis';
import { schrijfKlantopdracht } from '../../backend/klantrelatiebeheer-opslag';
import {
  bouwSessieIndex,
  heeftSessieIndex,
  sessieIndexGrootte,
  verwijderSessieIndexVoorGebruiker,
  wisAlleSessieIndexen,
  zoekSessieIndex,
} from '../../backend/zoek-sleutelkluis-index';
import {
  fusieHybrideTreffers,
  indexeer,
} from '../../backend/zoek-index';
import {
  lokaleHashTfidfEmbedding,
  semantischeBurenInLaden,
  slaVectorOp,
} from '../../backend/zoek/vectoren';
import {
  geheugenKnoopObject,
  klantObject,
  notitieObject,
} from '../../backend/zoek/adapters';
import { publiceerGebeurtenis } from '../../backend/ecosysteem-gebeurtenissen';
import {
  bewaarWerkstroom,
  ecosysteemWerkstromenRoutes,
  lijstWerkstroomRuns,
  lijstWerkstromen,
  verwerkWerkstroomGebeurtenis,
  verwerkWerkstromenCronBatch,
  zetEcosysteemWerkstromenVlagVoorTest,
} from '../../backend/ecosysteem-werkstromen';
import {
  WERKSTROOM_LUS_GEWEIGERD_CODE,
  WERKSTROOM_NOODSTOP_ACTIEF_CODE,
} from '../../shared/werkstromen-model';
import {
  klimopEcosysteemPassievePariteit,
  klimopOverzicht,
} from '../../backend/klimop-platform-brug';
import { KLIMOP_ECOSYSTEEM_ENTITEITEN } from '../../shared/klimop-overzicht-model';
import { appRolActief, closePool, getPool } from '../../server/platform/pg';

const ALLE_12_VLAGGEN = [
  'ecosysteem-koppelingen-v1',
  'taken-federatie-v1',
  'crm-ecosysteem-dossier-v1',
  'cloud-adapters-boom-v1',
  'huis-levende-regels-v1',
  'github-afstemming-stroom-v1',
  'zoek-alle-diensten-v1',
  'zoek-semantisch-hybride-v1',
  'mcp-v2-volledig-ecosysteem-v1',
  'mcp-klant-oauth-v1',
  'api-v1-schrijf-en-webhooks-v1',
  'ecosysteem-werkstromen-v1',
] as const;

const ALLE_10_TABELLEN = [
  'ecosysteem_koppelingen',
  'taken_federatie_spiegel',
  'huis_mqtt_koppelingen',
  'zoek_vectoren',
  'ecosysteem_gebeurtenissen',
  'api_webhooks',
  'mcp_klant_oauth_sessies',
  'api_idempotentie',
  'ai_automatisering_stromen',
  'ai_automatisering_runs',
] as const;

const VERBODEN_PAT_SCOPES = ['site.deploy', 'source.write', 'vault.write', 'device.command'] as const;

async function roepRoute(
  routes: Record<string, unknown[]>,
  sleutel: string,
  body: Record<string, unknown>,
  extra: { headers?: Record<string, string>; query?: Record<string, string> } = {},
) {
  const stack = routes[sleutel];
  assert.ok(stack && stack.length > 0, `Ontbrekende route: ${sleutel}`);
  const fn = stack[0] as (ctx: unknown) => Promise<{ statusCode?: number; status?: number; body?: string; data?: Record<string, unknown> }>;
  const res = await fn({
    event: { headers: extra.headers ?? {}, path: sleutel.split(' ')[1], httpMethod: sleutel.split(' ')[0] },
    query: extra.query ?? {},
    params: {},
    body,
  });
  const status = res.statusCode ?? res.status ?? 200;
  let data: Record<string, unknown> = res.data ?? {};
  if (!res.data && typeof res.body === 'string' && res.body.trim().startsWith('{')) {
    data = JSON.parse(res.body) as Record<string, unknown>;
  }
  return { status, data, rawBody: res.body ?? '' };
}

function maakVoorbeeldTaak(bron: (typeof ALLE_TAAK_BRONNEN)[number], externId: string): GefedereerdeTaak {
  return {
    sleutel: `${bron}:${externId}`,
    uri: `mr://prive/${TAAK_BRON_MOGELIJKHEDEN[bron].standaardDienst}/taak/${externId}`,
    bron,
    externId,
    ruimte: 'prive',
    titel: `Acceptatietaak ${bron}`,
    beschrijving: `Omschrijving ${bron}`,
    status: 'open',
    bronStatus: 'open',
    prioriteit: 'normaal',
    vervalOp: null,
    bijgewerktOp: '2026-12-07T01:00:00.000Z',
    inhoudHash: berekenTaakConflictHash({ bron, externId, titel: `Acceptatietaak ${bron}`, status: 'open' }),
    alleenLezen: false,
    bronRoute: '/taken',
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('ecosysteem-acceptatie-7-golven');

  const heeftDb = Boolean(process.env.DATABASE_URL);
  if (!heeftDb) {
    console.warn('[acceptatie] DATABASE_URL ontbreekt; PG18-tests worden overgeslagen.');
  }

  const u1 = `acc7-u1-${randomBytes(4).toString('hex')}`;
  const u2 = `acc7-u2-${randomBytes(4).toString('hex')}`;
  const woning1 = randomUUID();
  const woning2 = randomUUID();
  const tabContext = randomBytes(24).toString('hex');

  try {
    // =========================================================================
    // 1. PostgreSQL 18.6: Migraties 0362–0367, 12 vlaggen, FORCE RLS & rollen
    // =========================================================================
    if (heeftDb) {
      const sysPool = getPool('systeem');
      const appPool = getPool('app');

      // 1A. Alle 12 nieuwe vlaggen bestaan in app.feature_flags met aan === false && standaard === false
      const vlagRijen = (await sysPool.query<{ sleutel: string; aan: boolean; standaard: boolean }>(
        `SELECT sleutel, aan, standaard
         FROM app.feature_flags
         WHERE sleutel = ANY($1::text[])`,
        [ALLE_12_VLAGGEN],
      )).rows;
      const vlagMap = new Map(vlagRijen.map((r) => [r.sleutel, r]));
      const alleVlaggenStandaardUit = ALLE_12_VLAGGEN.every((k) => {
        const r = vlagMap.get(k);
        return Boolean(r) && r!.aan === false && r!.standaard === false;
      });
      check(
        'PG18 VLAG-001: alle 12 nieuwe vlaggen (0362–0367) bestaan in app.feature_flags met aan=false en standaard=false',
        alleVlaggenStandaardUit,
        `gevonden=${vlagRijen.length}/12`,
      );

      // 1B. FORCE ROW LEVEL SECURITY + ENABLE ROW LEVEL SECURITY op alle 10 nieuwe app.* tabellen
      const rlsRijen = (await sysPool.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
        `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'app' AND c.relname = ANY($1::text[])`,
        [ALLE_10_TABELLEN],
      )).rows;
      const rlsMap = new Map(rlsRijen.map((r) => [r.relname, r]));
      const alleForceRls = ALLE_10_TABELLEN.every((t) => {
        const r = rlsMap.get(t);
        return Boolean(r?.relrowsecurity) && Boolean(r?.relforcerowsecurity);
      });
      check(
        'PG18 FORCE RLS: alle 10 app.* tabellen hebben relrowsecurity=true en relforcerowsecurity=true',
        alleForceRls,
        `tabellen=${rlsRijen.length}/10`,
      );

      // 1C. Role privileges: zowel mijnruimte_app als mijnruimte_system hebben SELECT/INSERT/UPDATE/DELETE, PUBLIC heeft geen rechten
      const privRijen = (await sysPool.query<{
        t: string;
        app_ok: boolean;
        sys_ok: boolean;
        pub_geen: boolean;
      }>(
        `SELECT t,
                (has_table_privilege('mijnruimte_app', 'app.' || t, 'SELECT')
                 AND has_table_privilege('mijnruimte_app', 'app.' || t, 'INSERT')
                 AND has_table_privilege('mijnruimte_app', 'app.' || t, 'UPDATE')
                 AND has_table_privilege('mijnruimte_app', 'app.' || t, 'DELETE')) AS app_ok,
                (has_table_privilege('mijnruimte_system', 'app.' || t, 'SELECT')
                 AND has_table_privilege('mijnruimte_system', 'app.' || t, 'INSERT')
                 AND has_table_privilege('mijnruimte_system', 'app.' || t, 'UPDATE')
                 AND has_table_privilege('mijnruimte_system', 'app.' || t, 'DELETE')) AS sys_ok,
                (NOT has_table_privilege('public', 'app.' || t, 'SELECT')
                 AND NOT has_table_privilege('public', 'app.' || t, 'INSERT')) AS pub_geen
         FROM unnest($1::text[]) AS t`,
        [ALLE_10_TABELLEN],
      )).rows;
      check(
        'PG18 rechten.sql: mijnruimte_app en mijnruimte_system bezitten volledige CRUD-rechten op alle 10 tabellen; PUBLIC ingetrokken',
        privRijen.length === 10 && privRijen.every((r) => r.app_ok && r.sys_ok && r.pub_geen),
        JSON.stringify(privRijen.filter((r) => !r.app_ok || !r.sys_ok || !r.pub_geen)),
      );

      // 1D. Gebruikers, woningen & proefrijen aanleggen via mijnruimte_system (BYPASSRLS)
      await sysPool.query(
        `INSERT INTO app.records (tbl, id, data) VALUES
           ('users', $1, $2::jsonb),
           ('users', $3, $4::jsonb)
         ON CONFLICT (tbl, id) DO NOTHING`,
        [
          u1,
          JSON.stringify({ email: `${u1}@example.invalid`, name: 'Acceptatie U1', status: 'approved', role: 'member' }),
          u2,
          JSON.stringify({ email: `${u2}@example.invalid`, name: 'Acceptatie U2', status: 'approved', role: 'member' }),
        ],
      );

      // Voorbereiden van testdata per rol/ruimte in alle 10 tabellen onder mijnruimte_system
      const stroomU1Prive = randomUUID();
      const stroomU1Tech = randomUUID();
      const stroomU2Prive = randomUUID();

      await sysPool.query(
        `INSERT INTO app.ecosysteem_koppelingen
           (user_id, ruimte, bron_uri, bron_dienst, bron_soort, bron_id, doel_uri, doel_dienst, doel_soort, doel_id, relatie, titel, idempotentie_sleutel)
         VALUES
           ($1, 'prive', 'mr://prive/notities/notitie/rls1', 'notities', 'notitie', 'rls1', 'mr://prive/bord/taak/rls1', 'bord', 'taak', 'rls1', 'gemaakt_uit', 'U1 Prive', 'rls-u1-p'),
           ($1, 'technisch', 'mr://technisch/notities/notitie/rls2', 'notities', 'notitie', 'rls2', 'mr://technisch/bord/taak/rls2', 'bord', 'taak', 'rls2', 'gemaakt_uit', 'U1 Tech', 'rls-u1-t'),
           ($2, 'prive', 'mr://prive/notities/notitie/rls3', 'notities', 'notitie', 'rls3', 'mr://prive/bord/taak/rls3', 'bord', 'taak', 'rls3', 'gemaakt_uit', 'U2 Prive', 'rls-u2-p')`,
        [u1, u2],
      );

      await sysPool.query(
        `INSERT INTO app.taken_federatie_spiegel (user_id, ruimte, bron, extern_id, titel, status, inhoud_hash)
         VALUES
           ($1, 'prive', 'nahaduvannya', 'nhd-u1-p', 'U1 Prive Taak', 'open', repeat('a', 64)),
           ($1, 'technisch', 'nahaduvannya', 'nhd-u1-t', 'U1 Tech Taak', 'open', repeat('b', 64)),
           ($2, 'prive', 'nahaduvannya', 'nhd-u2-p', 'U2 Prive Taak', 'open', repeat('c', 64))`,
        [u1, u2],
      );

      const zoU1P = (await sysPool.query<{ id: string }>(
        `INSERT INTO app.zoek_objecten (user_id, ruimte, bron, bron_id, soort, titel, tekst)
         VALUES ($1, 'prive', 'notities', 'zo-u1-p', 'notitie', 'U1 Prive Zoek', 'inhoud')
         RETURNING id::text AS id`,
        [u1],
      )).rows[0].id;
      const zoU1T = (await sysPool.query<{ id: string }>(
        `INSERT INTO app.zoek_objecten (user_id, ruimte, bron, bron_id, soort, titel, tekst)
         VALUES ($1, 'technisch', 'notities', 'zo-u1-t', 'notitie', 'U1 Tech Zoek', 'inhoud')
         RETURNING id::text AS id`,
        [u1],
      )).rows[0].id;
      const zoU2P = (await sysPool.query<{ id: string }>(
        `INSERT INTO app.zoek_objecten (user_id, ruimte, bron, bron_id, soort, titel, tekst)
         VALUES ($1, 'prive', 'notities', 'zo-u2-p', 'notitie', 'U2 Prive Zoek', 'inhoud')
         RETURNING id::text AS id`,
        [u2],
      )).rows[0].id;

      const nulVecLit = `[${Array.from({ length: 384 }, (_, i) => (i === 0 ? '1' : '0')).join(',')}]`;
      await sysPool.query(
        `INSERT INTO app.zoek_vectoren (zoek_object_id, user_id, ruimte, embedding_v1, model)
         VALUES
           ($1::bigint, $4, 'prive', $7::vector, 'test-v1'),
           ($2::bigint, $4, 'technisch', $7::vector, 'test-v1'),
           ($3::bigint, $5, 'prive', $7::vector, 'test-v1')`,
        [zoU1P, zoU1T, zoU2P, u1, u2, 'test', nulVecLit],
      ).catch(async () => {
        const realArr = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
        await sysPool.query(
          `INSERT INTO app.zoek_vectoren (zoek_object_id, user_id, ruimte, embedding_v1, model)
           VALUES
             ($1::bigint, $4, 'prive', $6::real[], 'test-v1'),
             ($2::bigint, $4, 'technisch', $6::real[], 'test-v1'),
             ($3::bigint, $5, 'prive', $6::real[], 'test-v1')`,
          [zoU1P, zoU1T, zoU2P, u1, u2, realArr],
        );
      });

      await sysPool.query(
        `INSERT INTO app.ecosysteem_gebeurtenissen (user_id, ruimte, gebeurtenis_soort, bron_dienst)
         VALUES ($1, 'prive', 'acc.test', 'hub'), ($1, 'technisch', 'acc.test', 'hub'), ($2, 'prive', 'acc.test', 'hub')`,
        [u1, u2],
      );
      await sysPool.query(
        `INSERT INTO app.api_webhooks (user_id, ruimte, richting, naam, doel_url, geheim_envelop)
         VALUES
           ($1, 'prive', 'uit', 'WH U1 P', 'https://hooks.example.com/1', 'env1'),
           ($1, 'technisch', 'uit', 'WH U1 T', 'https://hooks.example.com/2', 'env2'),
           ($2, 'prive', 'uit', 'WH U2 P', 'https://hooks.example.com/3', 'env3')`,
        [u1, u2],
      );
      await sysPool.query(
        `INSERT INTO app.mcp_klant_oauth_sessies (state, user_id, ruimte, code_verifier_envelop, code_challenge, client_id, redirect_uri, verloopt_op)
         VALUES
           ($1, $4, 'prive', 'env1', 'ch1', 'cid', 'https://mcp.tarasevych.com/cb', now() + interval '5 minutes'),
           ($2, $4, 'technisch', 'env2', 'ch2', 'cid', 'https://mcp.tarasevych.com/cb', now() + interval '5 minutes'),
           ($3, $5, 'prive', 'env3', 'ch3', 'cid', 'https://mcp.tarasevych.com/cb', now() + interval '5 minutes')`,
        [`st-${u1}-p`, `st-${u1}-t`, `st-${u2}-p`, u1, u2],
      );
      await sysPool.query(
        `INSERT INTO app.api_idempotentie (idempotency_key, user_id, ruimte, route, request_sha256, status_code, response_json, verloopt_op)
         VALUES
           ('idem-1', $1, 'prive', 'POST /api/v1/notes', repeat('1', 64), 201, '{}'::jsonb, now() + interval '1 hour'),
           ('idem-1', $1, 'technisch', 'POST /api/v1/notes', repeat('2', 64), 201, '{}'::jsonb, now() + interval '1 hour'),
           ('idem-1', $2, 'prive', 'POST /api/v1/notes', repeat('3', 64), 201, '{}'::jsonb, now() + interval '1 hour')`,
        [u1, u2],
      );
      await sysPool.query(
        `INSERT INTO app.ai_automatisering_stromen (id, user_id, ruimte, slug, titel, agent_slug, stappen)
         VALUES
           ($1::uuid, $4, 'prive', 'acc-rls-p', 'U1 P', 'claude', '[]'::jsonb),
           ($2::uuid, $4, 'technisch', 'acc-rls-t', 'U1 T', 'claude', '[]'::jsonb),
           ($3::uuid, $5, 'prive', 'acc-rls-u2', 'U2 P', 'claude', '[]'::jsonb)`,
        [stroomU1Prive, stroomU1Tech, stroomU2Prive, u1, u2],
      );
      await sysPool.query(
        `INSERT INTO app.ai_automatisering_runs (stroom_id, user_id, ruimte, agent_slug, status)
         VALUES
           ($1::uuid, $4, 'prive', 'claude', 'geslaagd'),
           ($2::uuid, $4, 'technisch', 'claude', 'geslaagd'),
           ($3::uuid, $5, 'prive', 'claude', 'geslaagd')`,
        [stroomU1Prive, stroomU1Tech, stroomU2Prive, u1, u2],
      );

      // Woningen voor app.huis_mqtt_koppelingen
      await sysPool.query(
        `INSERT INTO app.huis_woningen (id, user_id, naam) VALUES ($1::uuid, $2, 'Woning U1'), ($3::uuid, $4, 'Woning U2')`,
        [woning1, u1, woning2, u2],
      );
      await sysPool.query(
        `INSERT INTO app.huis_leden (woning_id, user_id, rol) VALUES ($1::uuid, $2, 'eigenaar'), ($3::uuid, $4, 'eigenaar')`,
        [woning1, u1, woning2, u2],
      );
      await sysPool.query(
        `INSERT INTO app.huis_mqtt_koppelingen (woning_id, protocol, topic, eigenschap)
         VALUES ($1::uuid, 'mqtt', 'huis/u1/temp', 'temperatuur'), ($2::uuid, 'mqtt', 'huis/u2/temp', 'temperatuur')`,
        [woning1, woning2],
      );

      // 1E. Verifieer strikte isolatie + fail-closed onder SET ROLE mijnruimte_app
      assert.equal(appRolActief(), true, 'DATABASE_URL_APP moet actief zijn in testdb');
      const ruimteTabellen = [
        'ecosysteem_koppelingen',
        'taken_federatie_spiegel',
        'zoek_vectoren',
        'ecosysteem_gebeurtenissen',
        'api_webhooks',
        'mcp_klant_oauth_sessies',
        'api_idempotentie',
        'ai_automatisering_stromen',
        'ai_automatisering_runs',
      ] as const;

      const appClient = await appPool.connect();
      try {
        // (i) Fail-closed wanneer app.ruimte leeg ('') is
        await appClient.query('BEGIN');
        await appClient.query('SET LOCAL ROLE mijnruimte_app');
        const rolCheck = (await appClient.query<{ r: string }>('SELECT current_user::text AS r')).rows[0]?.r;
        await appClient.query("SELECT set_config('app.user_id', $1, true)", [u1]);
        await appClient.query("SELECT set_config('app.ruimte', '', true)");

        let failClosedZeroRows = rolCheck === 'mijnruimte_app';
        for (const t of ruimteTabellen) {
          const n = (await appClient.query(`SELECT count(*)::int AS c FROM app.${t}`)).rows[0]?.c;
          if (n !== 0) failClosedZeroRows = false;
        }
        let failClosedInsertBlocked = false;
        try {
          await appClient.query(
            `INSERT INTO app.taken_federatie_spiegel (user_id, ruimte, bron, extern_id, titel, status, inhoud_hash)
             VALUES ($1, 'prive', 'bord', 'fc-1', 'mag niet', 'open', repeat('f', 64))`,
            [u1],
          );
        } catch (err) {
          failClosedInsertBlocked = (err as { code?: string }).code === '42501';
        }
        await appClient.query('ROLLBACK');
        check(
          'PG18 fail-closed: onder SET ROLE mijnruimte_app met lege app.ruimte=="" ziet SELECT 0 rijen op alle 9 (user_id,ruimte)-tabellen en weigert INSERT (42501)',
          failClosedZeroRows && failClosedInsertBlocked,
        );

        // (ii) Kruis-gebruiker (u1 vs u2) & kruis-ruimte (prive vs technisch) isolatie
        await appClient.query('BEGIN');
        await appClient.query('SET LOCAL ROLE mijnruimte_app');
        await appClient.query("SELECT set_config('app.user_id', $1, true)", [u1]);
        await appClient.query("SELECT set_config('app.ruimte', 'prive', true)");

        let alleenU1PriveZichtbaar = true;
        for (const t of ruimteTabellen) {
          const rijen = (await appClient.query<{ user_id: string; ruimte: string }>(
            `SELECT user_id, ruimte FROM app.${t}`,
          )).rows;
          if (rijen.length !== 1 || rijen[0].user_id !== u1 || rijen[0].ruimte !== 'prive') {
            alleenU1PriveZichtbaar = false;
          }
        }
        // Poging tot cross-ruimte INSERT (technisch vanuit prive) en cross-user INSERT (u2 vanuit u1)
        let crossRuimteGeweigerd = false;
        try {
          await appClient.query('SAVEPOINT sp_r');
          await appClient.query(
            `INSERT INTO app.taken_federatie_spiegel (user_id, ruimte, bron, extern_id, titel, status, inhoud_hash)
             VALUES ($1, 'technisch', 'bord', 'cr-1', 'verboden', 'open', repeat('d', 64))`,
            [u1],
          );
          await appClient.query('RELEASE SAVEPOINT sp_r');
        } catch (err) {
          await appClient.query('ROLLBACK TO SAVEPOINT sp_r');
          crossRuimteGeweigerd = (err as { code?: string }).code === '42501';
        }
        let crossUserGeweigerd = false;
        try {
          await appClient.query('SAVEPOINT sp_u');
          await appClient.query(
            `INSERT INTO app.taken_federatie_spiegel (user_id, ruimte, bron, extern_id, titel, status, inhoud_hash)
             VALUES ($1, 'prive', 'bord', 'cu-1', 'verboden', 'open', repeat('e', 64))`,
            [u2],
          );
          await appClient.query('RELEASE SAVEPOINT sp_u');
        } catch (err) {
          await appClient.query('ROLLBACK TO SAVEPOINT sp_u');
          crossUserGeweigerd = (err as { code?: string }).code === '42501';
        }
        // Huis MQTT koppelingen isolatie via app.huis_is_lid(woning_id)
        const mqttRijen = (await appClient.query<{ woning_id: string }>(
          `SELECT woning_id::text AS woning_id FROM app.huis_mqtt_koppelingen`,
        )).rows;
        let mqttCrossGeweigerd = false;
        try {
          await appClient.query('SAVEPOINT sp_m');
          await appClient.query(
            `INSERT INTO app.huis_mqtt_koppelingen (woning_id, protocol, topic, eigenschap)
             VALUES ($1::uuid, 'mqtt', 'huis/u2/evil', 'slot')`,
            [woning2],
          );
          await appClient.query('RELEASE SAVEPOINT sp_m');
        } catch (err) {
          await appClient.query('ROLLBACK TO SAVEPOINT sp_m');
          mqttCrossGeweigerd = (err as { code?: string }).code === '42501';
        }
        await appClient.query('COMMIT');
        check(
          'PG18 RLS-isolatie: mijnruimte_app (u1, prive) isoleert strikt kruis-gebruiker (u1 vs u2), kruis-ruimte (prive vs technisch) en huis_is_lid',
          alleenU1PriveZichtbaar
            && crossRuimteGeweigerd
            && crossUserGeweigerd
            && mqttRijen.length === 1
            && mqttRijen[0].woning_id === woning1
            && mqttCrossGeweigerd,
        );
      } finally {
        appClient.release();
      }

      // 1F. mijnruimte_system kan CRUD over gebruikers/ruimtes uitvoeren (BYPASSRLS)
      const sysAantal = (await sysPool.query<{ c: number }>(
        `SELECT count(*)::int AS c FROM app.taken_federatie_spiegel WHERE user_id = ANY($1::text[])`,
        [[u1, u2]],
      )).rows[0]?.c;
      const sysUpd = await sysPool.query(
        `UPDATE app.taken_federatie_spiegel SET titel = 'Sys Bijgewerkt' WHERE user_id = $1 AND ruimte = 'technisch'`,
        [u1],
      );
      check(
        'PG18 mijnruimte_system: systeemrol leest en wijzigt over gebruikers en ruimtes heen',
        sysAantal === 3 && (sysUpd.rowCount ?? 0) === 1,
      );
    }

    // =========================================================================
    // 2. Golf 1 (KERN-GRAF-001): mr:// URI + 13 diensten + inLade cross-space 'gedeeld' vanuit 'technisch' tab
    // =========================================================================
    const uri1 = bouwMrUri({ ruimte: 'prive', dienst: 'notities', soort: 'notitie', id: 'n-accept-1' });
    const parsed1 = parseMrUri(uri1);
    check(
      'KERN-GRAF-001: 13 DEELBARE_DIENSTEN (uk+nl), geldige mr:// URI round-trip en weigering traversal/PII/geheim',
      DEELBARE_DIENSTEN.length === 13
        && DEELBARE_DIENSTEN.every((d) => Boolean(DIENST_NAAM[d]?.uk) && Boolean(DIENST_NAAM[d]?.nl))
        && isMrUri(uri1)
        && parsed1?.dienst === 'notities'
        && mrUriNaarRoute(uri1)?.startsWith('/notities?') === true
        && !isMrUri('mr://prive/notities/notitie/../secret')
        && !isMrUri('mr://prive/mail/bericht/mens@example.com')
        && !isMrUri('mr://technisch/github/repo/' + nepGeheim('ghp_', '1234567890abcdef')),
    );

    if (heeftDb) {
      const sysPool = getPool('systeem');
      // Technisch profiel + actieve tab-activering voor u1, met 'notities' = 'gedeeld' en 'bord' = 'eigen'
      const profId = `tech-${randomBytes(6).toString('hex')}`;
      await sysPool.query(
        `INSERT INTO app.tech_profielen (user_id, profiel_id, rollen, max_minuten, toegekend_door)
         VALUES ($1, $2, ARRAY['beheerder'], 480, $1)
         ON CONFLICT (user_id) DO UPDATE SET ingetrokken_op = NULL, rollen = ARRAY['beheerder']`,
        [u1, profId],
      );
      await sysPool.query(
        `INSERT INTO app.tech_activaties (user_id, profiel_id, tab_hash, rollen, reden, begin_op, eind_op)
         VALUES ($1, $2, $3, ARRAY['beheerder'], 'acceptatietest-cross-space', now(), now() + interval '1 hour')`,
        [u1, profId, tabHash(tabContext)],
      );
      await keuzeZetten(u1, 'apart', u1);
      await dienstZetten(u1, 'notities', 'verbind-gedeeld', { actorId: u1, stapOpGedaan: true });

      const besluitNotities = await gegevensLade({
        userId: u1,
        rol: 'owner',
        tabContext,
        dienst: 'notities',
      });
      const besluitBord = await gegevensLade({
        userId: u1,
        rol: 'owner',
        tabContext,
        dienst: 'bord',
      });

      zetEcosysteemKoppelingenVlagVoorTest(() => true);
      const kopRoutes = ecosysteemKoppelingenRoutes(async () => ({
        service: 'notities',
        user: { id: u1, status: 'approved', role: 'owner' },
      }));
      const gedeeldNotitieId = randomUUID();
      const gedeeldAgendaId = randomUUID();
      const addRes = await roepRoute(kopRoutes, 'POST /api/owner/ecosysteem/koppelingen/toevoegen', {
        tabContext,
        dienst: 'notities',
        bron: { dienst: 'notities', soort: 'notitie', id: gedeeldNotitieId },
        doel: { dienst: 'notities', soort: 'map', id: gedeeldAgendaId },
        relatie: ECOSYSTEEM_RELATIES[0],
        titel: 'Gedeelde notitiekoppeling vanuit technisch tabblad',
      });
      const lijstRes = await roepRoute(kopRoutes, 'POST /api/owner/ecosysteem/koppelingen/lijst', {
        tabContext,
        dienst: 'notities',
        soort: 'notitie',
        id: gedeeldNotitieId,
      });
      // Controleer dat 'technisch' eigen ruimte deze 'prive'-koppeling NIET ziet
      const techLijst = await lijstEcosysteemKoppelingen(
        { userId: u1, ruimte: 'technisch' },
        { dienst: 'notities', soort: 'notitie', id: gedeeldNotitieId },
      );
      const delRes = await roepRoute(kopRoutes, 'POST /api/owner/ecosysteem/koppelingen/verwijderen', {
        tabContext,
        dienst: 'notities',
        id: (addRes.data.item as { id?: string })?.id,
      });
      zetEcosysteemKoppelingenVlagVoorTest(null);

      check(
        "KERN-GRAF-001 inLade cross-space: 'gedeeld' dienst vanuit 'technisch' tabblad gebruikt lade='prive' onder FORCE RLS, rondtrip slaagt en 'technisch' blijft geïsoleerd",
        besluitNotities.ok && besluitNotities.gedeeld === true && besluitNotities.lade.ruimte === 'prive'
          && besluitBord.ok && besluitBord.lade.ruimte === 'technisch'
          && addRes.status === 200 && addRes.data.ok === true
          && lijstRes.status === 200 && Array.isArray(lijstRes.data.items) && lijstRes.data.items.length === 1
          && techLijst.items.length === 0
          && delRes.status === 200 && delRes.data.verwijderd === 1,
      );
    }

    // =========================================================================
    // 3. Golf 2 (TAKEN-FED-001): 8-bronnen takenfederatie + NAHADUVANNYA.md round-trip & 409/geheim
    // =========================================================================
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-acc7-nhd-'));
    const nhdPad = path.join(tmpDir, 'NAHADUVANNYA.md');
    const nhdBegin = `# Відкладені завдання та нагадування (Mijn Ruimte)\n\n---\n\n## Активні нагадування\n\n### 1. Bestaande taak\n- **Додано:** \`2026-12-01\`\n- **Пріоритет:** Середній\n- **Що саме зробити:**\n  1. Stap een.\n\n---\n\n## Виконані нагадування\n\n*(поки порожньо)*\n\n## Правила роботи з нагадуваннями\n1. Altijd plaintext.\n`;
    try {
      await fs.writeFile(nhdPad, nhdBegin, 'utf8');
      const nhdParsed = await leesNahaduvannyaBestand(nhdPad);
      const nhdAdded = await schrijfNahaduvannyaMetMutatie(nhdPad, {
        actie: 'aanmaken',
        titel: 'Acceptatie herinnering',
        prioriteit: 'hoog',
        beschrijving: '  1. Controleren.',
        verwachteSha256: nhdParsed.sha256,
      });
      const nhdConflict = await schrijfNahaduvannyaMetMutatie(nhdPad, {
        actie: 'aanmaken',
        titel: 'Verouderde hash',
        verwachteSha256: nhdParsed.sha256,
      });
      let nhdSecretBlocked = false;
      try {
        await schrijfNahaduvannyaMetMutatie(nhdPad, {
          actie: 'aanmaken',
          titel: `Geheim ${nepGeheim('ghp_', '1234567890abcdefghijklmnopqrstuvwxyz1234')}`,
          verwachteSha256: nhdAdded.ok ? nhdAdded.sha256 : '',
        });
      } catch (e) {
        nhdSecretBlocked = (e as Error).message.includes('NAHADUVANNYA_GEHEIM_GEWEIGERD');
      }
      const nhdDone = nhdAdded.ok
        ? await schrijfNahaduvannyaMetMutatie(nhdPad, {
          actie: 'status',
          externId: nhdAdded.item.externId,
          status: 'afgerond',
          verwachteSha256: nhdAdded.sha256,
        })
        : null;
      const nhdNa = await leesNahaduvannyaBestand(nhdPad);
      check(
        'TAKEN-FED-001 NAHADUVANNYA.md: round-trip behoudt secties, detecteert 409 NAHADUVANNYA_CONFLICT en weigert geheimen',
        serializeNahaduvannyaMd(nhdParsed) === nhdBegin
          && nhdAdded.ok === true
          && nhdConflict.ok === false && nhdConflict.status === 409 && nhdConflict.error === 'NAHADUVANNYA_CONFLICT'
          && nhdSecretBlocked
          && nhdDone?.ok === true
          && nhdDone.doc.actieve.length === 1 && nhdDone.doc.afgeronde.length === 1
          && sha256Tekst(await fs.readFile(nhdPad, 'utf8')) === nhdNa.sha256,
      );

      zetTakenFederatieVlagVoorTest(async () => true);
      zetTakenFederatieDepsVoorTest({
        rateLimit: async () => ({ ok: true, hits: 1, limit: 120, retryAfter: 0 }),
        gegevensLade: async ({ dienst }) => ({
          ok: true,
          lade: { userId: u1, ruimte: 'prive' },
          dienst: dienst as never,
          stand: 'eigen',
          gedeeld: false,
        }),
        leesBordTaken: async () => [maakVoorbeeldTaak('bord', 'b-1')],
        leesGeheugenTaken: async () => [maakVoorbeeldTaak('geheugen', 'g-1')],
        leesNotitieTaken: async () => [maakVoorbeeldTaak('notities', 'n-1')],
        leesCrmStand: async () => 'gesloten',
        leesCrmTaken: async () => { throw new Error('CRM_MAG_NIET_GELEZEN_WORDEN'); },
        leesAfstemmingTaken: async () => [maakVoorbeeldTaak('afstemming', 'af-1')],
        leesGithubTaken: async () => ({ items: [maakVoorbeeldTaak('github', 'gh-1')], alleenLezen: false }),
        leesAgendaTaken: async () => [maakVoorbeeldTaak('agenda', 'ag-1')],
        leesNahaduvannyaTaken: async () => [maakVoorbeeldTaak('nahaduvannya', 'nhd-1')],
      });
      const fedRoutes = takenFederatieRoutes(async () => ({
        service: 'hub',
        user: { id: u1, email: 'u1@example.invalid', status: 'approved', role: 'owner' },
      }));
      const fedOv = await roepRoute(fedRoutes, 'POST /api/owner/taken/federatie/overzicht', {});
      const bronStatus = (fedOv.data.bronnenStatus as Array<{ bron: string; status: string }>) ?? [];
      check(
        'TAKEN-FED-001: federatie overziet alle 8 bronnen en isoleert gesloten Sleutelkluis (crm=sleutelkluis_gesloten)',
        fedOv.status === 200
          && ALLE_TAAK_BRONNEN.length === 8
          && bronStatus.length === 8
          && bronStatus.find((b) => b.bron === 'crm')?.status === 'sleutelkluis_gesloten'
          && (fedOv.data.items as unknown[]).length === 7,
      );
    } finally {
      zetTakenFederatieDepsVoorTest(null);
      zetTakenFederatieVlagVoorTest(null);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }

    // =========================================================================
    // 4. Golf 3 (VERRIJK-001): Mail->Cloud->CRM 207 SLEUTELKLUIS_GESLOTEN, catalogus pariteit, KRITIEKE_SOORTEN blokkade
    // =========================================================================
    const cloudOpgeslagen: string[] = [];
    const crmOpgeslagen: string[] = [];
    const ledger = new Map<string, PijplijnLedgerRij>();
    const pijplijnAdapters: MailPijplijnAdapters = {
      leesRegels: async () => [],
      bewaarCloudBestand: async (_l, f) => {
        const id = `cloud-${cloudOpgeslagen.length + 1}`;
        cloudOpgeslagen.push(id);
        return { bestandId: id, sha256: 'sha-' + f.filename, mimeType: f.mimeType, bytes: f.bytes.length };
      },
      kluisStand: async () => 'gesloten',
      sleutelIsOpen: () => false,
      verwerkCrm: async (_l, inp) => {
        crmOpgeslagen.push(inp.mail);
        return { klantId: 'k-mag-niet', bestaand: false };
      },
      maakAgendaAfspraak: async () => ({ ok: true, afspraakId: 'ag-1' }),
      maakBordTaak: async () => ({ taakId: 't-1' }),
      registreerKoppeling: async () => ({} as never),
      leesLedger: async (l, s) => ledger.get(`${l.userId}|${s}`) ?? null,
      schrijfLedger: async (l, r) => { ledger.set(`${l.userId}|${r.sleutel}`, r); },
      audit: async () => undefined,
    };
    const partialRes = await voerMailRegelsPijplijnUit(
      { userId: u1, ruimte: 'prive' },
      {
        accountId: 'acc-1',
        messageId: 'msg-acc-1',
        senderEmail: 'klant@bedrijf.nl',
        senderName: 'Jan Klant',
        subject: 'Acceptatie Factuur',
        bijlage: { bijlageId: 'b1', filename: 'factuur.pdf', mimeType: 'application/pdf', bytes: Buffer.from('%PDF-1.4') },
        agenda: { titel: 'Opvolgen', datum: '2026-12-12', beginTijd: '09:00' },
        taak: { titel: 'Controleren' },
        idempotentieSleutel: 'acc7-pijplijn-1',
      },
      pijplijnAdapters,
    );
    check(
      'VERRIJK-001 3A: mail-regels-pijplijn geeft 207 SLEUTELKLUIS_GESLOTEN (Mail+Cloud bewaard, 0 CRM PII opgeslagen)',
      partialRes.ok === false
        && partialRes.partial === true
        && partialRes.statusCode === 207
        && partialRes.code === 'SLEUTELKLUIS_GESLOTEN'
        && partialRes.stappen.mail.status === 'ok'
        && partialRes.stappen.cloud.status === 'ok'
        && partialRes.stappen.crm.status === 'sleutelkluis_gesloten'
        && cloudOpgeslagen.length === 1
        && crmOpgeslagen.length === 0,
    );

    // 4B. Integraties catalogus <-> register pariteit (incl. nextcloud, s3, mqtt, zigbee2mqtt)
    const catalogusPariteit = (['nextcloud', 's3', 'mqtt', 'zigbee2mqtt'] as const).every((id) => {
      const cat = integratie(id);
      const reg = registerVan(id);
      return Boolean(cat && reg && cat.status === 'klaar' && reg.uitvoering === 'werkend');
    }) && INTEGRATIES.every((c) => Boolean(registerVan(c.id)));
    check(
      'VERRIJK-001 3B: integraties-catalogus en integraties-register zijn 100% in pariteit',
      catalogusPariteit,
    );

    // 4C. Huis regels uitvoerder: harde blokkade op ALLE KRITIEKE_SOORTEN ('vergrendeld', 'alarm', 'rook', 'gas')
    const slotApparaatId = randomUUID();
    const lampApparaatId = randomUUID();
    const apparatenMap = new Map<string, RegelApparaatInfo>([
      [lampApparaatId, { id: lampApparaatId, naam: 'Lamp', kritiek: false, mogelijkheden: [{ soort: 'temperatuur', lezen: true, schrijven: false }], toestanden: { temperatuur: 24 } }],
      [slotApparaatId, { id: slotApparaatId, naam: 'Kritiek Slot', kritiek: true, mogelijkheden: [{ soort: 'vergrendeld', lezen: true, schrijven: true, kritiek: true }], toestanden: { vergrendeld: true } }],
    ]);
    let verbodenUitgevoerd = 0;
    let alleKritiekGeblokkeerd = KRITIEKE_SOORTEN.length === 4;
    for (const ks of KRITIEKE_SOORTEN) {
      const audits: string[] = [];
      const res = await evalueerEnVoerRegelUit(
        {
          id: `acc-krit-${ks}`,
          woningId: woning1,
          eigenaarUserId: u1,
          tijdzone: 'Europe/Brussels',
          naam: `Verboden ${ks}`,
          regel: {
            wanneer: [{ soort: 'drempel', apparaatId: lampApparaatId, kenmerk: 'temperatuur', boven: 20 }],
            als: [],
            alsModus: 'alle',
            dan: [{ soort: 'opdracht', apparaatId: slotApparaatId, mogelijkheid: ks, waarde: { aan: false } }],
            instellingen: { afkoelMinuten: 0, maxPerDag: 10, vertragingSeconden: 0 },
          },
          stand: 'aan',
          laatsteRun: {},
        },
        apparatenMap,
        new Map<string, RegelSceneStap[]>(),
        {
          opdrachtUitvoerder: async () => { verbodenUitgevoerd += 1; return { ok: true }; },
          auditSchrijver: async (e) => { audits.push(e.actie); return 'a'; },
          gebeurtenisSchrijver: async () => undefined,
          runOpslag: async () => undefined,
        },
      );
      if (res.uitkomst !== 'geweigerd_kritiek' || res.fout !== KRITIEK_GEWEIGERD_CODE || audits[0] !== AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK) {
        alleKritiekGeblokkeerd = false;
      }
    }
    check(
      'VERRIJK-001 3B: huis-regels-uitvoerder blokkeert elke KRITIEKE_SOORTEN (vergrendeld/alarm/rook/gas) met DAN_KRITIEK_NIET_TOEGESTAAN',
      alleKritiekGeblokkeerd && verbodenUitgevoerd === 0,
    );

    // =========================================================================
    // 5. Golf 4 (ZOEK-KENNIS-001): Echte Sleutelkluis DEK-grens, RAM-index, maskeerGeheimen & 0 schijfsporen
    // =========================================================================
    const ladePrive: { userId: string; ruimte: 'prive' } = { userId: u1, ruimte: 'prive' };
    let dekKopie: Buffer | null = null;
    let dekIndexFout = '';
    try {
      await indexeer(ladePrive, [klantObject(ladePrive, { id: 'k-verboden', naam: 'Geheim' })]);
    } catch (e) {
      dekIndexFout = (e as Error).message;
    }
    let dekVecFout = '';
    try {
      await slaVectorOp(ladePrive, 1, 'geheugen', 'mag niet');
    } catch (e) {
      dekVecFout = (e as Error).message;
    }
    check(
      'ZOEK-KENNIS-001: indexeer() en slaVectorOp() weigeren DEK-bronnen (klant/geheugen) altijd voor schijfopslag',
      dekIndexFout === 'ZOEK_DEK_BRON_ALLEEN_IN_SESSIE' && dekVecFout === 'ZOEK_DEK_DISK_VERBODEN',
    );

    if (heeftDb) {
      const sysPool = getPool('systeem');
      const testGeheim = ['sk', 'live', 'ACCEPT7SECRET1234567890'].join('_');

      // Schakel echte Sleutelkluis in voor u1 ('prive') en sla echte DEK-versleutelde klant op
      geheugenLeeg();
      standCacheLeeg();
      await inschakelen(ladePrive, { soort: 'sessie', id: 'acc7-sessie-1' });
      const geopendDek = sleutelOpen(ladePrive);
      dekKopie = geopendDek ? Buffer.from(geopendDek) : null;
      await schrijfKlantopdracht(ladePrive, 'aanvraag', {
        sleutel: randomUUID(),
        naam: 'Olena ZeroKnowledge',
        organisatie: 'Koval Acceptatie BV',
        mail: 'olena@koval.example',
        tekst: `Vertrouwelijke aanvraag met token ${testGeheim}`,
        titel: 'Offerte bespreken',
        datum: '2026-12-20',
      });

      // Bouw echte In-Session Index uit echte PostgreSQL app.klantrelatieboek (via ontgrendelde DEK)
      const opbouw = await bouwSessieIndex(ladePrive, { forceer: true });
      const hadIndexVoorLock = heeftSessieIndex(ladePrive);
      const sessieZoek = await zoekSessieIndex(ladePrive, { q: 'Olena ZeroKnowledge' });
      const samengevoegdTekst = sessieZoek.items.map((i) => `${i.titel} ${i.fragment.tekst}`).join('\n');

      // Vergrendel echte Sleutelkluis -> RAM-index moet onmiddellijk verdwijnen
      sleutelVergrendelen(ladePrive);
      verwijderSessieIndexVoorGebruiker(u1);
      const standNaLock = await kluisStand(ladePrive);
      const zoekNaLock = await zoekSessieIndex(ladePrive, { q: 'Olena' });

      // Controleer dat er NUL plaintext of vectoren voor 'klant'/'geheugen' op schijf staan
      const schijfDekObjecten = (await sysPool.query<{ c: number }>(
        `SELECT count(*)::int AS c FROM app.zoek_objecten
         WHERE user_id = $1 AND (bron IN ('klant', 'geheugen') OR tekst ILIKE '%Olena ZeroKnowledge%' OR titel ILIKE '%Olena ZeroKnowledge%')`,
        [u1],
      )).rows[0]?.c ?? -1;
      const schijfDekVectoren = (await sysPool.query<{ c: number }>(
        `SELECT count(*)::int AS c FROM app.zoek_vectoren v
         JOIN app.zoek_objecten o ON o.id = v.zoek_object_id
         WHERE v.user_id = $1 AND o.bron IN ('klant', 'geheugen')`,
        [u1],
      )).rows[0]?.c ?? -1;

      // Controleer wél werkende niet-DEK zoekopslag + vector + hybride RRF op schijf voor notities
      await indexeer(ladePrive, [
        notitieObject(ladePrive, {
          id: 'acc7-notitie-1',
          titel: 'Architectuur pgvector hybride',
          inhoud_plat: `Semantische notitie met geheim ${testGeheim}`,
          soort: 'notitie',
          etiketten: ['pgvector'],
          updated_at: Date.now(),
        }),
      ]);
      const notitieRij = (await sysPool.query<{ id: string; tekst: string }>(
        `SELECT id::text AS id, tekst FROM app.zoek_objecten WHERE user_id = $1 AND ruimte = 'prive' AND bron = 'notities' AND bron_id = 'acc7-notitie-1'`,
        [u1],
      )).rows[0];
      const vecOp = await slaVectorOp(ladePrive, Number(notitieRij.id), 'notities', `Architectuur pgvector hybride ${testGeheim}`);
      const buren = await semantischeBurenInLaden(
        [{ lade: ladePrive, bronnen: ['notities'] }],
        lokaleHashTfidfEmbedding('pgvector hybride'),
      );
      const rrf = fusieHybrideTreffers([], buren.items, [], { pagina: 1, perPagina: 5 });

      check(
        'ZOEK-KENNIS-001 Sleutelkluis DEK-grens: open DEK indexeert in RAM met maskeerGeheimen; lock wist RAM direct; 0 plaintext/vectoren op schijf; non-DEK hybride werkt',
        opbouw.ok === true
          && opbouw.telling.klant >= 1
          && hadIndexVoorLock === true
          && heeftSessieIndex(ladePrive) === false
          && sessieZoek.stand === 'open'
          && sessieZoek.items.some((x) => x.bron === 'klant')
          && !samengevoegdTekst.includes(testGeheim)
          && sleutelOpen(ladePrive) === null
          && standNaLock === 'gesloten'
          && zoekNaLock.stand === 'gesloten'
          && zoekNaLock.items.length === 0
          && sessieIndexGrootte(ladePrive) === 0
          && schijfDekObjecten === 0
          && schijfDekVectoren === 0
          && !notitieRij.tekst.includes(testGeheim)
          && vecOp.ok === true
          && buren.items.length >= 1
          && rrf.items.length >= 1,
      );
    }

    // =========================================================================
    // 6. Golf 5 (TOEGANG-BUS-001): /api/v1 403 verboden scopes, PAT prive-pinning, PG app.api_idempotentie 409
    // =========================================================================
    let alleVerboden403 = VERBODEN_PAT_SCOPES.every((s) => (API_PAT_FORBIDDEN_SCOPES as readonly string[]).includes(s));
    for (const bad of VERBODEN_PAT_SCOPES) {
      for (const aan of [false, true]) {
        try {
          normalizeScopes([bad], { schrijfEnWebhooksAan: aan });
          alleVerboden403 = false;
        } catch (e) {
          if ((e as Error).message !== 'API_TOKEN_SCOPE_FORBIDDEN') alleVerboden403 = false;
        }
      }
    }
    const v1Routes = createApiV1SchrijfRoutes({
      resolveToken: async (ev) => {
        const forceScope = String((ev.headers as Record<string, string>)['x-test-scope'] || '');
        if (forceScope) {
          return {
            id: 'tok-bad',
            ownerUserId: u1,
            scopes: [forceScope],
            prefix: 'bad1',
            expiresAt: Date.now() + 60_000,
            ruimte: 'prive',
          };
        }
        return {
          id: 'tok-ok',
          ownerUserId: u1,
          scopes: [...API_PAT_V2_READ_SCOPES, ...API_PAT_V2_WRITE_SCOPES],
          prefix: 'ok01',
          expiresAt: Date.now() + 60_000,
          ruimte: 'prive',
        };
      },
      audit: async () => undefined,
      body: (b) => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {}),
      schrijfEnWebhooksVlagAan: async () => true,
      leesKluisOpen: () => false,
    });
    const verbodenRouteRes = await roepRoute(
      v1Routes as unknown as Record<string, unknown[]>,
      'POST /api/v1/tasks',
      { title: 'Mag niet' },
      { headers: { 'x-test-scope': 'device.command', 'Idempotency-Key': 'bad-scope-1' } },
    );
    const patTechRes = await roepRoute(
      v1Routes as unknown as Record<string, unknown[]>,
      'GET /api/v1/notes',
      {},
      { query: { ruimte: 'technisch' } },
    );

    let pgIdempOk = !heeftDb;
    if (heeftDb) {
      const idemKey = `acc7-idem-${randomBytes(4).toString('hex')}`;
      let execCount = 0;
      const r1 = await verwerkMetIdempotentie({
        store: pgIdempotentieStore,
        userId: u1,
        ruimte: 'prive',
        route: 'POST /api/v1/notes',
        idempotencyKey: idemKey,
        body: { titel: 'Notitie 1', inhoud: 'A' },
        uitvoer: async () => {
          execCount += 1;
          return { statusCode: 201, responseJson: { ok: true, id: 'n-1' } };
        },
      });
      const r2 = await verwerkMetIdempotentie({
        store: pgIdempotentieStore,
        userId: u1,
        ruimte: 'prive',
        route: 'POST /api/v1/notes',
        idempotencyKey: idemKey,
        body: { inhoud: 'A', titel: 'Notitie 1' },
        uitvoer: async () => {
          execCount += 1;
          return { statusCode: 201, responseJson: { ok: true, id: 'n-2' } };
        },
      });
      let conflict409 = false;
      try {
        await verwerkMetIdempotentie({
          store: pgIdempotentieStore,
          userId: u1,
          ruimte: 'prive',
          route: 'POST /api/v1/notes',
          idempotencyKey: idemKey,
          body: { titel: 'Ander lichaam', inhoud: 'B' },
          uitvoer: async () => ({ statusCode: 201, responseJson: { ok: true } }),
        });
      } catch (e) {
        conflict409 = (e as { status?: number; code?: string }).status === 409 && (e as { code?: string }).code === 'IDEMPOTENTIE_CONFLICT';
      }
      pgIdempOk = execCount === 1 && !r1.replayed && r2.replayed && conflict409;
    }

    check(
      'TOEGANG-BUS-001: 4 verboden scopes altijd 403, PAT op ruimte=technisch geweigerd (403) en PG app.api_idempotentie geeft 409 conflict',
      alleVerboden403
        && API_PAT_ALL_ISSUABLE_SCOPES.length === 15
        && verbodenRouteRes.status === 403 && verbodenRouteRes.data.error === 'API_TOKEN_SCOPE_FORBIDDEN'
        && patTechRes.status === 403 && patTechRes.data.error === 'API_TOKEN_RUIMTE_FORBIDDEN'
        && pgIdempOk,
    );

    // =========================================================================
    // 7. Golf 6 (KLIMOP-ECO-001): Werkstromen noodstop, lus/diepte>=5 blokkade & passieve Klimop-pariteit
    // =========================================================================
    if (heeftDb) {
      zetEcosysteemWerkstromenVlagVoorTest((uid) => uid === u1);
      const wfRoutes = ecosysteemWerkstromenRoutes(async () => ({
        service: 'ai',
        user: { id: u1, status: 'approved', role: 'owner', email: `${u1}@example.invalid` },
      }));

      const wfPrive = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'acc7-wf-stop',
        titel: 'Acceptatie Noodstop',
        triggerSoort: 'acc7.start',
        stappen: [{ id: 's1', actie: 'melding.sturen', dienst: 'ai', args: { bericht: 'test' } }],
      });
      const wfTech = await bewaarWerkstroom({ userId: u1, ruimte: 'technisch' }, {
        slug: 'acc7-wf-tech',
        titel: 'Acceptatie Tech blijft aan',
        triggerSoort: 'acc7.start',
        stappen: [{ id: 's1', actie: 'melding.sturen', dienst: 'ai', args: { bericht: 'tech' } }],
      });
      const stopRes = await roepRoute(wfRoutes as unknown as Record<string, unknown[]>, 'POST /api/owner/ai/werkstromen/noodstop', {
        tabContext: '',
        reden: 'acceptatie-noodstop',
      });
      const naStopRun = wfPrive.ok && wfPrive.werkstroom.id
        ? await roepRoute(wfRoutes as unknown as Record<string, unknown[]>, 'POST /api/owner/ai/werkstromen/uitvoeren', {
          id: wfPrive.werkstroom.id,
        })
        : null;
      const techLijstNaStop = await lijstWerkstromen({ userId: u1, ruimte: 'technisch' });

      // Ping-pong & diepte >= 5 blokkade (WERKSTROOM_LUS_GEWEIGERD)
      const wfA = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'acc7-keten-a',
        titel: 'Acceptatie Keten A',
        triggerSoort: 'acc7.stap_a',
        stappen: [{ id: 's1', actie: 'gebeurtenis.publiceren', dienst: 'ai', geeftGebeurtenis: 'acc7.stap_b', args: {} }],
      });
      const wfB = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'acc7-keten-b',
        titel: 'Acceptatie Keten B',
        triggerSoort: 'acc7.stap_b',
        stappen: [{ id: 's1', actie: 'gebeurtenis.publiceren', dienst: 'ai', geeftGebeurtenis: 'acc7.stap_a', args: {} }],
      });
      const ketenId = randomUUID();
      await inLade({ userId: u1, ruimte: 'prive' }, (q) =>
        publiceerGebeurtenis(q, {
          userId: u1,
          ruimte: 'prive',
          gebeurtenisSoort: 'acc7.stap_a',
          bronDienst: 'bord',
          payload: { test: true },
          ketenId,
          diepte: 0,
        }),
      );
      await verwerkWerkstromenCronBatch({ vlagCheck: async (uid) => uid === u1 });
      await verwerkWerkstromenCronBatch({ vlagCheck: async (uid) => uid === u1 });
      const tik3 = await verwerkWerkstromenCronBatch({ vlagCheck: async (uid) => uid === u1 });
      const runs = await lijstWerkstroomRuns({ userId: u1, ruimte: 'prive' }, { limiet: 20 });
      const diepte5Blok = wfA.ok
        ? await inLade({ userId: u1, ruimte: 'prive' }, (q) =>
          verwerkWerkstroomGebeurtenis(q, { userId: u1, ruimte: 'prive' }, wfA.werkstroom, {
            gebeurtenisSoort: 'acc7.stap_a',
            diepte: 5,
          }),
        )
        : null;

      check(
        'KLIMOP-ECO-001: noodstop stopt direct binnen Lade (409 WERKSTROOM_NOODSTOP_ACTIEF) en diepte>=5 + keten_id-lus worden geblokkeerd (WERKSTROOM_LUS_GEWEIGERD)',
        wfPrive.ok && wfTech.ok && wfA.ok && wfB.ok
          && stopRes.status === 200
          && naStopRun?.status === 409 && naStopRun.data.error === WERKSTROOM_NOODSTOP_ACTIEF_CODE
          && techLijstNaStop.find((w) => w.slug === 'acc7-wf-tech')?.noodstop === false
          && tik3.geweigerd >= 1
          && runs.some((r) => r.ketenId === ketenId && r.foutCode === WERKSTROOM_LUS_GEWEIGERD_CODE)
          && diepte5Blok?.ok === false && diepte5Blok.foutCode === WERKSTROOM_LUS_GEWEIGERD_CODE,
      );
    }

    const klimop = klimopOverzicht(undefined, undefined, { alleenLezenZonderMutatie: true });
    const pariteitPassief = klimopEcosysteemPassievePariteit();
    check(
      'KLIMOP-ECO-001: klimopOverzicht en klimopEcosysteemPassievePariteit draaien passief zonder DB-mutatie (productieDatabankGewijzigd === false)',
      klimop.productieOnaangetast === true
        && klimop.ecosysteemPariteit?.modus === 'passief_alleen_lezen'
        && klimop.ecosysteemPariteit?.productieDatabankGewijzigd === false
        && klimop.ecosysteemPariteit?.entiteiten.length === KLIMOP_ECOSYSTEEM_ENTITEITEN.length
        && pariteitPassief.productieDatabankGewijzigd === false,
    );

    const meldingSoorten = new Set(MELDINGEN.map((m) => m.soort));
    const sleutelNamen = new Set(SLEUTELKAART.flatMap((r) => r.envNamen));
    check(
      'RELEASE-001-R4: catalogus & sleutelkaart bevatten owner.api.v1.schrijf, taken-federatie mutatie/sync en API_WEBHOOK_SLEUTEL_V1',
      meldingSoorten.has('owner.api.v1.schrijf')
        && meldingSoorten.has('owner.taken.federatie.mutatie')
        && meldingSoorten.has('owner.taken.nahaduvannya.sync')
        && sleutelNamen.has('API_WEBHOOK_SLEUTEL_V1'),
    );

    const testBestandDir = path.dirname(fileURLToPath(import.meta.url));
    const indexBron = await fs.readFile(path.resolve(testBestandDir, '..', '..', 'backend', 'index.ts'), 'utf8');
    let revokeWipeOk = true;
    if (heeftDb && dekKopie) {
      await sleutelOpenen(ladePrive, dekKopie, { soort: 'sessie', id: 'acc7-sessie-1' });
      dekKopie.fill(0);
      await bouwSessieIndex(ladePrive, { forceer: true });
      const hadVoorWipe = heeftSessieIndex(ladePrive);
      const wasOpenVoorWipe = sleutelIsOpen(ladePrive);
      sleutelVergrendelenVoorGebruiker(u1);
      verwijderSessieIndexVoorGebruiker(u1);
      const standNaWipe = await kluisStand(ladePrive);
      revokeWipeOk = hadVoorWipe === true
        && wasOpenVoorWipe === true
        && heeftSessieIndex(ladePrive) === false
        && sleutelIsOpen(ladePrive) === false
        && standNaWipe === 'gesloten';
    }
    check(
      'RELEASE-001-R4: backend/index.ts koppelt alle 6 vlag-resolvers en wist DEK + RAM-zoekindex bij emergency-revoke, logout-browser-all en items/:id/revoke',
      revokeWipeOk
        && indexBron.includes('zetKlantDossierVlagResolver(')
        && indexBron.includes('zetMailOpdrachtenVlagResolver(')
        && indexBron.includes('zetMailPijplijnVlagResolver(')
        && indexBron.includes('zetTelegramActieKaartVlagResolver(')
        && indexBron.includes('zetConnectorV2EcoVlagResolver(')
        && indexBron.includes('zetMcpKlantOauthVlagResolver(')
        && indexBron.includes('sleutelVergrendelenVoorGebruiker(userId);verwijderSessieIndexVoorGebruiker(userId)')
        && indexBron.includes("sleutelSluitenVoorHouder('sessie',ctx.params.id);verwijderSessieIndexVoorGebruiker(auth.user.id)")
        && indexBron.includes("techBeeindigenBijIntrekken(auth.user.id,'emergency');sleutelVergrendelenVoorGebruiker(auth.user.id);verwijderSessieIndexVoorGebruiker(auth.user.id)"),
    );
  } finally {
    zetEcosysteemKoppelingenVlagVoorTest(null);
    zetTakenFederatieDepsVoorTest(null);
    zetTakenFederatieVlagVoorTest(null);
    zetEcosysteemWerkstromenVlagVoorTest(null);
    wisAlleSessieIndexen();
    geheugenLeeg();
    standCacheLeeg();

    if (heeftDb) {
      const sysPool = getPool('systeem');
      const users = [u1, u2];
      await sysPool.query(`DELETE FROM app.ai_automatisering_runs WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.ai_automatisering_stromen WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.api_idempotentie WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.mcp_klant_oauth_sessies WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.api_webhooks WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.ecosysteem_gebeurtenissen WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.zoek_vectoren WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.zoek_objecten WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.klantrelatieboek WHERE gebruiker = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.sleutelkluis_journaal WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.sleutelkluis_omslag WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.sleutelkluis WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.huis_mqtt_koppelingen WHERE woning_id = ANY($1::uuid[])`, [[woning1, woning2]]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.huis_leden WHERE woning_id = ANY($1::uuid[])`, [[woning1, woning2]]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.huis_woningen WHERE id = ANY($1::uuid[])`, [[woning1, woning2]]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.taken_federatie_spiegel WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.ecosysteem_koppelingen WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.ruimte_dienst_stand WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.ruimte_keuze WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.tech_activaties WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.tech_profielen WHERE user_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.audit_log WHERE owner_id = ANY($1::text[]) OR actor_id = ANY($1::text[])`, [users]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])`, [users]).catch(() => undefined);
      await closePool();
    }
  }

  return einde();
}
