// Zelf-gehoste vervanging van `@appdeploy/client` (zie PORTEERPLAN.md §2).
// - api: axios-achtige fetch-client naar de same-origin /api van de huidige host.
// - image.resizeIfNeeded: verkleint/hercodeert afbeeldingen in de browser.
// - invitesClient: bouwt en leest uitnodigingslinks (parameter `invite`).
import { neemAlgemeneHervat, neemStapOpFout, onthoudKeuzeVerzenden, stapOpVragen } from './stap-op';
import { meldServerAntwoord } from './nieuwe-versie';
import { registreerActiefVerzoek } from './adaptief-laden';
import { leesBase64, metLeesfout } from '../../shared/bestand-lezen';
import { huidigeVlagEpoch, huidigeVlagGebruiker, hydrateVlaggen, vlagCacheVerlopen, vlaggenBekend, vlaggenUitCache, vlagUitCache } from '../functievlag-lezen';

// Terug van «Підтвердити повторним входом через Google» zonder bekende actie: korte melding «повторіть дію».
// Mislukte Google-step-up zonder bekende actie: dezelfde melding, maar met de reden (nooit «підтверджено» als het niet zo is).
// Was «Запам'ятати цей браузер» aangevinkt bij de keuze voor Google? Dan die keuze nu naar de server (die controleert zelf of
// er echt net is bevestigd). Eén keer per terugkeer; mislukt het, dan wordt er gewoon opnieuw gevraagd.
if (typeof window !== 'undefined') window.setTimeout(() => {
  void onthoudKeuzeVerzenden((url, data) => api.post(url, data));
  if (neemAlgemeneHervat()) { const fout = neemStapOpFout(); void import('./bevestig-toegang').then((m) => m.toonHervatMelding(fout)).catch(() => undefined); }
}, 400);

// ---------------------------------------------------------------------------------------------
// Gescheiden gegevensruimtes: een weigering van de poort is GEEN technische storing maar een stand die uitleg verdient.
// ---------------------------------------------------------------------------------------------
/**
 * Eén melding met de tweetalige uitleg van de poort en een link naar de plek waar de dienst verbonden wordt. Lui geladen,
 * zodat de kern van de client klein blijft; faalt dat, dan gebeurt er niets (een melding mag nooit een verzoek breken).
 */
async function ruimteWeigeringMelden(lichaam: unknown): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { ruimteGeslotenUit } = await import('../../shared/ruimte-weergave');
    const dicht = ruimteGeslotenUit(lichaam);
    if (!dicht) return;
    const [{ emitCanonicalNotice }, { ruimteActieTekst, ruimteVerbindAdres }] = await Promise.all([
      import('../canoniek-meldingen'),
      import('../RuimteStrook'),
    ]);
    const lang: 'uk' | 'nl' = (typeof document !== 'undefined' && document.documentElement?.lang === 'nl') ? 'nl' : 'uk';
    emitCanonicalNotice({
      text: `${dicht.dienstNaam[lang]}: ${dicht.uitleg[lang]}`,
      kind: 'warning', source: 'ruimte', dedupeSeconds: 120,
      link: { href: ruimteVerbindAdres(lang), label: ruimteActieTekst(dicht.code, lang) },
    });
  } catch { /* uitleg kon niet worden getoond: het verzoek faalt zoals het faalde, nooit erger */ }
}

// ---------------------------------------------------------------------------------------------
// api
// ---------------------------------------------------------------------------------------------
export type ApiResponse<T = any> = { data: T; status: number; headers: Headers };

/** Fout met dezelfde velden die de app-code al uitleest (response.status/data, status, retryAfter, responseText). */
export class ApiError extends Error {
  status: number;
  statusCode: number;
  readonly retryAfter: number;
  readonly maxAttempts?: number;
  readonly windowSec?: number;
  responseText: string;
  response: { status: number; statusText: string; data: any; responseText: string };
  constructor(
    status: number,
    statusText: string,
    data: any,
    responseText: string,
    retryAfter = 0,
    maxAttempts?: number,
    windowSec?: number,
  ) {
    const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
    const code = obj ? String(obj.error || obj.reasonCode || '') : '';
    super(code || `HTTP_${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.statusCode = status;
    const uitBody = obj ? Number(obj.retryAfter) : 0;
    this.retryAfter = retryAfter > 0 && Number.isFinite(retryAfter)
      ? Math.min(86_400, Math.max(1, Math.ceil(retryAfter)))
      : Number.isFinite(uitBody) && uitBody > 0
        ? Math.min(86_400, Math.max(1, Math.ceil(uitBody)))
        : 0;
    const pogingen = maxAttempts !== undefined ? maxAttempts : obj ? Number(obj.maxAttempts) : NaN;
    if (Number.isFinite(pogingen) && pogingen > 0) this.maxAttempts = Math.round(pogingen);
    const venster = windowSec !== undefined ? windowSec : obj ? Number(obj.windowSec) : NaN;
    if (Number.isFinite(venster) && venster > 0) this.windowSec = Math.round(venster);
    this.responseText = responseText;
    this.response = { status, statusText, data, responseText };
  }
}

function leesRetryAfter(kopWaarde: string | null, lichaamWaarde: unknown): number {
  const uitLichaam = Number(lichaamWaarde);
  if (Number.isFinite(uitLichaam) && uitLichaam > 0) return Math.min(86_400, Math.max(1, Math.ceil(uitLichaam)));
  if (!kopWaarde) return 0;
  const sec = Number(kopWaarde.trim());
  if (Number.isFinite(sec) && sec > 0) return Math.min(86_400, Math.max(1, Math.ceil(sec)));
  const datum = Date.parse(kopWaarde);
  return Number.isFinite(datum) && datum > Date.now()
    ? Math.min(86_400, Math.max(1, Math.ceil((datum - Date.now()) / 1000)))
    : 0;
}

function withQuery(url: string, data: unknown): string {
  if (!data || typeof data !== 'object') return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (value === undefined || value === null) continue;
    params.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  const qs = params.toString();
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

// Menu v2 fase B1: aantal lopende API-verzoeken (voor de voortgangsbalk: klaar als het stil is) en optioneel afbreken
// (alleen voor LEZENDE verzoeken die door een nieuwe navigatie overbodig zijn geworden — nooit voor schrijvende acties).
export type ApiOpties = { signal?: AbortSignal; achtergrond?: boolean; keepalive?: boolean; forceerVlag?: boolean };
export const ACHTERGROND_PAD = /^\/api\/(flags|ofrep\/v1\/evaluate\/flags|owner\/(session\/bootstrap|agents\/activity|bevestiging\/apparaat\/open|meldingen\/(status|ecosysteem\/(stroom|profiel))|mail\/(bootstrap|resume|view-preferences|snooze\/list|google-suite\/(labels|period-bounds|accounts|attachments\/metadata)|imap\/aanbieders|accounts\/list)|tech\/status|hub\/tech\/ruimtes\/(status|controle)|sleutelkluis\/stand|cognitive\/resume))(\/|$)/;
let lopend = 0;
const activiteitLuisteraars = new Set<(n: number) => void>();
const meldActiviteit = (d: number) => { lopend = Math.max(0, lopend + d); for (const f of activiteitLuisteraars) { try { f(lopend); } catch { /* luisteraar mag de client niet breken */ } } };
export const apiLopend = () => lopend;
export function opApiActiviteit(f: (n: number) => void) { activiteitLuisteraars.add(f); return () => { activiteitLuisteraars.delete(f); }; }
export const isAfgebroken = (e: unknown) => e instanceof ApiError && e.message === 'ABORTED';

// ---------------------------------------------------------------------------------------------
// PERF-001 (09.11.2026): minder verzoeken per pagina.
// Gemeten op een lokale kopie van de site: id.* stuurde bij het openen 48 API-verzoeken, waarvan 15 dubbel (dezelfde lijst ×3,
// notities ×9), omdat elke sectie haar eigen lijst laadt. Elk verzoek gaat bij de eigenaar door de Cloudflare-tunnel en controleert
// op de server de sessie: dubbel werk is merkbare vertraging.
//  1. Gelijktijdige IDENTIEKE leesverzoeken (zelfde methode, pad en lichaam) worden samengevoegd tot één netwerkverzoek; elke
//     aanroeper krijgt een eigen kopie van het antwoord. Alleen paden die op de server zuiver lezen (lijst/laden/overzicht/status…);
//     nooit schrijvende acties en nooit de herhaling na een step-up. Een AbortSignal stopt alleen het wachten van die aanroeper. Er wordt NIETS bewaard: zodra het
//     antwoord er is, gaat het volgende verzoek weer naar de server.
//  2. Prapori (OFREP): losse /api/ofrep/v1/evaluate/flags/<sleutel>-verzoeken die binnen 25 ms vertrekken (de pagina vraagt er bij het
//     starten 6–9) gaan samen als één POST /api/flags met de lijst sleutels; elke aanroeper krijgt precies het OFREP-antwoord (en bij
//     een onbekende vlag dezelfde 404) als bij het losse verzoek. Mislukt de bundel, dan valt elke vlag terug op het losse verzoek.
// ---------------------------------------------------------------------------------------------
export const LEES_PAD = /\/(lijst|list|load|laden|snapshot|overzicht|status|voor-mij|tellers|activity|extensie-status|mijn-diensten|gelezen|accounts)$/;
const NOOIT_SAMENVOEGEN = /^\/api\/(beheer|owner\/session)\//;
// Losse leesroutes die niet op het patroon eindigen (backend/sleutelkluis-routes.ts: «stand» = overzicht, schrijft niets; UITROL-003: leesroutes van /updates ontdubbelen).
const LEES_EXTRA = new Set([
  '/api/owner/sleutelkluis/stand',
  '/api/owner/admin/bootstrap',
  '/api/owner/bevestiging/apparaat/open',
  '/api/owner/meldingen/ecosysteem/stroom',
  '/api/owner/meldingen/ecosysteem/profiel',
  '/api/owner/ui/weergave',
  '/api/owner/ui/werkstaat',
  '/api/owner/ui/sidebar',
  '/api/owner/ui/preferences',
  '/api/owner/uitrol/runs',
  '/api/owner/uitrol/pogingen',
  '/api/owner/uitrol/diagnose',
  '/api/owner/uitrol/github/laatste',
  '/api/owner/uitrol/stroom/stand',
  '/api/owner/uitrol/telegram/stand',
  '/api/owner/uitrol/achtergrond',
  '/api/version',
]);
const lopendeLezingen = new Map<string, Promise<ApiResponse>>();
const kopie = (r: ApiResponse): ApiResponse => {
  let data = r.data;
  if (data && typeof data === 'object') { try { data = structuredClone(data); } catch { data = JSON.parse(JSON.stringify(data)); } }
  return { data, status: r.status, headers: r.headers };
};
export function magSamenvoegen(method: string, url: string, opnieuw: boolean): boolean {
  if (opnieuw || (method !== 'POST' && method !== 'GET')) return false;
  const pad = url.split('?')[0];
  return pad.startsWith('/api/') && !NOOIT_SAMENVOEGEN.test(pad) && (LEES_PAD.test(pad) || LEES_EXTRA.has(pad));
}
const afgebroken = () => new ApiError(0, 'ABORTED', { error: 'ABORTED' }, '');
/** Wacht op het gedeelde verzoek, maar geeft «afgebroken» zodra het EIGEN signaal afgaat (de andere wachtenden merken niets). */
function metEigenSignaal<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(afgebroken());
  return new Promise<T>((ok, nee) => {
    const stop = () => nee(afgebroken());
    signal.addEventListener('abort', stop, { once: true });
    p.then((v) => { signal.removeEventListener('abort', stop); ok(v); }, (e) => { signal.removeEventListener('abort', stop); nee(e); });
  });
}

const VLAG_PAD = /^\/api\/ofrep\/v1\/evaluate\/flags\/([a-z0-9][a-z0-9._-]{0,79})$/i;
/** Запит прапорців (OFREP або спільний /api/flags). Een vlaggenverzoek (OFREP of de bundel /api/flags). */
export const vlagVerzoek = (url: string): boolean => url === '/api/flags' || url === '/api/ofrep/v1/evaluate/flags' || VLAG_PAD.test(url);
type VlagWacht = { sleutel: string; ok: (r: ApiResponse) => void; nee: (e: unknown) => void };
const vlagRijen = new Map<string, { lichaam: unknown; wacht: VlagWacht[] }>();
const ofrepVorm = (x: Record<string, unknown>) => ({ key: x.key, value: x.value, reason: x.reason, variant: x.variant, ...(x.errorCode ? { errorCode: x.errorCode, errorDetails: 'flag not found' } : {}), metadata: x.metadata ?? {} });
let lopendeBootstrap: Promise<unknown> | null = null;
export const wachtOpBootstrap = (): Promise<unknown> =>
  lopendeBootstrap ? lopendeBootstrap.catch(() => undefined) : Promise.resolve();

async function vlagBundelVersturen(sleutelLichaam: string) {
  const rij = vlagRijen.get(sleutelLichaam); vlagRijen.delete(sleutelLichaam);
  if (!rij) return;
  if ((!vlaggenBekend() || vlagCacheVerlopen()) && lopendeBootstrap) {
    await wachtOpBootstrap();
  }
  const sleutels = [...new Set(rij.wacht.map((w) => w.sleutel))];
  // Eén netwerkverzoek per sleutel, ook als meerdere onderdelen dezelfde vlag tegelijk vragen; elk krijgt een eigen kopie.
  const losPerSleutel = new Map<string, Promise<ApiResponse>>();
  const los = (w: VlagWacht) => {
    let p = losPerSleutel.get(w.sleutel);
    if (!p) { p = requestKern('POST', `/api/ofrep/v1/evaluate/flags/${w.sleutel}`, rij.lichaam, false, {}); losPerSleutel.set(w.sleutel, p); }
    return p.then((r) => w.ok(kopie(r)), w.nee);
  };
  if (sleutels.length === 1) {
    if (vlaggenBekend() && !vlagCacheVerlopen()) {
      for (const w of rij.wacht) {
        const gevonden = vlagUitCache(w.sleutel);
        const antwoord = ofrepVorm((gevonden ?? { key: w.sleutel, value: false, variant: 'uit', reason: 'ERROR', errorCode: 'FLAG_NOT_FOUND' }) as unknown as Record<string, unknown>);
        if (antwoord.errorCode) w.nee(new ApiError(404, 'Not Found', antwoord, JSON.stringify(antwoord)));
        else w.ok({ data: antwoord, status: 200, headers: new Headers() });
      }
      return;
    }
    rij.wacht.forEach(los);
    return;
  }
  if (vlaggenBekend() && !vlagCacheVerlopen()) {
    for (const w of rij.wacht) {
      const gevonden = vlagUitCache(w.sleutel);
      const antwoord = ofrepVorm((gevonden ?? { key: w.sleutel, value: false, variant: 'uit', reason: 'ERROR', errorCode: 'FLAG_NOT_FOUND' }) as unknown as Record<string, unknown>);
      if (antwoord.errorCode) w.nee(new ApiError(404, 'Not Found', antwoord, JSON.stringify(antwoord)));
      else w.ok({ data: antwoord, status: 200, headers: new Headers() });
    }
    return;
  }
  const basis = rij.lichaam && typeof rij.lichaam === 'object' ? rij.lichaam as Record<string, unknown> : {};
  requestKern('POST', '/api/flags', { ...basis, sleutels }, false, {}).then((r) => {
    const lijst = Array.isArray(r.data?.vlaggen) ? r.data.vlaggen as Record<string, unknown>[] : null;
    if (!lijst) { rij.wacht.forEach(los); return; }
    for (const w of rij.wacht) {
      const x = lijst.find((v) => v && v.key === w.sleutel);
      if (!x) { void los(w); continue; }
      const antwoord = ofrepVorm(x);
      if (x.errorCode) w.nee(new ApiError(404, 'Not Found', antwoord, JSON.stringify(antwoord)));
      else w.ok({ data: antwoord, status: 200, headers: r.headers });
    }
  }, (e) => {
    // 401/403: de losse verzoeken zouden hetzelfde zeggen — direct doorgeven. Andere fouten: elk nog één keer los.
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) rij.wacht.forEach((w) => w.nee(e)); else rij.wacht.forEach(los);
  });
}
function vlagInBundel(sleutel: string, lichaam: unknown): Promise<ApiResponse> {
  return new Promise((ok, nee) => {
    const k = JSON.stringify(lichaam ?? {});
    let rij = vlagRijen.get(k);
    if (!rij) { rij = { lichaam, wacht: [] }; vlagRijen.set(k, rij); setTimeout(() => vlagBundelVersturen(k), 25); }
    rij.wacht.push({ sleutel, ok, nee });
  });
}

async function request(method: string, url: string, data?: unknown, opnieuw = false, opties: ApiOpties = {}): Promise<ApiResponse> {
  meldActiviteit(1);
  try {
    // IDENTITEIT-015 (gastcodes e2e): прапорці потребують сесії. Поки не відомо, чи вона є (перше відкриття, bootstrap ще йде), чекаємо
    // відповіді (не довше 4 с); «out» — відмова тут же, без запиту й без 401 у консолі відвідувача чи гостя.
    // Vlaggen vragen een sessie: eerst wachten tot bekend is of er een is; zonder sessie meteen weigeren, zonder netwerkverzoek.
    if (method === 'POST' && typeof window !== 'undefined' && vlagVerzoek(url)) {
      const presSession = (window as unknown as { __TSV_PRESENTATION__?: { session?: string } }).__TSV_PRESENTATION__?.session;
      let hintNu: 'known' | 'out' | '' = '';
      let gewachtHint: 'known' | 'out' | '' = '';
      try {
        const { ecosystemSessionHint, wachtOpSessieHint } = await import('../tab-context');
        hintNu = ecosystemSessionHint();
        gewachtHint = await wachtOpSessieHint();
      } catch {
        // Buiten volledige browseromgeving (bijv. eenheidstests zonder __TSV_CANONICAL_SERVICE__)
      }
      if ((presSession === 'out' && hintNu !== 'known') || gewachtHint === 'out') {
        const weiger = { error: 'OWNER_SESSION_REQUIRED' };
        throw new ApiError(401, 'Unauthorized', weiger, JSON.stringify(weiger));
      }
    }
    if (method === 'POST' && !opnieuw && !opties.forceerVlag && vlagVerzoek(url) && (!vlaggenBekend() || vlagCacheVerlopen()) && lopendeBootstrap) {
      await wachtOpBootstrap();
    }
    if (method === 'POST' && !opnieuw && !opties.forceerVlag && vlagVerzoek(url) && vlaggenBekend() && !vlagCacheVerlopen()) {
      const padAlleen = url.split('?')[0];
      const losseVlag = VLAG_PAD.exec(padAlleen);
      if (losseVlag) {
        const gevonden = vlagUitCache(losseVlag[1]);
        const antwoord = ofrepVorm((gevonden ?? { key: losseVlag[1], value: false, variant: 'uit', reason: 'ERROR', errorCode: 'FLAG_NOT_FOUND' }) as unknown as Record<string, unknown>);
        if (antwoord.errorCode) throw new ApiError(404, 'Not Found', antwoord, JSON.stringify(antwoord));
        return { data: antwoord, status: 200, headers: new Headers() };
      }
      if (padAlleen === '/api/ofrep/v1/evaluate/flags') {
        return {
          data: { flags: vlaggenUitCache().map((x) => ofrepVorm(x as unknown as Record<string, unknown>)) },
          status: 200,
          headers: new Headers(),
        };
      }
      if (padAlleen === '/api/flags') {
        const reqKeys = Array.isArray((data as { sleutels?: unknown } | null)?.sleutels)
          ? (data as { sleutels: unknown[] }).sleutels.map(String)
          : undefined;
        return {
          data: { vlaggen: vlaggenUitCache(reqKeys) },
          status: 200,
          headers: new Headers(),
        };
      }
    }
    const vlag = method === 'POST' && !opnieuw && !opties.forceerVlag && !opties.signal && typeof window !== 'undefined' ? VLAG_PAD.exec(url) : null;
    if (vlag) return await vlagInBundel(vlag[1], data);
    if (magSamenvoegen(method, url, opnieuw)) {
      if (opties.signal?.aborted) throw afgebroken();
      const sleutel = `${method} ${url} ${JSON.stringify(data ?? null)}`;
      let lopende = lopendeLezingen.get(sleutel);
      if (!lopende) {
        // Het gedeelde verzoek draagt GEEN signaal van één aanroeper: wie afbreekt, stopt alleen het eigen wachten.
        lopende = requestKern(method, url, data, opnieuw, {});
        lopendeLezingen.set(sleutel, lopende);
        const weg = () => { if (lopendeLezingen.get(sleutel) === lopende) lopendeLezingen.delete(sleutel); };
        lopende.then(weg, weg);
      }
      return kopie(await metEigenSignaal(lopende, opties.signal));
    }
    if (url.split('?')[0] === '/api/owner/session/bootstrap') {
      const taak = requestKern(method, url, data, opnieuw, opties);
      lopendeBootstrap = taak;
      try {
        return await taak;
      } finally {
        if (lopendeBootstrap === taak) lopendeBootstrap = null;
      }
    }
    return await requestKern(method, url, data, opnieuw, opties);
  } finally { meldActiviteit(-1); }
}

/** Dienst en tabblad uit het lichaam van een verzoek: de sleutelkluis-routes hebben dezelfde sessiegegevens nodig. */
function kluisContextUit(data: unknown): { service?: string; tabContext?: string; sourceOrigin?: string } {
  const b = data && typeof data === 'object' ? data as Record<string, unknown> : {};
  const t = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
  return { service: t(b.service), tabContext: t(b.tabContext), sourceOrigin: t(b.sourceOrigin) };
}

function leesActieveTaal(): 'uk' | 'nl' {
  try {
    if (typeof document !== 'undefined' && document.documentElement?.lang === 'nl') return 'nl';
    const pres = typeof window !== 'undefined'
      ? (window as unknown as { __TSV_PRESENTATION__?: { lang?: unknown } }).__TSV_PRESENTATION__?.lang
      : undefined;
    if (pres === 'nl') return 'nl';
  } catch { /* geen DOM */ }
  return 'uk';
}

async function requestKern(method: string, url: string, data: unknown, opnieuw: boolean, opties: ApiOpties): Promise<ApiResponse> {
  const hasBody = method !== 'GET' && method !== 'DELETE';
  const target = hasBody ? url : withQuery(url, data);
  if (opties.signal?.aborted) throw new ApiError(0, 'ABORTED', { error: 'ABORTED' }, '');
  const pad = target.split('?')[0];
  const route = `${method} ${pad}`;
  const startVlagEpoch = pad === '/api/flags' ? huidigeVlagEpoch() : 0;
  const klaarVerzoek = registreerActiefVerzoek(route, { achtergrond: Boolean(opties.achtergrond || ACHTERGROND_PAD.test(pad)) });
  let response: Response;
  let text: string;
  try {
    try {
      const bodyText = hasBody ? JSON.stringify(data ?? {}) : undefined;
      const useKeepalive = Boolean(opties.keepalive && (!bodyText || bodyText.length <= 60_000));
      const taal = leesActieveTaal();
      const taalKoppen = { 'X-Taal': taal, 'Accept-Language': taal === 'nl' ? 'nl,uk;q=0.8' : 'uk,nl;q=0.8' };
      response = await fetch(target, {
        signal: opties.signal,
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        ...(useKeepalive ? { keepalive: true } : {}),
        headers: hasBody ? { 'Content-Type': 'application/json', Accept: 'application/json', ...taalKoppen } : { Accept: 'application/json', ...taalKoppen },
        body: bodyText,
      });
    } catch {
      if (opties.signal?.aborted) throw new ApiError(0, 'ABORTED', { error: 'ABORTED' }, '');
      meldServerAntwoord(0, { route, code: 'NETWORK_ERROR' });
      throw new ApiError(0, 'NETWORK_ERROR', { error: 'NETWORK_ERROR' }, '');
    }
    // G4 + punt 3 (audit 19.10.2026): elke respons meldt de FEITEN aan nieuwe-versie.ts (route, code, rauw lichaam) zodat de plakkaat
    // «Деталі» echte gegevens heeft; één melding per verzoek, dus het pogingnummer klopt. Elke niet-storing-respons haalt de plakkaat weg.
    try { text = await response.text(); }
    catch {
      meldServerAntwoord(response.status, { route, code: `HTTP_${response.status}` });
      throw new ApiError(0, opties.signal?.aborted ? 'ABORTED' : 'NETWORK_ERROR', { error: opties.signal?.aborted ? 'ABORTED' : 'NETWORK_ERROR' }, '');
    }
  } finally {
    klaarVerzoek();
  }
  let parsed: any = text;
  if (text) { try { parsed = JSON.parse(text); } catch { parsed = text; } } else parsed = null;
  const antwoordCode = parsed && typeof parsed === 'object' ? String((parsed as { error?: unknown }).error || (parsed as { reasonCode?: unknown }).reasonCode || '') : '';
  const poortVlag = parsed && typeof parsed === 'object' && typeof (parsed as { codewoordPoort?: unknown }).codewoordPoort === 'boolean' ? (parsed as { codewoordPoort: boolean }).codewoordPoort : undefined;
  if (poortVlag !== undefined && typeof window !== 'undefined') void import('../geheim/codewoord-poort-brug').then((m) => m.zetCodewoordPoort(poortVlag));
  // IDENTITEIT-015: ворота «другий чинник обов'язковий» — той самий шлях, що й для кодового слова (поле bootstrap).
  const tweedeVlag = parsed && typeof parsed === 'object' && typeof (parsed as { tweedeFactorPoort?: unknown }).tweedeFactorPoort === 'boolean' ? (parsed as { tweedeFactorPoort: boolean }).tweedeFactorPoort : undefined;
  if (tweedeVlag !== undefined && typeof window !== 'undefined') void import('../geheim/tweede-factor-poort-brug').then((m) => m.zetTweedeFactorPoort(tweedeVlag));
  meldServerAntwoord(response.status, { route, code: antwoordCode || `HTTP_${response.status}`, lichaam: response.ok ? '' : text });
  // Routes die «dicht» melden in een gewoon antwoord ({ ok:false, fout:'SLEUTELKLUIS_GESLOTEN' }): geen herhaling mogelijk, wel de kaart.
  if (response.ok && typeof window !== 'undefined' && parsed && typeof parsed === 'object' && (parsed as { fout?: unknown }).fout === 'SLEUTELKLUIS_GESLOTEN') {
    void import('./kluis-poort').then((m) => m.kluisGeslotenGezien(kluisContextUit(data))).catch(() => undefined);
  }
  // Ruimtes-scheiding: elk antwoord met kop X-Ruimte of een 401/403 gaat als gebeurtenis naar src/tech/ruimtes/ruimtes-opslag.ts,
  // die dan de controle-route vraagt en de uitleg toont. Zonder vlag stuurt de server geen kop en blijft alleen 401/403 over (onschuldig).
  if (typeof window !== 'undefined' && (response.headers.get('X-Ruimte') || response.status === 401 || response.status === 403)) {
    try { window.dispatchEvent(new CustomEvent('mr-ruimte-antwoord', { detail: { status: response.status, ruimte: response.headers.get('X-Ruimte'), pad: target.split('?')[0], code: antwoordCode } })); } catch { /* geen venster */ }
  }
  if (!response.ok) {
    if (response.status === 401 && pad === '/api/owner/session/bootstrap') {
      hydrateVlaggen(null, []);
      (globalThis as { __TSV_BOOTSTRAP_AUTH__?: { authorized: boolean; isOwner: boolean; uitrolAchtergrond: boolean } }).__TSV_BOOTSTRAP_AUTH__ = {
        authorized: false,
        isOwner: false,
        uitrolAchtergrond: false,
      };
    }
    const parsedObj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    const retryAfter = leesRetryAfter(
      response.headers?.get?.('Retry-After') ?? response.headers?.get?.('retry-after') ?? null,
      parsedObj ? parsedObj.retryAfter : undefined,
    );
    if (retryAfter > 0 && parsedObj && parsedObj.retryAfter === undefined) {
      parsedObj.retryAfter = retryAfter;
    }
    const fout = new ApiError(response.status, response.statusText, parsed, text, retryAfter);
    if (fout.message === 'CODEWOORD_POORT' && typeof window !== 'undefined') void import('../geheim/codewoord-poort-brug').then((m) => m.zetCodewoordPoort(true));
    // KLACHT 3 VAN DE EIGENAAR (20.10.2026), het vangnet: weigert de poort van de gescheiden gegevensruimtes een dienst
    // (KEUZE_ONTBREEKT / DIENST_UIT / BEVROREN), dan hoort de mens de ECHTE reden te horen en de volgende stap te zien —
    // ook op een pagina die zo'n 403 zelf alleen als «er ging iets mis» kan melden. Hier, in de enige doorgang waar élk
    // antwoord langskomt, wordt die 403 één keer omgezet in een gewone melding met een knop. De pagina blijft onaangeraakt:
    // de fout wordt niet opgegeten maar gewoon doorgegeven.
    if (response.status === 403) void ruimteWeigeringMelden(parsed);
    // KLUIS-APPARAAT-001 (14.11.2026): de gegevenssleutel is dicht (afgemeld, of de server herstartte na een update). Niet stil «leeg»
    // tonen: het verzoek wacht, kluis-poort.tsx probeert eerst stil het onthouden apparaat en anders een kaart met één knop op de
    // pagina zelf; daarna gaat dit verzoek één keer opnieuw. «Пізніше» → de fout gaat door zoals vroeger.
    if (fout.message === 'SLEUTELKLUIS_GESLOTEN' && !opnieuw && typeof window !== 'undefined' && !url.startsWith('/api/owner/sleutelkluis/')) {
      let open = false;
      try { open = await (await import('./kluis-poort')).kluisGesloten(kluisContextUit(data)); } catch { open = false; }
      if (open) return request(method, url, data, true, opties);
    }
    // Audit-fix 5/7: extra bevestiging gevraagd → venster «Підтвердіть доступ» (passkey, app-code, herstelcode of Google); daarna één herhaling.
    // STEP_UP_STRONG_REQUIRED (§13.10): rechten intrekken / «Це був не я» — Google alleen telt dan niet.
    if (response.status === 403 && (fout.message === 'STEP_UP_REQUIRED' || fout.message === 'STEP_UP_STRONG_REQUIRED') && hasBody && !opnieuw && !url.includes('/api/owner/access/stap-op')) {
      // Kan het venster niet openen (chunk niet geladen na een nieuwe release, renderfout…): nooit stil falen maar een eigen code.
      let bevestigd = false;
      try { bevestigd = await stapOpVragen(data, (u, d) => request('POST', u, d, true), url, fout.message === 'STEP_UP_STRONG_REQUIRED'); }
      catch (err) { console.error('[stap-op] venster «Підтвердіть доступ» kon niet openen', err); throw new ApiError(0, 'STAP_OP_VENSTER_FOUT', { error: 'STAP_OP_VENSTER_FOUT' }, ''); }
      if (bevestigd) return request(method, url, data, true);
    }
    throw fout;
  }
  if (response.ok && parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (pad === '/api/owner/session/bootstrap' || pad === '/api/owner/session/replace-tab-remembered' || pad === '/api/owner/identity/redirect/finalize') {
      const u = obj.user && typeof obj.user === 'object' ? (obj.user as { id?: unknown; role?: unknown; status?: unknown }) : null;
      const uid = u?.id ? String(u.id) : null;
      if (obj.featureFlags !== undefined) {
        hydrateVlaggen(uid, obj.featureFlags);
      } else if (!u) {
        hydrateVlaggen(null, []);
      }
      if (typeof window !== 'undefined' && 'analyticsConsent' in obj) {
        const ac = typeof obj.analyticsConsent === 'boolean' ? obj.analyticsConsent : null;
        const acu = typeof obj.analyticsConsentUpdatedAt === 'number' ? obj.analyticsConsentUpdatedAt : null;
        void import('../toestemming/toestemming').then((m) => m.syncKeuzeUitBootstrap(ac, acu)).catch(() => undefined);
      }
      const authorized = Boolean(u && u.status !== 'deleted' && u.status !== 'blocked' && !obj.codewoordPoort && !obj.tweedeFactorPoort);
      const isOwner = u?.role === 'owner';
      const uitrolAchtergrond = obj.uitrolAchtergrond === true || isOwner;
      (globalThis as { __TSV_BOOTSTRAP_AUTH__?: { authorized: boolean; isOwner: boolean; uitrolAchtergrond: boolean } }).__TSV_BOOTSTRAP_AUTH__ = {
        authorized,
        isOwner,
        uitrolAchtergrond,
      };
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        try { window.dispatchEvent(new CustomEvent('tsv:uitrol-auth')); } catch { /* geen venster */ }
      }
    } else if (pad === '/api/owner/session/logout-current' || pad === '/api/owner/session/logout-browser-all' || pad === '/api/owner/session/logout-account-browser' || pad === '/api/owner/session/logout-account-everywhere') {
      (globalThis as { __TSV_BOOTSTRAP_AUTH__?: { authorized: boolean; isOwner: boolean; uitrolAchtergrond: boolean } }).__TSV_BOOTSTRAP_AUTH__ = {
        authorized: false,
        isOwner: false,
        uitrolAchtergrond: false,
      };
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        try { window.dispatchEvent(new CustomEvent('tsv:uitrol-auth')); } catch { /* geen venster */ }
      }
    } else if (pad === '/api/flags' && Array.isArray(obj.vlaggen) && !Array.isArray((data as { sleutels?: unknown } | null)?.sleutels)) {
      if (huidigeVlagGebruiker() !== null && startVlagEpoch === huidigeVlagEpoch()) {
        hydrateVlaggen(undefined, obj.vlaggen);
      }
    }
  }
  return { data: parsed, status: response.status, headers: response.headers };
}

export const api = {
  get: (url: string, data?: any) => request('GET', url, data),
  post: (url: string, data?: any, opties?: ApiOpties) => request('POST', url, data, false, opties),
  put: (url: string, data?: any) => request('PUT', url, data),
  patch: (url: string, data?: any) => request('PATCH', url, data),
  delete: (url: string, data?: any) => request('DELETE', url, data),
};

// ---------------------------------------------------------------------------------------------
// image
// ---------------------------------------------------------------------------------------------
export interface PreparedImage { data: string; mimeType: string; width: number; height: number; bytes: number; resized: boolean }
export interface ImageResizeOptions {
  maxDimension?: number;
  maxPixels?: number;
  quality?: number;
  mimeType?: 'image/jpeg' | 'image/webp' | 'image/png';
  square?: boolean;
  maxBase64Length?: number;
}

// Lezen van de schijf gaat door shared/bestand-lezen.ts: `reader.error` is een DOMException van de File API (NotReadableError
// bij een verplaatst bestand of een cloudmap «op aanvraag») en mag nooit rauw bij de gebruiker komen. Eigenaar 20.10.2026.
const blobToBase64 = (blob: Blob) => leesBase64(blob);

export const image = {
  /** Verklein en hercodeer (standaard max 1600 px, max 2 MP, JPEG 0,82; met square=true gecentreerd 1:1 voor profielfoto's). */
  async resizeIfNeeded(file: File | Blob, options: ImageResizeOptions = {}): Promise<PreparedImage> {
    const maxDimension = options.maxDimension ?? 1600;
    const maxPixels = options.maxPixels ?? 2_000_000;
    const quality = options.quality ?? 0.82;
    const mimeType = options.mimeType ?? 'image/jpeg';
    const square = options.square === true;
    const maxBase64Length = options.maxBase64Length ?? 0;
    // createImageBitmap leest het bestand ZELF van de schijf: ook dat is een leesbewerking (NotReadableError, InvalidStateError).
    let bitmap: ImageBitmap;
    try {
      bitmap = await metLeesfout(file, () => createImageBitmap(file, { imageOrientation: 'from-image' }));
    } catch (err) {
      if ((err as { oorzaak?: unknown })?.oorzaak instanceof TypeError) {
        bitmap = await metLeesfout(file, () => createImageBitmap(file));
      } else {
        throw err;
      }
    }
    try {
      const { width, height } = bitmap;
      const bronBreedte = square ? Math.min(width, height) : width;
      const bronHoogte = square ? Math.min(width, height) : height;
      const bronX = square ? Math.floor((width - bronBreedte) / 2) : 0;
      const bronY = square ? Math.floor((height - bronHoogte) / 2) : 0;
      const scale = Math.min(1, maxDimension / Math.max(bronBreedte, bronHoogte), Math.sqrt(maxPixels / Math.max(1, bronBreedte * bronHoogte)));
      if (scale >= 1 && file.type === mimeType && (!square || width === height)) {
        const ongewijzigd = await blobToBase64(file);
        if (!maxBase64Length || ongewijzigd.length <= maxBase64Length) {
          return { data: ongewijzigd, mimeType, width: bronBreedte, height: bronHoogte, bytes: file.size, resized: false };
        }
      }
      const w = Math.max(1, Math.round(bronBreedte * scale));
      const h = Math.max(1, Math.round(bronHoogte * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('IMAGE_CANVAS_UNAVAILABLE');
      if (mimeType === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, w, h); }
      context.drawImage(bitmap, bronX, bronY, bronBreedte, bronHoogte, 0, 0, w, h);
      const stappen = maxBase64Length && mimeType !== 'image/png'
        ? Array.from(new Set([quality, Math.min(quality, 0.76), 0.64, 0.52]))
        : [quality];
      let laatsteBlob: Blob | null = null;
      let laatsteData = '';
      for (const q of stappen) {
        laatsteBlob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('IMAGE_ENCODE_FAILED'))), mimeType, q));
        laatsteData = await blobToBase64(laatsteBlob);
        if (!maxBase64Length || laatsteData.length <= maxBase64Length) break;
      }
      if (!laatsteBlob) throw new Error('IMAGE_ENCODE_FAILED');
      return { data: laatsteData, mimeType, width: w, height: h, bytes: laatsteBlob.size, resized: true };
    } finally {
      bitmap.close();
    }
  },
};

// ---------------------------------------------------------------------------------------------
// invitesClient
// ---------------------------------------------------------------------------------------------
const INVITE_PARAM = 'invite';
const LEGACY_INVITE_PARAM = 'appdeploy_invite';
const INVITE_STORAGE_KEY = 'mijn-ruimte-pending-invite';

function takeFromParams(params: URLSearchParams): string | null {
  const code = params.get(INVITE_PARAM) || params.get(LEGACY_INVITE_PARAM);
  params.delete(INVITE_PARAM);
  params.delete(LEGACY_INVITE_PARAM);
  return code;
}

export const invitesClient = {
  /** Lees de openstaande uitnodigingscode (sessionStorage of URL) en haal de parameter uit de URL. */
  getPendingCode(): string | null {
    try {
      const stored = sessionStorage.getItem(INVITE_STORAGE_KEY);
      if (stored) return stored;
    } catch { /* sessionStorage niet beschikbaar */ }
    const url = new URL(location.href);
    let code = takeFromParams(url.searchParams);
    let hash = url.hash;
    if (!code && hash.includes('?')) {
      const [hashPath, hashQuery] = hash.split('?', 2);
      const params = new URLSearchParams(hashQuery);
      code = takeFromParams(params);
      const rest = params.toString();
      hash = rest ? `${hashPath}?${rest}` : hashPath;
    }
    if (!code || !/^[A-Za-z0-9_-]{8,128}$/.test(code)) return null;
    try { sessionStorage.setItem(INVITE_STORAGE_KEY, code); } catch { /* negeren */ }
    history.replaceState(history.state, '', `${url.pathname}${url.search}${hash}`);
    return code;
  },
  clearPendingCode(): void {
    try { sessionStorage.removeItem(INVITE_STORAGE_KEY); } catch { /* negeren */ }
  },
  /** Bouw een absolute uitnodigingslink, bijv. path '#/join' of '/join' of '?join=1'. */
  // IDENTITEIT-014: `origin` — op welke host de link opent. Een link die op id.* wordt gemaakt moet naar de hub (alleen die leest
  // de code, slaat hem op en sluit aan); sessionStorage hoort bij één host. / Посилання з id.* має вести на hub.
  buildJoinUrl(code: string, options: { path?: string; origin?: string } = {}): string {
    const target = options.path || '/';
    const base = `${options.origin || location.origin}/`;
    if (target.startsWith('#')) {
      const [hashPath, hashQuery = ''] = target.split('?', 2);
      const params = new URLSearchParams(hashQuery);
      params.set(INVITE_PARAM, code);
      return `${base}${hashPath}?${params.toString()}`;
    }
    const url = new URL(target, base);
    url.searchParams.set(INVITE_PARAM, code);
    return url.toString();
  },
};
