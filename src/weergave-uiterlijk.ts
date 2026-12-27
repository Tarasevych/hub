// Uiterlijk (thema, palet, auto, menuhint, geluid, belpositie, laatste paden) — de SERVER is de bron van waarheid, PER ACCOUNT en
// PER WEBRUIMTE. Punt 2 en punt 4, audit 20.10.2026. Exact dezelfde mechaniek als het menu (src/zijbalk-voorkeuren.ts):
//   • lezen: de GEBRUIKERSruimte komt mee in de bootstrap (uiPreferences.weergave); de TECHNISCHE ruimte staat NIET in de
//     bootstrap en wordt apart gevraagd (POST /api/owner/ui/weergave, ruimte:'technisch') — dat lukt alleen met een LOPEND
//     technisch profiel in DIT tabblad, anders 403 TECH_PROFIEL_VEREIST (ook voor de eigenaar);
//   • schrijven: gebundeld (350 ms) naar POST /api/owner/ui/weergave/save, altijd met de ruimte waarin dit tabblad staat;
//   • bij een accountwissel wordt openstaande opslag AFGEBROKEN: nooit het uiterlijk van de één onder het account van de ander;
//   • zonder goedgekeurde accountsessie blijft alles lokaal (cookie + sessionStorage), zoals bij een anonieme bezoeker.
// De cookie blijft alleen de snelle cache voor het eerste beeld (src/gedeelde-voorkeuren.ts).
import { api } from './platform/client';
import { ecosystemTabContext } from './tab-context';
import {
  abonneerWeergave, uiterlijkVanServerZetten, uiterlijkVoorServer, weergaveAccountNu, weergaveRuimteNu,
  zetWeergaveAccount, zetWeergaveRuimte,
} from './gedeelde-voorkeuren';
import { cacheAccountKey } from './domein-weergave-cache';
import { normaliseerUiterlijkRuimte, uiterlijkLeeg, type UiterlijkRuimte } from '../shared/uiterlijk';
import type { MenuRuimte } from '../shared/menu-model';

type Server = { service: string; scope?: string } | null;
let server: Server = null;
let laatsteServer: Record<MenuRuimte, string> = { gebruiker: '', technisch: '' };
let basisVoorVuil: Record<MenuRuimte, UiterlijkRuimte | null> = { gebruiker: null, technisch: null };
let gestart = false;

/** `routeBeeld` gaat NIET naar de server: dat is puur een skelet-hint voor het eerste beeld van DEZE browser en zegt op een ander
 *  toestel niets. `op` ook niet (dat dient alleen om cookie en sessionStorage samen te voegen). Al het andere wel: thema, palet,
 *  automatisch schakelen, menuhint, meldingsgeluid, plaats van de bel en de laatste paden. */
const schoon = (raw: unknown): UiterlijkRuimte => { const v = normaliseerUiterlijkRuimte(raw); delete v.routeBeeld; delete v.op; return v; };
const voorServer = (ruimte: MenuRuimte, account: string): UiterlijkRuimte => schoon(uiterlijkVoorServer(ruimte, account));
/** Een serverstand toepassen en de lokale skelet-hint (`routeBeeld`) laten staan: die kent alleen deze browser. */
const toepassen = (ruimte: MenuRuimte, v: UiterlijkRuimte, account: string) => uiterlijkVanServerZetten(ruimte, { ...v, routeBeeld: uiterlijkVoorServer(ruimte, account).routeBeeld }, account);
const vorm = (v: UiterlijkRuimte) => JSON.stringify(v);

const TOP_VELDEN = ['modus', 'palet', 'auto', 'menu', 'geluid', 'belPositie', 'vormgeving', 'dichtheid', 'beweging', 'accent', 'effecten', 'transparantie', 'achtergrond'] as const;

/** Voegt een binnengekomen serverstand samen met uitsluitend de velden die lokaal daadwerkelijk zijn gewijzigd sinds `basis`. */
function samenvoegenServerEnLokaal(vanServer: UiterlijkRuimte, lokaalNu: UiterlijkRuimte, basis: UiterlijkRuimte | null): UiterlijkRuimte {
  if (!basis) return vanServer;
  const uit: Record<string, unknown> = { ...vanServer };
  for (const veld of TOP_VELDEN) {
    if (JSON.stringify(lokaalNu[veld]) !== JSON.stringify(basis[veld])) {
      if (lokaalNu[veld] === undefined) delete uit[veld];
      else uit[veld] = lokaalNu[veld];
    }
  }
  const basisPaden = basis.laatstePad || {};
  const lokalePaden = lokaalNu.laatstePad || {};
  const serverPaden: Record<string, string> = { ...(vanServer.laatstePad || {}) };
  let padVeranderd = false;
  for (const [dienst, pad] of Object.entries(lokalePaden)) {
    if (pad && pad !== basisPaden[dienst as keyof typeof basisPaden]) {
      serverPaden[dienst] = pad;
      padVeranderd = true;
    }
  }
  if (padVeranderd || Object.keys(serverPaden).length > 0) uit.laatstePad = serverPaden;
  return schoon(uit);
}

const wachtenden = new Map<string, number>();
function wachtendenAf() { if (typeof window === 'undefined') { wachtenden.clear(); return; } for (const t of wachtenden.values()) window.clearTimeout(t); wachtenden.clear(); }

/** Uit de bootstrap (uiPreferences.weergave) — altijd de GEBRUIKERSruimte. `ctx` alleen bij een goedgekeurd account. */
export function weergaveVanServer(raw: unknown, ctx: Server): void {
  // Zelfde aanroep als zijbalkVanServer (het account-id van de sessie); hier wordt het de KORTE accountsleutel 'u-xxxxxxxx', want
  // dat is wat ook in de cookie (accountPerDienst) en in het eerste beeld (index.html) staat.
  const nieuwAccount = ctx ? cacheAccountKey(ctx.scope) : 'anon';
  if (nieuwAccount !== weergaveAccountNu()) { wachtendenAf(); laatsteServer = { gebruiker: '', technisch: '' }; basisVoorVuil = { gebruiker: null, technisch: null }; }
  server = ctx; // eerst: een afmelding mag onderweg niets meer versturen, en een wissel nooit op naam van de vorige
  zetWeergaveAccount(nieuwAccount);
  const account = weergaveAccountNu();
  basisVoorVuil.gebruiker ??= voorServer('gebruiker', account);
  basisVoorVuil.technisch ??= voorServer('technisch', account);
  start();
  if (!ctx) return;
  if (weergaveRuimteNu() === 'technisch') void technischOphalen();
  if (raw === undefined || raw === null) {
    // De server heeft voor dit account nog geen stand. Wat deze browser al had — onder andere de gemigreerde gedeelde waarde van
    // vóór de splitsing (punt 3) — gaat één keer omhoog, zodat het uiterlijk ook op een ander toestel hetzelfde blijft. Van een
    // ANDER account kan hier niets staan: de scope is al die van dit account.
    if (!uiterlijkLeeg(voorServer('gebruiker', account))) naarServer(ctx, account, 'gebruiker');
    return;
  }
  const v = schoon(raw), s = vorm(v);
  const heeftWachtend = wachtenden.has(`${account}|gebruiker`);
  const doel = heeftWachtend ? samenvoegenServerEnLokaal(v, voorServer('gebruiker', account), basisVoorVuil.gebruiker) : v;
  laatsteServer.gebruiker = s;
  basisVoorVuil.gebruiker = doel;
  if (s === vorm(doel) && heeftWachtend) {
    window.clearTimeout(wachtenden.get(`${account}|gebruiker`));
    wachtenden.delete(`${account}|gebruiker`);
  }
  toepassen('gebruiker', doel, account);
  if (vorm(doel) !== s) naarServer(ctx, account, 'gebruiker');
}

/** Van ruimte wisselen (CanonicalChrome, zodra het oppervlak van dit tabblad bekend is). */
export function weergaveRuimte(ruimte: MenuRuimte): void {
  if (ruimte === weergaveRuimteNu()) return;
  const account = weergaveAccountNu();
  basisVoorVuil[ruimte] ??= voorServer(ruimte, account);
  zetWeergaveRuimte(ruimte);
  if (ruimte === 'technisch') void technischOphalen();
}

/** De technische stand staat NIET in de bootstrap: die vraagt een lopend technisch profiel in dit tabblad. */
let techBezig = false;
async function technischOphalen(): Promise<void> {
  if (!server || techBezig || typeof window === 'undefined') return;
  const ctx = server, account = weergaveAccountNu();
  basisVoorVuil.technisch ??= voorServer('technisch', account);
  techBezig = true;
  try {
    const r = await api.post('/api/owner/ui/weergave', { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte: 'technisch' });
    if (weergaveAccountNu() !== account) return; // ander account tijdens het wachten: dit antwoord is niet van hem
    const v = schoon((r.data as { weergave?: unknown }).weergave);
    const s = vorm(v);
    const sl = `${account}|technisch`;
    const heeftWachtend = wachtenden.has(sl);
    const doel = heeftWachtend ? samenvoegenServerEnLokaal(v, voorServer('technisch', account), basisVoorVuil.technisch) : v;
    laatsteServer.technisch = s;
    basisVoorVuil.technisch = doel;
    if (s === vorm(doel) && heeftWachtend) {
      window.clearTimeout(wachtenden.get(sl));
      wachtenden.delete(sl);
    }
    toepassen('technisch', doel, account);
    if (vorm(doel) !== s && server) naarServer(server, account, 'technisch');
  } catch { /* geen technisch profiel of offline: de lokale stand blijft gelden */ }
  finally { techBezig = false; }
}

function naarServer(ctx: NonNullable<Server>, account: string, ruimte: MenuRuimte) {
  if (typeof window === 'undefined') return;
  const sl = `${account}|${ruimte}`;
  window.clearTimeout(wachtenden.get(sl));
  wachtenden.set(sl, window.setTimeout(() => {
    wachtenden.delete(sl);
    if (!server || weergaveAccountNu() !== account) return; // ander account: NOOIT namens hem schrijven
    const weergave = voorServer(ruimte, account);
    if (vorm(weergave) === laatsteServer[ruimte]) return;
    void api.post('/api/owner/ui/weergave/save', { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte, weergave })
      .then((resp) => {
        const bewaard = schoon((resp.data as { weergave?: unknown }).weergave);
        laatsteServer[ruimte] = vorm(bewaard);
        basisVoorVuil[ruimte] = bewaard;
      })
      .catch(() => undefined); // offline, uitgelogd of geen technisch profiel meer: lokaal blijft het gelden, een volgende wijziging probeert opnieuw
  }, 350));
}

/** Direct wegspoelen van openstaande weergave-opslag bij tabbladsluiting of subdomeinwissel (SNELHEID-001: keepalive). */
export function spoelWeergaveNu(): void {
  if (typeof window === 'undefined' || !server || wachtenden.size === 0) return;
  const ctx = server;
  const huidigAccount = weergaveAccountNu();
  for (const [sl, timer] of [...wachtenden.entries()]) {
    window.clearTimeout(timer);
    wachtenden.delete(sl);
    const [acc, r] = sl.split('|');
    if (!acc || acc !== huidigAccount || (r !== 'gebruiker' && r !== 'technisch')) continue;
    const weergave = voorServer(r, acc);
    const lichaam = { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte: r, weergave };
    laatsteServer[r] = vorm(weergave);
    if (typeof fetch === 'function') {
      void fetch('/api/owner/ui/weergave/save', {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lichaam),
      }).catch(() => undefined);
    } else {
      void api.post('/api/owner/ui/weergave/save', lichaam).catch(() => undefined);
    }
  }
}

/** Elke lokale wijziging van het uiterlijk van DIT tabblad gebundeld naar de server (alleen met een goedgekeurde sessie). */
function start() {
  if (gestart) return;
  gestart = true;
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', spoelWeergaveNu);
    window.addEventListener('mr:voor-navigatie', spoelWeergaveNu);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') spoelWeergaveNu();
      });
    }
  }
  abonneerWeergave(() => {
    if (!server) return;
    const account = weergaveAccountNu(), ruimte = weergaveRuimteNu(), eigen = voorServer(ruimte, account), nu = vorm(eigen);
    if (nu === laatsteServer[ruimte]) return; // dit is precies wat de server al heeft (of net gaf): niets te doen
    if (!laatsteServer[ruimte] && uiterlijkLeeg(eigen)) return; // nog niets gekozen en nog niets van de server: niets te melden
    naarServer(server, account, ruimte);
  });
}

/** Alleen voor tests. */
export function __weergaveReset() { wachtendenAf(); server = null; laatsteServer = { gebruiker: '', technisch: '' }; basisVoorVuil = { gebruiker: null, technisch: null }; techBezig = false; }
