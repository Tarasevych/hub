// KLASSIEK-005C / ONTWERP-001: перевірка консолідованих стилів єдиного пошуку (src/zoek/zoek.css)
// та світлин з повноекранним переглядачем (src/foto/foto.css + FotoPagina.tsx з <IcoonActieKnop>)
// після злиття zoek-maquette.css та foto-maquette.css у канонічні модулі.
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
  const { check, einde } = checker('klassiek-005c-zoek-foto');

  const zoekCss = readFileSync('src/zoek/zoek.css', 'utf8');
  const fotoCss = readFileSync('src/foto/foto.css', 'utf8');
  const fotoTsx = readFileSync('src/foto/FotoPagina.tsx', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-005c-zoek-foto.test.ts', 'utf8');

  check(
    'zoek-maquette.css та foto-maquette.css злито в src/zoek/zoek.css і src/foto/foto.css, а панель дій FotoPagina використовує <IcoonActieKnop>',
    !existsSync('src/zoek/zoek-maquette.css') &&
      !existsSync('src/foto/foto-maquette.css') &&
      zoekCss.includes('.zk-kop') &&
      zoekCss.includes('.zk-kaart') &&
      fotoCss.includes('.foto-kop') &&
      fotoCss.includes('.foto-viewer') &&
      fotoTsx.includes('<IcoonActieKnop'),
  );

  for (const [naam, css] of [
    ['src/zoek/zoek.css', zoekCss],
    ['src/foto/foto.css', fotoCss],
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

  const gecontroleerdeBestanden: readonly [string, string][] = [
    ['src/zoek/zoek.css', zoekCss],
    ['src/foto/foto.css', fotoCss],
    ['src/foto/FotoPagina.tsx', fotoTsx],
    ['tests/eenheid/klassiek-005c-zoek-foto.test.ts', zelfTest],
  ];
  const taalOvertredingen = gecontroleerdeBestanden
    .filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud))
    .map(([pad]) => pad);
  check(
    'жоден файл контуру KLASSIEK-005C не містить заборонених символів російської абетки',
    taalOvertredingen.length === 0,
    taalOvertredingen.join(', '),
  );

  return einde();
}
