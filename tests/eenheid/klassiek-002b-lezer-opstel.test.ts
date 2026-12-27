// KLASSIEK-002B / ONTWERP-001: єдине оформлення читача листа, вкладень, згорнутого переглядача та діалогу написання для всіх 4 палітр:
// матові поверхні без розмиття й градієнтів, заборона довільного position: fixed, спадний порядок порогів @media (max-width)
// та повна відсутність настільних правил після першого @media (max-width).
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

const TOEGESTANE_FIXED_LEZER = new Set([
  '.google-mail-reader-more[open]>.mail-reader-overflow-panel',
  '.mail-save-backdrop',
  '.mail-snooze-popover',
  '.mail-action-undo',
  '.mail-thread-message-details-dismiss',
  '.mail-thread-message-details-popover',
  '.mail-doc-editor-backdrop',
  '.mail-concept-dok',
  '.mail-new-message-backdrop',
  '.mail-compose-menu-backdrop',
  '.mail-compose-context-menu',
  'html body .mail-new-message.groot',
  '.mail-quick-settings',
  '.mail-kop-paneel',
  '.mail-compose-color-menu',
  '.google-mail-reader-backdrop[data-reader-venster="zwevend"] .google-mail-reader',
]);

const TOEGESTANE_FIXED_BIJLAGEN = new Set(['.mail-attachment-hover-preview', '.mail-minimized-viewer']);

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
  const { check, einde } = checker('klassiek-002b-lezer-opstel');

  const lezerCss = readFileSync('src/mail/mail-lezer-opstel.css', 'utf8');
  const kernCss = readFileSync('src/mail/mail-kern.css', 'utf8');
  const bijlagenCss = readFileSync('src/mail/mail-bijlagen.css', 'utf8');
  const werkbalk = readFileSync('src/MailLezerWerkbalk.tsx', 'utf8');
  const geminimaliseerd = readFileSync('src/MailGeminimaliseerdeKijker.tsx', 'utf8');
  const dialoog = readFileSync('src/MailNieuwBerichtDialoog.tsx', 'utf8');
  const zwevend = readFileSync('src/MailOpstelZwevend.tsx', 'utf8');
  const zelfTest = readFileSync('tests/eenheid/klassiek-002b-lezer-opstel.test.ts', 'utf8');

  check(
    'канонічні модулі читача й вкладень охоплюють читач листа, бесіду, вкладення, згорнутий переглядач і діалог написання на матових поверхнях без розмиття й градієнтів',
    lezerCss.includes('.google-mail-reader') &&
      lezerCss.includes('.mail-thread-content') &&
      lezerCss.includes('.mail-thread-message') &&
      lezerCss.includes('.mail-new-message-backdrop') &&
      lezerCss.includes('.mail-new-message') &&
      lezerCss.includes('.mail-reader-primair-antwoord') &&
      lezerCss.includes('background:var(--accent);color:var(--accentText)') &&
      !/linear-gradient|radial-gradient/i.test(lezerCss) &&
      !/backdrop-filter\s*:\s*blur\s*\(/i.test(lezerCss) &&
      !/backdrop-filter\s*:\s*blur\s*\(/i.test(bijlagenCss) &&
      !/prefers-color-scheme/i.test(lezerCss) &&
      !/prefers-color-scheme/i.test(bijlagenCss) &&
      bijlagenCss.includes('.mail-minimized-viewer') &&
      kernCss.includes('.mail-compose-float'),
  );

  check(
    'табличні цифри tabular-nums охоплюють дати листів, лічильники ланцюжка, розміри вкладень і таймери відкладеного надсилання',
    lezerCss.includes('font-variant-numeric:tabular-nums') &&
      lezerCss.includes('.mail-thread-message-meta time') &&
      lezerCss.includes('.mail-reader-navigatie-plaats') &&
      lezerCss.includes('.mail-thread-count') &&
      lezerCss.includes('.mail-attachment-size-badge') &&
      lezerCss.includes('.mail-nm-bijlagen li small') &&
      lezerCss.includes('.mail-sched-count'),
  );

  const ongeoorloofdFixedLezer = controleerFixedSelectoren(lezerCss, TOEGESTANE_FIXED_LEZER);
  const ongeoorloofdFixedBijlagen = controleerFixedSelectoren(bijlagenCss, TOEGESTANE_FIXED_BIJLAGEN);
  check(
    'mail-lezer-opstel.css та mail-bijlagen.css забороняють position: fixed у палітрах і картках (дозволено виключно штатним шарам діалогів і спливних меню)',
    ongeoorloofdFixedLezer.length === 0 && ongeoorloofdFixedBijlagen.length === 0,
    [...ongeoorloofdFixedLezer, ...ongeoorloofdFixedBijlagen].join(', '),
  );

  const stripReduced = (s: string) => s.replace(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\}\s*\}/g, '');

  const lezerEersteMax = lezerCss.search(/@media\s*\(\s*max-width/);
  const lezerBuitenMedia = inhoudBuitenMediaBlokken(lezerCss, lezerEersteMax);
  const lezerDrempels = [...(lezerEersteMax >= 0 ? lezerCss.slice(lezerEersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const lezerDalend = lezerDrempels.length >= 2 && lezerDrempels.every((w, i) => i === 0 || w <= lezerDrempels[i - 1]);

  const bijlEersteMax = bijlagenCss.search(/@media\s*\(\s*max-width/);
  const bijlBuitenMedia = inhoudBuitenMediaBlokken(bijlagenCss, bijlEersteMax);
  const bijlDrempels = [...(bijlEersteMax >= 0 ? bijlagenCss.slice(bijlEersteMax) : '').matchAll(/@media\s*\(\s*max-width\s*:\s*(\d+)px\s*\)/g)].map((m) => Number(m[1]));
  const bijlDalend = bijlDrempels.length >= 2 && bijlDrempels.every((w, i) => i === 0 || w <= bijlDrempels[i - 1]);

  check(
    'mail-lezer-opstel.css та mail-bijlagen.css не містять поза-a11y !important, жодного настільного правила після @media (max-width) та тримають спадний порядок порогів (960px → 640px)',
    !stripReduced(lezerCss).includes('!important') &&
      !stripReduced(bijlagenCss).includes('!important') &&
      lezerEersteMax > 0 &&
      lezerBuitenMedia === '' &&
      lezerDalend &&
      bijlEersteMax > 0 &&
      bijlBuitenMedia === '' &&
      bijlDalend,
    `lezerBuiten=${lezerBuitenMedia.slice(0, 80)} lezerDrempels=${lezerDrempels.join(',')} bijlBuiten=${bijlBuitenMedia.slice(0, 80)} bijlDrempels=${bijlDrempels.join(',')}`,
  );

  const geminimaliseerdRegels = geminimaliseerd.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  check(
    'компоненти читача й написання підключають консолідовані модулі mail-lezer-opstel.css / mail-bijlagen.css, а MailGeminimaliseerdeKijker.tsx залишається однорядковим',
    werkbalk.includes('./mail/mail-lezer-opstel.css') &&
      geminimaliseerd.includes('./mail/mail-bijlagen.css') &&
      dialoog.includes('./mail/mail-lezer-opstel.css') &&
      geminimaliseerdRegels.length === 1,
  );

  const bestanden: readonly [string, string][] = [
    ['src/mail/mail-lezer-opstel.css', lezerCss],
    ['src/mail/mail-bijlagen.css', bijlagenCss],
    ['src/MailLezerWerkbalk.tsx', werkbalk],
    ['src/MailGeminimaliseerdeKijker.tsx', geminimaliseerd],
    ['src/MailNieuwBerichtDialoog.tsx', dialoog],
    ['src/MailOpstelZwevend.tsx', zwevend],
    ['tests/eenheid/klassiek-002b-lezer-opstel.test.ts', zelfTest],
  ];
  const overtredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених символів російської абетки', overtredingen.length === 0, overtredingen.join(', '));

  return einde();
}
