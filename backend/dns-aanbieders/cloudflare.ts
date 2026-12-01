// DOMEIN-001, Віха 4, частина 4.3б — перехідник Cloudflare (https://api.cloudflare.com/client/v4, ключ «Authorization: Bearer …»).
// DOMEIN-001, mijlpaal 4, deel 4.3b — adapter voor Cloudflare.
//
// Читання — `GET /zones?name=` (ідентифікатор зони, якщо не збережено) і `GET /zones/<id>/dns_records` сторінками;
// запис — один `POST /zones/<id>/dns_records/batch` (спершу видалення за id, потім додавання), як описано в документації.
// Lezen per pagina; schrijven in één batch (eerst verwijderen op id, dan toevoegen).
// TTL 1 у Cloudflare — «автоматично»; читаємо як 300. Позначку `proxied` нових записів не вмикаємо.
import { DnsFout, normaliseerRecord, txtVoorZone, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakVerzoek } from './http';

export const CLOUDFLARE_BASIS = 'https://api.cloudflare.com/client/v4';
export const CLOUDFLARE_AUTO_TTL = 300;
const ZONE_ID = /^[a-f0-9]{32}$/;
type CfRecord = { id: string; name: string; type: string; content?: string; ttl?: number; priority?: number; data?: Record<string, unknown> };
type CfAntwoord<T> = { success?: boolean; result?: T; result_info?: { page?: number; total_pages?: number } };

export function vanCloudflare(r: CfRecord, zone: string): DnsRecord | null {
  const ttl = r.ttl === 1 || !r.ttl ? CLOUDFLARE_AUTO_TTL : r.ttl;
  try {
    if (r.type === 'SRV') {
      const d = r.data || {};
      const waarde = d.target ? `${d.weight} ${d.port} ${String(d.target)}` : String(r.content || '');
      return normaliseerRecord({ naam: r.name, type: 'SRV', prioriteit: Number(d.priority ?? r.priority ?? 10), waarde, ttl, id: r.id }, zone);
    }
    if (r.type === 'CAA' && r.data && r.data.tag) return normaliseerRecord({ naam: r.name, type: 'CAA', waarde: `${r.data.flags ?? 0} ${r.data.tag} "${r.data.value}"`, ttl, id: r.id }, zone);
    return normaliseerRecord({ naam: r.name, type: r.type as DnsRecord['type'], waarde: String(r.content ?? ''), prioriteit: r.priority, ttl, id: r.id }, zone);
  } catch (e) { if (e instanceof DnsFout) return null; throw e; }
}

export function naarCloudflare(r: DnsRecord): Record<string, unknown> {
  const basis = { name: r.naam, type: r.type, ttl: r.ttl };
  if (r.type === 'TXT') return { ...basis, content: txtVoorZone(r.waarde) };
  if (r.type === 'MX') return { ...basis, content: r.waarde, priority: r.prioriteit ?? 10 };
  if (r.type === 'SRV') { const [weight, port, target] = r.waarde.split(/\s+/); return { ...basis, data: { priority: r.prioriteit ?? 10, weight: Number(weight), port: Number(port), target } }; }
  if (r.type === 'CAA') { const m = /^(\d+)\s+(\S+)\s+"?(.*?)"?$/.exec(r.waarde); return { ...basis, data: { flags: Number(m?.[1] ?? 0), tag: m?.[2] ?? 'issue', value: m?.[3] ?? '' } }; }
  if (r.type === 'A' || r.type === 'AAAA' || r.type === 'CNAME') return { ...basis, content: r.waarde, proxied: false };
  return { ...basis, content: r.waarde };
}

export class CloudflareAanbieder implements DnsAanbieder {
  readonly id = 'cloudflare' as const;
  private verzoek;
  constructor(token: string, private zoneId: string | null = null, fetcher?: DnsFetch) {
    if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    if (zoneId !== null && !ZONE_ID.test(zoneId)) throw new DnsFout('DNS_ZONE_ID_ONGELDIG', 400);
    this.verzoek = maakVerzoek('cloudflare', { Authorization: `Bearer ${token}` }, fetcher);
  }
  private async zone(z: string): Promise<string> {
    if (this.zoneId) return this.zoneId;
    const a = (await this.verzoek('GET', `${CLOUDFLARE_BASIS}/zones?name=${encodeURIComponent(z)}&status=active`)).json as CfAntwoord<Array<{ id: string; name: string }>>;
    const gevonden = (a?.result || []).find((x) => x.name === z && ZONE_ID.test(x.id));
    if (!a?.success || !gevonden) throw new DnsFout('DNS_ZONE_NIET_GEVONDEN', 404);
    return (this.zoneId = gevonden.id);
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const id = await this.zone(z);
    const uit: DnsRecord[] = [];
    for (let pagina = 1, totaal = 1; pagina <= totaal && pagina <= 50; pagina++) {
      const a = (await this.verzoek('GET', `${CLOUDFLARE_BASIS}/zones/${id}/dns_records?per_page=500&page=${pagina}`)).json as CfAntwoord<CfRecord[]>;
      if (!a?.success || !Array.isArray(a.result)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
      for (const r of a.result) { const d = vanCloudflare(r, z); if (d) uit.push(d); }
      totaal = Number(a.result_info?.total_pages || 1);
    }
    return uit;
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    const id = await this.zone(z);
    const deletes = plan.verwijderen.map((r) => { if (!r.id || !/^[A-Za-z0-9]{1,32}$/.test(r.id)) throw new DnsFout('DNS_RECORD_ID_ONTBREEKT', 409); return { id: r.id }; });
    const posts = plan.toevoegen.map(naarCloudflare);
    if (!deletes.length && !posts.length) return;
    const a = (await this.verzoek('POST', `${CLOUDFLARE_BASIS}/zones/${id}/dns_records/batch`, { deletes, posts })).json as CfAntwoord<unknown>;
    if (!a?.success) throw new DnsFout('DNS_AANBIEDER_FOUT', 502);
  }
}
