// DOMEIN-001, частини 4.9–4.10 — знімки екрана сторінки DNS на макетних даних: Vite збирає harnas.tsx, Chromium (playwright-core)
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
// Частина 4.10: нові сцени (дерево зі станами, відкрита довідка «?», довідка в панелі, форма піддомена) і палітри сайту.
// Deel 4.10: nieuwe scènes en paletten. [palet, thema, label in de bestandsnaam]
const BASIS = [['maquette', 'light', 'light'], ['maquette', 'dark', 'dark']];
const PALETTEN = [['klassiek-wit', 'light', 'klassiek-wit'], ['klassiek-zwart', 'dark', 'klassiek-zwart'], ['violet', 'dark', 'violet-dark'], ['kleur', 'light', 'kleur-light']];
const taken = [];
for (const scene of ['overzicht', 'zone', 'kaarten', 'momentopnamen', 'koppeling', 'bind', 'boom', 'hulp', 'hulpzone', 'subvorm']) for (const t of BASIS) taken.push([scene, ...t]);
for (const scene of ['boom', 'hulp', 'koppeling']) for (const t of PALETTEN) taken.push([scene, ...t]);
const fouten = [];
const gemaakt = [];
const helder = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g)?.map(Number) || [0, 0, 0]; return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000; };
for (const [scene, palet, thema, label] of taken) for (const [w, h] of MATEN) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: thema, isMobile: w < 700, hasTouch: w < 700 });
  await ctx.route(/^(?!http:\/\/127\.0\.0\.1)/, (r) => r.abort());
  const p = await ctx.newPage();
  const log = [];
  p.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource|NOT_FOUND/.test(m.text())) log.push(`console: ${m.text()}`); });
  await p.goto(`${basis}?thema=${thema}&palet=${palet}&scene=${scene}&taal=uk`);
  await p.waitForSelector('[data-eigen-domeinen-dns] .edd-rij[data-domein]');
  await p.waitForFunction(() => !document.querySelector('.edd-chip.is-bezig') && document.querySelectorAll('.edd-chip.is-goed').length > 0);
  if (scene === 'overzicht') {
    await p.fill('#edd-vrij-veld', 'mijnruimte.nl'); await p.click('form.edd-rij-vorm button[type=submit]'); await p.waitForSelector('.edd-uitslag');
  } else if (scene === 'boom') {
    await p.click('[data-subdomein="shop"] .edd-chip[data-stand="dns"]'); await p.waitForSelector('[data-subdomein="shop"] .edd-oorzaak.is-fout');
  } else if (scene === 'hulp') {
    await p.click('#edd-kop-domeinen + .info-tip .info-tip-knop'); await p.waitForSelector('.info-kaart[role=dialog]');
  } else if (scene === 'subvorm') {
    await p.fill('#edd-sub-veld-d2', 'блог'); await p.selectOption('#edd-sub-dienst-d2', 'vitrine');
  } else {
    await p.waitForSelector('.amv-laag .edd-paneel');
    if (scene === 'zone' || scene === 'kaarten') {
      await p.fill('#edd-gewenst', scene === 'zone' ? '@ A 198.51.100.24 ttl=300\nwww CNAME @\n@ TXT "v=spf1 include:_spf.mail.example -all"' : '@ A 198.51.100.40\n@ MX 10 mail');
      await p.click('#edd-bekijk'); await p.waitForSelector('.edd-verschil-rij');
    }
    if (scene === 'kaarten') await p.waitForSelector('.edd-kaart.is-toevoegen');
    if (scene === 'momentopnamen') { await p.waitForSelector('.edd-paneel .edd-rij .edd-knop'); await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-verschil-rij'); }
    if (scene === 'koppeling') await p.waitForSelector('.edd-aanbieder.is-actief');
    if (scene === 'bind') { await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-voorbeeld'); }
    if (scene === 'hulpzone') { await p.click('#edd-kop-zone + .info-tip .info-tip-knop'); await p.waitForSelector('.info-kaart[role=dialog]'); }
  }
  await p.waitForTimeout(300);
  // Перевірки на справжньому рендері · Controles op de echte weergave
  const c = await p.evaluate(() => {
    const blokken = [...document.querySelectorAll('.edd-blok')].filter((b) => b.getBoundingClientRect().height > 0);
    const vragenPerBlok = blokken.map((b) => b.querySelectorAll(':scope > .edd-blok-kop [aria-expanded]').length);
    const breed = document.documentElement.scrollWidth;
    const laag = document.querySelector('.amv-laag-vak');
    const kaart = document.querySelector('.info-kaart');
    const kr = kaart?.getBoundingClientRect();
    const geheim = document.querySelector('.edd .geheim-invoer input, .edd .geheim-invoer textarea');
    const chips = [...document.querySelectorAll('.edd-chip')];
    return {
      vragenPerBlok, breed, laagBreed: laag ? laag.getBoundingClientRect().width : 0, tekst: getComputedStyle(document.querySelector('.edd') || document.body).color,
      kaart: kr ? { l: kr.left, r: kr.right, t: kr.top, b: kr.bottom, blad: kaart.classList.contains('is-blad'), stappen: kaart.querySelectorAll('.edd-hulp-stappen li').length, naar: kaart.querySelectorAll('.edd-hulp-naar').length, sluit: !!kaart.querySelector('.info-kaart-sluit') } : null,
      geheimAchter: geheim ? getComputedStyle(geheim).backgroundColor : '', geheimTekst: geheim ? getComputedStyle(geheim).color : '',
      chips: chips.length, chipsZonderNu: chips.filter((x) => !x.textContent.includes('Зараз:')).length,
      takken: document.querySelectorAll('.edd-boom > .edd-tak[data-subdomein]').length, puny: document.querySelectorAll('.edd-puny').length,
      favicons: document.querySelectorAll('img.edd-favicon').length, letters: document.querySelectorAll('.edd-favicon.is-letter').length,
      unicode: [...document.querySelectorAll('.edd-domein > .edd-rij-hoofd .edd-rij-naam')].map((x) => x.textContent),
    };
  });
  if (c.vragenPerBlok.some((n) => n !== 1)) log.push(`niet precies één «?» per blok: ${c.vragenPerBlok.join(',')}`);
  if (c.breed > w + 1) log.push(`horizontaal te breed: ${c.breed} > ${w}`);
  if (w < 700 && c.laagBreed && Math.abs(c.laagBreed - w) > 1) log.push(`paneel op telefoon niet schermbreed: ${c.laagBreed}`);
  const donker = thema === 'dark';
  if (donker && helder(c.tekst) < 128) log.push(`donker thema met donkere tekst: ${c.tekst}`);
  if (!donker && helder(c.tekst) > 128) log.push(`licht thema met lichte tekst: ${c.tekst}`);
  if (c.chips < 10 || c.chipsZonderNu) log.push(`standknoppen: ${c.chips}, zonder «Зараз:» ${c.chipsZonderNu}`);
  if (c.takken !== 3) log.push(`subdomeinen in de boom: ${c.takken}`);
  if (!c.unicode.includes('сайт.укр') || c.puny < 2) log.push(`Unicode/Punycode: ${c.unicode.join(',')} puny=${c.puny}`);
  if (c.favicons < 1 || c.letters < 1) log.push(`favicons: img ${c.favicons}, letter ${c.letters}`);
  if (scene === 'koppeling' && c.geheimAchter) {
    if (donker && helder(c.geheimAchter) > 128) log.push(`GeheimInvoer bleek in donker thema: ${c.geheimAchter}`);
    if (Math.abs(helder(c.geheimAchter) - helder(c.geheimTekst)) < 90) log.push(`GeheimInvoer te weinig contrast: ${c.geheimAchter} / ${c.geheimTekst}`);
  }
  if (scene === 'hulp' || scene === 'hulpzone') {
    const k = c.kaart;
    if (!k || !k.sluit || k.stappen < 3 || k.naar < 2) log.push(`hulpkaart onvolledig: ${JSON.stringify(k)}`);
    else if (w < 700 && (!k.blad || Math.abs(k.l) > 1 || Math.abs(k.r - w) > 1 || Math.abs(k.b - h) > 1)) log.push(`onderblad niet aan de onderrand: ${JSON.stringify(k)}`);
    else if (w >= 700 && (k.blad || k.l < 0 || k.r > w || k.t < 0 || k.b > h)) log.push(`kaart buiten beeld: ${JSON.stringify(k)}`);
  }
  const naam = `dns-${scene}-${w}x${h}-${label}-uk.png`;
  await p.screenshot({ path: join(DOEL, naam) });
  gemaakt.push(naam);
  // Поведінка довідки після знімка: Esc, ×, дотик поза карткою, посилання «перейти» → підсвічене поле.
  if (scene === 'hulp' && palet === 'maquette') {
    const knop = '#edd-kop-domeinen + .info-tip .info-tip-knop';
    const dicht = async (wat) => { await p.waitForTimeout(80); if (await p.$('.info-kaart')) log.push(`kaart bleef open na ${wat}`); };
    await p.keyboard.press('Escape'); await dicht('Esc');
    const focusTerug = await p.evaluate(() => document.activeElement?.classList.contains('info-tip-knop'));
    if (!focusTerug) log.push('focus niet terug op «?» na Esc');
    await p.click(knop); await p.click('.info-kaart-sluit'); await dicht('×');
    await p.click(knop); await p.mouse.click(w - 10, w < 700 ? 60 : h - 10); await dicht('tikken ernaast');
    await p.click(knop); await p.click('.info-kaart .edd-hulp-naar'); await dicht('verwijzing');
    await p.waitForTimeout(120);
    const licht = await p.evaluate(() => ({ id: document.querySelector('.edd-licht')?.id || '', focus: document.activeElement?.id || '' }));
    if (licht.id !== 'edd-vrij-veld' || licht.focus !== 'edd-vrij-veld') log.push(`verwijzing lichtte niet het veld op: ${JSON.stringify(licht)}`);
    await p.click(knop); await p.click('.info-kaart .edd-hulp-naar >> nth=1'); await p.waitForSelector('.amv-laag .edd-paneel #edd-gereed.edd-licht', { timeout: 3000 }).catch(() => log.push('verwijzing opende de tab «Зміни» niet met oplichten'));
  }
  // Довідка в бічній панелі: Esc закриває лише картку, панель лишається; посилання підсвічує готові записи.
  if (scene === 'hulpzone' && palet === 'maquette') {
    await p.keyboard.press('Escape'); await p.waitForTimeout(80);
    const na = await p.evaluate(() => ({ kaart: !!document.querySelector('.info-kaart'), paneel: !!document.querySelector('.amv-laag .edd-paneel') }));
    if (na.kaart || !na.paneel) log.push(`Esc in het paneel: ${JSON.stringify(na)}`);
    await p.click('#edd-kop-zone + .info-tip .info-tip-knop'); await p.click('.info-kaart .edd-hulp-naar');
    await p.waitForSelector('#edd-gereed.edd-licht', { timeout: 3000 }).catch(() => log.push('verwijzing «Готові записи» lichtte niet op'));
    if (!(await p.$('.amv-laag .edd-paneel'))) log.push('paneel sloot na een verwijzing');
  }
  if (log.length) fouten.push(`${naam}: ${log.join(' | ')}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(gemaakt.map((n) => `docs/domeinen/beelden/${n}`).join('\n'));
if (fouten.length) { console.log(`FOUT\n${fouten.join('\n')}`); process.exit(1); }
console.log(`${gemaakt.length} beelden, alle controles geslaagd`);
