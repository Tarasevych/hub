// Прапорець `aanmeldmethoden-vnext` (міграція 0198) — зафіксовано як єдину панель вкладки «Способи входу» (OPRUIM-001).
// Vlag `aanmeldmethoden-vnext` (migratie 0198) — vastgezet als het enige paneel op het tabblad «Aanmeldmethoden».
import { AANMELD_VLAG } from '../../shared/aanmeld-vnext-model';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

const SLEUTEL = `mr-vlag:${AANMELD_VLAG}`;

function leesHint(): boolean {
  try {
    return sessionStorage.getItem(SLEUTEL) === '1';
  } catch {
    return false;
  }
}

export async function laadAanmeldVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(AANMELD_VLAG)?.value === true;
  if (m.has(AANMELD_VLAG)) {
    try {
      sessionStorage.setItem(SLEUTEL, aan ? '1' : '0');
    } catch { /* без сховища сеансу */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } voor ToegangslaagWeergave. */
export function useAanmeldVnextStaat(): { aan: boolean; klaar: boolean } {
  const s1 = useVlagStaat(AANMELD_VLAG, false);
  if (!s1.klaar) {
    if (vlaggenBekend()) {
      return { aan: vlagNu(AANMELD_VLAG, false), klaar: true };
    }
    return { aan: leesHint(), klaar: false };
  }
  return { aan: s1.aan, klaar: true };
}

/** true, щойно прапорець увімкнено; реактивно оновлюється зі спільної пам'яті. */
export function useAanmeldVnext(): boolean {
  return useAanmeldVnextStaat().aan;
}
