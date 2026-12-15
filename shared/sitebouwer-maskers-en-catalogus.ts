// SITEBOUWER-008 — 45 векторних SVG-масок зображень, перефарбовувані SVG-фігури,
// матриця 16 категорій елементів і 15 категорій розділів, а також 22 пресети анімацій та ефектів прокручування.
// Pure module (без node:*, без DOM, без Array.at, без String.replaceAll, без імпорту vlaggen).
import type { BouwerTaal, SiteElement, SiteElementSoort } from './sitebouwer-model';

export type MaskerCategorie = 'basis' | 'geometrie' | 'diagonaal' | 'organisch' | 'decoratief';

export interface AfbeeldingMaskerDef {
  id: string;
  categorie: MaskerCategorie;
  naam: { uk: string; nl: string };
  viewBox: string;
  pathD: string;
}

/** 45 унікальних векторних SVG-масок для зображень (координати 0..100 із M/L/Q/C/Z для точного масштабування). */
export const AFBEELDING_MASKERS: readonly AfbeeldingMaskerDef[] = [
  // 1..9: Базові форми та арки
  {
    id: 'cirkel',
    categorie: 'basis',
    naam: { uk: 'Коло', nl: 'Cirkel' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 C77.61,0 100,22.39 100,50 C100,77.61 77.61,100 50,100 C22.39,100 0,77.61 0,50 C0,22.39 22.39,0 50,0 Z',
  },
  {
    id: 'ovaal-verticaal',
    categorie: 'basis',
    naam: { uk: 'Вертикальний овал', nl: 'Verticale ovaal' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 C70.99,0 88,22.39 88,50 C88,77.61 70.99,100 50,100 C29.01,100 12,77.61 12,50 C12,22.39 29.01,0 50,0 Z',
  },
  {
    id: 'ovaal-horizontaal',
    categorie: 'basis',
    naam: { uk: 'Горизонтальний овал', nl: 'Horizontale ovaal' },
    viewBox: '0 0 100 100',
    pathD: 'M50,14 C77.61,14 100,30.12 100,50 C100,69.88 77.61,86 50,86 C22.39,86 0,69.88 0,50 C0,30.12 22.39,14 50,14 Z',
  },
  {
    id: 'superellips',
    categorie: 'basis',
    naam: { uk: 'М’який квадрат', nl: 'Afgerond vierkant' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 C88,0 100,12 100,50 C100,88 88,100 50,100 C12,100 0,88 0,50 C0,12 12,0 50,0 Z',
  },
  {
    id: 'pil-horizontaal',
    categorie: 'basis',
    naam: { uk: 'Горизонтальна капсула', nl: 'Horizontale pil' },
    viewBox: '0 0 100 100',
    pathD: 'M24,18 L76,18 C90.36,18 100,32.33 100,50 C100,67.67 90.36,82 76,82 L24,82 C9.64,82 0,67.67 0,50 C0,32.33 9.64,18 24,18 Z',
  },
  {
    id: 'pil-verticaal',
    categorie: 'basis',
    naam: { uk: 'Вертикальна капсула', nl: 'Verticale pil' },
    viewBox: '0 0 100 100',
    pathD: 'M18,24 C18,9.64 32.33,0 50,0 C67.67,0 82,9.64 82,24 L82,76 C82,90.36 67.67,100 50,100 C32.33,100 18,90.36 18,76 Z',
  },
  {
    id: 'boog-klassiek',
    categorie: 'basis',
    naam: { uk: 'Класична арка', nl: 'Klassieke boog' },
    viewBox: '0 0 100 100',
    pathD: 'M6,50 C6,22.39 25.7,0 50,0 C74.3,0 94,22.39 94,50 L94,100 L6,100 Z',
  },
  {
    id: 'boog-omgekeerd',
    categorie: 'basis',
    naam: { uk: 'Перевернута арка', nl: 'Omgekeerde boog' },
    viewBox: '0 0 100 100',
    pathD: 'M6,0 L94,0 L94,50 C94,77.61 74.3,100 50,100 C25.7,100 6,77.61 6,50 Z',
  },
  {
    id: 'portaal-venster',
    categorie: 'basis',
    naam: { uk: 'Вікно-портал', nl: 'Portaalvenster' },
    viewBox: '0 0 100 100',
    pathD: 'M12,38 C12,15.91 29.01,0 50,0 C70.99,0 88,15.91 88,38 L88,92 C88,96.42 84.42,100 80,100 L20,100 C15.58,100 12,96.42 12,92 Z',
  },

  // 10..19: Геометричні багатокутники
  {
    id: 'ruit',
    categorie: 'geometrie',
    naam: { uk: 'Ромб', nl: 'Ruit' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 L100,50 L50,100 L0,50 Z',
  },
  {
    id: 'ruit-afgerond',
    categorie: 'geometrie',
    naam: { uk: 'М’який ромб', nl: 'Afgeronde ruit' },
    viewBox: '0 0 100 100',
    pathD: 'M43,7 Q50,0 57,7 L93,43 Q100,50 93,57 L57,93 Q50,100 43,93 L7,57 Q0,50 7,43 Z',
  },
  {
    id: 'driehoek-omhoog',
    categorie: 'geometrie',
    naam: { uk: 'Трикутник угору', nl: 'Driehoek omhoog' },
    viewBox: '0 0 100 100',
    pathD: 'M50,4 L98,96 L2,96 Z',
  },
  {
    id: 'driehoek-omlaag',
    categorie: 'geometrie',
    naam: { uk: 'Трикутник униз', nl: 'Driehoek omlaag' },
    viewBox: '0 0 100 100',
    pathD: 'M2,4 L98,4 L50,96 Z',
  },
  {
    id: 'vijfhoek',
    categorie: 'geometrie',
    naam: { uk: 'П’ятикутник', nl: 'Vijfhoek' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 L98,37 L80,96 L20,96 L2,37 Z',
  },
  {
    id: 'zeshoek',
    categorie: 'geometrie',
    naam: { uk: 'Шестикутник', nl: 'Zeshoek' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 L93.3,25 L93.3,75 L50,100 L6.7,75 L6.7,25 Z',
  },
  {
    id: 'zeshoek-plat',
    categorie: 'geometrie',
    naam: { uk: 'Горизонтальний шестикутник', nl: 'Platte zeshoek' },
    viewBox: '0 0 100 100',
    pathD: 'M25,6.7 L75,6.7 L100,50 L75,93.3 L25,93.3 L0,50 Z',
  },
  {
    id: 'achthoek',
    categorie: 'geometrie',
    naam: { uk: 'Восьмикутник', nl: 'Achthoek' },
    viewBox: '0 0 100 100',
    pathD: 'M30,0 L70,0 L100,30 L100,70 L70,100 L30,100 L0,70 L0,30 Z',
  },
  {
    id: 'trapezium',
    categorie: 'geometrie',
    naam: { uk: 'Трапеція', nl: 'Trapezium' },
    viewBox: '0 0 100 100',
    pathD: 'M16,6 L84,6 L100,94 L0,94 Z',
  },
  {
    id: 'kruis-afgerond',
    categorie: 'geometrie',
    naam: { uk: 'Плюсова форма', nl: 'Afgerond kruis' },
    viewBox: '0 0 100 100',
    pathD: 'M34,0 L66,0 L66,34 L100,34 L100,66 L66,66 L66,100 L34,100 L34,66 L0,66 L0,34 L34,34 Z',
  },

  // 20..28: Діагоналі та зрізані кути
  {
    id: 'diagonaal-links',
    categorie: 'diagonaal',
    naam: { uk: 'Діагональний зріз ліворуч', nl: 'Diagonale snede links' },
    viewBox: '0 0 100 100',
    pathD: 'M18,0 L100,0 L82,100 L0,100 Z',
  },
  {
    id: 'diagonaal-rechts',
    categorie: 'diagonaal',
    naam: { uk: 'Діагональний зріз праворуч', nl: 'Diagonale snede rechts' },
    viewBox: '0 0 100 100',
    pathD: 'M0,0 L82,0 L100,100 L18,100 Z',
  },
  {
    id: 'diagonaal-hoek',
    categorie: 'diagonaal',
    naam: { uk: 'Скошена плашка', nl: 'Schuine onderkant' },
    viewBox: '0 0 100 100',
    pathD: 'M0,0 L100,0 L100,78 L0,100 Z',
  },
  {
    id: 'diagonaal-boven',
    categorie: 'diagonaal',
    naam: { uk: 'Скошений верх', nl: 'Schuine bovenkant' },
    viewBox: '0 0 100 100',
    pathD: 'M0,22 L100,0 L100,100 L0,100 Z',
  },
  {
    id: 'hoek-afgesneden-2',
    categorie: 'diagonaal',
    naam: { uk: 'Зрізані два кути', nl: 'Twee schuine hoeken' },
    viewBox: '0 0 100 100',
    pathD: 'M20,0 L100,0 L100,80 L80,100 L0,100 L0,20 Z',
  },
  {
    id: 'hoek-afgesneden-4',
    categorie: 'diagonaal',
    naam: { uk: 'Зрізані чотири кути', nl: 'Vier schuine hoeken' },
    viewBox: '0 0 100 100',
    pathD: 'M18,0 L82,0 L100,18 L100,82 L82,100 L18,100 L0,82 L0,18 Z',
  },
  {
    id: 'gevouwen-hoek',
    categorie: 'diagonaal',
    naam: { uk: 'Аркуш із кутиком', nl: 'Gevouwen hoek' },
    viewBox: '0 0 100 100',
    pathD: 'M0,0 L72,0 L100,28 L100,100 L0,100 Z',
  },
  {
    id: 'pijl-rechts',
    categorie: 'diagonaal',
    naam: { uk: 'Шеврон праворуч', nl: 'Pijlvorm rechts' },
    viewBox: '0 0 100 100',
    pathD: 'M0,0 L74,0 L100,50 L74,100 L0,100 L18,50 Z',
  },
  {
    id: 'lint-vlag',
    categorie: 'diagonaal',
    naam: { uk: 'Стрічка-вимпел', nl: 'Lint met inkeping' },
    viewBox: '0 0 100 100',
    pathD: 'M0,0 L100,0 L100,100 L50,82 L0,100 Z',
  },

  // 29..36: Хвилі, хмари й органічні форми
  {
    id: 'golf-boven',
    categorie: 'organisch',
    naam: { uk: 'Хвиля зверху', nl: 'Golf boven' },
    viewBox: '0 0 100 100',
    pathD: 'M0,18 C25,0 50,36 75,18 C88,8 95,12 100,18 L100,100 L0,100 Z',
  },
  {
    id: 'golf-dubbel',
    categorie: 'organisch',
    naam: { uk: 'Подвійна хвиля', nl: 'Dubbele golf' },
    viewBox: '0 0 100 100',
    pathD: 'M0,16 C25,0 50,32 75,16 C88,8 96,12 100,16 L100,84 C75,100 50,68 25,84 C12,92 4,88 0,84 Z',
  },
  {
    id: 'wolk',
    categorie: 'organisch',
    naam: { uk: 'Хмара', nl: 'Wolk' },
    viewBox: '0 0 100 100',
    pathD: 'M24,82 C10,82 2,72 2,60 C2,49 10,40 20,39 C22,22 36,12 52,14 C65,15 75,24 78,36 C89,37 98,46 98,58 C98,71 88,82 74,82 Z',
  },
  {
    id: 'organisch-vlek-1',
    categorie: 'organisch',
    naam: { uk: 'Органічна краплина 1', nl: 'Organische vorm 1' },
    viewBox: '0 0 100 100',
    pathD: 'M52,4 C78,2 96,22 97,49 C98,75 76,97 48,96 C21,95 3,77 4,50 C5,23 26,6 52,4 Z',
  },
  {
    id: 'organisch-vlek-2',
    categorie: 'organisch',
    naam: { uk: 'Органічна краплина 2', nl: 'Organische vorm 2' },
    viewBox: '0 0 100 100',
    pathD: 'M46,6 C68,0 92,16 96,42 C100,68 82,94 54,96 C27,98 6,79 4,54 C2,29 24,12 46,6 Z',
  },
  {
    id: 'kiezel',
    categorie: 'organisch',
    naam: { uk: 'Річкова галька', nl: 'Kiezelsteen' },
    viewBox: '0 0 100 100',
    pathD: 'M26,12 C50,4 82,12 92,38 C102,64 86,90 56,94 C26,98 4,80 4,52 C4,28 12,17 26,12 Z',
  },
  {
    id: 'blad',
    categorie: 'organisch',
    naam: { uk: 'Листок', nl: 'Blad' },
    viewBox: '0 0 100 100',
    pathD: 'M94,6 C50,6 14,32 8,74 C6,86 6,94 6,94 C6,94 14,94 26,92 C68,86 94,50 94,6 Z',
  },
  {
    id: 'spat',
    categorie: 'organisch',
    naam: { uk: 'Хвилястий контур', nl: 'Organische spetter' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 C62,10 78,4 86,18 C94,32 98,46 92,62 C86,78 92,90 74,94 C56,98 42,92 26,94 C10,96 2,82 6,64 C10,46 2,30 14,18 C26,6 38,0 50,2 Z',
  },

  // 37..45: Пелюстки, зірки, серце, щит, крапля, діалоги
  {
    id: 'bloemblad',
    categorie: 'decoratief',
    naam: { uk: 'Пелюстка', nl: 'Bloemblad' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 C78,18 92,46 84,72 C76,94 62,100 50,100 C38,100 24,94 16,72 C8,46 22,18 50,0 Z',
  },
  {
    id: 'klaver-vier',
    categorie: 'decoratief',
    naam: { uk: 'Чотирилисник', nl: 'Klavertje vier' },
    viewBox: '0 0 100 100',
    pathD: 'M50,26 C50,10 66,0 80,8 C94,16 94,36 78,44 C94,52 94,72 80,82 C66,92 50,84 50,70 C50,84 34,92 20,82 C6,72 6,52 22,44 C6,36 6,16 20,8 C34,0 50,10 50,26 Z',
  },
  {
    id: 'bloem-acht',
    categorie: 'decoratief',
    naam: { uk: 'Квітка-вісімка', nl: 'Achtbladige bloem' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 C60,2 64,14 70,18 C78,22 88,16 94,24 C100,32 90,42 94,50 C98,58 100,70 92,78 C84,86 76,78 68,84 C60,90 60,98 50,98 C40,98 40,90 32,84 C24,78 16,86 8,78 C0,70 2,58 6,50 C10,42 0,32 6,24 C12,16 22,22 30,18 C36,14 40,2 50,2 Z',
  },
  {
    id: 'ster-4',
    categorie: 'decoratief',
    naam: { uk: 'Чотирикутна зірка', nl: 'Vierpuntige ster' },
    viewBox: '0 0 100 100',
    pathD: 'M50,0 C54,32 68,46 100,50 C68,54 54,68 50,100 C46,68 32,54 0,50 C32,46 46,32 50,0 Z',
  },
  {
    id: 'ster-5',
    categorie: 'decoratief',
    naam: { uk: 'П’ятикутна зірка', nl: 'Vijfpuntige ster' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 L63,35 L98,37 L71,60 L80,95 L50,75 L20,95 L29,60 L2,37 L37,35 Z',
  },
  {
    id: 'zegel-12',
    categorie: 'decoratief',
    naam: { uk: 'Хвиляста печатка', nl: 'Gekarteld zegel' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 L60,12 L74,7 L78,21 L93,24 L89,38 L98,50 L89,62 L93,76 L78,79 L74,93 L60,88 L50,98 L40,88 L26,93 L22,79 L7,76 L11,62 L2,50 L11,38 L7,24 L22,21 L26,7 L40,12 Z',
  },
  {
    id: 'hart',
    categorie: 'decoratief',
    naam: { uk: 'Серце', nl: 'Hart' },
    viewBox: '0 0 100 100',
    pathD: 'M50,92 C50,92 6,64 6,33 C6,16 19,4 34,4 C43,4 48,10 50,16 C52,10 57,4 66,4 C81,4 94,16 94,33 C94,64 50,92 50,92 Z',
  },
  {
    id: 'schild',
    categorie: 'decoratief',
    naam: { uk: 'Щит', nl: 'Schild' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 L92,16 L92,48 C92,74 72,91 50,98 C28,91 8,74 8,48 L8,16 Z',
  },
  {
    id: 'druppel',
    categorie: 'decoratief',
    naam: { uk: 'Крапля', nl: 'Druppel' },
    viewBox: '0 0 100 100',
    pathD: 'M50,2 C50,2 90,48 90,68 C90,88 72,98 50,98 C28,98 10,88 10,68 C10,48 50,2 50,2 Z',
  },
];

/** Карта зворотної сумісності для старих псевдонімів ID масок до канонічних 45 ID. */
export const MASKER_LEGACY_ALIASEN: Readonly<Record<string, string>> = {
  ovaal: 'ovaal-horizontaal',
  'ovaal-staand': 'ovaal-verticaal',
  pil: 'pil-horizontaal',
  squircle: 'superellips',
  'boog-1': 'boog-klassiek',
  'venster-hoog': 'portaal-venster',
  'stadium-vert': 'pil-verticaal',
  'afgerond-1': 'hoek-afgesneden-2',
  'blob-1': 'organisch-vlek-1',
  'blob-2': 'organisch-vlek-2',
  'blob-3': 'wolk',
  'blob-4': 'kiezel',
  'blob-5': 'spat',
  'blob-6': 'ovaal-horizontaal',
  bloemblaadje: 'bloemblad',
  'zeshoek-liggend': 'zeshoek-plat',
  'driehoek-rechts': 'pijl-rechts',
  'driehoek-links': 'diagonaal-links',
  'parallellogram-rechts': 'diagonaal-rechts',
  'parallellogram-links': 'diagonaal-links',
  'ster-6': 'zegel-12',
  'ster-8': 'ster-4',
  'chevron-rechts': 'pijl-rechts',
  ticket: 'lint-vlag',
  'schuin-snit': 'diagonaal-hoek',
  afgeschuind: 'hoek-afgesneden-4',
  kruis: 'kruis-afgerond',
};

/** Повертає канонічний ідентифікатор маски (включно зі старими псевдонімами). */
export function normaliseerMaskerId(maskerId?: string | null): string {
  if (!maskerId) return '';
  const schoon = String(maskerId).trim().toLowerCase();
  return MASKER_LEGACY_ALIASEN[schoon] || schoon;
}

/** Знаходить маску зображення за ідентифікатором (підтримує всі 45 масок і застарілі псевдоніми). */
export function vindAfbeeldingMasker(maskerId?: string | null): AfbeeldingMaskerDef | undefined {
  const canon = normaliseerMaskerId(maskerId);
  if (!canon) return undefined;
  return AFBEELDING_MASKERS.find((m) => m.id === canon);
}

/** Перетворює координати SVG path (0..100) на нормалізовані 0..1 для `clipPathUnits="objectBoundingBox"`. */
export function maakNormalizedClipPathD(pathD: string): string {
  return pathD.replace(/-?\d+(?:\.\d+)?/g, (num) => {
    const scaled = Number(num) / 100;
    return Number.isFinite(scaled) ? scaled.toFixed(4).replace(/\.?0+$/, '') : '0';
  });
}

export type GeunificeerdeMaskerCategorie = 'basis' | 'organisch' | 'geometrie' | 'embleem' | 'kader';

export interface GeunificeerdSvgMaskerVorm {
  id: string;
  naam: { uk: string; nl: string };
  categorie: GeunificeerdeMaskerCategorie;
  viewBox: string;
  pathD: string;
  clipPathInnerHtml: string;
}

const CATEGORIE_NAAR_VORM_CATEGORIE: Readonly<Record<MaskerCategorie, GeunificeerdeMaskerCategorie>> = {
  basis: 'basis',
  geometrie: 'geometrie',
  organisch: 'organisch',
  diagonaal: 'kader',
  decoratief: 'embleem',
};

export function maakClipPathInnerHtmlVoorMasker(masker: AfbeeldingMaskerDef): string {
  if (masker.id === 'cirkel') {
    return '<circle cx="0.5" cy="0.5" r="0.5" />';
  }
  if (masker.id === 'zeshoek') {
    return '<polygon points="0.5,0 0.933,0.25 0.933,0.75 0.5,1 0.067,0.75 0.067,0.25" />';
  }
  const normD = maakNormalizedClipPathD(masker.pathD);
  return `<path d="${normD}" />`;
}

/** Повертає уніфіковане векторне визначення (`clipPathInnerHtml` + `pathD` + `viewBox="0 0 100 100"`) для будь-якої з 45 масок. */
export function vindSvgMaskerVorm(maskerId?: string | null): GeunificeerdSvgMaskerVorm | undefined {
  const masker = vindAfbeeldingMasker(maskerId);
  if (!masker) return undefined;
  return {
    id: masker.id,
    naam: masker.naam,
    categorie: CATEGORIE_NAAR_VORM_CATEGORIE[masker.categorie],
    viewBox: masker.viewBox,
    pathD: masker.pathD,
    clipPathInnerHtml: maakClipPathInnerHtmlVoorMasker(masker),
  };
}

/** Генерує чистий inline SVG `<clipPath>` для заданої маски (без зовнішніх залежностей і DOM). */
export function bouwMaskerClipPathSvg(maskerId: string, clipId: string): string {
  const masker = vindAfbeeldingMasker(maskerId);
  if (!masker) return '';
  const schoneClipId = String(clipId || 'sb-mask').replace(/[^a-zA-Z0-9_-]/g, '');
  const inner = maakClipPathInnerHtmlVoorMasker(masker);
  return `<svg width="0" height="0" aria-hidden="true" style="position:absolute;overflow:hidden"><defs><clipPath id="${schoneClipId}" clipPathUnits="objectBoundingBox">${inner}</clipPath></defs></svg>`;
}

export interface VormVectorPad {
  d: string;
  fillMode: 'currentColor' | 'none';
  strokeMode?: 'currentColor' | 'none';
  strokeWidth?: number;
  opacity?: number;
}

export interface VormVectorDef {
  id: string;
  categorie: 'badge' | 'decoratie' | 'verdeler' | 'stempel';
  naam: { uk: string; nl: string };
  viewBox: string;
  paden: readonly VormVectorPad[];
}

/** 18 перефарбовуваних декоративних векторних SVG-фігур і роздільників. */
export const VORM_VECTOR_BIBLIOTHEEK: readonly VormVectorDef[] = [
  {
    id: 'badge-pil',
    categorie: 'badge',
    naam: { uk: 'Акцентна плашка', nl: 'Accentbadge' },
    viewBox: '0 0 120 44',
    paden: [{ d: 'M22,2 L98,2 C109.05,2 118,10.95 118,22 C118,33.05 109.05,42 98,42 L22,42 C10.95,42 2,33.05 2,22 C2,10.95 10.95,2 22,2 Z', fillMode: 'currentColor' }],
  },
  {
    id: 'stempel-ster',
    categorie: 'stempel',
    naam: { uk: 'Зіркова печатка', nl: 'Sterzegel' },
    viewBox: '0 0 100 100',
    paden: [{ d: 'M50,4 L60,16 L76,11 L79,27 L94,32 L87,47 L96,60 L83,70 L85,86 L69,87 L61,98 L47,90 L33,97 L26,84 L11,83 L15,67 L4,55 L14,42 L10,27 L25,22 L30,7 L44,14 Z', fillMode: 'currentColor' }],
  },
  {
    id: 'vonk-cluster',
    categorie: 'decoratie',
    naam: { uk: 'Іскри акценту', nl: 'Vonkencluster' },
    viewBox: '0 0 100 100',
    paden: [
      { d: 'M42,8 C45,30 52,37 74,40 C52,43 45,50 42,72 C39,50 32,43 10,40 C32,37 39,30 42,8 Z', fillMode: 'currentColor' },
      { d: 'M78,60 C80,71 84,75 94,77 C84,79 80,83 78,94 C76,83 72,79 62,77 C72,75 76,71 78,60 Z', fillMode: 'currentColor', opacity: 0.72 },
    ],
  },
  {
    id: 'cirkel-ringen',
    categorie: 'decoratie',
    naam: { uk: 'Концентричні кільця', nl: 'Concentrische ringen' },
    viewBox: '0 0 100 100',
    paden: [
      { d: 'M50,8 C73.2,8 92,26.8 92,50 C92,73.2 73.2,92 50,92 C26.8,92 8,73.2 8,50 C8,26.8 26.8,8 50,8 Z', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 },
      { d: 'M50,24 C64.36,24 76,35.64 76,50 C76,64.36 64.36,76 50,76 C35.64,76 24,64.36 24,50 C24,35.64 35.64,24 50,24 Z', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 3, opacity: 0.65 },
    ],
  },
  {
    id: 'golf-lijn',
    categorie: 'verdeler',
    naam: { uk: 'Хвилястий підпис', nl: 'Golflijn' },
    viewBox: '0 0 160 28',
    paden: [{ d: 'M4,14 Q24,2 44,14 T84,14 T124,14 T156,14', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 }],
  },
  {
    id: 'zigzag-lijn',
    categorie: 'verdeler',
    naam: { uk: 'Зигзаг-роздільник', nl: 'Zigzaglijn' },
    viewBox: '0 0 160 28',
    paden: [{ d: 'M4,20 L20,6 L36,20 L52,6 L68,20 L84,6 L100,20 L116,6 L132,20 L148,6 L156,14', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 3.5 }],
  },
  {
    id: 'boog-onderstreping',
    categorie: 'verdeler',
    naam: { uk: 'Дугове підкреслення', nl: 'Boogaccent' },
    viewBox: '0 0 160 28',
    paden: [{ d: 'M8,20 Q80,2 152,20', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4.5 }],
  },
  {
    id: 'stippen-rij',
    categorie: 'verdeler',
    naam: { uk: 'Тріо крапок', nl: 'Drie stippen' },
    viewBox: '0 0 120 24',
    paden: [
      { d: 'M32,12 C32,15.3 29.3,18 26,18 C22.7,18 20,15.3 20,12 C20,8.7 22.7,6 26,6 C29.3,6 32,8.7 32,12 Z', fillMode: 'currentColor' },
      { d: 'M66,12 C66,15.3 63.3,18 60,18 C56.7,18 54,15.3 54,12 C54,8.7 56.7,6 60,6 C63.3,6 66,8.7 66,12 Z', fillMode: 'currentColor', opacity: 0.7 },
      { d: 'M100,12 C100,15.3 97.3,18 94,18 C90.7,18 88,15.3 88,12 C88,8.7 90.7,6 94,6 C97.3,6 100,8.7 100,12 Z', fillMode: 'currentColor', opacity: 0.45 },
    ],
  },
  {
    id: 'pijl-boog',
    categorie: 'decoratie',
    naam: { uk: 'Стрілка-вказівник', nl: 'Gebogen pijl' },
    viewBox: '0 0 120 60',
    paden: [
      { d: 'M10,46 Q56,8 102,28', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 },
      { d: 'M88,16 L106,30 L85,38', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 },
    ],
  },
  {
    id: 'zeshoek-omlijning',
    categorie: 'decoratie',
    naam: { uk: 'Контур шестикутника', nl: 'Zeshoeklijn' },
    viewBox: '0 0 100 100',
    paden: [{ d: 'M50,6 L89,28 L89,72 L50,94 L11,72 L11,28 Z', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 }],
  },
  {
    id: 'schild-embleem',
    categorie: 'stempel',
    naam: { uk: 'Емблема довіри', nl: 'Vertrouwensschild' },
    viewBox: '0 0 100 100',
    paden: [
      { d: 'M50,6 L86,18 L86,48 C86,70 69,86 50,94 C31,86 14,70 14,48 L14,18 Z', fillMode: 'currentColor', opacity: 0.16 },
      { d: 'M50,6 L86,18 L86,48 C86,70 69,86 50,94 C31,86 14,70 14,48 L14,18 Z', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 },
      { d: 'M34,50 L45,62 L68,38', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 5 },
    ],
  },
  {
    id: 'kroon-merk',
    categorie: 'stempel',
    naam: { uk: 'Преміум-відзнака', nl: 'Kroonembleem' },
    viewBox: '0 0 100 80',
    paden: [
      { d: 'M12,62 L18,22 L38,40 L50,14 L62,40 L82,22 L88,62 Z', fillMode: 'currentColor' },
      { d: 'M14,68 L86,68', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 5 },
    ],
  },
  {
    id: 'blad-takje',
    categorie: 'decoratie',
    naam: { uk: 'Ботанічна гілка', nl: 'Botanisch takje' },
    viewBox: '0 0 100 100',
    paden: [
      { d: 'M18,84 Q46,56 82,16', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 3.5 },
      { d: 'M46,54 C30,48 24,34 32,24 C46,28 52,40 46,54 Z', fillMode: 'currentColor' },
      { d: 'M62,38 C68,54 82,58 90,48 C84,36 74,32 62,38 Z', fillMode: 'currentColor' },
    ],
  },
  {
    id: 'haakjes-kader',
    categorie: 'decoratie',
    naam: { uk: 'Кутові дужки', nl: 'Hoekhaakjes' },
    viewBox: '0 0 120 80',
    paden: [
      { d: 'M24,10 L10,10 L10,70 L24,70', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 },
      { d: 'M96,10 L110,10 L110,70 L96,70', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4 },
    ],
  },
  {
    id: 'ruit-trio',
    categorie: 'verdeler',
    naam: { uk: 'Три ромби', nl: 'Drie ruiten' },
    viewBox: '0 0 120 28',
    paden: [
      { d: 'M28,4 L38,14 L28,24 L18,14 Z', fillMode: 'currentColor', opacity: 0.55 },
      { d: 'M60,2 L72,14 L60,26 L48,14 Z', fillMode: 'currentColor' },
      { d: 'M92,4 L102,14 L92,24 L82,14 Z', fillMode: 'currentColor', opacity: 0.55 },
    ],
  },
  {
    id: 'lint-strik',
    categorie: 'badge',
    naam: { uk: 'Стрічка-банер', nl: 'Lintbanner' },
    viewBox: '0 0 160 44',
    paden: [{ d: 'M6,6 L154,6 L142,22 L154,38 L6,38 L18,22 Z', fillMode: 'currentColor' }],
  },
  {
    id: 'dubbel-slash',
    categorie: 'verdeler',
    naam: { uk: 'Діагональний розділювач', nl: 'Diagonale markering' },
    viewBox: '0 0 120 32',
    paden: [
      { d: 'M34,28 L52,4', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4.5 },
      { d: 'M54,28 L72,4', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4.5 },
      { d: 'M74,28 L92,4', fillMode: 'none', strokeMode: 'currentColor', strokeWidth: 4.5, opacity: 0.5 },
    ],
  },
  {
    id: 'golf-paneel',
    categorie: 'badge',
    naam: { uk: 'Органічна підкладка', nl: 'Organische achtergrond' },
    viewBox: '0 0 120 80',
    paden: [{ d: 'M22,12 C56,2 98,10 108,36 C118,62 94,76 58,74 C22,72 6,58 8,36 C10,20 14,15 22,12 Z', fillMode: 'currentColor' }],
  },
];

export type ElementCategorieId =
  | 'tekst'
  | 'knoppen'
  | 'afbeeldingen'
  | 'vormen-en-iconen'
  | 'verdelers'
  | 'containers'
  | 'kaarten'
  | 'interactieve-blokken'
  | 'accordeon-en-faq'
  | 'galerijen'
  | 'navigatie-en-zoeken'
  | 'media-spelers'
  | 'formulieren-en-cms'
  | 'kaarten-en-sociaal'
  | 'handel-en-boeking'
  | 'code-en-widgets';

export interface ElementCategorieDef {
  id: ElementCategorieId;
  naam: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
}

/** Повна матриця з 16 категорій елементів візуального конструктора. */
export const ELEMENT_CATEGORIEEN: readonly ElementCategorieDef[] = [
  { id: 'tekst', naam: { uk: 'Заголовки та текст', nl: 'Tekst & koppen' }, beschrijving: { uk: 'Заголовки H1–H6, абзаци, списки', nl: 'Koppen H1–H6 en alinea’s' } },
  { id: 'knoppen', naam: { uk: 'Кнопки та CTA', nl: 'Knoppen & actie' }, beschrijving: { uk: 'Основні, контурні й іконні кнопки', nl: 'Primaire, secundaire en icoonknoppen' } },
  { id: 'afbeeldingen', naam: { uk: 'Зображення та маски', nl: 'Afbeeldingen & maskers' }, beschrijving: { uk: 'Фото з 45 SVG-масками та фокус-точкою', nl: 'Beelden met 45 SVG-maskers en focuspunt' } },
  { id: 'vormen-en-iconen', naam: { uk: 'Фігури й значки', nl: 'Vormen & iconen' }, beschrijving: { uk: 'Перефарбовувані вектори та значки', nl: 'Kleurbare vectoren en iconen' } },
  { id: 'verdelers', naam: { uk: 'Лінії та розділювачі', nl: 'Lijnen & verdelers' }, beschrijving: { uk: 'Горизонтальні лінії та SVG-орнаменти', nl: 'Horizontale lijnen en SVG-verdelers' } },
  { id: 'containers', naam: { uk: 'Контейнери та стеки', nl: 'Containers & stapels' }, beschrijving: { uk: 'Групування, флекс-ряди та стеки', nl: 'Groepering, rijen en verticale stapels' } },
  { id: 'kaarten', naam: { uk: 'Картки послуг і фактів', nl: 'Kaarten & feiten' }, beschrijving: { uk: 'Охайні картки переваг і тарифів', nl: 'Overzichtelijke kaarten en hoogtepunten' } },
  { id: 'interactieve-blokken', naam: { uk: 'Слайдшоу і вкладки', nl: 'Diashows & tabbladen' }, beschrijving: { uk: 'Перемикання слайдів і вкладок на місці', nl: 'Interactieve diashows en tabbladen' } },
  { id: 'accordeon-en-faq', naam: { uk: 'Акордеон і FAQ', nl: 'Accordeon & FAQ' }, beschrijving: { uk: 'Розгортані блоки запитань і відповідей', nl: 'Uitklapbare vragen en antwoorden' } },
  { id: 'galerijen', naam: { uk: 'Галереї робіт', nl: 'Galerijen' }, beschrijving: { uk: 'Сітка, мозаїка та карусель фото', nl: 'Raster, mozaïek en carrousel' } },
  { id: 'navigatie-en-zoeken', naam: { uk: 'Меню й миттєвий пошук', nl: 'Menu & zoeken' }, beschrijving: { uk: 'Адаптивне меню та пошук по сайту', nl: 'Responsief menu en directe zoekbalk' } },
  { id: 'media-spelers', naam: { uk: 'Відео, аудіо й Lottie', nl: 'Video, audio & Lottie' }, beschrijving: { uk: 'Медіаплеєри та легкі векторні анімації', nl: 'Mediaspelers en lichte vectoranimaties' } },
  { id: 'formulieren-en-cms', naam: { uk: 'Форми та CMS-репітери', nl: 'Formulieren & CMS' }, beschrijving: { uk: 'Контактні форми й динамічні списки CMS', nl: 'Contactformulieren en dynamische CMS-lijsten' } },
  { id: 'kaarten-en-sociaal', naam: { uk: 'Карта OSM і соцмережі', nl: 'Kaart & sociaal' }, beschrijving: { uk: 'Безкоштовна карта OpenStreetMap і кнопки поширення', nl: 'Gratis OpenStreetMap-kaart en deelknoppen' } },
  { id: 'handel-en-boeking', naam: { uk: 'Блог, пропозиції й запис', nl: 'Blog, aanbod & boeking' }, beschrijving: { uk: 'Статті блогу, вітрина товарів і бронювання', nl: 'Blogartikelen, aanbodkaarten en afspraken' } },
  { id: 'code-en-widgets', naam: { uk: 'Віджети й HTML-пісочниця', nl: 'Widgets & code' }, beschrijving: { uk: 'Ізольовані калькулятори та кастомний HTML/CSS', nl: 'Geïsoleerde calculators en eigen HTML/CSS' } },
];

export interface ElementCatalogusItem {
  id: string;
  categorie: ElementCategorieId;
  soort: SiteElementSoort;
  titel: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  zoekwoorden: string;
  standaardPatch?: Partial<Pick<SiteElement, 'naam' | 'niveau' | 'tekst' | 'subtekst' | 'vorm'>> & {
    stijlPatch?: Partial<SiteElement['stijl']>;
  };
}

/** Повний двомовний каталог елементів, що покриває всі 16 категорій і 26 типів `SiteElementSoort`. */
export const ELEMENT_CATALOGUS_ITEMS: readonly ElementCatalogusItem[] = [
  {
    id: 'cat-kop-h1',
    categorie: 'tekst',
    soort: 'kop',
    titel: { uk: 'Головний заголовок (H1)', nl: 'Hoofdkop (H1)' },
    beschrijving: { uk: 'Великий заголовок із токеном типографіки H1.', nl: 'Prominente titel gekoppeld aan typografietoken H1.' },
    zoekwoorden: 'заголовок kop h1 title hero',
    standaardPatch: { niveau: 1, stijlPatch: { typografieToken: 'h1', groottePx: 46, gewicht: 800 } },
  },
  {
    id: 'cat-kop-h2',
    categorie: 'tekst',
    soort: 'kop',
    titel: { uk: 'Підзаголовок розділу (H2)', nl: 'Sectiekop (H2)' },
    beschrijving: { uk: 'Заголовок другого рівня для секції чи картки.', nl: 'Tweede niveau kop voor secties.' },
    zoekwoorden: 'підзаголовок h2 subkop heading',
    standaardPatch: { niveau: 2, stijlPatch: { typografieToken: 'h2', groottePx: 32, gewicht: 700 } },
  },
  {
    id: 'cat-tekst',
    categorie: 'tekst',
    soort: 'tekst',
    titel: { uk: 'Абзац тексту (P2)', nl: 'Alinea (P2)' },
    beschrijving: { uk: 'Основний текст із безпечним переносом довгих слів.', nl: 'Basistekst met veilige woordafbreking.' },
    zoekwoorden: 'текст абзац параграф tekst alinea p2',
    standaardPatch: { stijlPatch: { typografieToken: 'p2', groottePx: 16 } },
  },
  {
    id: 'cat-knop-primair',
    categorie: 'knoppen',
    soort: 'knop',
    titel: { uk: 'Основна кнопка дії', nl: 'Primaire actieknop' },
    beschrijving: { uk: 'Контрастна кнопка з 4 станами наведення і натискання.', nl: 'Contrastrijke knop met 4 interactiestaten.' },
    zoekwoorden: 'кнопка дія cta knop button primair',
    standaardPatch: { stijlPatch: { knopPreset: 'primair' } },
  },
  {
    id: 'cat-knop-secundair',
    categorie: 'knoppen',
    soort: 'knop',
    titel: { uk: 'Контурна кнопка зі значком', nl: 'Secundaire knop met icoon' },
    beschrijving: { uk: 'Другорядна кнопка з рамкою та текстом зі значком.', nl: 'Omlijnde knop met tekst en icoon.' },
    zoekwoorden: 'кнопка контурна другорядна secundair knop',
    standaardPatch: { stijlPatch: { knopPreset: 'secundair' } },
  },
  {
    id: 'cat-afbeelding',
    categorie: 'afbeeldingen',
    soort: 'afbeelding',
    titel: { uk: 'Зображення без маски', nl: 'Afbeelding (standaard)' },
    beschrijving: { uk: 'Адаптивне фото з точкою фокусу та кадруванням cover/contain.', nl: 'Responsieve afbeelding met focuspunt en uitsnede.' },
    zoekwoorden: 'фото зображення картинка afbeelding foto image',
    standaardPatch: { stijlPatch: { afbeeldingModus: 'cover', maskerFocus: { x: 50, y: 50 } } },
  },
  {
    id: 'cat-afbeelding-masker',
    categorie: 'afbeeldingen',
    soort: 'afbeelding',
    titel: { uk: 'Фігурне зображення (арка / маска)', nl: 'Afbeelding met SVG-masker' },
    beschrijving: { uk: 'Фото у формі арки, кола, хвилі або будь-якої з 45 масок.', nl: 'Afbeelding in boog-, cirkel- of een van 45 maskervormen.' },
    zoekwoorden: 'маска фото арка коло afbeelding masker boog cirkel',
    standaardPatch: { stijlPatch: { maskerId: 'boog-klassiek', afbeeldingModus: 'cover', maskerFocus: { x: 50, y: 40 } } },
  },
  {
    id: 'cat-vorm',
    categorie: 'vormen-en-iconen',
    soort: 'vorm',
    titel: { uk: 'Перефарбовувана SVG-фігура', nl: 'Kleurbare SVG-vorm' },
    beschrijving: { uk: 'Векторний бейдж, штамп або декоративна пляма.', nl: 'Vectorbadge, stempel of organische vorm.' },
    zoekwoorden: 'фігура вектор svg бейдж vorm vector badge',
  },
  {
    id: 'cat-icoon',
    categorie: 'vormen-en-iconen',
    soort: 'icoon',
    titel: { uk: 'Значок (Іконка SVG)', nl: 'Icoon (SVG)' },
    beschrijving: { uk: 'Чіткий масштабований значок у фірмовому кольорі.', nl: 'Scherp vectoricoon in uw merkkleur.' },
    zoekwoorden: 'іконка значок символ icoon icon badge',
  },
  {
    id: 'cat-verdeler',
    categorie: 'verdelers',
    soort: 'verdeler',
    titel: { uk: 'Лінія / Роздільник', nl: 'Lijn / Verdeler' },
    beschrijving: { uk: 'Охайна лінія або хвилястий декоративний роздільник.', nl: 'Subtiele lijn of golvende sectieverdeler.' },
    zoekwoorden: 'лінія розділювач межа verdeler lijn',
  },
  {
    id: 'cat-container',
    categorie: 'containers',
    soort: 'container',
    titel: { uk: 'Горизонтальний контейнер', nl: 'Horizontale container' },
    beschrijving: { uk: 'Гнучкий ряд для об’єднання кількох елементів.', nl: 'Flexibele rij om meerdere elementen te groeperen.' },
    zoekwoorden: 'контейнер група ряд container rij flex',
    standaardPatch: { naam: 'Контейнер (ряд)', stijlPatch: { indeling: 'rij', gapPx: 16 } },
  },
  {
    id: 'cat-stack',
    categorie: 'containers',
    soort: 'container',
    titel: { uk: 'Вертикальний стек (Stack)', nl: 'Verticale stapel (Stack)' },
    beschrijving: { uk: 'Послідовна вертикальна колонка елементів із рівним кроком.', nl: 'Verticale kolom met vaste tussenruimte.' },
    zoekwoorden: 'стек колонка stack kolom container',
    standaardPatch: { naam: 'Стек (Stack)', stijlPatch: { indeling: 'kolom', gapPx: 14 } },
  },
  {
    id: 'cat-kaart',
    categorie: 'kaarten',
    soort: 'kaart',
    titel: { uk: 'Картка переваги / послуги', nl: 'Voordeel- of dienstenkaart' },
    beschrijving: { uk: 'Готова картка із заголовком, описом, рамкою та тінню.', nl: 'Kaart met titel, toelichting, rand en schaduw.' },
    zoekwoorden: 'картка блок перевага kaart card',
  },
  {
    id: 'cat-diashow',
    categorie: 'interactieve-blokken',
    soort: 'diashow',
    titel: { uk: 'Слайдшоу (SlideshowBox)', nl: 'Diashow (SlideshowBox)' },
    beschrijving: { uk: 'Інтерактивна зміна слайдів із кнопками й індикаторами.', nl: 'Interactieve diashow met knoppen en indicatoren.' },
    zoekwoorden: 'слайдшоу слайдер карусель diashow slideshow',
  },
  {
    id: 'cat-tabs',
    categorie: 'interactieve-blokken',
    soort: 'tabs',
    titel: { uk: 'Вкладки (TabsBox)', nl: 'Tabbladen (TabsBox)' },
    beschrijving: { uk: 'Перемикання панелей вмісту на одному місці.', nl: 'Wisselen tussen inhoudspanelen op één plek.' },
    zoekwoorden: 'вкладки таби перемикач tabs tabbladen',
  },
  {
    id: 'cat-accordeon',
    categorie: 'accordeon-en-faq',
    soort: 'accordeon',
    titel: { uk: 'Акордеон / FAQ', nl: 'Accordeon / FAQ' },
    beschrijving: { uk: 'Розкривні списки для частих запитань і довідників.', nl: 'Uitklapbare lijst voor veelgestelde vragen.' },
    zoekwoorden: 'акордеон faq питання відповіді accordeon',
  },
  {
    id: 'cat-galerij-rooster',
    categorie: 'galerijen',
    soort: 'galerij',
    titel: { uk: 'Галерея (Сітка)', nl: 'Galerij (Raster)' },
    beschrijving: { uk: 'Рівномірна сітка робіт або світлин із Lightbox.', nl: 'Strak raster voor projecten en foto’s.' },
    zoekwoorden: 'галерея сітка фото galerij raster grid',
    standaardPatch: { naam: 'Галерея · сітка', stijlPatch: { indeling: 'raster', kolommen: 3 } },
  },
  {
    id: 'cat-galerij-mozaiek',
    categorie: 'galerijen',
    soort: 'galerij',
    titel: { uk: 'Галерея (Мозаїка)', nl: 'Galerij (Mozaïek)' },
    beschrijving: { uk: 'Щільна кладка карток різної висоти (Masonry).', nl: 'Speelse mozaïekindeling (Masonry).' },
    zoekwoorden: 'галерея мозаїка masonry galerij mozaiek',
    standaardPatch: { naam: 'Галерея · мозаїка', stijlPatch: { indeling: 'kolom', kolommen: 3 } },
  },
  {
    id: 'cat-galerij-carrousel',
    categorie: 'galerijen',
    soort: 'galerij',
    titel: { uk: 'Галерея (Карусель)', nl: 'Galerij (Carrousel)' },
    beschrijving: { uk: 'Горизонтальна стрічка слайдів із навігацією.', nl: 'Horizontale carrousel met navigatieknoppen.' },
    zoekwoorden: 'галерея карусель стрічка galerij carrousel',
    standaardPatch: { naam: 'Галерея · карусель', stijlPatch: { indeling: 'rij' } },
  },
  {
    id: 'cat-menu',
    categorie: 'navigatie-en-zoeken',
    soort: 'menu',
    titel: { uk: 'Меню + мобільна шторка', nl: 'Menu + mobiel dialoogmenu' },
    beschrijving: { uk: 'Десктоп-меню з доступним мобільним меню (Escape, ARIA).', nl: 'Navigatiebalk met toegankelijk mobiel menu.' },
    zoekwoorden: 'меню навігація шапка menu navigatie',
  },
  {
    id: 'cat-zoekbalk',
    categorie: 'navigatie-en-zoeken',
    soort: 'zoekbalk',
    titel: { uk: 'Миттєвий пошук по сайту', nl: 'Directe sitezoekbalk' },
    beschrijving: { uk: 'Живий пошук по всіх сторінках, секціях та CMS.', nl: 'Direct zoeken in pagina’s, secties en CMS-items.' },
    zoekwoorden: 'пошук миттєвий рядок zoekbalk search',
  },
  {
    id: 'cat-video',
    categorie: 'media-spelers',
    soort: 'video',
    titel: { uk: 'Відеоплеєр із постером', nl: 'Videospeler met poster' },
    beschrijving: { uk: 'Доступне відео з постером і кнопкою Відтворити / Пауза.', nl: 'Toegankelijke video met poster en afspeelknop.' },
    zoekwoorden: 'відео плеєр фонове відео video speler',
  },
  {
    id: 'cat-audio',
    categorie: 'media-spelers',
    soort: 'audio',
    titel: { uk: 'Аудіоплеєр', nl: 'Audiospeler' },
    beschrijving: { uk: 'Компактний плеєр подкастів і аудіозаписів.', nl: 'Compacte speler voor podcasts en audiofragmenten.' },
    zoekwoorden: 'аудіо звук подкаст музика audio speler',
  },
  {
    id: 'cat-lottie',
    categorie: 'media-spelers',
    soort: 'lottie',
    titel: { uk: 'Векторний плеєр Lottie JSON', nl: 'Lottie JSON-speler' },
    beschrijving: { uk: 'Легкий SVG-плеєр для векторних анімацій Lottie.', nl: 'Lichte SVG-speler voor Lottie JSON-animaties.' },
    zoekwoorden: 'lottie json вектор анімація svg',
  },
  {
    id: 'cat-formulier',
    categorie: 'formulieren-en-cms',
    soort: 'formulier',
    titel: { uk: 'Форма заявки (Form v4)', nl: 'Aanvraagformulier (Form v4)' },
    beschrijving: { uk: 'Збір заявок прямо в CRM без зайвих посередників.', nl: 'Verzamel aanvragen direct in uw CRM.' },
    zoekwoorden: 'форма заявка контакт formulier contact',
  },
  {
    id: 'cat-repeater',
    categorie: 'formulieren-en-cms',
    soort: 'repeater',
    titel: { uk: 'Синхронний CMS-репітер', nl: 'Synchrone CMS-repeater' },
    beschrijving: { uk: 'Сітка чи список із прямою прив’язкою до колекцій CMS.', nl: 'Dynamisch overzicht gekoppeld aan een CMS-collectie.' },
    zoekwoorden: 'репітер cms колекція список repeater',
  },
  {
    id: 'cat-kaart-osm',
    categorie: 'kaarten-en-sociaal',
    soort: 'kaart-osm',
    titel: { uk: 'Карта OpenStreetMap (без ключів)', nl: 'OpenStreetMap-kaart (zonder sleutels)' },
    beschrijving: { uk: 'Вбудована інтерактивна карта без сторонніх API-ключів.', nl: 'Ingebouwde kaart zonder externe API-sleutels.' },
    zoekwoorden: 'карта мапа геолокація openstreetmap osm kaart',
  },
  {
    id: 'cat-sociaal',
    categorie: 'kaarten-en-sociaal',
    soort: 'sociaal',
    titel: { uk: 'Панель соцмереж і поширення', nl: 'Sociaal delen & profielen' },
    beschrijving: { uk: 'Чисті посилання без сторонніх трекерів і скриптів.', nl: 'Privacyvriendelijke deelknoppen zonder trackers.' },
    zoekwoorden: 'соцмережі поділитися посилання sociaal share',
  },
  {
    id: 'cat-blog-lijst',
    categorie: 'handel-en-boeking',
    soort: 'blog-lijst',
    titel: { uk: 'Віджет статей блогу', nl: 'Blogartikelen-widget' },
    beschrijving: { uk: 'Свіжі публікації з категорією, датою й описом.', nl: 'Recente artikelen met categorie en samenvatting.' },
    zoekwoorden: 'блог статті новини публікації blog lijst',
  },
  {
    id: 'cat-aanbod',
    categorie: 'handel-en-boeking',
    soort: 'aanbod',
    titel: { uk: 'Вітрина пропозицій (AANBOD)', nl: 'Aanbodkaarten-widget (AANBOD)' },
    beschrijving: { uk: 'Картки товарів і послуг із ціною та заявкою в CRM.', nl: 'Producten en diensten met prijs en directe aanvraag.' },
    zoekwoorden: 'товар послуга ціна вітрина пропозиція aanbod',
  },
  {
    id: 'cat-boeking',
    categorie: 'handel-en-boeking',
    soort: 'boeking',
    titel: { uk: 'Віджет бронювання (AFSPRAAK)', nl: 'Boekingswidget (AFSPRAAK)' },
    beschrijving: { uk: 'Вибір формату консультації та вільного часу запису.', nl: 'Tijdslot en afspraaktype direct reserveren.' },
    zoekwoorden: 'бронювання запис зустріч календар boeking afspraak',
  },
  {
    id: 'cat-widget-zandbak',
    categorie: 'code-en-widgets',
    soort: 'widget-zandbak',
    titel: { uk: 'HTML/CSS/JS віджет (пісочниця)', nl: 'HTML/CSS/JS-widget (zandbak)' },
    beschrijving: { uk: 'Ізольований кастомний компонент зі суворим CSP.', nl: 'Geïsoleerde eigen code met strikte CSP.' },
    zoekwoorden: 'код html css js пісочниця віджет калькулятор zandbak widget',
  },
];

export type SectieCategorieId =
  | 'hero'
  | 'over-ons'
  | 'diensten'
  | 'aanbod'
  | 'portfolio'
  | 'ervaringen'
  | 'team'
  | 'tarieven'
  | 'faq'
  | 'evenementen'
  | 'contact'
  | 'blog'
  | 'sticky-kaarten'
  | 'kopbalk'
  | 'voetbalk';

export interface SectieCategorieDef {
  id: SectieCategorieId;
  naam: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
}

/** Усі 15 категорій розділів для шухляди додавання та ШІ-генератора. */
export const SECTIE_CATEGORIEEN: readonly SectieCategorieDef[] = [
  { id: 'hero', naam: { uk: 'Головні екрани (Hero)', nl: 'Hoofdbanners (Hero)' }, beschrijving: { uk: 'Перший екран із заголовком, підписом і CTA', nl: 'Eerste indruk met H1, subtekst en actieknop' } },
  { id: 'over-ons', naam: { uk: 'Про нас та факти', nl: 'Over ons & kerncijfers' }, beschrijving: { uk: 'Історія бренду, місія й ключові показники', nl: 'Merkverhaal, missie en resultaten' } },
  { id: 'diensten', naam: { uk: 'Послуги та процеси', nl: 'Diensten & aanpak' }, beschrijving: { uk: 'Переваги, 3 кроки та формати співпраці', nl: 'Voordelen, stappenplan en werkwijze' } },
  { id: 'aanbod', naam: { uk: 'Вітрина пропозицій і CMS', nl: 'Aanbod & CMS-etalage' }, beschrijving: { uk: 'Товари, послуги й динамічні колекції', nl: 'Producten, diensten en CMS-overzichten' } },
  { id: 'portfolio', naam: { uk: 'Портфоліо та галереї', nl: 'Portfolio & galerijen' }, beschrijving: { uk: 'Кейси робіт у сітці, мозаїці чи слайдері', nl: 'Projecten in raster, mozaïek of diashow' } },
  { id: 'ervaringen', naam: { uk: 'Відгуки клієнтів', nl: 'Ervaringen van klanten' }, beschrijving: { uk: 'Соціальний доказ і цитати замовників', nl: 'Beoordelingen en klantervaringen' } },
  { id: 'team', naam: { uk: 'Команда фахівців', nl: 'Ons team' }, beschrijving: { uk: 'Картки експертів із ролями та профілями', nl: 'Overzicht van teamleden en specialismen' } },
  { id: 'tarieven', naam: { uk: 'Тарифи й пакети', nl: 'Tarieven & pakketten' }, beschrijving: { uk: 'Прозоре порівняння планів та умов', nl: 'Heldere vergelijking van pakketten' } },
  { id: 'faq', naam: { uk: 'Часті запитання (FAQ)', nl: 'Veelgestelde vragen (FAQ)' }, beschrijving: { uk: 'Акордеони й структуровані відповіді', nl: 'Uitklapbare antwoorden voor bezoekers' } },
  { id: 'evenementen', naam: { uk: 'Події та розклад', nl: 'Evenementen & agenda' }, beschrijving: { uk: 'Афіша подій, програми й реєстрація', nl: 'Programma, sprekers en aanmelding' } },
  { id: 'contact', naam: { uk: 'Контакти й карта', nl: 'Contact & kaart' }, beschrijving: { uk: 'Форми звернення, CTA-банери й карта OSM', nl: 'Formulieren, actieblokken en OSM-kaart' } },
  { id: 'blog', naam: { uk: 'Блог і публікації', nl: 'Blog & publicaties' }, beschrijving: { uk: 'Стрічка статей і редакційних нотаток', nl: 'Redactioneel overzicht van artikelen' } },
  { id: 'sticky-kaarten', naam: { uk: 'Закріплені картки при прокручуванні', nl: 'Vastgezette kaarten bij scrollen' }, beschrijving: { uk: 'Ефектні картки з фіксацією під час прокручування', nl: 'Gelaagde kaarten die blijven kleven bij scrollen' } },
  { id: 'kopbalk', naam: { uk: 'Шапки сайту (наскрізні)', nl: 'Globale kopbalken' }, beschrijving: { uk: 'Наскрізний заголовок, навігація й пошук', nl: 'Globale kopbalk met menu en zoekbalk' } },
  { id: 'voetbalk', naam: { uk: 'Нижні колонтитули (наскрізні)', nl: 'Globale voetteksten' }, beschrijving: { uk: 'Футери з посиланнями, соцмережами й копірайтом', nl: 'Globale voettekst met links en copyright' } },
];

export interface AnimatiePresetMeta {
  id: string;
  groep: 'fade' | 'zoom' | 'slide' | 'speciaal';
  naam: { uk: string; nl: string };
  standaardDuurMs: number;
  easing: string;
}

/** 22 пресети анімацій появи з підтримкою prefers-reduced-motion. */
export const ANIMATIE_UITGEBREID_PRESETS: readonly AnimatiePresetMeta[] = [
  { id: 'fade-in', groep: 'fade', naam: { uk: 'Плавна поява (Fade In)', nl: 'Vervagen (Fade In)' }, standaardDuurMs: 500, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'fade-up', groep: 'fade', naam: { uk: 'Поява знизу (Fade Up)', nl: 'Omhoog vervagen (Fade Up)' }, standaardDuurMs: 550, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'fade-down', groep: 'fade', naam: { uk: 'Поява згори (Fade Down)', nl: 'Omlaag vervagen (Fade Down)' }, standaardDuurMs: 550, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'fade-links', groep: 'fade', naam: { uk: 'Поява зліва (Fade Left)', nl: 'Van links vervagen' }, standaardDuurMs: 550, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'fade-rechts', groep: 'fade', naam: { uk: 'Поява справа (Fade Right)', nl: 'Van rechts vervagen' }, standaardDuurMs: 550, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'zoom-in', groep: 'zoom', naam: { uk: 'Наближення (Zoom In)', nl: 'Inzoomen (Zoom In)' }, standaardDuurMs: 480, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'zoom-uit', groep: 'zoom', naam: { uk: 'Віддалення (Zoom Out)', nl: 'Uitzoomen (Zoom Out)' }, standaardDuurMs: 520, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'slide-links', groep: 'slide', naam: { uk: 'Виїзд зліва (Slide Left)', nl: 'Van links schuiven' }, standaardDuurMs: 580, easing: 'cubic-bezier(.16,1,.3,1)' },
  { id: 'slide-rechts', groep: 'slide', naam: { uk: 'Виїзд справа (Slide Right)', nl: 'Van rechts schuiven' }, standaardDuurMs: 580, easing: 'cubic-bezier(.16,1,.3,1)' },
  { id: 'slide-omhoog', groep: 'slide', naam: { uk: 'Швидкий підйом (Slide Up)', nl: 'Snel omhoog schuiven' }, standaardDuurMs: 520, easing: 'cubic-bezier(.16,1,.3,1)' },
  { id: 'slide-omlaag', groep: 'slide', naam: { uk: 'Плавний спуск (Slide Down)', nl: 'Omlaag schuiven' }, standaardDuurMs: 520, easing: 'cubic-bezier(.16,1,.3,1)' },
  { id: 'flip-x', groep: 'speciaal', naam: { uk: 'Переворот по горизонталі (Flip X)', nl: 'Horizontaal draaien (Flip X)' }, standaardDuurMs: 650, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'flip-y', groep: 'speciaal', naam: { uk: 'Переворот по вертикалі (Flip Y)', nl: 'Verticaal draaien (Flip Y)' }, standaardDuurMs: 650, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'bounce-in', groep: 'speciaal', naam: { uk: 'Пружна поява (Bounce)', nl: 'Vrolijke sprong (Bounce)' }, standaardDuurMs: 680, easing: 'cubic-bezier(.34,1.56,.64,1)' },
  { id: 'veer-op', groep: 'zoom', naam: { uk: 'Пружина знизу (Spring Up)', nl: 'Veer omhoog' }, standaardDuurMs: 620, easing: 'cubic-bezier(.34,1.56,.64,1)' },
  { id: 'zwaai-in', groep: 'speciaal', naam: { uk: 'М’який нахил (Tilt In)', nl: 'Zacht kantelen' }, standaardDuurMs: 600, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'draai-in', groep: 'speciaal', naam: { uk: 'Легкий розворот (Rotate In)', nl: 'Lichte draai' }, standaardDuurMs: 580, easing: 'cubic-bezier(.22,.61,.36,1)' },
  { id: 'onthul-links', groep: 'slide', naam: { uk: 'Розкриття шторки зліва', nl: 'Onthullen van links' }, standaardDuurMs: 620, easing: 'cubic-bezier(.65,0,.35,1)' },
  { id: 'onthul-omhoog', groep: 'slide', naam: { uk: 'Розкриття шторки знизу', nl: 'Onthullen van onderen' }, standaardDuurMs: 620, easing: 'cubic-bezier(.65,0,.35,1)' },
  { id: 'vervaag-scherp', groep: 'fade', naam: { uk: 'Прояснення з розмиття (Focus)', nl: 'Scherpstellen (Focus)' }, standaardDuurMs: 600, easing: 'ease-out' },
  { id: 'pop-elastic', groep: 'zoom', naam: { uk: 'Еластичний імпульс (Pop)', nl: 'Elastische pop' }, standaardDuurMs: 540, easing: 'cubic-bezier(.34,1.56,.64,1)' },
  { id: 'glijd-zacht', groep: 'fade', naam: { uk: 'Оксамитове ковзання', nl: 'Zijdezacht glijden' }, standaardDuurMs: 700, easing: 'cubic-bezier(.25,.8,.25,1)' },
];

export interface ScrollEffectPresetMeta {
  id: string;
  naam: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  cssKlasse: string;
  drempel: number;
}

/** Ефекти прокручування (Scroll Effects) на базі IntersectionObserver без зависання при швидкій прокрутці. */
export const SCROLL_EFFECT_PRESETS: readonly ScrollEffectPresetMeta[] = [
  { id: 'geen', naam: { uk: 'Без ефекту прокручування', nl: 'Geen scrolleffect' }, beschrijving: { uk: 'Статичне відображення елемента.', nl: 'Statische weergave zonder scrolleffect.' }, cssKlasse: '', drempel: 0.1 },
  { id: 'reveal-zichtbaar', naam: { uk: 'Поява в полі зору', nl: 'Onthullen in beeld' }, beschrijving: { uk: 'Плавне проявлення через IntersectionObserver.', nl: 'Vloeiende verschijning bij zichtbaarheid.' }, cssKlasse: 'sb-scroll-reveal', drempel: 0.12 },
  { id: 'parallax-subtiel', naam: { uk: 'М’який паралакс', nl: 'Subtiele parallax' }, beschrijving: { uk: 'Легке зміщення глибини під час прокрутки.', nl: 'Lichte dieptebeweging tijdens scrollen.' }, cssKlasse: 'sb-scroll-parallax-subtiel', drempel: 0.05 },
  { id: 'parallax-diep', naam: { uk: 'Виразний паралакс', nl: 'Diepe parallax' }, beschrijving: { uk: 'Більш відчутна різниця швидкостей шарів.', nl: 'Sterker snelheidsverschil tussen lagen.' }, cssKlasse: 'sb-scroll-parallax-diep', drempel: 0.05 },
  { id: 'schaal-op-scroll', naam: { uk: 'Плавне збільшення', nl: 'Schalen bij scrollen' }, beschrijving: { uk: 'Елемент наближається під час входу у вікно.', nl: 'Element schaalt licht omhoog bij binnenkomst.' }, cssKlasse: 'sb-scroll-schaal', drempel: 0.15 },
  { id: 'sticky-kaart', naam: { uk: 'Закріплена картка (Sticky)', nl: 'Vastgezette kaart (Sticky)' }, beschrijving: { uk: 'Залишається закріпленою під час прогортання секції.', nl: 'Blijft plakken tijdens het doorscrollen van de sectie.' }, cssKlasse: 'sb-scroll-sticky', drempel: 0.05 },
  { id: 'vervaag-uit', naam: { uk: 'Делікатне згасання', nl: 'Zacht vervagen' }, beschrijving: { uk: 'Зниження прозорості на межі екрана.', nl: 'Lichte transparantie aan de rand van het scherm.' }, cssKlasse: 'sb-scroll-vervaag', drempel: 0.2 },
  { id: 'draai-subtiel', naam: { uk: 'Мікроповорот при скролі', nl: 'Subtiele draai' }, beschrijving: { uk: 'Легке вирівнювання кута повороту на 0°.', nl: 'Hoek draait soepel naar 0° in beeld.' }, cssKlasse: 'sb-scroll-draai', drempel: 0.15 },
  { id: 'horizontaal-glijden', naam: { uk: 'Горизонтальний зсув', nl: 'Horizontaal glijden' }, beschrijving: { uk: 'Плавний заїзд із бокового краю без переливу.', nl: 'Vloeiende zijwaartse beweging zonder overloop.' }, cssKlasse: 'sb-scroll-glijden', drempel: 0.12 },
];

/** Пошук у каталозі елементів по українській і нідерландській назвах, опису й ключових словах. */
export function zoekInElementCatalogus(
  zoekterm: string,
  categorie?: ElementCategorieId | 'alle',
): ElementCatalogusItem[] {
  const q = String(zoekterm || '').trim().toLowerCase();
  return ELEMENT_CATALOGUS_ITEMS.filter((item) => {
    if (categorie && categorie !== 'alle' && item.categorie !== categorie) return false;
    if (!q) return true;
    const hooi = `${item.titel.uk} ${item.titel.nl} ${item.beschrijving.uk} ${item.beschrijving.nl} ${item.zoekwoorden} ${item.soort}`.toLowerCase();
    return hooi.includes(q);
  });
}

/** Повертає підпис категорії елемента потрібною мовою. */
export function labelVanElementCategorie(id: ElementCategorieId, taal: BouwerTaal): string {
  const gevonden = ELEMENT_CATEGORIEEN.find((c) => c.id === id);
  return gevonden ? gevonden.naam[taal] : id;
}

/** Повертає підпис категорії розділу потрібною мовою. */
export function labelVanSectieCategorie(id: SectieCategorieId, taal: BouwerTaal): string {
  const gevonden = SECTIE_CATEGORIEEN.find((c) => c.id === id);
  return gevonden ? gevonden.naam[taal] : id;
}
