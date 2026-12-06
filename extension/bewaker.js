// HYGIENE-001 (overgenomen uit mijn-ruimte-access-control/src/guard.ts):
// Охоронець сторінок для розширення браузера (чистий модуль без Node-залежностей, працює в service worker).
// На сторінках керування доступами, погодження й ключів розширення забороняє агентові будь-які дії,
// а на сторінках введення/перегляду ключів та секретів — навіть читання вмісту.

/** @typedef {'read' | 'act'} BrowserOp */

export const BEWAKER_STANDAARD_REGELS = Object.freeze({
  hosts: Object.freeze([
    'tarasevych.com',
    'hub.tarasevych.com',
    'id.tarasevych.com',
    'mail.tarasevych.com',
    'mcp.tarasevych.com',
    'admin.tarasevych.com',
    'api.tarasevych.com',
    'cloud.tarasevych.com',
    'dashboard.tarasevych.com',
  ]),
  noAct: Object.freeze([
    /^\/access(\/|$)/,
    /^\/permissions(\/|$)/,
    /^\/approvals(\/|$)/,
    /^\/signing(\/|$)/,
    /^\/keys(\/|$)/,
    /^\/vault(\/|$)/,
    /^\/mcp\/(access|approvals|agents\/tokens)(\/|$)/,
    /^\/toegang(\/|$)/,
    /^\/toestemmingen(\/|$)/,
    /^\/goedkeuring(\/|$)/,
    /^\/bevestig(\/|$)/,
    /^\/sleutels(\/|$)/,
    /^\/geheimen(\/|$)/,
    /^\/kluis(\/|$)/,
  ]),
  noRead: Object.freeze([
    /^\/keys\/(new|import|add)(\/|$)/,
    /^\/vault\/(new|import|add|reveal)(\/|$)/,
    /^\/signing(\/|$)/,
    /^\/geheimen\/(nieuw|herstel|onthul)(\/|$)/,
    /^\/kluis\/(nieuw|onthul)(\/|$)/,
  ]),
});

export const DEFAULT_RULES = BEWAKER_STANDAARD_REGELS;

function hostMatches(host, hosts) {
  return hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

/** Нормалізує шлях без `..`, подвійних скісних і регістру, щоб обхід `/Access/../keys` не спрацював. */
export function normalisePath(pathname) {
  let p;
  try { p = decodeURIComponent(String(pathname || '')); } catch { p = String(pathname || ''); }
  const out = [];
  for (const seg of p.toLowerCase().split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { out.pop(); continue; }
    out.push(seg);
  }
  return `/${out.join('/')}`;
}

/**
 * Перевіряє, чи дозволена операція розширення ('read' | 'act') на вказаній адресі.
 * @param {BrowserOp} op
 * @param {string | undefined} rawUrl
 * @param {typeof BEWAKER_STANDAARD_REGELS} [rules]
 * @returns {{ allowed: boolean, reason?: string }}
 */
export function guardBrowserOp(op, rawUrl, rules = BEWAKER_STANDAARD_REGELS) {
  if (!rawUrl) return { allowed: true };
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return {
      allowed: op === 'read',
      ...(op === 'act' ? { reason: 'Не вдалося розібрати адресу сторінки — діяти на ній не можна. / Adres van de pagina is ongeldig — handelen geweigerd.' } : {}),
    };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { allowed: true };
  if (!hostMatches(u.hostname.toLowerCase(), rules.hosts)) return { allowed: true };

  const path = normalisePath(u.pathname);
  if (rules.noRead.some((r) => r.test(path))) {
    return {
      allowed: false,
      reason: 'Ця сторінка містить ключі чи підписи власника: розширення не читає її й не діє на ній. / Deze pagina bevat sleutels of handtekeningen van de eigenaar: lezen en handelen verboden.',
    };
  }
  if (op === 'act' && rules.noAct.some((r) => r.test(path))) {
    return {
      allowed: false,
      reason: 'На цій сторінці власник змінює дозволи, погоджує дії чи керує ключами: діяти тут може лише він сам. / Op deze pagina beheert de eigenaar machtigingen, goedkeuringen of sleutels: alleen de eigenaar mag hier handelen.',
    };
  }
  return { allowed: true };
}
