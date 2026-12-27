// KLASSIEK-005A / ONTWERP-001: перевірка консолідованого головного простору Hub та робочого полотна Werkblad
// після злиття hub-overzicht-maquette.css → src/hub-functioneel-blokken.css та werkblad-maquette.css → src/werkblad/werkblad.css.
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
  const { check, einde } = checker('klassiek-005a-werkblad');
  const hubCss = readFileSync('src/hub-functioneel-blokken.css', 'utf8');
  const wbCss = readFileSync('src/werkblad/werkblad.css', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-005a-werkblad.test.ts', 'utf8');

  check(
    'hub-overzicht-maquette.css та werkblad-maquette.css злито в src/hub-functioneel-blokken.css і src/werkblad/werkblad.css із прозорою смугою .wb-balk',
    !existsSync('src/hub-overzicht-maquette.css') &&
      !existsSync('src/werkblad/werkblad-maquette.css') &&
      wbCss.includes('.werkblad .wb-balk') &&
      wbCss.includes('background: transparent;'),
  );

  for (const [naam, css] of [['src/hub-functioneel-blokken.css', hubCss], ['src/werkblad/werkblad.css', wbCss]] as const) {
    const schoon = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
    const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
    const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
    const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);
    check(
      `${naam}: нуль !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px`,
      !/!\s*important/i.test(schoon) &&
        !/prefers-color-scheme/i.test(schoon) &&
        !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
        kopReserves(naam, css).length === 0 &&
        buiten === '' &&
        dalend,
      `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
    );
  }

  const taal = [['src/hub-functioneel-blokken.css', hubCss], ['src/werkblad/werkblad.css', wbCss], ['tests/eenheid/klassiek-005a-werkblad.test.ts', zelf]]
    .filter(([, inh]) => VERBODEN_LETTERS.test(inh)).map(([p]) => p);
  check('мовна чистота файлів KLASSIEK-005A', taal.length === 0, taal.join(', '));
  return einde();
}
