// KLASSIEK-008A / ONTWERP-001: перевірка консолідованого ядра служби MCP (McpDienstWeergave, McpReservekopieenKaart, src/mcp-domein.css)
// після злиття mcp-kern-maquette.css, mcp-uitrol-maquette.css, mcp-apps.css і mcp-reservekopieen-kaart.css → src/mcp-domein.css.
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
  const { check, einde } = checker('klassiek-008a-mcp-kern-uitrol');
  const mcpCss = readFileSync('src/mcp-domein.css', 'utf8');
  const mcpTsx = readFileSync('src/McpDienstWeergave.tsx', 'utf8');
  const resTsx = readFileSync('src/McpReservekopieenKaart.tsx', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-008a-mcp-kern-uitrol.test.ts', 'utf8');

  check(
    'mcp-kern-maquette.css, mcp-uitrol-maquette.css, mcp-apps.css та mcp-reservekopieen-kaart.css злито в src/mcp-domein.css із <SectieKop>, <MaquetteAnkerRail> та <IcoonActieKnop>',
    !existsSync('src/mcp-kern-maquette.css') &&
      !existsSync('src/mcp-uitrol-maquette.css') &&
      !existsSync('src/mcp-apps.css') &&
      !existsSync('src/mcp-reservekopieen-kaart.css') &&
      mcpTsx.includes('<SectieKop') &&
      mcpTsx.includes('<MaquetteAnkerRail') &&
      resTsx.includes('<IcoonActieKnop'),
  );

  const schoon = mcpCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const zonderA11y = schoon.replace(/@media\s*\([^)]*prefers-reduced-motion[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '');
  const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
  const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/mcp-domein.css: нуль !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px',
    schoon.includes('.mcp-estate') &&
      !/!\s*important/i.test(zonderA11y) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/mcp-domein.css', mcpCss).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const taal = [['src/McpDienstWeergave.tsx', mcpTsx], ['src/McpReservekopieenKaart.tsx', resTsx], ['src/mcp-domein.css', mcpCss], ['tests/eenheid/klassiek-008a-mcp-kern-uitrol.test.ts', zelf]]
    .filter(([, inh]) => VERBODEN_LETTERS.test(inh)).map(([p]) => p);
  check('мовна чистота файлів KLASSIEK-008A', taal.length === 0, taal.join(', '));
  return einde();
}
