// Vlag `huis-vnext` (standaard UIT, migratie 0128): delegeert aan `functievlag-lezen`.
import { HUIS_VLAG } from '../../shared/huis-model';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

// HUIS-001 (10.11.2026): de sleutel stond hier én in shared/huis-model.ts; nu één bron (zoals cloud-vlag.ts ↔ cloud-vnext-model).
export { HUIS_VLAG };
const OPSLAG = `mr-vlag:${HUIS_VLAG}`;

function leesHint(): boolean {
  try { return sessionStorage.getItem(OPSLAG) === '1'; } catch { return false; }
}

export async function laadHuisVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(HUIS_VLAG)?.value === true;
  if (m.has(HUIS_VLAG)) {
    try { sessionStorage.setItem(OPSLAG, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } zonder oud->nieuw flits voor DomoticaWeergave. */
export function useHuisVnextStaat(): { aan: boolean; klaar: boolean } {
  return useVlagStaat(HUIS_VLAG, false);
}

export function useHuisVnext(): boolean {
  const { aan, klaar } = useVlagStaat(HUIS_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(HUIS_VLAG, false) : leesHint();
  return aan;
}
