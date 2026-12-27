import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { isOntvangerAdres } from '../shared/adres-controle';
import { ipv6Groepen } from '../shared/extern-bureaublad';
import {
  BOT_SNOOZE_GRENZEN,
  MAIL_TRANSPORT_GRENZEN,
  parseMailCallbackData,
  valideerSnoozeTot,
  type MailboxActieNaam,
  type ParsedMailCallback,
  type TelegramSnelleMailActie,
} from '../shared/mail-acties';
import type { Lade } from '../shared/ruimte-scheiding';
import { inLade } from './ecosysteem-koppelingen';
import { pinnedFetch, privateAddress } from './veilig-ophalen';

export type MailSendInput = {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  plainText: string;
  inReplyTo: string;
  references: string[];
};

const cleanHeader = (value: string, max = 998) => value.replace(/[\r\n\u0000]+/g, ' ').trim().slice(0, max);
const cleanBody = (value: string) => value.replace(/\u0000/g, '').replace(/\r?\n/g, '\r\n').trim().slice(0, 100000);

/* SEC-002 (aanv-gat-c-02): lengte vóór de expressie, lineaire adrescontrole (shared/adres-controle) / довжина перед виразом, лінійна перевірка */
export const normalizeMailRecipients = (value: unknown, max = 50) => {
  if (Array.isArray(value) ? value.length > max * 4 : String(value || '').length > 20000) {
    throw new Error('MAIL_RECIPIENTS_INVALID');
  }
  const raw = Array.isArray(value) ? value : String(value || '').split(/[;,]/);
  const items = [...new Set(raw.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean))];
  if (items.length > max || items.some((item) => !isOntvangerAdres(item))) {
    throw new Error('MAIL_RECIPIENTS_INVALID');
  }
  return items;
};

export const normalizeMailSendInput = (value: Record<string, unknown>): MailSendInput => {
  const to = normalizeMailRecipients(value.to);
  const cc = normalizeMailRecipients(value.cc);
  const bcc = normalizeMailRecipients(value.bcc);
  const subject = cleanHeader(String(value.subject || ''), 500);
  const plainText = cleanBody(String(value.plainText || value.body || ''));
  const inReplyTo = cleanHeader(String(value.inReplyTo || ''), 500);
  const references = Array.isArray(value.references)
    ? value.references.map((item) => cleanHeader(String(item || ''), 500)).filter(Boolean).slice(0, 30)
    : [];
  if (!to.length || !plainText) throw new Error(!to.length ? 'MAIL_RECIPIENTS_REQUIRED' : 'MAIL_BODY_REQUIRED');
  return { to, cc, bcc, subject, plainText, inReplyTo, references };
};

export const mailSendPayloadHash = (value: MailSendInput) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

const encodeSubject = (value: string) =>
  /^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;

export const buildGmailRawMessage = (value: MailSendInput) => {
  const headers = [
    `To: ${value.to.join(', ')}`,
    ...(value.cc.length ? [`Cc: ${value.cc.join(', ')}`] : []),
    ...(value.bcc.length ? [`Bcc: ${value.bcc.join(', ')}`] : []),
    `Subject: ${encodeSubject(value.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    ...(value.inReplyTo ? [`In-Reply-To: ${value.inReplyTo}`] : []),
    ...(value.references.length ? [`References: ${value.references.join(' ')}`] : []),
  ];
  return Buffer.from(`${headers.join('\r\n')}\r\n\r\n${value.plainText}`, 'utf8').toString('base64url');
};

export const mailCommandPolicySelfTest = () => {
  const normalized = normalizeMailSendInput({
    to: ['OWNER@EXAMPLE.COM', 'owner@example.com'],
    subject: 'Hello\r\nBcc: injected@example.com',
    plainText: 'Line 1\nLine 2',
  });
  const raw = Buffer.from(buildGmailRawMessage(normalized), 'base64url').toString('utf8');
  let invalidRejected = false;
  try {
    normalizeMailSendInput({ to: ['not-an-email'], plainText: 'x' });
  } catch {
    invalidRejected = true;
  }
  return [
    {
      id: 'mail-send-recipient-normalized-dedup',
      passed: normalized.to.length === 1 && normalized.to[0] === 'owner@example.com',
    },
    {
      id: 'mail-send-header-injection-removed',
      passed: !raw.includes('\r\nBcc: injected@example.com') && raw.includes('Subject: Hello Bcc: injected@example.com'),
    },
    { id: 'mail-send-body-crlf-normalized', passed: raw.includes('Line 1\r\nLine 2') },
    { id: 'mail-send-invalid-recipient-rejected', passed: invalidRejected },
    {
      id: 'mail-send-payload-hash-deterministic',
      passed: mailSendPayloadHash(normalized) === mailSendPayloadHash({ ...normalized }),
    },
  ];
};

// ───────────────────────── VERRIJK-001 (Хвиля 3A): RFC 8058 One-Click Unsubscribe, обмежений Snooze та швидкі дії Telegram ─────────────────────────

export const MAIL_OPDRACHTEN_DOSSIER_VLAG = 'crm-ecosysteem-dossier-v1';

let mailOpdrachtenVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;
export function zetMailOpdrachtenVlagVoorTest(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  mailOpdrachtenVlagOverride = fn;
}

let mailOpdrachtenVlagResolver: ((userId: string) => Promise<boolean> | boolean) | null = null;
export function zetMailOpdrachtenVlagResolver(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  mailOpdrachtenVlagResolver = fn;
}

export async function isMailOpdrachtenDossierAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  const fn = mailOpdrachtenVlagOverride ?? mailOpdrachtenVlagResolver;
  if (!fn) return false;
  try {
    return Boolean(await fn(userId));
  } catch {
    return false;
  }
}

export interface Rfc8058HeaderInvoer {
  listUnsubscribe?: string | string[];
  listUnsubscribePost?: string | string[];
  dkimSignature?: string | string[];
  dkimPass?: boolean;
}

function enkelvoudigeKop(waarde: string | string[] | undefined): { ok: true; value: string } | { ok: false } {
  if (Array.isArray(waarde)) {
    const nietLeeg = waarde.map((v) => String(v ?? '').trim()).filter(Boolean);
    if (nietLeeg.length !== 1) return { ok: false };
    return { ok: true, value: nietLeeg[0]! };
  }
  const s = String(waarde ?? '').trim();
  if (!s) return { ok: false };
  return { ok: true, value: s };
}

function isPubliekeHttpsUnsubscribeUrl(raw: string): boolean {
  if (!raw || raw.length > MAIL_TRANSPORT_GRENZEN.MAX_SOURCE_URL_CHARS) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return false;
  }
  const isIpLiteral = isIP(host) !== 0 || ipv6Groepen(host) !== null;
  if (isIpLiteral && privateAddress(host)) return false;
  return true;
}

function dkimDektUnsubscribeKoppen(dkimHeader: string): boolean {
  const m = /(?:^|;)\s*h\s*=\s*([^;]+)/i.exec(dkimHeader);
  if (!m) return false;
  const ondertekendeKoppen = new Set(
    m[1]!
      .split(':')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  return ondertekendeKoppen.has('list-unsubscribe') && ondertekendeKoppen.has('list-unsubscribe-post');
}

/**
 * Перевіряє суворі умови RFC 8058 One-Click Unsubscribe:
 *   1) Одиночний `List-Unsubscribe` із публічним `https://` URL (SSRF-безпечний, <= MAX_SOURCE_URL_CHARS);
 *   2) Одиночний `List-Unsubscribe-Post: List-Unsubscribe=One-Click`;
 *   3) Єдиний підпис `DKIM-Signature` (`dkimPass !== false`), де `h=` явно покриває `list-unsubscribe` і `list-unsubscribe-post`.
 */
export function valideerRfc8058Unsubscribe(
  headers: Rfc8058HeaderInvoer,
): { ok: true; url: string } | { ok: false; code: string } {
  const unsub = enkelvoudigeKop(headers.listUnsubscribe);
  if (!unsub.ok) return { ok: false, code: 'RFC8058_LIST_UNSUBSCRIBE_ONTBREEKT_OF_MEERVOUDIG' };

  const post = enkelvoudigeKop(headers.listUnsubscribePost);
  if (!post.ok || !/^List-Unsubscribe\s*=\s*One-Click$/i.test(post.value)) {
    return { ok: false, code: 'RFC8058_POST_HEADER_ONGELDIG' };
  }

  if (headers.dkimPass === false) {
    return { ok: false, code: 'RFC8058_DKIM_MISLUKT' };
  }
  const dkim = enkelvoudigeKop(headers.dkimSignature);
  if (!dkim.ok || !dkimDektUnsubscribeKoppen(dkim.value)) {
    return { ok: false, code: 'RFC8058_DKIM_DEKKING_ONTBREEKT' };
  }

  const targets = [...unsub.value.matchAll(/<([^>]+)>/g)].map((m) => m[1]!.trim());
  const httpsTargets = targets.filter((t) => /^https:\/\//i.test(t));
  if (httpsTargets.length !== 1 || !isPubliekeHttpsUnsubscribeUrl(httpsTargets[0]!)) {
    return { ok: false, code: 'RFC8058_URL_ONGELDIG_OF_ONVEILIG' };
  }

  return { ok: true, url: httpsTargets[0]! };
}

export type FetchVoorUnsubscribe = (
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<Response>;

export async function voerRfc8058UnsubscribeUit(
  userId: string,
  headers: Rfc8058HeaderInvoer,
  fetchFn: FetchVoorUnsubscribe = (url, init) => pinnedFetch(url, init, 15_000, 1024 * 1024),
): Promise<{ ok: true; status: number; url: string } | { ok: false; code: string; status?: number }> {
  if (!(await isMailOpdrachtenDossierAan(userId))) {
    return { ok: false, code: 'CRM_ECOSYSTEEM_DOSSIER_UIT', status: 403 };
  }
  const check = valideerRfc8058Unsubscribe(headers);
  if (!check.ok) return { ok: false, code: check.code, status: 422 };

  const resp = await fetchFn(check.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'List-Unsubscribe=One-Click',
  });
  if (resp.status >= 200 && resp.status < 300) {
    return { ok: true, status: resp.status, url: check.url };
  }
  return { ok: false, code: 'RFC8058_PROVIDER_WEIGERING', status: resp.status };
}

// ───────────────────────── Обмежена черга відкладення й ремонту (BOT_SNOOZE_*) ─────────────────────────

export interface SnoozeQueueItem {
  id: string;
  messageId: string;
  untilMs: number;
  attempts: number;
  leaseUntilMs: number;
  status: 'active' | 'repair';
}

export interface BoundedSnoozeState {
  version: number;
  active: SnoozeQueueItem[];
  repair: SnoozeQueueItem[];
}

export function legeSnoozeState(): BoundedSnoozeState {
  return { version: BOT_SNOOZE_GRENZEN.STATE_VERSION, active: [], repair: [] };
}

/**
 * Додає або оновлює відкладення листа у межах інваріантів `BOT_SNOOZE_GRENZEN` (ACTIVE_HARD_LIMIT=60,
 * TRACKED_HARD_LIMIT=48, MIN_DELAY_MS=1хв, MAX_DELAY_MS=365дн).
 */
export function planBegrensdeMailSnooze(
  state: BoundedSnoozeState,
  input: { messageId: string; untilMs: number; nowMs?: number; taal?: 'uk' | 'nl' },
):
  | { ok: true; state: BoundedSnoozeState; item: SnoozeQueueItem; label: string }
  | { ok: false; code: 'INVALID_SNOOZE_TIME' | 'SNOOZE_LIMIT_REACHED' | 'INVALID_MESSAGE_ID'; fout: string } {
  const nl = input.taal === 'nl';
  const messageId = String(input.messageId || '').trim();
  if (!/^[a-zA-Z0-9_-]{5,128}$/.test(messageId)) {
    return {
      ok: false,
      code: 'INVALID_MESSAGE_ID',
      fout: nl ? 'Ongeldige bericht-id.' : 'Некоректний ідентифікатор листа.',
    };
  }
  const nowMs = input.nowMs ?? Date.now();
  const check = valideerSnoozeTot(input.untilMs, nowMs);
  if (!check.ok) {
    return { ok: false, code: check.code, fout: check.fout };
  }

  const active = state.active.filter((x) => x.messageId !== messageId);
  const bestaande = state.active.find((x) => x.messageId === messageId);
  if (!bestaande) {
    if (
      state.active.length >= BOT_SNOOZE_GRENZEN.TRACKED_HARD_LIMIT ||
      state.active.length >= BOT_SNOOZE_GRENZEN.ACTIVE_HARD_LIMIT
    ) {
      return {
        ok: false,
        code: 'SNOOZE_LIMIT_REACHED',
        fout: nl
          ? `Limiet voor actief uitstel bereikt (${BOT_SNOOZE_GRENZEN.TRACKED_HARD_LIMIT}).`
          : `Досягнуто ліміту активних відкладень (${BOT_SNOOZE_GRENZEN.TRACKED_HARD_LIMIT}).`,
      };
    }
  }

  const item: SnoozeQueueItem = {
    id: bestaande?.id ?? `snz_${createHash('sha256').update(`${messageId}|${check.until}`).digest('hex').slice(0, 16)}`,
    messageId,
    untilMs: check.until,
    attempts: bestaande?.attempts ?? 0,
    leaseUntilMs: 0,
    status: 'active',
  };
  return {
    ok: true,
    state: { version: BOT_SNOOZE_GRENZEN.STATE_VERSION, active: [...active, item], repair: [...state.repair] },
    item,
    label: BOT_SNOOZE_GRENZEN.LABEL_NAME,
  };
}

/**
 * Обробляє невдалу спробу виконання відкладення: оновлює lease (`LEASE_MS = 2 хв`) та після вичерпання
 * `MAX_ATTEMPTS = 8` переносить запис до обмеженої черги відновлення (`REPAIR_HARD_LIMIT = 48`).
 */
export function registreerSnoozePogingMislukt(
  state: BoundedSnoozeState,
  messageId: string,
  nowMs: number = Date.now(),
): { state: BoundedSnoozeState; movedToRepair: boolean } {
  const idx = state.active.findIndex((x) => x.messageId === messageId);
  if (idx < 0) return { state, movedToRepair: false };

  const cur = state.active[idx]!;
  const nextAttempts = cur.attempts + 1;
  if (nextAttempts >= BOT_SNOOZE_GRENZEN.MAX_ATTEMPTS) {
    const restActive = state.active.filter((_, i) => i !== idx);
    const repairItem: SnoozeQueueItem = { ...cur, attempts: nextAttempts, leaseUntilMs: 0, status: 'repair' };
    const nextRepair = [...state.repair.filter((x) => x.messageId !== messageId), repairItem].slice(
      -BOT_SNOOZE_GRENZEN.REPAIR_HARD_LIMIT,
    );
    return {
      state: { version: BOT_SNOOZE_GRENZEN.STATE_VERSION, active: restActive, repair: nextRepair },
      movedToRepair: true,
    };
  }

  const updated: SnoozeQueueItem = {
    ...cur,
    attempts: nextAttempts,
    leaseUntilMs: nowMs + BOT_SNOOZE_GRENZEN.LEASE_MS,
  };
  const nextActive = state.active.map((x, i) => (i === idx ? updated : x));
  return {
    state: { version: BOT_SNOOZE_GRENZEN.STATE_VERSION, active: nextActive, repair: [...state.repair] },
    movedToRepair: false,
  };
}

// ───────────────────────── Виконавець швидких поштових дій Telegram ─────────────────────────

export interface TelegramMailActieUitvoerder {
  haalRfc822?: (lade: Lade, messageId: string, connectionId?: string) => Promise<Buffer>;
  wijzigBericht?: (
    lade: Lade,
    actie: Exclude<TelegramSnelleMailActie, 'eml' | 'unsubscribe'> | MailboxActieNaam,
    messageId: string,
    connectionId?: string,
  ) => Promise<{ ok: boolean; nieuweLabels?: string[] }>;
  haalUnsubscribeHeaders?: (lade: Lade, messageId: string, connectionId?: string) => Promise<Rfc8058HeaderInvoer>;
  fetchUnsubscribe?: FetchVoorUnsubscribe;
  runInLade?: <T>(lade: Lade, fn: () => Promise<T>) => Promise<T>;
}

export type TelegramMailActieResultaat =
  | {
      ok: true;
      actie: ParsedMailCallback['actie'];
      messageId: string;
      connectionId?: string;
      ruimte: 'prive' | 'technisch';
      emlBytes?: Buffer;
      nieuweLabels?: string[];
      unsubscribeStatus?: number;
    }
  | { ok: false; code: string; status: number };

/**
 * Розбирає `callback_data` (`<= 64` байти через `shared/mail-acties.ts`) і виконує швидку дію над листом
 * (`eml`, `archive`, `trash`, `spam`, `unsubscribe`) у межах `Lade` та за прапорцем `crm-ecosysteem-dossier-v1`.
 */
export async function voerTelegramMailActieUit(
  lade: Lade,
  rawCallbackData: string,
  uitvoerder: TelegramMailActieUitvoerder = {},
): Promise<TelegramMailActieResultaat> {
  if (!(await isMailOpdrachtenDossierAan(lade.userId))) {
    return { ok: false, code: 'CRM_ECOSYSTEEM_DOSSIER_UIT', status: 403 };
  }
  const raw = String(rawCallbackData || '');
  if (!raw || Buffer.byteLength(raw, 'utf8') > 64) {
    return { ok: false, code: 'TELEGRAM_CALLBACK_ONGELDIG', status: 400 };
  }
  const parsed = parseMailCallbackData(raw);
  if (!parsed) {
    return { ok: false, code: 'TELEGRAM_CALLBACK_ONGELDIG', status: 400 };
  }

  const run = uitvoerder.runInLade ?? ((l: Lade, fn: () => Promise<TelegramMailActieResultaat>) => inLade(l, () => fn()));
  return run(lade, async () => {
    if (parsed.actie === 'eml') {
      if (!uitvoerder.haalRfc822) {
        return { ok: false, code: 'EML_BRON_NIET_BESCHIKBAAR', status: 501 };
      }
      const bytes = await uitvoerder.haalRfc822(lade, parsed.messageId, parsed.connectionId);
      if (bytes.length > MAIL_TRANSPORT_GRENZEN.MAX_INCOMING_ATTACHMENT_BYTES) {
        return { ok: false, code: 'EML_TE_GROOT', status: 413 };
      }
      return {
        ok: true,
        actie: 'eml',
        messageId: parsed.messageId,
        connectionId: parsed.connectionId,
        ruimte: lade.ruimte,
        emlBytes: bytes,
      };
    }

    if (parsed.actie === 'unsubscribe') {
      if (!uitvoerder.haalUnsubscribeHeaders) {
        return { ok: false, code: 'UNSUBSCRIBE_KOPPEN_ONTBREKEN', status: 422 };
      }
      const headers = await uitvoerder.haalUnsubscribeHeaders(lade, parsed.messageId, parsed.connectionId);
      const res = await voerRfc8058UnsubscribeUit(lade.userId, headers, uitvoerder.fetchUnsubscribe);
      if (!res.ok) {
        return { ok: false, code: res.code, status: res.status ?? 422 };
      }
      return {
        ok: true,
        actie: 'unsubscribe',
        messageId: parsed.messageId,
        connectionId: parsed.connectionId,
        ruimte: lade.ruimte,
        unsubscribeStatus: res.status,
      };
    }

    if (!uitvoerder.wijzigBericht) {
      return { ok: false, code: 'MAIL_MUTATIE_NIET_BESCHIKBAAR', status: 501 };
    }
    // «trash» переміщує лист до кошика без безповоротного знищення (fail-closed)
    const mod = await uitvoerder.wijzigBericht(lade, parsed.actie, parsed.messageId, parsed.connectionId);
    if (!mod.ok) {
      return { ok: false, code: 'MAIL_MUTATIE_MISLUKT', status: 502 };
    }
    return {
      ok: true,
      actie: parsed.actie,
      messageId: parsed.messageId,
      connectionId: parsed.connectionId,
      ruimte: lade.ruimte,
      nieuweLabels: mod.nieuweLabels,
    };
  });
}
