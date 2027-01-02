// Регресійні випробування EENHEID-006:
//   1. Усі головні пункти меню, піктограми, технічна смуга та контекстні вкладки сервісів мають чисті українські назви без зайвих англіцизмів (Connect, API, CI, OAuth, Webhooks, MCP).
//   2. Застарілі збережені назви (Connect, API та інтеграції, API, Конвеєри CI, Підключення до API, API-доступ, Додатки та OAuth, Google Drive, OAuth, Webhooks) очищуються автоматично.
//   3. Поки завантажуються офіційні знаки марок, MenuGlyph і Merk показують порожній слот очікування merk-wacht без латинських замінників (G, M, 1D, DB, OD).
//   4. Дотримання Мовного закону (movnyi-zakon) і переносів рядків LF без BOM у всіх змінених файлах EENHEID-006.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { dienstNaam } from '../../shared/foutuitleg';
import { DIENST_IDS, MENU_PAGINAS } from '../../shared/menu-model';
import { taalwetOvertreding } from '../../shared/vaardigheden-ecosysteem';
import { vlagRegel } from '../../shared/vlaggen';
import { DIENST_DEF, WERKBLAD_REGISTER, registerItem } from '../../shared/werkblad-register';
import { serviceTabLabel } from '../../src/dienst-tab-labels';
import { hostNaam } from '../../src/extensie/HostSchakelaar';
import Merk from '../../src/merk/Merk';
import {
  MENU_CATALOG,
  MENU_ICON_OPTIONS,
  MenuGlyph,
  TECH_NAAM,
  herkenStandaardMenuNaam,
  menuLabel,
} from '../../src/menu-voorkeuren';
import { DIENST_LAAD_NAAM } from '../../src/navigatie-snel';
import { STROOK_NAMEN } from '../../src/tech/strook-voorkeur';
import { schoonZijbalkEigenNaam, zijbalkItemNaam } from '../../src/zijbalk-voorkeuren';

const padVan = (rel: string) => path.resolve(process.cwd(), rel);
const lees = (rel: string) => readFileSync(padVan(rel), 'utf8');

const TOEGESTANE_MERKEN_EN_PROTOCOLLEN = /\b(?:GitHub|Google|OneDrive|Dropbox|Microsoft|SSH)\b/g;
const LOSSE_LATIJNSE_WOORDEN = /\b[A-Za-z]{2,}\b/;

function heeftVerbodenEngelsInUk(tekst: string): boolean {
  const zonderMerken = tekst.replace(TOEGESTANE_MERKEN_EN_PROTOCOLLEN, '').trim();
  return LOSSE_LATIJNSE_WOORDEN.test(zonderMerken);
}

export async function main(): Promise<number> {
  const { check, einde } = checker('eenheid-006-menu-zonder-engels');

  // ---------------------------------------------------------------- 1. Головне меню, довідники та перемикач вузлів
  const connectMenu = MENU_CATALOG.find((x) => x.id === 'connect');
  const apiMenu = MENU_CATALOG.find((x) => x.id === 'api');
  const verbindIcoon = MENU_ICON_OPTIONS.find((x) => x.id === 'verbind');
  const driveIcoon = MENU_ICON_OPTIONS.find((x) => x.id === 'drive');
  const cableIcoon = MENU_ICON_OPTIONS.find((x) => x.id === 'cable');

  check(
    '1.1: MENU_CATALOG, DIENST_DEF і HostSchakelaar називають connect «Родинний зв’язок», а api — «Програмні інтеграції»',
    connectMenu?.uk === 'Родинний зв’язок'
      && connectMenu?.nl === 'Gezinsverbinding'
      && DIENST_DEF.connect.titel.uk === 'Родинний зв’язок'
      && DIENST_DEF.connect.titel.nl === 'Gezinsverbinding'
      && hostNaam('connect.tarasevych.com', true) === 'Родинний зв’язок'
      && hostNaam('connect.tarasevych.com', false) === 'Gezinsverbinding'
      && apiMenu?.uk === 'Програмні інтеграції'
      && DIENST_DEF.api.titel.uk === 'Програмні інтеграції'
      && hostNaam('api.tarasevych.com', true) === 'Програмні інтеграції',
  );

  check(
    '1.2: піктограми меню, технічна смуга, пояснення збоїв і прапорець connect-familie-v1 мають українські підписи',
    verbindIcoon?.uk === 'Родинний зв’язок'
      && driveIcoon?.uk === 'Диск Google'
      && cableIcoon?.uk === 'Міст ШІ'
      && STROOK_NAMEN.api?.uk === 'Програмний доступ'
      && dienstNaam('uk', 'connect') === 'Родинний зв’язок (connect)'
      && dienstNaam('uk', 'api') === 'Програмні інтеграції (api)'
      && vlagRegel('connect-familie-v1')?.functie[0] === 'Родинний зв’язок'
      && vlagRegel('connect-familie-v1')?.functie[1] === 'Gezinsverbinding',
  );

  const foutenHoofdmenu: string[] = [];
  for (const item of MENU_CATALOG) {
    if (heeftVerbodenEngelsInUk(item.uk)) foutenHoofdmenu.push(`MENU_CATALOG.${item.id}: ${item.uk}`);
  }
  for (const ic of MENU_ICON_OPTIONS) {
    if (heeftVerbodenEngelsInUk(ic.uk)) foutenHoofdmenu.push(`MENU_ICON_OPTIONS.${ic.id}: ${ic.uk}`);
  }
  for (const [k, v] of Object.entries(TECH_NAAM.uk)) {
    if (v && heeftVerbodenEngelsInUk(v)) foutenHoofdmenu.push(`TECH_NAAM.uk.${k}: ${v}`);
  }
  for (const [k, v] of Object.entries(STROOK_NAMEN)) {
    if (heeftVerbodenEngelsInUk(v.uk)) foutenHoofdmenu.push(`STROOK_NAMEN.${k}: ${v.uk}`);
  }
  for (const [k, v] of Object.entries(DIENST_LAAD_NAAM)) {
    if (heeftVerbodenEngelsInUk(v.uk)) foutenHoofdmenu.push(`DIENST_LAAD_NAAM.${k}: ${v.uk}`);
  }
  check(
    '1.3: жоден український пункт MENU_CATALOG, MENU_ICON_OPTIONS, TECH_NAAM, STROOK_NAMEN або DIENST_LAAD_NAAM не містить випадкових англійських слів',
    foutenHoofdmenu.length === 0
      && DIENST_LAAD_NAAM.connect?.uk === 'Родинний зв’язок'
      && DIENST_LAAD_NAAM.connect?.nl === 'Gezinsverbinding'
      && DIENST_LAAD_NAAM.api?.uk === 'Програмні інтеграції'
      && DIENST_LAAD_NAAM.api?.nl === 'API en integraties',
    foutenHoofdmenu.join('; '),
  );

  // ---------------------------------------------------------------- 2. Підменю сервісів і каталог робочого стола
  check(
    '2.1: контекстні вкладки cloud, github, api та admin повертають очищені українські назви',
    serviceTabLabel('google', 'uk', 'cloud') === 'Диск Google'
      && serviceTabLabel('actions', 'uk', 'github') === 'Конвеєри перевірок'
      && serviceTabLabel('oauth', 'uk', 'api') === 'Авторизація'
      && serviceTabLabel('webhooks', 'uk', 'api') === 'Вебвиклики'
      && serviceTabLabel('verbindingen', 'uk', 'api') === 'Програмні підключення'
      && serviceTabLabel('access', 'uk', 'api') === 'Програмний доступ'
      && serviceTabLabel('apps', 'uk', 'admin') === 'Додатки та авторизація',
  );

  const foutenTabbladen: string[] = [];
  for (const dienst of DIENST_IDS) {
    for (const pagina of MENU_PAGINAS[dienst] || []) {
      const label = serviceTabLabel(pagina, 'uk', dienst);
      if (heeftVerbodenEngelsInUk(label)) foutenTabbladen.push(`${dienst}/${pagina}: ${label}`);
      const reg = registerItem(`pg:${dienst}/${pagina}`);
      if (!reg || reg.titel.uk !== label) {
        foutenTabbladen.push(`WERKBLAD_REGISTER(pg:${dienst}/${pagina}): ${reg?.titel.uk ?? 'немає'} !== ${label}`);
      }
    }
  }
  check(
    `2.2: усі вкладки всіх ${DIENST_IDS.length} сервісів у serviceTabLabel і WERKBLAD_REGISTER узгоджені та вільні від сторонніх англійських слів`,
    foutenTabbladen.length === 0 && WERKBLAD_REGISTER.length > 0,
    foutenTabbladen.join('; '),
  );

  // ---------------------------------------------------------------- 3. Очищення застарілих збережених назв
  check(
    '3.1: herkenStandaardMenuNaam і menuLabel скидають застарілі збережені назви «Connect», «API та інтеграції» й «API», не чіпаючи власних назв',
    herkenStandaardMenuNaam('connect', 'Connect') === true
      && herkenStandaardMenuNaam('api', 'API та інтеграції') === true
      && herkenStandaardMenuNaam('api', 'API') === true
      && menuLabel('connect', 'uk', 'Connect') === 'Родинний зв’язок'
      && menuLabel('connect', 'nl', 'Connect') === 'Gezinsverbinding'
      && menuLabel('api', 'uk', 'API та інтеграції') === 'Програмні інтеграції'
      && menuLabel('connect', 'uk', 'Сімейна мережа') === 'Сімейна мережа',
  );

  check(
    '3.2: schoonZijbalkEigenNaam і zijbalkItemNaam скидають старі англізовані підписи вкладок і зберігають справжні перейменування користувача',
    schoonZijbalkEigenNaam('pg:github/actions', 'Конвеєри CI') === undefined
      && zijbalkItemNaam('pg:github/actions', 'uk', 'Конвеєри CI') === 'Конвеєри перевірок'
      && schoonZijbalkEigenNaam('pg:api/verbindingen', 'Підключення до API') === undefined
      && zijbalkItemNaam('pg:api/verbindingen', 'uk', 'Підключення до API') === 'Програмні підключення'
      && schoonZijbalkEigenNaam('pg:api/access', 'API-доступ') === undefined
      && schoonZijbalkEigenNaam('pg:admin/apps', 'Додатки та OAuth') === undefined
      && schoonZijbalkEigenNaam('pg:cloud/google', 'Google Drive') === undefined
      && schoonZijbalkEigenNaam('pg:api/oauth', 'OAuth') === undefined
      && schoonZijbalkEigenNaam('pg:api/webhooks', 'Webhooks') === undefined
      && zijbalkItemNaam('pg:connect/family', 'uk', 'Сім’я') === 'Сім’я',
  );

  // ---------------------------------------------------------------- 4. Офіційний знак або порожній слот очікування замість латинських літер G / M / 1D / DB / OD
  const merkSleutels = [
    ['google', 'google'],
    ['microsoft', 'microsoft'],
    ['drive', 'googledrive'],
    ['onedrive', 'microsoftonedrive'],
    ['dropbox', 'dropbox'],
  ] as const;
  const fallbackFouten: string[] = [];
  for (const [icon, merkKey] of merkSleutels) {
    const htmlGlyph = renderToString(createElement(MenuGlyph, { icon }));
    const tekstGlyph = htmlGlyph.replace(/<[^>]+>/g, '').trim();
    if (!htmlGlyph.includes('merk-wacht') || !htmlGlyph.includes("data-merk=\"wacht\"") || tekstGlyph !== '') {
      fallbackFouten.push(`MenuGlyph(${icon}): ${htmlGlyph}`);
    }
    const htmlMerk = renderToString(createElement(Merk, { merk: merkKey, vorm: 'gliefje', maat: 22 }));
    const tekstMerk = htmlMerk.replace(/<[^>]+>/g, '').trim();
    const geldigMerk = (htmlMerk.includes('merk-wacht') && htmlMerk.includes('data-merk="wacht"'))
      || (htmlMerk.includes('data-merk-laag="officieel"') && htmlMerk.includes('<img '));
    if (!geldigMerk || htmlMerk.includes('merk-neutraal') || htmlMerk.includes('merk-mono') || tekstMerk !== '') {
      fallbackFouten.push(`Merk(${merkKey}): ${htmlMerk}`);
    }
  }
  check(
    '4.1: MenuGlyph і Merk показують або офіційний векторний знак, або порожній слот merk-wacht без літер G, M, 1D, DB чи OD',
    fallbackFouten.length === 0,
    fallbackFouten.join('; '),
  );

  // ---------------------------------------------------------------- 5. Очищення службових текстів, LF і Мовний закон
  const huisTsx = lees('src/huis/HuisPagina.tsx');
  const verbindingTsx = lees('src/verbinden/VerbindenFamiliePagina.tsx');
  const verenigdTsx = lees('src/VerenigdDienstApp.tsx');
  const appTsx = lees('src/App.tsx');
  const sessiesTsx = lees('src/BeveiligingSessiesPaneel.tsx');
  const techLaagTsx = lees('src/tech/TechLaag.tsx');
  check(
    '5.1: службові сторінки та картки замінили «Connect» на «Родинний зв’язок» і «Налаштування ID» на «Налаштування облікового запису», без одруку «в журналом»',
    huisTsx.includes('Роботу домашнього вузла відновлено в журналі Родинного зв’язку.')
      && !huisTsx.includes('в журналом Родинного')
      && !/\bConnect\b/.test(huisTsx)
      && !/\bConnect\b/.test(verbindingTsx)
      && !/\bConnect\b/.test(verenigdTsx)
      && appTsx.includes('Код родинного запрошення недійсний, прострочений або призначений для іншої електронної адреси.')
      && !/\bConnect\b/.test(appTsx)
      && !/\bConnect\b/.test(sessiesTsx)
      && techLaagTsx.includes("uk ? 'Програмний доступ' : 'API'"),
  );

  const gewijzigdeBestanden = [
    'src/menu-voorkeuren.tsx',
    'src/merk/Merk.tsx',
    'shared/werkblad-register.ts',
    'src/extensie/HostSchakelaar.tsx',
    'src/dienst-tab-labels.ts',
    'src/MenuIndelingInstellingen.tsx',
    'src/zijbalk-voorkeuren.ts',
    'src/tech/strook-voorkeur.ts',
    'src/tech/TechLaag.tsx',
    'src/VerenigdDienstApp.tsx',
    'src/App.tsx',
    'src/verbinden/VerbindenFamiliePagina.tsx',
    'src/huis/HuisPagina.tsx',
    'src/BeveiligingSessiesPaneel.tsx',
    'shared/foutuitleg.ts',
    'src/domeinen/eigen-domein-stand-client.ts',
    'shared/vlaggen.ts',
    'shared/weigering-tekst.ts',
    'shared/zoek-ui-knoppen.generated.ts',
    'index.html',
    'src/navigatie-snel.ts',
    'src/werkblad/onderdelen/Start.tsx',
    'src/ApiPlatformWeergave.tsx',
    'shared/integraties-detail.ts',
    'tests/eenheid/eenheid-006-menu-zonder-engels.test.ts',
  ];
  let crlfFouten = 0;
  const taalOvertredingen: string[] = [];
  const ruRe = /[\u0451\u044a\u044b\u044d\u0401\u042a\u042b\u042d]/;
  for (const pad of gewijzigdeBestanden) {
    const inh = lees(pad);
    if (inh.includes('\r\n') || inh.charCodeAt(0) === 0xfeff) {
      crlfFouten += 1;
      taalOvertredingen.push(`${pad}: виявлено CRLF або BOM`);
    }
    if (ruRe.test(inh)) taalOvertredingen.push(`${pad}: заборонені символи кирилиці`);
  }
  const testInhoud = lees('tests/eenheid/eenheid-006-menu-zonder-engels.test.ts');
  if (taalwetOvertreding(testInhoud)) {
    taalOvertredingen.push('tests/eenheid/eenheid-006-menu-zonder-engels.test.ts: порушення movnyi-zakon');
  }
  if (existsSync(padVan('.git'))) {
    try {
      const diffUit = execFileSync('git', ['diff', '--unified=0', '--', ...gewijzigdeBestanden], { encoding: 'utf8' });
      const toegevoegd = diffUit
        .split('\n')
        .filter((r) => r.startsWith('+') && !r.startsWith('+++'))
        .map((r) => r.slice(1))
        .join('\n');
      if (taalwetOvertreding(toegevoegd)) {
        taalOvertredingen.push('git diff (+): виявлено порушення movnyi-zakon у доданих рядках');
      }
    } catch { /* git недоступний */ }
  }
  check(
    '5.2: усі змінені файли EENHEID-006 мають чистий LF без BOM і 0 порушень Мовного закону',
    crlfFouten === 0 && taalOvertredingen.length === 0,
    taalOvertredingen.join('; '),
  );

  return einde();
}
