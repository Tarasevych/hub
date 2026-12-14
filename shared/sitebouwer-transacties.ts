// SITEBOUWER-008 — транзакційний стек команд (`Command + RFC 6902 JSON Patch`) з коалесценцією 300 мс,
// захищене видалення розділів, мульти-виділення (`Marquee` + `Shift+Click`), групування/розгрупування,
// вирівнювання по 6 осях, рівномірний розподіл та буфер обміну стилів (`Alt+Shift+C`).
// Pure module (без node:*, без DOM, без Array.at, без String.replaceAll, без імпорту vlaggen).
import {
  maakId,
  type ElementStijl,
  type SiteElement,
  type SiteSectie,
} from './sitebouwer-model';

export type JsonPatchOperatie =
  | { op: 'add'; path: string; value: unknown }
  | { op: 'remove'; path: string }
  | { op: 'replace'; path: string; value: unknown }
  | { op: 'move'; from: string; path: string };

export type UitlijnAs = 'links' | 'midden_x' | 'rechts' | 'boven' | 'midden_y' | 'onder';
export type VerdeelRichting = 'horizontaal' | 'verticaal';

export interface ElementRechthoek {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vergrendeld?: boolean;
}

export interface ElementStijlSnapshot {
  schema: 1;
  bronSoort: SiteElement['soort'];
  gekopieerdOp: number;
  stijl: ElementStijl;
}

const VERBODEN_SLEUTELS = new Set(['__proto__', 'constructor', 'prototype']);

function kloon<T>(waarde: T): T {
  if (waarde === null || typeof waarde !== 'object') return waarde;
  return JSON.parse(JSON.stringify(waarde)) as T;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function diepGelijk(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!diepGelijk(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) return false;
  if (isObject(a) && isObject(b)) {
    const kA = Object.keys(a);
    const kB = Object.keys(b);
    if (kA.length !== kB.length) return false;
    for (let i = 0; i < kA.length; i += 1) {
      const k = kA[i];
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!diepGelijk(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

function codeerPointerSegment(seg: string): string {
  return seg.replace(/~/g, '~0').replace(/\//g, '~1');
}

function decodeerPointerSegment(seg: string): string {
  return seg.replace(/~1/g, '/').replace(/~0/g, '~');
}

function splitsPointer(path: string): string[] {
  if (path === '') return [];
  if (!path.startsWith('/')) {
    throw new Error(`JSON_PATCH_PAD_ONGELDIG:${path}`);
  }
  const delen = path.slice(1).split('/');
  const uit: string[] = [];
  for (let i = 0; i < delen.length; i += 1) {
    const seg = decodeerPointerSegment(delen[i]);
    if (VERBODEN_SLEUTELS.has(seg)) {
      throw new Error(`JSON_PATCH_SLEUTEL_VERBODEN:${seg}`);
    }
    uit.push(seg);
  }
  return uit;
}

function bouwPointer(segmenten: readonly string[]): string {
  if (segmenten.length === 0) return '';
  return `/${segmenten.map(codeerPointerSegment).join('/')}`;
}

function haalOuderEnSleutel(wortel: unknown, segmenten: readonly string[]): { ouder: unknown; sleutel: string } {
  if (segmenten.length === 0) {
    throw new Error('JSON_PATCH_WORTEL_NIET_TOEGESTAAN');
  }
  let cur: unknown = wortel;
  for (let i = 0; i < segmenten.length - 1; i += 1) {
    const seg = segmenten[i];
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) {
        throw new Error(`JSON_PATCH_INDEX_ONGELDIG:${seg}`);
      }
      cur = cur[idx];
    } else if (isObject(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, seg)) {
        throw new Error(`JSON_PATCH_PAD_ONTBREEKT:${seg}`);
      }
      cur = cur[seg];
    } else {
      throw new Error(`JSON_PATCH_DOEL_ONGELDIG:${seg}`);
    }
  }
  return { ouder: cur, sleutel: segmenten[segmenten.length - 1] };
}

function pasEenOperatieMetInverseToe(
  wortel: unknown,
  op: JsonPatchOperatie,
): { nieuwWortel: unknown; inverse: JsonPatchOperatie[] } {
  if (op.op === 'add') {
    if (op.path === '') {
      const v = kloon(op.value);
      return { nieuwWortel: v, inverse: [{ op: 'replace', path: '', value: kloon(wortel) }] };
    }
    const segs = splitsPointer(op.path);
    const { ouder, sleutel } = haalOuderEnSleutel(wortel, segs);
    const waarde = kloon(op.value);
    if (Array.isArray(ouder)) {
      const idx = sleutel === '-' ? ouder.length : Number(sleutel);
      if (!Number.isInteger(idx) || idx < 0 || idx > ouder.length) {
        throw new Error(`JSON_PATCH_ADD_INDEX_ONGELDIG:${sleutel}`);
      }
      ouder.splice(idx, 0, waarde);
      const exactPad = bouwPointer([...segs.slice(0, -1), String(idx)]);
      return { nieuwWortel: wortel, inverse: [{ op: 'remove', path: exactPad }] };
    }
    if (isObject(ouder)) {
      const bestond = Object.prototype.hasOwnProperty.call(ouder, sleutel);
      const oudeWaarde = bestond ? kloon(ouder[sleutel]) : undefined;
      ouder[sleutel] = waarde;
      return {
        nieuwWortel: wortel,
        inverse: [bestond ? { op: 'replace', path: op.path, value: oudeWaarde } : { op: 'remove', path: op.path }],
      };
    }
    throw new Error(`JSON_PATCH_OUDER_ONGELDIG:${op.path}`);
  }

  if (op.op === 'remove') {
    const segs = splitsPointer(op.path);
    const { ouder, sleutel } = haalOuderEnSleutel(wortel, segs);
    if (Array.isArray(ouder)) {
      const idx = Number(sleutel);
      if (!Number.isInteger(idx) || idx < 0 || idx >= ouder.length) {
        throw new Error(`JSON_PATCH_REMOVE_INDEX_ONGELDIG:${sleutel}`);
      }
      const [verwijderd] = ouder.splice(idx, 1);
      return { nieuwWortel: wortel, inverse: [{ op: 'add', path: op.path, value: kloon(verwijderd) }] };
    }
    if (isObject(ouder)) {
      if (!Object.prototype.hasOwnProperty.call(ouder, sleutel)) {
        throw new Error(`JSON_PATCH_REMOVE_ONTBREEKT:${op.path}`);
      }
      const oudeWaarde = kloon(ouder[sleutel]);
      delete ouder[sleutel];
      return { nieuwWortel: wortel, inverse: [{ op: 'add', path: op.path, value: oudeWaarde }] };
    }
    throw new Error(`JSON_PATCH_OUDER_ONGELDIG:${op.path}`);
  }

  if (op.op === 'replace') {
    if (op.path === '') {
      const nieuw = kloon(op.value);
      return { nieuwWortel: nieuw, inverse: [{ op: 'replace', path: '', value: kloon(wortel) }] };
    }
    const segs = splitsPointer(op.path);
    const { ouder, sleutel } = haalOuderEnSleutel(wortel, segs);
    const waarde = kloon(op.value);
    if (Array.isArray(ouder)) {
      const idx = Number(sleutel);
      if (!Number.isInteger(idx) || idx < 0 || idx >= ouder.length) {
        throw new Error(`JSON_PATCH_REPLACE_INDEX_ONGELDIG:${sleutel}`);
      }
      const oudeWaarde = kloon(ouder[idx]);
      ouder[idx] = waarde;
      return { nieuwWortel: wortel, inverse: [{ op: 'replace', path: op.path, value: oudeWaarde }] };
    }
    if (isObject(ouder)) {
      if (!Object.prototype.hasOwnProperty.call(ouder, sleutel)) {
        throw new Error(`JSON_PATCH_REPLACE_ONTBREEKT:${op.path}`);
      }
      const oudeWaarde = kloon(ouder[sleutel]);
      ouder[sleutel] = waarde;
      return { nieuwWortel: wortel, inverse: [{ op: 'replace', path: op.path, value: oudeWaarde }] };
    }
    throw new Error(`JSON_PATCH_OUDER_ONGELDIG:${op.path}`);
  }

  if (op.op === 'move') {
    if (op.from === op.path) {
      return { nieuwWortel: wortel, inverse: [] };
    }
    if (op.from !== '' && op.path.startsWith(`${op.from}/`)) {
      throw new Error(`JSON_PATCH_MOVE_IN_ZICHZELF:${op.from}`);
    }
    const vanSegs = splitsPointer(op.from);
    const { ouder: vanOuder, sleutel: vanSleutel } = haalOuderEnSleutel(wortel, vanSegs);
    let verplaatsteWaarde: unknown;
    let exactVanPad = op.from;

    if (Array.isArray(vanOuder)) {
      const idx = Number(vanSleutel);
      if (!Number.isInteger(idx) || idx < 0 || idx >= vanOuder.length) {
        throw new Error(`JSON_PATCH_MOVE_INDEX_ONGELDIG:${vanSleutel}`);
      }
      [verplaatsteWaarde] = vanOuder.splice(idx, 1);
      exactVanPad = bouwPointer([...vanSegs.slice(0, -1), String(idx)]);
    } else if (isObject(vanOuder)) {
      if (!Object.prototype.hasOwnProperty.call(vanOuder, vanSleutel)) {
        throw new Error(`JSON_PATCH_MOVE_ONTBREEKT:${op.from}`);
      }
      verplaatsteWaarde = vanOuder[vanSleutel];
      delete vanOuder[vanSleutel];
    } else {
      throw new Error(`JSON_PATCH_MOVE_OUDER_ONGELDIG:${op.from}`);
    }

    const naarSegs = splitsPointer(op.path);
    const { ouder: naarOuder, sleutel: naarSleutel } = haalOuderEnSleutel(wortel, naarSegs);
    if (Array.isArray(naarOuder)) {
      const idx = naarSleutel === '-' ? naarOuder.length : Number(naarSleutel);
      if (!Number.isInteger(idx) || idx < 0 || idx > naarOuder.length) {
        throw new Error(`JSON_PATCH_MOVE_DOEL_INDEX_ONGELDIG:${naarSleutel}`);
      }
      naarOuder.splice(idx, 0, verplaatsteWaarde);
      const exactNaarPad = bouwPointer([...naarSegs.slice(0, -1), String(idx)]);
      return {
        nieuwWortel: wortel,
        inverse: [{ op: 'move', from: exactNaarPad, path: exactVanPad }],
      };
    }
    if (isObject(naarOuder)) {
      const bestond = Object.prototype.hasOwnProperty.call(naarOuder, naarSleutel);
      const overschreven = bestond ? kloon(naarOuder[naarSleutel]) : undefined;
      naarOuder[naarSleutel] = verplaatsteWaarde;
      const inverse: JsonPatchOperatie[] = [{ op: 'move', from: op.path, path: exactVanPad }];
      if (bestond) inverse.push({ op: 'add', path: op.path, value: overschreven });
      return { nieuwWortel: wortel, inverse };
    }
    throw new Error(`JSON_PATCH_MOVE_DOEL_ONGELDIG:${op.path}`);
  }

  throw new Error('JSON_PATCH_OPERATIE_ONBEKEND');
}

/** Незмінно (immutable) застосовує список операцій RFC 6902 JSON Patch до документа. */
export function pasJsonPatchesToe<T>(doel: T, operaties: readonly JsonPatchOperatie[]): T {
  let werkKopie: unknown = kloon(doel);
  for (let i = 0; i < operaties.length; i += 1) {
    werkKopie = pasEenOperatieMetInverseToe(werkKopie, operaties[i]).nieuwWortel;
  }
  return werkKopie as T;
}

/** Обчислює мінімальний RFC 6902 diff для перетворення `voor` на `na`. */
export function berekenJsonDiffPatches(voor: unknown, na: unknown, basisPad = ''): JsonPatchOperatie[] {
  if (diepGelijk(voor, na)) return [];

  if (Array.isArray(voor) && Array.isArray(na)) {
    const ops: JsonPatchOperatie[] = [];
    const minLen = Math.min(voor.length, na.length);
    for (let i = 0; i < minLen; i += 1) {
      const sub = berekenJsonDiffPatches(voor[i], na[i], `${basisPad}/${i}`);
      for (let j = 0; j < sub.length; j += 1) ops.push(sub[j]);
    }
    if (na.length > voor.length) {
      for (let i = voor.length; i < na.length; i += 1) {
        ops.push({ op: 'add', path: `${basisPad}/${i}`, value: kloon(na[i]) });
      }
    } else if (voor.length > na.length) {
      for (let i = voor.length - 1; i >= na.length; i -= 1) {
        ops.push({ op: 'remove', path: `${basisPad}/${i}` });
      }
    }
    return ops;
  }

  if (isObject(voor) && isObject(na)) {
    const ops: JsonPatchOperatie[] = [];
    const sleutelsVoor = Object.keys(voor);
    const sleutelsNa = Object.keys(na);
    for (let i = 0; i < sleutelsVoor.length; i += 1) {
      const k = sleutelsVoor[i];
      if (!Object.prototype.hasOwnProperty.call(na, k)) {
        ops.push({ op: 'remove', path: `${basisPad}/${codeerPointerSegment(k)}` });
      }
    }
    for (let i = 0; i < sleutelsNa.length; i += 1) {
      const k = sleutelsNa[i];
      const subPad = `${basisPad}/${codeerPointerSegment(k)}`;
      if (!Object.prototype.hasOwnProperty.call(voor, k)) {
        ops.push({ op: 'add', path: subPad, value: kloon(na[k]) });
      } else {
        const sub = berekenJsonDiffPatches(voor[k], na[k], subPad);
        for (let j = 0; j < sub.length; j += 1) ops.push(sub[j]);
      }
    }
    return ops;
  }

  return [{ op: 'replace', path: basisPad, value: kloon(na) }];
}

function isPatchLijst(waarde: unknown): waarde is readonly JsonPatchOperatie[] {
  if (!Array.isArray(waarde)) return false;
  for (let i = 0; i < waarde.length; i += 1) {
    const op = waarde[i];
    if (!isObject(op)) return false;
    if (op.op !== 'add' && op.op !== 'remove' && op.op !== 'replace' && op.op !== 'move') return false;
    if (typeof op.path !== 'string') return false;
  }
  return true;
}

/**
 * Будує зворотні патчі RFC 6902 для 100% відкату:
 * підтримує як `(voor, forwardPatches)`, так і пряме порівняння станів `(voor, na)`.
 */
export function maakInversePatches(voor: unknown, patches: readonly JsonPatchOperatie[]): JsonPatchOperatie[];
export function maakInversePatches(voor: unknown, na: unknown): JsonPatchOperatie[];
export function maakInversePatches(
  voor: unknown,
  patchesOfNa: readonly JsonPatchOperatie[] | unknown,
): JsonPatchOperatie[] {
  if (!isPatchLijst(patchesOfNa)) {
    return berekenJsonDiffPatches(patchesOfNa, voor);
  }
  if (patchesOfNa.length === 0) return [];
  let werk: unknown = kloon(voor);
  const perStapInverses: JsonPatchOperatie[][] = [];
  for (let i = 0; i < patchesOfNa.length; i += 1) {
    const res = pasEenOperatieMetInverseToe(werk, patchesOfNa[i]);
    werk = res.nieuwWortel;
    perStapInverses.push(res.inverse);
  }
  const omgekeerd: JsonPatchOperatie[] = [];
  for (let i = perStapInverses.length - 1; i >= 0; i -= 1) {
    const stapInv = perStapInverses[i];
    for (let j = 0; j < stapInv.length; j += 1) {
      omgekeerd.push(stapInv[j]);
    }
  }
  return omgekeerd;
}

export interface TransactieStap<T = unknown> {
  id: string;
  label: string;
  coalesceSleutel?: string;
  startTijdstipMs: number;
  tijdstipMs: number;
  voorStaat: T;
  naStaat: T;
  forwardPatches: JsonPatchOperatie[];
  inversePatches: JsonPatchOperatie[];
}

export interface TransactieUitvoerInvoer<T> {
  label: string;
  coalesceSleutel?: string;
  tijdstipMs?: number;
  forceerNieuweStap?: boolean;
  nieuweStaat?: T;
  patches?: readonly JsonPatchOperatie[];
  pasToe?: (huidig: T) => T;
}

export interface TransactieUitvoerResultaat<T> {
  staat: T;
  samengevoegd: boolean;
  patches: JsonPatchOperatie[];
  inversePatches: JsonPatchOperatie[];
}

export interface TransactieStapResultaat<T> {
  ok: boolean;
  staat: T;
  label?: string;
  patches?: JsonPatchOperatie[];
}

/** Типізований менеджер історії команд (`Undo`/`Redo`) з коалесценцією 300 мс. */
export class TransactieGeschiedenis<T> {
  readonly maxDiepte: number;
  readonly coalesceVensterMs: number;
  private huidigeStaat: T;
  private undoStapel: TransactieStap<T>[] = [];
  private redoStapel: TransactieStap<T>[] = [];
  private volgTeller = 0;

  constructor(
    beginStaat: T,
    opties: { maxDiepte?: number; coalesceVensterMs?: number } = {},
  ) {
    this.huidigeStaat = kloon(beginStaat);
    this.maxDiepte = Math.max(1, Math.round(opties.maxDiepte ?? 80));
    this.coalesceVensterMs = Math.max(0, Math.round(opties.coalesceVensterMs ?? 300));
  }

  huidig(): T {
    return this.huidigeStaat;
  }

  kanOngedaanMaken(): boolean {
    return this.undoStapel.length > 0;
  }

  kanOpnieuwUitvoeren(): boolean {
    return this.redoStapel.length > 0;
  }

  aantalUndo(): number {
    return this.undoStapel.length;
  }

  aantalRedo(): number {
    return this.redoStapel.length;
  }

  wisGeschiedenis(): void {
    this.undoStapel = [];
    this.redoStapel = [];
  }

  uitvoeren(invoer: TransactieUitvoerInvoer<T>): TransactieUitvoerResultaat<T> {
    const nu = invoer.tijdstipMs ?? Date.now();
    const voorStaat = this.huidigeStaat;
    let naStaat: T;
    let forwardPatches: JsonPatchOperatie[];

    if (invoer.patches) {
      forwardPatches = invoer.patches.map((p) => kloon(p));
      naStaat = pasJsonPatchesToe(voorStaat, forwardPatches);
    } else if (invoer.pasToe) {
      naStaat = kloon(invoer.pasToe(kloon(voorStaat)));
      forwardPatches = berekenJsonDiffPatches(voorStaat, naStaat);
    } else if (invoer.nieuweStaat !== undefined) {
      naStaat = kloon(invoer.nieuweStaat);
      forwardPatches = berekenJsonDiffPatches(voorStaat, naStaat);
    } else {
      throw new Error('TRANSACTIE_INVOER_ONTBREEKT');
    }

    const top = this.undoStapel.length > 0 ? this.undoStapel[this.undoStapel.length - 1] : null;
    const kanSamenvoegen = Boolean(
      top
      && !invoer.forceerNieuweStap
      && invoer.coalesceSleutel
      && top.coalesceSleutel === invoer.coalesceSleutel
      && nu >= top.tijdstipMs
      && (nu - top.tijdstipMs) <= this.coalesceVensterMs
      && (nu - top.startTijdstipMs) <= Math.max(this.coalesceVensterMs * 4, 1200),
    );

    if (kanSamenvoegen && top) {
      const totaalForward = berekenJsonDiffPatches(top.voorStaat, naStaat);
      const totaalInverse = maakInversePatches(top.voorStaat, totaalForward);
      top.naStaat = naStaat;
      top.tijdstipMs = nu;
      top.label = invoer.label || top.label;
      top.forwardPatches = totaalForward;
      top.inversePatches = totaalInverse;
      this.huidigeStaat = naStaat;
      this.redoStapel = [];
      return {
        staat: naStaat,
        samengevoegd: true,
        patches: totaalForward,
        inversePatches: totaalInverse,
      };
    }

    const inversePatches = invoer.patches
      ? maakInversePatches(voorStaat, forwardPatches)
      : berekenJsonDiffPatches(naStaat, voorStaat);
    this.volgTeller += 1;
    const stap: TransactieStap<T> = {
      id: `tx-${this.volgTeller}`,
      label: invoer.label,
      coalesceSleutel: invoer.coalesceSleutel,
      startTijdstipMs: nu,
      tijdstipMs: nu,
      voorStaat,
      naStaat,
      forwardPatches,
      inversePatches,
    };

    this.undoStapel.push(stap);
    if (this.undoStapel.length > this.maxDiepte) {
      this.undoStapel.shift();
    }
    this.redoStapel = [];
    this.huidigeStaat = naStaat;

    return {
      staat: naStaat,
      samengevoegd: false,
      patches: forwardPatches,
      inversePatches,
    };
  }

  ongedaanMaken(): TransactieStapResultaat<T> {
    if (this.undoStapel.length === 0) {
      return { ok: false, staat: this.huidigeStaat };
    }
    const stap = this.undoStapel.pop()!;
    const hersteld = stap.inversePatches.length > 0
      ? pasJsonPatchesToe(this.huidigeStaat, stap.inversePatches)
      : kloon(stap.voorStaat);
    this.huidigeStaat = hersteld;
    this.redoStapel.push(stap);
    return {
      ok: true,
      staat: hersteld,
      label: stap.label,
      patches: stap.inversePatches,
    };
  }

  opnieuwUitvoeren(): TransactieStapResultaat<T> {
    if (this.redoStapel.length === 0) {
      return { ok: false, staat: this.huidigeStaat };
    }
    const stap = this.redoStapel.pop()!;
    const opnieuw = stap.forwardPatches.length > 0
      ? pasJsonPatchesToe(this.huidigeStaat, stap.forwardPatches)
      : kloon(stap.naStaat);
    this.huidigeStaat = opnieuw;
    this.undoStapel.push(stap);
    return {
      ok: true,
      staat: opnieuw,
      label: stap.label,
      patches: stap.forwardPatches,
    };
  }
}

export function maakTransactieGeschiedenis<T>(
  beginStaat: T,
  opties?: { maxDiepte?: number; coalesceVensterMs?: number },
): TransactieGeschiedenis<T> {
  return new TransactieGeschiedenis(beginStaat, opties);
}

export type VerwijderSectieResultaat =
  | {
      ok: true;
      secties: SiteSectie[];
      verwijderdeSectie: SiteSectie;
      index: number;
      patches: JsonPatchOperatie[];
      inversePatches: JsonPatchOperatie[];
    }
  | {
      ok: false;
      code: 'MAG_LAATSTE_SECTIE_NIET_VERWIJDEREN' | 'SECTIE_NIET_GEVONDEN';
      melding: { uk: string; nl: string };
    };

/**
 * Безпечне каскадне видалення секції:
 * блокує видалення єдиного розділу сторінки і формує точний зворотний патч для `Undo/Redo`.
 */
export function verwijderSectieMetBescherming(
  secties: readonly SiteSectie[],
  sectieId: string,
): VerwijderSectieResultaat {
  if (!Array.isArray(secties) || secties.length === 0) {
    return {
      ok: false,
      code: 'SECTIE_NIET_GEVONDEN',
      melding: { uk: 'На сторінці немає розділів.', nl: 'Pagina heeft geen secties.' },
    };
  }
  const index = secties.findIndex((s) => s.id === sectieId);
  if (index < 0) {
    return {
      ok: false,
      code: 'SECTIE_NIET_GEVONDEN',
      melding: { uk: 'Розділ не знайдено.', nl: 'Sectie niet gevonden.' },
    };
  }
  if (secties.length <= 1) {
    return {
      ok: false,
      code: 'MAG_LAATSTE_SECTIE_NIET_VERWIJDEREN',
      melding: {
        uk: 'Неможливо видалити або вирізати останній розділ сторінки.',
        nl: 'De laatste sectie van de pagina kan niet worden verwijderd of geknipt.',
      },
    };
  }

  const verwijderdeSectie = kloon(secties[index]);
  const patches: JsonPatchOperatie[] = [{ op: 'remove', path: `/${index}` }];
  const inversePatches: JsonPatchOperatie[] = [{ op: 'add', path: `/${index}`, value: kloon(verwijderdeSectie) }];
  const nextSecties = pasJsonPatchesToe(secties as SiteSectie[], patches);

  return {
    ok: true,
    secties: nextSecties,
    verwijderdeSectie,
    index,
    patches,
    inversePatches,
  };
}

/** Обчислює прямокутне мульти-виділення (`Marquee Drag`), підтримує інвертовані координати та `Shift`. */
export function berekenMarqueeSelectie(
  rect: { x: number; y: number; w: number; h: number },
  elementRects: readonly ElementRechthoek[],
  opties: {
    volledigBinnen?: boolean;
    negeerVergrendeld?: boolean;
    bestaandeSelectie?: readonly string[];
    shiftIngedrukt?: boolean;
  } = {},
): string[] {
  const rx1 = rect.w < 0 ? rect.x + rect.w : rect.x;
  const rx2 = rect.w < 0 ? rect.x : rect.x + rect.w;
  const ry1 = rect.h < 0 ? rect.y + rect.h : rect.y;
  const ry2 = rect.h < 0 ? rect.y : rect.y + rect.h;

  const geraakt: string[] = [];
  for (let i = 0; i < elementRects.length; i += 1) {
    const el = elementRects[i];
    if (opties.negeerVergrendeld && el.vergrendeld) continue;
    const ex1 = el.x;
    const ex2 = el.x + Math.max(0, el.w);
    const ey1 = el.y;
    const ey2 = el.y + Math.max(0, el.h);

    const match = opties.volledigBinnen
      ? ex1 >= rx1 && ex2 <= rx2 && ey1 >= ry1 && ey2 <= ry2
      : rx1 < ex2 && rx2 > ex1 && ry1 < ey2 && ry2 > ey1;
    if (match) geraakt.push(el.id);
  }

  if (!opties.shiftIngedrukt || !opties.bestaandeSelectie?.length) {
    return geraakt;
  }
  const uniek = new Set<string>(opties.bestaandeSelectie);
  for (let i = 0; i < geraakt.length; i += 1) {
    uniek.add(geraakt[i]);
  }
  return [...uniek];
}

/** Обробляє одиночний або множинний вибір (`Shift+Click`) без дублікатів. */
export function berekenShiftKlikSelectie(
  huidigeSelectie: readonly string[],
  gekliktId: string,
  shiftIngedrukt: boolean,
): string[] {
  if (!shiftIngedrukt) return [gekliktId];
  const bestaat = huidigeSelectie.includes(gekliktId);
  return bestaat
    ? huidigeSelectie.filter((id) => id !== gekliktId)
    : [...huidigeSelectie, gekliktId];
}

/** Групує вибрані елементи в єдиний контейнер зі збереженням порядку та відносних координат. */
export function groepeerElementen(
  secties: readonly SiteSectie[],
  elementIds: readonly string[],
  groepNaam = 'Група · Groep',
): { ok: boolean; secties: SiteSectie[]; groepId: string | null; code?: string } {
  const uniekIds = new Set(elementIds.filter(Boolean));
  if (uniekIds.size < 2) {
    return { ok: false, secties: kloon([...secties]), groepId: null, code: 'MINIMAAL_TWEE_ELEMENTEN' };
  }

  let gevondenSectieIdx = -1;
  for (let sIdx = 0; sIdx < secties.length; sIdx += 1) {
    const lijst = secties[sIdx].kinderen;
    const aantalInSectie = lijst.filter((el) => uniekIds.has(el.id)).length;
    if (aantalInSectie > 0) {
      if (aantalInSectie !== uniekIds.size) {
        return { ok: false, secties: kloon([...secties]), groepId: null, code: 'VERSCHILLENDE_SECTIES' };
      }
      gevondenSectieIdx = sIdx;
      break;
    }
  }

  if (gevondenSectieIdx < 0) {
    return { ok: false, secties: kloon([...secties]), groepId: null, code: 'ELEMENTEN_NIET_GEVONDEN' };
  }

  const bronSectie = secties[gevondenSectieIdx];
  const geselecteerd: SiteElement[] = [];
  let eersteIdx = -1;
  for (let i = 0; i < bronSectie.kinderen.length; i += 1) {
    const el = bronSectie.kinderen[i];
    if (uniekIds.has(el.id)) {
      if (eersteIdx < 0) eersteIdx = i;
      geselecteerd.push(el);
    }
  }

  const heeftCoords = geselecteerd.some((el) => el.stijl.x !== undefined || el.stijl.y !== undefined);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  if (heeftCoords) {
    for (let i = 0; i < geselecteerd.length; i += 1) {
      const el = geselecteerd[i];
      const x = el.stijl.x ?? 0;
      const y = el.stijl.y ?? 0;
      const w = el.stijl.w ?? 200;
      const h = el.stijl.minHoogte ?? 60;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x + w > maxX) maxX = x + w;
      if (y + h > maxY) maxY = y + h;
    }
  }

  const groepKinderen: SiteElement[] = geselecteerd.map((el) => {
    const kopie = kloon(el);
    if (heeftCoords) {
      kopie.stijl = {
        ...kopie.stijl,
        x: (kopie.stijl.x ?? 0) - minX,
        y: (kopie.stijl.y ?? 0) - minY,
      };
    }
    return kopie;
  });

  const groepId = maakId('grp');
  const groepElement: SiteElement = {
    id: groepId,
    soort: 'container',
    naam: groepNaam,
    stijl: {
      indeling: bronSectie.indeling === 'vrij' ? 'vrij' : 'rij',
      gapPx: 12,
      paddingPx: 8,
      ...(heeftCoords && Number.isFinite(minX)
        ? {
            x: minX,
            y: minY,
            w: Math.max(40, maxX - minX),
            minHoogte: Math.max(40, maxY - minY),
          }
        : {}),
    },
    kinderen: groepKinderen,
  };

  const nieuweKinderen: SiteElement[] = [];
  for (let i = 0; i < bronSectie.kinderen.length; i += 1) {
    if (i === eersteIdx) nieuweKinderen.push(groepElement);
    if (!uniekIds.has(bronSectie.kinderen[i].id)) {
      nieuweKinderen.push(kloon(bronSectie.kinderen[i]));
    }
  }

  const volgendeSecties = secties.map((s, idx) =>
    idx === gevondenSectieIdx ? { ...kloon(s), kinderen: nieuweKinderen } : kloon(s),
  );

  return { ok: true, secties: volgendeSecties, groepId };
}

/** Розгруповує контейнер-групу у батьківський список зі збереженням абсолютних координат. */
export function ontgroepeerElement(
  secties: readonly SiteSectie[],
  containerId: string,
): { ok: boolean; secties: SiteSectie[]; vrijgegevenIds: string[]; code?: string } {
  let gevonden = false;
  const vrijgegevenIds: string[] = [];

  const verwerkLijst = (lijst: readonly SiteElement[]): SiteElement[] => {
    const uit: SiteElement[] = [];
    for (let i = 0; i < lijst.length; i += 1) {
      const el = lijst[i];
      if (el.id === containerId && el.soort === 'container') {
        gevonden = true;
        const baseX = el.stijl.x;
        const baseY = el.stijl.y;
        const kinderen = el.kinderen ?? [];
        for (let j = 0; j < kinderen.length; j += 1) {
          const kind = kloon(kinderen[j]);
          if (baseX !== undefined && kind.stijl.x !== undefined) {
            kind.stijl.x += baseX;
          }
          if (baseY !== undefined && kind.stijl.y !== undefined) {
            kind.stijl.y += baseY;
          }
          vrijgegevenIds.push(kind.id);
          uit.push(kind);
        }
      } else if (el.kinderen?.length) {
        uit.push({ ...kloon(el), kinderen: verwerkLijst(el.kinderen) });
      } else {
        uit.push(kloon(el));
      }
    }
    return uit;
  };

  const nextSecties = secties.map((s) => ({ ...kloon(s), kinderen: verwerkLijst(s.kinderen) }));
  if (!gevonden) {
    return { ok: false, secties: kloon([...secties]), vrijgegevenIds: [], code: 'GEEN_CONTAINER' };
  }
  return { ok: true, secties: nextSecties, vrijgegevenIds };
}

/** Вирівнює елементи по одній із 6 осей (`links`, `midden_x`, `rechts`, `boven`, `midden_y`, `onder`). */
export function lijnElementenUit(
  rects: readonly ElementRechthoek[],
  as: UitlijnAs,
): ElementRechthoek[] {
  if (rects.length < 2) return rects.map((r) => ({ ...r }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (r.x < minX) minX = r.x;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y < minY) minY = r.y;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  }

  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  return rects.map((r) => {
    if (r.vergrendeld) return { ...r };
    switch (as) {
      case 'links':
        return { ...r, x: minX };
      case 'midden_x':
        return { ...r, x: midX - r.w / 2 };
      case 'rechts':
        return { ...r, x: maxX - r.w };
      case 'boven':
        return { ...r, y: minY };
      case 'midden_y':
        return { ...r, y: midY - r.h / 2 };
      case 'onder':
        return { ...r, y: maxY - r.h };
    }
  });
}

/** Рівномірно розподіляє 3+ елементів між крайніми елементами по горизонталі або вертикалі. */
export function verdeelElementen(
  rects: readonly ElementRechthoek[],
  richting: VerdeelRichting,
): ElementRechthoek[] {
  if (rects.length < 3) return rects.map((r) => ({ ...r }));

  const geindexeerd = rects.map((r, idx) => ({ r: { ...r }, idx }));
  geindexeerd.sort((a, b) =>
    richting === 'horizontaal'
      ? (a.r.x - b.r.x) || (a.idx - b.idx)
      : (a.r.y - b.r.y) || (a.idx - b.idx),
  );

  const eerste = geindexeerd[0].r;
  const laatste = geindexeerd[geindexeerd.length - 1].r;
  const minStart = richting === 'horizontaal' ? eerste.x : eerste.y;
  const maxEnd = richting === 'horizontaal' ? laatste.x + laatste.w : laatste.y + laatste.h;

  let somMaat = 0;
  for (let i = 0; i < geindexeerd.length; i += 1) {
    somMaat += richting === 'horizontaal' ? geindexeerd[i].r.w : geindexeerd[i].r.h;
  }

  const tussenruimte = (maxEnd - minStart - somMaat) / (geindexeerd.length - 1);
  let cursor = minStart;
  const resultaat = new Array<ElementRechthoek>(rects.length);

  for (let i = 0; i < geindexeerd.length; i += 1) {
    const item = geindexeerd[i];
    const afgerond = Math.round(cursor * 100) / 100;
    if (richting === 'horizontaal') {
      resultaat[item.idx] = { ...item.r, x: afgerond };
      cursor += item.r.w + tussenruimte;
    } else {
      resultaat[item.idx] = { ...item.r, y: afgerond };
      cursor += item.r.h + tussenruimte;
    }
  }

  return resultaat;
}

/** Знімає візуальні стилі елемента в буфер обміну (`Alt+Shift+C`) без тексту, вмісту й координат. */
export function kopieerElementStijlSnapshot(element: SiteElement): ElementStijlSnapshot {
  const {
    x: _x,
    y: _y,
    w: _w,
    h: _h,
    z: _z,
    rooster: _rooster,
    verborgenOp: _verborgenOp,
    perApparaat: _perApparaat,
    ...visueleBasis
  } = element.stijl;

  return {
    schema: 1,
    bronSoort: element.soort,
    gekopieerdOp: Date.now(),
    stijl: kloon(visueleBasis),
  };
}

/** Вставляє знімок стилю на цільовий елемент, гарантуючи збереження його ID, тексту та позиції. */
export function plakElementStijlSnapshot(
  doel: SiteElement,
  snapshot: ElementStijlSnapshot,
): SiteElement {
  const {
    x: _x,
    y: _y,
    w: _w,
    h: _h,
    z: _z,
    rooster: _rooster,
    verborgenOp: _verborgenOp,
    perApparaat: _perApparaat,
    ...visuelePatch
  } = snapshot.stijl;

  return {
    ...doel,
    stijl: {
      ...kloon(visuelePatch),
      ...(doel.stijl.x !== undefined ? { x: doel.stijl.x } : {}),
      ...(doel.stijl.y !== undefined ? { y: doel.stijl.y } : {}),
      ...(doel.stijl.w !== undefined ? { w: doel.stijl.w } : {}),
      ...(doel.stijl.h !== undefined ? { h: doel.stijl.h } : {}),
      ...(doel.stijl.z !== undefined ? { z: doel.stijl.z } : {}),
      ...(doel.stijl.rooster !== undefined ? { rooster: kloon(doel.stijl.rooster) } : {}),
      ...(doel.stijl.verborgenOp !== undefined ? { verborgenOp: [...doel.stijl.verborgenOp] } : {}),
      ...(doel.stijl.perApparaat !== undefined ? { perApparaat: kloon(doel.stijl.perApparaat) } : {}),
    },
  };
}
