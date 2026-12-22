// DOMEIN-001, Віха 4, частина 4.1 — єдиний порт постачальників DNS: записи, план змін, бар'єр 0 євро, єдиний конвеєр.
// DOMEIN-001, mijlpaal 4, deel 4.1 — één poort voor DNS-aanbieders: records, wijzigingsplan, grens van 0 euro, één pijplijn.
//
// Конвеєр (план, розділ 2.5.1) · Pijplijn:
//   1) читання поточної зони (leesZone);
//   2) знімок стану ДО будь-якого запису (без знімка запису немає);
//   3) точна різниця «було → стане» лише для пар (ім'я, тип), якими керує план; чужі записи не чіпаємо;
//   4) застосування (pasToe) — кожен мережевий виклик перехідника проходить veiligDnsVerzoek: дозволені лише шляхи з білого списку
//      NUL_EURO_GRENS; купівля, продовження, перенесення, рахунки, сервери — BETAALDE_ACTIE_GEBLOKKEERD ще до мережі;
//   5) перевірка: зону перечитано, усі бажані записи на місці.
// Handmatige modus (BIND) en de tien koppelingen gebruiken dezelfde poort; zie bind.ts en de koppelingen (volgende delen).
import { canoniekDomein } from '../../shared/domein-idna';
import { pinnedFetch } from '../veilig-ophalen';

export const DNS_AANBIEDERS = ['cloudflare', 'transip', 'nicua', 'admtools', 'namecheap', 'porkbun', 'hetzner', 'desec', 'ovh', 'digitalocean'] as const;
export type DnsAanbiederId = typeof DNS_AANBIEDERS[number];
export const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'CAA', 'NS'] as const;
export type DnsType = typeof DNS_TYPES[number];

/** Запис зони: повне ім'я в Punycode без кінцевої крапки. · Zonerecord: volledige naam in punycode zonder eindpunt. */
export type DnsRecord = { naam: string; type: DnsType; waarde: string; ttl: number; prioriteit?: number; id?: string };
export type DnsWijzigingPlan = { toevoegen: DnsRecord[]; verwijderen: DnsRecord[]; ongewijzigd: number; samenvatting: string };

export class DnsFout extends Error {
  constructor(public code: string, public status = 400) { super(code); this.name = 'DnsFout'; }
}

export const TTL_MIN = 60;
export const TTL_MAX = 86_400;
export const TTL_STANDAARD = 3600;
const NAAM_TEKENS = /^(?:\*\.)?[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?)*$/;
const DOEL_TYPES = new Set<DnsType>(['CNAME', 'NS', 'MX']);

/** Ім'я → повне ім'я в зоні. '@' і '' — корінь; кінцева крапка — уже повне. · Naam → volledige naam in de zone. */
export function normaliseerNaam(naam: string, zone: string): string {
  const z = zoneAscii(zone);
  let n = String(naam ?? '').trim().toLowerCase();
  if (n === '' || n === '@') return z;
  const absoluut = n.endsWith('.');
  n = n.replace(/\.+$/, '');
  if (!absoluut && n !== z && !n.endsWith(`.${z}`)) n = `${n}.${z}`;
  const delen = n.split('.').map((d) => (d === '*' || /^[a-z0-9_-]+$/.test(d) ? d : canoniekLabel(d)));
  n = delen.join('.');
  if (!NAAM_TEKENS.test(n) || n.length > 253) throw new DnsFout('DNS_NAAM_ONGELDIG');
  if (n !== z && !n.endsWith(`.${z}`)) throw new DnsFout('DNS_NAAM_BUITEN_ZONE');
  return n;
}
function canoniekLabel(label: string): string {
  const d = canoniekDomein(`${label}.example`, { minLabels: 2 });
  if (!d.ok) throw new DnsFout('DNS_NAAM_ONGELDIG');
  return d.ascii.slice(0, -'.example'.length);
}
/** Зона в Punycode (кирилична назва теж). · Zone in punycode. */
export function zoneAscii(zone: string): string {
  const d = canoniekDomein(String(zone ?? '').replace(/\.+$/, ''));
  if (!d.ok) throw new DnsFout('DNS_ZONE_ONGELDIG');
  return d.ascii;
}

/** TXT: частини ≤ 255 октетів UTF-8, без розриву багатобайтового символу (RFC 1035, 3.3.14). · TXT in stukken van ≤ 255 octetten. */
export function splitsTxt(waarde: string): string[] {
  const uit: string[] = [];
  let deel = '', bytes = 0;
  for (const teken of String(waarde)) {
    const n = Buffer.byteLength(teken, 'utf8');
    if (bytes + n > 255) { uit.push(deel); deel = ''; bytes = 0; }
    deel += teken; bytes += n;
  }
  if (deel || !uit.length) uit.push(deel);
  return uit;
}
/** TXT у вигляді зони: "частина" "частина" з екрануванням. · TXT in zonevorm. */
export const txtVoorZone = (waarde: string): string => splitsTxt(waarde).map((d) => `"${d.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(' ');
/** "a" "b" → ab (зняти лапки й склеїти частини). · Aanhalingstekens weg en delen samenvoegen. */
export function txtUitZone(tekst: string): string {
  const s = String(tekst ?? '').trim();
  if (!s.startsWith('"')) return s;
  const delen: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) delen.push(m[1].replace(/\\(.)/g, '$1'));
  return delen.join('');
}

/** Єдиний вигляд запису для порівняння. · Eén vorm van een record om te vergelijken. */
export function normaliseerRecord(r: Partial<DnsRecord> & { naam?: string; type?: string; waarde?: string }, zone: string): DnsRecord {
  const type = String(r.type ?? '').toUpperCase() as DnsType;
  if (!(DNS_TYPES as readonly string[]).includes(type)) throw new DnsFout('DNS_TYPE_ONGELDIG');
  const naam = normaliseerNaam(String(r.naam ?? ''), zone);
  let waarde = String(r.waarde ?? '').trim();
  if (type === 'TXT') waarde = txtUitZone(waarde);
  else if (DOEL_TYPES.has(type)) waarde = waarde.toLowerCase().replace(/\.+$/, '');
  else if (type === 'AAAA') waarde = waarde.toLowerCase();
  if (type === 'A' && !/^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(waarde)) throw new DnsFout('DNS_WAARDE_ONGELDIG');
  if (type === 'AAAA' && !/^[0-9a-f:]+$/.test(waarde)) throw new DnsFout('DNS_WAARDE_ONGELDIG');
  if (!waarde && type !== 'TXT') throw new DnsFout('DNS_WAARDE_ONGELDIG');
  const ttlRuw = Number(r.ttl);
  const ttl = Number.isFinite(ttlRuw) && ttlRuw > 0 ? Math.min(TTL_MAX, Math.max(TTL_MIN, Math.round(ttlRuw))) : TTL_STANDAARD;
  const uit: DnsRecord = { naam, type, waarde, ttl };
  if (type === 'MX' || type === 'SRV') uit.prioriteit = Math.max(0, Math.min(65535, Math.round(Number(r.prioriteit ?? 10))));
  if (r.id) uit.id = String(r.id);
  return uit;
}

const paar = (r: DnsRecord) => `${r.naam}|${r.type}`;
export const recordSleutel = (r: DnsRecord) => `${r.naam}|${r.type}|${r.prioriteit ?? ''}|${r.waarde}`;

/**
 * Різниця лише для пар (ім'я, тип) із бажаного стану: записи інших пар (наприклад, пошта, якою керує хтось інший) не видаляються.
 * TTL входить у порівняння: змінений TTL — видалення + додавання. · Verschil alleen voor (naam, type)-paren uit de gewenste staat.
 */
export function berekenPlan(huidig: readonly DnsRecord[], gewenst: readonly DnsRecord[], extraParen: readonly string[] = []): DnsWijzigingPlan {
  const beheerd = new Set([...gewenst.map(paar), ...extraParen]);
  const metTtl = (r: DnsRecord) => `${recordSleutel(r)}|${r.ttl}`;
  const huidigSet = new Set(huidig.map(metTtl));
  const gewenstSet = new Set(gewenst.map(metTtl));
  const verwijderen = huidig.filter((r) => beheerd.has(paar(r)) && !gewenstSet.has(metTtl(r)));
  const gezien = new Set<string>();
  const toevoegen = gewenst.filter((r) => { const k = metTtl(r); if (huidigSet.has(k) || gezien.has(k)) return false; gezien.add(k); return true; });
  const ongewijzigd = gewenst.length - toevoegen.length;
  const samenvatting = `+${toevoegen.length} −${verwijderen.length} =${ongewijzigd}`;
  return { toevoegen, verwijderen, ongewijzigd, samenvatting };
}
/** План повернення до знімка для всіх пар, що є в знімку або зараз. · Plan terug naar een momentopname. */
export function herstelPlan(huidig: readonly DnsRecord[], momentopname: readonly DnsRecord[]): DnsWijzigingPlan {
  return berekenPlan(huidig, momentopname, [...new Set(huidig.map(paar))]);
}

// ------------------------------------------------------------------------------------------------ 0 euro · NUL_EURO_GRENS
type Toegestaan = { methode: string; pad: RegExp };
/**
 * Білий список: лише читання й запис зони імен. Будь-що інше — BETAALDE_ACTIE_GEBLOKKEERD ще до мережі.
 * Witte lijst: alleen de naamzone lezen en schrijven. Al het andere wordt vóór het netwerk geweigerd.
 */
export const NUL_EURO_GRENS: Readonly<Record<DnsAanbiederId, { hosts: readonly string[]; paden: readonly Toegestaan[] }>> = {
  cloudflare: { hosts: ['api.cloudflare.com'], paden: [
    { methode: 'GET', pad: /^\/client\/v4\/zones$/ }, { methode: 'GET', pad: /^\/client\/v4\/zones\/[a-f0-9]{32}\/dns_records$/ },
    { methode: 'POST', pad: /^\/client\/v4\/zones\/[a-f0-9]{32}\/dns_records\/batch$/ }, { methode: 'GET', pad: /^\/client\/v4\/user\/tokens\/verify$/ }] },
  transip: { hosts: ['api.transip.nl'], paden: [
    { methode: 'POST', pad: /^\/v6\/auth$/ }, { methode: 'GET', pad: /^\/v6\/domains\/[a-z0-9.-]+$/ },
    { methode: 'GET', pad: /^\/v6\/domains\/[a-z0-9.-]+\/dns$/ }, { methode: 'POST', pad: /^\/v6\/domains\/[a-z0-9.-]+\/dns$/ },
    { methode: 'PATCH', pad: /^\/v6\/domains\/[a-z0-9.-]+\/dns$/ }, { methode: 'DELETE', pad: /^\/v6\/domains\/[a-z0-9.-]+\/dns$/ }] },
  // Публічного REST API роздрібного кабінету nic.ua немає; партнерські шляхи ще не звірено — до звірки все заборонено.
  nicua: { hosts: ['api.nic.ua'], paden: [] },
  admtools: { hosts: ['adm.tools'], paden: [
    { methode: 'POST', pad: /^\/action\/dns\/(?:list|records_list|record_add|srv_add|record_edit|record_delete)\/$/ }] },
  namecheap: { hosts: ['api.namecheap.com'], paden: [{ methode: 'POST', pad: /^\/xml\.response$/ }] },
  porkbun: { hosts: ['api.porkbun.com'], paden: [
    { methode: 'POST', pad: /^\/api\/json\/v3\/ping$/ }, { methode: 'POST', pad: /^\/api\/json\/v3\/dns\/(?:retrieve|create)\/[a-z0-9.-]+$/ },
    { methode: 'POST', pad: /^\/api\/json\/v3\/dns\/(?:edit|delete)\/[a-z0-9.-]+\/\d+$/ }] },
  hetzner: { hosts: ['api.hetzner.cloud', 'dns.hetzner.com'], paden: [
    { methode: 'GET', pad: /^\/v1\/zones(?:\/[A-Za-z0-9.-]+)?$/ }, { methode: 'GET', pad: /^\/v1\/zones\/[A-Za-z0-9.-]+\/rrsets$/ },
    { methode: 'POST', pad: /^\/v1\/zones\/[A-Za-z0-9.-]+\/rrsets$/ }, { methode: 'POST', pad: /^\/v1\/zones\/[A-Za-z0-9.-]+\/rrsets\/[^/]+\/[A-Z]+\/actions\/(?:set_records|change_ttl)$/ },
    { methode: 'DELETE', pad: /^\/v1\/zones\/[A-Za-z0-9.-]+\/rrsets\/[^/]+\/[A-Z]+$/ },
    { methode: 'GET', pad: /^\/api\/v1\/(?:zones|records)$/ }, { methode: 'POST', pad: /^\/api\/v1\/records(?:\/bulk)?$/ },
    { methode: 'PUT', pad: /^\/api\/v1\/records\/[A-Za-z0-9]+$/ }, { methode: 'DELETE', pad: /^\/api\/v1\/records\/[A-Za-z0-9]+$/ }] },
  desec: { hosts: ['desec.io'], paden: [
    { methode: 'GET', pad: /^\/api\/v1\/domains\/[a-z0-9.-]+\/$/ }, { methode: 'GET', pad: /^\/api\/v1\/domains\/[a-z0-9.-]+\/rrsets\/$/ },
    { methode: 'PATCH', pad: /^\/api\/v1\/domains\/[a-z0-9.-]+\/rrsets\/$/ }] },
  ovh: { hosts: ['eu.api.ovh.com', 'ca.api.ovh.com', 'api.us.ovhcloud.com'], paden: [
    { methode: 'GET', pad: /^\/1\.0\/auth\/time$/ }, { methode: 'GET', pad: /^\/1\.0\/domain\/zone\/[a-z0-9.-]+\/(?:record|export)$/ },
    { methode: 'GET', pad: /^\/1\.0\/domain\/zone\/[a-z0-9.-]+\/record\/\d+$/ }, { methode: 'POST', pad: /^\/1\.0\/domain\/zone\/[a-z0-9.-]+\/record$/ },
    { methode: 'PUT', pad: /^\/1\.0\/domain\/zone\/[a-z0-9.-]+\/record\/\d+$/ }, { methode: 'DELETE', pad: /^\/1\.0\/domain\/zone\/[a-z0-9.-]+\/record\/\d+$/ },
    { methode: 'POST', pad: /^\/1\.0\/domain\/zone\/[a-z0-9.-]+\/refresh$/ }] },
  digitalocean: { hosts: ['api.digitalocean.com'], paden: [
    { methode: 'GET', pad: /^\/v2\/domains\/[a-z0-9.-]+$/ }, { methode: 'GET', pad: /^\/v2\/domains\/[a-z0-9.-]+\/records$/ },
    { methode: 'POST', pad: /^\/v2\/domains\/[a-z0-9.-]+\/records$/ },
    { methode: 'PUT', pad: /^\/v2\/domains\/[a-z0-9.-]+\/records\/\d+$/ }, { methode: 'PATCH', pad: /^\/v2\/domains\/[a-z0-9.-]+\/records\/\d+$/ },
    { methode: 'DELETE', pad: /^\/v2\/domains\/[a-z0-9.-]+\/records\/\d+$/ }] },
};

/** Платні дії за будь-якого постачальника — ще й окремою сіткою безпеки. · Betaalde acties, als extra vangnet. */
export const BETAALD_PATROON = /registrar|billing|\/bill\b|invoice|order|purchase|renew|transfer|subscription|payment|checkout|cart|\/register\b|domains\.create|ssl|servers?\b|droplets|volumes|load_balancers|databases|kubernetes|\/apps\b|\/vps\b/i;
/** Namecheap: дозволені команди XML API. · Toegestane Namecheap-opdrachten. */
const NAMECHEAP_COMMANDS = new Set(['namecheap.domains.dns.getList', 'namecheap.domains.dns.getHosts', 'namecheap.domains.dns.setHosts']);

/** Перевірка виклику ДО мережі. · Controle vóór het netwerk. */
export function controleerVerzoek(aanbieder: DnsAanbiederId, methode: string, url: string, body = ''): void {
  const grens = NUL_EURO_GRENS[aanbieder];
  if (!grens) throw new DnsFout('DNS_AANBIEDER_ONBEKEND');
  let u: URL;
  try { u = new URL(url); } catch { throw new DnsFout('BETAALDE_ACTIE_GEBLOKKEERD', 403); }
  const m = methode.toUpperCase();
  const padOk = u.protocol === 'https:' && !u.port && grens.hosts.includes(u.hostname) && grens.paden.some((p) => p.methode === m && p.pad.test(u.pathname));
  if (!padOk || BETAALD_PATROON.test(u.pathname)) throw new DnsFout('BETAALDE_ACTIE_GEBLOKKEERD', 403);
  if (aanbieder === 'namecheap') {
    const cmd = new URLSearchParams(u.search).get('Command') || new URLSearchParams(body).get('Command') || '';
    if (!NAMECHEAP_COMMANDS.has(cmd)) throw new DnsFout('BETAALDE_ACTIE_GEBLOKKEERD', 403);
  }
}

export type DnsFetch = (url: string, init: { method: string; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; text: () => Promise<string>; headers?: { get: (n: string) => string | null } }>;
/** Єдиний вихід перехідників у мережу: спершу білий список, потім pinnedFetch (без приватних адрес). · Eén uitgang naar het netwerk. */
export async function veiligDnsVerzoek(aanbieder: DnsAanbiederId, url: string, init: { method: string; headers?: Record<string, string>; body?: string }, fetcher?: DnsFetch) {
  controleerVerzoek(aanbieder, init.method, url, init.body ?? '');
  return (fetcher ?? ((u, i) => pinnedFetch(u, i) as unknown as ReturnType<DnsFetch>))(url, init);
}

// ------------------------------------------------------------------------------------------------ конвеєр · pijplijn
export interface DnsAanbieder {
  readonly id: DnsAanbiederId | 'handmatig';
  leesZone(zone: string): Promise<DnsRecord[]>;
  pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void>;
}
export type PijplijnUitkomst = { plan: DnsWijzigingPlan; momentopnameId: string | null; toegepast: boolean; gecontroleerd: boolean; ontbrekend: DnsRecord[] };

/**
 * Єдиний конвеєр для всіх постачальників. Без знімка — жодного запису (DNS_MOMENTOPNAME_MISLUKT).
 * alleenVoorbeeld: лише різниця для попереднього перегляду. · Eén pijplijn; zonder momentopname geen enkele schrijfactie.
 */
export async function voerPlanUit(v: {
  aanbieder: DnsAanbieder; zone: string; gewenst: ReadonlyArray<Partial<DnsRecord>>; alleenVoorbeeld?: boolean;
  momentopname: (records: DnsRecord[], plan: DnsWijzigingPlan) => Promise<string>;
}): Promise<PijplijnUitkomst> {
  const zone = zoneAscii(v.zone);
  const gewenst = v.gewenst.map((r) => normaliseerRecord(r as DnsRecord, zone));
  const huidig = (await v.aanbieder.leesZone(zone)).map((r) => normaliseerRecord(r, zone));
  const plan = berekenPlan(huidig, gewenst);
  if (v.alleenVoorbeeld || (!plan.toevoegen.length && !plan.verwijderen.length)) return { plan, momentopnameId: null, toegepast: false, gecontroleerd: !plan.toevoegen.length, ontbrekend: [] };
  let momentopnameId = '';
  try { momentopnameId = await v.momentopname(huidig, plan); } catch { throw new DnsFout('DNS_MOMENTOPNAME_MISLUKT', 500); }
  if (!momentopnameId) throw new DnsFout('DNS_MOMENTOPNAME_MISLUKT', 500);
  await v.aanbieder.pasToe(zone, plan);
  const na = new Set((await v.aanbieder.leesZone(zone)).map((r) => `${recordSleutel(normaliseerRecord(r, zone))}`));
  const ontbrekend = gewenst.filter((r) => !na.has(recordSleutel(r)));
  return { plan, momentopnameId, toegepast: true, gecontroleerd: ontbrekend.length === 0, ontbrekend };
}
