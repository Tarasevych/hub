// Автоматичний будівельний сторож дизайн-системи (ONTWERP-001).
// Bouwcontrole van het ontwerpstelsel (ONTWERP-001):
//   1. nul onbereikbare .ts/.tsx/.css-bestanden in src/ (esbuild metafile vanaf src/hoofd.tsx + *-werker.ts);
//   2. automatische ontdekking van ALLE CSS-bestanden van de actieve snede inclusief lui geladen (dynamic-import)
//      dialoogvensters, bijlagekijkers en werkbanken uit de esbuild-metafile-importboom;
//   3. nul niet-toegankelijkheids-/print-!important, nul verwijderde paletten en uitsluitend canonieke
//      breekpunten (640px / 641px / 960px / 961px — zowel min/max-width als CSS Media Queries Level 4 width >=/<=)
//      in de volledige snede, plus strikt dalende plafonds voor de nog niet geschaalde secties;
//   4. nul 'opruimen'-vlaggen, nul MaquetteHeld / modus="volledig" en geen terugkeer van verwijderde ballastpaden;
//   5. na-bouwcontrole op dist/assets/*.css en *.js: nul .mail-*/.google-mail-* selectors in index/schil-kern en
//      andere diensten (Instellingen, Cloud, AI, Huis, GitHub, MCP, CRM) en geen statische mail-chunk-import buiten Mail.

import { build } from 'esbuild';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const SNEDE_INGANGEN = [
  'src/hoofd.tsx',
  'src/CanoniekOmlijsting.tsx',
  'src/CanoniekAccountMenu.tsx',
  'src/MailFunctioneelWeergave.tsx',
  'src/MailOpstelZwevend.tsx',
  'src/MailNieuwBerichtDialoog.tsx',
  'src/InstellingencentrumWeergave.tsx',
  'src/IdentiteitBeheerWeergave.tsx',
  'src/identiteit/IdentiteitAccountPagina.tsx',
];

// Volledige applicatie geünificeerd (ONTWERP-001 Deel 2.8: 0 grenzen buiten de snede):
const NIET_MAIL_INGANGEN = [
  'src/CanoniekOmlijsting.tsx',
  'src/HubOverzichtWeergave.tsx',
  'src/cloud-vnext/CloudPagina.tsx',
  'src/AIDienstWeergave.tsx',
  'src/DomoticaWeergave.tsx',
  'src/huis/HuisPagina.tsx',
  'src/InstellingencentrumWeergave.tsx',
  'src/BeheerConsoleWeergave.tsx',
  'src/GitHubWeergave.tsx',
  'src/McpDienstWeergave.tsx',
  'src/agenten/AgentenPagina.tsx',
  'src/ApiPlatformWeergave.tsx',
  'src/klantrelatiebeheer/Klantrelatiebeheer.tsx',
  'src/VerbindingenCentrum.tsx',
  'src/afstemming-vnext/AfstemmingPagina.tsx',
  'src/foto/FotoPagina.tsx',
  'src/zoek/ZoekPagina.tsx',
];
const BUITEN_SNEDE_GRENZEN = new Set([]);

const TOEGESTANE_BREEDTES = new Set(['640px', '641px', '960px', '961px']);
const A11Y_OF_PRINT_MEDIA = /\b(print|prefers-reduced-motion|prefers-reduced-transparency|prefers-contrast|forced-colors)\b/i;
const MEDIA_BREEDTE_RE =
  /(?:(?:min|max)-width\s*:\s*(\d+(?:\.\d+)?px)|\bwidth\s*(?:<=|>=|<|>|=)\s*(\d+(?:\.\d+)?px)|(\d+(?:\.\d+)?px)\s*(?:<=|>=|<|>|=)\s*width\b)/gi;

const PLAFOND_OVERIGE_IMPORTANT = 0;
const PLAFOND_OVERIGE_PALET_BESTANDEN = 0;
// 28.12.2026 (поєднання з MAILGROEP-002): +16 сімейств нових кнопок поштових груп (mail-antwoord, mail-sleep, mail-kiezer, mail-bundel …) у src/mail/mail-groepen-werk.css.
// Тимчасова межа; повернення до 251 через IcoonActieKnop — нагадування №13 у NAHADUVANNYA.md.
const PLAFOND_KNOP_FAMILIES = 267;

const MAIL_OF_BIJLAGE_BUNDEL_RE =
  /^(?:Mail|mail-|dienst-mail-|uitgaande-post-achtergrond-|LeesVenster-|Weergave-|weergave-|Bijlage|bijlage-|VersieVergelijk-|Opstel|opsteller-|meer-tabbladen-|Afzender|afzenders-|Contacten|contacten-|ScanPaneel-|beelden-|ContextPaneel-|ics-gebeurtenissen-|UniverseelBestand|universeel-bestand-|toegankelijk-|Voorbeeld|voorbeeld-|Vertaling|ai-vertaling-|Bericht|Gesprek)/;
const MAIL_SELECTOR_LEK_RE = /\.(?:google-)?mail-[a-z0-9_-]+/i;
const STATISCHE_MAIL_IMPORT_RE =
  /\bimport\s*(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)?\s*(?:from\s*)?["']\.\/(?:Mail[A-Z]|mail-(?!afzenders-)|dienst-mail-|uitgaande-post-achtergrond-|LeesVenster-|Weergave-|Bijlage|bijlage-|VersieVergelijk-|Opstel|opsteller-|meer-tabbladen-|Afzender(?!Foto-)|afzenders-|Contacten|contacten-|ScanPaneel-|beelden-|ContextPaneel-|ics-gebeurtenissen-|UniverseelBestand|universeel-bestand-|toegankelijk-|Voorbeeld|voorbeeld-)[^"']+\.js["']/;

function loopMap(wortel, relMap) {
  const uit = [];
  const vol = join(wortel, relMap);
  if (!existsSync(vol)) return uit;
  for (const ent of readdirSync(vol, { withFileTypes: true })) {
    const rel = `${relMap}/${ent.name}`;
    if (ent.isDirectory()) uit.push(...loopMap(wortel, rel));
    else uit.push(rel);
  }
  return uit;
}

function verzamelSnedeCssUitMetafile(inputs, ingangen) {
  const bezocht = new Set();
  const wachtrij = [...ingangen];
  while (wachtrij.length) {
    const huidig = wachtrij.pop();
    if (bezocht.has(huidig) || !inputs[huidig]) continue;
    bezocht.add(huidig);
    for (const imp of inputs[huidig].imports) {
      const pad = imp.path.replace(/\\/g, '/');
      if (!pad.startsWith('src/')) continue;
      if (imp.kind === 'dynamic-import' && BUITEN_SNEDE_GRENZEN.has(pad)) continue;
      wachtrij.push(pad);
    }
  }
  return new Set([...bezocht].filter((p) => p.endsWith('.css')));
}

function isToegestaanImportant(decl) {
  let ouder = decl.parent;
  while (ouder) {
    if (ouder.type === 'atrule' && ouder.name.toLowerCase() === 'media' && A11Y_OF_PRINT_MEDIA.test(ouder.params)) {
      return true;
    }
    if (
      ouder.type === 'rule' &&
      /data-beweging\s*=\s*["']minder["']/.test(ouder.selector) &&
      /^(animation|transition|scroll-behavior)/i.test(decl.prop)
    ) {
      return true;
    }
    ouder = ouder.parent;
  }
  return false;
}

export function controleerGebouwdeBundels(wortel = process.cwd(), vereist = false) {
  const fouten = [];
  const assetsMap = join(wortel, 'dist/assets');
  if (!existsSync(assetsMap)) {
    if (vereist) fouten.push('dist/assets ontbreekt tijdens --na-bouw controle');
    return fouten;
  }
  const bestanden = readdirSync(assetsMap);
  for (const naam of bestanden) {
    const volPad = join(assetsMap, naam);
    if (/^mail-bijlage-cache-.*\.css$/.test(naam)) {
      fouten.push(`dist/assets/${naam}: verboden gedeelde CSS-bundel mail-bijlage-cache bestaat opnieuw`);
    }
    if (/^mail-bijlage-cache-.*\.js$/.test(naam) && readFileSync(volPad).byteLength > 80 * 1024) {
      fouten.push(`dist/assets/${naam}: verboden gedeelde mega-chunk mail-bijlage-cache (>80 KB) bestaat opnieuw`);
    }
    if (naam.endsWith('.css') && !MAIL_OF_BIJLAGE_BUNDEL_RE.test(naam)) {
      const inhoud = readFileSync(volPad, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const m = inhoud.match(MAIL_SELECTOR_LEK_RE);
      if (m) {
        fouten.push(`dist/assets/${naam}: bevat gelekte E-mail CSS-selector «${m[0]}» in niet-Mail bundel`);
      }
    }
    if (naam.endsWith('.js') && !MAIL_OF_BIJLAGE_BUNDEL_RE.test(naam)) {
      const inhoud = readFileSync(volPad, 'utf8');
      const m = inhoud.match(STATISCHE_MAIL_IMPORT_RE);
      if (m) {
        fouten.push(`dist/assets/${naam}: bevat statische top-level import van E-mail-bundel «${m[0]}»`);
      }
    }
  }
  return fouten;
}

export async function controleerOntwerp(wortel = process.cwd(), opties = {}) {
  const fouten = [];
  const alleSrc = loopMap(wortel, 'src');

  // 1. Verboden verwijderde artefacten en MaquetteHeld-aliassen
  for (const verbodenPad of [
    'src/maquette-kern/MaquetteKunst.tsx',
    'src/maquette-kern/MaquetteHeld.tsx',
    'scripts/huis-maquette.mjs',
    'scripts/maak-etalon-voorvertoning.mjs',
    'public/merk/plaats',
  ]) {
    if (existsSync(join(wortel, verbodenPad))) {
      fouten.push(`verwijderd ballastpad bestaat opnieuw: ${verbodenPad}`);
    }
  }

  for (const tsxPad of alleSrc.filter((p) => /\.(tsx?|css|mjs|js)$/.test(p))) {
    const bron = readFileSync(join(wortel, tsxPad), 'utf8');
    if (/\bMaquetteHeld\b/.test(bron)) {
      fouten.push(`${tsxPad}: bevat verboden referentie naar MaquetteHeld`);
    }
    if (/<SectieKop\b[^>]*\bmodus\s*=\s*['"]volledig['"]/.test(bron)) {
      fouten.push(`${tsxPad}: bevat verboden vitrine-prop modus="volledig" op <SectieKop>`);
    }
  }

  // 2. Nul onbereikbare code- of CSS-bestanden in src/ + automatische snede-ontdekking (incl. dynamic-import) via esbuild metafile
  const werkers = alleSrc.filter((p) => /-werker\.ts$/.test(p));
  const res = await build({
    absWorkingDir: wortel,
    entryPoints: ['src/hoofd.tsx', ...werkers],
    bundle: true,
    format: 'esm',
    splitting: true,
    packages: 'external',
    write: false,
    metafile: true,
    outdir: join(wortel, 'dist/.ontwerp-proef'),
    loader: { '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl', '.json': 'json' },
    logLevel: 'silent',
  });

  const genormaliseerdeInputs = {};
  for (const [k, v] of Object.entries(res.metafile.inputs)) {
    genormaliseerdeInputs[k.replace(/\\/g, '/')] = v;
  }
  const bereikt = new Set(Object.keys(genormaliseerdeInputs));
  const codeOfCss = alleSrc.filter((p) => /\.(tsx?|css|mjs|js)$/.test(p) && !p.endsWith('.d.ts'));
  for (const bestand of codeOfCss) {
    if (!bereikt.has(bestand)) {
      fouten.push(`onbereikbaar bronbestand in src/: ${bestand}`);
    }
  }

  for (const ingang of SNEDE_INGANGEN) {
    if (!genormaliseerdeInputs[ingang]) {
      fouten.push(`snede-ingang ontbreekt in esbuild metafile: ${ingang}`);
    }
  }
  const geunificeerdSet = verzamelSnedeCssUitMetafile(genormaliseerdeInputs, SNEDE_INGANGEN);

  // 2b. Nul statisch bereikbare E-mail-CSS-modules vanuit niet-Mail diensten
  {
    const bezochtStatisch = new Map();
    const wachtrijStatisch = NIET_MAIL_INGANGEN.filter((p) => genormaliseerdeInputs[p]).map((p) => [p, [p]]);
    for (const [p, keten] of wachtrijStatisch) bezochtStatisch.set(p, keten);
    while (wachtrijStatisch.length) {
      const [huidig, keten] = wachtrijStatisch.shift();
      const info = genormaliseerdeInputs[huidig];
      if (!info) continue;
      for (const imp of info.imports) {
        if (imp.kind === 'dynamic-import') continue;
        const pad = imp.path.replace(/\\/g, '/');
        if (!genormaliseerdeInputs[pad] || bezochtStatisch.has(pad)) continue;
        const volgende = [...keten, pad];
        bezochtStatisch.set(pad, volgende);
        wachtrijStatisch.push([pad, volgende]);
      }
    }
    for (const [pad, keten] of bezochtStatisch.entries()) {
      if (pad.endsWith('.css') && /(?:^|\/)mail[-/]/.test(pad)) {
        fouten.push(`statisch E-mail-CSS-lek buiten Mail: ${keten.join(' -> ')}`);
      }
    }
  }
  // 3. Nul 'opruimen'-vlaggen in shared/vlaggen.ts
  const vlaggenBron = readFileSync(join(wortel, 'shared/vlaggen.ts'), 'utf8');
  if (/status\s*:\s*['"]opruimen['"]/.test(vlaggenBron)) {
    fouten.push('shared/vlaggen.ts bevat nog een vlag met status "opruimen"');
  }

  // 4. CSS-controles over de volledige automatisch ontdekte snede (incl. lui geladen modules) + plafonds daarbuiten
  const cssBestanden = alleSrc.filter((p) => p.endsWith('.css'));
  const verbodenPalet = /\b(theme-plum(?:-light|-dark)?|palet-violet|palet-puur|palet-grifel)\b/;

  let overigeImportant = 0;
  let overigePaletBestanden = 0;
  const knopFamilies = new Set();

  for (const pad of cssBestanden) {
    const inhoud = readFileSync(join(wortel, pad), 'utf8');
    const zonderCommentaar = inhoud.replace(/\/\*[\s\S]*?\*\//g, '');

    for (const m of zonderCommentaar.matchAll(/\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:btn|button|knop))\b/g)) {
      const fam = m[1].split('-').slice(0, 2).join('-');
      knopFamilies.add(fam);
    }

    if (geunificeerdSet.has(pad)) {
      if (verbodenPalet.test(zonderCommentaar)) {
        fouten.push(`${pad}: bevat verwijderde paletklasse in snede (theme-plum / palet-violet / palet-puur / palet-grifel)`);
      }

      const root = postcss.parse(zonderCommentaar, { from: pad });
      root.walkDecls((decl) => {
        if (!decl.important) return;
        if (!isToegestaanImportant(decl)) {
          fouten.push(`${pad}: niet-toegestane !important op «${decl.prop}» in «${decl.parent?.selector || '@'}»`);
        }
      });

      root.walkAtRules('media', (at) => {
        for (const wm of at.params.matchAll(MEDIA_BREEDTE_RE)) {
          const waarde = (wm[1] || wm[2] || wm[3]).toLowerCase();
          if (!TOEGESTANE_BREEDTES.has(waarde)) {
            fouten.push(`${pad}: niet-canoniek @media-breekpunt «${wm[0]}» (alleen 640px / 641px / 960px / 961px toegestaan)`);
          }
        }
      });
    } else {
      if (verbodenPalet.test(zonderCommentaar)) {
        overigePaletBestanden++;
      }
      const zonderReduced = zonderCommentaar.replace(
        /@media\s*\([^)]*(?:print|prefers-reduced-motion|prefers-reduced-transparency|prefers-contrast|forced-colors)[^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi,
        ''
      );
      overigeImportant += (zonderReduced.match(/!important/g) || []).length;
    }
  }

  if (overigePaletBestanden > PLAFOND_OVERIGE_PALET_BESTANDEN) {
    fouten.push(
      `aantal CSS-bestanden buiten snede met oude paletklassen (${overigePaletBestanden}) overschrijdt plafond (${PLAFOND_OVERIGE_PALET_BESTANDEN})`
    );
  }
  if (overigeImportant > PLAFOND_OVERIGE_IMPORTANT) {
    fouten.push(`aantal !important buiten snede (${overigeImportant}) overschrijdt plafond (${PLAFOND_OVERIGE_IMPORTANT})`);
  }
  if (knopFamilies.size > PLAFOND_KNOP_FAMILIES) {
    fouten.push(`aantal knop-CSS-families (${knopFamilies.size}) overschrijdt plafond (${PLAFOND_KNOP_FAMILIES})`);
  }

  // 5. Na-bouw bundel-isolatiecontrole op dist/assets (altijd bij --na-bouw; anders alleen wanneer dist/assets bestaat en naBouw gevraagd is)
  if (opties.naBouw) {
    fouten.push(...controleerGebouwdeBundels(wortel, true));
  }

  return {
    fouten,
    statistiek: {
      codeOfCss: codeOfCss.length,
      cssBestanden: cssBestanden.length,
      geunificeerd: geunificeerdSet.size,
      overigeImportant,
      overigePaletBestanden,
      knopFamilies: knopFamilies.size,
    },
  };
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  const stil = process.argv.includes('--stil');
  const naBouw = process.argv.includes('--na-bouw');
  const wortelArgIdx = process.argv.indexOf('--wortel');
  const doelWortel = wortelArgIdx >= 0 && process.argv[wortelArgIdx + 1] ? resolve(process.argv[wortelArgIdx + 1]) : process.cwd();
  const { fouten, statistiek } = await controleerOntwerp(doelWortel, { naBouw });
  if (fouten.length) {
    for (const f of fouten.slice(0, 50)) console.error(`[ontwerp-controle] FOUT ${f}`);
    console.error(`[ontwerp-controle] ${fouten.length} fout(en)`);
    process.exit(1);
  }
  if (!stil) {
    console.log(
      `[ontwerp-controle] OK${naBouw ? ' (--na-bouw)' : ''} · ${statistiek.codeOfCss} bereikbare src-bestanden (${statistiek.cssBestanden} CSS), ` +
        `${statistiek.geunificeerd} automatisch (incl. dynamic-import) ontdekte snede-CSS-modules met 0 !important en 640/960-breekpunten, ` +
        `overige !important=${statistiek.overigeImportant}/${PLAFOND_OVERIGE_IMPORTANT}, overige paletbestanden=${statistiek.overigePaletBestanden}/${PLAFOND_OVERIGE_PALET_BESTANDEN}, knopfamilies=${statistiek.knopFamilies}/${PLAFOND_KNOP_FAMILIES}`
    );
  }
}
