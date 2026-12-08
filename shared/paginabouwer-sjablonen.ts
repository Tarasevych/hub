// Paginabouwer — tweetalige sectiebibliotheek (uk/nl), 4 startsjablonen en 1-klik omzetter vanaf WerkbladV3.
// Zuiver TypeScript zonder DOM-, React- of Node-afhankelijkheden.

import {
  PAGINABOUWER_APPARATEN,
  maakKnoopId,
  normaliseerBladBoom,
  normaliseerSiteThema,
  schoonTekst,
  standaardSiteThema,
  type BladBoom,
  type BouwerApparaat,
  type BouwerApparaatOverride,
  type BouwerKnoop,
  type BouwerStijl,
  type SiteThema,
} from './paginabouwer-model';
import type { ApparaatKlasse, CanvasLayout, DesktopEntry } from './werkblad-v3-types';

export type BouwerTaal = 'uk' | 'nl';
export type TweetaligTekst = { uk: string; nl: string };

export interface BouwerSectieDef {
  id: string;
  categorie: 'held' | 'inhoud' | 'handel' | 'navigatie' | 'cms' | 'portaal';
  titel: TweetaligTekst;
  beschrijving: TweetaligTekst;
  bouw: (taal: BouwerTaal, thema?: SiteThema) => BouwerKnoop;
}

export interface BouwerSjabloonCollectie {
  slug: string;
  naam: string;
  soort: 'collectie' | 'inzendingen';
  velden: Array<{ sleutel: string; label: string; soort: 'tekst' | 'email' | 'lang_tekst' | 'url' }>;
  rijen: Array<Record<string, unknown>>;
}

export interface BouwerSjabloonBlad {
  padSlug: string;
  titel: string;
  isStartpagina: boolean;
  boom: BladBoom;
}

export interface BouwerSjabloon {
  id: string;
  naam: TweetaligTekst;
  beschrijving: TweetaligTekst;
  categorie: string;
  thema: SiteThema;
  bladen: BouwerSjabloonBlad[];
  collecties: BouwerSjabloonCollectie[];
}

const kies = (taal: BouwerTaal, uk: string, nl: string): string => (taal === 'uk' ? uk : nl);

function sectieDoos(
  naam: string,
  thema: SiteThema,
  stijl: BouwerStijl,
  kinderen: BouwerKnoop[],
): BouwerKnoop {
  return {
    id: maakKnoopId('sec'),
    soort: 'doos',
    naam,
    stijl: {
      indeling: 'kolom',
      gat: 20,
      opvulling: [48, 32, 48, 32],
      achtergrond: thema.achtergrond,
      kleur: thema.tekst,
      ...stijl,
    },
    inhoud: {},
    kinderen,
  };
}

export const PAGINABOUWER_SECTIES: readonly BouwerSectieDef[] = [
  {
    id: 'held_klassiek',
    categorie: 'held',
    titel: { uk: 'Класичний перший екран', nl: 'Klassieke held-sectie' },
    beschrijving: {
      uk: 'Заголовок, підзаголовок і дві кнопки дії на виразному тлі.',
      nl: 'Koptekst, ondertitel en twee actieknoppen op een heldere achtergrond.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Перший екран', 'Held-sectie'),
        t,
        {
          achtergrond: { soort: 'verloop', hoek: 135, van: t.oppervlak, naar: t.achtergrond },
          opvulling: [72, 40, 72, 40],
          uitlijning: 'midden',
          straal: t.basisStraal,
        },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            naam: kies(taal, 'Головний заголовок', 'Hoofdkop'),
            stijl: {
              tekstgrootte: 44,
              lettergewicht: 800,
              regelhoogte: 1.15,
              tekstUitlijning: 'midden',
              kleur: t.tekst,
            },
            animatie: { soort: 'opkomen', duurMs: 420 },
            inhoud: {
              kopNiveau: 1,
              tekst: kies(
                taal,
                'Створіть власний відкритий простір без обмежень',
                'Bouw uw eigen open webstek zonder beperkingen',
              ),
            },
          },
          {
            id: maakKnoopId('txt'),
            soort: 'tekst',
            naam: kies(taal, 'Опис', 'Ondertitel'),
            stijl: {
              tekstgrootte: 18,
              regelhoogte: 1.6,
              tekstUitlijning: 'midden',
              kleur: t.gedempt,
              breedte: 720,
            },
            inhoud: {
              tekst: kies(
                taal,
                'Швидкий візуальний редактор, власна база CMS, інтерактивні віджети та повний експорт HTML/JSON на ваш сервер.',
                'Snelle visuele bewerker, eigen CMS-collecties, interactieve modules en volledige HTML/JSON-export naar uw eigen server.',
              ),
            },
          },
          {
            id: maakKnoopId('rij'),
            soort: 'doos',
            naam: kies(taal, 'Кнопки дій', 'Actieknoppen'),
            stijl: { indeling: 'rij', gat: 14, verdeling: 'midden', uitlijning: 'midden' },
            inhoud: {},
            kinderen: [
              {
                id: maakKnoopId('btn'),
                soort: 'knop',
                naam: kies(taal, 'Головна кнопка', 'Primaire knop'),
                stijl: {
                  achtergrond: t.primair,
                  kleur: '#ffffff',
                  opvulling: [14, 28, 14, 28],
                  straal: t.basisStraal,
                  lettergewicht: 700,
                  tekstgrootte: 16,
                },
                zweefStijl: { schaal: 1.03, schaduw: 'middel' },
                actie: { soort: 'anker', doel: '#contact' },
                inhoud: { label: kies(taal, 'Розпочати зараз', 'Nu starten') },
              },
              {
                id: maakKnoopId('btn'),
                soort: 'knop',
                naam: kies(taal, 'Другорядна кнопка', 'Secundaire knop'),
                stijl: {
                  achtergrond: t.oppervlak,
                  kleur: t.tekst,
                  randBreedte: 1,
                  randKleur: t.gedempt,
                  randStijl: 'solid',
                  opvulling: [14, 26, 14, 26],
                  straal: t.basisStraal,
                  lettergewicht: 600,
                  tekstgrootte: 16,
                },
                actie: { soort: 'anker', doel: '#diensten' },
                inhoud: { label: kies(taal, 'Дізнатися більше', 'Meer informatie') },
              },
            ],
          },
        ],
      );
    },
  },
  {
    id: 'held_gesplitst',
    categorie: 'held',
    titel: { uk: 'Двоколонковий перший екран', nl: 'Gesplitste held-sectie' },
    beschrijving: {
      uk: 'Текст і заклик до дії ліворуч, візуальна картка праворуч.',
      nl: 'Tekst en oproep links, visueel kader rechts.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return {
        id: maakKnoopId('kol'),
        soort: 'kolommen',
        naam: kies(taal, 'Секція з двома колонками', 'Gesplitste held'),
        stijl: {
          indeling: 'raster',
          kolommen: 2,
          gat: 32,
          opvulling: [56, 32, 56, 32],
          achtergrond: t.achtergrond,
          uitlijning: 'midden',
        },
        inhoud: {},
        kinderen: [
          {
            id: maakKnoopId('doos'),
            soort: 'doos',
            naam: kies(taal, 'Ліва колонка', 'Linkerkolom'),
            stijl: { indeling: 'kolom', gat: 16, uitlijning: 'start' },
            inhoud: {},
            kinderen: [
              {
                id: maakKnoopId('kop'),
                soort: 'kop',
                stijl: { tekstgrootte: 38, lettergewicht: 800, color: undefined, kleur: t.tekst } as BouwerStijl,
                inhoud: {
                  kopNiveau: 1,
                  tekst: kies(taal, 'Ваш продукт у найкращому світлі', 'Uw product helder gepresenteerd'),
                },
              },
              {
                id: maakKnoopId('txt'),
                soort: 'tekst',
                stijl: { tekstgrootte: 17, regelhoogte: 1.6, kleur: t.gedempt },
                inhoud: {
                  tekst: kies(
                    taal,
                    'Поясніть цінність за лічені секунди та запропонуйте відвідувачам чіткий наступний крок.',
                    'Leg uw waarde in enkele seconden uit en bied bezoekers een duidelijke vervolgstap.',
                  ),
                },
              },
              {
                id: maakKnoopId('btn'),
                soort: 'knop',
                stijl: {
                  achtergrond: t.primair,
                  kleur: '#ffffff',
                  opvulling: [13, 24, 13, 24],
                  straal: t.basisStraal,
                  lettergewicht: 600,
                },
                actie: { soort: 'anker', doel: '#prijzen' },
                inhoud: { label: kies(taal, 'Переглянути тарифи', 'Bekijk pakketten') },
              },
            ],
          },
          {
            id: maakKnoopId('krt'),
            soort: 'kaart',
            naam: kies(taal, 'Візуальний акцент', 'Visuele kaart'),
            stijl: {
              achtergrond: { soort: 'verloop', hoek: 135, van: t.primair, naar: t.secundair },
              kleur: '#ffffff',
              opvulling: [40, 32, 40, 32],
              straal: t.basisStraal,
              schaduw: 'diep',
              minHoogte: 260,
            },
            inhoud: {
              label: kies(taal, 'Живий попередній перегляд', 'Direct voorbeeld'),
              tekst: kies(
                taal,
                'Повністю адаптивна верстка для комп’ютера, планшета і телефона з контролем контрасту WCAG.',
                'Volledig responsief ontwerp voor computer, tablet en telefoon met WCAG-contrastcontrole.',
              ),
            },
          },
        ],
      };
    },
  },
  {
    id: 'diensten_3kol',
    categorie: 'inhoud',
    titel: { uk: 'Три картки переваг', nl: 'Drie dienstenkaarten' },
    beschrijving: {
      uk: 'Сітка з трьох карток із заголовками та описами.',
      nl: 'Raster van drie kaarten met koppen en toelichting.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      const kaarten = [
        {
          titel: kies(taal, 'Повний контроль даних', 'Volledig eigenaarschap'),
          tekst: kies(
            taal,
            'Усі сторінки, колекції CMS та налаштування залишаються на вашому сервері (BYOS).',
            'Alle pagina’s, CMS-collecties en instellingen blijven op uw eigen server (BYOS).',
          ),
        },
        {
          titel: kies(taal, 'Адаптивний дизайн', 'Responsieve opmaak'),
          tekst: kies(
            taal,
            'Окремі налаштування видимості й розмірів для комп’ютера, планшета та смартфона.',
            'Afzonderlijke weergave en maatvoering voor computer, tablet en telefoon.',
          ),
        },
        {
          titel: kies(taal, 'Безпечна ШІ-допомога', 'Veilige AI-ondersteuning'),
          tekst: kies(
            taal,
            'Генеруйте секції й інтерактивні віджети в ізольованій пісочниці з попереднім переглядом.',
            'Genereer secties en interactieve modules in een geïsoleerde zandbak met voorbeeldweergave.',
          ),
        },
      ];
      return sectieDoos(
        kies(taal, 'Переваги (3 колонки)', 'Diensten (3 kolommen)'),
        t,
        { opvulling: [56, 32, 56, 32] },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 30, lettergewicht: 700, tekstUitlijning: 'midden' },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Ключові можливості', 'Belangrijkste mogelijkheden') },
          },
          {
            id: maakKnoopId('kol'),
            soort: 'kolommen',
            stijl: { indeling: 'raster', kolommen: 3, gat: 20 },
            inhoud: {},
            kinderen: kaarten.map((item) => ({
              id: maakKnoopId('krt'),
              soort: 'kaart',
              stijl: {
                achtergrond: t.oppervlak,
                kleur: t.tekst,
                opvulling: [24, 24, 24, 24],
                straal: t.basisStraal,
                randBreedte: 1,
                randKleur: '#cbd5e1',
                randStijl: 'solid',
                schaduw: 'licht',
              },
              zweefStijl: { verschuivingY: -3, schaduw: 'middel' },
              inhoud: { label: item.titel, tekst: item.tekst },
            })),
          },
        ],
      );
    },
  },
  {
    id: 'prijzen_tabel',
    categorie: 'handel',
    titel: { uk: 'Таблиця тарифів', nl: 'Prijstabel (3 niveaus)' },
    beschrijving: {
      uk: 'Три рівні тарифів із виділеним рекомендованим пакетом.',
      nl: 'Drie prijspakketten met een uitgelichte aanbeveling.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Тарифи', 'Prijzen'),
        t,
        { opvulling: [56, 32, 56, 32], achtergrond: t.oppervlak },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 30, lettergewicht: 700, tekstUitlijning: 'midden' },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Прозорі умови', 'Heldere pakketten') },
          },
          {
            id: maakKnoopId('prz'),
            soort: 'prijzen',
            naam: kies(taal, 'Тарифні плани', 'Prijspakketten'),
            stijl: { indeling: 'raster', kolommen: 3, gat: 20, kleur: t.tekst },
            inhoud: {
              items: [
                {
                  id: 'basis',
                  titel: kies(taal, 'Старт', 'Basis'),
                  prijs: kies(taal, '€0 / міс', '€0 / mnd'),
                  tekst: kies(taal, 'Для особистого портфоліо та нотаток.', 'Voor persoonlijke etalage en proefprojecten.'),
                  kenmerken: [
                    kies(taal, 'До 5 сторінок', 'Tot 5 pagina’s'),
                    kies(taal, 'Експорт JSON і HTML', 'JSON- en HTML-export'),
                  ],
                },
                {
                  id: 'pro',
                  titel: kies(taal, 'Студія', 'Studio'),
                  prijs: kies(taal, '€19 / міс', '€19 / mnd'),
                  uitgelicht: true,
                  tekst: kies(taal, 'Для команд, власних доменів і CMS.', 'Voor teams, eigen domein en CMS-collecties.'),
                  kenmerken: [
                    kies(taal, 'Необмежені колекції CMS', 'Onbeperkte CMS-collecties'),
                    kies(taal, 'Знімки версій і відкіт', 'Versieopnamen en terugdraaien'),
                    kies(taal, 'Власний домен HTTPS', 'Eigen HTTPS-domein'),
                  ],
                },
                {
                  id: 'eigenaar',
                  titel: kies(taal, 'Автономний', 'Zelfbeheer'),
                  prijs: kies(taal, 'BYOS', 'BYOS'),
                  tekst: kies(taal, 'Повний суверенітет на власному сервері.', 'Volledige autonomie op eigen infrastructuur.'),
                  kenmerken: [
                    kies(taal, 'Статичний білд без залежностей', 'Statische uitvoer zonder afhankelijkheden'),
                    kies(taal, 'Відкритий формат пакета', 'Open pakketformaat'),
                  ],
                },
              ],
            },
          },
        ],
      );
    },
  },
  {
    id: 'over_ons',
    categorie: 'inhoud',
    titel: { uk: 'Про нас і показники', nl: 'Over ons en kengetallen' },
    beschrijving: {
      uk: 'Коротка історія та три ключові цифри довіри.',
      nl: 'Kort verhaal met drie kerncijfers.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Про нас', 'Over ons'),
        t,
        { opvulling: [56, 32, 56, 32] },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 30, lettergewicht: 700 },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Чому нам довіряють', 'Waarom kiezen voor ons') },
          },
          {
            id: maakKnoopId('txt'),
            soort: 'tekst',
            stijl: { tekstgrootte: 17, regelhoogte: 1.65, kleur: t.gedempt },
            inhoud: {
              tekst: kies(
                taal,
                'Ми будуємо прозорі й довговічні цифрові інструменти без прихованих прив’язок до постачальника.',
                'Wij bouwen transparante en duurzame digitale hulpmiddelen zonder verborgen leveranciersbinding.',
              ),
            },
          },
          {
            id: maakKnoopId('kol'),
            soort: 'kolommen',
            stijl: { indeling: 'raster', kolommen: 3, gat: 20 },
            inhoud: {},
            kinderen: [
              {
                id: maakKnoopId('krt'),
                soort: 'kaart',
                stijl: { achtergrond: t.oppervlak, opvulling: [20, 20, 20, 20], straal: t.basisStraal },
                inhoud: { label: '99.9%', tekst: kies(taal, 'Стабільна доступність сторінок', 'Betrouwbare beschikbaarheid') },
              },
              {
                id: maakKnoopId('krt'),
                soort: 'kaart',
                stijl: { achtergrond: t.oppervlak, opvulling: [20, 20, 20, 20], straal: t.basisStraal },
                inhoud: { label: 'WCAG AA+', tekst: kies(taal, 'Перевірена читабельність інтерфейсу', 'Gecontroleerd kleurcontrast') },
              },
              {
                id: maakKnoopId('krt'),
                soort: 'kaart',
                stijl: { achtergrond: t.oppervlak, opvulling: [20, 20, 20, 20], straal: t.basisStraal },
                inhoud: { label: '100% BYOS', tekst: kies(taal, 'Повний експорт у JSON і HTML', 'Volledige JSON- en HTML-export') },
              },
            ],
          },
        ],
      );
    },
  },
  {
    id: 'faq_accordeon',
    categorie: 'inhoud',
    titel: { uk: 'Часті запитання (FAQ)', nl: 'Veelgestelde vragen (FAQ)' },
    beschrijving: {
      uk: 'Інтерактивний акордеон із відповідями на типові запитання.',
      nl: 'Uitklapbare accordeon met antwoorden op veelgestelde vragen.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Часті запитання', 'Veelgestelde vragen'),
        t,
        { opvulling: [56, 32, 56, 32] },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 30, lettergewicht: 700 },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Часті запитання', 'Veelgestelde vragen') },
          },
          {
            id: maakKnoopId('acc'),
            soort: 'accordeon',
            naam: kies(taal, 'Список запитань', 'Vragenlijst'),
            stijl: { achtergrond: t.oppervlak, opvulling: [16, 20, 16, 20], straal: t.basisStraal },
            inhoud: {
              items: [
                {
                  id: 'q1',
                  titel: kies(taal, 'Чи можна перенести сайт на інший хостинг?', 'Kan ik mijn site naar een andere server verplaatsen?'),
                  tekst: kies(
                    taal,
                    'Так. Одним натисканням ви завантажуєте повний пакет JSON або статичні HTML/CSS-файли без жодної прив’язки.',
                    'Ja. Met één klik exporteert u het volledige JSON-pakket of statische HTML/CSS-bestanden zonder afhankelijkheden.',
                  ),
                },
                {
                  id: 'q2',
                  titel: kies(taal, 'Як працюють інтерактивні ШІ-віджети?', 'Hoe werken interactieve AI-modules?'),
                  tekst: kies(
                    taal,
                    'Кожен віджет виконується в ізольованому iframe (sandbox="allow-scripts") через Blob URL без доступу до основної сторінки.',
                    'Elke module draait geïsoleerd in een iframe (sandbox="allow-scripts") via een Blob-URL zonder toegang tot de hoofd-DOM.',
                  ),
                },
                {
                  id: 'q3',
                  titel: kies(taal, 'Чи підтримується відкіт до попередньої версії?', 'Kan ik terugdraaien naar een eerdere versie?'),
                  tekst: kies(
                    taal,
                    'Так, кожна публікація чи ручне збереження створює знімок, до якого можна безпечно повернутися.',
                    'Ja, elke publicatie of handmatige opname bewaart een herstelpunt waarnaar u veilig kunt terugdraaien.',
                  ),
                },
              ],
            },
          },
        ],
      );
    },
  },
  {
    id: 'contact_formulier',
    categorie: 'handel',
    titel: { uk: 'Контактна форма', nl: 'Contactformulier' },
    beschrijving: {
      uk: 'Форма зворотного зв’язку з прив’язкою до колекції «inzendingen».',
      nl: 'Contactformulier gekoppeld aan de collectie «inzendingen».',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Контакти', 'Contactformulier'),
        t,
        { opvulling: [56, 32, 56, 32], achtergrond: t.oppervlak },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 30, lettergewicht: 700 },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Зв’яжіться з нами', 'Neem contact op') },
          },
          {
            id: maakKnoopId('frm'),
            soort: 'formulier',
            naam: kies(taal, 'Форма заявки', 'Aanvraagformulier'),
            stijl: {
              achtergrond: t.achtergrond,
              opvulling: [24, 24, 24, 24],
              straal: t.basisStraal,
              randBreedte: 1,
              randKleur: '#cbd5e1',
              randStijl: 'solid',
            },
            cmsKoppeling: { collectieSlug: 'inzendingen' },
            inhoud: {
              velden: [
                { sleutel: 'naam', label: kies(taal, 'Ім’я', 'Naam'), soort: 'tekst', verplicht: true },
                { sleutel: 'email', label: kies(taal, 'Ел. пошта', 'E-mailadres'), soort: 'email', verplicht: true },
                { sleutel: 'bericht', label: kies(taal, 'Повідомлення', 'Bericht'), soort: 'lang_tekst', verplicht: true },
              ],
              knopTekst: kies(taal, 'Надіслати заявку', 'Bericht versturen'),
              succesTekst: kies(taal, 'Дякуємо! Ваше повідомлення збережено.', 'Bedankt! Uw bericht is ontvangen.'),
            },
          },
        ],
      );
    },
  },
  {
    id: 'galerij_raster',
    categorie: 'inhoud',
    titel: { uk: 'Галерея проєктів', nl: 'Projectengalerij' },
    beschrijving: {
      uk: 'Сітка з трьох візуальних карток або кейсів.',
      nl: 'Drie kolommen met visuele projectkaarten.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Галерея', 'Galerij'),
        t,
        { opvulling: [56, 32, 56, 32] },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 30, lettergewicht: 700 },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Вибрані роботи', 'Uitgelicht werk') },
          },
          {
            id: maakKnoopId('kol'),
            soort: 'kolommen',
            stijl: { indeling: 'raster', kolommen: 3, gat: 20 },
            inhoud: {},
            kinderen: [1, 2, 3].map((nr) => ({
              id: maakKnoopId('krt'),
              soort: 'kaart',
              stijl: {
                achtergrond: t.oppervlak,
                opvulling: [20, 20, 20, 20],
                straal: t.basisStraal,
                randBreedte: 1,
                randKleur: '#cbd5e1',
                randStijl: 'solid',
              },
              inhoud: {
                label: kies(taal, `Кейс №${nr}`, `Project ${nr}`),
                tekst: kies(
                  taal,
                  'Стислий опис завдання, підходу та досягнутого результату.',
                  'Korte beschrijving van opdracht, aanpak en behaald resultaat.',
                ),
              },
            })),
          },
        ],
      );
    },
  },
  {
    id: 'cta_strook',
    categorie: 'handel',
    titel: { uk: 'Заклик до дії (банер)', nl: 'Oproepstrook (CTA)' },
    beschrijving: {
      uk: 'Контрастний градієнтний банер з кнопкою переходу.',
      nl: 'Contrastrijke kleurverloopstrook met actieknop.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Банер дії', 'Oproepstrook'),
        t,
        {
          indeling: 'rij',
          verdeling: 'tussen',
          uitlijning: 'midden',
          achtergrond: { soort: 'verloop', hoek: 120, van: t.primair, naar: t.secundair },
          kleur: '#ffffff',
          opvulling: [36, 36, 36, 36],
          straal: t.basisStraal,
        },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 26, lettergewicht: 700, kleur: '#ffffff' },
            inhoud: {
              kopNiveau: 2,
              tekst: kies(taal, 'Готові запустити свій сайт уже сьогодні?', 'Klaar om vandaag uw webstek te publiceren?'),
            },
          },
          {
            id: maakKnoopId('btn'),
            soort: 'knop',
            stijl: {
              achtergrond: '#ffffff',
              kleur: t.primair,
              opvulling: [12, 24, 12, 24],
              straal: t.basisStraal,
              lettergewicht: 700,
            },
            actie: { soort: 'anker', doel: '#contact' },
            inhoud: { label: kies(taal, 'Почати безкоштовно', 'Direct aan de slag') },
          },
        ],
      );
    },
  },
  {
    id: 'navigatie_kop',
    categorie: 'navigatie',
    titel: { uk: 'Верхнє меню навігації', nl: 'Navigatiebalk bovenaan' },
    beschrijving: {
      uk: 'Логотип, посилання на сторінки та кнопка дії.',
      nl: 'Merknaam, paginalinks en actieknop.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return {
        id: maakKnoopId('nav'),
        soort: 'navigatie',
        naam: kies(taal, 'Верхня навігація', 'Hoofdnavigatie'),
        stijl: {
          indeling: 'rij',
          verdeling: 'tussen',
          uitlijning: 'midden',
          opvulling: [16, 28, 16, 28],
          achtergrond: t.achtergrond,
          kleur: t.tekst,
          randBreedte: 1,
          randKleur: '#e2e8f0',
          randStijl: 'solid',
        },
        inhoud: {
          label: kies(taal, 'Мій бренд', 'Mijn Merk'),
          knopTekst: kies(taal, 'Зв’язатися', 'Contact'),
          items: [
            { id: 'n1', titel: kies(taal, 'Головна', 'Start'), url: '#start' },
            { id: 'n2', titel: kies(taal, 'Послуги', 'Diensten'), url: '#diensten' },
            { id: 'n3', titel: kies(taal, 'Тарифи', 'Prijzen'), url: '#prijzen' },
          ],
        },
      };
    },
  },
  {
    id: 'voettekst_basis',
    categorie: 'navigatie',
    titel: { uk: 'Нижній колонтитул (футер)', nl: 'Voettekst met kolommen' },
    beschrijving: {
      uk: 'Контактна інформація, корисні посилання та копірайт.',
      nl: 'Contactgegevens, links en auteursrecht.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Нижній колонтитул', 'Voettekst'),
        t,
        {
          achtergrond: t.oppervlak,
          kleur: t.gedempt,
          opvulling: [36, 32, 36, 32],
          randBreedte: 1,
          randKleur: '#e2e8f0',
          randStijl: 'solid',
        },
        [
          {
            id: maakKnoopId('sch'),
            soort: 'scheider',
            stijl: { randKleur: '#cbd5e1', randBreedte: 1 },
            inhoud: {},
          },
          {
            id: maakKnoopId('txt'),
            soort: 'tekst',
            stijl: { tekstgrootte: 14, tekstUitlijning: 'midden', kleur: t.gedempt },
            inhoud: {
              tekst: kies(
                taal,
                '© 2026 Створено у відкритому конструкторі «Paginabouwer» (Мій простір). Усі права належать власнику.',
                '© 2026 Gebouwd met de open «Paginabouwer» (Mijn Ruimte). Alle rechten voorbehouden aan de eigenaar.',
              ),
            },
          },
        ],
      );
    },
  },
  {
    id: 'cms_herhaler_kaarten',
    categorie: 'cms',
    titel: { uk: 'Динамічний список CMS', nl: 'Dynamische CMS-herhaler' },
    beschrijving: {
      uk: 'Автоматично повторює картки для кожного запису з колекції CMS.',
      nl: 'Herhaalt automatisch een kaart voor elke gepubliceerde rij uit een CMS-collectie.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      return sectieDoos(
        kies(taal, 'Список із CMS', 'CMS-overzicht'),
        t,
        { opvulling: [48, 32, 48, 32] },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 28, lettergewicht: 700 },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Каталог послуг із бази CMS', 'Diensten uit het CMS') },
          },
          {
            id: maakKnoopId('her'),
            soort: 'herhaler',
            naam: kies(taal, 'Повторювач CMS', 'CMS-herhaler'),
            stijl: { indeling: 'raster', kolommen: 3, gat: 20 },
            cmsKoppeling: { collectieSlug: 'diensten', limiet: 9, sortering: 'volgorde' },
            inhoud: {
              tekst: kies(taal, 'Записи підтягуються автоматично з колекції «diensten».', 'Rijen worden automatisch geladen uit collectie «diensten».'),
            },
            kinderen: [
              {
                id: maakKnoopId('krt'),
                soort: 'kaart',
                stijl: {
                  achtergrond: t.oppervlak,
                  kleur: t.tekst,
                  opvulling: [20, 20, 20, 20],
                  straal: t.basisStraal,
                  randBreedte: 1,
                  randKleur: '#cbd5e1',
                  randStijl: 'solid',
                },
                inhoud: {
                  label: '{{titel}}',
                  tekst: '{{beschrijving}}',
                  prijs: '{{prijs}}',
                },
              },
            ],
          },
        ],
      );
    },
  },
  {
    id: 'portaal_snelblok',
    categorie: 'portaal',
    titel: { uk: 'Швидкі двері порталу «Мій простір»', nl: 'Portaal-snelkoppelingen Mijn Ruimte' },
    beschrijving: {
      uk: 'Блок швидкого переходу до Пошти, Сховища, Завдань та ШІ-помічника.',
      nl: 'Snelle toegangsblokken naar E-mail, Cloudopslag, Taken en AI-assistent.',
    },
    bouw(taal, rawThema) {
      const t = rawThema ?? standaardSiteThema();
      const diensten = [
        { id: 'svc:mail', uk: 'Пошта', nl: 'E-mail', d: kies(taal, 'Листування і папки', 'Berichten en postvakken') },
        { id: 'svc:cloud', uk: 'Хмарне сховище', nl: 'Cloudopslag', d: kies(taal, 'Файли та документи', 'Bestanden en mappen') },
        { id: 'svc:tasks', uk: 'Завдання', nl: 'Taken', d: kies(taal, 'Списки справ і терміни', 'Takenlijsten en planning') },
        { id: 'svc:ai', uk: 'ШІ для вас', nl: 'AI voor u', d: kies(taal, 'Асистенти й сценарії', 'Assistenten en werkstromen') },
      ];
      return sectieDoos(
        kies(taal, 'Портал служб', 'Portaalblok'),
        t,
        { opvulling: [40, 28, 40, 28], achtergrond: t.oppervlak, straal: t.basisStraal },
        [
          {
            id: maakKnoopId('kop'),
            soort: 'kop',
            stijl: { tekstgrootte: 26, lettergewicht: 700 },
            inhoud: { kopNiveau: 2, tekst: kies(taal, 'Швидкий запуск служб', 'Snelle diensten') },
          },
          {
            id: maakKnoopId('kol'),
            soort: 'kolommen',
            stijl: { indeling: 'raster', kolommen: 2, gat: 16 },
            inhoud: {},
            kinderen: diensten.map((d) => ({
              id: maakKnoopId('krt'),
              soort: 'kaart',
              stijl: {
                achtergrond: t.achtergrond,
                kleur: t.tekst,
                opvulling: [18, 20, 18, 20],
                straal: t.basisStraal,
                randBreedte: 1,
                randKleur: '#cbd5e1',
                randStijl: 'solid',
              },
              zweefStijl: { randKleur: t.primair, schaduw: 'licht' },
              actie: { soort: 'portaal_dienst', doel: d.id },
              inhoud: {
                label: kies(taal, d.uk, d.nl),
                tekst: d.d,
                portaalBlokId: d.id,
              },
            })),
          },
        ],
      );
    },
  },
];

function bouwBoomVanSecties(
  thema: SiteThema,
  sectieIds: string[],
  taal: BouwerTaal,
  extraWortels: BouwerKnoop[] = [],
): BladBoom {
  const kaart = new Map(PAGINABOUWER_SECTIES.map((s) => [s.id, s]));
  const wortels: BouwerKnoop[] = [];
  for (const id of sectieIds) {
    const s = kaart.get(id);
    if (s) wortels.push(s.bouw(taal, thema));
  }
  wortels.push(...extraWortels);
  return normaliseerBladBoom({
    v: 1,
    maximaleBreedte: 1200,
    achtergrond: thema.achtergrond,
    wortels,
  });
}

export function bouwSjabloonVoorTaal(sjabloonId: string, taal: BouwerTaal): BouwerSjabloon | null {
  const std = standaardSiteThema();
  if (sjabloonId === 'bedrijf_etalaazje') {
    const thema = normaliseerSiteThema({ ...std, primair: '#1d4ed8', secundair: '#0284c7' });
    return {
      id: 'bedrijf_etalaazje',
      naam: { uk: 'Візитівка бізнесу й послуг', nl: 'Bedrijfsetalage en diensten' },
      beschrijving: {
        uk: 'Багатосторінковий сайт компанії з каталогом послуг у CMS та формою заявок.',
        nl: 'Meerdere pagina’s met dienstencatalogus in het CMS en contactformulier.',
      },
      categorie: 'zakelijk',
      thema,
      bladen: [
        {
          padSlug: 'start',
          titel: kies(taal, 'Головна', 'Start'),
          isStartpagina: true,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'held_klassiek', 'diensten_3kol', 'over_ons', 'cta_strook', 'voettekst_basis'], taal),
        },
        {
          padSlug: 'diensten',
          titel: kies(taal, 'Послуги', 'Diensten'),
          isStartpagina: false,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'cms_herhaler_kaarten', 'prijzen_tabel', 'voettekst_basis'], taal),
        },
        {
          padSlug: 'contact',
          titel: kies(taal, 'Контакти', 'Contact'),
          isStartpagina: false,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'contact_formulier', 'faq_accordeon', 'voettekst_basis'], taal),
        },
      ],
      collecties: [
        {
          slug: 'diensten',
          naam: kies(taal, 'Послуги компанії', 'Diensten'),
          soort: 'collectie',
          velden: [
            { sleutel: 'titel', label: kies(taal, 'Назва', 'Titel'), soort: 'tekst' },
            { sleutel: 'beschrijving', label: kies(taal, 'Опис', 'Beschrijving'), soort: 'lang_tekst' },
            { sleutel: 'prijs', label: kies(taal, 'Вартість', 'Prijs'), soort: 'tekst' },
          ],
          rijen: [
            {
              titel: kies(taal, 'Аудит та стратегія', 'Audit en strategie'),
              beschrijving: kies(taal, 'Комплексна перевірка процесів і дорожня карта розвитку.', 'Volledige doorlichting en helder groeiplan.'),
              prijs: '€ 450',
            },
            {
              titel: kies(taal, 'Розробка під ключ', 'Maatwerkimplementatie'),
              beschrijving: kies(taal, 'Налаштування порталу, інтеграцій та автоматизацій.', 'Inrichting van portaal, koppelingen en automatisering.'),
              prijs: '€ 1.250',
            },
            {
              titel: kies(taal, 'Щомісячний супровід', 'Doorlopend beheer'),
              beschrijving: kies(taal, 'Оновлення, резервні копії та підтримка власника.', 'Updates, reservekopieën en ondersteuning.'),
              prijs: '€ 190 / міс',
            },
          ],
        },
        {
          slug: 'inzendingen',
          naam: kies(taal, 'Заявки з сайту', 'Inzendingen'),
          soort: 'inzendingen',
          velden: [
            { sleutel: 'naam', label: kies(taal, 'Ім’я', 'Naam'), soort: 'tekst' },
            { sleutel: 'email', label: kies(taal, 'Ел. пошта', 'E-mail'), soort: 'email' },
            { sleutel: 'bericht', label: kies(taal, 'Повідомлення', 'Bericht'), soort: 'lang_tekst' },
          ],
          rijen: [],
        },
      ],
    };
  }

  if (sjabloonId === 'product_lancering') {
    const thema = normaliseerSiteThema({ ...std, primair: '#7c3aed', secundair: '#2563eb' });
    return {
      id: 'product_lancering',
      naam: { uk: 'Запуск продукту / SaaS', nl: 'Productlancering / SaaS' },
      beschrijving: {
        uk: 'Ефектний лендинг для нового сервісу з тарифами, FAQ та списком очікування.',
        nl: 'Scherpe landingspagina voor een nieuw product met prijzen, FAQ en wachtlijstformulier.',
      },
      categorie: 'product',
      thema,
      bladen: [
        {
          padSlug: 'start',
          titel: kies(taal, 'Продукт', 'Product'),
          isStartpagina: true,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'held_gesplitst', 'diensten_3kol', 'prijzen_tabel', 'faq_accordeon', 'contact_formulier', 'voettekst_basis'], taal),
        },
      ],
      collecties: [
        {
          slug: 'inzendingen',
          naam: kies(taal, 'Список очікування', 'Wachtlijst'),
          soort: 'inzendingen',
          velden: [
            { sleutel: 'naam', label: kies(taal, 'Ім’я', 'Naam'), soort: 'tekst' },
            { sleutel: 'email', label: kies(taal, 'Ел. пошта', 'E-mail'), soort: 'email' },
            { sleutel: 'bericht', label: kies(taal, 'Коментар', 'Opmerking'), soort: 'lang_tekst' },
          ],
          rijen: [],
        },
      ],
    };
  }

  if (sjabloonId === 'portfolio_studio') {
    const thema = normaliseerSiteThema({
      ...std,
      primair: '#0f766e',
      secundair: '#0284c7',
      achtergrond: '#ffffff',
      oppervlak: '#f1f5f9',
    });
    return {
      id: 'portfolio_studio',
      naam: { uk: 'Творче портфоліо та кейси', nl: 'Creatief portfolio en projecten' },
      beschrijving: {
        uk: 'Чиста презентація робіт з динамічним повторювачем проєктів із CMS.',
        nl: 'Overzichtelijke presentatie van werk met dynamische CMS-projectenherhaler.',
      },
      categorie: 'portfolio',
      thema,
      bladen: [
        {
          padSlug: 'start',
          titel: kies(taal, 'Портфоліо', 'Portfolio'),
          isStartpagina: true,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'held_klassiek', 'galerij_raster', 'over_ons', 'voettekst_basis'], taal),
        },
        {
          padSlug: 'projecten',
          titel: kies(taal, 'Проєкти', 'Projecten'),
          isStartpagina: false,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'cms_herhaler_kaarten', 'contact_formulier', 'voettekst_basis'], taal),
        },
      ],
      collecties: [
        {
          slug: 'diensten',
          naam: kies(taal, 'Проєкти студії', 'Projecten'),
          soort: 'collectie',
          velden: [
            { sleutel: 'titel', label: kies(taal, 'Проєкт', 'Project'), soort: 'tekst' },
            { sleutel: 'beschrijving', label: kies(taal, 'Опис', 'Beschrijving'), soort: 'lang_tekst' },
            { sleutel: 'prijs', label: kies(taal, 'Рік / роль', 'Jaar / rol'), soort: 'tekst' },
          ],
          rijen: [
            {
              titel: kies(taal, 'Цифровий архів «Світло»', 'Digitaal archief Licht'),
              beschrijving: kies(taal, 'Архітектура пошуку й візуальний каталог для 12 000 документів.', 'Zoekarchitectuur en visuele catalogus voor 12.000 stukken.'),
              prijs: '2026 · UX',
            },
            {
              titel: kies(taal, 'Кабінет клієнта «Північ»', 'Klantportaal Noord'),
              beschrijving: kies(taal, 'Єдина точка входу до рахунків, заявок та документів.', 'Één toegangspunt voor facturen, aanvragen en stukken.'),
              prijs: '2026 · Systeem',
            },
          ],
        },
      ],
    };
  }

  if (sjabloonId === 'portaal_werkruimte') {
    const thema = normaliseerSiteThema({
      ...std,
      primair: '#2563eb',
      secundair: '#16a34a',
      achtergrond: '#f8fafc',
      oppervlak: '#ffffff',
    });
    const klokZandbak: BouwerKnoop = {
      id: maakKnoopId('znd'),
      soort: 'zandbak',
      naam: kies(taal, 'Живий годинник і таймер фокусу', 'Live klok en focustimer'),
      stijl: { minHoogte: 200, straal: thema.basisStraal },
      inhoud: {
        zandbak: {
          titel: kies(taal, 'Таймер фокусу', 'Focustimer'),
          hoogte: 200,
          html: `<div class="kaart"><div class="tijd" id="klok">--:--:--</div><p class="sub">${kies(taal, 'Готові до продуктивної роботи', 'Klaar voor geconcentreerd werk')}</p><button id="btn">${kies(taal, 'Старт 25 хв', 'Start 25 min')}</button></div>`,
          css: 'body{margin:0;font-family:system-ui,sans-serif;background:#ffffff;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:180px}.kaart{text-align:center;padding:16px}.tijd{font-size:32px;font-weight:800;letter-spacing:1px}.sub{color:#475569;margin:8px 0 14px}button{background:#2563eb;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer}',
          js: 'const el=document.getElementById("klok"),b=document.getElementById("btn");let sec=0,timer=null;function toon(){if(sec>0){const m=String(Math.floor(sec/60)).padStart(2,"0"),s=String(sec%60).padStart(2,"0");el.textContent=m+":"+s;}else{el.textContent=new Date().toLocaleTimeString();}}toon();setInterval(()=>{if(sec>0)sec--;toon();},1000);b.addEventListener("click",()=>{sec=sec>0?0:25*60;toon();});',
        },
      },
    };
    return {
      id: 'portaal_werkruimte',
      naam: { uk: 'Персональний портал «Мій простір»', nl: 'Mijn Ruimte portaalwerkruimte' },
      beschrijving: {
        uk: 'Стартовий портал зі швидким запуском служб та інтерактивним віджетом у пісочниці.',
        nl: 'Startportaal met snelle dienstenkoppelingen en interactieve zandbakmodule.',
      },
      categorie: 'portaal',
      thema,
      bladen: [
        {
          padSlug: 'start',
          titel: kies(taal, 'Мій портал', 'Mijn portaal'),
          isStartpagina: true,
          boom: bouwBoomVanSecties(thema, ['navigatie_kop', 'portaal_snelblok', 'voettekst_basis'], taal, [klokZandbak]),
        },
      ],
      collecties: [],
    };
  }

  return null;
}

export const PAGINABOUWER_SJABLONEN: readonly BouwerSjabloon[] = [
  bouwSjabloonVoorTaal('bedrijf_etalaazje', 'nl')!,
  bouwSjabloonVoorTaal('product_lancering', 'nl')!,
  bouwSjabloonVoorTaal('portfolio_studio', 'nl')!,
  bouwSjabloonVoorTaal('portaal_werkruimte', 'nl')!,
];

// ---------- 1-klik omzetter vanaf WerkbladV3 ----------

const WERKBLAD_TITELS: Record<string, TweetaligTekst> = {
  'svc:hub': { uk: 'Мій простір', nl: 'Mijn ruimte' },
  'svc:ai': { uk: 'ШІ для вас', nl: 'AI voor u' },
  'svc:mail': { uk: 'Пошта', nl: 'E-mail' },
  'svc:cloud': { uk: 'Хмарне сховище', nl: 'Cloudopslag' },
  'svc:github': { uk: 'GitHub', nl: 'GitHub' },
  'svc:crm': { uk: 'Клієнтські взаємини', nl: 'Klantrelatiebeheer' },
  'svc:huis': { uk: 'Розумний будинок', nl: 'Slim huis' },
  'svc:mcp': { uk: 'Міст ШІ → сайт', nl: 'Brug AI → site' },
  'svc:tasks': { uk: 'Завдання', nl: 'Taken' },
  'svc:calendar': { uk: 'Календар', nl: 'Agenda' },
  'svc:notes': { uk: 'Нотатки', nl: 'Notities' },
  'svc:identity': { uk: 'Налаштування', nl: 'Instellingen' },
  'svc:api': { uk: 'API та інтеграції', nl: 'API en integraties' },
  'svc:admin': { uk: 'Адміністрування', nl: 'Beheer' },
};

function labelVoorWerkbladItem(entry: DesktopEntry, taal: BouwerTaal): string {
  if (entry.titleOverride) {
    const schoon = schoonTekst(entry.titleOverride, 80);
    if (schoon) return schoon;
  }
  const bekend = WERKBLAD_TITELS[entry.itemId];
  if (bekend) return bekend[taal];
  const stuk = entry.itemId.includes(':') ? entry.itemId.slice(entry.itemId.indexOf(':') + 1) : entry.itemId;
  return stuk.replace(/[-_/]+/g, ' ').trim() || entry.itemId;
}

/**
 * Zet WerkbladV3-indelingen (`computer`/`tablet`/`telefoon`) 1-op-1 om in bewerkbare BouwerKnoop-elementen
 * met behoud van coördinaten (`x`, `y`, `breedte`, `hoogte`, `z`) over `perApparaat`.
 */
export function maakPortaalVanWerkbladV3(invoer: {
  naam: string;
  layouts: Partial<Record<ApparaatKlasse, CanvasLayout>>;
  taal: BouwerTaal;
}): { thema: SiteThema; boom: BladBoom } {
  const taal = invoer.taal;
  const thema = normaliseerSiteThema({
    ...standaardSiteThema(),
    achtergrond: '#f8fafc',
    oppervlak: '#ffffff',
  });

  const aanwezigPerApparaat: Partial<Record<BouwerApparaat, Map<string, DesktopEntry>>> = {};
  const volgordeIds: string[] = [];
  const gezien = new Set<string>();

  for (const app of PAGINABOUWER_APPARATEN) {
    const laag = invoer.layouts?.[app];
    if (!laag || !Array.isArray(laag.items)) continue;
    const map = new Map<string, DesktopEntry>();
    for (const item of laag.items) {
      if (!item || typeof item.instanceId !== 'string') continue;
      map.set(item.instanceId, item);
      if (!gezien.has(item.instanceId)) {
        gezien.add(item.instanceId);
        volgordeIds.push(item.instanceId);
      }
    }
    aanwezigPerApparaat[app] = map;
  }

  const wortels: BouwerKnoop[] = [];

  // Voeg een compacte koptekst toe boven de vrije portaalitems als startanker
  const titelKnoop: BouwerKnoop = {
    id: maakKnoopId('kop'),
    soort: 'kop',
    naam: kies(taal, 'Назва порталу', 'Portaaltitel'),
    stijl: {
      x: 24,
      y: 16,
      breedte: 640,
      hoogte: 48,
      z: 1,
      tekstgrootte: 26,
      lettergewicht: 700,
      kleur: thema.tekst,
    },
    inhoud: {
      kopNiveau: 1,
      tekst: schoonTekst(invoer.naam, 120) || kies(taal, 'Мій портал', 'Mijn portaal'),
    },
  };
  wortels.push(titelKnoop);

  for (const instanceId of volgordeIds) {
    const computerEntry = aanwezigPerApparaat.computer?.get(instanceId);
    const tabletEntry = aanwezigPerApparaat.tablet?.get(instanceId);
    const telefoonEntry = aanwezigPerApparaat.telefoon?.get(instanceId);
    const bron = computerEntry ?? tabletEntry ?? telefoonEntry;
    if (!bron) continue;

    const label = labelVoorWerkbladItem(bron, taal);
    const soort =
      bron.kind === 'folder'
        ? 'doos'
        : bron.kind === 'widget'
          ? 'kaart'
          : 'knop';

    const perApparaat: Partial<Record<BouwerApparaat, BouwerApparaatOverride>> = {};
    for (const app of PAGINABOUWER_APPARATEN) {
      const appMap = aanwezigPerApparaat[app];
      if (!appMap) continue;
      const e = appMap.get(instanceId);
      if (e) {
        perApparaat[app] = {
          verborgen: false,
          stijl: {
            x: e.x,
            y: e.y,
            breedte: e.w,
            hoogte: e.h,
            z: e.z,
          },
        };
      } else {
        perApparaat[app] = { verborgen: true };
      }
    }

    const knoop: BouwerKnoop = {
      id: maakKnoopId('pt'),
      soort,
      naam: label,
      vergrendeld: bron.locked === true ? true : undefined,
      stijl: {
        x: bron.x,
        y: bron.y,
        breedte: bron.w,
        hoogte: bron.h,
        z: bron.z,
        achtergrond: soort === 'knop' ? thema.primair : thema.oppervlak,
        kleur: soort === 'knop' ? '#ffffff' : thema.tekst,
        straal: thema.basisStraal,
        opvulling: [12, 14, 12, 14],
        randBreedte: soort === 'knop' ? 0 : 1,
        randKleur: '#cbd5e1',
        randStijl: 'solid',
        schaduw: 'licht',
      },
      zweefStijl: { schaal: 1.02, schaduw: 'middel' },
      actie: { soort: 'portaal_dienst', doel: bron.itemId },
      perApparaat,
      inhoud: {
        label,
        tekst: bron.kind === 'widget' ? kies(taal, 'Віджет порталу', 'Portaalwidget') : undefined,
        icoon: bron.iconOverride,
        portaalBlokId: bron.itemId,
      },
    };
    wortels.push(knoop);
  }

  const maxBreedte =
    invoer.layouts?.computer?.canvasWidth && invoer.layouts.computer.canvasWidth >= 320
      ? invoer.layouts.computer.canvasWidth
      : 1200;

  return {
    thema,
    boom: normaliseerBladBoom({
      v: 1,
      maximaleBreedte: maxBreedte,
      achtergrond: thema.achtergrond,
      wortels,
    }),
  };
}
