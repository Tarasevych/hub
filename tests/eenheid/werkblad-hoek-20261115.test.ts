// КНОПКА «НАЛАШТУВАТИ РОБОЧИЙ СТІЛ» — ПІКТОГРАМА В КУТІ (WB-HOEK-001 / ONTWERP-001). Без браузера й бази.
import { existsSync, readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

const lees = (p: string) => readFileSync(p, 'utf8');
const zonderCommentaar = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tila = (css: string, einde: string) => {
  const uit: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    if (m[1].split(',').some(s => s.trim().endsWith(einde))) uit.push(m[2]);
  }
  return uit;
};

export async function main(): Promise<number> {
  const { check, einde } = checker('werkblad-hoek-20261115');
  const tsx = lees('src/werkblad/WerkbladV3.tsx');
  const basis = zonderCommentaar(lees('src/werkblad/werkblad.css'));

  const knop = tsx.slice(tsx.indexOf("data-wb3='instellen'") - 200, tsx.indexOf("data-wb3='instellen'") + 900);
  const knopTag = knop.slice(knop.lastIndexOf('<button', 200), knop.indexOf('</button>') + 9);
  check('кнопка «Налаштувати робочий стіл» — лише піктограма, без видимого підпису',
    /className='[^']*wb3-instellen-icoon/.test(knopTag) && /<Settings2 aria-hidden='true' \/><\/button>$/.test(knopTag));
  check('у неї є назва для читачів екрана українською й нідерландською',
    /aria-label=\{tr\(lang, 'Налаштувати робочий стіл', 'Werkblad instellen'\)\}/.test(knopTag));
  check('підказка пояснює, що станеться, а не лише повторює назву (обидві мови)',
    /data-tooltip=\{tr\(lang, 'Налаштувати робочий стіл: [^']{40,}', 'Werkblad instellen: [^']{40,}'\)\}/.test(knopTag));

  const balk = tila(basis, '.werkblad .wb-balk');
  check('єдина таблиця src/werkblad/werkblad.css: смуга .wb-balk без підкладки, рамки й тіні у всіх палітрах',
    !existsSync('src/werkblad/werkblad-maquette.css') &&
      balk.length >= 1 &&
      balk.every(t => !/background:(?!\s*transparent)|border:\s*1px|box-shadow:(?!\s*none)|backdrop-filter:\s*blur|padding:(?!\s*(?:0;|3px\s+4px;))\s*\d/.test(t)));
  const icoon = tila(basis, '.wb-balk-acties .wb3-instellen-icoon').join(';');
  check('піктограма кругла й не менша за зону дотику (--tik-hoogte: 40 px ПК, 44 px телефон) без !important',
    !/!\s*important/i.test(basis) &&
      /border-radius:\s*(?:999px|50%)/.test(icoon) &&
      /width:\s*(?:var\(--tik-hoogte\)|40px)/.test(icoon) &&
      /height:\s*(?:var\(--tik-hoogte\)|40px)/.test(icoon) &&
      /padding:\s*0/.test(icoon));
  check('телефон: піктограма лишається в правому куті, а не на початку рядка',
    /\.wb-balk-acties:has\(>\s*\.wb3-instellen-icoon\)\s*\{\s*justify-content:\s*flex-end\s*\}/.test(basis));
  return einde();
}
