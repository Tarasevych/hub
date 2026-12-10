// UITROL-005 (Б6): гонки запитів (ladenSeq/requestId, visibilitychange, doe(forceer)), живий UitrolStroomKaart,
// скасування локального завантаження через vraagUploadAfbreken(), скінченний cooldown для pollVerboden,
// очищення 180-с фантома у LiveKaart/UitrolAchtergrondBand і фільтр живого run/ghBezig у weergave-v2.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { recenteProblemen } from '../../src/uitrol/weergave-v2';
import * as achterMod from '../../src/platform/uitrol-achtergrond-beheer';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-b6');

  // 1. BeheerUitrolWeergave.tsx: ladenSeq + recentSeq + visibilitychange + doe() викликає laden(true) + UitrolStroomKaart отримує lopend
  const beheer = readFileSync(resolve('src/BeheerUitrolWeergave.tsx'), 'utf8');
  check('BeheerUitrolWeergave.tsx: захист від гонки запитів (ladenSeq/recentSeq), visibilitychange і doe→laden(true)',
    beheer.includes('ladenSeq')
    && beheer.includes('visibilitychange')
    && /doe\s*=[\s\S]{0,400}?await\s+laden\(\s*true\s*\)/.test(beheer),
    'бракує ladenSeq / visibilitychange / await laden(true)');

  // 2. UitrolStroomKaart.tsx: приймає lopend і оновлюється під час активного розгортання без гонки reqSeq
  const stroomKaart = readFileSync(resolve('src/uitrol/UitrolStroomKaart.tsx'), 'utf8');
  check('UitrolStroomKaart.tsx: має живе оновлення при lopend і reqSeq',
    stroomKaart.includes('lopend') && stroomKaart.includes('reqSeq') && stroomKaart.includes('setInterval'),
    'UitrolStroomKaart заморожена без lopend/reqSeq');

  // 3. uitrol-achtergrond-beheer.ts + Upload.tsx: vraagUploadAfbreken() викликає зареєстрований локальний колбек, а pollVerboden має cooldown (не вічне блокування)
  const reg = (achterMod as Record<string, unknown>).registreerLokaleUploadAfbreker as ((fn: (() => void) | null) => void) | undefined;
  const isAfgebr = (achterMod as Record<string, unknown>).isUploadAfgebroken as (() => boolean) | undefined;
  let aangeroepen = false;
  if (typeof reg === 'function') {
    reg(() => { aangeroepen = true; });
    achterMod.vraagUploadAfbreken();
    reg(null);
  }
  const achterTs = readFileSync(resolve('src/platform/uitrol-achtergrond-beheer.ts'), 'utf8');
  const uploadTsx = readFileSync(resolve('src/uitrol/Upload.tsx'), 'utf8');
  check('uitrol-achtergrond-beheer + Upload.tsx: vraagUploadAfbreken() активує локальне скасування, а pollVerboden має тимчасовий cooldown',
    typeof reg === 'function'
    && typeof isAfgebr === 'function'
    && aangeroepen
    && uploadTsx.includes('registreerLokaleUploadAfbreker')
    && achterTs.includes('pollVerbodenTot'),
    JSON.stringify({ reg: typeof reg, isAfgebr: typeof isAfgebr, aangeroepen, hasCooldown: achterTs.includes('pollVerbodenTot') }));

  // 4. LiveKaart.tsx + UitrolAchtergrondBand.tsx: очищення 180-с фантома при скасуванні / завершенні
  const liveTsx = readFileSync(resolve('src/uitrol/LiveKaart.tsx'), 'utf8');
  const bandTsx = readFileSync(resolve('src/platform/UitrolAchtergrondBand.tsx'), 'utf8');
  check('LiveKaart.tsx + UitrolAchtergrondBand.tsx: скидає 180-с утримання (laatsteFasen / laatsteRef) при скасуванні або відхиленні',
    /laatsteFasen\.current\s*=\s*null/.test(liveTsx)
    && (bandTsx.match(/laatsteRef\.current\s*=\s*null/g)?.length ?? 0) >= 2,
    'бракує скидання 180-с фантома при скасуванні');

  // 5. weergave-v2.ts: активний run ('bezig') або активний ghBezigVersie приховує застарілу помилку цієї версії
  const nu = Date.parse('2026-12-10T10:30:00Z');
  const pog = [{ id: 'p1', versie: '20261210-100500', tijd: '2026-12-10T10:00:00Z' }] as any;
  const bezigRuns = [{ staat: 'bezig', versie: '20261210-100500', gestart: '2026-12-10T10:05:00Z', geeindigd: '' }] as any;
  const metBezigRun = recenteProblemen(pog, bezigRuns, '20261210-090000', nu);
  const metGhBezig = (recenteProblemen as (...a: any[]) => any[])(pog, [], '20261210-090000', nu, 7, '20261210-100500');
  check('weergave-v2.ts: активний run (bezig) або активне завантаження ghBezig прибирає фантомну помилку тієї ж версії',
    metBezigRun.length === 0 && metGhBezig.length === 0,
    JSON.stringify({ metBezigRun: metBezigRun.length, metGhBezig: metGhBezig.length }));

  return einde();
}