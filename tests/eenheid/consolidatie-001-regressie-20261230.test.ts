// Наскрізне регресійне та інтеграційне випробування консолідованого випуску CIMD-001 + CONNECT-001 (30.12.2026):
//   1. D1 + D2: сумісність 0394_connect_familie_v1.sql із controleerFunctievlaggen (VLAG-001) та повнота risicoUitleg (SEC-PAKKET-001).
//   2. Директива 7 + D3: гнучка адресна система дозволів служб (toegestaneDiensten) для запрошених родичів,
//      захист від підміни поля service через dienstVanApiPad / kijkerWacht (403 DIENST_TOEGANG_GEWEIGERD),
//      блокування транзитивного створення підродин та безпечна передача зміни оператора без автосхвалення сторонніх.
//   3. D4: загартування verbinden-mtg-koppelaar.ts — перехоплення помилки spawn ENOENT без падіння процесу,
//      очищення змінних середовища дочірнього процесу від секретів сервера та чесні режими lokaal_loopback / publiek (tg://proxy).
//   4. D5 + D6 + D7 + реальна PostgreSQL 18.6 (за наявності DATABASE_URL_APP і DATABASE_URL_SYSTEM):
//      відкликання операційних прав при втраті активу ('verloren'), очищення ролей при передаванні активу іншому власникові,
//      розмежування просторів 'prive' і 'technisch', перевірка згоди toestemming_relais та 8-стороння конкурентна гонитва T49.

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  dienstToegangControle,
  dienstVanApiPad,
  isDienstVrijApiPad,
  kijkerWacht,
} from '../../backend/kijker-alleen-lezen';
import { PUBLIEKE_ROUTES } from '../../server/platform/aanmeld-poort';
import {
  createVerbindenFamilieRoutes,
  type VerbindenGebruiker,
} from '../../backend/verbinden-familie';
import { verbindenHulpRoutes } from '../../backend/verbinden-hulp';
import {
  MTG_SLOT_POORT_MIN,
  MtgKoppelaarFout,
  bouwMtgVerbindingInfo,
  bouwVeiligeMtgKindOmgeving,
  startMtgSlot,
  stopAlleMtgSloten,
  zetMtgTestRunner,
} from '../../backend/verbinden-mtg-koppelaar';
import { json } from '../../server/platform/antwoord';
import { alsSysteem, metVerzoek, zetGebruiker, zetRuimte } from '../../server/platform/context';
import { closePool, getPool } from '../../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse, RouterRoutes } from '../../server/platform/router';
import { ACTIE_LABELS } from '../../shared/beheer-journaal';
import {
  GI_BYTES,
  leesConnectOverzichtAntwoord,
  normaliseerFamilieDiensten,
  standaardDienstenVoorConnectRol,
} from '../../shared/verbinden-familie-model';
import { weigeringRegel } from '../../shared/weigering-tekst';
import { accountRechten, dienstToegestaan } from '../../src/account-rechten';
import { checker } from './hulp/nep-google';

const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function maakNepCtx(body: Record<string, unknown> = {}): RouterContext {
  return {
    event: {
      headers: { host: 'connect.localhost' },
      requestContext: { http: { sourceIp: '127.0.0.1' } },
    },
    body,
    params: {},
    query: {},
  } as unknown as RouterContext;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('consolidatie-001-regressie-20261230');

  // =========================================================================
  // 1. D1 + D2 + D7 (статичні та оркестраційні інваріанти консолідованого пакета)
  // =========================================================================
  const mig0394 = readFileSync(resolve('migrations/0394_connect_familie_v1.sql'), 'utf8');
  const ontwikkelArchief = JSON.parse(
    readFileSync(resolve('orchestratie/ontwikkelarchieven/CONNECT-001.json'), 'utf8'),
  ) as {
    risicoUitleg?: Array<{ pad?: string; waaromUk?: string; waaromNl?: string }>;
  };
  const mcpOpslagSrc = readFileSync(resolve('backend/mcp-connector-opslag.ts'), 'utf8');
  const startSrc = readFileSync(resolve('server/start.ts'), 'utf8');

  const vlagInsertBlok = mig0394.match(/INSERT\s+INTO\s+app\.feature_flags[\s\S]*?;/i)?.[0] || '';
  const vlagWaarden = vlagInsertBlok.match(/VALUES\s*\(([\s\S]*?)\)\s*ON\s+CONFLICT/i)?.[1]?.trim() || '';
  const risicoPaden = new Set((ontwikkelArchief.risicoUitleg || []).map((x) => String(x.pad || '')));

  check(
    'D1 + D2 + D6 + D7: міграція 0394 відповідає правилу VLAG-001 (false, false), risicoUitleg покриває всі 3 файли deploy/*, мертвий SQL вилучено, а server/start.ts зупиняє слоти mtg при завершенні',
    /false\s*,\s*false\s*$/i.test(vlagWaarden)
      && mig0394.includes('toegestane_diensten text[] NOT NULL')
      && mig0394.includes('UNIQUE (ruimte, familie_eigenaar_id, user_id, rol)')
      && mig0394.includes("a.status IN ('actief', 'gepauzeerd')")
      && risicoPaden.has('deploy/installeer-app.sh')
      && risicoPaden.has('deploy/goedkeuring/webauthn-kern.mjs')
      && risicoPaden.has('deploy/mcp/server.mjs')
      && !mcpOpslagSrc.includes("interval '1 day'")
      && mcpOpslagSrc.includes("interval '1 hour'")
      && startSrc.includes('stopAlleMtgSloten')
      && Boolean(ACTIE_LABELS['owner.ecosysteem.verbinden.lid.diensten_bijgewerkt'])
      && Boolean(ACTIE_LABELS['owner.ecosysteem.verbinden.lid.ingetrokken'])
      && Boolean(weigeringRegel('DIENST_TOEGANG_GEWEIGERD'))
      && Boolean(weigeringRegel('ALLEEN_BEHEERDER_MAG_UITNODIGEN'))
      && Boolean(weigeringRegel('NIEUWE_OPERATOR_NIET_GOEDGEKEURD'))
      && Boolean(weigeringRegel('TOESTEMMING_RELAIS_VEREIST'))
      && Boolean(weigeringRegel('CONNECT_DIENST_NIET_TOEGESTAAN')),
  );

  // =========================================================================
  // 2. Директива 7: модель дозволів служб, клієнтські права та серверний диспетчер kijkerWacht
  // =========================================================================
  const standaardFamilie = standaardDienstenVoorConnectRol('familie');
  const standaardGastheer = standaardDienstenVoorConnectRol('gastheer');
  const genormaliseerdZonderExtra = normaliseerFamilieDiensten([], 'familie');
  const genormaliseerdMetMailCloud = normaliseerFamilieDiensten(['hub', 'mail', 'cloud', 'admin', 'mcp'], 'familie');

  const rechtenBeperkt = accountRechten({
    role: 'member',
    status: 'approved',
    accessLevel: 'full',
    toegestaneDiensten: ['connect', 'identity', 'hub'],
  });
  const rechtenOnbeperkt = accountRechten({
    role: 'member',
    status: 'approved',
    accessLevel: 'full',
    toegestaneDiensten: null,
  });

  check(
    'Директива 7 (модель і меню): запрошений родич типово отримує лише Connect, ID та Hub (+Huis для господаря), технічні служби admin/mcp відфільтровуються, а звичайні схвалені профілі (null) не обмежуються',
    JSON.stringify(standaardFamilie) === JSON.stringify(['connect', 'identity', 'hub'])
      && JSON.stringify(standaardGastheer) === JSON.stringify(['connect', 'identity', 'hub', 'huis'])
      && JSON.stringify(genormaliseerdZonderExtra) === JSON.stringify(['identity', 'connect'])
      && !genormaliseerdMetMailCloud.includes('admin' as never)
      && !genormaliseerdMetMailCloud.includes('mcp' as never)
      && genormaliseerdMetMailCloud.includes('mail')
      && genormaliseerdMetMailCloud.includes('cloud')
      && dienstToegestaan('connect', rechtenBeperkt, false) === true
      && dienstToegestaan('identity', rechtenBeperkt, false) === true
      && dienstToegestaan('hub', rechtenBeperkt, false) === true
      && dienstToegestaan('mail', rechtenBeperkt, false) === false
      && dienstToegestaan('cloud', rechtenBeperkt, false) === false
      && dienstToegestaan('ai', rechtenBeperkt, false) === false
      && dienstToegestaan('github', rechtenBeperkt, false) === false
      && dienstToegestaan('crm', rechtenBeperkt, false) === false
      && dienstToegestaan('huis', rechtenBeperkt, false) === false
      && dienstToegestaan('mail', rechtenOnbeperkt, false) === true
      && dienstToegestaan('cloud', rechtenOnbeperkt, false) === true,
  );

  // Перевірка диспетчера kijkerWacht + dienstToegangControle проти підміни поля service у тілі запиту
  let huidigTestProfiel: {
    id: string;
    role: string;
    status: string;
    accessLevel: string;
    toegestaneDiensten: string[] | null;
  } = {
    id: 'familielid-1',
    role: 'member',
    status: 'approved',
    accessLevel: 'full',
    toegestaneDiensten: ['connect', 'identity', 'hub'],
  };

  const proefRoutes: RouterRoutes = kijkerWacht({
    'POST /api/owner/session/bootstrap': [
      async (ctx) => {
        dienstToegangControle(huidigTestProfiel, String((ctx.body as Record<string, unknown>)?.service || 'mail'));
        return json({ ok: true });
      },
    ],
    'POST /api/owner/verbinden/overzicht': [
      async (ctx) => {
        dienstToegangControle(huidigTestProfiel, String((ctx.body as Record<string, unknown>)?.service || 'connect'));
        return json({ ok: true });
      },
    ],
    'POST /api/workspace/load': [
      async (ctx) => {
        dienstToegangControle(huidigTestProfiel, String((ctx.body as Record<string, unknown>)?.service || 'hub'));
        return json({ ok: true });
      },
    ],
    'POST /api/owner/cloud/items': [
      async (ctx) => {
        // Навіть якщо зловмисник передає service: 'connect' у тілі запиту до /api/owner/cloud/items!
        dienstToegangControle(huidigTestProfiel, String((ctx.body as Record<string, unknown>)?.service || 'connect'));
        return json({ ok: true });
      },
    ],
    'POST /api/owner/mail/postvak/lijst': [
      async (ctx) => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
    'POST /api/klantrelatiebeheer/overzicht': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/externe-mcp/lijst': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'hub');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/ai-rechten/google-toegang': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/ai-bevestiging/lijst': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/global-search': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
    'POST /api/bootstrap': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/social/overzicht': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'identity');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/telegram/beheer/overzicht': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'identity');
        return json({ ok: true });
      },
    ],
    'POST /api/owner/onbekend-nieuw-pad-bd0203': [
      async () => {
        dienstToegangControle(huidigTestProfiel, 'connect');
        return json({ ok: true });
      },
    ],
  });

  const roepProefRoute = async (sleutel: string, serviceInLijf = 'connect'): Promise<{ status: number; data: Record<string, unknown> }> => {
    const h = (proefRoutes[sleutel] as RouterMiddleware[])[0];
    const r = await h(maakNepCtx({ service: serviceInLijf }));
    return { status: r.statusCode, data: JSON.parse(r.body || '{}') as Record<string, unknown> };
  };

  const rBootstrap = await roepProefRoute('POST /api/owner/session/bootstrap', 'mail');
  const rConnect = await roepProefRoute('POST /api/owner/verbinden/overzicht', 'connect');
  const rHub = await roepProefRoute('POST /api/workspace/load', 'hub');
  const rCloudGeweigerd = await roepProefRoute('POST /api/owner/cloud/items', 'connect');
  const rMailGeweigerd = await roepProefRoute('POST /api/owner/mail/postvak/lijst', 'connect');
  const rCrmGeweigerd = await roepProefRoute('POST /api/klantrelatiebeheer/overzicht', 'connect');

  // Тепер власник надає родичу доступ до Пошти, але забирає Головну (hub)
  huidigTestProfiel = {
    ...huidigTestProfiel,
    toegestaneDiensten: ['connect', 'identity', 'mail'],
  };
  const rMailToegestaan = await roepProefRoute('POST /api/owner/mail/postvak/lijst', 'mail');
  const rHubNuGeweigerd = await roepProefRoute('POST /api/workspace/load', 'connect');
  const rExterneMcpGeweigerd = await roepProefRoute('POST /api/owner/externe-mcp/lijst', 'hub');
  const rAiRechtenGeweigerd = await roepProefRoute('POST /api/owner/ai-rechten/google-toegang', 'connect');
  const rAiBevestigingGeweigerd = await roepProefRoute('POST /api/owner/ai-bevestiging/lijst', 'connect');
  const rGlobalSearchGeweigerd = await roepProefRoute('POST /api/owner/global-search', 'connect');
  const rBootstrapHubGeweigerd = await roepProefRoute('POST /api/bootstrap', 'connect');
  const rSocialGeweigerd = await roepProefRoute('POST /api/owner/social/overzicht', 'identity');
  const rTgBeheerGeweigerd = await roepProefRoute('POST /api/owner/telegram/beheer/overzicht', 'identity');
  const rOnbekendFailClosed = await roepProefRoute('POST /api/owner/onbekend-nieuw-pad-bd0203', 'connect');

  const { handler } = await import('../../backend/index');
  const allePatronen: string[] = (handler as unknown as { patronen: string[] }).patronen || [];
  const nietGeklassificeerd = allePatronen.filter((p) => {
    if (p in PUBLIEKE_ROUTES) return false;
    const pad = p.replace(/^[A-Z]+\s+/, '');
    if (isDienstVrijApiPad(pad)) return false;
    return dienstVanApiPad(p) === null;
  });
  const indexBron = readFileSync(resolve('backend/index.ts'), 'utf8');

  check(
    'BD-02-02 + BD-02-03 (100 % покриття 1599 маршрутів і fail-closed): жодного некласифікованого маршруту, externe-mcp/ai-rechten/social/global-search/telegram-beheer та невідомі шляхи повертають 403 DIENST_TOEGANG_GEWEIGERD, а isConnectVlagAanVoorGebruiker враховує app.connect_actieven',
    allePatronen.length >= 1590
      && nietGeklassificeerd.length === 0
      && rExterneMcpGeweigerd.status === 403
      && rAiRechtenGeweigerd.status === 403
      && rAiBevestigingGeweigerd.status === 403
      && rGlobalSearchGeweigerd.status === 403
      && rBootstrapHubGeweigerd.status === 403
      && rSocialGeweigerd.status === 403
      && rTgBeheerGeweigerd.status === 403
      && rOnbekendFailClosed.status === 403
      && rOnbekendFailClosed.data.error === 'DIENST_TOEGANG_GEWEIGERD'
      && /FROM\s+app\.connect_actieven/.test(indexBron),
    `nietGeklassificeerd=${nietGeklassificeerd.join(',')}`,
  );

  check(
    'Директива 7 (серверний диспетчер kijkerWacht): родич із базовими правами отримує 403 DIENST_TOEGANG_GEWEIGERD на Cloud/Mail/CRM навіть при підміні service="connect", а після адресного оновлення прав зміни діють негайно',
    dienstVanApiPad('POST /api/owner/cloud/items') === 'cloud'
      && dienstVanApiPad('POST /api/workspace/load') === 'hub'
      && dienstVanApiPad('POST /api/owner/session/bootstrap') === null
      && rBootstrap.status === 200
      && rConnect.status === 200
      && rHub.status === 200
      && rCloudGeweigerd.status === 403
      && rCloudGeweigerd.data.error === 'DIENST_TOEGANG_GEWEIGERD'
      && rMailGeweigerd.status === 403
      && rMailGeweigerd.data.error === 'DIENST_TOEGANG_GEWEIGERD'
      && rCrmGeweigerd.status === 403
      && rCrmGeweigerd.data.error === 'DIENST_TOEGANG_GEWEIGERD'
      && rMailToegestaan.status === 200
      && rHubNuGeweigerd.status === 403
      && rHubNuGeweigerd.data.error === 'DIENST_TOEGANG_GEWEIGERD',
  );

  // =========================================================================
  // 3. D4: реальний spawn ENOENT без падіння сервера, ізоляція секретів env та tg://proxy
  // =========================================================================
  const origGeheimEnv = process.env.TEST_GEHEIME_SLEUTEL_VOOR_KIND;
  const origMtgPad = process.env.MR_CONNECT_MTG_PAD;
  const origPubHost = process.env.MR_CONNECT_PUBLIEK_HOST;
  const origPubBasis = process.env.MR_CONNECT_PUBLIEK_POORT_BASIS;

  try {
    process.env.TEST_GEHEIME_SLEUTEL_VOOR_KIND = 'mag-nooit-lekken-naar-kindproces';
    const veiligeEnv = bouwVeiligeMtgKindOmgeving('T:\\mijn-ruimte\\tijdelijke-bestanden\\connect-stand\\mtg');

    delete process.env.MR_CONNECT_PUBLIEK_HOST;
    delete process.env.MR_CONNECT_PUBLIEK_POORT_BASIS;
    const lokaalInfo = bouwMtgVerbindingInfo(MTG_SLOT_POORT_MIN, 'ee' + '11'.repeat(16) + '6c6f63616c686f7374');

    process.env.MR_CONNECT_PUBLIEK_HOST = 'edge.tarasevych.com';
    process.env.MR_CONNECT_PUBLIEK_POORT_BASIS = '24441';
    const publiekGeheim = 'ee' + '22'.repeat(16) + '6c6f63616c686f7374';
    const publiekInfo = bouwMtgVerbindingInfo(MTG_SLOT_POORT_MIN + 2, publiekGeheim);

    zetMtgTestRunner(null);
    process.env.MR_CONNECT_MTG_PAD =
      'T:\\mijn-ruimte\\tijdelijke-bestanden\\konsolidatie-20261230\\niet-bestaand-mtg-binair-bestand';
    let ontbreektFoutCode = '';
    let ontbreektFoutStatus = 0;
    try {
      await startMtgSlot({
        toegangId: 'proef-ontbreekt-slot',
        geheim: publiekGeheim,
        slotPoort: MTG_SLOT_POORT_MIN + 7,
      });
    } catch (err) {
      if (err instanceof MtgKoppelaarFout) {
        ontbreektFoutCode = err.code;
        ontbreektFoutStatus = err.status;
      }
    }

    // Реальний виклик spawn() на файлі, що існує, але не є виконуваним процесом -> асинхронна подія 'error' без падіння процесу і з затиранням .toml
    const nepMap = 'T:\\mijn-ruimte\\tijdelijke-bestanden\\konsolidatie-20261230\\mtg-proef';
    mkdirSync(nepMap, { recursive: true });
    const nepBinairPad = `${nepMap}\\niet-uitvoerbaar-bestand.exe`;
    writeFileSync(nepBinairPad, 'geen-geldig-pe-binair', 'utf8');
    process.env.MR_CONNECT_MTG_PAD = nepBinairPad;
    process.env.MR_CONNECT_MTG_MAP = `${nepMap}\\slots`;
    let spawnFoutCode = '';
    let spawnFoutStatus = 0;
    try {
      await startMtgSlot({
        toegangId: 'proef-spawn-error-slot',
        geheim: publiekGeheim,
        slotPoort: MTG_SLOT_POORT_MIN + 7,
      });
    } catch (err) {
      if (err instanceof MtgKoppelaarFout) {
        spawnFoutCode = err.code;
        spawnFoutStatus = err.status;
      }
    }
    const tomlGewist = !existsSync(`${nepMap}\\slots\\slot-${MTG_SLOT_POORT_MIN + 7}.toml`);
    rmSync(nepMap, { recursive: true, force: true });
    delete process.env.MR_CONNECT_MTG_MAP;

    check(
      'D4 (verbinden-mtg-koppelaar): відсутній бінарник дає 503 MTG_BINAIR_ONTBREEKT, реальний збій spawn перехоплюється через proces.on("error") як 503 MTG_NIET_BESCHIKBAAR зі знищенням .toml, секрети env очищено, а tg://proxy формується лише для зовнішнього хоста',
      veiligeEnv.TEST_GEHEIME_SLEUTEL_VOOR_KIND === undefined
        && veiligeEnv.DATABASE_URL === undefined
        && veiligeEnv.DATABASE_URL_SYSTEM === undefined
        && lokaalInfo.knooppuntBereik === 'lokaal_loopback'
        && lokaalInfo.tgProxyUrl === null
        && publiekInfo.knooppuntBereik === 'publiek'
        && publiekInfo.publiekPoort === 24443
        && publiekInfo.tgProxyUrl ===
          `tg://proxy?server=edge.tarasevych.com&port=24443&secret=${publiekGeheim}`
        && publiekInfo.tMeProxyUrl ===
          `https://t.me/proxy?server=edge.tarasevych.com&port=24443&secret=${publiekGeheim}`
        && ontbreektFoutCode === 'MTG_BINAIR_ONTBREEKT'
        && ontbreektFoutStatus === 503
        && spawnFoutCode === 'MTG_NIET_BESCHIKBAAR'
        && spawnFoutStatus === 503
        && tomlGewist === true,
    );
  } finally {
    await stopAlleMtgSloten();
    if (origGeheimEnv === undefined) delete process.env.TEST_GEHEIME_SLEUTEL_VOOR_KIND;
    else process.env.TEST_GEHEIME_SLEUTEL_VOOR_KIND = origGeheimEnv;
    if (origMtgPad === undefined) delete process.env.MR_CONNECT_MTG_PAD;
    else process.env.MR_CONNECT_MTG_PAD = origMtgPad;
    if (origPubHost === undefined) delete process.env.MR_CONNECT_PUBLIEK_HOST;
    else process.env.MR_CONNECT_PUBLIEK_HOST = origPubHost;
    if (origPubBasis === undefined) delete process.env.MR_CONNECT_PUBLIEK_POORT_BASIS;
    else process.env.MR_CONNECT_PUBLIEK_POORT_BASIS = origPubBasis;
  }

  // =========================================================================
  // 4. Канонічний розбір відповіді leesConnectOverzichtAntwoord та публічний /api/verbinden/status (D7)
  // =========================================================================
  const statusHandler = (verbindenHulpRoutes['GET /api/verbinden/status'] as RouterMiddleware[])[0];
  const statusAntw = await statusHandler(maakNepCtx());
  const statusJson = JSON.parse(statusAntw.body || '{}') as Record<string, unknown>;

  const gelezenOverzicht = leesConnectOverzichtAntwoord(
    {
      ok: true,
      rol: 'eigenaar',
      familieEigenaarId: 'u-eig-1',
      periodeSleutel: '2026-12',
      knooppuntVerbonden: true,
      knooppuntId: 'EB-01',
      quotaStatus: 'beschikbaar',
      quota: {
        periodeSleutel: '2026-12',
        limietBytes: 50 * GI_BYTES,
        gereserveerdBytes: 0,
        verbruiktBytes: 10 * GI_BYTES,
        beschikbaarBytes: 40 * GI_BYTES,
      },
      leden: [
        {
          id: 'lid-1',
          userId: 'u-lid-1',
          rol: 'gastheer',
          status: 'actief',
          uitnodigingEmail: 'gastheer@voorbeeld.org',
          toegestaneDiensten: ['connect', 'identity', 'hub', 'huis'],
        },
      ],
    },
    '2026-12',
    { id: 'u-eig-1', role: 'owner' },
  );

  check(
    'Етап 4 + D7: GET /api/verbinden/status повертає булеве familieIngeschakeld, а спільний leesConnectOverzichtAntwoord канонічно розбирає огляд і дозволені служби',
    statusAntw.statusCode === 200
      && statusJson.dienst === 'connect'
      && typeof statusJson.familieIngeschakeld === 'boolean'
      && gelezenOverzicht.rol === 'eigenaar'
      && gelezenOverzicht.quota?.beschikbaarBytes === 40 * GI_BYTES
      && gelezenOverzicht.familieLeden.length === 1
      && gelezenOverzicht.familieLeden[0].toegestaneDiensten.includes('huis'),
  );

  // =========================================================================
  // 5. Реальна інтеграційна перевірка на живій PostgreSQL 18.6 (D3, D5, D6, D7, Директива 7, T49)
  // =========================================================================
  const heeftEchtePg = Boolean(process.env.DATABASE_URL_APP && process.env.DATABASE_URL_SYSTEM);
  if (heeftEchtePg) {
    const sysPool = getPool('systeem');
    const appPool = getPool('app');

    // 5.1 Перевірка pg_class та pg_roles на живій PostgreSQL
    const rlsRes = await sysPool.query(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relname ~ '^connect_' AND c.relkind = 'r'
       ORDER BY c.relname ASC
    `);
    const appRolRes = await appPool.query(`
      SELECT current_user AS rol, r.rolsuper, r.rolbypassrls
        FROM pg_roles r
       WHERE r.rolname = current_user
    `);

    check(
      'Жива PostgreSQL 18.6 (RLS): усі 10/10 таблиць app.connect_* мають relrowsecurity=true І relforcerowsecurity=true, а роль mijnruimte_app працює без SUPERUSER і без BYPASSRLS',
      rlsRes.rows.length === 10
        && rlsRes.rows.every((r) => r.relrowsecurity === true && r.relforcerowsecurity === true)
        && appRolRes.rows[0]?.rol === 'mijnruimte_app'
        && appRolRes.rows[0]?.rolsuper === false
        && appRolRes.rows[0]?.rolbypassrls === false,
    );

    // 5.2 Живі маршрути Connect проти реальної PostgreSQL 18.6 (D3, D5, D6, D7, Директива 7, T49)
    const suffix = randomUUID().slice(0, 8);
    const eigId = `pg-eig-${suffix}`;
    const lidId = `pg-lid-${suffix}`;
    const gastId = `pg-gast-${suffix}`;
    const opAId = `pg-opa-${suffix}`;
    const pendingOpId = `pg-op-pending-${suffix}`;
    const vreemdeApprovedId = `pg-vreemd-${suffix}`;
    const nieuwEigId = `pg-nieuweig-${suffix}`;

    const maakPgGebruiker = async (
      id: string,
      email: string,
      role: 'owner' | 'admin' | 'member',
      status: 'approved' | 'pending',
    ) => {
      await sysPool.query(
        `INSERT INTO app.records (tbl, id, data)
         VALUES ('users', $1, $2::jsonb)
         ON CONFLICT (tbl, id) DO UPDATE SET data = EXCLUDED.data`,
        [
          id,
          JSON.stringify({
            id,
            email,
            name: id,
            role,
            status,
            accessLevel: 'full',
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }),
        ],
      );
    };

    await maakPgGebruiker(eigId, `${eigId}@voorbeeld.org`, 'admin', 'approved');
    await maakPgGebruiker(lidId, `${lidId}@voorbeeld.org`, 'member', 'pending');
    await maakPgGebruiker(gastId, `${gastId}@voorbeeld.org`, 'member', 'pending');
    await maakPgGebruiker(opAId, `${opAId}@voorbeeld.org`, 'member', 'pending');
    await maakPgGebruiker(pendingOpId, `${pendingOpId}@voorbeeld.org`, 'member', 'pending');
    await maakPgGebruiker(vreemdeApprovedId, `${vreemdeApprovedId}@voorbeeld.org`, 'member', 'approved');
    await maakPgGebruiker(nieuwEigId, `${nieuwEigId}@voorbeeld.org`, 'admin', 'approved');

    let actieveUid = eigId;
    let actieveDienst = 'connect';
    const directeVlagSet = new Set<string>([eigId, nieuwEigId]);

    const leesVersGebruiker = async (uid: string): Promise<VerbindenGebruiker> => {
      const r = await sysPool.query(
        `SELECT data FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1`,
        [uid],
      );
      const d = (r.rows[0]?.data || {}) as Record<string, unknown>;
      return {
        id: uid,
        email: String(d.email || ''),
        name: String(d.name || uid),
        role: String(d.role || 'member'),
        status: String(d.status || 'pending'),
        accessLevel: String(d.accessLevel || 'full'),
        toegestaneDiensten: Array.isArray(d.toegestaneDiensten)
          ? (d.toegestaneDiensten as string[])
          : null,
        connectUitnodigingGoedgekeurd: Boolean(d.connectUitnodigingGoedgekeurd),
      };
    };

    const pgRoutes = createVerbindenFamilieRoutes({
      requireSession: async () => ({
        service: actieveDienst,
        user: await leesVersGebruiker(actieveUid),
      }),
      vlagDirectAan: async (u) => directeVlagSet.has(u.id),
      vlagAan: async (u) => {
        if (directeVlagSet.has(u.id)) return true;
        const lid = await sysPool.query(
          `SELECT familie_eigenaar_id FROM app.connect_familie_leden
            WHERE user_id = $1 AND status = 'actief'`,
          [u.id],
        );
        if (lid.rows.some((r) => directeVlagSet.has(String(r.familie_eigenaar_id)))) return true;
        const act = await sysPool.query(
          `SELECT eigenaar_user_id FROM app.connect_actieven
            WHERE status IN ('actief', 'gepauzeerd')
              AND (gastheer_user_id = $1 OR operator_user_id = $1 OR betaler_user_id = $1)`,
          [u.id],
        );
        return act.rows.some((r) => directeVlagSet.has(String(r.eigenaar_user_id)));
      },
      audit: async () => undefined,
    });

    const roepPg = async (
      sleutel: string,
      uid: string,
      body: Record<string, unknown> = {},
      opties: { dienst?: string; ruimte?: 'prive' | 'technisch' } = {},
    ): Promise<{ status: number; data: Record<string, any> }> => {
      const h = (pgRoutes[sleutel] as RouterMiddleware[])[0];
      const uitvoeren = async () => {
        actieveUid = uid;
        actieveDienst = opties.dienst ?? 'connect';
        const r: RouterResponse = await h(maakNepCtx(body));
        return { status: r.statusCode, data: JSON.parse(r.body || '{}') as Record<string, any> };
      };
      return metVerzoek(sleutel, async () => {
        zetGebruiker(uid, opties.dienst ?? 'connect');
        zetRuimte(opties.ruimte === 'technisch' ? 'technisch' : 'prive');
        return uitvoeren();
      });
    };

    try {
      // D6: відхилення недозволеного контексту служби (наприклад, mail або mcp)
      const fouteDienst = await roepPg('POST /api/owner/verbinden/overzicht', eigId, {}, { dienst: 'mail' });

      // Директива 7 + D3: запрошення родича, прийняття, перевірка мінімальних прав та блокування підродини
      const uitLid = await roepPg('POST /api/owner/verbinden/familie/uitnodigen', eigId, {
        email: `${lidId}@voorbeeld.org`,
        rol: 'familie',
      });
      const aanvLid = await roepPg('POST /api/verbinden/familie/aanvaarden', lidId, {
        uitnodigingCode: uitLid.data.uitnodigingCode,
      });
      const lidNaAanvaarden = await leesVersGebruiker(lidId);

      // Запрошений родич намагається створити власну підродину або запросити третього учасника -> 403!
      const pogingSubUitnodiging = await roepPg('POST /api/owner/verbinden/familie/uitnodigen', lidId, {
        email: 'derde@voorbeeld.org',
        rol: 'familie',
      });
      const pogingSubPool = await roepPg('POST /api/owner/verbinden/quota/instellen', lidId, {
        familieEigenaarId: lidId,
        periodeSleutel: '2026-12',
        limietBytes: 10 * GI_BYTES,
      });
      const pogingSubOverzicht = await roepPg('POST /api/owner/verbinden/overzicht', lidId, {
        familieEigenaarId: lidId,
      });

      // D7: видача доступу в режимі relais без згоди toestemming_relais -> 403 TOESTEMMING_RELAIS_VEREIST, зі згодою -> 200
      const relaisZonderToestemming = await roepPg('POST /api/owner/verbinden/toegang/uitgeven', lidId, {
        apparaatNaam: 'Телефон ретрансляції',
        relais: true,
        startSlot: false,
      });
      await roepPg('POST /api/owner/verbinden/familie/toestemming', lidId, {
        relais: true,
      });
      const relaisMetToestemming = await roepPg('POST /api/owner/verbinden/toegang/uitgeven', lidId, {
        apparaatNaam: 'Телефон ретрансляції',
        relais: true,
        startSlot: false,
      });

      // Директива 7: власник адресно відкриває родичу Пошту й Хмару, потім звужує перелік, а потім відкликає участь
      const lidRijId = String(aanvLid.data.lid.id);
      const dienstenUitbreiden = await roepPg('POST /api/owner/verbinden/familie/diensten', eigId, {
        lidId: lidRijId,
        toegestaneDiensten: ['hub', 'mail', 'cloud'],
      });
      const lidMetMailCloud = await leesVersGebruiker(lidId);

      const dienstenInperken = await roepPg('POST /api/owner/verbinden/familie/diensten', eigId, {
        lidId: lidRijId,
        toegestaneDiensten: [],
      });
      const lidZonderHub = await leesVersGebruiker(lidId);

      check(
        'Жива PostgreSQL 18.6 (D3 + D6 + D7 + Директива 7): запрошений родич отримує лише мінімальні служби, не може створити підродину, режим relais вимагає згоди, а власник гнучко розширює й звужує служби',
        fouteDienst.status === 403
          && fouteDienst.data.error === 'CONNECT_DIENST_NIET_TOEGESTAAN'
          && aanvLid.status === 200
          && JSON.stringify(lidNaAanvaarden.toegestaneDiensten) === JSON.stringify(['identity', 'connect', 'hub'])
          && lidNaAanvaarden.connectUitnodigingGoedgekeurd === true
          && pogingSubUitnodiging.status === 403
          && pogingSubUitnodiging.data.error === 'ALLEEN_BEHEERDER_MAG_UITNODIGEN'
          && pogingSubPool.status === 403
          && pogingSubPool.data.error === 'ALLEEN_FAMILIE_EIGENAAR'
          && pogingSubOverzicht.status === 403
          && pogingSubOverzicht.data.error === 'FAMILIE_TOEGANG_GEWEIGERD'
          && relaisZonderToestemming.status === 403
          && relaisZonderToestemming.data.error === 'TOESTEMMING_RELAIS_VEREIST'
          && relaisMetToestemming.status === 200
          && dienstenUitbreiden.status === 200
          && Boolean(lidMetMailCloud.toegestaneDiensten?.includes('mail'))
          && Boolean(lidMetMailCloud.toegestaneDiensten?.includes('cloud'))
          && dienstenInperken.status === 200
          && JSON.stringify(lidZonderHub.toegestaneDiensten) === JSON.stringify(['identity', 'connect']),
      );

      // Відкликання участі родича власником прибирає 'connect' із toegestaneDiensten
      const intrekLid = await roepPg('POST /api/owner/verbinden/familie/lid/intrekken', eigId, {
        lidId: lidRijId,
      });
      const lidNaIntrekken = await leesVersGebruiker(lidId);

      // D5: актив Edge Box з господарем gastId (без рядка в connect_familie_leden) -> після втрати ('verloren') RLS припиняє операційні права,
      // а при передаванні іншому власникові ролі попередньої родини очищаються!
      await alsSysteem(async () => {
        await sysPool.query(
          `UPDATE app.records SET data = data || '{"status":"approved"}'::jsonb WHERE tbl = 'users' AND id = $1`,
          [gastId],
        );
      });
      const actief1 = await roepPg('POST /api/owner/verbinden/actief/bewaren', eigId, {
        naam: 'Edge Box Тест-1',
        serieCode: `EB-VERLIES-${suffix}`,
        gastheerUserId: gastId,
      });
      const pauzeVoorVerlies = await roepPg('POST /api/owner/verbinden/knooppunt/pauze', gastId, {
        knooppuntId: `EB-VERLIES-${suffix}`,
        reden: 'Пауза до втрати',
        hervat: true,
      });
      const verliesMelding = await roepPg('POST /api/owner/verbinden/actief/verlies', gastId, {
        actiefId: actief1.data.actief.id,
        reden: 'Фізична втрата пристрою',
      });
      const overzichtNaVerlies = await roepPg('POST /api/owner/verbinden/overzicht', gastId, {
        familieEigenaarId: eigId,
      });

      const actief2 = await roepPg('POST /api/owner/verbinden/actief/bewaren', eigId, {
        naam: 'Edge Box Тест-2',
        serieCode: `EB-OVERDRACHT-${suffix}`,
        gastheerUserId: gastId,
        betalerUserId: gastId,
        operatorUserId: vreemdeApprovedId,
      });
      const overdrachtActief = await roepPg('POST /api/owner/verbinden/actief/overdragen', eigId, {
        actiefId: actief2.data.actief.id,
        nieuweEigenaarUserId: nieuwEigId,
      });

      // D3 (/operator/overdracht): заборона передачі зміни несхваленому pendingOpId або сторонньому vreemdeApprovedId від оператора
      const uitOpA = await roepPg('POST /api/owner/verbinden/familie/uitnodigen', eigId, {
        email: `${opAId}@voorbeeld.org`,
        rol: 'operator',
      });
      await roepPg('POST /api/verbinden/familie/aanvaarden', opAId, {
        uitnodigingCode: uitOpA.data.uitnodigingCode,
      });
      await roepPg('POST /api/owner/verbinden/quota/instellen', eigId, {
        periodeSleutel: '2026-12',
        limietBytes: 80 * GI_BYTES,
      });
      const opZicht = await roepPg('POST /api/owner/verbinden/operator/zicht', opAId, {});
      const sha = String(opZicht.data.balansSha256 || '');

      const overdrachtNaarPending = await roepPg('POST /api/owner/verbinden/operator/overdracht', eigId, {
        nieuweOperatorUserId: pendingOpId,
        verwachteBalansSha256: sha,
      });
      const pendingStatusNaPoging = await leesVersGebruiker(pendingOpId);
      const overdrachtDoorOpNaarVreemde = await roepPg('POST /api/owner/verbinden/operator/overdracht', opAId, {
        nieuweOperatorUserId: vreemdeApprovedId,
        verwachteBalansSha256: sha,
      });

      // D6: незалежність просторів 'prive' та 'technisch' у connect_familie_leden
      const uitTech = await roepPg(
        'POST /api/owner/verbinden/familie/uitnodigen',
        eigId,
        { email: `${vreemdeApprovedId}@voorbeeld.org`, rol: 'familie' },
        { ruimte: 'technisch' },
      );
      const uitPrive = await roepPg(
        'POST /api/owner/verbinden/familie/uitnodigen',
        eigId,
        { email: `${vreemdeApprovedId}@voorbeeld.org`, rol: 'familie' },
        { ruimte: 'prive' },
      );

      // BD-02-01: звичайний схвалений member з toegestaneDiensten=null без членства у родині іншого власника НЕ може стати 'eigenaar' власної підродини!
      const losseMemberId = `pg-losse-member-${suffix}`;
      await maakPgGebruiker(losseMemberId, `${losseMemberId}@voorbeeld.org`, 'member', 'approved');
      directeVlagSet.add(losseMemberId);
      const pogingLosseMemberPool = await roepPg('POST /api/owner/verbinden/quota/instellen', losseMemberId, {
        periodeSleutel: '2026-12',
        limietBytes: 10 * GI_BYTES,
      });
      const pogingLosseMemberZelfEig = await roepPg('POST /api/owner/verbinden/overzicht', losseMemberId, {
        familieEigenaarId: losseMemberId,
      });
      await sysPool.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [losseMemberId]);

      // T49: 8-стороння одночасна гонитва за останні 10 GiB на живій PostgreSQL 18.6 під SELECT ... FOR UPDATE
      const racePeriode = '2026-11';
      await roepPg('POST /api/owner/verbinden/quota/instellen', eigId, {
        periodeSleutel: racePeriode,
        limietBytes: 10 * GI_BYTES,
      });
      const achtPogingen = await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          roepPg('POST /api/owner/verbinden/quota/reserveren', eigId, {
            periodeSleutel: racePeriode,
            idempotencySleutel: `race-t49-${suffix}-${idx}`,
            bytes: 10 * GI_BYTES,
            knooppuntId: 'EB-RACE-01',
          }),
        ),
      );
      const winnaars = achtPogingen.filter((x) => x.status === 200);
      const verliezers = achtPogingen.filter(
        (x) => x.status === 409 && x.data.error === 'QUOTA_BEREIKT',
      );
      const winnaarIdx = achtPogingen.findIndex((x) => x.status === 200);
      const herhalingWinnaar = await roepPg('POST /api/owner/verbinden/quota/reserveren', eigId, {
        periodeSleutel: racePeriode,
        idempotencySleutel: `race-t49-${suffix}-${winnaarIdx}`,
        bytes: 10 * GI_BYTES,
        knooppuntId: 'EB-RACE-01',
      });

      check(
        'Жива PostgreSQL 18.6 (D3 + D5 + D6 + T49): втрата активу скасовує роль господаря, передавання очищає ролі, /operator/overdracht не схвалює pending, простори prive/technisch ізольовані, а 8-стороння гонитва T49 дає рівно 1×200 і 7×409',
        intrekLid.status === 200
          && JSON.stringify(lidNaIntrekken.toegestaneDiensten) === JSON.stringify(['identity'])
          && pauzeVoorVerlies.status === 200
          && verliesMelding.status === 200
          && verliesMelding.data.actief.status === 'verloren'
          && overzichtNaVerlies.status === 404 // vlagAan стає false після втрати єдиного активу!
          && overdrachtActief.status === 200
          && overdrachtActief.data.actief.eigenaarUserId === nieuwEigId
          && overdrachtActief.data.actief.gastheerUserId === null
          && overdrachtActief.data.actief.betalerUserId === null
          && overdrachtActief.data.actief.operatorUserId === null
          && overdrachtNaarPending.status === 403
          && overdrachtNaarPending.data.error === 'NIEUWE_OPERATOR_NIET_GOEDGEKEURD'
          && pendingStatusNaPoging.status === 'pending'
          && overdrachtDoorOpNaarVreemde.status === 403
          && overdrachtDoorOpNaarVreemde.data.error === 'NIEUWE_OPERATOR_NIET_GOEDGEKEURD'
          && uitTech.status === 200
          && uitPrive.status === 200
          && uitTech.data.lid.id !== uitPrive.data.lid.id
          && pogingLosseMemberPool.status === 403
          && pogingLosseMemberPool.data.error === 'FAMILIE_TOEGANG_GEWEIGERD'
          && pogingLosseMemberZelfEig.status === 403
          && pogingLosseMemberZelfEig.data.error === 'FAMILIE_TOEGANG_GEWEIGERD'
          && winnaars.length === 1
          && verliezers.length === 7
          && herhalingWinnaar.status === 200
          && herhalingWinnaar.data.herhaald === true
          && herhalingWinnaar.data.quota.gereserveerdBytes === 10 * GI_BYTES
          && herhalingWinnaar.data.quota.beschikbaarBytes === 0,
      );
    } finally {
      await sysPool.query(
        `DELETE FROM app.connect_quota_pools WHERE user_id = ANY($1::text[])`,
        [[eigId, nieuwEigId]],
      );
      await sysPool.query(
        `DELETE FROM app.connect_toegangen WHERE familie_eigenaar_id = ANY($1::text[])`,
        [[eigId, nieuwEigId]],
      );
      await sysPool.query(
        `DELETE FROM app.connect_knooppunt_pauzes WHERE familie_eigenaar_id = ANY($1::text[])`,
        [[eigId, nieuwEigId]],
      );
      await sysPool.query(
        `DELETE FROM app.connect_actieven WHERE eigenaar_user_id = ANY($1::text[])`,
        [[eigId, nieuwEigId]],
      );
      await sysPool.query(
        `DELETE FROM app.connect_familie_leden WHERE familie_eigenaar_id = ANY($1::text[])`,
        [[eigId, nieuwEigId]],
      );
      await sysPool.query(
        `DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])`,
        [[eigId, lidId, gastId, opAId, pendingOpId, vreemdeApprovedId, nieuwEigId]],
      );
      await closePool();
    }
  }

  // =========================================================================
  // 6. Перевірка LF (\n), відсутності BOM та мовного закону на всіх консолідованих файлах
  // =========================================================================
  const bestanden = [
    'migrations/0394_connect_familie_v1.sql',
    'migrations/rechten.sql',
    'server/start.ts',
    'backend/verbinden-mtg-koppelaar.ts',
    'backend/verbinden-hulp.ts',
    'backend/verbinden-familie.ts',
    'backend/kijker-alleen-lezen.ts',
    'backend/mcp-connector-opslag.ts',
    'backend/mcp-cimd.ts',
    'backend/mcp-connector.ts',
    'backend/index.ts',
    'shared/verbinden-familie-model.ts',
    'shared/weigering-tekst.ts',
    'shared/beheer-journaal.ts',
    'src/account-rechten.ts',
    'src/App.tsx',
    'src/VerenigdDienstApp.tsx',
    'src/verbinden/VerbindenFamiliePagina.tsx',
    'orchestratie/taken/CONNECT-001.json',
    'orchestratie/ontwikkelarchieven/CONNECT-001.json',
    'tests/eenheid/consolidatie-001-regressie-20261230.test.ts',
  ];
  const crlf = bestanden.filter((p) => readFileSync(resolve(p), 'utf8').includes('\r\n'));
  const bom = bestanden.filter((p) => readFileSync(resolve(p), 'utf8').charCodeAt(0) === 0xfeff);
  const ru = bestanden.filter((p) => RU_RE.test(readFileSync(resolve(p), 'utf8')));

  check(
    'Інженерні інваріанти Windows та мовний закон: усі консолідовані файли мають 0 CRLF, 0 BOM і 0 заборонених літер',
    crlf.length === 0 && bom.length === 0 && ru.length === 0,
    `crlf=${crlf.join(',')}; bom=${bom.join(',')}; ru=${ru.join(',')}`,
  );

  return einde();
}
