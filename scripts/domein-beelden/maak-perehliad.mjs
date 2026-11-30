// DOMEIN-001 — збирає ОДИН самостійний файл HTML5 з переглядом сторінки «Власні домени»: Vite збирає perehliad.tsx одним
// шматком, усі ресурси як data:, JS і CSS вбудовуються у файл. canonical-service.js вбудовується з адресами служб,
// заміненими на *.voorbeeld.invalid (справжніх адрес серверів у файлі немає). Наприкінці — перевірка вмісту.
// DOMEIN-001 — bouwt één los HTML5-bestand met de voorvertoning; alles ingebouwd; servicehosts vervangen door
// *.voorbeeld.invalid; daarna een controle op adressen en geheimen.
// Gebruik: node scripts/domein-beelden/maak-perehliad.mjs [doelbestand]
import { readFileSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const WORTEL = resolve(import.meta.dirname, '../..');
const UIT = '/tmp/domein-perehliad-bundel';
const DOEL = process.argv[2] || join(WORTEL, 'docs/domeinen/ontwerp/vlasni-domeny-perehliad.html');
rmSync(UIT, { recursive: true, force: true });
await build({
  root: WORTEL, configFile: false, logLevel: 'warn', plugins: [react()], base: './', publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: UIT, emptyOutDir: true, assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 10_000,
    rollupOptions: { input: join(WORTEL, 'scripts/domein-beelden/perehliad.html'), output: { inlineDynamicImports: true } },
  },
});
const bestanden = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? bestanden(join(d, f)) : [join(d, f)]));
const alle = bestanden(UIT);
const htmlPad = alle.find((f) => f.endsWith('perehliad.html'));
let html = readFileSync(htmlPad, 'utf8');
const js = alle.filter((f) => f.endsWith('.js'));
const css = alle.filter((f) => f.endsWith('.css'));
if (js.length !== 1) throw new Error(`verwacht één JS-bestand, kreeg ${js.length}`);
const rest = alle.filter((f) => f !== htmlPad && !f.endsWith('.js') && !f.endsWith('.css'));
if (rest.length) throw new Error(`niet ingebouwde bestanden: ${rest.join(', ')}`);

// Службова карта без справжніх адрес · servicekaart zonder echte adressen
const dienst = readFileSync(join(WORTEL, 'public/canonical-service.js'), 'utf8').replace(/([a-z0-9-]+)\.tarasevych\.com/g, '$1.voorbeeld.invalid');
const veilig = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
// Заміна — функцією: інакше «$&» у зібраному коді (напр. «$&&f($)») розгорнулося б у збіг. · Vervanging via een functie: anders wordt «$&» uit de bundel het patroon.
html = html.replace(/<script[^>]*src="[^"]*canonical-service\.js"[^>]*><\/script>/, () => `<script>${veilig(dienst)}</script>`);
html = html.replace(/<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, '');
html = html.replace(/<link rel="stylesheet"[^>]*>/g, '');
const stijl = css.map((f) => readFileSync(f, 'utf8')).join('\n').replace(/<\/style/gi, '<\\/style');
html = html.replace('</head>', () => `<style>${stijl}</style>\n</head>`);
html = html.replace('</body>', () => `<script type="module">${veilig(readFileSync(js[0], 'utf8'))}</script>\n</body>`);
if (/src="\.?\/?assets\/|href="\.?\/?assets\//.test(html)) throw new Error('verwijzing naar assets/ blijft over');
// Адреси сайту в спільному коді (домен кукі, посилання на вхід) — у перегляді не потрібні: заміна на voorbeeld.invalid.
// Решта адрес у тексті (каталог знаків, довідкові посилання постачальників) — лише рядки, запитів до них немає.
// Siteadressen in gedeelde code vervangen; overige adressen zijn alleen tekst, er gaan geen verzoeken heen.
const vervangen = (html.match(/tarasevych\.com/gi) || []).length;
html = html.replace(/tarasevych\.com/gi, 'voorbeeld.invalid');

// Перевірка вмісту: жодних справжніх адрес служб, жодних ключів · controle: geen echte hosts, geen sleutels
const fout = [];
if (/tarasevych\.com/i.test(html)) fout.push('tarasevych.com komt nog voor');
const hosts = [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1].toLowerCase()))];
const toegestaan = /(^|\.)(w3\.org|voorbeeld\.invalid|example|example\.(com|org|net)|invalid|reactjs\.org|react\.dev|localhost)$/;
const vreemd = hosts.filter((h) => !toegestaan.test(h));
if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|sk_live_|ghp_[A-Za-z0-9]{20,}|xox[bp]-|AKIA[0-9A-Z]{16}/.test(html)) fout.push('lijkt op een geheime sleutel');
writeFileSync(DOEL, html);
const grootte = Buffer.byteLength(html);
console.log(JSON.stringify({ bestand: DOEL, bytes: grootte, mb: +(grootte / 1048576).toFixed(2), vervangen, aantalHostsInTekst: hosts.length, vreemdeHosts: vreemd.length, fouten: fout }, null, 1));
if (fout.length) process.exit(1);
