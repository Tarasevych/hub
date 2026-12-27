// KLASSIEK-009C / ONTWERP-001: перевірка єдиної захищеної технічної брами TechPoort і наскрізного технічного контуру
// #tech-laag / .tech-band / ruimtes.css у всіх 4 палітрах на базі спільних змінних теми без дублювання tech-maquette.css.
import { existsSync, readFileSync } from 'node:fs';
import postcss from 'postcss';
import { kopReserves } from '../../scripts/plaatsing-controle.mjs';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const A11Y_MEDIA = /\b(print|prefers-reduced-motion|prefers-reduced-transparency|prefers-contrast|forced-colors)\b/i;

function heeftOngeoorloofdImportant(css: string): boolean {
  const root = postcss.parse(css);
  let gevonden = false;
  root.walkDecls((decl) => {
    if (!decl.important) return;
    let p: postcss.Container | postcss.Document | undefined = decl.parent;
    let ok = false;
    while (p) {
      if (p.type === 'atrule' && (p as postcss.AtRule).name.toLowerCase() === 'media' && A11Y_MEDIA.test((p as postcss.AtRule).params)) {
        ok = true;
        break;
      }
      if (p.type === 'rule' && /data-beweging\s*=\s*["']minder["']/.test((p as postcss.Rule).selector) && /^(animation|transition|scroll-behavior)/i.test(decl.prop)) {
        ok = true;
        break;
      }
      p = p.parent;
    }
    if (!ok) gevonden = true;
  });
  return gevonden;
}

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
  const { check, einde } = checker('klassiek-009c-technische-laag');

  const poortTsx = readFileSync('src/tech/TechPoort.tsx', 'utf8');
  const techLaagTsx = readFileSync('src/tech/TechLaag.tsx', 'utf8');
  const techCss = readFileSync('src/tech/tech.css', 'utf8');
  const strookCss = readFileSync('src/tech/strook.css', 'utf8');
  const ruimtesCss = readFileSync('src/tech/ruimtes/ruimtes.css', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-009c-technische-laag.test.ts', 'utf8');

  check(
    'TechPoort і TechLaag підключають канонічні tech.css, strook.css та ruimtes.css без плакатних MaquetteKunst чи дубльованих таблиць',
    !existsSync('src/tech/tech-maquette.css') &&
      !existsSync('src/tech/ruimtes/ai-toegang.css') &&
      !existsSync('src/tech/ruimtes/zijbalk-ruimte.css') &&
      !poortTsx.includes('MaquetteKunst') &&
      !poortTsx.includes('mq-tech-poort-vol') &&
      techLaagTsx.includes('./tech.css') &&
      techLaagTsx.includes('./strook.css'),
  );

  check(
    'технічна смуга strook.css зберігає компактну висоту --tech-strook-h: 6px / --tech-band-vol: 38px і токенне тло --tech-band-bg',
    /--tech-strook-h:\s*6px/.test(strookCss) &&
      /--tech-band-vol:\s*38px/.test(strookCss) &&
      /background-color:\s*var\(--tech-band-bg\)/.test(strookCss) &&
      kopReserves('src/tech/tech.css', techCss).length === 0 &&
      kopReserves('src/tech/strook.css', strookCss).length === 0,
  );

  for (const [naam, css] of [
    ['src/tech/tech.css', techCss],
    ['src/tech/strook.css', strookCss],
    ['src/tech/ruimtes/ruimtes.css', ruimtesCss],
  ] as const) {
    const zc = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const eersteMax = zc.search(/@media\s*\(\s*max-width/);
    const buiten = inhoudBuitenMediaBlokken(zc, eersteMax);
    const drempels = [...(eersteMax >= 0 ? zc.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
    const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);
    check(
      `${naam}: нуль поза-a11y !important, нуль старих палітр, спадний каскад 960px → 640px без настільних правил після @media (max-width)`,
      !heeftOngeoorloofdImportant(zc) &&
        !/prefers-color-scheme/i.test(zc) &&
        !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(zc) &&
        buiten === '' &&
        dalend,
      `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
    );
  }

  const bestanden: readonly [string, string][] = [
    ['src/tech/TechPoort.tsx', poortTsx],
    ['src/tech/TechLaag.tsx', techLaagTsx],
    ['src/tech/tech.css', techCss],
    ['src/tech/strook.css', strookCss],
    ['src/tech/ruimtes/ruimtes.css', ruimtesCss],
    ['tests/eenheid/klassiek-009c-technische-laag.test.ts', zelfTest],
  ];
  const taalFouten = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalFouten.length === 0, taalFouten.join(', '));

  return einde();
}
