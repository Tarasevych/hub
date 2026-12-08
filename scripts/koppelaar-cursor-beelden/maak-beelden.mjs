// KOPPELAAR-CURSOR-001 — знімки екрана /agenten#connectors (картка Cursor із рядком «Плагін Cursor») і форми підключення Cursor на
// ширині телефона (390 і 360 px) на макетних даних, з прапорцем koppelaar-cursor-v1 і без нього. Відповіді /api/* — підставні.
// PNG → docs/koppelaar-cursor/beelden/. Справжніх ключів немає: ключ у знімку штучний.
// Gebruik: PLAYWRIGHT_KERN=/pad/naar/node_modules/playwright-core CHROME=/usr/bin/google-chrome node scripts/koppelaar-cursor-beelden/maak-beelden.mjs
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
// Agenten uit shared/connector-v2/agenten.ts gelezen als tekst (Node kan dat TS-bestand met extensieloze imports niet rechtstreeks laden).
const V2_AGENTEN = [...readFileSync(new URL('../../shared/connector-v2/agenten.ts', import.meta.url), 'utf8').matchAll(/\{ slug: '([a-z]+)', naam:/g)].map((m) => ({ slug: m[1] }));

const WORTEL = resolve(import.meta.dirname, '../..');
const UIT = '/tmp/koppelaar-cursor-beelden-bundel';
const DOEL = join(WORTEL, 'docs/koppelaar-cursor/beelden');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_KERN || 'playwright-core');

rmSync(UIT, { recursive: true, force: true });
await build({ root: WORTEL, configFile: false, logLevel: 'warn', plugins: [react()], base: '/', build: { outDir: UIT, emptyOutDir: true, rollupOptions: { input: join(WORTEL, 'scripts/koppelaar-cursor-beelden/index.html') } } });
const SOORT = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer((v, a) => {
  const pad = decodeURIComponent(new URL(v.url, 'http://x').pathname);
  const f = join(UIT, pad);
  if (!f.startsWith(UIT) || !existsSync(f)) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': SOORT[extname(f)] || 'application/octet-stream' }); a.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const basis = `http://127.0.0.1:${server.address().port}/scripts/koppelaar-cursor-beelden/index.html`;

const nu = Date.parse('2026-12-03T09:00:00Z');
const agentStand = (slug) => ({
  slug, url: `https://mcp.tarasevych.com/${slug}`,
  koppelingen: slug === 'cursor' ? [{ id: 'k1', clientName: 'Claude', createdAt: nu - 86400000, lastUsedAt: nu - 3600000, expiresAt: nu + 30 * 86400000, kanten: ['gebruiker'], sleutels: [] }] : [],
  voorkeur: null, actief: null, erfenis: [], deur: null, laatst: null,
});
const overzicht = (vlag) => ({
  agenten: V2_AGENTEN.filter((a) => a.slug !== 'zcode').map((a) => agentStand(a.slug)),
  instellingen: { extraBevestigen: true }, account: { email: 'eigenaar@voorbeeld.invalid', eigenaar: true },
  methoden: { passkey: true, totp: true, herstelcode: true },
});
const vlaggen = (vlag) => ({ vlaggen: ['koppelaar-cursor-v1'].map((key) => ({ key, value: vlag, variant: vlag ? 'aan' : 'uit', reason: 'standaard' })) });
const NEP_SLEUTEL = 'tvh_VOORBEELD_niet_echt_000000';

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
mkdirSync(DOEL, { recursive: true });
const gemaakt = []; const fouten = [];
const taken = [];
for (const breedte of [390, 360]) {
  taken.push({ naam: `connectors-cursor-vlag-aan-${breedte}`, scene: 'lijst', vlag: true, breedte, zoek: 'Cursor' });
  taken.push({ naam: `connectors-cursor-vlag-uit-${breedte}`, scene: 'lijst', vlag: false, breedte, zoek: 'Cursor' });
  taken.push({ naam: `cursor-verbinden-vlag-aan-${breedte}`, scene: 'cursor', vlag: true, breedte });
  taken.push({ naam: `cursor-verbinden-sleutel-${breedte}`, scene: 'cursor', vlag: true, breedte, klikSleutel: true });
  taken.push({ naam: `cursor-verbinden-vlag-uit-${breedte}`, scene: 'cursor', vlag: false, breedte });
}
for (const t of taken) {
  const ctx = await browser.newContext({ viewport: { width: t.breedte, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  if (process.env.SPOOR) p.on('pageerror', (e) => console.log('PAGINAFOUT', t.naam, e.message));
  await p.route('**/api/**', (r) => {
    const u = new URL(r.request().url()).pathname;
    if (process.env.SPOOR) console.log('API', t.naam, u);
    const json = (d) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
    if (u === '/api/flags') return json(vlaggen(t.vlag));
    if (u === '/api/owner/connector-v2/overzicht') return json(overzicht(t.vlag));
    if (u === '/api/owner/ai-bord/token') return json({ token: { token: NEP_SLEUTEL, name: 'Cursor' } });
    return json({ items: [], volgende: null });
  });
  await p.goto(`${basis}?scene=${t.scene}`);
  await p.waitForTimeout(1200);
  if (t.zoek) {
    const zoekveld = p.locator('input[type="search"], input[placeholder]').first();
    if (await zoekveld.count()) { await zoekveld.fill(t.zoek); await p.waitForTimeout(400); }
  }
  if (t.klikSleutel) { await p.click('[data-knop="verbind-sleutel"], [data-verbind-sleutel] button'); await p.waitForTimeout(500); }
  const tekst = await p.evaluate(() => document.querySelector('main')?.innerText ?? '');
  const breed = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (breed) fouten.push(`${t.naam}: горизонтальна прокрутка`);
  const plugin = await p.locator('[data-v2-plugin="cursor"]').count();
  if (t.scene === 'lijst' && t.vlag && !plugin) fouten.push(`${t.naam}: немає рядка «Плагін Cursor»`);
  if (t.scene === 'lijst' && !t.vlag && plugin) fouten.push(`${t.naam}: рядок плагіна видно без прапорця`);
  if (t.scene === 'cursor' && t.vlag && !/Plugins & MCPs/.test(tekst)) fouten.push(`${t.naam}: немає кнопки кабінету Cursor`);
  if (t.scene === 'cursor' && !t.vlag && /Plugins & MCPs/.test(tekst)) fouten.push(`${t.naam}: рецепт плагіна видно без прапорця`);
  if (t.zoek && plugin) await p.locator('[data-v2-agent="cursor"]').scrollIntoViewIfNeeded();
  if (t.klikSleutel && !tekst.includes(NEP_SLEUTEL)) fouten.push(`${t.naam}: ключ не показано`);
  const pad = join(DOEL, `${t.naam}.png`);
  await p.screenshot({ path: pad, fullPage: true });
  gemaakt.push(pad);
  await ctx.close();
}
await browser.close(); server.close();
console.log(gemaakt.join('\n'));
if (fouten.length) { console.log(`FOUT:\n${fouten.join('\n')}`); process.exit(1); }
console.log(`OK ${gemaakt.length} знімків`);
