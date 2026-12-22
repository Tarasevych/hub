// SITEBOUWER-006 — перевірка SQL/jsonb-прив’язок pgSiteBouwerOpslag (фікс 500), колізій slug,
// моделі HostSiteOntwerp, сховища та маршрутів живого редактора нашого існуючого сайту Mijn Ruimte.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { maakPgSiteBouwerOpslag, SiteBouwerFout } from '../../backend/sitebouwer-opslag';
import { geheugenHostOntwerpOpslag, maakPgHostOntwerpOpslag } from '../../backend/sitebouwer-host-opslag';
import { createSiteBouwerHostRoutes } from '../../backend/sitebouwer-host-routes';
import {
  HOST_SITE_SCHEMA,
  herstelHostPagina,
  maakLeegHostOntwerp,
  pasHostElementOverrideToe,
  valideerHostOntwerp,
  verplaatsHostSectie,
  verwijderHostElementOverride,
  verwijderHostSectie,
  voegHostSectieToe,
} from '../../shared/sitebouwer-host-model';
import { maakSectieVanSjabloon, themaVoor } from '../../shared/sitebouwer-sjablonen';
import {
  bepaalDomHrefInvoerActie,
  berekenElementSleutel,
  berekenSelectieKaderRect,
  bouwCustomPaginaUrl,
  bouwUrlZonderSbEdit,
  magTekstInlineVervangen,
} from '../../src/sitebouwer/HostDomApplicator';
import type { SiteDocument } from '../../shared/sitebouwer-model';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function controleerGeenDubbelJsonb(sql: string, params: unknown[]) {
  const matches = [...sql.matchAll(/\$(\d+)::jsonb/gi)];
  for (const m of matches) {
    const idx = Number(m[1]) - 1;
    const raw = params[idx];
    if (typeof raw !== 'string') {
      throw new Error(`$ ${m[1]}::jsonb очікує JSON-текст, отримано ${typeof raw}`);
    }
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error(`ПОДВІЙНИЙ JSON.stringify виявлено у параметрі $${m[1]}::jsonb: ${raw.slice(0, 60)}`);
    }
  }
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-006-host-bewerker');
  const ladeA = { userId: 'u-owner', ruimte: 'prive' };

  // 1. SQL/jsonb перевірка pgSiteBouwerOpslag (реальні запити, CHECK jsonb_typeof, SAVEPOINT, 23505, herstelRevisie)
  const siteId = randomUUID();
  const pagId = randomUUID();
  const revId = randomUUID();
  const sqlLog: Array<{ sql: string; params: unknown[] }> = [];
  let forceSlugCollisionOnce = true;
  let forceMetaSlugDuplicate = false;
  let storedSite = {
    id: siteId,
    slug: 'mijn-site-x',
    titel: 'Студія',
    beschrijving: '',
    taal: 'uk',
    status: 'concept',
    thema_json: themaVoor('harmony-warm') as unknown,
    talen_json: { talen: ['uk', 'nl'], standaard: 'uk' } as unknown,
    versie: 1,
    gepubliceerde_revisie_id: null as string | null,
    bijgewerkt_op: new Date().toISOString(),
  };
  let storedPages = [
    {
      id: pagId,
      pad: '/',
      titel: 'Головна',
      volgorde: 0,
      is_home: true,
      is_404: false,
      seo_json: { titel: 'Головна', beschrijving: '', _seoUitgebreid: { ogType: 'article' } } as Record<string, unknown>,
      secties_json: [] as unknown[],
      versie: 1,
    },
  ];
  let storedRevs: Array<{ id: string; site_id: string; bron: string; omschrijving: string; document_json: SiteDocument; aangemaakt_op: string }> = [];

  const mockPgQ = async (sql: string, params: unknown[] = []) => {
    sqlLog.push({ sql, params });
    controleerGeenDubbelJsonb(sql, params);
    const s = sql.replace(/\s+/g, ' ').trim();

    if (/^(SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)/i.test(s)) {
      return { rows: [], rowCount: 0 };
    }
    if (/SELECT 1 FROM app\.sitebouwer_sites WHERE slug/i.test(s)) {
      return { rows: [], rowCount: 0 };
    }
    if (/INSERT INTO app\.sitebouwer_sites/i.test(s)) {
      if (forceSlugCollisionOnce) {
        forceSlugCollisionOnce = false;
        const err = new Error('duplicate key value violates unique constraint') as Error & { code: string };
        err.code = '23505';
        throw err;
      }
      storedSite = {
        ...storedSite,
        slug: String(params[2]),
        titel: String(params[3]),
        beschrijving: String(params[4] ?? ''),
        taal: String(params[5] ?? 'uk'),
        thema_json: JSON.parse(String(params[6])),
        talen_json: params[7] ? JSON.parse(String(params[7])) : {},
      };
      return { rows: [storedSite], rowCount: 1 };
    }
    if (/INSERT INTO app\.sitebouwer_paginas/i.test(s)) {
      const nieuwPag = {
        id: pagId,
        pad: String(params[3]),
        titel: String(params[4]),
        volgorde: 0,
        is_home: true,
        is_404: false,
        seo_json: JSON.parse(String(params[5])),
        secties_json: JSON.parse(String(params[6])),
        versie: 1,
      };
      storedPages = [nieuwPag];
      return { rows: [nieuwPag], rowCount: 1 };
    }
    if (/INSERT INTO app\.sitebouwer_revisies/i.test(s)) {
      const r = {
        id: revId,
        site_id: String(params[0]),
        bron: s.includes("'publicatie'") ? 'publicatie' : 'handmatig',
        omschrijving: String(params[3] ?? ''),
        document_json: JSON.parse(String(params[4] ?? params[5])),
        aangemaakt_op: new Date().toISOString(),
      };
      storedRevs = [r, ...storedRevs];
      return { rows: [r], rowCount: 1 };
    }
    if (/SELECT COUNT\(\*\)::int AS c FROM app\.sitebouwer_revisies/i.test(s)) {
      return { rows: [{ c: storedRevs.length }], rowCount: 1 };
    }
    if (/FROM app\.sitebouwer_sites WHERE id = \$1/i.test(s)) {
      return { rows: [storedSite], rowCount: 1 };
    }
    if (/FROM app\.sitebouwer_paginas WHERE site_id = \$1/i.test(s) && /SELECT/i.test(s)) {
      return { rows: storedPages, rowCount: storedPages.length };
    }
    if (/FROM app\.sitebouwer_revisies WHERE site_id = \$1/i.test(s) && /SELECT id, site_id/i.test(s)) {
      return { rows: storedRevs, rowCount: storedRevs.length };
    }
    if (/UPDATE app\.sitebouwer_sites SET titel = \$4, beschrijving = \$5, slug = \$6/i.test(s)) {
      if (forceMetaSlugDuplicate) {
        const err = new Error('duplicate slug') as Error & { code: string };
        err.code = '23505';
        throw err;
      }
      storedSite = {
        ...storedSite,
        titel: String(params[3]),
        beschrijving: String(params[4]),
        slug: String(params[5]),
        taal: String(params[6]),
        thema_json: JSON.parse(String(params[7])),
        talen_json: JSON.parse(String(params[8])),
        versie: storedSite.versie + 1,
      };
      return { rows: [storedSite], rowCount: 1 };
    }
    if (/FROM app\.sitebouwer_paginas WHERE id = \$1/i.test(s)) {
      return { rows: storedPages, rowCount: storedPages.length };
    }
    if (/UPDATE app\.sitebouwer_paginas SET titel = \$5/i.test(s)) {
      storedPages[0] = {
        ...storedPages[0],
        titel: String(params[4]),
        pad: String(params[5]),
        seo_json: JSON.parse(String(params[6])),
        secties_json: JSON.parse(String(params[7])),
        versie: storedPages[0].versie + 1,
      };
      return { rows: [storedPages[0]], rowCount: 1 };
    }
    if (/SELECT document_json FROM app\.sitebouwer_revisies WHERE id = \$1/i.test(s)) {
      return { rows: storedRevs.filter((r) => r.id === params[0]), rowCount: 1 };
    }
    if (/UPDATE app\.sitebouwer_sites SET titel = \$4, beschrijving = \$5, taal = \$6/i.test(s)) {
      storedSite = {
        ...storedSite,
        titel: String(params[3]),
        beschrijving: String(params[4]),
        taal: String(params[5]),
        thema_json: JSON.parse(String(params[6])),
        talen_json: JSON.parse(String(params[7])),
        versie: storedSite.versie + 1,
      };
      return { rows: [storedSite], rowCount: 1 };
    }
    if (/DELETE FROM app\.sitebouwer_paginas/i.test(s) || /UPDATE app\.sitebouwer_paginas SET titel = \$4/i.test(s)) {
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE app\.sitebouwer_sites SET status = 'gepubliceerd'/i.test(s)) {
      storedSite = { ...storedSite, status: 'gepubliceerd', gepubliceerde_revisie_id: String(params[3]), versie: storedSite.versie + 1 };
      return { rows: [storedSite], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const pgOpslag = maakPgSiteBouwerOpslag(
    async (_lade, fn) => fn(mockPgQ),
    () => ({ query: mockPgQ }),
  );

  const gemaaktDoc = await pgOpslag.maakSite(ladeA, { titel: 'Тест Студія', sjabloonId: 'zakelijk', taal: 'uk' });
  check('pgSiteBouwerOpslag.maakSite працює без подвійного JSON.stringify та переборює 23505 slug через SAVEPOINT',
    Boolean(gemaaktDoc.site.id) && gemaaktDoc.paginas.length === 1 && sqlLog.some((x) => /SAVEPOINT sb_site_slug/i.test(x.sql)));

  forceMetaSlugDuplicate = true;
  let slugBezetCode = '';
  try {
    await pgOpslag.bewaarSiteMeta(ladeA, { siteId, verwachteVersie: 1, slug: 'zaenyato' });
  } catch (e) {
    slugBezetCode = e instanceof SiteBouwerFout ? e.code : '';
  }
  forceMetaSlugDuplicate = false;
  check('pgSiteBouwerOpslag.bewaarSiteMeta повертає 409 SLUG_BEZET при колізії 23505', slugBezetCode === 'SLUG_BEZET');

  const metaOk = await pgOpslag.bewaarSiteMeta(ladeA, { siteId, verwachteVersie: 1, titel: 'Оновлена студія' });
  check('pgSiteBouwerOpslag.bewaarSiteMeta передає чисті ::jsonb об’єкти', metaOk.titel === 'Оновлена студія' && metaOk.versie === 2);

  const pagOk = await pgOpslag.bewaarPagina(ladeA, {
    siteId,
    paginaId: pagId,
    verwachteVersie: 1,
    seo: { titel: 'SEO', beschrijving: 'Опис' },
    seoUitgebreid: { ogType: 'website', twitterCard: 'summary_large_image' },
    secties: gemaaktDoc.paginas[0].secties,
  });
  check('pgSiteBouwerOpslag.bewaarPagina зберігає _seoUitgebreid та інкрементує версію',
    pagOk.pagina.seoUitgebreid?.ogType === 'website' && pagOk.pagina.versie === 2);

  const hersteldDoc = await pgOpslag.herstelRevisie(ladeA, { siteId, revisieId: revId });
  check('pgSiteBouwerOpslag.herstelRevisie відновлює сайт у межах тієї ж транзакції без помилки jsonb',
    hersteldDoc.site.versie === 3 && hersteldDoc.paginas.length === 1);

  const pubUit = await pgOpslag.publiceerSite(ladeA, siteId);
  check('pgSiteBouwerOpslag.publiceerSite публікує сайт із чистим ::jsonb', pubUit.site.status === 'gepubliceerd');

  const badLoad = await pgOpslag.laadSite(ladeA, 'not-a-uuid');
  check('pgSiteBouwerOpslag.laadSite безпечно відкидає не-UUID без 22P02', badLoad === null);

  // 2. SQL/jsonb перевірка pgHostOntwerpOpslag
  let hostRow: { id: string; omgeving_sleutel: string; concept_json: unknown; gepubliceerd_json: unknown; status: string; versie: number } | null = null;
  let hostRevs: Array<{ id: string; ontwerp_id: string; bron: string; omschrijving: string; document_json: unknown; auteur_id: string; aangemaakt_op: string }> = [];
  const hostId = randomUUID();
  const hostMockQ = async (sql: string, params: unknown[] = []) => {
    controleerGeenDubbelJsonb(sql, params);
    const s = sql.replace(/\s+/g, ' ').trim();
    if (/^(BEGIN|COMMIT|ROLLBACK)/i.test(s)) return { rows: [], rowCount: 0 };
    if (/SELECT id, omgeving_sleutel/i.test(s) || /SELECT id, concept_json/i.test(s)) {
      return { rows: hostRow ? [hostRow] : [], rowCount: hostRow ? 1 : 0 };
    }
    if (/INSERT INTO app\.sitebouwer_host_ontwerpen/i.test(s)) {
      hostRow = {
        id: hostId,
        omgeving_sleutel: String(params[0]),
        concept_json: JSON.parse(String(params[1])),
        gepubliceerd_json: null,
        status: 'concept',
        versie: 1,
      };
      return { rows: [hostRow], rowCount: 1 };
    }
    if (/SELECT COUNT\(\*\)::int AS c FROM app\.sitebouwer_host_revisies/i.test(s)) {
      return { rows: [{ c: hostRevs.length }], rowCount: 1 };
    }
    if (/UPDATE app\.sitebouwer_host_ontwerpen SET concept_json = \$2::jsonb, gepubliceerd_json = \$2::jsonb/i.test(s)) {
      const parsed = JSON.parse(String(params[1]));
      hostRow = { ...hostRow!, concept_json: parsed, gepubliceerd_json: parsed, status: 'gepubliceerd', versie: hostRow!.versie + 1 };
      return { rows: [hostRow], rowCount: 1 };
    }
    if (/UPDATE app\.sitebouwer_host_ontwerpen SET concept_json = \$2::jsonb/i.test(s)) {
      const parsed = JSON.parse(String(params[1]));
      hostRow = { ...hostRow!, concept_json: parsed, versie: hostRow!.versie + 1 };
      return { rows: [hostRow], rowCount: 1 };
    }
    if (/INSERT INTO app\.sitebouwer_host_revisies/i.test(s)) {
      const r = {
        id: randomUUID(),
        ontwerp_id: String(params[0]),
        bron: s.includes("'publicatie'") ? 'publicatie' : s.includes("'reset'") ? 'reset' : s.includes("'handmatig'") ? 'handmatig' : String(params[1]),
        omschrijving: String(params[1] === 'publicatie' ? params[1] : params[2] ?? params[1]),
        document_json: JSON.parse(String(params[2] && s.includes("'publicatie'") ? params[2] : params[3] ?? params[2])),
        auteur_id: String(params[params.length - 1] ?? ''),
        aangemaakt_op: new Date().toISOString(),
      };
      hostRevs = [r, ...hostRevs];
      return { rows: [r], rowCount: 1 };
    }
    if (/SELECT id, ontwerp_id, bron/i.test(s)) {
      return { rows: hostRevs, rowCount: hostRevs.length };
    }
    return { rows: [], rowCount: 0 };
  };
  const pgHostOpslag = maakPgHostOntwerpOpslag(() => ({ query: hostMockQ }));
  const hInit = await pgHostOpslag.laadActief();
  check('pgHostOntwerpOpslag.laadActief ініціалізує чистий HostSiteOntwerp', hInit.concept.schema === HOST_SITE_SCHEMA && hInit.concept.versie === 1);
  const hBew = await pgHostOpslag.bewaarConcept({
    doc: pasHostElementOverrideToe(hInit.concept, 'hub:overview', { sleutel: 'h1', tekst: 'Новий заголовок', stijl: { tekstKleur: '#1d4ed8' } }),
    verwachteVersie: 1,
    auteurId: 'u-owner',
  });
  check('pgHostOntwerpOpslag.bewaarConcept зберігає перевизначення без подвійного JSON.stringify',
    hBew.concept.versie === 2 && hBew.concept.paginas['hub:overview']?.elementen.h1?.tekst === 'Новий заголовок');

  // 3. Чиста модель HostSiteOntwerp та валідація
  let model = maakLeegHostOntwerp();
  model = pasHostElementOverrideToe(model, 'hub:overview', {
    sleutel: '.mq-held h1',
    tekst: 'Мій Простір — наживо',
    href: 'https://hub.tarasevych.com/',
    stijl: { tekstKleur: '#0f172a', achtergrond: '#f8fafc', groottePx: 32, x: 10, y: -4 },
  });
  const sec1 = maakSectieVanSjabloon('cta-balk', 'uk', themaVoor('harmony-warm'));
  const sec2 = maakSectieVanSjabloon('kaart-3', 'uk', themaVoor('harmony-warm'));
  model = voegHostSectieToe(model, 'hub:overview', 'onder-held', sec1);
  model = voegHostSectieToe(model, 'hub:overview', 'onder-held', sec2);
  model = verplaatsHostSectie(model, 'hub:overview', sec2.id, -1);
  const volgVoor = model.paginas['hub:overview'].secties.find((s) => s.id === sec2.id)?.volgorde;
  check('HostSiteOntwerp: вставка й переміщення секцій працюють чисто', volgVoor === 0 && valideerHostOntwerp(model).ok);

  model = verwijderHostElementOverride(model, 'hub:overview', '.mq-held h1');
  model = verwijderHostSectie(model, 'hub:overview', sec1.id);
  check('HostSiteOntwerp: видалення правки елемента та секції працює чисто',
    !model.paginas['hub:overview'].elementen['.mq-held h1'] && model.paginas['hub:overview'].secties.length === 1);

  model = herstelHostPagina(model, 'hub:overview');
  check('HostSiteOntwerp: herstelHostPagina скидає сторінку', !model.paginas['hub:overview']);

  const onveilig = pasHostElementOverrideToe(maakLeegHostOntwerp(), 'hub:overview', {
    sleutel: 'a',
    href: 'javascript:alert(1)',
    stijl: { achtergrond: 'url(http://evil.invalid)' },
  });
  const ongeldigChk = valideerHostOntwerp(onveilig);
  check('valideerHostOntwerp відхиляє javascript: посилання й небезпечні кольори',
    !ongeldigChk.ok && ongeldigChk.fouten.some((f) => f.includes('HOST_HREF_ONVEILIG')) && ongeldigChk.fouten.some((f) => f.includes('HOST_KLEUR_ONGELDIG')));

  // 4. Маршрути живого редактора нашого сайту і контроль доступу
  const hostMem = geheugenHostOntwerpOpslag();
  const auditLogs: Array<{ action: string }> = [];
  let authUser: { id: string; role: string } | null = { id: 'u-owner', role: 'owner' };
  let flagOn = true;
  let pubFlagOn = true;
  const routes = createSiteBouwerHostRoutes({
    requireSession: async () => (authUser ? { user: authUser } : { errorCode: 'UNAUTHORIZED' }),
    vlagAan: async () => flagOn,
    vlagPubliekAan: async () => pubFlagOn,
    magBewerkenFn: async (u) => u.role === 'owner' || u.role === 'admin',
    opslag: hostMem,
    auditFn: async (a) => { auditLogs.push({ action: a.action }); },
    rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
  });

  const roep = async (routeKey: keyof typeof routes, body: unknown = {}) => {
    const fn = routes[routeKey][0];
    const res = await fn({ event: {}, body });
    return { status: res.statusCode, data: JSON.parse(res.body) };
  };

  // Звичайний учасник отримує 403 на зміну й не бачить чернетку
  authUser = { id: 'u-member', role: 'member' };
  const memberActief = await roep('POST /api/sitebouwer/host/actief');
  const memberBewaar = await roep('POST /api/owner/sitebouwer/host/bewaren', { doc: maakLeegHostOntwerp(), verwachteVersie: 1 });
  check('Звичайний користувач не має прав редагувати головний сайт (403 HOST_EDITOR_VERBODEN)',
    memberActief.status === 200 && memberActief.data.magBewerken === false && memberBewaar.status === 403 && memberBewaar.data.error === 'HOST_EDITOR_VERBODEN');

  // Власник може редагувати, запускати ШІ на льоту, публікувати, відновлювати ревізію й скидати
  authUser = { id: 'u-owner', role: 'owner' };
  const ownerActief = await roep('POST /api/sitebouwer/host/actief');
  check('Власник отримує концепт, ревізії і дозвіл magBewerken=true', ownerActief.data.magBewerken === true && Boolean(ownerActief.data.concept));

  const aiAnt = await roep('POST /api/owner/sitebouwer/host/ai', {
    opdracht: 'Додай секцію послуг із трьома картками',
    paginaSleutel: 'hub:overview',
    doc: ownerActief.data.concept,
    taal: 'uk',
  });
  check('ШІ-майстер на льоту генерує прев’ю розділу прямо для існуючої сторінки та зберігає вихідну тему',
    aiAnt.status === 200
    && aiAnt.data.voorbeeldDoc.paginas['hub:overview'].secties.length >= 1
    && Object.keys(aiAnt.data.voorbeeldDoc.thema || {}).length === 0);

  const customDocBase = {
    ...ownerActief.data.concept,
    aangepastePaginas: [{
      id: 'cpg_test_1',
      pad: '/cpg_test_1',
      titel: 'Послуги',
      volgorde: 0,
      isHome: false,
      seo: { titel: 'Послуги', beschrijving: '' },
      secties: [],
      versie: 1,
    }],
  };
  const aiCustomAnt = await roep('POST /api/owner/sitebouwer/host/ai', {
    opdracht: 'Додай секцію з трьома картками',
    paginaSleutel: 'hub:overview',
    customPaginaId: 'cpg_test_1',
    doc: customDocBase,
    taal: 'uk',
  });
  check('ШІ-майстер на льоту оновлює вибрану власну сторінку (customPaginaId)',
    aiCustomAnt.status === 200 && aiCustomAnt.data.voorbeeldDoc.aangepastePaginas[0].secties.length >= 1);

  const bewAnt = await roep('POST /api/owner/sitebouwer/host/bewaren', {
    doc: aiAnt.data.voorbeeldDoc,
    verwachteVersie: ownerActief.data.concept.versie,
    bron: 'ai',
  });
  check('Збереження чернетки нашого сайту проходить і записує ревізію + аудит',
    bewAnt.status === 200 && bewAnt.data.concept.versie === 2 && auditLogs.some((a) => a.action === 'owner.sitebouwer.host.bewaard'));

  const pubAnt = await roep('POST /api/owner/sitebouwer/host/publiceren', {});
  check('Публікація живих змін оновлює gepubliceerd для всіх відвідувачів',
    pubAnt.status === 200 && pubAnt.data.gepubliceerd.paginas['hub:overview'].secties.length >= 1);

  // Анонімний відвідувач тепер бачить лише опубліковану версію
  authUser = null;
  const anonActief = await roep('POST /api/sitebouwer/host/actief');
  check('Відвідувач без входу бачить лише опубліковане оформлення і не має доступу до редактора',
    anonActief.data.magBewerken === false && Boolean(anonActief.data.gepubliceerd) && !anonActief.data.concept);

  // Прапорець вимкнено -> 403 VLAG_UIT
  authUser = { id: 'u-owner', role: 'owner' };
  flagOn = false;
  const flagOffAnt = await roep('POST /api/owner/sitebouwer/host/publiceren', {});
  check('При вимкненому прапорці sitebouwer-v1 мутації відхиляються кодом 403 VLAG_UIT',
    flagOffAnt.status === 403 && flagOffAnt.data.error === 'VLAG_UIT');
  flagOn = true;

  const rstAnt = await roep('POST /api/owner/sitebouwer/host/reset', { ookPublicatie: true });
  check('Повний скид очищує чернетку й публікацію до стандартного вигляду сайту',
    rstAnt.status === 200 && rstAnt.data.gepubliceerd === null);

  // 4b. Захист React-вузлів і підтримка складених заголовків/кнопок у magTekstInlineVervangen (SB-VNEXT-18)
  const leafEl = { tagName: 'H1', children: [] } as unknown as HTMLElement;
  const samengesteldeKopEl = {
    tagName: 'H1',
    children: [{ tagName: 'EM', children: [] }],
  } as unknown as HTMLElement;
  const knopMetSvgEl = {
    tagName: 'BUTTON',
    children: [{ tagName: 'SVG', children: [{ tagName: 'PATH', children: [] }] }, { tagName: 'SPAN', children: [] }],
  } as unknown as HTMLElement;
  const wrapperMetDivEl = {
    tagName: 'DIV',
    children: [{ tagName: 'SPAN', children: [] }],
  } as unknown as HTMLElement;
  const kopMetStructuurEl = {
    tagName: 'H1',
    children: [{ tagName: 'SECTION', children: [] }],
  } as unknown as HTMLElement;
  const inputEl = { tagName: 'INPUT', children: [] } as unknown as HTMLElement;
  check(
    'magTekstInlineVervangen дозволяє текстові листи та складені заголовки/кнопки з <em>/<span>/<svg>, відхиляючи структурні блоки й input',
    magTekstInlineVervangen(leafEl)
      && magTekstInlineVervangen(samengesteldeKopEl)
      && magTekstInlineVervangen(knopMetSvgEl)
      && !magTekstInlineVervangen(wrapperMetDivEl)
      && !magTekstInlineVervangen(kopMetStructuurEl)
      && !magTekstInlineVervangen(inputEl),
  );

  // 4c. Координати рамки виділення відносно .sb-host-inhoud-schil / topbar та синхронізація URL ?sb_pag
  const schilBox = berekenSelectieKaderRect(
    { left: 140, top: 480, width: 220, height: 48 },
    { left: 100, top: 420 },
  );
  check('berekenSelectieKaderRect обчислює точні координати відносно .sb-host-inhoud-schil попри панелі редактора',
    schilBox.left === 40 && schilBox.top === 60 && schilBox.width === 220 && schilBox.height === 48);

  const bovenSchilBox = berekenSelectieKaderRect(
    { left: 60, top: 180, width: 300, height: 40 },
    { left: 60, top: 260 },
  );
  check('berekenSelectieKaderRect зберігає від’ємний top для елементів над .sb-host-inhoud-schil (наприклад .menu-start)',
    bovenSchilBox.left === 0 && bovenSchilBox.top === -80);

  const topbarBox = berekenSelectieKaderRect(
    { left: 1180, top: 54, width: 44, height: 44 },
    { left: 0, top: 40 },
  );
  check('berekenSelectieKaderRect коректно враховує зсув контейнера topbar (наприклад data-tech=aan)',
    topbarBox.left === 1180 && topbarBox.top === 14 && topbarBox.width === 44 && topbarBox.height === 44);

  check('bouwCustomPaginaUrl не чіпає звичайні вкладки hub без ?sb_pag при null',
    bouwCustomPaginaUrl('https://hub.tarasevych.com/notes?foo=1#sec', null) === null);
  check('bouwCustomPaginaUrl додає ?sb_pag при виборі власної сторінки та не дублює запис',
    bouwCustomPaginaUrl('https://hub.tarasevych.com/?sb_edit=1', 'cpg_abc') === '/?sb_edit=1&sb_pag=cpg_abc'
    && bouwCustomPaginaUrl('https://hub.tarasevych.com/?sb_edit=1&sb_pag=cpg_abc', 'cpg_abc') === null);
  check('bouwCustomPaginaUrl прибирає лише sb_pag при закритті власної сторінки',
    bouwCustomPaginaUrl('https://hub.tarasevych.com/?sb_edit=1&sb_pag=cpg_abc#top', null) === '/?sb_edit=1#top'
    && bouwCustomPaginaUrl('https://hub.tarasevych.com/?sb_pag=cpg_abc', null) === '/');
  check('bouwUrlZonderSbEdit прибирає ?sb_edit=1 при виході з редактора, зберігаючи інші параметри',
    bouwUrlZonderSbEdit('https://hub.tarasevych.com/?sb_edit=1&tab=overview#top') === '/?tab=overview#top'
    && bouwUrlZonderSbEdit('https://hub.tarasevych.com/?tab=overview') === null);
  check('bepaalDomHrefInvoerActie дає вільно набирати URL посимвольно без перетворення "h" на "#" до завершення вводу',
    bepaalDomHrefInvoerActie('').commitHref === '#'
    && bepaalDomHrefInvoerActie('h').draft === 'h' && bepaalDomHrefInvoerActie('h').commitHref === undefined
    && bepaalDomHrefInvoerActie('https://tarasevych.com').commitHref === 'https://tarasevych.com'
    && bepaalDomHrefInvoerActie('javascript:alert(1)').commitHref === undefined);

  // 4d. berekenElementSleutel для глибокого DOM (>7 рівнів) і довгих шляхів (>300 символів)
  const gScope = globalThis as unknown as { document?: unknown; CSS?: unknown };
  const prevDoc = gScope.document;
  const prevCss = gScope.CSS;
  try {
    const bodyNode = { tagName: 'BODY', classList: { contains: () => false }, children: [], parentElement: null, getAttribute: () => null, id: '' };
    const contentNode = { tagName: 'DIV', classList: { contains: (c: string) => c === 'canonical-content' }, children: [] as unknown[], parentElement: bodyNode, getAttribute: () => null, id: '' };
    let cur: { tagName: string; classList: { contains: (c: string) => boolean }; children: unknown[]; parentElement: unknown; getAttribute: () => string | null; id: string } = contentNode;
    for (let i = 0; i < 14; i++) {
      const child = { tagName: 'DIV', classList: { contains: () => false }, children: [] as unknown[], parentElement: cur, getAttribute: () => null, id: '' };
      const sibling = { tagName: 'DIV', classList: { contains: () => false }, children: [], parentElement: cur, getAttribute: () => null, id: '' };
      cur.children = [sibling, child];
      cur = child;
    }
    const deepBtn = { tagName: 'BUTTON', classList: { contains: () => false }, children: [], parentElement: cur, getAttribute: () => null, id: '' };
    cur.children = [deepBtn];
    gScope.document = { body: bodyNode };
    gScope.CSS = { escape: (s: string) => s };
    const sleutelDiep = berekenElementSleutel(deepBtn as unknown as HTMLElement);
    check('berekenElementSleutel зберігає якір .canonical-content на глибокому DOM (>7 рівнів) і не обрізає токен навпіл',
      sleutelDiep.startsWith('.canonical-content')
      && sleutelDiep.length <= 300
      && sleutelDiep.endsWith('button'));
  } finally {
    gScope.document = prevDoc;
    gScope.CSS = prevCss;
  }

  // 5. Мовний закон і заборонені CSS-правила у нових файлах
  const bestanden = [
    'shared/sitebouwer-host-model.ts',
    'backend/sitebouwer-host-opslag.ts',
    'backend/sitebouwer-host-routes.ts',
    'src/sitebouwer/HostDomApplicator.ts',
    'src/sitebouwer/HostSectieSlot.tsx',
    'src/sitebouwer/HostBewerkerSchil.tsx',
    'src/sitebouwer/sitebouwer.css',
  ];
  let heeftRu = false;
  let heeftVerbodenCss = false;
  for (const rel of bestanden) {
    const txt = readFileSync(join(process.cwd(), rel), 'utf8');
    if (RU_LETTERS.test(txt)) heeftRu = true;
    if (rel.startsWith('src/sitebouwer/') && (/!important/i.test(txt) || /position:\s*fixed/i.test(txt) || /zoom\s*:/i.test(txt))) {
      heeftVerbodenCss = true;
    }
  }
  check('Жодної російської літери (ЁёЪъЫыЭэ) у нових і змінених файлах', !heeftRu);
  check('Жодного position: fixed, zoom: або !important у src/sitebouwer/*', !heeftVerbodenCss);

  return einde();
}
