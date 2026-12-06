// IDENTITEIT-016: єдиний центр облікового запису у справжньому Chrome — монтування лише активного розділу,
// переходи між трьома групами й розділами, збереження унікальності id у документі, відсутність горизонтального прокручування
// на телефоні, планшеті й комп'ютері, обидві мови й теми.
// Het eengemaakte accountcentrum in een echte Chrome: enkel actief onderdeel gemonteerd, unieke id's, geen uitschuiven.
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
  const map = mkdtempSync(join(tmpdir(), 'identiteit-eenheid-'));
  const uitvoer = process.env.E2E_SCREENSHOTS || 'rapporten/identiteit-maquette-kaart';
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
    const gevallen: { breedte: number; taal: 'uk' | 'nl'; licht: boolean }[] = [
      { breedte: 390, taal: 'uk', licht: false }, { breedte: 390, taal: 'nl', licht: true },
      { breedte: 768, taal: 'uk', licht: true }, { breedte: 1280, taal: 'uk', licht: false }, { breedte: 1280, taal: 'nl', licht: false },
    ];
    for (const { breedte, taal, licht } of gevallen) {
      const naam = `${breedte}/${taal}/${licht ? 'licht' : 'donker'}`;
      const context = await browser.newContext({ viewport: { width: breedte, height: 860 }, isMobile: breedte < 500, hasTouch: breedte < 500, deviceScaleFactor: 1 });
      const pagina = await context.newPage();
      await pagina.route('**/*', (route) => { const u = new URL(route.request().url()); return u.hostname === '127.0.0.1' && u.port === String(poort) ? route.continue() : route.abort(); });
      const jsFouten: string[] = [];
      pagina.on('pageerror', (e) => jsFouten.push(String(e)));
      pagina.on('console', (b) => { if (b.type() === 'error') jsFouten.push(b.text()); });
      await pagina.goto(`http://127.0.0.1:${poort}/?lang=${taal}`);
      await pagina.locator('.ia-account').waitFor({ timeout: 15000 });
      if (licht) {
        await pagina.evaluate(() => {
          document.documentElement.classList.remove('theme-dark');
          document.documentElement.classList.add('theme-light');
        });
      }

      // 1. На старті змонтовано рівно один активний розділ (personalization), решта 12 не навантажують DOM.
      const montagesVooraf = await pagina.evaluate(() => Object.keys((window as unknown as { mqMontages?: object }).mqMontages || {}));
      controleer(`${naam}: на старті змонтовано лише 1 активний розділ`, montagesVooraf.length === 1 && montagesVooraf[0] === 'personalization', montagesVooraf);

      // 2. Перехід до «Меню» монтує його справжні якорі, а перехід у групу «Вхід і захист» → «Відновлення» відкриває якорі відновлення.
      await pagina.click('[data-identiteit-onderdeel="menu"]');
      await pagina.locator('#menu-zichtbaarheid').waitFor({ timeout: 5000 });
      controleer(`${naam}: перехід у розділ «Меню» відкриває справжній блок #menu-zichtbaarheid`, await pagina.locator('#menu-zichtbaarheid').count() === 1);

      await pagina.click('[data-identiteit-groep="beveiliging"]');
      await pagina.click('[data-identiteit-onderdeel="recovery"]');
      await pagina.locator('#aanmeldmethoden-herstel').waitFor({ timeout: 5000 });
      const herstelOk = await pagina.evaluate(() => ['herstel-overzicht', 'aanmeldmethoden-herstel', 'herstel-scenarios', 'herstel-sleutelverlies'].every((id) => Boolean(document.getElementById(id))));
      controleer(`${naam}: розділ «Відновлення» містить усі чотири канонічні якорі`, herstelOk);

      // 3. Кожен id у документі унікальний; жодного горизонтального прокручування; помилок JavaScript немає.
      const stand = await pagina.evaluate(() => {
        const tel = new Map<string, number>();
        for (const e of document.querySelectorAll('[id]')) tel.set(e.id, (tel.get(e.id) || 0) + 1);
        const dubbel = [...tel].filter(([, n]) => n > 1).map(([id]) => id);
        const ws = document.querySelector('.canonical-workspace') as HTMLElement;
        return { dubbel, scroll: Math.max(document.documentElement.scrollWidth, ws.scrollWidth), breedte: document.documentElement.clientWidth };
      });
      controleer(`${naam}: кожен id у документі трапляється один раз`, stand.dubbel.length === 0, stand.dubbel);
      controleer(`${naam}: без горизонтального прокручування`, stand.scroll <= stand.breedte + 1, stand);
      controleer(`${naam}: без помилок JavaScript`, jsFouten.length === 0, jsFouten);
      await context.close();
    }
  } finally { await browser.close(); await new Promise<void>((ok) => server.close(() => ok())); }
  process.stdout.write(`Resultaat: ${fouten} mislukte controles.\n`);
  return fouten ? 1 : 0;
}
