export const STANDAARD_RIJ_HOOGTE_PX = 22;
export const STANDAARD_OVERSCAN = 8;
export const STANDAARD_PREVIEW_AANTAL = 12;

export type VirtueelVensterOpties = {
  totaalRegels: number;
  scrollTopPx: number;
  viewportHoogtePx: number;
  rijHoogtePx?: number;
  overscan?: number;
};

export type VirtueelVensterResultaat = {
  startIdx: number;
  eindIdx: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  totaalHoogtePx: number;
  zichtbaarAantal: number;
};

export function berekenVirtueelVenster(opties: VirtueelVensterOpties): VirtueelVensterResultaat {
  const totaalRegels = Math.max(0, Math.trunc(Number(opties.totaalRegels) || 0));
  const rijHoogtePx = Math.max(
    12,
    typeof opties.rijHoogtePx === 'number' && Number.isFinite(opties.rijHoogtePx) && opties.rijHoogtePx > 0
      ? opties.rijHoogtePx
      : STANDAARD_RIJ_HOOGTE_PX,
  );
  const overscan = Math.max(
    0,
    typeof opties.overscan === 'number' && Number.isFinite(opties.overscan)
      ? Math.trunc(opties.overscan)
      : STANDAARD_OVERSCAN,
  );
  const viewportHoogtePx = Math.max(
    rijHoogtePx,
    typeof opties.viewportHoogtePx === 'number' && Number.isFinite(opties.viewportHoogtePx) && opties.viewportHoogtePx > 0
      ? opties.viewportHoogtePx
      : rijHoogtePx * 10,
  );

  if (totaalRegels === 0) {
    return {
      startIdx: 0,
      eindIdx: 0,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totaalHoogtePx: 0,
      zichtbaarAantal: 0,
    };
  }

  const totaalHoogtePx = totaalRegels * rijHoogtePx;
  const maxScrollTop = Math.max(0, totaalHoogtePx - viewportHoogtePx);
  const rawScroll = Number(opties.scrollTopPx);
  const scrollTopPx = Number.isFinite(rawScroll) ? Math.max(0, Math.min(maxScrollTop, rawScroll)) : 0;

  const zichtbaarStart = Math.floor(scrollTopPx / rijHoogtePx);
  const zichtbaarEind = Math.min(totaalRegels, Math.ceil((scrollTopPx + viewportHoogtePx) / rijHoogtePx));

  const startIdx = Math.max(0, zichtbaarStart - overscan);
  const eindIdx = Math.min(totaalRegels, zichtbaarEind + overscan);
  const topSpacerPx = startIdx * rijHoogtePx;
  const bottomSpacerPx = Math.max(0, (totaalRegels - eindIdx) * rijHoogtePx);

  return {
    startIdx,
    eindIdx,
    topSpacerPx,
    bottomSpacerPx,
    totaalHoogtePx,
    zichtbaarAantal: Math.max(0, eindIdx - startIdx),
  };
}

export type PreviewSelectieResultaat<T> = {
  regels: T[];
  overgeslagen: number;
  heeftFoutenBuitenStaart: boolean;
};

export function kiesTerminalPreviewRegels<T extends { lvl?: string }>(
  regels: readonly T[],
  aantal = STANDAARD_PREVIEW_AANTAL,
): PreviewSelectieResultaat<T> {
  const limiet = Math.max(1, Math.trunc(aantal) || STANDAARD_PREVIEW_AANTAL);
  if (regels.length <= limiet) {
    return {
      regels: [...regels],
      overgeslagen: 0,
      heeftFoutenBuitenStaart: false,
    };
  }

  const staartStart = regels.length - limiet;
  const eerdereFouten: number[] = [];
  for (let i = 0; i < staartStart; i++) {
    const lvl = regels[i]?.lvl;
    if (lvl === 'error' || lvl === 'warn') {
      eerdereFouten.push(i);
    }
  }

  if (eerdereFouten.length === 0) {
    return {
      regels: regels.slice(staartStart),
      overgeslagen: staartStart,
      heeftFoutenBuitenStaart: false,
    };
  }

  const extraFoutIndices = eerdereFouten.slice(-Math.min(3, Math.max(1, Math.floor(limiet / 4))));
  const staartCap = Math.max(1, limiet - extraFoutIndices.length);
  const gekozenIndices = new Set<number>(extraFoutIndices);
  for (let i = Math.max(0, regels.length - staartCap); i < regels.length; i++) {
    gekozenIndices.add(i);
  }
  const gesorteerd = Array.from(gekozenIndices).sort((a, b) => a - b);
  return {
    regels: gesorteerd.map((idx) => regels[idx]),
    overgeslagen: Math.max(0, regels.length - gesorteerd.length),
    heeftFoutenBuitenStaart: eerdereFouten.length > extraFoutIndices.length,
  };
}

export function filterTerminalRegels<
  T extends { text?: string; rawText?: string; tag?: string; lvl?: string; nr?: number },
>(
  regels: readonly T[],
  zoek: string,
  niveauFilter: 'all' | 'error' | 'warn' = 'all',
  toonOrigineel = false,
): T[] {
  const q = String(zoek || '').trim().toLowerCase();
  if (!q && niveauFilter === 'all') {
    return regels as T[];
  }
  const uit: T[] = [];
  for (let i = 0; i < regels.length; i++) {
    const r = regels[i];
    if (niveauFilter === 'error' && r.lvl !== 'error') continue;
    if (niveauFilter === 'warn' && r.lvl !== 'warn' && r.lvl !== 'error') continue;
    if (q) {
      const tekst = (toonOrigineel && r.rawText ? r.rawText : r.text || r.rawText || '').toLowerCase();
      const tag = (r.tag || '').toLowerCase();
      const nrStr = r.nr != null ? String(r.nr) : '';
      if (!tekst.includes(q) && !tag.includes(q) && !nrStr.includes(q)) continue;
    }
    uit.push(r);
  }
  return uit;
}
