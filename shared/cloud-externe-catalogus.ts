// Реєстр зовнішніх служб розумного простору Mijn Ruimte Cloud (CLOUD-002) — 7 предметних груп і 8 полів прозорого стану.
// Catalogus van externe diensten voor Mijn Ruimte Cloud (CLOUD-002) — 7 vakgroepen en 8 eerlijke statusvelden per dienst.

export type ExterneDienstGroepId =
  | 'opslag'
  | 'mail-communicatie'
  | 'werk-ontwikkeling'
  | 'documenten-kantoor'
  | 'oekraine'
  | 'belgie'
  | 'media-creatief';

export type ExterneVerbindingsWijze =
  | 'oauth'
  | 'webdav'
  | 's3'
  | 'sftp'
  | 'persoonlijke-sleutel'
  | 'imap'
  | 'bot'
  | 'handmatige-invoer';

export type ExterneDienstGereedheid =
  | 'werkt-nu'            // Пряме живе підключення вже працює за перевіркою сервера
  | 'sleutels-of-server'  // Працює одразу після введення ключа користувача у сховищі ключів або налаштувань сервера
  | 'handmatige-invoer';  // Постачальник не надає відкритого мережевого інтерфейсу третім сторонам — працює розумний прийом і розпізнавання документів

export type ExterneDienstRichting = 'lezen' | 'lezen-en-schrijven' | 'invoer-en-herkenning';

export interface ExterneDienstGroepDef {
  id: ExterneDienstGroepId;
  naam: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
}

export const EXTERNE_DIENST_GROEPEN: readonly ExterneDienstGroepDef[] = Object.freeze([
  {
    id: 'opslag',
    naam: { uk: 'Зберігання та файли', nl: 'Opslag en bestanden' },
    beschrijving: {
      uk: 'Хмарні сховища, домашні мережеві сервери, WebDAV, об’єктні сховища та захищені вузли SFTP.',
      nl: 'Cloudopslag, eigen netwerkservers, WebDAV, objectopslag en beveiligde SFTP-servers.',
    },
  },
  {
    id: 'mail-communicatie',
    naam: { uk: 'Пошта та зв’язок', nl: 'E-mail en communicatie' },
    beschrijving: {
      uk: 'Поштові скриньки, вкладення листів та офіційно дозволені канали прийому повідомлень.',
      nl: 'Postvakken, e-mailbijlagen en officieel toegestane berichtkanalen.',
    },
  },
  {
    id: 'werk-ontwikkeling',
    naam: { uk: 'Робота, розробка та спільні проєкти', nl: 'Werk, ontwikkeling en gezamenlijke projecten' },
    beschrijving: {
      uk: 'Сховища коду, дошки завдань, робочі нотатки та командна взаємодія.',
      nl: 'Codeopslagplaatsen, taakborden, werknotities en samenwerking.',
    },
  },
  {
    id: 'documenten-kantoor',
    naam: { uk: 'Документи та офісні засоби', nl: 'Documenten en kantoorhulpmiddelen' },
    beschrijving: {
      uk: 'Текстові документи, таблиці, презентації, документи PDF та перевірка електронних підписів.',
      nl: 'Tekstdocumenten, werkbladen, presentaties, PDF-documenten en handtekeningcontrole.',
    },
  },
  {
    id: 'oekraine',
    naam: { uk: 'Україна: державні, поштові й банківські документи', nl: 'Oekraïne: overheid, post en bankstukken' },
    beschrijving: {
      uk: 'Розумний прийом підписаних документів, банківських виписок, медичних довідок і відстеження відправлень без зберігання банківських паролів.',
      nl: 'Slimme ontvangst van ondertekende stukken, bankafschriften, medische bewijzen en zendingen zonder bankwachtwoorden te bewaren.',
    },
  },
  {
    id: 'belgie',
    naam: { uk: 'Бельгія: установи, банки, медицина та пошта', nl: 'België: overheid, banken, zorg en post' },
    beschrijving: {
      uk: 'Опрацювання офіційних листів, податкових розрахунків, рахунків зі структурованим призначенням OGM та банківських виписок CODA / CAMT.053.',
      nl: 'Verwerking van overheidsbrieven, aanslagbiljetten, facturen met OGM-mededeling en CODA- / CAMT.053-afschriften.',
    },
  },
  {
    id: 'media-creatief',
    naam: { uk: 'Медіа та творчі матеріали', nl: 'Media en creatief materiaal' },
    beschrijving: {
      uk: 'Світлини, цифрові фотонегативи RAW, макети, колекції зображень і скановані аркуші.',
      nl: 'Foto’s, onbewerkte RAW-opnamen, ontwerpen, beeldcollecties en gescande bladen.',
    },
  },
]);

/** Усі 8 обов'язкових полів прозорості стану на кожну зовнішню службу (ORIGINAL_REQUEST §§4, 12). */
export interface CloudExterneDienstDef {
  id: string;
  groep: ExterneDienstGroepId;
  naam: string;
  naamTweetalig: { uk: string; nl: string };
  merk: string; // Канонічний ключ для <MerkLogo id={d.id} naam={d.naam} logo={d.merk} />
  merkSleutel: string;
  site: string;
  /** Жодна служба ніколи не позначається підключеною без живої перевірки сервера. */
  gekoppeldStandaard: false;
  vereistEnv?: readonly string[];
  // 8 обов'язкових полів прозорого стану:
  verbindingsWijze: ExterneVerbindingsWijze; // 1. Спосіб з'єднання
  standaardStatus: ExterneDienstGereedheid;  // 2. Чесний стан готовності
  richting: ExterneDienstRichting;           // 3. Що доступно (читання / запис / прийом і розпізнавання)
  watWerktNu: { uk: string; nl: string };    // 4. Що реально працює просто зараз
  vereistVanGebruiker: { uk: string; nl: string }; // 5. Що потрібно від власника чи користувача
  synchronisatieWijze: { uk: string; nl: string }; // 6. Як саме відбувається обмін даними
  privacyEnOpslag: { uk: string; nl: string };     // 7. Як захищені ключі та дані
  beperkingenEnEerlijkheid: { uk: string; nl: string }; // 8. Чесні технічні чи юридичні межі
}

type InvoerDienst = Omit<CloudExterneDienstDef, 'gekoppeldStandaard' | 'naamTweetalig' | 'merk'> & {
  naamTweetalig?: { uk: string; nl: string };
};

const dienst = (d: InvoerDienst): CloudExterneDienstDef =>
  Object.freeze({
    ...d,
    merk: d.merkSleutel,
    naamTweetalig: d.naamTweetalig ?? { uk: d.naam, nl: d.naam },
    gekoppeldStandaard: false as const,
  });

export const CLOUD_EXTERNE_DIENSTEN: readonly CloudExterneDienstDef[] = Object.freeze([
  // ================================================================ 1. Зберігання та файли (15)
  dienst({
    id: 'google-drive',
    groep: 'opslag',
    naam: 'Google Drive',
    merkSleutel: 'googledrive',
    site: 'https://drive.google.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Перегляд тек, пошук, читання, перейменування, перенесення у власну Хмару та відновлюване вивантаження великих файлів.',
      nl: 'Mappenoverzicht, zoeken, lezen, hernoemen, kopiëren naar eigen Cloud en hervatbare overdracht van grote bestanden.',
    },
    vereistVanGebruiker: {
      uk: 'Офіційне підтвердження доступу до облікового запису Google на сторінці підключень.',
      nl: 'Officiële toestemming voor het Google-account via het verbindingenscherm.',
    },
    synchronisatieWijze: {
      uk: 'Фонова індексація метаданих та потокове передавання вибраних файлів за запитом або правилом.',
      nl: 'Achtergrondindexering van metadata en stromende bestandsoverdracht op verzoek of via een regel.',
    },
    privacyEnOpslag: {
      uk: 'Довгостроковий ключ оновлення зберігається у зашифрованому сховищі ключів окремо для кожного простору.',
      nl: 'De vernieuwingssleutel staat versleuteld in de sleutelkluis, strikt gescheiden per ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Спільні корпоративні диски не перелічуються автоматично без явного доступу.',
      nl: 'Gedeelde bedrijfsschijven worden niet automatisch getoond zonder uitdrukkelijke toegang.',
    },
  }),
  dienst({
    id: 'onedrive',
    groep: 'opslag',
    naam: 'Microsoft OneDrive',
    merkSleutel: 'microsoftonedrive',
    site: 'https://onedrive.live.com',
    vereistEnv: ['ONEDRIVE_CLIENT_ID', 'ONEDRIVE_CLIENT_SECRET'],
    verbindingsWijze: 'oauth',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Перегляд каталогів, безпечний попередній перегляд і перенесення файлів після задання ключів застосунку Microsoft Entra.',
      nl: 'Mappenlijst, veilige voorvertoning en bestandsimport zodra Microsoft Entra-sleutels op de server staan.',
    },
    vereistVanGebruiker: {
      uk: 'Налаштувати облікові ключі застосунку Microsoft Entra на сервері й підтвердити вхід користувача.',
      nl: 'Stel de Microsoft Entra-toepassingssleutels op de server in en bevestig aanmelding.',
    },
    synchronisatieWijze: {
      uk: 'Запит переліку тек і завантаження обраних файлів через офіційний програмний інтерфейс Microsoft Graph.',
      nl: 'Ophalen van mappen en gekozen bestanden via de officiële Microsoft Graph-koppeling.',
    },
    privacyEnOpslag: {
      uk: 'Маркери доступу запечатані в сховищі ключів і не виводяться в журнали.',
      nl: 'Toegangsbewijzen worden verzegeld bewaard en komen nooit in logboeken.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Без налаштованих серверних ключів Microsoft пряме вікно входу чесно недоступне.',
      nl: 'Zonder ingestelde Microsoft-serversleutels is rechtstreeks aanmelden eerlijk uitgeschakeld.',
    },
  }),
  dienst({
    id: 'dropbox',
    groep: 'opslag',
    naam: 'Dropbox',
    merkSleutel: 'dropbox',
    site: 'https://www.dropbox.com',
    vereistEnv: ['CLOUD_DROPBOX_CLIENT_ID', 'CLOUD_DROPBOX_CLIENT_SECRET'],
    verbindingsWijze: 'oauth',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Підключення із захистом обміну коду, перегляд папок і перенесення файлів у власний простір.',
      nl: 'OAuth-koppeling met PKCE, mappenoverzicht en kopiëren naar de eigen opslagruimte.',
    },
    vereistVanGebruiker: {
      uk: 'Задати облікові ключі застосунку Dropbox на сервері та підтвердити доступ.',
      nl: 'Stel de toepassingssleutels voor Dropbox op de server in en geef toestemming.',
    },
    synchronisatieWijze: {
      uk: 'Безпосереднє читання списків і вмісту за запитом користувача без фонового сканування всього диска.',
      nl: 'Rechtstreeks lezen van lijsten en inhoud op verzoek, zonder volledige achtergrondscan.',
    },
    privacyEnOpslag: {
      uk: 'Ключі доступу ізольовані за користувачем і простором під захистом AES-256-GCM.',
      nl: 'Toegangssleutels zijn per gebruiker en ruimte geïsoleerd onder AES-256-GCM.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Потребує попередньої реєстрації застосунку власником сервера в панелі розробника Dropbox.',
      nl: 'Vereist registratie van een toepassing door de servereigenaar bij Dropbox.',
    },
  }),
  dienst({
    id: 'icloud-drive',
    groep: 'opslag',
    naam: 'iCloud Drive',
    merkSleutel: 'icloud',
    site: 'https://www.icloud.com/iclouddrive',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Пряме додавання файлів і тек із системного провідника Apple на комп’ютері, телефоні чи планшеті з повним розпізнаванням.',
      nl: 'Rechtstreeks toevoegen van bestanden en mappen vanuit de Apple-bestandenkiezer met volledige herkenning.',
    },
    vereistVanGebruiker: {
      uk: 'Вибрати файл або теку з iCloud Drive у вікні завантаження чи надіслати через меню поширення на iPhone / iPad.',
      nl: 'Kies een bestand of map uit iCloud Drive in het uploadvenster of deel vanaf iPhone / iPad.',
    },
    synchronisatieWijze: {
      uk: 'Ручне або групове завантаження вибраних матеріалів до зашифрованого простору Mijn Ruimte.',
      nl: 'Handmatige of groepsgewijze overdracht van gekozen stukken naar Mijn Ruimte.',
    },
    privacyEnOpslag: {
      uk: 'Облікові дані Apple ID ніколи не запитуються й не зберігаються на сервері.',
      nl: 'Apple ID-gegevens worden nooit gevraagd en nooit op de server opgeslagen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Компанія Apple не надає відкритого вебпротоколу OAuth для читання чужого iCloud Drive стороннім сайтом.',
      nl: 'Apple biedt geen openbare web-OAuth voor externe websites om iCloud Drive te lezen.',
    },
  }),
  dienst({
    id: 'box',
    groep: 'opslag',
    naam: 'Box',
    merkSleutel: 'box',
    site: 'https://www.box.com',
    vereistEnv: ['CLOUD_BOX_CLIENT_ID', 'CLOUD_BOX_CLIENT_SECRET'],
    verbindingsWijze: 'oauth',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Огляд робочих папок, попередній перегляд і перенесення вибраних документів до власного сховища.',
      nl: 'Mappenweergave, voorvertoning en overdracht van gekozen documenten naar eigen opslag.',
    },
    vereistVanGebruiker: {
      uk: 'Задати облікові ключі застосунку Box у налаштуваннях сервера та авторизувати обліковий запис.',
      nl: 'Stel de toepassingssleutels voor Box op de server in en autoriseer het account.',
    },
    synchronisatieWijze: {
      uk: 'Захищені запити на читання метаданих і завантаження за перевіреним переліком вузлів Box.',
      nl: 'Beveiligde leesverzoeken voor metadata en downloads via gecontroleerde Box-domeinen.',
    },
    privacyEnOpslag: {
      uk: 'Маркери доступу зберігаються лише у зашифрованому вигляді та ніколи не передаються на сторонні перенаправлення.',
      nl: 'Toegangsbewijzen worden versleuteld bewaard en nooit doorgestuurd bij doorverwijzingen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'До налаштування ключів застосунку власником сервера пряме підключення залишається вимкненим.',
      nl: 'Zolang de servereigenaar geen toepassingssleutels instelt, blijft directe koppeling uit.',
    },
  }),
  dienst({
    id: 'mega',
    groep: 'opslag',
    naam: 'MEGA',
    merkSleutel: 'mega',
    site: 'https://mega.io',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом вивантажених із MEGA файлів та архівів із потоковою перевіркою цілісності й шифруванням MRCF1.',
      nl: 'Ontvangst van uit MEGA gedownloade bestanden en archieven met integriteitscontrole en MRCF1-versleuteling.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти потрібні матеріали з клієнта MEGA на пристрій і додати їх у Mijn Ruimte Cloud.',
      nl: 'Bewaar gewenste bestanden vanuit MEGA op uw apparaat en voeg ze toe aan Mijn Ruimte Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Локальне перенесення через захищене поблокове завантаження у власне сховище.',
      nl: 'Lokale overdracht via beveiligde blokgewijze upload naar de eigen opslag.',
    },
    privacyEnOpslag: {
      uk: 'Головний ключ розшифрування MEGA ніколи не передається серверу.',
      nl: 'De hoofdontsleutelingssleutel van MEGA wordt nooit aan de server doorgegeven.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'MEGA застосовує клієнтське шифрування без стандартного відкритого протоколу OAuth для вебсерверів.',
      nl: 'MEGA gebruikt clientversleuteling zonder openbare standaard-OAuth voor webservers.',
    },
  }),
  dienst({
    id: 'pcloud',
    groep: 'opslag',
    naam: 'pCloud',
    merkSleutel: 'pcloud',
    site: 'https://www.pcloud.com',
    vereistEnv: ['CLOUD_PCLOUD_CLIENT_ID', 'CLOUD_PCLOUD_CLIENT_SECRET'],
    verbindingsWijze: 'oauth',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Серверний перехідник для європейського та американського вузлів pCloud із перевіреним білим списком вузлів видачі.',
      nl: 'Serveradapter voor Europese en Amerikaanse pCloud-knooppunten met gecontroleerde downloaddomeinen.',
    },
    vereistVanGebruiker: {
      uk: 'Налаштувати ключі застосунку pCloud на сервері та підтвердити доступ користувача.',
      nl: 'Stel de pCloud-toepassingssleutels op de server in en bevestig de gebruikerstoegang.',
    },
    synchronisatieWijze: {
      uk: 'Запит списку каталогів та імпорт вибраних файлів за вимогою користувача.',
      nl: 'Ophalen van mappenlijst en import van gekozen bestanden op verzoek van de gebruiker.',
    },
    privacyEnOpslag: {
      uk: 'Маркер доступу шифрується й ніколи не додається до зовнішніх посилань мережі доставки вмісту.',
      nl: 'Het toegangsbewijs wordt versleuteld en nooit meegestuurd naar externe inhoudsservers.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Зашифрована клієнтом тека pCloud Crypto не може бути розшифрована на сервері без ключа клієнта.',
      nl: 'De clientversleutelde map pCloud Crypto kan niet op de server worden geopend.',
    },
  }),
  dienst({
    id: 'proton-drive',
    groep: 'opslag',
    naam: 'Proton Drive',
    merkSleutel: 'protondrive',
    site: 'https://proton.me/drive',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом експортованих із Proton Drive документів та архівів із негайним шифруванням під ключем вашого простору.',
      nl: 'Ontvangst van uit Proton Drive geëxporteerde stukken met directe versleuteling onder uw ruimtesleutel.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти файл із Proton Drive на пристрій і перетягнути у вікно Хмари або Центру вхідних.',
      nl: 'Bewaar het bestand vanuit Proton Drive op uw apparaat en sleep het naar Cloud of Postvak In.',
    },
    synchronisatieWijze: {
      uk: 'Пряме завантаження вибраних користувачем файлів без сторонніх посередників.',
      nl: 'Rechtstreekse upload van gekozen bestanden zonder externe tussenpersonen.',
    },
    privacyEnOpslag: {
      uk: 'Пароль та ключі Proton ніколи не передаються до Mijn Ruimte.',
      nl: 'Wachtwoord en sleutels van Proton worden nooit met Mijn Ruimte gedeeld.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Proton Drive має наскрізне шифрування й не надає публічного мережевого інтерфейсу для вебсайтів.',
      nl: 'Proton Drive is eind-tot-eind versleuteld en biedt geen openbare web-API voor derden.',
    },
  }),
  dienst({
    id: 'nextcloud',
    groep: 'opslag',
    naam: 'Nextcloud',
    merkSleutel: 'nextcloud',
    site: 'https://nextcloud.com',
    verbindingsWijze: 'webdav',
    standaardStatus: 'werkt-nu',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Пряме підключення через HTTPS WebDAV, перевірка PROPFIND, огляд тек і перенесення файлів у власне сховище.',
      nl: 'Rechtstreekse HTTPS-WebDAV-koppeling, PROPFIND-controle, mappenoverzicht en bestandsimport.',
    },
    vereistVanGebruiker: {
      uk: 'Вказати адресу сервера Nextcloud (HTTPS), ім’я користувача та окремий пароль застосунку.',
      nl: 'Vul het HTTPS-serveradres van Nextcloud, gebruikersnaam en een apart toepassingswachtwoord in.',
    },
    synchronisatieWijze: {
      uk: 'Живі запити PROPFIND та GET із прив’язкою перевіреної мережевої адреси проти підміни вузла.',
      nl: 'Rechtstreekse PROPFIND- en GET-verzoeken met IP-vastzetting tegen verzoekvervalsing.',
    },
    privacyEnOpslag: {
      uk: 'Пароль застосунку запечатано ключем простору в сховищі ключів (Sleutelkluis).',
      nl: 'Het toepassingswachtwoord staat verzegeld onder de ruimtesleutel in de Sleutelkluis.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Приймаються лише захищені зовнішні адреси HTTPS (приватні та внутрішні адреси блокуються).',
      nl: 'Alleen beveiligde externe HTTPS-adressen zijn toegestaan (interne netwerkadressen worden geweigerd).',
    },
  }),
  dienst({
    id: 'synology-nas',
    groep: 'opslag',
    naam: 'Synology / QNAP NAS',
    naamTweetalig: { uk: 'Мережеве сховище Synology / QNAP NAS', nl: 'Synology / QNAP NAS-netwerkopslag' },
    merkSleutel: 'synology',
    site: 'https://www.synology.com',
    verbindingsWijze: 'webdav',
    standaardStatus: 'werkt-nu',
    richting: 'lezen',
    watWerktNu: {
      uk: 'З’єднання з власним мережевим сховищем за протоколом WebDAV (HTTPS) або захищеним SFTP у Центрі служб.',
      nl: 'Verbinding met eigen netwerkopslag via WebDAV (HTTPS) of beveiligde SFTP in het Dienstencentrum.',
    },
    vereistVanGebruiker: {
      uk: 'Увімкнути HTTPS WebDAV або SFTP на вашому NAS та створити окремий обліковий запис із мінімальними правами.',
      nl: 'Schakel HTTPS-WebDAV of SFTP in op uw NAS en gebruik een account met minimale rechten.',
    },
    synchronisatieWijze: {
      uk: 'Читання списку каталогів та імпорт вибраних файлів у межах вашого ізольованого простору.',
      nl: 'Lezen van mappenlijsten en import van gekozen bestanden binnen uw eigen ruimte.',
    },
    privacyEnOpslag: {
      uk: 'Облікові дані та відбиток ключа вузла зберігаються виключно в зашифрованому сховищі ключів.',
      nl: 'Inloggegevens en vingerafdruk van de hostsleutel staan uitsluitend versleuteld in de Sleutelkluis.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Вузол має бути досяжним із сервера за перевіреним зовнішнім доменним ім’ям або адресою.',
      nl: 'Het opslagapparaat moet bereikbaar zijn via een geldig extern adres.',
    },
  }),
  dienst({
    id: 'webdav-algemeen',
    groep: 'opslag',
    naam: 'WebDAV (HTTPS)',
    naamTweetalig: { uk: 'Універсальний сервер WebDAV (HTTPS)', nl: 'Algemene WebDAV-server (HTTPS)' },
    merkSleutel: 'icoon-database',
    site: 'https://datatracker.ietf.org/doc/html/rfc4918',
    verbindingsWijze: 'webdav',
    standaardStatus: 'werkt-nu',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Підключення будь-якого сумісного сховища ownCloud, Hetzner Storage Box чи іншого сервера WebDAV поверх HTTPS.',
      nl: 'Koppeling van elke compatibele ownCloud-, Hetzner Storage Box- of andere HTTPS-WebDAV-server.',
    },
    vereistVanGebruiker: {
      uk: 'Ввести кореневу адресу HTTPS, шлях каталогу, ім’я користувача й пароль застосунку.',
      nl: 'Voer het HTTPS-adres, mappad, gebruikersnaam en toepassingswachtwoord in.',
    },
    synchronisatieWijze: {
      uk: 'Захищений розбір XML-відповідей PROPFIND без розгортання зовнішніх сутностей та потокове читання файлів.',
      nl: 'Veilige ontleding van PROPFIND-XML zonder externe entiteiten en gecontroleerd lezen van bestanden.',
    },
    privacyEnOpslag: {
      uk: 'Секрет з’єднання захищений ключем простору користувача й недоступний при зачиненому сейфі.',
      nl: 'Het verbindingsgeheim is beschermd door de ruimtesleutel en gesloten zodra de kluis vergrendeld is.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Незашифрований протокол HTTP без TLS свідомо заблоковано з міркувань безпеки.',
      nl: 'Onversleuteld HTTP zonder TLS wordt bewust geweigerd voor uw veiligheid.',
    },
  }),
  dienst({
    id: 's3-opslag',
    groep: 'opslag',
    naam: 'Amazon S3 / S3-сумісне сховище',
    naamTweetalig: { uk: 'Amazon S3 та сумісні об’єктні сховища', nl: 'Amazon S3 en compatibele objectopslag' },
    merkSleutel: 'amazons3',
    site: 'https://aws.amazon.com/s3/',
    verbindingsWijze: 's3',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Підписані запити SigV4 для перегляду сховищ об’єктів і перенесення файлів за ключем читання.',
      nl: 'Met SigV4 ondertekende verzoeken voor het bekijken van buckets en het importeren van objecten.',
    },
    vereistVanGebruiker: {
      uk: 'Надати кінцеву точку HTTPS, назву контейнера об’єктів, регіон та пару ключів доступу з правами лише на читання.',
      nl: 'Geef het HTTPS-eindpunt, bucketnaam, regio en een alleen-lezen sleutelpaar op.',
    },
    synchronisatieWijze: {
      uk: 'Перелік об’єктів ListObjectsV2 та завантаження вибраних ключів у хмарний простір.',
      nl: 'Opvragen via ListObjectsV2 en gecontroleerde overdracht van gekozen objecten.',
    },
    privacyEnOpslag: {
      uk: 'Таємний ключ доступу зберігається у зашифрованому перехіднику під захистом Sleutelkluis.',
      nl: 'De geheime toegangssleutel staat versleuteld in het adapterregister onder de Sleutelkluis.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Рекомендовано використовувати окремий ключ із політикою лише читання для вибраного контейнера.',
      nl: 'Gebruik bij voorkeur een afzonderlijke sleutel met alleen-lezen rechten op één bucket.',
    },
  }),
  dienst({
    id: 'backblaze-b2',
    groep: 'opslag',
    naam: 'Backblaze B2',
    merkSleutel: 'backblaze',
    site: 'https://www.backblaze.com/cloud-storage',
    verbindingsWijze: 's3',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Підключення до S3-сумісного контуру Backblaze B2 за ключем застосунку для огляду та перенесення архівів.',
      nl: 'Koppeling met de S3-compatibele omgeving van Backblaze B2 via een toepassingssleutel.',
    },
    vereistVanGebruiker: {
      uk: 'Створити ключ застосунку Backblaze B2 для потрібного контейнера та вказати регіональну адресу.',
      nl: 'Maak een Backblaze B2-toepassingssleutel voor de gewenste bucket en vul het regio-adres in.',
    },
    synchronisatieWijze: {
      uk: 'Запит списку файлів за префіксом каталогу та безпечне читання об’єктів через HTTPS.',
      nl: 'Ophalen van bestandslijsten op voorvoegsel en veilig lezen via HTTPS.',
    },
    privacyEnOpslag: {
      uk: 'Ключ застосунку ніколи не повертається на клієнт після збереження.',
      nl: 'De toepassingssleutel verlaat de server nooit meer na het opslaan.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Працює через офіційний S3-сумісний інтерфейс Backblaze B2.',
      nl: 'Werkt via de officiële S3-compatibele verbinding van Backblaze B2.',
    },
  }),
  dienst({
    id: 'cloudflare-r2',
    groep: 'opslag',
    naam: 'Cloudflare R2',
    merkSleutel: 'cloudflare',
    site: 'https://www.cloudflare.com/developer-platform/r2/',
    verbindingsWijze: 's3',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Перегляд об’єктів у контейнерах Cloudflare R2 через S3-сумісний протокол SigV4 та імпорт у Mijn Ruimte.',
      nl: 'Overzicht van objecten in Cloudflare R2-buckets via het S3-compatibele SigV4-protocol.',
    },
    vereistVanGebruiker: {
      uk: 'Вказати ідентифікатор облікового запису R2, назву контейнера й обмежений ключ доступу R2.',
      nl: 'Vul het R2-account-id, de bucketnaam en een beperkte R2-toegangssleutel in.',
    },
    synchronisatieWijze: {
      uk: 'Вибіркове читання каталогів та імпорт потрібних матеріалів за командою власника.',
      nl: 'Selectief lezen van mappen en importeren van gekozen bestanden op verzoek.',
    },
    privacyEnOpslag: {
      uk: 'Ключ зберігається в зашифрованому конверті в межах поточного простору користувача.',
      nl: 'De sleutel wordt in een versleutelde envelop binnen de huidige ruimte bewaard.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Керування правилами життєвого циклу самого контейнера Cloudflare виконується в панелі Cloudflare.',
      nl: 'Beheer van bucketregels zelf blijft in het beheerpaneel van Cloudflare.',
    },
  }),
  dienst({
    id: 'sftp-server',
    groep: 'opslag',
    naam: 'SFTP / Власний сервер',
    naamTweetalig: { uk: 'Захищений сервер SFTP (SSH)', nl: 'Beveiligde SFTP-server (SSH)' },
    merkSleutel: 'icoon-terminal',
    site: 'https://www.openssh.com',
    verbindingsWijze: 'sftp',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Збереження підключення з обов’язковою перевіркою відбитка ключа вузла (host key), перегляд віддалених тек та імпорт файлів.',
      nl: 'Koppeling met verplichte controle van de hostsleutelvingerafdruk, mappenlijst en bestandsimport.',
    },
    vereistVanGebruiker: {
      uk: 'Вказати зовнішній вузол, порт, ім’я користувача, очікуваний відбиток ключа сервера та ключ або пароль доступу.',
      nl: 'Geef externe host, poort, gebruikersnaam, verwachte hostsleutelvingerafdruk en inloggeheim op.',
    },
    synchronisatieWijze: {
      uk: 'Пряме з’єднання SFTP за запитом із перевіркою справжності вузла перед передаванням будь-яких даних.',
      nl: 'Rechtstreekse SFTP-sessie op aanvraag met hostverificatie vóór enige gegevensoverdracht.',
    },
    privacyEnOpslag: {
      uk: 'Облікові дані SFTP запечатані в app.cloud_sftp_koppelingen під ключем DEK вашого сховища ключів.',
      nl: 'SFTP-inloggegevens staan verzegeld in app.cloud_sftp_koppelingen onder de DEK van uw Sleutelkluis.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'З’єднання з внутрішніми IP-адресами сервера та вузлами без підтвердженого відбитка ключа блокуються.',
      nl: 'Verbindingen naar interne IP-adressen of hosts zonder bevestigde vingerafdruk worden geweigerd.',
    },
  }),

  // ================================================================ 2. Пошта та зв'язок (10)
  dienst({
    id: 'mijn-ruimte-mail',
    groep: 'mail-communicatie',
    naam: 'Пошта Mijn Ruimte',
    naamTweetalig: { uk: 'Внутрішня Пошта Mijn Ruimte', nl: 'Mijn Ruimte E-mail' },
    merkSleutel: 'internal',
    site: 'https://mail.tarasevych.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Двосторонній міст: збереження вкладень і листів у Хмару або Справу, створення чернетки відповіді з файлом Хмари.',
      nl: 'Tweerichtingsbrug: bijlagen en brieven bewaren in Cloud of Zaak en antwoordconcepten maken met Cloud-bestanden.',
    },
    vereistVanGebruiker: {
      uk: 'Працює одразу в межах вашого облікового запису Mijn Ruimte з урахуванням поділу просторів.',
      nl: 'Werkt direct binnen uw Mijn Ruimte-account met inachtneming van de ruimtescheiding.',
    },
    synchronisatieWijze: {
      uk: 'Пряма внутрішня взаємодія між модулями Пошти, Центру вхідних матеріалів та Справ без зовнішніх посередників.',
      nl: 'Rechtstreekse interne koppeling tussen E-mail, Postvak In en Zaken zonder externe omweg.',
    },
    privacyEnOpslag: {
      uk: 'Повна відповідність межам особистого та технічного просторів користувача.',
      nl: 'Volledige naleving van de scheiding tussen persoonlijke en technische ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Жоден лист не змінюється й не надсилається автоматично без вашої явної дії.',
      nl: 'Geen enkele e-mail wordt gewijzigd of verzonden zonder uw uitdrukkelijke opdracht.',
    },
  }),
  dienst({
    id: 'gmail',
    groep: 'mail-communicatie',
    naam: 'Gmail',
    merkSleutel: 'gmail',
    site: 'https://mail.google.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Прийом вкладень із листів Gmail у власне сховище, додавання до Справ та підготовка чернеток відповідей.',
      nl: 'Import van Gmail-bijlagen in eigen opslag, koppelen aan Zaken en voorbereiden van antwoordconcepten.',
    },
    vereistVanGebruiker: {
      uk: 'Підключити поштову скриньку Google у розділі Пошти або Центрі підключень.',
      nl: 'Koppel uw Google-postvak via E-mail of het Verbindingencentrum.',
    },
    synchronisatieWijze: {
      uk: 'Отримання вкладень і метаданих через офіційний програмний інтерфейс Gmail у межах наданих дозволів.',
      nl: 'Ophalen van bijlagen en metadata via de officiële Gmail-koppeling binnen de verleende rechten.',
    },
    privacyEnOpslag: {
      uk: 'Збережені вкладення одразу шифруються у форматі MRCF1 у вашому просторі.',
      nl: 'Opgeslagen bijlagen worden direct in MRCF1-vorm versleuteld binnen uw ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Перенесення виконується для обраних користувачем або правилом листів без неконтрольованого копіювання всієї пошти.',
      nl: 'Overdracht gebeurt voor door u of uw regels gekozen berichten zonder ongecontroleerde kopie.',
    },
  }),
  dienst({
    id: 'outlook',
    groep: 'mail-communicatie',
    naam: 'Microsoft Outlook / 365',
    merkSleutel: 'microsoftoutlook',
    site: 'https://outlook.office.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Підключення скриньки Outlook через поштовий контур Microsoft 365 або IMAP та збереження вкладень у Хмару.',
      nl: 'Koppeling van een Outlook-postvak via Microsoft 365 of IMAP en opslaan van bijlagen in Cloud.',
    },
    vereistVanGebruiker: {
      uk: 'Під’єднати обліковий запис Microsoft у розділі Пошти (за наявності серверних ключів OAuth).',
      nl: 'Verbind uw Microsoft-account in het onderdeel E-mail (mits OAuth-sleutels aanwezig zijn).',
    },
    synchronisatieWijze: {
      uk: 'Передавання вкладень і листів через єдиний поштовий міст Mijn Ruimte до Хмари та Справ.',
      nl: 'Overdracht van bijlagen en berichten via de e-mailbrug van Mijn Ruimte naar Cloud en Zaken.',
    },
    privacyEnOpslag: {
      uk: 'Вміст листів та вкладень ізольований за обліковим записом і простором.',
      nl: 'Inhoud van brieven en bijlagen blijft geïsoleerd per account en ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Потребує активного підключення скриньки на сторінці Пошти.',
      nl: 'Vereist een actieve postvakkoppeling op de e-mailpagina.',
    },
  }),
  dienst({
    id: 'imap-postvak',
    groep: 'mail-communicatie',
    naam: 'IMAP / SMTP',
    naamTweetalig: { uk: 'Поштова скринька IMAP / SMTP', nl: 'IMAP / SMTP-postvak' },
    merkSleutel: 'icoon-mail',
    site: 'https://datatracker.ietf.org/doc/html/rfc9051',
    verbindingsWijze: 'imap',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Підключення будь-якої стандартної поштової скриньки через TLS IMAP/SMTP у Пошті зі збереженням вкладень у Хмару.',
      nl: 'Koppeling van elk standaardpostvak via TLS-IMAP/SMTP in E-mail met bijlagenopslag in Cloud.',
    },
    vereistVanGebruiker: {
      uk: 'Додати скриньку IMAP з паролем застосунку в налаштуваннях Пошти Mijn Ruimte.',
      nl: 'Voeg het IMAP-postvak met toepassingswachtwoord toe in de e-mailinstellingen.',
    },
    synchronisatieWijze: {
      uk: 'Захищене з’єднання TLS до вашого поштового сервера та передавання вибраних вкладень у Хмару.',
      nl: 'Beveiligde TLS-verbinding met uw mailserver en overdracht van gekozen bijlagen naar Cloud.',
    },
    privacyEnOpslag: {
      uk: 'Пароль IMAP запечатано в app.mail_imap_koppeling під ключем користувача DEK.',
      nl: 'Het IMAP-wachtwoord staat verzegeld in app.mail_imap_koppeling onder de DEK van de gebruiker.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'З’єднання без шифрування TLS не допускаються.',
      nl: 'Onversleutelde verbindingen zonder TLS worden geweigerd.',
    },
  }),
  dienst({
    id: 'proton-mail',
    groep: 'mail-communicatie',
    naam: 'Proton Mail',
    merkSleutel: 'protonmail',
    site: 'https://proton.me/mail',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Імпорт збережених листів .eml та вкладень PDF/зображень із повним розбором заголовків, тексту й реквізитів.',
      nl: 'Import van opgeslagen .eml-berichten en bijlagen met volledige ontleding van koppen, tekst en gegevens.',
    },
    vereistVanGebruiker: {
      uk: 'Експортувати потрібний лист (.eml) або вкладення з Proton Mail та додати у Вхідні матеріали Хмари.',
      nl: 'Exporteer het gewenste .eml-bericht of de bijlage uit Proton Mail naar Postvak In van Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Прямий розбір файлів RFC 822 (.eml) без потреби у фоновому містку на сервері.',
      nl: 'Rechtstreekse ontleding van RFC 822 (.eml)-bestanden zonder serverbrug.',
    },
    privacyEnOpslag: {
      uk: 'Облікові дані Proton Mail не запитуються; імпортовані файли шифруються у вашому просторі.',
      nl: 'Proton Mail-inloggegevens worden niet gevraagd; geïmporteerde stukken worden versleuteld bewaard.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Proton Mail не надає зовнішнього хмарного доступу IMAP без локальної програми Proton Mail Bridge.',
      nl: 'Proton Mail biedt geen directe externe IMAP zonder de lokale toepassing Proton Mail Bridge.',
    },
  }),
  dienst({
    id: 'ukrnet',
    groep: 'mail-communicatie',
    naam: 'UKR.NET',
    merkSleutel: 'ukrnet',
    site: 'https://mail.ukr.net',
    verbindingsWijze: 'imap',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Підключення поштової скриньки @ukr.net за паролем IMAP у Пошті Mijn Ruimte та збереження вкладень і рахунків у Хмару.',
      nl: 'Koppeling van een @ukr.net-postvak via een IMAP-toepassingswachtwoord met bijlagenopslag in Cloud.',
    },
    vereistVanGebruiker: {
      uk: 'Увімкнути доступ IMAP у налаштуваннях скриньки UKR.NET і ввести згенерований пароль для зовнішніх програм.',
      nl: 'Zet IMAP aan in uw UKR.NET-postvak en gebruik het gegenereerde wachtwoord voor externe programma’s.',
    },
    synchronisatieWijze: {
      uk: 'Отримання листів через imap.ukr.net (порт 993, TLS) та перенесення вкладень одним натисканням.',
      nl: 'Ophalen via imap.ukr.net (poort 993, TLS) en bijlagen bewaren met één klik.',
    },
    privacyEnOpslag: {
      uk: 'Пароль зовнішньої програми зберігається у сховищі ключів; основний пароль скриньки не використовується.',
      nl: 'Het app-wachtwoord staat in de Sleutelkluis; uw hoofdwachtwoord wordt nooit gebruikt.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Диск e-Disk від UKR.NET не має публічного API — файли з нього переносяться звичайним завантаженням.',
      nl: 'e-Disk van UKR.NET heeft geen openbare API; bestanden daaruit voegt u via upload toe.',
    },
  }),
  dienst({
    id: 'iua',
    groep: 'mail-communicatie',
    naam: 'I.UA',
    merkSleutel: 'iua',
    site: 'https://mail.i.ua',
    verbindingsWijze: 'imap',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Підключення скриньки I.UA через захищений IMAP (за наявності доступу в тарифному плані скриньки) або прийом листів .eml.',
      nl: 'Koppeling via beveiligde IMAP (indien actief op het I.UA-account) of directe import van .eml-brieven.',
    },
    vereistVanGebruiker: {
      uk: 'Додати параметри IMAP скриньки у розділі Пошти або завантажити збережені вкладення напряму.',
      nl: 'Voeg IMAP-gegevens toe in E-mail of upload opgeslagen bijlagen rechtstreeks.',
    },
    synchronisatieWijze: {
      uk: 'Читання пошти за протоколом TLS IMAP або локальний імпорт файлів.',
      nl: 'Lezen via TLS-IMAP of lokale bestandsimport.',
    },
    privacyEnOpslag: {
      uk: 'Дані з’єднання захищені ключем простору користувача.',
      nl: 'Verbindingsgegevens zijn beveiligd onder de ruimtesleutel van de gebruiker.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'У частини безкоштовних скриньок I.UA зовнішній протокол IMAP може вимагати окремого ввімкнення в налаштуваннях пошти.',
      nl: 'Bij sommige I.UA-postvakken moet externe IMAP eerst in de postvakinstellingen worden aangezet.',
    },
  }),
  dienst({
    id: 'telegram',
    groep: 'mail-communicatie',
    naam: 'Telegram',
    merkSleutel: 'telegram',
    site: 'https://telegram.org',
    verbindingsWijze: 'bot',
    standaardStatus: 'werkt-nu',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прив’язка облікового запису, захищені сповіщення та надходження надісланих через підключеного бота документів до Вхідних.',
      nl: 'Accountkoppeling, beveiligde meldingen en ontvangst van via de gekoppelde bot gestuurde documenten in Postvak In.',
    },
    vereistVanGebruiker: {
      uk: 'Прив’язати свій обліковий запис Telegram у налаштуваннях безпеки або надіслати файл дозволеному боту простору.',
      nl: 'Koppel uw Telegram-account bij de toegangsinstellingen of stuur een document naar de toegestane bot.',
    },
    synchronisatieWijze: {
      uk: 'Офіційний програмний інтерфейс ботів Telegram без доступу до ваших приватних бесід з іншими людьми.',
      nl: 'Officiële Telegram Bot-koppeling zonder inzage in uw privégesprekken met anderen.',
    },
    privacyEnOpslag: {
      uk: 'Особисті сеанси MTProto клієнта користувача не збираються; ключі ботів зашифровані в сховищі.',
      nl: 'Persoonlijke MTProto-sessies worden nooit verzameld; botsleutels staan versleuteld in de kluis.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Бот бачить лише ті матеріали, які ви самі надіслали йому напряму, у межах ліміту розміру Bot API.',
      nl: 'De bot ziet uitsluitend bestanden die u zelf rechtstreeks stuurt, binnen de omvangsgrens van de Bot-API.',
    },
  }),
  dienst({
    id: 'whatsapp',
    groep: 'mail-communicatie',
    naam: 'WhatsApp',
    merkSleutel: 'whatsapp',
    site: 'https://www.whatsapp.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Швидкий прийом документів, квитанцій, світлин та експортованих архівів бесід (.zip/.txt) із телефона чи комп’ютера.',
      nl: 'Snelle ontvangst van documenten, betaalbewijzen, foto’s en geëxporteerde gesprekspakketten (.zip/.txt).',
    },
    vereistVanGebruiker: {
      uk: 'Поділитися отриманим у WhatsApp файлом до Mijn Ruimte Cloud у мобільному оглядачі або перетягнути на комп’ютері.',
      nl: 'Deel een in WhatsApp ontvangen bestand naar Mijn Ruimte Cloud op uw telefoon of sleep het naar het venster.',
    },
    synchronisatieWijze: {
      uk: 'Офіційно дозволене передавання вибраного людиною файла без неофіційних перехоплювачів сеансів.',
      nl: 'Officieel toegestane overdracht van door de gebruiker gekozen bestanden zonder onofficiële sessie-omwegen.',
    },
    privacyEnOpslag: {
      uk: 'Жодного несанкціонованого підключення до особистого облікового запису WhatsApp (що заборонено правилами Meta).',
      nl: 'Geen ongeoorloofde koppeling aan een persoonlijk WhatsApp-account (conform de voorwaarden van Meta).',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Meta надає API лише бізнес-номерам WhatsApp Business Platform, тому для особистих бесід працює чесний імпорт файлів.',
      nl: 'Meta biedt alleen een API voor zakelijke nummers; voor persoonlijke gesprekken werkt eerlijke bestandsimport.',
    },
  }),
  dienst({
    id: 'signal',
    groep: 'mail-communicatie',
    naam: 'Signal',
    merkSleutel: 'signal',
    site: 'https://signal.org',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Збереження отриманих у Signal документів і зображень у зашифрований простір Хмари з розпізнаванням змісту.',
      nl: 'Bewaren van in Signal ontvangen documenten en beelden in de versleutelde Cloud met inhoudsherkenning.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти вкладення зі Signal і додати його у Вхідні матеріали Хмари.',
      nl: 'Sla de bijlage vanuit Signal op en voeg deze toe aan Postvak In van Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Локальне передавання вибраного файла користувачем за захищеним з’єднанням.',
      nl: 'Lokale overdracht van het door de gebruiker gekozen bestand over een beveiligde verbinding.',
    },
    privacyEnOpslag: {
      uk: 'Наскрізне шифрування Signal не порушується жодними сторонніми мостами.',
      nl: 'De eind-tot-eind-versleuteling van Signal blijft volledig onaangetast.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Signal свідомо не має хмарного програмного інтерфейсу для сторонніх вебслужб.',
      nl: 'Signal heeft bewust geen cloud-API voor externe webdiensten.',
    },
  }),

  // ================================================================ 3. Робота, розробка та спільні проєкти (9)
  dienst({
    id: 'github',
    groep: 'werk-ontwikkeling',
    naam: 'GitHub',
    merkSleutel: 'github',
    site: 'https://github.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Двосторонній міст із робочим простором GitHub у Mijn Ruimte: прикріплення сховищ, випусків і файлів до Справ та імпорт у Хмару.',
      nl: 'Tweerichtingsbrug met de GitHub-werkruimte: opslagplaatsen, uitgaven en bestanden koppelen aan Zaken en importeren in Cloud.',
    },
    vereistVanGebruiker: {
      uk: 'Підключити обліковий запис GitHub на сторінці інтеграцій або у розділі Злиття / GitHub.',
      nl: 'Koppel uw GitHub-account via Integraties of het onderdeel Samenvoegingen / GitHub.',
    },
    synchronisatieWijze: {
      uk: 'Офіційний програмний інтерфейс GitHub через ізольоване за простором підключення користувача.',
      nl: 'Officiële GitHub-API via de per ruimte geïsoleerde koppeling van de gebruiker.',
    },
    privacyEnOpslag: {
      uk: 'Маркер доступу GitHub зберігається запечатаним під ключем простору в Sleutelkluis.',
      nl: 'Het GitHub-toegangsbewijs staat verzegeld onder de ruimtesleutel in de Sleutelkluis.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Доступ обмежується лише тими сховищами й областями прав, які явно дозволив власник облікового запису.',
      nl: 'Toegang blijft beperkt tot de opslagplaatsen en rechten die uitdrukkelijk zijn toegestaan.',
    },
  }),
  dienst({
    id: 'gitlab',
    groep: 'werk-ontwikkeling',
    naam: 'GitLab',
    merkSleutel: 'gitlab',
    site: 'https://gitlab.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом архівів проєктів (.zip/.tar.gz), вихідного коду, документації Markdown і додавання посилань на проєкти до Справ.',
      nl: 'Ontvangst van projectarchieven (.zip/.tar.gz), broncode, Markdown-documentatie en koppelingen in Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Завантажити архів випуску або додати посилання на завдання чи запит на злиття GitLab у потрібну Справу.',
      nl: 'Upload een releasearchief of voeg een verwijzing naar een GitLab-onderwerp toe in een Zaak.',
    },
    synchronisatieWijze: {
      uk: 'Імпорт архівів із потоковою перевіркою та збереження структурованих посилань у картці Справи.',
      nl: 'Archiefimport met stromende controle en gestructureerde verwijzingen in het Zaak-dossier.',
    },
    privacyEnOpslag: {
      uk: 'Особисті маркери доступу GitLab не зберігаються у відкритому вигляді; код у Хмарі шифрується MRCF1.',
      nl: 'Er worden geen onversleutelde tokens bewaard; broncode in Cloud wordt versleuteld met MRCF1.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Окремий живий OAuth-клієнт GitLab заплановано; нині працює повноцінна робота з архівами коду й посиланнями Справ.',
      nl: 'Een directe GitLab-OAuth-module staat gepland; archiefwerkbank en Zaak-verwijzingen werken nu direct.',
    },
  }),
  dienst({
    id: 'bitbucket',
    groep: 'werk-ontwikkeling',
    naam: 'Bitbucket',
    merkSleutel: 'bitbucket',
    site: 'https://bitbucket.org',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Перегляд та редагування імпортованих файлів вихідного коду й архівів сховищ у вбудованій оболонці Хмари.',
      nl: 'Bekijken en bewerken van geïmporteerde broncodebestanden en archieven in de Cloud-werkbank.',
    },
    vereistVanGebruiker: {
      uk: 'Додати архів сховища або окремі файли коду до розділу Файли чи відповідної Справи.',
      nl: 'Voeg een opslagplaatsarchief of losse codebestanden toe aan Bestanden of een Zaak.',
    },
    synchronisatieWijze: {
      uk: 'Імпорт файлів і прив’язка зовнішніх адрес сховища до робочих Справ.',
      nl: 'Bestandsimport en koppeling van externe opslagplaatsadressen aan werkzaken.',
    },
    privacyEnOpslag: {
      uk: 'Усі файли коду віддаються як неактивний текст без виконання сценаріїв у вікні переглядача.',
      nl: 'Alle codebestanden worden als niet-uitvoerbare tekst behandeld zonder scriptuitvoering.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Пряма синхронізація гілок Bitbucket через OAuth ще не ввімкнена на сервері.',
      nl: 'Rechtstreekse taksynchronisatie via Bitbucket-OAuth is nog niet op de server geactiveerd.',
    },
  }),
  dienst({
    id: 'notion',
    groep: 'werk-ontwikkeling',
    naam: 'Notion',
    merkSleutel: 'notion',
    site: 'https://www.notion.so',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Повний імпорт експортованих сторінок Notion (.md, .csv, .zip) зі збереженням структури тек і вбудованим редагуванням Markdown.',
      nl: 'Volledige import van geëxporteerde Notion-pagina’s (.md, .csv, .zip) met behoud van mappenboom en Markdown-bewerking.',
    },
    vereistVanGebruiker: {
      uk: 'Експортувати робочий простір або сторінку Notion у форматі Markdown & CSV (.zip) і розпакувати в Хмарі.',
      nl: 'Exporteer uw Notion-pagina als Markdown & CSV (.zip) en pak deze rechtstreeks uit in Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Безпечне розпакування архівів до 2500 елементів з індексацією повнотекстового пошуку.',
      nl: 'Veilig uitpakken van archieven tot 2500 onderdelen met directe zoekindexering.',
    },
    privacyEnOpslag: {
      uk: 'Вміст сторінок зберігається на вашому сервері під вашим ключем простору без сторонніх хмар.',
      nl: 'De pagina-inhoud staat op uw eigen server onder uw ruimtesleutel.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Двосторонній живий обмін із базами Notion через ключ інтеграції не імітується без налаштованого з’єднувача.',
      nl: 'Tweerichtingssynchronisatie met Notion-databases wordt niet nagebootst zonder actieve koppeling.',
    },
  }),
  dienst({
    id: 'trello',
    groep: 'werk-ontwikkeling',
    naam: 'Trello',
    merkSleutel: 'trello',
    site: 'https://trello.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Імпорт експортованих дощок JSON/CSV у Хмару та повноцінна заміна картками власної Дошки й Справ Mijn Ruimte.',
      nl: 'Import van geëxporteerde JSON/CSV-borden in Cloud en directe koppeling met het eigen Taakbord en Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Додати експорт дошки Trello або вести завдання безпосередньо у Справах та Дошці Mijn Ruimte.',
      nl: 'Voeg een Trello-export toe of beheer taken rechtstreeks in Zaken en het Taakbord van Mijn Ruimte.',
    },
    synchronisatieWijze: {
      uk: 'Індексація JSON-експорту для швидкого пошуку за назвами карток і описами.',
      nl: 'Indexering van JSON-exportbestanden voor direct zoeken op kaarttitels en teksten.',
    },
    privacyEnOpslag: {
      uk: 'Усі імпортовані дані залишаються виключно у вашому ізольованому просторі.',
      nl: 'Alle geïmporteerde gegevens blijven uitsluitend binnen uw eigen geïsoleerde ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Пряме зовнішнє підключення API Atlassian Trello не ввімкнене — доступний чесний імпорт і внутрішня Дошка.',
      nl: 'Directe externe Trello-API is niet ingeschakeld; eerlijke import en het eigen Bord werken direct.',
    },
  }),
  dienst({
    id: 'linear',
    groep: 'werk-ontwikkeling',
    naam: 'Linear',
    merkSleutel: 'linear',
    site: 'https://linear.app',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Імпорт вивантажень задач CSV/Markdown та прив’язка зовнішніх посилань задач Linear до робочих Справ.',
      nl: 'Import van CSV/Markdown-taakuitvoer en koppeling van externe Linear-verwijzingen aan Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Прикріпити посилання на задачу до Справи або завантажити таблицю вивантаження CSV.',
      nl: 'Koppel een taakadres aan een Zaak of upload een CSV-exportbestand.',
    },
    synchronisatieWijze: {
      uk: 'Табличний перегляд і пошук по імпортованих списках задач без зовнішніх фонових запитів.',
      nl: 'Tabelweergave en zoeken in geïmporteerde lijsten zonder externe achtergrondverzoeken.',
    },
    privacyEnOpslag: {
      uk: 'Ключі доступу Linear не зберігаються; таблиці шифруються на диску.',
      nl: 'Er worden geen Linear-sleutels bewaard; tabellen worden versleuteld op schijf opgeslagen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Жива GraphQL-синхронізація Linear не активна без окремого серверного модуля.',
      nl: 'Live GraphQL-synchronisatie met Linear is niet actief zonder afzonderlijke servermodule.',
    },
  }),
  dienst({
    id: 'jira',
    groep: 'werk-ontwikkeling',
    naam: 'Jira',
    merkSleutel: 'jira',
    site: 'https://www.atlassian.com/software/jira',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом звітів CSV/XML/PDF із Jira, вкладень задач і групування матеріалів за проєктними Справами.',
      nl: 'Ontvangst van CSV/XML/PDF-rapporten en bijlagen uit Jira met bundeling per projectzaak.',
    },
    vereistVanGebruiker: {
      uk: 'Додати експортовані звіти чи вкладення Jira у Хмару або зберегти сповіщення Jira з Пошти.',
      nl: 'Voeg geëxporteerde rapporten of bijlagen toe of bewaar Jira-meldingen vanuit E-mail.',
    },
    synchronisatieWijze: {
      uk: 'Надходження через поштовий міст або пряме завантаження документів у Справу.',
      nl: 'Aanvoer via de e-mailbrug of rechtstreekse upload van stukken in een Zaak.',
    },
    privacyEnOpslag: {
      uk: 'Корпоративні облікові дані Atlassian не передаються третім сторонам.',
      nl: 'Zakelijke Atlassian-inloggegevens worden niet met derden gedeeld.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Прямий з’єднувач Jira REST API не налаштований на сервері.',
      nl: 'Een directe Jira REST-connector is op dit moment niet op de server ingericht.',
    },
  }),
  dienst({
    id: 'slack',
    groep: 'werk-ontwikkeling',
    naam: 'Slack',
    merkSleutel: 'slack',
    site: 'https://slack.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Імпорт робочих файлів, документів і архівів каналів у Хмару з індексацією вмісту та прив’язкою до Справ.',
      nl: 'Import van werkbestanden, documenten en kanaalarchieven in Cloud met indexering en Zaak-koppeling.',
    },
    vereistVanGebruiker: {
      uk: 'Перетягнути потрібний файл зі Slack у вікно Хмари або Центру вхідних матеріалів.',
      nl: 'Sleep het gewenste bestand vanuit Slack naar het Cloud-venster of Postvak In.',
    },
    synchronisatieWijze: {
      uk: 'Ручне збереження важливих матеріалів без автоматичного читання робочих переписок.',
      nl: 'Handmatig bewaren van belangrijke stukken zonder automatisch meelezen van kanalen.',
    },
    privacyEnOpslag: {
      uk: 'Ключі робочих просторів Slack не вимагаються; збережені файли ізольовані у вашому просторі.',
      nl: 'Werkruimtesleutels van Slack zijn niet vereist; bestanden blijven geïsoleerd in uw ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Бот-з’єднувач Slack не встановлений — працює прозорий прийом файлів.',
      nl: 'Er is geen Slack-bot geïnstalleerd; eerlijke bestandsontvangst werkt direct.',
    },
  }),
  dienst({
    id: 'discord',
    groep: 'werk-ontwikkeling',
    naam: 'Discord',
    merkSleutel: 'discord',
    site: 'https://discord.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Збереження прикріплених матеріалів, зображень та архівів у власне сховище (окремо від входу через Discord в обліковий запис).',
      nl: 'Opslaan van gedeelde bestanden, afbeeldingen en archieven in eigen opslag (los van Discord-aanmelding).',
    },
    vereistVanGebruiker: {
      uk: 'Додати завантажені з Discord матеріали до потрібної теки або Справи.',
      nl: 'Voeg gedownloade materialen uit Discord toe aan de gewenste map of Zaak.',
    },
    synchronisatieWijze: {
      uk: 'Пряме завантаження файлів користувачем із перевіркою типів і безпечною віддачею.',
      nl: 'Rechtstreekse upload door de gebruiker met typecontrole en veilige uitgifte.',
    },
    privacyEnOpslag: {
      uk: 'Вхід через Discord використовує лише мінімальну перевірку особи й ніколи не читає ваші сервери чи повідомлення.',
      nl: 'Aanmelden met Discord gebruikt alleen identiteitscontrole en leest nooit uw servers of berichten.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Читання історії каналів Discord стороннім сайтом без доданого на сервер бота неможливе за правилами Discord.',
      nl: 'Lezen van Discord-kanalen zonder een op die server toegevoegde bot is niet toegestaan door Discord.',
    },
  }),

  // ================================================================ 4. Документи та офісні засоби (8)
  dienst({
    id: 'google-docs',
    groep: 'documenten-kantoor',
    naam: 'Google Docs',
    merkSleutel: 'googledocs',
    site: 'https://docs.google.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Повнотекстовий пошук по підключених документах Google Docs, експорт тексту та імпорт у власний простір Хмари.',
      nl: 'Volledige tekstzoekfunctie in gekoppelde Google Docs, tekstexport en import naar eigen Cloud.',
    },
    vereistVanGebruiker: {
      uk: 'Мати активне підключення Google Drive у поточному просторі.',
      nl: 'Zorg voor een actieve Google Drive-koppeling in de huidige ruimte.',
    },
    synchronisatieWijze: {
      uk: 'Безпечний експорт через офіційний програмний інтерфейс Google Drive для пошуку та збереження копії.',
      nl: 'Veilige export via de officiële Google Drive-API voor zoeken en bewaren van een kopie.',
    },
    privacyEnOpslag: {
      uk: 'Індексується виключно у вашому особистому або технічному пошуковому індексі.',
      nl: 'Wordt uitsluitend geïndexeerd binnen uw eigen persoonlijke of technische zoekindex.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Живе одночасне редагування оригіналу на серверах Google відкривається на боці Google; у Хмарі редагуються власні копії.',
      nl: 'Gelijktijdig bewerken van het Google-origineel verloopt bij Google; in Cloud bewerkt u eigen kopieën.',
    },
  }),
  dienst({
    id: 'google-sheets',
    groep: 'documenten-kantoor',
    naam: 'Google Sheets',
    merkSleutel: 'googlesheets',
    site: 'https://sheets.google.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Індексація клітинок таблиць Google Sheets для пошуку та перегляд і редагування таблиць CSV/XLSX у вбудованій оболонці.',
      nl: 'Indexering van cellen uit Google Sheets en weergave/bewerking van CSV/XLSX in de eigen werkbank.',
    },
    vereistVanGebruiker: {
      uk: 'Підключити обліковий запис Google Drive або завантажити таблицю .xlsx / .csv / .ods.',
      nl: 'Koppel Google Drive of upload een .xlsx-, .csv- of .ods-werkblad.',
    },
    synchronisatieWijze: {
      uk: 'Експорт у табличний вигляд для індексації та перенесення в робочу оболонку Хмари.',
      nl: 'Export naar tabelvorm voor indexering en overdracht naar de Cloud-werkbank.',
    },
    privacyEnOpslag: {
      uk: 'Формули в клітинках екрануються під час експорту для захисту від ін’єкцій табличних формул.',
      nl: 'Formules worden bij export afgeschermd tegen werkbladformule-injectie.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Складні макроси Apps Script на боці сервера Mijn Ruimte ніколи не виконуються.',
      nl: 'Externe Apps Script-macro’s worden op de server van Mijn Ruimte nooit uitgevoerd.',
    },
  }),
  dienst({
    id: 'microsoft-365',
    groep: 'documenten-kantoor',
    naam: 'Microsoft Word / Excel / PowerPoint',
    merkSleutel: 'microsoftonedrive',
    site: 'https://www.microsoft365.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Вбудований перегляд, повнотекстовий витяг і редагування вмісту DOCX, XLSX та CSV у власній оболонці Mijn Ruimte зі збереженням версій.',
      nl: 'Ingebouwde weergave, tekstextractie en bewerking van DOCX, XLSX en CSV in de eigen werkbank met versiebeheer.',
    },
    vereistVanGebruiker: {
      uk: 'Відкрити будь-який файл .docx, .xlsx, .pptx у Хмарі — зовнішня передплата Microsoft 365 не потрібна.',
      nl: 'Open elk .docx-, .xlsx- of .pptx-bestand in Cloud — geen extern Microsoft 365-abonnement nodig.',
    },
    synchronisatieWijze: {
      uk: 'Повністю автономна обробка на власному сервері й у переглядачі в межах чинної політики безпеки вмісту.',
      nl: 'Volledig zelfstandige verwerking op eigen server en in de browser binnen het geldende beveiligingsbeleid.',
    },
    privacyEnOpslag: {
      uk: 'Жоден байт документа не передається на хмарні сервери Microsoft під час читання чи редагування.',
      nl: 'Er gaat geen enkele byte naar Microsoft-servers tijdens lezen of bewerken.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Старі бінарні формати 97–2003 (.doc/.xls/.ppt) підтримуються для зберігання й обміну, а повне редагування працює для сучасних .docx/.xlsx.',
      nl: 'Oude binaire 97–2003-formaten (.doc/.xls/.ppt) worden veilig bewaard; volledige bewerking werkt op .docx/.xlsx.',
    },
  }),
  dienst({
    id: 'libreoffice-odf',
    groep: 'documenten-kantoor',
    naam: 'LibreOffice / OpenDocument',
    merkSleutel: 'libreoffice',
    site: 'https://www.libreoffice.org',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Повна підтримка відкритих форматів .odt, .ods, .odp: витяг тексту для пошуку, перегляд структури та безпечне зберігання версій.',
      nl: 'Volledige ondersteuning voor open formaten .odt, .ods, .odp: zoekextractie, structuurweergave en versiebeheer.',
    },
    vereistVanGebruiker: {
      uk: 'Працює без додаткових налаштувань для всіх завантажених файлів OpenDocument.',
      nl: 'Werkt direct zonder extra instellingen voor alle geüploade OpenDocument-bestanden.',
    },
    synchronisatieWijze: {
      uk: 'Локальний потоковий розбір XML без розгортання зовнішніх DTD-сутностей.',
      nl: 'Lokale stromende XML-ontleding zonder verwerking van externe DTD-entiteiten.',
    },
    privacyEnOpslag: {
      uk: 'Усі документи зберігаються зашифрованими на вашій власній інфраструктурі.',
      nl: 'Alle documenten worden versleuteld op uw eigen infrastructuur opgeslagen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Для попіксельного верстання складних друкованих макетів ODF можна під’єднати сервер Collabora Online (WOPI).',
      nl: 'Voor pixelnauwkeurige drukwerkopmaak kan een eigen Collabora Online (WOPI)-server worden gekoppeld.',
    },
  }),
  dienst({
    id: 'onlyoffice-wopi',
    groep: 'documenten-kantoor',
    naam: 'OnlyOffice / Collabora (WOPI)',
    merkSleutel: 'onlyoffice',
    site: 'https://www.onlyoffice.com',
    vereistEnv: ['CLOUD_WOPI_EDITOR_URL', 'CLOUD_WOPI_SECRET'],
    verbindingsWijze: 'persoonlijke-sleutel',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Вбудована власна оболонка редагування працює вже зараз; додатково готовий чесний міст конфігурації до вашого власного сервера OnlyOffice або Collabora.',
      nl: 'De ingebouwde bewerkingswerkbank werkt direct; daarnaast staat een eerlijke configuratiebrug klaar voor uw eigen OnlyOffice- of Collabora-server.',
    },
    vereistVanGebruiker: {
      uk: 'За потреби розгорнути власний сервер OnlyOffice / Collabora і вказати CLOUD_WOPI_EDITOR_URL та CLOUD_WOPI_SECRET.',
      nl: 'Richt desgewenst een eigen OnlyOffice- of Collabora-server in en stel CLOUD_WOPI_EDITOR_URL en CLOUD_WOPI_SECRET in.',
    },
    synchronisatieWijze: {
      uk: 'Без налаштованого зовнішнього сервера WOPI усі документи надійно відкриваються й редагуються внутрішнім верстатом Mijn Ruimte.',
      nl: 'Zonder externe WOPI-server opent en bewerkt de ingebouwde werkbank van Mijn Ruimte alle stukken lokaal.',
    },
    privacyEnOpslag: {
      uk: 'Жодних підключень до сторонніх демонстраційних серверів редакторів без вашої явної адреси.',
      nl: 'Geen enkele verbinding met externe demoservers zonder een door u ingesteld eigen adres.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Вбудовування зовнішнього вікна редактора у фрейм також вимагатиме дозволу власника у правилах CSP сервера.',
      nl: 'Insluiten van een extern editorvenster vereist tevens goedkeuring van het domein in het CSP-beleid.',
    },
  }),
  dienst({
    id: 'adobe-pdf',
    groep: 'documenten-kantoor',
    naam: 'Документи PDF (перегляд і примітки)',
    naamTweetalig: { uk: 'Робота з документами PDF та сканами', nl: 'PDF-documenten en scans' },
    merkSleutel: 'adobe',
    site: 'https://www.iso.org/standard/75839.html',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Посторінковий перегляд PDF, витяг текстового шару, розпізнавання сканованих сторінок (uk + nl), коментарі до сторінок та вирізання діапазону сторінок.',
      nl: 'Paginaweergave van PDF, tekstextractie, OCR van scans (uk + nl), pagina-opmerkingen en uitsnijden van paginabereiken.',
    },
    vereistVanGebruiker: {
      uk: 'Працює вбудовано для всіх файлів PDF без жодних хмарних служб Adobe.',
      nl: 'Werkt direct ingebouwd voor alle PDF-bestanden zonder externe Adobe-clouddiensten.',
    },
    synchronisatieWijze: {
      uk: 'Локальна обробка через ізольований працівник pdfjs та pdf-lib на вашому сервері.',
      nl: 'Lokale verwerking via een geïsoleerde pdfjs-werker en pdf-lib op uw eigen server.',
    },
    privacyEnOpslag: {
      uk: 'Проміжне сховище оптичного розпізнавання ізольоване за користувачем і простором та стирається разом із файлом.',
      nl: 'De OCR-opslag is strikt per gebruiker en ruimte gescheiden en verdwijnt bij verwijdering.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Захищені паролем зашифровані PDF чесно позначаються як зашифровані без спроб обходу пароля.',
      nl: 'Met een wachtwoord versleutelde PDF-bestanden worden eerlijk gemeld zonder wachtwoordomzeiling.',
    },
  }),
  dienst({
    id: 'canva-documenten',
    groep: 'documenten-kantoor',
    naam: 'Canva (презентації та друк)',
    naamTweetalig: { uk: 'Canva (експортовані макети й презентації)', nl: 'Canva (geëxporteerde ontwerpen en presentaties)' },
    merkSleutel: 'canva',
    site: 'https://www.canva.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом, попередній перегляд і безпечне поширення презентацій PDF/PPTX та графіки PNG/SVG із Canva.',
      nl: 'Ontvangst, voorvertoning en veilig delen van PDF/PPTX-presentaties en PNG/SVG-ontwerpen uit Canva.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти готовий макет із Canva у форматі PDF, PPTX, PNG або SVG та додати до Хмари.',
      nl: 'Download uw ontwerp uit Canva als PDF, PPTX, PNG of SVG en voeg het toe aan Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Зберігання з контролем версій, безпечною нейтралізацією активних тегів у SVG та поширенням за посиланням.',
      nl: 'Opslag met versiebeheer, veilige afhandeling van SVG-bestanden en gecontroleerde deelkoppelingen.',
    },
    privacyEnOpslag: {
      uk: 'Матеріали зберігаються у вашому сховищі без публікації у відкритий доступ.',
      nl: 'Bestanden blijven in uw eigen opslag zonder openbare publicatie.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Внутрішній закритий формат робочого полотна Canva редагується лише на сайті Canva.',
      nl: 'Het interne gesloten canvasformaat van Canva kan alleen op canva.com zelf worden bewerkt.',
    },
  }),
  dienst({
    id: 'kep-asic-ondertekening',
    groep: 'documenten-kantoor',
    naam: 'КЕП / Кваліфікований підпис (.p7s, .asice)',
    naamTweetalig: { uk: 'Кваліфікований електронний підпис (.p7s, .asice)', nl: 'Gekwalificeerde elektronische handtekening (.p7s, .asice)' },
    merkSleutel: 'icoon-slot',
    site: 'https://czo.gov.ua',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом і розпізнавання контейнерів підписаних документів України та ЄС (.p7s, .asice, .sce) з прив’язкою до відповідних Справ.',
      nl: 'Ontvangst en herkenning van ondertekende Oekraïense en Europese containers (.p7s, .asice, .sce) gekoppeld aan Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Завантажити підписаний файл або архів підпису до Хмари — особистий ключ підпису завантажувати НЕ потрібно.',
      nl: 'Upload alleen het ondertekende document — upload NOOIT uw persoonlijke privésleutel.',
    },
    synchronisatieWijze: {
      uk: 'Локальне виявлення підписаної структури та вкладених документів без передавання на зовнішні сервери.',
      nl: 'Lokale herkenning van de handtekeningcontainer en ingesloten stukken zonder externe overdracht.',
    },
    privacyEnOpslag: {
      uk: 'Сканер безпеки спеціально попереджає, якщо користувач випадково намагається поширити файл особистого ключа (.pfx/.jks/.zs2).',
      nl: 'De beveiligingsscanner waarschuwt wanneer iemand per ongeluk een privésleutelbestand probeert te delen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Онлайнова позначка часу кваліфікованого надавача електронних довірчих послуг перевіряється офіційним державним сервісом при юридичному поданні.',
      nl: 'Juridische tijdstempelvalidatie bij een vertrouwensdienstverlener gebeurt bij officiële indiening.',
    },
  }),

  // ================================================================ 5. Україна (8)
  dienst({
    id: 'diia',
    groep: 'oekraine',
    naam: 'Дія (державні документи)',
    naamTweetalig: { uk: 'Дія — електронні державні документи та довідки', nl: 'Diia — Oekraïense overheidsdocumenten en uittreksels' },
    merkSleutel: 'diia',
    site: 'https://diia.gov.ua',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Розумний прийом отриманих із порталу чи застосунку Дія довідок PDF і підписаних файлів .p7s з автоматичним витягненням дат, номерів та віднесенням до категорії «Державні справи».',
      nl: 'Slimme ontvangst van PDF-uittreksels en .p7s-bestanden uit Diia met automatische extractie van datums en nummers onder «Overheid».',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти сформовану в Дії довідку (витяг про місце проживання, довідку ОК-5/ОК-7 тощо) і додати у Хмару.',
      nl: 'Bewaar het in Diia aangemaakte uittreksel als PDF/.p7s en voeg het toe aan Mijn Ruimte Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Офіційно дозволене завантаження власних документів користувачем без жодного втручання у вхід Дія.Підпис.',
      nl: 'Officieel toegestane upload door de burger zelf zonder inmenging in Diia-identificatie.',
    },
    privacyEnOpslag: {
      uk: 'Документи з РНОКПП чи паспортними реквізитами шифруються на диску й отримують захисне попередження перед спільним доступом.',
      nl: 'Stukken met RNOKPP- of paspoortnummers worden versleuteld en krijgen een waarschuwing vóór delen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Державна система Дія не надає відкритого приватного API для довільних домашніх серверів — ми ніколи не імітуємо фіктивний вхід.',
      nl: 'Diia biedt geen openbare API voor particuliere thuisservers; wij bootsen nooit een schijnaanmelding na.',
    },
  }),
  dienst({
    id: 'monobank',
    groep: 'oekraine',
    naam: 'Монобанк',
    naamTweetalig: { uk: 'Монобанк (особиста виписка та квитанції)', nl: 'Monobank (persoonlijk overzicht en kwitanties)' },
    merkSleutel: 'monobank',
    site: 'https://api.monobank.ua',
    verbindingsWijze: 'persoonlijke-sleutel',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Офіційне читання власної виписки за персональним ключем X-Token з api.monobank.ua (лише читання!) та розпізнавання квитанцій PDF/CSV.',
      nl: 'Officieel alleen-lezen overzicht via een persoonlijke X-Token van api.monobank.ua plus herkenning van PDF/CSV-bewijzen.',
    },
    vereistVanGebruiker: {
      uk: 'За бажанням вставити особистий ключ читання з api.monobank.ua у Центрі зовнішніх служб або просто завантажувати квитанції.',
      nl: 'Plak desgewenst uw persoonlijke leestoken van api.monobank.ua in het Dienstencentrum of upload kwitanties.',
    },
    synchronisatieWijze: {
      uk: 'Прямий запит клієнтської інформації з дотриманням офіційного інтервалу опитування Monobank (не частіше 1 разу на 60 секунд).',
      nl: 'Rechtstreeks verzoek met naleving van de officiële Monobank-frequentiegrens (hoogstens eens per 60 seconden).',
    },
    privacyEnOpslag: {
      uk: 'Персональний ключ запечатано в app.cloud_sftp_koppelingen під ключем DEK; паролі чи PIN-коди банку ніколи не запитуються.',
      nl: 'De persoonlijke sleutel staat verzegeld onder uw DEK; bankwachtwoorden of pincodes worden nooit gevraagd.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Офіційний особистий ключ Monobank дає право виключно на перегляд балансу й виписки — проведення платежів неможливе.',
      nl: 'De persoonlijke sleutel van Monobank biedt uitsluitend leesrechten; betalingen uitvoeren kan er niet mee.',
    },
  }),
  dienst({
    id: 'privatbank',
    groep: 'oekraine',
    naam: 'ПриватБанк',
    naamTweetalig: { uk: 'ПриватБанк / Приват24 (виписки й квитанції)', nl: 'PrivatBank / Privat24 (afschriften en betaalbewijzen)' },
    merkSleutel: 'privatbank',
    site: 'https://next.privat24.ua',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Автоматичне розпізнавання квитанцій PDF, виписок CSV/XLSX/XML із Приват24 (суми у UAH/EUR, IBAN UA.., ЄДРПОУ/РНОКПП, дати оплати) та прив’язка до Справ.',
      nl: 'Automatische herkenning van PDF-kwitanties en CSV/XLSX/XML-afschriften uit Privat24 (bedragen, UA-IBAN, datums) voor Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти квитанцію або виписку з Приват24 та додати до Хмари чи надіслати через підключену пошту.',
      nl: 'Bewaar een betaalbewijs of afschrift uit Privat24 en voeg het toe aan Cloud of via e-mail.',
    },
    synchronisatieWijze: {
      uk: 'Безпечний локальний розбір банківських документів без жодного доступу до входу в інтернет-банкінг.',
      nl: 'Veilige lokale documentherkenning zonder enige toegang tot uw internetbankieren.',
    },
    privacyEnOpslag: {
      uk: 'Паролі, коди підтвердження чи дані карток входу Приват24 категорично ніколи не збираються.',
      nl: 'Wachtwoorden, bevestigingscodes of aanmeldgegevens van Privat24 worden nooit gevraagd of bewaard.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Відкритий мерчант-API ПриватБанку призначений лише для рахунків ФОП/підприємств; для фізичних осіб працює розумний прийом виписок.',
      nl: 'De zakelijke API van PrivatBank geldt alleen voor ondernemersrekeningen; voor particulieren werkt slimme afschriftinvoer.',
    },
  }),
  dienst({
    id: 'novaposhta',
    groep: 'oekraine',
    naam: 'Нова пошта',
    naamTweetalig: { uk: 'Нова пошта (накладні та відстеження відправлень)', nl: 'Nova Poshta (vrachtbrieven en zendingen volgen)' },
    merkSleutel: 'novaposhta',
    site: 'https://novaposhta.ua',
    verbindingsWijze: 'persoonlijke-sleutel',
    standaardStatus: 'sleutels-of-server',
    richting: 'lezen',
    watWerktNu: {
      uk: 'Перевірка стану експрес-накладної (ТТН) за особистим ключем API Нової пошти та розпізнавання PDF-маркувань і квитанцій у Справах.',
      nl: 'Statuscontrole van zendingen via een persoonlijke Nova Poshta API-sleutel en herkenning van PDF-verzendbewijzen.',
    },
    vereistVanGebruiker: {
      uk: 'Додати особистий ключ API з кабінету Нової пошти у Центрі служб або завантажити PDF накладної.',
      nl: 'Voeg uw persoonlijke API-sleutel uit het Nova Poshta-portaal toe of upload de PDF-vrachtbrief.',
    },
    synchronisatieWijze: {
      uk: 'Офіційний запит статусу документа за номером накладної та збереження у відповідну Справу.',
      nl: 'Officieel statusverzoek op vrachtbriefnummer en koppeling aan de bijbehorende Zaak.',
    },
    privacyEnOpslag: {
      uk: 'Ключ API зашифровано у сховищі ключів користувача.',
      nl: 'De API-sleutel staat versleuteld in de Sleutelkluis van de gebruiker.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Без персонального ключа API доступне повне розпізнавання завантажених PDF-накладних і чеків.',
      nl: 'Zonder API-sleutel blijft volledige herkenning van geüploade PDF-vrachtbrieven direct beschikbaar.',
    },
  }),
  dienst({
    id: 'ukrposhta',
    groep: 'oekraine',
    naam: 'Укрпошта',
    naamTweetalig: { uk: 'Укрпошта (поштові квитанції та відправлення)', nl: 'Ukrposhta (postbewijzen en zendingen)' },
    merkSleutel: 'ukrposhta',
    site: 'https://www.ukrposhta.ua',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Розпізнавання поштових квитанцій, міжнародних номерів відстеження (S10) та супровідних митних декларацій у Справах.',
      nl: 'Herkenning van verzendbewijzen, internationale S10-volgnummers en douaneverklaringen in Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Додати квитанцію чи супровідний документ Укрпошти до Хмари або Центру вхідних матеріалів.',
      nl: 'Voeg het verzendbewijs of begeleidend document van Ukrposhta toe aan Cloud of Postvak In.',
    },
    synchronisatieWijze: {
      uk: 'Локальний витяг номерів відправлень, дат і сум із документів PDF та світлин чеків.',
      nl: 'Lokale extractie van volgnummers, datums en bedragen uit PDF-stukken en foto’s van bonnen.',
    },
    privacyEnOpslag: {
      uk: 'Адреси одержувачів та відправників залишаються виключно у вашому зашифрованому просторі.',
      nl: 'Adresgegevens blijven uitsluitend binnen uw eigen versleutelde ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'API Укрпошти видається лише за корпоративним договором; для приватних відправлень працює розпізнавання документів.',
      nl: 'De API van Ukrposhta vereist een zakelijk contract; voor particuliere zendingen werkt documentherkenning.',
    },
  }),
  dienst({
    id: 'vchasno',
    groep: 'oekraine',
    naam: 'Вчасно (електронний документообіг)',
    naamTweetalig: { uk: 'Вчасно — підписані акти, рахунки та договори', nl: 'Vchasno — ondertekende akten, facturen en contracten' },
    merkSleutel: 'vchasno',
    site: 'https://vchasno.ua',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом архівів підписаних документів із «Вчасно» (PDF з протоколом підписання + .p7s), витяг контрагента, суми, IBAN та строку оплати.',
      nl: 'Ontvangst van ondertekende documentpakketten uit Vchasno (PDF + .p7s) met extractie van tegenpartij, bedrag, IBAN en vervaldatum.',
    },
    vereistVanGebruiker: {
      uk: 'Завантажити архів підписаного документа або зберегти сповіщення з вкладенням із Пошти.',
      nl: 'Upload het ondertekende documentpakket of bewaar de bijlage vanuit E-mail.',
    },
    synchronisatieWijze: {
      uk: 'Автоматичне групування первинного документа та файлу підпису в єдину робочу Справу.',
      nl: 'Automatische bundeling van brondocument en handtekeningbestand in één Zaak.',
    },
    privacyEnOpslag: {
      uk: 'Договори й акти захищені поблоковим шифруванням на диску сервера.',
      nl: 'Contracten en akten worden blokgewijs versleuteld op de serverschijf bewaard.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Юридичне накладання нового КЕП виконується у вашому засобі підпису або безпосередньо в кабінеті Вчасно.',
      nl: 'Het plaatsen van een nieuwe gekwalificeerde handtekening gebeurt in uw eigen ondertekeningsmiddel.',
    },
  }),
  dienst({
    id: 'helsi-medisch-ua',
    groep: 'oekraine',
    naam: 'Helsi / ЕСОЗ (медичні документи)',
    naamTweetalig: { uk: 'Медичні виписки, рецепти та направлення (ЕСОЗ / Helsi)', nl: 'Medische uittreksels en verwijzingen (Oekraïne)' },
    merkSleutel: 'helsi',
    site: 'https://helsi.me',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Організація медичних висновків, результатів аналізів і електронних направлень у захищеній категорії «Здоров’я» з попередженням при спробі поширення.',
      nl: 'Ordening van medische verslagen, laboratoriumuitslagen en verwijzingen onder «Gezondheid» met deelwaarschuwing.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти PDF медичного висновку чи результатів лабораторії у Хмару або відповідну медичну Справу.',
      nl: 'Voeg de PDF van het medisch verslag of laboratoriumresultaat toe aan Cloud of een medische Zaak.',
    },
    synchronisatieWijze: {
      uk: 'Локальне розпізнавання дат візитів, закладу охорони здоров’я та нагадувань без передавання даних третім особам.',
      nl: 'Lokale herkenning van afspraakdatums en zorginstelling zonder overdracht aan derden.',
    },
    privacyEnOpslag: {
      uk: 'Підвищений рівень чутливості: рекомендовано короткий строк дії посилань, режим «лише перегляд» і пароль.',
      nl: 'Verhoogde gevoeligheid: aanbevolen korte looptijd, alleen-bekijken en wachtwoord bij delen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Електронна система охорони здоров’я України закрита для сторонніх сайтів — медичні файли додає лише сам пацієнт.',
      nl: 'Het Oekraïense zorgsysteem is gesloten voor externe sites; alleen de patiënt zelf voegt stukken toe.',
    },
  }),
  dienst({
    id: 'belasting-ua',
    groep: 'oekraine',
    naam: 'Електронний кабінет платника податків (ДПС)',
    naamTweetalig: { uk: 'Державна податкова служба України (декларації й квитанції)', nl: 'Belastingdienst Oekraïne (aangiften en ontvangstbewijzen)' },
    merkSleutel: 'icoon-journaal',
    site: 'https://cabinet.tax.gov.ua',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом податкових декларацій XML/PDF, квитанцій №1 і №2 та платіжних реквізитів бюджетних рахунків IBAN з контролем строків сплати.',
      nl: 'Ontvangst van XML/PDF-belastingaangiften, ontvangstbewijzen en IBAN-betaalgegevens met termijnbewaking.',
    },
    vereistVanGebruiker: {
      uk: 'Додати вивантажені з кабінету платника податків документи та квитанції до фінансової або податкової Справи.',
      nl: 'Voeg gedownloade aangiften en kwitanties toe aan uw financiële of fiscale Zaak.',
    },
    synchronisatieWijze: {
      uk: 'Детермінований витяг сум, періодів звітності й кінцевих дат подання на вашому сервері.',
      nl: 'Deterministische extractie van bedragen, tijdvakken en uiterste datums op uw eigen server.',
    },
    privacyEnOpslag: {
      uk: 'Ключі КЕП для входу в податковий кабінет ніколи не запитуються й не зберігаються на сервері.',
      nl: 'Aanmeldsleutels voor het belastingportaal worden nooit gevraagd of opgeslagen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Подання підписаної звітності до ДПС здійснюється виключно через офіційний державний кабінет.',
      nl: 'Het formeel indienen van aangiften verloopt uitsluitend via het officiële overheidsportaal.',
    },
  }),

  // ================================================================ 6. Бельгія (8)
  dienst({
    id: 'myebox',
    groep: 'belgie',
    naam: 'My eBox (Belgium.be)',
    naamTweetalig: { uk: 'My eBox — офіційні листи державних установ Бельгії', nl: 'My eBox — officiële overheidsberichten België' },
    merkSleutel: 'myebox',
    site: 'https://myebox.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Розпізнавання офіційних повідомлень PDF із My eBox (федеральні, фламандські, валлонські й брюссельські служби), витяг крайніх строків дії та формування нагадувань.',
      nl: 'Herkenning van officiële PDF-berichten uit My eBox (federaal, Vlaams, Waals, Brussels), vervaldatums en herinneringen.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти отриманий у My eBox документ PDF і перетягнути його у Вхідні матеріали Хмари.',
      nl: 'Download het PDF-bericht uit My eBox en sleep het naar Postvak In van Mijn Ruimte Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Прийом документа + поштовий міст для офіційних сповіщень про нове повідомлення в eBox.',
      nl: 'Documentinvoer gecombineerd met de e-mailbrug voor officiële eBox-notificaties.',
    },
    privacyEnOpslag: {
      uk: 'Бельгійський національний реєстровий номер (Rijksregisternummer) виявляється локально й захищається від випадкового поширення.',
      nl: 'Het Rijksregisternummer wordt lokaal herkend en beschermd tegen onbedoeld delen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Доступ до державної скриньки громадянина My eBox дозволений лише сертифікованим порталам CSAM — ми чесно працюємо без обходу підтвердження особи.',
      nl: 'Rechtstreekse My eBox-toegang is voorbehouden aan door CSAM erkende portalen; wij omzeilen nooit identiteitscontroles.',
    },
  }),
  dienst({
    id: 'myminfin',
    groep: 'belgie',
    naam: 'MyMinfin (FOD Financiën)',
    naamTweetalig: { uk: 'MyMinfin — податкові розрахунки та документи Фінвідомства Бельгії', nl: 'MyMinfin — aanslagbiljetten en fiscale stukken (FOD Financiën)' },
    merkSleutel: 'myminfin',
    site: 'https://www.minfin.fgov.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Автоматичний розбір податкових розрахунків (aanslagbiljet), сум до сплати чи повернення, рахунків IBAN BE.., бельгійського OGM (modulo 97) і кінцевої дати оплати.',
      nl: 'Automatische ontleding van aanslagbiljetten, te betalen of terug te krijgen bedragen, BE-IBAN, OGM (modulo 97) en uiterste betaaldatum.',
    },
    vereistVanGebruiker: {
      uk: 'Завантажити PDF-документ із порталу MyMinfin до Хмари або податкової Справи.',
      nl: 'Upload het PDF-stuk vanuit MyMinfin naar Cloud of uw belastingzaak.',
    },
    synchronisatieWijze: {
      uk: 'Миттєва перевірка контрольного числа структурованого призначення +++XXX/XXXX/XXXXX+++ та створення платежу у Справі.',
      nl: 'Directe modulo-97-controle van de gestructureerde mededeling +++XXX/XXXX/XXXXX+++ en aanmaak van een betaalregel.',
    },
    privacyEnOpslag: {
      uk: 'Податкові документи зберігаються зашифрованими у вашому приватному просторі.',
      nl: 'Fiscale documenten worden versleuteld bewaard in uw persoonlijke ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Вхід до MyMinfin захищений державним шлюзом CSAM / Itsme і ніколи не перехоплюється.',
      nl: 'Aanmelding bij MyMinfin loopt uitsluitend via CSAM / Itsme en wordt nooit onderschept.',
    },
  }),
  dienst({
    id: 'doccle',
    groep: 'belgie',
    naam: 'Doccle',
    naamTweetalig: { uk: 'Doccle — рахунки, зарплатні листки та адміністративні документи', nl: 'Doccle — facturen, loonbrieven en administratie' },
    merkSleutel: 'doccle',
    site: 'https://doccle.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом документів PDF із Doccle з точним витягненням бельгійських реквізитів оплати (IBAN, OGM, сума в євро, граничний строк) і групуванням за установою.',
      nl: 'Ontvangst van Doccle-PDF’s met extractie van IBAN, OGM, bedrag in euro en vervaldatum, gegroepeerd per afzender.',
    },
    vereistVanGebruiker: {
      uk: 'Зберегти документ із Doccle або переслати сповіщення у підключену пошту Mijn Ruimte.',
      nl: 'Bewaar het stuk uit Doccle of laat de melding binnenkomen in uw gekoppelde e-mail.',
    },
    synchronisatieWijze: {
      uk: 'Розпізнавання реквізитів і пропозиція додати рахунок до відповідної життєвої Справи (Житло, Здоров’я, Податки).',
      nl: 'Gegevensherkenning en voorstel tot plaatsing in de juiste Zaak (Wonen, Gezondheid, Belastingen).',
    },
    privacyEnOpslag: {
      uk: 'Облікові дані Doccle не зберігаються на сервері; усі файли зашифровані під вашим ключем.',
      nl: 'Doccle-inloggegevens worden niet op de server bewaard; alle bestanden staan onder uw sleutel.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Doccle не відкриває сторонній OAuth для читання цифрового сейфа користувача іншими сайтами.',
      nl: 'Doccle biedt geen openbare OAuth waarmee externe sites de kluis kunnen uitlezen.',
    },
  }),
  dienst({
    id: 'izimi',
    groep: 'belgie',
    naam: 'Izimi (нотаріальний сейф Бельгії)',
    naamTweetalig: { uk: 'Izimi — нотаріальні акти та особисті правовстановлювальні документи', nl: 'Izimi — notariële akten en persoonlijke bewijsstukken' },
    merkSleutel: 'izimi',
    site: 'https://www.izimi.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Надійне зберігання копій договорів купівлі-продажу, оренди, нотаріальних актів і свідоцтв у Справах із контролем цілісності SHA-256.',
      nl: 'Veilige opslag van koop-, huur- en notariële akten in Zaken met SHA-256-integriteitscontrole.',
    },
    vereistVanGebruiker: {
      uk: 'Додати завантажені з Izimi PDF-акти до відповідної Справи (наприклад, «Житло» або «Родина»).',
      nl: 'Voeg uit Izimi gedownloade PDF-akten toe aan de bijbehorende Zaak (zoals «Wonen» of «Gezin»).',
    },
    synchronisatieWijze: {
      uk: 'Локальна індексація змісту актів для миттєвого пошуку потрібного пункту чи дати.',
      nl: 'Lokale inhoudsindexering om snel artikelen, namen of datums terug te vinden.',
    },
    privacyEnOpslag: {
      uk: 'Захищено ключем DEK простору та попередженням при спробі зовнішнього поширення.',
      nl: 'Beschermd met de DEK-ruimtesleutel en gevoelige-gegevenswaarschuwing bij delen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Нотаріальний сейф Федерації нотаріусів Бельгії працює ізольовано й не має зовнішнього API.',
      nl: 'De notariële kluis van Fednot werkt geïsoleerd en heeft geen externe API.',
    },
  }),
  dienst({
    id: 'itsme-ondertekening',
    groep: 'belgie',
    naam: 'itsme (підписані документи)',
    naamTweetalig: { uk: 'itsme — документи з кваліфікованим електронним підписом ЄС', nl: 'itsme — gekwalificeerd ondertekende EU-documenten' },
    merkSleutel: 'itsme',
    site: 'https://www.itsme-id.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Виявлення цифрових підписів у PDF та контейнерах ASiC-E, підписаних через itsme Sign, зі збереженням незмінного оригіналу.',
      nl: 'Herkenning van digitale handtekeningen in PDF- en ASiC-E-bestanden (itsme Sign) met behoud van het ongewijzigde origineel.',
    },
    vereistVanGebruiker: {
      uk: 'Завантажити підписаний через itsme документ у Хмару — жодних спроб перехоплення чи обходу підтвердження особи в застосунку itsme.',
      nl: 'Upload het ondertekende PDF-bestand — zonder enige omzeiling van de itsme-identiteitscontrole.',
    },
    synchronisatieWijze: {
      uk: 'Перевірка наявності криптографічного словника підпису (/ByteRange, /SubFilter ETSI.CAdES / adbe.pkcs7) локально на сервері.',
      nl: 'Lokale controle op aanwezigheid van cryptografische handtekeningvelden in het document.',
    },
    privacyEnOpslag: {
      uk: 'Оригінал підписаного документа захищений від випадкового перезапису помічником ШІ.',
      nl: 'Het ondertekende origineel is beschermd tegen onbedoeld overschrijven door AI.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Прямий вхід OIDC через itsme вимагає комерційного договору Belgian Mobile ID для юридичної особи; ми чесно зазначаємо це обмеження.',
      nl: 'Directe OIDC-aanmelding met itsme vereist een zakelijk contract bij Belgian Mobile ID; dit melden wij eerlijk.',
    },
  }),
  dienst({
    id: 'belgische-banken',
    groep: 'belgie',
    naam: 'KBC / Belfius / BNP Paribas Fortis / ING',
    naamTweetalig: { uk: 'Бельгійські банки (виписки CODA, CAMT.053 та PDF)', nl: 'Belgische banken (CODA, CAMT.053 en PDF-afschriften)' },
    merkSleutel: 'kbc',
    site: 'https://www.febelfin.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Вбудований розбір бельгійських банківських виписок стандартів CODA (Febelfin), ISO 20022 CAMT.053 XML, CSV та PDF без запиту банківських паролів.',
      nl: 'Ingebouwde ontleding van Belgische CODA-bestanden (Febelfin), ISO 20022 CAMT.053-XML, CSV en PDF zonder bankwachtwoorden.',
    },
    vereistVanGebruiker: {
      uk: 'Експортувати виписку або підтвердження платежу з KBC, Belfius, BNP Paribas Fortis, ING чи Argenta і додати до Хмари.',
      nl: 'Exporteer een rekeninguittreksel of betaalbewijs uit uw bankomgeving en voeg het toe aan Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Автоматичне звіряння оплачених рахунків за сумою, IBAN і структурованим призначенням OGM у Справах.',
      nl: 'Automatische afstemming van betaalde facturen op bedrag, IBAN en OGM-mededeling binnen Zaken.',
    },
    privacyEnOpslag: {
      uk: 'Жодного доступу до банківських карток, пристроїв читання карток (kaartlezer) чи секретів входу.',
      nl: 'Geen enkele toegang tot betaalkaarten, kaartlezers of bankaanmeldgegevens.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Пряме отримання банківських даних PSD2 у ЄС дозволене лише ліцензованим фінансовим установам (AISP).',
      nl: 'Rechtstreekse PSD2-bankkoppeling is in de EU wettelijk voorbehouden aan vergunde instellingen (AISP).',
    },
  }),
  dienst({
    id: 'ziekenfonds-myhealth',
    groep: 'belgie',
    naam: 'CM / Solidaris / Helan / Mijngezondheid.be',
    naamTweetalig: { uk: 'Лікарняні каси Бельгії (CM, Solidaris, Helan) та Mijngezondheid', nl: 'Ziekenfondsen (CM, Solidaris, Helan) en Mijngezondheid.be' },
    merkSleutel: 'cm',
    site: 'https://www.mijngezondheid.belgie.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Розумне розпізнавання листів від CM / взаємного страхування (виплати, довідки про непрацездатність, повернення витрат getuigschrift), витяг дат, сум і вимог у Справу.',
      nl: 'Slimme herkenning van brieven van het ziekenfonds (uitkeringen, attesten, terugbetalingen) met extractie van datums, bedragen en vereisten.',
    },
    vereistVanGebruiker: {
      uk: 'Завантажити лист чи розрахунок від CM / Solidaris / Helan або медичний документ у Хмару.',
      nl: 'Upload de brief of afrekening van CM / Solidaris / Helan in Mijn Ruimte Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Автоматична пропозиція категорії «Здоров’я», пояснення змісту помічником ШІ та нагадування про крайній строк подання документа.',
      nl: 'Automatisch voorstel voor categorie «Gezondheid», heldere AI-uitleg en herinnering voor inlevertermijnen.',
    },
    privacyEnOpslag: {
      uk: 'Медичні матеріали зашифровані під вашим ключем і супроводжуються захистом від необачного поширення.',
      nl: 'Medische stukken staan versleuteld onder uw sleutel met bescherming tegen onbedoeld delen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Державний портал Mijngezondheid.be не надає API стороннім серверам — усі документи додає виключно сам власник.',
      nl: 'Mijngezondheid.be geeft geen toegang aan externe servers; u beheert uw stukken volledig zelf.',
    },
  }),
  dienst({
    id: 'telecom-nuts-be',
    groep: 'belgie',
    naam: 'bpost / Proximus / Telenet / Engie',
    naamTweetalig: { uk: 'Пошта bpost, зв’язок і комунальні рахунки Бельгії', nl: 'bpost, telecom en nutsvoorzieningen België' },
    merkSleutel: 'bpost',
    site: 'https://www.bpost.be',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Розпізнавання рахунків за електроенергію, газ, воду, зв’язок (Proximus, Telenet, VOO, Engie, Luminus) та повідомлень доставки bpost із перевіркою OGM і сум.',
      nl: 'Herkenning van energie-, water- en telecomfacturen (Proximus, Telenet, VOO, Engie, Luminus) en bpost-berichten met OGM-controle.',
    },
    vereistVanGebruiker: {
      uk: 'Зберігати рахунки з електронної пошти одним натисканням або перетягувати файли PDF у Хмару.',
      nl: 'Bewaar facturen met één klik vanuit E-mail of sleep PDF-facturen naar Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Надходження через поштовий міст або пряме завантаження з автоматичною пропозицією додати у Справу «Житло».',
      nl: 'Aanvoer via e-mailbrug of upload met voorstel voor plaatsing in uw Zaak «Wonen».',
    },
    privacyEnOpslag: {
      uk: 'Номери клієнтських особових рахунків та контракти зберігаються лише у вашому просторі.',
      nl: 'Klantnummers en contracten blijven uitsluitend in uw eigen ruimte bewaard.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Без необхідності зберігати паролі від десятків окремих клієнтських кабінетів постачальників.',
      nl: 'Geen noodzaak om wachtwoorden van tientallen afzonderlijke klantportalen op de server te bewaren.',
    },
  }),

  // ================================================================ 7. Медіа та творчі матеріали (6)
  dienst({
    id: 'mijn-ruimte-fotos',
    groep: 'media-creatief',
    naam: 'Фотоархів Mijn Ruimte',
    naamTweetalig: { uk: 'Внутрішні Фотоальбоми та галерея Mijn Ruimte', nl: 'Mijn Ruimte Fotobibliotheek en albums' },
    merkSleutel: 'internal',
    site: 'https://cloud.tarasevych.com/fotos',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Єдиний перегляд галереї, колекцій, метаданих зйомки EXIF, мініатюр та швидке перемикання в режим Галереї без дублювання байтів.',
      nl: 'Gezamenlijke galerijweergave, albums, EXIF-opnamegegevens, miniaturen en directe galerijmodus zonder dubbele opslag.',
    },
    vereistVanGebruiker: {
      uk: 'Доступно одразу у вашому просторі Mijn Ruimte Cloud.',
      nl: 'Direct beschikbaar binnen uw eigen ruimte in Mijn Ruimte Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Спільне сховище файлів із суворим дотриманням розмежування особистого й технічного просторів.',
      nl: 'Gedeelde opslaglaag met strikte scheiding tussen persoonlijke en technische ruimte.',
    },
    privacyEnOpslag: {
      uk: 'Усі нові світлини шифруються на диску у форматі MRCF1.',
      nl: 'Alle nieuwe foto’s worden versleuteld op schijf bewaard in MRCF1-formaat.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Геолокація зі знімків ніколи не публікується назовні без явного поширення оригіналу власником.',
      nl: 'Locatiegegevens uit foto’s worden nooit extern gedeeld tenzij de eigenaar het origineel zelf deelt.',
    },
  }),
  dienst({
    id: 'google-photos',
    groep: 'media-creatief',
    naam: 'Google Photos',
    merkSleutel: 'googlephotos',
    site: 'https://photos.google.com',
    verbindingsWijze: 'oauth',
    standaardStatus: 'werkt-nu',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Офіційне вікно вибору світлин Google (Picker): вибрані вами кадри імпортуються до власного сховища Хмари.',
      nl: 'Officieel Google-keuzevenster (Picker): door u gekozen foto’s worden geïmporteerd in uw eigen Cloud-opslag.',
    },
    vereistVanGebruiker: {
      uk: 'Надати дозвіл вибору світлин Google та відзначити потрібні знімки у вікні Google.',
      nl: 'Geef toestemming voor de Google-kiezer en selecteer de gewenste foto’s.',
    },
    synchronisatieWijze: {
      uk: 'Вибіркове перенесення до 10 обраних елементів за один крок без повного сканування приватної медіатеки.',
      nl: 'Selectieve import van gekozen opnamen zonder volledige toegang tot uw privébibliotheek.',
    },
    privacyEnOpslag: {
      uk: 'Імпортовані копії зберігаються на вашому сервері під вашим контролем.',
      nl: 'Geïmporteerde kopieën staan op uw eigen server onder uw eigen beheer.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'За чинними правилами Google сторонні вебсайти більше не мають доступу до автоматичного читання всієї бібліотеки Google Photos.',
      nl: 'Volgens het huidige Google-beleid mogen externe websites niet meer de hele fotobibliotheek uitlezen.',
    },
  }),
  dienst({
    id: 'camera-raw-import',
    groep: 'media-creatief',
    naam: 'Фотонегативи Camera RAW (DNG, CR2, CR3, NEF, ARW)',
    naamTweetalig: { uk: 'Цифрові фотонегативи RAW та метадані камери', nl: 'Onbewerkte Camera RAW-bestanden en EXIF-gegevens' },
    merkSleutel: 'icoon-api',
    site: 'https://helpx.adobe.com/camera-raw/digital-negative.html',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'lezen-en-schrijven',
    watWerktNu: {
      uk: 'Зберігання цифрових негативів (.dng, .cr2, .cr3, .nef, .arw, .orf, .rw2), витяг вбудованого перегляду JPEG і параметрів зйомки EXIF без пошкодження оригіналу.',
      nl: 'Opslag van RAW-negatieven (.dng, .cr2, .cr3, .nef, .arw, .orf, .rw2) met ingebedde JPEG-voorvertoning en EXIF-uitlezing.',
    },
    vereistVanGebruiker: {
      uk: 'Перетягнути файли з картки пам’яті фотоапарата чи телефона у Хмару.',
      nl: 'Sleep de RAW-bestanden vanaf uw geheugenkaart of toestel naar Cloud.',
    },
    synchronisatieWijze: {
      uk: 'Поблокове завантаження великих файлів із перевіркою контрольної суми SHA-256.',
      nl: 'Blokgewijze upload van grote bestanden met SHA-256-integriteitscontrole.',
    },
    privacyEnOpslag: {
      uk: 'Файли RAW не відправляються на стороннє оптичне розпізнавання тексту й зберігаються побайтово точно.',
      nl: 'RAW-bestanden worden niet naar OCR gestuurd en blijven byte voor byte exact bewaard.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Кольорокорекція сирого сенсорного масиву виконується у спеціалізованому фоторедакторі; у Хмарі працює швидкий вбудований перегляд.',
      nl: 'Kleurontwikkeling van sensordata gebeurt in een fotobewerker; Cloud toont direct de ingesloten voorvertoning.',
    },
  }),
  dienst({
    id: 'figma',
    groep: 'media-creatief',
    naam: 'Figma',
    merkSleutel: 'figma',
    site: 'https://www.figma.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Зберігання макетів SVG, PNG, PDF із безпечним переглядом векторної графіки та прикріпленням посилань на проєкти Figma до Справ.',
      nl: 'Opslag van SVG-, PNG- en PDF-ontwerpen met veilige vectorweergave en koppeling van Figma-adressen in Zaken.',
    },
    vereistVanGebruiker: {
      uk: 'Експортувати аркуші чи значки з Figma або додати посилання на макет у робочу Справу.',
      nl: 'Exporteer schermen of iconen uit Figma of voeg een ontwerpverwijzing toe aan een Zaak.',
    },
    synchronisatieWijze: {
      uk: 'Контроль версій експортованих графічних ресурсів та коментарі за координатами чи версіями.',
      nl: 'Versiebeheer van geëxporteerde ontwerpbestanden met opmerkingen per versie.',
    },
    privacyEnOpslag: {
      uk: 'Файли SVG очищуються при віддачі від виконання вбудованих сценаріїв.',
      nl: 'SVG-bestanden worden veilig aangeboden zonder uitvoering van ingesloten scripts.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Закритий файл .fig зберігається як архівна копія, а інтерактивне редагування вузлів відбувається у Figma.',
      nl: 'Een .fig-bestand wordt veilig als archiefkopie bewaard; live vectorbewerking verloopt in Figma.',
    },
  }),
  dienst({
    id: 'canva',
    groep: 'media-creatief',
    naam: 'Canva Медіа',
    naamTweetalig: { uk: 'Canva — графічні матеріали, банери та відеоролики', nl: 'Canva — beeldmateriaal, banners en video’s' },
    merkSleutel: 'canva',
    site: 'https://www.canva.com',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'handmatige-invoer',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Потокове відтворення відео MP4/MOV, перегляд зображень високої роздільності в режимі Галереї та захищений обмін посиланнями.',
      nl: 'Stromende weergave van MP4/MOV-video, galerijweergave van hoge-resolutiebeelden en beveiligd delen.',
    },
    vereistVanGebruiker: {
      uk: 'Додати готові графічні або відеофайли з Canva до відповідної теки чи проєктної Справи.',
      nl: 'Voeg voltooide beeld- of videobestanden uit Canva toe aan een map of projectzaak.',
    },
    synchronisatieWijze: {
      uk: 'Поблокове читання великих відеофайлів понад 32 МБ без перевантаження пам’яті.',
      nl: 'Blokgewijs lezen van grote videobestanden boven 32 MB zonder geheugenbelasting.',
    },
    privacyEnOpslag: {
      uk: 'Усі медіафайли захищені шифруванням на диску у вашому просторі.',
      nl: 'Alle mediabestanden staan versleuteld op schijf binnen uw eigen ruimte.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Прямий OAuth Canva Connect API не підключений — працює повноцінне медіасховище та галерея.',
      nl: 'Canva Connect OAuth is niet gekoppeld; de eigen mediabibliotheek en galerij werken direct.',
    },
  }),
  dienst({
    id: 'scanner-invoer',
    groep: 'media-creatief',
    naam: 'Сканер та фотографування документів',
    naamTweetalig: { uk: 'Скановані аркуші та знімки документів із камери телефона', nl: 'Gescande documenten en camerascans vanaf telefoon' },
    merkSleutel: 'icoon-journaal',
    site: 'https://cloud.tarasevych.com/postvak-in',
    verbindingsWijze: 'handmatige-invoer',
    standaardStatus: 'werkt-nu',
    richting: 'invoer-en-herkenning',
    watWerktNu: {
      uk: 'Прийом фотографій і сканів паперових листів із телефона чи настільного сканера з оптичним розпізнаванням тексту (українська + нідерландська) та розбором реквізитів.',
      nl: 'Ontvangst van foto’s en scans van papieren brieven met OCR-tekstherkenning (Oekraïens + Nederlands) en gegevensextractie.',
    },
    vereistVanGebruiker: {
      uk: 'Сфотографувати паперовий лист на телефоні у розділі Вхідні / Захопити або перетягнути PDF зі сканера.',
      nl: 'Fotografeer een brief op uw telefoon via Postvak In / Vastleggen of sleep een scanner-PDF binnen.',
    },
    synchronisatieWijze: {
      uk: 'Фонове оптичне розпізнавання у виділеному процесі та автоматична пропозиція категорії, Справи й строку дії.',
      nl: 'Achtergrond-OCR in een geïsoleerd proces met voorstel voor categorie, Zaak en vervaldatum.',
    },
    privacyEnOpslag: {
      uk: 'Розпізнавання виконується локальним рушієм Tesseract на вашому сервері без передавання сканів у сторонні хмари.',
      nl: 'Tekstherkenning draait lokaal via Tesseract op uw server zonder scans naar externe clouds te sturen.',
    },
    beperkingenEnEerlijkheid: {
      uk: 'Якість розпізнавання залежить від чіткості й освітлення знімка; перед збереженням реквізитів користувач бачить прозору пропозицію.',
      nl: 'De herkenningskwaliteit hangt af van de scherpte van de scan; u bevestigt voorgestelde velden altijd zelf.',
    },
  }),
]);

export function externeDienstenPerGroep(groep: ExterneDienstGroepId): CloudExterneDienstDef[] {
  return CLOUD_EXTERNE_DIENSTEN.filter((d) => d.groep === groep);
}

export function vindExterneDienst(id: unknown): CloudExterneDienstDef | undefined {
  const zoek = String(id ?? '').trim().toLowerCase();
  return CLOUD_EXTERNE_DIENSTEN.find((d) => d.id === zoek);
}
