// ДУБЛІ-001 / IDENTITEIT-016: навігація єдиного центру облікового запису — у групах і розділах немає двох однакових піктограм,
// на телефоні й ПК, у світлій і темній темах, без слів «прототип» чи «Account Atelier».
// Geen twee gelijke pictogrammen in de groepen en onderdelen van het eengemaakte accountcentrum.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtempSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { chromeArgs } from './server';

const vereist = createRequire(import.meta.url);
const PW_PAD = process.env.PLAYWRIGHT_CORE || '/home/antigravity/.local/share/e2e-tools/node_modules/playwright-core';
const { chromium } = vereist(PW_PAD) as typeof import('playwright-core');

export async function main(): Promise<number> {
  const map = mkdtempSync(join(tmpdir(), 'dubli-001-'));
  const uitvoer = process.env.E2E_SCREENSHOTS || 'rapporten/dubli-001';
  mkdirSync(uitvoer, { recursive: true });
  await build({
    entryPoints: ['tests/e2e/hulp/identiteit-maquette-stand/stand.tsx'], outdir: map,
    bundle: true, format: 'esm', target: 'es2022', jsx: 'automatic',
    loader: { '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl', '.jpg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'false', 'import.meta.env': '{}' },
    logLevel: 'error',
  });
  const tokensCss = readFileSync('src/ontwerp/tokens.css', 'utf8');
  const html = '<!doctype html><html class="theme-dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/stand.css"><script src="/canonical-service.js"></script></head><body style="margin:0"><div id="root"></div><script type="module" src="/stand.js"></script></body></html>';
  const server = createServer((req, res) => {
    const naam = (req.url || '/').split('?')[0];
    const bestand = join(map, naam.replace(/^\/+/, ''));
    if (naam === '/canonical-service.js') res.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync('public/canonical-service.js'));
    else if (naam === '/tokens.css') res.writeHead(200, { 'content-type': 'text/css' }).end(tokensCss);
    else if (naam !== '/' && existsSync(bestand)) res.writeHead(200, { 'content-type': naam.endsWith('.css') ? 'text/css' : 'text/javascript' }).end(readFileSync(bestand));
    else res.writeHead(200, { 'content-type': 'text/html' }).end(html);
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const poort = (server.address() as { port: number }).port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', ...chromeArgs(poort)] });
  let fouten = 0;
  const controleer = (naam: string, geldig: boolean, detail?: unknown) => {
    process.stdout.write(`${geldig ? '✓' : '✗'} ${naam}${geldig ? '' : `: ${JSON.stringify(detail)}`}\n`);
    if (!geldig) fouten++;
  };
  try {
    for (const { breedte, licht, taal } of [
      { breedte: 360, licht: true, taal: 'uk' }, { breedte: 360, licht: false, taal: 'uk' },
      { breedte: 1280, licht: true, taal: 'nl' }, { breedte: 1280, licht: false, taal: 'uk' },
    ]) {
      const naam = `${breedte}/${taal}/${licht ? 'licht' : 'donker'}`;
      const context = await browser.newContext({ viewport: { width: breedte, height: 860 }, isMobile: breedte < 500, hasTouch: breedte < 500, deviceScaleFactor: 2 });
      const pagina = await context.newPage();
      await pagina.route('**/*', (route) => { const u = new URL(route.request().url()); return u.hostname === '127.0.0.1' && u.port === String(poort) ? route.continue() : route.abort(); });
      const jsFouten: string[] = [];
      pagina.on('pageerror', (e) => jsFouten.push(String(e)));
      await pagina.goto(`http://127.0.0.1:${poort}/?lang=${taal}`);
      await pagina.locator('.ia-account').waitFor({ timeout: 15000 });
      if (licht) {
        await pagina.evaluate(() => {
          document.documentElement.classList.remove('theme-dark');
          document.documentElement.classList.add('theme-light');
        });
      }

      const groepIconen = await pagina.$$eval('.ia-groep-knop .ia-groep-icoon', (els) => els.map((e) => e.innerHTML));
      const alleOnderdeelIconen: string[] = [];
      for (const groepId of ['ruimte', 'profiel', 'beveiliging']) {
        await pagina.click(`[data-identiteit-groep="${groepId}"]`);
        const iconen = await pagina.$$eval('.ia-onderdeel-pil svg', (els) => els.map((e) => e.innerHTML));
        alleOnderdeelIconen.push(...iconen);
      }

      const uniekTotaal = new Set([...groepIconen, ...alleOnderdeelIconen]);
      controleer(`${naam}: усі 16 піктограм (3 групи + 13 розділів) різні й не дублюються`, groepIconen.length === 3 && alleOnderdeelIconen.length === 13 && uniekTotaal.size === 16, { groepen: groepIconen.length, onderdelen: alleOnderdeelIconen.length, uniek: uniekTotaal.size });
      const tekst = await pagina.evaluate(() => document.querySelector('.ia-account')?.textContent || '');
      controleer(`${naam}: немає слів «прототип» / «Дизайн-концепт» / «Account Atelier»`, !/прототип|Дизайн-концепт|Account Atelier|Ontwerpconcept|prototype/i.test(tekst));
      controleer(`${naam}: без помилок JS`, jsFouten.length === 0, jsFouten);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  return fouten ? 1 : 0;
}
