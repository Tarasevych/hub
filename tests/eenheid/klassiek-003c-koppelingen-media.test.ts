// KLASSIEK-003C / ONTWERP-001: перевірка консолідованих стилів інтеграцій Хмари, Google Suite Media та універсального вікна файла
// після злиття cloud-integraties-maquette.css → src/cloud-vnext/cloud-vnext-integraties.css,
// cloud-klassiek-maquette.css → src/google-suite-media.css та universeel-bestand-maquette.css → src/bestand/universeel-bestand.css.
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
  const { check, einde } = checker('klassiek-003c-koppelingen-media');

  const intCss = readFileSync('src/cloud-vnext/cloud-vnext-integraties.css', 'utf8');
  const gsmCss = readFileSync('src/google-suite-media.css', 'utf8');
  const ubCss = readFileSync('src/bestand/universeel-bestand.css', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-003c-koppelingen-media.test.ts', 'utf8');

  check(
    'усі 3 накладні макетні таблиці (cloud-integraties-maquette.css, cloud-klassiek-maquette.css, universeel-bestand-maquette.css) злито в канонічні модулі',
    !existsSync('src/cloud-vnext/cloud-integraties-maquette.css') &&
      !existsSync('src/cloud-klassiek-maquette.css') &&
      !existsSync('src/bestand/universeel-bestand-maquette.css'),
  );

  for (const [naam, css] of [
    ['src/cloud-vnext/cloud-vnext-integraties.css', intCss],
    ['src/google-suite-media.css', gsmCss],
    ['src/bestand/universeel-bestand.css', ubCss],
  ] as const) {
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

  const gecontroleerd: readonly [string, string][] = [
    ['src/cloud-vnext/cloud-vnext-integraties.css', intCss],
    ['src/google-suite-media.css', gsmCss],
    ['src/bestand/universeel-bestand.css', ubCss],
    ['tests/eenheid/klassiek-003c-koppelingen-media.test.ts', zelfTest],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру KLASSIEK-003C не містить заборонених символів російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
