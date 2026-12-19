// SITEBOUWER-008 (Трек 1) — комплексна перевірка ядра моделі v2, дизайн-системи «Бренд»,
// декларативного сіткового рушія (Container Queries, перенос слів 90+, 3 брейкпоінти, < 2 мс авто-стек)
// та транзакційного стеку команд (RFC 6902 JSON Patch, коалесценція 300 мс, захист секції, групування, вирівнювання, буфер стилю).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  SITEBOUWER_LIMIETEN,
  SITEBOUWER_SCHEMA,
  SITEBOUWER_SCHEMA_VNEXT,
  SITE_ELEMENT_SOORTEN,
  migreerDocumentNaarVnext,
  sectieVoorApparaat,
  stijlVoorApparaat,
  synchroniseerGlobaleSecties,
  valideerSiteDocument,
  type ElementStijl,
  type SiteDocument,
  type SiteElement,
  type SiteSectie,
} from '../../shared/sitebouwer-model';
import { compileerSiteNaarStatisch, sanitiseerRijkTekstHtml } from '../../shared/sitebouwer-compiler';
import { verrijkGebeurtenisVoorPuls } from '../../shared/meldingen-puls/kern';
import { BRAND_KITS, bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import {
  KNOP_PRESET_IDS,
  KNOP_STATEN,
  TYPOGRAFIE_TOKENS_VOLGORDE,
  berekenMerkContrast,
  bouwMerkCssVariabelen,
  evalueerMerkContrast,
  herstelKleurContrastEenKlik,
  merkSysteemNaarThema,
  pasKnopPresetToeOpElement,
  pasMerkTypografieCascadeToe,
  themaNaarMerkSysteem,
  voegAangepasteKleurToe,
  werkMerkPaletBij,
} from '../../shared/sitebouwer-merk';
import {
  APPARAAT_BREEDTES,
  berekenAutoStapelVoorApparaat,
  bouwContainerSchaalCss,
  bouwRoosterCssVoorSectie,
  bouwVeiligeTekstWrapCss,
  heeftOnveiligeBreedte,
  losRoosterItemOp,
  zetRoosterItemDeltaVoorApparaat,
} from '../../shared/sitebouwer-rooster';
import {
  TransactieGeschiedenis,
  berekenMarqueeSelectie,
  berekenShiftKlikSelectie,
  groepeerElementen,
  kopieerElementStijlSnapshot,
  lijnElementenUit,
  maakInversePatches,
  maakTransactieGeschiedenis,
  ontgroepeerElement,
  pasJsonPatchesToe,
  plakElementStijlSnapshot,
  verdeelElementen,
  verwijderSectieMetBescherming,
  type ElementRechthoek,
  type JsonPatchOperatie,
} from '../../shared/sitebouwer-transacties';

const WORTEL = process.cwd();
const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-kern-en-rooster');

  // 1. Модель v1/v2, зворотна сумісність, ліміти, міграція та нові види елементів
  const docV1 = bouwStartSiteDocument({
    id: 'site-vnext-1',
    titel: 'Студія Світанок',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  const docV2 = migreerDocumentNaarVnext(docV1);
  const verwachteNieuweSoorten = [
    'icoon', 'verdeler', 'diashow', 'tabs', 'accordeon', 'video',
    'audio', 'lottie', 'kaart-osm', 'zoekbalk', 'sociaal', 'blog-lijst', 'aanbod', 'boeking',
  ] as const;

  const v2MetUitgebreideVelden: SiteDocument = {
    ...docV2,
    paginas: docV2.paginas.map((p, pIdx) => (pIdx === 0
      ? {
          ...p,
          secties: p.secties.map((s, sIdx) => (sIdx === 0
            ? {
                ...s,
                categorie: 'held',
                isGlobaal: false,
                achtergrondVideo: 'https://cdn.example.com/held.mp4',
                kinderen: [
                  ...s.kinderen,
                  {
                    id: 'el-vnext-lottie',
                    soort: 'lottie',
                    src: 'https://cdn.example.com/anim.json',
                    stijl: {
                      letterAfstandPx: 0.5,
                      tekstTransform: 'uppercase',
                      tekstSchaduw: 'zacht',
                      tekstOmtrek: '1px #0f172a',
                      schriftRichting: 'ltr',
                      vastgezet: 'boven',
                      maskerId: 'boog-1',
                      maskerFocus: { x: 50, y: 35 },
                      afbeeldingModus: 'cover',
                      knopPreset: 'primair',
                      typografieToken: 'h2',
                      handmatigeTypografieOverride: false,
                      minBreedtePx: 120,
                      maxBreedtePx: 640,
                      marginBovenPx: 16,
                      achtergrondBlurPx: 12,
                      rooster: { kolomStart: 1, kolomSpan: 2, rijStart: 1, rijSpan: 1, volgorde: 1 },
                    },
                  },
                ],
              }
            : s)),
        }
      : p)),
  };

  check(
    'модель зберігає schema=1, додає schema=2, migreerDocumentNaarVnext і приймає обидві версії без втрат',
    SITEBOUWER_SCHEMA === 1
      && SITEBOUWER_SCHEMA_VNEXT === 2
      && docV1.schema === 1
      && docV2.schema === 2
      && valideerSiteDocument(docV1).ok
      && valideerSiteDocument(docV2).ok
      && valideerSiteDocument(v2MetUitgebreideVelden).ok
      && docV2.paginas.length === docV1.paginas.length
      && docV2.paginas[0].secties.length === docV1.paginas[0].secties.length
      && docV2.site.titel === docV1.site.titel,
  );

  check(
    'SITEBOUWER_LIMIETEN достатні для великих сайтів та SiteElementSoort містить усі 26 категорій',
    SITEBOUWER_LIMIETEN.maxPaginasPerSite >= 100
      && SITEBOUWER_LIMIETEN.maxKnopenPerPagina >= 1500
      && SITEBOUWER_LIMIETEN.maxSectiesPerPagina >= 80
      && SITEBOUWER_LIMIETEN.maxBoomBytes >= 2_097_152
      && SITE_ELEMENT_SOORTEN.length === 26
      && verwachteNieuweSoorten.every((s) => (SITE_ELEMENT_SOORTEN as readonly string[]).includes(s)),
  );

  const deltaStijl: ElementStijl = {
    groottePx: 20,
    paddingPx: 16,
    perApparaat: {
      tablet: { paddingPx: 12, kolommen: 2 },
      telefoon: { groottePx: 15 },
    },
  };
  const mobUit = stijlVoorApparaat(deltaStijl, 'telefoon');
  const secBasis: SiteSectie = {
    ...docV1.paginas[0].secties[0],
    kolommen: 3,
    perApparaat: { tablet: { kolommen: 2 }, telefoon: { paddingX: 14 } },
  };
  const secMobUit = sectieVoorApparaat(secBasis, 'telefoon');
  check(
    'stijlVoorApparaat і sectieVoorApparaat підтримують Desktop-first дельта-успадкування (computer -> tablet -> telefoon)',
    mobUit.groottePx === 15 && mobUit.paddingPx === 12 && mobUit.kolommen === 2 && secMobUit.kolommen === 2 && secMobUit.paddingX === 14,
  );

  // 2. Дизайн-система «Бренд» (SB-VNEXT-23, SB-VNEXT-24, SB-VNEXT-25)
  const merkAlle = BRAND_KITS.map(themaNaarMerkSysteem);
  const merk0 = merkAlle[0];
  const terugThema = merkSysteemNaarThema(merk0);

  // Розблокований відтінок зберігається при зміні primair1, а заблоковані оновлюються
  const metOntgrendeldDonker = werkMerkPaletBij(merk0.palet, {
    afgeleidDonker: { kleur: '#221133', ontgrendeld: true },
  });
  const naPrimairWijziging = werkMerkPaletBij(metOntgrendeldDonker, { primair1: '#b91c1c' });
  const metAangepast = voegAangepasteKleurToe(voegAangepasteKleurToe(naPrimairWijziging, '#0ea5e9'), '#0EA5E9');

  check(
    'палітра «Бренд» має 2 основні, 3 похідні з ontgrendeld, 4 акцентні й унікальні збережені кольори',
    merkAlle.length === 6
      && Boolean(merk0.palet.primair1 && merk0.palet.primair2)
      && Boolean(merk0.palet.accent1 && merk0.palet.accent2 && merk0.palet.accent3 && merk0.palet.accent4)
      && naPrimairWijziging.afgeleidLicht.kleur !== merk0.palet.afgeleidLicht.kleur
      && naPrimairWijziging.afgeleidDonker.kleur === '#221133'
      && naPrimairWijziging.afgeleidDonker.ontgrendeld === true
      && metAangepast.aangepasteKleuren.length === 1
      && terugThema.merkId === merk0.merkId,
  );

  const zwartWit = berekenMerkContrast('#000000', '#ffffff');
  const evalSlecht = evalueerMerkContrast('#94a3b8', '#ffffff');
  const evalGroot = evalueerMerkContrast('#787878', '#ffffff', true); // ~4.48:1: для великого тексту >= 3.0 ок, для малого < 4.5
  const herstelAA = herstelKleurContrastEenKlik('#94a3b8', '#ffffff', 4.5);
  const herstelAAA = herstelKleurContrastEenKlik('#94a3b8', '#808080', 7.0);

  check(
    'WCAG 2.2 AA/AAA контраст і 1-клік автовиправлення коректно обчислюють та піднімають співвідношення',
    zwartWit >= 20.9
      && !evalSlecht.aaNormaal
      && evalSlecht.niveau === 'FAAL'
      && evalGroot.geldig === true
      && herstelAA.hersteld === true
      && herstelAA.ratio >= 4.5
      && herstelAAA.hersteld === true
      && herstelAAA.ratio >= 7.0,
  );

  // Каскад типографіки (9 токенів) зі збереженням ручних перевизначень
  const extraPag = JSON.parse(JSON.stringify(docV2.paginas[0])) as typeof docV2.paginas[0];
  extraPag.id = 'pag-over';
  extraPag.pad = '/over';
  extraPag.isHome = false;
  const cascadeDocBron: SiteDocument = {
    ...docV2,
    paginas: [
      {
        ...docV2.paginas[0],
        secties: [
          {
            ...docV2.paginas[0].secties[0],
            kinderen: [
              { id: 'h1-auto', soort: 'kop', niveau: 1, tekst: 'Авто H1', stijl: { groottePx: 32, gewicht: 700 } },
              {
                id: 'h1-handmatig',
                soort: 'kop',
                niveau: 1,
                tekst: 'Ручний H1',
                stijl: { groottePx: 64, gewicht: 800, letterAfstandPx: 2.5, handmatigeTypografieOverride: true },
              },
            ],
          },
        ],
      },
      {
        ...extraPag,
        secties: [
          {
            ...extraPag.secties[0],
            kinderen: [
              { id: 'h1-pag2', soort: 'kop', niveau: 1, tekst: 'Сторінка 2 H1', stijl: { groottePx: 30, typografieToken: 'h1' } },
              { id: 'p2-pag2', soort: 'tekst', tekst: 'Абзац', stijl: { groottePx: 14 } },
            ],
          },
        ],
      },
    ],
  };

  const gewijzigdeTypo = {
    ...merk0.typografie,
    h1: { ...merk0.typografie.h1, groottePx: 54, gewicht: 800 as const, letterAfstandPx: -1.2, tekstTransform: 'uppercase' as const },
  };
  const naCascade = pasMerkTypografieCascadeToe(cascadeDocBron, gewijzigdeTypo);
  const autoH1Na = naCascade.doc.paginas[0].secties[0].kinderen[0];
  const handmatigH1Na = naCascade.doc.paginas[0].secties[0].kinderen[1];
  const pag2H1Na = naCascade.doc.paginas[1].secties[0].kinderen[0];

  check(
    'каскадне оновлення 9 токенів типографіки оновлює всі сторінки, але зберігає handmatigeTypografieOverride',
    TYPOGRAFIE_TOKENS_VOLGORDE.length === 9
      && naCascade.bijgewerktAantal >= 3
      && naCascade.behoudenOverridesAantal === 1
      && autoH1Na.stijl.groottePx === 54
      && autoH1Na.stijl.tekstTransform === 'uppercase'
      && pag2H1Na.stijl.groottePx === 54
      && handmatigH1Na.stijl.groottePx === 64
      && handmatigH1Na.stijl.letterAfstandPx === 2.5,
  );

  const knopEl: SiteElement = { id: 'kn-1', soort: 'knop', tekst: 'Дія', stijl: {} };
  const metKnopPreset = pasKnopPresetToeOpElement(knopEl, merk0, 'secundair');
  const merkCss = bouwMerkCssVariabelen(merk0);
  const alleKnopStatenEnSecties = KNOP_PRESET_IDS.every((pid) =>
    KNOP_STATEN.every((st) => {
      const s = merk0.knopPresets[pid]?.staten[st];
      return Boolean(s && s.vulling && s.rand && s.hoeken && s.schaduw && s.afstand && s.indeling);
    }),
  );

  check(
    'пресети кнопок (4 стани × 6 секцій), полів і ліній + CSS-змінні --sb-merk-* без заборонених правил',
    alleKnopStatenEnSecties
      && merk0.veldPresets.length >= 3
      && merk0.lijnPresets.length >= 3
      && metKnopPreset.stijl.knopPreset === 'secundair'
      && typeof metKnopPreset.stijl.knopStaten?.zweven?.vulling.achtergrond === 'string'
      && metKnopPreset.stijl.knopStaten?.zweven?.vulling.achtergrond.startsWith('#')
      && typeof merk0.knopPresets.primair.staten.actief.vulling.achtergrond === 'string'
      && merk0.knopPresets.primair.staten.actief.vulling.achtergrond.startsWith('#')
      && merkCss.includes('--sb-merk-primair-1:')
      && merkCss.includes('--sb-merk-h1-grootte:')
      && !merkCss.includes('[object Object]')
      && !merkCss.includes('!important')
      && !/zoom\s*:/i.test(merkCss)
      && !/position\s*:\s*fixed/i.test(merkCss),
  );

  // 3. Сітковий рушій макетів (SB-VNEXT-13..17)
  const schaalCss = bouwContainerSchaalCss(1280);
  const wrapCss = bouwVeiligeTekstWrapCss();
  const lang95 = 'W'.repeat(95);
  const onveiligLang95 = heeftOnveiligeBreedte(lang95, 390);
  const onveiligLangDesktop = heeftOnveiligeBreedte(lang95, 1280);
  const veiligKort = heeftOnveiligeBreedte('Короткий заголовок без переповнення', 390);

  check(
    'Container Queries (--sb-schaal) та захист від наддовгих нерозривних слів 90+ символів працюють чисто',
    APPARAAT_BREEDTES.computer === 1280
      && APPARAAT_BREEDTES.tablet === 768
      && APPARAAT_BREEDTES.telefoon === 390
      && schaalCss.includes('--sb-schaal: clamp(0px, 100 * 1cqw, 2560px)')
      && schaalCss.includes('@container')
      && wrapCss.includes('min-width: 0')
      && wrapCss.includes('max-width: 100%')
      && wrapCss.includes('overflow-wrap: break-word')
      && wrapCss.includes('word-break: break-word')
      && onveiligLang95 === true
      && onveiligLangDesktop === true
      && veiligKort === false,
  );

  let roosterItem = zetRoosterItemDeltaVoorApparaat(
    { kolomStart: 1, kolomSpan: 4, rijStart: 1, rijSpan: 1, volgorde: 1 },
    'tablet',
    { kolomSpan: 2, volgorde: 3 },
  );
  roosterItem = zetRoosterItemDeltaVoorApparaat(roosterItem, 'telefoon', { kolomStart: 1 });
  const rPc = losRoosterItemOp(roosterItem, 'computer');
  const rTab = losRoosterItemOp(roosterItem, 'tablet');
  const rMob = losRoosterItemOp(roosterItem, 'telefoon');

  check(
    'losRoosterItemOp реалізує Desktop-first дельта-успадкування включно з незалежною зміною volgorde',
    rPc.kolomSpan === 4
      && rPc.volgorde === 1
      && rTab.kolomSpan === 2
      && rTab.volgorde === 3
      && rMob.kolomSpan === 2
      && rMob.volgorde === 3
      && rMob.kolomStart === 1,
  );

  // Авто-стек на 30 елементах (< 2 мс) зі збереженням ручного перевизначення
  const dertigElementen: SiteElement[] = [];
  for (let i = 0; i < 30; i += 1) {
    dertigElementen.push({
      id: `grid-el-${i}`,
      soort: 'kaart',
      tekst: `Картка ${i}`,
      stijl: {
        rooster: {
          kolomStart: (i % 3) + 1,
          kolomSpan: 1,
          rijStart: Math.floor(i / 3) + 1,
          rijSpan: 1,
          volgorde: i + 1,
          ...(i === 2 ? {
            perApparaat: {
              telefoon: {
                kolomStart: 1,
                kolomSpan: 1,
                rijStart: 1,
                volgorde: 1,
                handmatigAangepast: true,
              },
            },
          } : {}),
        },
      },
    });
  }
  const testSectie30: SiteSectie = {
    id: 'sec-30',
    naam: 'Сітка 30',
    semantiek: 'section',
    indeling: 'raster',
    kolommen: 3,
    maxBreedtePx: 1280,
    minHoogtePx: 300,
    paddingY: 32,
    paddingX: 24,
    gapPx: 16,
    achtergrond: '#ffffff',
    kinderen: dertigElementen,
  };

  // Прогрів JIT для обох гілок (tablet + telefoon) та вимір детермінованого авто-стеку (< 2 мс на виклик)
  for (let w = 0; w < 10; w += 1) {
    berekenAutoStapelVoorApparaat(testSectie30, 'tablet');
    berekenAutoStapelVoorApparaat(testSectie30, 'telefoon');
  }
  const herhalingen = 20;
  const tStart = performance.now();
  let gestapeldTablet = testSectie30;
  let gestapeldMobiel = testSectie30;
  for (let r = 0; r < herhalingen; r += 1) {
    gestapeldTablet = berekenAutoStapelVoorApparaat(testSectie30, 'tablet');
    gestapeldMobiel = berekenAutoStapelVoorApparaat(testSectie30, 'telefoon');
  }
  const duurPerCallMs = (performance.now() - tStart) / (herhalingen * 2);

  const handmatigKind = gestapeldMobiel.kinderen[2];
  const eersteAutoKind = gestapeldMobiel.kinderen[0];
  const roosterCss = bouwRoosterCssVoorSectie(gestapeldMobiel, '.sec-30-wrap');

  check(
    'berekenAutoStapelVoorApparaat виконується < 2 мс на 30 елементах, будує 2/1 колонки і зберігає handmatigAangepast',
    duurPerCallMs < 2.0
      && gestapeldTablet.roosterContainer?.perApparaat?.tablet?.kolomSporen === 2
      && gestapeldMobiel.roosterContainer?.perApparaat?.telefoon?.kolomSporen === 1
      && handmatigKind.stijl.rooster?.perApparaat?.telefoon?.handmatigAangepast === true
      && handmatigKind.stijl.rooster?.perApparaat?.telefoon?.rijStart === 1
      && eersteAutoKind.stijl.rooster?.perApparaat?.telefoon?.rijStart === 2
      && roosterCss.includes('order:1')
      && roosterCss.includes('@media (max-width: 768px)'),
    `duurPerCall=${duurPerCallMs.toFixed(4)}ms`,
  );

  // 4. Транзакційний стек RFC 6902, коалесценція 300 мс, захист секції, групування, вирівнювання, буфер стилю
  const patchBron = {
    titel: 'Старт',
    items: ['A', 'B', 'C'],
    meta: { kleur: '#0f766e' },
  };
  const ops: JsonPatchOperatie[] = [
    { op: 'replace', path: '/titel', value: 'Фінал' },
    { op: 'add', path: '/meta/nieuw', value: true },
    { op: 'move', from: '/items/0', path: '/items/2' },
    { op: 'remove', path: '/items/1' },
  ];
  const naPatches = pasJsonPatchesToe(patchBron, ops);
  const invOps = maakInversePatches(patchBron, ops);
  const hersteldDoorInverse = pasJsonPatchesToe(naPatches, invOps);

  let protoBlocked = false;
  try {
    pasJsonPatchesToe(patchBron, [{ op: 'add', path: '/__proto__/polluted', value: true }]);
  } catch {
    protoBlocked = true;
  }

  check(
    'RFC 6902 JSON Patch (add/remove/replace/move) незмінний, блокує prototype pollution і точно відкочується',
    patchBron.titel === 'Старт'
      && naPatches.titel === 'Фінал'
      && JSON.stringify(hersteldDoorInverse) === JSON.stringify(patchBron)
      && protoBlocked,
  );

  const hist: TransactieGeschiedenis<{ tekst: string; x: number }> = maakTransactieGeschiedenis(
    { tekst: 'Початок', x: 10 },
    { coalesceVensterMs: 300 },
  );
  const r1 = hist.uitvoeren({ label: 'Ввід 1', coalesceSleutel: 'el-1:tekst', tijdstipMs: 1000, nieuweStaat: { tekst: 'Прив', x: 10 } });
  const r2 = hist.uitvoeren({ label: 'Ввід 2', coalesceSleutel: 'el-1:tekst', tijdstipMs: 1180, nieuweStaat: { tekst: 'Привіт', x: 10 } });
  const r3 = hist.uitvoeren({ label: 'Ввід 3', coalesceSleutel: 'el-1:tekst', tijdstipMs: 1620, nieuweStaat: { tekst: 'Привіт!', x: 10 } });
  const undo1 = hist.ongedaanMaken();
  const undo2 = hist.ongedaanMaken();
  const redo1 = hist.opnieuwUitvoeren();

  check(
    'TransactieGeschiedenis зливає правки в межах 300 мс, розділяє >300 мс та підтримує Undo/Redo',
    !r1.samengevoegd
      && r2.samengevoegd === true
      && !r3.samengevoegd
      && undo1.ok && undo1.staat.tekst === 'Привіт'
      && undo2.ok && undo2.staat.tekst === 'Початок'
      && redo1.ok && redo1.staat.tekst === 'Привіт',
  );

  // Захист останнього розділу + 100% відновлення складної секції
  const eenSectie = [docV2.paginas[0].secties[0]];
  const delLaatste = verwijderSectieMetBescherming(eenSectie, eenSectie[0].id);
  const tweeSecties: SiteSectie[] = [
    {
      ...docV2.paginas[0].secties[0],
      id: 'sec-complex',
      kinderen: [
        { id: 'c1', soort: 'kop', niveau: 1, tekst: 'Складна секція', stijl: { tekstKleur: '#0f172a' } },
        { id: 'c2', soort: 'knop', tekst: 'Кнопка', stijl: { achtergrond: '#0f766e' } },
      ],
    },
    { ...docV2.paginas[0].secties[0], id: 'sec-keep' },
  ];
  const delEenVanTwee = verwijderSectieMetBescherming(tweeSecties, 'sec-complex');
  const hersteldSecties = delEenVanTwee.ok
    ? pasJsonPatchesToe(delEenVanTwee.secties, delEenVanTwee.inversePatches)
    : [];

  check(
    'verwijderSectieMetBescherming блокує видалення останньої секції та 100% відновлює багатокомпонентну секцію',
    !delLaatste.ok
      && delLaatste.code === 'MAG_LAATSTE_SECTIE_NIET_VERWIJDEREN'
      && delEenVanTwee.ok
      && delEenVanTwee.secties.length === 1
      && hersteldSecties.length === 2
      && hersteldSecties[0].id === 'sec-complex'
      && hersteldSecties[0].kinderen.length === 2
      && hersteldSecties[0].kinderen[0].tekst === 'Складна секція',
  );

  // Marquee + Shift+Click + Групування + Вирівнювання по 6 осях + Розподіл + Буфер стилю
  const rects: ElementRechthoek[] = [
    { id: 'r1', x: 20, y: 30, w: 100, h: 40 },
    { id: 'r2', x: 180, y: 70, w: 60, h: 80 },
    { id: 'r3', x: 400, y: 150, w: 80, h: 50 },
  ];
  const marqueeNorm = berekenMarqueeSelectie({ x: 10, y: 20, w: 200, h: 100 }, rects);
  const marqueeOmgekeerd = berekenMarqueeSelectie({ x: 210, y: 120, w: -200, h: -100 }, rects);
  const shiftToe = berekenShiftKlikSelectie(['r1'], 'r3', true);
  const shiftUit = berekenShiftKlikSelectie(shiftToe, 'r1', true);

  const uitLinks = lijnElementenUit(rects, 'links');
  const uitMiddenX = lijnElementenUit(rects, 'midden_x');
  const uitRechts = lijnElementenUit(rects, 'rechts');
  const uitBoven = lijnElementenUit(rects, 'boven');
  const uitMiddenY = lijnElementenUit(rects, 'midden_y');
  const uitOnder = lijnElementenUit(rects, 'onder');
  const verdHor = verdeelElementen(rects, 'horizontaal');
  const verdVer = verdeelElementen(rects, 'verticaal');
  const hGap1 = verdHor[1].x - (verdHor[0].x + verdHor[0].w);
  const hGap2 = verdHor[2].x - (verdHor[1].x + verdHor[1].w);
  const vGap1 = verdVer[1].y - (verdVer[0].y + verdVer[0].h);
  const vGap2 = verdVer[2].y - (verdVer[1].y + verdVer[1].h);

  const groepSecties: SiteSectie[] = [
    {
      ...eenSectie[0],
      indeling: 'vrij',
      kinderen: [
        { id: 'g1', soort: 'tekst', tekst: 'Перший', stijl: { x: 40, y: 50, w: 120, minHoogte: 40 } },
        { id: 'g2', soort: 'knop', tekst: 'Другий', stijl: { x: 200, y: 90, w: 140, minHoogte: 50 } },
        { id: 'g3', soort: 'vorm', tekst: 'Окремий', stijl: { x: 500, y: 20 } },
      ],
    },
  ];
  const gegroepeerd = groepeerElementen(groepSecties, ['g1', 'g2'], 'Блок CTA');
  const ontgroepeerd = gegroepeerd.ok && gegroepeerd.groepId
    ? ontgroepeerElement(gegroepeerd.secties, gegroepeerd.groepId)
    : null;

  const bronEl: SiteElement = {
    id: 'bron-el',
    soort: 'knop',
    tekst: 'Оригінальний текст А',
    stijl: {
      x: 10,
      y: 20,
      achtergrond: '#1d4ed8',
      tekstKleur: '#ffffff',
      straalPx: 20,
      schaduw: 'sterk',
      rooster: { kolomStart: 1, kolomSpan: 2 },
    },
  };
  const doelEl: SiteElement = {
    id: 'doel-el',
    soort: 'knop',
    tekst: 'Цільовий текст Б',
    stijl: {
      x: 340,
      y: 210,
      achtergrond: '#ffffff',
      tekstKleur: '#0f172a',
      rooster: { kolomStart: 3, kolomSpan: 1 },
    },
  };
  const snap = kopieerElementStijlSnapshot(bronEl);
  const geplakt = plakElementStijlSnapshot(doelEl, snap);

  check(
    'Marquee, Shift+Click, вирівнювання по 6 осях, рівномірний розподіл, групування та буфер обміну стилів',
    marqueeNorm.join(',') === 'r1,r2'
      && marqueeOmgekeerd.join(',') === 'r1,r2'
      && shiftToe.join(',') === 'r1,r3'
      && shiftUit.join(',') === 'r3'
      && uitLinks.every((r) => r.x === 20)
      && Math.abs((uitMiddenX[0].x + uitMiddenX[0].w / 2) - (uitMiddenX[2].x + uitMiddenX[2].w / 2)) < 0.01
      && uitRechts.every((r) => r.x + r.w === 480)
      && uitBoven.every((r) => r.y === 30)
      && Math.abs((uitMiddenY[0].y + uitMiddenY[0].h / 2) - (uitMiddenY[2].y + uitMiddenY[2].h / 2)) < 0.01
      && uitOnder.every((r) => r.y + r.h === 200)
      && Math.abs(hGap1 - hGap2) < 0.1
      && Math.abs(vGap1 - vGap2) < 0.1
      && gegroepeerd.ok && gegroepeerd.secties[0].kinderen.length === 2
      && Boolean(ontgroepeerd?.ok && ontgroepeerd.secties[0].kinderen.length === 3 && ontgroepeerd.secties[0].kinderen[1].stijl.x === 200)
      && geplakt.id === 'doel-el'
      && geplakt.tekst === 'Цільовий текст Б'
      && geplakt.stijl.x === 340
      && geplakt.stijl.y === 210
      && geplakt.stijl.rooster?.kolomStart === 3
      && geplakt.stijl.achtergrond === '#1d4ed8'
      && geplakt.stijl.straalPx === 20,
  );

  // 5. Поведінкові перевірки компіляції rijkTekstHtml + semantischeTag, 'vrij', :where(.sb-wrap.sb-raster-dyn),
  //    synchroniseerGlobaleSecties, MELDGROEP-001 і mail-opstel saveDraft BCC-ізоляція
  const vuileRijkHtml = '<script>alert(1)</script><img src="x" onerror="evil()"><strong>Жирний</strong> <em>курсив</em> <a href="https://example.org" onclick="bad()">Посилання</a><ul><li>Пункт</li></ul>';
  const schooneRijk = sanitiseerRijkTekstHtml(vuileRijkHtml);

  const kolom1Sectie: SiteSectie = {
    id: 'sec-kolom1',
    naam: 'Одноколонна секція',
    semantiek: 'section',
    indeling: 'kolom',
    kolommen: 1,
    maxBreedtePx: 960,
    minHoogtePx: 180,
    paddingY: 24,
    paddingX: 20,
    gapPx: 12,
    achtergrond: '#ffffff',
    kinderen: [
      { id: 'k1-a', soort: 'kop', niveau: 2, tekst: 'Перший', stijl: {} },
      { id: 'k1-b', soort: 'tekst', tekst: 'Другий', stijl: {} },
    ],
  };
  const kolom1TabletStapel = berekenAutoStapelVoorApparaat(kolom1Sectie, 'tablet');

  const compilatieDoc: SiteDocument = {
    ...docV2,
    paginas: [
      {
        ...docV2.paginas[0],
        secties: [
          {
            id: 'sec-rijk-vrij',
            naam: 'Вільний блок',
            semantiek: 'section',
            indeling: 'vrij',
            maxBreedtePx: 1200,
            minHoogtePx: 320,
            paddingY: 20,
            paddingX: 20,
            gapPx: 16,
            achtergrond: '#ffffff',
            kinderen: [
              {
                id: 'el-rijk-blockquote',
                soort: 'tekst',
                semantischeTag: 'blockquote',
                tekst: 'Резервний текст',
                rijkTekstHtml: vuileRijkHtml,
                stijl: { x: 148, y: 76, w: 320, minHoogte: 90, rotatie: 15 },
              },
            ],
          },
          kolom1Sectie,
          {
            ...kolom1Sectie,
            id: 'sec-raster-3',
            naam: 'Сітка 3',
            indeling: 'raster',
            kolommen: 3,
          },
        ],
      },
    ],
  };
  const compiled = compileerSiteNaarStatisch(compilatieDoc);
  const compHtml = compiled.bestanden['index.html'];
  const compCss = compiled.bestanden['assets/site.css'];

  check(
    'sanitiseerRijkTekstHtml + rijkTekstHtml + semantischeTag та вільне полотно (position:absolute/rotate) й :where(.sb-wrap.sb-raster-dyn) компілюються чисто',
    schooneRijk.includes('<strong>Жирний</strong>')
      && schooneRijk.includes('<em>курсив</em>')
      && schooneRijk.includes('<a href="https://example.org">Посилання</a>')
      && schooneRijk.includes('<ul><li>Пункт</li></ul>')
      && !schooneRijk.includes('<script')
      && !schooneRijk.includes('onerror')
      && !schooneRijk.includes('onclick')
      && compHtml.includes('<blockquote class="sb-tekst-veilig sb-el-el-rijk-blockquote"')
      && compHtml.includes('<strong>Жирний</strong>')
      && compHtml.includes('<a href="https://example.org">Посилання</a>')
      && compHtml.includes('<ul><li>Пункт</li></ul>')
      && !compHtml.includes('onerror=')
      && !compHtml.includes('alert(1)')
      && compCss.includes('position:absolute;left:148px;top:76px')
      && compCss.includes('transform:rotate(15deg)')
      && compCss.includes(':where(.sb-wrap.sb-raster-dyn){grid-template-columns:repeat(2,minmax(0,1fr))}')
      && kolom1TabletStapel.roosterContainer?.perApparaat?.tablet?.kolomSporen === 1,
  );

  // synchroniseerGlobaleSecties поширює зміни глобальних шапки та футера між сторінками зі збереженням унікальних ID
  const globHeader: SiteSectie = {
    ...docV2.paginas[0].secties[0],
    id: 'sec-glob-head-p1',
    naam: 'Глобальна шапка',
    semantiek: 'header',
    isMaster: true,
    isGlobaal: true,
    globaalSleutel: 'globaal-header',
    kinderen: [{ id: 'hd-brand-1', soort: 'kop', niveau: 2, tekst: 'Оновлений бренд 2026', stijl: {} }],
  };
  const globFooter: SiteSectie = {
    ...docV2.paginas[0].secties[0],
    id: 'sec-glob-foot-p1',
    naam: 'Глобальний футер',
    semantiek: 'footer',
    isMaster: true,
    isGlobaal: true,
    globaalSleutel: 'globaal-footer',
    kinderen: [{ id: 'ft-copy-1', soort: 'tekst', tekst: '© 2026 Оновлений футер', stijl: {} }],
  };
  const tweePagDoc: SiteDocument = {
    ...docV2,
    paginas: [
      { ...docV2.paginas[0], id: 'pag-home', pad: '/', isHome: true, secties: [globHeader, kolom1Sectie, globFooter] },
      {
        ...docV2.paginas[0],
        id: 'pag-over',
        titel: 'Про нас',
        pad: '/over',
        isHome: false,
        secties: [
          { ...globHeader, id: 'sec-glob-head-p2', kinderen: [{ id: 'hd-brand-2', soort: 'kop', niveau: 2, tekst: 'Старий бренд', stijl: {} }] },
          { ...kolom1Sectie, id: 'sec-lok-p2', naam: 'Локальний контент', kinderen: [{ id: 'lok-2', soort: 'tekst', tekst: 'Власний текст сторінки 2', stijl: {} }] },
          { ...globFooter, id: 'sec-glob-foot-p2', kinderen: [{ id: 'ft-copy-2', soort: 'tekst', tekst: 'Старий футер', stijl: {} }] },
        ],
      },
    ],
  };
  const gesyncDoc = synchroniseerGlobaleSecties(tweePagDoc, 'pag-home');
  const p2Secties = gesyncDoc.paginas[1].secties;
  const p1HeaderKind = gesyncDoc.paginas[0].secties[0].kinderen[0];
  const p2HeaderKind = p2Secties[0].kinderen[0];
  const botsingDoc: SiteDocument = {
    ...tweePagDoc,
    paginas: [
      tweePagDoc.paginas[0],
      {
        ...tweePagDoc.paginas[1],
        secties: [
          tweePagDoc.paginas[1].secties[0],
          { ...kolom1Sectie, id: 'sec-lok-botsing', kinderen: [{ id: 'hd-brand-1', soort: 'tekst', tekst: 'Локальний ID', stijl: {} }] },
          tweePagDoc.paginas[1].secties[2],
        ],
      },
    ],
  };
  const botsingGesync = synchroniseerGlobaleSecties(botsingDoc, 'pag-home');
  check(
    'synchroniseerGlobaleSecties синхронізує глобальні Header і Footer між сторінками, не чіпаючи локальні секції та уникаючи колізій ID',
    p2Secties[0].id === 'sec-glob-head-p2'
      && p2Secties[0].globaalSleutel === 'globaal-header'
      && p2HeaderKind?.tekst === 'Оновлений бренд 2026'
      && p2HeaderKind !== p1HeaderKind
      && p2Secties[1].kinderen[0]?.tekst === 'Власний текст сторінки 2'
      && p2Secties[2].id === 'sec-glob-foot-p2'
      && p2Secties[2].kinderen[0]?.tekst === '© 2026 Оновлений футер'
      && botsingGesync.paginas[1].secties[0].kinderen[0]?.id !== 'hd-brand-1'
      && botsingGesync.paginas[1].secties[1].kinderen[0]?.id === 'hd-brand-1',
  );

  // MELDGROEP-001 (без підстановки часу в емблему «Чому», коли reden порожній) + mail-opstel saveDraft BCC-ізоляція
  const pulsZonderReden = verrijkGebeurtenisVoorPuls(
    {
      id: 'ev-zonder-reden',
      ruimte: 'prive',
      externeSleutel: 'ev-zonder-reden',
      kanaal: 'mail',
      subdomein: 'mail',
      prioriteit: 'normaal',
      titel: 'Новий лист без причини',
      bericht: '',
      uitleg: '',
      bron: 'Пошта',
      contextLabel: 'Вхідні',
      herhalingen: 1,
      status: 'nieuw',
      uitgesteldTot: null,
      aangemaaktOp: 1_765_000_000_000,
      bijgewerktOp: 1_765_000_060_000,
      bijlagen: [],
      acties: [],
      meta: {},
      aiSamenvatting: null,
    },
    'uk',
  );
  const mailOpstelBron = readFileSync(join(WORTEL, 'backend/mail-opstel.ts'), 'utf8');
  const saveDraftIdx = mailOpstelBron.indexOf('export async function saveDraft');
  const saveDraftEinde = mailOpstelBron.indexOf('export async function listDrafts', saveDraftIdx);
  const saveDraftSnit = saveDraftIdx >= 0 && saveDraftEinde > saveDraftIdx ? mailOpstelBron.slice(saveDraftIdx, saveDraftEinde) : '';
  check(
    'MELDGROEP-001 приховує емблему «Чому» без підстановки часу, а mail-opstel saveDraft використовує BCC-ізоляцію',
    !pulsZonderReden.emblemen.some((e) => e.vraag === 'Чому' || e.vraag === 'Waarom')
      && saveDraftSnit.includes('resolveIsolatedReplyContext')
      && saveDraftSnit.includes('safeReplyTargetAndRecipients'),
  );

  // 6. Мовний закон і чистота shared/sitebouwer-*.ts
  const teScannen = [
    'shared/sitebouwer-model.ts',
    'shared/sitebouwer-merk.ts',
    'shared/sitebouwer-rooster.ts',
    'shared/sitebouwer-transacties.ts',
    'tests/eenheid/sitebouwer-008-kern-en-rooster.test.ts',
  ];
  let schoon = true;
  for (const rel of teScannen) {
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
  }
  check('усі файли Треку 1 чисті від російських літер, node:*, DOM, .at, .replaceAll та vlaggen', schoon);

  return einde();
}
