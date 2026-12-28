// Opstellen van mail op de server: concepten (eerst lokaal in PostgreSQL, daarna naar Gmail gesynchroniseerd), direct verzenden en uitgestelde
// verzending via de wachtrij app.mail_queue (0016). Gmail wordt benaderd via de bestaande Google-suite-token (principal) en de REST-API:
// users.drafts.create/update/delete en users.messages.send. Geen IMAP/SMTP.
//
// GESCHEIDEN GEGEVENSRUIMTES (20.10.2026, migratie 0083): een concept en een geplande verzending horen bij (mens, ruimte), niet
// bij de mens alleen. Wie in het technische profiel werkt, ziet dus de eigen concepten — of, met de stand 'gedeeld', bewust
// dezelfde als in zijn persoonlijke ruimte. De lade komt uitsluitend van de poort (backend/mail-ruimte.ts); een rij zonder
// `ruimte` is persoonlijk, dus elk bestaand concept en elke geplande verzending blijft precies waar hij was.
import { error, json } from '../server/platform';
import { rateLimit } from '../server/platform/beveiliging';
import { can, denyMutation } from './rbac';
import { auditToevoegen } from '../server/platform/audit';
import { meld } from './melder';
import { keuzeVan, standVan } from './ruimte-scheiding';
import { ladeVoor } from '../shared/ruimte-scheiding';
import { getPool } from '../server/platform/pg';
import { googleSuiteMailProviderSnapshot, googleSuitePrincipalAccessToken } from './google-suite-inrichting';
import { mailHtmlToPlainText, normalizeOutboundMailHtml } from './mail-opstel-html';
import { buildMime, encodeWord, headerSafe, parseAddressList, toGmailRaw } from './mail-mime';
import { ladeVereist } from './mail-ruimte';
import { sqlLadeWaar, type Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { SERVICE_HOSTS } from './uitrol-identiteit';
import {
  resolveIsolatedReplyContext,
  safeReplyTargetAndRecipients,
  type BccIsolatieBericht,
} from '../shared/mail-bcc-isolatie';
import type { MailKanaalVervoer } from '../shared/mail-aanbieder-grenzen';
import { mailAanbieder, type MailServerAdres } from '../shared/mail-aanbieders';
import { smtpVerzendMeerdere } from './email-bevestiging-bezorging';
import { MAIL_IMAP_SLEUTEL_NAAM, mailImapAad } from './mail-imap';
import { isGeslotenFout, ontzegel } from './sleutelkluis';

const systeem = (sql: string, params: unknown[] = []) => getPool('systeem').query(sql, params);

// ------------------------------------------------------------------ in welke LADE staat dit concept, deze verzending?
// Gescheiden gegevensruimtes (0083): een concept en een geplande verzending horen bij (mens, ruimte). De lade komt van de
// poort (backend/mail-ruimte.ts) en nooit uit de invoer. `W` is de WHERE-voorwaarde op $1, `R` de ruimte van een nieuwe rij.
// De wachtrij-cron (runMailQueue) en het afleveren zelf werken op een rij die haar ruimte AL draagt en adresseren haar op
// `id`: zij hoeven dus geen lade en mogen er ook geen kiezen.
const W = (lade: Lade, param = 1) => sqlLadeWaar('ruimte', lade, param);
const R = (lade: Lade) => (lade.ruimte === 'technisch' ? 'technisch' : 'prive');

// ---------------------------------------------------------------- types
export type ComposeInput = {
  to?: string; cc?: string; bcc?: string; subject?: string; html?: string; plainText?: string; accountId?: string; threadId?: string; localId?: string;
  /** Додаткова підтверджена адреса надсилання (Send-As alias) і бажане ім’я відправника. */
  fromAliasEmail?: string; fromDisplayName?: string;
  /** Транспорт відправлення ('google' | 'microsoft' | 'smtp'); типово 'google' або визначається за префіксом accountId. */
  vervoerSoort?: MailKanaalVervoer;
  /** Antwoordconcept: id van het Gmail-bericht waarop geantwoord wordt (dan komt het concept in Gmail in dezelfde conversatie). */
  replyToMessageId?: string; replyAll?: boolean; anchorMessageId?: string;
  /** Bijlagen bij verzenden/plannen (base64). Concepten in Gmail krijgen ze niet mee. */
  attachments?: Array<{ filename?: string; contentType?: string; data?: string }>;
};
export type DraftRow = {
  id: string; localId: string; accountId: string; threadId: string; to: string; cc: string; bcc: string; subject: string; html: string; plainText: string;
  gmailDraftId: string; syncStatus: 'local' | 'synced' | 'error'; syncError: string; version: number; updatedAt: number;
};
export type QueueRow = {
  id: string; accountId: string; sendAt: number; status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled'; attempts: number; lastError: string;
  sentAt: number | null; to: string; subject: string; preview: string;
};
type Bijlage = { filename: string; contentType: string; dataBase64: string };
type Payload = { to: string[]; cc: string[]; bcc: string[]; subject: string; html: string; plainText: string; draftLocalId?: string; threadId?: string; fromAliasEmail?: string; fromDisplayName?: string; attachments?: Bijlage[]; vervoerSoort?: MailKanaalVervoer };
const MAX_BIJLAGEN = 20, MAX_BIJLAGE_BYTES = 8 * 1024 * 1024;

/** Verbinding met de provider; vervangbaar in tests. */
export interface MailTransport {
  resolve(userId: string, accountId: string): Promise<{ accountId: string; email: string; displayName: string } | null>;
  send(userId: string, accountId: string, rawMime: string, threadId?: string): Promise<{ id: string; threadId: string }>;
  draftUpsert(userId: string, accountId: string, gmailDraftId: string, rawMime: string, threadId?: string): Promise<{ id: string }>;
  /** Kopregels van het bericht waarop geantwoord wordt (optioneel; zonder: het concept staat los in Gmail). */
  replyHeaders?(userId: string, accountId: string, messageId: string): Promise<ReplyKop | null>;
  /** Optionele volledige threadberichten voor strikte BCC-isolatie bij het opslaan van antwoordconcepten. */
  threadMessages?(userId: string, accountId: string, threadId: string): Promise<BccIsolatieBericht[] | null>;
  draftDelete(userId: string, accountId: string, gmailDraftId: string): Promise<void>;
}

export type ReplyKop = {
  messageIdHeader: string; references: string; inReplyTo?: string; subject: string; from: string; replyTo: string; to: string; cc: string;
  bcc?: string; receivedAt?: number; labelIds?: string[];
};

export class ProviderError extends Error {
  constructor(message: string, readonly status = 0, readonly permanent = false) { super(message); }
}

const gmail = async (token: string, path: string, init: RequestInit = {}) =>
  fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, {
    ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...((init.headers as Record<string, string>) || {}) }, signal: AbortSignal.timeout(30_000),
  });

export const gmailTransport: MailTransport = {
  async resolve(userId, accountId) {
    const snapshot = await googleSuiteMailProviderSnapshot(userId);
    const account = ((accountId && accountId !== 'all' ? snapshot.accounts.find((a) => a.id === accountId) : null) || snapshot.account || snapshot.accounts[0]) as { id: string; email: string; displayName: string; status: string } | null | undefined;
    if (!account || account.status !== 'connected') return null;
    return { accountId: account.id, email: account.email, displayName: account.displayName || '' };
  },
  async send(userId, accountId, rawMime, threadId) {
    const token = await tokenFor(userId, accountId);
    let res = await gmail(token, '/messages/send', { method: 'POST', body: JSON.stringify({ raw: toGmailRaw(rawMime), ...(threadId ? { threadId } : {}) }) });
    if (!res.ok && threadId && (res.status === 400 || res.status === 404)) {
      res = await gmail(token, '/messages/send', { method: 'POST', body: JSON.stringify({ raw: toGmailRaw(rawMime) }) });
    }
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new ProviderError(`GMAIL_SEND_${res.status}`, res.status, res.status >= 400 && res.status < 500 && res.status !== 429);
    return { id: String(body.id || ''), threadId: String(body.threadId || '') };
  },
  async replyHeaders(userId, accountId, messageId) {
    const token = await tokenFor(userId, accountId);
    const namen = ['Message-ID', 'References', 'In-Reply-To', 'Subject', 'From', 'Reply-To', 'To', 'Cc', 'Bcc'];
    const res = await gmail(token, `/messages/${encodeURIComponent(messageId)}?format=metadata&${namen.map((n) => `metadataHeaders=${encodeURIComponent(n)}`).join('&')}`);
    if (!res.ok) return null;
    const body: any = await res.json().catch(() => ({}));
    const kop = (n: string) => String((body?.payload?.headers || []).find((h: any) => String(h?.name || '').toLowerCase() === n.toLowerCase())?.value || '');
    return {
      messageIdHeader: kop('Message-ID'), references: kop('References'), inReplyTo: kop('In-Reply-To'),
      subject: kop('Subject'), from: kop('From'), replyTo: kop('Reply-To'), to: kop('To'), cc: kop('Cc'), bcc: kop('Bcc'),
      labelIds: Array.isArray(body?.labelIds) ? body.labelIds.map((l: unknown) => String(l)) : undefined,
    };
  },
  async draftUpsert(userId, accountId, gmailDraftId, rawMime, threadId) {
    const token = await tokenFor(userId, accountId);
    const message = { raw: toGmailRaw(rawMime), ...(threadId ? { threadId } : {}) };
    if (gmailDraftId) {
      const res = await gmail(token, `/drafts/${encodeURIComponent(gmailDraftId)}`, { method: 'PUT', body: JSON.stringify({ message }) });
      if (res.ok) return { id: gmailDraftId };
      if (res.status !== 404) throw new ProviderError(`GMAIL_DRAFT_UPDATE_${res.status}`, res.status);
      // het concept bestaat in Gmail niet meer (bv. daar verwijderd): opnieuw aanmaken
    }
    const res = await gmail(token, '/drafts', { method: 'POST', body: JSON.stringify({ message }) });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok || !body.id) throw new ProviderError(`GMAIL_DRAFT_CREATE_${res.status}`, res.status);
    return { id: String(body.id) };
  },
  async draftDelete(userId, accountId, gmailDraftId) {
    if (!gmailDraftId) return;
    const token = await tokenFor(userId, accountId);
    const res = await gmail(token, `/drafts/${encodeURIComponent(gmailDraftId)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new ProviderError(`GMAIL_DRAFT_DELETE_${res.status}`, res.status);
  },
};

async function tokenFor(userId: string, accountId: string): Promise<string> {
  const snapshot = await googleSuiteMailProviderSnapshot(userId);
  const account = (accountId && accountId !== 'all' ? snapshot.accounts.find((a) => a.id === accountId) : null) || snapshot.account || snapshot.accounts[0];
  if (!account || account.status !== 'connected') throw new ProviderError('MAIL_ACCOUNT_NOT_CONNECTED', 409, true);
  return googleSuitePrincipalAccessToken(userId, (account as { principalId: string }).principalId, 'mail');
}

let transport: MailTransport = gmailTransport;
let customTransport = false;
/** Alleen voor tests: de provider vervangen. */
export const setMailTransport = (impl: MailTransport | null) => {
  customTransport = Boolean(impl);
  transport = impl ?? gmailTransport;
};

export type MicrosoftMailVerzender = (
  userId: string,
  accountId: string,
  payload: {
    subject: string;
    html: string;
    plainText: string;
    to: string[];
    cc: string[];
    bcc: string[];
    attachments?: Bijlage[];
  },
) => Promise<{ id: string; threadId: string; email: string }>;

let microsoftVerzender: MicrosoftMailVerzender | null = null;
/** Реєструє обробник надсилання через Microsoft Graph з backend/index.ts без циклічних імпортів. */
export const registreerMicrosoftMailVerzender = (fn: MicrosoftMailVerzender | null) => {
  microsoftVerzender = fn;
};

const bareAdres = (rauw: string): string => {
  const parsed = parseAddressList(rauw).valid[0] || String(rauw || '').trim();
  const m = /<([^<>@\s]+@[^<>@\s]+)>/.exec(parsed);
  return (m ? m[1] : parsed).trim().toLowerCase();
};

function ontcijferVervoerEnAccount(accountId: unknown, opgegevenSoort?: MailKanaalVervoer): { vervoerSoort: MailKanaalVervoer; accountId: string } {
  const rauw = String(accountId ?? '').slice(0, 300);
  if (rauw.startsWith('microsoft:')) return { vervoerSoort: 'microsoft', accountId: rauw.slice(10) };
  if (rauw.startsWith('imap:')) return { vervoerSoort: 'smtp', accountId: rauw.slice(5) };
  if (rauw.startsWith('google:')) return { vervoerSoort: 'google', accountId: rauw.slice(7) };
  const soort: MailKanaalVervoer = opgegevenSoort === 'microsoft' || opgegevenSoort === 'smtp' ? opgegevenSoort : 'google';
  return { vervoerSoort: soort, accountId: rauw };
}

async function smtpVerzendenVanuitRij(
  userId: string,
  ruimte: 'prive' | 'technisch',
  accountId: string,
  payload: Payload,
): Promise<{ id: string; threadId: string }> {
  const r = await systeem(
    `SELECT id, aanbieder, adres, geheim, actief, status, smtp_host, smtp_poort, smtp_tls_modus
     FROM app.mail_imap_koppeling
     WHERE user_id = $1 AND ruimte = $2 AND id = $3
     LIMIT 1`,
    [userId, ruimte, accountId],
  );
  const rij = r.rows[0] as {
    id: string;
    aanbieder: string;
    adres: string;
    geheim: string;
    actief: boolean;
    status: string;
    smtp_host?: string | null;
    smtp_poort?: number | null;
    smtp_tls_modus?: string | null;
  } | undefined;
  if (!rij || rij.actief !== true || rij.status === 'ontkoppeld') {
    throw new ProviderError('MAIL_ACCOUNT_NOT_CONNECTED', 409, true);
  }
  let wachtwoord = '';
  try {
    wachtwoord = await ontzegel({ userId, ruimte }, 'app.mail_imap_koppeling', rij.geheim, mailImapAad(userId, rij.id, ruimte), MAIL_IMAP_SLEUTEL_NAAM);
  } catch (e) {
    if (isGeslotenFout(e)) throw new ProviderError('SLEUTELKLUIS_GESLOTEN', 423, true);
    throw new ProviderError('MAIL_SMTP_SECRET_FAILED', 500, true);
  }
  let smtp: MailServerAdres | undefined;
  if (rij.smtp_host && rij.smtp_poort) {
    smtp = {
      host: String(rij.smtp_host),
      poort: Number(rij.smtp_poort),
      versleuteling: rij.smtp_tls_modus === 'starttls' ? 'starttls' : 'tls',
    };
  } else {
    smtp = mailAanbieder(rij.aanbieder)?.smtp;
  }
  if (!smtp?.host || !smtp.poort) throw new ProviderError('MAIL_SMTP_CONFIG_ONTBREEKT', 400, true);
  const alleOntvangers = [...payload.to, ...payload.cc, ...payload.bcc].map(bareAdres).filter(Boolean);
  if (!alleOntvangers.length) throw new ProviderError('MAIL_RECIPIENT_REQUIRED', 400, true);
  // Для SMTP Bcc-адреси ніколи не додаються в MIME-заголовки: вони передаються лише на рівні RCPT TO.
  const rawMime = mimeOf({ ...payload, bcc: [] }, rij.adres);
  const verzonden = await smtpVerzendMeerdere(
    {
      host: smtp.host,
      poort: smtp.poort,
      versleuteling: smtp.versleuteling,
      requireTLS: true,
      rejectUnauthorized: true,
      gebruiker: rij.adres,
      wachtwoord,
    },
    rij.adres,
    alleOntvangers,
    rawMime,
  );
  return { id: verzonden.berichtId, threadId: '' };
}

// ---------------------------------------------------------------- validatie
const MAX_RECIPIENTS = 50;
const MAX_SUBJECT = 998;
/** SEC-002 (keten-config-04): bovengrens voor de ruwe HTML-invoer (tekens) vóór elke bewerking. */
export const MAX_HTML_INVOER = 2_000_000;

function normalizePayload(input: ComposeInput, requireRecipient: boolean, maxOntvangers = MAX_RECIPIENTS): { ok: true; payload: Payload } | { ok: false; code: string } {
  const to = parseAddressList(String(input.to ?? ''));
  const cc = parseAddressList(String(input.cc ?? ''));
  const bcc = parseAddressList(String(input.bcc ?? ''));
  if (to.invalid.length || cc.invalid.length || bcc.invalid.length) return { ok: false, code: 'MAIL_RECIPIENT_INVALID' };
  if (to.valid.length + cc.valid.length + bcc.valid.length > maxOntvangers) return { ok: false, code: 'MAIL_TOO_MANY_RECIPIENTS' };
  if (requireRecipient && !(to.valid.length + cc.valid.length + bcc.valid.length)) return { ok: false, code: 'MAIL_RECIPIENT_REQUIRED' };
  // SEC-002 (keten-config-04): een lichaam ver boven wat bewaard wordt (250 000 tekens na opschonen) wordt niet eens bewerkt.
  if (String(input.html ?? '').length > MAX_HTML_INVOER) return { ok: false, code: 'MAIL_BODY_TOO_LARGE' };
  const html = normalizeOutboundMailHtml(input.html ?? '');
  const plainInput = String(input.plainText ?? '').replace(/\u0000/g, '').slice(0, 100_000);
  const plainText = plainInput.trim() ? plainInput : mailHtmlToPlainText(html);
  if (requireRecipient && !plainText.trim()) return { ok: false, code: 'MAIL_BODY_REQUIRED' };
  const ruw = Array.isArray(input.attachments) ? input.attachments : [];
  if (ruw.length > MAX_BIJLAGEN) return { ok: false, code: 'MAIL_TOO_MANY_ATTACHMENTS' };
  const attachments: Bijlage[] = [];
  let totaal = 0;
  for (const a of ruw) {
    const data = String(a?.data ?? '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || !data) return { ok: false, code: 'MAIL_ATTACHMENT_INVALID' };
    totaal += Math.floor(data.length * 3 / 4);
    if (totaal > MAX_BIJLAGE_BYTES) return { ok: false, code: 'MAIL_ATTACHMENTS_TOO_LARGE' };
    attachments.push({ filename: headerSafe(String(a?.filename ?? 'bijlage'), 200) || 'bijlage', contentType: String(a?.contentType ?? '').slice(0, 120), dataBase64: data });
  }
  const rawAlias = String(input.fromAliasEmail ?? '').trim();
  let fromAliasEmail = '';
  if (rawAlias) {
    const parsedAlias = parseAddressList(rawAlias);
    if (parsedAlias.invalid.length || parsedAlias.valid.length !== 1) return { ok: false, code: 'MAIL_SENDER_ALIAS_INVALID' };
    fromAliasEmail = bareAdres(parsedAlias.valid[0]);
    if (!fromAliasEmail) return { ok: false, code: 'MAIL_SENDER_ALIAS_INVALID' };
  }
  const fromDisplayName = headerSafe(String(input.fromDisplayName ?? ''), 120);
  return { ok: true, payload: { to: to.valid, cc: cc.valid, bcc: bcc.valid, subject: headerSafe(String(input.subject ?? ''), MAX_SUBJECT), html, plainText, ...(input.threadId ? { threadId: String(input.threadId).slice(0, 300) } : {}), ...(fromAliasEmail ? { fromAliasEmail, ...(fromDisplayName ? { fromDisplayName } : {}) } : {}), ...(attachments.length ? { attachments } : {}) } };
}

const mimeOf = (payload: Payload, from?: string) => buildMime({ ...(from ? { from } : {}), to: payload.to, cc: payload.cc, bcc: payload.bcc, subject: payload.subject, html: payload.html, plainText: payload.plainText, ...(payload.attachments?.length ? { attachments: payload.attachments } : {}) });
const fromHeader = (a: { email: string; displayName: string }) => (a.displayName ? `${encodeWord(a.displayName)} <${a.email}>` : a.email);
const errorCode = (e: unknown) => (e instanceof ProviderError || e instanceof Error ? String(e.message).slice(0, 120) : 'UNKNOWN');

// ---------------------------------------------------------------- concepten
const draftOf = (r: any): DraftRow => ({
  id: r.id, localId: r.local_id, accountId: r.account_id, threadId: r.thread_id, to: r.to_addrs, cc: r.cc_addrs, bcc: r.bcc_addrs, subject: r.subject, html: r.html, plainText: r.plain_text,
  gmailDraftId: r.gmail_draft_id, syncStatus: r.sync_status, syncError: r.sync_error, version: r.version, updatedAt: new Date(r.updated_at).getTime(),
});

// Kopregels van het originele bericht: 10 min in het geheugen (een concept wordt tijdens het typen vaak bewaard).
const kopCache = new Map<string, { op: number; kop: ReplyKop | null }>();
async function antwoordKop(userId: string, accountId: string, messageId: string): Promise<ReplyKop | null> {
  const sleutel = `${userId}|${accountId}|${messageId}`, nu = Date.now(), c = kopCache.get(sleutel);
  if (c && nu - c.op < 600_000) return c.kop;
  const kop = await transport.replyHeaders!(userId, accountId, messageId).catch(() => null);
  if (kopCache.size > 500) kopCache.clear();
  kopCache.set(sleutel, { op: nu, kop });
  return kop;
}

/**
 * Concept bewaren: EERST in PostgreSQL (nooit verloren), daarna naar Gmail. Een fout bij Gmail laat het lokale concept intact en zet
 * sync_status op "error"; de volgende keer bewaren (of een nieuwe poging) probeert het opnieuw.
 */
export async function saveDraft(userId: string, input: ComposeInput): Promise<{ draft: DraftRow } | { error: string }> {
  const lade = ladeVereist(userId);
  const localId = String(input.localId ?? '').trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(localId)) return { error: 'MAIL_DRAFT_ID_INVALID' };
  const normalized = normalizePayload(input, false);
  if (!normalized.ok) return { error: normalized.code };
  const p = normalized.payload;
  const { vervoerSoort, accountId } = ontcijferVervoerEnAccount(input.accountId, input.vervoerSoort);
  const saved = await systeem(
    `INSERT INTO app.mail_drafts (user_id, ruimte, local_id, account_id, thread_id, to_addrs, cc_addrs, bcc_addrs, subject, html, plain_text)
     VALUES ($1,'${R(lade)}',$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (user_id, ruimte, local_id) DO UPDATE SET account_id = EXCLUDED.account_id, thread_id = EXCLUDED.thread_id, to_addrs = EXCLUDED.to_addrs, cc_addrs = EXCLUDED.cc_addrs,
       bcc_addrs = EXCLUDED.bcc_addrs, subject = EXCLUDED.subject, html = EXCLUDED.html, plain_text = EXCLUDED.plain_text, version = app.mail_drafts.version + 1, updated_at = now()
     RETURNING *`,
    [userId, localId, accountId, p.threadId ?? '', String(input.to ?? '').slice(0, 4000), String(input.cc ?? '').slice(0, 4000), String(input.bcc ?? '').slice(0, 4000), p.subject, p.html, p.plainText]);
  let row = saved.rows[0];
  const empty = !p.subject.trim() && !p.plainText.trim() && !String(input.to ?? '').trim() && !String(input.cc ?? '').trim() && !String(input.bcc ?? '').trim();
  if (!empty && (customTransport || vervoerSoort === 'google')) {
    try {
      const account = await transport.resolve(userId, accountId);
      if (!account) throw new ProviderError('MAIL_ACCOUNT_NOT_CONNECTED', 409);
      const version = row.version;
      let to = parseAddressList(String(input.to ?? '')).valid; // een concept mag zonder (geldige) ontvanger
      let cc = p.cc, subject = p.subject, inReplyTo = '', references = '';
      let doelThreadId = p.threadId || undefined;
      // Antwoordconcept: strikte BCC-isolatie via resolveIsolatedReplyContext + safeReplyTargetAndRecipients,
      // zodat BCC-ontvangers en kruistak-headers nooit in een bewaard concept terechtkomen.
      const replyId = String(input.replyToMessageId ?? '');
      if (p.threadId && /^[A-Za-z0-9_-]{6,120}$/.test(replyId) && transport.replyHeaders) {
        const kop = await antwoordKop(userId, account.accountId, replyId);
        if (kop) {
          const basisBericht: BccIsolatieBericht = {
            id: replyId,
            threadId: p.threadId,
            accountId: account.accountId,
            sourceAccountId: account.accountId,
            sourceAccountEmail: account.email,
            internetMessageId: kop.messageIdHeader,
            inReplyTo: kop.inReplyTo || '',
            references: kop.references,
            subject: kop.subject,
            from: kop.from,
            replyTo: kop.replyTo,
            to: kop.to,
            cc: kop.cc,
            bcc: kop.bcc || '',
            receivedAt: kop.receivedAt,
            labelIds: kop.labelIds,
          };
          const threadBerichten = transport.threadMessages
            ? await transport.threadMessages(userId, account.accountId, p.threadId).catch(() => null)
            : null;
          const berichten = threadBerichten && threadBerichten.length > 0 ? threadBerichten : [basisBericht];
          const anchorId = String(input.anchorMessageId ?? '').trim();
          const replyMode = input.replyAll ? 'all' : 'sender';
          const { isolated, replyPlan } = resolveIsolatedReplyContext(berichten, {
            anchorMessageId: anchorId || replyId,
            replyToMessageId: replyId,
            replyMode,
            ownEmails: [account.email],
          });
          const effectiefPlan = replyPlan.target
            ? replyPlan
            : safeReplyTargetAndRecipients(isolated.messages, replyId, replyMode, [account.email]);

          inReplyTo = effectiefPlan.inReplyTo || kop.messageIdHeader;
          if (berichten.length > 1) {
            references = effectiefPlan.references.join(' ').slice(-1900);
          } else {
            const toegestaan = new Set(effectiefPlan.references.map((r) => r.toLowerCase()));
            const ouderRefs = kop.references
              .split(/\s+/)
              .map((s) => s.trim())
              .filter((s) => s && (!toegestaan.size || toegestaan.has(s.toLowerCase())));
            references = [...ouderRefs, ...(inReplyTo ? [inReplyTo] : [])]
              .filter((v, i, arr) => v && arr.indexOf(v) === i)
              .join(' ')
              .slice(-1900);
          }

          const bronSubj = String(effectiefPlan.target?.subject || kop.subject || '');
          if (!subject && bronSubj) {
            subject = /^re:/i.test(bronSubj.trim()) ? bronSubj : `Re: ${bronSubj}`.slice(0, MAX_SUBJECT);
          }
          if (isolated.bccNotice === 'bcc_broadcast_isolated') {
            doelThreadId = undefined;
          }

          const bareEmail = (raw: string) => (/<([^>]+)>/.exec(raw)?.[1] || raw).trim().toLowerCase();
          const zichtbareBron = [kop.replyTo, kop.from, kop.to, kop.cc].filter(Boolean).join(', ');
          const zichtbareAdressen = parseAddressList(zichtbareBron).valid;
          const formaatVoor = (email: string) => {
            const norm = email.trim().toLowerCase();
            return zichtbareAdressen.find((a) => bareEmail(a) === norm) || norm;
          };

          const eigen = account.email.toLowerCase();
          if (!to.length && effectiefPlan.to) {
            to = [formaatVoor(effectiefPlan.to)];
          }
          if (input.replyAll && !cc.length && !effectiefPlan.target?.bccIsolatedContext) {
            const alInTo = new Set(to.map(bareEmail));
            cc = effectiefPlan.cc
              .map((a) => a.trim().toLowerCase())
              .filter((a) => a && a !== eigen && !alInTo.has(a))
              .map(formaatVoor);
          }
        }
      }
      const raw = buildMime({ from: fromHeader(account), to, cc, bcc: p.bcc, subject, html: p.html, plainText: p.plainText, ...(inReplyTo ? { inReplyTo, references } : {}) });
      const synced = await transport.draftUpsert(userId, account.accountId, row.gmail_draft_id, raw, doelThreadId);
      // alleen bijwerken als er intussen geen nieuwere versie is opgeslagen (twee snelle opslagen mogen elkaar niet overschrijven)
      const upd = await systeem(`UPDATE app.mail_drafts SET gmail_draft_id=$3, sync_status='synced', sync_error='' WHERE ${W(lade)} AND local_id=$2 AND version=$4 RETURNING *`, [userId, localId, synced.id, version]);
      row = upd.rows[0] ?? (await systeem(`SELECT * FROM app.mail_drafts WHERE ${W(lade)} AND local_id=$2`, [userId, localId])).rows[0];
    } catch (e) {
      const upd = await systeem(`UPDATE app.mail_drafts SET sync_status='error', sync_error=$3 WHERE ${W(lade)} AND local_id=$2 RETURNING *`, [userId, localId, errorCode(e)]);
      row = upd.rows[0] ?? row;
    }
  }
  return { draft: draftOf(row) };
}

export async function listDrafts(userId: string, limit = 50): Promise<DraftRow[]> {
  const lade = ladeVereist(userId);
  const r = await systeem(`SELECT * FROM app.mail_drafts WHERE ${W(lade)} ORDER BY updated_at DESC LIMIT $2`, [userId, Math.min(100, Math.max(1, limit))]);
  return r.rows.map(draftOf);
}
export async function getDraft(userId: string, localId: string): Promise<DraftRow | null> {
  const lade = ladeVereist(userId);
  const r = await systeem(`SELECT * FROM app.mail_drafts WHERE ${W(lade)} AND local_id=$2`, [userId, localId]);
  return r.rows[0] ? draftOf(r.rows[0]) : null;
}
export async function deleteDraft(userId: string, localId: string): Promise<boolean> {
  const lade = ladeVereist(userId);
  const r = await systeem(`DELETE FROM app.mail_drafts WHERE ${W(lade)} AND local_id=$2 RETURNING account_id, gmail_draft_id`, [userId, localId]);
  const row = r.rows[0];
  if (!row) return false;
  if (row.gmail_draft_id) { try { const a = await transport.resolve(userId, row.account_id); if (a) await transport.draftDelete(userId, a.accountId, row.gmail_draft_id); } catch { /* Gmail-kant opruimen is best effort */ } }
  return true;
}
export async function deleteDraftsForThread(userId: string, threadId: string): Promise<number> {
  if (!threadId) return 0;
  const lade = ladeVereist(userId);
  const r = await systeem(`DELETE FROM app.mail_drafts WHERE ${W(lade)} AND thread_id=$2 RETURNING account_id, gmail_draft_id`, [userId, threadId]);
  for (const row of r.rows) {
    if (row?.gmail_draft_id) {
      try { const a = await transport.resolve(userId, row.account_id); if (a) await transport.draftDelete(userId, a.accountId, row.gmail_draft_id); } catch { /* Gmail-kant opruimen is best effort */ }
    }
  }
  return r.rowCount ?? 0;
}

// ---------------------------------------------------------------- wachtrij
const queueOf = (r: any): QueueRow => {
  const payload = (r.message_payload ?? {}) as Payload;
  return {
    id: r.id, accountId: r.account_id, sendAt: new Date(r.send_at).getTime(), status: r.status, attempts: r.attempts, lastError: r.last_error,
    sentAt: r.sent_at ? new Date(r.sent_at).getTime() : null, to: (payload.to ?? []).join(', ') || (payload.cc ?? []).join(', ') || (payload.bcc ?? []).join(', '), subject: payload.subject ?? '', preview: String(payload.plainText ?? '').slice(0, 160),
  };
};

const MIN_DELAY_MS = 10_000;
const MAX_DELAY_MS = 366 * 24 * 3600 * 1000;

function splitBccBranchPayloads(payload: Payload, rid: string): Array<{ payload: Payload; requestId: string }> {
  const needsSplit = payload.bcc.length > 0 && (payload.bcc.length > 1 || payload.to.length + payload.cc.length > 0);
  if (!needsSplit) return [{ payload, requestId: rid }];
  const baseRid = rid.slice(0, 108);
  const branches: Array<{ payload: Payload; requestId: string }> = [];
  if (payload.to.length + payload.cc.length > 0) {
    branches.push({
      payload: { ...payload, bcc: [], draftLocalId: undefined },
      requestId: baseRid ? `${baseRid}:main` : '',
    });
  }
  payload.bcc.forEach((bccRecipient, index) => {
    const isLast = index === payload.bcc.length - 1;
    branches.push({
      payload: { ...payload, to: [], cc: [], bcc: [bccRecipient], ...(isLast ? {} : { draftLocalId: undefined }) },
      requestId: baseRid ? `${baseRid}:bcc:${index}` : '',
    });
  });
  return branches;
}

async function enqueueSingle(
  userId: string,
  lade: Lade,
  accountId: string,
  payload: Payload,
  sendAtMs: number,
  rid: string,
  groep?: { vervoerSoort?: MailKanaalVervoer; verzendingId?: string | null; ontvangerId?: string | null },
): Promise<QueueRow | null> {
  const vervoer: MailKanaalVervoer = groep?.vervoerSoort || payload.vervoerSoort || 'google';
  const ins = await systeem(
    `INSERT INTO app.mail_queue (user_id, ruimte, account_id, vervoer_soort, verzending_id, ontvanger_id, message_payload, send_at, request_id)
     VALUES ($1,'${R(lade)}',$2,$3,$4,$5,$6::jsonb,to_timestamp($7/1000.0),$8)
     ON CONFLICT (user_id, ruimte, request_id) WHERE request_id <> '' DO NOTHING RETURNING *`,
    [userId, accountId, vervoer, groep?.verzendingId || null, groep?.ontvangerId || null, jsonbTekst(payload), sendAtMs, rid]);
  if (ins.rows[0]) return queueOf(ins.rows[0]);
  const existing = await systeem(`SELECT * FROM app.mail_queue WHERE ${W(lade)} AND request_id=$2`, [userId, rid]);
  return existing.rows[0] ? queueOf(existing.rows[0]) : null;
}

/** Перерахунок зведених лічильників та статусу згорнутого групового відправлення в app.mail_groepsverzendingen. */
export async function herberekenGroepsverzendingStatus(verzendingId: string): Promise<void> {
  if (!verzendingId) return;
  await systeem(
    `UPDATE app.mail_groepsverzendingen g
     SET verzonden_aantal = s.verzonden,
         in_wachtrij_aantal = s.in_wachtrij,
         mislukt_aantal = s.mislukt,
         geannuleerd_aantal = s.geannuleerd,
         beantwoord_aantal = s.beantwoord,
         volgende_gepland_op = s.volgende_gepland,
         status = CASE
           WHEN s.totaal > 0 AND s.geannuleerd = s.totaal THEN 'geannuleerd'
           WHEN s.in_wachtrij > 0 AND s.verzonden > 0 THEN 'deels_verzonden'
           WHEN s.in_wachtrij > 0 THEN CASE WHEN g.status = 'gepland_limiet' THEN 'gepland_limiet' ELSE 'wachtend' END
           WHEN s.mislukt > 0 AND s.verzonden = 0 THEN 'mislukt'
           ELSE 'voltooid'
         END,
         bijgewerkt_op = now()
     FROM (
       SELECT
         count(*)::int AS totaal,
         count(*) FILTER (WHERE status IN ('verzonden', 'beantwoord'))::int AS verzonden,
         count(*) FILTER (WHERE status = 'in_wachtrij')::int AS in_wachtrij,
         count(*) FILTER (WHERE status = 'mislukt')::int AS mislukt,
         count(*) FILTER (WHERE status = 'geannuleerd')::int AS geannuleerd,
         count(*) FILTER (WHERE status = 'beantwoord')::int AS beantwoord,
         min(gepland_op) FILTER (WHERE status = 'in_wachtrij') AS volgende_gepland
       FROM app.mail_groepsverzending_ontvangers
       WHERE verzending_id = $1::uuid
     ) s
     WHERE g.id = $1::uuid`,
    [verzendingId],
  ).catch(() => undefined);
}

async function bijwerkGroepsverzendingVoortgang(
  verzendingId: string,
  ontvangerId: string,
  queueId: string,
  ontvangerStatus: 'verzonden' | 'mislukt' | 'geannuleerd',
  opties: { providerBerichtId?: string; foutCode?: string } = {},
): Promise<void> {
  if (!verzendingId) return;
  const whereTarget = ontvangerId ? 'AND id = $2::uuid' : 'AND wachtrij_id = $2';
  const targetVal = ontvangerId || queueId;
  if (ontvangerStatus === 'verzonden') {
    await systeem(
      `UPDATE app.mail_groepsverzending_ontvangers
       SET status = CASE WHEN status = 'beantwoord' THEN 'beantwoord' ELSE 'verzonden' END,
           verzonden_op = COALESCE(verzonden_op, now()),
           provider_bericht_id = COALESCE(NULLIF($3, ''), provider_bericht_id),
           fout_code = '',
           bijgewerkt_op = now()
       WHERE verzending_id = $1::uuid ${whereTarget}`,
      [verzendingId, targetVal, String(opties.providerBerichtId || '').slice(0, 300)],
    ).catch(() => undefined);
  } else if (ontvangerStatus === 'mislukt') {
    await systeem(
      `UPDATE app.mail_groepsverzending_ontvangers
       SET status = 'mislukt', fout_code = $3, bijgewerkt_op = now()
       WHERE verzending_id = $1::uuid ${whereTarget} AND status = 'in_wachtrij'`,
      [verzendingId, targetVal, String(opties.foutCode || '').slice(0, 120)],
    ).catch(() => undefined);
  } else {
    await systeem(
      `UPDATE app.mail_groepsverzending_ontvangers
       SET status = 'geannuleerd', bijgewerkt_op = now()
       WHERE verzending_id = $1::uuid ${whereTarget} AND status = 'in_wachtrij'`,
      [verzendingId, targetVal],
    ).catch(() => undefined);
  }
  await herberekenGroepsverzendingStatus(verzendingId);
}

/** Додає безпечно нарізаний пакет групового відправлення в чергу app.mail_queue без повторного BCC-дроблення. */
export async function enqueueGroepWachtrijBatch(invoer: {
  userId: string;
  ruimte: 'prive' | 'technisch';
  accountId: string;
  vervoerSoort: MailKanaalVervoer;
  verzendingId: string;
  ontvangerIds: string[];
  to?: string;
  cc?: string;
  bcc?: string;
  subject: string;
  html: string;
  plainText: string;
  sendAtMs: number;
  requestId: string;
}): Promise<{ item: QueueRow } | { error: string }> {
  const lade: Lade = { userId: invoer.userId, ruimte: invoer.ruimte, bron: 'sessie' } as Lade;
  const normalized = normalizePayload(
    { to: invoer.to, cc: invoer.cc, bcc: invoer.bcc, subject: invoer.subject, html: invoer.html, plainText: invoer.plainText, vervoerSoort: invoer.vervoerSoort },
    true,
    500,
  );
  if (!normalized.ok) return { error: normalized.code };
  const payload: Payload = { ...normalized.payload, vervoerSoort: invoer.vervoerSoort };
  const resolved = ontcijferVervoerEnAccount(invoer.accountId, invoer.vervoerSoort);
  const singleOntvangerId = invoer.ontvangerIds.length === 1 ? invoer.ontvangerIds[0] : null;
  const row = await enqueueSingle(
    invoer.userId,
    lade,
    resolved.accountId,
    payload,
    Math.max(invoer.sendAtMs, Date.now()),
    String(invoer.requestId || '').trim().slice(0, 120),
    { vervoerSoort: invoer.vervoerSoort, verzendingId: invoer.verzendingId, ontvangerId: singleOntvangerId },
  );
  if (!row) return { error: 'MAIL_QUEUE_FAILED' };
  if (invoer.ontvangerIds.length) {
    await systeem(
      `UPDATE app.mail_groepsverzending_ontvangers
       SET wachtrij_id = $2, bijgewerkt_op = now()
       WHERE verzending_id = $1::uuid AND id = ANY($3::uuid[])`,
      [invoer.verzendingId, row.id, invoer.ontvangerIds],
    ).catch(() => undefined);
  }
  return { item: row };
}

/** Високопродуктивне пакетне додавання завдань групової розсилки (до 10 000 листів) через UNNEST без N+1 запитів. */
export async function enqueueGroepWachtrijVeel(invoer: {
  userId: string;
  ruimte: 'prive' | 'technisch';
  accountId: string;
  vervoerSoort: MailKanaalVervoer;
  verzendingId: string;
  fromAliasEmail?: string;
  fromDisplayName?: string;
  attachments?: ComposeInput['attachments'];
  items: Array<{
    ontvangerIds: string[];
    to?: string;
    cc?: string;
    bcc?: string;
    subject: string;
    html: string;
    plainText: string;
    sendAtMs: number;
    requestId: string;
    threadId?: string;
    fromAliasEmail?: string;
    fromDisplayName?: string;
    attachments?: ComposeInput['attachments'];
  }>;
}): Promise<{ ok: true; toegevoegd: number } | { ok: false; error: string }> {
  if (!invoer.items.length) return { ok: true, toegevoegd: 0 };
  const resolved = ontcijferVervoerEnAccount(invoer.accountId, invoer.vervoerSoort);
  const ruimte = invoer.ruimte === 'technisch' ? 'technisch' : 'prive';
  const genormaliseerd: Array<{
    payloadJson: string;
    sendAtMs: number;
    requestId: string;
    ontvangerId: string | null;
    ontvangerIds: string[];
  }> = [];

  for (const item of invoer.items) {
    const norm = normalizePayload(
      {
        to: item.to,
        cc: item.cc,
        bcc: item.bcc,
        subject: item.subject,
        html: item.html,
        plainText: item.plainText,
        ...(item.threadId ? { threadId: item.threadId } : {}),
        fromAliasEmail: item.fromAliasEmail ?? invoer.fromAliasEmail,
        fromDisplayName: item.fromDisplayName ?? invoer.fromDisplayName,
        attachments: item.attachments ?? invoer.attachments,
        vervoerSoort: invoer.vervoerSoort,
      },
      true,
      500,
    );
    if (!norm.ok) return { ok: false, error: norm.code };
    const payload: Payload = { ...norm.payload, vervoerSoort: invoer.vervoerSoort };
    genormaliseerd.push({
      payloadJson: jsonbTekst(payload),
      sendAtMs: Math.max(item.sendAtMs, Date.now()),
      requestId: String(item.requestId || '').trim().slice(0, 120),
      ontvangerId: item.ontvangerIds.length === 1 ? item.ontvangerIds[0] : null,
      ontvangerIds: item.ontvangerIds,
    });
  }

  let toegevoegd = 0;
  for (let offset = 0; offset < genormaliseerd.length; offset += 500) {
    const stuk = genormaliseerd.slice(offset, offset + 500);
    const ins = await systeem(
      `INSERT INTO app.mail_queue (user_id, ruimte, account_id, vervoer_soort, verzending_id, ontvanger_id, message_payload, send_at, request_id)
       SELECT $1, $2, $3, $4, $5::uuid, u.ontvanger_id, u.payload_json, to_timestamp(u.send_at_ms / 1000.0), u.request_id
       FROM unnest($6::uuid[], $7::jsonb[], $8::double precision[], $9::text[]) WITH ORDINALITY AS u(ontvanger_id, payload_json, send_at_ms, request_id, ord)
       ON CONFLICT (user_id, ruimte, request_id) WHERE request_id <> '' DO NOTHING
       RETURNING id, request_id`,
      [
        invoer.userId,
        ruimte,
        resolved.accountId,
        invoer.vervoerSoort,
        invoer.verzendingId,
        stuk.map((s) => s.ontvangerId),
        stuk.map((s) => s.payloadJson),
        stuk.map((s) => s.sendAtMs),
        stuk.map((s) => s.requestId),
      ],
    );
    const qPerReq = new Map<string, string>();
    for (const r of ins.rows as Array<{ id: string; request_id: string }>) {
      qPerReq.set(r.request_id, r.id);
    }
    toegevoegd += ins.rowCount ?? 0;

    const ontvangerUpdateIds: string[] = [];
    const ontvangerQueueIds: string[] = [];
    for (const item of stuk) {
      const qid = qPerReq.get(item.requestId);
      if (!qid) continue;
      for (const oid of item.ontvangerIds) {
        ontvangerUpdateIds.push(oid);
        ontvangerQueueIds.push(qid);
      }
    }
    if (ontvangerUpdateIds.length) {
      await systeem(
        `UPDATE app.mail_groepsverzending_ontvangers AS o
         SET wachtrij_id = u.qid, bijgewerkt_op = now()
         FROM unnest($2::uuid[], $3::text[]) AS u(oid, qid)
         WHERE o.verzending_id = $1::uuid AND o.id = u.oid`,
        [invoer.verzendingId, ontvangerUpdateIds, ontvangerQueueIds],
      ).catch(() => undefined);
    }
  }
  return { ok: true, toegevoegd };
}

/** Zet een bericht in de wachtrij (idempotent op requestId). `sendAt` in het verleden of nu = meteen verzenden.
 *  BCC-vertakkingen worden al bij het inplannen/verzenden opgesplitst in afzonderlijke wachtrij-items. */
export async function enqueue(userId: string, input: ComposeInput, sendAt: number, requestId: string): Promise<{ item: QueueRow; items?: QueueRow[] } | { error: string }> {
  const lade = ladeVereist(userId);
  const normalized = normalizePayload(input, true);
  if (!normalized.ok) return { error: normalized.code };
  const when = Number.isFinite(sendAt) ? sendAt : Date.now();
  if (when > Date.now() + MAX_DELAY_MS) return { error: 'MAIL_SCHEDULE_TOO_FAR' };
  const { vervoerSoort, accountId } = ontcijferVervoerEnAccount(input.accountId, input.vervoerSoort);
  const payload: Payload = { ...normalized.payload, vervoerSoort, ...(input.localId ? { draftLocalId: String(input.localId).slice(0, 80) } : {}) };
  const rid = String(requestId ?? '').trim().slice(0, 120);
  const sendAtMs = Math.max(when, Date.now());
  const branches = splitBccBranchPayloads(payload, rid);
  const rows: QueueRow[] = [];
  for (const branch of branches) {
    const row = await enqueueSingle(userId, lade, accountId, branch.payload, sendAtMs, branch.requestId, { vervoerSoort });
    if (!row) return { error: 'MAIL_QUEUE_FAILED' };
    rows.push(row);
  }
  return { item: rows[0], items: rows };
}

export const validScheduleTime = (sendAt: number, now = Date.now()) => Number.isFinite(sendAt) && sendAt >= now + MIN_DELAY_MS;

export async function listScheduled(userId: string, includeFinished = true, limit = 50): Promise<QueueRow[]> {
  const lade = ladeVereist(userId);
  const r = await systeem(
    `SELECT * FROM app.mail_queue WHERE ${W(lade)} ${includeFinished ? '' : "AND status IN ('scheduled','sending')"} ORDER BY (status='scheduled') DESC, send_at DESC LIMIT $2`, [userId, Math.min(100, limit)]);
  return r.rows.map(queueOf);
}
export async function cancelScheduled(userId: string, id: string): Promise<boolean> {
  const lade = ladeVereist(userId);
  const r = await systeem(`UPDATE app.mail_queue SET status='cancelled', updated_at=now() WHERE id=$1 AND ${W(lade, 2)} AND status='scheduled' RETURNING id, verzending_id, ontvanger_id`, [id, userId]);
  const row = r.rows[0] as { id?: string; verzending_id?: string | null; ontvanger_id?: string | null } | undefined;
  if (row?.verzending_id) {
    await bijwerkGroepsverzendingVoortgang(String(row.verzending_id), String(row.ontvanger_id || ''), String(row.id || id), 'geannuleerd');
  }
  return (r.rowCount ?? 0) > 0;
}

/**
 * SEC-002 (post-10): mag dit account NU (op het moment van versturen) nog mail versturen? Ingeplande mail werd tot een jaar later
 * verstuurd, ook na blokkeren of na terugzetten naar «alleen lezen». Leest het accountrecord via de systeemrol.
 * Geen record: geen extra weigering hier (een verwijderd account heeft ook geen gekoppelde Gmail meer; transport.resolve faalt dan).
 */
async function afzenderMagVersturen(userId: string): Promise<string> {
  const r = await systeem(`SELECT data FROM app.records WHERE tbl='users' AND id=$1`, [userId]);
  const user = r.rows[0]?.data as { status?: string; role?: string; accessLevel?: string; email?: string } | undefined;
  if (!user) return '';
  if (user.status !== 'approved') return 'MAIL_SENDER_NOT_ALLOWED';
  if (!can({ id: userId, ...user }, 'mail.write')) return 'MAIL_SENDER_NO_WRITE';
  return '';
}

/**
 * g10c-toets-2: de gegevensruimte van het wachtrij-item op het moment van versturen. Privé: de privélade bestaat altijd.
 * Technisch: de dienst «mail» moet in de technische ruimte nog aan staan (niet uit, niet bevroren, keuze gemaakt) — anders
 * verstuurt de server niets meer uit een ruimte die de eigenaar dichtzette. '' = in orde, anders de weigercode.
 */
async function ruimteMagVersturen(userId: string, ruimte: unknown): Promise<string> {
  if (ruimte !== 'technisch') return '';
  const besluit = ladeVoor({ userId, ruimte: 'technisch', dienst: 'mail', stand: await standVan(userId, 'mail'), keuzeGemaakt: !!(await keuzeVan(userId)) });
  return besluit.ok ? '' : `MAIL_SPACE_${besluit.code}`;
}

/** g10c-toets-2: elke weigering of annulering door het systeem laat een auditregel én een melding aan de gebruiker na. */
async function wachtrijSpoor(userId: string, actie: 'refused' | 'cancelled', code: string, details: Record<string, unknown>): Promise<void> {
  await auditToevoegen({ ownerId: userId, actorId: null, action: `owner.mail.queue.${actie}`, type: 'mail', result: 'denied', details: { code, ...details }, service: 'systeem' }).catch(() => undefined);
  const aantal = Number(details.aantal || 1);
  if (actie === 'refused') await meld(userId, 'mail_queue_refused', 'Запланований лист не надіслано / Gepland bericht niet verzonden',
    `Код ${code}: на момент надсилання ваш обліковий запис або поштовий простір більше не дозволяє надсилати. Лист залишено в «Запланованих» зі статусом «помилка». / Code ${code}: op het moment van verzenden stond uw account of postruimte verzenden niet meer toe. Het bericht staat bij «Gepland» als «fout».`, `https://${SERVICE_HOSTS.mail}/gepland`);
  else await meld(userId, 'mail_queue_cancelled', 'Заплановані листи скасовано / Geplande berichten geannuleerd',
    `${aantal} запланованих листів скасовано (${code}): доступ до надсилання змінено адміністратором. / ${aantal} geplande berichten geannuleerd (${code}): de beheerder wijzigde het recht om te verzenden.`, `https://${SERVICE_HOSTS.mail}/gepland`);
}

/** SEC-002 (post-10): bij blokkeren of verlagen naar «alleen lezen» gaat ingeplande mail van dit account niet meer de deur uit. */
export async function annuleerGeplandeMail(userId: string, reden = 'MAIL_SENDER_NOT_ALLOWED'): Promise<number> {
  const r = await systeem(`UPDATE app.mail_queue SET status='cancelled', last_error=$2, updated_at=now() WHERE user_id=$1 AND status='scheduled' RETURNING id`, [userId, String(reden).slice(0, 120)]);
  const aantal = r.rowCount ?? 0;
  if (aantal) await wachtrijSpoor(userId, 'cancelled', String(reden).slice(0, 120), { aantal });
  return aantal;
}

/** Eén wachtrij-item versturen (de aanroeper heeft het al geclaimd: status "sending"). */
async function deliver(row: any): Promise<void> {
  const userId = row.user_id as string;
  const rowRuimte: 'prive' | 'technisch' = row.ruimte === 'technisch' ? 'technisch' : 'prive';
  const payload = row.message_payload as Payload;
  const verzendingId = String(row.verzending_id || '');
  const ontvangerId = String(row.ontvanger_id || '');
  const vervoer: MailKanaalVervoer = row.vervoer_soort === 'microsoft' || row.vervoer_soort === 'smtp'
    ? row.vervoer_soort
    : (payload.vervoerSoort === 'microsoft' || payload.vervoerSoort === 'smtp' ? payload.vervoerSoort : 'google');
  try {
    const geweigerd = (await afzenderMagVersturen(userId)) || (await ruimteMagVersturen(userId, row.ruimte));
    if (geweigerd) { await wachtrijSpoor(userId, 'refused', geweigerd, { queueId: String(row.id || '') }); throw new ProviderError(geweigerd, 403, true); }
    let sent: { id: string; threadId: string };
    if (customTransport) {
      const account = await transport.resolve(userId, row.account_id);
      if (!account) throw new ProviderError('MAIL_ACCOUNT_NOT_CONNECTED', 409, true);
      const afzender = payload.fromAliasEmail
        ? { email: payload.fromAliasEmail, displayName: payload.fromDisplayName ?? account.displayName }
        : account;
      sent = await transport.send(userId, account.accountId, mimeOf(payload, fromHeader(afzender)), payload.threadId);
    } else if (vervoer === 'microsoft') {
      if (!microsoftVerzender) throw new ProviderError('MAIL_MICROSOFT_TRANSPORT_UNAVAILABLE', 503, false);
      const out = await microsoftVerzender(userId, row.account_id, {
        subject: payload.subject,
        html: payload.html,
        plainText: payload.plainText,
        to: payload.to.map(bareAdres),
        cc: payload.cc.map(bareAdres),
        bcc: payload.bcc.map(bareAdres),
        attachments: payload.attachments,
      });
      sent = { id: out.id || `ms-${row.id}`, threadId: out.threadId || '' };
    } else if (vervoer === 'smtp') {
      sent = await smtpVerzendenVanuitRij(userId, rowRuimte, row.account_id, payload);
    } else {
      const account = await transport.resolve(userId, row.account_id);
      if (!account) throw new ProviderError('MAIL_ACCOUNT_NOT_CONNECTED', 409, true);
      const afzender = payload.fromAliasEmail
        ? { email: payload.fromAliasEmail, displayName: payload.fromDisplayName ?? account.displayName }
        : account;
      sent = await transport.send(userId, account.accountId, mimeOf(payload, fromHeader(afzender)), payload.threadId);
    }
    await systeem(`UPDATE app.mail_queue SET status='sent', provider_message_id=$2, last_error='', sent_at=now(), updated_at=now() WHERE id=$1`, [row.id, sent.id]);
    if (verzendingId) await bijwerkGroepsverzendingVoortgang(verzendingId, ontvangerId, String(row.id || ''), 'verzonden', { providerBerichtId: sent.id });
    if (payload.draftLocalId) await deleteDraft(userId, payload.draftLocalId).catch(() => undefined);
  } catch (e) {
    const permanent = e instanceof ProviderError && e.permanent;
    const attempts = Number(row.attempts);
    const dead = permanent || attempts >= 5;
    const delaySec = Math.min(3600, 60 * 2 ** (attempts - 1));
    const fout = errorCode(e);
    await systeem(
      dead ? `UPDATE app.mail_queue SET status='failed', last_error=$2, updated_at=now() WHERE id=$1`
        : `UPDATE app.mail_queue SET status='scheduled', last_error=$2, send_at=now() + make_interval(secs => $3), updated_at=now() WHERE id=$1`,
      dead ? [row.id, fout] : [row.id, fout, delaySec]);
    if (dead && verzendingId) await bijwerkGroepsverzendingVoortgang(verzendingId, ontvangerId, String(row.id || ''), 'mislukt', { foutCode: fout });
  }
}

/** Direct verzenden = in de wachtrij met tijd "nu" en meteen uitvoeren: zo is er één pad, één logboek en echte idempotentie. */
export async function sendNow(userId: string, input: ComposeInput, requestId: string): Promise<{ item: QueueRow; items?: QueueRow[] } | { error: string }> {
  const lade = ladeVereist(userId);
  const queued = await enqueue(userId, input, Date.now(), requestId);
  if ('error' in queued) return queued;
  const targets = queued.items?.length ? queued.items : [queued.item];
  const updated: QueueRow[] = [];
  for (const target of targets) {
    const claimed = await systeem(`UPDATE app.mail_queue SET status='sending', attempts=attempts+1, updated_at=now() WHERE id=$1 AND ${W(lade, 2)} AND status='scheduled' RETURNING *`, [target.id, userId]);
    if (claimed.rows[0]) await deliver(claimed.rows[0]);
    const after = await systeem('SELECT * FROM app.mail_queue WHERE id=$1', [target.id]);
    if (after.rows[0]) updated.push(queueOf(after.rows[0]));
  }
  const primary = updated.find((r) => r.status === 'failed') || updated.find((r) => r.status !== 'sent') || updated[0] || queued.item;
  return { item: primary, items: updated.length ? updated : targets };
}

/** Voor de cron-taak (elke minuut): claimt vervallen items met SKIP LOCKED (twee processen versturen nooit hetzelfde bericht) en verstuurt ze. */
export async function runMailQueue(limit = 10): Promise<{ claimed: number; sent: number; failed: number; retried: number; abandoned: number }> {
  // Een item dat > 10 min op "sending" staat: het proces stierf midden in het versturen. Niet opnieuw proberen (kans op dubbele mail), maar zichtbaar als mislukt markeren.
  const abandoned = await systeem(`UPDATE app.mail_queue SET status='failed', last_error='MAIL_QUEUE_UNCERTAIN', updated_at=now() WHERE status='sending' AND updated_at < now() - interval '10 minutes' RETURNING id, verzending_id, ontvanger_id`);
  for (const ab of abandoned.rows as Array<{ id?: string; verzending_id?: string | null; ontvanger_id?: string | null }>) {
    if (ab.verzending_id) await bijwerkGroepsverzendingVoortgang(String(ab.verzending_id), String(ab.ontvanger_id || ''), String(ab.id || ''), 'mislukt', { foutCode: 'MAIL_QUEUE_UNCERTAIN' });
  }
  const claimed = await systeem(
    `UPDATE app.mail_queue SET status='sending', attempts=attempts+1, updated_at=now()
      WHERE id IN (SELECT id FROM app.mail_queue WHERE status='scheduled' AND send_at <= now() ORDER BY send_at LIMIT $1 FOR UPDATE SKIP LOCKED) RETURNING *`, [Math.min(50, Math.max(1, limit))]);
  for (const row of claimed.rows) await deliver(row);
  const ids = claimed.rows.map((r: any) => r.id);
  const after = ids.length ? (await systeem('SELECT status FROM app.mail_queue WHERE id = ANY($1::uuid[])', [ids])).rows : [];
  return {
    claimed: ids.length, sent: after.filter((r: any) => r.status === 'sent').length, failed: after.filter((r: any) => r.status === 'failed').length,
    retried: after.filter((r: any) => r.status === 'scheduled').length, abandoned: abandoned.rowCount ?? 0,
  };
}

// ---------------------------------------------------------------- routes
type SessionAuth = { errorCode: string } | { service: string; user: { id: string; email: string; status: string } };
type Deps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessionAuth>;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
};
const bodyOf = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

const MESSAGE_FOR: Record<string, number> = {
  MAIL_RECIPIENT_INVALID: 400, MAIL_RECIPIENT_REQUIRED: 400, MAIL_BODY_REQUIRED: 400, MAIL_TOO_MANY_RECIPIENTS: 400, MAIL_DRAFT_ID_INVALID: 400, MAIL_BODY_TOO_LARGE: 413,
  MAIL_SCHEDULE_TOO_FAR: 400, MAIL_SCHEDULE_TIME_INVALID: 400, MAIL_ACCOUNT_NOT_CONNECTED: 409, MAIL_REQUEST_ID_REQUIRED: 400,
};

export function createMailComposeRoutes(deps: Deps) {
  // M2: schrijvende routes (opslaan, verwijderen, versturen, inplannen, annuleren) vragen ook het recht mail.write;
  // een kijker (viewer/beperkt) mag alleen lijsten en lezen.
  const gateOf = async (ctx: { event: Record<string, unknown>; body: unknown }, write: boolean) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || !auth.service || auth.user.status !== 'approved') return { deny: error('OWNER_MAIL_SESSION_REQUIRED', 403) } as const;
    const nee = write ? denyMutation(auth.user as never, 'mail.write') : undefined;
    return nee ? ({ deny: nee } as const) : ({ auth } as const);
  };
  const limited = async (userId: string, kind: string, max: number) => (await rateLimit(`mail-compose:${kind}:${userId}`, max, 600, { failClosed: true })).ok;

  return {
    'POST /api/owner/mail/compose/draft/save': [async (ctx: any) => {
      const g = await gateOf(ctx, true); if ('deny' in g) return g.deny; const auth = g.auth;
      if (!(await limited(auth.user.id, 'draft', 600))) return error('RATE_LIMITED', 429);
      const out = await saveDraft(auth.user.id, bodyOf(ctx.body) as ComposeInput);
      if ('error' in out) return error(out.error, MESSAGE_FOR[out.error] ?? 400);
      return json({ ok: true, draft: { ...out.draft, html: undefined, plainText: undefined } });
    }],
    'POST /api/owner/mail/compose/draft/list': [async (ctx: any) => {
      const g = await gateOf(ctx, false); if ('deny' in g) return g.deny; const auth = g.auth;
      return json({ ok: true, drafts: (await listDrafts(auth.user.id)).map((d) => ({ ...d, html: undefined })) });
    }],
    'POST /api/owner/mail/compose/draft/get': [async (ctx: any) => {
      const g = await gateOf(ctx, false); if ('deny' in g) return g.deny; const auth = g.auth;
      const draft = await getDraft(auth.user.id, String(bodyOf(ctx.body).localId ?? ''));
      return draft ? json({ ok: true, draft }) : error('MAIL_DRAFT_NOT_FOUND', 404);
    }],
    'POST /api/owner/mail/compose/draft/delete': [async (ctx: any) => {
      const g = await gateOf(ctx, true); if ('deny' in g) return g.deny; const auth = g.auth;
      return (await deleteDraft(auth.user.id, String(bodyOf(ctx.body).localId ?? ''))) ? json({ ok: true }) : error('MAIL_DRAFT_NOT_FOUND', 404);
    }],
    'POST /api/owner/mail/compose/send': [async (ctx: any) => {
      const g = await gateOf(ctx, true); if ('deny' in g) return g.deny; const auth = g.auth;
      if (!(await limited(auth.user.id, 'send', 60))) return error('RATE_LIMITED', 429);
      const body = bodyOf(ctx.body);
      const requestId = String(body.requestId ?? '').trim();
      if (!requestId) return error('MAIL_REQUEST_ID_REQUIRED', 400);
      const out = await sendNow(auth.user.id, body as ComposeInput, requestId);
      if ('error' in out) return error(out.error, MESSAGE_FOR[out.error] ?? 400);
      await deps.audit(auth.user.id, 'owner.mail.compose.send', out.item.status === 'sent' ? 'success' : 'failure', { queueId: out.item.id, status: out.item.status });
      return json({ ok: out.item.status === 'sent', item: out.item, ...(out.item.status !== 'sent' ? { error: out.item.lastError || 'MAIL_SEND_FAILED' } : {}) });
    }],
    'POST /api/owner/mail/compose/schedule': [async (ctx: any) => {
      const g = await gateOf(ctx, true); if ('deny' in g) return g.deny; const auth = g.auth;
      if (!(await limited(auth.user.id, 'schedule', 60))) return error('RATE_LIMITED', 429);
      const body = bodyOf(ctx.body);
      const requestId = String(body.requestId ?? '').trim();
      if (!requestId) return error('MAIL_REQUEST_ID_REQUIRED', 400);
      const sendAt = Number(body.sendAt);
      if (!validScheduleTime(sendAt)) return error('MAIL_SCHEDULE_TIME_INVALID', 400);
      const out = await enqueue(auth.user.id, body as ComposeInput, sendAt, requestId);
      if ('error' in out) return error(out.error, MESSAGE_FOR[out.error] ?? 400);
      await deps.audit(auth.user.id, 'owner.mail.compose.scheduled', 'success', { queueId: out.item.id, sendAt: out.item.sendAt });
      return json({ ok: true, item: out.item });
    }],
    'POST /api/owner/mail/compose/scheduled/list': [async (ctx: any) => {
      const g = await gateOf(ctx, false); if ('deny' in g) return g.deny; const auth = g.auth;
      return json({ ok: true, items: await listScheduled(auth.user.id, bodyOf(ctx.body).includeFinished !== false) });
    }],
    'POST /api/owner/mail/compose/scheduled/cancel': [async (ctx: any) => {
      const g = await gateOf(ctx, true); if ('deny' in g) return g.deny; const auth = g.auth;
      const queueId = String(bodyOf(ctx.body).id ?? '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(queueId)) return error('MAIL_SCHEDULED_NOT_CANCELLABLE', 409);
      const ok = await cancelScheduled(auth.user.id, queueId);
      if (ok) await deps.audit(auth.user.id, 'owner.mail.compose.cancelled', 'success', { queueId: String(bodyOf(ctx.body).id ?? '') });
      return ok ? json({ ok: true }) : error('MAIL_SCHEDULED_NOT_CANCELLABLE', 409);
    }],
  };
}
