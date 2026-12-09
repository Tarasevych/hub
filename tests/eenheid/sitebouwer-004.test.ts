// SITEBOUWER-004 (Етап 4) — перевірка медіатеки (magic-bytes, квоти, RLS/ізоляція, маршрути),
// анімацій, SVG-роздільників, чисто-CSS Lightbox, Smart Guides 7 px, багатомовності та імпортера ZIP/JSON/HTML.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { checker } from './hulp/nep-google';
import {
  berekenSmartGuides,
  bouwAnimatiesCss,
  bouwLightboxHtmlEnCss,
  bouwSectieVerdelerSvg,
  klemResizeRechthoek,
  type SiteLightbox,
} from '../../shared/sitebouwer-animaties';
import {
  bouwHreflangLinksHtml,
  bouwTaalWisselaarHtmlEnCss,
  normaliseerMeertaligConfig,
  pasTaalVariantToeOpDocument,
  vertaalPaginaStructuur,
} from '../../shared/sitebouwer-meertalig';
import {
  importeerSchoneHtmlNaarPagina,
  importeerSiteUitJson,
  importeerSiteUitZip,
} from '../../shared/sitebouwer-import';
import { compileerSiteNaarStatisch, maakSiteZip } from '../../shared/sitebouwer-compiler';
import { valideerPagina, valideerSiteDocument } from '../../shared/sitebouwer-model';
import { BRAND_KITS, bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import {
  MAX_MEDIA_BESTAND_BYTES,
  MAX_MEDIA_PER_SITE_AANTAL,
  MAX_MEDIA_PER_SITE_BYTES,
  MEDIA_VOORRAAD_KAARTEN,
  createSiteBouwerMediaRoutes,
  geheugenSiteBouwerMediaOpslag,
  herkenAfbeeldingMagicBytes,
} from '../../backend/sitebouwer-media';
import { SiteBouwerFout } from '../../backend/sitebouwer-opslag';

const WORTEL = process.cwd();
const parseJsonBody = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

const maakPngBytes = (extraLen = 16): Uint8Array => {
  const b = new Uint8Array(8 + extraLen);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return b;
};

const maakJpegBytes = (): Uint8Array => {
  const b = new Uint8Array(16);
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01], 0);
  return b;
};

const maakGifBytes = (): Uint8Array => {
  const b = new Uint8Array(16);
  b.set(strToU8('GIF89a'), 0);
  return b;
};

const maakWebpBytes = (): Uint8Array => {
  const b = new Uint8Array(16);
  b.set(strToU8('RIFF'), 0);
  b.set(strToU8('WEBP'), 8);
  return b;
};

const maakAvifBytes = (major = 'avif', compat = ''): Uint8Array => {
  const b = new Uint8Array(32);
  b.set([0x00, 0x00, 0x00, 0x18], 0);
  b.set(strToU8('ftyp'), 4);
  b.set(strToU8(major), 8);
  if (compat) b.set(strToU8(compat), 16);
  return b;
};

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-004');

  // 1. Magic-bytes валідатор медіафайлів
  const pngRes = herkenAfbeeldingMagicBytes(maakPngBytes());
  const jpgRes = herkenAfbeeldingMagicBytes(maakJpegBytes());
  const gifRes = herkenAfbeeldingMagicBytes(maakGifBytes());
  const webpRes = herkenAfbeeldingMagicBytes(maakWebpBytes());
  const avifRes = herkenAfbeeldingMagicBytes(maakAvifBytes('avif'));
  const avifMifRes = herkenAfbeeldingMagicBytes(maakAvifBytes('mif1', 'avif'));

  const svgReject = herkenAfbeeldingMagicBytes(strToU8('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
  const xmlSvgReject = herkenAfbeeldingMagicBytes(strToU8('<?xml version="1.0"?><svg></svg>'));
  const htmlReject = herkenAfbeeldingMagicBytes(strToU8('<!DOCTYPE html><html></html>'));
  const mzReject = herkenAfbeeldingMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3, 4, 5, 6, 7, 8]));
  const zipReject = herkenAfbeeldingMagicBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]));
  const leegReject = herkenAfbeeldingMagicBytes(new Uint8Array(4));
  const teGrootReject = herkenAfbeeldingMagicBytes(maakPngBytes(MAX_MEDIA_BESTAND_BYTES));

  // JPEG із метаданими, що містять '<svg' у перших 256 байтах, не повинен хибно відхилятися;
  // AVIF 'mif1' не повинен читати за межами ftyp-боксу.
  const jpegMetXmp = new Uint8Array(64);
  jpegMetXmp.set([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x20], 0);
  jpegMetXmp.set(strToU8('http://ns.adobe.com/xap <svg-tag/>'), 8);
  const jpegXmpRes = herkenAfbeeldingMagicBytes(jpegMetXmp);

  const ftypBuitenBox = new Uint8Array(40);
  ftypBuitenBox.set([0x00, 0x00, 0x00, 0x14], 0); // box size = 20
  ftypBuitenBox.set(strToU8('ftypmif1heic'), 4);
  ftypBuitenBox.set(strToU8('avif'), 24); // за межами ftyp (pos 24 >= 20)
  const avifBuitenRes = herkenAfbeeldingMagicBytes(ftypBuitenBox);

  check(
    'magic-bytes приймає PNG/JPEG/GIF/WebP/AVIF (вкл. JPEG з XMP) та відхиляє SVG/XML/HTML/MZ/ZIP/підроблений AVIF',
    pngRes.ok && pngRes.mime === 'image/png'
      && jpgRes.ok && jpgRes.mime === 'image/jpeg'
      && jpegXmpRes.ok && jpegXmpRes.mime === 'image/jpeg'
      && gifRes.ok && gifRes.mime === 'image/gif'
      && webpRes.ok && webpRes.mime === 'image/webp'
      && avifRes.ok && avifRes.mime === 'image/avif'
      && avifMifRes.ok && avifMifRes.mime === 'image/avif'
      && !avifBuitenRes.ok
      && !svgReject.ok
      && !xmlSvgReject.ok
      && !htmlReject.ok
      && !mzReject.ok
      && !zipReject.ok
      && !leegReject.ok
      && !teGrootReject.ok,
  );

  // 2. Медіа-сховище, ізоляція (userId, ruimte) і квоти 50 файлів / 25 МБ
  const mediaOpslag = geheugenSiteBouwerMediaOpslag();
  const ladeAPrive = { userId: 'gebruiker-a', ruimte: 'prive' } as const;
  const ladeATech = { userId: 'gebruiker-a', ruimte: 'technisch' } as const;
  const ladeBPrive = { userId: 'gebruiker-b', ruimte: 'prive' } as const;

  const geupload = await mediaOpslag.voegMediaToe(ladeAPrive, {
    siteId: 'site-1',
    bestandsnaam: 'hero.png',
    bytes: maakPngBytes(32),
    breedte: 1200,
    hoogte: 630,
    altTekst: 'Головне фото',
  });
  const lijstAPrive = await mediaOpslag.lijstMedia(ladeAPrive, 'site-1');
  const lijstATech = await mediaOpslag.lijstMedia(ladeATech, 'site-1');
  const lijstBPrive = await mediaOpslag.lijstMedia(ladeBPrive, 'site-1');
  const altUpdated = await mediaOpslag.werkAltTekstBij(ladeAPrive, {
    siteId: 'site-1',
    mediaId: geupload.id,
    altTekst: 'Оновлений alt',
  });
  const gewist = await mediaOpslag.verwijderMedia(ladeAPrive, { siteId: 'site-1', mediaId: geupload.id });

  check(
    'медіа-сховище ізолює (userId, ruimte), зберігає/оновлює alt і видаляє файл',
    lijstAPrive.items.length === 1
      && lijstATech.items.length === 0
      && lijstBPrive.items.length === 0
      && altUpdated?.altTekst === 'Оновлений alt'
      && gewist === true
      && (await mediaOpslag.lijstMedia(ladeAPrive, 'site-1')).items.length === 0,
  );

  // Перевірка квоти кількості (50) і загального розміру (25 МБ)
  for (let i = 0; i < MAX_MEDIA_PER_SITE_AANTAL; i++) {
    await mediaOpslag.voegMediaToe(ladeAPrive, {
      siteId: 'site-quota-cnt',
      bestandsnaam: `f-${i}.png`,
      bytes: maakPngBytes(16),
    });
  }
  let aantalQuotumFout = false;
  try {
    await mediaOpslag.voegMediaToe(ladeAPrive, {
      siteId: 'site-quota-cnt',
      bestandsnaam: 'f-51.png',
      bytes: maakPngBytes(16),
    });
  } catch (e) {
    aantalQuotumFout = e instanceof SiteBouwerFout && e.code === 'MEDIA_AANTAL_QUOTUM';
  }

  // Квота байтів: 16 файлів по 1.6 МБ = 25.6 МБ (> 25 МБ)
  const blok1600Kb = maakPngBytes(1_600_000 - 8);
  let bytesQuotumFout = false;
  for (let i = 0; i < Math.ceil(MAX_MEDIA_PER_SITE_BYTES / blok1600Kb.byteLength) + 1; i++) {
    try {
      await mediaOpslag.voegMediaToe(ladeAPrive, {
        siteId: 'site-quota-bytes',
        bestandsnaam: `big-${i}.png`,
        bytes: blok1600Kb,
      });
    } catch (e) {
      if (e instanceof SiteBouwerFout && e.code === 'MEDIA_QUOTUM_OVERSCHREDEN') {
        bytesQuotumFout = true;
        break;
      }
    }
  }
  check('квота медіатеки обмежує 50 файлів і 25 МБ на сайт', aantalQuotumFout && bytesQuotumFout);

  // 3. Маршрути медіатеки під прапорцем sitebouwer-v1 (403 VLAG_UIT і 200)
  let vlagAanWaarde = false;
  const mediaRoutes = createSiteBouwerMediaRoutes({
    requireSession: async () => ({ user: { id: 'u-media', email: 'm@example.com', role: 'owner' } }),
    vlagAan: async () => vlagAanWaarde,
    mediaOpslag,
    ladeFn: async (userId) => ({ userId, ruimte: 'prive' }),
    auditFn: async () => ({ id: 'audit-1', seq: 1, hash: 'h' }),
    rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000, retryAfter: 0, hits: 1, limit: 100 }),
  });

  const voorraadH = mediaRoutes['POST /api/owner/sitebouwer/media/voorraad'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const uploadH = mediaRoutes['POST /api/owner/sitebouwer/media/uploaden'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const lijstH = mediaRoutes['POST /api/owner/sitebouwer/media/lijst'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const delH = mediaRoutes['POST /api/owner/sitebouwer/media/verwijderen'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;

  const resUit = await voorraadH({ event: {}, body: {} });
  vlagAanWaarde = true;
  const resVoorraad = await voorraadH({ event: {}, body: {} });
  const pngB64 = `data:image/png;base64,${Buffer.from(maakPngBytes(24)).toString('base64')}`;
  const spoofSvgB64 = `data:image/png;base64,${Buffer.from('<svg onload=alert(1)></svg>').toString('base64')}`;

  const resUpload = await uploadH({
    event: {},
    body: { siteId: 'site-route', bestandsnaam: 'logo.png', dataBase64: pngB64, altTekst: 'Логотип' },
  });
  const resSpoof = await uploadH({
    event: {},
    body: { siteId: 'site-route', bestandsnaam: 'evil.png', dataBase64: spoofSvgB64 },
  });
  const uploadJson = parseJsonBody(resUpload.body) as { ok: boolean; item: { id: string } };
  const resLijst = await lijstH({ event: {}, body: { siteId: 'site-route' } });
  const resDel = await delH({ event: {}, body: { siteId: 'site-route', mediaId: uploadJson.item.id } });

  check(
    'маршрути медіа блокують вимкнений прапорець (403 VLAG_UIT), відхиляють підроблений SVG у PNG-заголовку й виконують CRUD',
    resUit.statusCode === 403
      && parseJsonBody(resUit.body).error === 'VLAG_UIT'
      && resVoorraad.statusCode === 200
      && MEDIA_VOORRAAD_KAARTEN.length === 6
      && MEDIA_VOORRAAD_KAARTEN.every((k) => !k.achtergrond.toLowerCase().includes('<svg'))
      && resUpload.statusCode === 200
      && resSpoof.statusCode === 400
      && parseJsonBody(resSpoof.body).error === 'SVG_OF_HTML_NIET_TOEGESTAAN'
      && resLijst.statusCode === 200
      && (parseJsonBody(resLijst.body).items as unknown[]).length === 1
      && resDel.statusCode === 200,
  );

  // 4. Smart Guides (7 px) та 8-точковий ресайз прямокутника
  const overige = [{ id: 'other-1', x: 120, y: 80, w: 200, h: 100 }];
  const binnenDrempel = berekenSmartGuides({ id: 'act', x: 125, y: 84, w: 140, h: 60 }, overige, 7);
  const buitenDrempel = berekenSmartGuides({ id: 'act', x: 129, y: 89, w: 140, h: 60 }, overige, 7);
  const middenSnap = berekenSmartGuides({ id: 'act', x: 167, y: 200, w: 100, h: 40 }, overige, 7); // other center X = 220, act center X = 217 (dx=3) -> snaps to x=170

  const resizeNw = klemResizeRechthoek({ x: 100, y: 100, w: 200, h: 120 }, 'nw', 30, 20, { minW: 60, minH: 40 });
  const resizeSeClamp = klemResizeRechthoek({ x: 50, y: 50, w: 100, h: 80 }, 'se', -90, -70, { minW: 60, minH: 40 });
  const resizeWMaxClamp = klemResizeRechthoek({ x: 200, y: 100, w: 400, h: 100 }, 'w', -150, 0, { maxW: 450 });
  const resizeNMaxClamp = klemResizeRechthoek({ x: 100, y: 200, w: 100, h: 400 }, 'n', 0, -150, { maxH: 450 });

  check(
    'berekenSmartGuides прилипає в межах 7 px і не прилипає поза порогом, а klemResizeRechthoek коректно обмежує 8 ручок і не зсуває протилежний край',
    binnenDrempel.x === 120
      && binnenDrempel.y === 80
      && binnenDrempel.lijnen.length === 2
      && buitenDrempel.x === 129
      && buitenDrempel.y === 89
      && buitenDrempel.lijnen.length === 0
      && middenSnap.x === 170
      && resizeNw.x === 130 && resizeNw.y === 120 && resizeNw.w === 170 && resizeNw.h === 100
      && resizeSeClamp.w === 60 && resizeSeClamp.h === 40
      && resizeWMaxClamp.x === 150 && resizeWMaxClamp.w === 450 && resizeWMaxClamp.x + resizeWMaxClamp.w === 600
      && resizeNMaxClamp.y === 150 && resizeNMaxClamp.h === 450 && resizeNMaxClamp.y + resizeNMaxClamp.h === 600,
  );

  // 5. Анімації, SVG-роздільники та чисто-CSS Lightbox
  const animCss = bouwAnimatiesCss([
    { selector: '.sb-el-hero', animatie: { soort: 'fade-up', duurMs: 600, vertragingMs: 100 } },
  ]);
  const svgGolf = bouwSectieVerdelerSvg({ soort: 'golf', kleur: '#0f766e', hoogtePx: 72 });
  const svgGeen = bouwSectieVerdelerSvg({ soort: 'geen', kleur: '#ffffff', hoogtePx: 60 });
  const svgUnsafe = bouwSectieVerdelerSvg({ soort: 'boog', kleur: 'javascript:alert(1)', hoogtePx: 50 });

  const lbs: SiteLightbox[] = [
    {
      id: 'promo-1',
      naam: 'Акція',
      titel: 'Весняна знижка',
      tekst: 'Деталі пропозиції',
      knopTekst: 'Отримати',
      knopHref: 'javascript:alert(1)',
      trigger: 'knop',
      achtergrond: '#ffffff',
      tekstKleur: '#0f172a',
    },
    {
      id: 'tijd-1',
      naam: 'Підписка',
      titel: 'Новини проєкту',
      tekst: 'Без спаму',
      knopTekst: 'Перейти',
      knopHref: 'https://example.com/news',
      trigger: 'tijd',
      vertragingSec: 5,
      achtergrond: '#0f172a',
      tekstKleur: '#f8fafc',
    },
  ];
  const lbOut = bouwLightboxHtmlEnCss([
    ...lbs,
    { ...lbs[0], titel: 'Дублікат ID' },
  ], 'uk');

  check(
    'анімації містять prefers-reduced-motion без !important, SVG-роздільники працюють, а Lightbox без <script> і з унікальними ID',
    animCss.includes('@keyframes sb-fade-up')
      && animCss.includes('@media (prefers-reduced-motion: reduce)')
      && !animCss.includes('!important')
      && svgGolf.includes('<svg') && svgGolf.includes('#0f766e')
      && svgGeen === ''
      && svgUnsafe.includes('fill="#ffffff"')
      && lbOut.html.includes('id="sb-lb-promo-1"')
      && lbOut.html.includes('id="sb-lb-promo-1-2"')
      && lbOut.html.includes('sb-lb-chk-tijd-1')
      && lbOut.html.includes('href="#"')
      && lbOut.html.includes('https://example.com/news')
      && !lbOut.html.includes('<script')
      && !lbOut.css.includes('!important'),
  );

  // 6. Багатомовні відвідувацькі сайти (hreflang, перемикач, переклад і застосування)
  const startDoc = bouwStartSiteDocument({
    id: 'site-ml-1',
    titel: 'Студія Гармонія',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  const hreflangs = bouwHreflangLinksHtml({
    talen: ['uk', 'nl', 'en'],
    basisUrl: 'https://example.com/s/studio',
    paginaPad: '/',
    hoofdTaal: 'uk',
  });
  const unsafeHreflangs = bouwHreflangLinksHtml({
    talen: ['uk', 'nl'],
    basisUrl: 'javascript:alert(1)',
    paginaPad: '/',
    hoofdTaal: 'uk',
  });
  const wisselaar = bouwTaalWisselaarHtmlEnCss({
    actieveTaal: 'uk',
    beschikbareTalen: ['uk', 'nl', 'en', 'uk'],
  });
  const vertaalRes = vertaalPaginaStructuur(startDoc.paginas[0], 'uk', 'nl');
  const vertaaldDoc = pasTaalVariantToeOpDocument(startDoc, {
    taal: 'nl',
    actief: true,
    siteTitel: 'Studio Harmonie',
    paginas: { [startDoc.paginas[0].id]: vertaalRes.vertaling },
  });
  const mlConfig = normaliseerMeertaligConfig({ hoofdTaal: 'uk', talen: ['uk', 'nl', 'xx-bad'] }, 'uk');

  check(
    'багатомовність генерує hreflang, перемикач мов без JS і перекладає сторінку зі збереженням ID та валідності',
    hreflangs.includes('hreflang="uk"')
      && hreflangs.includes('hreflang="nl"')
      && hreflangs.includes('hreflang="x-default"')
      && !unsafeHreflangs.includes('javascript:')
      && wisselaar.html.includes('aria-current="page"')
      && (wisselaar.html.match(/sb-taal-link/g) || []).length === 3
      && !wisselaar.html.includes('<script')
      && !wisselaar.css.includes('!important')
      && vertaalRes.tekstLijst.length > 0
      && vertaaldDoc.site.titel === 'Studio Harmonie'
      && vertaaldDoc.paginas[0].titel === 'Start'
      && valideerSiteDocument(vertaaldDoc).ok === true
      && mlConfig.talen.length === 2,
  );

  // 7. Відкритий імпорт (ZIP round-trip + статичний HTML із небезпечними тегами)
  const zipBytes = maakSiteZip(startDoc);
  const zipRestore = importeerSiteUitZip(zipBytes);

  const vuileHtml = `<!DOCTYPE html>
  <html>
    <head>
      <title>Тестова сторінка</title>
      <meta name="description" content="Короткий опис" />
      <script>alert('xss')</script>
    </head>
    <body onload="evil()">
      <section>
        <h1>Привіт зі статики</h1>
        <p onclick="steal()">Абзац тексту для перевірки імпорту.</p>
        <a href="javascript:alert(1)">Зле посилання</a>
        <a href="https://tarasevych.com">Безпечне посилання</a>
        <img src="data:text/html,<script>1</script>" alt="Зле фото" />
        <img src="https://cdn.example.com/ok.webp" alt="Добре фото" />
        <iframe src="https://evil.example.com"></iframe>
      </section>
    </body>
  </html>`;

  const htmlIm = importeerSchoneHtmlNaarPagina(vuileHtml, { pad: '/', taal: 'uk' });
  const statischeZip = zipSync({ 'index.html': strToU8(vuileHtml) });
  const statischeZipIm = importeerSiteUitZip(statischeZip, { standaardTitel: 'Статичний ZIP', taal: 'uk' });
  const jsonImBad = importeerSiteUitJson('{bad json');

  // Перевірка розгортання <main><section>...</section></main>, вкладених <section>, безпробільного onload= і санітизації menu/galerij у JSON
  const compiledHtml = compileerSiteNaarStatisch(startDoc).bestanden['index.html'] || '';
  const compiledReimport = importeerSchoneHtmlNaarPagina(compiledHtml, { pad: '//demo///sub', taal: 'uk' });
  const genesteHtml = '<section><h1>Зовнішня</h1><section><p>Вкладена</p></section><p>Після вкладеної</p><img src="https://cdn.example.com/a.png"onload="evil()" alt="ok"/><script>x=1</script ></section>';
  const genesteIm = importeerSchoneHtmlNaarPagina(genesteHtml, { pad: '/nested', taal: 'uk' });

  const jsonMetEvilItems = JSON.parse(JSON.stringify(startDoc)) as typeof startDoc;
  jsonMetEvilItems.paginas[0].secties[0].kinderen.push(
    {
      id: 'evil-menu-1',
      soort: 'menu',
      items: [{ id: 'mi-1', titel: 'Зле меню', tekst: 'javascript:alert(1)' }],
      stijl: {},
    },
    {
      id: 'evil-gal-1',
      soort: 'galerij',
      items: [{ id: 'gi-1', titel: 'Зла галерея', src: 'data:text/html,<script>1</script>' }],
      stijl: {},
    },
  );
  const jsonEvilIm = importeerSiteUitJson(jsonMetEvilItems);
  const importedMenu = jsonEvilIm.doc?.paginas[0].secties[0].kinderen.find((e) => e.id === 'evil-menu-1');
  const importedGal = jsonEvilIm.doc?.paginas[0].secties[0].kinderen.find((e) => e.id === 'evil-gal-1');

  const alleKnoppen = htmlIm.pagina.secties.flatMap((s) => s.kinderen).filter((e) => e.soort === 'knop');
  const alleImgs = htmlIm.pagina.secties.flatMap((s) => s.kinderen).filter((e) => e.soort === 'afbeelding');

  check(
    'імпортер виконує повний ZIP round-trip, розгортає <main>/вкладені <section> і санітизує HTML та JSON menu/galerij',
    zipRestore.ok === true
      && zipRestore.doc !== undefined
      && zipRestore.doc.paginas.length === startDoc.paginas.length
      && valideerSiteDocument(zipRestore.doc).ok === true
      && valideerPagina(htmlIm.pagina).ok === true
      && htmlIm.waarschuwingen.some((w) => w.includes('script'))
      && htmlIm.waarschuwingen.some((w) => w.includes('on*-event'))
      && alleKnoppen.every((k) => k.actie?.doel !== 'javascript:alert(1)')
      && alleKnoppen.some((k) => k.actie?.doel === 'https://tarasevych.com')
      && alleImgs.every((im) => !im.src?.startsWith('data:text/html'))
      && alleImgs.some((im) => im.src === 'https://cdn.example.com/ok.webp')
      && compiledReimport.pagina.pad === '/demo/sub'
      && compiledReimport.pagina.secties.length === startDoc.paginas[0].secties.length
      && genesteIm.pagina.secties[0].kinderen.some((k) => k.tekst === 'Після вкладеної')
      && genesteIm.waarschuwingen.some((w) => w.includes('on*-event'))
      && genesteIm.waarschuwingen.some((w) => w.includes('script'))
      && jsonEvilIm.ok === true
      && importedMenu?.items?.[0].tekst === '#'
      && importedGal?.items?.[0].src === ''
      && statischeZipIm.ok === true
      && statischeZipIm.doc !== undefined
      && valideerSiteDocument(statischeZipIm.doc).ok === true
      && jsonImBad.ok === false,
  );

  // 8. Мовний закон і чистота модулів shared/* та backend/*
  const ruRe = new RegExp('[\\u0401\\u0451\\u042A\\u044A\\u042B\\u044B\\u042D\\u044D]');
  const alleBestanden = [
    'migrations/0373_sitebouwer_media_en_talen.sql',
    'shared/sitebouwer-animaties.ts',
    'shared/sitebouwer-meertalig.ts',
    'shared/sitebouwer-import.ts',
    'backend/sitebouwer-media.ts',
    'src/sitebouwer/BouwerMediaPaneel.tsx',
    'src/sitebouwer/BouwerAnimatieEnLightboxPaneel.tsx',
    'src/sitebouwer/BouwerMeertaligEnImportPaneel.tsx',
    'tests/eenheid/sitebouwer-004.test.ts',
  ];
  const vuileBestanden = alleBestanden.filter((rel) => ruRe.test(readFileSync(join(WORTEL, rel), 'utf8')));

  const pureShared = [
    'shared/sitebouwer-animaties.ts',
    'shared/sitebouwer-meertalig.ts',
    'shared/sitebouwer-import.ts',
  ];
  const sharedOvertredingen = pureShared.filter((rel) => {
    const src = readFileSync(join(WORTEL, rel), 'utf8');
    return /['"]node:/.test(src) || src.includes('.at(') || src.includes('.replaceAll(');
  });

  const mediaBackendSrc = readFileSync(join(WORTEL, 'backend/sitebouwer-media.ts'), 'utf8');
  const geenDirectVlaggenImport = !/from\s+['"][^'"]*vlaggen/.test(mediaBackendSrc);

  check(
    'усі 9 файлів дотримуються мовного закону, shared/*.ts не містять node:*/at/replaceAll, а backend без прямого імпорту vlaggen',
    vuileBestanden.length === 0 && sharedOvertredingen.length === 0 && geenDirectVlaggenImport,
  );

  return einde();
}
