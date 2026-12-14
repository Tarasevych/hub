// SITEBOUWER-010 — Wave 3B: CMS (11/13 types, rechten, CSV-injectie, /{col}/{slug}),
// Blog (CRUD, leestijd, instellingen, reacties, RSS/Atom, /voorvertoning 200 op /post/{slug} bij concept),
// Forms v4 (13 types, >10 velden, stappen, voorwaarden, 12-kol mobiel, aria, test-inzending vs publiek) en Automatiseringen DAG.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  CMS_VELD_SOORTEN,
  CMS_VELD_SOORTEN_V2,
  FORMULIER_VELD_SOORTEN_V4,
  cmsVeldSoortNaarV2,
  cmsVeldSoortVanV2,
  exporteerCmsCsv,
  exporteerInzendingenCsv,
  filterCmsItemsOpToegang,
  magCmsCollectieLezen,
  renderFormulierV4Html,
  resolveerDynamischeCmsRoute,
  valideerFormulierInzending,
  type CmsCollectie,
  type CmsItem,
  type FormulierVeldV4,
  type SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import {
  berekenLeestijdMinuten,
  genereerAtomXml,
  genereerRssXml,
  renderBlogPostHtml,
} from '../../shared/sitebouwer-blog';
import {
  isVeiligePubliekeWebhookUrl,
  valideerAutomatiseringDag,
  type AutomatiseringKnoop,
  type AutomatiseringVerbinding,
} from '../../shared/sitebouwer-automatisering';
import { bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import { createSiteBouwerRoutes } from '../../backend/sitebouwer-routes';
import { geheugenSiteBouwerBlogOpslag } from '../../backend/sitebouwer-blog';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import {
  behandelPubliekeFormulierInzending,
  createSiteBouwerCmsRoutes,
} from '../../backend/sitebouwer-cms-routes';
import {
  geheugenSiteBouwerAutomatiseringOpslag,
  startAutomatiseringTrigger,
  verwerkDueAutomatiseringRuns,
} from '../../backend/sitebouwer-automatisering';
import type { Lade } from '../../shared/ruimte-scheiding';

const ROOT = resolve(process.cwd());
const LADE: Lade = { userId: '00000000-0000-4000-8000-000000000001', ruimte: 'prive' };

function parseRes(res: { statusCode: number; body: string }) {
  return { status: res.statusCode, data: JSON.parse(res.body) as Record<string, any> };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-010-vnext-cms-blog-auto');

  // 1. CMS: 11 v1 / 13 v2 velden, rechten, CSV formule-injectie, /{col}/{slug}
  check('CMS_VELD_SOORTEN.length === 11', CMS_VELD_SOORTEN.length === 11);
  check('CMS_VELD_SOORTEN_V2.length === 13', CMS_VELD_SOORTEN_V2.length === 13);
  check(
    'Alle v1 en v2 veldtypes converteren zonder fout via cmsVeldSoortNaarV2/VanV2',
    CMS_VELD_SOORTEN.every((s) => Boolean(cmsVeldSoortNaarV2(s)))
      && CMS_VELD_SOORTEN_V2.every((s) => Boolean(cmsVeldSoortVanV2(s))),
  );

  check(
    'magCmsCollectieLezen handhaaft publiek / lid / beheer toegangsrechten',
    magCmsCollectieLezen({ lezen: 'publiek' }, {}) === true
      && magCmsCollectieLezen({ lezen: 'lid' }, {}) === false
      && magCmsCollectieLezen({ lezen: 'lid' }, { ingelogd: true }) === true
      && magCmsCollectieLezen({ lezen: 'beheer' }, { ingelogd: true, isEigenaar: false }) === false
      && magCmsCollectieLezen({ lezen: 'beheer' }, { isEigenaar: true }) === true,
  );

  const testCol: CmsCollectie = {
    id: 'col-1',
    siteId: 'site-1',
    sleutel: 'projecten',
    naam: 'Projecten',
    omschrijving: '',
    velden: [
      { id: 'f1', sleutel: 'titel', label: 'Titel', soort: 'text', verplicht: true },
      { id: 'f2', sleutel: 'formule', label: 'Formule', soort: 'text' },
    ],
    rechten: { lezen: 'publiek', aanmaken: 'beheer', bewerken: 'beheer', verwijderen: 'beheer' },
    versie: 1,
  };
  const pubItem: CmsItem = {
    id: 'it-1',
    collectieId: 'col-1',
    siteId: 'site-1',
    slug: 'alpha-huis',
    status: 'gepubliceerd',
    toegangsNiveau: 'publiek',
    waarden: { titel: 'Alpha', formule: '=CMD|"/C calc"!A0' },
    gepubliceerdeWaarden: { titel: 'Alpha', formule: '=CMD|"/C calc"!A0' },
    volgorde: 1,
    versie: 1,
  };
  const lidItem: CmsItem = {
    ...pubItem,
    id: 'it-2',
    slug: 'intern-plan',
    toegangsNiveau: 'lid',
    waarden: { titel: 'Intern', formule: '+1+1' },
    gepubliceerdeWaarden: { titel: 'Intern', formule: '+1+1' },
  };
  const conceptItem: CmsItem = {
    ...pubItem,
    id: 'it-3',
    slug: 'concept-stuk',
    status: 'concept',
  };

  check(
    'filterCmsItemsOpToegang filtert lid-rijen uit voor anonieme bezoekers',
    filterCmsItemsOpToegang([pubItem, lidItem], testCol.rechten, {}).length === 1
      && filterCmsItemsOpToegang([pubItem, lidItem], testCol.rechten, { ingelogd: true }).length === 2,
  );

  const csvUit = exporteerCmsCsv(testCol, [pubItem, lidItem]);
  check(
    'exporteerCmsCsv prefixt formule-injecties (=, +, -, @) met apostrof',
    csvUit.includes("'=CMD|") && csvUit.includes("'+1+1"),
  );

  check(
    'resolveerDynamischeCmsRoute resolves /{col}/{slug} voor gepubliceerd publiek item',
    resolveerDynamischeCmsRoute('/projecten/alpha-huis', [testCol], [pubItem, lidItem, conceptItem])?.item.id === 'it-1',
  );
  check(
    'resolveerDynamischeCmsRoute blokkeert concept zonder inclusiefConcept en lid zonder auth',
    resolveerDynamischeCmsRoute('/projecten/concept-stuk', [testCol], [pubItem, lidItem, conceptItem]) === null
      && resolveerDynamischeCmsRoute('/projecten/intern-plan', [testCol], [pubItem, lidItem, conceptItem]) === null
      && resolveerDynamischeCmsRoute('/projecten/concept-stuk', [testCol], [pubItem, lidItem, conceptItem], { inclusiefConcept: true })?.item.id === 'it-3',
  );

  // 2. Blog-motor: CRUD, leestijd, instellingen, likes/views, reacties, RSS/Atom, /voorvertoning 200 op /post/{slug} bij concept-site
  const siteOpslag = geheugenSiteBouwerOpslag();
  const conceptSite = await siteOpslag.maakSite(LADE, {
    titel: 'Concept Blog Site',
    slug: 'concept-blog-site',
    sjabloonId: 'leeg',
    taal: 'nl',
  });
  let siteStatusVoorLookup = conceptSite.site.status;
  const blogOpslag = geheugenSiteBouwerBlogOpslag({
    vindSiteOpSlug: async (slug) => (slug === conceptSite.site.slug ? { id: conceptSite.site.id, userId: LADE.userId, ruimte: LADE.ruimte, status: siteStatusVoorLookup } : null),
  });

  const ingesteld = await blogOpslag.bewaarInstellingen(LADE, conceptSite.site.id, {
    commentsEnabled: true,
    anonymousComments: false,
    membersOnlyComments: true,
    ratingsEnabled: true,
  });
  check(
    'Blog instellingen bewaren commentsEnabled/anonymousComments/membersOnlyComments/ratingsEnabled',
    ingesteld.commentsEnabled === true
      && ingesteld.anonymousComments === false
      && ingesteld.membersOnlyComments === true
      && ingesteld.ratingsEnabled === true,
  );

  const langeTekst = `<p>${'woord '.repeat(420)}</p>`;
  check('berekenLeestijdMinuten berekent >= 2 min voor 420 woorden', berekenLeestijdMinuten(langeTekst) >= 2);

  const conceptPost = await blogOpslag.bewaarBericht(LADE, {
    siteId: conceptSite.site.id,
    slug: 'mijn-concept-post',
    titel: 'Mijn Concept Artikel',
    samenvatting: 'Korte samenvatting voor lezers',
    inhoudHtml: langeTekst,
    categorie: 'Nieuws',
    tags: ['vnext', 'test'],
    status: 'concept',
  });
  check('Blog CRUD bewaart bericht met berekende leestijd', conceptPost.leestijdMin >= 2 && conceptPost.status === 'concept');

  const apiRoutes = createSiteBouwerRoutes({
    requireSession: async () => ({ user: { id: LADE.userId, email: 'eigenaar@example.org', name: 'Eigenaar' } }),
    vlagAan: async () => true,
    opslag: siteOpslag,
    blogOpslag,
    ladeFn: async () => LADE,
    rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000 }),
    auditFn: async () => undefined,
  });

  const voorvertoningRes = parseRes(
    await apiRoutes['POST /api/owner/sitebouwer/voorvertoning'][0]({
      event: {},
      body: { siteId: conceptSite.site.id, pad: `/post/${conceptPost.slug}` },
    }),
  );
  check(
    'POST /api/owner/sitebouwer/voorvertoning geeft 200 op /post/{slug} voor niet-gepubliceerde (concept) site',
    voorvertoningRes.status === 200
      && voorvertoningRes.data.status === 200
      && String(voorvertoningRes.data.html || '').includes('Mijn Concept Artikel'),
  );

  // Publiceer bericht + site voor reacties/likes/RSS/Atom testen
  const pubPost = await blogOpslag.publiceerBericht(LADE, { siteId: conceptSite.site.id, berichtId: conceptPost.id, actie: 'publiceer' });
  check('Blog publiceerBericht zet status op gepubliceerd', pubPost?.status === 'gepubliceerd');
  siteStatusVoorLookup = 'gepubliceerd';

  const likeRes = await blogOpslag.noteerPubliekeInteractie({ siteSlug: conceptSite.site.slug, postSlug: conceptPost.slug, actie: 'like' });
  const viewRes = await blogOpslag.noteerPubliekeInteractie({ siteSlug: conceptSite.site.slug, postSlug: conceptPost.slug, actie: 'weergave' });
  check('Blog views & likes worden verhoogd', likeRes.ok && viewRes.ok && viewRes.bericht.likes >= 1 && viewRes.bericht.weergaven >= 1);

  const anonReactie = await blogOpslag.noteerPubliekeReactie({
    siteSlug: conceptSite.site.slug,
    postSlug: conceptPost.slug,
    isLid: false,
    waarden: { auteurNaam: 'Anoniem', auteurEmail: 'anon@example.org', inhoud: 'Goede post tekst hier', beoordeling: 5 },
  });
  check('Blog weigert anonieme reactie wanneer membersOnlyComments=true', !anonReactie.ok && anonReactie.status === 403);

  const lidReactie = await blogOpslag.noteerPubliekeReactie({
    siteSlug: conceptSite.site.slug,
    postSlug: conceptPost.slug,
    isLid: true,
    waarden: { auteurNaam: 'Lid', auteurEmail: 'lid@example.org', inhoud: 'Uitstekend artikel met voorbeelden', beoordeling: 5 },
  });
  check('Blog plaatst reactie in wachtrij (moderatie)', lidReactie.ok && lidReactie.reactie.status === 'wacht');
  const voorMod = await blogOpslag.haalPubliekBlogBerichtOpSlug(conceptSite.site.id, conceptPost.slug);
  check('Niet-gemodereerde reactie is verborgen in publieke weergave', Boolean(voorMod && voorMod.reacties.length === 0));

  if (lidReactie.ok) {
    await blogOpslag.modereerReactie(LADE, { siteId: conceptSite.site.id, reactieId: lidReactie.reactie.id, status: 'goedgekeurd' });
  }
  const naMod = await blogOpslag.haalPubliekBlogBerichtOpSlug(conceptSite.site.id, conceptPost.slug);
  check('Goedgekeurde reactie verschijnt wel in publieke weergave en HTML', Boolean(naMod && naMod.reacties.length === 1) && renderBlogPostHtml(conceptSite, pubPost!, naMod?.reacties || [], ingesteld, { basisPad: '' }).includes('Uitstekend artikel met voorbeelden'));

  const rss = genereerRssXml(conceptSite, [pubPost!], 'https://voorbeeld.example');
  const atom = genereerAtomXml(conceptSite, [pubPost!], 'https://voorbeeld.example');
  check('genereerRssXml en genereerAtomXml leveren geldige RSS 2.0 & Atom feeds', rss.includes('<rss version="2.0">') && rss.includes(conceptPost.slug) && atom.includes('<feed xmlns="http://www.w3.org/2005/Atom">') && atom.includes(conceptPost.slug));

  await blogOpslag.verwijderBericht(LADE, conceptSite.site.id, conceptPost.id);
  check('Blog verwijderBericht verwijdert artikel volledig', (await blogOpslag.lijstBerichten(LADE, conceptSite.site.id)).length === 0);

  // 3. Forms v4: 13 veldtypes, >10 velden, multistap, voorwaardelijke logica, 12-kolom mobiel, aria, test-inzending vs publiek
  check('FORMULIER_VELD_SOORTEN_V4.length === 13', FORMULIER_VELD_SOORTEN_V4.length === 13);

  const veldenV4: FormulierVeldV4[] = [
    { id: 'v1', sleutel: 'naam', label: 'Naam', soort: 'TEXT_INPUT', verplicht: true, stapId: 'stap-1', kolomBreedte: 6, contactMapping: 'naam' },
    { id: 'v2', sleutel: 'email', label: 'E-mail', soort: 'EMAIL', verplicht: true, stapId: 'stap-1', kolomBreedte: 6, contactMapping: 'email' },
    { id: 'v3', sleutel: 'type_aanvraag', label: 'Soort aanvraag', soort: 'DROPDOWN', verplicht: true, stapId: 'stap-1', kolomBreedte: 6, opties: [{ waarde: 'particulier', label: 'Particulier' }, { waarde: 'zakelijk', label: 'Zakelijk' }] },
    {
      id: 'v4',
      sleutel: 'btw_nummer',
      label: 'BTW-nummer',
      soort: 'TEXT_INPUT',
      verplicht: true,
      stapId: 'stap-1',
      kolomBreedte: 6,
      voorwaardelijkeLogica: { modus: 'alle', regels: [{ veldSleutel: 'type_aanvraag', op: 'eq', waarde: 'zakelijk' }] },
    },
    { id: 'v5', sleutel: 'telefoon', label: 'Telefoon', soort: 'PHONE', stapId: 'stap-2', kolomBreedte: 6, contactMapping: 'telefoon' },
    { id: 'v6', sleutel: 'website', label: 'Website', soort: 'URL', stapId: 'stap-2', kolomBreedte: 6 },
    { id: 'v7', sleutel: 'budget', label: 'Budget', soort: 'NUMBER', stapId: 'stap-2', kolomBreedte: 6, min: 100 },
    { id: 'v8', sleutel: 'score', label: 'Prioriteit', soort: 'RATING_1_5', stapId: 'stap-2', kolomBreedte: 6 },
    { id: 'v9', sleutel: 'datum', label: 'Datum', soort: 'DATE', stapId: 'stap-2', kolomBreedte: 6 },
    { id: 'v10', sleutel: 'tijd', label: 'Tijd', soort: 'TIME', stapId: 'stap-2', kolomBreedte: 6 },
    { id: 'v11', sleutel: 'pakket', label: 'Pakket', soort: 'RADIO_GROUP', stapId: 'stap-2', kolomBreedte: 6, opties: [{ waarde: 'basis', label: 'Basis' }, { waarde: 'pro', label: 'Pro' }] },
    { id: 'v12', sleutel: 'extras', label: 'Opties', soort: 'CHECKBOX_GROUP', stapId: 'stap-2', kolomBreedte: 6, opties: [{ waarde: 'seo', label: 'SEO' }, { waarde: 'blog', label: 'Blog' }] },
    { id: 'v13', sleutel: 'toelichting', label: 'Toelichting', soort: 'TEXT_AREA', stapId: 'stap-2', kolomBreedte: 12 },
    { id: 'v14', sleutel: 'gdpr', label: 'GDPR akkoord', soort: 'GDPR_CONSENT', verplicht: true, stapId: 'stap-2', kolomBreedte: 12, gdprTekst: 'Ik ga akkoord' },
  ];

  const cmsOpslag = geheugenSiteBouwerCmsOpslag({
    vindSiteOpSlug: async (slug) => (slug === conceptSite.site.slug ? { id: conceptSite.site.id, userId: LADE.userId, ruimte: LADE.ruimte, status: 'concept' } : null),
  });
  const formSchema = await cmsOpslag.maakFormulier(LADE, {
    siteId: conceptSite.site.id,
    sleutel: 'offerte-v4',
    titel: 'Uitgebreide offerte',
    velden: veldenV4,
    stappen: [
      { id: 'stap-1', titel: 'Gegevens' },
      { id: 'stap-2', titel: 'Details' },
    ],
  });
  check('Formulier Schemas v4 ondersteunt > 10 velden (14) en meerdere stappen', formSchema.velden.length === 14 && formSchema.stappen.length === 2);

  const verborgenConditieOk = valideerFormulierInzending(formSchema, {
    naam: 'Taras',
    email: 'taras@example.org',
    type_aanvraag: 'particulier',
    gdpr: true,
  });
  check('Voorwaardelijke logica slaat verborgen verplicht veld (btw_nummer) over', verborgenConditieOk.ok === true);

  const zichtbareConditieFout = valideerFormulierInzending(formSchema, {
    naam: 'Taras',
    email: 'taras@example.org',
    type_aanvraag: 'zakelijk',
    gdpr: true,
  });
  check('Voorwaardelijke logica verplicht zichtbaar veld (btw_nummer) bij zakelijk', zichtbareConditieFout.ok === false && zichtbareConditieFout.fouten.some((f) => f.veld === 'btw_nummer'));

  const formHtml = renderFormulierV4Html(formSchema, { taal: 'nl', siteSlug: conceptSite.site.slug });
  check(
    'renderFormulierV4Html bevat 12-kolom mobiel collapse (6+6->12), aria-invalid en aria-live',
    formHtml.includes('grid-template-columns:repeat(12,minmax(0,1fr))')
      && formHtml.includes('grid-column:span 6')
      && formHtml.includes('@media(max-width:560px){.sb-form-grid>*{grid-column:1/-1}}')
      && formHtml.includes('aria-invalid="false"')
      && formHtml.includes('aria-live="polite"'),
  );

  const csvInz = exporteerInzendingenCsv(formSchema, [
    {
      id: 'inz-1',
      formulierId: formSchema.id,
      siteId: conceptSite.site.id,
      status: 'nieuw',
      isTestModus: true,
      waarden: { naam: '@evil', email: 'taras@example.org' },
      contact: { naam: 'Taras' },
      bronPad: '/voorvertoning',
      aangemaaktOp: new Date().toISOString(),
    },
  ]);
  check('exporteerInzendingenCsv voorkomt formule-injectie', csvInz.includes("'@evil"));

  const cmsRoutes = createSiteBouwerCmsRoutes({
    requireSession: async () => ({ user: { id: LADE.userId, email: 'eigenaar@example.org' } }),
    vlagAan: async () => true,
    opslag: cmsOpslag,
    ladeFn: async () => LADE,
    rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000 }),
    auditFn: async () => undefined,
  });

  const testInzRes = parseRes(
    await cmsRoutes['POST /api/owner/sitebouwer/formulieren/test-inzending'][0]({
      event: {},
      body: {
        siteId: conceptSite.site.id,
        formulierId: formSchema.id,
        waarden: { naam: 'Test Eigenaar', email: 'test@example.org', type_aanvraag: 'particulier', gdpr: true },
      },
    }),
  );
  check(
    'POST /api/owner/sitebouwer/formulieren/test-inzending werkt op concept-site en markeert isTestModus=true',
    testInzRes.status === 200
      && testInzRes.data.isTestModus === true
      && testInzRes.data.inzending?.isTestModus === true
      && testInzRes.data.doorstuurUrl === null,
  );

  // Publieke endpoint strippet isTestModus en roept wel crmLeadFn aan bij gepubliceerde site
  const pubCmsOpslag = geheugenSiteBouwerCmsOpslag({
    vindSiteOpSlug: async () => ({ id: conceptSite.site.id, userId: LADE.userId, ruimte: LADE.ruimte, status: 'gepubliceerd' }),
  });
  const pubForm = await pubCmsOpslag.maakFormulier(LADE, {
    siteId: conceptSite.site.id,
    sleutel: 'pub-v4',
    titel: 'Publiek',
    velden: veldenV4,
  });
  let crmAangeroepen = 0;
  const pubRes = parseRes(
    await behandelPubliekeFormulierInzending(
      {
        event: { headers: { 'cf-connecting-ip': '203.0.113.10' } },
        body: {
          siteSlug: conceptSite.site.slug,
          formulierId: pubForm.id,
          waarden: {
            naam: 'Bezoeker',
            email: 'bezoeker@example.org',
            type_aanvraag: 'particulier',
            gdpr: true,
            isTestModus: true,
            is_test_modus: true,
          },
        },
      },
      {
        opslag: pubCmsOpslag,
        vlagPubliekAan: async () => true,
        rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000 }),
        auditFn: async () => undefined,
        crmLeadFn: async () => { crmAangeroepen += 1; return { klantId: 'k-1', meldingEventId: 'm-1', crmStatus: 'aangemaakt' }; },
      },
    ),
  );
  const opgeslagenPubInz = await pubCmsOpslag.lijstInzendingen(LADE, { siteId: conceptSite.site.id, formulierId: pubForm.id });
  check(
    'Publieke /api/vitrine/inzending strippet isTestModus en triggert CRM',
    pubRes.status === 200 && crmAangeroepen === 1 && opgeslagenPubInz[0]?.isTestModus === false,
  );

  // 4. Automatisering DAG: cyclus-afwijzing, SSRF-bescherming, verwerkDueAutomatiseringRuns en cron.json
  const cyclusKnopen: AutomatiseringKnoop[] = [
    { id: 't', soort: 'trigger', label: 'Trigger', x: 0, y: 0, config: {} },
    { id: 'a', soort: 'actie', label: 'Actie A', actieSoort: 'taak.aanmaken', x: 100, y: 0, config: {} },
    { id: 'b', soort: 'actie', label: 'Actie B', actieSoort: 'melding.sturen', x: 200, y: 0, config: {} },
  ];
  const cyclusVerbindingen: AutomatiseringVerbinding[] = [
    { id: 'e1', vanKnoopId: 't', naarKnoopId: 'a' },
    { id: 'e2', vanKnoopId: 'a', naarKnoopId: 'b' },
    { id: 'e3', vanKnoopId: 'b', naarKnoopId: 'a' },
  ];
  const cyclusVal = valideerAutomatiseringDag(cyclusKnopen, cyclusVerbindingen);
  check('valideerAutomatiseringDag weigert cyclische grafen', !cyclusVal.ok && cyclusVal.fouten.some((f) => f.includes('CYCLUS')));

  check(
    'isVeiligePubliekeWebhookUrl blokkeert private/loopback/link-local SSRF-adressen en eist HTTPS',
    !isVeiligePubliekeWebhookUrl('http://hooks.example.org/test').ok
      && !isVeiligePubliekeWebhookUrl('https://127.0.0.1/hook').ok
      && !isVeiligePubliekeWebhookUrl('https://169.254.169.254/latest/meta-data/').ok
      && !isVeiligePubliekeWebhookUrl('https://10.0.0.5/hook').ok
      && !isVeiligePubliekeWebhookUrl('https://localhost/hook').ok
      && isVeiligePubliekeWebhookUrl('https://hooks.voorbeeld.example/ok').ok,
  );

  const ssrfDag = valideerAutomatiseringDag(
    [
      { id: 't', soort: 'trigger', label: 'Trigger', x: 0, y: 0, config: {} },
      { id: 'w', soort: 'actie', label: 'Webhook', actieSoort: 'http.webhook', x: 100, y: 0, config: { url: 'https://192.168.1.10/evil' } },
    ],
    [{ id: 'e1', vanKnoopId: 't', naarKnoopId: 'w' }],
  );
  check('valideerAutomatiseringDag blokkeert private SSRF-webhook in actie-knoop', !ssrfDag.ok && ssrfDag.fouten.some((f) => f.includes('SSRF')));

  const autoOpslag = geheugenSiteBouwerAutomatiseringOpslag();
  const vertraagdeFlow = await autoOpslag.bewaarAutomatisering(LADE, {
    siteId: conceptSite.site.id,
    sleutel: 'vertraagde-opvolging',
    titel: 'Vertraagde opvolging',
    triggerSoort: 'formulier.ingezonden',
    knopen: [
      { id: 'tr', soort: 'trigger', label: 'Nieuwe aanvraag', x: 0, y: 0, config: {} },
      { id: 'vz', soort: 'vertraging', label: 'Wacht 5 min', x: 120, y: 0, config: { minuten: 5 } },
      { id: 'taak', soort: 'actie', label: 'Maak taak', actieSoort: 'taak.aanmaken', x: 240, y: 0, config: { titel: 'Opvolgen' } },
    ],
    verbindingen: [
      { id: 'v1', vanKnoopId: 'tr', naarKnoopId: 'vz' },
      { id: 'v2', vanKnoopId: 'vz', naarKnoopId: 'taak' },
    ],
    actief: true,
  });

  const t0 = Date.UTC(2026, 11, 14, 12, 0, 0);
  let taakUitgevoerd = 0;
  const brugMock = {
    taakAanmaken: async () => { taakUitgevoerd += 1; return 'Taak aangemaakt'; },
  };
  const gestart = await startAutomatiseringTrigger(
    autoOpslag,
    LADE,
    { siteId: conceptSite.site.id, triggerSoort: 'formulier.ingezonden', context: { naam: 'Taras' }, automatiseringId: vertraagdeFlow.id },
    { nuMs: t0, brugDeps: brugMock },
  );
  check('Automatisering met vertraging pauzeert op wachtend zonder actie uit te voeren', gestart[0]?.status === 'wachtend' && taakUitgevoerd === 0);

  const voorTijd = await verwerkDueAutomatiseringRuns({ opslag: autoOpslag, limiet: 10, nuMs: t0 + 60_000, brugDeps: brugMock });
  check('verwerkDueAutomatiseringRuns claimt geen niet-verlopen vertragingen', voorTijd.geclaimd === 0 && taakUitgevoerd === 0);

  const naTijd = await verwerkDueAutomatiseringRuns({ opslag: autoOpslag, limiet: 10, nuMs: t0 + 6 * 60_000, brugDeps: brugMock });
  check('verwerkDueAutomatiseringRuns hervat en voltooit verlopen vertraagde runs', naTijd.geclaimd === 1 && naTijd.voltooid === 1 && taakUitgevoerd === 1);

  const cronJson = readFileSync(resolve(ROOT, 'cron.json'), 'utf8');
  check('cron.json registreert sitebouwerAutomatiseringCron', cronJson.includes('sitebouwer-automatisering') && cronJson.includes('sitebouwerAutomatiseringCron'));

  return einde();
}
