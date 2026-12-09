// SITEBOUWER-001 (Етап 3) — комплексна перевірка SEO/OpenGraph/JSON-LD, перенаправлень 301/302 (без петель і ланцюжків),
// публічної вітрини (vitrine + VITRINE_CSP), відкритих AI Skills (SKILL.md), мосту Werkblad v3, ізоляції та прапорця.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  SCHEMA_SOORTEN,
  bouwPaginaSeoMetaHtml,
  genereerSeoOptimalisatieVoorstellen,
  pasAlleSeoVoorstellenToe,
  valideerRedirectRegel,
  voegRedirectVeiligToe,
  zoekRedirectVoorPad,
  type RedirectRegel,
} from '../../shared/sitebouwer-seo';
import {
  SITEBOUWER_AI_HULPMIDDELEN,
  genereerSiteBouwerSkillMd,
} from '../../shared/sitebouwer-vaardigheden';
import { bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import { valideerPagina, type SiteDocument, type SiteSectie } from '../../shared/sitebouwer-model';
import { valideerBlok } from '../../shared/werkblad-blokken-boom';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import {
  VITRINE_CSP,
  behandelVitrineVerzoek,
  createSiteBouwerVitrineRoutes,
  geheugenSiteBouwerVitrineOpslag,
} from '../../backend/sitebouwer-vitrine';
import {
  converteerSectieNaarWerkbladBlok,
  converteerWerkbladBlokNaarSectie,
  createSiteBouwerWerkbladRoutes,
} from '../../backend/sitebouwer-werkblad-brug';

const WORTEL = process.cwd();
const parseJson = (raw: string): Record<string, unknown> => JSON.parse(raw) as Record<string, unknown>;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-003');

  // 1. SEO, OpenGraph, Twitter, canonical, hreflang та екранування </script> у JSON-LD
  const doc = bouwStartSiteDocument({
    id: 'site-seo-1',
    titel: 'Студія Гармонія',
    slug: 'studio-harmony',
    sjabloonId: 'zakelijk',
    taal: 'uk',
  });
  const xssPagina = {
    ...doc.paginas[0],
    seo: {
      titel: 'Назва </script><script>alert(1)</script>',
      beschrijving: 'Опис для пошуку з тегом </script><img onerror=alert(1)>',
    },
  };
  const metaHtml = bouwPaginaSeoMetaHtml({
    doc,
    pagina: xssPagina,
    basisUrl: 'https://studio.example.com',
    seo: {
      schemaSoort: 'LocalBusiness',
      ogType: 'website',
      ogImage: 'https://cdn.example.com/cover.webp',
      twitterCard: 'summary_large_image',
      jsonLdData: {
        telephone: '+380441234567',
        evil: '</script><script>alert("xss")</script>',
      },
      alternates: [
        { taalCode: 'uk', href: 'https://studio.example.com/' },
        { taalCode: 'nl', href: 'https://studio.example.com/nl' },
        { taalCode: 'ru', href: 'javascript:alert(1)' },
      ],
    },
  });
  check(
    'bouwPaginaSeoMetaHtml формує OpenGraph, Twitter, canonical, hreflang, JSON-LD і безпечно екранує </script>',
    metaHtml.includes('<meta property="og:title"')
      && metaHtml.includes('<meta property="og:image" content="https://cdn.example.com/cover.webp"')
      && metaHtml.includes('<meta name="twitter:card" content="summary_large_image"')
      && metaHtml.includes('<link rel="canonical" href="https://studio.example.com" />')
      && metaHtml.includes('<link rel="alternate" hreflang="uk" href="https://studio.example.com/" />')
      && !metaHtml.includes('javascript:alert(1)')
      && metaHtml.includes('<script type="application/ld+json">')
      && !metaHtml.includes('</script><script>')
      && SCHEMA_SOORTEN.length === 7,
  );

  // 2. Перенаправлення 301/302: пошук, відхилення самопетель, циклів та ланцюжків
  const zelfLus = valideerRedirectRegel({ vanPad: '/oud', naarPad: '/oud/', statusCode: 301 });
  const gevaarlijkeUrl = valideerRedirectRegel({ vanPad: '/oud', naarPad: 'javascript:alert(1)', statusCode: 301 });
  const r1: RedirectRegel = { id: 'r1', vanPad: '/a', naarPad: '/b', statusCode: 301, actief: true };
  const r2: RedirectRegel = { id: 'r2', vanPad: '/b', naarPad: '/c', statusCode: 302, actief: true };
  const directCycle = valideerRedirectRegel({ vanPad: '/b', naarPad: '/a', statusCode: 301 }, [r1]);
  const ketenToevoeging = voegRedirectVeiligToe([r2], { vanPad: '/a', naarPad: '/b', statusCode: 301 });
  const drieStapCycle = voegRedirectVeiligToe([r1, r2], { vanPad: '/c', naarPad: '/a', statusCode: 301 });
  const afgeplat = voegRedirectVeiligToe([r2], { vanPad: '/a', naarPad: '/b', statusCode: 301 }, { platSlaan: true });
  const geldige = voegRedirectVeiligToe([], { vanPad: '/oude-pagina/', naarPad: '/nieuwe-pagina', statusCode: 301 });
  const gevondenRedirect = geldige.ok ? zoekRedirectVoorPad(geldige.regels, '/oude-pagina/?utm=test') : null;

  check(
    'рушій перенаправлень знаходить шляхи та блокує самопетлі, цикли, ланцюжки й небезпечні URL',
    !zelfLus.ok && zelfLus.code === 'REDIRECT_ZELFLUS'
      && !gevaarlijkeUrl.ok && gevaarlijkeUrl.code === 'REDIRECT_DOEL_ONGELDIG'
      && !directCycle.ok && directCycle.code === 'REDIRECT_LUS'
      && !ketenToevoeging.ok && ketenToevoeging.code === 'REDIRECT_KETEN'
      && !drieStapCycle.ok && drieStapCycle.code === 'REDIRECT_LUS'
      && afgeplat.ok && afgeplat.ketenAfgeplat && afgeplat.regel.naarPad === '/c'
      && gevondenRedirect !== null && gevondenRedirect.naarPad === '/nieuwe-pagina' && gevondenRedirect.statusCode === 301,
  );

  // 3. SEO-оптимізатор «До / Після»
  const seoTestDoc = bouwStartSiteDocument({
    id: 'site-opt-1',
    titel: 'АБ',
    slug: 'opt-test',
    sjabloonId: 'leeg',
    taal: 'uk',
  });
  const seoPag = JSON.parse(JSON.stringify(seoTestDoc.paginas[0])) as typeof seoTestDoc.paginas[0];
  seoPag.seo = { titel: 'Коротко', beschrijving: 'Занадто коротко' };
  // Змінюємо існуючі заголовки (робимо пропуск H1 -> H4) і додаємо 22 зображення без alt (ліміт 20)
  for (const s of seoPag.secties) {
    for (const el of s.kinderen) {
      if (el.soort === 'kop' && el.niveau === 1) el.niveau = 3;
    }
  }
  for (let i = 0; i < 22; i += 1) {
    seoPag.secties[1].kinderen.push({
      id: `img-no-alt-${i}`,
      soort: 'afbeelding',
      src: 'https://cdn.example.com/a.webp',
      alt: '',
      stijl: {},
    });
  }
  const voorstellen = genereerSeoOptimalisatieVoorstellen(seoTestDoc, seoPag, 'uk');
  const altVoorstellen = voorstellen.filter((v) => v.soort === 'alt');
  const toegepast = pasAlleSeoVoorstellenToe(seoPag, voorstellen);
  check(
    'genereerSeoOptimalisatieVoorstellen генерує «До/Після» для заголовка, опису, ≤20 alt і H1..H6 та чисто застосовується',
    voorstellen.some((v) => v.soort === 'titel' && v.na.length >= 30 && v.na.length <= 60)
      && voorstellen.some((v) => v.soort === 'beschrijving' && v.na.length >= 90 && v.na.length <= 160)
      && altVoorstellen.length === 20
      && voorstellen.some((v) => v.soort === 'kop-structuur' && v.voorgesteldeNiveau === 1)
      && toegepast.toegepastAantal === voorstellen.length
      && seoPag.seo.titel === 'Коротко'
      && (toegepast.pagina.seo.titel?.length ?? 0) >= 30,
  );

  // 4. Вітрина (behandelVitrineVerzoek): 200, 301, 404, VITRINE_CSP, sitemap.xml, нуль cookies
  const siteOpslag = geheugenSiteBouwerOpslag();
  const vitrineOpslag = geheugenSiteBouwerVitrineOpslag(siteOpslag);
  const ladeA = { userId: 'eigenaar-a', ruimte: 'prive' };
  const ladeATech = { userId: 'eigenaar-a', ruimte: 'technisch' };
  const ladeB = { userId: 'eigenaar-b', ruimte: 'prive' };

  const gemaakteSite = await siteOpslag.maakSite(ladeA, {
    titel: 'Кераміка Львів',
    slug: 'keramika-lviv',
    sjabloonId: 'zakelijk',
    taal: 'uk',
  });
  await siteOpslag.voegPaginaToe(ladeA, { siteId: gemaakteSite.site.id, titel: 'Послуги', pad: '/poslugy' });
  await siteOpslag.publiceerSite(ladeA, gemaakteSite.site.id, 'Випуск вітрини');
  await vitrineOpslag.koppelDomein(ladeA, gemaakteSite.site.id, { domeinHost: 'keramika.example.com', isPrimair: true });
  await vitrineOpslag.zetRedirect(ladeA, gemaakteSite.site.id, { vanPad: '/stara-str', naarPad: '/poslugy', statusCode: 301 });

  const hostDoelVitrine = { dienst: 'vitrine' as const, vasteTab: '', doelPadCode: gemaakteSite.site.slug };
  const resHome = await behandelVitrineVerzoek(
    { host: 'keramika.example.com', pad: '/', hostDoel: hostDoelVitrine },
    { vitrineOpslag, siteOpslag },
  );
  const resRedir = await behandelVitrineVerzoek(
    { host: 'keramika.example.com', pad: '/stara-str', hostDoel: hostDoelVitrine },
    { vitrineOpslag, siteOpslag },
  );
  const resSitemap = await behandelVitrineVerzoek(
    { host: 'keramika.example.com', pad: '/sitemap.xml', hostDoel: hostDoelVitrine },
    { vitrineOpslag, siteOpslag },
  );
  const res404 = await behandelVitrineVerzoek(
    { host: 'keramika.example.com', pad: '/ne-isnuie', hostDoel: hostDoelVitrine },
    { vitrineOpslag, siteOpslag },
  );
  const resOnbekendHost = await behandelVitrineVerzoek(
    { host: 'unknown.example.com', pad: '/' },
    { vitrineOpslag, siteOpslag },
  );
  const resPost405 = await behandelVitrineVerzoek(
    { host: 'keramika.example.com', pad: '/', methode: 'POST' },
    { vitrineOpslag, siteOpslag },
  );

  check(
    'behandelVitrineVerzoek віддає 200, 301, 404, sitemap.xml, VITRINE_CSP та нуль реп’яшків порталу',
    resHome.status === 200
      && resHome.headers['Content-Security-Policy'] === VITRINE_CSP
      && !('Set-Cookie' in resHome.headers) && !('set-cookie' in resHome.headers)
      && resHome.body.includes('<meta property="og:title"')
      && resHome.body.includes('<script type="application/ld+json">')
      && resRedir.status === 301 && resRedir.headers.Location === '/poslugy'
      && resSitemap.status === 200 && resSitemap.body.includes('https://keramika.example.com/poslugy')
      && res404.status === 404 && res404.headers['Content-Security-Policy'] === VITRINE_CSP
      && resOnbekendHost.status === 404
      && resPost405.status === 405,
  );

  // 5. Ізоляція (userId, ruimte) + захист системного домену
  const listRedirectsTech = await vitrineOpslag.lijstRedirects(ladeATech, gemaakteSite.site.id).catch(() => null);
  const listRedirectsB = await vitrineOpslag.lijstRedirects(ladeB, gemaakteSite.site.id).catch(() => null);
  let systeemDomeinGeweigerd = false;
  try {
    await vitrineOpslag.koppelDomein(ladeA, gemaakteSite.site.id, { domeinHost: 'bad.tarasevych.com' });
  } catch {
    systeemDomeinGeweigerd = true;
  }
  check(
    'сховище вітрини ізолює (userId, ruimte) і забороняє прив’язувати системний домен tarasevych.com',
    listRedirectsTech === null && listRedirectsB === null && systeemDomeinGeweigerd,
  );

  // 6. Werkblad v3 двосторонній міст + перевірка прав і недійсних блоків
  const bronSectie: SiteSectie = gemaakteSite.paginas[0].secties[1];
  const naarBlok = converteerSectieNaarWerkbladBlok(bronSectie, { ruimte: 'prive', techToegang: false });
  const terugNaarSectie = naarBlok.ok
    ? converteerWerkbladBlokNaarSectie(naarBlok.blok, { taal: 'uk', ruimte: 'prive', techToegang: false })
    : null;
  const ongeldigBlok = converteerWerkbladBlokNaarSectie(
    {
      schema: 1,
      wortel: {
        soort: 'blok',
        id: 'b-bad',
        volgorde: 1,
        afmeting: { breedte: { soort: 'auto' }, hoogte: { soort: 'auto' } },
        indeling: { modus: 'raster', tussenruimte: 8, binnenrand: 0, uitlijningHoofd: 'rek', uitlijningDwars: 'rek', omloop: true, richting: 'normaal' },
        kinderen: [{ soort: 'onderdeel', id: 'o-tech', itemId: 'wdg:tech-server', volgorde: 1, afmeting: { breedte: { soort: 'auto' }, hoogte: { soort: 'auto' } } }],
      },
    },
    { ruimte: 'prive', techToegang: false },
  );
  const techBlokInTechRuimte = converteerWerkbladBlokNaarSectie(
    {
      schema: 1,
      wortel: {
        soort: 'blok',
        id: 'b-tech',
        volgorde: 1,
        afmeting: { breedte: { soort: 'auto' }, hoogte: { soort: 'auto' } },
        indeling: { modus: 'raster', tussenruimte: 8, binnenrand: 0, uitlijningHoofd: 'rek', uitlijningDwars: 'rek', omloop: true, richting: 'normaal' },
        kinderen: [{ soort: 'onderdeel', id: 'o-tech', itemId: 'wdg:tech-server', volgorde: 1, afmeting: { breedte: { soort: 'auto' }, hoogte: { soort: 'auto' } } }],
      },
    },
    { ruimte: 'technisch', techToegang: true },
  );

  check(
    'міст Werkblad v3 проходить round-trip валідацію і блокує технічні віджети в приватному просторі',
    naarBlok.ok
      && valideerBlok(naarBlok.blok, () => true).ok
      && Boolean(terugNaarSectie && terugNaarSectie.ok && valideerPagina({ ...gemaakteSite.paginas[0], secties: [terugNaarSectie.sectie] }).ok)
      && !ongeldigBlok.ok
      && techBlokInTechRuimte.ok,
  );

  // 7. Open AI Skills (SITEBOUWER_AI_HULPMIDDELEN + SKILL.md)
  const skillUk = genereerSiteBouwerSkillMd(gemaakteSite, 'uk', { domeinHosts: ['keramika.example.com'] });
  const skillNl = genereerSiteBouwerSkillMd(gemaakteSite, 'nl');
  const alleToolsGeldig = SITEBOUWER_AI_HULPMIDDELEN.length >= 8
    && SITEBOUWER_AI_HULPMIDDELEN.every((t) =>
      Boolean(t.methodName && t.displayName.uk && t.displayName.nl && t.description && t.requestSchema && t.responseSchema && t.activated));
  check(
    'SITEBOUWER_AI_HULPMIDDELEN та genereerSiteBouwerSkillMd генерують валідні відкриті схеми і SKILL.md (uk/nl)',
    alleToolsGeldig
      && skillUk.includes('name: sitebouwer-keramika-lviv')
      && skillUk.includes('keramika.example.com')
      && skillUk.includes('run-wcag-seo-audit')
      && skillNl.includes('SiteBouwer Open Skill'),
  );

  // 8. Прапорець 403 VLAG_UIT і маршрути vitrine + werkblad
  let vlag = false;
  const auditLogs: string[] = [];
  const deps = {
    requireSession: async () => ({ user: { id: ladeA.userId, email: 'a@example.com', role: 'owner' } }),
    vlagAan: async () => vlag,
    opslag: siteOpslag,
    vitrineOpslag,
    ladeFn: async (userId: string) => ({ userId, ruimte: 'prive' }),
    auditFn: (async (g: { action: string }) => {
      auditLogs.push(g.action);
      return { id: '1', seq: 1, hash: 'h' };
    }) as never,
    rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000, retryAfter: 0 }),
  };
  const vRoutes = createSiteBouwerVitrineRoutes(deps);
  const wRoutes = createSiteBouwerWerkbladRoutes(deps);

  const vOverzicht = vRoutes['POST /api/owner/sitebouwer/vitrine/overzicht'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const vSeoOpt = vRoutes['POST /api/owner/sitebouwer/vitrine/seo/optimaliseren'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const wSturen = wRoutes['POST /api/owner/sitebouwer/werkblad/sectie-sturen'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;
  const wImport = wRoutes['POST /api/owner/sitebouwer/werkblad/blok-importeren'][0] as unknown as (c: { event: Record<string, unknown>; body: unknown }) => Promise<{ statusCode: number; body: string }>;

  const resVUit = await vOverzicht({ event: {}, body: { siteId: gemaakteSite.site.id } });
  const resWUit = await wSturen({ event: {}, body: { sectie: bronSectie } });
  vlag = true;
  const resVOverzichtAan = await vOverzicht({ event: {}, body: { siteId: gemaakteSite.site.id } });
  const resVSeoAan = await vSeoOpt({ event: {}, body: { siteId: gemaakteSite.site.id, paginaId: gemaakteSite.paginas[0].id, toepassen: true } });
  const resWSturenAan = await wSturen({ event: {}, body: { sectie: bronSectie } });
  const stuurData = parseJson(resWSturenAan.body) as { ok: boolean; blok: unknown };
  const resWImportAan = await wImport({ event: {}, body: { blok: stuurData.blok, taal: 'nl' } });

  check(
    'маршрути vitrine і werkblad блокуються при вимкненому прапорці (403 VLAG_UIT) та працюють з аудитом при увімкненому',
    resVUit.statusCode === 403 && parseJson(resVUit.body).error === 'VLAG_UIT'
      && resWUit.statusCode === 403 && parseJson(resWUit.body).error === 'VLAG_UIT'
      && resVOverzichtAan.statusCode === 200
      && resVSeoAan.statusCode === 200
      && resWSturenAan.statusCode === 200 && stuurData.ok === true
      && resWImportAan.statusCode === 200 && parseJson(resWImportAan.body).ok === true
      && auditLogs.includes('owner.sitebouwer.werkblad.sturen')
      && auditLogs.includes('owner.sitebouwer.werkblad.importeren'),
  );

  // 9. Мовний закон, чистота shared/*.ts і заборона прямого імпорту vlaggen у backend
  const ruRe = new RegExp('[\\u0401\\u0451\\u042A\\u044A\\u042B\\u044B\\u042D\\u044D]');
  const fase3Bestanden = [
    'migrations/0372_sitebouwer_domein_seo_en_bruggen.sql',
    'shared/sitebouwer-seo.ts',
    'shared/sitebouwer-vaardigheden.ts',
    'backend/sitebouwer-vitrine.ts',
    'backend/sitebouwer-werkblad-brug.ts',
    'src/sitebouwer/BouwerSeoDomeinPaneel.tsx',
    'src/sitebouwer/BouwerWerkbladEnSkillsModal.tsx',
    'tests/eenheid/sitebouwer-003.test.ts',
  ];
  const vuileBestanden = fase3Bestanden.filter((rel) => ruRe.test(readFileSync(join(WORTEL, rel), 'utf8')));
  const seoSrc = readFileSync(join(WORTEL, 'shared/sitebouwer-seo.ts'), 'utf8');
  const vaardSrc = readFileSync(join(WORTEL, 'shared/sitebouwer-vaardigheden.ts'), 'utf8');
  const vitrineSrc = readFileSync(join(WORTEL, 'backend/sitebouwer-vitrine.ts'), 'utf8');
  const brugSrc = readFileSync(join(WORTEL, 'backend/sitebouwer-werkblad-brug.ts'), 'utf8');
  const sharedRein = [seoSrc, vaardSrc].every(
    (s) => !s.includes('node:') && !/\.at\(/.test(s) && !/\.replaceAll\(/.test(s),
  );
  const geenVlagImport = [vitrineSrc, brugSrc].every(
    (s) => !/from\s+['"][./]*(?:\.\.\/)*(?:shared\/)?vlaggen['"]/.test(s),
  );
  check(
    'усі 8 файлів Етапу 3 дотримуються мовного закону, чистоти shared/*.ts та правила vlagAan через deps',
    vuileBestanden.length === 0 && sharedRein && geenVlagImport,
  );

  return einde();
}
