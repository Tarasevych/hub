// UITROL-005 (В1): усі 5 відсутніх перевірок у Voorcontrole.tsx та коректний нейтральний запасний опис замість тексту помилки.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-v1');
  const src = readFileSync(resolve('src/uitrol/Voorcontrole.tsx'), 'utf8');

  for (const sleutel of ['basis', 'ontwikkelarchief', "'migratie-proef'", 'dubbel', 'beschrijving']) {
    check(`Voorcontrole.tsx: ICOON містить запис ${sleutel}`,
      src.includes(`${sleutel}:`),
      `відсутній запис для ${sleutel} у ICOON`);
  }

  check('Voorcontrole.tsx: запасний запис voorcontrole не показує «Перевірку не вдалося виконати.» на зелених рядках',
    !src.includes('Перевірку не вдалося виконати.') && !src.includes('De voorcontrole kon niet worden uitgevoerd.'),
    'запасний запис ICOON.voorcontrole досі містить текст помилки');

  return einde();
}