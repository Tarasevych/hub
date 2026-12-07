// Прапорці служби «Фото» (`foto-dienst`, `menu-kalender-foto-eigen`, `foto-google-drive-v1`):
// делегує до центрального сховища `functievlag-lezen` без окремих запитів OFREP.
import { useEffect } from 'react';
import { laadVlaggen, useVlagStaat, vlaggenBekend, vlagNu } from '../functievlag-lezen';

export const FOTO_VLAG = 'foto-dienst';
export const MENU_VLAG = 'menu-kalender-foto-eigen';
export const FOTO_DRIVE_VLAG = 'foto-google-drive-v1';
export const FOTO_VLAG_EVENT = 'mr:foto-vlaggen';
const sleutel = (v: string) => `mr-vlag:${v}`;

export function vlagGecachet(v: string): boolean {
  if (vlaggenBekend()) return vlagNu(v, false);
  try { return sessionStorage.getItem(sleutel(v)) === '1'; } catch { return false; }
}

export async function laadVlag(v: string, opnieuw = false): Promise<boolean> {
  const m = await laadVlaggen(opnieuw);
  const aan = m.get(v)?.value === true;
  if (m.has(v)) {
    let vorig: string | null = null;
    try { vorig = sessionStorage.getItem(sleutel(v)); } catch { /* проміжне сховище недоступне */ }
    const nieuw = aan ? '1' : '0';
    try { sessionStorage.setItem(sleutel(v), nieuw); } catch { /* проміжне сховище недоступне */ }
    if (opnieuw || nieuw !== vorig) {
      try { window.dispatchEvent(new CustomEvent(FOTO_VLAG_EVENT)); } catch { /* поза оглядачем */ }
    }
  }
  return aan;
}

/** Synchroon (voor het menu): moet deze pagina verborgen worden? Alleen de drie pagina's van UI-002 worden hier geraakt. */
export function paginaVerborgen(dienst: string, pagina: string): boolean {
  if (dienst === 'hub' && pagina === 'photos') return !(vlagGecachet(FOTO_VLAG) || vlagGecachet(MENU_VLAG));
  if (dienst === 'cloud' && (pagina === 'calendar' || pagina === 'photos')) return vlagGecachet(MENU_VLAG);
  return false;
}

/** Waar moet een oud adres heen? null = blijven. cloud/calendar → hub/calendar, cloud/photos → hub/photos (alleen met de menuvlag). */
export function doorverwijzing(dienst: string, pagina: string, menuAan: boolean): { dienst: 'hub'; pagina: 'calendar' | 'photos' } | null {
  if (!menuAan || dienst !== 'cloud') return null;
  try { if (new URLSearchParams(location.search).get('kiezer') === '1') return null; } catch { /* geen location (server/test) */ }
  if (pagina === 'calendar') return { dienst: 'hub', pagina: 'calendar' };
  if (pagina === 'photos') return { dienst: 'hub', pagina: 'photos' };
  return null;
}

export function useFotoVlaggen(): { foto: boolean; menu: boolean } {
  const f = useVlagStaat(FOTO_VLAG, false);
  const m = useVlagStaat(MENU_VLAG, false);
  useEffect(() => {
    if (!f.klaar && !m.klaar) return;
    try { window.dispatchEvent(new CustomEvent(FOTO_VLAG_EVENT)); } catch { /* поза оглядачем */ }
  }, [f.aan, f.klaar, m.aan, m.klaar]);
  return {
    foto: f.klaar ? f.aan : vlagGecachet(FOTO_VLAG),
    menu: m.klaar ? m.aan : vlagGecachet(MENU_VLAG),
  };
}
