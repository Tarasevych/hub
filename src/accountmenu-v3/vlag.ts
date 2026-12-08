// Єдине спадне меню облікового запису v3 (IDENTITEIT-008, перемикач `accountmenu-v3`).
// До першої відповіді сервера (або при мережевій відмові / анонімному стані) типово УВІМКНЕНО (STANDAARD_ACCOUNTMENU_V3 = true).
// Делегує до спільної пам'яті `functievlag-lezen` без окремих запитів OFREP.
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const ACCOUNTMENU_V3_VLAG = 'accountmenu-v3';
export const STANDAARD_ACCOUNTMENU_V3 = true;
const OPSLAG = `mr-vlag:${ACCOUNTMENU_V3_VLAG}`;

function leesHint(): boolean {
  try {
    const v = sessionStorage.getItem(OPSLAG);
    if (v === '0') return false;
    if (v === '1') return true;
    return STANDAARD_ACCOUNTMENU_V3;
  } catch {
    return STANDAARD_ACCOUNTMENU_V3;
  }
}

export async function laadAccountmenuV3Vlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.has(ACCOUNTMENU_V3_VLAG) ? m.get(ACCOUNTMENU_V3_VLAG)?.value === true : STANDAARD_ACCOUNTMENU_V3;
  try {
    sessionStorage.setItem(OPSLAG, aan ? '1' : '0');
  } catch { /* сховище сеансу недоступне */ }
  return aan;
}

export function useAccountmenuV3(): boolean {
  const { aan, klaar } = useVlagStaat(ACCOUNTMENU_V3_VLAG, STANDAARD_ACCOUNTMENU_V3);
  if (!klaar) {
    return vlaggenBekend() ? vlagNu(ACCOUNTMENU_V3_VLAG, STANDAARD_ACCOUNTMENU_V3) : leesHint();
  }
  return aan;
}
