/**
 * Комплексні модульні та контрактні випробування KLIMOPECO-001 (Хвиля 6):
 * міграція 0367 + FORCE RLS, ізоляція Lade, миттєвий noodstop,
 * захист від циклів (diepte >= 5 та пінг-понг у keten_id -> WERKSTROOM_LUS_GEWEIGERD),
 * заборона KRITIEKE_SOORTEN та привілейованих областей, зворотна сумісність,
 * двомовний (uk + nl) WerkstromenBouwer та пасивна звірка Плюща (Klimop).
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { appRolActief, closePool, getPool } from '../../server/platform/pg';
import { sqlRechtenVlaggen } from '../../backend/uitrol-risico';
import { SQL_RISICO } from '../../backend/uitrol-voorcontrole';
import {
  AUDIT_WERKSTROOM_GEWEIGERD,
  AUDIT_WERKSTROOM_NOODSTOP,
  AUDIT_WERKSTROOM_OPGESLAGEN,
  AUDIT_WERKSTROOM_UITGEVOERD,
  ECOSYSTEEM_WERKSTROMEN_VLAG,
  WERKSTROOM_ACTIE_CATALOGUS,
  WERKSTROOM_FOUT_TEKST,
  WERKSTROOM_KRITIEKE_SOORTEN,
  WERKSTROOM_LUS_GEWEIGERD_CODE,
  WERKSTROOM_NOODSTOP_ACTIEF_CODE,
  WERKSTROOM_TEMPO_LIMIET_CODE,
  WERKSTROOM_TRIGGER_OPTIES,
  WERKSTROOM_VERBODEN_SCOPES,
  controleerWerkstroomKeten,
  schoneWerkstroom,
  simuleerWerkstroom,
  valideerWerkstroomDag,
} from '../../shared/werkstromen-model';
import {
  bewaarWerkstroom,
  ecosysteemWerkstromenRoutes,
  lijstWerkstroomRuns,
  lijstWerkstromen,
  noodstopWerkstromen,
  verwerkWerkstroomGebeurtenis,
  verwerkWerkstromenCronBatch,
  zetEcosysteemWerkstromenVlagVoorTest,
} from '../../backend/ecosysteem-werkstromen';
import { inLade } from '../../backend/ecosysteem-koppelingen';
import { publiceerGebeurtenis } from '../../backend/ecosysteem-gebeurtenissen';
import { bewaarAutomatiseringStroom, leesAutomatiseringOverzicht } from '../../backend/agenten-systeem';
import { AUTOMATISERING_SJABLONEN } from '../../shared/agenten-systeem-model';
import { klimopEcosysteemPassievePariteit, klimopOverzicht } from '../../backend/klimop-platform-brug';
import { KLIMOP_ECOSYSTEEM_ENTITEITEN } from '../../shared/klimop-overzicht-model';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { ACTIE_LABELS } from '../../shared/beheer-journaal';
import { MELDINGEN } from '../../shared/meldingen-catalogus';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import { taalFouten } from './hulp/taalcontrole';

function nepSessie(userId: string, role = 'owner') {
  return async () => ({
    service: 'ai',
    user: { id: userId, status: 'approved', role, email: `${userId}@example.com` },
  });
}

async function roepRoute(
  routes: ReturnType<typeof ecosysteemWerkstromenRoutes>,
  sleutel: string,
  body: Record<string, unknown>,
) {
  const mw = routes[sleutel]?.[0];
  if (!mw) throw new Error(`Ontbrekende route: ${sleutel}`);
  const res = (await (mw as unknown as (ctx: unknown) => Promise<{ statusCode?: number; body?: string }>)({
    event: { headers: {}, path: sleutel.split(' ')[1], httpMethod: 'POST' },
    body,
    params: {},
    query: {},
  })) as { statusCode?: number; body?: string };
  return {
    status: res.statusCode ?? 200,
    data: res.body ? (JSON.parse(res.body) as Record<string, unknown>) : {},
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('ecosysteem-werkstromen');

  // 1) Міграція 0367 та migrations/rechten.sql
  const pad0367 = resolve('migrations/0367_ecosysteem_werkstromen.sql');
  const padRechten = resolve('migrations/rechten.sql');
  check('0367: файл міграції існує', existsSync(pad0367));
  const sql0367 = readFileSync(pad0367, 'utf8');
  const sqlRechten = readFileSync(padRechten, 'utf8');
  check('0367: стандартно вимкнений прапорець ecosysteem-werkstromen-v1', sql0367.includes("'ecosysteem-werkstromen-v1'") && /\bfalse,\s*false\b/i.test(sql0367));
  check('0367: REVOKE ALL FROM PUBLIC та FORCE ROW LEVEL SECURITY на обох таблицях',
    /REVOKE ALL ON TABLE app\.ai_automatisering_stromen FROM PUBLIC/i.test(sql0367)
    && /REVOKE ALL ON TABLE app\.ai_automatisering_runs FROM PUBLIC/i.test(sql0367)
    && /ALTER TABLE app\.ai_automatisering_stromen FORCE ROW LEVEL SECURITY/i.test(sql0367)
    && /ALTER TABLE app\.ai_automatisering_runs FORCE ROW LEVEL SECURITY/i.test(sql0367));
  check('0367: політика RLS 0312 fail-closed (app.user_id + app.ruimte)',
    sql0367.includes("current_setting('app.user_id', true)") && sql0367.includes("current_setting('app.ruimte', true)"));
  check('0367: нуль зауважень sqlRechtenVlaggen та SQL_RISICO',
    sqlRechtenVlaggen('0367_ecosysteem_werkstromen.sql', sql0367).length === 0
    && SQL_RISICO.filter(([re]) => re.test(sql0367)).length === 0);
  check('rechten.sql: GRANT для обох ролей mijnruimte_app та mijnruimte_system (0367)',
    sqlRechten.includes('0367')
    && /GRANT\s+SELECT,\s*INSERT,\s*UPDATE,\s*DELETE\s+ON[\s\S]*?app\.ai_automatisering_stromen,\s+app\.ai_automatisering_runs\s+TO\s+mijnruimte_app/i.test(sqlRechten)
    && /GRANT\s+SELECT,\s*INSERT,\s*UPDATE,\s*DELETE\s+ON[\s\S]*?app\.ai_automatisering_stromen,\s+app\.ai_automatisering_runs\s+TO\s+mijnruimte_system/i.test(sqlRechten));

  // 2) Чиста модель, валідатор DAG, виключення KRITIEKE_SOORTEN та заборонених scopes
  const modelBron = readFileSync(resolve('shared/werkstromen-model.ts'), 'utf8');
  check('shared/werkstromen-model.ts: без імпортів Node.js', !/node:|from 'fs'|from 'path'|from 'crypto'/.test(modelBron));

  for (const kritiek of WERKSTROOM_KRITIEKE_SOORTEN) {
    const r = schoneWerkstroom({
      slug: `test-${kritiek}`,
      titel: 'Заборонена дія',
      triggerSoort: 'huis.toestand',
      stappen: [{ id: 's1', actie: 'huis.niet_kritiek_opdracht', dienst: 'huis', args: { soort: kritiek } }],
    }, 'prive');
    check(`schoneWerkstroom відхиляє критичну можливість «${kritiek}»`, !r.ok && r.fout === 'WERKSTROOM_KRITIEK_NIET_TOEGESTAAN');
  }

  for (const scope of WERKSTROOM_VERBODEN_SCOPES) {
    const r = schoneWerkstroom({
      slug: `test-scope-${scope.replace(/\./g, '-')}`,
      titel: 'Заборонена область',
      triggerSoort: 'taak.aangemaakt',
      stappen: [{ id: 's1', actie: 'taken.taak_aanmaken', dienst: 'bord', scope, args: {} }],
    }, 'prive');
    check(`schoneWerkstroom відхиляє заборонену область «${scope}»`, !r.ok && r.fout === 'WERKSTROOM_SCOPE_VERBODEN');
  }

  const cyclusDag = valideerWerkstroomDag([
    { id: 'a', afhankelijkVan: ['b'] },
    { id: 'b', afhankelijkVan: ['a'] },
  ]);
  check('valideerWerkstroomDag виявляє цикл A <-> B (WERKSTROOM_LUS_GEWEIGERD)', !cyclusDag.ok && cyclusDag.fout === WERKSTROOM_LUS_GEWEIGERD_CODE);

  const zelfLus = schoneWerkstroom({
    slug: 'zelf-lus',
    titel: 'Самозапуск',
    triggerSoort: 'taak.aangemaakt',
    stappen: [{ id: 's1', actie: 'gebeurtenis.publiceren', dienst: 'ai', geeftGebeurtenis: 'taak.aangemaakt', args: {} }],
  }, 'prive');
  check('schoneWerkstroom блокує самозапуск тригера (WERKSTROOM_LUS_GEWEIGERD)', !zelfLus.ok && zelfLus.fout === WERKSTROOM_LUS_GEWEIGERD_CODE);

  const diepte5Check = controleerWerkstroomKeten({ diepte: 5, werkstroomId: 'wf-1', eerdereWerkstroomIdsInKeten: [] });
  check('controleerWerkstroomKeten блокує diepte >= 5', !diepte5Check.ok && diepte5Check.fout === WERKSTROOM_LUS_GEWEIGERD_CODE);

  const pingPongCheck = controleerWerkstroomKeten({ diepte: 2, werkstroomId: 'wf-a', eerdereWerkstroomIdsInKeten: ['wf-a', 'wf-b'] });
  check('controleerWerkstroomKeten блокує пінг-понг A -> B -> A у межах keten_id', !pingPongCheck.ok && pingPongCheck.fout === WERKSTROOM_LUS_GEWEIGERD_CODE);

  const geldigeSchoon = schoneWerkstroom({
    slug: 'mail-naar-taak',
    titel: 'Лист -> Завдання',
    triggerSoort: 'mail.ontvangen',
    triggerFilter: { categorie: 'werk' },
    voorwaarden: [{ veld: 'payload.prioriteit', operator: 'gelijk', waarde: 'hoog' }],
    stappen: [{ id: 's1', actie: 'taken.taak_aanmaken', dienst: 'bord', scope: 'tasks.write', args: { titel: 'Перевірити лист' } }],
  }, 'prive');
  check('schoneWerkstroom пропускає коректний потік', geldigeSchoon.ok);
  if (geldigeSchoon.ok) {
    const simOk = simuleerWerkstroom(geldigeSchoon.werkstroom, {
      gebeurtenisSoort: 'mail.ontvangen',
      payload: { categorie: 'werk', prioriteit: 'hoog' },
    });
    const simSkip = simuleerWerkstroom(geldigeSchoon.werkstroom, {
      gebeurtenisSoort: 'mail.ontvangen',
      payload: { categorie: 'werk', prioriteit: 'laag' },
    });
    check('simuleerWerkstroom правильно оцінює умови (dry-run)', simOk.zouUitvoeren === true && simSkip.zouUitvoeren === false);
  }

  // 3) Реєстри: прапорці, аудит-коди, мовна чистота
  nepBrowser('https://ai.tarasevych.com');
  const { activityTitle } = await import('../../src/connector-activiteit');
  const { default: WerkstromenBouwer } = await import('../../src/ai-ecosysteem/WerkstromenBouwer');
  const { default: AiEcosysteemPaneel } = await import('../../src/ai-ecosysteem/AiEcosysteemPaneel');

  check('VLAG_UITLEG містить ecosysteem-werkstromen-v1', Boolean(VLAG_UITLEG[ECOSYSTEEM_WERKSTROMEN_VLAG]));
  for (const code of [AUDIT_WERKSTROOM_OPGESLAGEN, AUDIT_WERKSTROOM_UITGEVOERD, AUDIT_WERKSTROOM_NOODSTOP, AUDIT_WERKSTROOM_GEWEIGERD]) {
    const actLabel = ACTIE_LABELS[code];
    const ukTitel = activityTitle({ id: '1', source: 'ai', kind: 'site', type: code, subject: '', status: 'done', createdAt: 0, finishedAt: 0 }, 'uk');
    const nlTitel = activityTitle({ id: '1', source: 'ai', kind: 'site', type: code, subject: '', status: 'done', createdAt: 0, finishedAt: 0 }, 'nl');
    const cat = MELDINGEN.find((m) => m.kanaal === 'activiteit' && m.soort === code);
    check(`Реєстр містить ${code} в ACTIE_LABELS, activityTitle та MELDINGEN`,
      Boolean(actLabel && cat && cat.titel[0] === ukTitel && cat.titel[1] === nlTitel));
    if (actLabel) {
      check(`Мовна чистота ${code}`, taalFouten(code, actLabel[0], actLabel[1]).length === 0);
    }
  }
  for (const opt of WERKSTROOM_TRIGGER_OPTIES) {
    check(`Мовна чистота тригера ${opt.id}`, taalFouten(`trigger:${opt.id}`, opt.uk, opt.nl).length === 0);
  }
  for (const act of WERKSTROOM_ACTIE_CATALOGUS) {
    check(`Мовна чистота дії ${act.actie}`, taalFouten(`actie:${act.actie}`, act.uk, act.nl).length === 0);
  }
  for (const [k, v] of Object.entries(WERKSTROOM_FOUT_TEKST)) {
    check(`Мовна чистота помилки ${k}`, taalFouten(`fout:${k}`, v.uk, v.nl).length === 0);
  }

  // 4) UI / SSR рендер у двох мовах та прихованість при вимкненому прапорці
  const paneelUitHtml = renderToStaticMarkup(
    createElement(AiEcosysteemPaneel, {
      modus: 'workflows',
      tr: (_uk, nl) => nl,
      band: null,
      hubUrl: (h) => h,
    }),
  );
  check('AiEcosysteemPaneel (modus=workflows) ховає WerkstromenBouwer коли прапорець вимкнено',
    !paneelUitHtml.includes('data-werkstromen-bouwer') && paneelUitHtml.length > 0);

  const bouwerUk = renderToStaticMarkup(createElement(WerkstromenBouwer, { tr: (uk) => uk, ruimte: 'prive' }));
  const bouwerNl = renderToStaticMarkup(createElement(WerkstromenBouwer, { tr: (_uk, nl) => nl, ruimte: 'technisch' }));
  check('WerkstromenBouwer рендериться в uk та nl із кнопкою noodstop і dry-run',
    bouwerUk.includes('data-werkstroom-noodstop="1"')
    && bouwerUk.includes('data-werkstroom-simuleer="1"')
    && bouwerUk.includes('Аварійний вимикач')
    && bouwerNl.includes('Noodstop (alles stilleggen)')
    && !/[ЁёЪъЫыЭэ]/.test(bouwerUk + bouwerNl));

  // 5) Пасивна звірка Плюща (Klimop Step 2, без змін робочої бази)
  const overzicht = klimopOverzicht();
  check('klimopOverzicht містить ecosysteemPariteit із 4 новими сутностями та productieOnaangetast=true',
    overzicht.productieOnaangetast === true
    && Boolean(overzicht.ecosysteemPariteit)
    && overzicht.ecosysteemPariteit?.modus === 'passief_alleen_lezen'
    && overzicht.ecosysteemPariteit?.productieDatabankGewijzigd === false
    && overzicht.ecosysteemPariteit?.entiteiten.length === KLIMOP_ECOSYSTEEM_ENTITEITEN.length);

  const pariteitAfwijk = klimopEcosysteemPassievePariteit({
    erfenis: {
      ecosysteem_koppelingen: [{ sleutelId: 'k1', inhoudSha256: 'a'.repeat(64), machtigingenSha256: 'b'.repeat(64) }],
    },
    klimop: {
      ecosysteem_koppelingen: [{ sleutelId: 'k1', inhoudSha256: 'c'.repeat(64), machtigingenSha256: 'b'.repeat(64) }],
    },
  });
  check('klimopEcosysteemPassievePariteit виявляє розбіжність без зміни бази даних',
    pariteitAfwijk.alleGelijk === false && pariteitAfwijk.productieDatabankGewijzigd === false);

  // 6) Перевірка з PostgreSQL 18.6 (RLS, Lade, noodstop, цикли, зворотна сумісність)
  if (process.env.DATABASE_URL) {
    const sys = getPool('systeem');
    const appPool = getPool('app');
    const bestaandeEig = (await sys.query(`SELECT id FROM app.records WHERE tbl='users' AND data->>'role'='owner' LIMIT 1`)).rows[0];
    const u1 = bestaandeEig ? String(bestaandeEig.id) : `wf-u1-${randomUUID()}`;
    const u1Aangemaakt = !bestaandeEig;
    const u2 = `wf-u2-${randomUUID()}`;
    try {
      // Перевіряємо в БД: прапорець стандартно false, FORCE RLS увімкнений
      const vlagRij = (await sys.query(
        `SELECT aan, standaard FROM app.feature_flags WHERE sleutel = $1`,
        [ECOSYSTEEM_WERKSTROMEN_VLAG],
      )).rows[0] as { aan: boolean; standaard: boolean } | undefined;
      check('PG18: прапорець ecosysteem-werkstromen-v1 стандартно вимкнений (aan=false, standaard=false)',
        vlagRij?.aan === false && vlagRij?.standaard === false);

      const rlsRijen = (await sys.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
        `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'app' AND c.relname IN ('ai_automatisering_stromen', 'ai_automatisering_runs')`,
      )).rows;
      check('PG18: обидві таблиці мають ENABLE + FORCE RLS',
        rlsRijen.length === 2 && rlsRijen.every((r) => r.relrowsecurity && r.relforcerowsecurity));

      if (u1Aangemaakt) {
        await sys.query(
          `INSERT INTO app.records (tbl, id, data)
           VALUES ('users', $1, $2::jsonb) ON CONFLICT (tbl, id) DO NOTHING`,
          [u1, JSON.stringify({ email: `${u1}@example.com`, name: u1, status: 'approved', role: 'owner' })],
        );
      }
      await sys.query(
        `INSERT INTO app.records (tbl, id, data)
         VALUES ('users', $1, $2::jsonb) ON CONFLICT (tbl, id) DO NOTHING`,
        [u2, JSON.stringify({ email: `${u2}@example.com`, name: u2, status: 'approved', role: 'user' })],
      );

      // Зачинена поведінка при вимкненому прапорці на маршрутах + зворотна сумісність agenten-systeem
      zetEcosysteemWerkstromenVlagVoorTest(() => false);
      const uitRoutes = ecosysteemWerkstromenRoutes(nepSessie(u1) as never);
      const rUit = await roepRoute(uitRoutes, 'POST /api/owner/ai/werkstromen/lijst', { tabContext: 'prive' });
      check('PG18: маршрути werkstromen повертають 404 VLAG_UIT коли прапорець вимкнений', rUit.status === 404 && rUit.data.error === 'VLAG_UIT');

      // Зворотна сумісність agenten-systeem.ts коли прапорець вимкнений
      const legacySjabloon = AUTOMATISERING_SJABLONEN[0];
      const legacySave = await bewaarAutomatiseringStroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'legacy-auto',
        titel: 'Стара автоматизація',
        doel: 'Перевірка сумісності',
        agentSlug: 'claude',
        sjabloonId: legacySjabloon?.id,
      });
      const legacyOverzicht = await leesAutomatiseringOverzicht({ userId: u1, ruimte: 'prive' });
      check('PG18: зворотна сумісність backend/agenten-systeem.ts збережена при вимкненому прапорці',
        legacySave.ok === true && legacyOverzicht.stromen.some((s) => s.slug === 'legacy-auto'),
        JSON.stringify(legacySave));

      // Увімкнення прапорця у тесті
      zetEcosysteemWerkstromenVlagVoorTest((uid) => uid === u1 || uid === u2);
      const aanRoutes1 = ecosysteemWerkstromenRoutes(nepSessie(u1) as never);

      // Збереження потоків у prive (u1), technisch (u1) та prive (u2) — ізоляція Lade
      const sU1Prive = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'wf-u1-prive',
        titel: 'Потік U1 Приватний',
        triggerSoort: 'taak.aangemaakt',
        stappen: [{ id: 's1', actie: 'melding.sturen', dienst: 'ai', args: { bericht: 'Привіт' } }],
      });
      const sU1Tech = await bewaarWerkstroom({ userId: u1, ruimte: 'technisch' }, {
        slug: 'wf-u1-tech',
        titel: 'Потік U1 Технічний',
        triggerSoort: 'taak.aangemaakt',
        stappen: [{ id: 's1', actie: 'melding.sturen', dienst: 'ai', args: { bericht: 'Технічний' } }],
      });
      const sU2Prive = await bewaarWerkstroom({ userId: u2, ruimte: 'prive' }, {
        slug: 'wf-u2-prive',
        titel: 'Потік U2 Приватний',
        triggerSoort: 'taak.aangemaakt',
        stappen: [{ id: 's1', actie: 'melding.sturen', dienst: 'ai', args: { bericht: 'Чужий' } }],
      });
      check('PG18: збереження потоків у трьох різних Lade пройшло успішно',
        sU1Prive.ok && sU1Tech.ok && sU2Prive.ok);

      if (appRolActief()) {
        const zonderContext = await appPool.query(`SELECT id FROM app.ai_automatisering_stromen`);
        check('PG18: fail-closed FORCE RLS без app.user_id/app.ruimte повертає 0 рядків для mijnruimte_app',
          zonderContext.rows.length === 0);
      }

      const lijstU1Prive = await lijstWerkstromen({ userId: u1, ruimte: 'prive' });
      const lijstU1Tech = await lijstWerkstromen({ userId: u1, ruimte: 'technisch' });
      check('PG18: ізоляція Lade — u1/prive бачить лише свій потік (не u1/technisch і не u2/prive)',
        lijstU1Prive.some((s) => s.slug === 'wf-u1-prive')
        && !lijstU1Prive.some((s) => s.slug === 'wf-u1-tech' || s.slug === 'wf-u2-prive')
        && lijstU1Tech.some((s) => s.slug === 'wf-u1-tech')
        && !lijstU1Tech.some((s) => s.slug === 'wf-u1-prive' || s.slug === 'wf-u2-prive'));

      // Перевірка миттєвого noodstop у межах u1/prive (не чіпає u1/technisch і u2/prive!)
      const stopRes = await roepRoute(aanRoutes1, 'POST /api/owner/ai/werkstromen/noodstop', { tabContext: 'prive', reden: 'test_noodstop' });
      const naStopU1Prive = await lijstWerkstromen({ userId: u1, ruimte: 'prive' });
      const naStopU1Tech = await lijstWerkstromen({ userId: u1, ruimte: 'technisch' });
      const naStopU2Prive = await lijstWerkstromen({ userId: u2, ruimte: 'prive' });
      check('PG18: POST /noodstop миттєво зупиняє потоки лише в поточному Lade',
        stopRes.status === 200
        && naStopU1Prive.find((s) => s.slug === 'wf-u1-prive')?.noodstop === true
        && naStopU1Prive.find((s) => s.slug === 'wf-u1-prive')?.status === 'gepauzeerd'
        && naStopU1Tech.find((s) => s.slug === 'wf-u1-tech')?.noodstop === false
        && naStopU1Tech.find((s) => s.slug === 'wf-u1-tech')?.status === 'actief'
        && naStopU2Prive.find((s) => s.slug === 'wf-u2-prive')?.noodstop === false
        && naStopU2Prive.find((s) => s.slug === 'wf-u2-prive')?.status === 'actief');

      if (sU1Prive.ok && sU1Prive.werkstroom.id) {
        const geblokkeerdNaStop = await roepRoute(aanRoutes1, 'POST /api/owner/ai/werkstromen/uitvoeren', {
          id: sU1Prive.werkstroom.id,
        });
        check('PG18: запуск після noodstop відхиляється з WERKSTROOM_NOODSTOP_ACTIEF',
          geblokkeerdNaStop.status === 409 && geblokkeerdNaStop.data.error === WERKSTROOM_NOODSTOP_ACTIEF_CODE);
      }

      // Перевірка передплатника подій: A -> B (diepte+1) та блокування пінг-понгу й diepte >= 5
      const wfA = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'keten-a',
        titel: 'Ланцюг A',
        triggerSoort: 'keten.stap_a',
        stappen: [{ id: 's1', actie: 'gebeurtenis.publiceren', dienst: 'ai', geeftGebeurtenis: 'keten.stap_b', args: {} }],
      });
      const wfB = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'keten-b',
        titel: 'Ланцюг B',
        triggerSoort: 'keten.stap_b',
        stappen: [{ id: 's1', actie: 'gebeurtenis.publiceren', dienst: 'ai', geeftGebeurtenis: 'keten.stap_a', args: {} }],
      });
      check('PG18: потоки A і B збережено', wfA.ok && wfB.ok);

      const ketenId = randomUUID();
      await inLade({ userId: u1, ruimte: 'prive' }, async (q) => {
        await publiceerGebeurtenis(q, {
          userId: u1,
          ruimte: 'prive',
          gebeurtenisSoort: 'keten.stap_a',
          bronDienst: 'bord',
          payload: { bron: 'test' },
          ketenId,
          diepte: 0,
        });
      });

      // Тік 1: A споживає подію diepte=0 та публікує keten.stap_b (diepte=1)
      const tik1 = await verwerkWerkstromenCronBatch({ vlagCheck: async (uid) => uid === u1 });
      // Тік 2: B споживає keten.stap_b (diepte=1) та публікує keten.stap_a (diepte=2)
      const tik2 = await verwerkWerkstromenCronBatch({ vlagCheck: async (uid) => uid === u1 });
      // Тік 3: A намагається виконатись вдруге у тому ж keten_id -> ПІНГ-ПОНГ БЛОКУЄТЬСЯ (WERKSTROOM_LUS_GEWEIGERD)!
      const tik3 = await verwerkWerkstromenCronBatch({ vlagCheck: async (uid) => uid === u1 });

      const runsNaKeten = await lijstWerkstroomRuns({ userId: u1, ruimte: 'prive' }, { limiet: 20 });
      check('PG18: передплатник подій передає diepte + 1 і блокує пінг-понг A -> B -> A через WERKSTROOM_LUS_GEWEIGERD',
        tik1.uitgevoerd >= 1 && tik2.uitgevoerd >= 1 && tik3.geweigerd >= 1
        && runsNaKeten.some((r) => r.ketenId === ketenId && r.diepte === 2 && r.foutCode === WERKSTROOM_LUS_GEWEIGERD_CODE));

      // Перевірка diepte >= 5
      if (wfA.ok) {
        const teDiepUit = await inLade({ userId: u1, ruimte: 'prive' }, (q) =>
          verwerkWerkstroomGebeurtenis(q, { userId: u1, ruimte: 'prive' }, wfA.werkstroom, {
            gebeurtenisSoort: 'keten.stap_a',
            diepte: 5,
          }),
        );
        check('PG18: виконання з diepte >= 5 негайно відхиляється (WERKSTROOM_LUS_GEWEIGERD)',
          !teDiepUit.ok && teDiepUit.foutCode === WERKSTROOM_LUS_GEWEIGERD_CODE);
      }

      // Перевірка max_per_uur
      const wfTempo = await bewaarWerkstroom({ userId: u1, ruimte: 'prive' }, {
        slug: 'tempo-limiet',
        titel: 'Тест обмеження частоти',
        triggerSoort: 'tempo.test',
        maxPerUur: 1,
        stappen: [{ id: 's1', actie: 'melding.sturen', dienst: 'ai', args: { bericht: 'ok' } }],
      });
      if (wfTempo.ok) {
        const e1 = await inLade({ userId: u1, ruimte: 'prive' }, (q) =>
          verwerkWerkstroomGebeurtenis(q, { userId: u1, ruimte: 'prive' }, wfTempo.werkstroom, { gebeurtenisSoort: 'tempo.test' }),
        );
        const e2 = await inLade({ userId: u1, ruimte: 'prive' }, (q) =>
          verwerkWerkstroomGebeurtenis(q, { userId: u1, ruimte: 'prive' }, wfTempo.werkstroom, { gebeurtenisSoort: 'tempo.test' }),
        );
        check('PG18: max_per_uur=1 дозволяє 1-й запуск і зупиняє 2-й із WERKSTROOM_TEMPO_LIMIET',
          e1.ok === true && e2.ok === false && e2.foutCode === WERKSTROOM_TEMPO_LIMIET_CODE);
      }
    } finally {
      zetEcosysteemWerkstromenVlagVoorTest(null);
      await sys.query(
        `DELETE FROM app.ai_automatisering_runs WHERE user_id = $2 OR (user_id = $1 AND stroom_id IN (SELECT id FROM app.ai_automatisering_stromen WHERE slug IN ('wf-u1-prive','wf-u1-tech','keten-a','keten-b','tempo-limiet','legacy-auto')))`,
        [u1, u2],
      ).catch(() => undefined);
      await sys.query(
        `DELETE FROM app.ai_automatisering_stromen WHERE user_id = $2 OR (user_id = $1 AND slug IN ('wf-u1-prive','wf-u1-tech','keten-a','keten-b','tempo-limiet','legacy-auto'))`,
        [u1, u2],
      ).catch(() => undefined);
      await sys.query(`DELETE FROM app.ecosysteem_gebeurtenissen WHERE user_id = $2 OR (user_id = $1 AND gebeurtenis_soort LIKE 'keten.%')`, [u1, u2]).catch(() => undefined);
      await sys.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [u2]).catch(() => undefined);
      if (u1Aangemaakt) {
        await sys.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [u1]).catch(() => undefined);
      }
      await closePool();
    }
  }

  return einde();
}
