// Gate 2 regressietest (RELEASE-001 Shard 1):
// 1. hydrateVlaggen(null, []) wist verouderde mr-vlag:* sleutels in sessionStorage bij eerste signed-out bootstrap
// 2. Lege vlagcache herstelt na TTL_MS (30s) via laadVlaggen() zonder vast te lopen op lege-cache-kortsluiting
// 3. Race tussen trage laadVlaggen() en snellere vlaggenVernieuwen() / vlaggenGebruiker(null) (uitloggen)
// 4. forceerVlag: true op /api/ofrep/v1/evaluate/flags/:key wordt niet genegeerd door vlagInBundel
// 5. uitrol-achtergrond-beheer.ts staat owner-polling toe na signed-out -> owner bootstrap en vóór setEcosystemSessionLikely
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

function geheugenOpslag(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => { m.clear(); },
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
  };
}

function installeerOmgeving(opts: {
  hostname?: string;
  pres?: Record<string, unknown>;
  sessionInit?: Record<string, string>;
  localInit?: Record<string, string>;
} = {}) {
  const g = globalThis as Record<string, unknown>;
  const luisteraars = new Map<string, Set<(ev: Event) => void>>();
  const session = geheugenOpslag();
  const local = geheugenOpslag();
  for (const [k, v] of Object.entries(opts.sessionInit || {})) session.setItem(k, v);
  for (const [k, v] of Object.entries(opts.localInit || {})) local.setItem(k, v);

  class NepCustomEvent<T = unknown> {
    type: string;
    detail: T;
    constructor(type: string, init?: { detail?: T }) {
      this.type = type;
      this.detail = (init?.detail as T) ?? (undefined as T);
    }
  }

  const hostname = opts.hostname ?? 'hub.tarasevych.com';
  const origin = `https://${hostname}`;
  const loc = { hostname, origin, pathname: '/', search: '', hash: '', href: `${origin}/` };
  const win: Record<string, unknown> = {
    __TSV_PRESENTATION__: opts.pres ?? { session: 'known', domainAccountKey: 'u1' },
    addEventListener: (t: string, f: (ev: Event) => void) => {
      if (!luisteraars.has(t)) luisteraars.set(t, new Set());
      luisteraars.get(t)!.add(f);
    },
    removeEventListener: (t: string, f: (ev: Event) => void) => {
      luisteraars.get(t)?.delete(f);
    },
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      for (const f of [...(luisteraars.get(ev.type) || [])]) f(ev as unknown as Event);
      return true;
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    location: loc,
    innerWidth: 1280,
    innerHeight: 800,
  };

  g.window = win;
  g.document = {
    documentElement: { lang: 'uk', dataset: {}, style: {}, toggleAttribute: () => undefined },
    head: { appendChild: () => undefined },
    querySelectorAll: () => [],
    createElement: () => ({ dataset: {} }),
    cookie: '',
    visibilityState: 'visible',
    hidden: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  g.location = loc;
  g.sessionStorage = session;
  g.localStorage = local;
  g.CustomEvent = NepCustomEvent;
  g.history = { state: null, replaceState: () => undefined, pushState: () => undefined };
  delete g.__TSV_BOOTSTRAP_AUTH__;
  new Function(readFileSync('public/canonical-service.js', 'utf8'))();

  return { win, session, local };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('gate2-vlaggen-en-uitrol-regressie-20261207');
  const g = globalThis as Record<string, unknown>;
  const vorige = {
    window: Object.getOwnPropertyDescriptor(g, 'window'),
    document: Object.getOwnPropertyDescriptor(g, 'document'),
    location: Object.getOwnPropertyDescriptor(g, 'location'),
    sessionStorage: Object.getOwnPropertyDescriptor(g, 'sessionStorage'),
    localStorage: Object.getOwnPropertyDescriptor(g, 'localStorage'),
    fetch: Object.getOwnPropertyDescriptor(g, 'fetch'),
    CustomEvent: Object.getOwnPropertyDescriptor(g, 'CustomEvent'),
    history: Object.getOwnPropertyDescriptor(g, 'history'),
    bootAuth: Object.getOwnPropertyDescriptor(g, '__TSV_BOOTSTRAP_AUTH__'),
  };

  try {
    // 1: hydrateVlaggen(null, []) bij allereerste signed-out bootstrap (prev === null) wist verouderde mr-vlag:*
    {
      const { session } = installeerOmgeving({
        pres: { session: 'out', domainAccountKey: 'anon' },
        sessionInit: { 'mr-vlag:werkblad-v3': '1' },
      });
      const vlagLezen = await import('../../src/functievlag-lezen');
      vlagLezen.hydrateVlaggen(null, []);
      check(
        'hydrateVlaggen(null, []) wist verouderde mr-vlag:* sleutels in sessionStorage',
        session.getItem('mr-vlag:werkblad-v3') === null,
        `mr-vlag:werkblad-v3=${String(session.getItem('mr-vlag:werkblad-v3'))}`,
      );
    }

    // 2: Lege vlagcache na bootstrap-fout (featureFlags: []) herstelt na 30s TTL via laadVlaggen()
    {
      installeerOmgeving({ localInit: { 'tsv-sessie-hint-v1': 'known' } });
      g.fetch = (async (url: RequestInfo | URL) => {
        if (String(url) === '/api/owner/session/bootstrap') {
          return new Response(JSON.stringify({
            state: 'authorized',
            user: { id: 'u1', role: 'owner', status: 'approved' },
            featureFlags: [],
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          vlaggen: [{ key: 'werkblad-v3', value: true, variant: 'aan', reason: 'STATIC' }],
        }), { status: 200 });
      }) as typeof fetch;

      const { api } = await import('../../src/platform/client');
      const vlagLezen = await import('../../src/functievlag-lezen');
      await api.post('/api/owner/session/bootstrap', { service: 'hub', tabContext: 'tab-1', sourceOrigin: 'https://hub.tarasevych.com' });
      const origNow = Date.now;
      Date.now = () => origNow() + 35_000;
      try {
        const m = await vlagLezen.laadVlaggen();
        check(
          'lege vlagcache herstelt na verstrijken van TTL_MS via laadVlaggen()',
          m.get('werkblad-v3')?.value === true,
          `recovered=${String(m.get('werkblad-v3')?.value ?? null)}`,
        );
      } finally {
        Date.now = origNow;
      }
    }

    // 3: Race tussen trage laadVlaggen() en snellere vlaggenVernieuwen() / vlaggenGebruiker(null)
    {
      installeerOmgeving({ localInit: { 'tsv-sessie-hint-v1': 'known' } });
      let nr = 0;
      g.fetch = (async () => {
        nr += 1;
        if (nr === 1) {
          await new Promise((r) => setTimeout(r, 60));
          return new Response(JSON.stringify({ vlaggen: [{ key: 'werkblad-v3', value: false, variant: 'uit', reason: 'STATIC' }] }), { status: 200 });
        }
        await new Promise((r) => setTimeout(r, 5));
        return new Response(JSON.stringify({ vlaggen: [{ key: 'werkblad-v3', value: true, variant: 'aan', reason: 'STATIC' }] }), { status: 200 });
      }) as typeof fetch;

      const vlagLezen = await import('../../src/functievlag-lezen');
      const trageP = vlagLezen.laadVlaggen(true);
      await new Promise((r) => setTimeout(r, 10));
      await vlagLezen.vlaggenVernieuwen();
      const naSnelle = vlagLezen.vlagNu('werkblad-v3', false);
      await trageP;
      const naTrage = vlagLezen.vlagNu('werkblad-v3', false);
      check(
        'trage laadVlaggen() overschrijft nieuwere vlaggenVernieuwen()-waarden niet',
        naSnelle === true && naTrage === true,
        `naSnelle=${naSnelle}, naTrage=${naTrage}`,
      );

      g.fetch = (async () => {
        await new Promise((r) => setTimeout(r, 40));
        return new Response(JSON.stringify({ vlaggen: [{ key: 'werkblad-v3', value: true, variant: 'aan', reason: 'STATIC' }] }), { status: 200 });
      }) as typeof fetch;
      const voorLogoutP = vlagLezen.laadVlaggen(true);
      await new Promise((r) => setTimeout(r, 10));
      vlagLezen.vlaggenGebruiker(null);
      await voorLogoutP;
      check(
        'afgelopen laadVlaggen() herstelt geen vlaggen nadat gebruiker is uitgelogd (vlaggenGebruiker(null))',
        vlagLezen.vlagNu('werkblad-v3', false) === false,
        `waardeNaLogout=${vlagLezen.vlagNu('werkblad-v3', false)}`,
      );
    }

    // 4: forceerVlag: true op /api/ofrep/v1/evaluate/flags/:key mag niet door cache worden kortgesloten
    {
      installeerOmgeving({ localInit: { 'tsv-sessie-hint-v1': 'known' } });
      const aanroepen: string[] = [];
      g.fetch = (async (url: RequestInfo | URL) => {
        aanroepen.push(String(url));
        return new Response(JSON.stringify({ key: 'werkblad-v3', value: false, variant: 'uit', reason: 'STATIC' }), { status: 200 });
      }) as typeof fetch;
      const { api } = await import('../../src/platform/client');
      const vlagLezen = await import('../../src/functievlag-lezen');
      vlagLezen.hydrateVlaggen('u1', [{ key: 'werkblad-v3', value: true, variant: 'aan', reason: 'STATIC' }]);
      const res = await api.post('/api/ofrep/v1/evaluate/flags/werkblad-v3', {}, { forceerVlag: true });
      check(
        'forceerVlag: true op losse OFREP-evaluatie passeert de lokale cache naar de server',
        aanroepen.some((u) => u.includes('/api/ofrep/v1/evaluate/flags/werkblad-v3')) && res.data?.value === false,
        `aanroepen=${JSON.stringify(aanroepen)}, value=${res.data?.value}`,
      );
    }

    // 5: owner-polling op uitrol/achtergrond na signed-out -> owner bootstrap
    {
      installeerOmgeving({
        hostname: 'huis.tarasevych.com',
        pres: { session: 'out', domainAccountKey: 'anon' },
      });
      const aanroepen: string[] = [];
      g.fetch = (async (url: RequestInfo | URL) => {
        aanroepen.push(String(url));
        if (String(url) === '/api/owner/session/bootstrap') {
          return new Response(JSON.stringify({
            state: 'authorized',
            user: { id: 'u-owner', role: 'owner', status: 'approved' },
            uitrolAchtergrond: true,
            featureFlags: [],
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          nu: new Date().toISOString(),
          actieveVersie: '1.0.0',
          run: null,
          goedgekeurd: [],
          lopendeUploads: [],
          githubBezig: [],
          wachtend: 0,
          laatsteWachtendVersie: '',
        }), { status: 200 });
      }) as typeof fetch;

      const { api } = await import('../../src/platform/client');
      const uitrol = await import('../../src/platform/uitrol-achtergrond-beheer');
      const tabCtx = await import('../../src/tab-context');
      const stop = uitrol.startUitrolAchtergrondPolling();
      try {
        await api.post('/api/owner/session/bootstrap', { service: 'huis', tabContext: 'tab-1', sourceOrigin: 'https://huis.tarasevych.com' });
        tabCtx.setEcosystemSessionLikely(true);
        await new Promise((r) => setTimeout(r, 30));
        check(
          'eigenaar krijgt uitrol/achtergrond-polling na inloggen op eerder uitgelogde pagina',
          aanroepen.includes('/api/owner/uitrol/achtergrond'),
          `aanroepen=${JSON.stringify(aanroepen)}`,
        );
      } finally {
        stop();
      }
    }
  } finally {
    if (vorige.window) Object.defineProperty(g, 'window', vorige.window); else delete g.window;
    if (vorige.document) Object.defineProperty(g, 'document', vorige.document); else delete g.document;
    if (vorige.location) Object.defineProperty(g, 'location', vorige.location); else delete g.location;
    if (vorige.sessionStorage) Object.defineProperty(g, 'sessionStorage', vorige.sessionStorage); else delete g.sessionStorage;
    if (vorige.localStorage) Object.defineProperty(g, 'localStorage', vorige.localStorage); else delete g.localStorage;
    if (vorige.fetch) Object.defineProperty(g, 'fetch', vorige.fetch); else delete g.fetch;
    if (vorige.CustomEvent) Object.defineProperty(g, 'CustomEvent', vorige.CustomEvent); else delete g.CustomEvent;
    if (vorige.history) Object.defineProperty(g, 'history', vorige.history); else delete g.history;
    if (vorige.bootAuth) Object.defineProperty(g, '__TSV_BOOTSTRAP_AUTH__', vorige.bootAuth); else delete g.__TSV_BOOTSTRAP_AUTH__;
  }

  return einde();
}
