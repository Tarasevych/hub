// EXT095-001: правило зберігання запасних копій (5 найновіших, серед них щонайменше 2 вдалі; з приймачем видаляються лише надіслані)
// і перевірка сценарію надсилання. nl: bewaarregel back-ups (5 nieuwste, waarvan minstens 2 geslaagd; met doel alleen doorgestuurde wissen).
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';

const GEBRUIKT_WSL = process.platform === 'win32' && existsSync('C:\\Windows\\System32\\bash.exe');
const BASH = GEBRUIKT_WSL ? 'C:\\Windows\\System32\\bash.exe' : 'bash';
const naarBashPad = (p: string) => p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_m, d: string) => (GEBRUIKT_WSL ? `/mnt/${d.toLowerCase()}` : `/${d.toLowerCase()}`));

const SCRIPT = `#!/usr/bin/env bash
set -e
T=$(mktemp -d); mk(){ mkdir "$T/$1"; [ "$2" = 1 ] && { touch "$T/$1/KLAAR"; echo x > "$T/$1/SHA256SUMS"; }; [ "$3" = 1 ] && touch "$T/$1/DOORGESTUURD"; true; }
mk 20261201-0 1 1; mk 20261202-0 1 0; mk 20261203-0 1 1; for n in 4 5 6 7 8; do mk 2026120$n-0 0 0; done
echo x > "$T/cfg"; BACKUP_DIR="$T"; DOEL_CONFIG="$T/cfg"
eval "$(tr -d '\\015' < deploy/backup-maken.sh | sed -n '/^snoei() {/,/^}/p')"
snoei 5 >/dev/null; echo A:$(ls "$T" | grep -c '^2026')
rm -rf "$T"
`;

export async function main(): Promise<number> {
  const { check, einde } = checker('backup-doorsturen-20261204');
  const tmpDir = mkdtempSync(join(tmpdir(), 'mr-doorsturen-'));
  let r: ReturnType<typeof spawnSync>;
  try {
    const scriptPad = join(tmpDir, 'test.sh');
    writeFileSync(scriptPad, SCRIPT);
    chmodSync(scriptPad, 0o755);
    r = spawnSync(BASH, [naarBashPad(scriptPad)], { encoding: 'utf8' });
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
  check('normaal met doel: 7 mappen blijven (01 doorgestuurd en overtollig is weg, 02 niet doorgestuurd blijft)', String(r.stdout || '').includes('A:7'), String(r.stderr || ''));
  check('geen automatische noodsnoei bij te weinig ruimte: stopt met ONVOLDOENDE_RUIMTE', !readFileSync('deploy/backup-maken.sh', 'utf8').includes('Noodsnoei') && readFileSync('deploy/backup-maken.sh', 'utf8').includes('ONVOLDOENDE_RUIMTE'));
  const d = readFileSync('deploy/backup-doorsturen.sh', 'utf8');
  check('doorsturen: markeert pas na gelijke grootte', /\[ "\$extern" = "\$lokaal" \]/.test(d) && d.includes('DOORGESTUURD'));
  check('doorsturen: strikte controle van hostsleutel en geen wachtwoordvraag', d.includes('StrictHostKeyChecking=yes') && d.includes('BatchMode=yes'));
  check('doorsturen: zonder instelling geen actie', d.includes('niets te doen'));
  for (const f of ['deploy/backup-doorsturen.sh', 'deploy/backup-maken.sh']) {
    check(`bash -n ${f}`, spawnSync(BASH, ['-n', f]).status === 0);
    check(`geen verboden letters in ${f}`, !/[ЁёЪъЫыЭэ]/.test(readFileSync(f, 'utf8')));
  }
  return einde();
}
