// KLASSIEK-003A / ONTWERP-001: перевірка консолідованого ядра Хмари (CloudPagina, Overzicht, Bestanden)
// після злиття cloud-kern-maquette.css та cloud-vnext-mobiel.css → src/cloud-vnext/cloud-vnext.css:
// єдина токенна геометрія для всіх 4 палітр, <SectieKop>, <MaquetteAnkerRail>, <IcoonActieKnop> (data-cvn-vernieuw),
// нуль !important, нуль старих палітр, спадний каскад 960px → 640px, kopReserves === 0 та мовна чистота.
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
  const { check, einde } = checker('klassiek-003a-opslag-kern');

  const opslagCss = readFileSync('src/cloud-vnext/cloud-vnext.css', 'utf8');
  const paginaTsx = readFileSync('src/cloud-vnext/CloudPagina.tsx', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-003a-opslag-kern.test.ts', 'utf8');

  check(
    'cloud-kern-maquette.css та cloud-vnext-mobiel.css злито в src/cloud-vnext/cloud-vnext.css зі збереженням <SectieKop>, <MaquetteAnkerRail> та <IcoonActieKnop>',
    !existsSync('src/cloud-vnext/cloud-kern-maquette.css') &&
      !existsSync('src/cloud-vnext/cloud-vnext-mobiel.css') &&
      paginaTsx.includes("import './cloud-vnext.css';") &&
      paginaTsx.includes('<SectieKop') &&
      paginaTsx.includes('<MaquetteAnkerRail') &&
      paginaTsx.includes('<IcoonActieKnop') &&
      paginaTsx.includes("data-cvn-vernieuw='1'"),
  );

  const schoon = opslagCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
  const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/cloud-vnext/cloud-vnext.css містить базові класи (.cvn, .cvn-blok, .cvn-tegels), нуль !important, нуль старих палітр, kopReserves = 0 та спадний каскад 960px → 640px',
    schoon.includes('.cvn') &&
      schoon.includes('.cvn-blok') &&
      schoon.includes('.cvn-tegels') &&
      !/!\s*important/i.test(schoon) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/cloud-vnext/cloud-vnext.css', opslagCss).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const gecontroleerd: readonly [string, string][] = [
    ['src/cloud-vnext/CloudPagina.tsx', paginaTsx],
    ['src/cloud-vnext/cloud-vnext.css', opslagCss],
    ['tests/eenheid/klassiek-003a-opslag-kern.test.ts', zelfTest],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру KLASSIEK-003A не містить заборонених символів російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
