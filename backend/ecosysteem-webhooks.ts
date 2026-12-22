/**
 * Вхідні й вихідні HMAC-SHA256 вебвиклики (`app.api_webhooks`, міграція 0366) та воркер доставки `ecosysteemBusCron`.
 * Усі таємниці вебвикликів зберігаються в `geheim_envelop` (AES-256-GCM, AAD = [userId, ruimte, id]);
 * вихідна доставка перевіряється через `veilige-fetch` (`pinnedFetch`, захист від SSRF) і має експоненційний backoff.
 *
 * Inkomende en uitgaande HMAC-SHA256 webhooks + cron-werker `ecosysteemBusCron`.
 */
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { error, json, rateLimit } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { envSleutelBeschikbaar, openWithEnvKey, sealWithEnvKey } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import { veiligeWebUrl } from '../shared/adres-controle';
import type { EcosysteemRuimte } from '../shared/ecosysteem-uri';
import { ipv6Groepen } from '../shared/extern-bureaublad';
import { inLade } from './ecosysteem-koppelingen';
import {
  claimVolgendeGebeurtenissen,
  GebeurtenisFout,
  markeerGebeurtenisAfgeleverd,
  markeerGebeurtenisMislukt,
  publiceerGebeurtenis,
  ruimVerlopenIdempotentieOp,
  type EcosysteemGebeurtenisRij,
  type EcosysteemQueryFn,
} from './ecosysteem-gebeurtenissen';
import { gegevensLade } from './ruimte-scheiding';
import { pinnedFetch, privateAddress } from './veilig-ophalen';

export const API_SCHRIJF_EN_WEBHOOKS_VLAG = 'api-v1-schrijf-en-webhooks-v1';
export const WEBHOOK_SIGNATURE_HEADER = 'X-MijnRuimte-Signature';
export const WEBHOOK_REPLAY_VENSTER_SEC = 300;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SessionAuth =
  | { user: { id: string; status: string; role?: string | null; email?: string }; service: string }
  | { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionAuth>;

let vlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;
export function zetApiSchrijfEnWebhooksVlagVoorTest(fn: ((userId: string) => Promise<boolean> | boolean) | null): void {
  vlagOverride = fn;
}

export async function isApiSchrijfEnWebhooksAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (vlagOverride) {
    try {
      return Boolean(await vlagOverride(userId));
    } catch {
      return false;
    }
  }
  try {
    const { berekenen } = await import('./vlaggen');
    return (await berekenen({ id: userId } as never, [API_SCHRIJF_EN_WEBHOOKS_VLAG]))[0]?.value === true;
  } catch {
    return false;
  }
}

export const webhookSleutelNaam = (): string =>
  envSleutelBeschikbaar('API_WEBHOOK_SLEUTEL_V1') ? 'API_WEBHOOK_SLEUTEL_V1' : 'TOTP_ENCRYPTION_KEY_V1';

const webhookAad = (userId: string, ruimte: EcosysteemRuimte, webhookId: string) =>
  JSON.stringify(['api-webhooks', userId, ruimte, webhookId]);

export function verzegelWebhookGeheim(userId: string, ruimte: EcosysteemRuimte, webhookId: string, geheim: string): string {
  return sealWithEnvKey(webhookSleutelNaam(), geheim, webhookAad(userId, ruimte, webhookId));
}

export function ontzegelWebhookGeheim(userId: string, ruimte: EcosysteemRuimte, webhookId: string, envelop: string): string {
  return openWithEnvKey(webhookSleutelNaam(), envelop, webhookAad(userId, ruimte, webhookId));
}

export function keurWebhookDoelUrl(raw: unknown): { ok: true; url: string } | { ok: false; code: string } {
  const veilig = veiligeWebUrl(raw, { max: 2000 });
  if (!veilig) return { ok: false, code: 'WEBHOOK_URL_ONGELDIG' };
  let parsed: URL;
  try {
    parsed = new URL(veilig);
  } catch {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG' };
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG' };
  }
  const literal = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.+$/, '');
  if (
    !literal ||
    literal === 'localhost' ||
    literal.endsWith('.localhost') ||
    literal.endsWith('.local') ||
    literal.endsWith('.internal')
  ) {
    return { ok: false, code: 'WEBHOOK_SSRF_GEWEIGERD' };
  }
  if ((isIP(literal) !== 0 || ipv6Groepen(literal) !== null) && privateAddress(literal)) {
    return { ok: false, code: 'WEBHOOK_SSRF_GEWEIGERD' };
  }
  return { ok: true, url: parsed.toString() };
}

// ---------------------------------------------------------------- HMAC-SHA256 підпис і перевірка

export function signeerWebhookPayload(geheim: string, timestampSec: number, bodyStr: string): string {
  const t = Math.floor(timestampSec);
  const sig = createHmac('sha256', geheim).update(`${t}.${bodyStr}`, 'utf8').digest('hex');
  return `t=${t},v1=${sig}`;
}

export function parseSignatureHeader(raw: unknown): { timestampSec: number; signatureHex: string } | null {
  const tekst = String(raw ?? '').trim();
  if (!tekst || tekst.length > 300) return null;
  let tVal = '';
  let v1Val = '';
  for (const deel of tekst.split(',')) {
    const eq = deel.indexOf('=');
    if (eq <= 0) continue;
    const k = deel.slice(0, eq).trim();
    const v = deel.slice(eq + 1).trim();
    if (k === 't') tVal = v;
    else if (k === 'v1') v1Val = v;
  }
  if (!/^\d{9,13}$/.test(tVal) || !/^[a-f0-9]{64}$/i.test(v1Val)) return null;
  const timestampSec = Number(tVal);
  if (!Number.isSafeInteger(timestampSec) || timestampSec <= 0) return null;
  return { timestampSec, signatureHex: v1Val.toLowerCase() };
}

export function verifieerWebhookSignature(
  geheim: string,
  signatureHeader: unknown,
  bodyStr: string,
  nowSec: number = Math.floor(Date.now() / 1000),
  maxSkewSec: number = WEBHOOK_REPLAY_VENSTER_SEC,
): { ok: true; timestampSec: number } | { ok: false; code: 'WEBHOOK_SIGNATURE_MISSING' | 'WEBHOOK_SIGNATURE_INVALID' | 'WEBHOOK_REPLAY_EXPIRED' } {
  if (!signatureHeader || typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    return { ok: false, code: 'WEBHOOK_SIGNATURE_MISSING' };
  }
  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) return { ok: false, code: 'WEBHOOK_SIGNATURE_INVALID' };
  if (Math.abs(Math.floor(nowSec) - parsed.timestampSec) > maxSkewSec) {
    return { ok: false, code: 'WEBHOOK_REPLAY_EXPIRED' };
  }
  const verwachtHex = createHmac('sha256', geheim)
    .update(`${parsed.timestampSec}.${bodyStr}`, 'utf8')
    .digest('hex');
  const a = Buffer.from(parsed.signatureHex, 'hex');
  const b = Buffer.from(verwachtHex, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, code: 'WEBHOOK_SIGNATURE_INVALID' };
  }
  return { ok: true, timestampSec: parsed.timestampSec };
}

// ---------------------------------------------------------------- Дані вебвикликів

export interface WebhookPubliek {
  id: string;
  ruimte: EcosysteemRuimte;
  richting: 'in' | 'uit';
  naam: string;
  doelUrl: string;
  gebeurtenissen: string[];
  actief: boolean;
  aangemaaktOp: string;
  ingebouwdInPad?: string;
}

interface WebhookIntern extends WebhookPubliek {
  userId: string;
  geheimEnvelop: string;
}

const naarWebhookPubliek = (r: Record<string, unknown>): WebhookPubliek => {
  const id = String(r.id);
  const richting = r.richting === 'in' ? 'in' : 'uit';
  return {
    id,
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    richting,
    naam: String(r.naam ?? ''),
    doelUrl: String(r.doel_url ?? ''),
    gebeurtenissen: Array.isArray(r.gebeurtenissen) ? r.gebeurtenissen.map(String) : [],
    actief: r.actief !== false,
    aangemaaktOp: r.aangemaakt_op instanceof Date ? r.aangemaakt_op.toISOString() : String(r.aangemaakt_op ?? ''),
    ...(richting === 'in' ? { ingebouwdInPad: `/api/v1/webhooks/in/${id}` } : {}),
  };
};

function normaliseerGebeurtenisFilter(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const uit: string[] = [];
  for (const item of raw.slice(0, 30)) {
    const s = String(item ?? '').trim().slice(0, 120);
    if (/^[a-z0-9*][a-z0-9._:*-]{0,119}$/i.test(s) && !uit.includes(s)) uit.push(s);
  }
  return uit;
}

export function webhookMatchtSoort(gebeurtenissen: readonly string[], soort: string): boolean {
  if (!gebeurtenissen.length) return true;
  for (const patroon of gebeurtenissen) {
    if (patroon === '*' || patroon === soort) return true;
    if (patroon.endsWith('.*')) {
      const prefix = patroon.slice(0, -1);
      if (soort.startsWith(prefix)) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- Вихідна доставка і cron

export type WebhookHaler = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; ok: boolean }>;

const standaardWebhookHaler: WebhookHaler = async (url, init) => {
  const res = await pinnedFetch(url, { method: init.method, headers: init.headers, body: init.body }, 10_000, 256 * 1024);
  return { status: res.status, ok: res.ok };
};

export async function leverUitgaandeGebeurtenis(
  gebeurtenis: EcosysteemGebeurtenisRij,
  webhook: WebhookIntern,
  opties: { haler?: WebhookHaler; nowSec?: number } = {},
): Promise<{ ok: boolean; status?: number; foutCode?: string }> {
  const urlCheck = keurWebhookDoelUrl(webhook.doelUrl);
  if (!urlCheck.ok) return { ok: false, foutCode: urlCheck.code };

  let geheim: string;
  try {
    geheim = ontzegelWebhookGeheim(webhook.userId, webhook.ruimte, webhook.id, webhook.geheimEnvelop);
  } catch {
    return { ok: false, foutCode: 'WEBHOOK_GEHEIM_ONLEESBAAR' };
  }

  const bodyObj = {
    id: gebeurtenis.id,
    soort: gebeurtenis.gebeurtenisSoort,
    ruimte: gebeurtenis.ruimte,
    bronDienst: gebeurtenis.bronDienst,
    bronUri: gebeurtenis.bronUri,
    ketenId: gebeurtenis.ketenId,
    diepte: gebeurtenis.diepte,
    aangemaaktOp: gebeurtenis.aangemaaktOp,
    payload: gebeurtenis.payload,
  };
  const bodyStr = JSON.stringify(bodyObj);
  const ts = Math.floor(opties.nowSec ?? Date.now() / 1000);
  const signature = signeerWebhookPayload(geheim, ts, bodyStr);
  const haler = opties.haler ?? standaardWebhookHaler;

  try {
    const res = await haler(urlCheck.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        [WEBHOOK_SIGNATURE_HEADER]: signature,
        'X-MijnRuimte-Event': gebeurtenis.gebeurtenisSoort,
        'X-MijnRuimte-Delivery': gebeurtenis.id,
      },
      body: bodyStr,
    });
    if (!res.ok) return { ok: false, status: res.status, foutCode: `HTTP_${res.status}` };
    return { ok: true, status: res.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'WEBHOOK_AFLEVERING_FOUT';
    return { ok: false, foutCode: msg.slice(0, 60) };
  }
}

export async function verwerkBusBatch(
  q: EcosysteemQueryFn,
  opties: { limiet?: number; haler?: WebhookHaler; vlagCheck?: (userId: string) => Promise<boolean> } = {},
): Promise<{ verwerkt: number; afgeleverd: number; mislukt: number; dood: number; idempotentieOpgeruimd: number }> {
  const idempotentieOpgeruimd = await ruimVerlopenIdempotentieOp(q);
  const gebeurtenissen = await claimVolgendeGebeurtenissen(q, opties.limiet ?? 25);
  let afgeleverd = 0;
  let mislukt = 0;
  let dood = 0;

  for (const ev of gebeurtenissen) {
    const vlagAan = opties.vlagCheck
      ? await opties.vlagCheck(ev.userId).catch(() => false)
      : await isApiSchrijfEnWebhooksAan(ev.userId);
    if (!vlagAan) {
      await markeerGebeurtenisMislukt(q, ev.id, ev.pogingen, 'VLAG_UIT');
      mislukt += 1;
      continue;
    }

    const hooksRes = await q(
      `SELECT id, user_id, ruimte, richting, naam, doel_url, gebeurtenissen, geheim_envelop, actief, aangemaakt_op
       FROM app.api_webhooks
       WHERE user_id = $1 AND ruimte = $2 AND richting = 'uit' AND actief = true`,
      [ev.userId, ev.ruimte],
    );
    const matchingHooks: WebhookIntern[] = (hooksRes.rows as Record<string, unknown>[])
      .map((r) => ({
        ...naarWebhookPubliek(r),
        userId: String(r.user_id),
        geheimEnvelop: String(r.geheim_envelop ?? ''),
      }))
      .filter((h) => webhookMatchtSoort(h.gebeurtenissen, ev.gebeurtenisSoort));

    if (!matchingHooks.length) {
      await markeerGebeurtenisAfgeleverd(q, ev.id);
      afgeleverd += 1;
      continue;
    }

    let eersteFout = '';
    for (const hook of matchingHooks) {
      const uit = await leverUitgaandeGebeurtenis(ev, hook, { haler: opties.haler });
      if (!uit.ok && !eersteFout) eersteFout = uit.foutCode || 'AFLEVERING_MISLUKT';
    }

    if (!eersteFout) {
      await markeerGebeurtenisAfgeleverd(q, ev.id);
      afgeleverd += 1;
      await auditToevoegen({
        ownerId: ev.userId,
        actorId: ev.userId,
        action: 'owner.ecosysteem.webhook.afgeleverd',
        type: 'integraties',
        result: 'success',
        details: { gebeurtenisId: ev.id, soort: ev.gebeurtenisSoort, ruimte: ev.ruimte, aantal: matchingHooks.length },
      }).catch(() => undefined);
    } else {
      const stand = await markeerGebeurtenisMislukt(q, ev.id, ev.pogingen, eersteFout);
      if (stand === 'dood') dood += 1;
      else mislukt += 1;
    }
  }

  return { verwerkt: gebeurtenissen.length, afgeleverd, mislukt, dood, idempotentieOpgeruimd };
}

/** Cron-обробник під системною роллю `mijnruimte_system`. */
export async function ecosysteemBusCron(event: Record<string, unknown> = {}): Promise<{ statusCode: number; body: string }> {
  const payload = (event.payload && typeof event.payload === 'object' ? event.payload : {}) as Record<string, unknown>;
  const limiet = Math.max(1, Math.min(100, Number(payload.batchLimit ?? payload.limiet ?? 25) || 25));
  const sys = getPool('systeem');
  const q: EcosysteemQueryFn = (sql, params = []) => sys.query(sql, params);
  const uitslag = await verwerkBusBatch(q, { limiet });
  return { statusCode: 200, body: JSON.stringify({ ok: true, ...uitslag }) };
}

// ---------------------------------------------------------------- Маршрути вебвикликів

const headerWaarde = (event: Record<string, unknown>, naam: string): string => {
  const headers = (event.headers || {}) as Record<string, unknown>;
  const doel = naam.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === doel) return String(v ?? '');
  }
  return '';
};

const rawBodyVan = (ctx: { body: unknown; event: Record<string, unknown> }): string => {
  const raw = ctx.event.body;
  if (typeof raw === 'string') return raw;
  if (ctx.body && typeof ctx.body === 'object') return JSON.stringify(ctx.body);
  return String(ctx.body ?? '');
};

export function createWebhookRoutes(
  requireSession: RequireSession,
  opties: {
    systeemQuery?: EcosysteemQueryFn;
    inLadeFn?: typeof inLade;
    vlagCheck?: (userId: string) => Promise<boolean>;
  } = {},
): Record<string, RouterMiddleware[]> {
  const sysQ: EcosysteemQueryFn = opties.systeemQuery ?? ((sql, params = []) => getPool('systeem').query(sql, params));
  const inLadeFn = opties.inLadeFn ?? inLade;
  const vlagAan = opties.vlagCheck ?? isApiSchrijfEnWebhooksAan;

  async function poort(ctx: { event: Record<string, unknown>; body: unknown }) {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || auth.user.status !== 'approved') {
      return { fout: error('OWNER_APPROVED_SESSION_REQUIRED', 403) };
    }
    if (!(await vlagAan(auth.user.id))) {
      return { fout: error('VLAG_UIT', 404) };
    }
    const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
    const tabContext = typeof body.tabContext === 'string' ? body.tabContext : null;
    const besluit = await gegevensLade({
      userId: auth.user.id,
      rol: auth.user.role ?? null,
      tabContext,
      dienst: 'ai',
    });
    if (!besluit.ok) {
      return { fout: json({ error: besluit.code, ruimte: 'technisch', uitleg: besluit.uitleg }, 403) };
    }
    return { auth, body, lade: besluit.lade };
  }

  return {
    'POST /api/owner/api-platform/webhooks/lijst': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const items = await inLade(p.lade, async (q) => {
        const res = await q(
          `SELECT id, user_id, ruimte, richting, naam, doel_url, gebeurtenissen, actief, aangemaakt_op
           FROM app.api_webhooks
           WHERE user_id = $1 AND ruimte = $2
           ORDER BY aangemaakt_op DESC LIMIT 50`,
          [p.lade.userId, p.lade.ruimte],
        );
        return res.rows.map(naarWebhookPubliek);
      });
      return json({ ok: true, ruimte: p.lade.ruimte, items });
    }) as RouterMiddleware],

    'POST /api/owner/api-platform/webhooks/aanmaken': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const rl = await rateLimit(`api-webhooks:${p.auth.user.id}`, 30, 3600);
      if (!rl.ok) return error('RATE_LIMITED', 429);

      const richting = p.body.richting === 'in' ? 'in' : p.body.richting === 'uit' ? 'uit' : null;
      if (!richting) return error('WEBHOOK_RICHTING_ONGELDIG', 400);
      const naam = String(p.body.naam ?? '').trim().slice(0, 120);
      if (!naam) return error('WEBHOOK_NAAM_VEREIST', 400);

      let doelUrl = '';
      if (richting === 'uit') {
        const check = keurWebhookDoelUrl(p.body.doelUrl ?? p.body.url);
        if (!check.ok) return error(check.code, 400);
        doelUrl = check.url;
      }

      const gebeurtenissen = normaliseerGebeurtenisFilter(p.body.gebeurtenissen);
      const id = randomUUID();
      const geheim = `mrwh_${randomBytes(32).toString('base64url')}`;
      let envelop: string;
      try {
        envelop = verzegelWebhookGeheim(p.lade.userId, p.lade.ruimte, id, geheim);
      } catch (err) {
        const code = err instanceof Error ? err.message : 'WEBHOOK_SLEUTEL_ONTBREEKT';
        return error(code, 503);
      }

      const item = await inLade(p.lade, async (q) => {
        const res = await q(
          `INSERT INTO app.api_webhooks (id, user_id, ruimte, richting, naam, doel_url, gebeurtenissen, geheim_envelop, actief)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::text[], $8, true)
           RETURNING id, user_id, ruimte, richting, naam, doel_url, gebeurtenissen, actief, aangemaakt_op`,
          [id, p.lade.userId, p.lade.ruimte, richting, naam, doelUrl, gebeurtenissen, envelop],
        );
        return naarWebhookPubliek(res.rows[0]);
      });

      await auditToevoegen({
        ownerId: p.auth.user.id,
        actorId: p.auth.user.id,
        action: 'owner.ecosysteem.webhook.aangemaakt',
        type: 'integraties',
        result: 'success',
        details: { webhookId: item.id, richting, ruimte: p.lade.ruimte },
      }).catch(() => undefined);

      return json({ ok: true, item, secret: geheim, shownOnce: true });
    }) as RouterMiddleware],

    'POST /api/owner/api-platform/webhooks/verwijderen': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const id = String(p.body.id ?? '').trim();
      if (!UUID_RE.test(id)) return error('WEBHOOK_ID_ONGELDIG', 400);
      const verwijderd = await inLade(p.lade, async (q) => {
        const res = await q(
          `DELETE FROM app.api_webhooks WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
          [id, p.lade.userId, p.lade.ruimte],
        );
        return res.rowCount ?? 0;
      });
      return json({ ok: true, verwijderd });
    }) as RouterMiddleware],

    'POST /api/v1/webhooks/in/:id': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown; params: Record<string, string> };
      const id = String(ctx.params?.id ?? '').trim();
      if (!UUID_RE.test(id)) return error('WEBHOOK_ID_ONGELDIG', 400);

      const found = await sysQ(
        `SELECT id, user_id, ruimte, richting, naam, gebeurtenissen, geheim_envelop, actief
         FROM app.api_webhooks WHERE id = $1::uuid AND richting = 'in' AND actief = true`,
        [id],
      );
      const row = found.rows[0] as Record<string, unknown> | undefined;
      if (!row) return error('WEBHOOK_ONBEKEND', 404);

      const userId = String(row.user_id);
      const ruimte: EcosysteemRuimte = row.ruimte === 'technisch' ? 'technisch' : 'prive';
      if (!(await vlagAan(userId))) return error('VLAG_UIT', 404);

      let geheim: string;
      try {
        geheim = ontzegelWebhookGeheim(userId, ruimte, id, String(row.geheim_envelop ?? ''));
      } catch {
        return error('WEBHOOK_GEHEIM_ONLEESBAAR', 503);
      }

      const rawBody = rawBodyVan(ctx);
      const sigHeader = headerWaarde(ctx.event, WEBHOOK_SIGNATURE_HEADER);
      const sigCheck = verifieerWebhookSignature(geheim, sigHeader, rawBody);
      if (!sigCheck.ok) return error(sigCheck.code, 401);

      const body = (ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body)
        ? ctx.body
        : {}) as Record<string, unknown>;
      const gebeurtenisSoort = String(body.soort ?? body.event ?? 'webhook.inkomend').trim().slice(0, 120);
      const toegestane = Array.isArray(row.gebeurtenissen) ? row.gebeurtenissen.map(String) : [];
      if (!webhookMatchtSoort(toegestane, gebeurtenisSoort)) {
        return error('WEBHOOK_GEBEURTENIS_NIET_TOEGESTAAN', 403);
      }

      const idempHeader = headerWaarde(ctx.event, 'idempotency-key') || headerWaarde(ctx.event, 'x-mijnruimte-delivery');
      let gebeurtenis;
      try {
        gebeurtenis = await inLadeFn({ userId, ruimte }, (q) =>
          publiceerGebeurtenis(q, {
            userId,
            ruimte,
            gebeurtenisSoort,
            bronDienst: 'webhook',
            bronUri: typeof body.bronUri === 'string' ? body.bronUri : '',
            payload: (body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
              ? body.payload as Record<string, unknown>
              : body),
            idempotentieSleutel: idempHeader ? `wh:${id}:${idempHeader}`.slice(0, 200) : undefined,
            ketenId: typeof body.ketenId === 'string' ? body.ketenId : undefined,
            diepte: typeof body.diepte === 'number' ? body.diepte : 0,
          }),
        );
      } catch (err) {
        if (err instanceof GebeurtenisFout) {
          return error(err.code, err.status);
        }
        return error('WEBHOOK_VERWERKING_MISLUKT', 500);
      }

      await auditToevoegen({
        ownerId: userId,
        actorId: userId,
        action: 'owner.ecosysteem.webhook.ontvangen',
        type: 'integraties',
        result: 'success',
        details: { webhookId: id, gebeurtenisId: gebeurtenis.id, soort: gebeurtenis.gebeurtenisSoort, ruimte },
      }).catch(() => undefined);

      return json({ ok: true, accepted: true, eventId: gebeurtenis.id, status: gebeurtenis.status }, 202);
    }) as RouterMiddleware],
  };
}
