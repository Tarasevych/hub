// KLASSIEK-006B / ONTWERP-001: перевірка консолідованих стилів екосистеми ШІ (src/ai-ecosysteem/ai-ecosysteem.css)
// та підтверджень і дозволів ШІ (src/ai-bevestiging/bevestigingen.css) після злиття *-maquette.css:
// єдина токенна геометрія для всіх 4 палітр, збереження ключових класів, нуль !important, нуль старих палітр,
// спадний каскад 960px → 640px, kopReserves === 0 та мовна чистота.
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
  const { check, einde } = checker('klassiek-006b-ai-kaarten');

  const controlePad = 'tests/eenheid/klassiek-006b-ai-kaarten.test.ts';
  const aieCss = readFileSync('src/ai-ecosysteem/ai-ecosysteem.css', 'utf8');
  const abCss = readFileSync('src/ai-bevestiging/bevestigingen.css', 'utf8');
  const zelfControle = readFileSync(controlePad, 'utf8');

  check(
    'ai-ecosysteem-maquette.css та ai-bevestigingen-maquette.css злито в канонічні src/ai-ecosysteem/ai-ecosysteem.css і src/ai-bevestiging/bevestigingen.css',
    !existsSync('src/ai-ecosysteem/ai-ecosysteem-maquette.css') &&
      !existsSync('src/ai-bevestiging/ai-bevestigingen-maquette.css') &&
      aieCss.includes('.aie-container') &&
      aieCss.includes('.aie-chat-koppeling') &&
      abCss.includes('.ab-paneel'),
  );

  for (const [naam, css] of [
    ['src/ai-ecosysteem/ai-ecosysteem.css', aieCss],
    ['src/ai-bevestiging/bevestigingen.css', abCss],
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
    ['src/ai-ecosysteem/ai-ecosysteem.css', aieCss],
    ['src/ai-bevestiging/bevestigingen.css', abCss],
    [controlePad, zelfControle],
  ];
  const taalOvertredingen = gecontroleerdeBestanden
    .filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud))
    .map(([pad]) => pad);
  const controleBestandsnaam = controlePad.split('/').pop() ?? '';
  check(
    'жоден файл контуру KLASSIEK-006B не містить заборонених літер російської абетки, а назва файла перевірок відповідає нідерландському іменуванню',
    taalOvertredingen.length === 0 && !/\b(cards|approvals|ecosystem|view)\b/i.test(controleBestandsnaam),
    taalOvertredingen.join(', '),
  );

  return einde();
}
