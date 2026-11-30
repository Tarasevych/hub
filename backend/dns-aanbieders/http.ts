// DOMEIN-001, Віха 4, частина 4.3б — спільна обробка відповідей постачальників DNS (коди помилок без тіла відповіді й без ключів).
// DOMEIN-001, mijlpaal 4, deel 4.3b — gedeelde verwerking van antwoorden van DNS-aanbieders (foutcodes zonder lichaam en zonder sleutels).
import { DnsFout, veiligDnsVerzoek, type DnsAanbiederId, type DnsFetch } from './poort';

export type AanbiederVerzoek = (methode: string, url: string, body?: unknown) => Promise<{ json: unknown; headers?: { get: (n: string) => string | null } }>;

/** Ruw verzoek via de 0-eurogrens: status → foutcode, lichaam als tekst. · Сирий запит: код помилки без тіла, відповідь — текстом. */
export type RuwVerzoek = (methode: string, url: string, init?: { koppen?: Record<string, string>; body?: string }) => Promise<{ tekst: string; headers?: { get: (n: string) => string | null } }>;
export function maakRuwVerzoek(aanbieder: DnsAanbiederId, fetcher?: DnsFetch): RuwVerzoek {
  return async (methode, url, extra = {}) => {
    const init = { method: methode, headers: { ...(extra.koppen || {}) }, ...(extra.body !== undefined ? { body: extra.body } : {}) };
    let a: Awaited<ReturnType<DnsFetch>>;
    try { a = await veiligDnsVerzoek(aanbieder, url, init, fetcher); }
    catch (e) { if (e instanceof DnsFout) throw e; throw new DnsFout('DNS_AANBIEDER_ONBEREIKBAAR', 502); }
    if (a.status === 401 || a.status === 403) throw new DnsFout('DNS_AANBIEDER_SLEUTEL_GEWEIGERD', 502);
    if (a.status === 404) throw new DnsFout('DNS_ZONE_NIET_GEVONDEN', 404);
    if (a.status === 429) throw new DnsFout('DNS_AANBIEDER_TE_VEEL', 429);
    if (a.status < 200 || a.status >= 300) throw new DnsFout('DNS_AANBIEDER_FOUT', 502);
    return { tekst: await a.text(), headers: a.headers };
  };
}

/** Verzoek via de 0-eurogrens; status → foutcode. Het lichaam van een fout komt nooit in de foutmelding. */
export function maakVerzoek(aanbieder: DnsAanbiederId, koppen: Record<string, string>, fetcher?: DnsFetch): AanbiederVerzoek {
  const ruw = maakRuwVerzoek(aanbieder, fetcher);
  return async (methode, url, body) => {
    const { tekst, headers } = await ruw(methode, url, { koppen: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...koppen }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    if (!tekst) return { json: null, headers };
    try { return { json: JSON.parse(tekst), headers }; } catch { throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502); }
  };
}
