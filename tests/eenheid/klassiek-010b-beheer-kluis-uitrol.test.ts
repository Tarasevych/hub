// KLASSIEK-010B / ONTWERP-001: перевірка консолідованих таблиць стилів панелі огляду (src/overzicht/overzicht.css),
// сховища таємниць платформи (src/geheimen/geheimen.css) та системи оновлень сервера (src/uitrol/uitrol.css) для всіх 4 палітр.
import { existsSync, readFileSync } from 'node:fs';
import postcss from 'postcss';
import { kopReserves } from '../../scripts/plaatsing-controle.mjs';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const A11Y_MEDIA = /\b(print|prefers-reduced-motion|prefers-reduced-transparency|prefers-contrast|forced-colors)\b/i;

function heeftOngeoorloofdImportant(css: string): boolean {
  const root = postcss.parse(css);
  let gevonden = false;
  root.walkDecls((decl) => {
    if (!decl.important) return;
    let p: postcss.Container | postcss.Document | undefined = decl.parent;
    let ok = false;
    while (p) {
      if (p.type === 'atrule' && (p as postcss.AtRule).name.toLowerCase() === 'media' && A11Y_MEDIA.test((p as postcss.AtRule).params)) {
        ok = true;
        break;
      }
      if (p.type === 'rule' && /data-beweging\s*=\s*["']minder["']/.test((p as postcss.Rule).selector) && /^(animation|transition|scroll-behavior)/i.test(decl.prop)) {
        ok = true;
        break;
      }
      p = p.parent;
    }
    if (!ok) gevonden = true;
  });
  return gevonden;
}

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
  const { check, einde } = checker('klassiek-010b-beheer-kluis-uitrol');

  const overzichtCss = readFileSync('src/overzicht/overzicht.css', 'utf8');
  const geheimenCss = readFileSync('src/geheimen/geheimen.css', 'utf8');
  const uitrolCss = readFileSync('src/uitrol/uitrol.css', 'utf8');
  const recentV3Css = readFileSync('src/uitrol/recent-v3/uitrol-recent-v3.css', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-010b-beheer-kluis-uitrol.test.ts', 'utf8');

  check(
    'дублі overzicht-maquette.css, geheimen-maquette.css, uitrol-maquette.css та 5 листових таблиць uitrol злито в канонічні модулі',
    !existsSync('src/overzicht/overzicht-maquette.css') &&
      !existsSync('src/geheimen/geheimen-maquette.css') &&
      !existsSync('src/uitrol/uitrol-maquette.css') &&
      !existsSync('src/uitrol/agent-toevoegen.css') &&
      !existsSync('src/uitrol/bronnen.css') &&
      !existsSync('src/uitrol/geschiedenis.css') &&
      !existsSync('src/uitrol/meester.css') &&
      !existsSync('src/uitrol/uitrol-opmerkingen.css'),
  );

  for (const [naam, css] of [
    ['src/overzicht/overzicht.css', overzichtCss],
    ['src/geheimen/geheimen.css', geheimenCss],
    ['src/uitrol/uitrol.css', uitrolCss],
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

  const recentZonderCommentaar = recentV3Css.replace(/\/\*[\s\S]*?\*\//g, '');
  check(
    'uitrol-recent-v3.css очищено від усіх поза-a11y !important (156 → 0) та старих палітр зі збереженням активного вигляду',
    !heeftOngeoorloofdImportant(recentZonderCommentaar) &&
      !/\b(theme-plum|palet-violet|palet-puur|palet-grifel)\b/.test(recentZonderCommentaar),
  );

  const bestanden: readonly [string, string][] = [
    ['src/overzicht/overzicht.css', overzichtCss],
    ['src/geheimen/geheimen.css', geheimenCss],
    ['src/uitrol/uitrol.css', uitrolCss],
    ['tests/eenheid/klassiek-010b-beheer-kluis-uitrol.test.ts', zelfTest],
  ];
  const taalOvertredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених літер російської абетки', taalOvertredingen.length === 0, taalOvertredingen.join(', '));

  return einde();
}
