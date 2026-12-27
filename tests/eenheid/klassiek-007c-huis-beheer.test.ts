// KLASSIEK-007C / ONTWERP-001: перевірка консолідованих стилів контуру керування оселею (Beveiliging, Energie,
// Gebeurtenissen, Integraties, Assistent, Instellingen, UitnodigingenVoorMij) після злиття huis-beheer-maquette.css у src/huis/huis.css:
// єдина таблиця стилів для всіх 4 палітр, нуль !important, нуль старих палітр, kopReserves === 0 та мовна чистота.
import { existsSync, readFileSync } from 'node:fs';
import { kopReserves } from '../../scripts/plaatsing-controle.mjs';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('klassiek-007c-huis-beheer');

  const beveiligingTsx = readFileSync('src/huis/onderdelen/Beveiliging.tsx', 'utf8');
  const energieTsx = readFileSync('src/huis/onderdelen/Energie.tsx', 'utf8');
  const gebTsx = readFileSync('src/huis/onderdelen/Gebeurtenissen.tsx', 'utf8');
  const integTsx = readFileSync('src/huis/onderdelen/Integraties.tsx', 'utf8');
  const instTsx = readFileSync('src/huis/onderdelen/Instellingen.tsx', 'utf8');
  const huisCss = readFileSync('src/huis/huis.css', 'utf8');
  const zelfControle = readFileSync('tests/eenheid/klassiek-007c-huis-beheer.test.ts', 'utf8');

  check(
    'huis-beheer-maquette.css злито в єдиний src/huis/huis.css, а компоненти контуру керування не імпортують видалений оверлей',
    !existsSync('src/huis/huis-beheer-maquette.css') &&
      ![beveiligingTsx, energieTsx, gebTsx, integTsx, instTsx].some((t) => t.includes('huis-beheer-maquette.css')),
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
    ['src/huis/onderdelen/Beveiliging.tsx', beveiligingTsx],
    ['src/huis/onderdelen/Energie.tsx', energieTsx],
    ['src/huis/onderdelen/Gebeurtenissen.tsx', gebTsx],
    ['src/huis/onderdelen/Integraties.tsx', integTsx],
    ['src/huis/onderdelen/Instellingen.tsx', instTsx],
    ['src/huis/huis.css', huisCss],
    ['tests/eenheid/klassiek-007c-huis-beheer.test.ts', zelfControle],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
