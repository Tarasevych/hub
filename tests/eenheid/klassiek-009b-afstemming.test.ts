// KLASSIEK-009B / ONTWERP-001: перевірка консолідованого центру звірки продукту Afstemming vNext (api.tarasevych.com/afstemming)
// після злиття afstemming-maquette.css, afstemming-klassiek.css та afstemming-mobiel.css у єдиний src/afstemming-vnext/afstemming.css:
// єдина таблиця стилів для всіх 4 палітр, <SectieKop>, <MaquetteAnkerRail>, <IcoonActieKnop>, нуль !important,
// нуль старих палітр, спадний каскад 960px → 640px, kopReserves === 0 та мовна чистота.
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
      const treffer = rest.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*@media\s*\(\s*(?:max-width|pointer\s*:\s*coarse)[^)]*\)\s*\{/);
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
  const { check, einde } = checker('klassiek-009b-afstemming');

  const wisselPad = 'src/AfstemmingWissel.tsx';
  const paginaPad = 'src/afstemming-vnext/AfstemmingPagina.tsx';
  const cssPad = 'src/afstemming-vnext/afstemming.css';
  const controlePad = 'tests/eenheid/klassiek-009b-afstemming.test.ts';

  const wisselTsx = readFileSync(wisselPad, 'utf8').replace(/\r\n/g, '\n');
  const paginaTsx = readFileSync(paginaPad, 'utf8').replace(/\r\n/g, '\n');
  const css = readFileSync(cssPad, 'utf8');
  const zelfControle = readFileSync(controlePad, 'utf8');

  check(
    'afstemming-maquette.css, afstemming-klassiek.css та afstemming-mobiel.css злито в єдиний src/afstemming-vnext/afstemming.css для обох точок входу',
    !existsSync('src/afstemming-vnext/afstemming-maquette.css') &&
      !existsSync('src/afstemming-vnext/afstemming-klassiek.css') &&
      !existsSync('src/afstemming-vnext/afstemming-mobiel.css') &&
      wisselTsx.includes("import './afstemming-vnext/afstemming.css';") &&
      paginaTsx.includes("import './afstemming.css';") &&
      wisselTsx.includes('<SectieKop') &&
      wisselTsx.includes('<MaquetteAnkerRail') &&
      paginaTsx.includes('<IcoonActieKnop') &&
      paginaTsx.includes('data-afv-zoek') &&
      paginaTsx.includes('data-afv-toevoegen'),
  );

  const cssSchoon = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const eersteMax = cssSchoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(cssSchoon, eersteMax);
  const drempels = [...(eersteMax >= 0 ? cssSchoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/afstemming-vnext/afstemming.css: нуль !important, нуль старих палітр, kopReserves = 0, канонічний спадний каскад 960px → 640px',
    !/!\s*important/i.test(css) &&
      !/prefers-color-scheme/i.test(css) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(css) &&
      kopReserves(cssPad, css).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const gecontroleerdeBestanden: readonly [string, string][] = [
    [wisselPad, wisselTsx],
    [paginaPad, paginaTsx],
    [cssPad, css],
    [controlePad, zelfControle],
  ];
  const taalOvertredingen = gecontroleerdeBestanden
    .filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud))
    .map(([pad]) => pad);
  const controleBestandsnaam = controlePad.split('/').pop() ?? '';
  check(
    'жоден файл контуру не містить заборонених літер російської абетки, а назва файла випробування відповідає нідерландському іменуванню',
    taalOvertredingen.length === 0 && !/\b(reconciliation|alignment|view|studio|classic)\b/i.test(controleBestandsnaam),
    taalOvertredingen.join(', '),
  );

  return einde();
}
