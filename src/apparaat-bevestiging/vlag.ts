// Прапорець `apparaat-bevestiging-v1` (міграція 0204): делегує до `functievlag-lezen` без окремих запитів OFREP.
import { APPARAAT_VLAG } from '../../shared/apparaat-bevestiging/model';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

const SLEUTEL = `mr-vlag:${APPARAAT_VLAG}`;

function leesHint(): boolean {
  try {
    return sessionStorage.getItem(SLEUTEL) === '1';
  } catch {
    return false;
  }
}

export async function laadApparaatVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(APPARAAT_VLAG)?.value === true;
  if (m.has(APPARAAT_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* без сховища сеансу */ }
  }
  return aan;
}

export function useApparaatVlag(): boolean {
  const { aan, klaar } = useVlagStaat(APPARAAT_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(APPARAAT_VLAG, false) : leesHint();
  return aan;
}
