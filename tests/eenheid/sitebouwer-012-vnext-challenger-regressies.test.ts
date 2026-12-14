// SITEBOUWER-009 (Gate 2 Challenger) — boundary, concurrency, security & spec-invariant regression suite.
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { checker } from './hulp/nep-google';
import {
  autoStackSectieNaarApparaat,
  layoutVoorApparaat,
  maakVeiligeTekstLayoutStijl,
  normaliseerSiteDocumentV2,
  verwijderSectie,
  type SiteElement,
  type SiteSectie,
} from '../../shared/sitebouwer-model';
import { bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import { compileerSiteNaarStatisch } from '../../shared/sitebouwer-compiler';
import {
  berekenCropBronRechthoek,
  bouwMediaProxyUrl,
  normaliseerFotoStudioRecept,
  STANDAARD_FOTO_STUDIO_RECEPT,
} from '../../shared/sitebouwer-foto-studio';
import {
  geheugenSiteBouwerMediaOpslag,
  verwerkVitrineMediaProxyVerzoek,
} from '../../backend/sitebouwer-media';
import {
  saneerLottieJson,
  saneerRijkeTekstHtml,
  saneerSvgBron,
} from '../../shared/sitebouwer-elementen-catalogus';
import { pakSiteBundelZipUit } from '../../shared/sitebouwer-bundel';
import { isVeiligePubliekeWebhookUrl } from '../../shared/sitebouwer-automatisering';
import { valideerOllamaUrl } from '../../backend/sitebouwer-ai';
import {
  behandelPubliekeFormulierInzending,
  createSiteBouwerCmsRoutes,
} from '../../backend/sitebouwer-cms-routes';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import {
  exporteerCmsCsv,
  exporteerInzendingenCsv,
  type CmsCollectie,
  type CmsItem,
  type SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import { geheugenSiteBouwerStatistiekenOpslag } from '../../backend/sitebouwer-statistieken';
import {
  berekenPaginaSignature,
  geheugenSiteBouwerOpslag,
  SiteBouwerFout,
} from '../../backend/sitebouwer-opslag';
import {
  valideerRedirectRegel,
  voegRedirectVeiligToe,
  type RedirectRegel,
} from '../../shared/sitebouwer-seo';
import { createSiteBouwerBundelRoutes } from '../../backend/sitebouwer-bundel-routes';
import { geheugenSiteBouwerAutomatiseringOpslag } from '../../backend/sitebouwer-automatisering';
import {
  herstelCompositeHostTekst,
  leesCompositeHostTekst,
  magCompositeTekstInlineVervangen,
  magTekstInlineVervangen,
  schrijfCompositeHostTekst,
} from '../../src/sitebouwer/HostDomApplicator';

const RU_LETTERS = /[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-012-vnext-challenger-regressies');

  // 1. 90+ char unbroken word overflow protection
  {
    const doc = bouwStartSiteDocument({ titel: 'OverflowProbe', slug: 'overflow-probe', sjabloonId: 'zakelijk', taal: 'uk' });
    const longWord = 'A'.repeat(120);
    doc.paginas[0].secties[0].kinderen.push({
      id: 'el-long',
      soort: 'tekst',
      tekst: longWord,
      stijl: { groottePx: 18 },
    });
    const out = compileerSiteNaarStatisch(doc);
    const css = out.bestanden['assets/site.css'];
    const html = out.bestanden['index.html'];
    const layout = maakVeiligeTekstLayoutStijl();
    check(
      '120-teken onafgebroken woord: CSS overflow-wrap/min-width/overflow-x:clip aanwezig',
      css.includes('overflow-wrap:break-word')
        && css.includes('min-width:0')
        && css.includes('overflow-x:clip')
        && html.includes(longWord)
        && layout.overflowWrap === 'break-word'
        && layout.minWidth === 0,
    );
  }

  // 2. Narrow image crop (78x305px) + small-source boundary + proxy bounds/traversal
  {
    const cropLeft = berekenCropBronRechthoek(1600, 1200, { ...STANDAARD_FOTO_STUDIO_RECEPT, focalPoint: { x: 0, y: 50 } }, 78, 305);
    const cropRight = berekenCropBronRechthoek(1600, 1200, { ...STANDAARD_FOTO_STUDIO_RECEPT, focalPoint: { x: 100, y: 50 } }, 78, 305);
    const expectedSw = Math.round(1200 * (78 / 305));
    check(
      'Smalle 78x305 crop berekent juiste focal-vensters',
      Math.abs(cropLeft.sw - expectedSw) <= 1
        && cropLeft.sh === 1200
        && cropLeft.sx === 0
        && cropRight.sx === 1600 - cropRight.sw,
      `left=${JSON.stringify(cropLeft)}, right=${JSON.stringify(cropRight)}`,
    );

    const edgeCrop = berekenCropBronRechthoek(
      10,
      10,
      normaliseerFotoStudioRecept({ cropPreset: '9:16', cropRect: { x: 99, y: 99, w: 50, h: 50 }, focalPoint: { x: 100, y: 100 } }),
      78,
      305,
    );
    check(
      'berekenCropBronRechthoek geeft altijd positieve dimensies (>= 1x1) binnen bronafmetingen',
      edgeCrop.sx >= 0
        && edgeCrop.sy >= 0
        && edgeCrop.sw >= 1
        && edgeCrop.sh >= 1
        && edgeCrop.sx + edgeCrop.sw <= 10
        && edgeCrop.sy + edgeCrop.sh <= 10,
      `edgeCrop=${JSON.stringify(edgeCrop)}`,
    );

    const urlW0 = bouwMediaProxyUrl('abc-123', { w: 0, h: 99999, q: -10, fx: 200, fy: -5 });
    const urlTrav = bouwMediaProxyUrl('../../etc/passwd', { w: 78, h: 305, bestandsnaam: '../../evil.png' });
    check(
      'bouwMediaProxyUrl klemt waarden (1..4096) en verwijdert padscheidingen',
      urlW0.includes('w_1,h_4096,q_10,fp_100_0') && !urlTrav.includes('%2F') && !urlTrav.includes('\\'),
    );

    const memMedia = geheugenSiteBouwerMediaOpslag();
    const resW0 = await verwerkVitrineMediaProxyVerzoek({ mediaId: 'm1', w: 0, h: 100, opslag: memMedia });
    const resWBig = await verwerkVitrineMediaProxyVerzoek({ mediaId: 'm1', w: 99999, h: 100, opslag: memMedia });
    const resTrav = await verwerkVitrineMediaProxyVerzoek({ mediaId: '../../../etc/passwd', w: 78, h: 305, opslag: memMedia });
    check(
      'verwerkVitrineMediaProxyVerzoek weigert w=0 (400), w=99999 (400) en path traversal (404)',
      resW0.status === 400 && resWBig.status === 400 && resTrav.status === 404,
    );
  }

  // 3. 500-element autoStack timing (<2ms warmed) + 3-breakpoint inheritance + last-section guard
  {
    const kinderen: SiteElement[] = Array.from({ length: 500 }, (_, i) => ({
      id: `el-${i}`,
      soort: i % 5 === 0 ? 'kop' : 'tekst',
      tekst: `Item ${i}`,
      stijl: { gridRijStart: (i % 10) + 1, gridKolomStart: (i % 4) + 1, groottePx: 12 },
    }));
    const sec: SiteSectie = {
      id: 'sec-500',
      naam: 'Big',
      semantiek: 'section',
      indeling: 'raster',
      kolommen: 4,
      maxBreedtePx: 1200,
      minHoogtePx: 200,
      paddingY: 24,
      paddingX: 24,
      gapPx: 24,
      achtergrond: '#ffffff',
      kinderen,
    };
    for (let w = 0; w < 10; w += 1) {
      autoStackSectieNaarApparaat(sec, 'telefoon');
      autoStackSectieNaarApparaat(sec, 'tablet');
    }
    const tijden: number[] = [];
    let stackedTel = sec;
    for (let r = 0; r < 10; r += 1) {
      const t0 = performance.now();
      stackedTel = autoStackSectieNaarApparaat(sec, 'telefoon');
      tijden.push(performance.now() - t0);
    }
    const minMs = Math.min(...tijden);
    check(
      'autoStackSectieNaarApparaat (500 elementen) min < 2ms na JIT-warmup',
      minMs < 2 && stackedTel.kinderen.every((el) => (el.stijl.perApparaat?.telefoon?.groottePx ?? 0) >= 14),
      `min=${minMs.toFixed(3)}ms`,
    );

    const elBp: SiteElement = {
      id: 'el-bp',
      soort: 'tekst',
      tekst: 'BP',
      stijl: { order: 1, verborgenOp: ['tablet'] },
      layoutByBreakpoint: { tablet: { order: 3, verborgen: true }, telefoon: { verborgen: false } },
    };
    const bpPc = layoutVoorApparaat(elBp, 'computer');
    const bpTab = layoutVoorApparaat(elBp, 'tablet');
    const bpTel = layoutVoorApparaat(elBp, 'telefoon');
    check(
      '3-брейкпоінтне успадкування order і перевизначення verborgen на телефоні',
      bpPc.order === 1 && bpTab.order === 3 && bpTel.order === 3 && bpTab.verborgen === true && bpTel.verborgen === false,
    );

    const afterDel = verwijderSectie([sec], 'sec-500');
    check('verwijderSectie повертає [] на рівні моделі (захист останнього розділу в BouwerSnelMenu/Studio)', afterDel.length === 0);
  }

  // 4. HostDomApplicator composite DOM
  {
    class FakeNode {
      nodeType: number;
      nodeValue: string | null = null;
      parentElement: FakeEl | null = null;
      constructor(nodeType: number, val: string | null = null) {
        this.nodeType = nodeType;
        this.nodeValue = val;
      }
    }
    class FakeEl extends FakeNode {
      tagName: string;
      id = '';
      childNodes: FakeNode[] = [];
      attrs = new Map<string, string>();
      constructor(tag: string, children: FakeNode[] = []) {
        super(1, null);
        this.tagName = tag.toUpperCase();
        for (const c of children) {
          c.parentElement = this;
          this.childNodes.push(c);
        }
      }
      get children(): FakeEl[] {
        return this.childNodes.filter((n): n is FakeEl => n.nodeType === 1);
      }
      get textContent(): string {
        return this.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue ?? '' : (n as FakeEl).textContent)).join('');
      }
      set textContent(v: string) {
        this.childNodes = [new FakeNode(3, v)];
      }
      hasAttribute(k: string) { return this.attrs.has(k); }
      getAttribute(k: string) { return this.attrs.get(k) ?? null; }
      setAttribute(k: string, v: string) { this.attrs.set(k, v); }
      removeAttribute(k: string) { this.attrs.delete(k); }
    }

    const h1 = new FakeEl('h1', [
      new FakeEl('span', [new FakeNode(3, 'badge')]),
      new FakeNode(3, ' Title '),
      new FakeEl('em', [new FakeNode(3, 'sub')]),
    ]) as unknown as HTMLElement;
    const btn = new FakeEl('button', [
      new FakeEl('svg', [new FakeEl('path', [])]),
      new FakeEl('span', [new FakeNode(3, 'Go')]),
    ]) as unknown as HTMLElement;
    const divNested = new FakeEl('h2', [new FakeEl('div', [new FakeNode(3, 'bad')])]) as unknown as HTMLElement;

    const okBefore = !magTekstInlineVervangen(h1)
      && magCompositeTekstInlineVervangen(h1)
      && leesCompositeHostTekst(h1) === 'Title'
      && magCompositeTekstInlineVervangen(btn)
      && leesCompositeHostTekst(btn) === 'Go'
      && !magCompositeTekstInlineVervangen(divNested);

    schrijfCompositeHostTekst(h1, ' NewTitle ');
    const h1Mid = (h1 as unknown as FakeEl).textContent;
    herstelCompositeHostTekst(h1);
    const h1Restored = (h1 as unknown as FakeEl).textContent;

    schrijfCompositeHostTekst(btn, 'Save');
    const btnMid = (btn as unknown as FakeEl).textContent;
    herstelCompositeHostTekst(btn);
    const btnRestored = (btn as unknown as FakeEl).textContent;

    check(
      'HostDomApplicator композитний h1/button зберігає span/svg і точно відновлює nodeValue',
      okBefore
        && h1Mid === 'badge NewTitle sub'
        && h1Restored === 'badge Title sub'
        && btnMid === 'Save'
        && btnRestored === 'Go',
    );
  }

  // 5. Prototype pollution & XSS sanitizers
  {
    const evilSiteJson = JSON.stringify({
      schema: 2,
      site: {
        id: 's1',
        slug: 'test-site',
        titel: 'Test',
        taal: 'uk',
        status: 'concept',
        versie: 1,
        thema: {
          merkId: 'x',
          naam: 'x',
          primair: '#0f766e',
          secundair: '#115e59',
          achtergrond: '#ffffff',
          oppervlak: '#f4f7f6',
          tekst: '#0f172a',
          gedempt: '#475569',
          rand: '#cbd5e1',
          kopLettertype: 'serif',
          tekstLettertype: 'sans',
          straalPx: 8,
          schaduw: 'geen',
        },
      },
      paginas: [{
        id: 'p1',
        pad: '/',
        titel: 'Home',
        volgorde: 0,
        isHome: true,
        seo: { titel: 'Home', beschrijving: '' },
        secties: [],
        versie: 1,
      }],
    });
    const parsedWithProto = JSON.parse(`{"__proto__":{"pollutedProp":true},"constructor":{"prototype":{"pollutedCtor":true}},${evilSiteJson.slice(1)}`);
    normaliseerSiteDocumentV2(parsedWithProto);

    const zipBytes = zipSync({
      'manifest.json': strToU8('{"schema":2,"formaat":"sitebouwer-bundel-v2","__proto__":{"pollutedZip":true}}'),
      'site.json': strToU8(`{"__proto__":{"pollutedSite":true},${evilSiteJson.slice(1)}`),
      'merk.json': strToU8('{"__proto__":{"pollutedMerk":true}}'),
      'cms.json': strToU8('{"__proto__":{"pollutedCms":true},"collecties":[],"items":[]}'),
      'automatiseringen.json': strToU8('[{"id":"a1","naam":"Test","__proto__":{"pollutedAuto":true}}]'),
    });
    const unpacked = pakSiteBundelZipUit(zipBytes);
    const globalClean = ({} as Record<string, unknown>).pollutedProp === undefined
      && ({} as Record<string, unknown>).pollutedCtor === undefined
      && ({} as Record<string, unknown>).pollutedZip === undefined;
    const ownProtoStripped = unpacked.ok
      && !Object.prototype.hasOwnProperty.call(unpacked.bundel.automatiseringen[0] || {}, '__proto__')
      && !Object.prototype.hasOwnProperty.call(unpacked.bundel.site, '__proto__');
    check(
      'pakSiteBundelZipUit stript __proto__/constructor/prototype bij JSON-import zonder eigen sleutellek',
      globalClean && ownProtoStripped,
      `globalClean=${globalClean}, ownProtoStripped=${ownProtoStripped}`,
    );

    const lottieEvil = saneerLottieJson('{"__proto__":{"pollutedLottie":true},"w":160,"h":160,"vormen":[{"soort":"pad","padD":"M0 0\\"><script>alert(1)</script>"}]}');
    check(
      'saneerLottieJson stript __proto__ en onveilige padD',
      lottieEvil.ok && !Object.prototype.hasOwnProperty.call(lottieEvil.data || {}, '__proto__') && !JSON.stringify(lottieEvil.data).includes('<script>'),
    );

    const rteSamples = [
      saneerRijkeTekstHtml('<scr<script></script>ipt>alert(1)</script>'),
      saneerRijkeTekstHtml('<a href="javascript&#58;alert(1)">x</a>'),
      saneerRijkeTekstHtml('<a href="&#x6a;avascript:alert(1)">x</a>'),
      saneerRijkeTekstHtml('<span style="color:red; background:url(javascript:alert(1))">x</span>'),
      saneerRijkeTekstHtml('<p onclick=alert(1) onfocus="alert(2)">hi</p>'),
    ];
    check(
      'saneerRijkeTekstHtml blokkeert geneste script-tags, entiteit-javascript: en event-handlers',
      !/<script|javascript:|onclick|onfocus/i.test(rteSamples.join('\n')),
    );

    const svgEvil = saneerSvgBron('<svg><script>alert(1)</script><foreignObject><body><img src=x onerror=alert(1)></body></foreignObject><a xlink:href="javascript:alert(1)"><circle cx="10" cy="10" r="5" onload="alert(1)"/></a><animate attributeName="href" to="javascript:alert(1)"/><use href="https://evil.com/x.svg#a"/></svg>');
    check(
      'saneerSvgBron verwijdert script, foreignObject, animate, use, xlink:href en on*-handlers',
      !/script|foreignobject|onerror|onload|javascript:|animate|<use|xlink:href|evil\.com/i.test(svgEvil),
    );
  }

  // 6. SSRF probes on isVeiligePubliekeWebhookUrl & valideerOllamaUrl
  {
    const webhookBlocked = [
      'http://169.254.169.254/latest/meta-data',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/hook',
      'https://0.0.0.0/hook',
      'https://127.0.0.1.nip.io/hook',
      'ftp://example.com/hook',
      'https://user:pass@example.com/hook',
      'https://[::ffff:169.254.169.254]/hook',
      'https://[::ffff:a9fe:a9fe]/hook',
    ];
    const webhookFails = webhookBlocked.filter((u) => isVeiligePubliekeWebhookUrl(u).ok);
    check(
      'isVeiligePubliekeWebhookUrl blokkeert SSRF (metadata, IPv4-mapped IPv6, nip.io, ftp, credentials)',
      webhookFails.length === 0,
      `doorgelaten=${JSON.stringify(webhookFails)}`,
    );

    const ollamaBlocked = [
      'http://169.254.169.254/latest/meta-data',
      'http://0.0.0.0:11434',
      'https://127.0.0.1.nip.io:11434',
      'ftp://127.0.0.1:11434',
      'https://user:pass@ollama.example.com',
      'https://[::ffff:169.254.169.254]:11434',
      'https://[::ffff:a9fe:a9fe]:11434',
    ];
    const ollamaFails = ollamaBlocked.filter((u) => valideerOllamaUrl(u, { staExterneHttpsToe: true }).ok);
    check(
      'valideerOllamaUrl blokkeert metadata, 0.0.0.0, IPv4-mapped IPv6, nip.io, ftp en credentials',
      ollamaFails.length === 0 && valideerOllamaUrl('http://[::1]:11434').ok,
      `doorgelaten=${JSON.stringify(ollamaFails)}`,
    );
  }

  // 7. Unauthenticated isTestModus spoofing vs authenticated test-inzending
  {
    const opslag = geheugenSiteBouwerOpslag();
    const lade = { userId: 'u-1', ruimte: 'prive' as const };
    const doc = await opslag.maakSite(lade, { titel: 'TestSite', slug: 'test-form-site', taal: 'uk' });
    await opslag.publiceerSite(lade, doc.site.id);
    const cmsOpslag = geheugenSiteBouwerCmsOpslag({
      vindSiteOpSlug: async (slug) => (slug === doc.site.slug ? { id: doc.site.id, userId: lade.userId, ruimte: lade.ruimte, status: 'gepubliceerd' } : null),
    });
    const form = await cmsOpslag.maakFormulier(lade, {
      siteId: doc.site.id,
      sleutel: 'contact',
      titel: 'Contact',
      velden: [{ id: 'f1', sleutel: 'email', label: 'Email', soort: 'EMAIL', verplicht: true, kolomBreedte: 12, contactMapping: 'email' }],
      instellingen: { crmSync: true, succesBericht: 'OK', honeypot: true, rateLimitPerMin: 60 },
      actief: true,
    });
    let crmCalled = 0;
    const pubRes = await behandelPubliekeFormulierInzending(
      { event: { headers: {}, requestContext: { http: { sourceIp: '1.2.3.4' } } }, body: { siteId: doc.site.id, siteSlug: doc.site.slug, formulierId: form.id, isTestModus: true, waarden: { email: 'a@example.com' } } },
      { opslag: cmsOpslag, vlagPubliekAan: async () => true, crmLeadFn: async () => { crmCalled += 1; } },
    ) as { statusCode: number; body: string };
    const rowsAfterPub = await cmsOpslag.lijstInzendingen(lade, { siteId: doc.site.id, formulierId: form.id });
    const routes = createSiteBouwerCmsRoutes({
      requireSession: async () => ({ user: { id: 'u-1', role: 'owner', status: 'approved' } }),
      vlagAan: async () => true,
      opslag: cmsOpslag,
      crmLeadFn: async () => { crmCalled += 1; },
    });
    const authRes = await routes['POST /api/owner/sitebouwer/formulieren/test-inzending'][0]({
      event: {},
      body: { siteId: doc.site.id, formulierId: form.id, waarden: { email: 'test@example.com' } },
    }) as { statusCode: number; body: string };
    const authJson = JSON.parse(authRes.body);
    check(
      'Publieke route negeert isTestModus-spoofing; owner test-inzending slaat CRM over',
      pubRes.statusCode === 200
        && rowsAfterPub[0]?.isTestModus !== true
        && authRes.statusCode === 200
        && authJson.isTestModus === true
        && crmCalled === 1,
    );
  }

  // 8. basedOnSignature concurrent stale write -> 409 without partial corruption
  {
    const opslag = geheugenSiteBouwerOpslag();
    const lade = { userId: 'u-race', ruimte: 'prive' as const };
    const doc = await opslag.maakSite(lade, { titel: 'Race', slug: 'race-site', taal: 'uk' });
    const pag = doc.paginas[0];
    const sig0 = berekenPaginaSignature(pag);
    const [r1, r2] = await Promise.allSettled([
      opslag.bewaarPagina(lade, { siteId: doc.site.id, paginaId: pag.id, basedOnSignature: sig0, titel: 'Win', secties: pag.secties }),
      opslag.bewaarPagina(lade, { siteId: doc.site.id, paginaId: pag.id, basedOnSignature: sig0, titel: 'Stale', secties: pag.secties }),
    ]);
    const err = r1.status === 'rejected' ? r1.reason : (r2.status === 'rejected' ? r2.reason : null);
    const loaded = await opslag.laadSite(lade, doc.site.id);
    check(
      'Gelijktijdige basedOnSignature-race geeft gegarandeerd 409 zonder gedeeltelijke mutatie',
      r1.status === 'fulfilled'
        && r2.status === 'rejected'
        && err instanceof SiteBouwerFout
        && err.status === 409
        && loaded?.doc.paginas[0].titel === 'Win'
        && loaded?.doc.paginas[0].versie === 2,
    );
  }

  // 9. CSV formula injection in CMS CSV & DSAR CSV
  {
    const col: CmsCollectie = {
      id: 'c1',
      siteId: 's1',
      sleutel: 'items',
      naam: 'Items',
      omschrijving: '',
      velden: [{ id: 'v1', sleutel: 'naam', label: 'Naam', soort: 'text' }],
      rechten: { lezen: 'publiek', aanmaken: 'beheer', bewerken: 'beheer', verwijderen: 'beheer' },
      versie: 1,
    };
    const payloads = ['=CMD()', '+1+1', '-2', '@SUM(A1)', '\t=1', '\r=1'];
    const items: CmsItem[] = payloads.map((p, i) => ({
      id: `i${i}`, collectieId: 'c1', siteId: 's1', slug: `s-${i}`, status: 'gepubliceerd', waarden: { naam: p }, volgorde: i, versie: 1,
    }));
    const cmsCsv = exporteerCmsCsv(col, items);
    const form: SiteFormulierSchema = {
      id: 'f1',
      siteId: 's1',
      sleutel: 'f',
      titel: 'F',
      velden: [{ id: 'v1', sleutel: 'note', label: 'Note', soort: 'TEXT_INPUT', kolomBreedte: 12 }],
      stappen: [],
      instellingen: { succesBericht: 'ok', crmSync: false },
      actief: true,
      versie: 1,
    };
    const inzCsv = exporteerInzendingenCsv(form, payloads.map((p, i) => ({
      id: `z${i}`, siteId: 's1', formulierId: 'f1', status: 'nieuw', waarden: { note: p }, contact: { naam: p, email: `${i}@x.nl` }, bronPad: '/', aangemaaktOp: '2026-12-14T00:00:00Z',
    })));
    const statOps = geheugenSiteBouwerStatistiekenOpslag();
    for (const p of payloads) {
      await statOps.registreerPubliekeGebeurtenis({
        siteId: 's1', userId: 'u1', ruimte: 'prive', dag: '2026-12-14', pad: `/${p}`, gebeurtenis: p, bezoekerHash: 'h1', viewportBucket: 'desktop', referrerDomein: p, taal: 'uk',
      });
    }
    const dsar = await statOps.voerDsarUit({ userId: 'u1', ruimte: 'prive' }, { siteId: 's1', soort: 'export_csv' });
    const dsarCsv = dsar.inhoud || '';
    check(
      'CSV-formule-injectie (=+-@\\t\\r) geneutraliseerd in CMS-, Formulier- en DSAR-CSV',
      payloads.every((p) => cmsCsv.includes(`"'${p}"`))
        && payloads.every((p) => inzCsv.includes(`"'${p}"`))
        && payloads.every((p) => dsarCsv.includes(`"'${p}"`)),
    );
  }

  // 10. Redirect self-loop, prefix wildcard & reverse cycle edge cases
  {
    const rSelf = valideerRedirectRegel({ vanPad: '/over/', naarPad: '/over?x=1' });
    const rPrefixSelf = valideerRedirectRegel({ vanPad: '/blog', naarPad: '/blog/archief', isPrefix: true });
    const rPrefixRoot = valideerRedirectRegel({ vanPad: '/', naarPad: '/nl', isPrefix: true });
    const rPrefixSib = valideerRedirectRegel({ vanPad: '/blog', naarPad: '/blog-nieuw', isPrefix: true });
    const rRevCycle = valideerRedirectRegel(
      { vanPad: '/blog', naarPad: '/nieuws', isPrefix: true },
      [{ id: 'r1', vanPad: '/nieuws/2025', naarPad: '/blog/2025', statusCode: 301, actief: true }],
    );
    const rFlatten = voegRedirectVeiligToe(
      [{ id: 'r1', vanPad: '/x', naarPad: '/a', statusCode: 301, actief: true }] as RedirectRegel[],
      { vanPad: '/a', naarPad: '/b' },
      { platSlaan: true },
    );
    check(
      'Redirect-validator blokkeert zelflussen, prefix-lussen, root-prefix en omgekeerde prefix-cycli',
      !rSelf.ok && !rPrefixSelf.ok && !rPrefixRoot.ok && rPrefixSib.ok && !rRevCycle.ok && rFlatten.ok,
    );
  }

  // 11. metSchrijfwacht read-only Set completeness in backend/index.ts
  {
    const idxSrc = readFileSync(resolve('backend/index.ts'), 'utf8');
    const m = /metSchrijfwacht\([\s\S]*?new Set\(\[([\s\S]*?)\]\)/m.exec(idxSrc);
    const setRoutes = new Set<string>();
    if (m) {
      for (const hit of m[1].matchAll(/'(POST \/api\/owner\/[^']+)'/g)) {
        setRoutes.add(hit[1]);
      }
    }
    const readOnlyRe = /\/(overzicht|lijst|laden|voorraad|voorvertoning|exporteren)$/;
    const backendBestanden = [
      'backend/sitebouwer-aanbod.ts',
      'backend/sitebouwer-automatisering.ts',
      'backend/sitebouwer-blog.ts',
      'backend/sitebouwer-bundel-routes.ts',
      'backend/sitebouwer-cms-routes.ts',
      'backend/sitebouwer-host-routes.ts',
      'backend/sitebouwer-hulp-brug.ts',
      'backend/sitebouwer-media.ts',
      'backend/sitebouwer-routes.ts',
      'backend/sitebouwer-statistieken.ts',
      'backend/sitebouwer-vitrine.ts',
      'backend/sitebouwer-werkblad-brug.ts',
    ];
    const alleOwnerRoutes: string[] = [];
    for (const f of backendBestanden) {
      const s = readFileSync(resolve(f), 'utf8');
      for (const hit of s.matchAll(/'(POST \/api\/owner\/sitebouwer\/[^']+)'/g)) {
        alleOwnerRoutes.push(hit[1]);
      }
    }
    const ontbrekend = alleOwnerRoutes.filter((r) => readOnlyRe.test(r) && !setRoutes.has(r));
    const onterechtInSet = [...setRoutes].filter((r) => !readOnlyRe.test(r));
    check(
      'metSchrijfwacht Set bevat alle read-only SiteBouwer POST-routes zonder muterende routes',
      ontbrekend.length === 0 && onterechtInSet.length === 0 && setRoutes.size >= 23,
      `ontbrekend=${JSON.stringify(ontbrekend)}, onterecht=${JSON.stringify(onterechtInSet)}`,
    );
  }

  // 12. BouwerCanvas CSP compliance & single onCommitInlineEdit fallback
  {
    const canvasSrc = readFileSync(resolve('src/sitebouwer/BouwerCanvas.tsx'), 'utf8');
    check(
      'BouwerCanvas rendert BouwerKaartRenderer zonder <style>-JSX-tags en met else-fallback voor onCommitInlineEdit',
      canvasSrc.includes('<BouwerKaartRenderer')
        && !/<style[\s>]/i.test(canvasSrc)
        && /if\s*\(\s*onCommitRijkeTekst\s*\)\s*\{[\s\S]*?\}\s*else\s*\{[\s\S]*?onCommitInlineEdit\s*\(/m.test(canvasSrc),
    );
  }

  // 13. BouwerStudio & BouwerActieBalk route stijlPatch on non-desktop to perApparaat/layoutByBreakpoint
  {
    const studioSrc = readFileSync(resolve('src/sitebouwer/BouwerStudio.tsx'), 'utf8');
    const actieSrc = readFileSync(resolve('src/sitebouwer/BouwerActieBalk.tsx'), 'utf8');
    check(
      'BouwerStudio & BouwerActieBalk sturen stijlPatch bij apparaat !== computer naar perApparaat/layoutByBreakpoint',
      studioSrc.includes('pasStijlPatchToeOpElement')
        && studioSrc.includes("if (doelApparaat === 'computer')")
        && studioSrc.includes('layoutByBreakpoint')
        && actieSrc.includes("if (!apparaat || apparaat === 'computer')")
        && actieSrc.includes('perApparaat'),
    );
  }

  // 14. createSiteBouwerBundelRoutes exports & imports automatiseringen + media end-to-end
  {
    const opslag = geheugenSiteBouwerOpslag();
    const autoOpslag = geheugenSiteBouwerAutomatiseringOpslag();
    const mediaOpslag = geheugenSiteBouwerMediaOpslag();
    const lade = { userId: 'u-bundel', ruimte: 'prive' as const };
    const doc = await opslag.maakSite(lade, { titel: 'BundelE2E', slug: 'bundel-e2e', taal: 'uk' });
    await autoOpslag.bewaarAutomatisering(lade, {
      siteId: doc.site.id,
      sleutel: 'lead-flow',
      titel: 'Lead flow',
      triggerSoort: 'formulier.ingezonden',
      knopen: [
        { id: 't1', soort: 'trigger', label: 'Start', x: 0, y: 0, config: {} },
        { id: 'a1', soort: 'actie', label: 'Taak', actieSoort: 'taak.aanmaken', x: 200, y: 0, config: { titel: 'Opvolgen' } },
      ],
      verbindingen: [{ id: 'e1', vanKnoopId: 't1', naarKnoopId: 'a1', tak: 'volgende' }],
      actief: true,
    });
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    await mediaOpslag.voegMediaToe(lade, {
      siteId: doc.site.id,
      bestandsnaam: 'logo.png',
      bytes: pngBytes,
      breedte: 1,
      hoogte: 1,
      altTekst: 'Logo',
    });

    const bundelRoutes = createSiteBouwerBundelRoutes({
      requireSession: async () => ({ user: { id: lade.userId, role: 'owner', status: 'approved' } }),
      vlagAan: async () => true,
      opslag,
      automatiseringOpslag: autoOpslag,
      mediaOpslag,
      ladeFn: async () => lade,
    });
    const expRes = await bundelRoutes['POST /api/owner/sitebouwer/bundel/exporteren'][0]({
      event: {},
      body: { siteId: doc.site.id },
    }) as { statusCode: number; body: string };
    const expJson = JSON.parse(expRes.body) as { ok: boolean; dataBase64: string };

    const impRes = await bundelRoutes['POST /api/owner/sitebouwer/bundel/importeren'][0]({
      event: {},
      body: { zipBase64: expJson.dataBase64, nieuweSlug: 'bundel-e2e-kopie' },
    }) as { statusCode: number; body: string };
    const impJson = JSON.parse(impRes.body) as {
      ok: boolean;
      doc: { site: { id: string } };
      geimporteerd: { automatiseringen: number; media: number };
    };
    const impAutos = impJson.ok ? await autoOpslag.lijstAutomatiseringen(lade, impJson.doc.site.id) : [];
    const impMedia = impJson.ok ? await mediaOpslag.lijstMedia(lade, impJson.doc.site.id) : { items: [] };
    check(
      'createSiteBouwerBundelRoutes exporteert en importeert automatiseringen + media end-to-end',
      expRes.statusCode === 200
        && expJson.ok === true
        && impRes.statusCode === 200
        && impJson.ok === true
        && impJson.geimporteerd.automatiseringen === 1
        && impJson.geimporteerd.media === 1
        && impAutos.length === 1
        && impAutos[0].sleutel === 'lead-flow'
        && impMedia.items.length === 1
        && impMedia.items[0].bestandsnaam === 'logo.png',
    );
  }

  // 15. compileerSiteNaarStatisch: 'publiek' CMS detail pages + origin-root mcpBasisUrl
  {
    const doc = bouwStartSiteDocument({ titel: 'McpCms', slug: 'mcp-cms-test', sjabloonId: 'zakelijk', taal: 'nl' });
    const col: CmsCollectie = {
      id: 'col-pub',
      siteId: doc.site.id,
      sleutel: 'projecten',
      naam: 'Projecten',
      omschrijving: '',
      velden: [{ id: 'v1', sleutel: 'titel', label: 'Titel', soort: 'text', verplicht: true }],
      rechten: { lezen: 'publiek', aanmaken: 'beheer', bewerken: 'beheer', verwijderen: 'beheer' },
      versie: 1,
    };
    const item: CmsItem = {
      id: 'item-1',
      collectieId: col.id,
      siteId: doc.site.id,
      slug: 'huis-noord',
      status: 'gepubliceerd',
      waarden: { titel: 'Huis Noord' },
      volgorde: 0,
      versie: 1,
    };
    const out = compileerSiteNaarStatisch(doc, {
      basisPad: '/s/mcp-cms-test',
      basisUrl: 'https://tarasevych.com',
      mcpBasisUrl: 'https://tarasevych.com',
      cmsCollecties: [col],
      cmsItems: [item],
    });
    const mcpJson = out.bestanden['.well-known/site-mcp.json'] || '';
    const skillMd = out.bestanden['SKILL.md'] || '';
    check(
      'compileerSiteNaarStatisch genereert publiek CMS-detailpagina en origin-root /api/vitrine/mcp/<slug>',
      Boolean(out.bestanden['projecten/huis-noord/index.html'])
        && out.bestanden['projecten/huis-noord/index.html'].includes('Huis Noord')
        && mcpJson.includes('https://tarasevych.com/api/vitrine/mcp/mcp-cms-test')
        && !mcpJson.includes('/s/mcp-cms-test/api/vitrine/mcp/')
        && skillMd.includes('https://tarasevych.com/api/vitrine/mcp/mcp-cms-test'),
    );
  }

  // 16. Self-hosted OLLAMA_ALLOW_LAN config + valideerOllamaUrl('http://ollama:11434', { staLanToe: true })
  {
    const compose = readFileSync(resolve('deploy/selfhosted/docker-compose.yml'), 'utf8');
    const envEx = readFileSync(resolve('deploy/selfhosted/.env.example'), 'utf8');
    const ollamaBlockedDefault = valideerOllamaUrl('http://ollama:11434');
    const ollamaAllowedLan = valideerOllamaUrl('http://ollama:11434', { staLanToe: true });
    check(
      'Self-hosted docker-compose.yml & .env.example bevatten OLLAMA_ALLOW_LAN en laten http://ollama:11434 door',
      compose.includes('OLLAMA_ALLOW_LAN')
        && envEx.includes('OLLAMA_ALLOW_LAN=1')
        && !ollamaBlockedDefault.ok
        && ollamaAllowedLan.ok,
    );
  }

  // 17. HostEditorShell uses 'held-modern' (zero 'hero-licht') & HostSectieSlot renders BouwerKaartRenderer
  {
    const hostShellSrc = readFileSync(resolve('src/sitebouwer/HostEditorShell.tsx'), 'utf8');
    const hostSlotSrc = readFileSync(resolve('src/sitebouwer/HostSectieSlot.tsx'), 'utf8');
    check(
      'HostEditorShell gebruikt held-modern (nul hero-licht) en HostSectieSlot rendert BouwerKaartRenderer',
      hostShellSrc.includes("'held-modern'")
        && !hostShellSrc.includes('hero-licht')
        && hostSlotSrc.includes('<BouwerKaartRenderer'),
    );
  }

  // 18. Language & strict LF check on this regression file
  {
    const zelf = readFileSync(resolve('tests/eenheid/sitebouwer-012-vnext-challenger-regressies.test.ts'), 'utf8');
    check(
      'Regressietestbestand gebruikt strikt LF en bevat nul verboden tekens',
      !zelf.includes('\r\n') && !RU_LETTERS.test(zelf),
    );
  }

  return einde();
}
