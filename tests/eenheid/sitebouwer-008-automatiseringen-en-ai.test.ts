// SITEBOUWER-008 (Трек 6: SB-VNEXT-55, SB-VNEXT-56, SB-VNEXT-66) —
// комплексна перевірка DAG-автоматизацій, SSRF-захисту, HMAC-вебхуків, мостів екосистеми,
// ШІ-помічника рівня `Aria` (5 швидких дій, RFC 6902 Undo/Redo, Ollama 0 €, Sleutelkluis BYOK) та статичних правил.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  AUTOMATISERING_ACTIE_SOORTEN,
  AUTOMATISERING_SJABLONEN,
  KNOOP_SOORTEN,
  MAX_AUTOMATISERING_DIEPTE,
  TRIGGER_SOORTEN,
  VOORWAARDE_OPERATOREN,
  evalueerVoorwaarde,
  maakAutomatiseringVanSjabloon,
  valideerAutomatiseringDag,
  type AutomatiseringKnoop,
  type AutomatiseringRand,
} from '../../shared/sitebouwer-automatiseringen';
import {
  ARIA_ACTIE_SOORTEN,
  ARIA_SNELACTIES,
  aiVoorstelNaarJsonPatches,
  pasAiVoorstelToe,
  synthetiseerOfflineAiVoorstel,
} from '../../shared/sitebouwer-ai-wijziging';
import {
  TransactieGeschiedenis,
  pasJsonPatchesToe,
} from '../../shared/sitebouwer-transacties';
import { BRAND_KITS, bouwStartSiteDocument, themaVoor } from '../../shared/sitebouwer-sjablonen';
import { valideerPagina, type SitePagina, type SiteThemaTokens } from '../../shared/sitebouwer-model';
import {
  behandelPubliekeAutomatiseringWebhook,
  controleerVeiligeWebhookUrl,
  createSiteBouwerAutomatiseringRoutes,
  geheugenSiteBouwerAutomatiseringOpslag,
  maakPgSiteBouwerAutomatiseringOpslag,
  signeerAutomatiseringWebhook,
  verifieerAutomatiseringWebhook,
  voerAutomatiseringUit,
} from '../../backend/sitebouwer-automatiseringen-routes';
import { genereerSiteAiVoorstel } from '../../backend/sitebouwer-ai';
import { werkWerkbladBlokViaAutomatiseringBij } from '../../backend/sitebouwer-werkblad-brug';
import type { DienstRij } from '../../backend/ai-dienst-motoren';
import type { Lade } from '../../shared/ruimte-scheiding';

const WORTEL = process.cwd();
const RU_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const parseJson = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

function controleerGeenDubbelJsonb(sql: string, params: unknown[]) {
  const matches = [...sql.matchAll(/\$(\d+)::jsonb/gi)];
  for (const m of matches) {
    const idx = Number(m[1]) - 1;
    const raw = params[idx];
    if (typeof raw !== 'string') {
      throw new Error(`$${m[1]}::jsonb очікує JSON-текст`);
    }
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error(`Виявлено подвійне кодування JSON у $${m[1]}::jsonb`);
    }
  }
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-automatiseringen-en-ai');

  // 1. Довідники, 6 шаблонів, валідатор ациклічності DAG і глибина 25
  const alleSjablonenGeldig = AUTOMATISERING_SJABLONEN.length === 6
    && AUTOMATISERING_SJABLONEN.every((sj) =>
      Boolean(sj.id && sj.naam.uk && sj.naam.nl && sj.beschrijving.uk && sj.beschrijving.nl)
      && valideerAutomatiseringDag(sj.knopen, sj.randen).ok);

  const vanSjabloonNl = maakAutomatiseringVanSjabloon(AUTOMATISERING_SJABLONEN[0].id, 'site-1', 'nl');

  // Цикл A -> B -> C -> A
  const cyclusKnopen: AutomatiseringKnoop[] = [
    { id: 't', soort: 'trigger', triggerSoort: 'formulier_inzending' },
    { id: 'a', soort: 'actie', actieSoort: 'melding_sturen' },
    { id: 'b', soort: 'actie', actieSoort: 'taak_aanmaken' },
  ];
  const cyclusRanden: AutomatiseringRand[] = [
    { id: 'r1', vanKnoopId: 't', naarKnoopId: 'a' },
    { id: 'r2', vanKnoopId: 'a', naarKnoopId: 'b' },
    { id: 'r3', vanKnoopId: 'b', naarKnoopId: 'a' },
  ];
  const cyclusRes = valideerAutomatiseringDag(cyclusKnopen, cyclusRanden);
  const zelfLusRes = valideerAutomatiseringDag(
    cyclusKnopen,
    [{ id: 'r-zelf', vanKnoopId: 'a', naarKnoopId: 'a' }],
  );

  // Ланцюжок глибиною 25 (дозволено) та 26 (відхилено)
  const bouwKeten = (lengte: number) => {
    const knopen: AutomatiseringKnoop[] = [{ id: 'k-0', soort: 'trigger', triggerSoort: 'tijdschema' }];
    const randen: AutomatiseringRand[] = [];
    for (let i = 1; i < lengte; i += 1) {
      knopen.push({ id: `k-${i}`, soort: 'actie', actieSoort: 'melding_sturen' });
      randen.push({ id: `e-${i}`, vanKnoopId: `k-${i - 1}`, naarKnoopId: `k-${i}` });
    }
    return valideerAutomatiseringDag(knopen, randen);
  };
  const diepte25 = bouwKeten(MAX_AUTOMATISERING_DIEPTE);
  const diepte26 = bouwKeten(MAX_AUTOMATISERING_DIEPTE + 1);

  check(
    'shared/sitebouwer-automatiseringen має 7 тригерів, 4 вузли, 8 дій, 6 операторів та 6 валідних шаблонів',
    TRIGGER_SOORTEN.length === 7
      && KNOOP_SOORTEN.length === 4
      && AUTOMATISERING_ACTIE_SOORTEN.length === 8
      && VOORWAARDE_OPERATOREN.length === 6
      && alleSjablonenGeldig
      && Boolean(vanSjabloonNl && vanSjabloonNl.knopen.length >= 3),
  );

  check(
    'valideerAutomatiseringDag відхиляє цикли, самопетлі та глибину > 25 вузлів',
    !cyclusRes.ok
      && cyclusRes.fouten.some((f) => f.startsWith('DAG_CYCLUS_GEDETECTEERD'))
      && !zelfLusRes.ok
      && zelfLusRes.fouten.some((f) => f.startsWith('DAG_CYCLUS_GEDETECTEERD'))
      && diepte25.ok
      && diepte25.maxDiepte === 25
      && !diepte26.ok
      && diepte26.fouten.some((f) => f.startsWith('DAG_MAX_DIEPTE_OVERSCHREDEN')),
  );

  // 2. Чистий обчислювач умов (eq, neq, contains, gt, lt, exists)
  const condCtx = {
    contact: { email: 'anna@example.com', naam: 'Анна', tags: ['vip', 'web'] },
    bedrag: 250,
    status: 'nieuw',
  };
  check(
    'evalueerVoorwaarde коректно обробляє всі 6 операторів і блокує __proto__',
    evalueerVoorwaarde({ veld: 'status', operator: 'eq', waarde: 'nieuw' }, condCtx) === true
      && evalueerVoorwaarde({ veld: 'status', operator: 'neq', waarde: 'spam' }, condCtx) === true
      && evalueerVoorwaarde({ veld: 'contact.email', operator: 'contains', waarde: '@example.com' }, condCtx) === true
      && evalueerVoorwaarde({ veld: 'bedrag', operator: 'gt', waarde: 100 }, condCtx) === true
      && evalueerVoorwaarde({ veld: 'bedrag', operator: 'lt', waarde: 300 }, condCtx) === true
      && evalueerVoorwaarde({ veld: 'contact.naam', operator: 'exists' }, condCtx) === true
      && evalueerVoorwaarde({ veld: 'contact.telefoon', operator: 'exists' }, condCtx) === false
      && evalueerVoorwaarde({ veld: '__proto__.polluted', operator: 'exists' }, condCtx) === false,
  );

  // 3. Жорсткий захист від SSRF (controleerVeiligeWebhookUrl)
  const onveiligeUrls = [
    'http://hooks.example.com/hook',
    'https://localhost/hook',
    'https://api.localhost/hook',
    'https://printer.local/hook',
    'https://service.internal/hook',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://127.0.0.1/hook',
    'https://127.2.3.4/hook',
    'https://10.20.30.40/hook',
    'https://172.16.0.1/hook',
    'https://172.31.255.10/hook',
    'https://192.168.1.55/hook',
    'https://169.254.169.254/latest/meta-data/',
    'https://0.0.0.0/hook',
    'https://[::1]/hook',
    'https://[fc00::1]/hook',
    'https://[fd12:3456:789a::1]/hook',
    'https://[fe80::1]/hook',
    'https://[::ffff:127.0.0.1]/hook',
    'https://[::ffff:169.254.169.254]/hook',
    'https://2130706433/hook',
    'https://0x7f000001/hook',
    'https://user:secret@hooks.example.com/hook',
  ];
  const alleOnveiligeGeblokkeerd = onveiligeUrls.every((u) => !controleerVeiligeWebhookUrl(u).ok);
  const veiligeHttpsOk = controleerVeiligeWebhookUrl('https://hooks.example.com/v1/sitebouwer').ok;
  const testHttpToegestaan = controleerVeiligeWebhookUrl('http://127.0.0.1:4199/webhook', {
    staLokaalTestHttpToe: true,
    toegestaneTestUrls: ['http://127.0.0.1:4199/webhook'],
  }).ok;
  const testHttpAnderDoelGeblokkeerd = !controleerVeiligeWebhookUrl('http://169.254.169.254/latest', {
    staLokaalTestHttpToe: true,
    toegestaneTestUrls: ['http://127.0.0.1:4199/webhook'],
  }).ok;

  check(
    'controleerVeiligeWebhookUrl приймає лише https:// та блокує localhost, .local, .internal, приватні/metadata IPv4/IPv6',
    alleOnveiligeGeblokkeerd && veiligeHttpsOk && testHttpToegestaan && testHttpAnderDoelGeblokkeerd,
  );

  // 4. Сховище в пам’яті, PostgreSQL FORCE RLS + jsonbTekst та маршрути автоматизацій
  const opslag = geheugenSiteBouwerAutomatiseringOpslag();
  const ladeA: Lade = { userId: 'u-aut-a', ruimte: 'prive' };
  const ladeATech: Lade = { userId: 'u-aut-a', ruimte: 'technisch' };
  const ladeB: Lade = { userId: 'u-aut-b', ruimte: 'prive' };
  const siteId = randomUUID();

  let ssrfBijOpslagGeweigerd = false;
  try {
    await opslag.slaAutomatiseringOp(ladeA, {
      siteId,
      naam: 'Небезпечний вебхук',
      triggerSoort: 'formulier_inzending',
      knopen: [
        { id: 't1', soort: 'trigger', triggerSoort: 'formulier_inzending' },
        { id: 'w1', soort: 'actie', actieSoort: 'uitgaande_webhook', config: { url: 'https://169.254.169.254/steal' } },
      ],
      randen: [{ id: 'e1', vanKnoopId: 't1', naarKnoopId: 'w1' }],
    });
  } catch {
    ssrfBijOpslagGeweigerd = true;
  }

  const sqlSporen: Array<{ sql: string; params: unknown[] }> = [];
  const pgMock = maakPgSiteBouwerAutomatiseringOpslag({
    metLadeFn: async (l, fn) => {
      const q = async (sql: string, params: unknown[] = []) => {
        sqlSporen.push({ sql, params });
        controleerGeenDubbelJsonb(sql, params);
        if (/INSERT INTO app\.sitebouwer_automatiseringen/i.test(sql)) {
          return {
            rows: [{
              id: randomUUID(),
              site_id: params[2],
              naam: params[3],
              actief: params[4],
              trigger_soort: params[5],
              trigger_config_json: JSON.parse(String(params[6])),
              knopen_json: JSON.parse(String(params[7])),
              randen_json: JSON.parse(String(params[8])),
              versie: 1,
              uitvoeringen_teller: 0,
              aangemaakt_op: new Date().toISOString(),
              bijgewerkt_op: new Date().toISOString(),
            }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      };
      await q("SELECT set_config('app.ruimte', $1, true)", [l.ruimte]);
      return fn(q);
    },
  });
  const pgOpgeslagen = await pgMock.slaAutomatiseringOp(ladeA, {
    siteId,
    naam: 'PG перевірка',
    triggerSoort: 'formulier_inzending',
    knopen: [
      { id: 't1', soort: 'trigger', triggerSoort: 'formulier_inzending' },
      { id: 'a1', soort: 'actie', actieSoort: 'melding_sturen', config: { titel: 'Тест' } },
    ],
    randen: [{ id: 'e1', vanKnoopId: 't1', naarKnoopId: 'a1' }],
  });

  // Виконання повного графа з усіма 8 типами дій і розгалуженням умов
  const uitgevoerdeActies: string[] = [];
  let ontvangenHmac = '';
  let ontvangenBody = '';
  const alleActiesKnopen: AutomatiseringKnoop[] = [
    { id: 'k-trig', soort: 'trigger', triggerSoort: 'formulier_inzending', titel: 'Тригер' },
    { id: 'k-cond', soort: 'voorwaarde', voorwaarde: { veld: 'contact.email', operator: 'exists' }, titel: 'Є пошта' },
    { id: 'k-delay', soort: 'vertraging', vertragingSec: 1, titel: 'Затримка' },
    { id: 'k-crm', soort: 'actie', actieSoort: 'crm_contact_opslaan', config: { naam: '{{contact.naam}}', email: '{{contact.email}}' } },
    { id: 'k-mail', soort: 'actie', actieSoort: 'mail_versturen', config: { aan: '{{contact.email}}', onderwerp: 'Привіт' } },
    { id: 'k-agenda', soort: 'actie', actieSoort: 'agenda_boeking', config: { titel: 'Дзвінок із {{contact.naam}}', duurMin: 30 } },
    { id: 'k-taak', soort: 'actie', actieSoort: 'taak_aanmaken', config: { titel: 'Перевірити {{contact.naam}}' } },
    { id: 'k-meld', soort: 'actie', actieSoort: 'melding_sturen', config: { titel: 'Новий контакт', bericht: '{{contact.email}}' } },
    { id: 'k-wb', soort: 'actie', actieSoort: 'werkblad_blok_bijwerken', config: { blokId: 'sb-test', titel: 'Лід {{contact.naam}}' } },
    { id: 'k-cms', soort: 'actie', actieSoort: 'cms_item_bijwerken', config: { collectieSleutel: 'leads', status: 'gepubliceerd' } },
    { id: 'k-hook', soort: 'actie', actieSoort: 'uitgaande_webhook', config: { url: 'https://hooks.example.com/crm-sync', geheim: 'out-secret-1' } },
    { id: 'k-nee', soort: 'actie', actieSoort: 'melding_sturen', config: { titel: 'Без пошти' } },
  ];
  const alleActiesRanden: AutomatiseringRand[] = [
    { id: 'r1', vanKnoopId: 'k-trig', naarKnoopId: 'k-cond', tak: 'altijd' },
    { id: 'r2', vanKnoopId: 'k-cond', naarKnoopId: 'k-delay', tak: 'ja' },
    { id: 'r3', vanKnoopId: 'k-delay', naarKnoopId: 'k-crm', tak: 'altijd' },
    { id: 'r4', vanKnoopId: 'k-crm', naarKnoopId: 'k-mail', tak: 'altijd' },
    { id: 'r5', vanKnoopId: 'k-mail', naarKnoopId: 'k-agenda', tak: 'altijd' },
    { id: 'r6', vanKnoopId: 'k-agenda', naarKnoopId: 'k-taak', tak: 'altijd' },
    { id: 'r7', vanKnoopId: 'k-taak', naarKnoopId: 'k-meld', tak: 'altijd' },
    { id: 'r8', vanKnoopId: 'k-meld', naarKnoopId: 'k-wb', tak: 'altijd' },
    { id: 'r9', vanKnoopId: 'k-wb', naarKnoopId: 'k-cms', tak: 'altijd' },
    { id: 'r10', vanKnoopId: 'k-cms', naarKnoopId: 'k-hook', tak: 'altijd' },
    { id: 'r11', vanKnoopId: 'k-cond', naarKnoopId: 'k-nee', tak: 'nee' },
  ];

  const autMetAlleActies = await opslag.slaAutomatiseringOp(ladeA, {
    siteId,
    naam: 'Повний міст екосистеми',
    triggerSoort: 'formulier_inzending',
    knopen: alleActiesKnopen,
    randen: alleActiesRanden,
  });

  const runAlle = await voerAutomatiseringUit(
    {
      lade: ladeA,
      automatisering: autMetAlleActies,
      gebeurtenis: 'formulier_inzending',
      payload: { contact: { naam: 'Тарас', email: 'taras@example.com' } },
      testModus: false,
    },
    {
      opslag,
      slaapFn: async () => undefined,
      crmContactOpslaanFn: async (x) => { uitgevoerdeActies.push(`crm:${x.naam}`); return { id: 'c1' }; },
      mailVersturenFn: async (x) => { uitgevoerdeActies.push(`mail:${x.aan}`); return { ok: true }; },
      agendaBoekingFn: async (x) => { uitgevoerdeActies.push(`agenda:${x.titel}`); return { ok: true }; },
      taakAanmakenFn: async (x) => { uitgevoerdeActies.push(`taak:${x.titel}`); return { ok: true }; },
      meldingSturenFn: async (x) => { uitgevoerdeActies.push(`meld:${x.titel}`); return { ok: true }; },
      werkbladBlokBijwerkenFn: async (x) => {
        const wbRes = await werkWerkbladBlokViaAutomatiseringBij({ lade: x.lade, blokId: x.blokId, titel: x.titel });
        if (wbRes.ok === false || !('blok' in wbRes)) throw new Error('code' in wbRes ? wbRes.code : 'WERKBLAD_FOUT');
        uitgevoerdeActies.push(`werkblad:${wbRes.blok.wortel.id}`);
        return { blokId: wbRes.blok.wortel.id };
      },
      cmsItemBijwerkenFn: async (x) => { uitgevoerdeActies.push(`cms:${x.collectieSleutel}`); return { ok: true }; },
      webhookFetchFn: async (_url, init) => {
        ontvangenHmac = init.headers['X-MijnRuimte-Signature'] || '';
        ontvangenBody = init.body;
        uitgevoerdeActies.push('webhook:ok');
        return { ok: true, status: 200 };
      },
    },
  );
  const hmacUitCheck = verifieerAutomatiseringWebhook('out-secret-1', ontvangenHmac, ontvangenBody);

  check(
    'виконавець DAG підтримує галуження умов, всі 8 мостів екосистеми та підписаний HMAC-SHA256 вебхук',
    ssrfBijOpslagGeweigerd
      && Boolean(pgOpgeslagen.id)
      && sqlSporen.some((s) => s.sql.includes("set_config('app.ruimte'"))
      && runAlle.status === 'geslaagd'
      && uitgevoerdeActies.length === 8
      && !runAlle.stappenLog.some((s) => s.knoopId === 'k-nee')
      && hmacUitCheck.ok,
  );

  // 5. Маршрути автоматизацій: прапорець VLAG_UIT, ізоляція (userId, ruimte), симуляція та вхідний підписаний вебхук
  let vlag = false;
  const auditLogs: string[] = [];
  const routes = createSiteBouwerAutomatiseringRoutes({
    requireSession: async () => ({ user: { id: ladeA.userId, email: 'a@example.com', role: 'owner' } }),
    vlagAan: async () => vlag,
    opslag,
    ladeFn: async (uid) => ({ userId: uid, ruimte: 'prive' }),
    auditFn: (async (g: { action: string }) => {
      auditLogs.push(g.action);
      return { id: '1', seq: 1, hash: 'h' };
    }) as never,
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 100, retryAfter: 0 }),
    slaapFn: async () => undefined,
  });

  const overzichtH = routes['POST /api/owner/sitebouwer/automatiseringen/overzicht'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const opslaanH = routes['POST /api/owner/sitebouwer/automatiseringen/opslaan'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const testH = routes['POST /api/owner/sitebouwer/automatiseringen/test-uitvoeren'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const runsH = routes['POST /api/owner/sitebouwer/automatiseringen/runs'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const verwijderH = routes['POST /api/owner/sitebouwer/automatiseringen/verwijderen'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const inWebhookH = routes['POST /api/vitrine/webhook/:siteId/:autId'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown; params?: Record<string, string> }) => Promise<{ statusCode: number; body: string }>;

  const resUit = await overzichtH({ event: {}, body: { siteId } });
  vlag = true;
  const resOpslaanIn = await opslaanH({
    event: {},
    body: {
      siteId,
      naam: 'Вхідний потік',
      triggerSoort: 'inkomende_webhook',
      triggerConfig: { geheim: 'in-geheim-99' },
      knopen: [
        { id: 't-in', soort: 'trigger', triggerSoort: 'inkomende_webhook' },
        { id: 'a-in', soort: 'actie', actieSoort: 'melding_sturen', config: { titel: 'Вхідний: {{naam}}' } },
      ],
      randen: [{ id: 'e-in', vanKnoopId: 't-in', naarKnoopId: 'a-in' }],
    },
  });
  const opgeslagenIn = (parseJson(resOpslaanIn.body) as { ok: boolean; automatisering: { id: string } }).automatisering;

  const resTest = await testH({
    event: {},
    body: { siteId, automatiseringId: opgeslagenIn.id, payload: { naam: 'Демо' } },
  });
  const resRuns = await runsH({ event: {}, body: { siteId, automatiseringId: opgeslagenIn.id } });

  const webhookPayload = { naam: 'Зовнішня система', orderId: 77 };
  const webhookRaw = JSON.stringify(webhookPayload);
  const geldigSig = signeerAutomatiseringWebhook('in-geheim-99', Math.floor(Date.now() / 1000), webhookRaw);

  const resSigMis = await inWebhookH({
    event: { headers: {}, body: webhookRaw },
    body: webhookPayload,
    params: { siteId, autId: opgeslagenIn.id },
  });
  const resSigFout = await inWebhookH({
    event: { headers: { 'X-MijnRuimte-Signature': 't=1700000000,v1=' + '0'.repeat(64) }, body: webhookRaw },
    body: webhookPayload,
    params: { siteId, autId: opgeslagenIn.id },
  });
  const resSigOk = await inWebhookH({
    event: { headers: { 'X-MijnRuimte-Signature': geldigSig }, body: webhookRaw },
    body: webhookPayload,
    params: { siteId, autId: opgeslagenIn.id },
  });

  // Ізоляція (userId, ruimte)
  const lijstTech = await opslag.lijstAutomatiseringen(ladeATech, siteId);
  const lijstB = await opslag.lijstAutomatiseringen(ladeB, siteId);
  const resVerwijder = await verwijderH({ event: {}, body: { siteId, automatiseringId: opgeslagenIn.id } });

  check(
    'маршрути автоматизацій блокують 403 VLAG_UIT, ізолюють (userId, ruimte) і перевіряють підпис вхідного вебхука',
    resUit.statusCode === 403
      && parseJson(resUit.body).error === 'VLAG_UIT'
      && resOpslaanIn.statusCode === 200
      && resTest.statusCode === 200
      && resRuns.statusCode === 200
      && ((parseJson(resRuns.body).runs as unknown[])?.length ?? 0) >= 1
      && resSigMis.statusCode === 401
      && resSigFout.statusCode === 401
      && resSigOk.statusCode === 200
      && lijstTech.length === 0
      && lijstB.length === 0
      && resVerwijder.statusCode === 200
      && auditLogs.includes('owner.sitebouwer.automatisering.opgeslagen')
      && auditLogs.includes('owner.sitebouwer.automatisering.uitgevoerd')
      && auditLogs.includes('owner.sitebouwer.automatisering.webhook')
      && auditLogs.includes('owner.sitebouwer.automatisering.verwijderd'),
  );

  // 6. SB-VNEXT-66: 5 швидких дій Aria, RFC 6902 JSON Patch + Undo/Redo у TransactieGeschiedenis, Ollama (0 €), Werkblad-міст
  const startDoc = bouwStartSiteDocument({
    id: 'site-aria-1',
    titel: 'Студія Арія',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  const basisPagina = JSON.parse(JSON.stringify(startDoc.paginas[0])) as SitePagina;
  const basisThema = themaVoor(BRAND_KITS[0].merkId);
  const eersteElId = basisPagina.secties[0]?.kinderen[0]?.id ?? null;

  // Зіпсуємо контраст для перевірки A11y & SEO
  if (basisPagina.secties[0]?.kinderen[0]) {
    basisPagina.secties[0].achtergrond = '#ffffff';
    basisPagina.secties[0].kinderen[0].stijl.tekstKleur = '#cbd5e1';
  }

  const ariaUitkomsten = ARIA_ACTIE_SOORTEN.map((actieSoort) => ({
    actieSoort,
    voorstel: synthetiseerOfflineAiVoorstel({
      opdracht: `Перевірка ${actieSoort}`,
      pagina: basisPagina,
      thema: basisThema,
      geselecteerdSectieId: basisPagina.secties[0]?.id,
      geselecteerdElementId: eersteElId,
      actieSoort,
      taal: 'uk',
    }),
  }));

  // Конвертація в RFC 6902 JSON Patch + Undo / Redo
  const herschrijfUit = ariaUitkomsten.find((x) => x.actieSoort === 'herschrijf_tekst')!.voorstel;
  const patchRes = aiVoorstelNaarJsonPatches(basisPagina, basisThema, herschrijfUit, 'uk');
  const tx = new TransactieGeschiedenis<{ pagina: SitePagina; thema: SiteThemaTokens }>({
    pagina: basisPagina,
    thema: basisThema,
  });
  const voorTekst = tx.huidig().pagina.secties[0].kinderen[0].tekst;
  tx.uitvoeren({ label: 'Aria: перепис тексту', patches: patchRes.patches });
  const naTekst = tx.huidig().pagina.secties[0].kinderen[0].tekst;
  tx.ongedaanMaken();
  const naUndoTekst = tx.huidig().pagina.secties[0].kinderen[0].tekst;
  tx.opnieuwUitvoeren();
  const naRedoTekst = tx.huidig().pagina.secties[0].kinderen[0].tekst;

  // Зворотна сумісність pasAiVoorstelToe для порожнього без-порадкового запиту
  const leegFout = pasAiVoorstelToe(basisPagina, basisThema, { samenvatting: 'Порожньо', operaties: [] }, 'uk');

  // Перевірка локальної Ollama (0 €) та мовного фільтра у genereerSiteAiVoorstel
  const nepOllama: DienstRij = {
    id: 'ollama-local',
    soort: 'ollama',
    naam: 'Локальна Ollama',
    url: 'http://127.0.0.1:11434',
    model: 'qwen2.5:7b',
    aan: true,
    limietPerDag: 500,
    heeftSleutel: false,
    beheerder: 'owner',
    bijgewerktOp: Date.now(),
    eigenaarUserId: 'u-1',
  };
  const ollamaOk = await genereerSiteAiVoorstel(
    {
      userId: 'u-1',
      opdracht: 'Додай секцію відгуків',
      pagina: basisPagina,
      thema: basisThema,
      motorVoorkeur: 'ollama',
      actieSoort: 'genereer_sectie',
      taal: 'uk',
    },
    {
      leesDienstMotorenFn: async () => [nepOllama],
      reserveerGebruikFn: async () => 1,
      geefGebruikTerugFn: async () => undefined,
      vraagOllamaFn: async () => ({
        ok: true,
        waarde: JSON.stringify({
          samenvatting: 'Додано відгуки через локальну Ollama',
          operaties: [{ actie: 'voeg_sectie_toe', sjabloonId: 'ervaringen' }],
        }),
      }),
    },
  );
  // Якщо модель повернула заборонену літеру, сервер автоматично переходить на чистий офлайн-синтез
  let teruggaveTeller = 0;
  const ollamaVuileTaalFallback = await genereerSiteAiVoorstel(
    {
      userId: 'u-1',
      opdracht: 'Покращ текст',
      pagina: basisPagina,
      thema: basisThema,
      geselecteerdElementId: eersteElId,
      motorVoorkeur: 'ollama',
      actieSoort: 'herschrijf_tekst',
      taal: 'uk',
    },
    {
      leesDienstMotorenFn: async () => [nepOllama],
      reserveerGebruikFn: async () => 1,
      geefGebruikTerugFn: async () => { teruggaveTeller += 1; },
      vraagOllamaFn: async () => ({
        ok: true,
        waarde: JSON.stringify({
          samenvatting: 'Тест \u0451\u044b',
          operaties: [{ actie: 'voeg_sectie_toe', sjabloonId: 'ervaringen' }],
        }),
      }),
    },
  );

  // Werkblad v3 перевірка заборони tech-віджета в приватному просторі
  const wbPriveTechGeblokkeerd = await werkWerkbladBlokViaAutomatiseringBij({
    lade: { userId: 'u-1', ruimte: 'prive' },
    itemId: 'wdg:tech-server',
    titel: 'Технічний віджет',
    techToegang: false,
  });
  const wbPriveOk = await werkWerkbladBlokViaAutomatiseringBij({
    lade: { userId: 'u-1', ruimte: 'prive' },
    titel: 'Оновлення сайту',
  });

  check(
    'усі 5 швидких дій Aria працюють без помилок, а aiVoorstelNaarJsonPatches сумісний із Undo/Redo',
    ARIA_SNELACTIES.length === 5
      && ariaUitkomsten.every((x) => pasAiVoorstelToe(basisPagina, basisThema, x.voorstel, 'uk').ok)
      && patchRes.ok
      && patchRes.patches.length > 0
      && patchRes.inversePatches.length > 0
      && JSON.stringify(pasJsonPatchesToe({ pagina: basisPagina, thema: basisThema }, patchRes.patches).pagina) === JSON.stringify(patchRes.doelStaat.pagina)
      && naTekst !== voorTekst
      && naUndoTekst === voorTekst
      && naRedoTekst === naTekst
      && !leegFout.ok
      && leegFout.fouten.includes('AI_VOORSTEL_LEEG'),
  );

  check(
    'Ollama (0 €) працює через ШІ-рушій, мовний фільтр відкидає російські символи, а Werkblad-міст блокує tech у prive',
    ollamaOk.bron === 'ollama'
      && ollamaOk.kostenEuro === 0
      && valideerPagina(ollamaOk.voorbeeldPagina).ok
      && ollamaVuileTaalFallback.bron === 'offline'
      && teruggaveTeller === 1
      && !wbPriveTechGeblokkeerd.ok
      && wbPriveOk.ok,
  );

  const uitgAut = await opslag.slaAutomatiseringOp(ladeA, {
    siteId: 'site-1',
    naam: 'Вихідний вебхук із секретом',
    triggerSoort: 'formulier_inzending',
    knopen: [
      { id: 'n-t', soort: 'trigger', titel: 'Тригер' },
      { id: 'n-w', soort: 'actie', titel: 'Вебхук', actieSoort: 'uitgaande_webhook', config: { url: 'https://hooks.example.org/test' } },
    ],
    randen: [{ id: 'r1', vanKnoopId: 'n-t', naarKnoopId: 'n-w' }],
  });
  const uitgKnoop = uitgAut.knopen.find((k) => k.id === 'n-w');
  const gegenereerdGeheim = String(uitgKnoop?.config?.geheim || '');
  const conceptAlleenAut = geheugenSiteBouwerAutomatiseringOpslag({ isSiteGepubliceerd: () => false });
  const cAut = await conceptAlleenAut.slaAutomatiseringOp(ladeA, {
    siteId: 'site-concept',
    naam: 'Чернетка',
    triggerSoort: 'inkomende_webhook',
    knopen: [
      { id: 'c-t', soort: 'trigger', titel: 'Вебхук' },
      { id: 'n-m', soort: 'actie', titel: 'Сповіщення', actieSoort: 'melding_sturen', config: { titel: 'Тест' } },
    ],
    randen: [{ id: 'cr1', vanKnoopId: 'c-t', naarKnoopId: 'n-m' }],
  });
  const conceptGeblokkeerd = await conceptAlleenAut.vindPubliekeAutomatisering('site-concept', cAut.id);
  const badUrlDecodeRes = await behandelPubliekeAutomatiseringWebhook(
    {
      params: {},
      event: { headers: {}, rawPath: '/api/vitrine/webhook/%E0%A4%A/abc', requestContext: { http: { method: 'POST', sourceIp: '203.0.113.9' } } },
      body: {},
    } as never,
    { opslag, vlagPubliekAan: async () => true, rateLimitFn: async () => ({ ok: true, hits: 1, limit: 100, remaining: 5, retryAfter: 0 }) },
  );
  check(
    'вихідні вебхуки генерують криптосекрет замість siteId, чернетковий сайт блокується, а битий %ZZ URL повертає 400/401 замість 500',
    gegenereerdGeheim.startsWith('sbout_')
      && gegenereerdGeheim.length > 24
      && gegenereerdGeheim !== 'sbout_site-1'
      && conceptGeblokkeerd === null
      && badUrlDecodeRes.statusCode === 400,
  );

  // 7. Статичні перевірки: мовний закон, чистота shared/*.ts, відсутність vlaggen у backend, CSS-правила
  const alleTrackBestanden = [
    'shared/sitebouwer-automatiseringen.ts',
    'backend/sitebouwer-automatiseringen-routes.ts',
    'src/sitebouwer/BouwerAutomatiseringenEnAiPaneel.tsx',
    'shared/sitebouwer-ai-wijziging.ts',
    'backend/sitebouwer-ai.ts',
    'backend/sitebouwer-werkblad-brug.ts',
    'tests/eenheid/sitebouwer-008-automatiseringen-en-ai.test.ts',
  ];
  const vuileRu = alleTrackBestanden.filter((rel) => RU_RE.test(readFileSync(join(WORTEL, rel), 'utf8')));

  const autSharedSrc = readFileSync(join(WORTEL, 'shared/sitebouwer-automatiseringen.ts'), 'utf8');
  const aiPatchSrc = readFileSync(join(WORTEL, 'shared/sitebouwer-ai-wijziging.ts'), 'utf8');
  const aiPatchZonderZandbakJs = aiPatchSrc.replace(/js:\s*`[^`]*`/g, 'js: ``');
  const pureSchoon = [autSharedSrc, aiPatchZonderZandbakJs].every((src) =>
    !src.includes('node:')
    && !/\b(?:window|document)\b/.test(src)
    && !/\.at\(/.test(src)
    && !/\.replaceAll\(/.test(src)
    && !/from\s+['"][^'"]*vlaggen['"]/.test(src));

  const backendBestanden = [
    readFileSync(join(WORTEL, 'backend/sitebouwer-automatiseringen-routes.ts'), 'utf8'),
    readFileSync(join(WORTEL, 'backend/sitebouwer-ai.ts'), 'utf8'),
    readFileSync(join(WORTEL, 'backend/sitebouwer-werkblad-brug.ts'), 'utf8'),
  ];
  const geenVlagImport = backendBestanden.every(
    (s) => !/from\s+['"][./]*(?:\.\.\/)*(?:shared\/)?vlaggen['"]/.test(s),
  );

  const uiSrc = readFileSync(join(WORTEL, 'src/sitebouwer/BouwerAutomatiseringenEnAiPaneel.tsx'), 'utf8');
  const uiSchoon = !uiSrc.includes('!important')
    && !/position\s*:\s*['"]?fixed/.test(uiSrc)
    && !/zoom\s*:/.test(uiSrc);

  check(
    'усі 7 файлів дотримуються мовного закону, чистоти pure shared/*, заборони імпорту vlaggen та чистоти UI/CSS',
    vuileRu.length === 0 && pureSchoon && geenVlagImport && uiSchoon,
    vuileRu.length ? `ru:${vuileRu.join(',')}` : '',
  );

  return einde();
}
