import {domains} from './canoniek-dienst';
import {api} from './platform/client';

export type PrimaryLoginService =
  | 'hub'
  | 'ai'
  | 'mail'
  | 'cloud'
  | 'github'
  | 'crm'
  | 'huis'
  | 'connect'
  | 'identity'
  | 'api'
  | 'admin'
  | 'mcp';

// 'step-up': opnieuw aanmelden (prompt=login) voor een gevoelige actie; vereist een bestaande sessie (audit-fix 5).
export type PrimaryLoginIntent = 'login' | 'replace-tab' | 'step-up';
export type PrimaryLoginLocale = 'uk' | 'nl';

export type StartInput = {
  service: PrimaryLoginService;
  tabContext: string;
  sourceOrigin: string;
  locale: PrimaryLoginLocale;
  intent: PrimaryLoginIntent;
  remember?: boolean;
  hintGrantId?: string;
};

export type StartResult = {held: boolean; reasonCode: string};

export class AanmeldStartFout extends Error {
  readonly reasonCode: string;
  readonly status: number;
  readonly retryAfter: number;
  readonly maxAttempts?: number;
  readonly windowSec?: number;
  constructor(
    reasonCode: string,
    status = 0,
    retryAfter = 0,
    maxAttempts?: number,
    windowSec?: number,
  ) {
    super(reasonCode);
    this.name = 'AanmeldStartFout';
    this.reasonCode = reasonCode;
    this.status = status;
    this.retryAfter =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(86_400, Math.max(1, Math.ceil(retryAfter)))
        : 0;
    if (maxAttempts !== undefined && Number.isFinite(maxAttempts) && maxAttempts > 0) {
      this.maxAttempts = Math.round(maxAttempts);
    }
    if (windowSec !== undefined && Number.isFinite(windowSec) && windowSec > 0) {
      this.windowSec = Math.round(windowSec);
    }
  }
}

const FORBIDDEN =
  /^(state|code|error|auth_resume|token|proof|handoff|transaction|redeem|request|oauth_code|oauth_error)$/i;

// Toelatingslijst van Google-omleidingsadressen. Zelf gehost: alleen id.tarasevych.com (of het eigen geconfigureerde identiteitsdomein).
const ALLOWED_REDIRECT_URIS = new Set([
  'https://id.tarasevych.com/',
  `https://${domains.identity}/`,
]);

const LOKAAL_DIENST_SUBDOMEINEN = new Set([
  'hub',
  'ai',
  'mail',
  'cloud',
  'github',
  'crm',
  'huis',
  'connect',
  'id',
  'api',
  'admin',
  'mcp',
]);

const actiefBasisDomein = (): string => {
  const hubHost = String(domains.hub || 'hub.tarasevych.com').toLowerCase();
  return hubHost.startsWith('hub.') && hubHost.length > 4 ? hubHost.slice(4) : 'tarasevych.com';
};

const isBekendeLokaalHost = (hostname: string): boolean => {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return true;
  if (h.endsWith('.localhost')) {
    const sub = h.slice(0, -'.localhost'.length);
    return LOKAAL_DIENST_SUBDOMEINEN.has(sub);
  }
  const basis = actiefBasisDomein();
  if (basis !== 'tarasevych.com' && h.endsWith(`.${basis}`)) {
    const sub = h.slice(0, -`.${basis}`.length);
    return LOKAAL_DIENST_SUBDOMEINEN.has(sub);
  }
  return false;
};

const isToegestaneTerugUrl = (doel: URL, referentieOrigin: string): boolean => {
  if (doel.username || doel.password) return false;
  let ref: URL;
  try {
    ref = new URL(referentieOrigin);
  } catch {
    return false;
  }
  if (ref.protocol === 'http:' && isBekendeLokaalHost(ref.hostname)) {
    return doel.protocol === 'http:' && doel.port === ref.port && isBekendeLokaalHost(doel.hostname);
  }
  const h = doel.hostname.toLowerCase();
  const basis = actiefBasisDomein();
  return (
    doel.protocol === 'https:' &&
    (doel.origin === ref.origin ||
      h === 'tarasevych.com' ||
      h.endsWith('.tarasevych.com') ||
      ((!doel.port || doel.port === ref.port) && (h === basis || h.endsWith(`.${basis}`))))
  );
};

export const cleanRedirectReturnTo = (candidate?: string, fallbackOrigin?: string): string => {
  const basisOrigin =
    fallbackOrigin || (typeof location !== 'undefined' ? location.origin : 'https://hub.tarasevych.com');
  if (candidate !== undefined) {
    try {
      const doel = new URL(String(candidate || '/'), basisOrigin);
      if (!isToegestaneTerugUrl(doel, basisOrigin)) return '/';
      const anderOrigin = doel.origin !== new URL(basisOrigin).origin;
      for (const key of [...doel.searchParams.keys()]) {
        if (anderOrigin && key.toLowerCase() === 'handoff') continue;
        if (FORBIDDEN.test(key)) doel.searchParams.delete(key);
      }
      return doel.toString();
    } catch {
      return '/';
    }
  }
  const url = new URL(location.href);
  const gevraagd = url.searchParams.get('returnTo') || url.searchParams.get('terug') || '';
  if (gevraagd) {
    try {
      const doel = new URL(gevraagd);
      if (isToegestaneTerugUrl(doel, url.origin)) {
        for (const key of [...doel.searchParams.keys()]) {
          if (FORBIDDEN.test(key) || key === 'returnTo' || key === 'terug') {
            doel.searchParams.delete(key);
          }
        }
        return doel.toString();
      }
    } catch {}
    url.searchParams.delete('returnTo');
    url.searchParams.delete('terug');
  }
  for (const key of [...url.searchParams.keys()]) {
    if (FORBIDDEN.test(key)) url.searchParams.delete(key);
  }
  return url.toString();
};

const failure = (
  reasonCode: string,
  status = 0,
  retryAfter = 0,
  maxAttempts?: number,
  windowSec?: number,
) => new AanmeldStartFout(reasonCode, status, retryAfter, maxAttempts, windowSec);

const LOGIN_SERVICES: PrimaryLoginService[] = [
  'hub',
  'ai',
  'mail',
  'cloud',
  'github',
  'crm',
  'huis',
  'connect',
  'identity',
  'api',
  'admin',
  'mcp',
];

export const redirectStartReason = (caught: unknown) => {
  const value = caught as {
    status?: unknown;
    reasonCode?: unknown;
    message?: unknown;
    response?: {
      status?: number;
      data?: {error?: unknown; reasonCode?: unknown};
      responseText?: unknown;
    };
    data?: {error?: unknown; reasonCode?: unknown};
    responseText?: unknown;
  };
  const direct = String(
    value?.reasonCode ||
      value?.response?.data?.reasonCode ||
      value?.response?.data?.error ||
      value?.data?.reasonCode ||
      value?.data?.error ||
      '',
  ).trim();
  if (direct) return direct;
  const raw = String(value?.response?.responseText || value?.responseText || '');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as {error?: unknown; reasonCode?: unknown};
      const code = String(parsed.reasonCode || parsed.error || '').trim();
      if (code) return code;
    } catch {}
  }
  const status = Number(value?.status || value?.response?.status || 0) || 0;
  if (status === 429) return 'RATE_LIMITED';
  return typeof value?.message === 'string' &&
    /^(OWNER_|GOOGLE_|RATE_LIMITED$|NETWORK_ERROR$|ACCESS_)/.test(value.message)
    ? value.message
    : 'OWNER_REDIRECT_START_NETWORK_FAILED';
};

export const redirectStartRetryAfter = (caught: unknown): number => {
  if (!caught || typeof caught !== 'object') return 0;
  const item = caught as {
    retryAfter?: unknown;
    response?: {data?: {retryAfter?: unknown}};
    data?: {retryAfter?: unknown};
  };
  const n = Number(item.retryAfter || item.response?.data?.retryAfter || item.data?.retryAfter || 0);
  return Number.isFinite(n) && n > 0 ? Math.min(86_400, Math.max(1, Math.ceil(n))) : 0;
};

export async function startPrimaryRedirectLogin(input: StartInput): Promise<StartResult> {
  if (!LOGIN_SERVICES.includes(input.service)) throw failure('OWNER_TRANSACTION_SERVICE_INVALID');
  const hintGrantId =
    typeof input.hintGrantId === 'string' && /^[A-Za-z0-9_-]{8,120}$/.test(input.hintGrantId.trim())
      ? input.hintGrantId.trim()
      : '';
  // TELEGRAM-004: місце пристрою — лише якщо браузер уже має дозвіл (жодного нового запитання); підтвердження дії його не потребує.
  const plaats = input.intent === 'step-up' ? {} : await (await import('./aanmelden/plaats')).plaatsVoorStart().catch(() => ({}));
  let response: {data: any};
  try {
    response = await api.post('/api/owner/identity/transactions/create', {
      ...plaats,
      service: input.service,
      tabContext: input.tabContext,
      sourceOrigin: input.sourceOrigin,
      locale: input.locale,
      intent: input.intent,
      flowMode: 'redirect',
      returnTo: cleanRedirectReturnTo(),
      remember: input.remember !== false,
      ...(hintGrantId ? {hintGrantId} : {}),
    });
  } catch (caught) {
    const item = (caught && typeof caught === 'object' ? caught : {}) as {
      status?: unknown;
      maxAttempts?: unknown;
      windowSec?: unknown;
      response?: {
        status?: unknown;
        data?: {maxAttempts?: unknown; windowSec?: unknown};
      };
    };
    const status = Number(item.status || item.response?.status || 0) || 0;
    const maxAttempts = Number(item.maxAttempts || item.response?.data?.maxAttempts || 0) || undefined;
    const windowSec = Number(item.windowSec || item.response?.data?.windowSec || 0) || undefined;
    throw failure(
      redirectStartReason(caught),
      status,
      redirectStartRetryAfter(caught),
      maxAttempts,
      windowSec,
    );
  }
  const data = (response.data || {}) as Record<string, unknown>;
  const reasonCode = String(data.reasonCode || 'OK');
  const authUrl = String(data.authUrl || '');
  const redirectUri = String(data.redirectUri || '');
  let parsed: URL;
  try {
    parsed = new URL(authUrl);
  } catch {
    throw failure('OWNER_REDIRECT_AUTH_URL_INVALID');
  }
  if (parsed.origin !== 'https://accounts.google.com') {
    throw failure('OWNER_REDIRECT_AUTH_ORIGIN_INVALID');
  }
  if (!ALLOWED_REDIRECT_URIS.has(redirectUri)) {
    throw failure('OWNER_REDIRECT_URI_INVALID');
  }
  if (data.flowMode !== 'redirect') throw failure('OWNER_REDIRECT_MODE_INVALID');
  if (input.intent !== 'step-up') {
    try {
      sessionStorage.setItem('mr-aanmelden-bezig', String(Date.now()));
    } catch {
      /* сховище сеансу недоступне */
    }
  }
  try {
    location.assign(authUrl);
  } catch {
    if (input.intent !== 'step-up') {
      try {
        sessionStorage.removeItem('mr-aanmelden-bezig');
      } catch {
        /* сховище сеансу недоступне */
      }
    }
    throw failure('OWNER_REDIRECT_NAVIGATION_FAILED');
  }
  return {held: false, reasonCode};
}
