// SITE-001 (пункт 12): сторож швидкості завантаження без мережі.
// 1) src/hoofd.tsx завантажує App динамічно (import('./App')), щоб гостьова сторінка /toegang та повернення OAuth не тягнули ядро застосунку.
// 2) Шар технічного профілю TechLaag вантажиться лише за наявності сеансу (ecosystemSessionLikely / wachtOpSessieHint / listenCanonicalAuthChanges).
// 3) CanoniekMeldingencentrum не запитує правила власника без входу і не монтує важкий MeldingenPortaal на закритій панелі.
// 4) regels-opslag передає meldingLichaam(), а uitrol-achtergrond-beheer передає tabContext і перевіряє сеанс.
// 5) Сервер віддає попередньо стиснені .br/.gz файли з Cache-Control: immutable для хешованих ресурсів.
// nl: bewaking van de laadsnelheid zonder netwerk.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bekendeDienstVoor, classificeer, isAlgemeneAfzenderNaam, parseAuthResults } from '../../shared/mail-afzenders';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('site-001-snelheid');
  const root = process.cwd();
  try {
    const main = await readFile(join(root, 'src/hoofd.tsx'), 'utf8');
    check('main.tsx: немає статичного import App from ./App', !/^import\s+App\s+from\s+['"]\.\/App['"]/m.test(main));
    check('main.tsx: динамічний import(./App) у гілці застосунку', /import\(['"]\.\/App['"]\)/.test(main));
    check('main.tsx: TechLaag чекає підтвердження сеансу', main.includes('ecosystemSessionLikely()') && main.includes('wachtOpSessieHint()') && main.includes('listenCanonicalAuthChanges('));

    const cnc = await readFile(join(root, 'src/CanoniekMeldingencentrum.tsx'), 'utf8');
    check('CanoniekMeldingencentrum: useLeverRegels лише для увійшлого запису', /useLeverRegels\(aangemeld\s*&&/.test(cnc));
    check('CanoniekMeldingencentrum: MeldingenPortaal не монтується на закритій панелі без пігулки', /ecosysteemActief\s*&&\s*\(panelOpen\s*\|\|/.test(cnc));

    const regels = await readFile(join(root, 'src/meldingen/v2/regels-opslag.ts'), 'utf8');
    check('regels-opslag: передає meldingLichaam() у запити', regels.includes("api.post('/api/owner/meldingen/regels', meldingLichaam())") && regels.includes('meldingLichaam({ regels: volgende })'));

    const bg = await readFile(join(root, 'src/platform/uitrol-achtergrond-beheer.ts'), 'utf8');
    check('uitrol-achtergrond-beheer: перевіряє сеанс і передає tabContext', bg.includes('!ecosystemSessionLikely()') && bg.includes('tabContext: ecosystemTabContext()') && bg.includes('tsv:canonical-auth-change'));

    const start = await readFile(join(root, 'server/start.ts'), 'utf8');
    check('server/start.ts: immutable для хешованих ресурсів /assets/', start.includes('max-age=31536000, immutable'));
    const comp = await readFile(join(root, 'server/platform/statisch-comprimeren.ts'), 'utf8');
    check('statisch-comprimeren: підтримка brotli та gzip у памʼяті', comp.includes('brotliCompress') && comp.includes('gzip') && comp.includes("'br'"));

    // SITE-001 (повернення до вкладки та переходи між піддоменами без повторного перезавантаження пошти, вкладень і сторінок):
    const mailFn = await readFile(join(root, 'src/MailFunctioneelWeergave.tsx'), 'utf8');
    check('MailFunctioneelWeergave: синхронне відновлення знімку пошти з sessionStorage/localStorage без скидання в loading',
      mailFn.includes('leesMailBootstrapCache') && mailFn.includes('schrijfMailBootstrapCache') && mailFn.includes('tsv:mail-bootstrap-cache-v1:'));

    const labels = await readFile(join(root, 'src/mail-aanbieder-toestand.ts'), 'utf8');
    check('mail-aanbieder-toestand: збереження міток між переходами та 5-хвилинне вікно свіжості без зайвих запитів',
      labels.includes('readCachedMailProviderLabelSnapshot') && labels.includes('LABELS_FRESH_TTL_MS=300_000') && labels.includes('tsv:mail-labels-snapshot-v1:'));

    const cache = await readFile(join(root, 'src/mail-bijlage-cache.ts'), 'utf8');
    check('mail-bijlage-cache: збереження attachmentsByMessage у MailListViewSnapshot та узгоджена політика просторів',
      cache.includes('attachmentsByMessage?:Record<string,unknown[]>') && cache.includes('BOOTSTRAP_CACHE_PREFIX') && cache.includes('LABELS_CACHE_PREFIX'));

    const werk = await readFile(join(root, 'src/GoogleMailWerkruimte.tsx'), 'utf8');
    check('GoogleMailWerkruimte: збереження тимчасового стану в sessionStorage+localStorage, 5-хвилинна свіжість списку та миттєве відкриття листів/вкладень із кешу',
      werk.includes('readMailTransient') && werk.includes('writeMailTransient') && werk.includes('freshCacheTtlMs=300000')
      && werk.includes('sourceBlob:cachedBlob.blob') && werk.includes("minInterval=reden==='zichtbaar'&&snapshot.accounts.length>0?300000:4000"));

    const verApp = await readFile(join(root, 'src/VerenigdDienstApp.tsx'), 'utf8');
    const hubApp = await readFile(join(root, 'src/App.tsx'), 'utf8');
    check('VerenigdDienstApp та App: фонова звірка при поверненні до вкладки не частіше ніж раз на 5 хв за незмінного облікового запису',
      verApp.includes('300000') && hubApp.includes('300000'));

    const techOpslag = await readFile(join(root, 'src/tech/tech-opslag.ts'), 'utf8');
    const ruimtesOpslag = await readFile(join(root, 'src/tech/ruimtes/ruimtes-opslag.ts'), 'utf8');
    check('tech-opslag та ruimtes-opslag: дроселювання фонових запитів при visibilitychange/focus (60 с за незмінного простору)',
      techOpslag.includes('laatsteTechSync') && ruimtesOpslag.includes('laatsteRuimtesSync') && ruimtesOpslag.includes('laatsteRuimteBijSync'));

    const client = await readFile(join(root, 'src/platform/client.ts'), 'utf8');
    const navSnel = await readFile(join(root, 'src/navigatie-snel.ts'), 'utf8');
    check('client та navigatie-snel: фонові маршрути синхронізації не запускають видиму смугу завантаження на вже відмальованій сторінці',
      client.includes('ACHTERGROND_PAD') && navSnel.includes('if (stand.alleenAchtergrond && paginaHeeftZichtbareInhoud()) return;'));

    // SITE-001 (надійне надсилання листів і відповідей, міждоменне фонове відправлення та спливний бокс сповіщення):
    const mailBrowser = await readFile(join(root, 'backend/google-suite-mail-browser.ts'), 'utf8');
    check('google-suite-mail-browser: фільтрація чернеток DRAFT, вибір lastIncoming та збір усіх учасників гілки у reply',
      mailBrowser.includes(".includes('DRAFT')")
      && (mailBrowser.includes('lastIncoming=[...messages].reverse().find(') || mailBrowser.includes('resolveIsolatedReplyContext(messages,'))
      && mailBrowser.includes("if(!to||!to.includes('@'))throw new Error('GOOGLE_MAIL_REPLY_RECIPIENT_INVALID')")
      && mailBrowser.includes('deleteDraftsForThread(auth.user.id,threadId)'));

    const { _mailBrowserIntern } = await import('../../backend/google-suite-mail-browser');
    const rawB64 = _mailBrowserIntern.buildReplyRaw({
      from: 'tarasevych.pavlo@gmail.com',
      to: 'ontvanger@example.com',
      cc: [],
      subject: 'Re: Перевірка української теми та довгого HTML-листа без обриву рядків RFC 5322',
      inReplyTo: '<msg-1@example.com>',
      references: ['<msg-1@example.com>'],
      plainText: 'Привіт! Це перевірка відповіді з кирилицею. '.repeat(20),
      html: `<p>${'Привіт! Це довгий HTML-рядок без переносів, який раніше перевищував 998 байтів у 8bit. '.repeat(25)}</p>`,
      attachments: [],
    });
    const decodedMime = Buffer.from(rawB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const maxLineLen = Math.max(...decodedMime.split('\r\n').map((l) => Buffer.byteLength(l, 'utf8')));
    check('buildReplyRaw: base64 MIME-кодування тексту/HTML, RFC 2047 Subject та жодного рядка > 998 байтів',
      decodedMime.includes('Content-Transfer-Encoding: base64')
      && decodedMime.includes('Subject: =?UTF-8?B?')
      && maxLineLen <= 998);

    const mailOpstel = await readFile(join(root, 'backend/mail-opstel.ts'), 'utf8');
    check('mail-opstel та google-suite-mail-browser: резервний вибір активної скриньки та дозвіл фонових запитів з будь-якого піддомену (!auth.service)',
      mailOpstel.includes('!auth.service')
      && mailBrowser.includes('!auth.service')
      && mailOpstel.includes('snapshot.account || snapshot.accounts[0]')
      && mailBrowser.includes('snapshot.account||snapshot.accounts[0]'));

    const uitgaand = await readFile(join(root, 'src/mail/uitgaande-post-achtergrond.ts'), 'utf8');
    check('uitgaande-post-achtergrond: міждоменний репʼяшок mr_uitgaande_post_v1, keepalive: true та спливний бокс toonMisluktMeldingBox з кнопкою «Повторити надсилання»',
      uitgaand.includes("UITGAANDE_POST_COOKIE = 'mr_uitgaande_post_v1'")
      && uitgaand.includes('keepalive: true')
      && uitgaand.includes('toonMisluktMeldingBox')
      && uitgaand.includes("kind: 'error'")
      && uitgaand.includes('herhaalUitgaandePost')
      && uitgaand.includes('controleerUitgaandePostOpSubdomein'));

    const gesprek = await readFile(join(root, 'src/MailGesprekInhoud.tsx'), 'utf8');
    const nieuwDialoog = await readFile(join(root, 'src/MailNieuwBerichtDialoog.tsx'), 'utf8');
    check('MailGesprekInhoud та MailNieuwBerichtDialoog: підключено фонове надсилання verzendAntwoordOpAchtergrond і verzendNieuwBerichtOpAchtergrond',
      gesprek.includes('verzendAntwoordOpAchtergrond') && nieuwDialoog.includes('verzendNieuwBerichtOpAchtergrond'));

    check('CanoniekMeldingencentrum: наглядач controleerUitgaandePostOpSubdomein на всіх піддоменах та кнопка дії data-qa-id="melding-actie-knop" у спливному боксі',
      cnc.includes('controleerUitgaandePostOpSubdomein')
      && cnc.includes("data-qa-id='melding-actie-knop'")
      && cnc.includes("kind === 'error' || Boolean(notice.retain)"));

    // SITE-001 (компактна кнопка-капсулка розділів пошти між кнопкою меню та полем пошуку і адаптивне звуження поля пошуку):
    const zoekVeld = await readFile(join(root, 'src/MailZoekVeld.tsx'), 'utf8');
    check('MailZoekVeld: вимірювання залишкової ширини поля пошуку (MAIL_ZOEK_WOORD_MIN_BREEDTE=168, MAIL_ZOEK_VOLLEDIG_MIN_BREEDTE=248) та режим компактного знака пошуку data-zoek-compact',
      zoekVeld.includes('MAIL_ZOEK_WOORD_MIN_BREEDTE=168')
      && zoekVeld.includes('MAIL_ZOEK_VOLLEDIG_MIN_BREEDTE=248')
      && zoekVeld.includes("data-zoek-compact={icoonModus?'icoon':'veld'}")
      && zoekVeld.includes("data-zoek-smal={teSmalVoorWoord?'ja':'nee'}")
      && zoekVeld.includes("data-zoek-actief={zoekActief?'ja':'nee'}"));

    const cmdIdx = werk.indexOf("<div className='mail-top-command-bar'>");
    const railInCmdIdx = werk.indexOf('<MaquetteAnkerRail', cmdIdx);
    const zoekInCmdIdx = werk.indexOf('<MailSearchField', cmdIdx);
    check('GoogleMailWerkruimte: компактна кнопка-капсулка MaquetteAnkerRail вбудована безпосередньо у .mail-top-command-bar між кнопкою меню та полем пошуку MailSearchField',
      cmdIdx > 0 && railInCmdIdx > cmdIdx && zoekInCmdIdx > railInCmdIdx);

    const mqWerkCss = await readFile(join(root, 'src/mail/mail-werkruimte-maquette.css'), 'utf8');
    const mailMobCss = await readFile(join(root, 'src/mail-mobiel.css'), 'utf8');
    check('mail-werkruimte-maquette.css та mail-mobiel.css: компактна капсулка в .mail-top-command-bar, чіткий відступ слова Пошук від кнопки налаштувань та звуження до знака пошуку',
      mqWerkCss.includes('.mail-top-command-bar > .mq-anker-onderbalk > .mq-onderbalk-trekker')
      && mqWerkCss.includes('[data-zoek-compact="veld"] .mail-top-search-shell input')
      && mqWerkCss.includes('[data-zoek-compact="icoon"]:not([data-zoek-actief="ja"]) > .mail-top-search-shell')
      && mailMobCss.includes('html body .mail-top-command-bar>.mail-top-search-area{flex:1 1 0!important;min-width:0!important}'));

    const bv2Werkbalk = await readFile(join(root, 'src/bijlage-v2/BijlageWerkbalk.tsx'), 'utf8');
    const bv2Poort = await readFile(join(root, 'src/bijlage-v2/Poort.tsx'), 'utf8');
    const bv2Kop = await readFile(join(root, 'src/bijlage-v2/BijlageV2Kop.tsx'), 'utf8');
    const wgKop = await readFile(join(root, 'src/bijlage-weergave/Weergave.tsx'), 'utf8');
    check('BijlageWerkbalk.tsx (Компактна панель v2) містить увесь функціонал трьох переглядачів: перевірку безпеки й відправника, швидку картку рахунку, Оплату в Календар, Що змінилося, Пошук у вкладеннях, Підписати/позначити та Темні сторінки документа',
      bv2Werkbalk.includes('bewijsUitBlob')
      && bv2Werkbalk.includes('metAfzender')
      && bv2Werkbalk.includes('technischeRijen')
      && bv2Werkbalk.includes('WeergaveSnelkaart')
      && bv2Werkbalk.includes('KalenderBetalingVenster')
      && bv2Werkbalk.includes('VersieVergelijk')
      && bv2Werkbalk.includes('ZoekVeld')
      && bv2Werkbalk.includes('toontOndertekenen')
      && bv2Werkbalk.includes('data-donkere-paginas'));
    check('Меню ••• у BijlageWerkbalk.tsx та Weergave.tsx більше не показує три перемикачі переглядачів (Спільний переглядач, Компактна панель v2, Класична)',
      !bv2Werkbalk.includes('bv2-modus-groep')
      && !bv2Werkbalk.includes("role='menuitemradio'")
      && !wgKop.includes('weergave-modus-groep'));
    check('Poort.tsx, BijlageV2Kop.tsx та GoogleMailWerkruimte.tsx завжди використовують єдину об’єднану Компактну панель v2 разом зі стрічкою вкладень, свайпом і запам’ятовуванням позиції',
      bv2Poort.includes('const aan = v2Vlag || gedeeldVlag;')
      && bv2Kop.includes('const aan = v2Vlag || gedeeldVlag;')
      && werk.includes('gedeeldeWeergave=gedeeldeVlagAan||bijlageV2VlagAan')
      && werk.includes('blob={attachmentPreview.blob} archiefNamen={(attachmentPreview.archiveEntries||[]).map(e=>e.name)} afzender={weergaveAfzender?'));

    const mqLezerCss = await readFile(join(root, 'src/mail/mail-lezer-opstel-maquette.css'), 'utf8');
    const klLijstCss = (await readFile(join(root, 'src/mail/mail-lijst-klassiek.css'), 'utf8')).replace(/\r\n/g, '\n');
    const gespCss = await readFile(join(root, 'src/mail-gesprek-bewerker.css'), 'utf8');
    const rij2026Css = await readFile(join(root, 'src/mail-rij-2026-10-18.css'), 'utf8');
    const minRijCss = await readFile(join(root, 'src/mail-minimum-rij.css'), 'utf8');
    const mailRijTsx = await readFile(join(root, 'src/MailBerichtRij.tsx'), 'utf8');
    const mailMinRijTsx = await readFile(join(root, 'src/MailMinimumBerichtRij.tsx'), 'utf8');
    check('Список листів: білий колір та жирність 650 лише для непрочитаних листів (.unread), а прочитані листи (.read) мають сірий текст відправника (400), вмісту (400) та помірну напівжирність теми (500)',
      mqLezerCss.includes('html.palet-maquette body .google-mail-workspace .google-mail-row.unread :is(')
      && mqLezerCss.includes('html.palet-maquette body .google-mail-workspace .google-mail-row.read :is(')
      && klLijstCss.includes('html.palet-maquette[data-maquette-stijl="klassiek"] body .google-mail-workspace .google-mail-row.read :is(')
      && !gespCss.includes('font-weight:700!important')
      && gespCss.includes('.google-mail-row.mail-row-semantic-order.read .mail-row-subject-block strong{color:var(--mail-row-secondary,var(--muted));font-weight:500}')
      && rij2026Css.includes('.google-mail-workspace .google-mail-row.read :is(.mail-row-subject-block>strong,.mail-minimum-subject){font-weight:500}')
      && minRijCss.includes('.mail-row-minimum.read .mail-minimum-subject{color:var(--mail-row-secondary,var(--muted));font-weight:500}')
      && mailRijTsx.includes('nameWeight=message.unread?650:400,subjectWeight=message.unread?650:500,dateWeight=message.unread?600:400')
      && mailMinRijTsx.includes('subjectWeight=p.message.unread?650:500,dateWeight=p.message.unread?600:400,nameWeight=p.message.unread?650:400'));

    const afzCss = await readFile(join(root, 'src/afzenders/afzenders.css'), 'utf8');
    const afzBadgeTsx = await readFile(join(root, 'src/afzenders/AfzenderKenteken.tsx'), 'utf8');
    const authRozetka = parseAuthResults(['mx.google.com; dkim=pass header.i=@rozetka.ua; spf=pass smtp.mailfrom=info@rozetka.ua; dmarc=pass header.from=rozetka.ua']);
    const authPostnl = parseAuthResults(['mx.google.com; dkim=pass header.i=@postnl.be; spf=pass smtp.mailfrom=noreply@postnl.be; dmarc=pass header.from=postnl.be']);
    const authOpenai = parseAuthResults(['mx.google.com; dkim=pass header.i=@openai.com; spf=pass smtp.mailfrom=noreply@chatgpt.com; dmarc=pass header.from=chatgpt.com']);
    const contactenSupport = new Map([['support', ['support@andere-winkel.be']], ['paypal', ['service@paypal.com']]]);
    check('Маркування відправника: .afz-groep/.afz-badge не обрізаються, офіційні регіональні та поштові домени (rozetka.ua, postnl.be, chatgpt.com, paypal.be, monobank.com.ua, privat24.ua) та загальні службові імена (Support, Info, Підтримка) не маркуються хибно як підозрілі',
      afzCss.includes('.afz-groep { display: inline-flex; align-items: center; min-width: 0; max-width: 100%; overflow: visible;')
      && afzCss.includes('.afz-adres { margin-inline-start: 0; padding-inline-start: 4px; box-sizing: border-box;')
      && afzBadgeTsx.includes("if (a.status === 'onbekend' && a.reden === 'BEKENDE_DIENST_ZONDER_AUTH' && plek === 'rij' && !domeinBevestigd) return null;")
      && afzBadgeTsx.includes("if (a.status === 'onbekend' && !markeringen && !domeinBevestigd) return null;")
      && !!bekendeDienstVoor('rozetka.ua')
      && !!bekendeDienstVoor('postnl.be')
      && !!bekendeDienstVoor('chatgpt.com')
      && !!bekendeDienstVoor('monobank.com.ua')
      && !!bekendeDienstVoor('privat24.ua')
      && classificeer({ naam: 'Rozetka', adres: 'info@rozetka.ua', domein: 'rozetka.ua', auth: authRozetka }).status === 'geverifieerd'
      && classificeer({ naam: 'PostNL', adres: 'noreply@postnl.be', domein: 'postnl.be', auth: authPostnl }).status === 'geverifieerd'
      && classificeer({ naam: 'ChatGPT', adres: 'noreply@chatgpt.com', domein: 'chatgpt.com', auth: authOpenai }).status === 'geverifieerd'
      && classificeer({ naam: 'PayPal', adres: 'service@paypal.be', domein: 'paypal.be', contacten: contactenSupport }).status !== 'verdacht'
      && isAlgemeneAfzenderNaam('Support')
      && isAlgemeneAfzenderNaam('Підтримка')
      && classificeer({ naam: 'Support', adres: 'support@nieuwe-dienst.be', domein: 'nieuwe-dienst.be', contacten: contactenSupport }).status !== 'verdacht');

    const berichtTekstTsx = await readFile(join(root, 'src/MailBerichtTekst.tsx'), 'utf8');
    const tekstPassendTs = await readFile(join(root, 'src/mail-tekst-passend.ts'), 'utf8');
    check('HTML-листи з багатоколонковими таблицями: комірки td/th використовують overflow-wrap: break-word і word-break: normal замість anywhere, нормалізують knellende breedtes (normaliseerMailTabellen) і захищені herstelKnellendeTabelKolommen',
      berichtTekstTsx.includes('const normaliseerMailTabellen=(doc:Document)=>')
      && berichtTekstTsx.includes('normaliseerMailTabellen(doc);')
      && berichtTekstTsx.includes("if(node instanceof HTMLTableCellElement){node.style.overflowWrap='break-word';node.style.wordBreak='normal'}")
      && berichtTekstTsx.includes("body.style.overflowWrap='break-word'")
      && !berichtTekstTsx.includes("if(node instanceof HTMLTableCellElement)node.style.overflowWrap='anywhere'")
      && tekstPassendTs.includes('export function herstelKnellendeTabelKolommen(doc: Document): void')
      && tekstPassendTs.includes('herstelKnellendeTabelKolommen(doc);'));

    const toegangslaagTs = await readFile(join(root, 'backend/toegangslaag.ts'), 'utf8');
    const bevestigTsx = await readFile(join(root, 'src/platform/bevestig-toegang.tsx'), 'utf8');
    const bevestigCss = await readFile(join(root, 'src/platform/bevestig-toegang.css'), 'utf8');
    check('Вікно «Підтвердіть доступ» (bevestig-toegang): фотографія профілю (veiligeFoto + accountBeeld + lokaalAccountFallback), паспорт облікового запису підтвердження з ім’ям та нерозірваною поштою, блок хронології та сповіщень і компактні мобільні чипи без 60-піксельних порожніх коробок',
      toegangslaagTs.includes("import {accountBeeld,veiligeFoto} from './telegram-aanmelden/account-foto';")
      && toegangslaagTs.includes("let foto=u.geenFoto?'':veiligeFoto(u.picture);")
      && toegangslaagTs.includes('const ab=await accountBeeld(auth.user.id).catch(()=>null);')
      && bevestigTsx.includes('function lokaalAccountFallback(): { email: string; naam: string; foto: string }')
      && bevestigTsx.includes("data-bevestigend-account='1'")
      && bevestigTsx.includes("data-stap-op-kroniek='1'")
      && bevestigTsx.includes("className='bevestig-toegang-naam'")
      && bevestigTsx.includes("className='bevestig-toegang-uitleg bevestig-toegang-kroniek-tekst'")
      && bevestigCss.includes('html body .venster.bevestig-toegang-venster .bevestig-toegang details.bevestig-toegang-extra>summary')
      && bevestigCss.includes('html body .venster.bevestig-toegang-venster .bevestig-toegang .bevestig-toegang-alt button'));

    const maqWerkCss = (await readFile(join(root, 'src/mail/mail-werkruimte-maquette.css'), 'utf8')).replace(/\r\n/g, '\n');
    const mobielCss = (await readFile(join(root, 'src/mail-mobiel.css'), 'utf8')).replace(/\r\n/g, '\n');
    check('Кути списку листів (mail-list-viewport / google-mail-list): прозорий фон та успадкований радіус на .google-mail-list і .mail-row-block-stream без білих трикутників у кутах і без подвійного накладання inset box-shadow на ::before',
      maqWerkCss.includes('html.palet-maquette .google-mail-workspace.mq-schil > .mail-list-viewport > .google-mail-list {\n  border-radius: calc(var(--mq-straal-kaart) - 1px);\n  background: transparent;\n}')
      && klLijstCss.includes('html.palet-maquette[data-maquette-stijl="klassiek"] .google-mail-workspace.mq-schil > .mail-list-viewport > .google-mail-list {\n  border-radius: 15px;\n  background: transparent;\n}')
      && maqWerkCss.includes('html.palet-maquette .google-mail-workspace.mq-schil .google-mail-row > .mail-row-block-stream {\n  position: relative;\n  z-index: 1;\n  border-radius: inherit;\n}')
      && klLijstCss.includes('html.palet-maquette[data-maquette-stijl="klassiek"] .google-mail-workspace.mq-schil .google-mail-row > .mail-row-block-stream {\n  border-radius: inherit;\n}')
      && mobielCss.includes("html body .google-mail-workspace.mq-schil>.mail-list-viewport:not(:has(>.google-mail-orbit[data-mail-account-resolution-empty='true'])){overflow:hidden}")
      && mobielCss.includes('html body .google-mail-workspace.mq-schil>.mail-list-viewport>.google-mail-list{overflow:hidden;border-radius:inherit;background:transparent}')
      && mobielCss.includes('padding:10px 46px 10px 12px!important;border-radius:inherit;background:transparent;'));

    const ruimteDokTsx = await readFile(join(root, 'src/tech/ruimtes/RuimteDok.tsx'), 'utf8');
    const ruimtesCss = await readFile(join(root, 'src/tech/ruimtes/ruimtes.css'), 'utf8');
    const techMaqCss = (await readFile(join(root, 'src/tech/tech-maquette.css'), 'utf8')).replace(/\r\n/g, '\n');
    check('Сповіщення стану простору (RuimteDok / .rw-dok-melding): компактна капсула-пігулка (border-radius: 999px) розміром як капсула завантаження, з автоматичним згасанням за 4 с, записом в історію загальної панелі сповіщень (emitCanonicalNotice + retain: true) і шаром під бічним меню (z-index: 230)',
      ruimteDokTsx.includes("import { emitCanonicalNotice } from '../../canoniek-meldingen';")
      && ruimteDokTsx.includes('const UITLEG_DUUR_MS = 4000;')
      && ruimteDokTsx.includes('retain: true,')
      && ruimteDokTsx.includes('alleenPaneel: true,')
      && ruimteDokTsx.includes('const timer = window.setTimeout(() => uitlegWeg(), UITLEG_DUUR_MS);')
      && ruimteDokTsx.includes("<i className='rw-dok-stip' aria-hidden='true' />")
      && ruimteDokTsx.includes("<span className='rw-dok-tekst'>{r.uitleg}</span>")
      && ruimtesCss.includes('.rw-dok-melding{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(20px + env(safe-area-inset-bottom,0px) + var(--venster-dok-onder,0px));z-index:230;display:inline-flex;align-items:center;gap:6px;width:max-content;max-width:min(280px,calc(100vw - 28px));min-height:26px;padding:3.5px 9px 3.5px 9px;border-radius:999px;')
      && ruimtesCss.includes('html body:has(.canonical-chrome.sidebar-drawer) .rw-dok-melding,')
      && techMaqCss.includes('html.palet-maquette .rw-dok-melding {\n  border-radius: 999px;')
      && techMaqCss.includes('html.palet-maquette[data-maquette-stijl="klassiek"] .rw-dok-melding {\n  border-radius: 999px;'));

    const beheerConsoleTsx = await readFile(join(root, 'src/BeheerConsoleWeergave.tsx'), 'utf8');
    const domoticaTsx = await readFile(join(root, 'src/DomoticaWeergave.tsx'), 'utf8');
    const huisPaginaTsx = await readFile(join(root, 'src/huis/HuisPagina.tsx'), 'utf8');
    const apiPlatformTsx = await readFile(join(root, 'src/ApiPlatformWeergave.tsx'), 'utf8');
    const maqOppCss = (await readFile(join(root, 'src/maquette-kern/maquette-oppervlakken.css'), 'utf8')).replace(/\r\n/g, '\n');
    check('Кнопка-капсулка підменю розділів сторінки (MaquetteAnkerRail / .mq-anker-onderbalk): розташована на початку сторінки, а на мобільних екранах (<= 700px) — безпосередньо у верхній смузі між кнопкою меню (☰) та пошуком (🔍) замість низу сторінки',
      beheerConsoleTsx.indexOf('<MaquetteAnkerRail') < beheerConsoleTsx.indexOf("<header className='admin-title'>")
      && domoticaTsx.includes("import('./huis/HuisPagina')")
      && huisPaginaTsx.includes('<MaquetteAnkerRail')
      && apiPlatformTsx.indexOf('<MaquetteAnkerRail') < apiPlatformTsx.indexOf('<h1>{heading}</h1>')
      && maqOppCss.includes('.canonical-chrome:not([data-active-service="mail"]) .canonical-workspace .mq-anker-onderbalk {\n    position: fixed;\n    top: 10px;\n    left: 58px;')
      && maqOppCss.includes('.canonical-chrome:not([data-active-service="mail"]):has(.canonical-workspace .mq-anker-onderbalk) .canonical-mobile-crumb {\n    display: none;\n  }'));

    check('Круглі кнопки оновлення й налаштувань пошти (.mail-top-refresh, .mail-top-settings), безперервне обертання кнопки оновлення та жива верхня капсула стану оновлення (.mail-ververs-kapsel) з етапами, зеленим статусом завершення, червоним статусом збою та захистом від повторних натискань',
      mobielCss.includes('html body .mail-search-submit,html body .mail-search-clear,html body .mail-top-search-tune,html body .mail-top-refresh,html body .mail-top-settings{flex:0 0 40px;aspect-ratio:1/1;border-radius:50%;width:40px;height:40px;min-width:40px;min-height:40px}')
      && !mobielCss.includes('width:36px;height:44px')
      && mobielCss.includes('@keyframes mail-ververs-draai')
      && mobielCss.includes('.mail-top-refresh svg.spin,')
      && mobielCss.includes('.mail-ververs-kapsel{')
      && mobielCss.includes(".mail-ververs-kapsel[data-fase='klaar']{background:var(--ok-vlak,#15803d);")
      && mobielCss.includes(".mail-ververs-kapsel[data-fase='fout']{background:var(--fout-vlak,#b42318);")
      && werk.includes("tekst:t('Відправлено запит…','Verzoek verzonden…')")
      && werk.includes("tekst:t('Відбувається перевірка нових листів…','Nieuwe berichten controleren…')")
      && werk.includes("tekst:t('Отримання відповіді…','Antwoord ontvangen…')")
      && werk.includes("t('Зачекайте, обробляється попередній запит…','Even geduld, het vorige verzoek wordt verwerkt…')")
      && werk.includes("t('Оновлено: нових листів немає','Bijgewerkt: geen nieuwe berichten')")
      && werk.includes("className='mail-ververs-kapsel'"));

    const aanmeldHerCss = await readFile(join(root, 'src/aanmeld-herontwerp.css'), 'utf8');
    const aanmeldAndereTsx = await readFile(join(root, 'src/AanmeldAndereOpties.tsx'), 'utf8');
    check('Сторінка входу (aanmeld-herontwerp.css / AanmeldAndereOpties.tsx): прокручуваний контейнер вікна (height: 100%; max-height: 100dvh; overflow-y: auto), нижній запас під смугу згоди .mr-toestemming та автоматичне плавне опускання до розгорнутого списку «Інші способи входу»',
      aanmeldHerCss.includes('html body main.canonical-chrome:has(.mr-sign-in){position:relative;height:100%;max-height:100dvh;overflow-x:hidden;overflow-y:auto;')
      && aanmeldHerCss.includes("body:has(.mr-toestemming) .canonical-chrome[data-surface-model='flat-content'] .canonical-content .canonical-signed-out.mr-sign-in")
      && aanmeldHerCss.includes('padding-bottom:calc(310px + env(safe-area-inset-bottom,0px));')
      && aanmeldAndereTsx.includes('doorKlikOpenRef')
      && aanmeldAndereTsx.includes("document.querySelector<HTMLElement>('.mr-toestemming')")
      && aanmeldAndereTsx.includes('houder.scrollBy({ top: delta,'));

    const aanmeldKeuzeTsx = await readFile(join(root, 'src/aanmelden/AanmeldKeuzePaneel.tsx'), 'utf8');
    const aanmeldKeuzeCss = await readFile(join(root, 'src/aanmelden/aanmeld-keuze-paneel.css'), 'utf8');
    const am3Tsx = await readFile(join(root, 'src/accountmenu-v3/AccountMenuV3.tsx'), 'utf8');
    const canMenuTsx = await readFile(join(root, 'src/CanoniekAccountMenu.tsx'), 'utf8');
    const zonderGoogleTsx = await readFile(join(root, 'src/aanmelden/AanmeldZonderGoogle.tsx'), 'utf8');
    check('Меню облікових записів (AccountMenuV3 / CanoniekAccountMenu / AanmeldKeuzePaneel): натискання кружечка «+», «Увійти в обліковий запис» або «Увійти в інший обліковий запис» відкриває всі доступні способи входу (Google, Telegram, активні способи без Google та «Інші способи входу») аналогічно до головної сторінки входу',
      aanmeldKeuzeTsx.includes("data-account-aanmeld-keuze='open'")
      && aanmeldKeuzeTsx.includes('<AanmeldTelegram')
      && aanmeldKeuzeTsx.includes('<AanmeldZonderGoogle')
      && aanmeldKeuzeTsx.includes('<AanmeldAndereOpties')
      && aanmeldKeuzeCss.includes('section.am3-aanmeld-keuze.canonical-signed-out.mr-sign-in')
      && am3Tsx.includes('<AanmeldKeuzePaneel')
      && am3Tsx.includes('wisselAanmeldKeuze')
      && canMenuTsx.includes('<AccountMenuV3')
      && zonderGoogleTsx.includes("intent: 'login' | 'replace-tab' = 'login'")
      && aanmeldAndereTsx.includes("lijst.closest('.canonical-account-panel')"));

    const startVensterTsx = await readFile(join(root, 'src/tech/ruimtes/StartVenster.tsx'), 'utf8');
    check('Вікно «Вхід у технічний простір» (StartVenster.tsx / ruimtes.css) та вікно «Підтвердіть доступ» (bevestig-toegang): триколонкова сітка плиток тривалості з піктограмами (.rs-tijden 3×2 + .rs-chip-icoon), інформаційна плашка завершення сеансу (.rs-keuze-icoon), компактні бокси без обмеження за часом із медальйонами (.rs-kaart-icoon), візуальні предмети-картки причин (REDEN_SJABLONEN + .rs-sjabloon-icoon + .rs-sjabloon-onderwerp) та візуальні предмети наслідку й хронології з двоколонковою сіткою альтернативних способів у bevestig-toegang',
      ruimtesCss.includes('.rs-tijden{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}')
      && ruimtesCss.includes('.rs-keuze{margin:2px 0 0;padding:7px 10px;border-radius:11px;')
      && ruimtesCss.includes('.rs-kaart{position:relative;display:grid;grid-template-columns:30px minmax(0,1fr);gap:9px;')
      && ruimtesCss.includes('html body .venster .tech-venster.rs .rs-sjablonen,.tech-venster.rs .rs-sjablonen,.rs-sjablonen{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:2px}')
      && ruimtesCss.includes("html .venster[data-venster='tech-ruimte-start'].is-max{")
      && startVensterTsx.includes('REDEN_SJABLONEN')
      && startVensterTsx.includes("className='rs-sjabloon-icoon'")
      && startVensterTsx.includes("className='rs-sjabloon-onderwerp'")
      && startVensterTsx.includes("const actief = reden.trim() === x;")
      && startVensterTsx.includes("className={`rs-sjabloon${actief ? ' is-actief' : ''}`}")
      && startVensterTsx.includes('aria-pressed={actief}')
      && bevestigTsx.includes("className='bevestig-toegang-onderwerpen'")
      && bevestigTsx.includes("className='bevestig-toegang-alt-icoon'")
      && bevestigCss.includes('.bevestig-toegang-alt ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}'));

    const bijlageV2Css = await readFile(join(root, 'src/bijlage-v2/bijlage-v2.css'), 'utf8');
    const weergaveCss = await readFile(join(root, 'src/bijlage-weergave/weergave.css'), 'utf8');
    const mailMobielPassendCss = await readFile(join(root, 'src/mail-mobiel-passend.css'), 'utf8');
    const postaVenstersCss = await readFile(join(root, 'src/mail/posta-vensters.css'), 'utf8');
    check('Шапка переглядача вкладень на мобільних пристроях (bijlage-v2.css / weergave.css / mail-mobiel-passend.css / posta-vensters.css): у режимі кнопки меню (.sidebar-drawer-mode) назва файла має лівий відступ під кнопку меню (☰), щоб текст не попадав під кнопку, а всі функціональні кнопки вирівнюються в один спільний рядок під назвою',
      bijlageV2Css.includes('html body .canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster])>.google-mail-attachment-preview[data-bijlage-v2][data-workbench-layout]>header.bv2-kop{flex-wrap:wrap;row-gap:2px;padding:6px 6px 4px 12px}')
      && bijlageV2Css.includes('html body .canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster])>.google-mail-attachment-preview[data-bijlage-v2][data-workbench-layout]>header.bv2-kop>.bv2-titel{flex:1 1 100%;min-height:42px;padding-left:calc(var(--canonical-command-inline-start,58px) - 6px)}')
      && bijlageV2Css.includes('html body .canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster])>.google-mail-attachment-preview[data-bijlage-v2][data-workbench-layout]>header.bv2-kop>.bv2-werkbalk{flex:1 1 100%;justify-content:space-between;flex-wrap:nowrap}')
      && weergaveCss.includes('html body .canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster]) > .google-mail-attachment-preview[data-gedeelde-weergave] > .weergave-kop .weergave-titel { min-height: 40px; justify-content: center; padding-left: calc(var(--canonical-command-inline-start, 58px) - 4px); }')
      && mailMobielPassendCss.includes('html body .canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster]) > .google-mail-attachment-preview[data-workbench-layout] > header .mail-workbench-title{min-height:40px;padding-left:calc(var(--canonical-command-inline-start,58px) - 6px);box-sizing:border-box}')
      && postaVenstersCss.includes('html[data-posta-vensters-herstel] body .canonical-chrome.sidebar-drawer-mode .google-mail-attachment-backdrop:not([data-binnen-venster]) > .google-mail-attachment-preview > header :is(.bv2-titel, .weergave-titel, .mail-workbench-title)'));

    check('Верхній якір пошуку й облікового запису (maquette-oppervlakken.css / .canonical-account-anchor): контейнер не створює зайвого другого тла, другої рамки, тіні чи внутрішніх відступів навколо кнопки або поля пошуку (.zk-trigger-mobiel, .zk-trigger)',
      maqOppCss.includes('html.palet-maquette:not([data-identiteit-maquette="aan"]) .canonical-chrome .canonical-topbar .canonical-account-anchor:not(.mr-guest-mobile-account),\nhtml.palet-maquette:not([data-identiteit-maquette="aan"]) .canonical-chrome .canonical-topbar .canonical-account-anchor.mr-guest-mobile-account > .canonical-account-menu {\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  padding: 0;\n  border-radius: 0;\n  border: 0;\n  background: transparent;\n  box-shadow: none;\n  -webkit-backdrop-filter: none;\n  backdrop-filter: none;\n}')
      && !maqOppCss.includes('.canonical-topbar .canonical-account-anchor:not(.mr-guest-mobile-account) {\n  -webkit-backdrop-filter: blur(22px)'));

    const wbMaqCss = (await readFile(join(root, 'src/werkblad/werkblad-maquette.css'), 'utf8')).replace(/\r\n/g, '\n');
    const mobUxCss = (await readFile(join(root, 'src/mobiel-ux.css'), 'utf8')).replace(/\r\n/g, '\n');
    const wbV3Tsx = await readFile(join(root, 'src/werkblad/WerkbladV3.tsx'), 'utf8');
    const canvasTsx = await readFile(join(root, 'src/werkblad/canvas/Canvas.tsx'), 'utf8');
    const canvasKernTs = await readFile(join(root, 'src/werkblad/canvas/kern.ts'), 'utf8');
    check('Робочий стіл hub/overzicht (werkblad-maquette.css / mobiel-ux.css / WerkbladV3.tsx / Canvas.tsx / kern.ts): скидання від’ємного margin-inline: 0 на .werkblad і scrollbar-gutter: auto на мобільних екранах без обрізання полів та круглої кнопки налаштувань навпіл, режим пропорційного зменшення/збільшення боксів із масштабуванням вмісту (inhoudSchaalVoor + stapProportioneel) та автоматичним зсувом нижніх сусідів (schuifLagereBurenOmlaag)',
      wbMaqCss.includes('margin-inline: 0;\n  padding: 0;')
      && mobUxCss.includes('html body .canonical-chrome.sidebar-drawer-mode .canonical-workspace{padding-left:12px!important;padding-right:12px!important;scrollbar-gutter:auto}')
      && wbV3Tsx.includes('export function inhoudSchaalVoor(')
      && wbV3Tsx.includes("data-wb3='proportioneel'")
      && wbV3Tsx.includes('beleid={proportioneel ? { proportioneel: true } : undefined}')
      && canvasTsx.includes('data-wbc-actie="kleiner"')
      && canvasTsx.includes('data-wbc-actie="groter"')
      && canvasTsx.includes('data-wbc-actie="standaard-maat"')
      && canvasKernTs.includes('export function stapProportioneel(')
      && canvasKernTs.includes('export function schuifLagereBurenOmlaag('));

    const ghOntvTs = await readFile(join(root, 'backend/uitrol-github-ontvangen.ts'), 'utf8');
    const uploadTsx = await readFile(join(root, 'src/uitrol/Oplaad.tsx'), 'utf8');
    const uploadCss = await readFile(join(root, 'src/uitrol/oplaad.css'), 'utf8');
    const geschTsx = await readFile(join(root, 'src/uitrol/Geschiedenis.tsx'), 'utf8');
    const beheerUitrolTsx = await readFile(join(root, 'src/BeheerUitrolWeergave.tsx'), 'utf8');
    const hervatTs = await readFile(join(root, 'shared/uitrol-hervatten.ts'), 'utf8');
    check('Отримання випуску з GitHub та повтор із завантаженим архівом (uitrol-github-ontvangen.ts / Oplaad.tsx / Geschiedenis.tsx / BeheerUitrolWeergave.tsx / uitrol-hervatten.ts): визначення найновішого випуску за номером версії РРРРММДД-ГГХХСС серед списку випусків (vindNieuwsteGithubRelease + haalLaatsteGithubReleaseInfo), показ визначеної останньої версії до завантаження (.ut-gh-laatste-preview), спільна шкала поступу з живим таймером (data-ut-upload-timer), кнопкою скасування (POST /api/owner/uitrol/github/annuleren), продовженням з місця зупинки через HTTP Range та дві чітко розрізнені кнопки («Спробувати знову з завантаженим архівом» і «Обрати новий пакет» з відступом .ut-hervat-keuze-rij)',
      ghOntvTs.includes('export async function vindNieuwsteGithubRelease(')
      && ghOntvTs.includes('export async function haalLaatsteGithubReleaseInfo(')
      && ghOntvTs.includes('export async function annuleerGithubReleaseOp(')
      && ghOntvTs.includes("headers.Range = `bytes=${bestaandeBytes}-`;")
      && ghOntvTs.includes("'POST /api/owner/uitrol/github/laatste'")
      && ghOntvTs.includes("'POST /api/owner/uitrol/github/annuleren'")
      && uploadTsx.includes('data-ut-gh-laatste-preview')
      && uploadTsx.includes('data-ut-gh-laatste-versie')
      && uploadTsx.includes('data-ut-upload-timer')
      && uploadTsx.includes('data-ut-gh-hervat-knop')
      && uploadTsx.includes('data-ut-laatste-geladen-archief')
      && uploadTsx.includes('data-ut-kies-nieuw-pakket-knop')
      && uploadCss.includes('.ut-gh-laatste-preview{')
      && uploadCss.includes('.ut-hervat-keuze-rij{display:flex;flex-wrap:wrap;align-items:center;gap:12px;')
      && geschTsx.includes('data-ut-tl-hervat-archief')
      && geschTsx.includes('data-ut-tl-nieuw-pakket')
      && beheerUitrolTsx.includes('naarUploadPoging')
      && (await readFile(join(root, 'src/uitrol/Oplaad.tsx'), 'utf8')).includes('ut-hervat-keuze-rij')
      && hervatTs.includes('export function laatstGeladenHervatbaarVoorstel'));

    const uitstelTsx = await readFile(join(root, 'src/MailUitstelBediening.tsx'), 'utf8');
    const uitstelCss = await readFile(join(root, 'src/mail-uitstel-bediening.css'), 'utf8');
    const lezerWerkbalkTsx = await readFile(join(root, 'src/MailLezerWerkbalk.tsx'), 'utf8');
    const planningTsx = await readFile(join(root, 'src/MailPlanningMenu.tsx'), 'utf8');
    check('Вікно відкладення листів та вибір дати в календарі (MailUitstelBediening.tsx / mail-uitstel-bediening.css / MailLezerWerkbalk.tsx / MailPlanningMenu.tsx): повна відсутність автоматичного закриття за onPointerLeave/scheduleHoverClose, ізоляція спливання подій stopBubble на порталі .mail-snooze-popover, вбудований інтерактивний календар місяця (data-mail-snooze-calendar, .mail-snooze-cal-grid, .mail-snooze-time-chips), z-index: 760 вище панелі додаткових дій ⋮ і шапки читача та збереження відкритого стану при роботі з полями дати й часу',
      !uitstelTsx.includes('scheduleHoverClose')
      && !uitstelTsx.includes('onPointerLeave')
      && uitstelTsx.includes("data-mail-snooze-calendar='true'")
      && uitstelTsx.includes("className='mail-snooze-cal-grid'")
      && uitstelTsx.includes("className='mail-snooze-time-chips'")
      && uitstelTsx.includes('onClick={stopBubble}')
      && uitstelTsx.includes('onMouseDown={stopBubble}')
      && uitstelTsx.includes('onPointerDown={stopBubble}')
      && uitstelCss.includes('.mail-snooze-popover{z-index:760;')
      && uitstelCss.includes('.mail-snooze-popover.is-custom-open{width:min(312px,calc(100dvw - 16px))}')
      && lezerWerkbalkTsx.includes("event.target.closest('.mail-snooze-popover')")
      && planningTsx.includes('pickerGuardUntilRef'));

    const ecoModelTs = (await readFile(join(root, 'shared/meldingen-ecosysteem/model.ts'), 'utf8')).replace(/\r\n/g, '\n');
    const portaalTsx = (await readFile(join(root, 'src/meldingen/ecosysteem/MeldingenPortaal.tsx'), 'utf8')).replace(/\r\n/g, '\n');
    const veegKaartTsx = (await readFile(join(root, 'src/meldingen/ecosysteem/MeldingVeegKaart.tsx'), 'utf8')).replace(/\r\n/g, '\n');
    const ecoCss = (await readFile(join(root, 'src/meldingen/ecosysteem/meldingen-ecosysteem.css'), 'utf8')).replace(/\r\n/g, '\n');
    check('Панель перегляду сповіщень (MeldingenPortaal.tsx / MeldingVeegKaart.tsx / model.ts / CanoniekMeldingencentrum.tsx / meldingen-ecosysteem.css): прочитання сповіщень за принципом чату без автозникнення з відкритої вкладки (gelezenInSessieIds + кнопка розумного очищення прочитаних data-qa-id="puls-ruim-gelezen-op"), визначення актуальності функціональних кнопок (bepaalActieBeschikbaarheid) із приховуванням неактуальних під згорнутою капсулою (actueleEigenActies) та сірим станом (.is-actie-verouderd) з поясненням причини (.mel-verouderd-reden) при розгортанні, наочна смуга вкладок за типами (.puls-type-tabs) і сортування (sorteerVolgorde), змах наліво «В архів» і направо «Непрочитане» (rechts: \'ongelezen\' + handmatigOngelezen), миттєве відкриття без затримки та верхня капсула завантаження (.puls-laad-kapsel)',
      ecoModelTs.includes("export const VEEG_ACTIES = ['gelezen', 'ongelezen', 'archief', 'uitstellen', 'uitklappen', 'geen'] as const;")
      && ecoModelTs.includes("links: 'archief',\n      rechts: 'ongelezen',")
      && ecoModelTs.includes('export function bepaalActieBeschikbaarheid(')
      && portaalTsx.includes('const gelezenInDezeSessie = gelezenInSessieIds.has(g.id);')
      && portaalTsx.includes("if (g.status !== 'nieuw' && !vereistBevestiging && !gelezenInDezeSessie) return false;")
      && portaalTsx.includes("data-qa-id='puls-type-sorteer-rij'")
      && portaalTsx.includes("data-qa-id='puls-ruim-gelezen-op'")
      && portaalTsx.includes("data-qa-id='puls-laad-kapsel'")
      && veegKaartTsx.includes('const actueleEigenActies = useMemo(')
      && veegKaartTsx.includes("className='puls-bevestig-pil is-actie-verouderd'")
      && veegKaartTsx.includes("className='mel-verouderd-reden'")
      && veegKaartTsx.includes("else if (res.actie === 'ongelezen')")
      && cnc.includes("if (ecosysteemActief) void import('./meldingen/ecosysteem/MeldingenPortaal');")
      && ecoCss.includes('.puls-laad-kapsel {')
      && ecoCss.includes('.puls-bevestig-pil.is-actie-verouderd {')
      && ecoCss.includes('.mel-verouderd-reden {'));

    check('Спливне вікно інформації про відправника біля імені в пошті (AfzenderBadge.tsx / afzenders.css): розділення взаємодії для миші та сенсора — відведення курсора миші (pointerType === "mouse") ховає вікно, тоді як на сенсорному екрані вікно закріплюється (vastDoorAanraking, data-vast-aanraking) і не пропадає при відведенні пальця, дозволяючи натискати кнопки взаємодії, а закривається повторним натисканням на піктограму, свайпом картки (bijTipPointerMove / bijTipPointerUp), кнопкою закриття (data-qa-id="afzender-tip-sluit") або торканням поза вікном',
      afzBadgeTsx.includes('const [vastDoorAanraking, setVastDoorAanraking] = useState(false);')
      && afzBadgeTsx.includes("if (soort !== 'mouse' || vastDoorAanraking) return;")
      && afzBadgeTsx.includes("data-qa-id='afzender-badge-popover'")
      && afzBadgeTsx.includes("data-vast-aanraking={vastDoorAanraking ? 'true' : 'false'}")
      && afzBadgeTsx.includes("data-qa-id='afzender-tip-sluit'")
      && afzBadgeTsx.includes('if (Math.abs(dx) >= 48 || Math.abs(dy) >= 44)')
      && afzCss.includes('.afz-tip.is-vast-aanraking')
      && afzCss.includes('.afz-tip-sluit'));

    const menuSnelheidTs = await readFile(join(root, 'shared/menu-snelheid.ts'), 'utf8');
    const menuInstVensterTsx = await readFile(join(root, 'src/MenuInstellingenVenster.tsx'), 'utf8');
    const zijbalkInstTsx = await readFile(join(root, 'src/ZijbalkInstellingen.tsx'), 'utf8');
    const mailNavModelTs = await readFile(join(root, 'src/mail/mail-navigatie-model.ts'), 'utf8');
    const mailZijbalkNavTsx = await readFile(join(root, 'src/MailZijbalkNavigatie.tsx'), 'utf8');
    const ankerRailTsx = await readFile(join(root, 'src/maquette-kern/MaquetteAnkerRail.tsx'), 'utf8');
    const omlijstingTsx = await readFile(join(root, 'src/CanoniekOmlijsting.tsx'), 'utf8');
    const mailWerkruimteTsx = await readFile(join(root, 'src/GoogleMailWerkruimte.tsx'), 'utf8');
    check('Меню сайту та пошти (CanoniekOmlijsting.tsx / MailZijbalkNavigatie.tsx / MaquetteAnkerRail.tsx / menu-snelheid.ts / mail-navigatie-model.ts / GoogleMailWerkruimte.tsx): опція автоматичного згортання меню при повторному натисканні на поточний розділ (sluitBijActief, tsv:canonical-sidebar-collapse, data-meld-schakel="sluit-bij-actief") та найперша кнопка «Усі поштові скриньки» (id: "mailboxes", order: 5, вище над «Вхідні») з об’єднаним хронологічним списком листів з усіх підключених поштових скриньок, пошуком по всіх скриньках та індивідуальними діями за sourceAccountId кожного листа',
      menuSnelheidTs.includes('sluitBijActief: true')
      && menuInstVensterTsx.includes("data-meld-schakel='sluit-bij-actief'")
      && zijbalkInstTsx.includes("schakel('sluit-bij-actief'")
      && omlijstingTsx.includes('const sluitBijActiefKlik=')
      && omlijstingTsx.includes("'tsv:canonical-sidebar-collapse'")
      && mailZijbalkNavTsx.includes("new CustomEvent('tsv:canonical-sidebar-collapse')")
      && ankerRailTsx.includes('if (alActief && isKlassiek && !ingeklapt)')
      && mailNavModelTs.includes("{ id: 'mailboxes', uk: 'Усі поштові скриньки', nl: 'Alle postbussen', zone: 'primary', order: 5 }")
      && mailWerkruimteTsx.includes("if(tabName==='mailboxes'){")
      && mailWerkruimteTsx.includes("tab==='mailboxes'?snapshot.accounts.map(item=>item.id):[accountId]")
      && mailWerkruimteTsx.includes("(searchScope==='all'||tab==='mailboxes')"));

    const cncCss = await readFile(join(root, 'src/canoniek-meldingencentrum.css'), 'utf8');
    const aftellingTs = await readFile(join(root, 'src/meldingen/aftelling.ts'), 'utf8');
    check('Спливні сповіщення як компактна однорядкова капсула (CanoniekMeldingencentrum.tsx / canoniek-meldingencentrum.css / aftelling.ts): у згорнутому стані — в один рядок (border-radius: 999px, data-kapsel-vorm="een-regel", grid-template-columns: 24px minmax(0,1fr) repeat(2,auto)) з однією кнопкою-піктограмою дії (data-qa-id="toast-actie-icoon") та кнопкою розгортання (data-qa-id="toast-uitklap-knop"), розгортання деталей і за натисканням кнопки, і за натисканням на саму капсулу з автоматичним призупиненням таймера (pauzeer("uitgeklapt", next.expanded)) та прибиранням змахом (свайпом)',
      aftellingTs.includes("export type PauzeBron = 'muis' | 'aanraking' | 'toets' | 'verborgen' | 'uitgeklapt';")
      && cnc.includes("data-kapsel-vorm='een-regel'")
      && cnc.includes("className={`canonical-notification-toast mr-toast mr-toast-kapsel")
      && cnc.includes("pauzeer('uitgeklapt', next.expanded);")
      && cnc.includes("data-qa-id='toast-actie-icoon'")
      && cnc.includes("data-qa-id='toast-uitklap-knop'")
      && cnc.includes('{active.expanded && toastSectie ?')
      && cnc.includes('{active.expanded && active.explain ?')
      && cncCss.includes('border-radius:999px;')
      && cncCss.includes('grid-template-columns:24px minmax(0,1fr) repeat(2,auto)!important'));

    const plaatsingCss = await readFile(join(root, 'src/plaatsing/plaatsing.css'), 'utf8');
    const mailGeavZoekenCss = await readFile(join(root, 'src/mail-geavanceerd-zoeken.css'), 'utf8');
    check('Вікно «Пошук і фільтри» та рухома кнопка створення листа (plaatsing.css / mail-geavanceerd-zoeken.css): під час розгортання поля «Пошук і фільтри» (.mail-advanced-search або .mail-search-filter-surface.open) кнопка «Написати» у стосі дій (.plaats-actiestapel>.plaats-gniezdo[data-plaats-knop="opstellen"]) ховається через visibility:hidden і не перекриває кнопки вікна пошуку на смартфоні чи комп’ютері, а спливні шари пошуку мають вищий z-index (462..465 > 460)',
      plaatsingCss.includes("html body:has(.mail-advanced-search) .plaats-actiestapel>.plaats-gniezdo[data-plaats-knop='opstellen']")
      && plaatsingCss.includes("html body:has(.mail-search-filter-surface.open) .plaats-actiestapel>.plaats-gniezdo[data-plaats-knop='opstellen']{visibility:hidden}")
      && mailGeavZoekenCss.includes('.mail-search-filter-surface{position:fixed;z-index:462;')
      && mailGeavZoekenCss.includes('.mail-advanced-search{position:fixed;z-index:465;')
      && mailGeavZoekenCss.includes('.mail-live-search{position:absolute;z-index:464;'));

    const uitrolGoedkeuringTs = (await readFile(join(root, 'backend/uitrol-goedkeuring.ts'), 'utf8')).replace(/\r\n/g, '\n');
    check('Сповіщення розгортання з GitHub та пристрою (uitrol-goedkeuring.ts / uitrol-github-ontvangen.ts / CanoniekMeldingencentrum.tsx): wachtMeldingSluiten закриває і «чекає схвалення», і «Випуск X із GitHub готовий до схвалення» одразу під час схвалення ключем доступу (goedkeuren), синхронізації (synchroniseer) та завершення встановлення, а клієнтський центр сповіщень не показує спливне сповіщення «готовий до схвалення» для версії, що вже схвалена, встановлюється чи встановлена (isVerouderdeUitrolWachtMelding, controleerActieveUitrolToast)',
      uitrolGoedkeuringTs.includes('await meldingenSluiten(\'uitrol\', `${v} чекає схвалення`);')
      && uitrolGoedkeuringTs.includes('await meldingenSluiten(\'uitrol\', `Випуск ${v} із GitHub готовий до схвалення`);')
      && uitrolGoedkeuringTs.includes('await wachtMeldingSluiten(v.versie);\n  for (const ov of omvatVersies) await wachtMeldingSluiten(ov);')
      && ghOntvTs.includes("`SELECT 1 FROM app.uitrol_runs WHERE versie = $1 AND staat IN ('bezig', 'klaar') LIMIT 1`")
      && cnc.includes('const isVerouderdeUitrolWachtMelding =')
      && cnc.includes('const controleerActieveUitrolToast ='));

    const canvasHooksTs = await readFile(join(root, 'src/werkblad/canvas/haken.ts'), 'utf8');
    const canvasCss = await readFile(join(root, 'src/werkblad/canvas/canvas.css'), 'utf8');
    check('Взаємодія з боксами на робочому столі (kern.ts / Canvas.tsx / haken.ts / WerkbladV3.tsx / canvas.css): кути (isHoekRand: ne, nw, se, sw) змінюють розмір пропорційно, а бокові сторони (e, w, n, s) розширюють або звужують лише ширину чи висоту (stapZijde, data-wbc-greep-soort="zijde-vrij"), права кнопка миші (як у звичайному режимі, так і в режимі редагування) та довге утримання на сенсорі в режимі редагування відкривають меню управління боксом із додатковими опціями бокса (extraActiesVoor), згортанням/приховуванням вмісту (inklappen) та прибиранням зі столу (verwijder)',
      canvasKernTs.includes('export const isHoekRand = (r?: Rand): boolean => r === \'ne\' || r === \'nw\' || r === \'se\' || r === \'sw\';')
      && canvasKernTs.includes('if (beleid.proportioneel && isHoekRand(r) && s.w > 0 && s.h > 0)')
      && canvasKernTs.includes('export function stapZijde(')
      && canvasTsx.includes("data-wbc-greep-soort={K.isHoekRand(rd) ? 'hoek-proportioneel' : 'zijde-vrij'}")
      && canvasTsx.includes('data-wbc-actie="inklappen"')
      && canvasTsx.includes('data-wbc-actie="smaller"')
      && canvasTsx.includes('data-wbc-actie="breder"')
      && canvasTsx.includes('data-wbc-actie="korter"')
      && canvasTsx.includes('data-wbc-actie="langer"')
      && canvasTsx.includes('data-wbc-actie="achtergrond"')
      && canvasHooksTs.includes('if (isTouch && !opt.current.bewerken) return;')
      && wbV3Tsx.includes('const extraActiesVoor = useCallback(')
      && wbV3Tsx.includes('extraActies={extraActiesVoor} onExtraActie={voerExtraActieUit}')
      && canvasCss.includes('.wbc-menu-kop{'));

    const tgInloggenTs = await readFile(join(root, 'backend/telegram-aanmelden/inloggen.ts'), 'utf8');
    const tgVensterTs = await readFile(join(root, 'backend/telegram-aanmelden/venster.ts'), 'utf8');
    const tgBevestigenTsx = await readFile(join(root, 'src/telegram-aanmelden/Bevestigen.tsx'), 'utf8');
    const tgAanmeldTsx = await readFile(join(root, 'src/telegram-aanmelden/AanmeldTelegram.tsx'), 'utf8');
    const veegKaartBeveiligTsx = await readFile(join(root, 'src/meldingen/ecosysteem/MeldingVeegKaart.tsx'), 'utf8');
    const ecoBeveiligCss = (await readFile(join(root, 'src/meldingen/ecosysteem/meldingen-ecosysteem.css'), 'utf8')).replace(/\r\n/g, '\n');
    const { vergelijkInlogEnBevestigContext } = await import('../../backend/telegram-aanmelden/inloggen');
    const { paginaHtml } = await import('../../backend/telegram-aanmelden/venster');
    const { bepaalInlogBevestigingsStaat, MAX_INLOG_BEVESTIG_MS } = await import('../../shared/meldingen-ecosysteem/model');

    const vglZelfde = vergelijkInlogEnBevestigContext(
      { ip: '198.51.100.10', toestel: 'Chrome 131 · Android 15', plaats: 'Brussels', land: 'BE' },
      { ip: '198.51.100.10', toestel: 'Telegram WebView · Android 15', plaats: 'Brussels', land: 'BE' },
    );
    const vglAnderToestel = vergelijkInlogEnBevestigContext(
      { ip: '198.51.100.10', toestel: 'Chrome 131 · Windows 11', plaats: 'Brussels', land: 'BE' },
      { ip: '203.0.113.55', toestel: 'Telegram · Android 15', plaats: 'Antwerp', land: 'BE' },
    );
    const htmlVensterAnder = paginaHtml(
      {
        soort: 'i',
        titel: 'Запит на вхід',
        wat: 'Вхід у «Мій простір»',
        dienst: 'hub.tarasevych.com',
        terugUrl: 'https://hub.tarasevych.com/?tg_inlog=abcdefghijkl',
        accounts: [{ koppelingId: 'kp1', naam: 'Павло', email: 'pavlo@voorbeeld.test', foto: '', letter: 'П' }],
        toestel: 'Chrome 131 · Windows 11',
        apparaat: 'Chrome/Windows',
        plaats: 'Brussels',
        land: 'BE',
        ip: '198.51.100.10',
        zelfdeToestel: false,
        anderToestelOfIp: true,
        bevestigToestel: 'Telegram · Android 15',
        bevestigPlaats: 'Antwerp',
        bevestigLand: 'BE',
        bevestigIp: '203.0.113.55',
        kandidaten: [2, 14, 29],
        aangemaaktOp: '2026-11-29T08:17:00+01:00',
        verlooptOp: '2026-11-29T08:20:00+01:00',
        stap: 'kiezen',
      } as never,
      'uk',
    );
    check('Вхід і підтвердження через Telegram та геолокація на одному чи різних пристроях (inloggen.ts / venster.ts / Bevestigen.tsx / AanmeldTelegram.tsx): vergelijkInlogEnBevestigContext розрізняє вхід і підтвердження на тому самому пристрої (zelfdeToestel=true) та на різних пристроях/IP (zelfdeToestel=false, anderToestelOfIp=true); вікно підтвердження дозволяє надати геолокацію прямо у внутрішньому оглядачі Telegram (POST /api/telegram/venster/plaats, id="plaats-hier") і супроводжує кнопкою «Повернутися на сайт» (id="terug-naar-site"), згортає додаткові варіанти під «Запропонувати ще опції» (data-meer-opties="1", data-meer-opties-knop="1") та окремо показує пристрій/IP входу і пристрій/IP підтвердження (data-inlog-herkomst="1", data-bevestig-herkomst="1")',
      vglZelfde.zelfdeToestel === true
      && vglZelfde.anderToestelOfIp === false
      && vglAnderToestel.zelfdeToestel === false
      && vglAnderToestel.anderToestelOfIp === true
      && tgInloggenTs.includes('export async function inlogVensterPlaats(')
      && tgVensterTs.includes("'POST /api/telegram/venster/plaats'")
      && tgVensterTs.includes('id="plaats-hier"')
      && tgVensterTs.includes('id="terug-naar-site"')
      && tgVensterTs.includes('data-meer-opties="1"')
      && htmlVensterAnder.includes('data-inlog-herkomst="1"')
      && htmlVensterAnder.includes('data-bevestig-herkomst="1"')
      && htmlVensterAnder.includes('Підтвердження з')
      && htmlVensterAnder.includes('198.51.100.10')
      && htmlVensterAnder.includes('203.0.113.55')
      && tgBevestigenTsx.includes("data-meer-opties-knop='1'")
      && tgAanmeldTsx.includes('Повернутися на сайт'));

    const nuTest = 1_800_000_000_000;
    const staatVers = bepaalInlogBevestigingsStaat(
      {
        id: 'm-vers',
        titel: 'Новий вхід на новому пристрої',
        bericht: 'Вхід — спосіб: Google',
        aangemaaktOp: nuTest - 10 * 60_000,
        meta: { link: 'https://id.tarasevych.com/sessions?apparaat=11111111-2222-3333-4444-555555555555' },
      },
      { nu: nuTest },
    );
    const staatOud = bepaalInlogBevestigingsStaat(
      {
        id: 'm-oud',
        titel: 'Новий вхід на новому пристрої',
        bericht: 'Вхід — спосіб: Google',
        aangemaaktOp: nuTest - MAX_INLOG_BEVESTIG_MS - 60_000,
      },
      { nu: nuTest },
    );
    const staatOvergang = bepaalInlogBevestigingsStaat(
      {
        id: 'm-overgang',
        titel: 'Перший вхід на цьому пристрої після оновлення безпеки',
        bericht: 'Пристрій ви вже використовували раніше.',
        aangemaaktOp: nuTest - 5 * 60_000,
      },
      { nu: nuTest },
    );
    const staatLatereAct = bepaalInlogBevestigingsStaat(
      {
        id: 'm-1',
        titel: 'Новий вхід на новому пристрої',
        aangemaaktOp: nuTest - 60_000,
        meta: { apparaatId: '11111111-2222-3333-4444-555555555555' },
      },
      {
        nu: nuTest,
        stroom: [
          {
            id: 'm-2',
            titel: 'Пристрій підтверджено',
            bron: 'apparaat.bevestigd',
            aangemaaktOp: nuTest - 10_000,
            meta: { apparaatId: '11111111-2222-3333-4444-555555555555' },
          },
        ],
      },
    );
    const menuMeldTsx = await readFile(join(root, 'src/MenuMeldingen.tsx'), 'utf8');
    check('Розумні сповіщення безпеки про вхід («Це були ви?») та кольорові кнопки «Це я» (зелена) / «Це не я» (червона) (model.ts / MeldingVeegKaart.tsx / MenuMeldingen.tsx / MeldingUitleg.tsx / meldingen-v2.css): bepaalInlogBevestigingsStaat показує обидві кнопки (toonDitWasIk=true, toonNietIk=true) для свіжого нового пристрою, але прибирає зайву кнопку «Це я» (toonDitWasIk=false, залишаючи лише червону захисну кнопку «Це не я» toonNietIk=true) для вже відомих/постійних пристроїв, після пізнішої підтвердженої активності або після 24 годин; кнопки узгоджені кольорами (зелена is-goed для «Це я» та червона is-fout/is-gevaar для «Це не я»)',
      staatVers.toonDitWasIk === true
      && staatVers.toonNietIk === true
      && staatOud.toonDitWasIk === false
      && staatOud.toonNietIk === true
      && staatOud.redenGeenDitWasIk === 'verlopen-venster'
      && staatOvergang.toonDitWasIk === false
      && staatOvergang.toonNietIk === true
      && staatOvergang.redenGeenDitWasIk === 'al-bekend'
      && staatLatereAct.toonDitWasIk === false
      && staatLatereAct.toonNietIk === true
      && staatLatereAct.redenGeenDitWasIk === 'latere-activiteit'
      && veegKaartTsx.includes('inlogBevestigingsStaat.toonDitWasIk')
      && veegKaartTsx.includes("data-qa-id='puls-kaart-niet-ik'")
      && veegKaartTsx.includes("data-qa-id='puls-kaart-was-ik'")
      && menuMeldTsx.includes('bevStaat.toonDitWasIk&&')
      && veegKaartBeveiligTsx.includes('puls-bevestig-pil is-goed')
      && veegKaartBeveiligTsx.includes('puls-bevestig-pil is-fout')
      && ecoBeveiligCss.includes('.puls-bevestig-pil.is-goed {')
      && ecoBeveiligCss.includes('.puls-bevestig-pil.is-fout {'),
      JSON.stringify({ staatVers, staatOud, staatOvergang, staatLatereAct }));

    const bijlageWerkbalkTsx = await readFile(join(root, 'src/bijlage-v2/BijlageWerkbalk.tsx'), 'utf8');
    const pdfWerkbalkTsx = await readFile(join(root, 'src/bijlage-v2/PdfWerkbalk.tsx'), 'utf8');
    const { begrensPaginaNummer } = await import('../../src/bijlage-v2/PdfWerkbalk');
    check('Об’єднаний єдиний рядок функціональних кнопок шапки переглядача документів та нижній центральний розумний боксик сторінок (BijlageWerkbalk.tsx / PdfWerkbalk.tsx / bijlage-v2.css): кнопки масштабу та підгонки PDF вбудовуються через портал у слот .bv2-werkbalk-pdf-slot в одному спільному ряду з діями вкладення (.bv2-werkbalk) без третього верхнього рядка, а показник і перемикач сторінок (1 / N) винесено в компактний боксик унизу по центру (.bv2-pagina-onderpil) з автоматичним обмеженням номера сторінки діапазоном 1..totaal (begrensPaginaNummer), плавним автоприховуванням під час читання та повним блокуванням зникнення під час введення номера сторінки (data-invoer-actief="ja")',
      bijlageWerkbalkTsx.includes("<div className='bv2-werkbalk-pdf-slot' data-bv2='pdf-kop-slot' />")
      && pdfWerkbalkTsx.includes('createPortal(bovenGereedschap, kopSlot)')
      && pdfWerkbalkTsx.includes("className='bv2-pagina-onderpil'")
      && pdfWerkbalkTsx.includes("data-bv2='pdf-pagina-onderpil'")
      && pdfWerkbalkTsx.includes("data-zichtbaar={zichtbaar ? 'ja' : 'nee'}")
      && pdfWerkbalkTsx.includes("data-invoer-actief={invoerFocus ? 'ja' : 'nee'}")
      && bijlageV2Css.includes('.bv2-pagina-onderpil{')
      && bijlageV2Css.includes(".bv2-pagina-onderpil[data-zichtbaar='nee']:not([data-invoer-actief='ja']){")
      && bijlageV2Css.includes(".bv2-pagina-onderpil[data-invoer-actief='ja']{")
      && begrensPaginaNummer('25', 10, 3) === 10
      && begrensPaginaNummer('0', 10, 3) === 3
      && begrensPaginaNummer('7', 10, 1) === 7);

    check('Чисте фокусоване вікно «Підтвердіть доступ» (bevestig-toegang.tsx / bevestig-toegang.css): офіційні брендові логотипи способів підтвердження через MethodeMerk із єдиного реєстру src/merk (MethodeIcoon для telegram та google), приховування електронної пошти за замовчуванням із розгортанням за натисканням на ім’я профілю (data-account-naam-knop="1", .bevestig-toegang-naam-knop), більша піктограма дії (44×44 px, .bevestig-toegang-cat-icoon.is-groot) із коротким гаслом у 2–3 слова (KORT_FOCUS_TITEL, data-focus-titel="1") та згортанням наслідку/хронології під маленьку кнопку-капсулу «і» (data-info-knop="actie"), приховування великих текстів попереджень і порад під кнопку-капсулу «і» способу підтвердження (data-info-knop="methode", data-info-overzicht="methode"), тонкі заокруглені капсульні кнопки альтернативних способів у рядок (.bevestig-toegang-alt-pil, border-radius: 999px) із фірмовим оформленням Telegram/Google та виразна червона капсульна кнопка «Скасувати» (.bevestig-toegang-annuleer.is-gevaar)',
      bevestigTsx.includes("import MethodeMerk from '../merk/MethodeMerk';")
      && bevestigTsx.includes("export function MethodeIcoon({ methode, maat = 17 }")
      && bevestigTsx.includes("<MethodeMerk merk='telegram' naam='Telegram'")
      && bevestigTsx.includes("<MethodeMerk merk='google' naam='Google'")
      && bevestigTsx.includes("data-account-naam-knop='1'")
      && bevestigTsx.includes("data-focus-titel='1'")
      && bevestigTsx.includes("data-info-knop='actie'")
      && bevestigTsx.includes("data-info-knop='methode'")
      && bevestigTsx.includes("data-info-overzicht='methode'")
      && bevestigTsx.includes("className='bevestig-toegang-annuleer is-gevaar'")
      && bevestigTsx.includes("uitrol: ['Підтвердження оновлення', 'Update bevestigen']")
      && bevestigTsx.includes("aanmelden: ['Підтвердження входу', 'Aanmelding bevestigen']")
      && bevestigCss.includes('.bevestig-toegang-info-pil{')
      && bevestigCss.includes(".bevestig-toegang-alt button[data-methode='telegram']{")
      && bevestigCss.includes(".bevestig-toegang-alt button[data-methode='google']{")
      && bevestigCss.includes('border:1px solid color-mix(in srgb,var(--danger,#d4383b) 48%'));

    const uitrolBandTsx = await readFile(join(root, 'src/platform/UitrolAchtergrondBand.tsx'), 'utf8');
    const uitrolBandCss = await readFile(join(root, 'src/platform/uitrol-achtergrond-band.css'), 'utf8');
    const { begrensBandPlek } = await import('../../src/platform/uitrol-achtergrond-beheer');
    const pBegrensd = begrensBandPlek({ x: 9999, y: -50 }, 390, 800, 240, 44);
    check('Компактна переміщувана капсула фонового оновлення з двокроковою кнопкою скасування/приховування (UitrolAchtergrondBand.tsx / uitrol-achtergrond-band.css): вузький овальний розмір капсули (max-width: min(264px, calc(100vw - 20px)), у згорнутому стані — min(238px, calc(100vw - 20px))), вільне перетягування по вікну за ручку/край (data-ut-band-greep="1", begrensBandPlek, збереження в sessionStorage) із швидким поверненням на початкове місце (data-ut-band-herstel-plek="1" або подвійне натискання) та кнопка хрестика (data-ut-band-sluit-knop="1"), яка при першому натисканні розгортає вузьку овальну капсулу підтвердження з 5-секундним таймером (data-ut-band-bevestig="ja", data-ut-band-bevestig-ja="1", data-ut-band-bevestig-nee="1") для захисту від випадкового скасування',
      uitrolBandTsx.includes('export { begrensBandPlek, type BandPlek };')
      && uitrolBandTsx.includes("data-ut-band-greep='1'")
      && uitrolBandTsx.includes("data-ut-band-herstel-plek='1'")
      && uitrolBandTsx.includes("data-ut-band-sluit-knop='1'")
      && uitrolBandTsx.includes("data-ut-band-bevestig='ja'")
      && uitrolBandTsx.includes("data-ut-band-bevestig-ja='1'")
      && uitrolBandTsx.includes("data-ut-band-bevestig-nee='1'")
      && uitrolBandCss.includes('max-width: min(264px, calc(100vw - 20px));')
      && uitrolBandCss.includes('max-width: min(238px, calc(100vw - 20px));')
      && uitrolBandCss.includes('.ut-bg-bevestig-pil {')
      && !/#[0-9a-f]{3,8}\b/i.test(uitrolBandCss)
      && pBegrensd.x === 142
      && pBegrensd.y === 8,
      JSON.stringify(pBegrensd));

    const mailDocTsx = await readFile(join(root, 'src/MailDocumentBewerker.tsx'), 'utf8');
    const mailDocCss = await readFile(join(root, 'src/mail-document.css'), 'utf8');
    const {
      PEN_SOORTEN,
      HANDTEKENING_KLEUREN,
      berekenPenStijl,
      normaliseerPaginaStreken,
      verplaatsHandtekeningKader,
      herschaalHandtekeningKader,
    } = await import('../../src/mail-handtekening-gereedschap');
    const stPotlood = berekenPenStijl('potlood', 4, 90);
    const stMarkeer = berekenPenStijl('markeerstift', 4, 90);
    const normRes = normaliseerPaginaStreken(
      [{ punten: [{ x: 20, y: 30 }, { x: 40, y: 38 }] }],
      0.7,
    );
    const startKader = { x: 50, y: 50, w: 20, h: 10 };
    const hoekSchaal = herschaalHandtekeningKader(startKader, 'se', 10, 5);
    const zijSchaalOost = herschaalHandtekeningKader(startKader, 'e', 12, 8);
    const zijSchaalZuid = herschaalHandtekeningKader(startKader, 's', 12, 6);
    const verplaatst = verplaatsHandtekeningKader(startKader, 80, -80);
    check('Повноцінна система накладання підпису безпосередньо на сторінці документа (MailDocumentBewerker.tsx / mail-handtekening-gereedschap.ts / mail-document.css): 1) прибрано окреме бічне поле малювання (.mail-signature-pad) — розпис виконується мишкою або пальцем прямо на аркуші документа (.mail-doc-page.is-direct-tekenen, .mail-doc-live-tekening); 2) вибір типу інструмента письма (олівець, ручка, фломастер, маркер — data-pen-soort, PEN_SOORTEN), клиноподібний повзунок товщини з реальною градацією від вузького до широкого (.mail-taper-wedge, data-pen-dikte-schuif="1") та кружечком живої товщини (data-pen-dikte-stip="1"), інтенсивність (data-pen-intensiteit-schuif="1"), палітра кольорів і масштаб документа (data-doc-zoom-in="1", data-doc-zoom-uit="1"); 3) після розпису підпис стає інтерактивним боксом (data-handtekening-kader="1") із верхньою ручкою з трьома смужками (data-handtekening-verplaats-greep="1", .mail-doc-drie-streepjes), кнопкою зміни кольору вже поставленого підпису (data-handtekening-kleur-knop="1", data-handtekening-kleur-menu="1"), пропорційним масштабуванням за 4 кути (nw, ne, sw, se) та розширенням/звуженням за боки (w, e, n, s)',
      !mailDocTsx.includes("className='mail-signature-pad'")
      && !mailDocTsx.includes('className="mail-signature-pad"')
      && mailDocTsx.includes('is-direct-tekenen')
      && mailDocTsx.includes('data-pen-soort-groep="1"')
      && mailDocTsx.includes('data-pen-dikte-schuif="1"')
      && mailDocTsx.includes('data-pen-dikte-stip="1"')
      && mailDocTsx.includes('className="mail-taper-wedge"')
      && mailDocTsx.includes('data-pen-intensiteit-schuif="1"')
      && mailDocTsx.includes('data-doc-zoom-groep="1"')
      && mailDocTsx.includes('data-handtekening-kader="1"')
      && mailDocTsx.includes('data-handtekening-verplaats-greep="1"')
      && mailDocTsx.includes('className="mail-doc-drie-streepjes"')
      && mailDocTsx.includes('data-handtekening-kleur-knop="1"')
      && mailDocTsx.includes('data-handtekening-kleur-menu="1"')
      && mailDocCss.includes('.mail-taper-wedge')
      && mailDocCss.includes('.mail-doc-kader-greep.is-se')
      && mailDocCss.includes('.mail-doc-kader-greep.is-e')
      && PEN_SOORTEN.length === 4
      && HANDTEKENING_KLEUREN.length >= 6
      && stMarkeer.lijnDiktePx > stPotlood.lijnDiktePx
      && stMarkeer.alfa < stPotlood.alfa
      && normRes !== null
      && normRes.kader.x === 30
      && Math.abs(hoekSchaal.w / hoekSchaal.h - startKader.w / startKader.h) < 0.05
      && hoekSchaal.w > startKader.w
      && zijSchaalOost.w === 32
      && zijSchaalOost.h === startKader.h
      && zijSchaalZuid.w === startKader.w
      && zijSchaalZuid.h === 16
      && verplaatst.x === 90
      && verplaatst.y === 5,
      JSON.stringify({ stPotlood, stMarkeer, normRes, hoekSchaal, zijSchaalOost, zijSchaalZuid, verplaatst }));

    const { bepaalGithubOvergangStaat, bepaalGithubVersieActieStaat } = await import('../../src/platform/uitrol-achtergrond-beheer');
    const stActief = bepaalGithubVersieActieStaat({
      doelVersie: '20261129-125137',
      actieveVersie: '20261129-125137',
      hoogsteVersie: '20261129-133901',
      pakketAanwezigOpServer: false,
    });
    const stOpServer = bepaalGithubVersieActieStaat({
      doelVersie: '20261129-131406',
      actieveVersie: '20261129-125137',
      hoogsteVersie: '20261129-133901',
      pakketAanwezigOpServer: true,
    });
    const stTussenVrij = bepaalGithubVersieActieStaat({
      doelVersie: '20261129-131406',
      actieveVersie: '20261129-125137',
      hoogsteVersie: '20261129-133901',
      pakketAanwezigOpServer: false,
    });
    const stLaatsteVrij = bepaalGithubVersieActieStaat({
      doelVersie: '20261129-133901',
      actieveVersie: '20261129-125137',
      hoogsteVersie: '20261129-133901',
      pakketAanwezigOpServer: false,
    });
    check('Розумний мінімалістичний розділ завантаження з GitHub Releases (Oplaad.tsx / oplaad.css / uitrol-github-ontvangen.ts / uitrol-achtergrond-beheer.ts): 1) приховування громіздкого опису під кнопку-капсулу «і» (data-ut-gh-info-knop="1"); 2) чіткі мітки встановленої (data-ut-gh-actief-chip), останньої та проміжних версій (data-ut-gh-rol-chip) і компактний згортаний список вибору проміжних та останнього випусків без ручного введення (data-ut-gh-lijst-knop="1", .ut-gh-versie-lijst з max-height: 176px); 3) захист від повторного завантаження вже встановленої або вже завантаженої на сервер версії (bepaalGithubVersieActieStaat, сіра кнопка data-ut-gh-grijs-knop="1", пояснення data-ut-gh-blokkade-uitleg="1" та послідовність видалення збереженого архіву перед перезавантаженням data-ut-gh-verwijder-eerst="1"); 4) кнопка в стилі GitHub з переливним різнокольоровим кантиком під час завантаження (.ut-gh-hoofdknop.is-bezig-rand, data-ut-gh-bezig-rand="1"), компактний червоний хрестик скасування (.ut-gh-x-knop) із двокроковою овальною капсулою підтвердження та 5-секундним таймером (data-ut-gh-bevestig-pil="1", data-ut-gh-bevestig-ja="1") і телеметрією відсотків, мегабайтів та швидкості (data-ut-gh-mb-teller, data-ut-gh-snelheid)',
      uploadTsx.includes("data-ut-gh-info-knop='1'")
      && (uploadTsx.includes('data-ut-gh-actief-chip') || uploadTsx.includes('data-ut-gh-laatste-versie'))
      && uploadTsx.includes('data-ut-gh-rol-chip')
      && uploadTsx.includes("data-ut-gh-lijst-knop='1'")
      && uploadTsx.includes("data-ut-gh-versie-lijst='1'")
      && uploadTsx.includes("data-ut-gh-bezig-rand='1'")
      && (uploadTsx.includes("data-ut-gh-grijs-knop='1'") || uploadTsx.includes('data-ut-gh-statuschip'))
      && uploadTsx.includes("data-ut-gh-verwijder-eerst='1'")
      && uploadTsx.includes("data-ut-gh-bevestig-pil='1'")
      && uploadTsx.includes('data-ut-gh-mb-teller')
      && uploadCss.includes('.ut-gh-hoofdknop.is-bezig-rand{')
      && uploadCss.includes('.ut-gh-versie-lijst{')
      && ghOntvTs.includes('uitgaven,')
      && stActief.rol === 'geinstalleerd'
      && stActief.kanOphalen === false
      && stActief.blokkadeReden === 'al-geinstalleerd'
      && stOpServer.rol === 'tussen'
      && stOpServer.kanOphalen === false
      && stOpServer.kanHervattenZonderDownload === true
      && stOpServer.kanVerwijderenVanServer === true
      && stOpServer.blokkadeReden === 'al-op-server'
      && stTussenVrij.rol === 'tussen'
      && stTussenVrij.kanOphalen === true
      && stLaatsteVrij.rol === 'laatste'
      && stLaatsteVrij.kanOphalen === true,
      JSON.stringify({ stActief, stOpServer, stTussenVrij, stLaatsteVrij }));

    const voorcontroleTs = await readFile(join(root, 'backend/uitrol-voorcontrole.ts'), 'utf8');
    const ovStart = bepaalGithubOvergangStaat({
      busyGhStart: true,
      ghBezig: null,
      overgangVersie: '',
      doelVersie: '20261129-140513',
    });
    const ovOphalen = bepaalGithubOvergangStaat({
      busyGhStart: false,
      ghBezig: {
        id: 'gh-1',
        repo: 'Tarasevych/hub',
        tag: '20261129-140513',
        versie: '20261129-140513',
        ontvangenBytes: 34_000_000,
        totaalBytes: 55_000_000,
        pct: 62,
        fase: 'ophalen',
        substap: 'stream',
        substapUk: 'Отримання потоку архіву з GitHub (62%)…',
        substapNl: 'Archiefstroom uit GitHub ontvangen (62%)…',
        uk: '',
        nl: '',
        bijgewerktOp: '2026-11-29T14:05:30Z',
      },
      overgangVersie: '20261129-140513',
      doelVersie: '20261129-140513',
    });
    const ovVoorcontrole = bepaalGithubOvergangStaat({
      busyGhStart: false,
      ghBezig: {
        id: 'gh-1',
        repo: 'Tarasevych/hub',
        tag: '20261129-140513',
        versie: '20261129-140513',
        ontvangenBytes: 55_000_000,
        totaalBytes: 55_000_000,
        pct: 100,
        fase: 'voorcontrole',
        substap: 'geheimen-risico',
        substapUk: 'Сканування 2450 файлів на секрети та чутливі зміни…',
        substapNl: '2450 bestanden scannen op geheimen en gevoelige wijzigingen…',
        uk: '',
        nl: '',
        bijgewerktOp: '2026-11-29T14:05:38Z',
      },
      overgangVersie: '20261129-140513',
      doelVersie: '20261129-140513',
    });
    const ovBrug = bepaalGithubOvergangStaat({
      busyGhStart: false,
      ghBezig: null,
      overgangVersie: '20261129-140513',
      doelVersie: '20261129-140513',
    });
    check('Безперервний живий процес завантаження та перевірки випуску з GitHub без «сірої паузи» в конвеєрі (Oplaad.tsx / uitrol-achtergrond-beheer.ts / uitrol-github-ontvangen.ts / uitrol-voorcontrole.ts): 1) bepaalGithubOvergangStaat веде конвеєр 8 етапів без розриву від «Вимоги» (knoop="vereisten" одразу після натискання кнопки) через «Завантаження» (knoop="upload" під час отримання потоку) до «Перевірка сайту» (knoop="controle" під час розпакування, звірки SHA-256, TRACE-001, міграцій і секретів та в перехідному мості до появи пропозиції wacht-op-goedkeuring); 2) pakketVoorcontrole звітує живі підетапи через onStap/meldStap (structuur-lijst, uitpakken, metadata-manifest, ontwikkelarchief, scripts-bouwen, migraties, geheimen-risico); 3) картка поступу виводить живий рядок поточного підетапу (data-ut-gh-substap="1") та чіп активної перевірки сайту (data-ut-gh-voorcontrole-chip="1")',
      uploadTsx.includes('bepaalGithubOvergangStaat')
      && uploadTsx.includes("data-ut-gh-substap='1'")
      && uploadTsx.includes("data-ut-gh-voorcontrole-chip='1'")
      && uploadCss.includes('.ut-gh-substap-regel{')
      && voorcontroleTs.includes('onStap?: VoorcontroleStapCallback')
      && voorcontroleTs.includes("meldStap('uitpakken'")
      && voorcontroleTs.includes("meldStap('geheimen-risico'")
      && ghOntvTs.includes('zetSubstap(')
      && ovStart.actief === true
      && ovStart.knoop === 'vereisten'
      && ovOphalen.actief === true
      && ovOphalen.knoop === 'upload'
      && ovOphalen.pct === 62
      && ovVoorcontrole.actief === true
      && ovVoorcontrole.knoop === 'controle'
      && ovVoorcontrole.pct === 100
      && ovVoorcontrole.detailUk.includes('Сканування')
      && ovBrug.actief === true
      && ovBrug.knoop === 'controle',
      JSON.stringify({ ovStart, ovOphalen, ovVoorcontrole, ovBrug }));

    const tgUitlegMod = await import('../../backend/uitrol-telegram-uitleg');
    const tgBotTs = await readFile(join(root, 'backend/uitrol-telegram.ts'), 'utf8');
    const tgArchiefTsx = await readFile(join(root, 'src/uitrol/TelegramArchief.tsx'), 'utf8');
    const pakketActiesTsx = await readFile(join(root, 'src/uitrol/PakketActies.tsx'), 'utf8');
    const geschiedenisTsx = await readFile(join(root, 'src/uitrol/Geschiedenis.tsx'), 'utf8');

    const proefManifestInfo = {
      versie: '20261129-151000',
      commit: '70d46d9d73c173d47451b136345d0cb061db1a08',
      commitStatus: 'git' as const,
      zonderGitReden: null,
      releaseCommit: '70d46d9d73c173d47451b136345d0cb061db1a08',
      auteur: 'Tarasevych Pavlo <tarasevych.pavlo@gmail.com>',
      agent: 'gemini',
      samenvatting: 'Центр керування оновленнями в Telegram-боті',
      manifest: {
        schema: 1 as const,
        versie: '20261129-151000',
        aangemaakt: '2026-11-29T15:10:00Z',
        herkomst: 'Tarasevych/hub@feature/site-001-20261125-232500',
        auteur: 'Tarasevych Pavlo <tarasevych.pavlo@gmail.com>',
        zonderAi: false,
        deelnemers: [
          { soort: 'mens' as const, naam: 'Tarasevych Pavlo', rollen: ['auteur' as const, 'controle' as const] },
          {
            soort: 'ai' as const,
            naam: 'gemini',
            platform: 'Google Antigravity',
            tool: 'Antigravity',
            model: { id: 'Gemini 4 Argon Low', versie: '2026-11', bron: 'omgeving' as const },
            rollen: ['ontwikkeling' as const, 'testen' as const, 'verpakken' as const],
          },
        ],
        beschrijving: {
          uk: {
            titel: 'Інтерактивний бот оновлень та архівів у Telegram',
            samenvatting: 'Додано багату публікацію випусків, меню вибору з GitHub, приймання .tar.gz та захист від чужих чатів.',
            wijzigingen: ['Блок Де результат і фото До/Після'],
            fixes: ['Захист leaveChat від чужих каналів'],
            beperkingen: [],
            instructies: 'Перевірте меню /menu у боті.',
          },
          nl: {
            titel: 'Interactieve update- en archiefbot in Telegram',
            samenvatting: 'Rijke uitgavekaart, GitHub-keuzemenu, .tar.gz-ontvangst en bescherming tegen vreemde chats toegevoegd.',
            wijzigingen: ['Resultaatblok en foto’s Vóór/Na'],
            fixes: ['Bescherming met leaveChat tegen vreemde kanalen'],
            beperkingen: [],
            instructies: 'Controleer het /menu in de bot.',
          },
        },
        bijdragen: [
          {
            taakId: 'SITE-001',
            tijd: '2026-11-29T15:10:00Z',
            soort: 'herwerkt' as const,
            wie: { soort: 'ai' as const, naam: 'gemini', model: 'Gemini 4 Argon Low', platform: 'Google Antigravity' },
            wat: { uk: 'Розширено центр керування оновленнями в Telegram-боті' },
            tak: 'feature/site-001-20261125-232500',
            pr: 214,
          },
        ],
      },
    };
    const rijkeKaart = tgUitlegMod.bouwRijkeTelegramUitgaveKaart(proefManifestInfo, {
      pakketSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      pakketBytes: 56_623_104,
      tussenUitgaven: [{ versie: '20261129-144345', titelUk: 'Живий поступ перевірки конвеєра' }],
      schermafdrukken: [{ voorNaam: 'p47-telegram-uitrol-bot-voor.png', naNaam: 'p47-telegram-uitrol-bot-na.png' }],
    });

    check('Інтерактивний центр керування оновленнями та публікаціями в Telegram-боті @Tarasevych_MijnRuimte_UitrolBot (uitrol-telegram-uitleg.ts / uitrol-telegram.ts / TelegramArchief.tsx / PakketActies.tsx / Geschiedenis.tsx): 1) bouwRijkeTelegramUitgaveKaart формує охайне повідомлення з графами «Де результат», «Гілка та запит на злиття», «Випуск на GitHub Releases», «Архів установлення», «Контрольна сума (SHA-256)», «Пакет передачі», проміжними випусками та фотографіями «До і Після»; 2) бот підтримує інтерактивне меню (/menu, /releases, /archieven, /upload, ut:gh_lijst, ut:gh_haal:*, ut:arch_lijst, ut:upload_hulp), приймає надісланий власником архів .tar.gz (verwerkTelegramPakketUpload + pakketVoorcontrole) та захищений режимами дозволів (volledig_beheer / alleen_publicatie), перевіркою Telegram user_id власника й автоматичним виходом із чужих чатів (leaveChat); 3) в Історії розгортань та діях пакета відображається статус і кнопки публікації в Telegram поруч із GitHub',
      rijkeKaart.includes('Де результат / Waar is het resultaat:')
      && rijkeKaart.includes('Гілка та запит на злиття / Tak en samenvoegingsverzoek: feature/site-001-20261125-232500 · запит на злиття № 214 (https://github.com/Tarasevych/hub/pull/214)')
      && rijkeKaart.includes('Випуск на GitHub Releases / Uitgave op GitHub Releases: https://github.com/Tarasevych/hub/releases/tag/20261129-151000')
      && rijkeKaart.includes('Архів установлення / Installatiearchief: mijn-ruimte-20261129-151000.tar.gz')
      && rijkeKaart.includes('Контрольна сума / Controlesom (SHA-256): e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
      && rijkeKaart.includes('Пакет передачі / Overdrachtspakket: mijn-ruimte-20261129-151000-gemini-overdracht.zip')
      && rijkeKaart.includes('Також охоплює попередні проміжні випуски (1)')
      && rijkeKaart.includes('p47-telegram-uitrol-bot-voor.png')
      && rijkeKaart.includes('Gemini 4 Argon Low')
      && tgBotTs.includes('verwerkTelegramPakketUpload')
      && tgBotTs.includes('verlaatVreemdeChatIndienNodig')
      && tgBotTs.includes("'leaveChat'")
      && tgBotTs.includes("knop.startsWith('ut:gh_haal:')")
      && tgBotTs.includes('vindLaatsteSchermafdrukkenParen')
      && tgArchiefTsx.includes('data-ut-tg-beveiliging-modus')
      && tgArchiefTsx.includes('data-ut-tg-auto-verlaat')
      && tgArchiefTsx.includes('data-ut-tg-voorbeeld-kaart')
      && pakketActiesTsx.includes('data-ut-tg-publiceer-run')
      && geschiedenisTsx.includes('data-ut-telegram-merk'));

    const { PULS_TYPE_FILTERS, pasPulsTypeFilterToe } = await import('../../shared/meldingen-puls/kern');
    const proefTgGeb = {
      kanaal: 'beveiliging' as const,
      bron: 'telegram.aanmelden',
      titel: 'Підтвердження входу через Telegram',
      bericht: '',
      contextLabel: 'Telegram',
      subdomein: 'id' as const,
    };
    const proefUitrolGeb = {
      kanaal: 'systeem' as const,
      bron: 'uitrol.github',
      titel: 'Випуск 20261129-152155 готовий до схвалення',
      bericht: '',
      contextLabel: 'Система',
      subdomein: 'admin' as const,
    };
    const proefGhGeb = {
      kanaal: 'github' as const,
      bron: 'github.release',
      titel: 'GitHub Release 20261129-152155',
      bericht: '',
      contextLabel: 'GitHub',
      subdomein: 'github' as const,
    };

    check('Тонкі капсульні кнопки фільтрів сповіщень (25 px), згортана палітра всіх 15 видів/служб з автозгортанням при виборі та брендове оформлення кнопок GitHub/Telegram/Gmail (MeldingenPortaal.tsx / meldingen-ecosysteem.css / shared/meldingen-puls/kern.ts): 1) за замовчуванням панель фільтрів згорнута в один тонкий рядок (typeFilterOpen=false, data-type-lade-open, data-qa-id="puls-type-trekker") із компактною капсулою сортування (width: auto; max-width: 122px; min-height: 25px) та капсулою очищення прочитаних (height: 25px); 2) розкривна палітра PULS_TYPE_FILTERS (15 видів і служб: alle, beveiliging, telegram, github, uitrol, mail, ai, systeem, cloud, mcp, huis, pc_agent, extensie, app, pagina) використовує офіційні логотипи <Merk> (github, telegram, gmail, gemini, docker, googledrive, homeassistant, passkey) та автоматично згортається після вибору будь-якого фільтра (setTypeFilterOpen(false)); 3) селектори підвищеної специфічності (.mel-ecosysteem-portaal.puls-portaal .mel-filters .mel-kanaal-chip.puls-type-tab) захищають кнопки-капсули та кнопку Спокійного зведення (.puls-knop-overzicht) від роздування до 44 px на мобільному екрані',
      PULS_TYPE_FILTERS.length === 15
      && PULS_TYPE_FILTERS.some((f) => f.sleutel === 'github' && f.merkSleutel === 'github' && f.stijl === 'github')
      && PULS_TYPE_FILTERS.some((f) => f.sleutel === 'telegram' && f.merkSleutel === 'telegram' && f.stijl === 'telegram')
      && PULS_TYPE_FILTERS.some((f) => f.sleutel === 'uitrol' && f.stijl === 'uitrol')
      && PULS_TYPE_FILTERS.some((f) => f.sleutel === 'mail' && f.merkSleutel === 'gmail' && f.stijl === 'gmail')
      && PULS_TYPE_FILTERS.some((f) => f.sleutel === 'huis' && f.merkSleutel === 'homeassistant')
      && pasPulsTypeFilterToe(proefTgGeb, 'telegram') === true
      && pasPulsTypeFilterToe(proefTgGeb, 'github') === false
      && pasPulsTypeFilterToe(proefUitrolGeb, 'uitrol') === true
      && pasPulsTypeFilterToe(proefGhGeb, 'github') === true
      && portaalTsx.includes('const [typeFilterOpen, setTypeFilterOpen] = useState(false);')
      && portaalTsx.includes("data-qa-id='puls-type-trekker'")
      && portaalTsx.includes("data-qa-id='puls-type-lade'")
      && portaalTsx.includes('setTypeFilterOpen(false);')
      && ecoCss.includes('.mel-ecosysteem-portaal.puls-portaal .mel-filters .mel-kanaal-chip.puls-type-tab,')
      && ecoCss.includes('.mel-ecosysteem-portaal.puls-portaal .mel-filters .mel-kanaal-chip.puls-type-tab[data-kanaal-stijl="github"],')
      && ecoCss.includes('.mel-ecosysteem-portaal.puls-portaal .mel-filters .mel-kanaal-chip.puls-type-tab[data-kanaal-stijl="telegram"],')
      && ecoCss.includes('.mel-ecosysteem-portaal.puls-portaal .mel-filters .puls-sorteer-en-ruim select.puls-sorteer-select,')
      && ecoCss.includes('.mel-ecosysteem-portaal.puls-portaal .puls-rustig-overzicht .mel-knop.puls-knop-overzicht,'));

    check('Реорганізоване компактне вікно «Підтвердіть доступ» без роздутих кнопок інформації та без дублювання підписів (bevestig-toegang.tsx / bevestig-toegang.css): 1) кнопки інформації (.bevestig-toegang-info-pil) захищені селектором високої специфічності (html body .venster.bevestig-toegang-venster .bevestig-toegang .bevestig-toegang-info-pil) від роздування до 44 px на смартфоні й мають компактний круглий розмір 24×24 px (width:24px;height:24px;min-height:24px) без подвійної літери «ⓘ i» (.bevestig-toegang-info-pil span приховано для зору); 2) у картці дії (.bevestig-toegang-cat-kop) кнопку «ⓘ» винесено третьою колонкою праворуч поза .bevestig-toegang-cat-body, щоб рядок «Що ви підтверджуєте» щільно прилягав під заголовком дії без порожньої дірки; 3) для основної кнопки підтвердження (passkey / google) прибрано дубльований текстовий рядок над кнопкою, а кружечок «ⓘ» розміщено компактно в одному спільному ряду з головною кнопкою (.bevestig-toegang-primair-rij, data-primair-rij="1"); 4) кнопка імені профілю (.bevestig-toegang-naam-knop, min-height:20px) та кнопки альтернативних способів (min-height:33px;height:33px) захищені високою специфічністю від роздування на мобільному екрані',
      bevestigTsx.includes("className='bevestig-toegang-primair-rij'")
      && bevestigTsx.includes("data-primair-rij='1'")
      && bevestigTsx.includes("info && weergave && weergave !== 'passkey' && weergave !== 'google'")
      && bevestigCss.includes('html body .venster.bevestig-toegang-venster .bevestig-toegang .bevestig-toegang-info-pil,.bevestig-toegang-info-pil{')
      && bevestigCss.includes('width:24px;min-width:24px;height:24px;min-height:24px;max-height:24px;')
      && bevestigCss.includes('.bevestig-toegang-info-pil span{position:absolute;width:1px;height:1px;')
      && bevestigCss.includes('html body .venster.bevestig-toegang-venster .bevestig-toegang .bevestig-toegang-naam-knop,.bevestig-toegang-naam-knop{')
      && bevestigCss.includes('.bevestig-toegang-primair-rij{display:flex;align-items:center;gap:7px;width:100%}')
      && bevestigCss.includes('min-height:33px;height:33px;'));

    const icoonKnopTsx = await readFile(join(root, 'src/meldingen/IcoonActieKnop.tsx'), 'utf8');
    check('Вікно сповіщень поверх бічних меню якорів, плавне перетягування без стрибків, перетягувана середня стінка двох колонок та спливні підказки кожної кнопки (MaquetteAnkerRail.tsx / MeldingenPortaal.tsx / IcoonActieKnop.tsx / meldingen-ecosysteem.css): 1) MaquetteAnkerRail монтує портал у .canonical-chrome (з резервом document.body), тому бічні меню якорів (z-index: 90) більше не перекривають вікно сповіщень (z-index: 105000 / 105100); 2) під час перетягування вікна сповіщень координати --mel-x/--mel-y/--mel-w/--mel-h оновлюються напряму в DOM (pasDomGeoDirectToe) із тимчасовим вимкненням важкого backdrop-filter (.mel-ecosysteem-portaal.is-sleept), а в повноекранному режимі (volledig) вікно залишає вільним верхній ряд кнопок; 3) у двоколонковому режимі додано перетягувану середню стінку (.mel-kolom-schot, data-qa-id="mel-kolom-schot", role="separator", --mel-kolom-links) із діапазоном 25%..75% і збереженням у localStorage; 4) усі піктограмні кнопки IcoonActieKnop мають миттєві спливні підказки за наведенням миші (onMouseEnter + onPointerEnter, також для disabled) та рідний резерв title={label}',
      ankerRailTsx.includes("createPortal(vasteLagen, document.querySelector<HTMLElement>('.canonical-chrome') || document.body)")
      && portaalTsx.includes('const pasDomGeoDirectToe = useCallback(')
      && portaalTsx.includes("data-qa-id='mel-kolom-schot'")
      && portaalTsx.includes('const startKolomSchotSleep =')
      && portaalTsx.includes("['--mel-kolom-links' as string]:")
      && ecoCss.includes('.mel-ecosysteem-portaal.is-voorop')
      && ecoCss.includes('.mel-ecosysteem-portaal.is-sleept,')
      && ecoCss.includes('.mel-kolom-schot {')
      && icoonKnopTsx.includes('title: label,')
      && icoonKnopTsx.includes('onMouseEnter: opMouseEnter,')
      && icoonKnopTsx.includes('onMouseLeave: opMouseLeave,'));

    const wbCss = await readFile(join(root, 'src/werkblad/werkblad.css'), 'utf8');
    check('Комплексне вдосконалення робочого столу (WerkbladV3 / Canvas) та передпускової перевірки UITROL-BASIS (uitrol-voorcontrole.ts / Canvas.tsx / kern.ts / haken.ts / canvas.css / werkblad.css / werkblad-maquette.css): 1) pakketVoorcontrole звіряє UITROL-BASIS проти живої встановленої версії та фіксації змін сервера й відхиляє застарілу базу (BASIS_VEROUDERD / BASIS_COMMIT_VERSCHILT) ще до схвалення ключем доступу; 2) «Стандартний розмір (100 %)» враховує міжрядкові проміжки й фактичний scrollHeight вмісту та прибирає внутрішню смугу прокручування (.is-standaard-maat); 3) кругла кнопка налаштувань (.wb3-instellen-icoon) має захищений border-radius: 50% без обрізання краєм столу; 4) спеціальні ручки зсуву (.wbc-duw-greep, data-wbc-duw="1", ⇊ / ⇉) розтягують бокс із автоматичним каскадним зсувом сусідніх боксів (schuifBurenInRichting); 5) групове виділення рамкою захоплення (.wbc-selectiekader), Shift/Ctrl+кліком та плаваючою панеллю (.wbc-selectiebalk) з вирівнюванням за лініями-орієнтирами (.wbc-richtlijn); 6) індивідуальний колір/тема, прозорість та анімація бокса (zetBoxStijl) у вкладковому контекстному меню з 4 вкладками та автоматичне зняття рамки виділення (.wbc-bewerken .wbc-item.wbc-gekozen) після виходу з режиму редагування',
      voorcontroleTs.includes('BASIS_VEROUDERD:')
      && voorcontroleTs.includes('BASIS_COMMIT_VERSCHILT:')
      && ghOntvTs.includes('actieveCommit: releaseInfo().commit || undefined,')
      && canvasTsx.includes('data-wbc-menu-tabs=""')
      && canvasTsx.includes('data-wbc-selectiebalk=""')
      && canvasTsx.includes('data-wbc-selectiekader=""')
      && canvasTsx.includes('data-wbc-duw="1"')
      && canvasTsx.includes('data-wbc-richtlijn=')
      && canvasTsx.includes('if (!p.editMode) {')
      && canvasHooksTs.includes('opKaderSelectie')
      && canvasHooksTs.includes('greep.dataset.wbcDuw')
      && canvasKernTs.includes('export function schuifBurenInRichting(')
      && canvasKernTs.includes('export function berekenRichtlijnen(')
      && canvasKernTs.includes('export function lijnSelectieUit(')
      && canvasKernTs.includes('export function zetBoxStijl(')
      && canvasKernTs.includes('export const BOX_INHOUD_X =')
      && canvasKernTs.includes('export const BOX_INHOUD_Y =')
      && canvasTsx.includes('data-box-inhoud-x={boxInhoudX}')
      && canvasTsx.includes('data-box-inhoud-y={boxInhoudY}')
      && canvasTsx.includes('data-wbc-actie="inhoud-midden-beide"')
      && canvasCss.includes('.wbc-item[data-box-inhoud-x="midden"] .wb-tegel-inhoud{align-items:center;text-align:center}')
      && canvasCss.includes('.wbc-item[data-box-inhoud-y="midden"] .wb-tegel-inhoud{justify-content:center}')
      && canvasCss.includes('.wbc [data-tooltip]::after{content:attr(data-tooltip);')
      && canvasTsx.includes('data-tooltip={T.greep(rd)}')
      && canvasTsx.includes("data-tooltip={T.duwGreep('s')}")
      && canvasCss.includes('.wbc-bewerken .wbc-item.wbc-gekozen{outline:3px solid var(--focus)!important')
      && wbCss.includes('.wb3 .wb3-widget.is-standaard-maat .wb-tegel-inhoud{overflow:hidden}')
      && wbCss.includes('.wb3 .wb3-widget :is(.wb-begroeting,.wb-tip){flex:1 1 auto;width:100%;height:100%;min-height:0;box-sizing:border-box}')
      && wbCss.includes('.werkblad :is(.wb-balk-acties,.wb3-instellingen,.wb3-snel-kapsel,.wb3-bibliotheek) [data-tooltip]::after{content:attr(data-tooltip);')
      && wbV3Tsx.includes('if (actieveRand && !K.isHoekRand(actieveRand)) return 1;')
      && wbV3Tsx.includes('const beideKleiner = fw < 0.985 && fh < 0.985;')
      && wbCss.includes('border-radius:50%!important'));
  } catch (e) {
    check('сторож виконано без винятків', false, String(e));
  }
  return einde();
}

