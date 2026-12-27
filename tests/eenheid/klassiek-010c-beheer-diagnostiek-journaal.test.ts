// KLASSIEK-010C / ONTWERP-001: перевірка консолідованого каталогу інтеграцій (src/integraties/integraties.css),
// діагностики служб і постквантового контуру (src/diagnostiek/diagnostiek.css) та журналу аудиту (src/audit/audit.css).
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
      const treffer = rest.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*@media\s*\(\s*max-width[^)]*\)\s*\{/);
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
  const { check, einde } = checker('klassiek-010c-beheer-diagnostiek-journaal');

  const integratiesCss = readFileSync('src/integraties/integraties.css', 'utf8');
  const diagnostiekCss = readFileSync('src/diagnostiek/diagnostiek.css', 'utf8');
  const diagnostiekTsx = readFileSync('src/diagnostiek/Diagnostiek.tsx', 'utf8');
  const auditCss = readFileSync('src/audit/audit.css', 'utf8');
  const techBundels = readFileSync('shared/tech-bundels.ts', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-010c-beheer-diagnostiek-journaal.test.ts', 'utf8');

  check(
    'дублі integraties-maquette.css, diagnostiek-maquette.css, postkwantum.css та audit-maquette.css злито в канонічні модулі, а integraties.css збережено в TECH_OPENBAAR',
    !existsSync('src/integraties/integraties-maquette.css') &&
      !existsSync('src/diagnostiek/diagnostiek-maquette.css') &&
      !existsSync('src/diagnostiek/postkwantum.css') &&
      !existsSync('src/audit/audit-maquette.css') &&
      techBundels.includes("'src/integraties/integraties.css'") &&
      diagnostiekTsx.includes('IcoonActieKnop'),
  );

  for (const [naam, css] of [
    ['src/integraties/integraties.css', integratiesCss],
    ['src/diagnostiek/diagnostiek.css', diagnostiekCss],
    ['src/audit/audit.css', auditCss],
  ] as const) {
    const zonderReduced = css.replace(/@media\s*\([^)]*prefers-reduced-motion[^)]*\)\s*\{[\s\S]*?\}\s*\}/gi, '');
    const eersteMax = css.search(/@media\s*\(\s*max-width/);
    const buiten = inhoudBuitenMediaBlokken(css, eersteMax);
    const drempels = [...(eersteMax >= 0 ? css.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
    const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);
    check(
      `${naam}: нуль поза-a11y !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px`,
      !zonderReduced.includes('!important') &&
        !/prefers-color-scheme/i.test(css) &&
        !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(css) &&
        kopReserves(naam, css).length === 0 &&
        buiten === '' &&
        dalend,
      `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
    );
  }

  const bestanden: readonly [string, string][] = [
    ['src/integraties/integraties.css', integratiesCss],
    ['src/diagnostiek/diagnostiek.css', diagnostiekCss],
    ['src/diagnostiek/Diagnostiek.tsx', diagnostiekTsx],
    ['src/audit/audit.css', auditCss],
    ['tests/eenheid/klassiek-010c-beheer-diagnostiek-journaal.test.ts', zelfTest],
  ];
  const taalOvertredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
