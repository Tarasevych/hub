// SITEBOUWER-008 — чиста модель Фотостудії (папки, кошик, теги, фокус, неруйнівні правки, Undo/Redo/Reset),
// конструктор і парсер Image-Proxy (0 €), 45 SVG-масок, оцінювач SEO-готовності, генератори GEO (sitemap_index, robots, llms.txt, WebMCP, RSS),
// приватна аналітика без реп’яшків/IP та інструменти DSAR.
// Pure module: без node:*, без DOM, без Array.prototype.at, без String.prototype.replaceAll, без імпорту vlaggen.
import type { AanbodKaartItem } from './sitebouwer-aanbod-model';
import type { CmsCollectie, CmsItem, FormulierInzending, SiteFormulierSchema } from './sitebouwer-cms';
import { pasTaalVariantToeOpDocument, type BezoekerTaal } from './sitebouwer-meertalig';
import {
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
} from './sitebouwer-model';

const CTRL_RE = /[\u0000-\u001f\u007f]/g;
const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const escXml = (raw: unknown): string =>
  String(raw ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch] || ch);

const schoonRegel = (raw: unknown, max = 300): string =>
  String(raw ?? '').replace(CTRL_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const klemInt = (raw: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

const klemNum = (raw: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
};

// ---------------------------------------------------------------------------
// 1. Папки, кошик, теги, точка фокусу та неруйнівна Фотостудія (Undo/Redo/Reset)
// ---------------------------------------------------------------------------

export interface FocalPoint {
  x: number;
  y: number;
}

export const STANDAARD_FOCAL_POINT: FocalPoint = { x: 50, y: 50 };

export function normaliseerFocalPoint(raw?: Partial<FocalPoint> | null): FocalPoint {
  return {
    x: klemInt(raw?.x, 0, 100, 50),
    y: klemInt(raw?.y, 0, 100, 50),
  };
}

/** Нормалізує шлях папки медіатеки без виходу вище кореня (`..`) та зайвих косих рис. */
export function normaliseerMapPad(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(CTRL_RE, '')
    .replace(/\\/g, '/')
    .trim();
  if (!s || s === '/') return '/';
  const delen = s
    .split('/')
    .map((d) => d.trim().replace(/[^a-zA-Z0-9а-яА-ЯґҐєЄіІїЇ._ -]/g, '-').replace(/^-+|-+$/g, ''))
    .filter((d) => Boolean(d) && d !== '.' && d !== '..')
    .slice(0, 6);
  if (!delen.length) return '/';
  return `/${delen.join('/')}`.slice(0, 160);
}

/** Нормалізує набір тегів медіафайлу (без дублікатів і керувальних символів). */
export function normaliseerMediaTags(raw: unknown): string[] {
  const lijst = Array.isArray(raw)
    ? raw.map((x) => String(x ?? ''))
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const resultaat: string[] = [];
  const gezien = new Set<string>();
  for (const item of lijst) {
    const schoon = item.replace(CTRL_RE, '').replace(/\s+/g, ' ').trim().slice(0, 32);
    if (!schoon) continue;
    const laag = schoon.toLowerCase();
    if (gezien.has(laag)) continue;
    gezien.add(laag);
    resultaat.push(schoon);
    if (resultaat.length >= 20) break;
  }
  return resultaat;
}

export const FOTO_CROP_VERHOUDINGEN = ['vrij', '1:1', '16:9', '9:16', '4:3'] as const;
export type FotoCropVerhouding = (typeof FOTO_CROP_VERHOUDINGEN)[number];

export const FOTO_FILTER_NAMEN = [
  'geen',
  'natuurlijk',
  'warm',
  'koel',
  'contrast',
  'zwartwit',
  'sepia',
  'cinematisch',
] as const;
export type FotoFilterNaam = (typeof FOTO_FILTER_NAMEN)[number];

export interface FotoCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FotoBewerkingSpec {
  verhouding: FotoCropVerhouding;
  cropRect: FotoCropRect;
  rotatieGraden: number;
  spiegelX: boolean;
  spiegelY: boolean;
  helderheid: number;
  contrast: number;
  verzadiging: number;
  warmte: number;
  filterNaam: FotoFilterNaam;
}

export const STANDAARD_FOTO_BEWERKING: FotoBewerkingSpec = {
  verhouding: 'vrij',
  cropRect: { x: 0, y: 0, w: 100, h: 100 },
  rotatieGraden: 0,
  spiegelX: false,
  spiegelY: false,
  helderheid: 100,
  contrast: 100,
  verzadiging: 100,
  warmte: 0,
  filterNaam: 'geen',
};

export const FOTO_FILTER_LABELS: Record<FotoFilterNaam, { uk: string; nl: string }> = {
  geen: { uk: 'Оригінал', nl: 'Origineel' },
  natuurlijk: { uk: 'Природний', nl: 'Natuurlijk' },
  warm: { uk: 'Тепле світло', nl: 'Warm licht' },
  koel: { uk: 'Прохолодний', nl: 'Koel' },
  contrast: { uk: 'Виразний контраст', nl: 'Hoog contrast' },
  zwartwit: { uk: 'Чорно-білий', nl: 'Zwart-wit' },
  sepia: { uk: 'Вінтаж (Сепія)', nl: 'Sepia' },
  cinematisch: { uk: 'Кінематографічний', nl: 'Filmisch' },
};

export function normaliseerFotoCropRect(raw?: Partial<FotoCropRect> | null): FotoCropRect {
  const x = klemNum(raw?.x, 0, 95, 0);
  const y = klemNum(raw?.y, 0, 95, 0);
  const w = klemNum(raw?.w, 5, 100 - x, 100);
  const h = klemNum(raw?.h, 5, 100 - y, 100);
  return { x, y, w, h };
}

export function berekenCropRectVoorVerhouding(
  verhouding: FotoCropVerhouding,
  bronBreedte = 1600,
  bronHoogte = 900,
): FotoCropRect {
  if (verhouding === 'vrij') return { x: 0, y: 0, w: 100, h: 100 };
  const doelRatio = verhouding === '1:1'
    ? 1
    : verhouding === '16:9'
      ? 16 / 9
      : verhouding === '9:16'
        ? 9 / 16
        : 4 / 3;
  const bronRatio = Math.max(0.1, bronBreedte) / Math.max(0.1, bronHoogte);
  let w = 100;
  let h = 100;
  if (bronRatio > doelRatio) {
    w = klemNum((doelRatio / bronRatio) * 100, 10, 100, 100);
  } else {
    h = klemNum((bronRatio / doelRatio) * 100, 10, 100, 100);
  }
  const x = klemNum((100 - w) / 2, 0, 95, 0);
  const y = klemNum((100 - h) / 2, 0, 95, 0);
  return { x, y, w, h };
}

export function normaliseerFotoBewerkingSpec(raw?: Partial<FotoBewerkingSpec> | null): FotoBewerkingSpec {
  const verhouding: FotoCropVerhouding = raw?.verhouding && FOTO_CROP_VERHOUDINGEN.includes(raw.verhouding)
    ? raw.verhouding
    : 'vrij';
  const filterNaam: FotoFilterNaam = raw?.filterNaam && FOTO_FILTER_NAMEN.includes(raw.filterNaam)
    ? raw.filterNaam
    : 'geen';
  let rotatie = klemInt(raw?.rotatieGraden, -360, 360, 0) % 360;
  if (rotatie < 0) rotatie += 360;
  return {
    verhouding,
    cropRect: normaliseerFotoCropRect(raw?.cropRect),
    rotatieGraden: rotatie,
    spiegelX: Boolean(raw?.spiegelX),
    spiegelY: Boolean(raw?.spiegelY),
    helderheid: klemInt(raw?.helderheid, 20, 200, 100),
    contrast: klemInt(raw?.contrast, 20, 200, 100),
    verzadiging: klemInt(raw?.verzadiging, 0, 200, 100),
    warmte: klemInt(raw?.warmte, -100, 100, 0),
    filterNaam,
  };
}

/** Генерує детермінований рядок CSS filter для HTML5 Canvas і вітрини. */
export function bouwCanvasFilterCss(specInput?: Partial<FotoBewerkingSpec> | null): string {
  const s = normaliseerFotoBewerkingSpec(specInput);
  let helder = s.helderheid;
  let contr = s.contrast;
  let verz = s.verzadiging;
  let sepia = s.warmte > 0 ? Math.min(60, Math.round(s.warmte * 0.45)) : 0;
  let hue = s.warmte < 0 ? Math.round(s.warmte * 0.35) : 0;
  let gray = 0;

  if (s.filterNaam === 'natuurlijk') {
    helder = Math.round(helder * 1.03);
    contr = Math.round(contr * 1.04);
    verz = Math.round(verz * 1.08);
  } else if (s.filterNaam === 'warm') {
    sepia = Math.max(sepia, 22);
    verz = Math.round(verz * 1.08);
  } else if (s.filterNaam === 'koel') {
    hue = Math.min(hue, -14);
    contr = Math.round(contr * 1.05);
  } else if (s.filterNaam === 'contrast') {
    contr = Math.round(contr * 1.24);
    verz = Math.round(verz * 1.06);
  } else if (s.filterNaam === 'zwartwit') {
    gray = 100;
    contr = Math.round(contr * 1.12);
  } else if (s.filterNaam === 'sepia') {
    sepia = Math.max(sepia, 65);
    contr = Math.round(contr * 1.05);
  } else if (s.filterNaam === 'cinematisch') {
    contr = Math.round(contr * 1.16);
    verz = Math.round(verz * 0.9);
    sepia = Math.max(sepia, 14);
  }

  const delen: string[] = [];
  if (helder !== 100) delen.push(`brightness(${(helder / 100).toFixed(2)})`);
  if (contr !== 100) delen.push(`contrast(${(contr / 100).toFixed(2)})`);
  if (verz !== 100) delen.push(`saturate(${(verz / 100).toFixed(2)})`);
  if (gray > 0) delen.push(`grayscale(${(gray / 100).toFixed(2)})`);
  if (sepia > 0) delen.push(`sepia(${(sepia / 100).toFixed(2)})`);
  if (hue !== 0) delen.push(`hue-rotate(${hue}deg)`);
  return delen.length ? delen.join(' ') : 'none';
}

export function bouwTransformStijlVoorFoto(
  specInput?: Partial<FotoBewerkingSpec> | null,
  focalPoint?: Partial<FocalPoint> | null,
): { objectPosition: string; transform: string; filter: string } {
  const s = normaliseerFotoBewerkingSpec(specInput);
  const fp = normaliseerFocalPoint(focalPoint);
  const t: string[] = [];
  if (s.rotatieGraden !== 0) t.push(`rotate(${s.rotatieGraden}deg)`);
  if (s.spiegelX || s.spiegelY) t.push(`scale(${s.spiegelX ? -1 : 1}, ${s.spiegelY ? -1 : 1})`);
  return {
    objectPosition: `${fp.x}% ${fp.y}%`,
    transform: t.length ? t.join(' ') : 'none',
    filter: bouwCanvasFilterCss(s),
  };
}

export interface FotoStudioStap {
  huidig: FotoBewerkingSpec;
  verleden: FotoBewerkingSpec[];
  toekomst: FotoBewerkingSpec[];
}

const zelfdeFotoSpec = (a: FotoBewerkingSpec, b: FotoBewerkingSpec): boolean =>
  a.verhouding === b.verhouding
  && a.cropRect.x === b.cropRect.x
  && a.cropRect.y === b.cropRect.y
  && a.cropRect.w === b.cropRect.w
  && a.cropRect.h === b.cropRect.h
  && a.rotatieGraden === b.rotatieGraden
  && a.spiegelX === b.spiegelX
  && a.spiegelY === b.spiegelY
  && a.helderheid === b.helderheid
  && a.contrast === b.contrast
  && a.verzadiging === b.verzadiging
  && a.warmte === b.warmte
  && a.filterNaam === b.filterNaam;

export function maakFotoStudioGeschiedenis(initieel?: Partial<FotoBewerkingSpec> | null): FotoStudioStap {
  return {
    huidig: normaliseerFotoBewerkingSpec(initieel),
    verleden: [],
    toekomst: [],
  };
}

export function pasFotoBewerkingToe(
  staat: FotoStudioStap,
  patch: Partial<FotoBewerkingSpec>,
): FotoStudioStap {
  const volgend = normaliseerFotoBewerkingSpec({
    ...staat.huidig,
    ...patch,
    cropRect: patch.cropRect ?? staat.huidig.cropRect,
  });
  if (zelfdeFotoSpec(staat.huidig, volgend)) return staat;
  const verleden = [...staat.verleden, staat.huidig];
  return {
    huidig: volgend,
    verleden: verleden.length > 50 ? verleden.slice(verleden.length - 50) : verleden,
    toekomst: [],
  };
}

export function fotoStudioUndo(staat: FotoStudioStap): FotoStudioStap {
  if (!staat.verleden.length) return staat;
  const vorig = staat.verleden[staat.verleden.length - 1];
  return {
    huidig: vorig,
    verleden: staat.verleden.slice(0, staat.verleden.length - 1),
    toekomst: [staat.huidig, ...staat.toekomst].slice(0, 50),
  };
}

export function fotoStudioRedo(staat: FotoStudioStap): FotoStudioStap {
  if (!staat.toekomst.length) return staat;
  const volgend = staat.toekomst[0];
  return {
    huidig: volgend,
    verleden: [...staat.verleden, staat.huidig].slice(-50),
    toekomst: staat.toekomst.slice(1),
  };
}

export function fotoStudioReset(staat: FotoStudioStap): FotoStudioStap {
  if (zelfdeFotoSpec(staat.huidig, STANDAARD_FOTO_BEWERKING)) return staat;
  return {
    huidig: normaliseerFotoBewerkingSpec(STANDAARD_FOTO_BEWERKING),
    verleden: [...staat.verleden, staat.huidig].slice(-50),
    toekomst: [],
  };
}

// ---------------------------------------------------------------------------
// 2. Локальний Image-Proxy (0 €) — конструктор URL і безпечний парсер
// ---------------------------------------------------------------------------

export const MEDIA_PROXY_MIN_PX = 16;
export const MEDIA_PROXY_MAX_PX = 2400;
export const MEDIA_PROXY_MAX_PIXELS = 2400 * 2400;

export type MediaProxyFormaat = 'auto' | 'webp' | 'avif' | 'jpeg' | 'png';

export interface MediaProxyBouwOpties {
  w?: number;
  h?: number;
  focusX?: number;
  focusY?: number;
  kwaliteit?: number;
  formaat?: MediaProxyFormaat;
  naam?: string;
}

export interface MediaProxyPadParsed {
  mediaId: string;
  w: number;
  h: number;
  focusX: number;
  focusY: number;
  kwaliteit: number;
  formaat: MediaProxyFormaat;
  naam: string;
}

export type MediaProxyParseResultaat =
  | { ok: true; params: MediaProxyPadParsed }
  | { ok: false; code: 'PAD_ONGELDIG' | 'MEDIA_ID_ONGELDIG' | 'PARAMS_ONGELDIG' | 'AFMETING_BUITEN_BEREIK' | 'OVERFLOW_BESCHERMING' };

const PROXY_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const PROXY_NAAM_RE = /^[a-zA-Z0-9._-]{1,80}$/;

function veiligeProxyBestandsnaam(raw: unknown, formaat: MediaProxyFormaat): string {
  const s = String(raw ?? '')
    .replace(CTRL_RE, '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (s && PROXY_NAAM_RE.test(s) && !s.startsWith('.')) return s;
  const ext = formaat === 'auto' ? 'webp' : formaat;
  return `afbeelding.${ext}`;
}

/** Будує безпечний локальний URL Image-Proxy `/api/vitrine/media/:id/v1/fill/w_:w,h_:h,al_:x_:y,q_:q/:naam`. */
export function bouwVitrineMediaProxyUrl(
  mediaId: string,
  opties: MediaProxyBouwOpties = {},
): string {
  const schoonId = String(mediaId ?? '').trim();
  if (!PROXY_ID_RE.test(schoonId)) return '';
  const w = klemInt(opties.w, MEDIA_PROXY_MIN_PX, MEDIA_PROXY_MAX_PX, 800);
  const h = klemInt(opties.h, MEDIA_PROXY_MIN_PX, MEDIA_PROXY_MAX_PX, 600);
  const focusX = klemInt(opties.focusX, 0, 100, 50);
  const focusY = klemInt(opties.focusY, 0, 100, 50);
  const kwaliteit = klemInt(opties.kwaliteit, 10, 100, 82);
  const formaat: MediaProxyFormaat =
    opties.formaat && ['auto', 'webp', 'avif', 'jpeg', 'png'].includes(opties.formaat)
      ? opties.formaat
      : 'auto';
  const naam = veiligeProxyBestandsnaam(opties.naam, formaat);
  const fmtDeel = formaat !== 'auto' ? `,f_${formaat}` : '';
  return `/api/vitrine/media/${schoonId}/v1/fill/w_${w},h_${h},al_${focusX}_${focusY},q_${kwaliteit}${fmtDeel}/${naam}`;
}

/** Строгий парсер URL Image-Proxy із перевіркою меж `16..2400px` та захистом від переповнення. */
export function parseerVitrineMediaProxyPad(padRaw: string): MediaProxyParseResultaat {
  const raw = String(padRaw ?? '');
  if (!raw || raw.length > 512 || CTRL_RE.test(raw)) {
    return { ok: false, code: 'PAD_ONGELDIG' };
  }
  const zonderQuery = raw.split('?')[0].split('#')[0];
  if (zonderQuery.includes('..') || zonderQuery.includes('\\') || zonderQuery.indexOf('//') >= 0) {
    return { ok: false, code: 'PAD_ONGELDIG' };
  }
  const m = /^\/api\/vitrine\/media\/([^/]+)\/v1\/fill\/([^/]+)\/([^/]+)$/.exec(zonderQuery);
  if (!m) return { ok: false, code: 'PAD_ONGELDIG' };

  const mediaId = m[1];
  const paramsStr = m[2];
  const naam = m[3];
  if (!PROXY_ID_RE.test(mediaId)) {
    return { ok: false, code: 'MEDIA_ID_ONGELDIG' };
  }
  if (!PROXY_NAAM_RE.test(naam) || naam.startsWith('.')) {
    return { ok: false, code: 'PAD_ONGELDIG' };
  }

  const tokens = paramsStr.split(',');
  if (tokens.length === 0 || tokens.length > 8) {
    return { ok: false, code: 'PARAMS_ONGELDIG' };
  }

  let w: number | null = null;
  let h: number | null = null;
  let focusX = 50;
  let focusY = 50;
  let kwaliteit = 82;
  let formaat: MediaProxyFormaat = 'auto';
  const gezieneSleutels = new Set<string>();

  for (const tok of tokens) {
    if (!tok) return { ok: false, code: 'PARAMS_ONGELDIG' };
    if (tok.startsWith('w_')) {
      if (gezieneSleutels.has('w')) return { ok: false, code: 'PARAMS_ONGELDIG' };
      gezieneSleutels.add('w');
      const numStr = tok.slice(2);
      if (!/^\d{1,6}$/.test(numStr)) return { ok: false, code: 'AFMETING_BUITEN_BEREIK' };
      const val = Number(numStr);
      if (!Number.isSafeInteger(val) || val < MEDIA_PROXY_MIN_PX || val > MEDIA_PROXY_MAX_PX) {
        return { ok: false, code: 'AFMETING_BUITEN_BEREIK' };
      }
      w = val;
    } else if (tok.startsWith('h_')) {
      if (gezieneSleutels.has('h')) return { ok: false, code: 'PARAMS_ONGELDIG' };
      gezieneSleutels.add('h');
      const numStr = tok.slice(2);
      if (!/^\d{1,6}$/.test(numStr)) return { ok: false, code: 'AFMETING_BUITEN_BEREIK' };
      const val = Number(numStr);
      if (!Number.isSafeInteger(val) || val < MEDIA_PROXY_MIN_PX || val > MEDIA_PROXY_MAX_PX) {
        return { ok: false, code: 'AFMETING_BUITEN_BEREIK' };
      }
      h = val;
    } else if (tok.startsWith('al_')) {
      if (gezieneSleutels.has('al')) return { ok: false, code: 'PARAMS_ONGELDIG' };
      gezieneSleutels.add('al');
      const am = /^al_(\d{1,3})_(\d{1,3})$/.exec(tok);
      if (!am) return { ok: false, code: 'PARAMS_ONGELDIG' };
      const fx = Number(am[1]);
      const fy = Number(am[2]);
      if (fx < 0 || fx > 100 || fy < 0 || fy > 100) {
        return { ok: false, code: 'PARAMS_ONGELDIG' };
      }
      focusX = fx;
      focusY = fy;
    } else if (tok.startsWith('q_')) {
      if (gezieneSleutels.has('q')) return { ok: false, code: 'PARAMS_ONGELDIG' };
      gezieneSleutels.add('q');
      const numStr = tok.slice(2);
      if (!/^\d{1,3}$/.test(numStr)) return { ok: false, code: 'PARAMS_ONGELDIG' };
      const val = Number(numStr);
      if (val < 10 || val > 100) return { ok: false, code: 'PARAMS_ONGELDIG' };
      kwaliteit = val;
    } else if (tok.startsWith('f_')) {
      if (gezieneSleutels.has('f')) return { ok: false, code: 'PARAMS_ONGELDIG' };
      gezieneSleutels.add('f');
      const f = tok.slice(2);
      if (!['auto', 'webp', 'avif', 'jpeg', 'png'].includes(f)) {
        return { ok: false, code: 'PARAMS_ONGELDIG' };
      }
      formaat = f as MediaProxyFormaat;
    } else {
      return { ok: false, code: 'PARAMS_ONGELDIG' };
    }
  }

  const effW = w ?? 800;
  const effH = h ?? 600;
  if (effW * effH > MEDIA_PROXY_MAX_PIXELS) {
    return { ok: false, code: 'OVERFLOW_BESCHERMING' };
  }

  return {
    ok: true,
    params: {
      mediaId,
      w: effW,
      h: effH,
      focusX,
      focusY,
      kwaliteit,
      formaat,
      naam,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. 45 векторних SVG-масок для зображень (`maskerId`)
// ---------------------------------------------------------------------------

export interface SvgMaskerVorm {
  id: string;
  naam: { uk: string; nl: string };
  categorie: 'basis' | 'organisch' | 'geometrie' | 'embleem' | 'kader';
  clipPathInnerHtml: string;
}

export const SVG_MASKER_VORMEN: readonly SvgMaskerVorm[] = [
  // 1..10: Базові форми
  { id: 'cirkel', naam: { uk: 'Коло', nl: 'Cirkel' }, categorie: 'basis', clipPathInnerHtml: '<circle cx="0.5" cy="0.5" r="0.49" />' },
  { id: 'ovaal', naam: { uk: 'Овал горизонтальний', nl: 'Ovaal liggend' }, categorie: 'basis', clipPathInnerHtml: '<ellipse cx="0.5" cy="0.5" rx="0.49" ry="0.38" />' },
  { id: 'ovaal-staand', naam: { uk: 'Овал вертикальний', nl: 'Ovaal staand' }, categorie: 'basis', clipPathInnerHtml: '<ellipse cx="0.5" cy="0.5" rx="0.38" ry="0.49" />' },
  { id: 'pil', naam: { uk: 'Пігулка', nl: 'Pil' }, categorie: 'basis', clipPathInnerHtml: '<rect x="0.02" y="0.16" width="0.96" height="0.68" rx="0.34" ry="0.34" />' },
  { id: 'squircle', naam: { uk: 'М’який квадрат', nl: 'Squircle' }, categorie: 'basis', clipPathInnerHtml: '<path d="M0.5,0.02 C0.88,0.02 0.98,0.12 0.98,0.5 C0.98,0.88 0.88,0.98 0.5,0.98 C0.12,0.98 0.02,0.88 0.02,0.5 C0.02,0.12 0.12,0.02 0.5,0.02 Z" />' },
  { id: 'boog-1', naam: { uk: 'Арка класична', nl: 'Klassieke boog' }, categorie: 'basis', clipPathInnerHtml: '<path d="M0.05,0.98 L0.05,0.45 A0.45,0.43 0 0 1 0.95,0.45 L0.95,0.98 Z" />' },
  { id: 'boog-omgekeerd', naam: { uk: 'Перевернута арка', nl: 'Omgekeerde boog' }, categorie: 'basis', clipPathInnerHtml: '<path d="M0.05,0.02 L0.95,0.02 L0.95,0.55 A0.45,0.43 0 0 1 0.05,0.55 Z" />' },
  { id: 'venster-hoog', naam: { uk: 'Високе вікно', nl: 'Hoog boograam' }, categorie: 'basis', clipPathInnerHtml: '<path d="M0.12,0.98 L0.12,0.34 A0.38,0.32 0 0 1 0.88,0.34 L0.88,0.98 Z" />' },
  { id: 'stadium-vert', naam: { uk: 'Вертикальний стадіон', nl: 'Verticaal stadion' }, categorie: 'basis', clipPathInnerHtml: '<rect x="0.18" y="0.02" width="0.64" height="0.96" rx="0.32" ry="0.32" />' },
  { id: 'afgerond-1', naam: { uk: 'Асиметричні кути', nl: 'Asymmetrische hoeken' }, categorie: 'basis', clipPathInnerHtml: '<path d="M0.32,0.03 L0.97,0.03 L0.97,0.68 C0.97,0.86 0.86,0.97 0.68,0.97 L0.03,0.97 L0.03,0.32 C0.03,0.14 0.14,0.03 0.32,0.03 Z" />' },

  // 11..20: Органічні форми та краплі
  { id: 'blob-1', naam: { uk: 'Органічна крапля 1', nl: 'Organische vorm 1' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.54,0.03 C0.79,0.04 0.96,0.22 0.97,0.47 C0.98,0.74 0.81,0.95 0.52,0.97 C0.24,0.99 0.04,0.79 0.03,0.51 C0.02,0.24 0.25,0.02 0.54,0.03 Z" />' },
  { id: 'blob-2', naam: { uk: 'Органічна крапля 2', nl: 'Organische vorm 2' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.43,0.05 C0.68,-0.02 0.95,0.18 0.96,0.45 C0.97,0.71 0.78,0.96 0.49,0.96 C0.19,0.96 0.02,0.74 0.05,0.44 C0.08,0.17 0.21,0.11 0.43,0.05 Z" />' },
  { id: 'blob-3', naam: { uk: 'Органічна хмара', nl: 'Organische wolk' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.31,0.12 C0.48,0.01 0.77,0.05 0.89,0.24 C1.01,0.43 0.96,0.77 0.77,0.9 C0.58,1.02 0.25,0.96 0.11,0.78 C-0.02,0.59 0.08,0.26 0.31,0.12 Z" />' },
  { id: 'blob-4', naam: { uk: 'М’яка галька', nl: 'Zachte kiezel' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.26,0.06 C0.55,0.01 0.87,0.09 0.95,0.34 C1.02,0.59 0.85,0.92 0.56,0.96 C0.27,1.0 0.03,0.79 0.03,0.49 C0.03,0.22 0.09,0.1 0.26,0.06 Z" />' },
  { id: 'blob-5', naam: { uk: 'Хвильова пляма', nl: 'Golfvlek' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.5,0.04 C0.73,0.04 0.86,0.19 0.94,0.38 C1.01,0.57 0.93,0.85 0.71,0.93 C0.49,1.01 0.2,0.92 0.09,0.73 C-0.02,0.54 0.06,0.25 0.24,0.13 C0.34,0.06 0.42,0.04 0.5,0.04 Z" />' },
  { id: 'blob-6', naam: { uk: 'Асиметричний овал', nl: 'Asymmetrisch ovaal' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.62,0.04 C0.88,0.09 0.99,0.33 0.95,0.58 C0.91,0.83 0.69,0.97 0.43,0.96 C0.17,0.95 0.02,0.72 0.04,0.46 C0.06,0.21 0.35,-0.01 0.62,0.04 Z" />' },
  { id: 'druppel', naam: { uk: 'Крапля води', nl: 'Waterdruppel' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.5,0.02 C0.5,0.02 0.92,0.44 0.92,0.68 C0.92,0.87 0.73,0.98 0.5,0.98 C0.27,0.98 0.08,0.87 0.08,0.68 C0.08,0.44 0.5,0.02 0.5,0.02 Z" />' },
  { id: 'blad', naam: { uk: 'Листок', nl: 'Blad' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.95,0.05 C0.45,0.05 0.05,0.45 0.05,0.95 C0.55,0.95 0.95,0.55 0.95,0.05 Z" />' },
  { id: 'wolk', naam: { uk: 'Хмаринка', nl: 'Wolk' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.26,0.84 L0.76,0.84 C0.89,0.84 0.97,0.74 0.97,0.62 C0.97,0.51 0.89,0.42 0.79,0.4 C0.76,0.23 0.62,0.12 0.46,0.14 C0.33,0.15 0.23,0.25 0.2,0.38 C0.1,0.4 0.03,0.5 0.03,0.61 C0.03,0.74 0.13,0.84 0.26,0.84 Z" />' },
  { id: 'bloemblaadje', naam: { uk: 'Пелюстка', nl: 'Bloemblad' }, categorie: 'organisch', clipPathInnerHtml: '<path d="M0.5,0.02 C0.82,0.18 0.96,0.46 0.82,0.76 C0.72,0.94 0.56,0.98 0.5,0.98 C0.44,0.98 0.28,0.94 0.18,0.76 C0.04,0.46 0.18,0.18 0.5,0.02 Z" />' },

  // 21..32: Геометрія та багатокутники
  { id: 'ruit', naam: { uk: 'Ромб', nl: 'Ruit' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.5,0.02 0.98,0.5 0.5,0.98 0.02,0.5" />' },
  { id: 'zeshoek', naam: { uk: 'Шестикутник', nl: 'Zeshoek' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.5,0.02 0.93,0.26 0.93,0.74 0.5,0.98 0.07,0.74 0.07,0.26" />' },
  { id: 'zeshoek-liggend', naam: { uk: 'Горизонтальний шестикутник', nl: 'Liggende zeshoek' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.25,0.06 0.75,0.06 0.98,0.5 0.75,0.94 0.25,0.94 0.02,0.5" />' },
  { id: 'achthoek', naam: { uk: 'Восьмикутник', nl: 'Achthoek' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.3,0.03 0.7,0.03 0.97,0.3 0.97,0.7 0.7,0.97 0.3,0.97 0.03,0.7 0.03,0.3" />' },
  { id: 'driehoek-omhoog', naam: { uk: 'Трикутник вгору', nl: 'Driehoek omhoog' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.5,0.04 0.96,0.95 0.04,0.95" />' },
  { id: 'driehoek-omlaag', naam: { uk: 'Трикутник вниз', nl: 'Driehoek omlaag' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.04,0.05 0.96,0.05 0.5,0.96" />' },
  { id: 'driehoek-rechts', naam: { uk: 'Трикутник вправо', nl: 'Driehoek rechts' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.06,0.04 0.96,0.5 0.06,0.96" />' },
  { id: 'driehoek-links', naam: { uk: 'Трикутник вліво', nl: 'Driehoek links' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.94,0.04 0.94,0.96 0.04,0.5" />' },
  { id: 'parallellogram-rechts', naam: { uk: 'Паралелограм вправо', nl: 'Parallellogram rechts' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.18,0.04 0.98,0.04 0.82,0.96 0.02,0.96" />' },
  { id: 'parallellogram-links', naam: { uk: 'Паралелограм вліво', nl: 'Parallellogram links' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.02,0.04 0.82,0.04 0.98,0.96 0.18,0.96" />' },
  { id: 'trapezium', naam: { uk: 'Трапеція', nl: 'Trapezium' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.18,0.06 0.82,0.06 0.98,0.94 0.02,0.94" />' },
  { id: 'vijfhoek', naam: { uk: 'П’ятикутник', nl: 'Vijfhoek' }, categorie: 'geometrie', clipPathInnerHtml: '<polygon points="0.5,0.02 0.97,0.38 0.79,0.96 0.21,0.96 0.03,0.38" />' },

  // 33..39: Зірки, емблеми, акценти
  { id: 'ster-4', naam: { uk: 'Іскра (4 промені)', nl: 'Vonk (4-puntig)' }, categorie: 'embleem', clipPathInnerHtml: '<polygon points="0.5,0.02 0.64,0.36 0.98,0.5 0.64,0.64 0.5,0.98 0.36,0.64 0.02,0.5 0.36,0.36" />' },
  { id: 'ster-5', naam: { uk: 'Зірка (5 променів)', nl: 'Ster (5-puntig)' }, categorie: 'embleem', clipPathInnerHtml: '<polygon points="0.5,0.02 0.62,0.36 0.98,0.36 0.69,0.58 0.8,0.95 0.5,0.73 0.2,0.95 0.31,0.58 0.02,0.36 0.38,0.36" />' },
  { id: 'ster-6', naam: { uk: 'Зірка (6 променів)', nl: 'Ster (6-puntig)' }, categorie: 'embleem', clipPathInnerHtml: '<polygon points="0.5,0.02 0.63,0.27 0.91,0.26 0.76,0.5 0.91,0.74 0.63,0.73 0.5,0.98 0.37,0.73 0.09,0.74 0.24,0.5 0.09,0.26 0.37,0.27" />' },
  { id: 'ster-8', naam: { uk: 'Значок (8 променів)', nl: 'Zegel (8-puntig)' }, categorie: 'embleem', clipPathInnerHtml: '<polygon points="0.5,0.02 0.61,0.22 0.84,0.16 0.78,0.39 0.98,0.5 0.78,0.61 0.84,0.84 0.61,0.78 0.5,0.98 0.39,0.78 0.16,0.84 0.22,0.61 0.02,0.5 0.22,0.39 0.16,0.16 0.39,0.22" />' },
  { id: 'hart', naam: { uk: 'Серце', nl: 'Hart' }, categorie: 'embleem', clipPathInnerHtml: '<path d="M0.5,0.92 C0.5,0.92 0.04,0.64 0.04,0.34 C0.04,0.16 0.18,0.05 0.34,0.05 C0.43,0.05 0.48,0.11 0.5,0.17 C0.52,0.11 0.57,0.05 0.66,0.05 C0.82,0.05 0.96,0.16 0.96,0.34 C0.96,0.64 0.5,0.92 0.5,0.92 Z" />' },
  { id: 'schild', naam: { uk: 'Щит', nl: 'Schild' }, categorie: 'embleem', clipPathInnerHtml: '<path d="M0.5,0.03 L0.92,0.16 L0.92,0.52 C0.92,0.76 0.73,0.91 0.5,0.97 C0.27,0.91 0.08,0.76 0.08,0.52 L0.08,0.16 Z" />' },
  { id: 'zegel-12', naam: { uk: 'Розетка 12-кутна', nl: 'Rozet 12-puntig' }, categorie: 'embleem', clipPathInnerHtml: '<polygon points="0.5,0.02 0.59,0.14 0.74,0.08 0.77,0.23 0.92,0.26 0.86,0.41 0.98,0.5 0.86,0.59 0.92,0.74 0.77,0.77 0.74,0.92 0.59,0.86 0.5,0.98 0.41,0.86 0.26,0.92 0.23,0.77 0.08,0.74 0.14,0.59 0.02,0.5 0.14,0.41 0.08,0.26 0.23,0.23 0.26,0.08 0.41,0.14" />' },

  // 40..45: Декоративні кадри та стрічки
  { id: 'chevron-rechts', naam: { uk: 'Шеврон вправо', nl: 'Chevron rechts' }, categorie: 'kader', clipPathInnerHtml: '<polygon points="0.04,0.06 0.72,0.06 0.96,0.5 0.72,0.94 0.04,0.94 0.28,0.5" />' },
  { id: 'pijl-rechts', naam: { uk: 'Стріла вправо', nl: 'Pijl rechts' }, categorie: 'kader', clipPathInnerHtml: '<polygon points="0.04,0.24 0.58,0.24 0.58,0.06 0.96,0.5 0.58,0.94 0.58,0.76 0.04,0.76" />' },
  { id: 'ticket', naam: { uk: 'Квиток', nl: 'Kaartje' }, categorie: 'kader', clipPathInnerHtml: '<path d="M0.04,0.12 L0.96,0.12 L0.96,0.38 A0.12,0.12 0 0 0 0.96,0.62 L0.96,0.88 L0.04,0.88 L0.04,0.62 A0.12,0.12 0 0 0 0.04,0.38 Z" />' },
  { id: 'schuin-snit', naam: { uk: 'Діагональний зріз', nl: 'Diagonale snede' }, categorie: 'kader', clipPathInnerHtml: '<polygon points="0.02,0.14 0.98,0.02 0.98,0.86 0.02,0.98" />' },
  { id: 'afgeschuind', naam: { uk: 'Скошені кути', nl: 'Afgeschuinde hoeken' }, categorie: 'kader', clipPathInnerHtml: '<polygon points="0.14,0.03 0.86,0.03 0.97,0.18 0.97,0.82 0.86,0.97 0.14,0.97 0.03,0.82 0.03,0.18" />' },
  { id: 'kruis', naam: { uk: 'Плюс / Хрест', nl: 'Plus / Kruis' }, categorie: 'kader', clipPathInnerHtml: '<polygon points="0.33,0.04 0.67,0.04 0.67,0.33 0.96,0.33 0.96,0.67 0.67,0.67 0.67,0.96 0.33,0.96 0.33,0.67 0.04,0.67 0.04,0.33 0.33,0.33" />' },
];

export function vindSvgMaskerVorm(maskerId: string | undefined): SvgMaskerVorm | undefined {
  if (!maskerId) return undefined;
  const schoon = String(maskerId).trim().toLowerCase();
  return SVG_MASKER_VORMEN.find((m) => m.id === schoon);
}

// ---------------------------------------------------------------------------
// 4. Помічник готовності SEO/GEO (`berekenSeoGereedheidScore`)
// ---------------------------------------------------------------------------

export interface SeoGereedheidPunt {
  id: string;
  geslaagd: boolean;
  gewicht: number;
  categorie: 'meta' | 'inhoud' | 'technisch' | 'geo';
  label: { uk: string; nl: string };
  detail: { uk: string; nl: string };
}

export interface SeoGereedheidRapport {
  scorePct: number;
  geslaagdAantal: number;
  totaalAantal: number;
  punten: SeoGereedheidPunt[];
}

function verzamelPaginaInspectie(pagina: SitePagina) {
  let h1Aantal = 0;
  let kopSprongen = 0;
  let vorigNiv = 0;
  let imgZonderAlt = 0;
  let tekstWoorden = 0;

  const loop = (lijst: readonly SiteElement[]) => {
    for (const el of lijst) {
      if (el.soort === 'kop') {
        const niv = el.niveau ?? 2;
        if (niv === 1) h1Aantal += 1;
        if (vorigNiv > 0 && niv > vorigNiv + 1) kopSprongen += 1;
        vorigNiv = niv;
      }
      if (el.soort === 'afbeelding' && (!el.alt || !el.alt.trim())) {
        imgZonderAlt += 1;
      }
      if (el.tekst) tekstWoorden += el.tekst.trim().split(/\s+/).filter(Boolean).length;
      if (el.subtekst) tekstWoorden += el.subtekst.trim().split(/\s+/).filter(Boolean).length;
      if (el.kinderen?.length) loop(el.kinderen);
    }
  };
  for (const s of pagina.secties) loop(s.kinderen);
  return { h1Aantal, kopSprongen, imgZonderAlt, tekstWoorden };
}

/** Оцінює готовність сторінки до пошуку та ШІ-індексації (SEO/GEO `0..100%`). */
export function berekenSeoGereedheidScore(
  doc: SiteDocument,
  pagina: SitePagina,
  _taal: BouwerTaal = doc.site.taal,
): SeoGereedheidRapport {
  const titel = schoonRegel(pagina.seo.titel || pagina.titel, 180);
  const beschr = schoonRegel(pagina.seo.beschrijving, 320);
  const { h1Aantal, kopSprongen, imgZonderAlt, tekstWoorden } = verzamelPaginaInspectie(pagina);
  const extra = pagina.seoUitgebreid;

  const punten: SeoGereedheidPunt[] = [
    {
      id: 'seo-titel',
      geslaagd: titel.length >= 30 && titel.length <= 60,
      gewicht: 15,
      categorie: 'meta',
      label: { uk: 'SEO-заголовок 30–60 символів', nl: 'SEO-titel 30–60 tekens' },
      detail: { uk: `Поточна довжина: ${titel.length}.`, nl: `Huidige lengte: ${titel.length}.` },
    },
    {
      id: 'seo-beschrijving',
      geslaagd: beschr.length >= 90 && beschr.length <= 160,
      gewicht: 15,
      categorie: 'meta',
      label: { uk: 'Мета-опис 90–160 символів', nl: 'Meta-omschrijving 90–160 tekens' },
      detail: { uk: `Поточна довжина: ${beschr.length}.`, nl: `Huidige lengte: ${beschr.length}.` },
    },
    {
      id: 'seo-h1',
      geslaagd: h1Aantal === 1,
      gewicht: 15,
      categorie: 'inhoud',
      label: { uk: 'Рівно один головний заголовок H1', nl: 'Precies één H1-hoofdkop' },
      detail: { uk: `Знайдено H1: ${h1Aantal}.`, nl: `Aantal H1: ${h1Aantal}.` },
    },
    {
      id: 'seo-hierarchie',
      geslaagd: kopSprongen === 0,
      gewicht: 10,
      categorie: 'inhoud',
      label: { uk: 'Послідовна ієрархія H1–H6', nl: 'Consistente H1–H6-hiërarchie' },
      detail: { uk: kopSprongen === 0 ? 'Без пропусків рівнів.' : `Пропусків: ${kopSprongen}.`, nl: kopSprongen === 0 ? 'Geen overgeslagen niveaus.' : `Overgeslagen: ${kopSprongen}.` },
    },
    {
      id: 'seo-alt',
      geslaagd: imgZonderAlt === 0,
      gewicht: 15,
      categorie: 'inhoud',
      label: { uk: 'Alt-описи на всіх зображеннях', nl: 'Alt-teksten op alle afbeeldingen' },
      detail: { uk: imgZonderAlt === 0 ? 'Усі зображення описано.' : `Без alt: ${imgZonderAlt}.`, nl: imgZonderAlt === 0 ? 'Alle afbeeldingen beschreven.' : `Zonder alt: ${imgZonderAlt}.` },
    },
    {
      id: 'seo-og-schema',
      geslaagd: Boolean(extra?.schemaSoort || extra?.ogImage || extra?.ogType),
      gewicht: 10,
      categorie: 'technisch',
      label: { uk: 'Розмітка Schema.org / OpenGraph', nl: 'Schema.org / OpenGraph-metadata' },
      detail: {
        uk: extra?.schemaSoort ? `Тип: ${extra.schemaSoort}.` : 'Налаштуйте Schema.org або обкладинку OG.',
        nl: extra?.schemaSoort ? `Type: ${extra.schemaSoort}.` : 'Stel Schema.org of een OG-afbeelding in.',
      },
    },
    {
      id: 'seo-index',
      geslaagd: !pagina.seo.noIndex && !pagina.is404,
      gewicht: 10,
      categorie: 'technisch',
      label: { uk: 'Дозволена індексація сторінки', nl: 'Pagina mag geïndexeerd worden' },
      detail: {
        uk: pagina.seo.noIndex ? 'Увімкнено noindex.' : 'Сторінка відкрита для пошуковиків.',
        nl: pagina.seo.noIndex ? 'noindex ingeschakeld.' : 'Open voor zoekmachines.',
      },
    },
    {
      id: 'geo-llms',
      geslaagd: schoonRegel(doc.site.beschrijving, 300).length >= 16 && tekstWoorden >= 12,
      gewicht: 10,
      categorie: 'geo',
      label: { uk: 'Готовність до ШІ-пошуку (GEO / llms.txt)', nl: 'GEO / llms.txt gereedheid' },
      detail: {
        uk: `Опис сайту й обсяг тексту: ${tekstWoorden} слів.`,
        nl: `Sitebeschrijving en tekstvolume: ${tekstWoorden} woorden.`,
      },
    },
  ];

  const scorePct = Math.min(
    100,
    Math.max(0, punten.reduce((acc, p) => acc + (p.geslaagd ? p.gewicht : 0), 0)),
  );
  const geslaagdAantal = punten.filter((p) => p.geslaagd).length;
  return {
    scorePct,
    geslaagdAantal,
    totaalAantal: punten.length,
    punten,
  };
}

// ---------------------------------------------------------------------------
// 5. Генератори відкритості: sitemap_index.xml, sitemap.xml, robots.txt, llms.txt, WebMCP, RSS
// ---------------------------------------------------------------------------

export interface BlogBerichtVoorGeo {
  id?: string;
  slug: string;
  titel: string;
  samenvatting?: string;
  inhoudHtml?: string;
  omslagMediaUrl?: string;
  auteurNaam?: string;
  categorie?: string;
  tags?: string[];
  leestijdMin?: number;
  weergaven?: number;
  likes?: number;
  status?: 'concept' | 'gepubliceerd';
  gepubliceerdOp?: string;
  bijgewerktOp?: string;
}

export interface DynamischeRouteVoorGeo {
  collectieSleutel: string;
  collectieNaam?: string;
  basisPad: string;
  items: ReadonlyArray<{ slug: string; titel: string; samenvatting?: string; bijgewerktOp?: string }>;
}

const bouwAbsUrl = (basisUrl: string | undefined, basisPad: string | undefined, pad: string): string => {
  const bUrl = schoonRegel(basisUrl || '', 400).replace(/\/+$/, '');
  const bPad = schoonRegel(basisPad || '', 120).replace(/\/+$/, '');
  const p = pad === '/' ? '' : `/${pad.replace(/^\/+|\/+$/g, '')}`;
  const samen = `${bUrl}${bPad}${p}`;
  return samen || '/';
};

export function bouwSitemapXml(opties: {
  doc: SiteDocument;
  basisUrl?: string;
  basisPad?: string;
  blogBerichten?: readonly BlogBerichtVoorGeo[];
  dynamischeRoutes?: readonly DynamischeRouteVoorGeo[];
}): string {
  const { doc, basisUrl, basisPad } = opties;
  const hoofdTaal: BezoekerTaal = doc.talen?.hoofdTaal ?? doc.site.taal;
  const geconf = doc.talen?.talen?.length
    ? doc.talen.talen.filter((t) => t === hoofdTaal || doc.talen?.varianten[t]?.actief !== false)
    : [hoofdTaal];
  const actieveTalen: BezoekerTaal[] = [...new Set(geconf)];

  const urls: Array<{ loc: string; lastmod?: string }> = [];
  const gezien = new Set<string>();
  const voegToe = (loc: string, lastmod?: string) => {
    if (!loc || gezien.has(loc)) return;
    gezien.add(loc);
    urls.push({ loc, lastmod });
  };

  for (const t of actieveTalen) {
    const isHoofd = t === hoofdTaal;
    const taalVariant = doc.talen?.varianten[t];
    const tDoc = isHoofd || !taalVariant ? doc : pasTaalVariantToeOpDocument(doc, taalVariant);
    const tPrefix = isHoofd ? '' : `/${t}`;
    for (const p of tDoc.paginas) {
      if (p.seo.noIndex || p.is404) continue;
      const pagPad = p.isHome || p.pad === '/' ? (tPrefix || '/') : `${tPrefix}${p.pad}`;
      voegToe(bouwAbsUrl(basisUrl, basisPad, pagPad));
    }
  }

  const pubBlog = (opties.blogBerichten || []).filter((b) => b.status !== 'concept' && b.slug);
  if (pubBlog.length > 0) {
    voegToe(bouwAbsUrl(basisUrl, basisPad, '/blog'));
    for (const post of pubBlog) {
      voegToe(bouwAbsUrl(basisUrl, basisPad, `/bericht/${post.slug}`), post.bijgewerktOp || post.gepubliceerdOp);
    }
  }

  for (const dyn of opties.dynamischeRoutes || []) {
    const b = dyn.basisPad.startsWith('/') ? dyn.basisPad : `/${dyn.basisPad}`;
    voegToe(bouwAbsUrl(basisUrl, basisPad, b));
    for (const it of dyn.items) {
      if (!it.slug) continue;
      voegToe(bouwAbsUrl(basisUrl, basisPad, `${b.replace(/\/+$/, '')}/${it.slug}`), it.bijgewerktOp);
    }
  }

  const regels = urls.map((u) => {
    const lm = u.lastmod ? `<lastmod>${escXml(u.lastmod.slice(0, 10))}</lastmod>` : '';
    return `  <url><loc>${escXml(u.loc)}</loc>${lm}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${regels.join('\n')}\n</urlset>\n`;
}

export function bouwSitemapIndexXml(opties: {
  doc: SiteDocument;
  basisUrl?: string;
  basisPad?: string;
  sitemaps?: ReadonlyArray<{ pad: string; lastmod?: string }>;
  blogBerichten?: readonly BlogBerichtVoorGeo[];
  dynamischeRoutes?: readonly DynamischeRouteVoorGeo[];
}): string {
  const { basisUrl, basisPad } = opties;
  const nuDatum = new Date().toISOString().slice(0, 10);
  const lijst: Array<{ pad: string; lastmod?: string }> = opties.sitemaps?.length
    ? [...opties.sitemaps]
    : [{ pad: '/sitemap.xml', lastmod: nuDatum }];

  if (!opties.sitemaps?.length) {
    const pubBlog = (opties.blogBerichten || []).filter((b) => b.status !== 'concept');
    if (pubBlog.length > 0) lijst.push({ pad: '/sitemap-blog.xml', lastmod: nuDatum });
    if ((opties.dynamischeRoutes || []).some((d) => d.items.length > 0)) {
      lijst.push({ pad: '/sitemap-cms.xml', lastmod: nuDatum });
    }
  }

  const entries = lijst.map((s) => {
    const loc = bouwAbsUrl(basisUrl, basisPad, s.pad);
    const lm = s.lastmod ? `<lastmod>${escXml(s.lastmod.slice(0, 10))}</lastmod>` : '';
    return `  <sitemap><loc>${escXml(loc)}</loc>${lm}</sitemap>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</sitemapindex>\n`;
}

/** Генерує відкритий `robots.txt` з урахуванням користувацького шаблону без жодних тарифних обмежень. */
export function bouwRobotsTxt(opties: {
  basisUrl?: string;
  basisPad?: string;
  aangepasteRobotsTxt?: string;
} = {}): string {
  const basis = String(opties.aangepasteRobotsTxt ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
  const lines = basis
    ? basis.split(/\r?\n/).map((l) => l.trimEnd()).filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    : ['User-agent: *', 'Allow: /'];

  const sitemapIndexUrl = opties.basisUrl
    ? bouwAbsUrl(opties.basisUrl, opties.basisPad, '/sitemap_index.xml')
    : '';
  const sitemapUrl = opties.basisUrl
    ? bouwAbsUrl(opties.basisUrl, opties.basisPad, '/sitemap.xml')
    : '';

  const heeftSitemapRegel = lines.some((l) => /^sitemap:/i.test(l));
  if (sitemapUrl && !heeftSitemapRegel) {
    lines.push(`Sitemap: ${sitemapUrl}`);
    if (sitemapIndexUrl && sitemapIndexUrl !== sitemapUrl) {
      lines.push(`Sitemap: ${sitemapIndexUrl}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Генерує структурований `llms.txt` у форматі Markdown для ШІ-агентів (GEO). */
export function bouwLlmsTxt(
  doc: SiteDocument,
  opties: {
    basisUrl?: string;
    basisPad?: string;
    blogBerichten?: readonly BlogBerichtVoorGeo[];
    dynamischeRoutes?: readonly DynamischeRouteVoorGeo[];
    aanbodItems?: readonly AanbodKaartItem[];
    cmsCollecties?: readonly CmsCollectie[];
    cmsItems?: readonly CmsItem[];
    formulieren?: readonly SiteFormulierSchema[];
  } = {},
): string {
  const uk = doc.site.taal === 'uk';
  const titel = schoonRegel(doc.site.titel, 140) || doc.site.slug;
  const beschr = schoonRegel(doc.site.beschrijving, 320) || (uk ? 'Офіційний сайт' : 'Officiële website');
  const urlVoor = (pad: string) => bouwAbsUrl(opties.basisUrl, opties.basisPad, pad);

  const lines: string[] = [
    `# ${titel}`,
    '',
    `> ${beschr}`,
    '',
    `- **${uk ? 'Мова' : 'Taal'}:** \`${doc.site.taal}\``,
    `- **${uk ? 'Адреса' : 'Basisadres'}:** ${urlVoor('/')}`,
    '',
    `## ${uk ? 'Сторінки сайту' : 'Pagina’s'}`,
  ];

  for (const p of doc.paginas) {
    if (p.seo.noIndex || p.is404) continue;
    const pUrl = urlVoor(p.isHome || p.pad === '/' ? '/' : p.pad);
    const pBeschr = schoonRegel(p.seo.beschrijving || p.titel, 180);
    lines.push(`- [${schoonRegel(p.titel, 100)}](${pUrl}): ${pBeschr}`);
  }

  const pubBlog = (opties.blogBerichten || []).filter((b) => b.status !== 'concept');
  if (pubBlog.length > 0) {
    lines.push('', `## ${uk ? 'Блог та публікації' : 'Blog & artikelen'}`);
    for (const post of pubBlog.slice(0, 50)) {
      const samenv = schoonRegel(post.samenvatting || post.categorie || '', 160);
      lines.push(`- [${schoonRegel(post.titel, 120)}](${urlVoor(`/bericht/${post.slug}`)})${samenv ? `: ${samenv}` : ''}`);
    }
  }

  const actiefAanbod = (opties.aanbodItems || []).filter((a) => a.actief !== false);
  if (actiefAanbod.length > 0) {
    lines.push('', `## ${uk ? 'Товари та послуги' : 'Aanbod & diensten'}`);
    for (const item of actiefAanbod.slice(0, 50)) {
      const prijs = (item.prijsCent / 100).toFixed(2);
      lines.push(`- **${schoonRegel(item.titel, 120)}** (${item.valuta} ${prijs}): ${schoonRegel(item.samenvatting, 160)}`);
    }
  }

  if (opties.dynamischeRoutes?.length) {
    lines.push('', `## ${uk ? 'Динамічні розділи CMS' : 'Dynamische CMS-secties'}`);
    for (const dyn of opties.dynamischeRoutes) {
      lines.push(`- [${schoonRegel(dyn.collectieNaam || dyn.collectieSleutel, 80)}](${urlVoor(dyn.basisPad)}) (${dyn.items.length})`);
    }
  } else if (opties.cmsCollecties?.length) {
    lines.push('', `## ${uk ? 'Колекції CMS' : 'CMS-collecties'}`);
    for (const col of opties.cmsCollecties) {
      const count = (opties.cmsItems || []).filter((i) => i.collectieId === col.id && i.status === 'gepubliceerd').length;
      lines.push(`- **${schoonRegel(col.naam, 80)}** (\`${col.sleutel}\`): ${count} ${uk ? 'публікацій' : 'items'}`);
    }
  }

  const actiefForms = (opties.formulieren || []).filter((f) => f.actief);
  if (actiefForms.length > 0) {
    lines.push('', `## ${uk ? 'Контактні форми' : 'Formulieren'}`);
    for (const f of actiefForms) {
      const velden = f.velden.map((v) => v.sleutel).join(', ');
      lines.push(`- **${schoonRegel(f.titel, 100)}** (\`${f.sleutel}\` -> \`POST /api/vitrine/inzending\`): ${velden}`);
    }
  }

  lines.push(
    '',
    `## ${uk ? 'Відкриті кінцеві точки' : 'Open endpoints'}`,
    `- [Sitemap Index](${urlVoor('/sitemap_index.xml')})`,
    `- [Sitemap](${urlVoor('/sitemap.xml')})`,
    `- [Robots](${urlVoor('/robots.txt')})`,
    `- [WebMCP Manifest](${urlVoor('/.well-known/mcp.json')})`,
    `- [RSS Feed](${urlVoor('/rss.xml')})`,
    `- [${uk ? 'Миттєвий пошук' : 'Direct zoeken'}](${urlVoor('/api/vitrine/zoek')})`,
    '',
  );

  return lines.join('\n');
}

export interface WebMcpHulpmiddel {
  name: string;
  description: string;
  method: 'GET' | 'POST';
  endpoint: string;
  readOnly: boolean;
  inputSchema: {
    type: 'object';
    properties: Record<string, Record<string, unknown>>;
    required?: readonly string[];
  };
}

export interface WebMcpManifest {
  specVersion: string;
  protocol: 'webmcp';
  site: {
    id: string;
    slug: string;
    title: string;
    description: string;
    language: BouwerTaal;
    baseUrl: string;
    llmsTxtUrl: string;
    sitemapIndexUrl: string;
  };
  capabilities: {
    tools: boolean;
    search: boolean;
    forms: boolean;
    blog: boolean;
    readOnlyPublic: boolean;
  };
  tools: WebMcpHulpmiddel[];
}

/** Генерує публічний WebMCP-маніфест (`/.well-known/mcp.json`) з читацькими, пошуковими та формовими інструментами. */
export function bouwWebMcpManifest(
  doc: SiteDocument,
  opties: {
    basisUrl?: string;
    basisPad?: string;
    heeftBlog?: boolean;
    heeftAanbod?: boolean;
    formulieren?: readonly SiteFormulierSchema[];
  } = {},
): WebMcpManifest {
  const urlVoor = (pad: string) => bouwAbsUrl(opties.basisUrl, opties.basisPad, pad);
  const tools: WebMcpHulpmiddel[] = [
    {
      name: 'site_get_overview',
      description: `Read structured Markdown overview (llms.txt) of ${schoonRegel(doc.site.titel, 80)}`,
      method: 'GET',
      endpoint: urlVoor('/llms.txt'),
      readOnly: true,
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'site_search_content',
      description: 'Search pages, blog articles, CMS items, and offers on the website.',
      method: 'GET',
      endpoint: urlVoor('/api/vitrine/zoek'),
      readOnly: true,
      inputSchema: {
        type: 'object',
        properties: {
          q: { type: 'string', description: 'Search query text' },
          siteSlug: { type: 'string', description: 'Site slug identifier' },
        },
        required: ['q'],
      },
    },
  ];

  if (opties.heeftBlog) {
    tools.push({
      name: 'site_read_blog_feed',
      description: 'Read published blog posts via RSS 2.0 XML feed.',
      method: 'GET',
      endpoint: urlVoor('/rss.xml'),
      readOnly: true,
      inputSchema: { type: 'object', properties: {} },
    });
  }

  if (opties.heeftAanbod) {
    tools.push({
      name: 'site_list_offers',
      description: 'List active products and services published on the storefront.',
      method: 'POST',
      endpoint: '/api/vitrine/aanbod/lijst',
      readOnly: true,
      inputSchema: {
        type: 'object',
        properties: {
          siteSlug: { type: 'string' },
        },
        required: ['siteSlug'],
      },
    });
  }

  const actiefForms = (opties.formulieren || []).filter((f) => f.actief);
  if (actiefForms.length > 0 || true) {
    tools.push({
      name: 'site_submit_form',
      description: 'Submit a validated public contact or inquiry form on the website.',
      method: 'POST',
      endpoint: '/api/vitrine/inzending',
      readOnly: false,
      inputSchema: {
        type: 'object',
        properties: {
          siteSlug: { type: 'string' },
          formulierId: { type: 'string' },
          waarden: { type: 'object', description: 'Form field key-value map' },
        },
        required: ['siteSlug', 'waarden'],
      },
    });
  }

  return {
    specVersion: '1.0',
    protocol: 'webmcp',
    site: {
      id: doc.site.id,
      slug: doc.site.slug,
      title: schoonRegel(doc.site.titel, 140),
      description: schoonRegel(doc.site.beschrijving, 320),
      language: doc.site.taal,
      baseUrl: urlVoor('/'),
      llmsTxtUrl: urlVoor('/llms.txt'),
      sitemapIndexUrl: urlVoor('/sitemap_index.xml'),
    },
    capabilities: {
      tools: true,
      search: true,
      forms: true,
      blog: Boolean(opties.heeftBlog),
      readOnlyPublic: true,
    },
    tools,
  };
}

export function bouwRssXml(
  doc: SiteDocument,
  opties: {
    basisUrl?: string;
    basisPad?: string;
    blogBerichten?: readonly BlogBerichtVoorGeo[];
  } = {},
): string {
  const urlVoor = (pad: string) => bouwAbsUrl(opties.basisUrl, opties.basisPad, pad);
  const pub = (opties.blogBerichten || []).filter((b) => b.status !== 'concept');
  const items = pub.slice(0, 40).map((b) => {
    const link = urlVoor(`/bericht/${b.slug}`);
    const datum = b.gepubliceerdOp ? new Date(b.gepubliceerdOp).toUTCString() : new Date().toUTCString();
    return [
      '  <item>',
      `    <title>${escXml(b.titel)}</title>`,
      `    <link>${escXml(link)}</link>`,
      `    <guid>${escXml(link)}</guid>`,
      `    <pubDate>${escXml(datum)}</pubDate>`,
      `    <description>${escXml(schoonRegel(b.samenvatting || '', 300))}</description>`,
      '  </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '<channel>',
    `  <title>${escXml(doc.site.titel)}</title>`,
    `  <link>${escXml(urlVoor('/'))}</link>`,
    `  <description>${escXml(schoonRegel(doc.site.beschrijving || doc.site.titel, 300))}</description>`,
    `  <language>${escXml(doc.site.taal)}</language>`,
    ...items,
    '</channel>',
    '</rss>',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// 6. Приватна аналітика без cookie та сирих IP + DSAR-експорт/видалення
// ---------------------------------------------------------------------------

/** Виділяє лише чистий домен джерела переходу (без шляху, параметрів чи власного домену). */
export function normaliseerVerwijzerDomein(rawReferer: string, eigenHost = ''): string {
  const s = String(rawReferer ?? '').replace(CTRL_RE, '').trim();
  if (!s) return '';
  try {
    const u = new URL(s.startsWith('http://') || s.startsWith('https://') ? s : `https://${s}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const eigen = String(eigenHost || '').trim().toLowerCase().split(':')[0].replace(/^www\./, '');
    if (!host || (eigen && host === eigen)) return '';
    return host.slice(0, 120);
  } catch {
    return '';
  }
}

export function herkenApparaatUitUserAgent(ua: string): 'computer' | 'tablet' | 'telefoon' {
  const s = String(ua ?? '').toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/.test(s)) return 'tablet';
  if (/mobi|iphone|ipod|android|phone|blackberry|opera mini/.test(s)) return 'telefoon';
  return 'computer';
}

/**
 * Детермінований односторонній хеш сесії доби без збереження жодних сирих мережевих адрес чи cookie.
 * Працює чисто в TypeScript без залежності від `node:crypto`.
 */
export function hashBezoekerSessieDag(invoer: {
  siteId: string;
  dagIso: string;
  bezoekZaad: string;
  userAgent?: string;
  zout?: string;
}): string {
  const bron = [
    String(invoer.siteId || ''),
    String(invoer.dagIso || '').slice(0, 10),
    String(invoer.bezoekZaad || 'anon'),
    String(invoer.userAgent || '').slice(0, 120),
    String(invoer.zout || 'sb-priv-v1'),
  ].join('|');

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bron.length; i += 1) {
    const c = bron.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  h2 = (h2 ^ (h2 >>> 13)) >>> 0;
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export interface DsarExportBundel {
  gegenereerdOp: string;
  siteId: string;
  email: string;
  gevondenAantal: number;
  inzendingen: Array<{
    id: string;
    formulierId: string;
    status: string;
    bronPad: string;
    aangemaaktOp: string;
    contact: FormulierInzending['contact'];
    waarden: Record<string, unknown>;
  }>;
  reacties: Array<{
    id: string;
    berichtId: string;
    auteurNaam: string;
    inhoud: string;
    aangemaaktOp: string;
  }>;
}

export function maakDsarExportBundel(invoer: {
  siteId: string;
  email: string;
  inzendingen?: readonly FormulierInzending[];
  reacties?: ReadonlyArray<{
    id: string;
    berichtId: string;
    auteurNaam: string;
    auteurEmail: string;
    inhoud: string;
    aangemaaktOp: string;
  }>;
}): DsarExportBundel {
  const normEmail = schoonRegel(invoer.email, 254).toLowerCase();
  const matchendeInz = (invoer.inzendingen || []).filter((inz) => {
    if (String(inz.contact?.email || '').trim().toLowerCase() === normEmail) return true;
    return Object.values(inz.waarden || {}).some(
      (v) => typeof v === 'string' && v.trim().toLowerCase() === normEmail,
    );
  });
  const matchendeReacties = (invoer.reacties || []).filter(
    (r) => String(r.auteurEmail || '').trim().toLowerCase() === normEmail,
  );

  return {
    gegenereerdOp: new Date().toISOString(),
    siteId: invoer.siteId,
    email: normEmail,
    gevondenAantal: matchendeInz.length + matchendeReacties.length,
    inzendingen: matchendeInz.map((inz) => ({
      id: inz.id,
      formulierId: inz.formulierId,
      status: inz.status,
      bronPad: inz.bronPad,
      aangemaaktOp: inz.aangemaaktOp,
      contact: { ...inz.contact },
      waarden: { ...inz.waarden },
    })),
    reacties: matchendeReacties.map((r) => ({
      id: r.id,
      berichtId: r.berichtId,
      auteurNaam: r.auteurNaam,
      inhoud: r.inhoud,
      aangemaaktOp: r.aangemaaktOp,
    })),
  };
}
