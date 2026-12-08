// Vlag `afstemming-vnext` (standaard UIT, migratie 0197): delegeert aan `functievlag-lezen`.
import { AFSTEMMING_VLAG } from '../../shared/afstemming-model';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

const SLEUTEL = `mr-vlag:${AFSTEMMING_VLAG}`;

function leesHint(): boolean {
  try {
    return sessionStorage.getItem(SLEUTEL) === '1';
  } catch {
    return false;
  }
}

export async function laadAfstemmingVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(AFSTEMMING_VLAG)?.value === true;
  if (m.has(AFSTEMMING_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } zonder oud->nieuw flits voor AfstemmingWissel. */
export function useAfstemmingVnextStaat(): { aan: boolean; klaar: boolean } {
  return useVlagStaat(AFSTEMMING_VLAG, false);
}

/** true zodra de vlag aan staat; gebruikt centrale vlagcache. */
export function useAfstemmingVnext(): boolean {
  const { aan, klaar } = useVlagStaat(AFSTEMMING_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(AFSTEMMING_VLAG, false) : leesHint();
  return aan;
}
