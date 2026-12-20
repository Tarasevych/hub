// SITEBOUWER-008 (Трек 8A: SB-VNEXT-67, SB-VNEXT-68, SB-VNEXT-69) —
// повний кругообіг `.sitebouwer-bundel.zip` (експорт -> очищення -> імпорт), захист від zip-slip / zip-бомб / prototype pollution,
// перевірка статичного HTML/CSS без JS редактора, конфігурації Self-Hosted 1:1, мовний закон та межа клієнт↔сервер.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { checker } from './hulp/nep-google';
import type { AanbodKaartItem } from '../../shared/sitebouwer-aanbod-model';
import {
  AUTOMATISERING_SJABLONEN,
  maakAutomatiseringVanSjabloon,
} from '../../shared/sitebouwer-automatiseringen';
import { bepaalPubliekDomein, bouwServiceHosts } from '../../backend/deployment-identiteit';
import type { BlogBericht } from '../../shared/sitebouwer-blog-en-formulieren-v2';
import {
  EDITOR_RUNTIME_PATRONEN,
  SITEBOUWER_BUNDEL_BESTANDEN,
  SITEBOUWER_BUNDEL_EXTENSIE,
  SITEBOUWER_BUNDEL_FORMAAT,
  SITEBOUWER_BUNDEL_LIMIETEN,
  berekenCrc32Hex,
  berekenFnv1a32Hex,
  controleerNulEditorRuntimeInStatischeZip,
  controleerVeiligZipPad,
  isSiteBouwerBundelZip,
  maakNulJsStatischeSiteZip,
  maakNulJsStatischeSiteZipVanBundel,
  maakSiteBouwerBundelZip,
  ontsmetJsonWaarde,
  pakSiteBouwerBundelUit,
  type SiteBundelManifest,
  type SiteLayoutByBreakpoint,
} from '../../shared/sitebouwer-bundel';
import {
  STANDAARD_CMS_RECHTEN,
  standaardFormulierSchema,
  type CmsCollectie,
  type CmsItem,
} from '../../shared/sitebouwer-cms';
import {
  importeerSiteUitJson,
  importeerSiteUitZip,
} from '../../shared/sitebouwer-import';
import {
  themaNaarMerkSysteem,
  werkMerkPaletBij,
} from '../../shared/sitebouwer-merk';
import {
  SITEBOUWER_SCHEMA,
  SITEBOUWER_SCHEMA_VNEXT,
  valideerSiteDocument,
  type SiteDocument,
} from '../../shared/sitebouwer-model';
import type { RedirectRegel } from '../../shared/sitebouwer-seo';
import { BRAND_KITS, bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';

const WORTEL = process.cwd();
const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function maakPngBytes(seed = 1): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    seed & 0xff, (seed >> 8) & 0xff, 0x11, 0x22,
  ]);
}

function maakWebpBytes(seed = 2): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x14, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    seed & 0xff, 0x33, 0x44, 0x55,
  ]);
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-zelf-hosten-en-bundel');

  // -------------------------------------------------------------------------
  // 1. SB-VNEXT-67: Повний безвтратний кругообіг `.sitebouwer-bundel.zip`
  // -------------------------------------------------------------------------
  const basisV1 = bouwStartSiteDocument({
    id: 'site-bundel-008',
    titel: 'Майстерня Світла',
    slug: 'maysternya-svitla',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });

  const basisMerkOrig = themaNaarMerkSysteem(basisV1.site.thema);
  const basisMerk = {
    ...basisMerkOrig,
    palet: werkMerkPaletBij(basisMerkOrig.palet, {
      primair1: '#0f766e',
      primair2: '#1d4ed8',
    }),
  };

  const docV2: SiteDocument = {
    schema: SITEBOUWER_SCHEMA_VNEXT,
    site: {
      ...basisV1.site,
      status: 'gepubliceerd',
      versie: 7,
      merkSysteem: basisMerk,
    },
    talen: {
      hoofdTaal: 'uk',
      talen: ['uk', 'nl'],
      varianten: {
        nl: {
          taal: 'nl',
          actief: true,
          siteTitel: 'Lichtatelier',
          siteBeschrijving: 'Portfoliowebsite zonder vergrendeling.',
          paginas: {},
        },
      },
    },
    paginas: basisV1.paginas.map((p, pIdx) => ({
      ...p,
      seoUitgebreid: {
        titel: `${p.titel} — SEO`,
        beschrijving: 'Детальний опис для пошукових систем і ШІ-агентів.',
        schemaSoort: 'Organization',
      },
      lightboxen: pIdx === 0
        ? [
            {
              id: 'lb-demo-1',
              naam: 'Запит',
              titel: 'Швидкий запит',
              tekst: 'Залиште контакти для консультації.',
              knopTekst: 'Надіслати',
              knopHref: '#contact',
              trigger: 'knop',
              achtergrond: '#ffffff',
              tekstKleur: '#0f172a',
            },
          ]
        : undefined,
      secties: p.secties.map((s, sIdx) => ({
        ...s,
        roosterContainer: {
          roosterMode: 'raster',
          kolomSporen: 3,
          rijSporen: 'auto',
          gapX: 20,
          gapY: 20,
          referentieBreedtePx: 1280,
          vrijeModus: false,
          perApparaat: {
            tablet: { kolomSporen: 2, gapX: 16 },
            telefoon: { kolomSporen: 1, gapX: 12 },
          },
        },
        perApparaat: {
          tablet: { paddingX: 20, kolommen: 2 },
          telefoon: { paddingX: 12, kolommen: 1 },
        },
        kinderen: s.kinderen.map((el, eIdx) =>
          sIdx === 0 && eIdx === 0
            ? {
                ...el,
                stijl: {
                  ...el.stijl,
                  perApparaat: {
                    tablet: { groottePx: 32 },
                    telefoon: { groottePx: 26 },
                  },
                  rooster: {
                    kolomStart: 1,
                    kolomSpan: 2,
                    volgorde: 1,
                    perApparaat: {
                      tablet: { kolomSpan: 2, volgorde: 1 },
                      telefoon: { kolomSpan: 1, volgorde: 2 },
                    },
                  },
                },
              }
            : el,
        ),
      })),
    })),
  };

  const cmsCollecties: CmsCollectie[] = [
    {
      id: 'col-projecten',
      siteId: docV2.site.id,
      sleutel: 'projecten',
      naam: 'Проєкти',
      omschrijving: 'Портфоліо виконаних робіт',
      dynamischeRoute: '/projecten',
      velden: [
        { id: 'v-1', sleutel: 'titel', label: 'Назва', soort: 'tekst', verplicht: true },
        { id: 'v-2', sleutel: 'prijs', label: 'Бюджет', soort: 'prijs', valuta: 'EUR' },
      ],
      rechten: { ...STANDAARD_CMS_RECHTEN },
      versie: 2,
    },
  ];

  const cmsItems: CmsItem[] = [
    {
      id: 'item-1',
      collectieId: 'col-projecten',
      siteId: docV2.site.id,
      slug: 'solar-studio',
      status: 'gepubliceerd',
      waarden: { titel: 'Сонячна студія', prijs: 1250 },
      gepubliceerdeWaarden: { titel: 'Сонячна студія', prijs: 1250 },
      volgorde: 1,
      versie: 1,
    },
  ];

  const blogBerichten: BlogBericht[] = [
    {
      id: 'blog-1',
      siteId: docV2.site.id,
      slug: 'yak-pereikhaty-bez-lockin',
      titel: 'Як перенести сайт на власний сервер без втрат',
      samenvatting: 'Короткий огляд експорту й імпорту.',
      inhoudHtml: '<p>Повна свобода перенесення даних між вузлами.</p>',
      omslagMediaUrl: 'https://cdn.example.com/blog-cover.webp',
      auteurNaam: 'Олена',
      categorie: 'Інженерія',
      tags: ['self-hosted', 'bundel'],
      leestijdMin: 2,
      weergaven: 42,
      likes: 7,
      status: 'gepubliceerd',
      gepubliceerdOp: '2026-12-14T10:00:00.000Z',
      versie: 1,
      aangemaaktOp: '2026-12-14T09:00:00.000Z',
      bijgewerktOp: '2026-12-14T10:00:00.000Z',
    },
  ];

  const formulier = standaardFormulierSchema(docV2.site.id, 'uk');
  formulier.voorwaardelijkeRegels = [
    {
      id: 'regel-1',
      bronVeldSleutel: formulier.velden[0]?.sleutel || 'naam',
      operator: 'is_niet_leeg',
      actie: 'toon',
      doelVeldSleutel: formulier.velden[1]?.sleutel || 'email',
      actief: true,
    },
  ];
  formulier.voorbeeldModus = true;

  const autSjabloon = maakAutomatiseringVanSjabloon(
    AUTOMATISERING_SJABLONEN[0].id,
    docV2.site.id,
    'uk',
  );
  if (!autSjabloon) throw new Error('AUTOMATISERING_SJABLOON_ONTBREEKT');
  const automatisering = {
    id: 'aut-zelf-hosten-1',
    versie: 1,
    uitvoeringenTeller: 0,
    ...autSjabloon,
  };

  const redirects: RedirectRegel[] = [
    {
      id: 'red-1',
      vanPad: '/oud/*',
      naarPad: '/nieuw/*',
      statusCode: 301,
      actief: true,
      isPrefix: true,
    },
  ];

  const seoGeo = {
    canonicalBaseUrl: 'https://voorbeeld.lokaal',
    aangepasteRobotsTxt: 'User-agent: *\nAllow: /\n',
    aangepasteCode: {
      head: '<meta name="theme-color" content="#0f766e" />',
    },
    privacyInstellingen: { cookieLoos: true, bewaarDagen: 90 },
    dynamischeRoutes: [
      {
        collectieSleutel: 'projecten',
        collectieNaam: 'Проєкти',
        basisPad: '/projecten',
        items: [{ slug: 'solar-studio', titel: 'Сонячна студія' }],
      },
    ],
  };

  const aanbodItems: AanbodKaartItem[] = [
    {
      id: 'aanbod-self-1',
      siteId: docV2.site.id,
      slug: 'autonomnyy-paket',
      titel: 'Автономне розгортання 1:1',
      samenvatting: 'Повний перенос на власний сервер без прив’язки.',
      soort: 'dienst',
      prijsCent: 0,
      valuta: 'EUR',
      bestelDoel: 'afspraak',
      afspraakSlug: 'konsultatsiya',
      actief: true,
      volgorde: 1,
    },
  ];

  const pngBytes = maakPngBytes(77);
  const webpBytes = maakWebpBytes(99);
  const kleineGifBase64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  const bundelBytes = maakSiteBouwerBundelZip({
    doc: docV2,
    cmsCollecties,
    cmsItems,
    blogBerichten,
    formulieren: [formulier],
    automatiseringen: [automatisering],
    redirects,
    aanbodItems,
    seoGeo,
    media: [
      {
        id: 'med-png',
        bestandsnaam: 'logo.png',
        mimeType: 'image/png',
        data: pngBytes,
        altTekst: 'Логотип студії',
        mapPad: '/merk',
        tags: ['логотип', 'шапка'],
        focalPoint: { x: 40, y: 60 },
        bewerkingen: { rotatieGraden: 90, filterNaam: 'natuurlijk' },
      },
      {
        id: 'med-webp',
        bestandsnaam: '../unsafe/hero.webp',
        mimeType: 'image/webp',
        data: webpBytes,
        altTekst: 'Банер',
      },
      {
        id: 'med-gif-uri',
        bestandsnaam: 'pixel.gif',
        mimeType: 'image/gif',
        dataUri: `data:image/gif;base64,${kleineGifBase64}`,
        altTekst: 'Піксель',
      },
    ],
    geexporteerdOp: '2026-12-14T16:00:00.000Z',
  });

  // Етап «очищення» локального стану перед імпортом
  const ruweZipInhoud = unzipSync(bundelBytes);
  const ruwManifest = JSON.parse(strFromU8(ruweZipInhoud['manifest.json'])) as SiteBundelManifest;
  const ruwDoc = JSON.parse(strFromU8(ruweZipInhoud['document.json'])) as SiteDocument & {
    layoutByBreakpoint?: SiteLayoutByBreakpoint;
  };

  const eerstePagId = docV2.paginas[0].id;
  const eersteSecId = docV2.paginas[0].secties[0].id;

  check(
    'експортований .sitebouwer-bundel.zip містить усі 10 JSON-файлів, aanbod.json, бінарні media/* та маніфест із CRC32/FNV',
    SITEBOUWER_BUNDEL_BESTANDEN.every((naam) => Boolean(ruweZipInhoud[naam]))
      && Boolean(ruweZipInhoud['cms/aanbod.json'])
      && ruwManifest.teller.aanbodItems === 1
      && Boolean(ruweZipInhoud['media/logo.png'])
      && Boolean(ruweZipInhoud['media/hero.webp'])
      && Boolean(ruweZipInhoud['media/pixel.gif'])
      && ruwManifest.formaat === SITEBOUWER_BUNDEL_FORMAAT
      && ruwManifest.schemaVersie === SITEBOUWER_SCHEMA_VNEXT
      && ruwManifest.inhoudsopgave.length >= 12
      && ruwManifest.inhoudsopgave.every((it) => it.crc32.length === 8 && it.fnv1a32.length === 8 && it.bytes > 0)
      && Boolean(ruwDoc.site.merkSysteem)
      && ruwDoc.layoutByBreakpoint?.referentieBreedtes.computer === 1280
      && ruwDoc.layoutByBreakpoint?.referentieBreedtes.tablet === 768
      && ruwDoc.layoutByBreakpoint?.referentieBreedtes.telefoon === 390
      && ruwDoc.layoutByBreakpoint?.paginas[eerstePagId]?.secties[eersteSecId]?.tablet.rooster.kolomSporen === 2
      && ruwDoc.layoutByBreakpoint?.paginas[eerstePagId]?.secties[eersteSecId]?.telefoon.rooster.kolomSporen === 1,
  );

  const herkendAlsBundel = isSiteBouwerBundelZip(bundelBytes);
  const statischeZipVoorVergelijking = maakNulJsStatischeSiteZip(docV2);
  const herkendStatischNietAlsBundel = !isSiteBouwerBundelZip(statischeZipVoorVergelijking);

  const uitgepakt = pakSiteBouwerBundelUit(bundelBytes);
  const viaImport = importeerSiteUitZip(bundelBytes, { taal: 'uk' });

  const mediaPngUit = uitgepakt.mediaBlobs['media/logo.png'];
  const mediaWebpUit = uitgepakt.mediaBlobs['media/hero.webp'];
  const mediaGifUit = uitgepakt.mediaBlobs['media/pixel.gif'];
  const bytesGelijk = (a: Uint8Array | undefined, b: Uint8Array): boolean =>
    Boolean(a) && a!.byteLength === b.byteLength && a!.every((v, idx) => v === b[idx]);

  const eersteSec = uitgepakt.doc?.paginas[0]?.secties[0];
  const eersteEl = eersteSec?.kinderen[0];

  check(
    'кругообіг (експорт -> очищення -> імпорт) на 100% без втрат відновлює документ v2, merkSysteem, 3 брейкпоінти, CMS, блог, форми v4, DAG, редіректи, SEO/GEO та медіабайт',
    herkendAlsBundel
      && herkendStatischNietAlsBundel
      && uitgepakt.ok
      && Boolean(uitgepakt.doc)
      && valideerSiteDocument(uitgepakt.doc!).ok
      && uitgepakt.doc!.schema === SITEBOUWER_SCHEMA_VNEXT
      && uitgepakt.doc!.site.merkSysteem?.palet.primair1 === '#0f766e'
      && uitgepakt.doc!.site.merkSysteem?.palet.primair2 === '#1d4ed8'
      && uitgepakt.doc!.talen?.talen.includes('nl') === true
      && uitgepakt.doc!.paginas[0].seoUitgebreid?.schemaSoort === 'Organization'
      && uitgepakt.doc!.paginas[0].lightboxen?.[0]?.id === 'lb-demo-1'
      && eersteSec?.roosterContainer?.perApparaat?.tablet?.kolomSporen === 2
      && eersteSec?.roosterContainer?.perApparaat?.telefoon?.kolomSporen === 1
      && eersteEl?.stijl.perApparaat?.tablet?.groottePx === 32
      && eersteEl?.stijl.perApparaat?.telefoon?.groottePx === 26
      && eersteEl?.stijl.rooster?.perApparaat?.telefoon?.volgorde === 2
      && uitgepakt.cmsCollecties.length === 1
      && uitgepakt.cmsCollecties[0].dynamischeRoute === '/projecten'
      && uitgepakt.cmsItems.length === 1
      && uitgepakt.cmsItems[0].slug === 'solar-studio'
      && uitgepakt.blogBerichten.length === 1
      && uitgepakt.blogBerichten[0].slug === 'yak-pereikhaty-bez-lockin'
      && uitgepakt.formulieren.length === 1
      && uitgepakt.formulieren[0].schemaVersie === 4
      && uitgepakt.formulieren[0].voorbeeldModus === true
      && uitgepakt.automatiseringen.length === 1
      && uitgepakt.automatiseringen[0].knopen.length === automatisering.knopen.length
      && uitgepakt.redirects.length === 1
      && uitgepakt.redirects[0].isPrefix === true
      && uitgepakt.aanbodItems.length === 1
      && uitgepakt.aanbodItems[0].id === 'aanbod-self-1'
      && uitgepakt.aanbodItems[0].slug === 'autonomnyy-paket'
      && uitgepakt.aanbodItems[0].bestelDoel === 'afspraak'
      && uitgepakt.aanbodItems[0].afspraakSlug === 'konsultatsiya'
      && uitgepakt.seoGeo.canonicalBaseUrl === 'https://voorbeeld.lokaal'
      && uitgepakt.seoGeo.aangepasteCode?.head?.includes('#0f766e') === true
      && bytesGelijk(mediaPngUit, pngBytes)
      && bytesGelijk(mediaWebpUit, webpBytes)
      && Boolean(mediaGifUit && mediaGifUit.byteLength > 0)
      && uitgepakt.mediaManifest[0]?.focalPoint.x === 40
      && uitgepakt.mediaManifest[0]?.bewerkingen?.rotatieGraden === 90
      && viaImport.ok
      && viaImport.isBundel === true
      && viaImport.bundel?.manifest?.siteId === docV2.site.id,
  );

  // Зворотна сумісність v1 -> v2 у пакеті та importeerSiteUitJson
  const v1BundelBytes = maakSiteBouwerBundelZip({ doc: basisV1 });
  const v1RawEntries = unzipSync(v1BundelBytes);
  const v1DocObj = JSON.parse(strFromU8(v1RawEntries['document.json'])) as Record<string, unknown>;
  v1DocObj.schema = SITEBOUWER_SCHEMA;
  delete (v1DocObj.site as Record<string, unknown>).merkSysteem;
  const v1DocRaw = strToU8(`${JSON.stringify(v1DocObj, null, 2)}\n`);
  const v1ManifestObj = JSON.parse(strFromU8(v1RawEntries['manifest.json'])) as SiteBundelManifest;
  v1ManifestObj.inhoudsopgave = v1ManifestObj.inhoudsopgave.map((it) =>
    it.pad === 'document.json'
      ? {
          ...it,
          bytes: v1DocRaw.byteLength,
          crc32: berekenCrc32Hex(v1DocRaw),
          fnv1a32: berekenFnv1a32Hex(v1DocRaw),
        }
      : it,
  );
  const v1PatchedZip = zipSync({
    ...v1RawEntries,
    'document.json': v1DocRaw,
    'manifest.json': strToU8(`${JSON.stringify(v1ManifestObj, null, 2)}\n`),
  });
  const v1Uit = pakSiteBouwerBundelUit(v1PatchedZip);
  const jsonV2Im = importeerSiteUitJson(JSON.stringify(docV2));

  check(
    'документ v1 у пакеті без втрат мігрує до v2 із похідним merkSysteem, а importeerSiteUitJson підтримує v2',
    v1Uit.ok
      && v1Uit.doc?.schema === SITEBOUWER_SCHEMA_VNEXT
      && Boolean(v1Uit.doc?.site.merkSysteem)
      && jsonV2Im.ok
      && jsonV2Im.doc?.schema === SITEBOUWER_SCHEMA_VNEXT
      && Boolean(jsonV2Im.doc?.site.merkSysteem),
  );

  // -------------------------------------------------------------------------
  // 2. Безпека розпакування: zip-slip, zip-бомби, підміна контрольної суми, prototype pollution
  // -------------------------------------------------------------------------
  const gevaarlijkePaden = [
    '../escape.txt',
    'media/../../etc/passwd',
    'media\\windows.png',
    '/etc/passwd',
    'C:secret.txt',
    'C:/secret.txt',
    'null\u0000byte.json',
    '__proto__/evil.json',
  ];
  const padControlesBlokkeren = gevaarlijkePaden.every((p) => !controleerVeiligZipPad(p).ok);

  const traversalZip = zipSync({
    ...ruweZipInhoud,
    '../escape.txt': strToU8('evil'),
  });
  const traversalRes = pakSiteBouwerBundelUit(traversalZip);
  const traversalImport = importeerSiteUitZip(traversalZip);

  // Перевищення кількості файлів (> 2000)
  const veelBestanden: Record<string, Uint8Array> = {
    'manifest.json': ruweZipInhoud['manifest.json'],
    'document.json': ruweZipInhoud['document.json'],
  };
  for (let i = 0; i < SITEBOUWER_BUNDEL_LIMIETEN.maxBestanden + 5; i += 1) {
    veelBestanden[`extra/f-${i}.txt`] = strToU8('x');
  }
  const teVeelBestandenZip = zipSync(veelBestanden, { level: 0 });
  const teVeelBestandenRes = pakSiteBouwerBundelUit(teVeelBestandenZip);

  // Перевищення розміру одного файлу (> 25 МБ) та загального розпакованого розміру (> 100 МБ)
  const teGrootEnkelZip = zipSync(
    {
      'manifest.json': ruweZipInhoud['manifest.json'],
      'document.json': ruweZipInhoud['document.json'],
      'media/bomb.bin': new Uint8Array(SITEBOUWER_BUNDEL_LIMIETEN.maxEnkelBestandBytes + 1024),
    },
    { level: 9 },
  );
  const teGrootEnkelRes = pakSiteBouwerBundelUit(teGrootEnkelZip);

  const nulBlok21Mb = new Uint8Array(21 * 1024 * 1024);
  const teGrootTotaalZip = zipSync(
    {
      'manifest.json': ruweZipInhoud['manifest.json'],
      'document.json': ruweZipInhoud['document.json'],
      'media/p1.bin': nulBlok21Mb,
      'media/p2.bin': nulBlok21Mb,
      'media/p3.bin': nulBlok21Mb,
      'media/p4.bin': nulBlok21Mb,
      'media/p5.bin': nulBlok21Mb,
    },
    { level: 9 },
  );
  const teGrootTotaalRes = pakSiteBouwerBundelUit(teGrootTotaalZip);

  // Підміна байта без оновлення manifest.json
  const gemanipuleerdZip = zipSync({
    ...ruweZipInhoud,
    'cms-items.json': strToU8('[{"id":"hacked"}]'),
  });
  const gemanipuleerdRes = pakSiteBouwerBundelUit(gemanipuleerdZip);

  // Рекурсивне очищення prototype pollution (__proto__, constructor, prototype)
  const vuileCmsJson = strToU8(
    '[{"id":"item-1","collectieId":"col-projecten","siteId":"site-bundel-008","slug":"s","status":"gepubliceerd","waarden":{"veilig":1,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":{"y":2}}},"volgorde":1,"versie":1}]',
  );
  const vuileSeoJson = strToU8(
    '{"canonicalBaseUrl":"https://voorbeeld.lokaal","__proto__":{"pwn":true},"privacyInstellingen":{"cookieLoos":true,"constructor":{"bad":1}}}',
  );
  const protoManifest: SiteBundelManifest = {
    ...ruwManifest,
    inhoudsopgave: ruwManifest.inhoudsopgave.map((it) => {
      if (it.pad === 'cms-items.json') {
        return {
          ...it,
          bytes: vuileCmsJson.byteLength,
          crc32: berekenCrc32Hex(vuileCmsJson),
          fnv1a32: berekenFnv1a32Hex(vuileCmsJson),
        };
      }
      if (it.pad === 'seo-geo.json') {
        return {
          ...it,
          bytes: vuileSeoJson.byteLength,
          crc32: berekenCrc32Hex(vuileSeoJson),
          fnv1a32: berekenFnv1a32Hex(vuileSeoJson),
        };
      }
      return it;
    }),
  };
  const protoZip = zipSync({
    ...ruweZipInhoud,
    'cms-items.json': vuileCmsJson,
    'seo-geo.json': vuileSeoJson,
    'manifest.json': strToU8(`${JSON.stringify(protoManifest, null, 2)}\n`),
  });
  const protoRes = pakSiteBouwerBundelUit(protoZip);
  const protoWaarden = protoRes.cmsItems[0]?.waarden as Record<string, unknown> | undefined;
  const protoNested = protoWaarden?.nested as Record<string, unknown> | undefined;
  const directOntsmet = ontsmetJsonWaarde<Record<string, unknown>>(
    JSON.parse('{"ok":true,"__proto__":{"evil":1},"constructor":{"evil":2},"prototype":{"evil":3}}'),
  );

  check(
    'захист пакета відхиляє zip-slip, zip-бомби, підміну контрольної суми та рекурсивно очищує __proto__/constructor/prototype',
    padControlesBlokkeren
      && !traversalRes.ok
      && traversalRes.fouten.some((f) => f.includes('BUNDEL_ONVEILIG_PAD'))
      && !traversalImport.ok
      && !isSiteBouwerBundelZip(traversalZip)
      && !teVeelBestandenRes.ok
      && teVeelBestandenRes.fouten.includes('BUNDEL_TE_VEEL_BESTANDEN')
      && !teGrootEnkelRes.ok
      && teGrootEnkelRes.fouten.some((f) => f.startsWith('BUNDEL_BESTAND_TE_GROOT'))
      && !teGrootTotaalRes.ok
      && teGrootTotaalRes.fouten.includes('BUNDEL_TOTAAL_TE_GROOT')
      && !gemanipuleerdRes.ok
      && protoRes.ok
      && protoWaarden?.veilig === 1
      && !Object.prototype.hasOwnProperty.call(protoWaarden || {}, '__proto__')
      && !Object.prototype.hasOwnProperty.call(protoNested || {}, 'constructor')
      && !Object.prototype.hasOwnProperty.call(protoNested || {}, 'prototype')
      && !Object.prototype.hasOwnProperty.call(protoRes.seoGeo, '__proto__')
      && !Object.prototype.hasOwnProperty.call(protoRes.seoGeo.privacyInstellingen || {}, 'constructor')
      && directOntsmet.ok === true
      && !Object.prototype.hasOwnProperty.call(directOntsmet, '__proto__')
      && !Object.prototype.hasOwnProperty.call(directOntsmet, 'constructor')
      && !Object.prototype.hasOwnProperty.call(directOntsmet, 'prototype')
      && ({} as Record<string, unknown>).polluted === undefined,
  );

  // -------------------------------------------------------------------------
  // 3. SB-VNEXT-68: Статичний HTML/CSS ZIP без жодного JS-рантайму редактора
  // -------------------------------------------------------------------------
  const nulJsZip = maakNulJsStatischeSiteZipVanBundel({
    doc: docV2,
    cmsCollecties,
    cmsItems,
    blogBerichten,
    formulieren: [formulier],
    aanbodItems,
    seoGeo,
  });
  const nulJsCheck = controleerNulEditorRuntimeInStatischeZip(nulJsZip);
  const statischeBestanden = unzipSync(nulJsZip);
  const siteCss = strFromU8(statischeBestanden['assets/site.css'] || new Uint8Array());

  const besmetteZip = zipSync({
    ...statischeBestanden,
    'index.html': strToU8('<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body><script type="module" src="/@vite/client"></script>BouwerStudio</body></html>'),
  });
  const besmetteCheck = controleerNulEditorRuntimeInStatischeZip(besmetteZip);

  check(
    'SB-VNEXT-68 статичний ZIP містить 0 посилань на редакторський рантайм, адаптивний viewport, брейкпоінти 1280/768/390 і відхиляє домішки JS',
    nulJsCheck.ok
      && nulJsCheck.aantalHtmlPaginas >= 2
      && nulJsCheck.heeftViewportMeta
      && nulJsCheck.heeftCss
      && nulJsCheck.heeftResponsieveRegels
      && nulJsCheck.gevondenEditorReferenties.length === 0
      && EDITOR_RUNTIME_PATRONEN.every((pat) => !siteCss.includes(pat))
      && siteCss.includes('1280px')
      && siteCss.includes('768px')
      && siteCss.includes('390px')
      && !besmetteCheck.ok
      && besmetteCheck.gevondenEditorReferenties.some((r) => r.includes('BouwerStudio') || r.includes('@vite')),
  );

  // -------------------------------------------------------------------------
  // 4. SB-VNEXT-69: Пакет автономного розгортання Self-Hosted 1:1
  // -------------------------------------------------------------------------
  const composePad = join(WORTEL, 'zelf-hosten', 'docker-compose.zelf-hosten.yml');
  const servicePad = join(WORTEL, 'zelf-hosten', 'mijn-ruimte-zelf.service');
  const envPad = join(WORTEL, 'zelf-hosten', '.env.example');
  const caddyPad = join(WORTEL, 'zelf-hosten', 'Caddyfile.zelf-hosten');
  const docUkPad = join(WORTEL, 'docs', 'sitebouwer-vnext', 'ZELF-HOSTEN-1-OP-1.uk.md');
  const docNlPad = join(WORTEL, 'docs', 'sitebouwer-vnext', 'ZELF-HOSTEN-1-OP-1.nl.md');

  const alleZelfHostenBestanden = [composePad, servicePad, envPad, caddyPad, docUkPad, docNlPad];
  const alleBestaan = alleZelfHostenBestanden.every((p) => existsSync(p));

  const composeTxt = alleBestaan ? readFileSync(composePad, 'utf8') : '';
  const serviceTxt = alleBestaan ? readFileSync(servicePad, 'utf8') : '';
  const envTxt = alleBestaan ? readFileSync(envPad, 'utf8') : '';
  const caddyTxt = alleBestaan ? readFileSync(caddyPad, 'utf8') : '';
  const docUkTxt = alleBestaan ? readFileSync(docUkPad, 'utf8') : '';
  const docNlTxt = alleBestaan ? readFileSync(docNlPad, 'utf8') : '';

  const geenHardcodedDomein = [composeTxt, serviceTxt, envTxt, caddyTxt, docUkTxt, docNlTxt]
    .every((t) => !/tarasevych\.com/i.test(t));

  const g = globalThis as { __MR_PUBLIC_DOMAIN__?: unknown };
  const hadGlobalDomein = Object.prototype.hasOwnProperty.call(g, '__MR_PUBLIC_DOMAIN__');
  const origGlobalDomein = g.__MR_PUBLIC_DOMAIN__;
  const origEnvDomein = process.env.PUBLIC_DOMAIN;
  let domeinViaGlobal = '';
  let domeinViaEnv = '';
  let hubViaEnv = '';
  try {
    g.__MR_PUBLIC_DOMAIN__ = 'voorbeeld.lokaal';
    domeinViaGlobal = bepaalPubliekDomein();
    delete g.__MR_PUBLIC_DOMAIN__;
    process.env.PUBLIC_DOMAIN = 'voorbeeld.lokaal';
    domeinViaEnv = bepaalPubliekDomein();
    hubViaEnv = bouwServiceHosts().hub;
  } finally {
    if (hadGlobalDomein) g.__MR_PUBLIC_DOMAIN__ = origGlobalDomein;
    else delete g.__MR_PUBLIC_DOMAIN__;
    if (origEnvDomein === undefined) delete process.env.PUBLIC_DOMAIN;
    else process.env.PUBLIC_DOMAIN = origEnvDomein;
  }

  check(
    'SB-VNEXT-69 усі 6 файлів Self-Hosted 1:1 існують, узгоджені з PostgreSQL 18 / Node 24 / systemd / Caddy, bepaalPubliekDomein() і без tarasevych.com',
    alleBestaan
      && geenHardcodedDomein
      && domeinViaGlobal === 'voorbeeld.lokaal'
      && domeinViaEnv === 'voorbeeld.lokaal'
      && hubViaEnv === 'hub.voorbeeld.lokaal'
      && /image:\s*postgres:18/.test(composeTxt)
      && /image:\s*node:24/.test(composeTxt)
      && composeTxt.includes('dist-server/start.mjs')
      && composeTxt.includes('npm ci && npm run build && npm prune --omit=dev')
      && !composeTxt.includes('npm ci --omit=dev && npm run build')
      && composeTxt.includes('ollama:')
      && /profiles:\s*\r?\n\s*-\s*ollama/.test(composeTxt)
      && composeTxt.includes('${PUBLIC_DOMAIN:-voorbeeld.lokaal}')
      && composeTxt.includes('pg_data:')
      && composeTxt.includes('uploads_data:')
      && composeTxt.includes('healthcheck:')
      && composeTxt.includes('/__gezondheid')
      && serviceTxt.includes('RestrictSUIDSGID=no')
      && serviceTxt.includes('EnvironmentFile=/etc/mijn-ruimte/zelf-hosten.env')
      && /ExecStart=\/usr\/bin\/node\b/.test(serviceTxt)
      && serviceTxt.includes('dist-server/start.mjs')
      && serviceTxt.includes('Restart=on-failure')
      && envTxt.includes('PUBLIC_DOMAIN=voorbeeld.lokaal')
      && envTxt.includes('OWNER_EMAIL=')
      && envTxt.includes('PORT=8080')
      && envTxt.includes('DATABASE_URL=')
      && envTxt.includes('DATABASE_URL_APP=')
      && envTxt.includes('OLLAMA_URL=http://127.0.0.1:11434')
      && envTxt.includes('SITEBOUWER_VNEXT_ACTIEF=1')
      && !/(sk-ant-|sk-proj-|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,})/.test(envTxt)
      && caddyTxt.includes('/api/_intern/tls-toestaan')
      && caddyTxt.includes('{$PUBLIC_DOMAIN:voorbeeld.lokaal}')
      && docUkTxt.includes(SITEBOUWER_BUNDEL_EXTENSIE)
      && docUkTxt.includes('voorbeeld.lokaal')
      && docNlTxt.includes(SITEBOUWER_BUNDEL_EXTENSIE)
      && docNlTxt.includes('voorbeeld.lokaal'),
  );

  // -------------------------------------------------------------------------
  // 5. Мовний закон, чистота pure-модулів shared/* та UI-інваріанти
  // -------------------------------------------------------------------------
  const controleBestanden = [
    'shared/sitebouwer-bundel.ts',
    'shared/sitebouwer-import.ts',
    'src/sitebouwer/BouwerMeertaligEnImportPaneel.tsx',
    'zelf-hosten/docker-compose.zelf-hosten.yml',
    'zelf-hosten/mijn-ruimte-zelf.service',
    'zelf-hosten/.env.example',
    'zelf-hosten/Caddyfile.zelf-hosten',
    'docs/sitebouwer-vnext/ZELF-HOSTEN-1-OP-1.uk.md',
    'docs/sitebouwer-vnext/ZELF-HOSTEN-1-OP-1.nl.md',
    'tests/eenheid/sitebouwer-008-zelf-hosten-en-bundel.test.ts',
  ];

  const vuileRuBestanden = controleBestanden.filter((rel) =>
    RU_RE.test(readFileSync(join(WORTEL, rel), 'utf8')),
  );
  const crlfBestanden = controleBestanden.filter((rel) =>
    readFileSync(join(WORTEL, rel), 'utf8').includes('\r\n'),
  );

  const pureShared = ['shared/sitebouwer-bundel.ts', 'shared/sitebouwer-import.ts'];
  const pureOvertredingen = pureShared.filter((rel) => {
    const src = readFileSync(join(WORTEL, rel), 'utf8');
    const srcZonderBestandsnaam = src.split('document.json').join('');
    return /['"]node:/.test(src)
      || /\b(window|document)\b/.test(srcZonderBestandsnaam)
      || src.includes('.at(')
      || src.includes('.replaceAll(')
      || /from\s+['"][^'"]*vlaggen/.test(src);
  });

  const paneelSrc = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerMeertaligEnImportPaneel.tsx'), 'utf8');
  const paneelSchoon = !paneelSrc.includes('position: fixed')
    && !paneelSrc.includes('!important')
    && !/\bzoom\s*:/.test(paneelSrc)
    && !/<HulpVraag\b/.test(paneelSrc)
    && paneelSrc.includes('maakSiteBouwerBundelZip')
    && paneelSrc.includes('maakNulJsStatischeSiteZipVanBundel');

  check(
    'усі 9 файлів Треку 8A мають 0 російських літер, використовують виключно LF (\\n), а pure-модулі й UI чисті',
    vuileRuBestanden.length === 0
      && crlfBestanden.length === 0
      && pureOvertredingen.length === 0
      && paneelSchoon,
    `ru=${vuileRuBestanden.join(',')}; crlf=${crlfBestanden.join(',')}; pure=${pureOvertredingen.join(',')}`,
  );

  return einde();
}
