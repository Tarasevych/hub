// KLASSIEK-006A / ONTWERP-001: перевірка консолідованої робочої області ШІ та вікна бесіди (AIDienstWeergave, AiWerkruimte, AiWerkruimteChat)
// після злиття chat-paneel.css та ai-werkruimte-maquette.css → src/ai-werkruimte.css:
// єдина токенна геометрія для всіх 4 палітр, <SectieKop>, <MaquetteAnkerRail>, <IcoonActieKnop> (data-aiw-herlaad),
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
  const { check, einde } = checker('klassiek-006a-ai-gesprek');

  const viewTsx = readFileSync('src/AIDienstWeergave.tsx', 'utf8');
  const werkTsx = readFileSync('src/AiWerkruimte.tsx', 'utf8');
  const chatTsx = readFileSync('src/AiWerkruimteChat.tsx', 'utf8');
  const aiCss = readFileSync('src/ai-werkruimte.css', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-006a-ai-gesprek.test.ts', 'utf8');

  check(
    'chat-paneel.css та ai-werkruimte-maquette.css злито в src/ai-werkruimte.css зі збереженням <SectieKop>, <MaquetteAnkerRail> та <IcoonActieKnop>',
    !existsSync('src/chat-paneel.css') &&
      !existsSync('src/ai-werkruimte-maquette.css') &&
      viewTsx.includes('<SectieKop') &&
      viewTsx.includes('<MaquetteAnkerRail') &&
      werkTsx.includes("import './ai-werkruimte.css';") &&
      werkTsx.includes('<IcoonActieKnop') &&
      werkTsx.includes("data-aiw-herlaad='1'") &&
      chatTsx.includes("import './ai-werkruimte.css';"),
  );

  const schoon = aiCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
  const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/ai-werkruimte.css містить базові класи робочої області й чату (.aiw, .aiw-kaart, .chat-panel), нуль !important, нуль старих палітр, kopReserves = 0 та спадний каскад 960px → 640px',
    schoon.includes('.aiw') &&
      schoon.includes('.aiw-kaart') &&
      schoon.includes('.chat-panel') &&
      !/!\s*important/i.test(schoon) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/ai-werkruimte.css', aiCss).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const gecontroleerd: readonly [string, string][] = [
    ['src/AIDienstWeergave.tsx', viewTsx],
    ['src/AiWerkruimte.tsx', werkTsx],
    ['src/AiWerkruimteChat.tsx', chatTsx],
    ['src/ai-werkruimte.css', aiCss],
    ['tests/eenheid/klassiek-006a-ai-gesprek.test.ts', zelfTest],
  ];
  const taalOvertredingen = gecontroleerd.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру KLASSIEK-006A не містить заборонених символів російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
