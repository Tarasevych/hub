#!/usr/bin/env node
// VLAG-002 (R4): обов'язковий сторож реєстру, графа залежностей/конфліктів і типових станів перемикачів функцій.
// Bouwwachter voor functievlaggen:
//  (a) elke vlag in migrations/*.sql en elke aanroep (useVlag/useVlagStaat/isVlagAan/vlagNu/vlagPubliekActief) staat in shared/vlaggen.ts;
//  (b) geen tegenstrijdige of cyclische vereist/conflicten-regels;
//  (c) standaard ingeschakelde vlaggen uit migraties (aan=true, standaard=true) hebben 0 conflicten en 0 ontbrekende vereisten.

import fs from 'node:fs';
import path from 'node:path';
import {
  valideerVlaggenCombinatie,
  VLAG_GROEPEN,
  VLAG_REGELS,
  VLAG_UITLEG,
} from '../shared/vlaggen.ts';

const stil = process.argv.includes('--stil');
const wortel = process.cwd();
const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const GELDIGE_GROEPEN = new Set(VLAG_GROEPEN.map((g) => g.id));
const GELDIGE_STATUSSEN = new Set(['actief', 'verouderd', 'experimenteel', 'opruimen']);

const fouten = [];

// ---------------------------------------------------------------------------
// (a) Verzamel vlaggen uit migrations/*.sql (met standaard aan/uit-replay)
// ---------------------------------------------------------------------------
const sqlVlaggen = new Map();
const sqlBestanden = fs.readdirSync(path.join(wortel, 'migrations'))
  .filter((n) => n.endsWith('.sql'))
  .sort();

for (const bestand of sqlBestanden) {
  const inhoud = fs.readFileSync(path.join(wortel, 'migrations', bestand), 'utf8');
  if (!/app\.feature_flags/.test(inhoud)) continue;
  const norm = inhoud.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ');

  for (const ins of norm.matchAll(/INSERT\s+INTO\s+app\.feature_flags\s*\([^)]+\)\s*VALUES\s*(.+?)(?:ON\s+CONFLICT|;)/gi)) {
    const vals = ins[1];
    for (const tup of vals.matchAll(/\(\s*'([a-z0-9-]+)'\s*,\s*'(?:[^']|'')*'\s*,\s*(true|false)(?:\s*,\s*(true|false))?/gi)) {
      sqlVlaggen.set(tup[1], {
        bestand,
        aan: tup[2] === 'true',
        standaard: tup[3] ? tup[3] === 'true' : false,
      });
    }
  }

  if (/0335_vlaggen_consolidatie_aan\.sql$/i.test(bestand)) {
    const uitzonderingen = new Set([
      'gastcodes-iedereen',
      'aanmelden-passkey',
      'aanmelden-wachtwoord',
      'aanmelden-extern',
      'aanmelden-sms',
    ]);
    for (const [sleutel, v] of sqlVlaggen.entries()) {
      if (uitzonderingen.has(sleutel)) {
        v.aan = true;
        v.standaard = false;
      } else {
        v.aan = true;
        v.standaard = true;
      }
    }
  }

  for (const upd of norm.matchAll(/UPDATE\s+app\.feature_flags\s+SET\s+aan\s*=\s*(true|false)\s*,\s*standaard\s*=\s*(true|false)\s+WHERE\s+sleutel\s*=\s*'([a-z0-9-]+)'/gi)) {
    const prev = sqlVlaggen.get(upd[3]);
    if (prev) {
      prev.aan = upd[1] === 'true';
      prev.standaard = upd[2] === 'true';
    }
  }

  for (const del of norm.matchAll(/DELETE\s+FROM\s+app\.feature_flags\s+WHERE\s+sleutel\s+(?:=\s*'([a-z0-9-]+)'|IN\s*\(([^)]+)\))/gi)) {
    if (del[1]) {
      sqlVlaggen.delete(del[1]);
    } else if (del[2]) {
      for (const k of del[2].matchAll(/'([a-z0-9-]+)'/g)) sqlVlaggen.delete(k[1]);
    }
  }
}

for (const sleutel of sqlVlaggen.keys()) {
  if (!VLAG_UITLEG[sleutel]) fouten.push(`SQL-vlag '${sleutel}' ontbreekt in VLAG_UITLEG (shared/vlaggen.ts)`);
  if (!VLAG_REGELS[sleutel]) fouten.push(`SQL-vlag '${sleutel}' ontbreekt in VLAG_REGELS (shared/vlaggen.ts)`);
}

// ---------------------------------------------------------------------------
// (a2) Verzamel vlag-aanroepen in src/ en backend/ en shared/
// ---------------------------------------------------------------------------
function verzamelTs(dir) {
  const uit = [];
  const abs = path.join(wortel, dir);
  if (!fs.existsSync(abs)) return uit;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) uit.push(...verzamelTs(rel));
    else if (/\.(ts|tsx)$/.test(entry.name)) uit.push(rel);
  }
  return uit;
}

const codeVlaggen = new Set();
for (const rel of [...verzamelTs('src'), ...verzamelTs('backend'), ...verzamelTs('shared'), ...verzamelTs('server')]) {
  const txt = fs.readFileSync(path.join(wortel, rel), 'utf8');
  for (const m of txt.matchAll(/\b(?:useVlag|useVlagStaat|isVlagAan|vlagNu|vlagPubliekActief)\s*\(\s*['"]([a-z0-9-]+)['"]/g)) {
    codeVlaggen.add(m[1]);
  }
  for (const m of txt.matchAll(/\bvlagActief\s*\([^,]+,\s*['"]([a-z0-9-]+)['"]/g)) {
    codeVlaggen.add(m[1]);
  }
  for (const m of txt.matchAll(/\bberekenen\s*\([^,]+,\s*\[([^\]]+)\]/g)) {
    for (const k of m[1].matchAll(/['"]([a-z0-9-]+)['"]/g)) codeVlaggen.add(k[1]);
  }
}

for (const sleutel of codeVlaggen) {
  if (!VLAG_UITLEG[sleutel]) fouten.push(`Code-vlag '${sleutel}' ontbreekt in VLAG_UITLEG (shared/vlaggen.ts)`);
  if (!VLAG_REGELS[sleutel]) fouten.push(`Code-vlag '${sleutel}' ontbreekt in VLAG_REGELS (shared/vlaggen.ts)`);
}

// ---------------------------------------------------------------------------
// (b) Controleer integriteit van VLAG_REGELS (geen cycli of tegenstrijdigheden)
// ---------------------------------------------------------------------------
for (const [sleutel, regel] of Object.entries(VLAG_REGELS)) {
  if (!GELDIGE_GROEPEN.has(regel.groep)) fouten.push(`Ongeldige groep '${regel.groep}' voor '${sleutel}'`);
  if (!GELDIGE_STATUSSEN.has(regel.status)) fouten.push(`Ongeldige status '${regel.status}' voor '${sleutel}'`);

  for (const veld of ['naam', 'wat', 'wanneer', 'gevolg', 'functie']) {
    const paar = regel[veld];
    if (!Array.isArray(paar) || paar.length !== 2 || !paar[0]?.trim() || !paar[1]?.trim()) {
      fouten.push(`Lege tweetalige tekst in '${sleutel}.${veld}'`);
    } else if (VERBODEN_LETTERS.test(paar[0]) || VERBODEN_LETTERS.test(paar[1])) {
      fouten.push(`Verboden letter in '${sleutel}.${veld}'`);
    }
  }
  if (regel.verouderd) {
    if (VERBODEN_LETTERS.test(regel.verouderd.redenUk) || VERBODEN_LETTERS.test(regel.verouderd.redenNl)) {
      fouten.push(`Verboden letter in '${sleutel}.verouderd'`);
    }
    if (regel.verouderd.vervanger && !VLAG_REGELS[regel.verouderd.vervanger]) {
      fouten.push(`Vervanger '${regel.verouderd.vervanger}' van '${sleutel}' bestaat niet in VLAG_REGELS`);
    }
  }

  for (const req of regel.vereist ?? []) {
    if (req === sleutel) fouten.push(`Vlag '${sleutel}' vereist zichzelf`);
    if (!VLAG_REGELS[req]) fouten.push(`Vereiste vlag '${req}' van '${sleutel}' bestaat niet in VLAG_REGELS`);
  }
  for (const c of regel.conflicten ?? []) {
    if (c === sleutel) fouten.push(`Vlag '${sleutel}' conflicteert met zichzelf`);
    if (!VLAG_REGELS[c]) fouten.push(`Conflicterende vlag '${c}' van '${sleutel}' bestaat niet in VLAG_REGELS`);
  }
}

// Cyclusdetectie op vereist-graaf + transitieve tegenstrijdigheid met conflicten
const bezocht = new Map(); // 0/undefined = nieuw, 1 = bezig, 2 = klaar
const vereistenClosure = new Map();

function verzamelVereisten(sleutel, pad = []) {
  if (bezocht.get(sleutel) === 1) {
    fouten.push(`Cyclus in vereist-regels: ${[...pad, sleutel].join(' -> ')}`);
    return new Set();
  }
  if (vereistenClosure.has(sleutel)) return vereistenClosure.get(sleutel);
  bezocht.set(sleutel, 1);
  const uit = new Set();
  for (const req of VLAG_REGELS[sleutel]?.vereist ?? []) {
    uit.add(req);
    for (const diep of verzamelVereisten(req, [...pad, sleutel])) uit.add(diep);
  }
  bezocht.set(sleutel, 2);
  vereistenClosure.set(sleutel, uit);
  return uit;
}

for (const sleutel of Object.keys(VLAG_REGELS)) {
  const vereistSet = verzamelVereisten(sleutel);
  const directConflict = new Set(VLAG_REGELS[sleutel]?.conflicten ?? []);
  for (const req of vereistSet) {
    if (directConflict.has(req)) {
      fouten.push(`Tegenstrijdige regel voor '${sleutel}': vereist én conflicteert met '${req}'`);
    }
    const reqConflicten = new Set(VLAG_REGELS[req]?.conflicten ?? []);
    if (reqConflicten.has(sleutel)) {
      fouten.push(`Tegenstrijdige regel voor '${sleutel}': vereist '${req}', dat conflicteert met '${sleutel}'`);
    }
  }
}

// ---------------------------------------------------------------------------
// (c) Standaard ingeschakelde migratie-standen (aan=true, standaard=true)
// ---------------------------------------------------------------------------
const standaardAanStanden = {};
for (const [sleutel, staat] of sqlVlaggen.entries()) {
  standaardAanStanden[sleutel] = Boolean(staat.aan && staat.standaard);
}
const standaardValidatie = valideerVlaggenCombinatie(standaardAanStanden);
for (const c of standaardValidatie.conflicten) {
  fouten.push(`Standaard-AAN conflict tussen '${c.sleutel}' en '${c.tegenhanger}'`);
}
for (const d of standaardValidatie.ontbrekendeVereisten) {
  fouten.push(`Standaard-AAN vlag '${d.sleutel}' mist vereiste '${d.vereist}' (die niet standaard AAN staat)`);
}

if (fouten.length > 0) {
  console.error('VLAG-002 governance-controle MISLUKT:');
  for (const f of fouten) console.error(' -', f);
  process.exit(1);
}

if (!stil) {
  console.log(
    `VLAG-002 OK: ${Object.keys(VLAG_REGELS).length} geregistreerde vlaggen (${sqlVlaggen.size} SQL, ${codeVlaggen.size} code), ` +
    `${Object.values(standaardAanStanden).filter(Boolean).length} standaard-AAN zonder conflicten of ontbrekende vereisten.`,
  );
}
