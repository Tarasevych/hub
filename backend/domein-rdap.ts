// DOMEIN-001, Віха 4, частина 4.2 — безкоштовна перевірка, чи зайнятий домен: спершу DNS (NS/SOA), потім RDAP офіційного реєстру з IANA.
// DOMEIN-001, mijlpaal 4, deel 4.2 — kosteloze beschikbaarheidscontrole: eerst DNS (NS/SOA), dan RDAP van het officiële register uit IANA.
//
// Правила · Regels:
//   • 0 євро, без посередників: лише публічний DNS і сервер реєстру з https://data.iana.org/rdap/dns.json (24 години в пам'яті);
//     0 euro, geen tussenpartijen: alleen openbare DNS en de registerserver uit de IANA-tabel (24 uur in geheugen);
//   • у запиті лише ASCII-ім'я домену, без жодних даних людини; у журнали — лише код результату;
//     alleen de ASCII-domeinnaam gaat mee; in logboeken alleen de uitslagcode;
//   • вихід у мережу лише через pinnedFetch (HTTPS, без приватних адрес), переспрямування — щонайбільше 3, лише HTTPS;
//     netwerk alleen via pinnedFetch, hoogstens 3 doorverwijzingen, alleen HTTPS;
//   • перевірені форми відповідей rdap.hostmaster.ua (30.11.2026): дзеркальне резервування `.kyiv.ua`/`.kiev.ua` приходить
//     з HTTP 200 і `errorCode: 404`, опис «Domain name reserved for registrant …»; `.dp.ua` — 302 на `rdap.dp.ua`;
//     gecontroleerde vormen: gespiegelde reservering komt met HTTP 200 en `errorCode: 404`; `.dp.ua` — 302 naar `rdap.dp.ua`;
//   • `.укр` (`xn--j1amh`), `.be`, `.de`, `.eu` та інші зони без запису в IANA — лише DNS; без NS результат «невідомо», а не «вільний».
//     zones zonder IANA-ingang — alleen DNS; zonder NS is de uitslag «onbekend», niet «vrij».
import { canoniekDomein } from '../shared/domein-idna';
import { Resolver } from 'node:dns/promises';
import { pinnedFetch } from './veilig-ophalen';

export const IANA_RDAP_DNS = 'https://data.iana.org/rdap/dns.json';
export const RDAP_BOOTSTRAP_TTL_MS = 24 * 60 * 60 * 1000;
export const RDAP_MAX_DOORVERWIJZINGEN = 3;

export type RdapStand = 'bezet' | 'vrij' | 'gereserveerd' | 'onbekend' | 'niet_ondersteund';
export type RdapUitslag = {
  domein: string;            // ASCII
  stand: RdapStand;
  bron: 'dns' | 'rdap' | 'geen';
  reden?: string;            // технічний код · technische code
  rdapServer?: string;       // лише хост · alleen host
};

export type RdapAntwoord = { status: number; tekst: string; locatie?: string | null };
export type RdapBronnen = {
  ns: (naam: string) => Promise<string[]>;
  soa: (naam: string) => Promise<unknown>;
  haal: (url: string) => Promise<RdapAntwoord>;
  nu?: () => number;
};

type Bootstrap = { geladen: number; tabel: Map<string, string> };
let bootstrapGeheugen: Bootstrap | null = null;
export const bootstrapWissen = () => { bootstrapGeheugen = null; };

/** Розбір таблиці IANA: зона → перша HTTPS-адреса. · IANA-tabel lezen: zone → eerste HTTPS-adres. */
export function leesBootstrap(json: string): Map<string, string> {
  const tabel = new Map<string, string>();
  let d: { services?: unknown };
  try { d = JSON.parse(json); } catch { throw new Error('RDAP_BOOTSTRAP_ONGELDIG'); }
  if (!Array.isArray(d.services)) throw new Error('RDAP_BOOTSTRAP_ONGELDIG');
  for (const s of d.services) {
    if (!Array.isArray(s) || !Array.isArray(s[0]) || !Array.isArray(s[1])) continue;
    const url = (s[1] as unknown[]).map(String).find((u) => /^https:\/\/[^/\s]+\//.test(u));
    if (!url) continue;
    for (const z of s[0] as unknown[]) if (typeof z === 'string' && /^[a-z0-9.-]+$/.test(z.toLowerCase())) tabel.set(z.toLowerCase(), url);
  }
  return tabel;
}

/** Найдовший збіг суфікса. · Langste passende achtervoegsel. */
export function rdapServerVoor(tabel: Map<string, string>, ascii: string): string | null {
  const labels = ascii.split('.');
  for (let i = 1; i < labels.length; i++) { const z = labels.slice(i).join('.'); if (tabel.has(z)) return tabel.get(z)!; }
  return null;
}

const dnsGeenAntwoord = (e: unknown) => ['ENOTFOUND', 'ENODATA', 'NXDOMAIN'].includes(String((e as { code?: string })?.code));

/** Тлумачення відповіді RDAP (з урахуванням errorCode у тілі). · Duiding van een RDAP-antwoord, ook errorCode in het lichaam. */
export function duidRdap(a: RdapAntwoord): { stand: RdapStand; reden?: string } {
  let lichaam: { errorCode?: unknown; description?: unknown; objectClassName?: unknown } = {};
  try { lichaam = JSON.parse(a.tekst || '{}'); } catch { /* geen JSON */ }
  const beschrijving = Array.isArray(lichaam.description) ? lichaam.description.map(String).join(' ') : String(lichaam.description ?? '');
  if (/reserved for registrant/i.test(beschrijving)) return { stand: 'gereserveerd', reden: 'RDAP_GESPIEGELD_GERESERVEERD' };
  const fout = Number(lichaam.errorCode) || 0;
  if (a.status === 200 && !fout && lichaam.objectClassName === 'domain') return { stand: 'bezet' };
  if (a.status === 404 || fout === 404) return { stand: 'vrij' };
  if (a.status === 501 || fout === 501) return { stand: 'niet_ondersteund', reden: 'RDAP_501' };
  if (a.status === 429) return { stand: 'onbekend', reden: 'RDAP_TE_VEEL' };
  if (a.status === 400 || fout === 400) return { stand: 'onbekend', reden: 'RDAP_400' };
  return { stand: 'onbekend', reden: `RDAP_${a.status}` };
}

async function laadBootstrap(b: RdapBronnen): Promise<Map<string, string>> {
  const nu = (b.nu ?? Date.now)();
  if (bootstrapGeheugen && nu - bootstrapGeheugen.geladen < RDAP_BOOTSTRAP_TTL_MS) return bootstrapGeheugen.tabel;
  const a = await b.haal(IANA_RDAP_DNS);
  if (a.status !== 200) throw new Error('RDAP_BOOTSTRAP_ONBEREIKBAAR');
  bootstrapGeheugen = { geladen: nu, tabel: leesBootstrap(a.tekst) };
  return bootstrapGeheugen.tabel;
}

/** Перевірка одного домену. · Eén domein controleren. */
export async function controleerBeschikbaarheid(invoer: unknown, b: RdapBronnen = standaardBronnen()): Promise<RdapUitslag> {
  const c = canoniekDomein(invoer, { minLabels: 2 });
  if (!c.ok) return { domein: '', stand: 'onbekend', bron: 'geen', reden: c.code };
  const domein = c.ascii;
  // 1) DNS: делегування (NS) або зона (SOA) — домен зайнятий. · Delegatie of zone = bezet.
  let dnsStoring = false;
  try { if ((await b.ns(domein)).length) return { domein, stand: 'bezet', bron: 'dns' }; } catch (e) { if (!dnsGeenAntwoord(e)) dnsStoring = true; }
  try { if (await b.soa(domein)) return { domein, stand: 'bezet', bron: 'dns' }; } catch (e) { if (!dnsGeenAntwoord(e)) dnsStoring = true; }
  // 2) RDAP офіційного реєстру. · RDAP van het officiële register.
  let tabel: Map<string, string>;
  try { tabel = await laadBootstrap(b); } catch { return { domein, stand: 'onbekend', bron: 'geen', reden: 'RDAP_BOOTSTRAP_ONBEREIKBAAR' }; }
  const basis = rdapServerVoor(tabel, domein);
  if (!basis) return { domein, stand: 'onbekend', bron: 'dns', reden: dnsStoring ? 'DNS_STORING' : 'GEEN_RDAP_VOOR_ZONE' };
  let url = `${basis.replace(/\/+$/, '')}/domain/${domein}`;
  for (let stap = 0; stap <= RDAP_MAX_DOORVERWIJZINGEN; stap++) {
    let a: RdapAntwoord;
    try { a = await b.haal(url); } catch { return { domein, stand: 'onbekend', bron: 'rdap', reden: 'RDAP_ONBEREIKBAAR', rdapServer: new URL(url).host }; }
    if ([301, 302, 303, 307, 308].includes(a.status)) {
      let volgende: URL;
      try { volgende = new URL(String(a.locatie || ''), url); } catch { return { domein, stand: 'onbekend', bron: 'rdap', reden: 'RDAP_DOORVERWIJZING_ONGELDIG' }; }
      if (volgende.protocol !== 'https:') return { domein, stand: 'onbekend', bron: 'rdap', reden: 'RDAP_DOORVERWIJZING_ONGELDIG' };
      url = volgende.toString();
      continue;
    }
    return { domein, ...duidRdap(a), bron: 'rdap', rdapServer: new URL(url).host };
  }
  return { domein, stand: 'onbekend', bron: 'rdap', reden: 'RDAP_TE_VEEL_DOORVERWIJZINGEN' };
}

/** Справжні джерела: Resolver з тайм-аутом і pinnedFetch без автоматичних переспрямувань. · Echte bronnen. */
export function standaardBronnen(): RdapBronnen {
  const r = new Resolver({ timeout: 4000, tries: 2 });
  return {
    ns: (n) => r.resolveNs(n),
    soa: (n) => r.resolveSoa(n),
    haal: async (url) => {
      const a = await pinnedFetch(url, { method: 'GET', headers: { Accept: 'application/rdap+json, application/json' } }, 10000, 1024 * 1024);
      return { status: a.status, tekst: await a.text(), locatie: a.headers.get('location') };
    },
  };
}
