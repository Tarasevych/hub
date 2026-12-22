// AANBOD-001 — перевірка вітрини товарів/послуг без окремого магазину:
// модель, безпечний HTML-рендер під VITRINE_CSP, прапорець, ізоляція (userId, ruimte),
// замовлення в CRM (клієнт + угода verkoopkans + ecosysteem_koppelingen + сповіщення з /klanten?klant=...)
// та безшовний перехід у бронювання /afspraak/<slug>?aanbod=... (підзадача A).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import {
  behandelPubliekeAanbodBestelling,
  behandelPubliekeAanbodLijst,
  createSiteBouwerAanbodRoutes,
  geheugenSiteBouwerAanbodOpslag,
  maakStandaardCrmVerbinding,
} from '../../backend/sitebouwer-aanbod';
import { VITRINE_CSP, behandelVitrineVerzoek, geheugenSiteBouwerVitrineOpslag } from '../../backend/sitebouwer-vitrine';
import { Klantfout } from '../../backend/klantrelatiebeheer-invoer';
import {
  bouwAfspraakHrefVoorAanbod,
  renderAanbodKaartHtml,
  valideerAanbodBestelling,
  valideerAanbodInvoer,
} from '../../shared/sitebouwer-aanbod-model';
import { compileerSiteNaarStatisch } from '../../shared/sitebouwer-compiler';
import { VLAG_REGELS } from '../../shared/vlaggen';
import { UI_ELEMENTEN } from '../../shared/zoek-ui-knoppen.generated';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const parseJson = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

export async function main(): Promise<number> {
  const { check, einde } = checker('aanbod-001-vitrine-crm-afspraak');
  const ladeA = { userId: 'u-eigenaar-a', ruimte: 'prive' as const };
  const ladeTech = { userId: 'u-eigenaar-a', ruimte: 'technisch' as const };
  const ladeB = { userId: 'u-eigenaar-b', ruimte: 'prive' as const };

  // 1. Модель і валідація карток + захист від небезпечного afspraakSlug та XSS
  const ongeldigAfspraak = valideerAanbodInvoer({
    titel: 'Консультація',
    soort: 'dienst',
    prijsCent: 4500,
    bestelDoel: 'afspraak',
    afspraakSlug: '../admin/hack',
  });
  const geldigAfspraakInvoer = valideerAanbodInvoer({
    titel: 'Юридична консультація <script>alert(1)</script>',
    samenvatting: 'Онлайн-зустріч на 45 хвилин <img onerror=alert(1)>',
    soort: 'dienst',
    prijsCent: 6500,
    valuta: 'EUR',
    bestelDoel: 'afspraak',
    afspraakSlug: 'yur-konsultaciia',
  });
  check(
    'valideerAanbodInvoer відхиляє небезпечний afspraakSlug і пропускає чисту картку послуги',
    !ongeldigAfspraak.ok
      && ongeldigAfspraak.code === 'AFSPRAAK_SLUG_ONGELDIG'
      && geldigAfspraakInvoer.ok
      && geldigAfspraakInvoer.waarde.afspraakSlug === 'yur-konsultaciia',
  );

  // 2. Безпечний HTML-рендер карток (без XSS, без inline JS, під VITRINE_CSP)
  const siteOpslag = geheugenSiteBouwerOpslag();
  const vitrineOpslag = geheugenSiteBouwerVitrineOpslag(siteOpslag);
  const aanbodOpslag = geheugenSiteBouwerAanbodOpslag(siteOpslag);

  const siteDoc = await siteOpslag.maakSite(ladeA, {
    titel: 'Студія Послуг',
    slug: 'studio-poslug',
    taal: 'uk',
  });
  const prodKaart = await aanbodOpslag.slaItemOp(ladeA, siteDoc.site.id, {
    slug: 'paket-start',
    titel: 'Стартовий пакет налаштування',
    samenvatting: 'Повний запуск робочого простору під ключ.',
    soort: 'product',
    prijsCent: 14900,
    valuta: 'EUR',
    bestelDoel: 'crm',
  });
  const afspraakKaart = await aanbodOpslag.slaItemOp(ladeA, siteDoc.site.id, {
    slug: 'konsultaciia-30',
    titel: 'Експрес-консультація 30 хв',
    samenvatting: 'Швидкий розбір вашого запиту.',
    soort: 'dienst',
    prijsCent: 3500,
    valuta: 'EUR',
    bestelDoel: 'afspraak',
    afspraakSlug: 'ekspres-30',
  });

  const htmlCrm = renderAanbodKaartHtml(prodKaart, { taal: 'uk', siteId: siteDoc.site.id, siteSlug: siteDoc.site.slug });
  const htmlAfspraak = renderAanbodKaartHtml(afspraakKaart, { taal: 'uk', siteSlug: siteDoc.site.slug });
  const xssHtml = renderAanbodKaartHtml({
    ...prodKaart,
    titel: 'Назва <script>alert(1)</script>',
    samenvatting: 'Опис <img src=x onerror=alert(1)>',
  });
  const verwachteAfspraakHref = bouwAfspraakHrefVoorAanbod(afspraakKaart);

  check(
    'renderAanbodKaartHtml формує безпечні картки для CRM і бронювання без XSS та inline-скриптів',
    htmlCrm.includes('action="/api/vitrine/aanbod/bestellen"')
      && htmlCrm.includes('name="website"')
      && htmlAfspraak.includes(`href="${verwachteAfspraakHref}"`)
      && verwachteAfspraakHref === '/afspraak/ekspres-30?aanbod=konsultaciia-30'
      && !xssHtml.includes('<script>')
      && !xssHtml.includes('<img')
      && xssHtml.includes('&lt;script&gt;'),
  );

  // Додаємо картки на сторінку, публікуємо сайт і перевіряємо статичну компіляцію + behandelVitrineVerzoek
  const pag = siteDoc.paginas[0];
  await siteOpslag.bewaarPagina(ladeA, {
    siteId: siteDoc.site.id,
    paginaId: pag.id,
    verwachteVersie: pag.versie,
    secties: [
      ...pag.secties,
      {
        id: 'sec-aanbod',
        naam: 'Вітрина послуг',
        semantiek: 'section',
        indeling: 'raster',
        kolommen: 2,
        maxBreedtePx: 1140,
        minHoogtePx: 180,
        paddingY: 32,
        paddingX: 20,
        gapPx: 20,
        achtergrond: '#ffffff',
        kinderen: [
          { id: 'el-aanbod-1', soort: 'kaart', tekst: prodKaart.titel, aanbodSlug: prodKaart.slug, stijl: {} },
          { id: 'el-aanbod-2', soort: 'kaart', tekst: afspraakKaart.titel, aanbodSlug: afspraakKaart.slug, stijl: {} },
        ],
      },
    ],
  });
  await siteOpslag.publiceerSite(ladeA, siteDoc.site.id, 'Публікація з вітриною');

  const reloaded = await siteOpslag.laadSite(ladeA, siteDoc.site.id);
  const compiled = compileerSiteNaarStatisch(reloaded!.doc, { aanbodItems: [prodKaart, afspraakKaart] });
  const vitrineRes = await behandelVitrineVerzoek(
    { host: 'hub.tarasevych.com', pad: '/', methode: 'GET', slugFallback: siteDoc.site.slug },
    { vitrineOpslag, siteOpslag, aanbodOpslag },
  );
  check(
    'публічна вітрина рендерить картки товарів/послуг із суворим VITRINE_CSP',
    Boolean(compiled.bestanden['index.html'])
      && compiled.bestanden['index.html'].includes('sb-aanbod-kaart')
      && vitrineRes.status === 200
      && vitrineRes.headers['Content-Security-Policy'] === VITRINE_CSP
      && vitrineRes.body.includes('/api/vitrine/aanbod/bestellen')
      && vitrineRes.body.includes('/afspraak/ekspres-30?aanbod=konsultaciia-30'),
  );

  // 3. Маршрути власника: прапорець + ізоляція (userId, ruimte) + аудит
  const ownerAudit: Array<{ action: string }> = [];
  let vlagStaat = false;
  const routesUit = createSiteBouwerAanbodRoutes({
    requireSession: async () => ({ user: { id: ladeA.userId } }),
    vlagAan: async () => vlagStaat,
    opslag: aanbodOpslag,
    ladeFn: async () => ladeA,
    auditFn: (async (e: { action: string }) => { ownerAudit.push(e); }) as never,
    rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
  });

  const deniedRes = await routesUit['POST /api/owner/sitebouwer/aanbod/lijst'][0]({
    event: {},
    body: { siteId: siteDoc.site.id },
  });
  vlagStaat = true;
  const listARes = await routesUit['POST /api/owner/sitebouwer/aanbod/lijst'][0]({
    event: {},
    body: { siteId: siteDoc.site.id },
  });
  const listBItems = await aanbodOpslag.lijstItems(ladeB, siteDoc.site.id).catch(() => null);
  const listTechItems = await aanbodOpslag.lijstItems(ladeTech, siteDoc.site.id).catch(() => null);

  check(
    'власницькі маршрути захищені прапорцем (403 VLAG_UIT) та ізольовані за (userId, ruimte)',
    deniedRes.statusCode === 403
      && parseJson(deniedRes.body).error === 'VLAG_UIT'
      && listARes.statusCode === 200
      && (parseJson(listARes.body).items as unknown[]).length === 2
      && listBItems === null
      && listTechItems === null,
  );

  // 4. Публічний перелік + дія «Замовити» в CRM (створює клієнта + угоду + зв'язок + подію + meld з /klanten?klant=...)
  const pubListRes = await behandelPubliekeAanbodLijst(
    { event: { headers: {}, queryStringParameters: { siteSlug: siteDoc.site.slug } }, body: {} },
    { opslag: aanbodOpslag, vlagPubliekAan: async () => true, rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }) },
  );
  const spamRes = await behandelPubliekeAanbodBestelling(
    { event: { headers: {} }, body: { siteSlug: siteDoc.site.slug, itemSlug: prodKaart.slug, website: 'http://spam.invalid' } },
    { opslag: aanbodOpslag, vlagPubliekAan: async () => true, rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }) },
  );

  const crmKlanten: Array<{ id: string; naam: string; mail: string; organisatie: string; telefoon: string; aangemaakt: number }> = [];
  const crmKansen: Array<{ id: string; klantId: string; titel: string; centen: number; fase: string }> = [];
  const crmContacten: Array<{ id: string; klantId: string; kansId: string; kanaal: string; tekst: string }> = [];
  const koppelingen: Array<{ bron: unknown; doel: unknown; relatie: string; metadata?: Record<string, unknown> }> = [];
  const gebeurtenissen: Array<{ soort?: string; link?: string; bericht?: string; meta?: Record<string, unknown> }> = [];
  const meldingen: Array<{ userId: string; kind: string; title: string; message: string; link?: string }> = [];
  const pubAudit: Array<{ action: string }> = [];

  const echteCrmVerbinding = maakStandaardCrmVerbinding({
    leesKlantgegevensFn: async () => ({
      klanten: crmKlanten,
      kansen: [],
      momenten: [],
      taken: [],
    }),
    schrijfKlantopdrachtFn: async (_lade, bewerking, velden) => {
      if (bewerking === 'klant') {
        const id = `klant-uuid-${100 + crmKlanten.length + 1}`;
        crmKlanten.push({
          id,
          naam: String(velden.naam || ''),
          mail: String(velden.mail || ''),
          organisatie: String(velden.organisatie || ''),
          telefoon: String(velden.telefoon || ''),
          aangemaakt: Date.now(),
        });
        return { id };
      }
      if (bewerking === 'kans') {
        const id = `kans-uuid-${crmKansen.length + 1}`;
        crmKansen.push({
          id,
          klantId: String(velden.klantId || ''),
          titel: String(velden.titel || ''),
          centen: Number(velden.centen || 0),
          fase: String(velden.fase || 'aanvraag'),
        });
        return { id };
      }
      if (bewerking === 'contact') {
        const id = `contact-uuid-${crmContacten.length + 1}`;
        crmContacten.push({
          id,
          klantId: String(velden.klantId || ''),
          kansId: String(velden.kansId || ''),
          kanaal: String(velden.kanaal || ''),
          tekst: String(velden.tekst || ''),
        });
        return { id };
      }
      return { id: 'overig' };
    },
  });

  const crmBestelRes = await behandelPubliekeAanbodBestelling(
    {
      event: { headers: {} },
      body: {
        siteSlug: siteDoc.site.slug,
        itemSlug: prodKaart.slug,
        klantNaam: 'Олена Коваленко',
        klantEmail: 'olena@example.com',
        klantTelefoon: '+380671112233',
        opmerking: 'Потрібен запуск до понеділка',
      },
    },
    {
      opslag: aanbodOpslag,
      vlagPubliekAan: async () => true,
      rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
      crmVerbinding: echteCrmVerbinding,
      koppelingFn: (async (_lade: unknown, p: { bron: unknown; doel: unknown; relatie: string; metadata?: Record<string, unknown> }) => {
        koppelingen.push(p);
        return {} as never;
      }) as never,
      gebeurtenisFn: (async (_lade: unknown, inv: { soort?: string; link?: string; bericht?: string; meta?: Record<string, unknown> }) => {
        gebeurtenissen.push(inv);
        return {} as never;
      }) as never,
      meldFn: (async (userId: string, kind: string, title: string, message: string, link?: string) => {
        meldingen.push({ userId, kind, title, message, link });
      }) as never,
      auditFn: (async (e: { action: string }) => { pubAudit.push(e); }) as never,
    },
  );
  const crmJson = parseJson(crmBestelRes.body);

  // Повторне замовлення тим самим клієнтом має знайти наявного клієнта в реальній maakStandaardCrmVerbinding
  const crmBestelHerhaalRes = await behandelPubliekeAanbodBestelling(
    {
      event: { headers: {} },
      body: {
        siteSlug: siteDoc.site.slug,
        itemSlug: prodKaart.slug,
        klantNaam: 'Олена Коваленко',
        klantEmail: 'olena@example.com',
        opmerking: 'Друге замовлення',
      },
    },
    {
      opslag: aanbodOpslag,
      vlagPubliekAan: async () => true,
      rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
      crmVerbinding: echteCrmVerbinding,
      koppelingFn: (async () => ({}) as never) as never,
      gebeurtenisFn: (async () => ({}) as never) as never,
      meldFn: (async () => undefined) as never,
      auditFn: (async () => undefined) as never,
    },
  );
  const crmHerhaalJson = parseJson(crmBestelHerhaalRes.body);

  check(
    'дія «Замовити» через реальну maakStandaardCrmVerbinding створює і знаходить клієнта + угоду + контакт + звʼязок + сповіщення з /klanten?klant=...',
    pubListRes.statusCode === 200
      && (parseJson(pubListRes.body).items as unknown[]).length === 2
      && spamRes.statusCode === 400
      && parseJson(spamRes.body).error === 'HONEYPOT_GETRIGGERD'
      && crmBestelRes.statusCode === 200
      && crmJson.ok === true
      && crmJson.doel === 'crm'
      && crmJson.klantId === 'klant-uuid-101'
      && crmJson.kansId === 'kans-uuid-1'
      && crmJson.klantHref === '/klanten?klant=klant-uuid-101'
      && crmBestelHerhaalRes.statusCode === 200
      && crmHerhaalJson.bestaandKlant === true
      && crmHerhaalJson.klantId === 'klant-uuid-101'
      && crmKlanten.length === 1
      && crmKansen.length === 2 && crmKansen[0].centen === 14900 && crmKansen[0].fase === 'aanvraag'
      && crmContacten.length === 2 && crmContacten[0].kanaal === 'website'
      && koppelingen.length === 1
      && gebeurtenissen.length === 1 && gebeurtenissen[0].soort === 'vitrine.aanbod.bestelling'
      && meldingen.length === 1 && meldingen[0].kind === 'vitrine.aanbod.bestelling'
      && String(meldingen[0].link || '').includes('/klanten?klant=klant-uuid-101')
      && pubAudit.some((a) => a.action === 'vitrine.aanbod.bestelling'),
  );

  // 4b. Закрита ключова скринька CRM не ламає замовлення та зберігає контакти в meta.wachtendeAanvraag і в meld(...)
  const kluisDichtRes = await behandelPubliekeAanbodBestelling(
    {
      event: { headers: {} },
      body: {
        siteSlug: siteDoc.site.slug,
        itemSlug: prodKaart.slug,
        klantNaam: 'Тарас Шевченко',
        klantEmail: 'taras@example.com',
        klantTelefoon: '+380509998877',
        opmerking: 'Передзвонити після 15:00',
      },
    },
    {
      opslag: aanbodOpslag,
      vlagPubliekAan: async () => true,
      rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
      crmVerbinding: {
        async maakOfKoppelBestelling() {
          throw new Klantfout('SLEUTELKLUIS_GESLOTEN', 423);
        },
      },
      gebeurtenisFn: (async (_l: unknown, inv: { soort?: string; bericht?: string; meta?: Record<string, unknown> }) => {
        gebeurtenissen.push(inv);
        return {} as never;
      }) as never,
      meldFn: (async (userId: string, kind: string, title: string, message: string, link?: string) => {
        meldingen.push({ userId, kind, title, message, link });
      }) as never,
      auditFn: (async () => undefined) as never,
    },
  );
  const laatsteGeb = gebeurtenissen[gebeurtenissen.length - 1];
  const wachtende = laatsteGeb?.meta?.wachtendeAanvraag as Record<string, unknown> | undefined;
  const laatsteMeld = meldingen[meldingen.length - 1];
  check(
    'закрите сховище ключів повертає crmStatus=wacht_op_kluis і зберігає контакти заявки в meta.wachtendeAanvraag та meld(...)',
    kluisDichtRes.statusCode === 200
      && parseJson(kluisDichtRes.body).crmStatus === 'wacht_op_kluis'
      && Boolean(wachtende)
      && wachtende?.klantEmail === 'taras@example.com'
      && wachtende?.klantTelefoon === '+380509998877'
      && wachtende?.opmerking === 'Передзвонити після 15:00'
      && meldingen.length === 2
      && String(laatsteMeld?.message || '').includes('taras@example.com')
      && String(laatsteMeld?.message || '').includes('+380509998877')
      && String(laatsteMeld?.message || '').includes('Передзвонити після 15:00'),
  );

  // 5. Дія «Замовити» для bestel_doel=afspraak веде прямо на /afspraak/<slug>?aanbod=...
  const afspraakBestelRes = await behandelPubliekeAanbodBestelling(
    {
      event: { headers: {} },
      body: {
        siteSlug: siteDoc.site.slug,
        itemSlug: afspraakKaart.slug,
      },
    },
    {
      opslag: aanbodOpslag,
      vlagPubliekAan: async () => true,
      rateLimitFn: async () => ({ ok: true, remaining: 99, retryAfter: 0 }),
      gebeurtenisFn: (async (_l: unknown, inv: { soort?: string; meta?: Record<string, unknown> }) => {
        gebeurtenissen.push(inv);
        return {} as never;
      }) as never,
      auditFn: (async (e: { action: string }) => { pubAudit.push(e); }) as never,
    },
  );
  const afspraakJson = parseJson(afspraakBestelRes.body);
  check(
    'дія «Замовити» з bestel_doel=afspraak повертає безпечний перехід /afspraak/<slug>?aanbod=... і фіксує подію',
    afspraakBestelRes.statusCode === 200
      && afspraakJson.ok === true
      && afspraakJson.doel === 'afspraak'
      && afspraakJson.afspraakHref === '/afspraak/ekspres-30?aanbod=konsultaciia-30'
      && pubAudit.some((a) => a.action === 'vitrine.aanbod.afspraak_doorverwezen'),
  );

  // 6. Перевірка валідації клієнтських даних замовлення
  const leegNaam = valideerAanbodBestelling({ klantNaam: '' });
  const foutEmail = valideerAanbodBestelling({ klantNaam: 'Тест', klantEmail: 'ne-email' });
  check(
    'valideerAanbodBestelling вимагає імʼя й перевіряє формат електронної пошти',
    !leegNaam.ok && leegNaam.code === 'KLANT_NAAM_VEREIST'
      && !foutEmail.ok && foutEmail.code === 'KLANT_EMAIL_ONGELDIG',
  );

  // 7. Міграція 0378, права, прапорець у vlaggen.ts, каталог пошуку, мовний закон і відсутність position: fixed
  const sql0378 = readFileSync(join(process.cwd(), 'migrations/0378_sitebouwer_aanbod_kaart_v1.sql'), 'utf8');
  const rechtenSql = readFileSync(join(process.cwd(), 'migrations/rechten.sql'), 'utf8');
  const nieuweBestanden = [
    'migrations/0378_sitebouwer_aanbod_kaart_v1.sql',
    'shared/sitebouwer-aanbod-model.ts',
    'backend/sitebouwer-aanbod.ts',
    'src/sitebouwer/BouwerAanbodPaneel.tsx',
    'src/sitebouwer/sitebouwer.css',
  ];
  const heeftRu = nieuweBestanden.some((pad) => RU_LETTERS.test(readFileSync(join(process.cwd(), pad), 'utf8')));
  const cssTekst = readFileSync(join(process.cwd(), 'src/sitebouwer/sitebouwer.css'), 'utf8');
  const heeftAanbodInZoek = UI_ELEMENTEN.some(
    (e) => e.bestand === 'src/sitebouwer/BouwerAanbodPaneel.tsx' && e.dienst === 'hub' && e.tab === 'sites',
  );
  const heeftStudioInZoek = UI_ELEMENTEN.some(
    (e) => e.bestand === 'src/sitebouwer/BouwerWerkplaats.tsx' && e.dienst === 'hub' && e.tab === 'sites',
  );
  check(
    'міграція 0378, права, vlaggen.ts, каталог пошуку (BouwerAanbodPaneel + BouwerStudio на hub/sites), чиста мова й без position: fixed',
    sql0378.includes('app.sitebouwer_aanbod_items')
      && sql0378.includes('FORCE ROW LEVEL SECURITY')
      && /'sitebouwer-aanbod-v1'[\s\S]*false\s*,\s*false/.test(sql0378)
      && rechtenSql.includes('app.sitebouwer_aanbod_items')
      && Boolean(VLAG_REGELS['sitebouwer-aanbod-v1'])
      && heeftAanbodInZoek
      && heeftStudioInZoek
      && !heeftRu
      && !/position:\s*fixed/i.test(cssTekst),
  );

  return einde();
}
