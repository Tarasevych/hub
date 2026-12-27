// HERSTEL-001 / ONTWERP-001: регресійне випробування єдиної адаптивної розкладки захищеної технічної брами TechPoort
// для всіх 4 палітр (Колір, Макет, Біла класика, Чорна класика) у консолідованому src/tech/tech.css без дублювання tech-maquette.css.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { build } from 'esbuild';
import { checker } from './hulp/nep-google';
import { leesCss, wint } from './mobiel-cascade-20261105.test';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const GEDEELDE_OPSLAG_SLEUTEL = 'tsv-ecosystem-presentation-v2';
const RUIMTES_SLEUTEL = 'mr-vlag:tech-ruimtes-v2';

function maakNepOmgeving() {
  const g = globalThis as Record<string, unknown>;
  const vorige = new Map(
    ['window', 'document', 'location', 'sessionStorage', 'localStorage', 'history'].map((sleutel) => [
      sleutel,
      Object.getOwnPropertyDescriptor(g, sleutel),
    ]),
  );
  const maakOpslag = () => {
    const kaart = new Map<string, string>();
    return {
      getItem: (k: string) => kaart.get(k) ?? null,
      setItem: (k: string, v: string) => { kaart.set(k, String(v)); },
      removeItem: (k: string) => { kaart.delete(k); },
      clear: () => kaart.clear(),
      key: () => null,
      get length() { return kaart.size; },
    };
  };

  const local = maakOpslag();
  const session = maakOpslag();
  const klassen = new Set<string>();
  const dataset: Record<string, string> = {};
  const adres = new URL('https://admin.tarasevych.com/sso#telegram-beheer');

  const doc = {
    hidden: false,
    visibilityState: 'visible',
    title: '',
    cookie: '',
    head: { appendChild: (x: unknown) => x },
    body: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    createElement: () => ({ getContext: () => null, dataset: {}, style: {} }),
    documentElement: {
      lang: 'uk',
      dataset,
      style: { setProperty: () => undefined },
      classList: {
        contains: (naam: string) => klassen.has(naam),
        add: (...namen: string[]) => namen.forEach((n) => klassen.add(n)),
        remove: (...namen: string[]) => namen.forEach((n) => klassen.delete(n)),
      },
    },
  };

  g.document = doc;
  g.location = {
    href: adres.href,
    origin: adres.origin,
    host: adres.host,
    hostname: adres.hostname,
    pathname: adres.pathname,
    search: adres.search,
    hash: adres.hash,
    protocol: adres.protocol,
    assign: () => undefined,
    replace: () => undefined,
    reload: () => undefined,
  };
  g.localStorage = local;
  g.sessionStorage = session;
  g.history = { pushState: () => undefined, replaceState: () => undefined, state: null };
  g.window = Object.assign(g, {
    name: '',
    localStorage: local,
    sessionStorage: session,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => true,
    postMessage: () => undefined,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  });

  runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), {
    window: g,
    location: g.location,
    document: doc,
    addEventListener: () => undefined,
    Date,
    Math,
    Number,
    String,
    Object,
    Array,
    JSON,
    URLSearchParams,
    URL,
  });

  return {
    stelIn: (palet: 'kleur' | 'maquette' | 'klassiek-wit' | 'klassiek-zwart', v2: boolean) => {
      local.clear();
      session.clear();
      klassen.clear();
      for (const k of Object.keys(dataset)) delete dataset[k];

      const modus = palet === 'klassiek-wit' ? 'light' : 'dark';
      const opslagWaarde = {
        versie: 3,
        revisie: 1,
        accountPerDienst: {},
        accounts: {},
        ruimtes: { 'anon|gebruiker': { versie: 1, modus, palet, op: 1 } },
      };
      session.setItem(GEDEELDE_OPSLAG_SLEUTEL, encodeURIComponent(JSON.stringify(opslagWaarde)));
      session.setItem(RUIMTES_SLEUTEL, v2 ? '1' : '0');
      klassen.add(`palet-${palet}`);
    },
    ruimOp: () => {
      for (const [sleutel, beschr] of vorige) {
        if (beschr) Object.defineProperty(g, sleutel, beschr);
        else delete g[sleutel];
      }
      delete g.__TSV_CANONICAL_SERVICE__;
    },
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('herstel-001-tech-poort-maquette');

  const poortTsx = readFileSync('src/tech/TechPoort.tsx', 'utf8');
  const techCssBron = readFileSync('src/tech/tech.css', 'utf8');
  const zelfBron = readFileSync('tests/eenheid/herstel-001-tech-poort-maquette.test.ts', 'utf8');
  const techRegels = leesCss(techCssBron);

  const mobiel360 = { breedte: 360, hoogte: 800, pointer: 'coarse' as const, hover: 'none' as const };
  const bureaublad1280 = { breedte: 1280, hoogte: 800, pointer: 'fine' as const, hover: 'hover' as const };

  check(
    'дубль src/tech/tech-maquette.css вилучено, а TechPoort.tsx підключає єдиний src/tech/tech.css для всіх 4 палітр',
    !existsSync('src/tech/tech-maquette.css') &&
      poortTsx.includes("import './tech.css';") &&
      !poortTsx.includes('tech-maquette.css') &&
      !poortTsx.includes('useIsMaquette'),
  );

  const gebundeld = await build({
    entryPoints: ['src/tech/TechPoort.tsx'],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    packages: 'external',
    loader: { '.css': 'empty' },
  });
  const poortCode = gebundeld.outputFiles[0]?.text ?? '';
  const lokaleRequire = createRequire(import.meta.url);
  const omg = maakNepOmgeving();

  try {
    for (const palet of ['kleur', 'maquette', 'klassiek-wit', 'klassiek-zwart'] as const) {
      for (const lang of ['uk', 'nl'] as const) {
        omg.stelIn(palet, true);
        const mod: { exports: { default?: (p: { lang: 'uk' | 'nl'; onAccount: () => void; heeftProfiel?: boolean }) => ReturnType<typeof createElement> } } = { exports: {} };
        new Function('require', 'module', 'exports', poortCode)(lokaleRequire, mod, mod.exports);
        const html = renderToString(createElement(mod.exports.default!, { lang, onAccount: () => undefined, heeftProfiel: true }));
        check(
          `єдиний DOM тихої брами (${palet}, ${lang}): .mq-tech-poort-stil-kern містить медальйон, .mq-tech-poort-stil-tekst і групу дій .tech-poort-stil-acties`,
          /<div class="mq-tech-poort-stil-kern"><span class="mq-tech-poort-medaillon"[\s\S]*?<\/span><div class="mq-tech-poort-stil-tekst"><p>[\s\S]*?<\/p><\/div><div class="tech-poort-stil-acties"><button[^>]*class="tech-poort-naar"[\s\S]*?<\/button><button[^>]*class="tech-poort-account"[\s\S]*?<\/button><\/div><\/div>/.test(html),
        );
      }
    }
  } finally {
    omg.ruimOp();
  }

  check(
    'сітка .mq-tech-poort-stil-kern має двоколонкову шапку auto minmax(0, 1fr), min-width: 0 на тексті та grid-column: 1 / -1 на .tech-poort-stil-acties',
    wint(techRegels, '.mq-tech-poort-stil-kern', 'display', bureaublad1280)?.waarde === 'grid' &&
      wint(techRegels, '.mq-tech-poort-stil-kern', 'grid-template-columns', bureaublad1280)?.waarde === 'auto minmax(0, 1fr)' &&
      wint(techRegels, '.mq-tech-poort-stil-tekst', 'min-width', bureaublad1280)?.waarde === '0' &&
      wint(techRegels, '.mq-tech-poort-stil-kern > .tech-poort-stil-acties', 'grid-column', bureaublad1280)?.waarde === '1 / -1',
  );

  check(
    'кнопки .tech-poort-naar і .tech-poort-account мають min-height: 44px, flex: none на іконці та перенесення на повну ширину на екранах <= 640px',
    wint(techRegels, '.tech-poort .tech-poort-naar', 'min-height', bureaublad1280)?.waarde === '44px' &&
      wint(techRegels, '.tech-poort .tech-poort-account', 'min-height', bureaublad1280)?.waarde === '44px' &&
      wint(techRegels, '.tech-poort .tech-poort-naar', 'width', mobiel360)?.waarde === '100%' &&
      wint(techRegels, '.tech-poort .tech-poort-naar', 'white-space', mobiel360)?.waarde === 'normal' &&
      wint(techRegels, '.tech-poort .tech-poort-account', 'width', mobiel360)?.waarde === '100%' &&
      wint(techRegels, '.tech-poort-naar svg', 'flex', mobiel360)?.waarde === 'none',
  );

  const bestanden: readonly [string, string][] = [
    ['src/tech/TechPoort.tsx', poortTsx],
    ['src/tech/tech.css', techCssBron],
    ['tests/eenheid/herstel-001-tech-poort-maquette.test.ts', zelfBron],
  ];
  const taalFouten = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check(
    'у tech.css немає жодного !important чи старих палітр, а всі файли контуру відповідають Абсолютному мовному закону',
    !/!\s*important/i.test(techCssBron) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(techCssBron) &&
      taalFouten.length === 0,
    taalFouten.join(', '),
  );

  return einde();
}
