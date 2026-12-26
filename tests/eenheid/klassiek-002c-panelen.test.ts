// KLASSIEK-002C / ONTWERP-001: перевірка спеціалізованих поштових панелей піддомену mail.tarasevych.com —
// єдине канонічне ядро src/mail/mail-kern.css, лінивий MailAccountsHub та вимкнене за замовчуванням полотно частинок MailAchtergrond.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('klassiek-002c-panelen');

  const functioneel = readFileSync('src/MailFunctioneelWeergave.tsx', 'utf8');
  const accountsHub = readFileSync('src/MailAccountsHub.tsx', 'utf8');
  const achtergrond = readFileSync('src/mail/MailAchtergrond.tsx', 'utf8');
  const kernCss = readFileSync('src/mail/mail-kern.css', 'utf8');
  const koppelVenster = readFileSync('src/mail/MailKoppelVenster.tsx', 'utf8');
  const zelf = readFileSync('tests/eenheid/klassiek-002c-panelen.test.ts', 'utf8');

  check(
    'MailFunctioneelWeergave зберігає інваріант маршрутизації standardMailSurface, імпортує канонічний mail-kern.css та вимикає вітрини у Класиці',
    functioneel.includes("import './mail/mail-kern.css';") &&
      functioneel.includes("const standardMailSurface=tab!=='accounts'&&tab!=='local'&&tab!=='contacts';") &&
      functioneel.includes('useIsKlassiekMaquette') &&
      functioneel.includes("const maquetteBoven=!maquetteSpeciaal||isKlassiek||modaalOpen?null:tab==='accounts'?("),
  );

  check(
    'MailAccountsHub: без дублювання другої шапки чи другого MailAchtergrond',
    !accountsHub.includes('<MailAchtergrond') &&
      !accountsHub.includes("<header className='mail-accounts-hero mail-accounts-welkom'") &&
      accountsHub.includes("variant='extra'"),
  );

  check(
    'MailAchtergrond у режимі Класики зупиняє ефекти полотна й повертає null, а за замовчуванням рух вимкнено (beweging: uit, pauze: true)',
    achtergrond.includes('useIsKlassiekMaquette') &&
      achtergrond.includes('if (isKlassiek) return null;') &&
      achtergrond.includes("beweging: 'uit'") &&
      achtergrond.includes('pauze: true') &&
      achtergrond.includes('createPortal(') &&
      achtergrond.includes('document.body'),
  );

  const bestanden: readonly [string, string][] = [
    ['src/MailFunctioneelWeergave.tsx', functioneel],
    ['src/MailAccountsHub.tsx', accountsHub],
    ['src/mail/MailKoppelVenster.tsx', koppelVenster],
    ['src/mail/MailAchtergrond.tsx', achtergrond],
    ['src/mail/mail-kern.css', kernCss],
    ['tests/eenheid/klassiek-002c-panelen.test.ts', zelf],
  ];
  const overtredingen = bestanden.filter(([, inhoud]) => VERBODEN_LETTERS.test(inhoud)).map(([pad]) => pad);
  check('жоден файл контуру не містить заборонених символів російської абетки', overtredingen.length === 0, overtredingen.join(', '));

  return einde();
}
