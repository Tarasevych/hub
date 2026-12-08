// Прапорець `aanmeldmethoden-vnext` (міграція 0198) та взаємосумісний `aanmeldmethoden-kaart-v2` (міграція 0321).
// Делегує до центральної проміжної пам'яті `functievlag-lezen` без окремих запитів OFREP.
import { AANMELD_VLAG } from '../../shared/aanmeld-vnext-model';
import { AANMELDMETHODEN_KAART_V2_VLAG } from '../aanmeldmethoden-v2/vlag';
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
  const aan = m.get(AANMELD_VLAG)?.value === true || m.get(AANMELDMETHODEN_KAART_V2_VLAG)?.value === true;
  if (m.has(AANMELD_VLAG) || m.has(AANMELDMETHODEN_KAART_V2_VLAG)) {
    try {
      sessionStorage.setItem(SLEUTEL, aan ? '1' : '0');
    } catch { /* без сховища сеансу */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } zonder oud->nieuw flits voor ToegangslaagWeergave. */
export function useAanmeldVnextStaat(): { aan: boolean; klaar: boolean } {
  const s1 = useVlagStaat(AANMELD_VLAG, false);
  const s2 = useVlagStaat(AANMELDMETHODEN_KAART_V2_VLAG, false);
  if (!s1.klaar && !s2.klaar) {
    if (vlaggenBekend()) {
      return { aan: vlagNu(AANMELD_VLAG, false) || vlagNu(AANMELDMETHODEN_KAART_V2_VLAG, false), klaar: true };
    }
    return { aan: leesHint(), klaar: false };
  }
  return { aan: s1.aan || s2.aan, klaar: true };
}

/** true, щойно прапорець увімкнено; реактивно оновлюється зі спільної пам'яті без блимання. */
export function useAanmeldVnext(): boolean {
  return useAanmeldVnextStaat().aan;
}
