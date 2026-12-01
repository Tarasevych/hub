// BLOKKEN-001 / IDENTITEIT-016: перевірка остаточного прибирання згенерованого двигуна старого «Макета» (src/identiteit/maquette)
// та скриптів його перезбирання (scripts/identiteit-maquette) при збереженні єдиного реєстру офіційних емблем src/merk/.
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('maquette-generator-gelijk');
  const wortel = resolve('.');
  check('згенерована тека src/identiteit/maquette та скрипти генерації scripts/identiteit-maquette повністю видалені',
    !existsSync(join(wortel, 'src/identiteit/maquette')) && !existsSync(join(wortel, 'scripts/identiteit-maquette')));
  check('офіційний реєстр емблем src/merk/ лишається цілим як єдине першоджерело марок сайту',
    existsSync(join(wortel, 'src/merk/merk-tabel.ts')) && readdirSync(join(wortel, 'src/merk/officieel')).length > 10);
  return einde();
}
