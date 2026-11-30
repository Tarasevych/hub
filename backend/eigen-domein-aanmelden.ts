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
// Частина 3.1 — чисті функції; частина 3.2 — база, маршрут на id.tarasevych.com і відповіді на власному домені.
// Deel 3.1 — zuivere functies; deel 3.2 — database, route op id.tarasevych.com en antwoorden op het eigen domein.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { canoniekDomein } from '../shared/domein-idna';
import { db } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { getPool } from '../server/platform/pg';
import { DOMEINEN_SQL, EIGEN_DOMEINEN_VLAG, rijNaarInvoer } from '../server/platform/eigen-domein-lader';
import { EigenDomeinRegister } from '../server/platform/eigen-domein-poort';
import type { RouteringModus } from '../shared/eigen-domeinen-model';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { sleutelSluitenVoorHouder } from './sleutelkluis';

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

// ================================================================================================ частина 3.2 · deel 3.2
export const OWNER_SESSIE_TABEL = 'owner_service_sessions_v1';
export const OWNER_INTREKKING_TABEL = 'owner_revocation_state_v1';
export const EIGEN_SESSIE_SCOPE = 'eigen_domein';
/** Не більше 10 квитків на людину за хвилину. · Hooguit 10 kaartjes per persoon per minuut. */
export const KAARTJES_PER_MINUUT = 10;

export type EigenSessieRecord = {
  tokenHash: string; userId: string; service: 'hub'; sourceOrigin: string; tabHash: string; grantId: string;
  createdAt: number; authenticatedAt: number; lastSeenAt: number; idleExpiresAt: number; absoluteExpiresAt: number;
  rotation: number; version: number; revocationEpoch: number; authMethod: string; scope: typeof EIGEN_SESSIE_SCOPE;
  eigenDomeinId: string; eigenDomeinBasis: string; eigenDomeinHost: string; eigenDomeinModus: RouteringModus; revokedAt?: number;
};
export type IngewisseldKaartje = KaartjeRij & { user_id: string; domein_id: string; grant_ref: string; auth_methode: string; aangemaakt_op: number };
export type HostContext = { host: string; domeinId: string; userId: string; basisAscii: string; modus: RouteringModus };

/** Залежності (у випробуваннях — підставні). · Afhankelijkheden (in tests nep). */
export type AanmeldBronnen = {
  /** Частина 3.5 (необов'язково): кількість прямих ключів доступу цього домену для сторінки входу. · Aantal directe passkeys. */
  directeSleutelAantal?: (userId: string, basisAscii: string) => Promise<number>;
  sleutel: () => Buffer | null;
  kaartjeInwisselen: (hash: string, host: string) => Promise<IngewisseldKaartje | null>;
  gebruiker: (userId: string) => Promise<{ status: string; retiredAt?: number } | null>;
  intrekking: (userId: string) => Promise<{ epoch: number; updatedAt: number }>;
  sessieMaken: (r: EigenSessieRecord) => Promise<string | null>;
  sessieLezen: (id: string) => Promise<EigenSessieRecord | null>;
  sessieIntrekken: (id: string, r: EigenSessieRecord) => Promise<void>;
  audit: (userId: string, action: string, result: string, details: Record<string, unknown>) => Promise<void>;
  nu?: () => number;
};

export type EigenAntwoord = { status: number; headers: Record<string, string | string[]>; body: string };
const JSON_KOP = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
export const jsonAntwoord = (status: number, data: unknown, extra: Record<string, string | string[]> = {}): EigenAntwoord => ({ status, headers: { ...JSON_KOP, ...extra }, body: JSON.stringify(data) });
export const fout = (status: number, code: string, extra: Record<string, string | string[]> = {}) => jsonAntwoord(status, { error: code, reasonCode: code }, extra);
const doorsturen = (naar: string, cookies: string[]): EigenAntwoord => ({ status: 303, headers: { Location: naar, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) }, body: '' });

/** Коротка ознака без даних. · Korte aanduiding zonder gegevens. */
const kort = (x: string) => x.slice(0, 8);

/**
 * Перевірка реп'яшка __Secure-tsv_eigen_sessie на цьому хості. Сеанс з tarasevych.com тут не діє, і навпаки (scope).
 * Controle van de eigen-sessiecookie op deze host. Een sessie van tarasevych.com geldt hier niet, en omgekeerd.
 */
export async function eigenSessieGeldig(headers: Readonly<Record<string, string | string[] | undefined>>, ctx: HostContext, b: AanmeldBronnen): Promise<{ id: string; record: EigenSessieRecord } | null> {
  const delen = eigenSessieDelen(leesCookie(headers, EIGEN_SESSIE_COOKIE));
  if (!delen) return null;
  const record = await b.sessieLezen(delen.id);
  if (!record || record.scope !== EIGEN_SESSIE_SCOPE || record.revokedAt) return null;
  const verwacht = Buffer.from(record.tokenHash || ''), gekregen = Buffer.from(sha256hex(delen.token));
  if (verwacht.length !== gekregen.length || !timingSafeEqual(verwacht, gekregen)) return null;
  if (record.eigenDomeinId !== ctx.domeinId || record.userId !== ctx.userId) return null;
  // Режим А: реп'яшок діє на всіх піддоменах основи; Б і В — лише на своєму хості. · Modus A: alle subdomeinen; B/C: alleen de host.
  const hostKlopt = record.eigenDomeinModus === 'A' ? record.eigenDomeinBasis === ctx.basisAscii : record.eigenDomeinHost === ctx.host;
  if (!hostKlopt) return null;
  const nu = (b.nu ?? Date.now)();
  if (record.idleExpiresAt <= nu || record.absoluteExpiresAt <= nu) return null;
  const stand = await b.intrekking(record.userId);
  if (Number(record.revocationEpoch || 0) < stand.epoch) return null;
  const g = await b.gebruiker(record.userId);
  if (!g || g.status === 'blocked' || g.status === 'deleted' || Number(g.retiredAt || 0) > 0) return null;
  return { id: delen.id, record };
}

/** Новий сеанс власного домену (обмін квитка або прямий ключ доступу). · Nieuwe sessie op het eigen domein. */
export async function eigenSessieUitgeven(ctx: HostContext, v: { userId: string; grantId: string; authMethode: string; revocationEpoch: number }, b: AanmeldBronnen): Promise<{ id: string; record: EigenSessieRecord; cookie: string } | null> {
  const nu = (b.nu ?? Date.now)();
  const token = willekeurig(32);
  const record: EigenSessieRecord = {
    tokenHash: sha256hex(token), userId: v.userId, service: 'hub', sourceOrigin: `https://${ctx.host}`, tabHash: sha256hex('eigen-domein'), grantId: v.grantId,
    createdAt: nu, authenticatedAt: nu, lastSeenAt: nu, idleExpiresAt: nu + EIGEN_SESSIE_IDLE_MS, absoluteExpiresAt: nu + EIGEN_SESSIE_ABSOLUUT_MS,
    rotation: 0, version: 1, revocationEpoch: v.revocationEpoch, authMethod: v.authMethode, scope: EIGEN_SESSIE_SCOPE,
    eigenDomeinId: ctx.domeinId, eigenDomeinBasis: ctx.basisAscii, eigenDomeinHost: ctx.host, eigenDomeinModus: ctx.modus,
  };
  const id = await b.sessieMaken(record);
  return id ? { id, record, cookie: eigenSessieCookie(eigenSessieWaarde(id, token), sessieDomein(ctx.modus, ctx.basisAscii)) } : null;
}

/**
 * Відповідь на /api/* власного домену (лише за ввімкненого прапорця; підключає server/start.ts). Решта шляхів /api/ — 404.
 * Antwoord op /api/* van een eigen domein (alleen met de vlag aan). Overige /api/-paden — 404.
 */
export async function eigenDomeinApiAntwoord(v: { methode: string; pad: string; zoek: URLSearchParams; headers: Readonly<Record<string, string | string[] | undefined>>; ctx: HostContext }, b: AanmeldBronnen): Promise<EigenAntwoord> {
  const { ctx } = v;
  const nu = (b.nu ?? Date.now)();
  const leesMethode = v.methode === 'GET' || v.methode === 'HEAD';
  if (v.pad === AANMELDEN_PADEN.start) {
    if (!leesMethode) return fout(405, 'METHODE');
    const sleutel = b.sleutel();
    if (!sleutel) return fout(503, 'AANMELDEN_NIET_BESCHIKBAAR');
    const p = nieuwePkce();
    const waarde = verpakPkce({ state: p.state, verifier: p.verifier, host: ctx.host, terug: veiligTerugPad(v.zoek.get('terug')), verlooptOp: nu + PKCE_MS }, sleutel);
    return doorsturen(idOverdrachtUrl(ctx.host, p.state, p.challenge), [pkceCookie(waarde)]);
  }
  if (v.pad === AANMELDEN_PADEN.wissel) {
    if (!leesMethode) return fout(405, 'METHODE');
    const sleutel = b.sleutel();
    if (!sleutel) return fout(503, 'AANMELDEN_NIET_BESCHIKBAAR');
    const wissen = [pkceCookieWissen()];
    const pk = ontpakPkce(leesCookie(v.headers, PKCE_COOKIE), sleutel, ctx.host, nu);
    if (!pk.ok) return fout(400, pk.code, { 'Set-Cookie': wissen });
    const hash = kaartjeHash(v.zoek.get('kaartje'));
    if (!hash) return fout(400, 'KAARTJE_ONGELDIG', { 'Set-Cookie': wissen });
    // Атомарне погашення: другий запит з тим самим квитком нічого не знайде. · Atomisch: een tweede poging vindt niets.
    const rij = await b.kaartjeInwisselen(hash, ctx.host);
    if (!rij) { await b.audit(ctx.userId, 'owner.domein.aanmelden.geweigerd', 'denied', { reden: 'KAARTJE_ONGELDIG', domein: kort(ctx.domeinId) }); return fout(401, 'KAARTJE_ONGELDIG', { 'Set-Cookie': wissen }); }
    const c = kaartjeControle(rij, { pakket: pk.pakket, state: String(v.zoek.get('state') ?? ''), host: ctx.host, uaHash: uaHash(v.headers['user-agent']) });
    const eigenaarKlopt = rij.domein_id === ctx.domeinId && rij.user_id === ctx.userId;
    if (!c.ok || !eigenaarKlopt) {
      const reden = c.ok ? 'KAARTJE_EIGENAAR' : c.code;
      await b.audit(rij.user_id, 'owner.domein.aanmelden.geweigerd', 'denied', { reden, domein: kort(ctx.domeinId) });
      return fout(401, reden, { 'Set-Cookie': wissen });
    }
    const g = await b.gebruiker(rij.user_id);
    if (!g || g.status === 'blocked' || g.status === 'deleted' || Number(g.retiredAt || 0) > 0) return fout(401, 'KAARTJE_ONGELDIG', { 'Set-Cookie': wissen });
    // Квиток, виданий до «Вийти всюди», не діє. · Een kaartje van vóór «overal afmelden» geldt niet.
    const stand = await b.intrekking(rij.user_id);
    if (stand.updatedAt && rij.aangemaakt_op <= stand.updatedAt) return fout(401, 'KAARTJE_INGETROKKEN', { 'Set-Cookie': wissen });
    const nieuw = await eigenSessieUitgeven(ctx, { userId: rij.user_id, grantId: rij.grant_ref.startsWith('sessie:') ? '' : rij.grant_ref, authMethode: rij.auth_methode, revocationEpoch: stand.epoch }, b);
    if (!nieuw) return fout(500, 'SESSIE_MISLUKT', { 'Set-Cookie': wissen });
    await b.audit(rij.user_id, 'owner.domein.aanmelden.gewisseld', 'success', { domein: kort(ctx.domeinId), modus: ctx.modus, sessie: kort(nieuw.id), gedeeldeGrant: Boolean(nieuw.record.grantId) });
    return doorsturen(pk.pakket.terug, [nieuw.cookie, ...wissen]);
  }
  if (v.pad === AANMELDEN_PADEN.status) {
    if (!leesMethode) return fout(405, 'METHODE');
    const s = await eigenSessieGeldig(v.headers, ctx, b);
    // Частина 3.5: чи є прямі ключі доступу цього домену (сторінка входу показує кнопку «Увійти ключем доступу»). · Directe passkeys?
    const directeSleutels = b.directeSleutelAantal ? await b.directeSleutelAantal(ctx.userId, ctx.basisAscii).catch(() => 0) : 0;
    return jsonAntwoord(200, s ? { aangemeld: true, gebruiker: { id: s.record.userId }, verlooptOp: s.record.absoluteExpiresAt, directeSleutels, authMethode: s.record.authMethod } : { aangemeld: false, directeSleutels });
  }
  if (v.pad === AANMELDEN_PADEN.uit) {
    if (v.methode !== 'POST') return fout(405, 'METHODE');
    // Захист від підробки міжсайтових запитів: лише зі сторінки цього самого хоста. · CSRF: alleen vanaf deze host.
    const origin = String(v.headers.origin || '');
    if (origin !== `https://${ctx.host}`) return fout(403, origin ? 'CSRF_ORIGIN_DENIED' : 'CSRF_ORIGIN_REQUIRED');
    const s = await eigenSessieGeldig(v.headers, ctx, b);
    if (s) { await b.sessieIntrekken(s.id, s.record); await b.audit(s.record.userId, 'owner.domein.aanmelden.afgemeld', 'success', { domein: kort(ctx.domeinId), sessie: kort(s.id) }); }
    return jsonAntwoord(200, { ok: true, hadSessie: Boolean(s) }, { 'Set-Cookie': [eigenSessieCookie('', sessieDomein(ctx.modus, ctx.basisAscii), 0)] });
  }
  return fout(404, 'EIGEN_DOMEIN_PAD_ONBEKEND');
}

// ------------------------------------------------------------------------------------------------ база · database
/** Справжні залежності: owner_service_sessions_v1 у app.records і квитки в app.eigen_domein_sessie_kaartjes. · Echte bronnen. */
export function databaseAanmeldBronnen(): AanmeldBronnen {
  return {
    sleutel: () => pkceSleutel(),
    kaartjeInwisselen: async (hash, host) => {
      const { rows } = await getPool('systeem').query(
        `UPDATE app.eigen_domein_sessie_kaartjes SET gebruikt_op = now()
          WHERE kaartje_hash = $1 AND host_ascii = $2 AND gebruikt_op IS NULL AND verloopt_op > now()
          RETURNING user_id, domein_id::text AS domein_id, host_ascii, pkce_challenge, state_waarde, ua_hash, grant_ref, auth_methode,
                    (extract(epoch FROM aangemaakt_op) * 1000)::bigint AS aangemaakt_op`, [hash, host]);
      const r = rows[0];
      return r ? { ...r, aangemaakt_op: Number(r.aangemaakt_op) } as IngewisseldKaartje : null;
    },
    gebruiker: async (userId) => { const [u] = await db.get<{ status: string; retiredAt?: number }>('users', [userId]); return u ?? null; },
    intrekking: async (userId) => {
      const { items } = await db.list<{ epoch?: number; updatedAt?: number }>(OWNER_INTREKKING_TABEL, { filter: { userId } });
      let beste = { epoch: 0, updatedAt: 0 };
      for (const i of items) if (Number(i.epoch || 0) > beste.epoch) beste = { epoch: Number(i.epoch || 0), updatedAt: Number(i.updatedAt || 0) };
      return beste;
    },
    sessieMaken: async (r) => (await db.add(OWNER_SESSIE_TABEL, [r]))[0] ?? null,
    sessieLezen: async (id) => { const [r] = await db.get<EigenSessieRecord>(OWNER_SESSIE_TABEL, [id]); return r ?? null; },
    sessieIntrekken: async (id, r) => { await db.update(OWNER_SESSIE_TABEL, [{ id, record: { ...r, revokedAt: Date.now() } }]); sleutelSluitenVoorHouder('sessie', id); },
    audit: async (userId, action, result, details) => {
      await auditToevoegen({ ownerId: userId || null, actorId: userId || null, action, type: 'beveiliging', result, details }).catch(() => undefined);
    },
  };
}

/** Загальний стан прапорця eigen-domeinen-v1 (помилка = вимкнено). · Algemene vlagstand; fout = uit. */
export async function eigenDomeinenVlagAan(): Promise<boolean> {
  try { const { rows } = await getPool('systeem').query('SELECT aan FROM app.feature_flags WHERE sleutel = $1', [EIGEN_DOMEINEN_VLAG]); return rows[0]?.aan === true; }
  catch { return false; }
}

/**
 * Видача квитка на id.tarasevych.com: лише власник активного домену з підтвердженим TXT і лише для хоста з його карти.
 * Uitgifte van een kaartje: alleen de eigenaar van een actief, bevestigd domein en alleen voor een host uit zijn kaart.
 */
export async function kaartjeUitgeven(v: { userId: string; grantRef: string; authMethode: string; userAgent: unknown; body: Record<string, unknown> }): Promise<{ ok: true; url: string; verlooptOverMs: number } | { ok: false; status: number; code: string }> {
  if (!(await eigenDomeinenVlagAan())) return { ok: false, status: 404, code: 'VLAG_UIT' };
  const inv = kaartjeVerzoek(v.body);
  if (!inv.ok) return { ok: false, status: 400, code: inv.code };
  const pool = getPool('systeem');
  const { rows } = await pool.query(`SELECT * FROM (${DOMEINEN_SQL}) d WHERE d.user_id = $1`, [v.userId]);
  const register = new EigenDomeinRegister();
  register.vervang(rows.map(rijNaarInvoer));
  const item = register.zoek(inv.host);
  if (!item || item.soort !== 'dienst' || item.userId !== v.userId) return { ok: false, status: 403, code: 'DOMEIN_NIET_VAN_U' };
  const telling = await pool.query(`SELECT count(*)::int AS n FROM app.eigen_domein_sessie_kaartjes WHERE user_id = $1 AND aangemaakt_op > now() - interval '1 minute'`, [v.userId]);
  if (Number(telling.rows[0]?.n || 0) >= KAARTJES_PER_MINUUT) return { ok: false, status: 429, code: 'TE_VEEL_KAARTJES' };
  await pool.query(`DELETE FROM app.eigen_domein_sessie_kaartjes WHERE user_id = $1 AND verloopt_op < now() - interval '1 hour'`, [v.userId]);
  const k = nieuwKaartje();
  const grantRef = v.grantRef.length >= 8 ? v.grantRef.slice(0, 120) : `sessie:${v.grantRef || 'onbekend'}`.padEnd(8, '0');
  const authMethode = /^[a-z0-9_-]{2,40}$/i.test(v.authMethode) ? v.authMethode : 'sessie';
  await pool.query(
    `INSERT INTO app.eigen_domein_sessie_kaartjes (user_id, ruimte, domein_id, host_ascii, kaartje_hash, pkce_challenge, state_waarde, grant_ref, auth_methode, ua_hash, verloopt_op)
     SELECT d.user_id, d.ruimte, d.id, $2, $3, $4, $5, $6, $7, $8, now() + ($9::int * interval '1 millisecond') FROM app.eigen_domeinen d WHERE d.id = $1::uuid AND d.user_id = $10`,
    [item.domeinId, inv.host, k.hash, inv.challenge, inv.state, grantRef, authMethode, uaHash(v.userAgent), KAARTJE_MS, v.userId]);
  await auditToevoegen({ ownerId: v.userId, actorId: v.userId, action: 'owner.domein.aanmelden.kaartje', type: 'beveiliging', result: 'success', details: { domein: kort(item.domeinId) } }).catch(() => undefined);
  return { ok: true, url: wisselUrl(inv.host, k.kaartje, inv.state), verlooptOverMs: KAARTJE_MS };
}

type SessieAuth = { errorCode: string } | { user: { id: string; status: string }; service?: string; session?: { id?: string; grantId?: string; authMethod?: string }; tabSession?: { grantId?: string } | null };

/** Маршрут для id.tarasevych.com (backend/api-platform-tokens.ts → маршрутизатор). · Route voor id.tarasevych.com. */
export function createEigenDomeinAanmeldenRoutes(deps: {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessieAuth>;
  respond: (data: unknown, status?: number) => any;
  fail: (message: string, status?: number) => any;
  body: (body: unknown) => Record<string, unknown>;
}) {
  return {
    [`POST ${AANMELDEN_PADEN.kaartje}`]: [async (ctx: any) => {
      const auth = await deps.requireSession(ctx.event, ctx.body);
      if ('errorCode' in auth) return deps.fail(auth.errorCode, auth.errorCode.includes('EXPIRED') ? 410 : 401);
      if (auth.service !== 'identity') return deps.fail('OWNER_SESSION_CONTEXT_REQUIRED', 400);
      if (auth.user.status !== 'approved') return deps.fail('Approved access required', 403);
      const headers = (ctx.event?.headers || {}) as Record<string, string>;
      const r = await kaartjeUitgeven({
        userId: auth.user.id,
        grantRef: String(auth.session?.grantId || auth.tabSession?.grantId || auth.session?.id || ''),
        authMethode: String(auth.session?.authMethod || ''),
        userAgent: headers['user-agent'] ?? headers['User-Agent'],
        body: deps.body(ctx.body),
      });
      return r.ok ? deps.respond({ url: r.url, verlooptOverMs: r.verlooptOverMs }) : deps.fail(r.code, r.status);
    }],
  };
}
