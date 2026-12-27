// KLASSIEK-009A / ONTWERP-001: перевірка консолідованої програмної брами машинних ключів (/toegang),
// зашифрованого сховища таємниць власника (/kluis) та реєстру зовнішніх з’єднань (/verbindingen)
// у ApiPlatformWeergave.tsx та єдиному src/api-platform-weergave.css (після злиття api-sleutels-maquette.css і api-sleutels-klassiek.css):
// збереження захисту від ШІ ({...verborgenVoorAi}, data-api-plaintext-once, GeheimFormulier), компактної шапки <SectieKop>,
// піктограмної кнопки <IcoonActieKnop>, контрасту WCAG ≥ 14:1 у класичних темах, нуль поза-a11y !important, нуль старих палітр і мовної чистоти.
import { existsSync, readFileSync } from 'node:fs';
import { kopReserves } from '../../scripts/plaatsing-controle.mjs';
import { merkContrast } from '../../src/merk/merk-register';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function inhoudBuitenMediaBlokken(cssInhoud: string, eersteMediaIndex: number): string {
  if (eersteMediaIndex < 0) return '';
  const staart = cssInhoud.slice(eersteMediaIndex);
  let diepte = 0;
  let inMedia = false;
  let buiten = '';
  let i = 0;
  while (i < staart.length) {
    if (!inMedia) {
      const rest = staart.slice(i);
      const treffer = rest.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*@media\s*\(\s*max-width[^)]*\)\s*\{/);
      if (treffer) {
        inMedia = true;
        diepte = 1;
        i += treffer[0].length;
        continue;
      }
      buiten += staart[i];
      i += 1;
    } else {
      const teken = staart[i];
      if (teken === '{') diepte += 1;
      else if (teken === '}') {
        diepte -= 1;
        if (diepte === 0) inMedia = false;
      }
      i += 1;
    }
  }
  return buiten.replace(/\/\*[\s\S]*?\*\//g, '').trim();
}

export async function main(): Promise<number> {
  const { check, einde } = checker('klassiek-009a-sleutelpoort');

  const tsxPad = 'src/ApiPlatformWeergave.tsx';
  const cssPad = 'src/api-platform-weergave.css';
  const kernKlassiekPad = 'src/maquette-kern/maquette-klassiek.css';
  const testPad = 'tests/eenheid/klassiek-009a-sleutelpoort.test.ts';

  const tsxBron = readFileSync(tsxPad, 'utf8');
  const css = readFileSync(cssPad, 'utf8');
  const kernKlassiekCss = readFileSync(kernKlassiekPad, 'utf8');
  const zelfBron = readFileSync(testPad, 'utf8');

  check(
    'api-sleutels-maquette.css та api-sleutels-klassiek.css злито в єдиний src/api-platform-weergave.css зі збереженням {...verborgenVoorAi}, data-api-plaintext-once, GeheimFormulier та <IcoonActieKnop>',
    !existsSync('src/api-sleutels-maquette.css') &&
      !existsSync('src/api-sleutels-klassiek.css') &&
      tsxBron.includes("import './api-platform-weergave.css';") &&
      tsxBron.includes('{...verborgenVoorAi}') &&
      tsxBron.includes("data-api-plaintext-once='true'") &&
      tsxBron.includes('<GeheimFormulier') &&
      tsxBron.includes('<SectieKop') &&
      tsxBron.includes('<IcoonActieKnop') &&
      tsxBron.includes('<MaquetteAnkerRail') &&
      tsxBron.includes("<IntegratieStrook lang={lang} dienst='api'"),
  );

  const witContrastKaart = merkContrast('#111418', '#f1f3f6');
  const witContrastCode = merkContrast('#111418', '#ffffff');
  const zwartContrastKaart = merkContrast('#f3f4f6', '#1b1f27');
  const zwartContrastCode = merkContrast('#f3f4f6', '#0c0e12');

  check(
    'ядро maquette-klassiek.css забезпечує матові контрастні поверхні (≥ 14:1 у Білій і Чорній класиці) для одноразового секрету й блоків коду',
    kernKlassiekCss.includes('--mq-oppervlak-2: var(--surface, #f1f3f6);') &&
      kernKlassiekCss.includes('--mq-tekst: var(--text, #111418);') &&
      kernKlassiekCss.includes('--mq-bg: var(--bg, #0c0e12);') &&
      kernKlassiekCss.includes('--mq-oppervlak-2: var(--surface, #1b1f27);') &&
      kernKlassiekCss.includes('--mq-tekst: var(--text, #f3f4f6);') &&
      witContrastKaart >= 14 &&
      witContrastCode >= 15 &&
      zwartContrastKaart >= 14 &&
      zwartContrastCode >= 15,
  );

  const eersteMax = css.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(css, eersteMax);
  const drempels = [...(eersteMax >= 0 ? css.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/api-platform-weergave.css: нуль !important, нуль старих палітр, overflow-wrap: anywhere, kopReserves = 0, канонічний каскад 960px → 640px',
    !/!\s*important/i.test(css) &&
      !/prefers-color-scheme/i.test(css) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(css) &&
      /overflow-wrap\s*:\s*anywhere/.test(css) &&
      kopReserves(cssPad, css).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const bestanden: readonly [string, string][] = [
    [tsxPad, tsxBron],
    [cssPad, css],
    [testPad, zelfBron],
  ];
  const taalOvertredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
