// UITROL-003: прискорення /updates, усунення конфліктів контексту/вікна, миттєвий вибір версії GitHub і одне підтвердження Passkey замість двох.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import { uitrolGithubOntvangenRoutes } from '../../backend/uitrol-github-ontvangen';
import { deelFoutTekst, verwachteUitdaging } from '../../src/agenten/ai-beleid-hulp';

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
  const { check, einde } = checker('uitrol-003-snelheid-en-een-klik-20261209');

  // ---------------------------------------------------------------- 1. tab-context.ts: ізоляція вкладок та одноразове читання кукі передачі
  const g = globalThis as Record<string, unknown>;
  const vorige = {
    window: Object.getOwnPropertyDescriptor(g, 'window'),
    document: Object.getOwnPropertyDescriptor(g, 'document'),
    location: Object.getOwnPropertyDescriptor(g, 'location'),
    sessionStorage: Object.getOwnPropertyDescriptor(g, 'sessionStorage'),
    localStorage: Object.getOwnPropertyDescriptor(g, 'localStorage'),
    fetch: Object.getOwnPropertyDescriptor(g, 'fetch'),
  };
  try {
    let cookieWaarde = '';
    let cookieSchrijfTeller = 0;
    const nepDoc = {
      hidden: false,
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined }, classList: { contains: () => false, add: () => undefined, remove: () => undefined } },
      get cookie() { return cookieWaarde; },
      set cookie(v: string) {
        cookieSchrijfTeller += 1;
        const deel = String(v || '').split(';')[0] || '';
        const i = deel.indexOf('=');
        if (i < 0) return;
        const naam = deel.slice(0, i).trim();
        const val = deel.slice(i + 1).trim();
        const wissen = /Max-Age=0\b/i.test(v) || !val;
        const paren = cookieWaarde.split('; ').filter((s) => s && !s.startsWith(`${naam}=`));
        if (!wissen) paren.push(`${naam}=${val}`);
        cookieWaarde = paren.join('; ');
      },
    };
    const nepWin: Record<string, unknown> = {
      name: '',
      setTimeout, clearTimeout, setInterval, clearInterval,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => true,
      location: { href: 'https://admin.tarasevych.com/updates', hostname: 'admin.tarasevych.com', host: 'admin.tarasevych.com', pathname: '/updates', search: '', hash: '', protocol: 'https:', origin: 'https://admin.tarasevych.com' },
    };
    g.window = nepWin;
    g.document = nepDoc;
    g.location = nepWin.location;
    g.sessionStorage = geheugenOpslag();
    g.localStorage = geheugenOpslag();
    nepBrowser('https://admin.tarasevych.com');

    const tc = await import('../../src/tab-context');
    const { magSamenvoegen } = await import('../../src/platform/client');
    const tabA = randomBytes(24).toString('hex');
    const tabB = randomBytes(24).toString('hex');

    // Вкладка A закривається/переходить і пише кукі передачі tsv_tab_overdracht.
    tc.bewaarTabOverdracht(tabA);
    check(
      'tab-context: bewaarTabOverdracht записує tsv_tab_overdracht',
      cookieWaarde.includes(`tsv_tab_overdracht=${tabA}.`),
      cookieWaarde,
    );

    // Вкладка B ВЖЕ має власний window.name — вона НЕ має перехоплювати tabA і ламати свій контекст.
    nepWin.name = `tarasevych-tab:${tabB}|session:known|sidebar:closed`;
    (g.sessionStorage as Storage).clear();
    const gelezenB = tc.ecosystemTabContext();
    check(
      'tab-context: існуюча вкладка B не перехоплює чужий tsv_tab_overdracht іншої вкладки A',
      gelezenB === tabB && String(nepWin.name).startsWith(`tarasevych-tab:${tabB}`),
      `gelezenB=${gelezenB}, win=${String(nepWin.name)}`,
    );

    // Повторні виклики ecosystemTabContext() на рендері НЕ перезаписують document.cookie.
    const schrijfVoor = cookieSchrijfTeller;
    tc.ecosystemTabContext();
    tc.ecosystemTabContext();
    tc.ecosystemTabContext();
    check(
      'tab-context: повторні виклики ecosystemTabContext() не перезаписують document.cookie',
      cookieSchrijfTeller === schrijfVoor,
      `voor=${schrijfVoor}, na=${cookieSchrijfTeller}`,
    );

    // Свіжа навігація без window.name (наприклад, перехід між піддоменами) забирає tabA ОДНОРАЗОВО і стирає кукі передачі.
    nepWin.name = '';
    (g.sessionStorage as Storage).clear();
    const gelezenNieuw = tc.ecosystemTabContext();
    check(
      'tab-context: свіжа сторінка без window.name переймає tsv_tab_overdracht одноразово й одразу очищує кукі',
      gelezenNieuw === tabA && !cookieWaarde.includes('tsv_tab_overdracht='),
      `gelezenNieuw=${gelezenNieuw}, cookie=${cookieWaarde}`,
    );

    // ---------------------------------------------------------------- 2. tech-opslag.ts: фоновий ruimtes-синхрон не зриває перший tech/status
    let resolveTechStatus: ((r: Response) => void) | null = null;
    g.fetch = ((input: RequestInfo | URL) => {
      const u = String(input);
      if (u.includes('/api/owner/tech/status')) {
        return new Promise<Response>((res) => { resolveTechStatus = res; });
      }
      return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }) as typeof fetch;

    const techOpslag = await import('../../src/tech/tech-opslag');
    const lopendStatus = techOpslag.techVernieuwen(true);
    // Поки /api/owner/tech/status ще в польоті, прилітає фоновий ruimtesVernieuwen() з prive (actie: false).
    techOpslag.techSynchroniseerRuimte('prive', null, { actie: false });
    if (resolveTechStatus) {
      (resolveTechStatus as (r: Response) => void)(new Response(JSON.stringify({
        nu: Date.now(),
        profiel: { profielId: 'p-1', rollen: ['eigenaar'], mogelijkheden: ['admin'], snelkoppelingenToegestaan: true, ervenNieuweTabbladen: false },
        activatie: { id: 'a-1', profielId: 'p-1', rollen: ['eigenaar'], mogelijkheden: ['admin'], reden: 'test', begin: Date.now(), eind: Date.now() + 3600_000, modus: 'tijd', herkomst: 'eigen' },
        catalogus: null,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    await lopendStatus;
    const stNa = techOpslag.techToestand();
    check(
      'tech-opslag: фонова синхронізація простору не відкидає відповідь першого /api/owner/tech/status',
      stNa.geladen === true && stNa.profiel?.profielId === 'p-1' && stNa.activatie?.id === 'a-1',
      JSON.stringify({ geladen: stNa.geladen, profiel: stNa.profiel?.profielId, activatie: stNa.activatie?.id }),
    );

    // ---------------------------------------------------------------- 3. client.ts: дедуплікація читаючих маршрутів /updates (без мутацій)
    check(
      'client.ts: magSamenvoegen об’єднує читаючі запити /updates і ніколи не об’єднує мутації',
      magSamenvoegen('POST', '/api/owner/admin/bootstrap', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/runs', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/pogingen', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/diagnose', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/github/laatste', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/stroom/stand', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/telegram/stand', false)
        && magSamenvoegen('POST', '/api/owner/uitrol/achtergrond', false)
        && magSamenvoegen('GET', '/api/version', false)
        && !magSamenvoegen('POST', '/api/owner/uitrol/github/ophalen', false)
        && !magSamenvoegen('POST', '/api/owner/uitrol/voorstel/goedkeuren', false)
        && !magSamenvoegen('POST', '/api/owner/uitrol/voorbereiders/toevoegen', false),
    );
  } finally {
    for (const [k, d] of Object.entries(vorige)) {
      if (d) Object.defineProperty(g, k, d);
      else delete g[k];
    }
  }

  // ---------------------------------------------------------------- 4. Одне підтвердження Passkey: GitHub/ophalen без step-up #1, налаштування зі step-up
  let sterkAangeroepen = 0;
  const ghRoutes = uitrolGithubOntvangenRoutes({
    requireSession: async (ev) => {
      const who = String((ev as { who?: string }).who || 'owner');
      const svc = String((ev as { service?: string }).service || 'admin');
      if (who === 'user') return { user: { id: 'u-2', email: 'user@example.test', role: 'member' }, service: svc };
      return { user: { id: 'u-owner', email: 'owner@example.test', role: 'owner' }, service: svc };
    },
    isEigenaar: (u) => u.role === 'owner',
    sterkeStapOp: async () => {
      sterkAangeroepen += 1;
      return { statusCode: 403, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'STEP_UP_STRONG_REQUIRED' }) };
    },
  });
  const nietEigenaarRes = await ghRoutes['POST /api/owner/uitrol/github/ophalen'][0]({ event: { who: 'user', service: 'admin', headers: {} }, body: {} } as never) as { statusCode: number; body: string };
  const buitenAdminRes = await ghRoutes['POST /api/owner/uitrol/github/ophalen'][0]({ event: { who: 'owner', service: 'hub', headers: {} }, body: {} } as never) as { statusCode: number; body: string };
  const instellenZonderSterk = await ghRoutes['POST /api/owner/uitrol/github/ontvangst/instellen'][0]({ event: { who: 'owner', service: 'admin', headers: {} }, body: {} } as never) as { statusCode: number; body: string };
  const sterkVoorOphalen = sterkAangeroepen;
  // Запит власника на ophalen з невалідним repo дійде до бізнес-логіки (400 REPO_ONGELDIG), НЕ викликаючи sterkeStapOp (0 додаткових Passkey).
  const ophalenEigenaar = await ghRoutes['POST /api/owner/uitrol/github/ophalen'][0]({ event: { who: 'owner', service: 'admin', headers: {} }, body: { repo: 'ongeldig' } } as never) as { statusCode: number; body: string };
  check(
    'backend/uitrol-github-ontvangen: POST /github/ophalen не питає Passkey #1 у власника, але відхиляє не-власника/не-admin і зберігає step-up на /instellen',
    nietEigenaarRes.statusCode === 403
      && buitenAdminRes.statusCode === 403
      && instellenZonderSterk.statusCode === 403
      && JSON.parse(instellenZonderSterk.body).error === 'STEP_UP_STRONG_REQUIRED'
      && sterkAangeroepen === sterkVoorOphalen
      && ophalenEigenaar.statusCode !== 403,
    JSON.stringify({ nietEigenaar: nietEigenaarRes.statusCode, buitenAdmin: buitenAdminRes.statusCode, instellen: instellenZonderSterk.statusCode, ophalen: ophalenEigenaar.statusCode, sterkDiff: sterkAangeroepen - sterkVoorOphalen }),
  );

  // ---------------------------------------------------------------- 5. Перевірка архітектурних виправлень фронтенду та бекенду
  const consoleTsx = readFileSync('src/BeheerConsoleWeergave.tsx', 'utf8');
  const uitrolTsx = readFileSync('src/BeheerUitrolWeergave.tsx', 'utf8');
  const uploadTsx = readFileSync('src/uitrol/Upload.tsx', 'utf8');
  const liveTsx = readFileSync('src/uitrol/LiveKaart.tsx', 'utf8');
  const zijkantTsx = readFileSync('src/uitrol/Zijkant.tsx', 'utf8');
  const bandTsx = readFileSync('src/platform/UitrolAchtergrondBand.tsx', 'utf8');
  const goedkTs = readFileSync('backend/uitrol-goedkeuring.ts', 'utf8');
  const stroomTs = readFileSync('backend/uitrol-stroom.ts', 'utf8');

  check(
    'BeheerConsoleWeergave: /updates не блокується на /api/owner/admin/bootstrap і ліниво вантажить підсторінки через lazyTech',
    consoleTsx.includes("ZELFSTANDIGE_ADMIN_TABS:ReadonlySet<AdminTabId>=new Set(['updates'])")
      && consoleTsx.includes("const AdminUitrolView=lazyTech(()=>import('./BeheerUitrolWeergave'))")
      && consoleTsx.includes("const AuditPagina=lazyTech(()=>import('./audit/AuditPagina'))"),
  );
  check(
    'BeheerUitrolWeergave: неактивні підвкладки ліниві (lazyTech), /runs+/pogingen паралельні, refreshSleutel не залежить від recent.length',
    uitrolTsx.includes("const Geschiedenis = lazyTech(() => import('./uitrol/Geschiedenis'))")
      && uitrolTsx.includes("const Voorbereiders = lazyTech(() => import('./uitrol/Voorbereiders'))")
      && uitrolTsx.includes('Promise.all([')
      && !uitrolTsx.includes('${recent.length}'),
  );
  check(
    'Upload.tsx: вибір відомої версії з uitgavenLijst без повторного запиту в GitHub, без дубля /pijplijn і без /voorbereiders/toevoegen',
    !uploadTsx.includes("'/api/owner/uitrol/pijplijn'")
      && !uploadTsx.includes("'/api/owner/uitrol/voorbereiders/toevoegen'")
      && uploadTsx.includes('ghLaatsteRef.current?.uitgaven?.some')
      && uploadTsx.includes('goedkeurenId(vs.id)'),
  );
  check(
    'LiveKaart + Zijkant + UitrolAchtergrondBand: без подвійного /live для старого запуску, лінивий /api/version і тихий простий без 3с тікера',
    liveTsx.includes('if (nieuwId && rVers)')
      && !zijkantTsx.includes("from './Voorbereiders'")
      && (zijkantTsx.includes('if (!versieGevraagd && data.stand?.versie) return;') || zijkantTsx.includes('moetZijkantVersieHerladen('))
      && bandTsx.includes('if (!heeftLopendOfVast) return undefined;'),
  );
  check(
    'backend: автоматичний грант власника для завантаження, паралельний overzicht і dirty-check у stroom/stand',
    goedkTs.includes('zorgVoorEigenaarUploadGrant')
      && goedkTs.includes('geslotenWachtVersies')
      && stroomTs.includes('stroomSyncVingerafdruk'),
  );

  // ---------------------------------------------------------------- 6. Ізоляція технічних бандлів (assets/tech/) та кросплатформний контроль
  const beleidOndertekenenTs = readFileSync('src/agenten/beleid-ondertekenen.ts', 'utf8');
  const techControleMjs = readFileSync('scripts/tech-bundels-controle.mjs', 'utf8');
  check(
    'beleid-ondertekenen.ts: відкритий модуль не імпортує статично технічну сторінку BeheerAiBeleidWeergave або src/uitrol/',
    beleidOndertekenenTs.includes("from './ai-beleid-hulp'")
      && !/from\s+['"][^'"]*BeheerAiBeleidWeergave['"]/.test(beleidOndertekenenTs)
      && !/from\s+['"][^'"]*uitrol\/fouten['"]/.test(beleidOndertekenenTs),
  );
  const uitd = await verwachteUitdaging({ version: 1, seq: 1, agents: {} } as never, 'nonce-1', 1700000000);
  const fout502 = deelFoutTekst('uk', 'overzicht', 'HTTP_502');
  check(
    'ai-beleid-hulp.ts: WYSIWYS-хеш/challenge та людиночитабельна помилка HTTP_502 працюють без залежності від src/uitrol/',
    /^[0-9a-f]{64}$/.test(uitd.hash)
      && uitd.challenge.length > 20
      && fout502.includes('502')
      && !fout502.includes('HTTP_502'),
    JSON.stringify({ hashLen: uitd.hash.length, challengeLen: uitd.challenge.length, fout502 }),
  );
  check(
    'tech-bundels-controle.mjs: кросплатформний CLI-запуск через pathToFileURL(resolve(process.argv[1]))',
    techControleMjs.includes('pathToFileURL(resolve(process.argv[1])).href'),
  );

  return einde();
}
