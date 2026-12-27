// KLASSIEK-008C / ONTWERP-001: перевірка консолідованих стилів розширення оглядача, пристроїв ПК, маркерів доступу,
// прав користувачів та журналу подій після злиття agenten-toegang-maquette.css, agenten-tabbladen-2.css, host-schakelaar.css,
// periode-kiezer.css та datum-kiezer.css у src/agenten/agenten.css, src/agenten/agenten-pagina.css та src/extensie/BrowserEnAgenten.css:
// піктограмна кнопка <IcoonActieKnop> у Journaal.tsx, нуль !important, нуль старих палітр, каскад 960px → 640px і мовна чистота.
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
  const { check, einde } = checker('klassiek-008c-agenten-toegang');

  const journaalTsx = readFileSync('src/agenten/Journaal.tsx', 'utf8');
  const agentenCss = readFileSync('src/agenten/agenten.css', 'utf8');
  const browserCss = readFileSync('src/extensie/BrowserEnAgenten.css', 'utf8');
  const toegangCss = readFileSync('src/agenten/toegang/toegang.css', 'utf8');
  const zelfControle = readFileSync('tests/eenheid/klassiek-008c-agenten-toegang.test.ts', 'utf8');

  check(
    'agenten-toegang-maquette.css, agenten-tabbladen-2.css, host-schakelaar.css, periode-kiezer.css і datum-kiezer.css злито в канонічні модулі, а Journaal.tsx використовує <IcoonActieKnop>',
    !existsSync('src/agenten/agenten-toegang-maquette.css') &&
      !existsSync('src/agenten/agenten-tabbladen-2.css') &&
      !existsSync('src/extensie/host-schakelaar.css') &&
      !existsSync('src/extensie/periode-kiezer.css') &&
      !existsSync('src/extensie/datum-kiezer.css') &&
      journaalTsx.includes('<IcoonActieKnop') &&
      journaalTsx.includes("data-actie='journaal-filter-wis'"),
  );

  for (const [naam, css] of [
    ['src/agenten/agenten.css', agentenCss],
    ['src/extensie/BrowserEnAgenten.css', browserCss],
    ['src/agenten/toegang/toegang.css', toegangCss],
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
    ['src/agenten/Journaal.tsx', journaalTsx],
    ['src/agenten/agenten.css', agentenCss],
    ['src/extensie/BrowserEnAgenten.css', browserCss],
    ['src/agenten/toegang/toegang.css', toegangCss],
    ['tests/eenheid/klassiek-008c-agenten-toegang.test.ts', zelfControle],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
