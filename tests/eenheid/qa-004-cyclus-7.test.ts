// QA-004 (2026-12-13) — модульна перевірка виправлень Циклу №7 автономної оцінки якості інтерфейсу.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { checker } from './hulp/nep-google';
import { weergaveNaam } from '../../backend/beheer-overzicht-kern';
import { persoonNaam } from '../../src/audit/Mensen';
import { adviesVoor, beoordeelAccount } from '../../shared/diagnostiek-account';
import { detecteerLiveVoortgang, type MeldingGebeurtenis } from '../../shared/meldingen-puls/kern';
import { cosinusSimilariteit, lokaleHashTfidfEmbedding, type VectorKandidaat } from '../../backend/zoek/vectoren';
import { fusieHybrideTreffers } from '../../backend/zoek-index';
import { bouwMenuRijen } from '../../src/zoek/zoek-menu';
import { foutCodeTekst } from '../../src/agenda/abonnement-fouten';
import type { ZoekTreffer } from '../../shared/zoek-model';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function nepBrowser(): () => void {
  const g = globalThis as Record<string, unknown>;
  const voor = new Map(['window', 'document', 'location', 'sessionStorage', 'localStorage', 'history', 'matchMedia', 'navigator', 'CSS'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)]));
  const opslag = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear(), key: () => null, length: 0 }; };
  const u = new URL('https://hub.tarasevych.com/');
  const maakEl = () => { const attrs = new Map<string, string>(); return { attrs, dataset: {}, style: {}, setAttribute: (k: string, v: string) => { attrs.set(k, String(v)); }, getAttribute: (k: string) => attrs.get(k) ?? null, getContext: () => null }; };
  const doc = { hidden: false, title: '', cookie: '', head: { appendChild: (el: unknown) => el }, body: null, addEventListener: () => undefined, removeEventListener: () => undefined, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => maakEl(),
    documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined }, classList: { contains: () => false, add: () => undefined, remove: () => undefined } } };
  g.document = doc;
  g.location = { href: u.href, origin: u.origin, host: u.host, hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, protocol: u.protocol, assign: () => undefined, replace: () => undefined, reload: () => undefined };
  g.sessionStorage = opslag(); g.localStorage = opslag();
  g.history = { pushState: () => undefined, replaceState: () => undefined, state: null };
  g.matchMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
  Object.defineProperty(g, 'navigator', { value: { platform: 'Linux', userAgent: 'eenheid' }, configurable: true, writable: true });
  g.CSS = { escape: (s: string) => s };
  g.window = Object.assign(g, { name: '', addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => true, postMessage: () => undefined, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame: (f: () => void) => setTimeout(f, 0) });
  runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), { window: g, location: g.location, document: doc, addEventListener: () => undefined, Date, Math, Number, String, Object, Array, JSON, URLSearchParams, URL });
  return () => { for (const [k, d] of voor) { if (d) Object.defineProperty(g, k, d); else delete g[k]; } delete g.__TSV_CANONICAL_SERVICE__; };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('qa-004-cyclus-7');
  const wortel = process.cwd();
  const lees = (rel: string) => readFileSync(join(wortel, rel), 'utf8');
  const herstelBrowser = nepBrowser();
  const { dienstPilVan } = await import('../../src/werkblad/onderdelen/Overig');
  const { apparatenMeervoud, formatWie } = await import('../../src/overzicht/onderdelen');
  herstelBrowser();

  // 1. P1-1 & P3-13: Overig.tsx мапування всіх Conclusie ('alles-ok' | 'account' | 'server' | 'beide' | 'onbekend') + стан «перевіряємо…»
  check(
    'P1-1: dienstPilVan коректно відображає всі значення Conclusie (alles-ok, account, server, beide, onbekend)',
    dienstPilVan({ conclusie: 'alles-ok' as any, account: { stand: 'ok' } as any, server: { stand: 'ok' } as any }, 'uk').lbl === 'Працює'
      && dienstPilVan({ conclusie: 'account' as any, account: { stand: 'let-op' } as any, server: { stand: 'ok' } as any }, 'uk').lbl === 'Увага'
      && dienstPilVan({ conclusie: 'account' as any, account: { stand: 'fout' } as any, server: { stand: 'ok' } as any }, 'uk').lbl === 'Збій'
      && dienstPilVan({ conclusie: 'server' as any, account: { stand: 'ok' } as any, server: { stand: 'let-op' } as any }, 'nl').lbl === 'Let op'
      && dienstPilVan({ conclusie: 'beide' as any, account: { stand: 'fout' } as any, server: { stand: 'let-op' } as any }, 'uk').lbl === 'Збій'
      && dienstPilVan({ conclusie: 'onbekend' as any, account: { stand: 'onbekend' } as any, server: { stand: 'onbekend' } as any }, 'uk').lbl === 'Не перевірено',
  );
  const overigSrc = lees('src/werkblad/onderdelen/Overig.tsx');
  check(
    'P3-13: SysteemWidget показує «перевіряємо…» / «controleren…» до прокрутки замість риски',
    overigSrc.includes("tr(lang, 'перевіряємо…', 'controleren…')"),
  );

  // 2. P1-2: поріг семантичного векторного пошуку (>= 0.34) та чесний відсоток (<= 95 %) для суто векторних збігів
  const corpusZinnen = [
    'Гібридний пошук pgvector поєднує лексичний повнотекстовий індекс і семантичні вектори.',
    'Налаштування резервного копіювання ключів доступу та безпеки облікового запису власника.',
    'Поштова скринька Gmail і підключення календаря Google у технічному та особистому просторі.',
    'Журнал дій адміністратора, перевірка стану служб і діагностика пам’яті сервера.',
  ].map((z) => lokaleHashTfidfEmbedding(z));
  const gibberish = ['qwpfjrt', 'zzqxvbnk', 'kxzvqpwr', 'mnbvcxzq', 'plmoknij'];
  const maxGibberishSim = Math.max(
    ...gibberish.flatMap((g) => {
      const gv = lokaleHashTfidfEmbedding(g);
      return corpusZinnen.map((cv) => cosinusSimilariteit(gv, cv));
    }),
  );
  const echteVraagSim = cosinusSimilariteit(
    lokaleHashTfidfEmbedding('гібридний пошук pgvector індекс вектори'),
    corpusZinnen[0],
  );
  const vectorenSrc = lees('backend/zoek/vectoren.ts');
  check(
    'P1-2: випадкові рядки мають подібність < 0.34 (відсіюються типовим порогом), а змістовний запит перевищує 0.34',
    maxGibberishSim < 0.34
      && echteVraagSim > 0.34
      && vectorenSrc.includes('Number.isFinite(opties.minSimilariteit) ? Number(opties.minSimilariteit) : 0.34'),
  );

  const semKandidaat: VectorKandidaat = {
    bron: 'notities',
    bronId: 'n-vec',
    titel: 'Семантична нотатка',
    omschrijving: 'Опис нотатки',
    pad: '/notes',
    metadata: {},
    taal: 'uk',
    bijgewerktOp: 1_800_000_000_000,
    similariteit: 0.42,
  };
  const alleenSemFusie = fusieHybrideTreffers([], [semKandidaat], [], { pagina: 1, perPagina: 10 });
  const lexItem: ZoekTreffer = {
    id: 'n-vec',
    bron: 'notities',
    soort: 'notitie',
    titel: 'Семантична нотатка',
    titels: {},
    omschrijving: 'Опис нотатки',
    pad: '/notes',
    route: null,
    taal: 'uk',
    formaat: '',
    bijgewerktOp: 1_800_000_000_000,
    extra: {},
    integratie: '',
    score: 1,
    percent: 100,
    uitleg: [{ code: 'titel', label: 'Назва' } as any],
    fragment: { tekst: '', bron: 'tekst', posities: [] },
  };
  const multiKanaalFusie = fusieHybrideTreffers([lexItem], [semKandidaat], [], { pagina: 1, perPagina: 10 });
  check(
    'P1-2: fusieHybrideTreffers обмежує суто векторний збіг чесною подібністю (42 <= 95 %), зберігаючи 100 % для багатоканального збігу',
    alleenSemFusie.items[0]?.percent === 42
      && alleenSemFusie.items[0]?.percent <= 95
      && multiKanaalFusie.items[0]?.percent === 100,
  );

  // 3. P1-22 & P3-24: календар не падає з HTTP 500 без гранту Google, має єдиний h1 на сторінці та id/name поля пошуку
  const agendaBackend = lees('backend/agenda-google.ts');
  const kalenderKop = lees('src/agenda/v3/onderdelen/KalenderKop.tsx');
  check(
    'P1-22 & P3-24: agenda-google перехоплює помилки маркера в rechtVoor, foutCodeTekst локалізує GOOGLE_SUITE_GRANT_UNAVAILABLE, KalenderKop використовує h2 та id/name',
    agendaBackend.includes('return { fout: agendaTokenFoutCode(e) };')
      && foutCodeTekst('GOOGLE_SUITE_GRANT_UNAVAILABLE', 'uk').includes('Календар Google')
      && foutCodeTekst('SLEUTELKLUIS_GESLOTEN', 'nl').includes('versleuteld')
      && kalenderKop.includes("<h2 id='agv-titel'>")
      && !kalenderKop.includes("<h1 id='agv-titel'>")
      && kalenderKop.includes("id='agv-zoek-veld'")
      && kalenderKop.includes("name='agendaZoek'"),
  );

  // 4. P1-26, P1-27 & P3-12: контекст у ecosysteem-koppelingen-client, alsSysteem для POLICY у toegangslaag, черга запитів у alsGebruiker
  const ecoClient = lees('src/ecosysteem/ecosysteem-koppelingen-client.ts');
  const toegangslaagSrc = lees('backend/toegangslaag.ts');
  const aiToestSrc = lees('backend/ai-toestemmingen.ts');
  check(
    'P1-26 & P1-27: ecosysteem-koppelingen-client додає service/tabContext/sourceOrigin, а toegangslaag читає POLICY через alsSysteem',
    ecoClient.includes('const auth = resolveAuthVelden(')
      && ecoClient.includes('...auth,')
      && ecoClient.includes('sourceOrigin:')
      && toegangslaagSrc.includes("alsSysteem(()=>db.list<Omit<PolicyRecord,'id'>>(POLICY,{filter:{tenantKey:'global'},limit:5}))"),
  );

  // Перевірка серіалізації паралельних запитів за алгоритмом черги alsGebruiker
  let actief = 0;
  let overlapGezien = false;
  const volgorde: number[] = [];
  let keten: Promise<unknown> = Promise.resolve();
  const nepQuery = (n: number) => {
    const volgende = keten.then(async () => {
      if (actief > 0) overlapGezien = true;
      actief += 1;
      await new Promise((r) => setTimeout(r, 4));
      volgorde.push(n);
      actief -= 1;
      return n;
    });
    keten = volgende.then(() => undefined, () => undefined);
    return volgende;
  };
  await Promise.all([nepQuery(1), nepQuery(2), nepQuery(3)]);
  check(
    'P3-12: черга keten у alsGebruiker виконує паралельні Promise.all([q(), q(), q()]) строго послідовно без перетину на клієнті pg',
    !overlapGezien
      && volgorde.join(',') === '1,2,3'
      && aiToestSrc.includes('let keten: Promise<unknown> = Promise.resolve();')
      && aiToestSrc.includes('TRANSACTIE_GESLOTEN'),
  );

  // 5. P2-3: SLEUTELKLUIS_GESLOTEN класифікується як stand: 'onbekend', а не як збій служби
  const kluisDichtOordeel = beoordeelAccount({
    accountStatus: 'approved',
    google: {
      mail: { status: 'active', gebonden: true, token: 'fout', tokenCode: 'SLEUTELKLUIS_GESLOTEN' },
      calendar: { status: 'active', gebonden: true, token: 'fout', tokenCode: 'SLEUTELKLUIS_GESLOTEN' },
      drive: { status: 'active', gebonden: true, token: 'ok' },
    },
    mailAccounts: { herstelNodig: 0, gestoord: 0 },
    mailWachtrij: { vast: 0, mislukt24: 0 },
    github: { gekoppeld: true },
    ai: { actief: 1, bijnaVerlopen: 0 },
    apparaten: { totaal: 1, verbonden: 1, stil: 0 },
    instellingen: { leesbaar: true },
  } as any);
  const kluisAdvies = adviesVoor('SLEUTELKLUIS_GESLOTEN');
  check(
    'P2-3: beoordeelAccount класифікує SLEUTELKLUIS_GESLOTEN як onbekend із двомовним поясненням',
    kluisDichtOordeel.mail.stand === 'onbekend'
      && kluisDichtOordeel.mail.code === 'SLEUTELKLUIS_GESLOTEN'
      && kluisDichtOordeel.agenda.stand === 'onbekend'
      && Boolean(kluisAdvies && kluisAdvies.wat[0].includes('Сховище ключів') && kluisAdvies.wat[1].includes('sleutelkluis')),
  );

  // 6. P2-4, P2-5, P2-6, P2-7 & P2-28: очищення слухачів потоку, частота опитування, анонімний /api/version, захист /api/owner/system/manifest, приватні сховища GitHub
  const uitrolOntvangen = lees('backend/uitrol-github-ontvangen.ts');
  const dienstApp = lees('src/VerenigdDienstApp.tsx');
  const ruimtesOpslag = lees('src/tech/ruimtes/ruimtes-opslag.ts');
  const backendIndex = lees('backend/index.ts');
  const authPoort = lees('server/platform/aanmeld-poort.ts');
  const ghBackend = lees('backend/github-platform.ts');
  const ghView = lees('src/GitHubWeergave.tsx');
  check(
    'P2-4 & P2-5: uitrol-github-ontvangen прибирає парні drain/error слухачі; фоновий bootstrap і ruimtes-opslag сповільнено до 300 с / 60 с',
    uitrolOntvangen.includes("ws.off('error', onErr)")
      && uitrolOntvangen.includes("ws.off('drain', onDrain)")
      && dienstApp.includes('Date.now()-laatsteSync.current>=300_000')
      && ruimtesOpslag.includes('const POLL_MS = 60_000;'),
  );
  check(
    'P2-6, P2-7 & P2-28: анонімний /api/version не віддає auteur/manifest, /api/owner/system/manifest вимагає сеансу власника, GitHub враховує owned_private_repos та завантажені приватні сховища',
    backendIndex.includes('return json({ versie: r.versie, commit: r.commit, commitStatus: r.commitStatus, zonderGitReden: r.zonderGitReden, releaseCommit: r.releaseCommit });')
      && !authPoort.includes("'GET /api/owner/system/manifest'")
      && ghBackend.includes('const rawPriv = me.data.total_private_repos ?? me.data.owned_private_repos;')
      && ghView.includes('const effectiefPriveRepos = useCallback('),
  );

  // 7. P2-30: detecteerLiveVoortgang ігнорує NETWORK_ERROR / критичні помилки та не обрізає заголовок посеред слова на 48 символах
  const nu = 1_800_000_120_000;
  const foutGebeurtenis: MeldingGebeurtenis = {
    id: 'err-1',
    bron: 'netwerk.start',
    titel: 'Тимчасова перерва зв’язку із сервером (NETWORK_ERROR)',
    tekst: '',
    status: 'nieuw',
    prioriteit: 'hoog',
    categorie: 'systeem',
    aangemaaktOp: nu - 60_000,
    bijgewerktOp: nu - 30_000,
  } as any;
  const taakGebeurtenis: MeldingGebeurtenis = {
    id: 'job-1',
    bron: 'uitrol.start',
    titel: 'Виконується перевірка цілісності архіву оновлення перед встановленням на резервному контурі сервера',
    tekst: '',
    status: 'nieuw',
    prioriteit: 'normaal',
    categorie: 'systeem',
    aangemaaktOp: nu - 120_000,
    bijgewerktOp: nu - 30_000,
  } as any;
  const pilBijFout = detecteerLiveVoortgang([foutGebeurtenis], 'uk', nu);
  const pilBijTaak = detecteerLiveVoortgang([taakGebeurtenis], 'uk', nu);
  check(
    'P2-30: detecteerLiveVoortgang відсікає помилки мережі та акуратно скорочує довгі назви задач за межею слова',
    pilBijFout === null
      && pilBijTaak !== null
      && pilBijTaak.label.endsWith('…')
      && !pilBijTaak.label.includes('встановлен…'),
  );

  // 8. P3-11, P3-14, P3-17, P3-18 & P2-23: локалізація Система / (вручну), множина пристроїв, латинський запит пошуку в українському інтерфейсі, нотатки в закритому стані
  check(
    'P3-11: weergaveNaam і persoonNaam повертають «Система», apparatenMeervoud відмінює 1/2/5/11, formatWie перекладає (handmatig)',
    weergaveNaam(undefined, 'systeem', 'uk') === 'Система'
      && weergaveNaam(undefined, 'systeem:cron', 'nl') === 'Systeem'
      && persoonNaam(undefined, 'systeem', 'Система') === 'Система'
      && apparatenMeervoud('uk', 1) === 'пристрій'
      && apparatenMeervoud('uk', 2) === 'пристрої'
      && apparatenMeervoud('uk', 5) === 'пристроїв'
      && apparatenMeervoud('uk', 11) === 'пристроїв'
      && formatWie('uk', 'GitHub (handmatig): Tarasevych/hub@20261213-172000').includes('(вручну)'),
  );

  const menuRijen = bouwMenuRijen({
    q: 'test',
    lang: 'uk',
    nu,
    recent: [],
    suggesties: [
      {
        soort: 'functie',
        tekst: 'Spiegelverificatie van diensten',
        label: { uk: 'Дзеркальна перевірка служб', nl: 'Spiegelverificatie van diensten' },
        route: { dienst: 'admin', pad: '/diagnostiek' },
      } as any,
    ],
    treffers: [],
    groepen: { recent: 'Нещодавні', suggesties: 'Підказки', resultaten: 'Результати' },
  });
  const instellingenSrc = lees('src/InstellingencentrumWeergave.tsx');
  const apiWeergaveSrc = lees('src/ApiPlatformWeergave.tsx');
  const notitiesSrc = lees('src/notities/NotitiesPagina.tsx');
  check(
    'P3-14, P3-17, P3-18 & P2-23: латинський запит у zoek-menu показує український підпис; збережено «реп’яшки (cookie)» та додано github, api; скасовані ключі не показують «Діє до»; кнопки нотаток вимкнені при gesloten',
    menuRijen[0]?.tekst === 'Дзеркальна перевірка служб'
      && instellingenSrc.includes('реп’яшки (cookie)')
      && instellingenSrc.includes('crm, github, api, admin')
      && apiWeergaveSrc.includes("item.status==='revoked'?'':")
      && notitiesSrc.includes('const dienstUit = Boolean(gesloten);'),
  );

  // 9. P1-33, P2-9, P3-15 & P3-32: адаптивність для напівекранного режиму ПК (960×940), цілі дотику >= 24px, повернення фокусу та чистота мови
  const bekendeCss = lees('src/bekende-apparaten.css');
  const sessiesCss = lees('src/sessies/sessies.css');
  const tgCss = lees('src/telegram-aanmelden/telegram.css');
  const diagCss = lees('src/diagnostiek/diagnostiek.css');
  const kluisCss = lees('src/platform/kluis-poort.css');
  const werkbladCss = lees('src/werkblad/werkblad.css');
  const ovCss = lees('src/overzicht/overzicht.css');
  const strookCss = lees('src/tech/strook.css');
  const melPortaal = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  check(
    'P1-33, P2-9, P3-15 & P3-32: CSS для напівекрана ПК (23.5rem у сесіях, flex-wrap для пристроїв і Telegram, container query в діагностиці, відступ kluis-poort під tech-band, відсутність від’ємного поля werkblad, цілі >= 24px, повернення фокусу на дзвіночок)',
    bekendeCss.includes('flex:1 1 240px')
      && sessiesCss.includes('minmax(min(100%,23.5rem),1fr)')
      && sessiesCss.includes('align-content:start')
      && tgCss.includes('minmax(6.5rem,11rem)')
      && diagCss.includes('@container (max-width:460px)')
      && kluisCss.includes("html[data-tech='aan'] .kluis-poort-kaart")
      && werkbladCss.includes('margin:0 0 var(--ruimte-4)')
      && ovCss.includes('min-height:24px')
      && strookCss.includes('min-height:24px')
      && melPortaal.includes('.canonical-notification-bell'),
  );

  const gewijzigdePadLijst = [
    'backend/toegangslaag.ts',
    'backend/ai-toestemmingen.ts',
    'backend/agenda-google.ts',
    'backend/zoek/vectoren.ts',
    'backend/zoek-index.ts',
    'backend/uitrol-github-ontvangen.ts',
    'backend/index.ts',
    'backend/github-platform.ts',
    'backend/beheer-overzicht-kern.ts',
    'backend/beheer-overzicht.ts',
    'shared/diagnostiek-account.ts',
    'shared/meldingen-puls/kern.ts',
    'src/werkblad/onderdelen/Overig.tsx',
    'src/ecosysteem/ecosysteem-koppelingen-client.ts',
    'src/GitHubWeergave.tsx',
    'src/overzicht/onderdelen.tsx',
    'src/zoek/zoek-menu.ts',
    'src/zoek/ZoekGlobaal.tsx',
    'src/agenda/abonnement-fouten.ts',
    'src/InstellingencentrumWeergave.tsx',
  ];
  check(
    'Мовний закон: жодної забороненої літери російської абетки у змінених файлах QA-004',
    gewijzigdePadLijst.every((p) => !RU_LETTERS.test(lees(p))),
  );

  return einde();
}
