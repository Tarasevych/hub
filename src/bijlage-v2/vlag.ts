// Bijlageviewer v2 (vlag `bijlage-viewer-v2`, standaard UIT). Zonder vlag: precies de oude werkbank en de oude PDF-balk.
// Delegeert aan de centrale vlagcache `functievlag-lezen`.
import { createContext, useContext } from 'react';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const BIJLAGE_V2_VLAG = 'bijlage-viewer-v2';
export const BijlageV2Context = createContext(false);
export const useBijlageV2 = () => useContext(BijlageV2Context);

/** Voorkeuren (alleen weergave, geen gegevens): per apparaat in localStorage. */
export type PdfVoorkeur = { fit: 'width' | 'page' | 'actual'; zoom: number; balkIngeklapt: boolean };
const SLEUTEL = 'mr-bijlage-v2-weergave';
export const leesVoorkeur = (): PdfVoorkeur => {
  try {
    const v = JSON.parse(localStorage.getItem(SLEUTEL) || '{}');
    const fit = v.fit === 'page' || v.fit === 'actual' ? v.fit : 'width';
    const zoom = Number.isFinite(v.zoom) && v.zoom >= 0.25 && v.zoom <= 4 ? v.zoom : 1;
    return { fit, zoom, balkIngeklapt: v.balkIngeklapt === true };
  } catch { return { fit: 'width', zoom: 1, balkIngeklapt: false }; }
};
export const schrijfVoorkeur = (deel: Partial<PdfVoorkeur>) => {
  try { localStorage.setItem(SLEUTEL, JSON.stringify({ ...leesVoorkeur(), ...deel })); } catch { /* privé-modus: niet bewaren */ }
};

const OPSLAG = `mr-vlag:${BIJLAGE_V2_VLAG}`;
function leesHint(): boolean {
  try { return sessionStorage.getItem(OPSLAG) === '1'; } catch { return false; }
}

export async function laadBijlageV2Vlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(BIJLAGE_V2_VLAG)?.value === true;
  if (m.has(BIJLAGE_V2_VLAG)) {
    try { sessionStorage.setItem(OPSLAG, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

export function useBijlageV2Vlag(): boolean {
  const { aan, klaar } = useVlagStaat(BIJLAGE_V2_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(BIJLAGE_V2_VLAG, false) : leesHint();
  return aan;
}
