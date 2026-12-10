// PROACTIEF-002 (10.12.2026) — zuivere regel «Оголошення» (zoekertjes) uit e-mailkoppen, gevraagd door de eigenaar (t526u).
// Herkenning: het domein van de afzender hoort bij een bekend platform (ADVERTENTIE_PLATFORMEN) EN het onderwerp past bij de
// eigen criteria van de mens (trefwoorden, uitsluitingen, prijsgrenzen). Alleen koppen; nooit de tekst van de brief.
import { ADVERTENTIE_PLATFORMEN, type AdvertentieCriteria } from './aanvulling';
import { bedragenUit } from './prijs-herkenning';

export type AdvertentiePakket = { onderwerp: string; afzenderDomein: string; datum: number };
export type AdvertentieUitslag = {
  treffer: boolean;
  platform: string | null;
  platformNaam: string | null;
  soort: 'woning' | 'auto' | 'zoekertje' | 'vacature' | null;
  prijs?: { waarde: number; valuta: string };
  /** Welke trefwoorden van de mens in het onderwerp stonden. */
  woorden: string[];
  /** Waarom geen treffer (voor het journaal, zonder inhoud). */
  reden?: 'ander-domein' | 'geen-woord' | 'uitgesloten' | 'te-duur' | 'te-goedkoop' | 'platform-niet-gekozen';
};

const n = (s: string) => s.toLowerCase().normalize('NFC');

export function platformVan(domein: string): (typeof ADVERTENTIE_PLATFORMEN)[number] | null {
  const d = n(domein || '');
  return ADVERTENTIE_PLATFORMEN.find((p) => p.domeinen.some((x) => d === x || d.endsWith('.' + x))) || null;
}

export function analyseerAdvertentie(p: AdvertentiePakket, c: AdvertentieCriteria = {}): AdvertentieUitslag {
  const platform = platformVan(p.afzenderDomein);
  const basis = { platform: platform?.id ?? null, platformNaam: platform?.naam ?? null, soort: platform?.soort ?? null, woorden: [] as string[] };
  if (!platform) return { ...basis, treffer: false, reden: 'ander-domein' };
  if (c.platformen && c.platformen.length && !c.platformen.includes(platform.id)) return { ...basis, treffer: false, reden: 'platform-niet-gekozen' };
  const o = n(p.onderwerp || '');
  if ((c.uitsluiten || []).some((w) => w.trim().length >= 2 && o.includes(n(w.trim())))) return { ...basis, treffer: false, reden: 'uitgesloten' };
  const woorden = (c.trefwoorden || []).map((w) => w.trim()).filter((w) => w.length >= 2 && o.includes(n(w)));
  if ((c.trefwoorden || []).length && woorden.length === 0) return { ...basis, treffer: false, reden: 'geen-woord' };
  const prijs = bedragenUit(p.onderwerp)[0];
  if (prijs && typeof c.maxPrijs === 'number' && prijs.waarde > c.maxPrijs) return { ...basis, woorden, prijs, treffer: false, reden: 'te-duur' };
  if (prijs && typeof c.minPrijs === 'number' && prijs.waarde < c.minPrijs) return { ...basis, woorden, prijs, treffer: false, reden: 'te-goedkoop' };
  return { ...basis, woorden, ...(prijs ? { prijs } : {}), treffer: true };
}
