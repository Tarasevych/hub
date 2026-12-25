// SNELHEID-001 — єдина чиста модель наскрізного робочого стану користувача (werkstaat) між 11 піддоменами та пристроями.
// Зберігається в обліковому записі (app.records → owner_ui_preferences_v1.werkstaat) окремо для просторів
// `gebruiker` та `technisch` (технічний простір доступний винятково за активної техсесії вкладки через ownerMenuRuimte).
// Злиття відбувається поключово за міткою часу `op`, тому швидкі зміни на різних піддоменах або пристроях не затирають одна одну.

import type { MenuRuimte } from './menu-model';

export const WERKSTAAT_VLAG = 'werkstaat-continuiteit-v1';

export const MAX_WERKSTAAT_SCHAKELAARS = 120;
export const MAX_WERKSTAAT_CONCEPTEN = 25;
export const MAX_WERKSTAAT_SLEUTEL_LENGTE = 80;
export const MAX_WERKSTAAT_TEKST_LENGTE = 240;
export const MAX_WERKSTAAT_CONCEPT_ENVELOP_LENGTE = 16_384;
export const MAX_WERKSTAAT_JSON_BYTES = 64_000;

const GELDIGE_DIENSTEN = new Set([
  'hub', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'mcp', 'identity', 'api', 'admin',
]);

const SLEUTEL_RE = /^[a-z0-9][a-z0-9:._/-]{0,79}$/i;
const PAD_RE = /^\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]{0,240}$/;
const DEK_ENVELOP_RE = /^dek1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+$/;

export type WerkstaatWaarde = boolean | number | string;

export type WerkstaatSchakelaar = {
  w: WerkstaatWaarde;
  op: number;
};

export type WerkstaatSubmenu = {
  open: boolean;
  op: number;
};

export type WerkstaatLaatstePlek = {
  dienst: string;
  pad: string;
  scrollY: number;
  anker?: string;
  op: number;
};

/**
 * Зашифрована або видалена (cipher === '') чернетка поля.
 * На сервері зберігається лише зашифрована обгортка ('dek1.<iv>.<ct>.<tag>') або маркер очищення (''), ніколи не відкритий текст.
 */
export type WerkstaatConceptItem = {
  cipher: string;
  op: number;
};

export type WerkstaatDeel = {
  versie: 1;
  op: number;
  submenus: Record<string, WerkstaatSubmenu>;
  schakelaars: Record<string, WerkstaatSchakelaar>;
  laatstePlek: WerkstaatLaatstePlek | null;
  concepten: Record<string, WerkstaatConceptItem>;
};

export type WerkstaatRuimtes = {
  versie: 1;
  gebruiker: WerkstaatDeel;
  technisch: WerkstaatDeel;
};

export const standaardWerkstaatDeel = (): WerkstaatDeel => ({
  versie: 1,
  op: 0,
  submenus: {},
  schakelaars: {},
  laatstePlek: null,
  concepten: {},
});

export const leegWerkstaatDeel = standaardWerkstaatDeel;

export const standaardWerkstaatRuimtes = (): WerkstaatRuimtes => ({
  versie: 1,
  gebruiker: standaardWerkstaatDeel(),
  technisch: standaardWerkstaatDeel(),
});

export function isGeldigeDekEnvelop(v: unknown): boolean {
  if (typeof v !== 'string' || v.length > MAX_WERKSTAAT_CONCEPT_ENVELOP_LENGTE) return false;
  return v === '' || DEK_ENVELOP_RE.test(v);
}

const veiligTijd = (v: unknown, maxNu = Date.now() + 300_000): number => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, maxNu) : 0;
};

const normWaarde = (v: unknown): WerkstaatWaarde | undefined => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v * 1000) / 1000;
  if (typeof v === 'string') return v.slice(0, MAX_WERKSTAAT_TEKST_LENGTE);
  return undefined;
};

export function normaliseerLaatstePlek(raw: unknown, maxNu = Date.now() + 300_000): WerkstaatLaatstePlek | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const dienst = String(r.dienst || '').trim().toLowerCase();
  if (!GELDIGE_DIENSTEN.has(dienst)) return null;
  const padRaw = String(r.pad || '/').trim();
  const pad = PAD_RE.test(padRaw) ? padRaw : '/';
  const scrollRaw = Number(r.scrollY);
  const scrollY = Number.isFinite(scrollRaw) && scrollRaw >= 0 ? Math.min(200_000, Math.round(scrollRaw)) : 0;
  const op = veiligTijd(r.op, maxNu);
  if (op <= 0) return null;
  const ankerRaw = typeof r.anker === 'string' ? r.anker.trim().slice(0, 80) : '';
  return {
    dienst,
    pad,
    scrollY,
    ...(ankerRaw && /^#?[A-Za-z0-9_-]{1,79}$/.test(ankerRaw) ? { anker: ankerRaw } : {}),
    op,
  };
}

export function normaliseerWerkstaatDeel(raw: unknown, nu = Date.now()): WerkstaatDeel {
  const maxNu = nu + 300_000;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return standaardWerkstaatDeel();
  const r = raw as Record<string, unknown>;
  let hoogsteOp = veiligTijd(r.op ?? r.revisie, maxNu);

  const submenus: Record<string, WerkstaatSubmenu> = {};
  if (r.submenus && typeof r.submenus === 'object' && !Array.isArray(r.submenus)) {
    for (const [id, item] of Object.entries(r.submenus as Record<string, unknown>)) {
      if (!GELDIGE_DIENSTEN.has(id)) continue;
      if (typeof item === 'boolean') {
        const op = hoogsteOp || nu;
        submenus[id] = { open: item, op };
        if (op > hoogsteOp) hoogsteOp = op;
      } else if (item && typeof item === 'object' && !Array.isArray(item)) {
        const obj = item as Record<string, unknown>;
        if (typeof obj.open !== 'boolean') continue;
        const op = veiligTijd(obj.op, maxNu) || hoogsteOp || 1;
        submenus[id] = { open: obj.open, op };
        if (op > hoogsteOp) hoogsteOp = op;
      }
    }
  }

  const schakelaarParen: Array<[string, WerkstaatSchakelaar]> = [];
  if (r.schakelaars && typeof r.schakelaars === 'object' && !Array.isArray(r.schakelaars)) {
    for (const [sleutel, item] of Object.entries(r.schakelaars as Record<string, unknown>)) {
      if (sleutel.length > MAX_WERKSTAAT_SLEUTEL_LENGTE || !SLEUTEL_RE.test(sleutel)) continue;
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const obj = item as Record<string, unknown>;
        const w = normWaarde(obj.w);
        if (w === undefined) continue;
        const op = veiligTijd(obj.op, maxNu) || hoogsteOp || 1;
        schakelaarParen.push([sleutel, { w, op }]);
        if (op > hoogsteOp) hoogsteOp = op;
      } else {
        const w = normWaarde(item);
        if (w === undefined) continue;
        const op = hoogsteOp || 1;
        schakelaarParen.push([sleutel, { w, op }]);
      }
    }
  }
  schakelaarParen.sort((a, b) => b[1].op - a[1].op);
  const schakelaars = Object.fromEntries(schakelaarParen.slice(0, MAX_WERKSTAAT_SCHAKELAARS));

  const conceptParen: Array<[string, WerkstaatConceptItem]> = [];
  if (r.concepten && typeof r.concepten === 'object' && !Array.isArray(r.concepten)) {
    for (const [naam, item] of Object.entries(r.concepten as Record<string, unknown>)) {
      if (!/^[a-z0-9][a-z0-9:._/-]{1,79}$/i.test(naam)) continue;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const ruwCipher = typeof obj.cipher === 'string' ? obj.cipher : typeof obj.v === 'string' ? obj.v : undefined;
      if (ruwCipher === undefined || !isGeldigeDekEnvelop(ruwCipher)) continue;
      const op = veiligTijd(obj.op, maxNu) || hoogsteOp || 1;
      conceptParen.push([naam, { cipher: ruwCipher, op }]);
      if (op > hoogsteOp) hoogsteOp = op;
    }
  }
  conceptParen.sort((a, b) => b[1].op - a[1].op);
  const concepten = Object.fromEntries(conceptParen.slice(0, MAX_WERKSTAAT_CONCEPTEN));

  const laatstePlek = normaliseerLaatstePlek(r.laatstePlek, maxNu);
  if (laatstePlek && laatstePlek.op > hoogsteOp) hoogsteOp = laatstePlek.op;

  return {
    versie: 1,
    op: hoogsteOp,
    submenus,
    schakelaars,
    laatstePlek,
    concepten,
  };
}

export function normaliseerWerkstaatRuimtes(raw: unknown, nu = Date.now()): WerkstaatRuimtes {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return standaardWerkstaatRuimtes();
  const r = raw as Record<string, unknown>;
  if ('gebruiker' in r || 'technisch' in r) {
    return {
      versie: 1,
      gebruiker: normaliseerWerkstaatDeel(r.gebruiker, nu),
      technisch: normaliseerWerkstaatDeel(r.technisch, nu),
    };
  }
  return {
    versie: 1,
    gebruiker: normaliseerWerkstaatDeel(r, nu),
    technisch: standaardWerkstaatDeel(),
  };
}

/**
 * Безвтратне дельта-злиття двох знімків робочого стану однієї вебзони (`gebruiker` або `technisch`).
 * Кожен ключ (`submenus`, `schakelaars`, `concepten`, `laatstePlek`) перемагає за новішою міткою часу `op`.
 */
export function samenvoegenWerkstaatDeel(bestaandRaw: unknown, inkomendRaw: unknown, nu = Date.now()): WerkstaatDeel {
  const a = normaliseerWerkstaatDeel(bestaandRaw, nu);
  const b = normaliseerWerkstaatDeel(inkomendRaw, nu);

  const submenus: Record<string, WerkstaatSubmenu> = { ...a.submenus };
  for (const [id, sb] of Object.entries(b.submenus)) {
    const sa = submenus[id];
    if (!sa || sb.op >= sa.op) submenus[id] = sb;
  }

  const alleSchakelaars = new Map<string, WerkstaatSchakelaar>(Object.entries(a.schakelaars));
  for (const [sl, sb] of Object.entries(b.schakelaars)) {
    const sa = alleSchakelaars.get(sl);
    if (!sa || sb.op >= sa.op) alleSchakelaars.set(sl, sb);
  }
  const schakelaars = Object.fromEntries(
    [...alleSchakelaars.entries()].sort((x, y) => y[1].op - x[1].op).slice(0, MAX_WERKSTAAT_SCHAKELAARS),
  );

  const alleConcepten = new Map<string, WerkstaatConceptItem>(Object.entries(a.concepten));
  for (const [naam, cb] of Object.entries(b.concepten)) {
    const ca = alleConcepten.get(naam);
    if (!ca || cb.op >= ca.op) alleConcepten.set(naam, cb);
  }
  const concepten = Object.fromEntries(
    [...alleConcepten.entries()].sort((x, y) => y[1].op - x[1].op).slice(0, MAX_WERKSTAAT_CONCEPTEN),
  );

  const laatstePlek = !a.laatstePlek
    ? b.laatstePlek
    : !b.laatstePlek
      ? a.laatstePlek
      : b.laatstePlek.op >= a.laatstePlek.op
        ? b.laatstePlek
        : a.laatstePlek;

  const op = Math.max(
    a.op,
    b.op,
    laatstePlek?.op || 0,
    ...Object.values(submenus).map((x) => x.op),
    ...Object.values(schakelaars).map((x) => x.op),
    ...Object.values(concepten).map((x) => x.op),
  );

  return {
    versie: 1,
    op,
    submenus,
    schakelaars,
    laatstePlek,
    concepten,
  };
}

export function werkstaatVanRuimte(ruimtesRaw: unknown, ruimte: MenuRuimte, nu = Date.now()): WerkstaatDeel {
  const norm = normaliseerWerkstaatRuimtes(ruimtesRaw, nu);
  return ruimte === 'technisch' ? norm.technisch : norm.gebruiker;
}

export function metWerkstaatRuimte(
  ruimtesRaw: unknown,
  ruimte: MenuRuimte,
  deelRaw: unknown,
  nu = Date.now(),
): WerkstaatRuimtes {
  const huidig = normaliseerWerkstaatRuimtes(ruimtesRaw, nu);
  const deel = normaliseerWerkstaatDeel(deelRaw, nu);
  return ruimte === 'technisch'
    ? { ...huidig, technisch: deel }
    : { ...huidig, gebruiker: deel };
}
