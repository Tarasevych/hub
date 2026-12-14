// AUDIT-007 — регресійні та модульні випробування виправлень поверх AUDIT-006 (20261214-135004):
//   1. R1 («5 з 50» на /updates, виправлення TS2454 та TS2353, перехоплення ранніх кліків opSnelleKlik -> triggerControl)
//   2. R2-anon (ізоляція 'anon:technisch' без неавтентифікованих запитів + нормалізація LF для ecosysteem-opslag)
//   3. R2-privacy (уніфікація /api/owner/privacy/toestemming -> syncAnalyticsToestemming)
//   4. R3-mail (pure-BCC Reply у MailGesprekInhoud, TS2739 MailAttachmentStrip, BCC-ізоляція /reply/reaction)
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isolateThreadForMessage, resolveIsolatedReplyContext, safeReplyTargetAndRecipients } from '../../shared/mail-bcc-isolatie';
import { isAnonMeldingScope, meldingScope } from '../../shared/meldingen-ruimte';
import { standaardProfiel } from '../../shared/meldingen-ecosysteem';
import { nepBrowser } from './hulp/nep-browser';
import { checker } from './hulp/nep-google';

const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');
const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

type FakeEl = {
  id: string;
  textContent: string;
  innerHTML: string;
  disabled: boolean;
  style: Record<string, string>;
  classes: Set<string>;
  classList: {
    toggle: (cls: string, force?: boolean) => boolean;
    add: (cls: string) => void;
    remove: (cls: string) => void;
    contains: (cls: string) => boolean;
  };
};

function maakFakeHost() {
  const byId = new Map<string, FakeEl>();
  const ensure = (sel: string): FakeEl => {
    const id = sel.startsWith('#') ? sel.slice(1).split(/\s+/)[0] : sel;
    let el = byId.get(id);
    if (!el) {
      const classes = new Set<string>(
        id === 'btn-rows-more' || id === 'btn-rows-all' || id === 'btn-rows-collapse' ? ['hidden'] : [],
      );
      el = {
        id,
        textContent: '',
        innerHTML: '',
        disabled: false,
        style: {},
        classes,
        classList: {
          toggle(cls: string, force?: boolean) {
            const aan = force === undefined ? !classes.has(cls) : Boolean(force);
            if (aan) classes.add(cls);
            else classes.delete(cls);
            return aan;
          },
          add(cls: string) {
            classes.add(cls);
          },
          remove(cls: string) {
            classes.delete(cls);
          },
          contains(cls: string) {
            return classes.has(cls);
          },
        },
      };
      byId.set(id, el);
    }
    return el;
  };
  const host = {
    dataset: {} as Record<string, string>,
    attributes: new Map<string, string>(),
    classes: new Set<string>(),
    classList: {
      toggle(cls: string, force?: boolean) {
        const aan = force === undefined ? !host.classes.has(cls) : Boolean(force);
        if (aan) host.classes.add(cls);
        else host.classes.delete(cls);
        return aan;
      },
    },
    setAttribute(k: string, v: string) {
      host.attributes.set(k, v);
    },
    querySelector(sel: string) {
      return ensure(sel);
    },
    byId,
  };
  return host;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('audit-007-herstel');

  nepBrowser('https://admin.tarasevych.com', 'uk');

  // ------------------------------------------------------------------ 1. R1: «5 з 50» + voorlaad + TS2454 + TS2353 + ранні кліки
  const beheerSrc = lees('src/BeheerUitrolWeergave.tsx');
  const adapterSrc = lees('src/uitrol/recent-v3/uitrol-recent-v3-adapter.ts');
  const v3BlokSrc = lees('src/uitrol/recent-v3/UitrolRecentV3Blok.tsx');
  const runtimeSrc = lees('src/uitrol/recent-v3/uitrol-recent-v3-runtime.ts');

  const ladenSlice = beheerSrc.slice(
    beheerSrc.indexOf('const laden = useCallback'),
    beheerSrc.indexOf('const recenteLaden = useCallback'),
  );
  check(
    'R1-TS2454. BeheerUitrolWeergave.laden очищає ladenInFlightRef через .finally() поза IIFE (без TS2454)',
    ladenSlice.includes('})().finally(() => {') &&
      !ladenSlice.includes('} finally {\n        if (ladenInFlightRef.current === p)'),
  );

  check(
    'R1-TS2353. uitrol-recent-v3-adapter.ts verkennenOpslaan приймає необов’язкове поле doelVersie',
    /verkennenOpslaan\([^]*?doelVersie\?:\s*string;/.test(adapterSrc),
  );

  check(
    'R1-pool. BeheerUitrolWeergave запитує 50 елементів при recentV3Aan || tab === "log" (зокрема в useEffect, vernieuw та onChanged)',
    beheerSrc.includes("const recentAantal = (recentV3Aan || tab === 'log') ? 50 : 5;") &&
      beheerSrc.includes('const aantal = recentAantal;') &&
      beheerSrc.includes('[recenteLaden, recentAantal]') &&
      beheerSrc.includes('recentAantalRef.current') &&
      beheerSrc.includes('void recenteLaden(recentAantal)') &&
      beheerSrc.includes('void recenteLaden(50);'),
  );

  // Тест префетчу 5 vs 50 без дублювання мережевих запитів
  const g = globalThis as Record<string, unknown>;
  const vorigeFetch = Object.getOwnPropertyDescriptor(g, 'fetch');
  const aangevraagdeLimieten: Array<{ url: string; body: Record<string, unknown> }> = [];
  Object.defineProperty(g, 'fetch', {
    configurable: true,
    writable: true,
    value: async (input: unknown, init?: { body?: string }) => {
      const url = typeof input === 'string' ? input : String((input as { url?: string })?.url || '');
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
      aangevraagdeLimieten.push({ url, body: parsed });
      return new Response(JSON.stringify({ ok: true, runs: [], pogingen: [], voorstellen: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  try {
    const uitrolVlag = await import('../../src/uitrol/uitrol-vlag');
    const voorlaad = await import('../../src/uitrol/voorlaad');
    const ctx = { service: 'admin', tabContext: 'tab-audit-007', sourceOrigin: 'https://admin.tarasevych.com' };

    // 1а: без прапорця v3 прелоадить по 5
    (g.sessionStorage as Storage).removeItem(`mr-vlag:${uitrolVlag.UITROL_RECENT_V3_VLAG}`);
    (g.sessionStorage as Storage).removeItem(`mr-vlag:${uitrolVlag.UITROL_OPMERKINGEN_VLAG}`);
    voorlaad.wisUitrolVoorlaad();
    aangevraagdeLimieten.length = 0;
    voorlaad.voorlaadUitrolGegevens(ctx);
    await Promise.all([voorlaad.neemVoorgeladenRuns(ctx, 5), voorlaad.neemVoorgeladenPogingen(ctx, 5)]);
    const runs5 = aangevraagdeLimieten.filter((x) => x.url.includes('/api/owner/uitrol/runs'));
    const pog5 = aangevraagdeLimieten.filter((x) => x.url.includes('/api/owner/uitrol/pogingen'));

    // 1б: із прапорцем v3 у sessionStorage прелоадить одразу по 50 і віддає без повторного запиту
    (g.sessionStorage as Storage).setItem(`mr-vlag:${uitrolVlag.UITROL_RECENT_V3_VLAG}`, '1');
    voorlaad.wisUitrolVoorlaad();
    aangevraagdeLimieten.length = 0;
    voorlaad.voorlaadUitrolGegevens(ctx);
    await Promise.all([voorlaad.neemVoorgeladenRuns(ctx, 50), voorlaad.neemVoorgeladenPogingen(ctx, 50)]);
    const runs50 = aangevraagdeLimieten.filter((x) => x.url.includes('/api/owner/uitrol/runs'));
    const pog50 = aangevraagdeLimieten.filter((x) => x.url.includes('/api/owner/uitrol/pogingen'));

    check(
      'R1-voorlaad. voorlaadUitrolGegevens при v3-прапорці одразу запитує 50 і не робить повторних мережевих запитів при neemVoorgeladen*(50)',
      uitrolVlag.gebruiktRecentV3Pool() === true &&
        runs5.length === 1 &&
        runs5[0].body.perPagina === 5 &&
        pog5.length === 1 &&
        pog5[0].body.limiet === 5 &&
        runs50.length === 1 &&
        runs50[0].body.perPagina === 50 &&
        pog50.length === 1 &&
        pog50[0].body.limiet === 50,
      JSON.stringify({ runs5, runs50, pog50 }),
    );
  } finally {
    if (vorigeFetch) Object.defineProperty(g, 'fetch', vorigeFetch);
    else delete g.fetch;
  }

  // 1в: tekenSnelleRijen на 50 елементах показує «5 з 50», пагінацію, +5 на ст. та Усі 50; 3 елементи ховають панель
  const { tekenSnelleRijen } = await import('../../src/uitrol/recent-v3/UitrolRecentV3Blok');
  const nepItems = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `r-${i + 1}`,
      uitrolSleutel: `u-${i + 1}`,
      isRealServerItem: true,
      seq: n - i,
      version: `20261214-0000${String(i).padStart(2, '0')}`,
      kind: 'klaar' as const,
      statusLabel: 'Успішно',
      stageIndex: 7,
      stageSub: 'Активний',
      pct: 100,
      source: 'github',
      sourceBrand: 'github',
      method: 'web',
      preparer: 'owner',
      author: 'owner',
      agent: 'antigravity',
      agentLabel: 'Antigravity',
      approver: 'owner',
      when: '14.12',
      duration: '1м',
      size: '10 MB',
      commit: 'abc',
      commitRemote: true,
      gitBranch: 'fix/x',
      sha256: 'deadbeef',
      tests: 'ok',
      risk: 'low',
      summary: 'Test',
      stepTimes: [],
      stepDurs: [],
      failedAt: -1,
      abortedAt: -1,
      selectedStage: 7,
      note: '',
      logLines: [],
      resumable: false,
    }));

  const host50 = maakFakeHost();
  tekenSnelleRijen(host50 as unknown as HTMLElement, nepItems(50) as never, 'uk', false);
  const host3 = maakFakeHost();
  tekenSnelleRijen(host3 as unknown as HTMLElement, nepItems(3) as never, 'uk', false);
  check(
    'R1-quick-pagination. tekenSnelleRijen із 50 елементів показує «5 з 50», +5 на ст. та Усі 50, а з 3 елементів ховає #rows-pagination-bar',
    host50.byId.get('visible-summary')?.textContent === '5 з 50' &&
      host50.byId.get('rows-pagination-info')?.textContent === 'Показано 1–5 з 50' &&
      host50.byId.get('page-total-label')?.textContent === '/ 10' &&
      !host50.byId.get('rows-pagination-bar')?.classList.contains('hidden') &&
      !host50.byId.get('btn-rows-more')?.classList.contains('hidden') &&
      host50.byId.get('btn-rows-more')?.textContent === '+5 на ст.' &&
      !host50.byId.get('btn-rows-all')?.classList.contains('hidden') &&
      host50.byId.get('btn-rows-all')?.textContent === 'Усі 50' &&
      host50.byId.get('btn-page-next')?.disabled === false &&
      host3.byId.get('rows-pagination-bar')?.classList.contains('hidden') === true,
  );

  check(
    'R1-early-click. opSnelleKlik передає id і data-queue-mode у handle.triggerControl, а runtime виконує синхронний render() перед відтворенням кліку',
    v3BlokSrc.includes("const queueModeAttr = doel.getAttribute('data-queue-mode') || '';") &&
      v3BlokSrc.includes("const controlId = doel.id || '';") &&
      v3BlokSrc.includes('h.triggerControl?.({') &&
      runtimeSrc.includes('triggerControl(target)') &&
      /triggerControl\(target\)\s*\{[^]*?render\(\);/.test(runtimeSrc),
  );

  // ------------------------------------------------------------------ 2. R2-anon + LF
  check(
    "R2-anon-helper. isAnonMeldingScope розпізнає '', 'anon', 'anon:technisch' як неавтентифіковані і пропускає акаунти",
    isAnonMeldingScope('') === true &&
      isAnonMeldingScope(null) === true &&
      isAnonMeldingScope('anon') === true &&
      isAnonMeldingScope(meldingScope('anon', 'technisch')) === true &&
      isAnonMeldingScope('u-12345678') === false &&
      isAnonMeldingScope(meldingScope('u-12345678', 'technisch')) === false,
  );

  const fetchSpy = Object.getOwnPropertyDescriptor(g, 'fetch');
  let anonFetchCalls = 0;
  Object.defineProperty(g, 'fetch', {
    configurable: true,
    writable: true,
    value: async () => {
      anonFetchCalls += 1;
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  try {
    const eco = await import('../../src/meldingen/ecosysteem/ecosysteem-opslag');
    const vbw = await import('../../src/platform/verbinding-bewijs-opslag');
    let postCalls = 0;
    await eco.haalProfielVanServer('anon:technisch', 'technisch', true);
    await eco.bewaarProfielOpServer('anon:technisch', 'technisch', standaardProfiel('technisch'));
    await eco.publiceerGebeurtenisNaarServer('anon:technisch', 'technisch', { titel: 'Тест' });
    await eco.voerEcosysteemActieUit({ scope: 'anon:technisch', ruimte: 'technisch', id: 'm1', actie: 'allesGelezen' });
    await vbw.synchroniseerVerbindingBewijzenNaarServer('anon:technisch', async () => {
      postCalls += 1;
    });
    check(
      "R2-anon-isolation. Виклики ecosysteem-opslag і verbinding-bewijs-opslag із scope='anon:technisch' не роблять жодного мережевого запиту",
      anonFetchCalls === 0 && postCalls === 0,
      `anonFetchCalls=${anonFetchCalls}, postCalls=${postCalls}`,
    );
  } finally {
    if (fetchSpy) Object.defineProperty(g, 'fetch', fetchSpy);
    else delete g.fetch;
  }

  const centrumSrc = lees('src/CanoniekMeldingencentrum.tsx');
  const activiteitSrc = lees('src/connector-activiteit.ts');
  const ecoSrc = lees('src/meldingen/ecosysteem/ecosysteem-opslag.ts');
  const vbwSrc = lees('src/platform/verbinding-bewijs-opslag.ts');
  check(
    "R2-anon-guards. Усі модулі сповіщень використовують isAnonMeldingScope замість сирого === 'anon', а ecosysteem-opslag збережено у LF",
    centrumSrc.includes('const aangemeld = !isAnonMeldingScope(p.scope);') &&
      centrumSrc.includes('const v3Status = useStatusStand(!isAnonMeldingScope(p.scope));') &&
      !activiteitSrc.includes("=== 'anon'") &&
      !activiteitSrc.includes("!== 'anon'") &&
      !ecoSrc.includes("scope === 'anon'") &&
      !ecoSrc.includes('\r\n') &&
      !vbwSrc.includes("scope === 'anon'"),
  );

  // ------------------------------------------------------------------ 3. R2-privacy (syncAnalyticsToestemming)
  const indexSrc = lees('backend/index.ts');
  const privacySrc = lees('backend/privacy.ts');
  const toestRoute = indexSrc.slice(
    indexSrc.indexOf("'POST /api/owner/privacy/toestemming'"),
    indexSrc.indexOf("'POST /api/owner/admin/analyse-overzicht'"),
  );
  check(
    'R2-privacy. Маршрут /api/owner/privacy/toestemming делегує у syncAnalyticsToestemming без дублювання логіки і без зайвого імпорту zetAnalyticsToestemming',
    toestRoute.includes('syncAnalyticsToestemming(') &&
      !indexSrc.includes('zetAnalyticsToestemming') &&
      privacySrc.includes('export async function syncAnalyticsToestemming('),
  );

  // ------------------------------------------------------------------ 4. R3-mail (pure-BCC Reply + TS2739 + /reply/reaction BCC isolation)
  const { default: MailThreadContent } = await import('../../src/MailGesprekInhoud');
  const { defaultMailDensityProfiles } = await import('../../src/mail-dichtheid-profiel');
  const pureBccThread = [
    {
      id: 'pure-sent-1',
      threadId: 'thr-pure-bcc',
      internetMessageId: '<pure-1@own.com>',
      subject: 'Прихована розсилка клієнтам',
      from: 'Pavlo <me@own.com>',
      to: '',
      cc: '',
      bcc: 'alice@a.com, bob@b.com',
      replyTo: '',
      receivedAt: 1_700_000_001_000,
      snippet: 'Привіт кожному окремо',
      plainText: 'Привіт кожному окремо',
      labelIds: ['SENT'],
      attachments: [],
    },
  ];
  const pureBccHtml = renderToStaticMarkup(
    createElement(MailThreadContent, {
      lang: 'uk',
      thread: pureBccThread as never,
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

  const isolatedAliceThread = [
    {
      ...pureBccThread[0],
      to: '',
      cc: '',
      bcc: '',
      bccIsolatedContext: true,
    },
    {
      id: 'alice-msg-1',
      threadId: 'thr-pure-bcc',
      internetMessageId: '<alice-1@a.com>',
      inReplyTo: '<pure-1@own.com>',
      references: '<pure-1@own.com>',
      subject: 'Re: Прихована розсилка клієнтам',
      from: 'Alice <alice@a.com>',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'alice@a.com',
      receivedAt: 1_700_000_005_000,
      snippet: 'Дякую, отримала!',
      plainText: 'Дякую, отримала!',
      labelIds: ['INBOX'],
      attachments: [],
    },
  ];
  const isolatedAliceHtml = renderToStaticMarkup(
    createElement(MailThreadContent, {
      lang: 'uk',
      thread: isolatedAliceThread as never,
      density: 'normal',
      profile: defaultMailDensityProfiles.normal,
      context: { service: 'mail', tabContext: 'tab-1' },
      accountId: 'acc-1',
      cacheAccountId: 'acc-1',
      attachmentCacheVersion: 1,
      draftAttachments: [],
      onDraftAttachments: () => undefined,
      draftContent: 'Дякую за відповідь!',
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

  const gesprekSrc = lees('src/MailGesprekInhoud.tsx');
  check(
    'R3-pure-bcc-ui. MailGesprekInhoud не підставляє власну адресу відправника на pure-BCC Sent і блокує надсилання, тоді як в ізольованій гілці Аліси відповідь дозволена',
    !pureBccHtml.includes('<small>Кому: me@own.com</small>') &&
      pureBccHtml.includes('Немає видимого отримувача') &&
      /<button class="primary" disabled=""/.test(pureBccHtml) &&
      isolatedAliceHtml.includes('<small>Кому: alice@a.com</small>') &&
      !/<button class="primary" disabled=""/.test(isolatedAliceHtml) &&
      gesprekSrc.includes('density={density}') &&
      gesprekSrc.includes("loadingKey=''") &&
      gesprekSrc.includes('if (!plan.to) {'),
    pureBccHtml.slice(pureBccHtml.indexOf('<section class="mail-thread-reply'), pureBccHtml.indexOf('<section class="mail-thread-reply') + 450),
  );

  // 4б: Перевірка ізоляції BCC для /reply/reaction (поведінкова логіка гілок + контракт маршруту)
  const fullBccThread = [
    {
      id: 'rx-sent',
      threadId: 'thr-rx-1',
      internetMessageId: '<rx-sent@own.com>',
      subject: 'Розсилка',
      from: 'me@own.com',
      to: '',
      cc: '',
      bcc: 'alice@a.com, bob@b.com',
      replyTo: '',
      receivedAt: 1000,
      labelIds: ['SENT'],
    },
    {
      id: 'rx-alice',
      threadId: 'thr-rx-1',
      internetMessageId: '<rx-alice@a.com>',
      inReplyTo: '<rx-sent@own.com>',
      references: '<rx-sent@own.com>',
      subject: 'Re: Розсилка',
      from: 'alice@a.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'alice@a.com',
      receivedAt: 2000,
      labelIds: ['INBOX'],
    },
    {
      id: 'rx-bob',
      threadId: 'thr-rx-1',
      internetMessageId: '<rx-bob@b.com>',
      inReplyTo: '<rx-sent@own.com>',
      references: '<rx-sent@own.com>',
      subject: 'Re: Розсилка',
      from: 'bob@b.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'bob@b.com',
      receivedAt: 3000,
      labelIds: ['INBOX'],
    },
  ];
  const rxIsolatedAlice = isolateThreadForMessage(fullBccThread, 'rx-alice', ['me@own.com']);
  const rxPlanAlice = safeReplyTargetAndRecipients(rxIsolatedAlice.messages, 'rx-alice', 'all', ['me@own.com']);
  const rxIsolatedSent = isolateThreadForMessage(fullBccThread, 'rx-sent', ['me@own.com']);

  const mailBrowserSrc = lees('backend/google-suite-mail-browser.ts');
  const reactionSlice = mailBrowserSrc.slice(
    mailBrowserSrc.indexOf("'POST /api/owner/mail/google-suite/reply/reaction'"),
    mailBrowserSrc.indexOf("'POST /api/owner/mail/google-suite/sender/block-filter'"),
  );
  check(
    'R3-reply-reaction-bcc. /reply/reaction завантажує тред, застосовує isolateThreadForMessage + safeReplyTargetAndRecipients та блокує BCC-розсилки кодом GOOGLE_MAIL_REACTION_BCC_ISOLATED',
    reactionSlice.includes('/threads/') &&
      reactionSlice.includes('isolateThreadForMessage(') &&
      reactionSlice.includes('safeReplyTargetAndRecipients(') &&
      reactionSlice.includes('GOOGLE_MAIL_REACTION_BCC_ISOLATED') &&
      rxIsolatedAlice.bccIsolated === true &&
      rxPlanAlice.to === 'alice@a.com' &&
      rxPlanAlice.cc.length === 0 &&
      !rxPlanAlice.references.includes('<rx-bob@b.com>') &&
      rxIsolatedSent.bccNotice === 'bcc_broadcast_isolated',
  );

  // 4c. anchorMessageId при відповіді на замасковану батьківську картку в ізольованій гілці (mixed To+BCC та pure-BCC)
  const mixedBccThread = [
    {
      id: 'mix-sent',
      threadId: 'thr-mix-1',
      internetMessageId: '<mix-sent@own.com>',
      inReplyTo: '',
      references: '',
      subject: 'Партнерське оновлення',
      from: 'me@own.com',
      to: 'partner@p.com',
      cc: '',
      bcc: 'alice@a.com, bob@b.com',
      replyTo: '',
      receivedAt: 1000,
      labelIds: ['SENT'],
    },
    {
      id: 'mix-alice',
      threadId: 'thr-mix-1',
      internetMessageId: '<mix-alice@a.com>',
      inReplyTo: '<mix-sent@own.com>',
      references: '<mix-sent@own.com>',
      subject: 'Re: Партнерське оновлення',
      from: 'alice@a.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'alice@a.com',
      receivedAt: 2000,
      labelIds: ['INBOX'],
    },
    {
      id: 'mix-bob',
      threadId: 'thr-mix-1',
      internetMessageId: '<mix-bob@b.com>',
      inReplyTo: '<mix-sent@own.com>',
      references: '<mix-sent@own.com>',
      subject: 'Re: Партнерське оновлення',
      from: 'bob@b.com',
      to: 'me@own.com',
      cc: '',
      bcc: '',
      replyTo: 'bob@b.com',
      receivedAt: 3000,
      labelIds: ['INBOX'],
    },
  ];
  const mixAliceFromParent = resolveIsolatedReplyContext(mixedBccThread, {
    anchorMessageId: 'mix-alice',
    replyToMessageId: 'mix-sent',
    replyMode: 'sender',
    ownEmails: ['me@own.com'],
  });
  const pureAliceFromParent = resolveIsolatedReplyContext(fullBccThread, {
    anchorMessageId: 'rx-alice',
    replyToMessageId: 'rx-sent',
    replyMode: 'sender',
    ownEmails: ['me@own.com'],
  });
  const crossBranchSpoof = resolveIsolatedReplyContext(mixedBccThread, {
    anchorMessageId: 'mix-bob',
    replyToMessageId: 'mix-alice',
    replyMode: 'sender',
    ownEmails: ['me@own.com'],
  });
  const staleBroadcastAnchor = resolveIsolatedReplyContext(mixedBccThread, {
    anchorMessageId: 'mix-sent',
    replyToMessageId: 'mix-alice',
    replyMode: 'sender',
    ownEmails: ['me@own.com'],
  });
  const pureBroadcastWithoutAnchor = resolveIsolatedReplyContext(fullBccThread, {
    replyToMessageId: 'rx-sent',
    replyMode: 'sender',
    ownEmails: ['me@own.com'],
  });
  const achtergrondMailSrc = lees('src/mail/uitgaande-post-achtergrond.ts');
  const replyStart = mailBrowserSrc.indexOf("'POST /api/owner/mail/google-suite/reply'");
  const replyNext = mailBrowserSrc.indexOf("'POST /api/owner/mail/google-suite/", replyStart + 10);
  const replyRouteSlice = mailBrowserSrc.slice(replyStart, replyNext > replyStart ? replyNext : replyStart + 4500);
  check(
    'R3-bcc-reply-anchor. Відповідь із батьківської картки BCC-гілки зберігає anchorMessageId клієнт->сервер та ізолює одержувача без витоку partner/інших BCC',
    mixAliceFromParent.isolated.bccNotice === 'bcc_branch_isolated' &&
      mixAliceFromParent.replyPlan.to === 'alice@a.com' &&
      mixAliceFromParent.replyPlan.cc.length === 0 &&
      !mixAliceFromParent.replyPlan.references.includes('<mix-bob@b.com>') &&
      pureAliceFromParent.isolated.bccNotice === 'bcc_branch_isolated' &&
      pureAliceFromParent.replyPlan.to === 'alice@a.com' &&
      crossBranchSpoof.replyPlan.to === 'bob@b.com' &&
      staleBroadcastAnchor.replyPlan.to === 'alice@a.com' &&
      pureBroadcastWithoutAnchor.isolated.bccNotice === 'bcc_broadcast_isolated' &&
      pureBroadcastWithoutAnchor.replyPlan.to === '' &&
      gesprekSrc.includes('branchAnchorId') &&
      achtergrondMailSrc.includes('anchorMessageId') &&
      replyRouteSlice.includes('resolveIsolatedReplyContext('),
    JSON.stringify({
      mixNotice: mixAliceFromParent.isolated.bccNotice,
      mixTo: mixAliceFromParent.replyPlan.to,
      mixCc: mixAliceFromParent.replyPlan.cc,
      pureNotice: pureAliceFromParent.isolated.bccNotice,
      pureTo: pureAliceFromParent.replyPlan.to,
      crossTo: crossBranchSpoof.replyPlan.to,
      staleTo: staleBroadcastAnchor.replyPlan.to,
      broadNotice: pureBroadcastWithoutAnchor.isolated.bccNotice,
      broadTo: pureBroadcastWithoutAnchor.replyPlan.to,
      hasRouteCall: replyRouteSlice.includes('resolveIsolatedReplyContext('),
      routeLen: replyRouteSlice.length,
    }),
  );

  // 4d. Блокування записів і localStorage у 'anon:technisch' для CanoniekMeldingencentrum та menu-meldingen-opslag
  const { tellersScope, tellerWegklikken } = await import('../../src/menu-meldingen-opslag');
  let anonLsReads = 0;
  let anonLsWrites = 0;
  const origLs = globalThis.localStorage;
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => { anonLsReads++; return '{"mail":4}'; },
        setItem: () => { anonLsWrites++; },
        removeItem: () => undefined,
      },
    });
    tellersScope('anon:technisch');
    tellerWegklikken('mail');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: origLs });
  }
  const centrumSliceLees = centrumSrc.slice(
    centrumSrc.indexOf('const stuurServerBatchGelezen'),
    centrumSrc.indexOf('const markAll'),
  );
  const centrumRuimSlice = centrumSrc.slice(
    centrumSrc.indexOf('const ruimOp'),
    centrumSrc.indexOf('const wijzigEnSyncStatus') + 900,
  );
  check(
    'R2-anon-writes. tellersScope/tellerWegklikken не торкаються localStorage для anon:technisch, а CanoniekMeldingencentrum блокує POST gelezen/status/regels при !aangemeld',
    anonLsReads === 0 &&
      anonLsWrites === 0 &&
      centrumSliceLees.includes('if (!aangemeld) return;') &&
      centrumSrc.includes("const stuurV3BatchStatus = async (ids: readonly string[], status: 'nieuw' | 'gelezen' | 'archief' | 'opgelost', hoe: 'kaart' | 'bulk') => {\n    if (!aangemeld) return;") &&
      centrumSrc.includes('if (!aangemeld || !panelOpen || v2 || ecosysteemActief) return;') &&
      centrumRuimSlice.includes('if (aangemeld) {\n      void wijzigStatus') &&
      centrumSrc.includes('onTerug={(ids) => { if (aangemeld) void wijzigStatus') &&
      centrumSrc.includes('onZetNietStoren={(min) => { if (aangemeld) void bewaarRegels') &&
      centrumSrc.includes('onStilVoorKanaal={(k) => { if (aangemeld) void bewaarRegels'),
    JSON.stringify({ anonLsReads, anonLsWrites }),
  );

  // 4e. Узгодженість lifecycle у UitrolRecentV3Blok + закриття continuityBc у destroy() + #page-jump-input
  check(
    'R1-runtime-lifecycle. UitrolRecentV3Blok оновлює lastAppliedFingerprintRef через ref, перехоплює #page-jump-input, а runtime закриває continuityBc у destroy()',
    v3BlokSrc.includes('serverItemsFingerprintRef.current = serverItemsFingerprint;') &&
      v3BlokSrc.includes('lastAppliedFingerprintRef.current = serverItemsFingerprintRef.current;') &&
      v3BlokSrc.includes('#page-jump-input') &&
      v3BlokSrc.includes("const isJumpInput = controlId === 'page-jump-input';") &&
      runtimeSrc.includes('continuityBc.close()') &&
      runtimeSrc.includes("el.tagName === 'INPUT'"),
  );

  // ------------------------------------------------------------------ 5. Мовна чистота та LF у всіх змінених файлах
  const gecontroleerdeBestanden = [
    'src/uitrol/uitrol-vlag.ts',
    'src/uitrol/voorlaad.ts',
    'src/BeheerUitrolWeergave.tsx',
    'src/uitrol/recent-v3/uitrol-recent-v3-adapter.ts',
    'src/uitrol/recent-v3/UitrolRecentV3Blok.tsx',
    'src/uitrol/recent-v3/uitrol-recent-v3-runtime.ts',
    'shared/meldingen-ruimte.ts',
    'shared/mail-bcc-isolatie.ts',
    'src/CanoniekMeldingencentrum.tsx',
    'src/connector-activiteit.ts',
    'src/meldingen/ecosysteem/ecosysteem-opslag.ts',
    'src/menu-meldingen-opslag.ts',
    'src/platform/verbinding-bewijs-opslag.ts',
    'backend/index.ts',
    'src/MailGesprekInhoud.tsx',
    'src/mail/uitgaande-post-achtergrond.ts',
    'backend/google-suite-mail-browser.ts',
    'tests/eenheid/audit-006-uitrol-meldingen-mail.test.ts',
    'tests/eenheid/audit-007-herstel.test.ts',
  ];
  const badCrlf = gecontroleerdeBestanden.filter((p) => lees(p).includes('\r\n'));
  const badLetters = [
    'tests/eenheid/audit-007-herstel.test.ts',
    'src/BeheerUitrolWeergave.tsx',
    'src/MailGesprekInhoud.tsx',
    'shared/meldingen-ruimte.ts',
  ].filter((p) => VERBODEN_LETTERS.test(lees(p)));

  check(
    'R4-hygiene. Усі змінені та нові файли збережено у LF (без \\r\\n) та без заборонених не-українських літер',
    badCrlf.length === 0 && badLetters.length === 0,
    JSON.stringify({ badCrlf, badLetters }),
  );

  // ------------------------------------------------------------------ 6. Додаткова БД-перевірка syncAnalyticsToestemming (коли доступний DATABASE_URL)
  if (process.env.DATABASE_URL || process.env.DATABASE_URL_SYSTEM) {
    const { closePool, getPool } = await import('../../server/platform/pg');
    const { syncAnalyticsToestemming } = await import('../../backend/privacy');
    const uid = `audit007-priv-${randomUUID()}`;
    try {
      const r1 = await syncAnalyticsToestemming(uid, false);
      const r2 = await syncAnalyticsToestemming(uid, false);
      const r3 = await syncAnalyticsToestemming(uid, true);
      check(
        'DB-R2. syncAnalyticsToestemming ідемпотентна при повторному записі того самого значення',
        r1.gewijzigd === true && r2.gewijzigd === false && r3.gewijzigd === true && r3.analyticsConsent === true,
      );
      await getPool().query(`DELETE FROM app.records WHERE id = $1`, [`privacy:${uid}`]).catch(() => undefined);
    } finally {
      await closePool().catch(() => undefined);
    }
  } else {
    console.log('OVERGESLAGEN audit-007 DB-deel (privacy): geen DATABASE_URL');
  }

  return einde();
}
