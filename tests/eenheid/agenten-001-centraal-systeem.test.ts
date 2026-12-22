// Вичерпні модульні й інтеграційні випробування центральної системи керування агентами ШІ Mijn Ruimte (AGENTEN-001):
//   1. Канонічний реєстр можливостей (237 операцій), розділення служб fotos / bestanden, двомовні параметри та прапорець VLAG-001.
//   2. Адміністративний огляд власника (/beheer/overzicht) та відмова OWNER_REQUIRED для звичайного учасника.
//   3. Досьє окремого агента з 15 розділів, налаштування вигляду й настанови в initialize / whoami.
//   4. Живі ворота безпеки: призупинення (AGENT_PAUSED), прострочення доступу (AGENT_ACCESS_EXPIRED), вимкнення окремої служби (SERVICE_NOT_ALLOWED).
//   5. Спільна модель знань Mijn Ruimte, MCP-ресурси mr://kennis/*, закриті за замовчуванням особисті й технічні знання, фільтр секретів та переіндексація SHA-256.
//   6. Службові інструменти пошти, календаря, власної фотобібліотеки, внутрішнього диска та сповіщень (включно з обов'язковою чергою підтвердження для запису).
//   7. Контрольована взаємодія між агентами (послідовна й паралельна естафета, схвалення, повтор, скасування та блокування циклів).
//   8. Контрольована автоматизація (шаблони, перевірка прав RECHT_ONTBREEKT_VOOR_STAP, черга wacht_op_bevestiging, зупинка при паузі агента).
//   9. Примусова міжкористувацька ізоляція RLS під mijnruimte_app (користувач А проти Б) та міжпросторова ізоляція (prive проти technisch).
//  10. Двомовне серверне відмальовування клієнтського середовища AgentenCentraalSysteem та чистота таблиці стилів.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import {
  AGENT_BEHEER_SECTIES,
  AGENT_KLANT_PROFIELEN,
  AGENTEN_SYSTEEM_VLAG,
  AUTOMATISERING_SJABLONEN,
  bevatGevoeligGeheimInAgentSysteem,
  controleerSamenwerkingLus,
} from '../../shared/agenten-systeem-model';
import {
  MIJN_RUIMTE_DIENSTEN_CATALOGUS,
  MOGELIJKHEDEN_REGISTER,
  isFotoMogelijkheidId,
  optieToegestaanDoorDiensten,
} from '../../shared/connector-v2/mogelijkheden-register';
import { V2_AGENTEN, agentUrl, type AgentSlug } from '../../shared/connector-v2/agenten';
import { V2_OPTIES, v2Optie } from '../../shared/connector-v2/catalogus';
import { toolNaam } from '../../shared/connector-v2/namen';
import { STANDAARD } from '../../shared/connector-v2/rechten';
import { SLEUTELKLUIS_REGISTER } from '../../shared/sleutelkluis';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { SITE_TOOL_BY_NAME } from '../../backend/site-hulpmiddelen';
import { TOEGESTANE_ROUTES } from '../../backend/site-aanroep';
import { behandelMcpProtocolMethode } from '../../backend/mcp-protocol-2026';
import { agentenSysteemRoutes, leesMogelijkhedenRegister } from '../../backend/agenten-systeem';
import { alsGebruiker } from '../../backend/ai-toestemmingen';
import { closePool, getPool } from '../../server/platform/pg';
import * as c from '../../backend/mcp-connector';
import * as v2 from '../../backend/connector-v2';
import * as v2st from '../../backend/connector-v2-opslag';
import * as cstore from '../../backend/connectors-opslag';

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};
const parseBody = (r: { body: string }) => (r.body ? JSON.parse(r.body) : null);
const formUrl = (o: Record<string, string>) => new URLSearchParams(o).toString();
const kopWaarde = (r: { headers: Record<string, string> }, naam: string) =>
  Object.entries(r.headers).find(([k]) => k.toLowerCase() === naam)?.[1] ?? '';

export async function main(): Promise<number> {
  const { check, einde } = checker('agenten-001-centraal-systeem');

  // ---------------------------------------------------------------- 1. Спільна модель, реєстр можливостей, прапорець та стилі (без БД)
  check(
    'прапорець agenten-systeem-v1 зареєстрований у VLAG_UITLEG із двомовним описом (правило VLAG-001)',
    Boolean(VLAG_UITLEG[AGENTEN_SYSTEEM_VLAG]?.naam[0]?.length && VLAG_UITLEG[AGENTEN_SYSTEEM_VLAG]?.naam[1]?.length),
  );

  const tabellen0350 = [
    'app.ai_agent_instellingen',
    'app.ai_kennis_bronnen',
    'app.ai_samenwerking_sessies',
    'app.ai_samenwerking_stappen',
    'app.ai_automatisering_stromen',
    'app.ai_automatisering_runs',
  ];
  check(
    'усі 6 таблиць міграції 0350 зареєстровані у SLEUTELKLUIS_REGISTER і захищені FORCE ROW LEVEL SECURITY',
    tabellen0350.every((t) => SLEUTELKLUIS_REGISTER.some((r) => r.tabel.includes(t))) &&
      tabellen0350.every((t) => readFileSync('migrations/0350_agenten_centraal_systeem.sql', 'utf8').includes(`ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;`)),
  );

  check(
    'MOGELIJKHEDEN_REGISTER покриває всі опції V2_OPTIES (242+) без дублікатів і з джерелом реалізації',
    MOGELIJKHEDEN_REGISTER.length === V2_OPTIES.length &&
      MOGELIJKHEDEN_REGISTER.length >= 242 &&
      new Set(MOGELIJKHEDEN_REGISTER.map((m) => m.key)).size === V2_OPTIES.length &&
      MOGELIJKHEDEN_REGISTER.every(
        (m) =>
          m.titel.uk &&
          m.titel.nl &&
          m.doel.uk &&
          m.doel.nl &&
          (m.staat === 'in-ontwikkeling' || (m.implementatieBron.length > 3 && m.serverRoute.length > 3)),
      ),
  );

  check(
    'усі 15 клієнтів V2_AGENTEN (KOPPELAARS-001: п\'ятнадцятий — ZCode) мають чесний двомовний профіль можливостей та обмежень і рівно 15 розділів керування',
    AGENT_BEHEER_SECTIES.length === 15 &&
      MIJN_RUIMTE_DIENSTEN_CATALOGUS.length >= 11 &&
      V2_AGENTEN.length === 15 &&
      V2_AGENTEN.every((a) => {
        const p = AGENT_KLANT_PROFIELEN[a.slug];
        return Boolean(p && p.watKanUk && p.watKanNl && p.beperkingUk && p.beperkingNl);
      }),
  );

  check(
    'isFotoMogelijkheidId і optieToegestaanDoorDiensten відокремлюють власну фотобібліотеку (fotos) від файлового диска (bestanden)',
    isFotoMogelijkheidId('foto_bibliotheek_zoeken') &&
      !isFotoMogelijkheidId('cloud_eigen_lezen') &&
      !optieToegestaanDoorDiensten({ id: 'foto_bibliotheek_zoeken', groep: 'bestanden' }, ['bestanden']) &&
      optieToegestaanDoorDiensten({ id: 'foto_bibliotheek_zoeken', groep: 'bestanden' }, ['fotos']) &&
      optieToegestaanDoorDiensten({ id: 'cloud_eigen_lezen', groep: 'bestanden' }, ['bestanden']),
  );

  check(
    'controleerSamenwerkingLus блокує самопередачу, зворотний цикл та надмірну глибину, але пропускає коректний ланцюжок',
    !controleerSamenwerkingLus([{ vanAgent: 'claude', naarAgent: 'claude', opdracht: 'перевірити' }]).ok &&
      (controleerSamenwerkingLus([{ vanAgent: 'claude', naarAgent: 'claude', opdracht: 'перевірити' }]) as { code: string }).code === 'SAMENWERKING_ZELF_LUS' &&
      !controleerSamenwerkingLus([
        { vanAgent: 'claude', naarAgent: 'codex', opdracht: 'однакова дія' },
        { vanAgent: 'codex', naarAgent: 'claude', opdracht: 'відповідь' },
        { vanAgent: 'claude', naarAgent: 'codex', opdracht: 'однакова дія' },
      ]).ok &&
      !controleerSamenwerkingLus([{ vanAgent: 'claude', naarAgent: 'codex', opdracht: 'крок' }], 6).ok &&
      controleerSamenwerkingLus([
        { vanAgent: 'claude', naarAgent: 'codex', opdracht: 'зібрати дані' },
        { vanAgent: 'codex', naarAgent: 'gemini', opdracht: 'перевірити висновок' },
      ]).ok,
  );

  check(
    'bevatGevoeligGeheimInAgentSysteem виявляє закриті ключі й маркери доступу та пропускає звичайний текст',
    bevatGevoeligGeheimInAgentSysteem(`Ключ ${['ghp', '1234567890abcdefghijklmnopqrstuvwx12'].join('_')}`) &&
      bevatGevoeligGeheimInAgentSysteem(['sk', 'proj', '1234567890abcdefghijklmnop'].join('-')) &&
      !bevatGevoeligGeheimInAgentSysteem('Звичайний опис архітектури простору без таємних даних'),
  );

  // Перевірка формувачів відповідей нових службових інструментів (пошта, календар, фото, внутрішній диск) і маршрутів TOEGESTANE_ROUTES
  const mailThreadTool = SITE_TOOL_BY_NAME.get('mail_thread_overzicht')!;
  const gevormdeThreads = mailThreadTool.shape({
    messages: [
      { id: 'm1', threadId: 'th-1', subject: 'План проєкту', unread: true, hasAttachments: true, from: 'anna@example.org', receivedAt: '2026-12-01T10:00:00Z' },
      { id: 'm2', threadId: 'th-1', subject: 'Re: План проєкту', unread: false, hasAttachments: false, from: 'pavlo@example.org', receivedAt: '2026-12-01T11:00:00Z' },
      { id: 'm3', threadId: 'th-2', subject: 'Зустріч у вівторок', unread: false, hasAttachments: false, from: 'team@example.org', receivedAt: '2026-12-01T09:00:00Z' },
    ],
  }) as { aantalGesprekken: number; gesprekken: Array<{ threadId: string; aantalBerichten: number; ongelezen: boolean; heeftBijlagen: boolean }> };
  check(
    'mail_thread_overzicht групує листи за гілками розмов і зберігає ознаки непрочитаного та вкладень',
    gevormdeThreads.aantalGesprekken === 2 &&
      gevormdeThreads.gesprekken[0].threadId === 'th-1' &&
      gevormdeThreads.gesprekken[0].aantalBerichten === 2 &&
      gevormdeThreads.gesprekken[0].ongelezen === true &&
      gevormdeThreads.gesprekken[0].heeftBijlagen === true,
  );

  const calTool = SITE_TOOL_BY_NAME.get('calendar_check_beschikbaarheid')!;
  const gevormdeAgenda = calTool.shape({
    standaardTijdzone: 'Europe/Amsterdam',
    agendas: [{ id: 'ag-1' }],
    items: [
      { id: 'ev-1', titel: 'Нарада архітекторів', start: '2026-12-02T10:00:00Z', end: '2026-12-02T11:00:00Z', heleDag: false },
      { id: 'ev-2', titel: 'Дзвінок із замовником', start: '2026-12-02T10:30:00Z', end: '2026-12-02T11:30:00Z', heleDag: false },
      { id: 'ev-3', titel: 'День міста', start: '2026-12-02T00:00:00Z', end: '2026-12-02T23:59:59Z', heleDag: true },
    ],
  }) as { aantalAfspraken: number; conflicten: Array<{ eerste: string; tweede: string }> };
  check(
    'calendar_check_beschikbaarheid точно виявляє накладання подій у часі й ігнорує цілоденні нагадування',
    gevormdeAgenda.aantalAfspraken === 3 &&
      gevormdeAgenda.conflicten.length === 1 &&
      gevormdeAgenda.conflicten[0].eerste === 'Нарада архітекторів' &&
      gevormdeAgenda.conflicten[0].tweede === 'Дзвінок із замовником',
  );

  const cloudLeesTool = SITE_TOOL_BY_NAME.get('cloud_eigen_lezen')!;
  const gevormdBestand = cloudLeesTool.shape({
    naam: 'notitie.md',
    mime: 'text/markdown',
    bytes: 18,
    sha256: 'abc123',
    data: Buffer.from('# Привіт, простір!', 'utf8').toString('base64'),
  }) as { tekstInhoud: string | null; binair: boolean };
  check(
    'cloud_eigen_lezen декодує текстовий вміст внутрішнього диска, а нові маршрути служб зареєстровані в TOEGESTANE_ROUTES',
    gevormdBestand.binair === false &&
      gevormdBestand.tekstInhoud === '# Привіт, простір!' &&
      [
        'POST /api/owner/foto/bibliotheek',
        'POST /api/owner/foto/album',
        'POST /api/owner/foto/item',
        'POST /api/owner/cloud/vnext/map',
        'POST /api/owner/cloud/vnext/bestand',
        'POST /api/owner/cloud/vnext/download',
        'POST /api/owner/agenten-systeem/kennis/zoeken',
        'POST /api/owner/agenten-systeem/mogelijkheden',
        'POST /api/owner/agenten-systeem/samenwerking/starten',
        'POST /api/owner/agenten-systeem/automatisering/uitvoeren',
      ].every((r) => TOEGESTANE_ROUTES.has(r)),
  );

  // CSS-чистота та серверне двомовне відмальовування клієнтського компонента AgentenCentraalSysteem
  const cssTekst = readFileSync('src/agenten/centraal/agenten-centraal.css', 'utf8');
  check(
    'agenten-centraal.css не містить !important, position:fixed або шрифтів менше 12px',
    !cssTekst.includes('!important') &&
      !/position:\s*fixed/i.test(cssTekst) &&
      !/font-size:\s*(?:[0-9]|1[01])px/i.test(cssTekst),
  );

  nepBrowser('https://ai.tarasevych.com/agenten');
  const { default: AgentenCentraalSysteem } = await import('../../src/agenten/centraal/AgentenCentraalSysteem');
  const htmlUk = renderToStaticMarkup(createElement(AgentenCentraalSysteem, { tr: (uk: string) => uk, eigenaarProp: true }));
  const htmlNl = renderToStaticMarkup(createElement(AgentenCentraalSysteem, { tr: (_uk: string, nl: string) => nl, eigenaarProp: true }));
  check(
    'AgentenCentraalSysteem відмальовується українською та нідерландською мовами з усіма розділами і без тегів <style>',
    htmlUk.includes('ЦЕНТРАЛЬНА СИСТЕМА АГЕНТІВ ШІ') &&
      htmlUk.includes('Реєстр можливостей') &&
      htmlUk.includes('Адміністрування та ORCH') &&
      htmlNl.includes('CENTRAAL AI-AGENTENSYSTEEM') &&
      htmlNl.includes('Mogelijkhedenregister') &&
      htmlNl.includes('Beheer en ORCH') &&
      !/<style[\s>]/.test(htmlUk) &&
      !/<style[\s>]/.test(htmlNl),
  );

  // ---------------------------------------------------------------- 2. Повна інтеграційна перевірка на живій PostgreSQL
  if (!process.env.DATABASE_URL_SYSTEM && !process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN agenten-001-centraal-systeem (integratie): geen database');
    return einde();
  }

  const sys = getPool('systeem');
  const userA = `ag001-a-${randomUUID()}`;
  const userB = `ag001-b-${randomUUID()}`;
  const clients: string[] = [];
  let vlagAanNu = false;

  await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [
    userA,
    { email: `${userA}@test.invalid`, role: 'member', status: 'approved', entitlements: ['api-platform'] },
  ]);
  await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [
    userB,
    { email: `${userB}@test.invalid`, role: 'member', status: 'approved', entitlements: ['api-platform'] },
  ]);

  const vorigOwnerEmail = process.env.OWNER_EMAIL;
  const ownerRij = (await sys.query("SELECT id, data FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1")).rows[0] as { id: string; data: Record<string, unknown> } | undefined;
  const bestaandeEigenaar = ownerRij?.id;
  const userOwner = bestaandeEigenaar ?? `ag001-owner-${randomUUID()}`;
  const ownerOrigineel = ownerRij?.data ?? null;
  const ownerEmail = String(ownerOrigineel?.email || process.env.OWNER_EMAIL || 'tarasevych.pavlo@gmail.com');
  process.env.OWNER_EMAIL = ownerEmail;
  if (!bestaandeEigenaar) {
    await sys.query("INSERT INTO app.records (tbl,id,data) VALUES ('users',$1,$2)", [
      userOwner,
      { email: ownerEmail, role: 'owner', status: 'approved', entitlements: ['api-platform'] },
    ]);
  } else {
    await sys.query("UPDATE app.records SET data = jsonb_set(data, '{entitlements}', '[\"api-platform\"]') WHERE tbl = 'users' AND id = $1", [userOwner]);
  }

  let vlagDBVoor: { aan: boolean; standaard: boolean; gebruikers: string[] } | null = null;

  const routes = agentenSysteemRoutes({
    requireSession: async (ev) => {
      const uid = String((ev as { userId?: string }).userId ?? userA);
      const role = uid === userOwner ? 'owner' : 'member';
      const email = uid === userOwner ? ownerEmail : `${uid}@test.invalid`;
      return {
        user: { id: uid, email, role, status: 'approved', entitlements: ['api-platform'] },
        service: 'ai',
      };
    },
    vlagAan: async () => vlagAanNu,
    ladeVan: async (uid, body) => ({
      userId: uid,
      ruimte: (body && typeof body === 'object' && (body as { ruimte?: string }).ruimte === 'technisch') ? 'technisch' : 'prive',
    }),
  });

  async function roepRoute(pad: string, userId: string, body: Record<string, unknown> = {}) {
    const fn = routes[`POST ${pad}`]?.[0];
    if (!fn) throw new Error(`Onbekende route: ${pad}`);
    const r = (await fn({ event: { userId }, body } as never, {} as never, (() => undefined) as never)) as { statusCode: number; body: string };
    return { status: r.statusCode, data: parseBody(r) };
  }

  async function koppelAgent(userId: string, slug: AgentSlug, sleutels: string[]) {
    const redirect = slug === 'claude' ? 'https://claude.ai/api/mcp/auth_callback' : 'http://127.0.0.1/callback';
    const reg = parseBody(await c.registerClient(JSON.stringify({ client_name: slug, redirect_uris: [redirect] })));
    clients.push(reg.client_id);
    const p = pkce();
    const authRes = await c.authorize({
      response_type: 'code',
      client_id: reg.client_id,
      redirect_uri: redirect,
      code_challenge: p.challenge,
      code_challenge_method: 'S256',
      state: 's1',
      resource: agentUrl(slug),
    });
    const loc = kopWaarde(authRes, 'location');
    const rid = new URL(loc).searchParams.get('consent') || '';
    const d = await c.consentDecide(userId, rid, true, null, 'prive', { kanten: ['gebruiker'], sleutels });
    const code = 'redirect' in d ? new URL(d.redirect).searchParams.get('code') || '' : '';
    const tok = parseBody(await c.token(formUrl({
      grant_type: 'authorization_code',
      code,
      code_verifier: p.verifier,
      client_id: reg.client_id,
      redirect_uri: redirect,
    })));
    return String(tok.access_token);
  }

  const rpc = (slug: string, token: string, msg: unknown) => v2.rpc(slug, `Bearer ${token}`, JSON.stringify(msg));
  const rpcLijst = async (slug: string, token: string) =>
    (parseBody(await rpc(slug, token, { jsonrpc: '2.0', id: 1, method: 'tools/list' }))?.result?.tools ?? []) as Array<{ name: string }>;
  const rpcRoep = async (slug: string, token: string, name: string, args: Record<string, unknown> = {}) =>
    parseBody(await rpc(slug, token, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }))?.result as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };

  try {
    // Тимчасово вмикаємо прапорець agenten-systeem-v1 у живій таблиці прапорців для наскрізних викликів через backend/index.ts (callSite)
    vlagDBVoor = (await sys.query(`SELECT aan, standaard, gebruikers FROM app.feature_flags WHERE sleutel = $1`, [AGENTEN_SYSTEEM_VLAG])).rows[0] ?? null;
    await sys.query(`UPDATE app.feature_flags SET aan = true, standaard = true WHERE sleutel = $1`, [AGENTEN_SYSTEEM_VLAG]);

    // 2.1 Перевірка воріт прапорця VLAG-001 та ролі власника
    const uitRes = await roepRoute('/api/owner/agenten-systeem/overzicht', userA);
    check('при вимкненому прапорці маршрут повертає 404 AGENTEN_SYSTEEM_UIT', uitRes.status === 404 && uitRes.data?.error === 'AGENTEN_SYSTEEM_UIT');

    vlagAanNu = true;
    const ovRes = await roepRoute('/api/owner/agenten-systeem/overzicht', userA);
    check(
      'огляд системи повертає всі 14 агентів, підключені служби та повний набір можливостей V2_OPTIES',
      ovRes.status === 200 &&
        ovRes.data.agenten.length === 14 &&
        ovRes.data.mogelijkhedenTotaal === V2_OPTIES.length &&
        Array.isArray(ovRes.data.diensten) &&
        ovRes.data.diensten.length >= 11,
    );

    const beheerLid = await roepRoute('/api/owner/agenten-systeem/beheer/overzicht', userA);
    const beheerEigenaar = await roepRoute('/api/owner/agenten-systeem/beheer/overzicht', userOwner);
    check(
      'адміністративний огляд відхиляє не-власника (403 OWNER_REQUIRED) і повертає повну картину власникові',
      beheerLid.status === 403 &&
        beheerLid.data?.error === 'OWNER_REQUIRED' &&
        beheerEigenaar.status === 200 &&
        beheerEigenaar.data.registerControle.gezond === true &&
        beheerEigenaar.data.compatibiliteitMatrix.length === V2_AGENTEN.length &&
        V2_AGENTEN.every(({ slug }) => beheerEigenaar.data.compatibiliteitMatrix.some(
          (a: { slug: string; adres: string }) => a.slug === slug && a.adres === agentUrl(slug),
        )),
      JSON.stringify({ lid: beheerLid, eig: beheerEigenaar.status, reg: beheerEigenaar.data?.registerControle }),
    );

    // 2.2 Реєстр можливостей із фільтрами фото проти файлів та схемами параметрів
    const regFotos = await leesMogelijkhedenRegister({ userId: userA, ruimte: 'prive' }, { dienst: 'fotos' });
    const regBestanden = await leesMogelijkhedenRegister({ userId: userA, ruimte: 'prive' }, { dienst: 'bestanden' });
    check(
      'leesMogelijkhedenRegister розмежовує fotos (4 операції) і bestanden та прикріплює двомовні параметри',
      regFotos.totaal === 4 &&
        regFotos.items.every((m) => isFotoMogelijkheidId(m.id)) &&
        regBestanden.totaal > 3 &&
        regBestanden.items.every((m) => !isFotoMogelijkheidId(m.id)) &&
        regFotos.items.some((m) => (m.parameters?.length ?? 0) > 0 && m.parameters![0].uk.length > 3 && m.parameters![0].nl.length > 3),
    );

    // CODEX-001. Вибір прав у технічному просторі власника ще не дає агенту доступу.
    const padDossier = '/api/owner/agenten-systeem/agent/dossier';
    const codexDossier = async () => (await roepRoute(padDossier, userB, { agent: 'codex', ruimte: 'technisch' })).data;
    const zonderKeuze = await codexDossier();
    check('Codex без підключення не отримує типових інструментів у досьє',
      zonderKeuze.v2Staat.actief === null && zonderKeuze.zichtbareTools.length === 0);
    await v2st.zetVoorkeur(userB, 'codex', {
      kanten: ['gebruiker', 'beheer'], sleutels: [...STANDAARD(), 'get_live_release:beheer'],
    }, false);
    const voorLogin = await codexDossier();
    const diagVoor = voorLogin.v2Staat.diagnose;
    check('збережений вибір Codex залишається в налаштуваннях, а фактичні лічильники до входу дорівнюють нулю',
      voorLogin.v2Staat.voorkeur.sleutels.includes('get_live_release:beheer') &&
      !diagVoor.connectionGranted.verbonden && !diagVoor.effectiveTechnicalAccess && diagVoor.connectionGranted.totaal === 0 &&
      diagVoor.effectiveVisibleToolsCount === 0 && diagVoor.effectiveGebruikerVisibleCount === 0 &&
      diagVoor.effectiveBeheerVisibleCount === 0 && voorLogin.zichtbareTools.length === 0);
    const tokenCodex = await koppelAgent(userB, 'codex', STANDAARD());
    const naLogin = await codexDossier();
    const echt = await rpcLijst('codex', tokenCodex);
    const namen = (lijst: Array<{ name: string }>) => lijst.map((t) => t.name).sort().join(',');
    check('після входу досьє Codex відповідає tools/list, незалежно від простору на сторінці власника',
      naLogin.ruimte === 'technisch' && echt.length > 0 && naLogin.v2Staat.diagnose.connectionGranted.verbonden &&
      naLogin.v2Staat.diagnose.effectiveVisibleToolsCount === echt.length &&
      namen(naLogin.zichtbareTools) === namen(echt) && !echt.some((t) => t.name.endsWith('_beheer')));
    await v2st.trekIn(userB, 'codex');
    const ingetrokken = await codexDossier();
    check('відкликання доступу Codex одразу прибирає інструменти з досьє',
      !ingetrokken.v2Staat.diagnose.connectionGranted.verbonden &&
      ingetrokken.v2Staat.diagnose.effectiveVisibleToolsCount === 0 && ingetrokken.zichtbareTools.length === 0);

    // 2.3 Підключення агентів claude та gpt із реальними дозволами й перевірка 15 розділів досьє
    const claudeSleutels = [
      ...STANDAARD(),
      'foto_bibliotheek_zoeken:gebruiker',
      'cloud_eigen_lijst:gebruiker',
      'cloud_eigen_lezen:gebruiker',
      'meldingen_overzicht_lezen:gebruiker',
      'kennis_mijn_ruimte_zoeken:gebruiker',
      'kennis_mijn_ruimte_opslaan:gebruiker',
      'agenten_mogelijkheden_lezen:gebruiker',
      'agenten_samenwerking_lezen:gebruiker',
      'create_task:gebruiker',
    ];
    const tokenClaude = await koppelAgent(userA, 'claude', claudeSleutels);
    const tokenGpt = await koppelAgent(userA, 'gpt', [...STANDAARD(), 'kennis_mijn_ruimte_zoeken:gebruiker']);

    const dosVoor = await roepRoute('/api/owner/agenten-systeem/agent/dossier', userA, { agent: 'claude' });
    check(
      'досьє агента містить усі 15 розділів, живий список видимих інструментів і нову спільну навичку mijn-ruimte-agent-platform',
      dosVoor.status === 200 &&
        dosVoor.data.secties.length === 15 &&
        dosVoor.data.zichtbareTools.length > 10 &&
        dosVoor.data.vaardigheden.gekoppeld.some((v: { id: string }) => v.id === 'mijn-ruimte-agent-platform'),
    );

    // Збереження налаштувань агента (назва, піктограма, колір, системна настанова) та відхилення секрету
    const geheimInst = await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'opslaan',
      systeemInstructie: `Не можна вставляти ${['ghp', '1234567890abcdefghijklmnopqrstuvwx12'].join('_')}`,
    });
    check('налаштування агента відхиляють випадковий таємний ключ із кодом AGENTEN_GEHEIM_GEWEIGERD', geheimInst.status === 400 && geheimInst.data?.error === 'AGENTEN_GEHEIM_GEWEIGERD');

    const instRes = await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'opslaan',
      weergaveNaam: 'Клод Дослідник',
      icoonId: 'sparkles',
      kleur: 'blauw',
      systeemInstructie: 'Завжди починай відповідь із короткого плану дій українською мовою.',
    });
    const initRpc = parseBody(await rpc('claude', tokenClaude, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }));
    const whoamiUit = JSON.parse((await rpcRoep('claude', tokenClaude, toolNaam(v2Optie('v2_whoami:gebruiker')!, 'claude'))).content[0].text);
    check(
      'індивідуальна назва відображення й системна настанова агента передаються в initialize та whoami',
      instRes.status === 200 &&
        String(initRpc.result.instructions).includes('Завжди починай відповідь із короткого плану дій українською мовою.') &&
        whoamiUit.connection.displayName === 'Клод Дослідник' &&
        whoamiUit.connection.customInstruction.includes('короткого плану дій'),
    );

    // 2.4 Призупинення (pauzeer) та відновлення (hervat) агента
    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'pauzeer',
      gepauzeerdReden: 'Перевірка налаштувань власником',
    });
    const lijstBijPauze = await rpcLijst('claude', tokenClaude);
    const roepBijPauze = await rpcRoep('claude', tokenClaude, toolNaam(v2Optie('v2_whoami:gebruiker')!, 'claude'));
    const auditPauze = await sys.query(
      `SELECT details->>'reden' AS reden FROM app.audit WHERE owner_id = $1 AND action = 'owner.mcp.tool' AND result = 'denied' ORDER BY id DESC LIMIT 3`,
      [userA],
    );
    check(
      'призупинений агент має порожній tools/list, отримує AGENT_PAUSED у tools/call і запис у журналі з reden=agent-gepauzeerd',
      lijstBijPauze.length === 0 &&
        roepBijPauze.isError === true &&
        /AGENT_PAUSED/.test(roepBijPauze.content[0].text) &&
        /Перевірка налаштувань власником/.test(roepBijPauze.content[0].text) &&
        auditPauze.rows.some((r) => r.reden === 'agent-gepauzeerd'),
    );

    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, { agent: 'claude', actie: 'hervat' });
    check('після відновлення (hervat) агент знову бачить свої інструменти без перевидачі маркера OAuth', (await rpcLijst('claude', tokenClaude)).length > 10);

    // 2.5 Керування строком дії доступу (прострочення -> AGENT_ACCESS_EXPIRED -> продовження)
    const verledenIso = new Date(Date.now() - 60_000).toISOString();
    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'termijn',
      toegangVerlooptOp: verledenIso,
    });
    const roepVerlopen = await rpcRoep('claude', tokenClaude, toolNaam(v2Optie('v2_whoami:gebruiker')!, 'claude'));
    const auditVerlopen = await sys.query(
      `SELECT details->>'reden' AS reden FROM app.audit WHERE owner_id = $1 AND action = 'owner.mcp.tool' AND result = 'denied' ORDER BY id DESC LIMIT 3`,
      [userA],
    );
    check(
      'після завершення строку доступу агент зупиняється з AGENT_ACCESS_EXPIRED і записом reden=toegang-verlopen',
      (await rpcLijst('claude', tokenClaude)).length === 0 &&
        roepVerlopen.isError === true &&
        /AGENT_ACCESS_EXPIRED/.test(roepVerlopen.content[0].text) &&
        auditVerlopen.rows.some((r) => r.reden === 'toegang-verlopen'),
    );

    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'termijn',
      toegangVerlooptOp: new Date(Date.now() + 24 * 3600_000).toISOString(),
    });
    check('продовження строку доступу миттєво відновлює роботу агента', (await rpcLijst('claude', tokenClaude)).length > 10);

    // 2.6 Індивідуальне обмеження служб: дозволити bestanden/apps/account/bord, але вимкнути fotos
    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'opslaan',
      toegestaneDiensten: ['bestanden', 'apps', 'account', 'bord', 'agenda'],
    });
    const fotoToolNaam = toolNaam(v2Optie('foto_bibliotheek_zoeken:gebruiker')!, 'claude');
    const bestandToolNaam = toolNaam(v2Optie('cloud_eigen_lijst:gebruiker')!, 'claude');
    const lijstZonderFoto = (await rpcLijst('claude', tokenClaude)).map((t) => t.name);
    const roepFotoGeweigerd = await rpcRoep('claude', tokenClaude, fotoToolNaam, {});
    check(
      'вимкнення служби fotos прибирає foto_bibliotheek_zoeken із tools/list і повертає SERVICE_NOT_ALLOWED, зберігаючи файловий диск',
      !lijstZonderFoto.includes(fotoToolNaam) &&
        lijstZonderFoto.includes(bestandToolNaam) &&
        roepFotoGeweigerd.isError === true &&
        /SERVICE_NOT_ALLOWED/.test(roepFotoGeweigerd.content[0].text),
    );
    // Знімаємо обмеження служб для наступних перевірок
    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, { agent: 'claude', actie: 'opslaan', toegestaneDiensten: [] });

    // 2.7 Спільна модель знань Mijn Ruimte, захист особистих знань та MCP-ресурси mr://kennis/*
    const kennisGeheim = await roepRoute('/api/owner/agenten-systeem/kennis/opslaan', userA, {
      sleutel: 'geheim.test',
      afdeling: 'documentatie',
      titelUk: 'Спроба зберегти секрет',
      inhoudUk: 'Токен AIzaSyA1234567890abcdefghijklmnopqrstuvwx заборонений',
    });
    const kennisTechInPrive = await roepRoute('/api/owner/agenten-systeem/kennis/opslaan', userA, {
      sleutel: 'tech.in.prive',
      afdeling: 'technisch',
      titelUk: 'Технічний запис у приватному контурі',
      inhoudUk: 'Має бути відхилено у приватному просторі',
    });
    check(
      'модель знань блокує таємні ключі (AGENTEN_GEHEIM_GEWEIGERD) і технічний розділ у приватному просторі',
      kennisGeheim.status === 400 &&
        kennisGeheim.data?.error === 'AGENTEN_GEHEIM_GEWEIGERD' &&
        kennisTechInPrive.status === 400 &&
        kennisTechInPrive.data?.error === 'KENNIS_TECHNISCH_ALLEEN_IN_TECH_RUIMTE',
    );

    const kDoc1 = await roepRoute('/api/owner/agenten-systeem/kennis/opslaan', userA, {
      sleutel: 'project.regels-notitie',
      afdeling: 'documentatie',
      titelUk: 'Правила оформлення документації проєкту',
      titelNl: 'Richtlijnen voor projectdocumentatie',
      inhoudUk: 'Кожна стаття має українську та нідерландську версії.',
      inhoudNl: 'Elk artikel heeft een Oekraïense en een Nederlandse versie.',
      bronPad: 'docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md',
      tags: ['документація', 'мови'],
    });
    const kDoc2 = await roepRoute('/api/owner/agenten-systeem/kennis/opslaan', userA, {
      sleutel: 'project.regels-notitie',
      afdeling: 'documentatie',
      titelUk: 'Правила оформлення документації проєкту (оновлено)',
      titelNl: 'Richtlijnen voor projectdocumentatie (bijgewerkt)',
      inhoudUk: 'Кожна стаття має українську та нідерландську версії з перехресними посиланнями.',
      inhoudNl: 'Elk artikel heeft beide taalversies met kruisverwijzingen.',
      bronPad: 'docs/ПОКАЖЧИК-ДОКУМЕНТАЦІЇ.uk.md',
    });
    await roepRoute('/api/owner/agenten-systeem/kennis/opslaan', userA, {
      sleutel: 'prive.gezinsvoorkeur',
      afdeling: 'persoonlijk',
      titelUk: 'Особисті сімейні вподобання',
      titelNl: 'Persoonlijke gezinsvoorkeuren',
      inhoudUk: 'Особиста нотатка власника простору, закрита від агентів за замовчуванням.',
      inhoudNl: 'Persoonlijke notitie die standaard niet zichtbaar is voor agenten.',
    });
    const herindexRes = await roepRoute('/api/owner/agenten-systeem/kennis/indexeer', userA);
    check(
      'оновлення джерела знань збільшує версію (1 -> 2), обчислює SHA-256 і підтримує переіндексацію',
      kDoc1.status === 200 &&
        kDoc1.data.item.versie === 1 &&
        kDoc2.status === 200 &&
        kDoc2.data.item.versie === 2 &&
        kDoc2.data.item.bronHash.length === 64 &&
        herindexRes.status === 200 &&
        herindexRes.data.gecontroleerd === 2 &&
        herindexRes.data.ingebouwd >= 4,
    );

    // Перевірка читання знань агентом claude через реальний MCP tools/call (особисті знання за замовчуванням приховані!)
    const uitpakken = (r: { content: Array<{ text: string }>; isError?: boolean }) => {
      if (r.isError) return { items: [], foutTekst: r.content[0]?.text };
      const geparseerd = JSON.parse(r.content[0].text);
      return geparseerd && typeof geparseerd === 'object' && 'data' in geparseerd ? geparseerd.data : geparseerd;
    };
    const kennisToolClaude = toolNaam(v2Optie('kennis_mijn_ruimte_zoeken:gebruiker')!, 'claude');
    const claudeKennisStandaard = uitpakken(await rpcRoep('claude', tokenClaude, kennisToolClaude, {}));
    const mcpCtxClaude = {
      userId: userA,
      clientName: 'claude',
      agent: 'claude' as const,
      ruimte: 'prive' as const,
      magProfiel: true,
      modern: true,
    };
    const resLijstClaude = await behandelMcpProtocolMethode(mcpCtxClaude, 'resources/list', {});
    const resLeesPriveGeweigerd = await behandelMcpProtocolMethode(mcpCtxClaude, 'resources/read', { uri: 'mr://kennis/bron/prive.gezinsvoorkeur' });
    check(
      'за замовчуванням агент claude бачить структуру й документацію Mijn Ruimte, але НЕ бачить особистого розділу ні в інструменті, ні в resources/read',
      Array.isArray(claudeKennisStandaard.items) &&
        claudeKennisStandaard.items.some((x: { sleutel: string }) => x.sleutel === 'project.regels-notitie') &&
        claudeKennisStandaard.items.some((x: { sleutel: string }) => x.sleutel === 'mijn-ruimte.structuur-en-navigatie') &&
        !claudeKennisStandaard.items.some((x: { sleutel: string }) => x.sleutel === 'prive.gezinsvoorkeur') &&
        resLijstClaude?.soort === 'result' &&
        (resLijstClaude.result.resources as Array<{ uri: string }>).some((r) => r.uri === 'mr://kennis/overzicht') &&
        resLeesPriveGeweigerd?.soort === 'error',
    );

    // Вмикаємо особисті знання ЛИШЕ для claude; перевіряємо, що claude тепер бачить, а gpt — ні!
    await roepRoute('/api/owner/agenten-systeem/agent/actie', userA, {
      agent: 'claude',
      actie: 'opslaan',
      kennisToegang: { structuur: true, documentatie: true, diensten: true, regels: true, taken: true, persoonlijk: true, technisch: false },
    });
    const claudeKennisMetPrive = uitpakken(await rpcRoep('claude', tokenClaude, kennisToolClaude, { afdeling: 'persoonlijk' }));
    const resLeesPriveOk = await behandelMcpProtocolMethode(mcpCtxClaude, 'resources/read', { uri: 'mr://kennis/bron/prive.gezinsvoorkeur' });
    const gptKennisZonderPrive = uitpakken(await rpcRoep('gpt', tokenGpt, toolNaam(v2Optie('kennis_mijn_ruimte_zoeken:gebruiker')!, 'gpt'), { afdeling: 'persoonlijk' }));
    check(
      'після явного дозволу claude читає особисті знання через інструмент і mr://kennis/bron/*, тоді як gpt залишається ізольованим',
      claudeKennisMetPrive.items.some((x: { sleutel: string }) => x.sleutel === 'prive.gezinsvoorkeur') &&
        resLeesPriveOk?.soort === 'result' &&
        gptKennisZonderPrive.items.length === 0,
    );

    // Живий виклик огляду сповіщень та записувальної дії (повний цикл pending_approval -> approveToolCall -> збереження)
    const { approveToolCall } = await import('../../backend/connectors-hulpmiddelen');
    const meldUit = uitpakken(await rpcRoep('claude', tokenClaude, toolNaam(v2Optie('meldingen_overzicht_lezen:gebruiker')!, 'claude'), { limiet: 10 }));
    const schrijfBelofte = rpcRoep('claude', tokenClaude, toolNaam(v2Optie('kennis_mijn_ruimte_opslaan:gebruiker')!, 'claude'), {
      sleutel: 'vanuit.claude',
      titel_uk: 'Пропозиція знань від агента',
      inhoud_uk: 'Цей запис має спершу потрапити на підтвердження користувачеві.',
    });
    let gevondenWachtId = '';
    let bestondVoorGoedkeuring = false;
    for (let poging = 0; poging < 25; poging++) {
      await new Promise((r) => setTimeout(r, 80));
      const wachtLijst = (await cstore.listToolCalls(userA)).filter((x) => x.status === 'pending_approval' && x.tool === 'kennis_mijn_ruimte_opslaan');
      if (wachtLijst.length > 0) {
        gevondenWachtId = String(wachtLijst[0].id);
        const voorCheck = await roepRoute('/api/owner/agenten-systeem/kennis/zoeken', userA, { sleutel: 'vanuit.claude' });
        bestondVoorGoedkeuring = (voorCheck.data.items ?? []).length > 0;
        await approveToolCall(userA, gevondenWachtId);
        break;
      }
    }
    const schrijfPoging = await schrijfBelofte;
    const naGoedkeurCheck = await roepRoute('/api/owner/agenten-systeem/kennis/zoeken', userA, { sleutel: 'vanuit.claude' });
    check(
      'meldingen_overzicht_lezen працює наживо через MCP, а записувальний kennis_mijn_ruimte_opslaan чекає підтвердження на сайті й зберігається лише після схвалення',
      meldUit.ruimte === 'prive' &&
        Array.isArray(meldUit.recenteMeldingen) &&
        gevondenWachtId.length > 4 &&
        bestondVoorGoedkeuring === false &&
        !schrijfPoging.isError &&
        (naGoedkeurCheck.data.items ?? []).some((x: { sleutel: string }) => x.sleutel === 'vanuit.claude'),
    );

    // 2.8 Контрольована взаємодія між агентами (Розділ 9)
    const samLusFout = await roepRoute('/api/owner/agenten-systeem/samenwerking/starten', userA, {
      actie: 'starten',
      titel: 'Неприпустима самопередача',
      koordinatorAgent: 'claude',
      stappen: [{ vanAgent: 'claude', naarAgent: 'claude', opdracht: 'Сам собі' }],
    });
    check('сервер відхиляє сесію взаємодії із самоциклом (SAMENWERKING_ZELF_LUS)', samLusFout.status === 400 && samLusFout.data?.error === 'SAMENWERKING_ZELF_LUS');

    const samStart = await roepRoute('/api/owner/agenten-systeem/samenwerking/starten', userA, {
      actie: 'starten',
      titel: 'Аудит і підготовка звіту',
      doel: 'Послідовна робота двох агентів із перевіркою результату',
      koordinatorAgent: 'claude',
      uitvoerModus: 'volgorde',
      gedeeldeContextToegestaan: true,
      contextSleutels: ['project.regels-notitie'],
      stappen: [
        { vanAgent: 'claude', naarAgent: 'codex', opdracht: 'Перевірити відповідність тестів', mogelijkheidId: 'agenten_mogelijkheden_lezen:gebruiker' },
        { vanAgent: 'codex', naarAgent: 'gemini', opdracht: 'Підготувати підсумковий огляд', mogelijkheidId: 'kennis_mijn_ruimte_zoeken:gebruiker' },
      ],
    });
    const sessie1 = samStart.data.sessie;
    const stap1Id = sessie1.stappen[0].id as string;
    const stap2Id = sessie1.stappen[1].id as string;
    check(
      'сесія у режимі volgorde відкриває перший крок (bezig) і тримає другий крок у стані очікування (wacht)',
      samStart.status === 200 && sessie1.stappen[0].status === 'bezig' && sessie1.stappen[1].status === 'wacht',
    );

    await roepRoute('/api/owner/agenten-systeem/samenwerking/starten', userA, {
      actie: 'resultaat',
      sessieId: sessie1.id,
      stapId: stap1Id,
      resultaat: 'Усі модульні перевірки пройшли без помилок.',
    });
    const naGoedkeur1 = await roepRoute('/api/owner/agenten-systeem/samenwerking/starten', userA, {
      actie: 'goedkeuren',
      sessieId: sessie1.id,
      stapId: stap1Id,
      controleNotitie: 'Перевірено координатором',
    });
    check(
      'схвалення першого кроку у режимі volgorde автоматично переводить наступний крок у стан bezig',
      naGoedkeur1.status === 200 &&
        naGoedkeur1.data.sessie.stappen[0].status === 'goedgekeurd' &&
        naGoedkeur1.data.sessie.stappen[1].status === 'bezig',
    );

    const naHerhaal2 = await roepRoute('/api/owner/agenten-systeem/samenwerking/starten', userA, {
      actie: 'herhalen',
      sessieId: sessie1.id,
      stapId: stap2Id,
    });
    const naGoedkeur2 = await roepRoute('/api/owner/agenten-systeem/samenwerking/starten', userA, {
      actie: 'goedkeuren',
      sessieId: sessie1.id,
      stapId: stap2Id,
      resultaat: 'Підсумковий звіт сформовано.',
    });
    check(
      'повтор кроку збільшує лічильник poging, а схвалення останнього кроку завершує сесію зі станом afgerond',
      naHerhaal2.data.sessie.stappen[1].poging === 2 && naGoedkeur2.data.sessie.status === 'afgerond',
    );

    // 2.9 Контрольована автоматизація (Розділ 11)
    const autOv = await roepRoute('/api/owner/agenten-systeem/automatisering/overzicht', userA);
    check('огляд автоматизації повертає канонічні шаблони AUTOMATISERING_SJABLONEN', autOv.status === 200 && autOv.data.sjablonen.length === AUTOMATISERING_SJABLONEN.length);

    // Потік лише для читання у межах прав агента claude -> успішне виконання
    const leesStroom = await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'opslaan',
      slug: 'controle-kennis-en-register',
      titel: 'Перевірка знань і реєстру простору',
      doel: 'Безпечна читальна перевірка',
      agentSlug: 'claude',
      stopVoorwaarde: 'bij_fout',
      stappen: [
        { volgorde: 1, mogelijkheidId: 'kennis_mijn_ruimte_zoeken:gebruiker', titelUk: 'Прочитати знання', titelNl: 'Kennis lezen', args: { afdeling: 'structuur' } },
        { volgorde: 2, mogelijkheidId: 'agenten_mogelijkheden_lezen:gebruiker', titelUk: 'Звірити реєстр', titelNl: 'Register lezen', args: { per_pagina: 10 } },
      ],
    });
    const runOk = await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'starten',
      slug: 'controle-kennis-en-register',
    });
    check(
      'читальний потік автоматизації у межах наданих прав агента виконується наживо зі станом geslaagd',
      leesStroom.status === 200 &&
        runOk.status === 200 &&
        runOk.data.run.status === 'geslaagd' &&
        runOk.data.run.stapResultaten.length === 2 &&
        runOk.data.run.stapResultaten.every((s: { status: string }) => s.status === 'geslaagd'),
    );

    // Потік із правом, якого НЕ надано агентові gpt (mail_search_messages:gebruiker) -> RECHT_ONTBREEKT_VOOR_STAP
    await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'opslaan',
      sjabloonId: 'berichten-schiften',
      slug: 'gpt-zonder-mailrecht',
      titel: 'Спроба читати пошту без дозволу',
      agentSlug: 'gpt',
    });
    const runGeenRecht = await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'starten',
      slug: 'gpt-zonder-mailrecht',
    });
    check(
      'автоматизація негайно зупиняється з RECHT_ONTBREEKT_VOOR_STAP, якщо відповідальний агент не має дозволу на операцію',
      runGeenRecht.status === 200 &&
        runGeenRecht.data.run.status === 'gestopt' &&
        runGeenRecht.data.run.foutCode === 'RECHT_ONTBREEKT_VOOR_STAP' &&
        runGeenRecht.data.run.stapResultaten[0].status === 'geweigerd',
    );

    // Потік із записувальним кроком (create_task:gebruiker, який надано claude) -> стає в чергу підтвердження wacht_op_bevestiging
    await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'opslaan',
      slug: 'taak-met-bevestiging',
      titel: 'Постановка задачі з підтвердженням',
      agentSlug: 'claude',
      stappen: [
        { volgorde: 1, mogelijkheidId: 'create_task:gebruiker', titelUk: 'Створити задачу на Дошці', titelNl: 'Taak op Bord maken', args: { title: 'Перевірити звіт' } },
      ],
    });
    const runWacht = await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'starten',
      slug: 'taak-met-bevestiging',
    });
    check(
      'записувальний крок автоматизації ніколи не виконується тихо, а переходить у стан wacht_op_bevestiging із кодом підтвердження',
      runWacht.status === 200 &&
        runWacht.data.run.status === 'wacht_op_bevestiging' &&
        runWacht.data.run.bevestigingId.length > 4 &&
        runWacht.data.run.stapResultaten[0].status === 'wacht_op_bevestiging',
    );

    // Призупинення та відкликання потоку автоматизації
    await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'pauzeer',
      slug: 'controle-kennis-en-register',
    });
    const runGepauzeerd = await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'starten',
      slug: 'controle-kennis-en-register',
    });
    await roepRoute('/api/owner/agenten-systeem/automatisering/uitvoeren', userA, {
      actie: 'intrekken',
      slug: 'controle-kennis-en-register',
    });
    check(
      'призупинений або відкликаний потік автоматизації не запускається (AUTOMATISERING_NIET_ACTIEF)',
      runGepauzeerd.status === 400 && runGepauzeerd.data?.error === 'AUTOMATISERING_NIET_ACTIEF',
    );

    // 2.10 Примусова ізоляція RLS під mijnruimte_app (користувач B проти користувача A) та ізоляція просторів (technisch проти prive)
    const rlsTellingenB = await alsGebruiker(userB, async (q) => {
      const n1 = (await q('SELECT count(*)::int AS n FROM app.ai_agent_instellingen')).rows[0].n;
      const n2 = (await q('SELECT count(*)::int AS n FROM app.ai_kennis_bronnen')).rows[0].n;
      const n3 = (await q('SELECT count(*)::int AS n FROM app.ai_samenwerking_sessies')).rows[0].n;
      const n4 = (await q('SELECT count(*)::int AS n FROM app.ai_samenwerking_stappen')).rows[0].n;
      const n5 = (await q('SELECT count(*)::int AS n FROM app.ai_automatisering_stromen')).rows[0].n;
      const n6 = (await q('SELECT count(*)::int AS n FROM app.ai_automatisering_runs')).rows[0].n;
      return [n1, n2, n3, n4, n5, n6];
    });
    const kennisVanB = await roepRoute('/api/owner/agenten-systeem/kennis/zoeken', userB, {});
    const kennisTechRuimte = await roepRoute('/api/owner/agenten-systeem/kennis/zoeken', userOwner, { ruimte: 'technisch' });
    check(
      'RLS під mijnruimte_app повністю ізолює всі 6 таблиць від іншого користувача (0 рядків), а простори prive й technisch не змішують власних записів',
      rlsTellingenB.every((n) => n === 0) &&
        !kennisVanB.data.items.some((x: { sleutel: string }) => x.sleutel === 'project.regels-notitie' || x.sleutel === 'prive.gezinsvoorkeur') &&
        !kennisTechRuimte.data.items.some((x: { sleutel: string }) => x.sleutel === 'prive.gezinsvoorkeur') &&
        kennisTechRuimte.data.items.some((x: { sleutel: string }) => x.sleutel === 'mijn-ruimte.technische-infrastructuur-en-orch'),
    );

    // Видалення власного джерела знань
    const verwRes = await roepRoute('/api/owner/agenten-systeem/kennis/verwijderen', userA, { sleutel: 'project.regels-notitie' });
    check('власне джерело знань коректно видаляється користувачем простору', verwRes.status === 200 && verwRes.data.verwijderd === true);
  } catch (err) {
    check('несподівана помилка під час інтеграційної перевірки AGENTEN-001', false, String((err as Error)?.stack || err));
  } finally {
    if (vorigOwnerEmail === undefined) delete process.env.OWNER_EMAIL;
    else process.env.OWNER_EMAIL = vorigOwnerEmail;
    if (vlagDBVoor) {
      await sys
        .query(`UPDATE app.feature_flags SET aan = $1, standaard = $2, gebruikers = $3 WHERE sleutel = $4`, [
          vlagDBVoor.aan,
          vlagDBVoor.standaard,
          vlagDBVoor.gebruikers,
          AGENTEN_SYSTEEM_VLAG,
        ])
        .catch(() => undefined);
    }
    if (ownerOrigineel) {
      await sys.query("UPDATE app.records SET data = $2 WHERE tbl = 'users' AND id = $1", [userOwner, ownerOrigineel]).catch(() => undefined);
    }
    const testUsers = bestaandeEigenaar ? [userA, userB] : [userA, userB, userOwner];
    if (clients.length) {
      await sys
        .query("DELETE FROM app.ai_toegang WHERE soort = 'mcp-koppeling' AND onderwerp_id IN (SELECT id::text FROM app.mcp_oauth_tokens WHERE client_id = ANY($1))", [clients])
        .catch(() => undefined);
      await sys.query('DELETE FROM app.mcp_oauth_clients WHERE client_id = ANY($1)', [clients]).catch(() => undefined);
    }
    for (const tabel of [
      'app.ai_automatisering_runs',
      'app.ai_automatisering_stromen',
      'app.ai_samenwerking_stappen',
      'app.ai_samenwerking_sessies',
      'app.ai_kennis_bronnen',
      'app.ai_agent_instellingen',
      'app.connector_v2_voorkeur',
      'app.ai_toegang',
    ]) {
      await sys.query(`DELETE FROM ${tabel} WHERE user_id = ANY($1)`, [testUsers]).catch(() => undefined);
    }
    await sys.query('DELETE FROM app.connector_tool_calls WHERE owner_id = ANY($1)', [testUsers]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1)", [testUsers]).catch(() => undefined);
  }

  await closePool();
  return einde();
}
