// Тематична організація тринадцяти розділів налаштувань облікового запису (IDENTITEIT-016).
// Thematische indeling van de dertien onderdelen van de accountinstellingen in drie logische groepen.
import {
  Bell,
  ContactRound,
  Globe,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  LockKeyhole,
  Menu,
  MonitorSmartphone,
  Palette,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { IdentiteitTab } from './identiteit-tabs';

export type IdentiteitGroepId = 'ruimte' | 'profiel' | 'beveiliging';

export interface IdentiteitGroepDefinitie {
  readonly id: IdentiteitGroepId;
  readonly icoon: LucideIcon;
  readonly uk: string;
  readonly nl: string;
  readonly uitlegUk: string;
  readonly uitlegNl: string;
  readonly ids: readonly IdentiteitTab[];
}

export interface IdentiteitOnderdeelDefinitie {
  readonly id: IdentiteitTab;
  readonly groep: IdentiteitGroepId;
  readonly icoon: LucideIcon;
  readonly kortUk: string;
  readonly kortNl: string;
  readonly samenvattingUk: string;
  readonly samenvattingNl: string;
  readonly hulpTitelUk: string;
  readonly hulpTitelNl: string;
  readonly hulpPuntenUk: readonly string[];
  readonly hulpPuntenNl: readonly string[];
  readonly zoekwoordenUk: string;
  readonly zoekwoordenNl: string;
}

export const IDENTITEIT_GROEPEN: readonly IdentiteitGroepDefinitie[] = [
  {
    id: 'ruimte',
    icoon: Sparkles,
    uk: 'Ваш простір',
    nl: 'Uw ruimte',
    uitlegUk: 'Щільність, меню, кольори, мова та блоки робочого столу',
    uitlegNl: 'Dichtheid, menu, kleuren, taal en blokken van het werkblad',
    ids: ['personalization', 'menu', 'themes', 'languages', 'widgets'],
  },
  {
    id: 'profiel',
    icoon: UserRound,
    uk: 'Профіль і дані',
    nl: 'Profiel en gegevens',
    uitlegUk: 'Особисті дані, робочий контур, спільний доступ і сповіщення',
    uitlegNl: 'Persoonlijke gegevens, werkprofiel, delen en meldingen',
    ids: ['account', 'identity', 'sharing', 'melding'],
  },
  {
    id: 'beveiliging',
    icoon: ShieldCheck,
    uk: 'Вхід і захист',
    nl: 'Aanmelden en beveiliging',
    uitlegUk: 'Сеанси, способи входу, двоступеневий захист і відновлення доступу',
    uitlegNl: 'Sessies, aanmeldmethoden, tweestapsbeveiliging en toegangsherstel',
    ids: ['sessions', 'methods', 'security', 'recovery'],
  },
];

export const IDENTITEIT_ONDERDELEN: Record<IdentiteitTab, IdentiteitOnderdeelDefinitie> = {
  personalization: {
    id: 'personalization',
    groep: 'ruimte',
    icoon: SlidersHorizontal,
    kortUk: 'Щільність і рух',
    kortNl: 'Dichtheid en beweging',
    samenvattingUk: 'Масштаб відступів і плавність переходів на всіх службах вашого простору.',
    samenvattingNl: 'Schaal van witruimte en zachte overgangen op alle diensten van uw ruimte.',
    hulpTitelUk: 'Про щільність і рух',
    hulpTitelNl: 'Over dichtheid en beweging',
    hulpPuntenUk: [
      'Щільність змінює лише відступи між блоками й картками: розмір шрифту та площа кнопок лишаються зручними для читання й дотику.',
      'Вимкнення плавної появи прибирає рухомі переходи на всіх службах облікового запису поверх системного налаштування пристрою.',
      'Вибір зберігається в поточному просторі облікового запису й діє на всіх ваших пристроях після входу.',
    ],
    hulpPuntenNl: [
      'Dichtheid past alleen de witruimte tussen blokken en kaarten aan: lettergrootte en tikvlakken blijven even goed leesbaar en bereikbaar.',
      'Het uitschakelen van zachte overgangen stopt animaties op alle diensten van dit account, bovenop de systeemvoorkeur van uw apparaat.',
      'Uw keuze wordt per ruimte in het account bewaard en geldt na aanmelden op al uw apparaten.',
    ],
    zoekwoordenUk: 'персоналізація щільність відступи компактна простора рух анімації плавність зменшити рух',
    zoekwoordenNl: 'personalisatie dichtheid witruimte compact ruim beweging animaties vloeiend minder beweging',
  },
  menu: {
    id: 'menu',
    groep: 'ruimte',
    icoon: Menu,
    kortUk: 'Меню',
    kortNl: 'Menu',
    samenvattingUk: 'Поведінка меню облікового запису, бічної панелі, швидкого доступу та видимість служб.',
    samenvattingNl: 'Gedrag van het accountmenu, de zijbalk, snelle toegang en zichtbaarheid van diensten.',
    hulpTitelUk: 'Як влаштоване меню',
    hulpTitelNl: 'Hoe het menu werkt',
    hulpPuntenUk: [
      'Видимість та значки пунктів зберігаються автоматично через мить після зміни.',
      'Пункт налаштувань завжди лишається видимим, щоб ви ніколи не втратили доступ до керування обліковим записом.',
      'Порядок пунктів змінюється перетягуванням у режимі редагування бічної панелі, а засоби керування сервером відкриваються зі смуги технічного контуру.',
    ],
    hulpPuntenNl: [
      'Zichtbaarheid en pictogrammen van menu-items worden kort na elke wijziging automatisch bewaard.',
      'Het onderdeel voor instellingen blijft altijd zichtbaar zodat u de toegang tot het accountbeheer nooit verliest.',
      'De volgorde wijzigt u in de bewerkmodus van de zijbalk; serverbeheer opent vanuit de strook van het technische profiel.',
    ],
    zoekwoordenUk: 'меню бічна панель значки піктограми швидкий доступ чернетки мітки видимість порядок спадне меню орбіта',
    zoekwoordenNl: 'menu zijbalk iconen pictogrammen snelle toegang concepten badges zichtbaarheid volgorde accountmenu orbita',
  },
  themes: {
    id: 'themes',
    groep: 'ruimte',
    icoon: Palette,
    kortUk: 'Вигляд і кольори',
    kortNl: 'Weergave en kleuren',
    samenvattingUk: 'Палітра, світлий чи темний режим, акцентний відтінок, живий фон і прозорість.',
    samenvattingNl: 'Palet, lichte of donkere modus, accenttint, levende achtergrond en doorschijnendheid.',
    hulpTitelUk: 'Шари оформлення сайту',
    hulpTitelNl: 'Lagen van de vormgeving',
    hulpPuntenUk: [
      'Основа задає палітру поверхонь і світлий, темний або автоматичний режим за часом доби чи сутінками.',
      'Акцентний відтінок перефарбовує кнопки, виділення й перемикачі поверх будь-якої палітри зі збереженням перевіреного контрасту тексту.',
      'Живий фон, прозорість блоків і власні емблеми служб зберігаються окремо для особистого й технічного контурів.',
    ],
    hulpPuntenNl: [
      'De basis bepaalt het palet van de vlakken en de lichte, donkere of automatische modus op tijd of schemering.',
      'De accenttint kleurt knoppen, selecties en schakelaars bovenop elk palet met behoud van getoetst tekstcontrast.',
      'De levende achtergrond, doorschijnende blokken en eigen dienstlogo’s worden afzonderlijk per ruimte bewaard.',
    ],
    zoekwoordenUk: 'теми кольори палітра світла темна автоматично сутінки акцент відтінок живий фон прозорість логотипи класика грифельний',
    zoekwoordenNl: 'thema kleuren palet licht donker automatisch schemering accent tint levende achtergrond doorschijnend logos klassiek grafiet',
  },
  languages: {
    id: 'languages',
    groep: 'ruimte',
    icoon: Globe,
    kortUk: 'Мова',
    kortNl: 'Taal',
    samenvattingUk: 'Мова написів, підказок і повідомлень для всіх служб вашого облікового запису.',
    samenvattingNl: 'Taal van opschriften, toelichtingen en meldingen voor alle diensten van uw account.',
    hulpTitelUk: 'Про вибір мови',
    hulpTitelNl: 'Over de taalkeuze',
    hulpPuntenUk: [
      'Обрана мова застосовується миттєво на всіх піддоменах «Мого простору» без перезавантаження.',
      'Мова належить людині, а не окремому робочому контуру: вона однакова у вашому особистому й технічному просторі.',
      'Інший обліковий запис у тому самому оглядачі зберігає власний незалежний вибір мови.',
    ],
    hulpPuntenNl: [
      'De gekozen taal geldt meteen op alle subdomeinen van Mijn Ruimte zonder de pagina te herladen.',
      'Taal hoort bij de persoon en geldt gelijk in uw persoonlijke ruimte én in het technische profiel.',
      'Een ander account in dezelfde browser behoudt altijd zijn eigen onafhankelijke taalkeuze.',
    ],
    zoekwoordenUk: 'мова мови українська нідерландська переклад прапор',
    zoekwoordenNl: 'taal talen oekraiens nederlands vertaling vlag',
  },
  widgets: {
    id: 'widgets',
    groep: 'ruimte',
    icoon: LayoutGrid,
    kortUk: 'Блоки простору',
    kortNl: 'Blokken van de ruimte',
    samenvattingUk: 'Додавання внутрішньої служби або захищеного зовнішнього посилання на робочий стіл.',
    samenvattingNl: 'Een interne dienst of een beveiligde externe link als blok aan het werkblad toevoegen.',
    hulpTitelUk: 'Як додавати блоки',
    hulpTitelNl: 'Blokken toevoegen',
    hulpPuntenUk: [
      'Внутрішня служба створює швидку картку пошти, завдань, календаря, нотаток, хмари, ШІ чи сховищ коду.',
      'Зовнішнє посилання приймає лише захищені адреси https:// без облікових імен чи паролів у рядку адреси.',
      'Додавати блоки можна у власних просторах та у спільних просторах із роллю редактора або адміністратора.',
    ],
    hulpPuntenNl: [
      'Een interne dienst plaatst een directe kaart voor e-mail, taken, agenda, notities, wolk, AI of opslagplaatsen.',
      'Een externe link aanvaardt uitsluitend beveiligde https://-adressen zonder inlognaam of wachtwoord in het adres.',
      'Blokken toevoegen kan in uw eigen werkruimtes en in gedeelde werkruimtes waarin u bewerker of beheerder bent.',
    ],
    zoekwoordenUk: 'блоки плитки робочий стіл додати службу посилання розмір ширина висота картка',
    zoekwoordenNl: 'blokken werkblad dienst toevoegen link grootte breedte hoogte kaart',
  },
  account: {
    id: 'account',
    groep: 'profiel',
    icoon: Settings2,
    kortUk: 'Профіль і дані',
    kortNl: 'Profiel en gegevens',
    samenvattingUk: 'Світлина профілю, підключені служби, вивантаження даних, робочі простори та стан запису.',
    samenvattingNl: 'Profielfoto, gekoppelde diensten, gegevensexport, werkruimtes en status van het account.',
    hulpTitelUk: 'Керування профілем і даними',
    hulpTitelNl: 'Profiel en gegevens beheren',
    hulpPuntenUk: [
      'Світлину можна завантажити з пристрою, взяти зі служби входу, вказати за перевіреним посиланням або обрати ініціали без фото.',
      'Вивантаження даних формує повну переносну копію ваших налаштувань і записів у форматі JSON.',
      'Архівовані простори можна відновити в один крок, а видалення облікового запису захищене підтвердженням адреси, кодовим словом і вікном відновлення.',
    ],
    hulpPuntenNl: [
      'Uw profielfoto kiest u vanaf uw apparaat, uit uw aanmelddienst, via een gecontroleerde link of als initialen zonder foto.',
      'Gegevensexport maakt een volledig overdraagbaar JSON-overzicht van uw eigen gegevens en voorkeuren.',
      'Gearchiveerde werkruimtes zijn direct te herstellen; accountverwijdering vereist adresbevestiging, eventueel codewoord en heeft een hersteltermijn.',
    ],
    zoekwoordenUk: 'профіль обліковий запис фото світлина зображення дані вивантаження копія робочі простори архів видалити передати простір',
    zoekwoordenNl: 'profiel account foto profielfoto avatar gegevens export uitvoer werkruimtes archief verwijderen overdragen',
  },
  identity: {
    id: 'identity',
    groep: 'profiel',
    icoon: ContactRound,
    kortUk: 'Робочий контур',
    kortNl: 'Werkprofiel',
    samenvattingUk: 'Відокремлення щоденного особистого простору від технічного контуру адміністрування.',
    samenvattingNl: 'Scheiding tussen uw dagelijkse persoonlijke ruimte en het technische beheerprofiel.',
    hulpTitelUk: 'Два простори одного запису',
    hulpTitelNl: 'Twee ruimtes van één account',
    hulpPuntenUk: [
      'Особистий простір призначений для щоденної роботи з поштою, файлами, нотатками й календарем без ризикованих засобів сервера.',
      'Технічний контур відкриває адміністрування, оновлення й діагностику лише за чинного дозволу сервера в поточній вкладці.',
      'Кожен контур має власну тему й палітру, щоб ви з першого погляду бачили, у якому середовищі працюєте.',
    ],
    hulpPuntenNl: [
      'De persoonlijke ruimte is bedoeld voor dagelijks werk met e-mail, bestanden, notities en agenda zonder risicovolle servermiddelen.',
      'Het technische profiel opent beheer, uitrol en diagnostiek uitsluitend met een geldige servertoestemming in dit tabblad.',
      'Elke ruimte heeft een eigen thema en palet zodat u in één oogopslag ziet waar u werkt.',
    ],
    zoekwoordenUk: 'ідентичність ідентичності контур робочий простір технічний профіль особистий перемикання ролі',
    zoekwoordenNl: 'identiteit identiteiten werkprofiel technische ruimte persoonlijke ruimte wisselen rollen',
  },
  sharing: {
    id: 'sharing',
    groep: 'profiel',
    icoon: UsersRound,
    kortUk: 'Спільний доступ',
    kortNl: 'Delen en toegang',
    samenvattingUk: 'Запрошення людей до робочого простору, ролі учасників і одноразові приватні посилання.',
    samenvattingNl: 'Mensen uitnodigen voor een werkruimte, rollen van leden en eenmalige privélinks.',
    hulpTitelUk: 'Правила спільного доступу',
    hulpTitelNl: 'Regels voor delen en toegang',
    hulpPuntenUk: [
      'Надавати й змінювати доступ можуть власник або адміністратор вибраного робочого простору.',
      'Призначення ролі адміністратора додатково перевіряє особу, оскільки адміністратор керує учасниками простору.',
      'Сайт не розсилає автоматичних листів-запрошень: передайте створене одноразове посилання або повідомте учасника особисто.',
    ],
    hulpPuntenNl: [
      'Alleen de eigenaar of een beheerder van de gekozen werkruimte kan toegang verlenen of rollen aanpassen.',
      'Het toekennen van de beheerdersrol vraagt extra bevestiging omdat een beheerder leden en rechten kan wijzigen.',
      'De site verstuurt geen automatische uitnodigingsmails: deel de eenmalige privélink zelf met de ontvanger.',
    ],
    zoekwoordenUk: 'спільний доступ поділитися запросити учасники ролі глядач редактор адміністратор приватне посилання відкликати',
    zoekwoordenNl: 'delen toegang uitnodigen leden rollen lezen bewerken beheerder privelink intrekken',
  },
  melding: {
    id: 'melding',
    groep: 'profiel',
    icoon: Bell,
    kortUk: 'Сповіщення',
    kortNl: 'Meldingen',
    samenvattingUk: 'Режим пульта уваги, канали сповіщень, тихі години, жести змахування й база подій.',
    samenvattingNl: 'Modus van de aandachtspuls, kanalen, stille uren, veegacties en gebeurtenissenregister.',
    hulpTitelUk: 'Екосистема сповіщень',
    hulpTitelNl: 'Meldingen-ecosysteem',
    hulpPuntenUk: [
      'Сповіщення суворо розмежовані між особистим простором і технічним контуром, щоб службові події не змішувалися з особистими.',
      'Під час тихих годин звичайні сповіщення збираються у спокійне зведення, але критичні попередження безпеки надходять негайно.',
      'У живій базі типів нижче можна переглянути кожен зареєстрований код події та схему його перевірки.',
    ],
    hulpPuntenNl: [
      'Meldingen zijn strikt gescheiden tussen de persoonlijke ruimte en het technische profiel.',
      'Tijdens stille uren worden gewone meldingen gebundeld, terwijl kritieke beveiligingsmeldingen altijd direct doorkomen.',
      'In het levende typeregister kunt u elke geregistreerde actiecode en het bijbehorende bewijsschema inzien.',
    ],
    zoekwoordenUk: 'сповіщення дзвіночок тихі години звук канали жести змахування база подій пульт уваги',
    zoekwoordenNl: 'meldingen bel stille uren geluid kanalen veegacties register aandachtspuls',
  },
  sessions: {
    id: 'sessions',
    groep: 'beveiliging',
    icoon: MonitorSmartphone,
    kortUk: 'Сеанси та пристрої',
    kortNl: 'Sessies en apparaten',
    samenvattingUk: 'Перевірка активних входів, збереження запису на пристрої, відомі пристрої та гостьові сеанси.',
    samenvattingNl: 'Controle van actieve aanmeldingen, onthouden op dit apparaat, bekende apparaten en gastsessies.',
    hulpTitelUk: 'Контроль активних сеансів',
    hulpTitelNl: 'Actieve sessies beheren',
    hulpPuntenUk: [
      'Кнопка «Завершити всі інші» миттєво закриває входи в інших оглядачах, вкладках, запам’ятованих пристроях і гостьових сеансах, залишаючи поточний вхід.',
      'Вимкнення збереження облікового запису одразу відкликає довіру до цього оглядача на сервері й очищує локальне сховище після виходу.',
      'Якщо бачите незнайомий пристрій, скористайтеся дією «Це був не я» та перевірте способи входу.',
    ],
    hulpPuntenNl: [
      'Met «Alle andere beëindigen» sluit u direct alle andere browsers, tabbladen, onthouden apparaten en gastsessies terwijl deze sessie blijft.',
      'Uitschakelen van onthouden trekt de servertoestemming voor deze browser onmiddellijk in.',
      'Ziet u een onbekend apparaat, gebruik dan «Dit was ik niet» en controleer uw aanmeldmethoden.',
    ],
    zoekwoordenUk: 'сесії сеанси пристрої входи оглядачі завершити всі інші запамятати пристрій гостьові сесії це був не я',
    zoekwoordenNl: 'sessies apparaten aanmeldingen browsers alle andere beeindigen onthouden gastsessies dit was ik niet',
  },
  methods: {
    id: 'methods',
    groep: 'beveiliging',
    icoon: KeyRound,
    kortUk: 'Способи входу',
    kortNl: 'Aanmeldmethoden',
    samenvattingUk: 'Ключі доступу, обліковий запис Google, Telegram, довірені пристрої та гостьові коди.',
    samenvattingNl: 'Toegangssleutels, Google-account, Telegram, vertrouwde apparaten en gastcodes.',
    hulpTitelUk: 'Надійні способи входу',
    hulpTitelNl: 'Veilige aanmeldmethoden',
    hulpPuntenUk: [
      'Радимо підключити щонайменше два незалежні способи входу: основний обліковий запис та апаратний або вбудований ключ доступу.',
      'Додавання або вилучення способу входу вимагає свіжого підтвердження особи на сервері.',
      'Коди доступу для гостей відкривають лише перегляд дозволених розділів і ніколи не дають прав на ваш обліковий запис.',
    ],
    hulpPuntenNl: [
      'Koppel bij voorkeur minstens twee onafhankelijke aanmeldmethoden, zoals uw hoofdaccount én een toegangssleutel.',
      'Het toevoegen of verwijderen van een methode vereist een verse identiteitsbevestiging op de server.',
      'Gastcodes geven uitsluitend leesrechten op toegestane onderdelen en nooit toegang tot uw eigen account.',
    ],
    zoekwoordenUk: 'способи входу ключі доступу ключ входу пошта пароль гостьові коди довірені пристрої',
    zoekwoordenNl: 'aanmeldmethoden toegangssleutels passkey google telegram wachtwoord gastcodes vertrouwde apparaten',
  },
  security: {
    id: 'security',
    groep: 'beveiliging',
    icoon: LockKeyhole,
    kortUk: 'Безпека',
    kortNl: 'Beveiliging',
    samenvattingUk: 'Двоступенева перевірка одноразовими кодами та підтвердження чутливих дій.',
    samenvattingNl: 'Tweestapsverificatie met eenmalige codes en bevestiging van gevoelige handelingen.',
    hulpTitelUk: 'Двоступеневий захист',
    hulpTitelNl: 'Tweestapsbeveiliging',
    hulpPuntenUk: [
      'Застосунок-автентифікатор захищає вхід і чутливі зміни одноразовими шестизначними кодами.',
      'Під час заміни автентифікатора попередній ключ продовжує діяти, доки ви не підтвердите перший код із нового пристрою.',
      'Критичні дії (зміна ключів, прав адміністратора чи випусків) завжди перевіряються на сервері.',
    ],
    hulpPuntenNl: [
      'Een authenticator-app beschermt aanmeldingen en gevoelige wijzigingen met tijdgebonden zescijferige codes.',
      'Bij het vervangen van uw authenticator blijft de vorige actief tot u de eerste code van het nieuwe apparaat bevestigt.',
      'Kritieke handelingen (sleutels, beheerdersrechten en uitrol) worden altijd aan serverzijde geverifieerd.',
    ],
    zoekwoordenUk: 'безпека двоступенева перевірка двофакторна автентифікатор одноразові коди захист підтвердження дій',
    zoekwoordenNl: 'beveiliging tweestapsverificatie tweefactor authenticator totp codes bescherming bevestiging',
  },
  recovery: {
    id: 'recovery',
    groep: 'beveiliging',
    icoon: LifeBuoy,
    kortUk: 'Відновлення доступу',
    kortNl: 'Toegangsherstel',
    samenvattingUk: 'Одноразові резервні коди та перевірені кроки повернення доступу у разі втрати пристрою.',
    samenvattingNl: 'Eenmalige herstelcodes en gecontroleerde stappen om toegang terug te krijgen bij verlies.',
    hulpTitelUk: 'Як підготувати відновлення',
    hulpTitelNl: 'Toegangsherstel voorbereiden',
    hulpPuntenUk: [
      'Зберігайте резервні коди поза цим пристроєм — у захищеному сховищі паролів або на папері в надійному місці.',
      'Кожен резервний код спрацьовує лише один раз; створення нового набору одразу скасовує всі попередні коди.',
      'Перевірте сценарії відновлення заздалегідь, щоб не втратити доступ до зашифрованих даних при поломці телефона чи комп’ютера.',
    ],
    hulpPuntenNl: [
      'Bewaar uw herstelcodes buiten dit apparaat, bijvoorbeeld in een wachtwoordkluis of uitgeprint op een veilige plek.',
      'Elke herstelcode werkt slechts één keer; een nieuwe reeks maakt alle eerdere codes direct ongeldig.',
      'Loop de herstelscenario’s vooraf na zodat u bij verlies of defect van een apparaat uw toegang behoudt.',
    ],
    zoekwoordenUk: 'відновлення доступу резервні коди втрата пристрою телефона пароля запасний вхід сценарії',
    zoekwoordenNl: 'toegangsherstel herstel herstelcodes verlies apparaat telefoon wachtwoord noodtoegang scenarios',
  },
};

const VEROUDERDE_OPSLAG_SLEUTELS: readonly string[] = [
  'identiteit-account-vormgeving',
  'identiteit-account-vormgeving-gemigreerd',
  'identiteit-atelier-v49-navigatie',
  'identiteit-maquette-voorkeuren',
  'identiteit-klassiek-weergave-modus',
  'mr-klassiek-rail-v1:identiteit-account',
  'mq-rail:identiteit-account',
];

const VEROUDERDE_ADRES_PARAMS: readonly string[] = [
  'vormgeving',
  'weergave',
  'layout',
  'maquette',
  'atelier',
];

/**
 * Безпечно очищує залишки колишніх альтернативних макетів («Макет», «Студія», класичний перемикач)
 * без жодного впливу на чинні налаштування теми, палітри, мови, меню чи безпеки користувача.
 */
export function ruimVerouderdeVormgevingOp(): void {
  if (typeof document !== 'undefined') {
    document.documentElement.removeAttribute('data-identiteit-maquette');
  }
  if (typeof window === 'undefined') return;
  try {
    for (const sleutel of VEROUDERDE_OPSLAG_SLEUTELS) {
      window.localStorage.removeItem(sleutel);
    }
  } catch {
    // Оглядач без доступу до локального сховища — нічого не потрібно.
  }
  try {
    const url = new URL(window.location.href);
    let gewijzigd = false;
    for (const param of VEROUDERDE_ADRES_PARAMS) {
      if (url.searchParams.has(param)) {
        url.searchParams.delete(param);
        gewijzigd = true;
      }
    }
    if (gewijzigd && typeof window.history?.replaceState === 'function') {
      const nieuwPad = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, '', nieuwPad);
    }
  } catch {
    // Некоректна або тестова адреса — ігноруємо без збою.
  }
}

export function groepVanOnderdeel(id: string): IdentiteitGroepDefinitie {
  const gevonden = IDENTITEIT_GROEPEN.find((g) => (g.ids as readonly string[]).includes(id));
  return gevonden ?? IDENTITEIT_GROEPEN[0];
}

export function onderdeelDefinitie(id: string): IdentiteitOnderdeelDefinitie | undefined {
  return (IDENTITEIT_ONDERDELEN as Record<string, IdentiteitOnderdeelDefinitie | undefined>)[id];
}
