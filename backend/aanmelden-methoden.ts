// IDENTITEIT-015 (крок «aanmelden», етап 3.5–3.7 плану): вхід БЕЗ Google — ключем доступу, паролем і через прив'язаний
// Microsoft/Discord/Apple. Aanmelden zonder Google: toegangssleutel, wachtwoord en gekoppelde Microsoft/Discord/Apple.
//
// Один механізм сеансу. Кожен шлях спершу створює ТУ САМУ транзакцію входу, що й Google/Telegram (owner_auth_transactions_v1,
// бінд-кукі цього браузера й вкладки — backend/aanmeld-binding.ts), а після перевірки особи завершує її тим самим
// ownerCompletePrimaryRedirect (backend/index.ts передає start/voltooien як залежності). Свого сеансового коду тут немає.
//
// Правила, однакові для всіх шляхів:
//   • прапорець на кожен шлях (aanmelden-passkey / -wachtwoord / -extern, типово «Тільки я»). Кнопка на сторінці входу є, коли
//     прапорець комусь увімкнено (vlagPubliek); сеанс видається лише людині, якій він увімкнений (vlagAan) — інакше чесна відмова
//     METHODE_NIET_VOOR_U без сеансу, з аудитом;
//   • одноразовість: виклик (challenge) / state живе 5–10 хв у app.aanmeld_uitdagingen (міграція 0275) і забирається атомарно;
//     повторне «Завершити» з тим самим викликом — UITDAGING_ONGELDIG, другого сеансу немає;
//   • ліміти: на IP (rateLimit); блокування спроб на пару «адреса + IP» (pogingReserveren у verifyPasswordLogin) і, для пароля,
//     ЗАГАЛЬНА межа на адресу незалежно від IP (WACHTWOORD_PER_ADRES за годину) — пул адрес більше не дає необмежених вгадувань;
//   • аудит (aanmelden.<шлях>) і сповіщення людині (access_method_login) про кожен успішний вхід без Google;
//   • другий чинник: ключ доступу з перевіркою користувача (UV) сам є двома чинниками; пароль із TOTP чи кодом відновлення —
//     також. Тоді ворота «другий чинник обов'язковий» (backend/tweede-factor-poort.ts) для цього входу одразу відчинені.
//   • захист від блокування: робочі шляхи людини реєструються в backend/aanmeld-wegen.ts (registreerExtraWegen), і сторінка
//     розміщення (werkendeMethoden) рахує лише ті способи, що справді видають сеанс.
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import * as kern from '../deploy/goedkeuring/webauthn-kern.mjs';
import { json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse } from '../server/platform/router';
import { limietSleutel } from '../shared/ip-limiet';
import type { MethodeId as AanmeldMethodeId } from '../shared/aanmeld-plaatsing/plaatsing';
import type { GithubAanmeldBereik } from '../shared/profiel-slim-model';
import { SERVICE_HOSTS } from './uitrol-identiteit';
import {
  aanmeldTerugBasis,
  externAutoriseerUrl,
  externIdentiteit,
  externKlaar,
  isAanbiederVoorGebruikers,
  koppelingEigenaar,
  koppelingEigenaren,
  koppelingVoorProfielBewaren,
  maskLabel,
  type TerugUit,
} from './aanmeld-koppel';
import { aanbiederSleutelsOphalen, MS_UUID_RE } from './aanmeld-sleutels';
import { registreerExtraWegen } from './aanmeld-wegen';
import { meld } from './melder';
import { indexeerProfielSignalen, raaktProfielActief } from './profiel-verwantschap';
import { gebruikVastleggen } from './toegang-context';
import { verifyPasswordLogin } from './toegangslaag';
import { gebruikerHandle, passkeyAantal, passkeyRp } from './toegangssleutels';
import { tweedeFactorVastleggen } from './tweede-factor-poort';
import { registreerExtraWerkend } from './telegram-aanmelden/plaatsing';
import { aanmeldTokenGebruiken, naPasskeyAanmelding, naWachtwoordAanmelding } from './sleutelkluis-aanmelden';
import { SleutelkluisFout } from './sleutelkluis';
import { AANMELD_PRF_ZOUT } from '../shared/sleutelkluis';
import { EMAIL_CODE_VLAG, isEmailAdresBevestigdVoorAanmelden, leesEmailKanaalGereedheid } from './email-bevestiging-kern';

export type Weg = 'passkey' | 'password' | 'email_code' | 'github' | 'microsoft' | 'discord' | 'apple';
type Extern = 'github' | 'microsoft' | 'discord' | 'apple';
const EXTERN: readonly Extern[] = ['github', 'microsoft', 'discord', 'apple'];
export const WEG_VLAG: Readonly<Record<Weg, string>> = Object.freeze({
  passkey: 'aanmelden-passkey',
  password: 'aanmelden-wachtwoord',
  email_code: EMAIL_CODE_VLAG,
  github: 'aanmelden-github-en-kluis-v1',
  microsoft: 'aanmelden-extern',
  discord: 'aanmelden-extern',
  apple: 'aanmelden-extern',
});
const WEG_NAAM: Readonly<Record<Weg, readonly [string, string]>> = Object.freeze({
  passkey: ['ключ доступу', 'toegangssleutel'],
  password: ['пароль', 'wachtwoord'],
  email_code: ['електронна пошта', 'e-mailcode'],
  github: ['GitHub', 'GitHub'],
  microsoft: ['Microsoft', 'Microsoft'],
  discord: ['Discord', 'Discord'],
  apple: ['Apple', 'Apple'],
});
/** Скільки живе виклик/state. Hoelang een uitdaging of state geldt. */
export const UITDAGING_MS = 5 * 60 * 1000;
/** IDENTITEIT-015 (herstel): спроб входу паролем на одну адресу за годину з усіх IP разом. / Pogingen per e-mailadres per uur. */
export const WACHTWOORD_PER_ADRES = 20;
export const EXTERN_STATE_MS = 10 * 60 * 1000;

export type AanmeldWegDeps = {
  start: (rc: RouterContext, o: { tab: string; locale: 'uk' | 'nl'; remember: boolean; intent?: 'login' | 'replace-tab'; returnTo?: string; sourceOrigin?: string }, methode: Weg) => Promise<{ transactieId: string; setCookie: string } | { fout: string }>;
  afbreken?: (transactieId: string) => Promise<unknown>;
  bindingKlopt: (rc: RouterContext, transactieId: string, methode: Weg) => Promise<boolean>;
  voltooien: (rc: RouterContext, o: { transactieId: string; userId: string; methode: Weg }) => Promise<{ antwoord: RouterResponse; sessieId: string }>;
  terugAdres?: (transactieId: string) => Promise<string>;
  /** Прапорець для конкретної людини (backend/index.ts → flagsBerekenen). */
  vlagAan: (userId: string, sleutel: string) => Promise<boolean>;
  /** Чи прапорець увімкнено хоч комусь (головний вимикач + аудиторія) — тоді кнопка на сторінці входу є. */
  vlagPubliek: (sleutel: string) => Promise<boolean>;
  /** Пошук споріднених облікових записів і створення нового профілю при зовнішній реєстрації без тихого автозлиття. */
  nieuwExternProfiel?: (rc: RouterContext, o: { aanbieder: Extern; subject: string; email?: string; emailVerified?: boolean; naam?: string }) => Promise<{ userId: string; status: string } | { fout: string }>;
  zoekGelijkenOpEmail?: (email: string) => Promise<Array<{ userId: string; labelMasker: string }>>;
  profielSamenvatting?: (userIds: string[]) => Promise<Array<{ userId: string; naamMasker: string; emailMasker: string; status: string }>>;
};

// ------------------------------------------------------------------------------------------------ дрібниці
const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const lichaam = (rc: RouterContext): Record<string, unknown> => (rc.body && typeof rc.body === 'object' ? rc.body as Record<string, unknown> : {});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const B64U = /^[A-Za-z0-9_-]+$/;
const sys = () => getPool('systeem');
const fout = (code: string, status = 400, extra: Record<string, unknown> = {}): RouterResponse => {
  const r = json({ ok: false, error: code, reasonCode: code, sessionCreated: false, ...extra }, status);
  if (status === 429 && Number(extra.retryAfter) > 0) r.headers['Retry-After'] = String(Math.ceil(Number(extra.retryAfter)));
  return r;
};
// У продакшені cloudflared підключається до 127.0.0.1:8080 (deploy/cloudflared-config.yml, server/start.ts:186).
// Додаткові IP або IPv4-підмережі проксі/Docker-мосту можна задати через TRUSTED_PROXY_IPS (через кому).
const DEFAULT_TRUSTED_PROXY_IPS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const ipv4NaarInt = (ip: string): number | null => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.replace(/^::ffff:/, ''));
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
};
export const isTrustedProxyIp = (ip: string): boolean => {
  const norm = ip.trim().toLowerCase().replace(/^::ffff:/, '');
  if (!norm) return false;
  const extra = String(process.env.TRUSTED_PROXY_IPS || '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const entries = [...DEFAULT_TRUSTED_PROXY_IPS, ...extra];
  const ipNum = ipv4NaarInt(norm);
  for (const entry of entries) {
    const cleanEntry = entry.replace(/^::ffff:/, '');
    if (cleanEntry === norm) return true;
    if (cleanEntry.includes('/') && ipNum !== null) {
      const parts = cleanEntry.split('/');
      // Сувора перевірка CIDR: рівно 2 частини, префікс 1–2 цифри, діапазон /1../32 (заборонено /0 і порожній префікс).
      if (parts.length === 2 && /^\d{1,2}$/.test(parts[1])) {
        const bits = Number(parts[1]);
        const baseNum = ipv4NaarInt(parts[0]);
        if (baseNum !== null && bits >= 1 && bits <= 32) {
          const mask = (0xffffffff << (32 - bits)) >>> 0;
          if ((ipNum & mask) === (baseNum & mask)) return true;
        }
      }
    }
  }
  return false;
};
const headerLower = (rc: RouterContext, name: string): string => {
  const h = ((rc.event as unknown as { headers?: Record<string, unknown> }).headers || {});
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() === name) return String(v ?? '').trim();
  }
  return '';
};
export const ipVan = (rc: RouterContext): string => {
  const sourceIp = String(
    (rc.event as unknown as { requestContext?: { http?: { sourceIp?: string } } }).requestContext?.http?.sourceIp || '',
  ).trim().toLowerCase();
  if (isTrustedProxyIp(sourceIp)) {
    const cfIp = headerLower(rc, 'cf-connecting-ip');
    if (cfIp) return limietSleutel(cfIp) || 'onbekend';
    const xff = headerLower(rc, 'x-forwarded-for')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Останній (найправіший) IP, доданий довіреним проксі, а не перший клієнтський.
    const rightMost = xff.length ? xff[xff.length - 1] : '';
    if (rightMost) return limietSleutel(rightMost) || 'onbekend';
  }
  return limietSleutel(sourceIp) || 'onbekend';
};
const audit = (userId: string | null, action: string, result: string, details: Record<string, unknown> = {}) =>
  auditToevoegen({ ownerId: userId || 'anonymous', actorId: userId || 'anonymous', action, type: 'identity', result, details, service: 'identity' }).catch(() => undefined);
const ipLimiet = async (rc: RouterContext, emmer: string, max: number): Promise<RouterResponse | null> => {
  const r = await rateLimit(`aanmelden-${emmer}:${ipVan(rc)}`, max, 600);
  return r.ok ? null : fout('RATE_LIMITED', 429, { retryAfter: r.retryAfter });
};
const sessieIds = (s: string) => s.split('|').map((x) => x.replace(/^[at]:/, '')).filter(Boolean);

// ------------------------------------------------------------------------------------------------ виклики (app.aanmeld_uitdagingen)
async function uitdagingBewaren(o: { soort: 'passkey' | 'wachtwoord' | 'extern' | 'extern_keuze'; aanbieder?: string; sleutel: string; transactieId: string; uitdaging?: string; verifier?: string; nonce?: string; ms: number }): Promise<string> {
  await sys().query("DELETE FROM app.aanmeld_uitdagingen WHERE verloopt_op < now() - interval '1 day'").catch(() => undefined);
  const r = await sys().query(`INSERT INTO app.aanmeld_uitdagingen (soort, aanbieder, sleutel_hash, transactie_id, uitdaging, verifier, nonce, verloopt_op)
    VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8)) RETURNING id`,
  [o.soort, o.aanbieder || '', sha(o.sleutel), o.transactieId, o.uitdaging || '', o.verifier || '', o.nonce || '', o.ms / 1000]);
  return String(r.rows[0].id);
}
type UitdagingRij = { id: string; transactie_id: string; uitdaging: string; verifier: string; nonce: string; aanbieder: string };
async function uitdagingInzien(soort: string, sleutel: string): Promise<UitdagingRij | null> {
  const r = await sys().query(
    `SELECT id, transactie_id, uitdaging, verifier, nonce, aanbieder FROM app.aanmeld_uitdagingen
      WHERE sleutel_hash = $1 AND soort = $2 AND gebruikt_op IS NULL AND verloopt_op > now()`,
    [sha(sleutel), soort],
  );
  return (r.rows[0] as UitdagingRij | undefined) || null;
}
/** Атомарно й одноразово: друга спроба з тим самим викликом нічого не отримує. */
async function uitdagingInnemen(soort: string, sleutel: string, aanbieder = ''): Promise<UitdagingRij | null> {
  const r = await sys().query(`UPDATE app.aanmeld_uitdagingen SET gebruikt_op = now()
     WHERE sleutel_hash = $1 AND soort = $2 AND ($3 = '' OR aanbieder = $3) AND gebruikt_op IS NULL AND verloopt_op > now()
     RETURNING id, transactie_id, uitdaging, verifier, nonce, aanbieder`, [sha(sleutel), soort, aanbieder]);
  return (r.rows[0] as UitdagingRij | undefined) || null;
}
/** Чи є (ще не використаний) запис — щоб зворотний виклик Microsoft/Discord/Apple/GitHub відрізнив вхід від прив'язки. */
async function uitdagingBestaat(soort: string, sleutel: string, aanbieder: string): Promise<boolean> {
  const r = await sys().query('SELECT 1 FROM app.aanmeld_uitdagingen WHERE sleutel_hash = $1 AND soort = $2 AND aanbieder = $3', [sha(sleutel), soort, aanbieder]);
  return (r.rowCount || 0) > 0;
}

const devEphemeralKey = randomBytes(32); // випадковий ключ на процес, ніколи не захардкоджений
export function externKeuzeSleutel(): Buffer {
  const bron = String(process.env.SESSION_SECRET || '').trim();
  if (!bron) {
    if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging') {
      throw new Error('EXTERN_KEUZE_SLEUTEL_ONTBREEKT');
    }
    return devEphemeralKey;
  }
  return createHash('sha256').update(`extern-keuze:${bron}`).digest();
}

const EXTERN_KEUZE_TBL = 'aanmeld_extern_keuzes_v1';

async function externKeuzeBewaren(o: {
  sleutel: string;
  aanbieder: string;
  transactieId: string;
  pakket: ExternKeuzePayload;
  ms: number;
}): Promise<void> {
  const nu = Date.now();
  await sys()
    .query(`DELETE FROM app.records WHERE tbl = $1 AND COALESCE((data->>'verlooptOp')::bigint, 0) < $2`, [EXTERN_KEUZE_TBL, nu - 3_600_000])
    .catch(() => undefined);
  await sys().query(
    `INSERT INTO app.records (tbl, id, data) VALUES ($1, $2, $3::jsonb)`,
    [
      EXTERN_KEUZE_TBL,
      randomUUID(),
      JSON.stringify({
        keuzeHash: sha(o.sleutel),
        aanbieder: o.aanbieder,
        transactieId: o.transactieId,
        pakket: zegelKeuze(o.pakket),
        verlooptOp: nu + o.ms,
        gebruiktOp: 0,
      }),
    ],
  );
}

async function externKeuzeInzien(sleutel: string): Promise<{ aanbieder: string; transactie_id: string; pakket: ExternKeuzePayload } | null> {
  const nu = Date.now();
  const r = await sys().query(
    `SELECT data FROM app.records
      WHERE tbl = $1 AND data->>'keuzeHash' = $2
        AND COALESCE((data->>'gebruiktOp')::bigint, 0) = 0
        AND COALESCE((data->>'verlooptOp')::bigint, 0) > $3
      LIMIT 1`,
    [EXTERN_KEUZE_TBL, sha(sleutel), nu],
  );
  const d = r.rows[0]?.data as { aanbieder?: string; transactieId?: string; pakket?: string } | undefined;
  const pakket = d?.pakket ? ontzegelKeuze<ExternKeuzePayload>(d.pakket) : null;
  if (!d?.aanbieder || !d?.transactieId || !pakket) return null;
  return { aanbieder: d.aanbieder, transactie_id: d.transactieId, pakket };
}

async function externKeuzeInnemen(sleutel: string): Promise<{ aanbieder: string; transactie_id: string; pakket: ExternKeuzePayload } | null> {
  const nu = Date.now();
  const r = await sys().query(
    `UPDATE app.records
        SET data = jsonb_set(data, '{gebruiktOp}', to_jsonb($3::bigint)), updated_at = now()
      WHERE tbl = $1 AND data->>'keuzeHash' = $2
        AND COALESCE((data->>'gebruiktOp')::bigint, 0) = 0
        AND COALESCE((data->>'verlooptOp')::bigint, 0) > $3
      RETURNING data`,
    [EXTERN_KEUZE_TBL, sha(sleutel), nu],
  );
  const d = r.rows[0]?.data as { aanbieder?: string; transactieId?: string; pakket?: string } | undefined;
  const pakket = d?.pakket ? ontzegelKeuze<ExternKeuzePayload>(d.pakket) : null;
  if (!d?.aanbieder || !d?.transactieId || !pakket) return null;
  return { aanbieder: d.aanbieder, transactie_id: d.transactieId, pakket };
}

function zegelKeuze(obj: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', externKeuzeSleutel(), iv);
  cipher.setAAD(Buffer.from('aanmelden-extern-keuze-v1', 'utf8'));
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${ct.toString('base64url')}.${tag.toString('base64url')}`;
}

function ontzegelKeuze<T>(pak: string): T | null {
  try {
    const delen = String(pak || '').split('.');
    if (delen.length !== 3) return null;
    const [ivB, ctB, tagB] = delen;
    if (!ivB || !ctB || !tagB) return null;
    const iv = Buffer.from(ivB, 'base64url');
    const tag = Buffer.from(tagB, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const dec = createDecipheriv('aes-256-gcm', externKeuzeSleutel(), iv, { authTagLength: 16 });
    dec.setAAD(Buffer.from('aanmelden-extern-keuze-v1', 'utf8'));
    dec.setAuthTag(tag);
    const raw = Buffer.concat([dec.update(Buffer.from(ctB, 'base64url')), dec.final()]).toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------------------------ шляхи цієї людини (захист від блокування)
/** Робочі шляхи входу людини, крім Google і пароля (їх рахує toegangslaag): ключ доступу, прив'язані GitHub/Microsoft/Discord/Apple. */
export async function extraWegenVoor(deps: Pick<AanmeldWegDeps, 'vlagAan'>, userId: string, zonder?: string): Promise<string[]> {
  const uit: string[] = [];
  if (zonder !== 'passkey' && (await deps.vlagAan(userId, WEG_VLAG.passkey).catch(() => false)) && (await passkeyAantal(userId)) > 0) uit.push('passkey');
  if (zonder !== 'telegram' && (await deps.vlagAan(userId, 'telegram-aanmelden-v1').catch(() => false))) {
    const tg = await sys().query("SELECT 1 FROM app.tg_koppelingen WHERE user_id = $1 AND stand = 'actief' AND 'aanmelden' = ANY(rechten) LIMIT 1", [userId]).catch(() => ({ rowCount: 0 }));
    if ((tg.rowCount || 0) > 0) uit.push('telegram');
  }
  if (zonder !== 'email_code' && (await deps.vlagAan(userId, WEG_VLAG.email_code).catch(() => false))) {
    const kanaal = await leesEmailKanaalGereedheid(true);
    if (kanaal.klaar) {
      const u = await sys().query<{ email: string }>("SELECT COALESCE(data->>'email','') AS email FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1", [userId]).catch(() => ({ rows: [] as Array<{ email: string }> }));
      if (u.rows[0]?.email && (await isEmailAdresBevestigdVoorAanmelden(userId, u.rows[0].email))) uit.push('email_code');
    }
  }
  const externAan = await deps.vlagAan(userId, 'aanmelden-extern').catch(() => false);
  const ghAan = externAan && (await deps.vlagAan(userId, WEG_VLAG.github).catch(() => false));
  for (const id of EXTERN) {
    if (id === zonder) continue;
    const aan = id === 'github' ? ghAan : externAan;
    if (aan && (await isAanbiederVoorGebruikers(id)) && (await externKlaar(id)) && (await koppelingVanGebruiker(userId, id))) uit.push(id);
  }
  return uit;
}
async function koppelingVanGebruiker(userId: string, aanbieder: string): Promise<boolean> {
  const r = await sys().query("SELECT 1 FROM app.records WHERE tbl = 'aanmeld_koppelingen_v1' AND data->>'ownerUserId' = $1 AND data->>'aanbieder' = $2 LIMIT 1", [userId, aanbieder]);
  return (r.rowCount || 0) > 0;
}
/** Способи, що ЗАРАЗ можуть дати сеанс комусь (сторінка входу й розміщення): прапорець увімкнено хоч комусь (+ ключі й самоперевірка). */
export async function werkendePubliek(deps: Pick<AanmeldWegDeps, 'vlagPubliek'>): Promise<AanmeldMethodeId[]> {
  const uit: AanmeldMethodeId[] = [];
  if (await deps.vlagPubliek(WEG_VLAG.passkey).catch(() => false)) uit.push('passkey');
  if (await deps.vlagPubliek(WEG_VLAG.password).catch(() => false)) uit.push('wachtwoord');
  if (await deps.vlagPubliek(WEG_VLAG.email_code).catch(() => false)) {
    const kanaal = await leesEmailKanaalGereedheid(true);
    if (kanaal.klaar) uit.push('email_code');
  }
  const externPub = await deps.vlagPubliek('aanmelden-extern').catch(() => false);
  const ghPub = externPub && (await deps.vlagPubliek(WEG_VLAG.github).catch(() => false));
  for (const id of EXTERN) {
    const aan = id === 'github' ? ghPub : externPub;
    if (aan && (await isAanbiederVoorGebruikers(id)) && (await externKlaar(id).catch(() => false))) uit.push(id);
  }
  return uit;
}

// ------------------------------------------------------------------------------------------------ спільне завершення
async function afronden(deps: AanmeldWegDeps, rc: RouterContext, o: { transactieId: string; userId: string; methode: Weg; tweedeFactor: boolean; details?: Record<string, unknown>; sessie?: { id: string } }): Promise<RouterResponse> {
  if (!(await deps.vlagAan(o.userId, WEG_VLAG[o.methode]).catch(() => false))) {
    await audit(o.userId, `aanmelden.${o.methode}`, 'denied', { reden: 'METHODE_NIET_VOOR_U' });
    await deps.afbreken?.(o.transactieId).catch(() => undefined);
    return fout('METHODE_NIET_VOOR_U', 403);
  }
  const { antwoord, sessieId } = await deps.voltooien(rc, { transactieId: o.transactieId, userId: o.userId, methode: o.methode });
  if (!sessieId) { await audit(o.userId, `aanmelden.${o.methode}`, 'denied', { reden: 'GEEN_SESSIE', ...(o.details || {}) }); return antwoord; }
  if (o.sessie) o.sessie.id = sessieId; // KLUIS-AANMELDEN: de nieuwe sessie wordt houder van de gegevenssleutel
  if (o.tweedeFactor) await tweedeFactorVastleggen(o.userId, sessieIds(sessieId)).catch(() => undefined);
  await audit(o.userId, `aanmelden.${o.methode}`, 'success', { tweedeFactor: o.tweedeFactor, ...(o.details || {}) });
  const [uk, nl] = WEG_NAAM[o.methode];
  await meld(o.userId, 'access_method_login', `Вхід без Google: ${uk} / Aanmelding zonder Google: ${nl}`,
    `Щойно виконано вхід у ваш обліковий запис через «${uk}». Якщо це були не ви — завершіть інші сеанси на сторінці «Сесії та пристрої» і змініть спосіб входу. / Er is net aangemeld op uw account met «${nl}». Was u dit niet? Beëindig de andere sessies bij «Sessies en apparaten» en wijzig de aanmeldmethode.`).catch(() => undefined);
  return antwoord;
}

// ------------------------------------------------------------------------------------------------ маршрути
export function aanmeldMethodenRoutes(deps: AanmeldWegDeps): Record<string, RouterMiddleware[]> {
  registreerExtraWegen((userId, zonder) => extraWegenVoor(deps, userId, zonder));
  registreerExtraWerkend(() => werkendePubliek(deps));
  const r = (run: (rc: RouterContext) => Promise<RouterResponse>): RouterMiddleware[] => [(async (rc: RouterContext) => {
    try { return await run(rc); }
    catch (e) { console.error('[aanmelden-methoden]', (e as Error)?.message); return fout('AANMELDEN_MISLUKT', 500); }
  }) as RouterMiddleware];
  const startTx = async (rc: RouterContext, methode: Weg) => {
    const d = lichaam(rc);
    return deps.start(rc, {
      tab: str(d.tab || d.tabContext, 200), locale: d.locale === 'nl' ? 'nl' : 'uk', remember: d.remember !== false,
      intent: d.intent === 'replace-tab' ? 'replace-tab' : 'login', returnTo: str(d.returnTo, 500) || undefined, sourceOrigin: str(d.sourceOrigin, 200) || undefined,
    }, methode);
  };
  const metCookie = (resp: RouterResponse, cookie: string): RouterResponse => { if (cookie) resp.headers['Set-Cookie'] = resp.headers['Set-Cookie'] ? `${resp.headers['Set-Cookie']}, ${cookie}` : cookie; return resp; };

  return {
    // ================================================================ ключ доступу (discoverable credential)
    // 1) виклик: без allowCredentials — браузер сам пропонує збережені ключі цього сайту (rpId tarasevych.com).
    'POST /api/aanmelden/passkey/opties': r(async (rc) => {
      if (!(await deps.vlagPubliek(WEG_VLAG.passkey))) return fout('METHODE_UIT', 404);
      { const l = await ipLimiet(rc, 'passkey', 30); if (l) return l; }
      const tx = await startTx(rc, 'passkey');
      if ('fout' in tx) return fout(tx.fout, 400);
      const uitdaging = randomBytes(32).toString('base64url');
      const uitdagingId = randomBytes(24).toString('base64url');
      await uitdagingBewaren({ soort: 'passkey', sleutel: uitdagingId, transactieId: tx.transactieId, uitdaging, ms: UITDAGING_MS });
      return metCookie(json({ uitdagingId, publicKey: { challenge: uitdaging, rpId: passkeyRp().rpId, timeout: 120000, userVerification: 'required', allowCredentials: [],
        // KLUIS-AANMELDEN: PRF met het vaste aanmeldzout — de browser opent daarmee de gegevenssleutel; de uitkomst komt hier nooit.
        extensions: { prf: { eval: { first: AANMELD_PRF_ZOUT } } } } }), tx.setCookie);
    }),
    // 2) відповідь браузера: ключ за credentialId → підпис, origin, rpId, UV, лічильник → той самий сеанс, що й Google.
    'POST /api/aanmelden/passkey/voltooien': r(async (rc) => {
      { const l = await ipLimiet(rc, 'passkey-voltooien', 30); if (l) return l; }
      const d = lichaam(rc);
      const uitdagingId = str(d.uitdagingId, 64);
      const a = (d.assertie && typeof d.assertie === 'object' ? d.assertie : {}) as Record<string, unknown>;
      const veld = (v: unknown, max: number) => { const t = str(v, max + 1); return t && t.length <= max && B64U.test(t) ? t : ''; };
      const assertie = { credentialId: veld(a.credentialId, 1400), clientDataJSON: veld(a.clientDataJSON, 8192), authenticatorData: veld(a.authenticatorData, 8192), signature: veld(a.signature, 2048) };
      if (!uitdagingId || Object.values(assertie).some((x) => !x)) return fout('PASSKEY_ANTWOORD_ONGELDIG', 400);
      // Спершу перевіряємо прив'язку браузера без списання виклику, щоб сторонній клієнт не міг зірвати вхід.
      const preview = await uitdagingInzien('passkey', uitdagingId);
      if (!preview) return fout('UITDAGING_ONGELDIG', 403);
      if (!(await deps.bindingKlopt(rc, preview.transactie_id, 'passkey'))) { await audit(null, 'aanmelden.passkey', 'denied', { reden: 'LOGIN_BINDING_MISMATCH' }); return fout('LOGIN_BINDING_MISMATCH', 403); }
      const rij = await uitdagingInnemen('passkey', uitdagingId);
      if (!rij) return fout('UITDAGING_ONGELDIG', 403);
      const rp = passkeyRp();
      const k = (await sys().query('SELECT id, user_id, credential_id, alg, jwk, vingerafdruk, naam, sign_count FROM app.passkeys WHERE credential_id = $1 AND rp_id = $2 LIMIT 2', [assertie.credentialId, rp.rpId])).rows as Array<{ id: string; user_id: string; credential_id: string; alg: number; jwk: kern.Jwk; vingerafdruk: string; naam: string; sign_count: string | number }>;
      if (k.length !== 1) { await audit(null, 'aanmelden.passkey', 'denied', { reden: 'SLEUTEL_ONBEKEND' }); return fout('PASSKEY_ONBEKEND', 403); }
      const sleutel = k[0];
      const userHandle = str(a.userHandle, 200);
      if (userHandle && userHandle !== gebruikerHandle(sleutel.user_id)) { await audit(sleutel.user_id, 'aanmelden.passkey', 'denied', { reden: 'USER_HANDLE' }); return fout('PASSKEY_ONBEKEND', 403); }
      // Origin: сторінка входу будь-якої власної служби (той самий rpId tarasevych.com); чужий сайт не пройде — kern перевіряє точний збіг.
      const lokaalWebAuthn =
        rp.rpId === 'localhost' &&
        process.env.MR_LOKAAL_VOORVERTONING === '1' &&
        !headerLower(rc, 'cf-connecting-ip') &&
        !headerLower(rc, 'cf-ray') &&
        isTrustedProxyIp(String((rc.event as unknown as { requestContext?: { http?: { sourceIp?: string } } }).requestContext?.http?.sourceIp || ''));
      const lokaalOrigins: string[] = [];
      if (lokaalWebAuthn) {
        const rawHost = headerLower(rc, 'host').toLowerCase();
        const hostPort = rawHost.includes(':') && !rawHost.startsWith('[') ? rawHost.split(':')[1] || '' : '';
        const poorten = new Set<string>();
        if (/^\d{1,5}$/.test(hostPort)) poorten.add(hostPort);
        for (const o of rp.origins) {
          try {
            const u = new URL(o);
            if (u.hostname === 'localhost' || u.hostname.endsWith('.localhost')) poorten.add(u.port);
          } catch {}
        }
        if (poorten.size === 0) poorten.add('');
        const voorvoegsels = Object.values(SERVICE_HOSTS).map((h) => h.split('.')[0]);
        for (const p of poorten) {
          const pDeel = p ? `:${p}` : '';
          lokaalOrigins.push(`http://localhost${pDeel}`);
          for (const sub of voorvoegsels) lokaalOrigins.push(`http://${sub}.localhost${pDeel}`);
        }
      }
      const origins = [...new Set([...rp.origins, ...lokaalOrigins, ...Object.values(SERVICE_HOSTS).map((h) => `https://${h}`).filter((o) => kern.originHoortBijRp(o, rp.rpId))])];
      const v = kern.verifieerAssertie({ assertie, verwachteUitdaging: rij.uitdaging, rpId: rp.rpId, origins,
        sleutels: [{ credentialId: sleutel.credential_id, alg: sleutel.alg, jwk: sleutel.jwk, label: sleutel.naam, vingerafdruk: sleutel.vingerafdruk }] });
      if (!v.ok) { await audit(sleutel.user_id, 'aanmelden.passkey', 'denied', { reden: v.code }); return fout(`PASSKEY_${v.code}`, 403); }
      const ok = v as Extract<typeof v, { ok: true }>;
      if (!kern.tellerOk(Number(sleutel.sign_count), ok.signCount)) { await audit(sleutel.user_id, 'aanmelden.passkey', 'denied', { reden: 'TELLER_TERUG' }); return fout('PASSKEY_TELLER_TERUG', 403); }
      await sys().query('UPDATE app.passkeys SET sign_count = GREATEST(sign_count, $2), laatst_gebruikt_op = now(), backup_state = $3 WHERE id = $1', [sleutel.id, Math.max(0, ok.signCount), (ok.vlaggen & kern.VLAG.BS) !== 0]);
      const sessie = { id: '' };
      const antwoord = await afronden(deps, rc, { transactieId: rij.transactie_id, userId: sleutel.user_id, methode: 'passkey', tweedeFactor: true, details: { vingerafdruk: sleutel.vingerafdruk.slice(0, 16) }, sessie });
      if (antwoord.statusCode < 300) await gebruikVastleggen(sleutel.user_id, 'passkey', String(sleutel.id), 'inloggen', { dienst: 'identity' }).catch(() => undefined);
      // KLUIS-AANMELDEN: dichte ruimtes met een aanmeldomslag van DEZE passkey → omslag + eenmalig token; de browser opent hem met de
      // PRF van deze aanmelding en stuurt de DEK naar /api/aanmelden/kluis. Open ruimtes kregen de sessie al als houder.
      if (antwoord.statusCode < 300 && sessie.id) {
        const kluis = await naPasskeyAanmelding(sleutel.user_id, String(sleutel.id), sessieIds(sessie.id)).catch(() => null);
        if (kluis) { try { antwoord.body = JSON.stringify({ ...JSON.parse(String(antwoord.body || '{}')), kluis }); } catch { /* geen JSON: dan de kaart */ } }
      }
      return antwoord;
    }),

    // ================================================================ пароль (+ код із застосунку або код відновлення)
    // 1) start: лише транзакція і бінд-кукі (пароль ще не надсилається); 2) voltooien: адреса, пароль, код — одним запитом
    //    (SEC-002 aanmelden-08: жодної проміжної відповіді «потрібен код», тож не видно, у кого є TOTP).
    'POST /api/aanmelden/wachtwoord/start': r(async (rc) => {
      if (!(await deps.vlagPubliek(WEG_VLAG.password))) return fout('METHODE_UIT', 404);
      { const l = await ipLimiet(rc, 'wachtwoord-start', 30); if (l) return l; }
      const tx = await startTx(rc, 'password');
      if ('fout' in tx) return fout(tx.fout, 400);
      const pogingId = randomBytes(24).toString('base64url');
      await uitdagingBewaren({ soort: 'wachtwoord', sleutel: pogingId, transactieId: tx.transactieId, ms: UITDAGING_MS });
      return metCookie(json({ pogingId }), tx.setCookie);
    }),
    'POST /api/aanmelden/wachtwoord/voltooien': r(async (rc) => {
      { const l = await ipLimiet(rc, 'wachtwoord', 20); if (l) return l; }
      const d = lichaam(rc);
      const pogingId = str(d.pogingId, 64);
      const preview = await uitdagingInzien('wachtwoord', pogingId);
      if (!preview) return fout('UITDAGING_ONGELDIG', 403);
      if (!(await deps.bindingKlopt(rc, preview.transactie_id, 'password'))) { await audit(null, 'aanmelden.password', 'denied', { reden: 'LOGIN_BINDING_MISMATCH' }); return fout('LOGIN_BINDING_MISMATCH', 403); }
      const rij = await uitdagingInnemen('wachtwoord', pogingId);
      if (!rij) return fout('UITDAGING_ONGELDIG', 403);
      const code = str(d.code || d.totp, 40).replace(/\s+/g, '');
      // IDENTITEIT-015 (herstel): межа на АДРЕСУ, а не лише на IP — цей шлях видає повний сеанс. Рахуються всі спроби з усіх адрес
      // (і для неіснуючих адрес — відповідь нічого не розкриває). Наслідок для власника: при атаці вхід паролем на годину зачиняється,
      // інші способи (Google, ключ доступу) працюють. / Grens per e-mailadres over alle IP's heen.
      const adres = str(d.email, 254).trim().toLowerCase();
      if (adres) {
        const l = await rateLimit(`aanmelden-wachtwoord-adres:${sha(adres)}`, WACHTWOORD_PER_ADRES, 3600, { failClosed: true });
        if (!l.ok) { await audit(null, 'aanmelden.password', 'denied', { reden: 'ADRES_LIMIET' }); await deps.afbreken?.(rij.transactie_id).catch(() => undefined); return fout('RATE_LIMITED', 429, { retryAfter: l.retryAfter }); }
      }
      const uit = await verifyPasswordLogin(str(d.email, 254), str(d.password, 1024), code, ipVan(rc), 'identity', { tijdelijkWeigeren: true });
      if (uit.status === 'must_change') {
        // Тимчасовий пароль: відмова ДО коду — код відновлення не витрачено; транзакцію входу закрито.
        await audit(uit.userId, 'aanmelden.password', 'denied', { reden: 'ACCESS_PASSWORD_MUST_CHANGE' });
        await deps.afbreken?.(rij.transactie_id).catch(() => undefined);
        return fout('ACCESS_PASSWORD_MUST_CHANGE', 403);
      }
      if (uit.status !== 'ok' || !('user' in uit) || !uit.user) {
        await audit(null, 'aanmelden.password', 'denied', { reden: uit.code });
        return fout(uit.code, uit.http || 401, 'retryAfter' in uit && uit.retryAfter ? { retryAfter: uit.retryAfter } : {});
      }
      // IDENTITEIT-015 (давня вада): тимчасовий пароль (mustChange) відомий тому, хто його видав, — сеансу він не дає. Людина входить іншим
      // способом і задає власний пароль у «Способах входу». Перевірка ПІСЛЯ пароля й коду: відповідь не розкриває нічого стороннім.
      if (uit.mustChange) { await audit(uit.user.id, 'aanmelden.password', 'denied', { reden: 'ACCESS_PASSWORD_MUST_CHANGE' }); await deps.afbreken?.(rij.transactie_id).catch(() => undefined); return fout('ACCESS_PASSWORD_MUST_CHANGE', 403); }
      const sessie = { id: '' };
      const antwoord = await afronden(deps, rc, { transactieId: rij.transactie_id, userId: uit.user.id, methode: 'password', tweedeFactor: uit.tweedeFactor === true, sessie });
      // KLUIS-AANMELDEN: hetzelfde wachtwoord opent de gegevenssleutel voor deze sessie (omslag 'wachtwoord'); het wachtwoord zelf
      // verlaat deze functie niet en wordt nergens bewaard. Een fout hier breekt de aanmelding niet.
      if (antwoord.statusCode < 300 && sessie.id) {
        const open = await naWachtwoordAanmelding(uit.user.id, str(d.password, 1024), sessieIds(sessie.id)).catch(() => []);
        if (open.length) { try { antwoord.body = JSON.stringify({ ...JSON.parse(String(antwoord.body || '{}')), kluisOpen: open }); } catch { /* geen JSON */ } }
      }
      return antwoord;
    }),

    // KLUIS-AANMELDEN: de DEK die de browser met de PRF van de aanmelding opende (eenmalig token, 2 min, per ruimte één keer).
    'POST /api/aanmelden/kluis': r(async (rc) => {
      { const l = await ipLimiet(rc, 'kluis', 30); if (l) return l; }
      const d = lichaam(rc);
      try { const uit = await aanmeldTokenGebruiken(str(d.token, 64), d.ruimte, str(d.dek, 64)); return json({ ok: true, ruimte: uit.ruimte, stand: 'open' }); }
      catch (e) { if (e instanceof SleutelkluisFout) return fout(e.code, e.status); throw e; }
    }),

    // ================================================================ GitHub / Microsoft / Discord / Apple за прив'язаною особою
    // start: транзакція + state/PKCE/nonce у app.aanmeld_uitdagingen; той самий redirect_uri, що й прив'язка (власник реєструє одну адресу).
    'POST /api/aanmelden/extern/start': r(async (rc) => {
      const b = lichaam(rc);
      const id = str(b.id, 20) as Extern;
      if (!EXTERN.includes(id)) return fout('AANBIEDER_ONBEKEND', 404);
      if (!(await isAanbiederVoorGebruikers(id))) return fout('AANBIEDER_UITGESCHAKELD', 403);
      const externAan = await deps.vlagPubliek('aanmelden-extern');
      const vlagAan = id === 'github' ? (externAan && (await deps.vlagPubliek(WEG_VLAG.github))) : externAan;
      if (!vlagAan || !(await externKlaar(id))) return fout('METHODE_UIT', 404);
      const sleutels = await aanbiederSleutelsOphalen(id);
      if (!sleutels.clientId) return fout('SLEUTELS_ONTBREKEN', 503);
      if (sleutels.clientId === sleutels.clientSecret || sleutels.clientId.includes('~')) {
        return fout('SLEUTEL_ONGELDIG', 400);
      }
      if (id === 'microsoft' && !String(process.env.AANMELD_MICROSOFT_BASIS || '').trim() && !MS_UUID_RE.test(sleutels.clientId)) {
        return fout('SLEUTEL_ONGELDIG', 400);
      }
      { const l = await ipLimiet(rc, 'extern', 30); if (l) return l; }
      const bereik: GithubAanmeldBereik | undefined =
        id === 'github'
          ? (b.bereik === 'aanmelden-en-code' ? 'aanmelden-en-code' : 'alleen-aanmelden')
          : undefined;
      const tx = await startTx(rc, id);
      if ('fout' in tx) return fout(tx.fout, 400);
      const state = randomBytes(24).toString('base64url'), verifier = randomBytes(48).toString('base64url'), nonce = randomBytes(18).toString('base64url');
      await uitdagingBewaren({
        soort: 'extern',
        aanbieder: id,
        sleutel: state,
        transactieId: tx.transactieId,
        uitdaging: bereik ? JSON.stringify({ bereik }) : '',
        verifier,
        nonce,
        ms: EXTERN_STATE_MS,
      });
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      const url = await externAutoriseerUrl(id, { state, challenge, nonce, bereik });
      return metCookie(json({ id, url }), tx.setCookie);
    }),
    'POST /api/aanmelden/extern/keuze': r(async (rc) => {
      { const l = await ipLimiet(rc, 'extern-keuze', 30); if (l) return l; }
      const keuzeId = str(lichaam(rc).id, 200);
      const rij = keuzeId ? await externKeuzeInzien(keuzeId) : null;
      if (!rij) return fout('UITDAGING_ONGELDIG', 404);
      const aanbieder = rij.aanbieder as Extern;
      if (!(await deps.bindingKlopt(rc, rij.transactie_id, aanbieder))) return fout('ANDERE_BROWSER', 403);
      const pakket = rij.pakket;
      const samenvattingen = deps.profielSamenvatting
        ? await deps.profielSamenvatting(pakket.gebonden.map((g) => g.ownerUserId)).catch(() => [])
        : [];
      const metaMap = new Map(samenvattingen.map((s) => [s.userId, s]));
      return json({
        ok: true,
        aanbieder: pakket.aanbieder,
        labelMasker: pakket.uit.label,
        emailMasker: pakket.uit.email ? maskLabel(pakket.uit.email) : '',
        bereik: pakket.bereik || null,
        profielen: pakket.gebonden.map((g) => ({
          userId: g.ownerUserId,
          label: g.label,
          naamMasker: metaMap.get(g.ownerUserId)?.naamMasker || g.label,
          emailMasker: metaMap.get(g.ownerUserId)?.emailMasker || '',
          status: metaMap.get(g.ownerUserId)?.status || 'approved',
        })),
        verwanten: pakket.verwanten,
        kanNieuwProfiel: Boolean(deps.nieuwExternProfiel),
      });
    }),
    'POST /api/aanmelden/extern/voltooien': r(async (rc) => {
      { const l = await ipLimiet(rc, 'extern-voltooien', 20); if (l) return l; }
      const b = lichaam(rc);
      const keuzeId = str(b.id, 200);
      const actie = b.actie === 'nieuw' ? 'nieuw' : 'bestaand';
      const preview = keuzeId ? await externKeuzeInzien(keuzeId) : null;
      if (!preview) return fout('UITDAGING_ONGELDIG', 404);
      const aanbieder = preview.aanbieder as Extern;
      if (!(await deps.bindingKlopt(rc, preview.transactie_id, aanbieder))) return fout('ANDERE_BROWSER', 403);
      if (!(await isAanbiederVoorGebruikers(aanbieder))) return fout('AANBIEDER_UITGESCHAKELD', 403);
      if (actie === 'nieuw') {
        const slimActief = await deps.vlagPubliek(WEG_VLAG.github).catch(() => false);
        if (!slimActief || !deps.nieuwExternProfiel) return fout('REGISTRATIE_UITGESCHAKELD', 403);
      }
      const rij = await externKeuzeInnemen(keuzeId);
      if (!rij) return fout('UITDAGING_ONGELDIG', 404);
      const pakket = rij.pakket;

      let userId = '';
      if (actie === 'bestaand') {
        const gekozen = str(b.doelUserId, 80);
        const match = pakket.gebonden.find((g) => g.ownerUserId === gekozen) || (pakket.gebonden.length === 1 ? pakket.gebonden[0] : null);
        if (!match) return fout('NIET_GEKOPPELD', 403);
        userId = match.ownerUserId;
      } else {
        const aangemaakt = await deps.nieuwExternProfiel!(rc, {
          aanbieder,
          subject: pakket.uit.subject,
          email: pakket.uit.email,
          emailVerified: pakket.uit.emailVerified,
          naam: pakket.uit.naam,
        });
        if ('fout' in aangemaakt) return fout(aangemaakt.fout, 403);
        userId = aangemaakt.userId;
        await koppelingVoorProfielBewaren({
          ownerUserId: userId,
          aanbieder,
          uit: pakket.uit,
          bereik: pakket.bereik,
          meervoudig: true,
          ip: ipVan(rc),
        });
        if (aangemaakt.status !== 'approved') {
          await deps.afbreken?.(rij.transactie_id).catch(() => undefined);
          return json({ ok: true, pendingApproval: true, userId });
        }
      }

      // Спершу afronden() (перевірка прапорців і статусу облікового запису), і лише після успіху — побічні записи.
      const antwoord = await afronden(deps, rc, {
        transactieId: rij.transactie_id,
        userId,
        methode: aanbieder,
        tweedeFactor: false,
        details: { label: pakket.uit.label, actie },
      });
      if (antwoord.statusCode < 300) {
        // Для actie === 'nieuw' прив'язку вже збережено вище; повторний виклик потрібен лише для actie === 'bestaand'.
        if (actie !== 'nieuw' && aanbieder === 'github' && pakket.bereik === 'aanmelden-en-code' && pakket.uit.accessToken) {
          await koppelingVoorProfielBewaren({
            ownerUserId: userId,
            aanbieder,
            uit: pakket.uit,
            bereik: pakket.bereik,
            meervoudig: true,
            ip: ipVan(rc),
          }).catch(() => undefined);
        }
        await raaktProfielActief(userId).catch(() => undefined);
      }
      return antwoord;
    }),
  };
}

type ExternKeuzePayload = {
  aanbieder: Extern;
  uit: TerugUit;
  bereik?: GithubAanmeldBereik;
  gebonden: Array<{ ownerUserId: string; label: string; bereik?: GithubAanmeldBereik }>;
  verwanten: Array<{ userId: string; labelMasker: string }>;
};

/**
 * Зворотний виклик GitHub/Microsoft/Discord/Apple для ВХОДУ (backend/aanmeld-koppel.ts викликає це першим; null — це прив'язка, не вхід).
 * Порядок: state належить входу → бінд-кукі цього браузера → одноразово забрати state → обмін коду (PKCE, підпис id_token, nonce)
 * → 1 прив'язаний профіль = прямий вхід, 0 або ≥2 профілів = безпечна картка вибору / реєстрації (жодного тихого злиття за email!).
 * Помилка — 302 на сторінку входу з ?aanmeld_fout=<КОД> (без секретів).
 */
export function externTerugVoor(deps: AanmeldWegDeps) {
  return async (rc: RouterContext, aanbieder: string, q: Record<string, string>): Promise<RouterResponse | null> => {
    if (!(EXTERN as readonly string[]).includes(aanbieder)) return null;
    const state = str(q.state, 200);
    if (!state || !(await uitdagingBestaat('extern', state, aanbieder))) return null;
    const naar = (pad: string, code: string) => ({ statusCode: 302, headers: { Location: `${pad}${pad.includes('?') ? '&' : '?'}aanmeld_fout=${encodeURIComponent(code)}`, 'Cache-Control': 'no-store' }, body: '' } as RouterResponse);
    const basis = `${aanmeldTerugBasis()}/`;
    const preview = await uitdagingInzien('extern', state);
    if (!preview || preview.aanbieder !== aanbieder) return naar(basis, 'UITDAGING_ONGELDIG');
    const terug = (await deps.terugAdres?.(preview.transactie_id).catch(() => '')) || basis;
    if (!(await deps.bindingKlopt(rc, preview.transactie_id, aanbieder as Weg))) { await audit(null, `aanmelden.${aanbieder}`, 'denied', { reden: 'LOGIN_BINDING_MISMATCH' }); return naar(terug, 'ANDERE_BROWSER'); }
    // Атомарне списання лише після підтвердження прив'язки браузера.
    const rij = await uitdagingInnemen('extern', state, aanbieder);
    if (!rij) return naar(terug, 'UITDAGING_ONGELDIG');
    if (!(await isAanbiederVoorGebruikers(aanbieder))) {
      await audit(null, `aanmelden.${aanbieder}`, 'denied', { reden: 'AANBIEDER_UITGESCHAKELD' });
      await deps.afbreken?.(rij.transactie_id).catch(() => undefined);
      return naar(terug, 'AANBIEDER_UITGESCHAKELD');
    }
    let bereik: GithubAanmeldBereik | undefined;
    if (rij.uitdaging) {
      try {
        const meta = JSON.parse(rij.uitdaging) as { bereik?: GithubAanmeldBereik };
        if (meta.bereik === 'aanmelden-en-code' || meta.bereik === 'alleen-aanmelden') bereik = meta.bereik;
      } catch { /* опційно */ }
    }
    let wie: TerugUit;
    try { wie = await externIdentiteit(aanbieder as Extern, q, { verifier: rij.verifier, nonce: rij.nonce, bereik }); }
    catch (e) { const code = String((e as Error)?.message || 'TOKEN_ONGELDIG').replace(/[^A-Z_]/g, '').slice(0, 40) || 'TOKEN_ONGELDIG'; await audit(null, `aanmelden.${aanbieder}`, 'denied', { reden: code }); return naar(terug, code); }

    const gebonden = await koppelingEigenaren(aanbieder, wie.subject);
    if (gebonden.length === 1) {
      const userId = gebonden[0].ownerUserId;
      // Спершу afronden() перевіряє права та статус, і лише при успіху виконуємо побічні записи.
      const antwoord = await afronden(deps, rc, { transactieId: rij.transactie_id, userId, methode: aanbieder as Weg, tweedeFactor: false, details: { label: wie.label } });
      if (antwoord.statusCode >= 300) {
        let code = 'AANMELDEN_MISLUKT'; try { code = String(JSON.parse(String(antwoord.body || '{}')).reasonCode || code); } catch { /* standaard */ }
        return naar(terug, code.replace(/[^A-Z_]/g, '').slice(0, 40) || 'AANMELDEN_MISLUKT');
      }
      if (aanbieder === 'github' && bereik === 'aanmelden-en-code' && wie.accessToken) {
        await koppelingVoorProfielBewaren({ ownerUserId: userId, aanbieder, uit: wie, bereik, meervoudig: true, ip: ipVan(rc) }).catch(() => undefined);
      } else {
        await indexeerProfielSignalen(userId, [
          { soort: 'koppeling', waarde: `${aanbieder}:${wie.subject}`, labelMasker: `${aanbieder} ${wie.label}` },
          ...(wie.email && wie.emailVerified !== false ? [{ soort: 'email' as const, waarde: wie.email, labelMasker: maskLabel(wie.email) }] : []),
          ...(wie.naam ? [{ soort: 'naam' as const, waarde: wie.naam, labelMasker: maskLabel(wie.naam) }] : []),
        ]).catch(() => undefined);
      }
      await raaktProfielActief(userId).catch(() => undefined);
      let doel = terug; try { const b = JSON.parse(String(antwoord.body || '{}')) as { returnTo?: string }; if (b.returnTo) doel = b.returnTo; } catch { /* terug */ }
      const cookie = Object.entries(antwoord.headers || {}).find(([k]) => k.toLowerCase() === 'set-cookie')?.[1] || '';
      return { statusCode: 302, headers: { Location: doel, 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) }, body: '' };
    }

    // 0 або >= 2 профілів: без прапорця aanmelden-github-en-kluis-v1 нерозпізнана прив’язка лишається чесним NIET_GEKOPPELD (зворотна сумісність UI-015).
    const slimActief = await deps.vlagPubliek(WEG_VLAG.github).catch(() => false);
    const verwanten = wie.email && wie.emailVerified !== false && deps.zoekGelijkenOpEmail
      ? await deps.zoekGelijkenOpEmail(wie.email).catch(() => [])
      : [];
    if (gebonden.length === 0 && (!slimActief || !deps.nieuwExternProfiel)) {
      await audit(null, `aanmelden.${aanbieder}`, 'denied', { reden: 'NIET_GEKOPPELD', label: wie.label });
      await deps.afbreken?.(rij.transactie_id).catch(() => undefined);
      return naar(terug, 'NIET_GEKOPPELD');
    }
    const keuzeId = randomBytes(24).toString('base64url');
    const pak: ExternKeuzePayload = { aanbieder: aanbieder as Extern, uit: wie, bereik, gebonden, verwanten };
    await externKeuzeBewaren({
      sleutel: keuzeId,
      aanbieder,
      transactieId: rij.transactie_id,
      pakket: pak,
      ms: EXTERN_STATE_MS,
    });
    const sep = terug.includes('?') ? '&' : '?';
    return { statusCode: 302, headers: { Location: `${terug}${sep}extern_keuze=${encodeURIComponent(keuzeId)}`, 'Cache-Control': 'no-store' }, body: '' };
  };
}

/** Публічні маршрути цього модуля (для server/platform/aanmeld-poort.ts PUBLIEKE_ROUTES і тесту). */
export const AANMELD_METHODEN_PUBLIEKE_ROUTES: Readonly<Record<string, string>> = Object.freeze({
  'POST /api/aanmelden/passkey/opties': 'вхід ключем доступу: одноразовий виклик + транзакція і бінд-кукі (до сеансу)',
  'POST /api/aanmelden/passkey/voltooien': 'вхід ключем доступу: підпис, origin/rpId, UV, лічильник → сеанс (бінд-кукі, одноразово)',
  'POST /api/aanmelden/wachtwoord/start': 'вхід паролем: транзакція і бінд-кукі (без пароля)',
  'POST /api/aanmelden/wachtwoord/voltooien': 'вхід паролем: адреса, пароль, код другого чинника одним запитом; блокування спроб',
  'POST /api/aanmelden/extern/start': 'вхід через GitHub/Microsoft/Discord/Apple: state + PKCE + nonce, транзакція і бінд-кукі',
  'POST /api/aanmelden/kluis': 'одразу після входу ключем доступу: розшифрований браузером ключ даних з одноразовим токеном (2 хв), перевірка за контрольним значенням',
});
export const AANMELD_EXTERN_KEUZE_PUBLIEKE_ROUTES: Readonly<Record<string, string>> = Object.freeze({
  'POST /api/aanmelden/extern/keuze': 'перегляд варіантів вибору профілю або нового профілю після OAuth (бінд-кукі транзакції)',
  'POST /api/aanmelden/extern/voltooien': 'завершення вибору профілю чи реєстрації після OAuth (одноразовий виклик + бінд-кукі)',
});
