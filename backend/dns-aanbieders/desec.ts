// DOMEIN-001, Віха 4, частина 4.3б — перехідник deSEC (https://desec.io/api/v1, ключ «Authorization: Token …»).
// DOMEIN-001, mijlpaal 4, deel 4.3b — adapter voor deSEC.
//
// deSEC зберігає набори записів (RRset): одне ім'я й тип — один TTL і список значень. Тому зміна пари (ім'я, тип) — це
// заміна всього набору; порожній список видаляє набір. Записи вершини `NS` веде сам deSEC — їх не чіпаємо (лише свої пари).
// deSEC werkt met RRsets: een wijziging vervangt de hele set; een lege lijst verwijdert hem.
// Найменший TTL у deSEC — 3600 секунд (minimum_ttl домену), тож менший підіймається до нього.
import { DnsFout, normaliseerRecord, txtVoorZone, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakVerzoek } from './http';

export const DESEC_BASIS = 'https://desec.io/api/v1';
export const DESEC_MIN_TTL = 3600;
type RRset = { subname: string; name?: string; type: string; ttl: number; records: string[] };

const relatief = (naam: string, zone: string) => (naam === zone ? '' : naam.slice(0, -(zone.length + 1)));
const absoluut = (w: string) => `${w.replace(/\.+$/, '')}.`;

/** RRset → losse records. Onbekende typen (bijv. DS, TLSA) worden overgeslagen. */
export function vanRrset(s: RRset, zone: string): DnsRecord[] {
  const naam = s.subname ? `${s.subname}.${zone}` : zone;
  const uit: DnsRecord[] = [];
  for (const w of s.records || []) {
    try {
      if (s.type === 'MX') { const [p, d] = w.split(/\s+/); uit.push(normaliseerRecord({ naam, type: 'MX', prioriteit: Number(p), waarde: d, ttl: s.ttl }, zone)); }
      else if (s.type === 'SRV') { const [p, ...rest] = w.split(/\s+/); uit.push(normaliseerRecord({ naam, type: 'SRV', prioriteit: Number(p), waarde: rest.join(' ').replace(/\.$/, ''), ttl: s.ttl }, zone)); }
      else uit.push(normaliseerRecord({ naam, type: s.type as DnsRecord['type'], waarde: w, ttl: s.ttl }, zone));
    } catch (e) { if (!(e instanceof DnsFout)) throw e; }
  }
  return uit;
}

/** Record → waarde in deSEC-vorm (volledige namen met eindpunt, TXT tussen aanhalingstekens). */
export function naarDesecWaarde(r: DnsRecord): string {
  if (r.type === 'TXT') return txtVoorZone(r.waarde);
  if (r.type === 'CNAME' || r.type === 'NS') return absoluut(r.waarde);
  if (r.type === 'MX') return `${r.prioriteit ?? 10} ${absoluut(r.waarde)}`;
  if (r.type === 'SRV') { const d = r.waarde.split(/\s+/); return `${r.prioriteit ?? 10} ${d[0]} ${d[1]} ${absoluut(d[2] ?? '')}`; }
  return r.waarde;
}

/** Plan → RRset-wijzigingen: voor elke geraakte pair de volledige nieuwe set. */
export function rrsetWijzigingen(huidig: readonly DnsRecord[], plan: DnsWijzigingPlan, zone: string, minTtl = DESEC_MIN_TTL): RRset[] {
  const sleutel = (r: DnsRecord) => `${r.naam}|${r.type}`;
  const weg = new Set(plan.verwijderen.map((r) => `${sleutel(r)}|${naarDesecWaarde(r)}`));
  const geraakt = new Set([...plan.toevoegen, ...plan.verwijderen].map(sleutel));
  const sets = new Map<string, { naam: string; type: string; ttl: number; records: string[] }>();
  for (const k of geraakt) { const [naam, type] = k.split('|') as [string, string]; sets.set(k, { naam, type, ttl: 0, records: [] }); }
  for (const r of huidig) {
    const s = sets.get(sleutel(r));
    if (!s || weg.has(`${sleutel(r)}|${naarDesecWaarde(r)}`)) continue;
    const w = naarDesecWaarde(r);
    if (!s.records.includes(w)) s.records.push(w);
    s.ttl = Math.max(s.ttl, r.ttl);
  }
  for (const r of plan.toevoegen) {
    const s = sets.get(sleutel(r))!;
    const w = naarDesecWaarde(r);
    if (!s.records.includes(w)) s.records.push(w);
    s.ttl = Math.max(s.ttl, r.ttl);
  }
  return [...sets.values()].map((s) => ({ subname: relatief(s.naam, zone), type: s.type, ttl: Math.max(minTtl, s.ttl || minTtl), records: s.records.sort() }));
}

export class DesecAanbieder implements DnsAanbieder {
  readonly id = 'desec' as const;
  private verzoek;
  constructor(token: string, fetcher?: DnsFetch) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    this.verzoek = maakVerzoek('desec', { Authorization: `Token ${token}` }, fetcher);
  }
  private laatst: DnsRecord[] = [];
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    let url: string | null = `${DESEC_BASIS}/domains/${z}/rrsets/`;
    const uit: DnsRecord[] = [];
    for (let pagina = 0; url && pagina < 20; pagina++) {
      const a: Awaited<ReturnType<typeof this.verzoek>> = await this.verzoek('GET', url);
      if (!Array.isArray(a.json)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
      for (const s of a.json as RRset[]) uit.push(...vanRrset(s, z));
      // Pagination via Link: <…?cursor=…>; rel="next" — alleen dezelfde basis.
      const link = a.headers?.get('link') || '';
      const volgende: string | undefined = /<([^>]+)>;\s*rel="next"/.exec(link)?.[1];
      url = volgende && volgende.startsWith(`${DESEC_BASIS}/domains/${z}/rrsets/`) ? volgende : null;
    }
    this.laatst = uit;
    return uit.map((r) => ({ ...r }));
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    const wijzigingen = rrsetWijzigingen(this.laatst.length ? this.laatst : await this.leesZone(z), plan, z);
    if (!wijzigingen.length) return;
    await this.verzoek('PATCH', `${DESEC_BASIS}/domains/${z}/rrsets/`, wijzigingen);
  }
}
