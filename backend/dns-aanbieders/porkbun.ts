// DOMEIN-001, Віха 4, частина 4.5 — перехідник Porkbun (https://api.porkbun.com/api/json/v3; ключі `apikey` і `secretapikey` у тілі POST).
// DOMEIN-001, mijlpaal 4, deel 4.5 — adapter voor Porkbun (sleutels in het lichaam van elk POST-verzoek).
//
//   POST /dns/retrieve/<домен>          — усі записи {status:"SUCCESS", records:[{id, name (повне ім'я), type, content, ttl, prio}]}
//   POST /dns/create/<домен>            — один запис {name (відносне, порожнє для вершини), type, content, ttl, prio}
//   POST /dns/delete/<домен>/<id>       — видалити запис
// Найменший TTL — 600. Звернення не атомарні: спершу видалення, потім додавання; конвеєр після запису перечитує зону.
// Ключі ніколи не потрапляють у повідомлення про помилку: тіло відповіді не читається для помилок. · Minimum-TTL 600; niet atomair.
import { DnsFout, normaliseerRecord, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakVerzoek } from './http';

export const PORKBUN_BASIS = 'https://api.porkbun.com/api/json/v3';
export const PORKBUN_MIN_TTL = 600;
type PbRecord = { id: string; name: string; type: string; content: string; ttl: string | number; prio?: string | number | null; notes?: string | null };
type PbAntwoord = { status?: string; records?: PbRecord[]; id?: string | number };

export function vanPorkbun(r: PbRecord, zone: string): DnsRecord | null {
  try {
    const prio = r.prio === null || r.prio === undefined || r.prio === '' ? undefined : Number(r.prio);
    return normaliseerRecord({ naam: r.name, type: r.type as DnsRecord['type'], waarde: r.content, ttl: Number(r.ttl), prioriteit: prio, id: String(r.id) }, zone);
  } catch (e) { if (e instanceof DnsFout) return null; throw e; }
}

export function naarPorkbun(r: DnsRecord, zone: string): Record<string, string> {
  const name = r.naam === zone ? '' : r.naam.slice(0, -(zone.length + 1));
  const uit: Record<string, string> = { name, type: r.type, content: r.waarde, ttl: String(Math.max(PORKBUN_MIN_TTL, r.ttl)) };
  if (r.type === 'MX' || r.type === 'SRV') uit.prio = String(r.prioriteit ?? 10);
  return uit;
}

export class PorkbunAanbieder implements DnsAanbieder {
  readonly id = 'porkbun' as const;
  private verzoek;
  private sleutels: { apikey: string; secretapikey: string };
  constructor(apikey: string, secretapikey: string, fetcher?: DnsFetch) {
    if (!/^pk1_[a-f0-9]{20,100}$/.test(apikey) || !/^sk1_[a-f0-9]{20,100}$/.test(secretapikey)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    this.sleutels = { apikey, secretapikey };
    this.verzoek = maakVerzoek('porkbun', {}, fetcher);
  }
  private async post(pad: string, extra: Record<string, unknown> = {}): Promise<PbAntwoord> {
    const a = (await this.verzoek('POST', `${PORKBUN_BASIS}${pad}`, { ...this.sleutels, ...extra })).json as PbAntwoord;
    if (!a || a.status !== 'SUCCESS') throw new DnsFout('DNS_AANBIEDER_FOUT', 502);
    return a;
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const a = await this.post(`/dns/retrieve/${z}`);
    if (!Array.isArray(a.records)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
    return a.records.map((r) => vanPorkbun(r, z)).filter((r): r is DnsRecord => !!r);
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    for (const r of plan.verwijderen) if (!r.id || !/^\d{1,20}$/.test(r.id)) throw new DnsFout('DNS_RECORD_ID_ONTBREEKT', 409);
    for (const r of plan.verwijderen) await this.post(`/dns/delete/${z}/${r.id}`);
    for (const r of plan.toevoegen) await this.post(`/dns/create/${z}`, naarPorkbun(r, z));
  }
}
