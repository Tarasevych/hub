// SITEBOUWER-008 (Трек 5B: SB-VNEXT-46 .. SB-VNEXT-54) — безлімітна CMS (16 типів), динамічна маршрутизація, двигун Блогу, форми v4 без квот і безпечний тестовий режим.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  CMS_VELD_LABELS,
  CMS_VELD_SOORTEN,
  STANDAARD_CMS_RECHTEN,
  exporteerCmsCsv,
  exporteerCmsJson,
  magCmsActieUitvoeren,
  parseerCmsCsv,
  parseerCmsJson,
  standaardFormulierSchema,
  valideerCmsCollectie,
  valideerCmsItem,
  valideerFormulierInzending,
  valideerFormulierSchema,
  veiligCsvCel,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import {
  FORMULIER_V2_ONBEPERKT,
  berekenFormulierVeldGridKlassen,
  berekenLeestijdMinuten,
  bouwBlogPostingJsonLd,
  bouwBlogPostingJsonLdScript,
  bouwFormulierV2Css,
  evalueerFormulierRegels,
  genereerBlogAtomXml,
  genereerBlogRssXml,
  losDynamischeCmsRouteOp,
  maakStandaardVoorwaardelijkeRegel,
  normaliseerPreviewSubpad,
  renderBlogBerichtHtml,
  renderBlogOverzichtHtml,
  renderFormulierV2Html,
  valideerBlogReactieInvoer,
  valideerEnNormaliseerBlogBericht,
  valideerFormulierInzendingV2,
  volgendeFormulierStaat,
  type BlogBericht,
  type BlogReactie,
  type FormulierVoorwaardelijkeRegel,
} from '../../shared/sitebouwer-blog-en-formulieren-v2';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import {
  behandelPubliekeFormulierInzending,
  createSiteBouwerCmsRoutes,
  createSiteBouwerPubliekeBlogRoutes,
} from '../../backend/sitebouwer-cms-routes';

const WORTEL = process.cwd();
const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function jsonBody(res: { statusCode: number; body: string }): Record<string, unknown> {
  return JSON.parse(res.body) as Record<string, unknown>;
}

function nepEvent(ip = '198.51.100.42', headers: Record<string, string> = {}) {
  return {
    headers: { host: 'tarasevych.com', 'x-forwarded-for': ip, ...headers },
    requestContext: { http: { sourceIp: ip } },
  } as never;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-cms-blog-formulieren');

  // -------------------------------------------------------------------------
  // 1. SB-VNEXT-46, 47: 16 типів полів CMS, права, санітизація та CSV-захист
  // -------------------------------------------------------------------------
  check(
    'CMS_VELD_SOORTEN містить рівно 16 типів полів включно з 5 новими',
    CMS_VELD_SOORTEN.length === 16
      && ['datum_tijd', 'galerij', 'email', 'tags', 'json'].every((s) =>
        CMS_VELD_SOORTEN.includes(s as (typeof CMS_VELD_SOORTEN)[number])
        && Boolean(CMS_VELD_LABELS[s as (typeof CMS_VELD_SOORTEN)[number]]?.uk)
        && Boolean(CMS_VELD_LABELS[s as (typeof CMS_VELD_SOORTEN)[number]]?.nl),
      ),
    `aantal=${CMS_VELD_SOORTEN.length}`,
  );

  const testCollectie: CmsCollectie = {
    id: 'col-16',
    siteId: 'site-1',
    sleutel: 'kataloh',
    naam: 'Каталог робіт',
    omschrijving: 'Опис каталогу',
    dynamischeRoute: '/kataloh',
    velden: CMS_VELD_SOORTEN.map((soort, idx) => ({
      id: `v-${idx}`,
      sleutel: `veld_${soort}`,
      label: CMS_VELD_LABELS[soort].uk,
      soort,
      ...(soort === 'keuze' ? { opties: ['Стандарт', 'Преміум'] } : {}),
    })),
    rechten: { ...STANDAARD_CMS_RECHTEN },
    versie: 1,
    aangemaaktOp: '2026-12-01T10:00:00.000Z',
    bijgewerktOp: '2026-12-01T10:00:00.000Z',
  };

  const colVal = valideerCmsCollectie(testCollectie);
  check('valideerCmsCollectie приймає колекцію з усіма 16 типами полів та динамічним маршрутом', colVal.ok, colVal.fouten.join(','));

  const geldigItemVal = valideerCmsItem(testCollectie, {
    veld_tekst: 'Проект А',
    veld_rijk_tekst: '<p>Текст <script>alert(1)</script><a href="javascript:alert(2)">x</a></p>',
    veld_getal: '42',
    veld_prijs: 199.5,
    veld_boolean: 'так',
    veld_datum: '2026-12-14',
    veld_datum_tijd: '2026-12-14T15:30:00Z',
    veld_afbeelding: 'https://cdn.example.com/foto.jpg',
    veld_galerij: 'https://cdn.example.com/1.jpg; https://cdn.example.com/2.jpg; https://cdn.example.com/1.jpg',
    veld_url: 'https://tarasevych.com/demo',
    veld_email: '  Test.User@Example.COM ',
    veld_keuze: 'Преміум',
    veld_tags: 'дизайн, сайт, дизайн, <script>',
    veld_referentie: 'item-ref-1',
    veld_meervoudige_referentie: ['r1', 'r2'],
    veld_json: '{"a": 1, "sub": {"b": true}}',
  });
  check(
    'valideerCmsItem валідує та нормалізує всі 16 типів полів включно з новими 5',
    geldigItemVal.ok
      && geldigItemVal.genormaliseerd.veld_email === 'test.user@example.com'
      && Array.isArray(geldigItemVal.genormaliseerd.veld_galerij)
      && (geldigItemVal.genormaliseerd.veld_galerij as string[]).length === 2
      && Array.isArray(geldigItemVal.genormaliseerd.veld_tags)
      && (geldigItemVal.genormaliseerd.veld_tags as string[]).includes('дизайн')
      && typeof geldigItemVal.genormaliseerd.veld_datum_tijd === 'string'
      && (geldigItemVal.genormaliseerd.veld_datum_tijd as string).includes('2026-12-14T15:30:00')
      && !String(geldigItemVal.genormaliseerd.veld_rijk_tekst).includes('<script>'),
  );

  // Прототипне забруднення в JSON-полі відкидається без винятку, а небезпечні URL/email/галерея блокуються
  const protoJsonTest = valideerCmsItem(testCollectie, {
    veld_json: '{"veilig": 1, "__proto__": {"admin": true}, "constructor": {"x": 1}}',
  });
  const geparsedJsonObj = protoJsonTest.genormaliseerd.veld_json as Record<string, unknown>;
  check(
    'поле json відкидає __proto__ та constructor, зберігаючи безпечні ключі',
    protoJsonTest.ok
      && geparsedJsonObj.veilig === 1
      && !Object.prototype.hasOwnProperty.call(geparsedJsonObj, '__proto__')
      && !Object.prototype.hasOwnProperty.call(geparsedJsonObj, 'constructor'),
  );

  const onveiligItemVal = valideerCmsItem(testCollectie, {
    veld_email: 'не-пошта',
    veld_url: 'javascript:alert(1)',
    veld_galerij: ['https://cdn.example.com/ok.jpg', 'javascript:alert(9)'],
    veld_json: '{невалідний json',
  });
  check(
    'valideerCmsItem відхиляє невалідний email, javascript: в url/galerij та пошкоджений json',
    !onveiligItemVal.ok
      && onveiligItemVal.fouten.includes('ONGELDIGE_EMAIL:veld_email')
      && onveiligItemVal.fouten.includes('ONVEILIGE_URL:veld_url')
      && onveiligItemVal.fouten.includes('ONVEILIGE_AFBEELDING:veld_galerij')
      && onveiligItemVal.fouten.includes('ONGELDIGE_JSON:veld_json'),
  );

  // Захист CSV-формул (включно з початковим пробілом) та безлімітний експорт/імпорт (75 полів, 230 записів)
  check(
    'veiligCsvCel нейтралізує = + - @ та пробіл+формула',
    veiligCsvCel('=SUM(A1)') === '"\'=SUM(A1)"'
      && veiligCsvCel(' =cmd|calc') === '"\' =cmd|calc"'
      && veiligCsvCel('+44123') === '"\'+44123"'
      && veiligCsvCel('@import') === '"\'@import"',
  );

  const onbeperkteVeldenCol: CmsCollectie = {
    ...testCollectie,
    id: 'col-75',
    sleutel: 'velden75',
    velden: Array.from({ length: 75 }, (_, i) => ({
      id: `f-${i}`,
      sleutel: `veld_${i + 1}`,
      label: `Поле ${i + 1}`,
      soort: i === 0 ? 'tekst' : i % 2 === 0 ? 'email' : 'tags',
    })),
  };
  check('колекція з 75 полями валідується без штучної квоти', valideerCmsCollectie(onbeperkteVeldenCol).ok);

  const veelItems: CmsItem[] = Array.from({ length: 230 }, (_, i) => ({
    id: `it-${i}`,
    collectieId: 'col-16',
    siteId: 'site-1',
    slug: `robota-${i + 1}`,
    status: i % 2 === 0 ? 'gepubliceerd' : 'concept',
    volgorde: i,
    waarden: {
      veld_tekst: i === 0 ? '=HYPERLINK("https://evil.test","tap")' : `Робота ${i + 1}`,
      veld_email: `user${i}@example.com`,
      veld_tags: ['тег1', 'тег2'],
    },
    versie: 1,
    aangemaaktOp: '2026-12-01T10:00:00.000Z',
    bijgewerktOp: '2026-12-01T10:00:00.000Z',
  }));
  const csvTekst = exporteerCmsCsv(testCollectie, veelItems);
  const csvTerug = parseerCmsCsv(csvTekst, testCollectie);
  const jsonTekst = exporteerCmsJson(testCollectie, veelItems);
  const jsonTerug = parseerCmsJson(jsonTekst, testCollectie);
  check(
    'CSV та JSON експорт/імпорт без лімітів повертають усі 230 записів і зберігають захист формул',
    csvTekst.includes("'=HYPERLINK")
      && csvTerug.rijen.length === 230
      && csvTerug.rijen[0].waarden.veld_tekst === '=HYPERLINK("https://evil.test","tap")'
      && jsonTerug.rijen.length === 230,
  );

  check(
    'magCmsActieUitvoeren дотримується гранулярних прав iedereen / ingelogd / auteur / eigenaar',
    magCmsActieUitvoeren({ lezen: 'iedereen', aanmaken: 'ingelogd', bewerken: 'auteur', verwijderen: 'eigenaar' }, 'lezen', 'bezoeker')
      && !magCmsActieUitvoeren({ lezen: 'ingelogd', aanmaken: 'eigenaar', bewerken: 'eigenaar', verwijderen: 'eigenaar' }, 'lezen', 'bezoeker')
      && magCmsActieUitvoeren({ lezen: 'ingelogd', aanmaken: 'ingelogd', bewerken: 'auteur', verwijderen: 'eigenaar' }, 'aanmaken', 'ingelogd')
      && magCmsActieUitvoeren({ lezen: 'ingelogd', aanmaken: 'ingelogd', bewerken: 'auteur', verwijderen: 'eigenaar' }, 'bewerken', 'auteur')
      && !magCmsActieUitvoeren({ lezen: 'ingelogd', aanmaken: 'ingelogd', bewerken: 'auteur', verwijderen: 'eigenaar' }, 'verwijderen', 'auteur')
      && magCmsActieUitvoeren({ lezen: 'eigenaar', aanmaken: 'eigenaar', bewerken: 'eigenaar', verwijderen: 'eigenaar' }, 'verwijderen', 'eigenaar'),
  );

  // -------------------------------------------------------------------------
  // 2. SB-VNEXT-48, 50: Маршрутизатор динамічних сторінок CMS та Preview F5
  // -------------------------------------------------------------------------
  check(
    'normaliseerPreviewSubpad коректно очищує префікси /s/:siteSlug та /preview',
    normaliseerPreviewSubpad('/s/mijn-site/bericht/pershyi-post?preview=1') === '/bericht/pershyi-post'
      && normaliseerPreviewSubpad('/preview/kataloh/robota-1') === '/kataloh/robota-1',
  );

  const pubItem: CmsItem = {
    id: 'it-pub',
    collectieId: 'col-16',
    siteId: 'site-1',
    slug: 'kuchnia-modern',
    status: 'gepubliceerd',
    volgorde: 1,
    waarden: { veld_tekst: 'Кухня Модерн', veld_prijs: 2400, veld_afbeelding: 'https://cdn.example.com/k.jpg' },
    gepubliceerdeWaarden: { veld_tekst: 'Кухня Модерн', veld_prijs: 2400, veld_afbeelding: 'https://cdn.example.com/k.jpg' },
    versie: 2,
    aangemaaktOp: '2026-12-01T10:00:00.000Z',
    bijgewerktOp: '2026-12-02T10:00:00.000Z',
  };
  const draftItem: CmsItem = {
    ...pubItem,
    id: 'it-draft',
    slug: 'chernietka-proekt',
    status: 'concept',
    waarden: { veld_tekst: 'Чернетка проєкту' },
    gepubliceerdeWaarden: undefined,
  };

  const routeOverzicht = losDynamischeCmsRouteOp('/kataloh', [testCollectie], [pubItem, draftItem], {
    siteTitel: 'Студія Світанок',
    siteUrl: 'https://tarasevych.com',
    taal: 'uk',
  });
  const routeDetail = losDynamischeCmsRouteOp('/kataloh/kuchnia-modern', [testCollectie], [pubItem, draftItem], {
    siteTitel: 'Студія Світанок',
    siteUrl: 'https://tarasevych.com',
    sjabloonTitel: '{{veld_tekst}} — {{collectie.naam}}',
    taal: 'uk',
  });
  const routeDraftLive = losDynamischeCmsRouteOp('/kataloh/chernietka-proekt', [testCollectie], [pubItem, draftItem], {
    voorbeeldModus: false,
  });
  const routeDraftPreview = losDynamischeCmsRouteOp('/s/svitanok/kataloh/chernietka-proekt', [testCollectie], [pubItem, draftItem], {
    voorbeeldModus: true,
    taal: 'uk',
  });

  check(
    'losDynamischeCmsRouteOp розпізнає /{collectie} та /{collectie}/{slug} із підстановкою SEO та F5 Preview',
    routeOverzicht?.gevonden === true
      && routeOverzicht.soort === 'cms-overzicht'
      && routeOverzicht.items?.length === 1
      && routeDetail?.gevonden === true
      && routeDetail.soort === 'cms-detail'
      && routeDetail.seo.titel === 'Кухня Модерн — Каталог робіт'
      && routeDetail.html.includes('Кухня Модерн')
      && routeDraftLive === null
      && routeDraftPreview?.gevonden === true
      && routeDraftPreview.voorbeeldModus === true
      && routeDraftPreview.item?.slug === 'chernietka-proekt',
  );

  // -------------------------------------------------------------------------
  // 3. SB-VNEXT-49, 50: Вбудований двигун Блогу (RSS, Atom, JSON-LD, коментарі, API)
  // -------------------------------------------------------------------------
  const langTekst = Array.from({ length: 420 }, (_, i) => `слово${i}`).join(' ');
  check(
    'berekenLeestijdMinuten коректно рахує час читання за 200 сл/хв',
    berekenLeestijdMinuten('<p>Коротко</p>') === 1 && berekenLeestijdMinuten(`<p>${langTekst}</p>`) === 3,
  );

  const normBlog = valideerEnNormaliseerBlogBericht({
    titel: 'Як ми створювали сучасну вітальню',
    inhoudHtml: '<p>Початок</p><script>alert(1)</script><img src="x" onerror="alert(2)"><h2>Деталі</h2>',
    omslagMediaUrl: 'https://cdn.example.com/blog-cover.jpg',
    auteurNaam: 'Олена Тарасевич',
    categorie: 'Дизайн',
    tags: ['інтер’єр', 'освітлення', 'інтер’єр'],
    status: 'gepubliceerd',
  });
  check(
    'valideerEnNormaliseerBlogBericht санітизує HTML та формує slug, теги і час читання',
    normBlog.ok
      && normBlog.genormaliseerd.slug === 'yak-my-stvoryuvaly-suchasnu-vitalnyu'
      && !normBlog.genormaliseerd.inhoudHtml.includes('<script>')
      && !normBlog.genormaliseerd.inhoudHtml.includes('onerror')
      && normBlog.genormaliseerd.tags.length === 2,
  );

  const slechteOmslag = valideerEnNormaliseerBlogBericht({
    titel: 'Тест',
    omslagMediaUrl: 'javascript:alert(1)',
  });
  check('valideerEnNormaliseerBlogBericht відхиляє небезпечний omslagMediaUrl', !slechteOmslag.ok);

  const opslag = geheugenSiteBouwerCmsOpslag({
    vindSiteOpSlug: async (slug) =>
      slug === 'svitanok' ? { id: 'site-1', userId: 'eigenaar-1', ruimte: 'prive', status: 'gepubliceerd' } : null,
  });
  const ladeOwner = { userId: 'eigenaar-1', ruimte: 'prive' as const };
  const ladeTech = { userId: 'eigenaar-1', ruimte: 'technisch' as const };

  // Ізоляція колекції за (userId, ruimte) та збереження dynamischeRoute
  const bewCol = await opslag.maakCollectie(ladeOwner, {
    siteId: 'site-1',
    sleutel: 'kataloh',
    naam: 'Каталог',
    dynamischeRoute: '/kataloh',
    velden: [{ id: 'f1', sleutel: 'titel', label: 'Назва', soort: 'tekst', verplicht: true }],
  });
  const colTech = await opslag.lijstCollecties(ladeTech, 'site-1');
  check(
    'CMS opslag зберігає dynamischeRoute та ізолює колекції між privé і technisch',
    bewCol.dynamischeRoute === '/kataloh' && colTech.length === 0,
  );

  const post1 = await opslag.bewaarBlogBericht(ladeOwner, {
    siteId: 'site-1',
    titel: 'Перша стаття блогу',
    inhoudHtml: '<p>Корисний матеріал про дизайн інтер’єру.</p>',
    auteurNaam: 'Олена',
    categorie: 'Поради',
    tags: ['поради', '2026'],
    status: 'gepubliceerd',
  });
  const postConcept = await opslag.bewaarBlogBericht(ladeOwner, {
    siteId: 'site-1',
    titel: 'Чернетка статті',
    inhoudHtml: '<p>Ще не опубліковано</p>',
    status: 'concept',
  });

  // Перевірка 409 при застарілій версії блогу
  let hadConflict = false;
  try {
    await opslag.bewaarBlogBericht(ladeOwner, {
      siteId: 'site-1',
      berichtId: post1.id,
      verwachteVersie: 99,
      titel: 'Конфлікт',
    });
  } catch (err) {
    hadConflict = (err as { status?: number })?.status === 409;
  }
  check('bewaarBlogBericht повертає 409 при конфлікті версій та ізолює ruimte', hadConflict && (await opslag.lijstBlogBerichten(ladeTech, { siteId: 'site-1' })).length === 0);

  // Динамічні маршрути Блогу /blog та /bericht/:slug + /post/:slug (F5 та Preview)
  const allePosts = await opslag.lijstBlogBerichten(ladeOwner, { siteId: 'site-1' });
  const blogOverzichtRoute = losDynamischeCmsRouteOp('/blog', [], [], {
    siteTitel: 'Світанок',
    siteUrl: 'https://tarasevych.com',
    blogBerichten: allePosts,
  });
  const blogPostAliasRoute = losDynamischeCmsRouteOp('/s/svitanok/post/' + post1.slug, [], [], {
    siteTitel: 'Світанок',
    siteUrl: 'https://tarasevych.com',
    blogBerichten: allePosts,
  });
  const blogConceptPreview = losDynamischeCmsRouteOp('/bericht/' + postConcept.slug, [], [], {
    siteTitel: 'Світанок',
    blogBerichten: allePosts,
    voorbeeldModus: true,
  });
  check(
    'losDynamischeCmsRouteOp розпізнає /blog, /post/:slug та чернетку у voorbeeldModus',
    blogOverzichtRoute?.soort === 'blog-overzicht'
      && blogOverzichtRoute.blogBerichten?.length === 1
      && blogPostAliasRoute?.soort === 'blog-bericht'
      && blogPostAliasRoute.seo.jsonLd['@type'] === 'BlogPosting'
      && blogConceptPreview?.soort === 'blog-bericht'
      && blogConceptPreview.voorbeeldModus === true,
  );

  // RSS 2.0, Atom 1.0 та безпечний JSON-LD
  const rssXml = genereerBlogRssXml({ siteTitel: 'Світанок', siteUrl: 'https://tarasevych.com', berichten: allePosts });
  const atomXml = genereerBlogAtomXml({ siteTitel: 'Світанок', siteUrl: 'https://tarasevych.com', berichten: allePosts });
  const blogJsonLdObj = bouwBlogPostingJsonLd(post1, { siteTitel: 'Світанок', siteUrl: 'https://tarasevych.com' });
  const scriptJsonLd = bouwBlogPostingJsonLdScript({ ...post1, titel: 'Тест </script><img src=x>' }, {
    siteTitel: 'Світанок',
    siteUrl: 'https://tarasevych.com',
  });
  const lijstHtml = renderBlogOverzichtHtml(allePosts, { siteTitel: 'Світанок', taal: 'uk' });
  const detailHtml = renderBlogBerichtHtml(post1, [], { siteTitel: 'Світанок', siteUrl: 'https://tarasevych.com', taal: 'uk' });
  check(
    'RSS 2.0, Atom, JSON-LD і HTML-рендерери Блогу публікують лише gepubliceerd та екранують </script>',
    rssXml.includes('<rss version="2.0"')
      && rssXml.includes(post1.titel)
      && !rssXml.includes(postConcept.titel)
      && atomXml.includes('<feed xmlns="http://www.w3.org/2005/Atom"')
      && blogJsonLdObj['@type'] === 'BlogPosting'
      && !scriptJsonLd.includes('</script><img')
      && lijstHtml.includes('sb-blog-overzicht')
      && detailHtml.includes('application/ld+json'),
  );

  // Валідація коментаря, honeypot, модерація та публічні маршрути блогу
  const spamReactieCheck = valideerBlogReactieInvoer({
    auteurNaam: 'Бот',
    inhoud: 'Купіть спам',
    __hp_website: 'https://spam.example',
  });
  check('valideerBlogReactieInvoer зупиняє бота через honeypot', spamReactieCheck.isSpam && !spamReactieCheck.ok);

  const pubBlogRoutes = createSiteBouwerPubliekeBlogRoutes({
    opslag,
    rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
  });

  const reactieRes = await pubBlogRoutes['POST /api/vitrine/blog/reactie'][0]({
    event: nepEvent(),
    body: {
      siteSlug: 'svitanok',
      berichtSlug: post1.slug,
      auteurNaam: 'Марія',
      auteurEmail: 'maria@example.com',
      inhoud: 'Чудова стаття! <b>Дякую</b>',
    },
  } as never);
  const reactieData = jsonBody(reactieRes);
  const nieuweReactie = reactieData.reactie as BlogReactie;

  const voorModeratiePub = jsonBody(
    await pubBlogRoutes['GET /api/vitrine/blog/overzicht'][0]({
      event: nepEvent(),
      query: { siteSlug: 'svitanok' },
    } as never),
  );
  const voorList = ((voorModeratiePub.reactiesPerBericht as Record<string, BlogReactie[]>)[post1.id]) || [];

  // Модерація власником через owner route
  const ownerRoutes = createSiteBouwerCmsRoutes({
    requireSession: async () => ({ user: { id: 'eigenaar-1', email: 'e@example.com', rol: 'owner' } }) as never,
    vlagAan: async () => true,
    opslag,
    ladeFn: async () => ladeOwner,
    auditFn: async () => undefined as never,
    rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
  });
  const modRes = jsonBody(
    await ownerRoutes['POST /api/owner/sitebouwer/cms/blog/reacties/modereren'][0]({
      event: nepEvent(),
      body: { siteId: 'site-1', reactieId: nieuweReactie.id, status: 'goedgekeurd' },
    } as never),
  );

  const naModeratiePub = jsonBody(
    await pubBlogRoutes['GET /api/vitrine/blog/overzicht'][0]({
      event: nepEvent(),
      query: { siteSlug: 'svitanok' },
    } as never),
  );
  const naList = ((naModeratiePub.reactiesPerBericht as Record<string, BlogReactie[]>)[post1.id]) || [];

  const likeRes = jsonBody(
    await pubBlogRoutes['POST /api/vitrine/blog/like'][0]({
      event: nepEvent(),
      body: { siteSlug: 'svitanok', berichtSlug: post1.slug, soort: 'like' },
    } as never),
  );
  const rssHttpRes = await pubBlogRoutes['GET /api/vitrine/blog/rss'][0]({
    event: nepEvent(),
    query: { siteSlug: 'svitanok', formaat: 'atom' },
  } as never);

  check(
    'модерація коментарів та публічні маршрути блогу працюють і приховують email коментатора',
    reactieRes.statusCode === 200
      && reactieData.wachtOpModeratie === true
      && nieuweReactie.auteurEmail === ''
      && voorList.length === 0
      && modRes.ok === true
      && naList.length === 1
      && naList[0].auteurEmail === ''
      && !naList[0].inhoud.includes('<b>')
      && likeRes.likes === 1
      && rssHttpRes.statusCode === 200
      && rssHttpRes.headers['Content-Type'].includes('application/atom+xml'),
  );

  // -------------------------------------------------------------------------
  // 4. SB-VNEXT-51..54: Безлімітні Форми v4, правила, 12 колонок, ARIA, Preview
  // -------------------------------------------------------------------------
  check(
    'FORMULIER_V2_ONBEPERKT зняв усі штучні квоти на форми, поля, кроки, правила та листи',
    FORMULIER_V2_ONBEPERKT.maxFormulieren === Number.POSITIVE_INFINITY
      && FORMULIER_V2_ONBEPERKT.maxVelden === Number.POSITIVE_INFINITY
      && FORMULIER_V2_ONBEPERKT.maxStappen === Number.POSITIVE_INFINITY
      && FORMULIER_V2_ONBEPERKT.maxVoorwaardelijkeRegels === Number.POSITIVE_INFINITY
      && FORMULIER_V2_ONBEPERKT.maxEmails === Number.POSITIVE_INFINITY,
  );

  const basisForm = standaardFormulierSchema('site-1', 'uk');
  const stappen = Array.from({ length: 4 }, (_, i) => ({ id: `stap-${i + 1}`, titel: `Крок ${i + 1}` }));
  const vijftienVelden = Array.from({ length: 15 }, (_, i) => ({
    id: `fv-${i}`,
    sleutel: i === 0 ? 'soort_dienst' : i === 1 ? 'extra_wens' : i === 2 ? 'email' : `veld_${i + 1}`,
    soort: (i === 2 ? 'EMAIL' : 'TEXT_INPUT') as 'EMAIL' | 'TEXT_INPUT',
    label: i === 0 ? 'Тип послуги' : i === 1 ? 'Бюджет преміум' : i === 2 ? 'Ел. пошта' : `Поле ${i + 1}`,
    verplicht: i === 1 || i === 2,
    stapId: stappen[i % 4].id,
    kolomBreedte: i < 2 ? 6 : 12,
    mobielVolleBreedte: i !== 14,
    contactMapping: (i === 2 ? 'email' : 'geen') as 'email' | 'geen',
  }));
  const zesRegels: FormulierVoorwaardelijkeRegel[] = [
    { ...maakStandaardVoorwaardelijkeRegel('soort_dienst', 'extra_wens', 'преміум'), operator: 'is_gelijk', actie: 'toon' },
    { ...maakStandaardVoorwaardelijkeRegel('soort_dienst', 'veld_4', 'базовий'), operator: 'is_gelijk', actie: 'verberg' },
    { ...maakStandaardVoorwaardelijkeRegel('soort_dienst', 'veld_5', 'VIP'), operator: 'bevat', actie: 'toon' },
    { id: 'r-4', bronVeldSleutel: 'soort_dienst', operator: 'is_gelijk', waarde: 'швидко', actie: 'spring_naar_stap', doelStapId: 'stap-3', actief: true },
    { id: 'r-5', bronVeldSleutel: 'veld_6', operator: 'is_leeg', waarde: '', actie: 'toon', doelVeldSleutel: 'veld_7', actief: true },
    { id: 'r-6', bronVeldSleutel: 'veld_8', operator: 'groter_dan', waarde: '10', actie: 'toon', doelVeldSleutel: 'veld_9', actief: true },
  ];
  const onbeperktForm: SiteFormulierSchema = {
    ...basisForm,
    id: 'form-onbep-1',
    sleutel: 'onbeperkt',
    stappen,
    velden: vijftienVelden,
    voorwaardelijkeRegels: zesRegels,
    voorbeeldModus: false,
  };

  check('форма з 15 полями, 4 кроками і 6 умовними правилами проходить валідацію схеми', valideerFormulierSchema(onbeperktForm).ok);

  // Оцінка правил: коли soort_dienst='базовий', обов'язкове extra_wens стає прихованим і НЕ блокує відправку
  const evalBasis = evalueerFormulierRegels(zesRegels, { soort_dienst: 'базовий', veld_8: '5' }, vijftienVelden.map((v) => v.sleutel));
  const evalSnel = evalueerFormulierRegels(zesRegels, { soort_dienst: 'швидко', veld_8: '20' }, vijftienVelden.map((v) => v.sleutel));
  const inzV2ZonderExtra = valideerFormulierInzendingV2(onbeperktForm, {
    soort_dienst: 'базовий',
    email: 'olena@example.com',
  });
  const inzV2MetFout = valideerFormulierInzendingV2(onbeperktForm, {
    soort_dienst: 'преміум',
    email: 'не-пошта',
  });
  check(
    'умовні правила приховують обов’язкові поля та спрацьовує spring_naar_stap',
    evalBasis.verborgenVelden.has('extra_wens')
      && evalBasis.verborgenVelden.has('veld_4')
      && evalSnel.gesprongenNaarStapId === 'stap-3'
      && !evalSnel.verborgenVelden.has('veld_9')
      && inzV2ZonderExtra.ok
      && inzV2ZonderExtra.staat === 'success'
      && !inzV2MetFout.ok
      && inzV2MetFout.staat === 'error',
  );

  // 12-колонкова адаптивна сітка без !important + ARIA-стани доступності
  const gridHalf = berekenFormulierVeldGridKlassen(vijftienVelden[0]);
  const gridVast = berekenFormulierVeldGridKlassen(vijftienVelden[14]);
  const formCss = bouwFormulierV2Css();
  const v2HtmlFout = renderFormulierV2Html(onbeperktForm, {
    taal: 'uk',
    waarden: { soort_dienst: 'преміум' },
    fouten: { email: 'Невірна адреса' },
    staat: 'error',
    voorbeeldModus: true,
  });
  const v2HtmlLaad = renderFormulierV2Html(onbeperktForm, { staat: 'loading' });
  check(
    '12-колонкова сітка, мобільне згортання без !important та ARIA-стани працюють коректно',
    gridHalf.cssKlassen === 'sb-form-kol-6 sb-form-mobiel-12'
      && gridVast.cssKlassen === 'sb-form-kol-12 sb-form-mobiel-vast'
      && formCss.includes('.sb-form-kol-6')
      && formCss.includes('@media(max-width:640px){.sb-form-mobiel-12{grid-column:span 12 / span 12}}')
      && !formCss.includes('!important')
      && volgendeFormulierStaat('default', 'focus') === 'focus'
      && volgendeFormulierStaat('focus', 'verzend') === 'loading'
      && volgendeFormulierStaat('loading', 'mislukt') === 'error'
      && volgendeFormulierStaat('loading', 'geslaagd') === 'success'
      && v2HtmlFout.includes('aria-invalid="true"')
      && v2HtmlFout.includes('role="alert"')
      && v2HtmlFout.includes('aria-live="polite"')
      && v2HtmlFout.includes('data-voorbeeld-modus="true"')
      && v2HtmlLaad.includes('aria-busy="true"'),
  );

  // Безпечний тестовий режим Preview (voorbeeldModus: true) vs бойова заявка vs rate-limit/honeypot
  const opgeslagenForm = await opslag.maakFormulier(ladeOwner, {
    siteId: 'site-1',
    sleutel: 'test_v2',
    titel: 'Безпечна форма v2',
    omschrijving: '',
    velden: vijftienVelden.slice(0, 3),
    stappen: stappen.slice(0, 2),
    voorwaardelijkeRegels: zesRegels.slice(0, 2),
    voorbeeldModus: false,
    instellingen: basisForm.instellingen,
    actief: true,
  });

  const crmLeads: unknown[] = [];
  const auditLogs: unknown[] = [];
  const pubInzVoorbeeld = await behandelPubliekeFormulierInzending(
    {
      event: nepEvent('203.0.113.5'),
      body: {
        siteSlug: 'svitanok',
        formulierId: opgeslagenForm.id,
        voorbeeldModus: true,
        waarden: { soort_dienst: 'базовий', email: 'preview@example.com' },
      },
    } as never,
    {
      opslag,
      rateLimitFn: async () => ({ ok: true, remaining: 10, retryAfter: 0 }),
      auditFn: async (entry) => {
        auditLogs.push(entry);
        return undefined as never;
      },
      crmLeadFn: async (lead) => {
        crmLeads.push(lead);
        return { klantId: 'klant-1' };
      },
    },
  );

  const ownerSimRes = jsonBody(
    await ownerRoutes['POST /api/owner/sitebouwer/formulieren/voorbeeld-inzending'][0]({
      event: nepEvent(),
      body: {
        siteId: 'site-1',
        formulierId: opgeslagenForm.id,
        waarden: { soort_dienst: 'преміум', extra_wens: 'Преміум пакет', email: 'sim@example.com' },
      },
    } as never),
  );

  const naVoorbeeldLijst = await opslag.lijstInzendingen(ladeOwner, { siteId: 'site-1', formulierId: opgeslagenForm.id });
  check(
    'voorbeeldModus (Preview) перевіряє форму та правила БЕЗ створення лідів у CRM чи записів заявок',
    pubInzVoorbeeld.statusCode === 200
      && jsonBody(pubInzVoorbeeld).voorbeeldModus === true
      && jsonBody(pubInzVoorbeeld).simulatie === true
      && ownerSimRes.ok === true
      && ownerSimRes.voorbeeldModus === true
      && crmLeads.length === 0
      && auditLogs.length === 0
      && naVoorbeeldLijst.length === 0,
  );

  // Перевірка honeypot, rate-limit та справжньої (не-preview) заявки з CRM-містом
  const hpPub = await behandelPubliekeFormulierInzending(
    {
      event: nepEvent('203.0.113.6'),
      body: {
        siteSlug: 'svitanok',
        formulierId: opgeslagenForm.id,
        waarden: { soort_dienst: 'базовий', email: 'bot@example.com', __hp_website: 'https://bot.test' },
      },
    } as never,
    {
      opslag,
      rateLimitFn: async () => ({ ok: true, remaining: 10, retryAfter: 0 }),
      crmLeadFn: async (lead) => {
        crmLeads.push(lead);
      },
    },
  );
  const rlPub = await behandelPubliekeFormulierInzending(
    {
      event: nepEvent('203.0.113.7'),
      body: { siteSlug: 'svitanok', formulierId: opgeslagenForm.id, waarden: {} },
    } as never,
    {
      opslag,
      rateLimitFn: async () => ({ ok: false, remaining: 0, retryAfter: 45 }),
    },
  );
  const livePub = await behandelPubliekeFormulierInzending(
    {
      event: nepEvent('203.0.113.8'),
      body: {
        siteSlug: 'svitanok',
        formulierId: opgeslagenForm.id,
        waarden: { soort_dienst: 'базовий', email: 'live@example.com' },
      },
    } as never,
    {
      opslag,
      rateLimitFn: async () => ({ ok: true, remaining: 10, retryAfter: 0 }),
      auditFn: async (entry) => {
        auditLogs.push(entry);
        return undefined as never;
      },
      crmLeadFn: async (lead) => {
        crmLeads.push(lead);
        return { klantId: 'klant-live-1', meldingEventId: 'mel-1' };
      },
    },
  );
  const naLiveLijst = await opslag.lijstInzendingen(ladeOwner, { siteId: 'site-1', formulierId: opgeslagenForm.id });
  check(
    'honeypot і rate-limit блокують спам, а бойова заявка створює 1 лід у CRM і 1 аудит-запис',
    hpPub.statusCode === 400
      && rlPub.statusCode === 429
      && livePub.statusCode === 200
      && crmLeads.length === 1
      && auditLogs.length === 1
      && naLiveLijst.length === 1,
  );

  const reDosSchema = valideerFormulierSchema({
    sleutel: 'redos_test',
    titel: 'ReDoS перевірка',
    velden: [
      { id: 'v1', sleutel: 'code', soort: 'TEXT_INPUT', label: 'Код', verplicht: false, patroon: '(a+)+$' },
    ],
    stappen: [],
  });
  const longBad = `${'a'.repeat(1200)}!`;
  const longCheckSchema = {
    ...opgeslagenForm,
    velden: [
      { id: 'v2', sleutel: 'code', soort: 'TEXT_INPUT' as const, label: 'Код', verplicht: false, patroon: '^[a-z0-9]{1,20}$' },
    ],
    voorwaardelijkeRegels: [],
  };
  const longCheckRes = valideerFormulierInzending(longCheckSchema, { code: longBad });
  check(
    'захист від ReDoS відхиляє вкладені квантифікатори та обрізає рядок перед RegExp.test',
    !reDosSchema.ok
      && reDosSchema.fouten.includes('PATROON_ONVEILIG:code')
      && !longCheckRes.ok,
  );

  // -------------------------------------------------------------------------
  // 5. Мовний закон, чистота модулів shared/ та відсутність <HulpVraag> конфліктів
  // -------------------------------------------------------------------------
  const trackFiles = [
    'shared/sitebouwer-cms.ts',
    'shared/sitebouwer-blog-en-formulieren-v2.ts',
    'backend/sitebouwer-cms-opslag.ts',
    'backend/sitebouwer-cms-routes.ts',
    'src/sitebouwer/BouwerCmsPaneel.tsx',
    'src/sitebouwer/BouwerFormulierenPaneel.tsx',
    'tests/eenheid/sitebouwer-008-cms-blog-formulieren.test.ts',
  ];
  let schoon = true;
  for (const rel of trackFiles) {
    const inhoud = readFileSync(join(WORTEL, rel), 'utf8');
    if (RU_RE.test(inhoud)) {
      console.error('Російська літера в', rel);
      schoon = false;
    }
    if (rel.startsWith('shared/')) {
      const codeZonderComment = inhoud
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      if (
        /\bnode:[a-z0-9_-]+/i.test(codeZonderComment)
        || /\b(window|document)\b/.test(codeZonderComment)
        || /\.at\s*\(/.test(codeZonderComment)
        || /\.replaceAll\s*\(/.test(codeZonderComment)
        || /\bvlaggen\b/.test(codeZonderComment)
      ) {
        console.error('Заборонений патерн у shared:', rel);
        schoon = false;
      }
    }
    if (rel.endsWith('.tsx')) {
      if (/<HulpVraag\b|<InfoTip\b|<Vraag\s+help=/.test(inhoud)) {
        console.error('Конфлікт довідки <HulpVraag> у', rel);
        schoon = false;
      }
    }
  }
  check('усі 7 файлів Треку 5B дотримуються мовного закону, чистоти shared/ і не мають <HulpVraag>', schoon);

  return einde();
}
