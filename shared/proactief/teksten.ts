// PROACTIEF-001 — alle teksten van de Proactieve AI-assistent (ПАІ), uk + nl als paar [uk, nl], zoals shared/agenda-model.ts.
// Taalwet: alleen echt Oekraïens en Nederlands; geen Russisch, geen Engels (behalve onvertaalbare technische namen).
// Elke tekst legt uit wat er gebeurt, in gewone woorden; niets is een kale herhaling van de knopnaam.
import {
  MOTOR_BESCHIKBAARHEDEN, MOTOREN, RECHT_INFO, RECHTEN, WIZARD_STAPPEN,
  type JournaalSoort, type MotorBeschikbaarheid, type MotorId, type MotorInfo, type ProactiefFoutCode, type Recht, type RegelSoort, type Risico,
  type Taal, type TermijnKeuze, type ToestemmingStand, type Tweetalig, type VoorstelStatus, type WizardStap,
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

