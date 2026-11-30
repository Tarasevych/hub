// DOMEIN-001, частина 4.9 — знімки екрана сторінки DNS на макетних даних: Vite збирає harnas.tsx, Chromium (playwright-core)
// відкриває його на 390x844 і 1440x900, у світлій і темній темі; PNG → docs/domeinen/beelden/. Мережі назовні немає.
// DOMEIN-001, deel 4.9 — schermbeelden op maquettegegevens; PNG naar docs/domeinen/beelden/. Geen netwerk naar buiten.
// Gebruik: PLAYWRIGHT_KERN=/pad/naar/node_modules/playwright-core CHROME=/usr/bin/google-chrome node scripts/domein-beelden/maak-beelden.mjs
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const WORTEL = resolve(import.meta.dirname, '../..');
const UIT = '/tmp/domein-beelden-bundel';
const DOEL = join(WORTEL, 'docs/domeinen/beelden');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_KERN || 'playwright-core');

rmSync(UIT, { recursive: true, force: true });
await build({ root: WORTEL, configFile: false, logLevel: 'warn', plugins: [react()], base: '/', build: { outDir: UIT, emptyOutDir: true, rollupOptions: { input: join(WORTEL, 'scripts/domein-beelden/index.html') } } });
const SOORT = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer((v, a) => {
  const pad = decodeURIComponent(new URL(v.url, 'http://x').pathname);
  const f = join(UIT, pad === '/' ? 'scripts/domein-beelden/index.html' : pad);
  if (!f.startsWith(UIT) || !existsSync(f) || pad.startsWith('/api/')) { a.writeHead(404, { 'content-type': 'application/json' }); a.end('{"error":"NOT_FOUND"}'); return; }
  a.writeHead(200, { 'content-type': SOORT[extname(f)] || 'application/octet-stream' }); a.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const basis = `http://127.0.0.1:${server.address().port}/scripts/domein-beelden/index.html`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
mkdirSync(DOEL, { recursive: true });
const MATEN = [[390, 844], [1440, 900]];
const SCENES = ['overzicht', 'zone', 'kaarten', 'momentopnamen', 'koppeling', 'bind'];
const fouten = [];
const gemaakt = [];
for (const scene of SCENES) for (const [w, h] of MATEN) for (const thema of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: thema, isMobile: w < 700, hasTouch: w < 700 });
  await ctx.route(/^(?!http:\/\/127\.0\.0\.1)/, (r) => r.abort());
  const p = await ctx.newPage();
  const log = [];
  p.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource|NOT_FOUND/.test(m.text())) log.push(`console: ${m.text()}`); });
  await p.goto(`${basis}?thema=${thema}&scene=${scene}&taal=uk`);
  await p.waitForSelector('[data-eigen-domeinen-dns] .edd-rij[data-domein]');
  if (scene === 'overzicht') {
    await p.fill('#edd-vrij-veld', 'mijnruimte.nl'); await p.click('form.edd-rij-vorm button[type=submit]'); await p.waitForSelector('.edd-uitslag');
  } else {
    await p.waitForSelector('.amv-laag .edd-paneel');
    if (scene === 'zone' || scene === 'kaarten') {
      await p.fill('#edd-gewenst', scene === 'zone' ? '@ A 198.51.100.24 ttl=300\nwww CNAME @\n@ TXT "v=spf1 include:_spf.mail.example -all"' : '@ A 198.51.100.40\n@ MX 10 mail');
      await p.click('.edd-paneel .edd-acties .edd-knop'); await p.waitForSelector('.edd-verschil-rij');
    }
    if (scene === 'kaarten') await p.waitForSelector('.edd-kaart');
    if (scene === 'momentopnamen') { await p.waitForSelector('.edd-paneel .edd-rij .edd-knop'); await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-verschil-rij'); }
    if (scene === 'koppeling') await p.waitForSelector('.edd-aanbieder.is-actief');
    if (scene === 'bind') { await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-voorbeeld'); }
  }
  await p.waitForTimeout(250);
  // Перевірки на справжньому рендері · Controles op de echte weergave
  const c = await p.evaluate(() => {
    const blokken = [...document.querySelectorAll('.edd-blok')].filter((b) => b.getBoundingClientRect().height > 0);
    const vragenPerBlok = blokken.map((b) => b.querySelectorAll(':scope > .edd-blok-kop [aria-expanded]').length);
    const breed = document.documentElement.scrollWidth;
    const laag = document.querySelector('.amv-laag-vak');
    const kleur = (el) => el ? getComputedStyle(el).backgroundColor : '';
    return { vragenPerBlok, breed, laagBreed: laag ? laag.getBoundingClientRect().width : 0, achtergrond: kleur(document.querySelector('.edd-blok')), tekst: getComputedStyle(document.querySelector('.edd') || document.body).color };
  });
  if (c.vragenPerBlok.some((n) => n !== 1)) log.push(`niet precies één «?» per blok: ${c.vragenPerBlok.join(',')}`);
  if (c.breed > w + 1) log.push(`horizontaal te breed: ${c.breed} > ${w}`);
  if (w < 700 && scene !== 'overzicht' && Math.abs(c.laagBreed - w) > 1) log.push(`paneel op telefoon niet schermbreed: ${c.laagBreed}`);
  const helder = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g)?.map(Number) || [0, 0, 0]; return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000; };
  if (thema === 'dark' && helder(c.tekst) < 128) log.push(`donker thema met donkere tekst: ${c.tekst}`);
  if (thema === 'light' && helder(c.tekst) > 128) log.push(`licht thema met lichte tekst: ${c.tekst}`);
  const naam = `dns-${scene}-${w}x${h}-${thema}-uk.png`;
  await p.screenshot({ path: join(DOEL, naam) });
  gemaakt.push(naam);
  if (log.length) fouten.push(`${naam}: ${log.join(' | ')}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(gemaakt.map((n) => `docs/domeinen/beelden/${n}`).join('\n'));
if (fouten.length) { console.log(`FOUT\n${fouten.join('\n')}`); process.exit(1); }
console.log(`${gemaakt.length} beelden, alle controles geslaagd`);
