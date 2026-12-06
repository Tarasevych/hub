// Huis vNext — adapter Home Assistant via zijn REST-API (uitgaand vanaf de server, langlevend token).
// ThinQ Connect staat apart in backend/huis-adapter-thinq.ts en is niet «beschikbaar» in de catalogus.
//   https://developers.home-assistant.io/docs/api/rest/
// Wat hij doet: verbinding testen (/api/, /api/config), alle entiteiten lezen (/api/states) en vertalen naar mogelijkheden en
// waargenomen toestanden, een opdracht sturen (/api/services/<domein>/<dienst>) en daarna de toestand opnieuw lezen (de ACK),
// geschiedenis van meetwaarden (/api/history/period) voor energie.
// Wat hij NIET doet: poorten openzetten, inkomend verkeer, geheimen loggen, toestanden verzinnen. Een adres zonder antwoord geeft
// 'offline'; 'unavailable' bij HA wordt kwaliteit 'onbeschikbaar'. Het token komt alleen versleuteld uit de database (huis-vnext.ts).
import http from 'node:http';
import https from 'node:https';
import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { adresSoort, ipv4UitV6, ipv6Groepen } from '../shared/extern-bureaublad';
import type { Mogelijkheid, MogelijkheidSoort, Toestand } from '../shared/huis-model';
import { knipTekst, tekstVeilig } from '../server/platform/json-veilig';

export type HaEntiteit = { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string; last_updated?: string };
export type OntdektApparaat = { bronId: string; naam: string; soort: string; fabrikant: string; model: string; mogelijkheden: Mogelijkheid[]; kritiek: boolean; online: boolean | null; laatstGezien: string | null; toestanden: Omit<Toestand, 'ontvangenOp'>[] };
export type HaFout = 'ADRES_ONGELDIG' | 'ADRES_GEWEIGERD' | 'TOESTEL_NIET_VERTROUWD' | 'TOKEN_GEWEIGERD' | 'GEEN_ANTWOORD' | 'ANTWOORD_ONGELDIG' | 'TE_GROOT' | 'ONBEKEND';
export type VertrouwdToestelRegel = { protocol: 'http:' | 'https:' | null; host: string; poort: number | null; patroon: string };

const TIMEOUT_MS = 8000;
const MAX_BYTES = 6_000_000;

const stripBrackets = (host: string): string => host.toLowerCase().replace(/^\[|\]$/g, '');
const isIpLiteral = (host: string): boolean => isIP(host) !== 0 || ipv6Groepen(host) !== null;
/** Hyper-V-beheersubnet tussen Windows-host (pc-adres) en productieserver (serveradres): altijd verboden voor HA. */
// Beheersubnet van de server uit de serveromgeving (MR_BEHEERSUBNET, bv. "192.0.2.0/24"). Zonder geldige waarde geldt 10.0.0.0/8 (faalt dicht).
function beheersubnet(): { net: number; masker: number } {
  const ruw = (process.env.MR_BEHEERSUBNET || '').trim();
  const geldig = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(ruw);
  const [adres, bits] = geldig ? ruw.split('/') : ['10.0.0.0', '8'];
  const o = adres.split('.').map(Number);
  const n = ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
  const b = Number(bits);
  const masker = b === 0 ? 0 : (0xffffffff << (32 - b)) >>> 0;
  return { net: (n & masker) >>> 0, masker };
}
export function isHypervBeheerAdres(adres: string): boolean {
  const schoon = stripBrackets(adres);
  const v4 = ipv4UitV6(schoon) ?? schoon;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v4);
  if (!m) return false;
  const n = ((+m[1] << 24) | (+m[2] << 16) | (+m[3] << 8) | +m[4]) >>> 0;
  const { net, masker } = beheersubnet();
  return ((n & masker) >>> 0) === net;
}
function canoniekIp(adres: string): string {
  const schoon = stripBrackets(adres);
  const v4 = ipv4UitV6(schoon);
  if (v4) return v4;
  const g = ipv6Groepen(schoon);
  return g ? g.map((n) => n.toString(16)).join(':') : schoon;
}
function isVerbodenHostnaam(h: string): boolean {
  return !h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal');
}
function isVerbodenIp(ip: string): boolean {
  const soort = adresSoort(ip);
  return soort === 'loopback' || soort === 'verboden' || isHypervBeheerAdres(ip);
}

/**
 * Ontleedt en valideert één regel uit de gecontroleerde lijst van vertrouwde toestellen
 * (bv. `http://192.168.1.50:8123`, `192.168.1.50:8123`, `192.168.1.50` of `ha.thuis.lan:8123`).
 * Wildcards, loopback, link-local en het Hyper-V-beheersubnet (beheersubnet/24) worden altijd geweigerd.
 */
export function parseVertrouwdToestel(raw: unknown): VertrouwdToestelRegel | null {
  const tekst = String(raw ?? '').trim();
  if (!tekst || tekst.includes('*') || /\s/.test(tekst)) return null;
  const heeftSchema = /^[a-z][a-z0-9+.-]*:\/\//i.test(tekst);
  let u: URL;
  try { u = new URL(heeftSchema ? tekst : `http://${tekst}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  if (u.pathname && u.pathname !== '/') return null;
  const host = stripBrackets(u.hostname);
  if (isVerbodenHostnaam(host)) return null;
  if (isIpLiteral(host) && isVerbodenIp(host)) return null;
  const poort = u.port ? Number(u.port) : null;
  if (poort !== null && (!Number.isInteger(poort) || poort < 1 || poort > 65535)) return null;
  const protocol = heeftSchema ? (u.protocol as 'http:' | 'https:') : null;
  const hostTekst = host.includes(':') ? `[${host}]` : host;
  const patroon = `${protocol ? `${protocol}//` : ''}${hostTekst}${poort ? `:${poort}` : ''}`;
  return { protocol, host, poort, patroon };
}

export function vertrouwdeToestellenUitEnv(): VertrouwdToestelRegel[] {
  const ruw = String(process.env.HUIS_VERTROUWDE_TOESTELLEN ?? '').trim();
  if (!ruw) return [];
  const uit: VertrouwdToestelRegel[] = [];
  for (const deel of ruw.split(/[,\n;]+/)) {
    const r = parseVertrouwdToestel(deel);
    if (r) uit.push(r);
  }
  return uit;
}

let extraVertrouwdeBron: (() => Promise<string[]>) | null = null;
export function zetVertrouwdeToestellenBron(bron: (() => Promise<string[]>) | null): void {
  extraVertrouwdeBron = bron;
}
async function alleVertrouwdeToestellen(): Promise<VertrouwdToestelRegel[]> {
  const lijst = [...vertrouwdeToestellenUitEnv()];
  if (extraVertrouwdeBron) {
    try {
      for (const s of await extraVertrouwdeBron()) {
        const r = parseVertrouwdToestel(s);
        if (r) lijst.push(r);
      }
    } catch { /* bij DB-storing blijft alleen de expliciete omgevingslijst gelden (fail-closed) */ }
  }
  return lijst;
}

function toestelVertrouwd(u: URL, opgelosteIps: string[], lijst: ReadonlyArray<VertrouwdToestelRegel>): boolean {
  if (!lijst.length || !opgelosteIps.length) return false;
  const host = stripBrackets(u.hostname);
  const doelPoort = u.port ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80);
  const canoniekeDoelIps = opgelosteIps.map(canoniekIp);
  return lijst.some((r) => {
    if (r.protocol !== null && r.protocol !== u.protocol) return false;
    if (r.poort !== null && r.poort !== doelPoort) return false;
    if (isIpLiteral(r.host)) {
      const verwacht = canoniekIp(r.host);
      return canoniekeDoelIps.every((ip) => ip === verwacht);
    }
    return !isIpLiteral(host) && host === r.host;
  });
}

type HaDnsFn = (host: string) => Promise<string[]>;
const standaardHaDns: HaDnsFn = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);
let haDns: HaDnsFn = standaardHaDns;
/** Alleen voor eenheidstests (DNS-rebinding en vertrouwde-toestellen-poort). */
export function _zetHaDns(fn: HaDnsFn | null): void { haDns = fn ?? standaardHaDns; }

/** Alleen http(s), geen aanmeldgegevens in het adres, geen loopback/link-local/0.0.0.0/beheersubnet/24 en geen onversleuteld http naar publiek IP. */
export function veiligAdres(raw: unknown): { ok: true; adres: string } | { ok: false; fout: HaFout } {
  let u: URL;
  try { u = new URL(String(raw ?? '').trim()); } catch { return { ok: false, fout: 'ADRES_ONGELDIG' }; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return { ok: false, fout: 'ADRES_ONGELDIG' };
  const h = stripBrackets(u.hostname);
  if (isVerbodenHostnaam(h)) return { ok: false, fout: 'ADRES_GEWEIGERD' };
  if (isIpLiteral(h)) {
    if (isVerbodenIp(h)) return { ok: false, fout: 'ADRES_GEWEIGERD' };
    if (u.protocol === 'http:' && adresSoort(h) === 'publiek') return { ok: false, fout: 'ADRES_GEWEIGERD' };
  }
  return { ok: true, adres: `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}` };
}

async function roep(adres: string, token: string, pad: string, init: { method?: string; body?: unknown } = {}): Promise<{ ok: true; data: unknown } | { ok: false; fout: HaFout; status?: number }> {
  const basis = veiligAdres(adres);
  if (!basis.ok) return basis;
  let doel: URL;
  try { doel = new URL(`${basis.adres}${pad}`); } catch { return { ok: false, fout: 'ADRES_ONGELDIG' }; }
  const host = stripBrackets(doel.hostname);
  let adressen: string[];
  if (isIpLiteral(host)) {
    const v4 = ipv4UitV6(host);
    adressen = [isIP(host) !== 0 ? host : (v4 ?? canoniekIp(host))];
  } else {
    // SEC-002: ook het opzoeken van de naam heeft een grens (een trage naamserver van de gebruiker hield het verzoek anders onbeperkt vast).
    let dnsTimer: NodeJS.Timeout | undefined;
    try { adressen = await Promise.race([haDns(host), new Promise<never>((_, weiger) => { dnsTimer = setTimeout(() => weiger(new Error('DNS_TIJD')), TIMEOUT_MS); })]); }
    catch { return { ok: false, fout: 'GEEN_ANTWOORD' }; }
    finally { clearTimeout(dnsTimer); }
    if (!Array.isArray(adressen)) return { ok: false, fout: 'GEEN_ANTWOORD' };
  }
  if (!adressen.length) return { ok: false, fout: 'GEEN_ANTWOORD' };
  if (adressen.some((ip) => isIP(ip) === 0 && ipv6Groepen(ip) === null)) return { ok: false, fout: 'ADRES_GEWEIGERD' };
  if (adressen.some((ip) => isVerbodenIp(ip))) return { ok: false, fout: 'ADRES_GEWEIGERD' };
  if (doel.protocol === 'http:' && adressen.some((ip) => adresSoort(ip) === 'publiek')) return { ok: false, fout: 'ADRES_GEWEIGERD' };
  const lokaalOfHttp = doel.protocol === 'http:' || adressen.some((ip) => { const s = adresSoort(ip); return s === 'prive' || s === 'cgnat'; });
  if (lokaalOfHttp) {
    const vertrouwd = await alleVertrouwdeToestellen();
    if (!toestelVertrouwd(doel, adressen, vertrouwd)) return { ok: false, fout: 'TOESTEL_NIET_VERTROUWD' };
  }
  const gekozenIp = isIP(adressen[0]) !== 0 ? adressen[0] : canoniekIp(adressen[0]);
  const familie = isIP(gekozenIp) === 6 ? 6 : 4;
  const gepindeLookup = (_hostname: string, opts: { all?: boolean } | number | undefined, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
    const alles = typeof opts === 'object' && opts !== null && Boolean(opts.all);
    if (alles) return cb(null, [{ address: gekozenIp, family: familie }]);
    return cb(null, gekozenIp, familie);
  };
  const payload = init.body === undefined ? undefined : Buffer.from(JSON.stringify(init.body), 'utf8');
  const mod = doel.protocol === 'https:' ? https : http;
  return new Promise((resolve) => {
    let klaar = false;
    const afronden = (uit: { ok: true; data: unknown } | { ok: false; fout: HaFout; status?: number }) => {
      if (klaar) return;
      klaar = true;
      clearTimeout(timer);
      resolve(uit);
    };
    const req = mod.request(doel, {
      method: init.method || 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json',
        ...(payload ? { 'content-length': String(payload.byteLength) } : {}),
      },
      lookup: gepindeLookup as never,
      timeout: TIMEOUT_MS,
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status === 401 || status === 403) { res.resume(); return afronden({ ok: false, fout: 'TOKEN_GEWEIGERD', status }); }
      const opgegeven = Number(res.headers['content-length'] || 0);
      if (opgegeven > MAX_BYTES) { res.destroy(); return afronden({ ok: false, fout: 'TE_GROOT' }); }
      const stukken: Buffer[] = [];
      let totaal = 0;
      res.on('data', (stuk: Buffer) => {
        totaal += stuk.byteLength;
        if (totaal > MAX_BYTES) { res.destroy(); afronden({ ok: false, fout: 'TE_GROOT' }); return; }
        stukken.push(stuk);
      });
      res.on('error', () => afronden({ ok: false, fout: 'GEEN_ANTWOORD' }));
      res.on('end', () => {
        if (klaar) return;
        if (status < 200 || status >= 300) return afronden({ ok: false, fout: 'ANTWOORD_ONGELDIG', status });
        const tekst = Buffer.concat(stukken).toString('utf8');
        try { return afronden({ ok: true, data: tekst ? JSON.parse(tekst) : null }); }
        catch { return afronden({ ok: false, fout: 'ANTWOORD_ONGELDIG', status }); }
      });
    });
    const timer = setTimeout(() => { req.destroy(); afronden({ ok: false, fout: 'GEEN_ANTWOORD' }); }, TIMEOUT_MS);
    req.on('timeout', () => { req.destroy(); afronden({ ok: false, fout: 'GEEN_ANTWOORD' }); });
    req.on('error', () => afronden({ ok: false, fout: 'GEEN_ANTWOORD' }));
    if (payload) req.write(payload);
    req.end();
  });
}

export async function haVerbinden(adres: string, token: string): Promise<{ ok: true; versie: string; locatie: string; entiteiten: number } | { ok: false; fout: HaFout }> {
  const a = await roep(adres, token, '/api/');
  if (!a.ok) return a;
  const c = await roep(adres, token, '/api/config');
  const cfg = (c.ok && c.data && typeof c.data === 'object' ? c.data : {}) as Record<string, unknown>;
  const s = await roep(adres, token, '/api/states');
  return { ok: true, versie: tekst(cfg.version, 40), locatie: tekst(cfg.location_name, 120), entiteiten: s.ok && Array.isArray(s.data) ? s.data.length : 0 };
}

const getal = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);
const kw = (state: string) => (state === 'unavailable' ? 'onbeschikbaar' : state === 'unknown' || state === '' ? 'onbekend' : 'gemeten') as Toestand['kwaliteit'];

// SEC-002 (integraties-05): de bron is een server van de GEBRUIKER en dus niet te vertrouwen. Alles wat van daar in de databank
// komt, is begrensd en vrij van stuurtekens (een NUL-teken of een tijd die geen tijd is liet de hele transactie mislukken), en
// een antwoord dat geen entiteit is, wordt geweigerd in plaats van een uitzondering te geven.
export const HA_GRENZEN = Object.freeze({ bronId: 255, naam: 120, eenheid: 40, klasse: 40, toestand: 200, entiteiten: 2000, reeksen: 200, punten: 2000 });
/**
 * Tekst van de bron: alleen tekst of getal, zonder stuurtekens, hoogstens `max` tekens. SEC-002 (na de toetsing): een eenzame
 * surrogaat (van de bron zelf, of de helft van een emoji die `.slice` overliet) wordt U+FFFD en het afkappen breekt nooit een
 * paar — jsonb weigert «\ud83d» en liet zo de hele synchronisatie of het nalezen van een opdracht mislukken (22P02, 500).
 */
function tekst(v: unknown, max: number): string {
  const s = typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  return knipTekst(tekstVeilig(s.replace(/[\u0000-\u001f\u007f]/g, ' ')), max).trim();
}
/** Tijd van de bron → ISO, of null als het geen bruikbare tijd is (tussen 1970 en 3000). */
function isoTijd(v: unknown): string | null {
  if (typeof v !== 'string' || !v || v.length > 40) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) && ms >= 0 && ms < 32_503_680_000_000 ? new Date(ms).toISOString() : null;
}
/** Een entiteit zoals HA ze geeft: een object met een entity_id «domein.naam» van redelijke lengte. */
function isEntiteit(e: unknown): e is HaEntiteit {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
  const id = (e as { entity_id?: unknown }).entity_id;
  return typeof id === 'string' && id.length <= HA_GRENZEN.bronId && /^[A-Za-z0-9_]+\.[A-Za-z0-9_.-]+$/.test(id);
}
/** Eén HA-entiteit → apparaat met mogelijkheden en waargenomen toestanden. Alleen wat het domein + de attributen echt zeggen. */
export function vertaalEntiteit(ruw: HaEntiteit): OntdektApparaat | null {
  if (!isEntiteit(ruw)) return null;
  // Genormaliseerde kopie: toestand als begrensde tekst, attributen altijd een object.
  const e = { entity_id: ruw.entity_id, state: tekst(ruw.state, HA_GRENZEN.toestand) };
  const [domein] = e.entity_id.split('.');
  const a = (ruw.attributes && typeof ruw.attributes === 'object' && !Array.isArray(ruw.attributes) ? ruw.attributes : {}) as Record<string, unknown>;
  const naam = tekst(a.friendly_name, HA_GRENZEN.naam) || e.entity_id.slice(0, HA_GRENZEN.naam);
  const klasse = tekst(a.device_class, HA_GRENZEN.klasse);
  const eenheid = tekst(a.unit_of_measurement, HA_GRENZEN.eenheid);
  const op = isoTijd(ruw.last_changed) ?? isoTijd(ruw.last_updated);
  const k = kw(e.state);
  const m: Mogelijkheid[] = []; const t: Omit<Toestand, 'ontvangenOp'>[] = [];
  const aanUit = (schrijven: boolean) => { m.push({ soort: 'aan_uit', lezen: true, schrijven }); t.push({ kenmerk: 'aan', waarde: k === 'gemeten' ? e.state === 'on' : null, eenheid: '', waargenomenOp: op, kwaliteit: k }); };
  switch (domein) {
    case 'light': {
      aanUit(true);
      const modi = Array.isArray(a.supported_color_modes) ? a.supported_color_modes.map(String) : [];
      if (modi.some((x) => ['brightness', 'color_temp', 'hs', 'rgb', 'rgbw', 'rgbww', 'xy', 'white'].includes(x))) { m.push({ soort: 'helderheid', lezen: true, schrijven: true, eenheid: '%', bereik: [0, 100] }); const b = getal(a.brightness); t.push({ kenmerk: 'helderheid', waarde: b === null ? null : Math.round((b / 255) * 100), eenheid: '%', waargenomenOp: op, kwaliteit: k }); }
      if (modi.includes('color_temp')) { const min = getal(a.min_color_temp_kelvin) ?? 2000, max = getal(a.max_color_temp_kelvin) ?? 6500; m.push({ soort: 'kleurtemperatuur', lezen: true, schrijven: true, eenheid: 'K', bereik: [min, max] }); t.push({ kenmerk: 'kleurtemperatuur', waarde: getal(a.color_temp_kelvin), eenheid: 'K', waargenomenOp: op, kwaliteit: k }); }
      break;
    }
    case 'switch': case 'input_boolean': case 'fan': case 'siren': aanUit(domein !== 'siren'); if (domein === 'siren') m[m.length - 1].kritiek = true; break;
    case 'sensor': {
      const soort: MogelijkheidSoort = klasse === 'temperature' ? 'temperatuur' : klasse === 'humidity' ? 'vochtigheid' : klasse === 'power' ? 'vermogen' : klasse === 'energy' ? 'energie' : klasse === 'battery' ? 'batterij' : 'meting';
      m.push({ soort, lezen: true, schrijven: false, eenheid, klasse });
      t.push({ kenmerk: soort === 'meting' ? 'meting' : soort, waarde: k === 'gemeten' ? (getal(e.state) ?? e.state) : null, eenheid, waargenomenOp: op, kwaliteit: k });
      break;
    }
    case 'binary_sensor': {
      const soort: MogelijkheidSoort = ['door', 'window', 'opening', 'garage_door', 'lock'].includes(klasse) ? 'contact' : ['motion', 'occupancy', 'presence'].includes(klasse) ? 'beweging' : klasse === 'moisture' ? 'water' : klasse === 'smoke' ? 'rook' : ['gas', 'carbon_monoxide'].includes(klasse) ? 'gas' : 'contact';
      m.push({ soort, lezen: true, schrijven: false, klasse, kritiek: soort === 'rook' || soort === 'gas' });
      t.push({ kenmerk: soort, waarde: k === 'gemeten' ? e.state === 'on' : null, eenheid: '', waargenomenOp: op, kwaliteit: k });
      break;
    }
    case 'climate': {
      m.push({ soort: 'temperatuur', lezen: true, schrijven: false, eenheid: '°C' });
      t.push({ kenmerk: 'temperatuur', waarde: getal(a.current_temperature), eenheid: '°C', waargenomenOp: op, kwaliteit: getal(a.current_temperature) === null ? 'onbekend' : k });
      m.push({ soort: 'doeltemperatuur', lezen: true, schrijven: true, eenheid: '°C', bereik: [getal(a.min_temp) ?? 5, getal(a.max_temp) ?? 35] });
      t.push({ kenmerk: 'doeltemperatuur', waarde: getal(a.temperature), eenheid: '°C', waargenomenOp: op, kwaliteit: k });
      break;
    }
    case 'cover': {
      m.push({ soort: 'open_dicht', lezen: true, schrijven: true, klasse });
      t.push({ kenmerk: 'open', waarde: k === 'gemeten' ? (e.state === 'open' || e.state === 'opening') : null, eenheid: '', waargenomenOp: op, kwaliteit: k });
      if (getal(a.current_position) !== null) { m.push({ soort: 'positie', lezen: true, schrijven: true, eenheid: '%', bereik: [0, 100] }); t.push({ kenmerk: 'positie', waarde: getal(a.current_position), eenheid: '%', waargenomenOp: op, kwaliteit: k }); }
      break;
    }
    case 'lock': m.push({ soort: 'vergrendeld', lezen: true, schrijven: true, kritiek: true }); t.push({ kenmerk: 'vergrendeld', waarde: k === 'gemeten' ? e.state === 'locked' : null, eenheid: '', waargenomenOp: op, kwaliteit: k }); break;
    case 'alarm_control_panel': m.push({ soort: 'alarm', lezen: true, schrijven: true, kritiek: true }); t.push({ kenmerk: 'alarm', waarde: k === 'gemeten' ? e.state : null, eenheid: '', waargenomenOp: op, kwaliteit: k }); break;
    case 'person': case 'device_tracker': m.push({ soort: 'aanwezigheid', lezen: true, schrijven: false }); t.push({ kenmerk: 'aanwezigheid', waarde: k === 'gemeten' ? e.state === 'home' : null, eenheid: '', waargenomenOp: op, kwaliteit: k }); break;
    default: return null; // automation, script, update, zone, sun, weather, … geen apparaat voor deze pagina
  }
  if (getal(a.battery_level) !== null) { m.push({ soort: 'batterij', lezen: true, schrijven: false, eenheid: '%' }); t.push({ kenmerk: 'batterij', waarde: getal(a.battery_level), eenheid: '%', waargenomenOp: op, kwaliteit: k }); }
  return { bronId: e.entity_id, naam, soort: domein, fabrikant: '', model: '', mogelijkheden: m, kritiek: m.some((x) => x.kritiek), online: k !== 'onbeschikbaar', laatstGezien: op, toestanden: t };
}
/**
 * Alle entiteiten van de bron → apparaten. Hoogstens HA_GRENZEN.entiteiten apparaten per antwoord (anders één import = tienduizenden
 * rijen), maar SEC-002 (na de toetsing): de grens mag een apparaat dat de woning AL heeft (of dat uitdrukkelijk gekozen is) nooit
 * wegdrukken — vroeger gold ze voor de eerste 2000 in de (wisselende) volgorde van de bron, en kreeg elk geïmporteerd apparaat
 * daarna bij elke synchronisatie «offline/onbeschikbaar», ook rook- en gasmelders. Nu: eerst alles uit `altijd`, daarna de rest
 * in vaste volgorde (entity_id). `afgekapt` = apparaten die alleen door de grens niet getoond zijn; `gezien` = elke geldige
 * entity_id in het antwoord (een apparaat is pas «weg» als de bron het echt niet meer noemt).
 */
export async function haOntdekken(adres: string, token: string, opties: { altijd?: ReadonlySet<string> } = {}): Promise<{ ok: true; apparaten: OntdektApparaat[]; overgeslagen: number; afgekapt: number; gezien: ReadonlySet<string> } | { ok: false; fout: HaFout }> {
  const s = await roep(adres, token, '/api/states');
  if (!s.ok) return s;
  if (!Array.isArray(s.data)) return { ok: false, fout: 'ANTWOORD_ONGELDIG' };
  const gezien = new Set<string>(); const geldig: HaEntiteit[] = [];
  for (const e of s.data as unknown[]) if (isEntiteit(e) && !gezien.has(e.entity_id)) { gezien.add(e.entity_id); geldig.push(e); }
  geldig.sort((x, y) => (x.entity_id < y.entity_id ? -1 : x.entity_id > y.entity_id ? 1 : 0));
  const altijd = opties.altijd ?? new Set<string>();
  const apparaten: OntdektApparaat[] = []; let overgeslagen = 0, afgekapt = 0;
  for (const e of geldig) { if (!altijd.has(e.entity_id)) continue; const a = vertaalEntiteit(e); if (a) apparaten.push(a); else overgeslagen++; }
  for (const e of geldig) {
    if (altijd.has(e.entity_id)) continue;
    const a = vertaalEntiteit(e);
    if (!a) { overgeslagen++; continue; }
    if (apparaten.length < HA_GRENZEN.entiteiten) apparaten.push(a); else { overgeslagen++; afgekapt++; }
  }
  return { ok: true, apparaten, overgeslagen, afgekapt, gezien };
}
export async function haLezen(adres: string, token: string, entityId: string): Promise<OntdektApparaat | null | 'fout'> {
  const r = await roep(adres, token, `/api/states/${encodeURIComponent(entityId)}`);
  if (!r.ok) return r.fout === 'ANTWOORD_ONGELDIG' && r.status === 404 ? null : 'fout';
  // SEC-002: «200 zonder inhoud», een lijst of een ANDERE entiteit is geen waarneming van deze entiteit → 'fout' (geen uitzondering,
  // geen toestand van een ander apparaat onder dit apparaat).
  if (!isEntiteit(r.data) || r.data.entity_id !== entityId) return 'fout';
  return vertaalEntiteit(r.data) ?? 'fout';
}
/** Gewenste toestand → HA-dienst. Alleen voor schrijfbare mogelijkheden; kritieke komen hier alleen na step-up van een mens. */
export function haDienstVoor(entityId: string, mogelijkheid: MogelijkheidSoort, waarde: Record<string, unknown>): { domein: string; dienst: string; data: Record<string, unknown> } | null {
  const [domein] = entityId.split('.');
  const data: Record<string, unknown> = { entity_id: entityId };
  switch (mogelijkheid) {
    case 'aan_uit': if (!['light', 'switch', 'input_boolean', 'fan', 'siren'].includes(domein)) return null; return { domein, dienst: waarde.aan ? 'turn_on' : 'turn_off', data };
    case 'helderheid': if (domein !== 'light') return null; return { domein, dienst: 'turn_on', data: { ...data, brightness_pct: Number(waarde.waarde) } };
    case 'kleurtemperatuur': if (domein !== 'light') return null; return { domein, dienst: 'turn_on', data: { ...data, color_temp_kelvin: Number(waarde.waarde) } };
    case 'doeltemperatuur': if (domein !== 'climate') return null; return { domein, dienst: 'set_temperature', data: { ...data, temperature: Number(waarde.waarde) } };
    case 'open_dicht': if (domein !== 'cover') return null; return { domein, dienst: waarde.actie === 'open' ? 'open_cover' : waarde.actie === 'dicht' ? 'close_cover' : 'stop_cover', data };
    case 'positie': if (domein !== 'cover') return null; return { domein, dienst: 'set_cover_position', data: { ...data, position: Number(waarde.waarde) } };
    case 'vergrendeld': if (domein !== 'lock') return null; return { domein, dienst: waarde.aan ? 'lock' : 'unlock', data };
    case 'alarm': if (domein !== 'alarm_control_panel') return null; return { domein, dienst: waarde.aan ? 'alarm_arm_away' : 'alarm_disarm', data };
    default: return null;
  }
}
export async function haStuur(adres: string, token: string, d: { domein: string; dienst: string; data: Record<string, unknown> }): Promise<{ ok: true } | { ok: false; fout: HaFout }> {
  const r = await roep(adres, token, `/api/services/${encodeURIComponent(d.domein)}/${encodeURIComponent(d.dienst)}`, { method: 'POST', body: d.data });
  return r.ok ? { ok: true } : r;
}
/** Zegt of de waargenomen toestand na de opdracht overeenkomt met wat gevraagd was (de echte ACK). */
export function komtOvereen(mogelijkheid: MogelijkheidSoort, waarde: Record<string, unknown>, toestanden: ReadonlyArray<Pick<Toestand, 'kenmerk' | 'waarde'>>): boolean {
  const v = (k: string) => toestanden.find((t) => t.kenmerk === k)?.waarde;
  switch (mogelijkheid) {
    case 'aan_uit': return v('aan') === waarde.aan;
    case 'helderheid': { const n = Number(v('helderheid')); return Number.isFinite(n) && Math.abs(n - Number(waarde.waarde)) <= 2; }
    case 'kleurtemperatuur': { const n = Number(v('kleurtemperatuur')); return Number.isFinite(n) && Math.abs(n - Number(waarde.waarde)) <= 60; }
    case 'doeltemperatuur': { const n = Number(v('doeltemperatuur')); return Number.isFinite(n) && Math.abs(n - Number(waarde.waarde)) <= 0.3; }
    case 'open_dicht': return waarde.actie === 'stop' ? true : v('open') === (waarde.actie === 'open');
    case 'positie': { const n = Number(v('positie')); return Number.isFinite(n) && Math.abs(n - Number(waarde.waarde)) <= 3; }
    case 'vergrendeld': return v('vergrendeld') === waarde.aan;
    case 'alarm': return waarde.aan ? String(v('alarm')).startsWith('armed') : v('alarm') === 'disarmed';
    default: return false;
  }
}
export async function haGeschiedenis(adres: string, token: string, entityIds: string[], vanIso: string): Promise<{ ok: true; reeksen: Record<string, Array<{ op: string; waarde: number }>> } | { ok: false; fout: HaFout }> {
  const r = await roep(adres, token, `/api/history/period/${encodeURIComponent(vanIso)}?filter_entity_id=${encodeURIComponent(entityIds.join(','))}&minimal_response&no_attributes`);
  if (!r.ok) return r;
  const reeksen: Record<string, Array<{ op: string; waarde: number }>> = {};
  // SEC-002: alleen reeksen van gevraagde entiteiten, hoogstens HA_GRENZEN.reeksen; een punt dat geen object is of geen tijd heeft
  // valt weg (vroeger gaf [null] een uitzondering en dus een 500).
  const gevraagd = new Set(entityIds);
  let aantal = 0;
  for (const reeks of Array.isArray(r.data) ? r.data : []) {
    if (!Array.isArray(reeks) || !reeks.length || aantal >= HA_GRENZEN.reeksen) continue;
    const eerste = reeks[0] as { entity_id?: unknown } | null;
    const id = eerste && typeof eerste === 'object' && typeof eerste.entity_id === 'string' ? eerste.entity_id : '';
    if (!id || !gevraagd.has(id) || reeksen[id]) continue;
    const punten: Array<{ op: string; waarde: number }> = [];
    for (const x of reeks as unknown[]) {
      if (punten.length >= HA_GRENZEN.punten) break;
      if (!x || typeof x !== 'object') continue;
      const p = x as { state?: unknown; last_changed?: unknown; last_updated?: unknown };
      const op = isoTijd(p.last_changed) ?? isoTijd(p.last_updated);
      const waarde = getal(p.state);
      if (op && waarde !== null) punten.push({ op, waarde });
    }
    reeksen[id] = punten; aantal++;
  }
  return { ok: true, reeksen };
}
