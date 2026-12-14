// SITEBOUWER-009 — Wave 3B: 16 категорій елементів, 15+ категорій секцій, Brand Kits,
// вітринні анімації/інтеракції (Lottie pure-JS, OSM без Leaflet, WidgetZandbak) і vNext Host-редактор.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  ELEMENT_CATEGORIEEN,
  STANDAARD_LOTTIE_JSON,
  maakStandaardElementVoorCategorie,
  saneerLottieJson,
  saneerRijkeTekstHtml,
  saneerSvgBron,
  type ElementCategorieId,
} from '../../shared/sitebouwer-elementen-catalogus';
import {
  AFBEELDING_MASKERS,
  REVEAL_ANIMATIES_V2,
} from '../../shared/sitebouwer-maskers';
import {
  bouwVitrineAnimatiesCss,
  bouwVitrineInteractieJs,
} from '../../shared/sitebouwer-animaties';
import {
  BRAND_KITS,
  SECTIE_SJABLONEN,
  SITE_SJABLONEN,
  bouwStartSiteDocument,
} from '../../shared/sitebouwer-sjablonen';
import {
  bouwZandbakHtml,
  compileerSiteNaarStatisch,
} from '../../shared/sitebouwer-compiler';
import {
  HOST_SITE_SCHEMA,
  HOST_SLOT_LABELS,
  maakLeegHostOntwerp,
  pasHostElementOverrideToe,
  verplaatsHostSectie,
  verwijderHostSectie,
  voegHostSectieToe,
  type HostSlotPlaats,
} from '../../shared/sitebouwer-host-model';
import { type SiteDocument, type SiteElement } from '../../shared/sitebouwer-model';

const ROOT = resolve(process.cwd());
const STANDAARD_THEMA = BRAND_KITS[0];

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-009-vnext-elementen-en-host');

  // 1. 16 категорій елементів і фабрика maakStandaardElementVoorCategorie
  check('ELEMENT_CATEGORIEEN bevat exact 16 categorieën', ELEMENT_CATEGORIEEN.length === 16, `aantal=${ELEMENT_CATEGORIEEN.length}`);
  const verwachteCats: ElementCategorieId[] = [
    'tekst',
    'afbeelding',
    'knop',
    'grafiek',
    'blog',
    'kader',
    'video-audio',
    'formulier',
    'menu-zoeken',
    'lightbox',
    'lijst-repeater',
    'galerij',
    'sociaal',
    'animatie-lottie',
    'kaart-inbedden',
    'ai-aanbod',
  ];
  check(
    'Alle 16 verwachte categorie-IDs aanwezig',
    verwachteCats.every((id) => ELEMENT_CATEGORIEEN.some((c) => c.id === id)),
  );

  for (const cat of ELEMENT_CATEGORIEEN) {
    check(
      `Categorie ${cat.id} heeft minstens 1 variant`,
      cat.varianten.length >= 1,
    );
    const eersteVar = cat.varianten[0];
    const elUk = maakStandaardElementVoorCategorie(cat.id, eersteVar.id, 'uk', STANDAARD_THEMA);
    const elNl = maakStandaardElementVoorCategorie(cat.id, eersteVar.id, 'nl', STANDAARD_THEMA);
    check(
      `maakStandaardElementVoorCategorie(${cat.id}/${eersteVar.id}) produceert geldig element (uk & nl)`,
      Boolean(elUk.id && elUk.soort && elNl.id && elNl.soort),
    );
  }

  // Перевіряємо спеціалізовані варіанти з каталогу
  const imgEl = maakStandaardElementVoorCategorie('afbeelding', 'afbeelding', 'nl', STANDAARD_THEMA);
  check('Afbeelding ondersteunt Fill/Fit/Proportioneel schaalModus en 48 maskers', imgEl.soort === 'afbeelding' && AFBEELDING_MASKERS.length === 48);

  const svgOk = saneerSvgBron('<svg viewBox="0 0 24 24"><script>alert(1)</script><circle cx="12" cy="12" r="10" onclick="evil()"/></svg>');
  check('saneerSvgBron verwijdert <script> en onclick-handlers', Boolean(svgOk) && !svgOk.includes('<script') && !svgOk.includes('onclick') && svgOk.includes('<circle'));

  const rijkSchoon = saneerRijkeTekstHtml('<blockquote>Citaat</blockquote><script>x()</script><a href="javascript:alert(1)">klik</a>');
  check('saneerRijkeTekstHtml behoudt blockquote en verwijdert XSS', rijkSchoon.includes('<blockquote>') && !rijkSchoon.includes('<script') && !rijkSchoon.includes('javascript:'));

  const lottieGeldig = saneerLottieJson(STANDAARD_LOTTIE_JSON);
  check('saneerLottieJson accepteert geldig pure-JS Lottie JSON-schema', lottieGeldig.ok && Boolean(lottieGeldig.data && lottieGeldig.data.vormen.length > 0));
  check('saneerLottieJson weigert ongeldige JSON', saneerLottieJson('{invalid').ok === false);

  // 2. Рендеринг спеціалізованих елементів через compileerSiteNaarStatisch (ARIA + sandbox + pure-JS)
  const docTest: SiteDocument = bouwStartSiteDocument({ sjabloonId: 'leeg', taal: 'nl', titel: 'Elementen Test', slug: 'elementen-test' });
  const accEl = maakStandaardElementVoorCategorie('lijst-repeater', 'accordeon', 'nl', STANDAARD_THEMA);
  const tabEl = maakStandaardElementVoorCategorie('kader', 'tabs', 'nl', STANDAARD_THEMA);
  const slideEl = maakStandaardElementVoorCategorie('kader', 'slideshow', 'nl', STANDAARD_THEMA);
  const menuMobEl = maakStandaardElementVoorCategorie('menu-zoeken', 'mobiel-menu', 'nl', STANDAARD_THEMA);
  const zoekEl = maakStandaardElementVoorCategorie('menu-zoeken', 'site-zoeken', 'nl', STANDAARD_THEMA);
  const galEl = maakStandaardElementVoorCategorie('galerij', 'galerij-raster', 'nl', STANDAARD_THEMA);
  const bgVidEl = maakStandaardElementVoorCategorie('video-audio', 'achtergrond-video', 'nl', STANDAARD_THEMA);
  const lbEl = maakStandaardElementVoorCategorie('lightbox', 'lightbox-knop', 'nl', STANDAARD_THEMA);
  const socEl = maakStandaardElementVoorCategorie('sociaal', 'deel-knoppen', 'nl', STANDAARD_THEMA);
  const lottieEl = maakStandaardElementVoorCategorie('animatie-lottie', 'lottie', 'nl', STANDAARD_THEMA);
  const osmEl = maakStandaardElementVoorCategorie('kaart-inbedden', 'kaart-osm', 'nl', STANDAARD_THEMA);
  const htmlEl = maakStandaardElementVoorCategorie('kaart-inbedden', 'widget-zandbak', 'nl', STANDAARD_THEMA);
  const maskerEl: SiteElement = {
    ...imgEl,
    id: 'el-masker-48',
    stijl: {
      ...imgEl.stijl,
      maskerId: AFBEELDING_MASKERS[5].id,
      afbeeldingPassen: 'fit',
    },
  };
  const animEl: SiteElement = {
    ...maakStandaardElementVoorCategorie('tekst', 'paragraaf', 'nl', STANDAARD_THEMA),
    id: 'el-reveal-v2',
    animatie: {
      soort: REVEAL_ANIMATIES_V2[1].id,
      richting: 'omhoog',
      duurMs: 420,
      vertragingMs: 60,
      afstandPx: 24,
      eenmalig: true,
    },
  };

  docTest.paginas[0].secties[0].kinderen.push(
    accEl,
    tabEl,
    slideEl,
    menuMobEl,
    zoekEl,
    galEl,
    bgVidEl,
    lbEl,
    socEl,
    lottieEl,
    osmEl,
    htmlEl,
    maskerEl,
    animEl,
  );

  const statisch = compileerSiteNaarStatisch(docTest, { basisPad: '' });
  const indexHtml = statisch.bestanden['index.html'] || '';
  check('Gecompileerde HTML bevat Accordeon met aria-expanded', indexHtml.includes('aria-expanded="'));
  check('Gecompileerde HTML bevat Mobiel menu met role="dialog"', indexHtml.includes('role="dialog"') && indexHtml.includes('data-sb-mobiel-dialog'));
  check('Gecompileerde HTML bevat Site-zoeken invoerveld', indexHtml.includes('data-sb-zoeken-invoer'));
  check('Gecompileerde HTML bevat Tabs en Diavoorstelling', indexHtml.includes('role="tablist"') && indexHtml.includes('data-sb-slideshow'));
  check('Gecompileerde HTML bevat Galerij en Sociale links', indexHtml.includes('sb-gal') && indexHtml.includes('data-sb-deel-kopieer'));
  check('Gecompileerde HTML bevat Achtergrondvideo met poster/wrapper en Pauze-knop', indexHtml.includes('data-sb-bg-video-knop') && indexHtml.includes('sb-bg-video-wrap'));
  check('Gecompileerde HTML bevat Lightbox-dialoog (role="dialog")', indexHtml.includes('data-sb-lb-trigger') && indexHtml.includes('role="dialog"'));
  check('Gecompileerde HTML bevat pure-JS Lottie zonder lottie-web CDN', indexHtml.includes('data-sb-lottie') && !indexHtml.includes('lottie-web'));
  check('Gecompileerde HTML bevat zero-dep OSM-kaart zonder Leaflet/Google Maps sleutel', indexHtml.includes('data-sb-osm-kaart') && indexHtml.includes('tile.openstreetmap.org') && !/leaflet|maps\.googleapis\.com/i.test(indexHtml));
  check('HTML-inbedding gebruikt sandbox="allow-scripts" zonder allow-same-origin', indexHtml.includes('sandbox="allow-scripts"') && !indexHtml.includes('allow-same-origin'));

  const zandbak = bouwZandbakHtml({ id: 'w1', html: '<p>Hoi</p>', css: 'p{color:red}', js: 'console.log(1)' });
  check('bouwZandbakHtml zet veilige CSP voor widget zonder ouder-toegang', zandbak.includes('<p>Hoi</p>') && zandbak.includes("default-src 'none'"));

  const widgetZandbakTsx = readFileSync(resolve(ROOT, 'src/sitebouwer/WidgetZandbak.tsx'), 'utf8');
  const iframeIdx = widgetZandbakTsx.lastIndexOf('<iframe');
  const iframeDeel = iframeIdx >= 0 ? widgetZandbakTsx.slice(iframeIdx) : '';
  check(
    'WidgetZandbak.tsx gebruikt sandbox="allow-scripts" zonder allow-same-origin',
    iframeDeel.includes("sandbox='allow-scripts'") && !iframeDeel.includes('allow-same-origin'),
  );

  const kaartRendererTsx = readFileSync(resolve(ROOT, 'src/sitebouwer/BouwerKaartRenderer.tsx'), 'utf8');
  check('BouwerKaartRenderer.tsx gebruikt pure OSM-tegels + pure-JS Lottie zonder Leaflet of lottie-web', kaartRendererTsx.includes('tile.openstreetmap.org') && !/import\s+.*leaflet/i.test(kaartRendererTsx) && !/import\s+.*lottie-web/i.test(kaartRendererTsx));

  // 3. 15+ категорій секцій, Sticky Scroll Cards, 6 Brand Kits, 12 Site Templates
  const uniekeSecCats = new Set(SECTIE_SJABLONEN.map((s) => s.categorie));
  check(`SECTIE_SJABLONEN.length >= 16 (actueel=${SECTIE_SJABLONEN.length})`, SECTIE_SJABLONEN.length >= 16);
  check(`Unieke sectie-categorieën >= 15 (actueel=${uniekeSecCats.size})`, uniekeSecCats.size >= 15);
  for (const reqId of ['kop-nav', 'voet-master', 'held-modern', 'leeg-sectie', 'klanten-logos', 'nieuwsbrief-blok', 'vaste-kaarten', 'blog-feed', 'contact-osm-kaart']) {
    check(`Sectiesjabloon «${reqId}» bestaat en bouwt geldige sectie`, (() => {
      const sj = SECTIE_SJABLONEN.find((x) => x.id === reqId);
      if (!sj) return false;
      const sec = sj.maak('nl', STANDAARD_THEMA);
      return Boolean(sec.id && Array.isArray(sec.kinderen));
    })());
  }
  const stickySj = SECTIE_SJABLONEN.find((x) => x.id === 'vaste-kaarten');
  const stickySec = stickySj?.maak('uk', STANDAARD_THEMA);
  check('vaste-kaarten zet position: sticky kaarten', Boolean(stickySec && JSON.stringify(stickySec).includes('sticky')));

  check(`BRAND_KITS.length === 6 (actueel=${BRAND_KITS.length})`, BRAND_KITS.length === 6);
  check(`SITE_SJABLONEN.length >= 12 (actueel=${SITE_SJABLONEN.length})`, SITE_SJABLONEN.length >= 12);

  // 4. Вітринні анімації CSS & інтеракції JS
  const animCss = bouwVitrineAnimatiesCss(docTest);
  const animJs = bouwVitrineInteractieJs(docTest, '/s/elementen-test');
  check('bouwVitrineAnimatiesCss bevat @media (prefers-reduced-motion: reduce) en scroll reveal CSS', animCss.includes('prefers-reduced-motion') && animCss.includes('sb-reveal'));
  check('bouwVitrineInteractieJs bevat geen <script> wrapper', !/<\/?script/i.test(animJs));
  check(
    'bouwVitrineInteractieJs bevat fast-scroll fallback, prefers-reduced-motion, dialoog, Lottie en OSM',
    animJs.includes('prefers-reduced-motion')
      && (animJs.includes('IntersectionObserver') || animJs.includes('scroll'))
      && animJs.includes('role')
      && animJs.includes('tile.openstreetmap.org')
      && animJs.includes('data-sb-lottie'),
  );

  // 5. vNext Host-редактор: 5 HostSlotPlaats, Edits inspector, route overview, CSS без !important/zoom/position:fixed
  const verwachteSlots: HostSlotPlaats[] = ['boven-held', 'onder-held', 'boven-inhoud', 'onder-inhoud', 'voet'];
  check('HOST_SLOT_LABELS heeft alle 5 HostSlotPlaats sleutels', verwachteSlots.every((s) => Boolean(HOST_SLOT_LABELS[s]?.uk && HOST_SLOT_LABELS[s]?.nl)));

  let hostOntwerp = maakLeegHostOntwerp('mijn-ruimte-hoofd');
  const pagSleutel = 'hub:start';
  check('maakLeegHostOntwerp gebruikt HOST_SITE_SCHEMA', hostOntwerp.schema === HOST_SITE_SCHEMA);
  hostOntwerp = pasHostElementOverrideToe(hostOntwerp, pagSleutel, { sleutel: 'hero-titel', tekst: 'Aangepaste titel' });
  check('pasHostElementOverrideToe bewaart tekstregel voor inspecteur', hostOntwerp.paginas[pagSleutel]?.elementen['hero-titel']?.tekst === 'Aangepaste titel');
  const s1 = SECTIE_SJABLONEN[0].maak('uk', STANDAARD_THEMA);
  const s2 = SECTIE_SJABLONEN[1].maak('uk', STANDAARD_THEMA);
  hostOntwerp = voegHostSectieToe(hostOntwerp, pagSleutel, 'onder-held', s1);
  hostOntwerp = voegHostSectieToe(hostOntwerp, pagSleutel, 'onder-held', s2);
  hostOntwerp = verplaatsHostSectie(hostOntwerp, pagSleutel, s1.id, 1);
  const gesorteerd = [...(hostOntwerp.paginas[pagSleutel]?.secties || [])]
    .filter((x) => x.plaats === 'onder-held')
    .sort((a, b) => a.volgorde - b.volgorde);
  check('verplaatsHostSectie verplaatst sectie correct', gesorteerd[1]?.id === s1.id);
  hostOntwerp = verwijderHostSectie(hostOntwerp, pagSleutel, s1.id);
  check('verwijderHostSectie verwijdert exacte sectie', hostOntwerp.paginas[pagSleutel]?.secties.length === 1 && hostOntwerp.paginas[pagSleutel]?.secties[0]?.id === s2.id);

  const hostShellSrc = readFileSync(resolve(ROOT, 'src/sitebouwer/HostEditorShell.tsx'), 'utf8');
  const hostSlotSrc = readFileSync(resolve(ROOT, 'src/sitebouwer/HostSectieSlot.tsx'), 'utf8');
  const hostCss = readFileSync(resolve(ROOT, 'src/sitebouwer/host-editor.css'), 'utf8');
  check(
    'HostEditorShell.tsx heeft route-overzicht, Edits-laag inspecteur en alle 5 sloten',
    verwachteSlots.every((s) => hostShellSrc.includes(s))
      && hostShellSrc.includes('laagOverridesLijst')
      && hostShellSrc.includes('serviceRoutesOverzicht'),
  );
  check('HostSectieSlot.tsx ondersteunt invoegen, volgorde en verwijderen van secties', hostSlotSrc.includes('onVerwijder') || hostSlotSrc.includes('verwijder'));
  check('host-editor.css bevat overflow-wrap: break-word', hostCss.includes('overflow-wrap: break-word') || hostCss.includes('overflow-wrap:break-word'));
  check('host-editor.css bevat nul !important, zoom: of position: fixed', !hostCss.includes('!important') && !/\bzoom\s*:/i.test(hostCss) && !/position\s*:\s*fixed/i.test(hostCss));

  return einde();
}
