// SITEBOUWER-009 — атомарний стек Undo/Redo до 200 кроків із підтримкою пакетних змін і дебаунс-злиття.
// Чистий модуль (без Node-модулів, без DOM).

export interface UndoStap<T> {
  id: string;
  label: string;
  bron: 'handmatig' | 'ai' | 'systeem';
  voor: T;
  na: T;
  tijdstip: string;
  samenvoegSleutel?: string;
}

export interface UndoStapel<T> {
  verleden: UndoStap<T>[];
  toekomst: UndoStap<T>[];
  maxStappen: number;
}

export const STANDAARD_MAX_UNDO_STAPPEN = 200;

function maakStapId(): string {
  const tijd = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `undo-${tijd}-${rand}`;
}

export function maakUndoStapel<T>(maxStappen = STANDAARD_MAX_UNDO_STAPPEN): UndoStapel<T> {
  return {
    verleden: [],
    toekomst: [],
    maxStappen: Math.max(1, Math.min(1000, Math.round(maxStappen) || STANDAARD_MAX_UNDO_STAPPEN)),
  };
}

export function duwUndoStap<T>(
  stapel: UndoStapel<T>,
  stap: Omit<UndoStap<T>, 'id' | 'tijdstip'>,
): UndoStapel<T> {
  const nieuw: UndoStap<T> = {
    ...stap,
    id: maakStapId(),
    tijdstip: new Date().toISOString(),
  };
  const limiet = Math.max(1, stapel.maxStappen || STANDAARD_MAX_UNDO_STAPPEN);
  const volgende = [...stapel.verleden, nieuw];
  const afgekapt = volgende.length > limiet ? volgende.slice(volgende.length - limiet) : volgende;
  return {
    verleden: afgekapt,
    toekomst: [],
    maxStappen: limiet,
  };
}

export function duwUndoStapMetSamenvoeging<T>(
  stapel: UndoStapel<T>,
  stap: Omit<UndoStap<T>, 'id' | 'tijdstip'>,
  vensterMs = 600,
): UndoStapel<T> {
  const n = stapel.verleden.length;
  if (n > 0 && stap.samenvoegSleutel) {
    const laatste = stapel.verleden[n - 1];
    if (laatste.samenvoegSleutel === stap.samenvoegSleutel && laatste.bron === stap.bron) {
      const dt = Date.now() - Date.parse(laatste.tijdstip);
      if (Number.isFinite(dt) && dt >= 0 && dt <= vensterMs) {
        const samengevoegd: UndoStap<T> = {
          ...laatste,
          label: stap.label,
          na: stap.na,
          tijdstip: new Date().toISOString(),
        };
        const kopie = stapel.verleden.slice(0, n - 1);
        kopie.push(samengevoegd);
        return {
          verleden: kopie,
          toekomst: [],
          maxStappen: stapel.maxStappen,
        };
      }
    }
  }
  return duwUndoStap(stapel, stap);
}

export function doeOngedaan<T>(stapel: UndoStapel<T>): { stapel: UndoStapel<T>; hersteld: T | null } {
  const n = stapel.verleden.length;
  if (n === 0) return { stapel, hersteld: null };
  const laatste = stapel.verleden[n - 1];
  const verleden = stapel.verleden.slice(0, n - 1);
  const toekomst = [laatste, ...stapel.toekomst].slice(0, stapel.maxStappen);
  return {
    stapel: { verleden, toekomst, maxStappen: stapel.maxStappen },
    hersteld: laatste.voor,
  };
}

export function doeOpnieuw<T>(stapel: UndoStapel<T>): { stapel: UndoStapel<T>; hersteld: T | null } {
  if (stapel.toekomst.length === 0) return { stapel, hersteld: null };
  const eerste = stapel.toekomst[0];
  const toekomst = stapel.toekomst.slice(1);
  const verleden = [...stapel.verleden, eerste];
  const afgekapt = verleden.length > stapel.maxStappen ? verleden.slice(verleden.length - stapel.maxStappen) : verleden;
  return {
    stapel: { verleden: afgekapt, toekomst, maxStappen: stapel.maxStappen },
    hersteld: eerste.na,
  };
}

export function kanOngedaanMaken<T>(stapel: UndoStapel<T>): boolean {
  return stapel.verleden.length > 0;
}

export function kanOpnieuwDoen<T>(stapel: UndoStapel<T>): boolean {
  return stapel.toekomst.length > 0;
}
