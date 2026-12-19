// SITEBOUWER-008 (Трек 7) — перевірка Фотостудії, 55+ медіафайлів, локального Image-Proxy (0 €),
// 45 SVG-масок, SEO/GEO/llms.txt/WebMCP, префіксних редіректів, санітизованого коду,
// приватної аналітики/DSAR, компіляції 26 елементів і @container/@media без JS у клієнті.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SVG_MASKER_VORMEN,
  berekenCropRectVoorVerhouding,
  berekenSeoGereedheidScore,
  bouwCanvasFilterCss,
  bouwLlmsTxt,
  bouwRobotsTxt,
  bouwSitemapIndexXml,
  bouwSitemapXml,
  bouwTransformStijlVoorFoto,
  bouwVitrineMediaProxyUrl,
  bouwWebMcpManifest,
  fotoStudioRedo,
  fotoStudioReset,
  fotoStudioUndo,
  hashBezoekerSessieDag,
  herkenApparaatUitUserAgent,
  maakDsarExportBundel,
  maakFotoStudioGeschiedenis,
  normaliseerFocalPoint,
  normaliseerMapPad,
  normaliseerMediaTags,
  normaliseerVerwijzerDomein,
  parseerVitrineMediaProxyPad,
  pasFotoBewerkingToe,
  vindSvgMaskerVorm,
} from '../../shared/sitebouwer-fotostudio-en-geo';
import {
  SITE_ELEMENT_SOORTEN,
  type SiteDocument,
  type SiteElement,
  type SiteElementSoort,
} from '../../shared/sitebouwer-model';
import {
  sanitiseerAangepasteCode,
  valideerRedirectRegel,
  voegRedirectVeiligToe,
  zoekRedirectVoorPad,
  type RedirectRegel,
} from '../../shared/sitebouwer-seo';
import { compileerSiteNaarStatisch, maakSiteZip } from '../../shared/sitebouwer-compiler';
import { AFBEELDING_MASKERS } from '../../shared/sitebouwer-maskers-en-catalogus';
import { controleerNulEditorRuntimeInStatischeZip } from '../../shared/sitebouwer-bundel';
import { SITEBOUWER_AI_HULPMIDDELEN, genereerSiteBouwerSkillMd } from '../../shared/sitebouwer-vaardigheden';
import { bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import { decodeerAfbeelding, encodeerPngRgba } from '../../backend/sitebouwer-beeld-verwerker';
import {
  MAX_MEDIA_PER_SITE_AANTAL,
  behandelVitrineMediaProxyVerzoek,
  createSiteBouwerMediaRoutes,
  geheugenSiteBouwerMediaOpslag,
} from '../../backend/sitebouwer-media';
import { geheugenSiteBouwerOpslag } from '../../backend/sitebouwer-opslag';
import { geheugenSiteBouwerCmsOpslag } from '../../backend/sitebouwer-cms-opslag';
import {
  VITRINE_CSP,
  behandelVitrineVerzoek,
  createSiteBouwerVitrineRoutes,
  geheugenSiteBouwerVitrineOpslag,
} from '../../backend/sitebouwer-vitrine';

const checks: Array<{ naam: string; fn: () => Promise<void> | void }> = [];
const test = (naam: string, fn: () => Promise<void> | void) => {
  checks.push({ naam, fn });
};

function maakPngBytes(seed = 1): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    seed & 0xff, (seed >> 8) & 0xff, 0x01, 0x02,
  ]);
}

function maakCheckerboardPng(width = 120, height = 90): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const off = (y * width + x) * 4;
      const blok = ((x >> 3) + (y >> 3)) & 1;
      if (blok === 0) {
        rgba[off] = 15;
        rgba[off + 1] = 118;
        rgba[off + 2] = 110;
        rgba[off + 3] = 255;
      } else {
        rgba[off] = 248;
        rgba[off + 1] = 250;
        rgba[off + 2] = 252;
        rgba[off + 3] = 255;
      }
    }
  }
  const png = encodeerPngRgba(rgba, width, height);
  return new Uint8Array(png.buffer, png.byteOffset, png.byteLength);
}

function maakRouteDeps(opties: { vlag?: boolean; userId?: string } = {}) {
  const audits: Array<{ action: string; details?: Record<string, unknown> }> = [];
  const userId = opties.userId ?? 'eigenaar-008';
  const vlag = opties.vlag ?? true;
  return {
    audits,
    requireSession: async () => ({
      user: { id: userId, email: 'owner@example.com', naam: 'Олена' },
      sessionId: 'sess-008',
    }),
    vlagAan: async () => vlag,
    ladeFn: async (uid: string, body: unknown) => {
      const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
      return {
        userId: uid,
        ruimte: (b.tabContext === 'technisch' ? 'technisch' : 'prive') as 'prive' | 'technisch',
      };
    },
    auditFn: async (entry: { action: string; details?: Record<string, unknown> }) => {
      audits.push({ action: entry.action, details: entry.details });
      return { id: `aud-${audits.length}`, seq: audits.length, hash: '0'.repeat(64) };
    },
    rateLimitFn: async () => ({ ok: true, hits: 1, limit: 100, retryAfter: 0 }),
  };
}

function parseJsonBody(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>;
  if (raw && typeof raw === 'object' && 'body' in raw) {
    const b = (raw as { body: unknown }).body;
    return typeof b === 'string' ? (JSON.parse(b) as Record<string, unknown>) : (b as Record<string, unknown>);
  }
  return (raw ?? {}) as Record<string, unknown>;
}

function getStatus(raw: unknown): number {
  if (raw && typeof raw === 'object') {
    if ('statusCode' in raw) return Number((raw as { statusCode: number }).statusCode);
    if ('status' in raw) return Number((raw as { status: number }).status);
  }
  return 200;
}

// ---------------------------------------------------------------------------
// 1. Фотостудія, папки, теги, фокус, Image-Proxy (0 €), 45 SVG-масок
// ---------------------------------------------------------------------------

test('Фотостудія: папки, теги, фокус, пропорції та Undo/Redo/Reset працюють чисто й детерміновано', () => {
  assert.equal(normaliseerMapPad('../../secret\\foto/2026'), '/secret/foto/2026');
  assert.equal(normaliseerMapPad(''), '/');
  assert.equal(normaliseerMapPad('  /Герой / Головна/ '), '/Герой/Головна');

  assert.deepEqual(normaliseerMediaTags(['Hero', 'hero', '  Банер  ', '', 'Портфоліо']), ['Hero', 'Банер', 'Портфоліо']);
  assert.deepEqual(normaliseerFocalPoint({ x: -12, y: 140 }), { x: 0, y: 100 });
  assert.deepEqual(normaliseerFocalPoint(null), { x: 50, y: 50 });

  const c11 = berekenCropRectVoorVerhouding('1:1', 1600, 900);
  assert.ok(c11.w < 100 && c11.h === 100);
  const c916 = berekenCropRectVoorVerhouding('9:16', 1600, 900);
  assert.ok(c916.w < c11.w);

  let hist = maakFotoStudioGeschiedenis();
  hist = pasFotoBewerkingToe(hist, { helderheid: 120, contrast: 115, filterNaam: 'warm', rotatieGraden: 90, spiegelX: true });
  hist = pasFotoBewerkingToe(hist, { verzadiging: 140, warmte: 30 });
  assert.equal(hist.verleden.length, 2);
  assert.ok(bouwCanvasFilterCss(hist.huidig).includes('brightness(1.20)'));

  const tr = bouwTransformStijlVoorFoto(hist.huidig, { x: 25, y: 75 });
  assert.equal(tr.objectPosition, '25% 75%');
  assert.ok(tr.transform.includes('rotate(90deg)'));
  assert.ok(tr.transform.includes('scale(-1, 1)'));

  const naUndo = fotoStudioUndo(hist);
  assert.equal(naUndo.huidig.verzadiging, 100);
  assert.equal(naUndo.toekomst.length, 1);

  const naRedo = fotoStudioRedo(naUndo);
  assert.equal(naRedo.huidig.verzadiging, 140);

  const naReset = fotoStudioReset(naRedo);
  assert.equal(naReset.huidig.helderheid, 100);
  assert.equal(naReset.huidig.filterNaam, 'geen');
  assert.equal(naReset.huidig.rotatieGraden, 0);
});

test('Image-Proxy URL конструктор/парсер контролює межі 16..2400px і блокує небезпечні шляхи', () => {
  const url = bouwVitrineMediaProxyUrl('med-abc-123', {
    w: 1280,
    h: 720,
    focusX: 35,
    focusY: 65,
    kwaliteit: 84,
    formaat: 'webp',
    naam: 'hero image.webp',
  });
  assert.equal(url, '/api/vitrine/media/med-abc-123/v1/fill/w_1280,h_720,al_35_65,q_84,f_webp/hero-image.webp');

  const ok = parseerVitrineMediaProxyPad(url);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.params.w, 1280);
    assert.equal(ok.params.h, 720);
    assert.equal(ok.params.focusX, 35);
    assert.equal(ok.params.focusY, 65);
    assert.equal(ok.params.kwaliteit, 84);
    assert.equal(ok.params.formaat, 'webp');
  }

  const teKlein = parseerVitrineMediaProxyPad('/api/vitrine/media/med-abc/v1/fill/w_12,h_100,al_50_50,q_80/a.webp');
  assert.deepEqual(teKlein, { ok: false, code: 'AFMETING_BUITEN_BEREIK' });

  const teGroot = parseerVitrineMediaProxyPad('/api/vitrine/media/med-abc/v1/fill/w_2500,h_800,al_50_50,q_80/a.webp');
  assert.deepEqual(teGroot, { ok: false, code: 'AFMETING_BUITEN_BEREIK' });

  const trav = parseerVitrineMediaProxyPad('/api/vitrine/media/../etc/v1/fill/w_100,h_100/a.webp');
  assert.equal(trav.ok, false);
});

test('SVG_MASKER_VORMEN містить рівно 45 унікальних векторних масок', () => {
  assert.equal(SVG_MASKER_VORMEN.length, 45);
  const ids = new Set(SVG_MASKER_VORMEN.map((m) => m.id));
  assert.equal(ids.size, 45);
  assert.ok(vindSvgMaskerVorm('cirkel')?.clipPathInnerHtml.includes('<circle'));
  assert.ok(vindSvgMaskerVorm('zeshoek')?.clipPathInnerHtml.includes('<polygon'));
});

// ---------------------------------------------------------------------------
// 2. Медіасховище 55+ файлів, кошик/теги/фокус, Image-Proxy + кеш + аудит
// ---------------------------------------------------------------------------

test('Медіатека підтримує 55+ легких файлів без старого блокування 50 файлів, папки, теги, фокус і кошик', async () => {
  assert.ok(MAX_MEDIA_PER_SITE_AANTAL >= 500);
  const opslag = geheugenSiteBouwerMediaOpslag();
  const lade = { userId: 'u-media-1', ruimte: 'prive' as const };
  const anderLade = { userId: 'u-media-2', ruimte: 'prive' as const };
  const siteId = 'site-media-008';

  const uploadedIds: string[] = [];
  for (let i = 0; i < 58; i += 1) {
    const res = await opslag.voegMediaToe(lade, {
      siteId,
      bestandsnaam: `foto-${i}.png`,
      bytes: maakPngBytes(i + 1),
      breedte: 1200,
      hoogte: 800,
      altTekst: `Зображення ${i}`,
      mapPad: i % 2 === 0 ? '/каталог' : '/банери',
      tags: i % 3 === 0 ? ['hero', 'промо'] : ['галерея'],
      focalPoint: { x: 30, y: 40 },
    });
    uploadedIds.push(res.id);
  }

  const lijstAlle = await opslag.lijstMedia(lade, siteId);
  assert.equal(lijstAlle.items.length, 58);
  assert.ok((lijstAlle.mappen ?? []).includes('/каталог'));
  assert.ok((lijstAlle.mappen ?? []).includes('/банери'));

  const alleenHero = await opslag.lijstMedia(lade, siteId, { mapPad: '/каталог', tag: 'hero' });
  assert.ok(alleenHero.items.length > 0 && alleenHero.items.length < 58);
  assert.ok(alleenHero.items.every((it) => it.mapPad === '/каталог' && it.tags.includes('hero')));

  // Ізоляція за (userId, ruimte)
  const vreemd = await opslag.lijstMedia(anderLade, siteId);
  assert.equal(vreemd.items.length, 0);

  // Оновлення Фотостудії + точки фокусу + м’яке видалення у кошик -> відновлення -> очищення кошика
  const doelId = uploadedIds[0];
  const bewerkt = await opslag.werkMediaMetadataBij(lade, {
    siteId,
    mediaId: doelId,
    mapPad: '/обране',
    tags: ['портрет'],
    focalPoint: { x: 18, y: 72 },
    bewerkingen: { verhouding: '1:1', helderheid: 112, rotatieGraden: 90, filterNaam: 'natuurlijk' },
  });
  assert.ok(bewerkt);
  assert.equal(bewerkt.mapPad, '/обране');
  assert.deepEqual(bewerkt.focalPoint, { x: 18, y: 72 });
  assert.equal(bewerkt.bewerkingen.rotatieGraden, 90);

  const inPrullenbak = await opslag.naarPrullenbak(lade, { siteId, mediaId: doelId });
  assert.ok(inPrullenbak?.verwijderdOp);

  const actiefNaPrul = await opslag.lijstMedia(lade, siteId, { prullenbak: 'actief' });
  assert.equal(actiefNaPrul.items.length, 57);
  assert.equal(actiefNaPrul.prullenbakAantal, 1);
  const alleenPrul = await opslag.lijstMedia(lade, siteId, { prullenbak: 'alleen' });
  assert.equal(alleenPrul.items.length, 1);

  const hersteld = await opslag.herstelUitPrullenbak(lade, { siteId, mediaId: doelId });
  assert.equal(hersteld?.verwijderdOp, null);

  await opslag.naarPrullenbak(lade, { siteId, mediaId: uploadedIds[1] });
  const geledigd = await opslag.leegPrullenbak(lade, siteId);
  assert.equal(geledigd, 1);
  assert.equal((await opslag.lijstMedia(lade, siteId)).items.length, 57);

  // Перевірка власного явного ліміту в опціях
  const beperkt = geheugenSiteBouwerMediaOpslag({ limieten: { maxAantal: 2 } });
  await beperkt.voegMediaToe(lade, { siteId: 's1', bestandsnaam: '1.png', bytes: maakPngBytes(1) });
  await beperkt.voegMediaToe(lade, { siteId: 's1', bestandsnaam: '2.png', bytes: maakPngBytes(2) });
  await assert.rejects(
    () => beperkt.voegMediaToe(lade, { siteId: 's1', bestandsnaam: '3.png', bytes: maakPngBytes(3) }),
    /MEDIA_AANTAL_QUOTUM/,
  );
});

test('Локальний Image-Proxy віддає 200 (реальний ресайз 64x48 WebP), ETag, 304, Cache-Control, LQIP <= 24px, дисковий кеш і 400 при виході за межі', async () => {
  const opslag = geheugenSiteBouwerMediaOpslag();
  const lade = { userId: 'u-proxy', ruimte: 'prive' as const };
  const bronPng = maakCheckerboardPng(120, 90);
  const toegevoegd = await opslag.voegMediaToe(lade, {
    siteId: 'site-proxy',
    bestandsnaam: 'checker.png',
    bytes: bronPng,
    breedte: 120,
    hoogte: 90,
    focalPoint: { x: 40, y: 60 },
  });

  const tmpCache = mkdtempSync(join(tmpdir(), 'sb-proxy-cache-'));
  try {
    const pad = bouwVitrineMediaProxyUrl(toegevoegd.id, {
      w: 64,
      h: 48,
      focusX: 40,
      focusY: 60,
      kwaliteit: 80,
      naam: 'checker.webp',
    });

    const r1 = await behandelVitrineMediaProxyVerzoek(
      { pad, accept: 'image/webp' },
      { mediaOpslag: opslag, cacheDir: tmpCache },
    );
    assert.equal(r1.status, 200);
    assert.equal(r1.headers['Content-Type'], 'image/webp');
    assert.equal(r1.headers['Cache-Control'], 'public, max-age=86400');
    assert.ok(r1.headers.ETag.startsWith('"sb-'));
    assert.equal(r1.headers['X-SiteBouwer-Proxy-Cache'], 'MISS');
    assert.equal(r1.body.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(r1.body.subarray(8, 16).toString('ascii'), 'WEBPVP8L');
    const gedecodeerd = decodeerAfbeelding(r1.body);
    assert.ok(gedecodeerd, 'WebP-відповідь проксі повинна успішно декодуватися');
    assert.equal(gedecodeerd.width, 64);
    assert.equal(gedecodeerd.height, 48);
    assert.equal(readdirSync(tmpCache).length, 1);

    const r2 = await behandelVitrineMediaProxyVerzoek(
      { pad, ifNoneMatch: r1.headers.ETag, accept: 'image/webp' },
      { mediaOpslag: opslag, cacheDir: tmpCache },
    );
    assert.equal(r2.status, 304);
    assert.equal(r2.body.byteLength, 0);

    const r3 = await behandelVitrineMediaProxyVerzoek(
      { pad, accept: 'image/webp' },
      { mediaOpslag: opslag, cacheDir: tmpCache },
    );
    assert.equal(r3.status, 200);
    assert.equal(r3.headers['X-SiteBouwer-Proxy-Cache'], 'HIT_MEM');

    const padLqip = `${pad}?lqip=1`;
    const rLqip = await behandelVitrineMediaProxyVerzoek(
      { pad: padLqip, accept: 'image/webp' },
      { mediaOpslag: opslag, cacheDir: tmpCache },
    );
    assert.equal(rLqip.status, 200);
    assert.equal(rLqip.headers['X-SiteBouwer-LQIP'], '1');
    const gedecodeerdLqip = decodeerAfbeelding(rLqip.body);
    assert.ok(gedecodeerdLqip, 'LQIP-відповідь проксі повинна успішно декодуватися');
    assert.ok(gedecodeerdLqip.width >= 1 && gedecodeerdLqip.width <= 24);
    assert.ok(gedecodeerdLqip.height >= 1 && gedecodeerdLqip.height <= 24);

    const rBad = await behandelVitrineMediaProxyVerzoek(
      { pad: `/api/vitrine/media/${toegevoegd.id}/v1/fill/w_4000,h_300/bad.webp` },
      { mediaOpslag: opslag },
    );
    assert.equal(rBad.status, 400);
  } finally {
    rmSync(tmpCache, { recursive: true, force: true });
  }
});

test('Маршрути медіа блокують вимкнений прапорець (403 VLAG_UIT) і пишуть аудит для Фотостудії та кошика', async () => {
  const opslag = geheugenSiteBouwerMediaOpslag();
  const uitDeps = maakRouteDeps({ vlag: false });
  const uitRoutes = createSiteBouwerMediaRoutes({ ...uitDeps, mediaOpslag: opslag });
  const resUit = await uitRoutes['POST /api/owner/sitebouwer/media/bijwerken'][0]({
    event: {},
    body: { siteId: 's1', mediaId: 'm1' },
  } as never);
  assert.equal(getStatus(resUit), 403);
  assert.equal(parseJsonBody(resUit).error, 'VLAG_UIT');

  const aanDeps = maakRouteDeps({ vlag: true });
  const routes = createSiteBouwerMediaRoutes({ ...aanDeps, mediaOpslag: opslag });
  const up = await routes['POST /api/owner/sitebouwer/media/uploaden'][0]({
    event: {},
    body: {
      siteId: 's1',
      bestandsnaam: 'hero.png',
      dataBase64: Buffer.from(maakPngBytes(7)).toString('base64'),
      mapPad: '/hero',
      tags: ['головна'],
    },
  } as never);
  assert.equal(getStatus(up), 200);
  const mediaId = String((parseJsonBody(up).item as { id: string }).id);

  const bew = await routes['POST /api/owner/sitebouwer/media/bijwerken'][0]({
    event: {},
    body: {
      siteId: 's1',
      mediaId,
      focalPoint: { x: 20, y: 80 },
      bewerkingen: { verhouding: '16:9', contrast: 115 },
    },
  } as never);
  assert.equal(getStatus(bew), 200);

  await routes['POST /api/owner/sitebouwer/media/prullenbak'][0]({ event: {}, body: { siteId: 's1', mediaId } } as never);
  await routes['POST /api/owner/sitebouwer/media/herstellen'][0]({ event: {}, body: { siteId: 's1', mediaId } } as never);
  await routes['POST /api/owner/sitebouwer/media/prullenbak'][0]({ event: {}, body: { siteId: 's1', mediaId } } as never);
  await routes['POST /api/owner/sitebouwer/media/prullenbak/legen'][0]({ event: {}, body: { siteId: 's1' } } as never);

  const acties = aanDeps.audits.map((a) => a.action);
  assert.ok(acties.includes('owner.sitebouwer.media.bewerkt'));
  assert.ok(acties.includes('owner.sitebouwer.media.prullenbak'));
  assert.ok(acties.includes('owner.sitebouwer.media.hersteld'));
  assert.ok(acties.includes('owner.sitebouwer.media.prullenbak_geledigd'));
});

// ---------------------------------------------------------------------------
// 3. Префіксні перенаправлення 301/302 і санітизація власного коду
// ---------------------------------------------------------------------------

test('Префіксні перенаправлення 301/302 і захист від циклів/ланцюжків працюють точно', () => {
  const basis: RedirectRegel[] = [];
  const toegevoegd = voegRedirectVeiligToe(basis, {
    vanPad: '/staryj-blog/*',
    naarPad: '/blog/*',
    statusCode: 301,
    isPrefix: true,
    actief: true,
  });
  assert.equal(toegevoegd.ok, true);
  if (!toegevoegd.ok) return;

  const hitSub = zoekRedirectVoorPad(toegevoegd.regels, '/staryj-blog/stattya-1');
  assert.ok(hitSub);
  assert.equal(hitSub.naarPad, '/blog/stattya-1');
  assert.equal(hitSub.statusCode, 301);

  const hitRoot = zoekRedirectVoorPad(toegevoegd.regels, '/staryj-blog');
  assert.ok(hitRoot);
  assert.equal(hitRoot.naarPad, '/blog');

  // Самопетля префікса заборонена
  const zelf = valideerRedirectRegel(
    { vanPad: '/blog/*', naarPad: '/blog/*', statusCode: 301, isPrefix: true },
    toegevoegd.regels,
  );
  assert.equal(zelf.ok, false);

  // Цикл (/blog/* -> /staryj-blog/*) заборонений
  const cyclus = valideerRedirectRegel(
    { vanPad: '/blog/*', naarPad: '/staryj-blog/*', statusCode: 301, isPrefix: true },
    toegevoegd.regels,
  );
  assert.equal(cyclus.ok, false);

  // Сплощення ланцюжка (/arhiv/* -> /staryj-blog/* перетворюється на /arhiv/* -> /blog/*)
  const keten = voegRedirectVeiligToe(
    toegevoegd.regels,
    { vanPad: '/arhiv/*', naarPad: '/staryj-blog/*', statusCode: 302, isPrefix: true, actief: true },
    { platSlaan: true },
  );
  assert.equal(keten.ok, true);
  if (keten.ok) {
    assert.equal(keten.ketenAfgeplat, true);
    const hitArhiv = zoekRedirectVoorPad(keten.regels, '/arhiv/2025/osinn');
    assert.equal(hitArhiv?.naarPad, '/blog/2025/osinn');
  }
});

test('sanitiseerAangepasteCode очищує небезпечні скрипти й події, зберігаючи meta/link/style та JSON-LD', () => {
  const res = sanitiseerAangepasteCode({
    head: '<meta name="author" content="Олена" /><meta http-equiv="refresh" content="0;url=https://evil.test" /><link rel="canonical" href="https://example.org/" /><link rel="stylesheet" href="https://evil.test/x.css" /><script>alert(1)</script><script type="application/ld+json">{"@type":"Organization"}</script>',
    bodyStart: '<div onclick="evil()" style="background:url(javascript:alert(3))" class="banner"><a href="javascript:alert(2)">Лінійка</a><svg onload="alert(4)"></svg></div>',
    bodyEnd: '<style>.b{color:#111}</style><iframe src="https://evil.test"></iframe>',
  });
  assert.ok(res.slots.head.includes('meta name="author"'));
  assert.ok(res.slots.head.includes('rel="canonical"'));
  assert.ok(res.slots.head.includes('application/ld+json'));
  assert.ok(!res.slots.head.includes('http-equiv'));
  assert.ok(!res.slots.head.includes('stylesheet'));
  assert.ok(!res.slots.head.includes('alert(1)'));
  assert.ok(!res.slots.bodyStart.includes('onclick'));
  assert.ok(!res.slots.bodyStart.includes('style='));
  assert.ok(!res.slots.bodyStart.includes('<svg'));
  assert.ok(!res.slots.bodyStart.includes('javascript:'));
  assert.ok(res.slots.bodyEnd.indexOf('<iframe') === -1);
  assert.ok(res.waarschuwingen.length >= 5);
});

test('Публічний Image-Proxy блокує медіафайли неопублікованих сайтів', async () => {
  const ops = geheugenSiteBouwerMediaOpslag({ isSiteGepubliceerd: (id) => id === 'pub-site' });
  const lade = { userId: 'u-1', ruimte: 'prive' as const };
  const pubMedia = await ops.voegMediaToe(lade, { siteId: 'pub-site', bestandsnaam: 'pub.png', bytes: maakPngBytes(11) });
  const draftMedia = await ops.voegMediaToe(lade, { siteId: 'draft-site', bestandsnaam: 'draft.png', bytes: maakPngBytes(12) });
  const resPub = await behandelVitrineMediaProxyVerzoek(
    { methode: 'GET', pad: pubMedia.proxyUrl },
    { mediaOpslag: ops },
  );
  const resDraft = await behandelVitrineMediaProxyVerzoek(
    { methode: 'GET', pad: draftMedia.proxyUrl },
    { mediaOpslag: ops },
  );
  assert.equal(resPub.status, 200);
  assert.equal(resDraft.status, 404);
});

// ---------------------------------------------------------------------------
// 4. Повний компілятор 26 елементів, 45 масок, @container/@media, GEO-файли
// ---------------------------------------------------------------------------

test('Компілятор підтримує всі 26 видів елементів, 45 масок SVG, @container, 3 брейкпойнти і нуль runtime JS', () => {
  assert.equal(SITE_ELEMENT_SOORTEN.length, 26);

  const docBasis = bouwStartSiteDocument({
    titel: 'Студія Кераміки та Дизайну «Світанок»',
    slug: 'svitanok-studio',
    taal: 'uk',
    sjabloonId: 'zakelijk',
  });
  docBasis.site.beschrijving = 'Авторська кераміка, онлайн-бронювання майстер-класів та блог про ремесло.';

  const alleElementen: SiteElement[] = SITE_ELEMENT_SOORTEN.map((soort: SiteElementSoort, idx: number) => ({
    id: `el-${soort}-${idx}`,
    soort,
    naam: `Елемент ${soort}`,
    tekst: `Зміст ${soort}`,
    subtekst: `Підпис ${soort}`,
    niveau: soort === 'kop' ? 1 : undefined,
    src: soort === 'afbeelding' || soort === 'video' || soort === 'audio' || soort === 'lottie'
      ? 'https://example.com/media/sample.webp'
      : undefined,
    alt: soort === 'afbeelding' ? 'Керамічна ваза ручної роботи' : undefined,
    href: soort === 'menu' || soort === 'knop' || soort === 'sociaal' ? '/poslugy' : undefined,
    items: ['galerij', 'diashow', 'tabs', 'accordeon', 'menu', 'sociaal'].includes(soort)
      ? [
          { id: `it-${idx}-1`, titel: `Пункт 1 ${soort}`, tekst: 'Опис 1', href: '/blog', src: 'https://example.com/1.webp' },
          { id: `it-${idx}-2`, titel: `Пункт 2 ${soort}`, tekst: 'Опис 2', href: '/kontakt' },
        ]
      : undefined,
    stijl: {
      rooster: {
        kolomStart: 1,
        kolomSpan: 6,
        rijStart: idx + 1,
        rijSpan: 1,
        volgorde: idx + 1,
        perApparaat: {
          tablet: { kolomSpan: 8, volgorde: idx + 1 },
          telefoon: { kolomSpan: 12, volgorde: idx + 2 },
        },
      },
      maskerId: soort === 'afbeelding' ? 'zeshoek' : undefined,
      maskerFocus: soort === 'afbeelding' ? { x: 40, y: 60 } : undefined,
    },
  }));

  // Додаємо друге зображення з іншою маскою, щоб перевірити SVG defs
  alleElementen.push({
    id: 'el-mask-45',
    soort: 'afbeelding',
    naam: 'Маска щит',
    src: 'https://example.com/shield.webp',
    alt: 'Емблема студії',
    stijl: { maskerId: 'schild' },
  });

  const startDoc: SiteDocument = {
    ...docBasis,
    paginas: [
      {
        ...docBasis.paginas[0],
        secties: [
          {
            id: 'sec-alle-26',
            naam: 'Усі 26 елементів',
            semantiek: 'section',
            indeling: 'kolom',
            maxBreedtePx: 1200,
            paddingX: 24,
            gapPx: 16,
            achtergrond: '#ffffff',
            achtergrondVideo: {
              src: 'https://example.com/bg.mp4',
              alt: 'Фон студії',
              toonPauzeKnop: true,
            },
            minHoogtePx: 640,
            paddingY: 40,
            kinderen: alleElementen,
          },
        ],
      },
    ],
  };

  const compileOpties = {
    basisUrl: 'https://svitanok.example.com',
    blogBerichten: [
      {
        slug: 'sekrety-glazuri',
        titel: 'Секрети поливи та випалу',
        samenvatting: 'Як обрати температуру для кам’яної маси.',
        inhoudHtml: '<p>Повний гід по глазуруванню.</p>',
        status: 'gepubliceerd' as const,
        gepubliceerdOp: '2026-12-10T10:00:00Z',
      },
    ],
    dynamischeRoutes: [
      {
        collectieSleutel: 'proekty',
        collectieNaam: 'Проєкти',
        basisPad: '/proekty',
        items: [{ slug: 'kavyarnya-lviv', titel: 'Сервіз для кав’ярні', samenvatting: '48 чашок ручної роботи' }],
      },
    ],
    aangepasteCode: {
      head: '<meta name="theme-color" content="#0f766e" />',
      bodyStart: '<div class="top-note">Вітаємо</div>',
      bodyEnd: '<div class="end-note">2026</div>',
    },
    aangepasteRobotsTxt: 'User-agent: *\nAllow: /\nDisallow: /internal',
  };

  const uitvoer = compileerSiteNaarStatisch(startDoc, compileOpties);

  const html = uitvoer.bestanden['index.html'];
  const css = uitvoer.bestanden['assets/site.css'];
  const siteJs = uitvoer.bestanden['assets/site.js'];

  assert.ok(html);
  assert.ok(css);
  assert.ok(siteJs && siteJs.trim().length > 500, 'assets/site.js повинен бути згенерований і непорожній');
  for (const marker of ['IntersectionObserver', 'openLightbox', 'data-sb-lottie', 'data-sb-zoek-invoer', 'sendBeacon']) {
    assert.ok(siteJs.includes(marker), `У assets/site.js відсутній обробник ${marker}`);
  }

  // Жодних інлайн виконуваних <script>...</script> (лише application/ld+json або зовнішній /assets/site.js)
  for (const [pad, inhoud] of Object.entries(uitvoer.bestanden)) {
    if (!pad.endsWith('.html')) continue;
    const matches = [...inhoud.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
    let restZonderScript = inhoud;
    for (const m of matches) {
      const attrs = m[1] || '';
      const body = (m[2] || '').trim();
      const isJsonLd = /\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs);
      const isSiteJs = /\bsrc\s*=\s*["']\/assets\/site\.js["']/i.test(attrs) && body === '';
      assert.ok(isJsonLd || isSiteJs, `Неприпустимий <script> у ${pad}: ${m[0].slice(0, 120)}`);
      restZonderScript = restZonderScript.split(m[0]).join('');
    }
    assert.equal(/<script\b/i.test(restZonderScript), false, `Незакритий <script> у ${pad}`);
  }
  assert.ok(!css.includes('!important'));
  assert.ok(!/zoom\s*:/i.test(css));

  // Усі 45/45 масок AFBEELDING_MASKERS генерують валідний <clipPath> та CSS-правила через compileerSiteNaarStatisch
  assert.equal(AFBEELDING_MASKERS.length, 45);
  const alle45MaskerElementen: SiteElement[] = AFBEELDING_MASKERS.map((m) => ({
    id: `mask45-${m.id}`,
    soort: 'afbeelding',
    naam: m.naam.uk,
    src: 'https://example.com/mask-test.webp',
    alt: m.naam.uk,
    stijl: { maskerId: m.id, straalPx: 4 },
  }));
  const mask45Doc: SiteDocument = {
    ...docBasis,
    paginas: [
      {
        ...docBasis.paginas[0],
        secties: [
          {
            ...docBasis.paginas[0].secties[0],
            id: 'sec-mask45',
            kinderen: alle45MaskerElementen,
          },
        ],
      },
    ],
  };
  const mask45Uit = compileerSiteNaarStatisch(mask45Doc);
  const mask45Html = mask45Uit.bestanden['index.html'];
  const mask45Css = mask45Uit.bestanden['assets/site.css'];
  for (const m of AFBEELDING_MASKERS) {
    assert.ok(
      mask45Html.includes(`<clipPath id="sb-clip-${m.id}" clipPathUnits="objectBoundingBox">`),
      `Відсутній <clipPath> для маски ${m.id}`,
    );
    assert.ok(
      mask45Html.includes(`clip-path:url(#sb-clip-${m.id})`),
      `Відсутнє посилання clip-path для маски ${m.id}`,
    );
    assert.ok(
      mask45Css.includes(`.sb-el-mask45-${m.id}{`),
      `Відсутнє CSS-правило для елемента з маскою ${m.id}`,
    );
  }

  // Перевіряємо наявність ключових класів з 26 елементів та SVG масок
  for (const marker of [
    'sb-diashow',
    'sb-tabs',
    'sb-accordeon',
    'sb-mob-menu-dialoog',
    'role="dialog"',
    'sb-zoekbalk',
    'sb-bgvid-wrap',
    'sb-bgvid-pauze',
    'sb-audio-speler',
    'sb-lottie',
    'sb-kaart-osm',
    'sb-sociaal',
    'sb-blog-lijst',
    'sb-boeking',
    'sb-clip-zeshoek',
    'sb-clip-schild',
  ]) {
    assert.ok(html.includes(marker), `У HTML відсутній маркер ${marker}`);
  }

  // @container (--sb-schaal), 3 брейкпойнти, overflow-wrap, order/grid-row
  assert.ok(css.includes('@container'));
  assert.ok(css.includes('--sb-schaal: clamp(0px, 100 * 1cqw, 2560px)'));
  assert.ok(/@media\s*\(\s*max-width:\s*1280px\s*\)/.test(css));
  assert.ok(/@media\s*\(\s*max-width:\s*768px\s*\)/.test(css));
  assert.ok(/@media\s*\(\s*max-width:\s*390px\s*\)/.test(css));
  assert.ok(css.includes('overflow-wrap:break-word') || css.includes('overflow-wrap: break-word'));
  assert.ok(css.includes('min-width:0') || css.includes('min-width: 0'));
  assert.ok(css.includes('grid-row:'));
  assert.ok(css.includes(';order:') || css.includes('{order:'));

  // Статичні GEO та підсторінки
  assert.ok(uitvoer.bestanden['sitemap_index.xml']?.includes('/sitemap-blog.xml'));
  assert.ok(uitvoer.bestanden['sitemap.xml']?.includes('/bericht/sekrety-glazuri'));
  assert.ok(uitvoer.bestanden['robots.txt']?.includes('Disallow: /internal'));
  assert.ok(uitvoer.bestanden['llms.txt']?.includes('Секрети поливи та випалу'));
  assert.ok(uitvoer.bestanden['.well-known/mcp.json']?.includes('"protocol": "webmcp"'));
  assert.ok(uitvoer.bestanden['rss.xml']?.includes('<rss version="2.0">'));
  assert.ok(uitvoer.bestanden['blog/index.html']?.includes('sekrety-glazuri'));
  assert.ok(uitvoer.bestanden['bericht/sekrety-glazuri/index.html']?.includes('Секрети поливи та випалу'));
  assert.ok(uitvoer.bestanden['proekty/kavyarnya-lviv/index.html']?.includes('Сервіз для кав’ярні'));

  const zipBytes = maakSiteZip(startDoc, compileOpties);
  assert.ok(zipBytes.byteLength > 500);
  const zipNulCheck = controleerNulEditorRuntimeInStatischeZip(zipBytes);
  assert.equal(zipNulCheck.ok, true, zipNulCheck.fouten.join(', '));
  assert.ok(VITRINE_CSP.includes("script-src 'self'"));
  assert.ok(VITRINE_CSP.includes("connect-src 'self'"));
  assert.ok(!VITRINE_CSP.includes("script-src 'unsafe-inline'"));
});

// ---------------------------------------------------------------------------
// 5. Вітрина (SEO/GEO/WebMCP, блог/CMS без 404, пошук, приватна аналітика, DSAR)
// ---------------------------------------------------------------------------

test('Вітрина обслуговує sitemap_index, robots, llms.txt, WebMCP, блог/CMS без 404, префікс 301, пошук, аналітику без IP/cookie і DSAR', async () => {
  const siteOpslag = geheugenSiteBouwerOpslag();
  const cmsOpslag = geheugenSiteBouwerCmsOpslag();
  const dsarReacties = [
    {
      id: 'react-1',
      siteId: '',
      berichtId: 'post-1',
      auteurNaam: 'Марія',
      auteurEmail: 'maria@example.com',
      inhoud: 'Дуже корисна стаття!',
      aangemaaktOp: '2026-12-12T09:00:00Z',
    },
  ];

  const blogBerichten: Array<{
    slug: string;
    titel: string;
    samenvatting: string;
    inhoudHtml: string;
    status: 'gepubliceerd';
    gepubliceerdOp: string;
  }> = [
    {
      slug: 'yak-obraty-glinu',
      titel: 'Як обрати глину для першого виробу',
      samenvatting: 'Практичні поради для початківців.',
      inhoudHtml: '<p>Починайте з шамоту.</p>',
      status: 'gepubliceerd',
      gepubliceerdOp: '2026-12-11T10:00:00Z',
    },
  ];

  const lade = { userId: 'u-vitrine-8', ruimte: 'prive' as const };
  const gemaakt = await siteOpslag.maakSite(lade, {
    titel: 'Керамічна майстерня Олени',
    slug: 'olena-keramika',
    sjabloonId: 'zakelijk',
    taal: 'uk',
  });
  const siteId = gemaakt.site.id;
  dsarReacties[0].siteId = siteId;

  await siteOpslag.publiceerSite(lade, siteId, 'Реліз для GEO/SEO');

  const vitrineOpslag = geheugenSiteBouwerVitrineOpslag(siteOpslag, {
    cmsOpslag,
    blogBerichtenBron: () => blogBerichten,
    dsarReacties,
  });

  // Створюємо CMS-колекцію з публічними записами
  const { collectie } = await cmsOpslag.zaaiVerticalCollectie(lade, {
    siteId,
    verticalId: 'portfolio',
    taal: 'uk',
  });
  await cmsOpslag.publiceerCmsItems(lade, { siteId, collectieId: collectie.id, actie: 'publiceer' });

  // Форма + заявка для DSAR
  const form = await cmsOpslag.maakFormulier(lade, {
    siteId,
    sleutel: 'kontakt',
    titel: 'Зв’язатися',
    velden: [
      { id: 'v-naam', sleutel: 'naam', label: 'Ім’я', soort: 'TEXT_INPUT', contactMapping: 'naam', verplicht: true },
      { id: 'v-email', sleutel: 'email', label: 'Пошта', soort: 'EMAIL', contactMapping: 'email', verplicht: true },
    ],
    actief: true,
  });
  const inzRes = await cmsOpslag.noteerPubliekeInzending({
    siteId,
    formulierId: form.id,
    waarden: { naam: 'Марія', email: 'maria@example.com' },
    bronPad: '/',
  });
  assert.equal(inzRes.ok, true);

  // Власні налаштування, домен і префіксний 301
  await vitrineOpslag.koppelDomein(lade, siteId, { domeinHost: 'keramika.example.com', isPrimair: true, status: 'actief' });
  await vitrineOpslag.zetRedirect(lade, siteId, {
    vanPad: '/staryj-blog/*',
    naarPad: '/blog/*',
    statusCode: 301,
    isPrefix: true,
    actief: true,
  });
  await vitrineOpslag.slaVitrineInstellingenOp?.(lade, siteId, {
    robotsTxt: 'User-agent: *\nAllow: /\nDisallow: /admin-temp',
    aangepasteCode: { head: '<meta name="geo-ready" content="true" />' },
  });

  const deps = { vitrineOpslag, siteOpslag, cmsOpslag };
  const host = 'keramika.example.com';

  // GEO файли відкритості
  const idx = await behandelVitrineVerzoek({ host, pad: '/sitemap_index.xml' }, deps);
  assert.equal(idx.status, 200);
  assert.ok(idx.body.includes('/sitemap-blog.xml'));

  const rob = await behandelVitrineVerzoek({ host, pad: '/robots.txt' }, deps);
  assert.equal(rob.status, 200);
  assert.ok(rob.body.includes('Disallow: /admin-temp'));

  const llms = await behandelVitrineVerzoek({ host, pad: '/llms.txt' }, deps);
  assert.equal(llms.status, 200);
  assert.ok(llms.body.includes('Як обрати глину'));

  const mcp = await behandelVitrineVerzoek({ host, pad: '/.well-known/mcp.json' }, deps);
  assert.equal(mcp.status, 200);
  const mcpJson = JSON.parse(mcp.body) as { protocol: string; tools: Array<{ name: string }> };
  assert.equal(mcpJson.protocol, 'webmcp');
  assert.ok(mcpJson.tools.some((t) => t.name === 'site_search_content'));

  const rss = await behandelVitrineVerzoek({ host, pad: '/rss.xml' }, deps);
  assert.equal(rss.status, 200);
  assert.ok(rss.body.includes('yak-obraty-glinu'));

  // Прямий захід на Блог та CMS без 404
  const blogList = await behandelVitrineVerzoek({ host, pad: '/blog' }, deps);
  assert.equal(blogList.status, 200);
  assert.ok(blogList.body.includes('Як обрати глину'));

  const blogPost = await behandelVitrineVerzoek({ host, pad: '/bericht/yak-obraty-glinu' }, deps);
  assert.equal(blogPost.status, 200);
  assert.ok(blogPost.body.includes('Починайте з шамоту'));

  const blogAlias = await behandelVitrineVerzoek({ host, pad: '/post/yak-obraty-glinu' }, deps);
  assert.equal(blogAlias.status, 200);

  const cmsLijst = await behandelVitrineVerzoek({ host, pad: `/${collectie.sleutel}` }, deps);
  assert.equal(cmsLijst.status, 200);

  // Префіксний 301
  const redir = await behandelVitrineVerzoek({ host, pad: '/staryj-blog/yak-obraty-glinu' }, deps);
  assert.equal(redir.status, 301);
  assert.equal(redir.headers.Location, '/blog/yak-obraty-glinu');

  // Прямий пост блогу з cmsOpslag.bewaarBlogBericht також відкривається за /bericht/:slug без 404,
  // показує локалізовану категорію ('Загальне' замість 'algemeen') і схвалені коментарі
  const cmsPost = await cmsOpslag.bewaarBlogBericht(lade, {
    siteId,
    slug: 'pryamyy-cms-post',
    titel: 'Прямий пост із CMS',
    samenvatting: 'Короткий опис',
    inhoudHtml: '<p>Текст поста</p>',
    categorie: 'algemeen',
    status: 'gepubliceerd',
  });
  await cmsOpslag.voegBlogReactieToe({
    siteId,
    berichtId: cmsPost.id,
    auteurNaam: 'Тарас Читач',
    auteurEmail: 'taras.reader@example.com',
    inhoud: 'Схвалений коментар для вітрини!',
    directGoedgekeurd: true,
  });
  await cmsOpslag.voegBlogReactieToe({
    siteId,
    berichtId: cmsPost.id,
    auteurNaam: 'Спам Бот',
    auteurEmail: 'spam.bot@example.com',
    inhoud: 'Несхвалений коментар не має показуватися',
  });
  const blogNaCms = await behandelVitrineVerzoek({ host, pad: '/blog' }, deps);
  assert.equal(blogNaCms.status, 200);
  assert.ok(blogNaCms.body.includes('Загальне'));
  assert.ok(!blogNaCms.body.includes('>algemeen<'));

  const cmsPostRes = await behandelVitrineVerzoek({ host, pad: '/bericht/pryamyy-cms-post' }, deps);
  assert.equal(cmsPostRes.status, 200);
  assert.ok(cmsPostRes.body.includes('Прямий пост із CMS'));
  assert.ok(cmsPostRes.body.includes('Загальне'));
  assert.ok(cmsPostRes.body.includes('Схвалений коментар для вітрини!'));
  assert.ok(!cmsPostRes.body.includes('Несхвалений коментар не має показуватися'));

  // Миттєвий пошук
  const zoekRes = await behandelVitrineVerzoek({ host, pad: '/api/vitrine/zoek?q=глину' }, deps);
  assert.equal(zoekRes.status, 200);
  const zoekJson = JSON.parse(zoekRes.body) as { totaal: number; resultaten: Array<{ url: string }> };
  assert.ok(zoekJson.totaal >= 1);
  assert.ok(zoekJson.resultaten.some((x) => x.url.includes('/bericht/yak-obraty-glinu')));

  // Візит головної: жодних Set-Cookie, але статистика фіксується без сирих IP
  const home = await behandelVitrineVerzoek(
    {
      host,
      pad: '/',
      headers: { referer: 'https://www.google.com/search?q=keramika', 'user-agent': 'Mozilla/5.0 (iPhone)' },
      bezoekZaad: 'anon-seed-1',
    },
    deps,
  );
  assert.equal(home.status, 200);
  assert.equal(home.headers['Set-Cookie'], undefined);
  assert.ok(home.body.includes('geo-ready'));

  const routeDeps = maakRouteDeps({ vlag: true, userId: lade.userId });
  const ownerRoutes = createSiteBouwerVitrineRoutes({ ...routeDeps, opslag: siteOpslag, vitrineOpslag });

  const statRes = await ownerRoutes['POST /api/owner/sitebouwer/vitrine/statistiek/overzicht'][0]({
    event: {},
    body: { siteId, dagen: 30 },
  } as never);
  assert.equal(getStatus(statRes), 200);
  const statJson = parseJsonBody(statRes) as { totaalWeergaven: number; rijen: Array<{ verwijzerDomein: string; apparaat: string }> };
  assert.ok(statJson.totaalWeergaven >= 1);
  assert.ok(statJson.rijen.some((r) => r.verwijzerDomein === 'google.com' && r.apparaat === 'telefoon'));

  // Beacon POST /api/vitrine/statistieken/gebeurtenis фіксує подію (202) і збільшує лічильник переглядів
  const weergavenVoorBeacon = statJson.totaalWeergaven;
  const beaconRes = await behandelVitrineVerzoek(
    {
      host,
      methode: 'POST',
      pad: '/api/vitrine/statistieken/gebeurtenis',
      headers: { referer: 'https://news.ycombinator.com/item?id=1', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0)' },
      body: { pad: '/bericht/pryamyy-cms-post', soort: 'paginaweergave' },
      bezoekZaad: 'anon-beacon-2',
    },
    deps,
  );
  assert.equal(beaconRes.status, 202);
  const statNaBeacon = await vitrineOpslag.lijstBezoekStatistiek!(lade, siteId, 30);
  const totaalNaBeacon = statNaBeacon.reduce((acc, r) => acc + r.weergaven, 0);
  assert.ok(totaalNaBeacon > weergavenVoorBeacon);
  assert.ok(statNaBeacon.some((r) => r.pad === '/bericht/pryamyy-cms-post' && r.verwijzerDomein === 'news.ycombinator.com'));

  // DSAR експорт і видалення + аудит
  const dsarExp = await ownerRoutes['POST /api/owner/sitebouwer/vitrine/privacy/dsar'][0]({
    event: {},
    body: { siteId, email: 'maria@example.com', actie: 'exporteren' },
  } as never);
  assert.equal(getStatus(dsarExp), 200);
  const expJson = parseJsonBody(dsarExp);
  assert.equal(expJson.gevondenAantal, 2);

  const dsarWis = await ownerRoutes['POST /api/owner/sitebouwer/vitrine/privacy/dsar'][0]({
    event: {},
    body: { siteId, email: 'maria@example.com', actie: 'wissen' },
  } as never);
  assert.equal(getStatus(dsarWis), 200);
  assert.equal(parseJsonBody(dsarWis).verwijderdAantal, 2);
  assert.ok(routeDeps.audits.some((a) => a.action === 'owner.sitebouwer.vitrine.privacy_dsar'));
});

test('Оцінювач готовності SEO, приватна аналітика та інструменти AI/SKILL.md працюють коректно', () => {
  const doc = bouwStartSiteDocument({ titel: 'Тестова майстерня дизайну та архітектури', slug: 'arch-test', taal: 'uk', sjabloonId: 'zakelijk' });
  const score = berekenSeoGereedheidScore(doc, doc.paginas[0], 'uk');
  assert.ok(score.scorePct >= 0 && score.scorePct <= 100);
  assert.equal(score.punten.length, 8);

  assert.equal(normaliseerVerwijzerDomein('https://www.duckduckgo.com/?q=test', 'tarasevych.com'), 'duckduckgo.com');
  assert.equal(normaliseerVerwijzerDomein('https://tarasevych.com/hub', 'tarasevych.com'), '');
  assert.equal(herkenApparaatUitUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0)'), 'tablet');

  const h1 = hashBezoekerSessieDag({ siteId: 's1', dagIso: '2026-12-14', bezoekZaad: 'abc', userAgent: 'UA' });
  const h2 = hashBezoekerSessieDag({ siteId: 's1', dagIso: '2026-12-15', bezoekZaad: 'abc', userAgent: 'UA' });
  assert.notEqual(h1, h2);
  assert.equal(h1.length, 16);

  const bundel = maakDsarExportBundel({
    siteId: 's1',
    email: 'TEST@example.com',
    inzendingen: [
      {
        id: 'i1',
        siteId: 's1',
        formulierId: 'f1',
        waarden: { email: 'test@example.com' },
        contact: { email: 'test@example.com', naam: 'Тест' },
        status: 'nieuw',
        bronPad: '/',
        aangemaaktOp: '2026-12-14T00:00:00Z',
      },
    ],
  });
  assert.equal(bundel.gevondenAantal, 1);

  const toolNamen = SITEBOUWER_AI_HULPMIDDELEN.map((t) => t.methodName);
  for (const verwacht of ['manage-blog-posts', 'manage-media-fotostudio', 'manage-automations', 'inspect-webmcp-geo', 'privacy-analytics-dsar']) {
    assert.ok(toolNamen.includes(verwacht), `Відсутній AI-інструмент ${verwacht}`);
  }
  const skillUk = genereerSiteBouwerSkillMd(doc, 'uk', { publiekeUrl: 'https://hub.tarasevych.com/s/arch-test' });
  const skillNl = genereerSiteBouwerSkillMd(doc, 'nl', { publiekeUrl: 'https://hub.tarasevych.com/s/arch-test' });
  assert.ok(skillUk.includes('WebMCP') && skillUk.includes('llms.txt'));
  assert.ok(skillNl.includes('WebMCP') && skillNl.includes('llms.txt'));
});

test('Мовний закон, чистота shared/*.ts та CSS-гігієна дотримані у всіх 9 файлах Треку 7', () => {
  const ruRe = new RegExp('[\\u0401\\u0451\\u042A\\u044A\\u042B\\u044B\\u042D\\u044D]');
  const trackFiles = [
    'shared/sitebouwer-fotostudio-en-geo.ts',
    'backend/sitebouwer-media.ts',
    'src/sitebouwer/BouwerMediaPaneel.tsx',
    'shared/sitebouwer-seo.ts',
    'shared/sitebouwer-compiler.ts',
    'shared/sitebouwer-vaardigheden.ts',
    'backend/sitebouwer-vitrine.ts',
    'src/sitebouwer/BouwerSeoDomeinPaneel.tsx',
    'tests/eenheid/sitebouwer-008-media-seo-geo-vitrine.test.ts',
  ];

  for (const rel of trackFiles) {
    const tekst = readFileSync(rel, 'utf8');
    assert.equal(ruRe.test(tekst), false, `Знайдено неприпустимі символи у ${rel}`);
  }

  for (const sharedPad of [
    'shared/sitebouwer-fotostudio-en-geo.ts',
    'shared/sitebouwer-seo.ts',
    'shared/sitebouwer-vaardigheden.ts',
    'shared/sitebouwer-compiler.ts',
  ]) {
    const src = readFileSync(sharedPad, 'utf8');
    assert.equal(/['"]node:/.test(src), false, `node:* заборонено у ${sharedPad}`);
    assert.equal(/\.at\(/.test(src), false, `.at() заборонено у ${sharedPad}`);
    assert.equal(/\.replaceAll\(/.test(src), false, `.replaceAll() заборонено у ${sharedPad}`);
    assert.equal(/from ['"][^'"]*vlaggen/.test(src), false, `Прямий імпорт vlaggen заборонено у ${sharedPad}`);
    if (sharedPad !== 'shared/sitebouwer-compiler.ts') {
      assert.equal(/\b(window|document)\./.test(src), false, `DOM-звернення заборонено у ${sharedPad}`);
    }
  }

  for (const uiPad of ['src/sitebouwer/BouwerMediaPaneel.tsx', 'src/sitebouwer/BouwerSeoDomeinPaneel.tsx']) {
    const uiSrc = readFileSync(uiPad, 'utf8');
    const impToken = ['!', 'important'].join('');
    assert.equal(uiSrc.includes(impToken), false, `Заборонено CSS-примус у ${uiPad}`);
    assert.equal(/zoom\s*:/i.test(uiSrc), false, `Заборонено zoom: у ${uiPad}`);
    assert.equal(/position\s*:\s*['"]?fixed/i.test(uiSrc), false, `Заборонено position: fixed у ${uiPad}`);
  }
});

export async function main(): Promise<number> {
  let fouten = 0;
  for (const c of checks) {
    try {
      await c.fn();
      console.log(`OK   ${c.naam}`);
    } catch (e) {
      fouten += 1;
      console.error(`FOUT ${c.naam}:`, e);
    }
  }
  console.log(`\n${checks.length - fouten}/${checks.length} geslaagd (sitebouwer-008-media-seo-geo-vitrine)`);
  return fouten > 0 ? 1 : 0;
}
