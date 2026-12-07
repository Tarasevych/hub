/**
 * Канонічні URI ресурсів Mijn Ruimte (`mr://<ruimte>/<dienst>/<soort>/<id>`).
 * Чистий браузерно-безпечний модуль без імпортів Node.js.
 *
 * Canonieke bron-URI's van Mijn Ruimte (`mr://<ruimte>/<dienst>/<soort>/<id>`).
 * Zuivere browser-veilige module zonder Node.js-imports.
 */

import { DEELBARE_DIENSTEN } from './ruimte-scheiding';

export type EcosysteemRuimte = 'prive' | 'technisch';

export const ECOSYSTEEM_RELATIES = [
  'hoort_bij',
  'gemaakt_uit',
  'verwijst_naar',
  'opvolger_van',
  'afhankelijk_van',
  'gekoppeld_met',
  'vervolg_op',
  'bevat',
  'synchroon_met',
  'ingepland_op',
] as const;

export type EcosysteemRelatie = typeof ECOSYSTEEM_RELATIES[number];

const RELATIE_SET = new Set<string>(ECOSYSTEEM_RELATIES);
const GELDIGE_DIENSTEN = new Set<string>(DEELBARE_DIENSTEN);

export const RELATIE_NAAM: Readonly<Record<EcosysteemRelatie, { uk: string; nl: string }>> = Object.freeze({
  hoort_bij: { uk: 'Належить до', nl: 'Hoort bij' },
  gemaakt_uit: { uk: 'Створено з', nl: 'Gemaakt uit' },
  verwijst_naar: { uk: 'Посилається на', nl: 'Verwijst naar' },
  opvolger_van: { uk: 'Продовження', nl: 'Opvolger van' },
  afhankelijk_van: { uk: 'Залежить від', nl: 'Afhankelijk van' },
  gekoppeld_met: { uk: 'Пов’язано з', nl: 'Gekoppeld met' },
  vervolg_op: { uk: 'Продовження', nl: 'Vervolg op' },
  bevat: { uk: 'Містить', nl: 'Bevat' },
  synchroon_met: { uk: 'Синхронізовано з', nl: 'Synchroon met' },
  ingepland_op: { uk: 'Заплановано на', nl: 'Ingepland op' },
});

export interface EcosysteemUriDelen {
  ruimte: EcosysteemRuimte;
  dienst: string;
  soort: string;
  id: string;
}

export const MR_URI_RE =
  /^mr:\/\/(prive|technisch)\/([a-z0-9_-]{1,32})\/([a-z0-9_-]{1,40})\/([A-Za-z0-9._:@+=~-]{1,240})$/;

const SEGMENT_RE = /^[a-z0-9_-]{1,32}$/;
const SOORT_RE = /^[a-z0-9_-]{1,40}$/;
const ID_RE = /^[A-Za-z0-9._:@+=~-]{1,240}$/;
const ONVEILIG_PATROON_RE = /(?:\.\.|%2f|%2e|%5c|\\|\?|#|\s|[\u0000-\u001f\u007f])/i;
const EMAIL_PII_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const GEHEIM_TOKEN_RE =
  /(?:ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]+|-----BEGIN\s+[A-Z ]+-----|xox[bp]-[A-Za-z0-9-]{10,}|glpat-[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ|A(?:K|S)IA[0-9A-Z]{12,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,})/;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Hex(tekst: string): string {
  const bytes = new TextEncoder().encode(tekst);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t += 1) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
      const s1 = rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let t = 0; t < 64; t += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

function heeftGevoeligeOfOnveiligeWaarde(tekst: string): boolean {
  if (ONVEILIG_PATROON_RE.test(tekst)) return true;
  if (EMAIL_PII_RE.test(tekst)) return true;
  if (GEHEIM_TOKEN_RE.test(tekst)) return true;
  return false;
}

export function isGeldigeRelatie(waarde: unknown): waarde is EcosysteemRelatie {
  return typeof waarde === 'string' && RELATIE_SET.has(waarde);
}

/**
 * Перевіряє й розбирає `mr://<ruimte>/<dienst>/<soort>/<id>`.
 * Повертає null при будь-якій невідповідності, обході шляху, PII чи секретах.
 */
export function parseMrUri(uri: unknown): EcosysteemUriDelen | null {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed || trimmed !== uri || trimmed.length > 320) return null;
  if (heeftGevoeligeOfOnveiligeWaarde(trimmed)) return null;
  const m = MR_URI_RE.exec(trimmed);
  if (!m) return null;
  const [, ruimte, dienst, soort, id] = m;
  if (ruimte !== 'prive' && ruimte !== 'technisch') return null;
  if (!GELDIGE_DIENSTEN.has(dienst)) return null;
  if (id === '.' || id === '..' || id.includes('..')) return null;
  return { ruimte, dienst, soort, id };
}

/**
 * Збирає канонічний URI `mr://<ruimte>/<dienst>/<soort>/<id>` або кидає помилку при недійсних сегментах.
 */
export function bouwMrUri(delen: EcosysteemUriDelen): string {
  const { ruimte, dienst, soort, id } = delen;
  if (ruimte !== 'prive' && ruimte !== 'technisch') {
    throw new Error(`Недійсний простір для mr:// URI: ${String(ruimte)}`);
  }
  const d = typeof dienst === 'string' ? dienst.trim().toLowerCase() : '';
  const s = typeof soort === 'string' ? soort.trim().toLowerCase() : '';
  const ident = typeof id === 'string' ? id.trim() : '';
  if (!SEGMENT_RE.test(d) || !GELDIGE_DIENSTEN.has(d) || heeftGevoeligeOfOnveiligeWaarde(d)) {
    throw new Error(`Недійсна служба для mr:// URI: ${String(dienst)}`);
  }
  if (!SOORT_RE.test(s) || heeftGevoeligeOfOnveiligeWaarde(s)) {
    throw new Error(`Недійсний вид ресурсу для mr:// URI: ${String(soort)}`);
  }
  if (!ID_RE.test(ident) || ident === '.' || ident === '..' || ident.includes('..') || heeftGevoeligeOfOnveiligeWaarde(ident)) {
    throw new Error('Недійсний ідентифікатор ресурсу для mr:// URI');
  }
  return `mr://${ruimte}/${d}/${s}/${ident}`;
}

export function isMrUri(waarde: unknown): waarde is string {
  return parseMrUri(waarde) !== null;
}

/**
 * Повертає детермінований URI-безпечний ідентифікатор без витоку PII/секретів (чистий JS без Node-імпортів).
 */
export function veiligeMrUriId(ruw: string): string {
  const schoon = String(ruw ?? '').trim();
  if (
    schoon &&
    ID_RE.test(schoon) &&
    schoon !== '.' &&
    schoon !== '..' &&
    !schoon.includes('..') &&
    !heeftGevoeligeOfOnveiligeWaarde(schoon)
  ) {
    return schoon;
  }
  return `m_${sha256Hex(schoon || 'leeg').slice(0, 32)}`;
}

/**
 * Спільний канонічний ідентифікатор листа/вкладення для `mr://.../mail/bericht|bijlage/<id>` (UI ↔ сервер).
 */
export function veiligeMailUriId(accountId: string, messageId: string, bijlageId?: string): string {
  const acc = String(accountId ?? '').trim();
  const msg = String(messageId ?? '').trim();
  const bij = String(bijlageId ?? '').trim();
  if (!acc && !msg && !bij) return veiligeMrUriId('');
  return veiligeMrUriId(bij ? `${acc}:${msg}:${bij}` : `${acc}:${msg}`);
}

const DIENST_NAAR_PAD = new Map<string, string>([
  ['mail', '/mail'],
  ['cloud', '/cloud'],
  ['agenda', '/agenda'],
  ['contacten', '/contacten'],
  ['ai', '/ai'],
  ['bord', '/bord'],
  ['github', '/github'],
  ['notities', '/notities'],
  ['crm', '/klanten'],
  ['huis', '/huis'],
  ['social', '/social'],
  ['afstemming', '/afstemming'],
  ['geheugen', '/taken'],
]);

/**
 * Перетворює перевірений `mr://` URI на безпечний внутрішній маршрут застосунку.
 */
export function mrUriNaarRoute(uri: string): string | null {
  const delen = parseMrUri(uri);
  if (!delen) return null;
  const basisPad = DIENST_NAAR_PAD.get(delen.dienst);
  if (!basisPad) return null;
  const params = new URLSearchParams();
  params.set('ruimte', delen.ruimte);
  params.set('soort', delen.soort);
  params.set('bron', delen.id);
  return `${basisPad}?${params.toString()}`;
}
