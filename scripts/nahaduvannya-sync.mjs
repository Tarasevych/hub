// Deterministische parser en serializer voor NAHADUVANNYA.md (`TAKENFED-001`).
// - Pure platte tekst zonder versleuteling.
// - Weigert geheimen via `shared/geheim-patronen.ts`.
// - Optimistische concurrency via SHA-256 (`409 NAHADUVANNYA_CONFLICT`).
// - Bewaart voorwoord, tussenkoppen en regelssectie verbatim bij round-trip.

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { geheimenIn, maskeerGeheimen } from '../shared/geheim-patronen.ts';

const KOP_ACTIEF = '## Активні нагадування';
const KOP_AFGEROND = '## Виконані нагадування';
const LEEG_MARKER = '*(поки порожньо)*';

export function sha256Tekst(tekst) {
  return createHash('sha256').update(String(tekst ?? ''), 'utf8').digest('hex');
}

export function detecteerGeheimen(tekst) {
  const rauw = String(tekst ?? '');
  if (!rauw) return [];
  const gevonden = geheimenIn(rauw);
  if (gevonden.length > 0) return gevonden;
  const gemaskeerd = maskeerGeheimen(rauw);
  return gemaskeerd.soorten ?? [];
}

function maakStabielExternId(titel, toegevoegdOp) {
  const basis = `${String(toegevoegdOp ?? '').trim()}|${String(titel ?? '').trim().toLowerCase()}`;
  return `nhd_${createHash('sha256').update(basis, 'utf8').digest('hex').slice(0, 12)}`;
}

function schoonBackticks(waarde) {
  const t = String(waarde ?? '').trim();
  if (t.startsWith('`') && t.endsWith('`') && t.length >= 2) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function parsePrioriteitNaam(rauw) {
  const s = String(rauw ?? '').toLowerCase();
  if (!s) return 'normaal';
  if (s.includes('термінов') || s.includes('критич') || s.includes('dringend') || s.includes('urgent')) {
    return 'dringend';
  }
  if (s.includes('висок') || s.includes('hoog') || s.includes('high')) return 'hoog';
  if (s.includes('низьк') || s.includes('laag') || s.includes('low')) return 'laag';
  return 'normaal';
}

function prioriteitTekstUk(prioriteit) {
  switch (prioriteit) {
    case 'dringend':
      return 'Терміновий';
    case 'hoog':
      return 'Високий';
    case 'laag':
      return 'Низький';
    default:
      return 'Звичайний';
  }
}

function ontsmetTitel(tekst) {
  return String(tekst ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function ontsmetBeschrijving(tekst) {
  return String(tekst ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((lijn) => lijn.replace(/^(\s*)(#{1,3})(\s+)/, '$1\\$2$3'))
    .join('\n');
}

function parseItemRegels(regels, sectie) {
  const header = regels[0] ?? '';
  const m = header.match(/^###\s+(\d+)\.\s*(.+?)\s*$/);
  const nummer = m ? Number(m[1]) : 1;
  const titel = m ? m[2].trim() : header.replace(/^###\s*/, '').trim();

  let toegevoegdOp = '';
  let toegevoegdRauw = '';
  let prioriteitRauw = '';
  let voltooidOp = '';
  let bijgewerktOp = '';
  let explicietId = '';
  const overigeRegels = [];

  for (let i = 1; i < regels.length; i += 1) {
    const r = regels[i];
    const mAdd = r.match(/^\s*-\s+\*\*Додано:\*\*\s*(.+)$/);
    if (mAdd && !toegevoegdOp) {
      toegevoegdRauw = mAdd[1].trim();
      const mDatum = toegevoegdRauw.match(/`?(\d{4}-\d{2}-\d{2})`?/);
      toegevoegdOp = mDatum ? mDatum[1] : schoonBackticks(toegevoegdRauw);
      continue;
    }
    const mPrio = r.match(/^\s*-\s+\*\*Пріоритет:\*\*\s*(.+)$/);
    if (mPrio && !prioriteitRauw) {
      prioriteitRauw = mPrio[1].trim();
      continue;
    }
    const mDone = r.match(/^\s*-\s+\*\*Виконано:\*\*\s*(.+)$/);
    if (mDone && !voltooidOp) {
      const mDatum = mDone[1].match(/`?(\d{4}-\d{2}-\d{2})`?/);
      voltooidOp = mDatum ? mDatum[1] : schoonBackticks(mDone[1]);
      continue;
    }
    const mUpd = r.match(/^\s*-\s+\*\*Оновлено:\*\*\s*(.+)$/);
    if (mUpd && !bijgewerktOp) {
      const mDatum = mUpd[1].match(/`?(\d{4}-\d{2}-\d{2})`?/);
      bijgewerktOp = mDatum ? mDatum[1] : schoonBackticks(mUpd[1]);
      continue;
    }
    const mId = r.match(/^\s*-\s+\*\*ID:\*\*\s*(.+)$/);
    if (mId && !explicietId) {
      explicietId = schoonBackticks(mId[1]);
      continue;
    }
    overigeRegels.push(r);
  }

  const externId = explicietId || maakStabielExternId(titel, toegevoegdOp);
  const rawBlok = regels.join('\n');
  const beschrijving = overigeRegels
    .map((x) => x.trimEnd())
    .join('\n')
    .trim();

  return {
    externId,
    nummer,
    titel,
    status: sectie === 'afgerond' ? 'afgerond' : 'open',
    prioriteit: parsePrioriteitNaam(prioriteitRauw),
    prioriteitRauw: prioriteitRauw || null,
    toegevoegdOp: toegevoegdOp || null,
    toegevoegdRauw: toegevoegdRauw || null,
    voltooidOp: voltooidOp || null,
    bijgewerktOp: bijgewerktOp || null,
    beschrijving,
    rawBlok,
    inhoudHash: sha256Tekst(rawBlok),
    gemuteerd: false,
  };
}

function parseSectieBlok(sectieTekst, sectie) {
  const regels = sectieTekst.split('\n');
  let leeg = false;
  const items = [];
  let huidig = null;
  let tussenregels = [];

  for (const r of regels) {
    if (r.trim() === LEEG_MARKER) {
      leeg = true;
      continue;
    }
    if (/^###\s+\d+\.\s+/.test(r)) {
      if (huidig) {
        while (huidig.length > 1 && huidig[huidig.length - 1].trim() === '') {
          huidig.pop();
        }
        items.push(parseItemRegels(huidig, sectie));
      }
      huidig = [r];
      tussenregels = [];
      continue;
    }
    if (huidig) {
      huidig.push(r);
    } else if (r.trim() !== '') {
      tussenregels.push(r);
    }
  }
  if (huidig) {
    while (huidig.length > 1 && huidig[huidig.length - 1].trim() === '') {
      huidig.pop();
    }
    items.push(parseItemRegels(huidig, sectie));
  }

  return { items, hadLeegMarker: leeg, introRegels: tussenregels };
}

export function parseNahaduvannyaMd(rauweTekst) {
  const tekst = String(rauweTekst ?? '');
  const eol = tekst.includes('\r\n') ? '\r\n' : '\n';
  const norm = tekst.replace(/\r\n/g, '\n');

  const mActief = /(?:^|\n)(## Активні нагадування)(?=\n|$)/.exec(norm);
  const mAfgerond = /(?:^|\n)(## Виконані нагадування)(?=\n|$)/.exec(norm);
  const idxActief = mActief ? mActief.index + (mActief[0].startsWith('\n') ? 1 : 0) : -1;
  const idxAfgerond = mAfgerond ? mAfgerond.index + (mAfgerond[0].startsWith('\n') ? 1 : 0) : -1;
  if (idxActief === -1 || idxAfgerond === -1 || idxAfgerond < idxActief) {
    const err = new Error('NAHADUVANNYA_ONGELDIG_FORMAAT');
    err.code = 'NAHADUVANNYA_ONGELDIG_FORMAAT';
    err.status = 422;
    throw err;
  }

  const voorwoord = norm.slice(0, idxActief);
  const naActiefKop = norm.slice(idxActief + KOP_ACTIEF.length, idxAfgerond);

  // Zoek eventuele `---` scheider net voor `## Виконані нагадування`.
  let scheiderVoorAfgerond = '\n\n---\n\n';
  let actiefDeel = naActiefKop;
  const scheiderMatch = naActiefKop.match(/(\n+---\n+)$/);
  if (scheiderMatch) {
    scheiderVoorAfgerond = scheiderMatch[1];
    actiefDeel = naActiefKop.slice(0, naActiefKop.length - scheiderMatch[1].length);
  }

  const naAfgerondKop = norm.slice(idxAfgerond + KOP_AFGEROND.length);
  const volgendeKopMatch = naAfgerondKop.match(/\n(##\s+[^\n]+[\s\S]*)$/);
  const afgerondDeel = volgendeKopMatch
    ? naAfgerondKop.slice(0, naAfgerondKop.length - volgendeKopMatch[1].length)
    : naAfgerondKop;
  const nawoord = volgendeKopMatch ? `\n${volgendeKopMatch[1]}` : '';

  const actief = parseSectieBlok(actiefDeel.replace(/^\n+/, ''), 'actief');
  const afgerond = parseSectieBlok(afgerondDeel.replace(/^\n+/, ''), 'afgerond');

  return {
    eol,
    sha256: sha256Tekst(tekst),
    normSha256: sha256Tekst(norm),
    voorwoord,
    scheiderVoorAfgerond,
    nawoord,
    actieveInleiding: actief.introRegels,
    afgerondeInleiding: afgerond.introRegels,
    actieve: actief.items,
    afgeronde: afgerond.items,
    ongewijzigdNorm: norm,
  };
}

function renderGemuteerdItem(item, nieuwNummer, sectie) {
  if (!item.gemuteerd && item.rawBlok && item.nummer === nieuwNummer) {
    return item.rawBlok;
  }
  if (!item.gemuteerd && item.rawBlok && item.nummer !== nieuwNummer) {
    return item.rawBlok.replace(/^###\s+\d+\.\s+/, `### ${nieuwNummer}. `);
  }

  const vandaag = new Date().toISOString().slice(0, 10);
  const regels = [`### ${nieuwNummer}. ${ontsmetTitel(item.titel)}`];
  const toegevoegd = item.toegevoegdOp || vandaag;
  regels.push(`- **Додано:** ${item.toegevoegdRauw || `\`${toegevoegd}\``}`);
  regels.push(`- **Пріоритет:** ${item.prioriteitRauw || prioriteitTekstUk(item.prioriteit)}`);
  if (sectie === 'afgerond') {
    regels.push(`- **Виконано:** \`${item.voltooidOp || vandaag}\``);
  }
  if (item.bijgewerktOp) {
    regels.push(`- **Оновлено:** \`${item.bijgewerktOp}\``);
  }
  if (item.beschrijving && item.beschrijving.trim()) {
    for (const r of ontsmetBeschrijving(item.beschrijving).split('\n')) {
      regels.push(r);
    }
  }
  return regels.join('\n');
}

function renderSectie(items, inleiding, sectie) {
  const delen = [];
  if (inleiding && inleiding.length > 0) {
    delen.push(inleiding.join('\n'));
  }
  if (items.length === 0) {
    delen.push(LEEG_MARKER);
    return delen.join('\n\n');
  }
  const blokken = items.map((item, idx) => renderGemuteerdItem(item, idx + 1, sectie));
  delen.push(blokken.join('\n\n'));
  return delen.join('\n\n');
}

export function serializeNahaduvannyaMd(doc, opties = {}) {
  const gemuteerd = Boolean(opties.gemuteerd);
  if (!gemuteerd && typeof doc.ongewijzigdNorm === 'string') {
    const alGemuteerd =
      doc.actieve.some((x) => x.gemuteerd) || doc.afgeronde.some((x) => x.gemuteerd);
    if (!alGemuteerd) {
      return doc.eol === '\r\n'
        ? doc.ongewijzigdNorm.replace(/\n/g, '\r\n')
        : doc.ongewijzigdNorm;
    }
  }

  const actiefBody = renderSectie(doc.actieve, doc.actieveInleiding, 'actief');
  const afgerondBody = renderSectie(doc.afgeronde, doc.afgerondeInleiding, 'afgerond');

  const nawoordDeel = doc.nawoord
    ? (doc.nawoord.startsWith('\n') ? `\n${doc.nawoord}` : `\n\n${doc.nawoord}`)
    : '\n';

  const norm =
    `${doc.voorwoord}${KOP_ACTIEF}\n\n${actiefBody}${doc.scheiderVoorAfgerond}` +
    `${KOP_AFGEROND}\n\n${afgerondBody}${nawoordDeel}`;

  // Controleer voor de veiligheid geen enkele geheim gelekt wordt bij serialisatie.
  const geheimen = detecteerGeheimen(norm);
  if (geheimen.length > 0) {
    const err = new Error(`NAHADUVANNYA_GEHEIM_GEWEIGERD:${geheimen.join(',')}`);
    err.code = 'NAHADUVANNYA_GEHEIM_GEWEIGERD';
    err.status = 400;
    err.soorten = geheimen;
    throw err;
  }

  return doc.eol === '\r\n' ? norm.replace(/\n/g, '\r\n') : norm;
}

function valideerInvoerGeenGeheim(mutatie) {
  const velden = [mutatie?.titel, mutatie?.beschrijving, mutatie?.prioriteitRauw]
    .filter((v) => typeof v === 'string' && v.trim() !== '')
    .join('\n');
  const geheimen = detecteerGeheimen(velden);
  if (geheimen.length > 0) {
    const err = new Error(`NAHADUVANNYA_GEHEIM_GEWEIGERD:${geheimen.join(',')}`);
    err.code = 'NAHADUVANNYA_GEHEIM_GEWEIGERD';
    err.status = 400;
    err.soorten = geheimen;
    throw err;
  }
}

export function pasNahaduvannyaMutatieToe(huidigeTekst, opties) {
  const tekst = String(huidigeTekst ?? '');
  const huidigSha256 = sha256Tekst(tekst);
  const normSha256 = sha256Tekst(tekst.replace(/\r\n/g, '\n'));
  const verwacht = opties?.verwachteSha256 ? String(opties.verwachteSha256).trim() : null;

  if (verwacht && verwacht !== huidigSha256 && verwacht !== normSha256) {
    return {
      ok: false,
      status: 409,
      error: 'NAHADUVANNYA_CONFLICT',
      huidigSha256,
    };
  }

  const actie = opties?.actie || 'bijwerken';
  valideerInvoerGeenGeheim(opties);

  const doc = parseNahaduvannyaMd(tekst);
  const vandaag = new Date().toISOString().slice(0, 10);

  if (actie === 'aanmaken') {
    const titel = ontsmetTitel(opties?.titel);
    if (!titel) {
      return { ok: false, status: 400, error: 'TITEL_VERPLICHT' };
    }
    const nieuwItem = {
      externId: maakStabielExternId(titel, vandaag),
      nummer: doc.actieve.length + 1,
      titel,
      status: 'open',
      prioriteit: opties?.prioriteit || 'normaal',
      prioriteitRauw: opties?.prioriteitRauw || prioriteitTekstUk(opties?.prioriteit || 'normaal'),
      toegevoegdOp: vandaag,
      toegevoegdRauw: `\`${vandaag}\``,
      voltooidOp: null,
      bijgewerktOp: null,
      beschrijving: opties?.beschrijving ? ontsmetBeschrijving(opties.beschrijving).trim() : '',
      rawBlok: '',
      inhoudHash: '',
      gemuteerd: true,
    };
    nieuwItem.inhoudHash = sha256Tekst(`${nieuwItem.titel}|${nieuwItem.prioriteit}|${nieuwItem.beschrijving}`);
    doc.actieve.push(nieuwItem);
    const nieuwTekst = serializeNahaduvannyaMd(doc, { gemuteerd: true });
    return {
      ok: true,
      status: 200,
      tekst: nieuwTekst,
      sha256: sha256Tekst(nieuwTekst),
      item: nieuwItem,
      doc: parseNahaduvannyaMd(nieuwTekst),
    };
  }

  const externId = String(opties?.externId ?? '').trim();
  const vindIndex = (lijst) =>
    lijst.findIndex(
      (x) => x.externId === externId || (opties?.titel && x.titel === String(opties.titel).trim()),
    );

  let idxActief = vindIndex(doc.actieve);
  let idxAfgerond = vindIndex(doc.afgeronde);
  if (idxActief === -1 && idxAfgerond === -1) {
    return { ok: false, status: 404, error: 'NAHADUVANNYA_NIET_GEVONDEN' };
  }

  const bronLijst = idxActief !== -1 ? doc.actieve : doc.afgeronde;
  const idx = idxActief !== -1 ? idxActief : idxAfgerond;
  const doelStatus =
    actie === 'status'
      ? opties?.status || (idxActief !== -1 ? 'afgerond' : 'open')
      : opties?.status || (idxActief !== -1 ? 'open' : 'afgerond');

  const doel = { ...bronLijst[idx], gemuteerd: true };
  if (typeof opties?.titel === 'string' && opties.titel.trim()) {
    doel.titel = ontsmetTitel(opties.titel);
  }
  if (opties?.prioriteit) {
    doel.prioriteit = opties.prioriteit;
    doel.prioriteitRauw = prioriteitTekstUk(opties.prioriteit);
  }
  if (typeof opties?.beschrijving === 'string') {
    doel.beschrijving = ontsmetBeschrijving(opties.beschrijving).trim();
  }
  doel.bijgewerktOp = vandaag;

  const wordtAfgerond = doelStatus === 'afgerond';
  if (wordtAfgerond && idxActief !== -1) {
    doc.actieve.splice(idxActief, 1);
    doel.status = 'afgerond';
    doel.voltooidOp = vandaag;
    doc.afgeronde.unshift(doel);
  } else if (!wordtAfgerond && idxAfgerond !== -1) {
    doc.afgeronde.splice(idxAfgerond, 1);
    doel.status = 'open';
    doel.voltooidOp = null;
    doc.actieve.push(doel);
  } else {
    doel.status = wordtAfgerond ? 'afgerond' : doelStatus;
    bronLijst[idx] = doel;
  }

  const nieuwTekst = serializeNahaduvannyaMd(doc, { gemuteerd: true });
  return {
    ok: true,
    status: 200,
    tekst: nieuwTekst,
    sha256: sha256Tekst(nieuwTekst),
    item: doel,
    doc: parseNahaduvannyaMd(nieuwTekst),
  };
}

export async function leesNahaduvannyaBestand(bestandPad) {
  const inhoud = await fs.readFile(bestandPad, 'utf8');
  return parseNahaduvannyaMd(inhoud);
}

export async function schrijfNahaduvannyaMetMutatie(bestandPad, opties) {
  const inhoud = await fs.readFile(bestandPad, 'utf8');
  const res = pasNahaduvannyaMutatieToe(inhoud, opties);
  if (!res.ok) return res;
  await fs.writeFile(bestandPad, res.tekst, 'utf8');
  return res;
}

const huidigBestand = fileURLToPath(import.meta.url);
const isHoofd =
  Boolean(process.argv[1]) &&
  path.basename(huidigBestand).startsWith('nahaduvannya-sync') &&
  path.resolve(process.argv[1]) === path.resolve(huidigBestand);

if (isHoofd) {
  const args = process.argv.slice(2);
  const padArg = args.find((a) => !a.startsWith('--'));
  const jsonUit = args.includes('--json');
  if (!padArg) {
    console.error('Gebruik: node scripts/nahaduvannya-sync.mjs <pad-naar-NAHADUVANNYA.md> [--json]');
    process.exit(2);
  }
  const abs = path.resolve(padArg);
  const doc = await leesNahaduvannyaBestand(abs);
  if (jsonUit) {
    console.log(
      JSON.stringify(
        {
          sha256: doc.sha256,
          actieve: doc.actieve,
          afgeronde: doc.afgeronde,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `NAHADUVANNYA.md OK (${doc.actieve.length} actief, ${doc.afgeronde.length} afgerond, sha256=${doc.sha256.slice(0, 12)})`,
    );
  }
}
