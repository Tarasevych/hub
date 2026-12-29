// SITEBOUWER-007 — перенесення кнопки «Редактор сайту» праворуч усередину .canonical-account-anchor
// та виправлення ширини й внутрішніх відступів числового поля px (R/Y) у плаваючій панелі елемента.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function haalCssRegel(css: string, selector: string): string {
  const idx = css.indexOf(selector);
  if (idx < 0) return '';
  const open = css.indexOf('{', idx);
  const close = css.indexOf('}', open);
  return open >= 0 && close > open ? css.slice(open + 1, close) : '';
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-007-bovenbalk-en-velden');
  const wortel = process.cwd();

  const omlijsting = readFileSync(join(wortel, 'src/CanoniekOmlijsting.tsx'), 'utf8');
  const hostEditor = readFileSync(join(wortel, 'src/sitebouwer/HostBewerkerSchil.tsx'), 'utf8');
  const css = readFileSync(join(wortel, 'src/sitebouwer/sitebouwer.css'), 'utf8');

  const topbarSlice = omlijsting.slice(
    omlijsting.indexOf("<header className='canonical-topbar'>"),
    omlijsting.indexOf('</header>', omlijsting.indexOf("<header className='canonical-topbar'>")),
  );

  const pagina = readFileSync(join(wortel, 'src/sitebouwer/SiteBouwerPagina.tsx'), 'utf8');

  check(
    'Кнопка hostTopbarKnop визначена з data-sb-host-ui="topbar-toggle", показується у верхній шапці лише під час активного hostBewerkModus і має двомовні підписи uk/nl',
    omlijsting.includes("data-sb-host-ui='topbar-toggle'")
      && omlijsting.includes('sitebouwerAan&&hostKanBewerken&&!signedOut&&hostBewerkModus?')
      && omlijsting.includes('aria-pressed={hostBewerkModus}')
      && omlijsting.includes("lang==='uk'?'Редактор сайту':'Site-editor'")
      && omlijsting.includes("lang==='uk'?'Редагується':'Bewerken'")
      && pagina.includes("className='sb-live-host-studio'")
      && pagina.includes("liveApparaat === 'telefoon'")
      && pagina.includes("liveApparaat === 'tablet'")
      && pagina.includes("liveApparaat === 'computer'"),
  );

  check(
    'hostTopbarKnop рендериться всередині комп’ютерного .canonical-account-anchor перед <ZoekGlobaal>, а не голим сусідом у .canonical-topbar',
    topbarSlice.includes("<div className='canonical-account-anchor' {...zoneBoven}>{hostTopbarKnop}{!zoekInMenu&&<ZoekGlobaal")
      && !/canonical-topbar'>[^<]*(?:\{toonMobielSpoor[^}]*\})?\{sitebouwerAan&&hostKanBewerken/.test(topbarSlice),
  );

  check(
    'На телефоні hostTopbarKnop рендериться всередині .canonical-account-anchor.plaats-boven-telefoon і прихована на пошті (!zoekInMenu)',
    topbarSlice.includes("<div className='canonical-account-anchor plaats-boven-telefoon' {...zoneBoven}>{!zoekInMenu&&hostTopbarKnop}{!zoekInMenu&&<ZoekGlobaal"),
  );

  const topbarCss = haalCssRegel(css, '.sb-host-topbar-knop {');
  const mobielTopbarCss = haalCssRegel(css, '.plaats-boven-telefoon .sb-host-topbar-knop {');
  check(
    'CSS .sb-host-topbar-knop задає order: -1, flex: none, white-space: nowrap та компактний круглий вигляд на телефоні',
    topbarCss.includes('order: -1;')
      && topbarCss.includes('flex: none;')
      && topbarCss.includes('white-space: nowrap;')
      && mobielTopbarCss.includes('border-radius: 50%;')
      && mobielTopbarCss.includes('width: var(--tik-hoogte-mobiel, 44px);'),
  );

  const numBlocks = hostEditor.split("type='number'").slice(1).map((rest) => rest.slice(0, rest.indexOf('</label>')));
  const metNumClass = numBlocks.filter((blok) => blok.includes("className='sb-actie-num'") && blok.includes('aria-label='));
  check(
    'Усі 5 числових полів (.sb-host-el-balk: px, R, Y) мають className="sb-actie-num" та двомовний aria-label',
    numBlocks.length === 5 && metNumClass.length === 5,
    `знайдено number inputs: ${numBlocks.length}, з sb-actie-num і aria-label: ${metNumClass.length}`,
  );

  const numCss = haalCssRegel(css, '.sb-actie-field input,');
  const pxWidth = Number(numCss.match(/width:\s*(\d+)px/)?.[1] ?? 0);
  const padMatch = numCss.match(/padding:\s*\d+px\s+(\d+)px/);
  const hPad = padMatch ? Number(padMatch[1]) * 2 : 0;
  const digitRoomPx = pxWidth - hPad - 16; // зазор після відступів і нативної стрілки списку ~16px
  check(
    'CSS .sb-actie-field input скидає глобальний padding/min-height і лишає >= 30px під двозначні/тризначні числа (наприклад 16, 220)',
    pxWidth >= 58
      && numCss.includes('min-width: 58px;')
      && numCss.includes('min-height: 24px;')
      && numCss.includes('padding: 2px 4px;')
      && numCss.includes('font-variant-numeric: tabular-nums;')
      && digitRoomPx >= 30,
    `width=${pxWidth}, hPad=${hPad}, digitRoomPx=${digitRoomPx}`,
  );

  let heeftRu = false;
  let heeftVerbodenCss = false;
  for (const rel of ['src/CanoniekOmlijsting.tsx', 'src/sitebouwer/HostBewerkerSchil.tsx', 'src/sitebouwer/sitebouwer.css', 'tests/eenheid/zoek-in-menu-20261024.test.ts']) {
    const tekst = readFileSync(join(wortel, rel), 'utf8');
    if (RU_LETTERS.test(tekst)) heeftRu = true;
    if (rel.startsWith('src/sitebouwer/') && (/!important/i.test(tekst) || /position:\s*fixed/i.test(tekst) || /zoom\s*:/i.test(tekst))) {
      heeftVerbodenCss = true;
    }
  }
  check('Жодної російської літери та заборонених CSS-правил (!important, position: fixed, zoom:) у змінених файлах', !heeftRu && !heeftVerbodenCss);

  return einde();
}
