// Серверне ядро «Телеграм-центру» (TELEGRAM-010, міграція 0386, прапорець 'telegram-centrum-v1'):
//   • Керування ботами з 24/7 серверною AES-256-GCM обгорткою токенів і секретів вебхуків (без потреби відкритого браузера);
//   • Підключення каналів, супергруп, форум-гілок (topics) і приватних чатів з ботом + публічний прийом webhook;
//   • Двостороння синхронізація ідей (💭), чеклистів (✅/⬜) та задач із Telegram ↔ наскрізні задачі/нотатки/дзвіночок;
//   • Автономний ШІ-бот через runChat + БД навичок (pgVaardighedenOpslag) + конектори екосистеми під контролем agentRuntimePoort;
//   • Радар новин із відкритих RSS/Telegram-джерел через DNS-закріплений pinnedFetch (анти-SSRF) з оцінкою релевантності;
//   • Аналізатор прогалин (20-пунктний аудит + завислі задачі + розклади) та планувальник публікацій/дайджестів.
//
// Правило vlaggen.test.ts: НЕ імпортує backend/vlaggen чи shared/vlaggen напряму — перевірка прапорця ін'єктується з backend/index.ts.

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { envKey32, openWithEnvKey, rateLimit, sealWithEnvKey } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { RouterMiddleware, RouterResponse } from '../server/platform/router';
import { AI_AANBIEDERS, type AiAanbiederId } from '../shared/ai-aanbieders';
import { V2_AGENTEN, isAgentSlug, type AgentSlug } from '../shared/connector-v2/agenten';
import { geheimenIn } from '../shared/geheim-patronen';
import type { Lade } from '../shared/ruimte-scheiding';

const LADE_WAAR = 'user_id = $1 AND ruimte = $2';
import { TELEGRAM_IDEEEN_AUDIT_2026 } from '../shared/telegram-ideeen-audit-2026';
import {
  STANDAARD_NIEUWS_BRONNEN,
  analyseerHiatenUitData,
  berekenNieuwsRelevantie,
  formatteerTelegramChecklistBericht,
  ontleedTelegramBerichtNaarItems,
  ontleedTelegramKanaalLink,
  type TgAutonoomModus,
  type TgCentrumBot,
  type TgCentrumChecklistPunt,
  type TgCentrumItem,
  type TgCentrumKanaal,
  type TgCentrumOverzicht,
  type TgCentrumUpdate,
  type TgItemPrioriteit,
  type TgItemSoort,
  type TgItemStatus,
  type TgKanaalRol,
  type TgKanaalSoort,
} from '../shared/telegram-centrum-model';
import { apiPlatformVaultItems, readOwnerVaultPlaintext } from './api-platform-kluis';
import { defaultChatDeps, runChat, type ChatDeps, type ChatOutcome } from './connectors-chat';
import { callTool, listTools, type ToolDef, type ToolResult } from './connectors-hulpmiddelen';
import { SERVICE_HOSTS } from './uitrol-identiteit';
import { inLade } from './ecosysteem-koppelingen';
import { maakPgTakenOpslag } from './geheugen-taken';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { metNamens } from './mcp-namens';
import { notitieMaken } from './notities-vnext';
import { GEEN_RECHT, heeftApiRecht, weigerCode } from './api-recht';
import { denyMutation, rejectForeignOwnerUserId } from './rbac';
import { gegevensLade } from './ruimte-scheiding';
import { leesVaardighedenVoorMcp } from './vaardigheden-opslag';
import { pinnedFetch } from './veilig-ophalen';

export type TelegramCentrumGebruiker = {
  id: string;
  email?: string;
  name?: string;
  role?: string;
  status: string;
  entitlements?: unknown;
};

export type TelegramCentrumRequireSession = (
  event: Record<string, unknown>,
  body: unknown,
) => Promise<{ service: string; user: TelegramCentrumGebruiker; tab?: string } | { errorCode: string }>;

export interface TelegramCentrumRouteDeps {
  requireSession: TelegramCentrumRequireSession;
  vlagAan?: (user: TelegramCentrumGebruiker) => Promise<boolean>;
  ladeVan?: (userId: string, body: unknown) => Promise<Lade>;
}

export interface TelegramCentrumTestDeps {
  tgFetch?: typeof fetch;
  openbareFetch?: (url: string) => Promise<Response>;
  runChatFn?: (deps: ChatDeps, userId: string, history: Array<{ role: 'user' | 'assistant'; content: string }>) => Promise<ChatOutcome>;
}

const DIENSTEN = new Set(['ai', 'hub', 'mcp', 'admin', 'social', 'notities']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT_TOKEN_RE = /^\d{5,20}:[A-Za-z0-9_-]{20,120}$/;
const BOT_SLEUTEL_RE = /^[a-z0-9][a-z0-9_-]{3,48}$/;
const MODI: readonly TgAutonoomModus[] = ['alleen_lezen', 'assistent', 'autonoom_bevestigd'];
const KANAAL_SOORTEN: readonly TgKanaalSoort[] = ['kanaal', 'supergroep', 'onderwerp', 'prive'];
const KANAAL_ROLLEN: readonly TgKanaalRol[] = ['ideeen', 'nieuws', 'publicaties', 'taken', 'gemengd'];
const ITEM_SOORTEN: readonly TgItemSoort[] = ['idee', 'taak', 'publicatie', 'nieuws', 'checklist', 'ai_actie'];
const ITEM_STATUSSEN: readonly TgItemStatus[] = ['open', 'in_uitvoering', 'gepland', 'gepubliceerd', 'afgerond', 'gearchiveerd', 'genegeerd'];
const ITEM_PRIORITEITEN: readonly TgItemPrioriteit[] = ['laag', 'normaal', 'hoog', 'kritiek'];

let vlagResolver: ((userId: string) => Promise<boolean>) | null = null;
let testDeps: TelegramCentrumTestDeps = {};

export function zetTelegramCentrumVlagResolver(fn: ((userId: string) => Promise<boolean>) | null): void {
  vlagResolver = fn;
}

export function setTelegramCentrumDeps(deps: TelegramCentrumTestDeps): void {
  testDeps = deps;
}

const sysPool = () => getPool('systeem');
const aiOrigin = () => `https://${SERVICE_HOSTS.ai}`;
const tgApiBasis = () => String(process.env.TELEGRAM_API_BASIS || 'https://api.telegram.org').replace(/\/+$/, '');
const kort = (v: unknown, max = 240): string => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const isoVan = (v: unknown): string => (v instanceof Date ? v.toISOString() : v ? new Date(String(v)).toISOString() : '');
const lichaamVan = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

function serverSleutelKiezen(): string {
  for (const naam of ['TELEGRAM_CENTRUM_SLEUTEL_V1', 'OWNER_VAULT_ENCRYPTION_KEY_V1', 'TOTP_ENCRYPTION_KEY_V1']) {
    if (envKey32(naam)) return naam;
  }
  return 'TOTP_ENCRYPTION_KEY_V1';
}

function verzegelBotWaarde(userId: string, botSleutel: string, deel: 'token' | 'webhook', waarde: string): string {
  const sleutelNaam = serverSleutelKiezen();
  const aad = `tg-centrum|${userId}|${botSleutel}|${deel}`;
  return `${sleutelNaam}|${sealWithEnvKey(sleutelNaam, waarde, aad)}`;
}

function openBotWaarde(userId: string, botSleutel: string, deel: 'token' | 'webhook', opgeslagen: string): string {
  const raw = String(opgeslagen || '').trim();
  const idx = raw.indexOf('|');
  const aad = `tg-centrum|${userId}|${botSleutel}|${deel}`;
  if (idx > 0) {
    const sleutelNaam = raw.slice(0, idx);
    const envelop = raw.slice(idx + 1);
    return openWithEnvKey(sleutelNaam, envelop, aad);
  }
  for (const naam of ['TELEGRAM_CENTRUM_SLEUTEL_V1', 'OWNER_VAULT_ENCRYPTION_KEY_V1', 'TOTP_ENCRYPTION_KEY_V1']) {
    try {
      return openWithEnvKey(naam, raw, aad);
    } catch {
      /* наступний ключ */
    }
  }
  throw new Error('ENVELOP_ONGELDIG');
}

function maskeerWaarde(waarde: string): string {
  const s = String(waarde || '').trim();
  if (!s) return '';
  if (s.length <= 10) return '••••••';
  return `${s.slice(0, 6)}•••${s.slice(-4)}`;
}

function gelijkTijdConstant(a: string, b: string): boolean {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  if (x.length !== y.length || x.length === 0) return false;
  return timingSafeEqual(x, y);
}

async function centrumLade(userId: string, body: unknown): Promise<Lade> {
  const b = lichaamVan(body);
  const tabContext = typeof b.tabContext === 'string' ? b.tabContext : undefined;
  const gevraagd = b.ruimte === 'technisch' ? 'technisch' : undefined;
  const besluit = await gegevensLade({
    userId,
    ...(tabContext ? { tabContext } : {}),
    ...(gevraagd ? { aiRuimte: 'technisch' } : {}),
    dienst: 'ai',
  });
  return besluit.ok ? besluit.lade : { userId, ruimte: 'prive' };
}

function checklistSchoon(ruw: unknown): TgCentrumChecklistPunt[] {
  const lijst = Array.isArray(ruw) ? ruw : [];
  const uit: TgCentrumChecklistPunt[] = [];
  for (const x of lijst.slice(0, 60)) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const tekst = kort(o.tekst, 280);
    if (!tekst) continue;
    uit.push({
      id: kort(o.id, 40) || `chk-${uit.length + 1}`,
      tekst,
      klaar: o.klaar === true,
      ...(typeof o.bijgewerktOp === 'string' ? { bijgewerktOp: o.bijgewerktOp } : {}),
    });
  }
  return uit;
}

function rijNaarBot(r: Record<string, unknown>, ladeUserId: string): TgCentrumBot {
  const botSleutel = String(r.bot_sleutel ?? '');
  let tokenMasker = '••••••';
  let webhookMasker = '••••••';
  try {
    tokenMasker = maskeerWaarde(openBotWaarde(ladeUserId, botSleutel, 'token', String(r.token_envelop ?? '')));
  } catch {
    tokenMasker = '••••••••';
  }
  try {
    webhookMasker = maskeerWaarde(openBotWaarde(ladeUserId, botSleutel, 'webhook', String(r.webhook_geheim_envelop ?? '')));
  } catch {
    webhookMasker = '••••••••';
  }
  return {
    id: String(r.id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    botSleutel,
    naam: String(r.naam ?? ''),
    botUsername: String(r.bot_username ?? ''),
    botTgId: String(r.bot_tg_id ?? ''),
    tokenMasker,
    webhookGeheimMasker: webhookMasker,
    aiAgentSlug: String(r.ai_agent_slug ?? 'antigravity'),
    autonoomModus: (MODI as readonly string[]).includes(String(r.autonoom_modus)) ? (r.autonoom_modus as TgAutonoomModus) : 'assistent',
    toegestaneTgUserIds: Array.isArray(r.toegestane_tg_user_ids) ? r.toegestane_tg_user_ids.map(String) : [],
    toegestaneConnectors: Array.isArray(r.toegestane_connectors) ? r.toegestane_connectors.map(String) : [],
    systeemPrompt: String(r.systeem_prompt ?? ''),
    actief: r.actief !== false,
    webhookActief: r.webhook_actief === true,
    laatsteWebhookOp: isoVan(r.laatste_webhook_op),
    laatsteFout: String(r.laatste_fout ?? ''),
    aangemaaktOp: isoVan(r.aangemaakt_op),
    bijgewerktOp: isoVan(r.bijgewerkt_op),
  };
}

function rijNaarKanaal(r: Record<string, unknown>): TgCentrumKanaal {
  return {
    id: String(r.id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    botId: r.bot_id ? String(r.bot_id) : null,
    titel: String(r.titel ?? ''),
    chatId: String(r.chat_id ?? ''),
    threadId: r.thread_id != null && r.thread_id !== '' ? Number(r.thread_id) : null,
    chatUsername: String(r.chat_username ?? ''),
    uitnodigLink: String(r.uitnodig_link ?? ''),
    soort: (KANAAL_SOORTEN as readonly string[]).includes(String(r.soort)) ? (r.soort as TgKanaalSoort) : 'kanaal',
    rol: (KANAAL_ROLLEN as readonly string[]).includes(String(r.rol)) ? (r.rol as TgKanaalRol) : 'gemengd',
    autoSyncTaken: r.auto_sync_taken !== false,
    autoAiAntwoord: r.auto_ai_antwoord !== false,
    autoNieuwsRadar: r.auto_nieuws_radar === true,
    digestCron: String(r.digest_cron ?? ''),
    rssBronnen: Array.isArray(r.rss_bronnen) ? r.rss_bronnen.map(String) : [],
    laatstGesynchroniseerdOp: isoVan(r.laatst_gesynchroniseerd_op),
    aangemaaktOp: isoVan(r.aangemaakt_op),
    bijgewerktOp: isoVan(r.bijgewerkt_op),
  };
}

function rijNaarItem(r: Record<string, unknown>): TgCentrumItem {
  let check: unknown = r.checklist_json;
  if (typeof check === 'string') {
    try { check = JSON.parse(check); } catch { check = []; }
  }
  let meta: unknown = r.metadata_json;
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta); } catch { meta = {}; }
  }
  return {
    id: String(r.id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    kanaalId: r.kanaal_id ? String(r.kanaal_id) : null,
    soort: (ITEM_SOORTEN as readonly string[]).includes(String(r.soort)) ? (r.soort as TgItemSoort) : 'idee',
    status: (ITEM_STATUSSEN as readonly string[]).includes(String(r.status)) ? (r.status as TgItemStatus) : 'open',
    prioriteit: (ITEM_PRIORITEITEN as readonly string[]).includes(String(r.prioriteit)) ? (r.prioriteit as TgItemPrioriteit) : 'normaal',
    titel: String(r.titel ?? ''),
    inhoud: String(r.inhoud ?? ''),
    checklist: checklistSchoon(check),
    tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    bronUrl: String(r.bron_url ?? ''),
    tgChatId: String(r.tg_chat_id ?? ''),
    tgThreadId: r.tg_thread_id != null && r.tg_thread_id !== '' ? Number(r.tg_thread_id) : null,
    tgMessageId: r.tg_message_id != null && r.tg_message_id !== '' ? Number(r.tg_message_id) : null,
    gekoppeldeTaakUri: String(r.gekoppelde_taak_uri ?? ''),
    auditItemNr: r.audit_item_nr != null && r.audit_item_nr !== '' ? Number(r.audit_item_nr) : null,
    relevantieScore: Number(r.relevantie_score || 0),
    aiSamenvatting: String(r.ai_samenvatting ?? ''),
    geplandOp: isoVan(r.gepland_op),
    gepubliceerdOp: isoVan(r.gepubliceerd_op),
    metadata: meta && typeof meta === 'object' && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {},
    aangemaaktOp: isoVan(r.aangemaakt_op),
    bijgewerktOp: isoVan(r.bijgewerkt_op),
  };
}

function rijNaarUpdate(r: Record<string, unknown>): TgCentrumUpdate {
  return {
    id: Number(r.id || 0),
    botId: String(r.bot_id ?? ''),
    updateId: Number(r.update_id || 0),
    chatId: String(r.chat_id ?? ''),
    threadId: r.thread_id != null && r.thread_id !== '' ? Number(r.thread_id) : null,
    messageId: r.message_id != null && r.message_id !== '' ? Number(r.message_id) : null,
    afzenderTgId: String(r.afzender_tg_id ?? ''),
    soort: String(r.soort ?? 'message'),
    samenvatting: String(r.samenvatting ?? ''),
    aiAntwoord: String(r.ai_antwoord ?? ''),
    ontvangenOp: isoVan(r.ontvangen_op),
  };
}

// ---------------------------------------------------------------- Telegram Bot API клієнт

async function roepTelegramBotApi<T = Record<string, unknown>>(
  token: string,
  methode: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  if (!BOT_TOKEN_RE.test(token)) throw new Error('TG_BOT_TOKEN_ONGELDIG');
  if (!/^[A-Za-z][A-Za-z0-9]{2,40}$/.test(methode)) throw new Error('TG_API_METHODE_ONGELDIG');
  const url = `${tgApiBasis()}/bot${token}/${methode}`;
  const doFetch = testDeps.tgFetch ?? fetch;
  let resp: Response;
  try {
    resp = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
      redirect: 'error',
    });
  } catch (err) {
    throw new Error((err as Error)?.name === 'TimeoutError' ? 'TG_API_TIME_OUT' : 'TG_API_NETWERKFOUT');
  }
  const data = (await resp.json().catch(() => null)) as { ok?: boolean; result?: T; error_code?: number; description?: string } | null;
  if (resp.ok && data?.ok) return data.result as T;
  const code = Number(data?.error_code || resp.status || 0);
  if (code === 401 || code === 404) throw new Error('TG_BOT_TOKEN_GEWEIGERD');
  if (code === 403) throw new Error('TG_BOT_GEEN_TOEGANG_CHAT');
  if (code === 429) throw new Error('TG_API_RATE_LIMIT');
  const desc = String(data?.description || '').slice(0, 140);
  throw new Error(desc ? `TG_API_${code || 'FOUT'}:${desc}` : `TG_API_FOUT_${code || resp.status}`);
}

async function haalVeiligeOpenbareTekst(rawUrl: string): Promise<string> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error('BRON_URL_ONGELDIG');
  }
  if (u.protocol !== 'https:' || u.username || u.password) {
    throw new Error('BRON_URL_ALLEEN_HTTPS');
  }
  let huidig = u.toString();
  for (let hop = 0; hop < 3; hop++) {
    const res = testDeps.openbareFetch
      ? await testDeps.openbareFetch(huidig)
      : await pinnedFetch(huidig, { method: 'GET', headers: { accept: 'application/rss+xml, application/atom+xml, text/html, application/xml;q=0.9, */*;q=0.5' } }, 12_000, 1_500_000);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('BRON_REDIRECT_LEEG');
      const next = new URL(loc, huidig);
      if (next.protocol !== 'https:' || next.username || next.password) throw new Error('BRON_REDIRECT_ONVEILIG');
      huidig = next.toString();
      continue;
    }
    if (!res.ok) throw new Error(`BRON_HTTP_${res.status}`);
    return await res.text();
  }
  throw new Error('BRON_TE_VEEL_REDIRECTS');
}

function stripTags(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function ontleedNieuwsFeedTekst(bronUrl: string, bronTekst: string): Array<{ titel: string; samenvatting: string; url: string }> {
  const artikels: Array<{ titel: string; samenvatting: string; url: string }> = [];
  const raw = String(bronTekst || '').slice(0, 600_000);

  // 1) RSS <item> або Atom <entry>
  const blocks = [...raw.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)];
  for (const m of blocks.slice(0, 20)) {
    const b = m[2];
    const titleM = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(b);
    const linkHrefM = /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(b);
    const linkBodyM = /<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(b);
    const descM = /<(?:description|summary|content)\b[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i.exec(b);
    const titel = stripTags(titleM?.[1] || '').slice(0, 220);
    const linkRaw = (linkHrefM?.[1] || stripTags(linkBodyM?.[1] || '')).trim();
    const samenvatting = stripTags(descM?.[1] || '').slice(0, 900);
    if (!titel || !/^https:\/\//i.test(linkRaw)) continue;
    artikels.push({ titel, samenvatting, url: linkRaw.slice(0, 480) });
  }
  if (artikels.length > 0) return artikels;

  // 2) Публічна стрічка каналу Telegram https://t.me/s/<kanaal>
  const tgMsgs = [...raw.matchAll(/data-post="([^"]{2,120})"[\s\S]*?<div[^>]*class="[^"]*tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)];
  for (const m of tgMsgs.slice(0, 20)) {
    const postSlug = m[1].replace(/[^A-Za-z0-9_/-]/g, '');
    const tekst = stripTags(m[2]);
    if (!postSlug || !tekst) continue;
    const eersteRegel = tekst.split(/[.!?]\s+/)[0] || tekst;
    artikels.push({
      titel: eersteRegel.slice(0, 200),
      samenvatting: tekst.slice(0, 900),
      url: `https://t.me/${postSlug}`,
    });
  }
  if (artikels.length > 0) return artikels;

  // Якщо канал повернув мінімальну сторінку без стандартних блоків — нічого не вигадуємо
  void bronUrl;
  return [];
}

// ---------------------------------------------------------------- Робота з БД

export async function leesCentrumOverzicht(lade: Lade): Promise<TgCentrumOverzicht> {
  const auditTotaal = TELEGRAM_IDEEEN_AUDIT_2026.length;
  const auditAfgerond = TELEGRAM_IDEEEN_AUDIT_2026.filter((x) => x.auditStatus === 'voltooid').length;
  const auditDeels = TELEGRAM_IDEEEN_AUDIT_2026.filter((x) => x.auditStatus === 'gedeeltelijk').length;
  const auditOpen = TELEGRAM_IDEEEN_AUDIT_2026.filter((x) => x.auditStatus === 'ontbreekt').length;

  const { bots, kanalen, items, updates } = await inLade(lade, async (q) => {
    const [bRes, kRes, iRes, uRes] = await Promise.all([
      q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} ORDER BY actief DESC, bijgewerkt_op DESC LIMIT 50`, [lade.userId, lade.ruimte]),
      q(`SELECT * FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} ORDER BY bijgewerkt_op DESC LIMIT 100`, [lade.userId, lade.ruimte]),
      q(`SELECT * FROM app.tg_centrum_items WHERE ${LADE_WAAR} ORDER BY bijgewerkt_op DESC LIMIT 300`, [lade.userId, lade.ruimte]),
      q(`SELECT * FROM app.tg_centrum_updates WHERE ${LADE_WAAR} ORDER BY ontvangen_op DESC LIMIT 100`, [lade.userId, lade.ruimte]),
    ]);
    return {
      bots: bRes.rows.map((r) => rijNaarBot(r, lade.userId)),
      kanalen: kRes.rows.map(rijNaarKanaal),
      items: iRes.rows.map(rijNaarItem),
      updates: uRes.rows.map(rijNaarUpdate),
    };
  });

  const hiaten = analyseerHiatenUitData({
    bots,
    kanalen,
    items,
    auditOpenAantal: auditOpen,
    auditDeelsAantal: auditDeels,
  });

  return {
    ruimte: lade.ruimte,
    bots,
    kanalen,
    items,
    updates,
    hiaten,
    auditAantal: { totaal: auditTotaal, afgerond: auditAfgerond, deels: auditDeels, open: auditOpen },
    nieuwsBronnen: STANDAARD_NIEUWS_BRONNEN,
  };
}

async function leesGekoppeldeTgIdsVoorUser(userId: string): Promise<string[]> {
  try {
    const r = await sysPool().query(
      `SELECT telegram_id FROM app.tg_koppelingen WHERE user_id = $1 AND stand = 'actief'`,
      [userId],
    );
    return r.rows.map((x) => String(x.telegram_id));
  } catch {
    return [];
  }
}

async function synchroniseerItemNaarTakenEnNotities(
  lade: Lade,
  item: TgCentrumItem,
  syncType: 'aanmaken' | 'bijwerken',
): Promise<string> {
  const taakSleutel = `tg-${item.id.slice(0, 18)}`;
  const statusNaarGeheugen =
    item.status === 'afgerond' || item.status === 'gepubliceerd'
      ? 'gereed'
      : item.status === 'in_uitvoering'
        ? 'bezig'
        : 'open';
  const prioriteitNaarGeheugen = item.prioriteit === 'kritiek' ? 'hoog' : item.prioriteit;
  try {
    const opslag = maakPgTakenOpslag();
    const doelTekst = item.checklist.length
      ? item.checklist.map((c) => `${c.klaar ? '[x]' : '[ ]'} ${c.tekst}`).join('\n')
      : item.inhoud || item.titel;
    const res = await opslag.opslaan(
      lade,
      {
        taakSleutel,
        titel: item.titel.slice(0, 180),
        doel: doelTekst.slice(0, 3500),
        status: statusNaarGeheugen as never,
        prioriteit: prioriteitNaarGeheugen as never,
        huidigeAgent: 'antigravity',
        eersteSamenvatting: `Telegram-центр (${syncType}): ${item.titel.slice(0, 220)}`,
      },
      'telegram-centrum',
    );
    if (res.ok) {
      return `mr://taken/${encodeURIComponent(res.pakket.taak.taakSleutel)}`;
    }
  } catch {
    /* не блокуємо основне збереження */
  }
  return item.gekoppeldeTaakUri || `mr://taken/${taakSleutel}`;
}

export async function importeerAuditItemsInCentrum(lade: Lade): Promise<{ aangemaakt: number; bijgewerkt: number }> {
  let aangemaakt = 0;
  let bijgewerkt = 0;
  await inLade(lade, async (q) => {
    for (const a of TELEGRAM_IDEEEN_AUDIT_2026) {
      const checklist: TgCentrumChecklistPunt[] = a.checklist.map((c, idx) => ({
        id: `audit-${a.nummer}-${idx + 1}`,
        tekst: c.uk,
        klaar: c.klaar,
      }));
      const status: TgItemStatus =
        a.auditStatus === 'voltooid'
          ? 'afgerond'
          : a.auditStatus === 'gedeeltelijk'
            ? 'in_uitvoering'
            : 'open';
      const existing = await q(
        `SELECT id FROM app.tg_centrum_items WHERE ${LADE_WAAR} AND audit_item_nr = $3 LIMIT 1`,
        [lade.userId, lade.ruimte, a.nummer],
      );
      if (existing.rows.length > 0) {
        await q(
          `UPDATE app.tg_centrum_items
              SET titel = $3,
                  inhoud = $4,
                  checklist_json = $5::jsonb,
                  prioriteit = $6,
                  bijgewerkt_op = now()
            WHERE ${LADE_WAAR} AND id = $7`,
          [
            lade.userId,
            lade.ruimte,
            `#${a.nummer}. ${a.titelUk}`,
            `${a.samenvattingUk}\n\nРекомендація: ${a.aanbevelingUk}`.slice(0, 12_000),
            JSON.stringify(checklist),
            a.prioriteit,
            existing.rows[0].id,
          ],
        );
        bijgewerkt++;
      } else {
        await q(
          `INSERT INTO app.tg_centrum_items (
             user_id, ruimte, soort, status, prioriteit, titel, inhoud, checklist_json, tags, audit_item_nr
           ) VALUES ($1, $2, 'checklist', $3, $4, $5, $6, $7::jsonb, $8::text[], $9)`,
          [
            lade.userId,
            lade.ruimte,
            status,
            a.prioriteit,
            `#${a.nummer}. ${a.titelUk}`,
            `${a.samenvattingUk}\n\nРекомендація: ${a.aanbevelingUk}`.slice(0, 12_000),
            JSON.stringify(checklist),
            ['audit-2026', a.auditStatus],
            a.nummer,
          ],
        );
        aangemaakt++;
      }
    }
  });
  return { aangemaakt, bijgewerkt };
}

export async function voerAiAssistentVoorCentrumUit(
  lade: Lade,
  opties: {
    bot?: { agentSlug: AgentSlug; systeemPrompt: string; toegestaneConnectors: string[] };
    vraag: string;
    contextTitel?: string;
  },
): Promise<{ ok: boolean; reply: string; steps: Array<{ tool: string; input: unknown; isError: boolean }>; fout?: string }> {
  const agentSlug: AgentSlug = opties.bot?.agentSlug ?? 'antigravity';
  let vaardighedenBlok = '';
  try {
    const vaard = await leesVaardighedenVoorMcp(lade.userId, lade.ruimte, agentSlug);
    if (vaard.length) {
      vaardighedenBlok = `\n\nАктивні навички користувача:\n${vaard.slice(0, 12).map((v) => `- ${v.titel.uk}: ${v.samenvatting.uk}`).join('\n')}`;
    }
  } catch {
    /* безпечний пропуск */
  }

  const allowedSet = opties.bot?.toegestaneConnectors.length ? new Set(opties.bot.toegestaneConnectors) : null;
  const doRun = testDeps.runChatFn ?? runChat;

  const resultaat = await metNamens(
    {
      client: `Телеграм-центр (${agentSlug})`,
      ruimte: lade.ruimte,
      lade: lade.ruimte,
      agent: agentSlug,
      v2: true,
    },
    async () => {
      const chatDeps: ChatDeps = {
        ...defaultChatDeps,
        extraSystem: [
          'Ти — автономний помічник «Телеграм-центру» екосистеми Mijn Ruimte.',
          opties.bot?.systeemPrompt ? `Настанови власника:\n${opties.bot.systeemPrompt}` : '',
          opties.contextTitel ? `Контекст каналу/теми: ${opties.contextTitel}` : '',
          'Відповідай стисло, точно, мовою користувача (українською або нідерландською), без вигаданих даних.',
          vaardighedenBlok,
        ].filter(Boolean).join('\n'),
        async listTools(uid: string): Promise<ToolDef[]> {
          const alle = await listTools(uid, { v2: true });
          return allowedSet ? alle.filter((t) => allowedSet.has(t.name)) : alle;
        },
        async callTool(uid: string, name: string, args: unknown): Promise<ToolResult> {
          if (allowedSet && !allowedSet.has(name)) {
            return { content: [{ type: 'text', text: `Інструмент «${name}» не дозволений у профілі цього Telegram-бота.` }], isError: true };
          }
          return await callTool(uid, name, args);
        },
        async getApiKeyForPurpose(uid: string, purpose: AiAanbiederId) {
          const items = await apiPlatformVaultItems(uid);
          const item = items.find((row) => row.purpose === purpose);
          if (!item) return null;
          try { return await readOwnerVaultPlaintext(uid, item.keyName, purpose); } catch { return null; }
        },
        async getApiKey(uid: string) {
          const items = await apiPlatformVaultItems(uid);
          for (const a of AI_AANBIEDERS) {
            const item = items.find((row) => row.purpose === a.id);
            if (!item) continue;
            try {
              const v = await readOwnerVaultPlaintext(uid, item.keyName, a.id);
              if (v) return v;
            } catch {
              /* наступний постачальник */
            }
          }
          return null;
        },
      };
      return await doRun(chatDeps, lade.userId, [{ role: 'user', content: opties.vraag.slice(0, 6000) }]);
    },
  );

  if ('error' in resultaat) {
    return {
      ok: false,
      reply: resultaat.error === 'no_api_key'
        ? 'Не знайдено API-ключ ШІ у захищеному сховищі користувача (api.tarasevych.com → Секрети). Запитання збережено для подальшого запуску.'
        : `Помилка ШІ-постачальника (${resultaat.status}): ${resultaat.message}`,
      steps: [],
      fout: resultaat.error,
    };
  }
  return { ok: true, reply: resultaat.reply, steps: resultaat.steps };
}

export async function verwerkTelegramCentrumWebhook(
  botSleutel: string,
  secretHeader: string,
  ruwUpdate: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const rl = await rateLimit('tg-centrum-webhook', 180, 60);
  if (!rl.ok) return { status: 429, body: { error: 'TG_WEBHOOK_RATE_LIMIT' } };

  if (!BOT_SLEUTEL_RE.test(botSleutel)) return { status: 404, body: { error: 'TG_BOT_NIET_GEVONDEN' } };
  const botRes = await sysPool().query(
    `SELECT * FROM app.tg_centrum_bots WHERE bot_sleutel = $1 LIMIT 1`,
    [botSleutel],
  );
  const botRij = botRes.rows[0] as Record<string, unknown> | undefined;
  if (!botRij || botRij.actief !== true) return { status: 404, body: { error: 'TG_BOT_NIET_ACTIEF' } };

  const botId = String(botRij.id);
  const userId = String(botRij.user_id);
  const ruimte: 'prive' | 'technisch' = botRij.ruimte === 'technisch' ? 'technisch' : 'prive';
  const lade: Lade = { userId, ruimte };

  if (vlagResolver && !(await vlagResolver(userId).catch(() => false))) {
    return { status: 404, body: { error: 'TELEGRAM_CENTRUM_UIT' } };
  }

  let verwachtGeheim = '';
  let botToken = '';
  try {
    verwachtGeheim = openBotWaarde(userId, botSleutel, 'webhook', String(botRij.webhook_geheim_envelop ?? ''));
    botToken = openBotWaarde(userId, botSleutel, 'token', String(botRij.token_envelop ?? ''));
  } catch {
    return { status: 500, body: { error: 'TG_BOT_SLEUTEL_CORRUPT' } };
  }
  if (!gelijkTijdConstant(secretHeader, verwachtGeheim)) {
    return { status: 403, body: { error: 'TG_WEBHOOK_GEHEIM_ONGELDIG' } };
  }

  const u = (ruwUpdate && typeof ruwUpdate === 'object' ? ruwUpdate : {}) as Record<string, unknown>;
  const updateId = Number(u.update_id);
  if (!Number.isSafeInteger(updateId) || updateId <= 0) {
    return { status: 400, body: { error: 'TG_UPDATE_ID_ONGELDIG' } };
  }

  const msg = (u.message || u.edited_message || u.channel_post) as Record<string, unknown> | undefined;
  if (!msg || typeof msg !== 'object') {
    return { status: 200, body: { ok: true, genegeerd: 'geen_bericht' } };
  }
  const chatObj = (msg.chat && typeof msg.chat === 'object' ? msg.chat : {}) as Record<string, unknown>;
  const fromObj = (msg.from && typeof msg.from === 'object' ? msg.from : null) as Record<string, unknown> | null;
  const chatId = String(chatObj.id ?? '');
  const threadId = msg.message_thread_id != null ? Number(msg.message_thread_id) : null;
  const messageId = msg.message_id != null ? Number(msg.message_id) : null;
  const afzenderTgId = fromObj?.id != null ? String(fromObj.id) : '';
  const tekst = String(msg.text ?? msg.caption ?? '').trim();
  const soort = u.channel_post ? 'channel_post' : u.edited_message ? 'edited_message' : 'message';

  // Перевірка прав відправника (для особистих повідомлень або груп — порівнюємо з allowlist бота або прив'язаним Telegram-обліковим записом)
  const botAllow = new Set<string>(Array.isArray(botRij.toegestane_tg_user_ids) ? botRij.toegestane_tg_user_ids.map(String) : []);
  if (afzenderTgId && !fromObj?.is_bot) {
    if (botAllow.size > 0) {
      if (!botAllow.has(afzenderTgId)) {
        return { status: 200, body: { ok: true, geweigerd: 'afzender_niet_in_lijst' } };
      }
    } else if (!u.channel_post) {
      const gekoppeld = await leesGekoppeldeTgIdsVoorUser(userId);
      if (gekoppeld.length > 0 && !gekoppeld.includes(afzenderTgId)) {
        return { status: 200, body: { ok: true, geweigerd: 'afzender_niet_gekoppeld' } };
      }
    }
  }

  // Дедуплікація за (bot_id, update_id)
  const dedup = await sysPool().query(
    `INSERT INTO app.tg_centrum_updates (
       user_id, ruimte, bot_id, update_id, chat_id, thread_id, message_id, afzender_tg_id, soort, samenvatting
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (bot_id, update_id) DO NOTHING
     RETURNING id`,
    [userId, ruimte, botId, updateId, chatId, threadId, messageId, afzenderTgId, soort, tekst.slice(0, 400)],
  );
  if (dedup.rows.length === 0) {
    return { status: 200, body: { ok: true, dubbel: true } };
  }
  const updateRowId = Number(dedup.rows[0].id);

  await sysPool().query(
    `UPDATE app.tg_centrum_bots SET laatste_webhook_op = now(), laatste_fout = '', bijgewerkt_op = now() WHERE id = $1`,
    [botId],
  );

  // Пошук підключеного каналу або авто-реєстрація нового чату за потреби
  const kanaalRes = await sysPool().query(
    `SELECT * FROM app.tg_centrum_kanalen WHERE user_id = $1 AND ruimte = $2 AND chat_id = $3 AND (thread_id IS NOT DISTINCT FROM $4) LIMIT 1`,
    [userId, ruimte, chatId, threadId],
  );
  const kanaal = kanaalRes.rows[0] ? rijNaarKanaal(kanaalRes.rows[0]) : null;
  const ontleding = ontleedTelegramBerichtNaarItems(tekst);
  let replyTekst = '';

  try {
    // 1) Команда /status або /rapport
    if (ontleding.opdracht === 'status' || ontleding.opdracht === 'rapport') {
      const ov = await leesCentrumOverzicht(lade);
      const openTaken = ov.items.filter((i) => i.status === 'open' || i.status === 'in_uitvoering').length;
      const afgerond = ov.items.filter((i) => i.status === 'afgerond').length;
      replyTekst = [
        `📊 Телеграм-центр (${ruimte}):`,
        `• Ботів: ${ov.bots.length} | Каналів/гілок: ${ov.kanalen.length}`,
        `• Відкрито/у роботі: ${openTaken} | Завершено: ${afgerond}`,
        `• Прогалин/нагадувань: ${ov.hiaten.length} | Аудит 20 ідей: ${ov.auditAantal.afgerond}/${ov.auditAantal.totaal} ✅`,
      ].join('\n');
    } else if (ontleding.toggleKlaar && ontleding.toggleNummers.length > 0) {
      // 2) Позначення пунктів чеклиста або задач як виконаних (/klaar 1,2)
      const itemsRes = await sysPool().query(
        `SELECT * FROM app.tg_centrum_items
          WHERE user_id = $1 AND ruimte = $2 AND status IN ('open', 'in_uitvoering', 'gepland')
            AND (tg_chat_id = $3 OR jsonb_array_length(checklist_json) > 0)
          ORDER BY bijgewerkt_op DESC LIMIT 1`,
        [userId, ruimte, chatId],
      );
      if (itemsRes.rows[0]) {
        const item = rijNaarItem(itemsRes.rows[0]);
        const nums = new Set(ontleding.toggleNummers);
        const bijgewerktCheck = item.checklist.map((c, idx) =>
          nums.has(idx + 1) ? { ...c, klaar: true, bijgewerktOp: new Date().toISOString() } : c,
        );
        const allesKlaar = bijgewerktCheck.length > 0 && bijgewerktCheck.every((c) => c.klaar);
        const nieuwStatus: TgItemStatus = allesKlaar ? 'afgerond' : item.status;
        await sysPool().query(
          `UPDATE app.tg_centrum_items
              SET checklist_json = $2::jsonb, status = $3, bijgewerkt_op = now()
            WHERE id = $1`,
          [item.id, JSON.stringify(bijgewerktCheck), nieuwStatus],
        );
        const updatedItem: TgCentrumItem = { ...item, checklist: bijgewerktCheck, status: nieuwStatus };
        await synchroniseerItemNaarTakenEnNotities(lade, updatedItem, 'bijwerken');
        if (item.tgMessageId && item.tgChatId) {
          await roepTelegramBotApi(botToken, 'editMessageText', {
            chat_id: item.tgChatId,
            message_id: item.tgMessageId,
            text: formatteerTelegramChecklistBericht(updatedItem),
            parse_mode: 'HTML',
          }).catch(() => undefined);
        }
        replyTekst = `✅ Оновлено «${item.titel}» (${bijgewerktCheck.filter((c) => c.klaar).length}/${bijgewerktCheck.length}).`;
      } else {
        replyTekst = 'Не знайдено активного чеклиста для оновлення.';
      }
    } else if (ontleding.items.length > 0) {
      // 3) Збереження ідей (💭), задач або чеклистів із синхронізацією в задачі/нотатки/дзвіночок
      const gemaakt: string[] = [];
      for (const p of ontleding.items) {
        if (geheimenIn(p.titel) || geheimenIn(p.inhoud)) {
          replyTekst = '⚠️ Запис відхилено фільтром безпеки: виявлено схожість на секретний ключ або токен.';
          continue;
        }
        const ins = await sysPool().query(
          `INSERT INTO app.tg_centrum_items (
             user_id, ruimte, kanaal_id, soort, status, prioriteit, titel, inhoud, checklist_json,
             tags, tg_chat_id, tg_thread_id, tg_message_id
           ) VALUES ($1, $2, $3, $4, 'open', $5, $6, $7, $8::jsonb, $9::text[], $10, $11, $12)
           RETURNING *`,
          [
            userId, ruimte, kanaal?.id ?? null, p.soort, p.prioriteit,
            p.titel, p.inhoud, JSON.stringify(p.checklist), p.tags,
            chatId, threadId, messageId,
          ],
        );
        const opgeslagen = rijNaarItem(ins.rows[0]);
        let taakUri = '';
        if (kanaal?.autoSyncTaken !== false) {
          taakUri = await synchroniseerItemNaarTakenEnNotities(lade, opgeslagen, 'aanmaken');
          await sysPool().query(`UPDATE app.tg_centrum_items SET gekoppelde_taak_uri = $2 WHERE id = $1`, [opgeslagen.id, taakUri]);
          await slaGebeurtenisOp(lade, {
            titel: `Новий запис із Телеграм: ${opgeslagen.titel.slice(0, 80)}`,
            bericht: p.checklist.length ? `Чеклист (${p.checklist.length} п.) синхронізовано з простором.` : opgeslagen.inhoud.slice(0, 220),
            kanaal: 'systeem',
            subdomein: 'ai.tarasevych.com',
            bron: 'telegram-centrum',
            soort: 'info',
            externeSleutel: `tg-centrum:${opgeslagen.id}`,
            link: `${aiOrigin()}/telegram`,
          }).catch(() => undefined);
        }
        gemaakt.push(`${p.titel} (${p.soort}${taakUri ? ' · синхронізовано' : ''})`);
      }
      if (gemaakt.length > 0 && !replyTekst) {
        replyTekst = `💾 Збережено в Телеграм-центрі:\n• ${gemaakt.join('\n• ')}`;
      }
    } else if (
      (ontleding.isAiVraag || (kanaal?.autoAiAntwoord && tekst.length > 2 && botRij.autonoom_modus !== 'alleen_lezen'))
      && botRij.autonoom_modus !== 'alleen_lezen'
    ) {
      // 4) Автономна відповідь ШІ з конекторами й навичками
      const agentSlug: AgentSlug = isAgentSlug(botRij.ai_agent_slug) ? botRij.ai_agent_slug : 'antigravity';
      const uit = await voerAiAssistentVoorCentrumUit(lade, {
        bot: {
          agentSlug,
          systeemPrompt: String(botRij.systeem_prompt ?? ''),
          toegestaneConnectors: Array.isArray(botRij.toegestane_connectors) ? botRij.toegestane_connectors.map(String) : [],
        },
        vraag: ontleding.argument || tekst,
        contextTitel: kanaal?.titel || chatId,
      });
      replyTekst = uit.reply.slice(0, 3800);
    }

    if (replyTekst && chatId) {
      await roepTelegramBotApi(botToken, 'sendMessage', {
        chat_id: chatId,
        ...(threadId ? { message_thread_id: threadId } : {}),
        ...(messageId ? { reply_to_message_id: messageId } : {}),
        text: replyTekst,
      }).catch(() => undefined);
    }
    if (replyTekst) {
      await sysPool().query(
        `UPDATE app.tg_centrum_updates SET ai_antwoord = $2 WHERE id = $1`,
        [updateRowId, replyTekst.slice(0, 4000)],
      );
    }
  } catch (err) {
    const foutMsg = String((err as Error)?.message || 'TG_WEBHOOK_VERWERKING_FOUT').slice(0, 200);
    await sysPool().query(`UPDATE app.tg_centrum_bots SET laatste_fout = $2 WHERE id = $1`, [botId, foutMsg]).catch(() => undefined);
  }

  return { status: 200, body: { ok: true, ...(replyTekst ? { antwoord: replyTekst } : {}) } };
}

// ---------------------------------------------------------------- Планувальник розкладу та дайджестів

export async function verwerkGeplandeTelegramCentrumTaken(): Promise<{ gepubliceerd: number; digests: number }> {
  let gepubliceerd = 0;
  let digests = 0;
  try {
    const gepland = await sysPool().query(
      `SELECT i.*, b.token_envelop, b.bot_sleutel AS b_sleutel
         FROM app.tg_centrum_items i
         JOIN app.tg_centrum_kanalen k ON k.id = i.kanaal_id
         JOIN app.tg_centrum_bots b ON b.id = k.bot_id
        WHERE i.status = 'gepland' AND i.gepland_op IS NOT NULL AND i.gepland_op <= now()
          AND b.actief = true
        ORDER BY i.gepland_op ASC
        LIMIT 10`,
    );
    for (const r of gepland.rows) {
      const uid = String(r.user_id);
      if (vlagResolver && !(await vlagResolver(uid).catch(() => false))) continue;
      const item = rijNaarItem(r);
      const token = openBotWaarde(uid, String(r.b_sleutel), 'token', String(r.token_envelop));
      const tekst = formatteerTelegramChecklistBericht({ ...item, status: 'gepubliceerd' });
      const res = await roepTelegramBotApi<{ message_id?: number }>(token, 'sendMessage', {
        chat_id: item.tgChatId,
        ...(item.tgThreadId ? { message_thread_id: item.tgThreadId } : {}),
        text: tekst,
        parse_mode: 'HTML',
      });
      await sysPool().query(
        `UPDATE app.tg_centrum_items
            SET status = 'gepubliceerd', gepubliceerd_op = now(), tg_message_id = COALESCE($2, tg_message_id), bijgewerkt_op = now()
          WHERE id = $1`,
        [item.id, res?.message_id ?? null],
      );
      gepubliceerd++;
    }

    const digestKanalen = await sysPool().query(
      `SELECT k.*, b.token_envelop, b.bot_sleutel AS b_sleutel
         FROM app.tg_centrum_kanalen k
         JOIN app.tg_centrum_bots b ON b.id = k.bot_id
        WHERE k.digest_cron <> '' AND b.actief = true
        ORDER BY k.laatst_gesynchroniseerd_op ASC NULLS FIRST
        LIMIT 8`,
    );
    const nu = Date.now();
    for (const kr of digestKanalen.rows) {
      const uid = String(kr.user_id);
      if (vlagResolver && !(await vlagResolver(uid).catch(() => false))) continue;
      const laatstMs = kr.laatst_gesynchroniseerd_op ? new Date(String(kr.laatst_gesynchroniseerd_op)).getTime() : 0;
      const cronType = String(kr.digest_cron);
      const minGapMs = cronType === 'uurelijks' ? 55 * 60_000 : cronType === 'weekelijks_ma' ? 6 * 86_400_000 : 23 * 3600_000;
      if (laatstMs > 0 && nu - laatstMs < minGapMs) continue;
      const kanaal = rijNaarKanaal(kr);
      const lade: Lade = { userId: uid, ruimte: kanaal.ruimte };
      const ov = await leesCentrumOverzicht(lade);
      const openN = ov.items.filter((i) => i.status === 'open' || i.status === 'in_uitvoering').length;
      const tekst = [
        `<b>🗓️ Автозвіт «${kanaal.titel}»</b>`,
        `• Відкритих ідей/задач: ${openN} · Прогалин: ${ov.hiaten.length}`,
        `• Аудит 20 ідей: ✅ ${ov.auditAantal.afgerond}/${ov.auditAantal.totaal}`,
      ].join('\n');
      const token = openBotWaarde(uid, String(kr.b_sleutel), 'token', String(kr.token_envelop));
      await roepTelegramBotApi(token, 'sendMessage', {
        chat_id: kanaal.chatId,
        ...(kanaal.threadId ? { message_thread_id: kanaal.threadId } : {}),
        text: tekst,
        parse_mode: 'HTML',
      }).catch(() => undefined);
      await sysPool().query(`UPDATE app.tg_centrum_kanalen SET laatst_gesynchroniseerd_op = now() WHERE id = $1`, [kanaal.id]);
      digests++;
    }
  } catch {
    /* безпечний пропуск для циклу фонового планувальника */
  }
  return { gepubliceerd, digests };
}

/** Виконання дії публікації або планування для MCP-інструменту tg_centrum_post (після підтвердження власником). */
export async function tgCentrumPostVoorMcp(
  lade: Lade,
  invoer: { kanaalId?: string; titel: string; inhoud: string; checklist?: string[]; soort?: TgItemSoort; geplandOp?: string; publiceerNu?: boolean },
): Promise<{ item: TgCentrumItem; verzonden: boolean }> {
  const checklist: TgCentrumChecklistPunt[] = (invoer.checklist ?? [])
    .map((t, i) => ({ id: `mcp-${i + 1}`, tekst: kort(t, 280), klaar: false }))
    .filter((c) => c.tekst);
  const soort: TgItemSoort = (ITEM_SOORTEN as readonly string[]).includes(String(invoer.soort))
    ? (invoer.soort as TgItemSoort)
    : 'publicatie';
  const status: TgItemStatus = invoer.geplandOp ? 'gepland' : 'open';
  const item = await inLade(lade, async (q) => {
    const kRes = invoer.kanaalId && UUID_RE.test(invoer.kanaalId)
      ? await q(`SELECT * FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} AND id = $3`, [lade.userId, lade.ruimte, invoer.kanaalId])
      : await q(`SELECT * FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} AND bot_id IS NOT NULL ORDER BY bijgewerkt_op DESC LIMIT 1`, [lade.userId, lade.ruimte]);
    const kanaal = kRes.rows[0] ? rijNaarKanaal(kRes.rows[0]) : null;
    const ins = await q(
      `INSERT INTO app.tg_centrum_items (
         user_id, ruimte, kanaal_id, soort, status, prioriteit, titel, inhoud, checklist_json,
         tg_chat_id, tg_thread_id, gepland_op
       ) VALUES ($1, $2, $3, $4, $5, 'normaal', $6, $7, $8::jsonb, $9, $10, $11::timestamptz)
       RETURNING *`,
      [
        lade.userId, lade.ruimte, kanaal?.id ?? null, soort, status,
        kort(invoer.titel, 240), String(invoer.inhoud ?? '').slice(0, 12_000), JSON.stringify(checklist),
        kanaal?.chatId ?? '', kanaal?.threadId ?? null,
        invoer.geplandOp ? new Date(invoer.geplandOp).toISOString() : null,
      ],
    );
    return rijNaarItem(ins.rows[0]);
  });

  let verzonden = false;
  if (invoer.publiceerNu && item.kanaalId && item.tgChatId) {
    const botRij = await inLade(lade, async (q) => (
      await q(
        `SELECT b.bot_sleutel, b.token_envelop
           FROM app.tg_centrum_kanalen k
           JOIN app.tg_centrum_bots b ON b.id = k.bot_id
          WHERE k.user_id = $1 AND k.ruimte = $2 AND k.id = $3 AND b.actief = true`,
        [lade.userId, lade.ruimte, item.kanaalId],
      )
    ).rows[0]);
    if (botRij) {
      const token = openBotWaarde(lade.userId, String(botRij.bot_sleutel), 'token', String(botRij.token_envelop));
      const res = await roepTelegramBotApi<{ message_id?: number }>(token, 'sendMessage', {
        chat_id: item.tgChatId,
        ...(item.tgThreadId ? { message_thread_id: item.tgThreadId } : {}),
        text: formatteerTelegramChecklistBericht(item),
        parse_mode: 'HTML',
      });
      await inLade(lade, (q) => q(
        `UPDATE app.tg_centrum_items SET status = 'gepubliceerd', gepubliceerd_op = now(), tg_message_id = COALESCE($3, tg_message_id) WHERE ${LADE_WAAR} AND id = $4`,
        [lade.userId, lade.ruimte, res?.message_id ?? null, item.id],
      ));
      item.status = 'gepubliceerd';
      verzonden = true;
    }
  }
  return { item, verzonden };
}

/** Виконання синхронізації ідеї/задачі/чеклиста або імпорту аудиту для MCP-інструменту tg_centrum_sync. */
export async function tgCentrumSyncVoorMcp(
  lade: Lade,
  invoer: { id?: string; titel?: string; inhoud?: string; soort?: TgItemSoort; status?: TgItemStatus; prioriteit?: TgItemPrioriteit; actie?: 'opslaan' | 'status' | 'importeer_audit' },
): Promise<Record<string, unknown>> {
  if (invoer.actie === 'importeer_audit') {
    const res = await importeerAuditItemsInCentrum(lade);
    return { actie: 'importeer_audit', ...res };
  }
  if (invoer.id && UUID_RE.test(invoer.id) && invoer.status) {
    const upd = await inLade(lade, async (q) => {
      const st: TgItemStatus = (ITEM_STATUSSEN as readonly string[]).includes(invoer.status!) ? invoer.status! : 'open';
      const u = await q(`UPDATE app.tg_centrum_items SET status = $3, bijgewerkt_op = now() WHERE ${LADE_WAAR} AND id = $4 RETURNING *`, [lade.userId, lade.ruimte, st, invoer.id]);
      return u.rows[0] ? rijNaarItem(u.rows[0]) : null;
    });
    if (!upd) throw new Error('TG_ITEM_NIET_GEVONDEN');
    await synchroniseerItemNaarTakenEnNotities(lade, upd, 'bijwerken');
    return { actie: 'status', item: upd };
  }
  const titel = kort(invoer.titel, 240);
  if (!titel) throw new Error('TG_ITEM_TITEL_VEREIST');
  const nieuw = await inLade(lade, async (q) => {
    const s: TgItemSoort = (ITEM_SOORTEN as readonly string[]).includes(String(invoer.soort)) ? (invoer.soort as TgItemSoort) : 'idee';
    const st: TgItemStatus = (ITEM_STATUSSEN as readonly string[]).includes(String(invoer.status)) ? (invoer.status as TgItemStatus) : 'open';
    const pr: TgItemPrioriteit = (ITEM_PRIORITEITEN as readonly string[]).includes(String(invoer.prioriteit)) ? (invoer.prioriteit as TgItemPrioriteit) : 'normaal';
    const ins = await q(
      `INSERT INTO app.tg_centrum_items (user_id, ruimte, soort, status, prioriteit, titel, inhoud)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [lade.userId, lade.ruimte, s, st, pr, titel, String(invoer.inhoud ?? '').slice(0, 12_000)],
    );
    return rijNaarItem(ins.rows[0]);
  });
  const uri = await synchroniseerItemNaarTakenEnNotities(lade, nieuw, 'aanmaken');
  nieuw.gekoppeldeTaakUri = uri;
  return { actie: 'opslaan', item: nieuw };
}

// ---------------------------------------------------------------- Маршрути API

export function telegramCentrumRoutes(deps: TelegramCentrumRouteDeps): Record<string, RouterMiddleware[]> {
  const ladeVan = deps.ladeVan ?? centrumLade;

  async function poort(raw: unknown, write: boolean): Promise<{
    user: TelegramCentrumGebruiker;
    lade: Lade;
    body: Record<string, unknown>;
  } | { fout: RouterResponse }> {
    const ctx = raw as { event: Record<string, unknown>; body: unknown };
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || !DIENSTEN.has(auth.service) || auth.user.status !== 'approved') {
      return { fout: error(weigerCode(undefined), 403) };
    }
    if (!heeftApiRecht(auth.user as never)) {
      return { fout: error(weigerCode(GEEN_RECHT), 403) };
    }
    const checkVlag = deps.vlagAan ?? (vlagResolver ? (u: TelegramCentrumGebruiker) => vlagResolver!(u.id) : null);
    if (checkVlag && !(await checkVlag(auth.user).catch(() => false))) {
      return { fout: error('TELEGRAM_CENTRUM_UIT', 404) };
    }
    const vreemde = rejectForeignOwnerUserId(auth.user, ctx.body);
    if (vreemde) return { fout: vreemde };
    if (write) {
      const m = denyMutation(auth.user as never, 'workspace.write');
      if (m) return { fout: m };
    }
    const rl = await rateLimit(`tg-centrum:${auth.user.id}`, 120, 60);
    if (!rl.ok) return { fout: error('TELEGRAM_CENTRUM_TE_VEEL_VERZOEKEN', 429) };
    const lade = await ladeVan(auth.user.id, ctx.body);
    return { user: auth.user, lade, body: lichaamVan(ctx.body) };
  }

  return {
    // 1) Публічний прийом Telegram webhook (секрет у заголовку X-Telegram-Bot-Api-Secret-Token)
    'POST /api/telegram-centrum/webhook/:botSleutel': [(async (raw) => {
      const ctx = raw as { event: Record<string, unknown>; params?: { botSleutel?: string }; body: unknown };
      const headers = (ctx.event.headers && typeof ctx.event.headers === 'object' ? ctx.event.headers : {}) as Record<string, string | undefined>;
      const secret = String(headers['x-telegram-bot-api-secret-token'] ?? headers['X-Telegram-Bot-Api-Secret-Token'] ?? '');
      const botSleutel = String(ctx.params?.botSleutel ?? '');
      const uit = await verwerkTelegramCentrumWebhook(botSleutel, secret, ctx.body);
      return json(uit.body, uit.status);
    }) as RouterMiddleware],

    // 2) Повний огляд простору
    'POST /api/owner/telegram-centrum/overzicht': [(async (raw) => {
      const p = await poort(raw, false);
      if ('fout' in p) return p.fout;
      return json(await leesCentrumOverzicht(p.lade));
    }) as RouterMiddleware],

    // 3) Зберегти або оновити бота (з живим getMe через Telegram Bot API)
    'POST /api/owner/telegram-centrum/bots/opslaan': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const b = p.body;
      const id = b.id && UUID_RE.test(String(b.id)) ? String(b.id) : null;
      const naam = kort(b.naam, 120);
      if (!naam) return error('TG_BOT_NAAM_VEREIST', 400);
      const ruwToken = typeof b.token === 'string' ? b.token.trim() : '';
      const aiAgentSlug: AgentSlug = isAgentSlug(b.aiAgentSlug) ? b.aiAgentSlug : 'antigravity';
      const autonoomModus: TgAutonoomModus = (MODI as readonly string[]).includes(String(b.autonoomModus))
        ? (b.autonoomModus as TgAutonoomModus)
        : 'assistent';
      const toegestaneTgUserIds = Array.isArray(b.toegestaneTgUserIds)
        ? b.toegestaneTgUserIds.map((x) => kort(x, 24)).filter((x) => /^\d{4,20}$/.test(x)).slice(0, 30)
        : [];
      const toegestaneConnectors = Array.isArray(b.toegestaneConnectors)
        ? b.toegestaneConnectors.map((x) => kort(x, 60)).filter(Boolean).slice(0, 60)
        : [];
      const systeemPrompt = kort(b.systeemPrompt, 4000);
      const actief = b.actief !== false;

      if (geheimenIn(systeemPrompt)) return error('TG_BOT_PROMPT_GEHEIM_GEWEIGERD', 400);

      let botUsername = kort(b.botUsername, 64);
      let botTgId = kort(b.botTgId, 24);
      if (ruwToken) {
        if (!BOT_TOKEN_RE.test(ruwToken)) return error('TG_BOT_TOKEN_ONGELDIG', 400);
        if (b.controleerLive !== false) {
          const me = await roepTelegramBotApi<{ id?: number; username?: string }>(ruwToken, 'getMe').catch((err) => err as Error);
          if (me instanceof Error) return error(me.message, 400);
          if (me.username) botUsername = me.username;
          if (me.id) botTgId = String(me.id);
        }
      }

      const opgeslagen = await inLade(p.lade, async (q) => {
        if (id) {
          const curRes = await q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, id]);
          const cur = curRes.rows[0] as Record<string, unknown> | undefined;
          if (!cur) return null;
          const sleutel = String(cur.bot_sleutel);
          const tokenEnvelop = ruwToken
            ? verzegelBotWaarde(p.lade.userId, sleutel, 'token', ruwToken)
            : String(cur.token_envelop);
          const upd = await q(
            `UPDATE app.tg_centrum_bots
                SET naam = $3,
                    bot_username = COALESCE(NULLIF($4, ''), bot_username),
                    bot_tg_id = COALESCE(NULLIF($5, ''), bot_tg_id),
                    token_envelop = $6,
                    ai_agent_slug = $7,
                    autonoom_modus = $8,
                    toegestane_tg_user_ids = $9::text[],
                    toegestane_connectors = $10::text[],
                    systeem_prompt = $11,
                    actief = $12,
                    bijgewerkt_op = now()
              WHERE ${LADE_WAAR} AND id = $13
              RETURNING *`,
            [
              p.lade.userId, p.lade.ruimte, naam, botUsername, botTgId, tokenEnvelop,
              aiAgentSlug, autonoomModus, toegestaneTgUserIds, toegestaneConnectors,
              systeemPrompt, actief, id,
            ],
          );
          return upd.rows[0] ? rijNaarBot(upd.rows[0], p.lade.userId) : null;
        }

        if (!ruwToken) throw new Error('TG_BOT_TOKEN_VEREIST');
        const sleutelBase = kort(b.botSleutel, 32).toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const botSleutel = BOT_SLEUTEL_RE.test(sleutelBase) ? sleutelBase : `tg_${randomBytes(6).toString('hex')}`;
        const webhookGeheim = randomBytes(24).toString('base64url');
        const tokenEnvelop = verzegelBotWaarde(p.lade.userId, botSleutel, 'token', ruwToken);
        const webhookEnvelop = verzegelBotWaarde(p.lade.userId, botSleutel, 'webhook', webhookGeheim);
        const ins = await q(
          `INSERT INTO app.tg_centrum_bots (
             user_id, ruimte, bot_sleutel, naam, bot_username, bot_tg_id,
             token_envelop, webhook_geheim_envelop, ai_agent_slug, autonoom_modus,
             toegestane_tg_user_ids, toegestane_connectors, systeem_prompt, actief
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text[], $12::text[], $13, $14)
           RETURNING *`,
          [
            p.lade.userId, p.lade.ruimte, botSleutel, naam, botUsername, botTgId,
            tokenEnvelop, webhookEnvelop, aiAgentSlug, autonoomModus,
            toegestaneTgUserIds, toegestaneConnectors, systeemPrompt, actief,
          ],
        );
        return rijNaarBot(ins.rows[0], p.lade.userId);
      }).catch((e) => e as Error);

      if (opgeslagen instanceof Error) return error(opgeslagen.message, 400);
      if (!opgeslagen) return error('TG_BOT_NIET_GEVONDEN', 404);
      await auditToevoegen({
        ownerId: p.user.id, actorId: p.user.id, action: 'owner.telegram-centrum.bot.opslaan', type: 'ai', result: 'success',
        details: { botId: opgeslagen.id, agentSlug: opgeslagen.aiAgentSlug, modus: opgeslagen.autonoomModus, ruimte: p.lade.ruimte },
      }).catch(() => undefined);
      return json({ bot: opgeslagen, webhookUrl: `${aiOrigin()}/api/telegram-centrum/webhook/${opgeslagen.botSleutel}` });
    }) as RouterMiddleware],

    // 4) Увімкнути або вимкнути webhook бота
    'POST /api/owner/telegram-centrum/bots/webhook': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const botId = String(p.body.botId ?? '');
      const actief = p.body.actief !== false;
      if (!UUID_RE.test(botId)) return error('TG_BOT_ID_ONGELDIG', 400);

      const rij = await inLade(p.lade, async (q) => {
        const r = await q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, botId]);
        return r.rows[0] as Record<string, unknown> | undefined;
      });
      if (!rij) return error('TG_BOT_NIET_GEVONDEN', 404);

      const sleutel = String(rij.bot_sleutel);
      const token = openBotWaarde(p.lade.userId, sleutel, 'token', String(rij.token_envelop));
      const webhookGeheim = openBotWaarde(p.lade.userId, sleutel, 'webhook', String(rij.webhook_geheim_envelop));
      const webhookUrl = `${aiOrigin()}/api/telegram-centrum/webhook/${sleutel}`;

      if (actief) {
        await roepTelegramBotApi(token, 'setWebhook', {
          url: webhookUrl,
          secret_token: webhookGeheim,
          allowed_updates: ['message', 'edited_message', 'channel_post', 'callback_query'],
        });
      } else {
        await roepTelegramBotApi(token, 'deleteWebhook', { drop_pending_updates: false });
      }

      const updated = await inLade(p.lade, async (q) => {
        const u = await q(
          `UPDATE app.tg_centrum_bots SET webhook_actief = $3, laatste_fout = '', bijgewerkt_op = now()
            WHERE ${LADE_WAAR} AND id = $4 RETURNING *`,
          [p.lade.userId, p.lade.ruimte, actief, botId],
        );
        return rijNaarBot(u.rows[0], p.lade.userId);
      });
      return json({ bot: updated, webhookUrl });
    }) as RouterMiddleware],

    // 5) Видалити бота
    'POST /api/owner/telegram-centrum/bots/verwijderen': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const id = String(p.body.id ?? '');
      if (!UUID_RE.test(id)) return error('TG_BOT_ID_ONGELDIG', 400);
      await inLade(p.lade, (q) => q(`DELETE FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, id]));
      return json({ ok: true, id });
    }) as RouterMiddleware],

    // 6) Підключити або оновити канал/групу/гілку (topic)
    'POST /api/owner/telegram-centrum/kanalen/opslaan': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const b = p.body;
      const id = b.id && UUID_RE.test(String(b.id)) ? String(b.id) : null;
      const linkOntleding = ontleedTelegramKanaalLink(b.chatId ?? b.link ?? '');
      if (!linkOntleding.geldig) return error('TG_KANAAL_ADRES_ONGELDIG', 400);

      const chatId = linkOntleding.chatId;
      const threadId = b.threadId != null && Number.isFinite(Number(b.threadId)) && Number(b.threadId) > 0
        ? Math.trunc(Number(b.threadId))
        : linkOntleding.threadId;
      const titel = kort(b.titel, 140) || linkOntleding.chatId;
      const botId = b.botId && UUID_RE.test(String(b.botId)) ? String(b.botId) : null;
      const soort: TgKanaalSoort = (KANAAL_SOORTEN as readonly string[]).includes(String(b.soort))
        ? (b.soort as TgKanaalSoort)
        : linkOntleding.soort;
      const rol: TgKanaalRol = (KANAAL_ROLLEN as readonly string[]).includes(String(b.rol))
        ? (b.rol as TgKanaalRol)
        : 'gemengd';
      const rssBronnen = Array.isArray(b.rssBronnen)
        ? b.rssBronnen.map((x) => kort(x, 400)).filter((u) => /^https:\/\//i.test(u)).slice(0, 15)
        : [];
      const digestCron = kort(b.digestCron, 40);

      const opgeslagen = await inLade(p.lade, async (q) => {
        if (id) {
          const u = await q(
            `UPDATE app.tg_centrum_kanalen
                SET bot_id = $3, titel = $4, chat_id = $5, thread_id = $6, chat_username = $7,
                    uitnodig_link = $8, soort = $9, rol = $10,
                    auto_sync_taken = $11, auto_ai_antwoord = $12, auto_nieuws_radar = $13,
                    digest_cron = $14, rss_bronnen = $15::text[], bijgewerkt_op = now()
              WHERE ${LADE_WAAR} AND id = $16 RETURNING *`,
            [
              p.lade.userId, p.lade.ruimte, botId, titel, chatId, threadId, linkOntleding.chatUsername,
              kort(b.uitnodigLink || linkOntleding.publiekeUrl, 300), soort, rol,
              b.autoSyncTaken !== false, b.autoAiAntwoord !== false, b.autoNieuwsRadar === true,
              digestCron, rssBronnen, id,
            ],
          );
          return u.rows[0] ? rijNaarKanaal(u.rows[0]) : null;
        }
        const ins = await q(
          `INSERT INTO app.tg_centrum_kanalen (
             user_id, ruimte, bot_id, titel, chat_id, thread_id, chat_username, uitnodig_link,
             soort, rol, auto_sync_taken, auto_ai_antwoord, auto_nieuws_radar, digest_cron, rss_bronnen
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::text[])
           RETURNING *`,
          [
            p.lade.userId, p.lade.ruimte, botId, titel, chatId, threadId, linkOntleding.chatUsername,
            kort(b.uitnodigLink || linkOntleding.publiekeUrl, 300), soort, rol,
            b.autoSyncTaken !== false, b.autoAiAntwoord !== false, b.autoNieuwsRadar === true,
            digestCron, rssBronnen,
          ],
        );
        return rijNaarKanaal(ins.rows[0]);
      });

      if (!opgeslagen) return error('TG_KANAAL_NIET_GEVONDEN', 404);
      return json({ kanaal: opgeslagen });
    }) as RouterMiddleware],

    'POST /api/owner/telegram-centrum/kanalen/verwijderen': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const id = String(p.body.id ?? '');
      if (!UUID_RE.test(id)) return error('TG_KANAAL_ID_ONGELDIG', 400);
      await inLade(p.lade, (q) => q(`DELETE FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, id]));
      return json({ ok: true, id });
    }) as RouterMiddleware],

    // 7) Ідеї, задачі, чеклисти, публікації
    'POST /api/owner/telegram-centrum/items/opslaan': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const b = p.body;
      const id = b.id && UUID_RE.test(String(b.id)) ? String(b.id) : null;
      const titel = kort(b.titel, 240);
      const inhoud = String(b.inhoud ?? '').trim().slice(0, 12_000);
      if (!titel) return error('TG_ITEM_TITEL_VEREIST', 400);
      if (geheimenIn(titel) || geheimenIn(inhoud)) return error('TG_ITEM_GEHEIM_GEWEIGERD', 400);

      const soort: TgItemSoort = (ITEM_SOORTEN as readonly string[]).includes(String(b.soort)) ? (b.soort as TgItemSoort) : 'idee';
      const status: TgItemStatus = (ITEM_STATUSSEN as readonly string[]).includes(String(b.status)) ? (b.status as TgItemStatus) : 'open';
      const prioriteit: TgItemPrioriteit = (ITEM_PRIORITEITEN as readonly string[]).includes(String(b.prioriteit)) ? (b.prioriteit as TgItemPrioriteit) : 'normaal';
      const checklist = checklistSchoon(b.checklist);
      const tags = Array.isArray(b.tags) ? b.tags.map((t) => kort(t, 40).toLowerCase()).filter(Boolean).slice(0, 12) : [];
      const kanaalId = b.kanaalId && UUID_RE.test(String(b.kanaalId)) ? String(b.kanaalId) : null;
      const geplandOp = typeof b.geplandOp === 'string' && b.geplandOp.trim() ? new Date(b.geplandOp).toISOString() : null;

      let chatId = kort(b.tgChatId, 80);
      let threadId = b.tgThreadId != null && Number.isFinite(Number(b.tgThreadId)) ? Number(b.tgThreadId) : null;

      const opgeslagen = await inLade(p.lade, async (q) => {
        if (kanaalId && !chatId) {
          const k = await q(`SELECT chat_id, thread_id FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, kanaalId]);
          if (k.rows[0]) {
            chatId = String(k.rows[0].chat_id);
            threadId = k.rows[0].thread_id != null ? Number(k.rows[0].thread_id) : null;
          }
        }
        if (id) {
          const u = await q(
            `UPDATE app.tg_centrum_items
                SET kanaal_id = $3, soort = $4, status = $5, prioriteit = $6,
                    titel = $7, inhoud = $8, checklist_json = $9::jsonb, tags = $10::text[],
                    tg_chat_id = COALESCE(NULLIF($11, ''), tg_chat_id),
                    tg_thread_id = COALESCE($12, tg_thread_id),
                    gepland_op = $13::timestamptz,
                    bijgewerkt_op = now()
              WHERE ${LADE_WAAR} AND id = $14 RETURNING *`,
            [
              p.lade.userId, p.lade.ruimte, kanaalId, soort, status, prioriteit,
              titel, inhoud, JSON.stringify(checklist), tags, chatId, threadId, geplandOp, id,
            ],
          );
          return u.rows[0] ? rijNaarItem(u.rows[0]) : null;
        }
        const ins = await q(
          `INSERT INTO app.tg_centrum_items (
             user_id, ruimte, kanaal_id, soort, status, prioriteit, titel, inhoud,
             checklist_json, tags, tg_chat_id, tg_thread_id, gepland_op
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::text[], $11, $12, $13::timestamptz)
           RETURNING *`,
          [
            p.lade.userId, p.lade.ruimte, kanaalId, soort, status, prioriteit,
            titel, inhoud, JSON.stringify(checklist), tags, chatId, threadId, geplandOp,
          ],
        );
        return rijNaarItem(ins.rows[0]);
      });

      if (!opgeslagen) return error('TG_ITEM_NIET_GEVONDEN', 404);
      if (b.syncTaken === true || opgeslagen.soort === 'taak' || opgeslagen.soort === 'checklist') {
        const uri = await synchroniseerItemNaarTakenEnNotities(p.lade, opgeslagen, id ? 'bijwerken' : 'aanmaken');
        await inLade(p.lade, (q) => q(`UPDATE app.tg_centrum_items SET gekoppelde_taak_uri = $3 WHERE ${LADE_WAAR} AND id = $4`, [p.lade.userId, p.lade.ruimte, uri, opgeslagen.id]));
        opgeslagen.gekoppeldeTaakUri = uri;
      }
      if (b.ookAlsNotitie === true) {
        await notitieMaken(p.lade, {
          titel: opgeslagen.titel,
          inhoud: opgeslagen.checklist.length
            ? `${opgeslagen.inhoud}\n\n${opgeslagen.checklist.map((c) => `- [${c.klaar ? 'x' : ' '}] ${c.tekst}`).join('\n')}`
            : opgeslagen.inhoud || opgeslagen.titel,
          etiketten: [...new Set(['telegram', ...opgeslagen.tags])].slice(0, 8),
          soort: opgeslagen.checklist.length ? 'lijst' : 'tekst',
          kleur: 'geen',
          mapId: null,
          vast: false,
        }, { auteur: p.user.email || p.user.id }).catch(() => undefined);
      }
      return json({ item: opgeslagen });
    }) as RouterMiddleware],

    'POST /api/owner/telegram-centrum/items/status': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const id = String(p.body.id ?? '');
      if (!UUID_RE.test(id)) return error('TG_ITEM_ID_ONGELDIG', 400);
      const item = await inLade(p.lade, async (q) => {
        const curRes = await q(`SELECT * FROM app.tg_centrum_items WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, id]);
        if (!curRes.rows[0]) return null;
        const cur = rijNaarItem(curRes.rows[0]);
        const nieuwChecklist = Array.isArray(p.body.checklist)
          ? checklistSchoon(p.body.checklist)
          : p.body.togglePuntId
            ? cur.checklist.map((c) => (c.id === String(p.body.togglePuntId) ? { ...c, klaar: !c.klaar, bijgewerktOp: new Date().toISOString() } : c))
            : cur.checklist;
        let nieuwStatus: TgItemStatus = (ITEM_STATUSSEN as readonly string[]).includes(String(p.body.status))
          ? (p.body.status as TgItemStatus)
          : cur.status;
        if (!p.body.status && nieuwChecklist.length > 0 && nieuwChecklist.every((c) => c.klaar)) {
          nieuwStatus = 'afgerond';
        }
        const upd = await q(
          `UPDATE app.tg_centrum_items
              SET status = $3, checklist_json = $4::jsonb, bijgewerkt_op = now()
            WHERE ${LADE_WAAR} AND id = $5 RETURNING *`,
          [p.lade.userId, p.lade.ruimte, nieuwStatus, JSON.stringify(nieuwChecklist), id],
        );
        return rijNaarItem(upd.rows[0]);
      });
      if (!item) return error('TG_ITEM_NIET_GEVONDEN', 404);
      await synchroniseerItemNaarTakenEnNotities(p.lade, item, 'bijwerken');
      // Двостороннє оновлення повідомлення в Telegram, якщо воно вже опубліковане
      if (item.tgChatId && item.tgMessageId) {
        const botRij = await inLade(p.lade, async (q) => {
          const r = await q(
            `SELECT b.bot_sleutel, b.token_envelop
               FROM app.tg_centrum_bots b
               LEFT JOIN app.tg_centrum_kanalen k ON k.bot_id = b.id
              WHERE b.user_id = $1 AND b.ruimte = $2 AND b.actief = true AND (k.chat_id = $3 OR k.id IS NULL)
              ORDER BY (k.chat_id = $3) DESC NULLS LAST, b.bijgewerkt_op DESC LIMIT 1`,
            [p.lade.userId, p.lade.ruimte, item.tgChatId],
          );
          return r.rows[0] as Record<string, unknown> | undefined;
        });
        if (botRij) {
          const token = openBotWaarde(p.lade.userId, String(botRij.bot_sleutel), 'token', String(botRij.token_envelop));
          await roepTelegramBotApi(token, 'editMessageText', {
            chat_id: item.tgChatId,
            message_id: item.tgMessageId,
            text: formatteerTelegramChecklistBericht(item),
            parse_mode: 'HTML',
          }).catch(() => undefined);
        }
      }
      return json({ item });
    }) as RouterMiddleware],

    'POST /api/owner/telegram-centrum/items/publiceer': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const itemId = String(p.body.itemId ?? '');
      const kanaalId = p.body.kanaalId && UUID_RE.test(String(p.body.kanaalId)) ? String(p.body.kanaalId) : null;
      if (!UUID_RE.test(itemId)) return error('TG_ITEM_ID_ONGELDIG', 400);

      const data = await inLade(p.lade, async (q) => {
        const iRes = await q(`SELECT * FROM app.tg_centrum_items WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, itemId]);
        if (!iRes.rows[0]) return { fout: 'TG_ITEM_NIET_GEVONDEN' as const };
        const item = rijNaarItem(iRes.rows[0]);
        const doelKanaalId = kanaalId || item.kanaalId;
        const kRes = doelKanaalId
          ? await q(`SELECT * FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, doelKanaalId])
          : await q(`SELECT * FROM app.tg_centrum_kanalen WHERE ${LADE_WAAR} AND bot_id IS NOT NULL ORDER BY bijgewerkt_op DESC LIMIT 1`, [p.lade.userId, p.lade.ruimte]);
        const kanaal = kRes.rows[0] ? rijNaarKanaal(kRes.rows[0]) : null;
        const targetChatId = kanaal?.chatId || item.tgChatId;
        const targetThreadId = kanaal?.threadId ?? item.tgThreadId;
        if (!targetChatId) return { fout: 'TG_KANAAL_ONTBREEKT' as const };
        const bRes = kanaal?.botId
          ? await q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND id = $3 AND actief = true`, [p.lade.userId, p.lade.ruimte, String(kanaal.botId)])
          : await q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND actief = true ORDER BY bijgewerkt_op DESC LIMIT 1`, [p.lade.userId, p.lade.ruimte]);
        if (!bRes.rows[0]) return { fout: 'TG_ACTIEVE_BOT_ONTBREEKT' as const };
        return { item, kanaal, targetChatId, targetThreadId, botRij: bRes.rows[0] as Record<string, unknown> };
      });
      if ('fout' in data && data.fout) return error(data.fout, 400);

      const token = openBotWaarde(p.lade.userId, String(data.botRij.bot_sleutel), 'token', String(data.botRij.token_envelop));
      const html = formatteerTelegramChecklistBericht(data.item);
      const sent = await roepTelegramBotApi<{ message_id?: number }>(token, 'sendMessage', {
        chat_id: data.targetChatId,
        ...(data.targetThreadId ? { message_thread_id: data.targetThreadId } : {}),
        text: html,
        parse_mode: 'HTML',
      });

      const bijgewerkt = await inLade(p.lade, async (q) => {
        const u = await q(
          `UPDATE app.tg_centrum_items
              SET kanaal_id = COALESCE($3, kanaal_id),
                  tg_chat_id = $4,
                  tg_thread_id = $5,
                  tg_message_id = COALESCE($6, tg_message_id),
                  status = CASE WHEN status = 'gepland' THEN 'gepubliceerd' ELSE status END,
                  gepubliceerd_op = now(),
                  bijgewerkt_op = now()
            WHERE ${LADE_WAAR} AND id = $7 RETURNING *`,
          [p.lade.userId, p.lade.ruimte, data.kanaal?.id ?? null, data.targetChatId, data.targetThreadId, sent?.message_id ?? null, data.item.id],
        );
        return rijNaarItem(u.rows[0]);
      });
      return json({ item: bijgewerkt, messageId: sent?.message_id ?? null });
    }) as RouterMiddleware],

    'POST /api/owner/telegram-centrum/items/verwijderen': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const id = String(p.body.id ?? '');
      if (!UUID_RE.test(id)) return error('TG_ITEM_ID_ONGELDIG', 400);
      await inLade(p.lade, (q) => q(`DELETE FROM app.tg_centrum_items WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, id]));
      return json({ ok: true, id });
    }) as RouterMiddleware],

    // 8) Імпорт 20 пунктів аудиту Telegram та експорт Markdown для GitHub
    'POST /api/owner/telegram-centrum/ideeen/importeer-audit': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const res = await importeerAuditItemsInCentrum(p.lade);
      return json({ ok: true, ...res, totaalAudit: TELEGRAM_IDEEEN_AUDIT_2026.length });
    }) as RouterMiddleware],

    'POST /api/owner/telegram-centrum/ideeen/export-markdown': [(async (raw) => {
      const p = await poort(raw, false);
      if ('fout' in p) return p.fout;
      const ov = await leesCentrumOverzicht(p.lade);
      const mdLijnen = [
        `# Телеграм-центр · Зведення ідей і задач (${p.lade.ruimte})`,
        ``,
        `Оновлено: ${new Date().toISOString()}`,
        ``,
        ...ov.items.map((it) => {
          const checks = it.checklist.map((c) => `  - [${c.klaar ? 'x' : ' '}] ${c.tekst}`).join('\n');
          return `## ${it.titel}\n- Тип: \`${it.soort}\` · Стан: \`${it.status}\` · Пріоритет: \`${it.prioriteit}\`${it.bronUrl ? `\n- Джерело: ${it.bronUrl}` : ''}\n\n${it.inhoud}${checks ? `\n\n${checks}` : ''}\n`;
        }),
      ];
      return json({ filename: `telegram-centrum-${p.lade.ruimte}.md`, markdown: mdLijnen.join('\n') });
    }) as RouterMiddleware],

    // 9) Пряме виконання команди автономним ШІ-ботом із навичками й конекторами
    'POST /api/owner/telegram-centrum/ai/opdracht': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const vraag = kort(p.body.vraag, 6000);
      if (!vraag) return error('TG_AI_VRAAG_VEREIST', 400);
      const botId = p.body.botId && UUID_RE.test(String(p.body.botId)) ? String(p.body.botId) : null;
      let botMeta: { agentSlug: AgentSlug; systeemPrompt: string; toegestaneConnectors: string[] } | undefined;
      if (botId) {
        const br = await inLade(p.lade, async (q) => (await q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND id = $3`, [p.lade.userId, p.lade.ruimte, botId])).rows[0]);
        if (br) {
          botMeta = {
            agentSlug: isAgentSlug(br.ai_agent_slug) ? br.ai_agent_slug : 'antigravity',
            systeemPrompt: String(br.systeem_prompt ?? ''),
            toegestaneConnectors: Array.isArray(br.toegestane_connectors) ? br.toegestane_connectors.map(String) : [],
          };
        }
      }
      const uit = await voerAiAssistentVoorCentrumUit(p.lade, { bot: botMeta, vraag, contextTitel: kort(p.body.contextTitel, 120) });
      return json(uit);
    }) as RouterMiddleware],

    // 10) Радар новин (RSS + відкриті t.me/s/<канал> стрічки) і перетворення у ідею/задачу/публікацію
    'POST /api/owner/telegram-centrum/nieuws/ververs': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const customUrls = Array.isArray(p.body.urls)
        ? p.body.urls.map((u) => kort(u, 400)).filter((u) => /^https:\/\//i.test(u)).slice(0, 8)
        : [];
      const trefwoorden = Array.isArray(p.body.trefwoorden)
        ? p.body.trefwoorden.map((t) => kort(t, 40)).filter(Boolean).slice(0, 12)
        : [];
      const teChecken = customUrls.length > 0
        ? customUrls.map((url) => ({ id: 'custom', naam: url, url }))
        : STANDAARD_NIEUWS_BRONNEN.slice(0, 4);

      const nieuwItems: TgCentrumItem[] = [];
      const fouten: string[] = [];
      for (const bron of teChecken) {
        try {
          const tekst = await haalVeiligeOpenbareTekst(bron.url);
          const geparseerd = ontleedNieuwsFeedTekst(bron.url, tekst).slice(0, 6);
          for (const art of geparseerd) {
            const rel = berekenNieuwsRelevantie(art.titel, art.samenvatting, trefwoorden);
            const opgesl = await inLade(p.lade, async (q) => {
              const dup = await q(`SELECT id FROM app.tg_centrum_items WHERE ${LADE_WAAR} AND bron_url = $3 LIMIT 1`, [p.lade.userId, p.lade.ruimte, art.url]);
              if (dup.rows.length > 0) return null;
              const ins = await q(
                `INSERT INTO app.tg_centrum_items (
                   user_id, ruimte, soort, status, prioriteit, titel, inhoud, tags,
                   bron_url, relevantie_score, ai_samenvatting
                 ) VALUES ($1, $2, 'nieuws', 'open', $3, $4, $5, $6::text[], $7, $8, $9)
                 RETURNING *`,
                [
                  p.lade.userId, p.lade.ruimte, rel.score >= 70 ? 'hoog' : 'normaal',
                  art.titel, art.samenvatting, rel.tags, art.url, rel.score,
                  `Релевантність ${rel.score}% (${rel.tags.join(', ') || 'загальна'}). Джерело: ${bron.naam}`,
                ],
              );
              return rijNaarItem(ins.rows[0]);
            });
            if (opgesl) nieuwItems.push(opgesl);
          }
        } catch (err) {
          fouten.push(`${bron.naam}: ${(err as Error).message}`);
        }
      }
      return json({ toegevoegd: nieuwItems.length, items: nieuwItems, fouten });
    }) as RouterMiddleware],

    'POST /api/owner/telegram-centrum/nieuws/omzetten': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const itemId = String(p.body.itemId ?? '');
      const doelSoort: TgItemSoort = p.body.doelSoort === 'taak' || p.body.doelSoort === 'publicatie' ? p.body.doelSoort : 'idee';
      if (!UUID_RE.test(itemId)) return error('TG_ITEM_ID_ONGELDIG', 400);
      const bijgewerkt = await inLade(p.lade, async (q) => {
        const u = await q(
          `UPDATE app.tg_centrum_items
              SET soort = $3, status = 'open', bijgewerkt_op = now()
            WHERE ${LADE_WAAR} AND id = $4 RETURNING *`,
          [p.lade.userId, p.lade.ruimte, doelSoort, itemId],
        );
        return u.rows[0] ? rijNaarItem(u.rows[0]) : null;
      });
      if (!bijgewerkt) return error('TG_ITEM_NIET_GEVONDEN', 404);
      if (doelSoort === 'taak') {
        const uri = await synchroniseerItemNaarTakenEnNotities(p.lade, bijgewerkt, 'aanmaken');
        bijgewerkt.gekoppeldeTaakUri = uri;
      }
      return json({ item: bijgewerkt });
    }) as RouterMiddleware],

    // 11) Зведення прогалин і миттєва відправка звіту в Telegram-канал
    'POST /api/owner/telegram-centrum/rapport/nu': [(async (raw) => {
      const p = await poort(raw, true);
      if ('fout' in p) return p.fout;
      const ov = await leesCentrumOverzicht(p.lade);
      const rapportTekst = [
        `<b>📊 Зведення Телеграм-центру Mijn Ruimte (${p.lade.ruimte})</b>`,
        `• Ботів: ${ov.bots.length} | Каналів і гілок: ${ov.kanalen.length}`,
        `• Активних задач/ідей: ${ov.items.filter((i) => i.status === 'open' || i.status === 'in_uitvoering').length} | Завершено: ${ov.items.filter((i) => i.status === 'afgerond').length}`,
        `• Аудит 20 пунктів: ✅ ${ov.auditAantal.afgerond} · 🟡 ${ov.auditAantal.deels} · ⬜ ${ov.auditAantal.open}`,
        `• Виявлені прогалини: ${ov.hiaten.length}`,
        ...ov.hiaten.slice(0, 5).map((h) => `  - <b>${h.titelUk}</b>: ${h.aanbevolenActieUk}`),
      ].join('\n');

      let verzonden = false;
      const kanaalId = p.body.kanaalId && UUID_RE.test(String(p.body.kanaalId)) ? String(p.body.kanaalId) : null;
      const doelKanaal = kanaalId ? ov.kanalen.find((k) => k.id === kanaalId) : ov.kanalen.find((k) => k.botId);
      if (doelKanaal && doelKanaal.botId) {
        const bRij = await inLade(p.lade, async (q) => (await q(`SELECT * FROM app.tg_centrum_bots WHERE ${LADE_WAAR} AND id = $3 AND actief = true`, [p.lade.userId, p.lade.ruimte, doelKanaal.botId])).rows[0]);
        if (bRij) {
          const token = openBotWaarde(p.lade.userId, String(bRij.bot_sleutel), 'token', String(bRij.token_envelop));
          await roepTelegramBotApi(token, 'sendMessage', {
            chat_id: doelKanaal.chatId,
            ...(doelKanaal.threadId ? { message_thread_id: doelKanaal.threadId } : {}),
            text: rapportTekst,
            parse_mode: 'HTML',
          });
          verzonden = true;
        }
      }
      return json({ ok: true, verzonden, rapportTekst, hiaten: ov.hiaten });
    }) as RouterMiddleware],
  };
}
