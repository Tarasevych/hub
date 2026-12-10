// PCKOP-001 етап B: каталог способів і генератори команд підключення ПК (чисті функції) + імітований запуск сценарію для Linux/macOS.
// nl: methodecatalogus en opdrachtgeneratoren voor het koppelen van een pc; het Windows-script is hier alleen statisch gecontroleerd
// (niet uitgevoerd op een echte Windows-machine: dat blijft een aanvaardingstest voor de eigenaar).
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { PC_METHODEN, aanbevolen, bouwOpdracht, methodenVoor, veiligeNaam } from '../../shared/pc-koppelen';

const SERVER = 'https://mcp.tarasevych.com';
const SHA = 'a'.repeat(64);
const tekstVan = (r: ReturnType<typeof bouwOpdracht>): string => ('tekst' in r ? r.tekst : '');

export async function main(): Promise<number> {
  const { check, einde } = checker('pc-koppelen-20261204');

  check('elk systeem heeft een aanbevolen beschikbare methode', (['windows', 'macos', 'linux'] as const).every((os) => methodenVoor(os).some((m) => m.id === aanbevolen(os) && m.status === 'beschikbaar')));
  check('«eigenaar-nodig» geeft nooit een opdracht', PC_METHODEN.filter((m) => m.status === 'eigenaar-nodig').every((m) => 'fout' in bouwOpdracht({ methode: m.id, server: SERVER, code: 'ABCD2345', naam: 'x' })));
  check('nog niet bestaande methoden zijn nooit als ondertekend gemarkeerd', PC_METHODEN.every((m) => m.handtekening !== ('ondertekend' as never)));
  check('ongeldige code wordt geweigerd', 'fout' in bouwOpdracht({ methode: 'win-snel', server: SERVER, code: 'abc; rm -rf', naam: 'x' }));
  check('onveilige server wordt geweigerd', 'fout' in bouwOpdracht({ methode: 'win-snel', server: 'http://evil.example', code: 'ABCD2345', naam: 'x' }) && 'fout' in bouwOpdracht({ methode: 'linux-snel', server: 'https://a.b/pad; id', code: 'ABCD2345', naam: 'x' }));
  check('ongeldige controlesom wordt geweigerd', 'fout' in bouwOpdracht({ methode: 'linux-snel', server: SERVER, code: 'ABCD2345', naam: 'x', sha256: 'zz' }));
  check('naam: gevaarlijke tekens verdwijnen', veiligeNaam('a"b\'c`d$e;f|g&h') === 'abcdefgh' && veiligeNaam('   ') === 'Mijn pc');

  const win = tekstVan(bouwOpdracht({ methode: 'win-snel', server: SERVER, code: 'ABCD2345', naam: "Pc van O'Neil", sha256: SHA }));
  check('windows snel: code via de pijp (stdin), niet als argument', /'ABCD2345' \| node agent\.mjs pair --server 'https:\/\/mcp\.tarasevych\.com' --code - /.test(win) && !/--code ABCD2345/.test(win));
  check('windows snel: eigen map «Mijn Ruimte» als enige toegang', /--root \$deel/.test(win) && win.includes("'Mijn Ruimte'") && (win.match(/--root /g) ?? []).length === 1);
  check('windows snel: controlesom van agent.mjs wordt gecontroleerd', win.includes("Get-FileHash") && win.includes(`'${SHA}'`));
  check('windows snel: taak voor de eigen gebruiker, zonder verhoogde rechten', win.includes('-AtLogOn -User $env:USERNAME') && !/RunLevel Highest|SYSTEM|-Verb RunAs/i.test(win));
  check('windows snel: naam met apostrof veilig geciteerd', win.includes("--name 'Pc van ONeil'"));
  const winSessie = tekstVan(bouwOpdracht({ methode: 'win-sessie', server: SERVER, code: 'ABCD2345', naam: 'x' }));
  check('windows sessie: geen taak in de planner, agent loopt in het venster', !winSessie.includes('Register-ScheduledTask') && winSessie.trimEnd().endsWith('node agent.mjs run'));

  for (const id of ['mac-snel', 'mac-sessie', 'linux-snel', 'linux-sessie']) {
    const t = tekstVan(bouwOpdracht({ methode: id, server: SERVER, code: 'ABCD2345', naam: "x'y", sha256: SHA }));
    check(`${id}: syntaxis geldig (bash -n)`, spawnSync('bash', ['-n'], { input: t }).status === 0);
    check(`${id}: code via stdin en eigen map`, t.includes("printf '%s\\n' 'ABCD2345' | node agent.mjs pair") && t.includes('--code -') && t.includes('--root "$DEEL"'));
  }
  const linuxSnel = tekstVan(bouwOpdracht({ methode: 'linux-snel', server: SERVER, code: 'ABCD2345', naam: 'x' }));
  check('linux snel: systemd-gebruikersdienst, geen sudo', linuxSnel.includes('systemctl --user enable --now') && !/sudo/.test(linuxSnel));
  check('mac snel: launchd in de eigen map', tekstVan(bouwOpdracht({ methode: 'mac-snel', server: SERVER, code: 'ABCD2345', naam: 'x' })).includes('~/Library/LaunchAgents') || tekstVan(bouwOpdracht({ methode: 'mac-snel', server: SERVER, code: 'ABCD2345', naam: 'x' })).includes('$HOME/Library/LaunchAgents'));

  // Nagebootste uitvoering van «linux-sessie» met een neppe node en curl: controleert de volgorde en de controlesom.
  const dir = mkdtempSync(join(tmpdir(), 'pck-'));
  const bin = join(dir, 'bin'); spawnSync('mkdir', ['-p', bin, join(dir, 'home')]);
  writeFileSync(join(bin, 'node'), '#!/bin/sh\nif [ "$1" = "-e" ]; then exit 0; fi\necho "NODE $*"; cat >/dev/null 2>&1 || true\n');
  writeFileSync(join(bin, 'curl'), '#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = "-o" ] && out="$2"; shift; done\necho agent > "$out"\n');
  chmodSync(join(bin, 'node'), 0o755); chmodSync(join(bin, 'curl'), 0o755);
  const gesla = (sha: string) => spawnSync('bash', ['-c', tekstVan(bouwOpdracht({ methode: 'linux-sessie', server: SERVER, code: 'ABCD2345', naam: 'x', sha256: sha }))], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: join(dir, 'home') }, encoding: 'utf8' });
  const som = spawnSync('sh', ['-c', `printf 'agent\\n' | sha256sum | cut -d' ' -f1`], { encoding: 'utf8' }).stdout.trim();
  const goed = gesla(som); const fout = gesla(SHA);
  check('nagebootst: juiste controlesom → pair en run worden gestart', goed.status === 0 && /NODE agent\.mjs pair .*--code -/.test(goed.stdout) && /NODE agent\.mjs run/.test(goed.stdout));
  check('nagebootst: foute controlesom → gestopt vóór pair', fout.status !== 0 && !/NODE agent\.mjs pair/.test(fout.stdout));

  for (const f of ['shared/pc-koppelen.ts', 'src/pc-koppelen/PcKoppelenKeuze.tsx', 'src/pc-koppelen/pc-koppelen.css']) check(`geen verboden letters in ${f}`, !/[ЁёЪъЫыЭэ]/.test(readFileSync(f, 'utf8')));
  return einde();
}
