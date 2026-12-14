// SITEBOUWER-005 / 008 — бренд-набори (6 гармонійних палітр + шрифтів), готові двомовні секції (усі 15 категорій) та 12 галузевих шаблонів сайтів.
import type { SectieCategorieId } from './sitebouwer-maskers-en-catalogus';
import {
  SITEBOUWER_SCHEMA,
  maakId,
  normaliseerSlug,
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
  type SiteElementSoort,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';

export const BRAND_KITS: readonly SiteThemaTokens[] = [
  {
    merkId: 'harmony-warm',
    naam: 'Гармонія Світла · Harmonie Licht',
    primair: '#0f766e',
    secundair: '#115e59',
    achtergrond: '#ffffff',
    oppervlak: '#f4f7f6',
    tekst: '#0f172a',
    gedempt: '#475569',
    rand: '#cbd5e1',
    kopLettertype: 'Georgia, "Times New Roman", serif',
    tekstLettertype: '"Segoe UI", system-ui, -apple-system, sans-serif',
    straalPx: 14,
    schaduw: 'zacht',
  },
  {
    merkId: 'oceaan-ruimte',
    naam: 'Океан · Oceaan Ruimte',
    primair: '#1d4ed8',
    secundair: '#0369a1',
    achtergrond: '#f8fafc',
    oppervlak: '#ffffff',
    tekst: '#0f172a',
    gedempt: '#475569',
    rand: '#cbd5e1',
    kopLettertype: '"Segoe UI", system-ui, sans-serif',
    tekstLettertype: '"Segoe UI", system-ui, sans-serif',
    straalPx: 12,
    schaduw: 'zacht',
  },
  {
    merkId: 'grafiet-studio',
    naam: 'Графітова Студія · Grafiet Studio',
    primair: '#38bdf8',
    secundair: '#818cf8',
    achtergrond: '#0f172a',
    oppervlak: '#1e293b',
    tekst: '#f8fafc',
    gedempt: '#cbd5e1',
    rand: '#334155',
    kopLettertype: '"Segoe UI", system-ui, sans-serif',
    tekstLettertype: '"Segoe UI", system-ui, sans-serif',
    straalPx: 16,
    schaduw: 'sterk',
  },
  {
    merkId: 'smaragd-natuur',
    naam: 'Смарагдова Природа · Smaragd Natuur',
    primair: '#15803d',
    secundair: '#0f766e',
    achtergrond: '#fcfdf9',
    oppervlak: '#f0fdf4',
    tekst: '#14261a',
    gedempt: '#3f5244',
    rand: '#bbf7d0',
    kopLettertype: 'Georgia, serif',
    tekstLettertype: 'system-ui, sans-serif',
    straalPx: 18,
    schaduw: 'zacht',
  },
  {
    merkId: 'nacht-neon',
    naam: 'Нічний Неон · Nacht Neon',
    primair: '#c084fc',
    secundair: '#2dd4bf',
    achtergrond: '#11101b',
    oppervlak: '#1d1b2e',
    tekst: '#f5f3ff',
    gedempt: '#c4b5fd',
    rand: '#3b3363',
    kopLettertype: '"Segoe UI", system-ui, sans-serif',
    tekstLettertype: '"Segoe UI", system-ui, sans-serif',
    straalPx: 14,
    schaduw: 'sterk',
  },
  {
    merkId: 'helder-minimaal',
    naam: 'Чистий Мінімалізм · Helder Minimaal',
    primair: '#18181b',
    secundair: '#52525b',
    achtergrond: '#fafafa',
    oppervlak: '#ffffff',
    tekst: '#18181b',
    gedempt: '#52525b',
    rand: '#e4e4e7',
    kopLettertype: '"Segoe UI", system-ui, sans-serif',
    tekstLettertype: '"Segoe UI", system-ui, sans-serif',
    straalPx: 8,
    schaduw: 'geen',
  },
];

export const themaVoor = (merkId: string): SiteThemaTokens =>
  BRAND_KITS.find((b) => b.merkId === merkId) ?? BRAND_KITS[0];

const t = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

/** Визначає контрастний колір тексту для кнопки на основному акцентному фоні теми. */
function knopTekstVoor(primair: string): string {
  const s = primair.replace('#', '');
  if (s.length === 6) {
    const r = parseInt(s.slice(0, 2), 16);
    const g = parseInt(s.slice(2, 4), 16);
    const b = parseInt(s.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum > 0.62) return '#0f172a';
  }
  return '#ffffff';
}

export function maakNieuwElement(soort: SiteElementSoort, taal: BouwerTaal, thema: SiteThemaTokens): SiteElement {
  const btnFg = knopTekstVoor(thema.primair);
  switch (soort) {
    case 'kop':
      return {
        id: maakId('el'),
        soort: 'kop',
        niveau: 2,
        tekst: t(taal, 'Новий заголовок розділу', 'Nieuwe sectiekop'),
        stijl: { groottePx: 32, gewicht: 700, tekstKleur: thema.tekst, regelhoogte: 1.2 },
      };
    case 'tekst':
      return {
        id: maakId('el'),
        soort: 'tekst',
        tekst: t(
          taal,
          'Натисніть двічі, щоб змінити цей текст на місці, або скористайтеся ШІ-майстром для покращення формулювань.',
          'Dubbelklik om deze tekst ter plekke aan te passen, of gebruik de AI-assistent om hem te herschrijven.',
        ),
        stijl: { groottePx: 16, gewicht: 400, tekstKleur: thema.gedempt, regelhoogte: 1.6 },
      };
    case 'knop':
      return {
        id: maakId('el'),
        soort: 'knop',
        tekst: t(taal, 'Розпочати зараз', 'Nu starten'),
        actie: { soort: 'anker', doel: '#contact' },
        stijl: {
          achtergrond: thema.primair,
          tekstKleur: btnFg,
          straalPx: thema.straalPx,
          paddingPx: 14,
          minHoogte: 46,
          gewicht: 600,
          groottePx: 15,
          hoverAchtergrond: thema.secundair,
          hoverTekstKleur: btnFg,
        },
      };
    case 'kaart':
      return {
        id: maakId('el'),
        soort: 'kaart',
        tekst: t(taal, 'Ключова перевага', 'Belangrijkste voordeel'),
        subtekst: t(
          taal,
          'Короткий опис послуги або цінності для відвідувача з охайним оформленням і контрастом.',
          'Korte beschrijving van uw dienst of meerwaarde met heldere opmaak en hoog contrast.',
        ),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 22,
          schaduw: thema.schaduw,
        },
      };
    case 'afbeelding':
      return {
        id: maakId('el'),
        soort: 'afbeelding',
        alt: t(taal, 'Візуальний блок сайту', 'Visuele illustratie van de pagina'),
        src: '',
        stijl: {
          achtergrond: thema.oppervlak,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          hoogte: '220px',
        },
      };
    case 'vorm':
      return {
        id: maakId('el'),
        soort: 'vorm',
        vorm: 'pil',
        tekst: t(taal, 'Акцент', 'Accent'),
        stijl: {
          achtergrond: thema.primair,
          tekstKleur: btnFg,
          straalPx: 999,
          paddingPx: 10,
          groottePx: 13,
          gewicht: 600,
        },
      };
    case 'container':
      return {
        id: maakId('el'),
        soort: 'container',
        naam: t(taal, 'Контейнер', 'Container'),
        stijl: {
          indeling: 'rij',
          gapPx: 14,
          paddingPx: 18,
          achtergrond: thema.oppervlak,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
        },
        kinderen: [
          {
            id: maakId('el'),
            soort: 'kop',
            niveau: 3,
            tekst: t(taal, 'Вкладений заголовок', 'Geneste kop'),
            stijl: { groottePx: 20, gewicht: 600, tekstKleur: thema.tekst },
          },
          {
            id: maakId('el'),
            soort: 'tekst',
            tekst: t(taal, 'Група елементів усередині контейнера.', 'Groep elementen in een container.'),
            stijl: { groottePx: 15, tekstKleur: thema.gedempt },
          },
        ],
      };
    case 'menu':
      return {
        id: maakId('el'),
        soort: 'menu',
        tekst: t(taal, 'Навігація сайту', 'Sitenavigatie'),
        items: [
          { id: maakId('nav'), titel: t(taal, 'Головна', 'Start'), tekst: '/' },
          { id: maakId('nav'), titel: t(taal, 'Послуги', 'Diensten'), tekst: '#diensten' },
          { id: maakId('nav'), titel: t(taal, 'Тарифи', 'Tarieven'), tekst: '#tarieven' },
          { id: maakId('nav'), titel: t(taal, 'Контакти', 'Contact'), tekst: '#contact' },
        ],
        stijl: { tekstKleur: thema.tekst, groottePx: 15, gewicht: 500 },
      };
    case 'galerij':
      return {
        id: maakId('el'),
        soort: 'galerij',
        tekst: t(taal, 'Добірка робіт', 'Selectie van werk'),
        items: [
          { id: maakId('gal'), titel: t(taal, 'Проєкт А', 'Project A'), tekst: t(taal, 'Сучасний дизайн і швидкість', 'Modern ontwerp en snelheid') },
          { id: maakId('gal'), titel: t(taal, 'Проєкт Б', 'Project B'), tekst: t(taal, 'Адаптивна вітрина послуг', 'Responsieve dienstenetalage') },
          { id: maakId('gal'), titel: t(taal, 'Проєкт В', 'Project C'), tekst: t(taal, 'Чистий код без зайвих трекерів', 'Zuivere code zonder trackers') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          straalPx: thema.straalPx,
          paddingPx: 16,
        },
      };
    case 'formulier':
      return {
        id: maakId('el'),
        soort: 'formulier',
        tekst: t(taal, 'Залишити заявку', 'Aanvraag versturen'),
        subtekst: t(taal, 'Надіслати повідомлення', 'Bericht verzenden'),
        velden: [
          { id: 'naam', label: t(taal, 'Ваше ім’я', 'Uw naam'), type: 'text', verplicht: true },
          { id: 'email', label: t(taal, 'Електронна пошта', 'E-mailadres'), type: 'email', verplicht: true },
          { id: 'bericht', label: t(taal, 'Повідомлення', 'Bericht'), type: 'textarea', verplicht: false },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 24,
        },
      };
    case 'repeater':
      return {
        id: maakId('el'),
        soort: 'repeater',
        naam: t(taal, 'Динамічний список CMS', 'Dynamische CMS-lijst'),
        tekst: t(taal, 'Колекція елементів CMS', 'CMS-collectie'),
        cmsBinding: {
          id: maakId('rep'),
          collectieSleutel: 'producten',
          titel: t(taal, 'Актуальні позиції', 'Actueel aanbod'),
          indeling: 'kaarten',
          kolommen: 3,
          limiet: 6,
          alleenGepubliceerd: true,
          veldMapping: {
            titelVeld: 'titel',
            subtekstVeld: 'samenvatting',
            afbeeldingVeld: 'afbeelding',
            prijsVeld: 'prijs',
            datumVeld: 'datum',
            badgeVeld: 'categorie',
          },
          leegTekst: t(taal, 'Опублікуйте записи у вкладці CMS, щоб показати їх тут.', 'Publiceer items in het CMS-tabblad om ze hier te tonen.'),
        },
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          straalPx: thema.straalPx,
          paddingPx: 16,
        },
      };
    case 'widget-zandbak':
      return {
        id: maakId('el'),
        soort: 'widget-zandbak',
        naam: t(taal, 'Інтерактивний калькулятор вартості', 'Interactieve prijscalculator'),
        zandbak: {
          html: `<div class="calc">\n  <h3>${t(taal, 'Оцінка вартості проєкту', 'Kostenraming')}</h3>\n  <label>${t(taal, 'Кількість сторінок', 'Aantal pagina’s')}: <strong id="pVal">3</strong></label>\n  <input id="pages" type="range" min="1" max="15" value="3" />\n  <div class="res"><span>${t(taal, 'Орієнтовно', 'Richtprijs')}:</span> <strong id="totaal">€ 450</strong></div>\n</div>`,
          css: `.calc{font-family:system-ui,sans-serif;padding:18px;border-radius:14px;background:${thema.oppervlak};color:${thema.tekst};border:1px solid ${thema.rand};display:grid;gap:10px}.calc h3{margin:0;font-size:17px}.calc input{width:100%;accent-color:${thema.primair}}.res{display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid ${thema.rand};font-size:16px}`,
          js: `const r=document.getElementById('pages'),pv=document.getElementById('pVal'),tv=document.getElementById('totaal');r.addEventListener('input',()=>{pv.textContent=r.value;tv.textContent='€ '+(Number(r.value)*150);});`,
          hoogtePx: 190,
        },
        stijl: {
          achtergrond: thema.oppervlak,
          straalPx: thema.straalPx,
        },
      };
    case 'icoon':
      return {
        id: maakId('el'),
        soort: 'icoon',
        naam: t(taal, 'Векторний значок', 'Vectoricoon'),
        tekst: 'schild-embleem',
        subtekst: t(taal, 'Знак якості та довіри', 'Kwaliteits- en vertrouwensmerk'),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.primair,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: 999,
          paddingPx: 14,
          groottePx: 28,
        },
      };
    case 'verdeler':
      return {
        id: maakId('el'),
        soort: 'verdeler',
        naam: t(taal, 'Роздільник лінією', 'Lijnverdeler'),
        vorm: 'lijn',
        tekst: 'golf-lijn',
        stijl: {
          achtergrond: 'transparent',
          tekstKleur: thema.primair,
          randKleur: thema.rand,
          randDiktePx: 2,
          breedte: '100%',
          minHoogte: 28,
          paddingPx: 8,
        },
      };
    case 'diashow':
      return {
        id: maakId('el'),
        soort: 'diashow',
        naam: t(taal, 'Слайдшоу (SlideshowBox)', 'Diashow (SlideshowBox)'),
        tekst: t(taal, 'Презентація проєктів', 'Projectpresentatie'),
        items: [
          { id: maakId('dia'), titel: t(taal, 'Слайд 1 · Сучасний інтерфейс', 'Dia 1 · Modern ontwerp'), tekst: t(taal, 'Швидкий перегляд ключових переваг і вітрини.', 'Direct overzicht van voordelen en etalage.') },
          { id: maakId('dia'), titel: t(taal, 'Слайд 2 · Адаптивна сітка', 'Dia 2 · Responsief raster'), tekst: t(taal, 'Точне налаштування для комп’ютера, планшета й смартфона.', 'Afgestemd op computer, tablet en smartphone.') },
          { id: maakId('dia'), titel: t(taal, 'Слайд 3 · Повна автономність', 'Dia 3 · Volledig eigendom'), tekst: t(taal, 'Власний домен і експорт у чистий HTML/CSS.', 'Eigen domein en export naar schone HTML/CSS.') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 20,
          schaduw: thema.schaduw,
        },
      };
    case 'tabs':
      return {
        id: maakId('el'),
        soort: 'tabs',
        naam: t(taal, 'Вкладки (TabsBox)', 'Tabbladen (TabsBox)'),
        tekst: t(taal, 'Деталі рішення', 'Oplossingsdetails'),
        items: [
          { id: maakId('tab'), titel: t(taal, 'Можливості', 'Mogelijkheden'), tekst: t(taal, 'Візуальне складання сторінок, CMS-колекції та брендинг в одному місці.', 'Visueel bouwen, CMS-collecties en huisstijl op één plek.') },
          { id: maakId('tab'), titel: t(taal, 'Безпека', 'Beveiliging'), tekst: t(taal, 'Без сторонніх трекерів і з жорсткою політикою безпеки CSP.', 'Zonder externe trackers en met een strikt CSP-beleid.') },
          { id: maakId('tab'), titel: t(taal, 'Підтримка', 'Ondersteuning'), tekst: t(taal, 'Двомовний інтерфейс, підказки WCAG та історія ревізій.', 'Tweetalige interface, WCAG-audit en versiebeheer.') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
      };
    case 'accordeon':
      return {
        id: maakId('el'),
        soort: 'accordeon',
        naam: t(taal, 'Акордеон / FAQ', 'Accordeon / FAQ'),
        tekst: t(taal, 'Часті запитання', 'Veelgestelde vragen'),
        items: [
          { id: maakId('faq'), titel: t(taal, 'Як швидко можна запустити сайт?', 'Hoe snel kan ik een site lanceren?'), tekst: t(taal, 'Оберіть готовий шаблон або вставте потрібні розділи — публікація займає кілька хвилин.', 'Kies een sjabloon of voeg secties toe — publiceren duurt slechts enkele minuten.') },
          { id: maakId('faq'), titel: t(taal, 'Чи можна налаштувати вигляд під смартфон?', 'Kan ik de mobiele weergave apart aanpassen?'), tekst: t(taal, 'Так, кожен елемент має незалежні параметри для планшета й телефона.', 'Ja, elk element ondersteunt aparte instellingen voor tablet en telefoon.') },
          { id: maakId('faq'), titel: t(taal, 'Де зберігаються дані форм?', 'Waar worden formuliergegevens opgeslagen?'), tekst: t(taal, 'Заявки потрапляють безпосередньо у ваш захищений простір CRM.', 'Aanvragen komen direct in uw beveiligde CRM-omgeving terecht.') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
      };
    case 'video':
      return {
        id: maakId('el'),
        soort: 'video',
        naam: t(taal, 'Відеоплеєр', 'Videospeler'),
        tekst: t(taal, 'Презентаційне відео проєкту', 'Introductievideo van het project'),
        subtekst: t(taal, 'Огляд ключових можливостей у короткому ролику', 'Kort overzicht van de mogelijkheden'),
        src: '',
        alt: t(taal, 'Постер відеоплеєра', 'Posterafbeelding van video'),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 16,
          minHoogte: 220,
        },
      };
    case 'audio':
      return {
        id: maakId('el'),
        soort: 'audio',
        naam: t(taal, 'Аудіоплеєр', 'Audiospeler'),
        tekst: t(taal, 'Аудіогід або подкаст', 'Audiogids of podcast'),
        subtekst: t(taal, 'Епізод 1 · Знайомство зі студією (02:45)', 'Aflevering 1 · Kennismaking (02:45)'),
        src: '',
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 16,
        },
      };
    case 'lottie':
      return {
        id: maakId('el'),
        soort: 'lottie',
        naam: t(taal, 'Плеєр Lottie JSON', 'Lottie JSON-speler'),
        tekst: 'puls-golf',
        subtekst: t(taal, 'Плавна векторна анімація без важких бібліотек', 'Lichte vectoranimatie zonder zware bibliotheken'),
        src: '',
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.primair,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
          minHoogte: 180,
        },
      };
    case 'kaart-osm':
      return {
        id: maakId('el'),
        soort: 'kaart-osm',
        naam: t(taal, 'Карта OpenStreetMap', 'OpenStreetMap-kaart'),
        tekst: t(taal, 'Наше розташування на карті', 'Onze locatie op de kaart'),
        subtekst: '52.3676, 4.9041 · 13 · Amsterdam',
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 16,
          minHoogte: 240,
        },
      };
    case 'zoekbalk':
      return {
        id: maakId('el'),
        soort: 'zoekbalk',
        naam: t(taal, 'Миттєвий пошук', 'Direct zoeken'),
        tekst: t(taal, 'Пошук по сайту', 'Zoek op deze site'),
        subtekst: t(taal, 'Введіть ключове слово…', 'Typ een zoekwoord…'),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 14,
        },
      };
    case 'sociaal':
      return {
        id: maakId('el'),
        soort: 'sociaal',
        naam: t(taal, 'Соцмережі та поширення', 'Sociaal delen'),
        tekst: t(taal, 'Поділитися сторінкою', 'Deel deze pagina'),
        items: [
          { id: 'soc-mail', titel: t(taal, 'Пошта', 'E-mail'), tekst: 'mailto:?subject=Mijn%20Ruimte' },
          { id: 'soc-tg', titel: 'Telegram', tekst: 'https://t.me/share/url?url=https://tarasevych.com' },
          { id: 'soc-li', titel: 'LinkedIn', tekst: 'https://www.linkedin.com/sharing/share-offsite/' },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 14,
        },
      };
    case 'blog-lijst':
      return {
        id: maakId('el'),
        soort: 'blog-lijst',
        naam: t(taal, 'Стрічка блогу', 'Blogoverzicht'),
        tekst: t(taal, 'Останні статті та нотатки', 'Recente artikelen'),
        items: [
          { id: maakId('art'), titel: t(taal, 'Як побудувати швидку вітрину послуг', 'Een snelle dienstenvitrine opzetten'), tekst: t(taal, 'Практичні поради щодо структури, контрасту WCAG і зрозумілих закликів до дії.', 'Praktische tips voor opbouw, WCAG-contrast en heldere actieknoppen.') },
          { id: maakId('art'), titel: t(taal, 'Чому власний домен важливий для довіри', 'Waarom een eigen domein vertrouwen geeft'), tekst: t(taal, 'Незалежність від платформ і чистий експорт у статичний код.', 'Onafhankelijkheid van platforms en directe export naar schone code.') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
      };
    case 'aanbod':
      return {
        id: maakId('el'),
        soort: 'aanbod',
        naam: t(taal, 'Вітрина пропозицій (AANBOD)', 'Aanbodkaarten (AANBOD)'),
        tekst: t(taal, 'Наші пропозиції', 'Ons aanbod'),
        aanbodSlug: 'basis-advies',
        items: [
          { id: maakId('anb'), titel: t(taal, 'Консультація зі запуску', 'Opstartconsult'), tekst: t(taal, '60 хвилин розбору структури та плану публікації.', '60 minuten analyse van structuur en publicatieplan.'), prijs: '€ 95,00' },
          { id: maakId('anb'), titel: t(taal, 'Пакет оформлення бренду', 'Huisstijlpakket'), tekst: t(taal, 'Палітра, типографіка й адаптивні секції під ключ.', 'Palet, typografie en responsieve secties op maat.'), prijs: '€ 240,00' },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
      };
    case 'boeking':
      return {
        id: maakId('el'),
        soort: 'boeking',
        naam: t(taal, 'Бронювання зустрічі (AFSPRAAK)', 'Afspraak boeken (AFSPRAAK)'),
        tekst: t(taal, 'Записатися на консультацію', 'Afspraak inplannen'),
        subtekst: t(taal, '30 хв онлайн або в студії · Безкоштовна перша зустріч', '30 min online of op locatie · Vrijblijvende kennismaking'),
        aanbodSlug: 'kennismaking',
        items: [
          { id: 'slot-1', titel: '10:00 · ' + t(taal, 'Вівторок', 'Dinsdag'), tekst: t(taal, 'Онлайн-дзвінок', 'Videogesprek') },
          { id: 'slot-2', titel: '14:30 · ' + t(taal, 'Середа', 'Woensdag'), tekst: t(taal, 'Зустріч у студії', 'Op locatie') },
          { id: 'slot-3', titel: '16:00 · ' + t(taal, 'Четвер', 'Donderdag'), tekst: t(taal, 'Онлайн-дзвінок', 'Videogesprek') },
        ],
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          randDiktePx: 1,
          straalPx: thema.straalPx,
          paddingPx: 18,
        },
      };
    default:
      return {
        id: maakId('el'),
        soort,
        naam: soort,
        tekst: t(taal, 'Новий елемент', 'Nieuw element'),
        stijl: {
          achtergrond: thema.oppervlak,
          tekstKleur: thema.tekst,
          randKleur: thema.rand,
          straalPx: thema.straalPx,
          paddingPx: 14,
        },
      };
  }
}

export interface SectieSjabloonDef {
  id: string;
  categorie: SectieCategorieId;
  titel: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  maak: (taal: BouwerTaal, thema: SiteThemaTokens) => SiteSectie;
}

export const SECTIE_SJABLONEN: readonly SectieSjabloonDef[] = [
  {
    id: 'kop-nav',
    categorie: 'kopbalk',
    titel: { uk: 'Верхня шапка і меню (Master)', nl: 'Kopbalk en menu (Master)' },
    beschrijving: { uk: 'Наскрізна шапка з назвою бренду, меню та кнопкою дії.', nl: 'Master-kopbalk met merknaam, menu en actieknop.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Шапка сайту', 'Kopbalk'),
      categorie: 'kopbalk',
      semantiek: 'header',
      isMaster: true,
      indeling: 'rij',
      maxBreedtePx: 1180,
      minHoogtePx: 74,
      paddingY: 16,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      verdelerOnder: true,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: 'Mijn Merk', stijl: { groottePx: 20, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('menu', taal, thema),
        { ...maakNieuwElement('knop', taal, thema), tekst: t(taal, 'Зв’язатися', 'Contact'), stijl: { achtergrond: thema.primair, tekstKleur: knopTekstVoor(thema.primair), straalPx: thema.straalPx, paddingPx: 10, minHoogte: 44, groottePx: 14, gewicht: 600 } },
      ],
    }),
  },
  {
    id: 'held-modern',
    categorie: 'hero',
    titel: { uk: 'Головний екран (Hero)', nl: 'Hoofdbanner (Hero)' },
    beschrijving: { uk: 'Великий заголовок H1, підзаголовок і заклик до дії.', nl: 'Prominente H1-kop, subtekst en actieknop.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Головний банер', 'Hoofdbanner'),
      categorie: 'hero',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1120,
      minHoogtePx: 380,
      paddingY: 72,
      paddingX: 32,
      gapPx: 22,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        maakNieuwElement('vorm', taal, thema),
        {
          id: maakId('el'),
          soort: 'kop',
          niveau: 1,
          tekst: t(taal, 'Створіть сайт, який працює на вас щодня', 'Bouw een website die elke dag voor u werkt'),
          stijl: { groottePx: 46, gewicht: 800, regelhoogte: 1.12, tekstKleur: thema.tekst },
        },
        {
          id: maakId('el'),
          soort: 'tekst',
          tekst: t(
            taal,
            'Чистий дизайн, повний контроль кожного елемента мишкою й миттєві правки за допомогою власного ШІ без прив’язки до сторонніх хмар.',
            'Strak ontwerp, volledige visuele controle over elk element en directe hulp van uw eigen AI — zonder vendor lock-in.',
          ),
          stijl: { groottePx: 18, regelhoogte: 1.6, tekstKleur: thema.gedempt },
        },
        maakNieuwElement('knop', taal, thema),
      ],
    }),
  },
  {
    id: 'voordelen-drie',
    categorie: 'diensten',
    titel: { uk: 'Три переваги', nl: 'Drie voordelen' },
    beschrijving: { uk: 'Сітка з 3 охайних карток із високим контрастом.', nl: 'Raster met 3 strakke kaarten met hoog contrast.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Переваги', 'Voordelen'),
      categorie: 'diensten',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 3,
      maxBreedtePx: 1140,
      minHoogtePx: 260,
      paddingY: 54,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      perApparaat: { tablet: { kolommen: 2 }, telefoon: { kolommen: 1 } },
      kinderen: [
        {
          id: maakId('el'), soort: 'kaart',
          tekst: t(taal, 'Швидкий запуск', 'Snelle lancering'),
          subtekst: t(taal, 'Редагуйте текст, кнопки та відступи прямо на полотні в один клік.', 'Bewerk tekst, knoppen en marges rechtstreeks op het doek.'),
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw },
        },
        {
          id: maakId('el'), soort: 'kaart',
          tekst: t(taal, 'Адаптивність', 'Altijd mobielvriendelijk'),
          subtekst: t(taal, 'Окремі налаштування вигляду для комп’ютера, планшета й смартфона.', 'Eigen instellingen voor computer, tablet en telefoon.'),
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw },
        },
        {
          id: maakId('el'), soort: 'kaart',
          tekst: t(taal, 'Відкритий код', 'Open eigendom'),
          subtekst: t(taal, 'У будь-який момент завантажте готовий автономний ZIP без залежності.', 'Download op elk moment een zelfstandig ZIP-pakket zonder lock-in.'),
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw },
        },
      ],
    }),
  },
  {
    id: 'over-ons',
    categorie: 'over-ons',
    titel: { uk: 'Про компанію', nl: 'Over ons' },
    beschrijving: { uk: 'Текстовий розділ із коротким фактом і дією.', nl: 'Tekstsectie met profielschets en knop.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Про нас', 'Over ons'),
      categorie: 'over-ons',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 980,
      minHoogtePx: 240,
      paddingY: 48,
      paddingX: 28,
      gapPx: 16,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Про наш підхід', 'Over onze aanpak'), stijl: { groottePx: 30, gewicht: 700, tekstKleur: thema.tekst } },
        {
          id: maakId('el'), soort: 'tekst',
          tekst: t(taal, 'Ми поєднуємо прозору інженерію, повагу до приватності відвідувачів і сучасний мінімалістичний дизайн.', 'Wij combineren heldere techniek, respect voor privacy en een rustig modern ontwerp.'),
          stijl: { groottePx: 16, regelhoogte: 1.65, tekstKleur: thema.gedempt },
        },
      ],
    }),
  },
  {
    id: 'tarieven-drie',
    categorie: 'tarieven',
    titel: { uk: 'Тарифи і пакети', nl: 'Tarieven en pakketten' },
    beschrijving: { uk: 'Три тарифні картки з прозорими цінами.', nl: 'Drie tariefkaarten met heldere prijzen.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Тарифи', 'Tarieven'),
      categorie: 'tarieven',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 3,
      maxBreedtePx: 1140,
      minHoogtePx: 290,
      paddingY: 54,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      perApparaat: { tablet: { kolommen: 2 }, telefoon: { kolommen: 1 } },
      kinderen: [
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Старт · € 29/міс', 'Start · € 29/mnd'), subtekst: t(taal, 'До 5 сторінок, адаптивний макет і базова аналітика.', 'Tot 5 pagina’s, mobiele opmaak en basisstatistieken.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Профі · € 59/міс', 'Pro · € 59/mnd'), subtekst: t(taal, 'Необмежені сторінки, ШІ-майстер і власний домен.', 'Onbeperkte pagina’s, AI-assistent en eigen domein.'), stijl: { achtergrond: thema.primair, tekstKleur: knopTekstVoor(thema.primair), randKleur: thema.primair, randDiktePx: 2, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Студія · € 119/міс', 'Studio · € 119/mnd'), subtekst: t(taal, 'Кілька сайтів, резервні знімки й пріоритетна підтримка.', 'Meerdere sites, versiebeheer en directe ondersteuning.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22 } },
      ],
    }),
  },
  {
    id: 'ervaringen',
    categorie: 'ervaringen',
    titel: { uk: 'Відгуки клієнтів', nl: 'Ervaringen van klanten' },
    beschrijving: { uk: 'Дві картки відгуків із цитатами.', nl: 'Twee kaarten met klantervaringen.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Відгуки', 'Ervaringen'),
      categorie: 'ervaringen',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 2,
      maxBreedtePx: 1120,
      minHoogtePx: 220,
      paddingY: 48,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      perApparaat: { telefoon: { kolommen: 1 } },
      kinderen: [
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, '«Оновили вітрину за годину й одразу виклали на свій домен.»', '«Etalage binnen een uur vernieuwd en meteen op ons eigen domein gezet.»'), subtekst: t(taal, 'Олена К., студія кераміки', 'Olena K., keramiekstudio'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, '«Зручно, що кожну кнопку й колір можна підправити без програміста.»', '«Handig dat elke knop en kleur zonder programmeur aanpasbaar is.»'), subtekst: t(taal, 'Марко В., архітектурне бюро', 'Marco V., architectenbureau'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22 } },
      ],
    }),
  },
  {
    id: 'veelgestelde-vragen',
    categorie: 'faq',
    titel: { uk: 'Часті запитання (FAQ)', nl: 'Veelgestelde vragen (FAQ)' },
    beschrijving: { uk: 'Відповіді на типові питання відвідувачів.', nl: 'Antwoorden op veelgestelde vragen.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Часті запитання', 'Veelgestelde vragen'),
      categorie: 'faq',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 980,
      minHoogtePx: 260,
      paddingY: 48,
      paddingX: 28,
      gapPx: 14,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Часті запитання', 'Veelgestelde vragen'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Чи можна перенести сайт на інший сервер?', 'Kan ik mijn site naar een andere server verhuizen?'), subtekst: t(taal, 'Так — натисніть «Експорт ZIP» у верхній панелі, щоб отримати чистий HTML/CSS.', 'Ja — gebruik «Export ZIP» bovenin om schone HTML/CSS te downloaden.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 18 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Чи працює ШІ локально без передавання даних назовні?', 'Werkt AI lokaal zonder externe cloud?'), subtekst: t(taal, 'Так, достатньо обрати локальний рушій Ollama або власний API-ключ.', 'Ja, kies eenvoudig de lokale Ollama-motor of uw eigen API-sleutel.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 18 } },
      ],
    }),
  },
  {
    id: 'galerij-raster',
    categorie: 'portfolio',
    titel: { uk: 'Галерея проєктів', nl: 'Projectgalerij' },
    beschrijving: { uk: 'Демонстраційна галерея робіт або товарів.', nl: 'Overzichtsgalerij van werk of producten.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Галерея', 'Galerij'),
      categorie: 'portfolio',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 240,
      paddingY: 48,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Вибрані роботи', 'Uitgelicht werk'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('galerij', taal, thema),
      ],
    }),
  },
  {
    id: 'contact-formulier',
    categorie: 'contact',
    titel: { uk: 'Контактна форма', nl: 'Contactformulier' },
    beschrijving: { uk: 'Розділ із полями звернення.', nl: 'Sectie met contactformulier.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Контакти', 'Contact'),
      categorie: 'contact',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 760,
      minHoogtePx: 280,
      paddingY: 52,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Зв’яжіться з нами', 'Neem contact op'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('formulier', taal, thema),
      ],
    }),
  },
  {
    id: 'voet-master',
    categorie: 'voetbalk',
    titel: { uk: 'Нижній колонтитул (Master)', nl: 'Voettekst (Master)' },
    beschrijving: { uk: 'Акуратний футер з авторським правом і посиланнями.', nl: 'Strakke master-voettekst met copyright.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Футер', 'Voettekst'),
      categorie: 'voetbalk',
      semantiek: 'footer',
      isMaster: true,
      indeling: 'rij',
      maxBreedtePx: 1180,
      minHoogtePx: 88,
      paddingY: 26,
      paddingX: 28,
      gapPx: 16,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.gedempt,
      kinderen: [
        { id: maakId('el'), soort: 'tekst', tekst: `© ${new Date().getFullYear()} Mijn Ruimte SiteBouwer`, stijl: { groottePx: 14, tekstKleur: thema.gedempt } },
        maakNieuwElement('menu', taal, thema),
      ],
    }),
  },
  {
    id: 'team-rooster',
    categorie: 'team',
    titel: { uk: 'Команда експертів', nl: 'Ons team' },
    beschrijving: { uk: 'Сітка карток фахівців із ролями та коротким профілем.', nl: 'Raster met teamleden, rollen en korte profielen.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Команда', 'Ons team'),
      categorie: 'team',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 3,
      maxBreedtePx: 1140,
      minHoogtePx: 250,
      paddingY: 52,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      perApparaat: { tablet: { kolommen: 2 }, telefoon: { kolommen: 1 } },
      kinderen: [
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Олена Коваль · Дизайн-директорка', 'Olena Koval · Ontwerpleider'), subtekst: t(taal, '10 років досвіду у бренд-системах та інтерфейсах.', '10 jaar ervaring in huisstijlen en toegankelijke interfaces.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Марко Вермеєр · Архітектор рішень', 'Marco Vermeer · Technisch architect'), subtekst: t(taal, 'Швидка статична збірка, безпека та власні домени.', 'Snelle statische builds, beveiliging en eigen domeinen.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, 'Софія Мельник · SEO та контент', 'Sofie Melnyk · SEO en strategie'), subtekst: t(taal, 'Структуровані дані JSON-LD, переклади й аналітика.', 'Gestructureerde JSON-LD-data, meertaligheid en groei.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
      ],
    }),
  },
  {
    id: 'statistieken',
    categorie: 'over-ons',
    titel: { uk: 'Ключові цифри', nl: 'Cijfers & impact' },
    beschrijving: { uk: 'Три виразні показники довіри й результатів.', nl: 'Drie heldere kerncijfers die vertrouwen wekken.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Показники', 'Kerncijfers'),
      categorie: 'over-ons',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 3,
      maxBreedtePx: 1120,
      minHoogtePx: 190,
      paddingY: 44,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      perApparaat: { telefoon: { kolommen: 1 } },
      kinderen: [
        { id: maakId('el'), soort: 'kaart', tekst: '99/100', subtekst: t(taal, 'Оцінка швидкодії Lighthouse і чистоти коду', 'Lighthouse-score voor snelheid en schone code'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, '0 трекерів', '0 trackers'), subtekst: t(taal, 'Жодних сторонніх реп’яшків і прихованої телеметрії', 'Geen externe trackers of verborgen cookies'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
        { id: maakId('el'), soort: 'kaart', tekst: '< 5 хв', subtekst: t(taal, 'Від ідеї до власного домену й автономного ZIP', 'Van idee naar eigen domein en zelfstandige ZIP'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
      ],
    }),
  },
  {
    id: 'stappenplan',
    categorie: 'diensten',
    titel: { uk: 'Як це працює (3 кроки)', nl: 'Hoe het werkt (3 stappen)' },
    beschrijving: { uk: 'Покроковий процес взаємодії з клієнтом.', nl: 'Duidelijk stappenplan van aanvraag tot resultaat.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Процес роботи', 'Stappenplan'),
      categorie: 'diensten',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 3,
      maxBreedtePx: 1140,
      minHoogtePx: 240,
      paddingY: 50,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      perApparaat: { tablet: { kolommen: 2 }, telefoon: { kolommen: 1 } },
      kinderen: [
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, '1. Оберіть формат', '1. Kies uw pakket'), subtekst: t(taal, 'Погодьте вимоги, терміни й обсяг завдань у короткому брифі.', 'Bepaal wensen, planning en omvang in een korte intake.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, '2. Побудова й перевірка', '2. Ontwerp & controle'), subtekst: t(taal, 'Контроль доступності WCAG, SEO-структури та адаптивності.', 'Controle op WCAG-toegankelijkheid, SEO en mobiele weergave.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
        { id: maakId('el'), soort: 'kaart', tekst: t(taal, '3. Запуск і супровід', '3. Lancering & beheer'), subtekst: t(taal, 'Публікація на власному домені й легке оновлення в один клік.', 'Livegang op eigen domein met eenvoudig onderhoud.'), stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 } },
      ],
    }),
  },
  {
    id: 'cta-banner',
    categorie: 'contact',
    titel: { uk: 'Заклик до дії (CTA-банер)', nl: 'Actiebanner (CTA)' },
    beschrijving: { uk: 'Акцентний блок із заголовком і кнопкою переходу.', nl: 'Opvallend blok met koptekst en directe actieknop.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Заклик до дії', 'Actiebanner'),
      categorie: 'contact',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1040,
      minHoogtePx: 210,
      paddingY: 52,
      paddingX: 32,
      gapPx: 16,
      achtergrond: thema.primair,
      tekstKleur: knopTekstVoor(thema.primair),
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Готові запустити власний проєкт сьогодні?', 'Klaar om vandaag nog te starten?'), stijl: { groottePx: 32, gewicht: 700, tekstKleur: knopTekstVoor(thema.primair) } },
        { id: maakId('el'), soort: 'tekst', tekst: t(taal, 'Залиште заявку або перейдіть до налаштування тарифу без жодних зобов’язань.', 'Stuur een vrijblijvend bericht of bekijk de beschikbare mogelijkheden.'), stijl: { groottePx: 16, tekstKleur: knopTekstVoor(thema.primair), doorzichtigheid: 0.92 } },
        { ...maakNieuwElement('knop', taal, thema), tekst: t(taal, 'Залишити заявку', 'Direct aanvragen'), stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, straalPx: thema.straalPx, paddingPx: 14, minHoogte: 46, gewicht: 600 } },
      ],
    }),
  },
  {
    id: 'cms-showcase',
    categorie: 'aanbod',
    titel: { uk: 'Динамічна вітрина CMS', nl: 'Dynamische CMS-showcase' },
    beschrijving: { uk: 'Прив’язаний репітер колекції CMS (товари, події, статті).', nl: 'Gekoppelde CMS-repeater voor producten, blogs of evenementen.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Каталог CMS', 'CMS-catalogus'),
      categorie: 'aanbod',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 260,
      paddingY: 48,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Актуальні матеріали та позиції', 'Actueel aanbod & artikelen'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('repeater', taal, thema),
      ],
    }),
  },
  {
    id: 'afspraken-blok',
    categorie: 'diensten',
    titel: { uk: 'Бронювання і запис', nl: 'Afspraken & boeking' },
    beschrijving: { uk: 'Секція консультацій із форматом зустрічей і записом.', nl: 'Consultatiesectie met afsprakenvormen en aanmeldformulier.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Запис на консультацію', 'Afspraak maken'),
      categorie: 'diensten',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 880,
      minHoogtePx: 280,
      paddingY: 50,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Оберіть зручний час зустрічі', 'Plan uw kennismakingsgesprek'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        { id: maakId('el'), soort: 'tekst', tekst: t(taal, 'Онлайн або в студії · 30 або 60 хвилин із підготовленим планом дій.', 'Online of op locatie · 30 of 60 minuten met een concreet actieplan.'), stijl: { groottePx: 16, tekstKleur: thema.gedempt } },
        maakNieuwElement('formulier', taal, thema),
      ],
    }),
  },
  {
    id: 'sticky-kaarten',
    categorie: 'sticky-kaarten',
    titel: { uk: 'Закріплені картки (Sticky Scroll Cards)', nl: 'Vastgezette kaarten (Sticky Scroll Cards)' },
    beschrijving: { uk: 'Картки, що плавно накладаються й закріплюються під час прокручування.', nl: 'Gelaagde kaarten die tijdens het scrollen bovenaan vast blijven staan.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Закріплені картки', 'Vastgezette kaarten'),
      categorie: 'sticky-kaarten',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 2,
      maxBreedtePx: 1140,
      minHoogtePx: 380,
      paddingY: 60,
      paddingX: 28,
      gapPx: 24,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      perApparaat: { tablet: { kolommen: 1 }, telefoon: { kolommen: 1 } },
      kinderen: [
        {
          id: maakId('el'),
          soort: 'kop',
          niveau: 2,
          tekst: t(taal, 'Чому обирають наш підхід крок за кроком', 'Waarom onze stapsgewijze aanpak werkt'),
          stijl: { groottePx: 30, gewicht: 700, tekstKleur: thema.tekst, vastgezet: 'boven' },
          animatie: { soort: 'fade-up', duurMs: 550, vertragingMs: 0, scrollEffect: { soort: 'sticky-kaart', intensiteitPct: 60, eenmalig: true } },
        },
        {
          id: maakId('el'),
          soort: 'container',
          naam: t(taal, 'Стек закріплених карток', 'Stapel vastgezette kaarten'),
          stijl: { indeling: 'kolom', gapPx: 18, paddingPx: 0, achtergrond: 'transparent' },
          kinderen: [
            {
              id: maakId('el'),
              soort: 'kaart',
              tekst: t(taal, '01 · Чітка структура', '01 · Heldere structuur'),
              subtekst: t(taal, 'Фіксуємо головну думку зліва, поки відвідувач переглядає деталі праворуч.', 'Houd de kernboodschap vast terwijl de bezoeker door de details scrolt.'),
              stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw, vastgezet: 'boven' },
            },
            {
              id: maakId('el'),
              soort: 'kaart',
              tekst: t(taal, '02 · Контраст і доступність', '02 · Contrast en toegankelijkheid'),
              subtekst: t(taal, 'Перевірка WCAG AA/AAA, плавні переходи та підтримка prefers-reduced-motion.', 'WCAG AA/AAA-controle, vloeiende overgangen en ondersteuning voor prefers-reduced-motion.'),
              stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw, vastgezet: 'boven' },
            },
            {
              id: maakId('el'),
              soort: 'kaart',
              tekst: t(taal, '03 · Миттєвий результат', '03 · Direct resultaat'),
              subtekst: t(taal, 'Власний домен і швидке оновлення кожної сторінки без програмістів.', 'Eigen domein en razendsnelle updates van elke pagina zonder maatwerkcode.'),
              stijl: { achtergrond: thema.primair, tekstKleur: knopTekstVoor(thema.primair), randKleur: thema.primair, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 22, schaduw: thema.schaduw, vastgezet: 'boven' },
            },
          ],
        },
      ],
    }),
  },
  {
    id: 'aanbod-etalage',
    categorie: 'aanbod',
    titel: { uk: 'Вітрина пропозицій (AANBOD)', nl: 'Aanbodetalage (AANBOD)' },
    beschrijving: { uk: 'Картки товарів і послуг із ціною та заявкою в CRM.', nl: 'Product- en dienstenkaarten met prijs en CRM-aanvraag.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Вітрина пропозицій', 'Aanbodetalage'),
      categorie: 'aanbod',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 280,
      paddingY: 50,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Пропозиції та пакети', 'Producten en diensten'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('aanbod', taal, thema),
      ],
    }),
  },
  {
    id: 'evenementen-agenda',
    categorie: 'evenementen',
    titel: { uk: 'Афіша подій та запис', nl: 'Evenementen & programma' },
    beschrijving: { uk: 'Розклад найближчих подій і швидке бронювання місця.', nl: 'Overzicht van aankomende evenementen en directe reservering.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Події та розклад', 'Evenementen'),
      categorie: 'evenementen',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1120,
      minHoogtePx: 280,
      paddingY: 50,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Найближчі події та зустрічі', 'Aankomende evenementen'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('boeking', taal, thema),
      ],
    }),
  },
  {
    id: 'blog-overzicht',
    categorie: 'blog',
    titel: { uk: 'Стрічка блогу', nl: 'Blogoverzicht' },
    beschrijving: { uk: 'Редакційний розділ із останніми статтями й нотатками.', nl: 'Redactionele sectie met recente artikelen en notities.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Блог', 'Blog'),
      categorie: 'blog',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 260,
      paddingY: 48,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Журнал і корисні статті', 'Artikelen en inzichten'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('blog-lijst', taal, thema),
      ],
    }),
  },
  {
    id: 'faq-accordeon',
    categorie: 'faq',
    titel: { uk: 'Акордеон запитань (FAQ)', nl: 'Interactieve FAQ-accordeon' },
    beschrijving: { uk: 'Компактний інтерактивний акордеон запитань і відповідей.', nl: 'Compacte interactieve accordeon voor vragen en antwoorden.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Питання та відповіді', 'FAQ-accordeon'),
      categorie: 'faq',
      semantiek: 'section',
      indeling: 'kolom',
      maxBreedtePx: 920,
      minHoogtePx: 260,
      paddingY: 48,
      paddingX: 28,
      gapPx: 16,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        { id: maakId('el'), soort: 'kop', niveau: 2, tekst: t(taal, 'Відповіді на часті запитання', 'Veelgestelde vragen'), stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst } },
        maakNieuwElement('accordeon', taal, thema),
      ],
    }),
  },
  {
    id: 'contact-kaart-osm',
    categorie: 'contact',
    titel: { uk: 'Контакти і карта OpenStreetMap', nl: 'Contact & OpenStreetMap' },
    beschrijving: { uk: 'Безкоштовна карта розташування поруч із контактною формою.', nl: 'Gratis locatiekaart naast een contactformulier.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: t(taal, 'Локація та зв’язок', 'Locatie & contact'),
      categorie: 'contact',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 2,
      maxBreedtePx: 1140,
      minHoogtePx: 300,
      paddingY: 50,
      paddingX: 28,
      gapPx: 24,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      perApparaat: { tablet: { kolommen: 1 }, telefoon: { kolommen: 1 } },
      kinderen: [
        maakNieuwElement('kaart-osm', taal, thema),
        maakNieuwElement('formulier', taal, thema),
      ],
    }),
  },
];

export const maakSectieVanSjabloon = (sjabloonId: string, taal: BouwerTaal, thema: SiteThemaTokens): SiteSectie => {
  const def = SECTIE_SJABLONEN.find((s) => s.id === sjabloonId) ?? SECTIE_SJABLONEN[1];
  return def.maak(taal, thema);
};

export type SiteSjabloonId =
  | 'leeg'
  | 'zakelijk'
  | 'portfolio'
  | 'product'
  | 'winkel'
  | 'afspraken'
  | 'restaurant'
  | 'blog'
  | 'evenementen'
  | 'tarieven'
  | 'donaties'
  | 'agentschap';

export interface SiteSjabloonDef {
  id: SiteSjabloonId;
  categorie: { uk: string; nl: string };
  titel: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  standaardMerkId: string;
}

export const SITE_SJABLONEN: readonly SiteSjabloonDef[] = [
  {
    id: 'zakelijk',
    categorie: { uk: 'Бізнес', nl: 'Zakelijk' },
    titel: { uk: 'Бізнес-вітрина', nl: 'Zakelijke site' },
    beschrijving: { uk: 'Готовий лендинг із головним екраном, перевагами, тарифами, відгуками та контактами.', nl: 'Complete startsite met hero, voordelen, tarieven, ervaringen en contact.' },
    standaardMerkId: 'harmony-warm',
  },
  {
    id: 'portfolio',
    categorie: { uk: 'Творчість', nl: 'Portfolio' },
    titel: { uk: 'Портфоліо студії', nl: 'Studio portfolio' },
    beschrijving: { uk: 'Темний студійний макет для демонстрації робіт, підходу та запитів клієнтів.', nl: 'Donker studio-ontwerp voor projecten, aanpak en aanvragen.' },
    standaardMerkId: 'grafiet-studio',
  },
  {
    id: 'product',
    categorie: { uk: 'Продукт', nl: 'Product' },
    titel: { uk: 'Запуск продукту', nl: 'Productlancering' },
    beschrijving: { uk: 'Сторінка продукту з тарифами, FAQ та інтерактивним калькулятором у пісочниці.', nl: 'Productpagina met tarieven, FAQ en interactieve calculator.' },
    standaardMerkId: 'oceaan-ruimte',
  },
  {
    id: 'winkel',
    categorie: { uk: 'Комерція', nl: 'Winkel' },
    titel: { uk: 'Інтернет-крамниця', nl: 'Webwinkel' },
    beschrijving: { uk: 'Вітрина товарів із динамічним CMS-репітером, перевагами доставки та формою замовлення.', nl: 'Productetalage met CMS-repeater, voordelen en bestelaanvraag.' },
    standaardMerkId: 'harmony-warm',
  },
  {
    id: 'afspraken',
    categorie: { uk: 'Послуги', nl: 'Afspraken' },
    titel: { uk: 'Запис і консультації', nl: 'Afspraken & boekingen' },
    beschrijving: { uk: 'Сайт спеціаліста чи клініки з кроками роботи, командою, відгуками та формою запису.', nl: 'Praktijk- of adviessite met stappenplan, team, ervaringen en afsprakenformulier.' },
    standaardMerkId: 'smaragd-natuur',
  },
  {
    id: 'restaurant',
    categorie: { uk: 'Гастрономія', nl: 'Horeca' },
    titel: { uk: 'Ресторан і меню', nl: 'Restaurant & menu' },
    beschrijving: { uk: 'Тепла вітрина закладу з добіркою страв, історією кухні, відгуками та резервуванням столика.', nl: 'Sfeervolle horecasite met menugalerij, verhaal, beoordelingen en reservering.' },
    standaardMerkId: 'harmony-warm',
  },
  {
    id: 'blog',
    categorie: { uk: 'Публікації', nl: 'Blog' },
    titel: { uk: 'Авторський блог і медіа', nl: 'Blog & publicaties' },
    beschrijving: { uk: 'Редакційний макет із CMS-стрічкою статей, профілем автора та підпискою.', nl: 'Redactioneel ontwerp met CMS-artikelenoverzicht, auteursprofiel en contact.' },
    standaardMerkId: 'helder-minimaal',
  },
  {
    id: 'evenementen',
    categorie: { uk: 'Події', nl: 'Evenementen' },
    titel: { uk: 'Конференції та події', nl: 'Evenementen & conferenties' },
    beschrijving: { uk: 'Афіша подій із програмою, спікерами, цифрами та реєстрацією учасників.', nl: 'Evenementensite met programma, sprekers, kerncijfers en aanmelding.' },
    standaardMerkId: 'nacht-neon',
  },
  {
    id: 'tarieven',
    categorie: { uk: 'Сервіси', nl: 'Diensten' },
    titel: { uk: 'Платформа й тарифи (SaaS)', nl: 'Diensten & tarieven' },
    beschrijving: { uk: 'Сторінка сервісу з порівнянням пакетів, цифрами довіри, FAQ та CTA-банером.', nl: 'Dienstensite met pakketvergelijking, kerncijfers, veelgestelde vragen en CTA.' },
    standaardMerkId: 'oceaan-ruimte',
  },
  {
    id: 'donaties',
    categorie: { uk: 'Спільнота', nl: 'Goede doelen' },
    titel: { uk: 'Ініціатива та збір підтримки', nl: 'Stichting & donaties' },
    beschrijving: { uk: 'Прозора сторінка фонду з місією, результатами в цифрах, форматами участі й формою.', nl: 'Transparante stichtingssite met missie, impactcijfers, bijdragen en contact.' },
    standaardMerkId: 'smaragd-natuur',
  },
  {
    id: 'agentschap',
    categorie: { uk: 'Студія', nl: 'Bureau' },
    titel: { uk: 'Агентство повного циклу', nl: 'Creatief bureau' },
    beschrijving: { uk: 'Корпоративний макет із кейсами, командою, процесом у 3 кроки та брифом проєкту.', nl: 'Bureausite met projecten, team, stappenplan en aanvraagformulier.' },
    standaardMerkId: 'grafiet-studio',
  },
  {
    id: 'leeg',
    categorie: { uk: 'Старт', nl: 'Basis' },
    titel: { uk: 'Чистий аркуш', nl: 'Leeg canvas' },
    beschrijving: { uk: 'Мінімальна стартова сторінка: шапка, заголовок і кнопка для побудови з нуля.', nl: 'Minimale beginpagina om vanaf nul op te bouwen.' },
    standaardMerkId: 'helder-minimaal',
  },
];

export function bouwStartSiteDocument(invoer: {
  id?: string;
  titel: string;
  slug?: string;
  sjabloonId?: SiteSjabloonId;
  merkId?: string;
  taal?: BouwerTaal;
}): SiteDocument {
  const taal = invoer.taal ?? 'uk';
  const sjabloon = SITE_SJABLONEN.find((s) => s.id === invoer.sjabloonId) ?? SITE_SJABLONEN[0];
  const thema = themaVoor(invoer.merkId ?? sjabloon.standaardMerkId);
  const id = invoer.id ?? maakId('site');
  const titel = invoer.titel.trim() || t(taal, 'Мій новий сайт', 'Mijn nieuwe site');
  const slug = normaliseerSlug(invoer.slug || titel);

  let secties: SiteSectie[];
  switch (sjabloon.id) {
    case 'leeg':
      secties = [maakSectieVanSjabloon('kop-nav', taal, thema), maakSectieVanSjabloon('held-modern', taal, thema), maakSectieVanSjabloon('voet-master', taal, thema)];
      break;
    case 'portfolio':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('galerij-raster', taal, thema),
        maakSectieVanSjabloon('over-ons', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'product':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('voordelen-drie', taal, thema),
        maakSectieVanSjabloon('tarieven-drie', taal, thema),
        maakSectieVanSjabloon('veelgestelde-vragen', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'winkel':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('cms-showcase', taal, thema),
        maakSectieVanSjabloon('voordelen-drie', taal, thema),
        maakSectieVanSjabloon('veelgestelde-vragen', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'afspraken':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('stappenplan', taal, thema),
        maakSectieVanSjabloon('team-rooster', taal, thema),
        maakSectieVanSjabloon('afspraken-blok', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'restaurant':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('galerij-raster', taal, thema),
        maakSectieVanSjabloon('over-ons', taal, thema),
        maakSectieVanSjabloon('ervaringen', taal, thema),
        maakSectieVanSjabloon('afspraken-blok', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'blog':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('cms-showcase', taal, thema),
        maakSectieVanSjabloon('over-ons', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'evenementen':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('statistieken', taal, thema),
        maakSectieVanSjabloon('team-rooster', taal, thema),
        maakSectieVanSjabloon('tarieven-drie', taal, thema),
        maakSectieVanSjabloon('afspraken-blok', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'tarieven':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('tarieven-drie', taal, thema),
        maakSectieVanSjabloon('statistieken', taal, thema),
        maakSectieVanSjabloon('veelgestelde-vragen', taal, thema),
        maakSectieVanSjabloon('cta-banner', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'donaties':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('statistieken', taal, thema),
        maakSectieVanSjabloon('stappenplan', taal, thema),
        maakSectieVanSjabloon('cta-banner', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    case 'agentschap':
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('galerij-raster', taal, thema),
        maakSectieVanSjabloon('team-rooster', taal, thema),
        maakSectieVanSjabloon('stappenplan', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
    default:
      secties = [
        maakSectieVanSjabloon('kop-nav', taal, thema),
        maakSectieVanSjabloon('held-modern', taal, thema),
        maakSectieVanSjabloon('voordelen-drie', taal, thema),
        maakSectieVanSjabloon('tarieven-drie', taal, thema),
        maakSectieVanSjabloon('ervaringen', taal, thema),
        maakSectieVanSjabloon('contact-formulier', taal, thema),
        maakSectieVanSjabloon('voet-master', taal, thema),
      ];
      break;
  }

  // Персоналізуємо бренд у шапці сайту
  if (secties[0]?.kinderen[0]) secties[0].kinderen[0].tekst = titel;

  return {
    schema: SITEBOUWER_SCHEMA,
    site: {
      id,
      slug,
      titel,
      beschrijving: sjabloon.beschrijving[taal],
      taal,
      status: 'concept',
      thema,
      versie: 1,
    },
    paginas: [
      {
        id: maakId('pag'),
        pad: '/',
        titel: t(taal, 'Головна', 'Start'),
        volgorde: 0,
        isHome: true,
        seo: { titel, beschrijving: sjabloon.beschrijving[taal] },
        secties,
        versie: 1,
      },
    ],
  };
}
