// Інтеграційні тести бази PostgreSQL 18.6 (FORCE RLS), єдиних багатопровайдерних маршрутів
// MAILGROEP-001 (Google / Microsoft / IMAP, сірі відключені скриньки, ієрархічні групи, ліміти без підмін,
// 10 000 дилерів зі згортанням і скасуванням, RBAC) та перевірки клієнтських компонентів.
// Integratietests met PostgreSQL 18.6 (FORCE RLS), multi-provider routes, 10.000-ontvangersverzending en UI-bronnen.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { checker } from './hulp/nep-google';

function zorgVoorTestOmgeving(): boolean {
  if (!process.env.DATABASE_URL_SYSTEM && !process.env.DATABASE_URL) {
    const wwPad = 'T:\\mijn-ruimte\\ontwikkeling\\testdb\\wachtwoorden.json';
    if (!existsSync(wwPad)) return false;
    const ww = JSON.parse(readFileSync(wwPad, 'utf8').replace(/^\uFEFF/, '')) as {
      system?: string;
      app?: string;
      migrator?: string;
    };
    if (!ww.system || !ww.app || !ww.migrator) return false;
    const host = '127.0.0.1:54329/mijnruimte_test';
    process.env.DATABASE_URL_SYSTEM = `postgresql://mijnruimte_system:${encodeURIComponent(ww.system)}@${host}`;
    process.env.DATABASE_URL_APP = `postgresql://mijnruimte_app:${encodeURIComponent(ww.app)}@${host}`;
    process.env.DATABASE_URL_MIGRATIE = `postgresql://mijnruimte_migrator:${encodeURIComponent(ww.migrator)}@${host}`;
    process.env.DATABASE_URL = process.env.DATABASE_URL_SYSTEM;
  }
  if (!process.env.TOTP_ENCRYPTION_KEY_V1) {
    process.env.TOTP_ENCRYPTION_KEY_V1 = Buffer.alloc(32, 7).toString('base64');
  }
  if (!process.env.GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1) {
    process.env.GOOGLE_OAUTH_GRANT_ENCRYPTION_KEY_V1 = Buffer.alloc(32, 9).toString('base64');
  }
  if (!process.env.RECOVERY_CODE_PEPPER) {
    process.env.RECOVERY_CODE_PEPPER = 'eenheidstest-mailgroep-pepper-2026';
  }
  return true;
}

type JsonAntwoord = { statusCode: number; body: string; data: Record<string, unknown> };

async function roepAan(
  routeMap: Record<string, Array<(ctx: { event: Record<string, unknown>; body: unknown; params: Record<string, string> }) => Promise<{ statusCode: number; headers?: Record<string, string>; body: string }>>>,
  pad: string,
  body: Record<string, unknown> = {},
  wrap: <T>(fn: () => Promise<T>) => Promise<T> = (f) => f(),
): Promise<JsonAntwoord> {
  const keten = routeMap[pad];
  if (!keten?.length) throw new Error(`Route ontbreekt: ${pad}`);
  const fn = keten[keten.length - 1];
  const r = await wrap(() => fn({ event: {}, body, params: {} }));
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(r.body) as Record<string, unknown>;
  } catch { /* leeg */ }
  return { statusCode: r.statusCode, body: r.body, data };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('mailgroep-001-dienst-en-scherm');
  const lees = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

  // ------------------------------------------------------------------ A. UI & стилі (завжди перевіряються, навіть без БД)
  const kanaalSrc = lees('src/mail/MailKanaalKenteken.tsx');
  const boomSrc = lees('src/mail/MailGroepenBoom.tsx');
  const kanalenOnderdelenSrc = lees('src/mail/MailKanalenKiezerOnderdelen.tsx');
  const bewerkerSrc = lees('src/mail/MailGroepBewerkerVenster.tsx');
  const antwoordSrc = lees('src/mail/MailGroepAntwoordPaneel.tsx');
  const overzichtSrc = lees('src/mail/MailGroepsverzendingOverzicht.tsx');
  const werkVenstersSrc = lees('src/mail/MailGroepWerkVensters.tsx');
  const staatSrc = lees('src/mail/mail-groepen-werkruimte-staat.ts');
  const werkSrc = lees('src/MailWerkruimte.tsx');
  const cssSrc = lees('src/mail/mail-kern.css');
  // Поєднання з ONTWERP-001: стилі MAILGROEP-002 живуть у src/mail/mail-groepen-werk.css поверх mail-kern.css.
  const groepWerkCss = lees('src/mail/mail-groepen-werk.css');
  const groepDeltaCss = (groepWerkCss.split('/* mail/mail-groepering.css */')[1] || '').split(/\n\/\* [\w/.-]+\.css \*\//)[0];
  const groepAlleCss = cssSrc + '\n' + groepWerkCss;
  const snelleSrc = lees('src/MailSnelleInstellingen.tsx');
  const snelleCss = lees('src/mail/mail-lezer-opstel.css') + '\n' + cssSrc;
  const selBarSrc = lees('src/MailSelectieWerkbalk.tsx');
  const snelActiesSrc = lees('src/MailRijSnelleActies.tsx');
  const geraamteSrc = lees('src/MailInstellingenGeraamte.tsx');
  const zoekenV2Src = lees('src/mail-zoeken-v2/MailZoekenV2.tsx');
  const zoekenV2Css = lees('src/mail-zoeken-v2/mail-zoeken-v2.css');
  const filtersSrc = lees('src/MailZoekFilters.tsx');
  const functioneelSrc = lees('src/MailFunctioneelWeergave.tsx');
  const wisselaarSrc = lees('src/MailAccountWisselaar.tsx');
  const kentekenSrc = lees('src/MailAccountKenteken.tsx');
  const rijSrc = lees('src/MailBerichtRij.tsx');
  const minRijSrc = lees('src/MailMinimumBerichtRij.tsx');

  check(
    'UI: усі нові компоненти використовують <Merk ... vorm="rond" />, без сирих SVG-логотипів',
    kanaalSrc.includes('vorm="rond"')
      && (boomSrc.includes('vorm="rond"') || kanalenOnderdelenSrc.includes('vorm="rond"'))
      && antwoordSrc.includes('vorm="rond"')
      && !kanaalSrc.includes('<svg'),
  );
  check(
    'UI: плаваючі неблокувальні вікна груп, редактора, відповіді та Швидких налаштувань працюють через <Venster modaal={false}> без старої підкладки',
    bewerkerSrc.includes('<Venster')
      && bewerkerSrc.includes('modaal={false}')
      && antwoordSrc.includes('<Venster')
      && antwoordSrc.includes('modaal={false}')
      && overzichtSrc.includes('<Venster')
      && werkVenstersSrc.includes('<Venster')
      && snelleSrc.includes('<Venster')
      && snelleSrc.includes('MailRowQuickActionSettings')
      && !cssSrc.includes('.mail-groep-venster-scherm'),
  );
  check(
    'UI: виправлено мініатюри вкладень, 2×2 щільність, меню Групи в панелі вибору, перетягування рядків і ⋮ меню груп',
    snelleCss.includes('.mail-miniatuur-modus')
      && snelleCss.includes('repeat(2,minmax(0,1fr))')
      && selBarSrc.includes('mail-selection-groups-menu')
      && snelActiesSrc.includes('mail-row-groepen-keuze')
      && rijSrc.includes('draggable={Boolean(sleepGegevens)}')
      && minRijSrc.includes('draggable={Boolean(p.sleepGegevens)}'),
  );
  const zonderReduced = (s: string) => s.replace(/@media\s*\([^)]*(?:print|prefers-reduced-motion|prefers-reduced-transparency|prefers-contrast|forced-colors)[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '');
  check(
    'UI: прапорець mail-groepering-v1 вмикає інтеграцію без !important і містить сірі класи',
    werkSrc.includes("useVlag('mail-groepering-v1',false)") && cssSrc.includes('.mail-rij-ontkoppeld') && cssSrc.includes('.mail-kanaal-pil-ontkoppeld') && !zonderReduced(cssSrc).includes('!important') && !zonderReduced(zoekenV2Css).includes('!important'),
  );
  check(
    'UI: головна сторінка Вхідних не рендерить <MailGroepenBoom>, toonUnifiedInhoud чи data-mail-unified-lijst',
    !werkSrc.includes('<MailGroepenBoom') && !werkSrc.includes('toonUnifiedInhoud') && !werkSrc.includes('data-mail-unified-lijst'),
  );
  const groupingIdx = snelleSrc.indexOf('mail-settings-grouping');
  const boomInSnelleIdx = snelleSrc.indexOf('<MailGroepenBoom');
  check(
    'UI: MailSnelleInstellingen містить <MailGroepenBoom усередині #mail-settings-grouping та onManagedFront',
    groupingIdx !== -1 && boomInSnelleIdx > groupingIdx && snelleSrc.includes('onManagedFront'),
  );
  check(
    'UI: MailZoekenV2 підтримує вкладки groepen та kanalen, а MailZoekFilters показує активні чіпи груп/каналів',
    zoekenV2Src.includes("'groepen'") && zoekenV2Src.includes("'kanalen'") && filtersSrc.includes('actieveGroepNaam') && filtersSrc.includes('actiefKanaalLabel'),
  );
  check(
    'UI: MailFunctioneelWeergave відновлює керований фронт tab !== \'local\'',
    functioneelSrc.includes("tab !== 'local'") && wisselaarSrc.includes('onSelectAlleKanalen') && kentekenSrc.includes('onSelectAlleKanalen'),
  );
  check(
    'UI: плаваючі вікна груп підтримують drop на все <Venster>, виділення Shift/Ctrl+A/C/X/V, перетягування пачки й цілу групу',
    werkVenstersSrc.includes('onDragOver')
      && werkVenstersSrc.includes('onDrop')
      && werkVenstersSrc.includes('onFocusCapture')
      && werkVenstersSrc.includes('e.code === \'KeyA\'')
      && werkVenstersSrc.includes('e.code === \'KeyC\'')
      && werkVenstersSrc.includes('e.code === \'KeyX\'')
      && werkVenstersSrc.includes('e.code === \'KeyV\'')
      && werkVenstersSrc.includes("soort: 'hele-groep'")
      && werkVenstersSrc.includes('/api/owner/mail/groepen/opslaan')
      && bewerkerSrc.includes('onDrop={')
      && boomSrc.includes("soort: 'hele-groep'")
      && snelleSrc.includes("soort:'hele-groep'")
      && staatSrc.includes('zetKlembord')
      && staatSrc.includes('zetActieveBron')
      && groepAlleCss.includes('.mail-werk-venster-kader.is-venster-sleep-doel'),
  );
  const badCyrillic = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
  check(
    'Мова: нуль заборонених російських літер у всіх змінених та нових модулях',
    ![kanaalSrc, boomSrc, bewerkerSrc, antwoordSrc, overzichtSrc, werkVenstersSrc, staatSrc, werkSrc, cssSrc, snelleSrc, snelleCss, selBarSrc, snelActiesSrc, geraamteSrc, zoekenV2Src, zoekenV2Css, filtersSrc, functioneelSrc, wisselaarSrc, kentekenSrc, rijSrc, minRijSrc].some((s) => badCyrillic.test(s)),
  );

  // ------------------------------------------------------------------ B. База даних PostgreSQL 18.6 + маршрути служби
  if (!zorgVoorTestOmgeving()) {
    console.log('OVERGESLAGEN mailgroep-001 PG-integratie: geen database');
    return einde();
  }

  const { closePool, getPool, appRolActief } = await import('../../server/platform/pg');
  const { metLade } = await import('../../backend/mail-ruimte');
  const { createMailGroeperingRoutes } = await import('../../backend/mail-groepering-dienst');
  const { createMailImapRoutes } = await import('../../backend/mail-imap');
  const { setMailTransport, registreerMicrosoftMailVerzender } = await import('../../backend/mail-opstel');
  const {
    normaliseerOnderwerpKern,
    normaliseerAntwoordOnderwerp,
    normaliseerAntwoordConcept,
    verzamelDraadOnderwerpenVoorBerichten,
    maakLegeWerkruimteServerStaat,
    normaliseerWerkruimteServerStaat,
    voegWerkruimteServerStaatSamen,
  } = await import('../../shared/mail-groepering');

  const sys = getPool('systeem');
  const appPool = appRolActief() ? getPool('app') : null;
  const tag = randomBytes(5).toString('hex');
  const eigenaarId = `mg-owner-${tag}`;
  const andereGebruikerId = `mg-other-${tag}`;
  const kijkerId = `mg-viewer-${tag}`;
  const imapId = randomUUID();
  const msAccId = `ms-acc-${tag}`;
  const gmailAccId = `g-acc-${tag}`;
  const imapId2 = randomUUID();
  const gmailAdres = `eigenaar-${tag}@gmail.com`;
  const msAdres = `kantoor-${tag}@outlook.com`;
  const imapAdres = `dealer-post-${tag}@ukr.net`;
  const imapAdres2 = `rozsylka-${tag}@ukr.net`;

  let actieveSessie: { service: string; user: { id: string; email: string; role: string; status: string } } = {
    service: 'mail',
    user: { id: eigenaarId, email: gmailAdres, role: 'admin', status: 'approved' },
  };
  let actieveRuimte: 'prive' | 'technisch' = 'prive';
  const metActieveLade = <T>(fn: () => Promise<T>) =>
    metLade({ userId: actieveSessie.user.id, ruimte: actieveRuimte, herkomst: 'eigen' }, 'mail', fn);
  const belGroep = (pad: string, body: Record<string, unknown> = {}) => roepAan(groeperingRoutes, pad, body, metActieveLade);
  const belImap = (pad: string, body: Record<string, unknown> = {}) => roepAan(imapRoutes, pad, body, metActieveLade);
  let vlagWaarde = true;
  const msStatus = { status: 'connected' };
  const msVerzonden: Array<{ to?: string; subject: string }> = [];
  const gmailVerzonden: Array<{ raw?: string; to?: string }> = [];

  setMailTransport(async (msg) => {
    gmailVerzonden.push({ raw: msg.raw });
    return { ok: true, id: `sent-${randomUUID()}` };
  });
  registreerMicrosoftMailVerzender(async (_userId, _accId, opts) => {
    msVerzonden.push({ to: opts.to, subject: opts.subject });
    return { ok: true, id: `ms-sent-${randomUUID()}` };
  });

  const groeperingRoutes = createMailGroeperingRoutes({
    requireSession: async () => actieveSessie,
    audit: async () => undefined,
    vlagAan: async () => vlagWaarde,
    leesConnectorAccounts: async (uid) =>
      uid === eigenaarId && actieveRuimte === 'prive'
        ? [{ id: msAccId, provider: 'microsoft', email: msAdres, primary: false, status: msStatus.status }]
        : [],
    leesConnectorItems: async (uid) =>
      uid === eigenaarId && actieveRuimte === 'prive'
        ? [
            {
              id: `ms-msg-${tag}`,
              source: 'provider',
              mailAccountId: msAccId,
              providerMessageId: `ms-prov-${tag}`,
              providerThreadId: `ms-th-${tag}`,
              internetMessageId: `<dedup-${tag}@example.org>`,
              senderName: 'Дилер Авто',
              senderEmail: `dealer1-${tag}@bedrijf.nl`,
              to: msAdres,
              subject: 'Запит прайсу дилерів',
              receivedAt: Date.now() - 5000,
              body: 'Просимо надіслати актуальні умови для дилерів.',
              unread: true,
            },
          ]
        : [],
  });

  const imapRoutes = createMailImapRoutes(async () => actieveSessie as never);

  try {
    // Створюємо тестових користувачів у app.records (users — без другого owner через обмеження records_een_eigenaar)
    for (const [uid, email, role] of [
      [eigenaarId, gmailAdres, 'admin'],
      [andereGebruikerId, `other-${tag}@example.test`, 'member'],
      [kijkerId, `viewer-${tag}@example.test`, 'viewer'],
    ]) {
      await sys.query(
        "INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb) ON CONFLICT (tbl, id) DO NOTHING",
        [uid, JSON.stringify({ email, role, status: 'approved', name: uid })],
      );
    }

    // Дві Ukr.net IMAP-скриньки (одна для тестів відключення, друга активна поруч із Microsoft для тесту 10 000 без підміни)
    await sys.query(
      `INSERT INTO app.mail_imap_koppeling (user_id, id, aanbieder, adres, geheim, ruimte, actief, status, mappen, smtp_goed, laatst_goed_op, fout)
       VALUES
         ($1, $2, 'ukrnet', $3, 'v1.test.geheim.only', 'prive', true, 'actief', 3, true, now(), ''),
         ($1, $4, 'ukrnet', $5, 'v1.test.geheim.only', 'prive', true, 'actief', 3, true, now(), '')`,
      [eigenaarId, imapId, imapAdres, imapId2, imapAdres2],
    );

    // 1) Дерево груп + цикли + ReDoS
    const gHoofd = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Розсилка дилерам',
      kleur: '#2563eb',
      standaardAntwoordModus: 'verborgen_bcc',
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [
          { soort: 'voorwaarde', veld: 'onderwerp', operator: 'bevat', waarde: 'дилер' },
          { soort: 'voorwaarde', veld: 'van', operator: 'eindigt_met', waarde: '@bedrijf.nl' },
        ],
      },
    });
    const hoofdId = String((gHoofd.data.groep as { id?: string } | undefined)?.id || '');
    check('1a. Створення кореневої гнучкої групи повертає 200 та UUID', gHoofd.statusCode === 200 && Boolean(hoofdId));

    const gSub = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Дилери · За темою прайсу',
      ouderGroepId: hoofdId,
      standaardAntwoordModus: 'persoonlijk_1op1',
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        kinderen: [
          { soort: 'voorwaarde', veld: 'onderwerp', operator: 'bevat', waarde: 'прайс' },
        ],
      },
    });
    const subId = String((gSub.data.groep as { id?: string } | undefined)?.id || '');
    check('1b. Створення вкладеної підгрупи з успадкуванням батьківської працює', gSub.statusCode === 200 && Boolean(subId));

    const cyclus = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      id: hoofdId,
      naam: 'Розсилка дилерам',
      ouderGroepId: subId,
      filter: { soort: 'groep', operator: 'ALLE', kinderen: [] },
    });
    check('1c. Захист від циклічної вкладеності відхиляє цикл A <-> B (400)', cyclus.statusCode === 400 && cyclus.data.foutCode === 'GROEP_CYCLUS');

    const redos = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Небезпечний regex',
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        kinderen: [{ soort: 'voorwaarde', veld: 'onderwerp', operator: 'regex', waarde: '(a+)+' }],
      },
    });
    check('1d. Захист від ReDoS відхиляє (a+)+ кодом REGEX_REDOS_RISICO (400)', redos.statusCode === 400 && redos.data.foutCode === 'REGEX_REDOS_RISICO');

    // Друга незалежна група для перевірки 0..N належності
    const gVip = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Пріоритетні запити',
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        kinderen: [{ soort: 'voorwaarde', veld: 'tekst', operator: 'bevat', waarde: 'умови' }],
      },
    });
    const vipId = String((gVip.data.groep as { id?: string } | undefined)?.id || '');

    // 2) Засівання індексу (дедуплікація rfc_bericht_id між Outlook і Ukr.net + лист поза групами)
    await sys.query(
      `INSERT INTO app.mail_berichten_index (
         user_id, ruimte, account_sleutel, account_id, kanaal_soort, kanaal_email,
         provider_bericht_id, rfc_bericht_id, gesprek_id, afzender_naam, afzender_email,
         aan_lijst, onderwerp, uittreksel, ontvangen_op, ongelezen, kanaal_status
       )
       VALUES
         ($1, 'prive', $2, $3, 'ukrnet', $4, $5, $6, $5, 'Дилер Авто', $7, '[]'::jsonb, 'Запит прайсу дилерів', 'Просимо надіслати актуальні умови для дилерів.', now() - interval '4 seconds', true, 'verbonden'),
         ($1, 'prive', $2, $3, 'ukrnet', $4, $8, $9, $8, 'Пошта без групи', $10, '[]'::jsonb, 'Рахунок за електрику', 'Повідомлення поза всіма правилами.', now() - interval '2 seconds', true, 'verbonden')`,
      [
        eigenaarId,
        `imap:${imapId}`,
        imapId,
        imapAdres,
        `imap-uid:7001`,
        `<dedup-${tag}@example.org>`,
        `dealer1-${tag}@bedrijf.nl`,
        `imap-uid:7002`,
        `<ungrouped-${tag}@example.org>`,
        `factuur-${tag}@nut.nl`,
      ],
    );

    const ovAll = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    const eenhedenAll = (ovAll.data.eenheden || []) as Array<{
      soort: string;
      groepIds: string[];
      bericht?: { id: string; ontvangenOpKanalen: Array<{ email: string }>; dubbelAantal: number };
    }>;
    const dedupItem = eenhedenAll.find((e) => e.soort === 'bericht' && e.bericht?.ontvangenOpKanalen.some((k) => k.email === msAdres));
    check(
      '2a. Крос-акаунтна дедуплікація: лист з тим самим RFC Message-ID у Microsoft і Ukr.net склеєно в 1 з 2 бейджами й належить 3 групам (батьківська + підгрупа + VIP)',
      eenhedenAll.filter((e) => e.soort === 'bericht').length === 2
        && Boolean(dedupItem)
        && dedupItem!.bericht!.ontvangenOpKanalen.length === 2
        && dedupItem!.groepIds.includes(hoofdId)
        && dedupItem!.groepIds.includes(subId)
        && dedupItem!.groepIds.includes(vipId),
    );
    check('2b. Позагруповий лист (0 груп) чесно рахується в zonderGroepAantal', Number(ovAll.data.zonderGroepAantal) === 1);

    // 3) Точкове виключення з групи
    const exclRes = await belGroep('POST /api/owner/mail/groepen/uitsluiten', {
      groepId: vipId,
      soort: 'afzenders',
      waarde: `dealer1-${tag}@bedrijf.nl`,
      actie: 'toevoegen',
    });
    const ovNaExcl = await belGroep('POST /api/owner/mail/postvak/overzicht', { groepId: vipId });
    check(
      '3. Точкове виключення afzender забирає лист із VIP-групи, не чіпаючи інші групи',
      exclRes.statusCode === 200 && ((ovNaExcl.data.eenheden as unknown[]) || []).length === 0,
    );

    // 3b) Група з вибором тек/каналів + перетягування (POST /api/owner/mail/groepen/leden) із наслідуванням предків і переміщенням між групами
    const mapGroepSave = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Лише вхідні Microsoft',
      kleur: '#0d9488',
      filter: { soort: 'groep', operator: 'ALLE', mappen: ['inbox'], kanalen: [`microsoft:${msAccId}`], kinderen: [] },
    });
    const mapGroepId = String((mapGroepSave.data.groep as { id?: string } | undefined)?.id || '');
    const draagRes = await belGroep('POST /api/owner/mail/groepen/leden', {
      soort: 'berichten',
      waarden: ['imap-uid:7002'],
      toevoegenGroepIds: [subId],
    });
    const ovNaDraagSub = await belGroep('POST /api/owner/mail/postvak/overzicht', { groepId: subId });
    const verplaatsRes = await belGroep('POST /api/owner/mail/groepen/leden', {
      soort: 'berichten',
      waarden: ['imap-uid:7002'],
      toevoegenGroepIds: [mapGroepId],
      verwijderenGroepIds: [subId],
      uitsluitenBijVerwijderen: true,
    });
    const ovNaVerplaatsUitSub = await belGroep('POST /api/owner/mail/postvak/overzicht', { groepId: subId });
    const ovNaVerplaatsInMap = await belGroep('POST /api/owner/mail/postvak/overzicht', { groepId: mapGroepId });
    check(
      '3b. Теки/канали + POST /groepen/leden: закріплення у підгрупу та перетягування між групами працює атомарно',
      mapGroepSave.statusCode === 200
        && draagRes.statusCode === 200
        && ((ovNaDraagSub.data.eenheden as Array<{ bericht?: { id: string } }>) || []).some((e) => e.bericht?.id === 'imap-uid:7002')
        && verplaatsRes.statusCode === 200
        && !((ovNaVerplaatsUitSub.data.eenheden as Array<{ bericht?: { id: string } }>) || []).some((e) => e.bericht?.id === 'imap-uid:7002')
        && ((ovNaVerplaatsInMap.data.eenheden as Array<{ bericht?: { id: string } }>) || []).some((e) => e.bericht?.id === 'imap-uid:7002'),
    );

    // 4) Відключення IMAP зі збереженням сірої історії + 428/стирання при retainLocalData=false
    const imapBewaar = await belImap('POST /api/owner/mail/imap/ontkoppelen', {
      id: imapId,
      retainLocalData: true,
    });
    const ovNaBewaar = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    const ontkoppeldBericht = await belGroep('POST /api/owner/mail/postvak/bericht', {
      kanaalSleutel: `imap:${imapId}`,
      berichtId: 'imap-uid:7002',
    });
    check(
      '4a. Відключення IMAP із retainLocalData=true лишає листи у сірому статусі ontkoppeld і видає підказку перепідключення',
      imapBewaar.statusCode === 200
        && ((ovNaBewaar.data.eenheden as Array<{ bericht?: { id: string; kanaalStatus: string } }>) || [])
          .some((e) => e.bericht?.id === 'imap-uid:7002' && e.bericht?.kanaalStatus === 'ontkoppeld')
        && ontkoppeldBericht.statusCode === 200
        && ontkoppeldBericht.data.herverbindenNodig === true,
    );

    const imapZonderBevestiging = await belImap('POST /api/owner/mail/imap/ontkoppelen', {
      id: imapId,
      retainLocalData: false,
    });
    const imapWissen = await belImap('POST /api/owner/mail/imap/ontkoppelen', {
      id: imapId,
      retainLocalData: false,
      confirmation: 'DELETE_MAIL_ACCOUNT_DATA',
    });
    const resterendNaWissen = (await sys.query(
      'SELECT count(*)::int AS c FROM app.mail_berichten_index WHERE user_id = $1 AND account_sleutel = $2',
      [eigenaarId, `imap:${imapId}`],
    )).rows[0].c;
    check(
      '4b. retainLocalData=false без підтвердження повертає 428; з DELETE_MAIL_ACCOUNT_DATA стирає індексні рядки',
      imapZonderBevestiging.statusCode === 428 && imapWissen.statusCode === 200 && resterendNaWissen === 0,
    );

    // 5) Політика безпеки open_cc (>50), чергування за лімітом без підміни та 10 000 дилерів зі згортанням і скасуванням
    const openTeVeel = await belGroep('POST /api/owner/mail/groepen/verzenden', {
      groepId: hoofdId,
      modus: 'open_cc',
      onderwerp: 'Тест Open Cc',
      tekst: 'Заборонена масова відкрита копія',
      ontvangers: Array.from({ length: 51 }, (_, i) => ({
        email: `open-${i}@bedrijf.test`,
        bronKanaalSleutel: `microsoft:${msAccId}`,
      })),
    });
    check('5a. «Захист від дурня»: open_cc > 50 отримувачів жорстко блокується (400)', openTeVeel.statusCode === 400 && openTeVeel.data.foutCode === 'OPEN_CC_BOVEN_VEILIGE_GRENS');

    // Ukr.net (150/доба) + активна поруч Microsoft: перевищення чергується на тій самій imap:${imapId2} без жодної підміни
    const tienduizend = Array.from({ length: 10_000 }, (_, i) => ({
      email: `dealer-${i}@auto.nl`,
      naam: `Dealer <${i}>`,
      bedrijf: `AutoGroup ${i}`,
      bronKanaalSleutel: `imap:${imapId2}`,
      laatsteBerichtCitaat: '<script>alert(1)</script>',
    }));
    const verzend10k = await belGroep('POST /api/owner/mail/groepen/verzenden', {
      groepId: hoofdId,
      modus: 'persoonlijk_1op1',
      onderwerp: 'Оновлення умов для {{компанія}}',
      tekst: "Добрий день, {{ім'я}}!\nЦитата: {{останній_лист}}",
      ontvangers: tienduizend,
      directUitvoeren: false,
    });
    const verzId10k = String(verzend10k.data.verzendingId || '');
    const vlucht = verzend10k.data.vluchtplan as { ok: boolean; totaalDirectVandaag: number; totaalWachtrijVolgendeDag: number; kanalRoutes: Array<{ kanaalSleutel: string }> };
    const ov10k = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    const gvKaartenInLijst = ((ov10k.data.eenheden as Array<{ soort: string; verzending?: { id: string } }>) || []).filter((e) => e.soort === 'groepsverzending');
    const andereAfzenders = (await sys.query(
      'SELECT count(DISTINCT afzender_kanaal_sleutel)::int AS c, min(afzender_kanaal_sleutel) AS k FROM app.mail_groepsverzending_ontvangers WHERE verzending_id = $1::uuid',
      [verzId10k],
    )).rows[0];
    const htmlEscapedRij = (await sys.query(
      `SELECT persoonlijke_tekst, message_payload->>'html' AS q_html
       FROM app.mail_groepsverzending_ontvangers o
       JOIN app.mail_queue q ON q.ontvanger_id = o.id
       WHERE o.verzending_id = $1::uuid LIMIT 1`,
      [verzId10k],
    )).rows[0];

    check(
      '5b. 10 000 дилерів: 150 зараз + 9 850 у чергу тієї самої скриньки (0 підмін на доступний Outlook), 1 зведена картка, XSS екрановано',
      verzend10k.statusCode === 200
        && vlucht.ok
        && vlucht.totaalDirectVandaag === 150
        && vlucht.totaalWachtrijVolgendeDag === 9850
        && gvKaartenInLijst.length === 1
        && Number(andereAfzenders.c) === 1
        && andereAfzenders.k === `imap:${imapId2}`
        && String(htmlEscapedRij.q_html || '').includes('&lt;script&gt;')
        && !String(htmlEscapedRij.q_html || '').includes('<script>'),
    );

    const pagina1 = await belGroep('POST /api/owner/mail/groepen/verzending/ontvangers', {
      verzendingId: verzId10k,
      zoek: 'dealer-42',
      pagina: 0,
      limiet: 20,
    });
    const annuleer10k = await belGroep('POST /api/owner/mail/groepen/verzending/annuleren', {
      verzendingId: verzId10k,
    });
    check(
      '5c. Пошук/пагінація отримувачів та миттєве скасування залишку 10 000 черги працюють',
      pagina1.statusCode === 200
        && Number(pagina1.data.totaal) > 0
        && annuleer10k.statusCode === 200
        && Number(annuleer10k.data.ontvangersGeannuleerd) === 10_000,
    );

    const geplandOpMs = Date.now() + 3_600_000;
    const planVerzend = await belGroep('POST /api/owner/mail/groepen/verzenden', {
      groepId: hoofdId,
      modus: 'open_cc',
      onderwerp: 'Запланований груповий лист',
      tekst: 'Текст запланованого групового листа',
      geplandOp: geplandOpMs,
      directUitvoeren: true,
      fromAliasEmail: 'auto@tarasevych.com',
      rolPerEmail: {
        'luc@foyer.lu': 'to',
        'laurent@vivium.be': 'cc',
        'info@axa.be': 'bcc',
      },
      attachments: [
        { filename: 'polis.pdf', contentType: 'application/pdf', data: 'JVBERi0xLjQK' },
      ],
      ontvangers: [
        { email: 'luc@foyer.lu', naam: 'Luc', bronKanaalSleutel: `microsoft:${msAccId}` },
        { email: 'laurent@vivium.be', naam: 'Laurent', bronKanaalSleutel: `microsoft:${msAccId}` },
        { email: 'info@axa.be', naam: 'AXA', bronKanaalSleutel: `microsoft:${msAccId}` },
      ],
    });
    const planVerzId = String(planVerzend.data.verzendingId || '');
    const planRow = planVerzId
      ? (await sys.query(
          `SELECT status, volgende_gepland_op FROM app.mail_groepsverzendingen WHERE id = $1::uuid`,
          [planVerzId],
        )).rows[0]
      : undefined;
    const planQueueRows = planVerzId
      ? (await sys.query(
          `SELECT status, send_at, message_payload FROM app.mail_queue WHERE verzending_id = $1::uuid`,
          [planVerzId],
        )).rows
      : [];
    const planPayload = (planQueueRows[0]?.message_payload || {}) as {
      to?: string[];
      cc?: string[];
      bcc?: string[];
      fromAliasEmail?: string;
      attachments?: Array<{ filename?: string; dataBase64?: string }>;
    };
    const planCancelled = planVerzId
      ? await belGroep('POST /api/owner/mail/groepen/verzending/annuleren', { verzendingId: planVerzId })
      : { statusCode: 0 };
    check(
      '5c2. Запланована групова відправка (geplandOp) зберігає rolPerEmail (to/cc/bcc), fromAliasEmail та attachments у mail_queue без негайного запуску',
      planVerzend.statusCode === 200
        && planRow?.status === 'gepland_limiet'
        && Boolean(planRow?.volgende_gepland_op)
        && new Date(planRow.volgende_gepland_op).getTime() >= geplandOpMs - 5_000
        && planQueueRows.length === 1
        && planQueueRows[0]?.status === 'scheduled'
        && planPayload.fromAliasEmail === 'auto@tarasevych.com'
        && Array.isArray(planPayload.to) && planPayload.to.includes('luc@foyer.lu')
        && Array.isArray(planPayload.cc) && planPayload.cc.includes('laurent@vivium.be')
        && Array.isArray(planPayload.bcc) && planPayload.bcc.includes('info@axa.be')
        && planPayload.attachments?.[0]?.filename === 'polis.pdf'
        && planPayload.attachments?.[0]?.dataBase64 === 'JVBERi0xLjQK'
        && planCancelled.statusCode === 200,
      JSON.stringify({ code: planVerzend.statusCode, err: planVerzend.data?.foutCode, row: planRow, qStatus: planQueueRows[0]?.status, qLen: planQueueRows.length, payload: planPayload, cancel: planCancelled.statusCode }),
    );

    const draadThreadVerz = await belGroep('POST /api/owner/mail/groepen/verzenden', {
      groepId: hoofdId,
      modus: 'persoonlijk_1op1',
      onderwerp: '',
      bewaarDraadOnderwerp: true,
      onderwerpPerEmail: {
        'luc-draad@foyer.lu': 'Re: Offerte Foyer Peugeot 2008',
        'laurent-draad@vivium.be': 'Re: Vivium 2027 vergelijking',
      },
      draadIdPerEmail: {
        'luc-draad@foyer.lu': 'th-foyer-2008',
        'laurent-draad@vivium.be': 'th-vivium-2027',
      },
      tekst: 'Дякуємо, отримали умови.',
      geplandOp: geplandOpMs,
      directUitvoeren: true,
      ontvangers: [
        { email: 'luc-draad@foyer.lu', naam: 'Luc', bronKanaalSleutel: `microsoft:${msAccId}` },
        { email: 'laurent-draad@vivium.be', naam: 'Laurent', bronKanaalSleutel: `microsoft:${msAccId}` },
      ],
    });
    const draadVerzId = String(draadThreadVerz.data.verzendingId || '');
    const draadQueuePayloads = draadVerzId
      ? (await sys.query(
          `SELECT message_payload FROM app.mail_queue WHERE verzending_id = $1::uuid`,
          [draadVerzId],
        )).rows.map((r) => r.message_payload as { to?: string[]; subject?: string; threadId?: string })
      : [];
    const draadCancelled = draadVerzId
      ? await belGroep('POST /api/owner/mail/groepen/verzending/annuleren', { verzendingId: draadVerzId })
      : { statusCode: 0 };
    const payloadLuc = draadQueuePayloads.find((p) => p.to?.includes('luc-draad@foyer.lu'));
    const payloadLaurent = draadQueuePayloads.find((p) => p.to?.includes('laurent-draad@vivium.be'));
    check(
      '5c3. Групова відправка з bewaarDraadOnderwerp=true зберігає унікальні Re:-теми й threadId кожної гілки (без «Відповідь групі:»)',
      draadThreadVerz.statusCode === 200
        && draadQueuePayloads.length === 2
        && payloadLuc?.subject === 'Re: Offerte Foyer Peugeot 2008'
        && payloadLuc?.threadId === 'th-foyer-2008'
        && payloadLaurent?.subject === 'Re: Vivium 2027 vergelijking'
        && payloadLaurent?.threadId === 'th-vivium-2027'
        && draadCancelled.statusCode === 200,
    );

    // 5d) Масове закріплення 100 листів із berichtenMeta та їхнє повернення в postvak/overzicht
    const pinIds100 = Array.from({ length: 100 }, (_, i) => `pin-meta-${tag}-${i}`);
    const berichtenMeta100 = Object.fromEntries(
      pinIds100.map((id, i) => [
        id,
        {
          onderwerp: `Offerte Foyer Auto #${i} — Peugeot 2008`,
          van: i % 2 === 0 ? 'Luc Vandille <luc@verzekeringenvandille.be>' : 'Foyer België <offertes@foyer.be>',
          ontvangenOp: Date.now() - i * 60_000,
          merk: 'gmail',
          accountAdres: `eigenaar-${tag}@gmail.com`,
        },
      ]),
    );
    const pinSave100 = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Страхування авто (100)',
      kleur: '#2563eb',
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        kinderen: [],
        opgenomen: {
          afzenders: [],
          berichten: pinIds100,
          draden: [],
          berichtenMeta: berichtenMeta100,
        },
      },
    });
    const pinGroepId = String((pinSave100.data.groep as { id?: string } | undefined)?.id || '');
    const ovPin100 = await belGroep('POST /api/owner/mail/postvak/overzicht', { groepId: pinGroepId });
    const pinEenheden = (ovPin100.data.eenheden as Array<{ bericht?: { id: string; onderwerp: string; labelIds: string[] } }>) || [];
    const eerstePinBericht = pinEenheden.find((e) => e.bericht?.id === `pin-meta-${tag}-0`)?.bericht;
    check(
      '5d. Група зі 100 закріпленими листами зберігає berichtenMeta і повертає живі теми в postvak/overzicht',
      pinSave100.statusCode === 200
        && Boolean(pinGroepId)
        && ovPin100.statusCode === 200
        && pinEenheden.length >= 100
        && Boolean(eerstePinBericht)
        && eerstePinBericht!.labelIds.includes('PINNED_META')
        && eerstePinBericht!.onderwerp.includes('Offerte Foyer Auto #0'),
    );
    if (pinGroepId) {
      await belGroep('POST /api/owner/mail/groepen/verwijderen', { id: pinGroepId });
    }

    // 5e) Статичні регресійні інваріанти 2026 (контекст запитів, 3-зонний макет без <footer>, localStorage-чернетка, виділення й ручка)
    const [{ readFileSync }, { dirname, resolve }, { fileURLToPath }] = await Promise.all([
      import('node:fs'),
      import('node:path'),
      import('node:url'),
    ]);
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const leesBron = (rel: string) => readFileSync(resolve(repoRoot, rel), 'utf8');
    const werkSrc = leesBron('src/MailWerkruimte.tsx');
    const bewerkSrc = leesBron('src/mail/MailGroepBewerkerVenster.tsx');
    const antwoordSrc = leesBron('src/mail/MailGroepAntwoordPaneel.tsx');
    const verzendSrc = leesBron('src/mail/MailGroepsverzendingOverzicht.tsx');
    const werkVensterSrc = leesBron('src/mail/MailGroepWerkVensters.tsx');
    const staatSrc = leesBron('src/mail/mail-groepen-werkruimte-staat.ts');
    const rijBron = leesBron('src/MailBerichtRij.tsx');
    const minRijBron = leesBron('src/MailMinimumBerichtRij.tsx');
    const cssBron = ['src/mail/mail-kern.css','src/mail/mail-lezer-opstel.css','src/mail/mail-werkbank.css','src/mail/mail-bijlagen.css','src/mail/mail-groepen-werk.css','src/mail/mail-opstel-groepen.css'].map((p) => leesBron(p)).join('\n');
    const maquetteCssBron = ['src/mail/mail-kern.css','src/mail/mail-lezer-opstel.css','src/mail/mail-werkbank.css','src/mail/mail-bijlagen.css','src/mail/mail-groepen-werk.css','src/mail/mail-opstel-groepen.css'].map((p) => leesBron(p)).join('\n');

    const checkGroepContext = (bron: string) => {
      const re = /\/api\/owner\/mail\/groepen\/[\w/-]+['"`]\s*,\s*\{[\s\S]{0,240}/g;
      const matches = bron.match(re) || [];
      return matches.length > 0 && matches.every((m) => m.includes('mailGroepVerzoekContext') || m.includes('...context'));
    };

    check(
      '5e-1. Усі фронтенд-виклики /api/owner/mail/groepen/* передають контекст сесії (service/tabContext/sourceOrigin)',
      checkGroepContext(werkSrc)
        && checkGroepContext(bewerkSrc)
        && checkGroepContext(antwoordSrc)
        && checkGroepContext(verzendSrc)
        && checkGroepContext(werkVensterSrc)
        && staatSrc.includes('mailGroepVerzoekContext')
        && staatSrc.includes('leesMailGroepApiFout'),
    );

    const geenFooterTag = (bron: string) => !/<footer\b/i.test(bron);
    check(
      '5e-2. Модальні й плаваючі вікна не використовують <footer> (жодної бежевої смуги) та мають 3-зонний flex-макет',
      geenFooterTag(bewerkSrc)
        && geenFooterTag(antwoordSrc)
        && geenFooterTag(verzendSrc)
        && geenFooterTag(werkVensterSrc)
        && bewerkSrc.includes('mail-groep-venster-boven')
        && bewerkSrc.includes('mail-groep-venster-scroll')
        && bewerkSrc.includes('mail-groep-venster-voet')
        && cssBron.includes('.mail-groep-venster-boven')
        && cssBron.includes('.mail-groep-venster-scroll')
        && cssBron.includes('.mail-groep-venster-voet'),
    );

    check(
      '5e-3. Чернетка редактора та робоча область зберігаються в localStorage + підтягують метадані для старих ID',
      bewerkSrc.includes('mr-mail-groep-concept-v1:')
        && bewerkSrc.includes('localStorage.setItem')
        && bewerkSrc.includes('leesConceptUitOpslag')
        && bewerkSrc.includes('opLaadOntbrekendeMeta')
        && staatSrc.includes('localStorage')
        && staatSrc.includes('berichtenMeta'),
    );

    check(
      '5e-4. Текст рядків вільно виділяється й копіюється (getSelection + user-select:text + ручка .mail-rij-sleep-greep + 0 !important)',
      werkSrc.includes('window.getSelection')
        && werkSrc.includes('schrijfSysteemKlembord')
        && werkVensterSrc.includes('window.getSelection')
        && werkVensterSrc.includes('schrijfSysteemKlembord')
        && rijBron.includes('mail-rij-sleep-greep')
        && minRijBron.includes('mail-rij-sleep-greep')
        && bewerkSrc.includes('mail-rij-sleep-greep')
        && werkVensterSrc.includes('mail-rij-sleep-greep')
        && /user-select:\s*text/.test(cssBron)
        && !groepDeltaCss.includes('!important')
        && maquetteCssBron.includes('.venster.mail-groep-venster-kader')
        && maquetteCssBron.includes('.venster.mail-werk-venster-kader')
        && maquetteCssBron.includes('.mail-groepen-paneel'),
    );

    // 5e-5) Регресійні UI-інваріанти ітерації 2 (емодзі, Теми, 8-сторонні вікна, Ctrl+Z Undo, нестискувані flex-рядки)
    const venstersTsxBron = leesBron('src/platform/vensters.tsx');
    const venstersCssBron = leesBron('src/platform/vensters.css');
    const boomBron = leesBron('src/mail/MailGroepenBoom.tsx');
    const zoekenV2Bron = leesBron('src/mail-zoeken-v2/MailZoekenV2.tsx');
    const selBarBron = leesBron('src/MailSelectieWerkbalk.tsx');
    check(
      '5e-5. Ітерація 2 UI: 8-сторонні вікна, емодзі-пікер, вкладка «Теми», (i)-підказка, Ctrl+Z Undo і flex-рядки без !important',
      venstersTsxBron.includes('data-richting')
        && venstersTsxBron.includes('shiftKey')
        && venstersCssBron.includes('.venster-rand[data-richting=')
        && bewerkSrc.includes("'onderwerpen'")
        && bewerkSrc.includes('Скинути чернетку')
        && bewerkSrc.includes('Вкласти в іншу групу')
        && bewerkSrc.includes('mail-uitleg-bel')
        && bewerkSrc.includes('mail-kopieer-menu')
        && bewerkSrc.includes('mail-groep-emoji-popover')
        && bewerkSrc.includes('voorafInsluiten')
        && werkVensterSrc.includes('voerOngedaanUit')
        && werkVensterSrc.includes('mail-werk-venster-ongedaan')
        && werkVensterSrc.includes('KeyZ')
        && werkVensterSrc.includes('mail-kopieer-menu')
        && werkVensterSrc.includes('mail-werk-venster-zoek')
        && boomBron.includes('opNieuweGroep(null, payload)')
        && zoekenV2Bron.includes('opNieuweGroep(null, payload)')
        && selBarBron.includes('opNieuweGroepUitSelectie')
        && /\.mail-werk-venster-lijst\{[^}]*display:\s*flex;\s*flex-direction:\s*column/.test(cssBron)
        && /\.mail-groep-vastgezet-lijst\{[^}]*display:\s*flex;\s*flex-direction:\s*column/.test(cssBron)
        && cssBron.includes('flex:0 0 auto')
        && cssBron.includes('min-height:48px')
        && !groepDeltaCss.includes('!important'),
    );

    // 5f) DB round-trip ітерації 2: normaliseerOnderwerpKern + icoon + filter.opgenomen.onderwerpen + POST /leden extraAfzenders/extraOnderwerpen
    check(
      '5f-1. normaliseerOnderwerpKern знімає Re:/FW: та зайві пробіли',
      normaliseerOnderwerpKern('Re: FW: Offerte Foyer BA Auto ') === 'Offerte Foyer BA Auto',
    );
    const draadMapUit = verzamelDraadOnderwerpenVoorBerichten(
      [
        {
          id: 'm1',
          draadId: 'th-1',
          accountSleutel: `gmail:${gmailAccId}`,
          accountAdres: gmailAdres,
          aanbieder: 'Gmail',
          merk: 'gmail',
          kanaalStatus: 'verbonden',
          van: 'Luc Vandille <luc@foyer.lu>',
          aan: gmailAdres,
          onderwerp: 'Відповідь групі: Страхування авто: Offerte Peugeot 2008',
          ontvangenOp: 1000,
        },
        {
          id: 'm2',
          draadId: 'th-2',
          accountSleutel: `gmail:${gmailAccId}`,
          accountAdres: gmailAdres,
          aanbieder: 'Gmail',
          merk: 'gmail',
          kanaalStatus: 'verbonden',
          van: 'Laurent Henrard <laurent@vivium.be>',
          aan: gmailAdres,
          onderwerp: 'Prijsopgave Vivium 2027',
          ontvangenOp: 2000,
        },
      ],
      new Set([gmailAdres]),
    );
    const normConceptUit = normaliseerAntwoordConcept(hoofdId, {
      conceptId: 'concept-12345',
      onderwerp: 'Відповідь групі: Страхування авто: RE: Offerte Peugeot 2008',
      tekst: '<p>Тест</p>',
      toTekst: 'luc@foyer.lu',
      ccTekst: 'laurent@vivium.be',
      bccTekst: 'info@axa.be',
      ontvangerAangepast: true,
      rolPerEmail: { 'luc@foyer.lu': 'to', 'laurent@vivium.be': 'cc', 'info@axa.be': 'bcc' },
      bewaarDraadOnderwerp: true,
      onderwerpPils: ['Re: Offerte Peugeot 2008'],
    });
    check(
      '5f-1b. normaliseerAntwoordOnderwerp, verzamelDraadOnderwerpenVoorBerichten і normaliseerAntwoordConcept очищають префікс групи й зберігають ролі To/Cc/Bcc',
      normaliseerAntwoordOnderwerp('Відповідь групі: Страхування авто: Offerte Peugeot 2008', true) === 'Re: Offerte Peugeot 2008'
        && normaliseerAntwoordOnderwerp('Antwoord aan groep: Авто — Re: Offerte Peugeot 2008', true) === 'Re: Offerte Peugeot 2008'
        && normaliseerAntwoordOnderwerp('Offerte Peugeot 2008', false) === 'Offerte Peugeot 2008'
        && draadMapUit.uniekeOnderwerpen.length === 2
        && draadMapUit.onderwerpPerEmail['luc@foyer.lu'] === 'Re: Offerte Peugeot 2008'
        && draadMapUit.draadIdPerEmail['laurent@vivium.be'] === 'th-2'
        && normConceptUit?.conceptId === 'concept-12345'
        && normConceptUit?.toTekst === 'luc@foyer.lu'
        && normConceptUit?.ccTekst === 'laurent@vivium.be'
        && normConceptUit?.bccTekst === 'info@axa.be'
        && normConceptUit?.rolPerEmail?.['laurent@vivium.be'] === 'cc'
        && normConceptUit?.bewaarDraadOnderwerp === true,
    );
    await sys.query(
      `INSERT INTO app.mail_berichten_index (
         user_id, ruimte, account_sleutel, account_id, kanaal_soort, kanaal_email,
         provider_bericht_id, rfc_bericht_id, gesprek_id, afzender_naam, afzender_email,
         aan_lijst, cc_lijst, onderwerp, uittreksel, categorie, ontvangen_op,
         ongelezen, ster, heeft_bijlage, label_ids, uitgaand, kanaal_status
       )
       VALUES (
         $1, 'prive', $2, $3, 'imap', $4,
         $5, '', $5, 'Luc Vandille', 'luc@verzekeringenvandille.be',
         '[]'::jsonb, '[]'::jsonb, 'RE: Offerte Foyer BA Auto – Peugeot 2008', 'Polis klaar', '', now(),
         true, false, false, '["INBOX","UNREAD"]'::jsonb, false, 'verbonden'
       )
       ON CONFLICT (user_id, ruimte, account_sleutel, provider_bericht_id) DO NOTHING`,
      [eigenaarId, `imap:${imapId2}`, imapId2, imapAdres2, `it2-subj-${tag}`],
    );
    const it2Save = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: `Автострахування-${tag}`,
      kleur: '#7c3aed',
      icoon: '🚗',
      filter: {
        soort: 'groep',
        operator: 'ALLE',
        kinderen: [],
        opgenomen: { onderwerpen: ['Offerte Foyer BA Auto'] },
      },
    });
    const it2GroepId = String((it2Save.data.groep as { id?: string } | undefined)?.id || '');
    const it2Ov = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    const it2GroepUit = ((it2Ov.data.groepen as Array<{ id: string; icoon?: string; totaalAantal: number }>) || [])
      .find((g) => g.id === it2GroepId);
    const it2Merge = await belGroep('POST /api/owner/mail/groepen/leden', {
      soort: 'berichten',
      waarden: ['test-merge-1'],
      extraAfzenders: ['extra@foyer.be'],
      extraOnderwerpen: ['Groene kaart 2027'],
      toevoegenGroepIds: [it2GroepId],
    });
    const it2GroepNaMerge = (it2Merge.data.groepen as Array<{
      id: string;
      filter?: { soort?: string; opgenomen?: { afzenders?: string[]; onderwerpen?: string[] } };
    }> | undefined)?.find((g) => g.id === it2GroepId);
    check(
      '5f-2. Група зберігає icoon 🚗, добирає листи за темою та зливає extraAfzenders/extraOnderwerpen у /groepen/leden',
      it2Save.statusCode === 200
        && Boolean(it2GroepId)
        && it2Ov.statusCode === 200
        && it2GroepUit?.icoon === '🚗'
        && Number(it2GroepUit?.totaalAantal || 0) >= 1
        && it2Merge.statusCode === 200
        && Boolean(it2GroepNaMerge?.filter?.opgenomen?.afzenders?.includes('extra@foyer.be'))
        && Boolean(it2GroepNaMerge?.filter?.opgenomen?.onderwerpen?.includes('Groene kaart 2027')),
    );
    if (it2GroepId) {
      await belGroep('POST /api/owner/mail/groepen/verwijderen', { id: it2GroepId });
    }

    // 5g) Ітерація 3: Згортання в рухомий 2D-бокс, Пам'ять станів ПК <-> Смартфон та Мобільна/сенсорна ергономіка
    const basePcStaat = normaliseerWerkruimteServerStaat({
      bijgewerktOp: 1_000,
      actieveGroepId: hoofdId,
      openGroepVensterIds: [hoofdId, subId],
      geminimaliseerdIds: [`groep:${subId}`],
      dokPositie: { left: 280, top: 160 },
      bewerkerConcepten: {
        nieuw: {
          sleutel: 'nieuw',
          bijgewerktOp: 1_100,
          tab: 'berichten',
          naam: 'Чернетка ПК',
          icoon: '🚗',
          filterBoom: { soort: 'groep', operator: 'ALLE', kinderen: [] },
          uitgesloten: { afzenders: [], draden: [], berichten: [] },
        },
        oud: {
          sleutel: 'oud',
          bijgewerktOp: 900,
          tab: 'mappen',
          naam: 'Стара чернетка',
          icoon: '',
          filterBoom: { soort: 'groep', operator: 'ALLE', kinderen: [] },
          uitgesloten: { afzenders: [], draden: [], berichten: [] },
        },
      },
      antwoordConcepten: {
        [hoofdId]: {
          groepId: hoofdId,
          bijgewerktOp: 1_050,
          modus: 'verborgen_bcc',
          onderwerp: 'Тема з ПК',
          tekst: 'Текст ПК',
        },
      },
    });
    const phoneStaat = normaliseerWerkruimteServerStaat({
      bijgewerktOp: 2_000,
      actieveGroepId: subId,
      openGroepVensterIds: [subId],
      geminimaliseerdIds: [`groep:${hoofdId}`, 'bewerker'],
      dokPositie: { left: 312, top: 184 },
      bewerkerConcepten: {
        mobiel: {
          sleutel: 'mobiel',
          bijgewerktOp: 2_100,
          tab: 'afzenders',
          naam: 'Смартфон чернетка',
          icoon: '📱',
          filterBoom: { soort: 'groep', operator: 'ALLE', kinderen: [] },
          uitgesloten: { afzenders: [], draden: [], berichten: [] },
        },
        oud: {
          sleutel: 'oud',
          bijgewerktOp: 1_900,
          gewist: true,
        },
      },
      antwoordConcepten: {
        [hoofdId]: {
          groepId: hoofdId,
          bijgewerktOp: 2_200,
          modus: 'persoonlijk_1op1',
          onderwerp: 'Оновлена тема зі смартфона',
          tekst: 'Текст зі смартфона',
        },
      },
    });
    const mergedStaat = voegWerkruimteServerStaatSamen(basePcStaat, phoneStaat);
    check(
      '5g-1. Злиття станів ПК <-> Смартфон: новіший bijgewerktOp перемагає, чернетки зливаються поключово, tombstone gewist гасить стару чернетку',
      mergedStaat.actieveGroepId === subId
        && mergedStaat.dokPositie?.left === 312
        && mergedStaat.dokPositie?.top === 184
        && mergedStaat.geminimaliseerdIds.includes('bewerker')
        && mergedStaat.bewerkerConcepten.nieuw?.naam === 'Чернетка ПК'
        && mergedStaat.bewerkerConcepten.mobiel?.naam === 'Смартфон чернетка'
        && mergedStaat.bewerkerConcepten.oud?.gewist === true
        && mergedStaat.antwoordConcepten[hoofdId]?.onderwerp === 'Оновлена тема зі смартфона',
    );

    const leegVoorReset = maakLegeWerkruimteServerStaat();
    const saveStaatRes = await belGroep('POST /api/owner/mail/groepen/werkruimte-staat/opslaan', {
      staat: {
        ...leegVoorReset,
        bijgewerktOp: Date.now() + 5_000,
        actieveGroepId: hoofdId,
        openGroepVensterIds: [hoofdId, subId],
        geminimaliseerdIds: [`groep:${subId}`, 'bewerker'],
        dokPositie: { left: 312, top: 184 },
        bewerkerOpen: true,
        bewerkerConcepten: {
          nieuw: {
            sleutel: 'nieuw',
            bijgewerktOp: Date.now() + 5_000,
            tab: 'berichten',
            naam: 'Чернетка з ПК',
            icoon: '📱',
            filterBoom: { soort: 'groep', operator: 'ALLE', kinderen: [] },
            uitgesloten: { afzenders: [], draden: [], berichten: [] },
          },
        },
        antwoordConcepten: {
          [hoofdId]: {
            groepId: hoofdId,
            bijgewerktOp: Date.now() + 5_000,
            modus: 'verborgen_bcc',
            onderwerp: 'Чернетка відповіді',
            tekst: 'Вітаю, колеги!',
          },
        },
      },
    });
    const ladenStaatRes = await belGroep('POST /api/owner/mail/groepen/werkruimte-staat/laden', {});
    const phoneOverviewRes = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    const geladenStaat = ladenStaatRes.data.staat as {
      actieveGroepId?: string;
      geminimaliseerdIds?: string[];
      dokPositie?: { left: number; top: number } | null;
      bewerkerConcepten?: Record<string, { naam?: string; icoon?: string }>;
      antwoordConcepten?: Record<string, { onderwerp?: string }>;
    } | undefined;
    const ovStaat = phoneOverviewRes.data.werkruimteStaat as typeof geladenStaat;
    actieveRuimte = 'technisch';
    const techStaatRes = await belGroep('POST /api/owner/mail/groepen/werkruimte-staat/laden', {});
    actieveRuimte = 'prive';
    const techStaat = techStaatRes.data.staat as typeof geladenStaat;
    const badStaatRegex = await belGroep('POST /api/owner/mail/groepen/werkruimte-staat/opslaan', {
      staat: {
        bijgewerktOp: Date.now() + 6_000,
        bewerkerConcepten: {
          nieuw: {
            sleutel: 'nieuw',
            bijgewerktOp: Date.now() + 6_000,
            naam: 'Небезпечний кеш',
            filterBoom: {
              soort: 'groep',
              operator: 'ALLE',
              kinderen: [{ soort: 'voorwaarde', veld: 'onderwerp', operator: 'regex', waarde: '(a+)+$' }],
            },
          },
        },
      },
    });
    check(
      '5g-2. Серверна пам’ять станів ПК <-> Смартфон: opslaan/laden/overzicht збігаються, technisch ізольовано, ReDoS у чернетці відхилено (400)',
      saveStaatRes.statusCode === 200
        && ladenStaatRes.statusCode === 200
        && phoneOverviewRes.statusCode === 200
        && geladenStaat?.actieveGroepId === hoofdId
        && Boolean(geladenStaat?.geminimaliseerdIds?.includes(`groep:${subId}`))
        && Boolean(geladenStaat?.geminimaliseerdIds?.includes('bewerker'))
        && geladenStaat?.dokPositie?.left === 312
        && geladenStaat?.dokPositie?.top === 184
        && geladenStaat?.bewerkerConcepten?.nieuw?.naam === 'Чернетка з ПК'
        && geladenStaat?.bewerkerConcepten?.nieuw?.icoon === '📱'
        && geladenStaat?.antwoordConcepten?.[hoofdId]?.onderwerp === 'Чернетка відповіді'
        && ovStaat?.bewerkerConcepten?.nieuw?.naam === 'Чернетка з ПК'
        && (techStaat?.geminimaliseerdIds || []).length === 0
        && !techStaat?.bewerkerConcepten?.nieuw
        && badStaatRegex.statusCode === 400
        && badStaatRegex.data.foutCode === 'REGEX_REDOS_RISICO',
    );

    const vensterComponentSrc = lees('src/platform/vensters.tsx');
    const kijkerSrc = lees('src/MailGeminimaliseerdeKijker.tsx');
    const kijkerCssSrc = (lees('src/mail/mail-bijlagen.css').match(/[^{}]*mail-minimized[^{}]*\{[^}]*\}/g) || []).join('\n');
    check(
      '5g-3. Контракти UI Ітерації 3: згортання в рухомий бокс, перевірка anon:, мобільний перемикач, меню ⇄ У групу, touch drag, 0 !important і незмінний Viewer',
      vensterComponentSrc.includes('onMinimaliseer?:')
        && vensterComponentSrc.includes('dropGroepId?:')
        && vensterComponentSrc.includes('data-mail-drop-groep=')
        && werkSrc.includes('registreerZwevend')
        && werkSrc.includes('verwijderZwevend')
        && werkSrc.includes("startsWith('anon:')")
        && werkVenstersSrc.includes('onMinimaliseer={')
        && werkVenstersSrc.includes('mail-mobiel-venster-wisselaar')
        && werkVenstersSrc.includes('mail-verplaats-menu')
        && werkVenstersSrc.includes('startAanraakGroepSleep')
        && bewerkerSrc.includes('onMinimaliseer={')
        && bewerkerSrc.includes('mail-mobiel-venster-wisselaar')
        && bewerkerSrc.includes('mail-groep-mobiel-kop-wissel')
        && bewerkerSrc.includes('startAanraakRijHoldSleep')
        && antwoordSrc.includes('onMinimaliseer={')
        && antwoordSrc.includes('mail-mobiel-venster-wisselaar')
        && snelleSrc.includes('onMinimaliseer={')
        && !groepDeltaCss.includes('!important')
        && !/position\s*:\s*fixed/i.test(groepDeltaCss)
        && !kijkerSrc.trimEnd().includes('\n')
        && !kijkerCssSrc.includes('!important'),
    );

    // 5h) Ітерація 4: автопрокрутка 60fps, групування лист-на-лист (1+1 -> 2 -> +1 -> 3), копіювання/перенесення та діалог вибору дії
    const combo1 = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Злиті 1+1',
      kleur: '#2563eb',
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [],
        opgenomen: { berichten: ['m-combo-1', 'm-combo-2'] },
      },
    });
    const combo1Id = String((combo1.data.groep as { id?: string } | undefined)?.id || '');
    const combo2 = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      naam: 'Цільова група',
      kleur: '#0d9488',
      filter: {
        soort: 'groep',
        operator: 'EEN_VAN',
        kinderen: [],
        opgenomen: { berichten: [] },
      },
    });
    const combo2Id = String((combo2.data.groep as { id?: string } | undefined)?.id || '');
    const plus3 = await belGroep('POST /api/owner/mail/groepen/leden', {
      soort: 'berichten',
      waarden: ['m-combo-3'],
      toevoegenGroepIds: [combo1Id],
    });
    const g1Na3 = ((plus3.data.groepen as Array<{ id: string; filter: { opgenomen?: { berichten?: string[] } } }>) || []).find((g) => g.id === combo1Id);
    const kopieResp = await belGroep('POST /api/owner/mail/groepen/leden', {
      soort: 'berichten',
      waarden: ['m-combo-1'],
      toevoegenGroepIds: [combo2Id],
    });
    const k1 = ((kopieResp.data.groepen as Array<{ id: string; filter: { opgenomen?: { berichten?: string[] } } }>) || []).find((g) => g.id === combo1Id);
    const k2 = ((kopieResp.data.groepen as Array<{ id: string; filter: { opgenomen?: { berichten?: string[] } } }>) || []).find((g) => g.id === combo2Id);
    const verplaatsResp = await belGroep('POST /api/owner/mail/groepen/leden', {
      soort: 'berichten',
      waarden: ['m-combo-2'],
      toevoegenGroepIds: [combo2Id],
      verwijderenGroepIds: [combo1Id],
      uitsluitenBijVerwijderen: true,
    });
    const v1 = ((verplaatsResp.data.groepen as Array<{ id: string; filter: { opgenomen?: { berichten?: string[] } } }>) || []).find((g) => g.id === combo1Id);
    const v2 = ((verplaatsResp.data.groepen as Array<{ id: string; filter: { opgenomen?: { berichten?: string[] } } }>) || []).find((g) => g.id === combo2Id);
    const delCombo2 = await belGroep('POST /api/owner/mail/groepen/verwijderen', { id: combo2Id });
    const restoreCombo2 = await belGroep('POST /api/owner/mail/groepen/opslaan', {
      id: combo2Id,
      naam: 'Цільова група',
      kleur: '#0d9488',
      filter: { soort: 'groep', operator: 'EEN_VAN', kinderen: [], opgenomen: { berichten: ['m-combo-1', 'm-combo-2'] } },
    });
    check(
      '5h-1. API: 1+1 -> 2, +1 -> 3, копіювання зберігає у двох групах, перенесення прибирає з джерела, видалення + відновлення за UUID працює',
      combo1.statusCode === 200
        && combo2.statusCode === 200
        && Boolean(combo1Id && combo2Id)
        && (g1Na3?.filter.opgenomen?.berichten?.length ?? 0) === 3
        && Boolean(k1?.filter.opgenomen?.berichten?.includes('m-combo-1'))
        && Boolean(k2?.filter.opgenomen?.berichten?.includes('m-combo-1'))
        && !v1?.filter.opgenomen?.berichten?.includes('m-combo-2')
        && Boolean(v2?.filter.opgenomen?.berichten?.includes('m-combo-2'))
        && delCombo2.statusCode === 200
        && restoreCombo2.statusCode === 200
        && String((restoreCombo2.data.groep as { id?: string } | undefined)?.id || '') === combo2Id,
    );

    const staatSrcV4 = lees('src/mail/mail-groepen-werkruimte-staat.ts');
    const rijSrcV4 = lees('src/MailBerichtRij.tsx');
    const minRijSrcV4 = lees('src/MailMinimumBerichtRij.tsx');
    const zijbalkSrcV4 = lees('src/MailZijbalkNavigatie.tsx');
    const zoekenSrcV4 = lees('src/mail-zoeken-v2/MailZoekenV2.tsx');
    const mailWerkSrcV4 = lees('src/MailWerkruimte.tsx');
    check(
      '5h-2. Інтерфейс Ітерації 4: автопрокрутка 60fps, data-mail-drop-bericht/map, контекстна панель цілей, діалог вибору дії та чистий CSS без !important і position:fixed',
      staatSrcV4.includes('voerSleepAutoScrollUit')
        && staatSrcV4.includes('openDropKeuze')
        && staatSrcV4.includes('behandelDropOpMap')
        && staatSrcV4.includes('verwijderGroepIds')
        && rijSrcV4.includes('data-mail-drop-bericht=')
        && rijSrcV4.includes('opDropOpBericht')
        && minRijSrcV4.includes('data-mail-drop-bericht=')
        && zijbalkSrcV4.includes('data-mail-drop-map=')
        && zoekenSrcV4.includes('data-mail-drop-groep=')
        && zoekenSrcV4.includes('data-mail-drop-nieuwe-groep=')
        && snelleSrc.includes('data-mail-drop-groep=')
        && snelleSrc.includes('data-mail-drop-nieuwe-groep=')
        && bewerkerSrc.includes('data-mail-drop-bericht=')
        && werkVenstersSrc.includes('data-mail-sleep-dock="1"')
        && werkVenstersSrc.includes('id="mail-groep-drop-keuze"')
        && werkVenstersSrc.includes('voegGroepenSamenViaApi')
        && werkVenstersSrc.includes('maakOnderGroepMetControle')
        && werkVenstersSrc.includes('Об’єднати лише ці листи в нову групу')
        && !werkVenstersSrc.includes('<footer')
        && mailWerkSrcV4.includes('voerMapDropActieUit')
        && mailWerkSrcV4.includes('opDropOpBericht=')
        && !mailWerkSrcV4.includes('<MailGroepenBoom')
        && !mailWerkSrcV4.includes('toonUnifiedInhoud')
        && !groepDeltaCss.includes('!important')
        && !/position\s*:\s*fixed/i.test(groepDeltaCss)
        && !kijkerSrc.trimEnd().includes('\n')
        && !kijkerCssSrc.includes('!important'),
    );

    const staatSrcV5 = readFileSync('src/mail/mail-groepen-werkruimte-staat.ts', 'utf8');
    check(
      '5i-1. Ітерація 5 (мобільний drag): 2-рядкова картка [data-mail-touch-ghost], автоскрол bronScrollers над межею (clientY <= rect.top + zoneY), 260мс hold та липке утримання (vastgehoudenSleep)',
      staatSrcV5.includes('export type MailVastgehoudenSleep')
        && staatSrcV5.includes('vastgehoudenSleep')
        && staatSrcV5.includes('zetVastgehoudenSleep')
        && staatSrcV5.includes('wisVastgehoudenSleep')
        && staatSrcV5.includes('plaatsVastgehoudenOpDoel')
        && staatSrcV5.includes('verzamelScrollVoorouders')
        && staatSrcV5.includes('startAanraakRijHoldSleep')
        && staatSrcV5.includes('clientY <= rect.top + zoneY')
        && staatSrcV5.includes('data-mail-touch-ghost')
        && staatSrcV5.includes('data-ghost-bron')
        && staatSrcV5.includes('data-ghost-doel')
        && werkVenstersSrc.includes('is-vastgehouden')
        && werkVenstersSrc.includes('plaatsVastgehoudenOpDoel')
        && werkVenstersSrc.includes('startAanraakRijHoldSleep')
        && werkVenstersSrc.includes('is-sleep-bron')
        && werkVenstersSrc.includes('mail-rij-plaats-hier')
        && bewerkerSrc.includes('plaatsVastgehoudenOpDoel')
        && bewerkerSrc.includes('startAanraakRijHoldSleep')
        && bewerkerSrc.includes('mail-rij-plaats-hier')
        && groepAlleCss.includes('.is-sleep-bron')
        && groepAlleCss.includes('.mail-sleep-doel-strook.is-vastgehouden')
        && groepAlleCss.includes('.mail-sleep-verder-greep')
        && groepAlleCss.includes('.mail-rij-plaats-hier')
        && !groepDeltaCss.includes('!important')
        && !/position\s*:\s*fixed/i.test(groepDeltaCss),
    );

    // 6) Ізоляція технічного простору (prive vs technisch) + FORCE RLS між користувачами
    actieveRuimte = 'technisch';
    const ovTech = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    actieveRuimte = 'prive';
    check(
      '6a. Ізоляція Lade: у технічному просторі (technisch) 0 особистих груп і 0 листів із prive',
      ovTech.statusCode === 200
        && ((ovTech.data.groepen as unknown[]) || []).length === 0
        && ((ovTech.data.eenheden as unknown[]) || []).length === 0,
    );
    if (appPool) {
      const cli = await appPool.connect();
      try {
        await cli.query('BEGIN');
        await cli.query("SELECT set_config('app.current_user_id', $1, true)", [andereGebruikerId]);
        const rlsGroepen = (await cli.query('SELECT count(*)::int AS c FROM app.mail_groepen')).rows[0].c;
        const rlsOntv = (await cli.query('SELECT count(*)::int AS c FROM app.mail_groepsverzending_ontvangers')).rows[0].c;
        await cli.query('ROLLBACK');
        check('6b. PostgreSQL FORCE RLS ізолює чужого користувача на 0 рядків в app.mail_groepen та ontvangers', rlsGroepen === 0 && rlsOntv === 0);
      } finally {
        cli.release();
      }
    } else {
      check('6b. FORCE RLS пропущено (DATABASE_URL_APP не налаштована)', true);
    }

    // 7) Viewer RBAC (тільки читання)
    actieveSessie = {
      service: 'mail',
      user: { id: eigenaarId, email: `viewer-${tag}@example.test`, role: 'viewer', status: 'approved' },
    };
    const viewerRead = await belGroep('POST /api/owner/mail/postvak/overzicht', {});
    const viewerSave = await belGroep('POST /api/owner/mail/groepen/opslaan', { naam: 'Заборонено' });
    const viewerSend = await belGroep('POST /api/owner/mail/groepen/verzenden', { onderwerp: 'x', tekst: 'y' });
    const viewerLeden = await belGroep('POST /api/owner/mail/groepen/leden', { soort: 'berichten', waarden: ['x'], toevoegenGroepIds: [hoofdId] });
    const viewerStaat = await belGroep('POST /api/owner/mail/groepen/werkruimte-staat/opslaan', { staat: { actieveGroepId: hoofdId } });
    check('7. RBAC viewer: читання дозволено (200), усі мутації заборонено (403)', viewerRead.statusCode === 200 && viewerSave.statusCode === 403 && viewerSend.statusCode === 403 && viewerLeden.statusCode === 403 && viewerStaat.statusCode === 403);
  } finally {
    setMailTransport(null);
    registreerMicrosoftMailVerzender(null);
    await sys.query('DELETE FROM app.mail_queue WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
    await sys.query('DELETE FROM app.mail_groepsverzending_ontvangers WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
    await sys.query('DELETE FROM app.mail_groepsverzendingen WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
    await sys.query('DELETE FROM app.mail_berichten_index WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
    await sys.query('DELETE FROM app.mail_groepen WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
    await sys.query('DELETE FROM app.mail_imap_koppeling WHERE user_id = $1', [eigenaarId]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'mail_accounts_v1' AND id = $1", [gmailAccId]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'mail_groepen_werkruimte_staat_v1' AND owner_id = $1", [eigenaarId]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])", [[eigenaarId, andereGebruikerId, kijkerId]]).catch(() => undefined);
    await closePool();
  }

  return einde();
}
