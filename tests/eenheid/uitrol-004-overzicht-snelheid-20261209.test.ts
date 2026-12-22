// UITROL-004: усунення 5,5 МБ роздуття POST /api/owner/uitrol/overzicht, миттєвий runsSynchroniseren у простої
// та ранній одноразовий префетч даних /updates паралельно із завантаженням чанка BeheerUitrolWeergave.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import { slankVoorstellenVoorOverzicht } from '../../backend/uitrol-goedkeuring';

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
  const { check, einde } = checker('uitrol-004-overzicht-snelheid-20261209');

  // ---------------------------------------------------------------- 1. slankVoorstellenVoorOverzicht: >95% схуднення на 50 історичних пропозиціях
  const grootDiff = '@@ -1,40 +1,40 @@\n' + '+regel uit diff van deploy-script\n'.repeat(3800); // ~133 КБ як на живому сервері
  const groteVerwijzingen = Array.from({ length: 55 }, (_, i) => ({
    soort: 'pr',
    id: i + 1,
    label: `№${i + 1}`,
    titel: { uk: `Історичне злиття компонента платформи номер ${i + 1}`, nl: `Historische samenvoeging nr. ${i + 1}` },
    waarom: { uk: 'Повністю інтегровано в основну гілку integratie з усіма перевірками безпеки та міграціями.'.repeat(4), nl: 'Volledig opgenomen in integratie.'.repeat(4) },
  }));

  const maakRij = (idx: number, status: string, versie: string, pakketAanwezig = false) => ({
    id: `voorstel-${idx}`,
    versie,
    status,
    pakketAanwezig,
    voorcontrole: {
      ok: status !== 'afgebroken',
      fouten: status === 'afgebroken' ? 1 : 0,
      waarschuwingen: 1,
      tijd: '2026-12-09T18:00:00Z',
      controles: [
        { id: 'structuur', niveau: 'ok', uk: 'Структура в нормі', nl: 'Structuur ok' },
        { id: 'ontwikkelarchief', niveau: status === 'afgebroken' ? 'fout' : 'ok', uk: 'Досьє TRACE-001', nl: 'TRACE-001', details: ['dossier.tijdlijn'] },
        { id: 'risico', niveau: 'letop', uk: 'Ризикові файли', nl: 'Risicobestanden', details: ['deploy/backup-maken.sh'], vlaggen: [{ pad: 'deploy/backup-maken.sh', diff: grootDiff }] },
      ],
    } as Record<string, unknown>,
    pakketMeta: {
      agent: 'antigravity',
      auteur: 'Тарасевич Павло',
      commit: 'a60ccaaf07de95c462960537a771c58a3aa3f84f',
      manifest: {
        schema: 1,
        versie,
        auteur: 'Тарасевич Павло',
        deelnemers: [{ soort: 'mens', naam: 'Тарасевич Павло', rollen: ['auteur'] }, { soort: 'ai', naam: 'antigravity', rollen: ['ontwikkeling'] }],
        beschrijving: { uk: { titel: `Випуск ${versie}`, samenvatting: 'Опис змін' } },
        verwijzingen: groteVerwijzingen,
      },
    } as Record<string, unknown>,
  });

  const ruweLijst = [
    maakRij(0, 'wacht-op-goedkeuring', '20261209-201500', false),
    maakRij(1, 'geinstalleerd', '20261209-192500', false), // actieveVersie
    maakRij(2, 'mislukt', '20261209-170500', true), // pakketAanwezig = true
    ...Array.from({ length: 8 }, (_, i) => maakRij(3 + i, 'geinstalleerd', `20261208-1${i}0000`, false)),
    ...Array.from({ length: 39 }, (_, i) => maakRij(11 + i, 'afgebroken', `20261206-15${String(i).padStart(2, '0')}00`, false)),
  ];

  const ruwChars = JSON.stringify(ruweLijst).length;
  const slank = slankVoorstellenVoorOverzicht(ruweLijst, '20261209-192500');
  const slankChars = JSON.stringify(slank).length;

  check(
    'slankVoorstellenVoorOverzicht: зменшує розмір 50 пропозицій із >5 МБ на >95% (<350 КБ разом із повною очікуючою)',
    ruwChars > 5_000_000 && slankChars < 350_000 && (1 - slankChars / ruwChars) > 0.95,
    JSON.stringify({ ruwChars, slankChars, reductiePct: Math.round((1 - slankChars / ruwChars) * 1000) / 10 }),
  );

  const wachtRij = slank[0];
  const wachtRisico = ((wachtRij.voorcontrole?.controles as Array<Record<string, unknown>>) || []).find((c) => c.id === 'risico');
  const wachtManifest = (wachtRij.pakketMeta?.manifest as Record<string, unknown>) || {};
  check(
    'slankVoorstellenVoorOverzicht: очікуюча пропозиція (wacht-op-goedkeuring) зберігає повні vlaggen для RodeVlaggen і повні verwijzingen',
    Array.isArray(wachtRisico?.vlaggen)
      && (wachtRisico?.vlaggen as unknown[]).length === 1
      && Array.isArray(wachtManifest.verwijzingen)
      && (wachtManifest.verwijzingen as unknown[]).length === 55,
  );

  const actieveRij = slank[1];
  const hervatRij = slank[2];
  const afgebrokenRij = slank[20];
  const afgControles = (afgebrokenRij.voorcontrole?.controles as Array<Record<string, unknown>>) || [];
  const afgRisico = afgControles.find((c) => c.id === 'risico') || {};
  const afgManifest = (afgebrokenRij.pakketMeta?.manifest as Record<string, unknown>) || {};
  check(
    'slankVoorstellenVoorOverzicht: закриті afgebroken зберігають усі статуси/причини voorcontrole і deelnemers, але без важких vlaggen і verwijzingen',
    afgControles.length === 3
      && !('vlaggen' in afgRisico)
      && Array.isArray(afgRisico.details)
      && !('verwijzingen' in afgManifest)
      && Array.isArray(afgManifest.deelnemers)
      && Array.isArray(((actieveRij.pakketMeta?.manifest as Record<string, unknown>) || {}).verwijzingen)
      && Array.isArray(((hervatRij.pakketMeta?.manifest as Record<string, unknown>) || {}).verwijzingen),
  );
  check(
    'slankVoorstellenVoorOverzicht: не мутує вхідні об’єкти з бази',
    'vlaggen' in (((ruweLijst[20].voorcontrole?.controles as Array<Record<string, unknown>>) || [])[2] || {}),
  );

  // R3: у штатному режимі без активної черги (30 пропозицій = чинний випуск + історичні) розмір voorstellen < 80 КБ, щоб увесь /overzicht вкладався в < 120 КБ.
  const normaleLijst = slankVoorstellenVoorOverzicht(ruweLijst.slice(1, 31), '20261209-192500');
  const normaleBytes = Buffer.byteLength(JSON.stringify(normaleLijst), 'utf8');
  check(
    'R3: 30 штатних пропозицій у slankVoorstellenVoorOverzicht займають < 80 КБ (ціль /overzicht < 120 КБ)',
    normaleBytes < 80_000,
    JSON.stringify({ normaleBytes }),
  );

  // ---------------------------------------------------------------- 2. voorlaad.ts: одноразовий ранній префетч без подвійних запитів і без застарілого кешу
  const g = globalThis as Record<string, unknown>;
  const vorigeFetch = Object.getOwnPropertyDescriptor(g, 'fetch');
  const vorigeWindow = Object.getOwnPropertyDescriptor(g, 'window');
  const vorigeDocument = Object.getOwnPropertyDescriptor(g, 'document');
  const vorigeLocation = Object.getOwnPropertyDescriptor(g, 'location');
  const vorigeSession = Object.getOwnPropertyDescriptor(g, 'sessionStorage');
  const vorigeLocal = Object.getOwnPropertyDescriptor(g, 'localStorage');
  try {
    const nepDoc = {
      hidden: false,
      cookie: '',
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined }, classList: { contains: () => false, add: () => undefined, remove: () => undefined } },
    };
    const nepWin = {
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

    const tellers: Record<string, number> = {};
    Object.defineProperty(g, 'fetch', {
      configurable: true,
      writable: true,
      value: async (url: string) => {
        const pad = String(url);
        tellers[pad] = (tellers[pad] || 0) + 1;
        return new Response(JSON.stringify({ pad, poging: tellers[pad], runs: [], pogingen: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    const voorlaad = await import('../../src/uitrol/voorlaad');
    voorlaad.wisUitrolVoorlaad();
    const ctx = { service: 'admin', tabContext: 'tab-uitrol-004', sourceOrigin: 'https://admin.tarasevych.com' };

    // Крок А: BeheerConsoleWeergave запускає префетч ще під час завантаження чанка BeheerUitrolWeergave
    voorlaad.voorlaadUitrolGegevens(ctx);
    // Навіть якщо відповідь встигла надійти ДО монтування BeheerUitrolWeergave:
    await new Promise((r) => setTimeout(r, 30));

    // Крок Б: BeheerUitrolWeergave монтується і споживає вже готовий префетч за 0 додаткових мережевих запитів
    const [ov1, runs1, pog1] = await Promise.all([
      voorlaad.neemVoorgeladenOverzicht(ctx),
      voorlaad.neemVoorgeladenRuns(ctx, 5),
      voorlaad.neemVoorgeladenPogingen(ctx, 5),
    ]);
    check(
      'voorlaad.ts: BeheerUitrolWeergave споживає вже завершений префетч без повторного мережевого запиту (рівно по 1 виклику)',
      tellers['/api/owner/uitrol/overzicht'] === 1
        && tellers['/api/owner/uitrol/runs'] === 1
        && tellers['/api/owner/uitrol/pogingen'] === 1
        && (ov1.data as { poging: number }).poging === 1
        && (runs1.data as { poging: number }).poging === 1
        && (pog1.data as { poging: number }).poging === 1,
      JSON.stringify(tellers),
    );

    // Крок В: наступне опитування (одноразовий слот уже спожито) йде на сервер по свіжі дані
    const ov2 = await voorlaad.neemVoorgeladenOverzicht(ctx);
    check(
      'voorlaad.ts: слот одноразовий — наступний виклик laden() отримує свіжі дані з сервера',
      tellers['/api/owner/uitrol/overzicht'] === 2 && (ov2.data as { poging: number }).poging === 2,
      JSON.stringify(tellers),
    );

    // Крок Г: forceer=true або wisUitrolVoorlaad() скидає префетч і завжди йде на сервер
    voorlaad.voorlaadUitrolGegevens(ctx);
    await new Promise((r) => setTimeout(r, 20));
    const ovForceer = await voorlaad.neemVoorgeladenOverzicht(ctx, true);
    check(
      'voorlaad.ts: forceer=true ігнорує префетч і виконує свіжий запит із forceer',
      tellers['/api/owner/uitrol/overzicht'] === 4 && (ovForceer.data as { poging: number }).poging === 4,
      JSON.stringify(tellers),
    );
  } finally {
    if (vorigeFetch) Object.defineProperty(g, 'fetch', vorigeFetch); else delete g.fetch;
    if (vorigeWindow) Object.defineProperty(g, 'window', vorigeWindow); else delete g.window;
    if (vorigeDocument) Object.defineProperty(g, 'document', vorigeDocument); else delete g.document;
    if (vorigeLocation) Object.defineProperty(g, 'location', vorigeLocation); else delete g.location;
    if (vorigeSession) Object.defineProperty(g, 'sessionStorage', vorigeSession); else delete g.sessionStorage;
    if (vorigeLocal) Object.defineProperty(g, 'localStorage', vorigeLocal); else delete g.localStorage;
  }

  // ---------------------------------------------------------------- 3. Перевірка серверного fast-path runsSynchroniseren та фронтенд-інтеграції
  const runsTs = readFileSync('backend/uitrol-uitvoeringen.ts', 'utf8');
  const goedkTs = readFileSync('backend/uitrol-goedkeuring.ts', 'utf8');
  const consoleTsx = readFileSync('src/BeheerConsoleWeergave.tsx', 'utf8');
  const uitrolTsx = readFileSync('src/BeheerUitrolWeergave.tsx', 'utf8');
  const achtTs = readFileSync('src/platform/uitrol-achtergrond-beheer.ts', 'utf8');

  check(
    'backend/uitrol-uitvoeringen.ts: має швидкий відбиток файлів statusBestandenVinger, stat перед readFile логів і кеш завершених запусків/подій',
    runsTs.includes('statusBestandenVinger')
      && runsTs.includes('klaarRunVinger')
      && runsTs.includes('verwerkteEvents')
      && runsTs.includes('const eigenSt = await stat(eigenPad)'),
  );
  check(
    'backend/uitrol-goedkeuring.ts: overzicht використовує OVERZICHT_VOORSTELLEN_SQL + slankVoorstellenVoorOverzicht, а achtergrondStand — Promise.all',
    goedkTs.includes('OVERZICHT_VOORSTELLEN_SQL')
      && goedkTs.includes('slankVoorstellenVoorOverzicht(voorstelRows, actieveVersie)')
      && goedkTs.includes('const [live, goedgekeurdRes, uploadRes, wachtRes, githubRes] = await Promise.all(['),
  );
  check(
    'фронтенд: BeheerConsoleWeergave прелоадить BeheerUitrolWeergave + voorlaadUitrolGegevens, а /achtergrond на /updates відкладено на 2,5 с',
    consoleTsx.includes('voorlaadUitrolGegevens(context)')
      && uitrolTsx.includes('neemVoorgeladenOverzicht(context, forceerSync)')
      && achtTs.includes('opUpdatesPagina')
      && achtTs.includes('2_500'),
  );

  return einde();
}
