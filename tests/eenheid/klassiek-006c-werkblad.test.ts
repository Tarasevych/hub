// KLASSIEK-006C / ONTWERP-001: перевірка консолідованих карток, блоків і бібліотеки Werkblad
// (src/werkblad/werkblad.css, src/werkblad/bibliotheek/bibliotheek.css, src/werkblad/canvas/canvas.css) з 0 поза-a11y !important.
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
  const { check, einde } = checker('klassiek-006c-werkblad');
  const wbCss = readFileSync('src/werkblad/werkblad.css', 'utf8');
  const bibCss = readFileSync('src/werkblad/bibliotheek/bibliotheek.css', 'utf8');
  const canvasCss = readFileSync('src/werkblad/canvas/canvas.css', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-006c-werkblad.test.ts', 'utf8');

  check(
    'werkblad-maquette.css та blokken/{blokken,eigenschappen,integratie}.css злито в src/werkblad/werkblad.css',
    !existsSync('src/werkblad/werkblad-maquette.css') &&
      !existsSync('src/werkblad/blokken/blokken.css') &&
      !existsSync('src/werkblad/blokken/eigenschappen.css') &&
      !existsSync('src/werkblad/blokken/integratie.css') &&
      wbCss.includes('.wb-tegel'),
  );

  for (const [naam, css] of [['src/werkblad/werkblad.css', wbCss], ['src/werkblad/bibliotheek/bibliotheek.css', bibCss]] as const) {
    const schoon = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const zonderA11y = schoon.replace(/@media\s*\([^)]*prefers-reduced-motion[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '');
    check(
      `${naam}: нуль !important, нуль старих палітр, kopReserves = 0`,
      !/!\s*important/i.test(zonderA11y) &&
        !/prefers-color-scheme/i.test(schoon) &&
        !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
        kopReserves(naam, css).length === 0,
    );
  }

  const canvasZonderA11y = canvasCss
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@media\s*\([^)]*prefers-reduced-motion[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '');
  check('src/werkblad/canvas/canvas.css: нуль поза-a11y !important', !/!\s*important/i.test(canvasZonderA11y));

  const taal = [['src/werkblad/werkblad.css', wbCss], ['src/werkblad/bibliotheek/bibliotheek.css', bibCss], ['tests/eenheid/klassiek-006c-werkblad.test.ts', zelf]]
    .filter(([, inh]) => VERBODEN_LETTERS.test(inh)).map(([p]) => p);
  check('мовна чистота файлів KLASSIEK-006C', taal.length === 0, taal.join(', '));
  return einde();
}
