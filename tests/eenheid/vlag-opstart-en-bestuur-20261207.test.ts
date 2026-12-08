// RELEASE-001 (R1.1, R1.7, R4): gecentraliseerde bootstrap-hydratatie van functievlaggen, OFREP-kortsluiting,
// governance-validatie (conflicten/afhankelijkheden/veroudering) en veilige import van scripts/nahaduvannya-sync.mjs.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import * as vlaggenShared from '../../shared/vlaggen';

const OFREP_WRAPPER_BESTANDEN = [
  'src/aanmeld-vnext/aanmeld-vlag.ts',
  'src/accountmenu-v2/vlag.ts',
  'src/accountmenu-v3/vlag.ts',
  'src/afstemming-vnext/afstemming-vlag.ts',
  'src/apparaat-bevestiging/vlag.ts',
  'src/bijlage-v2/vlag.ts',
  'src/cloud-vnext/cloud-vlag.ts',
  'src/foto/foto-vlaggen.ts',
  'src/huis/huis-vlag.ts',
  'src/integraties/catalogus-vlag.ts',
  'src/mail-zoeken-v2/vlag.ts',
  'src/meldingen/v2/vlag.ts',
  'src/mobiel-veilig/vlag.ts',
  'src/notities/notities-vlag.ts',
  'src/tech/TechLaag.tsx',
  'src/telegram-aanmelden/vlag.ts',
  'src/uitrol/uitrol-vlag.ts',
  'src/verbindingen/verbindingen-vlag.ts',
];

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

export async function main(): Promise<number> {
  const { check, einde } = checker('vlag-opstart-en-bestuur-20261207');

  const g = globalThis as Record<string, unknown>;
  const vorigeWindow = Object.getOwnPropertyDescriptor(g, 'window');
  const vorigeDocument = Object.getOwnPropertyDescriptor(g, 'document');
  const vorigeLocation = Object.getOwnPropertyDescriptor(g, 'location');
  const vorigeSession = Object.getOwnPropertyDescriptor(g, 'sessionStorage');
  const vorigeLocal = Object.getOwnPropertyDescriptor(g, 'localStorage');
  const vorigeFetch = Object.getOwnPropertyDescriptor(g, 'fetch');
  const vorigeCustomEvent = Object.getOwnPropertyDescriptor(g, 'CustomEvent');

  try {
    const luisteraars = new Map<string, Set<(ev: Event) => void>>();
    const verzondenEvents: Array<{ type: string; detail: unknown }> = [];
    const session = geheugenOpslag();
    const local = geheugenOpslag();
    session.setItem('mr-vlag:test-sentinel', '1');

    class NepCustomEvent<T = unknown> {
      type: string;
      detail: T;
      constructor(type: string, init?: { detail?: T }) {
        this.type = type;
        this.detail = (init?.detail as T) ?? (undefined as T);
      }
    }

    const nepWindow: Record<string, unknown> = {
      __TSV_PRESENTATION__: { session: 'known', domainAccountKey: 'u1' },
      addEventListener: (t: string, f: (ev: Event) => void) => {
        if (!luisteraars.has(t)) luisteraars.set(t, new Set());
        luisteraars.get(t)!.add(f);
      },
      removeEventListener: (t: string, f: (ev: Event) => void) => {
        luisteraars.get(t)?.delete(f);
      },
      dispatchEvent: (ev: { type: string; detail?: unknown }) => {
        verzondenEvents.push({ type: ev.type, detail: ev.detail });
        for (const f of luisteraars.get(ev.type) || []) f(ev as unknown as Event);
        return true;
      },
      setTimeout,
      clearTimeout,
    };

    const netwerkAanroepen: Array<{ url: string; method: string; body: unknown }> = [];
    const bootstrapFlags = [
      { key: 'werkblad-v3', value: true, variant: 'aan', reason: 'STATIC' },
      { key: 'notities-vnext', value: false, variant: 'uit', reason: 'STATIC' },
      { key: 'cloud-vnext', value: true, variant: 'aan', reason: 'STATIC' },
    ];

    g.window = nepWindow;
    g.document = { documentElement: { lang: 'uk' }, cookie: '', visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined };
    g.location = { hostname: 'hub.tarasevych.com', origin: 'https://hub.tarasevych.com', pathname: '/', search: '', href: 'https://hub.tarasevych.com/' };
    g.sessionStorage = session;
    g.localStorage = local;
    g.CustomEvent = NepCustomEvent;
    g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = String(init?.method || 'GET').toUpperCase();
      let body: unknown = null;
      if (typeof init?.body === 'string') { try { body = JSON.parse(init.body); } catch { body = init.body; } }
      netwerkAanroepen.push({ url, method, body });
      if (url === '/api/owner/session/bootstrap') {
        return new Response(
          JSON.stringify({
            state: 'authorized',
            user: { id: 'u1', role: 'owner', email: 'eigenaar@example.invalid' },
            uitrolAchtergrond: true,
            analyticsConsent: true,
            analyticsConsentUpdatedAt: 1733572800000,
            featureFlags: bootstrapFlags,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ vlaggen: bootstrapFlags }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const { api } = await import('../../src/platform/client');
    const vlagLezen = await import('../../src/functievlag-lezen');

    // 1. Bootstrap hydrateert vlaggen synchroon en schakelt extra netwerkverzoeken uit.
    const bootRes = await api.post('/api/owner/session/bootstrap', { service: 'hub', tabContext: 'tab-1', sourceOrigin: 'https://hub.tarasevych.com' });
    const heeftHydrate = typeof (vlagLezen as Record<string, unknown>).hydrateVlaggen === 'function';
    const heeftUseVlagStaat = typeof (vlagLezen as Record<string, unknown>).useVlagStaat === 'function';
    check('functievlag-lezen exporteert hydrateVlaggen en useVlagStaat', heeftHydrate && heeftUseVlagStaat);
    check(
      'bootstrap hydrateert featureFlags zonder extra /api/flags of /api/ofrep verzoek',
      Array.isArray(bootRes.data?.featureFlags) &&
        vlagLezen.vlaggenBekend() === true &&
        vlagLezen.vlagNu('werkblad-v3', false) === true &&
        vlagLezen.vlagNu('notities-vnext', true) === false &&
        netwerkAanroepen.filter((x) => x.url.includes('/api/flags') || x.url.includes('/api/ofrep/')).length === 0,
    );

    // 2. Herhaalde calls naar laadVlaggen(), /api/flags en /api/ofrep/v1/evaluate/flags/* veroorzaken geen netwerkstorm.
    await vlagLezen.laadVlaggen();
    const ofrepUitCache = await api.post('/api/ofrep/v1/evaluate/flags/werkblad-v3', { service: 'hub', tabContext: 'tab-1' });
    const flagsUitCache = await api.post('/api/flags', { service: 'hub', tabContext: 'tab-1', sleutels: ['werkblad-v3', 'notities-vnext'] });
    const extraVlagVerzoeken = netwerkAanroepen.filter((x) => x.url.includes('/api/flags') || x.url.includes('/api/ofrep/')).length;
    check(
      'OFREP en /api/flags kortsluiten lokaal na bootstrap-hydratatie (0 netwerkverzoeken)',
      extraVlagVerzoeken === 0 &&
        ofrepUitCache.data?.value === true &&
        Array.isArray(flagsUitCache.data?.vlaggen),
      `extraVlagVerzoeken=${extraVlagVerzoeken}`,
    );

    // 3. Idempotente hydrateVlaggen wist sessionStorage NIET en verstuurt geen onnodige mr:vlaggen-vernieuwd.
    const eventsVoor = verzondenEvents.filter((e) => e.type === 'mr:vlaggen-vernieuwd').length;
    if (heeftHydrate) {
      const fn = (vlagLezen as { hydrateVlaggen: (uid: string | null, items: unknown) => void }).hydrateVlaggen;
      fn('u1', bootstrapFlags);
    }
    const eventsNa = verzondenEvents.filter((e) => e.type === 'mr:vlaggen-vernieuwd').length;
    check(
      'identieke hydrateVlaggen behoudt mr-vlag:* cache en zendt geen overbodig mr:vlaggen-vernieuwd event',
      eventsNa === eventsVoor && session.getItem('mr-vlag:test-sentinel') === '1',
    );

    // 4. Uitgelogde sessie weigert /api/flags met 401 OWNER_SESSION_REQUIRED zonder netwerkverzoek.
    nepWindow.__TSV_PRESENTATION__ = { session: 'out', domainAccountKey: 'anon' };
    const voorUit = netwerkAanroepen.length;
    let uitFout = 0;
    try {
      await api.post('/api/flags', { service: 'hub', tabContext: 'tab-1' });
    } catch (e) {
      uitFout = Number((e as { status?: number })?.status || 0);
    }
    check(
      'zonder sessie (hint=out) weigert /api/flags direct met 401 zonder fetch',
      uitFout === 401 && netwerkAanroepen.length === voorUit,
      `status=${uitFout}`,
    );

    // 5. Alle 18 losse OFREP-wrappers delegeren aan centrale cache i.p.v. directe /api/ofrep/v1/evaluate/flags/ fetch.
    const wrappersMetDirectOfrep = OFREP_WRAPPER_BESTANDEN.filter((pad) =>
      readFileSync(pad, 'utf8').includes('/api/ofrep/v1/evaluate/flags/'),
    );
    check(
      'alle 18 OFREP-wrappermodules sturen geen losse /api/ofrep/v1/evaluate/flags/* verzoeken meer',
      wrappersMetDirectOfrep.length === 0,
      wrappersMetDirectOfrep.join(', '),
    );

    // 6. Governance-metadata en valideerVlaggenCombinatie() in shared/vlaggen.ts (R4).
    const valideerFn = (vlaggenShared as Record<string, unknown>).valideerVlaggenCombinatie as
      | ((standen: Record<string, boolean>) => { ok: boolean; fouten?: unknown[]; conflicten?: unknown[]; ontbreekt?: unknown[]; waarschuwingen?: unknown[] })
      | undefined;
    check('shared/vlaggen.ts exporteert valideerVlaggenCombinatie()', typeof valideerFn === 'function');
    if (typeof valideerFn === 'function') {
      const leeg = valideerFn({});
      const maquetteZonderAtelier = valideerFn({
        'identiteit-account-atelier': false,
        'identiteit-account-maquette': true,
      });
      const maquetteMetAtelier = valideerFn({
        'identiteit-account-atelier': true,
        'identiteit-account-maquette': true,
      });
      check(
        'valideerVlaggenCombinatie detecteert ontbrekende vereiste vlag (identiteit-account-maquette zonder atelier) en accepteert geldige combinatie',
        Boolean(leeg && typeof leeg.ok === 'boolean') &&
          maquetteZonderAtelier.ok === false &&
          maquetteMetAtelier.ok === true,
      );
    }

    // 7. scripts/nahaduvannya-sync.mjs mag bij gebundelde import NOOIT process.exit(2) aanroepen (R1.7).
    const origArgv1 = process.argv[1];
    const origExit = process.exit;
    let exitAangeroepen: number | null = null;
    try {
      process.argv[1] = resolve('dist-server/start.mjs');
      (process as unknown as { exit: (code?: number) => never }).exit = ((code?: number) => {
        exitAangeroepen = code ?? 0;
        throw new Error(`ONVERWACHT_PROCESS_EXIT_${exitAangeroepen}`);
      }) as (code?: number) => never;
      const syncMod = await import(pathToFileURL(resolve('scripts/nahaduvannya-sync.mjs')).href);
      check(
        'scripts/nahaduvannya-sync.mjs stopt NIET met exit(2) wanneer argv[1] een bundel (dist-server/start.mjs) is',
        exitAangeroepen === null && typeof syncMod.parseNahaduvannyaMd === 'function',
      );
    } finally {
      process.argv[1] = origArgv1;
      (process as unknown as { exit: typeof process.exit }).exit = origExit;
    }
  } finally {
    if (vorigeWindow) Object.defineProperty(g, 'window', vorigeWindow); else delete g.window;
    if (vorigeDocument) Object.defineProperty(g, 'document', vorigeDocument); else delete g.document;
    if (vorigeLocation) Object.defineProperty(g, 'location', vorigeLocation); else delete g.location;
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
    if (vorigeLocal) Object.defineProperty(g, 'localStorage', vorigeLocal); else delete g.localStorage;
    if (vorigeFetch) Object.defineProperty(g, 'fetch', vorigeFetch); else delete g.fetch;
    if (vorigeCustomEvent) Object.defineProperty(g, 'CustomEvent', vorigeCustomEvent); else delete g.CustomEvent;
  }

  return einde();
}
