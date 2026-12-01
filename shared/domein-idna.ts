// DOMEIN-001, Віха 2, частина 2.1 — чисте ядро IDNA 2008 для власних латинських і кириличних доменів.
// DOMEIN-001, mijlpaal 2, deel 2.1 — zuivere IDNA 2008-kern voor eigen Latijnse en cyrillische domeinen.
//
// Що робить · Wat het doet:
//   • нормалізація Unicode NFC, малі літери, ідеографічні крапки → «.», без кінцевої крапки;
//     normalisatie naar Unicode NFC, kleine letters, ideografische punten → «.», zonder slotpunt;
//   • двостороннє перетворення U-мітка ↔ A-мітка (Punycode, RFC 3492; «укр» ↔ «xn--j1amh»);
//     omzetting in twee richtingen U-label ↔ A-label (Punycode, RFC 3492; «укр» ↔ «xn--j1amh»);
//   • відмова для змішаних абеток в одній мітці (DOMEIN_GEMENGD_SCHRIFT) з позиціями підозрілих знаків;
//     weigering bij gemengd schrift binnen één label (DOMEIN_GEMENGD_SCHRIFT) met posities van verdachte tekens;
//   • нормалізація поштової адреси EAI (ім'я@мійдомен.укр) з ознакою потреби SMTPUTF8.
//     normalisatie van een EAI-e-mailadres (naam@mijndomein.укр) met de vlag of SMTPUTF8 nodig is.
//
// Без жодного імпорту node:* (сторож scripts/klant-servergrens-controle.mjs): модуль читають і клієнт, і сервер.
// Zonder enige node:*-import (bewaker scripts/klant-servergrens-controle.mjs): client en server lezen dezelfde module.
//
// Межі цієї частини (чесно) · Grenzen van dit deel (eerlijk):
//   • повні таблиці UTS #46 (зіставлення та заборонені кодові точки) не вбудовано; дозволено лише літери, знаки, цифри
//     й дефіс, а все інше відхиляється. Це суворіше за UTS #46, а не м'якше.
//     de volledige UTS #46-tabellen zijn niet ingebouwd; alleen letters, tekens, cijfers en koppelteken mogen, de rest wordt
//     geweigerd. Dat is strenger dan UTS #46, niet soepeler.

/** Той самий шаблон, що й обмеження CHECK у migrations/0344 (domein_ascii, host_ascii). · Zelfde patroon als de CHECK in 0344. */
export const DOMEIN_ASCII_PATROON = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$/;

/** Системний домен, якого користувач ніколи не може прив'язати. · Systeemdomein dat een gebruiker nooit mag koppelen. */
export const SYSTEEM_DOMEIN = 'tarasevych.com';

export type DomeinFoutCode =
  | 'DOMEIN_LEEG'
  | 'DOMEIN_TE_LANG'
  | 'DOMEIN_TE_WEINIG_LABELS'
  | 'DOMEIN_LABEL_LEEG'
  | 'DOMEIN_LABEL_TE_LANG'
  | 'DOMEIN_LABEL_ONGELDIG'
  | 'DOMEIN_PUNYCODE_ONGELDIG'
  | 'DOMEIN_GEMENGD_SCHRIFT'
  | 'DOMEIN_TLD_ONGELDIG'
  | 'DOMEIN_IP_ADRES'
  | 'DOMEIN_SYSTEEM';

export type DomeinLabel = { ascii: string; unicode: string; schrift: 'latijn' | 'cyrillisch' | 'grieks' | 'ander' | 'geen' };

export type DomeinUitslag =
  | { ok: true; ascii: string; unicode: string; labels: DomeinLabel[] }
  | { ok: false; code: DomeinFoutCode; label?: string; verdachteTekens?: number[] };

// ------------------------------------------------------------------------------------------------ Punycode (RFC 3492)
const BASIS = 36, T_MIN = 1, T_MAX = 26, SKEW = 38, DAMP = 700, BEGIN_BIAS = 72, BEGIN_N = 128;

function aanpassen(delta: number, aantal: number, eerste: boolean): number {
  delta = eerste ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / aantal);
  let k = 0;
  for (; delta > ((BASIS - T_MIN) * T_MAX) >> 1; k += BASIS) delta = Math.floor(delta / (BASIS - T_MIN));
  return Math.floor(k + ((BASIS - T_MIN + 1) * delta) / (delta + SKEW));
}
const cijferNaarTeken = (d: number) => String.fromCharCode(d < 26 ? d + 97 : d + 22);
function tekenNaarCijfer(c: number): number {
  if (c >= 48 && c <= 57) return c - 22;
  if (c >= 97 && c <= 122) return c - 97;
  if (c >= 65 && c <= 90) return c - 65;
  return BASIS;
}

/** Unicode-рядок → Punycode без префікса «xn--». · Unicode-tekst → Punycode zonder «xn--». */
export function naarPunycode(invoer: string): string {
  const punten = Array.from(invoer, (c) => c.codePointAt(0) as number);
  let uit = punten.filter((p) => p < 0x80).map((p) => String.fromCharCode(p)).join('');
  const basisLengte = uit.length;
  let verwerkt = basisLengte;
  if (basisLengte > 0) uit += '-';
  let n = BEGIN_N, delta = 0, bias = BEGIN_BIAS;
  while (verwerkt < punten.length) {
    let m = Number.MAX_SAFE_INTEGER;
    for (const p of punten) if (p >= n && p < m) m = p;
    delta += (m - n) * (verwerkt + 1);
    n = m;
    for (const p of punten) {
      if (p < n) delta++;
      if (p === n) {
        let q = delta;
        for (let k = BASIS; ; k += BASIS) {
          const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
          if (q < t) break;
          uit += cijferNaarTeken(t + ((q - t) % (BASIS - t)));
          q = Math.floor((q - t) / (BASIS - t));
        }
        uit += cijferNaarTeken(q);
        bias = aanpassen(delta, verwerkt + 1, verwerkt === basisLengte);
        delta = 0;
        verwerkt++;
      }
    }
    delta++; n++;
  }
  return uit;
}

/** Punycode без префікса → Unicode; null, якщо рядок пошкоджений. · Punycode zonder prefix → Unicode; null bij beschadiging. */
export function vanPunycodeStrikt(invoer: string): string | null {
  const uit: number[] = [];
  const grens = invoer.lastIndexOf('-');
  if (grens > 0) {
    for (const c of invoer.slice(0, grens)) {
      const p = c.charCodeAt(0);
      if (p >= 0x80) return null;
      uit.push(p);
    }
  }
  let n = BEGIN_N, i = 0, bias = BEGIN_BIAS;
  for (let pos = grens > 0 ? grens + 1 : 0; pos < invoer.length;) {
    const oud = i;
    for (let w = 1, k = BASIS; ; k += BASIS) {
      if (pos >= invoer.length) return null;
      const d = tekenNaarCijfer(invoer.charCodeAt(pos++));
      if (d >= BASIS) return null;
      i += d * w;
      const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (d < t) break;
      w *= BASIS - t;
      if (w > 0x7fffffff) return null;
    }
    bias = aanpassen(i - oud, uit.length + 1, oud === 0);
    n += Math.floor(i / (uit.length + 1));
    i %= uit.length + 1;
    if (n > 0x10ffff) return null;
    uit.splice(i++, 0, n);
  }
  try { return String.fromCodePoint(...uit); } catch { return null; }
}

// ------------------------------------------------------------------------------------------------ абетки · schriften
const LATIJN = /\p{Script=Latin}/u, CYRILLISCH = /\p{Script=Cyrillic}/u, GRIEKS = /\p{Script=Greek}/u;

function schriftVan(c: string): 'latijn' | 'cyrillisch' | 'grieks' | 'ander' | null {
  if (LATIJN.test(c)) return 'latijn';
  if (CYRILLISCH.test(c)) return 'cyrillisch';
  if (GRIEKS.test(c)) return 'grieks';
  return /\p{L}/u.test(c) ? 'ander' : null;
}

/**
 * Перевірка однорідності абетки в одній мітці. Повертає позиції знаків меншої абетки (для підсвічування) або порожній масив.
 * Controle op één schrift per label. Geeft de posities van tekens uit het minderheidsschrift terug (voor markering) of [].
 */
export function gemengdeTekens(label: string): number[] {
  const tekens = Array.from(label);
  const telling = new Map<string, number[]>();
  tekens.forEach((c, i) => { const s = schriftVan(c); if (s && s !== 'ander') telling.set(s, [...(telling.get(s) ?? []), i]); });
  if (telling.size < 2) return [];
  const gesorteerd = [...telling.values()].sort((a, b) => b.length - a.length);
  return gesorteerd.slice(1).flat().sort((a, b) => a - b);
}

function labelSchrift(label: string): DomeinLabel['schrift'] {
  for (const c of label) { const s = schriftVan(c); if (s) return s; }
  return 'geen';
}

// ------------------------------------------------------------------------------------------------ канонізація · canonicalisatie
/** NFC, малі літери, усі різновиди крапок → «.», без пробілів і кінцевої крапки. · NFC, kleine letters, punten gelijkgetrokken. */
export function normaliseerDomeinInvoer(invoer: unknown): string {
  return String(invoer ?? '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\u3002\uFF0E\uFF61]/g, '.')
    .replace(/\.$/, '');
}

const IP4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LDH = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const U_TEKENS = /^[\p{L}\p{M}\p{Nd}-]+$/u;

function labelNaarAscii(label: string): { ok: true; waarde: DomeinLabel } | { ok: false; code: DomeinFoutCode; verdachteTekens?: number[] } {
  if (!label) return { ok: false, code: 'DOMEIN_LABEL_LEEG' };
  if (/^[\x00-\x7f]*$/.test(label)) {
    if (label.startsWith('xn--')) {
      const uni = vanPunycodeStrikt(label.slice(4));
      if (!uni || uni.normalize('NFC') !== uni || `xn--${naarPunycode(uni)}` !== label || /^[\x00-\x7f]*$/.test(uni)) return { ok: false, code: 'DOMEIN_PUNYCODE_ONGELDIG' };
      return labelNaarAscii(uni.toLowerCase() === uni ? uni : '\u0000');
    }
    if (label.length > 63) return { ok: false, code: 'DOMEIN_LABEL_TE_LANG' };
    if (!LDH.test(label) || (label.length >= 4 && label.slice(2, 4) === '--')) return { ok: false, code: 'DOMEIN_LABEL_ONGELDIG' };
    return { ok: true, waarde: { ascii: label, unicode: label, schrift: labelSchrift(label) } };
  }
  if (!U_TEKENS.test(label) || label.startsWith('-') || label.endsWith('-') || /^\p{M}/u.test(label)) return { ok: false, code: 'DOMEIN_LABEL_ONGELDIG' };
  if (label.length >= 4 && label.slice(2, 4) === '--') return { ok: false, code: 'DOMEIN_LABEL_ONGELDIG' };
  const verdacht = gemengdeTekens(label);
  if (verdacht.length) return { ok: false, code: 'DOMEIN_GEMENGD_SCHRIFT', verdachteTekens: verdacht };
  const ascii = `xn--${naarPunycode(label)}`;
  if (ascii.length > 63) return { ok: false, code: 'DOMEIN_LABEL_TE_LANG' };
  return { ok: true, waarde: { ascii, unicode: label, schrift: labelSchrift(label) } };
}

/**
 * Будь-яке введення (Unicode чи Punycode) → канонічні ascii та unicode або код помилки.
 * Willekeurige invoer (Unicode of Punycode) → canonieke ascii en unicode, of een foutcode.
 * `minLabels` — найменша кількість міток (2 для кореневого домену). · Minimum aantal labels (2 voor een hoofddomein).
 */
export function canoniekDomein(invoer: unknown, opties: { minLabels?: number; systeemToestaan?: boolean } = {}): DomeinUitslag {
  const tekst = normaliseerDomeinInvoer(invoer);
  if (!tekst) return { ok: false, code: 'DOMEIN_LEEG' };
  if (IP4.test(tekst) || tekst.includes(':') || tekst.startsWith('[')) return { ok: false, code: 'DOMEIN_IP_ADRES' };
  const delen = tekst.split('.');
  if (delen.length < (opties.minLabels ?? 2)) return { ok: false, code: 'DOMEIN_TE_WEINIG_LABELS' };
  const labels: DomeinLabel[] = [];
  for (const deel of delen) {
    const r = labelNaarAscii(deel);
    if (!r.ok) return { ok: false, code: r.code, label: deel, ...(r.verdachteTekens ? { verdachteTekens: r.verdachteTekens } : {}) };
    labels.push(r.waarde);
  }
  const ascii = labels.map((l) => l.ascii).join('.');
  if (ascii.length > 253) return { ok: false, code: 'DOMEIN_TE_LANG' };
  const tld = labels[labels.length - 1].ascii;
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$/.test(tld)) return { ok: false, code: 'DOMEIN_TLD_ONGELDIG', label: labels[labels.length - 1].unicode };
  if (!opties.systeemToestaan && (ascii === SYSTEEM_DOMEIN || ascii.endsWith(`.${SYSTEEM_DOMEIN}`))) return { ok: false, code: 'DOMEIN_SYSTEEM' };
  if ((opties.minLabels ?? 2) >= 2 && !DOMEIN_ASCII_PATROON.test(ascii)) return { ok: false, code: 'DOMEIN_LABEL_ONGELDIG' };
  return { ok: true, ascii, unicode: labels.map((l) => l.unicode).join('.'), labels };
}

/** Коротко: лише ascii або null. · Kort: alleen ascii of null. */
export const domeinNaarAscii = (invoer: unknown): string | null => { const r = canoniekDomein(invoer); return r.ok ? r.ascii : null; };
/** Коротко: лише unicode або null. · Kort: alleen unicode of null. */
export const domeinNaarUnicode = (invoer: unknown): string | null => { const r = canoniekDomein(invoer); return r.ok ? r.unicode : null; };

/**
 * Одна мітка піддомену (для режиму А, наприклад «пошта» або «post») → ascii/unicode. Порожнє значення означає кореневий домен.
 * Eén subdomeinlabel (modus A, bv. «пошта» of «post») → ascii/unicode. Leeg betekent het hoofddomein.
 */
export function canoniekSubdomein(invoer: unknown): DomeinUitslag {
  const tekst = normaliseerDomeinInvoer(invoer);
  if (!tekst) return { ok: true, ascii: '', unicode: '', labels: [] };
  if (tekst.length > 120) return { ok: false, code: 'DOMEIN_TE_LANG' };
  const labels: DomeinLabel[] = [];
  for (const deel of tekst.split('.')) {
    const r = labelNaarAscii(deel);
    if (!r.ok) return { ok: false, code: r.code, label: deel, ...(r.verdachteTekens ? { verdachteTekens: r.verdachteTekens } : {}) };
    labels.push(r.waarde);
  }
  const ascii = labels.map((l) => l.ascii).join('.');
  if (ascii.length > 120) return { ok: false, code: 'DOMEIN_TE_LANG' };
  return { ok: true, ascii, unicode: labels.map((l) => l.unicode).join('.'), labels };
}

// ------------------------------------------------------------------------------------------------ пошта EAI · e-mail EAI
export type MailAdresUitslag =
  | { ok: true; lokaal: string; domeinAscii: string; domeinUnicode: string; adresAscii: string; adresUnicode: string; vereistSmtputf8: boolean }
  | { ok: false; code: DomeinFoutCode | 'ADRES_ONGELDIG' | 'ADRES_LOKAAL_ONGELDIG' };

/**
 * Поштова адреса з кириличним іменем або доменом → канонічні частини. Ім'я лише NFC (регістр не змінюється, RFC 6531),
 * домен через canoniekDomein. vereistSmtputf8 = ім'я містить не-ASCII знаки.
 * E-mailadres met cyrillische naam of domein → canonieke delen. Naam alleen NFC (hoofdletters blijven, RFC 6531).
 */
export function canoniekMailAdres(invoer: unknown): MailAdresUitslag {
  const tekst = String(invoer ?? '').normalize('NFC').trim().replace(/^<|>$/g, '');
  const at = tekst.lastIndexOf('@');
  if (at <= 0 || at === tekst.length - 1) return { ok: false, code: 'ADRES_ONGELDIG' };
  const lokaal = tekst.slice(0, at);
  if (lokaal.length > 64 || /[\s@<>"(),;:\\\[\]\x00-\x1f\x7f]/.test(lokaal) || lokaal.startsWith('.') || lokaal.endsWith('.') || lokaal.includes('..')) return { ok: false, code: 'ADRES_LOKAAL_ONGELDIG' };
  if (!/^[\x00-\x7f]*$/.test(lokaal) && gemengdeTekens(lokaal.replace(/[^\p{L}]/gu, '')).length) return { ok: false, code: 'DOMEIN_GEMENGD_SCHRIFT' };
  const d = canoniekDomein(tekst.slice(at + 1), { systeemToestaan: true });
  if (!d.ok) return { ok: false, code: d.code };
  const vereistSmtputf8 = !/^[\x00-\x7f]*$/.test(lokaal);
  return { ok: true, lokaal, domeinAscii: d.ascii, domeinUnicode: d.unicode, adresAscii: `${lokaal}@${d.ascii}`, adresUnicode: `${lokaal}@${d.unicode}`, vereistSmtputf8 };
}
