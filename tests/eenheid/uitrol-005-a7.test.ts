// UITROL-005 (А7): усунення клінчу BASIS_VEROUDERD після відкату (terugdraaien / nazorg),
// очищення nazorg-rook, відновлення VORIGE при авто-відкаті та коректні tag + .gebeurtenissen.lock у mijn-ruimte-nazorg.sh.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checker } from './hulp/nep-google';

const BASH = process.platform === 'win32' && existsSync('C:\\Program Files\\Git\\bin\\bash.exe')
  ? 'C:\\Program Files\\Git\\bin\\bash.exe'
  : 'bash';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a7');
  const inst = readFileSync(resolve('deploy/installeer-app.sh'), 'utf8');
  const nazorg = readFileSync(resolve('deploy/uitrol/mijn-ruimte-nazorg.sh'), 'utf8');

  // 1. Static checks on installeer-app.sh & mijn-ruimte-nazorg.sh
  check('installeer-app.sh очищає nazorg-rook у installeren() і nazorg_markeren()',
    /nazorg-rook/.test(inst)
    && /nazorg_markeren\(\)[\s\S]*?nazorg-rook/.test(inst),
    'nazorg-rook не очищається перед новим вікном нагляду');

  check('terugdraaien() оновлює laatste-versie та laatste-commit після перемикання на попередній випуск',
    /terugdraaien\(\)[\s\S]*?(uitrol_staat_bijwerken|laatste-versie)/.test(inst),
    'terugdraaien() не оновлює laatste-versie/laatste-commit');

  check('activeren() зберігає і відновлює VORIGE при автоматичному відкаті',
    /vorige_bewaard|VORIGE_BEWAARD/.test(inst),
    'VORIGE перезаписується на сам поточний випуск при невдалій активації');

  check('mijn-ruimte-nazorg.sh читає UITROL-VERSIE для tag і використовує .gebeurtenissen.lock + атомарну заміну',
    nazorg.includes('UITROL-VERSIE') && nazorg.includes('.gebeurtenissen.lock'),
    'відсутні UITROL-VERSIE або .gebeurtenissen.lock у mijn-ruimte-nazorg.sh');

  // 2. Поведінковий bash-тест для terugdraaien() (оновлення laatste-versie/laatste-commit)
  const T = mkdtempSync(join(tmpdir(), 'mr-a7-'));
  try {
    const app = join(T, 'app');
    const rel = join(app, 'releases');
    const relA = join(rel, '20261210-002034');
    const relB = join(rel, '20261210-071000');
    mkdirSync(join(relA, 'dist-server'), { recursive: true });
    mkdirSync(join(relB, 'dist-server'), { recursive: true });
    const commitA = 'e61e57f0d700c1db17c46f0e85eb4e1bd542a26f';
    const commitB = 'd57c5c77a22826cfef1e0ba4aacca3a7edce355a';
    writeFileSync(join(relA, 'dist-server', 'start.mjs'), '// start A\n');
    writeFileSync(join(relB, 'dist-server', 'start.mjs'), '// start B\n');
    writeFileSync(join(relA, 'UITROL-VERSIE'), '20261210-002034\n');
    writeFileSync(join(relA, 'RELEASE-COMMIT'), `${commitA}\n`);
    writeFileSync(join(relB, 'UITROL-VERSIE'), '20261210-071000\n');
    writeFileSync(join(relB, 'RELEASE-COMMIT'), `${commitB}\n`);

    const staat = join(T, 'uitrol-staat');
    const status = join(T, 'status');
    mkdirSync(staat, { recursive: true });
    mkdirSync(status, { recursive: true });
    writeFileSync(join(staat, 'laatste-versie'), '20261210-071000\n');
    writeFileSync(join(staat, 'laatste-commit'), `${commitB}\n`);
    symlinkSync(relB, join(app, 'current'));
    const p = (s: string) => s.replace(/\\/g, '/');
    writeFileSync(join(app, 'VORIGE'), `${p(relA)}\n`);

    const bin = join(T, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'systemctl'), '#!/bin/bash\nexit 0\n');
    chmodSync(join(bin, 'systemctl'), 0o755);

    const fn = (naam: string) => {
      const m = new RegExp(`^${naam}\\(\\) \\{[\\s\\S]*?^\\}`, 'm').exec(inst);
      return m ? m[0] : '';
    };
    const oneliner = (naam: string) => {
      const m = new RegExp(`^${naam}\\(\\) \\{.*\\}$`, 'm').exec(inst);
      return m ? m[0] : '';
    };

    const helperFn = fn('uitrol_staat_bijwerken');
    const script = [
      'set -euo pipefail',
      'melding() { :; }',
      'waarschuwing() { :; }',
      'fout() { echo "FOUT: $*" >&2; exit 1; }',
      'vereis_root() { :; }',
      'vergrendel() { :; }',
      'gezond() { return 0; }',
      'noteer_ssh() { return 0; }',
      'mcp_deur_bijwerken() { return 0; }',
      `APP_ROOT="${p(app)}"; RELEASES="${p(rel)}"; HUIDIG="${p(app)}/current"; VORIGE_BESTAND="${p(app)}/VORIGE"; DIENST=mijn-ruimte.service`,
      `MIJN_RUIMTE_UITROL_STAAT_DIR="${p(staat)}"`,
      oneliner('actieve_release'),
      fn('pakket_versie'),
      fn('commit_van'),
      process.platform === 'win32'
        ? `omzetten() { rm -rf "$HUIDIG"; ln -sfn "$1" "$HUIDIG" 2>/dev/null || mkdir -p "$HUIDIG"; }`
        : fn('omzetten'),
      helperFn,
      fn('terugdraaien'),
      'terugdraaien',
    ].filter(Boolean).join('\n');

    const r = spawnSync(BASH, ['-c', script], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:/usr/bin:/bin` },
    });
    const lv = existsSync(join(staat, 'laatste-versie')) ? readFileSync(join(staat, 'laatste-versie'), 'utf8').trim() : '';
    const lc = existsSync(join(staat, 'laatste-commit')) ? readFileSync(join(staat, 'laatste-commit'), 'utf8').trim() : '';
    check('живе виконання terugdraaien(): оновлює laatste-versie та laatste-commit на відкочений випуск A',
      r.status === 0 && lv === '20261210-002034' && lc === commitA,
      `status=${r.status} lv=${lv} lc=${lc} stderr=${r.stderr}`);
  } finally {
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
