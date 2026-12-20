// MELDGROEP-001 — випробування суворої прив’язки єдиної панелі сповіщень до видимого дзвіночка
// у всіх 4 зонах <Plek>, при розгортанні 1-кол (420 px) ↔ 2-кол (800 px), на 5 розмірах екрана,
// а також перевірка ізоляції volgBovenbalk (Δ = 0 px при появі .mel-ecosysteem-portaal та .puls-live-pil).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  berekenPaneelPositieBijBel,
  type AnkerZone,
  type BerekenPaneelPositieInvoer,
} from '../../shared/meldingen-ankering';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');

function maakBelRect(left: number, top: number, size = 36) {
  return { left, top, right: left + size, bottom: top + size, width: size, height: size };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('meldgroep-anchoring');

  // 1. Усі 4 зони <Plek> + fallback belRect === null ('scherm')
  const vpDesktop = { width: 1440, height: 900, dokBoven: 0, dokOnder: 0, dokLinks: 72, dokRechts: 0 };
  const maatCompact = { breedte: 420, hoogte: 620 };
  const maatBreed = { breedte: 800, hoogte: 660 };

  // bovenbalk праворуч (типово праворуч угорі)
  const belBovenRechts = maakBelRect(1372, 12, 36); // right = 1408
  const posBovenRechts1 = berekenPaneelPositieBijBel({
    belRect: belBovenRechts,
    paneelMaat: maatCompact,
    viewport: vpDesktop,
    zone: 'bovenbalk',
  });
  const posBovenRechts2 = berekenPaneelPositieBijBel({
    belRect: belBovenRechts,
    paneelMaat: maatBreed,
    viewport: vpDesktop,
    zone: 'bovenbalk',
  });

  // bovenbalk ліворуч (користувач пересунув дзвіночок вліво)
  const belBovenLinks = maakBelRect(96, 12, 36);
  const posBovenLinks = berekenPaneelPositieBijBel({
    belRect: belBovenLinks,
    paneelMaat: maatCompact,
    viewport: vpDesktop,
    zone: 'bovenbalk',
  });

  // lade-kop (праворуч і ліворуч)
  const posLadeRechts = berekenPaneelPositieBijBel({
    belRect: maakBelRect(328, 14, 36),
    paneelMaat: { breedte: 360, hoogte: 520 },
    viewport: { width: 390, height: 844 },
    zone: 'lade-kop',
  });
  const posLadeLinks = berekenPaneelPositieBijBel({
    belRect: maakBelRect(20, 14, 36),
    paneelMaat: { breedte: 360, hoogte: 520 },
    viewport: { width: 390, height: 844 },
    zone: 'lade-kop',
  });

  // zijbalk (dock === 'links' і dock === 'rechts')
  const belZijLinks = maakBelRect(18, 220, 36);
  const posZijLinks = berekenPaneelPositieBijBel({
    belRect: belZijLinks,
    paneelMaat: maatCompact,
    viewport: { width: 1440, height: 900 },
    zone: 'zijbalk',
    dock: 'links',
  });
  const belZijRechts = maakBelRect(1386, 220, 36);
  const posZijRechts = berekenPaneelPositieBijBel({
    belRect: belZijRechts,
    paneelMaat: maatCompact,
    viewport: { width: 1440, height: 900 },
    zone: 'zijbalk',
    dock: 'rechts',
  });

  // actiestapel (rechtsonder: відкривається НАД дзвіночком) + надкороткий екран (відкривається ліворуч)
  const belStapel = maakBelRect(1372, 828, 48);
  const posStapel = berekenPaneelPositieBijBel({
    belRect: belStapel,
    paneelMaat: maatCompact,
    viewport: { width: 1440, height: 900 },
    zone: 'actiestapel',
  });
  const posStapelKort = berekenPaneelPositieBijBel({
    belRect: maakBelRect(1200, 230, 48),
    paneelMaat: { breedte: 420, hoogte: 280 },
    viewport: { width: 1280, height: 300 },
    zone: 'actiestapel',
  });

  // Fallback belRect === null -> 'scherm'
  const posFallback = berekenPaneelPositieBijBel({
    belRect: null,
    paneelMaat: maatCompact,
    viewport: vpDesktop,
    zone: 'bovenbalk',
  });

  check(
    '1. berekenPaneelPositieBijBel коректно позиціонує всі 4 зони <Plek> (bovenbalk L/R, lade-kop L/R, zijbalk L/R, actiestapel) і fallback scherm',
    posBovenRechts1.ankerKant === 'onder' &&
      posBovenRechts1.y === belBovenRechts.bottom + 10 &&
      posBovenRechts1.x + posBovenRechts1.breedte === belBovenRechts.right &&
      posBovenLinks.ankerKant === 'onder' &&
      posBovenLinks.x === belBovenLinks.left &&
      posLadeRechts.ankerKant === 'onder' &&
      posLadeLinks.ankerKant === 'onder' &&
      posZijLinks.ankerKant === 'links' &&
      posZijLinks.x === belZijLinks.right + 10 &&
      posZijRechts.ankerKant === 'rechts' &&
      posZijRechts.x + posZijRechts.breedte === belZijRechts.left - 10 &&
      posStapel.ankerKant === 'boven' &&
      posStapel.y + posStapel.hoogte === belStapel.top - 10 &&
      posStapelKort.ankerKant === 'rechts' &&
      posFallback.ankerKant === 'scherm',
    JSON.stringify({
      bovenR: posBovenRechts1,
      bovenL: posBovenLinks,
      zijL: posZijLinks,
      zijR: posZijRechts,
      stapel: posStapel,
      fallback: posFallback,
    }),
  );

  // 2. Розгортання 1-кол (420 px) -> 2-кол (800 px) біля правого верхнього дзвіночка росте ВЛІВО (без стрибка на x: 24, y: 72)
  check(
    '2. Розширення 1-кол (420px) -> 2-кол (800px) росте вліво від дзвіночка, утримуючи правий край на belRect.right без стрибка в x=24, y=72',
    posBovenRechts1.x + posBovenRechts1.breedte === belBovenRechts.right &&
      posBovenRechts2.x + posBovenRechts2.breedte === belBovenRechts.right &&
      posBovenRechts2.x < posBovenRechts1.x &&
      posBovenRechts2.y === posBovenRechts1.y &&
      !(posBovenRechts2.x === 24 && posBovenRechts2.y === 72),
    JSON.stringify({ col1: posBovenRechts1, col2: posBovenRechts2 }),
  );

  // 3. Таблиця перевірок обмеження межами visualViewport і док-смуг на 5 розмірах екрана
  const viewports = [
    { naam: '1440x900', width: 1440, height: 900, dokBoven: 0, dokOnder: 28, dokLinks: 72, dokRechts: 0 },
    { naam: '1024x768', width: 1024, height: 768, dokBoven: 0, dokOnder: 28, dokLinks: 64, dokRechts: 0 },
    { naam: '768x1024', width: 768, height: 1024, dokBoven: 0, dokOnder: 32, dokLinks: 0, dokRechts: 0 },
    { naam: '390x844', width: 390, height: 844, dokBoven: 0, dokOnder: 34, dokLinks: 0, dokRechts: 0 },
    { naam: '360x640', width: 360, height: 640, dokBoven: 0, dokOnder: 16, dokLinks: 0, dokRechts: 0 },
  ] as const;
  const zones: readonly AnkerZone[] = ['bovenbalk', 'lade-kop', 'zijbalk', 'actiestapel'];
  const schalen = [maatCompact, maatBreed] as const;

  const foutenClamp: string[] = [];
  for (const vp of viewports) {
    const minX = vp.dokLinks + 8;
    const maxX = vp.width - vp.dokRechts - 8;
    const minY = vp.dokBoven + 8;
    const maxY = vp.height - vp.dokOnder - 8;

    for (const zone of zones) {
      const belRect =
        zone === 'actiestapel'
          ? maakBelRect(vp.width - 64, vp.height - 84, 44)
          : zone === 'zijbalk'
            ? maakBelRect(16, Math.round(vp.height * 0.4), 36)
            : maakBelRect(vp.width - 52, 12, 36);

      for (const paneelMaat of schalen) {
        const invoer: BerekenPaneelPositieInvoer = {
          belRect,
          paneelMaat,
          viewport: vp,
          zone,
          dock: zone === 'zijbalk' && vp.width <= 768 ? 'rechts' : 'links',
        };
        const out = berekenPaneelPositieBijBel(invoer);
        const pastX = out.x >= minX && out.x + out.breedte <= Math.max(minX + 280, maxX);
        const pastY = out.y >= minY && out.y + out.hoogte <= Math.max(minY + 260, maxY);
        const pijlLim = out.ankerKant === 'links' || out.ankerKant === 'rechts' ? out.hoogte : out.breedte;
        const pijlOk = out.pijlOffsetPx >= 16 && out.pijlOffsetPx <= Math.max(16, pijlLim - 16);
        if (!pastX || !pastY || !pijlOk) {
          foutenClamp.push(`${vp.naam}/${zone}/${paneelMaat.breedte}: ${JSON.stringify(out)}`);
        }
      }
    }
  }
  check(
    '3. Обмеження межами екрана, док-смуг і стрілки виконується на 1440x900, 1024x768, 768x1024, 390x844 і 360x640',
    foutenClamp.length === 0,
    foutenClamp.slice(0, 3).join('; '),
  );

  // 4. Поведінкова та вихідна перевірка volgBovenbalk (src/plaatsing/plaatsing-staat.ts)
  // Переконуємося, що додавання .mel-ecosysteem-portaal, .puls-live-pil і .puls-typ-wacht-pil НЕ змінює --plaats-boven-reserve / --plaats-boven-onder.
  const plaatsStaatSrc = lees('src/plaatsing/plaatsing-staat.ts');
  const portaalSrc = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  const g = globalThis as Record<string, unknown>;
  const prevWin = Object.getOwnPropertyDescriptor(g, 'window');
  const prevDoc = Object.getOwnPropertyDescriptor(g, 'document');
  const prevMo = Object.getOwnPropertyDescriptor(g, 'MutationObserver');
  const prevRo = Object.getOwnPropertyDescriptor(g, 'ResizeObserver');
  const prevRaf = Object.getOwnPropertyDescriptor(g, 'requestAnimationFrame');
  const prevCaf = Object.getOwnPropertyDescriptor(g, 'cancelAnimationFrame');

  let plaatsBehaviorOk = false;
  let deltaReserve = -1;
  let deltaOnder = -1;
  try {
    const cssVars = new Map<string, string>();
    const moCallbacks: Array<{ cb: MutationCallback; target: unknown }> = [];
    class FakeMO {
      cb: MutationCallback;
      constructor(cb: MutationCallback) {
        this.cb = cb;
      }
      observe(target: unknown) {
        moCallbacks.push({ cb: this.cb, target });
      }
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
    class FakeRO {
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    const fakeBody = { nodeType: 1 };
    const fakeEl = {
      isConnected: true,
      getBoundingClientRect: () => ({ left: 1290, top: 8, right: 1432, bottom: 54, width: 142, height: 46 }),
      querySelector: () => null,
      closest: () => null,
    };
    const maakOverlayNode = (cls: string) => ({
      nodeType: 1,
      matches: (sel: string) =>
        sel
          .split(',')
          .map((s) => s.trim())
          .includes(`.${cls}`),
      querySelector: () => null,
    });

    Object.defineProperty(g, 'MutationObserver', { configurable: true, writable: true, value: FakeMO });
    Object.defineProperty(g, 'ResizeObserver', { configurable: true, writable: true, value: FakeRO });
    Object.defineProperty(g, 'requestAnimationFrame', {
      configurable: true,
      writable: true,
      value: (fn: FrameRequestCallback) => {
        fn(0);
        return 1;
      },
    });
    Object.defineProperty(g, 'cancelAnimationFrame', { configurable: true, writable: true, value: () => undefined });
    Object.defineProperty(g, 'document', {
      configurable: true,
      writable: true,
      value: {
        body: fakeBody,
        documentElement: {
          clientWidth: 1440,
          style: {
            setProperty: (k: string, v: string) => cssVars.set(k, v),
            getPropertyValue: (k: string) => cssVars.get(k) ?? '',
          },
        },
        querySelector: () => null,
        fonts: undefined,
      },
    });
    Object.defineProperty(g, 'window', {
      configurable: true,
      writable: true,
      value: {
        innerWidth: 1440,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => true,
        visualViewport: { addEventListener: () => undefined, removeEventListener: () => undefined },
      },
    });

    const ps = await import('../../src/plaatsing/plaatsing-staat');
    ps.__plaatsReset();
    const cleanup = ps.zoneRef('bovenbalk')(fakeEl as never);
    const voor = ps.bovenRuimte();

    // Симулюємо мутації: спочатку повідомлення про оверлеї сповіщень, потім портал body
    const overlayNodes = [
      maakOverlayNode('mel-ecosysteem-portaal'),
      maakOverlayNode('puls-live-pil'),
      maakOverlayNode('puls-typ-wacht-pil'),
    ];
    let verhoogd = false;
    // Якщо mo спрацює зайвий раз, підмінимо getBoundingClientRect на ширший — правильний код не повинен планувати meet()
    fakeEl.getBoundingClientRect = () =>
      verhoogd
        ? { left: 1090, top: 8, right: 1432, bottom: 84, width: 342, height: 76 }
        : { left: 1290, top: 8, right: 1432, bottom: 54, width: 142, height: 46 };
    verhoogd = true;
    for (const { cb } of moCallbacks) {
      cb(
        [
          {
            type: 'childList',
            addedNodes: overlayNodes as unknown as NodeList,
            removedNodes: [] as unknown as NodeList,
          } as MutationRecord,
        ],
        {} as MutationObserver,
      );
    }
    const na = ps.bovenRuimte();
    deltaReserve = na.reserve - voor.reserve;
    deltaOnder = na.onder - voor.onder;
    plaatsBehaviorOk = voor.reserve === 150 && deltaReserve === 0 && deltaOnder === 0;
    if (typeof cleanup === 'function') cleanup();
    ps.__plaatsReset();
  } finally {
    const herstelProp = (naam: string, d?: PropertyDescriptor) => {
      if (d) Object.defineProperty(g, naam, d);
      else delete g[naam];
    };
    herstelProp('window', prevWin);
    herstelProp('document', prevDoc);
    herstelProp('MutationObserver', prevMo);
    herstelProp('ResizeObserver', prevRo);
    herstelProp('requestAnimationFrame', prevRaf);
    herstelProp('cancelAnimationFrame', prevCaf);
  }

  check(
    '4. volgBovenbalk ігнорує .mel-ecosysteem-portaal, .puls-live-pil і .puls-typ-wacht-pil (Δreserve=0, Δonder=0), а MeldingenPortaal не містить стрибка x=24, y=72',
    plaatsBehaviorOk &&
      plaatsStaatSrc.includes('.mel-ecosysteem-portaal') &&
      plaatsStaatSrc.includes('.puls-live-pil') &&
      plaatsStaatSrc.includes('.puls-typ-wacht-pil') &&
      plaatsStaatSrc.includes('raaktAccountPortaal') &&
      !portaalSrc.includes('togglePil') &&
      !portaalSrc.includes('startVerplaats') &&
      !portaalSrc.includes('g.x === 24 && g.y === 72'),
    JSON.stringify({ plaatsBehaviorOk, deltaReserve, deltaOnder }),
  );

  // 5. Насичення в’юпорта без перекриття дзвіночка (360x640, 768x1024 zijbalk rechts, 1024x768 висока панель)
  const overlaptMetBel = (
    pos: { x: number; y: number; breedte: number; hoogte: number },
    bel: { left: number; top: number; right: number; bottom: number },
  ) => pos.x < bel.right && pos.x + pos.breedte > bel.left && pos.y < bel.bottom && pos.y + pos.hoogte > bel.top;

  const bel360Boven = maakBelRect(310, 12, 36);
  const pos360Boven = berekenPaneelPositieBijBel({
    belRect: bel360Boven,
    paneelMaat: { breedte: 420, hoogte: 620 },
    viewport: { width: 360, height: 640 },
    zone: 'bovenbalk',
  });
  const bel360Stapel = maakBelRect(306, 576, 42);
  const pos360Stapel = berekenPaneelPositieBijBel({
    belRect: bel360Stapel,
    paneelMaat: { breedte: 420, hoogte: 620 },
    viewport: { width: 360, height: 640 },
    zone: 'actiestapel',
  });
  const bel768ZijRechts = maakBelRect(712, 220, 44);
  const pos768ZijRechts = berekenPaneelPositieBijBel({
    belRect: bel768ZijRechts,
    paneelMaat: { breedte: 800, hoogte: 660 },
    viewport: { width: 768, height: 1024 },
    zone: 'zijbalk',
    dock: 'rechts',
  });
  const bel1024TallBoven = maakBelRect(968, 12, 36);
  const pos1024TallBoven = berekenPaneelPositieBijBel({
    belRect: bel1024TallBoven,
    paneelMaat: { breedte: 800, hoogte: 820 },
    viewport: { width: 1024, height: 768 },
    zone: 'bovenbalk',
  });
  const bel1024TallStapel = maakBelRect(960, 700, 48);
  const pos1024TallStapel = berekenPaneelPositieBijBel({
    belRect: bel1024TallStapel,
    paneelMaat: { breedte: 800, hoogte: 820 },
    viewport: { width: 1024, height: 768 },
    zone: 'actiestapel',
  });

  const saturatieParen = [
    { naam: '360-bovenbalk', pos: pos360Boven, bel: bel360Boven, vw: 360, vh: 640 },
    { naam: '360-actiestapel', pos: pos360Stapel, bel: bel360Stapel, vw: 360, vh: 640 },
    { naam: '768-zijbalk-rechts', pos: pos768ZijRechts, bel: bel768ZijRechts, vw: 768, vh: 1024 },
    { naam: '1024-tall-bovenbalk', pos: pos1024TallBoven, bel: bel1024TallBoven, vw: 1024, vh: 768 },
    { naam: '1024-tall-actiestapel', pos: pos1024TallStapel, bel: bel1024TallStapel, vw: 1024, vh: 768 },
  ];
  const saturatieOk = saturatieParen.every(
    ({ pos, bel, vw, vh }) =>
      !overlaptMetBel(pos, bel) &&
      pos.x >= 0 &&
      pos.y >= 0 &&
      pos.x + pos.breedte <= vw &&
      pos.y + pos.hoogte <= vh,
  );
  check(
    '5. При насиченні в’юпорта (360x640, 768x1024 zijbalk rechts, 1024x768 висока панель) панель не перекриває belRect і не виходить за межі екрана',
    saturatieOk,
    JSON.stringify(saturatieParen.map(({ naam, pos, bel }) => ({ naam, overlap: overlaptMetBel(pos, bel), pos }))),
  );

  // 6. Мовна чистота та LF у shared/meldingen-ankering.ts і цьому тестовому файлі
  const ankeringSrc = lees('shared/meldingen-ankering.ts');
  const zelfSrc = lees('tests/eenheid/meldgroep-anchoring.test.ts');
  check(
    '6. Нуль російських літер та виключно LF у shared/meldingen-ankering.ts і тестах прив’язки',
    !VERBODEN_LETTERS.test(ankeringSrc) &&
      !VERBODEN_LETTERS.test(zelfSrc) &&
      !ankeringSrc.includes('\r\n') &&
      !zelfSrc.includes('\r\n'),
  );

  return einde();
}
