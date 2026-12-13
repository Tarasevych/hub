// UITROL-005 (Б1): застаріла версія '✓ Встановлено' після успішного оновлення в Upload.tsx та Zijkant.tsx.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-b1');

  const beheerMod = (await import('../../src/platform/uitrol-achtergrond-beheer')) as Record<string, unknown>;
  const kiesFn = beheerMod.kiesActieveUitrolVersie as ((a?: string | null, b?: string | null) => string) | undefined;
  const herlaadFn = beheerMod.moetZijkantVersieHerladen as ((a: boolean, b?: string | null, c?: string | null, d?: string | null) => boolean) | undefined;

  check('kiesActieveUitrolVersie експортована і завжди надає пріоритет свіжій actieveVersie над кешем ghLaatste',
    typeof kiesFn === 'function'
    && kiesFn('20261210-100000', '20261210-090000') === '20261210-100000'
    && kiesFn('', '20261210-090000') === '20261210-090000',
    `typeof=${typeof kiesFn}`);

  check('moetZijkantVersieHerladen повертає true, коли data.stand.versie оновилася після встановлення',
    typeof herlaadFn === 'function'
    && herlaadFn(false, '20261210-100000', '20261210-090000', '') === true
    && herlaadFn(false, '20261210-100000', '20261210-100000', '') === false
    && herlaadFn(false, '20261210-100000', '20261210-090000', '20261210-100000') === false,
    `typeof=${typeof herlaadFn}`);

  const upload = readFileSync(resolve('src/uitrol/Upload.tsx'), 'utf8');
  const zijkant = readFileSync(resolve('src/uitrol/Zijkant.tsx'), 'utf8');

  check('Upload.tsx більше не тримає застарілий ghLaatste?.actieveVersie перед actieveVersie',
    !upload.includes('ghLaatste?.actieveVersie || actieveVersie')
    && !upload.includes('ghLaatste.actieveVersie || actieveVersie')
    && upload.includes('kiesActieveUitrolVersie'),
    'знайдено зворотний пріоритет ghLaatste?.actieveVersie || actieveVersie');

  check('Upload.tsx при зміні actieveVersie оновлює ghLaatste',
    /verversGhLaatste\(['"]['"], true\)/.test(upload) && /\[actieveVersie/.test(upload),
    'бракує ефекту оновлення ghLaatste при зміні actieveVersie');

  check('Zijkant.tsx не містить `if (versie) return;` та використовує moetZijkantVersieHerladen',
    !/if \(versie\) return;/.test(zijkant) && zijkant.includes('moetZijkantVersieHerladen'),
    'у Zijkant.tsx лишився `if (versie) return;`');

  return einde();
}
