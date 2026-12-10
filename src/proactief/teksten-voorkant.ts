// PROACTIEF-003 (10.12.2026) — tijdelijke uk/nl-teksten van de voorkant die nog NIET in shared/proactief/teksten.ts staan.
// Afspraak: de voorkant wijzigt shared/proactief niet. Deze paren gaan als verzoek naar de coordinator (СТАН-ФРОНТЕНД.uk.md, «Зміни контракту»)
// en verhuizen daarna naar shared/proactief/teksten.ts; dan blijft hier alleen een doorverwijzing over.
// Ook de vorm van de motorstatus en van de advertentieregel staat hier voorlopig (zelfde vorm als de achterkant aankondigde).
import type { MotorId, Tweetalig } from '../../shared/proactief/model';

// ---------------------------------------------------------------------------------------------- motorstatus (route «motor/status»)
/** Echte toestand van een analysemotor, gemeten door de server (geen «скоро»). */
export const MOTOR_STATUS_CODES = ['werkt', 'model-ontbreekt', 'niet-ingericht', 'geen-verbinding', 'geen-sleutel'] as const;
export type MotorStatusCode = (typeof MOTOR_STATUS_CODES)[number];
export type MotorStatus = {
  motor: MotorId;
  code: MotorStatusCode;
  /** Korte uitleg van de server, bv. welke model ontbreekt. Nooit een geheim. */
  detail?: Tweetalig;
  /** Bestaand scherm waar de mens dit regelt («Налаштувати»); null = niets te regelen. */
  instellenPad: string | null;
  gecontroleerdOp: number;
};
export const MOTOR_STATUS_NAAM: Record<MotorStatusCode, Tweetalig> = {
  werkt: ['Працює', 'Werkt'],
  'model-ontbreekt': ['Модель не знайдено', 'Model niet gevonden'],
  'niet-ingericht': ['Не налаштовано', 'Niet ingesteld'],
  'geen-verbinding': ['Немає з\u2019єднання', 'Geen verbinding'],
  'geen-sleutel': ['Немає ключа постачальника', 'Geen sleutel van de aanbieder'],
};
export const MOTOR_STATUS_UITLEG: Record<MotorStatusCode, Tweetalig> = {
  werkt: ['Сервер щойно перевірив цей рушій: він відповідає й готовий аналізувати.', 'De server heeft deze motor net gecontroleerd: hij antwoordt en is klaar om te analyseren.'],
  'model-ontbreekt': ['Ollama відповідає, але потрібної моделі на ній немає. Завантажте модель на сторінці налаштувань рушіїв.', 'Ollama antwoordt, maar het nodige model staat er niet op. Laad het model op de pagina met de motorinstellingen.'],
  'niet-ingericht': ['Рушій ще не підключено. Натисніть «Налаштувати», щоб відкрити сторінку, де це робиться.', 'De motor is nog niet gekoppeld. Tik op «Instellen» om de pagina te openen waar dat gebeurt.'],
  'geen-verbinding': ['Сервер не достукався до рушія. Перевірте, чи він увімкнений, і натисніть «Перевірити ще раз».', 'De server kon de motor niet bereiken. Controleer of hij aan staat en tik op «Opnieuw controleren».'],
  'geen-sleutel': ['Для цього постачальника немає вашого ключа. Додайте його на сторінці підключень AI.', 'Voor deze aanbieder is er geen sleutel van u. Voeg hem toe op de pagina met AI-koppelingen.'],
};
export const motorStatusBruikbaar = (s: MotorStatus | undefined): boolean => s?.code === 'werkt';

// ---------------------------------------------------------------------------------------------- oголошення (advertenties)
export const ADVERTENTIE_SOORT = 'advertenties' as const;
export type AdvertentieCriteria = {
  /** Sites waarvan de mens meldingsmails krijgt, bv. «2dehands.be». */
  sites: string[];
  prijsMin?: number;
  prijsMax?: number;
  plaats?: string;
  straalKm?: number;
  trefwoorden?: string[];
};
export const ADVERTENTIE_SITES: readonly string[] = ['2dehands.be', 'immoweb.be', 'marktplaats.nl', 'olx.ua', 'autoscout24.be', 'facebook.com'];

// ---------------------------------------------------------------------------------------------- groepen, knoppen, hulp
export const GROEP_NAAM = {
  mail: ['Пошта і підписки', 'E-mail en abonnementen'] as Tweetalig,
  agenda: ['Календар і план дня', 'Agenda en dagplanning'] as Tweetalig,
  advertenties: ['Оголошення', 'Advertenties'] as Tweetalig,
  briefing: ['Брифінг', 'Briefing'] as Tweetalig,
  motor: ['Рушій аналізу', 'Analysemotor'] as Tweetalig,
  rechten: ['Дозволи', 'Toestemmingen'] as Tweetalig,
};
export const ADVERTENTIE_TEKST = {
  naam: ['Нові оголошення за вашими умовами', 'Nieuwe advertenties volgens uw voorwaarden'] as Tweetalig,
  uitleg: ['Асистент читає листи-сповіщення від сайтів оголошень у вашій пошті й показує лише ті, що підходять під ціну, місце й слова нижче. Самі сайти він не відкриває.', 'De assistent leest meldingsmails van advertentiesites in uw mailbox en toont alleen die welke passen bij de prijs, plaats en woorden hieronder. De sites zelf opent hij niet.'] as Tweetalig,
  sites: ['Сайти, від яких приходять листи', 'Sites waarvan de mails komen'] as Tweetalig,
  eigenSite: ['Інший сайт (наприклад, kapaza.be)', 'Andere site (bv. kapaza.be)'] as Tweetalig,
  toevoegen: ['Додати сайт', 'Site toevoegen'] as Tweetalig,
  prijsMin: ['Ціна від, \u20ac', 'Prijs vanaf, \u20ac'] as Tweetalig,
  prijsMax: ['Ціна до, \u20ac', 'Prijs tot, \u20ac'] as Tweetalig,
  plaats: ['Місто чи поштовий індекс', 'Plaats of postcode'] as Tweetalig,
  straal: ['Радіус, км', 'Straal, km'] as Tweetalig,
  trefwoorden: ['Ключові слова через кому', 'Trefwoorden, gescheiden door komma'] as Tweetalig,
  opslaan: ['Зберегти умови', 'Voorwaarden bewaren'] as Tweetalig,
  geenSite: ['Виберіть хоча б один сайт.', 'Kies minstens \u00e9\u00e9n site.'] as Tweetalig,
  prijsFout: ['Ціна «від» більша за ціну «до».', 'De prijs «vanaf» is hoger dan de prijs «tot».'] as Tweetalig,
};
export const UI = {
  instellen: ['Налаштувати', 'Instellen'] as Tweetalig,
  sluiten: ['Закрити', 'Sluiten'] as Tweetalig,
  regelUitGedaan: ['Правило вимкнено', 'Regel uitgezet'] as Tweetalig,
  risico: ['Ризик', 'Risico'] as Tweetalig,
  wachtTot: ['Чекає до', 'Wacht tot'] as Tweetalig,
  laden: ['Завантаження\u2026', 'Laden\u2026'] as Tweetalig,
  geenJournaal: ['Журнал порожній: асистент ще нічого не перевіряв.', 'Het logboek is leeg: de assistent heeft nog niets gecontroleerd.'] as Tweetalig,
  details: ['Подробиці', 'Details'] as Tweetalig,
  regelNaam: ['Правило', 'Regel'] as Tweetalig,
  bronnenKop: ['Підключені джерела', 'Gekoppelde bronnen'] as Tweetalig,
  telegramKop: ['Telegram', 'Telegram'] as Tweetalig,
  zonderEinde: ['без строку', 'zonder einde'] as Tweetalig,
  tot: ['до', 'tot'] as Tweetalig,
  welkomLijst: ['Ви виберете: чим аналізувати, що асистент може читати, що може робити без питання і коли надсилати брифінг. Кожен крок можна пропустити лише вибором «Вимкнено», а не мовчки.', 'U kiest: waarmee geanalyseerd wordt, wat de assistent mag lezen, wat hij zonder te vragen mag doen en wanneer de briefing komt. Een stap overslaan kan alleen door bewust «Uit» te kiezen, niet stilzwijgend.'] as Tweetalig,
  agendaLezen: ['Календар читає правило «Накладки в календарі»: лише час і назви подій.', 'De agenda wordt gelezen door de regel «Overlappende afspraken»: alleen tijden en titels.'] as Tweetalig,
  eigenTijd: ['Інший час', 'Ander tijdstip'] as Tweetalig,
  motorGekozen: ['Рушій', 'Motor'] as Tweetalig,
  geenToestemmingen: ['Жодних дозволів: асистент лише пропонуватиме, а кожну дію схвалюєте ви.', 'Geen toestemmingen: de assistent stelt alleen voor en u keurt elke actie goed.'] as Tweetalig,
  instellenUitleg: ['Відкриває наявну сторінку, де підключають цей рушій. Після цього поверніться сюди й натисніть «Перевірити ще раз».', 'Opent de bestaande pagina waar deze motor wordt gekoppeld. Kom daarna terug en tik op «Opnieuw controleren».'] as Tweetalig,
  opnieuwControleren: ['Перевірити ще раз', 'Opnieuw controleren'] as Tweetalig,
  statusOnbekend: ['Стан ще не перевірено', 'Toestand nog niet gecontroleerd'] as Tweetalig,
  gecontroleerd: ['Перевірено', 'Gecontroleerd'] as Tweetalig,
  dataWaarheen: ['Куди йдуть дані', 'Waar gaan de gegevens heen'] as Tweetalig,
  gekozen: ['Вибрано', 'Gekozen'] as Tweetalig,
  kiezen: ['Вибрати', 'Kiezen'] as Tweetalig,
  stapVan: (n: number, totaal: number): Tweetalig => ['Крок ' + n + ' з ' + totaal, 'Stap ' + n + ' van ' + totaal],
  externAkkoord: ['Я розумію, які дані підуть до вибраного постачальника, і даю на це згоду', 'Ik begrijp welke gegevens naar de gekozen aanbieder gaan en ga daarmee akkoord'] as Tweetalig,
  externAanbieder: ['Постачальник зовнішнього AI', 'Aanbieder van de externe AI'] as Tweetalig,
  externTermijn: ['Строк згоди', 'Periode van de toestemming'] as Tweetalig,
  externGeven: ['Дати згоду й підтвердити вхід', 'Toestemming geven en aanmelding bevestigen'] as Tweetalig,
  welkeData: ['Які дані підуть назовні', 'Welke gegevens gaan naar buiten'] as Tweetalig,
  nietsGekozen: ['Нічого не вибрано', 'Niets gekozen'] as Tweetalig,
  kiesEerst: ['Спершу зробіть вибір вище: нічого не вибрано наперед.', 'Maak eerst hierboven een keuze: er is niets vooraf gekozen.'] as Tweetalig,
  briefingTijd: ['Час брифінгу', 'Tijdstip van de briefing'] as Tweetalig,
  briefingGeen: ['Без брифінгу', 'Geen briefing'] as Tweetalig,
  telegramTitels: ['Показувати в Telegram назви подій і теми листів', 'Titels van afspraken en onderwerpen in Telegram tonen'] as Tweetalig,
  stapOp: ['Для цього дозволу потрібне свіже підтвердження входу. Воно відкриється на цій сторінці.', 'Voor deze toestemming is een verse bevestiging van de aanmelding nodig. Die opent op deze pagina.'] as Tweetalig,
  geenBronnen: ['Немає підключеної пошти чи календаря. Підключіть їх у розділі «Пошта» чи «Календар», і вони з\u2019являться тут.', 'Er is geen gekoppelde mailbox of agenda. Koppel ze bij «E-mail» of «Agenda» en ze verschijnen hier.'] as Tweetalig,
  bronNietBruikbaar: ['Зараз недоступне', 'Nu niet bruikbaar'] as Tweetalig,
  regelAan: ['Увімкнено', 'Aan'] as Tweetalig,
  regelUit: ['Вимкнено', 'Uit'] as Tweetalig,
  laatst: ['Остання перевірка', 'Laatste controle'] as Tweetalig,
  volgende: ['Наступна', 'Volgende'] as Tweetalig,
  nooit: ['ще не було', 'nog niet'] as Tweetalig,
  meer: ['Показати старіші', 'Oudere tonen'] as Tweetalig,
  instructie: ['Ваша вказівка асистентові', 'Uw aanwijzing voor de assistent'] as Tweetalig,
  instructieUitleg: ['Коротко, чого ви хочете чи не хочете (до 500 знаків). Асистент бере це до уваги як побажання, а не як команду.', 'Kort wat u wel of niet wilt (tot 500 tekens). De assistent neemt het mee als wens, niet als opdracht.'] as Tweetalig,
  instructieOpslaan: ['Зберегти вказівку', 'Aanwijzing bewaren'] as Tweetalig,
  allesIntrekken: ['Скинути всі дозволи', 'Alle toestemmingen intrekken'] as Tweetalig,
  allesIntrekkenUitleg: ['Знімає всі дозволи з усіх джерел. Правила лишаються, але асистент знову питатиме вас про кожну дію.', 'Trekt alle toestemmingen van alle bronnen in. Regels blijven, maar de assistent vraagt weer voor elke actie.'] as Tweetalig,
  loskoppelen: ['Відключити', 'Loskoppelen'] as Tweetalig,
  loskoppelenUitleg: ['Знімає всі дозволи цього джерела: асистент більше його не читає й нічого в ньому не робить.', 'Trekt alle toestemmingen van deze bron in: de assistent leest haar niet meer en doet er niets meer in.'] as Tweetalig,
  geenRechten: ['Дозволів немає', 'Geen toestemmingen'] as Tweetalig,
  watGelezen: ['Що читається і де лежить', 'Wat wordt gelezen en waar het staat'] as Tweetalig,
  watGelezenTekst: ['Асистент читає лише те, що ви дозволили вище. Знахідки й журнал лежать на вашому сервері в особистому просторі, журнал зберігається 30 днів. Вміст листів не зберігається.', 'De assistent leest alleen wat u hierboven toestond. Bevindingen en het logboek staan op uw server in de persoonlijke ruimte; het logboek blijft 30 dagen bewaard. De inhoud van e-mails wordt niet bewaard.'] as Tweetalig,
  filterAlles: ['Усі', 'Alle'] as Tweetalig,
  uitleg: ['Детальніше', 'Meer details'] as Tweetalig,
  minder: ['Згорнути', 'Inklappen'] as Tweetalig,
  wie: ['AI-асистент', 'AI-assistent'] as Tweetalig,
  watNu: ['Що робити', 'Wat nu'] as Tweetalig,
  watNuWacht: ['Перегляньте пропозицію й натисніть «Схвалити» чи «Відхилити». Без вашого рішення нічого не станеться.', 'Bekijk het voorstel en tik op «Goedkeuren» of «Afwijzen». Zonder uw besluit gebeurt er niets.'] as Tweetalig,
  watNuKlaar: ['Нічого робити не треба, це лише запис про те, що сталося.', 'U hoeft niets te doen; dit is alleen een verslag van wat er gebeurde.'] as Tweetalig,
  hashVernieuwd: ['Картку оновлено до свіжої версії. Перегляньте її ще раз і вирішіть.', 'De kaart is bijgewerkt naar de nieuwste versie. Bekijk hem opnieuw en beslis.'] as Tweetalig,
  bevestigingOpen: ['Схвалено. Для виконання відкрито окреме підтвердження дії на сайті.', 'Goedgekeurd. Voor de uitvoering is een aparte bevestiging op de site geopend.'] as Tweetalig,
  telegramStatus: {
    'niet-gevraagd': ['У Telegram не надсилається: ви цього не вмикали.', 'Niet naar Telegram: u heeft dat niet aangezet.'] as Tweetalig,
    verstuurd: ['Надіслано в Telegram', 'Naar Telegram gestuurd'] as Tweetalig,
    'geen-recht': ['У Telegram не надіслано: немає дозволу «Надсилати брифінг у Telegram».', 'Niet naar Telegram: er is geen toestemming «Briefing naar Telegram sturen».'] as Tweetalig,
    'geen-chat': ['У Telegram не надіслано: немає прив\u2019язаного чату.', 'Niet naar Telegram: er is geen gekoppelde chat.'] as Tweetalig,
    'vlag-uit': ['У Telegram не надіслано: ця можливість ще не ввімкнена.', 'Niet naar Telegram: deze functie is nog niet ingeschakeld.'] as Tweetalig,
    'geen-toestemming': ['У Telegram не надіслано: ви не дали згоди.', 'Niet naar Telegram: u gaf geen toestemming.'] as Tweetalig,
  },
  journaalLink: ['Журнал активності', 'Activiteitenlogboek'] as Tweetalig,
  privacyLink: ['Центр конфіденційності', 'Privacycentrum'] as Tweetalig,
  wachtend: (n: number): Tweetalig => ['Чекають вашого рішення: ' + n, 'Wachten op uw besluit: ' + n],
  stopVraag: ['Зупинити все?', 'Alles stoppen?'] as Tweetalig,
  wisVraag: ['Видалити запис із журналу?', 'Record uit het logboek wissen?'] as Tweetalig,
  wisUitleg: ['Запис зникне з журналу назавжди. На саму дію це не впливає.', 'Het record verdwijnt definitief uit het logboek. De actie zelf verandert niet.'] as Tweetalig,
  annuleren: ['Скасувати', 'Annuleren'] as Tweetalig,
  regelAnnuleren: ['Скасувати правило', 'Regel annuleren'] as Tweetalig,
  voorstelAnnuleren: ['Скасувати пропозицію', 'Voorstel annuleren'] as Tweetalig,
  bezigMet: ['За чим стежу зараз', 'Waar ik nu op let'] as Tweetalig,
  recent: ['Нещодавні записи', 'Recente records'] as Tweetalig,
  openVoorstellen: ['Пропозиції, що чекають', 'Wachtende voorstellen'] as Tweetalig,
  uitslag: (g: number, v: number, p: number): Tweetalig => ['Перевірено: ' + g + ', знайдено: ' + v + ', пропозицій: ' + p, 'Gecontroleerd: ' + g + ', gevonden: ' + v + ', voorstellen: ' + p],
};

/** Uitleg bij de «?» van elk blok: gevolgen, niet de naam herhalen. */
export const HULP = {
  instellingen: ['Тут ви вмикаєте правила, вибираєте рушій і строки дозволів. Строк «Завжди» діє без кінця, доки ви не натиснете «Зупинити». Позначка «!» стоїть біля всього, що читає вміст листів або діє від вашого імені.', 'Hier zet u regels aan, kiest u de motor en de periode van toestemmingen. «Altijd» geldt zonder einde totdat u op «Stoppen» tikt. Het «!» staat bij alles wat de inhoud van e-mails leest of namens u handelt.'] as Tweetalig,
  motor: ['Від рушія залежить, куди йдуть дані для аналізу. Правила на сервері нічого не передають назовні; Ollama працює на вашому сервері; зовнішній AI отримує тему, домен відправника, суми й часи, але ніколи вміст листів.', 'De motor bepaalt waar de gegevens voor de analyse heen gaan. Regels op de server sturen niets naar buiten; Ollama draait op uw server; een externe AI krijgt onderwerp, afzenderdomein, bedragen en tijden, maar nooit de inhoud van e-mails.'] as Tweetalig,
  bronnen: ['Без дозволу на читання асистент це джерело не бачить. Строк визначає, коли дозвіл вимкнеться сам; «Завжди» не вимикається, доки ви не зупините.', 'Zonder leestoestemming ziet de assistent deze bron niet. De periode bepaalt wanneer de toestemming vanzelf uitgaat; «Altijd» gaat niet uit totdat u stopt.'] as Tweetalig,
  acties: ['Без дозволу кожна дія чекає вашого «Схвалити». З дозволом асистент робить її сам і записує в журнал; помилку не завжди можна скасувати, тому біля кожного такого дозволу є «!» і «Зупинити».', 'Zonder toestemming wacht elke actie op uw «Goedkeuren». Met toestemming doet de assistent haar zelf en schrijft het in het logboek; een fout is niet altijd terug te draaien, daarom staat bij elke zulke toestemming een «!» en «Stoppen».'] as Tweetalig,
  briefing: ['Брифінг збирається щодня у вибраний час і з\u2019являється на головній сторінці. У Telegram він іде лише з окремим дозволом.', 'De briefing wordt elke dag op het gekozen tijdstip gemaakt en verschijnt op de startpagina. Naar Telegram gaat hij alleen met een aparte toestemming.'] as Tweetalig,
  samenvatting: ['Після «Завершити й увімкнути» асистент почне перевіряти вибрані джерела. Усе тут можна змінити пізніше у вкладці «AI-асистент».', 'Na «Afronden en inschakelen» begint de assistent de gekozen bronnen te controleren. Alles kunt u later wijzigen in het tabblad «AI-assistent».'] as Tweetalig,
  journaal: ['Кожна перевірка, знахідка й дія записується сюди. Скасування правила зупиняє подальші перевірки; видалення запису не скасовує дію.', 'Elke controle, bevinding en actie komt hier. Een regel annuleren stopt verdere controles; een record wissen maakt de actie niet ongedaan.'] as Tweetalig,
  privacy: ['«Відключити» знімає всі дозволи джерела одразу. Підключення самої пошти чи календаря на сайті лишається, асистент лише перестає їх читати.', '«Loskoppelen» trekt alle toestemmingen van de bron meteen in. De koppeling van de mailbox of agenda op de site blijft; de assistent leest ze alleen niet meer.'] as Tweetalig,
  advertenties: ['Асистент дивиться лише на листи-сповіщення від вибраних сайтів у вашій пошті. Що вужчі умови, то менше зайвих карток.', 'De assistent kijkt alleen naar meldingsmails van de gekozen sites in uw mailbox. Hoe nauwer de voorwaarden, hoe minder overbodige kaarten.'] as Tweetalig,
  briefingKaart: ['Брифінг складено з вашого календаря, важливих листів і пропозицій, що чекають. Вимкнути його можна у вкладці «AI-асистент».', 'De briefing komt uit uw agenda, belangrijke e-mails en wachtende voorstellen. Uitzetten kan in het tabblad «AI-assistent».'] as Tweetalig,
};
