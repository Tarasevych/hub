// IDENTITEIT-015 / IDENTITEIT-016 (вигляд всього сайту та єдине оформлення центру облікового запису):
//  • щільність, рух, акцент і виразність ефектів — справжні налаштування всього сайту в записі вигляду облікового запису
//    (shared/uiterlijk.ts → POST /api/owner/ui/weergave/save), нормалізація на сервері, старі записи без полів працюють;
//  • застаріле поле vormgeving («maquette» / «studio» / «klassiek») безпечно ігнорується та очищується без шкоди для решти вподобань;
//  • єдина сторінка IdentiteitAccountPagina працює в справжньому безголовому Chromium із 3 групами, 13 розділами, пошуком і довідкою «?».
// Поведінка — через справжні маршрути backend/index.ts проти бази й імітованого Google (tests/eenheid/hulp);
// клієнтська частина — справжні модулі src/ в імітованому оглядачі та справжньому Chrome. Лише штучні тестові дані.
// De weergave-instellingen staan in het account; verouderde vormgeving-keuzes worden veilig genegeerd.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { closePool, getPool } from '../../server/platform/pg';
import { checker, nepGoogle } from './hulp/nep-google';
import {
  metUiterlijkRuimte, normaliseerUiterlijkRuimte, normaliseerUiterlijkRuimtes, uiterlijkVoorRuimte,
  UITERLIJK_ACCENTEN, UITERLIJK_DICHTHEDEN, UITERLIJK_EFFECTEN_STANDAARD,
} from '../../shared/uiterlijk';
import { contrast, KLASSIEK_WIT_MODI, KLASSIEK_ZWART_MODI, kleurWaarden, MAQUETTE, SECTIES } from '../../src/thema/paletten';
import { ACCENT_TONEN, pasWeergaveStijlToe } from '../../src/thema/weergave-stijl';

const ORIGIN = 'https://id.tarasevych.com';
type Opslag = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const opslag = (): Opslag => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear(), key: () => null, length: 0 } as unknown as Opslag; };

/** Імітований оглядач: справжній кошик реп'яшків, sessionStorage і localStorage, події вікна. */
function nepBrowser() {
  const g = globalThis as Record<string, unknown>;
  const ls = opslag(), ss = opslag();
  const u = new URL(`${ORIGIN}/themes?vormgeving=maquette&tab=extra`);
  const potje = new Map<string, string>();
  const doelen = new EventTarget();
  let vervangPad = '';
  g.location = { href: u.href, origin: u.origin, host: u.host, hostname: u.hostname, pathname: u.pathname, search: u.search, hash: '', protocol: u.protocol, assign: () => undefined, replace: () => undefined, reload: () => undefined };
  g.history = { replaceState: (_s: unknown, _t: string, nieuw: string) => { vervangPad = nieuw; } };
  g.localStorage = ls; g.sessionStorage = ss;
  try { Object.defineProperty(g, 'navigator', { value: { language: 'uk-UA' }, configurable: true, writable: true }); } catch { /* вже визначено */ }
  g.window = Object.assign(g, {
    name: '', innerWidth: 1280, innerHeight: 800, setTimeout, clearTimeout, setInterval, clearInterval,
    addEventListener: doelen.addEventListener.bind(doelen), removeEventListener: doelen.removeEventListener.bind(doelen), dispatchEvent: doelen.dispatchEvent.bind(doelen),
    matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
  const wortel = {
    lang: 'uk',
    dataset: { identiteitMaquette: 'aan' } as Record<string, string>,
    stijl: new Map<string, string>(),
    style: { setProperty(k: string, v: string) { wortel.stijl.set(k, v); }, removeProperty(k: string) { wortel.stijl.delete(k); } },
    removeAttribute(attr: string) { if (attr === 'data-identiteit-maquette') delete wortel.dataset.identiteitMaquette; },
    classList: { contains: () => false, add: () => undefined, remove: () => undefined },
  };
  const doc: Record<string, unknown> = {
    hidden: false, title: '', addEventListener: () => undefined, removeEventListener: () => undefined, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    head: { appendChild: () => undefined }, createElement: () => ({ setAttribute: () => undefined, getAttribute: () => null, dataset: {}, getContext: () => null, style: {} }),
    documentElement: wortel, body: null,
  };
  Object.defineProperty(doc, 'cookie', {
    get: () => [...potje].map(([k, v]) => `${k}=${v}`).join('; '),
    set: (waarde: string) => { const paar = String(waarde).split('; ')[0], i = paar.indexOf('='); if (i > 0) potje.set(paar.slice(0, i), paar.slice(i + 1)); },
  });
  g.document = doc;
  g.fetch = async () => ({ ok: true, status: 200, statusText: 'OK', headers: new Headers(), text: async () => '{"ok":true}' }) as unknown as Response;
  runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), { window: g, location: g.location, document: { ...doc, cookie: '', head: { appendChild: () => undefined }, createElement: () => ({ getContext: () => null, dataset: {} }) }, sessionStorage: ss, addEventListener: () => undefined, Date, Math, Number, String, Object, Array, JSON, URLSearchParams, URL });
  return { ls, wortel, leesVervangPad: () => vervangPad };
}

type Check = (naam: string, ok: boolean, detail?: string) => void;

const PROEF = `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IdentiteitAccountPagina, type IdentiteitSectie } from './src/identiteit/IdentiteitAccountPagina';
import { IDENTITEIT_TABS } from './src/identiteit/identiteit-tabbladen';

function ProefApp() {
  const [actief, setActief] = useState('personalization');
  const [taal, setTaal] = useState<'uk' | 'nl'>('uk');
  const w = window as any;
  w.zetTaal = setTaal;
  w.gekozen = [];
  const kies = (id: string) => { w.gekozen.push(id); setActief(id); };
  const secties: IdentiteitSectie[] = IDENTITEIT_TABS.map((t) => ({
    id: t.id,
    titel: taal === 'nl' ? t.nl : t.uk,
    inhoud: t.id === actief ? <div data-actieve-inhoud={t.id}>Вміст розділу {t.id}</div> : null,
  }));
  return <IdentiteitAccountPagina lang={taal} actief={actief} secties={secties} onKies={kies} gebruiker={{ naam: 'Олена Коваль', email: 'olena@example.test', foto: '' }} />;
}

createRoot(document.getElementById('wortel')!).render(<ProefApp />);
`;

async function inChrome(check: Check) {
  const PW = [process.env.PLAYWRIGHT_CORE, '/home/antigravity/.local/share/e2e-tools/node_modules/playwright-core', join(process.cwd(), 'node_modules', 'playwright-core'), '/opt/node-tools/node_modules/playwright-core']
    .filter((p): p is string => Boolean(p)).map((p) => join(p, 'index.mjs')).find((p) => existsSync(p)) || '';
  const CHROME = process.env.CHROME_PAD || process.env.CHROME || '/usr/bin/google-chrome';
  if (!PW || !existsSync(CHROME)) { check('Chrome і playwright-core доступні (CHROME_PAD, PLAYWRIGHT_CORE)', false, `${PW} ${CHROME}`); return; }
  const map = mkdtempSync(join(tmpdir(), 'i016-eenheid-'));
  try {
    const { build } = await import('esbuild');
    const uit = resolve(map, 'proef.js');
    const uitCss = resolve(map, 'proef.css');
    await build({
      stdin: { contents: PROEF, resolveDir: resolve('.'), loader: 'tsx', sourcefile: 'i016-proef.tsx' },
      outfile: uit,
      bundle: true,
      logLevel: 'error',
      platform: 'browser',
      format: 'iife',
      target: 'es2022',
    });
    const cssInhoud = [
      readFileSync('src/ontwerp/tokens.css', 'utf8'),
      readFileSync('src/identiteit/identiteit-account.css', 'utf8'),
    ].join('\n');
    const { chromium } = await import(pathToFileURL(PW).href) as { chromium: { launch: (o: unknown) => Promise<any> } };
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
      const fouten: string[] = [];
      page.on('pageerror', (e: Error) => fouten.push(String(e?.message || e)));
      await page.route('**/*', async (r: any) => {
        const u = String(r.request().url());
        if (u === 'https://id.proef.invalid/') return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html lang="uk" class="theme-light"><head><meta charset="utf-8"><link rel="stylesheet" href="/proef.css"><link rel="stylesheet" href="/extra.css"></head><body><div class="canonical-workspace" style="height:860px;overflow:auto"><div id="wortel"></div></div><script src="/proef.js"></script></body></html>' });
        if (u === 'https://id.proef.invalid/proef.js') return r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(uit, 'utf8') });
        if (u === 'https://id.proef.invalid/proef.css') return r.fulfill({ status: 200, contentType: 'text/css', body: existsSync(uitCss) ? readFileSync(uitCss, 'utf8') : '' });
        if (u === 'https://id.proef.invalid/extra.css') return r.fulfill({ status: 200, contentType: 'text/css', body: cssInhoud });
        return r.abort();
      });
      await page.goto('https://id.proef.invalid/');
      await page.waitForSelector('[data-identiteit-groep="ruimte"]', { timeout: 15000 });

      const begin = await page.evaluate(() => ({
        groepen: [...document.querySelectorAll('[data-identiteit-groep]')].map((b) => (b as HTMLElement).dataset.identiteitGroep).join(','),
        actieveGroep: document.querySelector('[data-identiteit-groep][aria-selected="true"]')?.getAttribute('data-identiteit-groep'),
        onderdelenRuimte: [...document.querySelectorAll('[data-identiteit-onderdeel]')].map((b) => (b as HTMLElement).dataset.identiteitOnderdeel).join(','),
        gemonteerdAantal: document.querySelectorAll('[data-actieve-inhoud]').length,
        heeftVormgevingKiezer: Boolean(document.querySelector('.ia-vormgeving, .mr-mq, .mr-at')),
      }));
      check('Chrome: єдиний вигляд відображає 3 групи (ruimte, profiel, beveiliging), 5 розділів першої групи та монтує рівно 1 активний розділ без старих макетів',
        begin.groepen === 'ruimte,profiel,beveiliging' &&
          begin.actieveGroep === 'ruimte' &&
          begin.onderdelenRuimte === 'personalization,menu,themes,languages,widgets' &&
          begin.gemonteerdAantal === 1 &&
          !begin.heeftVormgevingKiezer,
        JSON.stringify(begin));

      // Перехід до групи «Вхід і захист»
      await page.click('[data-identiteit-groep="beveiliging"]');
      const naBeveiliging = await page.evaluate(() => ({
        actieveGroep: document.querySelector('[data-identiteit-groep][aria-selected="true"]')?.getAttribute('data-identiteit-groep'),
        onderdelen: [...document.querySelectorAll('[data-identiteit-onderdeel]')].map((b) => (b as HTMLElement).dataset.identiteitOnderdeel).join(','),
        actiefInhoud: document.querySelector('[data-actieve-inhoud]')?.getAttribute('data-actieve-inhoud'),
      }));
      check('Chrome: натискання групи «Вхід і захист» показує її 4 розділи (sessions, methods, security, recovery) і відкриває перший розділ групи',
        naBeveiliging.actieveGroep === 'beveiliging' &&
          naBeveiliging.onderdelen === 'sessions,methods,security,recovery' &&
          naBeveiliging.actiefInhoud === 'sessions',
        JSON.stringify(naBeveiliging));

      // Пошук розділу за ключовим словом та мобільна ширина 360 px без горизонтального переповнення
      await page.fill('input[data-identiteit-zoek="1"]', 'відновлення');
      const zoekAantal = await page.$$eval('.ia-zoek-optie', (els: Element[]) => els.length);
      await page.click('.ia-zoek-optie');
      const naZoek = await page.$eval('[data-actieve-inhoud]', (el: Element) => el.getAttribute('data-actieve-inhoud'));
      await page.setViewportSize({ width: 360, height: 800 });
      const mobielBreedte = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      check('Chrome: миттєвий пошук знаходить і відкриває розділ «recovery», а на ширині 360 px немає горизонтального переповнення',
        zoekAantal >= 1 && naZoek === 'recovery' && mobielBreedte.scroll <= mobielBreedte.client + 1,
        JSON.stringify({ zoekAantal, naZoek, mobielBreedte }));
      check('Chrome: жодних помилок на сторінці', fouten.length === 0, fouten.join(' | '));
    } finally { await browser.close(); }
  } catch (e) {
    check('Chrome: неочікувана помилка', false, String((e as Error)?.stack || e).slice(0, 600));
  } finally { rmSync(map, { recursive: true, force: true }); }
}

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-015-vormgeving');

  // ================================================================ (а) модель: поля вигляду зберігаються, а застаріле vormgeving ігнорується
  {
    const vol = normaliseerUiterlijkRuimte({ vormgeving: 'maquette', dichtheid: 'compact', beweging: 'minder', accent: 'cyan', effecten: 80.4, palet: 'maquette' });
    check('модель: dichtheid, beweging, accent, effecten і palet зберігаються, а застаріле vormgeving безпечно прибирається',
      !('vormgeving' in vol) && vol.dichtheid === 'compact' && vol.beweging === 'minder' && vol.accent === 'cyan' && vol.effecten === 80 && vol.palet === 'maquette', JSON.stringify(vol));
    const fout = normaliseerUiterlijkRuimte({ vormgeving: 'oud', dichtheid: 'enorm', beweging: 'snel', accent: 'rood', effecten: 500 });
    const fout2 = normaliseerUiterlijkRuimte({ effecten: -1 }), fout3 = normaliseerUiterlijkRuimte({ effecten: 'veel' }), fout4 = normaliseerUiterlijkRuimte({ effecten: null });
    check('модель: невідомі значення й межі відкидаються (і порожнє/від\'ємне/текст для ефектів)',
      ['vormgeving', 'dichtheid', 'beweging', 'accent', 'effecten'].every((k) => !(k in fout)) && !('effecten' in fout2) && !('effecten' in fout3) && !('effecten' in fout4), JSON.stringify([fout, fout2, fout3, fout4]));
    const std = normaliseerUiterlijkRuimte({ dichtheid: 'normaal', beweging: 'systeem', effecten: UITERLIJK_EFFECTEN_STANDAARD });
    check('модель: типові значення (звичайна, як на пристрої, 45 %) не зберігаються — запис лишається порожнім', Object.keys(std).join(',') === 'versie', JSON.stringify(std));
    const oud = normaliseerUiterlijkRuimte({ modus: 'dark', palet: 'puur', geluid: false });
    check('сумісність: старий запис без нових полів читається, а вилучена палітра «puur» переноситься на «kleur»', oud.modus === 'dark' && oud.palet === 'kleur' && oud.geluid === false && !('vormgeving' in oud) && !('dichtheid' in oud));
    const twee = metUiterlijkRuimte({ versie: 2, gebruiker: { modus: 'light' }, technisch: { modus: 'dark', accent: 'amber' } }, 'gebruiker', { dichtheid: 'ruim' });
    check('модель: зміна однієї ruimte не чіпає іншої (технічний простір зберігає свій акцент)', twee.technisch.accent === 'amber' && twee.gebruiker.dichtheid === 'ruim' && !twee.gebruiker.modus && uiterlijkVoorRuimte(twee, 'technisch').modus === 'dark');
    check('модель: переліки щільності (3) та акцентів (12) цілі, а спадковий запис із vormgeving нормалізується без помилки',
      UITERLIJK_DICHTHEDEN.join() === 'compact,normaal,ruim' && UITERLIJK_ACCENTEN.join() === 'violet,cyan,pink,amber,blauw,hemel,teal,groen,oranje,roze,indigo,bruin'
      && !('vormgeving' in normaliseerUiterlijkRuimtes({ vormgeving: 'studio', dichtheid: 'compact' }).gebruiker)
      && normaliseerUiterlijkRuimtes({ vormgeving: 'studio', dichtheid: 'compact' }).gebruiker.dichtheid === 'compact');
  }

  // ================================================================ (б) акцент поверх палітри: CSS = таблиця, контраст достатній
  {
    const css = readFileSync('src/thema/weergave-stijl.css', 'utf8');
    const verschil: string[] = [];
    for (const id of UITERLIJK_ACCENTEN) for (const [toon, sel] of [['licht', 'theme-light,.theme-plum-light'], ['donker', 'theme-dark,.theme-plum-dark']] as const) {
      const t = ACCENT_TONEN[id][toon];
      const regel = `:root:root[data-accent="${id}"]:is(.${sel}), :root:root[data-accent="${id}"] :is(.${sel}) { --accent:${t.accent}; --accentText:${t.tekst}; --accent-soft:${t.zacht}; }`;
      if (!css.includes(regel)) verschil.push(`${id}/${toon}`);
    }
    check('акцент: правила weergave-stijl.css точно відповідають ACCENT_TONEN (обидві теми, усі кольори)', verschil.length === 0, verschil.join(' '));
    const tokens = readFileSync('src/ontwerp/tokens.css', 'utf8');
    const uitTokens = (sel: string) => { const m = new RegExp(`${sel.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(tokens)?.[1] || ''; return ['--bg', '--panel', '--surface'].map((k) => new RegExp(`${k}:(#[0-9a-f]{3,6})`, 'i').exec(m)?.[1]).filter(Boolean) as string[]; };
    const licht = [...SECTIES.flatMap((s) => [kleurWaarden(s).licht.bg, kleurWaarden(s).licht.panel, kleurWaarden(s).licht.surface]), MAQUETTE.licht.bg, MAQUETTE.licht.surface, KLASSIEK_WIT_MODI.licht.bg, KLASSIEK_ZWART_MODI.licht.bg, ...uitTokens(':root, .theme-light'), ...uitTokens('.theme-plum-light')];
    const donker = [...SECTIES.flatMap((s) => [kleurWaarden(s).donker.bg, kleurWaarden(s).donker.panel, kleurWaarden(s).donker.surface]), MAQUETTE.donker.bg, MAQUETTE.donker.surface, KLASSIEK_WIT_MODI.donker.bg, KLASSIEK_ZWART_MODI.donker.bg, ...uitTokens('.theme-dark'), ...uitTokens('.theme-plum-dark')];
    const slecht: string[] = [];
    for (const id of UITERLIJK_ACCENTEN) {
      for (const [toon, tla] of [['licht', licht], ['donker', donker]] as const) {
        const t = ACCENT_TONEN[id][toon];
        if (contrast(t.accent, t.tekst) < 4.5) slecht.push(`${id}/${toon}: tekst ${contrast(t.accent, t.tekst).toFixed(2)}`);
        for (const bg of tla) if (contrast(t.accent, bg) < 3) slecht.push(`${id}/${toon} op ${bg}: ${contrast(t.accent, bg).toFixed(2)}`);
        if (contrast(toon === 'licht' ? '#17212b' : '#f3f6f8', t.zacht) < 4.5) slecht.push(`${id}/${toon}: tekst op zacht`);
      }
    }
    check(`акцент: текст на заливці ≥ 4,5:1, заливка на тлі КОЖНОЇ палітри (${licht.length}+${donker.length} тл) ≥ 3:1, текст на м'якій підкладці ≥ 4,5:1`, slecht.length === 0 && licht.length > 30 && donker.length > 30, slecht.join(' | '));
    check('акцент: специфічність вища за палітри й оболонку (:root:root + атрибут + клас теми)', /:root:root\[data-accent="violet"\]/.test(css) && !/prefers-color-scheme/.test(css));
    check('щільність: масштабує ритм --ruimte-1…6 (компактна менша, простора більша), розмір тексту й висоту дотику не чіпає',
      /data-dichtheid="compact"\] \{ --ruimte-1:3px;[^}]*--ruimte-6:24px; \}/.test(css) && /data-dichtheid="ruim"\] \{ --ruimte-1:5px;[^}]*--ruimte-6:40px; \}/.test(css) && !/--tekst-|--tik-hoogte/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')));
    check('рух: «менше руху» вимикає анімації й переходи на всьому сайті поверх пристрою', /:root\[data-beweging="minder"\] \*[^{]*\{[^}]*animation-duration: \.01ms !important;[^}]*transition-duration: \.01ms !important;/.test(css));
    check('ефекти: --effect-sterkte присутній у загальній таблиці стилів вигляду (0 % — без сяйва)', /--effect-sterkte: \.45;/.test(css));
    {
      const accountCss = readFileSync('src/identiteit/identiteit-account.css', 'utf8');
      const algemeen = /@media \(prefers-reduced-motion: reduce\) \{[^{]*\{[^}]*\}\s*:root:root \*, :root:root \*::before, :root:root \*::after \{[^}]*animation-duration: \.01ms !important;[^}]*transition-duration: \.01ms !important;/.test(css);
      check('рух: системне «зменшити рух» вимикає рух на всьому сайті та підтримується у identiteit-account.css без переходів з !important',
        algemeen && accountCss.includes('@media (prefers-reduced-motion: reduce)') && !/(transition|animation)[^;]*!important/.test(accountCss));
    }
    const w = { dataset: {} as Record<string, string>, stijl: new Map<string, string>(), style: { setProperty(k: string, v: string) { w.stijl.set(k, v); }, removeProperty(k: string) { w.stijl.delete(k); } } };
    pasWeergaveStijlToe({ dichtheid: 'compact', beweging: 'minder', accent: 'pink', effecten: 10 }, w as never);
    const een = JSON.stringify(w.dataset) + w.stijl.get('--effect-sterkte');
    pasWeergaveStijlToe({ dichtheid: 'normaal', beweging: 'systeem', effecten: UITERLIJK_EFFECTEN_STANDAARD }, w as never);
    check('застосування: атрибути <html> ставляться й знімаються (типові значення — без атрибута, як раніше)',
      een === '{"dichtheid":"compact","beweging":"minder","accent":"pink"}0.1' && JSON.stringify(w.dataset) === '{}' && !w.stijl.has('--effect-sterkte'), een);
  }

  // ================================================================ (в) справжні панелі центру налаштувань та єдине оформлення
  {
    const centrum = readFileSync('src/InstellingencentrumWeergave.tsx', 'utf8');
    const verenigd = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');
    const kaart = readFileSync('src/identiteit/ProfielRuimteKaart.tsx', 'utf8');
    const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
    check('мова: вибір мови в налаштуваннях викликає справжню зміну мови сайту (onLanguage → changeLanguage: реп\'яшок + обліковий запис)',
      centrum.includes("p.onLanguage('uk')") && centrum.includes("p.onLanguage('nl')") && /onLanguage=\{changeLanguage\}/.test(verenigd)
      && /const changeLanguage=\(next:Lang\)=>\{chooseExplicitLanguage\(next\);setLang\(next\);if\(state==='authorized'&&user\?\.status==='approved'\)void api\.post\('\/api\/owner\/ui\/preferences\/save'/.test(verenigd));
    check('identities.профіль: без перемикача просторів — точна передумова (технічний профіль → «Перемикачі функцій» → tech-ruimtes-v2); без права — пояснення RuimteWissel',
      kaart.includes('«Перемикачі функцій» → «Два простори одного облікового запису (нова версія)» (tech-ruimtes-v2)') && kaart.includes('<RuimteWissel taal={lang} />') && readFileSync('src/tech/ruimtes/RuimteWissel.tsx', 'utf8').includes('Немає дозволу на технічний простір. Його дає власник сервера.'));
    check('справжні панелі: щільність і рух у «Персоналізації», акцент і ефекти в «Вигляді і кольорах» (єдиний вигляд центру)',
      centrum.includes('<PersoonlijkeWeergave tr={tr}/>') && readFileSync('src/thema/ThemaInstellingen.tsx', 'utf8').includes('<AccentKeuze tr={tr} />') && readFileSync('src/thema/ThemaInstellingen.tsx', 'utf8').includes('<TransparantieEnEffecten tr={tr} />'));
    check('застарілі перемикачі режимів VormgevingKiezer / IdentiteitAtelier / IdentiteitMaquette повністю вилучені з IdentiteitAccountPagina',
      !pagina.includes('VormgevingKiezer') && !pagina.includes('IdentiteitAtelier') && !pagina.includes('IdentiteitMaquette') && !existsSync('src/identiteit/VormgevingKiezer.tsx'));
  }

  // ================================================================ (г) клієнт: справжні модулі src/ в імітованому оглядачі
  {
    const { ls, wortel, leesVervangPad } = nepBrowser();
    const sp = await import('../../src/gedeelde-voorkeuren');
    const ig = await import('../../src/identiteit/identiteit-groepen');
    sp.zetWeergaveAccount('u-0000015a');
    sp.writeSharedPreferences({ dichtheid: 'compact', beweging: 'minder', accent: 'amber', effecten: 70, vormgeving: 'maquette' as never, theme: 'dark' });
    const p = sp.readSharedPreferences(), srv = sp.uiterlijkVoorServer('gebruiker');
    check('клієнт: запис і читання нових полів у межах облікового запису; застаріле vormgeving не потрапляє ні в кеш, ні на сервер',
      p.dichtheid === 'compact' && p.beweging === 'minder' && p.accent === 'amber' && p.effecten === 70 && p.vormgeving === undefined && p.theme === 'dark'
      && srv.dichtheid === 'compact' && !('vormgeving' in srv) && srv.accent === 'amber', JSON.stringify(srv));
    sp.writeSharedPreferences({ dichtheid: 'normaal', accent: undefined, effecten: UITERLIJK_EFFECTEN_STANDAARD });
    const q = sp.uiterlijkVoorServer('gebruiker');
    check('клієнт: повернення до типового прибирає поле (і з того, що йде на сервер); решта лишається', !('dichtheid' in q) && !('accent' in q) && !('effecten' in q) && q.beweging === 'minder' && q.modus === 'dark', JSON.stringify(q));

    // Перевірка безпечного очищення спадкових ключів і параметрів макетів.
    ls.setItem('identiteit-account-vormgeving', 'studio');
    ls.setItem('identiteit-atelier-v49-navigatie', '{"plaats":"rechts"}');
    ls.setItem('onze-andere-sleutel', 'blijft');
    ig.ruimVerouderdeVormgevingOp();
    check('очищення: ruimVerouderdeVormgevingOp видаляє спадкові ключі макетів, прибирає data-identiteit-maquette і чистить ?vormgeving= зі збереженням інших параметрів та ключів',
      ls.getItem('identiteit-account-vormgeving') === null &&
      ls.getItem('identiteit-atelier-v49-navigatie') === null &&
      ls.getItem('onze-andere-sleutel') === 'blijft' &&
      !('identiteitMaquette' in wortel.dataset) &&
      leesVervangPad() === '/themes?tab=extra',
      leesVervangPad());

    // Інший обліковий запис у тому самому оглядачі не бачить чужого вибору.
    sp.zetWeergaveAccount('u-0000015b');
    check('ізоляція: інший обліковий запис у цьому оглядачі не успадковує вибору першого', sp.readSharedPreferences().beweging === undefined && sp.readSharedPreferences().accent === undefined);
    sp.zetWeergaveAccount('u-0000015a');
    pasWeergaveStijlToe({ dichtheid: 'compact', accent: 'cyan' });
    check('застосування на справжньому document.documentElement', wortel.dataset.dichtheid === 'compact' && wortel.dataset.accent === 'cyan');
  }

  // ================================================================ (ґ) єдиний центр облікового запису в справжньому Chrome
  await inChrome(check);

  // ================================================================ (д) сервер: справжні маршрути, другий пристрій, інший обліковий запис
  const T = `${Date.now()}-${randomBytes(2).toString('hex')}`;
  const vorige = { owner: process.env.OWNER_EMAIL, id: process.env.GOOGLE_OAUTH_CLIENT_ID, secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET };
  const G = await nepGoogle({ ownerEmail: `i015v-eig-${T}@example.test` });
  const pool = getPool();
  type Browser = ReturnType<typeof G.browser>;
  const idRij = async (email: string) => (await pool.query("select id from app.records where tbl='users' and data->>'email'=$1 order by seq desc limit 1", [email])).rows[0]?.id as string;
  const opslaan = (b: Browser, weergave: unknown, extra: Record<string, unknown> = {}) => b.verzoek('id.tarasevych.com', '/api/owner/ui/weergave/save', b.ctxBody('identity', { weergave, ...extra }));
  const lezen = (b: Browser) => b.verzoek('id.tarasevych.com', '/api/owner/ui/weergave', b.ctxBody('identity'));
  const voorkeuren = async (b: Browser) => (await b.verzoek('id.tarasevych.com', '/api/owner/ui/preferences', b.ctxBody('identity'))).data;
  const maak = async (naam: string, status = 'approved') => {
    const email = `i015v-${naam}-${T}@example.test`, b = G.browser(), sub = `i015v-${naam}-${T}`;
    await b.aanmelden(sub, email, { service: 'identity', intent: 'login' });
    const id = await idRij(email);
    await pool.query(`update app.records set data = data || $2::jsonb where tbl='users' and id=$1`, [id, JSON.stringify({ status })]);
    return { b, email, id, sub };
  };
  try {
    const A = await maak('a'), B = await maak('b');
    const keuze = { vormgeving: 'maquette', dichtheid: 'compact', beweging: 'minder', accent: 'pink', effecten: 75, modus: 'light', palet: 'maquette' };
    const r1 = await opslaan(A.b, keuze);
    check('сервер: схвалений обліковий запис зберігає щільність, рух, акцент, ефекти й палітру (200), а застаріле vormgeving очищується',
      r1.status === 200 && r1.data.ruimte === 'gebruiker' && !('vormgeving' in (r1.data.weergave || {})) && r1.data.weergave?.dichtheid === 'compact' && r1.data.weergave?.beweging === 'minder' && r1.data.weergave?.accent === 'pink' && r1.data.weergave?.effecten === 75,
      `${r1.status} ${r1.body.slice(0, 300)}`);
    const r2 = await opslaan(A.b, keuze);
    check('сервер: повторне збереження того самого дає той самий стан (повторостійко)', r2.status === 200 && JSON.stringify(r2.data.weergave) === JSON.stringify(r1.data.weergave));
    const tweede = G.browser();
    await tweede.aanmelden(A.sub, A.email, { service: 'identity', intent: 'login' });
    const opTweede = await lezen(tweede), bootTweede = await voorkeuren(tweede);
    check('сервер: на ДРУГОМУ пристрої після входу — ті самі налаштування без повернення старого режиму (маршрут і перше завантаження)',
      opTweede.status === 200 && !('vormgeving' in (opTweede.data.weergave || {})) && opTweede.data.weergave?.accent === 'pink' && !('vormgeving' in (bootTweede.weergave || {})) && bootTweede.weergave?.dichtheid === 'compact',
      `${opTweede.status} ${JSON.stringify(opTweede.data.weergave)} / ${JSON.stringify(bootTweede.weergave)}`);
    await opslaan(tweede, { ...keuze, dichtheid: 'ruim' });
    check('сервер: зміна щільності на другому пристрої видна на першому', (await lezen(A.b)).data.weergave?.dichtheid === 'ruim');
    const bLees = await lezen(B.b);
    check('сервер: інший обліковий запис не бачить чужого вибору', bLees.status === 200 && !bLees.data.weergave?.accent && !bLees.data.weergave?.dichtheid, JSON.stringify(bLees.data.weergave));
    const onzin = await opslaan(B.b, { vormgeving: '<script>', dichtheid: 'x', accent: 'rood', effecten: 1e9, beweging: true });
    check('сервер: підроблені значення відкидаються сервером (запис порожній, без помилки)', onzin.status === 200 && ['vormgeving', 'dichtheid', 'accent', 'effecten', 'beweging'].every((k) => !(k in (onzin.data.weergave || {}))), JSON.stringify(onzin.data.weergave));
    const groot = await opslaan(B.b, { dichtheid: 'compact', ruis: 'x'.repeat(9000) });
    check('сервер: межа розміру лишається (413), нічого не збережено', groot.status === 413 && !(await lezen(B.b)).data.weergave?.dichtheid);
    // Спадковий запис у базі з полем vormgeving:'studio' та вилученою палітрою 'puur' — читається без помилок, vormgeving відсікається, 'puur' переноситься на 'kleur'.
    await pool.query(`update app.records set data = jsonb_set(data, '{weergave}', $2::jsonb) where tbl='owner_ui_preferences_v1' and data->>'userId'=$1`, [B.id, JSON.stringify({ modus: 'dark', palet: 'puur', vormgeving: 'studio' })]);
    const oudLees = await lezen(B.b);
    check('сумісність: старий збережений запис із vormgeving:"studio" читається без помилок, старий режим не повертається, modus цілий, а «puur» переноситься на «kleur»',
      oudLees.status === 200 && oudLees.data.weergave?.modus === 'dark' && oudLees.data.weergave?.palet === 'kleur' && !('vormgeving' in (oudLees.data.weergave || {})), `${oudLees.status} ${JSON.stringify(oudLees.data.weergave)}`);
    const C = await maak('c', 'pending');
    const wacht = await opslaan(C.b, { dichtheid: 'compact' });
    check('межа: не схвалений обліковий запис не зберігає вигляд (403, як і решта вигляду)', wacht.status === 403 && JSON.stringify(wacht.data).includes('OWNER_APPROVED_SESSION_REQUIRED'), `${wacht.status}`);
    const anoniem = G.browser();
    const zonder = await opslaan(anoniem, { dichtheid: 'compact' });
    check('межа: без входу — відмова', zonder.status === 401 || zonder.status === 403, `${zonder.status}`);
    const tech = await opslaan(A.b, { accent: 'violet' }, { ruimte: 'technisch' });
    check('межа: технічний простір без запущеного профілю — 403 TECH_PROFIEL_VEREIST (звичайний простір не змінено)', tech.status === 403 && JSON.stringify(tech.data).includes('TECH_PROFIEL_VEREIST') && (await lezen(A.b)).data.weergave?.accent === 'pink');
  } catch (e) {
    check('неочікувана помилка (маршрути)', false, String((e as Error)?.stack || e));
  } finally {
    G.herstel();
    const ids = (await pool.query("select id from app.records where tbl='users' and data->>'email' like $1", [`i015v-%-${T}@example.test`])).rows.map((r: { id: string }) => r.id);
    if (ids.length) await pool.query("delete from app.records where id = any($1) or data->>'userId' = any($1) or data->>'accountId' = any($1) or data->>'recipientUserId' = any($1) or data->>'ownerUserId' = any($1)", [ids]).catch(() => undefined);
    for (const [k, v] of Object.entries({ OWNER_EMAIL: vorige.owner, GOOGLE_OAUTH_CLIENT_ID: vorige.id, GOOGLE_OAUTH_CLIENT_SECRET: vorige.secret })) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  await closePool().catch(() => undefined);
  return einde();
}
