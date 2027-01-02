// Zijbalkvoorkeuren (menu v2): modus (auto / altijd open / altijd smal), icoonstijl, dock en indeling — PER ACCOUNT en PER PROFIEL.
// Bron van waarheid is de server (owner_ui_preferences_v1, veld `sidebar`, via de bootstrap en POST /api/owner/ui/sidebar/save);
// localStorage is alleen een cache zodat de eerste weergave meteen klopt. Zonder goedgekeurde sessie: alleen lokaal.
//
// Audit 19.10.2026 (punt 2 en punt 4) — twee fouten hersteld:
//  1. De cache lag onder ÉÉN sleutel ('tsv-zijbalk-v2') zonder account. Wie twee accounts in dezelfde browser gebruikt, zag na het
//     wisselen het menu van de ander (tot de bootstrap kwam) en een wijziging kon de indeling van de ander onder het NIEUWE account
//     naar de server schrijven. Nu: 'tsv-zijbalk-v2:<scope>' (scope = account-id, of 'anon'), net als menu-meldingen-opslag.ts. Bij
//     een accountwissel wordt niets van de oude stand verstuurd (openstaande opslag wordt afgebroken) en wordt de cache van het
//     NIEUWE account gelezen — nooit die van de ander.
//  2. Er was geen dimensie «profiel»: de gebruikersruimte en het technisch profiel deelden één indeling. Nu houdt elke ruimte zijn
//     eigen volgorde, zichtbaarheid, snelle toegang, iconen en kleuren (shared/menu-model.ts: ZijbalkRuimtes). De technische
//     indeling komt alleen van de server met een LOPEND technisch profiel (POST /api/owner/ui/sidebar) en gaat alleen zo terug.
//
// De hint per TABBLAD (sessionStorage) zegt welk account dit tabblad als laatste had, zodat de eerste weergave na F5 meteen de
// juiste indeling toont zonder ooit de cache van een ander account te gebruiken (sessionStorage is per tabblad, niet per browser).
import { useSyncExternalStore } from 'react';
import { MAX_KOPIEEN, normaliseerRuimtes, normaliseerZijbalk, standaardRuimtes, standaardZijbalk, type Accent, type ItemKopie, type MenuPlaats, type MenuRuimte, type ZijbalkRuimtes, type ZijbalkVoorkeuren } from '../shared/menu-model';
import { itemVanSleutel, ontleed } from '../shared/menu-indeling';
import { serviceTabLabel } from './dienst-tab-labels';
import { MENU_CATALOG, TECH_NAAM, herkenStandaardMenuNaam, type MenuItemId, type MenuOppervlak } from './menu-voorkeuren';
import { api } from './platform/client';
import { ecosystemTabContext } from './tab-context';

export const ZIJBALK_SLEUTEL = 'tsv-zijbalk-v2';
const SLEUTEL = (scope: string) => `${ZIJBALK_SLEUTEL}:${scope || 'anon'}`;
const SCOPE_HINT = 'tsv-zijbalk-scope';

const OUDE_TAB_STANDAARD_NAMEN = new Set([
  'Конвеєри CI', 'Підключення до API', 'API-доступ', 'Додатки та OAuth', 'Google', 'Google Drive',
]);

/** HERSTEL-001 + EENHEID-006: очищує власну назву пункту меню; якщо записано стандартну (або застарілу типову) назву з MENU_CATALOG / вкладок будь-якою з обох мов (uk/nl), повертає undefined, щоб при перемиканні мови завжди показувалася рідна назва. */
export function schoonZijbalkEigenNaam(sleutelOfId: string, eigenNaam: unknown): string | undefined {
  if (typeof eigenNaam !== 'string') return undefined;
  const schoon = eigenNaam.trim().slice(0, 80);
  if (!schoon) return undefined;
  const { item } = itemVanSleutel(sleutelOfId);
  const ontleedItem = ontleed(item);
  if (ontleedItem?.soort === 'pagina' && ontleedItem.pagina) {
    if (
      OUDE_TAB_STANDAARD_NAMEN.has(schoon)
      || schoon === serviceTabLabel(ontleedItem.pagina, 'uk', ontleedItem.dienst)
      || schoon === serviceTabLabel(ontleedItem.pagina, 'nl', ontleedItem.dienst)
      || schoon === serviceTabLabel(ontleedItem.pagina, 'uk')
      || schoon === serviceTabLabel(ontleedItem.pagina, 'nl')
    ) return undefined;
    return schoon;
  }
  const dienstId = ontleedItem?.dienst || item;
  if (herkenStandaardMenuNaam(dienstId, schoon)) return undefined;
  return schoon;
}

function leesEigenNamenDeel(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const uit: Record<string, string> = {};
  if (r.items && typeof r.items === 'object' && !Array.isArray(r.items)) {
    for (const [id, w] of Object.entries(r.items as Record<string, unknown>)) {
      if (w && typeof w === 'object' && !Array.isArray(w)) {
        const naam = schoonZijbalkEigenNaam(id, (w as Record<string, unknown>).eigenNaam);
        if (naam) uit[id] = naam;
      }
    }
  }
  if (Array.isArray(r.kopieen)) {
    for (const k of r.kopieen) {
      if (k && typeof k === 'object' && !Array.isArray(k)) {
        const ko = k as Record<string, unknown>;
        if (typeof ko.id === 'string' && typeof ko.item === 'string') {
          const sl = `${ko.id}:${ko.item}`;
          const naam = schoonZijbalkEigenNaam(sl, ko.eigenNaam);
          if (naam) uit[sl] = naam;
        }
      }
    }
  }
  if (r.eigenNamen && typeof r.eigenNamen === 'object' && !Array.isArray(r.eigenNamen)) {
    for (const [sl, w] of Object.entries(r.eigenNamen as Record<string, unknown>)) {
      const naam = schoonZijbalkEigenNaam(sl, w);
      if (naam) uit[sl] = naam;
    }
  }
  return uit;
}

function leesEigenNamenRuimtes(raw: unknown): Record<MenuRuimte, Record<string, string>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { gebruiker: {}, technisch: {} };
  const r = raw as Record<string, unknown>;
  if (r.gebruiker !== undefined || r.technisch !== undefined) {
    return { gebruiker: leesEigenNamenDeel(r.gebruiker), technisch: leesEigenNamenDeel(r.technisch) };
  }
  return { gebruiker: leesEigenNamenDeel(raw), technisch: {} };
}

type Server = { service: string; scope?: string } | null;
let scope = leesScopeHint();
let ruimte: MenuRuimte = 'gebruiker';
let eigenNamen: Record<MenuRuimte, Record<string, string>> = { gebruiker: {}, technisch: {} };
let alles: ZijbalkRuimtes = lees(scope);
let lokaalGezet = heeftLokaal(scope);
let server: Server = null;
let laatsteServer: Record<MenuRuimte, string> = { gebruiker: '', technisch: '' };
const luisteraars = new Set<() => void>();

function leesScopeHint() { try { return typeof sessionStorage !== 'undefined' ? String(sessionStorage.getItem(SCOPE_HINT) || 'anon') : 'anon'; } catch { return 'anon'; } }
function schrijfScopeHint(s: string) { try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SCOPE_HINT, s); } catch { /* privémodus */ } }
function heeftLokaal(s: string) { try { return typeof localStorage !== 'undefined' && localStorage.getItem(SLEUTEL(s)) !== null; } catch { return false; } }
function lees(s: string): ZijbalkRuimtes { try { const r = typeof localStorage !== 'undefined' ? localStorage.getItem(SLEUTEL(s)) : null; if (!r) { eigenNamen = { gebruiker: {}, technisch: {} }; return standaardRuimtes(); } const parsed: unknown = JSON.parse(r); eigenNamen = leesEigenNamenRuimtes(parsed); return normaliseerRuimtes(parsed); } catch { eigenNamen = { gebruiker: {}, technisch: {} }; return standaardRuimtes(); } }
function schrijfLokaal() { try { localStorage.setItem(SLEUTEL(scope), JSON.stringify(alles)); lokaalGezet = true; } catch { /* privémodus */ } }
function melden() { for (const f of luisteraars) f(); }
// De oude sleutel zonder account is van NIEMAND: weg, zodat hij nooit meer bij een ander account terechtkomt (de server heeft de echte stand).
try { if (typeof localStorage !== 'undefined' && localStorage.getItem(ZIJBALK_SLEUTEL) !== null) localStorage.removeItem(ZIJBALK_SLEUTEL); } catch { /* privémodus */ }

/** De voorkeuren van de ruimte waarin dit tabblad nu staat. */
export const zijbalkVoorkeuren = () => alles[ruimte];
/** Beide ruimtes (voor opslag en tests). */
export const zijbalkRuimtes = () => alles;
/** In welke webruimte (profiel) dit tabblad nu staat. */
export const zijbalkHuidigeRuimte = () => ruimte;
/** Aan welk account de cache nu hangt ('anon' = niet aangemeld). */
export const zijbalkScopeNu = () => scope;
/** Dienst van de goedgekeurde accountsessie (null = niet aangemeld/goedgekeurd: dan geen serveraanroepen voor het menu). */
export const zijbalkServerDienst = () => server?.service || '';
/** Heeft deze browser (of de server) al ooit een keuze opgeslagen? Anders volgt de modus het oude per-tabblad-vastzetten. */
export const zijbalkKeuzeBekend = () => lokaalGezet || laatsteServer[ruimte] !== '';
export function abonneerZijbalk(f: () => void) { luisteraars.add(f); return () => { luisteraars.delete(f); }; }
export function useZijbalkVoorkeuren() { return useSyncExternalStore(abonneerZijbalk, zijbalkVoorkeuren, zijbalkVoorkeuren); }

const wachtenden = new Map<string, number>();
function wachtendenAf() { if (typeof window === 'undefined') { wachtenden.clear(); return; } for (const t of wachtenden.values()) window.clearTimeout(t); wachtenden.clear(); }

/** Ander account in dit tabblad: niets van de oude stand versturen, en de cache van DIT account lezen (nooit die van de ander). */
export function zijbalkScope(nieuw: string | null | undefined): void {
  const s = String(nieuw || '') || 'anon';
  if (s === scope) return;
  wachtendenAf();
  scope = s;
  schrijfScopeHint(s);
  alles = lees(s);
  lokaalGezet = heeftLokaal(s);
  laatsteServer = { gebruiker: '', technisch: '' };
  melden();
}

/** Van ruimte wisselen (gebruikersruimte ↔ technisch profiel): elke ruimte heeft zijn eigen menu. */
export function zijbalkRuimte(nieuw: MenuRuimte): void {
  if (nieuw === ruimte) return;
  ruimte = nieuw;
  melden();
  if (nieuw === 'technisch') void technischOphalen();
}

/** Uit de bootstrap (uiPreferences.sidebar) — altijd de GEBRUIKERSruimte. `ctx` alleen bij een goedgekeurd account. */
export function zijbalkVanServer(raw: unknown, ctx: Server) {
  const wasGoedgekeurd = server?.service || '';
  zijbalkScope(ctx ? ctx.scope : '');
  server = ctx;
  if ((ctx?.service || '') !== wasGoedgekeurd) melden(); // o.a. het «levende» menu haalt pas tellers op bij een goedgekeurd account
  if (!ctx) return;
  if (ruimte === 'technisch') void technischOphalen();
  if (raw === undefined || raw === null) return;
  const namen = leesEigenNamenRuimtes(raw).gebruiker, namenVeranderd = JSON.stringify(namen) !== JSON.stringify(eigenNamen.gebruiker);
  if (namenVeranderd) eigenNamen = { ...eigenNamen, gebruiker: namen };
  const v = normaliseerRuimtes(raw).gebruiker, s = JSON.stringify(v);
  if (s === laatsteServer.gebruiker) { if (namenVeranderd) melden(); return; }
  laatsteServer.gebruiker = s;
  if (s !== JSON.stringify(alles.gebruiker)) { alles = { ...alles, gebruiker: v }; schrijfLokaal(); melden(); }
  else if (namenVeranderd) melden();
}

/** De technische indeling staat NIET in de bootstrap: die vraagt een lopend technisch profiel in dit tabblad. */
let techBezig = false;
const TECH_COOLDOWN_MS = 60_000;
const TECH_COOLDOWN_SS = 'tsv-tech-zijbalk-cooldown-v1';
const techCooldownPerScope = new Map<string, number>();

function leesTechCooldown(s: string): number {
  const mem = techCooldownPerScope.get(s) || 0;
  try {
    const raw = sessionStorage.getItem(`${TECH_COOLDOWN_SS}:${s}`);
    const ss = Number(raw || 0);
    return Math.max(mem, Number.isFinite(ss) ? ss : 0);
  } catch {
    return mem;
  }
}

function zetTechCooldown(s: string): void {
  const tot = Date.now() + TECH_COOLDOWN_MS;
  techCooldownPerScope.set(s, tot);
  try { sessionStorage.setItem(`${TECH_COOLDOWN_SS}:${s}`, String(tot)); } catch { /* privémodus */ }
}

function wisTechCooldown(s: string): void {
  techCooldownPerScope.delete(s);
  try { sessionStorage.removeItem(`${TECH_COOLDOWN_SS}:${s}`); } catch { /* privémodus */ }
}

/** Скидає тимчасовий відкат технічної панелі після свіжої активації техсесії у цій вкладці. */
export function wisTechZijbalkCooldown(doelScope?: string): void {
  wisTechCooldown(String(doelScope || scope || 'anon'));
}

async function technischOphalen(): Promise<void> {
  if (!server || techBezig || typeof window === 'undefined') return;
  const ctx = server, s = scope;
  if (Date.now() < leesTechCooldown(s)) {
    if (ruimte === 'technisch') {
      ruimte = 'gebruiker';
      melden();
    }
    return;
  }
  techBezig = true;
  try {
    const r = await api.post('/api/owner/ui/sidebar', { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte: 'technisch' });
    wisTechCooldown(s);
    if (scope !== s) return; // ander account tijdens het wachten: dit antwoord is niet van hem
    if (wachtenden.has(`${s}|technisch`)) return; // er wacht al een eigen wijziging: die mag niet door dit antwoord worden overschreven
    const rawTech = (r.data as { sidebar?: unknown }).sidebar;
    eigenNamen = { ...eigenNamen, technisch: leesEigenNamenDeel(rawTech) };
    const v = normaliseerZijbalk(rawTech), j = JSON.stringify(v);
    laatsteServer.technisch = j;
    if (j !== JSON.stringify(alles.technisch)) { alles = { ...alles, technisch: v }; schrijfLokaal(); melden(); }
  } catch (err) {
    const e = err as { status?: number; code?: string } | null;
    if (e?.status === 403 || e?.code === 'TECH_PROFIEL_VEREIST') {
      zetTechCooldown(s);
      if (scope === s && ruimte === 'technisch') {
        ruimte = 'gebruiker';
        melden();
      }
    }
    /* geen technisch profiel of offline: de lokale stand blijft gelden */
  }
  finally { techBezig = false; }
}

let spoelLuisteraarsActief = false;
/** Direct wegspoelen van openstaande zijbalk-opslag bij tabbladsluiting of subdomeinwissel (SNELHEID-001: keepalive). */
export function spoelZijbalkNu(): void {
  if (typeof window === 'undefined' || !server || wachtenden.size === 0) return;
  const ctx = server;
  for (const [sl, timer] of [...wachtenden.entries()]) {
    window.clearTimeout(timer);
    wachtenden.delete(sl);
    const sep = sl.lastIndexOf('|');
    if (sep <= 0) continue;
    const s = sl.slice(0, sep);
    const r = sl.slice(sep + 1);
    if (s !== scope || (r !== 'gebruiker' && r !== 'technisch')) continue;
    const lichaam = { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte: r, sidebar: alles[r] };
    laatsteServer[r] = JSON.stringify(alles[r]);
    if (typeof fetch === 'function') {
      void fetch('/api/owner/ui/sidebar/save', {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lichaam),
      }).catch(() => undefined);
    } else {
      void api.post('/api/owner/ui/sidebar/save', lichaam).catch(() => undefined);
    }
  }
}

function zorgSpoelLuisteraars(): void {
  if (spoelLuisteraarsActief || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  spoelLuisteraarsActief = true;
  window.addEventListener('pagehide', spoelZijbalkNu);
  window.addEventListener('mr:voor-navigatie', spoelZijbalkNu);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') spoelZijbalkNu();
    });
  }
}

function naarServer(ctx: NonNullable<Server>, s: string, r: MenuRuimte) {
  if (typeof window === 'undefined') return;
  zorgSpoelLuisteraars();
  const sl = `${s}|${r}`;
  window.clearTimeout(wachtenden.get(sl));
  wachtenden.set(sl, window.setTimeout(() => {
    wachtenden.delete(sl);
    if (!server || scope !== s) return; // ander account: NOOIT namens hem schrijven
    void api.post('/api/owner/ui/sidebar/save', { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte: r, sidebar: alles[r] })
      .then((resp) => { laatsteServer[r] = JSON.stringify(normaliseerZijbalk((resp.data as { sidebar?: unknown }).sidebar)); })
      .catch(() => undefined); // offline of uitgelogd: lokaal blijft het gelden, volgende wijziging probeert opnieuw
  }, 350));
}

/** Оновити налаштування конкретної частини меню (`gebruiker` або `technisch`). */
export function zetZijbalkInRuimte(doel: MenuRuimte, patch: Partial<ZijbalkVoorkeuren> | ((v: ZijbalkVoorkeuren) => ZijbalkVoorkeuren)): boolean {
  const huidig = alles[doel];
  const volgende = normaliseerZijbalk(typeof patch === 'function' ? patch(huidig) : { ...huidig, ...patch });
  if (JSON.stringify(volgende) === JSON.stringify(huidig)) return false;
  alles = { ...alles, [doel]: volgende };
  schrijfLokaal();
  if (doel === ruimte) melden();
  if (server) naarServer(server, scope, doel);
  return true;
}

/** Розмістити копію (ярлик) пункту в цільовій частині меню (`gebruiker` або `technisch`). */
export function zijbalkKopieInRuimte(
  doel: MenuRuimte,
  item: string,
  plaats: MenuPlaats,
  id: string,
  bron?: { icoon?: string; kleur?: Accent },
): 'toegevoegd' | 'bestaat' | 'ongeldig' | 'te-veel' {
  if (!ontleed(item) || !/^k-[a-z0-9]{4,16}$/.test(id)) return 'ongeldig';
  const huidig = alles[doel];
  const alKopie = huidig.kopieen.some((k) => k.item === item && k.plaats === plaats && !k.ouder);
  const ov = huidig.items[item];
  const alOverride = !!ov && ov.zichtbaar !== false && ov.plaats === plaats && !ov.ouder;
  const alStandaard = doel === 'technisch' && plaats === 'zijbalk' && item.startsWith('svc:') && (!ov || (ov.zichtbaar !== false && !ov.plaats && !ov.ouder));
  if (alKopie || alOverride || alStandaard) return 'bestaat';
  if (huidig.kopieen.length >= MAX_KOPIEEN) return 'te-veel';
  const kopie: ItemKopie = {
    id,
    item,
    plaats,
    volgorde: huidig.kopieen.length,
    ...(bron?.icoon ? { icoon: bron.icoon } : {}),
    ...(bron?.kleur ? { kleur: bron.kleur } : {}),
  };
  zetZijbalkInRuimte(doel, (v) => ({ ...v, kopieen: [...v.kopieen, kopie] }));
  return 'toegevoegd';
}

/** Отримати справжнє власне перейменування пункту (або undefined, якщо це стандартна назва MENU_CATALOG). */
export function zijbalkEigenNaam(sleutelOfId: string, doel: MenuRuimte = ruimte): string | undefined {
  const opgeslagen = eigenNamen[doel][sleutelOfId] ?? eigenNamen[doel][itemVanSleutel(sleutelOfId).item];
  return schoonZijbalkEigenNaam(sleutelOfId, opgeslagen);
}

/** Задати або скинути власне перейменування пункту меню (стандартні назви MENU_CATALOG автоматично скидаються). */
export function zetZijbalkEigenNaam(sleutelOfId: string, naam: string | null | undefined, doel: MenuRuimte = ruimte): boolean {
  const schoon = schoonZijbalkEigenNaam(sleutelOfId, naam);
  const huidig = eigenNamen[doel][sleutelOfId];
  if (schoon === huidig) return false;
  const volgende = { ...eigenNamen[doel] };
  if (schoon) volgende[sleutelOfId] = schoon;
  else delete volgende[sleutelOfId];
  eigenNamen = { ...eigenNamen, [doel]: volgende };
  if (doel === ruimte) melden();
  return true;
}

/** Рідна назва пункту бічної панелі для поточної мови з повагою до справжніх власних перейменувань користувача. */
export function zijbalkItemNaam(sleutelOfId: string, lang: 'uk' | 'nl', eigenNaam?: string | null, oppervlak: MenuOppervlak = 'account'): string {
  const doel: MenuRuimte = oppervlak === 'technisch' ? 'technisch' : ruimte;
  const gekozen = eigenNaam !== undefined ? schoonZijbalkEigenNaam(sleutelOfId, eigenNaam) : zijbalkEigenNaam(sleutelOfId, doel);
  if (gekozen) return gekozen;
  const { item } = itemVanSleutel(sleutelOfId);
  const ontleedItem = ontleed(item);
  if (ontleedItem?.soort === 'pagina' && ontleedItem.pagina) return serviceTabLabel(ontleedItem.pagina, lang, ontleedItem.dienst);
  const dienstId = (ontleedItem?.dienst || item) as MenuItemId;
  if (oppervlak === 'technisch' && TECH_NAAM[lang][dienstId]) return TECH_NAAM[lang][dienstId]!;
  return MENU_CATALOG.find((entry) => entry.id === dienstId)?.[lang] || dienstId;
}

/** Wijzigen van de HUIDIGE ruimte: meteen lokaal (en in alle componenten), daarna — gebundeld — naar de server. */
export function zetZijbalk(patch: Partial<ZijbalkVoorkeuren> | ((v: ZijbalkVoorkeuren) => ZijbalkVoorkeuren)) {
  zetZijbalkInRuimte(ruimte, patch);
}

/** Alleen voor tests. */
export function __zijbalkReset(v: ZijbalkVoorkeuren = standaardZijbalk()) {
  wachtendenAf();
  eigenNamen = { gebruiker: {}, technisch: {} };
  alles = { versie: 2, gebruiker: v, technisch: standaardZijbalk() };
  ruimte = 'gebruiker'; scope = 'anon'; server = null; laatsteServer = { gebruiker: '', technisch: '' }; lokaalGezet = false; techBezig = false;
  techCooldownPerScope.clear();
  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith(`${TECH_COOLDOWN_SS}:`)) sessionStorage.removeItem(k);
      }
    }
  } catch { /* privémodus */ }
  melden();
}
