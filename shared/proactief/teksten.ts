// PROACTIEF-001 — alle teksten van de Proactieve AI-assistent (ПАІ), uk + nl als paar [uk, nl], zoals shared/agenda-model.ts.
// Taalwet: alleen echt Oekraïens en Nederlands; geen Russisch, geen Engels (behalve onvertaalbare technische namen).
// Elke tekst legt uit wat er gebeurt, in gewone woorden; niets is een kale herhaling van de knopnaam.
import {
  MOTOR_BESCHIKBAARHEDEN, MOTOREN, RECHT_INFO, RECHTEN, WIZARD_STAPPEN,
  type JournaalSoort, type MotorBeschikbaarheid, type MotorId, type MotorInfo, type ProactiefFoutCode, type Recht, type RegelSoort, type Risico,
  type Taal, type TermijnKeuze, type ToestemmingStand, type Tweetalig, type VoorstelStatus, type WizardStap, type MotorStatusCode, type LokaleMotorId,
} from './model';

export const proactiefTekst = (paar: Tweetalig, taal: Taal): string => (taal === 'uk' ? paar[0] : paar[1]);

// ---------------------------------------------------------------------------------------------- namen
export const TITEL: Tweetalig = ['AI-асистент', 'AI-assistent'];
export const ONDERTITEL: Tweetalig = [
  'Помічає важливе сам і пропонує дію. Усе, що виходить назовні, робить лише з вашого дозволу.',
  'Merkt zelf belangrijke dingen op en stelt een actie voor. Alles wat naar buiten gaat, doet hij alleen met uw toestemming.',
];

export const REGEL_NAAM: Record<RegelSoort, Tweetalig> = {
  'prijs-mail': ['Зміна ціни підписки чи тарифу (з листів)', 'Prijswijziging van abonnement of tarief (uit e-mails)'],
  'agenda-overlap': ['Накладки в календарі', 'Overlappende afspraken in de agenda'],
  'ochtend-briefing': ['Ранковий брифінг', 'Ochtendbriefing'],
  advertenties: ['Нові оголошення за вашими умовами', 'Nieuwe advertenties volgens uw voorwaarden'],
};
export const REGEL_UITLEG: Record<RegelSoort, Tweetalig> = {
  'prijs-mail': [
    'Дивиться на відправника, тему, дату й суми у нових листах і помічає, коли постачальник повідомляє про нову ціну. Вміст листів не зберігається.',
    'Kijkt naar afzender, onderwerp, datum en bedragen van nieuwe e-mails en merkt het op als een leverancier een nieuwe prijs meldt. De inhoud van e-mails wordt niet bewaard.',
  ],
  'agenda-overlap': [
    'Перевіряє наступні дні у вашому календарі й показує зустрічі, що перетинаються. Перенесення робить лише після вашого «Схвалити» або за дозволом, який ви дали окремо.',
    'Controleert de komende dagen in uw agenda en toont afspraken die overlappen. Verplaatsen gebeurt alleen na uw «Goedkeuren» of met een toestemming die u apart gaf.',
  ],
  'ochtend-briefing': [
    'Щодня в обраний час збирає короткий план: зустрічі, важливі листи та пропозиції, що чекають на вас.',
    'Stelt elke dag op het gekozen tijdstip een kort plan samen: afspraken, belangrijke e-mails en voorstellen die op u wachten.',
  ],
  advertenties: [
    'Асистент читає листи-сповіщення від сайтів оголошень у вашій пошті й показує лише ті, що підходять під ціну, місце й слова. Самі сайти він не відкриває.',
    'De assistent leest meldingsmails van advertentiesites in uw mailbox en toont alleen die welke passen bij de prijs, plaats en woorden. De sites zelf opent hij niet.',
  ],
};

// ---------------------------------------------------------------------------------------------- termijnen
export const TERMIJN_NAAM: Record<TermijnKeuze, Tweetalig> = {
  uit: ['Вимкнено', 'Uit'],
  '1d': ['1 день', '1 dag'],
  '7d': ['7 днів', '7 dagen'],
  '30d': ['30 днів', '30 dagen'],
  altijd: ['Завжди (без строку)', 'Altijd (zonder einde)'],
};
export const TERMIJN_UITLEG: Record<TermijnKeuze, Tweetalig> = {
  uit: ['Асистент цього не робить.', 'De assistent doet dit niet.'],
  '1d': ['Діє добу від моменту вибору, потім вимикається сам.', 'Geldt één dag vanaf nu en schakelt dan zelf uit.'],
  '7d': ['Діє тиждень, потім вимикається сам.', 'Geldt een week en schakelt dan zelf uit.'],
  '30d': ['Діє 30 днів, потім вимикається сам.', 'Geldt 30 dagen en schakelt dan zelf uit.'],
  altijd: [
    'Діє без строку, доки ви самі не зупините. Кнопка «Зупинити» завжди поруч.',
    'Geldt zonder einddatum totdat u zelf stopt. De knop «Stoppen» staat altijd binnen handbereik.',
  ],
};

// ---------------------------------------------------------------------------------------------- rechten
export const RECHT_NAAM: Record<Recht, Tweetalig> = {
  'lezen.koppen': ['Читати заголовки', 'Kopteksten lezen'],
  'lezen.inhoud': ['Читати вміст листа', 'Inhoud van een e-mail lezen'],
  'concept.mail': ['Створювати чернетки листів', 'Conceptmails maken'],
  'mail.verzenden': ['Надсилати листи без питання', 'E-mails versturen zonder te vragen'],
  'agenda.verplaatsen': ['Переносити події без питання', 'Afspraken verplaatsen zonder te vragen'],
  'kanaal.telegram': ['Надсилати брифінг у Telegram', 'Briefing naar Telegram sturen'],
  'analyse.extern': ['Передавати дані зовнішньому AI', 'Gegevens aan externe AI geven'],
};

/** Wat dit recht in gewone woorden betekent, zonder bron en termijn. */
const RECHT_WAT: Record<Recht, Tweetalig> = {
  'lezen.koppen': [
    'бачити відправника, тему, дату й початок листа (до 200 знаків), щоб помітити, коли змінилася ціна',
    'afzender, onderwerp, datum en het begin van een e-mail zien (tot 200 tekens), om een prijswijziging te merken',
  ],
  'lezen.inhoud': [
    'відкривати весь вміст листів, що вже збіглися за заголовком; вміст не зберігається',
    'de volledige inhoud openen van e-mails die al op de kop overeenkomen; de inhoud wordt niet bewaard',
  ],
  'concept.mail': [
    'самому створювати чернетки листів у вашій поштовій скриньці; надсилати їх не може',
    'zelf conceptmails in uw mailbox maken; versturen kan hij niet',
  ],
  'mail.verzenden': [
    'самому надсилати листи від вашого імені, не питаючи щоразу',
    'zelf e-mails namens u versturen zonder elke keer te vragen',
  ],
  'agenda.verplaatsen': [
    'самому переносити події у вашому календарі, не питаючи щоразу',
    'zelf afspraken in uw agenda verplaatsen zonder elke keer te vragen',
  ],
  'kanaal.telegram': [
    'надсилати ранковий брифінг у ваші прив\u2019язані чати Telegram (за замовчуванням лише кількості й часи)',
    'de ochtendbriefing naar uw gekoppelde Telegram-chats sturen (standaard alleen aantallen en tijden)',
  ],
  'analyse.extern': [
    'передавати вибраному зовнішньому AI тему, домен відправника, суми й час подій; вміст листів не передається ніколи',
    'het onderwerp, het afzenderdomein, bedragen en tijden van afspraken aan de gekozen externe AI geven; de inhoud van e-mails nooit',
  ],
};

export const RISICO_NAAM: Record<Risico, Tweetalig> = {
  laag: ['Низький ризик', 'Laag risico'],
  midden: ['Середній ризик', 'Middelmatig risico'],
  hoog: ['Високий ризик', 'Hoog risico'],
};

/** Risicotekst bij het «!»: wat er mis kan gaan en hoe u het stopt. Alleen voor rechten met een uitroepteken. */
const RECHT_RISICO: Record<Recht, Tweetalig> = {
  'lezen.koppen': ['', ''],
  'lezen.inhoud': [
    'Асистент побачить усе, що написано в таких листах (паролі, рахунки, особисте). Він не зберігає вміст, але читає його на сервері.',
    'De assistent ziet alles wat in zulke e-mails staat (wachtwoorden, rekeningen, persoonlijke zaken). Hij bewaart de inhoud niet, maar leest hem wel op de server.',
  ],
  'concept.mail': [
    'У вашій скриньці з\u2019являтимуться чернетки, які ви не просили. Надіслати їх асистент не може, але чернетку можна випадково надіслати самому.',
    'In uw mailbox verschijnen concepten waar u niet om vroeg. De assistent kan ze niet versturen, maar u kunt er per ongeluk zelf een versturen.',
  ],
  'mail.verzenden': [
    'Лист піде від вашого імені одразу, і його неможливо відкликати. Помилка асистента означає, що адресат отримає неправильний лист.',
    'De e-mail gaat meteen namens u weg en is niet terug te halen. Een fout van de assistent betekent dat de ontvanger een verkeerde e-mail krijgt.',
  ],
  'agenda.verplaatsen': [
    'Події зміняться в календарі й запрошені побачать нові часи. Перенесення можна повернути, але інші вже могли його побачити.',
    'Afspraken veranderen in de agenda en genodigden zien de nieuwe tijden. U kunt het terugdraaien, maar anderen hebben het misschien al gezien.',
  ],
  'kanaal.telegram': [
    'Брифінг піде на сервери Telegram. За замовчуванням там лише кількості й часи; назви подій і тем листів додаються тільки якщо ви це ввімкнете.',
    'De briefing gaat via de servers van Telegram. Standaard staan er alleen aantallen en tijden in; titels van afspraken en onderwerpen komen er alleen bij als u dat aanzet.',
  ],
  'analyse.extern': [
    'Тема, домен відправника, суми й часи подій підуть на сервери зовнішнього постачальника AI за його правилами. Тіло листа не надсилається; ключі й паролі вирізаються. Повернути надіслане неможливо.',
    'Onderwerp, afzenderdomein, bedragen en tijden gaan naar de servers van de externe AI-aanbieder, onder zijn regels. De inhoud van e-mails wordt niet verstuurd; sleutels en wachtwoorden worden eruit gehaald. Verstuurde gegevens zijn niet terug te halen.',
  ],
};

export const rechtToelichting = (recht: Recht): Tweetalig => RECHT_WAT[recht];
export const rechtRisicoTekst = (recht: Recht): Tweetalig => RECHT_RISICO[recht];

const datumTekst = (ms: number, taal: Taal): string => {
  const d = new Date(ms);
  const jaar = d.toLocaleString('en-GB', { timeZone: 'Europe/Brussels', year: 'numeric' });
  const maand = d.toLocaleString('en-GB', { timeZone: 'Europe/Brussels', month: '2-digit' });
  const dag = d.toLocaleString('en-GB', { timeZone: 'Europe/Brussels', day: '2-digit' });
  return taal === 'uk' ? dag + '.' + maand + '.' + jaar : dag + '-' + maand + '-' + jaar;
};

/** «Асистент може … з джерела X до дати / без строку.» — één zin die in het scherm en in het journaal staat. */
export function toestemmingUitleg(recht: Recht, bronLabel: string, verlooptOp: number | null, stand: ToestemmingStand): Tweetalig {
  const wat = RECHT_WAT[recht];
  if (stand === 'uit') return [
    'Вимкнено: асистент не може ' + wat[0] + ' (' + bronLabel + ').',
    'Uit: de assistent mag niet ' + wat[1] + ' (' + bronLabel + ').',
  ];
  if (stand === 'verlopen') return [
    'Строк минув: асистент більше не може ' + wat[0] + ' (' + bronLabel + '). Дайте дозвіл знову, якщо потрібно.',
    'Verlopen: de assistent mag niet meer ' + wat[1] + ' (' + bronLabel + '). Geef opnieuw toestemming als u dat wilt.',
  ];
  return [
    'Асистент може ' + wat[0] + ' (' + bronLabel + ') ' + (verlooptOp == null ? 'без строку, поки ви не зупините.' : 'до ' + datumTekst(verlooptOp, 'uk') + '.'),
    'De assistent mag ' + wat[1] + ' (' + bronLabel + ') ' + (verlooptOp == null ? 'zonder einddatum, totdat u stopt.' : 'tot ' + datumTekst(verlooptOp, 'nl') + '.'),
  ];
}

export const STAND_NAAM: Record<ToestemmingStand, Tweetalig> = {
  uit: ['Вимкнено', 'Uit'],
  aan: ['Увімкнено на строк', 'Aan voor een periode'],
  altijd: ['Завжди', 'Altijd'],
  verlopen: ['Строк минув', 'Verlopen'],
};

export const STOP_KNOP: Tweetalig = ['Зупинити', 'Stoppen'];
export const STOP_ALLES_KNOP: Tweetalig = ['Зупинити все', 'Alles stoppen'];
export const STOP_ALLES_UITLEG: Tweetalig = [
  'Вимикає всі правила, знімає всі дозволи й відхиляє пропозиції, що чекають. Налаштування рушія лишаються.',
  'Zet alle regels uit, trekt alle toestemmingen in en wijst wachtende voorstellen af. De motorkeuze blijft staan.',
];

// ---------------------------------------------------------------------------------------------- motoren
type MotorTekst = Omit<MotorInfo, 'beschikbaarheid'>;
export const MOTOR_TEKST: Record<MotorId, MotorTekst> = {
  regels: {
    id: 'regels', vraagtToestemming: false,
    naam: ['Правила на сервері', 'Regels op de server'],
    beschrijving: [
      'Прості правила: ключові слова в темі листа, суми й валюти, порівняння зі старою ціною, перетин часу подій. Нічого не «вигадує», тому може пропустити нестандартний лист.',
      'Eenvoudige regels: trefwoorden in het onderwerp, bedragen en valuta, vergelijking met de oude prijs, overlap van tijden. Verzint niets, maar kan een ongewone e-mail missen.',
    ],
    dataWaarheen: [
      'Дані нікуди не йдуть: усе аналізується на вашому сервері.',
      'Er gaat niets weg: alles wordt op uw eigen server geanalyseerd.',
    ],
  },
  ollama: {
    id: 'ollama', vraagtToestemming: false,
    naam: ['Локальна модель Ollama', 'Lokaal model Ollama'],
    beschrijving: [
      'Модель на вашому власному сервері розуміє листи краще за прості правила й не потребує зовнішніх служб.',
      'Een model op uw eigen server begrijpt e-mails beter dan eenvoudige regels en heeft geen externe diensten nodig.',
    ],
    dataWaarheen: [
      'Тема, домен відправника, суми й часи йдуть лише на ваш сервер із Ollama. Назовні нічого.',
      'Onderwerp, afzenderdomein, bedragen en tijden gaan alleen naar uw eigen Ollama-server. Niets naar buiten.',
    ],
  },
  extern: {
    id: 'extern', vraagtToestemming: true,
    naam: ['Зовнішній AI', 'Externe AI'],
    beschrijving: [
      'Найрозумніший варіант: постачальник AI, якого ви вибрали, з вашим особистим ключем. Потребує вашої окремої згоди.',
      'De slimste keuze: de AI-aanbieder die u kiest, met uw persoonlijke sleutel. Vraagt om uw aparte toestemming.',
    ],
    dataWaarheen: [
      'Тема, домен відправника, суми й часи подій підуть на сервери вибраного постачальника. Тіло листа не надсилається ніколи, ключі й паролі вирізаються.',
      'Onderwerp, afzenderdomein, bedragen en tijden gaan naar de servers van de gekozen aanbieder. De inhoud van e-mails wordt nooit verstuurd; sleutels en wachtwoorden worden eruit gehaald.',
    ],
  },
};
/** ПАІ-БРАУЗЕР: тексти двох рушіїв на власному ПК (лише приватний простір); див. LOKALE_MOTOREN у model.ts. */
export const LOKALE_MOTOR_TEKST: Record<LokaleMotorId, { naam: Tweetalig; beschrijving: Tweetalig; dataWaarheen: Tweetalig }> = {
  'pc-ollama': {
    naam: ['Ollama на моєму ПК', 'Ollama op mijn pc'],
    beschrijving: [
      'Ваша власна модель Ollama на вашому ПК через агента ПК. Працює, лише коли ПК увімкнено; рахує на процесорі й пам’яті ПК.',
      'Uw eigen Ollama-model op uw pc via de pc-agent. Werkt alleen als de pc aan staat; rekent op processor en geheugen van de pc.',
    ],
    dataWaarheen: [
      'Тема, домен відправника, суми й часи йдуть підписаною командою лише на ваш ПК. Назовні нічого.',
      'Onderwerp, afzenderdomein, bedragen en tijden gaan met een ondertekende opdracht alleen naar uw pc. Niets naar buiten.',
    ],
  },
  chrome: {
    naam: ['Chrome на моєму ПК', 'Chrome op mijn pc'],
    beschrijving: [
      'Вбудована модель Chrome на вашому ПК через розширення «Мій простір». Працює, лише коли Chrome відкрито.',
      'Het ingebouwde model van Chrome op uw pc via de extensie «Мій простір». Werkt alleen als Chrome open staat.',
    ],
    dataWaarheen: [
      'Тема, домен відправника, суми й часи йдуть лише в Chrome на вашому ПК. Google їх не отримує.',
      'Onderwerp, afzenderdomein, bedragen en tijden gaan alleen naar Chrome op uw pc. Google krijgt ze niet.',
    ],
  },
};
export const BESCHIKBAARHEID_TEKST: Record<MotorBeschikbaarheid, Tweetalig> = {
  beschikbaar: ['Доступно', 'Beschikbaar'],
  'niet-ingericht': ['Власник сайту ще не налаштував цей рушій', 'De eigenaar van de site heeft deze motor nog niet ingesteld'],
  binnenkort: ['Скоро: ще не готово', 'Binnenkort: nog niet klaar'],
};
export const motorInfoMet = (beschikbaarheid: Readonly<Record<MotorId, MotorBeschikbaarheid>>): MotorInfo[] =>
  MOTOREN.map((id) => ({ ...MOTOR_TEKST[id], beschikbaarheid: beschikbaarheid[id] }));

// ---------------------------------------------------------------------------------------------- wizard
export const WIZARD_TEKST: Record<WizardStap, { titel: Tweetalig; uitleg: Tweetalig }> = {
  welkom: {
    titel: ['Налаштування AI-асистента', 'AI-assistent instellen'],
    uitleg: [
      'Поки ви не завершите ці кроки, асистент нічого не робить. Нічого не вибрано наперед: усе вирішуєте ви й можете змінити будь-коли.',
      'Zolang u deze stappen niet afrondt, doet de assistent niets. Er is niets vooraf gekozen: u beslist alles en kunt het altijd wijzigen.',
    ],
  },
  motor: {
    titel: ['Чим аналізувати', 'Waarmee analyseren'],
    uitleg: [
      'Виберіть, хто «думає»: прості правила, ваша локальна модель чи зовнішній AI. У кожного нижче написано, які дані куди йдуть.',
      'Kies wie «denkt»: eenvoudige regels, uw lokale model of een externe AI. Bij elk staat hieronder welke gegevens waarheen gaan.',
    ],
  },
  bronnen: {
    titel: ['Що може читати', 'Wat mag worden gelezen'],
    uitleg: [
      'Виберіть пошту й календар, які асистент дивитиметься, і на який строк ви це дозволяєте.',
      'Kies de mailboxen en agenda\u2019s die de assistent bekijkt en voor welke periode u dat toestaat.',
    ],
  },
  acties: {
    titel: ['Що може робити без питання', 'Wat mag hij doen zonder te vragen'],
    uitleg: [
      'За замовчуванням асистент лише пропонує, а ви схвалюєте кожну дію. Тут можна дозволити окремі дії наперед, на строк чи без строку. Для кожної потрібне підтвердження входу.',
      'Standaard stelt de assistent alleen voor en keurt u elke actie goed. Hier kunt u afzonderlijke acties vooraf toestaan, voor een periode of zonder einde. Voor elke actie is een bevestiging van uw login nodig.',
    ],
  },
  briefing: {
    titel: ['Ранковий брифінг', 'Ochtendbriefing'],
    uitleg: [
      'Виберіть, о котрій годині отримувати брифінг. Його можна показувати на сайті та, за вашим дозволом, надсилати в Telegram.',
      'Kies hoe laat u de briefing krijgt. Hij kan op de site worden getoond en, met uw toestemming, naar Telegram worden gestuurd.',
    ],
  },
  samenvatting: {
    titel: ['Ось що ви дозволили', 'Dit heeft u toegestaan'],
    uitleg: [
      'Перегляньте підсумок. Після «Завершити й увімкнути» асистент почне працювати; зупинити його можна одним дотиком.',
      'Bekijk het overzicht. Na «Afronden en inschakelen» gaat de assistent aan het werk; u stopt hem met één tik.',
    ],
  },
};
export const WIZARD_KNOPPEN = {
  volgende: ['Далі', 'Volgende'] as Tweetalig,
  terug: ['Назад', 'Terug'] as Tweetalig,
  afronden: ['Завершити й увімкнути', 'Afronden en inschakelen'] as Tweetalig,
  nogTeDoen: ['Завершіть налаштування', 'Rond de instelling af'] as Tweetalig,
  opnieuw: ['Змінити налаштування', 'Instellingen wijzigen'] as Tweetalig,
};
export const wizardStapNummer = (stap: WizardStap): number => WIZARD_STAPPEN.indexOf(stap) + 1;

// ---------------------------------------------------------------------------------------------- journaal, voorstellen
export const JOURNAAL_NAAM: Record<JournaalSoort, Tweetalig> = {
  controle: ['Перевірка', 'Controle'],
  vondst: ['Знахідка', 'Bevinding'],
  voorstel: ['Пропозиція', 'Voorstel'],
  besluit: ['Рішення', 'Besluit'],
  automatisch: ['Автоматично за дозволом', 'Automatisch met toestemming'],
  telegram: ['Telegram', 'Telegram'],
  instelling: ['Налаштування', 'Instelling'],
  fout: ['Помилка', 'Fout'],
  stop: ['Зупинено', 'Gestopt'],
};
export const VOORSTEL_STATUS_NAAM: Record<VoorstelStatus, Tweetalig> = {
  'wacht-op-eigenaar': ['Чекає власника', 'Wacht op de eigenaar'],
  goedgekeurd: ['Схвалено', 'Goedgekeurd'],
  bezig: ['Виконується', 'Bezig'],
  uitgevoerd: ['Виконано', 'Uitgevoerd'],
  mislukt: ['Не вдалося', 'Mislukt'],
  afgewezen: ['Відхилено', 'Afgewezen'],
  verlopen: ['Строк минув', 'Verlopen'],
};
export const KNOP = {
  goedkeuren: ['Схвалити', 'Goedkeuren'] as Tweetalig,
  afwijzen: ['Відхилити', 'Afwijzen'] as Tweetalig,
  bronOpenen: ['Відкрити джерело', 'Bron openen'] as Tweetalig,
  regelUit: ['Вимкнути правило', 'Regel uitzetten'] as Tweetalig,
  nu: ['Перевірити зараз', 'Nu controleren'] as Tweetalig,
  terugdraaien: ['Скасувати', 'Ongedaan maken'] as Tweetalig,
  wissen: ['Видалити запис', 'Record wissen'] as Tweetalig,
  verlenen: ['Дозволити', 'Toestaan'] as Tweetalig,
  intrekken: ['Відкликати', 'Intrekken'] as Tweetalig,
};
/** Voortgang en uitkomst bij elke knop (de eigenaar wil nooit een stille knop). */
export const VOORTGANG = {
  bezig: ['Виконується…', 'Bezig…'] as Tweetalig,
  gelukt: ['Готово', 'Gelukt'] as Tweetalig,
  mislukt: ['Не вдалося. Спробуйте ще раз.', 'Mislukt. Probeer het opnieuw.'] as Tweetalig,
};

// ---------------------------------------------------------------------------------------------- schermen
export const SCHERM = {
  instellingen: ['AI-асистент', 'AI-assistent'] as Tweetalig,
  journaal: ['Журнал активності', 'Activiteitenlogboek'] as Tweetalig,
  journaalUitleg: [
    'Що асистент перевірив, знайшов, запропонував і зробив. Тут можна скасувати правило чи пропозицію.',
    'Wat de assistent controleerde, vond, voorstelde en deed. Hier kunt u een regel of voorstel annuleren.',
  ] as Tweetalig,
  privacy: ['Центр конфіденційності', 'Privacycentrum'] as Tweetalig,
  privacyUitleg: [
    'Усі джерела, дозволи й рушій в одному місці. Одним дотиком можна відключити джерело чи зняти дозвіл.',
    'Alle bronnen, toestemmingen en de motor op één plek. Met één tik koppelt u een bron los of trekt u een toestemming in.',
  ] as Tweetalig,
  briefing: ['Ранковий брифінг', 'Ochtendbriefing'] as Tweetalig,
  meldingFilter: ['AI-асистент', 'AI-assistent'] as Tweetalig,
  leeg: ['Поки що нічого немає.', 'Er is nog niets.'] as Tweetalig,
  uitgeschakeld: ['Асистент вимкнений, доки ви не завершите налаштування.', 'De assistent is uit totdat u de instelling afrondt.'] as Tweetalig,
};

// ---------------------------------------------------------------------------------------------- fouten
export const FOUT_TEKST: Record<ProactiefFoutCode, Tweetalig> = {
  PROACTIEF_VLAG_UIT: ['Ця можливість ще не ввімкнена для вас.', 'Deze functie is voor u nog niet ingeschakeld.'],
  PROACTIEF_RUIMTE_TECHNISCH: ['Асистент працює лише в особистому просторі.', 'De assistent werkt alleen in de persoonlijke ruimte.'],
  PROACTIEF_INSTELLEN_NODIG: ['Спершу завершіть налаштування асистента.', 'Rond eerst de instelling van de assistent af.'],
  PROACTIEF_MOTOR_NIET_GEKOZEN: ['Виберіть, чим аналізувати. Нічого не вибрано наперед.', 'Kies waarmee geanalyseerd wordt. Er is niets vooraf gekozen.'],
  PROACTIEF_MOTOR_NIET_BESCHIKBAAR: ['Цей рушій зараз недоступний. Виберіть інший або зачекайте.', 'Deze motor is nu niet beschikbaar. Kies een andere of wacht.'],
  PROACTIEF_AANBIEDER_NODIG: ['Виберіть постачальника зовнішнього AI.', 'Kies de aanbieder van de externe AI.'],
  PROACTIEF_EXTERN_ZONDER_TOESTEMMING: ['Для зовнішнього AI потрібна ваша окрема згода.', 'Voor externe AI is uw aparte toestemming nodig.'],
  PROACTIEF_REGEL_ONBEKEND: ['Такого правила немає.', 'Deze regel bestaat niet.'],
  PROACTIEF_REGEL_ONGELDIG: ['Правило заповнене неправильно.', 'De regel is niet goed ingevuld.'],
  PROACTIEF_BRON_ONBEKEND: ['Такого джерела немає або воно вже відключене.', 'Deze bron bestaat niet of is al losgekoppeld.'],
  PROACTIEF_TOESTEMMING_ONTBREEKT: ['Для цього потрібен дозвіл. Дайте його в налаштуваннях асистента.', 'Hiervoor is toestemming nodig. Geef die in de instellingen van de assistent.'],
  PROACTIEF_TOESTEMMING_ONGELDIG: ['Цей дозвіл не підходить до цього джерела.', 'Deze toestemming past niet bij deze bron.'],
  PROACTIEF_TERMIJN_ONGELDIG: ['Такого строку немає в списку.', 'Deze periode staat niet in de lijst.'],
  PROACTIEF_VOORSTEL_ONBEKEND: ['Такої пропозиції немає.', 'Dit voorstel bestaat niet.'],
  PROACTIEF_VOORSTEL_AL_BESLOTEN: ['Про цю пропозицію вже ухвалено рішення.', 'Over dit voorstel is al besloten.'],
  PROACTIEF_VOORSTEL_VERLOPEN: ['Строк пропозиції минув. Асистент запропонує знову, якщо це ще актуально.', 'Het voorstel is verlopen. De assistent stelt het opnieuw voor als het nog speelt.'],
  PROACTIEF_HASH_KLOPT_NIET: ['Пропозиція змінилася, поки ви дивилися. Оновіть сторінку й перегляньте її ще раз.', 'Het voorstel is veranderd terwijl u keek. Ververs de pagina en bekijk het opnieuw.'],
  PROACTIEF_TE_VEEL_VERZOEKEN: ['Забагато запитів. Спробуйте за хвилину.', 'Te veel verzoeken. Probeer het over een minuut.'],
  PROACTIEF_INVOER_ONGELDIG: ['Дані заповнені неправильно.', 'De gegevens zijn niet goed ingevuld.'],
  STEP_UP_STRONG_REQUIRED: ['Потрібне свіже підтвердження входу (ключ доступу або код). Підтвердьте й повторіть.', 'Een verse bevestiging van uw login is nodig (passkey of code). Bevestig en probeer opnieuw.'],
  OWNER_SESSION_REQUIRED: ['Увійдіть знову.', 'Meld u opnieuw aan.'],
};

/** Controle voor de tests: elk recht heeft naam, toelichting en (bij «!») een risicotekst. */
export const TEKSTEN_VOLLEDIG = (): boolean =>
  RECHTEN.every((r) => RECHT_NAAM[r][0] && RECHT_NAAM[r][1] && RECHT_WAT[r][0] && RECHT_WAT[r][1] && (!RECHT_INFO[r].uitroepteken || (RECHT_RISICO[r][0] && RECHT_RISICO[r][1])))
  && MOTOR_BESCHIKBAARHEDEN.every((b) => BESCHIKBAARHEID_TEKST[b][0] && BESCHIKBAARHEID_TEKST[b][1]);

// ---------------------------------------------------------------------------------------------- PROACTIEF-003: teksten van de voorkant
// Overgenomen uit src/proactief/teksten-voorkant.ts (frontend, PR #232) zodat er één bron van teksten is.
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

/** Wat de server met «straalKm» doet: eerlijk gezegd, geen verborgen beperking. */
export const ADVERTENTIE_STRAAL_UITLEG: Tweetalig = [
  'Радіус передається як ваша умова: асистент показує оголошення, у листі яких є вибране місто чи індекс. Відстань від інших міст він не обчислює, тож задайте той самий радіус і в налаштуваннях сповіщень на самому сайті.',
  'De straal wordt als uw voorwaarde bewaard: de assistent toont advertenties waarvan de e-mail de gekozen plaats of postcode noemt. Afstanden tot andere plaatsen berekent hij niet; stel dezelfde straal ook in bij de meldingen op de site zelf.',
];
