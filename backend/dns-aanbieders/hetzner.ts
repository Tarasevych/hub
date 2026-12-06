// DOMEIN-001, Віха 4, частина 4.4 — перехідник Hetzner DNS у Hetzner Cloud API (https://api.hetzner.cloud/v1, «Authorization: Bearer …»).
// DOMEIN-001, mijlpaal 4, deel 4.4 — adapter voor Hetzner DNS via de Hetzner Cloud API.
//
// Стара консоль dns.hetzner.com з кінця 2025 року перенесена в Hetzner Console; тут лише новий інтерфейс:
//   GET  /zones/<зона>/rrsets?page=…                      — набори записів (RRset) зі сторінками meta.pagination
//   POST /zones/<зона>/rrsets                              — створити набір {name, type, ttl, records:[{value}]}
//   POST /zones/<зона>/rrsets/<ім'я>/<тип>/actions/set_records  — замінити всі значення набору
//   POST /zones/<зона>/rrsets/<ім'я>/<тип>/actions/change_ttl   — змінити TTL набору
//   DELETE /zones/<зона>/rrsets/<ім'я>/<тип>               — видалити набір
// Вершина зони — ім'я «@». TTL null — успадкований від зони (читаємо як 3600). Звернення не атомарні: після запису конвеєр
// перечитує зону й показує, чого бракує.
import { DnsFout, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakVerzoek } from './http';
import { rrsetWijzigingen, vanRrset } from './desec';

export const HETZNER_BASIS = 'https://api.hetzner.cloud/v1';
export const HETZNER_STANDAARD_TTL = 3600;
export const HETZNER_MIN_TTL = 60;
type HRrset = { id?: string; name: string; type: string; ttl: number | null; records: Array<{ value: string; comment?: string | null }> };
type HAntwoord = { rrsets?: HRrset[]; meta?: { pagination?: { next_page?: number | null; last_page?: number } } };

/** Набір Hetzner має ту саму форму значень, що й deSEC (повні імена з крапкою, TXT у лапках). Zelfde waardevorm als deSEC. */
export function vanHetzner(s: HRrset, zone: string): DnsRecord[] {
  const subname = s.name === '@' || !s.name ? '' : s.name;
  return vanRrset({ subname, type: s.type, ttl: s.ttl ?? HETZNER_STANDAARD_TTL, records: (s.records || []).map((r) => r.value) }, zone);
}

export class HetznerAanbieder implements DnsAanbieder {
  readonly id = 'hetzner' as const;
  private verzoek;
  private laatst: DnsRecord[] = [];
  private bestaand = new Map<string, number | null>();
  constructor(token: string, fetcher?: DnsFetch) {
    if (!/^[A-Za-z0-9_-]{20,120}$/.test(token)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    this.verzoek = maakVerzoek('hetzner', { Authorization: `Bearer ${token}` }, fetcher);
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const uit: DnsRecord[] = [];
    this.bestaand.clear();
    for (let pagina = 1, n = 0; pagina && n < 50; n++) {
      const a = (await this.verzoek('GET', `${HETZNER_BASIS}/zones/${z}/rrsets?per_page=100&page=${pagina}`)).json as HAntwoord;
      if (!a || !Array.isArray(a.rrsets)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
      for (const s of a.rrsets) { this.bestaand.set(`${s.name || '@'}|${s.type}`, s.ttl); uit.push(...vanHetzner(s, z)); }
      const volgende = Number(a.meta?.pagination?.next_page || 0);
      pagina = volgende > pagina ? volgende : 0;
    }
    this.laatst = uit;
    return uit.map((r) => ({ ...r }));
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    if (!this.laatst.length) await this.leesZone(z);
    for (const w of rrsetWijzigingen(this.laatst, plan, z, HETZNER_MIN_TTL)) {
      const naam = w.subname || '@';
      const sleutel = `${naam}|${w.type}`;
      const pad = `${HETZNER_BASIS}/zones/${z}/rrsets/${encodeURIComponent(naam)}/${w.type}`;
      const ttl = w.ttl;
      const records = w.records.map((value) => ({ value }));
      if (!this.bestaand.has(sleutel)) {
        if (records.length) await this.verzoek('POST', `${HETZNER_BASIS}/zones/${z}/rrsets`, { name: naam, type: w.type, ttl, records });
      } else if (!records.length) {
        await this.verzoek('DELETE', pad);
      } else {
        await this.verzoek('POST', `${pad}/actions/set_records`, { records });
        if ((this.bestaand.get(sleutel) ?? HETZNER_STANDAARD_TTL) !== ttl) await this.verzoek('POST', `${pad}/actions/change_ttl`, { ttl });
      }
    }
  }
}
