// PCKOP-001 (etappe B): methoden om een pc te koppelen en de zuivere opdrachtgeneratoren erachter.
// Принцип: один протокол (одноразовий код → agent.mjs pair --code - → підписані команди), різні обгортки. Тут лише чисті функції;
// тест: tests/eenheid/pc-koppelen-20261204.test.ts. Gedrag op een echte Windows-/macOS-/Linux-machine moet nog in een aanvaardingstest worden bevestigd.
export type PcOs = 'windows' | 'macos' | 'linux';
export type MethodeStatus = 'beschikbaar' | 'binnenkort';
export type Handtekening = 'geen' | 'in-voorbereiding';
export type MethodeSoort = 'opdracht' | 'sessie' | 'handmatig' | 'bestand';

export type PcMethode = {
  id: string; os: PcOs | 'elk'; soort: MethodeSoort; status: MethodeStatus; handtekening: Handtekening;
  titel: [string, string]; uitleg: [string, string]; duur: [string, string];
};

const M = (id: string, os: PcMethode['os'], soort: MethodeSoort, status: MethodeStatus, titel: [string, string], uitleg: [string, string], duur: [string, string], handtekening: Handtekening = 'geen'): PcMethode =>
  ({ id, os, soort, status, handtekening, titel, uitleg, duur });

/** De volledige lijst: wat nog niet bestaat staat er eerlijk als «binnenkort» in (nooit als beschikbaar of ondertekend). */
export const PC_METHODEN: PcMethode[] = [
  M('win-snel', 'windows', 'opdracht', 'beschikbaar', ['Швидке підключення (PowerShell)', 'Snel koppelen (PowerShell)'], ['Одна команда: перевіряє Node.js, завантажує агента, підключає та запускає його при вході.', 'Eén opdracht: controleert Node.js, haalt de agent op, koppelt en start hem bij het aanmelden.'], ['≈ 2 хв', '≈ 2 min']),
  M('win-sessie', 'windows', 'sessie', 'beschikbaar', ['Лише на цей сеанс', 'Alleen deze sessie'], ['Агент працює, доки відкрите вікно; нічого не лишається в автозапуску.', 'De agent draait zolang het venster open is; er blijft niets in de autostart.'], ['≈ 2 хв', '≈ 2 min']),
  M('win-handmatig', 'windows', 'handmatig', 'beschikbaar', ['Покроково вручну', 'Stap voor stap handmatig'], ['Ви самі обираєте теки й дозволені команди.', 'U kiest zelf mappen en toegestane opdrachten.'], ['≈ 5 хв', '≈ 5 min']),
  M('win-msi', 'windows', 'bestand', 'binnenkort', ['Програма встановлення .msi', 'Installatieprogramma .msi'], ['Подвійне клацання; підпис — після рішення власника.', 'Dubbelklik; ondertekening volgt na besluit van de eigenaar.'], ['—', '—'], 'in-voorbereiding'),
  M('win-msix', 'windows', 'bestand', 'binnenkort', ['MSIX / Microsoft Store', 'MSIX / Microsoft Store'], ['Підписує Магазин; умови ще перевіряються.', 'De Store tekent; voorwaarden worden nog gecontroleerd.'], ['—', '—'], 'in-voorbereiding'),
  M('win-zip', 'windows', 'bestand', 'binnenkort', ['Переносний архів .zip', 'Draagbaar archief .zip'], ['Без встановлення: розпакувати й запустити.', 'Zonder installatie: uitpakken en starten.'], ['—', '—']),
  M('win-winget', 'windows', 'opdracht', 'binnenkort', ['winget', 'winget'], ['Встановлення однією командою winget.', 'Installatie met één winget-opdracht.'], ['—', '—']),
  M('mac-snel', 'macos', 'opdracht', 'beschikbaar', ['Швидке підключення (Термінал)', 'Snel koppelen (Terminal)'], ['Одна команда: завантажує агента, підключає та запускає при вході (launchd).', 'Eén opdracht: haalt de agent op, koppelt en start hem bij het aanmelden (launchd).'], ['≈ 2 хв', '≈ 2 min']),
  M('mac-sessie', 'macos', 'sessie', 'beschikbaar', ['Лише на цей сеанс', 'Alleen deze sessie'], ['Працює, доки відкрите вікно Термінала.', 'Draait zolang het Terminal-venster open is.'], ['≈ 2 хв', '≈ 2 min']),
  M('mac-handmatig', 'macos', 'handmatig', 'beschikbaar', ['Покроково вручну', 'Stap voor stap handmatig'], ['Ви самі обираєте теки й дозволені команди.', 'U kiest zelf mappen en toegestane opdrachten.'], ['≈ 5 хв', '≈ 5 min']),
  M('mac-pkg', 'macos', 'bestand', 'binnenkort', ['Пакет .pkg', 'Pakket .pkg'], ['Подвійне клацання; підпис — після рішення власника.', 'Dubbelklik; ondertekening volgt na besluit van de eigenaar.'], ['—', '—'], 'in-voorbereiding'),
  M('linux-snel', 'linux', 'opdracht', 'beschikbaar', ['Швидке підключення (термінал)', 'Snel koppelen (terminal)'], ['Одна команда: завантажує агента, підключає та запускає службою користувача systemd.', 'Eén opdracht: haalt de agent op, koppelt en start hem als systemd-gebruikersdienst.'], ['≈ 2 хв', '≈ 2 min']),
  M('linux-sessie', 'linux', 'sessie', 'beschikbaar', ['Лише на цей сеанс', 'Alleen deze sessie'], ['Працює, доки відкрите вікно термінала.', 'Draait zolang het terminalvenster open is.'], ['≈ 2 хв', '≈ 2 min']),
  M('linux-handmatig', 'linux', 'handmatig', 'beschikbaar', ['Покроково вручну', 'Stap voor stap handmatig'], ['Ви самі обираєте теки й дозволені команди.', 'U kiest zelf mappen en toegestane opdrachten.'], ['≈ 5 хв', '≈ 5 min']),
  M('linux-deb', 'linux', 'bestand', 'binnenkort', ['Пакет .deb', 'Pakket .deb'], ['Для Debian/Ubuntu.', 'Voor Debian/Ubuntu.'], ['—', '—']),
];

export const methodenVoor = (os: PcOs): PcMethode[] => PC_METHODEN.filter((m) => m.os === os || m.os === 'elk');
/** De eerste beschikbare snelle methode van het systeem: alleen een aanbeveling, er wordt niets verborgen. */
export const aanbevolen = (os: PcOs): string => methodenVoor(os).find((m) => m.soort === 'opdracht' && m.status === 'beschikbaar')?.id ?? methodenVoor(os).find((m) => m.status === 'beschikbaar')!.id;

export const CODE_PATROON = /^[A-Z0-9]{8}$/;
export const SERVER_PATROON = /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i;
export const SHA256_PATROON = /^[0-9a-f]{64}$/i;

/** Naam van het apparaat: geen aanhalingstekens, backticks, dollartekens, regeleinden of bedienings-tekens. */
export const veiligeNaam = (naam: string, standaard = 'Mijn pc'): string => naam.replace(/[\u0000-\u001f\u007f"'`$<>|&;\\]/g, '').trim().slice(0, 60) || standaard;
export const psQuote = (v: string): string => `'${v.replace(/'/g, "''")}'`;
export const shQuote = (v: string): string => `'${v.replace(/'/g, `'\\''`)}'`;

export type OpdrachtOpties = { methode: string; server: string; code: string; naam: string; sha256?: string | null };
export type OpdrachtFout = 'CODE_ONGELDIG' | 'SERVER_ONGELDIG' | 'SHA_ONGELDIG' | 'METHODE_ONBEKEND';

/** Geeft de tekst om te plakken, of een foutcode. Nooit een opdracht met een onvertrouwde waarde erin. */
export function bouwOpdracht(o: OpdrachtOpties): { tekst: string } | { fout: OpdrachtFout } {
  const m = PC_METHODEN.find((x) => x.id === o.methode);
  if (!m || m.status !== 'beschikbaar' || (m.soort !== 'opdracht' && m.soort !== 'sessie')) return { fout: 'METHODE_ONBEKEND' };
  if (!CODE_PATROON.test(o.code)) return { fout: 'CODE_ONGELDIG' };
  if (!SERVER_PATROON.test(o.server)) return { fout: 'SERVER_ONGELDIG' };
  if (o.sha256 && !SHA256_PATROON.test(o.sha256)) return { fout: 'SHA_ONGELDIG' };
  const naam = veiligeNaam(o.naam);
  const sessie = m.soort === 'sessie';
  if (m.os === 'windows') return { tekst: windowsOpdracht(o, naam, sessie) };
  return { tekst: unixOpdracht(o, naam, sessie, m.os as PcOs) };
}

function windowsOpdracht(o: OpdrachtOpties, naam: string, sessie: boolean): string {
  const r: string[] = [
    `$ErrorActionPreference = 'Stop'`,
    sessie ? `$dir = Join-Path $env:TEMP 'MijnRuimte-sessie'` : `$dir = Join-Path $env:LOCALAPPDATA 'MijnRuimte\\agent'`,
    `$deel = Join-Path $env:USERPROFILE 'Mijn Ruimte'`,
    `New-Item -ItemType Directory -Force $dir, $deel | Out-Null`,
    `if (-not (Get-Command node -ErrorAction SilentlyContinue)) { winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements; $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') }`,
    `if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 22+ ontbreekt of is niet gevonden. Installeer het eerst (nodejs.org) en plak de opdracht opnieuw. / Node.js 22+ не знайдено: спершу встановіть його (nodejs.org) і вставте команду знову.' }`,
    `Invoke-WebRequest ${psQuote(`${o.server}/downloads/agent.mjs`)} -OutFile (Join-Path $dir 'agent.mjs') -UseBasicParsing`,
  ];
  if (o.sha256) r.push(`if ((Get-FileHash (Join-Path $dir 'agent.mjs') -Algorithm SHA256).Hash -ne ${psQuote(o.sha256)}) { throw 'Controlesom van agent.mjs klopt niet; gestopt. / Контрольна сума agent.mjs не збігається; зупинено.' }`);
  r.push(`Set-Location $dir`, `${psQuote(o.code)} | node agent.mjs pair --server ${psQuote(o.server)} --code - --name ${psQuote(naam)} --root $deel`);
  if (sessie) r.push(`node agent.mjs run`);
  else r.push(
    `$a = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument 'agent.mjs run' -WorkingDirectory $dir`,
    `$t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME`,
    `Register-ScheduledTask -TaskName 'MijnRuimteAgent' -Action $a -Trigger $t -Force | Out-Null`,
    `Start-ScheduledTask -TaskName 'MijnRuimteAgent'`,
    `Write-Host 'Klaar: de agent draait en start bij elke aanmelding. / Готово: агент працює й стартує при кожному вході.'`,
  );
  return r.join('\n');
}

function unixOpdracht(o: OpdrachtOpties, naam: string, sessie: boolean, os: PcOs): string {
  const r: string[] = [
    `set -e`,
    sessie ? `DIR="$(mktemp -d)"` : `DIR="$HOME/.mijn-ruimte-agent"`,
    `DEEL="$HOME/Mijn Ruimte"`,
    `mkdir -p "$DIR" "$DEEL"`,
    `command -v node >/dev/null 2>&1 || { echo "Node.js 22+ ontbreekt. Installeer het eerst (nodejs.org). / Node.js 22+ не знайдено: спершу встановіть його."; exit 1; }`,
    `node -e 'process.exit(Number(process.versions.node.split(".")[0])>=22?0:1)' || { echo "Node.js is te oud (22+ nodig). / Node.js застарий (потрібно 22+)."; exit 1; }`,
    `curl -fsSL ${shQuote(`${o.server}/downloads/agent.mjs`)} -o "$DIR/agent.mjs"`,
  ];
  if (o.sha256) r.push(`{ command -v sha256sum >/dev/null 2>&1 && SOM="$(sha256sum "$DIR/agent.mjs" | cut -d' ' -f1)" || SOM="$(shasum -a 256 "$DIR/agent.mjs" | cut -d' ' -f1)"; }`, `[ "$SOM" = ${shQuote(o.sha256.toLowerCase())} ] || { echo "Controlesom klopt niet; gestopt. / Контрольна сума не збігається; зупинено."; exit 1; }`);
  r.push(`cd "$DIR"`, `printf '%s\\n' ${shQuote(o.code)} | node agent.mjs pair --server ${shQuote(o.server)} --code - --name ${shQuote(naam)} --root "$DEEL"`);
  if (sessie) { r.push(`node agent.mjs run`); return r.join('\n'); }
  if (os === 'macos') {
    r.push(
      `PL="$HOME/Library/LaunchAgents/nl.mijnruimte.agent.plist"`, `mkdir -p "$HOME/Library/LaunchAgents"`,
      `cat > "$PL" <<EOF`,
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">`,
      `<plist version="1.0"><dict><key>Label</key><string>nl.mijnruimte.agent</string>`,
      `<key>ProgramArguments</key><array><string>$(command -v node)</string><string>agent.mjs</string><string>run</string></array>`,
      `<key>WorkingDirectory</key><string>$DIR</string><key>RunAtLoad</key><true/><key>KeepAlive</key><true/></dict></plist>`,
      `EOF`,
      `launchctl unload "$PL" 2>/dev/null || true`, `launchctl load "$PL"`,
    );
  } else {
    r.push(
      `mkdir -p "$HOME/.config/systemd/user"`,
      `cat > "$HOME/.config/systemd/user/mijn-ruimte-agent.service" <<EOF`,
      `[Unit]`, `Description=Mijn Ruimte agent`, `[Service]`, `WorkingDirectory=$DIR`, `ExecStart=$(command -v node) agent.mjs run`, `Restart=on-failure`, `[Install]`, `WantedBy=default.target`,
      `EOF`,
      `systemctl --user daemon-reload`, `systemctl --user enable --now mijn-ruimte-agent.service`,
    );
  }
  r.push(`echo "Klaar: de agent draait en start bij elke aanmelding. / Готово: агент працює й стартує при кожному вході."`);
  return r.join('\n');
}
