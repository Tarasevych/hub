// Повний stateful in-memory бекенд для реальної інтерактивної React-передпереглядки mail.tarasevych.com (MAILGROEP-002).
// Використовує СПРАВЖНІ модулі shared/mail-groepering.ts та shared/mail-aanbieder-grenzen.ts без спрощень.
import {
  berekenGroepLidmaatschap,
  maakLegeWerkruimteServerStaat,
  normaliseerWerkruimteServerStaat,
  voegWerkruimteServerStaatSamen,
  type MailGroepDefinitie,
  type MailGroepenWerkruimteServerStaat,
  type MailGroepFilterKnoop,
  type MailGroepUitsluitingen,
  type MailLijstEenheid,
  type MailOndubbeldBericht,
  type MailVastgezetBerichtMeta,
} from '../../shared/mail-groepering';
import { isGearchiveerd } from '../../shared/mail-archief';
import {
  berekenGroepsverzendingVluchtplan,
  type GroepOntvangerDoel,
  type MailKanaalPaspoort,
  type MailVerzendingModus,
} from '../../shared/mail-aanbieder-grenzen';
import { defaultMailViewPreferences, type MailViewPreferences } from '../../src/MailSnelleInstellingen';
import { hydrateVlaggen } from '../../src/functievlag-lezen';

const NU = Date.now();
const H = 3600_000;
const D = 24 * H;

type MockBericht = MailOndubbeldBericht & {
  plainText: string;
  labelIds: string[];
  to: string;
  cc: string;
  bcc: string;
  snippet: string;
  receivedAt: number;
  unread: boolean;
  starred: boolean;
  from: string;
  subject: string;
  threadId: string;
  sourceAccountId: string;
  hasAttachments: boolean;
};

const jsonResp = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function initKanalen(): MailKanaalPaspoort[] {
  return [
    {
      sleutel: 'google:g-main',
      accountId: 'g-main',
      soort: 'google',
      aanbieder: 'gmail',
      aanbiederSoort: 'gmail_gratis',
      merk: 'gmail',
      dienstNaam: 'Gmail',
      naam: 'Тарасевич Павло',
      email: 'tarasevych.pavlo@gmail.com',
      status: 'verbonden',
      verzondenVandaagOntvangers: 12,
      verzondenVandaagBerichten: 4,
    },
    {
      sleutel: 'google:g-work',
      accountId: 'g-work',
      soort: 'google',
      aanbieder: 'gmail',
      aanbiederSoort: 'gmail_gratis',
      merk: 'gmail',
      dienstNaam: 'Gmail · Робота',
      naam: 'Павло · Робота',
      email: 'tarasevych.work@gmail.com',
      status: 'verbonden',
      verzondenVandaagOntvangers: 4,
      verzondenVandaagBerichten: 2,
    },
    {
      sleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      soort: 'microsoft',
      aanbieder: 'outlook',
      aanbiederSoort: 'outlook_persoonlijk',
      merk: 'microsoft',
      dienstNaam: 'Outlook',
      naam: 'Тарасевич Павло · Outlook',
      email: 'pavlo@tarasevych.com',
      status: 'verbonden',
      verzondenVandaagOntvangers: 3,
      verzondenVandaagBerichten: 1,
    },
    {
      sleutel: 'imap:im-ukrnet',
      accountId: 'im-ukrnet',
      soort: 'imap',
      aanbieder: 'ukrnet',
      aanbiederSoort: 'ukrnet',
      merk: 'ukrnet',
      dienstNaam: 'Ukr.net IMAP',
      naam: 'Тарасевич Павло · Ukr.net',
      email: 'tpy@ukr.net',
      status: 'herverbinden_nodig',
      foutCode: 'OAUTH_TOKEN_EXPIRED',
      verzondenVandaagOntvangers: 0,
      verzondenVandaagBerichten: 0,
    },
  ];
}

function maakBericht(raw: {
  id: string;
  threadId?: string;
  accountSleutel: string;
  accountId: string;
  accountAdres: string;
  merk: string;
  aanbieder: string;
  from: string;
  to?: string;
  cc?: string;
  subject: string;
  snippet: string;
  plainText?: string;
  receivedAt: number;
  unread?: boolean;
  starred?: boolean;
  hasAttachments?: boolean;
  uitgaand?: boolean;
  labelIds?: string[];
  categorie?: string;
}): MockBericht {
  const threadId = raw.threadId || `th-${raw.id}`;
  return {
    id: raw.id,
    draadId: threadId,
    threadId,
    accountSleutel: raw.accountSleutel,
    sourceAccountId: raw.accountId,
    accountAdres: raw.accountAdres,
    merk: raw.merk,
    aanbieder: raw.aanbieder,
    kanaalStatus: raw.accountSleutel === 'imap:im-ukrnet' ? 'herverbinden_nodig' : 'verbonden',
    van: raw.from,
    from: raw.from,
    aan: raw.to || raw.accountAdres,
    to: raw.to || raw.accountAdres,
    cc: raw.cc || '',
    bcc: '',
    onderwerp: raw.subject,
    subject: raw.subject,
    uittreksel: raw.snippet,
    snippet: raw.snippet,
    plainText: raw.plainText || `${raw.snippet}\n\nЗ повагою,\n${raw.from}`,
    ontvangenOp: raw.receivedAt,
    receivedAt: raw.receivedAt,
    ongelezen: Boolean(raw.unread),
    unread: Boolean(raw.unread),
    ster: Boolean(raw.starred),
    starred: Boolean(raw.starred),
    heeftBijlage: Boolean(raw.hasAttachments),
    hasAttachments: Boolean(raw.hasAttachments),
    labelIds: raw.labelIds || ['INBOX'],
    categorie: raw.categorie || 'primair',
    uitgaand: Boolean(raw.uitgaand),
    ontvangenOpKanalen: [
      {
        kanaalSleutel: raw.accountSleutel,
        accountId: raw.accountId,
        berichtId: raw.id,
        email: raw.accountAdres,
        merk: raw.merk,
        aanbieder: raw.aanbieder,
        status: raw.accountSleutel === 'imap:im-ukrnet' ? 'herverbinden_nodig' : 'verbonden',
      },
    ],
    dubbelAantal: 1,
  };
}

function initBerichten(): MockBericht[] {
  return [
    maakBericht({
      id: 'm-foyer-1',
      threadId: 'th-foyer-offerte',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Luc Vandille <luc.vandille@foyer.lu>',
      subject: 'RE: Offerte Foyer BA Auto – Peugeot 2008',
      snippet: 'Надсилаємо оновлену пропозицію BA Auto + Omnium на Peugeot 2008 із фіксованою франшизою 250 €.',
      plainText: 'Вітаємо, Павле!\n\nНадсилаємо оновлену пропозицію BA Auto + Omnium на Peugeot 2008 із фіксованою франшизою 250 € та включеною юридичною допомогою.\n\nДайте знати, якщо підходить запуск поліса з 1 січня 2027 року.',
      receivedAt: NU - 25 * 60_000,
      unread: true,
      starred: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'IMPORTANT', 'STARRED', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-foyer-sent',
      threadId: 'th-foyer-offerte',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Тарасевич Павло <tarasevych.pavlo@gmail.com>',
      to: 'Luc Vandille <luc.vandille@foyer.lu>',
      subject: 'RE: Offerte Foyer BA Auto – Peugeot 2008',
      snippet: 'Дякую, Люку! Прошу знизити франшизу до 250 € та надіслати фінальний PDF для підпису.',
      plainText: 'Добрий день, Люку!\n\nДякую за початковий розрахунок. Прошу знизити франшизу до 250 € та додати розширену допомогу в дорозі для Європи.',
      receivedAt: NU - 2 * H,
      unread: false,
      uitgaand: true,
      labelIds: ['SENT', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-foyer-0',
      threadId: 'th-foyer-offerte',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Luc Vandille <luc.vandille@foyer.lu>',
      subject: 'Offerte Foyer BA Auto – Peugeot 2008',
      snippet: 'Первинний розрахунок BA Auto + Mini Omnium на 2027 рік.',
      plainText: 'Доброго дня!\n\nНадсилаємо перший варіант страхування BA Auto + Mini Omnium на ваш Peugeot 2008 (VIN VR3UDYHS2NJ...).',
      receivedAt: NU - 18 * H,
      unread: false,
      hasAttachments: true,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-foyer-2',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Service Assurances Foyer <auto@foyer.lu>',
      subject: 'Підтвердження поліса № FY-2026-88412 · Зелена картка',
      snippet: 'Цифрову копію поліса та зелену картку додано у PDF до цього листа.',
      receivedAt: NU - 4 * H,
      unread: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-foyer-3',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'Sophie Lambert <s.lambert@courtier-be.com>',
      subject: 'Умови пролонгації Foyer Assistance Europe',
      snippet: 'Чи зберігаємо розширений пакет евакуації для поїздок до України та Польщі?',
      receivedAt: NU - 1 * D,
      unread: false,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-axa-1',
      threadId: 'th-vivium-2027',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'Laurent Henrard <l.henrard@vivium.be>',
      subject: 'Prijsopgave auto Vivium — vergelijking 2027',
      snippet: 'Річна премія 842 € з включеним захистом від граду та підмінним авто на 14 днів.',
      receivedAt: NU - 2 * H,
      unread: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'IMPORTANT', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-axa-0',
      threadId: 'th-vivium-2027',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'Тарасевич Павло <pavlo@tarasevych.com>',
      to: 'Laurent Henrard <l.henrard@vivium.be>',
      subject: 'Aanvraag prijsopgave auto Vivium 2027',
      snippet: 'Просимо надати порівняння пакетів BA + Volledige Omnium на 2027 рік.',
      receivedAt: NU - 20 * H,
      unread: false,
      uitgaand: true,
      labelIds: ['SENT', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-axa-2',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'AXA Belgium <info@axa.be>',
      subject: 'Оновлення тарифу AXA DriveXpert — документи',
      snippet: 'Перевірте таблицю бонус-малус та підтвердження безаварійного стажу.',
      receivedAt: NU - 2 * D,
      unread: false,
      hasAttachments: true,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-axa-3',
      accountSleutel: 'imap:im-ukrnet',
      accountId: 'im-ukrnet',
      accountAdres: 'tpy@ukr.net',
      merk: 'ukrnet',
      aanbieder: 'Ukr.net IMAP',
      from: 'Manon Vanspeybrouck <manon@assurances.be>',
      subject: 'RE: Offre auto — відповідь по старому запиту',
      snippet: 'Лист отримано через резервну скриньку Ukr.net. Для відповіді потрібно перепідключити канал.',
      receivedAt: NU - 3 * D,
      unread: true,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-peugeot-1',
      threadId: 'th-peugeot-service',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Peugeot Garage Leuven <atelier@peugeot-leuven.be>',
      subject: 'Сервісна книжка Peugeot 2008 · ТО 45 000 км',
      snippet: 'Скан рахунку-фактури та сертифікат проходження діагностики батареї у вкладенні.',
      receivedAt: NU - 6 * H,
      unread: false,
      starred: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'STARRED', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-peugeot-0',
      threadId: 'th-peugeot-service',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Тарасевич Павло <tarasevych.pavlo@gmail.com>',
      to: 'Peugeot Garage Leuven <atelier@peugeot-leuven.be>',
      subject: 'Запис на ТО 45 000 км Peugeot 2008',
      snippet: 'Підтверджую візит на 10:00 та прошу підготувати скан рахунку для страхової.',
      receivedAt: NU - 2.2 * D,
      unread: false,
      uitgaand: true,
      labelIds: ['SENT', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-peugeot-2',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'DIV Immatriculation <info@mobilit.fgov.be>',
      subject: 'Свідоцтво про реєстрацію — підтвердження адреси',
      snippet: 'Документи для оновлення техпаспорта прийнято в обробку.',
      receivedAt: NU - 4 * D,
      unread: false,
      hasAttachments: true,
      labelIds: ['INBOX', 'lbl-important'],
    }),
    maakBericht({
      id: 'm-root-auto-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Benoît Gerard <b.gerard@touring.be>',
      subject: 'Загальний огляд страхування авто 2027 (без підгрупи)',
      snippet: 'Коротке порівняння пакетів допомоги в дорозі для всієї родини.',
      receivedAt: NU - 5 * H,
      unread: true,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-root-auto-2',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'CarPass Belgium <noreply@car-pass.be>',
      subject: 'Новий запис пробігу у базі Car-Pass',
      snippet: 'Оновлено електронний сертифікат пробігу після планового огляду.',
      receivedAt: NU - 1.5 * D,
      unread: false,
      labelIds: ['INBOX', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-bank-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'KBC Bank <alerts@kbc.be>',
      subject: 'Виписка за грудень 2026 — бізнес-рахунок',
      snippet: 'Щомісячна виписка готова до перегляду у вашому захищеному профілі.',
      receivedAt: NU - 90 * 60_000,
      unread: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'lbl-finance'],
    }),
    maakBericht({
      id: 'm-bank-2',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'Revolut Business <no-reply@revolut.com>',
      subject: 'Оплачено рахунок #INV-2026-419',
      snippet: 'Переказ на суму 420,00 € успішно проведено.',
      receivedAt: NU - 2.4 * D,
      unread: false,
      labelIds: ['INBOX', 'lbl-finance'],
    }),
    maakBericht({
      id: 'm-ukr-2',
      accountSleutel: 'imap:im-ukrnet',
      accountId: 'im-ukrnet',
      accountAdres: 'tpy@ukr.net',
      merk: 'ukrnet',
      aanbieder: 'Ukr.net IMAP',
      from: 'Олександр Мельник <o.melnyk@dealer-ua.com>',
      subject: 'Запит на партію запчастин (Ukr.net)',
      snippet: 'Добрий день! Підкажіть актуальні строки постачання фільтрів і дисків на січень.',
      receivedAt: NU - 8 * H,
      unread: true,
      labelIds: ['INBOX', 'lbl-important'],
    }),
    maakBericht({
      id: 'm-gen-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Proximus <factuur@proximus.be>',
      subject: 'Рахунок за інтернет і зв’язок — грудень',
      snippet: 'Автоматичне списання заплановано на 5 січня 2027 року.',
      receivedAt: NU - 3.5 * D,
      unread: false,
      hasAttachments: true,
      labelIds: ['INBOX', 'lbl-finance'],
    }),
    maakBericht({
      id: 'm-gen-2',
      accountSleutel: 'microsoft:ms-work',
      accountId: 'ms-work',
      accountAdres: 'pavlo@tarasevych.com',
      merk: 'microsoft',
      aanbieder: 'Outlook',
      from: 'GitHub <notifications@github.com>',
      subject: '[Tarasevych/hub] Перевірка MAILGROEP-002 пройдена',
      snippet: 'Усі перевірки конфігурації виконано успішно без попереджень.',
      receivedAt: NU - 40 * 60_000,
      unread: false,
      labelIds: ['INBOX'],
    }),
    maakBericht({
      id: 'm-gen-3',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Олена Коваль <olena.koval@autoclub.be>',
      subject: 'Зустріч щодо корпоративного автопарку в понеділок',
      snippet: 'Підготувала оновлений список з 14 авто для обговорення страхування.',
      receivedAt: NU - 5 * D,
      unread: false,
      starred: true,
      labelIds: ['INBOX', 'STARRED', 'lbl-important'],
    }),
    maakBericht({
      id: 'm-sent-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Тарасевич Павло <tarasevych.pavlo@gmail.com>',
      to: 'KBC Bank <alerts@kbc.be>',
      subject: 'Підтвердження реквізитів IBAN BE71',
      snippet: 'Надсилаємо підписане підтвердження реквізитів для бухгалтерії.',
      receivedAt: NU - 30 * H,
      unread: false,
      uitgaand: true,
      labelIds: ['SENT', 'lbl-finance'],
    }),
    maakBericht({
      id: 'm-draft-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Тарасевич Павло <tarasevych.pavlo@gmail.com>',
      to: 'Олена Коваль <olena.koval@autoclub.be>',
      subject: 'Чернетка: Порядок денний зустрічі автопарку',
      snippet: '1. Питання страхування Peugeot 2008. 2. Порівняння Foyer vs Vivium 2027.',
      receivedAt: NU - 15 * 60_000,
      unread: false,
      uitgaand: true,
      labelIds: ['DRAFT', 'lbl-important'],
    }),
    maakBericht({
      id: 'm-draft-2',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Тарасевич Павло <tarasevych.pavlo@gmail.com>',
      to: 'Service Garage <info@garage-example.be>',
      subject: 'Чернетка: Запит на комплект зимової гуми',
      snippet: 'Просимо надіслати кошторис на комплект зимових шин 215/60 R17.',
      receivedAt: NU - 45 * 60_000,
      unread: false,
      uitgaand: true,
      labelIds: ['DRAFT'],
    }),
    maakBericht({
      id: 'm-arch-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Kantoordienst VAB <service@vab-archief.example>',
      subject: 'Архівний сертифікат технічної допомоги 2025',
      snippet: 'Попередній річний сертифікат збережено в архіві для звітності.',
      receivedAt: NU - 14 * D,
      unread: false,
      hasAttachments: true,
      labelIds: ['lbl-auto'],
    }),
    maakBericht({
      id: 'm-gwork-1',
      accountSleutel: 'google:g-work',
      accountId: 'g-work',
      accountAdres: 'tarasevych.work@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail · Робота',
      from: 'DPO Partner <contracts@partner-eu.com>',
      subject: 'Договір опрацювання даних (DPA) — робоча пошта',
      snippet: 'Фінальний текст DPA готовий до електронного підпису на робочій адресі.',
      receivedAt: NU - 75 * 60_000,
      unread: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'IMPORTANT', 'lbl-auto'],
    }),
    maakBericht({
      id: 'm-gwork-2',
      accountSleutel: 'google:g-work',
      accountId: 'g-work',
      accountAdres: 'tarasevych.work@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail · Робота',
      from: 'Hetzner Cloud <billing@hetzner.com>',
      subject: 'Рахунок #HZ-2026-12 — робочі сервери',
      snippet: 'Щомісячний рахунок за інфраструктуру збережено в робочому кабінеті.',
      receivedAt: NU - 3 * D,
      unread: false,
      starred: true,
      hasAttachments: true,
      labelIds: ['INBOX', 'STARRED', 'lbl-finance'],
    }),
    maakBericht({
      id: 'm-arch-2',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Boekhouding VZW <facturatie@vzw-archief.example>',
      subject: 'Річний звіт та квитанції за 2025 рік (архів)',
      snippet: 'Повний пакет підтверджених фінансових документів перенесено до архіву.',
      receivedAt: NU - 21 * D,
      unread: false,
      hasAttachments: true,
      labelIds: ['lbl-finance'],
    }),
    maakBericht({
      id: 'm-spam-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Promo Deals <promo@spam-example.test>',
      subject: 'Спеціальна акція лише сьогодні — вигідна пропозиція',
      snippet: 'Рекламне повідомлення, автоматично переміщене до папки Спам.',
      receivedAt: NU - 4 * D,
      unread: true,
      labelIds: ['SPAM'],
    }),
    maakBericht({
      id: 'm-trash-1',
      accountSleutel: 'google:g-main',
      accountId: 'g-main',
      accountAdres: 'tarasevych.pavlo@gmail.com',
      merk: 'gmail',
      aanbieder: 'Gmail',
      from: 'Old Updates <noreply@trash-example.test>',
      subject: 'Застаріле системне повідомлення (Кошик)',
      snippet: 'Повідомлення видалено в кошик після перевірки.',
      receivedAt: NU - 9 * D,
      unread: false,
      labelIds: ['TRASH'],
    }),
  ];
}

function initSnoozes() {
  const mAxa = NU + 2 * D;
  const mGen = NU + 3 * D;
  return [
    { id: 'snz-axa-2', accountId: 'g-main', messageId: 'm-axa-2', until: mAxa, createdAt: NU - 2 * H, updatedAt: NU - 2 * H },
    { id: 'snz-gen-3', accountId: 'g-main', messageId: 'm-gen-3', until: mGen, createdAt: NU - 5 * H, updatedAt: NU - 5 * H },
  ];
}

function initSubscriptions() {
  return [
    { key: 'sub-github', sender: 'GitHub Notifications <notifications@github.com>', subject: 'Щоденне зведення репозиторіїв', messageId: 'm-gen-2', count: 14, mode: 'one_click', oneClick: true, listId: 'github-notifications.github.com' },
    { key: 'sub-carpass', sender: 'Car-Pass Belgium <info@car-pass.be>', subject: 'Сповіщення про оновлення пробігу', messageId: 'm-root-auto-2', count: 4, mode: 'https', oneClick: false, listId: 'updates.car-pass.be' },
    { key: 'sub-proximus', sender: 'Proximus <factuur@proximus.be>', subject: 'Електронні рахунки та новини тарифів', messageId: 'm-gen-1', count: 6, mode: 'one_click', oneClick: true, listId: 'billing.proximus.be' },
  ];
}

function initGroepen(): MailGroepDefinitie[] {
  return [
    {
      id: 'grp-auto',
      naam: 'Страхування авто',
      icoon: '🚗',
      kleur: '#2563eb',
      ouderGroepId: null,
      volgorde: 0,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [],
        opgenomen: {
          berichten: [
            'm-foyer-1', 'm-foyer-2', 'm-foyer-3', 'm-foyer-sent',
            'm-axa-1', 'm-axa-2', 'm-axa-3', 'm-axa-0',
            'm-root-auto-1', 'm-root-auto-2',
          ],
          afzenders: [],
          onderwerpen: [],
        },
        handmatigeVolgorde: ['m-root-auto-1', 'm-root-auto-2', 'm-foyer-1', 'm-axa-1'],
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'grp-foyer',
      naam: 'Foyer Auto',
      icoon: '🛡️',
      kleur: '#0d9488',
      ouderGroepId: 'grp-auto',
      volgorde: 0,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [
          { soort: 'voorwaarde', veld: 'domein', operator: 'bevat', waarde: 'foyer.lu' },
        ],
        opgenomen: {
          berichten: ['m-foyer-1', 'm-foyer-2', 'm-foyer-3', 'm-foyer-sent'],
          afzenders: ['luc.vandille@foyer.lu'],
          onderwerpen: [],
        },
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'grp-axa',
      naam: 'AXA та Vivium',
      icoon: '💼',
      kleur: '#7c3aed',
      ouderGroepId: 'grp-auto',
      volgorde: 1,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [],
        opgenomen: {
          berichten: ['m-axa-1', 'm-axa-2', 'm-axa-3', 'm-axa-0'],
          afzenders: [],
          onderwerpen: [],
        },
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'grp-peugeot',
      naam: 'Peugeot 2008 · Документи',
      icoon: '📄',
      kleur: '#ea580c',
      ouderGroepId: null,
      volgorde: 1,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [],
        opgenomen: {
          berichten: ['m-peugeot-1', 'm-peugeot-2'],
          afzenders: [],
          onderwerpen: [],
        },
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'grp-bank',
      naam: 'Банк і рахунки',
      icoon: '',
      kleur: '#16a34a',
      ouderGroepId: null,
      volgorde: 2,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [],
        opgenomen: {
          berichten: ['m-bank-1', 'm-bank-2', 'm-gen-1'],
          afzenders: [],
          onderwerpen: [],
        },
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
  ];
}

const ALLE_VLAGGEN: Record<string, boolean> = {
  'mail-groepering-v1': true,
  'mail-zoeken-v2': true,
  'integraties-catalogus-v2': true,
  'menu-v2': true,
  'maquette-kern': true,
  'mail-lezer-fout-blijft-open': true,
  'posta-vensters-herstel': true,
  'werkstaat-v1': true,
};

let kanalen: MailKanaalPaspoort[] = initKanalen();
let activeGoogleAccountId = 'g-main';
function googleAccountsList() {
  return kanalen
    .filter((k) => k.soort === 'google')
    .map((k) => ({
      id: k.accountId,
      principalId: k.accountId,
      email: k.email,
      displayName: k.accountId === 'g-main' ? 'Тарасевич Павло' : k.accountId === 'g-work' ? 'Павло · Робота' : k.email,
      picture: '',
      accountRole: k.accountId === 'g-main' ? ('primary' as const) : ('additional' as const),
      status: 'connected' as const,
    }));
}
let berichten: MockBericht[] = initBerichten();
let groepen: MailGroepDefinitie[] = initGroepen();
let snoozes = initSnoozes();
let subscriptions = initSubscriptions();
function maakBeginWerkruimteStaat(): MailGroepenWerkruimteServerStaat {
  return {
    ...maakLegeWerkruimteServerStaat(),
    groeperenInMappen: true,
    verzendAliassen: [
      {
        id: 'alias-auto',
        email: 'auto@tarasevych.com',
        weergaveNaam: 'Павло Тарасевич · Авто',
        viaKanaalSleutel: 'google:g-main',
        groepIds: ['grp-auto'],
      },
    ],
  };
}

let werkruimteStaat: MailGroepenWerkruimteServerStaat = maakBeginWerkruimteStaat();
let viewPrefs: MailViewPreferences = {
  ...defaultMailViewPreferences,
  navigationActivityBaselineAt: NU - 7 * D,
  labelsExpanded: true,
};
let verzendingen: unknown[] = [];
let tellerInkomend = 0;

function syncKanaalStatusOpBerichten() {
  const sMap = new Map(kanalen.map((k) => [k.sleutel, k.status]));
  berichten = berichten.map((b) => {
    const st = sMap.get(b.accountSleutel) || b.kanaalStatus;
    return {
      ...b,
      kanaalStatus: st,
      ontvangenOpKanalen: b.ontvangenOpKanalen.map((kv) => ({ ...kv, status: sMap.get(kv.kanaalSleutel) || kv.status })),
    };
  });
}

function bouwOverzichtPayload(kanaalFilter = 'all', groepId = '') {
  syncKanaalStatusOpBerichten();
  const kanaalGefilterd = kanaalFilter && kanaalFilter !== 'all'
    ? berichten.filter((b) => b.accountSleutel === kanaalFilter)
    : berichten;
  const groepsBron = kanaalGefilterd.filter(
    (b) => !b.labelIds.includes('SPAM') && !b.labelIds.includes('TRASH') && !b.labelIds.includes('DRAFT'),
  );
  const lid = berekenGroepLidmaatschap(groepsBron, groepen);
  const bMap = new Map(groepsBron.map((b) => [b.id, b]));
  const groepenMetTellers = groepen.map((g) => {
    const ids = lid.perGroep.get(g.id) || [];
    const ongelezenAantal = ids.filter((id) => bMap.get(id)?.ongelezen).length;
    return {
      ...g,
      totaalAantal: ids.length,
      ongelezenAantal,
    };
  });
  const actieveIds = groepId && groepId !== 'zonder_groep'
    ? new Set(lid.perGroep.get(groepId) || [])
    : null;
  const eenhedenBron = groepId ? groepsBron : kanaalGefilterd;
  const eenheden: MailLijstEenheid[] = eenhedenBron
    .filter((b) => {
      if (groepId === 'zonder_groep') return (lid.perBericht.get(b.id) || []).length === 0;
      if (actieveIds) return actieveIds.has(b.id);
      return true;
    })
    .map((b) => ({
      id: b.id,
      sleutel: b.id,
      sorteerOp: b.ontvangenOp,
      soort: 'bericht',
      bericht: b,
      groepIds: lid.perBericht.get(b.id) || [],
    }));
  const zonderGroepAantal = groepsBron.filter((b) => (lid.perBericht.get(b.id) || []).length === 0).length;
  return {
    ok: true,
    kanalen,
    groepen: groepenMetTellers,
    eenheden,
    zonderGroepAantal,
    kluisDicht: false,
    oudeRegelsVoorbeeld: false,
    werkruimteStaat,
  };
}

function bouwLabels() {
  const actieve = berichten.filter((b) => !b.labelIds.includes('SPAM') && !b.labelIds.includes('TRASH'));
  const tel = (id: string) => actieve.filter((b) => b.labelIds.includes(id));
  const ongelezen = (arr: MockBericht[]) => arr.filter((b) => b.unread).length;
  const spam = berichten.filter((b) => b.labelIds.includes('SPAM'));
  const trash = berichten.filter((b) => b.labelIds.includes('TRASH'));
  const star = actieve.filter((b) => b.starred);
  return [
    { id: 'INBOX', name: 'INBOX', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('INBOX').length, messagesUnread: ongelezen(tel('INBOX')) },
    { id: 'STARRED', name: 'STARRED', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: star.length, messagesUnread: ongelezen(star) },
    { id: 'SENT', name: 'SENT', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('SENT').length, messagesUnread: 0 },
    { id: 'DRAFT', name: 'DRAFT', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('DRAFT').length, messagesUnread: 0 },
    { id: 'IMPORTANT', name: 'IMPORTANT', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('IMPORTANT').length, messagesUnread: ongelezen(tel('IMPORTANT')) },
    { id: 'SPAM', name: 'SPAM', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: spam.length, messagesUnread: ongelezen(spam) },
    { id: 'TRASH', name: 'TRASH', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: trash.length, messagesUnread: ongelezen(trash) },
    { id: 'ALL', name: 'ALL', type: 'system', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: actieve.length, messagesUnread: ongelezen(actieve) },
    { id: 'lbl-auto', name: 'Авто', type: 'user', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('lbl-auto').length, messagesUnread: ongelezen(tel('lbl-auto')), color: { backgroundColor: '#1a5fd6', textColor: '#ffffff' } },
    { id: 'lbl-finance', name: 'Фінанси', type: 'user', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('lbl-finance').length, messagesUnread: ongelezen(tel('lbl-finance')), color: { backgroundColor: '#0e6f67', textColor: '#ffffff' } },
    { id: 'lbl-important', name: 'Важливо', type: 'user', messageListVisibility: 'show', labelListVisibility: 'labelShow', messagesTotal: tel('lbl-important').length, messagesUnread: ongelezen(tel('lbl-important')), color: { backgroundColor: '#be185d', textColor: '#ffffff' } },
  ];
}

function updateGroepFilter(g: MailGroepDefinitie, fn: (basis: Extract<MailGroepFilterKnoop, { soort: 'groep' }>) => Extract<MailGroepFilterKnoop, { soort: 'groep' }>): MailGroepDefinitie {
  const basis: Extract<MailGroepFilterKnoop, { soort: 'groep' }> = g.filter.soort === 'groep'
    ? JSON.parse(JSON.stringify(g.filter))
    : { soort: 'groep', operator: 'ALLE', kinderen: [g.filter] };
  return { ...g, filter: fn(basis) };
}

function alleSubgroepIdsVan(ouderId: string): string[] {
  const result = new Set<string>();
  const stack = [ouderId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const g of groepen) {
      if (g.ouderGroepId === cur && !result.has(g.id)) {
        result.add(g.id);
        stack.push(g.id);
      }
    }
  }
  return [...result];
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

function maakMockPdfBytes(filename: string, subject: string, van: string): Uint8Array {
  const safeAscii = (s: string) =>
    String(s || '')
      .replace(/[^\x20-\x7e]/g, ' ')
      .replace(/[()\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 72);
  const fLine = safeAscii(filename) || 'Dokument.pdf';
  const sLine = safeAscii(subject) || 'Document Preview';
  const vLine = safeAscii(van) || 'Mijn Ruimte Mail';
  const streamBody = [
    'BT',
    '/F1 15 Tf',
    '48 760 Td',
    `(${fLine}) Tj`,
    '0 -26 Td',
    '/F1 11 Tf',
    `(Subject: ${sLine}) Tj`,
    '0 -18 Td',
    `(From: ${vLine}) Tj`,
    'ET',
  ].join('\n');
  const streamBytes = new TextEncoder().encode(streamBody).length;
  const pdf = [
    '%PDF-1.4',
    `% MR_DOC:${filename}`,
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    'endobj',
    '3 0 obj',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    'endobj',
    '4 0 obj',
    `<< /Length ${streamBytes} >>`,
    'stream',
    streamBody,
    'endstream',
    'endobj',
    '5 0 obj',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    'endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000015 00000 n ',
    '0000000064 00000 n ',
    '0000000121 00000 n ',
    '0000000245 00000 n ',
    '0000000420 00000 n ',
    'trailer',
    '<< /Size 6 /Root 1 0 R >>',
    'startxref',
    '490',
    '%%EOF',
  ].join('\n');
  return new TextEncoder().encode(pdf);
}

function leesBody(init?: RequestInit): Record<string, any> {
  if (!init?.body) return {};
  try {
    return typeof init.body === 'string' ? JSON.parse(init.body) : {};
  } catch {
    return {};
  }
}

export function reconnectMockChannel(sleutel: string): void {
  kanalen = kanalen.map((k) =>
    k.sleutel === sleutel ? { ...k, status: 'verbonden', foutCode: '' } : k,
  );
  syncKanaalStatusOpBerichten();
  window.dispatchEvent(new CustomEvent('tsv:mail-account-changed'));
}

export function simulateIncomingMessage(): MockBericht {
  tellerInkomend += 1;
  const nieuw = maakBericht({
    id: `m-live-${tellerInkomend}`,
    accountSleutel: 'google:g-main',
    accountId: 'g-main',
    accountAdres: 'tarasevych.pavlo@gmail.com',
    merk: 'gmail',
    aanbieder: 'Gmail',
    from: `Клієнт #${tellerInkomend} <client${tellerInkomend}@autodealer.be>`,
    subject: `Новий запит на страхування #${tellerInkomend} (анти-стрибок)`,
    snippet: 'Щойно надійшло нове звернення — перевіряємо, що порядок груп у лівій панелі залишається стабільним.',
    receivedAt: Date.now(),
    unread: true,
    labelIds: ['INBOX', 'lbl-auto'],
  });
  berichten = [nieuw, ...berichten];
  groepen = groepen.map((g) =>
    g.id === 'grp-bank'
      ? updateGroepFilter(g, (b) => ({
          ...b,
          opgenomen: {
            ...(b.opgenomen || {}),
            berichten: [...new Set([...(b.opgenomen?.berichten || []), nieuw.id])],
          },
        }))
      : g,
  );
  return nieuw;
}

export function resetMockState(): void {
  kanalen = initKanalen();
  activeGoogleAccountId = 'g-main';
  berichten = initBerichten();
  groepen = initGroepen();
  snoozes = initSnoozes();
  subscriptions = initSubscriptions();
  werkruimteStaat = maakBeginWerkruimteStaat();
  verzendingen = [];
  tellerInkomend = 0;
}

function maakAttachments(m: MockBericht) {
  if (!m.hasAttachments) return [];
  return [
    {
      providerAttachmentId: `att-${m.id}`,
      filename: `Dokument-${m.id}.pdf`,
      contentType: 'application/pdf',
      sizeBytes: 184320,
    },
  ];
}

function maakDetail(m: MockBericht) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>');
  const domain = (m.accountAdres.split('@')[1] || 'gmail.com').trim();
  return {
    id: m.id,
    threadId: m.threadId,
    internetMessageId: `<${m.id}@mock.tarasevych.com>`,
    subject: m.subject,
    from: m.from,
    to: m.to,
    cc: m.cc,
    bcc: m.bcc,
    replyTo: m.from,
    receivedAt: m.receivedAt,
    snippet: m.snippet,
    plainText: m.plainText,
    renderBody: { html: `<div style="line-height:1.6">${esc(m.plainText)}</div>`, text: m.plainText },
    labelIds: m.labelIds,
    sizeBytes: 18432,
    attachments: maakAttachments(m),
    attachmentTypes: m.hasAttachments ? ['pdf'] : [],
    parseWarnings: [],
    details: {
      dateHeader: new Date(m.receivedAt).toUTCString(),
      via: m.aanbieder || 'Gmail',
      mailedBy: m.accountAdres,
      signedBy: domain,
      signatureDomain: domain,
      authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
      transport: { status: 'encrypted_observed' as const, evidence: 'TLS 1.3' },
      list: { id: '', unsubscribeMode: '', oneClick: false },
      headerCount: 12,
    },
  };
}

function filterMockSearchMessages(rawQuery: string, criteria: Record<string, any> | undefined) {
  const q = String(rawQuery || '').trim().toLowerCase();
  const c = criteria || {};
  const fromVals: string[] = [
    ...(Array.isArray(c.fromValues) ? c.fromValues : []),
    ...(c.from ? [String(c.from)] : []),
  ].map((x) => x.trim().toLowerCase()).filter(Boolean);
  const toVals: string[] = [
    ...(Array.isArray(c.toValues) ? c.toValues : []),
    ...(c.to ? [String(c.to)] : []),
  ].map((x) => x.trim().toLowerCase()).filter(Boolean);
  const subjVals: string[] = [
    ...(Array.isArray(c.subjectValues) ? c.subjectValues : []),
    ...(c.subject ? [String(c.subject)] : []),
  ].map((x) => x.trim().toLowerCase()).filter(Boolean);
  const readStates: string[] = Array.isArray(c.readStates) ? c.readStates.map(String) : [];
  const hasAtt = Boolean(c.hasAttachment || c.attachmentGroup || (Array.isArray(c.attachmentTypes) && c.attachmentTypes.length) || String(c.filename || '').trim());
  const dateFromMs = c.dateFrom ? Number(new Date(String(c.dateFrom)).getTime()) : 0;
  const dateToMs = c.dateTo ? Number(new Date(String(c.dateTo)).getTime()) + D : 0;

  return berichten.filter((m) => {
    if (q) {
      const hay = `${m.from} ${m.to} ${m.subject} ${m.snippet} ${m.plainText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (fromVals.length && !fromVals.some((v) => m.from.toLowerCase().includes(v))) return false;
    if (toVals.length && !toVals.some((v) => m.to.toLowerCase().includes(v))) return false;
    if (subjVals.length && !subjVals.some((v) => m.subject.toLowerCase().includes(v))) return false;
    if (readStates.includes('unread') && !readStates.includes('read') && !m.unread) return false;
    if (readStates.includes('read') && !readStates.includes('unread') && m.unread) return false;
    if (c.starred && !m.starred) return false;
    if (hasAtt && !m.hasAttachments) return false;
    if (dateFromMs && m.receivedAt < dateFromMs) return false;
    if (dateToMs && m.receivedAt > dateToMs) return false;
    return true;
  });
}

function bouwMockFacets(resultItems: MockBericht[]) {
  const times = berichten.map((b) => b.receivedAt);
  const minDate = times.length ? Math.min(...times) : NU - 30 * D;
  const maxDate = times.length ? Math.max(...times) : NU;
  const bucketMap = new Map<string, { year: number; month: number; count: number; minDate: number; maxDate: number }>();
  const senderMap = new Map<string, { email: string; name: string; count: number; lastSeen: number }>();
  const recMap = new Map<string, { email: string; name: string; count: number; lastSeen: number }>();
  const subjMap = new Map<string, { value: string; count: number; lastSeen: number }>();
  let pdfCount = 0;

  const parsePerson = (raw: string) => {
    const m = raw.match(/^(.*?)<([^>]+)>/);
    if (m) return { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2].trim().toLowerCase() };
    return { name: '', email: raw.trim().toLowerCase() };
  };

  for (const b of berichten) {
    const d = new Date(b.receivedAt);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
    const existing = bucketMap.get(key) || {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      count: 0,
      minDate: b.receivedAt,
      maxDate: b.receivedAt,
    };
    existing.count += 1;
    existing.minDate = Math.min(existing.minDate, b.receivedAt);
    existing.maxDate = Math.max(existing.maxDate, b.receivedAt);
    bucketMap.set(key, existing);

    const snd = parsePerson(b.from);
    if (snd.email) {
      const cur = senderMap.get(snd.email) || { email: snd.email, name: snd.name || snd.email, count: 0, lastSeen: 0 };
      cur.count += 1;
      cur.lastSeen = Math.max(cur.lastSeen, b.receivedAt);
      senderMap.set(snd.email, cur);
    }
    const rcp = parsePerson(b.to);
    if (rcp.email) {
      const cur = recMap.get(rcp.email) || { email: rcp.email, name: rcp.name || rcp.email, count: 0, lastSeen: 0 };
      cur.count += 1;
      cur.lastSeen = Math.max(cur.lastSeen, b.receivedAt);
      recMap.set(rcp.email, cur);
    }
    if (b.subject) {
      const cur = subjMap.get(b.subject) || { value: b.subject, count: 0, lastSeen: 0 };
      cur.count += 1;
      cur.lastSeen = Math.max(cur.lastSeen, b.receivedAt);
      subjMap.set(b.subject, cur);
    }
    if (b.hasAttachments) pdfCount += 1;
  }

  const senders = [...senderMap.values()].sort((a, b) => b.count - a.count);
  const recipients = [...recMap.values()].sort((a, b) => b.count - a.count);
  return {
    minDate,
    maxDate,
    dateBuckets: [...bucketMap.values()].sort((a, b) => (b.year - a.year) || (b.month - a.month)),
    attachmentTypes: pdfCount ? ['pdf'] : [],
    attachmentTypeCounts: pdfCount ? [{ type: 'pdf', count: pdfCount }] : [],
    senders,
    recipients,
    frequentContacts: senders.slice(0, 6),
    labels: bouwLabels().map((l) => ({
      id: l.id,
      name: l.name,
      type: l.type as 'system' | 'user',
      accountIds: ['g-main'],
    })),
    subjects: [...subjMap.values()].sort((a, b) => b.lastSeen - a.lastSeen),
    indexedCount: berichten.length,
    metadataMissingCount: 0,
    indexComplete: true,
    syncComplete: true,
    truncated: false,
    providerMinDate: minDate,
    providerMaxDate: maxDate,
    providerIndexComplete: true,
    resultCount: resultItems.length,
    resultThreadCount: new Set(resultItems.map((x) => x.threadId)).size,
    resultTruncated: false,
  };
}

export function installeerMailGroep002Mock(): void {
  hydrateVlaggen('mock-owner', Object.entries(ALLE_VLAGGEN).map(([key, value]) => ({ key, value, variant: value ? 'aan' : 'uit', reason: 'STATIC' })));

  const muterenBerichten = (ids: Set<string>, action: string, targetLabelId = '') => {
    berichten = berichten.map((m) => {
      if (!ids.has(m.id)) return m;
      if (action === 'markRead' || action === 'read') return { ...m, unread: false, ongelezen: false, labelIds: m.labelIds.filter((l) => l !== 'UNREAD') };
      if (action === 'markUnread' || action === 'unread') return { ...m, unread: true, ongelezen: true, labelIds: [...new Set([...m.labelIds, 'UNREAD'])] };
      if (action === 'star') return { ...m, starred: true, ster: true, labelIds: [...new Set([...m.labelIds, 'STARRED'])] };
      if (action === 'unstar') return { ...m, starred: false, ster: false, labelIds: m.labelIds.filter((l) => l !== 'STARRED') };
      if (action === 'archive') return { ...m, labelIds: m.labelIds.filter((l) => l !== 'INBOX') };
      if (action === 'inbox' || action === 'untrash' || action === 'unspam') return { ...m, labelIds: [...new Set([...m.labelIds.filter((l) => l !== 'TRASH' && l !== 'SPAM'), 'INBOX'])] };
      if (action === 'trash') return { ...m, labelIds: [...new Set([...m.labelIds.filter((l) => l !== 'INBOX'), 'TRASH'])] };
      if (action === 'spam') return { ...m, labelIds: [...new Set([...m.labelIds.filter((l) => l !== 'INBOX'), 'SPAM'])] };
      if (action === 'label' && targetLabelId) return { ...m, labelIds: [...new Set([...m.labelIds, targetLabelId])] };
      if (action === 'unlabel' && targetLabelId) return { ...m, labelIds: m.labelIds.filter((l) => l !== targetLabelId) };
      if (action === 'move' && targetLabelId) return { ...m, labelIds: [...new Set([...m.labelIds.filter((l) => l !== 'INBOX'), targetLabelId])] };
      return m;
    });
  };
  const bulkOperations = new Map<string, Record<string, unknown>>();
  const stateIntents = new Map<string, Record<string, unknown>>();
  const mockDrafts: Record<string, Record<string, unknown>> = {};
  let mockScheduled: Array<Record<string, unknown>> = [];
  const cloudMappen: Array<{ id: string; naam: string; ouderId: string | null }> = [
    { id: 'cm-docs', naam: 'Документи', ouderId: null },
    { id: 'cm-auto', naam: 'Страхування та авто', ouderId: null },
    { id: 'cm-mail', naam: 'Вкладення з пошти', ouderId: null },
    { id: 'cm-foyer', naam: 'Foyer · Поліси 2026', ouderId: 'cm-auto' },
  ];
  const cloudBestanden = [
    { id: 'cld-1', naam: 'Contract-Peugeot-2008.pdf', soort: 'pdf', mime: 'application/pdf', bytes: 245760, sha256: 'abc1', mapId: 'cm-auto', workspaceId: null, tags: [], favoriet: true, kind: 'file', aangemaaktOp: new Date(NU - 3 * D).toISOString(), bijgewerktOp: new Date(NU - D).toISOString(), geopendOp: null, verwijderdOp: null, versies: 1, bron: 'eigen' },
    { id: 'cld-2', naam: 'Foyer-Polis-2026.pdf', soort: 'pdf', mime: 'application/pdf', bytes: 118400, sha256: 'abc2', mapId: 'cm-foyer', workspaceId: null, tags: [], favoriet: false, kind: 'file', aangemaaktOp: new Date(NU - 5 * D).toISOString(), bijgewerktOp: new Date(NU - 2 * D).toISOString(), geopendOp: null, verwijderdOp: null, versies: 1, bron: 'eigen' },
    { id: 'cld-3', naam: 'Autokeuring-Notitie.txt', soort: 'tekst', mime: 'text/plain', bytes: 420, sha256: 'abc3', mapId: null, workspaceId: null, tags: [], favoriet: false, kind: 'file', aangemaaktOp: new Date(NU - D).toISOString(), bijgewerktOp: new Date(NU).toISOString(), geopendOp: null, verwijderdOp: null, versies: 1, bron: 'eigen' },
  ];
  const cloudUploads = new Map<string, { naam: string; mime: string; bytes: number; mapId: string | null }>();
  const driveMappenPerOuder: Record<string, Array<{ id: string; name: string }>> = {
    root: [
      { id: 'drv-dir-auto', name: 'Страхування авто' },
      { id: 'drv-dir-peugeot', name: 'Peugeot 2008' },
      { id: 'drv-dir-fin', name: 'Фінанси й рахунки' },
      { id: 'drv-dir-priv', name: 'Особисті документи' },
    ],
    'drv-dir-auto': [
      { id: 'drv-dir-foyer', name: 'Foyer · Поліси' },
      { id: 'drv-dir-axa', name: 'AXA · Vivium' },
    ],
    'drv-dir-peugeot': [
      { id: 'drv-dir-docs2026', name: 'Документи 2026–2027' },
    ],
  };
  const driveFiles = [
    { id: 'drv-1', name: 'Offerte-Foyer-2027.pdf', mimeType: 'application/pdf', size: 184320, folder: false, modifiedTime: new Date(NU - D).toISOString() },
    { id: 'drv-2', name: 'Autokosten-2026.txt', mimeType: 'text/plain', size: 512, folder: false, modifiedTime: new Date(NU - 2 * D).toISOString() },
  ];

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = String(input instanceof Request ? input.url : input);
    let pad = rawUrl;
    try {
      if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
        pad = new URL(rawUrl).pathname;
      } else {
        pad = rawUrl.split('?')[0];
      }
    } catch {
      pad = rawUrl.split('?')[0];
    }

    if (!pad.startsWith('/api/')) {
      return originalFetch(input, init);
    }

    const body = leesBody(init);

    // Feature flags
    if (pad === '/api/flags') {
      return jsonResp({
        ok: true,
        items: Object.entries(ALLE_VLAGGEN).map(([key, value]) => ({ key, value, variant: value ? 'aan' : 'uit', reason: 'STATIC' })),
        flags: ALLE_VLAGGEN,
      });
    }
    if (pad.startsWith('/api/ofrep/v1/evaluate/flags/')) {
      const key = pad.slice('/api/ofrep/v1/evaluate/flags/'.length);
      return jsonResp({ key, value: Boolean(ALLE_VLAGGEN[key]), variant: 'on', reason: 'STATIC' });
    }

    // Session & chrome endpoints
    if (pad === '/api/owner/session/bootstrap') {
      return jsonResp({
        ok: true,
        user: { id: 'mock-owner', email: 'pavlo@tarasevych.com', name: 'Тарасевич Павло', role: 'owner' },
        flags: Object.entries(ALLE_VLAGGEN).map(([key, value]) => ({ key, value, variant: value ? 'aan' : 'uit', reason: 'STATIC' })),
      });
    }
    if (pad === '/api/owner/mail/bootstrap') {
      const gList = googleAccountsList();
      const actG = gList.find((a) => a.id === activeGoogleAccountId) || gList[0] || null;
      return jsonResp({
        items: [],
        resume: null,
        metrics: { firstImportAt: 0, firstActionAt: 0, focusViews: 0, taskConversions: 0, snoozes: 0, drafts: 0, triageChanges: 0 },
        notificationPreference: { minimum: 'action', updatedAt: NU },
        mailAccounts: kanalen
          .filter((k) => k.soort === 'microsoft')
          .map((k) => ({
            id: k.accountId,
            provider: 'microsoft',
            email: k.email,
            primary: false,
            identityLinked: true,
            status: 'connected',
            createdAt: NU - 30 * D,
            updatedAt: NU,
          })),
        accountPolicy: { autoLinkPrimaryMail: true, allowAdditionalMailAccounts: true, mailboxAuthorization: 'required' },
        googleMail: {
          provider: 'google_gmail',
          connectEnabled: true,
          activeAccountId: activeGoogleAccountId,
          account: actG,
          accounts: gList,
          runtime: 'verified',
        },
        provider: { connected: true, manualImport: true, analysis: 'deterministic-cited-v1', highRiskSend: false, notificationDelivery: 'connected' },
      });
    }
    if (pad === '/api/owner/mail/google-suite/accounts') {
      const gList = googleAccountsList();
      const actG = gList.find((a) => a.id === activeGoogleAccountId) || gList[0] || null;
      return jsonResp({
        ok: true,
        connectEnabled: true,
        activeAccountId: activeGoogleAccountId,
        sessionEmail: actG?.email || '',
        account: actG,
        accounts: gList,
        inactiveAccounts: [],
      });
    }
    if (pad === '/api/owner/mail/google-suite/account/select') {
      const reqId = String(body.accountId || '').trim();
      const gList = googleAccountsList();
      const actG = gList.find((a) => a.id === reqId) || gList[0] || null;
      activeGoogleAccountId = actG?.id || '';
      return jsonResp({
        ok: true,
        snapshot: {
          provider: 'google_gmail',
          connectEnabled: true,
          activeAccountId: activeGoogleAccountId,
          account: actG,
          accounts: gList,
        },
      });
    }
    if (pad === '/api/owner/mail/accounts/list') {
      return jsonResp({
        ok: true,
        accounts: kanalen
          .filter((k) => k.soort === 'microsoft')
          .map((k) => ({
            id: k.accountId,
            provider: 'microsoft',
            email: k.email,
            primary: false,
            identityLinked: true,
            status: 'connected',
            createdAt: NU - 30 * D,
            updatedAt: NU,
          })),
      });
    }
    if (pad === '/api/owner/mail/imap/aanbieders') {
      return jsonResp({
        ok: true,
        koppelingen: kanalen
          .filter((k) => k.soort === 'imap')
          .map((k) => ({
            id: k.accountId,
            email: k.email,
            aanbieder: k.aanbieder || 'imap',
            dienstNaam: k.dienstNaam || 'IMAP',
            status: k.status === 'verbonden' ? 'verbonden' : 'herverbinden_nodig',
          })),
      });
    }
    if (pad === '/api/owner/mail/google-suite/labels') {
      return jsonResp({ ok: true, labels: bouwLabels(), activity: {}, observedAt: Date.now(), source: 'mock' });
    }
    if (pad === '/api/owner/mail/google-suite/messages') {
      const reqAccId = String(body.accountId || '').trim();
      const gIds = new Set(googleAccountsList().map((a) => a.id));
      const lbl = String(body.labelId || '').trim().toUpperCase();
      const rawQ = String(body.query || '').trim();
      const qLower = rawQ.toLowerCase();
      const includeSpamTrash = Boolean(body.includeSpamTrash || lbl === 'SPAM' || lbl === 'TRASH' || /\bin:(?:spam|trash)\b/i.test(rawQ));
      const isArchiveQuery = /-label:inbox/i.test(qLower) && (/-label:drafts?/i.test(qLower) || /-label:trash/i.test(qLower));
      const hasInSnoozed = /\bin:snoozed\b/i.test(qLower);
      const hasIsUnread = /\bis:unread\b/i.test(qLower);
      const hasIsRead = /\bis:read\b/i.test(qLower);
      const hasIsStarred = /\bis:starred\b/i.test(qLower);
      const hasIsImportant = /\bis:important\b/i.test(qLower);
      const hasAttachment = /\bhas:attachment\b/i.test(qLower);
      const inInbox = /\bin:inbox\b/i.test(qLower);
      const inSent = /\bin:sent\b/i.test(qLower);
      const inDraft = /\bin:drafts?\b/i.test(qLower);
      const inSpam = /\bin:spam\b/i.test(qLower);
      const inTrash = /\bin:trash\b/i.test(qLower);
      const opTerms: Array<{ kind: 'from' | 'to' | 'subject' | 'label'; val: string }> = [];
      const stripped = qLower
        .replace(/\{[^}]*-label:sent[^}]*\}/gi, ' ')
        .replace(/(?:^|\s)(?:-?(?:label|in|is|has):[^\s)]+)/gi, ' ')
        .replace(/\b(from|to|subject):(?:"([^"]+)"|([^\s)]+))/gi, (_m, k, qv, uv) => {
          opTerms.push({ kind: k.toLowerCase() as 'from' | 'to' | 'subject', val: String(qv || uv || '').toLowerCase() });
          return ' ';
        })
        .replace(/[(){}]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const nuNu = Date.now();
      const snoozeIds = new Set(snoozes.filter((s) => s.until > nuNu).map((s) => s.messageId));

      const filtered = berichten
        .filter((b) => {
          if (reqAccId && gIds.has(reqAccId) && gIds.has(b.sourceAccountId) && b.sourceAccountId !== reqAccId) return false;
          if (!includeSpamTrash && (b.labelIds.includes('SPAM') || b.labelIds.includes('TRASH'))) return false;
          if (lbl && lbl !== 'ALL') {
            if (lbl === 'STARRED') { if (!b.starred) return false; }
            else if (!b.labelIds.some((x) => x.toUpperCase() === lbl)) return false;
          }
          if (isArchiveQuery && !isGearchiveerd({ labelIds: b.labelIds, from: b.from, to: b.to, cc: b.cc, eigenAdres: b.accountAdres })) return false;
          if (hasInSnoozed && !snoozeIds.has(b.id)) return false;
          if (hasIsUnread && !b.unread) return false;
          if (hasIsRead && b.unread) return false;
          if (hasIsStarred && !b.starred) return false;
          if (hasIsImportant && !b.labelIds.includes('IMPORTANT')) return false;
          if (hasAttachment && !b.hasAttachments) return false;
          if (inInbox && !b.labelIds.includes('INBOX')) return false;
          if (inSent && !b.labelIds.includes('SENT')) return false;
          if (inDraft && !b.labelIds.includes('DRAFT')) return false;
          if (inSpam && !b.labelIds.includes('SPAM')) return false;
          if (inTrash && !b.labelIds.includes('TRASH')) return false;
          for (const ot of opTerms) {
            if (ot.kind === 'from' && !b.from.toLowerCase().includes(ot.val)) return false;
            if (ot.kind === 'to' && !b.to.toLowerCase().includes(ot.val)) return false;
            if (ot.kind === 'subject' && !b.subject.toLowerCase().includes(ot.val)) return false;
          }
          return true;
        })
        .filter((b) => !stripped || `${b.from} ${b.to} ${b.subject} ${b.snippet} ${b.plainText}`.toLowerCase().includes(stripped))
        .map((b) => ({
          ...b,
          attachmentTypes: b.hasAttachments ? ['pdf'] : [],
          attachments: maakAttachments(b),
        }));
      return jsonResp({
        ok: true,
        messages: filtered,
        resultSizeEstimate: filtered.length,
        nextPageToken: '',
      });
    }
    if (pad === '/api/owner/mail/google-suite/message') {
      const id = String(body.messageId || body.berichtId || '');
      const m = berichten.find((b) => b.id === id) || berichten[0];
      return jsonResp({ ok: true, message: maakDetail(m) });
    }
    if (pad === '/api/owner/mail/postvak/bericht') {
      const id = String(body.berichtId || body.messageId || '');
      const m = berichten.find((b) => b.id === id) || berichten[0];
      const kan = kanalen.find((k) => k.sleutel === m.accountSleutel) || null;
      return jsonResp({
        ok: true,
        herverbindenNodig: m.kanaalStatus !== 'verbonden',
        kanaal: kan,
        bericht: {
          id: m.id,
          onderwerp: m.onderwerp,
          van: m.van,
          aan: m.aan,
          cc: m.cc,
          tekst: m.plainText,
          datum: m.ontvangenOp,
          ongelezen: m.ongelezen,
        },
      });
    }
    if (pad === '/api/owner/mail/google-suite/thread') {
      const tid = String(body.threadId || '');
      const found = berichten.filter((b) => b.threadId === tid);
      const list = (found.length ? found : [berichten[0]])
        .slice()
        .sort((a, b) => a.receivedAt - b.receivedAt)
        .map(maakDetail);
      return jsonResp({ ok: true, messages: list, bccIsolated: false });
    }
    if (pad === '/api/owner/mail/google-suite/attachments/metadata') {
      const ids: string[] = Array.isArray(body.messageIds) ? body.messageIds.map(String) : [];
      const attachmentsByMessage: Record<string, ReturnType<typeof maakAttachments>> = {};
      const metadataStatusByMessage: Record<string, 'verified'> = {};
      for (const id of ids) {
        const m = berichten.find((b) => b.id === id);
        attachmentsByMessage[id] = m ? maakAttachments(m) : [];
        metadataStatusByMessage[id] = 'verified';
      }
      return jsonResp({ ok: true, attachmentsByMessage, metadataStatusByMessage });
    }
    if (pad === '/api/owner/mail/search/advanced') {
      const hits = filterMockSearchMessages(String(body.query || ''), body.criteria);
      const results = hits.map((m) => ({
        ...m,
        sourceAccountEmail: 'tarasevych.pavlo@gmail.com',
        sourceAccountId: 'g-main',
        attachmentTypes: m.hasAttachments ? ['pdf'] : [],
        attachments: maakAttachments(m),
        searchTier: 'exact' as const,
        searchScore: 100,
      }));
      return jsonResp({
        ok: true,
        results,
        facets: bouwMockFacets(hits),
        total: results.length,
      });
    }
    if (pad === '/api/owner/mail/google-suite/period-bounds') {
      const times = berichten.map((b) => b.receivedAt);
      return jsonResp({
        ok: true,
        source: 'mock',
        cacheAuthority: 'local',
        mode: body.mode || 'cache',
        providerProbe: false,
        ready: true,
        probing: false,
        empty: berichten.length === 0,
        minDate: times.length ? Math.min(...times) : NU - 30 * D,
        maxDate: times.length ? Math.max(...times) : NU,
        checkedAt: Date.now(),
        errorCode: '',
        missingAccountIds: [],
      });
    }
    if (pad === '/api/owner/mail/search/local-period') {
      const fromMs = body.from ? Number(new Date(String(body.from)).getTime()) : 0;
      const toMs = body.to ? Number(new Date(String(body.to)).getTime()) + D : Number.MAX_SAFE_INTEGER;
      const items = berichten
        .filter((b) => b.receivedAt >= fromMs && b.receivedAt <= toMs)
        .map((m) => ({
          ...m,
          sourceAccountEmail: 'tarasevych.pavlo@gmail.com',
          attachmentTypes: m.hasAttachments ? ['pdf'] : [],
        }));
      return jsonResp({ ok: true, items, nextToken: '' });
    }
    if (pad === '/api/owner/mail/view-preferences/section-display') {
      return jsonResp({ ok: true, preferences: viewPrefs });
    }
    if (pad === '/api/owner/mail/google-suite/labels/create') {
      const name = String(body.name || 'Нова мітка').trim();
      return jsonResp({ ok: true, label: { id: `lbl-${Date.now().toString(36)}`, name, type: 'user' } });
    }
    if (pad === '/api/owner/mail/google-suite/reader/capabilities') {
      return jsonResp({ ok: true, summary: true, translate: false, tasks: true, calendar: true });
    }
    if (pad === '/api/owner/mail/google-suite/reader/n10/capabilities') {
      return jsonResp({ ok: true, calendar: true, tasks: true });
    }
    if (pad === '/api/owner/mail/imap/koppelen') {
      reconnectMockChannel('imap:im-ukrnet');
      return jsonResp({ ok: true, status: 'verbonden' });
    }
    const googleDisconnectMatch = pad.match(/^\/api\/owner\/mail\/google\/accounts\/([^/]+)\/disconnect$/);
    if (pad === '/api/owner/mail/google-suite/account/disconnect' || googleDisconnectMatch) {
      const targetId = decodeURIComponent(String(googleDisconnectMatch?.[1] || body.accountId || '').trim());
      if (targetId) {
        kanalen = kanalen.filter((k) => k.sleutel !== `google:${targetId}`);
      }
      const gList = googleAccountsList();
      if (!gList.some((a) => a.id === activeGoogleAccountId)) {
        activeGoogleAccountId = gList[0]?.id || '';
      }
      const actG = gList.find((a) => a.id === activeGoogleAccountId) || gList[0] || null;
      return jsonResp({
        ok: true,
        snapshot: {
          provider: 'google_gmail',
          connectEnabled: true,
          activeAccountId: activeGoogleAccountId,
          account: actG,
          accounts: gList,
        },
      });
    }
    const msDisconnectMatch = pad.match(/^\/api\/owner\/mail\/accounts\/([^/]+)\/disconnect$/);
    if (msDisconnectMatch) {
      const targetId = decodeURIComponent(String(msDisconnectMatch[1] || body.accountId || '').trim());
      if (targetId) {
        kanalen = kanalen.filter((k) => k.sleutel !== `microsoft:${targetId}`);
      }
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/imap/ontkoppelen') {
      const targetId = String(body.id || body.accountId || '').trim();
      if (targetId) {
        kanalen = kanalen.filter((k) => k.sleutel !== `imap:${targetId}`);
      }
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/google-suite/modify') {
      const ids = new Set<string>(
        Array.isArray(body.ids)
          ? body.ids.map(String)
          : Array.isArray(body.messageIds)
            ? body.messageIds.map(String)
            : body.id || body.messageId
              ? [String(body.id || body.messageId)]
              : [],
      );
      muterenBerichten(ids, String(body.action || ''), String(body.targetLabelId || ''));
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/google-suite/state-bulk/submit') {
      const ids = Array.isArray(body.messageIds) ? body.messageIds.map(String) : [];
      const action = String(body.action || '');
      const targetLabelId = String(body.targetLabelId || '');
      const accountIdStr = String(body.accountId || 'g-main');
      muterenBerichten(new Set(ids), action, targetLabelId);
      const operationId = `bulk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const op = {
        operationId,
        accountId: accountIdStr,
        action,
        targetLabelId,
        source: String(body.source || 'selection_toolbar'),
        sourceOperationId: String(body.sourceOperationId || ''),
        phase: 'done',
        resolvedPages: 1,
        matchedCount: ids.length,
        resultSizeEstimate: ids.length,
        processed: ids.length,
        status: 'succeeded',
        retryAt: 0,
        errorCode: '',
        completedAt: Date.now(),
      };
      bulkOperations.set(operationId, op);
      return jsonResp({ ok: true, operation: op });
    }
    if (pad === '/api/owner/mail/google-suite/state-bulk/status') {
      const operationId = String(body.operationId || '');
      return jsonResp({
        ok: true,
        operation: bulkOperations.get(operationId) || {
          operationId,
          accountId: String(body.accountId || 'g-main'),
          action: 'archive',
          targetLabelId: '',
          source: 'selection_toolbar',
          sourceOperationId: '',
          phase: 'done',
          resolvedPages: 1,
          matchedCount: 1,
          resultSizeEstimate: 1,
          processed: 1,
          status: 'succeeded',
          retryAt: 0,
          errorCode: '',
          completedAt: Date.now(),
        },
      });
    }
    if (pad === '/api/owner/mail/google-suite/state-intents/submit') {
      const mid = String(body.messageId || '');
      const action = String(body.action || '');
      if (mid) muterenBerichten(new Set([mid]), action, '');
      const outboxId = `ob-${Date.now().toString(36)}`;
      const intent = {
        outboxId,
        intentId: String(body.intentId || outboxId),
        accountId: String(body.accountId || 'g-main'),
        messageId: mid,
        stateKey: action === 'star' || action === 'unstar' ? 'starred' : action === 'read' || action === 'unread' ? 'unread' : action === 'trash' || action === 'untrash' ? 'trashed' : 'inInbox',
        action,
        desired: true,
        status: 'succeeded',
        capability: 'supported',
        providerWrite: 'ok',
        attemptCount: 1,
        maxAttempts: 3,
        retryAt: 0,
        acceptedAt: Date.now(),
        providerObservedAt: Date.now(),
        completedAt: Date.now(),
        errorCode: '',
        rollbackRequired: false,
        converged: true,
      };
      stateIntents.set(outboxId, intent);
      return jsonResp({ ok: true, intent });
    }
    if (pad === '/api/owner/mail/google-suite/state-intents/status') {
      const outboxIds = Array.isArray(body.outboxIds) ? body.outboxIds.map(String) : [];
      return jsonResp({ ok: true, intents: outboxIds.map((id) => stateIntents.get(id)).filter(Boolean) });
    }
    if (pad === '/api/owner/mail/google-suite/attachment') {
      const mid = String(body.messageId || '');
      const b = berichten.find((m) => m.id === mid);
      const fname = String(body.filename || (b ? `Dokument-${b.id}.pdf` : 'bijlage.pdf'));
      const rawBytes = maakMockPdfBytes(fname, b?.onderwerp || fname, b?.van || 'tarasevych.pavlo@gmail.com');
      const off = Math.max(0, Number(body.offset || 0));
      const len = Math.max(1, Number(body.length || rawBytes.length));
      const slice = rawBytes.slice(off, Math.min(rawBytes.length, off + len));
      const next = off + slice.length;
      return jsonResp({
        ok: true,
        data: bytesToBase64(slice),
        contentType: String(body.contentType || 'application/pdf'),
        filename: fname,
        totalBytes: rawBytes.length,
        sizeBytes: rawBytes.length,
        nextOffset: next,
        done: next >= rawBytes.length,
      });
    }
    if (pad === '/api/owner/mail/google-suite/message/raw') {
      const mid = String(body.messageId || '');
      const b = berichten.find((m) => m.id === mid);
      const eml = `From: ${b?.van || 'sender@example.com'}\r\nTo: ${b?.aan || 'tarasevych.pavlo@gmail.com'}\r\nSubject: ${b?.onderwerp || 'Message'}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${b?.plainText || ''}`;
      const rawBytes = new TextEncoder().encode(eml);
      return jsonResp({
        ok: true,
        data: bytesToBase64(rawBytes),
        totalBytes: rawBytes.length,
        sizeBytes: rawBytes.length,
        nextOffset: rawBytes.length,
        done: true,
      });
    }
    if (pad === '/api/owner/mail/google-suite/save-targets') {
      return jsonResp({
        providers: [
          {
            id: 'google',
            name: 'Google Drive',
            connectEnabled: true,
            status: 'connected',
            activeAccountId: activeGoogleAccountId,
            accounts: googleAccountsList(),
            reasonCode: '',
          },
          {
            id: 'onedrive',
            name: 'Microsoft OneDrive',
            connectEnabled: true,
            status: 'connected',
            activeAccountId: 'od-1',
            accounts: [{ id: 'od-1', email: 'pavlo@tarasevych.com', displayName: 'OneDrive · Павло', accountRole: 'primary', status: 'connected' }],
            reasonCode: '',
          },
        ],
      });
    }
    if (pad === '/api/owner/mail/google-suite/save-folders') {
      const parentId = String(body.parentId || 'root') || 'root';
      const driveAccountId = String(body.driveAccountId || activeGoogleAccountId);
      const acc = googleAccountsList().find((a) => a.id === driveAccountId) || googleAccountsList()[0];
      return jsonResp({
        account: acc,
        parentId,
        folders: driveMappenPerOuder[parentId] || [],
      });
    }
    if (pad === '/api/owner/mail/google-suite/save-drive') {
      const fname = String(body.filename || 'bijlage.pdf');
      const folderId = String(body.folderId || 'root');
      const nid = `drv-${Date.now().toString(36)}`;
      driveFiles.unshift({
        id: nid,
        name: fname,
        mimeType: String(body.contentType || 'application/pdf'),
        size: 184320,
        folder: false,
        modifiedTime: new Date().toISOString(),
      });
      return jsonResp({
        ok: true,
        source: 'direct_provider_transfer',
        persistedLocally: false,
        provider: 'google_drive',
        account: { id: String(body.driveAccountId || activeGoogleAccountId), email: 'tarasevych.pavlo@gmail.com' },
        folderId,
        file: { id: nid, name: fname },
      });
    }
    if (pad === '/api/owner/mail/compose/draft/save') {
      const localId = String(body.localId || `draft-${Date.now().toString(36)}`);
      const rec = {
        localId,
        to: String(body.to || ''),
        cc: String(body.cc || ''),
        bcc: String(body.bcc || ''),
        subject: String(body.subject || ''),
        html: String(body.html || ''),
        plainText: String(body.plainText || ''),
        accountId: String(body.accountId || 'g-main'),
        syncStatus: 'synced',
        updatedAt: Date.now(),
      };
      mockDrafts[localId] = rec;
      const kanaal =
        kanalen.find((k) => k.sleutel === rec.accountId || k.accountId === rec.accountId)
        || kanalen[0];
      const msgId = `m-draft-${localId}`;
      const platte = String(rec.plainText || rec.html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
      const nieuwBericht = maakBericht({
        id: msgId,
        threadId: String(body.threadId || `th-draft-${localId}`),
        accountSleutel: kanaal?.sleutel || `google:${rec.accountId}`,
        accountId: kanaal?.accountId || rec.accountId || 'g-main',
        accountAdres: kanaal?.email || 'tarasevych.pavlo@gmail.com',
        merk: kanaal?.merk || 'gmail',
        aanbieder: kanaal?.dienstNaam || 'Gmail',
        from: `${kanaal?.naam || 'Павло Тарасевич'} <${kanaal?.email || 'tarasevych.pavlo@gmail.com'}>`,
        to: rec.to,
        cc: rec.cc,
        subject: rec.subject || '(Чернетка без теми)',
        snippet: platte.slice(0, 140) || '(Чернетка)',
        plainText: platte || rec.html,
        receivedAt: rec.updatedAt,
        unread: false,
        uitgaand: true,
        labelIds: ['DRAFT'],
      });
      nieuwBericht.bcc = rec.bcc;
      const idx = berichten.findIndex((b) => b.id === msgId);
      if (idx >= 0) berichten[idx] = nieuwBericht;
      else berichten = [nieuwBericht, ...berichten];
      return jsonResp({ ok: true, draft: rec });
    }
    if (pad === '/api/owner/mail/compose/draft/list') {
      return jsonResp({ ok: true, drafts: Object.values(mockDrafts) });
    }
    if (pad === '/api/owner/mail/compose/draft/get') {
      const id = String(body.localId || '');
      return jsonResp({ ok: true, draft: mockDrafts[id] || null });
    }
    if (pad === '/api/owner/mail/compose/draft/delete') {
      const id = String(body.localId || '');
      delete mockDrafts[id];
      if (id) {
        const msgId = `m-draft-${id}`;
        berichten = berichten.filter((b) => b.id !== msgId);
      }
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/compose/schedule') {
      const item = {
        id: `sch-${Date.now().toString(36)}`,
        accountId: String(body.accountId || 'g-main'),
        sendAt: Number(body.sendAt || Date.now() + 3600_000),
        status: 'scheduled',
        attempts: 0,
        lastError: '',
        sentAt: null,
        to: String(body.to || ''),
        subject: String(body.subject || ''),
        preview: String(body.plainText || '').slice(0, 120),
      };
      mockScheduled = [item, ...mockScheduled];
      return jsonResp({ ok: true, item });
    }
    if (pad === '/api/owner/mail/compose/scheduled/list') {
      return jsonResp({ ok: true, items: mockScheduled });
    }
    if (pad === '/api/owner/mail/compose/scheduled/cancel') {
      const id = String(body.id || '');
      mockScheduled = mockScheduled.filter((x) => x.id !== id);
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/cloud/vnext/bestanden') {
      const q = String(body.zoek || '').trim().toLowerCase();
      const mapId = body.mapId ? String(body.mapId) : null;
      const lijst = q
        ? cloudBestanden.filter((b) => b.naam.toLowerCase().includes(q))
        : cloudBestanden.filter((b) => (mapId ? b.mapId === mapId : true));
      const mappen = cloudMappen.filter((m) => (mapId ? m.ouderId === mapId : m.ouderId === null));
      return jsonResp({ bestanden: lijst, mappen, pad: [], volgende: null, totaal: lijst.length });
    }
    if (pad === '/api/owner/cloud/vnext/map') {
      if (String(body.actie || '') === 'nieuw') {
        const nm = {
          id: `cm-${Date.now().toString(36)}`,
          naam: String(body.naam || 'Нова тека').trim() || 'Нова тека',
          ouderId: body.ouderId ? String(body.ouderId) : null,
        };
        cloudMappen.push(nm);
        return jsonResp({ ok: true, map: nm });
      }
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/cloud/vnext/upload') {
      const act = String(body.actie || '');
      if (act === 'begin') {
        const uid = `up-${Date.now().toString(36)}`;
        cloudUploads.set(uid, {
          naam: String(body.naam || 'bijlage.pdf'),
          mime: String(body.mime || 'application/octet-stream'),
          bytes: Number(body.bytes || 0),
          mapId: body.mapId ? String(body.mapId) : null,
        });
        return jsonResp({ id: uid, stukMax: 524288 });
      }
      if (act === 'stuk') {
        return jsonResp({ ontvangen: 1 });
      }
      if (act === 'klaar') {
        const uid = String(body.id || '');
        const meta = cloudUploads.get(uid);
        const rec = {
          id: `cld-${Date.now().toString(36)}`,
          naam: meta?.naam || 'bijlage.pdf',
          soort: 'pdf',
          mime: meta?.mime || 'application/pdf',
          bytes: meta?.bytes || 1024,
          sha256: String(body.sha256 || '0000'),
          mapId: meta?.mapId || null,
          workspaceId: null,
          tags: [],
          favoriet: false,
          kind: 'file',
          aangemaaktOp: new Date().toISOString(),
          bijgewerktOp: new Date().toISOString(),
          geopendOp: null,
          verwijderdOp: null,
          versies: 1,
          bron: 'eigen',
        };
        cloudBestanden.unshift(rec);
        return jsonResp({ bestand: rec });
      }
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/cloud/vnext/download') {
      const item = cloudBestanden.find((b) => b.id === String(body.id || '')) || cloudBestanden[0];
      const inhoud = `Mock content for ${item.naam}`;
      return jsonResp({ ok: true, naam: item.naam, mime: item.mime, bytes: inhoud.length, sha256: item.sha256, data: utf8ToBase64(inhoud) });
    }
    if (pad === '/api/owner/cloud/vnext/integraties') {
      return jsonResp({
        google: {
          gekoppeld: true,
          accounts: [
            { id: 'g-main', email: 'tarasevych.pavlo@gmail.com', actief: true, status: 'connected' },
            { id: 'g-work', email: 'tarasevych.work@gmail.com', actief: true, status: 'connected' },
          ],
        },
        photos: { gekoppeld: true },
        m4: {
          stagingAan: true,
          aanbieders: [
            { id: 'onedrive', sleutelsAanwezig: true, accounts: [{ id: 'od-1', label: 'pavlo@tarasevych.com', status: 'connected' }] },
            { id: 'dropbox', sleutelsAanwezig: false, accounts: [] },
            { id: 'pcloud', sleutelsAanwezig: false, accounts: [] },
          ],
        },
        webdav: { koppelingen: [] },
        zoekIndex: { cloud: true, drive: true },
      });
    }
    if (pad === '/api/owner/cloud/google-suite/drive/browse') {
      const q = String(body.query || '').trim().toLowerCase();
      const files = q ? driveFiles.filter((f) => f.name.toLowerCase().includes(q)) : driveFiles;
      return jsonResp({ source: 'live_on_demand', persisted: false, syncStarted: false, folderId: 'root', query: q, hasMore: false, nextPageToken: '', files });
    }
    if (pad === '/api/owner/cloud/google-suite/drive/file') {
      const f = driveFiles.find((x) => x.id === String(body.fileId || '')) || driveFiles[0];
      const inhoud = `Drive file content: ${f.name}`;
      return jsonResp({ source: 'live_on_demand', persisted: false, name: f.name, mimeType: f.mimeType, kind: 'text', sizeBytes: inhoud.length, modifiedAt: Date.now(), data: utf8ToBase64(inhoud) });
    }
    if (
      pad === '/api/owner/mail/google-suite/send' ||
      pad === '/api/owner/mail/google-suite/reply' ||
      pad === '/api/owner/mail/compose/send' ||
      pad === '/api/owner/mail/postvak/antwoord'
    ) {
      const kanSleutel = String(body.kanaalSleutel || '');
      const kanAccId = String(body.accountId || '');
      const kan =
        kanalen.find((k) => k.sleutel === kanSleutel || k.sleutel === kanAccId || k.accountId === kanAccId)
        || kanalen[0];
      const aliasEmail = String(body.fromAliasEmail || '').trim().toLowerCase();
      const aliasObj = aliasEmail ? (werkruimteStaat.verzendAliassen || []).find((a) => a.email.toLowerCase() === aliasEmail) : undefined;
      const afzEmail = aliasEmail || kan.email;
      const afzNaam =
        String(body.fromDisplayName || '').trim()
        || aliasObj?.weergaveNaam
        || (kan.accountId === 'g-work' ? 'Павло · Робота' : kan.email === 'pavlo@tarasevych.com' ? 'Pavlo Tarasevych' : 'Тарасевич Павло');
      const nieuw = maakBericht({
        id: `m-sent-${Date.now().toString(36)}`,
        threadId: String(body.threadId || ''),
        accountSleutel: kan.sleutel,
        accountId: kan.accountId,
        accountAdres: kan.email,
        merk: kan.merk,
        aanbieder: kan.dienstNaam,
        from: `${afzNaam} <${afzEmail}>`,
        to: String(body.to || body.aan || ''),
        subject: String(body.subject || body.onderwerp || 'Відповідь'),
        snippet: String(body.text || body.tekst || '').slice(0, 120),
        plainText: String(body.text || body.tekst || ''),
        receivedAt: Date.now(),
        unread: false,
        uitgaand: true,
        labelIds: ['SENT'],
      });
      berichten = [nieuw, ...berichten];
      return jsonResp({ ok: true, id: nieuw.id, message: maakDetail(nieuw) });
    }
    if (pad === '/api/owner/mail/view-preferences/load') {
      return jsonResp({ ok: true, preferences: viewPrefs });
    }
    if (pad === '/api/owner/mail/view-preferences/save') {
      viewPrefs = { ...viewPrefs, ...(body.patch || {}), updatedAt: Date.now() };
      return jsonResp({ ok: true, preferences: viewPrefs });
    }
    if (pad === '/api/owner/mail/snooze/list') {
      const records = snoozes
        .map((s) => {
          const msg = berichten.find((b) => b.id === s.messageId);
          return msg ? { ...s, message: { ...msg, attachmentTypes: msg.hasAttachments ? ['pdf'] : [], attachments: maakAttachments(msg) } } : null;
        })
        .filter(Boolean);
      return jsonResp({ ok: true, records, items: records });
    }
    if (pad === '/api/owner/mail/snooze/set') {
      const mid = String(body.messageId || '');
      const until = Number(body.until || Date.now() + D);
      const msg = berichten.find((b) => b.id === mid);
      const rec = {
        id: `snz-${mid}`,
        accountId: String(body.accountId || 'g-main'),
        messageId: mid,
        until,
        message: body.message || (msg ? { ...msg, attachmentTypes: msg.hasAttachments ? ['pdf'] : [], attachments: maakAttachments(msg) } : { id: mid }),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      if (mid) {
        snoozes = [
          ...snoozes.filter((s) => s.messageId !== mid),
          { id: rec.id, accountId: rec.accountId, messageId: mid, until, createdAt: rec.createdAt, updatedAt: rec.updatedAt },
        ];
      }
      return jsonResp({ ok: true, record: rec });
    }
    if (pad === '/api/owner/mail/snooze/cancel') {
      const mid = String(body.messageId || '');
      snoozes = snoozes.filter((s) => s.messageId !== mid);
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/google-suite/subscriptions') {
      return jsonResp({ ok: true, subscriptions });
    }
    if (pad === '/api/owner/mail/google-suite/unsubscribe') {
      const mid = String(body.messageId || '');
      subscriptions = subscriptions.filter((s) => s.messageId !== mid);
      return jsonResp({ ok: true, completed: true });
    }
    if (pad === '/api/owner/mail/notification-preferences/list') {
      return jsonResp({ ok: true, accounts: [], legacy: { minimum: 'action' } });
    }

    // Flexibele mailgroepen endpoints (REAL engine)
    if (pad === '/api/owner/mail/postvak/overzicht') {
      return jsonResp(bouwOverzichtPayload(String(body.kanaalSleutel || 'all'), String(body.groepId || '')));
    }
    if (pad === '/api/owner/mail/groepen/lijst') {
      const ov = bouwOverzichtPayload('all', '');
      return jsonResp({ ok: true, groepen: ov.groepen, kanalen: ov.kanalen });
    }
    if (pad === '/api/owner/mail/groepen/opslaan') {
      const id = String(body.id || `grp-${Date.now().toString(36)}`);
      const bestaat = groepen.find((g) => g.id === id);
      const nieuw: MailGroepDefinitie = {
        id,
        naam: String(body.naam || 'Нова група').trim() || 'Нова група',
        icoon: String(body.icoon || ''),
        kleur: String(body.kleur || '#2563eb'),
        ouderGroepId: body.ouderGroepId ? String(body.ouderGroepId) : null,
        volgorde: typeof body.volgorde === 'number' ? body.volgorde : (bestaat?.volgorde ?? groepen.length),
        actief: body.actief !== false,
        filter: (body.filter || { soort: 'groep', operator: 'ALLE', kinderen: [] }) as MailGroepFilterKnoop,
        uitgesloten: (body.uitgesloten || { afzenders: [], draden: [], berichten: [] }) as MailGroepUitsluitingen,
      };
      groepen = bestaat ? groepen.map((g) => (g.id === id ? nieuw : g)) : [...groepen, nieuw];
      return jsonResp({ ok: true, groep: nieuw });
    }
    if (pad === '/api/owner/mail/groepen/verwijderen') {
      const id = String(body.id || '');
      groepen = groepen
        .filter((g) => g.id !== id)
        .map((g) => (g.ouderGroepId === id ? { ...g, ouderGroepId: null } : g));
      return jsonResp({ ok: true, verwijderdId: id });
    }
    if (pad === '/api/owner/mail/groepen/leden') {
      const waarden = Array.isArray(body.waarden) ? body.waarden.map(String) : [];
      const meta = (body.berichtenMeta && typeof body.berichtenMeta === 'object' ? body.berichtenMeta : {}) as Record<string, MailVastgezetBerichtMeta>;
      const toeSet = new Set<string>(Array.isArray(body.toevoegenGroepIds) ? body.toevoegenGroepIds.map(String) : []);
      const verSet = new Set<string>(Array.isArray(body.verwijderenGroepIds) ? body.verwijderenGroepIds.map(String) : []);
      const zonderOuder = String(body.verwijderSubgroepenVanOuderId || '').trim();
      const plaatsVoor = String(body.plaatsVoorBerichtId || '').trim();
      const plaatsNa = String(body.plaatsNaBerichtId || '').trim();
      if (zonderOuder) {
        toeSet.add(zonderOuder);
        for (const sid of alleSubgroepIdsVan(zonderOuder)) verSet.add(sid);
      }
      groepen = groepen.map((g) => {
        if (!toeSet.has(g.id) && !verSet.has(g.id)) return g;
        return updateGroepFilter(g, (basis) => {
          const op = { ...(basis.opgenomen || {}) };
          const curB = new Set<string>(op.berichten || []);
          const curMeta: Record<string, MailVastgezetBerichtMeta> = { ...(op.berichtenMeta || {}) };
          let handmatig = Array.isArray(basis.handmatigeVolgorde) ? [...basis.handmatigeVolgorde] : [];
          if (toeSet.has(g.id)) {
            for (const v of waarden) curB.add(v);
            for (const [k, m] of Object.entries(meta)) curMeta[k] = m;
            if (plaatsVoor || plaatsNa) {
              const anker = plaatsVoor || plaatsNa;
              const teVerplaatsen = waarden.filter(Boolean);
              const baseOrder = handmatig.length
                ? handmatig.filter((x) => !teVerplaatsen.includes(x))
                : [...curB].filter((x) => !teVerplaatsen.includes(x));
              const idx = baseOrder.indexOf(anker);
              if (idx >= 0) {
                baseOrder.splice(plaatsVoor ? idx : idx + 1, 0, ...teVerplaatsen);
              } else {
                baseOrder.push(...teVerplaatsen);
              }
              handmatig = baseOrder;
            }
          }
          if (verSet.has(g.id)) {
            for (const v of waarden) {
              curB.delete(v);
              handmatig = handmatig.filter((x) => x !== v);
            }
          }
          op.berichten = [...curB];
          if (Object.keys(curMeta).length) op.berichtenMeta = curMeta;
          const next: Extract<MailGroepFilterKnoop, { soort: 'groep' }> = { ...basis, opgenomen: op };
          if (handmatig.length) next.handmatigeVolgorde = handmatig;
          else delete next.handmatigeVolgorde;
          return next;
        });
      });
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/groepen/uitsluiten') {
      const id = String(body.groepId || '');
      const bId = String(body.berichtId || '');
      groepen = groepen.map((g) =>
        g.id === id
          ? {
              ...g,
              uitgesloten: {
                ...g.uitgesloten,
                berichten: [...new Set([...g.uitgesloten.berichten, bId].filter(Boolean))],
              },
            }
          : g,
      );
      return jsonResp({ ok: true });
    }
    if (pad === '/api/owner/mail/groepen/vluchtplan') {
      const modus = (body.modus || 'verborgen_bcc') as MailVerzendingModus;
      const ontvangers = (Array.isArray(body.ontvangers) ? body.ontvangers : []) as GroepOntvangerDoel[];
      const vasteKanaal = String(body.vasteAfzenderKanaalSleutel || '');
      const plan = berekenGroepsverzendingVluchtplan({
        ontvangers,
        modus,
        kanalen,
        vasteAfzenderKanaalSleutel: vasteKanaal || undefined,
      });
      return jsonResp({ ok: true, ontvangersAantal: ontvangers.length, vluchtplan: plan });
    }
    if (pad === '/api/owner/mail/groepen/verzenden') {
      const bewaarDraadOnderwerp = body.bewaarDraadOnderwerp === true;
      const ondPerEmail = (body.onderwerpPerEmail && typeof body.onderwerpPerEmail === 'object' ? body.onderwerpPerEmail : {}) as Record<string, string>;
      const draadPerEmail = (body.draadIdPerEmail && typeof body.draadIdPerEmail === 'object' ? body.draadIdPerEmail : {}) as Record<string, string>;
      const rolPerEmail = (body.rolPerEmail && typeof body.rolPerEmail === 'object' ? body.rolPerEmail : {}) as Record<string, string>;
      const eersteDraadOnd = Object.values(ondPerEmail).find(Boolean) || '';
      const effOnderwerp = String(body.onderwerp || '').trim() || (bewaarDraadOnderwerp ? eersteDraadOnd : '') || 'Відповідь';
      const kaart = {
        id: `send-${Date.now().toString(36)}`,
        groepId: String(body.groepId || ''),
        onderwerp: effOnderwerp,
        modus: String(body.modus || 'verborgen_bcc'),
        status: 'voltooid',
        totaal: Array.isArray(body.ontvangers) ? body.ontvangers.length : 0,
        verzonden: Array.isArray(body.ontvangers) ? body.ontvangers.length : 0,
        mislukt: 0,
        overgeslagen: 0,
        aangemaaktOp: Date.now(),
      };
      verzendingen = [kaart, ...verzendingen];
      const ontvLijst = (Array.isArray(body.ontvangers) ? body.ontvangers : []) as Array<{ email?: string }>;
      const toEmails = ontvLijst.filter((o) => {
        const em = String(o.email || '').toLowerCase();
        return !rolPerEmail[em] || rolPerEmail[em] === 'to';
      }).map((o) => o.email).filter(Boolean);
      const ccEmails = ontvLijst.filter((o) => rolPerEmail[String(o.email || '').toLowerCase()] === 'cc').map((o) => o.email).filter(Boolean);
      const bccEmails = ontvLijst.filter((o) => rolPerEmail[String(o.email || '').toLowerCase()] === 'bcc').map((o) => o.email).filter(Boolean);
      const toStr = (toEmails.length ? toEmails : ontvLijst.map((o) => o.email).filter(Boolean)).slice(0, 8).join(', ');
      if (effOnderwerp || body.tekst) {
        const kanSleutel = String(body.vasteAfzenderKanaalSleutel || '');
        const kan = kanalen.find((k) => k.sleutel === kanSleutel || k.accountId === kanSleutel) || kanalen[0];
        const aliasEmail = String(body.fromAliasEmail || '').trim().toLowerCase();
        const aliasObj = aliasEmail ? (werkruimteStaat.verzendAliassen || []).find((a) => a.email.toLowerCase() === aliasEmail) : undefined;
        const afzEmail = aliasEmail || kan.email;
        const afzNaam =
          String(body.fromDisplayName || '').trim()
          || aliasObj?.weergaveNaam
          || (kan.accountId === 'g-work' ? 'Павло · Робота' : kan.email === 'pavlo@tarasevych.com' ? 'Pavlo Tarasevych' : 'Тарасевич Павло');
        const eersteEmail = String(ontvLijst[0]?.email || '').toLowerCase();
        const nieuwSent = maakBericht({
          id: `m-grp-${Date.now().toString(36)}`,
          threadId: (bewaarDraadOnderwerp && draadPerEmail[eersteEmail]) || undefined,
          accountSleutel: kan.sleutel,
          accountId: kan.accountId,
          accountAdres: kan.email,
          merk: kan.merk,
          aanbieder: kan.dienstNaam,
          from: `${afzNaam} <${afzEmail}>`,
          to: toStr,
          cc: ccEmails.join(', '),
          subject: effOnderwerp,
          snippet: String(body.tekst || '').slice(0, 120),
          plainText: String(body.tekst || ''),
          receivedAt: Date.now(),
          unread: false,
          uitgaand: true,
          labelIds: ['SENT'],
        });
        nieuwSent.bcc = bccEmails.join(', ');
        berichten = [nieuwSent, ...berichten];
      }
      return jsonResp({ ok: true, verzending: kaart });
    }
    if (pad === '/api/owner/mail/groepen/werkruimte-staat/laden') {
      return jsonResp({ ok: true, staat: werkruimteStaat });
    }
    if (pad === '/api/owner/mail/groepen/werkruimte-staat/opslaan') {
      const inkomend = normaliseerWerkruimteServerStaat(body.staat);
      werkruimteStaat = voegWerkruimteServerStaatSamen(werkruimteStaat, inkomend);
      return jsonResp({ ok: true, staat: werkruimteStaat });
    }
    if (pad === '/api/owner/mail/bruggen/notitie') {
      return jsonResp({ ok: true, id: `note-${Date.now().toString(36)}`, al: false, href: 'https://notes.tarasevych.com/' });
    }
    if (pad === '/api/owner/mail/bruggen/taak') {
      return jsonResp({ ok: true, doel: body.doel === 'afstemming' ? 'afstemming' : 'taak', id: `task-${Date.now().toString(36)}`, href: 'https://hub.tarasevych.com/tasks' });
    }
    if (pad === '/api/owner/mail/bruggen/agenda') {
      return jsonResp({ ok: true, id: `ev-${Date.now().toString(36)}`, href: 'https://calendar.tarasevych.com/' });
    }
    if (pad === '/api/owner/mail/bruggen/klantkaart') {
      return jsonResp({ ok: true, id: `cust-${Date.now().toString(36)}`, bestaand: true, href: 'https://hub.tarasevych.com/klanten' });
    }
    if (pad === '/api/owner/session/accounts') {
      return jsonResp({
        ok: true,
        accounts: [
          {
            grantId: 'gr-owner',
            user: { id: 'mock-owner', email: 'pavlo@tarasevych.com', name: 'Тарасевич Павло' },
            lastUsedAt: Date.now(),
            expiresAt: Date.now() + 86400_000,
          },
        ],
        activeId: 'mock-owner',
      });
    }

    return jsonResp({ ok: true, items: [], accounts: [], messages: [] });
  };
}
