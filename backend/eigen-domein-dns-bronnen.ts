// DOMEIN-001, Віха 4, частина 4.3 — справжні джерела для маршрутів DNS: база (FORCE RLS за людиною й простором), межа частоти, журнал.
// DOMEIN-001, mijlpaal 4, deel 4.3 — echte bronnen voor de DNS-routes: database (FORCE RLS per mens en ruimte), frequentiegrens, journaal.
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { DnsFout, type DnsAanbieder, type DnsFetch, type DnsRecord } from './dns-aanbieders/poort';
import { DesecAanbieder } from './dns-aanbieders/desec';
import { CloudflareAanbieder } from './dns-aanbieders/cloudflare';
import { HetznerAanbieder } from './dns-aanbieders/hetzner';
import { DigitaloceanAanbieder } from './dns-aanbieders/digitalocean';
import { PorkbunAanbieder } from './dns-aanbieders/porkbun';
import { TransipAanbieder } from './dns-aanbieders/transip';
import { OvhAanbieder } from './dns-aanbieders/ovh';
import { NamecheapAanbieder } from './dns-aanbieders/namecheap';
import { AdmtoolsAanbieder } from './dns-aanbieders/admtools';
import { NicuaAanbieder, maakNicuaResolver, type NicuaResolver } from './dns-aanbieders/nicua';
import { eigenDomeinenVlagAan } from './eigen-domein-aanmelden';
import { domeinDnsKoppelingAad, inDomeinRuimte, ontzegelAlleenMetDek } from './eigen-domeinen-sleutelkluis';
import type { DnsBronnen, DomeinRij, MomentopnameRij } from './eigen-domein-dns';

const RUIMTES = ['prive', 'technisch'] as const;

/** Перехідник постачальника за з'єднувачем; поки реєстру немає — null для ручного режиму. · Koppeling → aanbieder. */
export type AanbiederFabriek = (d: DomeinRij) => Promise<DnsAanbieder | null>;
export const geenKoppelingen: AanbiederFabriek = async (d) => {
  if (d.dnsKoppelingId) throw new DnsFout('DNS_AANBIEDER_NIET_BESCHIKBAAR', 501);
  return null;
};

/** Рядок з'єднувача без секрету. · Koppelingsrij zonder geheim in klare tekst. */
export type KoppelingRij = { id: string; aanbieder: string; openbareConfig: Record<string, unknown>; geheimEnvelop: string; ingetrokken: boolean };
export type KoppelingDeps = { lees: (d: DomeinRij) => Promise<KoppelingRij | null>; ontzegel: (d: DomeinRij, k: KoppelingRij) => Promise<string>; fetcher?: DnsFetch; nicuaResolver?: () => Promise<NicuaResolver> };

/** Перехідники, що вже є: deSEC, Cloudflare, Hetzner, DigitalOcean, Porkbun, TransIP, OVH, Namecheap, adm.tools, NIC.UA (лише читання з uadns.com і картки); інші — 501, доки їх не зроблено. · Beschikbare adapters. */
export const ADAPTERS_KLAAR = ['desec', 'cloudflare', 'hetzner', 'digitalocean', 'porkbun', 'transip', 'ovh', 'namecheap', 'admtools', 'nicua'] as const;

/**
 * Перехідник за з'єднувачем домену. Ключ розпечатується лише конвертом `dek1.` особистого ключа даних (закрите сховище — 423)
 * і живе тільки в пам'яті на час одного запиту. · Sleutel alleen uit `dek1.`, alleen in geheugen voor één verzoek.
 */
export function koppelingFabriek(deps: KoppelingDeps): AanbiederFabriek {
  return async (d) => {
    if (!d.dnsKoppelingId) return null;
    const k = await deps.lees(d);
    if (!k || k.ingetrokken) throw new DnsFout('DNS_KOPPELING_INGETROKKEN', 409);
    if (!(ADAPTERS_KLAAR as readonly string[]).includes(k.aanbieder)) throw new DnsFout('DNS_AANBIEDER_NIET_BESCHIKBAAR', 501);
    // NIC.UA: geheim niet nodig (geen HTTP-API); namen uit de openbare configuratie. · Секрет не потрібен.
    if (k.aanbieder === 'nicua') {
      const namen = Array.isArray(k.openbareConfig.namen) ? (k.openbareConfig.namen as unknown[]).filter((n): n is string => typeof n === 'string') : [];
      return new NicuaAanbieder(await (deps.nicuaResolver ?? maakNicuaResolver)(), namen);
    }
    const geheim = await deps.ontzegel(d, k);
    let token = geheim;
    let j: Record<string, unknown> = {};
    try { const p = JSON.parse(geheim) as unknown; if (p && typeof p === 'object') j = p as Record<string, unknown>; if (typeof j.token === 'string') token = j.token; } catch { /* gewone tekst */ }
    const veld = (n: string) => (typeof j[n] === 'string' ? (j[n] as string) : '');
    if (k.aanbieder === 'porkbun') return new PorkbunAanbieder(veld('apikey'), veld('secretapikey'), deps.fetcher);
    if (k.aanbieder === 'transip') return new TransipAanbieder(veld('login'), veld('privateKey'), deps.fetcher);
    const open = (n: string) => (typeof k.openbareConfig[n] === 'string' ? (k.openbareConfig[n] as string) : '');
    if (k.aanbieder === 'ovh') return new OvhAanbieder({ applicationKey: veld('applicationKey'), applicationSecret: veld('applicationSecret'), consumerKey: veld('consumerKey') }, open('eindpunt') || 'eu', deps.fetcher);
    if (k.aanbieder === 'admtools') return new AdmtoolsAanbieder(veld('authToken') || token, veld('domainId') || open('domainId') || null, deps.fetcher);
    if (k.aanbieder === 'namecheap') return new NamecheapAanbieder({ apiUser: veld('apiUser'), apiKey: veld('apiKey'), userName: veld('userName') || undefined }, open('clientIp'), deps.fetcher);
    if (k.aanbieder === 'desec') return new DesecAanbieder(token, deps.fetcher);
    if (k.aanbieder === 'hetzner') return new HetznerAanbieder(token, deps.fetcher);
    if (k.aanbieder === 'digitalocean') return new DigitaloceanAanbieder(token, deps.fetcher);
    const zoneId = typeof k.openbareConfig.zoneId === 'string' ? k.openbareConfig.zoneId : null;
    return new CloudflareAanbieder(token, zoneId, deps.fetcher);
  };
}

export const pgKoppelingFabriek = (): AanbiederFabriek => koppelingFabriek({
  lees: (d) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
    const r = (await q('SELECT id::text, aanbieder, openbare_config, geheim_envelop, ingetrokken_op IS NOT NULL AS ingetrokken FROM app.eigen_domein_dns_koppeling WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3',
      [d.dnsKoppelingId, d.userId, d.ruimte])).rows[0] as Record<string, unknown> | undefined;
    return r ? { id: String(r.id), aanbieder: String(r.aanbieder), openbareConfig: (r.openbare_config || {}) as Record<string, unknown>, geheimEnvelop: String(r.geheim_envelop), ingetrokken: r.ingetrokken === true } : null;
  }),
  ontzegel: (d, k) => ontzegelAlleenMetDek({ userId: d.userId, ruimte: d.ruimte }, k.geheimEnvelop, domeinDnsKoppelingAad(d.userId, d.ruimte, k.id)),
});

export function pgDnsBronnen(fabriek: AanbiederFabriek = pgKoppelingFabriek()): DnsBronnen {
  return {
    vlagAan: eigenDomeinenVlagAan,
    domein: async (userId, id) => {
      for (const ruimte of RUIMTES) {
        const rij = await inDomeinRuimte(userId, ruimte, async (q) => (await q(
          'SELECT id::text, user_id, ruimte, domein_ascii, status, dns_koppeling_id::text AS koppeling FROM app.eigen_domeinen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3',
          [id, userId, ruimte])).rows[0] as Record<string, string | null> | undefined);
        // Простір — із рядка, а не з циклу: без ролі застосунку політика RLS не звужує вибірку. · Ruimte uit de rij zelf.
        if (rij && rij.ruimte === ruimte) return { id: String(rij.id), userId: String(rij.user_id), ruimte, domeinAscii: String(rij.domein_ascii), status: String(rij.status), dnsKoppelingId: rij.koppeling ? String(rij.koppeling) : null };
      }
      return null;
    },
    aanbieder: fabriek,
    momentopnameOpslaan: (d, bron, records, samenvatting) => inDomeinRuimte(d.userId, d.ruimte, async (q) => String((await q(
      'INSERT INTO app.eigen_domein_dns_momentopnamen (domein_id, user_id, ruimte, bron, records_json, samenvatting) VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6) RETURNING id::text AS id',
      [d.id, d.userId, d.ruimte, bron, JSON.stringify(records), samenvatting.slice(0, 240)])).rows[0]?.id || '')),
    momentopname: (d, id) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      const r = (await q('SELECT records_json FROM app.eigen_domein_dns_momentopnamen WHERE id = $1::uuid AND domein_id = $2::uuid', [id, d.id])).rows[0] as { records_json?: DnsRecord[] } | undefined;
      return r ? (r.records_json ?? []) : null;
    }),
    laatsteMomentopname: (d) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      const r = (await q('SELECT records_json FROM app.eigen_domein_dns_momentopnamen WHERE domein_id = $1::uuid ORDER BY volgnr DESC LIMIT 1', [d.id])).rows[0] as { records_json?: DnsRecord[] } | undefined;
      return r ? (r.records_json ?? []) : null;
    }),
    momentopnamen: (d) => inDomeinRuimte(d.userId, d.ruimte, async (q) => ((await q(
      `SELECT id::text, bron, samenvatting, to_char(aangemaakt_op AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS op, jsonb_array_length(records_json) AS aantal
         FROM app.eigen_domein_dns_momentopnamen WHERE domein_id = $1::uuid ORDER BY volgnr DESC LIMIT 50`, [d.id])).rows as Array<Record<string, unknown>>)
      .map((r): MomentopnameRij => ({ id: String(r.id), bron: String(r.bron), samenvatting: String(r.samenvatting), aangemaaktOp: String(r.op), aantal: Number(r.aantal) }))),
    rateLimit: (sleutel, max, venster) => rateLimit(sleutel, max, venster, { failClosed: true }),
    audit: async (userId, actie, uitslag, details) => { await auditToevoegen({ ownerId: userId, actorId: userId, action: actie, type: 'beveiliging', result: uitslag, details }).catch(() => undefined); },
  };
}
