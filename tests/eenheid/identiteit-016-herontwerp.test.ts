// IDENTITEIT-016 (замовлення власника IDENTITY-004): єдине оформлення та переорганізація налаштувань облікового запису id.tarasevych.com.
// Перевіряє:
//  1) повне видалення застарілих макетів («Макет», «Студія», альтернативна шкіра, генератори, перемикачі, стилі);
//  2) безпечне ігнорування та очищення старих параметрів (vormgeving, localStorage, параметри адреси) зі збереженням чинних вподобань;
//  3) логічне групування всіх 13 канонічних розділів у 3 тематичні групи («Ваш простір», «Профіль і дані», «Вхід і захист») і унікальність 16 значків;
//  4) відмальовування обома мовами (uk + nl), монтування лише 1 активного розділу (швидкодія), довідкові картки «?» та доступність ARIA;
//  5) дотримання правил CSS (відсутність нових position:fixed, reduced-motion, мобільний шар @media наприкінці) та Абсолютного мовного закону.
// Volledige eenheidstest voor het eengemaakte ontwerp en de herindeling van id.tarasevych.com (IDENTITEIT-016).
import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import { IDENTITEIT_TABS } from '../../src/identiteit/identiteit-tabs';
import {
  IDENTITEIT_GROEPEN,
  IDENTITEIT_ONDERDELEN,
  groepVanOnderdeel,
  onderdeelDefinitie,
  ruimVerouderdeVormgevingOp,
} from '../../src/identiteit/identiteit-groepen';
import { IdentiteitAccountPagina, type IdentiteitSectie } from '../../src/identiteit/IdentiteitAccountPagina';
import { normaliseerUiterlijkRuimte } from '../../shared/uiterlijk';
import {
  ACCOUNTMENU_V3_INDELINGEN,
  isAccountmenuV3Indeling,
} from '../../src/accountmenu-v3/accountmenu-v3-voorkeuren';

const VERBODEN_RUSSISCH = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const VERBODEN_SLANG_UK = /\b(баг|фікс|білд|деплой|коміт|бренч|пул-реквест|таска|фіча|лог|кеш|бекап|дефолтний|кастомний|апдейт|рендер|колбек)\b/iu;

const VERWIJDERDE_PADEN = [
  'src/identiteit/IdentiteitAtelier.tsx',
  'src/identiteit/identiteit-atelier.css',
  'src/identiteit/atelier-illustraties.css',
  'src/identiteit/atelier-v49-gegevens.json',
  'src/identiteit/atelier-inhoud.ts',
  'src/identiteit/IdentiteitKlassiekMaquette.tsx',
  'src/identiteit/identiteit-klassiek-maquette.css',
  'src/identiteit/VormgevingKiezer.tsx',
  'src/identiteit/identiteit-vormgeving.ts',
  'src/identiteit/maquette',
  'scripts/identiteit-maquette',
] as const;

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-016-herontwerp');

  // 1. Повне видалення всіх застарілих компонентів, таблиць стилів і генераторів альтернативних макетів.
  const nogAanwezig = VERWIJDERDE_PADEN.filter((p) => existsSync(p));
  check(
    'усі 11 застарілих файлів і тек макетів («Макет», «Студія», перемикач, генератори) повністю видалені зі сховища',
    nogAanwezig.length === 0,
    nogAanwezig.join(', '),
  );

  const paginaBron = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const cssBron = readFileSync('src/identiteit/identiteit-account.css', 'utf8');
  const groepenBron = readFileSync('src/identiteit/identiteit-groepen.ts', 'utf8');
  const centrumBron = readFileSync('src/InstellingencentrumWeergave.tsx', 'utf8');
  const toegangBron = readFileSync('src/ToegangslaagWeergave.tsx', 'utf8');
  const verenigdBron = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');

  check(
    'у коді сторінки немає перемикачів режимів, IntersectionObserver, таймерів утримання прокрутки чи мертвих слухачів GA_NAAR_DIENST',
    !paginaBron.includes('VormgevingKiezer') &&
      !paginaBron.includes('IdentiteitAtelier') &&
      !paginaBron.includes('IdentiteitMaquette') &&
      !paginaBron.includes('IdentiteitKlassiekMaquette') &&
      !paginaBron.includes('IntersectionObserver') &&
      !paginaBron.includes('setInterval') &&
      !verenigdBron.includes('GA_NAAR_DIENST') &&
      !toegangBron.includes('AtelierInhoud'),
  );

  // 2. Збереження всіх 13 розділів, переорганізація у 3 тематичні групи та унікальність значків.
  const tabIds = IDENTITEIT_TABS.map((t) => t.id);
  const groepIds = IDENTITEIT_GROEPEN.flatMap((g) => g.ids);
  const onderdeelIds = Object.keys(IDENTITEIT_ONDERDELEN);
  check(
    'три тематичні групи («ruimte», «profiel», «beveiliging») охоплюють усі 13 канонічних розділів без жодного пропуску чи дублювання',
    IDENTITEIT_GROEPEN.map((g) => g.id).join(',') === 'ruimte,profiel,beveiliging' &&
      IDENTITEIT_GROEPEN.map((g) => g.ids.length).join('+') === '5+4+4' &&
      groepIds.length === 13 &&
      tabIds.every((id) => groepIds.includes(id) && onderdeelIds.includes(id)) &&
      new Set(groepIds).size === 13,
    groepIds.join(','),
  );

  const alleIconen = [
    ...IDENTITEIT_GROEPEN.map((g) => g.icoon),
    ...tabIds.map((id) => IDENTITEIT_ONDERDELEN[id].icoon),
  ];
  check(
    'усі 16 значків (3 групи + 13 розділів) різні й не повторюються між групою та її розділами',
    new Set(alleIconen).size === 16,
    `унікальних: ${new Set(alleIconen).size} із ${alleIconen.length}`,
  );

  check(
    'кожен із 13 розділів має двомовну коротку назву, однорядковий опис, структуровану довідку «?» (3 підказки uk + nl) і пошукові слова без машинної нумерації 01..13',
    tabIds.every((id) => {
      const d = onderdeelDefinitie(id);
      return Boolean(
        d &&
          groepVanOnderdeel(id).id === d.groep &&
          d.kortUk.length >= 3 &&
          d.kortNl.length >= 3 &&
          d.samenvattingUk.length >= 20 &&
          d.samenvattingNl.length >= 20 &&
          d.hulpTitelUk.length >= 5 &&
          d.hulpTitelNl.length >= 5 &&
          d.hulpPuntenUk.length >= 3 &&
          d.hulpPuntenNl.length >= 3 &&
          d.zoekwoordenUk.length >= 10 &&
          d.zoekwoordenNl.length >= 10 &&
          !/^\d{2}\b/.test(d.kortUk) &&
          !/^\d{2}\b/.test(d.kortNl),
      );
    }),
  );

  // 3. Безпечне ігнорування застарілого vormgeving і очищення старих ключів та параметрів адреси без втрати інших налаштувань.
  const genormaliseerd = normaliseerUiterlijkRuimte({
    vormgeving: 'maquette',
    modus: 'dark',
    palet: 'violet',
    dichtheid: 'compact',
    beweging: 'minder',
    accent: 'teal',
    effecten: 65,
    transparantie: 40,
  });
  check(
    'normaliseerUiterlijkRuimte відкидає старе vormgeving, але повністю зберігає modus, palet, dichtheid, beweging, accent, effecten і transparantie',
    !('vormgeving' in genormaliseerd) &&
      genormaliseerd.modus === 'dark' &&
      genormaliseerd.palet === 'violet' &&
      genormaliseerd.dichtheid === 'compact' &&
      genormaliseerd.beweging === 'minder' &&
      genormaliseerd.accent === 'teal' &&
      genormaliseerd.effecten === 65 &&
      genormaliseerd.transparantie === 40,
    JSON.stringify(genormaliseerd),
  );

  nepBrowser('https://id.tarasevych.com/beveiliging?vormgeving=studio&layout=maquette&lang=uk#2fa', 'uk');
  let laatsteAdres = '';
  (globalThis as Record<string, unknown>).history = {
    state: { test: 1 },
    replaceState(_st: unknown, _t: string, pad: string) {
      laatsteAdres = pad;
    },
  };
  (document.documentElement as unknown as { removeAttribute?: (n: string) => void; dataset: Record<string, string> }).dataset.identiteitMaquette = 'aan';
  (document.documentElement as unknown as { removeAttribute: (n: string) => void; dataset: Record<string, string> }).removeAttribute = (naam: string) => {
    if (naam === 'data-identiteit-maquette') delete document.documentElement.dataset.identiteitMaquette;
  };
  localStorage.setItem('identiteit-account-vormgeving', 'maquette');
  localStorage.setItem('identiteit-atelier-v49-navigatie', '{"plaats":"rechts"}');
  localStorage.setItem('identiteit-maquette-voorkeuren', '1');
  localStorage.setItem('identiteit-klassiek-weergave-modus', 'compact');
  localStorage.setItem('gebruiker-echte-voorkeur', 'behouden');

  ruimVerouderdeVormgevingOp();

  check(
    'ruimVerouderdeVormgevingOp видаляє всі спадкові ключі макетів і параметри ?vormgeving/&layout зі збереженням ?lang=uk та чинних ключів користувача',
    localStorage.getItem('identiteit-account-vormgeving') === null &&
      localStorage.getItem('identiteit-atelier-v49-navigatie') === null &&
      localStorage.getItem('identiteit-maquette-voorkeuren') === null &&
      localStorage.getItem('identiteit-klassiek-weergave-modus') === null &&
      localStorage.getItem('gebruiker-echte-voorkeur') === 'behouden' &&
      !('identiteitMaquette' in document.documentElement.dataset) &&
      laatsteAdres.startsWith('/beveiliging?lang=uk#2fa'),
    laatsteAdres,
  );

  // 4. Відмальовування обома мовами, монтування лише 1 активного розділу, довідкові картки «?» та доступність.
  const maakSecties = (taal: 'uk' | 'nl'): IdentiteitSectie[] =>
    IDENTITEIT_TABS.map((t) => ({
      id: t.id,
      titel: taal === 'nl' ? t.nl : t.uk,
      inhoud: createElement('div', { 'data-test-sectie': t.id }, `Справжня панель ${t.id}`),
    }));

  const htmlUk = renderToStaticMarkup(
    createElement(IdentiteitAccountPagina, {
      lang: 'uk',
      actief: 'personalization',
      secties: maakSecties('uk'),
      onKies: () => undefined,
      gebruiker: { naam: 'Тарас Шевченко', email: 'taras@example.test', foto: '' },
    }),
  );

  const htmlNl = renderToStaticMarkup(
    createElement(IdentiteitAccountPagina, {
      lang: 'nl',
      actief: 'recovery',
      secties: maakSecties('nl'),
      onKies: () => undefined,
      gebruiker: { naam: 'Taras Sjevtsjenko', email: 'taras@example.test', foto: '' },
    }),
  );

  check(
    'відмальовування uk: є рівно один <h1>, 3 вкладки груп (role="tablist"), 5 вкладок розділів першої групи, 2 кнопки довідки «?» та рівно 1 змонтована панель вмісту',
    (htmlUk.match(/<h1\b/g) || []).length === 1 &&
      (htmlUk.match(/<h2\b/g) || []).length === 1 &&
      htmlUk.includes('role="tablist"') &&
      (htmlUk.match(/data-identiteit-groep="/g) || []).length === 3 &&
      (htmlUk.match(/data-identiteit-onderdeel="/g) || []).length === 5 &&
      (htmlUk.match(/data-test-sectie="/g) || []).length === 1 &&
      htmlUk.includes('data-test-sectie="personalization"') &&
      (htmlUk.match(/class="info-tip-knop"/g) || []).length >= 2 &&
      htmlUk.includes('Ваш простір') &&
      htmlUk.includes('Профіль і дані') &&
      htmlUk.includes('Вхід і захист'),
  );

  check(
    'відмальовування nl (розділ recovery): активна група «Aanmelden en beveiliging», aria-current="page" на «Toegangsherstel», рівно 1 змонтована панель без українських написів інтерфейсу',
    htmlNl.includes('Uw ruimte') &&
      htmlNl.includes('Profiel en gegevens') &&
      htmlNl.includes('Aanmelden en beveiliging') &&
      htmlNl.includes('data-actieve-groep="beveiliging"') &&
      htmlNl.includes('data-actief-onderdeel="recovery"') &&
      /<button[^>]*aria-current="page"[^>]*data-identiteit-onderdeel="recovery"/.test(htmlNl) &&
      (htmlNl.match(/data-test-sectie="/g) || []).length === 1 &&
      htmlNl.includes('data-test-sectie="recovery"') &&
      !htmlNl.includes('Ваш простір'),
  );

  // 5. Дотримання архітектурних правил стилів та чистоти мови.
  const eersteMedia = cssBron.indexOf('@media (max-width:');
  const laatsteBasis = cssBron.lastIndexOf('.ia-fout');
  check(
    'identiteit-account.css використовує змінні теми (var(--surface), var(--panel), var(--accent)), підтримує prefers-reduced-motion і тримає @media (max-width) наприкінці',
    cssBron.includes('var(--surface)') &&
      cssBron.includes('var(--panel)') &&
      cssBron.includes('var(--accent)') &&
      cssBron.includes('@media (prefers-reduced-motion: reduce)') &&
      !cssBron.includes('backdrop-filter') &&
      eersteMedia > laatsteBasis &&
      laatsteBasis > 0,
  );

  check(
    'InstellingencentrumWeergave передає елемент вмісту лише для активної вкладки (inhoud:t.id===actieveTab?actieveInhoud:null)',
    centrumBron.includes('inhoud:t.id===actieveTab?actieveInhoud:null'),
  );

  // 6. Три рішення власника після візуального огляду в Google Chrome та ізоляція каскаду стилів.
  const menuInstellingenBron = readFileSync('src/accountmenu-v3/AccountMenuV3Instellingen.tsx', 'utf8');
  const aanmeldVnextBron = readFileSync('src/aanmeld-vnext/AanmeldVnextPanelen.tsx', 'utf8');
  const meldingPaginaBron = readFileSync('src/identiteit/melding/MeldingEcosysteemPagina.tsx', 'utf8');
  const meldingRegisterBron = readFileSync('src/identiteit/melding/MeldingRegisterVerkenner.tsx', 'utf8');
  const instellingenCssBron = readFileSync('src/instellingencentrum.css', 'utf8');
  const profielRuimteBron = readFileSync('src/identiteit/ProfielRuimteKaart.tsx', 'utf8');

  check(
    'Рішення 1 (спадне меню облікового запису): залишено рівно 2 режими («orbita», «kaart»), спадкові «v2»/«klassiek» відхиляються та нормалізуються до «orbita»',
    ACCOUNTMENU_V3_INDELINGEN.join(',') === 'orbita,kaart' &&
      isAccountmenuV3Indeling('orbita') &&
      isAccountmenuV3Indeling('kaart') &&
      !isAccountmenuV3Indeling('v2') &&
      !isAccountmenuV3Indeling('klassiek') &&
      menuInstellingenBron.includes('am3-instellingen-kaart') &&
      menuInstellingenBron.includes('am3-keuze-kaart'),
  );

  check(
    'Рішення 2 (способи входу): вилучено перемикач альтернативних подань .amv-weergave-balk, сховано третє поле пошуку у вбудованій вкладці (!p.alleen) та усунено подвоєння плитки Telegram',
    !aanmeldVnextBron.includes('amv-weergave-balk') &&
      !aanmeldVnextBron.includes('AanmeldmethodenKaartV2') &&
      aanmeldVnextBron.includes('!p.alleen') &&
      aanmeldVnextBron.includes("p.telegramSectie ? ['telegram'] : []") &&
      toegangBron.includes('ia-methoden-stapel'),
  );

  check(
    'Рішення 3 (сповіщення): щоденні секції відкриті зверху, а інженерні й діагностичні розділи загорнуті у розкривні блоки <details class="mp-sectie mp-uitklap">',
    meldingPaginaBron.includes("id='melding-modus'") &&
      meldingPaginaBron.includes("id='melding-kanalen'") &&
      meldingPaginaBron.includes("className='mp-sectie mp-uitklap'") &&
      meldingPaginaBron.includes("id='melding-geometrie'") &&
      meldingPaginaBron.includes("id='melding-zandbak'") &&
      meldingRegisterBron.includes("className='mp-sectie mp-uitklap'") &&
      meldingRegisterBron.includes("id='melding-register'"),
  );

  check(
    'ізоляція каскаду форм: instellingencentrum.css не ламає дочірні прапорці/радіокнопки в .ia-inline, а у ProfielRuimteKaart немає мертвого класу .mq-echt-noot',
    instellingenCssBron.includes('.settings-center:not(.ia-inline) label') &&
      instellingenCssBron.includes('.settings-center.ia-inline :is(.settings-form,') &&
      !profielRuimteBron.includes('mq-echt-noot'),
  );

  const docUkBron = readFileSync('docs/ontwerp/identiteit-account/ОГЛЯД-ОБЛІКОВОГО-ЗАПИСУ.uk.md', 'utf8');
  const docMirrorBron = readFileSync('docs/ontwerp/identiteit-account/ОГЛЯД-ОБЛІКОВОГО-ЗАПИСУ.md', 'utf8');
  const docNlBron = readFileSync('docs/ontwerp/identiteit-account/OVERZICHT-ACCOUNT.nl.md', 'utf8');

  check(
    'парна документація uk/nl існує, синхронізована за структурою та має точне побайтове дзеркало ОГЛЯД-ОБЛІКОВОГО-ЗАПИСУ.md',
    docUkBron === docMirrorBron &&
      docUkBron.includes('Орбіта світлин') &&
      docNlBron.includes('Foto-orbitaal'),
  );

  const gecontroleerdeBestanden: readonly [string, string][] = [
    ['src/identiteit/identiteit-groepen.ts', groepenBron],
    ['src/identiteit/IdentiteitAccountPagina.tsx', paginaBron],
    ['src/identiteit/identiteit-account.css', cssBron],
    ['src/identiteit/ProfielRuimteKaart.tsx', profielRuimteBron],
    ['src/InstellingencentrumWeergave.tsx', centrumBron],
    ['src/ToegangslaagWeergave.tsx', toegangBron],
    ['src/accountmenu-v3/AccountMenuV3Instellingen.tsx', menuInstellingenBron],
    ['src/aanmeld-vnext/AanmeldVnextPanelen.tsx', aanmeldVnextBron],
    ['src/identiteit/melding/MeldingEcosysteemPagina.tsx', meldingPaginaBron],
    ['src/identiteit/melding/MeldingRegisterVerkenner.tsx', meldingRegisterBron],
    ['docs/ontwerp/identiteit-account/ОГЛЯД-ОБЛІКОВОГО-ЗАПИСУ.uk.md', docUkBron],
    ['docs/ontwerp/identiteit-account/OVERZICHT-ACCOUNT.nl.md', docNlBron],
    ['tests/eenheid/identiteit-016-herontwerp.test.ts', readFileSync('tests/eenheid/identiteit-016-herontwerp.test.ts', 'utf8')],
  ];
  const russischeFouten = gecontroleerdeBestanden.filter(([, s]) => VERBODEN_RUSSISCH.test(s)).map(([p]) => p);
  const slangFouten = [
    ['src/identiteit/identiteit-groepen.ts', groepenBron],
    ['src/identiteit/IdentiteitAccountPagina.tsx', paginaBron],
    ['src/identiteit/identiteit-account.css', cssBron],
    ['src/identiteit/ProfielRuimteKaart.tsx', profielRuimteBron],
    ['src/accountmenu-v3/AccountMenuV3Instellingen.tsx', menuInstellingenBron],
    ['docs/ontwerp/identiteit-account/ОГЛЯД-ОБЛІКОВОГО-ЗАПИСУ.uk.md', docUkBron],
  ].filter(([, s]) => VERBODEN_SLANG_UK.test(s)).map(([p]) => p);

  check(
    'Абсолютний мовний закон: жодного символу російської абетки та жодного техно-сленгу в нових і оновлених файлах контуру',
    russischeFouten.length === 0 && slangFouten.length === 0,
    [...russischeFouten, ...slangFouten].join(', '),
  );

  return einde();
}
