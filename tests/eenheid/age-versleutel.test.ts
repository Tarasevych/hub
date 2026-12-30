// Модульне та інтеграційне випробування потокового шифрування запасних копій age (CONNECT-001, Вада №7):
//   1. Первинний ключ засновника (age1st2ew4c...) ЗАВЖДИ залишається обов'язковим першим отримувачем (-r).
//   2. Некоректні додаткові отримувачі (--extra-ontvanger, --extra-ontvanger-bestand, AGE_EXTRA_ONTVANGERS)
//      негайно відхиляються з ненульовим кодом виходу без створення вихідного архіву.
//   3. Потокове шифрування --stdin --uit працює без жодних відкритих тимчасових .sql файлів на диску
//      (включно з порожнім потоком, точною межею блока 65536 Б і багатоблоковим дампом > 150 КіБ).
//   4. Реальний age.exe успішно розшифровує архів ключем Оператора Б (-d -i operator-b.key) без секретного ключа засновника
//      та гарантовано відмовляє у розшифруванні сторонньому ключу В (buitenstaander-c.key).
//
// Eenheids- en integratieproef van stroomversleuteling met age (CONNECT-001, Bevinding #7).

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checker } from './hulp/nep-google';

const VERWACHTE_STICHTER_SLEUTEL = 'age1st2ew4cecq2slgrx6vg22wzhwmfxqt706cdmlv5tuqwa49nk4cks0hjrmk';

function sha256Hex(inhoud: Buffer | string): string {
  return createHash('sha256').update(inhoud).digest('hex');
}

function zoekAgeBinair(naam: 'age' | 'age-keygen' | 'age-inspect'): string {
  const exe = process.platform === 'win32' ? `${naam}.exe` : naam;
  const kandidaten = [
    path.join('T:\\mijn-ruimte\\hulpmiddelen\\age\\age', exe),
    path.join('T:\\mijn-ruimte\\hulpmiddelen\\age', exe),
  ];
  for (const pad of kandidaten) {
    if (existsSync(pad)) return pad;
  }
  return exe;
}

function kiesWerkmap(): string {
  const voorkeurBasis = 'T:\\mijn-ruimte\\tijdelijke-bestanden\\ag-review-20261230\\age-eenheid';
  if (existsSync('T:\\mijn-ruimte\\tijdelijke-bestanden')) {
    mkdirSync(voorkeurBasis, { recursive: true });
    return voorkeurBasis;
  }
  const terugval = path.resolve(process.cwd(), 'rapporten', 'age-eenheid');
  mkdirSync(terugval, { recursive: true });
  return terugval;
}

function vindOpenSqlBestanden(mapPad: string): string[] {
  const resultaat: string[] = [];
  if (!existsSync(mapPad)) return resultaat;
  for (const item of readdirSync(mapPad, { withFileTypes: true })) {
    const volledig = path.join(mapPad, item.name);
    if (item.isDirectory()) {
      resultaat.push(...vindOpenSqlBestanden(volledig));
    } else if (item.name.toLowerCase().endsWith('.sql')) {
      resultaat.push(volledig);
    }
  }
  return resultaat;
}

function genereerAgeSleutelpaar(ageKeygenPad: string, uitPad: string, env: NodeJS.ProcessEnv): string {
  const res = spawnSync(ageKeygenPad, ['-o', uitPad], { encoding: 'utf8', env });
  if (res.status !== 0 || !existsSync(uitPad)) {
    throw new Error(`age-keygen mislukt (${res.status}): ${res.stderr || res.stdout}`);
  }
  const inhoud = readFileSync(uitPad, 'utf8');
  const match = inhoud.match(/^#\s*public key:\s*(age1[0-9a-z]+)\s*$/m);
  if (!match) {
    throw new Error(`Geen publieke age1-sleutel gevonden in uitvoer van age-keygen: ${uitPad}`);
  }
  return match[1];
}

export async function main(): Promise<number> {
  const { check, einde } = checker('age-versleutel');
  const scriptPad = path.resolve(process.cwd(), 'scripts', 'age-versleutel.mjs');
  const ageMod = (await import('../../scripts/age-versleutel.mjs')) as {
    STICHTER_AGE_ONTVANGER: string;
    AGE_ONTVANGER_PATROON: RegExp;
    decodeRecipient: (tekst: string) => Buffer;
    valideerOntvangerSleutel: (tekst: string) => { sleutel: string; bytes: Buffer };
    verzamelOntvangers: (opties?: {
      ontvangerBestand?: string;
      extraOntvangers?: string[];
      extraOntvangerBestanden?: string[];
      envExtraOntvangers?: string;
    }) => Array<{ sleutel: string; bytes: Buffer }>;
    encrypt: (plaintext: Buffer, recipient: unknown, extraRecipients?: unknown[]) => Buffer;
  };

  const ageExe = zoekAgeBinair('age');
  const ageKeygenExe = zoekAgeBinair('age-keygen');
  const ageInspectExe = zoekAgeBinair('age-inspect');

  const basisMap = kiesWerkmap();
  const proefId = `${Date.now()}-${randomBytes(4).toString('hex')}`;
  const proefMap = path.join(basisMap, `proef-${proefId}`);
  mkdirSync(proefMap, { recursive: true });

  const schoonEnv: NodeJS.ProcessEnv = {
    ...process.env,
    TEMP: proefMap,
    TMP: proefMap,
  };
  delete schoonEnv.AGE_EXTRA_ONTVANGERS;
  delete schoonEnv.AGE_ONTVANGER_BESTAND;

  try {
    // 1. Генерування реальних ключів Оператора Б, Оператора Г та сторонньої особи В через age-keygen.exe
    const operatorBSleutelPad = path.join(proefMap, 'operator-b.key');
    const operatorGSleutelPad = path.join(proefMap, 'operator-g.key');
    const buitenstaanderCSleutelPad = path.join(proefMap, 'buitenstaander-c.key');

    const operatorBPub = genereerAgeSleutelpaar(ageKeygenExe, operatorBSleutelPad, schoonEnv);
    const operatorGPub = genereerAgeSleutelpaar(ageKeygenExe, operatorGSleutelPad, schoonEnv);
    const buitenstaanderCPub = genereerAgeSleutelpaar(ageKeygenExe, buitenstaanderCSleutelPad, schoonEnv);

    check(
      'age-keygen створює дійсні публічні ключі age1... для Оператора Б, Оператора Г та сторонньої особи В',
      ageMod.AGE_ONTVANGER_PATROON.test(operatorBPub)
        && ageMod.AGE_ONTVANGER_PATROON.test(operatorGPub)
        && ageMod.AGE_ONTVANGER_PATROON.test(buitenstaanderCPub)
        && operatorBPub !== VERWACHTE_STICHTER_SLEUTEL
        && operatorBPub !== buitenstaanderCPub,
    );

    // 2. Обов'язкове збереження первинного ключа засновника першим отримувачем у всіх режимах збору ключів
    const alternatiefPubPad = path.join(proefMap, 'alternatief-ontvanger.pub');
    writeFileSync(alternatiefPubPad, `# Черговий оператор стенду\n${operatorBPub}\n`, 'utf8');

    const lijstStandaard = ageMod.verzamelOntvangers({ envExtraOntvangers: '' });
    const lijstMetExtra = ageMod.verzamelOntvangers({
      ontvangerBestand: alternatiefPubPad,
      extraOntvangers: [operatorBPub],
      envExtraOntvangers: `${operatorGPub}, ${operatorBPub}`,
    });

    check(
      'Первинний ключ засновника ЗАВЖДИ стоїть на позиції 0 і не витісняється іншим файлом чи дублікатами додаткових ключів',
      ageMod.STICHTER_AGE_ONTVANGER === VERWACHTE_STICHTER_SLEUTEL
        && lijstStandaard.length === 1
        && lijstStandaard[0].sleutel === VERWACHTE_STICHTER_SLEUTEL
        && lijstMetExtra.length === 3
        && lijstMetExtra[0].sleutel === VERWACHTE_STICHTER_SLEUTEL
        && lijstMetExtra[1].sleutel === operatorBPub
        && lijstMetExtra[2].sleutel === operatorGPub,
    );

    // 3. Негайна відмова з ненульовим кодом виходу при хибному додатковому отримувачі (прапорці, файл, змінна середовища)
    const beschadigdeChecksum =
      operatorBPub.slice(0, -1) + (operatorBPub.endsWith('q') ? 'p' : 'q');
    const ongeldigBestandPad = path.join(proefMap, 'ongeldig-extra.pub');
    writeFileSync(ongeldigBestandPad, `${operatorBPub}\nage1ongeldigesleutelzonderlengte\n`, 'utf8');

    const geweigerdUit1 = path.join(proefMap, 'geweigerd-1.sql.age');
    const geweigerdUit2 = path.join(proefMap, 'geweigerd-2.sql.age');
    const geweigerdUit3 = path.join(proefMap, 'geweigerd-3.sql.age');
    const geweigerdUit4 = path.join(proefMap, 'geweigerd-4.sql.age');

    const foutCliKort = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger', 'geen-geldige-age-sleutel', '--uit', geweigerdUit1],
      { input: 'SELECT 1;\n', encoding: 'utf8', env: schoonEnv },
    );
    const foutCliHoofdletters = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger', operatorBPub.toUpperCase(), '--uit', geweigerdUit2],
      { input: 'SELECT 1;\n', encoding: 'utf8', env: schoonEnv },
    );
    const foutCliChecksum = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger', beschadigdeChecksum, '--uit', geweigerdUit2],
      { input: 'SELECT 1;\n', encoding: 'utf8', env: schoonEnv },
    );
    const foutCliBestand = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger-bestand', ongeldigBestandPad, '--uit', geweigerdUit3],
      { input: 'SELECT 1;\n', encoding: 'utf8', env: schoonEnv },
    );
    const foutCliEnv = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--uit', geweigerdUit4],
      {
        input: 'SELECT 1;\n',
        encoding: 'utf8',
        env: { ...schoonEnv, AGE_EXTRA_ONTVANGERS: `${operatorBPub}, age1slecht000` },
      },
    );

    check(
      'Некоректні додаткові ключі (--extra-ontvanger, пошкоджена контрольна сума Bech32, --extra-ontvanger-bestand, AGE_EXTRA_ONTVANGERS) відхиляються з ненульовим кодом без запису архіву',
      foutCliKort.status !== 0
        && foutCliHoofdletters.status !== 0
        && foutCliChecksum.status !== 0
        && foutCliBestand.status !== 0
        && foutCliEnv.status !== 0
        && !existsSync(geweigerdUit1)
        && !existsSync(geweigerdUit2)
        && !existsSync(geweigerdUit3)
        && !existsSync(geweigerdUit4),
    );

    // 4. Потокове шифрування --stdin --uit для багатоблокового SQL-дампа (> 150 КіБ) без жодних відкритих .sql на диску
    const sqlRegels: string[] = [
      '-- Потокова запасна копія стенду CONNECT-001 (uk: перевірка відновлення без відкритого .sql / nl: herstelproef zonder open .sql)',
      'BEGIN;',
      "CREATE TABLE herstel_controle (id integer PRIMARY KEY, familie text NOT NULL, opmerking text NOT NULL);",
    ];
    for (let i = 1; i <= 1800; i += 1) {
      sqlRegels.push(
        `INSERT INTO herstel_controle (id, familie, opmerking) VALUES (${i}, 'родина-${i}', 'Запис потокової перевірки шифрування age №${i} · ҐЄІЇґєії · Stroomblokcontrole');`,
      );
    }
    sqlRegels.push('COMMIT;', '');
    const grootSqlBuffer = Buffer.from(sqlRegels.join('\n'), 'utf8');
    const grootSqlHash = sha256Hex(grootSqlBuffer);

    const stroomArchiefPad = path.join(proefMap, 'stand-stroom-proef.sql.age');
    const versleutelStroomRes = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger', operatorBPub, '--uit', stroomArchiefPad],
      { input: grootSqlBuffer, env: schoonEnv },
    );

    const archiefInhoud = existsSync(stroomArchiefPad) ? readFileSync(stroomArchiefPad) : Buffer.alloc(0);
    const kopTekst = archiefInhoud.subarray(0, Math.min(archiefInhoud.length, 512)).toString('latin1');
    const x25519Stanzas = kopTekst.match(/^-> X25519 [A-Za-z0-9+/]+$/gm) || [];

    let inspectStanzasOk = x25519Stanzas.length === 2;
    if (existsSync(ageInspectExe)) {
      const insp = spawnSync(ageInspectExe, ['--json', stroomArchiefPad], { encoding: 'utf8', env: schoonEnv });
      if (insp.status === 0) {
        const meta = JSON.parse(insp.stdout) as { stanza_types?: string[] };
        inspectStanzasOk =
          Array.isArray(meta.stanza_types)
          && meta.stanza_types.length === 2
          && meta.stanza_types[0] === 'X25519'
          && meta.stanza_types[1] === 'X25519';
      }
    }

    const openSqlNaVersleuteling = vindOpenSqlBestanden(proefMap);
    check(
      'Потокове шифрування --stdin --uit створює багатоблоковий архів age v1 із двома отримувачами X25519 (засновник + Оператор Б) та 0 відкритих .sql файлів на диску',
      versleutelStroomRes.status === 0
        && grootSqlBuffer.length > 150_000
        && archiefInhoud.length > grootSqlBuffer.length
        && kopTekst.startsWith('age-encryption.org/v1\n-> X25519 ')
        && inspectStanzasOk
        && openSqlNaVersleuteling.length === 0,
    );

    // 5. Розшифрування реальним age.exe ключем Оператора Б без приватного ключа засновника + перевірка межі блока 65536 Б і порожнього потоку
    const ontsleutelOperatorB = spawnSync(
      ageExe,
      ['-d', '-i', operatorBSleutelPad, stroomArchiefPad],
      { env: schoonEnv, maxBuffer: 16 * 1024 * 1024 },
    );
    const hersteldBuffer = Buffer.isBuffer(ontsleutelOperatorB.stdout)
      ? ontsleutelOperatorB.stdout
      : Buffer.from(String(ontsleutelOperatorB.stdout || ''), 'utf8');

    check(
      'Реальний age.exe -d -i operator-b.key успішно розшифровує потоковий архів без секретного ключа засновника зі 100 % збігом SHA-256',
      ontsleutelOperatorB.status === 0
        && hersteldBuffer.length === grootSqlBuffer.length
        && sha256Hex(hersteldBuffer) === grootSqlHash,
    );

    // Перевірка точної межі STREAM-блока 65536 байтів та порожнього потоку (0 байтів) через age.exe + AGE_EXTRA_ONTVANGERS і --extra-ontvanger-bestand
    const extraBestandPad = path.join(proefMap, 'extra-ontvangers.pub');
    writeFileSync(extraBestandPad, `# Додатковий файл отримувачів\n${operatorBPub}\n`, 'utf8');

    const exact64kBuffer = randomBytes(65536);
    const exact64kPad = path.join(proefMap, 'grens-65536.bin.age');
    const leegPad = path.join(proefMap, 'leeg-0.bin.age');

    const res64k = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger-bestand', extraBestandPad, '--uit', exact64kPad],
      {
        input: exact64kBuffer,
        env: { ...schoonEnv, AGE_EXTRA_ONTVANGERS: `${operatorGPub} , ${operatorBPub}` },
      },
    );
    const dec64kB = spawnSync(ageExe, ['-d', '-i', operatorBSleutelPad, exact64kPad], {
      env: schoonEnv,
      maxBuffer: 4 * 1024 * 1024,
    });
    const dec64kG = spawnSync(ageExe, ['-d', '-i', operatorGSleutelPad, exact64kPad], {
      env: schoonEnv,
      maxBuffer: 4 * 1024 * 1024,
    });

    const resLeeg = spawnSync(
      process.execPath,
      [scriptPad, '--stdin', '--extra-ontvanger', operatorBPub, '--uit', leegPad],
      { input: Buffer.alloc(0), env: schoonEnv },
    );
    const decLeeg = spawnSync(ageExe, ['-d', '-i', operatorBSleutelPad, leegPad], { env: schoonEnv });

    check(
      'Межа рівно 65536 байтів, порожній потік 0 байтів, --extra-ontvanger-bestand і перелік AGE_EXTRA_ONTVANGERS коректно розшифровуються через age.exe',
      res64k.status === 0
        && dec64kB.status === 0
        && Buffer.compare(Buffer.from(dec64kB.stdout), exact64kBuffer) === 0
        && dec64kG.status === 0
        && Buffer.compare(Buffer.from(dec64kG.stdout), exact64kBuffer) === 0
        && resLeeg.status === 0
        && decLeeg.status === 0
        && Buffer.from(decLeeg.stdout).length === 0,
    );

    // 6. Гарантована відмова розшифрування стороннім ключем В (buitenstaander-c.key)
    const ontsleutelBuitenstaanderC = spawnSync(
      ageExe,
      ['-d', '-i', buitenstaanderCSleutelPad, stroomArchiefPad],
      { env: schoonEnv, maxBuffer: 4 * 1024 * 1024 },
    );
    const cFoutTekst = Buffer.isBuffer(ontsleutelBuitenstaanderC.stderr)
      ? ontsleutelBuitenstaanderC.stderr.toString('utf8')
      : String(ontsleutelBuitenstaanderC.stderr || '');
    const cUitvoerLengte = Buffer.isBuffer(ontsleutelBuitenstaanderC.stdout)
      ? ontsleutelBuitenstaanderC.stdout.length
      : Buffer.byteLength(String(ontsleutelBuitenstaanderC.stdout || ''));

    check(
      'Сторонній ключ В (buitenstaander-c.key) гарантовано отримує відмову розшифрування age.exe з порожнім виводом і 0 відкритих .sql на диску',
      ontsleutelBuitenstaanderC.status !== 0
        && cUitvoerLengte === 0
        && /no identity matched/i.test(cFoutTekst)
        && vindOpenSqlBestanden(proefMap).length === 0,
    );
  } finally {
    rmSync(proefMap, { recursive: true, force: true });
  }

  return einde();
}
