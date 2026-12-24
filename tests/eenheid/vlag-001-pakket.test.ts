// VLAG-001 (B-027): перевірка обов'язкових прапорців нововведень під час складання пакета.
// Тест перевіряє поведінку controleerFunctievlaggen та автозаповнення UITROL-MANIFEST.json у maakOverdrachtPakket.
// VLAG-001: gedrag van de verplichte-vlaggencontrole en auto-invullen van UITROL-MANIFEST.json in maakOverdrachtPakket.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { controleerFunctievlaggen, maakOverdrachtPakket } from '../../scripts/orch/pakket.mjs';
import { valideerManifest } from '../../shared/uitrol-manifest';
import { manifestVoor } from '../bouwstenen/uitrol/manifest-voorbeeld';
import { checker } from './hulp/nep-google';

type Zaak = { code: string; ernst: string };

export async function main(): Promise<number> {
  const { check, einde } = checker('vlag-001-pakket');
  const beleid = JSON.parse(readFileSync('orchestratie/beleid.json', 'utf8'));
  const versie = '20261124-100000';
  const goedeMigratie = "INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard) VALUES ('proef-functie-v1', 'Proef', false, false) ON CONFLICT (sleutel) DO NOTHING;";
  const bestanden: Record<string, string> = {
    'migrations/0999_proef.sql': goedeMigratie,
    'migrations/0998_aan.sql': "INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard) VALUES ('proef-aan-v1', 'Proef', true, true) ON CONFLICT (sleutel) DO NOTHING;",
    'src/proef/Functie.tsx': "const v = useVlag('proef-functie-v1', false);",
  };
  const lees = (p: string) => bestanden[p] ?? null;
  const codes = (z: Zaak[]) => z.map((x) => `${x.ernst}:${x.code}`).join(',');
  const heeftFout = (z: Zaak[], code: string) => z.some((x) => x.ernst === 'fout' && x.code === code);

  check('beleid: functievlaggen verplicht en gekoppeld aan B-027', beleid.functievlaggen?.verplicht === true && beleid.functievlaggen?.besluit === 'B-027', String(beleid.functievlaggen?.besluit));

  // 1. Пакет змінює код без прапорця → відмова VLAG_ONTBREEKT.
  const z1 = controleerFunctievlaggen({ beleid, manifest: {}, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('gedragswijziging zonder vlag → VLAG_ONTBREEKT', heeftFout(z1, 'VLAG_ONTBREEKT'), codes(z1));

  // 2. Лише документація й тести → без вимоги.
  const z2 = controleerFunctievlaggen({ beleid, manifest: {}, paden: ['docs/a.md', 'tests/eenheid/x.test.ts', 'README.md'], lees, versie }) as Zaak[];
  check('alleen documentatie en tests → geen eis', z2.length === 0, codes(z2));

  // 3. Старі пакети (до vanafVersie) не перевіряються.
  const z3 = controleerFunctievlaggen({ beleid, manifest: {}, paden: ['src/proef/Functie.tsx'], lees, versie: '20261122-120000' }) as Zaak[];
  check('oudere versie dan vanafVersie → niet gecontroleerd', z3.length === 0, codes(z3));

  // 4. Правильний прапорець: типово вимкнений, ON CONFLICT, використовується в коді → без зауважень.
  const z4 = controleerFunctievlaggen({ beleid, manifest: { functievlaggen: [{ sleutel: 'proef-functie-v1', migratie: '0999_proef.sql' }] }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('juiste vlag (standaard uit, ON CONFLICT, gebruikt) → geen zaken', z4.length === 0, codes(z4));

  // 5. Прапорець типово ввімкнений → VLAG_STANDAARD_AAN.
  const z5 = controleerFunctievlaggen({ beleid, manifest: { functievlaggen: [{ sleutel: 'proef-aan-v1', migratie: '0998_aan.sql' }] }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('vlag standaard aan → VLAG_STANDAARD_AAN', heeftFout(z5, 'VLAG_STANDAARD_AAN'), codes(z5));

  // 6. Міграції немає → VLAG_ZONDER_MIGRATIE.
  const z6 = controleerFunctievlaggen({ beleid, manifest: { functievlaggen: [{ sleutel: 'proef-functie-v1', migratie: '0997_ontbreekt.sql' }] }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('ontbrekende migratie → VLAG_ZONDER_MIGRATIE', heeftFout(z6, 'VLAG_ZONDER_MIGRATIE'), codes(z6));

  // 7. Недійсна назва прапорця → VLAG_SLEUTEL_ONGELDIG.
  const z7 = controleerFunctievlaggen({ beleid, manifest: { functievlaggen: [{ sleutel: 'Proef_Functie', migratie: '0999_proef.sql' }] }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('ongeldige sleutel → VLAG_SLEUTEL_ONGELDIG', heeftFout(z7, 'VLAG_SLEUTEL_ONGELDIG'), codes(z7));

  // 8. Вузький виняток із дозволеною причиною й поясненням → лише попередження.
  const z8 = controleerFunctievlaggen({ beleid, manifest: { zonderVlag: { reden: 'herstel', toelichting: 'Виправлення вади без нової поведінки' } }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('zonderVlag herstel met toelichting → alleen waarschuwing', z8.length === 1 && z8[0].ernst === 'waarschuwing' && z8[0].code === 'VLAG_UITZONDERING', codes(z8));

  // 9. Виняток із недозволеною причиною або без пояснення → відмова.
  const z9 = controleerFunctievlaggen({ beleid, manifest: { zonderVlag: { reden: 'haast', toelichting: 'Немає часу на прапорець' } }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  const z9b = controleerFunctievlaggen({ beleid, manifest: { zonderVlag: { reden: 'herstel', toelichting: 'коротко' } }, paden: ['src/proef/Functie.tsx'], lees, versie }) as Zaak[];
  check('zonderVlag met ongeldige reden of te korte toelichting → VLAG_ONTBREEKT', heeftFout(z9, 'VLAG_ONTBREEKT') && heeftFout(z9b, 'VLAG_ONTBREEKT'), `${codes(z9)} | ${codes(z9b)}`);

  // 10. Архівний прапорець (> 30 днів), який досі згадується у змінених файлах коду → лише попередження VLAG_OPRUIMEN (не блокує випуск).
  const oudBestanden: Record<string, string> = {
    ...bestanden,
    'migrations/0996_archief.sql': "UPDATE app.feature_flags SET gearchiveerd_op = '2026-10-01T00:00:00Z' WHERE sleutel = 'oude-archief-vlag';",
    'src/proef/Oud.tsx': "const v = useVlag('proef-functie-v1', false) || useVlag('oude-archief-vlag', false);",
  };
  const z10 = controleerFunctievlaggen({
    beleid,
    manifest: { functievlaggen: [{ sleutel: 'proef-functie-v1', migratie: '0999_proef.sql' }] },
    paden: ['src/proef/Oud.tsx', 'migrations/0996_archief.sql'],
    lees: (p: string) => oudBestanden[p] ?? null,
    versie: '20261124-100000',
  }) as Zaak[];
  check(
    'gearchiveerde vlag (> 30 dagen) nog in gewijzigde code → niet-blokkerende waarschuwing VLAG_OPRUIMEN',
    z10.length === 1 && z10[0].ernst === 'waarschuwing' && z10[0].code === 'VLAG_OPRUIMEN' && !heeftFout(z10, 'VLAG_OPRUIMEN'),
    codes(z10),
  );

  // 11. Автозаповнення aangemaakt і herkomst у UITROL-MANIFEST.json при --manifest без цих полів (усунення VOORCONTROLE_MISLUKT: manifest).
  if (spawnSync('git', ['--version']).error) {
    console.log('overgeslagen: git ontbreekt voor manifest-auto-test');
    return einde();
  }
  const repoDir = mkdtempSync(join(tmpdir(), 'vlag-manifest-repo-'));
  const uitDir = mkdtempSync(join(tmpdir(), 'vlag-manifest-uit-'));
  try {
    const kopieer = (rel: string) => cpSync(rel, join(repoDir, rel), { recursive: true });
    for (const rel of ['AGENTS.md', ...(beleid.adapters?.bestanden ?? []), 'scripts/orch.mjs', 'scripts/orch', 'orchestratie/beleid.json', 'orchestratie/BESLUITEN.md', 'orchestratie/eigenaar-ondertekenaars', 'orchestratie/sjablonen', 'deploy/uitrol/maak-voorstelpakket.sh']) {
      kopieer(rel);
    }
    writeFileSync(join(repoDir, 'deploy/installeer-app.sh'), '#!/bin/bash\necho stub\n');
    mkdirSync(join(repoDir, 'src'), { recursive: true });
    writeFileSync(join(repoDir, 'src/basis.ts'), 'export const basis = 1;\n');
    writeFileSync(join(repoDir, 'orchestratie/wachtrij.json'), JSON.stringify({ schema: 1, integratieTak: 'integratie', integratieHoofd: null, bezig: null, wachtrij: [] }, null, 2));
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@t.invalid', '-c', 'user.name=Test', ...a], { cwd: repoDir, encoding: 'utf8' }).trim();
    const orchRun = (...a: string[]) => execFileSync(process.execPath, [join(repoDir, 'scripts/orch.mjs'), ...a], { cwd: repoDir, encoding: 'utf8', env: { ...process.env, ORCH_SLA_LEVENDE_VERSIE_OVER: '1' } });
    git('init', '-q', '-b', 'integratie');
    orchRun('vergrendel');
    orchRun('context');
    git('add', '-A');
    git('commit', '-q', '-m', 'basis');
    const basisSha = git('rev-parse', 'HEAD');
    writeFileSync(join(repoDir, 'orchestratie/geinstalleerd.json'), JSON.stringify({ schema: 1, versie: '20261124-090000', bronCommit: basisSha, bron: 'eigenaar', op: '2026-11-24T09:00:00Z' }, null, 2));
    git('add', '-A');
    git('commit', '-q', '-m', 'geinstalleerd');
    const takBasisSha = git('rev-parse', 'HEAD');
    orchRun('taak-start', '--id', 'TST-001', '--agent', 'claude', '--basis', takBasisSha, '--tak', 'feature/tst-001-20261124-100000', '--omschrijving', 'Тест автозаповнення aangemaakt і herkomst у маніфесті');
    git('checkout', '-q', '-b', 'feature/tst-001-20261124-100000');
    writeFileSync(join(repoDir, 'src/basis.ts'), 'export const basis = 2;\n');
    mkdirSync(join(repoDir, 'orchestratie/ontwikkelarchieven'), { recursive: true });
    writeFileSync(join(repoDir, 'orchestratie/ontwikkelarchieven/TST-001.json'), `${JSON.stringify({
      schema: 1, taakId: 'TST-001', datum: '2026-11-24', taal: 'uk',
      titel: 'TST-001 · Тест автозаповнення маніфесту',
      opdracht: 'Перевірка автоматичного заповнення aangemaakt та herkomst при збиранні пакета через orch pakket.',
      tijdlijn: ['Додано правку src/basis.ts'], keuzes: ['Виняток herstel'], wijzigingen: ['src/basis.ts'],
      controles: ['valideerManifest'], bronnen: ['test'], beperkingen: ['ізольований стенд'],
      privacy: { geheimenUitgesloten: true },
    }, null, 2)}\n`);
    git('add', '-A');
    git('commit', '-q', '-m', 'TST-001: test manifest autofill');
    const headSha = git('rev-parse', 'HEAD');
    const kaalManifest = JSON.parse(manifestVoor('20261124-100000', {
      auteur: 'Тарасевич Павло (pavlo@tarasevych.com)',
      zonderVlag: { reden: 'herstel', toelichting: 'Тест автозаповнення обов’язкових полів маніфесту' },
      deelnemers: [
        { soort: 'mens', naam: 'Тарасевич Павло (pavlo@tarasevych.com)', rollen: ['auteur'] },
        { soort: 'ai', naam: 'claude', platform: 'Claude Code', tool: 'CLI', model: { id: 'claude-opus-4-6', versie: '20260205', bron: 'omgeving' }, rollen: ['ontwikkeling', 'verpakken'] },
      ],
    }));
    delete kaalManifest.aangemaakt;
    delete kaalManifest.herkomst;
    const manifestPad = join(uitDir, 'manifest-zonder-tijd-en-herkomst.json');
    writeFileSync(manifestPad, JSON.stringify(kaalManifest, null, 2));
    const repoBeleid = JSON.parse(readFileSync(join(repoDir, 'orchestratie/beleid.json'), 'utf8'));
    const repoLock = JSON.parse(readFileSync(join(repoDir, 'orchestratie/regels.lock.json'), 'utf8'));
    const pakRes = maakOverdrachtPakket({
      wortel: repoDir, beleid: repoBeleid, lock: repoLock, taakId: 'TST-001',
      auteur: 'Тарасевич Павло (pavlo@tarasevych.com)', versie: '20261124-120000',
      uit: uitDir, manifestPad, slaLevendeVersieOver: true,
    });
    const pakFouten = (pakRes.zaken ?? []).filter((x: Zaak) => x.ernst === 'fout');
    const rawManifest = pakRes.tarPad
      ? execFileSync('tar', ['-xzOf', pakRes.tarPad, 'mijn-ruimte-20261124-120000/UITROL-MANIFEST.json'], { encoding: 'utf8' })
      : '';
    const gevalideerd = valideerManifest(rawManifest, '20261124-120000');
    check(
      'maakOverdrachtPakket auto-vult ontbrekende aangemaakt en herkomst aan voor valideerManifest',
      pakFouten.length === 0
      && !!pakRes.tarPad
      && gevalideerd.fouten.length === 0
      && !!gevalideerd.manifest
      && !Number.isNaN(Date.parse(gevalideerd.manifest.aangemaakt))
      && gevalideerd.manifest.herkomst.includes(headSha)
      && gevalideerd.manifest.herkomst.includes('20261124-090000'),
      `pakFouten=${JSON.stringify(pakFouten)} manifestFouten=${JSON.stringify(gevalideerd.fouten)}`,
    );
  } finally {
    rmSync(repoDir, { recursive: true, force: true });
    rmSync(uitDir, { recursive: true, force: true });
  }

  return einde();
}
