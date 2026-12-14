// SITEBOUWER-009 (Блок 6) — неруйнівна фотостудія (рецепти, Undo/Redo, кадрування 78×305px, фокусна точка) та побудовник URL медіапроксі.
// Pure module: без Node-модулів, без DOM, без Array.prototype.at та без String.prototype.replaceAll.

export type CropPresetSoort = '1:1' | '16:9' | '9:16' | '4:3' | 'vrij';

export interface FotoCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FotoStudioRecept {
  cropPreset: CropPresetSoort;
  cropRect?: FotoCropRect;
  rotatieGraden: number;
  spiegelH: boolean;
  spiegelV: boolean;
  helderheid: number;
  contrast: number;
  verzadiging: number;
  sepia: number;
  grijstinten: number;
  focalPoint: { x: number; y: number };
}

export interface StudioHistorieStaat {
  huidig: FotoStudioRecept;
  verleden: FotoStudioRecept[];
  toekomst: FotoStudioRecept[];
}

export const CROP_PRESET_VERHOUDINGEN: Readonly<Record<CropPresetSoort, number | null>> = {
  '1:1': 1,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:3': 4 / 3,
  vrij: null,
};

export const STANDAARD_FOTO_STUDIO_RECEPT: FotoStudioRecept = {
  cropPreset: 'vrij',
  rotatieGraden: 0,
  spiegelH: false,
  spiegelV: false,
  helderheid: 100,
  contrast: 100,
  verzadiging: 100,
  sepia: 0,
  grijstinten: 0,
  focalPoint: { x: 50, y: 50 },
};

const klem = (n: number, min: number, max: number): number => {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
};

export function maakStandaardFotoStudioRecept(): FotoStudioRecept {
  return {
    ...STANDAARD_FOTO_STUDIO_RECEPT,
    focalPoint: { ...STANDAARD_FOTO_STUDIO_RECEPT.focalPoint },
  };
}

export function normaliseerFotoStudioRecept(raw: unknown): FotoStudioRecept {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<FotoStudioRecept>;
  const geldigePresets: readonly CropPresetSoort[] = ['1:1', '16:9', '9:16', '4:3', 'vrij'];
  const cropPreset: CropPresetSoort = r.cropPreset && geldigePresets.includes(r.cropPreset) ? r.cropPreset : 'vrij';

  let cropRect: FotoCropRect | undefined;
  if (r.cropRect && typeof r.cropRect === 'object') {
    const x = klem(Number(r.cropRect.x ?? 0), 0, 99);
    const y = klem(Number(r.cropRect.y ?? 0), 0, 99);
    const w = klem(Number(r.cropRect.w ?? 100), 1, 100 - x);
    const h = klem(Number(r.cropRect.h ?? 100), 1, 100 - y);
    cropRect = {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      w: Math.round(w * 100) / 100,
      h: Math.round(h * 100) / 100,
    };
  }

  const rotRaw = Number(r.rotatieGraden ?? 0);
  const rotatieGraden = Number.isFinite(rotRaw) ? Math.round(klem(rotRaw, -360, 360)) : 0;

  const fx = klem(Number(r.focalPoint?.x ?? 50), 0, 100);
  const fy = klem(Number(r.focalPoint?.y ?? 50), 0, 100);

  return {
    cropPreset,
    ...(cropRect ? { cropRect } : {}),
    rotatieGraden,
    spiegelH: r.spiegelH === true,
    spiegelV: r.spiegelV === true,
    helderheid: Math.round(klem(Number(r.helderheid ?? 100), 20, 200)),
    contrast: Math.round(klem(Number(r.contrast ?? 100), 20, 200)),
    verzadiging: Math.round(klem(Number(r.verzadiging ?? 100), 0, 200)),
    sepia: Math.round(klem(Number(r.sepia ?? 0), 0, 100)),
    grijstinten: Math.round(klem(Number(r.grijstinten ?? 0), 0, 100)),
    focalPoint: {
      x: Math.round(fx * 10) / 10,
      y: Math.round(fy * 10) / 10,
    },
  };
}

export function receptenGelijk(a: FotoStudioRecept, b: FotoStudioRecept): boolean {
  return JSON.stringify(normaliseerFotoStudioRecept(a)) === JSON.stringify(normaliseerFotoStudioRecept(b));
}

export function maakStudioHistorie(init?: Partial<FotoStudioRecept>): StudioHistorieStaat {
  return {
    huidig: normaliseerFotoStudioRecept(init),
    verleden: [],
    toekomst: [],
  };
}

export function duwStudioHistorieStap(
  staat: StudioHistorieStaat,
  volgend: FotoStudioRecept,
  maxStappen = 50,
): StudioHistorieStaat {
  const norm = normaliseerFotoStudioRecept(volgend);
  if (receptenGelijk(staat.huidig, norm)) return staat;
  const verleden = [...staat.verleden, staat.huidig];
  if (verleden.length > maxStappen) verleden.shift();
  return {
    huidig: norm,
    verleden,
    toekomst: [],
  };
}

export function doeStudioOngedaan(staat: StudioHistorieStaat): StudioHistorieStaat {
  if (staat.verleden.length === 0) return staat;
  const vorig = staat.verleden[staat.verleden.length - 1];
  return {
    huidig: vorig,
    verleden: staat.verleden.slice(0, staat.verleden.length - 1),
    toekomst: [staat.huidig, ...staat.toekomst],
  };
}

export function doeStudioOpnieuw(staat: StudioHistorieStaat): StudioHistorieStaat {
  if (staat.toekomst.length === 0) return staat;
  const volgend = staat.toekomst[0];
  return {
    huidig: volgend,
    verleden: [...staat.verleden, staat.huidig],
    toekomst: staat.toekomst.slice(1),
  };
}

export function resetStudioHistorie(staat: StudioHistorieStaat): StudioHistorieStaat {
  return duwStudioHistorieStap(staat, maakStandaardFotoStudioRecept());
}

/** Будує CSS-рядок filter для canvas/прев’ю. */
export function bouwStudioCssFilter(recept: FotoStudioRecept): string {
  const r = normaliseerFotoStudioRecept(recept);
  const delen: string[] = [];
  if (r.helderheid !== 100) delen.push(`brightness(${r.helderheid}%)`);
  if (r.contrast !== 100) delen.push(`contrast(${r.contrast}%)`);
  if (r.verzadiging !== 100) delen.push(`saturate(${r.verzadiging}%)`);
  if (r.sepia > 0) delen.push(`sepia(${r.sepia}%)`);
  if (r.grijstinten > 0) delen.push(`grayscale(${r.grijstinten}%)`);
  return delen.length ? delen.join(' ') : 'none';
}

/**
 * Обчислює прямокутник кадрування в пікселях вихідного зображення з урахуванням
 * cropRect, cropPreset, focalPoint та цільового співвідношення сторін (напр. вузький контейнер 78×305px).
 */
export function berekenCropBronRechthoek(
  bronBreedte: number,
  bronHoogte: number,
  recept: FotoStudioRecept,
  doelBreedte?: number,
  doelHoogte?: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const bw = Math.max(1, Math.round(bronBreedte));
  const bh = Math.max(1, Math.round(bronHoogte));
  const r = normaliseerFotoStudioRecept(recept);

  let bx = 0;
  let by = 0;
  let maxW = bw;
  let maxH = bh;

  if (r.cropRect) {
    bx = Math.min(bw - 1, Math.max(0, Math.round((r.cropRect.x / 100) * bw)));
    by = Math.min(bh - 1, Math.max(0, Math.round((r.cropRect.y / 100) * bh)));
    maxW = Math.max(1, Math.min(bw - bx, Math.round((r.cropRect.w / 100) * bw)));
    maxH = Math.max(1, Math.min(bh - by, Math.round((r.cropRect.h / 100) * bh)));
  }

  let targetRatio = CROP_PRESET_VERHOUDINGEN[r.cropPreset];
  if (targetRatio === null && doelBreedte && doelHoogte && doelBreedte > 0 && doelHoogte > 0) {
    targetRatio = doelBreedte / doelHoogte;
  }

  if (!targetRatio || !Number.isFinite(targetRatio) || targetRatio <= 0) {
    return { sx: bx, sy: by, sw: maxW, sh: maxH };
  }

  const huidigeRatio = maxW / maxH;
  let sw = maxW;
  let sh = maxH;
  if (huidigeRatio > targetRatio) {
    sw = Math.max(1, Math.min(maxW, Math.round(maxH * targetRatio)));
  } else if (huidigeRatio < targetRatio) {
    sh = Math.max(1, Math.min(maxH, Math.round(maxW / targetRatio)));
  }

  const fx = klem(r.focalPoint.x, 0, 100) / 100;
  const fy = klem(r.focalPoint.y, 0, 100) / 100;
  const maxOffsetX = Math.max(0, maxW - sw);
  const maxOffsetY = Math.max(0, maxH - sh);
  const sx = Math.min(bw - sw, Math.max(0, Math.round(bx + maxOffsetX * fx)));
  const sy = Math.min(bh - sh, Math.max(0, Math.round(by + maxOffsetY * fy)));

  return {
    sx,
    sy,
    sw,
    sh,
  };
}

/**
 * Будує канонічний URL для локального медіапроксі.
 * Приклад: /api/vitrine/media/<id>/v1/fill/w_640,h_480,q_82,fp_50_50/foto.webp
 */
export function bouwMediaProxyUrl(
  mediaId: string,
  opts: {
    w: number;
    h: number;
    q?: number;
    fx?: number;
    fy?: number;
    bestandsnaam?: string;
    mode?: 'fill' | 'fit';
  },
): string {
  const schoonId = String(mediaId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'media';
  const mode = opts.mode === 'fit' ? 'fit' : 'fill';
  const w = Math.round(klem(Number(opts.w || 1), 1, 4096));
  const h = Math.round(klem(Number(opts.h || 1), 1, 4096));
  const q = Math.round(klem(Number(opts.q ?? 82), 10, 100));
  const fx = Math.round(klem(Number(opts.fx ?? 50), 0, 100));
  const fy = Math.round(klem(Number(opts.fy ?? 50), 0, 100));
  const ruweNaam = String(opts.bestandsnaam || 'afbeelding.webp')
    .replace(/[/\\:*?"<>|\s]+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  const naam = ruweNaam || 'afbeelding.webp';
  return `/api/vitrine/media/${encodeURIComponent(schoonId)}/v1/${mode}/w_${w},h_${h},q_${q},fp_${fx}_${fy}/${encodeURIComponent(naam)}`;
}
