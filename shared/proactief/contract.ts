// PROACTIEF-001 — API-CONTRACT van de Proactieve AI-assistent (ПАІ), stap A van etappe 2.
// Dit bestand is de enige afspraak tussen backend (stap B-achterkant) en frontend (stap B-voorkant). Geen van beide partijen wijzigt het
// zonder overleg; een wijziging gaat als aparte commit op de gemeenschappelijke tak en staat in docs/proactieve-assistent/СТАН.uk.md.
// Leesbare versie met voorbeelden: docs/proactieve-assistent/API-CONTRACT.uk.md.
//
// Afspraken die voor alle routes gelden (zoals de rest van /api/owner/…):
//   • methode POST, JSON in, JSON uit; sessie vereist (requireSession), status «approved»; user_id komt uit de sessie, NOOIT uit de body;
//   • alleen de persoonlijke ruimte (prive); technisch tabblad → PROACTIEF_RUIMTE_TECHNISCH;
//   • succes: { ok: true, …antwoord }; fout: { error: <code> } met de HTTP-status uit PROACTIEF_FOUTEN (zoals server/platform/antwoord.ts);
//   • hoofdvlag uit → PROACTIEF_VLAG_UIT (behalve overzicht, dat dan { vlagAan: false } geeft zodat de interface zich kan verbergen);
//   • wizard niet afgerond → PROACTIEF_INSTELLEN_NODIG voor alles behalve overzicht, instellen/opslaan, instellen/afronden,
//     toestemming/verlenen en toestemming/intrekken (de wizard moet die kunnen gebruiken) en alles-stoppen (stop werkt altijd);
//   • een recht dat een verse login-bevestiging vraagt (RECHT_INFO[recht].stapOp): zonder verse bevestiging → STEP_UP_STRONG_REQUIRED
//     (bestaande code; de interface toont de bestaande bevestigingsstap src/platform/stap-op.ts en stuurt de aanvraag opnieuw);
//   • elke wijziging komt in het journaal (app.proactief_journaal) en is te stoppen;
//   • tijden zijn ms sinds 1970 (UTC), datums «JJJJ-MM-DD» in Europe/Brussels.
//   • extra velden van de site-client (service, tabContext, sourceOrigin) zijn toegestaan en worden nooit geweigerd; tabContext
//     bepaalt samen met de server de ruimte, de andere twee gebruikt alleen de bestaande bevestigingsstap.
import type { AiAanbiederId } from '../ai-aanbieders';
import {
  PROACTIEF_ROUTE_VOORVOEGSEL,
  type BronSoort, type Instelling, type MotorStatus, type JournaalSoort, type MotorId, type MotorInfo, type ProactiefVlag, type Recht, type RegelCriteria,
  type RegelSoort, type Risico, type Termijn, type ToestemmingRij, type ToestemmingStand, type Tweetalig, type VoorstelSoort,
  type VoorstelStatus, type WizardStap, type PaiGegeven,
} from './model';

export { PROACTIEF_ROUTE_VOORVOEGSEL };
export type { ProactiefFoutCode } from './model';

// ---------------------------------------------------------------------------------------------- gedeelde vormen
export type ProactiefBron = {
  /** «mail:<id>», «agenda:<id>», «telegram» of «analyse». */
  id: string;
  soort: BronSoort;
  /** Wat de mens ziet, bv. het e-mailadres van de koppeling of «Telegram». Nooit een geheim. */
  label: string;
  /** Is de koppeling nu bruikbaar? (bv. Telegram met recht «meldingen» gekoppeld, Google-account niet verlopen) */
  bruikbaar: boolean;
  /** Eerlijke reden als niet bruikbaar; in beide talen. */
  reden?: Tweetalig;
};

export type ProactiefRegel = {
  id: string;
  soort: RegelSoort;
  aan: boolean;
  bronnen: string[];
  criteria: RegelCriteria;
  intervalMin: number;
  laatstOp: number | null;
  volgendeOp: number | null;
  gestoptOp: number | null;
  aangemaakt: number;
};

export type ProactiefToestemming = ToestemmingRij & {
  stand: ToestemmingStand;
  risico: Risico;
  /** «!» tonen? (RECHT_INFO[recht].uitroepteken) */
  uitroepteken: boolean;
  /** Tekst voor de mens: wat de assistent hiermee mag, uit welke bron, tot wanneer («zonder einde» bij altijd). */
  uitleg: Tweetalig;
};

export type JournaalRij = {
  /** = id van het record in het gedeelde journaal (app.audit). Records zijn alleen-toevoegen: er is geen wissen. */
  id: string;
  /** Waar het record over gaat: bij een voorstel de bevestiging (app.ai_bevestiging.id), anders null. Nodig voor journaal/terugdraaien. */
  proactiefId: string | null;
  regelId: string | null;
  soort: JournaalSoort;
  /** Beide talen, zonder inhoud van brieven. */
  samenvatting: Tweetalig;
  aantal: number;
  /** Verwijzing naar de melding in het meldingencentrum, als er een is. */
  gebeurtenisId: string | null;
  /** = bevestigingId van het voorstel (app.ai_bevestiging.id), als er een is. */
  voorstelId: string | null;
  op: number;
  /** Alleen bij soort «automatisch»: de toestemming (app.ai_grants.id) waaronder de assistent handelde. */
  toestemmingId: string | null;
  /** Kan de mens dit nog terugdraaien? (bv. een verplaatste afspraak wel, een verzonden brief niet) */
  terugdraaibaar: boolean;
};

export type VoorstelDetail = { label: Tweetalig; waarde: string };
export type Voorstel = {
  /** = bevestigingId: elk voorstel IS een verzoek in de gedeelde wachtrij app.ai_bevestiging (soort proactief.*). */
  id: string;
  bevestigingId: string;
  regelId: string;
  gebeurtenisId: string | null;
  soort: VoorstelSoort;
  titel: Tweetalig;
  samenvatting: Tweetalig;
  details: VoorstelDetail[];
  risico: Risico;
  status: VoorstelStatus;
  /** SHA-256 (hex) van het scherm; de client stuurt hem terug bij het besluit (zoals bij ai-bevestiging). Parameters zelf verlaten de server niet. */
  hash: string;
  aangemaakt: number;
  verlooptOp: number;
  besloten: { op: number; door: 'eigenaar' | 'toestemming'; toestemmingId?: string } | null;
};

export type BriefingBlokSoort = 'agenda' | 'post' | 'overlap' | 'voorstellen';
export type BriefingItem = { tijd: string | null; tekst: string; link?: string };
export type BriefingBlok = { soort: BriefingBlokSoort; titel: Tweetalig; items: BriefingItem[] };
export type TelegramUitkomst =
  | { status: 'niet-gevraagd' }
  | { status: 'verstuurd'; chats: number }
  | { status: 'uitgesteld'; reden: 'stille-uren'; tot: number }
  | { status: 'overgeslagen'; reden: 'geen-recht' | 'geen-chat' | 'vlag-uit' };
export type Briefing = { datum: string; gegenereerdOp: number; blokken: BriefingBlok[]; telegram: TelegramUitkomst };

export type RondeUitslag = { gecontroleerd: number; gevonden: number; voorstellen: number; fouten: number; motor: MotorId; duurMs: number };

// ---------------------------------------------------------------------------------------------- routes
export type OverzichtIn = Record<string, never>;
export type OverzichtUit = {
  vlagAan: boolean;
  /** Alle vlaggen die voor deze mens aan staan (voor de interface). */
  vlaggen: Partial<Record<ProactiefVlag, boolean>>;
  instelling: Instelling;
  /** Alle drie de motoren, altijd — ook als ze nog niet beschikbaar zijn. */
  motoren: MotorInfo[];
  /** Eerstvolgende wizardstap; null als de wizard klaar is. */
  wizardStap: WizardStap | null;
  bronnen: ProactiefBron[];
  regels: ProactiefRegel[];
  toestemmingen: ProactiefToestemming[];
  openVoorstellen: number;
};

export type InstellenOpslaanIn = {
  motor?: MotorId;
  externAanbieder?: AiAanbiederId | null;
  briefingTijd?: string | null;
  telegramTitels?: boolean;
};
export type InstellenOpslaanUit = { instelling: Instelling };

export type InstellenAfrondenIn = Record<string, never>;
export type InstellenAfrondenUit = { instelling: Instelling };

export type RegelOpslaanIn = {
  /** Aanwezig = bestaande regel wijzigen; weggelaten = nieuwe regel. */
  id?: string;
  soort: RegelSoort;
  aan: boolean;
  bronnen: string[];
  criteria?: RegelCriteria;
  intervalMin?: number;
};
export type RegelOpslaanUit = { regel: ProactiefRegel };

export type RegelStoppenIn = { id: string };
export type RegelStoppenUit = { regel: ProactiefRegel };

export type RegelNuIn = { id: string };
export type RegelNuUit = { uitslag: RondeUitslag };

export type AllesStoppenIn = Record<string, never>;
export type AllesStoppenUit = { regelsGestopt: number; toestemmingenIngetrokken: number; voorstellenAfgewezen: number };

export type JournaalIn = { regelId?: string; voor?: number; limiet?: number };
export type JournaalUit = { rijen: JournaalRij[]; volgendeVoor: number | null };

/** «Видалити дані асистента» (privacycentrum): wist de gegevens van ПАІ — regels, inzichten (kaarten in het meldingencentrum) en bewaarde
 *  samenvattingen (briefings). Journaalrecords blijven: het gedeelde journaal is alleen-toevoegen. Geen lijst = niets gewist (400). */
export type GegevensWissenIn = { wat: PaiGegeven[] };
export type GegevensWissenUit = { regels: number; inzichten: number; samenvattingen: number };

export type VoorstellenIn = { status?: VoorstelStatus };
export type VoorstellenUit = { voorstellen: Voorstel[] };

export type VoorstelBesluitIn = { id: string; keuze: 'goedkeuren' | 'afwijzen'; hash: string };
export type VoorstelBesluitUit = {
  voorstel: Voorstel;
  /** Altijd: het verzoek in app.ai_bevestiging waarop het besluit viel (zelfde wachtrij als «Підтвердження на сайті»). */
  bevestigingId: string;
};

export type ToestemmingVerlenenIn = { bron: string; recht: Recht; termijn: Termijn };
export type ToestemmingVerlenenUit = { toestemming: ProactiefToestemming };

export type ToestemmingIntrekkenIn = { id: string } | { bron: string };
export type ToestemmingIntrekkenUit = { ingetrokken: number };

export type MotorStatusIn = { opnieuw?: boolean };
export type MotorStatusUit = { statussen: MotorStatus[] };

/** Een automatische actie (journaal «automatisch», terugdraaibaar) ongedaan maken, bv. een verplaatste afspraak terugzetten. */
export type JournaalTerugdraaienIn = { id: string };
export type JournaalTerugdraaienUit = { teruggedraaid: boolean };

export type BriefingIn = { datum?: string };
export type BriefingUit = { briefing: Briefing };

/** Alle routes met hun in- en uitvoer; de frontend en de backend typen hun aanroepen hiermee. */
export type ProactiefRoutes = {
  overzicht: { in: OverzichtIn; uit: OverzichtUit };
  'instellen/opslaan': { in: InstellenOpslaanIn; uit: InstellenOpslaanUit };
  'instellen/afronden': { in: InstellenAfrondenIn; uit: InstellenAfrondenUit };
  'regel/opslaan': { in: RegelOpslaanIn; uit: RegelOpslaanUit };
  'regel/stoppen': { in: RegelStoppenIn; uit: RegelStoppenUit };
  'regel/nu': { in: RegelNuIn; uit: RegelNuUit };
  'alles-stoppen': { in: AllesStoppenIn; uit: AllesStoppenUit };
  journaal: { in: JournaalIn; uit: JournaalUit };
  'gegevens/wissen': { in: GegevensWissenIn; uit: GegevensWissenUit };
  voorstellen: { in: VoorstellenIn; uit: VoorstellenUit };
  'voorstel/besluit': { in: VoorstelBesluitIn; uit: VoorstelBesluitUit };
  'toestemming/verlenen': { in: ToestemmingVerlenenIn; uit: ToestemmingVerlenenUit };
  'toestemming/intrekken': { in: ToestemmingIntrekkenIn; uit: ToestemmingIntrekkenUit };
  briefing: { in: BriefingIn; uit: BriefingUit };
  'motor/status': { in: MotorStatusIn; uit: MotorStatusUit };
  'journaal/terugdraaien': { in: JournaalTerugdraaienIn; uit: JournaalTerugdraaienUit };
};
export type ProactiefRouteNaam = keyof ProactiefRoutes;

export const PROACTIEF_ROUTE_NAMEN: readonly ProactiefRouteNaam[] = [
  'overzicht', 'instellen/opslaan', 'instellen/afronden', 'regel/opslaan', 'regel/stoppen', 'regel/nu', 'alles-stoppen',
  'journaal', 'gegevens/wissen', 'voorstellen', 'voorstel/besluit', 'toestemming/verlenen', 'toestemming/intrekken', 'briefing',
  'motor/status', 'journaal/terugdraaien',
];
export const proactiefPad = (naam: ProactiefRouteNaam): string => PROACTIEF_ROUTE_VOORVOEGSEL + naam;
/** «POST /api/owner/proactief/…» zoals de routetabellen van de server het schrijven. */
export const proactiefRouteSleutel = (naam: ProactiefRouteNaam): string => 'POST ' + proactiefPad(naam);

/** Routes die ook werken als de wizard nog niet is afgerond (zie de kop van dit bestand). */
export const ROUTES_ZONDER_WIZARD: readonly ProactiefRouteNaam[] = [
  'overzicht', 'instellen/opslaan', 'instellen/afronden', 'toestemming/verlenen', 'toestemming/intrekken', 'alles-stoppen', 'motor/status',
];

