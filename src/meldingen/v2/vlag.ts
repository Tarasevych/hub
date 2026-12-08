// Vlag `meldingen-v2` (standaard UIT): delegeert aan `functievlag-lezen`. Fout of geen antwoord = UIT = het oude paneel.
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../../functievlag-lezen';

export const MELDINGEN_V2_VLAG = 'meldingen-v2';
const OPSLAG = `mr-vlag:${MELDINGEN_V2_VLAG}`;

function leesHint(): boolean {
  try { return sessionStorage.getItem(OPSLAG) === '1'; } catch { return false; }
}

export async function laadMeldingenV2Vlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(MELDINGEN_V2_VLAG)?.value === true;
  if (m.has(MELDINGEN_V2_VLAG)) {
    try { sessionStorage.setItem(OPSLAG, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } voor MeldingenPortaal. */
export function useMeldingenV2Staat(): { aan: boolean; klaar: boolean } {
  return useVlagStaat(MELDINGEN_V2_VLAG, false);
}

export function useMeldingenV2(): boolean {
  const { aan, klaar } = useVlagStaat(MELDINGEN_V2_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(MELDINGEN_V2_VLAG, false) : leesHint();
  return aan;
}

export const meldingenV2Nu = () => (vlaggenBekend() ? vlagNu(MELDINGEN_V2_VLAG, false) : leesHint());
