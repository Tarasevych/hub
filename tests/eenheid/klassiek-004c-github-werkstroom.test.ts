// KLASSIEK-004C / ONTWERP-001: перевірка консолідованих стилів робочих потоків, PR, задач і випусків GitHub
// (ZakenEnSamenvoegingenPaneel, ActiesEnUitgavenPaneel, SpiegelEnBrugPaneel, GithubAiEnBruggenPaneel)
// після злиття github-werkstroom-maquette.css → src/github-weergave.css.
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
  const { check, einde } = checker('klassiek-004c-github-werkstroom');
  const ghCss = readFileSync('src/github-weergave.css', 'utf8');
  const zakenTsx = readFileSync('src/github/ZakenEnSamenvoegingenPaneel.tsx', 'utf8');
  const actiesTsx = readFileSync('src/github/ActiesEnUitgavenPaneel.tsx', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-004c-github-werkstroom.test.ts', 'utf8');

  check(
    'github-werkstroom-maquette.css злито в єдиний src/github-weergave.css без залишкових імпортів у панелях робочих потоків',
    !existsSync('src/github/github-werkstroom-maquette.css') &&
      !zakenTsx.includes('github-werkstroom-maquette.css') &&
      !actiesTsx.includes('github-werkstroom-maquette.css'),
  );

  const schoon = ghCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const eersteMax = schoon.search(/@media\s*\(\s*max-width/);
  const buiten = inhoudBuitenMediaBlokken(schoon, eersteMax);
  check(
    'src/github-weergave.css: нуль !important, нуль старих палітр, kopReserves = 0, каскад без настільних правил після @media',
    !/!\s*important/i.test(schoon) &&
      !/prefers-color-scheme/i.test(schoon) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(schoon) &&
      kopReserves('src/github-weergave.css', ghCss).length === 0 &&
      buiten === '',
  );

  const taal = [['src/github/ZakenEnSamenvoegingenPaneel.tsx', zakenTsx], ['src/github/ActiesEnUitgavenPaneel.tsx', actiesTsx], ['tests/eenheid/klassiek-004c-github-werkstroom.test.ts', zelf]]
    .filter(([, inh]) => VERBODEN_LETTERS.test(inh)).map(([p]) => p);
  check('мовна чистота файлів KLASSIEK-004C', taal.length === 0, taal.join(', '));
  return einde();
}
