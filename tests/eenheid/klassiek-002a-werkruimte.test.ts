// KLASSIEK-002A / ONTWERP-001: єдина прагматична робоча область Пошти для всіх 4 палітр (Колір, Макет, Класичний білий, Класичний чорний):
// штатний однорядковий заголовок без вітрин MaquetteHeld, табличні цифри tabular-nums, матові поверхні без градієнтів і розмиття,
// заборона довільного position: fixed, спадний порядок порогів @media (max-width) та відсутність настільних правил після першого @media (max-width).
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

const TOEGESTANE_FIXED_KERN = new Set([
  '.mail-dialog-backdrop',
  'html body .canonical-chrome:has(.mail-top-command-bar) .canonical-workspace::before',
  '.mail-label-editor-backdrop',
  '.mail-label-editor',
  '.mail-top-command-bar',
  '.google-mail-reader-backdrop',
  '.google-mail-attachment-backdrop',
  '.mail-row-action-popover',
  '.mail-snooze-popover',
  '.mail-action-undo',
  '.mail-ververs-kapsel',
  '.mail-section-menu-popover',
  '.mail-search-filter-surface',
  '.mail-advanced-search',
  '.mail-compose-float',
  '.mail-compose-floating-formatting',
  '.mail-selection-mobile-more>div',
]);

function inhoudBuitenMediaBlokken(cssInhoud: string, eersteMediaIndex: number): string {
  if (eersteMediaIndex < 0) return 'GEEN_MEDIA';
  const staart = cssInhoud.slice(eersteMediaIndex);
  let diepte = 0;
  let inMedia = false;
  let buiten = '';
  let i = 0;
  while (i < staart.length) {
    if (!inMedia) {
      const rest = staart.slice(i);
      const match = rest.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*@media\s*\(\s*max-width[^)]*\)\s*\{/);
      if (match) {
        inMedia = true;
        diepte = 1;
        i += match[0].length;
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

function controleerFixedSelectoren(cssInhoud: string, toegestaan: ReadonlySet<string>): string[] {
  const root = postcss.parse(cssInhoud);
  const ongeoorloofd: string[] = [];
  root.walkDecls('position', (decl) => {
    if (!/^fixed$/i.test(decl.value.trim())) return;
    const ruw = decl.parent && 'selector' in decl.parent ? String(decl.parent.selector) : '@';
    for (const deel of ruw.split(',').map((s) => s.replace(/\s+/g, ' ').trim())) {
      if (/palet-|data-maquette-stijl|\.mq-/i.test(deel) || !toegestaan.has(deel)) {
        ongeoorloofd.push(deel);
      }
    }
  });
  return ongeoorloofd;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('klassiek-002a-werkruimte');

  const werkruimteTsx = readFileSync('src/MailWerkruimte.tsx', 'utf8');
  const kernCss = readFileSync('src/mail/mail-kern.css', 'utf8');
  const berichtRijTsx = readFileSync('src/MailBerichtRij.tsx', 'utf8');
  const minimumRijTsx = readFileSync('src/MailMinimumBerichtRij.tsx', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-002a-werkruimte.test.ts', 'utf8');

  const geenActieveMaquetteHeld =
    !werkruimteTsx.includes('<MaquetteHeld') || werkruimteTsx.includes('toonMaquetteHeld=false');

  check(
    'MailWerkruimte підключає канонічне ядро src/mail/mail-kern.css, не монтує вітрину MaquetteHeld та зберігає штатний заголовок h1',
    werkruimteTsx.includes("import './mail/mail-kern.css';") &&
      geenActieveMaquetteHeld &&
      werkruimteTsx.includes("<h1 className='mail-workspace-heading'>{workspaceHeading}</h1>"),
  );

  check(
    'mail-kern.css прибирає backdrop-filter і градієнти (нуль linear-gradient, radial-gradient, blur) та задає font-variant-numeric: tabular-nums',
    kernCss.includes('.mail-row-hover-actions{-webkit-backdrop-filter:none;backdrop-filter:none}') &&
      !/linear-gradient|radial-gradient/i.test(kernCss) &&
      !/backdrop-filter\s*:\s*blur\s*\(/i.test(kernCss) &&
      !/prefers-color-scheme/i.test(kernCss) &&
      kernCss.includes('font-variant-numeric:tabular-nums') &&
      kernCss.includes('.mail-section-visible-count') &&
      kernCss.includes('.mail-category-pager-status') &&
      kernCss.includes('.mail-attachment-compact-size') &&
      kernCss.includes('.mail-row-date-block time') &&
      kernCss.includes('.mail-minimum-date time'),
  );

  const ongeoorloofdFixed = controleerFixedSelectoren(kernCss, TOEGESTANE_FIXED_KERN);
  check(
    'mail-kern.css забороняє position: fixed у палітрах і рядах списку (дозволено виключно штатним шарам вікна й верхній панелі)',
    ongeoorloofdFixed.length === 0,
    ongeoorloofdFixed.join(', '),
  );

  const zonderReduced = kernCss.replace(
    /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g,
    '',
  );
  const eersteMaxMedia = kernCss.search(/@media\s*\(\s*max-width/);
  const buitenMedia = inhoudBuitenMediaBlokken(kernCss, eersteMaxMedia);
  const mobielStaart = eersteMaxMedia >= 0 ? kernCss.slice(eersteMaxMedia) : '';
  const drempels = [...mobielStaart.matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const dalendeVolgorde = drempels.length >= 2 && drempels.every((w, i) => i === 0 || w <= drempels[i - 1]);

  check(
    'mail-kern.css не містить поза-a11y !important, жодного настільного правила після @media (max-width) та дотримується спадного порядку порогів (960px → 640px)',
    !zonderReduced.includes('!important') &&
      eersteMaxMedia > 0 &&
      buitenMedia === '' &&
      dalendeVolgorde &&
      kernCss.includes('@media (max-width: 960px)') &&
      kernCss.includes('@media (max-width: 640px)'),
    buitenMedia ? `buitenMedia=${buitenMedia.slice(0, 120)}` : `drempels=${drempels.join(',')}`,
  );

  const bestanden: readonly [string, string][] = [
    ['src/MailWerkruimte.tsx', werkruimteTsx],
    ['src/mail/mail-kern.css', kernCss],
    ['src/MailBerichtRij.tsx', berichtRijTsx],
    ['src/MailMinimumBerichtRij.tsx', minimumRijTsx],
    ['tests/eenheid/klassiek-002a-werkruimte.test.ts', zelfTest],
  ];
  const overtredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених символів російської абетки', overtredingen.length === 0, overtredingen.join(', '));

  return einde();
}
