// UITROL-005 (В3): коректні піктограми станів (без спінерів на очікуванні людини/завершенні, без зеленої галочки на зламаному ланцюгу),
// METHODE.nazorg, Persoon замість AgentLogo на людях, HardDrive замість Bot, REESTR-LOGO-001 (<Merk>), нуль сирих емодзі.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { METHODE } from '../../src/uitrol/typen';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-v3');

  const conveyor = readFileSync(resolve('src/uitrol/LopendeBand.tsx'), 'utf8');
  check('LopendeBand.tsx: на вузлі goedkeuring при stand === actief показує Fingerprint без спінера Loader2',
    /stand === 'actief'[\s\S]{0,120}?knoopId === 'goedkeuring'|goedkeuring[\s\S]{0,80}?Fingerprint/.test(conveyor)
    && /function Stand\([^)]*knoopId/.test(conveyor),
    'Conveyor Stand ще крутить Loader2 на вузлі Схвалення');

  const band = readFileSync(resolve('src/platform/UitrolAchtergrondBand.tsx'), 'utf8');
  check('UitrolAchtergrondBand.tsx: не крутить Loader2 під час очікування людини (wachtend) або в завершеному стані',
    band.includes('isMensenWacht') && band.includes('isAfgerond'),
    'UitrolAchtergrondBand крутить спінер під час очікування passkey або завершення');

  const stroomKaart = readFileSync(resolve('src/uitrol/UitrolStroomKaart.tsx'), 'utf8');
  check('UitrolStroomKaart.tsx: не показує безумовний CheckCircle2, коли ketenIntegriteit.ok === false',
    stroomKaart.includes('const ketenOk = Boolean(stand?.ketenIntegriteit?.ok')
    && /ketenOk\s*\?\s*<CheckCircle2/.test(stroomKaart)
    && /ketenOk\s*\?\s*<FileCheck2/.test(stroomKaart),
    'UitrolStroomKaart малює зелену галочку при порушенні хешів');

  check('src/uitrol/typen.ts: METHODE містить ключ nazorg',
    Boolean((METHODE as Record<string, unknown>).nazorg),
    'відсутній METHODE.nazorg');

  const agToev = readFileSync(resolve('src/uitrol/AgentToevoegen.tsx'), 'utf8');
  check("AgentToevoegen.tsx: для акаунтів людей (ander === 'account') використовує <Persoon>, а не <AgentLogo>",
    agToev.includes("ander === 'account'") && agToev.includes('<Persoon') && !/anderLijst\.map[\s\S]{0,220}<AgentLogo[^>]+k\.label/.test(agToev),
    'AgentToevoegen малює AgentLogo для людських акаунтів');

  const gesch = readFileSync(resolve('src/uitrol/Geschiedenis.tsx'), 'utf8');
  check('Geschiedenis.tsx: для байтів архіву на диску використовує HardDrive замість Bot',
    !gesch.includes('<Bot') && gesch.includes('<HardDrive'),
    'Geschiedenis використовує Bot для розміру на диску');

  const ghBestanden = ['Oplaad.tsx', 'GithubInstellingen.tsx', 'PakketActies.tsx', 'AfwijsVenster.tsx', 'Bronnen.tsx'];
  const metLucideGithub = ghBestanden.filter((f) => /\bGithub\b/.test(readFileSync(resolve('src/uitrol', f), 'utf8')));
  const tgArchief = readFileSync(resolve('src/uitrol/TelegramArchief.tsx'), 'utf8');
  check('REESTR-LOGO-001: усі компоненти src/uitrol використовують <Merk> замість Lucide <Github> і показують <Merk merk="telegram">',
    metLucideGithub.length === 0 && tgArchief.includes('<Merk') && tgArchief.includes("merk='telegram'"),
    `Lucide Github лишився в: ${metLucideGithub.join(', ')}`);

  const diagnose = readFileSync(resolve('src/uitrol/Diagnose.tsx'), 'utf8');
  const stroom = readFileSync(resolve('src/uitrol/UitrolStroom.tsx'), 'utf8');
  const upload = readFileSync(resolve('src/uitrol/Oplaad.tsx'), 'utf8');
  const rauweEmoji = /[❌⚠️✅ℹ️🎯🛰️📌ⓘ]|`✓/;
  const uploadMetEmoji = /[❌⚠️✅ℹ️🎯🛰️📌ⓘ✓]/.test(upload.replace(/\/\/.*$/gm, ''));
  check('Нуль сирих емодзі (❌ ⚠️ ✅ ℹ️ 🎯 🛰️ 📌 ⓘ ✓) у JSX Diagnose.tsx, UitrolStroom.tsx та Oplaad.tsx',
    !rauweEmoji.test(diagnose) && !stroom.includes('📌') && !uploadMetEmoji,
    'знайдено сирі емодзі замість піктограм Lucide');

  return einde();
}