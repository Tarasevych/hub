// SITEBOUWER-008 (Трек 2) — перевірка ізольованого полотна (BouwerIsolatieKader),
// зовнішнього шару перекриття (BouwerOverlegLaag), повного ПКМ-меню із захистом останнього розділу (BouwerRechterMenu),
// безфреймового інлайн-редактора (BouwerInlineRijkTekst), 3 брейкпоінтів/авто-стеку/Master-індикаторів
// та зворотної сумісності BouwerCanvas і BouwerActieBalk + мовний закон і заборонені CSS-правила.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';
import { BRAND_KITS, bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import { themaNaarMerkSysteem } from '../../shared/sitebouwer-merk';
import { APPARAAT_BREEDTES } from '../../shared/sitebouwer-rooster';
import type { SiteElement, SiteSectie } from '../../shared/sitebouwer-model';

const WORTEL = process.cwd();
const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-doek-en-overleg');

  nepBrowser('https://hub.tarasevych.com', 'uk');

  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');

  const {
    default: BouwerIsolatieKader,
    berekenKaderSchaal,
    bouwIsolatieStijlBlok,
    sanitiseerIsolatieCss,
  } = await import('../../src/sitebouwer/BouwerIsolatieKader');

  const {
    default: BouwerOverlegLaag,
    OVERLEG_RESIZE_GREPEN,
    berekenAfstandIndicatoren,
    berekenGecombineerdeSelectieBounds,
    berekenLiniaalTeken,
    berekenProportioneleResize,
    berekenRotatieHoek,
    berekenSmartGuidesMetCustom,
    bouwBroodkruimelsVoorElement,
  } = await import('../../src/sitebouwer/BouwerOverlegLaag');

  const {
    default: BouwerRechterMenu,
    bepaalSectieVerwijderStaat,
    klemContextMenuPositie,
  } = await import('../../src/sitebouwer/BouwerRechterMenu');

  const {
    default: BouwerInlineRijkTekst,
    bouwTypografieTokenPatch,
    cqwNaarPxTekst,
    pxNaarCqwTekst,
    sanitiseerInlineRijkHtml,
    stripHtmlNaarPlatteTekst,
  } = await import('../../src/sitebouwer/BouwerInlineRijkTekst');

  const {
    default: BouwerCanvas,
    bepaalApparaatBreedtePx,
    bepaalMasterSectieBadge,
    isSmalSchermBreedte,
  } = await import('../../src/sitebouwer/BouwerCanvas');

  const { default: BouwerActieBalk } = await import('../../src/sitebouwer/BouwerActieBalk');
  const { default: BouwerStudio } = await import('../../src/sitebouwer/BouwerWerkplaats');

  const startDoc = bouwStartSiteDocument({
    id: 'site-t2-1',
    titel: 'Тест Трек 2',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  const thema = startDoc.site.thema;
  const merkSysteem = themaNaarMerkSysteem(thema);
  const actiefPagina = startDoc.paginas[0];

  // 1. SB-VNEXT-01: BouwerIsolatieKader (Same-Origin Canvas, 1280/768/390, --sb-schaal, container & iframe)
  const schaalPc = berekenKaderSchaal('computer');
  const schaalTab = berekenKaderSchaal('tablet');
  const schaalMob = berekenKaderSchaal('telefoon');
  const isolatieCss = bouwIsolatieStijlBlok({ thema, merkSysteem, extraCss: '.sb-test{color:#111}' });
  const opgeschoondCss = sanitiseerIsolatieCss('.a{color:red!important;position:fixed;zoom:1.5;}');

  const containerHtml = renderToStaticMarkup(
    createElement(
      BouwerIsolatieKader,
      { taal: 'uk', apparaat: 'tablet', zoomPct: 75, thema, merkSysteem, modus: 'container' },
      createElement('div', { className: 'sb-test-kind' }, 'Контент планшета'),
    ),
  );
  const iframeHtml = renderToStaticMarkup(
    createElement(
      BouwerIsolatieKader,
      { taal: 'nl', apparaat: 'telefoon', zoomPct: 100, thema, modus: 'iframe' },
      createElement('div', { className: 'sb-test-kind' }, 'Mobiele inhoud'),
    ),
  );

  const isolatieBron = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerIsolatieKader.tsx'), 'utf8');

  check(
    'SB-VNEXT-01 BouwerIsolatieKader обчислює 1280/768/390, --sb-schaal та рендерить режими container і iframe без витоку стилів і без <style>',
    schaalPc.breedtePx === 1280 && schaalPc.schaalFactor === 1
      && schaalTab.breedtePx === 768 && schaalTab.schaalFactor === 0.6
      && schaalMob.breedtePx === 390 && schaalMob.schaalFactor < 0.35
      && isolatieCss.includes('container-type:inline-size')
      && isolatieCss.includes('--sb-schaal: clamp(0px, 100 * 1cqw, 2560px)')
      && isolatieCss.includes('--sb-merk-primair-1:')
      && !opgeschoondCss.toLowerCase().includes('important')
      && containerHtml.includes('data-sb-isolatie="container"')
      && containerHtml.includes('width:768px')
      && containerHtml.includes('scale(0.75)')
      && !containerHtml.includes('<style')
      && !containerHtml.includes('data-sb-isolatie-stijl')
      && iframeHtml.includes('<iframe')
      && iframeHtml.includes('data-sb-isolatie-modus="iframe"')
      && iframeHtml.includes('width:390px')
      && !iframeHtml.includes('<style')
      && !iframeHtml.includes('data-sb-isolatie-stijl')
      && isolatieBron.includes('adoptedStyleSheets')
      && isolatieBron.includes('CSSStyleSheet')
      && !isolatieBron.includes('data-sb-isolatie-stijl'),
  );

  // 2. SB-VNEXT-02..06: BouwerOverlegLaag (8 маркерів, пропорції фото/кадрування, обертання 15°, хлібні крихти,
  // 4 сітки × 2 режими, лінійки + custom guides, Smart Guides з px відстанями, Marquee + мульти-виділення)
  const fotoHoek = berekenProportioneleResize(
    { id: 'img-1', x: 20, y: 20, w: 300, h: 200 },
    'se',
    150,
    20,
    { isAfbeelding: true, behoudVerhouding: true },
  );
  const fotoZijkant = berekenProportioneleResize(
    { id: 'img-1', x: 20, y: 20, w: 300, h: 200 },
    'e',
    60,
    0,
    { isAfbeelding: true },
  );
  const rotVrij = berekenRotatieHoek(100, 100, 150, 100, false);
  const rotShift = berekenRotatieHoek(100, 100, 140, 62, true);
  const customSnaps = berekenSmartGuidesMetCustom(
    { id: 'a1', x: 117, y: 95, w: 120, h: 50 },
    [{ id: 'a2', x: 300, y: 96, w: 120, h: 50 }],
    [{ id: 'g-x', as: 'x', positiePx: 120 }],
    7,
    1280,
  );
  const afstanden = berekenAfstandIndicatoren(
    { id: 'a1', x: 120, y: 100, w: 100, h: 60 },
    [{ id: 'a2', x: 300, y: 100, w: 100, h: 60 }],
    1280,
    600,
  );
  const testSectie: SiteSectie = {
    ...actiefPagina.secties[0],
    id: 'sec-overleg',
    naam: 'Герой',
    indeling: 'vrij',
    kinderen: [
      {
        id: 'grp-1',
        soort: 'container',
        naam: 'Контейнер CTA',
        stijl: { x: 40, y: 40, w: 360, minHoogte: 140 },
        kinderen: [
          { id: 'btn-sub', soort: 'knop', tekst: 'Почати', stijl: { x: 10, y: 10, w: 140, minHoogte: 44, rooster: { kolomStart: 2, rijStart: 1 } } },
        ],
      },
      { id: 'el-2', soort: 'tekst', tekst: 'Опис', stijl: { x: 450, y: 40, w: 220, minHoogte: 60 } },
      { id: 'el-3', soort: 'kaart', tekst: 'Картка', stijl: { x: 700, y: 40, w: 220, minHoogte: 90 } },
    ],
  };
  const kruimels = bouwBroodkruimelsVoorElement(testSectie, 'btn-sub', 'uk');
  const multiBounds = berekenGecombineerdeSelectieBounds([
    { x: 40, y: 40, w: 360, h: 140 },
    { x: 450, y: 40, w: 220, h: 60 },
  ]);
  const xLiniaalTeken = berekenLiniaalTeken(1280, 50);

  const overlegSingleHtml = renderToStaticMarkup(
    createElement(BouwerOverlegLaag, {
      taal: 'uk',
      breedtePx: 1280,
      hoogtePx: 640,
      zoomPct: 100,
      voorbeeldModus: false,
      rasterSoort: 'kolommen',
      rasterMoment: 'altijd',
      isSlepenActief: false,
      toonLinialen: true,
      customLijnen: [{ id: 'cg-1', as: 'x', positiePx: 240 }],
      onVoegCustomLijnToe: () => undefined,
      onVerplaatsCustomLijn: () => undefined,
      onVerwijderCustomLijn: () => undefined,
      smartGidsen: [{ as: 'x', positie: 120, bron: 'rand' }],
      afstandIndicatoren: afstanden,
      marquee: { x: 10, y: 10, w: 180, h: 90 },
      actieveSectie: testSectie,
      sectieRect: { id: testSectie.id, naam: testSectie.naam, y: 0, h: 320, minHoogtePx: 320 },
      elementRects: [
        { id: 'grp-1', sectieId: testSectie.id, naam: 'Контейнер CTA', soort: 'container', x: 40, y: 40, w: 360, h: 140, isGroep: true },
        { id: 'btn-sub', sectieId: testSectie.id, naam: 'Почати', soort: 'knop', x: 50, y: 50, w: 140, h: 44, rotatie: 15 },
      ],
      geselecteerdeIds: ['btn-sub'],
      actiefInlineEditId: null,
      onSelectBroodkruimel: () => undefined,
      onResizeElement: () => undefined,
      onRotateElement: () => undefined,
      onResizeSectieHoogte: () => undefined,
      onGroepeerSelectie: () => undefined,
      onOntgroepeerContainer: () => undefined,
      onUitlijnSelectie: () => undefined,
      onVerdeelSelectie: () => undefined,
    }),
  );

  const overlegMultiHtml = renderToStaticMarkup(
    createElement(BouwerOverlegLaag, {
      taal: 'nl',
      breedtePx: 1280,
      hoogtePx: 640,
      zoomPct: 100,
      voorbeeldModus: false,
      rasterSoort: 'punten',
      rasterMoment: 'slepen',
      isSlepenActief: true,
      toonLinialen: false,
      customLijnen: [],
      onVoegCustomLijnToe: () => undefined,
      onVerplaatsCustomLijn: () => undefined,
      onVerwijderCustomLijn: () => undefined,
      smartGidsen: [],
      afstandIndicatoren: [],
      actieveSectie: testSectie,
      sectieRect: null,
      elementRects: [
        { id: 'grp-1', sectieId: testSectie.id, naam: 'Groep', soort: 'container', x: 40, y: 40, w: 180, h: 80 },
        { id: 'el-2', sectieId: testSectie.id, naam: 'Tekst', soort: 'tekst', x: 260, y: 40, w: 160, h: 60 },
        { id: 'el-3', sectieId: testSectie.id, naam: 'Kaart', soort: 'kaart', x: 480, y: 40, w: 160, h: 80 },
      ],
      geselecteerdeIds: ['grp-1', 'el-2', 'el-3'],
      actiefInlineEditId: null,
      onSelectBroodkruimel: () => undefined,
      onResizeElement: () => undefined,
      onRotateElement: () => undefined,
      onResizeSectieHoogte: () => undefined,
      onGroepeerSelectie: () => undefined,
      onOntgroepeerContainer: () => undefined,
      onUitlijnSelectie: () => undefined,
      onVerdeelSelectie: () => undefined,
    }),
  );

  const sbCssBron = readFileSync(join(WORTEL, 'src/sitebouwer/sitebouwer.css'), 'utf8');
  const hoogteGreepCssIdx = sbCssBron.indexOf('.sb-sectie-hoogte-greep {');
  const hoogteGreepCssBlok = hoogteGreepCssIdx >= 0
    ? sbCssBron.slice(hoogteGreepCssIdx, sbCssBron.indexOf('}', hoogteGreepCssIdx) + 1)
    : '';
  const hoogteGreepHtmlIdx = overlegSingleHtml.indexOf('sb-sectie-hoogte-greep');
  const hoogteGreepHtmlSnit = hoogteGreepHtmlIdx >= 0
    ? overlegSingleHtml.slice(hoogteGreepHtmlIdx, hoogteGreepHtmlIdx + 220)
    : '';

  check(
    'SB-VNEXT-02..06 BouwerOverlegLaag підтримує пропорції/кадрування, обертання 15°, хлібні крихти, 4 сітки, лінійки, Smart Guides та мульти-виділення',
    OVERLEG_RESIZE_GREPEN.length === 8
      && Math.abs(fotoHoek.w / fotoHoek.h - 1.5) < 0.02
      && fotoZijkant.afbeeldingModus === 'cover'
      && rotVrij === 90
      && rotShift % 15 === 0
      && customSnaps.x === 120
      && customSnaps.customTreffers.length === 1
      && afstanden.some((d) => d.afstandPx === 80)
      && kruimels.length === 4 && kruimels[0].soort === 'sectie' && kruimels[1].soort === 'container' && kruimels[2].soort === 'cel'
      && multiBounds?.x === 40 && multiBounds?.w === 630
      && xLiniaalTeken.includes(0) && xLiniaalTeken.includes(1250)
      && overlegSingleHtml.includes('sb-overleg-raster is-kolommen')
      && overlegSingleHtml.includes('sb-liniaal is-x')
      && overlegSingleHtml.includes('sb-custom-gids is-x')
      && overlegSingleHtml.includes('240px')
      && overlegSingleHtml.includes('sb-afstand-label')
      && overlegSingleHtml.includes('sb-marquee-kader')
      && overlegSingleHtml.includes('sb-rotatie-handvat')
      && overlegSingleHtml.includes('sb-broodkruimels')
      && overlegSingleHtml.includes('sb-sectie-hoogte-greep')
      && hoogteGreepHtmlSnit.includes('top:')
      && !hoogteGreepHtmlSnit.includes('bottom:')
      && hoogteGreepCssBlok.includes('position: absolute')
      && !hoogteGreepCssBlok.includes('bottom:')
      && (overlegSingleHtml.match(/data-sb-greep="/g)?.length ?? 0) === 8
      && overlegMultiHtml.includes('sb-overleg-raster is-punten')
      && overlegMultiHtml.includes('sb-overleg-groep-kader')
      && overlegMultiHtml.includes('3 geselecteerd')
      && overlegMultiHtml.includes('Groeperen'),
  );

  // 3. SB-VNEXT-09 & SB-VNEXT-10: BouwerRechterMenu (ПКМ для елемента/розділу + захист останнього розділу)
  const eenSectie = [testSectie];
  const tweeSecties = [testSectie, { ...testSectie, id: 'sec-2', naam: 'Другий' }];
  const staatEen = bepaalSectieVerwijderStaat(eenSectie, testSectie.id, 'uk');
  const staatEenNl = bepaalSectieVerwijderStaat(eenSectie, testSectie.id, 'nl');
  const staatTwee = bepaalSectieVerwijderStaat(tweeSecties, testSectie.id, 'uk');
  const geklemdPos = klemContextMenuPositie(950, 630, 960, 640);

  const ctxElHtml = renderToStaticMarkup(
    createElement(BouwerRechterMenu, {
      taal: 'uk',
      menu: { x: 100, y: 100, sectieId: testSectie.id, elementId: 'grp-1' },
      secties: tweeSecties,
      actieveSectie: testSectie,
      actiefElement: testSectie.kinderen[0],
      geselecteerdeIds: ['grp-1', 'el-2'],
      heeftElementKlembord: true,
      heeftStijlKopie: true,
      onSluiten: () => undefined,
      onStartInlineEdit: () => undefined,
      onKnipElement: () => undefined,
      onKopieerElement: () => undefined,
      onPlakElement: () => undefined,
      onDupliceerElement: () => undefined,
      onVerwijderElement: () => undefined,
      onKopieerStijl: () => undefined,
      onPlakStijl: () => undefined,
      onToggleVastzetten: () => undefined,
      onLaagNaarVoren: () => undefined,
      onLaagNaarAchteren: () => undefined,
      onUitlijn: () => undefined,
      onGroepeer: () => undefined,
      onOntgroepeer: () => undefined,
      onVerplaatsSectie: () => undefined,
      onDupliceerSectie: () => undefined,
      onVerwijderSectie: () => undefined,
    }),
  );

  const ctxLaatsteSectieHtml = renderToStaticMarkup(
    createElement(BouwerRechterMenu, {
      taal: 'uk',
      menu: { x: 40, y: 40, sectieId: testSectie.id },
      secties: eenSectie,
      actieveSectie: testSectie,
      actiefElement: null,
      geselecteerdeIds: [],
      heeftElementKlembord: false,
      heeftStijlKopie: false,
      onSluiten: () => undefined,
      onKnipElement: () => undefined,
      onKopieerElement: () => undefined,
      onPlakElement: () => undefined,
      onDupliceerElement: () => undefined,
      onVerwijderElement: () => undefined,
      onKopieerStijl: () => undefined,
      onPlakStijl: () => undefined,
      onToggleVastzetten: () => undefined,
      onLaagNaarVoren: () => undefined,
      onLaagNaarAchteren: () => undefined,
      onUitlijn: () => undefined,
      onGroepeer: () => undefined,
      onOntgroepeer: () => undefined,
      onVerplaatsSectie: () => undefined,
      onDupliceerSectie: () => undefined,
      onVerwijderSectie: () => undefined,
    }),
  );

  check(
    'SB-VNEXT-09/10 BouwerRechterMenu рендерить усі дії ПКМ і блокує видалення/вирізання єдиного розділу з двомовною підказкою',
    !staatEen.magVerwijderen
      && staatEen.code === 'MAG_LAATSTE_SECTIE_NIET_VERWIJDEREN'
      && staatEen.redenUk.includes('останній розділ')
      && staatEenNl.redenNl.includes('laatste sectie')
      && staatTwee.magVerwijderen
      && geklemdPos.x <= 960 - 252
      && ctxElHtml.includes('Alt+Shift+C')
      && ctxElHtml.includes('Закріпити на екрані')
      && ctxElHtml.includes('Згрупувати виділене')
      && ctxElHtml.includes('Розгрупувати контейнер')
      && ctxLaatsteSectieHtml.includes('disabled=""')
      && ctxLaatsteSectieHtml.includes('sb-ctx-waarschuwing')
      && ctxLaatsteSectieHtml.includes('Неможливо видалити або вирізати останній розділ'),
  );

  // 4. SB-VNEXT-11: BouwerInlineRijkTekst (безфреймовий інлайн-редактор + DOMPurify + плаваюча панель)
  const gevaarlijkeHtml = '<p><b>Жирний</b> текст <script>alert(1)</script><a href="javascript:alert(2)" onclick="evil()">лін</a><a href="https://tarasevych.com">безпечне</a></p>';
  const schooneHtml = sanitiseerInlineRijkHtml(gevaarlijkeHtml);
  const platteTekst = stripHtmlNaarPlatteTekst(schooneHtml);
  const cqwWaarde = pxNaarCqwTekst(32, 1280);
  const terugPx = cqwNaarPxTekst(cqwWaarde, 1280);
  const tokenPatch = bouwTypografieTokenPatch('h1', thema, merkSysteem);
  const rijkEditorHtml = renderToStaticMarkup(
    createElement(BouwerInlineRijkTekst, {
      taal: 'uk',
      element: { id: 'kop-1', soort: 'kop', niveau: 2, tekst: 'Заголовок студії', stijl: { groottePx: 32 } },
      thema,
      merkSysteem,
      onCommit: () => undefined,
      onAnnuleer: () => undefined,
    }),
  );

  const rijkBron = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerInlineRijkTekst.tsx'), 'utf8');
  const vnext11Ok = !schooneHtml.includes('<script>')
    && !schooneHtml.includes('javascript:')
    && !schooneHtml.includes('onclick')
    && schooneHtml.includes('<b>Жирний</b>')
    && schooneHtml.includes('https://tarasevych.com')
    && platteTekst.includes('Жирний текст')
    && cqwWaarde === 2.5
    && terugPx === 32
    && tokenPatch.semantischeTag === 'h1'
    && tokenPatch.niveau === 1
    && /contenteditable/i.test(rijkEditorHtml)
    && rijkEditorHtml.includes('sb-rijk-balk')
    && rijkEditorHtml.includes('blockquote')
    && rijkEditorHtml.includes('Зліва направо')
    && !rijkEditorHtml.includes('LTR')
    && rijkEditorHtml.includes('Контур 1пкс')
    && rijkEditorHtml.includes('М’яка тінь')
    && rijkBron.includes("from 'prosemirror-view'")
    && rijkBron.includes('createPortal(balkNode, portalBody)')
    && !rijkBron.includes('execCommand');
  check(
    'SB-VNEXT-11 BouwerInlineRijkTekst очищує XSS, конвертує px/cqw і рендерить порталізовану панель ProseMirror без document.execCommand',
    vnext11Ok,
  );

  // Додаткові перевірки: режим показу сітки «Під час перетягування» та тип «Блоки»
  const overlegVerborgenBijNietSlepen = renderToStaticMarkup(
    createElement(BouwerOverlegLaag, {
      taal: 'uk',
      breedtePx: 1280,
      hoogtePx: 640,
      zoomPct: 100,
      voorbeeldModus: false,
      rasterSoort: 'blokken',
      rasterMoment: 'slepen',
      isSlepenActief: false,
      toonLinialen: false,
      customLijnen: [],
      onVoegCustomLijnToe: () => undefined,
      onVerplaatsCustomLijn: () => undefined,
      onVerwijderCustomLijn: () => undefined,
      smartGidsen: [],
      afstandIndicatoren: [],
      actieveSectie: testSectie,
      sectieRect: null,
      elementRects: [],
      geselecteerdeIds: [],
      actiefInlineEditId: null,
      onSelectBroodkruimel: () => undefined,
      onResizeElement: () => undefined,
      onRotateElement: () => undefined,
      onResizeSectieHoogte: () => undefined,
      onGroepeerSelectie: () => undefined,
      onOntgroepeerContainer: () => undefined,
      onUitlijnSelectie: () => undefined,
      onVerdeelSelectie: () => undefined,
    }),
  );
  const overlegBlokkenZichtbaar = renderToStaticMarkup(
    createElement(BouwerOverlegLaag, {
      taal: 'uk',
      breedtePx: 1280,
      hoogtePx: 640,
      zoomPct: 100,
      voorbeeldModus: false,
      rasterSoort: 'blokken',
      rasterMoment: 'altijd',
      isSlepenActief: false,
      toonLinialen: false,
      customLijnen: [],
      onVoegCustomLijnToe: () => undefined,
      onVerplaatsCustomLijn: () => undefined,
      onVerwijderCustomLijn: () => undefined,
      smartGidsen: [],
      afstandIndicatoren: [],
      actieveSectie: testSectie,
      sectieRect: null,
      elementRects: [],
      geselecteerdeIds: [],
      actiefInlineEditId: null,
      onSelectBroodkruimel: () => undefined,
      onResizeElement: () => undefined,
      onRotateElement: () => undefined,
      onResizeSectieHoogte: () => undefined,
      onGroepeerSelectie: () => undefined,
      onOntgroepeerContainer: () => undefined,
      onUitlijnSelectie: () => undefined,
      onVerdeelSelectie: () => undefined,
    }),
  );
  check(
    'SB-VNEXT-05 сітка «Блоки» та режим «Під час перетягування» коректно показуються й ховаються',
    !overlegVerborgenBijNietSlepen.includes('sb-overleg-raster')
      && overlegBlokkenZichtbaar.includes('sb-overleg-raster is-blokken'),
  );

  // 5. SB-VNEXT-08, SB-VNEXT-15, SB-VNEXT-44: BouwerCanvas & BouwerActieBalk зворотна сумісність + нові можливості
  const masterHeader: SiteSectie = {
    ...actiefPagina.secties[0],
    id: 'sec-master-head',
    naam: 'Головна шапка',
    semantiek: 'header',
    isMaster: true,
    isGlobaal: true,
  };
  const masterFooter: SiteSectie = {
    ...actiefPagina.secties[0],
    id: 'sec-master-foot',
    naam: 'Головний футер',
    semantiek: 'footer',
    isMaster: true,
    isGlobaal: true,
  };
  const paginaMetMaster = {
    ...actiefPagina,
    secties: [masterHeader, testSectie, masterFooter],
  };

  // Виклик лише з обов’язковими пропсами (100% зворотна сумісність із BouwerWerkplaats.tsx)
  const legacyCanvasHtml = renderToStaticMarkup(
    createElement(BouwerCanvas, {
      taal: 'uk',
      slug: 'studio-test',
      thema,
      paginas: [paginaMetMaster],
      actiefPagina: paginaMetMaster,
      apparaat: 'tablet',
      zoomPct: 100,
      toonLeidraden: true,
      voorbeeldModus: false,
      geselecteerdSectieId: masterHeader.id,
      geselecteerdElementId: masterHeader.kinderen[0]?.id ?? null,
      inlineEditId: null,
      onSelectPagina: () => undefined,
      onNieuwePagina: () => undefined,
      onChangeApparaat: () => undefined,
      onSelectSectie: () => undefined,
      onSelectElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onCommitInlineEdit: () => undefined,
      onUpdateElementStijl: () => undefined,
      onInsertSectieNa: () => undefined,
      onVerplaatsSectie: () => undefined,
      onDupliceerSectie: () => undefined,
      onVerwijderSectie: () => undefined,
      onDupliceerElement: () => undefined,
      onVerwijderElement: () => undefined,
    }),
  );

  const legacyActieBalkHtml = renderToStaticMarkup(
    createElement(BouwerActieBalk, {
      taal: 'uk',
      thema,
      sectie: masterHeader,
      element: masterHeader.kinderen[0] ?? null,
      heeftStijlKopie: false,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onOpenAiVoorSelectie: () => undefined,
      onKopieerStijl: () => undefined,
      onPlakStijl: () => undefined,
      onOpenVolledigeInspecteur: () => undefined,
    }),
  );

  const vnextMultiActieBalkHtml = renderToStaticMarkup(
    createElement(BouwerActieBalk, {
      taal: 'nl',
      thema,
      sectie: testSectie,
      element: null,
      heeftStijlKopie: true,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onOpenAiVoorSelectie: () => undefined,
      onKopieerStijl: () => undefined,
      onPlakStijl: () => undefined,
      onOpenVolledigeInspecteur: () => undefined,
      apparaat: 'telefoon',
      geselecteerdeElementen: testSectie.kinderen as SiteElement[],
      onGroepeer: () => undefined,
      onUitlijn: () => undefined,
      onVerdeel: () => undefined,
      smalScherm: true,
      onToggleSmalSchermLade: () => undefined,
    }),
  );

  const studioHtml = renderToStaticMarkup(
    createElement(BouwerStudio, {
      taal: 'uk',
      tabContext: 'prive',
      startDoc: { ...startDoc, paginas: [paginaMetMaster] },
      startRevisies: [],
      onTerug: () => undefined,
    }),
  );
  const bovenbalkIdx = studioHtml.indexOf('class="sb-bovenbalk"');
  const bovenbalkEinde = studioHtml.indexOf('</header>', bovenbalkIdx);
  const bovenbalkSlice = bovenbalkIdx >= 0 && bovenbalkEinde > bovenbalkIdx ? studioHtml.slice(bovenbalkIdx, bovenbalkEinde) : '';
  const browserBalkIdx = legacyCanvasHtml.indexOf('class="sb-browser-balk"');
  const browserBalkSlice = browserBalkIdx >= 0 ? legacyCanvasHtml.slice(browserBalkIdx, browserBalkIdx + 1200) : '';

  check(
    'SB-VNEXT-08/15/44 BouwerStudio має єдиний перемикач 3 брейкпоінтів (1280/768/390) у .sb-bovenbalk, а BouwerCanvas і BouwerActieBalk рендерять «Наскрізний блок» і авто-стек',
    bepaalApparaatBreedtePx('computer') === APPARAAT_BREEDTES.computer
      && bepaalApparaatBreedtePx('tablet') === APPARAAT_BREEDTES.tablet
      && bepaalApparaatBreedtePx('telefoon') === APPARAAT_BREEDTES.telefoon
      && isSmalSchermBreedte(780) === true
      && isSmalSchermBreedte(1024) === false
      && Boolean(bepaalMasterSectieBadge(masterHeader, 'uk')?.includes('Наскрізний блок'))
      && Boolean(bepaalMasterSectieBadge(masterFooter, 'nl')?.includes('Globale voettekst'))
      && Boolean(bepaalMasterSectieBadge(masterFooter, 'nl')?.includes('Globaal blok'))
      && (studioHtml.match(/class="sb-top-breekpunten"/g) ?? []).length === 1
      && (studioHtml.match(/class="sb-browser-balk"/g) ?? []).length === 1
      && bovenbalkSlice.includes('sb-top-breekpunten')
      && bovenbalkSlice.includes('1280')
      && bovenbalkSlice.includes('768')
      && bovenbalkSlice.includes('390')
      && browserBalkSlice.includes('768px')
      && !browserBalkSlice.includes('sb-top-breekpunten')
      && !browserBalkSlice.includes('>1280<')
      && !browserBalkSlice.includes('>390<')
      && legacyCanvasHtml.includes('Авто-стек')
      && legacyCanvasHtml.includes('Глобальна шапка · Наскрізний блок')
      && legacyCanvasHtml.includes('Глобальний футер · Наскрізний блок')
      && legacyCanvasHtml.includes('sb-overleg-laag')
      && legacyActieBalkHtml.includes('sb-actiebalk')
      && vnextMultiActieBalkHtml.includes('3 elementen geselecteerd')
      && vnextMultiActieBalkHtml.includes('Groeperen')
      && vnextMultiActieBalkHtml.includes('is-smal-scherm')
      && vnextMultiActieBalkHtml.includes('sb-actie-smal-schakelaar'),
  );

  const canvasInlineEditHtml = renderToStaticMarkup(
    createElement(BouwerCanvas, {
      taal: 'nl',
      slug: 'studio-test',
      thema,
      paginas: [paginaMetMaster],
      actiefPagina: paginaMetMaster,
      apparaat: 'telefoon',
      zoomPct: 100,
      toonLeidraden: false,
      voorbeeldModus: false,
      geselecteerdSectieId: masterHeader.id,
      geselecteerdElementId: masterHeader.kinderen[0]?.id ?? null,
      inlineEditId: masterHeader.kinderen[0]?.id ?? null,
      onSelectPagina: () => undefined,
      onNieuwePagina: () => undefined,
      onChangeApparaat: () => undefined,
      onSelectSectie: () => undefined,
      onSelectElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onCommitInlineEdit: () => undefined,
      onUpdateElementStijl: () => undefined,
      onInsertSectieNa: () => undefined,
      onVerplaatsSectie: () => undefined,
      onDupliceerSectie: () => undefined,
      onVerwijderSectie: () => undefined,
      onDupliceerElement: () => undefined,
      onVerwijderElement: () => undefined,
    }),
  );

  const canvasVoorbeeldHtml = renderToStaticMarkup(
    createElement(BouwerCanvas, {
      taal: 'uk',
      slug: 'studio-test',
      thema,
      paginas: [paginaMetMaster],
      actiefPagina: paginaMetMaster,
      apparaat: 'computer',
      zoomPct: 100,
      toonLeidraden: true,
      voorbeeldModus: true,
      geselecteerdSectieId: masterHeader.id,
      geselecteerdElementId: null,
      inlineEditId: null,
      onSelectPagina: () => undefined,
      onNieuwePagina: () => undefined,
      onChangeApparaat: () => undefined,
      onSelectSectie: () => undefined,
      onSelectElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onCommitInlineEdit: () => undefined,
      onUpdateElementStijl: () => undefined,
      onInsertSectieNa: () => undefined,
      onVerplaatsSectie: () => undefined,
      onDupliceerSectie: () => undefined,
      onVerwijderSectie: () => undefined,
      onDupliceerElement: () => undefined,
      onVerwijderElement: () => undefined,
    }),
  );

  const imgActieBalkHtml = renderToStaticMarkup(
    createElement(BouwerActieBalk, {
      taal: 'uk',
      thema,
      sectie: testSectie,
      element: { id: 'foto-1', soort: 'afbeelding', src: 'https://cdn.example.com/a.webp', alt: 'Фото', stijl: { afbeeldingModus: 'cover', rotatie: 15 } },
      heeftStijlKopie: false,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onOpenAiVoorSelectie: () => undefined,
      onKopieerStijl: () => undefined,
      onPlakStijl: () => undefined,
      onOpenVolledigeInspecteur: () => undefined,
    }),
  );

  const sectieBeschermdActieBalkHtml = renderToStaticMarkup(
    createElement(BouwerActieBalk, {
      taal: 'uk',
      thema,
      sectie: masterHeader,
      element: null,
      heeftStijlKopie: false,
      onUpdateSectie: () => undefined,
      onUpdateElement: () => undefined,
      onStartInlineEdit: () => undefined,
      onOpenAiVoorSelectie: () => undefined,
      onKopieerStijl: () => undefined,
      onPlakStijl: () => undefined,
      onOpenVolledigeInspecteur: () => undefined,
      apparaat: 'tablet',
      aantalSectiesOpPagina: 1,
      onVerwijderSectie: () => undefined,
    }),
  );

  check(
    'BouwerCanvas інтегрує BouwerInlineRijkTekst і режим перегляду, а BouwerActieBalk підтримує кадрування фото й захист єдиного розділу',
    canvasInlineEditHtml.includes('sb-rijk-editor-wortel')
      && canvasInlineEditHtml.includes('Auto-stapel')
      && canvasInlineEditHtml.includes('Globale kop · Globaal blok')
      && !canvasVoorbeeldHtml.includes('sb-overleg-laag')
      && imgActieBalkHtml.includes('Кадрувати')
      && imgActieBalkHtml.includes('sb-actie-num')
      && sectieBeschermdActieBalkHtml.includes('Авто-стек (768px)')
      && sectieBeschermdActieBalkHtml.includes('disabled=""'),
  );

  // 6. Мовний закон і заборонені CSS-конструкції (!important, position: fixed, zoom:) у всіх 7 файлах Треку 2
  const track2Bestanden = [
    'src/sitebouwer/BouwerIsolatieKader.tsx',
    'src/sitebouwer/BouwerOverlegLaag.tsx',
    'src/sitebouwer/BouwerRechterMenu.tsx',
    'src/sitebouwer/BouwerInlineRijkTekst.tsx',
    'src/sitebouwer/BouwerCanvas.tsx',
    'src/sitebouwer/BouwerActieBalk.tsx',
    'tests/eenheid/sitebouwer-008-doek-en-overleg.test.ts',
  ];

  const verbodenFixedRe = new RegExp('position\\s*:\\s*fix' + 'ed', 'i');
  const verbodenZoomRe = new RegExp('\\bzo' + 'om\\s*:', 'i');
  const verbodenImp = '!' + 'important';

  const overtredingen: string[] = [];
  for (const rel of track2Bestanden) {
    const inhoud = readFileSync(join(WORTEL, rel), 'utf8');
    if (RU_LETTERS.test(inhoud)) {
      overtredingen.push(`${rel}: російська літера`);
    }
    if (rel.startsWith('src/')) {
      if (inhoud.includes(verbodenImp) || verbodenFixedRe.test(inhoud) || verbodenZoomRe.test(inhoud)) {
        overtredingen.push(`${rel}: заборонений CSS`);
      }
    }
  }

  check(
    'Усі 7 файлів Треку 2 чисті від російських літер, !important, position: fixed та zoom:',
    overtredingen.length === 0,
    overtredingen.join('; '),
  );

  return einde();
}
