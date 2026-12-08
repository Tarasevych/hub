// DOMEIN-001, Віха 4, частина 4.5 — перехідник TransIP (https://api.transip.nl/v6).
// DOMEIN-001, mijlpaal 4, deel 4.5 — adapter voor TransIP.
//
// Вхід: `POST /auth` з тілом {login, nonce, read_only, expiration_time, label, global_key} і заголовком `Signature` —
// підпис тіла RSA-SHA512 приватним ключем людини (base64). Відповідь {token} — короткий токен «Bearer», лише в пам'яті.
// Приватний ключ живе лише в пам'яті на час одного запиту (розпечатаний із `dek1.`) і нікуди не надсилається.
//   GET    /domains/<домен>/dns   — {dnsEntries:[{name ("@" для вершини), expire, type, content}]}
//   POST   /domains/<домен>/dns   — додати один запис {dnsEntry:{…}}
//   DELETE /domains/<домен>/dns   — видалити один запис {dnsEntry:{…}} (точний збіг усіх полів)
// TTL (expire) — лише зі списку TransIP; беремо найменше дозволене не менше бажаного. Спершу видалення, потім додавання.
// Inloggen met een RSA-SHA512-handtekening over het lichaam; de privésleutel blijft in het geheugen en wordt nooit verstuurd.
import { createSign, randomBytes, createPrivateKey } from 'node:crypto';
import { DnsFout, normaliseerRecord, zoneAscii, type DnsAanbieder, type DnsFetch, type DnsRecord, type DnsWijzigingPlan } from './poort';
import { maakVerzoek } from './http';

export const TRANSIP_BASIS = 'https://api.transip.nl/v6';
export const TRANSIP_TTLS = [60, 300, 3600, 14400, 28800, 57600, 86400] as const;
type TEntry = { name: string; expire: number; type: string; content: string };

export const transipTtl = (ttl: number) => TRANSIP_TTLS.find((t) => t >= ttl) ?? 86400;
const absoluut = (w: string) => `${w.replace(/\.+$/, '')}.`;
/** Ціль TransIP: «@» — зона, з крапкою — повне ім'я, без крапки — відносне до зони. · Doel: «@», absoluut of relatief. */
const doelVan = (w: string, zone: string) => (w === '@' ? zone : w.endsWith('.') ? w : `${w}.${zone}`);

export function vanTransip(e: TEntry, zone: string): DnsRecord | null {
  const naam = e.name === '@' || !e.name ? zone : `${e.name}.${zone}`;
  try {
    if (e.type === 'MX') { const [p, d] = e.content.split(/\s+/); return normaliseerRecord({ naam, type: 'MX', prioriteit: Number(p), waarde: doelVan(d ?? '', zone), ttl: e.expire }, zone); }
    if (e.type === 'SRV') { const [p, w, port, d] = e.content.split(/\s+/); return normaliseerRecord({ naam, type: 'SRV', prioriteit: Number(p), waarde: `${w} ${port} ${doelVan(d ?? '', zone).replace(/\.$/, '')}`, ttl: e.expire }, zone); }
    const waarde = e.type === 'CNAME' || e.type === 'NS' ? doelVan(e.content, zone) : e.content;
    return normaliseerRecord({ naam, type: e.type as DnsRecord['type'], waarde, ttl: e.expire }, zone);
  } catch (f) { if (f instanceof DnsFout) return null; throw f; }
}

export function naarTransip(r: DnsRecord, zone: string): TEntry {
  const name = r.naam === zone ? '@' : r.naam.slice(0, -(zone.length + 1));
  let content = r.waarde;
  if (r.type === 'CNAME' || r.type === 'NS') content = absoluut(r.waarde);
  else if (r.type === 'MX') content = `${r.prioriteit ?? 10} ${absoluut(r.waarde)}`;
  else if (r.type === 'SRV') { const [w, port, d] = r.waarde.split(/\s+/); content = `${r.prioriteit ?? 10} ${w} ${port} ${absoluut(d ?? '')}`; }
  return { name, expire: transipTtl(r.ttl), type: r.type, content };
}

export class TransipAanbieder implements DnsAanbieder {
  readonly id = 'transip' as const;
  private fetcher?: DnsFetch;
  private sleutel;
  private token: string | null = null;
  private laatst: TEntry[] = [];
  constructor(private login: string, privateKeyPem: string, fetcher?: DnsFetch) {
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(login)) throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    try { this.sleutel = createPrivateKey(privateKeyPem); } catch { throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400); }
    if (this.sleutel.asymmetricKeyType !== 'rsa') throw new DnsFout('DNS_SLEUTEL_ONGELDIG', 400);
    this.fetcher = fetcher;
  }
  /** Тіло входу й підпис RSA-SHA512 (base64). · Lichaam en handtekening voor /auth. */
  maakAanmelding(nonce = randomBytes(16).toString('hex')): { body: string; handtekening: string } {
    const body = JSON.stringify({ login: this.login, nonce, read_only: false, expiration_time: '30 minutes', label: `mijnruimte-${nonce.slice(0, 8)}`, global_key: true });
    const s = createSign('RSA-SHA512'); s.update(body); s.end();
    return { body, handtekening: s.sign(this.sleutel).toString('base64') };
  }
  private async aanmelden(): Promise<string> {
    if (this.token) return this.token;
    const { body, handtekening } = this.maakAanmelding();
    const a = (await maakVerzoek('transip', { Signature: handtekening }, this.fetcher)('POST', `${TRANSIP_BASIS}/auth`, JSON.parse(body))).json as { token?: unknown };
    if (!a || typeof a.token !== 'string' || a.token.length < 20) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
    this.token = a.token;
    return a.token;
  }
  private async verzoek(methode: string, url: string, body?: unknown) {
    const token = await this.aanmelden();
    return maakVerzoek('transip', { Authorization: `Bearer ${token}` }, this.fetcher)(methode, url, body);
  }
  async leesZone(zone: string): Promise<DnsRecord[]> {
    const z = zoneAscii(zone);
    const a = (await this.verzoek('GET', `${TRANSIP_BASIS}/domains/${z}/dns`)).json as { dnsEntries?: TEntry[] };
    if (!a || !Array.isArray(a.dnsEntries)) throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502);
    this.laatst = a.dnsEntries.map((e) => ({ ...e }));
    return a.dnsEntries.map((e) => vanTransip(e, z)).filter((r): r is DnsRecord => !!r);
  }
  async pasToe(zone: string, plan: DnsWijzigingPlan): Promise<void> {
    const z = zoneAscii(zone);
    if (!this.laatst.length && plan.verwijderen.length) await this.leesZone(z);
    const url = `${TRANSIP_BASIS}/domains/${z}/dns`;
    for (const r of plan.verwijderen) {
      // Видаляємо саме той запис, що прочитали (точна форма TransIP), а не перебудований. · Exact de gelezen vorm.
      const sleutel = `${r.naam}|${r.type}|${r.prioriteit ?? ''}|${r.waarde}`;
      const echt = this.laatst.find((e) => { const d = vanTransip(e, z); return d && `${d.naam}|${d.type}|${d.prioriteit ?? ''}|${d.waarde}` === sleutel; });
      await this.verzoek('DELETE', url, { dnsEntry: echt ?? naarTransip(r, z) });
    }
    for (const r of plan.toevoegen) await this.verzoek('POST', url, { dnsEntry: naarTransip(r, z) });
  }
}
