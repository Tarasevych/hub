// Gate 2 regressietest (RELEASE-001 shard 2):
// 1. werkblad/api-v3.ts laadV3() SWR-cache moet per account + ruimte gesleuteld zijn en force-refresh race-vrij afhandelen.
// 2. ecosysteem-opslag.ts haalProfielVanServer() mag een nieuwere force-refresh niet overschrijven of lopende coalescing verwijderen.
// 3. toestemming.ts leesKeuze() moet bij ongeldige localStorage-waarde op standaardopslag alsnog de geldige gedeelde cookie lezen.
// 4. public/canonical-service.js replaceLegacy() + taal-controller.ts: ?lang=nl/uk mag na history.replaceState niet door servertaal worden overschreven.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

export async function main(): Promise<number> {
  const { check, einde } = checker('paletten-swr-en-taal-regressie-20261207');
  const g = globalThis as Record<string, unknown>;
  const vorigeWindow = Object.getOwnPropertyDescriptor(g, 'window');
  const vorigeDocument = Object.getOwnPropertyDescriptor(g, 'document');
  const vorigeLocation = Object.getOwnPropertyDescriptor(g, 'location');
  const vorigeHistory = Object.getOwnPropertyDescriptor(g, 'history');
  const vorigeNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
  const vorigeSession = Object.getOwnPropertyDescriptor(g, 'sessionStorage');
  const vorigeLocal = Object.getOwnPropertyDescriptor(g, 'localStorage');
  const vorigeFetch = Object.getOwnPropertyDescriptor(g, 'fetch');

  try {
    const ss = geheugenOpslag();
    const ls = geheugenOpslag();
    const nepLoc: Record<string, unknown> = {
      hostname: 'hub.tarasevych.com',
      origin: 'https://hub.tarasevych.com',
      pathname: '/',
      search: '?lang=nl',
      hash: '',
      protocol: 'https:',
      replace: () => undefined,
    };
    const nepDoc: Record<string, unknown> = {
      cookie: '',
      documentElement: {
        lang: 'uk',
        style: { visibility: '', setProperty: () => undefined },
        classList: { contains: () => false, add: () => undefined, remove: () => undefined },
        dataset: {},
      },
      visibilityState: 'visible',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      head: { appendChild: () => undefined },
      createElement: () => ({ getContext: () => null, dataset: {} }),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    const nepHistory = {
      replaceState: (_s: unknown, _t: string, url: string) => {
        const u = new URL(url, String(nepLoc.origin));
        nepLoc.pathname = u.pathname;
        nepLoc.search = u.search;
        nepLoc.hash = u.hash;
      },
    };
    const nepWin: Record<string, unknown> = {
      __TSV_PRESENTATION__: { lang: 'uk', session: 'known', domainAccountKey: 'u-alice' },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
      location: nepLoc,
    };

    g.sessionStorage = ss;
    g.localStorage = ls;
    g.location = nepLoc;
    g.document = nepDoc;
    g.history = nepHistory;
    g.window = nepWin;
    Object.defineProperty(g, 'navigator', { value: { language: 'uk-UA' }, configurable: true });

    runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), {
      window: nepWin,
      location: nepLoc,
      history: nepHistory,
      document: nepDoc,
      sessionStorage: ss,
      addEventListener: () => undefined,
      Date, Math, Number, String, Object, Array, JSON, URLSearchParams, URL,
    });
    const rt = nepWin.__TSV_CANONICAL_SERVICE__ as { replaceLegacy: () => boolean };

    // 1. replaceLegacy() + taal-controller: ?lang=nl moet behouden blijven na history.replaceState.
    const reloaded = rt.replaceLegacy();
    const taalCtrl = await import('../../src/taal-controller');
    const initLang = taalCtrl.resolveInitialLanguage();
    const resolvedLang = taalCtrl.resolveAccountLanguage(initLang, 'uk');
    check(
      'replaceLegacy(?lang=nl) via history.replaceState behoudt expliciete taalkeuze ondanks servertaal uk',
      reloaded === false && initLang === 'nl' && resolvedLang === 'nl',
      `reloaded=${String(reloaded)}, initLang=${initLang}, resolvedLang=${resolvedLang}`,
    );

    // 2. toestemming.ts: beschadigde localStorage op één subdomein mag geldige gedeelde cookie niet verbergen.
    const toestemming = await import('../../src/toestemming/toestemming');
    nepDoc.cookie = '';
    nepLoc.hostname = 'hub.tarasevych.com';
    toestemming.bewaarKeuze(true, ls, 5000);
    const mailLs = geheugenOpslag();
    mailLs.setItem(toestemming.TOESTEMMING_SLEUTEL, '{kapot');
    g.localStorage = mailLs;
    nepLoc.hostname = 'mail.tarasevych.com';
    const mailKeuze = toestemming.leesKeuze(mailLs);
    check(
      'leesKeuze() valt terug op geldige gedeelde cookie wanneer localStorage op een ander subdomein beschadigd is',
      mailKeuze !== null && mailKeuze.analyse === true && mailKeuze.tijd === 5000,
      JSON.stringify(mailKeuze),
    );
    g.localStorage = ls;

    // 3. werkblad/api-v3.ts: SWR-cache mag nooit het werkblad van een ander account of andere ruimte (prive/technisch) teruggeven.
    let serverUser = 'u-alice';
    let serverSpace = 'prive';
    let v3Fetches = 0;
    g.fetch = (async () => {
      v3Fetches++;
      return new Response(
        JSON.stringify({
          aan: true,
          ruimte: serverSpace,
          bestaat: true,
          achtergrond: 'nacht',
          layouts: {
            computer: {
              layout: {
                versie: 1,
                breedte: 1200,
                items: [{ instanceId: `inst-${serverUser}-${serverSpace}`, itemId: 'wdg:begroeting', kind: 'widget', x: 0, y: 0, w: 300, h: 100 }],
              },
              versie: 1,
              bijgewerktOp: 1000,
            },
          },
          persoonlijk: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const apiV3 = await import('../../src/werkblad/api-v3');
    apiV3.wisV3SWR();
    const resAlice = await apiV3.laadV3();
    serverUser = 'u-bob';
    serverSpace = 'technisch';
    nepWin.__TSV_PRESENTATION__ = { lang: 'uk', session: 'known', domainAccountKey: 'u-bob' };
    ss.setItem('tsv-weergave-account', 'u-bob');
    ss.setItem('tsv-weergave-ruimte', 'technisch');
    const resBob = await apiV3.laadV3();
    const aliceId = resAlice.aan ? resAlice.layouts.computer?.layout.items[0]?.instanceId : null;
    const bobId = resBob.aan ? resBob.layouts.computer?.layout.items[0]?.instanceId : null;
    check(
      'laadV3() isoleert SWR-cache per account en ruimte (geen lekkage van u-alice/prive naar u-bob/technisch binnen 12s)',
      v3Fetches === 2 && aliceId === 'inst-u-alice-prive' && bobId === 'inst-u-bob-technisch' && resBob.ruimte === 'technisch',
      `fetches=${v3Fetches}, aliceId=${String(aliceId)}, bobId=${String(bobId)}, bobRuimte=${resBob.ruimte}`,
    );

    // 4. ecosysteem-opslag.ts: langzame niet-geforceerde fetch mag nieuwere force=true uitkomst niet overschrijven of lopende coalescing wissen.
    const eco = await import('../../src/meldingen/ecosysteem/ecosysteem-opslag');
    const resolvers: Array<(v: Response) => void> = [];
    let ecoFetches = 0;
    g.fetch = ((_url: string) => {
      ecoFetches++;
      return new Promise<Response>((r) => { resolvers.push(r); });
    }) as typeof fetch;

    const pSlow = eco.haalProfielVanServer('u-race-a', 'prive', false);
    await tick();
    const pFast = eco.haalProfielVanServer('u-race-a', 'prive', true);
    await tick();
    resolvers[1](new Response(JSON.stringify({ ruimte: 'prive', profiel: { versie: 1, kanalen: {}, bijgewerktOp: 200 } }), { status: 200 }));
    await pFast;
    resolvers[0](new Response(JSON.stringify({ ruimte: 'prive', profiel: { versie: 1, kanalen: {}, bijgewerktOp: 100 } }), { status: 200 }));
    await pSlow;
    const naRace = await eco.haalProfielVanServer('u-race-a', 'prive', false);
    check(
      'haalProfielVanServer() laat verouderde in-flight respons nieuwere force=true cache niet overschrijven',
      naRace.bijgewerktOp === 200,
      `bijgewerktOp=${naRace.bijgewerktOp}`,
    );

    ecoFetches = 0;
    resolvers.length = 0;
    const fSlow = eco.haalProfielVanServer('u-race-b', 'prive', false);
    await tick();
    const fFast = eco.haalProfielVanServer('u-race-b', 'prive', true);
    await tick();
    resolvers[0](new Response('err', { status: 500 }));
    await fSlow;
    const fSub3 = eco.haalProfielVanServer('u-race-b', 'prive', false);
    await tick();
    const aantalNaFout = ecoFetches;
    resolvers[1]?.(new Response(JSON.stringify({ ruimte: 'prive', profiel: { versie: 1, kanalen: {}, bijgewerktOp: 300 } }), { status: 200 }));
    resolvers[2]?.(new Response(JSON.stringify({ ruimte: 'prive', profiel: { versie: 1, kanalen: {}, bijgewerktOp: 301 } }), { status: 200 }));
    await Promise.all([fFast, fSub3]);
    check(
      'haalProfielVanServer() verwijdert lopende force=true belofte niet bij afronden van oudere mislukte fetch (coalescing blijft intact)',
      aantalNaFout === 2,
      `fetchCount=${aantalNaFout}`,
    );
  } finally {
    if (vorigeWindow) Object.defineProperty(g, 'window', vorigeWindow); else delete g.window;
    if (vorigeDocument) Object.defineProperty(g, 'document', vorigeDocument); else delete g.document;
    if (vorigeLocation) Object.defineProperty(g, 'location', vorigeLocation); else delete g.location;
    if (vorigeHistory) Object.defineProperty(g, 'history', vorigeHistory); else delete g.history;
    if (vorigeNavigator) Object.defineProperty(g, 'navigator', vorigeNavigator); else delete g.navigator;
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
    if (vorigeLocal) Object.defineProperty(g, 'localStorage', vorigeLocal); else delete g.localStorage;
    if (vorigeFetch) Object.defineProperty(g, 'fetch', vorigeFetch); else delete g.fetch;
  }

  return einde();
}
