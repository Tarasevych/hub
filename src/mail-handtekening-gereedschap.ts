// Чиста логіка накладання підпису й позначок безпосередньо на сторінці документа (Крок P44 · SITE-001):
// 1) типи письма (олівець, ручка, фломастер, маркер) з множниками товщини та інтенсивності;
// 2) обчислення межової рамки штрихів підпису на сторінці та нормалізація точок у відносні координати [0..1];
// 3) перетворення розміру рамки підпису/позначки: тягнення за кути змінює ширину й висоту пропорційно,
//    тягнення за бокові грані (ліву/праву/верхню/нижню) розширює або звужує лише відповідну вісь;
// 4) динамічна побудова растрового PNG підпису в будь-якому обраному кольорі, товщині, інтенсивності та виді пера
//    (дозволяє перефарбовувати та змінювати вигляд уже поставленого підпису після його створення).

export type PenSoort = 'potlood' | 'pen' | 'viltstift' | 'markeerstift';

export type PenPunt = {
  /** Координата X (0..100 у межах сторінки під час малювання, або 0..1 у нормалізованому штриху). */
  x: number;
  /** Координата Y (0..100 у межах сторінки під час малювання, або 0..1 у нормалізованому штриху). */
  y: number;
};

export type PenStreek = {
  punten: PenPunt[];
  soort?: PenSoort;
  dikte?: number;
  intensiteit?: number;
  kleur?: string;
};

export type HandtekeningKader = {
  /** Центр X у відсотках ширини сторінки (0..100). */
  x: number;
  /** Центр Y у відсотках висоти сторінки (0..100). */
  y: number;
  /** Ширина рамки у відсотках ширини сторінки (3..96). */
  w: number;
  /** Висота рамки у відсотках висоти сторінки (2..96). */
  h: number;
};

export type KaderGreep = 'nw' | 'ne' | 'sw' | 'se' | 'w' | 'e' | 'n' | 's';

export type PenSoortConfig = {
  id: PenSoort;
  uk: string;
  nl: string;
  dikteFactor: number;
  intensiteitFactor: number;
  lijnHoek: CanvasLineCap;
   gladheid: number;
};

export const PEN_SOORTEN: readonly PenSoortConfig[] = [
  { id: 'potlood', uk: 'Олівець', nl: 'Potlood', dikteFactor: 0.75, intensiteitFactor: 0.72, lijnHoek: 'round', gladheid: 0.5 },
  { id: 'pen', uk: 'Ручка', nl: 'Pen', dikteFactor: 1.0, intensiteitFactor: 1.0, lijnHoek: 'round', gladheid: 1.0 },
  { id: 'viltstift', uk: 'Фломастер', nl: 'Viltstift', dikteFactor: 1.55, intensiteitFactor: 0.94, lijnHoek: 'round', gladheid: 1.15 },
  { id: 'markeerstift', uk: 'Маркер', nl: 'Markeerstift', dikteFactor: 2.65, intensiteitFactor: 0.45, lijnHoek: 'square', gladheid: 1.3 },
] as const;

export const HANDTEKENING_KLEUREN: ReadonlyArray<{ hex: string; uk: string; nl: string }> = [
  { hex: '#14387f', uk: 'Кобальтове чорнило', nl: 'Kobaltinkt' },
  { hex: '#111827', uk: 'Глибокий чорний', nl: 'Diepzwart' },
  { hex: '#1d4ed8', uk: 'Класичний синій', nl: 'Klassiek blauw' },
  { hex: '#b91c1c', uk: 'Червоний штамп', nl: 'Stempelrood' },
  { hex: '#15803d', uk: 'Смарагдовий', nl: 'Smaragdgroen' },
  { hex: '#6d28d9', uk: 'Фіолетове перо', nl: 'Violet' },
] as const;

export function penSoortConfig(soort: PenSoort): PenSoortConfig {
  return PEN_SOORTEN.find((item) => item.id === soort) ?? PEN_SOORTEN[1];
}

export function begrensGetal(waarde: number, min: number, max: number): number {
  if (!Number.isFinite(waarde)) return min;
  return Math.max(min, Math.min(max, waarde));
}

/**
 * Обчислює ефективну товщину та прозорість штриха для обраного виду пера, товщини (1..14) та інтенсивності (20..100%).
 */
export function berekenPenStijl(
  soort: PenSoort,
  dikte: number,
  intensiteitPct: number,
): { lijnDiktePx: number; alfa: number; lijnHoek: CanvasLineCap } {
  const cfg = penSoortConfig(soort);
  const d = begrensGetal(dikte, 1, 16);
  const intPct = begrensGetal(intensiteitPct, 15, 100);
  const lijnDiktePx = Math.round(d * cfg.dikteFactor * 100) / 100;
  const alfa = Math.round(begrensGetal((intPct / 100) * cfg.intensiteitFactor, 0.12, 1) * 100) / 100;
  return { lijnDiktePx, alfa, lijnHoek: cfg.lijnHoek };
}

/**
 * Зі списку штрихів, намальованих безпосередньо на сторінці (координати 0..100 у відсотках сторінки),
 * виділяє межову рамку (x, y, w, h у відсотках сторінки) та нормалізує точки в діапазон [0..1] усередині рамки.
 */
export function normaliseerPaginaStreken(
  streken: readonly PenStreek[],
  paginaVerhouding = 0.707,
): { kader: HandtekeningKader; genormaliseerd: PenStreek[] } | null {
  const allePunten: PenPunt[] = [];
  for (const s of streken) {
    for (const p of s.punten) {
      if (Number.isFinite(p.x) && Number.isFinite(p.y)) allePunten.push(p);
    }
  }
  if (allePunten.length === 0) return null;

  let minX = 100;
  let maxX = 0;
  let minY = 100;
  let maxY = 0;
  for (const p of allePunten) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  // Додаємо м’який внутрішній відступ навколо штрихів і забезпечуємо мінімальний зручний розмір бокса
  const ruwW = Math.max(4.5, maxX - minX + 2.4);
  const ruwH = Math.max(3.2, (maxY - minY + 2.0) * Math.max(0.45, Math.min(1.6, paginaVerhouding || 0.707)));
  const cx = begrensGetal((minX + maxX) / 2, ruwW / 2, 100 - ruwW / 2);
  const cy = begrensGetal((minY + maxY) / 2, ruwH / 2, 100 - ruwH / 2);

  const spanX = Math.max(1.2, maxX - minX);
  const spanY = Math.max(1.2, maxY - minY);
  const pad = 0.08;

  const genormaliseerd: PenStreek[] = streken
    .filter((s) => s.punten.length > 0)
    .map((s) => ({
      ...s,
      punten: s.punten.map((p) => ({
        x: begrensGetal(pad + ((p.x - minX) / spanX) * (1 - pad * 2), 0.02, 0.98),
        y: begrensGetal(pad + ((p.y - minY) / spanY) * (1 - pad * 2), 0.02, 0.98),
      })),
    }));

  return {
    kader: {
      x: Math.round(cx * 100) / 100,
      y: Math.round(cy * 100) / 100,
      w: Math.round(begrensGetal(ruwW, 4.5, 92) * 100) / 100,
      h: Math.round(begrensGetal(ruwH, 3.0, 92) * 100) / 100,
    },
    genormaliseerd,
  };
}

/**
 * Переміщення рамки підпису/позначки за верхню ручку з утриманням у межах сторінки (0..100%).
 */
export function verplaatsHandtekeningKader(
  kader: HandtekeningKader,
  deltaXPct: number,
  deltaYPct: number,
): HandtekeningKader {
  const w = begrensGetal(kader.w, 3, 96);
  const h = begrensGetal(kader.h, 2, 96);
  const halfW = Math.min(48, w / 2);
  const halfH = Math.min(48, h / 2);
  return {
    x: Math.round(begrensGetal(kader.x + deltaXPct, halfW, 100 - halfW) * 100) / 100,
    y: Math.round(begrensGetal(kader.y + deltaYPct, halfH, 100 - halfH) * 100) / 100,
    w,
    h,
  };
}

/**
 * Зміна розміру рамки підпису/позначки:
 * - кути ('nw' | 'ne' | 'sw' | 'se') змінюють ширину й висоту ПРОПОРЦІЙНО (зі збереженням співвідношення сторін w/h);
 * - бокові грані ('w' | 'e') розширюють або звужують лише ШИРИНУ у відповідну сторону;
 * - верхня/нижня грані ('n' | 's') змінюють лише ВИСОТУ у відповідну сторону.
 */
export function herschaalHandtekeningKader(
  start: HandtekeningKader,
  greep: KaderGreep,
  deltaXPct: number,
  deltaYPct: number,
): HandtekeningKader {
  const minW = 4;
  const maxW = 94;
  const minH = 2.5;
  const maxH = 94;
  const ratio = start.h > 0 ? start.w / start.h : 2.5;

  if (greep === 'e' || greep === 'w') {
    const richting = greep === 'e' ? 1 : -1;
    const nieuwW = begrensGetal(start.w + richting * deltaXPct, minW, maxW);
    const verschil = nieuwW - start.w;
    const nieuwX = start.x + (richting * verschil) / 2;
    return verplaatsHandtekeningKader({ ...start, x: nieuwX, w: Math.round(nieuwW * 100) / 100 }, 0, 0);
  }

  if (greep === 's' || greep === 'n') {
    const richting = greep === 's' ? 1 : -1;
    const nieuwH = begrensGetal(start.h + richting * deltaYPct, minH, maxH);
    const verschil = nieuwH - start.h;
    const nieuwY = start.y + (richting * verschil) / 2;
    return verplaatsHandtekeningKader({ ...start, y: nieuwY, h: Math.round(nieuwH * 100) / 100 }, 0, 0);
  }

  // Кутове пропорційне масштабування
  const tekenX = greep === 'ne' || greep === 'se' ? 1 : -1;
  const tekenY = greep === 'sw' || greep === 'se' ? 1 : -1;
  const relX = start.w > 0 ? (tekenX * deltaXPct) / start.w : 0;
  const relY = start.h > 0 ? (tekenY * deltaYPct) / start.h : 0;
  const schaalDelta = (relX + relY) / 2;
  const ruwW = begrensGetal(start.w * (1 + schaalDelta), minW, maxW);
  let nieuwW = ruwW;
  let nieuwH = nieuwW / Math.max(0.2, ratio);
  if (nieuwH < minH) {
    nieuwH = minH;
    nieuwW = begrensGetal(nieuwH * ratio, minW, maxW);
  } else if (nieuwH > maxH) {
    nieuwH = maxH;
    nieuwW = begrensGetal(nieuwH * ratio, minW, maxW);
  }
  const nieuwX = start.x + (tekenX * (nieuwW - start.w)) / 2;
  const nieuwY = start.y + (tekenY * (nieuwH - start.h)) / 2;
  return verplaatsHandtekeningKader(
    {
      x: nieuwX,
      y: nieuwY,
      w: Math.round(nieuwW * 100) / 100,
      h: Math.round(nieuwH * 100) / 100,
    },
    0,
    0,
  );
}
