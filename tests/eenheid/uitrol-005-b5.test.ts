// UITROL-005 (Б5): живі сповіщення на відкритій вкладці /updates і фонове оновлення дзвіночка (notificationItems).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-b5');

  const verenigd = readFileSync(resolve('src/VerenigdDienstApp.tsx'), 'utf8');
  const appTsx = readFileSync(resolve('src/App.tsx'), 'utf8');
  const bandTsx = readFileSync(resolve('src/platform/UitrolAchtergrondBand.tsx'), 'utf8');

  check('VerenigdDienstApp.tsx: має періодичне опитування сповіщень і миттєво реагує на mijn-ruimte:meldingen-ververs',
    verenigd.includes('mijn-ruimte:meldingen-ververs') && verenigd.includes('void bootstrap(true)') && /setInterval\([\s\S]{0,220}meldingVervers\(\)[\s\S]{0,60}(?:30_?000|60_?000)/.test(verenigd),
    'VerenigdDienstApp.tsx не оновлює notificationItems у реальному часі на /updates');

  check('App.tsx: має періодичне опитування сповіщень і миттєво реагує на mijn-ruimte:meldingen-ververs',
    appTsx.includes('mijn-ruimte:meldingen-ververs') && appTsx.includes('void bootstrap(true)') && /setInterval\([\s\S]{0,220}meldingVervers\(\)[\s\S]{0,60}(?:30_?000|60_?000)/.test(appTsx),
    'App.tsx не оновлює notificationItems у реальному часі');

  check('UitrolAchtergrondBand.tsx: публікує локальне живе сповіщення emitCanonicalNotice і тригерить mijn-ruimte:meldingen-ververs без винятку для /updates',
    bandTsx.includes('emitCanonicalNotice')
    && bandTsx.includes('mijn-ruimte:meldingen-ververs')
    && !/if\s*\(\s*opUpdatesPagina\s*\)\s*return/.test(bandTsx),
    'UitrolAchtergrondBand.tsx не публікує живі сповіщення при переходах оновлення');

  return einde();
}