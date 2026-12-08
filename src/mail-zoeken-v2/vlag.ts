// Vlag `mail-zoeken-v2` (UI-009, standaard UIT): delegeert aan `functievlag-lezen`.
// Fout of geen antwoord = UIT = precies het oude filterpaneel en «Ще умови».
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const MAIL_ZOEKEN_V2_VLAG = 'mail-zoeken-v2';
const OPSLAG = `mr-vlag:${MAIL_ZOEKEN_V2_VLAG}`;

function leesHint(): boolean {
  try { return sessionStorage.getItem(OPSLAG) === '1'; } catch { return false; }
}

export async function laadMailZoekenV2Vlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(MAIL_ZOEKEN_V2_VLAG)?.value === true;
  if (m.has(MAIL_ZOEKEN_V2_VLAG)) {
    try { sessionStorage.setItem(OPSLAG, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

export function useMailZoekenV2(): boolean {
  const { aan, klaar } = useVlagStaat(MAIL_ZOEKEN_V2_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(MAIL_ZOEKEN_V2_VLAG, false) : leesHint();
  return aan;
}
