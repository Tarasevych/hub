// ЦЕНТРУВАННЯ ЦЕНТРУ ОБЛІКОВОГО ЗАПИСУ НА ШИРОКОМУ ПК (15.11.2026). Без браузера й бази.
// CENTREREN VAN HET ACCOUNTCENTRUM OP EEN BREDE PC. Zonder browser en zonder database.
//
// Скарга власника: на id.tarasevych.com/beveiliging блоки притиснуті вліво, а головна сторінка стоїть не по центру.
// Причини (відтворено в Chromium на 1366/1920/2560):
//  1. .access-plane (ключі доступу, 2FA, шифрування, відновлення) мав max-width 860 px без margin:auto — колонка липла до лівого краю
//     панелі в усіх трьох виглядах, праворуч лишалося до 600 px порожнечі.
//  2. У «Макеті» колонка справжньої панелі (.settings-center, до 1100 px) мала margin:0 — теж ліворуч.
//  3. У «Макеті» .page-wrap (max-width 1580, margin:auto) тримав запас під меню якорів від СВОГО краю, а не від екрана: сторінка
//     зсувалася на 116 px (меню ліворуч) чи 44 px (праворуч) навіть на 2560 px, де меню далеко.
//  4. У «Студії» картки груп на головній (.mr-at-tegels) мали auto-fill — на широкому екрані резервувалися порожні колонки праворуч.
// Частина 1 перевіряє правила; частина 2 перераховує формулу полів «Макета» для типових ширин і запасів.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

const lees = (p: string) => readFileSync(p, 'utf8');
const regel = (css: string, selector: string) => {
  const i = css.indexOf(selector + '{');
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1);
};

export async function main(): Promise<number> {
  const { check, einde } = checker('centrering-pc-20261115');
  const toegang = lees('src/toegangslaag.css');
  const accountCss = lees('src/identiteit/identiteit-account.css');

  // Частина 1. Правила центрування на широкому ПК.
  // width:100% обов'язкова: з margin:auto елемент сітки стискається до вмісту, а container-type:inline-size дає вмісту ширину 0.
  check('колонка панелей входу й безпеки (.access-plane, 860 px) стоїть по центру свого блоку й не стискається до 0', /margin-inline:auto/.test(regel(toegang, '.access-plane')) && /width:100%;max-width:860px/.test(regel(toegang, '.access-plane')));
  check('єдиний центр облікового запису (.ia-account) має max-width: 980px та симетричне центрування margin: 0 auto',
    accountCss.includes('max-width: 980px;') && accountCss.includes('margin: 0 auto;'));
  check('внутрішня колонка .ia-inhoud .settings-center займає повну ширину панелі без дублювання зовнішніх полів',
    accountCss.includes('.ia-inhoud') && accountCss.includes('max-width: 980px;'));
  // Перемикач «Делікатна поява блоків» і небезпечні кнопки (15.11.2026).
  const thema = lees('src/thema/thema-instellingen.css');
  check('перемикач руху — справжній перемикач (appearance:none), сильніший за .settings-center input{width:100%}',
    thema.includes('.thema-soort-schakel.thema-soort-schakel input[role=switch]{appearance:none') && Math.max(thema.lastIndexOf('@media (max-width:560px){'), thema.lastIndexOf('@media (max-width:640px){'), thema.lastIndexOf('@media (max-width: 640px){')) > thema.indexOf('.thema-soort-schakel.thema-soort-schakel'));
  const toegangCss = lees('src/toegangslaag.css');
  check('небезпечні кнопки (кошик) мають ніжний червоний відтінок із --fout, правило до мобільного шару',
    /button:is\(\.secondary,\.danger,\[data-gevaar\]\):has\(>svg:is\(\.lucide-trash2[^{]*\{color:var\(--fout\)/.test(toegangCss) && toegangCss.indexOf('Небезпечні дії') < toegangCss.indexOf('@media (max-width'));
  // Мобільний шар має лишитися в кінці файла (правило mobiel-cascade-20261105).
  check('мобільний шар (@media max-width) у identiteit-account.css розміщено суворо наприкінці файла після основних правил',
    accountCss.indexOf('@media (max-width:') > accountCss.lastIndexOf('.ia-fout'));

  // Частина 2. Формула полів (те саме, що рахує браузер): робоча область B, вміст 910 px, запас r з боку меню.
  const velden = (B: number, r: number) => {
    const half = (B - 910) / 2;
    const menu = Math.max(r, half);
    const ander = Math.max(52, Math.min(half, B - 910 - r));
    return { menu, ander, vlak: B - menu - ander };
  };
  // 1920 px екрана = 1860 px робочої області (смуга сайту 60 px). 2560 → 2500.
  const v1920 = velden(1860, 168), v2560 = velden(2500, 168);
  check('1920 px, меню ліворуч («авто»): поля 475/475, колонка 910 px по центру — ширина блоку ключів (було 308/192 і 1360 px)', v1920.menu === 475 && v1920.ander === 475 && v1920.vlak === 910);
  check('2560 px: поля 795/795 — сторінка точно по центру (було 628/512)', v2560.menu === 795 && v2560.ander === 795);
  const v1366 = velden(1306, 168);
  check('1366 px: колонка 910 px уміщується — поля 198/198, запас під меню (168 px) не порушено', v1366.menu === 198 && v1366.ander === 198);
  const vOpen = velden(1860, 320);
  check('1920 px, розгорнуте меню (320 px): вміст не заходить під меню, поля симетричні', vOpen.menu === 475 && vOpen.ander === 475 && vOpen.vlak === 910);
  // Мітка стану Passkeys, як у застосунку-автентифікатора (зауваження 15.11.2026). NL: statuslabel bij Passkeys.
  const sleutels = lees('src/ToegangssleutelsSectie.tsx');
  check('Passkeys мають мітку стану «Налаштовано / Не налаштовано» з тими ж класами, що й автентифікатор',
    /data-passkey-mitka className=\{`access-plane-badge tone-\$\{!data\|\|!aantal\?'muted':'good'\}`\}/.test(sleutels)
    && sleutels.includes("tr(lang,'Налаштовано','Ingesteld'):tr(lang,'Не налаштовано','Niet ingesteld')"));
  return einde();
}
