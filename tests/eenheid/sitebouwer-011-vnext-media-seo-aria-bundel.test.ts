// SITEBOUWER-011 — Wave 3B: Media (mappen, prullenbak, quotum, FotoStudio, mediaproxy 400/LQIP/ETag/304),
// SEO (7 Schema.org, score, prefix redirects + lusblokkade, sitemaps/robots/llms/SKILL/WebMCP, domein vs /s/:slug pariteit, VITRINE_CSP),
// Cookie-vrije statistieken + DSAR, Aria AI (5 snelle acties, Ollama SSRF, offline determinisme, atomaire Undo),
// .sitebouwer-bundel.zip round-trip, statische ZIP en basedOnSignature 409 + autosave revisie.
import { mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { checker } from './hulp/nep-google';
import {
  MAX_MEDIA_BESTAND_BYTES,
  MAX_MEDIA_PER_SITE_AANTAL,
  MAX_MEDIA_PER_SITE_BYTES,
  MAX_UITGEBREIDE_MEDIA_BYTES,
  behandelVitrineMediaProxy,
  geheugenSiteBouwerMediaOpslag,
} from '../../backend/sitebouwer-media';
import {
  berekenCropBronRechthoek,
  doeStudioOngedaan,
  doeStudioOpnieuw,
  duwStudioHistorieStap,
  maakStudioHistorie,
  resetStudioHistorie,
  type FotoStudioRecept,
} from '../../shared/sitebouwer-foto-studio';
import {
  SCHEMA_SOORTEN,
  berekenSeoScorePercentage,
  genereerLlmsTxt,
  genereerRobotsTxt,
  genereerSitemapIndexXml,
  genereerSiteSkillMd,
  genereerWebMcpManifest,
  voegRedirectVeiligToe,
  zoekRedirectVoorPad,
} from '../../shared/sitebouwer-seo';
import {
  VITRINE_CSP,
  behandelVitrineVerzoek,
  geheugenSiteBouwerVitrineOpslag,
} from '../../backend/sitebouwer-vitrine';
import {
  behandelVitrineStatistiekGebeurtenis,
  berekenDagBezoekerHash,
  geheugenSiteBouwerStatistiekenOpslag,
} from '../../backend/sitebouwer-statistieken';
import {
  commitAiTransactieNaarUndo,
  genereerOfflineAiPatch,
  maakContextChipVoorSelectie,
  type AriaSnelleActie,
} from '../../shared/sitebouwer-ai-patch';
import { valideerOllamaUrl } from '../../backend/sitebouwer-ai';
import {
  maakSiteBundelZip,
  pakSiteBundelZipUit,
} from '../../shared/sitebouwer-bundel';
import {
  compileerSiteNaarStatisch,
  maakSiteZip,
} from '../../shared/sitebouwer-compiler';
import {
  berekenPaginaSignature,
  geheugenSiteBouwerOpslag,
  SiteBouwerFout,
} from '../../backend/sitebouwer-opslag';
import { createSiteBouwerRoutes } from '../../backend/sitebouwer-routes';
import { bouwStartSiteDocument } from '../../shared/sitebouwer-sjablonen';
import {
  doeOngedaan,
  maakUndoStapel,
} from '../../shared/sitebouwer-undo';
import type { Lade } from '../../shared/ruimte-scheiding';

const LADE: Lade = { userId: '00000000-0000-4000-8000-000000000001', ruimte: 'prive' };

// Geldige 1x1 PNG-bytes (magic header + IHDR + IDAT + IEND)
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function parseRes(res: { statusCode: number; body: string }) {
  return { status: res.statusCode, data: JSON.parse(res.body) as Record<string, any> };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-011-vnext-media-seo-aria-bundel');
  const tmpCacheRoot = mkdtempSync(resolve('T:/mijn-ruimte/tijdelijke-bestanden', 'sb011-cache-'));

  try {
    // 1. Media: standaard 50/25MB vs ongelimiteerd, mappen, soft-delete Prullenbak + herstel, FotoStudio, mediaproxy
    const siteOpslag = geheugenSiteBouwerOpslag();
    const siteDoc = await siteOpslag.maakSite(LADE, {
      titel: 'Media & SEO Test',
      slug: 'media-seo-test',
      sjabloonId: 'agentschap',
      taal: 'nl',
    });

    const stdMedia = geheugenSiteBouwerMediaOpslag();
    const stdLijst = await stdMedia.lijstMedia(LADE, siteDoc.site.id);
    check(
      'geheugenSiteBouwerMediaOpslag() behoudt standaardquotum 50 / 25MB',
      stdLijst.maxAantal === MAX_MEDIA_PER_SITE_AANTAL
        && stdLijst.maxAantal === 50
        && stdLijst.maxBytes === MAX_MEDIA_PER_SITE_BYTES
        && stdLijst.maxBytes === 25 * 1024 * 1024
        && MAX_MEDIA_BESTAND_BYTES === 2 * 1024 * 1024,
    );

    const onbMedia = geheugenSiteBouwerMediaOpslag({
      maxAantal: null,
      maxBytes: null,
      maxBestandBytes: MAX_UITGEBREIDE_MEDIA_BYTES,
      staUitgebreidToe: true,
    });
    const onbLijst = await onbMedia.lijstMedia(LADE, siteDoc.site.id);
    check('Configureerbare ongelimiteerde media-opslag ondersteunt maxAantal=null en maxBytes=null', onbLijst.maxAantal === null && onbLijst.maxBytes === null);

    const mapA = await onbMedia.maakMap!(LADE, { siteId: siteDoc.site.id, naam: 'Hero Foto’s' });
    const mappen = await onbMedia.lijstMappen!(LADE, siteDoc.site.id);
    check('Media-map aangemaakt en opgelijst', mappen.length === 1 && mappen[0].id === mapA.id);

    const img = await onbMedia.voegMediaToe(LADE, {
      siteId: siteDoc.site.id,
      bestandsnaam: 'hero.png',
      bytes: PNG_1X1,
      breedte: 1200,
      hoogte: 800,
      altTekst: 'Hero beeld',
    });
    const verplaatst = await onbMedia.verplaatsNaarMap!(LADE, { siteId: siteDoc.site.id, mediaId: img.id, mapId: mapA.id });
    check('Media verplaatst naar map', verplaatst?.mapId === mapA.id);

    // Soft-delete naar prullenbak en herstel
    await onbMedia.verwijderMedia(LADE, { siteId: siteDoc.site.id, mediaId: img.id });
    const actiefNaWis = await onbMedia.lijstMedia(LADE, siteDoc.site.id);
    const prullenbak = await onbMedia.lijstMedia(LADE, siteDoc.site.id, { prullenbak: true });
    check('Soft-delete verplaatst media naar prullenbak', actiefNaWis.items.length === 0 && prullenbak.items.length === 1);

    const hersteld = await onbMedia.herstelMedia!(LADE, { siteId: siteDoc.site.id, mediaId: img.id });
    const actiefNaHerstel = await onbMedia.lijstMedia(LADE, siteDoc.site.id);
    check('herstelMedia herstelt bestand uit prullenbak', hersteld?.verwijderdOp === null && actiefNaHerstel.items.length === 1);

    // FotoStudio: FotoStudioRecept, Undo/Redo/Reset, smalle uitsnede 78x305px
    let hist = maakStudioHistorie({ helderheid: 100, contrast: 100 });
    const receptBewerkt: FotoStudioRecept = {
      ...hist.huidig,
      helderheid: 118,
      contrast: 112,
      verzadiging: 108,
      focalPoint: { x: 80, y: 25 },
    };
    hist = duwStudioHistorieStap(hist, receptBewerkt);
    check('FotoStudio duwt stap in geschiedenis', hist.huidig.helderheid === 118 && hist.verleden.length === 1);
    hist = doeStudioOngedaan(hist);
    check('FotoStudio Undo herstelt helderheid=100', hist.huidig.helderheid === 100);
    hist = doeStudioOpnieuw(hist);
    check('FotoStudio Redo herstelt helderheid=118', hist.huidig.helderheid === 118);
    hist = resetStudioHistorie(hist);
    check('FotoStudio Reset herstelt standaardrecept (100/100)', hist.huidig.helderheid === 100 && hist.huidig.contrast === 100);

    const crop78x305 = berekenCropBronRechthoek(1600, 1000, { ...hist.huidig, focalPoint: { x: 82, y: 30 } }, 78, 305);
    const bronVerhouding = crop78x305.sw / crop78x305.sh;
    const doelVerhouding = 78 / 305;
    check(
      'berekenCropBronRechthoek berekent smalle focal crop voor 78x305px container',
      crop78x305.sw > 0 && crop78x305.sh === 1000 && Math.abs(bronVerhouding - doelVerhouding) < 0.02 && crop78x305.sx > 0,
    );

    // Mediaproxy via HTTP-adapter behandelVitrineMediaProxy: 400 / LQIP / 200+ETag+immutable / 304
    const callProxy = async (opts: { w: number; h: number; lqip?: boolean; ifNoneMatch?: string }) => {
      let status = 0;
      let headers: Record<string, string> = {};
      let body = Buffer.alloc(0);
      await behandelVitrineMediaProxy(
        { headers: opts.ifNoneMatch ? { 'if-none-match': opts.ifNoneMatch } : {}, method: 'GET' },
        {
          headersSent: false,
          writeHead: (code: number, hdrs?: Record<string, string>) => {
            status = code;
            headers = (hdrs || {}) as Record<string, string>;
          },
          end: (chunk?: unknown) => {
            if (Buffer.isBuffer(chunk)) body = chunk;
          },
        } as any,
        {
          mediaId: img.id,
          w: opts.w,
          h: opts.h,
          lqip: opts.lqip,
          opslag: onbMedia,
          cacheDir: tmpCacheRoot,
          ...(opts.ifNoneMatch ? { ifNoneMatch: opts.ifNoneMatch } : {}),
        } as any,
      );
      return { status, headers, body };
    };

    const proxyBad = await callProxy({ w: 0, h: 5000 });
    check('behandelVitrineMediaProxy geeft 400 bij ongeldige afmetingen', proxyBad.status === 400);

    const proxyLqip = await callProxy({ w: 800, h: 600, lqip: true });
    check(
      'behandelVitrineMediaProxy ?lqip=1 geeft 200 image/svg+xml met immutable Cache-Control',
      proxyLqip.status === 200
        && String(proxyLqip.headers['Content-Type'] || '').includes('image/svg+xml')
        && String(proxyLqip.headers['Cache-Control'] || '').includes('immutable'),
    );

    const proxy200 = await callProxy({ w: 400, h: 300 });
    const etag = String(proxy200.headers.ETag || '');
    check(
      'behandelVitrineMediaProxy geeft 200 + ETag + Cache-Control: immutable',
      proxy200.status === 200
        && Boolean(etag)
        && String(proxy200.headers['Cache-Control'] || '').includes('immutable')
        && proxy200.body.byteLength === PNG_1X1.byteLength,
    );

    const proxy304 = await callProxy({ w: 400, h: 300, ifNoneMatch: etag });
    check('behandelVitrineMediaProxy geeft 304 Not Modified bij overeenkomende If-None-Match', proxy304.status === 304 && proxy304.body.byteLength === 0);

    // 2. SEO: 7 Schema.org soorten, score, prefix 301/302 + lus-afwijzing, sitemap_index, robots, llms, SKILL, WebMCP, domein vs /s/:slug pariteit
    check('SCHEMA_SOORTEN.length === 7', SCHEMA_SOORTEN.length === 7);
    const seoScore = berekenSeoScorePercentage(siteDoc, siteDoc.paginas[0]);
    check('berekenSeoScorePercentage geeft geldige score 0..100 en checks', seoScore.scorePct >= 0 && seoScore.scorePct <= 100 && seoScore.checks.length >= 5);

    const rdrPrefix = voegRedirectVeiligToe([], { vanPad: '/oud', naarPad: '/nieuw', statusCode: 301, isPrefix: true });
    check('Prefix 301-redirect geaccepteerd via voegRedirectVeiligToe', rdrPrefix.ok && rdrPrefix.regel.isPrefix === true);
    const prefixMatch = rdrPrefix.ok ? zoekRedirectVoorPad(rdrPrefix.regels, '/oud/subpagina') : null;
    check('Prefix redirect herschrijft subpad (/oud/subpagina -> /nieuw/subpagina)', prefixMatch?.naarPad === '/nieuw/subpagina' && prefixMatch?.statusCode === 301);

    const rdrStap1 = voegRedirectVeiligToe([], { vanPad: '/a', naarPad: '/b', statusCode: 302 });
    const rdrLus = rdrStap1.ok ? voegRedirectVeiligToe(rdrStap1.regels, { vanPad: '/b', naarPad: '/a', statusCode: 302 }) : null;
    check('Redirect-lus (/a -> /b -> /a) wordt geweigerd', Boolean(rdrLus && !rdrLus.ok && rdrLus.code === 'REDIRECT_LUS'));

    const basisUrl = 'https://voorbeeld-klant.example';
    const smIndex = genereerSitemapIndexXml(siteDoc, basisUrl);
    const robots = genereerRobotsTxt(siteDoc, basisUrl);
    const llms = genereerLlmsTxt(siteDoc, basisUrl);
    const skillMd = genereerSiteSkillMd(siteDoc, basisUrl);
    const webMcp = genereerWebMcpManifest(siteDoc, basisUrl);
    check('sitemap_index.xml, robots.txt, llms.txt, SKILL.md en WebMCP JSON zijn geldig', smIndex.includes('<sitemapindex') && robots.includes('Sitemap:') && llms.includes(siteDoc.site.titel) && skillMd.includes('# ') && Array.isArray(webMcp.tools));

    // Publiceer site en koppel eigen domein voor pariteitscontrole custom-domain vs /s/:slug
    await siteOpslag.publiceerSite(LADE, siteDoc.site.id, 'Wave 3B publicatie');
    const vitrineOpslag = geheugenSiteBouwerVitrineOpslag(siteOpslag);
    await vitrineOpslag.koppelDomein(LADE, siteDoc.site.id, { domeinHost: 'eigen-klant.example', isPrimair: true, status: 'actief' });

    for (const pad of ['/', '/robots.txt', '/sitemap_index.xml', '/llms.txt', '/SKILL.md', '/.well-known/site-mcp.json']) {
      const domeinAntw = await behandelVitrineVerzoek(
        { host: 'eigen-klant.example', pad },
        { vitrineOpslag, siteOpslag },
      );
      const slugAntw = await behandelVitrineVerzoek(
        { host: 'hub.voorbeeld.example', pad, slugFallback: siteDoc.site.slug },
        { vitrineOpslag, siteOpslag },
      );
      check(
        `Domein vs /s/:slug pariteit op ${pad} (status 200 + VITRINE_CSP)`,
        domeinAntw.status === 200
          && slugAntw.status === 200
          && domeinAntw.headers['Content-Security-Policy'] === VITRINE_CSP
          && slugAntw.headers['Content-Security-Policy'] === VITRINE_CSP,
      );
    }

    const domeinHome = await behandelVitrineVerzoek({ host: 'eigen-klant.example', pad: '/' }, { vitrineOpslag, siteOpslag });
    const inlineScripts = domeinHome.body.match(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>/gi) || [];
    check(
      'VITRINE_CSP laat script-src \'self\' toe zonder unsafe-inline en index.html bevat 0 inline <script>',
      VITRINE_CSP.includes("script-src 'self'")
        && !VITRINE_CSP.includes("script-src 'self' 'unsafe-inline'")
        && inlineScripts.length === 0
        && domeinHome.body.includes('assets/site.js'),
    );

    // 3. Cookie-vrije statistieken + roterende dag-HMAC hash + DSAR JSON/CSV export & wissen
    const statOpslag = geheugenSiteBouwerStatistiekenOpslag(async ({ siteSlug, siteId }) => {
      if (siteId === siteDoc.site.id || siteSlug === siteDoc.site.slug) {
        return { siteId: siteDoc.site.id, userId: LADE.userId, ruimte: LADE.ruimte };
      }
      return null;
    });

    const statAntw = await behandelVitrineStatistiekGebeurtenis(
      {
        event: { headers: { 'cf-connecting-ip': '198.51.100.42', 'user-agent': 'TestBrowser/1.0' } },
        body: { siteSlug: siteDoc.site.slug, pad: '/', gebeurtenis: 'pagina_weergave', viewportBreedte: 390 },
      },
      { vlagPubliekAan: async () => true, opslag: statOpslag },
    );
    const hedrKeys = Object.keys(statAntw.headers || {}).map((k) => k.toLowerCase());
    check('Cookie-vrije analytics zet geen Set-Cookie header en geeft status 200', statAntw.statusCode === 200 && !hedrKeys.includes('set-cookie'));

    const hashDag1 = berekenDagBezoekerHash(siteDoc.site.id, '198.51.100.42', 'UA', '2026-12-14');
    const hashDag2 = berekenDagBezoekerHash(siteDoc.site.id, '198.51.100.42', 'UA', '2026-12-15');
    check('Dagelijkse HMAC-bezoekerhash roteert per dag en blijft onomkeerbaar', hashDag1 !== hashDag2 && !hashDag1.includes('198.51.100.42'));

    const dsarJson = await statOpslag.voerDsarUit(LADE, { siteId: siteDoc.site.id, soort: 'export_json', onderwerpEmail: 'persoon@example.org' });
    const dsarCsv = await statOpslag.voerDsarUit(LADE, { siteId: siteDoc.site.id, soort: 'export_csv', onderwerpEmail: 'persoon@example.org' });
    check('DSAR exporteert zowel JSON als CSV', dsarJson.formaat === 'json' && Boolean(dsarJson.inhoud) && dsarCsv.formaat === 'csv' && String(dsarCsv.inhoud).includes('"dag","pad"'));

    const dsarWis = await statOpslag.voerDsarUit(LADE, { siteId: siteDoc.site.id, soort: 'wissen', onderwerpEmail: 'persoon@example.org' });
    const overzichtNaWis = await statOpslag.haalOverzicht(LADE, siteDoc.site.id, 30);
    check('DSAR wissen verwijdert verzamelde statistiekrijen', (dsarWis.gewistAantal ?? 0) >= 1 && overzichtNaWis.totaalWeergaven === 0);

    // 4. Aria AI: AriaContextChip, alle 5 snelle acties, Ollama SSRF-check, offline determinisme, atomaire Undo-rollback
    const chip = maakContextChipVoorSelectie(siteDoc, siteDoc.paginas[0], {
      sectieId: siteDoc.paginas[0].secties[0]?.id,
      elementId: siteDoc.paginas[0].secties[0]?.kinderen[0]?.id,
    });
    check('AriaContextChip herkent geselecteerd element/sectie', Boolean(chip.id && chip.titel && (chip.soort === 'element' || chip.soort === 'sectie')));

    const alle5Acties: AriaSnelleActie[] = ['genereer_sectie', 'herschrijf_tekst', 'ontwerp_merk', 'controleer_seo_a11y', 'uitleg'];
    for (const actie of alle5Acties) {
      const tx1 = genereerOfflineAiPatch({ opdracht: `Actie ${actie}`, doc: siteDoc, pagina: siteDoc.paginas[0], thema: siteDoc.site.thema, actie, contextChip: chip, taal: 'nl' });
      const tx2 = genereerOfflineAiPatch({ opdracht: `Actie ${actie}`, doc: siteDoc, pagina: siteDoc.paginas[0], thema: siteDoc.site.thema, actie, contextChip: chip, taal: 'nl' });
      check(`Aria snelle actie «${actie}» werkt deterministisch offline`, tx1.actie === actie && tx1.bronProvider === 'offline' && tx1.samenvatting.nl === tx2.samenvatting.nl);
    }

    check(
      'valideerOllamaUrl keurt 127.0.0.1 goed en weigert metadata/link-local/externe HTTP SSRF',
      valideerOllamaUrl('http://127.0.0.1:11434').ok === true
        && valideerOllamaUrl('http://169.254.169.254/latest/meta-data/').ok === false
        && valideerOllamaUrl('http://10.0.0.10:11434').ok === false
        && valideerOllamaUrl('http://extern.example:11434').ok === false
        && valideerOllamaUrl('https://ollama.eigen-server.example', { staExterneHttpsToe: true }).ok === true,
    );

    const voorSnapshot = JSON.stringify(siteDoc);
    const undoStapel = maakUndoStapel<typeof siteDoc>();
    const aiTx = genereerOfflineAiPatch({
      opdracht: 'Voeg tarieven-sectie toe',
      doc: siteDoc,
      pagina: siteDoc.paginas[0],
      thema: siteDoc.site.thema,
      actie: 'genereer_sectie',
      contextChip: chip,
      taal: 'nl',
    });
    const gecommit = commitAiTransactieNaarUndo(undoStapel, aiTx);
    check('commitAiTransactieNaarUndo verhoogt secties en registreert bron=ai Undo-stap', gecommit.ok && gecommit.doc.paginas[0].secties.length > siteDoc.paginas[0].secties.length && gecommit.stapel.verleden[0]?.bron === 'ai');
    const terug = doeOngedaan(gecommit.stapel);
    check('Undo rolt volledige AI-transactie atomair terug naar oorspronkelijk document', JSON.stringify(terug.hersteld) === voorSnapshot);

    // 5. .sitebouwer-bundel.zip round-trip + Statische HTML/CSS/JS ZIP (externe assets/site.js, 0 editor JS) + basedOnSignature 409 + autosave
    const bundelZip = maakSiteBundelZip({
      doc: siteDoc,
      media: [{ id: img.id, bestandsnaam: img.bestandsnaam, mimeType: img.mimeType, bytes: img.bytes, binair: PNG_1X1, altTekst: img.altTekst }],
      redirects: rdrPrefix.ok ? rdrPrefix.regels : [],
    });
    const uitgepaktBundel = pakSiteBundelZipUit(bundelZip);
    check(
      '.sitebouwer-bundel.zip round-trip behoudt manifest, site, media en redirects',
      uitgepaktBundel.ok && uitgepaktBundel.bundel.site.site.slug === siteDoc.site.slug && uitgepaktBundel.bundel.media.length === 1 && uitgepaktBundel.bundel.seo.redirects.length === 1,
    );

    const statischZip = maakSiteZip(siteDoc, { basisPad: '' });
    const zipEntries = unzipSync(statischZip);
    const zipBestanden = Object.keys(zipEntries);
    const statischIndex = Buffer.from(zipEntries['index.html'] || new Uint8Array()).toString('utf8');
    check(
      'Statische ZIP bevat index.html + externe assets/site.js + nul editor/React JS',
      zipBestanden.includes('index.html')
        && zipBestanden.includes('assets/site.js')
        && statischIndex.includes('assets/site.js')
        && !/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>/i.test(statischIndex)
        && !zipBestanden.some((k) => /HostEditorShell|BouwerStudio|react-dom/i.test(k)),
    );

    // basedOnSignature 409 conflict & autosave revisie
    const loaded = await siteOpslag.laadSite(LADE, siteDoc.site.id);
    const pag = loaded!.doc.paginas[0];
    const routes = createSiteBouwerRoutes({
      requireSession: async () => ({ user: { id: LADE.userId, email: 'eigenaar@example.org' } }),
      vlagAan: async () => true,
      opslag: siteOpslag,
      ladeFn: async () => LADE,
      rateLimitFn: async () => ({ ok: true, remaining: 99, resetAt: Date.now() + 60_000 }),
      auditFn: async () => undefined,
    });

    const staleRes = parseRes(
      await routes['POST /api/owner/sitebouwer/pagina/bewaren'][0]({
        event: {},
        body: {
          siteId: siteDoc.site.id,
          paginaId: pag.id,
          titel: pag.titel,
          pad: pag.pad,
          seo: pag.seo,
          secties: pag.secties,
          basedOnSignature: 'ongeldige-oude-signature',
        },
      }),
    );
    check('basedOnSignature mismatch geeft 409 SITEBOUWER_VEROUDERD', staleRes.status === 409 && staleRes.data.error === 'SITEBOUWER_VEROUDERD');

    const autosaveRes = parseRes(
      await routes['POST /api/owner/sitebouwer/pagina/autosave'][0]({
        event: {},
        body: {
          siteId: siteDoc.site.id,
          paginaId: pag.id,
          titel: 'Autosave Titel',
          pad: pag.pad,
          seo: pag.seo,
          secties: pag.secties,
          basedOnSignature: berekenPaginaSignature(pag),
        },
      }),
    );
    const naAutosave = await siteOpslag.laadSite(LADE, siteDoc.site.id);
    check(
      'POST /api/owner/sitebouwer/pagina/autosave maakt autosave-revisie aan',
      autosaveRes.status === 200
        && Boolean(autosaveRes.data.revisie?.id)
        && Boolean(naAutosave?.revisies.some((r) => r.omschrijving.startsWith('autosave:'))),
    );

    // Zorg ook voor SiteBouwerFout import controle (direct opslag-niveau)
    let opslagConflict = false;
    try {
      await siteOpslag.bewaarPagina(LADE, {
        siteId: siteDoc.site.id,
        paginaId: pag.id,
        secties: pag.secties,
        basedOnSignature: 'foutieve-sig',
      });
    } catch (err) {
      opslagConflict = err instanceof SiteBouwerFout && err.status === 409;
    }
    check('geheugenSiteBouwerOpslag.bewaarPagina gooit SiteBouwerFout(409) bij basedOnSignature conflict', opslagConflict);

    // Extra referentie bouwStartSiteDocument voor type-zekerheid
    const _dummy = bouwStartSiteDocument({ titel: 'Check', taal: 'uk' });
    check('compileerSiteNaarStatisch produceert geldige HTML voor basisdocument', Boolean(compileerSiteNaarStatisch(_dummy).bestanden['index.html']));

    return einde();
  } finally {
    rmSync(tmpCacheRoot, { recursive: true, force: true });
  }
}
