// PROACTIEF-002 (10.12.2026) — AANVULLING op het contract van de Proactieve AI-assistent (ПАІ), door de backend voorgesteld.
// Waarom een apart bestand: shared/proactief/{model,contract,teksten}.ts zijn de gedeelde afspraak en worden alleen door de
// coördinator gewijzigd (docs/proactieve-assistent/ЗАВДАННЯ-БЕКЕНД.uk.md). Dit bestand voegt toe wat de eigenaar op 10.12.2026
// (t526u) vroeg en wat in het contract nog ontbrak, zonder iets daar te veranderen:
//   1. de route «motor/status»: per motor een ECHTE gezondheidscontrole (Ollama: bereikbaar, model aanwezig; extern: sleutel,
//      toestemming), met een duidelijke volgende stap voor de mens;
//   2. de regelsoort «advertentie-mail» (Оголошення): meldingen van zoekertjes (Immoweb, 2dehands, AutoScout24, vacaturesites …)
//      herkennen aan afzender en onderwerp, plus de eigen criteria van de mens.
// Het staat bewust in backend/proactief/ (niet in shared/proactief/): de coördinator neemt het via een eigen commit op de
// ouderbranch over in contract.ts/model.ts; daarna verwijst dit bestand alleen nog daarheen.
// Zuiver: geen Node, geen DOM.
import type { AiAanbiederId } from '../../shared/ai-aanbieders';
import type { MotorBeschikbaarheid, MotorId, RegelSoort, Tweetalig } from '../../shared/proactief/model';

// ---------------------------------------------------------------------------------------------- regelsoort «advertentie-mail»
export const REGEL_ADVERTENTIE = 'advertentie-mail' as const;
export const REGEL_SOORTEN_UITGEBREID = ['prijs-mail', 'agenda-overlap', 'ochtend-briefing', REGEL_ADVERTENTIE] as const;
export type RegelSoortUitgebreid = (typeof REGEL_SOORTEN_UITGEBREID)[number];
export const isRegelSoortUitgebreid = (v: unknown): v is RegelSoortUitgebreid =>
  typeof v === 'string' && (REGEL_SOORTEN_UITGEBREID as readonly string[]).includes(v);
export const isBasisRegelSoort = (v: RegelSoortUitgebreid): v is RegelSoort => v !== REGEL_ADVERTENTIE;

/** Criteria van de mens voor zoekertjes; alles optioneel. De server vult niets «slim» in. */
export type AdvertentieCriteria = {
  /** Woorden die in het onderwerp moeten staan (minstens één), bv. «Gent», «appartement», «Golf». */
  trefwoorden?: string[];
  /** Woorden die een melding uitsluiten, bv. «verkocht», «huur». */
  uitsluiten?: string[];
  /** Hoogste prijs (in de munt van de melding); null/weg = geen grens. */
  maxPrijs?: number;
  minPrijs?: number;
  /** Alleen deze platformen (ids uit ADVERTENTIE_PLATFORMEN); leeg = alle bekende. */
  platformen?: string[];
};
export const MAX_ADVERTENTIE_WOORDEN = 20;

/** Bekende platformen met zoekertjes en vacatures (België/Nederland eerst). Herkenning op het domein van de afzender. */
export const ADVERTENTIE_PLATFORMEN: readonly { id: string; naam: string; domeinen: readonly string[]; soort: 'woning' | 'auto' | 'zoekertje' | 'vacature' }[] = [
  { id: 'immoweb', naam: 'Immoweb', domeinen: ['immoweb.be'], soort: 'woning' },
  { id: 'zimmo', naam: 'Zimmo', domeinen: ['zimmo.be'], soort: 'woning' },
  { id: 'immovlan', naam: 'Immovlan', domeinen: ['immovlan.be'], soort: 'woning' },
  { id: 'funda', naam: 'Funda', domeinen: ['funda.nl'], soort: 'woning' },
  { id: 'pararius', naam: 'Pararius', domeinen: ['pararius.nl', 'pararius.com'], soort: 'woning' },
  { id: '2dehands', naam: '2dehands', domeinen: ['2dehands.be', '2ememain.be'], soort: 'zoekertje' },
  { id: 'marktplaats', naam: 'Marktplaats', domeinen: ['marktplaats.nl'], soort: 'zoekertje' },
  { id: 'autoscout24', naam: 'AutoScout24', domeinen: ['autoscout24.be', 'autoscout24.nl', 'autoscout24.com', 'autoscout24.de'], soort: 'auto' },
  { id: 'gocar', naam: 'Gocar', domeinen: ['gocar.be'], soort: 'auto' },
  { id: 'vdab', naam: 'VDAB', domeinen: ['vdab.be'], soort: 'vacature' },
  { id: 'indeed', naam: 'Indeed', domeinen: ['indeed.com', 'indeed.be', 'indeed.nl'], soort: 'vacature' },
  { id: 'stepstone', naam: 'StepStone', domeinen: ['stepstone.be', 'stepstone.nl', 'stepstone.de'], soort: 'vacature' },
  { id: 'jobat', naam: 'Jobat', domeinen: ['jobat.be'], soort: 'vacature' },
  { id: 'linkedin', naam: 'LinkedIn', domeinen: ['linkedin.com'], soort: 'vacature' },
];

export const ADVERTENTIE_NAAM: Tweetalig = ['Нові оголошення', 'Nieuwe zoekertjes'];
export const ADVERTENTIE_UITLEG: Tweetalig = [
  'За заголовками листів-сповіщень від сайтів оголошень (Immoweb, 2dehands, AutoScout24, сайти вакансій) помічає нові оголошення, що відповідають вашим словам і межам ціни.',
  'Herkent aan de koppen van meldingsmails van zoekertjessites (Immoweb, 2dehands, AutoScout24, vacaturesites) nieuwe zoekertjes die passen bij uw woorden en prijsgrenzen.',
];

// ---------------------------------------------------------------------------------------------- route «motor/status»
export const MOTOR_STATUS_ROUTE = 'motor/status' as const;

/**
 * klaar = te gebruiken; niet-ingericht = nog niet ingesteld (geen Ollama-motor op de site, geen eigen sleutel);
 * onbereikbaar = ingesteld, maar de server antwoordt niet; model-ontbreekt = Ollama antwoordt, maar het gekozen model staat er niet op;
 * geen-toestemming = extern: sleutel er, maar de mens gaf (nog) geen toestemming «analyse.extern»; uitgeschakeld = de beheerder zette de motor uit.
 */
export const MOTOR_STATUS_CODES = ['klaar', 'niet-ingericht', 'onbereikbaar', 'model-ontbreekt', 'geen-toestemming', 'uitgeschakeld'] as const;
export type MotorStatusCode = (typeof MOTOR_STATUS_CODES)[number];

export type MotorStatus = {
  id: MotorId;
  /** Zelfde waarde als overzicht.motoren[].beschikbaarheid (afgeleid van status). */
  beschikbaarheid: MotorBeschikbaarheid;
  status: MotorStatusCode;
  uitleg: Tweetalig;
  /** Wat de mens nu kan doen; null als alles klaar is. link = pad op de site (nooit een externe url). */
  actie: { tekst: Tweetalig; link: string } | null;
  /** Wat de mens mag zien: naam van de server (geen poort/pad), model, aanbieder. Nooit een sleutel. */
  details: { host?: string; model?: string; aanbieder?: AiAanbiederId };
  gecontroleerdOp: number;
};
export type MotorStatusIn = { motor?: MotorId };
export type MotorStatusUit = { motoren: MotorStatus[] };

/** Een status «klaar» is beschikbaar; extern zonder toestemming is ook beschikbaar (kiezen mag, afronden vraagt toestemming). */
export function beschikbaarheidVan(id: MotorId, status: MotorStatusCode): MotorBeschikbaarheid {
  if (status === 'klaar') return 'beschikbaar';
  if (id === 'extern' && status === 'geen-toestemming') return 'beschikbaar';
  return 'niet-ingericht';
}

export const MOTOR_STATUS_TEKST: Record<MotorStatusCode, Tweetalig> = {
  klaar: ['Працює: перевірено щойно.', 'Werkt: zojuist gecontroleerd.'],
  'niet-ingericht': ['Ще не налаштовано.', 'Nog niet ingesteld.'],
  onbereikbaar: ['Налаштовано, але сервер зараз не відповідає.', 'Ingesteld, maar de server antwoordt nu niet.'],
  'model-ontbreekt': ['Сервер Ollama відповідає, але вибраної моделі на ньому немає.', 'De Ollama-server antwoordt, maar het gekozen model staat er niet op.'],
  'geen-toestemming': ['Ключ є, але ви ще не дали згоди передавати дані цьому постачальнику.', 'Er is een sleutel, maar u gaf nog geen toestemming om gegevens naar deze aanbieder te sturen.'],
  uitgeschakeld: ['Власник сайту вимкнув цей рушій.', 'De eigenaar van de site heeft deze motor uitgezet.'],
};
