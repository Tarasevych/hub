// ПАІ-БРАУЗЕР крок 6 (рішення власника 5): налаштування Chrome, які відкривають API розширень MV3 (chrome.privacy, chrome.contentSettings).
// Нове, бо відсутнє: rg «chrome.privacy|contentSettings» у extension/, shared/, src/, backend/ до цього кроку — нуль збігів.
// Кожне налаштування — окремий дозвіл у наявних ai_grants (capability 'browser.chrome', scope.instellingen = [id]): власник, простір
// (лише приватний слот), строк на вибір людини, кнопка «Стоп», журнал, нове підтвердження входу при видачі й текст ризику «!».
// Розширення має власну копію основних полів (extension/shared.js CHROME_INSTELLINGEN); tests/eenheid/chrome-instellingen-20261210 порівнює.
// Те, чого API Chrome не відкриває, чесно стоїть у NIET_BESTUURBAAR із причиною — без підробних перемикачів.

export type ChromeRecht = 'privacy' | 'contentSettings';
export type ChromeInstelling = {
  id: string;
  /** Шлях у chrome.*; contentSettings — лише для власних сайтів (https://*.tarasevych.com/*). */
  api: string;
  recht: ChromeRecht;
  soort: 'janee' | 'keuze';
  waarden?: readonly string[];
  naam: readonly [string, string];
  uitleg: readonly [string, string];
  /** Текст ризику «!»: що може піти не так, якщо ШІ змінить це налаштування. */
  risico: readonly [string, string];
};

const J = (id: string, api: string, naam: [string, string], uitleg: [string, string], risico: [string, string]): ChromeInstelling =>
  ({ id, api, recht: 'privacy', soort: 'janee', naam, uitleg, risico });
const EIGEN = ['allow', 'block', 'ask'] as const;
const C = (id: string, api: string, waarden: readonly string[], naam: [string, string], uitleg: [string, string], risico: [string, string]): ChromeInstelling =>
  ({ id, api, recht: 'contentSettings', soort: 'keuze', waarden, naam, uitleg, risico });

export const CHROME_INSTELLINGEN: readonly ChromeInstelling[] = Object.freeze([
  J('netwerk.voorspelling', 'privacy.network.networkPredictionEnabled', ['Передбачення мережі', 'Netwerkvoorspelling'],
    ['Chrome заздалегідь з’єднується зі сторінками, які ви, мабуть, відкриєте.', 'Chrome maakt vooraf verbinding met pagina’s die u waarschijnlijk opent.'],
    ['Увімкнення відкриває більше з’єднань до сторонніх сайтів.', 'Aanzetten opent meer verbindingen naar andere sites.']),
  { id: 'netwerk.webrtc', api: 'privacy.network.webRTCIPHandlingPolicy', recht: 'privacy', soort: 'keuze',
    waarden: ['default', 'default_public_and_private_interfaces', 'default_public_interface_only', 'disable_non_proxied_udp'],
    naam: ['Адреси WebRTC', 'WebRTC-adressen'], uitleg: ['Які IP-адреси Chrome показує у відеодзвінках і WebRTC.', 'Welke IP-adressen Chrome toont bij videogesprekken en WebRTC.'],
    risico: ['Найсуворіший режим може зламати відеодзвінки; найвільніший показує сайтам вашу локальну адресу.', 'De strengste stand kan videogesprekken breken; de ruimste toont sites uw lokale adres.'] },
  J('diensten.wachtwoorden', 'privacy.services.passwordSavingEnabled', ['Пропонувати зберегти паролі', 'Wachtwoorden laten opslaan'],
    ['Chrome пропонує зберегти пароль після входу.', 'Chrome biedt aan een wachtwoord op te slaan na het aanmelden.'],
    ['Вимкнення не видаляє збережені паролі; увімкнення зберігає нові паролі в Chrome.', 'Uitzetten wist geen opgeslagen wachtwoorden; aanzetten bewaart nieuwe wachtwoorden in Chrome.']),
  J('diensten.adressen', 'privacy.services.autofillAddressEnabled', ['Автозаповнення адрес', 'Adressen automatisch invullen'],
    ['Chrome заповнює форми збереженими адресами.', 'Chrome vult formulieren in met opgeslagen adressen.'],
    ['Увімкнене автозаповнення може вставити адресу на сторінці, де ви цього не чекали.', 'Aangezet automatisch invullen kan een adres invullen op een pagina waar u dat niet verwachtte.']),
  J('diensten.kaarten', 'privacy.services.autofillCreditCardEnabled', ['Автозаповнення карток', 'Betaalkaarten automatisch invullen'],
    ['Chrome пропонує збережені платіжні картки.', 'Chrome stelt opgeslagen betaalkaarten voor.'],
    ['Платіжні дані: змінюйте лише свідомо.', 'Betaalgegevens: alleen bewust wijzigen.']),
  J('diensten.safebrowsing', 'privacy.services.safeBrowsingEnabled', ['Безпечний перегляд', 'Safe Browsing'],
    ['Chrome попереджає про небезпечні сайти й файли.', 'Chrome waarschuwt voor gevaarlijke sites en bestanden.'],
    ['Вимкнення прибирає попередження про шкідливі сайти — небезпечно.', 'Uitzetten haalt waarschuwingen voor schadelijke sites weg — gevaarlijk.']),
  J('diensten.zoeksuggesties', 'privacy.services.searchSuggestEnabled', ['Підказки пошуку', 'Zoeksuggesties'],
    ['Те, що ви вводите в адресний рядок, іде до пошукової системи для підказок.', 'Wat u in de adresbalk typt, gaat naar de zoekmachine voor suggesties.'],
    ['Увімкнення надсилає набране пошуковій системі.', 'Aanzetten stuurt wat u typt naar de zoekmachine.']),
  J('diensten.vertalen', 'privacy.services.translationServiceEnabled', ['Пропонувати переклад', 'Vertaling aanbieden'],
    ['Chrome пропонує перекласти сторінку іншою мовою.', 'Chrome biedt aan een pagina in een andere taal te vertalen.'],
    ['Переклад через Google надсилає текст сторінки до Google.', 'Vertalen via Google stuurt de tekst van de pagina naar Google.']),
  J('sites.derde-cookies', 'privacy.websites.thirdPartyCookiesAllowed', ['Сторонні файли cookie', 'Cookies van derden'],
    ['Чи можуть інші сайти ставити cookie на сторінках, які ви відкриваєте.', 'Of andere sites cookies mogen zetten op pagina’s die u opent.'],
    ['Дозвіл полегшує стеження між сайтами; заборона може зламати вхід на деяких сайтах.', 'Toestaan maakt volgen tussen sites makkelijker; blokkeren kan aanmelden op sommige sites breken.']),
  J('sites.dnt', 'privacy.websites.doNotTrackEnabled', ['Запит «Не відстежувати»', 'Verzoek «Niet volgen»'],
    ['Chrome просить сайти не стежити за вами.', 'Chrome vraagt sites u niet te volgen.'],
    ['Сайти не зобов’язані виконувати цей запит.', 'Sites hoeven dit verzoek niet op te volgen.']),
  J('sites.hyperlink-audit', 'privacy.websites.hyperlinkAuditingEnabled', ['Сповіщення про кліки (ping)', 'Klikmeldingen (ping)'],
    ['Сайти можуть дізнаватися про натискання посилань.', 'Sites kunnen te weten komen op welke links u klikt.'],
    ['Увімкнення дає сайтам більше даних про ваші кліки.', 'Aanzetten geeft sites meer gegevens over uw klikken.']),
  J('sites.topics', 'privacy.websites.topicsEnabled', ['Теми реклами', 'Advertentieonderwerpen'],
    ['Chrome визначає ваші інтереси для реклами.', 'Chrome bepaalt uw interesses voor advertenties.'],
    ['Увімкнення ділить ваші інтереси з рекламними сайтами.', 'Aanzetten deelt uw interesses met advertentiesites.']),
  J('sites.advertentiemeting', 'privacy.websites.adMeasurementEnabled', ['Вимірювання реклами', 'Advertentiemeting'],
    ['Сайти можуть вимірювати, чи спрацювала реклама.', 'Sites kunnen meten of een advertentie werkte.'],
    ['Увімкнення дає рекламодавцям більше даних.', 'Aanzetten geeft adverteerders meer gegevens.']),
  C('eigen-sites.meldingen', 'contentSettings.notifications', EIGEN, ['Сповіщення від «Мого простору»', 'Meldingen van «Мій простір»'],
    ['Чи можуть сайти *.tarasevych.com показувати сповіщення.', 'Of de sites *.tarasevych.com meldingen mogen tonen.'],
    ['Заборона прибирає й важливі сповіщення безпеки.', 'Blokkeren haalt ook belangrijke veiligheidsmeldingen weg.']),
  C('eigen-sites.popups', 'contentSettings.popups', ['allow', 'block'], ['Спливні вікна «Мого простору»', 'Pop-ups van «Мій простір»'],
    ['Чи можуть сайти *.tarasevych.com відкривати нові вікна.', 'Of de sites *.tarasevych.com nieuwe vensters mogen openen.'],
    ['Заборона може зламати вхід через інші служби.', 'Blokkeren kan aanmelden via andere diensten breken.']),
  C('eigen-sites.locatie', 'contentSettings.location', EIGEN, ['Місцезнаходження для «Мого простору»', 'Locatie voor «Мій простір»'],
    ['Чи можуть сайти *.tarasevych.com знати, де ви.', 'Of de sites *.tarasevych.com mogen weten waar u bent.'],
    ['«Дозволити» дає точне місцезнаходження без запитання.', '«Toestaan» geeft uw exacte locatie zonder vraag.']),
  C('eigen-sites.camera', 'contentSettings.camera', EIGEN, ['Камера для «Мого простору»', 'Camera voor «Мій простір»'],
    ['Чи можуть сайти *.tarasevych.com вмикати камеру.', 'Of de sites *.tarasevych.com de camera mogen aanzetten.'],
    ['«Дозволити» вмикає камеру без запитання.', '«Toestaan» zet de camera aan zonder vraag.']),
  C('eigen-sites.microfoon', 'contentSettings.microphone', EIGEN, ['Мікрофон для «Мого простору»', 'Microfoon voor «Мій простір»'],
    ['Чи можуть сайти *.tarasevych.com вмикати мікрофон.', 'Of de sites *.tarasevych.com de microfoon mogen aanzetten.'],
    ['«Дозволити» вмикає мікрофон без запитання.', '«Toestaan» zet de microfoon aan zonder vraag.']),
]);
export const CHROME_INSTELLING_IDS: readonly string[] = Object.freeze(CHROME_INSTELLINGEN.map((i) => i.id));
export const chromeInstelling = (id: unknown): ChromeInstelling | null => CHROME_INSTELLINGEN.find((i) => i.id === id) ?? null;
export const chromeWaardeGeldig = (i: ChromeInstelling, w: unknown): boolean => (i.soort === 'janee' ? typeof w === 'boolean' : typeof w === 'string' && !!i.waarden?.includes(w));
/** Eerste extensieversie die налаштування Chrome знає. */
export const CHROME_INSTELLINGEN_MIN_EXTENSIE = '0.9.8';

/** Чесно: цього розширення змінити не може — API Chrome цього не відкриває. Без перемикача, лише причина. */
export const NIET_BESTUURBAAR: readonly { id: string; naam: readonly [string, string]; reden: readonly [string, string] }[] = Object.freeze([
  { id: 'chrome-vlaggen', naam: ['Прапорці Chrome (chrome://flags), зокрема вбудований ШІ', 'Chrome-vlaggen (chrome://flags), ook de ingebouwde AI'],
    reden: ['Розширення не має доступу до chrome://flags; змінює лише людина на самому ПК.', 'Een extensie kan niet bij chrome://flags; alleen de mens op de pc zelf.'] },
  { id: 'model-download', naam: ['Завантаження моделі вбудованого ШІ', 'Downloaden van het model van de ingebouwde AI'],
    reden: ['Chrome починає завантаження лише після натискання людини на ПК.', 'Chrome begint het downloaden pas na een klik van de mens op de pc.'] },
  { id: 'synchronisatie', naam: ['Синхронізація й обліковий запис Google', 'Synchronisatie en Google-account'],
    reden: ['Для розширень немає API для цього.', 'Er is geen API voor extensies hiervoor.'] },
  { id: 'zoekmachine', naam: ['Типова пошукова система', 'Standaardzoekmachine'],
    reden: ['Змінюється лише під час встановлення розширення через маніфест, а не командою; ми цього не робимо.', 'Kan alleen bij installatie via het manifest, niet met een opdracht; dat doen wij niet.'] },
  { id: 'startpagina', naam: ['Стартова сторінка', 'Startpagina'],
    reden: ['Так само лише через маніфест під час встановлення; ми цього не робимо.', 'Ook alleen via het manifest bij installatie; dat doen wij niet.'] },
  { id: 'andere-extensies', naam: ['Інші розширення', 'Andere extensies'],
    reden: ['Керування іншими розширеннями потребує права «management»; ми його свідомо не просимо.', 'Andere extensies beheren vraagt het recht «management»; dat vragen wij bewust niet.'] },
  { id: 'beleid', naam: ['Налаштування, задані організацією', 'Instellingen die een organisatie vastlegt'],
    reden: ['Якщо налаштування задано політикою, Chrome не дає його змінити (стан «керує організація»).', 'Staat een instelling vast via beleid, dan laat Chrome het niet wijzigen (stand «beheerd door organisatie»).'] },
]);
