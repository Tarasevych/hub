// Vlag `integraties-catalogus-v2` (UI-013, migratie 0180, standaard UIT) — delegeert aan `functievlag-lezen`.
// Fout of geen antwoord = UIT = de huidige catalogus.
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const CATALOGUS_VLAG = 'integraties-catalogus-v2';
const SLEUTEL = `mr-vlag:${CATALOGUS_VLAG}`;

function leesHint(): boolean | null {
  try {
    const c = sessionStorage.getItem(SLEUTEL);
    return c === '1' ? true : c === '0' ? false : null;
  } catch {
    return null;
  }
}

export async function laadCatalogusVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(CATALOGUS_VLAG)?.value === true;
  if (m.has(CATALOGUS_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* geen opslag */ }
  }
  return aan;
}

/** null = nog onbekend (dan niets wisselen), anders de vlagwaarde. */
export function useCatalogusV2(): boolean | null {
  const { aan, klaar } = useVlagStaat(CATALOGUS_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(CATALOGUS_VLAG, false) : leesHint();
  return aan;
}
