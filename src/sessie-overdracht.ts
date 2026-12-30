import {api} from './platform/client';
import {domains} from './canoniek-navigatie';
import {localSubdomainService, resolveCanonicalRoute} from './canoniek-dienst';
import {ecosystemTabContext, ecosystemSessionLikely, setEcosystemSessionLikely} from './tab-context';

let pendingQueryCode = '';
let nativeAssign: ((url: string | URL) => void) | null = null;
let patchTried = false;
let clickListenerBound = false;

// Sessie-overdracht tussen subdomeinen (?handoff=<code>). Sinds v56: ruime timeout (12 s) met één
// nieuwe poging. De vroegere AppDeploy-variant (#owner_handoff op de technische host) is verwijderd.
const FINALIZE_TIMEOUT_MS = 12000;

if (typeof location !== 'undefined') {
  try {
    const url = new URL(location.href);
    pendingQueryCode = url.searchParams.get('handoff') || '';
    if (pendingQueryCode) {
      url.searchParams.delete('handoff');
      history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {}
}

const go = (url: string) => {
  try {
    if (nativeAssign) nativeAssign(url);
    else Location.prototype.assign.call(location, url);
  } catch {
    try {
      location.href = url;
    } catch {}
  }
};

const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), ms))
  ]);

export async function consumeSessionHandoff() {
  const ok = await consumeQueryHandoff();
  ensureAssignPatch();
  return ok;
}

export async function consumeQueryHandoff() {
  const code = pendingQueryCode;
  pendingQueryCode = '';
  if (!code || typeof location === 'undefined') return false;
  try {
    const route = resolveCanonicalRoute();
    const redeem = () =>
      api.post('/api/owner/session/handoff/redeem', {
        service: route.service || 'hub',
        tabContext: ecosystemTabContext(),
        sourceOrigin: location.origin,
        code
      });
    try {
      await withTimeout(redeem(), FINALIZE_TIMEOUT_MS);
    } catch (caught) {
      // Eén nieuwe poging alleen bij timeout/netwerkfout; een expliciete weigering (4xx) is definitief.
      const status = (caught as {status?: number})?.status || 0;
      if (status >= 400 && status < 500) throw caught;
      await withTimeout(redeem(), FINALIZE_TIMEOUT_MS);
    }
    setEcosystemSessionLikely(true);
    return true;
  } catch {
    return false;
  }
}

const isLokaalMultiHostOmgeving = () => {
  if (typeof location === 'undefined' || location.protocol !== 'http:') return false;
  const host = location.hostname.toLowerCase();
  if (localSubdomainService(host)) return true;
  if (host !== 'localhost') return false;
  const q = new URLSearchParams(location.search || '');
  if (q.get('service') && Object.prototype.hasOwnProperty.call(domains, String(q.get('service')))) return false;
  return location.port === '18190' || resolveCanonicalRoute().service === 'identity';
};

const lokaalDoelDienst = (parsed: URL): string => {
  if (typeof location === 'undefined' || location.protocol !== 'http:') return '';
  if (parsed.protocol !== 'http:' || parsed.username || parsed.password) return '';
  if (parsed.port !== location.port) return '';
  const h = parsed.hostname.toLowerCase();
  const subDienst = localSubdomainService(h);
  if (subDienst) return subDienst;
  if (h === 'localhost') {
    const svc = parsed.searchParams.get('service') || '';
    if (svc && Object.prototype.hasOwnProperty.call(domains, svc)) return svc;
    if (isLokaalMultiHostOmgeving()) return 'identity';
  }
  return '';
};

const allowedHandoffOrigin = (url: string) => {
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.get('handoff')) return false;
    if (parsed.protocol === 'http:' && isLokaalMultiHostOmgeving()) {
      return Boolean(lokaalDoelDienst(parsed));
    }
    if (parsed.protocol !== 'https:') return false;
    return Object.values(domains).some((value) => value === parsed.origin || value === parsed.hostname || value === parsed.host);
  } catch {
    return false;
  }
};

const actiefBasisDomein = (): string => {
  const hubHost = String(domains.hub || 'hub.tarasevych.com').toLowerCase();
  return hubHost.startsWith('hub.') && hubHost.length > 4 ? hubHost.slice(4) : 'tarasevych.com';
};

const isLokaleIdentityHost = (hostname: string): boolean => {
  const h = hostname.toLowerCase();
  return h === 'localhost' || localSubdomainService(h) === 'identity';
};

const zelfdeEcosysteem = (a: string, b: string) => {
  const ha = a.toLowerCase(), hb = b.toLowerCase();
  const basis = actiefBasisDomein();
  const inBasis = (h: string) => h === 'tarasevych.com' || h.endsWith('.tarasevych.com') || h === basis || h.endsWith(`.${basis}`);
  return inBasis(ha) && inBasis(hb);
};

const skipIntercept = (parsed: URL, target: string, current: string) => {
  if (parsed.searchParams.get('handoff')) return true;
  if (parsed.protocol === 'http:' && isLokaalMultiHostOmgeving()) {
    return !target || parsed.origin === location.origin;
  }
  if (parsed.protocol !== 'https:') return true;
  if (parsed.hostname === 'accounts.google.com' || parsed.hostname.endsWith('.google.com')) return true;
  if (parsed.pathname.includes('/api/auth') || parsed.searchParams.has('client_id')) return true;
  if (!target || target === current || target === 'identity') return true;
  if (typeof location !== 'undefined' && zelfdeEcosysteem(location.hostname, parsed.hostname)) return true;
  return false;
};

export async function assignCanonicalService(
  target: string,
  fallbackUrl: string,
  authBody: Record<string, unknown>,
  tab = '',
  doelPad = ''
) {
  if (typeof location === 'undefined') return;
  try {
    const timeoutMs = isLokaalMultiHostOmgeving() ? 2500 : 800;
    const raced = await withTimeout(
      api.post('/api/owner/session/handoff/create', {
        ...authBody,
        target,
        tab,
        ...(doelPad ? {doelPad} : {})
      }),
      timeoutMs
    );
    const url = String((raced as {data?: {url?: string}})?.data?.url || '');
    if (allowedHandoffOrigin(url)) {
      go(url);
      return;
    }
  } catch {}
  go(fallbackUrl);
}

const leesVeiligLokaalReturnTo = (): URL | null => {
  if (!isLokaalMultiHostOmgeving() || !isLokaleIdentityHost(location.hostname)) return null;
  const q = new URLSearchParams(location.search || '');
  const kandidaat = q.get('returnTo') || q.get('terug') || '';
  if (!kandidaat) return null;
  try {
    const doel = new URL(kandidaat);
    if (!lokaalDoelDienst(doel)) return null;
    doel.searchParams.delete('returnTo');
    doel.searchParams.delete('terug');
    return doel;
  } catch {
    return null;
  }
};

function bindLokaalMultiHostClick() {
  if (clickListenerBound || typeof document === 'undefined' || typeof location === 'undefined') return;
  clickListenerBound = true;
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!isLokaalMultiHostOmgeving()) return;
    const elem = event.target && typeof (event.target as Element).closest === 'function'
      ? ((event.target as Element).closest('a[href]') as HTMLAnchorElement | null)
      : null;
    if (!elem || elem.hasAttribute('download')) return;
    const targetAttr = (elem.getAttribute('target') || '').trim().toLowerCase();
    if (targetAttr && targetAttr !== '_self') return;
    let parsed: URL;
    try {
      parsed = new URL(elem.href, location.origin);
    } catch {
      return;
    }
    const lokaalTarget = lokaalDoelDienst(parsed);
    if (!lokaalTarget || parsed.origin === location.origin || parsed.searchParams.get('handoff')) return;
    const route = resolveCanonicalRoute();
    if (!ecosystemSessionLikely()) {
      if (lokaalTarget === 'identity' && !parsed.searchParams.has('returnTo') && !isLokaleIdentityHost(location.hostname)) {
        const terug = new URL(location.href);
        terug.searchParams.delete('handoff');
        parsed.searchParams.set('returnTo', terug.toString());
        if (route.lang && !parsed.searchParams.has('lang')) parsed.searchParams.set('lang', route.lang);
        event.preventDefault();
        go(parsed.toString());
      }
      return;
    }
    event.preventDefault();
    const tab = decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] || '');
    const doelPad = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    void assignCanonicalService(
      lokaalTarget,
      parsed.toString(),
      {
        service: route.service || 'hub',
        tabContext: ecosystemTabContext(),
        sourceOrigin: location.origin
      },
      tab,
      doelPad
    );
  });
}

function ensureAssignPatch() {
  bindLokaalMultiHostClick();
  if (patchTried || typeof location === 'undefined') return;
  patchTried = true;
  const proto = Location.prototype.assign;
  try {
    nativeAssign = (url: string | URL) => proto.call(location, url);
  } catch {
    nativeAssign = (url: string | URL) => {
      location.href = String(url);
    };
  }
  const patched = (url: string | URL) => {
    const href = String(url);
    try {
      let parsed = new URL(href, location.origin);
      const route = resolveCanonicalRoute();
      if (!ecosystemSessionLikely()) {
        const lokaalTargetUit = lokaalDoelDienst(parsed);
        if (
          lokaalTargetUit === 'identity' &&
          parsed.origin !== location.origin &&
          !parsed.searchParams.has('returnTo') &&
          !isLokaleIdentityHost(location.hostname)
        ) {
          const terug = new URL(location.href);
          terug.searchParams.delete('handoff');
          parsed.searchParams.set('returnTo', terug.toString());
          if (route.lang && !parsed.searchParams.has('lang')) parsed.searchParams.set('lang', route.lang);
          go(parsed.toString());
          return;
        }
        go(href);
        return;
      }
      if (
        parsed.origin === location.origin &&
        parsed.pathname === '/' &&
        !parsed.search &&
        isLokaalMultiHostOmgeving() &&
        isLokaleIdentityHost(location.hostname)
      ) {
        const lokaalTerug = leesVeiligLokaalReturnTo();
        if (lokaalTerug) {
          if (lokaalTerug.origin === location.origin || lokaalTerug.searchParams.get('handoff')) {
            go(lokaalTerug.toString());
            return;
          }
          parsed = lokaalTerug;
        }
      }
      const target =
        Object.entries(domains).find(([, value]) => value === parsed.origin || value === parsed.hostname || value === parsed.host)?.[0] ||
        lokaalDoelDienst(parsed) ||
        '';
      if (skipIntercept(parsed, target, route.service || 'hub')) {
        go(href);
        return;
      }
      const tab = decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] || '');
      const doelPad = isLokaalMultiHostOmgeving() ? `${parsed.pathname}${parsed.search}${parsed.hash}` : '';
      void assignCanonicalService(
        target,
        parsed.toString(),
        {
          service: route.service || 'hub',
          tabContext: ecosystemTabContext(),
          sourceOrigin: location.origin
        },
        tab,
        doelPad
      );
    } catch {
      go(href);
    }
  };
  try {
    Object.defineProperty(Location.prototype, 'assign', {
      configurable: true,
      writable: true,
      value(this: Location, url: string | URL) {
        if (this !== location) {
          proto.call(this, url);
          return;
        }
        patched(url);
      }
    });
  } catch {
    try {
      location.assign = patched;
    } catch {}
  }
}

if (typeof window !== 'undefined' && typeof location !== 'undefined') {
  ensureAssignPatch();
}
