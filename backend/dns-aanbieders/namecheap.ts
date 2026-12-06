// DOMEIN-001, Віха 4, частина 4.6 — перехідник Namecheap (XML API https://api.namecheap.com/xml.response).
// DOMEIN-001, mijlpaal 4, deel 4.6 — adapter voor Namecheap.
//
// Дозволені лише команди `namecheap.domains.dns.getHosts` і `namecheap.domains.dns.setHosts` (білий список у poort.ts).
// Параметри — у тілі POST (application/x-www-form-urlencoded), не в адресі: так ключ не потрапляє в журнали адрес.
// `setHosts` замінює ВЕСЬ список записів домену. Тому перехідник надсилає прочитаний список повністю — разом із записами
// типів, яких ми не знаємо (URL, ALIAS, FRAME тощо), — і змінює в ньому лише пари з плану. Namecheap вимагає дозволену IP-адресу
// (`ClientIp`), її людина задає у відкритих налаштуваннях з'єднувача. SRV через цей API не підтримується — DNS_TYPE_NIET_ONDERSTEUND.
// setHosts vervangt de hele lijst: we sturen de gelezen lijst terug (ook onbekende typen) en wijzigen alleen de paren uit het plan.
import { DnsFout, normaliseerRecord, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakRuwVerzoek } from './http';

export const NAMECHEAP_URL = 'https://api.namecheap.com/xml.response';
export const NAMECHEAP_MAX_HOSTS = 150;
export type NamecheapHost = { HostId?: string; Name: string; Type: string; Address: string; MXPref?: string; TTL?: string };
export type NamecheapSleutels = { apiUser: string; apiKey: string; userName?: string };

const ontsnap = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
function attributen(tag: string): Record<string, string> {
  const uit: Record<string, string> = {};
  for (const m of tag.matchAll(/([A-Za-z_][\w.-]*)\s*=\s*"([^"]*)"/g)) uit[m[1]!] = ontsnap(m[2]!);
  return uit;
}

/** XML getHosts → {status, emailType, hosts}. Без зовнішніх бібліотек; лише потрібні теги. · Minimale XML-lezer. */
export function leesNamecheapXml(xml: string): { ok: boolean; foutNummer: string | null; emailType: string | null; hosts: NamecheapHost[] } {
  const kop = /<ApiResponse\b([^>]*)>/.exec(xml);
  if (!kop) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
  const ok = attributen(kop[1]!).Status === 'OK';
  const fout = /<Error\b([^>]*)>/.exec(xml);
  const res = /<DomainDNSGetHostsResult\b([^>]*)>/.exec(xml);
  const hosts = [...xml.matchAll(/<host\b([^>]*?)\/?>/gi)].map((m) => attributen(m[1]!) as unknown as NamecheapHost);
  return { ok, foutNummer: fout ? (attributen(fout[1]!).Number ?? '') : null, emailType: res ? (attributen(res[1]!).EmailType ?? null) : null, hosts };
}

export function vanNamecheap(h: NamecheapHost, zone: string): DnsRecord | null {
  const naam = h.Name === '@' || !h.Name ? zone : `${h.Name}.${zone}`;
  try {
    return normaliseerRecord({ naam, type: h.Type as DnsRecord['type'], waarde: h.Address, ttl: Number(h.TTL || 1800), prioriteit: h.Type === 'MX' ? Number(h.MXPref || 10) : undefined, id: h.HostId }, zone);
  } catch (e) { if (e instanceof DnsFout) return null; throw e; }
}
export function naarNamecheap(r: DnsRecord, zone: string): NamecheapHost {
  if (r.type === 'SRV') throw new DnsFout('DNS_TYPE_NIET_ONDERSTEUND', 422);
  const Name = r.naam === zone ? '@' : r.naam.slice(0, -(zone.length + 1));
  const Address = r.type === 'CNAME' || r.type === 'NS' || r.type === 'MX' ? `${r.waarde.replace(/\.+$/, '')}.` : r.waarde;
  return { Name, Type: r.type, Address, TTL: String(Math.max(60, Math.min(60000, r.ttl))), ...(r.type === 'MX' ? { MXPref: String(r.prioriteit ?? 10) } : {}) };
}

/** SLD/TLD: перша мітка — SLD, решта — TLD (наприклад, voorbeeld + co.uk). · Eerste label = SLD. */
export function splitsDomein(zone: string): { SLD: string; TLD: string } {
  const i = zone.indexOf('.');
  if (i < 1) throw new DnsFout('DNS_ZONE_ONGELDIG', 400);
  return { SLD: zone.slice(0, i), TLD: zone.slice(i + 1) };
}

export class NamecheapAanbieder implements DnsAanbieder {
  readonly id = 'namecheap' as const;
  private ruw;
  private laatst: { emailType: string | null; hosts: NamecheapHost[] } | null = null;
  constructor(private sleutels: NamecheapSleutels, private clientIp: string, fetcher?: DnsFetch) {
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(sleutels.apiUser || '') || !/^[a-f0-9]{32}$/i.test(sleutels.apiKey || '') || (sleutels.userName && !/^[A-Za-z0-9_-]{2,40}$/.test(sleutels.userName))) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    if (!/^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(clientIp || '')) throw new DnsFout('DNS_CLIENT_IP_ONGELDIG', 400);
    this.ruw = maakRuwVerzoek('namecheap', fetcher);
  }
  private async opdracht(command: 'namecheap.domains.dns.getHosts' | 'namecheap.domains.dns.setHosts', zone: string, extra: Record<string, string> = {}) {
    const p = new URLSearchParams({ ApiUser: this.sleutels.apiUser, ApiKey: this.sleutels.apiKey, UserName: this.sleutels.userName || this.sleutels.apiUser, ClientIp: this.clientIp, Command: command, ...splitsDomein(zone), ...extra });
    const { tekst } = await this.ruw('POST', NAMECHEAP_URL, { koppen: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/xml' }, body: p.toString() });
    const x = leesNamecheapXml(tekst);
    if (!x.ok) throw new DnsFout(x.foutNummer && /^(1011102|1011150|1010101)$/.test(x.foutNummer) ? 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD' : 'DNS_AANBIEDER_FOUT', 502);
    if (command === 'namecheap.domains.dns.setHosts' && !/IsSuccess="true"/.test(tekst)) throw new DnsFout('DNS_AANBIEDER_FOUT', 502);
    return x;
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const x = await this.opdracht('namecheap.domains.dns.getHosts', z);
    this.laatst = { emailType: x.emailType, hosts: x.hosts };
    return x.hosts.map((h) => vanNamecheap(h, z)).filter((r): r is DnsRecord => !!r);
  }
  /** Volledige nieuwe lijst: gelezen hosts zonder `verwijderen`, plus `toevoegen`. · Повний новий список. */
  nieuweLijst(zone: string, plan: DnsWijzigingPlan): NamecheapHost[] {
    const z = zoneAscii(zone);
    const sleutel = (r: DnsRecord) => `${r.naam}|${r.type}|${r.prioriteit ?? ''}|${r.waarde}|${r.ttl}`;
    const weg = new Set(plan.verwijderen.map(sleutel));
    const blijft = (this.laatst?.hosts || []).filter((h) => { const d = vanNamecheap(h, z); return !d || !weg.has(sleutel(d)); });
    const lijst = [...blijft.map(({ HostId: _id, ...h }) => h), ...plan.toevoegen.map((r) => naarNamecheap(r, z))];
    if (lijst.length > NAMECHEAP_MAX_HOSTS) throw new DnsFout('DNS_ZONE_TE_GROOT', 413);
    return lijst;
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    if (!this.laatst) await this.leesZone(z);
    const lijst = this.nieuweLijst(z, plan);
    const extra: Record<string, string> = {};
    lijst.forEach((h, i) => {
      const n = i + 1;
      extra[`HostName${n}`] = h.Name; extra[`RecordType${n}`] = h.Type; extra[`Address${n}`] = h.Address; extra[`TTL${n}`] = h.TTL || '1800';
      if (h.MXPref) extra[`MXPref${n}`] = h.MXPref;
    });
    const heeftMx = lijst.some((h) => h.Type === 'MX');
    const emailType = heeftMx ? 'MX' : this.laatst?.emailType && this.laatst.emailType !== 'MX' ? this.laatst.emailType : '';
    if (emailType) extra.EmailType = emailType;
    await this.opdracht('namecheap.domains.dns.setHosts', z, extra);
    this.laatst = null;
  }
}
