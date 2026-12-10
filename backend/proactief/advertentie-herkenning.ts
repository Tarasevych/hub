// PROACTIEF-002 (10.12.2026) — regel «Оголошення» (advertenties): meldingsmails van advertentiesites in de eigen postbus herkennen.
// Alleen koppen (afzenderdomein, onderwerp, hoogstens 200 tekens begin). Criteria van de mens (contract, AdvertentieCriteria):
//   sites (domeinen; ook andere domeinen van dezelfde site tellen, bv. 2ememain.be = 2dehands.be), prijsMin/prijsMax,
//   plaats (plaatsnaam of postcode moet in de melding staan), trefwoorden (minstens één). straalKm wordt bewaard en getoond, maar de
//   server berekent geen afstanden (ADVERTENTIE_STRAAL_UITLEG zegt dat eerlijk).
import { ADVERTENTIE_PLATFORMEN, type AdvertentieCriteria } from './aanvulling';
import { bedragenUit } from './prijs-herkenning';

export type AdvertentiePakket = { onderwerp: string; afzenderDomein: string; datum: number; begin?: string };
export type AdvertentieUitslag = {
  treffer: boolean;
  /** De site van de mens waaraan de melding voldeed. */
  site: string | null;
  platformNaam: string | null;
  prijs?: { waarde: number; valuta: string };
  /** Welke trefwoorden van de mens in de melding stonden. */
  woorden: string[];
  /** Waarom geen treffer (voor tests en het journaal, zonder inhoud). */
  reden?: 'andere-site' | 'geen-woord' | 'andere-plaats' | 'te-duur' | 'te-goedkoop';
};

const n = (s: string) => s.toLowerCase().normalize('NFC');
const domeinPast = (d: string, x: string) => d === x || d.endsWith('.' + x);

/** Alle domeinen die bij een gekozen site horen (de site zelf + de andere domeinen van een bekend platform). */
export function domeinenVan(site: string): string[] {
  const s = n(site.trim()).replace(/^www\./, '');
  const p = ADVERTENTIE_PLATFORMEN.find((x) => x.domeinen.some((d) => domeinPast(s, d) || domeinPast(d, s)));
  return [...new Set([s, ...(p ? p.domeinen : [])])];
}
export function siteVan(domein: string, sites: readonly string[]): { site: string; naam: string } | null {
  const d = n(domein || '');
  for (const site of sites) {
    if (domeinenVan(site).some((x) => domeinPast(d, x))) {
      const p = ADVERTENTIE_PLATFORMEN.find((x) => x.domeinen.some((y) => domeinPast(d, y)));
      return { site, naam: p?.naam ?? site };
    }
  }
  return null;
}

export function analyseerAdvertentie(p: AdvertentiePakket, c: AdvertentieCriteria): AdvertentieUitslag {
  const gevonden = siteVan(p.afzenderDomein, c.sites || []);
  const basis = { site: gevonden?.site ?? null, platformNaam: gevonden?.naam ?? null, woorden: [] as string[] };
  if (!gevonden) return { ...basis, treffer: false, reden: 'andere-site' };
  const tekst = n((p.onderwerp || '') + ' ' + (p.begin || ''));
  const woorden = (c.trefwoorden || []).map((w) => w.trim()).filter((w) => w.length >= 2 && tekst.includes(n(w)));
  if ((c.trefwoorden || []).length && woorden.length === 0) return { ...basis, treffer: false, reden: 'geen-woord' };
  if (c.plaats && c.plaats.trim().length >= 2 && !tekst.includes(n(c.plaats.trim()))) return { ...basis, woorden, treffer: false, reden: 'andere-plaats' };
  const prijs = bedragenUit((p.onderwerp || '') + ' ' + (p.begin || ''))[0];
  if (prijs && typeof c.prijsMax === 'number' && prijs.waarde > c.prijsMax) return { ...basis, woorden, prijs, treffer: false, reden: 'te-duur' };
  if (prijs && typeof c.prijsMin === 'number' && prijs.waarde < c.prijsMin) return { ...basis, woorden, prijs, treffer: false, reden: 'te-goedkoop' };
  return { ...basis, woorden, ...(prijs ? { prijs } : {}), treffer: true };
}
