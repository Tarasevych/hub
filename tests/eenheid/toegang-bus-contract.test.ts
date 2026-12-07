import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { checker } from './hulp/nep-google';
import { taalFouten } from './hulp/taalcontrole';
import { vertaalHulpmiddel } from '../../shared/hulpmiddel-teksten';
import { V2_AGENTEN } from '../../shared/connector-v2/agenten';
import { V2_OPTIES } from '../../shared/connector-v2/catalogus';
import { toolNaam } from '../../shared/connector-v2/namen';
import { STANDAARD } from '../../shared/connector-v2/rechten';
import { KRITIEKE_SOORTEN } from '../../shared/huis-model';
import { STATISCHE_TOOLNAMEN } from '../../backend/connectors-hulpmiddelen';
import {
  ECO_V2_NAMEN,
  ECO_V2_TOOLS,
  ECO_V2_WACHT,
  isMcpVolledigEcosysteemAan,
  MCP_V2_ECOSYSTEEM_VLAG,
  zetConnectorV2EcoVlagResolver,
  zetMcpVolledigEcosysteemVlagVoorTest,
} from '../../backend/connector-v2-ecosysteem';
import {
  API_PLATFORM_CAPABILITIES as CLIENT_CAPS,
  API_PLATFORM_SCHRIJF_WEBHOOKS_VLAG,
  apiPlatformContractPayload as clientContractPayload,
} from '../../src/api-platform-contract';
import {
  API_PAT_FORBIDDEN_SCOPES,
  API_PAT_V2_READ_SCOPES,
  API_PAT_V2_WRITE_SCOPES,
  API_PLATFORM_CAPABILITIES as SERVER_CAPS,
  apiPlatformContractPayload as serverContractPayload,
} from '../../backend/api-platform-contract';
import {
  apiPlatformMePayload,
  normalizeScopes,
  resolveApiMachineToken,
} from '../../backend/api-platform-tokens';
import {
  createApiV1SchrijfRoutes,
  maakInGeheugenIdempotentieStore,
  verwerkMetIdempotentie,
} from '../../backend/api-v1-schrijven';
import {
  berekenPkceS256,
  genereerPkcePaar,
  isMcpKlantOauthAan,
  maakInGeheugenOauthSessieStore,
  MCP_KLANT_OAUTH_VLAG,
  ontzegelCodeVerifierPakket,
  startMcpOauthFlow,
  trekMcpOauthTokenIn,
  verifieerPkceS256,
  vernieuwMcpOauthToken,
  verzegelCodeVerifierPakket,
  voltooiMcpOauthCallback,
  zetMcpKlantOauthVlagResolver,
  zetMcpKlantOauthVlagVoorTest,
  type OauthVaultAdapter,
} from '../../backend/mcp-klant-oauth';
import { externeMcpMogelijkheden } from '../../backend/mcp-klant';
import {
  MAX_KETEN_DIEPTE,
  publiceerGebeurtenis,
} from '../../backend/ecosysteem-gebeurtenissen';
import {
  createWebhookRoutes,
  keurWebhookDoelUrl,
  leverUitgaandeGebeurtenis,
  signeerWebhookPayload,
  verifieerWebhookSignature,
  verzegelWebhookGeheim,
  WEBHOOK_REPLAY_VENSTER_SEC,
  WEBHOOK_SIGNATURE_HEADER,
} from '../../backend/ecosysteem-webhooks';
import { bouwMrUri, parseMrUri } from '../../shared/ecosysteem-uri';

const { check, einde } = checker('TOEGANG-BUS-001 (Wave 5: Full MCP v2, OAuth 2.1 PKCE, /api/v1 Write Scopes & Webhooks)');

const ECO_IDS = [
  'notities_lezen',
  'notities_schrijven',
  'taken_lezen',
  'taken_schrijven',
  'taken_overdragen',
  'crm_lezen',
  'crm_schrijven',
  'huis_woningen_lezen',
  'huis_overzicht_lezen',
  'huis_gebeurtenissen_lezen',
  'zoek_globaal',
  'geheugen_lezen',
  'geheugen_schrijven',
  'afstemming_lezen',
  'koppelingen_lezen',
  'koppelingen_beheren',
] as const;

export async function main(): Promise<number> {
  // 1. Міграція 0366: 3 default-off прапорці + 4 RLS-таблиці з fail-closed політиками
  {
    const sql = readFileSync('migrations/0366_toegang_bus_en_vlaggen.sql', 'utf8');
    const vlaggenAanwezig = [
      MCP_V2_ECOSYSTEEM_VLAG,
      MCP_KLANT_OAUTH_VLAG,
      API_PLATFORM_SCHRIJF_WEBHOOKS_VLAG,
    ].every((v) => sql.includes(`'${v}'`));
    const tabellenAanwezig = [
      'app.ecosysteem_gebeurtenissen',
      'app.api_webhooks',
      'app.mcp_klant_oauth_sessies',
      'app.api_idempotentie',
    ].every((t) => sql.includes(t) && sql.includes(`REVOKE ALL ON TABLE ${t} FROM PUBLIC`) && sql.includes(`ENABLE ROW LEVEL SECURITY`) && sql.includes(`FORCE ROW LEVEL SECURITY`));
    check(
      '0366_toegang_bus_en_vlaggen.sql: усі 3 прапорці (false, false) та 4 fail-closed RLS-таблиці присутні',
      vlaggenAanwezig && tabellenAanwezig && sql.includes('BETWEEN 0 AND 5') && sql.includes("richting IN ('in', 'uit')"),
    );
  }

  // 2. Повний екосистемний набір MCP v2: <= 64 символи через toolNaam() для всіх 15 агентів + двомовна чистота
  {
    const statisch = new Set(STATISCHE_TOOLNAMEN());
    const alleCatalogusIds = new Set(V2_OPTIES.map((o) => o.id));
    const namenOk = ECO_IDS.every((id) => ECO_V2_NAMEN.has(id) && statisch.has(id) && alleCatalogusIds.has(id));
    let lengteOk = true;
    for (const id of ECO_IDS) {
      const opties = V2_OPTIES.filter((o) => o.id === id);
      for (const o of opties) {
        for (const ag of V2_AGENTEN) {
          const n = toolNaam(o, ag.slug);
          if (n.length > 64 || !/^[a-z0-9_]{1,64}$/.test(n)) {
            lengteOk = false;
          }
        }
      }
    }
    const schrijfIds = ['notities_schrijven', 'taken_schrijven', 'taken_overdragen', 'crm_schrijven', 'geheugen_schrijven', 'koppelingen_beheren'];
    const wachtOk = schrijfIds.every((id) => ECO_V2_WACHT.has(id));
    const huisRoOk = ['huis_woningen_lezen', 'huis_overzicht_lezen', 'huis_gebeurtenissen_lezen'].every((id) => {
      const t = ECO_V2_TOOLS.find((x) => x.name === id);
      const o = V2_OPTIES.find((x) => x.id === id);
      return Boolean(t?.annotations?.readOnlyHint === true && t?.annotations?.destructiveHint === false && o?.soort === 'lezen');
    });
    const standaardKeys = new Set(STANDAARD());
    const gevoeligUitStandaard = ['notities_lezen:gebruiker', 'crm_lezen:gebruiker'].every((k) => !standaardKeys.has(k));

    const taalFoutenLijst: string[] = [];
    for (const t of ECO_V2_TOOLS) {
      const ukTool = vertaalHulpmiddel(t, 'uk');
      const nlTool = vertaalHulpmiddel(t, 'nl');
      taalFoutenLijst.push(...taalFouten(`ECO_V2_TOOLS.${t.name}`, ukTool.title || '', nlTool.title || ''));
      taalFoutenLijst.push(...taalFouten(`ECO_V2_TOOLS.${t.name}.desc`, ukTool.description, nlTool.description));
      const ukProps = ((ukTool.inputSchema as { properties?: Record<string, { description?: string }> })?.properties) ?? {};
      const nlProps = ((nlTool.inputSchema as { properties?: Record<string, { description?: string }> })?.properties) ?? {};
      for (const [k, v] of Object.entries(ukProps)) {
        if (v?.description && nlProps[k]?.description) {
          taalFoutenLijst.push(...taalFouten(`ECO_V2_TOOLS.${t.name}.${k}`, v.description, nlProps[k].description || ''));
        }
      }
    }
    for (const id of ECO_IDS) {
      for (const o of V2_OPTIES.filter((x) => x.id === id)) {
        for (let i = 0; i < Math.min(o.uk.length, o.nl.length); i += 1) {
          taalFoutenLijst.push(...taalFouten(`V2_OPTIES.${o.key}[${i}]`, o.uk[i] || '', o.nl[i] || ''));
        }
      }
    }
    assert.deepEqual(taalFoutenLijst, [], `Тааlcontrole fouten: ${taalFoutenLijst.join('; ')}`);
    check(
      'MCP v2 екосистема: 16 інструментів <= 64 символи для 15 агентів, huis строго read-only/non-critical, crm/notities не в STANDAARD',
      namenOk && lengteOk && wachtOk && huisRoOk && gevoeligUitStandaard && KRITIEKE_SOORTEN.includes('vergrendeld'),
      JSON.stringify({ namenOk, lengteOk, wachtOk, huisRoOk, gevoeligUitStandaard }),
    );
  }

  // 3. API Platform: безумовна заборона 4 небезпечних областей, синхронність контракту і прив'язка PAT до ruimte 'prive'
  {
    assert.equal(JSON.stringify(CLIENT_CAPS), JSON.stringify(SERVER_CAPS));
    assert.equal(clientContractPayload({ id: 'u', email: 'u@example.invalid', role: 'owner' }).writeScopesEnabled, false);
    assert.equal(serverContractPayload({ id: 'u', email: 'u@example.invalid', role: 'owner' }).writeScopesEnabled, false);
    assert.equal(serverContractPayload({ id: 'u', email: 'u@example.invalid', role: 'owner' }, { writeScopesEnabled: true }).writeScopesEnabled, true);

    let forbiddenOk = true;
    for (const bad of API_PAT_FORBIDDEN_SCOPES) {
      for (const flag of [false, true]) {
        try {
          normalizeScopes([bad], { schrijfEnWebhooksAan: flag });
          forbiddenOk = false;
        } catch (e) {
          if ((e as Error).message !== 'API_TOKEN_SCOPE_FORBIDDEN') forbiddenOk = false;
        }
      }
    }
    let writeBlockedWhenOff = false;
    try { normalizeScopes(['tasks.write'], { schrijfEnWebhooksAan: false }); }
    catch (e) { writeBlockedWhenOff = (e as Error).message === 'API_TOKEN_SCOPE_FORBIDDEN'; }

    let legacyWriteBlockedWhenOn = false;
    try { normalizeScopes(['mail.write'], { schrijfEnWebhooksAan: true }); }
    catch (e) { legacyWriteBlockedWhenOn = (e as Error).message === 'API_TOKEN_SCOPE_FORBIDDEN'; }

    const v2Toegestaan = normalizeScopes([...API_PAT_V2_READ_SCOPES, ...API_PAT_V2_WRITE_SCOPES], { schrijfEnWebhooksAan: true });
    const mePayload = apiPlatformMePayload({
      id: 't1',
      ownerUserId: 'u1',
      prefix: 'abcd1234',
      tokenHash: 'h',
      scopes: ['identity.me.read'],
      label: 'Test',
      createdAt: 1,
      expiresAt: 2,
      lastUsedAt: 0,
      revokedAt: 0,
      rateWindowStart: 0,
      rateCount: 0,
    });
    check(
      '/api/v1 scopes: заборонені області завжди 403, Wave 5 області доступні лише з прапорцем, PAT прив’язаний до prive',
      forbiddenOk && writeBlockedWhenOff && legacyWriteBlockedWhenOn && v2Toegestaan.length === 11 && mePayload.ruimte === 'prive',
    );
  }

  // 4. /api/v1 ідемпотентність (409 при конфлікті), 403 на технічному просторі та 423 при закритій Sleutelkluis
  {
    const store = maakInGeheugenIdempotentieStore();
    let uitvoeringen = 0;
    const eerste = await verwerkMetIdempotentie({
      store,
      userId: 'u1',
      ruimte: 'prive',
      route: 'POST /api/v1/notes',
      idempotencyKey: 'k-123',
      body: { titel: 'A', b: 1 },
      uitvoer: async () => {
        uitvoeringen += 1;
        return { statusCode: 201, responseJson: { ok: true, nr: uitvoeringen } };
      },
    });
    const herhaling = await verwerkMetIdempotentie({
      store,
      userId: 'u1',
      ruimte: 'prive',
      route: 'POST /api/v1/notes',
      idempotencyKey: 'k-123',
      body: { b: 1, titel: 'A' },
      uitvoer: async () => {
        uitvoeringen += 1;
        return { statusCode: 201, responseJson: { ok: true, nr: uitvoeringen } };
      },
    });
    let conflictStatus = 0;
    try {
      await verwerkMetIdempotentie({
        store,
        userId: 'u1',
        ruimte: 'prive',
        route: 'POST /api/v1/notes',
        idempotencyKey: 'k-123',
        body: { titel: 'B', b: 2 },
        uitvoer: async () => ({ statusCode: 201, responseJson: { ok: true } }),
      });
    } catch (e) {
      conflictStatus = (e as { status?: number }).status || 0;
    }

    const routes = createApiV1SchrijfRoutes({
      resolveToken: async () => ({
        id: 'tok-1',
        ownerUserId: 'u1',
        scopes: ['crm.read', 'crm.write', 'notes.write'],
        prefix: '1234',
        expiresAt: Date.now() + 60_000,
        ruimte: 'prive',
      }),
      audit: async () => undefined,
      body: (b) => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {}),
      schrijfEnWebhooksVlagAan: async () => true,
      idempotentieStore: store,
      leesKluisOpen: () => false,
    });
    const crmLezen = await routes['GET /api/v1/crm'][0]({ event: { headers: {} }, query: {}, body: {} } as never);
    const crmSchrijven = await routes['POST /api/v1/crm'][0]({
      event: { headers: { 'Idempotency-Key': 'crm-key-1' } },
      query: {},
      body: { bewerking: 'klant', velden: { naam: 'Test' } },
    } as never);
    const techWeiger = await routes['GET /api/v1/crm'][0]({
      event: { headers: {} },
      query: { ruimte: 'technisch' },
      body: {},
    } as never);

    check(
      '/api/v1 захист: повторний Idempotency-Key не дублює запис, інше тіло дає 409, Sleutelkluis дає 423, ruimte=technisch дає 403',
      uitvoeringen === 1 &&
        !eerste.replayed &&
        herhaling.replayed &&
        conflictStatus === 409 &&
        (crmLezen as { statusCode: number }).statusCode === 423 &&
        (crmSchrijven as { statusCode: number }).statusCode === 423 &&
        (techWeiger as { statusCode: number }).statusCode === 403,
    );
  }

  // 5. OAuth 2.1 PKCE (S256), sealWithEnvKey AAD, атомарне одноразове споживання сесії та SSRF-охорона
  {
    const vorigeSleutel = process.env.TOTP_ENCRYPTION_KEY_V1;
    process.env.TOTP_ENCRYPTION_KEY_V1 = randomBytes(32).toString('hex');
    try {
      const pkce = genereerPkcePaar();
      const s256Ok = pkce.method === 'S256' && pkce.codeChallenge === berekenPkceS256(pkce.codeVerifier) && verifieerPkceS256(pkce.codeVerifier, pkce.codeChallenge);
      const env = verzegelCodeVerifierPakket('u1', 'prive', 'st-1', {
        cv: pkce.codeVerifier,
        verbindingId: 'conn-1',
        tokenEndpoint: 'https://mcp.example.com/token',
      });
      const open = ontzegelCodeVerifierPakket('u1', 'prive', 'st-1', env);
      let aadWeigert = false;
      try { ontzegelCodeVerifierPakket('u2', 'prive', 'st-1', env); } catch { aadWeigert = true; }

      const sessieStore = maakInGeheugenOauthSessieStore();
      const vaultGeheugen = new Map<string, string>();
      const vault: OauthVaultAdapter = {
        bewaar: async (uid, sn, v) => { vaultGeheugen.set(`${uid}:${sn}`, v); },
        lees: async (uid, sn) => vaultGeheugen.get(`${uid}:${sn}`) || '',
        verwijder: async (uid, sn) => vaultGeheugen.delete(`${uid}:${sn}`),
      };
      let ssrfBlocked = false;
      try {
        await startMcpOauthFlow({
          userId: 'u1',
          ruimte: 'prive',
          verbindingId: 'conn-1',
          mcpAdres: 'https://127.0.0.1/mcp',
          clientId: 'cid',
          redirectUri: 'https://mcp.tarasevych.com/oauth/cb',
        }, { hosts: ['127.0.0.1'], sessieStore, vlagCheck: async () => true });
      } catch {
        ssrfBlocked = true;
      }

      const start = await startMcpOauthFlow({
        userId: 'u1',
        ruimte: 'prive',
        verbindingId: 'conn-1',
        mcpAdres: 'https://mcp.example.com/sse',
        clientId: 'cid-1',
        redirectUri: 'https://mcp.tarasevych.com/oauth/cb',
        authorizationEndpoint: 'https://mcp.example.com/authorize',
        tokenEndpoint: 'https://mcp.example.com/token',
        revocationEndpoint: 'https://mcp.example.com/revoke',
      }, { hosts: ['mcp.example.com'], sessieStore, vlagCheck: async () => true });

      let gekoppeldeSleutel = '';
      const haler = async (_url: string, init: { body?: string }) => {
        if (_url.endsWith('/revoke')) return { status: 200, ok: true, json: async () => ({}) };
        const p = new URLSearchParams(init.body || '');
        if (p.get('grant_type') === 'authorization_code') {
          return {
            status: 200,
            ok: true,
            json: async () => ({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 3600 }),
          };
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({ access_token: 'at-2', refresh_token: 'rt-2', expires_in: 3600 }),
        };
      };

      const cb = await voltooiMcpOauthCallback({
        userId: 'u1',
        ruimte: 'prive',
        state: start.state,
        code: 'code-1',
      }, {
        hosts: ['mcp.example.com'],
        haler,
        sessieStore,
        vault,
        koppelSleutel: async (_u, _id, sn) => { gekoppeldeSleutel = sn; return true; },
        vlagCheck: async () => true,
      });

      let replayStatus = 0;
      try {
        await voltooiMcpOauthCallback({
          userId: 'u1',
          ruimte: 'prive',
          state: start.state,
          code: 'code-1',
        }, { hosts: ['mcp.example.com'], haler, sessieStore, vault, vlagCheck: async () => true });
      } catch (e) {
        replayStatus = (e as { status?: number }).status || 0;
      }

      const refresh = await vernieuwMcpOauthToken({
        userId: 'u1',
        verbindingId: 'conn-1',
        sleutelNaam: cb.sleutelNaam,
      }, { hosts: ['mcp.example.com'], haler, vault, vlagCheck: async () => true });

      const revoke = await trekMcpOauthTokenIn({
        userId: 'u1',
        verbindingId: 'conn-1',
        sleutelNaam: cb.sleutelNaam,
      }, {
        hosts: ['mcp.example.com'],
        haler,
        vault,
        koppelSleutel: async (_u, _id, sn) => { gekoppeldeSleutel = sn; return true; },
        vlagCheck: async () => true,
      });

      check(
        'OAuth 2.1 PKCE (S256): AAD захист, SSRF блок 127.0.0.1, обмін у vault, повторний state дає 409, refresh+revoke працюють',
        s256Ok &&
          open.cv === pkce.codeVerifier &&
          aadWeigert &&
          ssrfBlocked &&
          cb.ok &&
          replayStatus === 409 &&
          refresh.accessToken === 'at-2' &&
          revoke.opAfstandIngetrokken &&
          gekoppeldeSleutel === '',
      );
    } finally {
      if (vorigeSleutel === undefined) delete process.env.TOTP_ENCRYPTION_KEY_V1;
      else process.env.TOTP_ENCRYPTION_KEY_V1 = vorigeSleutel;
    }
  }

  // 6. Транзакційна шина подій та HMAC-SHA256 вебвиклики з 5-хвилинним вікном повтору і SSRF-блокуванням
  {
    let diepteGeblokkeerd = false;
    try {
      await publiceerGebeurtenis(
        async () => ({ rows: [], rowCount: 0 }),
        {
          userId: 'u1',
          ruimte: 'prive',
          gebeurtenisSoort: 'loop.test',
          bronDienst: 'api',
          diepte: MAX_KETEN_DIEPTE + 1,
        },
      );
    } catch (e) {
      diepteGeblokkeerd = (e as Error).message === 'LUS_DIEPTE_OVERSCHREDEN';
    }

    const body = JSON.stringify({ id: 'ev-1', soort: 'taak.opgeslagen' });
    const geheim = 'webhook-secret-test-key';
    const nuSec = 1_765_000_000;
    const header = signeerWebhookPayload(geheim, nuSec, body);
    const sigOk = verifieerWebhookSignature(geheim, header, body, nuSec + 60);
    const sigFout = verifieerWebhookSignature(geheim, `${header.slice(0, -4)}0000`, body, nuSec + 60);
    const replayVerlopen = verifieerWebhookSignature(geheim, header, body, nuSec + WEBHOOK_REPLAY_VENSTER_SEC + 5);
    const toekomstVerlopen = verifieerWebhookSignature(
      geheim,
      `t=${nuSec},v1=${createHmac('sha256', geheim).update(`${nuSec}.${body}`).digest('hex')}`,
      body,
      nuSec - WEBHOOK_REPLAY_VENSTER_SEC - 10,
    );

    const ssrfUrl = keurWebhookDoelUrl('https://10.0.0.5/hook');
    let ontvangenHeader = '';
    const vorigeSleutel = process.env.TOTP_ENCRYPTION_KEY_V1;
    process.env.TOTP_ENCRYPTION_KEY_V1 = randomBytes(32).toString('hex');
    try {
      const envModule = await import('../../backend/ecosysteem-webhooks');
      const geheimEnvelop = envModule.verzegelWebhookGeheim('u1', 'prive', 'wh-1', geheim);
      const aangemaaktOp = new Date().toISOString();
      const afgeleverd = await leverUitgaandeGebeurtenis(
        {
          id: 'ev-1',
          userId: 'u1',
          ruimte: 'prive',
          gebeurtenisSoort: 'taak.opgeslagen',
          bronDienst: 'tasks',
          bronUri: bouwMrUri({ ruimte: 'prive', dienst: 'bord', soort: 'taak', id: 'T-1' }),
          payload: { ok: true },
          idempotentieSleutel: '',
          ketenId: '00000000-0000-0000-0000-000000000001',
          diepte: 0,
          status: 'nieuw',
          pogingen: 0,
          aangemaaktOp,
          verwerktOp: null,
        },
        {
          id: 'wh-1',
          userId: 'u1',
          ruimte: 'prive',
          richting: 'uit',
          naam: 'Demo',
          doelUrl: 'https://hooks.example.com/mr',
          gebeurtenissen: ['taak.*'],
          actief: true,
          aangemaaktOp,
          geheimEnvelop,
        },
        {
          nowSec: nuSec,
          haler: async (_url, init) => {
            ontvangenHeader = init.headers['X-MijnRuimte-Signature'] || '';
            return { status: 200, ok: true };
          },
        },
      );
      check(
        'Event Bus & HMAC вебвиклики: глибина 0..5, timingSafeEqual підпис, відхилення > 5 хв, SSRF блок 10.0.0.5',
        diepteGeblokkeerd &&
          sigOk.ok &&
          !sigFout.ok &&
          !replayVerlopen.ok &&
          replayVerlopen.code === 'WEBHOOK_REPLAY_EXPIRED' &&
          !toekomstVerlopen.ok &&
          !ssrfUrl.ok &&
          afgeleverd.ok &&
          verifieerWebhookSignature(geheim, ontvangenHeader, JSON.stringify({
            id: 'ev-1',
            soort: 'taak.opgeslagen',
            ruimte: 'prive',
            bronDienst: 'tasks',
            bronUri: bouwMrUri({ ruimte: 'prive', dienst: 'bord', soort: 'taak', id: 'T-1' }),
            ketenId: '00000000-0000-0000-0000-000000000001',
            diepte: 0,
            aangemaaktOp,
            payload: { ok: true },
          }), nuSec).ok === true,
      );
      // Точна перевірка підпису на реально надісланому body
      const leverBody = await (async () => {
        let capBody = '';
        await leverUitgaandeGebeurtenis(
          {
            id: 'ev-2',
            userId: 'u1',
            ruimte: 'prive',
            gebeurtenisSoort: 'notitie.aangemaakt',
            bronDienst: 'notes',
            bronUri: 'mr://notes/n1',
            payload: { id: 'n1' },
            idempotentieSleutel: '',
            ketenId: '00000000-0000-0000-0000-000000000002',
            diepte: 1,
            status: 'nieuw',
            pogingen: 0,
            aangemaaktOp: '2026-12-07T00:00:00Z',
            verwerktOp: null,
          },
          {
            id: 'wh-1',
            userId: 'u1',
            ruimte: 'prive',
            richting: 'uit',
            naam: 'Demo',
            doelUrl: 'https://hooks.example.com/mr',
            gebeurtenissen: ['*'],
            actief: true,
            aangemaaktOp: '2026-12-07T00:00:00Z',
            geheimEnvelop,
          },
          {
            nowSec: nuSec,
            haler: async (_url, init) => {
              capBody = init.body;
              ontvangenHeader = init.headers['X-MijnRuimte-Signature'] || '';
              return { status: 200, ok: true };
            },
          },
        );
        return verifieerWebhookSignature(geheim, ontvangenHeader, capBody, nuSec).ok;
      })();
      check('Вихідний HMAC підпис X-MijnRuimte-Signature верифікується сервером-отримувачем', leverBody);
    } finally {
      if (vorigeSleutel === undefined) delete process.env.TOTP_ENCRYPTION_KEY_V1;
      else process.env.TOTP_ENCRYPTION_KEY_V1 = vorigeSleutel;
    }
  }

  // 7. Регресії Gate 1/2: vlaggen-резолвери, 4-сегментні mr:// URI, змішаний регістр scopes, x-ruimte, localhost. SSRF, GebeurtenisFout у webhooks/in, OAuth PKCE metadata
  {
    const vlagImportRe = /from ['"][./]*(?:\.\.\/)*(?:shared\/)?vlaggen['"]|from ['"]\.\/vlaggen['"]|from ['"]\.\.\/shared\/vlaggen['"]/;
    const bronBestanden = [
      'backend/connector-v2-ecosysteem.ts',
      'backend/mcp-klant-oauth.ts',
      'backend/api-v1-schrijven.ts',
      'backend/ecosysteem-webhooks.ts',
      'backend/ecosysteem-werkstromen.ts',
    ];
    const geenVlagImport = bronBestanden.every((f) => !vlagImportRe.test(readFileSync(f, 'utf8')));

    let resolversOk = false;
    try {
      zetConnectorV2EcoVlagResolver(null);
      zetMcpVolledigEcosysteemVlagVoorTest(null);
      zetMcpKlantOauthVlagResolver(null);
      zetMcpKlantOauthVlagVoorTest(null);
      const ecoUit = await isMcpVolledigEcosysteemAan('u1');
      const oauthUit = await isMcpKlantOauthAan('u1');
      zetConnectorV2EcoVlagResolver(async (uid) => uid === 'u1');
      zetMcpKlantOauthVlagResolver(async (uid) => uid === 'u1');
      const ecoAan = await isMcpVolledigEcosysteemAan('u1');
      const oauthAan = await isMcpKlantOauthAan('u1');
      zetMcpVolledigEcosysteemVlagVoorTest(async () => false);
      zetMcpKlantOauthVlagVoorTest(async () => false);
      const ecoTestWin = !(await isMcpVolledigEcosysteemAan('u1'));
      const oauthTestWin = !(await isMcpKlantOauthAan('u1'));
      resolversOk = !ecoUit && !oauthUit && ecoAan && oauthAan && ecoTestWin && oauthTestWin;
    } finally {
      zetConnectorV2EcoVlagResolver(null);
      zetMcpVolledigEcosysteemVlagVoorTest(null);
      zetMcpKlantOauthVlagResolver(null);
      zetMcpKlantOauthVlagVoorTest(null);
    }
    check('vlaggen-комплаєнс: модулі не імпортують vlaggen, а резолвери fail-closed за замовчуванням', geenVlagImport && resolversOk);

    const ecoBron = readFileSync('backend/connector-v2-ecosysteem.ts', 'utf8');
    const schrijfBron = readFileSync('backend/api-v1-schrijven.ts', 'utf8');
    const tweeSegRe = /mr:\/\/(?:notes|tasks|crm|files)\//;
    const vierSegVoorbeelden = [
      bouwMrUri({ ruimte: 'prive', dienst: 'notities', soort: 'notitie', id: 'n-1' }),
      bouwMrUri({ ruimte: 'prive', dienst: 'bord', soort: 'taak', id: 'T-1' }),
      bouwMrUri({ ruimte: 'prive', dienst: 'crm', soort: 'klant', id: 'c-1' }),
      bouwMrUri({ ruimte: 'prive', dienst: 'cloud', soort: 'bestand', id: 'f-1' }),
    ];
    const alleVierGeldig = vierSegVoorbeelden.every((u) => parseMrUri(u) !== null);
    let tweeSegFout = '';
    try {
      await publiceerGebeurtenis(
        async () => ({ rows: [], rowCount: 0 }),
        {
          userId: 'u1',
          ruimte: 'prive',
          gebeurtenisSoort: 'notitie.aangemaakt',
          bronDienst: 'notes',
          bronUri: 'mr://notes/n-1',
        },
      );
    } catch (e) {
      tweeSegFout = (e as Error).message;
    }
    check(
      'Канонічні 4-сегментні mr:// URI у connector-v2-ecosysteem та api-v1-schrijven (без mr://notes|tasks|crm|files)',
      !tweeSegRe.test(ecoBron)
        && !tweeSegRe.test(schrijfBron)
        && ecoBron.includes('bouwMrUri(')
        && schrijfBron.includes('bouwMrUri(')
        && alleVierGeldig
        && tweeSegFout === 'MR_URI_ONGELDIG',
    );

    const mixedCases = ['SITE.DEPLOY', 'Device.Command', 'Source.Write', 'Vault.Write'];
    let mixedForbiddenOk = true;
    for (const sc of mixedCases) {
      for (const flag of [false, true]) {
        try {
          normalizeScopes(['notes.read', sc], { schrijfEnWebhooksAan: flag });
          mixedForbiddenOk = false;
        } catch (e) {
          if ((e as Error).message !== 'API_TOKEN_SCOPE_FORBIDDEN') mixedForbiddenOk = false;
        }
      }
    }
    const headerTokRes = await resolveApiMachineToken({ headers: { 'x-ruimte': 'technisch' } }, {});
    const v1Routes = createApiV1SchrijfRoutes({
      resolveToken: async () => ({
        id: 'tok-1',
        ownerUserId: 'u1',
        scopes: ['crm.read'],
        prefix: '1234',
        expiresAt: Date.now() + 60_000,
        ruimte: 'prive',
      }),
      audit: async () => undefined,
      body: (b) => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {}),
      schrijfEnWebhooksVlagAan: async () => true,
      leesKluisOpen: () => true,
    });
    const headerRouteRes = (await v1Routes['GET /api/v1/crm'][0]({
      event: { headers: { 'x-ruimte': 'technisch' } },
      query: {},
      body: {},
    } as never)) as { statusCode: number; body?: string };
    check(
      'API PAT: змішаний регістр SITE.DEPLOY/Device.Command/Source.Write/Vault.Write дає API_TOKEN_SCOPE_FORBIDDEN, а заголовок x-ruimte: technisch дає 403 API_TOKEN_RUIMTE_FORBIDDEN',
      mixedForbiddenOk
        && 'errorCode' in headerTokRes
        && headerTokRes.errorCode === 'API_TOKEN_RUIMTE_FORBIDDEN'
        && headerTokRes.status === 403
        && headerRouteRes.statusCode === 403
        && String(headerRouteRes.body || '').includes('API_TOKEN_RUIMTE_FORBIDDEN'),
    );

    const localhostDot = keurWebhookDoelUrl('https://localhost./hook');
    const subLocalhost = keurWebhookDoelUrl('https://sub.localhost/hook');
    const subLocalhostDot = keurWebhookDoelUrl('https://sub.localhost./hook');
    check(
      'SSRF пре-валідація webhook URL блокує localhost., *.localhost і *.localhost.',
      !localhostDot.ok && localhostDot.code === 'WEBHOOK_SSRF_GEWEIGERD'
        && !subLocalhost.ok && subLocalhost.code === 'WEBHOOK_SSRF_GEWEIGERD'
        && !subLocalhostDot.ok && subLocalhostDot.code === 'WEBHOOK_SSRF_GEWEIGERD',
    );

    const vorigeSleutelIn = process.env.TOTP_ENCRYPTION_KEY_V1;
    process.env.TOTP_ENCRYPTION_KEY_V1 = randomBytes(32).toString('hex');
    try {
      const whId = '11111111-1111-4111-8111-111111111111';
      const whGeheim = 'inbound-secret-test';
      const whEnvelop = verzegelWebhookGeheim('u1', 'prive', whId, whGeheim);
      const whRoutes = createWebhookRoutes(
        async () => ({ errorCode: 'NO' }),
        {
          vlagCheck: async () => true,
          systeemQuery: async () => ({
            rows: [{
              id: whId,
              user_id: 'u1',
              ruimte: 'prive',
              richting: 'in',
              naam: 'Inkomend',
              gebeurtenissen: ['*'],
              geheim_envelop: whEnvelop,
              actief: true,
            }],
            rowCount: 1,
          }),
          inLadeFn: (async (_lade, werk) =>
            werk((async () => ({
              rows: [{
                id: '22222222-2222-4222-8222-222222222222',
                user_id: 'u1',
                ruimte: 'prive',
                gebeurtenis_soort: 'webhook.inkomend',
                bron_dienst: 'webhook',
                bron_uri: 'mr://prive/notities/notitie/n-1',
                payload: {},
                idempotentie_sleutel: null,
                keten_id: '33333333-3333-4333-8333-333333333333',
                diepte: 0,
                status: 'nieuw',
                pogingen: 0,
                volgende_poging_op: new Date().toISOString(),
                laatste_fout: '',
                aangemaakt_op: new Date().toISOString(),
                verwerkt_op: null,
              }],
              rowCount: 1,
            })) as never)) as typeof import('../../backend/ecosysteem-koppelingen').inLade,
        },
      );
      const roepIn = async (payloadObj: Record<string, unknown>) => {
        const rawStr = JSON.stringify(payloadObj);
        const sig = signeerWebhookPayload(whGeheim, Math.floor(Date.now() / 1000), rawStr);
        return (await whRoutes['POST /api/v1/webhooks/in/:id'][0]({
          event: { headers: { [WEBHOOK_SIGNATURE_HEADER]: sig }, body: rawStr },
          body: payloadObj,
          params: { id: whId },
          query: {},
        } as never)) as { statusCode: number; body?: string };
      };
      const badUriRes = await roepIn({ soort: 'webhook.inkomend', bronUri: 'mr://notes/n1' });
      const crossSpaceRes = await roepIn({ soort: 'webhook.inkomend', bronUri: 'mr://technisch/notities/notitie/n1' });
      const diepteRes = await roepIn({ soort: 'webhook.inkomend', diepte: MAX_KETEN_DIEPTE + 1 });
      const okInRes = await roepIn({ soort: 'webhook.inkomend', bronUri: 'mr://prive/notities/notitie/n-1', diepte: 0 });
      check(
        'POST /api/v1/webhooks/in/:id мапить GebeurtenisFout на 400/403/422 (ніколи 500)',
        badUriRes.statusCode === 400 && String(badUriRes.body || '').includes('MR_URI_ONGELDIG')
          && crossSpaceRes.statusCode === 403 && String(crossSpaceRes.body || '').includes('RUIMTE_KRUIS_WEIGERING')
          && diepteRes.statusCode === 422 && String(diepteRes.body || '').includes('LUS_DIEPTE_OVERSCHREDEN')
          && okInRes.statusCode === 202,
      );
    } finally {
      if (vorigeSleutelIn === undefined) delete process.env.TOTP_ENCRYPTION_KEY_V1;
      else process.env.TOTP_ENCRYPTION_KEY_V1 = vorigeSleutelIn;
    }

    const authMeta = externeMcpMogelijkheden.auth as Record<string, unknown>;
    check(
      'externeMcpMogelijkheden.auth відображає OAuth 2.1 PKCE S256 без суперечності oauth:false',
      authMeta.bearer === true
        && authMeta.oauth === true
        && authMeta.pkce === 'S256'
        && !('oauthOntbreekt' in authMeta),
    );
  }

  return einde();
}
