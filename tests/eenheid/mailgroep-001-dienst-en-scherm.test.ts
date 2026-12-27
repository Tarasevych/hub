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
  const bewerkerSrc = lees('src/mail/MailGroepBewerkerVenster.tsx');
  const antwoordSrc = lees('src/mail/MailGroepAntwoordPaneel.tsx');
  const overzichtSrc = lees('src/mail/MailGroepsverzendingOverzicht.tsx');
  const werkVenstersSrc = lees('src/mail/MailGroepWerkVensters.tsx');
  const staatSrc = lees('src/mail/mail-groepen-werkruimte-staat.ts');
  const werkSrc = lees('src/MailWerkruimte.tsx');
  const cssSrc = lees('src/mail/mail-kern.css');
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
    kanaalSrc.includes('vorm="rond"') && boomSrc.includes('vorm="rond"') && antwoordSrc.includes('vorm="rond"') && !kanaalSrc.includes('<svg'),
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
      && cssSrc.includes('.mail-werk-venster-kader.is-venster-sleep-doel'),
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
    check('7. RBAC viewer: читання дозволено (200), усі мутації заборонено (403)', viewerRead.statusCode === 200 && viewerSave.statusCode === 403 && viewerSend.statusCode === 403 && viewerLeden.statusCode === 403);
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
    await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])", [[eigenaarId, andereGebruikerId, kijkerId]]).catch(() => undefined);
    await closePool();
  }

  return einde();
}
