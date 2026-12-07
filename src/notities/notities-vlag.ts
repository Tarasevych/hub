// Vlag `notities-vnext` (standaard UIT, migratie 0127): delegeert aan `functievlag-lezen`.
// Fout of geen antwoord = UIT = precies de oude pagina (src/HubNotities.tsx).
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const NOTITIES_VNEXT_VLAG = 'notities-vnext';
const OPSLAG = `mr-vlag:${NOTITIES_VNEXT_VLAG}`;

function leesHint(): boolean {
  try { return sessionStorage.getItem(OPSLAG) === '1'; } catch { return false; }
}

export async function laadNotitiesVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(NOTITIES_VNEXT_VLAG)?.value === true;
  if (m.has(NOTITIES_VNEXT_VLAG)) {
    try { sessionStorage.setItem(OPSLAG, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } zonder oud->nieuw flits voor HubNotities. */
export function useNotitiesVnextStaat(): { aan: boolean; klaar: boolean } {
  return useVlagStaat(NOTITIES_VNEXT_VLAG, false);
}

export function useNotitiesVnext(): boolean {
  const { aan, klaar } = useVlagStaat(NOTITIES_VNEXT_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(NOTITIES_VNEXT_VLAG, false) : leesHint();
  return aan;
}
