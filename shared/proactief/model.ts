// PROACTIEF-001 (10.12.2026) — het ENE model van de Proactieve AI-assistent (ПАІ), stap A van etappe 2.
// Zuivere types en functies: geen React, geen DOM, geen Node — dezelfde code in de browser, op de server en in de tests.
// Ontwerp: docs/proactieve-assistent/ADR-001.uk.md (en de correctie van de eigenaar t525u). Aanvragen en antwoorden: ./contract.ts.
//
// WAT DE EIGENAAR HEEFT BESLOTEN (en wat dit bestand daarom NIET doet)
//   • Geen verborgen plafond: «Altijd» = echt zonder einde (verloopt = null). De termijn is de KEUZE van de mens
//     (uit / 1 dag / 7 dagen / 30 dagen / altijd), bij de eerste inrichting en later te wijzigen. Er staat hier geen systeemconstante
//     die een termijn begrenst.
//   • Geen standaardkeuze voor termijn of analysemotor: motor = null en ingesteldOp = null tot de mens de wizard heeft afgerond;
//     zolang is de assistent UIT (zie assistentActief).
//   • Alle drie de motoren (regels, ollama, extern) bestaan in het contract; of een motor nu bruikbaar is, zegt de server eerlijk
//     in MotorBeschikbaarheid. De mens kiest nooit een motor die de server niet beschikbaar noemt.
//   • Gevolgen die verder gaan dan lezen (actie naar buiten, Telegram, externe AI) vragen een verse bevestiging van de login (step-up),
//     een «!» met uitleg in gewone woorden en blijven altijd te stoppen.
import type { AiAanbiederId } from '../ai-aanbieders';
import type { Tweetalig } from '../agenda-model';

export type Taal = 'uk' | 'nl';
export type { Tweetalig };

/** Kanaal in het bestaande meldingen-ecosysteem (app.melding_ecosysteem_gebeurtenissen.kanaal). Geen eigen tabel voor inzichten. */
export const PROACTIEF_KANAAL = 'proactief' as const;
export const PROACTIEF_ROUTE_VOORVOEGSEL = '/api/owner/proactief/' as const;
/** Alleen de persoonlijke ruimte; de technische ruimte is voor ПАІ gesloten. */
export const PROACTIEF_RUIMTE = 'prive' as const;

// ---------------------------------------------------------------------------------------------- vlaggen
export const PROACTIEF_VLAG = 'proactief-v1' as const;
export const PROACTIEF_VLAG_PRIJS_MAIL = 'proactief-prijs-mail-v1' as const;
export const PROACTIEF_VLAG_AGENDA_OVERLAP = 'proactief-agenda-overlap-v1' as const;
export const PROACTIEF_VLAG_BRIEFING = 'proactief-briefing-v1' as const;
export const PROACTIEF_VLAG_BRIEFING_TELEGRAM = 'proactief-briefing-telegram-v1' as const;
export const PROACTIEF_VLAGGEN = [
  PROACTIEF_VLAG, PROACTIEF_VLAG_PRIJS_MAIL, PROACTIEF_VLAG_AGENDA_OVERLAP, PROACTIEF_VLAG_BRIEFING, PROACTIEF_VLAG_BRIEFING_TELEGRAM,
] as const;
export type ProactiefVlag = (typeof PROACTIEF_VLAGGEN)[number];

// ---------------------------------------------------------------------------------------------- regels
export const REGEL_SOORTEN = ['prijs-mail', 'agenda-overlap', 'ochtend-briefing', 'advertenties'] as const;
export type RegelSoort = (typeof REGEL_SOORTEN)[number];

/** Welke vlag een regelsoort nodig heeft (naast PROACTIEF_VLAG). */
export const VLAG_VAN_REGEL: Record<RegelSoort, ProactiefVlag> = {
  'prijs-mail': PROACTIEF_VLAG_PRIJS_MAIL,
  'agenda-overlap': PROACTIEF_VLAG_AGENDA_OVERLAP,
  'ochtend-briefing': PROACTIEF_VLAG_BRIEFING,
  /** PROACTIEF-002: «Оголошення» leest, net als de prijsregel, alleen koppen van post; tot er een eigen vlag is, valt hij onder die vlag. */
  advertenties: PROACTIEF_VLAG_PRIJS_MAIL,
};

/** PROACTIEF-002/003: regel «Оголошення» (meldingsmails van advertentiesites in de eigen postbus). */
export const ADVERTENTIE_SOORT = 'advertenties' as const;
export type AdvertentieCriteria = { sites: string[]; prijsMin?: number; prijsMax?: number; plaats?: string; straalKm?: number; trefwoorden?: string[] };
/** Voorstellen in het formulier; de mens kan elke andere site (domein) toevoegen. */
export const ADVERTENTIE_SITES: readonly string[] = ['2dehands.be', 'immoweb.be', 'marktplaats.nl', 'olx.ua', 'autoscout24.be', 'facebook.com'];
export const MAX_ADVERTENTIE_SITES = 20;
export const SITE_RE = /^(?=.{3,80}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
export const MAX_STRAAL_KM = 200;

export const MIN_INTERVAL_MIN = 15;
export const MAX_INTERVAL_MIN = 1440;
export const MAX_BRONNEN_PER_REGEL = 10;
export const MAX_TREFWOORDEN = 20;
export const MAX_INSTRUCTIE = 500;

/** Aanvullende criteria per regel; alles optioneel, de server vult niets «slim» in. */
export type RegelCriteria = {
  /** prijs-mail: pas melden als het verschil minstens zoveel procent is (0 = elke wijziging). */
  minVerschilProcent?: number;
  /** agenda-overlap: zoveel dagen vooruit kijken (1..30). */
  vensterDagen?: number;
  /** prijs-mail: extra trefwoorden in het onderwerp (uk/nl/en). */
  trefwoorden?: string[];
  /** advertenties: sites waarvan de meldingsmails komen (domeinen, bv. «2dehands.be»); minstens één als de regel aan staat. */
  sites?: string[];
  /** advertenties: prijsgrenzen in de munt van de melding; weg = geen grens. */
  prijsMin?: number;
  prijsMax?: number;
  /** advertenties: plaats of postcode die in de melding moet staan. */
  plaats?: string;
  /** advertenties: straal rond de plaats (km), 1..200; zie ADVERTENTIE_STRAAL_UITLEG voor wat de server daarmee doet. */
  straalKm?: number;
  /** Korte toelichting van de mens; wordt NOOIT als opdracht uitgevoerd, alleen als context getoond en aan de motor meegegeven als gegevens. */
  instructie?: string;
};

// ---------------------------------------------------------------------------------------------- termijnen en rechten
/** Keuze van de mens voor één toestemming. «uit» = geen toestemming. «altijd» = zonder einde. */
export const TERMIJN_KEUZES = ['uit', '1d', '7d', '30d', 'altijd'] as const;
export type TermijnKeuze = (typeof TERMIJN_KEUZES)[number];
/** Een toestemming die bestaat heeft een van deze termijnen. */
export const TERMIJNEN = ['1d', '7d', '30d', 'altijd'] as const;
export type Termijn = (typeof TERMIJNEN)[number];

const DAG_MS = 24 * 3600_000;
export const TERMIJN_DAGEN: Readonly<Record<Exclude<Termijn, 'altijd'>, number>> = { '1d': 1, '7d': 7, '30d': 30 };

export const isTermijn = (v: unknown): v is Termijn => typeof v === 'string' && (TERMIJNEN as readonly string[]).includes(v);
export const isTermijnKeuze = (v: unknown): v is TermijnKeuze => typeof v === 'string' && (TERMIJN_KEUZES as readonly string[]).includes(v);

/** Einde van een toestemming in ms sinds 1970; null = zonder einde («altijd»). Er is geen bovengrens die de server hier verzint. */
export function verlooptOpVan(termijn: Termijn, nu: number): number | null {
  return termijn === 'altijd' ? null : nu + TERMIJN_DAGEN[termijn] * DAG_MS;
}

export const RECHTEN = [
  'lezen.koppen', 'lezen.inhoud', 'concept.mail', 'mail.verzenden', 'agenda.verplaatsen', 'kanaal.telegram', 'analyse.extern',
] as const;
export type Recht = (typeof RECHTEN)[number];
export const isRecht = (v: unknown): v is Recht => typeof v === 'string' && (RECHTEN as readonly string[]).includes(v);

export const RISICOS = ['laag', 'midden', 'hoog'] as const;
export type Risico = (typeof RISICOS)[number];

/** lezen = alleen kijken; actie = zonder te vragen uitvoeren; kanaal = naar een andere dienst sturen; analyse = gegevens naar een motor buiten de server. */
export type RechtSoort = 'lezen' | 'actie' | 'kanaal' | 'analyse';
export type RechtInfo = { soort: RechtSoort; risico: Risico; stapOp: boolean; uitroepteken: boolean; bronSoort: BronSoort };

export const BRON_SOORTEN = ['mail', 'agenda', 'telegram', 'analyse'] as const;
export type BronSoort = (typeof BRON_SOORTEN)[number];

/** Zie ADR-001 §5.1. Alles behalve «lezen.koppen» vraagt bij het geven een verse login-bevestiging en toont een «!». */
export const RECHT_INFO: Readonly<Record<Recht, RechtInfo>> = {
  'lezen.koppen': { soort: 'lezen', risico: 'laag', stapOp: false, uitroepteken: false, bronSoort: 'mail' },
  'lezen.inhoud': { soort: 'lezen', risico: 'midden', stapOp: true, uitroepteken: true, bronSoort: 'mail' },
  'concept.mail': { soort: 'actie', risico: 'midden', stapOp: true, uitroepteken: true, bronSoort: 'mail' },
  'mail.verzenden': { soort: 'actie', risico: 'hoog', stapOp: true, uitroepteken: true, bronSoort: 'mail' },
  'agenda.verplaatsen': { soort: 'actie', risico: 'hoog', stapOp: true, uitroepteken: true, bronSoort: 'agenda' },
  'kanaal.telegram': { soort: 'kanaal', risico: 'midden', stapOp: true, uitroepteken: true, bronSoort: 'telegram' },
  'analyse.extern': { soort: 'analyse', risico: 'hoog', stapOp: true, uitroepteken: true, bronSoort: 'analyse' },
};

/** Bron-id: «mail:<id>», «agenda:<id>», «telegram» of «analyse». */
export const BRON_RE = /^(mail|agenda):[A-Za-z0-9_.:@-]{1,120}$|^telegram$|^analyse$/;
export const bronSoortVan = (bron: string): BronSoort | null => {
  const kop = bron.split(':', 1)[0];
  return (BRON_SOORTEN as readonly string[]).includes(kop) ? (kop as BronSoort) : null;
};
/** Past dit recht bij deze bron? (concept.mail hoort bij mail:…, agenda.verplaatsen bij agenda:…, enz.) */
export const rechtPastBijBron = (recht: Recht, bron: string): boolean => BRON_RE.test(bron) && bronSoortVan(bron) === RECHT_INFO[recht].bronSoort;

/** Toestemming zoals het contract haar toont. */
export type ToestemmingStand = 'uit' | 'aan' | 'altijd' | 'verlopen';
export type ToestemmingRij = {
  id: string; bron: string; recht: Recht; termijn: Termijn;
  verleendOp: number;
  /** null = zonder einde. */
  verlooptOp: number | null;
  ingetrokkenOp: number | null;
  /** Tijdstip van de verse login-bevestiging waarmee dit recht is gegeven (null als het recht er geen vraagt). */
  stapOpAt: number | null;
};

export function toestemmingStand(t: Pick<ToestemmingRij, 'verlooptOp' | 'ingetrokkenOp' | 'termijn'> | null | undefined, nu: number): ToestemmingStand {
  if (!t || t.ingetrokkenOp != null) return 'uit';
  if (t.verlooptOp == null) return t.termijn === 'altijd' ? 'altijd' : 'uit';
  return t.verlooptOp > nu ? 'aan' : 'verlopen';
}
export const toestemmingActief = (t: Parameters<typeof toestemmingStand>[0], nu: number): boolean => {
  const s = toestemmingStand(t, nu);
  return s === 'aan' || s === 'altijd';
};
export const rechtVraagtStapOp = (recht: Recht, _termijn?: Termijn): boolean => RECHT_INFO[recht].stapOp;
export const rechtToontUitroepteken = (recht: Recht): boolean => RECHT_INFO[recht].uitroepteken;

// ---------------------------------------------------------------------------------------------- analysemotoren
export const MOTOREN = ['regels', 'ollama', 'extern'] as const;
export type MotorId = (typeof MOTOREN)[number];
export const isMotorId = (v: unknown): v is MotorId => typeof v === 'string' && (MOTOREN as readonly string[]).includes(v);

/** beschikbaar = nu te kiezen; niet-ingericht = de eigenaar van de site heeft de motor nog niet ingesteld; binnenkort = nog niet gebouwd. */
export const MOTOR_BESCHIKBAARHEDEN = ['beschikbaar', 'niet-ingericht', 'binnenkort'] as const;
export type MotorBeschikbaarheid = (typeof MOTOR_BESCHIKBAARHEDEN)[number];

/** Het minimale «analysepakket»: nooit de tekst van de brief, nooit geheimen (zonderGeheimen). */
export type AnalysePakket =
  | { soort: 'prijs-mail'; onderwerp: string; afzenderDomein: string; datum: number; bedragen: { waarde: number; valuta: string }[]; vorigBedrag?: { waarde: number; valuta: string } }
  | { soort: 'agenda-overlap'; gebeurtenissen: { id: string; start: number; einde: number; titel?: string }[] };
export type AnalyseUitslag =
  | { soort: 'prijs-mail'; gewijzigd: boolean; leverancier: string; oud?: number; nieuw?: number; valuta?: string; zekerheid: number }
  | { soort: 'agenda-overlap'; overlappen: { a: string; b: string; minuten: number }[] };

/** Steekplek voor motoren. Eén implementatie in stap B (regels); ollama en extern komen als aparte implementaties zonder de rest te wijzigen. */
export interface AnalyseMotor {
  readonly id: MotorId;
  analyseer(pakket: AnalysePakket): Promise<AnalyseUitslag>;
}

export type MotorInfo = {
  id: MotorId;
  naam: Tweetalig;
  beschrijving: Tweetalig;
  /** Gewone woorden: welke gegevens gaan waarheen. */
  dataWaarheen: Tweetalig;
  beschikbaarheid: MotorBeschikbaarheid;
  /** extern: de mens moet eerst een expliciete toestemming geven (recht analyse.extern). */
  vraagtToestemming: boolean;
};

// ---------------------------------------------------------------------------------------------- motorstatus (route «motor/status»)
/** Echte toestand van een analysemotor, net gemeten door de server (geen «скоро»):
 *  werkt = antwoordt en is klaar; model-ontbreekt = Ollama antwoordt, het model staat er niet op; niet-ingericht = nog niet gekoppeld
 *  of uitgezet; geen-verbinding = de server bereikt de motor niet; geen-sleutel = geen eigen sleutel voor de externe aanbieder. */
export const MOTOR_STATUS_CODES = ['werkt', 'model-ontbreekt', 'niet-ingericht', 'geen-verbinding', 'geen-sleutel'] as const;
export type MotorStatusCode = (typeof MOTOR_STATUS_CODES)[number];
export type MotorStatus = {
  motor: MotorId;
  code: MotorStatusCode;
  /** Korte uitleg van de server (bv. welk model ontbreekt, of dat de toestemming nog nodig is). Nooit een geheim. */
  detail?: Tweetalig;
  /** Volledig adres van het bestaande scherm waar de mens dit regelt («Налаштувати»); null = niets te regelen. */
  instellenPad: string | null;
  gecontroleerdOp: number;
};
export const motorStatusBruikbaar = (s: MotorStatus | undefined): boolean => s?.code === 'werkt';

// ---------------------------------------------------------------------------------------------- lokale motoren op de eigen pc (ПАІ-БРАУЗЕР)
/** Twee motoren die op de EIGEN pc rekenen, alleen in de privéruimte: Ollama via de pc-agent (llm.chat, recht llm.run) en de
 *  ingebouwde AI van Chrome via de extensie (browser.lokale_ai). Bewust NIET in MOTOREN: de achterkant (proactief/motoren.ts) loopt
 *  exhaustief over MOTOREN; dit is het afgesproken koppelpunt — na het samenvoegen voegt motorMetingen deze twee toe met
 *  lokaleMotorStatus() hieronder, zonder dat de drie bestaande motoren veranderen. Stand komt uit app.agents.capabilities
 *  (llm van de pc-agent, lokaleAi van de extensie): shared/pc-koppelen.ts pcModelStand, shared/lokale-ai-model.ts chromeModelStand. */
export const LOKALE_MOTOREN = ['pc-ollama', 'chrome'] as const;
export type LokaleMotorId = (typeof LOKALE_MOTOREN)[number];
export const isLokaleMotorId = (v: unknown): v is LokaleMotorId => typeof v === 'string' && (LOKALE_MOTOREN as readonly string[]).includes(v);
export type LokaleVoorwaarde = { id: string; vervuld: boolean; uk: string; nl: string; actie?: { pad?: string; opdracht?: string; uk: string; nl: string } };
export type LokaleMotorStatus = Omit<MotorStatus, 'motor'> & { motor: LokaleMotorId; ruimte: 'prive'; voorwaarden: LokaleVoorwaarde[] };

/** Zuiver: stand (uit pcModelStand / chromeModelStand) → contractvorm. instellenPad = de eerste open voorwaarde met een plek op de site. */
export function lokaleMotorStatus(
  motor: LokaleMotorId,
  stand: { code: MotorStatusCode; voorwaarden: readonly LokaleVoorwaarde[] },
  mcpBasis: string,
  nu: number,
): LokaleMotorStatus {
  const open = stand.voorwaarden.filter((v) => !v.vervuld);
  const eerste = open.find((v) => v.actie?.pad);
  const detail: Tweetalig | undefined = open.length
    ? [open.map((v) => v.uk).join(' '), open.map((v) => v.nl).join(' ')]
    : motor === 'chrome'
      ? ['Модель Chrome на вашому ПК готова; текст не залишає ПК.', 'Het Chrome-model op uw pc is klaar; de tekst verlaat de pc niet.']
      : ['Модель Ollama на вашому ПК готова; текст не залишає ПК.', 'Het Ollama-model op uw pc is klaar; de tekst verlaat de pc niet.'];
  return {
    motor, ruimte: 'prive', code: stand.code, detail,
    instellenPad: stand.code === 'werkt' ? null : mcpBasis.replace(/\/+$/, '') + '/agents' + (eerste?.actie?.pad ?? '#apparaten'),
    gecontroleerdOp: nu, voorwaarden: [...stand.voorwaarden],
  };
}

// ---------------------------------------------------------------------------------------------- instellingen en wizard
export const WIZARD_STAPPEN = ['welkom', 'motor', 'bronnen', 'acties', 'briefing', 'samenvatting'] as const;
export type WizardStap = (typeof WIZARD_STAPPEN)[number];

export const BRIEFING_TIJD_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export type Instelling = {
  /** null = wizard niet afgerond: de assistent doet niets. */
  ingesteldOp: number | null;
  /** null = nog niet gekozen; er is GEEN standaard. */
  motor: MotorId | null;
  externAanbieder: AiAanbiederId | null;
  /** «HH:MM» Europe/Brussels; null = nog niet gekozen. */
  briefingTijd: string | null;
  /** Telegram toont standaard alleen aantallen en tijden; titels pas als de mens dat aanzet. */
  telegramTitels: boolean;
  bijgewerkt: number;
};
export const LEGE_INSTELLING: Readonly<Instelling> = Object.freeze({
  ingesteldOp: null, motor: null, externAanbieder: null, briefingTijd: null, telegramTitels: false, bijgewerkt: 0,
});

export const assistentIngesteld = (i: Pick<Instelling, 'ingesteldOp'>): boolean => i.ingesteldOp != null;

/**
 * Wat blokkeert «Afronden»? null = niets. Pure regel; de server past hem toe bij instellen/afronden, de wizard toont de uitleg.
 * toestemmingen = alle toestemmingen van deze mens; beschikbaarheid = wat de server nu van de motoren zegt.
 */
export function afrondenBlokkade(
  i: Pick<Instelling, 'motor' | 'externAanbieder'>,
  toestemmingen: ReadonlyArray<Pick<ToestemmingRij, 'recht' | 'verlooptOp' | 'ingetrokkenOp' | 'termijn'>>,
  beschikbaarheid: Readonly<Record<MotorId, MotorBeschikbaarheid>>,
  nu: number,
): ProactiefFoutCode | null {
  if (!i.motor) return 'PROACTIEF_MOTOR_NIET_GEKOZEN';
  if (beschikbaarheid[i.motor] !== 'beschikbaar') return 'PROACTIEF_MOTOR_NIET_BESCHIKBAAR';
  if (i.motor === 'extern') {
    if (!i.externAanbieder) return 'PROACTIEF_AANBIEDER_NODIG';
    if (!toestemmingen.some((t) => t.recht === 'analyse.extern' && toestemmingActief(t, nu))) return 'PROACTIEF_EXTERN_ZONDER_TOESTEMMING';
  }
  return null;
}

/** Heeft de assistent het recht om voor deze mens te werken? Wizard klaar én hoofdvlag aan; anders doet de ronde niets. */
export const assistentActief = (hoofdvlagAan: boolean, i: Pick<Instelling, 'ingesteldOp' | 'motor'>): boolean =>
  hoofdvlagAan && i.ingesteldOp != null && i.motor != null;

// ---------------------------------------------------------------------------------------------- journaal, voorstellen
export const JOURNAAL_SOORTEN = ['controle', 'vondst', 'voorstel', 'besluit', 'automatisch', 'telegram', 'instelling', 'fout', 'stop'] as const;
export type JournaalSoort = (typeof JOURNAAL_SOORTEN)[number];
export const JOURNAAL_BEWAAR_DAGEN = 30;

/** «wacht-op-eigenaar» = «Чекає власника». */
export const VOORSTEL_STATUSSEN = ['wacht-op-eigenaar', 'goedgekeurd', 'bezig', 'uitgevoerd', 'mislukt', 'afgewezen', 'verlopen'] as const;
export type VoorstelStatus = (typeof VOORSTEL_STATUSSEN)[number];
export const isVoorstelStatus = (v: unknown): v is VoorstelStatus => typeof v === 'string' && (VOORSTEL_STATUSSEN as readonly string[]).includes(v);
/** Na deze standen verandert er niets meer. */
export const voorstelIsAfgerond = (s: VoorstelStatus): boolean => s === 'uitgevoerd' || s === 'mislukt' || s === 'afgewezen' || s === 'verlopen';
/** Een voorstel wacht hooguit zo lang op de eigenaar (dagen). De bevestiging zelf loopt via het bestaande ai-bevestiging (31 min). */
export const VOORSTEL_WACHT_DAGEN = 7;

export const VOORSTEL_SOORTEN = ['mail.concept', 'mail.verzenden', 'agenda.verplaatsen'] as const;
export type VoorstelSoort = (typeof VOORSTEL_SOORTEN)[number];
/** Welk recht bij een voorstelsoort hoort: met dat recht (actief) voert de assistent zelf uit, zonder het recht wacht het voorstel op de eigenaar. */
export const RECHT_VAN_VOORSTEL: Readonly<Record<VoorstelSoort, Recht>> = {
  'mail.concept': 'concept.mail', 'mail.verzenden': 'mail.verzenden', 'agenda.verplaatsen': 'agenda.verplaatsen',
};
export const RISICO_VAN_VOORSTEL: Readonly<Record<VoorstelSoort, Risico>> = {
  'mail.concept': 'midden', 'mail.verzenden': 'hoog', 'agenda.verplaatsen': 'hoog',
};

/** Sleutel voor het ontdubbelen van een inzicht in app.melding_ecosysteem_gebeurtenissen.externe_sleutel (max. 180 tekens). */
export function inzichtSleutel(soort: RegelSoort, bronHash: string): string {
  return ('proactief:' + soort + ':' + bronHash).slice(0, 180);
}
export const briefingSleutel = (datum: string): string => 'proactief:briefing:' + datum;
export const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------------------------- foutcodes
export const PROACTIEF_FOUTEN = {
  PROACTIEF_VLAG_UIT: 403,
  PROACTIEF_RUIMTE_TECHNISCH: 403,
  PROACTIEF_INSTELLEN_NODIG: 409,
  PROACTIEF_MOTOR_NIET_GEKOZEN: 409,
  PROACTIEF_MOTOR_NIET_BESCHIKBAAR: 409,
  PROACTIEF_AANBIEDER_NODIG: 400,
  PROACTIEF_EXTERN_ZONDER_TOESTEMMING: 409,
  PROACTIEF_REGEL_ONBEKEND: 404,
  PROACTIEF_REGEL_ONGELDIG: 400,
  PROACTIEF_BRON_ONBEKEND: 404,
  PROACTIEF_TOESTEMMING_ONTBREEKT: 409,
  PROACTIEF_TOESTEMMING_ONGELDIG: 400,
  PROACTIEF_TERMIJN_ONGELDIG: 400,
  PROACTIEF_VOORSTEL_ONBEKEND: 404,
  PROACTIEF_VOORSTEL_AL_BESLOTEN: 409,
  PROACTIEF_VOORSTEL_VERLOPEN: 410,
  PROACTIEF_HASH_KLOPT_NIET: 409,
  PROACTIEF_TE_VEEL_VERZOEKEN: 429,
  PROACTIEF_INVOER_ONGELDIG: 400,
  /** Bestaande codes van de site, hier alleen genoemd zodat de wizard ze kent. */
  STEP_UP_STRONG_REQUIRED: 403,
  OWNER_SESSION_REQUIRED: 401,
} as const;
export type ProactiefFoutCode = keyof typeof PROACTIEF_FOUTEN;
export const isProactiefFoutCode = (v: unknown): v is ProactiefFoutCode => typeof v === 'string' && Object.prototype.hasOwnProperty.call(PROACTIEF_FOUTEN, v);
