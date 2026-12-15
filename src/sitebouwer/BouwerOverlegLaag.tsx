// SITEBOUWER-008 (`SB-VNEXT-02`..`06`) — зовнішній Host Overlay над ізольованим полотном:
// 8 маркерів масштабування (пропорційне для фото на кутах, розумне кадрування на боках),
// верхня кругла ручка обертання (`15°` із `Shift`), нижня ручка висоти розділу (`drag-and-push`),
// хлібні крихти (`Розділ → Клітинка → Елемент`), мульти-виділення (`Shift+Click` + `Marquee Drag`),
// панель дій групи (`Group / Ungroup`, вирівнювання по 6 осях, розподіл X/Y),
// 4 оверлейні сітки у 2 режимах, Smart Snap Guides з індикаторами відстаней у `px`,
// піксельні лінійки X/Y та перетягувані користувацькі напрямні (подвійний клік — вилучити).
import {
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ChevronRight,
  Group,
  RotateCw,
  Ungroup,
} from 'lucide-react';
import {
  berekenSmartGuides,
  klemResizeRechthoek,
  type CanvasRechthoek,
  type ResizeGreep,
  type SmartGuideLijn,
} from '../../shared/sitebouwer-animaties';
import type {
  BouwerTaal,
  ElementStijl,
  SiteElement,
  SiteSectie,
} from '../../shared/sitebouwer-model';
import {
  type UitlijnAs,
  type VerdeelRichting,
} from '../../shared/sitebouwer-transacties';

export type OverlegRasterSoort = 'geen' | 'kolommen' | 'blokken' | 'punten';
export type OverlegRasterMoment = 'altijd' | 'slepen';

export interface CustomGuideLijn {
  id: string;
  as: 'x' | 'y';
  positiePx: number;
}

export interface AfstandIndicator {
  id: string;
  as: 'x' | 'y';
  van: number;
  tot: number;
  afstandPx: number;
  kruisPositie: number;
}

export interface ElementOverlegRect {
  id: string;
  sectieId: string;
  naam: string;
  soort: SiteElement['soort'];
  x: number;
  y: number;
  w: number;
  h: number;
  rotatie?: number;
  vergrendeld?: boolean;
  isGroep?: boolean;
}

export interface SectieOverlegRect {
  id: string;
  naam: string;
  y: number;
  h: number;
  minHoogtePx: number;
  isMaster?: boolean;
}

export interface BroodkruimelPadItem {
  id: string;
  soort: 'sectie' | 'container' | 'cel' | 'element';
  label: string;
}

export interface MarqueeKader {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const OVERLEG_RESIZE_GREPEN: readonly ResizeGreep[] = [
  'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw',
];

const HOEK_GREPEN = new Set<ResizeGreep>(['ne', 'nw', 'se', 'sw']);

/** Масштабує прямокутник по 8 ручках: кутові зберігають пропорції для зображень, бічні вмикають кадрування. */
export function berekenProportioneleResize(
  startRect: CanvasRechthoek,
  greep: ResizeGreep,
  dx: number,
  dy: number,
  opties: {
    minW?: number;
    minH?: number;
    maxW?: number;
    maxH?: number;
    isAfbeelding?: boolean;
    behoudVerhouding?: boolean;
  } = {},
): {
  x: number;
  y: number;
  w: number;
  h: number;
  afbeeldingModus?: 'cover';
} {
  const minW = Math.max(24, opties.minW ?? 48);
  const minH = Math.max(24, opties.minH ?? 32);
  const maxW = Math.max(minW, opties.maxW ?? 2400);
  const maxH = Math.max(minH, opties.maxH ?? 2400);
  const isHoek = HOEK_GREPEN.has(greep);

  if (opties.isAfbeelding && !isHoek) {
    const geklemd = klemResizeRechthoek(startRect, greep, dx, dy, { minW, minH, maxW, maxH });
    return {
      x: geklemd.x,
      y: geklemd.y,
      w: geklemd.w,
      h: geklemd.h,
      afbeeldingModus: 'cover',
    };
  }

  if ((opties.isAfbeelding || opties.behoudVerhouding) && isHoek && startRect.w > 0 && startRect.h > 0) {
    const ratio = startRect.w / startRect.h;
    const geklemd = klemResizeRechthoek(startRect, greep, dx, dy, { minW, minH, maxW, maxH });
    const dW = Math.abs(geklemd.w - startRect.w);
    const dH = Math.abs(geklemd.h - startRect.h);
    let w = geklemd.w;
    let h = geklemd.h;
    if (dW >= dH) {
      h = Math.round(w / ratio);
    } else {
      w = Math.round(h * ratio);
    }
    if (w < minW) {
      w = minW;
      h = Math.round(w / ratio);
    }
    if (h < minH) {
      h = minH;
      w = Math.round(h * ratio);
    }
    if (w > maxW) {
      w = maxW;
      h = Math.round(w / ratio);
    }
    if (h > maxH) {
      h = maxH;
      w = Math.round(h * ratio);
    }
    const x = greep.includes('w') ? Math.max(0, Math.round(startRect.x + (startRect.w - w))) : startRect.x;
    const y = greep.includes('n') ? Math.max(0, Math.round(startRect.y + (startRect.h - h))) : startRect.y;
    return { x, y, w: Math.round(w), h: Math.round(h) };
  }

  const geklemd = klemResizeRechthoek(startRect, greep, dx, dy, { minW, minH, maxW, maxH });
  return { x: geklemd.x, y: geklemd.y, w: geklemd.w, h: geklemd.h };
}

/** Обчислює кут обертання елемента відносно центру та прив’язує до кроків по `15°` за затиснутого `Shift`. */
export function berekenRotatieHoek(
  centerX: number,
  centerY: number,
  pointerX: number,
  pointerY: number,
  shiftIngedrukt: boolean,
): number {
  const rad = Math.atan2(pointerY - centerY, pointerX - centerX);
  let graden = Math.round((rad * 180) / Math.PI + 90);
  while (graden > 180) graden -= 360;
  while (graden <= -180) graden += 360;
  if (shiftIngedrukt) {
    graden = Math.round(graden / 15) * 15;
    if (graden === -180) graden = 180;
  }
  return graden;
}

/** Обчислює прив’язку Smart Guides з урахуванням сусідніх елементів і користувацьких напрямних. */
export function berekenSmartGuidesMetCustom(
  actiefRect: CanvasRechthoek,
  overigeRects: readonly CanvasRechthoek[],
  customLijnen: readonly CustomGuideLijn[],
  drempelPx = 7,
  canvasBreedtePx?: number,
): {
  x: number;
  y: number;
  lijnen: SmartGuideLijn[];
  customTreffers: CustomGuideLijn[];
} {
  const basis = berekenSmartGuides(actiefRect, overigeRects, drempelPx);
  let resX = basis.x;
  let resY = basis.y;
  const lijnen: SmartGuideLijn[] = [...basis.lijnen];
  const customTreffers: CustomGuideLijn[] = [];
  const drempel = Math.max(0, drempelPx);

  let besteCustomDx = lijnen.some((l) => l.as === 'x') ? 0 : drempel + 1;
  let besteCustomDy = lijnen.some((l) => l.as === 'y') ? 0 : drempel + 1;

  for (let i = 0; i < customLijnen.length; i += 1) {
    const g = customLijnen[i];
    if (g.as === 'x') {
      const kandidaten = [
        { mijn: actiefRect.x, nieuwX: g.positiePx, bron: 'rand' as const },
        { mijn: actiefRect.x + actiefRect.w / 2, nieuwX: g.positiePx - actiefRect.w / 2, bron: 'midden' as const },
        { mijn: actiefRect.x + actiefRect.w, nieuwX: g.positiePx - actiefRect.w, bron: 'rand' as const },
      ];
      for (const k of kandidaten) {
        const afst = Math.abs(k.mijn - g.positiePx);
        if (afst <= drempel && afst < besteCustomDx && k.nieuwX >= 0) {
          besteCustomDx = afst;
          resX = Math.round(k.nieuwX);
          customTreffers.push(g);
          lijnen.push({ as: 'x', positie: Math.round(g.positiePx), bron: k.bron });
        }
      }
    } else {
      const kandidaten = [
        { mijn: actiefRect.y, nieuwY: g.positiePx, bron: 'rand' as const },
        { mijn: actiefRect.y + actiefRect.h / 2, nieuwY: g.positiePx - actiefRect.h / 2, bron: 'midden' as const },
        { mijn: actiefRect.y + actiefRect.h, nieuwY: g.positiePx - actiefRect.h, bron: 'rand' as const },
      ];
      for (const k of kandidaten) {
        const afst = Math.abs(k.mijn - g.positiePx);
        if (afst <= drempel && afst < besteCustomDy && k.nieuwY >= 0) {
          besteCustomDy = afst;
          resY = Math.round(k.nieuwY);
          customTreffers.push(g);
          lijnen.push({ as: 'y', positie: Math.round(g.positiePx), bron: k.bron });
        }
      }
    }
  }

  if (canvasBreedtePx && canvasBreedtePx > 0 && !lijnen.some((l) => l.as === 'x')) {
    const middenCanvas = canvasBreedtePx / 2;
    const mijnMidden = actiefRect.x + actiefRect.w / 2;
    if (Math.abs(mijnMidden - middenCanvas) <= drempel) {
      resX = Math.max(0, Math.round(middenCanvas - actiefRect.w / 2));
      lijnen.push({ as: 'x', positie: Math.round(middenCanvas), bron: 'midden' });
    }
  }

  return { x: resX, y: resY, lijnen, customTreffers };
}

/** Обчислює піксельні індикатори відстані від вибраного елемента до найближчих сусідів і країв полотна. */
export function berekenAfstandIndicatoren(
  actief: Pick<CanvasRechthoek, 'id' | 'x' | 'y' | 'w' | 'h'>,
  overige: readonly CanvasRechthoek[],
  canvasBreedte: number,
  canvasHoogte: number,
): AfstandIndicator[] {
  const indicatoren: AfstandIndicator[] = [];
  const ax1 = actief.x;
  const ax2 = actief.x + actief.w;
  const ay1 = actief.y;
  const ay2 = actief.y + actief.h;
  const midX = actief.x + actief.w / 2;
  const midY = actief.y + actief.h / 2;

  let linksGrens = 0;
  let rechtsGrens = Math.max(ax2, canvasBreedte);
  let bovenGrens = 0;
  let onderGrens = Math.max(ay2, canvasHoogte);

  for (let i = 0; i < overige.length; i += 1) {
    const r = overige[i];
    if (actief.id && r.id === actief.id) continue;
    const rx1 = r.x;
    const rx2 = r.x + r.w;
    const ry1 = r.y;
    const ry2 = r.y + r.h;
    const verticaalOverlapt = ry1 < ay2 && ry2 > ay1;
    const horizontaalOverlapt = rx1 < ax2 && rx2 > ax1;

    if (verticaalOverlapt) {
      if (rx2 <= ax1 && rx2 > linksGrens) linksGrens = rx2;
      if (rx1 >= ax2 && rx1 < rechtsGrens) rechtsGrens = rx1;
    }
    if (horizontaalOverlapt) {
      if (ry2 <= ay1 && ry2 > bovenGrens) bovenGrens = ry2;
      if (ry1 >= ay2 && ry1 < onderGrens) onderGrens = ry1;
    }
  }

  const distLinks = Math.round(ax1 - linksGrens);
  if (distLinks > 2) {
    indicatoren.push({
      id: 'dist-links',
      as: 'x',
      van: Math.round(linksGrens),
      tot: Math.round(ax1),
      afstandPx: distLinks,
      kruisPositie: Math.round(midY),
    });
  }
  const distRechts = Math.round(rechtsGrens - ax2);
  if (distRechts > 2) {
    indicatoren.push({
      id: 'dist-rechts',
      as: 'x',
      van: Math.round(ax2),
      tot: Math.round(rechtsGrens),
      afstandPx: distRechts,
      kruisPositie: Math.round(midY),
    });
  }
  const distBoven = Math.round(ay1 - bovenGrens);
  if (distBoven > 2) {
    indicatoren.push({
      id: 'dist-boven',
      as: 'y',
      van: Math.round(bovenGrens),
      tot: Math.round(ay1),
      afstandPx: distBoven,
      kruisPositie: Math.round(midX),
    });
  }
  const distOnder = Math.round(onderGrens - ay2);
  if (distOnder > 2) {
    indicatoren.push({
      id: 'dist-onder',
      as: 'y',
      van: Math.round(ay2),
      tot: Math.round(onderGrens),
      afstandPx: distOnder,
      kruisPositie: Math.round(midX),
    });
  }

  return indicatoren;
}

/** Будує хлібні крихти батьківського ланцюга: `Розділ → [Контейнер →] Клітинка → Елемент`. */
export function bouwBroodkruimelsVoorElement(
  sectie: SiteSectie,
  elementId: string,
  taal: BouwerTaal,
): BroodkruimelPadItem[] {
  const uk = taal === 'uk';
  const zoekPad = (lijst: readonly SiteElement[], spoor: SiteElement[]): SiteElement[] | null => {
    for (let i = 0; i < lijst.length; i += 1) {
      const el = lijst[i];
      const volgend = [...spoor, el];
      if (el.id === elementId) return volgend;
      if (el.kinderen?.length) {
        const sub = zoekPad(el.kinderen, volgend);
        if (sub) return sub;
      }
    }
    return null;
  };

  const pad = zoekPad(sectie.kinderen, []);
  const items: BroodkruimelPadItem[] = [
    {
      id: sectie.id,
      soort: 'sectie',
      label: sectie.naam || (uk ? 'Розділ' : 'Sectie'),
    },
  ];
  if (!pad || pad.length === 0) return items;

  const doelEl = pad[pad.length - 1];
  for (let i = 0; i < pad.length - 1; i += 1) {
    const ouder = pad[i];
    items.push({
      id: ouder.id,
      soort: 'container',
      label: ouder.naam || (uk ? 'Контейнер' : 'Container'),
    });
  }

  const r = doelEl.stijl.rooster;
  const celLabel = sectie.indeling === 'vrij'
    ? (uk ? 'Вільна область' : 'Vrij vlak')
    : r?.kolomStart || r?.rijStart
      ? (uk ? `Клітинка К${r.kolomStart ?? 1}·Р${r.rijStart ?? 1}` : `Cel K${r.kolomStart ?? 1}·R${r.rijStart ?? 1}`)
      : (uk ? 'Клітинка сітки' : 'Roostercel');

  items.push({
    id: `${sectie.id}::cel::${doelEl.id}`,
    soort: 'cel',
    label: celLabel,
  });

  items.push({
    id: doelEl.id,
    soort: 'element',
    label: doelEl.naam || doelEl.tekst?.slice(0, 18) || doelEl.soort,
  });

  return items;
}

/** Повертає загальний прямокутник виділення для групи елементів. */
export function berekenGecombineerdeSelectieBounds(
  rects: readonly Pick<ElementOverlegRect, 'x' | 'y' | 'w' | 'h'>[],
): { x: number; y: number; w: number; h: number } | null {
  if (!rects.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  }
  return {
    x: Math.round(minX),
    y: Math.round(minY),
    w: Math.max(20, Math.round(maxX - minX)),
    h: Math.max(20, Math.round(maxY - minY)),
  };
}

/** Генерує мітки для піксельних лінійок X та Y. */
export function berekenLiniaalTeken(lengtePx: number, stapPx = 50): number[] {
  const stap = Math.max(20, Math.round(stapPx));
  const max = Math.max(stap, Math.round(lengtePx));
  const teken: number[] = [];
  for (let v = 0; v <= max; v += stap) {
    teken.push(v);
  }
  return teken;
}

export interface BouwerOverlegLaagProps {
  taal: BouwerTaal;
  breedtePx: number;
  hoogtePx: number;
  zoomPct: number;
  voorbeeldModus: boolean;
  rasterSoort: OverlegRasterSoort;
  rasterMoment: OverlegRasterMoment;
  isSlepenActief: boolean;
  toonLinialen: boolean;
  customLijnen: readonly CustomGuideLijn[];
  onVoegCustomLijnToe: (as: 'x' | 'y', positiePx: number) => void;
  onVerplaatsCustomLijn: (id: string, positiePx: number) => void;
  onVerwijderCustomLijn: (id: string) => void;
  smartGidsen: readonly SmartGuideLijn[];
  afstandIndicatoren: readonly AfstandIndicator[];
  marquee?: MarqueeKader | null;
  actieveSectie: SiteSectie | null;
  sectieRect: SectieOverlegRect | null;
  elementRects: readonly ElementOverlegRect[];
  geselecteerdeIds: readonly string[];
  actiefInlineEditId: string | null;
  onSelectBroodkruimel: (item: BroodkruimelPadItem) => void;
  onResizeElement: (elId: string, patch: Partial<ElementStijl>) => void;
  onRotateElement: (elId: string, rotatie: number) => void;
  onResizeSectieHoogte: (sectieId: string, minHoogtePx: number) => void;
  onGroepeerSelectie: () => void;
  onOntgroepeerContainer: (containerId: string) => void;
  onUitlijnSelectie: (as: UitlijnAs) => void;
  onVerdeelSelectie: (richting: VerdeelRichting) => void;
}

export default function BouwerOverlegLaag({
  taal,
  breedtePx,
  hoogtePx,
  zoomPct,
  voorbeeldModus,
  rasterSoort,
  rasterMoment,
  isSlepenActief,
  toonLinialen,
  customLijnen,
  onVoegCustomLijnToe,
  onVerplaatsCustomLijn,
  onVerwijderCustomLijn,
  smartGidsen,
  afstandIndicatoren,
  marquee,
  actieveSectie,
  sectieRect,
  elementRects,
  geselecteerdeIds,
  actiefInlineEditId,
  onSelectBroodkruimel,
  onResizeElement,
  onRotateElement,
  onResizeSectieHoogte,
  onGroepeerSelectie,
  onOntgroepeerContainer,
  onUitlijnSelectie,
  onVerdeelSelectie,
}: BouwerOverlegLaagProps) {
  const uk = taal === 'uk';
  const [liveRotatie, setLiveRotatie] = useState<{ elId: string; graden: number } | null>(null);
  const [liveSectieHoogte, setLiveSectieHoogte] = useState<{ sectieId: string; px: number } | null>(null);
  const [liveNieuweGids, setLiveNieuweGids] = useState<{ as: 'x' | 'y'; positiePx: number } | null>(null);
  const laagRef = useRef<HTMLDivElement>(null);

  if (voorbeeldModus) return null;

  const schaal = Math.max(0.35, Math.min(2, (Number(zoomPct) || 100) / 100));
  const toonRasterNu = rasterSoort !== 'geen' && (rasterMoment === 'altijd' || isSlepenActief);
  const geselecteerdeRects = elementRects.filter((r) => geselecteerdeIds.includes(r.id));
  const enkelRect = geselecteerdeRects.length === 1 && actiefInlineEditId !== geselecteerdeRects[0].id
    ? geselecteerdeRects[0]
    : null;
  const multiBounds = geselecteerdeRects.length >= 2
    ? berekenGecombineerdeSelectieBounds(geselecteerdeRects)
    : null;

  const kruimels = enkelRect && actieveSectie
    ? bouwBroodkruimelsVoorElement(actieveSectie, enkelRect.id, taal)
    : [];

  const xTeken = toonLinialen ? berekenLiniaalTeken(breedtePx, 50) : [];
  const yTeken = toonLinialen ? berekenLiniaalTeken(hoogtePx, 50) : [];

  const startHandleResize = (ev: RPointerEvent, rect: ElementOverlegRect, greep: ResizeGreep) => {
    if (rect.vergrendeld) return;
    ev.stopPropagation();
    ev.preventDefault();
    try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId); } catch { /* noop */ }
    const startX = ev.clientX;
    const startY = ev.clientY;
    let laatstePatch: Partial<ElementStijl> | null = null;

    const vindActiefEl = (lijst: SiteElement[]): SiteElement | undefined => {
      for (const item of lijst) {
        if (item.id === rect.id) return item;
        if (item.kinderen?.length) {
          const found = vindActiefEl(item.kinderen);
          if (found) return found;
        }
      }
      return undefined;
    };
    const actiefEl = actieveSectie ? vindActiefEl(actieveSectie.kinderen) : undefined;
    const isRasterSectie = actieveSectie?.indeling === 'raster';
    const sectieKol = Math.max(1, actieveSectie?.kolommen ?? 3);
    const colPx = Math.max(60, breedtePx / sectieKol);
    const origSpan = actiefEl?.stijl.rooster?.kolomSpan ?? 1;
    const origRowSpan = actiefEl?.stijl.rooster?.rijSpan ?? 1;

    const onMove = (m: PointerEvent) => {
      const dx = (m.clientX - startX) / schaal;
      const dy = (m.clientY - startY) / schaal;
      const res = berekenProportioneleResize(
        { id: rect.id, x: rect.x, y: rect.y, w: rect.w, h: rect.h },
        greep,
        dx,
        dy,
        {
          minW: 48,
          minH: 28,
          maxW: Math.max(390, breedtePx),
          maxH: 1800,
          isAfbeelding: rect.soort === 'afbeelding',
          behoudVerhouding: rect.soort === 'afbeelding' || m.shiftKey,
        },
      );
      const gridPatch: Partial<ElementStijl> = isRasterSectie
        ? {
            rooster: {
              ...(actiefEl?.stijl.rooster ?? {}),
              kolomSpan: Math.max(1, Math.min(sectieKol, Math.round(origSpan + (res.w - rect.w) / colPx))),
              rijSpan: Math.max(1, Math.min(12, Math.round(origRowSpan + (res.h - rect.h) / 56))),
            },
          }
        : {};
      laatstePatch = {
        w: res.w,
        minHoogte: res.h,
        ...(actieveSectie?.indeling === 'vrij' ? { x: res.x, y: res.y } : {}),
        ...(res.afbeeldingModus ? { afbeeldingModus: res.afbeeldingModus } : {}),
        ...gridPatch,
      };
      onResizeElement(rect.id, laatstePatch);
    };

    const onEnd = () => {
      if (laatstePatch) onResizeElement(rect.id, laatstePatch);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const startRotatie = (ev: RPointerEvent, rect: ElementOverlegRect) => {
    if (rect.vergrendeld) return;
    ev.stopPropagation();
    ev.preventDefault();
    try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId); } catch { /* noop */ }
    const box = laagRef.current?.getBoundingClientRect();
    const cx = (box?.left ?? 0) + (rect.x + rect.w / 2) * schaal;
    const cy = (box?.top ?? 0) + (rect.y + rect.h / 2) * schaal;
    let laatste = rect.rotatie ?? 0;

    const onMove = (m: PointerEvent) => {
      laatste = berekenRotatieHoek(cx, cy, m.clientX, m.clientY, m.shiftKey);
      setLiveRotatie({ elId: rect.id, graden: laatste });
    };

    const onEnd = () => {
      setLiveRotatie(null);
      onRotateElement(rect.id, laatste);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const startSectieHoogteSlepen = (ev: RPointerEvent, secRect: SectieOverlegRect) => {
    ev.stopPropagation();
    ev.preventDefault();
    try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId); } catch { /* noop */ }
    const startY = ev.clientY;
    const startH = Math.max(80, secRect.minHoogtePx);
    let laatsteH = startH;

    const onMove = (m: PointerEvent) => {
      const dy = (m.clientY - startY) / schaal;
      laatsteH = Math.max(80, Math.min(2200, Math.round(startH + dy)));
      setLiveSectieHoogte({ sectieId: secRect.id, px: laatsteH });
    };

    const onEnd = () => {
      setLiveSectieHoogte(null);
      onResizeSectieHoogte(secRect.id, laatsteH);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const startCustomGuideSlepen = (ev: RPointerEvent, gids: CustomGuideLijn) => {
    ev.stopPropagation();
    ev.preventDefault();
    try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId); } catch { /* noop */ }
    const startPos = gids.as === 'x' ? ev.clientX : ev.clientY;
    const orig = gids.positiePx;

    const onMove = (m: PointerEvent) => {
      const delta = ((gids.as === 'x' ? m.clientX : m.clientY) - startPos) / schaal;
      const limiet = gids.as === 'x' ? breedtePx : hoogtePx;
      const next = Math.max(0, Math.min(limiet, Math.round(orig + delta)));
      onVerplaatsCustomLijn(gids.id, next);
    };

    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const startNieuweGidsUitLiniaal = (ev: RPointerEvent<HTMLDivElement>, as: 'x' | 'y') => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    try { (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId); } catch { /* noop */ }
    const refRect = laagRef.current?.getBoundingClientRect() ?? ev.currentTarget.getBoundingClientRect();
    const berekenPos = (cx: number, cy: number) => {
      const raw = as === 'x' ? (cx - refRect.left) / schaal : (cy - refRect.top) / schaal;
      const limiet = as === 'x' ? breedtePx : hoogtePx;
      return Math.max(0, Math.min(limiet, Math.round(raw)));
    };
    let laatstePos = berekenPos(ev.clientX, ev.clientY);
    setLiveNieuweGids({ as, positiePx: laatstePos });

    const onMove = (m: PointerEvent) => {
      laatstePos = berekenPos(m.clientX, m.clientY);
      setLiveNieuweGids({ as, positiePx: laatstePos });
    };

    const onEnd = () => {
      setLiveNieuweGids(null);
      onVoegCustomLijnToe(as, laatstePos);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  return (
    <div
      ref={laagRef}
      className='sb-overleg-laag'
      data-sb-overleg='actief'
      aria-label={uk ? 'Шар керування полотном' : 'Overleglaag van doek'}
      style={{
        width: `${breedtePx}px`,
        height: `${Math.max(320, hoogtePx)}px`,
        transform: schaal !== 1 ? `scale(${schaal})` : undefined,
        transformOrigin: 'top center',
      }}
    >
      {/* 1. Оверлейні сітки (4 види × 2 режими показу) */}
      {toonRasterNu && (
        <div
          className={`sb-overleg-raster is-${rasterSoort} ${rasterMoment === 'slepen' ? 'is-slepen-modus' : ''}`}
          data-sb-raster={rasterSoort}
          aria-hidden='true'
        >
          {rasterSoort === 'kolommen' && Array.from({ length: 12 }).map((_, i) => <span key={i} />)}
          {rasterSoort === 'blokken' && Array.from({ length: 24 }).map((_, i) => <span key={i} />)}
        </div>
      )}

      {/* 2. Піксельні лінійки X та Y по краях полотна (натискання або перетягування створює напрямну) */}
      {toonLinialen && (
        <div className='sb-overleg-linialen'>
          <div
            className='sb-liniaal is-x'
            role='button'
            tabIndex={0}
            title={uk ? 'Потягніть або клацніть, щоб створити вертикальну напрямну' : 'Sleep of klik om een verticale hulplijn te maken'}
            onPointerDown={(e) => startNieuweGidsUitLiniaal(e, 'x')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onVoegCustomLijnToe('x', Math.round(breedtePx / 2)); } }}
          >
            {xTeken.map((px) => (
              <span key={px} className='sb-liniaal-teken' style={{ left: `${px}px` }}>
                <em className='sb-liniaal-label'>{px}</em>
              </span>
            ))}
          </div>
          <div
            className='sb-liniaal is-y'
            role='button'
            tabIndex={0}
            title={uk ? 'Потягніть або клацніть, щоб створити горизонтальну напрямну' : 'Sleep of klik om een horizontale hulplijn te maken'}
            onPointerDown={(e) => startNieuweGidsUitLiniaal(e, 'y')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onVoegCustomLijnToe('y', 120); } }}
          >
            {yTeken.map((px) => (
              <span key={px} className='sb-liniaal-teken' style={{ top: `${px}px` }}>
                <em className='sb-liniaal-label'>{px}</em>
              </span>
            ))}
          </div>
        </div>
      )}

      {liveNieuweGids && (
        <div
          className={`sb-custom-gids is-preview is-${liveNieuweGids.as}`}
          data-sb-custom-gids-preview={liveNieuweGids.as}
          style={liveNieuweGids.as === 'x' ? { left: `${liveNieuweGids.positiePx}px` } : { top: `${liveNieuweGids.positiePx}px` }}
          aria-hidden='true'
        >
          <span className='sb-custom-gids-label'>{liveNieuweGids.positiePx}px</span>
        </div>
      )}

      {/* 3. Перетягувані користувацькі напрямні (подвійний клік — вилучення) */}
      {customLijnen.map((g) => (
        <div
          key={g.id}
          className={`sb-custom-gids is-${g.as}`}
          style={g.as === 'x' ? { left: `${g.positiePx}px` } : { top: `${g.positiePx}px` }}
          title={uk
            ? `Напрямна ${g.positiePx}px · перетягніть або двічі клацніть для вилучення`
            : `Hulplijn ${g.positiePx}px · sleep of dubbelklik om te verwijderen`}
          onPointerDown={(e) => startCustomGuideSlepen(e, g)}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onVerwijderCustomLijn(g.id);
          }}
        >
          <span className='sb-custom-gids-label'>{g.positiePx}px</span>
        </div>
      ))}

      {/* 4. Smart Snap Guides + піксельні індикатори відстаней */}
      {smartGidsen.map((l, idx) => (
        <span
          key={`${l.as}-${l.positie}-${idx}`}
          className={l.as === 'x' ? 'sb-smart-custom-x' : 'sb-smart-custom-y'}
          style={l.as === 'x' ? { left: `${l.positie}px` } : { top: `${l.positie}px` }}
          aria-hidden='true'
        />
      ))}

      {afstandIndicatoren.map((ind) => (
        <div
          key={ind.id}
          className={`sb-afstand-indicator is-${ind.as}`}
          style={
            ind.as === 'x'
              ? { left: `${ind.van}px`, width: `${Math.max(2, ind.tot - ind.van)}px`, top: `${ind.kruisPositie}px` }
              : { top: `${ind.van}px`, height: `${Math.max(2, ind.tot - ind.van)}px`, left: `${ind.kruisPositie}px` }
          }
          aria-hidden='true'
        >
          <span className='sb-afstand-label'>{ind.afstandPx} px</span>
        </div>
      ))}

      {/* 5. Прямокутник Marquee Drag виділення */}
      {marquee && (Math.abs(marquee.w) > 3 || Math.abs(marquee.h) > 3) && (
        <div
          className='sb-marquee-kader'
          style={{
            left: `${marquee.w < 0 ? marquee.x + marquee.w : marquee.x}px`,
            top: `${marquee.h < 0 ? marquee.y + marquee.h : marquee.y}px`,
            width: `${Math.abs(marquee.w)}px`,
            height: `${Math.abs(marquee.h)}px`,
          }}
          aria-hidden='true'
        />
      )}

      {/* 6. Рамка активного одиничного елемента: хлібні крихти, обертання, 8 маркерів */}
      {enkelRect && (
        <div
          className='sb-overleg-selectie'
          data-sb-selectie-el={enkelRect.id}
          style={{
            left: `${enkelRect.x}px`,
            top: `${enkelRect.y}px`,
            width: `${enkelRect.w}px`,
            height: `${enkelRect.h}px`,
            transform: (liveRotatie?.elId === enkelRect.id ? liveRotatie.graden : enkelRect.rotatie)
              ? `rotate(${liveRotatie?.elId === enkelRect.id ? liveRotatie.graden : enkelRect.rotatie}deg)`
              : undefined,
          }}
        >
          {/* Хлібні крихти батьківського контейнера */}
          {kruimels.length > 0 && (
            <nav
              className='sb-broodkruimels'
              aria-label={uk ? 'Ієрархія елемента' : 'Elementhiërarchie'}
              onClick={(e) => e.stopPropagation()}
            >
              {kruimels.map((k, idx) => (
                <span key={k.id} className='sb-broodkruimel-item'>
                  {idx > 0 && <ChevronRight size={11} className='sb-broodkruimel-sep' aria-hidden='true' />}
                  <button
                    type='button'
                    className={`sb-broodkruimel-knop ${idx === kruimels.length - 1 ? 'is-actief' : ''}`}
                    onClick={() => onSelectBroodkruimel(k)}
                  >
                    {k.label}
                  </button>
                </span>
              ))}
            </nav>
          )}

          {/* Верхня кругла ручка обертання */}
          {!enkelRect.vergrendeld && (
            <>
              <span className='sb-rotatie-steel' aria-hidden='true' />
              <button
                type='button'
                className='sb-rotatie-handvat'
                aria-label={uk ? 'Обертати елемент (Shift — крок 15°)' : 'Element draaien (Shift — stap 15°)'}
                title={uk ? 'Потягніть для обертання (Shift: кожні 15°)' : 'Sleep om te draaien (Shift: elke 15°)'}
                onPointerDown={(e) => startRotatie(e, enkelRect)}
              >
                <RotateCw size={11} />
              </button>
              {(liveRotatie?.elId === enkelRect.id || Boolean(enkelRect.rotatie)) && (
                <span className='sb-rotatie-hoek-pil'>
                  {liveRotatie?.elId === enkelRect.id ? liveRotatie.graden : enkelRect.rotatie}°
                </span>
              )}
            </>
          )}

          {/* 8 маркерів масштабування */}
          {!enkelRect.vergrendeld && OVERLEG_RESIZE_GREPEN.map((g) => (
            <span
              key={g}
              className={`sb-greep is-${g}`}
              data-sb-greep={g}
              title={enkelRect.soort === 'afbeelding'
                ? (HOEK_GREPEN.has(g)
                  ? (uk ? 'Пропорційне масштабування зображення' : 'Proportioneel schalen')
                  : (uk ? 'Розумне кадрування' : 'Slim bijsnijden'))
                : (uk ? 'Змінити розмір' : 'Formaat wijzigen')}
              onPointerDown={(e) => startHandleResize(e, enkelRect, g)}
            />
          ))}

          {enkelRect.isGroep && (
            <button
              type='button'
              className='sb-groep-knop sb-overleg-ontgroepeer'
              onClick={(e) => {
                e.stopPropagation();
                onOntgroepeerContainer(enkelRect.id);
              }}
            >
              <Ungroup size={12} /> {uk ? 'Розгрупувати' : 'Degroeperen'}
            </button>
          )}
        </div>
      )}

      {/* 7. Мульти-виділення: спільна рамка і панель дій групи */}
      {multiBounds && (
        <div
          className='sb-overleg-groep-kader'
          data-sb-multi-selectie={geselecteerdeRects.length}
          style={{
            left: `${multiBounds.x}px`,
            top: `${multiBounds.y}px`,
            width: `${multiBounds.w}px`,
            height: `${multiBounds.h}px`,
          }}
        >
          <div className='sb-groep-balk' role='toolbar' aria-label={uk ? 'Дії з групою елементів' : 'Groepsacties'} onClick={(e) => e.stopPropagation()}>
            <span className='sb-groep-teller'>
              {uk ? `${geselecteerdeRects.length} обрано` : `${geselecteerdeRects.length} geselecteerd`}
            </span>
            <button type='button' className='sb-groep-knop' onClick={onGroepeerSelectie}>
              <Group size={13} /> {uk ? 'Згрупувати' : 'Groeperen'}
            </button>
            <span className='sb-groep-scheider' />
            <button type='button' className='sb-groep-knop' title={uk ? 'Вирівняти ліворуч' : 'Links uitlijnen'} onClick={() => onUitlijnSelectie('links')}>
              <AlignStartVertical size={13} />
            </button>
            <button type='button' className='sb-groep-knop' title={uk ? 'По центру по горизонталі' : 'Horizontaal centreren'} onClick={() => onUitlijnSelectie('midden_x')}>
              <AlignCenterVertical size={13} />
            </button>
            <button type='button' className='sb-groep-knop' title={uk ? 'Вирівняти праворуч' : 'Rechts uitlijnen'} onClick={() => onUitlijnSelectie('rechts')}>
              <AlignEndVertical size={13} />
            </button>
            <button type='button' className='sb-groep-knop' title={uk ? 'Вирівняти зверху' : 'Boven uitlijnen'} onClick={() => onUitlijnSelectie('boven')}>
              <AlignStartHorizontal size={13} />
            </button>
            <button type='button' className='sb-groep-knop' title={uk ? 'По центру по вертикалі' : 'Verticaal centreren'} onClick={() => onUitlijnSelectie('midden_y')}>
              <AlignCenterHorizontal size={13} />
            </button>
            <button type='button' className='sb-groep-knop' title={uk ? 'Вирівняти знизу' : 'Onder uitlijnen'} onClick={() => onUitlijnSelectie('onder')}>
              <AlignEndHorizontal size={13} />
            </button>
            {geselecteerdeRects.length >= 3 && (
              <>
                <span className='sb-groep-scheider' />
                <button type='button' className='sb-groep-knop' title={uk ? 'Розподілити по горизонталі' : 'Horizontaal verdelen'} onClick={() => onVerdeelSelectie('horizontaal')}>
                  <AlignHorizontalDistributeCenter size={13} />
                </button>
                <button type='button' className='sb-groep-knop' title={uk ? 'Розподілити по вертикалі' : 'Verticaal verdelen'} onClick={() => onVerdeelSelectie('verticaal')}>
                  <AlignVerticalDistributeCenter size={13} />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 8. Нижня ручка розтягування висоти розділу (drag-and-push) */}
      {sectieRect && (
        <div
          className='sb-sectie-hoogte-greep'
          style={{
            top: `${Math.max(40, sectieRect.y + (liveSectieHoogte?.sectieId === sectieRect.id ? Math.max(sectieRect.h, liveSectieHoogte.px) : sectieRect.h) - 6)}px`,
          }}
          onPointerDown={(e) => startSectieHoogteSlepen(e, sectieRect)}
          title={uk ? 'Потягніть униз, щоб збільшити висоту розділу' : 'Sleep omlaag om de sectiehoogte aan te passen'}
        >
          <span className='sb-sectie-hoogte-pil'>
            ↕ {liveSectieHoogte?.sectieId === sectieRect.id ? liveSectieHoogte.px : sectieRect.minHoogtePx} px
          </span>
        </div>
      )}
    </div>
  );
}
