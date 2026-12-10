// PROACTIEF-003 (10.12.2026) — getypeerde client van de Proactieve AI-assistent (ПАІ) bovenop api uit src/platform/client.ts.
// Eén ingang: proactiefAanroep(naam, invoer) → { ok: true, …antwoord } of { ok: false, code }. Nooit een stille fout.
// • Elk verzoek draagt service/tabContext/sourceOrigin zoals de andere /api/owner/…-routes; daardoor opent client.ts bij
//   403 STEP_UP_STRONG_REQUIRED zelf het bestaande venster «Підтвердіть доступ» (src/platform/bevestig-toegang.tsx) en herhaalt
//   het verzoek één keer. Weigert de mens, dan komt de code hier terug en toont het scherm FOUT_TEKST.
// • In de ontwikkeling (import.meta.env.DEV) en in tests kan de macket (proactief-mock.ts) het werk doen; in de productiebouw valt
//   die tak weg (Vite vervangt import.meta.env.DEV door false).
// • Hier staan ook de zuivere regels van de schermen (strijk → verzoek, «!», wizardstappen, foutteksten) zodat de tests ze los nagaan.
import {
  proactiefPad, type OverzichtUit, type ProactiefRoutes, type ProactiefToestemming, type RegelOpslaanIn, type RegelOpslaanUit,
} from '../../shared/proactief/contract';
import {
  RECHT_INFO, TERMIJN_KEUZES, isProactiefFoutCode, toestemmingActief,
  type MotorId, type ProactiefFoutCode, type Recht, type Taal, type TermijnKeuze, type WizardStap,
} from '../../shared/proactief/model';
import { FOUT_TEKST, VOORTGANG, proactiefTekst } from '../../shared/proactief/teksten';
import type { AdvertentieCriteria, MotorStatus } from './teksten-voorkant';
import { ADVERTENTIE_SOORT } from './teksten-voorkant';

// ---------------------------------------------------------------------------------------------- routes van de voorkant
/** Advertentieregel: zelfde route als de andere regels; de soort komt bij de achterkant (wacht op het contract). */
export type AdvertentieRegelIn = Omit<RegelOpslaanIn, 'soort' | 'criteria'> & { soort: typeof ADVERTENTIE_SOORT; criteria: AdvertentieCriteria & { instructie?: string } };
export type MotorStatusIn = { opnieuw?: boolean };
export type MotorStatusUit = { statussen: MotorStatus[] };
/** Contractroutes + wat de achterkant aankondigde (motor/status, advertentieregel). Zie СТАН-ФРОНТЕНД.uk.md, «Зміни контракту». */
export type ProactiefRoutesUi = Omit<ProactiefRoutes, 'regel/opslaan'> & {
  'regel/opslaan': { in: RegelOpslaanIn | AdvertentieRegelIn; uit: RegelOpslaanUit };
  'motor/status': { in: MotorStatusIn; uit: MotorStatusUit };
  /** Ontbreekt in het contract: een automatische actie (journaal «automatisch», terugdraaibaar) ongedaan maken. */
  'journaal/terugdraaien': { in: { id: string }; uit: { teruggedraaid: boolean } };
};
export type ProactiefRouteNaamUi = keyof ProactiefRoutesUi;
export type FoutCodeUi = ProactiefFoutCode | 'GEEN_VERBINDING' | 'ONBEKEND';
export type Uitkomst<T> = ({ ok: true } & T) | { ok: false; code: FoutCodeUi };

type Macket = (naam: string, invoer: unknown) => Promise<unknown>;
let macket: Macket | null = null;
let macketStapOp: (() => Promise<boolean>) | null = null;
/** Voor tests en de ontwikkeling: alle aanroepen gaan naar deze functie in plaats van naar de server. null = weer de server.
 * stapOp bootst «Підтвердіть доступ» na (de macket heeft geen echte sessie). */
export const zetProactiefMacket = (m: Macket | null, stapOp: (() => Promise<boolean>) | null = null): void => { macket = m; macketStapOp = stapOp; };
export const proactiefMacketAan = (): boolean => macket !== null;

let macketGeladen: Promise<void> | null = null;
/** In de ontwikkeling: ?proactief-macket=1 of localStorage «proactief-macket»=1 zet de macket aan. In productie doet dit niets:
 * Vite vervangt import.meta.env.DEV door false en Rollup laat de hele tak (met de import van de macket) weg. Zonder Vite (tests)
 * bestaat import.meta.env niet; dan vangt try/catch dat op. */
function laadMacketIndienGevraagd(): Promise<void> {
  if (macketGeladen) return macketGeladen;
  macketGeladen = (async () => {
    try {
      // @ts-ignore -- import.meta.env komt van Vite (geen vite/client-typen in dit project)
      if (import.meta.env.DEV) {
        if (typeof window === 'undefined') return;
        const wil = new URLSearchParams(window.location.search).get('proactief-macket') === '1' || window.localStorage.getItem('proactief-macket') === '1';
        if (!wil) return;
        const m = await import('./proactief-mock');
        const mk = m.maakProactiefMacket();
        zetProactiefMacket(mk.aanroep, async () => { mk.bevestigStapOp(); return true; });
      }
    } catch { /* geen Vite of geen opslag: gewoon de server */ }
  })();
  return macketGeladen;
}

/** De platformclient wordt pas bij het eerste echte verzoek geladen: zo blijven de zuivere regels hieronder testbaar zonder browser. */
async function serverPost(naam: ProactiefRouteNaamUi, invoer: unknown): Promise<unknown> {
  const [{ api }, { ecosystemTabContext }] = await Promise.all([import('../platform/client'), import('../tab-context')]);
  const context = { service: 'hub', tabContext: ecosystemTabContext(), sourceOrigin: typeof location !== 'undefined' ? location.origin : '' };
  return (await api.post(proactiefPad(naam as never), { ...(invoer as object), ...context })).data;
}

export function foutCodeUit(e: unknown): FoutCodeUi {
  if (e && typeof e === 'object' && 'code' in e && isProactiefFoutCode((e as { code: unknown }).code)) return (e as { code: ProactiefFoutCode }).code;
  // ApiError van src/platform/client.ts (message = code, response.data.error = code, status 0 = geen verbinding).
  if (e instanceof Error) {
    if (isProactiefFoutCode(e.message)) return e.message;
    const a = e as Error & { status?: number; response?: { data?: { error?: unknown } } };
    if (isProactiefFoutCode(a.response?.data?.error)) return a.response!.data!.error as ProactiefFoutCode;
    if (a.status === 0 || e instanceof TypeError) return 'GEEN_VERBINDING';
  }
  return 'ONBEKEND';
}

async function macketMetStapOp(naam: string, invoer: unknown): Promise<unknown> {
  try { return await macket!(naam, invoer); } catch (e) {
    if (foutCodeUit(e) === 'STEP_UP_STRONG_REQUIRED' && macketStapOp && await macketStapOp()) return macket!(naam, invoer);
    throw e;
  }
}

/** Eén aanroep naar /api/owner/proactief/<naam>. Gooit nooit: de fout komt als code terug. */
export async function proactiefAanroep<N extends ProactiefRouteNaamUi>(naam: N, invoer: ProactiefRoutesUi[N]['in']): Promise<Uitkomst<ProactiefRoutesUi[N]['uit']>> {
  await laadMacketIndienGevraagd();
  try {
    const data = macket
      ? await macketMetStapOp(naam, invoer)
      : await serverPost(naam, invoer);
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    if (typeof obj.error === 'string') return { ok: false, code: isProactiefFoutCode(obj.error) ? obj.error : 'ONBEKEND' };
    return { ...(obj as ProactiefRoutesUi[N]['uit']), ok: true };
  } catch (e) {
    return { ok: false, code: foutCodeUit(e) };
  }
}

// ---------------------------------------------------------------------------------------------- zuivere regels van de schermen
const ONBEKEND_TEKST: Record<'GEEN_VERBINDING' | 'ONBEKEND', readonly [string, string]> = {
  GEEN_VERBINDING: ['Немає зв\u2019язку із сервером. Перевірте інтернет і спробуйте ще раз.', 'Geen verbinding met de server. Controleer het internet en probeer het opnieuw.'],
  ONBEKEND: VOORTGANG.mislukt,
};
/** Tekst voor de mens bij een foutcode (FOUT_TEKST; anders een eerlijke algemene tekst). */
export const foutTekst = (code: FoutCodeUi, taal: Taal): string =>
  proactiefTekst(code === 'GEEN_VERBINDING' || code === 'ONBEKEND' ? ONBEKEND_TEKST[code] : FOUT_TEKST[code], taal);

/** Huidige keuze van de strijk voor (bron, recht): de actieve toestemming, anders «uit». «verlopen» telt als uit. */
export function huidigeTermijnKeuze(t: readonly ProactiefToestemming[], bron: string, recht: Recht, nu: number): TermijnKeuze {
  const rij = t.find((x) => x.bron === bron && x.recht === recht && toestemmingActief(x, nu));
  return rij ? rij.termijn : 'uit';
}

export type ToestemmingVerzoek =
  | { naam: 'toestemming/verlenen'; invoer: ProactiefRoutes['toestemming/verlenen']['in'] }
  | { naam: 'toestemming/intrekken'; invoer: ProactiefRoutes['toestemming/intrekken']['in'] };
/** Keuze in de strijk → welk verzoek. null = niets te doen (zelfde keuze). «uit» trekt de bestaande toestemming in. */
export function termijnNaarVerzoek(t: readonly ProactiefToestemming[], bron: string, recht: Recht, keuze: TermijnKeuze, nu: number): ToestemmingVerzoek | null {
  if (!(TERMIJN_KEUZES as readonly string[]).includes(keuze)) return null;
  const huidig = huidigeTermijnKeuze(t, bron, recht, nu);
  if (huidig === keuze) return null;
  if (keuze === 'uit') {
    const rij = t.find((x) => x.bron === bron && x.recht === recht && toestemmingActief(x, nu));
    return rij ? { naam: 'toestemming/intrekken', invoer: { id: rij.id } } : null;
  }
  return { naam: 'toestemming/verlenen', invoer: { bron, recht, termijn: keuze } };
}

/** «!» tonen bij dit recht en deze keuze? Bij «uit» is er geen risico, dus geen «!». */
export const toonUitroepteken = (recht: Recht, keuze: TermijnKeuze): boolean => keuze !== 'uit' && RECHT_INFO[recht].uitroepteken;
/** Vraagt het verlenen een verse bevestiging van de aanmelding? */
export const vraagtStapOp = (recht: Recht, keuze: TermijnKeuze): boolean => keuze !== 'uit' && RECHT_INFO[recht].stapOp;

/** Wat de wizard per stap bijhoudt (alles leeg bij de start: niets vooraf gekozen). */
export type WizardKeuzes = {
  motor: MotorId | null;
  /** Externe AI: akkoord gegeven (toestemming analyse.extern actief). */
  externAkkoord: boolean;
  /** «HH:MM», of 'geen' als de mens bewust geen briefing wil; null = nog niet gekozen. */
  briefingTijd: string | null;
};
export const LEGE_WIZARD_KEUZES: Readonly<WizardKeuzes> = Object.freeze({ motor: null, externAkkoord: false, briefingTijd: null });

/** Mag «Далі» op deze stap? Alleen stappen met een verplichte keuze blokkeren. */
export function wizardVolgendeMag(stap: WizardStap, k: WizardKeuzes, motorWerkt: (m: MotorId) => boolean): boolean {
  if (stap === 'motor') return k.motor != null && motorWerkt(k.motor) && (k.motor !== 'extern' || k.externAkkoord);
  if (stap === 'briefing') return k.briefingTijd != null;
  return true;
}

/** Brifingkaart tonen? Hoofdvlag aan, briefingvlag aan, wizard klaar en de regel staat aan. */
export function briefingZichtbaar(o: OverzichtUit | null): boolean {
  if (!o || !o.vlagAan || !o.vlaggen['proactief-briefing-v1'] || o.instelling.ingesteldOp == null) return false;
  return o.regels.some((r) => r.soort === 'ochtend-briefing' && r.aan && r.gestoptOp == null);
}

/** Gegevens van een ПАІ-kaart uit meta van een melding (meldingen-ecosysteem). Ontbreekt iets, dan geen knoppen «Схвалити». */
export function voorstelUitMeta(meta: unknown): { voorstelId: string; voorstelHash: string } | null {
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as Record<string, unknown>;
  return typeof m.voorstelId === 'string' && typeof m.voorstelHash === 'string' && m.voorstelId && /^[0-9a-f]{64}$/i.test(m.voorstelHash)
    ? { voorstelId: m.voorstelId, voorstelHash: m.voorstelHash } : null;
}

/** Datum en tijd in Europe/Brussels, kort. */
export function tijdTekst(ms: number | null, taal: Taal): string {
  if (ms == null) return '';
  try {
    return new Date(ms).toLocaleString(taal === 'nl' ? 'nl-BE' : 'uk-UA', { timeZone: 'Europe/Brussels', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch { return new Date(ms).toISOString(); }
}
