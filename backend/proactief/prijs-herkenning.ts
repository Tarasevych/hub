// PROACTIEF-002 (10.12.2026) — zuivere regels voor «зміна ціни» uit e-mailkoppen (Proactieve AI-assistent, regelmotor).
// Leest ALLEEN het analysepakket (onderwerp, domein van de afzender, datum, bedragen); nooit de tekst van de brief.
// Geen Node, geen DOM: dezelfde code in tests, op de server en (zo nodig) in de browser.
import type { AnalysePakket, AnalyseUitslag } from '../../shared/proactief/model';

export type Bedrag = { waarde: number; valuta: string };

const VALUTA_SYMBOOL: Record<string, string> = { '€': 'EUR', '$': 'USD', '£': 'GBP', '₴': 'UAH' };
const VALUTA_WOORD = /^(eur|euro|usd|gbp|uah|грн|chf|pln)$/i;
const valutaCode = (s: string): string => {
  const t = s.trim();
  if (VALUTA_SYMBOOL[t]) return VALUTA_SYMBOOL[t];
  const k = t.toLowerCase();
  if (k === 'euro') return 'EUR';
  if (k === 'грн') return 'UAH';
  return k.toUpperCase();
};

/** «12,99», «1.234,56», «1,234.56», «12.5», «12» → getal; onzin → NaN. */
export function getalUit(ruw: string): number {
  let s = ruw.replace(/\s|\u00a0/g, '');
  const komma = s.lastIndexOf(','), punt = s.lastIndexOf('.');
  if (komma > -1 && punt > -1) s = komma > punt ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (komma > -1) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const GETAL = '\\d{1,3}(?:[ .,\\u00a0]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const BEDRAG_RE = new RegExp('(?:([€$£₴])\\s?(' + GETAL + '))|(?:(' + GETAL + ')\\s?([€$£₴]|eur\\b|euro\\b|usd\\b|gbp\\b|uah\\b|грн|chf\\b|pln\\b))', 'giu');

/** Alle bedragen met munt in een korte tekst (onderwerp), in volgorde. Hoogstens 6. */
export function bedragenUit(tekst: string): Bedrag[] {
  const uit: Bedrag[] = [];
  for (const m of String(tekst || '').slice(0, 400).matchAll(BEDRAG_RE)) {
    const symbool = m[1] || m[4] || '';
    const getal = m[2] || m[3] || '';
    if (!symbool || !getal) continue;
    if (!VALUTA_SYMBOOL[symbool] && !VALUTA_WOORD.test(symbool)) continue;
    const waarde = getalUit(getal);
    if (!Number.isFinite(waarde) || waarde <= 0 || waarde > 10_000_000) continue;
    uit.push({ waarde: Math.round(waarde * 100) / 100, valuta: valutaCode(symbool) });
    if (uit.length >= 6) break;
  }
  return uit;
}

/** Woorden die op een prijs- of tariefwijziging wijzen (uk, nl, fr, en: veel Belgische leveranciers schrijven in het Frans of Engels). */
export const PRIJS_WOORDEN: readonly string[] = [
  'ціна', 'ціни', 'ціну', 'тариф', 'подорожч', 'вартість', 'підвищ',
  'prijs', 'prijzen', 'tarief', 'tarieven', 'prijswijziging', 'prijsaanpassing', 'indexering', 'verhoging', 'duurder', 'nieuwe prijs',
  'prix', 'tarif', 'augmentation', 'indexation',
  'price', 'pricing', 'increase', 'rate change',
];

/** Woorden waarna het OUDE bedrag volgt. */
const OMGEKEERD_RE = /(\bi\.?p\.?v\.?|in plaats van|instead of|au lieu de|замість|was\s)/i;

const normaal = (s: string) => s.toLowerCase().normalize('NFC');

/** Wijst het onderwerp op een prijswijziging? extra = trefwoorden van de mens (criteria.trefwoorden). */
export function isPrijsOnderwerp(onderwerp: string, extra: readonly string[] = []): boolean {
  const o = normaal(onderwerp || '');
  if (!o) return false;
  return [...PRIJS_WOORDEN, ...extra.map(normaal).filter((w) => w.length >= 2)].some((w) => o.includes(w));
}

/** «mail.telenet.be» → «telenet»; «netflix.com» → «netflix». Alleen voor de naam van de leverancier, nooit voor beveiligingsbeslissingen. */
export function leverancierVan(domein: string): string {
  const delen = String(domein || '').toLowerCase().replace(/[^a-z0-9.-]/g, '').split('.').filter(Boolean);
  if (delen.length === 0) return '';
  if (delen.length === 1) return delen[0];
  const tweede = delen[delen.length - 2];
  return ['co', 'com', 'org', 'net', 'gov'].includes(tweede) && delen.length >= 3 ? delen[delen.length - 3] : tweede;
}

/** Afzenderdomein uit «Naam <iemand@sub.voorbeeld.be>» of «iemand@voorbeeld.be». */
export function domeinVanAfzender(van: string): string {
  const m = /@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/.exec(String(van || ''));
  return m ? m[1].toLowerCase() : '';
}

/** Het verschil in procent (afgerond op 0,1); 0 als oud ontbreekt of 0 is. */
export const verschilProcent = (oud: number | undefined, nieuw: number | undefined): number =>
  oud && nieuw && oud > 0 ? Math.round(((nieuw - oud) / oud) * 1000) / 10 : 0;

/**
 * De regel zelf. Twee bedragen in het onderwerp → oud en nieuw (in volgorde). Eén bedrag → nieuw, oud = vorigBedrag (laatst gezien
 * bij deze leverancier, in dezelfde munt). Zonder prijswoord of zonder bedrag: niet gewijzigd.
 */
/** Bedragen in de volgorde [oud, nieuw, …]: staat er «i.p.v.» / «instead of» / «au lieu de» / «замість» / «was», dan is het bedrag
 * erna het oude. Gebeurt lokaal op de server, ook met het begin van de e-mail; naar een motor gaan daarna alleen de bedragen. */
export function bedragenInVolgorde(tekst: string): Bedrag[] {
  const b = bedragenUit(tekst);
  if (b.length >= 2 && OMGEKEERD_RE.test(tekst)) return [b[1], b[0], ...b.slice(2)];
  return b;
}

/** pakket.bedragen staan al in de volgorde [oud, nieuw] (bedragenInVolgorde); zonder bedragen leest de functie het onderwerp. */
export function analyseerPrijs(pakket: Extract<AnalysePakket, { soort: 'prijs-mail' }>, extraWoorden: readonly string[] = []): Extract<AnalyseUitslag, { soort: 'prijs-mail' }> {
  const leverancier = leverancierVan(pakket.afzenderDomein);
  const bedragen = pakket.bedragen.length ? pakket.bedragen : bedragenInVolgorde(pakket.onderwerp);
  if (!isPrijsOnderwerp(pakket.onderwerp, extraWoorden) || bedragen.length === 0) return { soort: 'prijs-mail', gewijzigd: false, leverancier, zekerheid: 0 };
  if (bedragen.length >= 2 && bedragen[0].valuta === bedragen[1].valuta && bedragen[0].waarde !== bedragen[1].waarde) {
    // «€ 59,99 i.p.v. € 54,99» / «instead of» / «au lieu de» / «замість»: het bedrag NA zo'n woord is het oude; anders «van … naar …».
    const [oud, nieuw] = [bedragen[0], bedragen[1]];
    return { soort: 'prijs-mail', gewijzigd: true, leverancier, oud: oud.waarde, nieuw: nieuw.waarde, valuta: oud.valuta, zekerheid: 0.8 };
  }
  const nieuw = bedragen[0];
  const vorig = pakket.vorigBedrag && pakket.vorigBedrag.valuta === nieuw.valuta ? pakket.vorigBedrag.waarde : undefined;
  if (vorig != null && vorig === nieuw.waarde) return { soort: 'prijs-mail', gewijzigd: false, leverancier, oud: vorig, nieuw: nieuw.waarde, valuta: nieuw.valuta, zekerheid: 0.6 };
  return { soort: 'prijs-mail', gewijzigd: true, leverancier, ...(vorig != null ? { oud: vorig } : {}), nieuw: nieuw.waarde, valuta: nieuw.valuta, zekerheid: vorig != null ? 0.7 : 0.5 };
}
