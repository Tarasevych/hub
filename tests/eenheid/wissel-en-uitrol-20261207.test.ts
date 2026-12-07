// RELEASE-001 (R1.5, R2.1, R2.2, R3.4, R3.5-B):
// - huidigeDienstUitHost() voor alle 11 subdomeinen + owner/session gating voor /api/owner/uitrol/achtergrond
// - taken-client.ts contextPayload in zowel haalTakenFederatieOverzicht als muteerGefedereerdeTaak (fix 403)
// - *Wissel wrappers zonder pre-flag montage van oude lagen & Werkblad v3 zonder blocks/data opstartstorm.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import { huidigeDienstUitHost, verversServerAchtergrondStand } from '../../src/platform/uitrol-achtergrond-beheer';
import { haalTakenFederatieOverzicht, muteerGefedereerdeTaak } from '../../src/taken/taken-client';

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
  const { check, einde } = checker('wissel-en-uitrol-20261207');

  // 1. huidigeDienstUitHost() ondersteunt alle 11 subdomeinen van het ecosysteem.
  const verwacht: Array<[string, string]> = [
    ['hub.tarasevych.com', 'hub'],
    ['admin.tarasevych.com', 'admin'],
    ['mail.tarasevych.com', 'mail'],
    ['ai.tarasevych.com', 'ai'],
    ['cloud.tarasevych.com', 'cloud'],
    ['id.tarasevych.com', 'identity'],
    ['mcp.tarasevych.com', 'mcp'],
    ['huis.tarasevych.com', 'huis'],
    ['crm.tarasevych.com', 'crm'],
    ['api.tarasevych.com', 'api'],
    ['github.tarasevych.com', 'github'],
  ];
  const fouten = verwacht
    .map(([host, exp]) => ({ host, exp, got: huidigeDienstUitHost(host) }))
    .filter((x) => x.got !== x.exp);
  check(
    'huidigeDienstUitHost() herkent alle 11 subdomeinen correct (incl. huis, crm, api, github)',
    fouten.length === 0,
    fouten.map((x) => `${x.host}:${x.got}!=${x.exp}`).join(', '),
  );

  // 2. /api/owner/uitrol/achtergrond mag NIET aangeroepen worden zonder geautoriseerde eigenaar-sessie, en wel als eigenaar op bijv. huis.*.
  const g = globalThis as Record<string, unknown>;
  const vorigeWindow = Object.getOwnPropertyDescriptor(g, 'window');
  const vorigeDocument = Object.getOwnPropertyDescriptor(g, 'document');
  const vorigeLocation = Object.getOwnPropertyDescriptor(g, 'location');
  const vorigeSession = Object.getOwnPropertyDescriptor(g, 'sessionStorage');
  const vorigeLocal = Object.getOwnPropertyDescriptor(g, 'localStorage');
  const vorigeFetch = Object.getOwnPropertyDescriptor(g, 'fetch');

  try {
    const netwerkVerzoeken: Array<{ url: string; body: Record<string, unknown> | null }> = [];
    const nepWindow: Record<string, unknown> = {
      __TSV_PRESENTATION__: { session: 'out', domainAccountKey: 'anon' },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
      location: { hostname: 'huis.tarasevych.com', origin: 'https://huis.tarasevych.com', pathname: '/', search: '' },
      innerWidth: 1280,
      innerHeight: 800,
    };

    g.window = nepWindow;
    g.document = { documentElement: { lang: 'uk' }, visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined };
    g.location = nepWindow.location;
    g.sessionStorage = geheugenOpslag();
    g.localStorage = geheugenOpslag();
    g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      let parsed: Record<string, unknown> | null = null;
      if (typeof init?.body === 'string') { try { parsed = JSON.parse(init.body) as Record<string, unknown>; } catch { parsed = null; } }
      netwerkVerzoeken.push({ url, body: parsed });
      if (url === '/api/owner/uitrol/achtergrond') {
        return new Response(JSON.stringify({ run: null, goedgekeurd: [], lopendeUploads: [], githubBezig: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.startsWith('/api/owner/taken/federatie/')) {
        return new Response(JSON.stringify({ ok: true, versie: 1, items: [], bronnenStatus: [], totaal: 0, afgerondAantal: 0, bijgewerktOp: '2026-12-07T00:00:00Z' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    // A. Uitgelogd -> 0 calls naar /api/owner/uitrol/achtergrond
    await verversServerAchtergrondStand();
    const callsUitgelogd = netwerkVerzoeken.filter((x) => x.url === '/api/owner/uitrol/achtergrond').length;

    // B. Ingelogd maar geen eigenaar (non-owner) -> 0 calls naar /api/owner/uitrol/achtergrond (voorkomt 403)
    nepWindow.__TSV_PRESENTATION__ = { session: 'known', domainAccountKey: 'u-12345678', role: 'user', uitrolAchtergrond: false };
    await verversServerAchtergrondStand();
    const callsNietEigenaar = netwerkVerzoeken.filter((x) => x.url === '/api/owner/uitrol/achtergrond').length;

    // Controleer ook broncode van uitrol-achtergrond-beheer.ts dat eigenaar-gating/bootstrap-gating strikt afgedwongen is.
    const uitrolBron = readFileSync('src/platform/uitrol-achtergrond-beheer.ts', 'utf8');
    const heeftEigenaarPoort =
      uitrolBron.includes('uitrolAchtergrond') || uitrolBron.includes("role === 'owner'") || uitrolBron.includes("role !== 'owner'");
    check(
      'uitrol/achtergrond wordt niet gepolld bij uitgelogde of niet-eigenaar sessies',
      callsUitgelogd === 0 && callsNietEigenaar === 0 && heeftEigenaarPoort,
      `uitgelogd=${callsUitgelogd}, nietEigenaar=${callsNietEigenaar}, heeftPoort=${heeftEigenaarPoort}`,
    );

    // 3. taken-client.ts: zowel haalTakenFederatieOverzicht als muteerGefedereerdeTaak sturen service, tabContext en sourceOrigin mee (fix HTTP 403).
    nepWindow.__TSV_PRESENTATION__ = { session: 'known', domainAccountKey: 'u-owner01' };
    (g.location as Record<string, unknown>).hostname = 'hub.tarasevych.com';
    (g.location as Record<string, unknown>).origin = 'https://hub.tarasevych.com';
    (g.location as Record<string, unknown>).pathname = '/taken';
    (g.sessionStorage as Storage).setItem('tsv_tab_context_id', 'tab-test-taken');

    await haalTakenFederatieOverzicht({ bronnen: ['eigen'] });
    await muteerGefedereerdeTaak({ bron: 'eigen', actie: 'afronden', externId: 'taak-1' });

    const overzichtReq = netwerkVerzoeken.find((x) => x.url === '/api/owner/taken/federatie/overzicht');
    const muteerReq = netwerkVerzoeken.find((x) => x.url === '/api/owner/taken/federatie/muteren');
    check(
      'haalTakenFederatieOverzicht stuurt service, tabContext en sourceOrigin mee',
      Boolean(
        overzichtReq?.body &&
          typeof overzichtReq.body.service === 'string' &&
          overzichtReq.body.service.length > 0 &&
          typeof overzichtReq.body.tabContext === 'string' &&
          overzichtReq.body.tabContext.length > 0 &&
          overzichtReq.body.sourceOrigin === 'https://hub.tarasevych.com',
      ),
      JSON.stringify(overzichtReq?.body),
    );
    check(
      'muteerGefedereerdeTaak stuurt service, tabContext en sourceOrigin mee',
      Boolean(
        muteerReq?.body &&
          typeof muteerReq.body.service === 'string' &&
          muteerReq.body.service.length > 0 &&
          typeof muteerReq.body.tabContext === 'string' &&
          muteerReq.body.tabContext.length > 0 &&
          muteerReq.body.sourceOrigin === 'https://hub.tarasevych.com',
      ),
      JSON.stringify(muteerReq?.body),
    );
  } finally {
    if (vorigeWindow) Object.defineProperty(g, 'window', vorigeWindow); else delete g.window;
    if (vorigeDocument) Object.defineProperty(g, 'document', vorigeDocument); else delete g.document;
    if (vorigeLocation) Object.defineProperty(g, 'location', vorigeLocation); else delete g.location;
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
    if (vorigeLocal) Object.defineProperty(g, 'localStorage', vorigeLocal); else delete g.localStorage;
    if (vorigeFetch) Object.defineProperty(g, 'fetch', vorigeFetch); else delete g.fetch;
  }

  // 4. *Wissel wrappers & Werkblad v3: geen vroege montage of preloading van oude lagen vóór vlagresolutie.
  const afstemmingBron = readFileSync('src/AfstemmingWissel.tsx', 'utf8');
  const cloudWisselBron = readFileSync('src/CloudVnextWissel.tsx', 'utf8');
  const notitiesWisselBron = readFileSync('src/HubNotities.tsx', 'utf8');
  const domoticaWisselBron = readFileSync('src/DomoticaWeergave.tsx', 'utf8');
  const toegangBron = readFileSync('src/ToegangslaagWeergave.tsx', 'utf8');
  const verenigdBron = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');
  const werkbladBron = readFileSync('src/werkblad/Werkblad.tsx', 'utf8');

  check(
    'AfstemmingWissel importeert CanonicalImplementationTruthMatrix niet statisch (lazy-only)',
    !/^import\s+CanonicalImplementationTruthMatrix\s+from\s+/m.test(afstemmingBron) &&
      afstemmingBron.includes('lazy('),
  );
  check(
    'ToegangslaagWeergave rendert AccessPlanePanels niet als Suspense-fallback voor AanmeldVnextPanelen',
    !toegangBron.includes('fallback={panelen}'),
  );
  check(
    'VerenigdDienstApp.preloadCurrentView() preloadt geen CloudFunctioneelWeergave blind wanneer cloud-vnext actief kan zijn',
    !verenigdBron.includes("case 'cloud':\n      return import('./CloudFunctioneelWeergave')") &&
      verenigdBron.includes('cloud-vnext'),
  );
  check(
    '*Wissel-wrappers wachten op afgehandelde vlagstaat (klaar) voordat een laag gekozen wordt',
    notitiesWisselBron.includes('klaar') &&
      cloudWisselBron.includes('klaar') &&
      domoticaWisselBron.includes('klaar') &&
      afstemmingBron.includes('klaar') &&
      toegangBron.includes('useAanmeldVnextStaat') &&
      toegangBron.includes('klaar'),
  );
  check(
    'Werkblad.tsx start direct met WerkbladV3 (niet met haalWerkblad / blocks/data als primaire boot)',
    werkbladBron.includes('WerkbladV3') && !/useEffect\([^)]*haalWerkblad/.test(werkbladBron),
  );
  check(
    'VerenigdDienstApp herhaalt bootstrap niet bij elke tabwissel binnen dezelfde dienst',
    /useEffect\(\(\)\s*=>\s*\{[^}]*void bootstrap\(silent\)\s*\},\s*\[service\]\s*\)/.test(verenigdBron),
  );
  const uitrolBeheerBron = readFileSync('src/platform/uitrol-achtergrond-beheer.ts', 'utf8');
  check(
    'uitrol-achtergrond-beheer forceert alleen bij canonical-auth-change en niet bij routine tsv:uitrol-auth',
    uitrolBeheerBron.includes("ev?.type === 'tsv:canonical-auth-change'") ||
      uitrolBeheerBron.includes('ev?.type === "tsv:canonical-auth-change"'),
  );

  // 5. Koud opstartgedrag van useAanmeldVnextStaat() en ToegangslaagWeergave (lege sessionStorage vóór bootstrap -> skelet, nooit oude AccessPlanePanels).
  try {
    delete g.window;
    delete g.document;
    delete g.location;
    nepBrowser('https://id.tarasevych.com', 'uk');
    const nepSession = geheugenOpslag();
    g.sessionStorage = nepSession;
    g.localStorage = geheugenOpslag();
    (g.window as Record<string, unknown>).__TSV_PRESENTATION__ = { session: 'known', domainAccountKey: 'u-owner01' };
    (g.location as Record<string, unknown>).pathname = '/aanmeldmethoden';
    (g.location as Record<string, unknown>).href = 'https://id.tarasevych.com/aanmeldmethoden';

    const { useAanmeldVnextStaat } = await import('../../src/aanmeld-vnext/aanmeld-vlag');
    const { default: AccessPlaneView } = await import('../../src/ToegangslaagWeergave');
    const { hydrateVlaggen } = await import('../../src/functievlag-lezen');

    let koudStaat: { aan: boolean; klaar: boolean } | null = null;
    function StaatProbe() {
      koudStaat = useAanmeldVnextStaat();
      return createElement('span', null, `${koudStaat.aan}:${koudStaat.klaar}`);
    }
    renderToStaticMarkup(createElement(StaatProbe));
    check(
      'useAanmeldVnextStaat() geeft { aan: false, klaar: false } bij lege sessionStorage vóór vlaghydratatie',
      koudStaat !== null && koudStaat.aan === false && koudStaat.klaar === false,
      JSON.stringify(koudStaat),
    );

    const koudHtml = renderToStaticMarkup(createElement(AccessPlaneView, { tab: 'methods', lang: 'uk', mode: 'identity' }));
    check(
      'ToegangslaagWeergave (methods) toont niet-blokkerend laadskelet vóór vlagresolutie en monteert GEEN oude AccessPlanePanels',
      koudHtml.includes('tsv-skelet') &&
        koudHtml.includes('aria-busy="true"') &&
        !koudHtml.includes('access-plane-section') &&
        !koudHtml.includes('aanmeldmethoden-google'),
      koudHtml.slice(0, 220),
    );

    const securityHtml = renderToStaticMarkup(createElement(AccessPlaneView, { tab: 'security', lang: 'uk', mode: 'identity' }));
    check(
      'ToegangslaagWeergave blokkeert andere tabbladen (security) NIET op aanmeldVnextKlaar',
      !securityHtml.includes('tsv-skelet') && securityHtml.includes('access-plane-section'),
    );

    // Warm sessionStorage hint vóór vlaghydratatie blijft ook { aan: true, klaar: false } -> toont skelet totdat bootstrap/vlaggen klaar is.
    nepSession.setItem('mr-vlag:aanmeldmethoden-vnext', '1');
    let hintStaat: { aan: boolean; klaar: boolean } | null = null;
    function HintProbe() {
      hintStaat = useAanmeldVnextStaat();
      return createElement('span', null, `${hintStaat.aan}:${hintStaat.klaar}`);
    }
    renderToStaticMarkup(createElement(HintProbe));
    const hintHtml = renderToStaticMarkup(createElement(AccessPlaneView, { tab: 'methods', lang: 'uk', mode: 'identity' }));
    check(
      'useAanmeldVnextStaat() wacht ook bij sessionStorage-hint op klaar=true en toont skelet zonder vroege montage',
      hintStaat !== null && hintStaat.aan === true && hintStaat.klaar === false && hintHtml.includes('tsv-skelet'),
      JSON.stringify(hintStaat),
    );
    nepSession.removeItem('mr-vlag:aanmeldmethoden-vnext');

    hydrateVlaggen('u-owner01', [{ key: 'aanmeldmethoden-vnext', value: true, variant: 'aan', reason: 'STATIC' }]);
    let klaarStaat: { aan: boolean; klaar: boolean } | null = null;
    function KlaarProbe() {
      klaarStaat = useAanmeldVnextStaat();
      return createElement('span', null, `${klaarStaat.aan}:${klaarStaat.klaar}`);
    }
    renderToStaticMarkup(createElement(KlaarProbe));
    check(
      'useAanmeldVnextStaat() geeft { aan: true, klaar: true } direct na hydrateVlaggen()',
      klaarStaat !== null && klaarStaat.aan === true && klaarStaat.klaar === true,
      JSON.stringify(klaarStaat),
    );

    hydrateVlaggen('u-owner01', [{ key: 'aanmeldmethoden-vnext', value: false, variant: 'uit', reason: 'DISABLED' }]);
    const uitHtml = renderToStaticMarkup(createElement(AccessPlaneView, { tab: 'methods', lang: 'uk', mode: 'identity' }));
    check(
      'ToegangslaagWeergave (methods) toont AccessPlanePanels zodra aanmeldmethoden-vnext expliciet UIT en klaar=true is',
      !uitHtml.includes('tsv-skelet') && uitHtml.includes('access-plane-section'),
    );
  } finally {
    if (vorigeWindow) Object.defineProperty(g, 'window', vorigeWindow); else delete g.window;
    if (vorigeDocument) Object.defineProperty(g, 'document', vorigeDocument); else delete g.document;
    if (vorigeLocation) Object.defineProperty(g, 'location', vorigeLocation); else delete g.location;
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
    if (vorigeLocal) Object.defineProperty(g, 'localStorage', vorigeLocal); else delete g.localStorage;
  }

  // 6. Ontdubbeling enkelvoudige pagina-aanroepen (blokken/laden SWR + accountmenu loadInFlight + apparaat-bevestiging SSE-koppeling).
  try {
    delete g.window;
    delete g.document;
    delete g.location;
    nepBrowser('https://hub.tarasevych.com', 'uk');
    g.sessionStorage = geheugenOpslag();
    g.localStorage = geheugenOpslag();
    (g.window as Record<string, unknown>).__TSV_PRESENTATION__ = { session: 'known', domainAccountKey: 'u-alice' };
    (g.sessionStorage as Storage).setItem('tsv_tab_context_id', 'tab-blokken-swr');
    let blokkenFetches = 0;
    g.fetch = (async (input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/api/owner/hub/werkblad/v3/blokken/laden')) {
        blokkenFetches += 1;
        return new Response(JSON.stringify({ aan: false, ruimte: 'prive' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const { laadBlokken } = await import('../../src/werkblad/blokken/api');
    const { wisV3SWR } = await import('../../src/werkblad/api-v3');
    wisV3SWR();
    await Promise.all([
      laadBlokken(undefined, false, 'u-alice', 'gebruiker'),
      laadBlokken(undefined, false, 'u-alice', 'gebruiker'),
    ]);
    await laadBlokken(undefined, false, 'u-alice', 'gebruiker');
    const naAliceSWR = blokkenFetches;
    await laadBlokken(undefined, false, 'u-bob', 'gebruiker');
    const naBob = blokkenFetches;
    wisV3SWR();
    await laadBlokken(undefined, false, 'u-alice', 'gebruiker');
    const naWis = blokkenFetches;
    check(
      'laadBlokken() voegt gelijktijdige calls samen, gebruikt 12s SWR per account+profiel en wist mee via wisV3SWR()',
      naAliceSWR === 1 && naBob === 2 && naWis === 3,
      `naAliceSWR=${naAliceSWR}, naBob=${naBob}, naWis=${naWis}`,
    );

    const accountMenuBron = readFileSync('src/CanoniekAccountMenu.tsx', 'utf8');
    const apparaatLuisterBron = readFileSync('src/apparaat-bevestiging/Luisteraar.tsx', 'utf8');
    check(
      'CanoniekAccountMenu ontdubbelt load() (in-flight + korte cooldown) bij hover+click op avatar',
      accountMenuBron.includes('loadInFlightRef') && accountMenuBron.includes('lastLoadMetaRef'),
    );
    check(
      'ApparaatLuisteraar gebruikt abonneerVerbinding + geluidRef zonder effect-herstart op geluid-wijziging',
      apparaatLuisterBron.includes('abonneerVerbinding') &&
        apparaatLuisterBron.includes('geluidRef') &&
        /\[vlag,\s*ctx,\s*laad\]/.test(apparaatLuisterBron),
    );
  } finally {
    if (vorigeWindow) Object.defineProperty(g, 'window', vorigeWindow); else delete g.window;
    if (vorigeDocument) Object.defineProperty(g, 'document', vorigeDocument); else delete g.document;
    if (vorigeLocation) Object.defineProperty(g, 'location', vorigeLocation); else delete g.location;
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
    if (vorigeLocal) Object.defineProperty(g, 'localStorage', vorigeLocal); else delete g.localStorage;
    if (vorigeFetch) Object.defineProperty(g, 'fetch', vorigeFetch); else delete g.fetch;
  }

  return einde();
}
