// DOMEIN-001, Віха 4, частина 4.3б — спільна обробка відповідей постачальників DNS (коди помилок без тіла відповіді й без ключів).
// DOMEIN-001, mijlpaal 4, deel 4.3b — gedeelde verwerking van antwoorden van DNS-aanbieders (foutcodes zonder lichaam en zonder sleutels).
import { DnsFout, veiligDnsVerzoek, type DnsAanbiederId, type DnsFetch } from './poort';

export type AanbiederVerzoek = (methode: string, url: string, body?: unknown) => Promise<{ json: unknown; headers?: { get: (n: string) => string | null } }>;

/** Verzoek via de 0-eurogrens; status → foutcode. Het lichaam van een fout komt nooit in de foutmelding. */
export function maakVerzoek(aanbieder: DnsAanbiederId, koppen: Record<string, string>, fetcher?: DnsFetch): AanbiederVerzoek {
  return async (methode, url, body) => {
    const init = { method: methode, headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...koppen }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) };
    let a: Awaited<ReturnType<DnsFetch>>;
    try { a = await veiligDnsVerzoek(aanbieder, url, init, fetcher); }
    catch (e) { if (e instanceof DnsFout) throw e; throw new DnsFout('DNS_AANBIEDER_ONBEREIKBAAR', 502); }
    if (a.status === 401 || a.status === 403) throw new DnsFout('DNS_AANBIEDER_SLEUTEL_GEWEIGERD', 502);
    if (a.status === 404) throw new DnsFout('DNS_ZONE_NIET_GEVONDEN', 404);
    if (a.status === 429) throw new DnsFout('DNS_AANBIEDER_TE_VEEL', 429);
    if (a.status < 200 || a.status >= 300) throw new DnsFout('DNS_AANBIEDER_FOUT', 502);
    const tekst = await a.text();
    if (!tekst) return { json: null, headers: a.headers };
    try { return { json: JSON.parse(tekst), headers: a.headers }; } catch { throw new DnsFout('DNS_AANBIEDER_ANTWOORD_ONGELDIG', 502); }
  };
}
