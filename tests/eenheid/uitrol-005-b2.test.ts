// UITROL-005 (Б2): помилка фонового GitHub-завантаження не показує фальшивий зелений успіх і чесно виводить збій.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { bepaalGithubOvergangStaat, bepaalGithubVersieActieStaat } from '../../src/platform/uitrol-achtergrond-beheer';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-b2');

  // 1. Відхилений / провалений пакет на сервері (voorcontroleOk=false або status=afgebroken) НЕ повинен давати kanHervattenZonderDownload=true чи "можна встановлювати"
  const stAfgebroken = (bepaalGithubVersieActieStaat as (x: any) => any)({
    doelVersie: '20261210-100500',
    actieveVersie: '20261210-090000',
    hoogsteVersie: '20261210-100500',
    pakketAanwezigOpServer: true,
    voorstelStatus: 'afgebroken',
    voorcontroleOk: false,
  });
  check('bepaalGithubVersieActieStaat блокує «можна встановлювати», якщо збережений пакет має voorcontroleOk=false / afgebroken',
    stAfgebroken.blokkadeReden === 'voorcontrole-mislukt'
    && stAfgebroken.kanHervattenZonderDownload === false,
    JSON.stringify(stAfgebroken));

  const stTijdelijkOnbereikbaar = (bepaalGithubVersieActieStaat as (x: any) => any)({
    doelVersie: '20261210-100500',
    actieveVersie: '20261210-090000',
    hoogsteVersie: '20261210-100500',
    pakketAanwezigOpServer: true,
    voorstelStatus: 'geweigerd',
    voorcontroleOk: true,
    uitkomstCode: 'ONTWIKKELARCHIEF_ONBEREIKBAAR',
  });
  check('bepaalGithubVersieActieStaat дозволяє повтор без завантаження при тимчасовому ONTWIKKELARCHIEF_ONBEREIKBAAR (voorcontroleOk=true)',
    stTijdelijkOnbereikbaar.blokkadeReden === 'al-op-server'
    && stTijdelijkOnbereikbaar.kanHervattenZonderDownload === true,
    JSON.stringify(stTijdelijkOnbereikbaar));

  const stHergebruikt = (bepaalGithubVersieActieStaat as (x: any) => any)({
    doelVersie: '20261210-100500',
    actieveVersie: '20261210-090000',
    hoogsteVersie: '20261210-100500',
    pakketAanwezigOpServer: true,
    voorstelStatus: 'geweigerd',
    voorcontroleOk: true,
    uitkomstCode: 'HERGEBRUIKT',
  });
  check('bepaalGithubVersieActieStaat і далі блокує невідновну відмову (HERGEBRUIKT)',
    stHergebruikt.blokkadeReden === 'voorcontrole-mislukt'
    && stHergebruikt.kanHervattenZonderDownload === false,
    JSON.stringify(stHergebruikt));

  // 2. Перехід ghBezig → null за наявності помилки (ghFout) НЕ повинен тримати зелений/оптимістичний overgangVersie "відкриваємо схвалення"
  const ovFout = (bepaalGithubOvergangStaat as (x: any) => any)({
    busyGhStart: false,
    ghBezig: null,
    overgangVersie: '20261210-100500',
    doelVersie: '20261210-100500',
    ghFout: 'GITHUB_ASSET_ONTBREEKT',
  });
  check('bepaalGithubOvergangStaat при наявності ghFout не показує «відкриваємо схвалення»',
    ovFout.actief === false,
    JSON.stringify(ovFout));

  // 3. Oplaad.tsx: verversGhLaatste повертає boolean; ghKlaarFlits ставиться лише при ok=true; помилка фонового завантаження показується користувачу
  const upload = readFileSync(resolve('src/uitrol/Oplaad.tsx'), 'utf8');
  check('Oplaad.tsx ставить ghKlaarFlits(true) лише коли verversGhLaatste повернула ok === true',
    /then\(\(ok\)\s*=>\s*\{[\s\S]*?if\s*\(\s*ok\s*\)/.test(upload)
    && /return true;/.test(upload) && /return false;/.test(upload),
    'ghKlaarFlits спрацьовує навіть після помилки verversGhLaatste');

  check('Oplaad.tsx при переході ghBezig→null перевіряє помилку завантаження/передперевірки (ontvangst/stand) і показує її без фальшивого успіху',
    upload.includes('github/ontvangst/stand') && upload.includes('setGhAchtergrondFout'),
    'Oplaad.tsx мовчки ховає збій фонового завантаження GitHub');

  const idxGhLaatsteFout = upload.indexOf(') : ghLaatsteFout ? (');
  const idxGhBanner = upload.indexOf("data-ut-gh-achtergrond-fout='1'");
  check('Oplaad.tsx рендерить [data-ut-gh-achtergrond-fout] поза гілками kanOphalen та ghLaatste',
    idxGhLaatsteFout > 0 && idxGhBanner > idxGhLaatsteFout,
    `idxGhLaatsteFout=${idxGhLaatsteFout} idxGhBanner=${idxGhBanner}`);

  return einde();
}
