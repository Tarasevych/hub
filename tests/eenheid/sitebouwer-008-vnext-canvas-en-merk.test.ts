// SITEBOUWER-009 (Wave 1) — black-box acceptance tests for vNext canvas, breakpoints, auto-stack (<2ms),
// group/ungroup, 6-axis alignment, last-section guard, Brand Design System, masks/animations, Undo 200,
// inline RTE sanitizer, HostDomApplicator composite nodes, <820px CSS rules & self-hosted parity.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  BREAKPOINT_BREEDTE_PX,
  SITEBOUWER_SCHEMA,
  SITEBOUWER_SCHEMA_V2,
  autoStackSectieNaarApparaat,
  degroepeerElementen,
  groepeerElementen,
  layoutVoorApparaat,
  lijnElementenUit,
  normaliseerSiteDocumentV2,
  sectieVoorApparaat,
  stijlVoorApparaat,
  valideerSiteDocument,
  verwijderSectie,
  type SiteDocument,
  type SiteElement,
  type SiteSectie,
} from '../../shared/sitebouwer-model';
import { BRAND_KITS, bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import {
  BRAND_KITS_V2,
  KNOP_ACCORDEONS,
  KNOP_STATEN,
  KNOP_VARIANTEN,
  TYPO_TOKEN_VOLGORDE,
  controleerContrast,
  genereerMerkCssVariabelen,
  losContrastOp,
  maakStandaardMerkSysteem,
  pasTypoCascadeToe,
  werkMerkPrimairKleurBij,
} from '../../shared/sitebouwer-merk';
import {
  AFBEELDING_MASKERS,
  REVEAL_ANIMATIES_V2,
  zoekAfbeeldingMasker,
} from '../../shared/sitebouwer-maskers';
import {
  STANDAARD_MAX_UNDO_STAPPEN,
  doeOngedaan,
  doeOpnieuw,
  duwUndoStap,
  duwUndoStapMetSamenvoeging,
  kanOngedaanMaken,
  kanOpnieuwDoen,
  maakUndoStapel,
} from '../../shared/sitebouwer-undo';
import { saneerInlineHtml } from '../../src/sitebouwer/BouwerTekstBewerker';
import { kanSectieVerwijderen } from '../../src/sitebouwer/BouwerSnelMenu';
import {
  herstelCompositeHostTekst,
  leesCompositeHostTekst,
  magCompositeTekstInlineVervangen,
  magTekstInlineVervangen,
  resetHostOverridesUitDom,
  schrijfCompositeHostTekst,
} from '../../src/sitebouwer/HostDomApplicator';

const WORTEL = process.cwd();
const RU_LETTERS = /[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/;

interface MockNode {
  nodeType: number;
  nodeValue: string | null;
  tagName?: string;
  children: MockNode[];
  childNodes: MockNode[];
  attrs: Record<string, string>;
  textContent: string;
  closest: (sel: string) => MockNode | null;
  hasAttribute: (k: string) => boolean;
  getAttribute: (k: string) => string | null;
  setAttribute: (k: string, v: string) => void;
  removeAttribute: (k: string) => void;
}

function maakMockText(tekst: string): MockNode {
  return {
    nodeType: 3,
    nodeValue: tekst,
    children: [],
    childNodes: [],
    attrs: {},
    get textContent() {
      return this.nodeValue ?? '';
    },
    set textContent(v: string) {
      this.nodeValue = v;
    },
    closest: () => null,
    hasAttribute: () => false,
    getAttribute: () => null,
    setAttribute: () => undefined,
    removeAttribute: () => undefined,
  };
}

function maakMockEl(tag: string, kids: MockNode[] = [], attrs: Record<string, string> = {}): MockNode {
  const node: MockNode = {
    nodeType: 1,
    nodeValue: null,
    tagName: tag.toUpperCase(),
    childNodes: kids,
    attrs: { ...attrs },
    get children() {
      return this.childNodes.filter((c) => c.nodeType === 1);
    },
    get textContent(): string {
      return this.childNodes.map((c) => c.textContent).join('');
    },
    set textContent(v: string) {
      this.childNodes = [maakMockText(v)];
    },
    closest: () => null,
    hasAttribute(k: string) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k);
    },
    getAttribute(k: string) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    },
    setAttribute(k: string, v: string) {
      this.attrs[k] = v;
    },
    removeAttribute(k: string) {
      delete this.attrs[k];
    },
  };
  return node;
}

function verzamelBestandenRecursief(dir: string): string[] {
  const uit: string[] = [];
  for (const naam of readdirSync(dir)) {
    const vol = join(dir, naam);
    if (statSync(vol).isDirectory()) {
      uit.push(...verzamelBestandenRecursief(vol));
    } else {
      uit.push(vol);
    }
  }
  return uit;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-vnext-canvas-en-merk');

  // 1. Schema v1 & v2 dual acceptance + normaliseerSiteDocumentV2 + 'raster' / 'vrij' preservation
  const docV1 = bouwStartSiteDocument({
    siteId: 'site-vnext-1',
    titel: 'Тест vNext',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  docV1.paginas[0].secties.push({
    id: 'sec-raster-test',
    naam: 'Сітка',
    semantiek: 'section',
    indeling: 'raster',
    kolommen: 3,
    maxBreedtePx: 1160,
    minHoogtePx: 200,
    paddingY: 32,
    paddingX: 24,
    gapPx: 16,
    achtergrond: '#ffffff',
    kinderen: [],
  }, {
    id: 'sec-vrij-test',
    naam: 'Вільне полотно',
    semantiek: 'section',
    indeling: 'vrij',
    maxBreedtePx: 1160,
    minHoogtePx: 320,
    paddingY: 32,
    paddingX: 24,
    gapPx: 16,
    achtergrond: '#f8fafc',
    kinderen: [],
  });

  const v1Val = valideerSiteDocument(docV1);
  const docV2 = normaliseerSiteDocumentV2({
    ...docV1,
    paginas: docV1.paginas.map((p, i) => (i === 0 ? {
      ...p,
      overlayRooster: { modus: 'blokken', zichtbaarheid: 'altijd' },
      gidsLijnen: [
        { id: 'g-1', as: 'x', posPx: 120, gelocked: true },
        { id: 'g-2', as: 'y', posPx: 240 },
      ],
    } : p)),
  });
  const v2Val = valideerSiteDocument(docV2);
  const v2Explicit: SiteDocument = { ...docV1, schema: SITEBOUWER_SCHEMA_V2 };
  const v2ExplicitVal = valideerSiteDocument(v2Explicit);

  check(
    'valideerSiteDocument приймає schema 1 і 2, а normaliseerSiteDocumentV2 зберігає raster/vrij, сітки й гіди',
    SITEBOUWER_SCHEMA === 1
      && SITEBOUWER_SCHEMA_V2 === 2
      && v1Val.ok
      && v2Val.ok
      && v2ExplicitVal.ok
      && docV2.schema === 2
      && docV2.paginas[0].secties.some((s) => s.id === 'sec-raster-test' && s.indeling === 'raster')
      && docV2.paginas[0].secties.some((s) => s.id === 'sec-vrij-test' && s.indeling === 'vrij')
      && docV2.paginas[0].overlayRooster?.modus === 'blokken'
      && docV2.paginas[0].overlayRooster?.zichtbaarheid === 'altijd'
      && docV2.paginas[0].gidsLijnen?.length === 2
      && docV2.paginas[0].gidsLijnen?.[0].gelocked === true,
  );

  // 2. 3 Breakpoints Desktop-first delta inheritance + order/gridRijStart + <2ms auto-stack (500 nodes)
  const bpEl: SiteElement = {
    id: 'bp-el-1',
    soort: 'tekst',
    tekst: 'Адаптивний блок',
    stijl: {
      groottePx: 18,
      gridKolomStart: 2,
      gridKolomSpan: 6,
      gridRijStart: 1,
      order: 1,
      breedte: '50%',
      perApparaat: {
        tablet: { groottePx: 16, kolommen: 2 },
        telefoon: { groottePx: 14 },
      },
    },
    layoutByBreakpoint: {
      tablet: { gridKolomSpan: 12, order: 3 },
      telefoon: { gridRijStart: 5, order: 7 },
    },
  };
  const bpPc = layoutVoorApparaat(bpEl, 'computer');
  const bpTab = layoutVoorApparaat(bpEl, 'tablet');
  const bpMob = layoutVoorApparaat(bpEl, 'telefoon');
  const stijlTab = stijlVoorApparaat(bpEl.stijl, 'tablet');
  const stijlMob = stijlVoorApparaat(bpEl.stijl, 'telefoon');

  const secBp: SiteSectie = {
    id: 'sec-bp-1',
    naam: 'Адаптивна секція',
    semantiek: 'section',
    indeling: 'raster',
    kolommen: 4,
    maxBreedtePx: 1160,
    minHoogtePx: 240,
    paddingY: 40,
    paddingX: 32,
    gapPx: 28,
    perApparaat: { tablet: { kolommen: 2 }, telefoon: { kolommen: 1 } },
    layoutByBreakpoint: { tablet: { gapPx: 18 }, telefoon: { gapPx: 12 } },
    kinderen: [
      { id: 'e-b', soort: 'tekst', tekst: 'Другий візуально', stijl: { groottePx: 11, gridRijStart: 2, gridKolomStart: 1 } },
      { id: 'e-a', soort: 'kop', niveau: 2, tekst: 'Перший візуально', stijl: { groottePx: 28, gridRijStart: 1, gridKolomStart: 2 } },
      { id: 'e-c', soort: 'tekst', tekst: 'Третій візуально', stijl: { groottePx: 16, gridRijStart: 2, gridKolomStart: 3 } },
    ],
    achtergrond: '#ffffff',
  };
  const secMobView = sectieVoorApparaat(secBp, 'telefoon');
  const gestapeldMob = autoStackSectieNaarApparaat(secBp, 'telefoon');
  const gestapeldTab = autoStackSectieNaarApparaat(secBp, 'tablet');

  // Benchmark autoStackSectieNaarApparaat on 500 elements (< 2ms)
  const groteSectie: SiteSectie = {
    ...secBp,
    id: 'sec-bench-500',
    kinderen: Array.from({ length: 500 }, (_, i) => ({
      id: `bench-el-${i}`,
      soort: i % 5 === 0 ? 'kop' : 'tekst',
      tekst: `Елемент ${i}`,
      stijl: {
        groottePx: i % 5 === 0 ? 28 : 13,
        gridRijStart: ((499 - i) / 4 | 0) + 1,
        gridKolomStart: (i % 4) + 1,
      },
    })),
  };
  // Warmup JIT before timing, then measure median across 5 runs
  for (let w = 0; w < 10; w++) {
    autoStackSectieNaarApparaat(groteSectie, 'telefoon');
    autoStackSectieNaarApparaat(groteSectie, 'tablet');
  }
  const mobTijden: number[] = [];
  const tabTijden: number[] = [];
  let benchMob = autoStackSectieNaarApparaat(groteSectie, 'telefoon');
  let benchTab = autoStackSectieNaarApparaat(groteSectie, 'tablet');
  for (let r = 0; r < 5; r++) {
    const t0 = performance.now();
    benchMob = autoStackSectieNaarApparaat(groteSectie, 'telefoon');
    mobTijden.push(performance.now() - t0);
    const t1 = performance.now();
    benchTab = autoStackSectieNaarApparaat(groteSectie, 'tablet');
    tabTijden.push(performance.now() - t1);
  }
  const mediaan = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const benchMobMs = mediaan(mobTijden);
  const benchTabMs = mediaan(tabTijden);

  check(
    '3 брейкпоінти (1280/768/390) наслідують дельти Desktop-first + order/gridRijStart',
    BREAKPOINT_BREEDTE_PX.computer === 1280
      && BREAKPOINT_BREEDTE_PX.tablet === 768
      && BREAKPOINT_BREEDTE_PX.telefoon === 390
      && bpPc.gridKolomSpan === 6
      && bpPc.order === 1
      && bpTab.gridKolomStart === 2
      && bpTab.gridKolomSpan === 12
      && bpTab.order === 3
      && bpMob.gridKolomSpan === 12
      && bpMob.gridRijStart === 5
      && bpMob.order === 7
      && stijlTab.groottePx === 16
      && stijlMob.groottePx === 14
      && secMobView.gapPx === 12
      && secMobView.kolommen === 1,
  );

  check(
    'autoStackSectieNaarApparaat детермінований, піднімає шрифт до >=14px та обробляє 500 вузлів < 2ms',
    gestapeldMob.perApparaat?.telefoon?.kolommen === 1
      && gestapeldTab.perApparaat?.tablet?.kolommen === 2
      && gestapeldMob.kinderen.map((k) => k.id).join(',') === 'e-a,e-b,e-c'
      && gestapeldMob.kinderen[0].layoutByBreakpoint?.telefoon?.order === 1
      && gestapeldMob.kinderen[1].layoutByBreakpoint?.telefoon?.gridRijStart === 2
      && (gestapeldMob.kinderen[1].stijl.perApparaat?.telefoon?.groottePx ?? 0) >= 14
      && benchMob.kinderen.length === 500
      && benchTab.kinderen.length === 500
      && benchMobMs < 2
      && benchTabMs < 2,
    `mob=${benchMobMs.toFixed(3)}ms, tab=${benchTabMs.toFixed(3)}ms`,
  );

  // 3. groepeerElementen / degroepeerElementen round-trip + lijnElementenUit (6 axes + verdeelX/Y)
  const vrijSectie: SiteSectie = {
    id: 'sec-vrij-ops',
    naam: 'Групування і вирівнювання',
    semantiek: 'section',
    indeling: 'vrij',
    maxBreedtePx: 1140,
    minHoogtePx: 400,
    paddingY: 20,
    paddingX: 20,
    gapPx: 12,
    achtergrond: '#ffffff',
    kinderen: [
      { id: 'el-1', soort: 'vorm', tekst: 'A', stijl: { x: 40, y: 60, w: 100, minHoogte: 40 } },
      { id: 'el-2', soort: 'vorm', tekst: 'B', stijl: { x: 240, y: 120, w: 120, minHoogte: 80 } },
      { id: 'el-3', soort: 'vorm', tekst: 'C', stijl: { x: 500, y: 260, w: 80, minHoogte: 40 } },
    ],
  };

  const gegroepeerd = groepeerElementen([vrijSectie], 'sec-vrij-ops', ['el-1', 'el-2']);
  const containerEl = gegroepeerd[0].kinderen.find((k) => k.soort === 'container');
  const hersteldNaGroep = containerEl ? degroepeerElementen(gegroepeerd, containerEl.id) : [];

  const checkUitlijning = (as: Parameters<typeof lijnElementenUit>[3]) =>
    lijnElementenUit([vrijSectie], 'sec-vrij-ops', ['el-1', 'el-2', 'el-3'], as)[0].kinderen;

  const uLinks = checkUitlijning('links');
  const uMiddenX = checkUitlijning('middenX');
  const uRechts = checkUitlijning('rechts');
  const uBoven = checkUitlijning('boven');
  const uMiddenY = checkUitlijning('middenY');
  const uOnder = checkUitlijning('onder');
  const uVerdeelX = checkUitlijning('verdeelX');
  const uVerdeelY = checkUitlijning('verdeelY');
  const uEnkelMiddenX = lijnElementenUit([vrijSectie], 'sec-vrij-ops', ['el-1'], 'middenX')[0].kinderen;

  // minX=40, maxX=580 (middenX=310), minY=60, maxY=300 (middenY=180)
  // verdeelX: span=540, totalW=300 -> gat=120 -> x: 40, 260, 500
  // verdeelY: span=240, totalH=160 -> gat=40 -> y: 60, 140, 260
  check(
    'groepeerElementen / degroepeerElementen зберігає ID, порядок і координати у round-trip',
    Boolean(containerEl)
      && containerEl?.kinderen?.length === 2
      && containerEl?.kinderen?.[0].stijl.x === 0
      && containerEl?.kinderen?.[1].stijl.x === 200
      && gegroepeerd[0].kinderen.length === 2
      && hersteldNaGroep[0].kinderen.map((k) => k.id).join(',') === 'el-1,el-2,el-3'
      && hersteldNaGroep[0].kinderen[0].stijl.x === 40
      && hersteldNaGroep[0].kinderen[1].stijl.y === 120,
  );

  check(
    'lijnElementenUit коректно обчислює всі 6 осей вирівнювання + verdeelX / verdeelY',
    uLinks.every((k) => k.stijl.x === 40 && k.stijl.tekstUitlijning === 'left')
      && uMiddenX[0].stijl.x === 260 && uMiddenX[1].stijl.x === 250 && uMiddenX[2].stijl.x === 270
      && uRechts[0].stijl.x === 480 && uRechts[1].stijl.x === 460 && uRechts[2].stijl.x === 500
      && uBoven.every((k) => k.stijl.y === 60)
      && uMiddenY[0].stijl.y === 160 && uMiddenY[1].stijl.y === 140 && uMiddenY[2].stijl.y === 160
      && uOnder[0].stijl.y === 260 && uOnder[1].stijl.y === 220 && uOnder[2].stijl.y === 260
      && uVerdeelX[0].stijl.x === 40 && uVerdeelX[1].stijl.x === 260 && uVerdeelX[2].stijl.x === 500
      && uVerdeelY[0].stijl.y === 60 && uVerdeelY[1].stijl.y === 140 && uVerdeelY[2].stijl.y === 260
      && uEnkelMiddenX[0].stijl.x === Math.round((1140 - 100) / 2),
  );

  // 4. Last-section deletion guard (min 1 section)
  const snelMenuSrc = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerSnelMenu.tsx'), 'utf8');
  const canvasSrc = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerCanvas.tsx'), 'utf8');
  const tweeSecties = [vrijSectie, secBp];
  const eenSectieOver = verwijderSectie(tweeSecties, 'sec-bp-1');
  check(
    'захист від видалення останнього розділу: BouwerSnelMenu.kanSectieVerwijderen і BouwerCanvas блокують видалення при <= 1 секції',
    eenSectieOver.length === 1
      && kanSectieVerwijderen(2) === true
      && kanSectieVerwijderen(1) === false
      && kanSectieVerwijderen(0) === false
      && snelMenuSrc.includes('disabled={!magSectieWeg}')
      && snelMenuSrc.includes('magSectieWeg && sluitEn(() => onVerwijderSectie(sectieId))')
      && canvasSrc.includes('disabled={actiefPagina.secties.length <= 1}'),
  );

  // 5. MerkOntwerpSysteem: 2 primary + 3 shades w/ lock preservation, contrast + auto-fix, 9 typo tokens, 3x4x6 buttons
  let merk = maakStandaardMerkSysteem();
  merk = {
    ...merk,
    primair: [
      {
        basisHex: merk.primair[0].basisHex,
        tinten: [
          merk.primair[0].tinten[0],
          { hex: '#123456', vergrendeld: true },
          merk.primair[0].tinten[2],
        ],
      },
      merk.primair[1],
    ],
  };
  const merkBijgewerkt = werkMerkPrimairKleurBij(merk, 0, '#dc2626');
  const contrastLaag = controleerContrast('#94a3b8', '#ffffff');
  const contrastHoog = controleerContrast('#000000', '#ffffff');
  const opgelostLicht = losContrastOp('#94a3b8', '#ffffff', 4.5);
  const opgelostDonker = losContrastOp('#334155', '#0f172a', 4.5);

  // 9 Typography tokens cascade + lokaleTypoOverschrijving protection
  const typoDocBase: SiteDocument = {
    ...docV2,
    site: {
      ...docV2.site,
      merkSysteem: {
        ...merkBijgewerkt,
        typografie: {
          ...merkBijgewerkt.typografie,
          H1: { ...merkBijgewerkt.typografie.H1, lettertype: 'Georgia, serif', groottePx: 54 },
          H2: { ...merkBijgewerkt.typografie.H2, lettertype: 'Verdana, sans-serif', groottePx: 38 },
          H3: { ...merkBijgewerkt.typografie.H3, groottePx: 30 },
          H4: { ...merkBijgewerkt.typografie.H4, groottePx: 24 },
          H5: { ...merkBijgewerkt.typografie.H5, groottePx: 19 },
          H6: { ...merkBijgewerkt.typografie.H6, groottePx: 15 },
          P1: { ...merkBijgewerkt.typografie.P1, groottePx: 20 },
          P2: { ...merkBijgewerkt.typografie.P2, groottePx: 17 },
          P3: { ...merkBijgewerkt.typografie.P3, groottePx: 14 },
        },
      },
    },
    paginas: [
      {
        ...docV2.paginas[0],
        secties: [
          {
            ...vrijSectie,
            kinderen: [
              ...TYPO_TOKEN_VOLGORDE.map((tok): SiteElement => (
                tok.startsWith('H')
                  ? { id: `t-${tok}`, soort: 'kop', niveau: Number(tok.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6, tekst: tok, stijl: { typoToken: tok } }
                  : { id: `t-${tok}`, soort: 'tekst', tekst: tok, stijl: { typoToken: tok } }
              )),
              {
                id: 't-H2-lokaal',
                soort: 'kop',
                niveau: 2,
                tekst: 'Локальний H2',
                stijl: { typoToken: 'H2', lokaleTypoOverschrijving: true, groottePx: 44, lettertype: 'Courier New' },
              },
            ],
          },
        ],
      },
    ],
  };
  let typoDocNa = typoDocBase;
  for (const tok of TYPO_TOKEN_VOLGORDE) {
    typoDocNa = pasTypoCascadeToe(typoDocNa, tok);
  }
  const typoKinderen = typoDocNa.paginas[0].secties[0].kinderen;
  const h2Globaal = typoKinderen.find((k) => k.id === 't-H2');
  const h2Lokaal = typoKinderen.find((k) => k.id === 't-H2-lokaal');
  const p1Globaal = typoKinderen.find((k) => k.id === 't-P1');
  const merkCss = genereerMerkCssVariabelen(merkBijgewerkt);

  const knoppenCompleet = KNOP_VARIANTEN.length === 3
    && KNOP_STATEN.length === 4
    && KNOP_ACCORDEONS.length === 6
    && KNOP_VARIANTEN.every((v) =>
      KNOP_STATEN.every((st) =>
        KNOP_ACCORDEONS.every((acc) => typeof merkBijgewerkt.knoppen[v][st][acc] === 'object')));

  check(
    'Бренд: 2 основні × 3 відтінки з блокуванням, WCAG contrast + auto-fix, 9 токенів типографіки, 3×4×6 кнопок',
    BRAND_KITS_V2.length >= 6
      && merkBijgewerkt.primair.length === 2
      && merkBijgewerkt.primair[0].basisHex === '#dc2626'
      && merkBijgewerkt.primair[0].tinten.length === 3
      && merkBijgewerkt.primair[0].tinten[1].vergrendeld === true
      && merkBijgewerkt.primair[0].tinten[1].hex === '#123456'
      && merkBijgewerkt.primair[0].tinten[0].hex !== merk.primair[0].tinten[0].hex
      && !contrastLaag.aaNormaal
      && contrastHoog.aaaNormaal
      && controleerContrast(opgelostLicht, '#ffffff').ratio >= 4.5
      && controleerContrast(opgelostDonker, '#0f172a').ratio >= 4.5
      && TYPO_TOKEN_VOLGORDE.length === 9
      && h2Globaal?.stijl.groottePx === 38
      && h2Globaal?.stijl.lettertype === 'Verdana, sans-serif'
      && p1Globaal?.stijl.groottePx === 20
      && h2LobaalCheck(h2Lokaal)
      && knoppenCompleet
      && !merkCss.includes('!important')
      && merkCss.includes('.sb-knop-primair:hover')
      && merkCss.includes('.sb-knop-secundair:active')
      && merkCss.includes('.sb-knop-extra:disabled'),
  );

  // 6. Masks >= 43, Animations >= 20, UndoStapel 200-step cap, saneerInlineHtml
  const maskerIds = new Set(AFBEELDING_MASKERS.map((m) => m.id));
  const animIds = new Set(REVEAL_ANIMATIES_V2.map((a) => a.id));

  let undoStapel = maakUndoStapel<number>();
  for (let i = 0; i < 205; i++) {
    undoStapel = duwUndoStap(undoStapel, { label: `stap-${i}`, bron: 'handmatig', voor: i, na: i + 1 });
  }
  const u1 = doeOngedaan(undoStapel);
  const r1 = doeOpnieuw(u1.stapel);
  let samengevoegd = maakUndoStapel<string>();
  samengevoegd = duwUndoStapMetSamenvoeging(samengevoegd, { label: 't1', bron: 'handmatig', voor: 'a', na: 'ab', samenvoegSleutel: 'k1' });
  samengevoegd = duwUndoStapMetSamenvoeging(samengevoegd, { label: 't2', bron: 'handmatig', voor: 'ab', na: 'abc', samenvoegSleutel: 'k1' });

  const vuileHtml = [
    '<blockquote dir="rtl">Цитата дня</blockquote>',
    '<script>alert(1)</script>',
    '<p onclick="alert(1)">Текст</p>',
    '<a href="javascript:alert(1)" target="_blank">Зло</a>',
    '<a href="https://example.com" target="_blank">Добре</a>',
    '<span style="color: #0f766e; background: url(javascript:alert(1))">Колір</span>',
  ].join('');
  const schoneHtml = saneerInlineHtml(vuileHtml);

  check(
    'AFBEELDING_MASKERS >= 43, REVEAL_ANIMATIES_V2 >= 20, UndoStapel (200 кроків), saneerInlineHtml',
    AFBEELDING_MASKERS.length >= 43
      && maskerIds.size === AFBEELDING_MASKERS.length
      && Boolean(zoekAfbeeldingMasker('cirkel'))
      && Boolean(zoekAfbeeldingMasker('boog-kader'))
      && REVEAL_ANIMATIES_V2.length >= 20
      && animIds.size === REVEAL_ANIMATIES_V2.length
      && STANDAARD_MAX_UNDO_STAPPEN === 200
      && undoStapel.verleden.length === 200
      && undoStapel.verleden[0].voor === 5
      && kanOngedaanMaken(undoStapel)
      && u1.hersteld === 204
      && kanOpnieuwDoen(u1.stapel)
      && r1.hersteld === 205
      && samengevoegd.verleden.length === 1
      && samengevoegd.verleden[0].voor === 'a'
      && samengevoegd.verleden[0].na === 'abc'
      && schoneHtml.includes('<blockquote dir="rtl">Цитата дня</blockquote>')
      && !schoneHtml.includes('<script')
      && !schoneHtml.includes('onclick')
      && !schoneHtml.includes('javascript:')
      && schoneHtml.includes('href="#"')
      && schoneHtml.includes('href="https://example.com" target="_blank" rel="noopener noreferrer"')
      && schoneHtml.includes('color: #0f766e'),
  );

  // 7. HostDomApplicator composite headings/buttons + reset + <820px CSS rules
  const h1Badge = maakMockEl('span', [maakMockText('NEW')]);
  const h1PrimairText = maakMockText(' Початковий заголовок ');
  const compH1 = maakMockEl('h1', [h1Badge, h1PrimairText]);

  const svgIcon = maakMockEl('svg', [maakMockEl('path')]);
  const btnSpanText = maakMockText('Зберегти зміни');
  const btnSpan = maakMockEl('span', [btnSpanText]);
  const compBtn = maakMockEl('button', [svgIcon, btnSpan]);

  const metDiv = maakMockEl('h2', [maakMockEl('div', [maakMockText('Блок')]), maakMockText('Заголовок')]);
  const metLink = maakMockEl('h2', [maakMockEl('a', [maakMockText('Лінк')]), maakMockText('Заголовок')]);

  const leesH1Voor = leesCompositeHostTekst(compH1 as unknown as HTMLElement);
  const leesBtnVoor = leesCompositeHostTekst(compBtn as unknown as HTMLElement);
  const schrijfH1Ok = schrijfCompositeHostTekst(compH1 as unknown as HTMLElement, ' Оновлений заголовок ');
  const schrijfBtnOk = schrijfCompositeHostTekst(compBtn as unknown as HTMLElement, 'Готово');
  const schrijfDivAfgewezen = schrijfCompositeHostTekst(metDiv as unknown as HTMLElement, 'Ні');

  const h1NaPatch = h1PrimairText.nodeValue;
  const h1BadgeNaPatch = h1Badge.textContent;
  const btnNaPatch = btnSpanText.nodeValue;

  const mockRoot = {
    querySelectorAll: () => [compH1, compBtn],
  } as unknown as ParentNode;
  const resetAantal = resetHostOverridesUitDom(mockRoot);
  const herstelDubbel = herstelCompositeHostTekst(compH1 as unknown as HTMLElement);

  const canvasCss = readFileSync(join(WORTEL, 'src/sitebouwer/sitebouwer-canvas.css'), 'utf8');
  const hostCss = readFileSync(join(WORTEL, 'src/sitebouwer/host-editor.css'), 'utf8');
  const alleSrcBestanden = readdirSync(join(WORTEL, 'src/sitebouwer'));
  let srcVerbodenCss = false;
  for (const naam of alleSrcBestanden) {
    const inhoud = readFileSync(join(WORTEL, 'src/sitebouwer', naam), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    if (/!important/i.test(inhoud) || /position\s*:\s*fixed\b/i.test(inhoud) || /(?:^|[\s;{])zoom\s*:/i.test(inhoud)) {
      srcVerbodenCss = true;
    }
  }

  check(
    'HostDomApplicator обробляє композитні h1/button без ламання span/svg, відхиляє div/a і чисто відновлює nodeValue',
    magTekstInlineVervangen(compH1 as unknown as HTMLElement) === false
      && magCompositeTekstInlineVervangen(compH1 as unknown as HTMLElement) === true
      && leesH1Voor === 'Початковий заголовок'
      && leesBtnVoor === 'Зберегти зміни'
      && magTekstInlineVervangen(compBtn as unknown as HTMLElement) === false
      && magCompositeTekstInlineVervangen(compBtn as unknown as HTMLElement) === true
      && magCompositeTekstInlineVervangen(metDiv as unknown as HTMLElement) === false
      && magCompositeTekstInlineVervangen(metLink as unknown as HTMLElement) === false
      && schrijfH1Ok === true
      && schrijfBtnOk === true
      && schrijfDivAfgewezen === false
      && h1NaPatch === ' Оновлений заголовок '
      && h1BadgeNaPatch === 'NEW'
      && btnNaPatch === 'Готово'
      && compBtn.children[0].tagName === 'SVG'
      && resetAantal === 2
      && !herstelDubbel
      && h1PrimairText.nodeValue === ' Початковий заголовок '
      && btnSpanText.nodeValue === 'Зберегти зміни'
      && !compH1.hasAttribute('data-sb-orig-tekst')
      && !compBtn.hasAttribute('data-sb-orig-tekst'),
  );

  check(
    'CSS < 820px у sitebouwer-canvas.css і host-editor.css без position: fixed, !important, zoom:',
    !srcVerbodenCss
      && canvasCss.includes('@media (max-width: 820px)')
      && hostCss.includes('@media (max-width: 820px)')
      && canvasCss.includes('container-type: inline-size;')
      && canvasCss.includes('--scaling-factor: 1cqw;')
      && canvasCss.includes('overflow-wrap: break-word;')
      && canvasCss.includes('overflow-x: clip;')
      && canvasCss.includes('position: absolute;')
      && hostCss.includes('position: absolute;'),
  );

  // 8. deploy/selfhosted/* zero hardcoded tarasevych.com & RestrictSUIDSGID=no, strict LF, zero Russian letters
  const selfhostedBestanden = verzamelBestandenRecursief(join(WORTEL, 'deploy/selfhosted'));
  const wave1Bestanden = [
    ...selfhostedBestanden,
    join(WORTEL, 'docs/sitebouwer/TRACEABILITY-SB-VNEXT.md'),
    join(WORTEL, 'shared/sitebouwer-model.ts'),
    join(WORTEL, 'shared/sitebouwer-merk.ts'),
    join(WORTEL, 'shared/sitebouwer-maskers.ts'),
    join(WORTEL, 'shared/sitebouwer-undo.ts'),
    join(WORTEL, 'src/sitebouwer/BouwerActieBalk.tsx'),
    join(WORTEL, 'src/sitebouwer/BouwerCanvas.tsx'),
    join(WORTEL, 'src/sitebouwer/BouwerInspecteur.tsx'),
    join(WORTEL, 'src/sitebouwer/BouwerMerkPaneel.tsx'),
    join(WORTEL, 'src/sitebouwer/BouwerSnelMenu.tsx'),
    join(WORTEL, 'src/sitebouwer/BouwerTekstBewerker.tsx'),
    join(WORTEL, 'src/sitebouwer/HostDomApplicator.ts'),
    join(WORTEL, 'src/sitebouwer/HostEditorShell.tsx'),
    join(WORTEL, 'src/sitebouwer/HostSectieSlot.tsx'),
    join(WORTEL, 'src/sitebouwer/host-editor.css'),
    join(WORTEL, 'src/sitebouwer/sitebouwer-canvas.css'),
    join(WORTEL, 'tests/eenheid/sitebouwer-008-vnext-canvas-en-merk.test.ts'),
  ];
  const ruBestanden = [
    ...wave1Bestanden,
    ...alleSrcBestanden.map((n) => join(WORTEL, 'src/sitebouwer', n)),
  ];

  const metTarasevych = selfhostedBestanden.filter((p) => /tarasevych\.com/i.test(readFileSync(p, 'utf8')));
  const systemdUnit = readFileSync(join(WORTEL, 'deploy/selfhosted/systemd/mijn-ruimte.service'), 'utf8');
  const metCrlf = wave1Bestanden.filter((p) => readFileSync(p, 'utf8').includes('\r\n'));
  const metRu = ruBestanden.filter((p) => RU_LETTERS.test(readFileSync(p, 'utf8')));

  const systemdNonComment = systemdUnit.split('\n').filter((l) => !/^\s*[#;]/.test(l)).join('\n');

  check(
    'deploy/selfhosted/* не містить tarasevych.com, має RestrictSUIDSGID=no, суворий LF і 0 російських літер',
    selfhostedBestanden.length >= 5
      && metTarasevych.length === 0
      && /^\s*RestrictSUIDSGID=no\b/m.test(systemdNonComment)
      && !/^\s*RestrictSUIDSGID=yes\b/m.test(systemdNonComment)
      && metCrlf.length === 0
      && metRu.length === 0,
    [
      metTarasevych.length ? `tarasevych: ${metTarasevych.join(', ')}` : '',
      metCrlf.length ? `CRLF: ${metCrlf.join(', ')}` : '',
      metRu.length ? `RU: ${metRu.join(', ')}` : '',
    ].filter(Boolean).join('; '),
  );

  return einde();
}

function h2LobaalCheck(el: SiteElement | undefined): boolean {
  return Boolean(
    el
    && el.stijl.lokaleTypoOverschrijving === true
    && el.stijl.groottePx === 44
    && el.stijl.lettertype === 'Courier New',
  );
}
