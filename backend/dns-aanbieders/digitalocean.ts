// DOMEIN-001, Віха 4, частина 4.4 — перехідник DigitalOcean (https://api.digitalocean.com/v2, «Authorization: Bearer …»).
// DOMEIN-001, mijlpaal 4, deel 4.4 — adapter voor DigitalOcean.
//
//   GET    /domains/<домен>/records?per_page=200&page=…   — записи; наступна сторінка — links.pages.next (лише та сама адреса)
//   POST   /domains/<домен>/records                        — створити запис {type, name, data, ttl, priority, port, weight, flags, tag}
//   DELETE /domains/<домен>/records/<id>                   — видалити запис
// Ім'я — відносне («@» для вершини), цілі CNAME/MX/NS/SRV — повні з крапкою в кінці або «@». Звернення не атомарні: спершу
// видалення, потім додавання; конвеєр після запису перечитує зону. Namen relatief, doelen volledig; eerst verwijderen, dan toevoegen.
import { DnsFout, normaliseerRecord, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakVerzoek } from './http';

export const DIGITALOCEAN_BASIS = 'https://api.digitalocean.com/v2';
type DoRecord = { id: number; type: string; name: string; data: string; priority?: number | null; port?: number | null; ttl?: number; weight?: number | null; flags?: number | null; tag?: string | null };
type DoAntwoord = { domain_records?: DoRecord[]; links?: { pages?: { next?: string } } };

const doel = (w: string, zone: string) => (w === '@' ? zone : w);
export function vanDigitalocean(r: DoRecord, zone: string): DnsRecord | null {
  const naam = r.name === '@' ? zone : `${r.name}.${zone}`;
  try {
    if (r.type === 'SRV') return normaliseerRecord({ naam, type: 'SRV', prioriteit: Number(r.priority ?? 10), waarde: `${r.weight ?? 0} ${r.port ?? 0} ${doel(r.data, zone)}`, ttl: r.ttl, id: String(r.id) }, zone);
    if (r.type === 'CAA') return normaliseerRecord({ naam, type: 'CAA', waarde: `${r.flags ?? 0} ${r.tag ?? 'issue'} "${r.data}"`, ttl: r.ttl, id: String(r.id) }, zone);
    const waarde = r.type === 'CNAME' || r.type === 'MX' || r.type === 'NS' ? doel(r.data, zone) : r.data;
    return normaliseerRecord({ naam, type: r.type as DnsRecord['type'], waarde, prioriteit: r.priority ?? undefined, ttl: r.ttl, id: String(r.id) }, zone);
  } catch (e) { if (e instanceof DnsFout) return null; throw e; }
}

export function naarDigitalocean(r: DnsRecord, zone: string): Record<string, unknown> {
  const name = r.naam === zone ? '@' : r.naam.slice(0, -(zone.length + 1));
  const fq = (w: string) => `${w.replace(/\.+$/, '')}.`;
  const basis = { type: r.type, name, ttl: r.ttl };
  if (r.type === 'MX') return { ...basis, data: fq(r.waarde), priority: r.prioriteit ?? 10 };
  if (r.type === 'CNAME' || r.type === 'NS') return { ...basis, data: fq(r.waarde) };
  if (r.type === 'SRV') { const [weight, port, target] = r.waarde.split(/\s+/); return { ...basis, data: fq(target ?? ''), priority: r.prioriteit ?? 10, weight: Number(weight), port: Number(port) }; }
  if (r.type === 'CAA') { const m = /^(\d+)\s+(\S+)\s+"?(.*?)"?$/.exec(r.waarde); return { ...basis, data: m?.[3] ?? '', flags: Number(m?.[1] ?? 0), tag: m?.[2] ?? 'issue' }; }
  return { ...basis, data: r.waarde };
}

export class DigitaloceanAanbieder implements DnsAanbieder {
  readonly id = 'digitalocean' as const;
  private verzoek;
  constructor(token: string, fetcher?: DnsFetch) {
    if (!/^[A-Za-z0-9_-]{20,120}$/.test(token)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    this.verzoek = maakVerzoek('digitalocean', { Authorization: `Bearer ${token}` }, fetcher);
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const basis = `${DIGITALOCEAN_BASIS}/domains/${z}/records`;
    let url: string | null = `${basis}?per_page=200&page=1`;
    const uit: DnsRecord[] = [];
    for (let n = 0; url && n < 50; n++) {
      const a: DoAntwoord = (await this.verzoek('GET', url)).json as DoAntwoord;
      if (!a || !Array.isArray(a.domain_records)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
      for (const r of a.domain_records) { const d = vanDigitalocean(r, z); if (d) uit.push(d); }
      const volgende: string = String(a.links?.pages?.next || '');
      url = volgende.startsWith(`${basis}?`) ? volgende : null;
    }
    return uit;
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    for (const r of plan.verwijderen) {
      if (!r.id || !/^\d{1,20}$/.test(r.id)) throw new DnsFout('DNS_RECORD_ID_ONTBREEKT', 409);
      await this.verzoek('DELETE', `${DIGITALOCEAN_BASIS}/domains/${z}/records/${r.id}`);
    }
    for (const r of plan.toevoegen) await this.verzoek('POST', `${DIGITALOCEAN_BASIS}/domains/${z}/records`, naarDigitalocean(r, z));
  }
}
