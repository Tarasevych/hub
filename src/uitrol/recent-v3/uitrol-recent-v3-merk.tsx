// Канонічне малювання знаків брендів і джерел для блоку «Останні розгортання» (UITROL-008, REESTR-LOGO-001).
// Жодної вбудованої копії контуру логотипа — усі марки проходять винятково через єдиний реєстр src/merk/Merk.tsx,
// а узагальнені піктограми пристроїв і методів підтвердження — через канонічні компоненти lucide-react.

import {
  Clock,
  Cloud,
  Globe,
  KeyRound,
  Mail,
  Monitor,
  Music,
  RotateCcw,
  Server,
  ShieldCheck,
  Smartphone,
  Usb,
  Video,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Merk from '../../merk/Merk';
import { laadMerken, laadOfficieel, merkDef, merkSleutel, opMerken, type MerkDef } from '../../merk/merk-register';

const MERK_SLEUTEL_MAP: Readonly<Record<string, { slug: string; naam: string }>> = {
  github: { slug: 'github', naam: 'GitHub' },
  antigravity: { slug: 'antigravity', naam: 'Google Antigravity' },
  claude: { slug: 'claude', naam: 'Claude' },
  cursor: { slug: 'cursor', naam: 'Cursor' },
  gemini: { slug: 'gemini', naam: 'Google Gemini' },
  gpt: { slug: 'gpt', naam: 'ChatGPT' },
  codex: { slug: 'codex', naam: 'OpenAI Codex' },
  grok: { slug: 'grok', naam: 'Grok' },
  copilot: { slug: 'copilot', naam: 'GitHub Copilot' },
  mscopilot: { slug: 'mscopilot', naam: 'Microsoft Copilot' },
  autoclaw: { slug: 'autoclaw', naam: 'AutoClaw' },
  windsurf: { slug: 'windsurf', naam: 'Windsurf' },
  cline: { slug: 'cline', naam: 'Cline' },
  devin: { slug: 'devin', naam: 'Devin' },
  opencode: { slug: 'opencode', naam: 'OpenCode' },
  zcode: { slug: 'zcode', naam: 'ZCode' },
  google: { slug: 'googledrive', naam: 'Google Drive' },
  googledrive: { slug: 'googledrive', naam: 'Google Drive' },
  dropbox: { slug: 'dropbox', naam: 'Dropbox' },
  onedrive: { slug: 'microsoftonedrive', naam: 'Microsoft OneDrive' },
  icloud: { slug: 'icloud', naam: 'iCloud Drive' },
  windows: { slug: 'windows', naam: 'Windows' },
  apple: { slug: 'apple', naam: 'Apple' },
  android: { slug: 'android', naam: 'Android' },
  linux: { slug: 'ubuntu', naam: 'Ubuntu Linux' },
  passkey: { slug: 'passkey', naam: 'Passkey' },
  external: { slug: 'webhook', naam: 'Webhook / CI' },
  webhook: { slug: 'webhook', naam: 'Webhook' },
  telegram: { slug: 'telegram', naam: 'Telegram' },
  whatsapp: { slug: 'whatsapp', naam: 'WhatsApp' },
  slack: { slug: 'slack', naam: 'Slack' },
  teams: { slug: 'microsoftteams', naam: 'Microsoft Teams' },
  microsoftteams: { slug: 'microsoftteams', naam: 'Microsoft Teams' },
  discord: { slug: 'discord', naam: 'Discord' },
  signal: { slug: 'signal', naam: 'Signal' },
  youtube: { slug: 'youtube', naam: 'YouTube' },
  tiktok: { slug: 'tiktok', naam: 'TikTok' },
  instagram: { slug: 'instagram', naam: 'Instagram' },
  facebook: { slug: 'facebook', naam: 'Facebook' },
  vimeo: { slug: 'vimeo', naam: 'Vimeo' },
  twitch: { slug: 'twitch', naam: 'Twitch' },
  xvideo: { slug: 'x', naam: 'X' },
};

const GENERIEKE_APPARATEN: Readonly<Record<string, { bg: string; fg: string; Icon: LucideIcon }>> = {
  pc: { bg: '#1e293b', fg: '#f8fafc', Icon: Monitor },
  phone: { bg: '#0f766e', fg: '#ffffff', Icon: Smartphone },
  server: { bg: '#475569', fg: '#ffffff', Icon: Server },
  cloud: { bg: '#e0f2fe', fg: '#0284c7', Icon: Cloud },
  browser: { bg: '#2f6f73', fg: '#ffffff', Icon: Globe },
  video: { bg: '#2563eb', fg: '#ffffff', Icon: Video },
  audio: { bg: '#0d9488', fg: '#ffffff', Icon: Music },
  mail: { bg: '#0284c7', fg: '#ffffff', Icon: Mail },
  fido2: { bg: '#047857', fg: '#ffffff', Icon: Usb },
  totp: { bg: '#b45309', fg: '#ffffff', Icon: ShieldCheck },
  key: { bg: '#0f766e', fg: '#ffffff', Icon: KeyRound },
  auto_rb: { bg: '#c2410c', fg: '#ffffff', Icon: RotateCcw },
  rollback_m: { bg: '#6d28d9', fg: '#ffffff', Icon: RotateCcw },
  pending_m: { bg: '#475569', fg: '#ffffff', Icon: Clock },
  aborted_m: { bg: '#b91c1c', fg: '#ffffff', Icon: XCircle },
};

const MERK_MARKUP_CACHE = new Map<string, string>();
let merkLogosBelofte: Promise<void> | null = null;
let groteMerkTabel: Readonly<Record<string, readonly [string, string]>> | null = null;

function zoekMerkDef(slug: string, naam: string): MerkDef | null {
  const sleutel = merkSleutel(slug);
  const uitRegister = sleutel ? merkDef(sleutel) : null;
  if (uitRegister) return uitRegister;
  if (!groteMerkTabel) return null;
  const hit = (sleutel ? groteMerkTabel[sleutel] : undefined) ?? groteMerkTabel[slug];
  if (!hit) return null;
  return {
    naam,
    kleur: `#${hit[1]}`,
    d: hit[0],
    volgtTekst: /^[0-2][0-9a-f]{5}$/i.test(hit[1]),
  };
}

function isVoorlopigMerkMarkup(markup: string): boolean {
  return (
    markup.includes('data-merk="wacht"') ||
    markup.includes('data-merk="onbekend"') ||
    markup.includes('data-merk="neutraal"')
  );
}

export function voorlaadUitrolMerken(onUpdate?: () => void): () => void {
  let rafId = 0;
  let actief = true;
  const meldBijwerking = () => {
    MERK_MARKUP_CACHE.clear();
    if (!actief || !onUpdate) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (actief) onUpdate();
      });
    } else {
      onUpdate();
    }
  };

  void laadOfficieel();
  void laadMerken();
  if (!groteMerkTabel) {
    merkLogosBelofte ??= import('../../merk/merk-logos')
      .then((mod) => {
        groteMerkTabel = mod.LOGOS;
        meldBijwerking();
      })
      .catch(() => {
        merkLogosBelofte = null;
      });
  }

  const stop = opMerken(meldBijwerking);
  return () => {
    actief = false;
    if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
    }
    stop();
  };
}

export function renderMerkBadgeHtml(key: string, sizePx = 22): string {
  const k = String(key || 'github').toLowerCase();
  const cacheKey = `badge|${k}|${sizePx}`;
  const cached = MERK_MARKUP_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;

  const dev = GENERIEKE_APPARATEN[k];
  if (dev) {
    const sz = Math.max(11, Math.round(sizePx * 0.66));
    const icoonHtml = renderToStaticMarkup(
      createElement(dev.Icon, {
        size: sz,
        strokeWidth: 2.1,
        style: { width: `${sz}px`, height: `${sz}px`, display: 'block' },
      }),
    );
    const out =
      `<span class="inline-grid place-items-center rounded-md shrink-0 border border-black/15" style="width:${sizePx}px;height:${sizePx}px;background:${dev.bg};color:${dev.fg}" aria-hidden="true">` +
      icoonHtml +
      `</span>`;
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const m = MERK_SLEUTEL_MAP[k] ?? { slug: k, naam: key || 'GitHub' };
  const def = zoekMerkDef(m.slug, m.naam);
  const markup = renderToStaticMarkup(
    createElement(Merk, {
      def,
      merk: m.slug,
      naam: m.naam,
      maat: sizePx,
      vorm: 'tegel',
    }),
  );
  const out = `<span class="inline-flex items-center justify-center shrink-0" style="width:${sizePx}px;height:${sizePx}px" aria-hidden="true">${markup}</span>`;
  if (!isVoorlopigMerkMarkup(markup)) {
    MERK_MARKUP_CACHE.set(cacheKey, out);
  }
  return out;
}

const MONOCHROOM_DONKER_MERKEN = new Set(['github', 'cursor', 'apple', 'codex', 'xvideo', 'tiktok', 'grok']);

export function renderMerkGliefjeHtml(key: string, sizePx = 16): string {
  const k = String(key || 'github').toLowerCase();
  const cacheKey = `gliefje|${k}|${sizePx}`;
  const cached = MERK_MARKUP_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;

  const dev = GENERIEKE_APPARATEN[k];
  if (dev) {
    const out = renderToStaticMarkup(
      createElement(dev.Icon, {
        size: sizePx,
        strokeWidth: 2.1,
        style: { width: '100%', height: '100%', display: 'block' },
      }),
    );
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const m = MERK_SLEUTEL_MAP[k] ?? { slug: k, naam: key || 'GitHub' };
  const def = zoekMerkDef(m.slug, m.naam);
  const markup = renderToStaticMarkup(
    createElement(Merk, {
      def,
      merk: m.slug,
      naam: m.naam,
      maat: sizePx,
      vorm: 'gliefje',
    }),
  );
  const imgMatch = markup.match(/<img\b[^>]*\bsrc="([^"]+)"/i);
  if (imgMatch && imgMatch[1]) {
    const out = `<img src="${imgMatch[1]}" alt="" draggable="false" style="width:100%;height:100%;object-fit:contain;display:block" />`;
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const svgMatch = markup.match(/<svg[\s\S]*?<\/svg>/i);
  if (svgMatch) {
    let out = svgMatch[0]
      .replace(/\sstyle="[^"]*"/i, '')
      .replace(/<svg\b/i, '<svg width="100%" height="100%" style="width:100%;height:100%;display:block"');
    if (MONOCHROOM_DONKER_MERKEN.has(k)) {
      out = out.replace(/fill="#[0-2][0-9a-f]{5}"/gi, 'fill="currentColor"').replace(/fill="#000"/gi, 'fill="currentColor"');
    }
    if (!isVoorlopigMerkMarkup(markup)) {
      MERK_MARKUP_CACHE.set(cacheKey, out);
    }
    return out;
  }
  return markup;
}

export function renderMerkAvatarDataUri(key: string, accentHex?: string): string {
  const k = String(key || 'antigravity').toLowerCase();
  const bg = accentHex || '#1e293b';
  const cacheKey = `avatar|${k}|${bg}`;
  const cached = MERK_MARKUP_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;

  const dev = GENERIEKE_APPARATEN[k];
  if (dev) {
    const rawSvg = renderToStaticMarkup(
      createElement(dev.Icon, {
        size: 20,
        strokeWidth: 2.1,
        color: dev.fg,
      }),
    );
    const innerIcon = rawSvg.replace(/^<svg\b/i, '<svg x="6" y="6" width="20" height="20"');
    const s =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
      `<rect width="32" height="32" rx="16" fill="${dev.bg}"/>` +
      innerIcon +
      `</svg>`;
    const out = 'data:image/svg+xml;utf8,' + encodeURIComponent(s);
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const m = MERK_SLEUTEL_MAP[k] ?? { slug: k, naam: key || 'AI' };
  const def = zoekMerkDef(m.slug, m.naam);
  const markup = renderToStaticMarkup(
    createElement(Merk, {
      def,
      merk: m.slug,
      naam: m.naam,
      maat: 22,
      vorm: 'rond',
    }),
  );
  const imgMatch = markup.match(/<img\b[^>]*\bsrc="([^"]+)"/i);
  if (imgMatch && imgMatch[1]) {
    const src = imgMatch[1];
    if (!src.startsWith('data:')) {
      MERK_MARKUP_CACHE.set(cacheKey, src);
      return src;
    }
    const safeHref = src.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const s =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
      `<rect width="32" height="32" rx="16" fill="#ffffff"/>` +
      `<image href="${safeHref}" x="5" y="5" width="22" height="22" preserveAspectRatio="xMidYMid meet"/>` +
      `<circle cx="16" cy="16" r="15.3" fill="none" stroke="rgba(148,163,184,0.35)" stroke-width="1"/>` +
      `</svg>`;
    const out = 'data:image/svg+xml;utf8,' + encodeURIComponent(s);
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const svgMatch = markup.match(/<svg[\s\S]*?<\/svg>/i);
  const inner = svgMatch
    ? svgMatch[0].replace(/\sstyle="[^"]*"/i, '').replace('<svg ', '<svg x="5" y="5" width="22" height="22" ')
    : `<text x="16" y="21" text-anchor="middle" fill="#ffffff" font-family="Inter,sans-serif" font-size="13" font-weight="700">${(m.naam[0] || 'A').toUpperCase()}</text>`;
  const s =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<rect width="32" height="32" rx="16" fill="${bg}"/>` +
    inner +
    `<circle cx="16" cy="16" r="15.3" fill="none" stroke="rgba(148,163,184,0.35)" stroke-width="1"/>` +
    `</svg>`;
  const out = 'data:image/svg+xml;utf8,' + encodeURIComponent(s);
  if (svgMatch && !isVoorlopigMerkMarkup(markup)) {
    MERK_MARKUP_CACHE.set(cacheKey, out);
  }
  return out;
}
