// UITROL-009 — комплексна перевірка рушія Вороного, 2-рівневого 60 FPS віртуального термінала,
// адаптивного завантаження, AbortController, відсутності моків, серверної черги, 4-джерельного пуску,
// розумної мобільної шапки (Δ=0px) та картки стану сховища ключів.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';
import { berekenVoronoiRaakvlak } from '../../src/uitrol/slim-raakvlak';
import { berekenAdaptiefProfiel } from '../../src/uitrol/adaptief-laden';
import {
  berekenVirtueelVenster,
  filterTerminalRegels,
  kiesTerminalPreviewRegels,
} from '../../src/uitrol/recent-v3/virtuele-terminal';
import { converteerServerRegels } from '../../src/uitrol/recent-v3/uitrol-recent-v3-adapter';
import { tijdInZone } from '../../src/uitrol/tijdzone';
import {
  extraheerGitMetadata,
  naarUiWachtrijModus,
  normaliseerWachtrijModus,
} from '../../shared/uitrol-wachtrij';
import {
  resetUitrolWachtrijGeheugenVoorTests,
  wachtrijInstellen,
  wachtrijStand,
  WachtrijFout,
} from '../../backend/uitrol-wachtrij-beheer';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');
const leesBytes = (pad: string) => readFileSync(join(process.cwd(), pad));

export async function main(): Promise<number> {
  nepBrowser();
  const { default: _vk, bepaalKaartStaat } = await import('../../src/meldingen/ecosysteem/MeldingVeegKaart');
  void _vk;

  const { check, einde } = checker('uitrol-009-herontwerp-en-snelheid');

  // 1. Voronoi / Touch-Ellipse precision hit engine
  const btnLinks = { id: 'links', rect: { left: 100, top: 100, right: 128, bottom: 128 } };
  const btnRechts = { id: 'rechts', rect: { left: 142, top: 100, right: 170, bottom: 128 } };
  const btnUit = { id: 'uit', rect: { left: 10, top: 10, right: 38, bottom: 38 }, disabled: true };

  const randLinks = berekenVoronoiRaakvlak({ x: 133, y: 114, radiusX: 20, radiusY: 20 }, [btnLinks, btnRechts]);
  const randRechts = berekenVoronoiRaakvlak({ x: 137, y: 114, radiusX: 20, radiusY: 20 }, [btnLinks, btnRechts]);
  const haloTreffer = berekenVoronoiRaakvlak({ x: 84, y: 114, radiusX: 18, radiusY: 18 }, [btnLinks, btnRechts]);
  const buitenBereik = berekenVoronoiRaakvlak({ x: 70, y: 114, radiusX: 20, radiusY: 20 }, [btnLinks, btnRechts]);
  const zonderUitbreiding = berekenVoronoiRaakvlak({ x: 84, y: 114 }, [btnLinks], { maxStraalPx: 0 });
  const negeerDisabled = berekenVoronoiRaakvlak({ x: 24, y: 24 }, [btnUit]);

  check(
    '1. slim-raakvlak.ts: 50/50 поділ межі Вороного між сусідніми кнопками, розширення R=22px та ігнорування disabled/поза межею',
    randLinks?.winnaarId === 'links'
      && randRechts?.winnaarId === 'rechts'
      && haloTreffer?.winnaarId === 'links'
      && haloTreffer.viaUitbreiding === true
      && haloTreffer.overlapAandeel > 0.1
      && buitenBereik === null
      && zonderUitbreiding === null
      && negeerDisabled === null,
    JSON.stringify({ randLinks, randRechts, haloTreffer, buitenBereik, zonderUitbreiding, negeerDisabled }),
  );

  // 2. 2-Level 60 FPS virtual terminal
  const vStart = berekenVirtueelVenster({ totaalRegels: 50_000, scrollTopPx: 0, viewportHoogtePx: 440, rijHoogtePx: 22, overscan: 8 });
  const vMid = berekenVirtueelVenster({ totaalRegels: 50_000, scrollTopPx: 550_000, viewportHoogtePx: 440, rijHoogtePx: 22, overscan: 8 });
  const vEnd = berekenVirtueelVenster({ totaalRegels: 50_000, scrollTopPx: 9_999_999, viewportHoogtePx: 440, rijHoogtePx: 22, overscan: 8 });
  const regels50k = Array.from({ length: 50_000 }, (_, i) => ({
    nr: i + 1,
    tag: i === 1200 ? 'installeer' : 'build',
    lvl: i === 1200 ? 'error' : 'info',
    text: i === 1200 ? 'Критична помилка кроку' : `Рядок ${i + 1}`,
    rawText: `[installeer] stap_${i}`,
  }));
  const preview12 = kiesTerminalPreviewRegels(regels50k, 12);
  const filteredErr = filterTerminalRegels(regels50k, 'stap_1200', 'error', true);
  const srvRegels50k = Array.from({ length: 50_000 }, (_, i) => ({
    nr: i + 1,
    tijd: '2026-12-14T21:35:00.000Z',
    niveau: (i === 1200 ? 'error' : 'info') as 'error' | 'info',
    tekst: `[installeer] stap_${(i % 20) + 1}: модульний артефакт перевірено OK`,
  }));
  const convStart = performance.now();
  const conv50k = converteerServerRegels(srvRegels50k, 'uk');
  const convMs = Math.round(performance.now() - convStart);
  const formattedTijd = tijdInZone('2026-12-14T21:35:00.000Z', 'UTC', 'uk');

  check(
    '2. virtuele-terminal.ts & adapter: 50 000 рядків рендерять <= 45 DOM-рядків, L1 прев’ю з помилками та конвертація < 600 мс',
    vStart.zichtbaarAantal <= 45
      && vMid.zichtbaarAantal <= 45
      && vEnd.zichtbaarAantal <= 45
      && vMid.topSpacerPx + vMid.zichtbaarAantal * 22 + vMid.bottomSpacerPx === 50_000 * 22
      && vEnd.eindIdx === 50_000
      && preview12.regels.length === 12
      && preview12.regels.some((r) => r.nr === 1201)
      && filteredErr.length === 1
      && filteredErr[0].nr === 1201
      && conv50k.length === 50_000
      && formattedTijd === '21:35:00'
      && convMs < 600,
    JSON.stringify({ vStart, vMid, vEnd, previewLen: preview12.regels.length, filteredErr: filteredErr.length, convMs, formattedTijd }),
  );

  // 3. Adaptive loader
  const pHoog = berekenAdaptiefProfiel({ effectiveType: '4g', deviceMemoryGb: 8, isVerborgen: false });
  const pVerborgen = berekenAdaptiefProfiel({ effectiveType: '4g', deviceMemoryGb: 8, isVerborgen: true });
  const p3g = berekenAdaptiefProfiel({ effectiveType: '3g', downlinkMbps: 1.2, deviceMemoryGb: 4, isVerborgen: false });
  const pLaag = berekenAdaptiefProfiel({ saveData: true, effectiveType: '2g', deviceMemoryGb: 2, isVerborgen: false });

  check(
    '3. adaptief-laden.ts: адаптивні чанки й інтервали (30s..60s / 4s) та пауза префетчу при прихованій вкладці',
    pHoog.tier === 'hoog'
      && pHoog.pollIntervalIdleMs === 30000
      && pHoog.pollIntervalActiveMs === 4000
      && pHoog.prefetchToegestaan === true
      && pVerborgen.gepauzeerd === true
      && pVerborgen.prefetchToegestaan === false
      && p3g.tier === 'normaal'
      && p3g.pollIntervalIdleMs === 45000
      && pLaag.tier === 'laag'
      && pLaag.logChunkSize === 120
      && pLaag.pollIntervalIdleMs === 60000,
    JSON.stringify({ pHoog, pVerborgen, p3g, pLaag }),
  );

  // 4. Shared Git metadata & Queue management (DB-less memory mode sanity)
  const leegMeta = extraheerGitMetadata({});
  const echtMeta = extraheerGitMetadata({
    targetCommitish: 'feature/uitrol-009-20261215-104600',
    voorbereider: 'GitHub: org/hub@feature/uitrol-009-20261215-104600',
    wijzigingen: 'UITROL-009: віртуалізація й черга',
  });
  resetUitrolWachtrijGeheugenVoorTests();
  const q1 = await wachtrijInstellen(
    { id: 'owner-1', email: 'tarasevych.pavlo@gmail.com' },
    { modus: 'smart', maxGelijktijdig: 3 },
    { reqId: 'req-1', ip: '127.0.0.1', ua: 'test' },
  );
  let badModeCaught = false;
  try {
    await wachtrijInstellen(
      { id: 'owner-1', email: 'tarasevych.pavlo@gmail.com' },
      { modus: 'onbekend' },
      { reqId: 'req-2', ip: '127.0.0.1', ua: 'test' },
    );
  } catch (err) {
    badModeCaught = err instanceof WachtrijFout && err.code === 'WACHTRIJ_ONGELDIGE_MODUS';
  }
  const standNa = await wachtrijStand('owner-1');
  resetUitrolWachtrijGeheugenVoorTests();

  check(
    '4. shared/uitrol-wachtrij.ts & backend/uitrol-wachtrij-beheer.ts: відсутній фейковий "integratie", збереження maxGelijktijdig=3 та валідація режиму',
    leegMeta.gitBranch === null
      && leegMeta.taakId === null
      && echtMeta.gitBranch === 'feature/uitrol-009-20261215-104600'
      && echtMeta.taakId === 'UITROL-009'
      && normaliseerWachtrijModus('strict') === 'sequentieel'
      && naarUiWachtrijModus('slim') === 'smart'
      && q1.modus === 'slim'
      && q1.maxGelijktijdig === 3
      && standNa.maxGelijktijdig === 3
      && badModeCaught === true,
    JSON.stringify({ leegMeta, echtMeta, q1Modus: q1.modus, q1Max: q1.maxGelijktijdig, badModeCaught }),
  );

  // 5. No mock leftovers + runtime features check
  const runtimeSrc = lees('src/uitrol/recent-v3/uitrol-recent-v3-looptijd.ts');
  const adapterSrc = lees('src/uitrol/recent-v3/uitrol-recent-v3-adapter.ts');
  const blokSrc = lees('src/uitrol/recent-v3/UitrolRecentV3Blok.tsx');
  const runtimeCss = lees('src/uitrol/recent-v3/uitrol-recent-v3.css');
  const uploadSrc = lees('src/uitrol/Oplaad.tsx');
  const liveKaartSrc = lees('src/uitrol/LiveKaart.tsx');
  const stroomKaartSrc = lees('src/uitrol/UitrolStroomKaart.tsx');
  const beheerSrc = lees('src/BeheerUitrolWeergave.tsx');
  const omlijstingSrc = lees('src/CanoniekOmlijsting.tsx');
  const omlijstingCss = lees('src/canoniek-omlijsting.css');
  const omlijstingMobTail = omlijstingCss.slice(omlijstingCss.indexOf('UITROL-009') >= 0 ? omlijstingCss.indexOf('UITROL-009') : omlijstingCss.lastIndexOf('@media (max-width:700px)'));
  const indexSrc = lees('backend/index.ts');
  const opmSrc = lees('backend/uitrol-opmerkingen.ts');
  const tgSrc = lees('backend/uitrol-telegram.ts');

  check(
    '5. Вилучено моки з uitrol-recent-v3-runtime.ts та реалізовано AbortController, IntersectionObserver і 60fps L2 термінал',
    !runtimeSrc.includes('EXPLORE_ARTIFACTS_CATALOG')
      && !runtimeSrc.includes('gh-branch-integratie')
      && !runtimeSrc.includes('pct = 54')
      && !runtimeSrc.includes("targetRelease.size || '87.4 MB'")
      && !runtimeSrc.includes("parseFloat(m[1])) : 87.4")
      && !runtimeSrc.includes("sizeLabel: '87.4 MB'")
      && runtimeSrc.includes('if (!bridge.isRealHubMode)')
      && adapterSrc.includes('opties?.chunkSize || profiel.logChunkSize || 2000')
      && adapterSrc.includes('if (chunk.length < limiet) break')
      && blokSrc.includes('AbortController')
      && blokSrc.includes('rowAbortControllersRef')
      && runtimeSrc.includes('IntersectionObserver')
      && runtimeSrc.includes('berekenVirtueelVenster')
      && adapterSrc.includes('/api/owner/uitrol/opmerkingen/verkennen-verwijderen')
      && adapterSrc.includes('/api/owner/uitrol/wachtrij/instellen')
      && runtimeCss.includes('.ut-recent-v3-root .ut-conv-detail')
      && /grid-column:\s*1\s*\/\s*-1/.test(runtimeCss),
    'Моки видалено, AbortController/IntersectionObserver/berekenVirtueelVenster підключені, сітка 360px зафіксована',
  );

  check(
    '6. Єдиний пусковий блок (4 джерела), згортувані LiveKaart/UitrolStroomKaart, розумна мобільна шапка (Δ=0px) та серверні маршрути',
    uploadSrc.includes('naar-voorstel')
      && !uploadSrc.includes('ut-gh-controleer-knop')
      && liveKaartSrc.includes('Нічого не відбувається')
      && liveKaartSrc.includes('data-monochroom')
      && stroomKaartSrc.includes('kritiekOfActief')
      && beheerSrc.includes('koppelSlimRaakvlak')
      && beheerSrc.includes('berekenAdaptiefProfiel')
      && omlijstingSrc.includes('is-mob-balk-verborgen')
      && omlijstingCss.includes('translate3d(0')
      && !/position\s*:\s*fixed/i.test(omlijstingMobTail)
      && indexSrc.includes('uitrolWachtrijRoutes')
      && tgSrc.includes('/api/owner/uitrol/telegram/archief/:id/naar-voorstel')
      && opmSrc.includes('/api/owner/uitrol/opmerkingen/verkennen-verwijderen'),
    'Перевірено інтеграцію оболонки, пуску, пайплайнів і бекенда',
  );

  // 7. MeldingVeegKaart key-vault unlock classification
  const vaultUnlockUk = bepaalKaartStaat(
    {
      titel: 'Сховище ключів',
      bericht: 'Сховище ключів розблоковано для поточного сеансу 195ae536',
      prioriteit: 'normaal',
      status: 'nieuw',
      bron: 'sleutelkluis',
    },
    'gevaar',
  );
  const vaultActieUk = bepaalKaartStaat(
    {
      titel: 'Зміна в сховищі ключів',
      bericht: 'Дія зі сховищем ключів: сховище увімкнено для веб-сеансу',
      prioriteit: 'hoog',
      status: 'nieuw',
      bron: 'sleutelkluis',
    },
    'gevaar',
  );
  const vaultClosedAlert = bepaalKaartStaat(
    {
      titel: 'Сховище ключів зачинене',
      bericht: 'Збій доступу: сховище ключів зачинене через помилку',
      prioriteit: 'kritiek',
      status: 'nieuw',
      bron: 'sleutelkluis',
    },
    'gevaar',
  );

  check(
    '7. MeldingVeegKaart.tsx: розблокування сховища ключів не дає хибної червоної помилки, а реальне закриття лишається fout',
    vaultUnlockUk === 'goed' && vaultActieUk === 'goed' && vaultClosedAlert === 'fout',
    JSON.stringify({ vaultUnlockUk, vaultActieUk, vaultClosedAlert }),
  );

  // 8. LF line endings & pure Ukrainian hygiene across new UITROL-009 files
  const teControleren = [
    'src/uitrol/slim-raakvlak.ts',
    'src/uitrol/adaptief-laden.ts',
    'src/uitrol/tijdzone.ts',
    'src/uitrol/recent-v3/virtuele-terminal.ts',
    'src/uitrol/recent-v3/uitrol-recent-v3-adapter.ts',
    'backend/uitrol-wachtrij-beheer.ts',
    'src/CanoniekOmlijsting.tsx',
    'src/canoniek-omlijsting.css',
    'src/BeheerUitrolWeergave.tsx',
    'src/uitrol/Oplaad.tsx',
    'src/uitrol/LiveKaart.tsx',
    'src/uitrol/UitrolStroomKaart.tsx',
    'src/uitrol/recent-v3/UitrolRecentV3Blok.tsx',
    'src/uitrol/recent-v3/uitrol-recent-v3-looptijd.ts',
    'src/uitrol/recent-v3/uitrol-recent-v3.css',
    'src/meldingen/ecosysteem/MeldingVeegKaart.tsx',
    'src/beheer-uitrol.css',
    'src/uitrol/uitrol.css',
    'src/uitrol/oplaad.css',
  ];
  const crlfHits = teControleren.filter((f) => leesBytes(f).includes(13));
  const ruHits = teControleren.filter((f) => RU_LETTERS.test(lees(f)));

  check(
    '8. Гігієна коду: LF (\\n) без CRLF і нуль російських літер у всіх модулях UITROL-009',
    crlfHits.length === 0 && ruHits.length === 0,
    JSON.stringify({ crlfHits, ruHits }),
  );

  // 9. Single-column vertical grids must declare grid-template-columns:minmax(0,1fr) to prevent Blink NGGridLayoutAlgorithm 2^N recursion
  const beheerCss = lees('src/beheer-uitrol.css');
  const uitrolCss = lees('src/uitrol/uitrol.css');
  const uploadCss = lees('src/uitrol/oplaad.css');
  const hasMinmaxGrid = (css: string, sel: string) => {
    const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|\\n)${escaped}\\{[^}]*grid-template-columns:minmax\\(0,1fr\\)`);
    return re.test(css);
  };
  const missingGrids = [
    !hasMinmaxGrid(beheerCss, '.admin-console') && 'beheer-uitrol.css:.admin-console',
    !hasMinmaxGrid(beheerCss, '.admin-uitrol') && 'beheer-uitrol.css:.admin-uitrol',
    !/\.ut-root\{[^}]*grid-template-columns:minmax\(0,1fr\)/.test(uitrolCss) && 'uitrol.css:.ut-root',
    !hasMinmaxGrid(uitrolCss, '.ut-paneel') && 'uitrol.css:.ut-paneel',
    !hasMinmaxGrid(uitrolCss, '.ut-hoofdkolom,.ut-zijkant') && 'uitrol.css:.ut-hoofdkolom,.ut-zijkant',
    !hasMinmaxGrid(uitrolCss, '.ut-kaart') && 'uitrol.css:.ut-kaart',
    !hasMinmaxGrid(uitrolCss, '.ut-gh-achtergrond') && 'uitrol.css:.ut-gh-achtergrond',
    !hasMinmaxGrid(uploadCss, '.ut-wiz-stap') && 'oplaad.css:.ut-wiz-stap',
    !hasMinmaxGrid(uploadCss, '.ut-gh-laatste-preview') && 'oplaad.css:.ut-gh-laatste-preview',
    !hasMinmaxGrid(uploadCss, '.ut-gh-laatste-info') && 'oplaad.css:.ut-gh-laatste-info',
    !hasMinmaxGrid(uploadCss, '.ut-gh-actie-balk') && 'oplaad.css:.ut-gh-actie-balk',
    !hasMinmaxGrid(uploadCss, '.ut-gh-geblokkeerd-blok') && 'oplaad.css:.ut-gh-geblokkeerd-blok',
  ].filter(Boolean);

  check(
    '9. Усі вкладені одноколонкові CSS-сітки /updates мають явний grid-template-columns:minmax(0,1fr) проти зависання reflow на <= 700px',
    missingGrids.length === 0,
    JSON.stringify(missingGrids),
  );

  return einde();
}
