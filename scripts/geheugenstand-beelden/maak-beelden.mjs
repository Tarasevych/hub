// GEHSTAND-001 — знімки блоку «Сервер» на ширині телефона 390 px, світла й темна тема.
// Chromium (headless) відкриває макет з реальними токенами й стилями віджета. Дані — з `free -h` власника (03.12.2026).
// Gebruik: CHROME=/usr/bin/google-chrome node scripts/geheugenstand-beelden/maak-beelden.mjs
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const WORTEL = resolve(import.meta.dirname, '../..');
const DOEL = join(WORTEL, 'docs/geheugenstand/beelden');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const SOORT = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const server = createServer((v, a) => {
  const pad = decodeURIComponent(new URL(v.url, 'http://x').pathname);
  const f = resolve(WORTEL, pad === '/' ? 'scripts/geheugenstand-beelden/index.html' : pad.slice(1));
  if (!f.startsWith(WORTEL) || !existsSync(f)) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': SOORT[extname(f)] || 'application/octet-stream' });
  a.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const poort = server.address().port;
mkdirSync(DOEL, { recursive: true });

const schiet = (url, bestemming) => new Promise((ok, fout) => {
  const tmp = join(tmpdir(), `gehstand-${Date.now()}-${Math.random().toString(16).slice(2)}.png`);
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox', '--font-render-hinting=none',
    `--window-size=390,844`, `--screenshot=${tmp}`, url,
  ];
  const p = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  p.on('exit', (code) => {
    if (code !== 0 || !existsSync(tmp)) return fout(new Error(err || `chrome ${code}`));
    writeFileSync(bestemming, readFileSync(tmp));
    ok();
  });
});

const fouten = [];
for (const thema of ['licht', 'donker']) {
  const naam = `server-geheugen-390-${thema}-uk.png`;
  const url = `http://127.0.0.1:${poort}/scripts/geheugenstand-beelden/index.html?thema=${thema}`;
  try {
    await schiet(url, join(DOEL, naam));
    console.log('ok', naam);
  } catch (e) {
    fouten.push(`${naam}: ${e.message}`);
    console.error('fout', naam, e.message);
  }
}
server.close();
if (fouten.length) { console.error(fouten.join('\n')); process.exit(1); }
