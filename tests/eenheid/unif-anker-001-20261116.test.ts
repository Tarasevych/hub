// UNIF-ANKER-001 / IDENTITEIT-016: перевірка спільної рейки якорів сайту (MaquetteAnkerRail) на інших сторінках
// та нової компактної 3-групової навігації єдиного центру облікового запису id.tarasevych.com без постійної бічної шафи й нумерації.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export async function main(): Promise<number> {
  const lees = (pad: string) => readFileSync(new URL(`../../${pad}`, import.meta.url), 'utf8');
  const pagina = lees('src/identiteit/IdentiteitAccountPagina.tsx');
  const groepen = lees('src/identiteit/identiteit-groepen.ts');
  const css = lees('src/identiteit/identiteit-account.css');
  const rail = lees('src/maquette-kern/MaquetteAnkerRail.tsx');
  const siteCss = lees('src/maquette-kern/maquette-rail-site.css');

  // 1. Центр облікового запису: дворівнева компактна навігація (3 змістові групи + пігулки розділів групи), без .ia-toc та без перемикачів макетів.
  assert.ok(pagina.includes("className='ia-groepen'"), 'три тематичні групи налаштувань');
  assert.ok(pagina.includes("className='ia-onderdelen'"), 'компактна смуга розділів групи');
  assert.ok(!pagina.includes('ia-toc'), 'старої смуги .ia-toc немає');
  assert.ok(!pagina.includes('kiesVormgeving') && !pagina.includes('VormgevingKiezer'), 'вибору іншого вигляду немає');
  assert.ok(!pagina.includes('padStart(2,'), 'немає сухої нумерації 01..13 як основного розрізнення розділів');
  assert.ok(groepen.includes("id: 'ruimte'") && groepen.includes("id: 'profiel'") && groepen.includes("id: 'beveiliging'"), 'три логічні групи зі значками');
  assert.ok(css.includes('max-width: 980px;'), 'компактна центрована колонка без бічного відбирання ширини');

  // 2. Спільна рейка якорів інших сторінок сайту: класичний вигляд рейки, типово розгорнута, акцент теми як r, g, b.
  assert.ok(rail.includes("import './maquette-rail-site.css';"), 'стилі рейки для палітр сайту підключено');
  assert.ok(/const isSitePalet = !useIsMaquette\(\) && !isKlassiekPalet;/.test(rail), 'ознака звичайної палітри');
  assert.ok(/const isKlassiek = isKlassiekPalet \|\| isSitePalet;/.test(rail), 'стриманий класичний вигляд і капсула в палітрах сайту');
  assert.ok(/const standaardIngeklapt = !isSitePalet;/.test(rail), 'у палітрах сайту типово розгорнута');
  assert.ok(/leesKlassiekRailStaat\(opslagSleutel, standaardIngeklapt\)/.test(rail), 'типовий стан передано');
  assert.ok(/function leesSiteAccentRgb\(\)[\s\S]{0,400}color:var\(--accent\)/.test(rail), 'акцент читається з теми');
  assert.ok((rail.match(/style=\{siteStijl\}/g) || []).length === 3, 'акцент — на рейці, вікні положення й підсмузі');

  // 3. Токени спільної рейки для палітр сайту беруться з теми й не зачіпають родину «Макет».
  assert.ok(/html:not\(\.palet-maquette\) :is\(\.mq-anker-rail, \.mq-rail-popover, \.mq-anker-onderbalk/.test(siteCss), 'лише поза «Макетом»');
  for (const [mq, site] of [['--mq-tekst', 'var(--text)'], ['--mq-oppervlak', 'var(--panel)'], ['--mq-rand', 'var(--line)'], ['--mq-accent', 'var(--accent)']]) {
    assert.ok(siteCss.includes(`${mq}: ${site};`), `${mq} ← ${site}`);
  }

  // 4. Пошук активного пункту спільної рейки не повертає перший пункт групи помилково.
  assert.ok(/function zoekActiefItem[\s\S]{0,400}return null;\n\}/.test(rail) && /zoekActiefItem\(items, actief\) \?\? items\[0\] \?\? null/.test(rail), 'запасний перший пункт лише на верхньому рівні');

  // 5. Вікно положення спільної рейки: схеми країв, «Вміст кнопок», «Поведінка меню», заокруглені кути.
  assert.ok(/className=\{`mq-zijde-schema is-\$\{z\}`\}/.test(rail), 'схема краю на кожній плитці');
  assert.ok(rail.includes('mq-popover-keuze') && rail.includes('mq-popover-modus') && rail.includes('mq-popover-noot'), 'групи вікна спільної рейки');
  assert.ok(siteCss.includes('--mq-straal-kaart: 22px;'), 'вікно положення заокруглене в палітрах сайту');
  console.log('unif-anker-001: усі групи перевірок пройдено');
  return 0;
}
