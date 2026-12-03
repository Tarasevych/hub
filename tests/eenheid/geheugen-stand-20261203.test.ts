// GEHEUGEN-001 (03.12.2026): zuivere rekenkern van de kaart «Сервер» op een voorbeeld van /proc/meminfo
// (cijfers van de eigenaar: free -h toonde 91 % bezet door cache, MemAvailable liet ~20 % echte bezetting zien).
import { checker } from './hulp/nep-google';
import {
  geheugenStandVanMeminfo, geheugenStandVanOs, kiesGeheugenStand, meminfoKb, omvangMb, oudGeheugenPct, TECH_SERVER_GEHEUGEN_VLAG,
} from '../../shared/geheugen-stand';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { hulpVan } from '../../shared/hulp-register';
import { readFileSync } from 'node:fs';

/** Voorbeeld naar de meting van de eigenaar (free -h: 5,3Gi totaal, 471Mi vrij, 4,2Gi cache, 4,3Gi beschikbaar, swap 258Mi van 2,0Gi). */
const MEMINFO = [
  'MemTotal:        5570560 kB',
  'MemFree:          482304 kB',
  'MemAvailable:    4513792 kB',
  'Buffers:          200000 kB',
  'Cached:          4000000 kB',
  'SReclaimable:     204019 kB',
  'SwapTotal:       2097152 kB',
  'SwapFree:        1832960 kB',
  'Shmem:            145408 kB',
].join('\n') + '\n';

export async function main(): Promise<number> {
  const { check, einde } = checker('geheugen-stand-20261203');

  check('meminfoKb leest MemAvailable en MemTotal, ontbrekend is NaN',
    meminfoKb(MEMINFO, 'MemAvailable') === 4513792 && meminfoKb(MEMINFO, 'MemTotal') === 5570560 && Number.isNaN(meminfoKb(MEMINFO, 'Nope')));

  const s = geheugenStandVanMeminfo(MEMINFO);
  check('voorbeeld levert een stand uit meminfo', !!s && s.bron === 'meminfo');
  const totaalBytes = 5570560 * 1024, vrijBytes = 482304 * 1024;
  const oud = oudGeheugenPct(totaalBytes, vrijBytes);
  check('oude formule (os.freemem) geeft circa 91 % — cache telt als bezet', oud === 91, String(oud));
  check('echte bezetting is circa 19 % (totaal − MemAvailable)', !!s && s.echtPct === 19, String(s?.echtPct));
  check('cache is circa 4,2 GB (Buffers + Cached + SReclaimable)', !!s && s.cacheMb === Math.round(4404019 / 1024), String(s?.cacheMb));
  check('beschikbaar is circa 4,3 GB', !!s && s.beschikbaarMb === Math.round(4513792 / 1024), String(s?.beschikbaarMb));
  check('swap: 258 MB van 2,0 GB', !!s && s.swapTotaalMb === 2048 && s.swapGebruiktMb === Math.round(264192 / 1024), `${s?.swapGebruiktMb}/${s?.swapTotaalMb}`);
  check('totaal is 5,3 GB in de oude weergave', !!s && Math.round(s.totaalMb / 1024 * 10) / 10 === 5.3, String(s?.totaalMb));

  const gekozen = kiesGeheugenStand(MEMINFO, totaalBytes, vrijBytes);
  check('kiesGeheugenStand bewaart oudPct uit os.freemem en echtPct uit meminfo',
    gekozen.oudPct === 91 && gekozen.echtPct === 19 && gekozen.bron === 'meminfo');
  const terugval = kiesGeheugenStand(null, totaalBytes, vrijBytes);
  check('zonder meminfo valt terug op os en verbergt cache en swap',
    terugval.bron === 'os' && terugval.oudPct === 91 && terugval.echtPct === 91 && terugval.cacheMb === null && terugval.swapTotaalMb === null);
  check('ongeldige meminfo (geen MemAvailable) valt terug op os',
    kiesGeheugenStand('MemTotal: 1000 kB\n', totaalBytes, vrijBytes).bron === 'os');
  check('geheugenStandVanOs en oudGeheugenPct: leeg totaal is 0 %',
    oudGeheugenPct(0, 10) === 0 && geheugenStandVanOs(0, 10).echtPct === 0);

  const zonderSwap = geheugenStandVanMeminfo('MemTotal: 2048000 kB\nMemAvailable: 1024000 kB\nMemFree: 512000 kB\nBuffers: 1000 kB\nCached: 2000 kB\n');
  check('zonder SwapTotal blijven swap-velden leeg; cache zonder SReclaimable telt Buffers+Cached',
    !!zonderSwap && zonderSwap.swapTotaalMb === null && zonderSwap.cacheMb === Math.round(3000 / 1024) && zonderSwap.echtPct === 50);

  check('omvangMb: onder 1024 in MB, daarboven GB met één cijfer, ongeldig is gedachtestreep',
    omvangMb(258) === '258 MB' && omvangMb(2048) === '2 GB' && omvangMb(5437) === '5.3 GB' && omvangMb(-1) === '—');

  const u = VLAG_UITLEG[TECH_SERVER_GEHEUGEN_VLAG];
  check('VLAG_UITLEG heeft повний двомовний опис tech-server-geheugen-v1',
    !!u && [u.naam, u.wat, u.wanneer, u.gevolg].every((p) => p[0].length > 20 && p[1].length > 20 && p[0] !== p[1]));
  const hulp = hulpVan('werkblad.tech-server-geheugen');
  check('реєстр підказки «?» повний і згадує автоматичне звільнення кешу',
    !!hulp && hulp.wat[0].includes('кеш') && hulp.gevolg[0].includes('звільняє кеш автоматично') && hulp.gevolg[1].includes('geeft cache vrij') && hulp.risico[0].length > 20 && hulp.dev[0].includes('tech-server-geheugen-v1'));

  const mig = readFileSync('migrations/0356_tech_server_geheugen_vlag.sql', 'utf8');
  check('міграція 0356 додає прапорець типово вимкнений і нічого не видаляє',
    mig.includes("('tech-server-geheugen-v1'") && /aan,\s*standaard/.test(mig) && mig.includes('false, false') && !/DROP |DELETE /i.test(mig) && mig.includes('ON CONFLICT (sleutel) DO NOTHING'));
  const oms = /'tech-server-geheugen-v1',\s*'([^']+)'/.exec(mig.replace(/\n/g, ' '));
  check('опис прапорця не довший за 300 символів', !!oms && oms[1].length <= 300, String(oms?.[1].length));

  const overig = readFileSync('src/werkblad/widgets/Overig.tsx', 'utf8');
  check('інтерфейс показує новий вигляд лише за прапорцем і лишає старий рядок без змін',
    overig.includes('useVlag(TECH_SERVER_GEHEUGEN_VLAG') && overig.includes("HulpVraag k='werkblad.tech-server-geheugen'")
    && overig.includes("{s.geheugenPct} % {tr(lang, 'з', 'van')} {Math.round(s.geheugenTotaalMb / 1024 * 10) / 10} GB")
    && overig.includes("{tr(lang, 'Запас на диску', 'Wisselgeheugen')}"));
  const werkblad = readFileSync('backend/werkblad.ts', 'utf8');
  check('сервер завжди віддає нові поля, а geheugenPct лишається старою формулою (oudPct)',
    werkblad.includes('kiesGeheugenStand') && werkblad.includes('geheugenPct: g.oudPct') && werkblad.includes('geheugenEchtPct: g.echtPct'));

  return einde();
}
