// SITEBOUWER-005 (Етап 5) — наскрізні тести повної інтеграції: 12 шаблонів × 6 бренд-наборів × 2 мови,
// 16 секцій, CMS-репітери, Form v4, SVG-роздільники, анімації, Lightbox, SEO/JSON-LD, багатомовність,
// вітрина на власному домені, публічне приймання форм і аудит усіх файлів SiteBouwer.
import fs from 'node:fs';
import path from 'node:path';
import {
  BRAND_KITS,
  SECTIE_SJABLONEN,
  SITE_SJABLONEN,
  bouwStartSiteDocument,
  maakNieuwElement,
} from '../../shared/sitebouwer-sjablonen';
import { compileerSiteNaarStatisch, maakSiteZip } from '../../shared/sitebouwer-compiler';
import { valideerSiteDocument, veiligeAfbeeldingSrc } from '../../shared/sitebouwer-model';
import { standaardFormulierSchema } from '../../shared/sitebouwer-cms';
import { ACTIE_LABELS, categorieVan } from '../../shared/beheer-journaal';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import { behandelPubliekeFormulierInzending } from '../../backend/sitebouwer-cms-routes';
import { VITRINE_CSP, behandelVitrineVerzoek, geheugenSiteBouwerVitrineOpslag } from '../../backend/sitebouwer-vitrine';
import { checker } from './hulp/nep-google';
import type { Lade } from '../../shared/ruimte-scheiding';

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-005');
  // 1. Усі 12 шаблонів сайтів × 6 бренд-наборів × 2 мови = 144 документи валідні + 16 секцій
  let docsOk = BRAND_KITS.length === 6 && SITE_SJABLONEN.length >= 12 && SECTIE_SJABLONEN.length >= 16;
  for (const taal of ['uk', 'nl'] as const) {
    for (const sj of SITE_SJABLONEN) {
      for (const merk of BRAND_KITS) {
        const doc = bouwStartSiteDocument({
          id: `s-${sj.id}-${taal}-${merk.merkId}`,
          titel: `Тест ${sj.id}`,
          sjabloonId: sj.id,
          merkId: merk.merkId,
          taal,
        });
        if (!valideerSiteDocument(doc).ok) docsOk = false;
      }
    }
  }
  check('12 шаблонів сайтів × 6 бренд-наборів × 2 мови (144 документи) і 16 секцій проходять валідацію', docsOk, JSON.stringify({
    sites: SITE_SJABLONEN.length,
    secties: SECTIE_SJABLONEN.length,
  }));

  // 2. Розширений захист veiligeAfbeeldingSrc (AVIF / 2.9 МБ base64 / відносні медіа / блокування XSS)
  const validPng25Mb = `data:image/png;base64,${'A'.repeat(2_700_000)}`;
  const overGroot = `data:image/png;base64,${'A'.repeat(3_000_000)}`;
  const imgCheck = veiligeAfbeeldingSrc('data:image/avif;base64,AAAA') === 'data:image/avif;base64,AAAA'
    && veiligeAfbeeldingSrc(validPng25Mb).startsWith('data:image/png;base64,')
    && veiligeAfbeeldingSrc('/api/owner/sitebouwer/media/m-123') === '/api/owner/sitebouwer/media/m-123'
    && veiligeAfbeeldingSrc(overGroot) === ''
    && veiligeAfbeeldingSrc('http://insecure.example/x.png') === ''
    && veiligeAfbeeldingSrc('javascript:alert(1)') === ''
    && veiligeAfbeeldingSrc('data:image/svg+xml;base64,PHN2Zz4=') === '';
  check('veiligeAfbeeldingSrc підтримує AVIF і base64 до 2.9 МБ та блокує http/svg/javascript', imgCheck);

  // 3. Наскрізна компіляція: CMS-репітер + Form v4 + SVG-роздільник + Lightbox + SEO/JSON-LD + Багатомовність + LCP
  const lade: Lade = { userId: 'u-stage5', ruimte: 'prive' };
  const siteOpslag = geheugenSiteBouwerOpslag();
  const cmsOpslag = geheugenSiteBouwerCmsOpslag({
    vindSiteOpSlug: async (slug) => {
      const pub = await siteOpslag.haalGepubliceerdeSiteOpSlug(slug);
      return pub ? { id: pub.site.id, userId: lade.userId, ruimte: lade.ruimte, status: pub.site.status } : null;
    },
  });
  const vitrineOpslag = geheugenSiteBouwerVitrineOpslag(siteOpslag);

  const basisDoc = await siteOpslag.maakSite(lade, {
    titel: 'Студія Горизонт',
    slug: 'studio-horizont',
    sjabloonId: 'winkel',
    taal: 'uk',
  });
  const gezaaid = await cmsOpslag.zaaiVerticalCollectie(lade, {
    siteId: basisDoc.site.id,
    verticalId: 'tarieven',
    taal: 'uk',
  });
  const collectie = gezaaid.collectie;
  const item = gezaaid.items[1];
  const stdForm = standaardFormulierSchema(basisDoc.site.id, 'uk');
  const form = await cmsOpslag.maakFormulier(lade, {
    siteId: basisDoc.site.id,
    sleutel: stdForm.sleutel,
    titel: stdForm.titel,
    omschrijving: stdForm.omschrijving,
    velden: stdForm.velden,
    stappen: stdForm.stappen,
    instellingen: stdForm.instellingen,
  });

  const repEl = maakNieuwElement('repeater', 'uk', basisDoc.site.thema);
  repEl.cmsBinding = {
    id: 'rep-1',
    collectieSleutel: collectie.sleutel,
    indeling: 'kaarten',
    kolommen: 3,
    limiet: 6,
    alleenGepubliceerd: true,
    veldMapping: { titelVeld: 'naam', subtekstVeld: 'kenmerken', prijsVeld: 'prijs_maand' },
  };
  const formEl = maakNieuwElement('formulier', 'uk', basisDoc.site.thema);
  formEl.formulierId = form.id;
  const img1 = { ...maakNieuwElement('afbeelding', 'uk', basisDoc.site.thema), src: 'https://cdn.example/hero.webp', alt: 'Головне фото' };
  const img2 = { ...maakNieuwElement('afbeelding', 'uk', basisDoc.site.thema), src: 'https://cdn.example/sub.webp', alt: 'Друге фото' };

  const homePag = basisDoc.paginas[0];
  await siteOpslag.bewaarSiteMeta(lade, {
    siteId: basisDoc.site.id,
    verwachteVersie: basisDoc.site.versie,
    talen: {
      hoofdTaal: 'uk',
      talen: ['uk', 'nl'],
      varianten: {
        nl: {
          taal: 'nl',
          actief: true,
          siteTitel: 'Horizont Studio',
          paginas: {
            [homePag.id]: {
              titel: 'Horizont Studio',
              seoTitel: 'Horizont Studio — Koffie & Kwaliteit Online',
              seoBeschrijving: 'Bestel professionele koffiemachines online met directe levering en garantie.',
            },
          },
        },
      },
    },
  });
  await siteOpslag.bewaarPagina(lade, {
    siteId: basisDoc.site.id,
    paginaId: homePag.id,
    verwachteVersie: homePag.versie,
    seoUitgebreid: {
      schemaSoort: 'Product',
      ogType: 'website',
      ogImage: 'https://cdn.example/og.jpg',
    },
    lightboxen: [
      {
        id: 'promo-box',
        naam: 'Акція',
        titel: 'Знижка -15%',
        tekst: 'Діє на перше замовлення до кінця тижня.',
        knopTekst: 'Замовити',
        knopHref: '#form',
        trigger: 'knop',
        achtergrond: '#ffffff',
        tekstKleur: '#0f172a',
      },
    ],
    secties: [
      {
        ...homePag.secties[0],
        animatie: { soort: 'fade-up', duurMs: 400, vertragingMs: 0 },
        verdelerOnder: { soort: 'golf', kleur: '#ffffff', hoogtePx: 48 },
        kinderen: [img1, img2, repEl, formEl],
      },
      ...homePag.secties.slice(1),
    ],
  });
  const pub = await siteOpslag.publiceerSite(lade, basisDoc.site.id, 'Stage 5 test');
  await vitrineOpslag.koppelDomein(lade, basisDoc.site.id, { domeinHost: 'horizont.example.com', isPrimair: true, status: 'actief' });
  await vitrineOpslag.zetRedirect(lade, basisDoc.site.id, { vanPad: '/oud', naarPad: '/', statusCode: 301, actief: true });

  const gecompileerd = compileerSiteNaarStatisch((await siteOpslag.laadSite(lade, basisDoc.site.id))!.doc, {
    basisUrl: 'https://horizont.example.com',
    actieUrlFormulieren: '/api/vitrine/inzending',
    cmsCollecties: [collectie],
    cmsItems: [item],
    formulieren: [form],
  });
  const idxHtml = gecompileerd.bestanden['index.html'] || '';
  const nlHtml = gecompileerd.bestanden['nl/index.html'] || '';
  const css = gecompileerd.bestanden['assets/site.css'] || '';
  const zipBytes = maakSiteZip((await siteOpslag.laadSite(lade, basisDoc.site.id))!.doc, {
    cmsCollecties: [collectie],
    cmsItems: [item],
    formulieren: [form],
  });

  const compChecks = {
    pub: pub.site.status === 'gepubliceerd',
    cms: idxHtml.includes('Зростання'),
    form: idxHtml.includes('action="/api/vitrine/inzending"'),
    verdeler: idxHtml.includes('sb-verdeler'),
    lightbox: idxHtml.includes('sb-lb-overlay') && idxHtml.includes('Знижка -15%'),
    jsonLd: idxHtml.includes('application/ld+json'),
    lcpHigh: idxHtml.includes('fetchpriority="high" decoding="sync"'),
    lcpLazy: idxHtml.includes('loading="lazy" decoding="async"'),
    hreflang: idxHtml.includes('hreflang="nl"'),
    nlHtml: nlHtml.includes('Horizont Studio'),
    noScript: !idxHtml.includes('<script>'),
    noImportant: !css.includes('!important'),
    zipLen: zipBytes.length > 2000,
  };
  check(
    'Компілятор Етапу 5 генерує CMS, Form v4, SVG-роздільник, Lightbox, SEO/JSON-LD, LCP і мовні версії без !important і <script>',
    Object.values(compChecks).every(Boolean),
    JSON.stringify(compChecks),
  );

  // 4. Вітрина на власному домені + 301 + /nl/ + публічне приймання форми
  const vHome = await behandelVitrineVerzoek(
    { host: 'horizont.example.com', pad: '/', methode: 'GET' },
    { vitrineOpslag, siteOpslag, cmsOpslag },
  );
  const vNl = await behandelVitrineVerzoek(
    { host: 'horizont.example.com', pad: '/nl', methode: 'GET' },
    { vitrineOpslag, siteOpslag, cmsOpslag },
  );
  const v301 = await behandelVitrineVerzoek(
    { host: 'horizont.example.com', pad: '/oud', methode: 'GET' },
    { vitrineOpslag, siteOpslag, cmsOpslag },
  );
  check(
    'Вітрина обслуговує власний домен (CMS + CSP form-action self), /nl та 301-перенаправлення',
    vHome.status === 200
      && vHome.body.includes('Зростання')
      && vHome.headers['Content-Security-Policy'] === VITRINE_CSP
      && VITRINE_CSP.includes("form-action 'self'")
      && vNl.status === 200
      && vNl.body.includes('Horizont Studio')
      && v301.status === 301
      && v301.headers.Location === '/',
  );

  const formUitRes = await behandelPubliekeFormulierInzending(
    {
      event: { headers: { 'x-forwarded-for': '198.51.100.1' } },
      body: { siteSlug: 'studio-horizont', formulierId: form.id, waarden: {} },
    },
    { vlagPubliekAan: async () => false, opslag: cmsOpslag },
  );
  const formRes = await behandelPubliekeFormulierInzending(
    {
      event: { headers: { 'x-forwarded-for': '198.51.100.1' } },
      body: {
        siteSlug: 'studio-horizont',
        formulierId: form.id,
        waarden: { naam: 'Олена', email: 'olena@example.com', bericht: 'Хочу замовити кавоварку', gdpr: true },
      },
    },
    {
      vlagPubliekAan: async () => true,
      opslag: cmsOpslag,
      rateLimitFn: async () => ({ ok: true, remaining: 10, resetAt: Date.now() + 60_000, retryAfter: 0 }),
      auditFn: async () => undefined,
    },
  );
  const inzendingen = await cmsOpslag.lijstInzendingen(lade, { siteId: basisDoc.site.id, formulierId: form.id });
  check(
    'Публічний маршрут приймання форм блокує вимкнений прапорець (403), зберігає заявку й ізолює за власником',
    formUitRes.statusCode === 403 && formRes.statusCode === 200 && inzendingen.length === 1 && inzendingen[0].contact.email === 'olena@example.com',
  );

  // 5. Перевірка ACTIE_LABELS і відсутності русизмів / !important / zoom: / position: fixed / подвійної JSON-серіалізації
  const alleSbActies = Object.keys(ACTIE_LABELS).filter((k) => k.startsWith('owner.sitebouwer.') || k.startsWith('vitrine.'));
  const alleInIntegraties = alleSbActies.length >= 30 && alleSbActies.every((k) => categorieVan(k) === 'integraties');
  check('Усі 30+ подій SiteBouwer/Vitrine зареєстровані в ACTIE_LABELS під категорією integraties', alleInIntegraties, String(alleSbActies.length));

  const opslagBron = fs.readFileSync(path.join(process.cwd(), 'backend/sitebouwer-opslag.ts'), 'utf8');
  const seoPaneelBron = fs.readFileSync(path.join(process.cwd(), 'src/sitebouwer/BouwerSeoDomeinPaneel.tsx'), 'utf8');
  const homeKnopDoc = {
    ...basisDoc,
    paginas: [{
      ...homePag,
      secties: [{
        ...homePag.secties[0],
        kinderen: [{ ...maakNieuwElement('knop', 'uk', basisDoc.site.thema), actie: { soort: 'pagina' as const, doel: '/' } }],
      }],
    }],
  };
  const homeKnopHtml = compileerSiteNaarStatisch(homeKnopDoc, { basisPad: '' }).bestanden['index.html'] || '';
  check(
    'Регресійні перевірки: без подвійного jsonbTekst(JSON.stringify), seoUitgebreid у панелі та коректний href="/"',
    !opslagBron.includes('jsonbTekst(JSON.stringify') && seoPaneelBron.includes('seoUitgebreid') && homeKnopHtml.includes('href="/"'),
  );

  const ruRe = new RegExp('[\\u0401\\u0451\\u042A\\u044A\\u042B\\u044B\\u042D\\u044D]');
  const root = process.cwd();
  const scanDirs = [
    ...fs.readdirSync(path.join(root, 'shared')).filter((f) => f.startsWith('sitebouwer-')).map((f) => path.join('shared', f)),
    ...fs.readdirSync(path.join(root, 'backend')).filter((f) => f.startsWith('sitebouwer-')).map((f) => path.join('backend', f)),
    ...fs.readdirSync(path.join(root, 'src', 'sitebouwer')).map((f) => path.join('src', 'sitebouwer', f)),
    'migrations/0370_sitebouwer_v1.sql',
    'migrations/0371_sitebouwer_cms_en_formulieren.sql',
    'migrations/0372_sitebouwer_domein_seo_en_bruggen.sql',
    'migrations/0373_sitebouwer_media_en_talen.sql',
  ];
  let schoon = true;
  for (const rel of scanDirs) {
    const tekst = fs.readFileSync(path.join(root, rel), 'utf8');
    if (ruRe.test(tekst)) {
      console.error('Ru char found in', rel);
      schoon = false;
    }
    if (rel.startsWith('src')) {
      if (tekst.includes('!important') || /\bzoom\s*:/i.test(tekst) || /position\s*:\s*fixed/i.test(tekst)) {
        console.error('Forbidden CSS in', rel);
        schoon = false;
      }
    }
  }
  check('Усі файли SiteBouwer не містять російських літер, !important, zoom: і position: fixed', schoon);

  return einde();
}
