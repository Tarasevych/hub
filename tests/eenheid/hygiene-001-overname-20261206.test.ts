// HYGIENE-001 (06.12.2026) — перевірка перенесених модулів без мережі та БД:
//   1) shared/ai-toegang.ts (часові вікна Europe/Brussels із DST, describeAction/redact, buildTimeline/dismiss + збереження скоупів);
//   2) shared/mail-acties.ts (BOT_SNOOZE_*, callback_data <= 64 байти, правила фільтрів листів);
//   3) extension/bewaker.js (блокування дій на сторінках дозволів/ключів та читання на сторінках секретів).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  DEFAULT_TZ,
  HOUR,
  MINUTE,
  STANDAARD_SCOPES,
  addCalendar,
  buildTimeline,
  countdown,
  describeAction,
  dismiss,
  effectiveMode,
  pruneDismissed,
  redact,
  resolveGrant,
  safeUrl,
  scopeVoorTool,
  visibleRuns,
  zonedToUtc,
} from '../../shared/ai-toegang';
import {
  BOT_SNOOZE_GRENZEN,
  bouwMailCallbackData,
  evalueerMailRegels,
  parseMailCallbackData,
  valideerMailFilterVoorwaarden,
  valideerSnoozeTot,
} from '../../shared/mail-acties';
// @ts-expect-error ESM-модуль розширення без окремого .d.ts
import { guardBrowserOp, normalisePath } from '../../extension/bewaker.js';

export async function main(): Promise<number> {
  const { check, einde } = checker('hygiene-001-overname-20261206');

  // 1. shared/ai-toegang.ts — збережені старі скоупи + нові перенесені функції
  check(
    'ai-toegang: наявні скоупи збережено (STANDAARD_SCOPES і scopeVoorTool)',
    STANDAARD_SCOPES.length > 0 && typeof scopeVoorTool('mail_list_accounts') === 'string',
  );

  // Весняний перехід DST у Europe/Brussels (остання неділя березня 2026: 29.03.2026 02:00→03:00)
  const voorDst = zonedToUtc(2026, 3, 28, 12, 0, 0, DEFAULT_TZ);
  const naEenDag = addCalendar(voorDst, { days: 1 }, DEFAULT_TZ);
  check(
    'ai-toegang: addCalendar через весняний DST триває 23 години й зберігає локальний час',
    naEenDag - voorDst === 23 * HOUR,
    `deltaHours=${(naEenDag - voorDst) / HOUR}`,
  );

  const now = Date.UTC(2026, 11, 6, 12, 0, 0);
  const mode = resolveGrant({ type: 'preset', preset: '1h', after: 'ask' }, now, DEFAULT_TZ);
  const cMid = countdown(mode, now + 15 * MINUTE);
  check(
    'ai-toegang: timed grant + countdown + effectiveMode',
    mode.kind === 'timed' &&
      cMid !== null &&
      cMid.remaining === 45 * MINUTE &&
      effectiveMode(mode, now + 15 * MINUTE).kind === 'always' &&
      effectiveMode(mode, now + HOUR).kind === 'ask',
  );

  const redacted = redact('Authorization: Bearer secret_token_1234567890 api_key=mysecretvalue');
  const desc = describeAction('mcp__mcp_tarasevych_com_Anthropic__navigate_page', {
    url: 'https://mail.tarasevych.com/inbox?token=geheim',
  });
  check(
    'ai-toegang: redact прибирає токени, safeUrl і describeAction прибирають query',
    !redacted.includes('secret_token_1234567890') &&
      !redacted.includes('mysecretvalue') &&
      safeUrl('https://mail.tarasevych.com/inbox?token=x') === 'mail.tarasevych.com/inbox' &&
      desc.kind === 'navigate' &&
      desc.target === 'mail.tarasevych.com/inbox',
  );

  const timeline = buildTimeline([
    {
      seq: 1,
      at: now,
      actor: { accountId: 'u1', accountEmail: 'u@x.test', via: 'mcp', agentId: 'claude', agentName: 'Claude' },
      kind: 'mail',
      summary: 'Прочитав лист',
      decision: 'allow',
      prevHash: '0'.repeat(64),
      hash: 'a'.repeat(64),
    },
    {
      seq: 2,
      at: now + 1000,
      actor: { accountId: 'u1', accountEmail: 'u@x.test', via: 'mcp', agentId: 'claude', agentName: 'Claude' },
      kind: 'mail',
      summary: 'Прочитав лист',
      decision: 'allow',
      prevHash: 'a'.repeat(64),
      hash: 'b'.repeat(64),
    },
  ]);
  const d0 = dismiss({}, timeline.runs, [timeline.runs[0]!.id]);
  check(
    'ai-toegang: buildTimeline згортає однакові дії та працює dismiss/pruneDismissed',
    timeline.runs.length === 1 &&
      timeline.runs[0]!.items[0]!.count === 2 &&
      visibleRuns(timeline.runs, d0).length === 0 &&
      Object.keys(pruneDismissed(d0, [])).length === 0,
  );

  // 2. shared/mail-acties.ts
  const cbArchive = bouwMailCallbackData('archive', '19a1b2c3d4e5f6', 'gmail-owner');
  const cbEml = bouwMailCallbackData('eml', '19a1b2c3d4e5f6');
  const pArchive = parseMailCallbackData(cbArchive);
  const pEml = parseMailCallbackData(cbEml);
  check(
    'mail-acties: callback_data (<=64 байт) формується й розбирається для archive і eml',
    cbArchive.length <= 64 &&
      pArchive?.actie === 'archive' &&
      pArchive?.connectionId === 'gmail-owner' &&
      pArchive?.messageId === '19a1b2c3d4e5f6' &&
      pEml?.actie === 'eml' &&
      pEml?.messageId === '19a1b2c3d4e5f6',
  );

  const snoozeOk = valideerSnoozeTot(now + BOT_SNOOZE_GRENZEN.MIN_DELAY_MS, now);
  const snoozeTooSoon = valideerSnoozeTot(now + 10_000, now);
  check(
    'mail-acties: BOT_SNOOZE межі валідуються коректно',
    BOT_SNOOZE_GRENZEN.ACTIVE_HARD_LIMIT === 60 &&
      BOT_SNOOZE_GRENZEN.TRACKED_HARD_LIMIT === 48 &&
      snoozeOk.ok === true &&
      snoozeTooSoon.ok === false,
  );

  const condOk = valideerMailFilterVoorwaarden({ fromDomain: 'Example.COM', subjectContains: 'Рахунок' });
  const evalHit = evalueerMailRegels(
    [
      {
        id: 'r1',
        name: 'Фінанси',
        enabled: true,
        priority: 'high',
        match: 'all',
        conditions: condOk.ok ? condOk.conditions : {},
        updatedAt: now,
      },
    ],
    { senderEmail: 'billing@example.com', subject: 'Рахунок №42' },
  );
  check(
    'mail-acties: правила фільтрів оцінюють умови коректно',
    condOk.ok && evalHit.priority === 'high' && evalHit.ruleId === 'r1',
  );

  // 3. extension/bewaker.js
  check(
    'bewaker: блокує дії на /access, /toegang, обхід /Access/../keys, і читання на /keys/new та /geheimen/nieuw',
    normalisePath('/Access/../keys/new') === '/keys/new' &&
      guardBrowserOp('act', 'https://mcp.tarasevych.com/access').allowed === false &&
      guardBrowserOp('act', 'https://id.tarasevych.com/toegang').allowed === false &&
      guardBrowserOp('read', 'https://id.tarasevych.com/keys/new').allowed === false &&
      guardBrowserOp('read', 'https://id.tarasevych.com/geheimen/nieuw').allowed === false &&
      guardBrowserOp('act', 'https://mail.tarasevych.com/inbox').allowed === true &&
      guardBrowserOp('act', 'https://example.com/keys/new').allowed === true,
  );

  // Регресія Gate 2 (R1): домени з крапкою наприкінці, пошкоджені %ZZ-послідовності та перевірка target.url у browser.pages
  check(
    'bewaker (R1): домени з крапкою наприкінці (tarasevych.com., hub.tarasevych.com.) не обходять noRead/noAct',
    guardBrowserOp('read', 'https://tarasevych.com./keys/new').allowed === false &&
      guardBrowserOp('act', 'https://hub.tarasevych.com./access').allowed === false &&
      guardBrowserOp('act', 'https://tarasevych.com./toegang').allowed === false,
  );

  check(
    'bewaker (R1): невалідне %ZZ не зриває декодування %6b%65%79%73 і блокує /%ZZ/%6b%65%79%73/new',
    normalisePath('/%ZZ/%6b%65%79%73/new') === '/%zz/keys/new' &&
      normalisePath('/%6b%65%79%73/new/%ZZ') === '/keys/new/%zz' &&
      guardBrowserOp('read', 'https://hub.tarasevych.com/%ZZ/%6b%65%79%73/new').allowed === false &&
      guardBrowserOp('read', 'https://hub.tarasevych.com/%6b%65%79%73/new/%ZZ').allowed === false,
  );

  const bgBron = readFileSync(join(process.cwd(), 'extension', 'background.js'), 'utf8');
  const pagesBlokStart = bgBron.indexOf("if (type === 'browser.pages')");
  const pagesBlokEnd = bgBron.indexOf("if (type === 'browser.history')", pagesBlokStart);
  const pagesBlok = pagesBlokStart >= 0 && pagesBlokEnd > pagesBlokStart ? bgBron.slice(pagesBlokStart, pagesBlokEnd) : '';
  const guardIdx = pagesBlok.indexOf("guardBrowserOp('act', target.url)");
  const updateIdx = pagesBlok.indexOf('chrome.tabs.update(target.id');
  const removeIdx = pagesBlok.indexOf('chrome.tabs.remove(target.id');
  check(
    'background.js (R1): browser.pages select/close перевіряє guardBrowserOp("act", target.url) перед update/remove (fail-closed)',
    guardIdx > 0 &&
      updateIdx > guardIdx &&
      removeIdx > guardIdx &&
      pagesBlok.includes('if (!target.url)') &&
      pagesBlok.includes('if (!gr.allowed)'),
  );

  return einde();
}
