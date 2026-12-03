// DOMEIN-001, Віха 4, частина 4.7 — перехідник Ukraine.com.ua / adm.tools (https://adm.tools/action/, «Authorization: Bearer …»).
// DOMEIN-001, mijlpaal 4, deel 4.7 — adapter voor Ukraine.com.ua / adm.tools.
//
// Тіло — application/x-www-form-urlencoded; відповідь {result: true|false, response, messages}; успіх — лише `result: true`.
//   POST dns/list/           — домени {response.list: {"<домен>": {domain_id, …}}} (або масив) — коли `domainId` не задано
//   POST dns/records_list/   — {domain_id} → {response.list: [{id, domain_id, record, type, data, priority}]}
//   POST dns/record_add/     — {domain_id, type, record, data, priority}
//   POST dns/record_delete/  — {subdomain_id} (це id ЗАПИСУ, не домену)
// TTL у цьому API не задається: зміна лише TTL нічого не надсилає. SRV додається окремою дією `dns/srv_add/`, поля якої
// публічно не описані — тому SRV поки DNS_TYPE_NIET_ONDERSTEUND (не вгадуємо). Межа частоти: коли `X-RateLimit-Remaining`
// падає до 2, перехідник зупиняється з DNS_AANBIEDER_TE_VEEL, щоб власник не отримував попереджень від постачальника.
// Geen TTL in deze API; SRV niet ondersteund zolang de velden van srv_add niet openbaar zijn; stop bij een bijna lege frequentiegrens.
import { DnsFout, normaliseerRecord, recordSleutel, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakRuwVerzoek } from './http';

export const ADMTOOLS_BASIS = 'https://adm.tools/action';
export const ADMTOOLS_TTL = 3600;
export const ADMTOOLS_MIN_RESTEREND = 2;
type AtRecord = { id: string | number; domain_id?: string | number; record: string; type: string; data: string; priority?: string | number | null };
type AtAntwoord = { result?: boolean; response?: { list?: unknown } };

export function vanAdmtools(r: AtRecord, zone: string): DnsRecord | null {
  const rec = String(r.record ?? '').replace(/\.+$/, '');
  const naam = !rec || rec === '@' || rec === zone ? zone : rec.endsWith(`.${zone}`) ? rec : `${rec}.${zone}`;
  const prio = r.priority === null || r.priority === undefined || r.priority === '' ? undefined : Number(r.priority);
  try {
    return normaliseerRecord({ naam, type: r.type as DnsRecord['type'], waarde: r.data, ttl: ADMTOOLS_TTL, prioriteit: prio, id: String(r.id) }, zone);
  } catch (e) { if (e instanceof DnsFout) return null; throw e; }
}

export function naarAdmtools(r: DnsRecord, zone: string, domainId: string): Record<string, string> {
  if (r.type === 'SRV') throw new DnsFout('DNS_TYPE_NIET_ONDERSTEUND', 422);
  const record = r.naam === zone ? '@' : r.naam.slice(0, -(zone.length + 1));
  const data = r.type === 'CNAME' || r.type === 'NS' || r.type === 'MX' ? `${r.waarde.replace(/\.+$/, '')}.` : r.waarde;
  return { domain_id: domainId, type: r.type, record, data, priority: String(r.type === 'MX' ? r.prioriteit ?? 10 : 0) };
}

/** Пари «видалити + додати», що відрізняються лише TTL, — без звернень (TTL тут не задається). · Alleen-TTL-wijzigingen vervallen. */
export function zonderTtlWijzigingen(plan: DnsWijzigingPlan): DnsWijzigingPlan {
  const nieuw = new Set(plan.toevoegen.map(recordSleutel));
  const oud = new Set(plan.verwijderen.map(recordSleutel));
  return { ...plan, verwijderen: plan.verwijderen.filter((r) => !nieuw.has(recordSleutel(r))), toevoegen: plan.toevoegen.filter((r) => !oud.has(recordSleutel(r))) };
}

export class AdmtoolsAanbieder implements DnsAanbieder {
  readonly id = 'admtools' as const;
  private ruw;
  private resterend = Infinity;
  private domeinIds = new Map<string, string>();
  constructor(private token: string, domainId?: string | null, fetcher?: DnsFetch) {
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    if (domainId && !/^\d{1,20}$/.test(domainId)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    if (domainId) this.domeinIds.set('*', domainId);
    this.ruw = maakRuwVerzoek('admtools', fetcher);
  }
  private async actie(pad: string, velden: Record<string, string> = {}): Promise<AtAntwoord> {
    if (this.resterend <= ADMTOOLS_MIN_RESTEREND) throw new DnsFout('DNS_AANBIEDER_TE_VEEL', 429);
    const a = await this.ruw('POST', `${ADMTOOLS_BASIS}/${pad}/`, { koppen: { Authorization: `Bearer ${this.token}`, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(velden).toString() });
    const rest = Number(a.headers?.get('x-ratelimit-remaining') ?? a.headers?.get('X-RateLimit-Remaining') ?? NaN);
    if (Number.isFinite(rest)) this.resterend = rest;
    let j: AtAntwoord;
    try { j = JSON.parse(a.tekst) as AtAntwoord; } catch { throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502); }
    if (!j || j.result !== true) throw new DnsFout('DNS_AANBIEDER_FOUT', 502);
    return j;
  }
  private async domeinId(zone: string): Promise<string> {
    const vast = this.domeinIds.get('*') ?? this.domeinIds.get(zone);
    if (vast) return vast;
    const lijst = (await this.actie('dns/list')).response?.list;
    let id: unknown;
    if (Array.isArray(lijst)) id = (lijst as Array<Record<string, unknown>>).find((d) => d.name === zone || d.domain === zone)?.domain_id;
    else if (lijst && typeof lijst === 'object') id = ((lijst as Record<string, Record<string, unknown>>)[zone] || {}).domain_id;
    if (id === undefined || !/^\d{1,20}$/.test(String(id))) throw new DnsFout('DNS_ZONE_NIET_GEVONDEN', 404);
    this.domeinIds.set(zone, String(id));
    return String(id);
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const lijst = (await this.actie('dns/records_list', { domain_id: await this.domeinId(z) })).response?.list;
    if (!Array.isArray(lijst)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
    return (lijst as AtRecord[]).map((r) => vanAdmtools(r, z)).filter((r): r is DnsRecord => !!r);
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    const p = zonderTtlWijzigingen(plan);
    for (const r of p.verwijderen) if (!r.id || !/^\d{1,20}$/.test(r.id)) throw new DnsFout('DNS_RECORD_ID_ONTBREEKT', 409);
    const id = await this.domeinId(z);
    const toevoegen = p.toevoegen.map((r) => naarAdmtools(r, z, id)); // SRV → fout vóór elke schrijfactie
    for (const r of p.verwijderen) await this.actie('dns/record_delete', { subdomain_id: r.id! });
    for (const v of toevoegen) await this.actie('dns/record_add', v);
  }
}
