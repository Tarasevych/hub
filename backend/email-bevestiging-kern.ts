// ADR-001 (Етап 1): криптографічне ядро поштового підтвердження входу (9-й спосіб email_code).
//   • Два окремі секрети в /etc/mijn-ruimte/geheimen.env: EMAIL_CODE_HMAC_PEPPER_V1 та EMAIL_CODE_ENC_KEY_V1
//     (із підтримкою паралельної версії _V2 для безперервної ротації за колонкою key_version).
//   • Повна заборона статичних запасних значень у коді та заборона перевикористання RECOVERY_CODE_PEPPER чи TOTP_ENCRYPTION_KEY_V1.
//   • Усі порівняння (code_hash, token_hash, aanmeld_binding_hash, HMAC-підпис запитів) — виключно через gelijkeHash.
//   • Жорстка залежність 9-го способу входу від підтвердженої електронної адреси та готовності каналу доставки.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt } from 'node:crypto';
import { getPool } from '../server/platform/pg';
import { SERVICE_HOSTS } from './uitrol-identiteit';
import { gelijkeHash } from './tijd-gelijk';

export const EMAIL_CODE_VLAG = 'aanmelden-email-code';
export const EMAIL_BEZORGING_PROFIELEN = ['netcup_smtp_relay', 'local_smtp_relay', 'cloudflare_worker_email'] as const;
export type EmailBezorgingProfielId = (typeof EMAIL_BEZORGING_PROFIELEN)[number];

export const EMAIL_VOORWAARDE: readonly [string, string] = Object.freeze([
  'Потрібне налаштування власника сайту: задати окремі секрети EMAIL_CODE_HMAC_PEPPER_V1 та EMAIL_CODE_ENC_KEY_V1 у /etc/mijn-ruimte/geheimen.env, успішно перевірити профіль доставки (netcup_smtp_relay) і підтвердити електронну адресу облікового запису.',
  'Instelling van de site-eigenaar vereist: stel afzonderlijke geheimen EMAIL_CODE_HMAC_PEPPER_V1 en EMAIL_CODE_ENC_KEY_V1 in /etc/mijn-ruimte/geheimen.env in, voltooi een geslaagde proefverzending (netcup_smtp_relay) en bevestig het e-mailadres van het account.',
]);

/** Дозволені поля details для поштових записів у app.audit (ADR-001 §2.1, суворий білий список). */
export const EMAIL_AUDIT_DETAILS_TOEGESTAAN: ReadonlySet<string> = new Set([
  'context',
  'codeId',
  'provider',
  'result',
  'attemptNr',
  'maskedEmail',
]);

export function filterEmailAuditDetails(ruw: Record<string, unknown>): Record<string, unknown> {
  const schoon: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ruw || {})) {
    if (!EMAIL_AUDIT_DETAILS_TOEGESTAAN.has(k)) continue;
    if (typeof v === 'string') schoon[k] = v.slice(0, 160);
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) schoon[k] = v;
  }
  return schoon;
}

/** Розбір рівно 32-байтного ключа AES-256-GCM (hex 64 символи, base64/base64url або 32-байтний UTF-8). */
function ontleedSleutel32(waarde: string): Buffer | null {
  const s = String(waarde || '').trim();
  if (!s) return null;
  if (/^[0-9a-fA-F]{64}$/.test(s)) return Buffer.from(s, 'hex');
  if (/^[A-Za-z0-9+/]{43}=?$/.test(s) || /^[A-Za-z0-9_-]{43}=?$/.test(s)) {
    const b = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (b.length === 32) return b;
  }
  const utf = Buffer.from(s, 'utf8');
  return utf.length === 32 ? utf : null;
}

/** Розбір секрету HMAC (щонайменше 32 байти ентропії). */
function ontleedHmacGeheim(waarde: string): Buffer | null {
  const s = String(waarde || '').trim();
  if (!s) return null;
  if (/^[0-9a-fA-F]{64,}$/.test(s) && s.length % 2 === 0) return Buffer.from(s, 'hex');
  if (/^[A-Za-z0-9+/_-]{43,}={0,2}$/.test(s)) {
    const b = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (b.length >= 32) return b;
  }
  const utf = Buffer.from(s, 'utf8');
  return utf.length >= 32 ? utf : null;
}

function verbodenHergebruik(ruwGeheim: string): boolean {
  const s = String(ruwGeheim || '').trim();
  if (!s) return false;
  const rec = String(process.env.RECOVERY_CODE_PEPPER || '').trim();
  const totp = String(process.env.TOTP_ENCRYPTION_KEY_V1 || '').trim();
  return (Boolean(rec) && gelijkeHash(s, rec)) || (Boolean(totp) && gelijkeHash(s, totp));
}

export type EmailSleutelPaar = {
  versie: 1 | 2;
  hmac: Buffer;
  aes: Buffer;
};

/** Читає ключі конкретної версії (1 або 2) без жодних статичних запасних значень. */
export function leesEmailSleutelVersie(versie: 1 | 2): EmailSleutelPaar | null {
  const hmacNaam = versie === 2 ? 'EMAIL_CODE_HMAC_PEPPER_V2' : 'EMAIL_CODE_HMAC_PEPPER_V1';
  const aesNaam = versie === 2 ? 'EMAIL_CODE_ENC_KEY_V2' : 'EMAIL_CODE_ENC_KEY_V1';
  const ruwHmac = String(process.env[hmacNaam] || '').trim();
  const ruwAes = String(process.env[aesNaam] || '').trim();
  if (!ruwHmac || !ruwAes) return null;
  if (gelijkeHash(ruwHmac, ruwAes)) throw new Error('EMAIL_SLEUTELS_IDENTIEK_VERBODEN');
  if (verbodenHergebruik(ruwHmac) || verbodenHergebruik(ruwAes)) {
    throw new Error('EMAIL_SLEUTEL_HERGEBRUIK_VERBODEN');
  }
  const hmac = ontleedHmacGeheim(ruwHmac);
  const aes = ontleedSleutel32(ruwAes);
  if (!hmac || !aes) return null;
  if (hmac.length === aes.length && gelijkeHash(hmac.toString('hex'), aes.toString('hex'))) {
    throw new Error('EMAIL_SLEUTELS_IDENTIEK_VERBODEN');
  }
  return { versie, hmac, aes };
}

/** Актуальна пара ключів для генерації нових записів (_V2 має пріоритет під час ротації, інакше _V1). */
export function actieveEmailSleutels(): EmailSleutelPaar | null {
  return leesEmailSleutelVersie(2) ?? leesEmailSleutelVersie(1);
}

export function emailSleutelsGereed(): boolean {
  try {
    return actieveEmailSleutels() !== null;
  } catch {
    return false;
  }
}

export function genereerEmailCode6(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function genereerEmailUrlToken(): string {
  return randomBytes(32).toString('base64url'); // рівно 43 символи Base64Url (256 біт)
}

export function emailCodeAad(userId: string, transactieId: string): string {
  return `email-code:v1:${userId}:${transactieId}`;
}

export function berekenEmailCodeHash(o: {
  userId: string;
  transactieId: string;
  code: string;
  keyVersion?: 1 | 2;
}): { codeHash: string; keyVersion: 1 | 2 } {
  const paar = o.keyVersion ? leesEmailSleutelVersie(o.keyVersion) : actieveEmailSleutels();
  if (!paar) throw new Error('EMAIL_SLEUTELS_ONTBREKEN');
  const codeHash = createHmac('sha256', paar.hmac)
    .update(`${o.userId}:${o.transactieId}:${o.code}`, 'utf8')
    .digest('hex');
  return { codeHash, keyVersion: paar.versie };
}

export function verifieerEmailCodeHash(o: {
  userId: string;
  transactieId: string;
  code: string;
  verwachtHash: string;
  keyVersion: number;
}): boolean {
  if (!/^\d{6}$/.test(String(o.code || ''))) return false;
  const v: 1 | 2 = o.keyVersion === 2 ? 2 : 1;
  let paar: EmailSleutelPaar | null = null;
  try {
    paar = leesEmailSleutelVersie(v);
  } catch {
    return false;
  }
  if (!paar) return false;
  const berekend = createHmac('sha256', paar.hmac)
    .update(`${o.userId}:${o.transactieId}:${o.code}`, 'utf8')
    .digest('hex');
  return gelijkeHash(berekend, o.verwachtHash);
}

export function versleutelEmailCode(o: {
  userId: string;
  transactieId: string;
  code: string;
  keyVersion?: 1 | 2;
}): { codeEnc: string; keyVersion: 1 | 2 } {
  const paar = o.keyVersion ? leesEmailSleutelVersie(o.keyVersion) : actieveEmailSleutels();
  if (!paar) throw new Error('EMAIL_SLEUTELS_ONTBREKEN');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', paar.aes, iv);
  cipher.setAAD(Buffer.from(emailCodeAad(o.userId, o.transactieId), 'utf8'));
  const ct = Buffer.concat([cipher.update(o.code, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    codeEnc: `${iv.toString('base64url')}.${ct.toString('base64url')}.${tag.toString('base64url')}`,
    keyVersion: paar.versie,
  };
}

export type EmailCodePakket = {
  code: string;
  tokenJa: string;
  tokenNee: string;
};

export function versleutelEmailCodePakket(o: {
  userId: string;
  transactieId: string;
  code: string;
  tokenJa: string;
  tokenNee: string;
  keyVersion?: 1 | 2;
}): { codeEnc: string; keyVersion: 1 | 2 } {
  return versleutelEmailCode({
    userId: o.userId,
    transactieId: o.transactieId,
    code: `${o.code}|${o.tokenJa}|${o.tokenNee}`,
    keyVersion: o.keyVersion,
  });
}

function ontsleutelRuwEmailCodeVeld(o: {
  userId: string;
  transactieId: string;
  codeEnc: string | null | undefined;
  keyVersion: number;
}): string | null {
  if (!o.codeEnc) return null;
  const v: 1 | 2 = o.keyVersion === 2 ? 2 : 1;
  let paar: EmailSleutelPaar | null = null;
  try {
    paar = leesEmailSleutelVersie(v);
  } catch {
    return null;
  }
  if (!paar) return null;
  try {
    const delen = String(o.codeEnc).split('.');
    if (delen.length !== 3) return null;
    const iv = Buffer.from(delen[0], 'base64url');
    const ct = Buffer.from(delen[1], 'base64url');
    const tag = Buffer.from(delen[2], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv('aes-256-gcm', paar.aes, iv, { authTagLength: 16 });
    decipher.setAAD(Buffer.from(emailCodeAad(o.userId, o.transactieId), 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function ontsleutelEmailCode(o: {
  userId: string;
  transactieId: string;
  codeEnc: string | null | undefined;
  keyVersion: number;
}): string | null {
  const ruw = ontsleutelRuwEmailCodeVeld(o);
  if (!ruw) return null;
  return ruw.split('|')[0] || null;
}

export function ontsleutelEmailCodePakket(o: {
  userId: string;
  transactieId: string;
  codeEnc: string | null | undefined;
  keyVersion: number;
}): EmailCodePakket | null {
  const ruw = ontsleutelRuwEmailCodeVeld(o);
  if (!ruw) return null;
  const [code = '', tokenJa = '', tokenNee = ''] = ruw.split('|');
  if (!/^\d{6}$/.test(code)) return null;
  return { code, tokenJa, tokenNee };
}

/** Канонічний хост підтвердження лише із серверної конфігурації (ADR-001 §3.2). */
export const canoniekeEmailActieBasis = (): string => `https://${SERVICE_HOSTS.identity}`;

export function berekenEmailUrlTokenHash(o: {
  doel: string;
  id: string;
  verlooptOpIso: string;
  token: string;
  keyVersion?: 1 | 2;
}): { tokenHash: string; keyVersion: 1 | 2 } {
  if (!/^[A-Za-z0-9_-]{43}$/.test(String(o.token || ''))) throw new Error('EMAIL_URL_TOKEN_ONGELDIG');
  const paar = o.keyVersion ? leesEmailSleutelVersie(o.keyVersion) : actieveEmailSleutels();
  if (!paar) throw new Error('EMAIL_SLEUTELS_ONTBREKEN');
  const tokenHash = createHmac('sha256', paar.hmac)
    .update(`${canoniekeEmailActieBasis()}|${o.doel}|${o.id}|${o.verlooptOpIso}|${o.token}`, 'utf8')
    .digest('hex');
  return { tokenHash, keyVersion: paar.versie };
}

export function verifieerEmailUrlTokenHash(o: {
  doel: string;
  id: string;
  verlooptOpIso: string;
  token: string;
  verwachtHash: string;
  keyVersion: number;
}): boolean {
  if (!/^[A-Za-z0-9_-]{43}$/.test(String(o.token || ''))) return false;
  try {
    const v: 1 | 2 = o.keyVersion === 2 ? 2 : 1;
    const { tokenHash } = berekenEmailUrlTokenHash({
      doel: o.doel,
      id: o.id,
      verlooptOpIso: o.verlooptOpIso,
      token: o.token,
      keyVersion: v,
    });
    return gelijkeHash(tokenHash, o.verwachtHash);
  } catch {
    return false;
  }
}

export function verifieerAanmeldBindingHash(ontvangenHash: unknown, opgeslagenHash: unknown): boolean {
  return gelijkeHash(ontvangenHash, opgeslagenHash);
}

export function berekenWorkerVerzoekHmac(geheim: string, tijdstempel: string, lichaam: string): string {
  const s = ontleedHmacGeheim(geheim);
  if (!s) throw new Error('WORKER_HMAC_SLEUTEL_ONGELDIG');
  return createHmac('sha256', s).update(`${tijdstempel}.${lichaam}`, 'utf8').digest('hex');
}

export function verifieerWorkerVerzoekHmac(
  geheim: string,
  tijdstempel: string,
  lichaam: string,
  ontvangenHandtekening: unknown,
): boolean {
  try {
    const verwacht = berekenWorkerVerzoekHmac(geheim, tijdstempel, lichaam);
    return gelijkeHash(verwacht, ontvangenHandtekening);
  } catch {
    return false;
  }
}

export type EmailKanaalStatus = {
  vlag: boolean;
  klaar: boolean;
  actiefProfiel: EmailBezorgingProfielId | null;
  voorwaarde: readonly [string, string] | null;
  waarschuwing: string;
  bevroren?: boolean;
};

/** Перевіряє, чи поштовий канал доставки зараз аварійно заморожено власником (ADR-001 §5.2 п.1). */
export async function isEmailKanaalBevroren(): Promise<boolean> {
  try {
    const r = await getPool('systeem').query<{ kanaal_bevroren: boolean }>(
      "SELECT kanaal_bevroren FROM app.email_kanaal_bestuur WHERE id = 'globaal' LIMIT 1",
    );
    return r.rows[0]?.kanaal_bevroren === true;
  } catch {
    return false;
  }
}

/** Серверний стан готовності поштового каналу за зразком sms: { vlag, klaar, voorwaarde } (ADR-001 §1.3). */
export async function leesEmailKanaalGereedheid(vlagAan: boolean): Promise<EmailKanaalStatus> {
  const sleutelsOk = emailSleutelsGereed();
  const bevroren = await isEmailKanaalBevroren();
  let actiefProfiel: EmailBezorgingProfielId | null = null;
  let alleenEigenaar = false;
  try {
    const r = await getPool('systeem').query<{ id: EmailBezorgingProfielId; alleen_eigenaar_adressen: boolean }>(
      `SELECT id, alleen_eigenaar_adressen
         FROM app.email_bezorging_profielen
        WHERE actief = true AND proef_geslaagd_op IS NOT NULL
        ORDER BY prioriteit ASC
        LIMIT 1`,
    );
    if (r.rows[0]) {
      actiefProfiel = r.rows[0].id;
      alleenEigenaar = r.rows[0].alleen_eigenaar_adressen === true;
    }
  } catch {
    actiefProfiel = null;
  }
  const klaar = Boolean(vlagAan && sleutelsOk && actiefProfiel && !bevroren);
  const waarschuwing = bevroren
    ? 'EMAIL_CHANNEL_EMERGENCY_FROZEN'
    : actiefProfiel === 'local_smtp_relay'
      ? 'LOCAL_SMTP_HOME_IP_EXPOSURE_OWNER_ONLY'
      : alleenEigenaar
        ? 'OWNER_VERIFIED_ADDRESSES_ONLY'
        : '';
  return {
    vlag: vlagAan,
    klaar,
    actiefProfiel,
    voorwaarde: klaar ? null : EMAIL_VOORWAARDE,
    waarschuwing,
    bevroren,
  };
}

/**
 * Перевіряє, чи підтверджено поточну основну електронну адресу користувача (ADR-001: жорстка залежність 9-го способу).
 * Якщо адресу змінено й вона не підтверджена або вимкнення email_code перебуває у вікні wacht_op_afkoeling — повертає false.
 */
export async function isEmailAdresBevestigdVoorAanmelden(userId: string, email: string): Promise<boolean> {
  const schoonEmail = String(email || '').trim().toLowerCase();
  if (!userId || !schoonEmail || !schoonEmail.includes('@') || schoonEmail.endsWith('@extern.invalid')) return false;
  const pool = getPool('systeem');
  try {
    const afkoeling = await pool
      .query(
        `SELECT 1 FROM app.kritieke_wijziging_verzoeken
          WHERE user_id = $1
            AND status = 'wacht_op_afkoeling'
            AND soort IN ('email_code_uit', 'email_wijzigen')
          LIMIT 1`,
        [userId],
      )
      .catch(() => ({ rowCount: 0 }));
    if ((afkoeling.rowCount || 0) > 0) return false;

    const u = await pool.query<{ data: Record<string, unknown> }>(
      "SELECT data FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1",
      [userId],
    );
    const ud = u.rows[0]?.data;
    if (!ud || ud.status === 'onbevestigd' || ud.emailOnbevestigd === true) return false;
    if (String(ud.email || '').trim().toLowerCase() !== schoonEmail) return false;
    if (ud.emailVerified === true || Number(ud.emailBevestigdOp || 0) > 0) return true;

    const g = await pool.query(
      `SELECT 1 FROM app.records
        WHERE (
          (tbl = 'account_identities' AND data->>'accountId' = $1 AND data->>'provider' = 'google'
            AND COALESCE(data->>'status', 'active') <> 'disabled' AND lower(COALESCE(data->>'email', '')) = $2)
          OR
          (tbl = 'identity_method_bindings_v1' AND data->>'userId' = $1 AND data->>'method' IN ('google', 'email_code')
            AND data->>'status' = 'active' AND lower(COALESCE(data->>'email', '')) = $2)
        )
        LIMIT 1`,
      [userId, schoonEmail],
    );
    return (g.rowCount || 0) > 0;
  } catch {
    return false;
  }
}

/** Способи входу користувача, що зараз очікують вимкнення у вікні охолодження (ADR-001 §2.2 п.4). */
export async function methodenInAfkoeling(userId: string): Promise<Set<string>> {
  const uit = new Set<string>();
  if (!userId) return uit;
  try {
    const r = await getPool('systeem').query<{ soort: string; doel_methode: string }>(
      `SELECT soort, doel_methode
         FROM app.kritieke_wijziging_verzoeken
        WHERE user_id = $1 AND status = 'wacht_op_afkoeling'`,
      [userId],
    );
    for (const rij of r.rows) {
      if (rij.doel_methode) uit.add(rij.doel_methode);
      if (rij.soort === 'email_code_uit' || rij.soort === 'email_wijzigen') uit.add('email_code');
      if (rij.soort === 'telegram_ontkoppelen') uit.add('telegram');
      if (rij.soort === 'passkey_ontkoppelen') uit.add('passkey');
    }
  } catch {
    /* таблиця може бути ще не застосована під час модульних випробувань без бази даних */
  }
  return uit;
}
