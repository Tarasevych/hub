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
import { domeinDnsKoppelingAad, inDomeinRuimte, ontzegelAlleenMetDek, verzegelAlleenMetDek } from './eigen-domeinen-sleutelkluis';
import type { KoppelingBronnen } from './eigen-domein-dns-koppeling';
import { maakDomeinNet, variabelenUitOmgeving, type DomeinNet, type StandBronnen } from './eigen-domein-stand';
import type { DnsBronnen, DomeinOverzicht, DomeinRij, MomentopnameRij } from './eigen-domein-dns';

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
    variabelen: () => variabelenUitOmgeving(),
    domeinen: async (userId) => {
      const uit: DomeinOverzicht[] = [];
      for (const ruimte of RUIMTES) {
        const rijen = await inDomeinRuimte(userId, ruimte, async (q) => (await q(
          `SELECT e.id::text, e.domein_ascii, e.domein_unicode, e.status, e.ruimte, k.aanbieder, k.etiket, e.tls_status, e.tls_verloopt_op, e.tls_laatste_fout,
                  COALESCE((SELECT json_agg(json_build_object('ascii', r.subdomein_ascii, 'unicode', r.subdomein_unicode, 'dienst', r.doel_dienst, 'actief', r.actief) ORDER BY r.subdomein_ascii)
                     FROM app.eigen_domein_routes r WHERE r.domein_id = e.id AND r.user_id = e.user_id AND r.ruimte = e.ruimte AND r.subdomein_ascii <> '' AND r.pad_voorvoegsel = ''), '[]'::json) AS subdomeinen
             FROM app.eigen_domeinen e
             LEFT JOIN app.eigen_domein_dns_koppeling k ON k.id = e.dns_koppeling_id AND k.user_id = e.user_id AND k.ruimte = e.ruimte AND k.ingetrokken_op IS NULL
            WHERE e.user_id = $1 AND e.ruimte = $2 ORDER BY e.domein_ascii LIMIT 100`, [userId, ruimte])).rows as Array<Record<string, unknown>>);
        for (const r of rijen) if (r.ruimte === ruimte) uit.push({ id: String(r.id), domeinAscii: String(r.domein_ascii), domeinUnicode: String(r.domein_unicode || r.domein_ascii), status: String(r.status), ruimte, aanbieder: r.aanbieder ? String(r.aanbieder) : null, etiket: r.etiket ? String(r.etiket) : null,
          tls: { status: String(r.tls_status || 'wacht'), verlooptOp: r.tls_verloopt_op ? new Date(String(r.tls_verloopt_op)).toISOString() : null, fout: String(r.tls_laatste_fout || '') },
          subdomeinen: (Array.isArray(r.subdomeinen) ? r.subdomeinen as Array<Record<string, unknown>> : []).map((x) => ({ ascii: String(x.ascii), unicode: String(x.unicode || x.ascii), dienst: String(x.dienst), actief: x.actief !== false })) });
      }
      return uit;
    },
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

/** Справжні джерела для з'єднувача (частина 4.8). · Echte bronnen voor de koppeling. */
export function pgKoppelingBronnen(fabriek: AanbiederFabriek = pgKoppelingFabriek()): KoppelingBronnen {
  const dns = pgDnsBronnen(fabriek);
  return {
    vlagAan: dns.vlagAan, domein: dns.domein, rateLimit: dns.rateLimit, audit: dns.audit, fabriek,
    verzegel: (d, id, klartekst) => verzegelAlleenMetDek({ userId: d.userId, ruimte: d.ruimte }, klartekst, domeinDnsKoppelingAad(d.userId, d.ruimte, id)),
    opslaan: (d, k) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      await q(`UPDATE app.eigen_domein_dns_koppeling SET ingetrokken_op = now(), bijgewerkt_op = now()
        WHERE id = (SELECT dns_koppeling_id FROM app.eigen_domeinen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3) AND ingetrokken_op IS NULL`, [d.id, d.userId, d.ruimte]);
      await q('INSERT INTO app.eigen_domein_dns_koppeling (id, user_id, ruimte, aanbieder, etiket, openbare_config, geheim_envelop) VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb, $7)',
        [k.id, d.userId, d.ruimte, k.aanbieder, k.etiket, JSON.stringify(k.openbareConfig), k.geheimEnvelop]);
      const r = await q('UPDATE app.eigen_domeinen SET dns_koppeling_id = $1::uuid WHERE id = $2::uuid AND user_id = $3 AND ruimte = $4', [k.id, d.id, d.userId, d.ruimte]);
      if (Number((r as { rowCount?: number }).rowCount ?? 1) !== 1) throw new DnsFout('DOMEIN_ONBEKEND', 404);
    }),
    intrekken: (d) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      const r = await q(`UPDATE app.eigen_domein_dns_koppeling SET ingetrokken_op = now(), bijgewerkt_op = now()
        WHERE id = (SELECT dns_koppeling_id FROM app.eigen_domeinen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3) AND user_id = $2 AND ruimte = $3 AND ingetrokken_op IS NULL`, [d.id, d.userId, d.ruimte]);
      await q('UPDATE app.eigen_domeinen SET dns_koppeling_id = NULL WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3', [d.id, d.userId, d.ruimte]);
      return Number((r as { rowCount?: number }).rowCount ?? 0) > 0;
    }),
    stand: (d) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      const r = (await q(`SELECT k.id::text, k.aanbieder, k.etiket, k.openbare_config, k.laatst_goed_op, k.laatste_fout, k.aangemaakt_op
        FROM app.eigen_domeinen e JOIN app.eigen_domein_dns_koppeling k ON k.id = e.dns_koppeling_id AND k.user_id = e.user_id AND k.ruimte = e.ruimte
        WHERE e.id = $1::uuid AND e.user_id = $2 AND e.ruimte = $3 AND k.ingetrokken_op IS NULL`, [d.id, d.userId, d.ruimte])).rows[0] as Record<string, unknown> | undefined;
      if (!r) return null;
      const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);
      return { id: String(r.id), aanbieder: String(r.aanbieder), etiket: String(r.etiket), openbareConfig: (r.openbare_config || {}) as Record<string, unknown>, laatstGoedOp: iso(r.laatst_goed_op), laatsteFout: String(r.laatste_fout || ''), aangemaaktOp: iso(r.aangemaakt_op) || '' };
    }),
    controleUitslag: (d, id, goed, code) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      await q(`UPDATE app.eigen_domein_dns_koppeling SET laatst_goed_op = CASE WHEN $4 THEN now() ELSE laatst_goed_op END, laatste_fout = $5, bijgewerkt_op = now()
        WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`, [id, d.userId, d.ruimte, goed, code.slice(0, 200)]);
    }),
  };
}

/** Джерела живих станів і піддоменів (частина 4.10). · Bronnen voor live standen en subdomeinen. */
export function pgStandBronnen(net: DomeinNet = maakDomeinNet()): StandBronnen {
  const dns = pgDnsBronnen();
  return {
    vlagAan: dns.vlagAan, domein: dns.domein, rateLimit: dns.rateLimit, audit: dns.audit, net, variabelen: () => variabelenUitOmgeving(),
    subdomeinen: (d) => inDomeinRuimte(d.userId, d.ruimte, async (q) => ((await q(
      `SELECT subdomein_ascii, subdomein_unicode, doel_dienst FROM app.eigen_domein_routes
        WHERE domein_id = $1::uuid AND user_id = $2 AND ruimte = $3 AND subdomein_ascii <> '' AND pad_voorvoegsel = '' ORDER BY subdomein_ascii LIMIT 100`, [d.id, d.userId, d.ruimte])).rows as Array<Record<string, string>>)
      .map((r) => ({ ascii: r.subdomein_ascii!, unicode: r.subdomein_unicode || r.subdomein_ascii!, dienst: r.doel_dienst! }))),
    subdomeinToevoegen: (d, sub) => inDomeinRuimte(d.userId, d.ruimte, async (q) => {
      const r = await q(`INSERT INTO app.eigen_domein_routes (domein_id, user_id, ruimte, subdomein_ascii, subdomein_unicode, doel_dienst)
        VALUES ($1::uuid, $2, $3, $4, $5, $6) ON CONFLICT (domein_id, subdomein_ascii, pad_voorvoegsel) DO NOTHING`, [d.id, d.userId, d.ruimte, sub.ascii, sub.unicode, sub.dienst]);
      return Number((r as { rowCount?: number }).rowCount ?? 0) === 1 ? 'ok' : 'bestaat';
    }),
  };
}
