// Модульні та навантажувальні випробування ядра гнучкого групування пошти, лімітів провайдерів
// і персоналізованого планування відповідей (MAILGROEP-001).
// Eenheidstests en schaalmeting (10 000 dealers) voor shared/mail-groepering.ts en shared/mail-aanbieder-grenzen.ts.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  berekenGroepsverzendingVluchtplan,
  bepaalAanbiederSoort,
  kanaalStatusTekst,
  MAIL_AANBIEDER_GRENZEN,
  OPEN_CC_VEILIGE_GRENS,
  type GroepOntvangerDoel,
  type MailKanaalPaspoort,
} from '../../shared/mail-aanbieder-grenzen';
import {
  berekenGroepLidmaatschap,
  normaliseerRfcBerichtId,
  ontdubbelInkomendeBerichten,
  pastBerichtBijMapBron,
  valideerEnCompileerVeiligeRegex,
  valideerGroepBoomGeenCyclus,
  vanOudeMailFilterRegel,
  verzamelVoorouderGroepIds,
  vouwGroepsverzendingenSamen,
  vulPersoonlijkSjabloonIn,
  type MailBerichtVoorGroep,
  type MailGroepDefinitie,
} from '../../shared/mail-groepering';
import { kiesImapMapUitList } from '../../backend/mail-imap-lezen';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('mailgroep-001-kern');

  // 1. Паспорти всіх провайдерів і розрізнення особистих та корпоративних акаунтів
  check(
    '1. bepaalAanbiederSoort розрізняє gmail_gratis, google_workspace, outlook_persoonlijk, microsoft_365, icloud, yahoo, ukrnet, iua, fastmail',
    bepaalAanbiederSoort({ soort: 'google', email: 'test@gmail.com' }) === 'gmail_gratis'
      && bepaalAanbiederSoort({ soort: 'google', email: 'pavlo@tarasevych.com' }) === 'google_workspace'
      && bepaalAanbiederSoort({ soort: 'microsoft', email: 'user@outlook.com' }) === 'outlook_persoonlijk'
      && bepaalAanbiederSoort({ soort: 'microsoft', email: 'sales@tarasevych.com' }) === 'microsoft_365'
      && bepaalAanbiederSoort({ soort: 'imap', aanbieder: 'ukrnet', email: 'a@ukr.net' }) === 'ukrnet'
      && bepaalAanbiederSoort({ soort: 'imap', aanbieder: 'icloud', email: 'a@icloud.com' }) === 'icloud'
      && bepaalAanbiederSoort({ soort: 'imap', aanbieder: 'yahoo', email: 'a@yahoo.com' }) === 'yahoo'
      && bepaalAanbiederSoort({ soort: 'imap', aanbieder: 'iua', email: 'a@i.ua' }) === 'iua'
      && bepaalAanbiederSoort({ soort: 'imap', aanbieder: 'fastmail', email: 'a@fastmail.com' }) === 'fastmail',
  );
  check(
    '2. Усі ліміти провайдерів відповідають задокументованим обмеженням (Ukr.net=150/доба, Gmail=500/доба, MS365=10000/доба@30/хв)',
    MAIL_AANBIEDER_GRENZEN.ukrnet.maxOntvangersPerDag === 150
      && MAIL_AANBIEDER_GRENZEN.gmail_gratis.maxOntvangersPerDag === 500
      && MAIL_AANBIEDER_GRENZEN.microsoft_365.maxOntvangersPerDag === 10_000
      && MAIL_AANBIEDER_GRENZEN.microsoft_365.maxBerichtenPerMinuut === 30
      && MAIL_AANBIEDER_GRENZEN.yahoo.maxOntvangersPerBericht === 100,
  );

  // 2. Безпечний regex (ReDoS-захист)
  const goedRegex = valideerEnCompileerVeiligeRegex('^(рахунок|invoice)-\\d{4}');
  const slechtRegex1 = valideerEnCompileerVeiligeRegex('(a+)+$');
  const slechtRegex2 = valideerEnCompileerVeiligeRegex('([a-z]+|b)*c');
  const slechtRegex3 = valideerEnCompileerVeiligeRegex('(foo)\\1');
  check(
    '3. ReDoS-валідатор приймає робочий regex і блокує вкладені квантифікатори / зворотні посилання',
    goedRegex.ok && !slechtRegex1.ok && !slechtRegex2.ok && !slechtRegex3.ok,
  );

  // 3. Дерево груп довільної глибини + захист від циклів
  const boomMetCyclus: MailGroepDefinitie[] = [
    { id: 'g1', naam: 'A', kleur: '#111', ouderGroepId: 'g2', volgorde: 1, actief: true, filter: { soort: 'groep', operator: 'ALLE', kinderen: [] }, uitgesloten: { afzenders: [], draden: [], berichten: [] } },
    { id: 'g2', naam: 'B', kleur: '#222', ouderGroepId: 'g1', volgorde: 2, actief: true, filter: { soort: 'groep', operator: 'ALLE', kinderen: [] }, uitgesloten: { afzenders: [], draden: [], berichten: [] } },
  ];
  const cyclusUit = valideerGroepBoomGeenCyclus(boomMetCyclus);
  check('4. Цикл у дереві груп A <-> B відхиляється кодом GROEP_CYCLUS', !cyclusUit.ok && cyclusUit.foutCode === 'GROEP_CYCLUS');

  const diepeGroepen: MailGroepDefinitie[] = Array.from({ length: 6 }, (_, i) => ({
    id: `niv-${i}`,
    naam: `Рівень ${i}`,
    kleur: '#2563EB',
    ouderGroepId: i === 0 ? null : `niv-${i - 1}`,
    volgorde: i,
    actief: true,
    filter: { soort: 'voorwaarde', veld: 'onderwerp', operator: 'bevat', waarde: `k${i}` },
    uitgesloten: { afzenders: [], draden: [], berichten: [] },
  }));
  const diepOk = valideerGroepBoomGeenCyclus(diepeGroepen);
  check('5. Дерево глибиною 6 рівнів проходить без обмежень у даних', diepOk.ok && diepOk.dieptes.get('niv-5') === 5);

  // 4. Вкладене успадкування, множинна належність (2 групи одночасно), 0-групові листи, винятки та адаптер старих правил
  const testGroepen: MailGroepDefinitie[] = [
    {
      id: 'dealers',
      naam: 'Дилери',
      kleur: '#2563EB',
      ouderGroepId: null,
      volgorde: 1,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [
          { soort: 'voorwaarde', veld: 'domein', operator: 'in_lijst', waarde: 'dealer.ua, auto.ua' },
          { soort: 'voorwaarde', veld: 'onderwerp', operator: 'regex', waarde: '\\bдилер\\b|\\bпрайс\\b' },
        ],
      },
      uitgesloten: { afzenders: ['spammer@dealer.ua'], draden: [], berichten: [] },
    },
    {
      id: 'dealers-west',
      naam: 'Західний регіон',
      kleur: '#16A34A',
      ouderGroepId: 'dealers',
      volgorde: 2,
      actief: true,
      filter: { soort: 'voorwaarde', veld: 'tekst', operator: 'bevat', waarde: 'львів' },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'urgent',
      naam: 'Терміново',
      kleur: '#DC2626',
      ouderGroepId: null,
      volgorde: 3,
      actief: true,
      filter: { soort: 'voorwaarde', veld: 'onderwerp', operator: 'bevat', waarde: 'прайс' },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    vanOudeMailFilterRegel({
      id: 'old1',
      name: 'Бухгалтерія',
      enabled: true,
      priority: 'high',
      match: 'all',
      conditions: { fromEmail: 'buh@partner.ua' },
    }),
  ];

  const baseBericht = (over: Partial<MailBerichtVoorGroep>): MailBerichtVoorGroep => ({
    id: 'm1',
    draadId: 'd1',
    accountSleutel: 'gmail:1',
    accountAdres: 'pavlo@tarasevych.com',
    aanbieder: 'gmail',
    merk: 'gmail',
    kanaalStatus: 'verbonden',
    van: 'Ivan <ivan@dealer.ua>',
    aan: 'pavlo@tarasevych.com',
    onderwerp: 'Прайс на жовтень',
    uittreksel: 'Склад Львів',
    ontvangenOp: 1_700_000_000_000,
    ...over,
  });

  const sampleBerichten: MailBerichtVoorGroep[] = [
    baseBericht({ id: 'm-multi' }), // одночасно Дилери + Західний регіон + Терміново
    baseBericht({ id: 'm-parent-skip', van: 'other@gmail.com', onderwerp: 'Особисте', uittreksel: 'місто львів' }), // НЕ входить у dealers, тож не входить у dealers-west!
    baseBericht({ id: 'm-excluded', van: 'spammer@dealer.ua', onderwerp: 'Прайс спам' }), // виключений з dealers → лише urgent
    baseBericht({ id: 'm-old', van: 'buh@partner.ua', onderwerp: 'Акт', uittreksel: '' }), // старе правило
    baseBericht({ id: 'm-unmatched', van: 'friend@example.com', onderwerp: 'Кава завтра', uittreksel: 'Привіт!' }), // 0 груп, але не губиться
  ];

  const lid = berekenGroepLidmaatschap(sampleBerichten, testGroepen);
  check(
    '6. Множинна належність, суворе успадкування підгрупи, точковий виняток і збереження позагрупових листів',
    (lid.perBericht.get('m-multi') || []).join(',') === 'dealers,dealers-west,urgent'
      && (lid.perBericht.get('m-parent-skip') || []).length === 0
      && (lid.perBericht.get('m-excluded') || []).join(',') === 'urgent'
      && (lid.perBericht.get('m-old') || []).join(',') === 'regel:old1'
      && lid.zonderGroepIds.includes('m-unmatched'),
  );

  // 5. Міжскринькова дедуплікація вхідних копій за RFC Message-ID + пріоритет активного каналу над сірим відключеним
  const dup = ontdubbelInkomendeBerichten([
    baseBericht({
      id: 'imap-copy',
      rfcBerichtId: '<msg-xyz@dealer.ua>',
      accountSleutel: 'imap:u1',
      accountAdres: 'office@ukr.net',
      aanbieder: 'ukrnet',
      merk: 'ukrnet',
      kanaalStatus: 'ontkoppeld',
    }),
    baseBericht({
      id: 'gmail-copy',
      rfcBerichtId: 'msg-xyz@dealer.ua',
      accountSleutel: 'google:p1',
      accountAdres: 'pavlo@tarasevych.com',
      aanbieder: 'gmail',
      merk: 'gmail',
      kanaalStatus: 'verbonden',
    }),
  ]);
  check(
    '7. Один і той самий лист на відключеному Ukr.net і живому Gmail склеюється в 1 рядок із 2 бейджами й активним каналом',
    dup.length === 1
      && normaliseerRfcBerichtId('<msg-xyz@dealer.ua>') === 'msg-xyz@dealer.ua'
      && dup[0].dubbelAantal === 2
      && dup[0].id === 'gmail-copy'
      && dup[0].ontvangenOpKanalen.length === 2,
  );

  // 6. Масштаб 10 000 листів дилерів + згортання 10 000 персональних відповідей в ОДНУ картку без двійників
  const tienDuizend: MailBerichtVoorGroep[] = Array.from({ length: 10_000 }, (_, idx) =>
    baseBericht({
      id: `dealer-${idx}`,
      draadId: `draad-${idx}`,
      van: `Dealer ${idx} <d${idx}@dealer.ua>`,
      onderwerp: idx % 2 === 0 ? `Прайс дилера №${idx}` : `Замовлення дилера №${idx}`,
      uittreksel: idx % 3 === 0 ? 'львів захід' : 'київ центр',
      uitgaand: true,
      verzendingId: 'gv-10000',
    }),
  );
  const lid10k = berekenGroepLidmaatschap(tienDuizend, testGroepen);
  const ontdubbeld10k = ontdubbelInkomendeBerichten(tienDuizend);
  const eenheden = vouwGroepsverzendingenSamen({
    berichten: ontdubbeld10k,
    lidmaatschap: lid10k,
    verzendingen: [{
      id: 'gv-10000',
      groepId: 'dealers',
      modus: 'persoonlijk_1op1',
      onderwerp: 'Оновлення умов дилерства',
      totaalOntvangers: 10_000,
      verzondenAantal: 2400,
      wachtrijAantal: 7600,
      misluktAantal: 0,
      geannuleerdAantal: 0,
      antwoordAantal: 42,
      aangemaaktOp: 1_700_000_001_000,
      volgendeGeplandOp: 1_700_086_400_000,
      kanalen: [{
        kanaalSleutel: 'google:p1',
        accountId: 'p1',
        berichtId: '',
        email: 'pavlo@tarasevych.com',
        merk: 'gmail',
        aanbieder: 'gmail',
        status: 'verbonden',
      }],
    }],
  });
  check(
    `8. Бенчмарк 10 000 дилерів: обчислення дерева за ${lid10k.duurMs.toFixed(1)} мс (< 350 мс) і згортання в 1 картку без двійників`,
    lid10k.duurMs < 350 && lid10k.perGroep.get('dealers')?.length === 10_000 && eenheden.length === 1 && eenheden[0].soort === 'groepsverzending',
  );

  // 7. Шаблонізатор персональних відповідей (з XSS-екрануванням в HTML)
  const pers = vulPersoonlijkSjabloonIn({
    onderwerpSjabloon: 'Re: {{тема}} — {{ім\'я}}',
    tekstSjabloon: 'Вітаю, {{ім\'я}} ({{компанія}})!\nЩодо вашого листа «{{останній_лист}}».',
    context: {
      naam: 'Олена <Коваль>',
      email: 'olena@auto.ua',
      bedrijf: 'AutoUA',
      laatsteBerichtCitaat: 'Коли буде поставка?',
      onderwerp: 'Прайс',
    },
  });
  check(
    '9. Шаблонізатор підставляє {{ім\'я}}, {{компанія}}, {{останній_лист}} і безпечно екранує HTML',
    pers.onderwerp === 'Re: Прайс — Олена <Коваль>'
      && pers.plainText.includes('Вітаю, Олена <Коваль> (AutoUA)!')
      && pers.plainText.includes('Коли буде поставка?')
      && pers.html.includes('&lt;Коваль&gt;')
      && !pers.html.includes('<Коваль>'),
  );

  // 8. Розумний планувальник маршруту: заборона open_cc > 50, пачки Bcc, добові вікна, сіра скринька і НІЯКИХ мовчазних підмін
  const kanalen: MailKanaalPaspoort[] = [
    {
      sleutel: 'google:ws',
      accountId: 'ws',
      soort: 'google',
      aanbiederSoort: 'google_workspace',
      merk: 'gmail',
      dienstNaam: 'Google Workspace',
      email: 'pavlo@tarasevych.com',
      status: 'verbonden',
      verzondenVandaagOntvangers: 100,
      verzondenVandaagBerichten: 5,
    },
    {
      sleutel: 'imap:ukr',
      accountId: 'ukr',
      soort: 'imap',
      aanbieder: 'ukrnet',
      aanbiederSoort: 'ukrnet',
      merk: 'ukrnet',
      dienstNaam: 'Ukr.net',
      email: 'salon@ukr.net',
      status: 'verbonden',
      verzondenVandaagOntvangers: 10,
      verzondenVandaagBerichten: 2,
    },
    {
      sleutel: 'microsoft:old',
      accountId: 'old',
      soort: 'microsoft',
      aanbiederSoort: 'microsoft_365',
      merk: 'microsoftoutlook',
      dienstNaam: 'Outlook',
      email: 'archive@outlook.com',
      status: 'ontkoppeld',
      verzondenVandaagOntvangers: 0,
      verzondenVandaagBerichten: 0,
    },
  ];

  const openTeVeel = berekenGroepsverzendingVluchtplan({
    modus: 'open_cc',
    ontvangers: Array.from({ length: OPEN_CC_VEILIGE_GRENS + 1 }, (_, i) => ({
      email: `u${i}@dealer.ua`,
      bronKanaalSleutel: 'google:ws',
    })),
    kanalen,
  });
  check(
    '10. «Захист від дурня»: відкрите To/Cc понад 50 адрес блокується з кодом OPEN_CC_BOVEN_VEILIGE_GRENS',
    !openTeVeel.ok && openTeVeel.foutCode === 'OPEN_CC_BOVEN_VEILIGE_GRENS',
  );

  // Комбінований тест на 200 отримувачів Ukr.net (ліміт 150/доба, 10 уже використано -> 140 зараз + 60 у чергу ТОЇ Ж ukr.net!) + 10 сірих із Microsoft
  const gemengdeOntvangers: GroepOntvangerDoel[] = [
    ...Array.from({ length: 200 }, (_, i) => ({
      email: `ukr-d-${i}@dealer.ua`,
      naam: `Дилер ${i}`,
      bronKanaalSleutel: 'imap:ukr',
    })),
    ...Array.from({ length: 900 }, (_, i) => ({
      email: `ws-d-${i}@dealer.ua`,
      naam: `Партнер ${i}`,
      bronKanaalSleutel: 'google:ws',
    })),
    ...Array.from({ length: 10 }, (_, i) => ({
      email: `off-${i}@dealer.ua`,
      naam: `Старий ${i}`,
      bronKanaalSleutel: 'microsoft:old',
    })),
  ];

  const plan = berekenGroepsverzendingVluchtplan({
    modus: 'verborgen_bcc',
    ontvangers: gemengdeOntvangers,
    kanalen,
    nuMs: 1_700_000_000_000,
  });

  const ukrPakketten = plan.ok ? plan.pakketten.filter((p) => p.kanaalSleutel === 'imap:ukr') : [];
  const wsPakketten = plan.ok ? plan.pakketten.filter((p) => p.kanaalSleutel === 'google:ws') : [];

  check(
    '11. Маршрут без підміни: Ukr.net 140 зараз + 60 у добову чергу самої ukr.net, Workspace у 2 пачки по 450, Outlook(сірі)=10 пропущено',
    plan.ok
      && plan.totaalDirectVandaag === 140 + 900
      && plan.totaalWachtrijVolgendeDag === 60
      && plan.totaalOvergeslagenOntkoppeld === 10
      && ukrPakketten.every((p) => p.kanaalEmail === 'salon@ukr.net' && p.ontvangers.length <= 50)
      && ukrPakketten.some((p) => p.inWachtrijVolgendeDag)
      && wsPakketten.length === 2
      && wsPakketten.every((p) => p.ontvangers.length === 450)
      && plan.overgeslagenOntkoppeld.length === 1
      && plan.overgeslagenOntkoppeld[0].email === 'archive@outlook.com'
      && plan.handmatigeOverloopOpties.some((o) => o.email === 'pavlo@tarasevych.com'),
  );

  // 9. Перевірка мовної чистоти самих модулів і двомовних текстів стану
  const statusVoorbeeld = kanaalStatusTekst('herverbinden_nodig', 'test@ukr.net', 'Ukr.net');
  check(
    '12. Тексти станів двомовні й не містять заборонених російських літер',
    !VERBODEN_LETTERS.test(statusVoorbeeld[0]) && statusVoorbeeld[0].includes('test@ukr.net') && statusVoorbeeld[1].includes('test@ukr.net'),
  );

  // 10. Прямий вибір із тек/міток/каналів/відправників, порожні листки та ручне закріплення перетягуванням
  const mappenGroepen: MailGroepDefinitie[] = [
    {
      id: 'map-sent',
      naam: 'Усі надіслані з Gmail',
      kleur: '#2563EB',
      ouderGroepId: null,
      volgorde: 1,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        mappen: ['sent'],
        kanalen: ['gmail:1'],
        kinderen: [{ soort: 'voorwaarde', veld: 'onderwerp', operator: 'bevat', waarde: '' }],
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'map-star-pin',
      naam: 'Обране й перетягнуті',
      kleur: '#7C3AED',
      ouderGroepId: null,
      volgorde: 2,
      actief: true,
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        mappen: ['starred'],
        opgenomen: { berichten: ['pin-1'], afzenders: [] },
        kinderen: [],
      },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'oud-root',
      naam: 'Корінь',
      kleur: '#0D9488',
      ouderGroepId: null,
      volgorde: 3,
      actief: true,
      filter: { soort: 'groep', operator: 'ALLE', kinderen: [], opgenomen: { berichten: ['pin-sub'] } },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
    {
      id: 'oud-sub',
      naam: 'Підгрупа',
      kleur: '#16A34A',
      ouderGroepId: 'oud-root',
      volgorde: 4,
      actief: true,
      filter: { soort: 'groep', operator: 'ALLE', kinderen: [], opgenomen: { berichten: ['pin-sub'] } },
      uitgesloten: { afzenders: [], draden: [], berichten: [] },
    },
  ];
  const mapBerichten: MailBerichtVoorGroep[] = [
    baseBericht({ id: 'b-sent', uitgaand: true, labelIds: ['SENT'], accountSleutel: 'gmail:1' }),
    baseBericht({ id: 'b-other-sent', uitgaand: true, labelIds: ['SENT'], accountSleutel: 'microsoft:2' }),
    baseBericht({ id: 'pin-1', ster: false, labelIds: ['INBOX'] }),
    baseBericht({ id: 'pin-sub', labelIds: ['INBOX'] }),
  ];
  const mapLid = berekenGroepLidmaatschap(mapBerichten, mappenGroepen);
  const keten = verzamelVoorouderGroepIds(mappenGroepen, 'oud-sub');
  check(
    '13. Теки (mappen), канали, ручне закріплення (opgenomen.berichten), ігнорування порожніх умов і ланцюжок предків працюють разом',
    pastBerichtBijMapBron(mapBerichten[0], 'sent')
      && (mapLid.perGroep.get('map-sent') || []).join(',') === 'b-sent'
      && (mapLid.perGroep.get('map-star-pin') || []).includes('pin-1')
      && (mapLid.perGroep.get('oud-sub') || []).includes('pin-sub')
      && keten.join(',') === 'oud-sub,oud-root',
  );

  // 14. Серверне передавання вкладень, псевдонімів і ролей Кому/Копія/Приховано + суворий сигнал лише на непрочитаному
  const opstelSrc = readFileSync(join(process.cwd(), 'backend/mail-opstel.ts'), 'utf8');
  const dienstSrc = readFileSync(join(process.cwd(), 'backend/mail-groepering-dienst.ts'), 'utf8');
  const groepCss = ['src/mail/mail-kern.css','src/mail/mail-lezer-opstel.css','src/mail/mail-werkbank.css','src/mail/mail-bijlagen.css','src/mail/mail-groepen-werk.css','src/mail/mail-opstel-groepen.css'].filter((p) => existsSync(join(process.cwd(), p))).map((p) => readFileSync(join(process.cwd(), p), 'utf8')).join('\n');
  const gesprekCss = ['src/mail/mail-kern.css','src/mail/mail-lezer-opstel.css','src/mail/mail-werkbank.css','src/mail/mail-bijlagen.css','src/mail/mail-groepen-werk.css','src/mail/mail-opstel-groepen.css'].filter((p) => existsSync(join(process.cwd(), p))).map((p) => readFileSync(join(process.cwd(), p), 'utf8')).join('\n');
  const enqueueStart = opstelSrc.indexOf('export async function enqueueGroepWachtrijVeel');
  const enqueueSlice = opstelSrc.slice(enqueueStart, opstelSrc.indexOf('export async function enqueue(', enqueueStart));
  const verzendenStart = dienstSrc.indexOf("'POST /api/owner/mail/groepen/verzenden'");
  const ontvangersStart = dienstSrc.indexOf("'POST /api/owner/mail/groepen/verzending/ontvangers'", verzendenStart);
  const verzendenSlice = dienstSrc.slice(verzendenStart, ontvangersStart);
  const ontvangersSlice = dienstSrc.slice(ontvangersStart, dienstSrc.indexOf("'POST /api/owner/mail/groepen/verzending/annuleren'", ontvangersStart));
  check(
    '14. Сервер передає attachments, fromAliasEmail, rolPerEmail і persoonlijke_tekst, а кольорова смуга активна лише на непрочитаних',
    enqueueSlice.includes('fromAliasEmail: item.fromAliasEmail ?? invoer.fromAliasEmail')
      && enqueueSlice.includes('attachments: item.attachments ?? invoer.attachments')
      && verzendenSlice.includes('rolPerEmail')
      && verzendenSlice.includes('OPEN_CC_BOVEN_VEILIGE_GRENS')
      && verzendenSlice.includes('fromAliasEmail')
      && verzendenSlice.includes('attachments')
      && ontvangersSlice.includes('persoonlijke_tekst')
      && gesprekCss.includes('.mail-thread-message.unread[data-afz-kleur]')
      && !gesprekCss.includes('.mail-thread-message[data-afz-kleur]{')
      && groepCss.includes('.mail-groep-lezer-bericht.is-ongelezen:not(.is-open)')
      && groepCss.includes('.mail-groep-lezer-cluster.is-gesloten.is-ongelezen>.mail-groep-lezer-cluster-kop'),
  );

  // 15. RFC 6154 LIST-резолвер IMAP-тек (Sent / Drafts / Trash / Spam / Archive) і локалізований fallback
  const rfcList = [
    '* LIST (\\HasNoChildren) "/" "INBOX"',
    '* LIST (\\HasNoChildren \\Sent) "/" "Sent Items"',
    '* LIST (\\HasNoChildren \\Drafts) "/" "Drafts"',
    '* LIST (\\HasNoChildren \\Trash) "/" "Trash"',
    '* LIST (\\HasNoChildren \\Junk) "/" "Spam"',
    '* LIST (\\HasNoChildren \\Archive) "/" "Archive"',
    'm1 OK LIST completed',
  ].join('\r\n');
  const lokList = [
    '* LIST (\\HasNoChildren) "/" "INBOX"',
    '* LIST (\\HasNoChildren) "/" "Відправлені"',
    'm1 OK LIST completed',
  ].join('\r\n');
  check(
    '15. kiesImapMapUitList розпізнає RFC 6154 прапорці (Sent/Drafts/Trash/Spam/Archive) і локалізовану назву теки',
    kiesImapMapUitList(rfcList, 'sent') === 'Sent Items'
      && kiesImapMapUitList(rfcList, 'drafts') === 'Drafts'
      && kiesImapMapUitList(rfcList, 'trash') === 'Trash'
      && kiesImapMapUitList(rfcList, 'spam') === 'Spam'
      && kiesImapMapUitList(rfcList, 'archive') === 'Archive'
      && kiesImapMapUitList(lokList, 'sent') === 'Відправлені',
  );

  return einde();
}
