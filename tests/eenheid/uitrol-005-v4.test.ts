// UITROL-005 (В4): усунення прямих CSS-колізій (.ut-problemen, .ut-chip/.ut-chips, дублікати .ut-gh-*, afgebroken>svg, .ut-toegang-staat, .spin/.ut-draai).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-v4');

  const v2Css = readFileSync(resolve('src/uitrol/weergave-v2.css'), 'utf8');
  const uitrolCss = readFileSync(resolve('src/uitrol/uitrol.css'), 'utf8');
  const uploadCss = readFileSync(resolve('src/uitrol/upload.css'), 'utf8');
  const maqCss = readFileSync(resolve('src/uitrol/uitrol-maquette.css'), 'utf8');
  const diagCss = readFileSync(resolve('src/uitrol/diagnose.css'), 'utf8');

  check('weergave-v2.css + uitrol.css + diagnose.css: .ut-problemen розмежовано (div.ut-problemen[data-ut-problemen] vs ul.ut-problemen)',
    v2Css.includes('div.ut-problemen[data-ut-problemen]')
    && uitrolCss.includes('ul.ut-problemen')
    && diagCss.includes('ul.ut-problemen'),
    'голий .ut-problemen створює колізію між карткою попереджень і списком помилок');

  check('upload.css + uitrol.css + uitrol-maquette.css: .ut-drop .ut-chips ізольовано, а .ut-chip[data-toon="ok"] відділено від інтерактивної кнопки',
    uploadCss.includes('.ut-drop .ut-chips')
    && !/(?:^|\n)\.ut-chips\{/.test(uploadCss)
    && uitrolCss.includes('.ut-chip[data-toon="ok"]')
    && maqCss.includes('button.ut-chip'),
    'глобальні .ut-chips / .ut-chip конфліктують між панеллю фільтрів і бейджами');

  const telSelector = (css: string, sel: string) => (css.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[{,])`, 'g')) || []).length;
  const dupGh = ['.ut-gh-kop-titel-rij', '.ut-gh-info-pil', '.ut-gh-ververs-pil', '.ut-gh-status-chip', '.ut-gh-versie-rij', '.ut-gh-controleer-knop']
    .map((s) => ({ s, n: telSelector(uploadCss, s) }))
    .filter((x) => x.n > 1);
  check('upload.css: перевизначені .ut-gh-* селектори консолідовано (без 2x–3x дублікатів)',
    dupGh.length === 0,
    `дублікати .ut-gh-*: ${JSON.stringify(dupGh)}`);

  check('uitrol.css + weergave-v2.css: є .ut-uitkomst[data-staat="afgebroken"]>svg, .spin поруч із .ut-draai і стилі .ut-toegang-staat[data-staat]',
    uitrolCss.includes('.ut-uitkomst[data-staat="afgebroken"]>svg')
    && uitrolCss.includes('.ut-draai,.spin{')
    && v2Css.includes('.ut-toegang-staat[data-staat='),
    'відсутні afgebroken>svg, спільний .spin або стани .ut-toegang-staat');

  return einde();
}