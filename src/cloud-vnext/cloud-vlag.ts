// Vlag `cloud-vnext` (migratie 0130): delegeert aan `functievlag-lezen` zonder losse OFREP-aanvragen.
import { CLOUD_VNEXT_VLAG } from '../../shared/cloud-vnext-model';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

const SLEUTEL = `mr-vlag:${CLOUD_VNEXT_VLAG}`;

function leesHint(): boolean {
  try {
    return sessionStorage.getItem(SLEUTEL) === '1';
  } catch {
    return false;
  }
}

export async function laadCloudVlag(opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(CLOUD_VNEXT_VLAG)?.value === true;
  if (m.has(CLOUD_VNEXT_VLAG)) {
    try { sessionStorage.setItem(SLEUTEL, aan ? '1' : '0'); } catch { /* проміжне сховище недоступне */ }
  }
  return aan;
}

/** Synchrone toestand { aan, klaar } zonder oud->nieuw flits voor CloudVnextWissel. */
export function useCloudVnextStaat(): { aan: boolean; klaar: boolean } {
  return useVlagStaat(CLOUD_VNEXT_VLAG, false);
}

/** true коли прапорець увімкнений; використовує центральне сховище прапорців. */
export function useCloudVnext(): boolean {
  const { aan, klaar } = useVlagStaat(CLOUD_VNEXT_VLAG, false);
  if (!klaar) return vlaggenBekend() ? vlagNu(CLOUD_VNEXT_VLAG, false) : leesHint();
  return aan;
}
