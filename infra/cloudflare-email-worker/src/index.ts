// ADR-001 (Етап 2, §1.1–1.2): Cloudflare Worker для резервного профілю cloudflare_worker_email.
//   • Приймає лише підписані HMAC-SHA-256 запити від сервера (X-MR-Timestamp, X-MR-Signature).
//   • Доставляє листи ВИКЛЮЧНО на попередньо верифіковані адреси власника (VERIFIED_OWNER_EMAILS).
//   • Відхиляє будь-які спроби ін'єкції CRLF/NEL у заголовках та неканонічних відправників.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — модуль cloudflare:email доступний у середовищі виконання Cloudflare Workers
import { EmailMessage } from 'cloudflare:email';

export interface WorkerEnv {
  EMAIL_SEND: { send: (message: unknown) => Promise<void> };
  EMAIL_WORKER_HMAC_SECRET: string;
  VERIFIED_OWNER_EMAILS: string;
  ALLOWED_FROM_DOMAIN?: string;
}

const VERBODEN_KOP = /[\r\n\0\u0085\u2028\u2029]/;
const MAX_TIJD_AFWIJKING_S = 300;

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacHex(secret: string, payload: string): Promise<string> {
  const keyBytes = /^[0-9a-fA-F]{64,}$/.test(secret.trim()) && secret.trim().length % 2 === 0
    ? new Uint8Array(secret.trim().match(/.{2}/g)!.map((h) => parseInt(h, 16)))
    : new TextEncoder().encode(secret.trim());
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ ok: false, error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
    }
    if (!env.EMAIL_WORKER_HMAC_SECRET || env.EMAIL_WORKER_HMAC_SECRET.trim().length < 32) {
      return new Response(JSON.stringify({ ok: false, error: 'WORKER_SECRET_NOT_CONFIGURED' }), { status: 503 });
    }

    const ts = String(request.headers.get('X-MR-Timestamp') || '').trim();
    const sig = String(request.headers.get('X-MR-Signature') || '').trim().toLowerCase();
    const tsNum = Number(ts);
    const nowS = Math.floor(Date.now() / 1000);
    if (!/^[0-9]{10,13}$/.test(ts) || !Number.isFinite(tsNum) || Math.abs(nowS - tsNum) > MAX_TIJD_AFWIJKING_S) {
      return new Response(JSON.stringify({ ok: false, error: 'TIMESTAMP_OUT_OF_RANGE' }), { status: 401 });
    }

    const rawBody = await request.text();
    const expected = await computeHmacHex(env.EMAIL_WORKER_HMAC_SECRET, `${ts}.${rawBody}`);
    if (!timingSafeHexEqual(expected, sig)) {
      return new Response(JSON.stringify({ ok: false, error: 'INVALID_SIGNATURE' }), { status: 401 });
    }

    let payload: { from?: string; to?: string; subject?: string; rawMime?: string };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'INVALID_JSON' }), { status: 400 });
    }

    const from = String(payload.from || '').trim().toLowerCase();
    const to = String(payload.to || '').trim().toLowerCase();
    const subject = String(payload.subject || '').trim();
    const rawMime = String(payload.rawMime || '');

    if (!from || !to || !rawMime || VERBODEN_KOP.test(from) || VERBODEN_KOP.test(to) || VERBODEN_KOP.test(subject)) {
      return new Response(JSON.stringify({ ok: false, error: 'INVALID_HEADERS' }), { status: 400 });
    }

    const allowedDomain = String(env.ALLOWED_FROM_DOMAIN || 'bevestiging.id.tarasevych.com').trim().toLowerCase();
    if (!from.endsWith(`@${allowedDomain}`)) {
      return new Response(JSON.stringify({ ok: false, error: 'FROM_DOMAIN_NOT_ALLOWED' }), { status: 403 });
    }

    const allowedOwners = new Set(
      String(env.VERIFIED_OWNER_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    );
    if (!allowedOwners.has(to)) {
      return new Response(JSON.stringify({ ok: false, error: 'OWNER_VERIFIED_RECIPIENT_REQUIRED' }), { status: 403 });
    }

    const message = new EmailMessage(from, to, rawMime);
    await env.EMAIL_SEND.send(message);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  },
};
