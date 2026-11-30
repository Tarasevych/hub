// DOMEIN-001, Віха 3 — вхід на власному домені: двофазний обмін сеансом через id.tarasevych.com із захистом PKCE.
// DOMEIN-001, mijlpaal 3 — aanmelden op een eigen domein: sessie-uitwisseling in twee fasen via id.tarasevych.com met PKCE.
//
// Перебіг · Verloop (план, розділ 2.3, контур 1):
//   1) власний домен, GET …/aanmelden/start: випадкові code_verifier і state; підписаний сервером реп'яшок
//      __Host-tsv_domein_pkce (10 хв) на САМОМУ власному домені; перенаправлення на id.tarasevych.com/toegang?domein_overdracht=…;
//   2) id.tarasevych.com, POST …/aanmelden/kaartje: людина вже ввійшла; сервер записує в app.eigen_domein_sessie_kaartjes
//      одноразовий квиток на 60 с, прив'язаний до домену, хоста, code_challenge, state і хешу User-Agent;
//   3) власний домен, GET …/aanmelden/wissel: реп'яшок PKCE + атомарне погашення квитка + SHA256(code_verifier) = code_challenge;
//      лише тоді — сеанс у owner_service_sessions_v1 з тим самим grantId і реп'яшок __Secure-tsv_eigen_sessie.
// Чужий квиток без code_verifier цього оглядача марний (захист від примусового входу в чужий обліковий запис).
// Een vreemd kaartje is zonder de code_verifier van déze browser waardeloos (bescherming tegen login-CSRF).
//
// Частина 3.1 — лише чисті функції без бази. · Deel 3.1 — alleen zuivere functies zonder database.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { canoniekDomein } from '../shared/domein-idna';
import type { RouteringModus } from '../shared/eigen-domeinen-model';
import { SERVICE_HOSTS } from './deployment-identiteit';

export const PKCE_COOKIE = '__Host-tsv_domein_pkce';
export const EIGEN_SESSIE_COOKIE = '__Secure-tsv_eigen_sessie';
export const KAARTJE_MS = 60_000;
export const PKCE_MS = 600_000;
export const EIGEN_SESSIE_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
export const EIGEN_SESSIE_ABSOLUUT_MS = 30 * 24 * 60 * 60 * 1000;
export const AANMELDEN_PADEN = {
  start: '/api/owner/domeinen/aanmelden/start',
  wissel: '/api/owner/domeinen/aanmelden/wissel',
  status: '/api/owner/domeinen/aanmelden/status',
  uit: '/api/owner/domeinen/aanmelden/uit',
  kaartje: '/api/owner/domeinen/aanmelden/kaartje',
} as const;
export const ID_ORIGIN = `https://${SERVICE_HOSTS.identity}`;

const B64U = /^[A-Za-z0-9_-]+$/;
const VERIFIER = /^[A-Za-z0-9_-]{43}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const STATE = /^[A-Za-z0-9_-]{22,64}$/;
const KAARTJE = /^[A-Za-z0-9_-]{43}$/;
const willekeurig = (n: number) => randomBytes(n).toString('base64url');
const sha256hex = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

// ------------------------------------------------------------------------------------------------ PKCE (RFC 7636, S256)
/** code_challenge = BASE64URL(SHA256(code_verifier)). */
export const pkceChallenge = (verifier: string): string => createHash('sha256').update(verifier, 'ascii').digest('base64url');

/** Нові code_verifier (32 байти), state (16 байтів) і challenge. · Nieuwe verifier, state en challenge. */
export function nieuwePkce(): { verifier: string; state: string; challenge: string } {
  const verifier = willekeurig(32);
  return { verifier, state: willekeurig(16), challenge: pkceChallenge(verifier) };
}

/**
 * Ключ підпису реп'яшка PKCE: EIGEN_DOMEIN_PKCE_SLEUTEL_V1 (щонайменше 32 знаки) або похідний від наявного TOTP_ENCRYPTION_KEY_V1.
 * Без ключа вхід на власному домені недоступний. Ключ ніколи не потрапляє в журнали.
 * Sleutel voor de PKCE-cookie; zonder sleutel geen aanmelding op een eigen domein. Nooit gelogd.
 */
export function pkceSleutel(env: Record<string, string | undefined> = process.env): Buffer | null {
  const eigen = String(env.EIGEN_DOMEIN_PKCE_SLEUTEL_V1 || '').trim();
  if (eigen.length >= 32) return Buffer.from(eigen, 'utf8');
  const basis = String(env.TOTP_ENCRYPTION_KEY_V1 || '').trim();
  if (basis.length >= 16) return createHmac('sha256', basis).update('mijn-ruimte-eigen-domein-pkce-v1').digest();
  return null;
}

export type PkcePakket = { state: string; verifier: string; host: string; terug: string; verlooptOp: number };
type PkceFout = 'PKCE_ONTBREEKT' | 'PKCE_ONGELDIG' | 'PKCE_HANDTEKENING' | 'PKCE_VERLOPEN' | 'PKCE_HOST';

const handtekening = (inhoud: string, sleutel: Buffer) => createHmac('sha256', sleutel).update(`eigen-domein-pkce-v1|${inhoud}`).digest('base64url');

/** Підписаний пакунок для реп'яшка: v1.<вміст>.<підпис>. · Ondertekend pakket voor de cookie. */
export function verpakPkce(p: PkcePakket, sleutel: Buffer): string {
  const inhoud = Buffer.from(JSON.stringify({ s: p.state, v: p.verifier, h: p.host, t: p.terug, e: p.verlooptOp }), 'utf8').toString('base64url');
  return `v1.${inhoud}.${handtekening(inhoud, sleutel)}`;
}

/** Перевірка підпису, строку дії й хоста. · Controle van handtekening, geldigheid en host. */
export function ontpakPkce(waarde: string, sleutel: Buffer, host: string, nu = Date.now()): { ok: true; pakket: PkcePakket } | { ok: false; code: PkceFout } {
  if (!waarde) return { ok: false, code: 'PKCE_ONTBREEKT' };
  const delen = waarde.split('.');
  if (waarde.length > 1200 || delen.length !== 3 || delen[0] !== 'v1' || !B64U.test(delen[1]) || !B64U.test(delen[2])) return { ok: false, code: 'PKCE_ONGELDIG' };
  const verwacht = Buffer.from(handtekening(delen[1], sleutel));
  const gekregen = Buffer.from(delen[2]);
  if (verwacht.length !== gekregen.length || !timingSafeEqual(verwacht, gekregen)) return { ok: false, code: 'PKCE_HANDTEKENING' };
  let j: { s?: unknown; v?: unknown; h?: unknown; t?: unknown; e?: unknown };
  try { j = JSON.parse(Buffer.from(delen[1], 'base64url').toString('utf8')); } catch { return { ok: false, code: 'PKCE_ONGELDIG' }; }
  const pakket: PkcePakket = { state: String(j.s ?? ''), verifier: String(j.v ?? ''), host: String(j.h ?? ''), terug: veiligTerugPad(j.t), verlooptOp: Number(j.e) };
  if (!STATE.test(pakket.state) || !VERIFIER.test(pakket.verifier) || !Number.isFinite(pakket.verlooptOp)) return { ok: false, code: 'PKCE_ONGELDIG' };
  if (pakket.verlooptOp <= nu) return { ok: false, code: 'PKCE_VERLOPEN' };
  if (pakket.host !== host) return { ok: false, code: 'PKCE_HOST' };
  return { ok: true, pakket };
}

// ------------------------------------------------------------------------------------------------ реп'яшки · cookies
/** __Host-: Secure, Path=/, без Domain (лише цей хост). · Alleen deze host. */
export const pkceCookie = (waarde: string, maxAgeS = Math.floor(PKCE_MS / 1000)): string =>
  `${PKCE_COOKIE}=${waarde}; Path=/; Max-Age=${maxAgeS}; HttpOnly; Secure; SameSite=Lax`;
export const pkceCookieWissen = (): string => pkceCookie('', 0);

/** Режим А (піддомени) — Domain=<основа>, щоб сеанс бачили всі піддомени; режими Б і В — лише цей хост. · Modus A: Domain=basis. */
export function sessieDomein(modus: RouteringModus, basisAscii: string): string | null {
  return modus === 'A' ? basisAscii : null;
}
export function eigenSessieCookie(waarde: string, domein: string | null, maxAgeS = Math.floor(EIGEN_SESSIE_ABSOLUUT_MS / 1000)): string {
  return `${EIGEN_SESSIE_COOKIE}=${waarde}; ${domein ? `Domain=${domein}; ` : ''}Path=/; Max-Age=${maxAgeS}; HttpOnly; Secure; SameSite=Lax`;
}
export const eigenSessieWaarde = (sessieId: string, token: string): string => `${sessieId}.${token}`;
export function eigenSessieDelen(waarde: string): { id: string; token: string } | null {
  const i = waarde.indexOf('.');
  if (i <= 0) return null;
  const id = waarde.slice(0, i), token = waarde.slice(i + 1);
  return /^[A-Za-z0-9_-]{1,80}$/.test(id) && /^[A-Za-z0-9_-]{43}$/.test(token) ? { id, token } : null;
}

/** Значення реп'яшка з заголовка Cookie (без декодування; наші значення — лише base64url і крапки). · Cookiewaarde. */
export function leesCookie(headers: Readonly<Record<string, string | string[] | undefined>>, naam: string): string {
  const raw = headers.cookie ?? headers.Cookie;
  const tekst = Array.isArray(raw) ? raw.join('; ') : String(raw || '');
  for (const deel of tekst.split(';')) {
    const i = deel.indexOf('=');
    if (i > 0 && deel.slice(0, i).trim() === naam) return deel.slice(i + 1).trim();
  }
  return '';
}

// ------------------------------------------------------------------------------------------------ адреси · adressen
/** Лише відносний шлях на тому самому хості; інакше «/». · Alleen een relatief pad op dezelfde host. */
export function veiligTerugPad(x: unknown): string {
  const p = typeof x === 'string' ? x : '';
  if (!p.startsWith('/') || p.startsWith('//') || p.startsWith('/\\') || p.length > 300) return '/';
  if (/[\u0000-\u001f\u007f\\]/.test(p) || /^\/api(?:\/|$)/i.test(p)) return '/';
  return p;
}

/** Хост власного домену в ASCII (не системний). · Host van een eigen domein in ASCII, nooit het systeemdomein. */
export function eigenHostAscii(x: unknown): string | null {
  const r = canoniekDomein(x);
  return r.ok ? r.ascii : null;
}

export function idOverdrachtUrl(host: string, state: string, challenge: string): string {
  const u = new URL('/toegang', ID_ORIGIN);
  u.searchParams.set('domein_overdracht', host);
  u.searchParams.set('state', state);
  u.searchParams.set('challenge', challenge);
  return u.toString();
}
export function wisselUrl(host: string, kaartje: string, state: string): string {
  const u = new URL(AANMELDEN_PADEN.wissel, `https://${host}`);
  u.searchParams.set('kaartje', kaartje);
  u.searchParams.set('state', state);
  return u.toString();
}

// ------------------------------------------------------------------------------------------------ квиток · kaartje
export function nieuwKaartje(): { kaartje: string; hash: string } {
  const kaartje = willekeurig(32);
  return { kaartje, hash: sha256hex(kaartje) };
}
/** Хеш квитка або null для чужого формату. · Hash of null bij een ongeldig formaat. */
export const kaartjeHash = (kaartje: unknown): string | null => (typeof kaartje === 'string' && KAARTJE.test(kaartje) ? sha256hex(kaartje) : null);
export const uaHash = (ua: unknown): string => sha256hex(String(ua ?? '').slice(0, 512));

/** Вхідні дані запиту квитка на id.tarasevych.com. · Invoer van het kaartjesverzoek. */
export function kaartjeVerzoek(body: Record<string, unknown>): { ok: true; host: string; state: string; challenge: string } | { ok: false; code: string } {
  const host = eigenHostAscii(body.host);
  if (!host) return { ok: false, code: 'DOMEIN_ONGELDIG' };
  const state = String(body.state ?? ''), challenge = String(body.challenge ?? '');
  if (!STATE.test(state)) return { ok: false, code: 'STATE_ONGELDIG' };
  if (!CHALLENGE.test(challenge)) return { ok: false, code: 'CHALLENGE_ONGELDIG' };
  return { ok: true, host, state, challenge };
}

export type KaartjeRij = { host_ascii: string; pkce_challenge: string; state_waarde: string; ua_hash: string };
const gelijk = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/**
 * Перевірка вже погашеного квитка проти реп'яшка PKCE і цього оглядача.
 * Controle van een al ingewisseld kaartje tegen de PKCE-cookie en deze browser.
 */
export function kaartjeControle(rij: KaartjeRij, v: { pakket: PkcePakket; state: string; host: string; uaHash: string }): { ok: true } | { ok: false; code: string } {
  if (rij.host_ascii !== v.host || v.pakket.host !== v.host) return { ok: false, code: 'KAARTJE_HOST' };
  if (!gelijk(rij.state_waarde, v.state) || !gelijk(v.pakket.state, v.state)) return { ok: false, code: 'KAARTJE_STATE' };
  if (!gelijk(rij.pkce_challenge, pkceChallenge(v.pakket.verifier))) return { ok: false, code: 'KAARTJE_PKCE' };
  if (!gelijk(rij.ua_hash, v.uaHash)) return { ok: false, code: 'KAARTJE_APPARAAT' };
  return { ok: true };
}
