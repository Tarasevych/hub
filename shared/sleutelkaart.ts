// SLKAART-001 (05.12.2026) · Карта ключів: які дані, яким ключем, де лежить ключ, хто може відкрити, як відновити.
// PQC-001 (10.12.2026) · Додано квантову стійкість кожного ключа та запис гібридного постквантового щита.
// Sleutelkaart: welke gegevens, welke sleutel, waar de sleutel ligt, wie kan openen, hoe herstellen.
//
// Лише назви й місця — НІКОЛИ не значення чи будь-що, з чого можна вгадати секрет. Єдине джерело для сторінки
// «Секрети й ключі» → «Карта ключів» і для документа docs/sleutelkaart/КАРТА-КЛЮЧІВ.uk.md.
// Тест tests/eenheid/slkaart-001-20261205.test.ts падає, якщо в коді з'явився ключ шифрування (…_ENCRYPTION_KEY_V1,
// …_SLEUTEL_V1) або «сіль» (…_PEPPER) без рядка в цій карті.
// Alleen namen en plaatsen, nooit waarden. De test faalt als de code een sleutel gebruikt die hier ontbreekt.

export const VLAG_SLEUTELKAART = 'sleutelkaart-v1';

type T2 = readonly [string, string];
/** gebruiker = відкриває лише людина (або її агент із чинним токеном); server = сервер під час роботи; offline = лише у власника поза сервером; handtekening = це підпис, не шифрування; vingerafdruk = лише відбиток (геш), нічого не розшифровує. */
export type SleutelSoort = 'gebruiker' | 'server' | 'offline' | 'handtekening' | 'vingerafdruk';
export type KwantumStand = 'kwantumveilig-symmetrisch' | 'hybride-postkwantum' | 'klassiek-migratie';

export type SleutelkaartRij = {
  id: string;
  soort: SleutelSoort;
  kwantumStand: KwantumStand;
  kwantumToelichting: T2;
  gegevens: T2;
  sleutel: T2;
  waar: T2;
  wieOpent: T2;
  herstel: T2;
  zelfHosten: T2;
  /** Назви змінних середовища (лише назви). */
  envNamen: readonly string[];
  /** Де це в коді або документах. */
  bron: readonly string[];
};

export const SOORT_NAAM: Record<SleutelSoort, T2> = {
  gebruiker: ['Ключ користувача', 'Sleutel van de gebruiker'],
  server: ['Ключ сервера', 'Sleutel van de server'],
  offline: ['Лише у власника, поза сервером', 'Alleen bij de eigenaar, buiten de server'],
  handtekening: ['Підпис, не шифрування', 'Handtekening, geen versleuteling'],
  vingerafdruk: ['Лише відбиток, нічого не розшифровує', 'Alleen vingerafdruk, ontsleutelt niets'],
};

export const KWANTUM_STAND_NAAM: Record<KwantumStand, T2> = {
  'kwantumveilig-symmetrisch': ['Квантово-стійкий (256-біт симетричний)', 'Kwantumbestendig (256-bit symmetrisch)'],
  'hybride-postkwantum': ['Гібридний постквантовий (ML-KEM / ML-DSA)', 'Hybride postkwantum (ML-KEM / ML-DSA)'],
  'klassiek-migratie': ['Класичний (RSA / ECC · у міграції)', 'Klassiek (RSA / ECC · in migratie)'],
};

const ENV: T2 = ['Файл /etc/mijn-ruimte/geheimen.env на сервері (доступний лише службі й root).', 'Bestand /etc/mijn-ruimte/geheimen.env op de server (alleen voor de dienst en root).'];
const ENV_HERSTEL: T2 = ['Зашифрований архів запасної копії сервера (ключ age). Без цього ключа збережені дані цього виду не прочитати.', 'Versleuteld reservearchief van de server (age-sleutel). Zonder deze sleutel zijn de opgeslagen gegevens van dit soort niet te lezen.'];
const ENV_ZELF: T2 = ['Установник створює новий ключ на вашому сервері. Наш ключ ніколи не переноситься.', 'Het installatieprogramma maakt een nieuwe sleutel op uw server. Onze sleutel wordt nooit overgezet.'];
const SERVER_OPENT: T2 = ['Сервер під час роботи; доступ до рядків обмежено правилами бази (RLS) і журналом.', 'De server tijdens het werk; toegang tot rijen beperkt door databaseregels (RLS) en het logboek.'];
const SYM_256_TOELICHTING: T2 = [
  'AES-256-GCM та 256-бітний HMAC дають ≈128 біт стійкості проти алгоритму Ґровера.',
  'AES-256-GCM en 256-bit HMAC behouden circa 128 bit sterkte tegen Grovers algoritme.',
];

const envRij = (id: string, naam: string, gegevens: T2, bron: string[], extra: Partial<SleutelkaartRij> = {}): SleutelkaartRij => ({
  id, soort: 'server',
  kwantumStand: 'kwantumveilig-symmetrisch',
  kwantumToelichting: SYM_256_TOELICHTING,
  gegevens,
  sleutel: [`AES-256-GCM, змінна ${naam} (заміна через _V2)`, `AES-256-GCM, variabele ${naam} (vervangen via _V2)`],
  waar: ENV, wieOpent: SERVER_OPENT, herstel: ENV_HERSTEL, zelfHosten: ENV_ZELF, envNamen: [naam], bron, ...extra,
});

export const SLEUTELKAART: readonly SleutelkaartRij[] = Object.freeze([
  {
    id: 'prive-ruimte', soort: 'gebruiker',
    kwantumStand: 'kwantumveilig-symmetrisch',
    kwantumToelichting: [
      'DEK 256 біт AES-256-GCM та scrypt стійкі; доповнюється гібридною капсулою X25519 + ML-KEM-768.',
      'DEK van 256-bit AES-256-GCM en scrypt zijn sterk; aangevuld met hybride capsule X25519 + ML-KEM-768.',
    ],
    gegevens: ['Особисті дані простору: нотатки, приватні документи, сховище користувача', 'Persoonlijke gegevens van de ruimte: notities, privédocumenten, kluis van de gebruiker'],
    sleutel: ['Окремий ключ даних (32 байти) на кожну пару «людина + простір»', 'Eigen gegevenssleutel (32 bytes) per paar «persoon + ruimte»'],
    waar: ['У базі лише загорнутий: ключем доступу (у пристрої), кодом відновлення або токеном ШІ-з’єднання. Обгортки лише серверним ключем немає.', 'In de database alleen omgeslagen: met de passkey (op het apparaat), de herstelcode of het token van een AI-verbinding. Een omslag met alleen een serversleutel bestaat niet.'],
    wieOpent: ['Лише сам користувач або його агент, поки чинний токен. Адміністратор — ні.', 'Alleen de gebruiker zelf of zijn agent zolang het token geldig is. De beheerder niet.'],
    herstel: ['Код відновлення (показується один раз). Без нього й без ключа доступу дані втрачено — так задумано.', 'Herstelcode (één keer getoond). Zonder die code en zonder passkey zijn de gegevens weg — zo bedoeld.'],
    zelfHosten: ['Ключі доступу прив’язані до домену: при зміні домену дані відкривають кодом відновлення й реєструють нові ключі доступу.', 'Passkeys zijn aan het domein gebonden: bij een ander domein opent u de gegevens met de herstelcode en registreert u nieuwe passkeys.'],
    envNamen: ['SLEUTELKLUIS_SLEUTEL_V1'],
    bron: ['backend/sleutelkluis.ts', 'src/platform/sleutelkluis-client.ts', 'docs/ontwerp/ONTWERP-ACCOUNTS-EN-BEVEILIGING.nl.md'],
  },
  {
    id: 'postkwantum-sleutels', soort: 'gebruiker',
    kwantumStand: 'hybride-postkwantum',
    kwantumToelichting: [
      'Гібридні пари X25519 + ML-KEM-768 (FIPS 203) і Ed25519 + ML-DSA-65 (FIPS 204) захищають від атак «збережи зараз — розшифруй пізніше».',
      'Hybride paren X25519 + ML-KEM-768 (FIPS 203) en Ed25519 + ML-DSA-65 (FIPS 204) beschermen tegen «nu bewaren, later ontsleutelen».',
    ],
    gegevens: ['Постквантові капсули даних та підписані атестати стану безпеки', 'Postkwantum-gegevenscapsules en ondertekende beveiligingsattesten'],
    sleutel: ['Гібридний ключ X25519 + ML-KEM-768 та Ed25519 + ML-DSA-65, приватна частина загорнута AES-256-GCM', 'Hybride sleutel X25519 + ML-KEM-768 en Ed25519 + ML-DSA-65, privédeel verzegeld met AES-256-GCM'],
    waar: ['У таблиці app.postkwantum_sleutels під FORCE RLS (приватні ключі зашифровано серверним ключем сховища).', 'In tabel app.postkwantum_sleutels onder FORCE RLS (privésleutels versleuteld met de kluissleutel).'],
    wieOpent: ['Лише власник облікового запису після підтвердження доступу або підпису атестатів вузла.', 'Alleen de eigenaar van het account na toegangsbevestiging of bij ondertekening van knooppuntattesten.'],
    herstel: ['Ротація створює нову гібридну пару ключів; старі капсули відкриваються відповідним ідентифікатором ключа.', 'Rotatie maakt een nieuw hybride sleutelpaar; oudere capsules openen met hun bijbehorende sleutel-id.'],
    zelfHosten: ['Працює на вбудованому OpenSSL 3.5+ (Node.js 24+/26+) без зовнішніх хмар.', 'Werkt rechtstreeks op ingebouwde OpenSSL 3.5+ (Node.js 24+/26+) zonder externe clouds.'],
    envNamen: ['OWNER_VAULT_ENCRYPTION_KEY_V1'],
    bron: ['backend/postkwantum-beveiliging.ts', 'shared/postkwantum-beveiliging-model.ts'],
  },
  envRij('totp', 'TOTP_ENCRYPTION_KEY_V1', ['Коди двоетапного входу (TOTP); запасний ключ для деяких модулів без власного ключа', 'Codes voor aanmelden in twee stappen (TOTP); terugvalsleutel voor modules zonder eigen sleutel'], ['deploy/GEHEIMEN-REGISTER.nl.md']),
  envRij('google', 'GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1', ['Токени доступу Google (вхід, пошта, календар, диск)', 'Toegangstokens van Google (aanmelden, mail, agenda, schijf)'], ['deploy/GEHEIMEN-REGISTER.nl.md'], { sleutel: ['AES-256-GCM, змінна GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1 (поки «не замінювати»)', 'AES-256-GCM, variabele GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1 (voorlopig «niet vervangen»)'] }),
  envRij('mail-tokens', 'MAIL_TOKEN_ENCRYPTION_KEY_V1', ['Токени поштових служб', 'Tokens van maildiensten'], ['deploy/GEHEIMEN-REGISTER.nl.md'], { sleutel: ['AES-256-GCM, змінна MAIL_TOKEN_ENCRYPTION_KEY_V1 (поки «не замінювати»)', 'AES-256-GCM, variabele MAIL_TOKEN_ENCRYPTION_KEY_V1 (voorlopig «niet vervangen»)'] }),
  envRij('mail-wachtwoorden', 'MAIL_APP_WACHTWOORD_SLEUTEL_V1', ['Паролі застосунків IMAP/SMTP (iCloud, Ukr.net, Yahoo, I.ua)', 'App-wachtwoorden voor IMAP/SMTP (iCloud, Ukr.net, Yahoo, I.ua)'], ['deploy/GEHEIMEN-REGISTER.nl.md']),
  envRij('agenda', 'AGENDA_ABONNEMENT_SLEUTEL_V1', ['Паролі CalDAV-календарів', 'Wachtwoorden van CalDAV-agenda’s'], ['deploy/GEHEIMEN-REGISTER.nl.md']),
  envRij('github', 'GITHUB_KOPPELING_SLEUTEL_V1', ['Токени підключення GitHub', 'Tokens van de GitHub-koppeling'], ['deploy/GEHEIMEN-REGISTER.nl.md']),
  envRij('cloud', 'CLOUD_OAUTH_TOKEN_ENCRYPTION_KEY_V1', ['Токени хмарних сховищ (Google Диск, OneDrive, Dropbox)', 'Tokens van cloudopslag (Google Drive, OneDrive, Dropbox)'], ['backend/cloud-verbinding-m4-routes.ts', 'backend/cloud-m10-looptijd.ts']),
  envRij('agenten', 'AGENT_SLEUTEL_V1', ['Секрети з’єднувачів ШІ-агентів', 'Geheimen van de connectors van AI-agenten'], ['backend/connectors-crypto.ts']),
  envRij('telegram-bots', 'TELEGRAM_AGENT_BOTS_SLEUTEL_V1', ['Токени Telegram-ботів агентів', 'Tokens van de Telegram-bots van agenten'], ['backend/geheugen-agent-bots.ts']),
  envRij('archief', 'AI_ARCHIEF_SLEUTEL_V1', ['Архів діагностики браузера й ШІ', 'Archief van browser- en AI-diagnose'], ['backend/browser-diag-archief.ts']),
  envRij('huis', 'HUIS_ADAPTER_SLEUTEL_V1', ['Секрети підключень розумного дому', 'Geheimen van de koppelingen van het slimme huis'], ['backend/huis-vnext.ts']),
  envRij('ai-bevestiging', 'AI_BEVESTIGING_SLEUTEL_V1', ['Запити ШІ-агентів на підтвердження дій', 'Verzoeken van AI-agenten om acties te bevestigen'], ['backend/ai-bevestiging.ts']),
  envRij('api-webhooks', 'API_WEBHOOK_SLEUTEL_V1', ['Секрети HMAC-вебвикликів /api/v1 (або TOTP_ENCRYPTION_KEY_V1 як запасний)', 'Geheimen van HMAC-webhooks /api/v1 (of TOTP_ENCRYPTION_KEY_V1 als terugval)'], ['backend/ecosysteem-webhooks.ts']),
  envRij('ruimte-binding', 'RUIMTE_BINDING_SLEUTEL_V1', ['Прив’язка сеансу до простору (звичайний чи технічний)', 'Binding van de sessie aan de ruimte (gewoon of technisch)'], ['backend/ruimte-sessie.ts'], {
    sleutel: ['Ключ печатки сервера (HMAC) RUIMTE_BINDING_SLEUTEL_V1; без нього — похідний від TOTP_ENCRYPTION_KEY_V1', 'Zegelsleutel van de server (HMAC) RUIMTE_BINDING_SLEUTEL_V1; zonder deze afgeleid van TOTP_ENCRYPTION_KEY_V1'],
    wieOpent: ['Нічого не ховає: печатка не дає підробити, у якому просторі ви працюєте.', 'Verbergt niets: het zegel voorkomt dat iemand vervalst in welke ruimte u werkt.'],
    herstel: ['Нова печатка лише змує знову вибрати простір; даних не втрачено.', 'Een nieuw zegel laat u alleen opnieuw de ruimte kiezen; er gaan geen gegevens verloren.'],
  }),
  envRij('eigen-domein-pkce', 'EIGEN_DOMEIN_PKCE_SLEUTEL_V1', ['Вхід на власних доменах (тимчасовий запис PKCE)', 'Aanmelden op eigen domeinen (tijdelijk PKCE-gegeven)'], ['backend/eigen-domein-aanmelden.ts'], {
    sleutel: ['Ключ печатки сервера (HMAC) EIGEN_DOMEIN_PKCE_SLEUTEL_V1; без нього — похідний від TOTP_ENCRYPTION_KEY_V1', 'Zegelsleutel van de server (HMAC) EIGEN_DOMEIN_PKCE_SLEUTEL_V1; zonder deze afgeleid van TOTP_ENCRYPTION_KEY_V1'],
    wieOpent: ['Нічого не ховає: печатка не дає підробити незавершений вхід.', 'Verbergt niets: het zegel voorkomt dat een lopende aanmelding wordt vervalst.'],
    herstel: ['Нова печатка лише перериває незавершені входи; їх просто починають знову.', 'Een nieuw zegel breekt alleen lopende aanmeldingen af; die begint u opnieuw.'],
  }),
  envRij('kluis-eigenaar', 'OWNER_VAULT_ENCRYPTION_KEY_V1', ['Сховище секретів власника (GitHub, Telegram, Google, Anthropic, Home Assistant…)', 'Geheimenkluis van de eigenaar (GitHub, Telegram, Google, Anthropic, Home Assistant…)'], ['backend/api-platform-kluis.ts'], {
    sleutel: ['AES-256-GCM, змінна OWNER_VAULT_ENCRYPTION_KEY_V1 (поки «не замінювати»)', 'AES-256-GCM, variabele OWNER_VAULT_ENCRYPTION_KEY_V1 (voorlopig «niet vervangen»)'],
    wieOpent: ['Сервер під час роботи; показ значення людині — лише власнику після підтвердження ключем доступу або кодом, на 30 секунд.', 'De server tijdens het werk; een waarde tonen aan een mens alleen aan de eigenaar na bevestiging met passkey of code, 30 seconden.'],
  }),
  {
    id: 'vingerafdrukken', soort: 'vingerafdruk',
    kwantumStand: 'kwantumveilig-symmetrisch',
    kwantumToelichting: [
      'HMAC-SHA256 та SHA-256 із сіллю захищені від перебору за квантовою моделлю за достатньої ентропії.',
      'HMAC-SHA256 en SHA-256 met peper blijven veilig tegen kwantumaannadering bij voldoende entropie.',
    ],
    gegevens: ['Відбитки IP-адрес у журналі, кодів відновлення, адрес відправників, зображень пошти й локальних посилань для спільного доступу', 'Vingerafdrukken van IP-adressen in het logboek, herstelcodes, afzenderadressen, mailafbeeldingen en lokale deellinks'],
    sleutel: ['«Сіль» (pepper) для гешів; нічого не шифрує й не розшифровує', '«Peper» (pepper) voor hashes; versleutelt en ontsleutelt niets'],
    waar: ENV,
    wieOpent: ['Ніхто: з відбитка не можна отримати початкове значення.', 'Niemand: uit een vingerafdruk is de oorspronkelijke waarde niet terug te halen.'],
    herstel: ['Не замінювати: нова «сіль» робить старі відбитки непорівнянними (для кодів відновлення — потрібні нові коди всім).', 'Niet vervangen: een nieuwe peper maakt oude vingerafdrukken onvergelijkbaar (voor herstelcodes: nieuwe codes voor iedereen nodig).'],
    zelfHosten: ENV_ZELF,
    envNamen: ['AUDIT_IP_PEPPER', 'RECOVERY_CODE_PEPPER', 'AFZENDER_BEELD_PEPPER', 'MAIL_BEELD_PEPPER', 'SESSION_PEPPER'],
    bron: ['deploy/GEHEIMEN-REGISTER.nl.md', 'backend/merk-bron.ts', 'backend/mail-beelden-voorraad.ts', 'backend/bestanden-delen.ts'],
  },
  {
    id: 'reservekopie', soort: 'offline',
    kwantumStand: 'hybride-postkwantum',
    kwantumToelichting: [
      'Скрипти резервного копіювання підтримують гібридний постквантовий ключ age1pq1 (X25519 + ML-KEM-768) в age 1.3+.',
      'Back-upscripts ondersteunen de hybride postkwantumsleutel age1pq1 (X25519 + ML-KEM-768) van age 1.3+.',
    ],
    gegevens: ['Запасні копії: база, файли користувачів, файли й секрети сервера', 'Reservekopieën: database, bestanden van gebruikers, bestanden en geheimen van de server'],
    sleutel: ['Ключ age (класичний або age1pq1 постквантовий): публічна частина шифрує, приватна розшифровує', 'age-sleutel (klassiek of age1pq1 postkwantum): publiek deel versleutelt, privédeel ontsleutelt'],
    waar: ['Публічна частина — на сервері й на ПК. Приватна — лише у власника офлайн (папір або USB окремо від копій).', 'Publiek deel op de server en de pc. Privédeel alleen offline bij de eigenaar (papier of USB, apart van de kopieën).'],
    wieOpent: ['Лише власник. Ні сервер, ні агент копію не відкриють.', 'Alleen de eigenaar. Server noch agent kan een kopie openen.'],
    herstel: ['Втрата приватної частини = старі копії не відкрити. Тримайте дві копії в різних місцях.', 'Verlies van het privédeel = oude kopieën niet te openen. Bewaar twee kopieën op verschillende plaatsen.'],
    zelfHosten: ['Створіть власну пару age (-pq для гібридного ключа); наша сюди не підходить.', 'Maak een eigen age-paar (-pq voor hybride sleutel); het onze hoort hier niet.'],
    envNamen: [],
    bron: ['deploy/SLEUTELS-EN-VERSLEUTELING.nl.md', 'deploy/backup-maken.sh'],
  },
  {
    id: 'uitrol-handtekening', soort: 'handtekening',
    kwantumStand: 'klassiek-migratie',
    kwantumToelichting: [
      'Використовує SSH Ed25519; на рівні атестатів і випускових перевірок додається гібридний підпис Ed25519 + ML-DSA-65.',
      'Gebruikt SSH Ed25519; voor attesten en uitrolcontroles wordt hybride Ed25519 + ML-DSA-65 toegevoegd.',
    ],
    gegevens: ['Архіви випусків сайту', 'Archieven van site-releases'],
    sleutel: ['Ключ підпису SSH ed25519 власника (простір імен mijn-ruimte-uitrol)', 'SSH ed25519-ondertekensleutel van de eigenaar (namespace mijn-ruimte-uitrol)'],
    waar: ['Приватна частина — на ПК власника. Публічна — у /etc/mijn-ruimte/uitrol-ondertekenaars (належить root).', 'Privédeel op de pc van de eigenaar. Publiek deel in /etc/mijn-ruimte/uitrol-ondertekenaars (van root).'],
    wieOpent: ['Нічого не ховає: підпис лише доводить, хто випустив архів.', 'Verbergt niets: de handtekening bewijst alleen wie het archief uitbracht.'],
    herstel: ['Новий ключ + заміна публічної частини на сервері; старий ключ відкликати.', 'Nieuwe sleutel + publiek deel op de server vervangen; de oude intrekken.'],
    zelfHosten: ['На власному сервері вписуєте свій публічний ключ підпису.', 'Op een eigen server zet u uw eigen publieke ondertekensleutel.'],
    envNamen: [],
    bron: ['deploy/uitrol/mijn-ruimte-uitrol.sh', 'deploy/uitrol/maak-uitrolpakket.sh'],
  },
  {
    id: 'goedkeuring-passkey', soort: 'handtekening',
    kwantumStand: 'klassiek-migratie',
    kwantumToelichting: [
      'Пристрої поки видають ES256/EdDSA/RS256; серверне ядро WebAuthn вже приймає постквантові алгоритми ML-DSA (-48/-49/-50).',
      'Apparaten leveren nu ES256/EdDSA/RS256; de serverkern van WebAuthn ondersteunt al ML-DSA (-48/-49/-50).',
    ],
    gegevens: ['Схвалення оновлень сервера', 'Goedkeuring van serverupdates'],
    sleutel: ['Ключ доступу (WebAuthn) власника з правом «Може схвалювати оновлення сервера»', 'Passkey (WebAuthn) van de eigenaar met het recht «Mag serverupdates goedkeuren»'],
    waar: ['Приватна частина — у пристрої (ПК, телефон) і нікуди не виходить. Публічна — у /etc/mijn-ruimte/goedkeur-passkeys.json (root).', 'Privédeel op het apparaat (pc, telefoon), verlaat het nooit. Publiek deel in /etc/mijn-ruimte/goedkeur-passkeys.json (root).'],
    wieOpent: ['Нічого не ховає: підтверджує, що оновлення схвалив саме власник.', 'Verbergt niets: bevestigt dat juist de eigenaar de update goedkeurde.'],
    herstel: ['Другий ключ доступу на іншому пристрої; перший ключ додається через SSH на сервері.', 'Tweede passkey op een ander apparaat; de eerste wordt via SSH op de server toegevoegd.'],
    zelfHosten: ['Ключі доступу прив’язані до домену: на своєму домені реєструєте нові.', 'Passkeys zijn aan het domein gebonden: op uw eigen domein registreert u nieuwe.'],
    envNamen: [],
    bron: ['backend/uitrol-goedkeuring.ts', 'backend/toegangssleutels.ts', 'deploy/goedkeuring/webauthn-kern.mjs'],
  },
  {
    id: 'ssh-toegang', soort: 'handtekening',
    kwantumStand: 'klassiek-migratie',
    kwantumToelichting: [
      'Обмін ключами захищено ML-KEM-768 (mlkem768x25519-sha256) в OpenSSH 10.2; підпис сертифіката — Ed25519 до стандартизації PQC-підписів в OpenSSH.',
      'Sleuteluitwisseling beschermd door ML-KEM-768 (mlkem768x25519-sha256) in OpenSSH 10.2; certificaathandtekening is Ed25519.',
    ],
    gegevens: ['Вхід на сервер через SSH', 'Aanmelden op de server via SSH'],
    sleutel: ['Ваш ключ SSH ed25519 + короткий сертифікат від центру сертифікації сервера', 'Uw SSH ed25519-sleutel + kort certificaat van de certificeringsinstantie van de server'],
    waar: ['Приватна частина — лише на вашому комп’ютері; на сайт вставляється тільки публічний рядок.', 'Privédeel alleen op uw computer; op de site plakt u alleen de publieke regel.'],
    wieOpent: ['Нічого не ховає: сертифікат лише пускає на сервер на короткий час.', 'Verbergt niets: het certificaat geeft alleen kort toegang tot de server.'],
    herstel: ['Новий ключ і новий сертифікат через сайт із підтвердженням ключем доступу.', 'Nieuwe sleutel en nieuw certificaat via de site met bevestiging door passkey.'],
    zelfHosten: ['Установник створює власний центр сертифікації на вашому сервері.', 'Het installatieprogramma maakt een eigen certificeringsinstantie op uw server.'],
    envNamen: [],
    bron: ['backend/ssh-ca-routes.ts', 'deploy/ЦЕНТР-СЕРТИФІКАЦІЇ-БЕЗПЕЧНОЇ-ОБОЛОНКИ.md'],
  },
  {
    id: 'telegram-centrum-sleutel',
    groep: 'geheimen',
    gegevens: ['Ключі власних ботів Центру Telegram (токени BotFather та таємниці вебхуків)', 'Sleutels van eigen bots in het Telegram-centrum (BotFather-tokens en webhookgeheimen)'],
    algoritme: 'AES-256-GCM',
    sleutel: ['TELEGRAM_CENTRUM_SLEUTEL_V1 (окремий ключ Центру Telegram у файлі оточення)', 'TELEGRAM_CENTRUM_SLEUTEL_V1 (aparte sleutel van het Telegram-centrum in het omgevingsbestand)'],
    waar: ['Власний сервер (/etc/mijn-ruimte/mijn-ruimte.env), поза базою й кодом', 'Eigen server (/etc/mijn-ruimte/mijn-ruimte.env), buiten database en code'],
    wieOpent: ['Лише сервер під час виклику API підключеного бота власника або перевірки вебхука.', 'Alleen de server bij een API-aanroep van de gekoppelde bot of webhookcontrole.'],
    herstel: ['У разі втрати ключа збережені токени ботів треба ввести повторно з BotFather.', 'Bij verlies van de sleutel moeten opgeslagen bottokens opnieuw uit BotFather worden ingevoerd.'],
    zelfHosten: ['Установник генерує власний випадковий 32-байтовий ключ під час першого запуску.', 'Het installatieprogramma maakt bij de eerste start een eigen willekeurige 32-byte sleutel aan.'],
    envNamen: ['TELEGRAM_CENTRUM_SLEUTEL_V1'],
    bron: ['backend/telegram-centrum.ts'],
  },
]);

/** Усі назви змінних, які покриває карта (для тесту повноти). */
export const sleutelkaartEnvNamen = (): Set<string> => new Set(SLEUTELKAART.flatMap((r) => r.envNamen));
/** Шаблон назв, які мусять бути в карті: ключі шифрування й «солі». */
export const SLEUTELKAART_PATROON = /\b[A-Z0-9_]+_(?:ENCRYPTION_KEY|SLEUTEL)_V1\b|\b[A-Z0-9_]+_PEPPER\b/g;
