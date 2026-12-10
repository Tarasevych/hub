// ПАІ-БРАУЗЕР крок 3: способи підключення ПК без «binnenkort». .zip і .deb справді збираються; .msi/.msix/.pkg/winget — «потрібен власник» з причиною.
// PAI-BROWSER stap 3: pc-koppelmethoden zonder «binnenkort». .zip en .deb worden echt gebouwd; .msi/.msix/.pkg/winget — «eigenaar nodig» met reden.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PC_METHODEN, echteStatus, pakketStappen, type PakketStand } from '../../shared/pc-koppelen';
import { readZipEntries } from '../../scripts/extensie-lib.mjs';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('pc-pakketten-20261210');
  check('geen enkele methode meer «binnenkort»', PC_METHODEN.every((m) => (m.status as string) !== 'binnenkort'));
  const nodig = PC_METHODEN.filter((m) => m.status === 'eigenaar-nodig');
  check('«eigenaar-nodig» = precies msi, msix, winget, pkg, elk met reden en stappen (uk+nl)', nodig.map((m) => m.id).sort().join() === 'mac-pkg,win-msi,win-msix,win-winget'
    && nodig.every((m) => !!m.nodig?.[0] && !!m.nodig?.[1] && (m.stappen?.length ?? 0) >= 2));
  const zipM = PC_METHODEN.find((m) => m.id === 'win-zip')!, debM = PC_METHODEN.find((m) => m.id === 'linux-deb')!, msi = PC_METHODEN.find((m) => m.id === 'win-msi')!;
  check('zip en deb zijn beschikbaar in de lijst', zipM.status === 'beschikbaar' && debM.status === 'beschikbaar');
  check('echte stand: zonder build-gegevens is een pakket NIET beschikbaar', echteStatus(zipM, null).status === 'eigenaar-nodig');
  const gebouwd: Record<string, PakketStand> = { 'win-zip': { status: 'beschikbaar', file: 'a.zip' }, 'win-msi': { status: 'beschikbaar', file: 'mijn-ruimte-agent.msi' } };
  check('echte stand: gebouwd pakket beschikbaar; ondertekende .msi van de eigenaar wordt beschikbaar', echteStatus(zipM, gebouwd).status === 'beschikbaar' && echteStatus(msi, gebouwd).status === 'beschikbaar');
  check('opdrachtmethoden blijven zoals ze zijn', echteStatus(PC_METHODEN.find((m) => m.id === 'win-snel')!, null).status === 'beschikbaar');
  const st = pakketStappen(debM, { server: 'https://mcp.tarasevych.com', code: 'ABCD2345', naam: 'Pc "x"; rm -rf', file: 'p.deb' });
  check('deb-stappen: code en server gequote, naam zonder gevaarlijke tekens', st[1][0].includes("printf 'ABCD2345'") && !st[1][0].includes('"x"') && !st[1][0].includes(';'));

  // echte build naar een tijdelijke map
  const uit = mkdtempSync(join(tmpdir(), 'pc-pakketten-'));
  execFileSync(process.execPath, ['scripts/bouw-extensie.mjs'], { env: { ...process.env, MR_DIST_DIR: uit }, stdio: 'pipe' });
  const versie = JSON.parse(readFileSync(join(uit, 'downloads', 'extension-version.json'), 'utf8')) as { pcPakketten: Record<string, PakketStand & { verwacht?: string }>; agent: { version: string } };
  const pk = versie.pcPakketten;
  check('build: zip en deb gepubliceerd met controlesom', pk['win-zip']?.status === 'beschikbaar' && /^[0-9a-f]{64}$/.test(pk['win-zip'].sha256 || '') && pk['linux-deb']?.status === 'beschikbaar');
  check('build: msi/msix/pkg/winget eerlijk «eigenaar-nodig» met wat de server zoekt', ['win-msi', 'win-msix', 'mac-pkg', 'win-winget'].every((k) => pk[k]?.status === 'eigenaar-nodig' && !!pk[k]?.verwacht));
  const zipBuf = readFileSync(join(uit, 'downloads', pk['win-zip'].file!));
  const namen = (readZipEntries(zipBuf) as Array<{ name: string; data: Buffer }>);
  const cmd = namen.find((e) => e.name === 'Koppelen-MijnRuimte.cmd')?.data.toString('utf8') ?? '';
  check('zip: agent.mjs + Koppelen-MijnRuimte.cmd + LEESMIJ.txt', ['agent.mjs', 'Koppelen-MijnRuimte.cmd', 'LEESMIJ.txt'].every((n) => namen.some((e) => e.name === n)));
  check('zip: cmd zonder plaatshouders, met de som van agent.mjs, CRLF', !cmd.includes('@@') && /\$verwacht = '[0-9A-F]{64}'/.test(cmd) && cmd.includes('\r\n'));
  const debPad = join(uit, 'downloads', pk['linux-deb'].file!);
  if (spawnSync('dpkg-deb', ['--version']).status === 0) {
    const info = execFileSync('dpkg-deb', ['-f', debPad, 'Package', 'Version', 'Depends']).toString();
    const lijst = execFileSync('dpkg-deb', ['-c', debPad]).toString();
    check('deb: dpkg-deb leest het pakket (naam, versie = agent, nodejs)', info.includes('mijn-ruimte-agent') && info.includes(versie.agent.version) && info.includes('nodejs'));
    check('deb: agent, starter (755) en systemd-gebruikersdienst', lijst.includes('./opt/mijn-ruimte-agent/agent.mjs') && /-rwxr-xr-x .*\.\/usr\/bin\/mijn-ruimte-agent/.test(lijst) && lijst.includes('mijn-ruimte-agent.service'));
  } else check('deb: bestand bestaat (dpkg-deb ontbreekt op deze machine)', existsSync(debPad));
  return einde();
}
