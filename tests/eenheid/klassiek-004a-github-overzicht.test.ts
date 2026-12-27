// KLASSIEK-004A / ONTWERP-001: перевірка консолідованого огляду GitHub (GitHubWeergave, src/github-weergave.css)
// після злиття github-overzicht-maquette.css → src/github-weergave.css, розірвання зчеплення openVault із AIDienstWeergave
// та переведення другорядних дій на <IcoonActieKnop>.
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
  const { check, einde } = checker('klassiek-004a-github-overzicht');
  const ghCss = readFileSync('src/github-weergave.css', 'utf8');
  const ghTsx = readFileSync('src/GitHubWeergave.tsx', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-004a-github-overzicht.test.ts', 'utf8');

  check(
    'github-overzicht-maquette.css злито в src/github-weergave.css, GitHubWeergave використовує <SectieKop>, <MaquetteAnkerRail>, <IcoonActieKnop> і не тягне статично AIDienstWeergave',
    !existsSync('src/github/github-overzicht-maquette.css') &&
      ghTsx.includes("import './github-weergave.css';") &&
      !ghTsx.includes('./AIDienstWeergave') &&
      ghTsx.includes('<SectieKop') &&
      ghTsx.includes('<MaquetteAnkerRail') &&
      ghTsx.includes('<IcoonActieKnop'),
  );

  const schoon = ghCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
  const drempels = [...(eersteMax >= 0 ? schoon.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);

  check(
    'src/github-weergave.css: нуль !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px',
    schoon.includes('.gh-repo') &&
      !/!\s*important/i.test(schoon) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/github-weergave.css', ghCss).length === 0 &&
      buiten === '' &&
      dalend,
    `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
  );

  const taal = [['src/GitHubWeergave.tsx', ghTsx], ['src/github-weergave.css', ghCss], ['tests/eenheid/klassiek-004a-github-overzicht.test.ts', zelf]]
    .filter(([, inh]) => VERBODEN_LETTERS.test(inh)).map(([p]) => p);
  check('мовна чистота файлів KLASSIEK-004A', taal.length === 0, taal.join(', '));
  return einde();
}
