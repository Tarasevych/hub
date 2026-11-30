// DOMEIN-001 — перевірка самостійного перегляду в Chromium через file:// на 390 і 1440: жодних помилок у консолі,
// жодного запиту назовні (дозволено лише file: і data:), невідомих шляхів до підставки немає, кожна дія спрацьовує.
// DOMEIN-001 — controle van de losse voorvertoning via file:// op 390 en 1440: geen consolefouten, geen verzoek naar
// buiten (alleen file: en data:), geen onbekende paden naar de nepserver, elke actie werkt.
// Gebruik: PLAYWRIGHT_KERN=… node scripts/domein-beelden/toets-perehliad.mjs [bestand] [map-voor-beelden]
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_KERN || 'playwright-core');
const BESTAND = resolve(process.argv[2] || 'docs/domeinen/ontwerp/vlasni-domeny-perehliad.html');
const BEELDEN = process.argv[3] || '/tmp/perehliad-beelden';
mkdirSync(BEELDEN, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const fouten = [];
let acties = 0;

for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700 });
  const buiten = [];
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (/^(file|data|blob):/.test(u)) r.continue(); else { buiten.push(u); r.abort(); } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  const log = [];
  p.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(`console.${m.type()}: ${m.text()}`); });
  p.on('requestfailed', (r) => { if (!/^(file|data|blob):/.test(r.url())) buiten.push(r.url()); });
  const stap = async (naam, f) => { try { await f(); acties++; } catch (e) { log.push(`${naam}: ${String(e.message || e).split('\n')[0]}`); } };
  const kaarten = () => p.$$eval('.edd-domeinkaart', (x) => x.length);
  const kaart = (d) => `.edd-domeinkaart[data-domein="${d}"]`;
  await p.goto(`file://${BESTAND}`);
  await p.waitForSelector('.edd-domeinkaart', { timeout: 15000 });
  await p.waitForFunction(() => !document.querySelector('.edd-chip.is-bezig') && document.querySelectorAll('.edd-chip.is-goed').length > 5, null, { timeout: 15000 });
  await stap('beginbeeld', async () => {
    if ((await kaarten()) !== 4) throw new Error(`kaarten ${await kaarten()}`);
    if (!(await p.evaluate(() => !!window.__TSV_CANONICAL_SERVICE__))) throw new Error('canonical-service ontbreekt');
    if (!(await p.textContent('.pv-balk')).includes('вигадані дані')) throw new Error('melding ontbreekt');
  });
  await p.screenshot({ path: join(BEELDEN, `perehliad-${w}-begin.png`) });
  await stap('zoeken', async () => { await p.fill('#edd-zoek', 'пошта'); if ((await kaarten()) !== 1) throw new Error(String(await kaarten())); await p.fill('#edd-zoek', ''); });
  await stap('filter aandacht', async () => { await p.click('.edd-filter[data-filter="aandacht"]'); if ((await kaarten()) !== 2) throw new Error(String(await kaarten())); await p.click('.edd-filter[data-filter="alle"]'); });
  await stap('filterpaneel', async () => { await p.click('.edd-balk > .edd-knop'); await p.check('.edd-filterpaneel input[type=radio] >> nth=2'); if ((await kaarten()) !== 1) throw new Error('technisch'); await p.click('.edd-filterpaneel .edd-knop'); await p.click('.edd-balk > .edd-knop'); });
  await stap('opnieuw controleren', async () => { await p.click(`${kaart('werkplaats.be')} .edd-chip[data-stand="tls"]`); await p.waitForSelector(`${kaart('werkplaats.be')} .edd-notitie`); });
  await stap('hoofd-«?»', async () => { await p.click('#edd-kop-domeinen + .info-tip .info-tip-knop'); await p.waitForSelector('.info-kaart[role=dialog]'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.info-kaart')); });
  await stap('schakelaar uit (intrekken)', async () => {
    await p.click(`${kaart('werkplaats.be')} .edd-schakelaar`); await p.waitForSelector('[data-venster="edd-intrekken"]');
    await p.click('[data-venster="edd-intrekken"] button:has-text("Відкликати")');
    await p.waitForFunction(() => document.querySelector('.edd-domeinkaart[data-domein="werkplaats.be"] .edd-schakelaar')?.getAttribute('aria-checked') === 'false');
  });
  await stap('schakelaar aan (koppeling)', async () => {
    await p.click(`${kaart('werkplaats.be')} .edd-schakelaar`); await p.waitForSelector('.amv-laag .edd-aanbieders');
    await p.click('.edd-aanbieder >> nth=0');
    const velden = await p.$$('#edd-geheim-velden input, #edd-geheim-velden textarea');
    for (const v of velden) await v.fill('proef-0000');
    await p.click('.amv-laag button.is-hoofd:has-text("Підключити"), .amv-laag button.is-hoofd:has-text("Зберегти"), .amv-laag form button[type=submit]');
    await p.waitForFunction(() => document.querySelector('.edd-domeinkaart[data-domein="werkplaats.be"] .edd-schakelaar')?.getAttribute('aria-checked') === 'true', null, { timeout: 5000 });
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.amv-laag'));
  });
  await stap('records + toepassen', async () => {
    await p.click(`${kaart('tarasevych.nl')} .edd-domeinnaam`); await p.waitForSelector('.edd-tabel tbody tr');
    const voor = await p.$$eval('.edd-tabel tbody tr', (x) => x.length);
    await p.click('.edd-filter[data-type="MX"]'); if ((await p.$$eval('.edd-tabel tbody tr', (x) => x.length)) !== 2) throw new Error('MX');
    await p.click('.edd-filters.is-klein .edd-filter >> nth=0');
    await p.click('.edd-records-balk .edd-knop >> nth=0'); await p.uncheck('.edd-kolommen input >> nth=0'); await p.click('.edd-records-balk .edd-knop >> nth=1');
    // Частина 4.12: новий запис через форму (тип і TTL зі списку) · nieuw record via het formulier
    const toepassen = async () => {
      await p.waitForSelector('.edd-verschil-rij');
      await p.click('.amv-laag button.is-hoofd:has-text("Застосувати")'); await p.waitForSelector('[data-venster="edd-toepassen"]');
      await p.click('[data-venster="edd-toepassen"] button:has-text("Застосувати")'); await p.waitForSelector('.edd-melding.is-goed:has-text("Застосовано")');
    };
    await p.click('#edd-record-nieuw'); await p.fill('.edd-vorm [id$="-naam"]', 'proef'); await p.click('.edd-vorm .edd-snel .edd-knop');
    await p.click('.edd-vorm [data-keuze$="-ttl"] .edd-keuze-knop'); await p.click('.edd-vorm .edd-keuze-lijst [data-waarde="7200"]');
    await p.click('.edd-vorm button[type=submit]'); await toepassen();
    await p.waitForFunction((n) => document.querySelectorAll('.edd-tabel tbody tr').length === n + 1, voor, { timeout: 5000 });
    // Зміна на місці: shop A → адреса сервера · wijzigen ter plekke
    await p.click('[data-record-type="A"]:has-text("shop") .edd-tabel-waarde'); await p.waitForSelector('tr.edd-vorm-rij .edd-vorm');
    await p.click('tr.edd-vorm-rij .edd-snel .edd-knop'); await p.click('tr.edd-vorm-rij button[type=submit]'); await toepassen();
    await p.waitForFunction(() => [...document.querySelectorAll('[data-record-type="A"]')].some((r) => /shop/.test(r.textContent) && /198\.51\.100\.24/.test(r.textContent)), null, { timeout: 5000 });
    // Видалити один із двох MX з підтвердженням · een van twee MX verwijderen
    await p.click('[data-record-type="MX"]:has-text("mx2") .edd-tabel-waarde'); await p.click('tr.edd-vorm-rij .edd-vorm-weg');
    await p.waitForSelector('[data-venster="edd-record-weg"]'); await p.click('[data-venster="edd-record-weg"] button:has-text("Видалити")'); await toepassen();
    await p.waitForFunction(() => document.querySelectorAll('[data-record-type="MX"]').length === 1, null, { timeout: 5000 });
    // Рядки для досвідчених лишилися · regels voor gevorderden blijven
    await p.click('#edd-gevorderd > summary'); await p.fill('#edd-gewenst', 'proef2 TXT "x"'); await p.click('#edd-bekijk'); await p.waitForSelector('.edd-verschil-rij');
  });
  await stap('tab знімки + herstel-voorbeeld', async () => { await p.click('#edd-tab-momentopnamen'); await p.waitForSelector('.edd-paneel .edd-rij .edd-knop'); await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-verschil-rij'); });
  await stap('tab BIND', async () => {
    await p.click('#edd-tab-bind'); await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-voorbeeld');
    await p.fill('#edd-bind-in', '$ORIGIN tarasevych.nl.\n@ 3600 IN A 198.51.100.24'); await p.click('.amv-laag button:has-text("Прочитати й порівняти")'); await p.waitForSelector('.edd-verschil-rij, .edd-melding');
  });
  await stap('tab з’єднувач', async () => { await p.click('#edd-tab-koppeling'); await p.waitForSelector('.edd-aanbieder.is-actief'); });
  await stap('«?» in paneel', async () => { await p.click('#edd-tab-zone'); await p.click('#edd-kop-zone + .info-tip .info-tip-knop'); await p.waitForSelector('.info-kaart'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.info-kaart') && !!document.querySelector('.amv-laag')); });
  await p.screenshot({ path: join(BEELDEN, `perehliad-${w}-paneel.png`) });
  await stap('paneel sluiten', async () => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.amv-laag')); });
  await stap('fix-knop uit notitie', async () => { await p.click('[data-subdomein="shop"] .edd-notitie .edd-knop.is-hoofd'); await p.waitForSelector('#edd-gereed.edd-licht'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.amv-laag')); });
  await stap('subdomein toevoegen', async () => {
    await p.click(`${kaart('werkplaats.be')} .edd-domeinvoet .edd-link >> nth=0`); await p.fill('#edd-sub-veld-d3', 'блог'); await p.selectOption('#edd-sub-dienst-d3', 'vitrine');
    await p.press('#edd-sub-veld-d3', 'Enter'); await p.waitForSelector('.amv-laag #edd-gewenst');
    if (!/CNAME/.test(await p.inputValue('#edd-gewenst'))) throw new Error('geen CNAME');
    await p.keyboard.press('Escape'); await p.waitForSelector(`${kaart('werkplaats.be')} .edd-tak[data-subdomein^="xn--"]`);
  });
  await stap('domein toevoegen', async () => { await p.click('.edd-kop-knop'); await p.fill('#edd-vrij-veld', 'mijnruimte.nl'); await p.click('form.edd-rij-vorm button[type=submit]'); await p.waitForSelector('.edd-uitslag'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.amv-laag')); });
  await stap('alle thema’s', async () => {
    const opties = await p.$$eval('#pv-thema option', (x) => x.map((o) => o.value));
    if (opties.length !== 12) throw new Error(`opties ${opties.length}`);
    const kleuren = new Set();
    for (const o of opties) { await p.selectOption('#pv-thema', o); await p.waitForTimeout(60); kleuren.add(await p.evaluate(() => getComputedStyle(document.querySelector('.edd-domeinkaart')).backgroundColor + getComputedStyle(document.querySelector('.edd')).color)); }
    if (kleuren.size < 8) throw new Error(`te weinig verschillende thema’s: ${kleuren.size}`);
    await p.selectOption('#pv-thema', 'donker'); await p.screenshot({ path: join(BEELDEN, `perehliad-${w}-donker.png`) });
    await p.selectOption('#pv-thema', 'licht');
  });
  await stap('taal nl', async () => {
    await p.click('.pv-taal button[data-taal="nl"]'); await p.waitForSelector('.edd-domeinkaart');
    const kop = await p.textContent('#edd-kop-domeinen'); if (kop?.trim() !== 'Eigen domeinen') throw new Error(kop);
    // Назви доменів і літери значків — дані, не текст інтерфейсу. · Domeinnamen en faviconletters zijn gegevens.
    const tekst = (await p.evaluate(() => { const k = document.querySelector('.edd-pagina').cloneNode(true); k.querySelectorAll('.edd-favicon, .edd-naam').forEach((e) => e.remove()); return k.textContent; }));
    if (/\p{Script=Cyrillic}/u.test(tekst)) throw new Error('Cyrillisch in nl: ' + tekst.match(/.{20}\p{Script=Cyrillic}.{20}/u)?.[0]);
    await p.screenshot({ path: join(BEELDEN, `perehliad-${w}-nl.png`) });
    await p.click('.pv-taal button[data-taal="uk"]');
  });
  const breed = await p.evaluate(() => document.documentElement.scrollWidth);
  if (breed > w + 1) log.push(`horizontaal te breed: ${breed}`);
  const onbekend = await p.evaluate(() => window.__perehliadOnbekend);
  const verzoeken = await p.evaluate(() => window.__perehliadVerzoeken);
  if (onbekend.length) log.push(`onbekende paden: ${[...new Set(onbekend)].join(', ')}`);
  if (buiten.length) log.push(`verzoeken naar buiten: ${[...new Set(buiten)].join(', ')}`);
  console.log(`${w}: ${verzoeken} verzoeken naar de nepserver, ${buiten.length} naar buiten, ${log.length} problemen`);
  if (log.length) fouten.push(`${w}: ${log.join(' | ')}`);
  await ctx.close();
}
await browser.close();
if (fouten.length) { console.log(`FOUT\n${fouten.join('\n')}`); process.exit(1); }
console.log(`${acties} acties geslaagd, geen consolefouten, geen verzoeken naar buiten`);
