// Локальний веб-сервер інтерактивної карти рішень аудиту продуктивності та шарів UI (127.0.0.1:4480).
// Лише читає результати з rapporten/snelheid-audit-20261207/ і зберігає вибір власника туди ж.
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const DIR = resolve('T:/mijn-ruimte/hub/rapporten/snelheid-audit-20261207');
const HOST = '127.0.0.1';
const PORT = Number(process.env.AUDIT_UI_PORT || 4480);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webm': 'video/webm',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function readBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 5 * 1024 * 1024) {
        rejectBody(new Error('Body too large'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', rejectBody);
  });
}

function json(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function buildMarkdown(payload) {
  const lines = [];
  lines.push('# Рішення власника щодо оптимізації та шарів інтерфейсу (RELEASE-001)');
  lines.push(`Дата: ${new Date().toLocaleString('uk-UA')}`);
  lines.push('');
  const items = Array.isArray(payload.items) ? payload.items : [];
  for (const it of items) {
    lines.push(`## ${it.num}. ${it.title}`);
    if (it.choiceLabel) lines.push(`- **Обране рішення:** ${it.choiceLabel} (\`${it.choice}\`)`);
    if (Array.isArray(it.multiLabels) && it.multiLabels.length) {
      lines.push(`- **Залишити / активувати:** ${it.multiLabels.join(', ')}`);
    }
    if (it.comment && it.comment.trim()) {
      lines.push(`- **Коментар власника:** ${it.comment.trim()}`);
    }
    lines.push('');
  }
  if (payload.globalComment && payload.globalComment.trim()) {
    lines.push('## Загальні побажання власника');
    lines.push(payload.globalComment.trim());
    lines.push('');
  }
  return lines.join('\n');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const p = url.pathname;

    if (req.method === 'GET' && p === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && p === '/') {
      const html = readFileSync(join(DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && p === '/api/audit-voor') {
      const voorPath = join(DIR, 'audit-data-voor.json');
      const auditVoor = existsSync(voorPath) ? JSON.parse(readFileSync(voorPath, 'utf8')) : null;
      json(res, 200, { audit: auditVoor });
      return;
    }

    if (req.method === 'GET' && p === '/api/audit') {
      const auditPath = join(DIR, 'audit-data.json');
      const draftPath = join(DIR, 'чернетка-рішень.json');
      const submitPath = join(DIR, 'рішення-власника.json');
      const audit = existsSync(auditPath) ? JSON.parse(readFileSync(auditPath, 'utf8')) : null;
      const draft = existsSync(draftPath) ? JSON.parse(readFileSync(draftPath, 'utf8')) : null;
      const submitted = existsSync(submitPath) ? JSON.parse(readFileSync(submitPath, 'utf8')) : null;
      json(res, 200, { audit, draft, submitted });
      return;
    }

    if (req.method === 'POST' && p === '/api/draft') {
      const raw = await readBody(req);
      const data = JSON.parse(raw || '{}');
      mkdirSync(DIR, { recursive: true });
      writeFileSync(join(DIR, 'чернетка-рішень.json'), JSON.stringify({ ...data, savedAt: new Date().toISOString() }, null, 2), 'utf8');
      json(res, 200, { ok: true, savedAt: new Date().toISOString() });
      return;
    }

    if (req.method === 'POST' && p === '/api/submit') {
      const raw = await readBody(req);
      const data = JSON.parse(raw || '{}');
      const submittedAt = new Date().toISOString();
      const full = { ...data, submittedAt };
      const markdown = buildMarkdown(full);
      const jsonPath = join(DIR, 'рішення-власника.json');
      const mdPath = join(DIR, 'рішення-власника.md');
      writeFileSync(jsonPath, JSON.stringify(full, null, 2), 'utf8');
      writeFileSync(mdPath, markdown, 'utf8');
      writeFileSync(join(DIR, 'чернетка-рішень.json'), JSON.stringify({ ...full, savedAt: submittedAt }, null, 2), 'utf8');
      json(res, 200, { ok: true, submittedAt, markdown, jsonPath, mdPath });
      return;
    }

    if (req.method === 'GET' && (p.startsWith('/frames/') || p.startsWith('/frames-voor/') || p.startsWith('/clips/') || p.startsWith('/clips-voor/'))) {
      const rel = normalize(decodeURIComponent(p.slice(1))).replace(/^(\.\.(\/|\\|$))+/, '');
      const full = resolve(DIR, rel);
      if (!full.startsWith(DIR) || !existsSync(full) || !statSync(full).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = extname(full).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
      });
      res.end(readFileSync(full));
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (e) {
    json(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[audit-ui] Сервер інтерактивної карти рішень працює: http://${HOST}:${PORT}/`);
});
