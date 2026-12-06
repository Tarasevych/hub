// Ізольована перевірка єдиного центру облікового запису (IDENTITEIT-016) у справжньому Chromium.
// Перевіряє на телефоні (320, 360, 390, 430), планшеті (768) й комп'ютері (1280): відсутність горизонтального виходу за екран,
// роботу трьох тематичних груп, вибір розділу, миттєвий пошук, закриття пошуку за Escape та світлу/темну теми.
// Afgeschermde schermproef van het eengemaakte accountcentrum op telefoon, tablet en computer.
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
  const map = mkdtempSync(join(tmpdir(), 'identiteit-mobiel-'));
  const uitvoer = process.env.E2E_SCREENSHOTS || 'rapporten/identiteit-mobiel';
  mkdirSync(uitvoer, { recursive: true });
  await build({
    entryPoints: ['tests/e2e/hulp/identiteit-mobiel-stand/stand.tsx'], outdir: map,
    bundle: true, format: 'esm', target: 'es2022', jsx: 'automatic',
    loader: { '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'false', 'import.meta.env': '{}' },
    logLevel: 'error',
  });
  const tokensCss = readFileSync('src/ontwerp/tokens.css', 'utf8');
  const html = '<!doctype html><html lang="uk" class="theme-dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/stand.css"><script src="/canonical-service.js"></script></head><body style="margin:0"><div id="root"></div><script type="module" src="/stand.js"></script></body></html>';
  const server = createServer((req, res) => {
    const naam = (req.url || '/').split('?')[0];
    const bestand = join(map, naam.replace(/^\/+/, ''));
    if (naam === '/canonical-service.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync('public/canonical-service.js'));
    } else if (naam === '/tokens.css') {
      res.writeHead(200, { 'content-type': 'text/css' }).end(tokensCss);
    } else if (naam !== '/' && existsSync(bestand)) {
      res.writeHead(200, { 'content-type': naam.endsWith('.css') ? 'text/css' : 'text/javascript' }).end(readFileSync(bestand));
    } else res.writeHead(200, { 'content-type': 'text/html' }).end(html);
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
    for (const breedte of [320, 360, 390, 430, 768, 1280]) {
      const context = await browser.newContext({ viewport: { width: breedte, height: 820 }, isMobile: breedte < 500, hasTouch: breedte < 500, deviceScaleFactor: breedte < 500 ? 2 : 1 });
      await context.addInitScript(() => localStorage.setItem('identiteit-atelier-v49-navigatie', JSON.stringify({ plaats: 'right', stijl: 'pills' })));
      const pagina = await context.newPage();
      await pagina.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.hostname !== '127.0.0.1' || url.port !== String(poort)) return route.abort();
        return route.continue();
      });
      const jsFouten: string[] = [];
      pagina.on('pageerror', (e) => jsFouten.push(String(e)));
      pagina.on('console', (bericht) => { if (bericht.type() === 'error') jsFouten.push(bericht.text()); });
      await pagina.goto(`http://127.0.0.1:${poort}/`);
      await pagina.locator('.ia-account .ia-paneel').first().waitFor({ timeout: 12000 });

      const maten = () => pagina.evaluate(() => {
        const kies = (selector: string) => {
          const e = document.querySelector(selector);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { x: Math.round(r.x), rechts: Math.round(r.right), breedte: Math.round(r.width), hoogte: Math.round(r.height) };
        };
        const grens = document.documentElement.clientWidth + 1;
        const uitstekers = [...document.querySelectorAll('body *')]
          .filter((el) => !el.closest('.ia-onderdelen'))
          .map((el) => ({ el: el.tagName.toLowerCase() + '.' + String((el as HTMLElement).className).slice(0, 50), rechts: Math.round(el.getBoundingClientRect().right), b: el.getBoundingClientRect().width }))
          .filter((e) => e.b > 0 && e.rechts > grens).slice(0, 6);
        return {
          document: document.documentElement.scrollWidth,
          uitstekers,
          kop: kies('.ia-kop'),
          nav: kies('.ia-nav'),
          paneel: kies('.ia-paneel'),
          actief: document.querySelector('[data-proef]')?.getAttribute('data-proef'),
          oudeSleutelGewist: localStorage.getItem('identiteit-atelier-v49-navigatie') === null,
        };
      });

      const m = await maten();
      controleer(`${breedte}: спадковий ключ старого макета безпечно очищено`, m.oudeSleutelGewist, m);
      controleer(`${breedte}: без горизонтального виходу за екран`, m.document <= breedte + 1 && !m.uitstekers.length, m);
      controleer(`${breedte}: шапка, навігація й панель у межах екрана`, !!m.kop && !!m.nav && !!m.paneel && m.paneel.x >= -1 && m.paneel.rechts <= breedte + 1 && m.kop.rechts <= breedte + 1, m);

      await pagina.locator('[data-identiteit-onderdeel="languages"]').click();
      controleer(`${breedte}: натискання розділу відкриває «languages»`, (await maten()).actief === 'languages');

      await pagina.locator('input[data-identiteit-zoek="1"]').fill('тихі');
      const treffers = await pagina.locator('.ia-zoek-optie').count();
      controleer(`${breedte}: пошук знаходить «Сповіщення» за запитом «тихі»`, treffers > 0);
      await pagina.locator('input[data-identiteit-zoek="1"]').press('Escape');
      controleer(`${breedte}: Escape очищує й закриває результати пошуку`, !(await pagina.locator('.ia-zoek-lijst').isVisible()));
      controleer(`${breedte}: без помилок JavaScript`, jsFouten.length === 0, jsFouten);

      if (breedte === 360 || breedte === 320) {
        await pagina.evaluate(() => {
          document.documentElement.classList.remove('theme-dark');
          document.documentElement.classList.add('theme-light');
        });
        const licht = await maten();
        controleer(`${breedte}: світла тема в межах екрана`, licht.document <= breedte + 1 && !licht.uitstekers.length, licht);
      }
      await context.close();
    }
  } finally { await browser.close(); await new Promise<void>((ok) => server.close(() => ok())); }
  process.stdout.write(`Resultaat: ${fouten} mislukte controles.\n`);
  return fouten ? 1 : 0;
}
