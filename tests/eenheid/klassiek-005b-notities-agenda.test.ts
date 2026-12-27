// KLASSIEK-005B / ONTWERP-001: перевірка консолідованих стилів Нотаток (src/notities/notities-vnext.css)
// та Календаря (src/agenda/v3/agenda-v3.css, src/agenda/agenda.css) після злиття notities-maquette.css і agenda-maquette.css.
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
  const { check, einde } = checker('klassiek-005b-notities-agenda');
  const notCss = readFileSync('src/notities/notities-vnext.css', 'utf8');
  const agV3Css = readFileSync('src/agenda/v3/agenda-v3.css', 'utf8');
  const agCss = readFileSync('src/agenda/agenda.css', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-005b-notities-agenda.test.ts', 'utf8');

  check(
    'notities-maquette.css та agenda-maquette.css злито в канонічні src/notities/notities-vnext.css та src/agenda/v3/agenda-v3.css',
    !existsSync('src/notities/notities-maquette.css') &&
      !existsSync('src/agenda/agenda-maquette.css'),
  );

  for (const [naam, css] of [['src/notities/notities-vnext.css', notCss], ['src/agenda/v3/agenda-v3.css', agV3Css], ['src/agenda/agenda.css', agCss]] as const) {
    const schoon = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const zonderA11y = schoon.replace(/@media\s*\([^)]*prefers-reduced-motion[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '');
    const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
    const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
    const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
    const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);
    check(
      `${naam}: нуль !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px`,
      !/!\s*important/i.test(zonderA11y) &&
        !/prefers-color-scheme/i.test(schoon) &&
        !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
        kopReserves(naam, css).length === 0 &&
        buiten === '' &&
        dalend,
      `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
    );
  }

  const taal = [['src/notities/notities-vnext.css', notCss], ['src/agenda/v3/agenda-v3.css', agV3Css], ['tests/eenheid/klassiek-005b-notities-agenda.test.ts', zelf]]
    .filter(([, inh]) => VERBODEN_LETTERS.test(inh)).map(([p]) => p);
  check('мовна чистота файлів KLASSIEK-005B', taal.length === 0, taal.join(', '));
  return einde();
}
