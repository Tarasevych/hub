// MCP-001 · R1 (12.11.2026) + CIMD-001 (30.12.2026): Client ID Metadata Documents (CIMD, SEP-991 + SEP-3149; MCP 2025-11-25 → SHOULD,
// 2026-07-28 — основний шлях замість застарілої динамічної реєстрації DCR). Клієнт ШІ називає себе HTTPS-адресою
// (`client_id = https://…/client.json`); ми завантажуємо цей документ, зберігаємо перевірене зведення у проміжному сховищі й перевіряємо:
// `client_id` у документі ТОЧНО дорівнює адресі, немає `client_secret`, є `client_name` і `redirect_uris`, адреси повернення — лише ті,
// що й для DCR (відомі ШІ-клієнти, loopback, схеми застосунків), а спосіб автентифікації узгоджується зі спільним методом `'none'`
// (публічний клієнт із обов'язковим PKCE S256, включно з масивом `token_endpoint_auth_methods_supported` за SEP-3149).
//
// Bescherming tegen SSRF (security best practices, MUST bij het ophalen van metadata):
//  - alleen https, poort 443, geen gebruikersnaam/wachtwoord, geen fragment, pad verplicht (niet «/»);
//  - DNS-opzoeking via een eigen `lookup`: ELK adres moet publiek zijn (geen loopback, privé, link-local, CGNAT, multicast,
//    ULA, gereserveerd). Omdat de controle in de verbinding zelf zit, kan DNS-rebinding tussen controle en verbinding niets;
//  - geen omleidingen volgen (3xx = weigeren), tijdslimiet 5 s, hoogstens 16 KB, alleen JSON.
// Uitzetten zonder nieuwe uitrol: MCP_CIMD=uit (dan blijft alleen DCR, zoals vóór R1).
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import { adresSoort, ipv6Groepen } from '../shared/extern-bureaublad';

export const cimdAan = (v: string | undefined = process.env.MCP_CIMD): boolean => String(v || '').trim().toLowerCase() !== 'uit';

const MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 5000;
const TTL_STANDAARD = 60 * 60 * 1000, TTL_MIN = 60 * 1000, TTL_MAX = 24 * 60 * 60 * 1000;

/** Is deze client_id een CIMD-adres (in plaats van een mcpc_…-id uit DCR)? */
export function isCimdClientId(id: unknown): id is string {
  const s = String(id ?? '');
  if (!s.startsWith('https://') || s.length > 512) return false;
  try {
    const u = new URL(s);
    // SEC-002 (slot m, NET-1/MRG-03): een IP-letterlijk adres als host weigeren. Node roept de eigen `lookup` NIET aan voor een host die
    // al een IP is (ook niet voor 0x7f000001 of 2130706433: WHATWG maakt daar 127.0.0.1 van), dus veiligeLookup zou dan niets
    // controleren. Een metadatadocument hoort op een domeinnaam te staan.
    if (isIpHost(u.hostname)) return false;
    return u.protocol === 'https:' && !u.username && !u.password && !u.hash && (u.port === '' || u.port === '443') && !!u.pathname && u.pathname !== '/';
  } catch { return false; }
}

// ---------------------------------------------------------------- IP-controle

/** Is deze host (uit new URL().hostname, IPv6 tussen haken) een IP-letterlijk adres? */
export const isIpHost = (hostname: string): boolean => { const h = String(hostname || '').replace(/^\[|\]$/g, ''); return net.isIP(h) !== 0 || ipv6Groepen(h) !== null; };

const V4_GEBLOKKEERD: Array<[string, number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const v4Getal = (ip: string) => ip.split('.').reduce((n, d) => (n << 8) + Number(d), 0) >>> 0;
const inV4 = (ip: string, [basis, bits]: [string, number]) => bits === 0 || (v4Getal(ip) >>> (32 - bits)) === (v4Getal(basis) >>> (32 - bits));

/** true = dit adres mag NIET bereikt worden (niet-publiek). Onbekende vormen tellen als geblokkeerd. */
export function isNietPubliekIp(ip: string): boolean {
  // SEC-002 (slot m, MRG-03): eerst de canonieke indeling (shared/extern-bureaublad.ts adresSoort, ook gebruikt door backend/veilig-ophalen.ts).
  // Die kent ook ::ffff:7f00:1, 0:0:0:0:0:0:0:1, 6to4, Teredo 2001::/32 en 64:ff9b:1::/48; de eigen regels hieronder blijven als tweede net.
  if (adresSoort(ip) !== 'publiek') return true;
  const v = net.isIP(ip);
  if (v === 4) return V4_GEBLOKKEERD.some((r) => inV4(ip, r));
  if (v !== 6) return true;
  const s = ip.toLowerCase();
  // IPv4 in IPv6 (::ffff:a.b.c.d en ::a.b.c.d): de IPv4-regels gelden
  const v4 = /^(?:::ffff:|::)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) return isNietPubliekIp(v4[1]);
  if (s === '::' || s === '::1') return true;
  const eerste = parseInt(s.split(':')[0] || '0', 16);
  if ((eerste & 0xfe00) === 0xfc00) return true;   // fc00::/7 unique local
  if ((eerste & 0xffc0) === 0xfe80) return true;   // fe80::/10 link-local
  if ((eerste & 0xff00) === 0xff00) return true;   // ff00::/8 multicast
  if (s.startsWith('2001:db8:') || s.startsWith('64:ff9b:') || s.startsWith('100::')) return true; // documentatie, NAT64, discard
  return false;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;
/** dns.lookup met controle: één niet-publiek adres in het antwoord → de hele verbinding weigeren. */
export function veiligeLookup(hostname: string, options: dns.LookupOptions, cb: LookupCb, opzoek: typeof dns.lookup = dns.lookup): void {
  opzoek(hostname, { ...options, all: true }, (err, adressen) => {
    if (err) return cb(err, '');
    const lijst = (adressen as unknown as dns.LookupAddress[]) ?? [];
    if (!lijst.length || lijst.some((a) => isNietPubliekIp(a.address))) {
      const e = new Error('CIMD_SSRF_GEBLOKKEERD') as NodeJS.ErrnoException; e.code = 'CIMD_SSRF_GEBLOKKEERD';
      return cb(e, '');
    }
    if (options.all) return cb(null, lijst);
    return cb(null, lijst[0].address, lijst[0].family);
  });
}

// ---------------------------------------------------------------- ophalen

// CIMD_LIMIET = grens per IP (/64) (gelijktijdig of per etmaal); CIMD_BEZET = het procesbrede plafond MAX_GELIJKTIJDIG (de server is bezet).
export type CimdFout = 'CIMD_UIT' | 'CIMD_ADRES' | 'CIMD_LIMIET' | 'CIMD_BEZET' | 'CIMD_VOL' | 'CIMD_SSRF_GEBLOKKEERD' | 'CIMD_NETWERK' | 'CIMD_STATUS' | 'CIMD_TE_GROOT' | 'CIMD_GEEN_JSON' | 'CIMD_ONGELDIG';
export type CimdOorzaak =
  | 'cimd_uitgeschakeld'
  | 'ongeldig_adres'
  | 'ip_letterlijk_geblokkeerd'
  | 'ssrf_niet_publiek_ip'
  | 'limiet_per_ip'
  | 'server_bezet'
  | 'klantenplafond_vol'
  | 'tijdslimiet'
  | 'netwerkfout'
  | 'http_omleiding_geweigerd'
  | 'http_status_niet_200'
  | 'antwoord_te_groot'
  | 'geen_json_inhoudstype'
  | 'ongeldige_json'
  | 'geen_json_object'
  | 'client_id_afwijkend'
  | 'client_secret_verboden'
  | 'client_name_ontbreekt'
  | 'client_name_afgewezen'
  | 'redirect_uris_ongeldig'
  | 'auth_methoden_ongeldig'
  | 'auth_methode_ongeldig'
  | 'auth_methode_niet_ondersteund'
  | 'grant_types_ongeldig'
  | 'grant_types_zonder_authorization_code'
  | 'response_types_ongeldig'
  | 'response_types_zonder_code';

export class CimdFoutmelding extends Error {
  constructor(public code: CimdFout, detail = '', public oorzaak?: CimdOorzaak) {
    super(`${code}${detail ? `: ${detail}` : ''}`);
  }
}

/**
 * Veilige weergave van een CIMD-clientadres voor het beveiligingslogboek (owner.mcp.cimd.denied): verwijdert altijd inloggegevens,
 * zoekparameters (query) en fragmenten zodat nooit geheimen of toegangssleutels in het logboek belanden.
 */
export function veiligeCimdUrlVoorLog(raw: unknown): { adres: string; host: string; heeftQuery: boolean } {
  const s = String(raw ?? '').trim();
  try {
    const u = new URL(s);
    const heeftQuery = u.search.length > 0;
    const protocol = u.protocol.toLowerCase();
    const host = u.host.toLowerCase().slice(0, 120);
    const pad = (u.pathname || '/').slice(0, 160);
    return { adres: `${protocol}//${host}${pad}`.slice(0, 200), host: u.hostname.toLowerCase().slice(0, 120), heeftQuery };
  } catch {
    const heeftQuery = s.includes('?');
    const zonderGeheim = s.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*@/i, (m) => `${m.split('://')[0]}://`).split(/[?#]/)[0] || '';
    return { adres: zonderGeheim.slice(0, 200), host: '', heeftQuery };
  }
}

/** Diagnose van een URL-achtige client_id die geen geldig CIMD-adres is (zonder netwerk en zonder geheimen). */
export function diagnoseCimdAdres(id: unknown): { code: 'CIMD_ADRES' | 'CIMD_SSRF_GEBLOKKEERD'; detail: string; oorzaak: CimdOorzaak } {
  const s = String(id ?? '');
  if (!s || s.length > 512) return { code: 'CIMD_ADRES', detail: 'adres ontbreekt of is langer dan 512 tekens', oorzaak: 'ongeldig_adres' };
  let u: URL;
  try { u = new URL(s); } catch { return { code: 'CIMD_ADRES', detail: 'ongeldig URL-adres', oorzaak: 'ongeldig_adres' }; }
  if (u.protocol !== 'https:') return { code: 'CIMD_ADRES', detail: 'alleen https-adressen zijn toegestaan', oorzaak: 'ongeldig_adres' };
  if (isIpHost(u.hostname)) return { code: 'CIMD_SSRF_GEBLOKKEERD', detail: 'IP-letterlijk adres als host is geblokkeerd', oorzaak: 'ip_letterlijk_geblokkeerd' };
  if (u.username || u.password) return { code: 'CIMD_ADRES', detail: 'inloggegevens in het adres zijn verboden', oorzaak: 'ongeldig_adres' };
  if (u.hash || s.includes('#')) return { code: 'CIMD_ADRES', detail: 'fragment in het adres is verboden', oorzaak: 'ongeldig_adres' };
  if (u.port !== '' && u.port !== '443') return { code: 'CIMD_ADRES', detail: 'alleen standaardpoort 443 is toegestaan', oorzaak: 'ongeldig_adres' };
  if (!u.pathname || u.pathname === '/') return { code: 'CIMD_ADRES', detail: 'pad naar het metadatadocument ontbreekt', oorzaak: 'ongeldig_adres' };
  return { code: 'CIMD_ADRES', detail: 'ongeldig CIMD-adres', oorzaak: 'ongeldig_adres' };
}

export type Ophaler = (url: string, totaalMs?: number) => Promise<{ status: number; contentType: string; body: string; cacheControl: string }>;

/** Echte ophaler: https.get met veiligeLookup, geen omleidingen, tijds- en groottelimiet. */
export const httpsOphaler: Ophaler = (url, totaalMs = TIMEOUT_MS) => _httpsHalen(url, totaalMs, veiligeLookup);

/**
 * Kern van httpsOphaler. `lookup` is alleen voor de eenheidstest te vervangen (een nep-DNS die naar een lokale testpoort wijst, om de
 * harde tijdslimiet te bewijzen); de server gebruikt altijd httpsOphaler en dus veiligeLookup.
 */
export const _httpsHalen = (url: string, totaalMs: number, lookup: typeof veiligeLookup): ReturnType<Ophaler> => new Promise((resolve, reject) => {
  // SEC-002 (slot m, NET-1): ook hier (verdediging in de diepte) geen IP-letterlijk adres — daarvoor roept Node veiligeLookup niet aan.
  let host = '';
  try { host = new URL(url).hostname; } catch { return reject(new CimdFoutmelding('CIMD_ADRES', 'ongeldig URL-adres', 'ongeldig_adres')); }
  if (isIpHost(host)) return reject(new CimdFoutmelding('CIMD_SSRF_GEBLOKKEERD', 'IP-letterlijk adres als host is geblokkeerd', 'ip_letterlijk_geblokkeerd'));
  // SEC-002 (slot m, MR-4/NET-2/MRG-04): `timeout` van https.get is alleen een NIETS-DOEN-tijd van de socket; elke druppel van één
  // byte zet die opnieuw. Daarom een harde klok voor het hele verzoek (verbinden, TLS, kop en lichaam samen).
  let klaar = false;
  const afronden = () => { klaar = true; clearTimeout(klok); };
  const klok = setTimeout(() => { if (!klaar) req.destroy(new CimdFoutmelding('CIMD_NETWERK', 'tijdslimiet', 'tijdslimiet')); }, totaalMs);
  klok.unref?.();
  const req = https.get(url, {
    lookup: lookup as unknown as typeof dns.lookup, timeout: TIMEOUT_MS,
    headers: { Accept: 'application/json', 'User-Agent': 'mijn-ruimte-mcp/1 (client-metadata)' },
  }, (res) => {
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400) { afronden(); res.resume(); return reject(new CimdFoutmelding('CIMD_STATUS', `omleiding ${status} wordt niet gevolgd`, 'http_omleiding_geweigerd')); }
    let n = 0; const delen: Buffer[] = [];
    res.on('data', (d: Buffer) => { n += d.length; if (n > MAX_BYTES) { req.destroy(new CimdFoutmelding('CIMD_TE_GROOT', 'document groter dan 16 KB', 'antwoord_te_groot')); return; } delen.push(d); });
    res.on('end', () => { afronden(); resolve({ status, contentType: String(res.headers['content-type'] || ''), body: Buffer.concat(delen).toString('utf8'), cacheControl: String(res.headers['cache-control'] || '') }); });
    res.on('error', (e) => { afronden(); reject(e instanceof CimdFoutmelding ? e : new CimdFoutmelding('CIMD_NETWERK', (e as NodeJS.ErrnoException).code || 'res', 'netwerkfout')); });
  });
  req.on('timeout', () => req.destroy(new CimdFoutmelding('CIMD_NETWERK', 'tijdslimiet', 'tijdslimiet')));
  req.on('error', (e: NodeJS.ErrnoException) => { afronden(); reject(e instanceof CimdFoutmelding ? e : e.code === 'CIMD_SSRF_GEBLOKKEERD' ? new CimdFoutmelding('CIMD_SSRF_GEBLOKKEERD', 'niet-publiek IP-adres in DNS-antwoord', 'ssrf_niet_publiek_ip') : new CimdFoutmelding('CIMD_NETWERK', e.code || e.message, 'netwerkfout')); });
});

export type CimdKlant = {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  token_endpoint_auth_method: 'none';
};
export type CimdRegels = {
  /** dezelfde controle als DCR (mcp-connector.redirectUriAllowed) */ redirectToegestaan: (uri: string) => boolean;
  /** dezelfde naamcontrole als DCR (SEC-001-10): null = goed, anders de foutreden */ naamFout: (naam: string, uris: string[]) => string | null;
  /**
   * SEC-002 (slot m2): de klant staat al in app.mcp_oauth_clients. Is het procesbrede plafond vol, dan mag een verlopen (maar niet te
   * oude, VEROUDERD_MAX_MS) en opnieuw gecontroleerde cachewaarde dienen, zodat een aanvaller met trage servers bekende klanten niet buitensluit.
   */
  verouderdBijDrukte?: boolean;
  /** wordt aangeroepen als zo'n verouderde cachewaarde is gebruikt (voor het logboek) */ bijVerouderd?: () => void;
};

const isNietLegeTekenreeksLijst = (v: unknown, max = 16): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.length <= max && v.every((x) => typeof x === 'string' && x.trim().length > 0);

/** Controleer een opgehaald document (zuiver, SEP-991 + SEP-3149). Gooit CimdFoutmelding('CIMD_ONGELDIG', reden, oorzaak). */
export function valideerCimd(doc: unknown, id: string, regels: CimdRegels): CimdKlant {
  function fout(r: string, oorzaak: CimdOorzaak): never { throw new CimdFoutmelding('CIMD_ONGELDIG', r, oorzaak); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) fout('geen JSON-object', 'geen_json_object');
  const d = doc as Record<string, unknown>;
  if (d.client_id !== id) fout('client_id wijkt af van het adres van het document', 'client_id_afwijkend');
  if (d.client_secret !== undefined || d.client_secret_expires_at !== undefined) {
    fout('client_secret is niet toegestaan in een publiek metadatadocument', 'client_secret_verboden');
  }
  const naam = typeof d.client_name === 'string' ? d.client_name.trim() : '';
  if (!naam) fout('client_name ontbreekt', 'client_name_ontbreekt');
  const uris = d.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 5 || !uris.every((u) => typeof u === 'string' && regels.redirectToegestaan(u))) {
    fout('redirect_uris ontbreekt of bevat een niet-toegestaan adres', 'redirect_uris_ongeldig');
  }
  // CIMD-001 · SEP-3149: een statisch metadatadocument (zoals ChatGPT https://chatgpt.com/oauth/client.json) mag meerdere methoden
  // aanbieden in `token_endpoint_auth_methods_supported` (bv. ["none", "private_key_jwt"]) naast een voorkeursveld
  // `token_endpoint_auth_method` ("private_key_jwt"). Onze autorisatieserver ondersteunt uitsluitend publieke klanten ("none") met
  // verplichte PKCE S256: staat `token_endpoint_auth_methods_supported` erin, dan onderhandelen we "none" zodra die in de lijst staat.
  // Zonder die lijst blijft het oude formaat gelden (`token_endpoint_auth_method` ontbreekt of is "none").
  const methoden = d.token_endpoint_auth_methods_supported;
  const methode = d.token_endpoint_auth_method;
  if (methoden !== undefined) {
    if (!isNietLegeTekenreeksLijst(methoden)) {
      fout('token_endpoint_auth_methods_supported moet een niet-lege lijst van tekenreeksen zijn', 'auth_methoden_ongeldig');
    }
    if (methode !== undefined && (typeof methode !== 'string' || !methode.trim())) {
      fout('token_endpoint_auth_method moet een niet-lege tekenreeks zijn', 'auth_methode_ongeldig');
    }
    if (!methoden.includes('none')) {
      fout('token_endpoint_auth_methods_supported bevat geen ondersteunde methode "none" (publieke klant)', 'auth_methode_niet_ondersteund');
    }
  } else if (methode !== undefined && methode !== 'none') {
    fout('alleen token_endpoint_auth_method "none" (publieke klant)', 'auth_methode_niet_ondersteund');
  }
  if (d.grant_types !== undefined) {
    if (!isNietLegeTekenreeksLijst(d.grant_types)) {
      fout('grant_types moet een niet-lege lijst van tekenreeksen zijn', 'grant_types_ongeldig');
    }
    if (!d.grant_types.includes('authorization_code')) {
      fout('grant_types moet "authorization_code" bevatten', 'grant_types_zonder_authorization_code');
    }
  }
  if (d.response_types !== undefined) {
    if (!isNietLegeTekenreeksLijst(d.response_types)) {
      fout('response_types moet een niet-lege lijst van tekenreeksen zijn', 'response_types_ongeldig');
    }
    if (!d.response_types.includes('code')) {
      fout('response_types moet "code" bevatten', 'response_types_zonder_code');
    }
  }
  const nf = regels.naamFout(naam.slice(0, 80), uris as string[]);
  if (nf) fout(nf, 'client_name_afgewezen');
  return { client_id: id, client_name: naam.slice(0, 80), redirect_uris: uris as string[], token_endpoint_auth_method: 'none' };
}

/** Cache-Control: max-age → bewaartijd, begrensd op [1 min, 24 u]; no-store/no-cache → minimum. */
export function bewaarTijd(cacheControl: string): number {
  const cc = cacheControl.toLowerCase();
  if (/\bno-store\b|\bno-cache\b/.test(cc)) return TTL_MIN;
  const m = /\bmax-age=(\d+)/.exec(cc);
  if (!m) return TTL_STANDAARD;
  return Math.min(TTL_MAX, Math.max(TTL_MIN, Number(m[1]) * 1000));
}

export const CACHE_MAX = 500;
const cache = new Map<string, { klant: CimdKlant; tot: number }>();
// SEC-002 (slot m, MR-3/NET-2/MRG-04): ook mislukkingen kort onthouden (anders wordt hetzelfde slechte adres bij elke authorize opnieuw
// opgehaald), gelijktijdige verzoeken voor hetzelfde adres samenvoegen, en een plafond op het aantal tegelijk lopende ophalingen.
const NEG_TTL_MS = 60 * 1000;
export const MAX_GELIJKTIJDIG = 8;
/** Hoe lang na het verlopen een cachewaarde van een bekende klant nog mag dienen als het plafond vol is (slot m2). */
export const VEROUDERD_MAX_MS = TTL_MAX;
const mislukt = new Map<string, { code: CimdFout; detail: string; oorzaak?: CimdOorzaak; tot: number }>();
const onderweg = new Map<string, Promise<CimdKlant>>();
let lopend = 0;
export const _legeCimdCache = () => { cache.clear(); mislukt.clear(); onderweg.clear(); lopend = 0; };
/** Voor tests en de stand: hoeveel ophalingen lopen er nu en hoeveel ingangen er in de positieve/negatieve opslag staan. */
export const cimdLopend = () => lopend;
export const _cimdCacheStand = () => ({ positief: cache.size, negatief: mislukt.size, lopend });

const klantVoldoetAanRegels = (klant: CimdKlant, regels: CimdRegels): boolean =>
  klant.redirect_uris.every((u) => regels.redirectToegestaan(u)) && !regels.naamFout(klant.client_name, klant.redirect_uris);

function ruimPositieveCacheOp(nu: number): void {
  if (cache.size <= CACHE_MAX) return;
  for (const [k, v] of cache) if (nu - v.tot > VEROUDERD_MAX_MS) cache.delete(k);
  if (cache.size > CACHE_MAX) for (const [k, v] of cache) if (v.tot <= nu) cache.delete(k);
  while (cache.size > CACHE_MAX) {
    const k = cache.keys().next().value;
    if (k === undefined) break;
    cache.delete(k);
  }
}

function ruimNegatieveCacheOp(nu: number): void {
  if (mislukt.size <= CACHE_MAX) return;
  for (const [k, v] of mislukt) if (v.tot <= nu) mislukt.delete(k);
  while (mislukt.size > CACHE_MAX) {
    const k = mislukt.keys().next().value;
    if (k === undefined) break;
    mislukt.delete(k);
  }
}

async function haalEnControleer(id: string, regels: CimdRegels, ophaler: Ophaler, nu: number): Promise<CimdKlant> {
  const r = await ophaler(id);
  if (r.status !== 200) throw new CimdFoutmelding('CIMD_STATUS', String(r.status), r.status >= 300 && r.status < 400 ? 'http_omleiding_geweigerd' : 'http_status_niet_200');
  if (!/^application\/([a-z.+-]*\+)?json\b/i.test(r.contentType.trim())) throw new CimdFoutmelding('CIMD_GEEN_JSON', r.contentType.slice(0, 60), 'geen_json_inhoudstype');
  if (Buffer.byteLength(r.body) > MAX_BYTES) throw new CimdFoutmelding('CIMD_TE_GROOT', 'document groter dan 16 KB', 'antwoord_te_groot');
  let doc: unknown;
  try { doc = JSON.parse(r.body); } catch { throw new CimdFoutmelding('CIMD_GEEN_JSON', 'ongeldige JSON', 'ongeldige_json'); }
  const klant = valideerCimd(doc, id, regels);
  mislukt.delete(id);
  cache.delete(id);
  cache.set(id, { klant, tot: nu + bewaarTijd(r.cacheControl) });
  ruimPositieveCacheOp(nu);
  return klant;
}

/** Haal en controleer het document (met cache). Gooit CimdFoutmelding. */
export async function cimdKlant(id: string, regels: CimdRegels, ophaler: Ophaler = httpsOphaler, nu = Date.now()): Promise<CimdKlant> {
  if (!cimdAan()) throw new CimdFoutmelding('CIMD_UIT', 'CIMD staat uit (MCP_CIMD=uit)', 'cimd_uitgeschakeld');
  if (!isCimdClientId(id)) {
    const diag = diagnoseCimdAdres(id);
    throw new CimdFoutmelding(diag.code, diag.detail, diag.oorzaak);
  }
  const c = cache.get(id);
  if (c && c.tot > nu) {
    if (klantVoldoetAanRegels(c.klant, regels)) return c.klant;
    cache.delete(id);
  }
  const m = mislukt.get(id);
  if (m) {
    if (m.tot > nu) throw new CimdFoutmelding(m.code, m.detail, m.oorzaak);
    mislukt.delete(id);
  }
  const al = onderweg.get(id);
  if (al) return al;
  if (lopend >= MAX_GELIJKTIJDIG) {
    // SEC-002 (slot m2): het plafond is vol. Een bekende klant (rij in de tabel) met een verlopen cachewaarde van hoogstens
    // VEROUDERD_MAX_MS oud krijgt die waarde — opnieuw getoetst aan de huidige regels; anders eerlijk «server bezet» (niet «dit adres»).
    const huidig = cache.get(id);
    if (regels.verouderdBijDrukte && huidig && nu - huidig.tot <= VEROUDERD_MAX_MS && klantVoldoetAanRegels(huidig.klant, regels)) {
      regels.bijVerouderd?.();
      return huidig.klant;
    }
    throw new CimdFoutmelding('CIMD_BEZET', 'te veel gelijktijdige ophalingen op de server', 'server_bezet');
  }
  lopend++;
  const p = haalEnControleer(id, regels, ophaler, nu).catch((e: unknown) => {
    const f = e instanceof CimdFoutmelding ? e : new CimdFoutmelding('CIMD_NETWERK', String((e as Error)?.message ?? e).slice(0, 80), 'netwerkfout');
    // Als het externe metadatadocument zelf ongeldig is geworden, mag een oudere positieve cachewaarde ook bij drukte niet meer dienen.
    if (f.code === 'CIMD_ONGELDIG') cache.delete(id);
    const detail = f.message.startsWith(`${f.code}: `) ? f.message.slice(f.code.length + 2) : '';
    mislukt.delete(id);
    mislukt.set(id, { code: f.code, detail, oorzaak: f.oorzaak, tot: nu + NEG_TTL_MS });
    ruimNegatieveCacheOp(nu);
    throw f;
  }).finally(() => { lopend--; onderweg.delete(id); });
  onderweg.set(id, p);
  return p;
}
