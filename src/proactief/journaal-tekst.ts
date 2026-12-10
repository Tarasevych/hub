// Eerlijke teksten over wat verwijderen WEL en NIET doet. Het gedeelde journaal (app.audit) is append-only: geen knop van de
// assistent verwijdert er een regel uit; verwijderen raakt alleen de gegevens van de assistent zelf (regels, bevindingen, eigen
// afschriften). De teksten in shared/proactief/teksten.ts (wisUitleg, watGelezenTekst) beloven meer; die worden hier niet getoond.
// Чесні тексти про те, що видалення робить і чого не робить: записи спільного журналу лише додаються й не видаляються.
export type Tw = readonly [string, string];

export const JOURNAAL_EERLIJK: Tw = [
  'Записи спільного журналу лише додаються — їх не видаляє жодна кнопка на цій сторінці. «Відключити», «Скинути всі дозволи» і «Зупинити все» знімають дозволи, але не стирають журнал. Видалення даних асистента (правил, знахідок) теж не чіпає записів журналу: про сам цей крок з’являється новий запис.',
  'Regels in het gedeelde journaal worden alleen toegevoegd — geen enkele knop op deze pagina verwijdert er een. «Loskoppelen», «Alle toestemmingen intrekken» en «Alles stoppen» trekken toestemmingen in, maar wissen het journaal niet. Ook het verwijderen van gegevens van de assistent (regels, bevindingen) laat de journaalregels staan: over die stap komt juist een nieuwe regel.',
];

export const WAT_GELEZEN_EERLIJK: Tw = [
  'Асистент читає лише те, що ви дозволили вище; вміст листів не зберігається. Знахідки й власні записи асистента лежать на вашому сервері в особистому просторі. Спільний журнал — окреме місце, його записи не видаляються.',
  'De assistent leest alleen wat u hierboven toestond; de inhoud van mails wordt niet bewaard. Bevindingen en eigen records van de assistent staan op uw server in uw persoonlijke ruimte. Het gedeelde journaal is een aparte plek; de regels daarin worden niet verwijderd.',
];

export const TELEGRAM_UITLEG: Tw = [
  'Брифінг іде в Telegram лише в прив’язані чати з правом «Сповіщення» і не в тихі години — це наявний шлях сповіщень сайту, окремого дозволу для Telegram немає. Нижче — справжній стан із сервера.',
  'De briefing gaat alleen naar gekoppelde Telegram-chats met het recht «Meldingen» en niet in de stille uren — dat is het bestaande meldingenpad van de site, er is geen aparte toestemming voor Telegram. Hieronder staat de echte stand van de server.',
];

export const WIS_KEUZES: readonly { id: 'regels' | 'inzichten' | 'samenvattingen'; naam: Tw }[] = [
  { id: 'regels', naam: ['Правила асистента (разом зі станом перевірок)', 'Regels van de assistent (met de stand van de controles)'] },
  { id: 'inzichten', naam: ['Знахідки асистента в центрі сповіщень', 'Bevindingen van de assistent in het meldingencentrum'] },
  { id: 'samenvattingen', naam: ['Збережені брифінги', 'Bewaarde briefings'] },
];
export const WIS_KNOP: Tw = ['Видалити вибрані дані асистента', 'Gekozen gegevens van de assistent wissen'];
export const WIS_NIETS: Tw = ['Позначте, що саме видалити.', 'Vink aan wat gewist moet worden.'];
export const wisResultaat = (r: { regels: number; inzichten: number; samenvattingen: number }): Tw => [
  'Видалено: правил — ' + r.regels + ', знахідок — ' + r.inzichten + ', брифінгів — ' + r.samenvattingen + '. Записи журналу лишилися.',
  'Gewist: regels — ' + r.regels + ', bevindingen — ' + r.inzichten + ', briefings — ' + r.samenvattingen + '. De journaalrecords zijn gebleven.',
];
