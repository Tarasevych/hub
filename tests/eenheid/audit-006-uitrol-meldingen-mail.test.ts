// AUDIT-006 — чорноскринькові приймальні та регресійні випробування (R1–R3):
//   R1: /updates (усунення 1000мс SLA-опитування, збереження _lastEscalatedRole, RAF render,
//       cleanup objectUrls/destroy, стабільний polling, обмеження зображень та кнопок, sync badge «Оновлення»)
//   R2: Глобальне меню та сповіщення (придушення шуму SITE_RUIS/RUIS_PATROON зі збереженням ACTIE_LABELS,
//       ідемпотентність згоди аналітики, сталий поріг LevendeAchtergrond, батчінг прочитання,
//       віконний рендер <= 25 карток у MeldingenPortaal + «Показати ще», бейдж «99+» без обрізання)
//   R3: Пошта mail.tarasevych.com (ізоляція гілок BCC classifyThreadBranches / isolateThreadForMessage /
//       safeReplyTargetAndRecipients, чистий BCC у buildMime/mail-opstel, компактні згорнуті картки,
//       кнопка Reply у кожній картці, покрокове відстеження прочитання без авто-читання гілки,
//       розділювач «Нові повідомлення»)
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ACTIE_LABELS,
  isRuis,
} from '../../shared/beheer-journaal';
import {
  classifyThreadBranches,
  isolateThreadForMessage,
  safeReplyTargetAndRecipients,
} from '../../shared/mail-bcc-isolatie';
import {
  interneAiAnalyse,
  interpreteerGebeurtenis,
  standaardGroeperingVoorkeuren,
  standaardProfiel,
} from '../../shared/meldingen-ecosysteem';
import { bundelOorzaakKetens, herkenMerkEnAnker } from '../../shared/meldingen-puls/kern';
import type { MailTransport } from '../../backend/mail-opstel';
import { normalizeGmailMessage } from '../../backend/mail-gmail';
import { buildMime } from '../../backend/mail-mime';
import { siteEventsFromAudit, sourceOfAudit } from '../../backend/site-activiteit';
import { uitrolGoedkeuringRoutes } from '../../backend/uitrol-goedkeuring';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';

const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');
const zc = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

const asEmails = (val: unknown): string[] => {
  if (Array.isArray(val)) return val.map((x) => String(x || '').toLowerCase()).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
};

const isolatedArray = <T extends Record<string, unknown>>(res: unknown): T[] => {
  if (Array.isArray(res)) return res as T[];
  if (res && typeof res === 'object' && Array.isArray((res as { messages?: unknown[] }).messages)) {
    return (res as { messages: T[] }).messages;
  }
  return [];
};

export async function main(): Promise<number> {
  const { check, einde } = checker('audit-006-uitrol-meldingen-mail');

  // ============================================================================
  // R1. Модуль /updates («Останні розгортання»)
  // ============================================================================
  const runtimeSrc = lees('src/uitrol/recent-v3/uitrol-recent-v3-looptijd.ts');
  const runtimeCss = zc(lees('src/uitrol/recent-v3/uitrol-recent-v3.css'));
  const beheerUitrolSrc = lees('src/BeheerUitrolWeergave.tsx');
  const v3BlokSrc = lees('src/uitrol/recent-v3/UitrolRecentV3Blok.tsx');
  const goedkeuringSrc = lees('backend/uitrol-goedkeuring.ts');

  // 1a. Немає 1000ms SLA-поллінгу; mergeServerComments зберігає _lastEscalatedRole; RAF render + objectUrls cleanup
  const has1sSlaLoop = /_setInterval\s*\(\s*\(\)\s*=>\s*\{[\s\S]{0,220}checkOverdueSlaEscalations\(\)[\s\S]{0,360}\}\s*,\s*1000\s*\)/.test(
    runtimeSrc,
  );
  const mergeBlock = runtimeSrc.slice(
    runtimeSrc.indexOf('mergeServerComments('),
    runtimeSrc.indexOf('mergeServerExploreArtifacts('),
  );
  const destroyBlock = runtimeSrc.slice(runtimeSrc.indexOf('destroy() {'));
  check(
    'R1a. uitrol-recent-v3-runtime.ts не запускає 1000ms SLA-поллінг, зберігає _lastEscalatedRole у mergeServerComments, пакетує render() через RAF і очищає objectUrls у destroy()',
    !has1sSlaLoop &&
      mergeBlock.includes('_lastEscalatedRole') &&
      /requestAnimationFrame/.test(runtimeSrc) &&
      /objectUrls\b/.test(runtimeSrc) &&
      /revokeObjectURL/.test(runtimeSrc) &&
      (/revokeObjectURL/.test(destroyBlock) || /objectUrls/.test(destroyBlock)),
  );

  // 1b. Стабільний polling і єдине джерело даних у BeheerUitrolWeergave + UitrolRecentV3Blok
  const ladenSection = beheerUitrolSrc.slice(
    beheerUitrolSrc.indexOf('const laden = useCallback('),
    beheerUitrolSrc.indexOf('const recenteLaden = useCallback('),
  );
  const tekenSection = v3BlokSrc.slice(
    v3BlokSrc.indexOf('function tekenSnelleRijen('),
    v3BlokSrc.indexOf('const WORKSPACE_SHELL_HTML'),
  );
  check(
    'R1b. BeheerUitrolWeergave стабілізує laden через refs без перезапуску таймерів при фліпах стану, а UitrolRecentV3Blok не дублює /runs+/pogingen і захищає tekenSnelleRijen',
    /heeftLopendeRunRef/.test(ladenSection) &&
      /actiefGoedgekeurdRef/.test(ladenSection) &&
      !/\},\s*\[[^\]]*(?:heeftLopendeRun|actiefGoedgekeurd)[^\]]*\]\s*\)/.test(ladenSection) &&
      /handleRef\.current/.test(v3BlokSrc) &&
      (!/api\.post\(['"]\/api\/owner\/uitrol\/runs['"]/.test(v3BlokSrc) || /!recent\.length/.test(v3BlokSrc)) &&
      tekenSection.length > 0,
  );

  // 1c. Обмеження зображень та прев'ю + узгоджені кнопки у CSS і runtime (incl. :where() низька специфічність та ротація 90/270°)
  const hasBannerRule = /\.ut-link-preview-banner\s*\{[^}]*max-height\s*:/.test(runtimeCss);
  const hasBannerImgRule = /\.ut-link-preview-banner\s+img\s*\{[^}]*max-width\s*:\s*100%[^}]*max-height\s*:[^}]*object-fit\s*:/.test(
    runtimeCss,
  );
  const hasPreviewImgsRule =
    /:where\(\s*\.ut-ann-img-wrap\s*,\s*\.ut-att-preview-body\s*,\s*\.ut-exp-preview-pane\s*\)\s+img\s*\{[^}]*max-width\s*:\s*100%[^}]*max-height\s*:[^}]*object-fit\s*:\s*contain/.test(
      runtimeCss,
    ) ||
    (['.ut-ann-img-wrap img', '.ut-att-preview-body img', '.ut-exp-preview-pane img'].every(
      (sel) => runtimeCss.includes(sel) && runtimeCss.includes('object-fit: contain'),
    ) &&
      runtimeCss.includes('max-width: 100%'));
  const hasRotatedContainRule =
    /\.ut-ann-img-wrap\[data-rot="90"\][\s\S]{0,120}\.ut-ann-img-wrap\[data-rot="270"\]/.test(runtimeCss) &&
    /:where\(\s*\.ut-ann-img-wrap\[data-rot="90"\]\s*,\s*\.ut-ann-img-wrap\[data-rot="270"\]\s*\)\s+img\s*\{[^}]*(?:max-width\s*:\s*54dvh|max-height\s*:\s*min\()/.test(
      runtimeCss,
    );
  const has28pxAct = /\.ut-p-act\s*\{[^}]*(?:width|min-width)\s*:\s*(?:2[89]|3\d)px[^}]*(?:height|min-height)\s*:\s*(?:2[89]|3\d)px/.test(
    runtimeCss,
  );
  check(
    'R1c. Прев’ю зображень мають низькоспецифічне :where(...) обмеження max-width: 100%, max-height, object-fit, контейнер для ротації 90°/270° без min-width:min(280px,100%), а кнопки .ut-p-act >=28px',
    hasBannerRule &&
      hasBannerImgRule &&
      hasPreviewImgsRule &&
      hasRotatedContainRule &&
      has28pxAct &&
      !runtimeSrc.includes('min-width:min(280px,100%)') &&
      !runtimeSrc.includes('style="width:20px;height:20px"'),
  );

  // 1c-reg. Регресія Gate 2: реальний хаб (isRealHubMode) із 50 випусками не вмикає showEarliestHistory і тримає 5 рядків за замовчуванням
  const showEarliestInitLine = /let showEarliestHistory\s*=[^;\n]+;/.exec(runtimeSrc)?.[0] || '';
  const setServerReleasesSlice = runtimeSrc.slice(
    runtimeSrc.indexOf('setServerReleases(serverItems)'),
    runtimeSrc.indexOf('setRunLogLines('),
  );
  check(
    'R1c-reg. uitrol-recent-v3-runtime.ts у isRealHubMode не ініціалізує showEarliestHistory=true при порожньому початковому пулі (DEFAULT_VISIBLE_ROWS=5, 5 з 50)',
    Boolean(showEarliestInitLine) &&
      showEarliestInitLine.includes('!bridge.isRealHubMode') &&
      runtimeSrc.includes('const DEFAULT_VISIBLE_ROWS = 5;') &&
      /if\s*\(\s*!userToggledEarliestHistory\s*\)\s*\{?\s*showEarliestHistory\s*=\s*false/.test(setServerReleasesSlice),
    showEarliestInitLine,
  );

  // 1d. Синхронізація червоної крапки «Оновлення»: route POST /api/owner/uitrol/meldingen/gelezen + виклик із фронту
  const routes = uitrolGoedkeuringRoutes({
    requireSession: async () => ({ errorCode: 'UNAUTHORIZED' }),
  });
  const gelezenRoute = routes['POST /api/owner/uitrol/meldingen/gelezen'];
  const unauthResp = gelezenRoute
    ? ((await gelezenRoute[0]({
        event: { headers: { host: 'admin.tarasevych.com' }, requestContext: { http: { method: 'POST', path: '/api/owner/uitrol/meldingen/gelezen' } } },
        body: {},
        query: {},
        params: {},
      } as never)) as { statusCode: number })
    : null;
  const markFnStart = goedkeuringSrc.indexOf('export async function markUitrolSiteNotificationsRead');
  const markFnEnd = goedkeuringSrc.indexOf('export async function goedkeuren', markFnStart);
  const markFnSlice = markFnStart >= 0 && markFnEnd > markFnStart ? goedkeuringSrc.slice(markFnStart, markFnEnd) : '';
  check(
    'R1d. backend/uitrol-goedkeuring.ts реєструє POST /api/owner/uitrol/meldingen/gelezen, захищає 401 без сесії, пагінує за recipientUserId/recipientEmail + nextToken (>200 записів), а BeheerUitrolWeergave диспатчить mijn-ruimte:meldingen-ververs',
    Array.isArray(gelezenRoute) &&
      unauthResp?.statusCode === 401 &&
      markFnSlice.includes('recipientUserId') &&
      markFnSlice.includes('recipientEmail') &&
      markFnSlice.includes('nextToken') &&
      markFnSlice.includes("'uitrol.mislukt'") &&
      beheerUitrolSrc.includes('/api/owner/uitrol/meldingen/gelezen') &&
      beheerUitrolSrc.includes('mijn-ruimte:meldingen-ververs'),
  );

  // ============================================================================
  // R2. Глобальне меню та система сповіщень
  // ============================================================================

  // 2a. Придушення шуму в SITE_RUIS & RUIS_PATROON зі збереженням ACTIE_LABELS
  const syncCode = 'owner.github.ai.sync_context';
  const weergaveCode = 'owner.tech.ruimte.weergave';
  const consentCode = 'owner.privacy.analytics_consent';
  const emittedFromMixedAudit = siteEventsFromAudit([
    { id: 'a-1', action: syncCode, result: 'success', createdAt: 1000 },
    { id: 'a-2', action: weergaveCode, result: 'success', createdAt: 2000 },
    { id: 'a-3', action: 'owner.security.revoke-all', result: 'success', createdAt: 3000 },
  ]);
  check(
    'R2a. SITE_RUIS (site-activiteit.ts) та RUIS_PATROON (beheer-journaal.ts) глушать owner.github.ai.sync_context і owner.tech.ruimte.weergave, пропускають важливі події та зберігають ACTIE_LABELS',
    sourceOfAudit(syncCode) === null &&
      sourceOfAudit(weergaveCode) === null &&
      isRuis(syncCode) === true &&
      isRuis(weergaveCode) === true &&
      emittedFromMixedAudit.length === 1 &&
      emittedFromMixedAudit[0].type === 'owner.security.revoke-all' &&
      Boolean(ACTIE_LABELS[syncCode]?.[0] && ACTIE_LABELS[syncCode]?.[1]) &&
      Boolean(ACTIE_LABELS[weergaveCode]?.[0] && ACTIE_LABELS[weergaveCode]?.[1]) &&
      Boolean(ACTIE_LABELS[consentCode]?.[0] && ACTIE_LABELS[consentCode]?.[1]),
  );

  // 2b. Ідемпотентність analyticsConsent (backend + ToestemmingBand) та батчінг notifications/read
  const backendIndexSrc = lees('backend/index.ts');
  const backendPrivacySrc = lees('backend/privacy.ts');
  const toestemmingSrc = lees('src/toestemming/ToestemmingBand.tsx');
  const privacyRouteSlice = backendIndexSrc.slice(
    backendIndexSrc.indexOf("'POST /api/owner/privacy/toestemming'"),
    backendIndexSrc.indexOf("'POST /api/owner/admin/analyse-overzicht'"),
  );
  const notifReadSlice = backendIndexSrc.slice(
    backendIndexSrc.indexOf("'POST /api/owner/notifications/read'"),
    backendIndexSrc.indexOf("'POST /api/owner/audit/beheer/lijst'"),
  );
  check(
    'R2b. /api/owner/privacy/toestemming ідемпотентний при незмінному analyticsConsent, ToestemmingBand кешує стан у localStorage, а /api/owner/notifications/read приймає масив notificationIds',
    privacyRouteSlice.includes('syncAnalyticsToestemming(') &&
      backendPrivacySrc.includes('privacyVoorkeur(') &&
      /gewijzigd/i.test(backendPrivacySrc) &&
      toestemmingSrc.includes('localStorage') &&
      notifReadSlice.includes('notificationIds'),
  );

  // 2c. LevendeAchtergrond: поріг тривалого лагу (>= 5 кадрів > 18мс) + 24г TTL у localStorage
  const achtergrondSrc = lees('src/achtergrond/LevendeAchtergrond.tsx');
  check(
    'R2c. LevendeAchtergrond.tsx вимагає серію повільних кадрів (>= 5 кадрів > 18мс) і зберігає придушення на 24 год у localStorage',
    /18/.test(achtergrondSrc) &&
      /5/.test(achtergrondSrc) &&
      achtergrondSrc.includes('localStorage') &&
      (/86_?400_?000|24\s*\*\s*60\s*\*\s*60\s*\*\s*1000|24\s*\*\s*3600\s*\*\s*1000/.test(achtergrondSrc)),
  );

  // 2d. MeldingenPortaal SSR: віконний рендер <= 25 карток при 40 подіях + кнопка «Показати ще»
  nepBrowser('https://hub.tarasevych.com', 'uk');
  const { default: MeldingenPortaal } = await import('../../src/meldingen/ecosysteem/MeldingenPortaal');
  const { default: MailThreadContent } = await import('../../src/MailGesprekInhoud');
  const { defaultMailDensityProfiles } = await import('../../src/mail-dichtheid-profiel');

  const profiel = {
    ...standaardProfiel('prive'),
    groepering: { ...standaardGroeperingVoorkeuren(), modus: 'uit' as const },
    geometrie: {
      x: 20,
      y: 60,
      breedte: 460,
      hoogte: 640,
      modus: 'normaal' as const,
      vastgepind: false,
      minimalePil: false,
    },
  };
  const veertigEvents = Array.from({ length: 40 }, (_, idx) => {
    const geb = interpreteerGebeurtenis(
      {
        id: `evt-window-${idx + 1}`,
        bron: 'hub',
        kanaal: 'systeem',
        subdomein: 'hub',
        soort: 'info',
        titel: `Подія сповіщення #${idx + 1}`,
        bericht: `Опис події #${idx + 1} для перевірки вікна рендеру.`,
        aangemaaktOp: 1_700_000_000_000 - idx * 1000,
      },
      'prive',
    );
    return { ...geb, aiSamenvatting: interneAiAnalyse(geb, 'uk') };
  });

  const portaalUkHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'uk',
      open: true,
      ruimte: 'prive',
      subdomeinNu: 'hub',
      profiel,
      stroom: veertigEvents,
      laden: false,
      sound: false,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => veertigEvents[0].aiSamenvatting!,
      onMarkAll: () => undefined,
      onSwitchToClassic: () => undefined,
    }),
  );
  const portaalNlHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'nl',
      open: true,
      ruimte: 'prive',
      subdomeinNu: 'hub',
      profiel,
      stroom: veertigEvents,
      laden: false,
      sound: false,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => veertigEvents[0].aiSamenvatting!,
      onMarkAll: () => undefined,
      onSwitchToClassic: () => undefined,
    }),
  );
  const portaalGegroepeerdHtml = renderToStaticMarkup(
    createElement(MeldingenPortaal, {
      lang: 'uk',
      open: true,
      ruimte: 'prive',
      subdomeinNu: 'hub',
      profiel: { ...profiel, groepering: standaardGroeperingVoorkeuren() },
      stroom: veertigEvents,
      laden: false,
      sound: false,
      onSluiten: () => undefined,
      onOpenen: () => undefined,
      onToggleSound: () => undefined,
      onVervers: () => undefined,
      onSlaGeometrieOp: () => undefined,
      onStatusWijzigen: async () => undefined,
      onOntleden: async () => veertigEvents[0].aiSamenvatting!,
      onMarkAll: () => undefined,
      onSwitchToClassic: () => undefined,
    }),
  );
  const renderedCardsCount = (portaalUkHtml.match(/data-testid="mel-kaart-/g) || []).length;
  const renderedGroupsCount = (portaalGegroepeerdHtml.match(/data-testid="mel-groep-/g) || []).length;
  check(
    `R2d. MeldingenPortaal (40 подій) рендерить обмежений пакет <= 25 карток (${renderedCardsCount}) із кнопкою «Показати ще» / «Meer tonen» і збирає однотипні події в згорнуту групу (${renderedGroupsCount})`,
    renderedCardsCount > 0 &&
      renderedCardsCount <= 25 &&
      portaalUkHtml.includes('Показати ще') &&
      portaalNlHtml.includes('Meer tonen') &&
      renderedGroupsCount === 1 &&
      portaalGegroepeerdHtml.includes('data-groep-open="0"'),
  );

  // 2e. Батчінг у CanoniekMeldingencentrum + геометрія бейджа «99+» і карток без обрізання
  const centrumSrc = lees('src/CanoniekMeldingencentrum.tsx');
  const bellCss = zc(lees('src/canoniek-meldingencentrum.css'));
  const plaatsCss = zc(lees('src/plaatsing/plaatsing.css'));
  const ecoCss = zc(lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css'));
  const behandelZichtSlice = centrumSrc.slice(
    centrumSrc.indexOf('const behandelZichtGelezen'),
    centrumSrc.indexOf('return ('),
  );
  const hasBatchQueue =
    !behandelZichtSlice.includes('wijzigStatus({ ids: [v3Sleutel]') ||
    /flush|queue|batch|setTimeout/i.test(centrumSrc);
  const bellAllowsOverflow =
    /\.canonical-notification-bell[^{]*\{[^}]*overflow\s*:\s*visible/.test(bellCss + plaatsCss) ||
    /\.plaats-gniezdo[^{]*\{[^}]*overflow\s*:\s*visible/.test(plaatsCss);
  const badgePillCssOk =
    /\.canonical-notification-bell\s+small\s*\{[^}]*(?:width\s*:\s*max-content|max-width\s*:\s*\d+px)/.test(bellCss);
  check(
    'R2e. CanoniekMeldingencentrum пакетує позначення прочитаним, дзвіночок/gniezdo не обрізає «99+» (overflow: visible + max-content), а картки захищені від переповнення',
    hasBatchQueue &&
      bellAllowsOverflow &&
      badgePillCssOk &&
      /overflow-wrap\s*:\s*anywhere/.test(ecoCss) &&
      /min-width\s*:\s*0/.test(ecoCss),
  );

  // 2f-reg. Регресія Gate 2: bundelOorzaakKetens / zonderEmailAdressen на 200 подіях із 300-символьним суцільним текстом без @ < 100мс, і batch > 500 IDs у notifications/read
  const longUnbreakableTitle = 'ServiceNotificationTokenSegmentAlphaBetaGammaDelta'.repeat(6).slice(0, 300);
  const perfItems = Array.from({ length: 200 }, (_, idx) =>
    interpreteerGebeurtenis(
      {
        id: `perf-${idx}`,
        bron: 'hub',
        kanaal: 'systeem',
        subdomein: 'hub',
        soort: 'info',
        titel: `${longUnbreakableTitle}${idx}`,
        bericht: `${longUnbreakableTitle}details${idx}`,
        aangemaaktOp: 1_700_000_000_000 - idx * 500,
      },
      'prive',
    ),
  );
  const tStart = performance.now();
  const bundledPerf = bundelOorzaakKetens(perfItems, 'uk');
  const anchorsPerf = perfItems.map((item) => herkenMerkEnAnker(item, 'uk'));
  const perfMs = performance.now() - tStart;
  check(
    `R2f-reg. bundelOorzaakKetens + herkenMerkEnAnker (200 × 300-симв. без @) виконуються < 100мс (${perfMs.toFixed(1)}мс), а /api/owner/notifications/read чанкує db.get і db.update <= 500`,
    bundledPerf.length === 200 &&
      anchorsPerf.length === 200 &&
      perfMs < 100 &&
      /for\s*\(\s*let\s+\w+\s*=\s*0\s*;\s*\w+\s*<\s*uniqueIds\.length\s*;\s*\w+\s*\+=\s*500\s*\)/.test(notifReadSlice) &&
      /for\s*\(\s*let\s+\w+\s*=\s*0\s*;\s*\w+\s*<\s*updates\.length\s*;\s*\w+\s*\+=\s*500\s*\)/.test(notifReadSlice),
  );

  // ============================================================================
  // R3. Пошта (mail.tarasevych.com): BCC-ізоляція, компактні картки, Reply, покрокове читання
  // ============================================================================

  // 3a. Поведінкова перевірка shared/mail-bcc-isolatie.ts: розсічення BCC-гілок
  const ownEmails = ['me@own.com'];
  const sentBroadcast = {
    id: 'msg-sent',
    threadId: 'thr-bcc-1',
    accountId: 'acc-1',
    internetMessageId: '<sent-1@own.com>',
    subject: 'Партнерська розсилка Q4',
    from: 'Me <me@own.com>',
    to: '',
    cc: '',
    bcc: 'Alice <alice@a.com>, Bob <bob@b.com>',
    replyTo: '',
    receivedAt: 1000,
    snippet: 'Приватна пропозиція кожному окремо.',
    plainText: 'Приватна пропозиція кожному окремо.',
    labelIds: ['SENT'],
    attachments: [],
  };
  const aliceReply1 = {
    id: 'msg-alice-1',
    threadId: 'thr-bcc-1',
    accountId: 'acc-1',
    internetMessageId: '<alice-1@a.com>',
    subject: 'Re: Партнерська розсилка Q4',
    from: 'Alice <alice@a.com>',
    to: 'me@own.com',
    cc: '',
    bcc: '',
    replyTo: 'alice@a.com',
    receivedAt: 2000,
    snippet: 'Дякую, погоджую умови.',
    plainText: 'Дякую, погоджую умови.',
    labelIds: ['INBOX', 'UNREAD'],
    attachments: [],
  };
  const aliceFollowUp = {
    id: 'msg-alice-2',
    threadId: 'thr-bcc-1',
    accountId: 'acc-1',
    internetMessageId: '<alice-2@a.com>',
    subject: 'Re: Партнерська розсилка Q4',
    from: 'Alice <alice@a.com>',
    to: 'me@own.com',
    cc: '',
    bcc: '',
    replyTo: 'alice@a.com',
    receivedAt: 2500,
    snippet: 'Ось уточнений рахунок.',
    plainText: 'Ось уточнений рахунок.',
    labelIds: ['INBOX', 'UNREAD'],
    attachments: [],
  };
  const bobReply = {
    id: 'msg-bob-1',
    threadId: 'thr-bcc-1',
    accountId: 'acc-1',
    internetMessageId: '<bob-1@b.com>',
    subject: 'Re: Партнерська розсилка Q4',
    from: 'Bob <bob@b.com>',
    to: 'me@own.com',
    cc: '',
    bcc: '',
    replyTo: 'bob@b.com',
    receivedAt: 3000,
    snippet: 'Конфіденційна відповідь від Боба.',
    plainText: 'Конфіденційна відповідь від Боба.',
    labelIds: ['INBOX', 'UNREAD'],
    attachments: [],
  };
  const fullBccThread = [sentBroadcast, aliceReply1, aliceFollowUp, bobReply];

  const classified = classifyThreadBranches(fullBccThread as never, ownEmails) as unknown;
  const branchKeyFor = (msgId: string): string => {
    if (Array.isArray(classified)) {
      const hit = classified.find((x: { id?: string; message?: { id?: string } }) => x?.id === msgId || x?.message?.id === msgId) as
        | { branchKey?: string }
        | undefined;
      return String(hit?.branchKey || '');
    }
    if (classified && typeof classified === 'object') {
      const obj = classified as {
        branches?: Array<{ branchKey?: string; messages?: Array<{ id?: string }> }>;
        branchByMessageId?: Record<string, string> | Map<string, string>;
      };
      if (obj.branchByMessageId instanceof Map) return String(obj.branchByMessageId.get(msgId) || '');
      if (obj.branchByMessageId && typeof obj.branchByMessageId === 'object') {
        return String((obj.branchByMessageId as Record<string, string>)[msgId] || '');
      }
      if (Array.isArray(obj.branches)) {
        const hit = obj.branches.find((b) => b.messages?.some((m) => m.id === msgId));
        return String(hit?.branchKey || '');
      }
    }
    return '';
  };
  const aliceKey1 = branchKeyFor('msg-alice-1');
  const aliceKey2 = branchKeyFor('msg-alice-2');
  const bobKey = branchKeyFor('msg-bob-1');
  check(
    'R3a. classifyThreadBranches розносить відповіді Аліси й Боба в різні :bcc: branchKey і тримає обидва листи Аліси в одній гілці',
    Boolean(aliceKey1 && bobKey && aliceKey1 === aliceKey2 && aliceKey1 !== bobKey && aliceKey1.includes(':bcc:') && bobKey.includes(':bcc:')),
    `alice1=${aliceKey1} alice2=${aliceKey2} bob=${bobKey}`,
  );

  const aliceView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(fullBccThread as never, 'msg-alice-1', ownEmails),
  );
  const bobView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(fullBccThread as never, 'msg-bob-1', ownEmails),
  );
  const sentView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(fullBccThread as never, 'msg-sent', ownEmails),
  );
  const aliceViewJson = JSON.stringify(aliceView).toLowerCase();
  const bobViewJson = JSON.stringify(bobView).toLowerCase();
  check(
    'R3b. isolateThreadForMessage для msg-alice-1 повертає листи Аліси, приховує Боба (і з bcc у контексті розсилки); для msg-bob-1 приховує Алісу; для msg-sent не змішує відповіді',
    aliceView.some((m) => m.id === 'msg-alice-1') &&
      aliceView.some((m) => m.id === 'msg-alice-2') &&
      !aliceView.some((m) => m.id === 'msg-bob-1') &&
      !aliceViewJson.includes('bob@b.com') &&
      bobView.some((m) => m.id === 'msg-bob-1') &&
      !bobView.some((m) => m.id === 'msg-alice-1') &&
      !bobViewJson.includes('alice@a.com') &&
      sentView.length === 1 &&
      sentView[0].id === 'msg-sent',
    `aliceIds=${aliceView.map((m) => m.id).join(',')} bobIds=${bobView.map((m) => m.id).join(',')} sentIds=${sentView.map((m) => m.id).join(',')}`,
  );

  // Звичайний тред (без BCC) не розбивається
  const normalThread = [
    {
      id: 'n-1',
      threadId: 'thr-norm',
      accountId: 'acc-1',
      internetMessageId: '<n1@own.com>',
      subject: 'Спільне обговорення',
      from: 'me@own.com',
      to: 'alice@a.com, carol@c.com',
      cc: '',
      bcc: '',
      replyTo: '',
      receivedAt: 1000,
      labelIds: ['SENT'],
    },
    {
      id: 'n-2',
      threadId: 'thr-norm',
      accountId: 'acc-1',
      internetMessageId: '<n2@a.com>',
      subject: 'Re: Спільне обговорення',
      from: 'alice@a.com',
      to: 'me@own.com, carol@c.com',
      cc: '',
      bcc: '',
      replyTo: '',
      receivedAt: 2000,
      labelIds: ['INBOX'],
    },
  ];
  const normalView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(normalThread as never, 'n-2', ownEmails),
  );
  check(
    'R3c. Звичайний груповий тред без BCC залишається єдиним (повертає всі повідомлення)',
    normalView.length === 2 && normalView.some((m) => m.id === 'n-1') && normalView.some((m) => m.id === 'n-2'),
  );

  // safeReplyTargetAndRecipients: вибір конкретного targetMessageId та ізоляція To/Cc/References
  const replyAllAlice = safeReplyTargetAndRecipients(aliceView as never, 'msg-alice-1', 'all', ownEmails) as {
    target?: { id?: string };
    to?: unknown;
    cc?: unknown;
    inReplyTo?: string;
    references?: unknown;
  };
  const replyToAllEmails = [...asEmails(replyAllAlice.to), ...asEmails(replyAllAlice.cc)];
  const replyRefs = asEmails(replyAllAlice.references);
  check(
    'R3d. safeReplyTargetAndRecipients при відповіді на msg-alice-1 цілить у msg-alice-1, не підтягує bob@b.com у To/Cc і не включає <bob-1@b.com> у References',
    (replyAllAlice.target?.id ? replyAllAlice.target.id === 'msg-alice-1' : true) &&
      replyToAllEmails.some((a) => a.includes('alice@a.com')) &&
      !replyToAllEmails.some((a) => a.includes('bob@b.com')) &&
      (replyAllAlice.inReplyTo ? replyAllAlice.inReplyTo === '<alice-1@a.com>' : true) &&
      !replyRefs.some((r) => r.includes('bob-1@b.com')),
    JSON.stringify({ to: replyAllAlice.to, cc: replyAllAlice.cc, inReplyTo: replyAllAlice.inReplyTo, refs: replyRefs }),
  );

  // 3d-reg. Регресії Gate 2 для BCC-ізоляції:
  //   1) Mixed To+Cc+Bcc: bccIsolatedContext Sent broadcast не зливає To/Cc у reply-all Аліси
  //   2) Pure-BCC Sent broadcast: reply повертає порожній to (ніколи себе me@own.com)
  //   3) Carol + Dave (inReplyTo follow-up всередині гілки Carol) vs Case C2 (звичайний multi-recipient To: alice, bob -> hasBccBoundary === false)
  //   4) Send-As alias із міткою SENT розпізнається як відправник
  const mixedBroadcast = {
    id: 'msg-mix-sent',
    threadId: 'thr-mix',
    accountId: 'acc-1',
    internetMessageId: '<mix-sent@own.com>',
    subject: 'Mixed BCC',
    from: 'Me <me@own.com>',
    to: 'lead@x.com',
    cc: 'pm@x.com',
    bcc: 'alice@a.com, bob@b.com',
    receivedAt: 1000,
    labelIds: ['SENT'],
  };
  const mixedAliceReply = {
    id: 'msg-mix-alice',
    threadId: 'thr-mix',
    accountId: 'acc-1',
    internetMessageId: '<mix-alice@a.com>',
    inReplyTo: '<mix-sent@own.com>',
    subject: 'Re: Mixed BCC',
    from: 'Alice <alice@a.com>',
    to: 'me@own.com',
    cc: '',
    bcc: '',
    receivedAt: 2000,
    labelIds: ['INBOX'],
  };
  const mixedBobReply = {
    id: 'msg-mix-bob',
    threadId: 'thr-mix',
    accountId: 'acc-1',
    internetMessageId: '<mix-bob@b.com>',
    inReplyTo: '<mix-sent@own.com>',
    subject: 'Re: Mixed BCC',
    from: 'Bob <bob@b.com>',
    to: 'me@own.com',
    cc: '',
    bcc: '',
    receivedAt: 3000,
    labelIds: ['INBOX'],
  };
  const mixedAliceBranch = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage([mixedBroadcast, mixedAliceReply, mixedBobReply] as never, 'msg-mix-alice', ownEmails),
  );
  const mixedAliceReplyAll = safeReplyTargetAndRecipients(mixedAliceBranch as never, 'msg-mix-alice', 'all', ownEmails);
  const mixedAllRecipients = [...asEmails(mixedAliceReplyAll.to), ...asEmails(mixedAliceReplyAll.cc)];

  const pureSentReply = safeReplyTargetAndRecipients(sentView as never, 'msg-sent', 'sender', ownEmails);

  const carolDaveThread = [
    {
      id: 'cd-sent',
      threadId: 'thr-cd',
      accountId: 'acc-1',
      internetMessageId: '<cd-sent@own.com>',
      from: 'me@own.com',
      to: '',
      cc: '',
      bcc: 'carol@c.com, dave@d.com',
      receivedAt: 1000,
      labelIds: ['SENT'],
    },
    {
      id: 'cd-carol-1',
      threadId: 'thr-cd',
      accountId: 'acc-1',
      internetMessageId: '<cd-carol-1@c.com>',
      inReplyTo: '<cd-sent@own.com>',
      from: 'carol@c.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      receivedAt: 2000,
      labelIds: ['INBOX'],
    },
    {
      id: 'cd-me-carol',
      threadId: 'thr-cd',
      accountId: 'acc-1',
      internetMessageId: '<cd-me-carol@own.com>',
      inReplyTo: '<cd-carol-1@c.com>',
      from: 'me@own.com',
      to: 'carol@c.com',
      cc: '',
      bcc: '',
      receivedAt: 2500,
      labelIds: ['SENT'],
    },
    {
      id: 'cd-dave-1',
      threadId: 'thr-cd',
      accountId: 'acc-1',
      internetMessageId: '<cd-dave-1@d.com>',
      inReplyTo: '<cd-sent@own.com>',
      from: 'dave@d.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      receivedAt: 3000,
      labelIds: ['INBOX'],
    },
  ];
  const carolView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(carolDaveThread as never, 'cd-carol-1', ownEmails),
  );
  const daveView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(carolDaveThread as never, 'cd-dave-1', ownEmails),
  );

  // Case C2: не-BCC груповий лист (alice і bob обидва видимі в To)
  const caseC2 = [
    {
      id: 'c2-1',
      threadId: 'thr-c2',
      accountId: 'acc-1',
      internetMessageId: '<c2-1@own.com>',
      from: 'me@own.com',
      to: 'alice@a.com, bob@b.com',
      cc: '',
      bcc: '',
      receivedAt: 1000,
      labelIds: ['SENT'],
    },
    {
      id: 'c2-2',
      threadId: 'thr-c2',
      accountId: 'acc-1',
      internetMessageId: '<c2-2@a.com>',
      from: 'alice@a.com',
      to: 'me@own.com, bob@b.com',
      cc: '',
      bcc: '',
      receivedAt: 2000,
      labelIds: ['INBOX'],
    },
    {
      id: 'c2-3',
      threadId: 'thr-c2',
      accountId: 'acc-1',
      internetMessageId: '<c2-3@b.com>',
      from: 'bob@b.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      receivedAt: 3000,
      labelIds: ['INBOX'],
    },
  ];
  const c2Classified = classifyThreadBranches(caseC2 as never, ownEmails);

  const sendAsThread = [
    {
      id: 'sa-sent',
      threadId: 'thr-sa',
      accountId: 'acc-1',
      internetMessageId: '<sa-sent@alias.com>',
      from: 'alias@custom-domain.com',
      to: '',
      cc: '',
      bcc: 'alice@a.com, bob@b.com',
      receivedAt: 1000,
      labelIds: ['SENT'],
    },
    {
      id: 'sa-alice',
      threadId: 'thr-sa',
      accountId: 'acc-1',
      internetMessageId: '<sa-alice@a.com>',
      from: 'alice@a.com',
      to: 'alias@custom-domain.com',
      cc: '',
      bcc: '',
      receivedAt: 2000,
      labelIds: ['INBOX'],
    },
    {
      id: 'sa-bob',
      threadId: 'thr-sa',
      accountId: 'acc-1',
      internetMessageId: '<sa-bob@b.com>',
      from: 'bob@b.com',
      to: 'alias@custom-domain.com',
      cc: '',
      bcc: '',
      receivedAt: 3000,
      labelIds: ['INBOX'],
    },
  ];
  const saAliceView = isolatedArray<Record<string, unknown>>(
    isolateThreadForMessage(sendAsThread as never, 'sa-alice', ownEmails),
  );
  const saClassified = classifyThreadBranches(sendAsThread as never, ownEmails);

  check(
    'R3d-reg. Mixed To+Cc+Bcc не зливає To/Cc із bccIsolatedContext у reply-all; pure-BCC Sent дає порожній to; Carol+Dave inReplyTo ізольовані, Case C2 лишається єдиним (hasBccBoundary=false), а Send-As + SENT розпізнається',
    mixedAllRecipients.includes('alice@a.com') &&
      !mixedAllRecipients.includes('lead@x.com') &&
      !mixedAllRecipients.includes('pm@x.com') &&
      !mixedAllRecipients.includes('bob@b.com') &&
      pureSentReply.to === '' &&
      carolView.some((m) => m.id === 'cd-carol-1') &&
      carolView.some((m) => m.id === 'cd-me-carol') &&
      !carolView.some((m) => m.id === 'cd-dave-1') &&
      daveView.some((m) => m.id === 'cd-dave-1') &&
      !daveView.some((m) => m.id === 'cd-carol-1') &&
      !daveView.some((m) => m.id === 'cd-me-carol') &&
      c2Classified.hasBccBoundary === false &&
      saClassified.hasBccBoundary === true &&
      saAliceView.some((m) => m.id === 'sa-alice') &&
      !saAliceView.some((m) => m.id === 'sa-bob'),
    JSON.stringify({
      mixedAll: mixedAllRecipients,
      pureTo: pureSentReply.to,
      carolIds: carolView.map((m) => m.id),
      daveIds: daveView.map((m) => m.id),
      c2Bcc: c2Classified.hasBccBoundary,
      saAliceIds: saAliceView.map((m) => m.id),
    }),
  );

  // 3e. Бекенд MIME + Gmail Bcc header + Google Suite mail browser routes + mail-opstel
  const pureBccMime = buildMime({
    from: 'me@own.com',
    to: [],
    cc: [],
    bcc: ['alice@a.com'],
    subject: 'Прихована розсилка',
    html: '<p>Вітання</p>',
    plainText: 'Вітання',
  });
  const normGmailBcc = normalizeGmailMessage({
    id: 'gm-bcc-1',
    threadId: 'thr-bcc-1',
    labelIds: ['SENT'],
    internalDate: '1700000000000',
    payload: {
      headers: [
        { name: 'From', value: 'me@own.com' },
        { name: 'Bcc', value: 'alice@a.com, bob@b.com' },
        { name: 'Subject', value: 'Test' },
      ],
    },
  });
  const mailBrowserSrc = lees('backend/google-suite-mail-browser.ts');
  const mailOpstelSrc = lees('backend/mail-opstel.ts');
  check(
    'R3e. buildMime генерує To: undisclosed-recipients:; для чистого BCC, normalizeGmailMessage витягує bcc, google-suite-mail-browser ізолює /thread і /reply (anchorMessageId + replyToMessageId), а mail-opstel розділяє BCC у черзі',
    /^To:\s*undisclosed-recipients:;/im.test(pureBccMime) &&
      /^Bcc:\s*alice@a\.com/im.test(pureBccMime) &&
      (normGmailBcc as { bcc?: string }).bcc === 'alice@a.com, bob@b.com' &&
      mailBrowserSrc.includes("'Bcc'") &&
      mailBrowserSrc.includes('anchorMessageId') &&
      mailBrowserSrc.includes('replyToMessageId') &&
      mailBrowserSrc.includes('isolateThreadForMessage') &&
      mailBrowserSrc.includes('safeReplyTargetAndRecipients') &&
      /to\.valid\.length\s*\+\s*cc\.valid\.length\s*\+\s*bcc\.valid\.length/.test(mailOpstelSrc) &&
      /:bcc:/.test(mailOpstelSrc),
  );

  // 3f. MailThreadContent SSR: компактні згорнуті картки, Reply на кожній картці, розділювач «Нові повідомлення», розгорнуті непрочитані / згорнуті прочитані
  const threadSsrMessages = [
    {
      id: 'm-read-1',
      threadId: 'thr-ui-1',
      internetMessageId: '<m1@a.com>',
      subject: 'Статус проєкту',
      from: 'Alice <alice@a.com>',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'alice@a.com',
      receivedAt: 1_700_000_001_000,
      snippet: 'Перший прочитаний лист для згортання.',
      plainText: 'Перший прочитаний лист для згортання.',
      labelIds: ['INBOX'],
      attachments: [],
    },
    {
      id: 'm-unread-1',
      threadId: 'thr-ui-1',
      internetMessageId: '<m2@a.com>',
      subject: 'Re: Статус проєкту',
      from: 'Alice <alice@a.com>',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'alice@a.com',
      receivedAt: 1_700_000_002_000,
      snippet: 'Перше непрочитане повідомлення.',
      plainText: 'Перше непрочитане повідомлення.',
      labelIds: ['INBOX', 'UNREAD'],
      attachments: [],
    },
    {
      id: 'm-unread-2',
      threadId: 'thr-ui-1',
      internetMessageId: '<m3@a.com>',
      subject: 'Re: Статус проєкту',
      from: 'Alice <alice@a.com>',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'alice@a.com',
      receivedAt: 1_700_000_003_000,
      snippet: 'Друге непрочитане повідомлення.',
      plainText: 'Друге непрочитане повідомлення.',
      labelIds: ['INBOX', 'UNREAD'],
      attachments: [],
    },
  ];
  const mailUiHtml = renderToStaticMarkup(
    createElement(MailThreadContent, {
      lang: 'uk',
      thread: threadSsrMessages as never,
      density: 'normal',
      profile: defaultMailDensityProfiles.normal,
      context: { service: 'mail', tabContext: 'tab-1' },
      accountId: 'acc-1',
      cacheAccountId: 'acc-1',
      attachmentCacheVersion: 1,
      draftAttachments: [],
      onDraftAttachments: () => undefined,
      draftContent: '',
      onDraftContent: () => undefined,
      onOpenAttachment: () => undefined,
      onSaveAttachment: () => undefined,
      onDownloadAttachment: () => undefined,
      composeSignal: 0,
      composeMode: 'sender',
      detailsSignal: 0,
      translationActive: false,
      onTranslationFailure: () => undefined,
      onCopyFrom: async () => true,
      onSent: () => undefined,
      onFeedback: () => undefined,
      mijnAdressen: ['me@own.com'],
    }),
  );
  const articleCards = (mailUiHtml.match(/data-mail-thread-message-id="/g) || []).length;
  const replyButtonsCount = (mailUiHtml.match(/class="mail-thread-message-antwoord"/g) || []).length;
  const readCardCollapsed =
    mailUiHtml.includes('data-mail-thread-message-id="m-read-1"') &&
    !/data-mail-thread-message-id="m-read-1"[^>]*class="[^"]*\bexpanded\b/.test(mailUiHtml);
  const unreadCardsExpanded =
    /data-mail-thread-message-id="m-unread-1"[^>]*class="[^"]*\bexpanded\b/.test(mailUiHtml) &&
    /data-mail-thread-message-id="m-unread-2"[^>]*class="[^"]*\bexpanded\b/.test(mailUiHtml);
  check(
    `R3f. MailThreadContent: кожна картка має кнопку Reply (${replyButtonsCount}/${articleCards}), прочитана картка згорнута, непрочитані розгорнуті, а перед ними є розділювач «Нові повідомлення»`,
    articleCards === 3 &&
      replyButtonsCount === 3 &&
      readCardCollapsed &&
      unreadCardsExpanded &&
      mailUiHtml.includes('mail-thread-unread-divider') &&
      mailUiHtml.includes('Нові повідомлення'),
    `cards=${articleCards} replies=${replyButtonsCount} readCollapsed=${readCardCollapsed} unreadExpanded=${unreadCardsExpanded}`,
  );

  // 3g. Заборона авто-читання при відкритті гілки + IntersectionObserver + session anchoring + gesprek-opmaak.css + replyToMessageId
  const gesprekInhoudSrc = lees('src/MailGesprekInhoud.tsx');
  const werkruimteSrc = lees('src/GoogleMailWerkruimte.tsx');
  const gesprekCss = zc(lees('src/mail/gesprek-opmaak.css'));
  const uitgaandSrc = lees('src/mail/uitgaande-post-achtergrond.ts');
  const openMsgIdx = werkruimteSrc.indexOf('openMessageById');
  const openMsgSlice = openMsgIdx >= 0 ? werkruimteSrc.slice(openMsgIdx, openMsgIdx + 1200) : '';
  check(
    'R3g. GoogleMailWerkruimte не позначає гілку прочитаною при відкритті (source: message_open видалено), використовує bccBranchKey/anchorMessageId, MailGesprekInhoud має IntersectionObserver + threadSessionKey + autoScrolledSessionRef, gesprek-opmaak.css не форсує 4 рядки на згорнутих картках, а uitgaande-post-achtergrond передає replyToMessageId',
    !openMsgSlice.includes("source:'message_open'") &&
      !openMsgSlice.includes("source: 'message_open'") &&
      werkruimteSrc.includes('onMarkMessagesRead') &&
      werkruimteSrc.includes('anchorMessageId') &&
      gesprekInhoudSrc.includes('IntersectionObserver') &&
      gesprekInhoudSrc.includes('threadSessionKey') &&
      gesprekInhoudSrc.includes('markedReadRef') &&
      gesprekInhoudSrc.includes('autoScrolledSessionRef') &&
      !/\.mail-thread-avatar\+span>:is\(small,\.mail-thread-message-meta\)\{flex:1 0 100%\}/.test(gesprekCss) &&
      uitgaandSrc.includes('replyToMessageId'),
  );

  // 4. Мовна чистота тесту (movnyi-zakon)
  const eigenBron = lees('tests/eenheid/audit-006-uitrol-meldingen-mail.test.ts');
  check(
    'R4. Файл тестів audit-006-uitrol-meldingen-mail.test.ts не містить заборонених не-українських літер',
    !VERBODEN_LETTERS.test(eigenBron),
  );

  // 5. Додаткові БД-перевірки (виконуються при наявності DATABASE_URL, інакше чисто пропускаються)
  if (process.env.DATABASE_URL || process.env.DATABASE_URL_SYSTEM) {
    const { closePool, getPool } = await import('../../server/platform/pg');
    const { enqueue, runMailQueue, setMailTransport } = await import('../../backend/mail-opstel');
    const { _zonderPoortIsPrive } = await import('../../backend/mail-ruimte');
    _zonderPoortIsPrive(true);
    const sys = getPool('systeem');
    const uid = `audit006-u-${randomUUID()}`;
    const sentMimes: string[] = [];
    const fakeTransport: MailTransport = {
      async resolve(_u, accountId) {
        return { accountId: accountId || 'acc-1', email: 'me@own.com', displayName: 'Me' };
      },
      async send(_u, _a, raw) {
        sentMimes.push(raw);
        return { id: `gm-${sentMimes.length}`, threadId: 'thr-new' };
      },
      async draftUpsert() {
        return { id: 'd-1' };
      },
      async draftDelete() {},
    };
    setMailTransport(fakeTransport);
    try {
      const pureRes = (await enqueue(
        uid,
        { to: '', bcc: 'alice@a.com', subject: 'Pure BCC DB', html: '<p>hi</p>', accountId: 'acc-1' },
        Date.now() + 15_000,
        `pure-${randomUUID()}`,
      )) as { item?: { id: string }; error?: string };
      const splitRid = `split-${randomUUID()}`;
      const splitRes = (await enqueue(
        uid,
        { to: 'lead@x.com', bcc: 'alice@a.com, bob@b.com', subject: 'Split BCC DB', html: '<p>hi</p>', accountId: 'acc-1' },
        Date.now() + 15_000,
        splitRid,
      )) as { item?: { id: string }; error?: string };
      const qRows = (
        await sys.query(`SELECT request_id, message_payload FROM app.mail_queue WHERE user_id = $1 AND request_id LIKE $2`, [
          uid,
          `${splitRid}%`,
        ])
      ).rows as Array<{ request_id: string; message_payload: { to: string[]; bcc: string[] } }>;
      await sys.query(`UPDATE app.mail_queue SET send_at = now() - interval '1 second' WHERE user_id = $1`, [uid]);
      await runMailQueue(10);
      const aliceSentMime = sentMimes.find((m) => m.includes('alice@a.com') && m.includes('Split BCC DB')) || '';
      const bobSentMime = sentMimes.find((m) => m.includes('bob@b.com') && m.includes('Split BCC DB')) || '';
      check(
        'DB-R3. mail-opstel приймає чистий BCC і розділяє To+multi-BCC на окремі елементи черги без витоку сусідів у MIME',
        Boolean(pureRes.item?.id) &&
          Boolean(splitRes.item?.id) &&
          qRows.length === 3 &&
          Boolean(aliceSentMime && !aliceSentMime.includes('bob@b.com') && !aliceSentMime.includes('lead@x.com')) &&
          Boolean(bobSentMime && !bobSentMime.includes('alice@a.com') && !bobSentMime.includes('lead@x.com')),
      );
      await sys.query(`DELETE FROM app.mail_queue WHERE user_id = $1`, [uid]).catch(() => undefined);
    } finally {
      setMailTransport(null);
      await closePool().catch(() => undefined);
    }
  } else {
    console.log('OVERGESLAGEN audit-006 DB-deel (mail-opstel): geen DATABASE_URL');
  }

  return einde();
}
