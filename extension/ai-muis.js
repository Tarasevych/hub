// AI mouse overlay for Mijn Ruimte extension.
// Shows a colored cursor, hover highlight and click ripple in the agent's color.
// Non-blocking: user mouse still works. AI does not treat user movement as takeover.

const HOST_ID = 'mr-ai-muis';
let host = null;
let root = null;
let cursor = null;
let ripple = null;
let hideTimer = null;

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
    *{pointer-events:none;box-sizing:border-box}
    .cursor{position:fixed;width:18px;height:18px;margin:-2px 0 0 -2px;border-radius:50%;
      border:2px solid var(--c,#3b82f6);background:color-mix(in srgb,var(--c) 35%,transparent);
      box-shadow:0 0 0 1px #fff,0 2px 6px rgba(0,0,0,.25);transition:transform .08s linear;z-index:2}
    .ripple{position:fixed;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;
      border:2px solid var(--c,#3b82f6);opacity:0;transform:scale(.4);z-index:1}
    .ripple.on{animation:rip .45s ease-out forwards}
    @keyframes rip{to{opacity:0;transform:scale(1.6)}}
  `;
  root.append(style);
  cursor = document.createElement('div');
  cursor.className = 'cursor';
  ripple = document.createElement('div');
  ripple.className = 'ripple';
  root.append(cursor, ripple);
  (document.documentElement || document.body).append(host);
}

export function toonMuis(x, y, kleur = '#3b82f6') {
  bouw();
  clearTimeout(hideTimer);
  cursor.style.setProperty('--c', kleur);
  ripple.style.setProperty('--c', kleur);
  cursor.style.left = x + 'px';
  cursor.style.top = y + 'px';
  cursor.style.display = 'block';
  hideTimer = setTimeout(() => { if (cursor) cursor.style.display = 'none'; }, 1800);
}

export function klikMuis(x, y, kleur = '#3b82f6') {
  toonMuis(x, y, kleur);
  ripple.classList.remove('on');
  ripple.style.left = x + 'px';
  ripple.style.top = y + 'px';
  void ripple.offsetWidth;
  ripple.classList.add('on');
}

export function verbergMuis() {
  if (cursor) cursor.style.display = 'none';
  if (ripple) ripple.classList.remove('on');
}
