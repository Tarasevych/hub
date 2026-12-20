// Чиста детермінована геометрія прив’язки єдиної панелі сповіщень до видимого дзвіночка в будь-якій зоні <Plek>.
// Pure, zero-DOM ankerberekening voor alle 4 zones van <Plek>, data-dock="rechts" en klemming binnen visualViewport.

export type AnkerZone = 'bovenbalk' | 'lade-kop' | 'zijbalk' | 'actiestapel';
export type DockPositie = 'links' | 'rechts' | 'boven' | 'onder';

export type BerekenPaneelPositieInvoer = {
  belRect: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null;
  paneelMaat: { breedte: number; hoogte: number };
  viewport: {
    width: number;
    height: number;
    dokBoven?: number;
    dokOnder?: number;
    dokLinks?: number;
    dokRechts?: number;
  };
  zone: AnkerZone | '' | null;
  dock?: DockPositie;
  gap?: number;
  edgeMargin?: number;
};

export type BerekenPaneelPositieUitvoer = {
  x: number;
  y: number;
  breedte: number;
  hoogte: number;
  ankerKant: 'onder' | 'boven' | 'rechts' | 'links' | 'scherm';
  pijlOffsetPx: number;
};

function klem(waarde: number, min: number, max: number): number {
  if (max <= min) return min;
  return Math.max(min, Math.min(max, waarde));
}

function bepaalEffectieveZone(
  zone: AnkerZone | '' | null,
  belRect: NonNullable<BerekenPaneelPositieInvoer['belRect']>,
  viewportHeight: number,
): AnkerZone {
  if (zone === 'bovenbalk' || zone === 'lade-kop' || zone === 'zijbalk' || zone === 'actiestapel') {
    return zone;
  }
  const belCy = belRect.top + belRect.height / 2;
  if (belCy < viewportHeight * 0.35) return 'bovenbalk';
  if (belCy > viewportHeight * 0.7) return 'actiestapel';
  return 'zijbalk';
}

export function berekenPaneelPositieBijBel(invoer: BerekenPaneelPositieInvoer): BerekenPaneelPositieUitvoer {
  const gap = Math.max(0, Math.round(invoer.gap ?? 10));
  const edgeMargin = Math.max(0, Math.round(invoer.edgeMargin ?? 8));
  const vw = Math.max(320, Math.round(invoer.viewport.width || 1280));
  const vh = Math.max(280, Math.round(invoer.viewport.height || 800));

  const minX = Math.max(0, Math.round(invoer.viewport.dokLinks ?? 0)) + edgeMargin;
  const maxX = Math.max(minX + 280, vw - Math.max(0, Math.round(invoer.viewport.dokRechts ?? 0)) - edgeMargin);
  const minY = Math.max(0, Math.round(invoer.viewport.dokBoven ?? 0)) + edgeMargin;
  const maxY = Math.max(minY + 260, vh - Math.max(0, Math.round(invoer.viewport.dokOnder ?? 0)) - edgeMargin);

  let breedte = Math.round(Math.max(240, Math.min(invoer.paneelMaat.breedte, Math.max(240, maxX - minX))));
  let hoogte = Math.round(Math.max(180, Math.min(invoer.paneelMaat.hoogte, Math.max(180, maxY - minY))));

  const belRect = invoer.belRect;
  if (!belRect || (belRect.width <= 0 && belRect.height <= 0)) {
    breedte = Math.round(Math.max(280, Math.min(breedte, Math.max(280, maxX - minX))));
    hoogte = Math.round(Math.max(260, Math.min(hoogte, Math.max(260, maxY - minY))));
    const x = Math.round(Math.max(minX, maxX - breedte));
    const y = Math.round(klem(minY + 48, minY, Math.max(minY, maxY - hoogte)));
    return {
      x,
      y,
      breedte,
      hoogte,
      ankerKant: 'scherm',
      pijlOffsetPx: Math.round(Math.max(16, breedte - 28)),
    };
  }

  const effectieveZone = bepaalEffectieveZone(invoer.zone, belRect, vh);
  const belCx = belRect.left + belRect.width / 2;
  const belCy = belRect.top + belRect.height / 2;

  let rawX = minX;
  let rawY = minY;
  let ankerKant: BerekenPaneelPositieUitvoer['ankerKant'] = 'onder';

  if (effectieveZone === 'bovenbalk' || effectieveZone === 'lade-kop') {
    const ruimteOnder = maxY - (belRect.bottom + gap);
    const ruimteBoven = belRect.top - gap - minY;
    if (ruimteOnder < hoogte && ruimteBoven > ruimteOnder) {
      ankerKant = 'boven';
      hoogte = Math.min(hoogte, Math.round(Math.max(180, ruimteBoven)));
      rawY = belRect.top - hoogte - gap;
    } else {
      ankerKant = 'onder';
      hoogte = Math.min(hoogte, Math.round(Math.max(180, ruimteOnder)));
      rawY = belRect.bottom + gap;
    }
    rawX = belCx >= vw * 0.45 ? belRect.right - breedte : belRect.left;
  } else if (effectieveZone === 'zijbalk') {
    const staatRechts = invoer.dock === 'rechts' || (!invoer.dock && belRect.left > vw * 0.55);
    if (staatRechts) {
      ankerKant = 'rechts';
      const ruimteLinksVanBel = belRect.left - gap - minX;
      breedte = Math.min(breedte, Math.round(Math.max(240, ruimteLinksVanBel)));
      rawX = belRect.left - breedte - gap;
    } else {
      ankerKant = 'links';
      const ruimteRechtsVanBel = maxX - (belRect.right + gap);
      breedte = Math.min(breedte, Math.round(Math.max(240, ruimteRechtsVanBel)));
      rawX = belRect.right + gap;
    }
    rawY = belRect.top;
  } else {
    // 'actiestapel' (rechtsonder / actiestapel)
    const ruimteBoven = belRect.top - gap - minY;
    if (ruimteBoven < 260) {
      ankerKant = 'rechts';
      const ruimteLinksVanBel = belRect.left - gap - minX;
      breedte = Math.min(breedte, Math.round(Math.max(240, ruimteLinksVanBel)));
      rawX = belRect.left - breedte - gap;
      rawY = maxY - hoogte;
    } else {
      ankerKant = 'boven';
      hoogte = Math.min(hoogte, Math.round(Math.max(180, ruimteBoven)));
      rawX = belRect.right - breedte;
      rawY = belRect.top - hoogte - gap;
    }
  }

  const x = Math.round(klem(rawX, minX, Math.max(minX, maxX - breedte)));
  const y = Math.round(klem(rawY, minY, Math.max(minY, maxY - hoogte)));

  const pijlOffsetPx =
    ankerKant === 'links' || ankerKant === 'rechts'
      ? Math.round(klem(belCy - y, 16, Math.max(16, hoogte - 16)))
      : Math.round(klem(belCx - x, 16, Math.max(16, breedte - 16)));

  return {
    x,
    y,
    breedte,
    hoogte,
    ankerKant,
    pijlOffsetPx,
  };
}
