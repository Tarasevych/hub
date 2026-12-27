// KLASSIEK-010A / ONTWERP-001: перевірка консолідованої кореневої оболонки BeheerConsoleWeergave (src/beheer-console.css)
// та панелі політики доступу штучного інтелекту BeheerAiBeleidWeergave (src/ai-beleid.css) для всіх 4 палітр:
// відсутність вітрин MaquetteHeld, піктограмні другорядні дії <IcoonActieKnop>, нуль поза-a11y !important,
// нуль старих палітр, спадний каскад 960px → 640px, kopReserves === 0 та мовна чистота.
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
  const { check, einde } = checker('klassiek-010a-beheer-kern');

  const consoleTsx = readFileSync('src/BeheerConsoleWeergave.tsx', 'utf8');
  const aiBeleidTsx = readFileSync('src/BeheerAiBeleidWeergave.tsx', 'utf8');
  const termenTsx = readFileSync('src/beheer-termen.tsx', 'utf8');
  const consoleCss = readFileSync('src/beheer-console.css', 'utf8');
  const aiBeleidCss = readFileSync('src/ai-beleid.css', 'utf8');
  const zelfBron = readFileSync('tests/eenheid/klassiek-010a-beheer-kern.test.ts', 'utf8');

  check(
    'дублі beheer-kern-maquette.css, beheer-laden.css і beheer-ai-beleid.css злито в канонічні beheer-console.css та ai-beleid.css',
    !existsSync('src/beheer-kern-maquette.css') &&
      !existsSync('src/beheer-laden.css') &&
      !existsSync('src/beheer-ai-beleid.css') &&
      consoleTsx.includes('./beheer-console.css') &&
      aiBeleidTsx.includes('./ai-beleid.css') &&
      !consoleTsx.includes('MaquetteHeld') &&
      !/modus\s*=\s*['"]volledig['"]/.test(consoleTsx),
  );

  check(
    'другорядні дії консолі («Оновити», «Скинути фільтри») використовують <IcoonActieKnop>, а всі первинні дії та локальні пояснення <Term> збережені',
    consoleTsx.includes('IcoonActieKnop') &&
      !consoleTsx.includes("className='admin-codes-toggle'") &&
      termenTsx.includes("className='admin-term-info'") &&
      termenTsx.includes("className='admin-term-popover'") &&
      consoleTsx.includes("tr(lang,'Оновити','Vernieuwen')") &&
      consoleTsx.includes("tr(lang,'Зберегти політику','Beleid opslaan')") &&
      consoleTsx.includes("tr(lang,'Зберегти політику єдиного входу','Beleid voor eenmalige aanmelding opslaan')") &&
      consoleTsx.includes("tr(lang,'Застосувати роль','Rol toepassen')") &&
      aiBeleidTsx.includes("className='aib-hoofd'"),
  );

  for (const [naam, css] of [
    ['src/beheer-console.css', consoleCss],
    ['src/ai-beleid.css', aiBeleidCss],
  ] as const) {
    const eersteMax = css.search(/@media\s*\(\s*max-width/);
    const buiten = inhoudBuitenMediaBlokken(css, eersteMax);
    const drempels = [...(eersteMax >= 0 ? css.slice(eersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
    const dalend = drempels.every((w, i) => i === 0 || w <= drempels[i - 1]) && drempels.every((w) => w === 960 || w === 640);
    check(
      `${naam}: нуль !important, нуль старих палітр, kopReserves = 0, спадний каскад 960px → 640px`,
      !/!\s*important/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media\s*\([^)]*prefers-reduced-motion[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '')) &&
        !/prefers-color-scheme/i.test(css) &&
        !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(css) &&
        kopReserves(naam, css).length === 0 &&
        buiten === '' &&
        dalend,
      `buiten=${buiten.slice(0, 80)} drempels=${drempels.join(',')}`,
    );
  }

  const bestanden: readonly [string, string][] = [
    ['src/BeheerConsoleWeergave.tsx', consoleTsx],
    ['src/BeheerAiBeleidWeergave.tsx', aiBeleidTsx],
    ['src/beheer-console.css', consoleCss],
    ['src/ai-beleid.css', aiBeleidCss],
    ['tests/eenheid/klassiek-010a-beheer-kern.test.ts', zelfBron],
  ];
  const taalOvertredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
