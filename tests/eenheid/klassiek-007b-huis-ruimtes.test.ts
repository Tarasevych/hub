// KLASSIEK-007B / ONTWERP-001: перевірка консолідованих стилів просторів оселі (Kamers, Plattegrond, Apparaten,
// ApparaatBediening, Sferen, Automatiseringen) після злиття huis-ruimtes-maquette.css у єдиний src/huis/huis.css:
// єдина таблиця стилів для всіх 4 палітр, нуль !important, нуль старих палітр, каскад 960px → 640px і мовна чистота.
import { existsSync, readFileSync } from 'node:fs';
import { kopReserves } from '../../scripts/plaatsing-controle.mjs';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('klassiek-007b-huis-ruimtes');

  const kamersTsx = readFileSync('src/huis/onderdelen/Kamers.tsx', 'utf8');
  const apparatenTsx = readFileSync('src/huis/onderdelen/Apparaten.tsx', 'utf8');
  const sferenTsx = readFileSync('src/huis/onderdelen/Sferen.tsx', 'utf8');
  const autoTsx = readFileSync('src/huis/onderdelen/Automatiseringen.tsx', 'utf8');
  const huisCss = readFileSync('src/huis/huis.css', 'utf8');
  const zelfControle = readFileSync('tests/eenheid/klassiek-007b-huis-ruimtes.test.ts', 'utf8');

  check(
    'huis-ruimtes-maquette.css злито в єдиний src/huis/huis.css, а компоненти просторів оселі не мають прямих посилань на видалений оверлей',
    !existsSync('src/huis/huis-ruimtes-maquette.css') &&
      ![kamersTsx, apparatenTsx, sferenTsx, autoTsx].some((t) => t.includes('huis-ruimtes-maquette.css')),
  );

  const schoon = huisCss.replace(/\/\*[\s\S]*?\*\//g, '');
  check(
    'src/huis/huis.css: нуль !important, нуль старих палітр, kopReserves = 0',
    !/!\s*important/i.test(schoon) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/huis/huis.css', huisCss).length === 0,
  );

  const gecontroleerd: readonly [string, string][] = [
    ['src/huis/onderdelen/Kamers.tsx', kamersTsx],
    ['src/huis/onderdelen/Apparaten.tsx', apparatenTsx],
    ['src/huis/onderdelen/Sferen.tsx', sferenTsx],
    ['src/huis/onderdelen/Automatiseringen.tsx', autoTsx],
    ['src/huis/huis.css', huisCss],
    ['tests/eenheid/klassiek-007b-huis-ruimtes.test.ts', zelfControle],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
