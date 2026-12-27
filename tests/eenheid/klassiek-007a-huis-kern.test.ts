// KLASSIEK-007A / ONTWERP-001: перевірка консолідованого ядра розділу «Будинок» (DomoticaWeergave, HuisPagina, Overzicht, Showroom, Planner)
// після злиття domotica-maquette.css → src/domotica.css та huis-kern-maquette.css → src/huis/huis.css:
// єдина токенна геометрія для всіх 4 палітр, <SectieKop>, <MaquetteAnkerRail>, <IcoonActieKnop> (data-hv-vernieuw),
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
  const { check, einde } = checker('klassiek-007a-huis-kern');

  const domTsx = readFileSync('src/DomoticaWeergave.tsx', 'utf8');
  const huisTsx = readFileSync('src/huis/HuisPagina.tsx', 'utf8');
  const domCss = readFileSync('src/domotica.css', 'utf8');
  const huisCss = readFileSync('src/huis/huis.css', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-007a-huis-kern.test.ts', 'utf8');

  check(
    'domotica-maquette.css та huis-kern-maquette.css злито в src/domotica.css і src/huis/huis.css зі збереженням <SectieKop>, <MaquetteAnkerRail> та <IcoonActieKnop>',
    !existsSync('src/huis/domotica-maquette.css') &&
      !existsSync('src/huis/huis-kern-maquette.css') &&
      domTsx.includes("import './domotica.css';") &&
      huisTsx.includes("import './huis.css';") &&
      huisTsx.includes('<SectieKop') &&
      huisTsx.includes('<MaquetteAnkerRail') &&
      huisTsx.includes('<IcoonActieKnop') &&
      huisTsx.includes("data-hv-vernieuw='1'"),
  );

  for (const [naam, css] of [
    ['src/domotica.css', domCss],
    ['src/huis/huis.css', huisCss],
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
    ['src/DomoticaWeergave.tsx', domTsx],
    ['src/huis/HuisPagina.tsx', huisTsx],
    ['src/domotica.css', domCss],
    ['src/huis/huis.css', huisCss],
    ['tests/eenheid/klassiek-007a-huis-kern.test.ts', zelfTest],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
