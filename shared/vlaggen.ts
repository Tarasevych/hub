// Feature flags (architectuur 13.10.2026, etap F). Eigen tabel op de eigen server, antwoord in de vorm van OpenFeature (OFREP).
//
// Waarom zo (en niet anders):
//  - Een vlag zet een FUNCTIE aan of uit (wat iemand ziet of kan proberen), NOOIT een recht. Rechten blijven op de server: sessie,
//    rollen, technisch profiel, OPA. tests/eenheid/vlaggen.test.ts controleert dat geen autorisatiemodule deze code importeert.
//    Alternatief «vlag = recht» afgewezen: dan wordt een UI-schakelaar een toegangsbron die niemand als zodanig controleert.
//  - Eigen tabel in plaats van een externe dienst (LaunchDarkly, Unleash Cloud): BYOS — niets verlaat de server.
//  - Antwoord in OFREP-vorm (key, value, reason, variant, metadata): een OpenFeature-provider voor OFREP werkt met
//    baseUrl = https://<host>/api, zonder eigen SDK.
//  - Procent-uitrol per gebruiker met een vaste emmer (FNV-1a van sleutel + gebruiker): dezelfde persoon ziet bij 30 % altijd
//    hetzelfde, en verhogen naar 40 % neemt niemand iets af die het al had.
//  - Testers (recht flags.test) zetten een vlag alleen VOOR ZICHZELF en alleen tot het einde van hun technisch profiel.
import type { HelpLagen } from './tech-rollen';

export const SLEUTEL_RE = /^[a-z][a-z0-9-]{2,40}$/;
export const MAX_GEBRUIKERS = 200;

export type Vlag = {
  sleutel: string; omschrijving: string;
  /** Hoofdschakelaar: uit = voor iedereen uit (behalve een tester die het voor zichzelf test). */
  aan: boolean;
  /** Waarde voor wie niet in de lijst of de procent-uitrol valt. */
  standaard: boolean;
  /** 0 = geen uitrol; 1..100 = dit deel van de gebruikers krijgt «aan». */
  percentage: number;
  /** Gebruikers (id) die de vlag altijd aan hebben. */
  gebruikers: string[];
};

export type Reden = 'STATIC' | 'TARGETING_MATCH' | 'SPLIT' | 'DISABLED' | 'ERROR';
export type Uitkomst = {
  key: string; value: boolean; variant: 'aan' | 'uit'; reason: Reden;
  errorCode?: 'FLAG_NOT_FOUND';
  metadata?: { test?: boolean };
};

/** Vaste emmer 0..99 per (sleutel, gebruiker): FNV-1a 32-bit. Zelfde invoer = zelfde emmer, in de browser en op de server. */
export function emmer(sleutel: string, userId: string): number {
  let h = 0x811c9dc5;
  const s = `${sleutel}:${userId}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h % 100;
}

const uit = (key: string, value: boolean, reason: Reden, extra: Partial<Uitkomst> = {}): Uitkomst =>
  ({ key, value, variant: value ? 'aan' : 'uit', reason, ...extra });

/**
 * Waarde van één vlag voor één gebruiker. Volgorde:
 *  1. vlag bestaat niet          → false, ERROR / FLAG_NOT_FOUND (code die naar een oude vlag vraagt blijft werken: «uit»);
 *  2. eigen test van de tester   → die waarde, TARGETING_MATCH, metadata.test (ook als de hoofdschakelaar uit staat);
 *  3. hoofdschakelaar uit        → false, DISABLED;
 *  4. gebruiker in de lijst      → true, TARGETING_MATCH;
 *  5. procent-uitrol > 0         → emmer < percentage, SPLIT;
 *  6. anders                     → standaard, STATIC.
 */
export function evalueer(key: string, vlag: Vlag | undefined, userId: string, test?: boolean | null): Uitkomst {
  if (!vlag) return uit(key, false, 'ERROR', { errorCode: 'FLAG_NOT_FOUND' });
  if (typeof test === 'boolean') return uit(key, test, 'TARGETING_MATCH', { metadata: { test: true } });
  if (!vlag.aan) return uit(key, false, 'DISABLED');
  if (vlag.gebruikers.includes(userId)) return uit(key, true, 'TARGETING_MATCH');
  if (vlag.percentage > 0) return uit(key, emmer(vlag.sleutel, userId) < vlag.percentage, 'SPLIT');
  return uit(key, vlag.standaard, 'STATIC');
}

/** Controle van invoer bij opslaan (server). Geeft een foutcode of null. */
export function vlagFout(v: Partial<Vlag>): string | null {
  if (typeof v.sleutel !== 'string' || !SLEUTEL_RE.test(v.sleutel)) return 'SLEUTEL_ONGELDIG';
  if (typeof v.omschrijving !== 'string' || v.omschrijving.length > 300) return 'OMSCHRIJVING_ONGELDIG';
  if (typeof v.aan !== 'boolean' || typeof v.standaard !== 'boolean') return 'WAARDE_ONGELDIG';
  if (!Number.isInteger(v.percentage) || (v.percentage as number) < 0 || (v.percentage as number) > 100) return 'PERCENTAGE_ONGELDIG';
  if (!Array.isArray(v.gebruikers) || v.gebruikers.length > MAX_GEBRUIKERS) return 'GEBRUIKERS_ONGELDIG';
  return null;
}

export const OPRUIMEN_NA_DAGEN = 30;
export const OPRUIMEN_NA_MS = OPRUIMEN_NA_DAGEN * 24 * 3600_000;
/** Архівний прапорець, який перебуває в архіві понад 30 днів і готовий до переведення у постійний стан коду (VLAG_OPRUIMEN). */
export function moetVlagOpruimen(v: { gearchiveerd?: boolean; gearchiveerd_op?: string | null }, nu = Date.now()): boolean {
  if (!v.gearchiveerd || !v.gearchiveerd_op) return false;
  const ts = Date.parse(v.gearchiveerd_op);
  return Number.isFinite(ts) && nu - ts >= OPRUIMEN_NA_MS;
}

/**
 * Uitleg in gewone woorden per bekende schakelaar (20261028, vraag van Pavlo: «що і для чого незрозуміло»).
 * [wat het doet, wanneer aanzetten, wat er gebeurt] — Oekraïens en Nederlands apart, zonder vreemde woorden.
 * De omschrijving in de database blijft ongemoeid (geen migratie); onbekende sleutels tonen die omschrijving.
 */
export type VlagUitleg = { naam: [string, string]; wat: [string, string]; wanneer: [string, string]; gevolg: [string, string] };
export const VLAG_UITLEG: Record<string, VlagUitleg> = {
  'identiteit-account-atelier': {
    naam: ['Нове оформлення «Керування обліковим записом»', 'Nieuwe vorm van «Accountbeheer»'],
    wat: ['Оновлене оформлення сторінки облікового запису: дванадцять зрозумілих розділів, змістовні кольорові піктограми, ілюстрації та розгортні налаштування. Справжні дії залишаються незмінними.', 'Vernieuwde accountpagina met twaalf duidelijke onderdelen, betekenisvolle gekleurde pictogrammen, illustraties en uitklapbare instellingen. De echte handelingen blijven hetzelfde.'],
    wanneer: ['Увімкніть спершу тільки для себе. Потім можна відкрити для вибраних людей, частини користувачів або всіх.', 'Zet eerst alleen voor uzelf aan. Daarna eventueel voor gekozen mensen, een deel van de gebruikers of iedereen.'],
    gevolg: ['Вимкнення негайно повертає попереднє оформлення без втрати налаштувань. Перемикач не змінює прав доступу й способів входу.', 'Uitschakelen brengt de vorige vorm onmiddellijk terug zonder instellingen te verliezen. De schakelaar verandert geen rechten of aanmeldmethoden.'],
  },
  'identiteit-account-maquette': {
    naam: ['Вигляд «Макет» у «Керуванні обліковим записом»', 'Weergave «Ontwerp» in «Accountbeheer»'],
    wat: ['Дизайн власника як типовий вигляд сторінки облікового запису: герой, картки чотирьох груп, якірне меню з будь-якого краю, швидкий пошук Ctrl+K. Справжні дії й права ті самі; у вигляді лишається вибір «Студія» або класичний.', 'Het ontwerp van de eigenaar als standaardweergave van de accountpagina: hero, kaarten in vier groepen, een ankermenu aan elke rand, snel zoeken met Ctrl+K. Echte handelingen en rechten blijven gelijk; de keuze «Studio» of klassiek blijft.'],
    wanneer: ['Потребує ввімкненого прапорця «Нове оформлення». Спершу тільки для себе, потім для частини людей або всіх. Надалі цей вигляд планується як тема сайту.', 'Vereist de vlag «Nieuwe vorm». Eerst alleen voor uzelf, daarna voor een deel of iedereen. Later is deze weergave bedoeld als thema van de site.'],
    gevolg: ['Вимкнення прибирає вигляд «Макет» з вибору; хто його обрав, бачить «Студію». Налаштування й дані не змінюються.', 'Uitschakelen haalt «Ontwerp» uit de keuze; wie het koos, ziet de Studio. Instellingen en gegevens veranderen niet.'],
  },
  'apparaat-bevestiging-v1': {
    naam: ['Підтвердження з іншого пристрою', 'Bevestigen vanaf een ander apparaat'],
    wat: ['У вікні «Підтвердіть доступ» з’являються вкладки «Інший пристрій» і «У Telegram». На іншому увійденому пристрої вискакує вікно «Це ви?» з тими самими трьома символами; на запитувачі один виділено. Одна спроба, відлік, «Це не я» завжди перемагає. Налаштування — у «Способах входу» й в адмініструванні → «Єдиний вхід».', 'In het venster «Toegang bevestigen» komen de tabbladen «Ander apparaat» en «In Telegram». Op een ander aangemeld apparaat verschijnt «Bent u het?» met dezelfde drie symbolen; op het vragende apparaat is er één uitgelicht. Eén poging, aftelling, «Dit ben ik niet» wint altijd. Instellingen bij «Aanmeldmethoden» en in beheer → «Eenmalige aanmelding».'],
    wanneer: ['Типово увімкнено: не потребує ключа бота чи зовнішніх служб. Вимкніть, якщо хочете, щоб підтвердження відбувалося лише ключем доступу чи кодом на самому пристрої.', 'Standaard aan: geen botsleutel of externe dienst nodig. Zet uit als bevestigen alleen met toegangssleutel of code op het apparaat zelf mag.'],
    gevolg: ['Вимкнення одразу ховає вкладки й зупиняє швидкий потік; відкриті запити згасають самі. Налаштування й лічильники зберігаються. Інші способи підтвердження не змінюються.', 'Uitschakelen verbergt meteen de tabbladen en stopt de snelle stroom; open verzoeken verlopen vanzelf. Instellingen en tellers blijven bewaard. Andere bevestigingsmanieren veranderen niet.'],
  },
  'mobiel-breedte-veilig-v1': {
    naam: ['Безпечна вузька верстка на телефоні', 'Veilige smalle opmaak op de telefoon'],
    wat: ['На вузькому екрані (до 700 пікселів) сайт більше не застосовує важке загальне правило ширини, через яке сторінка «Конектори» займала гігабайти пам’яті й зависала. Замість нього вузьке правило лише для верхніх блоків сторінки, коду, рисунків і груп полів; таблиці, зображення, кнопки й поля мають свої правила, як і раніше. Також ощадливіше стеження за нижніми смугами й за розділом у полі зору: адреса (наприклад #connectors) лишається тією, яку ви відкрили.', 'Op een smal scherm (tot 700 pixels) past de site de zware algemene breedteregel niet meer toe, waardoor de pagina «Connectoren» gigabytes geheugen at en vastliep. In de plaats komt een smalle regel alleen voor de bovenste blokken van de pagina, code, figuren en veldgroepen; tabellen, afbeeldingen, knoppen en velden houden hun eigen regels. Ook zuiniger volgen van de onderbalken en van de sectie in beeld: het adres (bijvoorbeeld #connectors) blijft wat u opende.'],
    wanneer: ['Спершу тільки для себе: увімкніть, відкрийте сайт на телефоні й перевірте сторінки за списком з інструкції. Потім — для всіх.', 'Eerst alleen voor uzelf: zet aan, open de site op de telefoon en controleer de pagina’s volgens de lijst uit de instructie. Daarna voor iedereen.'],
    gevolg: ['Вимкнення після перезавантаження сторінки повертає попередню верстку без змін. Дані, права й налаштування не змінюються.', 'Uitschakelen brengt na het herladen van de pagina de vorige opmaak ongewijzigd terug. Gegevens, rechten en instellingen veranderen niet.'],
  },
  // POSTA-LEZER (21.11.2026, migratie 0307): drie vlaggen, alle standaard UIT.
  'lezer-fout-blijft-open-v1': {
    naam: ['Лист, що не відкрився, лишає вікно відкритим', 'Leesvenster blijft open bij een laadfout'],
    wat: ['Якщо лист не завантажився, вікно читання більше не зникає саме. У ньому видно причину (наприклад, Google відповідав надто довго або не дав доступу) і кнопку «Спробувати ще раз». Сервер повідомляє зрозумілу причину замість загальної помилки.', 'Kan een bericht niet geladen worden, dan verdwijnt het leesvenster niet meer vanzelf. Het toont de reden (bijvoorbeeld: Google antwoordde te traag of gaf geen toegang) en de knop «Opnieuw proberen». De server meldt een duidelijke reden in plaats van een algemene fout.'],
    wanneer: ['Спершу тільки для себе: увімкніть, відкрийте кілька листів і перевірте за списком з інструкції. Потім — для всіх.', 'Eerst alleen voor uzelf: zet aan, open een paar berichten en controleer met de lijst uit de instructie. Daarna voor iedereen.'],
    gevolg: ['Вимкнення після перезавантаження сторінки повертає попередню поведінку: вікно закривається й угорі видно коротку примітку. Дані не змінюються.', 'Uitschakelen brengt na het herladen het vorige gedrag terug: het venster sluit en bovenaan staat een korte melding. Gegevens veranderen niet.'],
  },
  'mail-tekst-utf8-terugval-v1': {
    naam: ['Правильні літери в листах із хибним кодуванням', 'Juiste letters in berichten met een verkeerde tekenset'],
    wat: ['Деякі відправники пишуть лист у UTF-8, але позначають його як західноєвропейське кодування. Тоді замість «möchten» видно «mÃ¶chten». З прапорцем сервер розпізнає такий лист і показує правильні літери. Звичайні листи не змінюються.', 'Sommige afzenders schrijven in UTF-8 maar melden een West-Europese tekenset. Dan staat er «mÃ¶chten» in plaats van «möchten». Met de vlag herkent de server zo’n bericht en toont de juiste letters. Gewone berichten veranderen niet.'],
    wanneer: ['Цей прапорець діє для всього сервера одразу (не для окремої людини): увімкніть його загалом. Сервер перевіряє стан раз на хвилину. Уже збережені в оглядачі листи можуть лишитися старими, доки їх не завантажено знову.', 'Deze vlag geldt voor de hele server tegelijk (niet per persoon): zet hem algemeen aan. De server kijkt elke minuut. Berichten die al in de browser bewaard zijn, kunnen oud blijven tot ze opnieuw geladen worden.'],
    gevolg: ['Вимкнення протягом хвилини повертає попереднє читання листів. Дані не змінюються.', 'Uitschakelen brengt binnen een minuut het vorige lezen van berichten terug. Gegevens veranderen niet.'],
  },
  'maquette-zwevend-rail-verbergen-v1': {
    naam: ['«Макет»: смуга розділів не закриває «вікно у вікні»', '«Макет»: ankerrail bedekt het zwevende venster niet'],
    wat: ['В оформленні «Макет» праворуч є смуга «На цій сторінці». Коли лист відкрито зменшеним вікном поверх пошти, ця смуга лежала над кнопками вікна. З прапорцем смуга в цьому режимі ховається.', 'In de vormgeving «Макет» staat rechts de rail «Op deze pagina». Bij een verkleind venster boven de post lag die rail over de knoppen van het venster. Met de vlag verdwijnt de rail in die stand.'],
    wanneer: ['Спершу тільки для себе: увімкніть, оберіть «Макет», відкрийте лист зменшеним вікном і перевірте кнопки. Потім — для всіх.', 'Eerst alleen voor uzelf: zet aan, kies «Макет», open een bericht in een verkleind venster en controleer de knoppen. Daarna voor iedereen.'],
    gevolg: ['Вимкнення після перезавантаження сторінки повертає смугу в усіх режимах. Дані не змінюються.', 'Uitschakelen brengt na het herladen de rail in alle standen terug. Gegevens veranderen niet.'],
  },
  'posta-vensters-herstel-v1': {
    naam: ['Перегляд вкладень і вікно листа без накладок', 'Bijlageviewer en leesvenster zonder overlappingen'],
    wat: ['Перегляд вкладення на телефоні займає весь екран, і кнопку «Закрити» завжди видно. Назва вкладення більше не скорочується до однієї літери. Текстовий файл показується на всю висоту. Кнопка «Назад» спершу закриває лише перегляд, а лист лишається відкритим. Після закриття курсор повертається до картки вкладення. Архів чи невідомий файл більше не позначається хибно як «JWK». У зменшеному вікні листа смуга «Оригінал / Переклад / Порівняти» стоїть окремим рядком і не закриває кнопок.', 'De bijlageviewer vult op de telefoon het hele scherm en «Sluiten» blijft zichtbaar. De naam van de bijlage krimpt niet meer tot één letter. Een tekstbestand krijgt de volle hoogte. «Terug» sluit eerst alleen de viewer; het bericht blijft open. Na het sluiten keert de focus terug naar de kaart van de bijlage. Een archief of onbekend bestand heet niet meer ten onrechte «JWK». In het verkleinde leesvenster staat de strook «Origineel / Vertaling / Vergelijken» op een eigen regel en bedekt geen knoppen.'],
    wanneer: ['Спершу тільки для себе: увімкніть, відкрийте лист із кількома вкладеннями на телефоні й на комп’ютері, натисніть «Назад» і перевірте кнопки. Потім — для всіх.', 'Eerst alleen voor uzelf: zet aan, open een bericht met meerdere bijlagen op de telefoon en de computer, druk op «Terug» en controleer de knoppen. Daarna voor iedereen.'],
    gevolg: ['Вимкнення після перезавантаження сторінки повертає попередній вигляд і поведінку. Дані не змінюються.', 'Uitschakelen brengt na het herladen het vorige uiterlijk en gedrag terug. Gegevens veranderen niet.'],
  },
  'bijlage-weergave-gedeeld-v1': {
    naam: ['Новий спільний перегляд вкладень (етап 1)', 'Nieuwe gedeelde bijlageviewer (fase 1)'],
    wat: ['Вкладення відкривається в новій рамці: зверху видно, що це за файл, його розмір і місце серед вкладень листа; одна кольорова позначка довіри каже, чи справжній тип збігається з назвою і чи немає макросів або прихованих дій; одна головна кнопка під тип файлу, решта — під «⋯»; технічні дані — під «Подробиці»; унизу стрічка всіх вкладень листа. Якщо файл не завантажився, вікно не зникає, а пояснює причину й пропонує «Спробувати ще раз». «Назад» закриває лише перегляд.', 'Een bijlage opent in een nieuwe omlijsting: bovenaan staat wat het bestand is, de grootte en de plaats tussen de bijlagen; één gekleurd vertrouwenslabel zegt of de echte soort bij de naam past en of er geen macro’s of verborgen acties zijn; één hoofdknop per soort, de rest onder «⋯»; technische gegevens onder «Подробиці»; onderaan een strook met alle bijlagen. Laadt het bestand niet, dan blijft het venster open met de reden en «Opnieuw proberen». «Terug» sluit alleen de viewer.'],
    wanneer: ['Спершу тільки для себе: увімкніть, відкрийте лист із кількома вкладеннями (рахунок, фото, архів) на комп’ютері й телефоні, перевірте позначку довіри, кнопки, стрічку й «Назад». Потім — для всіх. Концепція: docs/concept/bijlage-weergave/CONCEPT.md.', 'Eerst alleen voor uzelf: zet aan, open een bericht met meerdere bijlagen (rekening, foto, archief) op de computer en de telefoon, controleer het label, de knoppen, de strook en «Terug». Daarna voor iedereen. Concept: docs/concept/bijlage-weergave/CONCEPT.md.'],
    gevolg: ['Вимкнення після перезавантаження сторінки повертає попередній перегляд. Дані й файли не змінюються.', 'Uitschakelen brengt na het herladen de vorige viewer terug. Gegevens en bestanden veranderen niet.'],
  },
  'telegram-aanmelden-v1': {
    naam: ['Вхід і підтвердження через Telegram', 'Aanmelden en bevestigen via Telegram'],
    wat: ['Офіційна кнопка Telegram на сторінці входу, прив’язка Telegram з обов’язковим власним номером телефону, підтвердження дій у боті @MijnRuimte_Bot, гарні картки сповіщень, таблиця «що чим підтверджувати», таємний код і чесна служба стану. В адмінці з’являється розділ «Способи входу» → Telegram.', 'Officiële Telegram-knop op het aanmeldscherm, Telegram koppelen met verplicht eigen telefoonnummer, handelingen bevestigen in de bot @MijnRuimte_Bot, mooie meldingskaarten, een tabel «wat waarmee bevestigen», een geheime code en een eerlijke statusdienst. In het beheer verschijnt «Aanmeldmethoden» → Telegram.'],
    wanneer: ['Спершу тільки для себе: у адмінці введіть ключ бота й натисніть «Налаштувати бота», прив’яжіть свій Telegram і перевірте. Потім — для частини людей або всіх.', 'Eerst alleen voor uzelf: voer in het beheer de botsleutel in en kies «Bot instellen», koppel uw eigen Telegram en test. Daarna voor een deel van de mensen of iedereen.'],
    gevolg: ['Вимкнення одразу ховає кнопку Telegram і зупиняє бота; прив’язки, коди й налаштування зберігаються до наступного вмикання. Інші способи входу не змінюються.', 'Uitschakelen verbergt de Telegram-knop meteen en zet de bot stil; koppelingen, codes en instellingen blijven bewaard tot de volgende inschakeling. Andere aanmeldmethoden veranderen niet.'],
  },
  'telegram-v2': {
    naam: ['Захищене вікно входу й підтвердження Telegram', 'Beveiligd Telegram-venster voor aanmelden en bevestigen'],
    wat: ['Показує однакові контрольні піктограми на сайті та у захищеному вікні Telegram, приймає таємний код лише у вікні поза перепискою бота й зберігає історію світлин профілю для перевірки безпеки.', 'Toont dezelfde controlepictogrammen op de site en in het beveiligde Telegram-venster, vraagt de geheime code uitsluitend in het venster buiten het gesprek en bewaart de geschiedenis van profielfoto’s voor veiligheidscontrole.'],
    wanneer: ['Увімкніть після налаштування ключа бота та таємного ключа приймача подій, щоб посилити захист входу й підтвердження чутливих дій.', 'Zet aan nadat de botsleutel en het ontvangstgeheim zijn ingesteld om aanmelden en het bevestigen van gevoelige handelingen sterker te beveiligen.'],
    gevolg: ['Вимкнення повертає класичне підтвердження кнопкою в боті без втрати прив’язок, кодів чи збереженої історії світлин.', 'Uitschakelen brengt het klassieke bevestigen met een knop in de bot terug zonder koppelingen, codes of fotogeschiedenis te verliezen.'],
  },
  'telegram-aanmeld-maket-v1': {
    naam: ['Наочний вигляд вікна входу через Telegram', 'Visuele weergave van het Telegram-aanmeldvenster'],
    wat: ['Додає у відкриту панель входу через Telegram живу шкалу залишку часу, наочні кроки перевірки, зразок очікуваного повідомлення від бота з попередженням про підозрілий запит і перемикач між компактним та студійним поданням.', 'Voegt aan het geopende Telegram-aanmeldvenster een tijdsbalk, duidelijke stappen, een voorbeeld van het verwachte botbericht met waarschuwing bij een verdacht verzoek en een keuze tussen compact en uitgebreid uiterlijk toe.'],
    wanneer: ['Увімкніть спершу для себе, перевірте компактний і студійний режими на телефоні та комп’ютері, а потім відкрийте для всіх.', 'Zet eerst voor uzelf aan, controleer de compacte en uitgebreide stand op telefoon en computer, en open daarna voor iedereen.'],
    gevolg: ['Вимкнення залишає компактний вигляд вікна входу без зміни протоколу перевірки чи збережених прив’язок.', 'Uitschakelen houdt het compacte aanmeldvenster aan zonder het controleprotocol of bestaande koppelingen te wijzigen.'],
  },
  // IDENTITEIT-015 (aanmelden): чотири окремі шляхи без Google; міграція 0275 ставить кожен на «Тільки я» (лише власник сайту).
  'aanmelden-passkey': {
    naam: ['! Вхід лише ключем доступу (без Google)', '! Aanmelden met alleen een toegangssleutel (zonder Google)'],
    wat: ['На сторінці входу з’являється «Увійти ключем доступу»: браузер пропонує збережений ключ (відбиток, обличчя, PIN або телефон), і сайт відкриває той самий сеанс, що й після Google. Ключ із перевіркою користувача — одразу два чинники.', 'Op de aanmeldpagina verschijnt «Aanmelden met toegangssleutel»: de browser biedt een bewaarde sleutel aan (vingerafdruk, gezicht, pincode of telefoon) en de site opent dezelfde sessie als na Google. Een sleutel met gebruikerscontrole telt meteen als twee factoren.'],
    wanneer: ['Спершу тільки для себе: додайте ключ доступу в «Безпеці», вийдіть і увійдіть ним. Ризик: хто має розблокований пристрій із вашим ключем, той увійде без Google — тож давайте іншим лише тоді, коли вони розуміють це.', 'Eerst alleen voor uzelf: voeg een sleutel toe bij «Beveiliging», meld af en meld aan met de sleutel. Risico: wie uw ontgrendelde apparaat met de sleutel heeft, meldt aan zonder Google — geef het anderen pas als ze dat begrijpen.'],
    gevolg: ['Вимкнення одразу прибирає кнопку і відмовляє новим входам ключем; відкриті сеанси й самі ключі лишаються. Підтвердження дій ключем працює як раніше.', 'Uitschakelen haalt de knop meteen weg en weigert nieuwe aanmeldingen met een sleutel; open sessies en de sleutels zelf blijven. Handelingen bevestigen met een sleutel werkt zoals voorheen.'],
  },
  'aanmelden-wachtwoord': {
    naam: ['! Вхід паролем', '! Aanmelden met wachtwoord'],
    wat: ['На сторінці входу з’являється форма «Увійти паролем»: адреса, пароль і (якщо налаштовано) код із застосунку або код відновлення — одним запитом. Після кількох помилок спроби тимчасово блокуються.', 'Op de aanmeldpagina verschijnt het formulier «Aanmelden met wachtwoord»: adres, wachtwoord en (als ingesteld) app-code of herstelcode in één verzoek. Na enkele fouten worden pogingen tijdelijk geblokkeerd.'],
    wanneer: ['Коли комусь потрібен вхід без Google. Ризик: пароль можна вгадати або викрасти — радьте додати код із застосунку.', 'Wanneer iemand zonder Google moet kunnen aanmelden. Risico: een wachtwoord kan geraden of gestolen worden — raad een app-code aan.'],
    gevolg: ['Вимкнення прибирає форму й відмовляє новим входам паролем; паролі не видаляються. Захист від блокування тоді не рахує пароль як спосіб входу.', 'Uitschakelen haalt het formulier weg en weigert nieuwe wachtwoord-aanmeldingen; wachtwoorden blijven bewaard. De bescherming tegen buitensluiten telt het wachtwoord dan niet als aanmeldweg.'],
  },
  'aanmelden-extern': {
    naam: ['! Вхід через Microsoft, Discord або Apple', '! Aanmelden met Microsoft, Discord of Apple'],
    wat: ['Людина, яка прив’язала свій Microsoft, Discord чи Apple у «Способах входу», може ним і входити. Кнопка з’являється лише для провайдера, у якого є ключі власника й пройдена самоперевірка.', 'Wie zijn Microsoft, Discord of Apple koppelde bij «Aanmeldmethoden», kan er ook mee aanmelden. De knop verschijnt alleen voor een aanbieder met sleutels van de eigenaar en een geslaagde zelftest.'],
    wanneer: ['Після того, як ключі AANMELD_* введено й самоперевірку пройдено. Ризик: доступ до облікового запису залежить і від безпеки чужого облікового запису.', 'Nadat de AANMELD_*-sleutels zijn ingevoerd en de zelftest geslaagd is. Risico: de toegang hangt dan ook af van de beveiliging van dat andere account.'],
    gevolg: ['Вимкнення прибирає кнопки й відмовляє новим входам; прив’язки лишаються.', 'Uitschakelen haalt de knoppen weg en weigert nieuwe aanmeldingen; koppelingen blijven.'],
  },
  // IDENTITEIT-015 (sleutels-gasten): міграція 0274 ставить «Тільки я» — коди доступу видає лише власник сайту, як і раніше.
  'gastcodes-iedereen': {
    naam: ['! Коди доступу для гостей — і для інших облікових записів', '! Gastcodes — ook voor andere accounts'],
    wat: ['Схвалені облікові записи, яким увімкнено прапорець, бачать у «Безпеці» блок «Коди доступу для інших» і можуть видати гостю код на перегляд СВОЇХ даних (ім’я й фото, пристрої, журнал агентів). Гість ніколи не бачить даних інших людей чи сайту; кожне використання видно власникові коду, кожен код можна відкликати.', 'Goedgekeurde accounts met deze vlag zien bij «Beveiliging» het blok «Toegangscodes voor anderen» en kunnen een gast een code geven om hun EIGEN gegevens te bekijken (naam en foto, apparaten, journaal van agents). Een gast ziet nooit gegevens van anderen of van de site; elk gebruik is zichtbaar voor de eigenaar van de code en elke code is in te trekken.'],
    wanneer: ['Коли людям потрібно показати комусь свої пристрої чи журнал без входу в обліковий запис. Ризик: код відкриває перегляд без входу будь-кому, хто його знає, — давайте лише тим, хто це розуміє.', 'Wanneer mensen iemand hun apparaten of journaal moeten tonen zonder aanmelding. Risico: de code opent het bekijken zonder aanmelding voor iedereen die hem kent — geef het alleen wie dat begrijpt.'],
    gevolg: ['Вимкнення одразу ховає блок у тих, кому його вимкнено; їхні коди перестають відкривати дані, а гостьові сеанси — показувати будь-що. Самі коди й журнал зберігаються; ваші коди власника сайту діють як раніше.', 'Uitschakelen verbergt het blok meteen voor wie het niet meer heeft; hun codes openen geen gegevens meer en gastsessies tonen niets meer. De codes en het journaal blijven bewaard; uw eigen codes als site-eigenaar werken zoals voorheen.'],
  },
  'aanmelden-sms': {
    naam: ['Підтвердження номера кодом із SMS', 'Telefoonnummer bevestigen met sms-code'],
    wat: ['У «Способах входу» людина вводить номер і отримує код у SMS; після правильного коду номер стає «Підтверджено». Входу за номером немає.', 'Bij «Aanmeldmethoden» voert iemand een nummer in en krijgt een sms-code; na de juiste code staat het nummer op «Bevestigd». Aanmelden met het nummer kan niet.'],
    wanneer: ['Коли в «Сховищі секретів» є ключ SMS_AANBIEDER (Twilio). Кожне SMS коштує грошей власнику — ліміт 5 на годину на людину.', 'Als de geheimenkluis de sleutel SMS_AANBIEDER (Twilio) bevat. Elke sms kost de eigenaar geld — limiet 5 per uur per persoon.'],
    gevolg: ['Вимкнення приховує надсилання коду; підтверджені номери лишаються.', 'Uitschakelen verbergt het versturen van codes; bevestigde nummers blijven.'],
  },
  'aanmeldmethoden-vnext': {
    naam: ['Нові «Способи входу» (UI-015)', 'Nieuwe aanmeldmethoden (UI-015)'],
    wat: ['Сучасна сторінка способів входу: банер, зрозумілі картки методів з однією дією, деталі в бокових панелях. Усі чинні механізми (Google, passkeys, TOTP, коди відновлення, шифрування, коди доступу, step-up) — ті самі, лише в новому поданні; плюс чесний каталог майбутніх провайдерів.', 'Moderne aanmeldmethoden-pagina: hero, duidelijke methodekaarten met één hoofdactie, details in zijpanelen. Alle bestaande mechanismen (Google, passkeys, TOTP, herstelcodes, versleuteling, toegangscodes, step-up) blijven dezelfde; plus een eerlijke catalogus van toekomstige aanbieders.'],
    wanneer: ['Вмикайте, щоб отримати нове подання; стара форма завжди доступна вимкненням прапорця.', 'Zet aan voor de nieuwe weergave; het oude formulier blijft via de vlag altijd beschikbaar.'],
    gevolg: ['Вимкнено — стара сторінка без змін. «Безпека» і «Відновлення» в обох станах лишаються на чинній формі.', 'Uit = de huidige pagina, ongewijzigd. «Beveiliging» en «Herstel» blijven in beide standen op het bestaande formulier.'],
  },
  'aanmeldmethoden-kaart-v2': {
    naam: ['Картковий режим розділу «Способи входу»', 'Kaartweergave van «Aanmeldmethoden»'],
    wat: ['Додає перемикач карткового подання способів входу поруч із поточним оглядом: згортані групи з лічильниками, компактні плитки постачальників, двомовний пошук і бічну панель подробиць.', 'Voegt naast het huidige overzicht een kaartweergave van aanmeldmethoden toe: inklapbare groepen met tellers, aanbiedertegels, tweetalig zoeken en een zijpaneel met gegevens.'],
    wanneer: ['Увімкніть спершу лише для себе, перевірте перемикання між оглядом та картковою сіткою, а далі відкрийте для всіх.', 'Zet eerst alleen voor uzelf aan, controleer het wisselen tussen overzicht en kaartweergave, en zet daarna voor iedereen aan.'],
    gevolg: ['Типовим залишається поточний огляд; вимкнення прибирає картковий перемикач без зміни жодного налаштованого способу входу.', 'Het huidige overzicht blijft standaard; uitschakelen verbergt de kaartkeuze zonder ingestelde aanmeldmethoden te veranderen.'],
  },
  'afstemming-vnext': {
    naam: ['Нова «Звірка» (UI-014, Afstemming vNext)', 'Nieuwe afstemming (UI-014, Afstemming vNext)'],
    wat: ['Розумна картотека розвитку продукту на api/afstemming: картки з життєвим циклом і ЧЕСНИМ станом придатності, незмінна історія рішень, зв’язки/дублікати/конфлікти з рішенням власника, прив’язка до реальних випусків, звіти.', 'Slimme productkartotheek op api/afstemming: kaarten met levensloop en EERLIJKE gezondheid, onveranderlijke beslisgeschiedenis, relaties/duplicaten/conflicten met eigenaarsbesluit, koppeling aan echte releases, rapporten.'],
    wanneer: ['Вмикайте, щоб вести задуми, вимоги й докази в одному місці; 25 старих тверджень матриці мігрують як legacy-картки без підвищення доказовості.', 'Zet aan om ideeën, eisen en bewijs op één plek te beheren; de 25 oude matrix-claims migreren als legacy-kaarten zonder hogere bewijslaag.'],
    gevolg: ['Вимкнено — стара «Матриця фактичної реалізації» без змін. Дані карток зберігаються і чекають наступного вмикання.', 'Uit = de oude waarheidsmatrix, ongewijzigd. De kaartgegevens blijven bewaard tot de volgende inschakeling.'],
  },
  'cloud-vnext': {
    naam: ['Нова «Хмара» (Cloud vNext)', 'Nieuwe cloud (Cloud vNext)'],
    wat: ['Нова сторінка хмари: «Мої файли» з теками, тегами, обраним, кошиком (30 днів) і версіями; завантаження частинами до 64 МБ; огляд із реальною статистикою; чесний центр інтеграцій (Google працює; OneDrive/Dropbox/Box — після ключів власника; iCloud/Proton — чому неможливо).', 'Nieuwe cloudpagina: «Mijn bestanden» met mappen, labels, favorieten, prullenbak (30 dagen) en versies; upload in stukken tot 64 MB; overzicht met echte cijfers; eerlijk integratiecentrum (Google werkt; OneDrive/Dropbox/Box na sleutels van de eigenaar; iCloud/Proton: waarom niet kan).'],
    wanneer: ['Увімкніть спершу лише для себе; дані спільні зі старою сторінкою, нічого не переноситься.', 'Zet eerst alleen voor uzelf aan; de gegevens zijn gedeeld met de oude pagina, er wordt niets gemigreerd.'],
    gevolg: ['Старі записи й файли видно одразу (без тек, доки ви їх не створите). Вимкнено — стара сторінка хмари без змін.', 'Bestaande records en bestanden zijn meteen zichtbaar (zonder mappen tot u ze maakt). Uit = de oude cloudpagina, ongewijzigd.'],
  },
  'foto-dienst': {
    naam: ['Новий розділ «Фото»', 'Nieuwe dienst «Foto’s»'],
    wat: ['Розділ «Фото» в «Моєму просторі»: одна стрічка всіх фото й відео, альбоми, пошук і фільтри, дублікати, імпорт архівів Google Takeout, Instagram, Facebook, VK, Telegram, Flickr, ZIP і тек.', 'Onderdeel «Foto’s» in «Mijn ruimte»: één tijdlijn van alle foto’s en video’s, albums, zoeken en filters, duplicaten, import van Google Takeout, Instagram, Facebook, VK, Telegram, Flickr, ZIP en mappen.'],
    wanneer: ['Увімкніть спершу лише для себе. Фото з «Хмарного сховища» з’являться без копіювання.', 'Zet eerst alleen voor uzelf aan. Foto’s uit «Cloudopslag» verschijnen zonder kopie.'],
    gevolg: ['Нічого не видаляється із зовнішніх сервісів. Вимкнено — розділу немає, імпортовані фото лишаються на сервері.', 'Er wordt niets uit externe diensten verwijderd. Uit = geen onderdeel, geïmporteerde foto’s blijven op de server.'],
  },
  'cloud-m4-koppelingen-v1': {
    naam: ['Підключення зовнішніх хмарних сховищ за OAuth', 'Koppeling van externe cloudopslag via OAuth'],
    wat: ['Дозволяє підключати зовнішні хмарні сховища до власного або технічного простору через захищений контур OAuth без розкриття ключів.', 'Maakt het mogelijk externe cloudopslag per eigen of technische ruimte via een beveiligde OAuth-stroom te koppelen zonder sleutels bloot te geven.'],
    wanneer: ['Увімкніть спершу лише для себе після додавання клієнтських ключів зовнішніх постачальників у сховище власника.', 'Zet eerst uitsluitend voor uzelf aan nadat de clientsleutels van de externe aanbieders in de kluis van de eigenaar zijn geplaatst.'],
    gevolg: ['Вимкнення зупиняє нові підключення та звернення до зовнішніх сховищ без видалення збережених прив’язок. Прав доступу не додає.', 'Uitschakelen stopt nieuwe koppelingen en aanroepen naar externe opslag zonder bewaarde koppelingen te wissen. Geeft geen extra rechten.'],
  },
  'cloud-m5-catalogus-v1': {
    naam: ['Каталог готовності зовнішніх хмарних постачальників', 'Gereedheidscatalogus van externe cloudaanbieders'],
    wat: ['Показує схваленому сеансу хмарного сховища чесний стан готовності кожного зовнішнього постачальника та наявність серверних налаштувань.', 'Toont binnen een goedgekeurde cloudsessie de eerlijke gereedheidsstatus van elke externe aanbieder en de aanwezigheid van serverinstellingen.'],
    wanneer: ['Увімкніть спершу для себе під час перевірки центру підключень хмарного сховища, а потім відкрийте іншим.', 'Zet eerst voor uzelf aan bij het controleren van het integratiecentrum van de cloudopslag en open daarna voor anderen.'],
    gevolg: ['Вимкнення приховує розширений каталог готовності без зміни підключених облікових записів чи файлів.', 'Uitschakelen verbergt de uitgebreide gereedheidscatalogus zonder gekoppelde accounts of bestanden te wijzigen.'],
  },
  'cloud-m6-beheer-v1': {
    naam: ['Керування політиками зовнішніх хмарних постачальників', 'Beheerbeleid voor externe cloudaanbieders'],
    wat: ['Відкриває власнику в активному технічному профілі налаштування доступності та обмежень для зовнішніх хмарних постачальників.', 'Opent voor de eigenaar in een actief technisch profiel de instellingen voor beschikbaarheid en grenzen van externe cloudaanbieders.'],
    wanneer: ['Увімкніть для себе, коли потрібно керувати правилами підключення зовнішніх хмарних служб.', 'Zet voor uzelf aan wanneer de koppelregels van externe clouddiensten beheerd moeten worden.'],
    gevolg: ['Вимкнення закриває адміністративні маршрути керування політиками хмари без зміни раніше збережених правил.', 'Uitschakelen sluit de beheerroutes voor cloudbeleid zonder eerder opgeslagen regels te veranderen.'],
  },
  'cloud-m8-mappen-v1': {
    naam: ['Єдиний перегляд тек підключених хмарних сховищ', 'Uniform mappenoverzicht van gekoppelde cloudopslag'],
    wat: ['Забезпечує перегляд тек і переліку об’єктів підключених зовнішніх хмарних сховищ із захищеним серверним вказівником сторінки.', 'Biedt mappenweergave en objectoverzicht van gekoppelde externe cloudopslag met een versleutelde paginawijzer op de server.'],
    wanneer: ['Увімкніть разом із середовищем виконання зовнішньої хмари після підключення першого сховища.', 'Zet samen met de serveromgeving voor externe cloudopslag aan zodra de eerste opslag is gekoppeld.'],
    gevolg: ['Вимкнення припиняє читання тек зовнішніх сховищ без жодних змін у самих файлах.', 'Uitschakelen stopt het uitlezen van externe mappen zonder enige wijziging aan de bestanden zelf.'],
  },
  'cloud-m10-beheer-v1': {
    naam: ['Адміністративний міст керування хмарними постачальниками', 'Beheerbrug voor cloudaanbieders'],
    wat: ['Дозволяє власнику з посиленим підтвердженням особи перевіряти та перемикати готовність контурів зовнішніх хмарних постачальників.', 'Stelt de eigenaar na sterke identiteitsbevestiging in staat de gereedheid van externe cloudaanbieders te controleren en te schakelen.'],
    wanneer: ['Увімкніть лише для власника під час налаштування зовнішніх хмарних підключень.', 'Zet uitsluitend voor de eigenaar aan tijdens het inrichten van externe cloudkoppelingen.'],
    gevolg: ['Вимкнення закриває адміністративний міст керування без втрати збережених налаштувань.', 'Uitschakelen sluit de beheerbrug zonder opgeslagen instellingen te verliezen.'],
  },
  'cloud-m10-omgeving-v1': {
    naam: ['Серверне середовище огляду тек і попереднього перегляду хмари', 'Serveromgeving voor mappen en voorbeeldweergave in de cloud'],
    wat: ['Вмикає робоче серверне середовище для живого читання тек і безпечного попереднього перегляду файлів із підключених зовнішніх хмар.', 'Schakelt de actieve serveromgeving in voor het uitlezen van mappen en beveiligde voorbeeldweergave van bestanden uit gekoppelde cloudopslag.'],
    wanneer: ['Увімкніть після перевірки ключів шифрування та підключення зовнішнього сховища.', 'Zet aan nadat de versleutelingssleutels en de koppeling met externe opslag zijn gecontroleerd.'],
    gevolg: ['Вимкнення переводить зовнішні маршрути читання тек і перегляду у вимкнений стан без втрати підключень.', 'Uitschakelen zet de externe routes voor mappen en voorbeeldweergave stil zonder verlies van koppelingen.'],
  },
  'cloud-m11-voorbeeld-v1': {
    naam: ['Захищений попередній перегляд файлів зовнішніх хмар', 'Beveiligde voorbeeldweergave van externe cloudbestanden'],
    wat: ['Відкриває попередній перегляд підтримуваних файлів із підключених зовнішніх сховищ із перевіркою версії та контрольної суми.', 'Opent een voorbeeldweergave van ondersteunde bestanden uit gekoppelde externe opslag met revisie- en somcontrole.'],
    wanneer: ['Увімкніть спершу лише для себе разом із серверним середовищем хмари, перевірте перегляд документів і світлин, а потім відкрийте іншим.', 'Zet eerst uitsluitend voor uzelf aan samen met de cloudomgeving, controleer documenten en afbeeldingen, en open daarna voor anderen.'],
    gevolg: ['Вимкнення вимикає попередній перегляд зовнішніх файлів без зміни самих файлів.', 'Uitschakelen stopt de voorbeeldweergave van externe bestanden zonder de bestanden zelf aan te raken.'],
  },
  'cloud-webdav-v1': {
    naam: ['Підключення власних мережевих сховищ за HTTPS', 'Koppeling van eigen netwerkopslag via HTTPS'],
    wat: ['Дозволяє підключати власну хмару чи домашнє мережеве сховище NAS за захищеним з’єднанням HTTPS із шифруванням пароля застосунку у сховищі ключів та захистом від звернень до внутрішньої мережі.', 'Maakt het mogelijk een eigen cloud of netwerkopslag via HTTPS te koppelen met versleuteling van het toepassingswachtwoord in de sleutelkluis en bescherming tegen interne netwerkadressen.'],
    wanneer: ['Увімкніть спершу лише для себе, перевірте з’єднання з власним сервером хмари й огляд тек, а далі відкрийте іншим за потреби.', 'Zet eerst uitsluitend voor uzelf aan, controleer de verbinding met de eigen opslagserver en het mappenoverzicht, en open daarna zo nodig voor anderen.'],
    gevolg: ['Вимкнення приховує підключення мережевих сховищ і зупиняє запити до них; зашифровані записи залишаються незмінними.', 'Uitschakelen verbergt de netwerkopslag en stopt verzoeken ernaartoe; versleutelde koppelingen blijven ongewijzigd bewaard.'],
  },
  'foto-google-drive-v1': {
    naam: ['Показ світлин із Google Drive та підключених сховищ у «Фото»', 'Foto’s uit Google Drive en gekoppelde opslag in «Foto’s»'],
    wat: ['Додає за явною згодою людини пряме відображення світлин із підключеного Google Drive та власних мережевих сховищ у службі «Фото» в межах поточного простору.', 'Voegt na uitdrukkelijke toestemming rechtstreekse weergave van foto’s uit gekoppelde Google Drive en eigen netwerkopslag toe aan de dienst «Foto’s» binnen dezelfde ruimte.'],
    wanneer: ['Потребує увімкненого розділу «Фото». Увімкніть спершу для себе, надайте згоду на обране джерело й перевірте стрічку світлин.', 'Vereist de dienst «Foto’s». Zet eerst voor uzelf aan, geef toestemming voor een bron en controleer de fotostroom.'],
    gevolg: ['Вимкнення припиняє завантаження зовнішніх світлин у стрічку без видалення жодного знімка у джерелі чи локальних альбомів.', 'Uitschakelen stopt het ophalen van externe foto’s zonder opnamen bij de bron of lokale albums te wissen.'],
  },
  'menu-kalender-foto-eigen': {
    naam: ['Календар і Фото в «Моєму просторі»', 'Agenda en Foto’s in «Mijn ruimte»'],
    wat: ['Прибирає «Календар» і «Фото» з меню «Хмарне сховище» і показує їх у «Моєму просторі». Старі адреси переводять на нові.', 'Haalt «Agenda» en «Foto’s» uit het menu «Cloudopslag» en toont ze in «Mijn ruimte». Oude adressen sturen door.'],
    wanneer: ['Разом із «Новий розділ «Фото»» або окремо.', 'Samen met «Nieuwe dienst «Foto’s»» of los.'],
    gevolg: ['Сам календар не змінюється. Вимкнено — меню як раніше.', 'De agenda zelf verandert niet. Uit = menu zoals vroeger.'],
  },
  'huis-vnext': {
    naam: ['Новий «Розумний будинок» (Huis vNext)', 'Nieuw slim huis (Huis vNext)'],
    wat: ['Нова сторінка huis: кімнати з планом, пристрої, сцени, автоматизації (чернетки й симуляція), безпека, енергія, події, інтеграції (Home Assistant), ШІ-пропозиції, showroom, калькулятор.', 'Nieuwe huis-pagina: kamers met plattegrond, apparaten, scènes, automatiseringen (concept en simulatie), beveiliging, energie, gebeurtenissen, integraties (Home Assistant), AI-voorstellen, showroom, planner.'],
    wanneer: ['Увімкніть спершу лише для себе; без підключеного Home Assistant сторінка чесно порожня.', 'Zet eerst alleen voor uzelf aan; zonder gekoppelde Home Assistant is de pagina eerlijk leeg.'],
    gevolg: ['Стани лише з підтверджених джерел; команди — лише після окремого дозволу на запис; замки/охорона — лише людина з підтвердженням входу. Вимкнено — стара інформаційна сторінка.', 'Toestanden alleen uit bevestigde bronnen; opdrachten alleen na aparte schrijftoestemming; sloten/alarm alleen een mens met bevestiging van de aanmelding. Uit = de oude informatiepagina.'],
  },
  'notities-vnext': {
    naam: ['Нові нотатки (Notities vNext)', 'Nieuwe notities (Notities vNext)'],
    wat: ['Нова сторінка «Нотатки»: теки, теги, закріплення, архів і кошик, редактор Markdown із чеклістами, імпорт/експорт файлів.', 'Nieuwe pagina «Notities»: mappen, etiketten, vastzetten, archief en prullenbak, Markdown-editor met checklists, bestandsimport/-export.'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати нові нотатки.', 'Zet eerst alleen voor uzelf aan om de nieuwe notities te proberen.'],
    gevolg: ['Записи ті самі (старі нотатки перенесено без втрат, дошка й інструмент manage_hub_notes працюють як раніше). Вимкнено — стара сторінка, усі нотатки на місці.', 'Dezelfde notities (oude zijn zonder verlies overgezet; het bord en manage_hub_notes werken als voorheen). Uit = de oude pagina, alle notities blijven.'],
  },
  'notities-agenda-brug-v1': {
    naam: ['Двосторонній зв’язок нотаток із календарем, завданнями та сховищем', 'Tweerichtingskoppeling van notities met agenda, taken en opslag'],
    wat: ['Дозволяє прив’язувати нотатку до події календаря за підтвердженням людини, переходити між нотаткою й зустріччю в один натиск, створювати завдання простору з нотатки та прикріплювати власні файли зі сховища.', 'Maakt het mogelijk een notitie na bevestiging aan een agenda-afspraak te koppelen, met één klik heen en weer te springen, ruimtetaken te maken en eigen opslagbestanden te koppelen.'],
    wanneer: ['Потребує увімкнених нових нотаток. Увімкніть спершу лише для себе, перевірте створення зв’язку з подією календаря, а потім відкрийте для всіх.', 'Vereist de nieuwe notities. Zet eerst uitsluitend voor uzelf aan, controleer de koppeling met een afspraak en open daarna voor iedereen.'],
    gevolg: ['Вимкнення ховає блок міжслужбових зв’язків у нотатці; збережені нотатки та події календаря залишаються на місці.', 'Uitschakelen verbergt het koppelblok in de notitie; bewaarde notities en agenda-afspraken blijven intact.'],
  },
  'bijlage-viewer-v2': {
    naam: ['Новий перегляд вкладень у пошті', 'Nieuwe bijlageviewer in mail'],
    wat: ['Компактні кнопки зі значками й підказками, документ займає майже все вікно, переклад і відомості про файл відкриваються збоку на вимогу.', 'Compacte knoppen met pictogrammen en uitleg, het document vult bijna het hele venster, vertaling en bestandsgegevens openen op verzoek opzij.'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий вигляд.', 'Zet eerst alleen voor uzelf aan om de nieuwe weergave te proberen.'],
    gevolg: ['Усі дії ті самі (завантажити, зберегти, друк, редагувати, переклад); змінюється лише вигляд. Вимкнено — старий перегляд без змін.', 'Alle acties blijven (downloaden, opslaan, afdrukken, bewerken, vertalen); alleen het uiterlijk verandert. Uit = de oude viewer, ongewijzigd.'],
  },
  'accountmenu-v2': {
    naam: ['Охайніше меню облікового запису', 'Verfijnd accountmenu'],
    wat: ['Велике фото й імʼя лишаються, кнопки компактні й згруповані, пояснення сховані під ⓘ, справжні прапорці мов, перемикач «Звичайний / Технічний» унизу меню.', 'Grote foto en naam blijven, knoppen compact en gegroepeerd, uitleg achter ⓘ, echte taalvlaggen, wissel «Gewone / Technische» onderaan het menu.'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий вигляд.', 'Zet eerst alleen voor uzelf aan om de nieuwe weergave te proberen.'],
    gevolg: ['Усі дії ті самі; змінюється лише вигляд. Вимкнено — старе меню без змін.', 'Alle acties blijven; alleen het uiterlijk verandert. Uit = het oude menu, ongewijzigd.'],
  },
  'accountmenu-v3': {
    naam: ['Нове меню облікового запису (орбіта світлин, палітра та доступ)', 'Nieuw accountmenu (foto-orbita, palet en toegang)'],
    wat: ['Єдина композиція спадного меню облікового запису: «Орбіта світлин» у шапці (або «Секційна картка» у Налаштуваннях), швидке перемикання палітри кольорів, концентричне кільце часу доступу з трьома умовами завершення технічного простору, вихід у два стовпці з міні-кружечками та масштабування за кутик.', 'Eén samenhangend accountmenu: foto-orbita bovenaan (of sectiekaart via Instellingen), snelle paletwissel, concentrische tijdring met drie duidelijke eindvoorwaarden van de technische ruimte, tweekoloms afmelden met minicirkels en schalen via de hoek.'],
    wanneer: ['Увімкніть спершу лише для себе у «Перемикачах функцій», перевірте обидва режими вигляду в «Налаштування → Налаштувати меню», а далі за потреби відкрийте вибраним людям або всім.', 'Zet eerst alleen voor uzelf aan bij «Functieschakelaars», probeer beide weergaven via «Instellingen → Menu instellen» en open daarna zo nodig voor gekozen mensen of iedereen.'],
    gevolg: ['Вимкнення миттєво повертає попереднє меню облікового запису без втрати сеансів, кольорів чи налаштувань. Перемикач не змінює прав доступу.', 'Uitzetten brengt meteen het vorige accountmenu terug zonder sessies, kleuren of instellingen te verliezen. De schakelaar verandert geen rechten.'],
  },
  'integraties-catalogus-v2': {
    naam: ['Новий каталог інтеграцій (теми й групи)', 'Nieuwe integratiecatalogus (thema’s en groepen)'],
    wat: ['Каталог на «Інтеграціях» групується за темами, а в кожній темі — за справжнім станом: підключені, можна підключити, потребують уваги, потребують налаштування, у розробці. Замість «Скоро» — чесний план.', 'De catalogus op «Integraties» staat per thema en daarbinnen per echte stand: gekoppeld, klaar om te koppelen, vraagt aandacht, instellen nodig, in ontwikkeling. In plaats van «Binnenkort» een eerlijk plan.'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий вигляд.', 'Zet eerst alleen voor uzelf aan om de nieuwe weergave te proberen.'],
    gevolg: ['Усі 160 карток лишаються, нічого не підключається й не відключається само. Вимкнено — старий каталог без змін.', 'Alle 160 kaarten blijven; niets wordt vanzelf gekoppeld of losgekoppeld. Uit = de oude catalogus, ongewijzigd.'],
  },
  'verbindingen-centrum-v2': {
    naam: ['Новий центр підключень («Облікові записи»)', 'Nieuw verbindingencentrum («Accounts»)'],
    wat: ['Сторінка «Облікові записи» у Хмарному сховищі: короткий стан, мої підключення, каталог сервісів, синхронізація та історія, по одному «?» на блок.', 'De pagina «Accounts» in de cloud: korte status, mijn verbindingen, catalogus, synchronisatie en geschiedenis, één «?» per blok.'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати нову сторінку.', 'Zet eerst alleen voor uzelf aan om de nieuwe pagina te proberen.'],
    gevolg: ['Підключення ті самі, нічого не видаляється й не відключається. Вимкнено — стара сторінка «Облікові записи».', 'Dezelfde verbindingen; niets wordt gewist of losgekoppeld. Uit = de oude pagina «Accounts».'],
  },
  'uitrol-weergave-v2': {
    naam: ['Новий вигляд «Оновлення»', 'Nieuwe weergave «Updates»'],
    wat: ['Термінал українською (оригінал завжди доступний), учасники кожного випуску, компактний блок «Хто має доступ до підготовки», історія з групами спроб і діями відновлення, короткий підсумок проблем в «Огляді».', 'Terminal in het Oekraïens (origineel altijd beschikbaar), deelnemers per release, compact blok «Wie heeft toegang tot voorbereiden», geschiedenis met gegroepeerde pogingen en herstelacties, korte probleemsamenvatting op «Overzicht».'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий вигляд.', 'Zet eerst alleen voor uzelf aan om de nieuwe weergave te proberen.'],
    gevolg: ['Розгортання, passkey, перевірки, журнал і відкат ті самі; змінюється лише вигляд. Вимкнено — стара сторінка.', 'Uitrol, passkey, controles, logboek en terugdraaien blijven gelijk; alleen de weergave verandert. Uit = de oude pagina.'],
  },
  'mail-zoeken-v2': {
    naam: ['Новий пошук і фільтри в Пошті', 'Nieuw zoeken en filters in Mail'],
    wat: ['Одна компактна панель пошуку: швидкі фільтри, згруповані умови, зручний вибір періоду. Пошук запускається лише кнопкою «Шукати».', 'Eén compact zoekpaneel: snelle filters, gegroepeerde voorwaarden, eenvoudige periodekeuze. Zoeken start pas met «Zoeken».'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий пошук.', 'Zet eerst alleen voor uzelf aan om het nieuwe zoeken te proberen.'],
    gevolg: ['Умови пошуку, збережені пошуки й результати ті самі; змінюється лише панель. Вимкнено — стара панель фільтрів і «Ще умови».', 'Zoekvoorwaarden, opgeslagen zoekopdrachten en resultaten blijven gelijk; alleen het paneel verandert. Uit = het oude filterpaneel en «Meer voorwaarden».'],
  },
  'mail-dienstbruggen-v1': {
    naam: ['Швидкі міжслужбові дії з листа та вкладень у Пошті', 'Snelle dienstbruggen vanuit berichten en bijlagen in E-mail'],
    wat: ['Додає у відкритому листі та переглядачі вкладень швидкі дії створення нотатки, завдання простору, переходу до звірки, події в календарі та картки клієнта без передавання приватного тексту в адресу сторінки.', 'Voegt in het geopende bericht en de bijlageweergave snelle acties toe voor een notitie, ruimtetaak, afstemming, agenda-afspraak en klantkaart zonder privégegevens in het webadres.'],
    wanneer: ['Увімкніть спершу лише для себе, перевірте переходи з листа у нотатки, календар і картку клієнта в обох просторах, а потім відкрийте іншим.', 'Zet eerst uitsluitend voor uzelf aan, controleer de acties vanuit een bericht naar notities, agenda en klantkaart in beide ruimtes, en open daarna voor anderen.'],
    gevolg: ['Вимкнення прибирає кнопки міжслужбових дій із пошти; раніше створені нотатки, завдання, події й досьє клієнтів зберігаються.', 'Uitschakelen verbergt de brugknoppen in de post; eerder aangemaakte notities, taken, afspraken en klantdossiers blijven bewaard.'],
  },
  'agenda-v3': {
    naam: ['Новий календар (Agenda v3)', 'Nieuwe agenda (Agenda v3)'],
    wat: ['Нова сторінка «Календар»: великий календар, мінікалендар, список календарів, зручний вигляд на телефоні.', 'Nieuwe pagina «Agenda»: grote agenda, minikalender, lijst met agenda’s, prettig op de telefoon.'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий вигляд календаря.', 'Zet eerst alleen voor uzelf aan om de nieuwe agenda te proberen.'],
    gevolg: ['Події, підключення й дозволи ті самі; змінюється лише вигляд. Вимкнено — старий календар без змін.', 'Afspraken, koppelingen en rechten blijven gelijk; alleen het uiterlijk verandert. Uit = de oude agenda, ongewijzigd.'],
  },
  'agenda-koppelingen-v1': {
    naam: ['Двосторонній запис CalDAV, вивантаження ICS і переходи в Календарі', 'Tweerichtings-CalDAV, ICS-uitvoer en sprongen in de Agenda'],
    wat: ['Вмикає збереження й видалення подій у зовнішніх календарях CalDAV із перевіркою прав запису та версії, вивантаження події у файл ICS для календарів лише для читання та швидкі переходи до листів, контакту й нотатки зустрічі.', 'Schakelt opslaan en wissen in externe CalDAV-agenda’s met rechten- en versiecontrole in, biedt ICS-uitvoer voor alleen-lezen agenda’s en voegt snelle sprongen naar berichten, contact en gespreksnotitie toe.'],
    wanneer: ['Увімкніть спершу лише для себе, перевірте запис у підключений календар CalDAV або завантаження ICS та переходи з картки події, а потім відкрийте для всіх.', 'Zet eerst uitsluitend voor uzelf aan, controleer het schrijven naar een gekoppelde CalDAV-agenda of ICS-uitvoer en de sprongen vanuit een afspraak, en open daarna voor iedereen.'],
    gevolg: ['Вимкнення залишає зовнішні календарі CalDAV у режимі читання й ховає додаткові переходи без втрати підписок чи подій.', 'Uitschakelen houdt externe CalDAV-agenda’s op alleen-lezen en verbergt de extra sprongen zonder abonnementen of afspraken te verliezen.'],
  },
  'meldingen-v2': {
    naam: ['Новий центр сповіщень', 'Nieuw meldingencentrum'],
    wat: ['Компактний список: повтори зливаються в один рядок, окремий лічильник «потребує уваги», правила для кожного сервісу й облікового запису, «Не турбувати».', 'Compacte lijst: herhalingen worden één regel, aparte teller «vraagt aandacht», regels per dienst en account, «Niet storen».'],
    wanneer: ['Увімкніть спершу лише для себе, щоб спробувати новий центр сповіщень.', 'Zet eerst alleen voor uzelf aan om het nieuwe meldingencentrum te proberen.'],
    gevolg: ['Сповіщення ті самі, нічого не видаляється. Важливі сповіщення безпеки не можна приглушити. Вимкнено — старий центр.', 'Dezelfde meldingen, niets wordt gewist. Belangrijke beveiligingsmeldingen kunnen niet gedempt worden. Uit = het oude centrum.'],
  },
  'meldingen-uitleg-v3': {
    naam: ['Зрозумілі сповіщення й розмір панелі', 'Begrijpelijke meldingen en paneelgrootte'],
    wat: ['У кожному сповіщенні: хто, що саме, коли, чому, чим загрожує й що робити, плюс кнопки швидких дій (відкрити, переглянути зміну, відкликати, вимкнути цей тип). Розмір тексту й панелі можна обрати.', 'In elke melding: wie, wat precies, wanneer, waarom, wat het gevolg is en wat te doen, plus snelle acties (openen, wijziging bekijken, intrekken, dit soort uitzetten). Tekst- en paneelgrootte instelbaar.'],
    wanneer: ['Потрібен увімкнений «Новий центр сповіщень». Увімкніть спершу лише для себе.', 'Vereist «Nieuw meldingencentrum». Zet eerst alleen voor uzelf aan.'],
    gevolg: ['Сповіщення ті самі. Небезпечні дії (відкликати, заборонити) ведуть на сторінку, де їх треба підтвердити; самі не виконуються. Вимкнено — як зараз.', 'Dezelfde meldingen. Gevaarlijke acties (intrekken, verbieden) leiden naar de pagina waar u ze bevestigt; ze gebeuren nooit vanzelf. Uit = zoals nu.'],
  },
  'ruimtes-scheiding': {
    naam: ['Суворе розділення просторів', 'Strikte scheiding van de ruimtes'],
    wat: ['Технічний простір працює лише, поки ви увійшли на сайт у цьому самому вході.', 'De technische ruimte werkt alleen zolang u in dezelfde aanmelding op de site bent.'],
    wanneer: ['Увімкніть, щоб перевірити нове, суворіше розділення звичайного й технічного простору.', 'Zet aan om de nieuwe, strengere scheiding van gewone en technische ruimte te proberen.'],
    gevolg: ['Після виходу з сайту технічний простір закривається сам; журнали ведуться окремо. Прав не додає.', 'Na afmelden sluit de technische ruimte vanzelf; logboeken apart. Geeft geen rechten.'],
  },
  'ssh-certificaat': {
    naam: ['Кнопка «Сертифікат SSH»', 'Knop «SSH-certificaat»'],
    wat: ['Показує в технічному профілі кнопку для короткого сертифіката входу на сервер.', 'Toont in het technisch profiel een knop voor een kort certificaat om op de server in te loggen.'],
    wanneer: ['Увімкніть, якщо хочете спробувати вхід на сервер через сайт.', 'Zet aan als u inloggen op de server via de site wilt proberen.'],
    gevolg: ['З’явиться лише кнопка; підписати сертифікат можна тільки з окремим дозволом. Прав не додає.', 'Alleen de knop verschijnt; ondertekenen kan alleen met een aparte toestemming. Geeft geen rechten.'],
  },
  'tech-ruimtes-v2': {
    naam: ['Два простори одного облікового запису (нова версія)', 'Twee ruimtes van één account (nieuwe versie)'],
    wat: ['Звичайний і технічний простір поруч: три терміни, пауза, перемикач угорі.', 'Gewone en technische ruimte naast elkaar: drie termijnen, pauze, schakelaar bovenaan.'],
    wanneer: ['Увімкніть, щоб працювати з новим перемикачем просторів.', 'Zet aan om met de nieuwe ruimteschakelaar te werken.'],
    gevolg: ['Змінюється лише вигляд і порядок входу в технічний простір. Прав не додає й не забирає.', 'Alleen het uiterlijk en de manier van binnengaan veranderen. Geeft of neemt geen rechten.'],
  },
  'tech-ruimtes-v2-schaduw': {
    naam: ['Тихе порівняння перевірок', 'Stille vergelijking van controles'],
    wat: ['Сайт тихо порівнює стару й нову перевірку доступу і записує розбіжності в журнал.', 'De site vergelijkt stil de oude en nieuwe toegangscontrole en schrijft verschillen in het logboek.'],
    wanneer: ['Увімкніть перед переходом на нову версію, щоб побачити, чи щось відрізняється.', 'Zet aan vóór de overstap naar de nieuwe versie, om te zien of er iets verschilt.'],
    gevolg: ['Для вас нічого не змінюється; лише з’являються записи в журналі.', 'Voor u verandert niets; er komen alleen regels in het logboek.'],
  },
  'werkblad-v3': {
    naam: ['Новий робочий стіл', 'Nieuw werkblad'],
    wat: ['Вільне полотно: значки й вікна можна ставити будь-де, окремо для ПК, планшета й телефона.', 'Vrij vlak: pictogrammen en vensters overal neerzetten, apart voor pc, tablet en telefoon.'],
    wanneer: ['Увімкніть, щоб спробувати новий робочий стіл.', 'Zet aan om het nieuwe werkblad te proberen.'],
    gevolg: ['Вимкнення повертає старий стіл; ваші розкладки не видаляються. Прав не додає.', 'Uitzetten geeft het oude werkblad terug; uw indelingen blijven bewaard. Geeft geen rechten.'],
  },
  'werkblad-blokken': {
    naam: ['Блоки на робочому столі', 'Blokken op het werkblad'],
    wat: ['Значки можна групувати в блоки (і блок у блоці) з власним розміром.', 'Pictogrammen in blokken groeperen (ook blok in blok) met een eigen grootte.'],
    wanneer: ['Увімкніть, щоб спробувати блоки.', 'Zet aan om blokken te proberen.'],
    gevolg: ['Вимкнення ховає блоки, але не видаляє їх. Прав не додає.', 'Uitzetten verbergt de blokken maar wist ze niet. Geeft geen rechten.'],
  },
  'klantrelatiebeheer-v1': {
    naam: ['Клієнтські взаємини', 'Klantrelatiebeheer'],
    wat: ['Середовище клієнтських взаємин: зашифровані власним ключем досьє клієнтів, угоди за етапами, історія взаємодій, подальші завдання, розрахунок кошторису та безпечний зв’язок із поштою, хмарним сховищем і календарем.', 'Klantrelatiebeheer: met uw eigen gegevenssleutel versleutelde klantdossiers, verkoopkansen per fase, contactgeschiedenis, vervolgtaken, begroting en veilige koppeling met e-mail, cloudopslag en agenda.'],
    wanneer: ['Увімкніть спершу лише для себе в «Перемикачах функцій», перевірте досьє клієнтів, угоди й завдання за відкритого сховища ключів, а потім відкрийте для вибраних людей або всіх.', 'Zet eerst alleen voor uzelf aan bij «Functieschakelaars», controleer klantdossiers, verkoopkansen en taken met geopende sleutelkluis, en open daarna voor gekozen mensen of iedereen.'],
    gevolg: ['Вимкнення негайно закриває доступ до маршрутів та екрана клієнтських взаємин без втрати чи зміни збережених зашифрованих досьє. Прав доступу перемикач не додає.', 'Uitschakelen sluit meteen de routes en het scherm van klantrelatiebeheer zonder verlies of wijziging van de versleutelde dossiers. De schakelaar geeft geen extra rechten.'],
  },
  // CONSOL-001 / Віха M4 (0319..0320, 0324..0329): робочий стіл, соцмережі, перехідники, картотека «Звірка», ШІ, програмні інтерфейси, MCP та архів Telegram.
  'werkblad-snelkoppelingen-v1': {
    naam: ['Власні ярлики на робочому столі між пристроями', 'Eigen snelkoppelingen op het werkblad tussen apparaten'],
    wat: ['Зберігає власні ярлики користувача на робочому столі в поточному просторі та синхронізує їх між комп’ютером, планшетом і телефоном.', 'Bewaart eigen snelkoppelingen op het werkblad binnen de huidige ruimte en synchroniseert ze tussen computer, tablet en telefoon.'],
    wanneer: ['Потребує увімкненого «Нового робочого столу». Увімкніть спершу для себе та перевірте додавання й перейменування ярликів.', 'Vereist «Nieuw werkblad». Zet eerst voor uzelf aan en controleer het toevoegen en hernoemen van snelkoppelingen.'],
    gevolg: ['Вимкнення зупиняє серверну синхронізацію нових ярликів без видалення вже збережених записів у просторі. Прав доступу перемикач не змінює.', 'Uitschakelen stopt de serversynchronisatie van nieuwe snelkoppelingen zonder reeds bewaarde items in de ruimte te wissen. Verandert geen rechten.'],
  },
  'social-overzicht-v1': {
    naam: ['Служба «Соціальні мережі»', 'Dienst «Sociale netwerken»'],
    wat: ['Відкриває єдиний огляд підключених каналів Telegram, Discord і GitHub, метаданих імпортованих архівів світлин та власних профілів і чернеток публікацій у межах простору.', 'Opent één overzicht van gekoppelde Telegram-, Discord- en GitHub-kanalen, metadata van geïmporteerde fotoarchieven en eigen profielen en publicatieconcepten binnen de ruimte.'],
    wanneer: ['Увімкніть спершу лише для себе в «Перемикачах функцій», перевірте відображення каналів і збереження чернеток, а потім за потреби відкрийте іншим.', 'Zet eerst alleen voor uzelf aan bij «Functieschakelaars», controleer kanalen en concepten en stel daarna zo nodig open voor anderen.'],
    gevolg: ['Вимкнення негайно закриває маршрути й екран служби «Соціальні мережі», зберігаючи всі створені профілі та чернетки в просторі.', 'Uitschakelen sluit meteen de routes en het scherm van «Sociale netwerken», terwijl alle aangemaakte profielen en concepten bewaard blijven.'],
  },
  'integraties-adapter-opslaan-v1': {
    naam: ['Збереження підключень перехідників у Майстрі інтеграцій', 'Adapterkoppelingen bewaren in de koppelwizard'],
    wat: ['Дозволяє після успішної живої перевірки зашифровано зберегти підключення Nextcloud (WebDAV), S3 або MQTT у вашому просторі та показувати службу серед під’єднаних.', 'Maakt het mogelijk om na een geslaagde verbindingstest een Nextcloud- (WebDAV), S3- of MQTT-koppeling versleuteld in uw ruimte te bewaren en bij «Gekoppeld» te tonen.'],
    wanneer: ['Увімкніть спершу для себе, перевірте збереження, повторну перевірку стану та від’єднання перехідника в каталозі інтеграцій.', 'Zet eerst voor uzelf aan en controleer bewaren, opnieuw testen en loskoppelen van een adapter in de integratiecatalogus.'],
    gevolg: ['Вимкнення прибирає дію збереження нових перехідників у майстрі без видалення чи розшифрування вже збережених підключень.', 'Uitschakelen verbergt het bewaren van nieuwe adapters in de wizard zonder bestaande versleutelde koppelingen te wissen.'],
  },
  'afstemming-volledig-v1': {
    naam: ['Повне оснащення картотеки «Звірка»', 'Volledige uitrusting van kartotheek «Afstemming»'],
    wat: ['Додає загальну стрічку подій усіх карток, розбір чернетки задуму за згодою людини, читання вкладень PDF і зображень, безпечні внутрішні проби маршрутів та зіставлення з координацією.', 'Voegt de gezamenlijke gebeurtenissenstroom, idee-ontleding na toestemming, tekstlezing uit PDF- en beeldbijlagen, veilige interne routecontroles en afstemming met orchestratie toe.'],
    wanneer: ['Потребує увімкненої «Нової Звірки». Увімкніть для себе, щоб користуватися повним набором інструментів картотеки розвитку.', 'Vereist «Nieuwe afstemming». Zet voor uzelf aan om alle hulpmiddelen van de ontwikkelkartotheek te gebruiken.'],
    gevolg: ['Вимкнення повертає базовий набір вкладок без видалення створених карток, доказів, вкладень чи історії подій.', 'Uitschakelen keert terug naar de basisweergave zonder aangemaakte kaarten, bewijsstukken, bijlagen of geschiedenis te wissen.'],
  },
  'ai-chat-apparaatkeuze-v1': {
    naam: ['Вибір цільового пристрою у вікні розмови ШІ', 'Keuze van doelapparaat in het AI-gespreksvenster'],
    wat: ['Показує у вікні розмови «ШІ для вас» зручний вибір під’єднаного комп’ютера в поточному просторі, щоб команди виконувалися саме на обраному пристрої.', 'Toont in het gespreksvenster «AI voor u» een duidelijke keuze van de verbonden computer in de huidige ruimte, zodat opdrachten op het gekozen apparaat lopen.'],
    wanneer: ['Увімкніть, коли до облікового запису під’єднано один або кілька комп’ютерів і потрібно явно обирати цільовий пристрій.', 'Zet aan wanneer één of meer computers aan het account gekoppeld zijn en u het doelapparaat uitdrukkelijk wilt kiezen.'],
    gevolg: ['Вимкнення ховає перемикач пристрою у вікні розмови; дозволи й підключення комп’ютерів не змінюються.', 'Uitschakelen verbergt de apparaatkiezer in het gespreksvenster; toestemmingen en apparaatkoppelingen blijven ongewijzigd.'],
  },
  'api-platform-lees-v1': {
    naam: ['Області машинного читання платформи програмних інтерфейсів', 'Machineleesscopes op het programmaverbindingsplatform'],
    wat: ['Дозволяє випускати машинні ключі доступу з трьома областями лише для читання у власному просторі: пошта, події календаря та метадані файлів без вмісту.', 'Maakt het mogelijk om machinesleutels uit te geven met drie alleen-lezen scopes binnen de eigen ruimte: e-mail, agenda-afspraken en bestandsmetadata zonder inhoud.'],
    wanneer: ['Увімкніть лише тоді, коли зовнішньому сценарію власника потрібен контрольований доступ на читання з миттєвим відкликанням ключа.', 'Zet alleen aan wanneer een eigen extern script gecontroleerde leestoegang met onmiddellijke intrekking nodig heeft.'],
    gevolg: ['Руйнівні області залишаються суворо забороненими. Вимкнення приховує вибір нових областей читання в інтерфейсі без зміни прав облікового запису.', 'Ingrijpende schrijfbereiken blijven strikt verboden. Uitschakelen verbergt de keuze van nieuwe leesscopes in het scherm zonder accountrechten te wijzigen.'],
  },
  'mcp-bronnen-live-v1': {
    naam: ['Живий стан джерел на панелі знарядь ШІ', 'Actuele koppelingsstatus van bronnen in het AI-hulpmiddelenpaneel'],
    wat: ['Показує на панелі знарядь ШІ справжній стан підключення внутрішнього диска сайту, пошти Microsoft Outlook та сховища OneDrive у поточному просторі.', 'Toont in het AI-hulpmiddelenpaneel de werkelijke koppelingsstatus van de interne siteschijf, Microsoft Outlook-post en OneDrive-opslag in de huidige ruimte.'],
    wanneer: ['Увімкніть спершу для себе, щоб бачити на панелі знарядь актуальну готовність підключених служб.', 'Zet eerst voor uzelf aan om in het hulpmiddelenpaneel direct de actuele gereedheid van gekoppelde diensten te zien.'],
    gevolg: ['Вимкнення повертає статичні позначки джерел без жодного впливу на дозволи інструментів чи підключення пошти й хмари.', 'Uitschakelen toont weer de vaste bronlabels zonder invloed op hulpmiddelrechten of e-mail- en cloudkoppelingen.'],
  },
  'ai-prijzen-ophalen': {
    naam: ['Орієнтовні ціни рушіїв ШІ з відкритого переліку моделей', 'Richtprijzen van AI-motoren uit openbare modellenlijst'],
    wat: ['Раз на добу у фоновому режимі оновлює орієнтовні розцінки спільних і особистих рушіїв ШІ для пошти за відкритим переліком моделей OpenRouter без ключа та без передавання жодних даних користувачів чи листів.', 'Haalt één keer per dag op de achtergrond richtprijzen van gedeelde en persoonlijke AI-motoren voor e-mail op uit de openbare modellenlijst van OpenRouter, zonder sleutel en zonder gebruikers- of berichtgegevens mee te sturen.'],
    wanneer: ['Типово увімкнено для зручності власника й користувачів. Вимкніть, якщо сервер не повинен робити навіть цього знеособленого зовнішнього запиту.', 'Standaard ingeschakeld voor het gemak van eigenaar en gebruikers. Zet uit als de server ook dit anonieme externe verzoek niet mag uitvoeren.'],
    gevolg: ['Вимкнення припиняє зовнішні запити за цінами та залишає поруч із кожним постачальником лише прямі посилання на офіційні сторінки тарифів. Робота самих рушіїв не змінюється.', 'Uitschakelen stopt het ophalen van prijzen en toont bij elke aanbieder uitsluitend rechtstreekse verwijzingen naar de officiële tariefpagina’s. De werking van de motoren verandert niet.'],
  },
  'uitrol-telegram-koppeling-v1': {
    naam: ['Посилання на тему групи та пояснення випуску в архіві Telegram', 'Groepstopiclink en uitgave-uitleg in het Telegram-archief'],
    wat: ['Дозволяє вставити посилання на повідомлення в групі Telegram для автоматичного заповнення ідентифікатора групи й теми, надсилає пробний файл під час перевірки зв’язку та додає двомовне пояснення випуску.', 'Ontleedt een geplakte Telegram-berichtlink automatisch naar groeps- en topic-id, stuurt een proefbestand bij de verbindingstest en voegt tweetalige uitgave-uitleg toe.'],
    wanneer: ['Увімкніть для адміністратора оновлень під час налаштування захищеного архівування випусків у групу Telegram із темами.', 'Zet aan voor het inrichten van het versleutelde releasearchief in een Telegram-groep met onderwerpen.'],
    gevolg: ['Вимкнення ховає допоміжне поле розбору посилання на сторінці налаштувань без зміни збережених ключів, архівів чи приймача подій.', 'Uitschakelen verbergt het hulpveld voor linkontleding zonder bewaarde sleutels, archieven of de webhook te veranderen.'],
  },
  'melding-verbinding-bewijs-v1': {
    naam: ['Докази та хронологія перерв зв’язку з сервером у центрі сповіщень', 'Bewijs en tijdlijn van verbindingsonderbrekingen in het meldingencentrum'],
    wat: ['Зберігає кожну спробу під час перерви зв’язку зі службою або втрати мережі як постійний очищений доказ, не видаляє подію з історії після відновлення, синхронізує завершені інциденти в базу даних і дозволяє згорнути картку зв’язку в компактну смугу.', 'Bewaart elke poging tijdens een verbindingsonderbreking of netwerkuitval als geschoond bewijs, houdt het incident na herstel zichtbaar in de meldingsgeschiedenis, synchroniseert afgeronde incidenten naar de database en laat de kaart tot een compacte balk inklappen.'],
    wanneer: ['Типово увімкнено для формування повної хронології доступності служб та зручної роботи на телефоні й комп’ютері.', 'Standaard ingeschakeld voor een volledige tijdlijn van dienstbeschikbaarheid en rustig gebruik op telefoon en computer.'],
    gevolg: ['Вимкнення зупиняє запис нових хронологій спроб і повертає базовий вигляд повідомлення про зв’язок без видалення вже збережених історичних записів.', 'Uitschakelen stopt het vastleggen van nieuwe pogingstijdlijnen en toont de basisweergave zonder reeds opgeslagen incidenten te wissen.'],
  },
  'melding-kapsel-aflevering-v1': {
    naam: ['Капсульний вигляд сповіщень та квитанції доставки й перегляду (✓ / ✓✓)', 'Capsuleweergave van meldingen en aflever- en leesbewijzen (✓ / ✓✓)'],
    wat: ['Подає сповіщення у спокійних згорнутих капсулах без зайвих кнопок (до двох рядків лише для рішень власника), фіксує реальну доставку в панель однією галочкою (✓) та перегляд на екрані двома галочками (✓✓), змахуванням переносить в архів і дає адміністраторові звіт про доставку сповіщень.', 'Toont meldingen als rustige ingeklapte capsules zonder knoppenruis (hoogstens twee regels voor bevestigingen), legt echte paneelaflevering vast met één vinkje (✓) en schermweergave met twee vinkjes (✓✓), archiveert met vegen en biedt beheer een afleveroverzicht.'],
    wanneer: ['Типово увімкнено для чистого візуального сприйняття сповіщень і прозорого контролю доставки (зокрема автоматично заархівованих за правилами фільтрів).', 'Standaard ingeschakeld voor een rustig meldingsbeeld en inzicht in aflevering en lezing (ook bij automatisch gearchiveerde meldingen).'],
    gevolg: ['Вимкнення повертає розгорнутий картковий вигляд без видалення вже збережених у базі даних міток доставки й прочитання.', 'Uitschakelen herstelt de uitgeklapte kaartweergave zonder eerder opgeslagen aflever- en leestijdstippen te wissen.'],
  },
  'eigen-domeinen-v1': {
    naam: ['Власні латинські та кириличні домени, мовні шляхи, пошта й постачальники DNS', 'Eigen Latijnse en cyrillische domeinen, taalpaden, e-mail en DNS-aanbieders'],
    wat: ['Дозволяє прив’язувати власні латинські та кириличні домени користувачів з випуском сертифікатів за запитом після підтвердження DNS TXT, налаштовувати піддомени й мовні шляхи сторінок, входити через PKCE або прямий ключ доступу домену, підключати пошту зі своїм доменом і керувати 10 постачальниками DNS та зоною BIND.', 'Maakt het mogelijk eigen Latijnse en cyrillische gebruikersdomeinen te koppelen met TLS-uitgifte op aanvraag na DNS-TXT-bevestiging, subdomeinen en taalpaden in te stellen, aan te melden via PKCE of een rechtstreekse domein-passkey, e-mail op eigen domein te verbinden en 10 DNS-aanbieders plus BIND-zones te beheren.'],
    wanneer: ['Увімкніть спочатку для себе, щоб перевірити майстер прив’язки доменів, поштовий перевіряльник та редактор зони, а потім відкрийте для схвалених користувачів.', 'Zet eerst voor uzelf aan om de domeinkoppeling, e-mailcontrole en zonebewerker te toetsen en stel daarna open voor goedgekeurde gebruikers.'],
    gevolg: ['Вимкнення приховує керування доменами в інтерфейсі та призупиняє приймання нових запитів на власних доменах без видалення збережених доменів, маршрутів, знімків зони чи ключів у Sleutelkluis; системний контур *.tarasevych.com не змінюється.', 'Uitschakelen verbergt het domeinbeheer in de weergave en pauzeert nieuwe verzoeken op eigen domeinen zonder bewaarde domeinen, routes, zonemomentopnamen of sleutels in de Sleutelkluis te wissen; de systeemomgeving *.tarasevych.com blijft ongewijzigd.'],
  },
  'github-werkruimte-volledig': {
    naam: ['Єдиний інтегрований робочий простір GitHub із живим контекстом ШІ та міжслужбовими мостами', 'Geïntegreerde GitHub-werkruimte met actuele AI-context en dienstbruggen'],
    wat: ['Вмикає розширену автоматичну синхронізацію активного робочого контексту GitHub для помічників штучного інтелекту, безшовне поєднання зі сповіщеннями, поштою, календарем і пристроями та поглиблений пульт адміністрування інтеграції GitHub.', 'Activeert uitgebreide automatische synchronisatie van de actieve GitHub-werkcontext voor AI-assistenten, naadloze koppeling met meldingen, e-mail, agenda en apparaten en het verdiepte beheeroverzicht voor GitHub.'],
    wanneer: ['Увімкніть спершу для себе під час перевірки інтегрованого робочого простору GitHub на сторінці запитів на злиття та суміжних розділах, а після перевірки відкрийте для всіх користувачів простору.', 'Zet eerst voor uzelf aan om de geïntegreerde GitHub-werkruimte op samenvoegingen en verwante onderdelen te toetsen en stel daarna open voor alle gebruikers.'],
    gevolg: ['Вимкнення зупиняє автоматичне фонове збагачення міжслужбових мостів без видалення збережених підключень, облікових записів, зв’язків календаря чи пошти; базова робота з GitHub залишається незмінною.', 'Uitschakelen stopt de automatische achtergrondverrijking van de dienstbruggen zonder bewaarde koppelingen, accounts, agenda- of postverwijzingen te wissen; de basiswerking van GitHub blijft behouden.'],
  },
  'agenten-systeem-v1': {
    naam: ['Центральна система керування агентами ШІ Mijn Ruimte', 'Centraal AI-agentenbeheersysteem van Mijn Ruimte'],
    wat: ['Перетворює сторінку підключення ШІ на єдине центральне середовище керування всіма 14 агентами: канонічний реєстр можливостей, спільна модель знань про Mijn Ruimte, 15 розділів керування окремим агентом (призупинення, строк доступу, служби, піктограма, простори), контрольована взаємодія агентів, робочі послідовності автоматизації та адміністративний огляд.', 'Vormt de AI-koppelingspagina om tot één centrale beheeromgeving voor alle 14 agenten: canoniek mogelijkhedenregister, gedeeld Mijn Ruimte-kennismodel, 15 beheeronderdelen per agent (pauze, vervaldatum, diensten, icoon, ruimtes), gecontroleerde samenwerking, automatiseringsstromen en beheeroverzicht.'],
    wanneer: ['Увімкніть спочатку для себе, щоб перевірити центральне керування агентами, реєстр можливостей і робочі послідовності, а після перевірки відкрийте для схвалених користувачів.', 'Zet eerst voor uzelf aan om het centrale agentenbeheer, mogelijkhedenregister en automatiseringsstromen te toetsen en open daarna voor goedgekeurde gebruikers.'],
    gevolg: ['Вимкнення повертає класичний вигляд сторінки підключень ШІ та призупиняє нові маршрути центральної системи без видалення збережених налаштувань агентів, джерел знань чи робочих послідовностей.', 'Uitschakelen herstelt de klassieke weergave van AI-koppelingen en pauzeert de nieuwe routes van het centrale systeem zonder bewaarde agentinstellingen, kennisbronnen of automatiseringsstromen te wissen.'],
  },
  // KOPPELAARS-001 (03.12.2026): з'єднувачі /zcode і /antigravity v2 (міграція 0352). · Koppelaars /zcode en /antigravity v2.
  'koppelaar-zcode-v1': {
    naam: ["З'єднувач ZCode за адресою /zcode", 'Koppelaar ZCode op /zcode'],
    wat: ['Показує ZCode в Агенти → Конектори й відкриває адресу https://mcp.tarasevych.com/zcode. Основний вхід — ключ tvh_, прив\'язаний до ZCode: лише читання, лише приватний простір. OAuth — лише через локальну адресу loopback.', 'Toont ZCode in Agenten → Connectors en opent https://mcp.tarasevych.com/zcode. Hoofdweg: een aan ZCode gebonden tvh_-sleutel, alleen lezen, alleen privéruimte. OAuth alleen via een lokaal loopback-adres.'],
    wanneer: ['Увімкніть спершу для себе, щоб підключити ZCode на своєму комп\'ютері, потім для всіх.', 'Zet eerst voor uzelf aan om ZCode op uw computer te koppelen, daarna voor iedereen.'],
    gevolg: ['Вимкнення ховає ZCode в усіх списках, а /zcode відповідає 404; ключі ZCode перестають діяти, інші агенти не змінюються.', 'Uitzetten verbergt ZCode overal en /zcode antwoordt 404; ZCode-sleutels werken niet meer, andere agenten blijven gelijk.'],
  },
  'koppelaar-antigravity-v2': {
    naam: ['Antigravity: документовані адреси повернення OAuth', 'Antigravity: gedocumenteerde OAuth-terugkeeradressen'],
    wat: ['Дозволяє для агента Antigravity лише дві документовані адреси повернення OAuth (antigravity.google), точним збігом. Локальна адреса loopback діє й без прапорця.', 'Staat voor de agent Antigravity alleen de twee gedocumenteerde OAuth-terugkeeradressen (antigravity.google) toe, als exacte gelijke tekenreeks. Loopback werkt ook zonder vlag.'],
    wanneer: ['Увімкніть, коли підключаєте Antigravity через вхід OAuth у браузері.', 'Zet aan wanneer u Antigravity via OAuth in de browser koppelt.'],
    gevolg: ['Вимкнення знову відкидає ці адреси; підключення через loopback і mcp_config.json лишаються.', 'Uitzetten weigert deze adressen weer; koppelen via loopback en mcp_config.json blijft werken.'],
  },
  'aanmelden-github-en-kluis-v1': {
    naam: ['Розумний вхід через GitHub і веб-ключі OAuth', 'Slim aanmelden via GitHub en OAuth-webkluis'],
    wat: ['Додає вхід і реєстрацію через GitHub з вибором користувача («Лише вхід» або «Вхід + сховища коду»), налаштування ключів GitHub/Microsoft/Apple через веб-інтерфейс у Сховищі секретів, кілька акаунтів на профіль, виявлення споріднених профілів, безвтратне злиття і 8 опцій автовидалення за неактивністю.', 'Voegt aanmelden en registreren via GitHub met eigen rechtenkeuze toe («Alleen aanmelden» of «Aanmelden + codeopslag»), webbheer van OAuth-sleutels in de kluis, meerdere koppelingen per profiel, verwante profielen, verliesvrij samenvoegen en 8 keuzes voor inactiviteitsopschoning.'],
    wanneer: ['Після додавання ключів OAuth і проходження самоперевірки на сторінці «Способи входу».', 'Nadat de OAuth-sleutels zijn toegevoegd en de zelftest bij «Aanmeldmethoden» is geslaagd.'],
    gevolg: ['Вимкнення ховає кнопки GitHub-входу та панель споріднених профілів без видалення прив’язок чи налаштувань неактивності.', 'Uitschakelen verbergt GitHub-aanmelding en het verwantschapspaneel zonder koppelingen of inactiviteitsbeleid te wissen.'],
  },
  'koppelaar-cursor-v1': {
    naam: ['Cursor: плагін, суворий вхід і ключ для /cursor', 'Cursor: plug-in, strikte aanmelding en sleutel voor /cursor'],
    wat: ['Показує на сторінці Cursor кнопки плагіна (кабінет Cursor → Plugins & MCPs) і ключа tvh_, а на картці в Агенти → Конектори — рядок «Плагін Cursor». Для Cursor діють лише дві документовані адреси повернення входу. Ключ tvh_ для Cursor діє лише на /cursor: лише читання, лише приватний простір.', 'Toont op de pagina van Cursor knoppen voor de plug-in (dashboard van Cursor → Plugins & MCPs) en voor een tvh_-sleutel, en op de kaart in Agenten → Connectors de regel «Plug-in Cursor». Voor Cursor gelden alleen de twee gedocumenteerde terugkeeradressen. De tvh_-sleutel voor Cursor werkt alleen op /cursor: alleen lezen, alleen privéruimte.'],
    wanneer: ['Увімкніть, коли додаєте плагін Mijn Ruimte в Cursor або підключаєте хмарні агенти Cursor ключем.', 'Zet aan wanneer u de plug-in Mijn Ruimte aan Cursor toevoegt of cloudagenten van Cursor met een sleutel koppelt.'],
    gevolg: ['Вимкнення повертає попередню поведінку: вхід Cursor як раніше, ключі для Cursor перестають діяти, кнопок плагіна не видно. Інші агенти не змінюються.', 'Uitzetten brengt het oude gedrag terug: aanmelden van Cursor zoals vroeger, sleutels voor Cursor werken niet meer, geen plug-inknoppen. Andere agenten blijven gelijk.'],
  },
  // PCKOP-001 (04.12.2026, міграція 0358): вибір способу підключення ПК.
  'pc-koppelen-v1': {
    naam: ['Підключення ПК з вибором способу', 'PC koppelen met keuze van methode'],
    wat: ['На сторінці підключення пристроїв з’являються картки способів для Windows, macOS і Linux та кнопка створення одноразового коду з готовою командою.', 'Op de pagina voor het koppelen van apparaten verschijnen kaarten met methoden voor Windows, macOS en Linux en een knop die een eenmalige code met kant-en-klare opdracht maakt.'],
    wanneer: ['Увімкніть спершу для себе й випробуйте на справжньому ПК. Потім — для всіх.', 'Zet eerst voor uzelf aan en probeer op een echte pc. Daarna voor iedereen.'],
    gevolg: ['Вимкнення повертає попередній покроковий майстер без карток. Підключені пристрої лишаються.', 'Uitschakelen brengt de vorige stap-voor-stap-wizard zonder kaarten terug. Gekoppelde apparaten blijven.'],
  },
  // SLKAART-001 (05.12.2026, міграція 0359): карта ключів на сторінці «Секрети й ключі».
  'sleutelkaart-v1': {
    naam: ['Карта ключів на сторінці «Секрети й ключі»', 'Sleutelkaart op de pagina «Geheimen en sleutels»'],
    wat: ['Додає вкладку «Карта ключів»: для кожного виду даних один рядок — яким ключем зашифровано, де лежить ключ, хто може відкрити, як відновити й що буде на власному сервері. Лише назви, жодних значень.', 'Voegt het tabblad «Sleutelkaart» toe: per soort gegevens één regel — met welke sleutel versleuteld, waar de sleutel ligt, wie kan openen, hoe herstellen en wat er op een eigen server gebeurt. Alleen namen, geen waarden.'],
    wanneer: ['Увімкніть спершу для себе й перегляньте карту з телефона за переліком з інструкції. Потім — для всіх адміністраторів.', 'Zet eerst voor uzelf aan en bekijk de kaart op de telefoon volgens de lijst uit de instructie. Daarna voor alle beheerders.'],
    gevolg: ['Вимкнення ховає вкладку «Карта ключів». Самі ключі й секрети не змінюються.', 'Uitschakelen verbergt het tabblad «Sleutelkaart». De sleutels en geheimen zelf veranderen niet.'],
  },
  // SLKAART-001 (05.12.2026, міграція 0359): сталі посилання /go/<назва>.
  'vaste-links-v1': {
    naam: ['Сталі посилання /go/<назва>', 'Vaste links /go/<naam>'],
    wat: ['Адреси виду hub.tarasevych.com/go/updates завжди ведуть туди, де сторінка зараз, навіть після переробки сайту. Агенти й інструкції використовують лише їх. На сторінці «Секрети й ключі» з’являється вкладка з переліком і кнопкою «Копіювати».', 'Adressen als hub.tarasevych.com/go/updates leiden altijd naar de huidige plaats van een pagina, ook na een verbouwing van de site. Agenten en instructies gebruiken alleen deze. Op «Geheimen en sleutels» verschijnt een tabblad met de lijst en een knop «Kopiëren».'],
    wanneer: ['Увімкніть для всіх, коли перевірите з телефона, що кілька посилань із переліку відкривають правильні сторінки.', 'Zet aan voor iedereen zodra u op de telefoon hebt gecontroleerd dat enkele links uit de lijst de juiste pagina’s openen.'],
    gevolg: ['Вимкнення: адреси /go знову дають «сторінку не знайдено», вкладка зникає. Інші сторінки не змінюються.', 'Uitschakelen: adressen /go geven weer «pagina niet gevonden», het tabblad verdwijnt. Andere pagina’s veranderen niet.'],
  },
  // GEHSTAND-001 (03.12.2026, міграція 0356): справжній показник пам’яті в блоці «Сервер».
  'geheugenstand-v1': {
    naam: ['Справжня зайнятість пам’яті в блоці «Сервер»', 'Echte geheugenbezetting in het blok «Server»'],
    wat: ['Блок «Сервер» на Робочому столі показує, скільки пам’яті займають програми (без кешу), окремо кеш і запас на диску. Є одна підказка «?»: кеш система тримає, щоб сайт працював швидше, і звільняє його сама, щойно треба програмам.', 'Het blok «Server» op het Werkblad toont hoeveel geheugen de programma’s innemen (zonder cache), en apart de cache en de reserve op schijf. Er is één toelichting «?»: de cache houdt het systeem bij zodat de site sneller werkt, en geeft die vanzelf vrij zodra programma’s het nodig hebben.'],
    wanneer: ['Увімкніть спершу для себе, відкрийте технічний простір Робочого столу й перевірте блок «Сервер» за переліком з інструкції. Потім — для всіх.', 'Zet eerst voor uzelf aan, open de technische ruimte van het Werkblad en controleer het blok «Server» volgens de lijst uit de instructie. Daarna voor iedereen.'],
    gevolg: ['Вимкнення після оновлення сторінки повертає попередню одну цифру (зайнятість разом із кешем). Інші блоки не змінюються.', 'Uitschakelen brengt na het herladen van de pagina het vorige ene cijfer terug (bezetting inclusief cache). Andere blokken veranderen niet.'],
  },
  // KERN-GRAF-001 (07.12.2026, міграція 0362): міжслужбовий граф зв’язків mr:// та панель у 9 службах.
  'ecosysteem-koppelingen-v1': {
    naam: ['Міжслужбові зв’язки ресурсів (mr://)', 'Dienstoverstijgende bronkoppelingen (mr://)'],
    wat: [
      'Показує у 9 службах блок пов’язаних елементів (пошта, хмара, нотатки, календар, клієнти, завдання, звірка, GitHub, дім) та зберігає зв’язки за адресами mr:// в межах простору.',
      'Toont in 9 diensten een balk met gekoppelde middelen (e-mail, cloud, notities, agenda, klanten, taken, afstemming, GitHub, huis) en bewaart koppelingen op basis van mr://-adressen binnen de ruimte.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, перевірте переходи між службами та ізоляцію приватного й технічного просторів. Після перевірки можна ввімкнути для всіх.',
      'Zet eerst voor uzelf aan, controleer de navigatie tussen diensten en de scheiding tussen privé- en technische ruimte. Na controle kan deze voor iedereen aan.',
    ],
    gevolg: [
      'Вимкнення ховає панель пов’язаних ресурсів і зупиняє запис нових зв’язків у граф. Існуючі записи в базі лишаються недоторканими.',
      'Uitschakelen verbergt de balk met gekoppelde middelen en stopt het vastleggen van nieuwe koppelingen in de graaf. Bestaande gegevens blijven behouden.',
    ],
  },
  // TAKENFED-001 (07.12.2026, міграція 0363): федерація завдань із 8 джерел та синхронізація NAHADUVANNYA.md.
  'taken-federatie-v1': {
    naam: ['Федерація завдань із 8 джерел та NAHADUVANNYA.md', 'Takenfederatie over 8 bronnen en NAHADUVANNYA.md'],
    wat: [
      'Збирає завдання з Дошки, Пам’яті, Нотаток, CRM (за відкритого Сховища ключів), Звірки, GitHub, Календаря та файла NAHADUVANNYA.md в одному списку в межах простору з двостороннім оновленням.',
      'Verzamelt taken uit Bord, Geheugen, Notities, CRM (bij geopende Sleutelkluis), Afstemming, GitHub, Agenda en NAHADUVANNYA.md in één overzicht binnen de ruimte met tweerichtingsbijwerking.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, відкрийте розділ «Завдання» та перевірте фільтрацію, оновлення станів і планування в календар.',
      'Zet eerst voor uzelf aan, open «Taken» en controleer filteren, statusupdates en inplannen in de agenda.',
    ],
    gevolg: [
      'Вимкнення повертає класичний вигляд завдань без втрати жодного запису в джерелах чи у файлі NAHADUVANNYA.md.',
      'Uitschakelen herstelt de klassieke takenweergave zonder gegevens in de bronnen of NAHADUVANNYA.md te verliezen.',
    ],
  },
  // VERRIJK-001 (07.12.2026, міграція 0364): чотири прапорці збагачення служб (хвиля 3).
  'crm-ecosysteem-dossier-v1': {
    naam: ['360°-досьє клієнта та конвеєр Пошта → Хмара → CRM', '360°-klantdossier en pijplijn E-mail → Cloud → CRM'],
    wat: [
      'Додає в картку клієнта пов’язані листи, файли, події календаря, нотатки й завдання, а також автоматичний конвеєр збереження вкладень і звернень за умови відкритого Сховища ключів.',
      'Toont in het klantdossier gekoppelde e-mails, bestanden, agenda-afspraken, notities en taken, plus de pijplijn voor bijlagen en aanvragen zolang de Sleutelkluis open is.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, відкрийте Сховище ключів та перевірте досьє клієнта й конвеєр пошти без розкриття ПДн при замкненому ключі.',
      'Zet eerst voor uzelf aan, ontgrendel de Sleutelkluis en controleer het 360°-dossier en de mailpijplijn (faalt veilig dicht bij vergrendelde kluis).',
    ],
    gevolg: [
      'Вимкнення ховає розширене 360°-досьє та зупиняє конвеєр правил пошти; зашифровані записи CRM залишаються недоторканими.',
      'Uitschakelen verbergt het uitgebreide 360°-dossier en pauzeert de mailpijplijn; versleutelde CRM-gegevens blijven intact.',
    ],
  },
  'cloud-adapters-boom-v1': {
    naam: ['Живе дерево WebDAV/S3 і перенесення між сховищами', 'Live WebDAV/S3-mappenboom en overdracht tussen opslagen'],
    wat: [
      'Показує дерево тек підключених сховищ Nextcloud (WebDAV) та S3 у розділі Хмари й дозволяє фоново переносити файли між власним сховищем, Nextcloud і S3.',
      'Toont de live mappenboom van gekoppelde Nextcloud- (WebDAV) en S3-opslag in Cloud en maakt achtergrondoverdracht tussen eigen opslag, Nextcloud en S3 mogelijk.',
    ],
    wanneer: [
      'Увімкніть спершу для себе після підключення Nextcloud або S3 у Центрі підключень і перевірте перегляд тек та фонове перенесення.',
      'Zet eerst voor uzelf aan nadat Nextcloud of S3 in het Verbindingencentrum is gekoppeld en test mappen en overdracht.',
    ],
    gevolg: [
      'Вимкнення приховує живе дерево адаптерів і блокує нові перенесення між зовнішніми сховищами без видалення збережених файлів чи підключень.',
      'Uitschakelen verbergt de live adapterboom en stopt nieuwe overdrachten tussen externe opslagen zonder opgeslagen bestanden of koppelingen te wissen.',
    ],
  },
  'huis-levende-regels-v1': {
    naam: ['Живі стани MQTT / Zigbee2MQTT та некритичні правила Дому', 'Live MQTT / Zigbee2MQTT en niet-kritieke Huis-regels'],
    wat: [
      'Приймає події й пристрої MQTT / Zigbee2MQTT у «Розумний будинок» і виконує лише безпечні некритичні автоматизації з обмеженням частоти, безумовно блокуючи замки, тривоги, дим і газ.',
      'Verwerkt MQTT- / Zigbee2MQTT-toestanden in «Slim huis» en voert uitsluitend niet-kritieke automatiseringen met frequentielimiet uit; sloten, alarm, rook en gas blijven altijd geblokkeerd.',
    ],
    wanneer: [
      'Увімкніть спершу для себе після прив’язки топіків MQTT у Домі; перевірте, що критичні команди відхиляються правилом безпеки.',
      'Zet eerst voor uzelf aan nadat MQTT-topics in Huis zijn gekoppeld en controleer dat kritieke acties strikt geweigerd worden.',
    ],
    gevolg: [
      'Вимкнення зупиняє прийом нових станів MQTT і фоновий запуск правил автоматизації Дому без зміни списку пристроїв і сценаріїв.',
      'Uitschakelen stopt de verwerking van MQTT-berichten en de achtergrondregels in Huis zonder apparaten of scènes te wissen.',
    ],
  },
  'github-afstemming-stroom-v1': {
    naam: ['Потік GitHub ↔ Звірка ↔ Стрім пам’яті', 'Stroom GitHub ↔ Afstemming ↔ Geheugenstroom'],
    wat: [
      'Синхронізує відкриті задачі, запити на злиття та збої перевірок GitHub у картки «Звірки» й вузли знань у Стрімі пам’яті зі взаємними посиланнями mr://.',
      'Synchroniseert openstaande issues, samenvoegingsverzoeken en mislukte CI-runs van GitHub naar Afstemming-kaarten en kennisknopen in de Geheugenstroom met mr://-koppelingen.',
    ],
    wanneer: [
      'Увімкніть спершу для себе на обліковому записі з підключеним GitHub і перевірте появу карток узгодження та вузлів пам’яті у відповідному просторі.',
      'Zet eerst voor uzelf aan op een account met gekoppelde GitHub en controleer de aangemaakte kaarten en geheugenknopen in dezelfde ruimte.',
    ],
    gevolg: [
      'Вимкнення припиняє автоматичну синхронізацію між GitHub, Звіркою та Пам’яттю; раніше створені картки й зв’язки лишаються.',
      'Uitschakelen stopt verdere synchronisatie tussen GitHub, Afstemming en Geheugen; eerder aangemaakte kaarten en koppelingen blijven behouden.',
    ],
  },
  // ZOEK-KENNIS-001 (07.12.2026, міграція 0365): розширений і гібридний семантичний пошук (хвиля 4).
  'zoek-alle-diensten-v1': {
    naam: ['Пошук по всіх службах із оперативним індексом Сховища ключів', 'Zoeken over alle diensten met sessie-index van Sleutelkluis'],
    wat: [
      'Додає до глобального пошуку нотатки, Звірку, Дім, Соцмережі, а за відкритого Сховища ключів — миттєвий оперативний пошук у пам’яті по CRM і Пам’яті без запису відкритого тексту на диск.',
      'Breidt globaal zoeken uit naar Notities, Afstemming, Huis en Sociale netwerken, plus bij geopende Sleutelkluis een vluchtige geheugenindex over CRM en Geheugen zonder platte tekst op schijf.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, перевірте пошук по всіх джерелах і миттєве очищення результатів CRM після блокування Сховища ключів.',
      'Zet eerst voor uzelf aan, test zoeken over alle bronnen en controleer dat CRM- en geheugenresultaten verdwijnen zodra de Sleutelkluis sluit.',
    ],
    gevolg: [
      'Вимкнення повертає класичний набір джерел пошуку та негайно стирає оперативні індекси сесії з пам’яті.',
      'Uitschakelen herstelt de oorspronkelijke zoekbronnen en wist alle vluchtige sessie-indexen onmiddellijk uit het geheugen.',
    ],
  },
  'zoek-semantisch-hybride-v1': {
    naam: ['Гібридний семантичний пошук (pgvector + RRF) і пов’язані знання', 'Hybride semantisch zoeken (pgvector + RRF) en verwante kennis'],
    wat: [
      'Поєднує лексичний пошук, триграми та векторну близькість у побічній таблиці app.zoek_vectoren із локальним або власним рушієм (BYOS) і показує блок «Пов’язані знання вашого простору».',
      'Combineert woordzoekopdrachten, trigrammen en vectorovereenkomst in app.zoek_vectoren via een lokale of eigen BYOS-motor en toont het blok «Verwante kennis van uw ruimte».',
    ],
    wanneer: [
      'Увімкніть спершу для себе, перевірте побудову векторів лише для незашифрованих служб і видачу пов’язаних знань у межах простору.',
      'Zet eerst voor uzelf aan, controleer vectoropbouw voor niet-DEK-diensten en test verwante kennis binnen de eigen ruimte.',
    ],
    gevolg: [
      'Вимкнення повертає суто лексичне ранжування та ховає панель пов’язаних знань без видалення побудованих векторів.',
      'Uitschakelen keert terug naar zuiver woordelijk rangschikken en verbergt het blok voor verwante kennis zonder vectoren te wissen.',
    ],
  },
  // TOEGANGBUS-001 (07.12.2026, міграція 0366): повний MCP v2, OAuth 2.1 PKCE та /api/v1 запис + вебвиклики (хвиля 5).
  'mcp-v2-volledig-ecosysteem-v1': {
    naam: ['Повний набір інструментів екосистеми в MCP v2', 'Volledige ecosysteemset in MCP v2'],
    wat: [
      'Відкриває для схвалених агентів MCP v2 безпечні інструменти для нотаток, федерації завдань, CRM (лише за відкритого ключа), некритичного Дому, пошуку, пам’яті, звірки й зв’язків mr:// із підтвердженням запису.',
      'Stelt voor goedgekeurde MCP v2-agenten veilige hulpmiddelen beschikbaar voor notities, takenfederatie, CRM (bij open kluis), niet-kritiek Huis, zoeken, geheugen, afstemming en mr://-koppelingen met bevestiging bij schrijven.',
    ],
    wanneer: [
      'Увімкніть спершу для себе та перевірте список інструментів (усі назви до 64 символів) і чергу підтвердження чутливих записів.',
      'Zet eerst voor uzelf aan en controleer de hulpmiddelenlijst (alle namen tot 64 tekens) en de bevestigingswachtrij voor schrijfacties.',
    ],
    gevolg: [
      'Вимкнення приховує розширені інструменти екосистеми в MCP v2, залишаючи класичний набір інструментів без змін.',
      'Uitschakelen verbergt de uitgebreide ecosysteemhulpmiddelen in MCP v2 en behoudt de klassieke hulpmiddelenset ongewijzigd.',
    ],
  },
  'mcp-klant-oauth-v1': {
    naam: ['OAuth 2.1 + PKCE (S256) для зовнішніх серверів MCP', 'OAuth 2.1 + PKCE (S256) voor externe MCP-servers'],
    wat: [
      'Дозволяє підключати зовнішні сервери MCP через справжній потік OAuth 2.1 з PKCE (S256), захистом від SSRF і зашифрованим зберіганням маркерів у сховищі власника.',
      'Maakt koppeling van externe MCP-servers mogelijk via OAuth 2.1 met PKCE (S256), SSRF-bescherming en versleutelde tokenopslag in de eigenaarskluis.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, коли потрібно авторизувати зовнішній MCP-сервер із дозволеного списку адрес.',
      'Zet eerst voor uzelf aan wanneer een externe MCP-server van de toegestane hostlijst via OAuth gekoppeld moet worden.',
    ],
    gevolg: [
      'Вимкнення зупиняє нові потоки OAuth 2.1 для зовнішніх MCP-клієнтів без видалення вже збережених налаштувань підключень.',
      'Uitschakelen stopt nieuwe OAuth 2.1-stromen voor externe MCP-klanten zonder bestaande verbindingsinstellingen te wissen.',
    ],
  },
  'api-v1-schrijf-en-webhooks-v1': {
    naam: ['Розширений /api/v1 (читання й ідемпотентний запис) та HMAC-вебвиклики', 'Uitgebreide /api/v1 (lezen en idempotent schrijven) en HMAC-webhooks'],
    wat: [
      'Додає нові області читання й ідемпотентного запису (/api/v1, лише приватний простір, із ключем Idempotency-Key), транзакційну шину подій та вхідні/вихідні вебвиклики з підписом HMAC-SHA256.',
      'Voegt nieuwe lees- en idempotente schrijfscopes (/api/v1, uitsluitend privéruimte, met Idempotency-Key), de transactionele gebeurtenissenbus en HMAC-SHA256-webhooks toe.',
    ],
    wanneer: [
      'Увімкніть лише тоді, коли зовнішнім сценаріям потрібні розширені області /api/v1 або доставлення подій через підписані вебвиклики; заборонені області (site.deploy, source.write, vault.write, device.command) завжди заблоковані.',
      'Zet alleen aan wanneer scripts uitgebreide /api/v1-scopes of ondertekende webhooks nodig hebben; verboden scopes (site.deploy, source.write, vault.write, device.command) blijven altijd geblokkeerd.',
    ],
    gevolg: [
      'Вимкнення блокує нові маршрути запису /api/v1, призупиняє вихідні вебвиклики та ховає розширені області у випуску токенів без зміни існуючих ключів.',
      'Uitschakelen blokkeert de nieuwe /api/v1-schrijfroutes, pauzeert uitgaande webhooks en verbergt de extra scopes bij tokenuitgifte zonder bestaande sleutels te wijzigen.',
    ],
  },
  'ecosysteem-werkstromen-v1': {
    naam: ['Міжслужбові робочі потоки ШІ та передплатник шини подій', 'Ecosysteem-werkstromen en gebeurtenissenbus-abonnee'],
    wat: [
      'Додає конструктор правил «Коли подія → Якщо умови → То кроки» у межах однієї шухляди (Lade), передплатника шини подій із захистом від циклів (глибина до 5) і миттєвим аварійним вимикачем (noodstop).',
      'Voegt de bouwer voor «Wanneer gebeurtenis → Als voorwaarden → Dan stappen» binnen één gegevensruimte (Lade), de gebeurtenissenbus-abonnee met lusbewaking (diepte tot 5) en de directe noodstop toe.',
    ],
    wanneer: [
      'Увімкніть після перевірки, коли потрібні автоматичні ланцюжки між службами простору; критичні пристрої (замки, тривога, дим, газ) та привілейовані області завжди виключені.',
      'Zet aan na controle wanneer automatische ketens tussen diensten nodig zijn; kritieke mogelijkheden (slot, alarm, rook, gas) en bevoorrechte scopes blijven altijd uitgesloten.',
    ],
    gevolg: [
      'Вимкнення приховує конструктор потоків та призупиняє фонового передплатника подій без втрати вже збережених правил і попередніх розширень.',
      'Uitschakelen verbergt de werkstromenbouwer en pauzeert de achtergrond-abonnee zonder opgeslagen regels of bestaande uitbreidingen te wijzigen.',
    ],
  },
  // KOPPEL-001 (09.12.2026, міграція 0369): розмежування адмін-конфігурації та клієнтського хабу інтеграцій.
  'koppel-scheiding-v1': {
    naam: ['Розділення керування інтеграціями (адмін) та хабу клієнта', 'Scheiding van integratiebeheer (admin) en klanthub'],
    wat: [
      'Переносить налаштування ключів провайдерів входу до адмін-панелі (admin/sso), приховує технічні змінні середовища від звичайних користувачів і відкриває єдиний клієнтський хаб інтеграцій (hub/integraties).',
      'Verplaatst het sleutelbeheer van aanmeldaanbieders naar de beheerconsole (admin/sso), verbergt technische omgevingsvariabelen voor gewone gebruikers en opent de gecentraliseerde klant-integratiehub (hub/integraties).',
    ],
    wanneer: [
      'Увімкніть спершу лише для себе, перевірте вхід через Microsoft/GitHub, сторінку id/aanmeldmethoden і нову вкладку «Інтеграції» в hub.',
      'Zet eerst alleen voor uzelf aan, controleer aanmelden via Microsoft/GitHub, de pagina id/aanmeldmethoden en het nieuwe tabblad «Integraties» in hub.',
    ],
    gevolg: [
      'Вимкнення негайно повертає попередній вигляд навігації й посилань без втрати збереженних ключів та прив’язок. Захист валідації ключів OAuth і приховування секретів діють завжди.',
      'Uitschakelen herstelt direct de vorige navigatie en koppelingen zonder opgeslagen sleutels of koppelingen te verliezen. OAuth-sleutelvalidatie en bescherming tegen geheimlekken blijven altijd actief.',
    ],
  },
  // SITEBOUWER-001 (09.12.2026, міграція 0370): візуальний конструктор сайтів і сторінок у стилі Wix Harmony.
  'sitebouwer-v1': {
    naam: ['Візуальний конструктор сайтів (SiteBouwer)', 'Visuele site- en paginabouwer (SiteBouwer)'],
    wat: [
      'Додає в «Мій простір» вкладку «Сайти» з візуальним редактором у стилі Wix Harmony: полотно, контекстна верхня панель, 6 бренд-наборів, 3 екрани (ПК/планшет/смартфон), гібридний ШІ-майстер, ізольована пісочниця віджетів, живий WCAG-аудит з автовиправленням і 1-клік ZIP-експорт.',
      'Voegt het tabblad «Sites» toe aan Mijn Ruimte met een visuele editor in Wix Harmony-stijl: doek, contextuele bovenbalk, 6 merksets, 3 apparaten, hybride AI-assistent, geïsoleerde widget-zandbak, live WCAG-controle en 1-klik ZIP-export.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, відкрийте Мій простір → Сайти та перевірте створення сайту, редагування в один клік, ШІ-прев’ю і публікацію на /s/<slug>.',
      'Schakel eerst voor uzelf in, open Mijn ruimte → Sites en test het maken, visueel bewerken, AI-voorbeeld en publiceren op /s/<slug>.',
    ],
    gevolg: [
      'Вимкнення приховує вкладку «Сайти» й вимикає публічний перегляд /s/<slug>; усі збережені сайти й ревізії лишаються в базі недоторканими.',
      'Uitschakelen verbergt het tabblad «Sites» en de publieke route /s/<slug>; opgeslagen sites en revisies blijven intact in de database.',
    ],
  },
  // AFSPRAAK-001 (09.12.2026, міграція 0375): публічний запис на зустріч із Календарем, CRM та Центром сповіщень.
  'afspraak-boeking-v1': {
    naam: ['Запис на зустріч і публічне бронювання', 'Afsprakenboeking en publieke boekingspagina'],
    wat: [
      'Додає профілі доступності, публічну сторінку запису /afspraak/:slug і вбудовування в SiteBouwer з автоматичним створенням події в Календарі, картки клієнта в CRM, сповіщення з прямими переходами та двостороннім скасуванням.',
      'Voegt beschikbaarheidsprofielen, de publieke boekingspagina /afspraak/:slug en SiteBouwer-inbedding toe met automatische gebeurtenis in Agenda, klantkaart in CRM, melding met directe koppelingen en tweerichtingsannulering.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, створіть профіль у Календарі та перевірте бронювання на /afspraak/:slug, картку клієнта в CRM і скасування з Календаря.',
      'Zet eerst voor uzelf aan, maak een profiel in Agenda en test het boeken op /afspraak/:slug, de CRM-klantkaart en annulering vanuit Agenda.',
    ],
    gevolg: [
      'Вимкнення приховує панель запису в Календарі та закриває публічні маршрути /afspraak/:slug; уже збережені профілі, бронювання й картки CRM не видаляються.',
      'Uitschakelen verbergt het boekingpaneel in Agenda en sluit publieke routes /afspraak/:slug; bestaande profielen, boekingen en CRM-kaarten blijven behouden.',
    ],
  },
  // FACTUUR-001 (09.12.2026, міграція 0376): прості рахунки з картки CRM та прозора обробка ШІ в Пошті.
  'eenvoudige-facturen-v1': {
    naam: ['Прості рахунки CRM та прозорість ШІ в Пошті', 'Eenvoudige CRM-facturen en AI-transparantie in Post'],
    wat: [
      'Додає створення простих рахунків із картки клієнта CRM, надсилання їх Поштою, позначку оплати з переходом у всі боки (CRM ↔ Пошта ↔ Сповіщення) та помітну позначку «Оброблено ШІ» у Пошті з діями виправлення й скасування.',
      'Voegt eenvoudige facturen toe in de CRM-klantkaart, verzenden via Post, betaaldmarkering met directe koppelingen tussen CRM ↔ Post ↔ Meldingen en het label «Verwerkt door AI» in Post met acties om te corrigeren of terug te draaien.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, відкрийте картку клієнта в CRM, створіть рахунок, надішліть його Поштою та перевірте позначку оплати й зворотний перехід із Пошти та сповіщень.',
      'Zet eerst voor uzelf aan, open een klantkaart in CRM, maak een factuur, verstuur die via Post en controleer de betaalmarkering en klikbare koppelingen in Post en meldingen.',
    ],
    gevolg: [
      'Вимкнення ховає панель простих рахунків у CRM та зупиняє створення нових рахунків без видалення вже збережених записів у базі.',
      'Uitschakelen verbergt het factuurpaneel in CRM en stopt nieuwe facturen zonder opgeslagen facturen uit de database te verwijderen.',
    ],
  },
  // HULPFORM-001 (09.12.2026, міграція 0377): міні-довідка та форма зворотного зв’язку з мостом у CRM, Пошту й Центр сповіщень.
  'sitebouwer-hulp-v1': {
    naam: ['Міні-довідка і міст заявок у CRM (SiteBouwer)', 'Mini-help en CRM-aanvraagbrug (SiteBouwer)'],
    wat: [
      'Додає панель міні-довідки та форму зворотного зв’язку в конструкторі SiteBouwer і на вітрині, миттєво створює або знаходить картку клієнта в CRM (навіть при зачиненому сховищі ключів — без збоїв), записує подію в Центр сповіщень і показує 1-клік перехід між Поштою та CRM.',
      'Voegt een mini-helppaneel en feedbackformulier toe aan SiteBouwer en de etalage, maakt of vindt meteen een klantkaart in CRM (ook als de Sleutelkluis dicht is), schrijft een melding in het Meldingencentrum en toont directe koppelingen tussen Post en CRM.',
    ],
    wanneer: [
      'Потребує ввімкненого прапорця sitebouwer-v1. Увімкніть для себе, перевірте надсилання форми на вітрині або звернення в міні-довідці, перехід на /klanten?klant=… та сповіщення.',
      'Vereist sitebouwer-v1. Schakel voor uzelf in, test het indienen van een etalageformulier of mini-helpvraag, de directe link naar /klanten?klant=… en de melding in het Meldingencentrum.',
    ],
    gevolg: [
      'Вимкнення приховує інтерфейс міні-довідки та публічний прийом /api/vitrine/hulp/inzending; раніше збережені звернення й зв’язки в CRM залишаються без змін.',
      'Uitschakelen verbergt het mini-helppaneel en /api/vitrine/hulp/inzending; eerder opgeslagen vragen en CRM-koppelingen blijven bewaard.',
    ],
  },
  // AANBOD-001 (09.12.2026, міграція 0378): вітрина товарів та послуг без окремого магазину (CRM або бронювання).
  'sitebouwer-aanbod-v1': {
    naam: ['Вітрина товарів і послуг у SiteBouwer', 'Aanbodkaarten voor producten en diensten in SiteBouwer'],
    wat: [
      'Додає в студію SiteBouwer панель «Вітрина»: прості картки товарів і послуг із кнопкою «Замовити», що створює клієнта й угоду в CRM або переводить у бронювання /afspraak/<slug> без окремого магазину чи кошика.',
      'Voegt het paneel «Aanbod» toe aan SiteBouwer: eenvoudige kaarten voor producten en diensten met een knop «Bestellen» die een klant en verkoopkans in CRM aanmaakt of doorverwijst naar /afspraak/<slug>, zonder losse webwinkel of winkelwagen.',
    ],
    wanneer: [
      'Потребує ввімкненого прапорця «Візуальний конструктор сайтів» (sitebouwer-v1). Спершу ввімкніть для себе, додайте картку послуги чи товару в SiteBouwer і перевірте перехід у CRM та /afspraak/<slug>.',
      'Vereist de vlag «Visuele site- en paginabouwer» (sitebouwer-v1). Zet eerst voor uzelf aan, voeg een product- of dienstkaart toe en test de stroom naar CRM en /afspraak/<slug>.',
    ],
    gevolg: [
      'Вимкнення приховує панель «Вітрина» в конструкторі та блокує маршрути /api/owner/sitebouwer/aanbod/* і /api/vitrine/aanbod/*; збережені картки залишаються в базі даних.',
      'Uitschakelen verbergt het aanbodpaneel in de studio en sluit /api/owner/sitebouwer/aanbod/* en /api/vitrine/aanbod/*; opgeslagen kaarten blijven in de database bewaard.',
    ],
  },
  // PQC-001 (10.12.2026, міграція 0379): постквантовий криптографічний щит, капсули ML-KEM-768, підписи ML-DSA-65 та паралельний аудит.
  'postkwantum-schild-v1': {
    naam: ['Постквантовий криптографічний щит', 'Postkwantum-cryptografisch schild'],
    wat: [
      'Вмикає вкладку «Постквантовий щит» у Діагностиці (паралельна перевірка всіх 13 піддоменів і 6 вузлів, політика захисту, ротація гібридних ключів ML-KEM-768 + ML-DSA-65, генератор профілів SSH/Tunnel/VPN/age-pq) та розділ особистих постквантових капсул у «Безпеці» облікового запису.',
      'Schakelt het tabblad «Postkwantumschild» in Diagnostiek (parallelle controle van alle 13 subdomeinen en 6 knooppunten, beleid, sleutelrotatie ML-KEM-768 + ML-DSA-65, profielgenerator) en persoonlijke postkwantumcapsules onder «Beveiliging» in.',
    ],
    wanneer: [
      'Спершу увімкніть для себе, запустіть паралельну перевірку піддоменів і вузлів у Діагностиці та перевірте створення й розпечатування капсули в обліковому записі.',
      'Schakel eerst voor uzelf in, start de parallelle controle van subdomeinen en knooppunten in Diagnostiek en test het verzegelen en openen van een capsule in uw account.',
    ],
    gevolg: [
      'Вимкнення приховує вкладку й маршрути /api/owner/postkwantum/* та /api/owner/identity/postkwantum/*; збережені політики, ключі та історія аудитів залишаються в базі даних.',
      'Uitschakelen verbergt het tabblad en de routes /api/owner/postkwantum/* en /api/owner/identity/postkwantum/*; opgeslagen beleid, sleutels en audits blijven bewaard.',
    ],
  },
  // KLUIS-HERONTWERP-001 (10.12.2026, міграція 0380): єдиний стиль сховища, підключень і майстра, кластери дублікатів, нотатки та .age-копіювання.
  'kluis-wizard-herontwerp-v1': {
    naam: ['Оновлене «Сховище секретів», підключення й майстер', 'Vernieuwde kluis, verbindingen en koppelwizard'],
    wat: [
      'Об’єднує «Сховище секретів», «Реєстр підключень» і «Майстер підключень» єдиним стилем карток із логотипами сервісів, швидким редагуванням і копіюванням, статусом ключів шифрування, групуванням дублікатів і конфліктів, блоковими нотатками та підтримкою Client ID і .pem у майстрі GitHub App.',
      'Verenigt de geheimenkluis, het verbindingsregister en de koppelwizard met uniforme kaarten, merklogo’s, snel bewerken en kopiëren, sleutelstatus, duplicaat- en conflictclusters, bloknotities en Client ID + .pem-ondersteuning in de GitHub App-wizard.',
    ],
    wanneer: [
      'Спершу увімкніть лише для себе, перевірте Сховище секретів, Реєстр підключень і Майстер підключень, а потім відкрийте для адміністраторів.',
      'Schakel eerst alleen voor uzelf in, controleer Geheimenkluis, Verbindingen en Koppelwizard, en stel daarna open voor beheerders.',
    ],
    gevolg: [
      'Вимкнення негайно повертає попередній інтерфейс без втрати жодного секрету, конфліктного статусу чи нотатки. Захист step-up, перевірка форматів і резервне .age-копіювання залишаються активними.',
      'Uitschakelen brengt onmiddellijk de vorige weergave terug zonder verlies van geheimen, conflictstatus of notities. Step-up-bescherming, formaatcontroles en .age-voorback-ups blijven actief.',
    ],
  },
  // UITROL-005 (10.12.2026, міграція 0381): єдиний автомат станів системи оновлення, спокійний індикатор рестарту і живі сповіщення.
  'uitrol-keten-v1': {
    naam: ['Єдиний ланцюжок оновлень', 'Uniforme updateketen'],
    wat: [
      'Узгоджує кроки майстра, конвеєр і термінал із єдиним контрактом етапів, перетворює очікуваний перезапуск на 90% на спокійний індикатор замість аварійних банерів і доставляє живі сповіщення про завершення чи збій просто у відкриту вкладку.',
      'Stemmt wizardstappen, conveyor en terminal af op één fasencontract, toont tijdens de verwachte herstart bij 90% een rustige herstartstatus in plaats van foutstroken en levert live meldingen direct in het geopende tabblad.',
    ],
    wanneer: [
      'Спершу увімкніть для себе, відкрийте «Адміністрування → Оновлення» й перевірте цикл оновлення, перехід рестарту та сповіщення.',
      'Schakel eerst voor uzelf in, open «Beheer → Updates» en controleer een volledige updatecyclus, herstartovergang en meldingen.',
    ],
    gevolg: [
      'Вимкнення повертає попередні текстові індикатори поверх вже виправленої цілісності кроків, прав і бази даних.',
      'Uitschakelen brengt de eerdere weergavestroken terug boven op de al herstelde gegevens- en stapintegriteit.',
    ],
  },
  // UITROL-006 (12.12.2026, міграція 0382): адміністративний чат коментарів випусків R1–R14.
  'uitrol-opmerkingen-v1': {
    naam: ['Адміністративний чат коментарів випусків', 'Administratieve uitrolopmerkingen'],
    wat: [
      'Додає до кожного запису історії розгортань повноцінну стрічку обговорення з ролями, реакціями, повнотекстовим пошуком у межах випуску та по всіх випусках, повною історією правок, підписаним журналом прочитання, живою присутністю, захистом від спаму, ескалацією критичних повідомлень і швидкими клавішами.',
      'Voegt aan elke uitrol in de geschiedenis een volledige bespreking toe met rollen, reacties, zoeken binnen één uitgave of over alle uitgaven heen, volledige bewerkingsgeschiedenis, ondertekend leeslogboek, aanwezigheid, spambeveiliging, SLA-escalatie en sneltoetsen.',
    ],
    wanneer: [
      'Спершу увімкніть для себе, відкрийте «Адміністрування → Оновлення → Історія», розгорніть будь-який випуск і перевірте пошук, редагування, підписаний журнал прочитання та сповіщення.',
      'Schakel eerst voor uzelf in, open «Beheer → Updates → Geschiedenis», klap een uitrol open en controleer zoeken, bewerkingsgeschiedenis, leesbewijs en meldingen.',
    ],
    gevolg: [
      'Вимкнення ховає панель обговорення у стрічці випусків без видалення збережених коментарів, історії правок і квитанцій прочитання в базі даних.',
      'Uitschakelen verbergt het besprekingspaneel in de uitrolgeschiedenis zonder opgeslagen opmerkingen, versies of leesbewijzen te wissen.',
    ],
  },
  // UITROL-007 (12.12.2026, міграція 0383): повна заміна блоку «Останні розгортання» за затвердженим еталоном власника.
  'uitrol-recent-v3': {
    naam: ['Новий блок «Останні розгортання» з конвеєром і творчим чатом', 'Nieuw blok «Laatste uitrollen» met stappenband en creatieve chat'],
    wat: [
      'Повністю замінює старий список «Останні розгортання» на вкладці «Огляд» єдиним робочим простором випусків: режими черги й групування збоїв, 8-етапний конвеєр, дошка коментарів R1–R14 із творчим редактором-полотном, розумними таблицями, аудіохвилею, оглядом архівів, вкладкою напрацювань колег та мобільним підтвердженням дій розширенням кнопки замість утримання.',
      'Vervangt de oude lijst «Laatste uitrollen» op het tabblad «Overzicht» door één werkruimte voor uitgaven: wachtrijmodi en foutgroepering, 8-stappenband, besprekingsbord R1–R14 met creatieve werkveldeditor, slimme tabellen, audiogolfvorm, archiefverkenner, collega-artefacten en mobiele bevestiging via een zwevende uitklapknop.',
    ],
    wanneer: [
      'Спершу увімкніть для себе, відкрийте «Адміністрування → Оновлення → Огляд», розгорніть останній випуск і перевірте конвеєр, творчий редактор, пошук між випусками та мобільне підтвердження розширенням кнопки.',
      'Schakel eerst voor uzelf in, open «Beheer → Updates → Overzicht», klap de laatste uitgave open en controleer stappenband, creatieve editor, zoeken over uitgaven en mobiele bevestiging.',
    ],
    gevolg: [
      'Вимкнення повертає попередній вигляд картки «Останні розгортання» без видалення збережених коментарів, вкладень чи адаптованих напрацювань у базі даних.',
      'Uitschakelen herstelt de vorige kaart «Laatste uitrollen» zonder opgeslagen opmerkingen, bijlagen of aangepaste artefacten in de database te wissen.',
    ],
  },
  // SITEBOUWER-008 (14.12.2026, міграція 0384): розширення SiteBouwer vNext (3 екрани, бренд-токени, CMS/блог, фотостудія, автоматизації, аналітика).
  'sitebouwer-vnext-v1': {
    naam: ['Розширений конструктор сайтів (SiteBouwer vNext)', 'Uitgebreide sitebouwer (SiteBouwer vNext)'],
    wat: [
      'Додає до конструктора SiteBouwer адаптивні стилі для 3 екранів, розширені налаштування бренду, блог із коментарями й динамічними сторінками колекцій, фотостудію з точкою фокуса й теками, умовні форми, візуальні потоки автоматизацій, власний код, карту сайту та приватну аналітику без збереження IP.',
      'Voegt responsieve stijlen voor 3 apparaten, uitgebreide merkinstellingen, blog met reacties en dynamische collectiepagina’s, een fotostudio met focuspunt en mappen, voorwaardelijke formulieren, visuele automatiseringen, eigen code, sitemap en privacyvriendelijke statistiek zonder IP-opslag toe aan SiteBouwer.',
    ],
    wanneer: [
      'Потребує ввімкненого прапорця «Візуальний конструктор сайтів» (sitebouwer-v1). Спершу ввімкніть для себе, перевірте перемикання 3 екранів, статті блогу, обробку зображень у медіатеці та запуск автоматизацій.',
      'Vereist de schakelaar «Visuele site- en paginabouwer» (sitebouwer-v1). Zet eerst voor uzelf aan en test de 3 breekpunten, blogberichten, fotobewerking in de mediabibliotheek en het uitvoeren van automatiseringen.',
    ],
    gevolg: [
      'Вимкнення приховує розширені панелі, маршрути блогу, автоматизацій і статистики, повертаючи поведінку базового SiteBouwer; усі збережені статті, налаштування бренду, правила та медіафайли залишаються в базі даних.',
      'Uitschakelen verbergt de uitgebreide panelen en routes voor blog, automatiseringen en statistiek en herstelt de basiswerking van SiteBouwer; opgeslagen berichten, merkinstellingen, regels en mediabestanden blijven bewaard in de database.',
    ],
  },
  'telegram-centrum-v1': {
    naam: ['Телеграм-центр, канали та ШІ-бот', 'Telegram-centrum, kanalen en AI-bot'],
    wat: [
      'Додає єдиний центр керування ботами, каналами/гілками Telegram, двосторонньою синхронізацією ідей і чеклистів, радаром новин та автономним ШІ-агентом на ai.tarasevych.com/telegram.',
      'Voegt het uniforme Telegram-centrum toe voor bots, kanalen/topics, tweerichtingssynchronisatie van ideeën en checklists, nieuwsradar en autonome AI-agent op ai.tarasevych.com/telegram.',
    ],
    wanneer: [
      'Спершу ввімкніть для себе, відкрийте ai.tarasevych.com/telegram, додайте токен бота, підключіть канал або гілку та перевірте синхронізацію чеклистів і радар новин.',
      'Schakel eerst voor uzelf in, open ai.tarasevych.com/telegram, voeg een bottoken toe, koppel een kanaal of topic en test de synchronisatie en nieuwsradar.',
    ],
    gevolg: [
      'Вимкнення приховує вкладку «Телеграм-центр» і вимикає його маршрути; усі підключені канали, ідеї, боти та історія вебхуків зберігаються в базі даних.',
      'Uitschakelen verbergt het tabblad «Telegram-centrum» en schakelt de routes uit; opgeslagen kanalen, ideeën, bots en webhookhistorie blijven bewaard in de database.',
    ],
  },
  'aanmelden-email-code': {
    naam: ['Вхід за одноразовим кодом електронної пошти', 'Aanmelden met eenmalige e-mailcode'],
    wat: [
      'Додає 9-й спосіб автентифікації (email_code): вхід і підтвердження дій за одноразовим 6-значним кодом на попередньо підтверджену електронну адресу з окремими серверними ключами та чергою профілів доставки.',
      'Voegt de 9e aanmeldmethode (email_code) toe: aanmelden en bevestigen met een eenmalige 6-cijferige code op een vooraf bevestigd e-mailadres met afzonderlijke serversleutels en bezorgingswachtrij.',
    ],
    wanneer: [
      'Коли на сервері задано секрети EMAIL_CODE_HMAC_PEPPER_V1 та EMAIL_CODE_ENC_KEY_V1 і основний профіль доставки netcup_smtp_relay успішно пройшов перевірку пробним листом.',
      'Wanneer op de server de geheimen EMAIL_CODE_HMAC_PEPPER_V1 en EMAIL_CODE_ENC_KEY_V1 zijn ingesteld en het hoofdprofiel netcup_smtp_relay een geslaagde proefverzending heeft voltooid.',
    ],
    gevolg: [
      'Вимкнення приховує поштовий спосіб входу на екрані входу; усі наявні ключі доступу, Google, пароль і прив’язки Telegram працюють без змін.',
      'Uitschakelen verbergt aanmelden per e-mailcode op het aanmeldscherm; bestaande toegangssleutels, Google, wachtwoord en Telegram-koppelingen blijven ongewijzigd werken.',
    ],
  },
  'mail-groepering-v1': {
    naam: ['Гнучке групування пошти та групові відповіді', 'Flexibele e-mailgroepering en groepsantwoorden'],
    wat: [
      'Уніфікує поштовий простір для всіх підключених провайдерів, додає дерево вкладених груп за довільними правилами, сірий стан листів відключених скриньок, згорнуті картки групових і персоналізованих розсилок без двійників та розумне планування черги під ліміти сервісів.',
      'Verenigt het postvak voor alle gekoppelde aanbieders, voegt een boom van geneste groepen met vrije regels toe, toont berichten van losgekoppelde postbussen in het grijs, vouwt groeps- en persoonlijke verzendingen zonder dubbelingen samen en plant wachtrijen volgens de echte limieten van elke dienst.',
    ],
    wanneer: [
      'Увімкніть спершу лише для себе, перевірте створення дерева груп, сірий стан відключеної скриньки та планування групової чи персоналізованої відповіді, а далі відкрийте для всіх.',
      'Zet eerst alleen voor uzelf aan, controleer de groepenboom, grijze berichten van losgekoppelde postbussen en het plannen van groepsantwoorden, en open het daarna voor iedereen.',
    ],
    gevolg: [
      'Вимкнення ховає панелі дерева груп і групових відповідей, залишаючи стандартну роботу пошти; усі створені групи, винятки, індекс метаданих та історія розсилок зберігаються в базі даних.',
      'Uitschakelen verbergt de panelen voor groepen en groepsantwoorden en keert terug naar het gewone postvak; opgeslagen groepen, uitzonderingen, berichtenindex en verzendhistorie blijven bewaard in de database.',
    ],
  },
  'werkstaat-continuiteit-v1': {
    naam: ['Наскрізна пам’ять робочого стану між піддоменами та пристроями', 'Doorlopende werkstaat tussen subdomeinen en apparaten'],
    wat: [
      'Зберігає розкриті підменю, робочі тумблери, останнє місце зупинки та зашифровані ключем сховища чернетки полів у вашому обліковому записі (окремо для звичайного й технічного профілю) з миттєвим дозаписом під час переходів між піддоменами.',
      'Bewaart uitgeklapte submenu’s, werkschakelaars, de laatste werkplek en met uw gegevenssleutel versleutelde veldconcepten in uw account (gescheiden per gewoon en technisch profiel) met onmiddellijke synchronisatie bij het wisselen van subdomein.',
    ],
    wanneer: [
      'Увімкніть спершу для себе, перевірте перемикання між службами та продовження роботи з іншого пристрою, а потім відкрийте для всіх користувачів.',
      'Zet eerst voor uzelf aan, controleer het wisselen tussen diensten en het voortzetten op een ander apparaat, en open het daarna voor iedereen.',
    ],
    gevolg: [
      'Вимкнення повертає локальне збереження підменю й чернеток у межах поточного піддомену без видалення вже збережених налаштувань облікового запису.',
      'Uitschakelen keert terug naar lokale opslag per subdomein zonder reeds bewaarde accountinstellingen te wissen.',
    ],
  },
};


export const HELP_FLAGS: HelpLagen = {
  wat: ['Перемикачі функцій вмикають нову можливість сайту поступово: спершу для себе, потім для вибраних людей або частини користувачів.',
    'Functieschakelaars zetten een nieuwe mogelijkheid van de site stap voor stap aan: eerst voor uzelf, dan voor gekozen mensen of een deel van de gebruikers.'],
  gevolg: ['Перемикач змінює лише те, що людина бачить або може спробувати. Прав він не дає й не забирає.',
    'Een schakelaar verandert alleen wat iemand ziet of kan proberen. Rechten geeft of neemt hij niet.'],
  risico: ['Головний вимикач вимикає функцію для всіх одразу. «Увімкнено для мене» діє лише для вас і лише до кінця технічного сеансу (не довше 8 годин).',
    'De hoofdschakelaar zet de functie voor iedereen meteen uit. «Aan voor mij» geldt alleen voor u en alleen tot het einde van de technische sessie (hoogstens 8 uur).'],
  dev: ['Таблиця app.feature_flags на вашому сервері; відповідь у форматі OpenFeature OFREP: POST /api/ofrep/v1/evaluate/flags[/<ключ>]. Частка — постійний «кошик» FNV-1a(ключ:користувач) % 100. Порядок: тест тестувальника → головний перемикач → список → частка → типове значення.',
    'Tabel app.feature_flags op uw server; antwoord in OpenFeature-OFREP-vorm: POST /api/ofrep/v1/evaluate/flags[/<sleutel>]. Deel = vaste emmer FNV-1a(sleutel:gebruiker) % 100. Volgorde: test van de tester → hoofdschakelaar → lijst → deel → standaard.'],
};

/**
 * R4 (VLAG-002): структуровані правила прапорців — групування за функціями, залежності (`vereist`),
 * несумісності (`conflicten`), застарілі прапорці (`verouderd`), життєвий цикл (`status`) і параметри.
 */
export type VlagStatus = 'actief' | 'verouderd' | 'experimenteel' | 'opruimen';
export type VlagGroepId =
  | 'identiteit'
  | 'schil'
  | 'werkruimte'
  | 'mail-agenda'
  | 'cloud-foto'
  | 'meldingen-zoek'
  | 'integraties-api'
  | 'tech-ai';

export type VlagVerouderd = {
  sinds: string;
  vervanger?: string;
  redenUk: string;
  redenNl: string;
};

export type VlagParameter = {
  sleutel: string;
  naam: [string, string];
  beschrijving: [string, string];
  standaard: string | number | boolean;
};

export type VlagRegel = VlagUitleg & {
  sleutel: string;
  functie: [string, string];
  groep: VlagGroepId;
  status: VlagStatus;
  vereist?: string[];
  conflicten?: string[];
  verouderd?: VlagVerouderd;
  parameters?: VlagParameter[];
};

export type VlagConflictMelding = {
  sleutel: string;
  tegenhanger: string;
  redenUk: string;
  redenNl: string;
};

export type VlagVereisteMelding = {
  sleutel: string;
  vereist: string;
  redenUk: string;
  redenNl: string;
};

export type VlagWaarschuwing = {
  code: 'VLAG_VEROUDERD' | 'VLAG_OPRUIMEN';
  sleutel: string;
  vervanger?: string;
  redenUk: string;
  redenNl: string;
};

export type VlagFoutMelding = {
  code: 'VLAG_CONFLICT' | 'VLAG_VEREIST_ONTBREEKT';
  sleutel: string;
  gerelateerd: string;
  redenUk: string;
  redenNl: string;
};

export type VlagValidatieUitkomst = {
  ok: boolean;
  conflicten: VlagConflictMelding[];
  ontbrekendeVereisten: VlagVereisteMelding[];
  ontbreekt: VlagVereisteMelding[];
  waarschuwingen: VlagWaarschuwing[];
  fouten: VlagFoutMelding[];
};

export const VLAG_GROEPEN: ReadonlyArray<{
  id: VlagGroepId;
  naam: [string, string];
  omschrijving: [string, string];
}> = [
  {
    id: 'identiteit',
    naam: ['Ідентичність і вхід', 'Identiteit en aanmelden'],
    omschrijving: [
      'Сторінка облікового запису, способи входу, гостьові коди, Telegram та підтвердження пристроїв.',
      'Accountpagina, aanmeldmethoden, gastcodes, Telegram en apparaatbevestiging.',
    ],
  },
  {
    id: 'schil',
    naam: ['Оболонка, меню й вигляд', 'Schil, menu en weergave'],
    omschrijving: [
      'Меню облікового запису, навігаційна рейка, безпечна ширина на телефоні, сталі посилання та режим памʼяті.',
      'Accountmenu, navigatierail, veilige mobiele breedte, vaste links en geheugenstand.',
    ],
  },
  {
    id: 'werkruimte',
    naam: ['Дім, робочий стіл, нотатки й CRM', 'Huis, werkblad, notities en CRM'],
    omschrijving: [
      'Головний екран, блоки робочого столу, нотатки, федерація завдань, контакти та огляд мереж.',
      'Thuisscherm, werkbladblokken, notities, takenfederatie, CRM en sociaal overzicht.',
    ],
  },
  {
    id: 'mail-agenda',
    naam: ['Пошта, календар і вкладення', 'Mail, agenda en bijlagen'],
    omschrijving: [
      'Пошук і мости пошти, надійне декодування листів, календар v3 та переглядач вкладень.',
      'Mailzoeken en -bruggen, robuuste e-mailweergave, agenda v3 en bijlageviewer.',
    ],
  },
  {
    id: 'cloud-foto',
    naam: ['Файли (Cloud) і Фото', 'Bestanden (Cloud) en Foto’s'],
    omschrijving: [
      'Сховище файлів, зовнішні диски та WebDAV, дерево адаптерів і служба фотографій.',
      'Bestandsopslag, externe schijven en WebDAV, adapterboom en fotodienst.',
    ],
  },
  {
    id: 'meldingen-zoek',
    naam: ['Сповіщення та пошук', 'Meldingen en zoeken'],
    omschrijving: [
      'Центр сповіщень, пояснення й докази доставлення, єдиний і семантичний пошук.',
      'Meldingencentrum, uitleg en afleverbewijs, geïntegreerd en semantisch zoeken.',
    ],
  },
  {
    id: 'integraties-api',
    naam: ['Інтеграції, GitHub, API та MCP', 'Integraties, GitHub, API en MCP'],
    omschrijving: [
      'Каталог сервісів, GitHub-контекст, платформовий API, MCP-інструменти, екосистемні потоки та власні домени.',
      'Dienstencatalogus, GitHub-context, platform-API, MCP-gereedschap, werkstromen en eigen domeinen.',
    ],
  },
  {
    id: 'tech-ai',
    naam: ['Технічні простори, агенти й ШІ', 'Tech-ruimtes, agenten en AI'],
    omschrijving: [
      'Технічні простори й сертифікати, оновлення та розгортання, агенти, конектори та моделі ШІ.',
      'Technische ruimtes en certificaten, uitrol, agenten, koppelaars en AI-modellen.',
    ],
  },
];

type VlagMeta = {
  functie: [string, string];
  groep: VlagGroepId;
  status: VlagStatus;
  vereist?: string[];
  conflicten?: string[];
  verouderd?: VlagVerouderd;
  parameters?: VlagParameter[];
};

const VLAG_META: Record<string, VlagMeta> = {
  'identiteit-account-atelier': {
    functie: ['Кабінет і вхід', 'Account en inloggen'],
    groep: 'identiteit',
    status: 'opruimen',
  },
  'identiteit-account-maquette': {
    functie: ['Кабінет і вхід', 'Account en inloggen'],
    groep: 'identiteit',
    status: 'opruimen',
    vereist: ['identiteit-account-atelier'],
  },
  'apparaat-bevestiging-v1': {
    functie: ['Безпека пристроїв', 'Apparaatbeveiliging'],
    groep: 'identiteit',
    status: 'actief',
    parameters: [
      {
        sleutel: 'ttl_min',
        naam: ['Термін очікування коду (хв)', 'Geldigheid bevestigingscode (min)'],
        beschrijving: ['Скільки хвилин діє запит підтвердження нового пристрою.', 'Hoeveel minuten een verzoek tot apparaatbevestiging geldig blijft.'],
        standaard: 10,
      },
    ],
  },
  'mobiel-breedte-veilig-v1': {
    functie: ['Мобільна верстка', 'Mobiele weergave'],
    groep: 'schil',
    status: 'actief',
  },
  'lezer-fout-blijft-open-v1': {
    functie: ['Читач листів', 'Berichtlezer'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'mail-tekst-utf8-terugval-v1': {
    functie: ['Читач листів', 'Berichtlezer'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'maquette-zwevend-rail-verbergen-v1': {
    functie: ['Навігаційна рейка', 'Navigatierail'],
    groep: 'schil',
    status: 'actief',
  },
  'posta-vensters-herstel-v1': {
    functie: ['Вікна пошти', 'Mailvensters'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'bijlage-weergave-gedeeld-v1': {
    functie: ['Перегляд вкладень', 'Bijlageweergave'],
    groep: 'mail-agenda',
    status: 'actief',
    vereist: ['bijlage-viewer-v2'],
  },
  'telegram-aanmelden-v1': {
    functie: ['Вхід через Telegram', 'Inloggen via Telegram'],
    groep: 'identiteit',
    status: 'actief',
  },
  'telegram-v2': {
    functie: ['Вхід через Telegram', 'Inloggen via Telegram'],
    groep: 'identiteit',
    status: 'actief',
    vereist: ['telegram-aanmelden-v1'],
  },
  'telegram-aanmeld-maket-v1': {
    functie: ['Вхід через Telegram', 'Inloggen via Telegram'],
    groep: 'identiteit',
    status: 'actief',
    vereist: ['telegram-aanmelden-v1'],
  },
  'gastcodes-iedereen': {
    functie: ['Гостьові коди доступу', 'Gasttoegangscodes'],
    groep: 'identiteit',
    status: 'actief',
  },
  'aanmelden-passkey': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'actief',
  },
  'aanmelden-wachtwoord': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'actief',
  },
  'aanmelden-extern': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'actief',
  },
  'aanmelden-github-en-kluis-v1': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'experimenteel',
    vereist: ['aanmelden-extern'],
  },
  'aanmelden-sms': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'actief',
  },
  'aanmeldmethoden-vnext': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'actief',
  },
  'aanmeldmethoden-kaart-v2': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'opruimen',
    vereist: ['aanmeldmethoden-vnext'],
  },
  'afstemming-vnext': {
    functie: ['Синхронізація та обслуговування', 'Afstemming en onderhoud'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'cloud-vnext': {
    functie: ['Файлове сховище Cloud', 'Bestandsopslag Cloud'],
    groep: 'cloud-foto',
    status: 'actief',
  },
  'foto-dienst': {
    functie: ['Служба Фото', 'Fotodienst'],
    groep: 'cloud-foto',
    status: 'actief',
  },
  'cloud-m4-koppelingen-v1': {
    functie: ['Посилання у Cloud', 'Cloud-deellinks'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'cloud-m5-catalogus-v1': {
    functie: ['Каталог дисків Cloud', 'Cloud-schijvencatalogus'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'cloud-m6-beheer-v1': {
    functie: ['Керування дисками Cloud', 'Beheer van Cloud-schijven'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'cloud-m8-mappen-v1': {
    functie: ['Дерево папок Cloud', 'Cloud-mappenboom'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'cloud-m10-beheer-v1': {
    functie: ['Політики Cloud', 'Cloud-beleid'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'cloud-m10-omgeving-v1': {
    functie: ['Політики Cloud', 'Cloud-beleid'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-m10-beheer-v1'],
  },
  'cloud-m11-voorbeeld-v1': {
    functie: ['Попередній перегляд Cloud', 'Cloud-voorvertoning'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'cloud-webdav-v1': {
    functie: ['Зовнішні WebDAV-диски', 'Externe WebDAV-schijven'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['cloud-vnext'],
  },
  'foto-google-drive-v1': {
    functie: ['Служба Фото', 'Fotodienst'],
    groep: 'cloud-foto',
    status: 'actief',
    vereist: ['foto-dienst'],
  },
  'menu-kalender-foto-eigen': {
    functie: ['Пункти меню сервісів', 'Menu-items voor diensten'],
    groep: 'schil',
    status: 'opruimen',
    verouderd: {
      sinds: 'CONSOLIDATIE-001',
      vervanger: 'accountmenu-v3',
      redenUk: 'Окремий перемикач пунктів поглинуто єдиним меню сервісів v3.',
      redenNl: 'Afzonderlijke menuschakelaar is opgenomen in het uniforme accountmenu v3.',
    },
  },
  'huis-vnext': {
    functie: ['Служба «Дім»', 'Dienst «Huis»'],
    groep: 'werkruimte',
    status: 'actief',
  },
  'notities-vnext': {
    functie: ['Служба «Нотатки»', 'Dienst «Notities»'],
    groep: 'werkruimte',
    status: 'actief',
  },
  'notities-agenda-brug-v1': {
    functie: ['Звʼязок Нотаток і Календаря', 'Brug Notities en Agenda'],
    groep: 'werkruimte',
    status: 'actief',
    vereist: ['notities-vnext', 'agenda-v3'],
  },
  'bijlage-viewer-v2': {
    functie: ['Перегляд вкладень', 'Bijlageweergave'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'accountmenu-v2': {
    functie: ['Меню облікового запису', 'Accountmenu'],
    groep: 'schil',
    status: 'opruimen',
    verouderd: {
      sinds: 'RELEASE-001',
      vervanger: 'accountmenu-v3',
      redenUk: 'Уніфіковане меню облікового запису v3 (R2.4) замінило попередні варіанти v1/v2.',
      redenNl: 'Het uniforme accountmenu v3 (R2.4) vervangt de eerdere v1/v2-varianten.',
    },
  },
  'accountmenu-v3': {
    functie: ['Меню облікового запису', 'Accountmenu'],
    groep: 'schil',
    status: 'actief',
  },
  'integraties-catalogus-v2': {
    functie: ['Каталог інтеграцій', 'Integratiecatalogus'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'verbindingen-centrum-v2': {
    functie: ['Центр зʼєднань', 'Verbindingencentrum'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'uitrol-weergave-v2': {
    functie: ['Розгортання та випуски', 'Uitrol en releases'],
    groep: 'tech-ai',
    status: 'actief',
  },
  'mail-zoeken-v2': {
    functie: ['Пошук у пошті', 'Zoeken in mail'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'mail-dienstbruggen-v1': {
    functie: ['Мости пошти до інших служб', 'Mail-dienstbruggen'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'agenda-v3': {
    functie: ['Служба «Календар»', 'Dienst «Agenda»'],
    groep: 'mail-agenda',
    status: 'actief',
  },
  'agenda-koppelingen-v1': {
    functie: ['Зовнішні календарі CalDAV/ICS', 'Externe CalDAV/ICS-agenda’s'],
    groep: 'mail-agenda',
    status: 'actief',
    vereist: ['agenda-v3'],
  },
  'meldingen-v2': {
    functie: ['Центр сповіщень', 'Meldingencentrum'],
    groep: 'meldingen-zoek',
    status: 'actief',
  },
  'meldingen-uitleg-v3': {
    functie: ['Центр сповіщень', 'Meldingencentrum'],
    groep: 'meldingen-zoek',
    status: 'actief',
    vereist: ['meldingen-v2'],
  },
  'ruimtes-scheiding': {
    functie: ['Технічні простори', 'Technische ruimtes'],
    groep: 'tech-ai',
    status: 'actief',
  },
  'ssh-certificaat': {
    functie: ['SSH-сертифікати', 'SSH-certificaten'],
    groep: 'tech-ai',
    status: 'actief',
  },
  'tech-ruimtes-v2': {
    functie: ['Технічні простори', 'Technische ruimtes'],
    groep: 'tech-ai',
    status: 'actief',
    vereist: ['ruimtes-scheiding'],
  },
  'tech-ruimtes-v2-schaduw': {
    functie: ['Технічні простори', 'Technische ruimtes'],
    groep: 'tech-ai',
    status: 'opruimen',
    vereist: ['tech-ruimtes-v2'],
    verouderd: {
      sinds: 'RELEASE-001',
      vervanger: 'tech-ruimtes-v2',
      redenUk: 'Тіньова звірка технічних просторів v2 більше не потрібна після переходу на v2.',
      redenNl: 'Schaduwvergelijking voor tech-ruimtes v2 is overbodig na volledige overstap op v2.',
    },
  },
  'werkblad-v3': {
    functie: ['Робочий стіл', 'Werkblad'],
    groep: 'werkruimte',
    status: 'actief',
  },
  'werkblad-blokken': {
    functie: ['Робочий стіл', 'Werkblad'],
    groep: 'werkruimte',
    status: 'actief',
    vereist: ['werkblad-v3'],
  },
  'klantrelatiebeheer-v1': {
    functie: ['CRM і контакти', 'CRM en contacten'],
    groep: 'werkruimte',
    status: 'actief',
  },
  'werkblad-snelkoppelingen-v1': {
    functie: ['Робочий стіл', 'Werkblad'],
    groep: 'werkruimte',
    status: 'actief',
  },
  'social-overzicht-v1': {
    functie: ['Соціальні мережі', 'Sociale netwerken'],
    groep: 'werkruimte',
    status: 'actief',
  },
  'integraties-adapter-opslaan-v1': {
    functie: ['Власні адаптери інтеграцій', 'Eigen integratie-adapters'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'afstemming-volledig-v1': {
    functie: ['Синхронізація та обслуговування', 'Afstemming en onderhoud'],
    groep: 'integraties-api',
    status: 'actief',
    vereist: ['afstemming-vnext'],
  },
  'ai-chat-apparaatkeuze-v1': {
    functie: ['ШІ-асистент і вибір моделей', 'AI-chat en modelkeuze'],
    groep: 'tech-ai',
    status: 'actief',
  },
  'api-platform-lees-v1': {
    functie: ['Платформовий API v1', 'Platform-API v1'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'mcp-bronnen-live-v1': {
    functie: ['MCP-сервер і ресурси', 'MCP-server en bronnen'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'ai-prijzen-ophalen': {
    functie: ['Тарифи та ліміти ШІ', 'AI-prijzen en verbruik'],
    groep: 'tech-ai',
    status: 'actief',
  },
  'uitrol-telegram-koppeling-v1': {
    functie: ['Розгортання та випуски', 'Uitrol en releases'],
    groep: 'tech-ai',
    status: 'actief',
    vereist: ['uitrol-weergave-v2'],
  },
  'melding-verbinding-bewijs-v1': {
    functie: ['Надійність сповіщень', 'Meldingsbetrouwbaarheid'],
    groep: 'meldingen-zoek',
    status: 'actief',
  },
  'melding-kapsel-aflevering-v1': {
    functie: ['Надійність сповіщень', 'Meldingsbetrouwbaarheid'],
    groep: 'meldingen-zoek',
    status: 'actief',
  },
  'eigen-domeinen-v1': {
    functie: ['Власні домени і DNS', 'Eigen domeinen en DNS'],
    groep: 'integraties-api',
    status: 'experimenteel',
  },
  'github-werkruimte-volledig': {
    functie: ['Робочий простір GitHub', 'GitHub-werkruimte'],
    groep: 'integraties-api',
    status: 'experimenteel',
  },
  'agenten-systeem-v1': {
    functie: ['Агенти розробки', 'Ontwikkelagenten'],
    groep: 'tech-ai',
    status: 'experimenteel',
  },
  'koppelaar-zcode-v1': {
    functie: ['Агенти розробки', 'Ontwikkelagenten'],
    groep: 'tech-ai',
    status: 'experimenteel',
    vereist: ['agenten-systeem-v1'],
  },
  'koppelaar-antigravity-v2': {
    functie: ['Агенти розробки', 'Ontwikkelagenten'],
    groep: 'tech-ai',
    status: 'experimenteel',
    vereist: ['agenten-systeem-v1'],
  },
  'koppelaar-cursor-v1': {
    functie: ['Агенти розробки', 'Ontwikkelagenten'],
    groep: 'tech-ai',
    status: 'experimenteel',
    vereist: ['agenten-systeem-v1'],
  },
  'pc-koppelen-v1': {
    functie: ['Підключення робочих ПК', 'Werk-pc’s koppelen'],
    groep: 'integraties-api',
    status: 'experimenteel',
  },
  'sleutelkaart-v1': {
    functie: ['Фізична ключ-картка', 'Fysieke sleutelkaart'],
    groep: 'identiteit',
    status: 'experimenteel',
  },
  'vaste-links-v1': {
    functie: ['Постійні посилання', 'Vaste links'],
    groep: 'schil',
    status: 'experimenteel',
  },
  'geheugenstand-v1': {
    functie: ['Режим памʼяті оболонки', 'Geheugenstand'],
    groep: 'schil',
    status: 'experimenteel',
  },
  'ecosysteem-koppelingen-v1': {
    functie: ['Граф міжслужбових звʼязків', 'Ecosysteemkoppelingen'],
    groep: 'integraties-api',
    status: 'experimenteel',
  },
  'taken-federatie-v1': {
    functie: ['Федерація завдань', 'Takenfederatie'],
    groep: 'werkruimte',
    status: 'experimenteel',
    parameters: [
      {
        sleutel: 'sync_interval_s',
        naam: ['Інтервал звірки (сек)', 'Synchronisatie-interval (sec)'],
        beschrijving: ['Як часто перевіряється NAHADUVANNYA.md на зміни.', 'Hoe vaak NAHADUVANNYA.md op wijzigingen wordt gecontroleerd.'],
        standaard: 300,
      },
    ],
  },
  'crm-ecosysteem-dossier-v1': {
    functie: ['CRM і контакти', 'CRM en contacten'],
    groep: 'werkruimte',
    status: 'experimenteel',
    vereist: ['klantrelatiebeheer-v1'],
  },
  'cloud-adapters-boom-v1': {
    functie: ['Каталог дисків Cloud', 'Cloud-schijvencatalogus'],
    groep: 'cloud-foto',
    status: 'experimenteel',
    vereist: ['cloud-vnext'],
  },
  'huis-levende-regels-v1': {
    functie: ['Служба «Дім»', 'Dienst «Huis»'],
    groep: 'werkruimte',
    status: 'experimenteel',
    vereist: ['huis-vnext'],
  },
  'github-afstemming-stroom-v1': {
    functie: ['Робочий простір GitHub', 'GitHub-werkruimte'],
    groep: 'integraties-api',
    status: 'experimenteel',
    vereist: ['github-werkruimte-volledig'],
  },
  'zoek-alle-diensten-v1': {
    functie: ['Глобальний пошук екосистеми', 'Globaal ecosysteemzoeken'],
    groep: 'meldingen-zoek',
    status: 'experimenteel',
  },
  'zoek-semantisch-hybride-v1': {
    functie: ['Глобальний пошук екосистеми', 'Globaal ecosysteemzoeken'],
    groep: 'meldingen-zoek',
    status: 'experimenteel',
    vereist: ['zoek-alle-diensten-v1'],
  },
  'mcp-v2-volledig-ecosysteem-v1': {
    functie: ['MCP-сервер і ресурси', 'MCP-server en bronnen'],
    groep: 'integraties-api',
    status: 'experimenteel',
    vereist: ['mcp-bronnen-live-v1'],
  },
  'mcp-klant-oauth-v1': {
    functie: ['MCP-сервер і ресурси', 'MCP-server en bronnen'],
    groep: 'integraties-api',
    status: 'experimenteel',
    vereist: ['mcp-bronnen-live-v1'],
  },
  'api-v1-schrijf-en-webhooks-v1': {
    functie: ['Платформовий API v1', 'Platform-API v1'],
    groep: 'integraties-api',
    status: 'experimenteel',
    vereist: ['api-platform-lees-v1'],
  },
  'ecosysteem-werkstromen-v1': {
    functie: ['Міжслужбові потоки подій', 'Ecosysteem-werkstromen'],
    groep: 'integraties-api',
    status: 'experimenteel',
    vereist: ['ecosysteem-koppelingen-v1'],
    parameters: [
      {
        sleutel: 'max_diepte',
        naam: ['Макс. глибина ланцюжка', 'Max. ketendiepte'],
        beschrijving: ['Захист від зациклення міжслужбових тригерів.', 'Lusbeveiliging voor ketens van gebeurtenissen.'],
        standaard: 5,
      },
    ],
  },
  'koppel-scheiding-v1': {
    functie: ['Розділення адмін- та клієнтських інтеграцій', 'Scheiding van beheer- en klantintegraties'],
    groep: 'integraties-api',
    status: 'experimenteel',
  },
  'sitebouwer-v1': {
    functie: ['Конструктор сайтів і сторінок', 'Site- en paginabouwer'],
    groep: 'schil',
    status: 'experimenteel',
  },
  'afspraak-boeking-v1': {
    functie: ['Запис на зустріч і бронювання', 'Afsprakenboeking'],
    groep: 'mail-agenda',
    status: 'experimenteel',
  },
  'eenvoudige-facturen-v1': {
    functie: ['CRM і рахунки', 'CRM en facturen'],
    groep: 'werkruimte',
    status: 'experimenteel',
    vereist: ['klantrelatiebeheer-v1'],
  },
  'sitebouwer-hulp-v1': {
    functie: ['Міні-довідка і міст заявок SiteBouwer ↔ CRM', 'Mini-help en brug SiteBouwer ↔ CRM'],
    groep: 'schil',
    status: 'experimenteel',
    vereist: ['sitebouwer-v1'],
  },
  'sitebouwer-aanbod-v1': {
    functie: ['Конструктор сайтів і сторінок', 'Site- en paginabouwer'],
    groep: 'schil',
    status: 'experimenteel',
    vereist: ['sitebouwer-v1'],
  },
  'postkwantum-schild-v1': {
    functie: ['Постквантовий щит і аудит', 'Postkwantumschild en audit'],
    groep: 'identiteit',
    status: 'experimenteel',
  },
  'kluis-wizard-herontwerp-v1': {
    functie: ['Сховище секретів, підключення й майстер', 'Geheimenkluis, verbindingen en koppelwizard'],
    groep: 'integraties-api',
    status: 'actief',
  },
  'uitrol-keten-v1': {
    functie: ['Ланцюжок оновлень сайту', 'Updateketen van de site'],
    groep: 'tech-ai',
    status: 'opruimen',
  },
  'uitrol-opmerkingen-v1': {
    functie: ['Обговорення випусків оновлень', 'Bespreking van site-uitgaven'],
    groep: 'tech-ai',
    status: 'experimenteel',
  },
  'uitrol-recent-v3': {
    functie: ['Новий простір «Останні розгортання»', 'Nieuwe werkruimte «Laatste uitrollen»'],
    groep: 'tech-ai',
    status: 'experimenteel',
  },
  'sitebouwer-vnext-v1': {
    functie: ['Конструктор сайтів і сторінок', 'Site- en paginabouwer'],
    groep: 'schil',
    status: 'opruimen',
    vereist: ['sitebouwer-v1'],
  },
  'telegram-centrum-v1': {
    functie: ['Телеграм-центр, канали та ШІ-бот', 'Telegram-centrum, kanalen en AI-bot'],
    groep: 'tech-ai',
    status: 'experimenteel',
  },
  'aanmelden-email-code': {
    functie: ['Способи входу', 'Aanmeldmethoden'],
    groep: 'identiteit',
    status: 'experimenteel',
  },
  'mail-groepering-v1': {
    functie: ['Пошта і гнучкі групи', 'E-mail en flexibele groepen'],
    groep: 'mail-agenda',
    status: 'experimenteel',
  },
  'werkstaat-continuiteit-v1': {
    functie: ['Оболонка та пам’ять стану', 'Schil en werkstaatgeheugen'],
    groep: 'schil',
    status: 'experimenteel',
  },
};

export const VLAG_REGELS: Record<string, VlagRegel> = Object.fromEntries(
  Object.entries(VLAG_UITLEG).map(([sleutel, uitleg]) => {
    const meta = VLAG_META[sleutel] ?? {
      functie: ['Загальна функція', 'Algemene functie'] as [string, string],
      groep: 'schil' as VlagGroepId,
      status: 'actief' as VlagStatus,
    };
    return [sleutel, { sleutel, ...uitleg, ...meta }];
  }),
);

export function vlagRegel(sleutel: string): VlagRegel | null {
  return VLAG_REGELS[sleutel] ?? null;
}

/**
 * Перевірка сумісності комбінації прапорців (R4 / VLAG-002):
 * - блокує взаємні виключення (`conflicten`) і відсутні залежності (`vereist`), повертаючи `ok: false`;
 * - збирає неблокувальні попередження для активних застарілих (`verouderd`) і готових до прибирання (`opruimen`) прапорців.
 */
export function valideerVlaggenCombinatie(
  standen: Record<string, boolean>,
  regels: Record<string, Pick<VlagRegel, 'naam' | 'status' | 'vereist' | 'conflicten' | 'verouderd'>> = VLAG_REGELS,
): VlagValidatieUitkomst {
  const conflicten: VlagConflictMelding[] = [];
  const ontbrekendeVereisten: VlagVereisteMelding[] = [];
  const waarschuwingen: VlagWaarschuwing[] = [];
  const fouten: VlagFoutMelding[] = [];
  const gezienConflict = new Set<string>();
  const gezienVereiste = new Set<string>();

  for (const [sleutel, actief] of Object.entries(standen)) {
    if (actief !== true) continue;
    const regel = regels[sleutel];
    if (!regel) continue;

    for (const tegenhanger of regel.conflicten ?? []) {
      if (standen[tegenhanger] !== true) continue;
      const paar = sleutel < tegenhanger ? `${sleutel}::${tegenhanger}` : `${tegenhanger}::${sleutel}`;
      if (gezienConflict.has(paar)) continue;
      gezienConflict.add(paar);
      const tegenRegel = regels[tegenhanger];
      const naamUk = regel.naam[0] || sleutel;
      const naamNl = regel.naam[1] || sleutel;
      const tegenUk = tegenRegel?.naam[0] || tegenhanger;
      const tegenNl = tegenRegel?.naam[1] || tegenhanger;
      const redenUk = `Прапорець «${naamUk}» (${sleutel}) несумісний із «${tegenUk}» (${tegenhanger}).`;
      const redenNl = `Schakelaar «${naamNl}» (${sleutel}) is onverenigbaar met «${tegenNl}» (${tegenhanger}).`;
      conflicten.push({ sleutel, tegenhanger, redenUk, redenNl });
      fouten.push({ code: 'VLAG_CONFLICT', sleutel, gerelateerd: tegenhanger, redenUk, redenNl });
    }

    for (const vereist of regel.vereist ?? []) {
      if (standen[vereist] === true) continue;
      const paar = `${sleutel}=>${vereist}`;
      if (gezienVereiste.has(paar)) continue;
      gezienVereiste.add(paar);
      const reqRegel = regels[vereist];
      const naamUk = regel.naam[0] || sleutel;
      const naamNl = regel.naam[1] || sleutel;
      const reqUk = reqRegel?.naam[0] || vereist;
      const reqNl = reqRegel?.naam[1] || vereist;
      const redenUk = `Для «${naamUk}» (${sleutel}) спочатку потрібно ввімкнути «${reqUk}» (${vereist}).`;
      const redenNl = `Voor «${naamNl}» (${sleutel}) moet eerst «${reqNl}» (${vereist}) ingeschakeld zijn.`;
      ontbrekendeVereisten.push({ sleutel, vereist, redenUk, redenNl });
      fouten.push({ code: 'VLAG_VEREIST_ONTBREEKT', sleutel, gerelateerd: vereist, redenUk, redenNl });
    }

    if (regel.status === 'verouderd' || regel.status === 'opruimen' || regel.verouderd) {
      const code = regel.status === 'opruimen' ? 'VLAG_OPRUIMEN' : 'VLAG_VEROUDERD';
      const redenUk =
        regel.verouderd?.redenUk ||
        `Прапорець «${regel.naam[0] || sleutel}» позначено як застарілий і готовий до переведення у постійний стан.`;
      const redenNl =
        regel.verouderd?.redenNl ||
        `Schakelaar «${regel.naam[1] || sleutel}» is als verouderd gemarkeerd en klaar om blijvend in de code op te nemen.`;
      waarschuwingen.push({
        code,
        sleutel,
        vervanger: regel.verouderd?.vervanger,
        redenUk,
        redenNl,
      });
    }
  }

  return {
    ok: conflicten.length === 0 && ontbrekendeVereisten.length === 0,
    conflicten,
    ontbrekendeVereisten,
    ontbreekt: ontbrekendeVereisten,
    waarschuwingen,
    fouten,
  };
}

