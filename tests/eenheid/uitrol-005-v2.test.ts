// UITROL-005 (В2): блокування схвалення при !voorcontrole?.ok чи tgBlokkade, валідація >= 10 символів у UitrolStroom,
// розблокована кнопка «Обрати новий пакет» у Geschiedenis, передача t.slug у Voorbereiders і скидання actiefSubAnker у BeheerConsoleWeergave.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-v2');

  const goedk = readFileSync(resolve('src/uitrol/Goedkeuring.tsx'), 'utf8');
  const beheer = readFileSync(resolve('src/BeheerUitrolWeergave.tsx'), 'utf8');
  const upload = readFileSync(resolve('src/uitrol/Upload.tsx'), 'utf8');
  const gesch = readFileSync(resolve('src/uitrol/Geschiedenis.tsx'), 'utf8');
  const stroom = readFileSync(resolve('src/uitrol/UitrolStroom.tsx'), 'utf8');
  const voorb = readFileSync(resolve('src/uitrol/Voorbereiders.tsx'), 'utf8');
  const agToev = readFileSync(resolve('src/uitrol/AgentToevoegen.tsx'), 'utf8');
  const consoleTsx = readFileSync(resolve('src/BeheerConsoleWeergave.tsx'), 'utf8');

  check('Goedkeuring.tsx: кнопки схвалення вимкнені, якщо voorcontrole?.ok === false або tgGeblokkeerd === true',
    goedk.includes('!v.voorcontrole.ok')
    && goedk.includes('!nieuwste.voorstel.voorcontrole.ok')
    && goedk.includes('tgGeblokkeerd'),
    'Goedkeuring.tsx дозволяє натискати схвалення навіть при проваленій передперевірці або tgBlokkade');

  check('BeheerUitrolWeergave.tsx + Upload.tsx: передає й перевіряє tgGeblokkeerd перед passkey',
    beheer.includes('tgGeblokkeerd={') && upload.includes('tgGeblokkeerd'),
    'tgBlokkade не блокує схвалення в Upload / Goedkeuring');

  check('Geschiedenis.tsx: кнопка «Обрати новий пакет» (data-ut-tl-nieuw-pakket) не заблокована через !it.opnieuw.kan',
    !/data-ut-tl-nieuw-pakket\s+disabled=\{!it\.opnieuw\.kan\}/.test(gesch),
    'data-ut-tl-nieuw-pakket заблокована умовою !it.opnieuw.kan');

  check('UitrolStroom.tsx: підтвердження пропуску вимагає >= 10 символів для обов’язкової перевірки',
    /\[\.\.\.\s*skipItem\.reden\.trim\(\)\s*\]\.length\s*<\s*10/.test(stroom),
    'UitrolStroom.tsx:625 не перевіряє мінімальну довжину 10 символів');

  check('Voorbereiders.tsx + AgentToevoegen.tsx: кнопка «Дозволити знову» передає t.slug у діалог',
    voorb.includes('voorkeurAgent') && agToev.includes('voorkeurAgent') && /setVenster\(\s*t\.slug/.test(voorb),
    'Voorbereiders.tsx:160 відкриває AgentToevoegen без t.slug');

  check('BeheerConsoleWeergave.tsx: скидає actiefSubAnker при зміні вкладки й не фіксує acties як активний якір',
    /setActiefSubAnker\(['"]['"]\)/.test(consoleTsx) && /!doelId\.includes\('-actie:'\)/.test(consoleTsx),
    'actiefSubAnker залипає між вкладками та на кнопках дій');

  return einde();
}