// KLASSIEK-008B / ONTWERP-001: перевірка консолідованих стилів ядра осередку агентів (src/agenten/agenten-pagina.css,
// src/agenten/agenten.css) та з'єднувачів другого покоління (src/connector-v2/connector-v2.css) після злиття
// agenten-kern-maquette.css, agenten-inspectie-maquette.css, vaardigheden-maquette.css, beheer.css і супутніх файлів:
// єдина токенна геометрія для всіх 4 палітр, збереження кнопки екстреної зупинки .ai-stop і <IcoonActieKnop>,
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
  const { check, einde } = checker('klassiek-008b-agenten-kern-inspectie');

  const paginaTsx = readFileSync('src/agenten/AgentenPagina.tsx', 'utf8');
  const connectorsTsx = readFileSync('src/connector-v2/ConnectorsTab.tsx', 'utf8');
  const paginaCss = readFileSync('src/agenten/agenten-pagina.css', 'utf8');
  const agentenCss = readFileSync('src/agenten/agenten.css', 'utf8');
  const v2Css = readFileSync('src/connector-v2/connector-v2.css', 'utf8');
  const zelfControle = readFileSync('tests/eenheid/klassiek-008b-agenten-kern-inspectie.test.ts', 'utf8');

  check(
    'дублі agenten-kern-maquette.css, agenten-inspectie-maquette.css, vaardigheden-maquette.css та beheer.css злито в канонічні таблиці зі збереженням AiStopKnop і <IcoonActieKnop>',
    !existsSync('src/agenten/agenten-kern-maquette.css') &&
      !existsSync('src/agenten/agenten-inspectie-maquette.css') &&
      !existsSync('src/agenten/vaardigheden-maquette.css') &&
      !existsSync('src/connector-v2/beheer.css') &&
      paginaTsx.includes('<AiStopKnop') &&
      connectorsTsx.includes('<IcoonActieKnop') &&
      connectorsTsx.includes("import './connector-v2.css';"),
  );

  for (const [naam, css] of [
    ['src/agenten/agenten-pagina.css', paginaCss],
    ['src/agenten/agenten.css', agentenCss],
    ['src/connector-v2/connector-v2.css', v2Css],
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
    ['src/agenten/AgentenPagina.tsx', paginaTsx],
    ['src/connector-v2/ConnectorsTab.tsx', connectorsTsx],
    ['src/agenten/agenten-pagina.css', paginaCss],
    ['src/agenten/agenten.css', agentenCss],
    ['src/connector-v2/connector-v2.css', v2Css],
    ['tests/eenheid/klassiek-008b-agenten-kern-inspectie.test.ts', zelfControle],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
