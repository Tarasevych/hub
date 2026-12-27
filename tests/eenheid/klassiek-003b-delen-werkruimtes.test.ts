// KLASSIEK-003B / ONTWERP-001: перевірка консолідованих стилів спільного доступу та просторів Хмари
// (GedeeldWeergave, Gedeeld, Werkruimtes, DeelVenster) після злиття cloud-delen-maquette.css → src/cloud-vnext/cloud-vnext-delen.css:
// єдина токенна геометрія для всіх 4 палітр, <SectieKop> у GedeeldWeergave, нуль !important, нуль старих палітр,
// спадний каскад 960px → 640px, kopReserves === 0 та мовна чистота.
import { existsSync, readFileSync } from 'node:fs';
import { kopReserves } from '../../scripts/plaatsing-controle.mjs';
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
      const treffer = rest.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*@media\s*\(\s*(?:max-width|prefers-reduced-motion|pointer\s*:\s*coarse)[^)]*\)\s*\{/);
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
  const { check, einde } = checker('klassiek-003b-delen-werkruimtes');

  const delenCss = readFileSync('src/cloud-vnext/cloud-vnext-delen.css', 'utf8');
  const gedeeldTsx = readFileSync('src/cloud-vnext/GedeeldWeergave.tsx', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-003b-delen-werkruimtes.test.ts', 'utf8');

  check(
    'cloud-delen-maquette.css злито в src/cloud-vnext/cloud-vnext-delen.css, а GedeeldWeergave використовує канонічну шапку <SectieKop',
    !existsSync('src/cloud-vnext/cloud-delen-maquette.css') &&
      gedeeldTsx.includes("import './cloud-vnext-delen.css';") &&
      gedeeldTsx.includes('<SectieKop'),
  );

  const schoon = delenCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
  const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/cloud-vnext/cloud-vnext-delen.css: нуль !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px',
    !/!\s*important/i.test(schoon) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/cloud-vnext/cloud-vnext-delen.css', delenCss).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const gecontroleerd: readonly [string, string][] = [
    ['src/cloud-vnext/GedeeldWeergave.tsx', gedeeldTsx],
    ['src/cloud-vnext/cloud-vnext-delen.css', delenCss],
    ['tests/eenheid/klassiek-003b-delen-werkruimtes.test.ts', zelfTest],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру KLASSIEK-003B не містить заборонених символів російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
