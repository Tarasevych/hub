// HINT-001 / IDENTITEIT-016: перевірка відсутності подвійних підказок data-tooltip у спільній рейці якорів інших сторінок
// та в навігації єдиного центру облікового запису.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export async function main(): Promise<number> {
  const rail = readFileSync(new URL('../../src/maquette-kern/MaquetteAnkerRail.tsx', import.meta.url), 'utf8');
  const pagina = readFileSync(new URL('../../src/identiteit/IdentiteitAccountPagina.tsx', import.meta.url), 'utf8');

  assert.equal((rail.match(/title=\{compact \? item\.label : undefined\}/g) || []).length, 2, 'title лише в компактному режимі спільної рейки');
  assert.ok(!/mq-anker-(knop|groep-toggle)[^\n]*data-tooltip/.test(rail), 'спільна рейка без data-tooltip');
  assert.ok(!pagina.includes('data-tooltip'), 'навігація центру облікового запису не створює зайвих подвійних підказок data-tooltip');
  assert.ok(pagina.includes('<InfoTip'), 'пояснення зібрані в доступних кнопках довідки InfoTip «?»');

  console.log('hint-001-ankertip: 4/4 OK');
  return 0;
}
