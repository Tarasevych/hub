// RELEASE-001 (R1.3, R2.5): 4 actieve paletten ontkoppeld van dag/nacht-modus, subdomeinkleuren voor beide klassieke paletten,
// ?lang= via history.replaceState zonder dubbele herlading, en globale toestemmingskoekje/bootstrap over alle subdomeinen.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { checker } from './hulp/nep-google';
import * as uiterlijkShared from '../../shared/uiterlijk';
import * as themaKern from '../../src/thema/kern';
import * as palettenMod from '../../src/thema/paletten';
import * as toestemmingMod from '../../src/toestemming/toestemming';

const VERWACHTE_4_PALETTEN = ['kleur', 'maquette', 'klassiek-wit', 'klassiek-zwart'] as const;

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
  const { check, einde } = checker('paletten-en-toestemming-20261207');
  process.env.TZ = 'Europe/Brussels';

  // 1. Exact 4 paletten in shared/uiterlijk.ts en src/thema/kern.ts + STANDAARD_TECHNISCH='kleur'.
  const uiPaletten = [...uiterlijkShared.UITERLIJK_PALETTEN];
  const kernPaletten = [...themaKern.PALETTEN];
  check(
    'UITERLIJK_PALETTEN en PALETTEN bevatten exact de 4 overeengekomen paletten (zonder grifel/puur/violet)',
    uiPaletten.length === 4 &&
      kernPaletten.length === 4 &&
      VERWACHTE_4_PALETTEN.every((p) => uiPaletten.includes(p as never) && kernPaletten.includes(p as never)),
    `ui=[${uiPaletten.join(',')}], kern=[${kernPaletten.join(',')}]`,
  );
  check(
    'STANDAARD_TECHNISCH in shared/uiterlijk.ts gebruikt palet «kleur» in donkere modus',
    uiterlijkShared.STANDAARD_TECHNISCH.palet === 'kleur' && uiterlijkShared.STANDAARD_TECHNISCH.modus === 'dark',
    JSON.stringify(uiterlijkShared.STANDAARD_TECHNISCH),
  );

  // 2. Ontkoppeling dag/nacht van paletkeuze (klassiek-wit kan donker; klassiek-zwart kan licht).
  const witDonker = themaKern.resolveer({ theme: 'dark', palet: 'klassiek-wit', auto: undefined, apparaatDonker: false, nu: 0 });
  const zwartLicht = themaKern.resolveer({ theme: 'light', palet: 'klassiek-zwart', auto: undefined, apparaatDonker: true, nu: 0 });
  const oudGrifel = themaKern.leesKeuze('dark', 'grifel');
  const oudPuur = themaKern.leesKeuze('light', 'puur');
  const oudPlum = themaKern.leesKeuze('plum-dark', undefined);
  check(
    'klassiek-wit en klassiek-zwart respecteren zowel licht als donker zonder geforceerde toon',
    witDonker.donker === true &&
      witDonker.presentatie === 'dark' &&
      witDonker.palet === 'klassiek-wit' &&
      zwartLicht.donker === false &&
      zwartLicht.presentatie === 'light' &&
      zwartLicht.palet === 'klassiek-zwart',
  );
  check(
    'verouderde paletten (grifel, puur, violet/plum-dark) vallen schoon terug op «kleur»',
    oudGrifel.palet === 'kleur' &&
      oudPuur.palet === 'kleur' &&
      oudPlum.palet === 'kleur' &&
      oudPlum.modus === 'dark',
    `grifel=${oudGrifel.palet}, puur=${oudPuur.palet}, plum=${oudPlum.palet}/${oudPlum.modus}`,
  );

  // 3. CSS & warme gouden Studio-maquette + subdomeinkleuren voor beide klassieke paletten.
  const css = typeof palettenMod.paletCss === 'function' ? palettenMod.paletCss() : '';
  check(
    'paletCss() bevat licht+donker regels en subdomeinkleuren voor zowel klassiek-wit als klassiek-zwart',
    css.includes('.palet-klassiek-wit') &&
      css.includes('.palet-klassiek-zwart') &&
      css.includes('data-presentation-service') &&
      /\.palet-klassiek-wit[^}]*\.donker|donker[^}]*\.palet-klassiek-wit|palet-klassiek-wit\.donker|data-thema-modus/.test(css),
  );
  const maquetteBron = JSON.stringify((palettenMod as Record<string, unknown>).MAQUETTE ?? {});
  check(
    'maquette-palet gebruikt warm goud i.p.v. oud paars (#5c46a3 / #b3a0ff)',
    !maquetteBron.toLowerCase().includes('#5c46a3') && !maquetteBron.toLowerCase().includes('#b3a0ff'),
  );

  // 4. public/canonical-service.js: 100% JS/TS-pariteit over alle combinaties + ?lang= via history.replaceState zonder page reload.
  const historyCalls: Array<{ state: unknown; title: string; url: string }> = [];
  const replaceCalls: string[] = [];
  const venster: Record<string, unknown> = {
    __TSV_PRESENTATION__: { lang: 'uk' },
    addEventListener: () => undefined,
  };
  const nepDoc = {
    cookie: '',
    documentElement: { lang: 'uk', style: { visibility: '' } },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    head: { appendChild: () => undefined },
    createElement: () => ({ getContext: () => null, dataset: {} }),
  };
  const nepLoc = {
    hostname: 'hub.tarasevych.com',
    origin: 'https://hub.tarasevych.com',
    pathname: '/',
    search: '?lang=nl',
    hash: '#werk',
    replace: (u: string) => { replaceCalls.push(u); },
  };
  const ctx = {
    window: venster,
    location: nepLoc,
    history: {
      replaceState: (state: unknown, title: string, url: string) => {
        historyCalls.push({ state, title, url });
      },
    },
    document: nepDoc,
    sessionStorage: geheugenOpslag(),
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
  };
  runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), ctx);
  const rt = venster.__TSV_CANONICAL_SERVICE__ as
    | { thema?: (o: unknown) => unknown; replaceLegacy?: () => boolean }
    | undefined;

  let verschil = '';
  let aantal = 0;
  const modes = ['light', 'dark', 'device', 'auto', 'plum-dark', 'plum-light', undefined];
  const pals = ['kleur', 'maquette', 'klassiek-wit', 'klassiek-zwart', 'grifel', 'puur', 'violet', undefined];
  const autos = [undefined, { soort: 'zon' }, { soort: 'interval', van: '21:30', tot: '06:15' }];
  const tijden = [new Date('2026-10-10T03:00').getTime(), new Date('2026-10-10T12:00').getTime()];
  for (const theme of modes) {
    for (const palet of pals) {
      for (const auto of autos) {
        for (const nu of tijden) {
          for (const apparaatDonker of [true, false]) {
            aantal++;
            const o = { theme, palet, auto, apparaatDonker, nu };
            const tsUit = JSON.stringify(themaKern.resolveer(o));
            const jsUit = JSON.stringify(rt?.thema?.(o));
            if (tsUit !== jsUit && !verschil) verschil = `${JSON.stringify(o)}\n  ts=${tsUit}\n  js=${jsUit}`;
          }
        }
      }
    }
  }
  check(`JS/TS thema-pariteit over ${aantal} ontkoppelde combinaties`, !verschil && aantal > 0, verschil);

  const herladenNodig = rt?.replaceLegacy?.();
  check(
    'replaceLegacy() stript ?lang=nl op canonieke URL via history.replaceState zonder location.replace',
    herladenNodig === false &&
      replaceCalls.length === 0 &&
      historyCalls.length === 1 &&
      historyCalls[0].url === '/#werk' &&
      nepDoc.cookie.includes('tsv_ecosystem_preferences='),
    `herladen=${String(herladenNodig)}, replaceCalls=${replaceCalls.length}, history=${JSON.stringify(historyCalls)}`,
  );

  // 5. Globale toestemmingspropagatie over alle subdomeinen en vanuit bootstrap.
  const g = globalThis as Record<string, unknown>;
  const vorigeLs = Object.getOwnPropertyDescriptor(g, 'localStorage');
  const vorigeDoc = Object.getOwnPropertyDescriptor(g, 'document');
  const vorigeLoc = Object.getOwnPropertyDescriptor(g, 'location');
  try {
    const cookieDoc = { cookie: '' };
    g.document = cookieDoc;
    g.location = { hostname: 'hub.tarasevych.com', protocol: 'https:' };
    g.localStorage = geheugenOpslag();

    toestemmingMod.bewaarKeuze(true, undefined, 5000);
    const cookieMatch = cookieDoc.cookie.includes('mr_toestemming_v1=');

    // Simuleer een ander subdomein zonder lokale opslag (alleen gedeelde cookie).
    g.location = { hostname: 'huis.tarasevych.com', protocol: 'https:' };
    g.localStorage = geheugenOpslag();
    const uitCookieOpHuis = toestemmingMod.leesKeuze();
    check(
      'één klik op hub propageert direct naar huis.tarasevych.com zonder herhaalde toestemmingsband',
      cookieMatch &&
        uitCookieOpHuis !== null &&
        uitCookieOpHuis.analyse === true &&
        toestemmingMod.bandNodig(uitCookieOpHuis) === false,
    );

    // Controleer eventuele bootstrap-hydratatiehelper in toestemming.ts of ToestemmingBand.tsx.
    const toestBron = readFileSync('src/toestemming/toestemming.ts', 'utf8') + '\n' + readFileSync('src/toestemming/ToestemmingBand.tsx', 'utf8');
    check(
      'toestemming ondersteunt synchronisatie vanuit bootstrap analyticsConsent',
      toestBron.includes('analyticsConsent'),
    );
  } finally {
    if (vorigeLs) Object.defineProperty(g, 'localStorage', vorigeLs); else delete g.localStorage;
    if (vorigeDoc) Object.defineProperty(g, 'document', vorigeDoc); else delete g.document;
    if (vorigeLoc) Object.defineProperty(g, 'location', vorigeLoc); else delete g.location;
  }

  // 6. Schone tarball-build zonder .gitignore-map rapporten/ (RELEASE-001).
  const rapportenScripts = [
    'scripts/kleur-contrast-controle.mjs',
    'scripts/thema-css.mjs',
    'scripts/merk-officieel-maken.mjs',
  ];
  const zonderMkdir = rapportenScripts.filter((p) => {
    const src = readFileSync(p, 'utf8');
    const idxMkdir = src.search(/mkdirSync\([^\n;]*['"]rapporten['"][^\n;]*recursive:\s*true/);
    const idxTmp = src.indexOf('mkdtempSync(');
    return idxMkdir < 0 || idxTmp < 0 || idxMkdir > idxTmp;
  });
  check(
    'scripts met mkdtempSync onder rapporten/ maken eerst rapporten/ aan met { recursive: true }',
    zonderMkdir.length === 0,
    zonderMkdir.join(', '),
  );
  const { controleer: controleerKleurContrast } = await import('../../scripts/kleur-contrast-controle.mjs');
  const contrastUitslag = await controleerKleurContrast();
  check(
    'kleur-contrast-controle.mjs slaagt zonder fouten over alle paletten',
    contrastUitslag.fouten.length === 0 && contrastUitslag.paren.length > 0,
    contrastUitslag.fouten.join('; '),
  );

  return einde();
}
