// Канонічне малювання знаків брендів і джерел для блоку «Останні розгортання» (UITROL-008, REESTR-LOGO-001).
// Жодної вбудованої копії контуру логотипа — усі марки проходять винятково через єдиний реєстр src/merk/Merk.tsx.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Merk from '../../merk/Merk';
import { laadMerken, laadOfficieel, opMerken } from '../../merk/merk-register';

const MERK_SLEUTEL_MAP: Readonly<Record<string, { slug: string; naam: string }>> = {
  github: { slug: 'github', naam: 'GitHub' },
  antigravity: { slug: 'antigravity', naam: 'Antigravity' },
  claude: { slug: 'claude', naam: 'Claude' },
  cursor: { slug: 'cursor', naam: 'Cursor' },
  gemini: { slug: 'gemini', naam: 'Google Gemini' },
  gpt: { slug: 'gpt', naam: 'OpenAI GPT' },
  codex: { slug: 'codex', naam: 'Codex' },
  grok: { slug: 'grok', naam: 'Grok' },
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

const GENERIEKE_APPARATEN: Readonly<Record<string, { bg: string; fg: string; inner: string }>> = {
  pc: {
    bg: '#1e293b',
    fg: '#f8fafc',
    inner: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  },
  phone: {
    bg: '#0f766e',
    fg: '#ffffff',
    inner: '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
  },
  server: {
    bg: '#475569',
    fg: '#ffffff',
    inner: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  },
  cloud: {
    bg: '#e0f2fe',
    fg: '#0284c7',
    inner: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  },
  browser: {
    bg: '#2f6f73',
    fg: '#ffffff',
    inner: '<circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18"/>',
  },
  video: {
    bg: '#2563eb',
    fg: '#ffffff',
    inner: '<rect x="2" y="4" width="15" height="16" rx="2"/><polygon points="22 7 17 11 17 13 22 17 22 7"/>',
  },
  audio: {
    bg: '#0d9488',
    fg: '#ffffff',
    inner: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  },
};

const MERK_MARKUP_CACHE = new Map<string, string>();
let merkLogosGeladen = false;

export function voorlaadUitrolMerken(onUpdate?: () => void): () => void {
  void laadOfficieel();
  void laadMerken();
  if (!merkLogosGeladen) {
    merkLogosGeladen = true;
    void import('../../merk/merk-logos').catch(() => {
      merkLogosGeladen = false;
    });
  }
  if (!onUpdate) {
    return opMerken(() => {
      MERK_MARKUP_CACHE.clear();
    });
  }
  let rafId = 0;
  const stop = opMerken(() => {
    MERK_MARKUP_CACHE.clear();
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        onUpdate();
      });
    } else {
      onUpdate();
    }
  });
  return () => {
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
    const out =
      `<span class="inline-grid place-items-center rounded-md shrink-0 border border-black/15" style="width:${sizePx}px;height:${sizePx}px;background:${dev.bg};color:${dev.fg}" aria-hidden="true">` +
      `<svg width="${sz}" height="${sz}" style="width:${sz}px;height:${sz}px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${dev.inner}</svg>` +
      `</span>`;
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const m = MERK_SLEUTEL_MAP[k] ?? { slug: k, naam: key || 'GitHub' };
  const markup = renderToStaticMarkup(
    createElement(Merk, {
      merk: m.slug,
      naam: m.naam,
      maat: sizePx,
      vorm: 'tegel',
    }),
  );
  const out = `<span class="inline-flex items-center justify-center shrink-0" style="width:${sizePx}px;height:${sizePx}px" aria-hidden="true">${markup}</span>`;
  if (!markup.includes('data-merk="wacht"') && !markup.includes('data-merk="onbekend"')) {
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
    const out = `<svg width="100%" height="100%" style="width:100%;height:100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${dev.inner}</svg>`;
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const m = MERK_SLEUTEL_MAP[k] ?? { slug: k, naam: key || 'GitHub' };
  const markup = renderToStaticMarkup(
    createElement(Merk, {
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
    if (!markup.includes('data-merk="neutraal"')) {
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
    const s =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
      `<rect width="32" height="32" rx="16" fill="${dev.bg}"/>` +
      `<svg x="6" y="6" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${dev.fg}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${dev.inner}</svg>` +
      `</svg>`;
    const out = 'data:image/svg+xml;utf8,' + encodeURIComponent(s);
    MERK_MARKUP_CACHE.set(cacheKey, out);
    return out;
  }
  const m = MERK_SLEUTEL_MAP[k] ?? { slug: k, naam: key || 'AI' };
  const markup = renderToStaticMarkup(
    createElement(Merk, {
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
  if (svgMatch && !markup.includes('data-merk="neutraal"')) {
    MERK_MARKUP_CACHE.set(cacheKey, out);
  }
  return out;
}
