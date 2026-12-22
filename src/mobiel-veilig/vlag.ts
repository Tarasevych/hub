// MOBIEL-BREEDTE-VEILIG v1 — vlag `mobiel-breedte-veilig-v1` (standaard UIT, migratie 0302).
// Gebruikt de centrale bootstrap-vlagcache `functievlag-lezen` (geen losse OFREP-poller of retry-storm).
import { useSyncExternalStore } from 'react';
// functievlag-lezen pas in de browser laden: Plek.tsx (en eenheidstests in Node zonder window) importeert deze module.

export const MOBIEL_VEILIG_VLAG = 'mobiel-breedte-veilig-v1';
export const MOBIEL_VEILIG_ATTR = 'data-mobiel-breedte-veilig';
const OPSLAG = `mr-vlag:${MOBIEL_VEILIG_VLAG}`;

const leesOpslag = (): boolean => { try { return localStorage.getItem(OPSLAG) === '1'; } catch { return false; } };
let stand = typeof window === 'undefined' ? false : leesOpslag();
const luisteraars = new Set<() => void>();

function zet(aan: boolean) {
  const wissel = aan !== stand;
  stand = aan;
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute(MOBIEL_VEILIG_ATTR, aan);
  if (wissel) luisteraars.forEach((f) => f());
}

/** Huidige stand (synchroon, voor effecten en waarnemers). */
export const mobielVeiligAan = (): boolean => stand;

/** Haalt de vlag uit de centrale vlagcache; null = nog niet bekend. */
export function vraagMobielVeilig(): Promise<boolean | null> {
  return import('../functievlag-lezen')
    .then(async ({ laadVlaggen, vlaggenBekend, vlagNu }) => {
      if (vlaggenBekend()) return vlagNu(MOBIEL_VEILIG_VLAG, false);
      const m = await laadVlaggen();
      return m.has(MOBIEL_VEILIG_VLAG) ? m.get(MOBIEL_VEILIG_VLAG)?.value === true : null;
    })
    .catch(() => null);
}

let geïnstalleerd = false;
/** Vóór de eerste weergave aanroepen (src/hoofd.tsx). Zet het attribuut meteen en synchroniseert zodra bootstrap hydrateert. */
export function installeerMobielVeilig(): void {
  if (geïnstalleerd || typeof document === 'undefined') return;
  geïnstalleerd = true;
  zet(stand);
  void import('../functievlag-lezen').then(({ abonneerVlaggen, vlaggenBekend, vlagNu }) => {
    const werkBij = () => {
      if (!vlaggenBekend()) return;
      const v = vlagNu(MOBIEL_VEILIG_VLAG, false);
      try { localStorage.setItem(OPSLAG, v ? '1' : '0'); } catch { /* geen opslag */ }
      zet(v);
    };
    werkBij();
    abonneerVlaggen(werkBij);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('mr:vlaggen-vernieuwd', werkBij);
    }
  });
}

const abonneer = (f: () => void) => { luisteraars.add(f); return () => { luisteraars.delete(f); }; };
/** React: true zodra de vlag aan staat; wisselt mee als de server een andere stand teruggeeft. */
export function useMobielVeilig(): boolean {
  return useSyncExternalStore(abonneer, mobielVeiligAan, () => false);
}
