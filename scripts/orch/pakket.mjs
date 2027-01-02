// ORCH-001 етап 2 · Універсальні випуски: сумісний mijn-ruimte-<versie>.tar.gz (через deploy/uitrol/maak-voorstelpakket.sh, нічого не дублюємо)
// + єдиний пакет передачі mijn-ruimte-<versie>-<agent>-overdracht.zip: інсталяційний архів, SHA-256, метадані (ORCH-OVERDRACHT.json,
// UITROL-MANIFEST.json), звіт (RAPPORT.md), тести (TESTRESULTATEN.json), коміти (COMMITS.txt + commits.bundle), агенти (AGENTEN.json),
// підпис (.sig, якщо є). Приватні ключі власника сюди НІКОЛИ не потрапляють — підписує лише власник на своєму ПК.
// Universele releases: compatibele tar.gz + één overdrachtzip met alles wat de eigenaar en de installer nodig hebben.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { deelnemersUitBijdragen, manifestBijdragen } from './bijdragen.mjs';
import { bouwVerwijzingen, manifestVerwijzingen, VERWIJZINGEN_MAP } from './verwijzingen.mjs';
import { OVERDRACHT_ZIP, SHA40, TAR_NAAM, VERSIE, basisBestandTekst, controleerBasis, leesBasisBestand, maakRapport, overdrachtZipNaam, valideerOverdracht } from './kern.mjs';

const fout = (code, uk, nl, extra = {}) => ({ code, ernst: 'fout', uk, nl, ...extra });
const waarsch = (code, uk, nl, extra = {}) => ({ code, ernst: 'waarschuwing', uk, nl, ...extra });
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const gitIn = (cwd) => (...a) => { try { return execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { return null; } };
const versieNu = (nu) => nu.replace(/[-:]/g, '').replace(/^(\d{8})T(\d{6}).*$/, '$1-$2');

/** Kiest een bruikbare Python-uitvoerder zonder een bash-schilscript op Windows aan te roepen. */
function kiesPython() {
  const kandidaten = process.platform === 'win32'
    ? ['C:\\Python314\\python.exe', 'python', 'python3']
    : ['python3', 'python'];
  for (const py of kandidaten) {
    const r = spawnSync(py, ['--version'], { encoding: 'utf8' });
    if (r.status === 0) return py;
  }
  return null;
}

function knipUtf8Regels(tekst, grens = 7900) {
  const buf = Buffer.from(String(tekst || ''), 'utf8');
  if (buf.length <= grens) return buf.toString('utf8').replace(/\n+$/, '');
  const eind = buf.lastIndexOf(0x0a, grens);
  if (eind > 0) return buf.subarray(0, eind).toString('utf8') + '\n- …';
  let k = grens;
  while (k > 0 && (buf[k] & 0xc0) === 0x80) k -= 1;
  return buf.subarray(0, k).toString('utf8') + '\n- …';
}

function knipUtf8Staart(tekst, grens = 7900) {
  const regels = String(tekst || '').replace(/\n+$/, '').split('\n');
  let afgeknipt = regels.length > 60;
  let deel = regels.slice(-60);
  while (deel.length > 1 && Buffer.byteLength('…\n' + deel.join('\n'), 'utf8') > grens) {
    deel.shift();
    afgeknipt = true;
  }
  let sam = deel.join('\n');
  if (Buffer.byteLength(sam, 'utf8') > grens) {
    const buf = Buffer.from(sam, 'utf8');
    let k = grens - 4;
    while (k > 0 && (buf[k] & 0xc0) === 0x80) k -= 1;
    sam = buf.subarray(0, k).toString('utf8');
    afgeknipt = true;
  }
  return afgeknipt && sam ? `…\n${sam}` : sam;
}

/**
 * Zelfstandige Windows-/zonder-bash-bouwer die exact dezelfde tar.gz en .voorstel.json opbouwt als maak-voorstelpakket.sh,
 * zonder bash-fork (voorkomt 0xC0000142 onder Smart App Control / msys-2.0.dll op Windows).
 */
function bouwVoorstelPakketZonderBash({ wortel, werk, basisRef, versie, commit, env }) {
  const git = gitIn(wortel);
  if ((git('status', '--porcelain', '--untracked-files=no') ?? 'x') !== '') {
    return { zaken: [fout('PAKKET_BOUW_MISLUKT', 'maak-voorstelpakket: є незакомічені зміни (пакується лише HEAD)', 'maak-voorstelpakket: niet-gecommitte wijzigingen')] };
  }
  const py = kiesPython();
  if (!py) {
    return { zaken: [fout('PAKKET_BOUW_MISLUKT', 'maak-voorstelpakket: Python не знайдено для фільтрації tar.gz', 'maak-voorstelpakket: python niet gevonden')] };
  }

  let basisTekst = '';
  if (env.BASIS_VERSIE || env.BASIS_COMMIT) {
    basisTekst = `versie=${env.BASIS_VERSIE}\ncommit=${env.BASIS_COMMIT}`;
    const lockPad = join(wortel, 'orchestratie/regels.lock.json');
    if (existsSync(lockPad)) {
      const d = JSON.parse(readFileSync(lockPad, 'utf8'));
      basisTekst += `\nregelsVersie=${d.regelsVersie}\nregelsHash=${d.hash}`;
    }
  }
  const manifestJson = env.MANIFEST ? (() => {
    const d = JSON.parse(readFileSync(env.MANIFEST, 'utf8'));
    d.versie = versie;
    return JSON.stringify(d);
  })() : '';
  const archiefJson = env.ONTWIKKELARCHIEF_BESTAND
    ? JSON.stringify(JSON.parse(readFileSync(env.ONTWIKKELARCHIEF_BESTAND, 'utf8')))
    : '';
  const testJson = env.TESTRESULTATEN_BESTAND
    ? JSON.stringify(JSON.parse(readFileSync(env.TESTRESULTATEN_BESTAND, 'utf8')))
    : '';

  const virt = mkdtempSync(join(tmpdir(), 'orch-virt-'));
  try {
    const schrijf = (naam, tekst) => {
      const p = join(virt, naam);
      writeFileSync(p, tekst, 'utf8');
      return `--add-file=${p}`;
    };
    const addArgs = [
      schrijf('UITROL-VERSIE', versie),
      schrijf('BRON-COMMIT', commit),
      schrijf('AUTEUR', String(env.AUTEUR || '')),
      schrijf('AGENT', String(env.AGENT || '')),
      schrijf('SAMENVATTING', String(env.SAMENVATTING || '')),
    ];
    if (basisTekst) addArgs.push(schrijf('UITROL-BASIS', basisTekst));
    if (testJson) addArgs.push(schrijf('TESTRESULTATEN', testJson));
    if (manifestJson) addArgs.push(schrijf('UITROL-MANIFEST.json', manifestJson));
    if (archiefJson) addArgs.push(schrijf('ONTWIKKELARCHIEF.json', archiefJson));

    const rawTar = join(virt, 'raw.tar');
    execFileSync('git', ['-c', 'core.autocrlf=false', 'archive', '--format=tar', `--prefix=mijn-ruimte-${versie}/`, ...addArgs, '-o', rawTar, 'HEAD'], {
      cwd: wortel,
      maxBuffer: 256 * 1024 * 1024,
    });

    const doel = join(werk, `mijn-ruimte-${versie}.tar.gz`);
    const prefix = `mijn-ruimte-${versie}/`;
    const pyFilter = [
      'import io, json, os, re, sys, tarfile',
      'raw_path, out_path, prefix = sys.argv[1:4]',
      'MEDIA_RE = re.compile(r"\\.(png|jpg|jpeg|webp|gif|mp4|webm|zip)$", re.IGNORECASE)',
      'kaart_keep = set()',
      'kaart_pad = "docs/kaart/bestandskaart.json"',
      'kaart_data = None',
      'if os.path.isfile(kaart_pad):',
      '    with open(kaart_pad, encoding="utf-8") as kf:',
      '        kaart_data = json.load(kf)',
      'if isinstance(kaart_data, dict):',
      '    for item in kaart_data.get("bestanden") or []:',
      '        if isinstance(item, dict) and item.get("oud") != item.get("nieuw") and item.get("nieuw"):',
      '            kaart_keep.add(str(item["nieuw"]))',
      '    for item in kaart_data.get("toegevoegd") or []:',
      '        if isinstance(item, dict) and item.get("pad"):',
      '            kaart_keep.add(str(item["pad"]))',
      'def houd_lid(naam):',
      '    rel = naam[len(prefix):] if naam.startswith(prefix) else naam',
      '    rel = rel.lstrip("./").rstrip("/")',
      '    if not rel or rel in kaart_keep:',
      '        return True',
      '    if rel.startswith("docs/") or rel.startswith("tests/"):',
      '        if MEDIA_RE.search(rel):',
      '            return False',
      '        if rel.startswith("docs/") and rel.lower().endswith(".html"):',
      '            return False',
      '    return True',
      'geschreven = set()',
      'voorbeeld_mtime = 1735000000',
      'with tarfile.open(raw_path, "r:") as src, tarfile.open(out_path, "w:gz", compresslevel=6) as dst:',
      '    for info in src:',
      '        if not houd_lid(info.name):',
      '            continue',
      '        rel = info.name[len(prefix):] if info.name.startswith(prefix) else info.name',
      '        rel = rel.lstrip("./").rstrip("/")',
      '        if rel:',
      '            geschreven.add(rel)',
      '        if info.isfile():',
      '            voorbeeld_mtime = info.mtime',
      '            dst.addfile(info, src.extractfile(info))',
      '        else:',
      '            dst.addfile(info)',
      '    if "server/migreer.ts" in geschreven:',
      '        inhoud = b"// TAALKAART-001 overgangsstub voor oudere voorcontrole; wordt voor bouwen verwijderd.\\nexport {};\\n"',
      '        for oud_pad in ("server/migrate.ts", "scripts/build-server.mjs"):  # kaart:oud-toegestaan',
      '            if oud_pad not in geschreven:',
      '                ti = tarfile.TarInfo(prefix + oud_pad)',
      '                ti.type = tarfile.REGTYPE',
      '                ti.mode = 0o644',
      '                ti.uid = 0',
      '                ti.gid = 0',
      '                ti.uname = "root"',
      '                ti.gname = "root"',
      '                ti.mtime = voorbeeld_mtime or 1735000000',
      '                ti.size = len(inhoud)',
      '                dst.addfile(ti, io.BytesIO(inhoud))',
    ].join('\n');

    const pr = spawnSync(py, ['-c', pyFilter, rawTar, doel, prefix], { cwd: wortel, encoding: 'utf8' });
    if (pr.status !== 0) {
      return { zaken: [fout('PAKKET_BOUW_MISLUKT', `python tar filter: ${(pr.stderr || pr.stdout || '').trim().slice(0, 200)}`, 'python tar filter mislukt')] };
    }

    const bytes = statSync(doel).size;
    const sha = sha256(doel);
    let wijzigingen = '';
    let diff = '';
    if (git('rev-parse', '--verify', '-q', basisRef)) {
      wijzigingen = knipUtf8Regels(git('log', '--no-merges', '--format=- %h %s', `${basisRef}..HEAD`) || '');
      diff = knipUtf8Staart(git('diff', '--stat', `${basisRef}..HEAD`) || '');
    } else {
      wijzigingen = git('log', '-1', '--format=- %h %s') || '';
    }
    const voorstel = {
      version: versie,
      bytes,
      sha256: sha,
      commit,
      auteur: String(env.AUTEUR || ''),
      agent: String(env.AGENT || ''),
      samenvatting: String(env.SAMENVATTING || ''),
      changelog: wijzigingen,
      tests: {},
      diff_summary: diff,
    };
    writeFileSync(join(werk, `mijn-ruimte-${versie}.voorstel.json`), JSON.stringify(voorstel, null, 2), 'utf8');
    return null;
  } catch (e) {
    return { zaken: [fout('PAKKET_BOUW_MISLUKT', `zonder-bash pakket: ${String(e?.message || e).slice(0, 200)}`, 'pakket bouwen zonder bash mislukt')] };
  } finally {
    rmSync(virt, { recursive: true, force: true });
  }
}

/** Базова (встановлена) версія: факт установки (geinstalleerd.json) переважає над заявленою базою в beleid.json. */
export function basisVoorPakket(wortel, beleid) {
  const gp = join(wortel, beleid.geinstalleerd?.bestand ?? 'orchestratie/geinstalleerd.json');
  if (existsSync(gp)) { const g = JSON.parse(readFileSync(gp, 'utf8')); if (VERSIE.test(g.versie || '') && SHA40.test(g.bronCommit || '')) return { versie: g.versie, commit: g.bronCommit, bron: `geinstalleerd.json (${g.bron ?? 'onbekend'})` }; }
  return { versie: beleid.basis.versie, commit: beleid.basis.bronCommit, bron: `beleid.json (${beleid.basis.verificatie})` };
}


/** Типова адреса живого випуску сайту. Standaard-URL van de draaiende uitgave. */
export const LEVENDE_VERSIE_STANDAARD_URL = 'https://hub.tarasevych.com/api/version';

/** Розбирає відповідь GET /api/version ({ versie, commit }). */
export function parseLevendeVersie(ruw) {
  let data = ruw;
  if (typeof ruw === 'string') {
    try { data = JSON.parse(ruw); } catch { return { ok: false, reden: 'json' }; }
  }
  if (!data || typeof data !== 'object') return { ok: false, reden: 'vorm' };
  const versie = String(data.versie || '').trim();
  const commit = String(data.commit || data.releaseCommit || data.bronCommit || '').trim().toLowerCase();
  if (!VERSIE.test(versie)) return { ok: false, reden: 'versie', versie, commit };
  if (!SHA40.test(commit)) return { ok: false, reden: 'commit', versie, commit };
  return { ok: true, versie, commit };
}

/**
 * Звіряє заявлену основу пакета (UITROL-BASIS / geinstalleerd.json) із фактично встановленою на живому сайті.
 * Розбіжність — помилка: складати не можна, треба перенести зміни на живу основу.
 */
export function controleerLevendeBasis(basis, levend) {
  const z = [];
  if (!basis || !VERSIE.test(String(basis.versie || '')) || !SHA40.test(String(basis.commit || ''))) {
    return [fout('LEVENDE_BASIS_ONGELDIG', 'заявлена основа пакета неповна (потрібні versie=РРРРММДД-ГГХХСС і commit=<40 hex>)', 'opgegeven pakketbasis onvolledig (versie=JJJJMMDD-UUMMSS en commit=<40 hex>)')];
  }
  if (!levend || !levend.ok) {
    return [fout('LEVENDE_VERSIE_ONGELDIG',
      'відповідь живого /api/version недійсна — не можна складати пакет, не знаючи фактично встановленої версії. Перевірте https://hub.tarasevych.com/api/version',
      'antwoord van de live /api/version is ongeldig — niet bouwen zonder de echt geïnstalleerde versie. Controleer https://hub.tarasevych.com/api/version')];
  }
  const bV = String(basis.versie);
  const bC = String(basis.commit).toLowerCase();
  if (levend.versie !== bV || levend.commit !== bC) {
    z.push(fout('LEVENDE_BASIS_VERSCHILT',
      `Живий сайт (https://hub.tarasevych.com/api/version) має версію ${levend.versie} @ ${levend.commit}, а основа пакета / orchestratie/geinstalleerd.json — ${bV} @ ${bC}. Складати не можна: сервер відхилить пакет кодом BASIS_VEROUDERD або BASIS_COMMIT_VERSCHILT. Перенесіть зміни на фактично встановлену версію й складіть знову. Файл geinstalleerd.json оновлює встановлювач або власник після успішного встановлення (не агент); зафіксувати його можна через node scripts/orch.mjs staat-commit.`,
      `De live site (https://hub.tarasevych.com/api/version) draait ${levend.versie} @ ${levend.commit}, maar de pakketbasis / orchestratie/geinstalleerd.json is ${bV} @ ${bC}. Niet bouwen: de server weigert het pakket met BASIS_VEROUDERD of BASIS_COMMIT_VERSCHILT. Zet de wijzigingen over op de echt geïnstalleerde versie en bouw opnieuw. geinstalleerd.json wordt na een geslaagde installatie bijgewerkt door de installer of de eigenaar (niet door de agent); vastleggen kan met node scripts/orch.mjs staat-commit.`));
  }
  return z;
}

/** Синхронно читає живий /api/version. Пропуск: ORCH_SLA_LEVENDE_VERSIE_OVER=1 (модульні випробування). */
export function haalLevendeVersie(url = LEVENDE_VERSIE_STANDAARD_URL, { timeoutMs = 10000 } = {}) {
  if (process.env.ORCH_SLA_LEVENDE_VERSIE_OVER === '1') return { ok: false, overgeslagen: true };
  const doel = String(url || LEVENDE_VERSIE_STANDAARD_URL);
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const url = process.argv[1];
    const ms = Number(process.argv[2]) || 10000;
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ms);
    try {
      const res = await fetch(url, { signal: ac.signal, redirect: 'error', headers: { Accept: 'application/json' } });
      const txt = await res.text();
      if (!res.ok) { console.error('HTTP_' + res.status); process.exit(2); }
      process.stdout.write(txt);
    } catch (e) {
      const naam = e && e.name ? String(e.name) : '';
      console.error(naam === 'TimeoutError' || naam === 'AbortError' ? 'TIMEOUT' : String((e && e.message) || e));
      process.exit(2);
    } finally { clearTimeout(t); }
  `, doel, String(timeoutMs)], { encoding: 'utf8', timeout: timeoutMs + 3000 });
  if (r.status !== 0) {
    const err = `${r.stderr || r.error?.message || ''}`.trim().slice(0, 200);
    return { ok: false, overgeslagen: false, reden: err || 'onbereikbaar' };
  }
  return parseLevendeVersie(r.stdout || '');
}

/**
 * Варіант 1А (B-038): єдине авторитетне джерело встановленої версії — живий `https://hub.tarasevych.com/api/version`.
 * Якщо живий сервер доступний, саме його `{ versie, commit }` іде в `UITROL-BASIS`; відставання локального
 * `orchestratie/geinstalleerd.json` лишається лише інформаційним попередженням (`GEINSTALLEERD_BESTAND_ACHTER`), а не блокуванням.
 * Зберігаємо також `controleerLevendeBasis` для суворої звірки `--strikt-bestand` і сумісності тестів.
 */
export function bepaalActueleBasis(lokaleBasis, levend, { url = LEVENDE_VERSIE_STANDAARD_URL, verplicht = true } = {}) {
  const z = [];
  if (levend?.overgeslagen) return { basis: lokaleBasis, zaken: z };
  if (!levend || !levend.ok) {
    const code = 'LEVENDE_VERSIE_ONBEREIKBAAR';
    const uk = `не вдалося прочитати живий ${url} (${levend?.reden || 'невідома причина'}). Складати пакет без звірення з фактично встановленою версією не можна — інакше сервер може відхилити його кодом BASIS_VEROUDERD. Перевірте ${url} або повторіть node scripts/orch.mjs levende-basis`;
    const nl = `live ${url} kon niet worden gelezen (${levend?.reden || 'onbekende reden'}). Niet bouwen zonder toetsing aan de echt geïnstalleerde versie — anders weigert de server met BASIS_VEROUDERD. Controleer ${url} of herhaal node scripts/orch.mjs levende-basis`;
    z.push(verplicht ? fout(code, uk, nl) : waarsch(code, uk, nl));
    return { basis: lokaleBasis, zaken: z };
  }
  const actueel = { versie: levend.versie, commit: levend.commit, bron: `levende-site (${url})` };
  const lV = String(lokaleBasis?.versie || '');
  const lC = String(lokaleBasis?.commit || '').toLowerCase();
  if (lV !== levend.versie || lC !== levend.commit) {
    z.push(waarsch('GEINSTALLEERD_BESTAND_ACHTER',
      `Авторитетну основу взято з живого сайту ${url} (${levend.versie} @ ${levend.commit.slice(0, 12)}); локальний резерв orchestratie/geinstalleerd.json відстає (${lV || '—'} @ ${lC ? lC.slice(0, 12) : '—'}) і не блокує збирання.`,
      `Gezaghebbende basis opgehaald van de live site ${url} (${levend.versie} @ ${levend.commit.slice(0, 12)}); lokaal reservebestand orchestratie/geinstalleerd.json loopt achter (${lV || '—'} @ ${lC ? lC.slice(0, 12) : '—'}) en blokkeert het bouwen niet.`));
  }
  return { basis: actueel, zaken: z };
}

/** Повна перевірка живої основи для складання або публікації. */
export function toetsLevendeBasisVoorPakket(basis, { url, verplicht = true } = {}) {
  if (process.env.ORCH_SLA_LEVENDE_VERSIE_OVER === '1') return [];
  const levend = haalLevendeVersie(url);
  if (levend.overgeslagen) return [];
  if (!levend.ok) {
    if (!verplicht) {
      return [waarsch('LEVENDE_VERSIE_ONBEREIKBAAR',
        `живий /api/version не прочитано (${levend.reden || 'невідома причина'}). Перед публікацією повторіть перевірку: node scripts/orch.mjs levende-basis`,
        `live /api/version niet gelezen (${levend.reden || 'onbekende reden'}). Voor publicatie opnieuw: node scripts/orch.mjs levende-basis`)];
    }
    return [fout('LEVENDE_VERSIE_ONBEREIKBAAR',
      `не вдалося прочитати живий /api/version (${levend.reden || 'невідома причина'}). Складати пакет без звірення з фактично встановленою версією не можна — інакше сервер може відхилити його кодом BASIS_VEROUDERD. Перевірте доступ до https://hub.tarasevych.com/api/version або повторіть node scripts/orch.mjs levende-basis`,
      `live /api/version kon niet worden gelezen (${levend.reden || 'onbekende reden'}). Niet bouwen zonder toetsing aan de echt geïnstalleerde versie — anders weigert de server met BASIS_VEROUDERD. Controleer https://hub.tarasevych.com/api/version of herhaal node scripts/orch.mjs levende-basis`)];
  }
  return controleerLevendeBasis(basis, levend);
}

const GENERIEKE_AUTEUR = /^(власник|eigenaar|owner|admin|administrator|адміністратор|user|користувач|gebruiker|автор|auteur|author|невідомо|onbekend|unknown)$/i;
const ALLEEN_FAMILIE = /^(claude|grok|gpt|gemini|cursor|copilot|autoclaw|openclaw|zhipu|llama|mistral|ai|llm|onbekend|unknown|невідомо)$/i;
const ROLLEN_MANIFEST = ['ontwikkeling', 'controle', 'testen', 'verpakken', 'auteur'];
const MANIFEST_STRIKT_VANAF = '20261106-000000';
const mStr = (x, max = 4000) => (typeof x === 'string' ? x.replace(/\0/g, '').trim().slice(0, max) : '');
const mLijst = (x) => (Array.isArray(x) ? x.map((y) => mStr(y, 1000)).filter(Boolean).slice(0, 60) : []);

/** Перевіряє UITROL-MANIFEST.json за тими самими правилами, що й shared/uitrol-manifest.ts (valideerManifest), до збирання та під час pakket-controleer. */
export function controleerUitrolManifestVorm(ruw, versie) {
  const z = [];
  let j = ruw;
  if (typeof ruw === 'string') {
    try { j = JSON.parse(ruw); } catch {
      return [fout('MANIFEST_ONGELDIG', 'UITROL-MANIFEST.json не є дійсним JSON', 'UITROL-MANIFEST.json is geen geldige JSON')];
    }
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) {
    return [fout('MANIFEST_ONGELDIG', 'UITROL-MANIFEST.json має бути JSON-об’єктом', 'UITROL-MANIFEST.json moet een JSON-object zijn')];
  }
  const mf = (veld, uk, nl) => z.push(fout('MANIFEST_ONGELDIG', `UITROL-MANIFEST.${veld}: ${uk}`, `UITROL-MANIFEST.${veld}: ${nl}`));
  if (j.schema !== 1) mf('schema', 'має бути 1', 'moet 1 zijn');
  if (mStr(j.versie) !== versie) mf('versie', `має дорівнювати ${versie || '—'}`, `moet gelijk zijn aan ${versie || '—'}`);
  const strikt = VERSIE.test(versie) && versie >= MANIFEST_STRIKT_VANAF;
  const aangemaakt = mStr(j.aangemaakt, 40);
  if (!aangemaakt || Number.isNaN(Date.parse(aangemaakt))) mf('aangemaakt', 'очікується дата ISO 8601', 'ISO 8601-datum verwacht');
  const herkomst = mStr(j.herkomst, 500);
  if (herkomst.length < 5) mf('herkomst', 'мінімум 5 символів (репозиторій/гілка/база)', 'minstens 5 tekens (repo/branch/basis)');
  const mAuteur = mStr(j.auteur, 200);
  if (mAuteur.length < 3) mf('auteur', 'ім’я автора випуску (мінімум 3 символи)', 'naam van de auteur (minstens 3 tekens)');
  else if (strikt && GENERIEKE_AUTEUR.test(mAuteur)) mf('auteur', 'загальний псевдонім заборонено — вкажіть справжнє ім’я або адресу облікового запису', 'alias verboden — geef een echte naam of e-mailadres');
  if (typeof j.zonderAi !== 'boolean') mf('zonderAi', 'вкажіть булеве значення true або false', 'geef boolean true of false op');
  const ruweD = Array.isArray(j.deelnemers) ? j.deelnemers.slice(0, 30) : [];
  if (!Array.isArray(j.deelnemers) || !ruweD.length) mf('deelnemers', 'потрібен непорожній список учасників', 'niet-lege lijst deelnemers vereist');
  let aiAantal = 0;
  let mensMetOntw = false;
  ruweD.forEach((d, i) => {
    const p = `deelnemers[${i}]`;
    const soort = d?.soort === 'ai' ? 'ai' : d?.soort === 'mens' ? 'mens' : null;
    if (!soort) mf(`${p}.soort`, 'має бути «ai» або «mens»', 'moet «ai» of «mens» zijn');
    const naam = mStr(d?.naam, 80);
    if (!naam) mf(`${p}.naam`, 'відсутнє ім’я учасника', 'naam ontbreekt');
    else if (strikt && soort === 'mens' && GENERIEKE_AUTEUR.test(naam)) mf(`${p}.naam`, `псевдонім «${naam}» заборонено`, `alias «${naam}» is verboden`);
    const rollen = (Array.isArray(d?.rollen) ? d.rollen : []).filter((r) => ROLLEN_MANIFEST.includes(r));
    if (!rollen.length) mf(`${p}.rollen`, `потрібна хоча б одна роль із ${ROLLEN_MANIFEST.join(', ')}`, `minstens één rol uit ${ROLLEN_MANIFEST.join(', ')} vereist`);
    if (soort === 'mens' && rollen.includes('ontwikkeling')) mensMetOntw = true;
    if (soort === 'ai') {
      aiAantal += 1;
      const plat = mStr(d?.platform, 80);
      const tl = mStr(d?.tool, 80);
      if (!plat || (strikt && /^(onbekend|unknown|невідомо)$/i.test(plat))) mf(`${p}.platform`, 'вкажіть платформу агента', 'geef het platform van de agent');
      if (!tl || (strikt && /^(onbekend|unknown|невідомо)$/i.test(tl))) mf(`${p}.tool`, 'вкажіть інструмент агента', 'geef de tool van de agent');
      const md = d?.model ?? {};
      const mid = mStr(md.id, 120) || null;
      if (strikt) {
        if (md.bron !== 'omgeving' && md.bron !== 'auteur') mf(`${p}.model.bron`, 'вкажіть «omgeving» або «auteur»', 'geef «omgeving» of «auteur»');
        if (!mid || ALLEEN_FAMILIE.test(mid)) mf(`${p}.model.id`, 'вкажіть конкретну модель ШІ', 'geef een concrete model-id');
      }
    }
  });
  if (j.zonderAi === true && aiAantal > 0) mf('zonderAi', 'zonderAi=true, але є ШІ-агенти', 'zonderAi=true, maar AI-agenten aanwezig');
  if (j.zonderAi === false && aiAantal === 0 && ruweD.length > 0) mf('zonderAi', 'немає жодного ШІ-агента — вкажіть deelnemer або "zonderAi": true', 'geen AI-agent — voeg AI-deelnemer toe of zet "zonderAi": true');
  if (j.zonderAi === true && !mensMetOntw) mf('deelnemers', 'для випуску без ШІ потрібна людина з роллю «ontwikkeling»', 'mens met rol «ontwikkeling» vereist bij zonderAi=true');
  const beschrijving = {};
  for (const t of ['uk', 'nl']) {
    const b = j.beschrijving?.[t];
    const be = {
      titel: mStr(b?.titel, 200),
      samenvatting: mStr(b?.samenvatting, 4000),
      wijzigingen: mLijst(b?.wijzigingen),
      fixes: mLijst(b?.fixes),
      beperkingen: mLijst(b?.beperkingen),
    };
    if (be.titel.length < 3) mf(`beschrijving.${t}.titel`, `заголовок випуску (${t}) має бути ≥ 3 символи`, `titel (${t}) moet minstens 3 tekens zijn`);
    if (be.samenvatting.length < 20) mf(`beschrijving.${t}.samenvatting`, `підсумок (${t}) має бути ≥ 20 символів`, `samenvatting (${t}) moet minstens 20 tekens zijn`);
    if (t === 'uk' && be.samenvatting && !/[\u0400-\u04FF]/.test(be.samenvatting)) mf('beschrijving.uk.samenvatting', 'український підсумок має містити кирилицю', 'Oekraïense samenvatting moet Cyrillisch bevatten');
    beschrijving[t] = be;
  }
  const lenKey = (t) => [beschrijving[t].wijzigingen.length, beschrijving[t].fixes.length, beschrijving[t].beperkingen.length].join('/');
  if (lenKey('uk') !== lenKey('nl')) mf('beschrijving', `переліки uk і nl мають збігатися за кількістю пунктів (${lenKey('uk')} vs ${lenKey('nl')})`, `lijsten uk en nl moeten even lang zijn (${lenKey('uk')} vs ${lenKey('nl')})`);
  return z;
}
// TRACE-001: dezelfde takvorm als de site en de rootcontrole; integratie is geen taak-tak.
const ONTWIKKEL_TAK = /^(functie|herstel|controle|feature|fix|audit|release)\/[a-z0-9]+(?:-[a-z0-9]+)*-\d{8}-\d{6}$/;

function bepaalAuteur(opgegeven, git) {
  const ruw = String(opgegeven ?? '').trim();
  if (ruw && !GENERIEKE_AUTEUR.test(ruw)) return ruw;
  const envNaam = String(process.env.MR_EIGENAAR_NAAM ?? '').trim();
  const envEmail = String(process.env.MR_CONTACT_EMAIL ?? '').trim();
  if (envNaam && envEmail) return `${envNaam} (${envEmail})`;
  const gitNaam = (git('config', 'user.name') || '').trim();
  let gitEmail = (git('config', 'user.email') || '').trim();
  if (gitEmail.endsWith('@users.noreply.github.com')) gitEmail = envEmail;
  if (gitNaam && gitEmail && !GENERIEKE_AUTEUR.test(gitNaam)) return `${gitNaam} (${gitEmail})`;
  if (gitNaam && !GENERIEKE_AUTEUR.test(gitNaam)) return gitNaam;
  if (gitEmail && !GENERIEKE_AUTEUR.test(gitEmail)) return gitEmail;
  return ruw;
}

/**
 * Збирає tar.gz (через maak-voorstelpakket.sh) і пакет передачі. opties: { wortel, beleid, lock, taakId, auteur, agent?, versie?, uit, samenvatting?,
 * manifestPad?, testresultatenPad?, sigPad?, agentPlatform?, agentTool?, model?, nietGedaan?, nu? }. Повертає { zaken, zipPad, ... } — zaken з ernst fout = не зібрано.
 */
/**
 * VLAG-001 (B-027, 22.11.2026) · ПЕРЕВІРЕНО 22.11.2026: tests/eenheid/vlag-001-pakket.test.ts (10/10), усі тести orch (412/412), справжня міграція 0302 проходить без зауважень. Виконавець: Claude Opus 5.5 (High) через Google Antigravity.
 * Без прапорця — не випускається: пакет, що змінює поведінку, мусить оголосити в UITROL-MANIFEST.json поле functievlaggen
 * ([{ sleutel, migratie }]) — кожен прапорець додається міграцією типово ВИМКНЕНИМ (aan=false, standaard=false), — або
 * вузький виняток zonderVlag { reden: beveiliging|herstel|documentatie|vlag-opruiming, toelichting }.
 * Чиста функція: { beleid, manifest, paden (змінені файли), lees(pad) → вміст|null, versie } → zaken.
 */
export const VLAG_SLEUTEL = /^[a-z0-9][a-z0-9-]{2,79}$/;
export function controleerFunctievlaggen({ beleid, manifest, paden, lees, versie, nu, migraties }) {
  const z = []; const b = beleid?.functievlaggen;
  if (!b?.verplicht) return z;
  // Лише для нових пакетів: старі випуски й тестові зразки не змінюються.
  if (versie && versie < (b.vanafVersie || '20261123-000000')) return z;
  const gedrag = (b.gedragsPaden ?? ['src/', 'backend/', 'shared/', 'public/', 'deploy/']);
  const zonder = (b.uitgezonderdePaden ?? ['tests/', 'docs/']);
  const gedragPaden = (paden ?? []).filter((p) => gedrag.some((g) => p.startsWith(g)) && !zonder.some((u) => p.startsWith(u)) && !/\.md$/i.test(p));
  if (!gedragPaden.length) return z;

  // VLAG_OPRUIMEN: незаборонне попередження для прапорців, що перебувають в архіві понад opruimenNaDagen (30 днів) і досі згадуються у змінених файлах коду.
  const opruimenDagen = Number(b.opruimenNaDagen) > 0 ? Number(b.opruimenNaDagen) : 30;
  const opruimenMs = opruimenDagen * 24 * 3600_000;
  const nuMs = (() => {
    if (nu && !Number.isNaN(Date.parse(nu))) return Date.parse(nu);
    const vm = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(String(versie || ''));
    if (vm) return Date.UTC(Number(vm[1]), Number(vm[2]) - 1, Number(vm[3]), Number(vm[4]), Number(vm[5]), Number(vm[6]));
    return Date.now();
  })();
  const archiefDatums = new Map();
  const neemDatum = (sl, ruw) => {
    if (!VLAG_SLEUTEL.test(String(sl || ''))) return;
    const ts = Date.parse(String(ruw || ''));
    if (!Number.isFinite(ts)) return;
    const al = archiefDatums.get(sl);
    if (al === undefined || ts < al) archiefDatums.set(sl, ts);
  };
  for (const lijst of [manifest?.functievlaggen, manifest?.archiefVlaggen, manifest?.verouderdeVlaggen]) {
    if (!Array.isArray(lijst)) continue;
    for (const item of lijst) neemDatum(item?.sleutel, item?.gearchiveerdOp ?? item?.gearchiveerd_op ?? item?.sinds);
  }
  const migPaden = new Set([
    ...(paden ?? []).filter((p) => /^migrations\/.*\.sql$/i.test(p)),
    ...((Array.isArray(manifest?.functievlaggen) ? manifest.functievlaggen : []).map((v) => v?.migratie ? `migrations/${String(v.migratie).replace(/^migrations\//, '')}` : '').filter(Boolean)),
    ...(migraties ?? []),
  ]);
  for (const mp of migPaden) {
    const sql = lees(mp);
    if (!sql || !/gearchiveerd_op/i.test(sql)) continue;
    for (const m of sql.matchAll(/UPDATE\s+app\.feature_flags\s+SET[\s\S]*?gearchiveerd_op\s*=\s*'([^']+)'[\s\S]*?WHERE\s+sleutel\s*=\s*'([a-z0-9-]+)'/gi)) {
      neemDatum(m[2], m[1]);
    }
    for (const m of sql.matchAll(/INSERT\s+INTO\s+app\.feature_flags\s*\([^)]*gearchiveerd_op[^)]*\)\s*VALUES\s*\(\s*'([a-z0-9-]+)'[\s\S]*?'(\d{4}-\d{2}-\d{2}[^']*)'\s*\)/gi)) {
      neemDatum(m[1], m[2]);
    }
  }
  for (const [sl, ts] of archiefDatums) {
    if (nuMs - ts >= opruimenMs && gedragPaden.some((p) => (lees(p) || '').includes(sl))) {
      const dagen = Math.floor((nuMs - ts) / (24 * 3600_000));
      z.push(waarsch('VLAG_OPRUIMEN',
        `прапорець ${sl} перебуває в архіві понад ${opruimenDagen} дн. (${dagen} дн.), але досі згадується у змінених файлах коду — переведіть перевірену можливість у постійний стан`,
        `vlag ${sl} staat al meer dan ${opruimenDagen} dagen (${dagen} d.) in het archief maar komt nog voor in gewijzigde codebestanden — zet om naar vaste code`));
    }
  }

  const vlaggen = Array.isArray(manifest?.functievlaggen) ? manifest.functievlaggen : [];
  const uitz = manifest?.zonderVlag;
  if (!vlaggen.length) {
    const redenen = b.toegestaneRedenen ?? ['beveiliging', 'herstel', 'documentatie', 'vlag-opruiming'];
    if (uitz && redenen.includes(uitz.reden) && String(uitz.toelichting || '').trim().length >= 10) {
      z.push(waarsch('VLAG_UITZONDERING', `пакет без прапорця за винятком «${uitz.reden}»: ${String(uitz.toelichting).trim().slice(0, 200)}`, `pakket zonder vlag met uitzondering «${uitz.reden}»`));
      return z;
    }
    z.push(fout('VLAG_ONTBREEKT',
      `пакет змінює поведінку (${gedragPaden.length} файлів, напр. ${gedragPaden.slice(0, 3).join(', ')}), але в UITROL-MANIFEST.json немає functievlaggen — додайте прапорець, типово вимкнений, міграцією (VLAG-001) або вузький виняток zonderVlag { reden: ${redenen.join('|')}, toelichting }`,
      `pakket wijzigt gedrag maar UITROL-MANIFEST.json heeft geen functievlaggen — voeg een vlag (standaard uit) toe via een migratie (VLAG-001) of een smalle zonderVlag-uitzondering`));
    return z;
  }
  for (const v of vlaggen) {
    const sleutel = String(v?.sleutel || '');
    if (!VLAG_SLEUTEL.test(sleutel)) { z.push(fout('VLAG_SLEUTEL_ONGELDIG', `прапорець «${sleutel}»: лише малі латинські літери, цифри й дефіс`, `vlag «${sleutel}»: alleen kleine letters, cijfers en koppelteken`)); continue; }
    const mig = String(v?.migratie || '').replace(/^migrations\//, '');
    const inhoud = mig ? lees(`migrations/${mig}`) : null;
    if (!inhoud) { z.push(fout('VLAG_ZONDER_MIGRATIE', `прапорець ${sleutel}: міграцію «${mig || '—'}» не знайдено в migrations/`, `vlag ${sleutel}: migratie «${mig || '—'}» niet gevonden`)); continue; }
    const i = inhoud.indexOf(`'${sleutel}'`);
    if (!/INSERT\s+INTO\s+app\.feature_flags/i.test(inhoud) || i < 0) { z.push(fout('VLAG_ZONDER_MIGRATIE', `прапорець ${sleutel}: міграція ${mig} не додає його до app.feature_flags`, `vlag ${sleutel}: migratie ${mig} voegt hem niet toe`)); continue; }
    // Після назви прапорця в тому самому VALUES (…) мають стояти aan=false, standaard=false.
    const rest = inhoud.slice(i, i + 2000);
    const kinec = rest.search(/\)\s*(ON\s+CONFLICT|;|,\s*\()/i);
    const waarden = kinec > 0 ? rest.slice(0, kinec) : rest;
    if (!/false\s*,\s*false\s*$/i.test(waarden.replace(/--[^\n]*/g, '').trim())) z.push(fout('VLAG_STANDAARD_AAN', `прапорець ${sleutel}: у міграції ${mig} він має бути типово вимкнений (aan=false, standaard=false), щоб з'явитися у вкладці «Активні»`, `vlag ${sleutel}: moet standaard uit staan (aan=false, standaard=false)`));
    if (!/ON\s+CONFLICT\s*\(\s*sleutel\s*\)\s*DO\s+NOTHING/i.test(rest)) z.push(waarsch('VLAG_CONFLICT', `прапорець ${sleutel}: додайте ON CONFLICT (sleutel) DO NOTHING, щоб не перезаписати вибір власника`, `vlag ${sleutel}: voeg ON CONFLICT (sleutel) DO NOTHING toe`));
    if (!gedragPaden.some((p) => (lees(p) || '').includes(sleutel))) z.push(waarsch('VLAG_NIET_GEBRUIKT', `прапорець ${sleutel} не згадується в жодному зміненому файлі коду — чи справді нововведення за ним?`, `vlag ${sleutel} komt in geen gewijzigd codebestand voor`));
  }
  return z;
}

export function maakOverdrachtPakket(o) {
  const nu = o.nu ?? new Date().toISOString(); const z = []; const git = gitIn(o.wortel);
  const taakPad = join(o.wortel, 'orchestratie/taken', `${o.taakId}.json`);
  if (!existsSync(taakPad)) return { zaken: [fout('TAAK_ONBEKEND', `задача ${o.taakId} не зареєстрована (orchestratie/taken)`, `taak ${o.taakId} niet geregistreerd`)] };
  const taak = JSON.parse(readFileSync(taakPad, 'utf8'));
  const agent = o.agent ?? taak.agent;
  const auteur = bepaalAuteur(o.auteur, git);
  if (!auteur || auteur.length < 3) return { zaken: [fout('GEEN_AUTEUR', 'вкажіть --auteur (справжнє імʼя або ел. пошту облікового запису власника, ≥ 3 символи)', 'geef --auteur (echte naam of e-mailadres van het eigenaarsaccount, ≥ 3 tekens)')] };
  if (GENERIEKE_AUTEUR.test(auteur)) return { zaken: [fout('AUTEUR_ONGELDIG', `псевдоніми на кшталт «${auteur}» заборонені — має вказуватися справжнє імʼя або ел. пошта облікового запису`, `aliassen zoals «${auteur}» zijn verboden — geef de echte naam of het e-mailadres van het account`)] };
  if ((git('status', '--porcelain', '--untracked-files=no') ?? 'x') !== '') return { zaken: [fout('NIET_GECOMMIT', 'є незакомічені зміни — пакет збирається лише з HEAD', 'niet-gecommitte wijzigingen — alleen HEAD wordt verpakt')] };
  const head = git('rev-parse', 'HEAD'); const tak = git('branch', '--show-current') || taak.tak;
  const versie = o.versie ?? versieNu(nu);
  if (!VERSIE.test(versie)) return { zaken: [fout('VERSIE_ONGELDIG', `версія ${versie}: РРРРММДД-ГГХХСС`, `versie ${versie}: JJJJMMDD-UUMMSS`)] };
  if (versie >= '20261103-211555' && !ONTWIKKEL_TAK.test(tak)) {
    return { zaken: [fout('ONTWIKKELARCHIEF_TAK_ONGELDIG',
      `гілка ${tak} не є гілкою завдання TRACE-001 — створіть гілку functie/herstel/controle (або давню feature/fix/audit/release) від потрібної фіксації змін`,
      `tak ${tak} is geen geldige TRACE-001-taaktak — maak een functie/herstel/controle-tak (of de oude feature/fix/audit/release) vanaf de juiste commit`)] };
  }
  // Дві бази, свідомо різні: (1) ВСТАНОВЛЕНА (geinstalleerd.json/beleid.basis) → UITROL-BASIS у tar — її звіряє root-інсталятор;
  // (2) база ГІЛКИ задачі (taak.basisCommit — від чого агент відгалузився) → basisCommit в ORCH-OVERDRACHT — від неї inleveren відтворює
  // зміни й рахує коміти/файли. Twee bases: geïnstalleerde (voor de installer) en de basis van de taak-tak (voor inleveren).
  const takBasis = String(taak.basisCommit || '');
  if (!SHA40.test(takBasis)) return { zaken: [fout('TAAK_BASIS', `задача ${o.taakId}: basisCommit не є повним SHA`, `taak ${o.taakId}: basisCommit is geen volledige SHA`)] };
  if (git('merge-base', '--is-ancestor', takBasis, head) === null) return { zaken: [fout('BASIS_NIET_IN_HEAD', `база гілки ${takBasis.slice(0, 12)} (taak.basisCommit) не є предком HEAD — роботу зроблено не від заявленої бази`, `basis van de tak ${takBasis.slice(0, 12)} is geen voorouder van HEAD`)] };
  const lokaleBasis = basisVoorPakket(o.wortel, o.beleid);
  const url = o.beleid?.geinstalleerd?.levendeUrl || LEVENDE_VERSIE_STANDAARD_URL;
  const levend = (o.slaLevendeVersieOver || process.env.ORCH_SLA_LEVENDE_VERSIE_OVER === '1')
    ? { ok: false, overgeslagen: true }
    : haalLevendeVersie(url);
  const actueel = bepaalActueleBasis(lokaleBasis, levend, { url, verplicht: true });
  if (actueel.zaken.some((x) => x.ernst === 'fout')) return { zaken: actueel.zaken };
  z.push(...actueel.zaken);
  const basis = actueel.basis;
  let basisBekend = true;
  if (git('cat-file', '-e', `${basis.commit}^{commit}`) === null) {
    basisBekend = false;
    z.push(waarsch('BASIS_ONBEKEND', `встановлений commit ${basis.commit.slice(0, 12)} невідомий локально — підсумок «від установки» не пораховано`, `geïnstalleerde commit ${basis.commit.slice(0, 12)} lokaal onbekend — geen samenvatting sinds de installatie`));
  } else if (git('merge-base', '--is-ancestor', basis.commit, head) === null && basis.commit !== o.beleid.basis.bronCommit && git('merge-base', '--is-ancestor', o.beleid.basis.bronCommit, head) !== null) {
    basisBekend = false;
    z.push(waarsch('BASIS_ONBEKEND', `встановлений commit ${basis.commit.slice(0, 12)} з до-рерайтної історії (канонічна база ${o.beleid.basis.bronCommit.slice(0, 12)} у HEAD)`, `geïnstalleerde commit ${basis.commit.slice(0, 12)} uit herschreven geschiedenis (canonieke basis ${o.beleid.basis.bronCommit.slice(0, 12)} in HEAD)`));
  }
  if (basisBekend && git('merge-base', '--is-ancestor', basis.commit, head) === null) return { zaken: [fout('INSTALLATIE_NIET_IN_HEAD', `встановлена база ${basis.commit.slice(0, 12)} не є предком HEAD — пакет ставив би код, що не містить установленого; спершу rebase на voornaamst`, `geïnstalleerde basis ${basis.commit.slice(0, 12)} is geen voorouder van HEAD — eerst rebase`)] };
  if (versie <= basis.versie) return { zaken: [fout('NIET_NIEUWER', `версія ${versie} не новіша за встановлену ${basis.versie}`, `versie ${versie} is niet nieuwer dan de geïnstalleerde ${basis.versie}`)] };
  const sam = o.samenvatting ?? { uk: taak.omschrijving ?? '', nl: taak.omschrijving ?? '' };
  if (!sam.uk || sam.uk.trim().length < 20) return { zaken: [fout('SAMENVATTING_TE_KORT', 'підсумок (uk) має бути ≥ 20 символів — --samenvatting або omschrijving задачі', 'samenvatting (uk) ≥ 20 tekens — --samenvatting of omschrijving van de taak')] };

  const werk = mkdtempSync(join(tmpdir(), 'orch-pakket-'));
  try {
    const env = { ...process.env, AUTEUR: auteur, AGENT: agent, SAMENVATTING: sam.uk, BASIS_VERSIE: basis.versie, BASIS_COMMIT: basis.commit, UITROL_VERSIE_OVERRIDE: versie };
    // TRACE-001: log is inhoud van HEAD. Een werkmapbestand dat niet gecommit is telt niet.
    if (versie >= '20261103-211555') {
      const pad = `orchestratie/ontwikkelarchieven/${o.taakId}.json`;
      let bytes;
      try { bytes = execFileSync('git', ['show', `HEAD:${pad}`], {cwd:o.wortel, maxBuffer:256_000}); }
      catch { return { zaken: [fout('GEEN_ONTWIKKELARCHIEF',
        `Комічений журнал ${pad} не знайдено — пакет не можна створити`,
        `Gecommit dossier ${pad} ontbreekt — pakket kan niet gebouwd worden`)] }; }
      if (bytes.length > 256_000) return { zaken: [fout('ONTWIKKELARCHIEF_ONGELDIG','журнал завеликий','ontwikkeldossier te groot')] };
      let dossier;
      try { dossier=JSON.parse(bytes.toString('utf8')); } catch { return { zaken: [fout('ONTWIKKELARCHIEF_ONGELDIG','неправильний JSON журналу','ongeldige JSON van dossier')] }; }
      if (dossier?.schema !== 1 || dossier?.taakId !== o.taakId ||
          typeof dossier?.opdracht !== 'string' || dossier.opdracht.trim().length < 40 ||
          dossier?.privacy?.geheimenUitgesloten !== true ||
          !['tijdlijn','keuzes','wijzigingen','controles','bronnen','beperkingen'].every((k)=>Array.isArray(dossier[k]) && dossier[k].length)) {
        return { zaken: [fout('ONTWIKKELARCHIEF_ONGELDIG','журнал без обов’язкових розділів','dossier mist verplichte rubrieken')] };
      }
      // SEC-PAKKET-001: пояснення автора до ризикованих змін (risicoUitleg). Формат перевіряється вже тут, щоб пакет не зібрався даремно;
      // чи пояснено КОЖНУ ризиковану зміну, вирішує перевірка пакета на сервері (порівняння зі встановленою версією).
      // Uitleg per risicovolle wijziging: vorm hier al controleren; volledigheid beslist de voorcontrole op de server.
      if (dossier.risicoUitleg !== undefined) {
        const r = dossier.risicoUitleg;
        const goed = Array.isArray(r) && r.length <= 200 && r.every((e) => e && typeof e.pad === 'string' && e.pad.trim() && e.pad.length <= 300 &&
          typeof e.uk === 'string' && e.uk.trim().length >= 20 && e.uk.trim().length <= 1200 &&
          (e.nl === undefined || (typeof e.nl === 'string' && e.nl.trim().length >= 20 && e.nl.trim().length <= 1200))) &&
          new Set(r.map((e) => e.pad.trim())).size === r.length;
        if (!goed) return { zaken: [fout('ONTWIKKELARCHIEF_ONGELDIG','поле risicoUitleg у журналі має неправильний формат','veld risicoUitleg in het dossier heeft een onjuiste vorm')] };
      }
      const ref = { schema:1, taakId:o.taakId, repo:'Tarasevych/hub', tak, commit:head, pad,
        sha256:createHash('sha256').update(bytes).digest('hex'),
        url:`https://github.com/Tarasevych/hub/blob/${head}/${pad}`,
        release:`https://github.com/Tarasevych/hub/releases/tag/${versie}`,
        pakket:`mijn-ruimte-${versie}.tar.gz` };
      const refPad=join(werk,'ONTWIKKELARCHIEF.json');
      writeFileSync(refPad,JSON.stringify(ref,null,2)+'\n');
      env.ONTWIKKELARCHIEF_BESTAND=refPad;
    }
    // BIJDRAGE-001: облік авторства з усіх задач випуску (записи, додані від установленої бази) → BIJDRAGEN.json у пакеті передачі
    // і поле bijdragen + доповнені deelnemers у UITROL-MANIFEST.json, щоб сторінка оновлень показувала, хто що зробив.
    const bijdrageBasis = basisBekend ? basis.commit : takBasis;
    const bijdragePaden = (git('diff', '--name-only', '--diff-filter=A', `${bijdrageBasis}..${head}`, '--', 'orchestratie/bijdragen') || '').split('\n').filter((x) => x.endsWith('.json'));
    const bijdragen = bijdragePaden.map((pp) => { try { return JSON.parse(execFileSync('git', ['show', `HEAD:${pp}`], { cwd: o.wortel, encoding: 'utf8' })); } catch { return null; } }).filter(Boolean);
    // VERWIJZING-001: назва, підсумок і стан кожної гілки, запиту на злиття, міграції й задачі — щоб на сторінці оновлень не було голих номерів і «404».
    const leesJson = (pp) => { try { return JSON.parse(execFileSync('git', ['show', `HEAD:${pp}`], { cwd: o.wortel, encoding: 'utf8' })); } catch { return null; } };
    const register = (git('ls-tree', '-r', '--name-only', 'HEAD', '--', VERWIJZINGEN_MAP) || '').split('\n').filter((x) => x.endsWith('.json')).map(leesJson).filter(Boolean);
    const takenMap = new Map((git('ls-tree', '-r', '--name-only', 'HEAD', '--', 'orchestratie/taken') || '').split('\n').filter((x) => x.endsWith('.json')).map(leesJson).filter((t) => t?.id).map((t) => [t.id, t]));
    const vw = bouwVerwijzingen({ git, head, basis: bijdrageBasis, bijdragen, taken: takenMap, register, doelTak: tak });
    z.push(...vw.zaken);
    let manifestBron = o.manifestPad ? resolve(o.manifestPad) : null;
    if (manifestBron) {
      let m;
      try {
        m = JSON.parse(readFileSync(manifestBron, 'utf8'));
      } catch {
        return { zaken: [fout('MANIFEST_ONGELDIG', 'UITROL-MANIFEST.json не є дійсним JSON', 'UITROL-MANIFEST.json is geen geldige JSON')] };
      }
      if (!m || typeof m !== 'object' || Array.isArray(m)) {
        return { zaken: [fout('MANIFEST_ONGELDIG', 'UITROL-MANIFEST.json має бути JSON-об’єктом', 'UITROL-MANIFEST.json moet een JSON-object zijn')] };
      }
      m.schema ??= 1;
      m.versie = versie;
      if (typeof m.aangemaakt !== 'string' || !m.aangemaakt.trim() || Number.isNaN(Date.parse(m.aangemaakt))) {
        m.aangemaakt = typeof nu === 'string' && !Number.isNaN(Date.parse(nu)) ? nu : new Date().toISOString();
      }
      if (typeof m.herkomst !== 'string' || m.herkomst.trim().length < 5) {
        m.herkomst = `git: ${tak}@${head} (basis ${basis.versie} @ ${basis.commit.slice(0, 12)})`;
      }
      if (typeof m.auteur !== 'string' || !m.auteur.trim()) m.auteur = auteur;
      if (typeof m.zonderAi !== 'boolean') m.zonderAi = false;
      if (bijdragen.length) {
        try {
          const bekend = new Set((m.deelnemers ?? []).map((d) => `${d.soort}|${d.naam}|${d.model?.id ?? ''}`));
          for (const d of deelnemersUitBijdragen(bijdragen)) if (!bekend.has(`${d.soort}|${d.naam}|${d.model?.id ?? ''}`) && (m.deelnemers ?? []).length < 30) (m.deelnemers ??= []).push(d);
          if (!Array.isArray(m.bijdragen)) {
            let lijst = manifestBijdragen(bijdragen);
            // UITROL-MANIFEST.json ≤ 64 000 байтів у тому вигляді, як його записано (з відступами) — раніше рахувалося без відступів і файл міг вийти завеликим.
            // Спершу без nl-перекладів, потім лише найновіші записи. Місце лишається й для посилань. Повний облік — у BIJDRAGEN.json.
            const past = (l) => Buffer.byteLength(JSON.stringify({ ...m, bijdragen: l }, null, 2)) <= 42_000;
            if (!past(lijst)) lijst = lijst.map(({ wat, waarom, ...r }) => ({ ...r, wat: { uk: wat.uk }, ...(waarom ? { waarom: { uk: waarom.uk } } : {}) }));
            while (lijst.length && !past(lijst)) lijst = lijst.slice(1);
            m.bijdragen = lijst;
          }
          if (!Array.isArray(m.verwijzingen) && vw.verwijzingen.length) {
            // Спершу з підсумками; якщо не вміщається — без них; повний перелік — у BIJDRAGEN.json.
            const past = (l) => Buffer.byteLength(JSON.stringify({ ...m, verwijzingen: l }, null, 2)) <= 61_000;
            let l = manifestVerwijzingen(vw.verwijzingen);
            if (!past(l)) l = manifestVerwijzingen(vw.verwijzingen, { zonderSamenvatting: true });
            while (l.length && !past(l)) l = l.slice(0, -1);
            if (l.length) m.verwijzingen = l;
          }
        } catch { z.push(waarsch('BIJDRAGEN_MANIFEST', 'облік авторства не вдалося додати до UITROL-MANIFEST.json — маніфест лишився як був', 'auteurschap niet aan het manifest toegevoegd')); }
      }
      const vormFouten = controleerUitrolManifestVorm(m, versie);
      if (vormFouten.length) return { zaken: [...z, ...vormFouten] };
      manifestBron = join(werk, 'UITROL-MANIFEST.json'); writeFileSync(manifestBron, `${JSON.stringify(m, null, 2)}\n`);
    } else if (VERSIE.test(versie) && versie >= '20261101-000000') {
      return { zaken: [...z, fout('MANIFEST_ONTBREEKT', 'встановіть --manifest <шлях до UITROL-MANIFEST.json> (обов’язково для версії ≥ 20261101-000000)', 'MANIFEST ontbreekt (verplicht voor versie >= 20261101-000000)')] };
    }
    if (manifestBron) env.MANIFEST = manifestBron;
    if (o.testresultatenPad) env.TESTRESULTATEN_BESTAND = resolve(o.testresultatenPad);
    // VLAG-001: перевірка прапорців до складання архіву (без прапорця — не випускається).
    {
      let mVlag = null; if (manifestBron) { try { mVlag = JSON.parse(readFileSync(manifestBron, 'utf8')); } catch { mVlag = null; } }
      const padenVlag = (git('diff', '--name-only', `${takBasis}..${head}`) || '').split('\n').filter(Boolean);
      const lees = (p) => { try { return readFileSync(join(o.wortel, p), 'utf8'); } catch { return null; } };
      const migraties = existsSync(join(o.wortel, 'migrations')) ? readdirSync(join(o.wortel, 'migrations')).filter((f) => f.endsWith('.sql')).map((f) => `migrations/${f}`) : [];
      const vz = controleerFunctievlaggen({ beleid: o.beleid, manifest: mVlag, paden: padenVlag, lees, versie, nu, migraties });
      z.push(...vz);
      if (vz.some((x) => x.ernst === 'fout')) return { zaken: z };
    }
    const isWin = process.platform === 'win32';
    let r = isWin
      ? { status: 1, stderr: 'win32', stdout: '' }
      : spawnSync('bash', [join(o.wortel, 'deploy/uitrol/maak-voorstelpakket.sh'), werk, basisBekend ? basis.commit : 'HEAD'], { cwd: o.wortel, env, encoding: 'utf8' });
    if (isWin || (r.status !== 0 && (r.error?.code === 'ENOENT' || /dofork|0xC0000142/i.test(`${r.stderr || ''}`)))) {
      const fb = bouwVoorstelPakketZonderBash({ wortel: o.wortel, werk, basisRef: basisBekend ? basis.commit : 'HEAD', versie, commit: head, env });
      if (fb) return fb;
      r = { status: 0, stdout: '', stderr: '' };
    }
    if (r.status !== 0) return { zaken: [fout('PAKKET_BOUW_MISLUKT', `maak-voorstelpakket.sh: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | ')}`, 'maak-voorstelpakket.sh mislukt')] };
    const tarPad = join(werk, `mijn-ruimte-${versie}.tar.gz`); const voorstel = JSON.parse(readFileSync(join(werk, `mijn-ruimte-${versie}.voorstel.json`), 'utf8'));
    const sha = sha256(tarPad); const bytes = statSync(tarPad).size;
    if (sha !== voorstel.sha256) return { zaken: [fout('INTEGRITEIT', 'sha256 архіву не збігається з .voorstel.json', 'sha256 van het archief wijkt af van .voorstel.json')] };
    const bereik = `${takBasis}..${head}`;
    const commits = (git('log', '--no-merges', '--format=%H%x1f%an%x1f%s', bereik) || '').split('\n').filter(Boolean).map((l) => { const [sha, auteur, onderwerp] = l.split('\x1f'); return { sha, auteur, onderwerp }; });
    const status = (git('diff', '--name-status', bereik) || '').split('\n').filter(Boolean).map((l) => l.split('\t'));
    const sindsInstallatie = basisBekend ? { commits: Number(git('rev-list', '--count', `${basis.commit}..${head}`) || 0), bestanden: (git('diff', '--name-only', `${basis.commit}..${head}`) || '').split('\n').filter(Boolean).length } : null;
    const bestanden = { gewijzigd: status.filter((s) => s[0].startsWith('M')).map((s) => s[1]), toegevoegd: status.filter((s) => s[0].startsWith('A')).map((s) => s[1]), verwijderd: status.filter((s) => s[0].startsWith('D')).map((s) => s[1]), hernoemd: status.filter((s) => s[0].startsWith('R')).map((s) => `${s[1]} → ${s[2]}`) };
    const alle = status.map((s) => s[s.length - 1]);
    const map = join(werk, 'overdracht'); mkdirSync(map);
    copyFileSync(tarPad, join(map, basename(tarPad)));
    writeFileSync(join(map, `${basename(tarPad)}.sha256`), `${sha}  ${basename(tarPad)}\n`);
    copyFileSync(join(werk, `mijn-ruimte-${versie}.voorstel.json`), join(map, `mijn-ruimte-${versie}.voorstel.json`));
    if (manifestBron) copyFileSync(manifestBron, join(map, 'UITROL-MANIFEST.json'));
    writeFileSync(join(map, 'BIJDRAGEN.json'), `${JSON.stringify({ schema: 1, sinds: bijdrageBasis, tot: head, bijdragen, verwijzingen: vw.verwijzingen }, null, 2)}\n`);
    if (!bijdragen.length) z.push(waarsch('BIJDRAGEN_LEEG', `у випуску немає жодного запису обліку авторства (orchestratie/bijdragen/) від ${bijdrageBasis.slice(0, 12)} — сторінка оновлень не покаже, хто що зробив`, 'geen registraties van auteurschap in deze release'));
    if (env.ONTWIKKELARCHIEF_BESTAND) {
      copyFileSync(env.ONTWIKKELARCHIEF_BESTAND, join(map, 'ONTWIKKELARCHIEF.json'));
      copyFileSync(join(o.wortel, `orchestratie/ontwikkelarchieven/${o.taakId}.json`), join(map, 'ONTWIKKEL-DOSSIER.json'));
    }
    let tests = null;
    if (o.testresultatenPad) { copyFileSync(resolve(o.testresultatenPad), join(map, 'TESTRESULTATEN.json')); try { tests = JSON.parse(readFileSync(resolve(o.testresultatenPad), 'utf8')); } catch { tests = null; } }
    else writeFileSync(join(map, 'TESTRESULTATEN.json'), JSON.stringify({ geslaagd: null, mislukt: null, uitleg: { uk: 'результати тестів не додано до пакета', nl: 'geen testresultaten meegegeven' } }, null, 2));
    let handtekening = false;
    if (o.sigPad) { if (!existsSync(o.sigPad)) return { zaken: [fout('SIG_ONTBREEKT', `підпис ${o.sigPad} не знайдено`, `handtekening ${o.sigPad} niet gevonden`)] }; copyFileSync(resolve(o.sigPad), join(map, `${basename(tarPad)}.sig`)); handtekening = true; }
    writeFileSync(join(map, 'COMMITS.txt'), `# коміти гілки задачі ${o.taakId}: від бази гілки ${takBasis} до ${head} (${commits.length})\n# встановлена база: ${basis.versie} @ ${basis.commit}${sindsInstallatie ? ` — від установки ${sindsInstallatie.commits} комітів, ${sindsInstallatie.bestanden} файлів` : ''}\n${commits.map((c) => `${c.sha} ${c.auteur}: ${c.onderwerp}`).join('\n')}\n`);
    // git bundle потребує ref у діапазоні (голий SHA → «Refusing to create empty bundle»): HEAD == head, бо дерево чисте й нічого не комітилось.
    if (commits.length) { const b = spawnSync('git', ['bundle', 'create', join(map, 'commits.bundle'), `${takBasis}..HEAD`], { cwd: o.wortel, encoding: 'utf8' }); if (b.status !== 0) z.push(waarsch('BUNDLE_MISLUKT', `commits.bundle не створено: ${(b.stderr || '').trim().split('\n').pop()}`, 'commits.bundle niet gemaakt')); }
    let manifestObj = null;
    if (manifestBron) { try { manifestObj = JSON.parse(readFileSync(manifestBron, 'utf8')); } catch { manifestObj = null; } }
    let deelnemers = manifestObj?.deelnemers ?? [];
    const aiUitManifest = deelnemers.find((d) => d?.soort === 'ai' && d?.naam === agent) ?? deelnemers.find((d) => d?.soort === 'ai');
    const ag = (o.beleid.agenten ?? []).find((a) => a.id === agent);
    const effPlatform = o.agentPlatform ?? aiUitManifest?.platform ?? ag?.weergave ?? agent;
    const effTool = o.agentTool ?? aiUitManifest?.tool ?? effPlatform;
    const effModel = o.model ?? aiUitManifest?.model ?? { id: null, versie: null, bron: 'onbekend' };
    if (versie >= '20261106-000000') {
      if (!effModel?.id || ALLEEN_FAMILIE.test(String(effModel.id)) || !['omgeving', 'auteur'].includes(effModel.bron)) {
        return { zaken: [fout('MODEL_ONBEKEND', 'заборонено вказувати «модель невідома» або порожню модель ШІ — вкажіть справжній model.id і bron «omgeving» або «auteur»', '«model onbekend» of leeg AI-model is verboden — geef een echte model.id en bron «omgeving» of «auteur»')] };
      }
      for (const [i, d] of deelnemers.entries()) {
        if (d?.soort === 'mens' && GENERIEKE_AUTEUR.test(String(d?.naam ?? '').trim())) {
          return { zaken: [fout('MANIFEST_ONGELDIG', `deelnemers[${i}].naam: псевдоніми на кшталт «${d.naam}» заборонені — вкажіть справжнє імʼя або ел. пошту облікового запису`, `deelnemers[${i}].naam: aliassen zoals «${d.naam}» zijn verboden`)] };
        }
        if (d?.soort === 'ai') {
          const mid = String(d?.model?.id ?? '').trim();
          if (!mid || ALLEEN_FAMILIE.test(mid) || !['omgeving', 'auteur'].includes(d?.model?.bron)) {
            return { zaken: [fout('MANIFEST_ONGELDIG', `deelnemers[${i}].model: заборонено «модель невідома» або порожній id — вкажіть справжню модель ШІ`, `deelnemers[${i}].model: «model onbekend» of lege id is verboden`)] };
          }
        }
      }
    }
    if (!deelnemers?.length) {
      deelnemers = [{ soort: 'mens', naam: auteur, rollen: ['auteur'] }, { soort: 'ai', naam: agent, platform: effPlatform, tool: effTool, model: effModel, rollen: ['ontwikkeling', 'controle', 'testen', 'verpakken'] }];
    }
    writeFileSync(join(map, 'AGENTEN.json'), JSON.stringify({ schema: 1, deelnemers, taakId: o.taakId, aangemaakt: nu }, null, 2));
    const overdracht = {
      schema: 1, taakId: o.taakId, agent, agentPlatform: effPlatform ?? null, model: effModel,
      basisCommit: takBasis, basisVersie: basis.versie, basisBron: basis.bron, installatie: { versie: basis.versie, commit: basis.commit, bron: basis.bron, inHead: basisBekend }, sindsInstallatie, regelsVersie: o.beleid.regelsVersie, regelsHash: o.lock?.hash ?? null, kritiekBevestigd: !!o.lock?.eigenaar,
      tak, kanaal: 'zip', zonderGit: null, commits: commits.map((c) => c.sha), bestanden, samenvatting: sam, tests, nietGedaan: o.nietGedaan ?? { uk: '', nl: '' }, conflicten: [],
      pakket: { naam: basename(tarPad), versie, sha256: sha, bytes, bronCommit: head, handtekening, modus: o.beleid.kritiek.installatieModi.standaard },
      aangemaakt: nu,
    };
    writeFileSync(join(map, 'ORCH-OVERDRACHT.json'), `${JSON.stringify(overdracht, null, 2)}\n`);
    writeFileSync(join(map, 'RAPPORT.md'), maakRapport({ versie, taakId: o.taakId, agent, agentPlatform: effPlatform, model: effModel, auteur, bytes, sha256: sha, commit: head, basisVersie: basis.versie, basisCommit: basis.commit, basisBron: basis.bron, takBasis, tak, sindsInstallatie, regelsVersie: o.beleid.regelsVersie, regelsHash: o.lock?.hash, kritiekBevestigd: !!o.lock?.eigenaar, modus: o.beleid.kritiek.installatieModi.standaard, handtekening, samenvatting: sam, commits, bestanden: alle, tests, deelnemers, nietGedaan: o.nietGedaan }));
    writeFileSync(join(map, 'LEESMIJ.txt'), `Mijn Ruimte — пакет передачі ${versie} (агент ${agent}, задача ${o.taakId}).\nВстановлюється ЛИШЕ ${basename(tarPad)} через інсталятор Mijn Ruimte (майстер «Нове оновлення» + passkey власника, або підписаний .sig в inbox).\nПеревірка: node scripts/orch.mjs pakket-controleer --bron ${overdrachtZipNaam(versie, agent)}\nІмпорт без git: node scripts/orch.mjs inleveren --bron ${overdrachtZipNaam(versie, agent)}\nДив. RAPPORT.md.\n`);
    mkdirSync(o.uit, { recursive: true });
    const zipPad = join(resolve(o.uit), overdrachtZipNaam(versie, agent));
    rmSync(zipPad, { force: true });
    const zipBestanden = readdirSync(map).map((n) => join(map, n));
    let zr = spawnSync('zip', ['-q', '-j', zipPad, ...zipBestanden], { encoding: 'utf8' });
    if (zr.error?.code === 'ENOENT') {
      const pyScript = 'import sys,zipfile,os\nwith zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED) as z:\n for f in sys.argv[2:]: z.write(f,os.path.basename(f))';
      const py = kiesPython();
      if (py) zr = spawnSync(py, ['-c', pyScript, zipPad, ...zipBestanden], { encoding: 'utf8' });
    }
    if (zr.status !== 0) return { zaken: [fout('ZIP_MISLUKT', `zip: ${(zr.stderr || zr.error?.message || '').trim()}`, 'zip mislukt')] };
    copyFileSync(tarPad, join(resolve(o.uit), basename(tarPad)));
    taak.releaseVersie = versie; taak.releaseSha256 = sha; taak.releaseCommit = head; taak.releaseZip = basename(zipPad); taak.bijgewerkt = nu;
    writeFileSync(taakPad, `${JSON.stringify(taak, null, 2)}\n`);
    return { zaken: z, zipPad, tarPad: join(resolve(o.uit), basename(tarPad)), versie, sha256: sha, bytes, commits: commits.length, bestanden: alle.length, basis, handtekening };
  } finally { rmSync(werk, { recursive: true, force: true }); }
}

const padOnveiligInArchief = (naam) => {
  const n = String(naam || '').replace(/\r$/, '');
  if (!n || n.startsWith('/') || /[\\:\0]/.test(n)) return true;
  const delen = n.replace(/^\.\//, '').split('/').filter(Boolean);
  return delen.includes('..');
};

/**
 * Межа розпакованого обсягу одного архіву (захист від «zip/tar-бомби»): 1 ГіБ — утричі більше за найбільше завантаження (300 МіБ),
 * а весь репозиторій без стиснення — ~35 МБ. Grens voor uitgepakte omvang per archief (zip-/tar-bom).
 */
export const MAX_UITGEPAKT_BYTES = 1024 * 1024 * 1024;

/**
 * Рахує ФАКТИЧНО розпаковані байти потоком (unzip -p / gzip -dc → head → wc), нічого не пишучи на диск, і зупиняється на межі + 1.
 * Заявленим розмірам у заголовках не віримо: unzip 6.0 пише всі байти потоку deflate, навіть якщо заголовок zip каже «10 байт»
 * (перевірено: 20 МіБ нулів із підробленим розміром 10 — розпаковано 20 МіБ, код 0).
 * Telt de WERKELIJK uitgepakte bytes via een stroom (niets op schijf); opgegeven groottes in de koppen zijn te vervalsen.
 */
function uitgepaktTeGroot(soort, pad, max) {
  const doel = resolve(pad);
  const py = kiesPython();
  if (py) {
    const pyScript = soort === 'zip'
      ? [
          'import subprocess, sys',
          'pad, lim = sys.argv[1], int(sys.argv[2])',
          'p = subprocess.Popen(["unzip", "-p", pad], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)',
          'totaal = 0',
          'rc = 0',
          'try:',
          '    while totaal <= lim:',
          '        stuk = p.stdout.read(65536)',
          '        if not stuk:',
          '            break',
          '        totaal += len(stuk)',
          'finally:',
          '    try:',
          '        p.stdout.close()',
          '    except Exception:',
          '        pass',
          '    if totaal > lim:',
          '        p.kill()',
          '        p.wait()',
          '    else:',
          '        rc = p.wait()',
          'if totaal <= lim and rc != 0:',
          '    sys.exit(rc)',
          'print(totaal)',
        ].join('\n')
      : [
          'import gzip, sys',
          'pad, lim = sys.argv[1], int(sys.argv[2])',
          'totaal = 0',
          'with gzip.open(pad, "rb") as f:',
          '    while totaal <= lim:',
          '        stuk = f.read(65536)',
          '        if not stuk:',
          '            break',
          '        totaal += len(stuk)',
          'print(totaal)',
        ].join('\n');
    const r = spawnSync(py, ['-c', pyScript, doel, String(max)], { encoding: 'utf8', timeout: 600_000 });
    const n = Number(String(r.stdout || '').trim());
    if (r.status === 0 && Number.isFinite(n)) {
      if (n > max) return fout('INHOUD_TE_GROOT', `архів розпаковується в понад ${Math.round(max / 1048576)} МіБ — схоже на «архівну бомбу», відхилено до розпакування`, `archief pakt uit tot meer dan ${Math.round(max / 1048576)} MiB — lijkt op een archiefbom, geweigerd vóór het uitpakken`);
      return null;
    }
    if (process.platform === 'win32') return fout('UITPAKKEN_MISLUKT', `не вдалося виміряти розпакований обсяг (${soort})`, `uitgepakte omvang niet te meten (${soort})`);
  }
  const cmd = soort === 'zip' ? 'unzip -p "$1"' : 'gzip -dc -- "$1"';
  const r = spawnSync('sh', ['-c', `${cmd} 2>/dev/null | head -c "$2" | wc -c`, 'sh', doel, String(max + 1)], { encoding: 'utf8', timeout: 600_000 });
  const n = Number(String(r.stdout || '').trim());
  if (r.status !== 0 || !Number.isFinite(n)) return fout('UITPAKKEN_MISLUKT', `не вдалося виміряти розпакований обсяг (${soort})`, `uitgepakte omvang niet te meten (${soort})`);
  if (n > max) return fout('INHOUD_TE_GROOT', `архів розпаковується в понад ${Math.round(max / 1048576)} МіБ — схоже на «архівну бомбу», відхилено до розпакування`, `archief pakt uit tot meer dan ${Math.round(max / 1048576)} MiB — lijkt op een archiefbom, geweigerd vóór het uitpakken`);
  return null;
}

/** Сума розмірів (lstat, «видимий» розмір) усіх файлів у теці — другий рубіж після розпакування (розріджені файли tar тощо). */
export function omvangVanMap(map) {
  let som = 0; const stapel = [map];
  while (stapel.length) { const d = stapel.pop(); for (const n of readdirSync(d, { withFileTypes: true })) { const p = join(d, n.name); if (n.isDirectory()) stapel.push(p); else som += lstatSync(p).size; } }
  return som;
}

/** Перевіряє список і типи записів ZIP до розпакування (захист від Zip-Slip, символьних посилань і «zip-бомб»). */
export function controleerZipVooraf(zipPad, { maxBytes = MAX_UITGEPAKT_BYTES } = {}) {
  const l1 = spawnSync('unzip', ['-Z1', zipPad], { encoding: 'utf8' });
  if (l1.status !== 0) return fout('UITPAKKEN_MISLUKT', `unzip -Z1: ${(l1.stderr || l1.error?.message || '').trim()}`, 'unzip -Z1 mislukt');
  const paden = (l1.stdout || '').split('\n').map((s) => s.replace(/\r$/, '')).filter(Boolean);
  if (paden.length > 60_000) return fout('INHOUD_ONVEILIG', `забагато записів у zip (${paden.length})`, 'te veel items in zip');
  const slechtPad = paden.find(padOnveiligInArchief);
  if (slechtPad) return fout('INHOUD_ONVEILIG', `небезпечний шлях у zip: ${slechtPad.slice(0, 120)}`, `onveilig pad in zip: ${slechtPad.slice(0, 120)}`);
  const ll = spawnSync('unzip', ['-Z', '-l', zipPad], { encoding: 'utf8' });
  if (ll.status !== 0) return fout('UITPAKKEN_MISLUKT', `unzip -Z -l: ${(ll.stderr || '').trim()}`, 'unzip -Z -l mislukt');
  const slechtType = (ll.stdout || '').split('\n').find((r) => /^([lcbps])[-rwxstST]{9}\s/.test(r.trim()));
  if (slechtType) return fout('INHOUD_ONVEILIG', `zip містить символьне посилання або спецфайл: ${slechtType.trim().slice(0, 120)}`, 'zip bevat symlink of speciaal bestand');
  return uitgepaktTeGroot('zip', zipPad, maxBytes);
}

const TAR_BIN = process.platform === 'win32' && existsSync('C:\\Windows\\System32\\tar.exe') ? 'C:\\Windows\\System32\\tar.exe' : 'tar';

/** Перевіряє список і типи записів TAR.GZ до розпакування (лише звичайні файли й теки, без «..» і абсолютних шляхів, без «бомб»). */
export function controleerTarGzVooraf(tarPad, { maxBytes = MAX_UITGEPAKT_BYTES } = {}) {
  const l1 = spawnSync(TAR_BIN, ['-tzf', tarPad], { encoding: 'utf8' });
  if (l1.status !== 0) return fout('UITPAKKEN_MISLUKT', `tar -tzf: ${(l1.stderr || l1.error?.message || '').trim()}`, 'tar -tzf mislukt');
  const paden = (l1.stdout || '').split('\n').map((s) => s.replace(/\r$/, '')).filter(Boolean);
  if (paden.length > 60_000) return fout('INHOUD_ONVEILIG', `забагато записів у tar.gz (${paden.length})`, 'te veel items in tar.gz');
  const slechtPad = paden.find(padOnveiligInArchief);
  if (slechtPad) return fout('INHOUD_ONVEILIG', `небезпечний шлях у tar.gz: ${slechtPad.slice(0, 120)}`, `onveilig pad in tar.gz: ${slechtPad.slice(0, 120)}`);
  const lv = spawnSync(TAR_BIN, ['-tvzf', tarPad], { encoding: 'utf8' });
  if (lv.status !== 0) return fout('UITPAKKEN_MISLUKT', `tar -tvzf: ${(lv.stderr || '').trim()}`, 'tar -tvzf mislukt');
  let gemeld = 0;
  for (const r of (lv.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(.)[-rwxstST]{9}(?:[+@.]|\s)/.exec(r);
    if (m && m[1] !== '-' && m[1] !== 'd') return fout('INHOUD_ONVEILIG', `tar.gz містить недозволений тип запису (${m[1]}): ${r.slice(0, 120)}`, `tar.gz bevat niet-toegestaan type (${m[1]})`);
    // Розмір із заголовка tar — це саме те, що tar запише (для розрідженого GNU/PAX-файла — його повний «видимий» розмір, напр. 2 ГіБ
    // із потоку в 10 КБ). Для tar заголовок обов'язковий для розпакувальника, тож сума тут не підробляється на відміну від zip.
    const grootte = /^\S+\s+\S+\s+(\d+)\s/.exec(r); if (grootte) gemeld += Number(grootte[1]);
  }
  if (gemeld > maxBytes) return fout('INHOUD_TE_GROOT', `файли в tar.gz займуть ${Math.round(gemeld / 1048576)} МіБ (зокрема розріджені) — більше за межу ${Math.round(maxBytes / 1048576)} МіБ, відхилено до розпакування`, `bestanden in tar.gz worden ${Math.round(gemeld / 1048576)} MiB (ook sparse) — meer dan de grens van ${Math.round(maxBytes / 1048576)} MiB, geweigerd vóór het uitpakken`);
  // І фактичний потік gzip (заголовки + дані): обмежує час і пам'ять розпакування незалежно від того, що заявлено.
  return uitgepaktTeGroot('tar_gz', tarPad, maxBytes);
}


/** REGELS-RELEASES-001: попередження, якщо для версії немає оприлюдненого випуску в GitHub Releases.
 *  Waarschuwing als er voor de versie geen gepubliceerde GitHub Release is.
 *  Перевірка пропускається без `gh`, при збої мережі чи входу, або якщо ORCH_SLA_GITHUB_RELEASE_OVER=1
 *  (щоб модульні випробування не залежали від мережі).
 */
export function controleerGithubReleaseAanwezig(versie, { repo = 'Tarasevych/hub', sha256Hex = '', bronCommit = '' } = {}) {
  const z = [];
  if (process.env.ORCH_SLA_GITHUB_RELEASE_OVER === '1') return z;
  if (!VERSIE.test(String(versie || ''))) return z;
  const gh = spawnSync('gh', ['release', 'view', String(versie), '-R', repo, '--json', 'tagName,assets,targetCommitish'], {
    encoding: 'utf8',
    timeout: 8000,
  });
  if (gh.error && (gh.error.code === 'ENOENT' || gh.error.code === 'ETIMEDOUT')) return z;
  if (gh.status !== 0) {
    const err = `${gh.stderr || gh.error?.message || ''}`.trim();
    if (/release not found|HTTP 404|Not Found|could not find/i.test(err)) {
      z.push(waarsch(
        'GITHUB_RELEASE_ONTBREEKT',
        `для версії ${versie} немає оприлюдненого випуску в GitHub Releases (${repo}). Після перевірки архіву виконайте: gh release create ${versie} -R ${repo} --target <повний 40-значний BRON-COMMIT> --title "<TASK-ID> · <назва> · ${versie}" --notes-file <нотатки> із ресурсами .tar.gz, .sha256 і -overdracht.zip. Публікація не є розгортанням.`,
        `voor versie ${versie} ontbreekt een gepubliceerde GitHub Release (${repo}). Na controle van het archief: gh release create ${versie} -R ${repo} --target <volledige 40-tekens-BRON-COMMIT> --title "<TASK-ID> · <naam> · ${versie}" --notes-file <notities> met .tar.gz, .sha256 en -overdracht.zip. Publicatie is geen installatie.`,
      ));
    }
    return z;
  }
  let data;
  try { data = JSON.parse(gh.stdout || '{}'); } catch { return z; }
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const names = assets.map((a) => String(a?.name || ''));
  const tarNaam = `mijn-ruimte-${versie}.tar.gz`;
  if (!names.includes(tarNaam)) {
    z.push(waarsch(
      'GITHUB_RELEASE_ASSET_ONTBREEKT',
      `у випуску ${versie} на GitHub немає ресурсу ${tarNaam}. Додайте .tar.gz, .sha256 і -overdracht.zip.`,
      `in GitHub-uitgave ${versie} ontbreekt het bestand ${tarNaam}. Voeg .tar.gz, .sha256 en -overdracht.zip toe.`,
    ));
    return z;
  }
  if (sha256Hex && /^[0-9a-f]{64}$/i.test(sha256Hex)) {
    const asset = assets.find((a) => String(a?.name || '') === tarNaam);
    const digest = String(asset?.digest || '').toLowerCase();
    const m = /^sha256:([0-9a-f]{64})$/.exec(digest);
    if (m && m[1] !== sha256Hex.toLowerCase()) {
      z.push(waarsch(
        'GITHUB_RELEASE_SHA_VERSCHILT',
        `digest ресурсу ${tarNaam} на GitHub (${m[1]}) не збігається з локальним SHA-256 (${sha256Hex.toLowerCase()}). Випуск не готовий, доки ресурс не виправлено.`,
        `digest van ${tarNaam} op GitHub (${m[1]}) wijkt af van de lokale SHA-256 (${sha256Hex.toLowerCase()}). De uitgave is niet gereed tot het bestand is hersteld.`,
      ));
    }
  }
  if (bronCommit && SHA40.test(bronCommit)) {
    const doel = String(data.targetCommitish || '');
    if (SHA40.test(doel) && doel !== bronCommit) {
      z.push(waarsch(
        'GITHUB_RELEASE_TARGET_VERSCHILT',
        `ціль випуску ${versie} (${doel}) не збігається з BRON-COMMIT (${bronCommit}).`,
        `doel van uitgave ${versie} (${doel}) wijkt af van BRON-COMMIT (${bronCommit}).`,
      ));
    }
  }
  return z;
}

/** Розпаковує пакет передачі й повертає {map, tarPad, overdracht, zaken}. Цілісність: .sha256 має збігатися з архівом. */
export function leesOverdrachtZip(zipPad, werk, { maxBytes = MAX_UITGEPAKT_BYTES } = {}) {
  const z = []; const map = join(werk, 'overdracht'); mkdirSync(map, { recursive: true });
  const vooraf = controleerZipVooraf(zipPad, { maxBytes });
  if (vooraf) return { zaken: [vooraf] };
  const r = spawnSync('unzip', ['-o', '-q', '-j', zipPad, '-d', map], { encoding: 'utf8' });
  if (r.status !== 0) return { zaken: [fout('UITPAKKEN_MISLUKT', `unzip: ${(r.stderr || '').trim()}`, 'unzip mislukt')] };
  const namen = readdirSync(map); const tar = namen.find((n) => TAR_NAAM.test(n));
  if (!tar) return { zaken: [fout('TAR_ONTBREEKT', 'у пакеті передачі немає mijn-ruimte-<versie>.tar.gz', 'overdrachtzip bevat geen mijn-ruimte-<versie>.tar.gz')] };
  const tarPad = join(map, tar);
  const shaBestand = namen.find((n) => n === `${tar}.sha256`);
  if (!shaBestand) z.push(fout('SHA256_ONTBREEKT', `немає ${tar}.sha256 — цілісність не підтверджена`, `${tar}.sha256 ontbreekt`));
  else { const verwacht = readFileSync(join(map, shaBestand), 'utf8').trim().split(/\s+/)[0]; if (verwacht !== sha256(tarPad)) z.push(fout('INTEGRITEIT', `sha256 архіву не збігається з ${shaBestand} — пакет змінено або пошкоджено`, `sha256 van het archief wijkt af van ${shaBestand} — pakket gewijzigd of beschadigd`)); }
  let overdracht = null;
  if (!namen.includes('ORCH-OVERDRACHT.json')) z.push(fout('OVERDRACHT_ONTBREEKT', 'у пакеті передачі немає ORCH-OVERDRACHT.json', 'ORCH-OVERDRACHT.json ontbreekt'));
  else { try { overdracht = JSON.parse(readFileSync(join(map, 'ORCH-OVERDRACHT.json'), 'utf8')); } catch { z.push(fout('OVERDRACHT_ONGELDIG', 'ORCH-OVERDRACHT.json не є дійсним JSON', 'ORCH-OVERDRACHT.json is geen geldige JSON')); } }
  return { map, tarPad, tar, overdracht, zaken: z, versie: TAR_NAAM.exec(tar)[1] };
}

const tarLees = (tarPad, lid) => { const r = spawnSync(TAR_BIN, ['-xzOf', tarPad, lid], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : null; };

/** Повна перевірка пакета передачі без встановлення: назва, цілісність, метадані, вміст tar (UITROL-VERSIE, UITROL-BASIS, BRON-COMMIT, AGENT), база. */
export function controleerOverdrachtPakket(zipPad, { beleid, lock, geinstalleerd } = {}) {
  const z = []; const naam = basename(zipPad);
  if (!OVERDRACHT_ZIP.test(naam)) z.push(waarsch('ZIP_NAAM', `назва «${naam}» не за шаблоном mijn-ruimte-<versie>-<agent>-overdracht.zip`, `naam «${naam}» volgt niet mijn-ruimte-<versie>-<agent>-overdracht.zip`));
  const werk = mkdtempSync(join(tmpdir(), 'orch-pc-'));
  try {
    const g = leesOverdrachtZip(zipPad, werk); z.push(...g.zaken);
    if (!g.tarPad || !g.overdracht) return { zaken: z, geslaagd: false };
    const od = g.overdracht; z.push(...valideerOverdracht(od, beleid));
    for (const b of ['RAPPORT.md', 'AGENTEN.json', 'COMMITS.txt', 'TESTRESULTATEN.json']) if (!readdirSync(g.map).includes(b)) z.push(waarsch('BIJLAGE_ONTBREEKT', `у пакеті немає ${b}`, `${b} ontbreekt`));
    const m = OVERDRACHT_ZIP.exec(naam);
    if (m && (m[1] !== g.versie || m[2] !== od.agent)) z.push(fout('ZIP_NAAM_VERSCHILT', `назва zip (${m[1]}, ${m[2]}) ≠ вміст (${g.versie}, ${od.agent})`, `zipnaam (${m[1]}, ${m[2]}) ≠ inhoud (${g.versie}, ${od.agent})`));
    const lijst = (spawnSync(TAR_BIN, ['-tzf', g.tarPad], { encoding: 'utf8' }).stdout || '').split('\n').map((s) => s.replace(/\r$/, '')).filter(Boolean);
    const top = lijst[0]?.split('/')[0] ?? '';
    const lees = (n) => tarLees(g.tarPad, `${top}/${n}`);
    const uv = (lees('UITROL-VERSIE') ?? '').trim();
    if (uv !== g.versie) z.push(fout('VERSIE_VERSCHILT', `UITROL-VERSIE в архіві (${uv || '—'}) ≠ ${g.versie}`, `UITROL-VERSIE in het archief (${uv || '—'}) ≠ ${g.versie}`));
    const bc = (lees('BRON-COMMIT') ?? '').trim();
    if (od.pakket?.bronCommit && bc !== od.pakket.bronCommit) z.push(fout('BRON_COMMIT_VERSCHILT', `BRON-COMMIT в архіві (${bc.slice(0, 12)}) ≠ ORCH-OVERDRACHT (${od.pakket.bronCommit.slice(0, 12)})`, `BRON-COMMIT in archief ≠ ORCH-OVERDRACHT`));
    const ag = (lees('AGENT') ?? '').trim();
    if (ag !== od.agent) z.push(fout('AGENT_VERSCHILT', `AGENT в архіві (${ag || '—'}) ≠ ${od.agent}`, `AGENT in archief (${ag || '—'}) ≠ ${od.agent}`));
    const mRuw = lees('UITROL-MANIFEST.json');
    if (mRuw !== null) z.push(...controleerUitrolManifestVorm(mRuw, g.versie));
    else if (g.versie >= '20261101-000000') z.push(fout('MANIFEST_ONTBREEKT', 'в архіві немає UITROL-MANIFEST.json (обов’язково для версії ≥ 20261101-000000)', 'UITROL-MANIFEST.json ontbreekt in het archief'));
    const basis = leesBasisBestand(lees('UITROL-BASIS'));
    z.push(...controleerBasis(basis, geinstalleerd ?? null, g.versie));
    // UITROL-BASIS = встановлена база; в ORCH-OVERDRACHT це installatie (пакети до цього поля: basisVersie/basisCommit).
    const odInst = od.installatie ?? { versie: od.basisVersie, commit: od.basisCommit };
    if (basis && (basis.versie !== odInst.versie || basis.commit !== odInst.commit)) z.push(fout('BASIS_VERSCHILT', `UITROL-BASIS в архіві (${basis.versie} @ ${String(basis.commit).slice(0, 12)}) ≠ встановлена база в ORCH-OVERDRACHT.json (${odInst.versie} @ ${String(odInst.commit).slice(0, 12)})`, 'UITROL-BASIS in archief ≠ geïnstalleerde basis in ORCH-OVERDRACHT.json'));
    if (basis?.regelsHash && lock?.hash && basis.regelsHash !== lock.hash) z.push(waarsch('REGELS_ANDERS', `пакет зібрано за правилами ${basis.regelsVersie} (${basis.regelsHash.slice(0, 12)}…), чинні — ${lock.regelsVersie} (${lock.hash.slice(0, 12)}…)`, `pakket gebouwd onder regels ${basis.regelsVersie}, geldend is ${lock.regelsVersie}`));
    if (!lijst.some((p) => p === `${top}/deploy/installeer-app.sh`)) z.push(fout('GEEN_INSTALLER', 'в архіві немає deploy/installeer-app.sh', 'deploy/installeer-app.sh ontbreekt'));
    if (lijst.some((p) => /\/(node_modules|dist|\.git)\//.test(p))) z.push(fout('INHOUD_ONVEILIG', 'архів містить node_modules/dist/.git', 'archief bevat node_modules/dist/.git'));
    const sig = readdirSync(g.map).find((n) => n.endsWith('.sig'));
    z.push(waarsch(sig ? 'HANDTEKENING_AANWEZIG' : 'GEEN_HANDTEKENING', sig ? 'є підпис .sig власника — перевіряє root (ssh-keygen -Y verify)' : 'без підпису — установка лише після підтвердження власника (passkey) або вручну', sig ? '.sig aanwezig — root controleert' : 'geen handtekening — installatie alleen na bevestiging van de eigenaar of handmatig'));
    const lokaleSha = sha256(g.tarPad);
    z.push(...controleerGithubReleaseAanwezig(g.versie, { sha256Hex: lokaleSha, bronCommit: bc }));
    return { zaken: z, geslaagd: !z.some((x) => x.ernst === 'fout'), versie: g.versie, overdracht: od, basis };
  } finally { rmSync(werk, { recursive: true, force: true }); }
}
