// Модульні випробування повноцінної заміни блоку «Останні розгортання» UITROL-007 (прапорець uitrol-recent-v3, міграція 0383).
// Eenheidstests voor het volledige werkgebied «Recente uitrollen» UITROL-007 (vlag uitrol-recent-v3, migratie 0383).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { taalFouten } from './hulp/taalcontrole';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import {
  opmerkingenLijst,
  opmerkingPlaatsen,
  resetUitrolOpmerkingenGeheugenVoorTests,
  verkennenArtefactAanpassen,
  verkennenArtefactOpslaan,
  verkennenArtefactenLijst,
} from '../../backend/uitrol-opmerkingen';
import {
  bouwReeleDeelnemers,
  bouwServerReleaseItems,
  converteerServerRegels,
} from '../../src/uitrol/recent-v3/uitrol-recent-v3-adapter';
import type { Overzicht, Run } from '../../src/uitrol/types';
import type { PogingUit } from '../../shared/uitrol-pogingen';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-recent-v3');
  const root = process.cwd();
  const oudeDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;

  try {
    resetUitrolOpmerkingenGeheugenVoorTests();

    // 1. Міграція 0383 та прапорець uitrol-recent-v3
    const sql0383 = readFileSync(join(root, 'migrations/0383_uitrol_recent_v3.sql'), 'utf8');
    check(
      '0383: реєструє прапорець uitrol-recent-v3 безпечно вимкненим за замовчуванням (aan = false, standaard = false)',
      sql0383.includes("'uitrol-recent-v3'") && sql0383.includes('false,') && sql0383.includes('ON CONFLICT (sleutel) DO NOTHING'),
    );
    const omschrijvingMatch = /'uitrol-recent-v3',\s*'([^']+)',\s*false,\s*false/s.exec(sql0383);
    const omschrijvingLen = omschrijvingMatch ? omschrijvingMatch[1].length : 999;
    check(
      `0383: довжина omschrijving (${omschrijvingLen}) вкладається в обмеження feature_flags_omschrijving_check (<= 300)`,
      omschrijvingLen >= 20 && omschrijvingLen <= 300,
    );
    check(
      '0383: додає колонку rijke_staat jsonb та таблицю app.uitrol_verkennen_artefacten із FORCE ROW LEVEL SECURITY',
      sql0383.includes('ADD COLUMN IF NOT EXISTS rijke_staat jsonb') &&
        sql0383.includes('CREATE TABLE IF NOT EXISTS app.uitrol_verkennen_artefacten') &&
        sql0383.includes('ALTER TABLE app.uitrol_verkennen_artefacten FORCE ROW LEVEL SECURITY'),
    );

    const vlagUitleg = VLAG_UITLEG['uitrol-recent-v3'];
    check('VLAG_UITLEG містить опис прапорця uitrol-recent-v3', Boolean(vlagUitleg));
    if (vlagUitleg) {
      const ukTekst = `${vlagUitleg.naam[0]} ${vlagUitleg.wat[0]} ${vlagUitleg.wanneer[0]} ${vlagUitleg.gevolg[0]}`;
      const nlTekst = `${vlagUitleg.naam[1]} ${vlagUitleg.wat[1]} ${vlagUitleg.wanneer[1]} ${vlagUitleg.gevolg[1]}`;
      const fouten = taalFouten('uitrol-recent-v3', ukTekst, nlTekst);
      check(`VLAG_UITLEG[uitrol-recent-v3] чиста українська та нідерландська мова (${fouten.join('; ') || 'OK'})`, fouten.length === 0);
    }

    // 2. Серверне збереження rijkeStaat та адаптація артефактів «Огляд» (Verkennen)
    const eigenaar = { id: 'usr-owner-v3', naam: 'Павло Тарасевич', rol: 'owner' as const };
    await opmerkingPlaatsen(eigenaar, {
      uitrolSleutel: 'run:20261212-082500',
      versie: '20261212-082500',
      tekst: 'Таблиця перевірки здоров’я після встановлення',
      toon: 'ok',
      rijkeStaat: {
        attachments: [{ id: 'att-svg-1', kind: 'image', name: 'ping-11ms.svg', size: '4.2 KB' }],
        editHistory: [{ at: '09:05', text: 'Початкова нотатка' }],
      },
    });
    const lijstRes = await opmerkingenLijst(eigenaar, { uitrolSleutel: 'run:20261212-082500' });
    check(
      'rijkeStaat зберігається й повертається в opmerkingenLijst',
      lijstRes.opmerkingen.length === 1 &&
        Array.isArray((lijstRes.opmerkingen[0].rijkeStaat as { attachments?: unknown[] })?.attachments),
    );

    const verkennenVoor = await verkennenArtefactenLijst();
    check('verkennenArtefactenLijst повертає стартовий каталог напрацювань', verkennenVoor.artefacten.length >= 2);
    const eersteSleutel = verkennenVoor.artefacten[0].sleutel;
    const tellerVoor = verkennenVoor.artefacten[0].aanpassingenTeller;
    const aangepast = await verkennenArtefactAanpassen(eigenaar, {
      sleutel: eersteSleutel,
      uitrolSleutel: 'run:20261212-082500',
    });
    check(
      'verkennenArtefactAanpassen збільшує лічильник адаптацій',
      aangepast.ok && aangepast.aanpassingenTeller === tellerVoor + 1,
    );

    // 3. Адаптер даних bouwServerReleaseItems (активний випуск 20261212-082500, серія помилок 20261212-031800, обрив PogingUit, очікування Passkey)
    const nepRuns: Run[] = [
      {
        id: 'run-live-46',
        staat: 'klaar',
        pct: 100,
        versie: '20261212-082500',
        methode: 'passkey',
        voorbereider: 'GitHub (handmatig): Tarasevych/hub@20261212-082500',
        goedgekeurdDoor: 'Павло Тарасевич',
        gestart: '2026-12-12T08:58:00Z',
        geeindigd: '2026-12-12T09:02:16Z',
        uk: 'Випуск 20261212-082500 встановлено (схвалено passkey).',
        nl: 'Release 20261212-082500 geïnstalleerd (goedgekeurd met passkey).',
        bytes: 88_400_000,
        sha256: '4b8c9d2e10a7f63e8d91c5b34a207719f8c04d12a6b5e99c1304f8d2c71a603e',
        commit: 'd51ad3324c131dc7e0bf3ba7035300b1987f43a0',
      },
      {
        id: 'run-fail-45',
        staat: 'mislukt',
        pct: 82,
        versie: '20261212-031800',
        voorstelId: 'voorstel-bewaard-45',
        methode: 'passkey',
        voorbereider: 'tarasevych.pavlo@gmail.com',
        gestart: '2026-12-12T07:32:00Z',
        geeindigd: '2026-12-12T07:32:15Z',
        reden: '[installeer] FOUT: migratieproef mislukt',
        uk: 'Встановлення не вдалося на кроці проби міграцій.',
        nl: 'Installatie mislukt bij migratieproef.',
      },
    ];
    const nepPogingen: PogingUit[] = [
      {
        id: 'pog-1',
        tijd: '2026-12-12T07:10:00Z',
        voorstelId: '',
        versie: '20261212-031000',
        voorbereider: 'Павло Тарасевич',
        etappe: 'stuk',
        code: 'NETWERK_WEG',
        redenBekend: true,
        bytes: 14_000_000,
        totaal: 88_000_000,
        procent: 16,
      },
    ];
    const nepOverzicht: Overzicht = {
      schakelaar: true,
      omgeving: 'prod',
      actieveVersie: '20261212-082500',
      ik: { id: 'usr-owner-v3', email: 'tarasevych.pavlo@gmail.com', naam: 'Павло Тарасевич' },
      passkeys: [{ id: 'pk-1', naam: 'Windows Hello' }],
      grants: [],
      voorstellen: [
        {
          id: 'voorstel-wacht-47',
          versie: '20261212-123000',
          sha256: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555ffff66667777888899990000',
          bytes: 89_100_000,
          status: 'wacht-op-goedkeuring',
          aangemaaktOp: '2026-12-12T09:15:00Z',
          bijgewerktOp: '2026-12-12T09:15:05Z',
          voorbereider: 'GitHub Releases',
          pakketAanwezig: true,
        },
        {
          id: 'voorstel-bewaard-45',
          versie: '20261212-031800',
          sha256: 'bbbb1111bbbb2222cccc3333dddd4444eeee5555ffff66667777888899990000',
          bytes: 87_900_000,
          status: 'afgewezen',
          aangemaaktOp: '2026-12-12T07:31:00Z',
          bijgewerktOp: '2026-12-12T07:32:15Z',
          pakketAanwezig: true,
        },
      ],
    };

    const items = bouwServerReleaseItems({
      lang: 'uk',
      recent: nepRuns,
      pogingen: nepPogingen,
      data: nepOverzicht,
      actieveRun: null,
    });
    check('bouwServerReleaseItems об’єднує пропозицію, запуски та обірвану спробу (4 записи)', items.length === 4);
    check(
      'Очікуюча пропозиція має стан wacht («Чекає Passkey»)',
      items[0].kind === 'wacht' && items[0].statusLabel === 'Чекає Passkey',
    );
    check(
      'Активний випуск 20261212-082500 позначено «На сайті зараз» (stageIndex 7, 100%)',
      items[1].version === '20261212-082500' &&
        items[1].kind === 'klaar' &&
        items[1].statusLabel === 'На сайті зараз' &&
        items[1].stageIndex === 7 &&
        items[1].pct === 100,
    );
    check(
      'Невдалий запуск зі збереженим архівом має resumable === true',
      items[2].version === '20261212-031800' && items[2].kind === 'mislukt' && items[2].resumable === true,
    );
    check(
      'Обірвана в браузері спроба PogingUit має kind === afgebroken',
      items[3].kind === 'afgebroken' && items[3].uitrolSleutel === 'poging:pog-1',
    );

    const logRegels = converteerServerRegels(
      [
        { nr: 7, tijd: '2026-12-12T09:00:00Z', niveau: 'ok', tekst: '[migraties] 0383_uitrol_recent_v3 voltooid' },
        { nr: 8, tijd: '2026-12-12T09:00:05Z', niveau: 'ok', tekst: '[installeer] migraties uitvoeren…' },
      ],
      'uk',
    );
    check(
      'converteerServerRegels витягує тег, перекладає [installeer] українською через vertaalRegel і зберігає оригінал у .rawText',
      logRegels.length === 2 &&
        logRegels[0].tag === 'migraties' &&
        logRegels[0].lvl === 'ok' &&
        logRegels[1].vertaald === true &&
        logRegels[1].text.includes('виконання міграцій') &&
        Boolean(logRegels[1].rawText && logRegels[1].rawText.includes('migraties uitvoeren')),
    );

    // 3b. UITROL-008: Чиста нідерландська локалізація адаптера (0 кирилиці в статусних підписах) та реальні учасники без демо-персонажів
    const itemsNl = bouwServerReleaseItems({
      lang: 'nl',
      recent: nepRuns,
      pogingen: nepPogingen,
      data: nepOverzicht,
      actieveRun: null,
    });
    check(
      'bouwServerReleaseItems (nl): статуси випусків чисто нідерландською без кирилиці',
      itemsNl[0].statusLabel === 'Wacht op Passkey' &&
        itemsNl[1].statusLabel === 'Live op de site' &&
        !/[А-Яа-яІіЇїЄєҐґ]/.test(`${itemsNl[0].statusLabel} ${itemsNl[1].statusLabel} ${itemsNl[1].risk} ${itemsNl[1].tests}`),
    );
    const reeleDeelnemers = bouwReeleDeelnemers({
      ...nepOverzicht,
      beleid: {
        tegels: [
          { slug: 'antigravity', naam: 'Antigravity', modus: 'always', verbindingen: { technisch: 1, algemeen: 1 } } as never,
        ],
      } as never,
    });
    check(
      'bouwReeleDeelnemers повертає лише реального власника й активних агентів без жодних вигаданих профілів',
      reeleDeelnemers.length === 2 &&
        reeleDeelnemers[0].name === 'Павло Тарасевич' &&
        reeleDeelnemers[1].isAiAgent === true &&
        !JSON.stringify(reeleDeelnemers).includes('Марія') &&
        !JSON.stringify(reeleDeelnemers).includes('Олександр') &&
        !JSON.stringify(reeleDeelnemers).includes('Іван'),
    );

    const opgeslagenArt = await verkennenArtefactOpslaan(eigenaar, {
      soort: 'checklist',
      titelUk: 'Перевірка цілісності релізу UITROL-008',
      titelNl: 'Integriteitscontrole release UITROL-008',
      inhoud: '1. Перевірити SHA-256\n2. Звірити health-check',
      etiketten: ['uitrol-008', 'sha256'],
    });
    check(
      'verkennenArtefactOpslaan зберігає нове напрацювання в каталозі «Огляд» і стартовий каталог не містить вигаданих імен',
      Boolean(opgeslagenArt.artefact.id) &&
        !JSON.stringify(verkennenVoor.artefacten).includes('Марія Сидоренко') &&
        !JSON.stringify(verkennenVoor.artefacten).includes('Олександр Коваль'),
    );

    // 4. Перевірка повної заміни старого блоку в BeheerUitrolWeergave.tsx, REESTR-LOGO-001 та мобільного спливного розширення #ut-mob-expand-confirm
    const beheerTsx = readFileSync(join(root, 'src/BeheerUitrolWeergave.tsx'), 'utf8');
    check(
      'BeheerUitrolWeergave.tsx: повністю замінює стару секцію ut-recent-titel на <UitrolRecentV3Blok при увімкненому прапорці зі збереженням гілки вимкнення (VLAG-001)',
      beheerTsx.includes('const recentV3Aan = useUitrolRecentV3() || opmerkingenAan;') &&
        beheerTsx.includes('<UitrolRecentV3Blok') &&
        beheerTsx.includes("recentV3Aan ? (") &&
        beheerTsx.includes("aria-labelledby='ut-recent-titel'"),
    );

    const merkBridgeTsx = readFileSync(join(root, 'src/uitrol/recent-v3/uitrol-recent-v3-merk.tsx'), 'utf8');
    check(
      'REESTR-LOGO-001: uitrol-recent-v3-merk.tsx малює логотипи винятково через канонічний компонент <Merk>',
      merkBridgeTsx.includes("import Merk from '../../merk/Merk'") && merkBridgeTsx.includes('createElement(Merk,'),
    );

    const runtimeTs = readFileSync(join(root, 'src/uitrol/recent-v3/uitrol-recent-v3-runtime.ts'), 'utf8');
    const recentCss = readFileSync(join(root, 'src/uitrol/recent-v3/uitrol-recent-v3.css'), 'utf8');
    check(
      'Мобільне спливне розширення кнопок підтвердження (#ut-mob-expand-confirm): наявне в runtime та CSS (position: fixed, z-index: 10055, таймер автоповернення, скасування кліком зовні та смарагдовий стан успіху)',
      runtimeTs.includes("mobExpandEl.id = 'ut-mob-expand-confirm'") &&
        runtimeTs.includes('function openMobileExpandConfirm(') &&
        runtimeTs.includes('function confirmMobileExpandSession(') &&
        runtimeTs.includes('function closeMobileExpandConfirm(') &&
        runtimeTs.includes('function isMobileExpandConfirmMode(') &&
        recentCss.includes('#ut-mob-expand-confirm') &&
        recentCss.includes('z-index: 10055') &&
        recentCss.includes('#ut-mob-expand-confirm[data-state="success"]'),
    );

    // 5. UITROL-008: Кастомний двомовний календар/час (без системних <input type="date|time">), ізоляція CSS, контейнер 606px, продуктивність і месенджери
    const v3BlokTsx = readFileSync(join(root, 'src/uitrol/recent-v3/UitrolRecentV3Blok.tsx'), 'utf8');
    check(
      'UITROL-008: #ut-schedule-send-pop використовує власний двомовний календар і 24-год пікер часу з кнопкою Застосувати / Instellen (без системних input[type=date|time])',
      runtimeTs.includes('ut-sched-picker-card') &&
        runtimeTs.includes('data-sched-picker-apply="true"') &&
        runtimeTs.includes("uiText('Застосувати', 'Instellen')") &&
        !runtimeTs.includes('id="ut-sched-date-inp"') &&
        !runtimeTs.includes('id="ut-sched-time-inp"'),
    );
    check(
      'UITROL-008: термінал має перемикач «Оригінал» (term-orig-toggle), месенджери Telegram/WhatsApp/Slack/Microsoft Teams проходять через <Merk>, а спливні вікна заморожують позицію при наведенні',
      runtimeTs.includes('data-action="term-orig-toggle"') &&
        runtimeTs.includes("id: 'telegram', lbl: 'Telegram'") &&
        runtimeTs.includes("id: 'whatsapp', lbl: 'WhatsApp'") &&
        runtimeTs.includes("id: 'slack', lbl: 'Slack'") &&
        runtimeTs.includes("id: 'teams', lbl: 'Microsoft Teams'") &&
        merkBridgeTsx.includes("teams: { slug: 'microsoftteams'") &&
        runtimeTs.includes('ctx.lockedPlacement'),
    );
    check(
      'UITROL-008: CSS ізолює primitieven.css (details > summary::after, min-height: 0), ховає дубль дзвіночка в реальному хабі та має @container ut-v3 (max-width: 780px)',
      recentCss.includes('details > summary::after') &&
        recentCss.includes('container-name: ut-v3') &&
        recentCss.includes('@container ut-v3 (max-width: 780px)') &&
        recentCss.includes('[data-real-hub="true"] #btn-site-notif-bell'),
    );
    check(
      'UITROL-008: UitrolRecentV3Blok спостерігає лише class і data-theme (без style), дедуплікує опитування через serverItemsFingerprint і синхронізується з CANONICAL_NOTICE_EVENT',
      v3BlokTsx.includes("attributeFilter: ['class', 'data-theme']") &&
        !v3BlokTsx.includes("'style'") &&
        v3BlokTsx.includes('serverItemsFingerprint') &&
        v3BlokTsx.includes('CANONICAL_NOTICE_EVENT') &&
        v3BlokTsx.includes('isRealHubMode: true'),
    );
  } finally {
    if (oudeDbUrl !== undefined) process.env.DATABASE_URL = oudeDbUrl;
  }

  return einde();
}
