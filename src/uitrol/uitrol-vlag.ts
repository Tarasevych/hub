// Vlag `uitrol-weergave-v2` (UI-010, migratie 0160, standaard UIT) — delegeert aan `functievlag-lezen`.
// Fout of geen antwoord = UIT = de huidige updatespagina.
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const UITROL_V2_VLAG = 'uitrol-weergave-v2';
const SLEUTEL = `mr-vlag:${UITROL_V2_VLAG}`;

function leesHint(): boolean | null {
  try {
    const c = sessionStorage.getItem(SLEUTEL);
    return c === '1' ? true : c === '0' ? false : null;
  } catch {
    return null;
  }
}

export async function laadUitrolV2Vlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(UITROL_V2_VLAG)?.value === true;
  if (m.has(UITROL_V2_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** null = nog onbekend (dan niets wisselen), anders de vlagwaarde. */
export function useUitrolV2(): boolean | null {
  const { aan, klaar } = useVlagStaat(UITROL_V2_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(UITROL_V2_VLAG, false) : leesHint();
  return aan;
}

export const UITROL_OPMERKINGEN_VLAG = 'uitrol-opmerkingen-v1';

/** UITROL-006 (міграція 0382): прапорець адміністративного чату коментарів випусків R1–R14 (типово вимкнений). */
export function useUitrolOpmerkingen(): boolean {
  const { aan, klaar } = useVlagStaat(UITROL_OPMERKINGEN_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(UITROL_OPMERKINGEN_VLAG, false) : false;
  return aan;
}

export const UITROL_RECENT_V3_VLAG = 'uitrol-recent-v3';

/** UITROL-007 (міграція 0383): повна заміна розділу «Останні розгортання» за еталоном власника (типово вимкнений). */
export function useUitrolRecentV3(): boolean {
  const { aan, klaar } = useVlagStaat(UITROL_RECENT_V3_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(UITROL_RECENT_V3_VLAG, false) : false;
  return aan;
}
