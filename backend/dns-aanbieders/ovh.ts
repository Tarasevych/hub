// DOMEIN-001, Віха 4, частина 4.6 — перехідник OVHcloud (API 1.0; eu.api.ovh.com, ca.api.ovh.com, api.us.ovhcloud.com).
// DOMEIN-001, mijlpaal 4, deel 4.6 — adapter voor OVHcloud.
//
// Кожен запит підписано: X-Ovh-Signature = "$1$" + SHA1(AS + "+" + CK + "+" + METHOD + "+" + URL + "+" + BODY + "+" + TIMESTAMP),
// де AS — секрет застосунку, CK — ключ споживача; час береться з `GET /auth/time` (різниця з власним годинником пам'ятається).
//   GET    /domain/zone/<зона>/record            — список id
//   GET    /domain/zone/<зона>/record/<id>       — {id, zone, subDomain, fieldType, target, ttl}
//   POST   /domain/zone/<зона>/record            — {fieldType, subDomain, target, ttl}
//   DELETE /domain/zone/<зона>/record/<id>
//   POST   /domain/zone/<зона>/refresh            — застосувати зміни зони (без цього OVH їх не публікує)
// TTL 0 — типовий для зони (читаємо як 3600). Спершу видалення, потім додавання, наприкінці — refresh.
// Elk verzoek ondertekend met SHA1; tijd van /auth/time; na de wijzigingen een refresh van de zone.
import { createHash } from 'node:crypto';
import { DnsFout, normaliseerRecord, txtVoorZone, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakRuwVerzoek } from './http';

export const OVH_EINDPUNTEN = { eu: 'https://eu.api.ovh.com/1.0', ca: 'https://ca.api.ovh.com/1.0', us: 'https://api.us.ovhcloud.com/1.0' } as const;
export type OvhEindpunt = keyof typeof OVH_EINDPUNTEN;
export const OVH_STANDAARD_TTL = 3600;
export const OVH_MAX_RECORDS = 500;
type OvhRecord = { id: number; zone?: string; subDomain: string; fieldType: string; target: string; ttl: number };
export type OvhSleutels = { applicationKey: string; applicationSecret: string; consumerKey: string };

export function ovhHandtekening(as: string, ck: string, methode: string, url: string, body: string, tijd: number): string {
  return `$1$${createHash('sha1').update(`${as}+${ck}+${methode}+${url}+${body}+${tijd}`).digest('hex')}`;
}

const absoluut = (w: string) => `${w.replace(/\.+$/, '')}.`;
export function vanOvh(r: OvhRecord, zone: string): DnsRecord | null {
  const naam = r.subDomain ? `${r.subDomain}.${zone}` : zone;
  const ttl = r.ttl || OVH_STANDAARD_TTL;
  const doel = (w: string) => (w.endsWith('.') ? w : `${w}.${zone}`);
  try {
    if (r.fieldType === 'MX') { const [p, d] = r.target.split(/\s+/); return normaliseerRecord({ naam, type: 'MX', prioriteit: Number(p), waarde: doel(d ?? ''), ttl, id: String(r.id) }, zone); }
    if (r.fieldType === 'SRV') { const [p, w, port, d] = r.target.split(/\s+/); return normaliseerRecord({ naam, type: 'SRV', prioriteit: Number(p), waarde: `${w} ${port} ${doel(d ?? '').replace(/\.$/, '')}`, ttl, id: String(r.id) }, zone); }
    const waarde = r.fieldType === 'CNAME' || r.fieldType === 'NS' ? doel(r.target) : r.target;
    return normaliseerRecord({ naam, type: r.fieldType as DnsRecord['type'], waarde, ttl, id: String(r.id) }, zone);
  } catch (e) { if (e instanceof DnsFout) return null; throw e; }
}

export function naarOvh(r: DnsRecord, zone: string): { fieldType: string; subDomain: string; target: string; ttl: number } {
  const subDomain = r.naam === zone ? '' : r.naam.slice(0, -(zone.length + 1));
  let target = r.waarde;
  if (r.type === 'CNAME' || r.type === 'NS') target = absoluut(r.waarde);
  else if (r.type === 'MX') target = `${r.prioriteit ?? 10} ${absoluut(r.waarde)}`;
  else if (r.type === 'SRV') { const [w, port, d] = r.waarde.split(/\s+/); target = `${r.prioriteit ?? 10} ${w} ${port} ${absoluut(d ?? '')}`; }
  else if (r.type === 'TXT') target = txtVoorZone(r.waarde);
  return { fieldType: r.type, subDomain, target, ttl: r.ttl };
}

export class OvhAanbieder implements DnsAanbieder {
  readonly id = 'ovh' as const;
  private ruw;
  private basis: string;
  private verschil: number | null = null;
  constructor(private sleutels: OvhSleutels, eindpunt: string = 'eu', fetcher?: DnsFetch, private klok: () => number = () => Math.floor(Date.now() / 1000)) {
    const ok = (w: unknown, min: number) => typeof w === 'string' && new RegExp(`^[A-Za-z0-9]{${min},64}$`).test(w);
    if (!ok(sleutels.applicationKey, 8) || !ok(sleutels.applicationSecret, 16) || !ok(sleutels.consumerKey, 16)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    if (!(eindpunt in OVH_EINDPUNTEN)) throw new DnsFout('DNS_EINDPUNT_ONGELDIG', 400);
    this.basis = OVH_EINDPUNTEN[eindpunt as OvhEindpunt];
    this.ruw = maakRuwVerzoek('ovh', fetcher);
  }
  private async tijd(): Promise<number> {
    if (this.verschil === null) {
      const t = Number((await this.ruw('GET', `${this.basis}/auth/time`, { koppen: { Accept: 'application/json' } })).tekst);
      if (!Number.isInteger(t) || t < 1_600_000_000) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
      this.verschil = t - this.klok();
    }
    return this.klok() + this.verschil;
  }
  private async verzoek(methode: string, pad: string, body?: unknown): Promise<unknown> {
    const url = `${this.basis}${pad}`;
    const tekst = body === undefined ? '' : JSON.stringify(body);
    const t = await this.tijd();
    const koppen: Record<string, string> = {
      Accept: 'application/json', 'X-Ovh-Application': this.sleutels.applicationKey, 'X-Ovh-Consumer': this.sleutels.consumerKey,
      'X-Ovh-Timestamp': String(t), 'X-Ovh-Signature': ovhHandtekening(this.sleutels.applicationSecret, this.sleutels.consumerKey, methode, url, tekst, t),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    };
    const a = await this.ruw(methode, url, { koppen, ...(body !== undefined ? { body: tekst } : {}) });
    if (!a.tekst) return null;
    try { return JSON.parse(a.tekst); } catch { throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502); }
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const ids = await this.verzoek('GET', `/domain/zone/${z}/record`);
    if (!Array.isArray(ids) || !ids.every((i) => Number.isSafeInteger(i))) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
    if (ids.length > OVH_MAX_RECORDS) throw new DnsFout('DNS_ZONE_TE_GROOT', 413);
    const uit: DnsRecord[] = [];
    for (const id of ids as number[]) {
      const r = await this.verzoek('GET', `/domain/zone/${z}/record/${id}`) as OvhRecord;
      if (!r || typeof r.fieldType !== 'string') throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
      const d = vanOvh(r, z);
      if (d) uit.push(d);
    }
    return uit;
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    for (const r of plan.verwijderen) if (!r.id || !/^\d{1,20}$/.test(r.id)) throw new DnsFout('DNS_RECORD_ID_ONTBREEKT', 409);
    for (const r of plan.verwijderen) await this.verzoek('DELETE', `/domain/zone/${z}/record/${r.id}`);
    for (const r of plan.toevoegen) await this.verzoek('POST', `/domain/zone/${z}/record`, naarOvh(r, z));
    if (plan.verwijderen.length || plan.toevoegen.length) await this.verzoek('POST', `/domain/zone/${z}/refresh`);
  }
}
