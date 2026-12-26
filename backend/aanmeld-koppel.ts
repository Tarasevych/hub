// UI-015 — nieuwe aanmeld-aanbieders (vlag aanmeldmethoden-vnext, migratie 0198): de LEVENDE statusroute, de zelftest en de
// ECHTE koppelcontouren voor Microsoft en Discord (OAuth2 code flow + PKCE), Telegram (Login Widget met HMAC-SHA256) en
// Apple (Sign in with Apple; clientgeheim = ES256-JWT uit de p8-sleutel). Dit bestand KOPPELT en TOONT alleen; het geeft zelf GEEN sessies uit. Contract: shared/aanmeld-vnext-model.ts.
// Віха M2 (UI-015B, №168): посилені перевірки формату AANMELD_MICROSOFT_TENANT, синонім AANMELD_APPLE_SERVICES_ID,
// валідація форми ключів без розкриття таємниць, ротація JWKS kid, константно-часовий nonce, azp/iat/nbf/sub,
// мережевий ліміт часу AbortController 10 с, одноразовість вікна входу Telegram та знімок aanbiedersVoorToegangsSnapshot.
import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
  type KeyObject,
} from 'node:crypto';
import { db, error, json, isOwnerEmail } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { alsSysteem } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse } from '../server/platform/router';
import { AANMELD_AANBIEDERS, aanmeldAanbieder, type AanmeldAanbieder } from '../shared/aanmeld-vnext-model';
import { magEigenToegang } from '../shared/eigen-toegang';
import { githubScopesVoorBereik, type GithubAanmeldBereik } from '../shared/profiel-slim-model';
import {
  aanbiederSleutelMetaOphalen,
  aanbiederSleutelsBewaren,
  aanbiederSleutelsOphalen,
  MS_UUID_RE,
  type AanbiederSleutelSet,
  type OAuthAanbiederMetSleutels,
} from './aanmeld-sleutels';
import { aanmeldVlagVoor, laatsteWegFout } from './aanmeld-wegen';
import { meldBeveiligingsWijziging } from './beveiliging-meldingen';
import { koppelingBewaren as githubKoppelingBewaren, verzegelVoor as githubVerzegelVoor, zegelPad as githubZegelPad } from './github-koppeling-opslag';
import { koppelBindingKlopt, koppelBindingVoorAanmaken, koppelBindingWissen, metBindingCookie } from './koppel-binding';
import { indexeerProfielSignalen, ipNaarPrefix, type SignaalInvoer } from './profiel-verwantschap';
import { plaatsingLezen, plaatsingOpslaan } from './telegram-aanmelden/plaatsing';
import {
  instellingen as tgInstellingen,
  koppelingenVanGebruiker as tgKoppelingenVan,
  vlagHoofdschakelaar as tgVlagAan,
} from './telegram-aanmelden/opslag';
import { botSleutel as kluisBotSleutel } from './telegram-aanmelden/sleutels';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown; params?: Record<string, string> };
type Resp = ReturnType<typeof json>;
const DIENSTEN = ['identity', 'hub', 'id', 'admin'] as const;

// ------------------------------------------------------------------------------------------------ opslagvormen
const KOPPELINGEN = 'aanmeld_koppelingen_v1';
const STATES = 'aanmeld_states_v1';
const ZELFTESTS = 'aanmeld_zelftest_v1';
const BELEID_TBL = 'aanmeld_aanbieder_beleid_v1';
const STATE_TTL_MS = 10 * 60 * 1000;
const TELEGRAM_VERS_SEC = 10 * 60;
const HTTP_LIMIET_MS = 10_000;

type KoppelRecord = { ownerUserId: string; aanbieder: string; subject: string; label: string; op: string; bereik?: GithubAanmeldBereik; handle?: string };
type StateRecord = {
  ownerUserId: string;
  aanbieder: string;
  stateHash: string;
  bindingHash: string;
  verifier: string;
  nonce: string;
  bereik?: GithubAanmeldBereik;
  meervoudig?: boolean;
  aangemaaktOp: number;
  verlooptOp: number;
  gebruiktOp: number;
};
type ZelftestRecord = { aanbieder: string; zelftest: 'ok' | 'fout'; details: string[]; op: string; doorUserId: string; code?: string };
type BeleidRecord = { aanbieder: string; voorGebruikers: boolean; op: string; doorUserId: string };

// ------------------------------------------------------------------------------------------------ kleine hulpjes (puur)
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const nu = (): string => new Date().toISOString();
const sha256hex = (v: string): string => createHash('sha256').update(v).digest('hex');
const b64url = (b: Buffer): string => b.toString('base64url');
const fout = (code: string, retryAfter = 0): never => {
  throw retryAfter > 0 ? Object.assign(new Error(code), { retryAfter }) : new Error(code);
};
const env = (naam: string): string => String(process.env[naam] ?? '').trim();

/** Ідентифікатор клієнта Apple із підтримкою синоніма AANMELD_APPLE_SERVICES_ID (UI-015B). */
const appleClientId = (): string => env('AANMELD_APPLE_CLIENT_ID') || env('AANMELD_APPLE_SERVICES_ID');

const sleutelAanwezig = (naam: string): boolean =>
  naam === 'AANMELD_APPLE_CLIENT_ID' ? appleClientId().length > 0 : env(naam).length > 0;
const sleutelsOntbreken = (a: AanmeldAanbieder): string[] => (a.vereist ?? []).filter((naam) => !sleutelAanwezig(naam));

async function sleutelsVoor(id: OAuthAanbiederMetSleutels): Promise<AanbiederSleutelSet> {
  const s = await aanbiederSleutelsOphalen(id).catch(() => ({ bron: null, clientId: '', clientSecret: '' } as AanbiederSleutelSet));
  if (id === 'apple' && !s.clientId && env('AANMELD_APPLE_SERVICES_ID')) {
    return { ...s, clientId: env('AANMELD_APPLE_SERVICES_ID') };
  }
  return s;
}

/** Валідація орендаря Microsoft (AANMELD_MICROSOFT_TENANT): common, consumers, organizations, UUID або чистий домен. */
const MS_DOMEIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function isGeldigeMicrosoftTenant(tenant: string): boolean {
  const t = String(tenant || '').trim();
  if (!t || t.length > 128) return false;
  const laag = t.toLowerCase();
  if (laag === 'common' || laag === 'consumers' || laag === 'organizations') return true;
  return MS_UUID_RE.test(t) || MS_DOMEIN_RE.test(t);
}

function microsoftTenant(): { tenant: string; geldig: boolean } {
  const ruw = env('AANMELD_MICROSOFT_TENANT');
  if (!ruw) return { tenant: 'common', geldig: true };
  if (isGeldigeMicrosoftTenant(ruw)) return { tenant: ruw, geldig: true };
  return { tenant: 'common', geldig: false };
}

async function fetchMetLimiet(url: string, init: RequestInit = {}, limietMs = HTTP_LIMIET_MS): Promise<Response | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), limietMs);
  try {
    return await globalThis.fetch(url, { ...init, signal: ctrl.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function telegramEffectieveSleutels(): Promise<{ token: string; naam: string; uitKluis: boolean }> {
  const envToken = env('AANMELD_TELEGRAM_BOT_TOKEN');
  const envNaam = env('AANMELD_TELEGRAM_BOT_NAAM');
  if (envToken || envNaam) return { token: envToken, naam: envNaam, uitKluis: false };
  if (!(await tgVlagAan().catch(() => false))) return { token: '', naam: '', uitKluis: false };
  const token = await kluisBotSleutel().catch(() => '');
  if (!token) return { token: '', naam: '', uitKluis: false };
  const inst = await tgInstellingen().catch(() => null);
  return { token, naam: inst?.botGebruikersnaam || 'MijnRuimte_Bot', uitKluis: true };
}

export async function sleutelsOntbrekenVoor(a: AanmeldAanbieder): Promise<string[]> {
  if (a.id === 'telegram') {
    const tg = await telegramEffectieveSleutels();
    const weg: string[] = [];
    if (!tg.token) weg.push('AANMELD_TELEGRAM_BOT_TOKEN');
    if (!tg.naam) weg.push('AANMELD_TELEGRAM_BOT_NAAM');
    return weg;
  }
  if (a.id === 'github' || a.id === 'microsoft' || a.id === 'discord' || a.id === 'apple') {
    const s = await sleutelsVoor(a.id);
    const weg: string[] = [];
    if (a.id === 'apple') {
      if (!s.clientId) weg.push('AANMELD_APPLE_CLIENT_ID');
      if (!s.teamId) weg.push('AANMELD_APPLE_TEAM_ID');
      if (!s.keyId) weg.push('AANMELD_APPLE_KEY_ID');
      if (!s.privateKey) weg.push('AANMELD_APPLE_PRIVATE_KEY');
      return weg;
    }
    const prefix = `AANMELD_${a.id.toUpperCase()}`;
    if (!s.clientId) weg.push(`${prefix}_CLIENT_ID`);
    if (!s.clientSecret) weg.push(`${prefix}_CLIENT_SECRET`);
    return weg;
  }
  return sleutelsOntbreken(a);
}

/**
 * Перевірка форми налаштованих секретів постачальника (UI-015B + AANMELD-001).
 * Ніколи не повертає значень секретів — виключно назву змінної та фіксоване двомовне або українське пояснення.
 */
export async function sleutelVormFouten(id: string): Promise<string[]> {
  const fouten: string[] = [];
  if (id === 'github') {
    const s = await sleutelsVoor('github');
    if (s.clientId && s.clientSecret && s.clientId === s.clientSecret) {
      fouten.push('AANMELD_GITHUB_CLIENT_ID: ідентифікатор клієнта збігається із секретом / Client-ID komt overeen met het geheim');
    }
    if (s.clientId && s.clientId.includes('~')) {
      fouten.push('AANMELD_GITHUB_CLIENT_ID: схоже на значення секрету / Lijkt op een geheime waarde');
    }
    if (s.clientId && s.clientId.length < 6) {
      fouten.push('AANMELD_GITHUB_CLIENT_ID: закороткий ідентифікатор застосунку');
    }
    if (s.clientSecret && s.clientSecret.length < 8) {
      fouten.push('AANMELD_GITHUB_CLIENT_SECRET: закороткий ключ');
    }
  } else if (id === 'microsoft') {
    const s = await sleutelsVoor('microsoft');
    const tenantRuw = env('AANMELD_MICROSOFT_TENANT') || s.tenant;
    if (tenantRuw && !isGeldigeMicrosoftTenant(tenantRuw)) {
      fouten.push('AANMELD_MICROSOFT_TENANT: недійсний формат орендаря (дозволено common, consumers, organizations, UUID або домен)');
    }
    if (s.clientId && s.clientSecret && s.clientId === s.clientSecret) {
      fouten.push('AANMELD_MICROSOFT_CLIENT_ID: Ідентифікатор клієнта (Application ID) збігається із секретом — вставте Application (client) ID, а не Value/Secret ID. / Client-ID komt overeen met het geheim — vul het Application (client) ID in, niet de geheime waarde.');
    }
    if (s.clientId && s.clientId.includes('~')) {
      fouten.push('AANMELD_MICROSOFT_CLIENT_ID: схоже на значення секрету (містить «~») — вставте Application (client) ID. / Lijkt op een geheime waarde (bevat «~») — vul het Application (client) ID in.');
    }
    if (!env('AANMELD_MICROSOFT_BASIS') && s.clientId && !MS_UUID_RE.test(s.clientId)) {
      fouten.push('AANMELD_MICROSOFT_CLIENT_ID: очікується UUID формату xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (Application (client) ID у Microsoft Entra). / Verwacht een UUID in het formaat xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (Application (client) ID in Microsoft Entra).');
    }
    if (s.clientSecret && s.clientSecret.length < 8) {
      fouten.push('AANMELD_MICROSOFT_CLIENT_SECRET: закороткий ключ');
    }
  } else if (id === 'discord') {
    const s = await sleutelsVoor('discord');
    if (s.clientId && s.clientSecret && s.clientId === s.clientSecret) {
      fouten.push('AANMELD_DISCORD_CLIENT_ID: ідентифікатор клієнта збігається із секретом / Client-ID komt overeen met het geheim');
    }
    if (s.clientId && s.clientId.includes('~')) {
      fouten.push('AANMELD_DISCORD_CLIENT_ID: схоже на значення секрету / Lijkt op een geheime waarde');
    }
    if (s.clientSecret && s.clientSecret.length < 8) {
      fouten.push('AANMELD_DISCORD_CLIENT_SECRET: закороткий ключ');
    }
  } else if (id === 'apple') {
    const s = await sleutelsVoor('apple');
    const team = s.teamId || '';
    if (team && !/^[A-Za-z0-9]{6,20}$/.test(team)) {
      fouten.push('AANMELD_APPLE_TEAM_ID: очікується 6–20 літер або цифр');
    }
    const kid = s.keyId || '';
    if (kid && !/^[A-Za-z0-9]{6,24}$/.test(kid)) {
      fouten.push('AANMELD_APPLE_KEY_ID: очікується 6–24 літери або цифри');
    }
    const pemRuw = s.privateKey || '';
    if (pemRuw) {
      const pem = pemRuw.replace(/\\n/g, '\n');
      const pkcs8Kop = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
      if (!pem.includes(pkcs8Kop)) {
        fouten.push('AANMELD_APPLE_PRIVATE_KEY: очікується ключ у форматі PKCS#8 PEM');
      } else {
        try {
          createPrivateKey(pem);
        } catch {
          fouten.push('AANMELD_APPLE_PRIVATE_KEY: приватний ключ PEM пошкоджений або не підтримується');
        }
      }
    }
  } else if (id === 'telegram') {
    const tg = await telegramEffectieveSleutels();
    if (tg.token && !/^\d{3,20}:[A-Za-z0-9_-]{20,}$/.test(tg.token)) {
      fouten.push('AANMELD_TELEGRAM_BOT_TOKEN: не схожий на ключ бота (123456:…)');
    }
    if (tg.naam && !/^[A-Za-z0-9_]{4,32}$/.test(tg.naam)) {
      fouten.push('AANMELD_TELEGRAM_BOT_NAAM: очікується 4–32 літери, цифри або _');
    }
  }
  return fouten;
}

/** Label maskeren vóór opslag: nooit het volledige adres/de volledige naam bewaren of tonen. */
export function maskLabel(ruw: string): string {
  const v = String(ruw || '').trim();
  if (!v) return '•••';
  const at = v.indexOf('@');
  if (at > 0) {
    const naam = v.slice(0, at);
    return `${naam.slice(0, 2)}…@${v.slice(at + 1)}`;
  }
  return v.length <= 4 ? `${v[0]}…` : `${v.slice(0, 2)}…${v.slice(-2)}`;
}

/** Terug-/redirectbasis: in productie het echte id-domein; in tests overschrijfbaar. Nooit uit het verzoek afgeleid. */
const terugBasis = (): string => env('AANMELD_TERUG_BASIS') || 'https://id.tarasevych.com';
const callbackUrl = (id: string): string => `${terugBasis()}/api/aanmeld/koppel/${id}/terug`;
export const aanmeldTerugBasis = terugBasis;
const paginaUrl = (q: string): string => `${terugBasis()}/aanmeldmethoden?koppel=${q}`;
const redirect = (naar: string): RouterResponse => ({
  statusCode: 302,
  headers: { Location: naar, 'Cache-Control': 'no-store' },
  body: '',
});

// ------------------------------------------------------------------------------------------------ aanbieder-contouren
const basisVan = (id: string, standaard: string): string => (env(`AANMELD_${id.toUpperCase()}_BASIS`) || standaard).replace(/\/+$/, '');
const GITHUB = () => {
  const b = basisVan('github', 'https://github.com');
  const api = (env('AANMELD_GITHUB_API_BASIS') || (b === 'https://github.com' ? 'https://api.github.com' : b)).replace(/\/+$/, '');
  return { authorize: `${b}/login/oauth/authorize`, token: `${b}/login/oauth/access_token`, user: `${api}/user`, emails: `${api}/user/emails` };
};
const MS = (tenantOverride?: string) => {
  const b = basisVan('microsoft', 'https://login.microsoftonline.com');
  const tenant = tenantOverride && isGeldigeMicrosoftTenant(tenantOverride) ? tenantOverride : microsoftTenant().tenant;
  return {
    authorize: `${b}/${tenant}/oauth2/v2.0/authorize`,
    token: `${b}/${tenant}/oauth2/v2.0/token`,
    jwks: `${b}/${tenant}/discovery/v2.0/keys`,
    issBasis: b,
    tenant,
  };
};
const DISCORD = () => {
  const b = basisVan('discord', 'https://discord.com');
  return { authorize: `${b}/oauth2/authorize`, token: `${b}/api/oauth2/token`, mij: `${b}/api/users/@me` };
};
const APPLE = () => {
  const b = basisVan('apple', 'https://appleid.apple.com');
  return { authorize: `${b}/auth/authorize`, token: `${b}/auth/token`, jwks: `${b}/auth/keys`, issBasis: b };
};

// ---- JWT-hulpjes zonder extra afhankelijkheden ----
type JwtDelen = { kop: Record<string, unknown>; inhoud: Record<string, unknown>; getekend: string; handtekening: Buffer };
function jwtLezen(token: string): JwtDelen {
  const delen = String(token || '').split('.');
  if (delen.length !== 3) fout('TOKEN_ONGELDIG');
  const lees = (s: string) => {
    try {
      return JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as Record<string, unknown>;
    } catch {
      return fout('TOKEN_ONGELDIG') as never;
    }
  };
  return { kop: lees(delen[0]), inhoud: lees(delen[1]), getekend: `${delen[0]}.${delen[1]}`, handtekening: Buffer.from(delen[2], 'base64url') };
}

/** Apple-clientgeheim: ES256-JWT uit de p8-sleutel van de eigenaar (TTL 5 minuten). */
export function appleClientSecret(nuMs = Date.now()): string {
  return appleClientSecretUitSleutels({
    clientId: appleClientId(),
    teamId: env('AANMELD_APPLE_TEAM_ID'),
    keyId: env('AANMELD_APPLE_KEY_ID'),
    privateKey: env('AANMELD_APPLE_PRIVATE_KEY'),
  }, nuMs);
}

function appleClientSecretUitSleutels(
  s: { clientId: string; teamId?: string; keyId?: string; privateKey?: string },
  nuMs = Date.now(),
): string {
  const sleutel = createPrivateKey(String(s.privateKey || '').replace(/\\n/g, '\n'));
  const kop = b64url(Buffer.from(JSON.stringify({ alg: 'ES256', kid: s.keyId || '' })));
  const inhoud = b64url(
    Buffer.from(
      JSON.stringify({
        iss: s.teamId || '',
        iat: Math.floor(nuMs / 1000),
        exp: Math.floor(nuMs / 1000) + 300,
        aud: 'https://appleid.apple.com',
        sub: s.clientId || '',
      }),
    ),
  );
  const handtekening = cryptoSign('sha256', Buffer.from(`${kop}.${inhoud}`), { key: sleutel, dsaEncoding: 'ieee-p1363' });
  return `${kop}.${inhoud}.${b64url(handtekening)}`;
}

export async function appleClientSecretAsync(nuMs = Date.now()): Promise<string> {
  const s = await sleutelsVoor('apple');
  return appleClientSecretUitSleutels(s, nuMs);
}

// Проміжне сховище JWKS (10 хв) з одноразовим примусовим оновленням при ротації kid (UI-015B).
const jwksCache = new Map<string, { op: number; sleutels: Array<Record<string, unknown>> }>();
export const _jwksCacheLeeg = (): void => jwksCache.clear();

async function laadJwks(url: string): Promise<Array<Record<string, unknown>>> {
  const r = await fetchMetLimiet(url, { headers: { accept: 'application/json' } });
  if (!r || !r.ok) fout('TOKEN_ONGELDIG');
  const data = (await r!.json().catch(() => null)) as { keys?: Array<Record<string, unknown>> } | null;
  const sleutels = Array.isArray(data?.keys) ? data!.keys! : [];
  jwksCache.set(url, { op: Date.now(), sleutels });
  return sleutels;
}

async function jwksSleutel(url: string, kid: string): Promise<KeyObject> {
  const c = jwksCache.get(url);
  const uitCache = Boolean(c && Date.now() - c.op < 10 * 60 * 1000);
  let sleutels = uitCache ? c!.sleutels : await laadJwks(url);
  const zoekJwk = (lijst: Array<Record<string, unknown>>) =>
    lijst.find((k) => String(k.kid || '') === kid) || (!kid && lijst.length === 1 ? lijst[0] : lijst.length === 1 && !lijst[0]?.kid ? lijst[0] : undefined);
  let jwk = zoekJwk(sleutels);
  if (!jwk && uitCache) {
    sleutels = await laadJwks(url);
    jwk = zoekJwk(sleutels);
  }
  if (!jwk) fout('TOKEN_ONGELDIG');
  try {
    return createPublicKey({ key: jwk as never, format: 'jwk' });
  } catch {
    return fout('TOKEN_ONGELDIG') as never;
  }
}

/** Перевірка id_token: підпис (RS256/ES256 через JWKS), iss, aud, azp, exp, iat, nbf та константно-часовий nonce. */
async function idTokenControle(
  token: string,
  o: { jwksUrl: string; issToegestaan: (iss: string) => boolean; aud: string; nonce: string },
): Promise<Record<string, unknown>> {
  const { kop, inhoud, getekend, handtekening } = jwtLezen(token);
  const alg = String(kop.alg || '');
  if (alg !== 'RS256' && alg !== 'ES256') fout('TOKEN_ONGELDIG');
  const sleutel = await jwksSleutel(o.jwksUrl, String(kop.kid || ''));
  const goed = cryptoVerify(
    'sha256',
    Buffer.from(getekend),
    alg === 'ES256' ? { key: sleutel, dsaEncoding: 'ieee-p1363' } : sleutel,
    handtekening,
  );
  if (!goed) fout('HANDTEKENING_ONGELDIG');
  if (!o.issToegestaan(String(inhoud.iss || ''))) fout('TOKEN_ONGELDIG');
  const aud = inhoud.aud;
  if (!(aud === o.aud || (Array.isArray(aud) && aud.includes(o.aud)))) fout('TOKEN_ONGELDIG');
  if (Array.isArray(aud) && aud.length > 1 && String(inhoud.azp || '') !== o.aud) fout('TOKEN_ONGELDIG');
  const nuSec = Math.floor(Date.now() / 1000);
  if (Number(inhoud.exp || 0) <= nuSec) fout('VERLOPEN');
  if (typeof inhoud.iat === 'number' && inhoud.iat - 60 > nuSec) fout('TOKEN_ONGELDIG');
  if (typeof inhoud.nbf === 'number' && inhoud.nbf - 60 > nuSec) fout('TOKEN_ONGELDIG');
  const sub = str(inhoud.sub);
  if (!sub || sub.length > 255) fout('TOKEN_ONGELDIG');
  if (o.nonce) {
    const gekregen = Buffer.from(String(inhoud.nonce || ''), 'utf8');
    const verwacht = Buffer.from(o.nonce, 'utf8');
    if (gekregen.length !== verwacht.length || !timingSafeEqual(gekregen, verwacht)) fout('STATE_ONGELDIG');
  }
  return inhoud;
}

// ------------------------------------------------------------------------------------------------ state (eenmalig, 10 min, browsergebonden)
async function stateNieuw(
  ownerUserId: string,
  aanbieder: string,
  opties: { bereik?: GithubAanmeldBereik; meervoudig?: boolean } = {},
): Promise<{ state: string; verifier: string; nonce: string; setCookie: string }> {
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const nonce = b64url(randomBytes(18));
  const stateHash = sha256hex(state);
  const binding = koppelBindingVoorAanmaken('koppel', stateHash, ownerUserId);
  const rij: StateRecord = {
    ownerUserId,
    aanbieder,
    stateHash,
    bindingHash: binding.bindingHash,
    verifier,
    nonce,
    ...(opties.bereik ? { bereik: opties.bereik } : {}),
    ...(opties.meervoudig ? { meervoudig: true } : {}),
    aangemaaktOp: Date.now(),
    verlooptOp: Date.now() + STATE_TTL_MS,
    gebruiktOp: 0,
  };
  await db.add(STATES, [rij as unknown as Record<string, unknown>]);
  return { state, verifier, nonce, setCookie: binding.setCookie };
}

async function stateInnemen(aanbieder: string, state: string, event: Record<string, unknown> | null | undefined): Promise<{ id: string } & StateRecord> {
  if (!state) fout('STATE_ONGELDIG');
  const { items } = await db.list<StateRecord>(STATES, { filter: { stateHash: sha256hex(state), aanbieder }, limit: 2 });
  const rij = (items as Array<{ id: string } & StateRecord>)[0];
  if (!rij) fout('STATE_ONGELDIG');
  if (rij.gebruiktOp) fout('STATE_ONGELDIG');
  const nuMs = Date.now();
  if (rij.verlooptOp <= nuMs) fout('VERLOPEN');
  if (!koppelBindingKlopt(event, 'koppel', rij.stateHash, rij.ownerUserId, rij.bindingHash)) fout('SESSIE_VEREIST');
  const claim = await getPool('systeem').query(
    `UPDATE app.records
        SET data = jsonb_set(data, '{gebruiktOp}', to_jsonb($3::bigint)),
            updated_at = now()
      WHERE id = $1
        AND tbl = $2
        AND COALESCE((data->>'gebruiktOp')::bigint, 0) = 0
        AND COALESCE((data->>'verlooptOp')::bigint, 0) > $3
    RETURNING id`,
    [rij.id, STATES, nuMs],
  );
  if (!claim.rowCount) fout('STATE_ONGELDIG');
  return rij;
}

// ------------------------------------------------------------------------------------------------ koppelingen en zelftest
type ExternOAuthId = 'github' | 'microsoft' | 'discord' | 'apple';

async function koppelingenVan(ownerUserId: string, aanbieder: string): Promise<Array<{ id: string } & KoppelRecord>> {
  const { items } = await db.list<KoppelRecord>(KOPPELINGEN, { filter: { ownerUserId, aanbieder }, limit: 50 });
  return (items as Array<{ id: string } & KoppelRecord>).sort((a, b) => String(b.op || '').localeCompare(String(a.op || '')));
}

async function koppelingVan(ownerUserId: string, aanbieder: string): Promise<({ id: string } & KoppelRecord) | null> {
  return (await koppelingenVan(ownerUserId, aanbieder))[0] || null;
}

async function koppelingVoorSubject(ownerUserId: string, aanbieder: string, subject: string): Promise<({ id: string } & KoppelRecord) | null> {
  const lijst = await koppelingenVan(ownerUserId, aanbieder);
  return lijst.find((x) => x.subject === subject) || null;
}

async function subjectBestaat(aanbieder: string, subject: string): Promise<boolean> {
  const { items } = await db.list<KoppelRecord>(KOPPELINGEN, { filter: { aanbieder, subject }, limit: 1 });
  return items.length > 0;
}

export async function koppelingEigenaren(aanbieder: string, subject: string): Promise<Array<{ ownerUserId: string; label: string; bereik?: GithubAanmeldBereik }>> {
  if (!aanbieder || !subject) return [];
  const { items } = await db.list<KoppelRecord>(KOPPELINGEN, { filter: { aanbieder, subject }, limit: 50 });
  const gezien = new Set<string>();
  const uit: Array<{ ownerUserId: string; label: string; bereik?: GithubAanmeldBereik }> = [];
  for (const r of items as Array<{ id: string } & KoppelRecord>) {
    if (!r.ownerUserId || gezien.has(r.ownerUserId)) continue;
    gezien.add(r.ownerUserId);
    uit.push({ ownerUserId: r.ownerUserId, label: r.label, ...(r.bereik ? { bereik: r.bereik } : {}) });
  }
  return uit;
}

export async function koppelingEigenaar(aanbieder: string, subject: string): Promise<string | null> {
  const lijst = await koppelingEigenaren(aanbieder, subject);
  return lijst.length === 1 ? lijst[0].ownerUserId : null;
}

export async function aanbiederBeleidMap(): Promise<Record<string, boolean>> {
  try {
    const { items } = await alsSysteem(() => db.list<BeleidRecord>(BELEID_TBL, { limit: 50 }));
    const uit: Record<string, boolean> = {};
    for (const r of items as Array<{ id: string } & BeleidRecord>) {
      if (r.aanbieder) uit[r.aanbieder] = r.voorGebruikers !== false;
    }
    return uit;
  } catch {
    return {};
  }
}

export async function isAanbiederVoorGebruikers(id: string): Promise<boolean> {
  const m = await aanbiederBeleidMap();
  return m[id] !== false;
}

async function aanbiederBeleidBewaren(aanbieder: string, voorGebruikers: boolean, doorUserId: string): Promise<void> {
  await alsSysteem(async () => {
    const { items } = await db.list<BeleidRecord>(BELEID_TBL, { filter: { aanbieder }, limit: 5 });
    const oud = (items as Array<{ id: string } & BeleidRecord>)[0];
    const record: BeleidRecord = { aanbieder, voorGebruikers, op: nu(), doorUserId };
    if (oud) await db.update(BELEID_TBL, [{ id: oud.id, record: record as unknown as Record<string, unknown> }]);
    else await db.add(BELEID_TBL, [record as unknown as Record<string, unknown>]);
  });
}

export async function externKlaar(id: ExternOAuthId): Promise<boolean> {
  const a = aanmeldAanbieder(id);
  if (!a || a.stand !== 'sleutels-nodig') return false;
  if (!(await isAanbiederVoorGebruikers(id))) return false;
  if ((await sleutelsOntbrekenVoor(a)).length) return false;
  if ((await sleutelVormFouten(id)).length) return false;
  return (await zelftestLaatste(id).catch(() => null))?.zelftest === 'ok';
}

export async function externAutoriseerUrl(
  id: ExternOAuthId,
  o: { state: string; challenge: string; nonce: string; bereik?: GithubAanmeldBereik },
): Promise<string> {
  const sleutelSet = await sleutelsVoor(id);
  const clientId = sleutelSet.clientId;
  const basis: Record<string, string> = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: callbackUrl(id),
    state: o.state,
    code_challenge: o.challenge,
    code_challenge_method: 'S256',
  };
  if (id === 'github') {
    return `${GITHUB().authorize}?${new URLSearchParams({
      ...basis,
      scope: githubScopesVoorBereik(o.bereik).join(' '),
    })}`;
  }
  if (id === 'microsoft') {
    const ms = MS(sleutelSet.tenant);
    return `${ms.authorize}?${new URLSearchParams({ ...basis, scope: 'openid profile email', nonce: o.nonce, response_mode: 'query' })}`;
  }
  return id === 'discord'
    ? `${DISCORD().authorize}?${new URLSearchParams({ ...basis, scope: 'identify email', prompt: 'consent' })}`
    : `${APPLE().authorize}?${new URLSearchParams({ ...basis, scope: 'name email', nonce: o.nonce, response_mode: 'form_post' })}`;
}

export async function externIdentiteit(
  id: ExternOAuthId,
  query: Record<string, string>,
  o: { verifier: string; nonce: string; bereik?: GithubAanmeldBereik },
): Promise<TerugUit> {
  if (str(query.error)) fout('TOKEN_ONGELDIG');
  return oauthTerug(id, query, { verifier: o.verifier, nonce: o.nonce, ...(o.bereik ? { bereik: o.bereik } : {}) } as StateRecord);
}

async function zelftestLaatste(aanbieder: string): Promise<({ id: string } & ZelftestRecord) | null> {
  const { items } = await alsSysteem(() => db.list<ZelftestRecord>(ZELFTESTS, { filter: { aanbieder }, limit: 5 }));
  const rijen = items as Array<{ id: string } & ZelftestRecord>;
  return rijen.sort((a, b) => String(b.op).localeCompare(String(a.op)))[0] || null;
}

async function zelftestBewaar(aanbieder: string, uit: Omit<ZelftestRecord, 'aanbieder'>): Promise<void> {
  const oud = await zelftestLaatste(aanbieder);
  const record: ZelftestRecord = { aanbieder, ...uit };
  await alsSysteem(async () => {
    if (oud) await db.update(ZELFTESTS, [{ id: oud.id, record: record as unknown as Record<string, unknown> }]);
    else await db.add(ZELFTESTS, [record as unknown as Record<string, unknown>]);
  });
}

/**
 * Самоперевірка лише в режимі читання: наявність і форма ключів + (за наявності AANMELD_<ID>_BASIS) звернення до публічних ключів.
 * Ніколи не містить значень секретів чи особистих даних.
 */
export async function zelftestUitvoeren(a: AanmeldAanbieder): Promise<{ zelftest: 'ok' | 'fout'; details: string[]; code?: string }> {
  const details: string[] = [];
  const weg = await sleutelsOntbrekenVoor(a);
  if (weg.length) return { zelftest: 'fout', details: [`відсутні ключі: ${weg.join(', ')}`] };
  const vorm = await sleutelVormFouten(a.id);
  if (vorm.length) return { zelftest: 'fout', details: vorm };
  const ping = async (url: string, verwacht: (status: number) => boolean, naam: string) => {
    const r = await fetchMetLimiet(url, { headers: { accept: 'application/json' } });
    if (r && verwacht(r.status)) details.push(`${naam}: досяжний (${r.status})`);
    else return fout('PING');
  };
  try {
    if (a.id === 'telegram') {
      const tg = await telegramEffectieveSleutels();
      if (!/^\d{3,20}:[A-Za-z0-9_-]{20,}$/.test(tg.token)) {
        return { zelftest: 'fout', details: ['AANMELD_TELEGRAM_BOT_TOKEN: не схожий на ключ бота (123456:…)'] };
      }
      if (!/^[A-Za-z0-9_]{4,32}$/.test(tg.naam)) {
        return { zelftest: 'fout', details: ['AANMELD_TELEGRAM_BOT_NAAM: 4–32 літер, цифр або _'] };
      }
      details.push('форма ключа і назви бота коректна; підпис перевіряється через HMAC-SHA256(sha256(sleutel))');
    } else if (a.id === 'apple') {
      const s = await sleutelsVoor('apple');
      const geheim = await appleClientSecretAsync();
      const { kop, getekend, handtekening } = jwtLezen(geheim);
      const publiek = createPublicKey(createPrivateKey(String(s.privateKey || '').replace(/\\n/g, '\n')));
      if (
        String(kop.alg) !== 'ES256' ||
        !cryptoVerify('sha256', Buffer.from(getekend), { key: publiek, dsaEncoding: 'ieee-p1363' }, handtekening)
      ) {
        return { zelftest: 'fout', details: ['пробний підпис ES256 не пройшов перевірку'] };
      }
      details.push('приватний ключ PKCS#8 читається; пробний ES256-JWT підписано й перевірено локально');
      if (env('AANMELD_APPLE_BASIS')) await ping(APPLE().jwks, (s2) => s2 === 200, 'публічні ключі Apple');
      else details.push('мережеву перевірку пропущено (без AANMELD_APPLE_BASIS)');
    } else if (a.id === 'github') {
      new URL(GITHUB().authorize);
      details.push('адреса авторизації GitHub OAuth2 + PKCE валідна; профіль і email перевіряються через /user');
      if (env('AANMELD_GITHUB_BASIS')) await ping(GITHUB().user, (st) => st === 401 || st === 403 || st === 200, 'маршрут /user');
      else details.push('мережеву перевірку пропущено (без AANMELD_GITHUB_BASIS)');
    } else if (a.id === 'microsoft') {
      const s = await sleutelsVoor('microsoft');
      const ms = MS(s.tenant);
      new URL(ms.authorize);
      details.push(`адреса авторизації (${ms.tenant}) валідна; id_token перевіряється підписом із JWKS`);
      if (env('AANMELD_MICROSOFT_BASIS')) {
        await ping(ms.jwks, (s2) => s2 === 200, 'публічні ключі JWKS');
      } else {
        await ping(ms.jwks, (s2) => s2 === 200, 'публічні ключі JWKS');
        const probeResp = await fetchMetLimiet(ms.token, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code: 'mijn-ruimte-controle',
            client_id: s.clientId,
            client_secret: s.clientSecret,
            redirect_uri: callbackUrl('microsoft'),
          }).toString(),
        });
        const probeData = probeResp ? ((await probeResp.json().catch(() => null)) as Record<string, unknown> | null) : null;
        if (!probeResp || !probeData) {
          return {
            zelftest: 'fout',
            code: 'ONBEREIKBAAR',
            details: [...details, 'login.microsoftonline.com не відповів на перевірку токена'],
          };
        }
        const errCode = str(probeData.error);
        const errDesc = str(probeData.error_description);
        const aad = (/AADSTS\d+/.exec(errDesc) || [''])[0];
        if (errCode === 'invalid_grant') {
          details.push('VERBINDING_OK: Microsoft Entra підтвердив пару Application (client) ID та секрет');
          return { zelftest: 'ok', code: 'VERBINDING_OK', details };
        }
        if (aad === 'AADSTS700016' || errCode === 'unauthorized_client') {
          return {
            zelftest: 'fout',
            code: 'MS_CLIENT_ONGELDIG',
            details: [
              ...details,
              `MS_CLIENT_ONGELDIG (${aad || errCode}): Application (client) ID не знайдено або не дозволено для орендаря ${ms.tenant}`,
            ],
          };
        }
        if (aad === 'AADSTS7000215' || aad === 'AADSTS7000222') {
          return {
            zelftest: 'fout',
            code: 'MS_SECRET_ONGELDIG',
            details: [
              ...details,
              `MS_SECRET_ONGELDIG (${aad}): невірне або прострочене значення секрету (вставте Value, а не Secret ID)`,
            ],
          };
        }
        if (aad === 'AADSTS50011') {
          return {
            zelftest: 'fout',
            code: 'MS_REDIRECT_MISMATCH',
            details: [
              ...details,
              `MS_REDIRECT_MISMATCH (${aad}): адреса повернення ${callbackUrl('microsoft')} не зареєстрована у Entra`,
            ],
          };
        }
        return {
          zelftest: 'fout',
          code: aad || errCode || 'MS_FOUT',
          details: [...details, `Помилка Entra: ${[errCode, aad].filter(Boolean).join(' ') || String(probeResp.status)}`],
        };
      }
    } else if (a.id === 'discord') {
      new URL(DISCORD().authorize);
      details.push('адреса авторизації валідна; особу підтверджує маршрут /users/@me');
      if (env('AANMELD_DISCORD_BASIS')) await ping(DISCORD().mij, (s) => s === 401 || s === 403, 'маршрут /users/@me (очікувано 401 без маркера доступу)');
      else details.push('мережеву перевірку пропущено (без AANMELD_DISCORD_BASIS)');
    } else {
      return { zelftest: 'fout', details: ['цей спосіб не має серверного контуру підключення'] };
    }
  } catch {
    return { zelftest: 'fout', details: [...details, 'перевірка не пройшла (значення секретів у журнал сервера не записуються)'] };
  }
  return { zelftest: 'ok', details };
}

// ------------------------------------------------------------------------------------------------ eenvoudige rate-limit (in-geheugen)
const START_LIMIET = 10;
const startTellingen = new Map<string, { vanaf: number; n: number }>();
function startToegestaan(userId: string, aanbieder: string): { ok: boolean; retryAfter: number } {
  const sleutel = `${userId}:${aanbieder}`;
  const slot = startTellingen.get(sleutel);
  const nuMs = Date.now();
  if (!slot || nuMs - slot.vanaf > 60 * 60 * 1000) {
    startTellingen.set(sleutel, { vanaf: nuMs, n: 1 });
    return { ok: true, retryAfter: 0 };
  }
  slot.n += 1;
  const retryAfter = Math.max(1, Math.ceil((slot.vanaf + 3_600_000 - nuMs) / 1000));
  return { ok: slot.n <= START_LIMIET, retryAfter };
}

// ------------------------------------------------------------------------------------------------ telegram-handtekening + replay-bescherming
const TELEGRAM_VELDEN = ['auth_date', 'first_name', 'id', 'last_name', 'photo_url', 'username'] as const;
export async function neemTelegramHashIn(hashHex: string, nuMs = Date.now()): Promise<boolean> {
  // Прибираємо прострочені записи захисту від повтору, щоб таблиця aanmeld_tg_replay_v1 не розросталася безмежно.
  await getPool('systeem')
    .query(`DELETE FROM app.records WHERE tbl = 'aanmeld_tg_replay_v1' AND COALESCE((data->>'verlooptOp')::bigint, 0) < $1`, [nuMs])
    .catch(() => undefined);
  const sleutel = `tg-replay:${sha256hex(hashHex)}`;
  const r = await getPool('systeem').query(
    `INSERT INTO app.records (tbl, id, data)
     VALUES ('aanmeld_tg_replay_v1', $1, $2::jsonb)
     ON CONFLICT (tbl, id) DO NOTHING
     RETURNING id`,
    [sleutel, JSON.stringify({ verlooptOp: nuMs + TELEGRAM_VERS_SEC * 1000 + 60_000 })],
  );
  return (r.rowCount || 0) > 0;
}

/** Перевірка підпису та свіжості вікна входу Telegram (відхиляє як застарілі > 10 хв, так і майбутні auth_date > +60 с). */
export function telegramControle(query: Record<string, string>, botToken: string): { ok: boolean; vers: boolean } {
  const regel = TELEGRAM_VELDEN.filter((k) => query[k] !== undefined && query[k] !== '')
    .map((k) => `${k}=${query[k]}`)
    .join('\n');
  const sleutel = createHash('sha256').update(botToken).digest();
  const verwacht = createHmac('sha256', sleutel).update(regel).digest('hex');
  const gekregen = String(query.hash || '');
  const bufA = Buffer.from(sha256hex(gekregen), 'utf8');
  const bufB = Buffer.from(sha256hex(verwacht), 'utf8');
  const ok = gekregen.length === verwacht.length && timingSafeEqual(bufA, bufB);
  const nuSec = Math.floor(Date.now() / 1000);
  const authDate = Number(query.auth_date || 0);
  const vers = Number.isFinite(authDate) && authDate > 0 && authDate - 60 <= nuSec && nuSec - authDate <= TELEGRAM_VERS_SEC;
  return { ok, vers };
}

// ------------------------------------------------------------------------------------------------ de callback-afhandeling per aanbieder
export type TerugUit = {
  subject: string;
  label: string;
  email?: string;
  emailVerified?: boolean;
  naam?: string;
  handle?: string;
  bereik?: GithubAanmeldBereik;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  refreshExpiresIn?: number;
  grantedScopes?: string[];
};
const MS_CONSUMERS_TID = '9188040d-6c67-4c5b-b112-36a304b66dad';

async function oauthTerug(id: ExternOAuthId, query: Record<string, string>, rij: StateRecord): Promise<TerugUit> {
  const code = str(query.code);
  if (!code) fout('TOKEN_ONGELDIG');
  const vorm = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const haal = async (url: string, body: string) => {
    const r = await fetchMetLimiet(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    });
    const data = r ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null;
    if (!r || !r.ok || !data) fout('TOKEN_ONGELDIG');
    return data!;
  };
  if (id === 'github') {
    const s = await sleutelsVoor('github');
    const gh = GITHUB();
    const t = await haal(
      gh.token,
      vorm({
        grant_type: 'authorization_code',
        code,
        redirect_uri: callbackUrl(id),
        client_id: s.clientId,
        client_secret: s.clientSecret,
        code_verifier: rij.verifier,
      }),
    );
    const toegang = str(t.access_token);
    if (!toegang) fout('TOKEN_ONGELDIG');
    const r = await fetchMetLimiet(gh.user, {
      headers: { authorization: `Bearer ${toegang}`, accept: 'application/json', 'user-agent': 'MijnRuimte-Auth' },
    });
    const mij = (r && r.ok ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null) ?? fout('TOKEN_ONGELDIG');
    const ghId = String(mij.id ?? '').trim();
    if (!ghId || !/^\d{1,25}$/.test(ghId)) fout('TOKEN_ONGELDIG');
    const login = str(mij.login).trim();
    let email = str(mij.email).trim().toLowerCase();
    let emailVerified = false;
    // Завжди звіряємо verified через /user/emails, а не довіряємо публічному полю /user.email.
    const er = await fetchMetLimiet(gh.emails, {
      headers: { authorization: `Bearer ${toegang}`, accept: 'application/json', 'user-agent': 'MijnRuimte-Auth' },
    });
    if (er && er.ok) {
      const lijst = (await er.json().catch(() => null)) as Array<{ email?: string; primary?: boolean; verified?: boolean }> | null;
      if (Array.isArray(lijst)) {
        const exact = email ? lijst.find((e) => String(e.email || '').trim().toLowerCase() === email && e.verified) : undefined;
        const primair = exact || lijst.find((e) => e.primary && e.verified) || lijst.find((e) => e.verified);
        if (primair?.email) {
          email = String(primair.email).trim().toLowerCase();
          emailVerified = true;
        }
      }
    }
    const grantedScopes = String(t.scope || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
    const bereik: GithubAanmeldBereik = grantedScopes.includes('repo') ? 'aanmelden-en-code' : (rij.bereik || 'alleen-aanmelden');
    return {
      subject: ghId,
      label: maskLabel(login ? `@${login}` : email || ghId),
      email,
      emailVerified,
      naam: str(mij.name).trim() || login,
      handle: login,
      bereik,
      accessToken: toegang,
      refreshToken: str(t.refresh_token),
      expiresIn: Number(t.expires_in || 0) || undefined,
      refreshExpiresIn: Number(t.refresh_token_expires_in || 0) || undefined,
      grantedScopes,
    };
  }
  if (id === 'microsoft') {
    const s = await sleutelsVoor('microsoft');
    const ms = MS(s.tenant);
    const t = await haal(
      ms.token,
      vorm({
        grant_type: 'authorization_code',
        code,
        redirect_uri: callbackUrl(id),
        client_id: s.clientId,
        client_secret: s.clientSecret,
        code_verifier: rij.verifier,
      }),
    );
    const inhoud = await idTokenControle(str(t.id_token), {
      jwksUrl: ms.jwks,
      issToegestaan: (iss) => {
        const tid = str(inhoudTid(t.id_token)).trim();
        return Boolean(tid && !/[\s/]/.test(tid) && iss === `${ms.issBasis}/${tid}/v2.0`);
      },
      aud: s.clientId,
      nonce: rij.nonce,
    });
    const tid = str(inhoud.tid).trim();
    if (!tid || /[\s/]/.test(tid)) fout('TOKEN_ONGELDIG');
    if (!env('AANMELD_MICROSOFT_BASIS')) {
      if (!MS_UUID_RE.test(tid)) fout('TOKEN_ONGELDIG');
      const ingesteld = ms.tenant.toLowerCase();
      if (ingesteld === 'consumers' && tid.toLowerCase() !== MS_CONSUMERS_TID) fout('TOKEN_ONGELDIG');
      if (ingesteld === 'organizations' && tid.toLowerCase() === MS_CONSUMERS_TID) fout('TOKEN_ONGELDIG');
      if (MS_UUID_RE.test(ingesteld) && tid.toLowerCase() !== ingesteld) fout('TOKEN_ONGELDIG');
    }
    const sub = str(inhoud.sub);
    const msEmail = (str(inhoud.email) || str(inhoud.preferred_username)).trim().toLowerCase();
    const isConsumers = tid.toLowerCase() === MS_CONSUMERS_TID;
    const emailVerified =
      inhoud.xms_edov === true ||
      inhoud.xms_edov === 1 ||
      inhoud.xms_edov === '1' ||
      String(inhoud.xms_edov ?? '').toLowerCase() === 'true' ||
      // Особисті облікові записи Microsoft (consumers) мають підтверджену адресу; для організаційних tenant вимагаємо xms_edov.
      (isConsumers && inhoud.xms_edov === undefined && Boolean(msEmail.includes('@')));
    return {
      subject: `${tid}:${sub}`,
      label: maskLabel(msEmail || sub),
      email: msEmail.includes('@') ? msEmail : undefined,
      emailVerified,
      naam: str(inhoud.name).trim() || undefined,
      handle: str(inhoud.preferred_username).trim() || undefined,
    };
  }
  if (id === 'apple') {
    const s = await sleutelsVoor('apple');
    const cid = s.clientId;
    const t = await haal(
      APPLE().token,
      vorm({
        grant_type: 'authorization_code',
        code,
        redirect_uri: callbackUrl(id),
        client_id: cid,
        client_secret: appleClientSecretUitSleutels(s),
        code_verifier: rij.verifier,
      }),
    );
    const inhoud = await idTokenControle(str(t.id_token), {
      jwksUrl: APPLE().jwks,
      issToegestaan: (iss) => iss === APPLE().issBasis || iss === 'https://appleid.apple.com',
      aud: cid,
      nonce: rij.nonce,
    });
    const sub = str(inhoud.sub);
    let appleNaam = '';
    if (query.user) {
      try {
        const uObj = JSON.parse(String(query.user)) as { name?: { firstName?: string; lastName?: string } };
        appleNaam = [uObj?.name?.firstName, uObj?.name?.lastName].filter(Boolean).join(' ').trim();
      } catch {
        /* необов’язкове поле лише при першому вході */
      }
    }
    const appleEmail = str(inhoud.email).trim().toLowerCase();
    return {
      subject: sub,
      label: appleEmail ? maskLabel(appleEmail) : `Apple ${maskLabel(sub)}`,
      email: appleEmail || undefined,
      emailVerified: inhoud.email_verified === true || inhoud.email_verified === 'true',
      naam: appleNaam || undefined,
    };
  }
  const s = await sleutelsVoor('discord');
  const t = await haal(
    DISCORD().token,
    vorm({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl(id),
      client_id: s.clientId,
      client_secret: s.clientSecret,
      code_verifier: rij.verifier,
    }),
  );
  if (typeof t.scope === 'string' && t.scope.length > 0 && !/(^|\s)identify(\s|$)/.test(t.scope)) {
    fout('TOKEN_ONGELDIG');
  }
  const toegang = str(t.access_token);
  if (!toegang) fout('TOKEN_ONGELDIG');
  const r = await fetchMetLimiet(DISCORD().mij, { headers: { authorization: `Bearer ${toegang}`, accept: 'application/json' } });
  const mij = (r && r.ok ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null) ?? fout('TOKEN_ONGELDIG');
  const discordId = str(mij.id);
  if (!discordId || discordId.length > 64) fout('TOKEN_ONGELDIG');
  if (!env('AANMELD_DISCORD_BASIS') && !/^\d{5,25}$/.test(discordId)) fout('TOKEN_ONGELDIG');
  return {
    subject: discordId,
    label: maskLabel(str(mij.global_name) || str(mij.username) || discordId),
    email: str(mij.email).trim().toLowerCase() || undefined,
    emailVerified: mij.verified === true,
    naam: str(mij.global_name).trim() || str(mij.username).trim() || undefined,
    handle: str(mij.username).trim() || undefined,
  };
}

/** Спільне збереження прив’язки, моста GitHub-коду (за вибором користувача) та сигналів спорідненості. */
export async function koppelingVoorProfielBewaren(o: {
  ownerUserId: string;
  aanbieder: string;
  uit: TerugUit;
  bereik?: GithubAanmeldBereik;
  meervoudig?: boolean;
  ip?: string;
}): Promise<{ ok: true; record: KoppelRecord; codeKluisGesloten?: boolean }> {
  const { ownerUserId, aanbieder, uit } = o;
  const nuOp = nu();
  const effBereik = aanbieder === 'github' ? (o.bereik || uit.bereik || 'alleen-aanmelden') : undefined;
  const bestaandZelfde = await koppelingVoorSubject(ownerUserId, aanbieder, uit.subject);
  let record: KoppelRecord;

  if (bestaandZelfde) {
    record = {
      ownerUserId,
      aanbieder,
      subject: uit.subject,
      label: uit.label,
      op: nuOp,
      ...(effBereik ? { bereik: effBereik } : {}),
      ...(uit.handle ? { handle: uit.handle } : {}),
    };
    await db.update(KOPPELINGEN, [{ id: bestaandZelfde.id, record: record as unknown as Record<string, unknown> }]);
  } else {
    record = {
      ownerUserId,
      aanbieder,
      subject: uit.subject,
      label: uit.label,
      op: nuOp,
      ...(effBereik ? { bereik: effBereik } : {}),
      ...(uit.handle ? { handle: uit.handle } : {}),
    };
    await db.add(KOPPELINGEN, [record as unknown as Record<string, unknown>]);
  }

  let codeKluisGesloten = false;
  if (aanbieder === 'github' && effBereik === 'aanmelden-en-code' && uit.accessToken) {
    try {
      const nuMs = Date.now();
      const verlooptOp = uit.expiresIn && uit.expiresIn > 0 ? nuMs + uit.expiresIn * 1000 : 0;
      await githubKoppelingBewaren(ownerUserId, 'oauth', {
        login: uit.handle || uit.label,
        scopes: uit.grantedScopes?.length ? uit.grantedScopes : [...githubScopesVoorBereik('aanmelden-en-code')],
        tokenZegel: await githubVerzegelVoor(uit.accessToken, ownerUserId, githubZegelPad('oauth', 'prive'), 'prive'),
        verversZegel: uit.refreshToken ? await githubVerzegelVoor(uit.refreshToken, ownerUserId, `${githubZegelPad('oauth', 'prive')}:verversen`, 'prive') : '',
        verlooptOp,
        verversVerlooptOp: uit.refreshExpiresIn && uit.refreshExpiresIn > 0 ? nuMs + uit.refreshExpiresIn * 1000 : 0,
      }, 'prive');
    } catch {
      codeKluisGesloten = true;
    }
  }

  const signalen: SignaalInvoer[] = [
    { soort: 'koppeling', waarde: `${aanbieder}:${uit.subject}`, labelMasker: `${aanbieder} ${uit.label}` },
    { soort: 'dienst', waarde: aanbieder, labelMasker: aanbieder },
  ];
  if (uit.email && uit.emailVerified !== false) signalen.push({ soort: 'email', waarde: uit.email, labelMasker: maskLabel(uit.email) });
  if (uit.naam) signalen.push({ soort: 'naam', waarde: uit.naam, labelMasker: maskLabel(uit.naam) });
  if (uit.handle) signalen.push({ soort: 'handle', waarde: uit.handle, labelMasker: maskLabel(uit.handle) });
  const pref = o.ip ? ipNaarPrefix(o.ip) : '';
  if (pref) signalen.push({ soort: 'ip_prefix', waarde: pref, labelMasker: 'локальна мережа' });
  await indexeerProfielSignalen(ownerUserId, signalen).catch(() => undefined);

  return { ok: true, record, ...(codeKluisGesloten ? { codeKluisGesloten: true } : {}) };
}

function inhoudTid(idToken: unknown): string {
  try {
    const delen = String(idToken || '').split('.');
    if (delen.length !== 3) return '';
    const obj = JSON.parse(Buffer.from(delen[1], 'base64url').toString('utf8')) as Record<string, unknown>;
    return str(obj.tid);
  } catch {
    return '';
  }
}

// ------------------------------------------------------------------------------------------------ знімок для accessSnapshot (UI-015A ↔ UI-015B)
export type AanbiederSnapshotKaart = {
  id: 'github' | 'microsoft' | 'apple' | 'discord' | 'telegram';
  status: 'actief' | 'gereed-om-te-koppelen' | 'niet-geconfigureerd' | 'uitgeschakeld';
  reden: { uk: string; nl: string };
  accountLabel?: string;
  gekoppeldOp?: string;
  koppelingen?: Array<{ subject: string; label: string; op: string; bereik?: string }>;
  actieKoppelUrl?: string;
  kanLosmaken: boolean;
  losmaakUrl: string;
  zelftest: 'ok' | 'fout' | 'niet-uitgevoerd';
  aanmeldenVoorGebruiker: boolean;
  voorGebruikers?: boolean;
  uitgeschakeldDoorBeheer?: boolean;
  ontbrekendeSleutels?: string[];
  vormFouten?: string[];
  bron?: string | null;
};

export async function aanbiedersVoorToegangsSnapshot(
  user: { id: string; email?: string; role?: string },
  admin: boolean,
): Promise<AanbiederSnapshotKaart[]> {
  const [externAan, tgVlag, beleid] = await Promise.all([
    aanmeldVlagVoor(user.id, 'aanmelden-extern'),
    tgVlagAan().catch(() => false),
    aanbiederBeleidMap(),
  ]);
  const githubAan = externAan && (await aanmeldVlagVoor(user.id, 'aanmelden-github-en-kluis-v1'));
  const isOwner = user.role === 'owner';
  const ids = ['github', 'microsoft', 'apple', 'discord', 'telegram'] as const;
  return Promise.all(
    ids.map(async (id): Promise<AanbiederSnapshotKaart> => {
      const a = aanmeldAanbieder(id)!;
      const voorGebruikers = beleid[id] !== false;
      const uitgeschakeldDoorBeheer = !voorGebruikers;
      const ontbrekend = await sleutelsOntbrekenVoor(a);
      const vorm = await sleutelVormFouten(id);
      const tg = id === 'telegram' ? await telegramEffectieveSleutels() : null;
      const sleutelMeta = id === 'telegram' ? null : await sleutelsVoor(id);
      const test = await zelftestLaatste(id).catch(() => null);
      const zelftest: 'ok' | 'fout' | 'niet-uitgevoerd' =
        vorm.length > 0
          ? 'fout'
          : (test?.zelftest ?? (tg?.uitKluis && tg.token && tg.naam ? 'ok' : 'niet-uitgevoerd'));
      const koppelingen = await koppelingenVan(user.id, id);
      const koppeling = koppelingen[0] || null;
      const tgActief = !koppeling && tg?.uitKluis ? (await tgKoppelingenVan(user.id).catch(() => []))[0] ?? null : null;
      const gekoppeld = koppeling
        ? { label: koppeling.label, op: koppeling.op }
        : tgActief
          ? {
              label: tgActief.gebruikersnaam ? `@${tgActief.gebruikersnaam}` : tgActief.telefoon || tgActief.telegram_id,
              op: new Date(tgActief.aangemaakt_op).toISOString(),
            }
          : null;
      const basisKlaar = ontbrekend.length === 0 && vorm.length === 0 && zelftest === 'ok';
      const klaar = basisKlaar && (voorGebruikers || isOwner);
      const kanLosmaken = gekoppeld ? (koppelingen.length > 1 || !(await laatsteWegFout(user, id))) : false;
      const status: AanbiederSnapshotKaart['status'] = gekoppeld
        ? 'actief'
        : uitgeschakeldDoorBeheer && !isOwner
          ? 'uitgeschakeld'
          : klaar
            ? 'gereed-om-te-koppelen'
            : 'niet-geconfigureerd';
      const reden = gekoppeld
        ? { uk: 'Підключено до вашого облікового запису', nl: 'Gekoppeld aan uw account' }
        : uitgeschakeldDoorBeheer && !isOwner
          ? { uk: 'Тимчасово вимкнено адміністратором', nl: 'Tijdelijk uitgeschakeld door de beheerder' }
          : klaar
            ? { uk: 'Готово до підключення', nl: 'Klaar om te koppelen' }
            : vorm.length > 0
              ? { uk: 'Помилка формату ключів постачальника на сервері', nl: 'Formaatfout in de aanbiedersleutels op de server' }
              : ontbrekend.length > 0
                ? { uk: 'Потрібні ключі постачальника на сервері', nl: 'Sleutels van de aanbieder op de server nodig' }
                : { uk: 'Очікує самоперевірки адміністратора', nl: 'Wacht op zelftest door de beheerder' };
      return {
        id,
        status,
        reden,
        ...(gekoppeld ? { accountLabel: gekoppeld.label, gekoppeldOp: gekoppeld.op } : {}),
        ...(koppelingen.length > 0 ? { koppelingen: koppelingen.map((k) => ({ subject: k.subject, label: k.label, op: k.op, ...(k.bereik ? { bereik: k.bereik } : {}) })) } : {}),
        ...(klaar ? { actieKoppelUrl: '/api/owner/aanmeld/vnext/start' } : {}),
        kanLosmaken,
        losmaakUrl: '/api/owner/aanmeld/vnext/ontkoppel',
        zelftest,
        aanmeldenVoorGebruiker: (id === 'telegram' ? tgVlag : id === 'github' ? githubAan : externAan) && voorGebruikers,
        voorGebruikers,
        uitgeschakeldDoorBeheer,
        ...(admin ? { ontbrekendeSleutels: ontbrekend, vormFouten: vorm, bron: sleutelMeta?.bron ?? (tg?.uitKluis ? 'kluis' : tg?.token ? 'omgeving' : null) } : {}),
      };
    }),
  );
}

// ------------------------------------------------------------------------------------------------ routes
export type KoppelOpties = {
  stepUp?: (ctx: unknown, auth: unknown) => Promise<Resp | null>;
  inloggen?: (rc: RouterContext, aanbieder: string, query: Record<string, string>) => Promise<RouterResponse | null>;
};

export function aanmeldKoppelRoutes(requireSession: RequireSession, opties: KoppelOpties = {}): Record<string, RouterMiddleware[]> {
  const stapOp = async (c: Ctx, auth: SessionOk): Promise<Resp | null> =>
    opties.stepUp ? opties.stepUp(c, auth) : error('STEP_UP_REQUIRED', 403);
  const route = (run: (ctx: Ctx, auth: SessionOk, d: Record<string, unknown>) => Promise<Resp>): RouterMiddleware[] => [
    (async (raw: unknown) => {
      const ctx = raw as unknown as Ctx;
      const auth = await requireSession(ctx.event, ctx.body);
      if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
      if (!(DIENSTEN as readonly string[]).includes(auth.service)) return error('OWNER_CLOUD_SESSION_REQUIRED', 403);
      if (!magEigenToegang(auth.user)) return error('ACCOUNT_NOT_APPROVED', 403);
      try {
        return await run(ctx, auth, (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>);
      } catch (err) {
        const code = String((err as Error)?.message || 'AANMELD_FOUT').slice(0, 80);
        const status =
          code === 'AANBIEDER_ONBEKEND' || code === 'KOPPELING_ONBEKEND'
            ? 404
            : code === 'RATE_LIMITED'
              ? 429
              : code === 'AANMELD_FOUT'
                ? 500
                : 400;
        const retryAfter = Number((err as { retryAfter?: unknown })?.retryAfter);
        return error(code, status, status === 429 && retryAfter > 0 ? { retryAfter } : undefined);
      }
    }) as unknown as RouterMiddleware,
  ];

  const zonderSleutelnamen = <T extends { sleutels: unknown[]; vormFouten?: string[] }>(s: T, beheer: boolean) =>
    beheer
      ? s
      : {
          ...s,
          sleutels: [],
          sleutelsCompleet: (s.sleutels as Array<{ aanwezig: boolean }>).every((x) => x.aanwezig) && !(s.vormFouten?.length),
          zelftestDetails: undefined,
          zelftestCode: undefined,
          vormFouten: undefined,
          clientId: undefined,
          tenant: undefined,
          heeftSecret: undefined,
          bron: undefined,
        };

  const statusVan = async (
    a: AanmeldAanbieder,
    userId: string,
    opts: { beheer?: boolean; isOwner?: boolean; voorGebruikers?: boolean } = {},
  ) => {
    const beheer = opts.beheer === true;
    const isOwner = opts.isOwner === true;
    const voorGebruikers = opts.voorGebruikers !== false;
    const uitgeschakeldDoorBeheer = a.stand === 'sleutels-nodig' ? !voorGebruikers : false;
    const tg = a.id === 'telegram' ? await telegramEffectieveSleutels() : null;
    const sleutelSet =
      a.id === 'github' || a.id === 'microsoft' || a.id === 'apple' || a.id === 'discord'
        ? await sleutelsVoor(a.id)
        : null;
    const sleutelMeta =
      beheer && (a.id === 'github' || a.id === 'microsoft' || a.id === 'apple' || a.id === 'discord')
        ? await aanbiederSleutelMetaOphalen(a.id)
        : null;
    const sleutels = (a.vereist ?? []).map((naam) => {
      if (tg) {
        return { naam, aanwezig: naam === 'AANMELD_TELEGRAM_BOT_TOKEN' ? !!tg.token : naam === 'AANMELD_TELEGRAM_BOT_NAAM' ? !!tg.naam : false };
      }
      if (sleutelSet) {
        if (naam.endsWith('_CLIENT_ID')) return { naam, aanwezig: !!sleutelSet.clientId };
        if (naam.endsWith('_CLIENT_SECRET')) return { naam, aanwezig: !!sleutelSet.clientSecret };
        if (naam === 'AANMELD_APPLE_TEAM_ID') return { naam, aanwezig: !!sleutelSet.teamId };
        if (naam === 'AANMELD_APPLE_KEY_ID') return { naam, aanwezig: !!sleutelSet.keyId };
        if (naam === 'AANMELD_APPLE_PRIVATE_KEY') return { naam, aanwezig: !!sleutelSet.privateKey };
      }
      return { naam, aanwezig: sleutelAanwezig(naam) };
    });
    const vorm = a.stand === 'sleutels-nodig' ? await sleutelVormFouten(a.id) : [];
    const test = a.stand === 'sleutels-nodig' ? await zelftestLaatste(a.id) : null;
    const koppelingen = await koppelingenVan(userId, a.id);
    const koppeling = koppelingen[0] || null;
    const tgActief = !koppeling && tg?.uitKluis ? (await tgKoppelingenVan(userId).catch(() => []))[0] ?? null : null;
    const zelftestStand =
      test?.zelftest ?? (tg?.uitKluis && tg.token && tg.naam && vorm.length === 0 ? 'ok' : 'niet-uitgevoerd');
    const basisKlaar =
      a.stand === 'sleutels-nodig' &&
      sleutels.length > 0 &&
      sleutels.every((s) => s.aanwezig) &&
      vorm.length === 0 &&
      zelftestStand === 'ok';
    return {
      id: a.id,
      stand: a.stand,
      sleutels,
      ...(vorm.length > 0 ? { vormFouten: vorm } : {}),
      zelftest: zelftestStand as 'ok' | 'fout' | 'niet-uitgevoerd',
      ...(test ? { zelftestOp: test.op, zelftestDetails: test.details.slice(0, 8), ...(test.code ? { zelftestCode: test.code } : {}) } : {}),
      voorGebruikers,
      uitgeschakeldDoorBeheer,
      klaarVoorKoppeling: basisKlaar && (voorGebruikers || isOwner),
      gekoppeld: koppeling
        ? { label: koppeling.label, op: koppeling.op, subject: koppeling.subject, ...(koppeling.bereik ? { bereik: koppeling.bereik } : {}) }
        : tgActief
          ? {
              label: tgActief.gebruikersnaam ? `@${tgActief.gebruikersnaam}` : tgActief.telefoon || tgActief.telegram_id,
              op: new Date(tgActief.aangemaakt_op).toISOString(),
            }
          : null,
      koppelingen: koppelingen.map((k) => ({ subject: k.subject, label: k.label, op: k.op, ...(k.bereik ? { bereik: k.bereik } : {}) })),
      ...(beheer && (sleutelSet || tg) ? { bron: sleutelSet ? sleutelSet.bron : (tg?.uitKluis ? 'kluis' : tg?.token ? 'omgeving' : null) } : {}),
      ...(beheer && sleutelMeta
        ? {
            clientId: sleutelMeta.clientId,
            ...(sleutelMeta.tenant !== undefined ? { tenant: sleutelMeta.tenant } : {}),
            heeftSecret: sleutelMeta.heeftSecret,
          }
        : {}),
    };
  };

  const paramsUitVerzoek = (rc: RouterContext): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(rc.query || {})) {
      if (typeof v === 'string') out[k] = v;
    }
    const rawBody = (rc as unknown as { body?: unknown }).body;
    if (typeof rawBody === 'string' && rawBody.includes('=')) {
      for (const [k, v] of new URLSearchParams(rawBody)) out[k] = v;
    } else if (rawBody && typeof rawBody === 'object') {
      for (const [k, v] of Object.entries(rawBody as Record<string, unknown>)) {
        if (typeof v === 'string') out[k] = v;
        else if (v && typeof v === 'object') out[k] = JSON.stringify(v);
      }
    }
    return out;
  };

  const terug: RouterMiddleware = async (rc: RouterContext): Promise<RouterResponse> => {
    const id = String(rc.params.aanbieder || '');
    const safeId = /^[a-z0-9_-]{1,32}$/i.test(id) ? id : 'onbekend';
    const a = aanmeldAanbieder(id);
    if (!a || a.stand !== 'sleutels-nodig') return redirect(paginaUrl(`${encodeURIComponent(safeId)}-fout&reden=AANBIEDER_ONBEKEND`));
    const q = paramsUitVerzoek(rc);
    if (opties.inloggen && id !== 'telegram') {
      const r = await opties.inloggen(rc, id, q).catch((err) => {
        console.warn('[aanmeld-koppel] inloggen callback fout:', (err as Error)?.message);
        return null;
      });
      if (r) return r;
    }
    let geclaimdeStateHash = '';
    const stuurTerug = (naar: string): RouterResponse =>
      geclaimdeStateHash ? metBindingCookie(redirect(naar), koppelBindingWissen('koppel', geclaimdeStateHash)) : redirect(naar);
    try {
      if (str(q.error)) fout('TOKEN_ONGELDIG');
      const rij = await stateInnemen(id, str(q.state), rc.event as unknown as Record<string, unknown>);
      geclaimdeStateHash = rij.stateHash;
      if ((await sleutelsOntbrekenVoor(a)).length) fout('SLEUTELS_ONTBREKEN');
      if ((await sleutelVormFouten(id)).length) fout('SLEUTELS_ONTBREKEN');
      let uit: TerugUit;
      if (id === 'telegram') {
        const tg = await telegramEffectieveSleutels();
        const c = telegramControle(q, tg.token);
        if (!c.ok) fout('HANDTEKENING_ONGELDIG');
        if (!c.vers) fout('VERLOPEN');
        const tgId = str(q.id);
        if (!/^\d{1,20}$/.test(tgId)) fout('TOKEN_ONGELDIG');
        if (!(await neemTelegramHashIn(str(q.hash)))) fout('STATE_ONGELDIG');
        uit = { subject: tgId, label: maskLabel(str(q.username) ? `@${str(q.username)}` : tgId) };
      } else {
        uit = await oauthTerug(id as ExternOAuthId, q, rij);
      }
      const zelfdeOpProfiel = await koppelingVoorSubject(rij.ownerUserId, id, uit.subject);
      if (!rij.meervoudig && (zelfdeOpProfiel || (await subjectBestaat(id, uit.subject)))) {
        await auditToevoegen({
          ownerId: rij.ownerUserId,
          actorId: rij.ownerUserId,
          action: 'aanmeld.koppeling',
          type: 'identity',
          result: 'denied',
          details: { aanbieder: id, reden: 'KOPPELING_BESTAAT' },
        }).catch(() => undefined);
        return stuurTerug(paginaUrl(`${id}-fout&reden=KOPPELING_BESTAAT`));
      }
      await koppelingVoorProfielBewaren({
        ownerUserId: rij.ownerUserId,
        aanbieder: id,
        uit,
        bereik: rij.bereik,
        meervoudig: rij.meervoudig,
      });
      await auditToevoegen({
        ownerId: rij.ownerUserId,
        actorId: rij.ownerUserId,
        action: 'aanmeld.koppeling',
        type: 'identity',
        result: 'ok',
        details: { aanbieder: id, label: uit.label, ...(rij.bereik ? { bereik: rij.bereik } : {}) },
      }).catch(() => undefined);
      await meldBeveiligingsWijziging(rij.ownerUserId, 'aanmeldmethode-gekoppeld', { aanbieder: id, label: uit.label });
      return stuurTerug(paginaUrl(`${id}-ok`));
    } catch (err) {
      const code = String((err as Error)?.message || 'AANMELD_FOUT').replace(/[^A-Z_]/g, '').slice(0, 40) || 'AANMELD_FOUT';
      return stuurTerug(paginaUrl(`${id}-fout&reden=${code}`));
    }
  };

  return {
    'POST /api/owner/aanmeld/vnext/aanbieders': route(async (_c, auth, d) => {
      const isOwner = auth.user.role === 'owner';
      const klantWeergave = d.weergave === 'klant';
      const beheer = (isOwner || auth.user.role === 'admin') && !klantWeergave;
      const beleid = await aanbiederBeleidMap();
      return json({
        aanbieders: await Promise.all(
          AANMELD_AANBIEDERS.map(async (a) =>
            zonderSleutelnamen(
              await statusVan(a, auth.user.id, {
                beheer,
                isOwner,
                voorGebruikers: beleid[a.id] !== false,
              }),
              beheer,
            ),
          ),
        ),
        koppelPad: '/api/aanmeld/koppel/:aanbieder/terug',
        admin: isOwner && !klantWeergave,
        kanBeheer: isOwner,
      });
    }),
    'POST /api/owner/aanmeld/vnext/aanbieders/:id/beleid': route(async (c, auth, d) => {
      if (!['admin', 'identity'].includes(auth.service)) return error('OWNER_ADMIN_SESSION_REQUIRED', 403);
      if (auth.user.role !== 'owner' || !isOwnerEmail(auth.user.email)) return error('ALLEEN_EIGENAAR', 403);
      {
        const stap = await stapOp(c, auth);
        if (stap) return stap;
      }
      const id = str(c.params?.id || d.id);
      const a = aanmeldAanbieder(id);
      if (!a || a.stand !== 'sleutels-nodig') return fout('AANBIEDER_ONBEKEND');
      const voorGebruikers = d.voorGebruikers === true;
      await aanbiederBeleidBewaren(a.id, voorGebruikers, auth.user.id);
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'owner.admin.sso-policy.updated',
        type: 'identity',
        result: 'ok',
        details: { aanbieder: a.id, voorGebruikers },
      }).catch(() => undefined);
      return json({ ok: true, id: a.id, voorGebruikers });
    }),
    'POST /api/owner/aanmeld/vnext/zelftest': route(async (_c, auth, d) => {
      if (auth.user.role !== 'owner' && auth.user.role !== 'admin') return error('ZELFTEST_ALLEEN_BEHEER', 403);
      const a = aanmeldAanbieder(str(d.id)) ?? fout('AANBIEDER_ONBEKEND');
      if (a.stand !== 'sleutels-nodig') fout('AANBIEDER_ONBEKEND');
      const uit = await zelftestUitvoeren(a);
      await zelftestBewaar(a.id, { ...uit, op: nu(), doorUserId: auth.user.id });
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'aanmeld.zelftest',
        type: 'identity',
        result: uit.zelftest === 'ok' ? 'ok' : 'failed',
        details: { aanbieder: a.id, details: uit.details.slice(0, 8) },
      }).catch(() => undefined);
      return json({ id: a.id, ...uit });
    }),
    'POST /api/owner/aanmeld/vnext/sleutels': route(async (c, auth, d) => {
      if (!['admin', 'identity'].includes(auth.service)) return error('OWNER_ADMIN_SESSION_REQUIRED', 403);
      if (auth.user.role !== 'owner' || !isOwnerEmail(auth.user.email)) return error('ALLEEN_EIGENAAR', 403);
      const id = str(d.id);
      if (!['github', 'microsoft', 'apple', 'discord'].includes(id)) fout('AANBIEDER_ONBEKEND');
      const a = aanmeldAanbieder(id)!;
      {
        const stap = await stapOp(c, auth);
        if (stap) return stap;
      }
      const bewaard = await aanbiederSleutelsBewaren(auth.user.id, {
        id: id as OAuthAanbiederMetSleutels,
        clientId: str(d.clientId),
        clientSecret: str(d.clientSecret),
        tenant: str(d.tenant) || undefined,
        teamId: str(d.teamId) || undefined,
        keyId: str(d.keyId) || undefined,
        privateKey: str(d.privateKey) || undefined,
        wis: d.wis === true,
      });
      const uit = await zelftestUitvoeren(a);
      await zelftestBewaar(a.id, { ...uit, op: nu(), doorUserId: auth.user.id });
      if (uit.zelftest === 'ok' && d.plaatsOpHoofd !== false && (id === 'github' || id === 'microsoft' || id === 'apple' || id === 'discord')) {
        const cur = await plaatsingLezen().catch(() => null);
        if (cur) {
          await plaatsingOpslaan(auth.user.id, {
            ...cur,
            plek: { ...cur.plek, [id]: d.plaatsOpHoofd === false ? 'andere' : 'hoofd' },
          }).catch(() => undefined);
        }
      }
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'owner.aanmelden.sleutels.opgeslagen',
        type: 'identity',
        result: uit.zelftest === 'ok' ? 'ok' : 'failed',
        details: { aanbieder: a.id, bron: bewaard.bron, wis: d.wis === true },
      }).catch(() => undefined);
      return json({ ok: true, id: a.id, bron: bewaard.bron, zelftest: uit.zelftest, details: uit.details });
    }),
    'POST /api/owner/aanmeld/vnext/start': route(async (c, auth, d) => {
      const a = aanmeldAanbieder(str(d.id)) ?? fout('AANBIEDER_ONBEKEND');
      if (a.stand !== 'sleutels-nodig') fout('AANBIEDER_ONBEKEND');
      if (!(await isAanbiederVoorGebruikers(a.id)) && auth.user.role !== 'owner') {
        return error('AANBIEDER_UITGESCHAKELD', 403);
      }
      {
        const stap = await stapOp(c, auth);
        if (stap) return stap;
      }
      if ((await sleutelsOntbrekenVoor(a)).length) fout('SLEUTELS_ONTBREKEN');
      const tg = a.id === 'telegram' ? await telegramEffectieveSleutels() : null;
      const test = await zelftestLaatste(a.id);
      if (test?.zelftest !== 'ok' && !tg?.uitKluis) fout('ZELFTEST_VEREIST');
      if ((await sleutelVormFouten(a.id)).length) fout('SLEUTELS_ONTBREKEN');
      const limiet = startToegestaan(auth.user.id, a.id);
      if (!limiet.ok) fout('RATE_LIMITED', limiet.retryAfter);
      const bereik: GithubAanmeldBereik | undefined =
        a.id === 'github'
          ? (d.bereik === 'aanmelden-en-code' ? 'aanmelden-en-code' : 'alleen-aanmelden')
          : undefined;
      const meervoudig = a.id === 'github' || (d.meervoudig === true && a.id !== 'telegram');
      const { state, verifier, nonce, setCookie } = await stateNieuw(auth.user.id, a.id, { bereik, meervoudig });
      const challenge = b64url(createHash('sha256').update(verifier).digest());
      if (a.id === 'telegram') {
        return metBindingCookie(
          json({
            id: a.id,
            widget: {
              bot: tg?.naam || env('AANMELD_TELEGRAM_BOT_NAAM'),
              authUrl: `${callbackUrl('telegram')}?state=${encodeURIComponent(state)}`,
            },
          }),
          setCookie,
        );
      }
      const url = await externAutoriseerUrl(a.id as ExternOAuthId, { state, challenge, nonce, bereik });
      return metBindingCookie(json({ id: a.id, url }), setCookie);
    }),
    'POST /api/owner/aanmeld/vnext/ontkoppel': route(async (c, auth, d) => {
      const a = aanmeldAanbieder(str(d.id)) ?? fout('AANBIEDER_ONBEKEND');
      const alleKoppelingen = await koppelingenVan(auth.user.id, a.id);
      const gekozenSubject = str(d.subject);
      const koppeling = (gekozenSubject ? alleKoppelingen.find((k) => k.subject === gekozenSubject) : alleKoppelingen[0]) ?? fout('KOPPELING_ONBEKEND');
      if (alleKoppelingen.length <= 1) {
        const blok = await laatsteWegFout(auth.user, a.id);
        if (blok) return error(blok, 409);
      }
      {
        const stap = await stapOp(c, auth);
        if (stap) return stap;
      }
      await db.delete(KOPPELINGEN, [koppeling.id]);
      if (a.id === 'github' && koppeling.bereik === 'aanmelden-en-code') {
        const { oauthOntkoppelen } = await import('./github-oauth');
        await oauthOntkoppelen(auth.user.id, 'prive').catch(() => undefined);
      }
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'aanmeld.ontkoppeling',
        type: 'identity',
        result: 'ok',
        details: { aanbieder: a.id, label: koppeling.label, subject: koppeling.subject },
      }).catch(() => undefined);
      await meldBeveiligingsWijziging(auth.user.id, 'aanmeldmethode-ontkoppeld', { aanbieder: a.naam || a.id });
      return json({ ok: true });
    }),
    'GET /api/aanmeld/koppel/:aanbieder/terug': [terug],
    'POST /api/aanmeld/koppel/:aanbieder/terug': [terug],
  };
}
