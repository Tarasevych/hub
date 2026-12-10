// UITROL-005 (Б4): спокійна поведінка під час рестарту systemctl restart (90–100%):
// кеш активного факту розгортання для 502/NETWORK_ERROR, повідомлення client.ts про NETWORK_ERROR,
// приглушення дубльованого червоного notice у BeheerUitrolWeergave, блокування reload()/банера на 90–99%,
// обробка 404 lazy-чанка при оновленні в tech-bundel.tsx і блокування кнопки «Зупинити» при pct >= 90.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import * as uitrolFeitMod from '../../src/platform/uitrol-feit';
import { beslis, isServerStoring, meldServerAntwoord, serverStoring } from '../../src/platform/nieuwe-versie';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-b4');

  // 1. uitrol-feit.ts: коли 502 / NETWORK_ERROR робить /live та /version недоступними, але активне розгортання зафіксовано (90% activeren),
  // uitrolFeit() повертає зафіксований факт замість null («сайт не знає»).
  const onthoud = (uitrolFeitMod as Record<string, unknown>).onthoudActieveUitrolFeit as ((x: unknown) => void) | undefined;
  let feitRes: unknown = null;
  if (typeof onthoud === 'function') {
    const g = globalThis as Record<string, unknown>;
    const prevWin = g.window;
    const prevLoc = g.location;
    const prevFetch = g.fetch;
    try {
      g.window = { setTimeout, clearTimeout } as unknown;
      g.location = { hostname: 'admin.tarasevych.com' } as unknown;
      g.fetch = (async () => new Response('Bad Gateway', { status: 502 })) as typeof fetch;
      onthoud({ staat: 'bezig', versie: '20261210-100500', stap: 'installeren', sub: 'activeren', pct: 90, uk: 'перемикання', nl: 'overschakelen' });
      feitRes = await uitrolFeitMod.uitrolFeit('20261210-090000');
      onthoud(null);
    } finally {
      if (prevWin === undefined) delete g.window; else g.window = prevWin;
      if (prevLoc === undefined) delete g.location; else g.location = prevLoc;
      g.fetch = prevFetch;
    }
  }
  check('uitrol-feit.ts: під час 502 на рестарті повертає збережений факт активного розгортання замість null',
    typeof onthoud === 'function' && Boolean(feitRes && (feitRes as { actief?: boolean; versie?: string }).actief === true && (feitRes as { versie?: string }).versie === '20261210-100500'),
    JSON.stringify({ hasOnthoud: typeof onthoud === 'function', feitRes }));

  // 2. client.ts + nieuwe-versie.ts: NETWORK_ERROR також повідомляє meldServerAntwoord і вмикає serverStoring()
  meldServerAntwoord(200);
  meldServerAntwoord(0, { route: 'POST /api/owner/uitrol/live', code: 'NETWORK_ERROR' });
  const netStoring = serverStoring();
  const netIsStoring = (isServerStoring as (s: number, c?: string) => boolean)(0, 'NETWORK_ERROR');
  meldServerAntwoord(200);
  const clientTs = readFileSync(resolve('src/platform/client.ts'), 'utf8');
  check('client.ts + nieuwe-versie.ts: NETWORK_ERROR реєструється в meldServerAntwoord і відкриває serverStoring',
    netStoring && netIsStoring && /NETWORK_ERROR[\s\S]{0,200}meldServerAntwoord|meldServerAntwoord\(0,\s*\{[\s\S]{0,80}NETWORK_ERROR/.test(clientTs),
    JSON.stringify({ netStoring, netIsStoring }));

  // 3. BeheerUitrolWeergave.tsx: не ставить червоний notice поверх активного рестарту розгортання
  const beheerTsx = readFileSync(resolve('src/BeheerUitrolWeergave.tsx'), 'utf8');
  check('BeheerUitrolWeergave.tsx: під час активного розгортання isHerstart не показує дубльований банер помилки',
    /isHerstart\(code\)[\s\S]{0,240}(?:leesActiefUitrolFeit|heeftLopendeRun|herstartGaande)/.test(beheerTsx),
    'setNotice(herstart) спрацьовує сліпо навіть під час активного рестарту');

  // 4. nieuwe-versie.ts + NieuweVersieBand.tsx: блокування передчасного reload/банера поки uitrolActief === true, і миттєва перевірка при 100%
  const bandTsx = readFileSync(resolve('src/platform/NieuweVersieBand.tsx'), 'utf8');
  const besluitTijdensUitrol = (beslis as (x: any) => string)({
    ingebouwd: '20261210-090000',
    server: '20261210-100500',
    zichtbaar: false,
    onopgeslagen: false,
    uitgesteld: '',
    uitrolActief: true,
  });
  check("nieuwe-versie.ts + NieuweVersieBand.tsx: під час активного розгортання beslis повертає 'niets' (без reload на 95%) і реагує на mijn-ruimte:uitrol-klaar",
    besluitTijdensUitrol === 'niets' && bandTsx.includes('mijn-ruimte:uitrol-klaar') && bandTsx.includes('leesActiefUitrolFeit'),
    JSON.stringify({ besluitTijdensUitrol, hasEvent: bandTsx.includes('mijn-ruimte:uitrol-klaar') }));

  // 5. tech-bundel.tsx: не показує фальшиве «профіль змінено» при 404 чанку під час рестарту/оновлення
  const techTsx = readFileSync(resolve('src/tech/tech-bundel.tsx'), 'utf8');
  check('tech-bundel.tsx: розрізняє оновлення інтерфейсу після релізу та реально вимкнений профіль',
    techTsx.includes('leesActiefUitrolFeit') && (techTsx.includes('/api/version') || techTsx.includes('__MR_BOUW_VERSIE__')),
    'tech-bundel.tsx не перевіряє факт оновлення версії');

  // 6. Upload.tsx: кнопка «Зупинити встановлення» в кроці 5 заблокована / прихована при pct >= STOP_GRENS_PCT (90)
  const uploadTsx = readFileSync(resolve('src/uitrol/Upload.tsx'), 'utf8');
  check('Upload.tsx: кнопка зупинки в кроці 5 поважає STOP_GRENS_PCT (90%)',
    uploadTsx.includes('STOP_GRENS_PCT') && /STOP_GRENS_PCT/.test(uploadTsx) && /actieveRunPct/.test(uploadTsx),
    'Upload.tsx дозволяє натискати [data-ut-stop-wizard] навіть при pct >= 90%');

  return einde();
}