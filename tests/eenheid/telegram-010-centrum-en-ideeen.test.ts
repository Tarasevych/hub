// Наскрізні й модульні перевірки Телеграм-центру та 20-пунктного аудиту (TELEGRAM-010).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

import { nodeTestSuite } from './hulp/node-test-hoofd.ts';
import { nepBrowser } from './hulp/nep-browser.ts';
import { taalFouten } from './hulp/taalcontrole.ts';
import { TELEGRAM_IDEEEN_AUDIT_2026 } from '../../shared/telegram-ideeen-audit-2026.ts';
import {
  STANDAARD_NIEUWS_BRONNEN,
  TELEGRAM_CENTRUM_VLAG,
  analyseerHiatenUitData,
  berekenNieuwsRelevantie,
  formatteerTelegramChecklistBericht,
  ontleedTelegramBerichtNaarItems,
  ontleedTelegramKanaalLink,
} from '../../shared/telegram-centrum-model.ts';
import { ontleedNieuwsFeedTekst } from '../../backend/telegram-centrum.ts';
import { openWithEnvKey, sealWithEnvKey } from '../../server/platform/beveiliging.ts';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen.ts';
import { SLEUTELKLUIS_REGISTER } from '../../shared/sleutelkluis.ts';
import { V2_OPTIES } from '../../shared/connector-v2/catalogus.ts';
import { V2_AGENTEN } from '../../shared/connector-v2/agenten.ts';
import { toolNaam } from '../../shared/connector-v2/namen.ts';
import { MOGELIJKHEDEN_REGISTER } from '../../shared/connector-v2/mogelijkheden-register.ts';
import { ECO_V2_TOOLS, ECO_V2_WACHT } from '../../backend/connector-v2-ecosysteem.ts';
import { PUBLIEKE_ROUTES } from '../../server/platform/aanmeld-poort.ts';
import { parseNahaduvannyaMd } from '../../scripts/nahaduvannya-sync.mjs';

const { test, main: basisMain } = nodeTestSuite();
const RU_RE = /[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/;

const leesRepo = (rel: string): string => readFileSync(resolve(rel), 'utf8');

test('TELEGRAM-010 T1: аудит усіх 20 ідей із Telegram-гілки повний, двомовний і з реальними файлами доказів', () => {
  assert.equal(TELEGRAM_IDEEEN_AUDIT_2026.length, 20);
  const nummers = new Set(TELEGRAM_IDEEEN_AUDIT_2026.map((x) => x.nummer));
  assert.equal(nummers.size, 20);
  for (let n = 1; n <= 20; n++) {
    assert.equal(nummers.has(n), true, `Має бути пункт #${n}`);
  }
  for (const item of TELEGRAM_IDEEEN_AUDIT_2026) {
    assert.ok(item.titelUk.length >= 10 && item.titelNl.length >= 10);
    assert.ok(item.samenvattingUk.length >= 20 && item.samenvattingNl.length >= 20);
    assert.ok(item.redeneringUk.length >= 20 && item.redeneringNl.length >= 20);
    assert.equal(RU_RE.test(item.titelUk + item.samenvattingUk + item.aanbevelingUk), false, `Без рос. літер у п.${item.nummer}`);
    for (const f of item.bewijsBestanden) {
      if (f.endsWith('/*')) continue;
      assert.equal(existsSync(resolve(f)), true, `Файл доказу має існувати: ${f}`);
    }
  }
  const p15 = TELEGRAM_IDEEEN_AUDIT_2026.find((x) => x.nummer === 15);
  assert.ok(p15);
  assert.match(p15.samenvattingUk, /KingSpec XG7000-2TB-FB 2280/i);
  assert.equal(p15.auditStatus, 'niet_van_toepassing');
});

test('TELEGRAM-010 T2: пам’ять нагадувань NAHADUVANNYA.md синхронізована без втрат, LF і 0 російських літер', () => {
  const pad = resolve('../NAHADUVANNYA.md');
  if (!existsSync(pad)) return;
  const inhoud = readFileSync(pad, 'utf8');
  assert.equal(/\r\n/.test(inhoud), false, 'NAHADUVANNYA.md має бути лише у LF');
  assert.equal(RU_RE.test(inhoud), false, 'NAHADUVANNYA.md без рос. літер');
  const parsed = parseNahaduvannyaMd(inhoud);
  assert.ok(parsed.actief.length >= 9, `Очікується >= 9 активних нагадувань, отримано ${parsed.actief.length}`);
  assert.ok(parsed.afgerond.length >= 4, `Очікується >= 4 виконаних нагадувань, отримано ${parsed.afgerond.length}`);
});

test('TELEGRAM-010 T3: розбір посилань каналів, супергруп і гілок (topics) підтримує всі формати Telegram', () => {
  const pub = ontleedTelegramKanaalLink('@MijnRuimteKanaal');
  assert.deepEqual(pub, {
    geldig: true,
    chatId: '@MijnRuimteKanaal',
    threadId: null,
    chatUsername: 'MijnRuimteKanaal',
    soort: 'kanaal',
    publiekeUrl: 'https://t.me/MijnRuimteKanaal',
  });

  const topicUrl = ontleedTelegramKanaalLink('https://t.me/c/2145678901/42/199');
  assert.equal(topicUrl.geldig, true);
  assert.equal(topicUrl.chatId, '-1002145678901');
  assert.equal(topicUrl.threadId, 42);
  assert.equal(topicUrl.soort, 'onderwerp');

  const numTopic = ontleedTelegramKanaalLink('-1009988776655/17');
  assert.equal(numTopic.geldig, true);
  assert.equal(numTopic.chatId, '-1009988776655');
  assert.equal(numTopic.threadId, 17);
  assert.equal(numTopic.soort, 'onderwerp');

  assert.equal(ontleedTelegramKanaalLink('невідомий текст').geldig, false);
});

test('TELEGRAM-010 T4: двосторонній парсер команд і чеклистів + форматер Telegram HTML', () => {
  const taak = ontleedTelegramBerichtNaarItems('/taak Додати темну карту #важливо\n- [ ] Створити компонент\n- [x] Перевірити контраст');
  assert.equal(taak.opdracht, 'taak');
  assert.equal(taak.items.length, 1);
  assert.equal(taak.items[0].soort, 'taak');
  assert.equal(taak.items[0].prioriteit, 'hoog');
  assert.equal(taak.items[0].checklist.length, 2);
  assert.equal(taak.items[0].checklist[0].klaar, false);
  assert.equal(taak.items[0].checklist[1].klaar, true);

  const idee = ontleedTelegramBerichtNaarItems('💭 Зробити швидку панель новин у Телеграм-центрі #ідея');
  assert.equal(idee.items[0].soort, 'idee');
  assert.ok(idee.items[0].tags.includes('ідея'));

  const klaar = ontleedTelegramBerichtNaarItems('/klaar 1, 3');
  assert.equal(klaar.toggleKlaar, true);
  assert.deepEqual(klaar.toggleNummers, [1, 3]);

  const ai = ontleedTelegramBerichtNaarItems('/ai Підсумуй відкриті задачі за сьогодні');
  assert.equal(ai.isAiVraag, true);

  const html = formatteerTelegramChecklistBericht({
    titel: 'Чеклист релізу <vNext>',
    status: 'in_uitvoering',
    prioriteit: 'hoog',
    checklist: taak.items[0].checklist,
    tags: ['release'],
    auditItemNr: 1,
  });
  assert.match(html, /<b>\[Пункт #1\] Чеклист релізу &lt;vNext&gt;<\/b>/);
  assert.match(html, /⬜ 1\. Створити компонент/);
  assert.match(html, /✅ 2\. Перевірити контраст/);
});

test('TELEGRAM-010 T5: радар новин (RSS + t.me/s/), оцінка релевантності та детектор прогалин', () => {
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title>MCP OAuth &amp; PostgreSQL RLS upgrade</title><link>https://github.blog/changelog/2026-mcp-rls/</link><description>Self-hosted AI agent passkey support</description></item>
  </channel></rss>`;
  const parsedRss = ontleedNieuwsFeedTekst('https://github.blog/changelog/feed/', rss);
  assert.equal(parsedRss.length, 1);
  assert.equal(parsedRss[0].url, 'https://github.blog/changelog/2026-mcp-rls/');

  const tgHtml = `<div data-post="BotNews/104"><div class="tgme_widget_message_text">Telegram Bot API 9.2 adds topic webhook improvements</div></div>`;
  const parsedTg = ontleedNieuwsFeedTekst('https://t.me/s/BotNews', tgHtml);
  assert.equal(parsedTg.length, 1);
  assert.equal(parsedTg[0].url, 'https://t.me/BotNews/104');

  const rel = berekenNieuwsRelevantie(parsedRss[0].titel, parsedRss[0].samenvatting, ['passkey']);
  assert.ok(rel.score >= 55, `Очікується високий бал релевантності, отримано ${rel.score}`);
  assert.ok(rel.tags.includes('ai-agenten'));
  assert.ok(STANDAARD_NIEUWS_BRONNEN.length >= 6);

  const hiaten = analyseerHiatenUitData({
    bots: [],
    kanalen: [],
    items: [],
    auditOpenAantal: 6,
    auditDeelsAantal: 8,
  });
  assert.ok(hiaten.some((h) => h.code === 'GEEN_BOT' && h.ernst === 'kritiek'));
  assert.ok(hiaten.some((h) => h.code === 'AUDIT_OPEN_PUNTEN'));
});

test('TELEGRAM-010 T6: серверне AES-256-GCM шифрування ботів (24/7 без браузера), міграція 0386 і реєстр прапорців/ключів', () => {
  const sleutelVoorTest = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
  const prev = process.env.TELEGRAM_CENTRUM_SLEUTEL_V1;
  process.env.TELEGRAM_CENTRUM_SLEUTEL_V1 = sleutelVoorTest;
  try {
    const geheim = '987654321:ABCdef_XYZ_0123456789';
    const sealed = sealWithEnvKey('TELEGRAM_CENTRUM_SLEUTEL_V1', geheim, 'tg-centrum|u1|bot1|token');
    assert.equal(sealed.includes(geheim), false);
    const geopend = openWithEnvKey('TELEGRAM_CENTRUM_SLEUTEL_V1', sealed, 'tg-centrum|u1|bot1|token');
    assert.equal(geopend, geheim);
  } finally {
    if (prev === undefined) delete process.env.TELEGRAM_CENTRUM_SLEUTEL_V1;
    else process.env.TELEGRAM_CENTRUM_SLEUTEL_V1 = prev;
  }

  assert.ok(VLAG_UITLEG[TELEGRAM_CENTRUM_VLAG]);
  assert.equal(VLAG_REGELS[TELEGRAM_CENTRUM_VLAG]?.groep, 'tech-ai');
  assert.ok(SLEUTELKLUIS_REGISTER.some((r) => r.module.includes('backend/telegram-centrum.ts')));
  assert.ok(PUBLIEKE_ROUTES['POST /api/telegram-centrum/webhook/:botSleutel']);

  const sql = leesRepo('migrations/0386_telegram_centrum_v1.sql');
  assert.match(sql, /INSERT INTO app\.feature_flags\s*\(\s*sleutel,\s*omschrijving,\s*aan,\s*standaard\s*\)/);
  assert.match(sql, /'telegram-centrum-v1'[\s\S]*?false,\s*false\s*\)\s*ON CONFLICT\s*\(sleutel\)\s*DO NOTHING/);
  assert.doesNotMatch(sql, /feature_flags\s*\(\s*naam\b/);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
  assert.equal((sql.match(/ENABLE ROW LEVEL SECURITY/g) || []).length, 4);
  const rechten = leesRepo('migrations/rechten.sql');
  assert.match(rechten, /tg_centrum_bots/);
  assert.match(rechten, /tg_centrum_updates_id_seq/);
});

test('TELEGRAM-010 T7: 3 MCP v2 інструменти (< 64 символи, без іноземних слів у uk/nl, із підтвердженням)', () => {
  for (const id of ['tg_centrum_lezen', 'tg_centrum_post', 'tg_centrum_sync']) {
    const tool = ECO_V2_TOOLS.find((t) => t.name === id);
    assert.ok(tool, `Інструмент ${id} має бути у ECO_V2_TOOLS`);
    assert.ok(MOGELIJKHEDEN_REGISTER.some((m) => m.id === id), `${id} у MOGELIJKHEDEN_REGISTER`);
    const opties = V2_OPTIES.filter((o) => o.id === id);
    assert.equal(opties.length, 2, `${id} має мати обидві сторони (gebruiker & beheer)`);
    for (const o of opties) {
      for (const ag of V2_AGENTEN) {
        const naam = toolNaam(o, ag.slug);
        assert.ok(naam.length <= 64, `${naam} перевищує 64 символи (${naam.length})`);
      }
      assert.deepEqual(taalFouten(`${id}:${o.kant}:0`, o.uk[0], o.nl[0]), [], `taalfouten[0] ${id}`);
      assert.deepEqual(taalFouten(`${id}:${o.kant}:1`, o.uk[1], o.nl[1]), [], `taalfouten[1] ${id}`);
      if (o.uk[2] || o.nl[2]) {
        assert.deepEqual(taalFouten(`${id}:${o.kant}:2`, o.uk[2] ?? '', o.nl[2] ?? ''), [], `taalfouten[2] ${id}`);
      }
    }
  }
  assert.equal(ECO_V2_WACHT.has('tg_centrum_post'), true);
  assert.equal(ECO_V2_WACHT.has('tg_centrum_sync'), true);
});

test('TELEGRAM-010 T8: UI компонента TelegramCentrumPagina рендериться у uk та nl і ізольована від anon:*', async () => {
  nepBrowser('https://ai.tarasevych.com', 'uk');
  const doc = globalThis.document as unknown as Record<string, unknown>;
  if (typeof doc.createElement !== 'function') {
    doc.createElement = () => ({ style: {}, dataset: {}, setAttribute: () => undefined, appendChild: () => undefined, getContext: () => null });
  }
  const { default: TelegramCentrumPagina } = await import('../../src/telegram-centrum/TelegramCentrumPagina.tsx');
  const ukHtml = renderToStaticMarkup(
    createElement(TelegramCentrumPagina, {
      lang: 'uk',
      scope: 'owner',
      forceerZichtbaar: true,
      initialOverzicht: {
        ruimte: 'prive',
        bots: [],
        kanalen: [],
        items: [],
        updates: [],
        hiaten: [],
        auditAantal: { totaal: 20, afgerond: 6, deels: 8, open: 6 },
        nieuwsBronnen: STANDAARD_NIEUWS_BRONNEN,
      },
    }),
  );
  assert.match(ukHtml, /Телеграм-центр і автономний ШІ-бот/);
  assert.match(ukHtml, /6\/20/);

  const nlHtml = renderToStaticMarkup(
    createElement(TelegramCentrumPagina, {
      lang: 'nl',
      scope: 'anon:technisch',
      forceerZichtbaar: true,
    }),
  );
  assert.match(nlHtml, /Telegram-centrum &amp; autonome AI-bot/);

  const pageSrc = leesRepo('src/telegram-centrum/TelegramCentrumPagina.tsx');
  assert.match(pageSrc, /scope === 'anon' \|\| scope\.startsWith\('anon:'\)/);
  assert.equal(RU_RE.test(pageSrc), false, 'UI без російських літер');
});

test('TELEGRAM-010 T9: LF-переноси рядків і чистота заборонених файлів', () => {
  const teControleren = [
    'migrations/0386_telegram_centrum_v1.sql',
    'shared/telegram-ideeen-audit-2026.ts',
    'shared/telegram-centrum-model.ts',
    'backend/telegram-centrum.ts',
    'src/telegram-centrum/TelegramCentrumPagina.tsx',
    'src/telegram-centrum/telegram-centrum.css',
    'docs/ideeen/TELEGRAM-IDEEEN-AUDIT-2026-12-16.uk.md',
    'docs/ideeen/TELEGRAM-IDEEEN-AUDIT-2026-12-16.nl.md',
    'orchestratie/onderwerpen/telegram-centrum.json',
    'tests/eenheid/telegram-010-centrum-en-ideeen.test.ts',
  ];
  for (const pad of teControleren) {
    const raw = leesRepo(pad);
    assert.equal(/\r\n/.test(raw), false, `${pad} містить CRLF`);
    assert.equal(raw.charCodeAt(0) === 0xfeff, false, `${pad} містить BOM`);
  }
});

export async function main(): Promise<number> {
  return await basisMain();
}
