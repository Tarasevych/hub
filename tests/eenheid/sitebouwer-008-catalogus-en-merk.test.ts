// SITEBOUWER-008 (Трек 3) — комплексна перевірка 45 SVG-масок, 18 векторів, 16 категорій елементів (26 типів),
// 15 категорій розділів (вкл. Sticky Scroll Cards), 22+ анімацій і Scroll Effects, панелі бренду (WCAG, 9 токенів, пресети),
// шухляди каталогу, багатих віджетів полотна, конструктора кнопок (4 стани × 6 акордеонів) і числового інспектора.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import {
  SITE_ELEMENT_SOORTEN,
  valideerPagina,
  valideerSiteDocument,
  type SiteElement,
} from '../../shared/sitebouwer-model';
import {
  BRAND_KITS,
  SECTIE_SJABLONEN,
  SITE_SJABLONEN,
  bouwStartSiteDocument,
  maakNieuwElement,
  maakSectieVanSjabloon,
  themaVoor,
} from '../../shared/sitebouwer-sjablonen';
import {
  ANIMATIE_SOORTEN,
  SCROLL_EFFECT_SOORTEN,
  bepaalScrollZichtbaarheid,
  bouwAnimatiesCss,
  bouwScrollEffectenCss,
  maakScrollObserverOpties,
  normaliseerAnimatie,
} from '../../shared/sitebouwer-animaties';
import {
  AFBEELDING_MASKERS,
  ANIMATIE_UITGEBREID_PRESETS,
  ELEMENT_CATALOGUS_ITEMS,
  ELEMENT_CATEGORIEEN,
  SCROLL_EFFECT_PRESETS,
  SECTIE_CATEGORIEEN,
  VORM_VECTOR_BIBLIOTHEEK,
  bouwMaskerClipPathSvg,
  maakNormalizedClipPathD,
  zoekInElementCatalogus,
} from '../../shared/sitebouwer-maskers-en-catalogus';
import {
  losRoosterItemOp,
  zetRoosterItemDeltaVoorApparaat,
} from '../../shared/sitebouwer-rooster';
import BouwerMerkPaneel from '../../src/sitebouwer/BouwerMerkPaneel';
import BouwerElementenCatalogus, { maakElementUitCatalogus } from '../../src/sitebouwer/BouwerElementenCatalogus';
import {
  BouwerRijkOnderdeel,
  RijkLightboxWeergave,
  berekenAfbeeldingWeergaveStijl,
  parseerLottieJsonVeilig,
  parseerOsmCoordinaten,
  zoekInSiteInhoud,
} from '../../src/sitebouwer/BouwerRijkeOnderdelen';
import BouwerInspecteur from '../../src/sitebouwer/BouwerInspecteur';
import BouwerAnimatieEnLightboxPaneel from '../../src/sitebouwer/BouwerAnimatieEnLightboxPaneel';

const WORTEL = process.cwd();
const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-catalogus-en-merk');

  // 1. 45 унікальних векторних SVG-масок зображень та 18 перефарбовуваних SVG-фігур
  const uniekeMaskerIds = new Set(AFBEELDING_MASKERS.map((m) => m.id));
  const uniekeMaskerPaden = new Set(AFBEELDING_MASKERS.map((m) => m.pathD));
  const vereisteMaskers = ['cirkel', 'ovaal-verticaal', 'boog-klassiek', 'zeshoek', 'golf-boven', 'wolk', 'ster-5', 'hart', 'schild', 'druppel', 'bloemblad', 'diagonaal-links'];
  const alleMaskersGeldig = AFBEELDING_MASKERS.length === 45
    && uniekeMaskerIds.size === 45
    && uniekeMaskerPaden.size === 45
    && vereisteMaskers.every((id) => uniekeMaskerIds.has(id))
    && AFBEELDING_MASKERS.every((m) => m.pathD.startsWith('M') && m.pathD.endsWith('Z') && m.naam.uk && m.naam.nl);
  const clipSvg = bouwMaskerClipPathSvg('boog-klassiek', 'test-boog');
  const normPad = maakNormalizedClipPathD('M0,50 L100,100 Z');

  check(
    '45 унікальних SVG-масок зображень і валідні clipPath-перетворення 0..1',
    alleMaskersGeldig
      && clipSvg.includes('<clipPath id="test-boog" clipPathUnits="objectBoundingBox">')
      && normPad === 'M0,0.5 L1,1 Z',
  );

  check(
    'VORM_VECTOR_BIBLIOTHEEK містить >= 16 чистих перефарбовуваних SVG-фігур',
    VORM_VECTOR_BIBLIOTHEEK.length >= 16
      && VORM_VECTOR_BIBLIOTHEEK.every((v) => v.paden.length >= 1 && v.paden.some((p) => p.fillMode === 'currentColor' || p.strokeMode === 'currentColor')),
  );

  // 2. Повна матриця 16 категорій елементів (всі 26 видів) та 15 категорій розділів
  const catalogusSoorten = new Set(ELEMENT_CATALOGUS_ITEMS.map((i) => i.soort));
  const alle26InCatalogus = SITE_ELEMENT_SOORTEN.every((s) => catalogusSoorten.has(s));
  const zoekUk = zoekInElementCatalogus('маска');
  const zoekNl = zoekInElementCatalogus('masker');
  const zoekOsm = zoekInElementCatalogus('OpenStreetMap');

  const verwachte15SectieCats = [
    'hero', 'over-ons', 'diensten', 'aanbod', 'portfolio', 'ervaringen', 'team',
    'tarieven', 'faq', 'evenementen', 'contact', 'blog', 'sticky-kaarten', 'kopbalk', 'voetbalk',
  ];
  const sjabloonCats = new Set(SECTIE_SJABLONEN.map((s) => s.categorie));
  const stickySjabloon = SECTIE_SJABLONEN.find((s) => s.categorie === 'sticky-kaarten');

  check(
    '16 категорій елементів (всі 26 SiteElementSoort) і 15 категорій розділів (вкл. Sticky Scroll Cards) + пошук uk/nl',
    ELEMENT_CATEGORIEEN.length === 16
      && alle26InCatalogus
      && zoekUk.length >= 1
      && zoekNl.length >= 1
      && zoekOsm.some((x) => x.soort === 'kaart-osm')
      && SECTIE_CATEGORIEEN.length === 15
      && verwachte15SectieCats.every((c) => sjabloonCats.has(c as never))
      && Boolean(stickySjabloon),
  );

  // 3. maakNieuwElement для всіх 26 видів та валідація всіх секцій шаблонів
  const basisDoc = bouwStartSiteDocument({
    id: 'site-track3',
    titel: 'Студія Тест',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  const thema = themaVoor(BRAND_KITS[0].merkId);

  let alle26Valide = true;
  for (const taal of ['uk', 'nl'] as const) {
    const alleElementen = SITE_ELEMENT_SOORTEN.map((soort) => maakNieuwElement(soort, taal, thema));
    const testPag = {
      ...basisDoc.paginas[0],
      secties: [
        { ...basisDoc.paginas[0].secties[0], kinderen: alleElementen },
        ...SECTIE_SJABLONEN.map((s) => maakSectieVanSjabloon(s.id, taal, thema)),
      ],
    };
    const res = valideerPagina(testPag);
    if (!res.ok) {
      console.error('Fout bij validatie voor taal', taal, res.fouten);
      alle26Valide = false;
    }
  }
  check(
    'усі 26 видів maakNieuwElement і всі секційні шаблони (uk/nl) проходять valideerPagina',
    alle26Valide && valideerSiteDocument(basisDoc).ok && BRAND_KITS.length === 6 && SITE_SJABLONEN.length >= 12,
  );

  // 4. 22+ анімацій появи та Scroll Effects (без зависання при швидкій прокрутці, з prefers-reduced-motion)
  const actieveAnimaties = ANIMATIE_SOORTEN.filter((s) => s !== 'geen');
  const animCss = bouwAnimatiesCss([
    { selector: '.sb-el-flip', animatie: { soort: 'flip-x', duurMs: 650, vertragingMs: 50, trigger: 'scroll' } },
    { selector: '.sb-el-veer', animatie: { soort: 'veer-op', duurMs: 620, vertragingMs: 0, scrollEffect: { soort: 'sticky-kaart' } } },
  ]);
  const scrollCss = bouwScrollEffectenCss();
  const obsOpties = maakScrollObserverOpties({ soort: 'reveal-zichtbaar', drempel: 0.15 });
  const zichtbaarheid = bepaalScrollZichtbaarheid(
    [
      { id: 'boven-scherm', top: -250, isIntersecting: false },
      { id: 'in-beeld', top: 320, isIntersecting: true },
      { id: 'onder-scherm', top: 1800, isIntersecting: false },
    ],
    900,
  );

  check(
    '22 анімації появи + Scroll Effects (IntersectionObserver) без !important і без зависання при швидкому скролі',
    ANIMATIE_UITGEBREID_PRESETS.length === 22
      && actieveAnimaties.length >= 22
      && SCROLL_EFFECT_PRESETS.length >= 8
      && SCROLL_EFFECT_SOORTEN.length >= 8
      && normaliseerAnimatie({ soort: 'pop-elastic', duurMs: 500, vertragingMs: 0 }).soort === 'pop-elastic'
      && animCss.includes('@keyframes sb-flip-x')
      && animCss.includes('@keyframes sb-pop-elastic')
      && animCss.includes('@media (prefers-reduced-motion: reduce)')
      && !animCss.includes('!important')
      && scrollCss.includes('.sb-scroll-sticky')
      && !scrollCss.includes('!important')
      && obsOpties.threshold.includes(0)
      && zichtbaarheid['boven-scherm'] === true
      && zichtbaarheid['in-beeld'] === true
      && zichtbaarheid['onder-scherm'] === false,
  );

  // 5. Чисті обчислення віджетів: кадрування 78x305, Lottie JSON, OpenStreetMap, пошук по сайту, порядок колонок Tablet/Mobile
  const stijlCover78x305 = berekenAfbeeldingWeergaveStijl('vullen', { x: 25, y: 75 }, 'url(#m1)');
  const stijlProp78x305 = berekenAfbeeldingWeergaveStijl('proportioneel', { x: 50, y: 50 });
  const lottieValid = parseerLottieJsonVeilig('{"w":200,"h":200,"fr":60,"ip":0,"op":120,"layers":[{"ty":4}]}');
  const osmParsed = parseerOsmCoordinaten('50.4501, 30.5234 · 14 · Київ');
  const siteZoekRes = zoekInSiteInhoud('сайт', basisDoc.paginas);

  let rItem = zetRoosterItemDeltaVoorApparaat({ kolomStart: 1, kolomSpan: 1, volgorde: 1 }, 'tablet', { volgorde: 2, handmatigAangepast: true });
  rItem = zetRoosterItemDeltaVoorApparaat(rItem, 'telefoon', { volgorde: -1, handmatigAangepast: true });

  check(
    'режими зображень (без сплющування при 78x305), Lottie JSON, OSM без API-ключів, пошук та інверсія колонок Tablet/Mobile',
    stijlCover78x305.objectFit === 'cover'
      && stijlCover78x305.objectPosition === '25% 75%'
      && stijlProp78x305.objectFit === 'contain'
      && stijlProp78x305.height === 'auto'
      && lottieValid.geldig === true && lottieValid.lagenAantal === 1
      && Math.abs(osmParsed.lat - 50.4501) < 0.001 && osmParsed.schaalNiveau === 14 && osmParsed.label === 'Київ'
      && siteZoekRes.length >= 1
      && losRoosterItemOp(rItem, 'computer').volgorde === 1
      && losRoosterItemOp(rItem, 'tablet').volgorde === 2
      && losRoosterItemOp(rItem, 'telefoon').volgorde === -1,
  );

  // 6. SSR-рендеринг React-компонентів Треку 3 (Панель бренду, Каталог, Багаті віджети, Інспектор, Анімації)
  const merkHtml = renderToStaticMarkup(
    React.createElement(BouwerMerkPaneel, { taal: 'uk', doc: basisDoc, onUpdateDoc: () => undefined }),
  );
  const catHtml = renderToStaticMarkup(
    React.createElement(BouwerElementenCatalogus, {
      taal: 'nl',
      thema,
      onVoegElementToe: () => undefined,
      onVoegSectieToe: () => undefined,
    }),
  );
  const catSectiesHtml = renderToStaticMarkup(
    React.createElement(BouwerElementenCatalogus, {
      taal: 'uk',
      thema,
      actiefTab: 'secties',
      onVoegElementToe: () => undefined,
      onVoegSectieToe: () => undefined,
    }),
  );

  const knopEl = maakNieuwElement('knop', 'uk', thema);
  const imgEl: SiteElement = {
    ...maakNieuwElement('afbeelding', 'uk', thema),
    src: 'https://cdn.example.com/foto.webp',
    stijl: { maskerId: 'ster-5', maskerFocus: { x: 40, y: 60 }, afbeeldingModus: 'cover' },
  };
  const alle45MaskerRenders = AFBEELDING_MASKERS.map((m) =>
    renderToStaticMarkup(
      React.createElement(BouwerRijkOnderdeel, {
        element: {
          ...imgEl,
          id: `img-mask-${m.id}`,
          stijl: { ...imgEl.stijl, maskerId: m.id },
        },
        stijl: { ...imgEl.stijl, maskerId: m.id },
        apparaat: 'computer',
        taal: 'uk',
        thema,
        paginas: basisDoc.paginas,
      }),
    ),
  );
  const alle45MaskersInRijk = alle45MaskerRenders.every(
    (h) => h.includes('clipPathUnits="objectBoundingBox"') && h.includes('<clipPath') && h.includes('url(#'),
  );
  const rijkeSoorten = ['afbeelding', 'vorm', 'icoon', 'verdeler', 'diashow', 'tabs', 'accordeon', 'galerij', 'menu', 'zoekbalk', 'video', 'audio', 'lottie', 'kaart-osm', 'sociaal', 'blog-lijst', 'aanbod', 'boeking'] as const;
  const rijkeHtml = rijkeSoorten
    .map((s) => {
      const el = s === 'afbeelding' ? imgEl : maakNieuwElement(s, 'uk', thema);
      return renderToStaticMarkup(
        React.createElement(BouwerRijkOnderdeel, {
          element: el,
          stijl: el.stijl,
          apparaat: s === 'menu' ? 'telefoon' : 'computer',
          taal: 'uk',
          thema,
          paginas: basisDoc.paginas,
        }),
      );
    })
    .join('\n');
  const lbHtml = renderToStaticMarkup(
    React.createElement(RijkLightboxWeergave, {
      open: true,
      taal: 'uk',
      enkelItem: { titel: 'Тест Lightbox', tekst: 'Перевірка діалогу' },
      onSluiten: () => undefined,
    }),
  );

  const inspKnopHtml = renderToStaticMarkup(
    React.createElement(BouwerInspecteur, {
      taal: 'uk',
      thema,
      apparaat: 'telefoon',
      sectie: basisDoc.paginas[0].secties[0],
      element: knopEl,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onSluiten: () => undefined,
    }),
  );
  const inspKnopPcUkHtml = renderToStaticMarkup(
    React.createElement(BouwerInspecteur, {
      taal: 'uk',
      thema,
      apparaat: 'computer',
      sectie: basisDoc.paginas[0].secties[0],
      element: knopEl,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onSluiten: () => undefined,
    }),
  );
  const inspSectieNlHtml = renderToStaticMarkup(
    React.createElement(BouwerInspecteur, {
      taal: 'nl',
      thema,
      apparaat: 'computer',
      sectie: basisDoc.paginas[0].secties[0],
      element: null,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onSluiten: () => undefined,
    }),
  );
  const inspKnopNlHtml = renderToStaticMarkup(
    React.createElement(BouwerInspecteur, {
      taal: 'nl',
      thema,
      apparaat: 'computer',
      sectie: basisDoc.paginas[0].secties[0],
      element: knopEl,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onSluiten: () => undefined,
    }),
  );
  const animPaneelHtml = renderToStaticMarkup(
    React.createElement(BouwerAnimatieEnLightboxPaneel, {
      taal: 'nl',
      verdeler: { soort: 'golf', kleur: '#ffffff', hoogtePx: 56 },
      animatie: { soort: 'fade-up', duurMs: 500, vertragingMs: 0 },
      lightboxes: [],
      onWijzigVerdeler: () => undefined,
      onWijzigAnimatie: () => undefined,
      onWijzigLightboxes: () => undefined,
    }),
  );

  const presetEl = maakElementUitCatalogus(ELEMENT_CATALOGUS_ITEMS[0], 'uk', thema);
  const catBron = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerElementenCatalogus.tsx'), 'utf8');
  const inspBron = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerInspecteur.tsx'), 'utf8');
  const elPreviewAantal = (catHtml.match(/class="sb-cat-preview"/g) ?? []).length;
  const elPreviewSvgAantal = (catHtml.match(/class="sb-cat-preview-svg"/g) ?? []).length;
  const secPreviewAantal = (catSectiesHtml.match(/class="sb-cat-sectie-preview"/g) ?? []).length;
  const secPreviewSvgAantal = (catSectiesHtml.match(/class="sb-cat-sectie-preview-svg"/g) ?? []).length;

  check(
    'усі нові та оновлені React-компоненти чисто рендеряться з потрібними ARIA-ролями та класами',
    merkHtml.includes('sb-merk-paneel') && merkHtml.includes('WCAG')
      && catHtml.includes('sb-cat-lade') && catHtml.includes('Elementen (16)') && catHtml.includes('Secties (15)')
      && elPreviewAantal === ELEMENT_CATALOGUS_ITEMS.length
      && elPreviewSvgAantal === ELEMENT_CATALOGUS_ITEMS.length
      && secPreviewAantal === SECTIE_SJABLONEN.length
      && secPreviewSvgAantal === SECTIE_SJABLONEN.length
      && alle45MaskersInRijk
      && rijkeHtml.includes('clipPathUnits="objectBoundingBox"')
      && rijkeHtml.includes('aria-roledescription="carousel"')
      && rijkeHtml.includes('role="tablist"')
      && rijkeHtml.includes('aria-expanded="false"')
      && rijkeHtml.includes('OpenStreetMap')
      && lbHtml.includes('role="dialog"')
      && inspKnopHtml.includes('sb-inspecteur')
      && inspKnopHtml.includes('Стовпець сітки')
      && !inspKnopHtml.includes('Grid Col')
      && inspKnopPcUkHtml.includes('Комп’ютер')
      && !inspKnopPcUkHtml.includes('knopКомп')
      && inspSectieNlHtml.includes('Kolom')
      && inspKnopNlHtml.includes('Kolomstart')
      && inspBron.includes('AFBEELDING_MASKERS.map')
      && inspBron.includes('sb-insp-masker-svg')
      && inspBron.includes("clipPathUnits='objectBoundingBox'")
      && !catBron.includes('knopКомп')
      && !inspBron.includes('knopКомп')
      && !inspBron.includes('Grid Col')
      && animPaneelHtml.includes('sb-anim-paneel') && animPaneelHtml.includes('Animaties (22)')
      && presetEl.niveau === 1,
  );

  // 7. Мовний закон, правила pure modules (без node:*, DOM, .at, .replaceAll, vlaggen) та CSS-безпека React
  const track3Bestanden = [
    'shared/sitebouwer-maskers-en-catalogus.ts',
    'shared/sitebouwer-animaties.ts',
    'shared/sitebouwer-sjablonen.ts',
    'src/sitebouwer/BouwerMerkPaneel.tsx',
    'src/sitebouwer/BouwerElementenCatalogus.tsx',
    'src/sitebouwer/BouwerRijkeOnderdelen.tsx',
    'src/sitebouwer/BouwerInspecteur.tsx',
    'src/sitebouwer/BouwerAnimatieEnLightboxPaneel.tsx',
    'tests/eenheid/sitebouwer-008-catalogus-en-merk.test.ts',
  ];

  let allesSchoon = true;
  for (const rel of track3Bestanden) {
    const inhoud = readFileSync(join(WORTEL, rel), 'utf8');
    if (RU_RE.test(inhoud)) {
      console.error('Російська літера в', rel);
      allesSchoon = false;
    }
    if (rel === 'shared/sitebouwer-maskers-en-catalogus.ts' || rel === 'shared/sitebouwer-animaties.ts') {
      const code = inhoud.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      if (
        /\bnode:[a-z0-9_-]+/i.test(code)
        || /\b(window|document)\b/.test(code)
        || /\.at\s*\(/.test(code)
        || /\.replaceAll\s*\(/.test(code)
        || /\bvlaggen\b/.test(code)
      ) {
        console.error('Заборонений патерн у pure-модулі:', rel);
        allesSchoon = false;
      }
    }
    if (rel.startsWith('src/')) {
      if (inhoud.includes('!important') || /\bzoom\s*:/i.test(inhoud) || /position\s*:\s*fixed/i.test(inhoud)) {
        console.error('Заборонений CSS у файлі UI:', rel);
        allesSchoon = false;
      }
    }
  }
  check('усі 9 файлів Треку 3 дотримуються мовного закону, чистоти shared і правил CSS', allesSchoon);

  return einde();
}
