// Модульне випробування служби «Connect для родини» (CONNECT-001, 30.12.2026):
//   1. Розпізнавання окремої 12-ї служби 'connect' (connect.tarasevych.com та connect.localhost), захист системного хоста
//      від захоплення користувацьким контейнером (app-domein), маршрутизація власних доменів у режимах А, Б, В (uk/nl)
//      та повне відокремлення від mcp.tarasevych.com/verbinden (T02, T17).
//   2. Покриття всіх 10 таблиць 0394_connect_familie_v1.sql у плані стирання облікового запису (dekking === 'wissen')
//      із збереженням чужого фізичного обладнання власника при видаленні господаря, платника чи оператора (T23, T59).
//   3. Предметні інваріанти shared/verbinden-familie-model.ts (T13, T18, T20, T22, T36, T37, T50).
//   4. Безскриптовість, двомовність (#uk/#nl), самодостатні стилі та точний SHA-256 CSP автономної довідки /verbinden-hulp (T01).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { domainToASCII } from 'node:url';
import vm from 'node:vm';
import { bouwServiceHosts } from '../../backend/uitrol-identiteit';
import {
  VERBINDEN_HULP_OFFLINE_CSS,
  bouwVerbindenHulpHtml,
  bouwVerbindenHulpStyleCsp,
  verbindenHulpRoutes,
} from '../../backend/verbinden-hulp';
import { dekking, wisOpdrachten } from '../../shared/account-wissen';
import { leesDomeinVoorstel, siteHosts } from '../../shared/app-domein';
import { dienstVanHostnaam } from '../../shared/dienst-hostnaam';
import {
  adresVoor,
  bouwDomeinKaart,
  herkenAdres,
  type EigenDomeinRij,
  type EigenDomeinRouteRij,
} from '../../shared/eigen-domeinen-model';
import {
  CONNECT_FAMILIE_VLAG,
  CONNECT_MODULEN_CATALOGUS,
  CONNECT_MOTOR_CATALOGUS,
  CONNECT_VOORWAARDEN_GRAAF,
  GB_DECIMAAL_BYTES,
  GI_BYTES,
  PLATFORM_VERGOEDING_BPS,
  REGIO_MIN_KNOOPPUNTEN,
  SAMENGEVOEGD_REGIO_CODE,
  aggregeerRegioVoordeel,
  bepaalMotorCapabilities,
  controleerConnectVoorwaarden,
  filterGeverifieerdeMotoren,
  filterOndersteundeModulen,
  isVoorwaardenGraafAcyclisch,
  normaliseerPeriodeSleutel,
  rekenVerkeerDrieLagen,
} from '../../shared/verbinden-familie-model';
import type { RouterContext, RouterHandler } from '../../server/platform/router';
import { checker } from './hulp/nep-google';

const A = (d: string) => domainToASCII(d);

function laadCanoniekRuntime() {
  const bron = readFileSync(resolve('public/canonical-service.js'), 'utf8');
  const leeg: unknown = new Proxy(
    function leegFn() {
      /* порожня заглушка середовища оглядача */
    },
    {
      get: (_d, k) =>
        k === Symbol.iterator
          ? function* () {
              /* порожній ітератор */
            }
          : k === Symbol.toPrimitive
            ? () => ''
            : k === 'then'
              ? undefined
              : leeg,
      apply: () => leeg,
      construct: () => leeg as object,
      set: () => true,
    },
  );
  const opgeslagen: Record<string | symbol, unknown> = {};
  const venster = new Proxy(opgeslagen, {
    get: (o, k) => (k in o ? o[k] : leeg),
    set: (o, k, v) => {
      o[k] = v;
      return true;
    },
  });
  vm.runInContext(
    bron,
    vm.createContext({
      window: venster,
      URL,
      URLSearchParams,
      document: leeg,
      navigator: leeg,
      sessionStorage: leeg,
      localStorage: leeg,
      matchMedia: leeg,
      location: { hostname: 'connect.tarasevych.com', port: '', pathname: '/', search: '', hash: '', protocol: 'https:', origin: 'https://connect.tarasevych.com' },
    }),
    { timeout: 1000 },
  );
  const cs = opgeslagen.__TSV_CANONICAL_SERVICE__ as {
    serviceIds: string[];
    publicServiceIds: string[];
    domains: Record<string, string>;
    tabs: Record<string, string[]>;
    tabSlug: (id: string) => string;
    serviceForHostname: (host?: string) => string;
    resolve: (loc?: { hostname?: string; port?: string; pathname?: string; search?: string }) => {
      service: string;
      tab: string;
      production: boolean;
      onbekend: boolean;
    };
    canonicalUrl: (target: string, tab?: string, lang?: string, opts?: { explicitTab?: boolean }) => string;
  };
  const TAB_SLUG: Record<string, string> = {};
  for (const lijst of Object.values(cs.tabs)) {
    for (const id of lijst) {
      const s = cs.tabSlug(id);
      if (s !== id) TAB_SLUG[s] = id;
    }
  }
  return { cs, TAB_SLUG, tabs: cs.tabs };
}

function zonderSqlCommentaar(sql: string): string {
  let uit = '';
  let i = 0;
  let q: string | null = null;
  while (i < sql.length) {
    const c = sql[i];
    if (q) {
      uit += c;
      if (c === q) q = null;
      i += 1;
      continue;
    }
    if (c === "'" || c === '"') {
      q = c;
      uit += c;
      i += 1;
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i);
      i = nl < 0 ? sql.length : nl;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      const einde = sql.indexOf('*/', i + 2);
      i = einde < 0 ? sql.length : einde + 2;
      continue;
    }
    uit += c;
    i += 1;
  }
  return uit;
}

function ontleedConnectTabellenUit0394(): Map<string, string[]> {
  const ruw = readFileSync(resolve('migrations/0394_connect_familie_v1.sql'), 'utf8');
  const sql = zonderSqlCommentaar(ruw);
  const uit = new Map<string, string[]>();
  const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?app\.([a-z_][a-z0-9_]*)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = createRe.exec(sql))) {
    let i = m.index + m[0].length;
    let diepte = 1;
    while (i < sql.length && diepte > 0) {
      if (sql[i] === '(') diepte += 1;
      else if (sql[i] === ')') diepte -= 1;
      i += 1;
    }
    const lichaam = sql.slice(m.index + m[0].length, i - 1);
    const delen: string[] = [];
    let buf = '';
    let d = 0;
    let q: string | null = null;
    for (const ch of lichaam) {
      if (q) {
        buf += ch;
        if (ch === q) q = null;
        continue;
      }
      if (ch === "'" || ch === '"') {
        q = ch;
        buf += ch;
        continue;
      }
      if (ch === '(') {
        d += 1;
        buf += ch;
        continue;
      }
      if (ch === ')') {
        d -= 1;
        buf += ch;
        continue;
      }
      if (ch === ',' && d === 0) {
        delen.push(buf);
        buf = '';
        continue;
      }
      buf += ch;
    }
    if (buf.trim()) delen.push(buf);
    const kolommen: string[] = [];
    for (const deel of delen) {
      const s = deel.trim();
      if (!s || /^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN|EXCLUDE)\b/i.test(s)) continue;
      const km = /^([a-z_][a-z0-9_]*)\s+/i.exec(s);
      if (km) kolommen.push(km[1].toLowerCase());
    }
    uit.set(m[1].toLowerCase(), kolommen);
  }
  return uit;
}

const maakDomein = (o: Partial<EigenDomeinRij> = {}): EigenDomeinRij => ({
  domein_ascii: A('мійдомен.укр'),
  domein_unicode: 'мійдомен.укр',
  routering_modus: 'A',
  taal_bundel: 'uk',
  status: 'actief',
  txt_bevestigd_op: '2026-12-30T06:00:00Z',
  ...o,
});

const maakRoute = (o: Partial<EigenDomeinRouteRij>): EigenDomeinRouteRij => ({
  subdomein_ascii: '',
  pad_voorvoegsel: '',
  doel_dienst: 'hub',
  vaste_tab: '',
  doel_pad_code: '',
  tab_aliassen: {},
  actief: true,
  ...o,
});

export async function main(): Promise<number> {
  const { check, einde } = checker('verbinden-familie-20261230');

  // =========================================================================
  // 1. Маршрутизація служби 'connect', захист системного домену та власні домени A/B/C (T02, T17)
  // =========================================================================
  check(
    'dienstVanHostnaam розпізнає connect.tarasevych.com та connect.localhost як окрему службу connect і відокремлює mcp',
    dienstVanHostnaam('connect.tarasevych.com') === 'connect'
      && dienstVanHostnaam('connect.localhost') === 'connect'
      && dienstVanHostnaam('CONNECT.TARASEVYCH.COM') === 'connect'
      && dienstVanHostnaam('connect.eigenhost.org') === 'connect'
      && dienstVanHostnaam('mcp.tarasevych.com') === 'mcp',
  );

  const prodHosts = bouwServiceHosts('tarasevych.com');
  const zelfHosts = bouwServiceHosts('familie.voorbeeld.org');
  check(
    'bouwServiceHosts будує connect.<домен> як для tarasevych.com, так і для автономного розгортання (T17)',
    prodHosts.connect === 'connect.tarasevych.com'
      && zelfHosts.connect === 'connect.familie.voorbeeld.org'
      && prodHosts.mcp === 'mcp.tarasevych.com',
  );

  const verbodenProd = siteHosts(prodHosts);
  const verbodenZelf = siteHosts(zelfHosts);
  const pogingZonderCookie = leesDomeinVoorstel({ name: 'eigen-container', domain: 'connect.tarasevych.com' }, verbodenProd);
  const pogingMetCookie = leesDomeinVoorstel({ name: 'eigen-container', domain: 'connect.tarasevych.com' }, verbodenProd, 'tarasevych.com');
  const pogingZelfHost = leesDomeinVoorstel({ name: 'eigen-container', domain: 'connect.familie.voorbeeld.org' }, verbodenZelf);
  const geldigeExterneApp = leesDomeinVoorstel({ name: 'eigen-container', domain: 'notities.extern-voorbeeld.net' }, verbodenProd, 'tarasevych.com');
  check(
    'siteHosts і leesDomeinVoorstel суворо відхиляють спробу зайняти connect.tarasevych.com або connect.<власний-домен> під користувацький додаток',
    verbodenProd.has('connect.tarasevych.com')
      && verbodenZelf.has('connect.familie.voorbeeld.org')
      && !pogingZonderCookie.ok
      && pogingZonderCookie.fout.includes('connect.tarasevych.com')
      && !pogingMetCookie.ok
      && !pogingZelfHost.ok
      && geldigeExterneApp.ok,
  );

  const { cs, TAB_SLUG, tabs } = laadCanoniekRuntime();
  const resProdRoot = cs.resolve({ hostname: 'connect.tarasevych.com', pathname: '/', search: '' });
  const resProdApparaten = cs.resolve({ hostname: 'connect.tarasevych.com', pathname: '/apparaten', search: '' });
  const resLokaalRoot = cs.resolve({ hostname: 'connect.localhost', port: '18190', pathname: '/', search: '' });
  const resLokaalApparaten = cs.resolve({ hostname: 'connect.localhost', port: '18190', pathname: '/apparaten', search: '' });
  const resLokaalOnbekend = cs.resolve({ hostname: 'connect.localhost', port: '18190', pathname: '/onbestaand-pad', search: '' });
  const resLokaalHulp = cs.resolve({ hostname: 'connect.localhost', port: '18190', pathname: '/verbinden-hulp', search: '' });
  const resMcpVerbinden = cs.resolve({ hostname: 'mcp.tarasevych.com', pathname: '/verbinden', search: '' });
  const resMcpLokaalVerbinden = cs.resolve({ hostname: 'mcp.localhost', port: '18190', pathname: '/verbinden', search: '' });
  check(
    'canonical-service.js розпізнає connect.tarasevych.com і connect.localhost та повністю відокремлює їх від mcp.tarasevych.com/verbinden (T02)',
    cs.serviceIds.includes('connect')
      && cs.publicServiceIds.includes('connect')
      && cs.domains.connect === 'connect.tarasevych.com'
      && resProdRoot.service === 'connect' && resProdRoot.tab === 'overview' && resProdRoot.production && !resProdRoot.onbekend
      && resProdApparaten.service === 'connect' && resProdApparaten.tab === 'devices' && !resProdApparaten.onbekend
      && resLokaalRoot.service === 'connect' && resLokaalRoot.tab === 'overview' && !resLokaalRoot.production && !resLokaalRoot.onbekend
      && resLokaalApparaten.service === 'connect' && resLokaalApparaten.tab === 'devices' && !resLokaalApparaten.onbekend
      && resLokaalOnbekend.service === 'connect' && resLokaalOnbekend.onbekend
      && !resLokaalHulp.onbekend
      && resMcpVerbinden.service === 'mcp' && resMcpVerbinden.tab === 'connect' && !resMcpVerbinden.onbekend
      && resMcpLokaalVerbinden.service === 'mcp' && resMcpLokaalVerbinden.tab === 'connect' && !resMcpLokaalVerbinden.onbekend
      && cs.canonicalUrl('connect', 'devices', 'uk', { explicitTab: true }) === 'https://connect.tarasevych.com/apparaten'
      && cs.canonicalUrl('mcp', 'connect', 'uk', { explicitTab: true }) === 'https://mcp.tarasevych.com/verbinden',
  );

  // Власні домени: режим А (uk + nl)
  const kaartAUk = bouwDomeinKaart(maakDomein({ routering_modus: 'A', taal_bundel: 'uk' }), []);
  const kaartANl = bouwDomeinKaart(
    maakDomein({ domein_ascii: 'mijndomein.nl', domein_unicode: 'mijndomein.nl', routering_modus: 'A', taal_bundel: 'nl' }),
    [],
  );
  check(
    'власні домени (режим А, uk та nl): звязок.мійдомен.укр/пристрої та verbinden.mijndomein.nl/apparaten ведуть у connect/devices',
    kaartAUk.ok
      && kaartANl.ok
      && (() => {
        const ukDev = herkenAdres(kaartAUk.kaart, A('звязок.мійдомен.укр'), '/пристрої', TAB_SLUG, tabs);
        const ukQuota = herkenAdres(kaartAUk.kaart, A('звязок.мійдомен.укр'), '/квота', TAB_SLUG, tabs);
        const nlDev = herkenAdres(kaartANl.kaart, 'verbinden.mijndomein.nl', '/apparaten', TAB_SLUG, tabs);
        const nlNode = herkenAdres(kaartANl.kaart, 'verbinden.mijndomein.nl', '/knooppunt', TAB_SLUG, tabs);
        return (
          ukDev.soort === 'dienst' && ukDev.dienst === 'connect' && ukDev.tab === 'devices' && !ukDev.onbekend
          && ukQuota.soort === 'dienst' && ukQuota.dienst === 'connect' && ukQuota.tab === 'quota' && !ukQuota.onbekend
          && adresVoor(kaartAUk.kaart, 'connect', 'devices') === `https://${A('звязок.мійдомен.укр')}/${encodeURIComponent('пристрої')}`
          && nlDev.soort === 'dienst' && nlDev.dienst === 'connect' && nlDev.tab === 'devices' && !nlDev.onbekend
          && nlNode.soort === 'dienst' && nlNode.dienst === 'connect' && nlNode.tab === 'node' && !nlNode.onbekend
          && adresVoor(kaartANl.kaart, 'connect', 'devices') === 'https://verbinden.mijndomein.nl/apparaten'
        );
      })(),
  );

  // Власні домени: режим Б (uk + nl)
  const kaartBUk = bouwDomeinKaart(maakDomein({ routering_modus: 'B', taal_bundel: 'uk' }), []);
  const kaartBNl = bouwDomeinKaart(
    maakDomein({ domein_ascii: 'mijndomein.nl', domein_unicode: 'mijndomein.nl', routering_modus: 'B', taal_bundel: 'nl' }),
    [],
  );
  check(
    'власні домени (режим Б, uk та nl): /звязок/пристрої та /verbinden/apparaten ведуть у connect/devices зі зворотним adresVoor',
    kaartBUk.ok
      && kaartBNl.ok
      && (() => {
        const ukB = herkenAdres(kaartBUk.kaart, A('мійдомен.укр'), '/звязок/пристрої', TAB_SLUG, tabs);
        const ukFam = herkenAdres(kaartBUk.kaart, A('мійдомен.укр'), '/звязок/родина', TAB_SLUG, tabs);
        const nlB = herkenAdres(kaartBNl.kaart, 'mijndomein.nl', '/verbinden/apparaten', TAB_SLUG, tabs);
        const nlHist = herkenAdres(kaartBNl.kaart, 'mijndomein.nl', '/verbinden/geschiedenis', TAB_SLUG, tabs);
        return (
          ukB.soort === 'dienst' && ukB.dienst === 'connect' && ukB.tab === 'devices' && !ukB.onbekend
          && ukFam.soort === 'dienst' && ukFam.dienst === 'connect' && ukFam.tab === 'family' && !ukFam.onbekend
          && adresVoor(kaartBUk.kaart, 'connect', 'devices') === `https://${A('мійдомен.укр')}/${encodeURIComponent('звязок')}/${encodeURIComponent('пристрої')}`
          && nlB.soort === 'dienst' && nlB.dienst === 'connect' && nlB.tab === 'devices' && !nlB.onbekend
          && nlHist.soort === 'dienst' && nlHist.dienst === 'connect' && nlHist.tab === 'history' && !nlHist.onbekend
          && adresVoor(kaartBNl.kaart, 'connect', 'devices') === 'https://mijndomein.nl/verbinden/apparaten'
        );
      })(),
  );

  // Власні домени: режим В (uk + nl) та відокремлення від маршруту mcp/verbinden
  const kaartCUk = bouwDomeinKaart(
    maakDomein({ domein_ascii: A('звязок-родини.укр'), domein_unicode: 'звязок-родини.укр', routering_modus: 'C', taal_bundel: 'uk' }),
    [maakRoute({ doel_dienst: 'connect' })],
  );
  const kaartCNl = bouwDomeinKaart(
    maakDomein({ domein_ascii: 'mijndomein.nl', domein_unicode: 'mijndomein.nl', routering_modus: 'C', taal_bundel: 'nl' }),
    [
      maakRoute({ subdomein_ascii: 'verbinden', doel_dienst: 'connect' }),
      maakRoute({ subdomein_ascii: 'mcp', doel_dienst: 'mcp' }),
    ],
  );
  check(
    'власні домени (режим В, uk та nl): виділений домен/піддомен Connect розпізнає вкладки й не змішується з mcp/verbinden',
    kaartCUk.ok
      && kaartCNl.ok
      && (() => {
        const ukC = herkenAdres(kaartCUk.kaart, A('звязок-родини.укр'), '/пристрої', TAB_SLUG, tabs);
        const nlC = herkenAdres(kaartCNl.kaart, 'verbinden.mijndomein.nl', '/apparaten', TAB_SLUG, tabs);
        const mcpC = herkenAdres(kaartCNl.kaart, 'mcp.mijndomein.nl', '/verbinden', TAB_SLUG, tabs);
        return (
          ukC.soort === 'dienst' && ukC.dienst === 'connect' && ukC.tab === 'devices' && !ukC.onbekend
          && adresVoor(kaartCUk.kaart, 'connect', 'devices') === `https://${A('звязок-родини.укр')}/${encodeURIComponent('пристрої')}`
          && nlC.soort === 'dienst' && nlC.dienst === 'connect' && nlC.tab === 'devices' && !nlC.onbekend
          && adresVoor(kaartCNl.kaart, 'connect', 'devices') === 'https://verbinden.mijndomein.nl/apparaten'
          && mcpC.soort === 'dienst' && mcpC.dienst === 'mcp' && mcpC.tab === 'connect' && !mcpC.onbekend
        );
      })(),
  );

  // =========================================================================
  // 2. План стирання облікового запису (shared/account-wissen.ts + 0394_connect_familie_v1.sql, T23, T59)
  // =========================================================================
  const verwachtConnectTabellen = [
    'connect_risicos_en_poorten',
    'connect_actieven',
    'connect_incidenten',
    'connect_familie_leden',
    'connect_toegangen',
    'connect_knooppunt_pauzes',
    'connect_quota_pools',
    'connect_allocaties',
    'connect_knooppunt_leases',
    'connect_gebruik_intervallen',
  ];
  const migratie0394Bron = readFileSync(resolve('migrations/0394_connect_familie_v1.sql'), 'utf8');
  const connectTabellen = ontleedConnectTabellenUit0394();
  check(
    '0394_connect_familie_v1.sql оголошує всі 10 таблиць app.connect_* з ENABLE та FORCE ROW LEVEL SECURITY, а dekking(...) === wissen для кожної',
    connectTabellen.size === 10
      && verwachtConnectTabellen.every((t) => {
        const kols = connectTabellen.get(t);
        const heeftRls =
          migratie0394Bron.includes(`ALTER TABLE app.${t} ENABLE ROW LEVEL SECURITY;`)
          && migratie0394Bron.includes(`ALTER TABLE app.${t} FORCE ROW LEVEL SECURITY;`);
        return Array.isArray(kols) && kols.length > 0 && heeftRls && dekking(t, kols) === 'wissen';
      }),
  );

  const wisLijst = verwachtConnectTabellen.map((tabel) => ({
    schema: 'app',
    tabel,
    kolommen: connectTabellen.get(tabel) || [],
  }));
  const opdrachten = wisOpdrachten(wisLijst, 'gastheer-42');
  const deleteActieven = opdrachten.find((o) => o.sql.startsWith('DELETE FROM app.connect_actieven '));
  const updateActieven = opdrachten.find((o) => o.sql.startsWith('UPDATE app.connect_actieven SET '));
  check(
    'wisOpdrachten: видалення gastheer/betaler/operator обнуляє посилання в app.connect_actieven (UPDATE ... NULL) і не видаляє чуже обладнання власника (T23, T59)',
    deleteActieven?.sql === 'DELETE FROM app.connect_actieven WHERE user_id = $1 OR eigenaar_user_id = $1'
      && !deleteActieven.sql.includes('gastheer_user_id')
      && !deleteActieven.sql.includes('betaler_user_id')
      && !deleteActieven.sql.includes('operator_user_id')
      && Boolean(updateActieven)
      && updateActieven!.params[0] === 'gastheer-42'
      && updateActieven!.sql.includes('gastheer_user_id = CASE WHEN gastheer_user_id = $1 THEN NULL ELSE gastheer_user_id END')
      && updateActieven!.sql.includes('betaler_user_id = CASE WHEN betaler_user_id = $1 THEN NULL ELSE betaler_user_id END')
      && updateActieven!.sql.includes('operator_user_id = CASE WHEN operator_user_id = $1 THEN NULL ELSE operator_user_id END')
      && updateActieven!.sql.includes('WHERE user_id <> $1 AND (gastheer_user_id = $1 OR betaler_user_id = $1 OR operator_user_id = $1)')
      && Boolean(updateActieven!.tel?.includes('SELECT count(*)::int AS n FROM app.connect_actieven WHERE user_id <> $1')),
  );

  // =========================================================================
  // 3. Предметні інваріанти shared/verbinden-familie-model.ts (T13, T18, T20, T22, T36, T37, T50)
  // =========================================================================
  const modelBron = readFileSync(resolve('shared/verbinden-familie-model.ts'), 'utf8');
  check(
    'shared/verbinden-familie-model.ts не імпортує node:*, тримає PLATFORM_VERGOEDING_BPS === 0 (T36) та ациклічний граф із 27 вимог (T50)',
    !/from\s+['"]node:/.test(modelBron)
      && CONNECT_FAMILIE_VLAG === 'connect-familie-v1'
      && PLATFORM_VERGOEDING_BPS === 0
      && REGIO_MIN_KNOOPPUNTEN === 5
      && Object.keys(CONNECT_VOORWAARDEN_GRAAF).length === 27
      && isVoorwaardenGraafAcyclisch(),
  );

  const bijOpenHerstel = controleerConnectVoorwaarden({
    poorten: [{ soort: 'herstel_poort', code: 'herstel-proef-q4', status: 'open', verantwoordelijke: 'operator-b' }],
  });
  const bijRisicoZonderEigenaar = controleerConnectVoorwaarden({
    poorten: [{ soort: 'risico', code: 'knooppunt-stroomuitval', status: 'open', verantwoordelijke: '   ' }],
  });
  const bijOntbrekendeVoorwaarde = controleerConnectVoorwaarden({
    poorten: [
      { soort: 'herstel_poort', code: 'herstel-proef-q4', status: 'gesloten', verantwoordelijke: 'operator-b' },
      { soort: 'risico', code: 'knooppunt-stroomuitval', status: 'actief', verantwoordelijke: 'eigenaar-a' },
    ],
    actieveFuncties: { T05: true },
    voltooideVoorwaarden: ['T21', 'T37'],
  });
  const bijVoldoendeVoorwaarden = controleerConnectVoorwaarden({
    poorten: [
      { soort: 'herstel_poort', code: 'herstel-proef-q4', status: 'gesloten', verantwoordelijke: 'operator-b' },
      { soort: 'risico', code: 'knooppunt-stroomuitval', status: 'actief', verantwoordelijke: 'eigenaar-a' },
    ],
    actieveFuncties: { T05: true },
    voltooideVoorwaarden: ['T21', 'T37', 'T62'],
  });
  check(
    'controleerConnectVoorwaarden дає stop при відкритому тесті відновлення (T18), RISK_OWNER_REQUIRED без відповідального (T20) та блокує функцію без передумови із вказівкою тесту (T50)',
    bijOpenHerstel.besluit === 'stop'
      && bijOpenHerstel.geblokkeerd
      && bijOpenHerstel.foutCode === 'RECOVERY_GATE_OPEN'
      && bijOpenHerstel.verantwoordelijke === 'operator-b'
      && bijOpenHerstel.vereisteTest === 'TS-11'
      && bijRisicoZonderEigenaar.besluit === 'stop'
      && bijRisicoZonderEigenaar.geblokkeerd
      && bijRisicoZonderEigenaar.foutCode === 'RISK_OWNER_REQUIRED'
      && bijRisicoZonderEigenaar.vereisteTest === 'TS-11'
      && bijOntbrekendeVoorwaarde.besluit === 'stop'
      && bijOntbrekendeVoorwaarde.geblokkeerd
      && bijOntbrekendeVoorwaarde.foutCode === 'PREREQUISITE_MISSING'
      && bijOntbrekendeVoorwaarde.ontbrekendeVoorwaarde === 'T62'
      && bijOntbrekendeVoorwaarde.vereisteTest === 'TS-02'
      && bijVoldoendeVoorwaarden.besluit === 'doorgaan'
      && !bijVoldoendeVoorwaarden.geblokkeerd
      && bijVoldoendeVoorwaarden.foutCode === null,
  );

  const linuxAlles = filterOndersteundeModulen({
    platform: 'linux',
    architectuur: 'amd64',
    heeftContainerMotor: true,
    heeftPosixRechten: true,
    heeftMtgBinair: true,
  });
  const winAlleenMtg = filterOndersteundeModulen({
    platform: 'win32',
    architectuur: 'x64',
    heeftContainerMotor: false,
    heeftMtgBinair: true,
  });
  const onbekendeArch = filterOndersteundeModulen({
    platform: 'linux',
    architectuur: 'mips64',
    heeftContainerMotor: true,
    heeftMtgBinair: true,
  });
  const geverifieerdeMotoren = filterGeverifieerdeMotoren('arm64');
  check(
    'filterOndersteundeModulen і bepaalMotorCapabilities приховують неперевірені кандидати та фільтрують модулі за ОС, контейнерами й режимом порту (T22, T37)',
    CONNECT_MODULEN_CATALOGUS.some((m) => m.status === 'candidate' && !m.verifiedOnStand)
      && CONNECT_MOTOR_CATALOGUS.some((m) => m.status === 'candidate' && !m.verifiedOnStand)
      && linuxAlles.length === 3
      && linuxAlles.every((m) => m.status === 'verified_stand' && m.verifiedOnStand)
      && !linuxAlles.some((m) => m.code === 'telemt-experimenteel-relais')
      && winAlleenMtg.map((m) => m.code).join(',') === 'mtg-loopback-proces'
      && onbekendeArch.length === 0
      && geverifieerdeMotoren.length === 1
      && geverifieerdeMotoren[0].motorSoort === 'mtg-2.3.0'
      && bepaalMotorCapabilities('mtg-2.3.0', { gedeeldePoortModus: false }).individualRevocation === true
      && bepaalMotorCapabilities('mtg-2.3.0', { gedeeldePoortModus: true }).individualRevocation === false,
  );

  const gemetenVerkeer = rekenVerkeerDrieLagen(10 * GI_BYTES, 21 * GI_BYTES);
  const geschatVerkeer = rekenVerkeerDrieLagen(2 * GB_DECIMAAL_BYTES);
  check(
    'rekenVerkeerDrieLagen узгоджує точні bytes, двійкові GiB (2^30) та десяткові GB (10^9) для 3 рівнів трафіку без хибних гарантій',
    gemetenVerkeer.klant.bytes === 10 * GI_BYTES
      && gemetenVerkeer.klant.gib === 10
      && gemetenVerkeer.klant.gb === 10.7374
      && gemetenVerkeer.wanKnooppunt.bytes === 21 * GI_BYTES
      && gemetenVerkeer.wanKnooppunt.gib === 21
      && gemetenVerkeer.wanKnooppunt.gb === 22.5486
      && gemetenVerkeer.wanKnooppunt.bron === 'gemeten'
      && gemetenVerkeer.providerRaming.bytes === gemetenVerkeer.wanKnooppunt.bytes
      && gemetenVerkeer.providerRaming.gib === gemetenVerkeer.wanKnooppunt.gib
      && gemetenVerkeer.providerRaming.gb === gemetenVerkeer.wanKnooppunt.gb
      && !gemetenVerkeer.garanties.inkomstenGegarandeerd
      && !gemetenVerkeer.garanties.anonimiteitGegarandeerd
      && !gemetenVerkeer.garanties.volledigeBeschikbaarheidGegarandeerd
      && geschatVerkeer.klant.gb === 2
      && geschatVerkeer.wanKnooppunt.bron === 'geschat_tweezijdig'
      && geschatVerkeer.wanKnooppunt.bytes === Math.round(2 * GB_DECIMAAL_BYTES * 2.05)
      && normaliseerPeriodeSleutel('2026-12').startIso === '2026-12-01T00:00:00.000Z'
      && normaliseerPeriodeSleutel('2026-12').eindIso === '2027-01-01T00:00:00.000Z',
  );

  const regioLeeg = aggregeerRegioVoordeel([]);
  const regioGemengd = aggregeerRegioVoordeel([
    { regioCode: 'UA-LVIV', knooppuntId: 'kp-1', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'UA-LVIV', knooppuntId: 'kp-2', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'UA-LVIV', knooppuntId: 'kp-3', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'UA-LVIV', knooppuntId: 'kp-4', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'UA-LVIV', knooppuntId: 'kp-5', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'BE-ANT', knooppuntId: 'be-1', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'BE-ANT', knooppuntId: 'be-2', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'BE-ANT', knooppuntId: 'be-3', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
    { regioCode: 'NL-UTR', knooppuntId: 'nl-1', klantBytes: GI_BYTES, rxBytes: GI_BYTES, txBytes: GI_BYTES },
  ]);
  const groepLviv = regioGemengd.groepen.find((g) => g.regioCode === 'UA-LVIV');
  const groepSamengevoegd = regioGemengd.groepen.find((g) => g.regioCode === SAMENGEVOEGD_REGIO_CODE);
  check(
    'aggregeerRegioVoordeel повертає geen_gegevens на порожній вибірці (без вигаданих нулів) і об’єднує регіони з < 5 вузлами (T13)',
    regioLeeg.status === 'geen_gegevens'
      && regioLeeg.groepen.length === 0
      && regioLeeg.totaalKlantBytes === null
      && regioLeeg.totaalWanBytes === null
      && regioGemengd.status === 'beschikbaar'
      && regioGemengd.groepen.length === 2
      && groepLviv?.samengevoegd === false
      && groepLviv?.uniekeKnooppunten === 5
      && groepLviv?.klantGib === 5
      && groepSamengevoegd?.samengevoegd === true
      && groepSamengevoegd?.uniekeKnooppunten === 4
      && groepSamengevoegd?.oorspronkelijkeRegios.join(',') === 'BE-ANT,NL-UTR'
      && groepSamengevoegd?.klantGib === 4
      && regioGemengd.totaalKlantBytes === 9 * GI_BYTES
      && regioGemengd.totaalWanBytes === 18 * GI_BYTES,
  );

  // =========================================================================
  // 4. Безскриптова двомовна довідка /verbinden-hulp та автономна копія ?download=1 (T01)
  // =========================================================================
  const htmlOnline = bouwVerbindenHulpHtml({ download: false, contactEmail: 'hulp@voorbeeld.org' });
  const htmlOffline = bouwVerbindenHulpHtml({ download: true, themaKlasse: 'theme-dark' });
  const styleMatch = /<style>([\s\S]*?)<\/style>/i.exec(htmlOffline);
  const ingebedCss = styleMatch ? styleMatch[1] : '';
  const verwachtSha256 = createHash('sha256').update(ingebedCss, 'utf8').digest('base64');
  const styleCsp = bouwVerbindenHulpStyleCsp();

  check(
    'bouwVerbindenHulpHtml не містить жодного <script> чи обробників подій, має секції #uk і #nl та посилання на автономне завантаження (T01)',
    !/<script\b/i.test(htmlOnline)
      && !/<script\b/i.test(htmlOffline)
      && !/\son[a-z]+\s*=/i.test(htmlOnline)
      && !/\son[a-z]+\s*=/i.test(htmlOffline)
      && !/javascript:/i.test(htmlOnline)
      && htmlOnline.includes('<section id="uk" lang="uk">')
      && htmlOnline.includes('<section id="nl" lang="nl">')
      && htmlOnline.includes('href="/verbinden-hulp?download=1"')
      && htmlOnline.includes('download="verbinden-hulp.html"')
      && htmlOnline.includes('mailto:hulp@voorbeeld.org')
      && htmlOnline.includes('Passkey')
      && htmlOnline.includes('TOTP'),
  );

  const hulpHandler = (verbindenHulpRoutes['GET /verbinden-hulp'] as RouterHandler[])[0];
  const statusHandler = (verbindenHulpRoutes['GET /api/verbinden/status'] as RouterHandler[])[0];
  const downloadAntwoord = await hulpHandler({
    query: { download: '1' },
    event: { rawQueryString: 'download=1', headers: { host: 'connect.localhost:18190' } },
  } as unknown as RouterContext);
  const statusAntwoord = await statusHandler({} as unknown as RouterContext);
  const statusJson = JSON.parse(statusAntwoord.body) as Record<string, unknown>;

  check(
    'bouwVerbindenHulpHtml({ download: true }) та маршрут GET /verbinden-hulp?download=1 віддають самодостатній <style> без зовнішніх таблиць стилів і точний SHA-256 CSP (T01)',
    htmlOffline.includes('<html lang="uk" class="theme-dark">')
      && htmlOffline.includes('<section id="uk" lang="uk">')
      && htmlOffline.includes('<section id="nl" lang="nl">')
      && !/<link\b[^>]*rel=["']stylesheet["']/i.test(htmlOffline)
      && Boolean(ingebedCss)
      && ingebedCss === VERBINDEN_HULP_OFFLINE_CSS
      && verwachtSha256 === styleCsp.sha256Base64
      && downloadAntwoord.statusCode === 200
      && downloadAntwoord.headers?.['Content-Disposition'] === 'attachment; filename="verbinden-hulp.html"'
      && downloadAntwoord.headers?.['Content-Security-Policy'] === styleCsp.csp
      && styleCsp.csp.includes("default-src 'none'")
      && styleCsp.csp.includes(`style-src 'sha256-${verwachtSha256}'`)
      && statusAntwoord.statusCode === 200
      && statusJson.ok === true
      && statusJson.dienst === 'connect'
      && statusJson.telegramVereist === false
      && statusJson.platformVergoedingBps === 0
      && statusJson.bevatPriveGegevens === false,
  );

  return einde();
}
