import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
// @ts-expect-error -- plain ESM-script zonder typedeclaraties
import { securityBuildPlugin } from './scripts/beveiliging-bouw.mjs';
// @ts-expect-error -- plain ESM-script zonder typedeclaraties
import { extensieDownloadsPlugin } from './scripts/extensie-pakketten.mjs';
// @ts-expect-error -- plain ESM-script zonder typedeclaraties
import { vendorOngebundeldPlugin } from './scripts/derden-ongebundeld.mjs';
import { bronPad, isTechChunk, isTechModule } from './shared/tech-bundels';

// Technische chunks (beheerpagina's, zie shared/tech-bundels.ts) → dist/assets/tech/; de server serveert die map alleen met een
// geldige technische toegangscookie (backend/tech-bundels.ts). Ook de CSS van zo'n chunk gaat mee naar assets/tech/.
const WORTEL = process.cwd();
const leesBegin = (rel: string) => readFileSync(`${WORTEL}/${rel}`, 'utf8').slice(0, 200);
const techChunkNamen = new Set<string>(), openbareChunkNamen = new Set<string>();
const chunkNaam = (c: { name: string; facadeModuleId: string | null; moduleIds: readonly string[]; isEntry: boolean }) => {
  const tech = isTechChunk(c, WORTEL, leesBegin);
  (tech ? techChunkNamen : openbareChunkNamen).add(c.name);
  return tech ? 'assets/tech/[name]-[hash].js' : 'assets/[name]-[hash].js';
};
const assetNaam = (a: { names?: readonly string[]; name?: string }) => {
  const n = String(a.names?.[0] || a.name || '');
  const stam = n.replace(/\.css$/, '');
  return n.endsWith('.css') && techChunkNamen.has(stam) && !openbareChunkNamen.has(stam) ? 'assets/tech/[name]-[hash][extname]' : 'assets/[name]-[hash][extname]';
};

// Zelf-gehoste build: output altijd in dist/ (geen APPDEPLOY_*-variabelen meer).
// SOURCEMAP=hidden maakt sourcemaps zonder verwijzing in de bundel.
// Eigen versie in de bundel (18.10.2026): open tabbladen vergelijken die met /api/version en tonen «Сайт оновлено» (src/platform/
// nieuwe-versie.ts). Bron: UITROL-VERSIE van het pakket; zonder dat bestand leeg (dan geen vergelijking, nooit een valse melding).
const bouwVersie = (() => { try { const v = readFileSync('UITROL-VERSIE', 'utf8').trim(); return /^[0-9]{8}-[0-9]{6}$/.test(v) ? v : ''; } catch { return ''; } })();

// R2: підставляє відбиток складання в dist/service-worker.js (без зміни public/service-worker.js у робочому дереві),
// щоб кожен новий випуск гарантовано оновлював назви проміжних сховищ SHELL_CACHE / ASSET_CACHE /
// Vult de bouwstempel in dist/service-worker.js in zodat elke nieuwe release oude caches ongeldig maakt.
function serviceWorkerBuildPlugin(): Plugin {
  let outPad = resolve(WORTEL, 'dist');
  return {
    name: 'mijn-ruimte-sw-bouwstempel',
    apply: 'build',
    configResolved(cfg) {
      outPad = resolve(cfg.root, cfg.build.outDir);
    },
    writeBundle(_opties, bundel) {
      const swPad = resolve(outPad, 'service-worker.js');
      if (!existsSync(swPad)) throw new Error('SW_BOUWSTEMPEL_BESTAND_ONTBREEKT');
      const bron = readFileSync(swPad, 'utf8');
      if (!bron.includes('__MR_SW_BUILD__')) throw new Error('SW_BOUWSTEMPEL_PLAATSHOUDER_ONTBREEKT');
      const namen = Object.keys(bundel).sort().join('\n');
      const bundelHash = createHash('sha256').update(namen).digest('hex').slice(0, 12);
      const stempel = bouwVersie ? `${bouwVersie}-${bundelHash}` : bundelHash;
      writeFileSync(swPad, bron.replace('__MR_SW_BUILD__', stempel), 'utf8');
    },
  };
}

export default defineConfig({
  // extensieDownloadsPlugin: dist/downloads/ (o.a. extension-version.json) bij elke vite-build, anders 404 op elk subdomein.
  // vendorOngebundeldPlugin (23.10.2026): officeparser/slim en h5wasm ongewijzigd naar dist/assets/vendor/ i.p.v. door Rollup — scheelt het
  // grootste deel van de build-heap (zie scripts/derden-ongebundeld.mjs).
  plugins: [vendorOngebundeldPlugin(), react(), securityBuildPlugin(), extensieDownloadsPlugin(), serviceWorkerBuildPlugin()],
  define: { __MR_BOUW_VERSIE__: JSON.stringify(bouwVersie) },
  base: './',
  build: {
    // 22.10.2026: het berekenen van gzip-groottes na het bouwen liet vite met 2,5 GB heap sterven (OOM bij «computing gzip size»,
    // 5 400+ modules met mermaid/tesseract/merk-officieel). De cijfers zijn alleen informatief — uit, zodat de installer op een
    // BYOS-server met BOUW_HEAP_MB=2560 blijft werken.
    reportCompressedSize: false,
    cssCodeSplit: true,
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: process.env.SOURCEMAP === 'hidden' ? 'hidden' : false,
    rollupOptions: {
      // 23.10.2026 (gemeten met BOUW_HEAP_MB 2560 → 1536): zonder Rollup-cache (alleen nuttig in watch-modus) en met minder gelijktijdige
      // bestandsoperaties blijft er minder vast in de heap; samen met vendorOngebundeldPlugin slaagt de build nu met 2048 MB
      // (vroeger faalde hij af en toe met 2560).
      cache: false,
      maxParallelFileOps: 32,
      output: {
        chunkFileNames: chunkNaam,
        assetFileNames: assetNaam,
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/node_modules/')) {
            if (norm.includes('/node_modules/lucide-react/')) {
              const iconPart = norm.split('/icons/')[1];
              if (!iconPart) return 'vendor-icons-kern';
              const stam = iconPart.replace(/\.m?js$/, '');
              const SCHIL_ICONEN = new Set([
                'activity', 'alarm-clock', 'archive', 'archive-restore', 'arrow-down', 'arrow-left',
                'arrow-left-right', 'arrow-right', 'arrow-up', 'arrow-up-right', 'badge-alert', 'bell',
                'blocks', 'book-open', 'bot', 'brain', 'brain-circuit', 'briefcase', 'cable', 'calendar',
                'calendar-clock', 'calendar-days', 'check', 'chevron-down', 'chevron-left', 'chevron-right',
                'chevron-up', 'circle-dot', 'circle-help', 'clock', 'clock-3', 'cloud', 'copy', 'cpu',
                'download', 'ellipsis', 'external-link', 'eye', 'eye-off', 'file', 'file-text', 'fingerprint',
                'folder', 'folder-open', 'gauge', 'git-branch', 'git-commit-horizontal', 'git-pull-request',
                'github', 'globe', 'grid-2-x-2', 'grid-2x2', 'handshake', 'hard-drive', 'history', 'home',
                'house', 'house-plug', 'id-card', 'images', 'inbox', 'key-round', 'languages',
                'layout-dashboard', 'layout-grid', 'layers', 'life-buoy', 'link-2', 'list-checks', 'loader-2',
                'loader-circle', 'lock-keyhole', 'log-in', 'log-out', 'mail', 'mail-open', 'mails',
                'maximize-2', 'menu', 'message-square', 'minimize-2', 'monitor', 'monitor-smartphone', 'moon',
                'more-horizontal', 'mouse-pointer-2', 'mouse-pointer-click', 'network', 'newspaper',
                'notebook-text', 'palette', 'panel-left', 'panel-left-close', 'panel-left-open',
                'panels-top-left', 'paperclip', 'pencil', 'pencil-ruler', 'pin', 'plug', 'plus', 'rocket',
                'rotate-ccw', 'scale', 'search', 'search-x', 'send', 'server', 'settings', 'settings-2',
                'share-2', 'shield', 'shield-alert', 'shield-check', 'sliders-horizontal', 'sparkles',
                'square-check-big', 'star', 'sticky-note', 'sun', 'tag', 'terminal', 'text-cursor-input',
                'trash-2', 'undo-2', 'upload', 'user', 'user-check', 'user-plus', 'user-round', 'users',
                'webhook', 'workflow', 'x', 'zap',
              ]);
              if (SCHIL_ICONEN.has(stam)) return 'vendor-icons-kern';
              const c = stam[0] || 'a';
              if (c <= 'c') return 'vendor-icons-ac';
              if (c <= 'f') return 'vendor-icons-df';
              if (c <= 'i') return 'vendor-icons-gi';
              if (c <= 'l') return 'vendor-icons-jl';
              if (c <= 'o') return 'vendor-icons-mo';
              if (c <= 'r') return 'vendor-icons-pr';
              if (c <= 'u') return 'vendor-icons-su';
              return 'vendor-icons-vz';
            }
            if (
              (norm.includes('/node_modules/react/') ||
                (norm.includes('/node_modules/react-dom/') && !norm.includes('/node_modules/react-dom/server')) ||
                norm.includes('/node_modules/scheduler/')) &&
              !norm.includes('react-dom-server')
            ) {
              return 'vendor-react';
            }
            return undefined;
          }
          if (isTechModule(id, WORTEL, leesBegin)) return undefined;
          const rel = bronPad(id, WORTEL);
          if (rel === 'src/mail/mail-werkbank.css') return 'mail-werkbank';
          if (rel === 'src/mail/mail-bijlagen.css') return 'mail-bijlagen';
          return undefined;
        },
      },
    },
  },
});
