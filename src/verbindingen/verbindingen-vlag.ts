// Vlag `verbindingen-centrum-v2` (UI-003, migratie 0151, standaard UIT) — delegeert aan `functievlag-lezen`.
// Fout of geen antwoord = UIT = de huidige accountspagina.
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const VERBINDINGEN_VLAG = 'verbindingen-centrum-v2';
const SLEUTEL = `mr-vlag:${VERBINDINGEN_VLAG}`;

function leesHint(): boolean | null {
  try {
    const c = sessionStorage.getItem(SLEUTEL);
    return c === '1' ? true : c === '0' ? false : null;
  } catch {
    return null;
  }
}

export async function laadVerbindingenVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(VERBINDINGEN_VLAG)?.value === true;
  if (m.has(VERBINDINGEN_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } zonder flits voor CloudVnextWissel. */
export function useVerbindingenV2Staat(): { aan: boolean; klaar: boolean } {
  return useVlagStaat(VERBINDINGEN_VLAG, false);
}

/** null = nog onbekend (dan niets wisselen), anders de vlagwaarde. */
export function useVerbindingenV2(): boolean | null {
  const { aan, klaar } = useVlagStaat(VERBINDINGEN_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(VERBINDINGEN_VLAG, false) : leesHint();
  return aan;
}
