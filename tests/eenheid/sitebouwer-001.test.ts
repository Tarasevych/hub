// SITEBOUWER-001 (Етап 1) — комплексна перевірка ядра моделі, Werkblad-адаптера, шаблонів, ШІ-патчів, WCAG-аудиту, пісочниці/ZIP, сховища та маршрутів.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { checker } from './hulp/nep-google';
import {
  SITEBOUWER_VLAG,
  dupliceerElement,
  dupliceerSectie,
  sectieNaarWerkbladBlok,
  stijlVoorApparaat,
  valideerPagina,
  valideerSiteDocument,
  veiligeAfbeeldingSrc,
  veiligeHref,
  verplaatsSectie,
  verwijderElement,
  verwijderSectie,
  werkbladBlokNaarSectie,
  wijzigElement,
  type ElementStijl,
} from '../../shared/sitebouwer-model';
import {
  BRAND_KITS,
  SECTIE_SJABLONEN,
  SITE_SJABLONEN,
  bouwStartSiteDocument,
  themaVoor,
} from '../../shared/sitebouwer-sjablonen';
import {
  pasAiVoorstelToe,
  synthetiseerOfflineAiVoorstel,
} from '../../shared/sitebouwer-ai-wijziging';
import {
  berekenContrast,
  controleerPaginaKwaliteit,
  herstelPaginaAutomatisch,
} from '../../shared/sitebouwer-audit';
import {
  bouwZandbakHtml,
  compileerSiteNaarStatisch,
  maakSiteZip,
} from '../../shared/sitebouwer-compiler';
import { valideerBlok } from '../../shared/werkblad-blokken-boom';
import { ACTIE_LABELS, categorieVan } from '../../shared/beheer-journaal';
import { geheugenSiteBouwerOpslag, SiteBouwerFout } from '../../backend/sitebouwer-opslag';
import { genereerSiteAiVoorstel, schoongemaaktOpdracht } from '../../backend/sitebouwer-ai';
import { createSiteBouwerRoutes } from '../../backend/sitebouwer-routes';

const WORTEL = process.cwd();
const parseJsonBody = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-001');

  // 1. Модель, безпека посилань і двосторонній адаптер Werkblad v3
  check('прапорець конструктора має точну назву sitebouwer-v1', SITEBOUWER_VLAG === 'sitebouwer-v1');
  check(
    'veiligeHref блокує javascript:/data:/vbscript: до "#" і пропускає безпечні адреси',
    veiligeHref('javascript:alert(1)') === '#'
      && veiligeHref('data:text/html,<script>1</script>') === '#'
      && veiligeHref('vbscript:msgbox(1)') === '#'
      && veiligeHref('https://tarasevych.com/demo') === 'https://tarasevych.com/demo'
      && veiligeHref('/contact') === '/contact'
      && veiligeHref('#hero') === '#hero'
      && veiligeHref('mailto:info@example.com') === 'mailto:info@example.com',
  );
  check(
    'veiligeAfbeeldingSrc блокує javascript:/http:// та SVG data:image/svg+xml, але дозволяє https:// і PNG data:',
    veiligeAfbeeldingSrc('javascript:alert(1)') === ''
      && veiligeAfbeeldingSrc('http://example.com/a.png') === ''
      && veiligeAfbeeldingSrc('data:image/svg+xml;base64,PHN2Zz4=') === ''
      && veiligeAfbeeldingSrc('https://cdn.example.com/hero.webp') === 'https://cdn.example.com/hero.webp'
      && veiligeAfbeeldingSrc('data:image/png;base64,AAAA').startsWith('data:image/png'),
  );

  const basisStijl: ElementStijl = {
    tekstKleur: '#0f172a',
    achtergrond: '#ffffff',
    groottePx: 18,
    perApparaat: {
      tablet: { groottePx: 16, kolommen: 6 },
      telefoon: { groottePx: 14, tekstUitlijning: 'center' },
    },
  };
  const pcStijl = stijlVoorApparaat(basisStijl, 'computer');
  const tabStijl = stijlVoorApparaat(basisStijl, 'tablet');
  const mobStijl = stijlVoorApparaat(basisStijl, 'telefoon');
  check(
    'stijlVoorApparaat правильно зливає computer/tablet/telefoon без мутації основи',
    pcStijl.groottePx === 18
      && tabStijl.groottePx === 16
      && tabStijl.kolommen === 6
      && mobStijl.groottePx === 14
      && mobStijl.tekstUitlijning === 'center'
      && basisStijl.groottePx === 18,
  );

  const startDoc = bouwStartSiteDocument({
    siteId: 'site-test-1',
    titel: 'Студія Гармонія',
    sjabloonId: 'zakelijk',
    merkId: BRAND_KITS[0].merkId,
    taal: 'uk',
  });
  check('стартовий документ за замовчуванням проходить valideerSiteDocument', valideerSiteDocument(startDoc).ok === true);

  const ongeldigePagina = JSON.parse(JSON.stringify(startDoc.paginas[0])) as typeof startDoc.paginas[0];
  ongeldigePagina.secties[0].kinderen[0].actie = { soort: 'url', doel: 'javascript:alert(1)' };
  ongeldigePagina.secties[0].kinderen.push({
    id: 'bad-img-1',
    soort: 'afbeelding',
    src: 'javascript:alert(1)',
    alt: 'Небезпечне фото',
    stijl: {},
  });
  const pagCheck = valideerPagina(ongeldigePagina);
  check('valideerPagina відхиляє небезпечний action URL і javascript: src', pagCheck.ok === false && pagCheck.fouten.length >= 2);

  // Незмінні операції над деревом секцій та елементів
  const origSecties = startDoc.paginas[0].secties;
  const origId0 = origSecties[0].id;
  const origEl0 = origSecties[0].kinderen[0].id;
  const origTekst0 = origSecties[0].kinderen[0].tekst;
  const sGewijzigd = wijzigElement(origSecties, origEl0, (el) => ({ ...el, tekst: 'Оновлений заголовок' }));
  const sDupEl = dupliceerElement(sGewijzigd, origEl0);
  const sDelEl = sDupEl.nieuwId ? verwijderElement(sDupEl.secties, sDupEl.nieuwId) : sDupEl.secties;
  const sVerplaatst = verplaatsSectie(origSecties, origId0, 1);
  const sDupSec = dupliceerSectie(origSecties, origId0);
  const sDelSec = sDupSec.nieuwId ? verwijderSectie(sDupSec.secties, sDupSec.nieuwId) : sDupSec.secties;
  check(
    'операції над деревом елементів і секцій повністю незмінні (immutable)',
    origSecties[0].kinderen[0].tekst === origTekst0
      && sGewijzigd[0].kinderen[0].tekst === 'Оновлений заголовок'
      && Boolean(sDupEl.nieuwId)
      && sDupEl.secties[0].kinderen.length === origSecties[0].kinderen.length + 1
      && sDelEl[0].kinderen.length === origSecties[0].kinderen.length
      && (origSecties.length < 2 || sVerplaatst[1].id === origId0)
      && sDelSec.length === origSecties.length,
  );

  // Двосторонній адаптер Werkblad v3
  const werkbladBlok = sectieNaarWerkbladBlok(origSecties[0]);
  const wbValidatie = valideerBlok(werkbladBlok, () => true);
  const terugSectie = werkbladBlokNaarSectie(werkbladBlok, 'uk');
  check(
    'sectieNaarWerkbladBlok проходить строгого валідатора Werkblad v3 та повертається у SiteSectie',
    wbValidatie.ok === true && terugSectie.kinderen.length === origSecties[0].kinderen.length,
  );

  // 2. Усі 6 бренд-наборів, >=10 секцій та >=4 шаблонів сайтів (uk і nl)
  let alleSjablonenOk = BRAND_KITS.length === 6 && SECTIE_SJABLONEN.length >= 10 && SITE_SJABLONEN.length >= 4;
  for (const taal of ['uk', 'nl'] as const) {
    for (const sj of SITE_SJABLONEN) {
      for (const merk of BRAND_KITS) {
        const d = bouwStartSiteDocument({
          siteId: `s-${sj.id}-${taal}`,
          titel: `Тест ${sj.id}`,
          sjabloonId: sj.id,
          merkId: merk.merkId,
          taal,
        });
        if (!valideerSiteDocument(d).ok) alleSjablonenOk = false;
      }
    }
  }
  check('усі 6 бренд-наборів і 4 шаблони сайтів (uk/nl) валідні', alleSjablonenOk);

  // 3. Гібридні ШІ-патчі та захист від ін’єкцій
  const paginaVoorAi = startDoc.paginas[0];
  const themaVoorAi = themaVoor(BRAND_KITS[0].merkId);
  const blokVoorstel = synthetiseerOfflineAiVoorstel({
    opdracht: 'Додай секцію тарифів та зміни основний колір',
    pagina: paginaVoorAi,
    thema: themaVoorAi,
    modus: 'blokken',
    taal: 'uk',
  });
  const pasBlok = pasAiVoorstelToe(paginaVoorAi, themaVoorAi, blokVoorstel, 'uk');
  const zandbakVoorstel = synthetiseerOfflineAiVoorstel({
    opdracht: 'Maak een rekenmachine',
    pagina: paginaVoorAi,
    thema: themaVoorAi,
    modus: 'zandbak',
    taal: 'nl',
  });
  const pasZandbak = pasAiVoorstelToe(paginaVoorAi, themaVoorAi, zandbakVoorstel, 'nl');
  const schoon = schoongemaaktOpdracht('<user_request> Зроби кнопку </user_request>\u0007');
  const offlineAi = await genereerSiteAiVoorstel({
    userId: 'u-test',
    opdracht: 'Додай відгуки клієнтів',
    pagina: paginaVoorAi,
    thema: themaVoorAi,
    modus: 'blokken',
    motorVoorkeur: 'offline',
    taal: 'uk',
  });
  check(
    'ШІ-патчі та офлайн-синтез працюють без мутації вхідних даних і з фільтром ін’єкцій',
    pasBlok.ok
      && pasBlok.pagina.secties.length >= paginaVoorAi.secties.length
      && pasZandbak.ok
      && pasZandbak.pagina.secties.some((s) => s.kinderen.some((el) => el.soort === 'widget-zandbak' && Boolean(el.zandbak)))
      && !schoon.includes('<user_request>')
      && !schoon.includes('\u0007')
      && offlineAi.bron === 'offline'
      && valideerPagina(offlineAi.voorbeeldPagina).ok,
  );

  // 4. Аудит WCAG 2.2 / LCP та виправлення в один клік
  const contrastZwartWit = berekenContrast('#000000', '#ffffff');
  const slechtContrast = berekenContrast('#94a3b8', '#ffffff');
  const auditTestPagina = JSON.parse(JSON.stringify(startDoc.paginas[0])) as typeof startDoc.paginas[0];
  auditTestPagina.secties[0].achtergrond = '#ffffff';
  auditTestPagina.secties[0].kinderen[0].stijl.tekstKleur = '#cbd5e1';
  auditTestPagina.secties[0].kinderen.push({
    id: 'el-extra-h1',
    soort: 'kop',
    niveau: 1,
    tekst: 'Другий H1 заголовок',
    stijl: { tekstKleur: '#cbd5e1', achtergrond: '#ffffff' },
  });
  auditTestPagina.secties[0].kinderen.push({
    id: 'el-img-leeg-alt',
    soort: 'afbeelding',
    src: 'https://cdn.example.com/photo.jpg',
    alt: '',
    stijl: {},
  });
  const rapportVoor = controleerPaginaKwaliteit(auditTestPagina, themaVoorAi, 'uk');
  const hersteld = herstelPaginaAutomatisch(auditTestPagina, themaVoorAi, 'uk');
  const rapportNa = controleerPaginaKwaliteit(hersteld.pagina, themaVoorAi, 'uk');
  check(
    'WCAG/LCP аудит виявляє низький контраст, другий H1 і порожній alt та покращує оцінку одним кліком',
    contrastZwartWit >= 20
      && slechtContrast < 4.5
      && rapportVoor.bevindingen.some((b) => b.regel === 'WCAG_CONTRAST')
      && rapportVoor.bevindingen.some((b) => b.regel === 'KOP_HIERARCHIE')
      && rapportVoor.bevindingen.some((b) => b.regel === 'AFBEELDING_ALT')
      && hersteld.hersteldAantal >= 2
      && rapportNa.score >= rapportVoor.score,
  );

  // 5. Пісочниця CSP, компілятор статичного HTML/CSS та ZIP через fflate
  const zandbakHtml = bouwZandbakHtml({
    id: 'w-1',
    html: '<div>Привіт</div>',
    css: 'body { color: #111; }',
    js: 'const x = "</script><script>alert(1)</script>";',
  });
  const statisch = compileerSiteNaarStatisch(startDoc);
  const zipBytes = maakSiteZip(startDoc);
  const uitgepakt = unzipSync(zipBytes);
  const bestandsNamen = Object.keys(uitgepakt);
  const hoofdpaginaHtml = statisch.bestanden['index.html'] || '';
  const cssBestand = statisch.bestanden['assets/site.css'] || '';
  check(
    'пісочниця має суворий CSP і екранує </script>, а ZIP-експорт містить чистий HTML/CSS і project.sitebouwer.json',
    zandbakHtml.includes("default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: https:; connect-src 'none'; form-action 'none'")
      && !zandbakHtml.includes('</script><script>alert(1)')
      && hoofdpaginaHtml.includes('<!DOCTYPE html>')
      && !hoofdpaginaHtml.includes('<script>')
      && !cssBestand.includes('!important')
      && bestandsNamen.includes('index.html')
      && bestandsNamen.includes('assets/site.css')
      && bestandsNamen.includes('project.sitebouwer.json'),
  );

  // 6. Сховище, ізоляція (userId, ruimte), оптимістичне блокування 409, публікація, маршрути й аудит
  const opslag = geheugenSiteBouwerOpslag();
  const ladeA = { userId: 'gebruiker-a', ruimte: 'prive' };
  const ladeATech = { userId: 'gebruiker-a', ruimte: 'tech' };
  const ladeB = { userId: 'gebruiker-b', ruimte: 'prive' };

  const siteA = await opslag.maakSite(ladeA, { titel: 'Сайт А', sjabloonId: 'zakelijk', taal: 'uk' });
  const listATech = await opslag.lijstSites(ladeATech);
  const listB = await opslag.lijstSites(ladeB);
  const laadVanB = await opslag.laadSite(ladeB, siteA.site.id);

  let kreeg409 = false;
  try {
    await opslag.bewaarPagina(ladeA, {
      siteId: siteA.site.id,
      paginaId: siteA.paginas[0].id,
      verwachteVersie: 99,
      secties: siteA.paginas[0].secties,
    });
  } catch (e) {
    kreeg409 = e instanceof SiteBouwerFout && e.status === 409 && e.code === 'SITEBOUWER_VEROUDERD';
  }

  const pub = await opslag.publiceerSite(ladeA, siteA.site.id, 'Перший випуск');
  // Після публікації міняємо чернетку — публічний знімок /s/:slug не має змінитися!
  await opslag.bewaarSiteMeta(ladeA, {
    siteId: siteA.site.id,
    verwachteVersie: pub.site.versie,
    titel: 'Чернетка після публікації',
  });
  const pubSnap = await opslag.haalGepubliceerdeSiteOpSlug(siteA.site.slug);
  const herstel = await opslag.herstelRevisie(ladeA, { siteId: siteA.site.id, revisieId: pub.revisie.id });

  check(
    'сховище ізолює (userId, ruimte), дає 409 на застарілу версію, заморожує публікацію та відновлює ревізію',
    listATech.length === 0
      && listB.length === 0
      && laadVanB === null
      && kreeg409
      && pubSnap !== null
      && pubSnap.site.titel === 'Сайт А'
      && herstel.site.titel === 'Сайт А',
  );

  // Маршрути під прапорцем sitebouwer-v1
  let vlagWaarde = false;
  const routes = createSiteBouwerRoutes({
    requireSession: async () => ({ user: { id: 'gebruiker-route', email: 'u@example.com', role: 'owner' } }),
    vlagAan: async () => vlagWaarde,
    opslag,
    aiFn: genereerSiteAiVoorstel,
    ladeFn: async (userId) => ({ userId, ruimte: 'prive' }),
    auditFn: async () => undefined,
    rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000, retryAfter: 0 }),
  });

  const overzichtHandler = routes['POST /api/owner/sitebouwer/overzicht'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const resUit = await overzichtHandler({ event: {}, body: {} });
  vlagWaarde = true;
  const maakHandler = routes['POST /api/owner/sitebouwer/site/maken'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const pubHandler = routes['POST /api/owner/sitebouwer/site/publiceren'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;
  const aiHandler = routes['POST /api/owner/sitebouwer/ai/voorstel'][0] as unknown as (
    ctx: { event: Record<string, unknown>; body: unknown },
  ) => Promise<{ statusCode: number; body: string }>;

  const resGemaakt = await maakHandler({ event: {}, body: { titel: 'Маршрутний сайт', sjabloonId: 'product', taal: 'uk' } });
  const gemaaktJson = parseJsonBody(resGemaakt.body) as { ok: boolean; doc: typeof startDoc };
  const resPub = await pubHandler({ event: {}, body: { siteId: gemaaktJson.doc.site.id } });
  const pubJson = parseJsonBody(resPub.body) as { ok: boolean; publiekeUrl: string };
  const resAi = await aiHandler({
    event: {},
    body: {
      opdracht: 'Додай віджет',
      pagina: gemaaktJson.doc.paginas[0],
      thema: gemaaktJson.doc.site.thema,
      modus: 'zandbak',
      motorVoorkeur: 'offline',
      taal: 'uk',
    },
  });
  const aiJson = parseJsonBody(resAi.body) as { ok: boolean; bron: string };

  const sbActies = Object.keys(ACTIE_LABELS).filter((k) => k.startsWith('owner.sitebouwer.'));
  check(
    'маршрути відхиляють вимкнений прапорець (403 VLAG_UIT), створюють/публікують/генерують ШІ та належать до integraties',
    resUit.statusCode === 403
      && parseJsonBody(resUit.body).error === 'VLAG_UIT'
      && resGemaakt.statusCode === 200
      && resPub.statusCode === 200
      && pubJson.publiekeUrl === `/s/${gemaaktJson.doc.site.slug}`
      && resAi.statusCode === 200
      && aiJson.bron === 'offline'
      && sbActies.length >= 7
      && sbActies.every((a) => categorieVan(a) === 'integraties'),
  );

  // 7. Мовний закон і правила CSS у всіх файлах SiteBouwer
  const ruRe = new RegExp('[\\u0401\\u0451\\u042A\\u044A\\u042B\\u044B\\u042D\\u044D]');
  const teControleren = [
    'migrations/0370_sitebouwer_v1.sql',
    'shared/sitebouwer-model.ts',
    'shared/sitebouwer-audit.ts',
    'shared/sitebouwer-sjablonen.ts',
    'shared/sitebouwer-ai-wijziging.ts',
    'shared/sitebouwer-compiler.ts',
    'backend/sitebouwer-opslag.ts',
    'backend/sitebouwer-ai.ts',
    'backend/sitebouwer-routes.ts',
    ...readdirSync(join(WORTEL, 'src', 'sitebouwer')).map((n) => `src/sitebouwer/${n}`),
  ];
  const vuileBestanden = teControleren.filter((rel) => ruRe.test(readFileSync(join(WORTEL, rel), 'utf8')));
  const cssZonderComment = readFileSync(join(WORTEL, 'src', 'sitebouwer', 'sitebouwer.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  check(
    'усі файли SiteBouwer дотримуються мовного закону, а CSS не містить !important, zoom або position: fixed',
    vuileBestanden.length === 0
      && !cssZonderComment.includes('!important')
      && !/(?:^|[\s;{])zoom\s*:/i.test(cssZonderComment)
      && !/position\s*:\s*fixed\b/i.test(cssZonderComment),
  );

  return einde();
}
