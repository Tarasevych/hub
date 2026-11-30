// DOMEIN-001, Віха 4, частина 4.7 — NIC.UA: читання зони прямо з авторитетних серверів ns10..12.uadns.com і картки для людини.
// DOMEIN-001, mijlpaal 4, deel 4.7 — NIC.UA: zone lezen bij de gezaghebbende servers en kopieerkaarten voor de mens.
//
// Портал nic.ua не має відкритого REST API (пакети з такою назвою в інтернеті належать іншій системі), а партнерський
// `api.nic.ua` у білому списку закрито (paden: []) — тож мережевих HTTP-звернень до NIC.UA немає взагалі.
// Читання: запити DNS до ns10/ns11/ns12.uadns.com за відомими іменами (повного переліку зони DNS не дає). Відповідь REFUSED
// означає, що замовлення «Сервери імен (NS)» у NIC.UA ще не активоване — DNS_NICUA_NS_NIET_ACTIEF (409) з поясненням у інтерфейсі.
// Запис: лише картки для копіювання (як у ручному режимі); після внесення людина натискає «Перевірити».
// Geen HTTP naar NIC.UA; lezen via DNS bij uadns.com op bekende namen; REFUSED = NS-bestelling niet actief; schrijven = kaarten.
import { DnsFout, normaliseerRecord, zoneAscii, type DnsAanbieder, type DnsRecord, type DnsType, type DnsWijzigingPlan } from './poort';
import { kopieerKaarten, type KopieerKaart } from './bind';

export const NICUA_SERVERS = ['ns10.uadns.com', 'ns11.uadns.com', 'ns12.uadns.com'] as const;
export const NICUA_STANDAARD_NAMEN = ['@', 'www', 'mail', '_dmarc', 'autoconfig', 'autodiscover', '_imaps._tcp', '_submission._tcp', '_mta-sts', 'mta-sts'] as const;
const LEES_TYPES: DnsType[] = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'CAA', 'NS'];

/** Antwoord van één DNS-vraag. · Відповідь на один запит DNS. */
export type NicuaAntwoord = { status: 'ok'; waarden: Array<{ waarde: string; prioriteit?: number; ttl?: number }> } | { status: 'leeg' } | { status: 'geweigerd' };
export type NicuaResolver = (naam: string, type: DnsType) => Promise<NicuaAntwoord>;

export class NicuaAanbieder implements DnsAanbieder {
  readonly id = 'nicua' as const;
  /** Записів через API немає: конвеєр показує картки, як у ручному режимі. · Alleen kaarten. */
  readonly alleenKaarten = true;
  kaarten: KopieerKaart[] = [];
  private namen: string[];
  constructor(private resolver: NicuaResolver, extraNamen: readonly string[] = []) {
    this.namen = [...new Set([...NICUA_STANDAARD_NAMEN, ...extraNamen.filter((n) => /^(@|[a-z0-9_*](?:[a-z0-9_.-]{0,250}[a-z0-9])?)$/i.test(n))])].slice(0, 60);
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const uit: DnsRecord[] = [];
    for (const rel of this.namen) {
      const naam = rel === '@' ? z : `${rel}.${z}`;
      for (const type of LEES_TYPES) {
        if (type === 'NS' && rel !== '@') continue;
        const a = await this.resolver(naam, type);
        if (a.status === 'geweigerd') throw new DnsFout('DNS_NICUA_NS_NIET_ACTIEF', 409);
        if (a.status !== 'ok') continue;
        for (const w of a.waarden) {
          try { uit.push(normaliseerRecord({ naam, type, waarde: w.waarde, prioriteit: w.prioriteit, ttl: w.ttl ?? 3600 }, z)); } catch (e) { if (!(e instanceof DnsFout)) throw e; }
        }
        if (type === 'CNAME' && a.waarden.length) break; // CNAME виключає інші типи для цього імені
      }
    }
    return uit;
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> { this.kaarten = kopieerKaarten(zone, plan); }
}

/**
 * Типовий розв'язувач: node:dns із серверами NIC.UA (адреси ns10..12 беремо із системного DNS). Лише читання, 0 €.
 * Standaardresolver via node:dns tegen de servers van NIC.UA. In tests wordt hij vervangen.
 */
export async function maakNicuaResolver(): Promise<NicuaResolver> {
  const { promises } = await import('node:dns');
  const ips = (await Promise.all(NICUA_SERVERS.map((s) => promises.resolve4(s).catch(() => [] as string[])))).flat();
  if (!ips.length) throw new DnsFout('DNS_AANBIEDER_ONBEREIKBAAR', 502);
  const r = new promises.Resolver({ timeout: 3000, tries: 2 });
  r.setServers(ips);
  const leeg = new Set(['ENODATA', 'ENOTFOUND', 'NOTFOUND', 'ENONAME']);
  return async (naam, type) => {
    try {
      switch (type) {
        case 'A': return { status: 'ok', waarden: (await r.resolve4(naam, { ttl: true })).map((x) => ({ waarde: x.address, ttl: x.ttl })) };
        case 'AAAA': return { status: 'ok', waarden: (await r.resolve6(naam, { ttl: true })).map((x) => ({ waarde: x.address, ttl: x.ttl })) };
        case 'CNAME': return { status: 'ok', waarden: (await r.resolveCname(naam)).map((w) => ({ waarde: w })) };
        case 'NS': return { status: 'ok', waarden: (await r.resolveNs(naam)).map((w) => ({ waarde: w })) };
        case 'MX': return { status: 'ok', waarden: (await r.resolveMx(naam)).map((x) => ({ waarde: x.exchange, prioriteit: x.priority })) };
        case 'TXT': return { status: 'ok', waarden: (await r.resolveTxt(naam)).map((d) => ({ waarde: d.join('') })) };
        case 'SRV': return { status: 'ok', waarden: (await r.resolveSrv(naam)).map((x) => ({ waarde: `${x.weight} ${x.port} ${x.name}`, prioriteit: x.priority })) };
        case 'CAA': return { status: 'ok', waarden: (await r.resolveCaa(naam)).map((x) => { const tag = x.issue !== undefined ? 'issue' : x.issuewild !== undefined ? 'issuewild' : x.iodef !== undefined ? 'iodef' : 'issue'; return { waarde: `${x.critical ?? 0} ${tag} "${(x as unknown as Record<string, unknown>)[tag] ?? ''}"` }; }) };
        default: return { status: 'leeg' };
      }
    } catch (e) {
      const code = String((e as { code?: string }).code || '');
      if (code === 'EREFUSED' || code === 'REFUSED') return { status: 'geweigerd' };
      if (leeg.has(code)) return { status: 'leeg' };
      throw new DnsFout('DNS_AANBIEDER_ONBEREIKBAAR', 502);
    }
  };
}
