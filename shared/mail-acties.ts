// Acties met een brief — één bron van waarheid (blok 1, 25.10.2026, punt 1.2). Puur (geen DOM, geen React), zoals shared/plaatsing.ts.
//
// Vroeger had elk oppervlak zijn eigen kopie: knoppen en ⋮ van de rij (MailRijSnelleActies), de instellingen van de snelle acties,
// de selectiebalk met zijn menu «›» op de telefoon, de acties van het leesvenster (MailWerkruimte), de onderbalk op de telefoon
// (MailLezerWerkbalk), de veegknoppen (MailBerichtRij) en het sneltoetsenoverzicht — met verschillende namen en vijf manieren om
// te kleuren (o.a. CSS op de tekst van aria-label). Nu geeft dit register per actie: groep, toon, teksten (uk + nl, lang en kort,
// voor meerdere brieven, voor de instellingen en het overzicht), sneltoets en toestanden (gelezen/ongelezen, ster aan/uit …).
//
// De toon is betekenis, geen kleur: src/mail/mail-acties.css is de ENIGE plek die een toon in kleur vertaalt
// ([data-toon=gevaar] → --fout, [data-toon=info] → --info …); elk oppervlak leest color:var(--actie-kleur,var(--muted)).
// De ids zijn dezelfde als in de opgeslagen voorkeuren (mailRowQuickActionIds, mailReaderToolbarActionIds): niet hernoemen.

export type MailTaal = 'uk' | 'nl';
export type MailTekst = { uk: string; nl: string };
/** Betekenis van een actie voor de kleur: gevaar = verwijderen/melden (rood), info = opbergen/verplaatsen (blauw), let-op = belang
 *  en blokkeren (amber), etiket = labels (paars), neutraal = de rest (--muted). */
export type MailActieToon = 'neutraal' | 'gevaar' | 'info' | 'let-op' | 'etiket';
export const MAIL_ACTIE_TONEN: readonly MailActieToon[] = ['neutraal', 'gevaar', 'info', 'let-op', 'etiket'];
/** Groep in «Додаткові дії» (⋮ van het leesvenster); dezelfde volgorde als het menu. */
export type MailActieGroep = 'antwoord' | 'ordenen' | 'bekijken' | 'veilig' | 'wissen';
/** Vorm van een tekst: lang = naam van de knop (aria-label, tooltip, menu); kort = onderbalk en veegknop; bulk = voor de gekozen
 *  brieven (selectiebalk); bulkKort = menu «›» van de selectie op de telefoon; instelling = lijst «Швидкі дії у рядку»; hulp = overzicht «?». */
export type MailTekstVorm = 'lang' | 'kort' | 'bulk' | 'bulkKort' | 'instelling' | 'hulp';

type Teksten = { lang: MailTekst } & Partial<Record<Exclude<MailTekstVorm, 'lang'>, MailTekst>>;
type Toestand = Partial<Teksten> & { toon?: MailActieToon };
export type MailActieDef = Teksten & { groep: MailActieGroep; toon: MailActieToon; sneltoets?: string; toestanden?: Record<string, Toestand> };

const t = (uk: string, nl: string): MailTekst => ({ uk, nl });

export const MAIL_ACTIES = {
  // ---------------------------------------------------------------- beantwoorden en doorsturen
  reply: { groep: 'antwoord', toon: 'neutraal', lang: t('Відповісти', 'Beantwoorden'), hulp: t('Відповісти відправнику', 'De afzender beantwoorden'), sneltoets: 'R' },
  'reply-all': { groep: 'antwoord', toon: 'neutraal', lang: t('Відповісти всім', 'Allen beantwoorden'), sneltoets: 'A' },
  'emoji-reply': { groep: 'antwoord', toon: 'neutraal', lang: t('Відповісти emoji', 'Met emoji reageren') },
  'forward-attachment': { groep: 'antwoord', toon: 'neutraal', lang: t('Переслати як вкладення', 'Doorsturen als bijlage'), sneltoets: 'F' },
  translate: { groep: 'antwoord', toon: 'neutraal', lang: t('Перекласти', 'Vertalen'), toestanden: { aan: {}, uit: { lang: t('Показати оригінал', 'Origineel tonen') } } },
  // ---------------------------------------------------------------- ordenen
  archive: { groep: 'ordenen', toon: 'info', lang: t('Архівувати', 'Archiveren'), kort: t('Архів', 'Archief'), sneltoets: 'E' },
  read: {
    groep: 'ordenen', toon: 'neutraal', lang: t('Позначити прочитаним', 'Markeren als gelezen'), kort: t('Прочитано', 'Gelezen'), instelling: t('Стан прочитаності', 'Leesstatus'),
    toestanden: { gelezen: {}, ongelezen: { lang: t('Позначити непрочитаним', 'Markeren als ongelezen'), kort: t('Непрочитано', 'Ongelezen') } },
  },
  star: { groep: 'ordenen', toon: 'neutraal', lang: t('Додати зірочку', 'Ster toevoegen'), toestanden: { aan: {}, uit: { lang: t('Прибрати зірочку', 'Ster verwijderen') } } },
  snooze: { groep: 'ordenen', toon: 'neutraal', lang: t('Відкласти', 'Uitstellen'), kort: t('Відкласти', 'Uitstellen'), toestanden: { nieuw: {}, wijzig: { lang: t('Змінити відкладання', 'Uitstel wijzigen') }, lokaal: { lang: t('Задати локальний час', 'Lokale tijd instellen') } } },
  move: { groep: 'ordenen', toon: 'info', lang: t('Перемістити', 'Verplaatsen') },
  'group-assign': { groep: 'ordenen', toon: 'etiket', lang: t('Додати в гнучку групу', 'Aan flexibele groep toevoegen'), kort: t('У групу', 'In groep'), instelling: t('Додати в групу', 'Aan groep toevoegen') },
  inbox: { groep: 'ordenen', toon: 'info', lang: t('Перемістити у Вхідні', 'Naar Postvak IN verplaatsen'), kort: t('Вхідні', 'Postvak IN'), toestanden: { verplaats: {}, herstel: { lang: t('Відновити у Вхідні', 'Herstellen in Postvak IN') } } },
  labels: { groep: 'ordenen', toon: 'etiket', lang: t('Мітки', 'Labels') },
  tasks: { groep: 'ordenen', toon: 'neutraal', lang: t('Додати до завдань', 'Aan taken toevoegen') },
  event: { groep: 'ordenen', toon: 'neutraal', lang: t('Створити подію', 'Afspraak maken') },
  'filter-similar': { groep: 'ordenen', toon: 'neutraal', lang: t('Фільтрувати подібні', 'Vergelijkbare berichten filteren') },
  'ignore-thread': { groep: 'ordenen', toon: 'neutraal', lang: t('Ігнорувати ланцюжок', 'Gesprek negeren') },
  unsubscribe: { groep: 'ordenen', toon: 'neutraal', lang: t('Скасувати підписку', 'Afmelden') },
  classifyPeople: {
    groep: 'ordenen', toon: 'neutraal', lang: t('Запам’ятати відправника: Від людей', 'Afzender onthouden: van mensen'),
    bulk: t('Позначити вибрані як «Від людей»', 'Geselecteerde markeren als ‘van mensen’'), bulkKort: t('Від людей', 'Van mensen'),
  },
  classifySystem: {
    groep: 'ordenen', toon: 'neutraal', lang: t('Запам’ятати відправника: Системні / розсилки / сповіщення', 'Afzender onthouden: systeem / nieuwsbrieven / meldingen'),
    bulk: t('Позначити вибрані як «Системні / розсилки / сповіщення»', 'Geselecteerde markeren als ‘systeem / nieuwsbrieven / meldingen’'), bulkKort: t('Системні / розсилки', 'Systeem / nieuwsbrieven'),
  },
  attention: {
    groep: 'ordenen', toon: 'let-op', lang: t('Важливий / звичайний відправник', 'Belangrijke / gewone afzender'),
    toestanden: {
      belangrijk: { lang: t('Позначити відправника важливим', 'Afzender als belangrijk markeren'), bulk: t('Позначити відправників важливими', 'Afzenders als belangrijk markeren'), bulkKort: t('Позначити важливими', 'Als belangrijk markeren') },
      gewoon: { lang: t('Позначити відправника звичайним', 'Afzender als gewoon markeren'), bulk: t('Позначити відправників звичайними', 'Afzenders als gewoon markeren'), bulkKort: t('Позначити звичайними', 'Als gewoon markeren') },
    },
  },
  select: { groep: 'ordenen', toon: 'neutraal', lang: t('Обрати лист', 'Bericht selecteren') },
  senderColor: { groep: 'ordenen', toon: 'neutraal', lang: t('Колір відправника', 'Kleur van afzender') },
  promoteMessage: { groep: 'ordenen', toon: 'neutraal', lang: t('Цей лист: Важливий / Від людей', 'Dit bericht: belangrijk / van mensen') },
  promoteSender: { groep: 'ordenen', toon: 'neutraal', lang: t('Відправник: Важливий / Від людей', 'Afzender: belangrijk / van mensen') },
  // ---------------------------------------------------------------- bekijken
  preview: { groep: 'bekijken', toon: 'neutraal', lang: t('Попередній перегляд: текст, зображення, вкладення', 'Voorbeeld: tekst, afbeeldingen, bijlagen'), kort: t('Перегляд', 'Voorbeeld') },
  previous: { groep: 'bekijken', toon: 'neutraal', lang: t('Попередній лист', 'Vorig bericht'), kort: t('Попередній', 'Vorig'), sneltoets: 'K' },
  next: { groep: 'bekijken', toon: 'neutraal', lang: t('Наступний лист', 'Volgend bericht'), kort: t('Наступний', 'Volgend'), sneltoets: 'J' },
  details: { groep: 'bekijken', toon: 'neutraal', lang: t('Деталі листа', 'Berichtdetails') },
  'copy-from': { groep: 'bekijken', toon: 'neutraal', lang: t('Копіювати відправника', 'Afzender kopiëren') },
  print: { groep: 'bekijken', toon: 'neutraal', lang: t('Друк листа', 'Bericht afdrukken') },
  popout: { groep: 'bekijken', toon: 'neutraal', lang: t('Відкрити лист у новому вікні', 'Bericht in nieuw venster openen') },
  // ---------------------------------------------------------------- veiligheid
  spam: { groep: 'veilig', toon: 'gevaar', lang: t('Позначити як спам', 'Als spam markeren'), toestanden: { spam: {}, 'geen-spam': { toon: 'neutraal', lang: t('Це не спам', 'Geen spam') } } },
  block: { groep: 'veilig', toon: 'let-op', lang: t('Заблокувати відправника', 'Afzender blokkeren') },
  phishing: { groep: 'veilig', toon: 'gevaar', lang: t('Повідомити про фішинг', 'Phishing melden') },
  illegal: { groep: 'veilig', toon: 'gevaar', lang: t('Повідомити про незаконний вміст', 'Illegale inhoud melden') },
  // ---------------------------------------------------------------- verwijderen
  trash: { groep: 'wissen', toon: 'gevaar', lang: t('До кошика', 'Naar prullenbak'), kort: t('Кошик', 'Prullenbak'), bulk: t('Перемістити до кошика', 'Naar prullenbak verplaatsen') },
} as const satisfies Record<string, MailActieDef>;

export type MailActieId = keyof typeof MAIL_ACTIES;
export const MAIL_ACTIE_IDS = Object.keys(MAIL_ACTIES) as MailActieId[];
export const isMailActie = (id: string): id is MailActieId => Object.prototype.hasOwnProperty.call(MAIL_ACTIES, id);
const def = (id: MailActieId): MailActieDef => MAIL_ACTIES[id];
const toestandVan = (id: MailActieId, toestand?: string): Toestand => (toestand && def(id).toestanden?.[toestand]) || {};

/** Groepen van «Додаткові дії» in menuvolgorde, met naam (was GROEPEN/GROEP_NAAM in MailLezerWerkbalk.tsx). */
export const MAIL_ACTIE_GROEPEN: ReadonlyArray<{ id: MailActieGroep; naam: MailTekst }> = [
  { id: 'antwoord', naam: t('Відповісти й переслати', 'Beantwoorden en doorsturen') },
  { id: 'ordenen', naam: t('Упорядкувати', 'Ordenen') },
  { id: 'bekijken', naam: t('Перегляд', 'Bekijken') },
  { id: 'veilig', naam: t('Безпека', 'Veiligheid') },
  { id: 'wissen', naam: t('Видалення', 'Verwijderen') },
];

export const mailActieGroep = (id: MailActieId): MailActieGroep => def(id).groep;
/** Toon in deze toestand (bv. «Це не спам» is neutraal, «Позначити як спам» gevaar). */
export const mailActieToon = (id: MailActieId, toestand?: string): MailActieToon => toestandVan(id, toestand).toon || def(id).toon;
export const mailActieSneltoets = (id: MailActieId): string => def(id).sneltoets || '';

/** Volgorde waarin een vorm terugvalt: eerst de toestand, dan de actie zelf (kort → lang, bulkKort → bulk → lang …). */
const TERUGVAL: Record<MailTekstVorm, MailTekstVorm[]> = {
  lang: ['lang'], kort: ['kort', 'lang'], bulk: ['bulk', 'lang'], bulkKort: ['bulkKort', 'bulk', 'lang'], instelling: ['instelling', 'lang'], hulp: ['hulp', 'lang'],
};
/** Tekst van een actie in een taal, vorm en toestand. */
export function mailActieTekst(id: MailActieId, taal: MailTaal, opties: { vorm?: MailTekstVorm; toestand?: string } = {}): string {
  const d = def(id), s = toestandVan(id, opties.toestand), vorm = opties.vorm || 'lang';
  // De instellingen noemen de actie zelf, niet de toestand van één brief («Стан прочитаності», niet «Позначити прочитаним»).
  const bronnen: Array<Partial<Teksten>> = vorm === 'instelling' ? [d] : [s, d];
  for (const v of TERUGVAL[vorm]) for (const b of bronnen) { const x = b[v]; if (x) return x[taal]; }
  return d.lang[taal];
}

/** Alle teksten van het register (elke vorm, elke toestand) — voor de test en de zoekcatalogus. */
export function mailActieTeksten(id: MailActieId): MailTekst[] {
  const d = def(id), uit: MailTekst[] = [];
  const voeg = (x?: MailTekst) => { if (x && !uit.some((y) => y.uk === x.uk && y.nl === x.nl)) uit.push(x); };
  const vormen: MailTekstVorm[] = ['lang', 'kort', 'bulk', 'bulkKort', 'instelling', 'hulp'];
  for (const v of vormen) voeg(d[v]);
  for (const s of Object.values(d.toestanden || {})) for (const v of vormen) voeg(s[v]);
  return uit;
}

/**
 * Чистий контракт поштових дій, правил фільтрації, обмежень стану відкладення (BOT_SNOOZE_*)
 * та Telegram `callback_data` швидких дій (`eml`, `archive`, `trash`, `spam`, `unsubscribe`).
 *
 * Перенесено з `Tarasevych/gmail-telegram-controls` (`apps-script/Code.gs`, `MailClient.gs`)
 * у межах HYGIENE-001 (Хвиля 0) для використання у Хвилі 3A (`VERRIJK-001`).
 * Без Node-залежностей — безпечно для клієнта й сервера.
 */

// ───────────────────────── 1. Межі відкладення й ремонту (BOT_SNOOZE_*) ─────────────────────────

export const BOT_SNOOZE_GRENZEN = Object.freeze({
  STATE_VERSION: 1,
  ACTIVE_HARD_LIMIT: 60,
  TRACKED_HARD_LIMIT: 48,
  REPAIR_HARD_LIMIT: 48,
  MIN_DELAY_MS: 60 * 1000,
  MAX_DELAY_MS: 365 * 24 * 60 * 60 * 1000,
  LEASE_MS: 2 * 60 * 1000,
  MAX_ATTEMPTS: 8,
  REPAIR_RESERVE_CHARS: 3000,
  LABEL_NAME: 'Telegram/Відкладені',
} as const);

export const MAIL_TRANSPORT_GRENZEN = Object.freeze({
  MAX_SOURCE_REDIRECTS: 3,
  MAX_SOURCE_URL_CHARS: 2048,
  MAX_INCOMING_ATTACHMENT_BYTES: 15 * 1024 * 1024,
  MAX_OUTGOING_ATTACHMENT_BYTES: 10 * 1024 * 1024,
  MAX_OUTGOING_ATTACHMENTS: 20,
  MAX_OUTGOING_ATTACHMENTS_TOTAL_BYTES: 15 * 1024 * 1024,
  MAX_QUERY_CHARS: 500,
  MAX_SUBJECT_CHARS: 500,
  QUIET_HOURS_START: 22,
  QUIET_HOURS_END: 8,
} as const);

const MAIL_ID_RE = /^[a-zA-Z0-9_-]{5,128}$/;
const CALLBACK_ID_RE = /^[a-zA-Z0-9_-]{5,50}$/;
const CONNECTION_ID_RE = /^gmail-[A-Za-z0-9_-]{1,32}$/;

export function isGeldigMailId(value: string): boolean {
  return MAIL_ID_RE.test(String(value || ''));
}

export function valideerSnoozeTot(
  untilMs: number,
  nowMs: number = Date.now(),
): { ok: true; until: number } | { ok: false; code: 'INVALID_SNOOZE_TIME'; fout: string } {
  if (!Number.isSafeInteger(untilMs)) {
    return {
      ok: false,
      code: 'INVALID_SNOOZE_TIME',
      fout: 'snoozeUntil має бути цілим Unix-часом у мілісекундах. / snoozeUntil moet een geheel Unix-tijdstip in milliseconden zijn.',
    };
  }
  if (
    untilMs < nowMs + BOT_SNOOZE_GRENZEN.MIN_DELAY_MS ||
    untilMs > nowMs + BOT_SNOOZE_GRENZEN.MAX_DELAY_MS
  ) {
    return {
      ok: false,
      code: 'INVALID_SNOOZE_TIME',
      fout: 'Час відкладення має бути в межах від 1 хвилини до 365 днів. / Uitsteltijd moet tussen 1 minuut en 365 dagen liggen.',
    };
  }
  return { ok: true, until: untilMs };
}

// ───────────────────────── 2. Контракт Telegram `callback_data` (≤ 64 байти) ─────────────────────────

export const TELEGRAM_SNELLE_ACTIES = ['eml', 'archive', 'trash', 'spam', 'unsubscribe'] as const;
export type TelegramSnelleMailActie = (typeof TELEGRAM_SNELLE_ACTIES)[number];

export const MAILBOX_CALLBACK_CODES = Object.freeze({
  archive: 'a',
  trash: 't',
  spam: 's',
  unsubscribe: 'u',
  inbox: 'i',
  untrash: 'r',
  notSpam: 'n',
  read: 'd',
  unread: 'e',
  star: 'f',
  unstar: 'x',
  important: 'p',
  notImportant: 'o',
} as const);

export type MailboxActieNaam = keyof typeof MAILBOX_CALLBACK_CODES;
export type MailboxCallbackCode = (typeof MAILBOX_CALLBACK_CODES)[MailboxActieNaam];

export const MAIL_CALLBACK_PREFIXEN = Object.freeze({
  MAILBOX: 'm.',
  MAILBOX_MULTI: 'm2.',
  EML: 'mail.eml:',
  EML_MULTI: 'e2.',
  ATTACHMENT: 'mail.att:',
  ATTACHMENT_EXACT: 'ax.',
  ATTACHMENT_MULTI: 'a2.',
  ATTACHMENT_EXACT_MULTI: 'a3.',
  FOCUS_MULTI: 'pf2.',
  FOCUS_RULE_MULTI: 'r2.',
  REMINDER: 'rm2.',
  UNSUBSCRIBE_UNAVAILABLE: 'mail.unsub_na',
} as const);

const CODE_TO_ACTIE = new Map<string, MailboxActieNaam>(
  (Object.entries(MAILBOX_CALLBACK_CODES) as Array<[MailboxActieNaam, string]>).map(([k, v]) => [v, k]),
);

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export interface ParsedMailCallback {
  actie: TelegramSnelleMailActie | MailboxActieNaam;
  messageId: string;
  connectionId?: string;
}

/**
 * Формує `callback_data` (≤ 64 байти UTF-8) для швидкої дії Telegram (`eml`, `archive`, `trash`, `spam`, `unsubscribe`)
 * або повної операції скриньки.
 */
export function bouwMailCallbackData(
  actie: TelegramSnelleMailActie | MailboxActieNaam,
  messageId: string,
  connectionId?: string,
): string {
  const id = String(messageId || '');
  if (!CALLBACK_ID_RE.test(id)) {
    throw new Error('Некоректний ідентифікатор листа для Telegram callback_data.');
  }
  const conn = connectionId ? String(connectionId) : '';
  if (conn && !CONNECTION_ID_RE.test(conn)) {
    throw new Error('Некоректний ідентифікатор підключення для Telegram callback_data.');
  }

  let value: string;
  if (actie === 'eml') {
    value = conn
      ? `${MAIL_CALLBACK_PREFIXEN.EML_MULTI}${conn}:${id}`
      : `${MAIL_CALLBACK_PREFIXEN.EML}${id}`;
  } else {
    const code = MAILBOX_CALLBACK_CODES[actie];
    if (!code) throw new Error(`Невідома поштова дія «${String(actie)}».`);
    value = conn
      ? `${MAIL_CALLBACK_PREFIXEN.MAILBOX_MULTI}${code}:${conn}:${id}`
      : `${MAIL_CALLBACK_PREFIXEN.MAILBOX}${code}:${id}`;
  }
  if (utf8ByteLength(value) > 64) {
    throw new Error('Telegram callback_data перевищує 64 байти.');
  }
  return value;
}

/** Розбирає `callback_data` швидких дій (`eml`, `archive`, `trash`, `spam`, `unsubscribe`, `m.*`, `m2.*`). */
export function parseMailCallbackData(raw: string): ParsedMailCallback | null {
  const s = String(raw || '');
  if (!s || utf8ByteLength(s) > 64) return null;

  const emlMulti = /^e2\.(gmail-[A-Za-z0-9_-]{1,32}):([a-zA-Z0-9_-]{5,50})$/.exec(s);
  if (emlMulti) {
    return { actie: 'eml', connectionId: emlMulti[1], messageId: emlMulti[2] };
  }
  const emlSingle = /^mail\.eml:([a-zA-Z0-9_-]{5,50})$/.exec(s);
  if (emlSingle) {
    return { actie: 'eml', messageId: emlSingle[1] };
  }

  const mboxMulti = /^m2\.([atsuirndefxpo]):(gmail-[A-Za-z0-9_-]{1,32}):([a-zA-Z0-9_-]{5,50})$/.exec(s);
  if (mboxMulti) {
    const actie = CODE_TO_ACTIE.get(mboxMulti[1]!);
    if (!actie) return null;
    return { actie, connectionId: mboxMulti[2], messageId: mboxMulti[3] };
  }

  const mboxSingle = /^m\.([atsuirndefxpo]):([a-zA-Z0-9_-]{5,50})$/.exec(s);
  if (mboxSingle) {
    const actie = CODE_TO_ACTIE.get(mboxSingle[1]!);
    if (!actie) return null;
    return { actie, messageId: mboxSingle[2] };
  }
  return null;
}

export const SNELLE_MAIL_ACTIE_LABELS: Readonly<Record<TelegramSnelleMailActie, { uk: string; nl: string }>> = Object.freeze({
  eml: { uk: 'Оригінал .eml', nl: 'Origineel .eml' },
  archive: { uk: 'Архівувати', nl: 'Archiveren' },
  trash: { uk: 'До кошика', nl: 'Naar prullenbak' },
  spam: { uk: 'Спам', nl: 'Spam' },
  unsubscribe: { uk: 'Відписатися', nl: 'Uitschrijven' },
});

// ───────────────────────── 3. Правила фільтрації та пріоритетів листів ─────────────────────────

export type MailFocusLevel = 'critical' | 'high' | 'medium' | 'low';

export const MAIL_FOCUS_LEVELS: Readonly<Record<MailFocusLevel, { uk: string; nl: string; rank: number }>> = Object.freeze({
  critical: { uk: 'Не пропустити', nl: 'Kritiek', rank: 4 },
  high: { uk: 'Високий', nl: 'Hoog', rank: 3 },
  medium: { uk: 'Важливо', nl: 'Belangrijk', rank: 2 },
  low: { uk: 'До уваги', nl: 'Ter info', rank: 1 },
});

export const MAIL_FILTER_GRENZEN = Object.freeze({
  MAX_RULES: 50,
  MAX_MANUAL_THREADS: 120,
  MAX_NAME_CHARS: 80,
  MAX_MATCH_CHARS: 240,
} as const);

export interface MailFilterVoorwaarden {
  fromEmail?: string;
  fromDomain?: string;
  subjectContains?: string;
  labelId?: string;
}

export interface MailFilterRegel {
  id: string;
  name: string;
  enabled: boolean;
  priority: MailFocusLevel;
  match: 'all' | 'any';
  conditions: MailFilterVoorwaarden;
  updatedAt?: number;
}

export interface MailFilterKandidaat {
  senderEmail?: string;
  subject?: string;
  labelIds?: readonly string[];
}

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function valideerMailFilterVoorwaarden(
  raw: MailFilterVoorwaarden,
): { ok: true; conditions: MailFilterVoorwaarden } | { ok: false; fout: string } {
  const fromEmail = String(raw.fromEmail || '').trim().toLowerCase();
  const fromDomain = String(raw.fromDomain || '').trim().toLowerCase();
  const subjectContains = String(raw.subjectContains || '').trim().toLowerCase().slice(0, MAIL_FILTER_GRENZEN.MAX_MATCH_CHARS);
  const labelId = String(raw.labelId || '').trim();

  if (fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
    return { ok: false, fout: 'Некоректна адреса відправника. / Ongeldig afzenderadres.' };
  }
  if (fromDomain && !DOMAIN_RE.test(fromDomain)) {
    return { ok: false, fout: 'Некоректний домен відправника. / Ongeldig afzenderdomein.' };
  }
  if (!fromEmail && !fromDomain && !subjectContains && !labelId) {
    return { ok: false, fout: 'Додайте хоча б одну умову правила. / Voeg minstens één regelvoorwaarde toe.' };
  }
  return {
    ok: true,
    conditions: {
      ...(fromEmail ? { fromEmail } : {}),
      ...(fromDomain ? { fromDomain } : {}),
      ...(subjectContains ? { subjectContains } : {}),
      ...(labelId ? { labelId } : {}),
    },
  };
}

export function mailRegelPastOpBericht(regel: MailFilterRegel, bericht: MailFilterKandidaat): boolean {
  if (!regel.enabled) return false;
  const senderEmail = String(bericht.senderEmail || '').trim().toLowerCase();
  const atIdx = senderEmail.indexOf('@');
  const senderDomain = atIdx === -1 ? '' : senderEmail.slice(atIdx + 1);
  const subject = String(bericht.subject || '').toLowerCase();
  const labels = new Set((bericht.labelIds || []).map(String));

  const c = regel.conditions || {};
  const checks: boolean[] = [];
  if (c.fromEmail) checks.push(senderEmail === c.fromEmail.toLowerCase());
  if (c.fromDomain) checks.push(senderDomain === c.fromDomain.toLowerCase());
  if (c.subjectContains) checks.push(subject.includes(c.subjectContains.toLowerCase()));
  if (c.labelId) checks.push(labels.has(c.labelId));

  return checks.length > 0 && (regel.match === 'any' ? checks.some(Boolean) : checks.every(Boolean));
}

export function evalueerMailRegels(
  regels: readonly MailFilterRegel[],
  bericht: MailFilterKandidaat,
): { priority: MailFocusLevel | 'none'; rank: number; ruleId: string; reason: string } {
  const matches = regels
    .filter((r) => mailRegelPastOpBericht(r, bericht))
    .sort(
      (a, b) =>
        MAIL_FOCUS_LEVELS[b.priority].rank - MAIL_FOCUS_LEVELS[a.priority].rank ||
        Number(b.updatedAt || 0) - Number(a.updatedAt || 0),
    );
  const top = matches[0];
  if (!top) return { priority: 'none', rank: 0, ruleId: '', reason: '' };
  return {
    priority: top.priority,
    rank: MAIL_FOCUS_LEVELS[top.priority].rank,
    ruleId: top.id,
    reason: `Правило: ${top.name}`,
  };
}
