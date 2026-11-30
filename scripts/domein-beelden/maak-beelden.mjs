// DOMEIN-001 — знімки екрана й перевірки сторінки «Власні домени» на макетних даних: Vite збирає harnas.tsx, Chromium
// (playwright-core) відкриває його; PNG → docs/domeinen/beelden/. Мережі назовні немає.
// Редизайн: нові сцени (фільтри, таблиця записів, «Додати домен»), ширини 320/360/390/768/1440 без накладань і без
// горизонтальної прокрутки, контраст WCAG AA для тексту, керування з клавіатури й кожна дія сторінки.
// DOMEIN-001 — schermbeelden en controles op maquettegegevens; herontwerp: nieuwe scènes, breedten 320–1440 zonder
// overlap of horizontaal scrollen, WCAG AA-contrast, toetsenbord en elke actie van de pagina.
// Gebruik: PLAYWRIGHT_KERN=/pad/naar/node_modules/playwright-core CHROME=/usr/bin/google-chrome node scripts/domein-beelden/maak-beelden.mjs
//          ALLEEN=overzicht,zone  — lише ці сцени · alleen deze scènes
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const WORTEL = resolve(import.meta.dirname, '../..');
const UIT = '/tmp/domein-beelden-bundel';
const DOEL = join(WORTEL, 'docs/domeinen/beelden');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_KERN || 'playwright-core');
const ALLEEN = (process.env.ALLEEN || '').split(',').filter(Boolean);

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
// Старі знімки сторінки DNS прибираємо, щоб не лишалося застарілих сцен (вони є в історії git). · Oude beelden weg.
if (!ALLEEN.length) for (const f of readdirSync(DOEL)) if (/^dns-.*\.png$/.test(f)) rmSync(join(DOEL, f));
const FOTO = [[390, 844], [1440, 900]];
const EXTRA = [[320, 640], [360, 740], [768, 1024]];
const BASIS = [['maquette', 'light', 'light'], ['maquette', 'dark', 'dark']];
const PALETTEN = [['klassiek-wit', 'light', 'klassiek-wit'], ['klassiek-zwart', 'dark', 'klassiek-zwart'], ['violet', 'light', 'violet-light'], ['violet', 'dark', 'violet-dark'], ['kleur', 'light', 'kleur-light'], ['grifel', 'dark', 'grifel-dark']];
const SCENES = ['overzicht', 'aandacht', 'filters', 'zone', 'records', 'kaarten', 'momentopnamen', 'koppeling', 'bind', 'hulp', 'hulpzone', 'subvorm', 'toevoegen', 'vormtype', 'vormttl', 'vormwijzig'];
const BREED_GETEST = ['overzicht', 'filters', 'zone', 'records', 'toevoegen', 'hulp', 'subvorm', 'vormtype', 'vormttl', 'vormwijzig'];
const taken = [];
for (const scene of SCENES) {
  for (const t of BASIS) for (const m of FOTO) taken.push({ scene, t, m, foto: true });
  if (BREED_GETEST.includes(scene)) for (const m of EXTRA) taken.push({ scene, t: BASIS[0], m, foto: false });
}
for (const scene of ['overzicht', 'zone', 'hulp']) for (const t of PALETTEN) for (const m of FOTO) taken.push({ scene, t, m, foto: true });
const werk = ALLEEN.length ? taken.filter((x) => ALLEEN.includes(x.scene)) : taken;

const fouten = [];
const gemaakt = [];
let gecontroleerd = 0;
const helder = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g)?.map(Number) || [0, 0, 0]; return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000; };

async function wachtOpPagina(p) {
  await p.waitForSelector('[data-eigen-domeinen-dns] .edd-domeinkaart[data-domein]');
  await p.waitForFunction(() => !document.querySelector('.edd-chip.is-bezig') && document.querySelectorAll('.edd-chip.is-goed').length > 0);
}

// Перевірки на справжньому рендері (у сторінці) · controles in de pagina
function meet() {
  const kleur = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (m) { const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
    const c = s.match(/color\(srgb ([^)]+)\)/);
    if (c) { const v = c[1].split(/[ /]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; }
    return null;
  };
  const meng = (a, b) => [a[0] * a[3] + b[0] * (1 - a[3]), a[1] * a[3] + b[1] * (1 - a[3]), a[2] * a[3] + b[2] * (1 - a[3]), 1];
  const achter = (el) => {
    const lagen = [];
    for (let e = el; e; e = e.parentElement) { const k = kleur(getComputedStyle(e).backgroundColor); if (k && k[3] > 0) { lagen.push(k); if (k[3] >= 1) break; } }
    let r = [255, 255, 255, 1];
    for (const l of lagen.reverse()) r = meng(l, r);
    return r;
  };
  const lum = (k) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(k[0]) + 0.7152 * f(k[1]) + 0.0722 * f(k[2]); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const zichtbaar = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const zwak = [];
  const TEKST = '.edd-chip-soort, .edd-chip-nu, .edd-pil, .edd-meta, .edd-filter, .edd-link, .edd-notitie p, .edd-tabel td, .edd-tabel th, .edd-voet, .edd-boven, .edd-opschrift, .edd-tellers li, .edd-stil, .edd-rij-naam, .edd-knop, .edd-tab, .edd-zone, .edd-puny, .edd-overzicht-kop, .edd-gezond-regel, .edd-melding, .edd-type';
  for (const e of document.querySelectorAll(TEKST)) {
    if (!zichtbaar(e) || !e.textContent.trim() || e.closest('.edd-verborgen, [disabled]')) continue;
    const st = getComputedStyle(e);
    const k = kleur(st.color); if (!k) continue;
    const a = achter(e);
    const groot = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && Number(st.fontWeight) >= 700);
    const c = contrast(meng(k, a), a);
    if (c < (groot ? 3 : 4.5)) zwak.push(`${e.className.split(' ')[0]}「${e.textContent.trim().slice(0, 24)}」 ${c.toFixed(2)}`);
  }
  // Накладання: сусідні діти рядків, що не мають перетинатися · overlap tussen buren in rijen
  const overlap = [];
  const RIJEN = '.edd-kop, .edd-domeinkop, .edd-standen-rij, .edd-balk, .edd-filters, .edd-tellers, .edd-domeinvoet, .edd-domeinacties, .edd-tak-kop, .edd-notitie, .edd-records-balk, .edd-tabel tr, .edd-tabel-acties, .edd-overzicht, .edd-tabs, .edd-gereed-rij, .edd-acties';
  for (const rij of document.querySelectorAll(RIJEN)) {
    if (!zichtbaar(rij)) continue;
    // Прихований (1×1) заголовок таблиці на телефоні — не рядок · verborgen tabelkop op de telefoon telt niet
    const kop = rij.closest('thead'); if (kop && kop.getBoundingClientRect().width <= 1) continue;
    const kids = [...rij.children].filter((x) => zichtbaar(x) && getComputedStyle(x).position !== 'absolute' && !x.classList.contains('edd-verborgen'));
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 1 && y > 1) overlap.push(`${rij.className.split(' ')[0] || rij.tagName}: ${kids[i].className.split(' ')[0] || kids[i].tagName} × ${kids[j].className.split(' ')[0] || kids[j].tagName}`);
    }
  }
  // Обрізаний текст у кнопках і пігулках · afgekapte tekst
  const afgekapt = [...document.querySelectorAll('.edd-pil, .edd-knop, .edd-filter, .edd-tab, .edd-link, .edd-chip-soort')]
    .filter((e) => zichtbaar(e) && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 24));
  // Вихід за межі вікна або картки · buiten het venster of de kaart
  const vw = document.documentElement.clientWidth;
  const buiten = [...document.querySelectorAll('.edd *')].filter((e) => zichtbaar(e) && !e.closest('.edd-filters, .edd-tabs, .edd-verborgen, .amv-laag')).filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; })
    .slice(0, 5).map((e) => `${e.tagName}.${e.className}`);
  const kaart = document.querySelector('.info-kaart');
  const kr = kaart?.getBoundingClientRect();
  const geheim = document.querySelector('.edd .geheim-invoer input, .edd .geheim-invoer textarea');
  return {
    breed: document.documentElement.scrollWidth, vw, zwak, overlap, afgekapt, buiten,
    vragen: [...document.querySelectorAll('.edd-blok-kop')].filter(zichtbaar).map((k) => k.querySelectorAll('.info-tip-knop').length),
    laagBreed: document.querySelector('.amv-laag-vak')?.getBoundingClientRect().width || 0, tekst: getComputedStyle(document.querySelector('.edd') || document.body).color,
    kaart: kr ? { l: kr.left, r: kr.right, t: kr.top, b: kr.bottom, blad: kaart.classList.contains('is-blad'), stappen: kaart.querySelectorAll('.edd-hulp-stappen li').length, naar: kaart.querySelectorAll('.edd-hulp-naar').length, sluit: !!kaart.querySelector('.info-kaart-sluit') } : null,
    geheimAchter: geheim ? getComputedStyle(geheim).backgroundColor : '', geheimTekst: geheim ? getComputedStyle(geheim).color : '',
    chips: document.querySelectorAll('.edd-chip').length, chipsZonderNu: [...document.querySelectorAll('.edd-chip')].filter((x) => !/зараз/i.test(x.getAttribute('aria-label') || '')).length,
    takken: document.querySelectorAll('.edd-boom > .edd-tak[data-subdomein]').length, puny: document.querySelectorAll('.edd-puny').length,
    favicons: document.querySelectorAll('.edd-favicon.is-beeld img').length, letters: document.querySelectorAll('.edd-favicon.is-letter').length,
    unicode: [...document.querySelectorAll('.edd-domeinnaam .edd-rij-naam')].map((x) => x.textContent),
    kaarten: document.querySelectorAll('.edd-domeinkaart').length,
  };
}

for (const { scene, t: [palet, thema, label], m: [w, h], foto } of werk) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: thema, isMobile: w < 700, hasTouch: w < 700 });
  await ctx.route(/^(?!http:\/\/127\.0\.0\.1)/, (r) => r.abort());
  const p = await ctx.newPage();
  const log = [];
  p.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource|NOT_FOUND/.test(m.text())) log.push(`console: ${m.text()}`); });
  await p.goto(`${basis}?thema=${thema}&palet=${palet}&scene=${scene}&taal=uk`);
  await wachtOpPagina(p);
  if (scene === 'aandacht') {
    await p.click('.edd-filter[data-filter="aandacht"]');
  } else if (scene === 'filters') {
    await p.click('.edd-balk > .edd-knop'); await p.waitForSelector('.edd-filterpaneel');
  } else if (scene === 'hulp') {
    await p.click('#edd-kop-domeinen + .info-tip .info-tip-knop'); await p.waitForSelector('.info-kaart[role=dialog]');
  } else if (scene === 'subvorm') {
    await p.fill('#edd-sub-veld-d2', 'блог'); await p.selectOption('#edd-sub-dienst-d2', 'vitrine');
  } else if (scene === 'toevoegen') {
    await p.waitForSelector('.amv-laag #edd-vrij-veld');
    await p.fill('#edd-vrij-veld', 'mijnruimte.nl'); await p.click('form.edd-rij-vorm button[type=submit]'); await p.waitForSelector('.edd-uitslag');
  } else if (scene !== 'overzicht') {
    await p.waitForSelector('.amv-laag .edd-paneel');
    if (scene === 'zone' || scene === 'records' || scene === 'kaarten' || scene.startsWith('vorm')) await p.waitForSelector('.edd-tabel tbody tr');
    // Частина 4.12: форма з відкритим списком типів / TTL, зміна на місці · formulier met open typelijst / TTL, wijzigen ter plekke
    const naarVorm = () => p.evaluate(() => document.querySelector('.edd-vorm')?.scrollIntoView({ block: 'start' }));
    if (scene === 'vormtype') { await p.click('#edd-record-nieuw'); await p.fill('.edd-vorm [id$="-naam"]', 'blog'); await p.click('.edd-vorm [data-keuze$="-type"] .edd-keuze-knop'); await p.waitForSelector('.edd-keuze-lijst[role=listbox]'); await naarVorm(); }
    if (scene === 'vormttl') {
      await p.click('#edd-record-nieuw'); await p.fill('.edd-vorm [id$="-naam"]', 'api'); await p.fill('.edd-vorm [id$="-waarde"]', '198.51.100');
      await p.click('.edd-vorm [data-keuze$="-ttl"] .edd-keuze-knop'); await p.waitForSelector('.edd-keuze-lijst[role=listbox]'); await naarVorm();
    }
    if (scene === 'vormwijzig') { await p.click('[data-record-type="MX"] .edd-tabel-acties .edd-knop >> nth=1'); await p.waitForSelector('tr.edd-vorm-rij .edd-vorm'); await naarVorm(); }
    if (scene === 'records') { await p.click('.edd-filter[data-type="TXT"]'); await p.click('.edd-records-balk .edd-knop >> nth=0'); await p.waitForSelector('.edd-kolommen'); }
    if (scene === 'kaarten') {
      await p.click('#edd-gevorderd > summary');
      await p.fill('#edd-gewenst', '@ A 198.51.100.40\n@ MX 10 mail'); await p.click('#edd-bekijk'); await p.waitForSelector('.edd-kaart.is-toevoegen');
      await p.evaluate(() => document.querySelector('.edd-kaart.is-toevoegen')?.scrollIntoView({ block: 'center' }));
    }
    if (scene === 'momentopnamen') { await p.waitForSelector('.edd-paneel .edd-rij .edd-knop'); await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-verschil-rij'); }
    if (scene === 'koppeling') await p.waitForSelector('.edd-aanbieder.is-actief');
    if (scene === 'bind') { await p.click('.edd-paneel .edd-rij .edd-knop'); await p.waitForSelector('.edd-voorbeeld'); }
    if (scene === 'hulpzone') { await p.click('#edd-kop-zone + .info-tip .info-tip-knop'); await p.waitForSelector('.info-kaart[role=dialog]'); }
  }
  await p.waitForTimeout(250);
  const c = await p.evaluate(meet);
  gecontroleerd++;
  if (c.vragen.some((n) => n > 1)) log.push(`meer dan één «?» per blok: ${c.vragen.join(',')}`);
  if (c.breed > w + 1) log.push(`horizontaal te breed: ${c.breed} > ${w}`);
  if (c.buiten.length) log.push(`buiten het venster: ${c.buiten.join(', ')}`);
  if (c.overlap.length) log.push(`overlap: ${[...new Set(c.overlap)].slice(0, 6).join('; ')}`);
  if (c.afgekapt.length) log.push(`afgekapte tekst: ${c.afgekapt.slice(0, 6).join('; ')}`);
  if (c.zwak.length) log.push(`contrast onder AA: ${[...new Set(c.zwak)].slice(0, 8).join('; ')}`);
  if (w < 700 && c.laagBreed && Math.abs(c.laagBreed - w) > 1) log.push(`paneel op telefoon niet schermbreed: ${c.laagBreed}`);
  const donker = thema === 'dark';
  if (donker && helder(c.tekst) < 128) log.push(`donker thema met donkere tekst: ${c.tekst}`);
  if (!donker && helder(c.tekst) > 128) log.push(`licht thema met lichte tekst: ${c.tekst}`);
  if (scene !== 'aandacht' && scene !== 'filters') {
    if (c.kaarten !== 4) log.push(`domeinkaarten: ${c.kaarten}`);
    if (c.chips < 10 || c.chipsZonderNu) log.push(`standpillen: ${c.chips}, zonder «зараз» ${c.chipsZonderNu}`);
    if (c.takken !== 3) log.push(`subdomeinen in de boom: ${c.takken}`);
    if (!c.unicode.includes('сайт.укр') || c.puny < 2) log.push(`Unicode/Punycode: ${c.unicode.join(',')} puny=${c.puny}`);
    if (c.favicons < 1 || c.letters < 1) log.push(`favicons: img ${c.favicons}, letter ${c.letters}`);
  }
  if (scene === 'aandacht' && c.kaarten !== 2) log.push(`filter «Потребують уваги»: ${c.kaarten} kaarten in plaats van 2`);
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
  if (foto) { await p.screenshot({ path: join(DOEL, naam) }); gemaakt.push(naam); }

  // Дії сторінки — лише в основній темі, раз на ширину · acties, alleen in het basisthema
  if (palet === 'maquette' && thema === 'light' && foto) await acties(p, scene, w, h, log);
  if (log.length) fouten.push(`${naam}: ${log.join(' | ')}`);
  await ctx.close();
}

async function acties(p, scene, w, h, log) {
  const tel = () => p.evaluate(() => document.querySelectorAll('.edd-domeinkaart').length);
  const moet = async (sel, wat, timeout = 2500) => { await p.waitForSelector(sel, { timeout }).catch(() => log.push(`actie mislukt: ${wat}`)); };
  if (scene === 'overzicht') {
    // Пошук, фільтри, порожній стан і скидання · zoeken, filters, lege stand en wissen
    await p.fill('#edd-zoek', 'пошта'); if ((await tel()) !== 1) log.push(`zoeken «пошта»: ${await tel()} kaarten`);
    await p.fill('#edd-zoek', 'xn--80a1acn3a'); if ((await tel()) !== 1) log.push('zoeken op Punycode vond niets');
    await p.fill('#edd-zoek', 'немає-такого'); await moet('.edd-leeg button', 'lege stand met «Скинути»');
    await p.click('.edd-leeg button'); if ((await tel()) !== 4) log.push('wissen herstelde de lijst niet');
    await p.click('.edd-filter[data-filter="inactief"]'); if ((await tel()) !== 1) log.push(`filter «Неактивні»: ${await tel()}`);
    await p.click('.edd-filter[data-filter="goed"]'); if ((await tel()) !== 1) log.push(`filter «У нормі»: ${await tel()}`);
    await p.click('.edd-filter[data-filter="alle"]');
    await p.click('.edd-balk > .edd-knop'); await p.check('.edd-filterpaneel input[type=radio] >> nth=2');
    if ((await tel()) !== 1) log.push(`filter «Технічний»: ${await tel()}`);
    await p.check('.edd-filterpaneel input[type=radio] >> nth=0'); await p.check('.edd-filterpaneel input[type=radio] >> nth=4');
    if ((await tel()) !== 2) log.push(`filter «Через з’єднувач»: ${await tel()}`);
    await p.click('.edd-filterpaneel .edd-knop'); if ((await tel()) !== 4) log.push('«Скинути» in het filterpaneel');
    await p.click('.edd-balk > .edd-knop');
    // Примітка з порадою → вкладка «Записи» з підсвіченими готовими записами · notitie → tab «Records»
    const notitie = '[data-subdomein="shop"] .edd-notitie.is-fout';
    await moet(notitie, 'notitie bij shop zichtbaar zonder klikken');
    const tekst = await p.textContent(notitie).catch(() => '');
    if (!/DNS/.test(tekst) || !/готов/i.test(tekst)) log.push(`notitie zonder advies: ${tekst}`);
    await p.click(`${notitie} .edd-knop.is-hoofd`); await moet('.amv-laag .edd-paneel #edd-gereed.edd-licht', '«Виправити: готові записи» opende de tab niet');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    if (await p.$('.amv-laag')) log.push('Esc sloot het paneel niet');
    // Повторна перевірка натиском пігулки · opnieuw controleren
    await p.click('[data-domein="werkplaats.be"] .edd-chip[data-stand="tls"]'); await moet('[data-domein="werkplaats.be"] .edd-notitie.is-goed', 'pil toont de oorzaak niet');
    // Клавіатура: Tab доходить до пошуку, Enter на назві відкриває панель, фокус повертається · toetsenbord
    await p.evaluate(() => (document.activeElement)?.blur());
    await p.focus('#edd-zoek'); await p.keyboard.press('Tab');
    const naZoek = await p.evaluate(() => document.activeElement?.textContent?.trim() || '');
    if (!/Фільтри/.test(naZoek)) log.push(`Tab na zoeken: «${naZoek}»`);
    await p.focus('[data-domein="tarasevych.nl"] .edd-domeinnaam'); await p.keyboard.press('Enter');
    await moet('.amv-laag .edd-paneel', 'Enter op de domeinnaam opende het paneel niet');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    const terug = await p.evaluate(() => document.activeElement?.classList.contains('edd-domeinnaam'));
    if (!terug) log.push('focus niet terug op de domeinnaam na Esc');
    await p.focus('[data-domein="tarasevych.nl"] .edd-schakelaar'); await p.keyboard.press('Space');
    await moet('#edd-intrekken, [role=alertdialog], [role=dialog]', 'spatie op de schakelaar opende de bevestiging niet');
    await p.keyboard.press('Escape');
    // Додати піддомен через картку · subdomein toevoegen
    await p.click('[data-domein="werkplaats.be"] .edd-domeinvoet .edd-link >> nth=0'); await p.fill('#edd-sub-veld-d3', 'api');
    await p.selectOption('#edd-sub-dienst-d3', 'hub'); await p.press('#edd-sub-veld-d3', 'Enter');
    await moet('.amv-laag .edd-paneel', 'subdomein toevoegen opende «Записи» niet', 4000);
    const gewenst = await p.inputValue('#edd-gewenst').catch(() => '');
    if (!/api/.test(gewenst) || !/CNAME/.test(gewenst)) log.push(`voorgevuld record ontbreekt: ${gewenst}`);
  }
  if (scene === 'zone') {
    const rijen = () => p.evaluate(() => document.querySelectorAll('.edd-tabel tbody tr').length);
    if ((await rijen()) !== 10) log.push(`records in de tabel: ${await rijen()}`);
    await p.click('.edd-filter[data-type="MX"]'); if ((await rijen()) !== 2) log.push(`filter MX: ${await rijen()}`);
    await p.click('.edd-filters.is-klein .edd-filter >> nth=0');
    await p.fill('#edd-records-zoek', '_dmarc'); if ((await rijen()) !== 1) log.push(`zoeken _dmarc: ${await rijen()}`);
    await p.fill('#edd-records-zoek', '');
    await p.click('.edd-records-balk .edd-knop >> nth=0'); await p.uncheck('.edd-kolommen input >> nth=0');
    if (w >= 700 && (await p.$$eval('.edd-tabel th', (x) => x.map((e) => e.textContent).join('|'))).includes('TTL')) log.push('TTL-kolom bleef zichtbaar');
    await p.check('.edd-kolommen input >> nth=1');
    if (w >= 700 && !(await p.$$eval('.edd-tabel th', (x) => x.map((e) => e.textContent).join('|'))).includes('Пріоритет')) log.push('kolom «Пріоритет» verscheen niet');
    await p.click('.edd-records-balk .edd-knop >> nth=1');
    if (await p.$('.edd-records.is-compact')) log.push('«Компактно» schakelde niet uit');
    // Частина 4.12: «Змінити» розгортає форму на місці; «Зберегти» кладе зміну в список і показує «було → стане».
    await p.click('[data-record-type="CAA"] .edd-tabel-acties .edd-knop >> nth=1');
    await moet('tr.edd-vorm-rij .edd-vorm[data-record-vorm="wijzig"]', '«Змінити» opende het formulier niet ter plekke');
    if ((await p.inputValue('tr.edd-vorm-rij [id$="-waarde"]').catch(() => '')) !== 'letsencrypt.org') log.push('CAA-waarde niet in het formulier');
    await p.fill('tr.edd-vorm-rij [id$="-waarde"]', 'sectigo.com'); await p.click('tr.edd-vorm-rij button[type=submit]');
    await moet('.edd-verschil-rij', 'na «Зберегти» geen «було → стане»', 4000);
    const g = await p.inputValue('#edd-gewenst').catch(() => '');
    if (!/CAA 0 issue "sectigo.com"/.test(g)) log.push(`«Зберегти» zette het record niet in de lijst: ${g}`);
    if (await p.$('#edd-gevorderd[open]')) log.push('«Для досвідчених» stond open zonder reden');
    // Натиск на рядок теж розгортає форму · een tik op de rij opent ook
    await p.click('[data-record-type="AAAA"] .edd-tabel-waarde'); await moet('tr.edd-vorm-rij .edd-vorm', 'tik op een rij opende het formulier niet');
  }
  if (scene === 'hulp') {
    const knop = '#edd-kop-domeinen + .info-tip .info-tip-knop';
    const dicht = async (wat) => { await p.waitForTimeout(80); if (await p.$('.info-kaart')) log.push(`kaart bleef open na ${wat}`); };
    await p.keyboard.press('Escape'); await dicht('Esc');
    if (!(await p.evaluate(() => document.activeElement?.classList.contains('info-tip-knop')))) log.push('focus niet terug op «?» na Esc');
    await p.click(knop); await p.click('.info-kaart-sluit'); await dicht('×');
    await p.click(knop); await p.mouse.click(w - 10, w < 700 ? 60 : h - 10); await dicht('tikken ernaast');
    await p.click(knop); await p.click('.info-kaart .edd-hulp-naar'); await dicht('verwijzing');
    await moet('.amv-laag #edd-vrij-veld.edd-licht', 'verwijzing «Перевірити назву» opende «Додати домен» niet');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    await p.click(knop); await p.click('.info-kaart .edd-hulp-naar >> nth=1'); await moet('.amv-laag .edd-paneel #edd-gereed.edd-licht', 'verwijzing opende «Записи» niet met oplichten');
  }
  if (scene === 'hulpzone') {
    await p.keyboard.press('Escape'); await p.waitForTimeout(80);
    const na = await p.evaluate(() => ({ kaart: !!document.querySelector('.info-kaart'), paneel: !!document.querySelector('.amv-laag .edd-paneel') }));
    if (na.kaart || !na.paneel) log.push(`Esc in het paneel: ${JSON.stringify(na)}`);
    await p.click('#edd-kop-zone + .info-tip .info-tip-knop'); await p.click('.info-kaart .edd-hulp-naar');
    await moet('#edd-records-zoek.edd-licht', 'verwijzing naar zoeken in records lichtte niet op');
    if (!(await p.$('.amv-laag .edd-paneel'))) log.push('paneel sloot na een verwijzing');
  }
  if (scene === 'vormtype') {
    const lijst = '.edd-vorm .edd-keuze-lijst';
    const n = await p.$$eval(`${lijst} [role=option]`, (x) => x.length).catch(() => 0);
    const uit = await p.$$eval(`${lijst} [role=option][aria-disabled=true]`, (x) => x.length).catch(() => 0);
    if (n !== 21 || uit !== 13) log.push(`typelijst: ${n} typen, ${uit} uit (verwacht 21 / 13)`);
    if (!/зворотній зоні/.test(await p.textContent(`${lijst} [data-waarde=PTR]`).catch(() => ''))) log.push('PTR zonder reden');
    if ((await p.getAttribute(`${lijst} [data-waarde=A]`, 'aria-selected')) !== 'true') log.push('vinkje bij het gekozen type ontbreekt');
    await p.click(`${lijst} [data-waarde=PTR]`, { force: true }); if (!(await p.$(lijst))) log.push('klik op een uitgeschakeld type sloot de lijst');
    await p.keyboard.press('End'); await p.keyboard.press('Home'); await p.keyboard.press('m'); await p.keyboard.press('Enter');
    if (await p.$(lijst)) log.push('Enter sloot de lijst niet');
    if (!/MX/.test(await p.textContent('.edd-vorm [data-keuze$="-type"] .edd-keuze-knop'))) log.push('letter «m» + Enter koos geen MX');
    if (!(await p.evaluate(() => document.activeElement?.classList.contains('edd-keuze-knop')))) log.push('focus niet terug op de keuzeknop');
    await moet('.edd-vorm [id$="-prioriteit"]', 'MX zonder veld «Пріоритет»');
    await p.fill('.edd-vorm [id$="-naam"]', '@'); await p.fill('.edd-vorm [id$="-waarde"]', '192.0.2.5');
    if (!/не IP-адреса/.test(await p.textContent('.edd-vorm').catch(() => ''))) log.push('MX met IP zonder concrete reden');
    await p.fill('.edd-vorm [id$="-waarde"]', 'mx3.mail.example'); await p.fill('.edd-vorm [id$="-prioriteit"]', '30');
    await p.keyboard.press('Enter');
    await moet('.edd-verschil-rij', 'MX opslaan gaf geen «було → стане»', 4000);
    const g = await p.inputValue('#edd-gewenst').catch(() => '');
    if (!/MX 30 mx3\.mail\.example/.test(g) || !/MX 10 mx1\.mail\.example/.test(g) || !/MX 20 mx2\.mail\.example/.test(g)) log.push(`MX-paar onvolledig in de lijst: ${g}`);
    // Esc sluit de lijst, niet het paneel · Esc закриває список, а не панель
    await p.click('#edd-record-nieuw'); await p.click('.edd-vorm [data-keuze$="-type"] .edd-keuze-knop'); await p.keyboard.press('Escape');
    if (await p.$(lijst)) log.push('Esc sloot de typelijst niet');
    if (!(await p.$('.amv-laag .edd-paneel'))) log.push('Esc in de lijst sloot het paneel');
  }
  if (scene === 'vormttl') {
    const v = '.edd-vorm';
    if (!/Це не IPv4-адреса/.test(await p.textContent(v).catch(() => ''))) log.push('kapot IPv4 zonder concrete reden');
    const ttl = `${v} .edd-keuze-lijst`;
    if ((await p.$$eval(`${ttl} [role=option]`, (x) => x.length).catch(() => 0)) !== 12) log.push('TTL-lijst heeft geen 12 keuzes');
    if ((await p.getAttribute(`${ttl} [data-waarde="300"]`, 'aria-disabled')) !== 'true' || !/deSEC/.test(await p.textContent(`${ttl} [data-waarde="300"]`))) log.push('deSEC: 5 хв niet uit met reden');
    await p.click(`${ttl} [data-waarde="7200"]`);
    if (!/2 год/.test(await p.textContent(`${v} [data-keuze$="-ttl"] .edd-keuze-knop`))) log.push('TTL «2 год» niet gekozen');
    await p.click(`${v} .edd-snel .edd-knop`);
    if ((await p.inputValue(`${v} [id$="-waarde"]`)) !== '198.51.100.24' || /Це не IPv4-адреса/.test(await p.textContent(v))) log.push('snelle keuze vulde het serveradres niet in');
    await p.click(`${v} .edd-vorm-acties .edd-knop >> nth=1`); if (await p.$(v)) log.push('«Скасувати» sloot het formulier niet');
  }
  if (scene === 'vormwijzig') {
    const v = 'tr.edd-vorm-rij .edd-vorm';
    if ((await p.inputValue(`${v} [id$="-prioriteit"]`)) !== '10' || (await p.inputValue(`${v} [id$="-waarde"]`)) !== 'mx1.mail.example') log.push('MX-velden niet ingevuld');
    await p.click(`${v} .edd-vorm-weg`); await moet('[data-venster="edd-record-weg"]', '«Видалити» vroeg geen bevestiging');
    await p.click('[data-venster="edd-record-weg"] button:has-text("Видалити")');
    await moet('.edd-verschil-rij.is-gewijzigd, .edd-verschil-rij.is-weg', 'verwijderen gaf geen «було → стане»', 4000);
    const g = await p.inputValue('#edd-gewenst').catch(() => '');
    if (/mx1\.mail/.test(g) || !/MX 20 mx2/.test(g)) log.push(`verwijderen: lijst klopt niet: ${g}`);
    await p.click('[data-record-type="A"] .edd-tabel-acties .edd-knop >> nth=1');
    if (!(await p.$(`${v} .edd-vorm-weg:disabled`)) || !/останній запис/.test(await p.textContent(v).catch(() => ''))) log.push('laatste record: «Видалити» niet uit met reden');
  }
  if (scene === 'toevoegen') {
    const t = await p.textContent('.amv-laag').catch(() => '');
    if (!/ще не ввімкнено/.test(t)) log.push('eerlijke uitleg over toevoegen ontbreekt');
  }
}

await browser.close(); server.close();
console.log(gemaakt.map((n) => `docs/domeinen/beelden/${n}`).join('\n'));
if (fouten.length) { console.log(`FOUT (${fouten.length})\n${fouten.join('\n')}`); process.exit(1); }
console.log(`${gemaakt.length} beelden, ${gecontroleerd} weergaven gecontroleerd, alle controles geslaagd`);
