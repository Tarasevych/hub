// RELEASE-001 (R1.5, R2.1, R2.2, R3.4, R3.5-B):
// - huidigeDienstUitHost() voor alle 11 subdomeinen + owner/session gating voor /api/owner/uitrol/achtergrond
// - taken-client.ts contextPayload in zowel haalTakenFederatieOverzicht als muteerGefedereerdeTaak (fix 403)
// - *Wissel wrappers zonder pre-flag montage van oude lagen & Werkblad v3 zonder blocks/data opstartstorm.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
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
      afstemmingBron.includes('klaar'),
  );
  check(
    'Werkblad.tsx start direct met WerkbladV3 (niet met haalWerkblad / blocks/data als primaire boot)',
    werkbladBron.includes('WerkbladV3') && !/useEffect\([^)]*haalWerkblad/.test(werkbladBron),
  );

  return einde();
}
