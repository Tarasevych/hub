// SITEBOUWER-002 (Етап 2) — перевірка 11 типів полів CMS, 8 вертикалей Wix (uk/nl), ізоляції чернетки/публікації,
// CSV-ін’єкцій формул, форм Schemas v4 (13 типів полів + honeypot + CRM-міст), сховища (userId, ruimte) та маршрутів.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
// @ts-expect-error — .mjs-аудит без окремого .d.ts файлу
import { controleerTekst } from '../../scripts/hulp-vraagtekens-controle.mjs';
import type { Lade } from '../../shared/ruimte-scheiding';
import {
  CMS_VELD_SOORTEN,
  CMS_VERTICALEN,
  FORMULIER_VELD_SOORTEN_V4,
  bouwVerticalCollectieEnItems,
  controleerHoneypot,
  exporteerCmsCsv,
  exporteerCmsJson,
  exporteerInzendingenCsv,
  filterEnSorteerCmsItems,
  normaliseerCmsSleutel,
  normaliseerVeldSleutel,
  parseerCmsCsv,
  parseerCmsJson,
  renderCmsRepeaterHtml,
  renderFormulierV4Html,
  sanitiseerRijkTekst,
  standaardFormulierSchema,
  valideerCmsCollectie,
  valideerCmsItem,
  valideerFormulierInzending,
  valideerFormulierSchema,
  veiligCsvCel,
  type CmsCollectie,
  type CmsRepeaterBinding,
  type SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import { geheugenSiteBouwerCmsOpslag, pgSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import { SiteBouwerFout } from '../../backend/sitebouwer-opslag';
import {
  behandelPubliekeFormulierInzending,
  createSiteBouwerCmsRoutes,
  type CrmLeadPayload,
} from '../../backend/sitebouwer-cms-routes';

const WORTEL = process.cwd();
const parseJson = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-002');

  // 1. Усі 11 типів полів CMS: валідація, унікальність та захист від небезпечних URL/XSS
  const collectie11: CmsCollectie = {
    id: 'col-11',
    siteId: 'site-1',
    sleutel: 'alle_velden',
    naam: 'Тест 11 полів',
    omschrijving: '',
    velden: [
      { id: 'f1', sleutel: 'titel', label: 'Заголовок', soort: 'tekst', verplicht: true, uniek: true },
      { id: 'f2', sleutel: 'inhoud', label: 'Опис', soort: 'rijk_tekst' },
      { id: 'f3', sleutel: 'aantal', label: 'Кількість', soort: 'getal', min: 1, max: 100 },
      { id: 'f4', sleutel: 'prijs', label: 'Ціна', soort: 'prijs', valuta: 'EUR' },
      { id: 'f5', sleutel: 'actief', label: 'Активно', soort: 'boolean' },
      { id: 'f6', sleutel: 'datum', label: 'Дата', soort: 'datum' },
      { id: 'f7', sleutel: 'foto', label: 'Фото', soort: 'afbeelding' },
      { id: 'f8', sleutel: 'link', label: 'Посилання', soort: 'url' },
      { id: 'f9', sleutel: 'cat', label: 'Категорія', soort: 'keuze', opties: ['a', 'b'] },
      { id: 'f10', sleutel: 'auteur_ref', label: 'Автор', soort: 'referentie', doelCollectie: 'auteurs' },
      { id: 'f11', sleutel: 'tags_ref', label: 'Теги', soort: 'meervoudige_referentie', doelCollectie: 'tags' },
    ],
    rechten: { lezen: 'iedereen', aanmaken: 'eigenaar', bewerken: 'eigenaar', verwijderen: 'eigenaar' },
    versie: 1,
  };
  const colCheck = valideerCmsCollectie(collectie11);
  const geldig11 = valideerCmsItem(collectie11, {
    titel: 'Перший товар',
    inhoud: '<p>Текст</p><script>alert(1)</script><a href="javascript:alert(2)">x</a>',
    aantal: '42',
    prijs: '19,95',
    actief: 'true',
    datum: '2026-12-09',
    foto: 'https://cdn.example.com/item.webp',
    link: 'https://tarasevych.com/item',
    cat: 'a',
    auteur_ref: 'aut-1',
    tags_ref: 't1; t2',
  });
  const ongeldig11 = valideerCmsItem(
    collectie11,
    {
      titel: 'Перший товар',
      aantal: 200,
      prijs: -5,
      boolean: 'x',
      datum: 'geen-datum',
      foto: 'javascript:alert(1)',
      link: 'javascript:alert(1)',
      cat: 'onbekend',
    },
    {
      bestaandeItems: [
        {
          id: 'it-bestaand',
          collectieId: 'col-11',
          siteId: 'site-1',
          slug: 'p',
          status: 'gepubliceerd',
          waarden: { titel: 'перший товар' },
          volgorde: 1,
          versie: 1,
        },
      ],
    },
  );
  check(
    'усі 11 типів полів CMS коректно нормалізуються, очищуються від XSS і відхиляють невалідні значення/дублікати',
    CMS_VELD_SOORTEN.length === 11
      && colCheck.ok
      && geldig11.ok
      && geldig11.genormaliseerd.aantal === 42
      && geldig11.genormaliseerd.prijs === 19.95
      && geldig11.genormaliseerd.actief === true
      && !String(geldig11.genormaliseerd.inhoud).includes('<script>')
      && !String(geldig11.genormaliseerd.inhoud).includes('javascript:')
      && Array.isArray(geldig11.genormaliseerd.tags_ref)
      && (geldig11.genormaliseerd.tags_ref as string[]).length === 2
      && !ongeldig11.ok
      && ongeldig11.fouten.some((f) => f.startsWith('WAARDE_NIET_UNIEK:'))
      && ongeldig11.fouten.some((f) => f.startsWith('ONVEILIGE_AFBEELDING:'))
      && ongeldig11.fouten.some((f) => f.startsWith('ONVEILIGE_URL:'))
      && ongeldig11.fouten.some((f) => f.startsWith('ONGELDIGE_KEUZE:')),
  );

  // 2. Усі 8 вертикалей Wix у двох мовах (uk і nl)
  let verticalenOk = CMS_VERTICALEN.length === 8;
  for (const ver of CMS_VERTICALEN) {
    for (const taal of ['uk', 'nl'] as const) {
      const { collectie, items } = bouwVerticalCollectieEnItems(ver.id, 'site-vert', taal);
      if (!valideerCmsCollectie(collectie).ok || items.length < 2) verticalenOk = false;
      for (const it of items) {
        if (!valideerCmsItem(collectie, it.waarden).ok) verticalenOk = false;
      }
    }
  }
  check('усі 8 бізнес-вертикалей Wix (uk/nl) мають валідні схеми та демо-записи', verticalenOk);

  // 3. Захист CSV від ін’єкції формул і зворотний парсинг CSV / JSON
  const gevaarlijkeWaarden = ['=CMD|" /C calc"!A0', '+1+1', '-2+3', '@SUM(A1:A2)', '\t=1', '\r=1'];
  const csvSafe = gevaarlijkeWaarden.every((g) => {
    const cel = veiligCsvCel(g);
    return cel.startsWith("\"'") || cel.startsWith("'");
  });
  const { collectie: winkelCol, items: winkelItems } = bouwVerticalCollectieEnItems('winkel', 'site-csv', 'uk');
  winkelItems[0].waarden.titel = '=HYPERLINK("https://evil.test","Klik")';
  const csvUit = exporteerCmsCsv(winkelCol, winkelItems);
  const csvTerug = parseerCmsCsv(csvUit, winkelCol);
  const jsonUit = exporteerCmsJson(winkelCol, winkelItems);
  const jsonTerug = parseerCmsJson(jsonUit, winkelCol);
  check(
    'CSV-експорт блокує ін’єкції формул (=+-@\\t\\r) префіксом \', а CSV/JSON імпорт відновлює записи',
    csvSafe
      && csvUit.includes("'=HYPERLINK")
      && csvTerug.rijen.length === winkelItems.length
      && jsonTerug.rijen.length === winkelItems.length,
  );

  // 4. Ізоляція чернетки й опублікованих значень + рендерер репітера
  const opslag = geheugenSiteBouwerCmsOpslag();
  const ladeA: Lade = { userId: 'eigenaar-a', ruimte: 'prive' };
  const ladeATech: Lade = { userId: 'eigenaar-a', ruimte: 'technisch' };
  const ladeB: Lade = { userId: 'eigenaar-b', ruimte: 'prive' };

  const seeded = await opslag.zaaiVerticalCollectie(ladeA, { siteId: 'site-a', verticalId: 'winkel', taal: 'uk' });
  const pubItem = seeded.items.find((i) => i.status === 'gepubliceerd')!;
  const origPubTitel = String(pubItem.waarden.titel);
  // Редагуємо чернетку вже опублікованого запису
  const naEdit = await opslag.bewaarItem(ladeA, {
    siteId: 'site-a',
    collectieId: seeded.collectie.id,
    itemId: pubItem.id,
    verwachteVersie: pubItem.versie,
    waarden: { ...pubItem.waarden, titel: 'НОВИЙ ЧЕРНЕТКОВИЙ ЗАГОЛОВОК' },
  });
  const pubLijstVoor = filterEnSorteerCmsItems([naEdit], { alleenGepubliceerd: true, gebruikGepubliceerdeWaarden: true });
  const pubActie = await opslag.publiceerCmsItems(ladeA, {
    siteId: 'site-a',
    collectieId: seeded.collectie.id,
    itemIds: [naEdit.id],
    actie: 'publiceer',
  });
  const pubLijstNa = filterEnSorteerCmsItems(pubActie.items, { alleenGepubliceerd: true, gebruikGepubliceerdeWaarden: true });

  const binding: CmsRepeaterBinding = {
    id: 'rep-1',
    collectieSleutel: seeded.collectie.sleutel,
    titel: 'Вітрина товарів',
    indeling: 'rooster',
    kolommen: 3,
    alleenGepubliceerd: true,
    veldMapping: { titelVeld: 'titel', prijsVeld: 'prijs', afbeeldingVeld: 'afbeelding' },
  };
  const repeaterHtml = renderCmsRepeaterHtml(binding, seeded.collectie, [naEdit, ...seeded.items.filter((i) => i.id !== naEdit.id)], { taal: 'uk' });
  const repeaterTabelHtml = renderCmsRepeaterHtml({ ...binding, indeling: 'tabel' }, seeded.collectie, seeded.items, { taal: 'nl' });
  check(
    'чернетка не протікає в опублікований знімок до publiceerCmsItems, а репітер рендерить чистий HTML без <script>',
    pubLijstVoor.items[0].waarden.titel === origPubTitel
      && pubLijstNa.items[0].waarden.titel === 'НОВИЙ ЧЕРНЕТКОВИЙ ЗАГОЛОВОК'
      && repeaterHtml.includes(origPubTitel)
      && !repeaterHtml.includes('НОВИЙ ЧЕРНЕТКОВИЙ ЗАГОЛОВОК')
      && !repeaterHtml.includes('<script')
      && repeaterTabelHtml.includes('<table class="sb-cms-tabel">'),
  );

  // 5. Форми Schemas v4: усі 13 типів полів, валідація, honeypot, CRM-міст і HTML
  const volledigForm: SiteFormulierSchema = {
    ...standaardFormulierSchema('site-a', 'uk'),
    id: 'frm-13',
    sleutel: 'alle_13_velden',
    titel: 'Повна форма v4',
    velden: [
      { id: 'v1', sleutel: 'voornaam', soort: 'TEXT_INPUT', label: 'Ім’я', verplicht: true, stapId: 'stap-1', contactMapping: 'voornaam' },
      { id: 'v2', sleutel: 'achternaam', soort: 'TEXT_INPUT', label: 'Прізвище', verplicht: true, stapId: 'stap-1', contactMapping: 'achternaam' },
      { id: 'v3', sleutel: 'bericht', soort: 'TEXT_AREA', label: 'Повідомлення', verplicht: true, stapId: 'stap-2', contactMapping: 'notitie' },
      { id: 'v4', sleutel: 'email', soort: 'EMAIL', label: 'Пошта', verplicht: true, stapId: 'stap-1', contactMapping: 'email' },
      { id: 'v5', sleutel: 'tel', soort: 'PHONE', label: 'Телефон', verplicht: true, stapId: 'stap-1', contactMapping: 'telefoon' },
      { id: 'v6', sleutel: 'site', soort: 'URL', label: 'Сайт', verplicht: false, stapId: 'stap-2' },
      { id: 'v7', sleutel: 'gasten', soort: 'NUMBER', label: 'Гості', min: 1, max: 50, stapId: 'stap-2' },
      { id: 'v8', sleutel: 'score', soort: 'RATING_1_5', label: 'Оцінка', verplicht: true, stapId: 'stap-2' },
      { id: 'v9', sleutel: 'dag', soort: 'DATE', label: 'Дата', verplicht: true, stapId: 'stap-2' },
      { id: 'v10', sleutel: 'tijd', soort: 'TIME', label: 'Час', verplicht: true, stapId: 'stap-2' },
      { id: 'v11', sleutel: 'bron', soort: 'DROPDOWN', label: 'Джерело', opties: [{ waarde: 'google', label: 'Google' }], stapId: 'stap-2' },
      { id: 'v12', sleutel: 'plan', soort: 'RADIO_GROUP', label: 'План', opties: [{ waarde: 'pro', label: 'Pro' }], stapId: 'stap-2' },
      { id: 'v13', sleutel: 'interesses', soort: 'CHECKBOX_GROUP', label: 'Інтереси', verplicht: true, opties: [{ waarde: 'cms', label: 'CMS' }, { waarde: 'ai', label: 'AI' }], stapId: 'stap-2' },
      { id: 'v14', sleutel: 'gdpr', soort: 'GDPR_CONSENT', label: 'Згода', verplicht: true, stapId: 'stap-2' },
    ],
  };
  const schemaOk = FORMULIER_VELD_SOORTEN_V4.length === 13 && valideerFormulierSchema(volledigForm).ok;
  const hpBad = controleerHoneypot({ __hp_website: 'https://spam.example' });
  const inzOk = valideerFormulierInzending(volledigForm, {
    voornaam: 'Олена',
    achternaam: 'Коваль',
    bericht: 'Цікавить запуск вітрини.',
    email: 'Olena@Example.com',
    tel: '+32 470 12 34 56',
    site: 'https://tarasevych.com',
    gasten: 5,
    score: 5,
    dag: '2026-12-20',
    tijd: '14:30',
    bron: 'google',
    plan: 'pro',
    interesses: ['cms', 'ai'],
    gdpr: true,
  });
  const inzBad = valideerFormulierInzending(volledigForm, {
    voornaam: 'Bot',
    __hp_website: 'http://bot.test',
  });
  const formHtml = renderFormulierV4Html(volledigForm, { taal: 'uk', siteSlug: 'demo' });
  check(
    'форми Schemas v4 підтримують 13 типів полів, кроки, CRM contactMapping, honeypot і чистий HTML без <script>',
    schemaOk
      && !hpBad.schoon
      && inzOk.ok
      && inzOk.contact.naam === 'Олена Коваль'
      && inzOk.contact.email === 'olena@example.com'
      && inzOk.contact.telefoon === '+32 470 12 34 56'
      && inzBad.isSpam
      && !inzBad.ok
      && formHtml.includes('data-schema-versie="4"')
      && formHtml.includes('class="sb-form-stap"')
      && formHtml.includes('name="__hp_website"')
      && !formHtml.includes('<script'),
  );

  // 6. Ізоляція (userId, ruimte) та оптимістичне блокування 409 у сховищі
  const colATech = await opslag.lijstCollecties(ladeATech, 'site-a');
  const colB = await opslag.lijstCollecties(ladeB, 'site-a');
  let kreeg409 = false;
  try {
    await opslag.bewaarCollectie(ladeA, {
      siteId: 'site-a',
      collectieId: seeded.collectie.id,
      verwachteVersie: 99,
      naam: 'Застаріла спроба',
    });
  } catch (e) {
    kreeg409 = e instanceof SiteBouwerFout && e.status === 409 && e.code === 'SITEBOUWER_VEROUDERD';
  }
  check(
    'сховище суворо ізолює дані за (userId, ruimte) і повертає 409 при застарілій версії',
    colATech.length === 0 && colB.length === 0 && kreeg409,
  );

  // 7. Маршрути під прапорцем (403 VLAG_UIT), публічний прийом заявок і CRM-міст
  let vlagAan = false;
  const crmLeads: CrmLeadPayload[] = [];
  const routes = createSiteBouwerCmsRoutes({
    requireSession: async () => ({ user: { id: 'route-user', email: 'r@example.com', role: 'owner' } }),
    vlagAan: async () => vlagAan,
    opslag,
    ladeFn: async (userId) => ({ userId, ruimte: 'prive' }),
    auditFn: async () => ({ id: 'a1', seq: 1, hash: 'h1' }),
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 90, retryAfter: 0 }),
    crmLeadFn: async (p) => { crmLeads.push(p); },
  });

  const colOverzicht = routes['POST /api/owner/sitebouwer/cms/collecties/overzicht'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const resVlagUit = await colOverzicht({ event: {}, body: { siteId: 'site-r' } });

  vlagAan = true;
  const vertInstall = routes['POST /api/owner/sitebouwer/cms/vertical/installeren'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const formMaak = routes['POST /api/owner/sitebouwer/formulieren/maken'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const inzExporteer = routes['POST /api/owner/sitebouwer/formulieren/inzendingen/exporteren'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;

  const resVert = await vertInstall({ event: {}, body: { siteId: 'site-r', verticalId: 'blog', taal: 'nl' } });
  const resForm = await formMaak({
    event: {},
    body: {
      siteId: 'site-r',
      sleutel: 'contact_r',
      titel: 'Контакт для тесту',
      velden: volledigForm.velden,
      stappen: volledigForm.stappen,
    },
  });
  const formGemaakt = (parseJson(resForm.body).formulier as SiteFormulierSchema);

  const pubSpam = await behandelPubliekeFormulierInzending(
    {
      event: { headers: { 'x-forwarded-for': '203.0.113.9' } },
      body: { formulierId: formGemaakt.id, waarden: { __hp_website: 'spam-bot' } },
    },
    {
      opslag,
      rateLimitFn: async () => ({ ok: true, hits: 1, limit: 15, retryAfter: 0 }),
      auditFn: async () => ({ id: 'a2', seq: 2, hash: 'h2' }),
      crmLeadFn: async (p) => { crmLeads.push(p); },
    },
  );
  const pubOk = await behandelPubliekeFormulierInzending(
    {
      event: { headers: { 'x-forwarded-for': '203.0.113.10' } },
      body: {
        formulierId: formGemaakt.id,
        bronPad: '/contact',
        waarden: {
          voornaam: '=Марія',
          achternaam: 'Савченко',
          bericht: 'Потрібен консультаційний дзвінок.',
          email: 'maria@example.com',
          tel: '+380671112233',
          score: 5,
          dag: '2026-12-22',
          tijd: '11:00',
          interesses: ['cms'],
          gdpr: true,
        },
      },
    },
    {
      opslag,
      rateLimitFn: async () => ({ ok: true, hits: 1, limit: 15, retryAfter: 0 }),
      auditFn: async () => ({ id: 'a2', seq: 2, hash: 'h2' }),
      crmLeadFn: async (p) => { crmLeads.push(p); },
    },
  );
  const resCsvInz = await inzExporteer({ event: {}, body: { siteId: 'site-r', formulierId: formGemaakt.id } });
  const csvInzInhoud = String(parseJson(resCsvInz.body).inhoud || '');
  const directeInzCsv = exporteerInzendingenCsv(formGemaakt, []);
  check(
    'маршрути блокують вимкнений прапорець (403 VLAG_UIT), інсталюють вертикаль, відхиляють honeypot, створюють лід CRM і екранують CSV',
    resVlagUit.statusCode === 403
      && parseJson(resVlagUit.body).error === 'VLAG_UIT'
      && resVert.statusCode === 200
      && resForm.statusCode === 200
      && pubSpam.statusCode === 400
      && parseJson(pubSpam.body).error === 'HONEYPOT_GETRIGGERD'
      && pubOk.statusCode === 200
      && crmLeads.length === 1
      && crmLeads[0].contact.email === 'maria@example.com'
      && csvInzInhoud.includes("'=Марія")
      && directeInzCsv.startsWith('id,status,'),
  );

  // 8. Мовний закон, чистота shared/react, заборона прямих імпортів vlaggen і перевірка (?)
  const ruRe = new RegExp('[\\u0401\\u0451\\u042A\\u044A\\u042B\\u044B\\u042D\\u044D]');
  const bestanden7 = [
    'migrations/0371_sitebouwer_cms_en_formulieren.sql',
    'shared/sitebouwer-cms.ts',
    'backend/sitebouwer-cms-opslag.ts',
    'backend/sitebouwer-cms-routes.ts',
    'src/sitebouwer/BouwerCmsPaneel.tsx',
    'src/sitebouwer/BouwerFormulierenPaneel.tsx',
    'tests/eenheid/sitebouwer-002.test.ts',
  ];
  const vuil = bestanden7.filter((rel) => ruRe.test(readFileSync(join(WORTEL, rel), 'utf8')));
  const sharedBron = readFileSync(join(WORTEL, 'shared/sitebouwer-cms.ts'), 'utf8');
  const opslagBron = readFileSync(join(WORTEL, 'backend/sitebouwer-cms-opslag.ts'), 'utf8');
  const routesBron = readFileSync(join(WORTEL, 'backend/sitebouwer-cms-routes.ts'), 'utf8');
  const cmsTsx = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerCmsPaneel.tsx'), 'utf8');
  const formTsx = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerFormulierenPaneel.tsx'), 'utf8');

  const vraagFouten = [...controleerTekst(cmsTsx), ...controleerTekst(formTsx)];
  const pureChecks = [sharedBron, cmsTsx, formTsx].every(
    (s) => !s.includes("from 'node:") && !s.includes('from "node:') && !s.includes('.at(') && !s.includes('.replaceAll('),
  );
  const geenVlagImport = !opslagBron.includes('./vlaggen') && !routesBron.includes('./vlaggen');

  check(
    'усі 7 файлів дотримуються мовного закону, чистоти shared/client, без прямого імпорту vlaggen і без зауважень (?)',
    vuil.length === 0 && pureChecks && geenVlagImport && vraagFouten.length === 0,
    vuil.join(','),
  );

  // 9. Регресійні перевірки: XSS-обхідні вектори, транслітерація ключів, concept-фільтр у lijstItems, імпорт статусів, 0-версія, UUID-захист PG
  const xss1 = sanitiseerRijkTekst('<img src=x/onerror=alert(1)><svg onload=alert(2)><scr<script>ipt>alert(3)</script>');
  const xss2 = sanitiseerRijkTekst('<a href=javascript:alert(1)>a</a><a href="java&#x09;script:alert(2)">b</a><img src="data:image/svg+xml;base64,PHN2Zz4=">');
  const sleutelUk1 = normaliseerVeldSleutel('Ціна товару', 'veld_1');
  const sleutelUk2 = normaliseerVeldSleutel('Назва послуги', 'veld_2');
  const sleutelLeeg = normaliseerVeldSleutel('!!!', 'veld_fallback');
  const cmsSleutelUk = normaliseerCmsSleutel('Команда', 'col');

  const conceptLijst = await opslag.lijstItems(ladeA, {
    siteId: 'site-a',
    collectieId: seeded.collectie.id,
    status: 'concept',
  });
  const conceptAlleenPubFalse = renderCmsRepeaterHtml(
    { ...binding, alleenGepubliceerd: false },
    seeded.collectie,
    conceptLijst.items,
    { taal: 'uk', thema: { ...{ merkId: 'm', naam: 'n', primair: 'red;position:fixed', secundair: '#000', achtergrond: '#fff', oppervlak: '#fff', tekst: '#000', gedempt: '#666', rand: '#ddd', kopLettertype: 'sans-serif', tekstLettertype: 'sans-serif', straalPx: 8, schaduw: 'geen' } } },
  );

  const importRoute = routes['POST /api/owner/sitebouwer/cms/items/importeren'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const colMaakRoute = routes['POST /api/owner/sitebouwer/cms/collecties/maken'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const colBewaarRoute = routes['POST /api/owner/sitebouwer/cms/collecties/bewaren'][0] as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;

  const colVoorImport = parseJson((await colMaakRoute({
    event: {},
    body: { siteId: 'site-imp', sleutel: 'imp_test', naam: 'Імпорт', velden: [{ id: 'f1', sleutel: 'titel', label: 'Назва', soort: 'tekst', verplicht: true }] },
  })).body).collectie as CmsCollectie;

  const vers0Res = await colBewaarRoute({
    event: {},
    body: { siteId: 'site-imp', collectieId: colVoorImport.id, verwachteVersie: 0, naam: 'Обхід' },
  });
  const impCsvRes = await importRoute({
    event: {},
    body: {
      siteId: 'site-imp',
      collectieId: colVoorImport.id,
      formaat: 'csv',
      inhoud: 'slug,status,titel\nitem-pub,gepubliceerd,Живий\nitem-con,concept,Чернетка\n',
    },
  });
  const impItems = (parseJson(impCsvRes.body).items as Array<{ status: string }>) || [];
  const pgBadUuid = await pgSiteBouwerCmsOpslag.noteerPubliekeInzending({
    formulierId: 'not-a-uuid',
    waarden: { voornaam: 'Тест' },
  });
  const fakeDatumCheck = valideerCmsItem(collectie11, { titel: 'Дата-тест', datum: 'abc 1' });
  const badPatroonCheck = valideerFormulierSchema({
    ...standaardFormulierSchema('site-a', 'uk'),
    velden: [{ id: 'p1', sleutel: 'code', soort: 'TEXT_INPUT', label: 'Код', patroon: '[unclosed' }],
  });

  check(
    'регресійні перевірки: XSS-очищення, транслітерація, lijstItems(concept), збереження статусу імпорту, версія 0 і невалідний UUID для PG',
    !xss1.toLowerCase().includes('onerror')
      && !xss1.toLowerCase().includes('<svg')
      && !xss1.toLowerCase().includes('<script')
      && !xss2.toLowerCase().includes('javascript:')
      && !xss2.toLowerCase().includes('data:image/svg+xml')
      && sleutelUk1 === 'tsina_tovaru'
      && sleutelUk2 === 'nazva_posluhy'
      && sleutelLeeg === 'veld_fallback'
      && cmsSleutelUk === 'komanda'
      && conceptLijst.items.length === 1
      && conceptLijst.items[0].status === 'concept'
      && conceptAlleenPubFalse.includes('sb-cms-kaart')
      && !conceptAlleenPubFalse.includes('position:fixed')
      && vers0Res.statusCode === 409
      && impItems.length === 2
      && impItems.some((x) => x.status === 'gepubliceerd')
      && impItems.some((x) => x.status === 'concept')
      && !pgBadUuid.ok
      && pgBadUuid.status === 404
      && !fakeDatumCheck.ok
      && !badPatroonCheck.ok,
  );

  return einde();
}
