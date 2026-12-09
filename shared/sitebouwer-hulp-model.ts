// HULPFORM-001 — чиста двомовна модель міні-довідки, карток підказок і звернень зворотного зв’язку SiteBouwer.
// Pure browser- en serverveilige module (geen node:*, geen DOM, geen vlaggen-import).
import type { BouwerTaal } from './sitebouwer-model';

export const SITEBOUWER_HULP_VLAG = 'sitebouwer-hulp-v1';

export type HulpVraagStatus = 'nieuw' | 'gelezen' | 'beantwoord' | 'afgehandeld' | 'spam';
export type HulpCrmStatus = 'gekoppeld' | 'kluis_gesloten' | 'overgeslagen' | 'fout' | 'niet_geprobeerd';
export type HulpOnderwerpCategorie = 'publicatie' | 'domein' | 'formulieren' | 'crm' | 'algemeen';

export interface HulpKaartItem {
  id: string;
  categorie: HulpOnderwerpCategorie;
  titel: { uk: string; nl: string };
  samenvatting: { uk: string; nl: string };
  stappen: { uk: readonly string[]; nl: readonly string[] };
  sleutelwoorden: readonly string[];
  actieLabel?: { uk: string; nl: string };
  actieRoute?: string;
}

export interface SiteBouwerHulpVraag {
  id: string;
  siteId: string | null;
  klantId: string;
  klantHref: string;
  afzenderNaam: string;
  afzenderEmail: string;
  onderwerp: string;
  vraagTekst: string;
  aiAntwoord: string;
  status: HulpVraagStatus;
  crmStatus: HulpCrmStatus;
  meldingEventId: string;
  meldingHref: string;
  bronPad: string;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface HulpInzendingInvoer {
  siteId?: string;
  siteSlug?: string;
  afzenderNaam: string;
  afzenderEmail: string;
  onderwerp: string;
  vraagTekst: string;
  bronPad?: string;
  honeypot?: string;
}

export const SITEBOUWER_HULP_CATEGORIEEN: ReadonlyArray<{
  id: HulpOnderwerpCategorie | 'alle';
  uk: string;
  nl: string;
}> = [
  { id: 'alle', uk: 'Усі теми', nl: 'Alle onderwerpen' },
  { id: 'publicatie', uk: 'Публікація й помилки', nl: 'Publicatie & fouten' },
  { id: 'domein', uk: 'Домен і 301', nl: 'Domein & 301' },
  { id: 'formulieren', uk: 'Форми v4', nl: 'Formulieren v4' },
  { id: 'crm', uk: 'CRM, Пошта та сповіщення', nl: 'CRM, Post & meldingen' },
  { id: 'algemeen', uk: 'Загальні поради', nl: 'Algemeen' },
];

export const SITEBOUWER_HULP_KAARTEN: readonly HulpKaartItem[] = [
  {
    id: 'publicatie-en-meldingen',
    categorie: 'publicatie',
    titel: {
      uk: 'Публікація сайту на /s/<slug> і перевірка помилок',
      nl: 'Site publiceren op /s/<slug> en fouten controleren',
    },
    samenvatting: {
      uk: 'Після натискання «Опублікувати» створюється незмінна ревізія вітрини. Якщо перевірка не пройшла, подія одразу з’являється в Центрі сповіщень.',
      nl: 'Na «Publiceren» wordt een vaste etalagerevisie vastgelegd. Faalt de controle of publicatie, dan verschijnt de melding meteen in het Meldingencentrum.',
    },
    stappen: {
      uk: [
        'Перевірте обов’язкову головну сторінку та підказки панелі «Аудит» (WCAG і контраст).',
        'Натисніть «Опублікувати» у верхній панелі студії або в живому редакторі сайту.',
        'У разі відмови відкрийте Центр сповіщень, щоб побачити причину та код помилки.',
      ],
      nl: [
        'Controleer of de startpagina bestaat en bekijk de meldingen in «Controle» (WCAG en contrast).',
        'Klik op «Publiceren» in de bovenbalk van de studio of de live site-editor.',
        'Open bij een fout het Meldingencentrum om de precieze oorzaak en foutcode te bekijken.',
      ],
    },
    sleutelwoorden: ['публікація', 'опублікувати', 'помилка', 'ревізія', 'slug', 'publiceren', 'fout', 'revisie', 'preview'],
    actieLabel: { uk: 'Відкрити Центр сповіщень', nl: 'Meldingencentrum openen' },
    actieRoute: '/melding',
  },
  {
    id: 'formulieren-v4-crm-brug',
    categorie: 'formulieren',
    titel: {
      uk: 'Форми v4 та миттєве створення картки клієнта в CRM',
      nl: 'Formulieren v4 en directe koppeling met een CRM-klantkaart',
    },
    samenvatting: {
      uk: 'Кожна заявка з форми вітрини або міні-довідки автоматично знаходить чи створює картку клієнта в CRM та записує сповіщення.',
      nl: 'Elke etalage-inzending of mini-helpvraag zoekt of maakt meteen een CRM-klantkaart aan en plaatst een melding in het Meldingencentrum.',
    },
    stappen: {
      uk: [
        'У налаштуваннях форми v4 залиште активним перемикач «Автоматично створювати лід у CRM».',
        'Переконайтеся, що у формі є поля з прив’язкою CRM (ім’я та ел. пошта).',
        'Якщо сховище ключів (Sleutelkluis) зачинене під час заявки, відкрийте його й натисніть «Синхронізувати з CRM» у переліку заявок.',
      ],
      nl: [
        'Laat in de formulierinstellingen «Automatisch doorsturen naar CRM» ingeschakeld.',
        'Zorg voor velden met CRM-koppeling (naam en e-mailadres).',
        'Als de Sleutelkluis gesloten was bij binnenkomst, ontgrendel die dan en klik op «Synchroniseer met CRM» bij de aanvraag.',
      ],
    },
    sleutelwoorden: ['форма', 'заявка', 'лід', 'crm', 'картка', 'клієнт', 'sleutelkluis', 'formulier', 'inzending', 'klantkaart'],
    actieLabel: { uk: 'Перейти до CRM клієнтів', nl: 'Naar CRM-klanten' },
    actieRoute: '/klanten',
  },
  {
    id: 'mail-en-crm-eenklik',
    categorie: 'crm',
    titel: {
      uk: 'Зв’язок Пошта ↔ CRM в один клік',
      nl: 'Verbinding Post ↔ CRM in één klik',
    },
    samenvatting: {
      uk: 'Коли у Пошті відкрито лист від клієнта, чия адреса вже є в CRM або надійшла з форми SiteBouwer, одразу показується перехід на його досьє.',
      nl: 'Wanneer u in Post een bericht opent van een klant uit CRM of van een SiteBouwer-formulier, verschijnt meteen de directe link naar zijn klantdossier.',
    },
    stappen: {
      uk: [
        'Відкрийте лист від клієнта в Пошті та розгорніть бічну панель контексту.',
        'Натисніть готове посилання «Відкрити картку клієнта» або кнопку «Картка клієнта».',
        'У 360°-досьє CRM переглядайте пов’язані листи та заявки із SiteBouwer.',
      ],
      nl: [
        'Open het bericht van de klant in Post en bekijk het zijpaneel.',
        'Klik op de directe link «Klantkaart openen» of op de knop «Klantkaart».',
        'In het 360°-klantdossier ziet u meteen alle gekoppelde berichten en SiteBouwer-inzendingen.',
      ],
    },
    sleutelwoorden: ['пошта', 'лист', 'відправник', 'досьє', 'post', 'mail', 'afzender', 'dossier', 'crm'],
    actieLabel: { uk: 'Відкрити Пошту', nl: 'Post openen' },
    actieRoute: '/mail',
  },
  {
    id: 'domein-en-redirects',
    categorie: 'domein',
    titel: {
      uk: 'Власний домен, SEO та перенаправлення 301/302',
      nl: 'Eigen domein, SEO en 301/302-omleidingen',
    },
    samenvatting: {
      uk: 'Прив’яжіть власний домен у панелі «SEO · Домен · 301», налаштуйте метатеги й безпечні перенаправлення старих адрес.',
      nl: 'Koppel een eigen domein via «SEO · Domein · 301», stel metagegevens in en richt veilige omleidingen in voor oude paden.',
    },
    stappen: {
      uk: [
        'Перевірте CNAME або A-запис домену перед перемиканням у стан «Активний».',
        'Запустіть SEO-оптимізатор для перевірки заголовків, описів і Open Graph.',
        'Додайте правила 301/302 для перенесених сторінок без циклічних переадресацій.',
      ],
      nl: [
        'Controleer uw CNAME- of A-record voordat u het domein op «Actief» zet.',
        'Gebruik de SEO-optimalisator voor titels, beschrijvingen en Open Graph.',
        'Voeg 301/302-regels toe voor verplaatste pagina’s zonder omleidingslussen.',
      ],
    },
    sleutelwoorden: ['домен', 'seo', '301', '302', 'dns', 'redirect', 'domein', 'omleiding'],
  },
  {
    id: 'live-host-editor',
    categorie: 'algemeen',
    titel: {
      uk: 'Живий редактор головного сайту Mijn Ruimte',
      nl: 'Live editor van de hoofdsite Mijn Ruimte',
    },
    samenvatting: {
      uk: 'Редагуйте секції й стилі наживо у чернетці, переглядайте зміни та публікуйте їх окремим кроком з історією відкату.',
      nl: 'Bewerk secties en stijlen live in concept, bekijk wijzigingen en publiceer ze als aparte stap met herstelgeschiedenis.',
    },
    stappen: {
      uk: [
        'У меню вітрини оберіть «Редагувати наш сайт наживо».',
        'Збережіть чернетку й натисніть «Опублікувати», щоб оновити шар для відвідувачів.',
        'У разі потреби відновіть попередню ревізію в один клік.',
      ],
      nl: [
        'Kies in het sitesoverzicht «Onze site live bewerken».',
        'Sla het concept op en klik op «Publiceren» om de live laag bij te werken.',
        'Herstel desgewenst een eerdere revisie in één klik.',
      ],
    },
    sleutelwoorden: ['живий', 'редактор', 'тема', 'колір', 'шрифт', 'live', 'editor', 'thema', 'revisie'],
  },
];

export function zoekHulpKaarten(
  zoek: string,
  categorie: HulpOnderwerpCategorie | 'alle' = 'alle',
): HulpKaartItem[] {
  const q = String(zoek || '').trim().toLowerCase();
  return SITEBOUWER_HULP_KAARTEN.filter((kaart) => {
    if (categorie !== 'alle' && kaart.categorie !== categorie) return false;
    if (!q) return true;
    const tekst = [
      kaart.titel.uk,
      kaart.titel.nl,
      kaart.samenvatting.uk,
      kaart.samenvatting.nl,
      ...kaart.stappen.uk,
      ...kaart.stappen.nl,
      ...kaart.sleutelwoorden,
    ]
      .join(' ')
      .toLowerCase();
    return tekst.includes(q);
  });
}

export function genereerHulpAntwoord(
  onderwerp: string,
  vraagTekst: string,
  taal: BouwerTaal = 'uk',
): string {
  const zoek = `${onderwerp} ${vraagTekst}`.toLowerCase();
  let beste: HulpKaartItem | null = null;
  let besteScore = 0;

  for (const kaart of SITEBOUWER_HULP_KAARTEN) {
    let score = 0;
    for (const woord of kaart.sleutelwoorden) {
      if (zoek.includes(woord)) score += 1;
    }
    if (score > besteScore) {
      besteScore = score;
      beste = kaart;
    }
  }

  if (beste) {
    const stappen = beste.stappen[taal].map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    return taal === 'uk'
      ? `${beste.titel.uk}: ${beste.samenvatting.uk}\n${stappen}`
      : `${beste.titel.nl}: ${beste.samenvatting.nl}\n${stappen}`;
  }

  return taal === 'uk'
    ? 'Дякуємо за звернення! Запит зафіксовано у списку міні-довідки, передано до CRM і Центру сповіщень.'
    : 'Bedankt voor uw bericht! Uw vraag is opgeslagen in de mini-help en gekoppeld aan CRM en het Meldingencentrum.';
}

export function klantHrefVoor(klantId?: string | null): string {
  const schoon = typeof klantId === 'string' ? klantId.trim() : '';
  return schoon ? `/klanten?klant=${encodeURIComponent(schoon)}` : '/klanten';
}

export function meldingHrefVoor(eventId?: string | null): string {
  const schoon = typeof eventId === 'string' ? eventId.trim() : '';
  return schoon ? `/melding?gebeurtenis=${encodeURIComponent(schoon)}` : '/melding';
}

const schoonTekst = (v: unknown, max: number): string =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function valideerHulpVraagInvoer(invoer: Record<string, unknown>):
  | {
      ok: true;
      genormaliseerd: {
        afzenderNaam: string;
        afzenderEmail: string;
        onderwerp: string;
        vraagTekst: string;
        bronPad: string;
      };
    }
  | { ok: false; isSpam?: boolean; fouten: string[] } {
  const honeypot = schoonTekst(invoer.honeypot ?? invoer.__hp_website, 120);
  if (honeypot) {
    return { ok: false, isSpam: true, fouten: ['HONEYPOT_GETRIGGERD'] };
  }

  const fouten: string[] = [];
  const afzenderEmail = schoonTekst(invoer.afzenderEmail ?? invoer.email, 254).toLowerCase();
  const afzenderNaam = schoonTekst(invoer.afzenderNaam ?? invoer.naam, 180) || (afzenderEmail ? afzenderEmail.split('@')[0] : '');
  const onderwerp = schoonTekst(invoer.onderwerp, 240);
  const vraagTekst = schoonTekst(invoer.vraagTekst ?? invoer.vraag ?? invoer.bericht, 6000);
  const bronPad = schoonTekst(invoer.bronPad, 240) || '/';

  if (!afzenderNaam) fouten.push('NAAM_VEREIST');
  if (!afzenderEmail || !EMAIL_RE.test(afzenderEmail)) fouten.push('EMAIL_ONGELDIG');
  if (!onderwerp) fouten.push('ONDERWERP_VEREIST');
  if (!vraagTekst) fouten.push('VRAAG_VEREIST');

  if (fouten.length > 0) return { ok: false, fouten };
  return {
    ok: true,
    genormaliseerd: {
      afzenderNaam,
      afzenderEmail,
      onderwerp,
      vraagTekst,
      bronPad,
    },
  };
}
