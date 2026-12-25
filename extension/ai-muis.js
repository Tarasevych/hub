// Visuele aanwijzer van de AI-agent voor de Mijn Ruimte-extensie (0.9.8, EXT098-001).
// Візуальна ілюстрація дій агента ШІ на екрані в реальному часі: плавний рух курсора, підсвітка цільового елемента,
// хвиля натискання та індикатор прокрутки у точному кольорі активного агента. Не блокує мишу чи клавіатуру користувача.

const HOST_ID = 'mr-ai-muis';
let host = null;
let root = null;
let cursor = null;
let labelEl = null;
let ripple = null;
let doelBox = null;
let scrollBadge = null;
let hideTimer = null;
let doelTimer = null;
let scrollTimer = null;
let lastX = null;
let lastY = null;

function rustig() {
  try { return !!(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

function bouw() {
  if (host && host.isConnected) return;
  host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483646;';
  root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host{all:initial}
    *{pointer-events:none;box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
    .doel{position:fixed;border:2px solid var(--c,#0f766e);border-radius:8px;
      background:color-mix(in srgb,var(--c,#0f766e) 12%,transparent);
      box-shadow:0 0 0 2px rgba(255,255,255,.85),0 0 16px color-mix(in srgb,var(--c,#0f766e) 40%,transparent);
      transition:left .18s cubic-bezier(.2,.8,.2,1),top .18s cubic-bezier(.2,.8,.2,1),width .18s ease,height .18s ease,opacity .22s ease;
      opacity:0;z-index:1}
    .doel.aan{opacity:1}
    .cursor{position:fixed;left:0;top:0;width:20px;height:20px;margin:-3px 0 0 -3px;
      transition:transform .24s cubic-bezier(.22,1,.36,1),opacity .2s ease;opacity:0;z-index:3}
    .cursor.rustig{transition:none}
    .cursor.aan{opacity:1}
    .punt{width:18px;height:18px;border-radius:50% 50% 50% 4px;transform:rotate(45deg);
      border:2px solid #fff;background:var(--c,#0f766e);
      box-shadow:0 2px 8px rgba(0,0,0,.32),0 0 0 2px color-mix(in srgb,var(--c,#0f766e) 45%,transparent)}
    .etiket{position:absolute;left:22px;top:10px;white-space:nowrap;padding:3px 9px;border-radius:999px;
      background:var(--c,#0f766e);color:#fff;font-size:11.5px;font-weight:600;line-height:1.35;letter-spacing:.01em;
      box-shadow:0 2px 8px rgba(0,0,0,.28),0 0 0 1px rgba(255,255,255,.8)}
    .etiket:empty{display:none}
    .ripple{position:fixed;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%;
      border:2.5px solid var(--c,#0f766e);opacity:0;transform:scale(.35);z-index:2}
    .ripple.on{animation:rip .5s ease-out forwards}
    .scroll{position:fixed;right:18px;top:50%;transform:translateY(-50%);padding:6px 12px;border-radius:999px;
      background:var(--c,#0f766e);color:#fff;font-size:12px;font-weight:600;
      box-shadow:0 4px 14px rgba(0,0,0,.28),0 0 0 1.5px rgba(255,255,255,.85);opacity:0;transition:opacity .2s ease;z-index:3}
    .scroll.aan{opacity:1}
    @keyframes rip{0%{opacity:.95;transform:scale(.35)}100%{opacity:0;transform:scale(1.75)}}
  `;
  root.append(style);
  doelBox = document.createElement('div');
  doelBox.className = 'doel';
  cursor = document.createElement('div');
  cursor.className = 'cursor';
  const punt = document.createElement('div');
  punt.className = 'punt';
  labelEl = document.createElement('div');
  labelEl.className = 'etiket';
  cursor.append(punt, labelEl);
  ripple = document.createElement('div');
  ripple.className = 'ripple';
  scrollBadge = document.createElement('div');
  scrollBadge.className = 'scroll';
  root.append(doelBox, ripple, cursor, scrollBadge);
  (document.documentElement || document.body).append(host);
}

function klem(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function toonDoel(rect, kleur = '#0f766e', opschrift = '') {
  if (!rect || !(rect.width > 0 || rect.height > 0)) return;
  bouw();
  clearTimeout(doelTimer);
  const pad = 4;
  const x = Math.round(rect.left - pad);
  const y = Math.round(rect.top - pad);
  const w = Math.round(Math.max(16, rect.width + pad * 2));
  const h = Math.round(Math.max(16, rect.height + pad * 2));
  doelBox.style.setProperty('--c', kleur);
  doelBox.style.left = `${x}px`;
  doelBox.style.top = `${y}px`;
  doelBox.style.width = `${w}px`;
  doelBox.style.height = `${h}px`;
  doelBox.classList.add('aan');
  const cx = klem(Math.round(rect.left + Math.min(rect.width * 0.5, 140)), 8, Math.max(40, (window.innerWidth || 800) - 24));
  const cy = klem(Math.round(rect.top + rect.height * 0.5), 8, Math.max(40, (window.innerHeight || 600) - 24));
  toonMuis(cx, cy, kleur, null, opschrift);
  doelTimer = setTimeout(() => { if (doelBox) doelBox.classList.remove('aan'); }, 2200);
}

export function toonMuis(x, y, kleur = '#0f766e', rect = null, opschrift = '') {
  bouw();
  clearTimeout(hideTimer);
  const r = rustig();
  cursor.classList.toggle('rustig', r);
  cursor.style.setProperty('--c', kleur);
  ripple.style.setProperty('--c', kleur);
  labelEl.textContent = String(opschrift || '').slice(0, 70);
  const nx = Math.round(Number(x) || 0);
  const ny = Math.round(Number(y) || 0);
  if (lastX === null || lastY === null || r) {
    cursor.classList.add('rustig');
    cursor.style.transform = `translate(${nx}px, ${ny}px)`;
    void cursor.offsetWidth;
    if (!r) cursor.classList.remove('rustig');
  } else {
    cursor.style.transform = `translate(${nx}px, ${ny}px)`;
  }
  lastX = nx;
  lastY = ny;
  cursor.classList.add('aan');
  if (rect && (rect.width > 0 || rect.height > 0)) {
    clearTimeout(doelTimer);
    const pad = 4;
    doelBox.style.setProperty('--c', kleur);
    doelBox.style.left = `${Math.round(rect.left - pad)}px`;
    doelBox.style.top = `${Math.round(rect.top - pad)}px`;
    doelBox.style.width = `${Math.round(Math.max(16, rect.width + pad * 2))}px`;
    doelBox.style.height = `${Math.round(Math.max(16, rect.height + pad * 2))}px`;
    doelBox.classList.add('aan');
    doelTimer = setTimeout(() => { if (doelBox) doelBox.classList.remove('aan'); }, 2200);
  }
  hideTimer = setTimeout(() => { if (cursor) cursor.classList.remove('aan'); }, 2400);
}

export function klikMuis(x, y, kleur = '#0f766e', rect = null, opschrift = '') {
  toonMuis(x, y, kleur, rect, opschrift);
  if (!rustig() && ripple) {
    ripple.classList.remove('on');
    ripple.style.left = `${Math.round(Number(x) || 0)}px`;
    ripple.style.top = `${Math.round(Number(y) || 0)}px`;
    void ripple.offsetWidth;
    ripple.classList.add('on');
  }
}

export function toonScroll(direction, kleur = '#0f766e', opschrift = '') {
  bouw();
  clearTimeout(scrollTimer);
  const pijl = direction === 'up' ? '↑' : direction === 'top' ? '⤒' : direction === 'bottom' ? '⤓' : '↓';
  scrollBadge.style.setProperty('--c', kleur);
  scrollBadge.textContent = opschrift ? `${pijl} ${String(opschrift).slice(0, 60)}` : pijl;
  scrollBadge.classList.add('aan');
  scrollTimer = setTimeout(() => { if (scrollBadge) scrollBadge.classList.remove('aan'); }, 1800);
}

export function verbergMuis() {
  clearTimeout(hideTimer);
  clearTimeout(doelTimer);
  clearTimeout(scrollTimer);
  if (cursor) cursor.classList.remove('aan');
  if (doelBox) doelBox.classList.remove('aan');
  if (scrollBadge) scrollBadge.classList.remove('aan');
  if (ripple) ripple.classList.remove('on');
}
