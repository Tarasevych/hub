// SNELHEID-001 (vlag werkstaat-continuiteit-v1): blijvende werkstaat tussen alle 11 subdomeinen én alle apparaten.
// Deelt dezelfde architectuur en veiligheidsgrenzen als src/zijbalk-voorkeuren.ts en src/weergave-uiterlijk.ts:
//   • strikt gescheiden per account (scope) en per webruimte (`gebruiker` vs `technisch`);
//   • de gebruikersruimte komt zonder extra netwerkverzoek mee in de bootstrap (`uiPreferences.werkstaat`);
//   • de technische ruimte wordt uitsluitend met een lopend technisch profiel opgehaald (`POST /api/owner/ui/werkstaat`);
//   • wijzigingen worden per sleutel op tijdstempel (`op`) samengevoegd, 400 ms gebundeld en bij tabbladsluiting of
//     subdomeinwissel gegarandeerd weggespoeld via `fetch(..., { keepalive: true })`;
//   • conceptteksten worden op de server uitsluitend met de persoonlijke DEK van `sleutelkluis` verzegeld (`dek1.…`) en
//     nooit onversleuteld opgeslagen.
import { useCallback, useSyncExternalStore } from 'react';
import type { MenuRuimte } from '../../shared/menu-model';
import {
  WERKSTAAT_VLAG,
  leegWerkstaatDeel,
  normaliseerWerkstaatDeel,
  normaliseerWerkstaatRuimtes,
  samenvoegenWerkstaatDeel,
  standaardWerkstaatRuimtes,
  type WerkstaatDeel,
  type WerkstaatLaatstePlek,
  type WerkstaatRuimtes,
  type WerkstaatWaarde,
} from '../../shared/werkstaat-model';
import { abonneerVlaggen, vlagNu } from '../functievlag-lezen';
import { cacheAccountKey } from '../account-sleutel';
import { weergaveAccountNu } from '../gedeelde-voorkeuren';
import { naWissen, WERKSTAAT_VOORVOEGSEL } from '../lokale-sporen';
import { ecosystemTabContext } from '../tab-context';
import { api } from './client';

export { WERKSTAAT_VLAG };

type ServerCtx = { service: string; scope?: string } | null;

const SCOPE_HINT = 'tsv-werkstaat-scope-v1';
const TECH_COOLDOWN_MS = 60_000;
const OPSLAG_SLEUTEL = (s: string) => `${WERKSTAAT_VOORVOEGSEL}${s || 'anon'}`;

const isAnonScope = (s: string): boolean => !s || s === 'anon' || s.startsWith('anon:');

function normaliseerScope(ruw: string | null | undefined): string {
  const s = String(ruw || '').trim();
  if (!s || s === 'anon' || s.startsWith('anon:')) return s || 'anon';
  const [basis, ...rest] = s.split(':');
  const kort = cacheAccountKey(basis);
  return rest.length > 0 ? `${kort}:${rest.join(':')}` : kort;
}

let scope = normaliseerScope(leesScopeHint());
let ruimte: MenuRuimte = 'gebruiker';
let alles: WerkstaatRuimtes = leesLokaal(scope);
let server: ServerCtx = null;
let techBezig = false;
const techCooldown = new Map<string, number>();

const openstaandePatches: Record<MenuRuimte, Partial<WerkstaatDeel> | null> = {
  gebruiker: null,
  technisch: null,
};
const openstaandeConcepten: Record<MenuRuimte, Record<string, { tekst: string; op: number }>> = {
  gebruiker: {},
  technisch: {},
};
const ontsleuteldeConceptenGeheugen: Record<MenuRuimte, Record<string, { tekst: string; op: number }>> = {
  gebruiker: {},
  technisch: {},
};
const wachtTimers = new Map<string, number>();
const luisteraars = new Set<() => void>();

const kanaal: BroadcastChannel | null = (() => {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel('mr-werkstaat-v1') : null;
  } catch {
    return null;
  }
})();

function leesScopeHint(): string {
  try {
    const uitSessie = typeof sessionStorage !== 'undefined' ? String(sessionStorage.getItem(SCOPE_HINT) || '') : '';
    if (uitSessie && !isAnonScope(uitSessie)) return uitSessie;
    const uitWeergave = weergaveAccountNu();
    return uitWeergave && !isAnonScope(uitWeergave) ? uitWeergave : 'anon';
  } catch {
    return 'anon';
  }
}

function schrijfScopeHint(s: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SCOPE_HINT, s);
  } catch {
    /* privémodus */
  }
}

function leesLokaal(s: string): WerkstaatRuimtes {
  if (isAnonScope(s)) return standaardWerkstaatRuimtes();
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(OPSLAG_SLEUTEL(s)) : null;
    if (!raw) return standaardWerkstaatRuimtes();
    return normaliseerWerkstaatRuimtes(JSON.parse(raw));
  } catch {
    return standaardWerkstaatRuimtes();
  }
}

function schrijfLokaal(): void {
  if (isAnonScope(scope)) return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OPSLAG_SLEUTEL(scope), JSON.stringify(alles));
    }
  } catch {
    /* quota / privémodus */
  }
}

function melden(): void {
  for (const fn of luisteraars) {
    try {
      fn();
    } catch {
      /* één luisteraar breekt de rest niet */
    }
  }
}

function wisWachtTimers(): void {
  if (typeof window !== 'undefined') {
    for (const t of wachtTimers.values()) window.clearTimeout(t);
  }
  wachtTimers.clear();
  openstaandePatches.gebruiker = null;
  openstaandePatches.technisch = null;
  openstaandeConcepten.gebruiker = {};
  openstaandeConcepten.technisch = {};
}

naWissen.add(() => {
  ontsleuteldeConceptenGeheugen.gebruiker = {};
  ontsleuteldeConceptenGeheugen.technisch = {};
  if (isAnonScope(scope)) {
    alles = standaardWerkstaatRuimtes();
    melden();
  }
});

kanaal?.addEventListener('message', (ev) => {
  const d = ev.data as {
    scope?: unknown;
    ruimte?: unknown;
    deel?: unknown;
  } | null;
  if (!d || typeof d.scope !== 'string' || isAnonScope(d.scope) || d.scope !== scope) return;
  if (d.ruimte !== 'gebruiker' && d.ruimte !== 'technisch') return;
  const samengevoegd = samenvoegenWerkstaatDeel(alles[d.ruimte], normaliseerWerkstaatDeel(d.deel));
  if (JSON.stringify(samengevoegd) === JSON.stringify(alles[d.ruimte])) return;
  alles = { ...alles, [d.ruimte]: samengevoegd };
  schrijfLokaal();
  if (d.ruimte === ruimte) melden();
});

abonneerVlaggen(() => melden());

export function werkstaatContinuiteitActief(): boolean {
  return !isAnonScope(scope) && Boolean(server) && vlagNu(WERKSTAAT_VLAG, false);
}

export const werkstaatDeelNu = (): WerkstaatDeel => alles[ruimte];
export const werkstaatScopeNu = (): string => scope;
export const werkstaatRuimteNu = (): MenuRuimte => ruimte;

export function abonneerWerkstaat(fn: () => void): () => void {
  luisteraars.add(fn);
  return () => {
    luisteraars.delete(fn);
  };
}

export function useWerkstaatDeel(): WerkstaatDeel {
  return useSyncExternalStore(abonneerWerkstaat, werkstaatDeelNu, werkstaatDeelNu);
}

export function werkstaatScope(nieuw: string | null | undefined): void {
  const s = normaliseerScope(nieuw);
  if (s === scope) return;
  wisWachtTimers();
  ontsleuteldeConceptenGeheugen.gebruiker = {};
  ontsleuteldeConceptenGeheugen.technisch = {};
  scope = s;
  schrijfScopeHint(s);
  alles = leesLokaal(s);
  melden();
}

export function werkstaatRuimte(nieuw: MenuRuimte): void {
  if (nieuw === ruimte) return;
  ruimte = nieuw;
  melden();
  if (nieuw === 'technisch' && werkstaatContinuiteitActief()) {
    void haalWerkstaatVanServer('technisch');
  }
}

export function werkstaatVanServer(raw: unknown, ctx: ServerCtx): void {
  const volgendeScope = ctx?.scope ? String(ctx.scope) : 'anon';
  werkstaatScope(volgendeScope);
  server = isAnonScope(volgendeScope) ? null : ctx;
  zorgSpoelLuisteraars();
  if (!server || isAnonScope(scope)) return;
  if (raw !== undefined && raw !== null) {
    const vanServer = normaliseerWerkstaatDeel(raw);
    const samengevoegd = samenvoegenWerkstaatDeel(alles.gebruiker, vanServer);
    const veranderd = JSON.stringify(samengevoegd) !== JSON.stringify(alles.gebruiker);
    if (veranderd) {
      alles = { ...alles, gebruiker: samengevoegd };
      schrijfLokaal();
      if (ruimte === 'gebruiker') melden();
    }
    if (Object.keys(samengevoegd.concepten).length > 0 && vlagNu(WERKSTAAT_VLAG, false)) {
      void haalWerkstaatVanServer('gebruiker');
    }
  }
  if (ruimte === 'technisch' && vlagNu(WERKSTAAT_VLAG, false)) {
    void haalWerkstaatVanServer('technisch');
  }
}

export async function haalWerkstaatVanServer(doel: MenuRuimte = ruimte): Promise<void> {
  if (!server || isAnonScope(scope) || typeof window === 'undefined') return;
  if (doel === 'technisch') {
    if (techBezig || Date.now() < (techCooldown.get(scope) || 0)) return;
    techBezig = true;
  }
  const s = scope;
  const ctx = server;
  try {
    const r = await api.post(
      '/api/owner/ui/werkstaat',
      { service: ctx.service, tabContext: ecosystemTabContext(), sourceOrigin: location.origin, ruimte: doel },
      { achtergrond: true },
    );
    if (scope !== s) return;
    if (doel === 'technisch') techCooldown.delete(s);
    const d = (r.data || {}) as {
      werkstaat?: unknown;
      ontsleuteldeConcepten?: Record<string, { tekst?: unknown; op?: unknown }>;
    };
    if (d.ontsleuteldeConcepten && typeof d.ontsleuteldeConcepten === 'object') {
      const schoon: Record<string, { tekst: string; op: number }> = {};
      for (const [k, v] of Object.entries(d.ontsleuteldeConcepten)) {
        if (v && typeof v.tekst === 'string' && typeof v.op === 'number') {
          schoon[k] = { tekst: v.tekst, op: v.op };
        }
      }
      ontsleuteldeConceptenGeheugen[doel] = { ...ontsleuteldeConceptenGeheugen[doel], ...schoon };
    }
    if (d.werkstaat) {
      const samengevoegd = samenvoegenWerkstaatDeel(alles[doel], normaliseerWerkstaatDeel(d.werkstaat));
      if (JSON.stringify(samengevoegd) !== JSON.stringify(alles[doel])) {
        alles = { ...alles, [doel]: samengevoegd };
        schrijfLokaal();
        if (doel === ruimte) melden();
      }
    }
  } catch (err) {
    const e = err as { status?: number; response?: { status?: number } } | null;
    if (doel === 'technisch' && (e?.status === 403 || e?.response?.status === 403)) {
      techCooldown.set(s, Date.now() + TECH_COOLDOWN_MS);
    }
  } finally {
    if (doel === 'technisch') techBezig = false;
  }
}

function bouwOpslagLichaam(ctx: NonNullable<ServerCtx>, doel: MenuRuimte) {
  const patch = openstaandePatches[doel];
  const concepten = openstaandeConcepten[doel];
  openstaandePatches[doel] = null;
  openstaandeConcepten[doel] = {};
  const heeftPatch = Boolean(patch);
  const heeftConcepten = Object.keys(concepten).length > 0;
  if (!heeftPatch && !heeftConcepten) return null;
  return {
    service: ctx.service,
    tabContext: ecosystemTabContext(),
    sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
    ruimte: doel,
    ...(heeftPatch ? { werkstaat: patch } : {}),
    ...(heeftConcepten ? { conceptInvoer: concepten } : {}),
  };
}

export function spoelWerkstaatNu(): void {
  if (typeof window === 'undefined' || !server || isAnonScope(scope)) return;
  if (!vlagNu(WERKSTAAT_VLAG, false)) return;
  const ctx = server;
  for (const doel of ['gebruiker', 'technisch'] as const) {
    const sl = `${scope}|${doel}`;
    const t = wachtTimers.get(sl);
    if (t !== undefined) {
      window.clearTimeout(t);
      wachtTimers.delete(sl);
    }
    const lichaam = bouwOpslagLichaam(ctx, doel);
    if (!lichaam) continue;
    if (typeof fetch === 'function') {
      void fetch('/api/owner/ui/werkstaat/save', {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lichaam),
      }).catch(() => undefined);
    } else {
      void api.post('/api/owner/ui/werkstaat/save', lichaam).catch(() => undefined);
    }
  }
}

let spoelGeinstalleerd = false;
function zorgSpoelLuisteraars(): void {
  if (spoelGeinstalleerd || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  spoelGeinstalleerd = true;
  window.addEventListener('pagehide', spoelWerkstaatNu);
  window.addEventListener('mr:voor-navigatie', spoelWerkstaatNu);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') spoelWerkstaatNu();
    });
  }
}

function planServerOpslag(doel: MenuRuimte): void {
  if (typeof window === 'undefined' || !server || isAnonScope(scope)) return;
  if (!vlagNu(WERKSTAAT_VLAG, false)) return;
  zorgSpoelLuisteraars();
  const s = scope;
  const ctx = server;
  const sl = `${s}|${doel}`;
  const bestaand = wachtTimers.get(sl);
  if (bestaand !== undefined) window.clearTimeout(bestaand);
  wachtTimers.set(
    sl,
    window.setTimeout(() => {
      wachtTimers.delete(sl);
      if (!server || scope !== s || isAnonScope(scope)) return;
      const lichaam = bouwOpslagLichaam(ctx, doel);
      if (!lichaam) return;
      void api
        .post('/api/owner/ui/werkstaat/save', lichaam, { achtergrond: true })
        .then((resp) => {
          if (scope !== s) return;
          const d = (resp.data || {}) as {
            werkstaat?: unknown;
            ontsleuteldeConcepten?: Record<string, { tekst?: unknown; op?: unknown }>;
          };
          if (d.ontsleuteldeConcepten && typeof d.ontsleuteldeConcepten === 'object') {
            for (const [k, v] of Object.entries(d.ontsleuteldeConcepten)) {
              if (v && typeof v.tekst === 'string' && typeof v.op === 'number') {
                ontsleuteldeConceptenGeheugen[doel][k] = { tekst: v.tekst, op: v.op };
              }
            }
          }
          if (d.werkstaat) {
            const samengevoegd = samenvoegenWerkstaatDeel(alles[doel], normaliseerWerkstaatDeel(d.werkstaat));
            if (JSON.stringify(samengevoegd) !== JSON.stringify(alles[doel])) {
              alles = { ...alles, [doel]: samengevoegd };
              schrijfLokaal();
              if (doel === ruimte) melden();
            }
          }
        })
        .catch(() => undefined);
    }, 400),
  );
}

function pasLokaleDeltaToe(doel: MenuRuimte, patch: Partial<WerkstaatDeel>): void {
  if (isAnonScope(scope)) return;
  const samengevoegd = samenvoegenWerkstaatDeel(alles[doel], patch);
  if (JSON.stringify(samengevoegd) === JSON.stringify(alles[doel])) return;
  alles = { ...alles, [doel]: samengevoegd };
  schrijfLokaal();
  openstaandePatches[doel] = openstaandePatches[doel]
    ? samenvoegenWerkstaatDeel(
        samenvoegenWerkstaatDeel(leegWerkstaatDeel(), openstaandePatches[doel]),
        patch,
      )
    : patch;
  if (doel === ruimte) melden();
  try {
    kanaal?.postMessage({ scope, ruimte: doel, deel: samengevoegd });
  } catch {
    /* geen BroadcastChannel */
  }
  planServerOpslag(doel);
}

export function zetWerkstaatSubmenu(dienstId: string, open: boolean, doel: MenuRuimte = ruimte): void {
  if (isAnonScope(scope)) return;
  const nu = Date.now();
  pasLokaleDeltaToe(doel, {
    op: nu,
    submenus: { [dienstId]: { open, op: nu } },
  });
}

export function zetWerkstaatSchakelaar(sleutel: string, w: WerkstaatWaarde, doel: MenuRuimte = ruimte): void {
  if (isAnonScope(scope)) return;
  const nu = Date.now();
  pasLokaleDeltaToe(doel, {
    op: nu,
    schakelaars: { [sleutel]: { w, op: nu } },
  });
}

export function zetWerkstaatLaatstePlek(
  plek: Omit<WerkstaatLaatstePlek, 'op'> & { op?: number },
  doel: MenuRuimte = ruimte,
): void {
  if (isAnonScope(scope)) return;
  const nu = plek.op && plek.op > 0 ? plek.op : Date.now();
  pasLokaleDeltaToe(doel, {
    op: nu,
    laatstePlek: {
      dienst: plek.dienst,
      pad: plek.pad,
      scrollY: Math.max(0, Math.min(200_000, Math.round(Number(plek.scrollY) || 0))),
      ...(plek.anker ? { anker: plek.anker } : {}),
      op: nu,
    },
  });
}

export function bewaarWerkstaatConcept(sleutel: string, tekst: string, doel: MenuRuimte = ruimte): void {
  if (!vlagNu(WERKSTAAT_VLAG, false) || isAnonScope(scope) || !server) return;
  const nu = Date.now();
  const schoonTekst = tekst.slice(0, 16_000);
  if (!schoonTekst.trim()) {
    delete ontsleuteldeConceptenGeheugen[doel][sleutel];
  } else {
    ontsleuteldeConceptenGeheugen[doel][sleutel] = { tekst: schoonTekst, op: nu };
  }
  openstaandeConcepten[doel] = {
    ...openstaandeConcepten[doel],
    [sleutel]: { tekst: schoonTekst, op: nu },
  };
  planServerOpslag(doel);
}

export function leesWerkstaatConcept(sleutel: string, doel: MenuRuimte = ruimte): { tekst: string; op: number } | null {
  if (!vlagNu(WERKSTAAT_VLAG, false) || isAnonScope(scope)) return null;
  const hit = ontsleuteldeConceptenGeheugen[doel][sleutel];
  if (!hit || !hit.tekst.trim()) return null;
  return hit;
}

/** React-hook voor blijvende schakelaars, filters en uitklapvoorkeuren over subdomeinen en apparaten heen.
 *  Lokaal geheugen + localStorage + BroadcastChannel werken altijd voor aangemelde gebruikers; netwerksynchronisatie loopt zodra WERKSTAAT_VLAG aan staat. */
export function useBlijvendeStaat<T extends WerkstaatWaarde>(
  sleutel: string,
  standaard: T,
): readonly [T, (volgende: T | ((vorige: T) => T)) => void] {
  const deel = useWerkstaatDeel();
  const lokaalActief = !isAnonScope(scope);
  const opgeslagen = lokaalActief ? deel.schakelaars[sleutel]?.w : undefined;
  const waarde = (opgeslagen !== undefined && typeof opgeslagen === typeof standaard ? opgeslagen : standaard) as T;
  const zet = useCallback(
    (volgende: T | ((vorige: T) => T)) => {
      const huidig = (werkstaatDeelNu().schakelaars[sleutel]?.w ?? standaard) as T;
      const nieuw = typeof volgende === 'function' ? (volgende as (v: T) => T)(huidig) : volgende;
      zetWerkstaatSchakelaar(sleutel, nieuw);
    },
    [sleutel, standaard],
  );
  return [waarde, zet] as const;
}

/** Alleen voor tests. */
export function __werkstaatReset(): void {
  wisWachtTimers();
  ontsleuteldeConceptenGeheugen.gebruiker = {};
  ontsleuteldeConceptenGeheugen.technisch = {};
  techCooldown.clear();
  techBezig = false;
  scope = 'anon';
  ruimte = 'gebruiker';
  server = null;
  alles = standaardWerkstaatRuimtes();
  melden();
}
