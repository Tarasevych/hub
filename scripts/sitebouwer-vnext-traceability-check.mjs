#!/usr/bin/env node
// SITEBOUWER-009 (Wave 3B) — автоматична перевірка матриці відстеження SB-VNEXT-01..45,
// наявності цільових файлів, self-hosted паритету (zero tarasevych.com + RestrictSUIDSGID=no),
// суворого LF (\n) та відсутності російських літер у всіх файлах SiteBouwer vNext.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const TRACE_PATH = resolve(ROOT, 'docs/sitebouwer/TRACEABILITY-SB-VNEXT.md');
const RU_RE = /[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/;

const fouten = [];
const checks = [];

function controleer(naam, ok, detail = '') {
  checks.push({ naam, ok, detail });
  if (!ok) fouten.push(`${naam}${detail ? ` — ${detail}` : ''}`);
}

function verzamelBestanden(dir, filterFn) {
  const uit = [];
  if (!existsSync(dir)) return uit;
  for (const entry of readdirSync(dir)) {
    const vol = join(dir, entry);
    const st = statSync(vol);
    if (st.isDirectory()) {
      uit.push(...verzamelBestanden(vol, filterFn));
    } else if (!filterFn || filterFn(vol)) {
      uit.push(vol);
    }
  }
  return uit;
}

// 1. Парсинг docs/sitebouwer/TRACEABILITY-SB-VNEXT.md (SB-VNEXT-01 .. SB-VNEXT-45)
controleer('TRACEABILITY-SB-VNEXT.md існує', existsSync(TRACE_PATH));
const traceTekst = existsSync(TRACE_PATH) ? readFileSync(TRACE_PATH, 'utf8') : '';
const rijen = new Map();

for (const regel of traceTekst.split('\n')) {
  const m = regel.match(/^\|\s*`(SB-VNEXT-\d{2})`\s*\|(.*)\|$/);
  if (!m) continue;
  const id = m[1];
  const cellen = regel.split('|').slice(1, -1).map((c) => c.trim());
  rijen.set(id, {
    id,
    doelbestandenCel: cellen[4] || '',
    statusCel: (cellen[6] || '').replace(/`/g, '').trim(),
  });
}

const ontbrekend = [];
const todoRijen = [];
const doelbestandenFouten = [];

for (let i = 1; i <= 45; i += 1) {
  const id = `SB-VNEXT-${String(i).padStart(2, '0')}`;
  const rij = rijen.get(id);
  if (!rij) {
    ontbrekend.push(id);
    continue;
  }
  if (!rij.statusCel || rij.statusCel === 'TODO') {
    todoRijen.push(`${id}=${rij.statusCel || 'LEEG'}`);
  }
  const padMatches = [...rij.doelbestandenCel.matchAll(/`([^`]+)`/g)].map((x) => x[1].trim());
  for (const rawPad of padMatches) {
    if (rawPad.includes('..')) {
      // Діапазони напр. migrations/0384..0385 перевіряємо через префікс
      if (rawPad.startsWith('migrations/0384')) {
        const migDir = resolve(ROOT, 'migrations');
        const entries = existsSync(migDir) ? readdirSync(migDir) : [];
        if (!entries.some((f) => f.startsWith('0384_')) || !entries.some((f) => f.startsWith('0385_'))) {
          doelbestandenFouten.push(`${id}:${rawPad}`);
        }
      }
      continue;
    }
    if (!existsSync(resolve(ROOT, rawPad))) {
      doelbestandenFouten.push(`${id}:${rawPad}`);
    }
  }
}

controleer('Alle 45 IDs SB-VNEXT-01..SB-VNEXT-45 aanwezig in TRACEABILITY-SB-VNEXT.md', ontbrekend.length === 0, ontbrekend.join(', '));
controleer('Geen enkele SB-VNEXT-01..45 heeft status TODO', todoRijen.length === 0, todoRijen.join(', '));
controleer('Alle doelbestanden uit TRACEABILITY-SB-VNEXT.md bestaan op schijf', doelbestandenFouten.length === 0, doelbestandenFouten.join(', '));

// 2. Self-hosted parity: deploy/selfhosted/* zonder tarasevych.com en met RestrictSUIDSGID=no
const selfhostedBestanden = verzamelBestanden(resolve(ROOT, 'deploy/selfhosted'));
controleer('deploy/selfhosted/* bevat bestanden', selfhostedBestanden.length >= 5, `aantal=${selfhostedBestanden.length}`);
const tarasevychHits = [];
for (const bf of selfhostedBestanden) {
  const txt = readFileSync(bf, 'utf8');
  if (/tarasevych\.com/i.test(txt)) tarasevychHits.push(relative(ROOT, bf));
}
controleer('deploy/selfhosted/* bevat nul hardgecodeerde tarasevych.com', tarasevychHits.length === 0, tarasevychHits.join(', '));

const svcPad = resolve(ROOT, 'deploy/selfhosted/systemd/mijn-ruimte.service');
const svcTxt = existsSync(svcPad) ? readFileSync(svcPad, 'utf8') : '';
controleer('mijn-ruimte.service bevat RestrictSUIDSGID=no', /^\s*RestrictSUIDSGID=no\b/m.test(svcTxt));

// 3. Суворий LF (\n) на всіх цільових файлах SiteBouwer vNext із матриці та тестах/міграціях/selfhosted
const traceDoelBestanden = new Set();
for (const rij of rijen.values()) {
  for (const m of rij.doelbestandenCel.matchAll(/`([^`]+)`/g)) {
    const p = m[1].trim();
    if (!p.includes('..') && existsSync(resolve(ROOT, p))) {
      traceDoelBestanden.add(resolve(ROOT, p));
    }
  }
}

const vnextLfBestanden = [
  ...traceDoelBestanden,
  ...verzamelBestanden(resolve(ROOT, 'migrations'), (p) => /^(0384|0385)_.*\.sql$/.test(basename(p))),
  ...selfhostedBestanden,
  ...verzamelBestanden(resolve(ROOT, 'tests/eenheid'), (p) => /^sitebouwer-00[89]|^sitebouwer-01[01]/.test(basename(p))),
  TRACE_PATH,
  resolve(ROOT, 'scripts/sitebouwer-vnext-traceability-check.mjs'),
];

const crlfHits = [];
for (const bf of vnextLfBestanden) {
  if (!existsSync(bf)) continue;
  const raw = readFileSync(bf, 'utf8');
  if (raw.includes('\r\n')) crlfHits.push(relative(ROOT, bf));
}
controleer('Strikte LF (\\n) regeleinden in alle SiteBouwer vNext bestanden', crlfHits.length === 0, crlfHits.join(', '));

// 4. Нуль російських літер у всіх файлах SiteBouwer vNext
const alleSbBestanden = [
  ...verzamelBestanden(resolve(ROOT, 'shared'), (p) => /^sitebouwer-/.test(basename(p))),
  ...verzamelBestanden(resolve(ROOT, 'backend'), (p) => /^sitebouwer-/.test(basename(p))),
  ...verzamelBestanden(resolve(ROOT, 'src/sitebouwer')),
  ...verzamelBestanden(resolve(ROOT, 'migrations'), (p) => /^038[45]_/.test(basename(p))),
  ...selfhostedBestanden,
  ...verzamelBestanden(resolve(ROOT, 'docs/sitebouwer')),
  ...verzamelBestanden(resolve(ROOT, 'tests/eenheid'), (p) => /^sitebouwer-(00[89]|01[01])/.test(basename(p))),
  resolve(ROOT, 'scripts/sitebouwer-vnext-traceability-check.mjs'),
];

const ruHits = [];
for (const bf of alleSbBestanden) {
  if (!existsSync(bf)) continue;
  const txt = readFileSync(bf, 'utf8');
  if (RU_RE.test(txt)) ruHits.push(relative(ROOT, bf));
}
controleer('Nul Russische letters in alle SiteBouwer bestanden', ruHits.length === 0, ruHits.join(', '));

for (const c of checks) {
  console.log(`${c.ok ? 'OK  ' : 'FOUT'} ${c.naam}${c.detail ? ` — ${c.detail}` : ''}`);
}

const geslaagd = checks.filter((c) => c.ok).length;
console.log(`\n${geslaagd}/${checks.length} geslaagd (sitebouwer-vnext-traceability-check)`);
process.exit(fouten.length === 0 ? 0 : 1);
