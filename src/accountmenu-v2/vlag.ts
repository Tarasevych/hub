// Меню облікового запису v2 (прапорець `accountmenu-v2`). Делегує до спільної проміжної пам’яті functievlag-lezen.
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const ACCOUNTMENU_V2_VLAG = 'accountmenu-v2';
const OPSLAG = `mr-vlag:${ACCOUNTMENU_V2_VLAG}`;

function leesHint(): boolean {
  try {
    return sessionStorage.getItem(OPSLAG) === '1';
  } catch {
    return false;
  }
}

export async function laadAccountmenuV2Vlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  if (m.has(ACCOUNTMENU_V2_VLAG)) {
    const v = m.get(ACCOUNTMENU_V2_VLAG)?.value === true;
    try {
      sessionStorage.setItem(OPSLAG, v ? '1' : '0');
    } catch { /* сховище сеансу недоступне */ }
    return v;
  }
  return false;
}

export function useAccountmenuV2(): boolean {
  const { aan, klaar } = useVlagStaat(ACCOUNTMENU_V2_VLAG, false);
  if (!klaar) {
    return vlaggenBekend() ? vlagNu(ACCOUNTMENU_V2_VLAG, false) : leesHint();
  }
  return aan;
}

/** Підказка маленького аватара: ім'я, адреса та (за наявності кількох) кількість інших збережених облікових записів. */
export function avatarTip(lang: 'uk' | 'nl', naam: string, email: string, anderen: number): string {
  const regels = [naam && naam !== email ? naam : '', email].filter(Boolean);
  if (anderen > 0) regels.push(lang === 'uk' ? `Ще облікових записів: ${anderen} — натисніть, щоб перемкнутися` : `Nog ${anderen} account(s) — klik om te wisselen`);
  return regels.join('\n');
}
