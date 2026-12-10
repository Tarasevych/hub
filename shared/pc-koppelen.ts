// PCKOP-001 (etappe B): methoden om een pc te koppelen en de zuivere opdrachtgeneratoren erachter.
// Принцип: один протокол (одноразовий код → agent.mjs pair --code - → підписані команди), різні обгортки. Тут лише чисті функції;
// тест: tests/eenheid/pc-koppelen-20261204.test.ts. Gedrag op een echte Windows-/macOS-/Linux-machine moet nog in een aanvaardingstest worden bevestigd.
import { vergelijkVersie } from './extensie-bijwerken';
export type PcOs = 'windows' | 'macos' | 'linux';
/**
 * PAI-BROWSER (крок 3): geen «binnenkort» meer. beschikbaar = werkt nu (opdracht of echt gebouwd pakket);
 * eigenaar-nodig = kan alleen met iets dat de eigenaar zelf moet leveren (codesigning-certificaat, Store-account, winget-PR).
 * De build (scripts/bouw-extensie.mjs) meldt per pakket de echte stand in extension-version.json → pcPakketten.
 */
export type MethodeStatus = 'beschikbaar' | 'eigenaar-nodig';
export type Handtekening = 'geen' | 'in-voorbereiding';
export type MethodeSoort = 'opdracht' | 'sessie' | 'handmatig' | 'bestand';

export type PcMethode = {
  id: string; os: PcOs | 'elk'; soort: MethodeSoort; status: MethodeStatus; handtekening: Handtekening;
  titel: [string, string]; uitleg: [string, string]; duur: [string, string];
  /** eigenaar-nodig: wat precies ontbreekt en wat de eigenaar doet (uk, nl). */
  nodig?: [string, string]; stappen?: Array<[string, string]>;
};

const M = (id: string, os: PcMethode['os'], soort: MethodeSoort, status: MethodeStatus, titel: [string, string], uitleg: [string, string], duur: [string, string], handtekening: Handtekening = 'geen', extra: Pick<PcMethode, 'nodig' | 'stappen'> = {}): PcMethode =>
  ({ id, os, soort, status, handtekening, titel, uitleg, duur, ...extra });
const OPLADEN: [string, string] = ['Покладіть підписаний файл у deploy/agent/signed/ і зберіть сайт: збірка перевірить його й опублікує з контрольною сумою.', 'Leg het ondertekende bestand in deploy/agent/signed/ en bouw de site: de build controleert het en publiceert het met controlesom.'];

/** De volledige lijst. Wat een handtekening of account van de eigenaar vraagt, staat er als «eigenaar-nodig» met de reden en de stappen. */
export const PC_METHODEN: PcMethode[] = [
  M('win-snel', 'windows', 'opdracht', 'beschikbaar', ['Швидке підключення (PowerShell)', 'Snel koppelen (PowerShell)'], ['Одна команда: перевіряє Node.js, завантажує агента, підключає та запускає його при вході.', 'Eén opdracht: controleert Node.js, haalt de agent op, koppelt en start hem bij het aanmelden.'], ['≈ 2 хв', '≈ 2 min']),
  M('win-sessie', 'windows', 'sessie', 'beschikbaar', ['Лише на цей сеанс', 'Alleen deze sessie'], ['Агент працює, доки відкрите вікно; нічого не лишається в автозапуску.', 'De agent draait zolang het venster open is; er blijft niets in de autostart.'], ['≈ 2 хв', '≈ 2 min']),
  M('win-handmatig', 'windows', 'handmatig', 'beschikbaar', ['Покроково вручну', 'Stap voor stap handmatig'], ['Ви самі обираєте теки й дозволені команди.', 'U kiest zelf mappen en toegestane opdrachten.'], ['≈ 5 хв', '≈ 5 min']),
  M('win-msi', 'windows', 'bestand', 'eigenaar-nodig', ['Програма встановлення .msi', 'Installatieprogramma .msi'], ['Подвійне клацання, без PowerShell.', 'Dubbelklik, zonder PowerShell.'], ['≈ 1 хв', '≈ 1 min'], 'in-voorbereiding', { nodig: ['Windows показує .msi без підпису як небезпечний файл. Потрібен сертифікат підпису коду власника сайту (OV/EV або Azure Trusted Signing); агенти ШІ його не отримують.', 'Windows toont een .msi zonder handtekening als gevaarlijk. Er is een codesigning-certificaat van de eigenaar van de site nodig (OV/EV of Azure Trusted Signing); AI-agenten krijgen het nooit.'], stappen: [['Оформіть сертифікат підпису коду на своє ім’я.', 'Vraag een codesigning-certificaat op uw naam aan.'], ['Зберіть .msi із вмісту переносного архіву й підпишіть його signtool на своєму ПК.', 'Bouw de .msi uit de inhoud van het draagbare archief en onderteken hem met signtool op uw pc.'], OPLADEN] }),
  M('win-msix', 'windows', 'bestand', 'eigenaar-nodig', ['MSIX / Microsoft Store', 'MSIX / Microsoft Store'], ['Встановлення з Microsoft Store, оновлення автоматично.', 'Installatie uit de Microsoft Store, automatisch bijgewerkt.'], ['≈ 1 хв', '≈ 1 min'], 'in-voorbereiding', { nodig: ['Потрібен обліковий запис розробника Microsoft Partner Center власника сайту; підписує Магазин після перевірки.', 'Er is een Microsoft Partner Center-ontwikkelaarsaccount van de eigenaar nodig; de Store ondertekent na controle.'], stappen: [['Зареєструйтесь у Partner Center (одноразовий внесок).', 'Registreer bij Partner Center (eenmalige bijdrage).'], ['Подайте пакет MSIX на перевірку Магазину.', 'Dien het MSIX-pakket in ter controle door de Store.'], OPLADEN] }),
  M('win-zip', 'windows', 'bestand', 'beschikbaar', ['Переносний архів .zip', 'Draagbaar archief .zip'], ['Без PowerShell-команди: розпакувати, двічі клацнути «Koppelen-MijnRuimte.cmd», ввести код.', 'Zonder PowerShell-opdracht: uitpakken, dubbelklikken op «Koppelen-MijnRuimte.cmd», de code typen.'], ['≈ 3 хв', '≈ 3 min']),
  M('win-winget', 'windows', 'opdracht', 'eigenaar-nodig', ['winget', 'winget'], ['Встановлення однією командою winget.', 'Installatie met één winget-opdracht.'], ['≈ 1 хв', '≈ 1 min'], 'in-voorbereiding', { nodig: ['winget приймає лише підписаний .msi або .msix, внесений до репозиторію winget-pkgs від імені власника сайту.', 'winget aanvaardt alleen een ondertekende .msi of .msix, door de eigenaar in de repository winget-pkgs ingediend.'], stappen: [['Спершу підписаний .msi (див. «Програма встановлення .msi»).', 'Eerst een ondertekende .msi (zie «Installatieprogramma .msi»).'], ['Подайте маніфест у github.com/microsoft/winget-pkgs від свого облікового запису.', 'Dien een manifest in bij github.com/microsoft/winget-pkgs vanuit uw account.']] }),
  M('mac-snel', 'macos', 'opdracht', 'beschikbaar', ['Швидке підключення (Термінал)', 'Snel koppelen (Terminal)'], ['Одна команда: завантажує агента, підключає та запускає при вході (launchd).', 'Eén opdracht: haalt de agent op, koppelt en start hem bij het aanmelden (launchd).'], ['≈ 2 хв', '≈ 2 min']),
  M('mac-sessie', 'macos', 'sessie', 'beschikbaar', ['Лише на цей сеанс', 'Alleen deze sessie'], ['Працює, доки відкрите вікно Термінала.', 'Draait zolang het Terminal-venster open is.'], ['≈ 2 хв', '≈ 2 min']),
  M('mac-handmatig', 'macos', 'handmatig', 'beschikbaar', ['Покроково вручну', 'Stap voor stap handmatig'], ['Ви самі обираєте теки й дозволені команди.', 'U kiest zelf mappen en toegestane opdrachten.'], ['≈ 5 хв', '≈ 5 min']),
  M('mac-pkg', 'macos', 'bestand', 'eigenaar-nodig', ['Пакет .pkg', 'Pakket .pkg'], ['Подвійне клацання, без Термінала.', 'Dubbelklik, zonder Terminal.'], ['≈ 1 хв', '≈ 1 min'], 'in-voorbereiding', { nodig: ['macOS відкриває .pkg лише з підписом Developer ID і нотаризацією Apple; потрібен обліковий запис Apple Developer власника сайту.', 'macOS opent een .pkg alleen met een Developer ID-handtekening en notarisatie door Apple; er is een Apple Developer-account van de eigenaar nodig.'], stappen: [['Зареєструйтесь в Apple Developer Program.', 'Registreer bij het Apple Developer Program.'], ['Підпишіть (productsign) і нотаризуйте (notarytool) пакет на своєму Mac.', 'Onderteken (productsign) en notariseer (notarytool) het pakket op uw Mac.'], OPLADEN] }),
  M('linux-snel', 'linux', 'opdracht', 'beschikbaar', ['Швидке підключення (термінал)', 'Snel koppelen (terminal)'], ['Одна команда: завантажує агента, підключає та запускає службою користувача systemd.', 'Eén opdracht: haalt de agent op, koppelt en start hem als systemd-gebruikersdienst.'], ['≈ 2 хв', '≈ 2 min']),
  M('linux-sessie', 'linux', 'sessie', 'beschikbaar', ['Лише на цей сеанс', 'Alleen deze sessie'], ['Працює, доки відкрите вікно термінала.', 'Draait zolang het terminalvenster open is.'], ['≈ 2 хв', '≈ 2 min']),
  M('linux-handmatig', 'linux', 'handmatig', 'beschikbaar', ['Покроково вручну', 'Stap voor stap handmatig'], ['Ви самі обираєте теки й дозволені команди.', 'U kiest zelf mappen en toegestane opdrachten.'], ['≈ 5 хв', '≈ 5 min']),
  M('linux-deb', 'linux', 'bestand', 'beschikbaar', ['Пакет .deb', 'Pakket .deb'], ['Для Debian/Ubuntu: sudo apt install ./файл.deb, далі одна команда підключення.', 'Voor Debian/Ubuntu: sudo apt install ./bestand.deb, daarna één koppelopdracht.'], ['≈ 3 хв', '≈ 3 min']),
];

export const methodenVoor = (os: PcOs): PcMethode[] => PC_METHODEN.filter((m) => m.os === os || m.os === 'elk');

/** Stand van een pakket zoals de build hem in extension-version.json → pcPakketten zet (scripts/bouw-extensie.mjs). */
export type PakketStand = { status: MethodeStatus; file: string | null; sha256?: string; bytes?: number; verwacht?: string };
/**
 * Echte stand van een methode: voor een pakket telt wat de build werkelijk publiceerde. Een pakket dat de lijst «beschikbaar» noemt
 * maar dat de build niet maakte, is NIET beschikbaar (eigenaar-nodig met de reden «niet gebouwd»); een ondertekend pakket dat de
 * eigenaar aanleverde, wordt wel beschikbaar.
 */
export function echteStatus(m: PcMethode, pakketten: Record<string, PakketStand> | null | undefined): { status: MethodeStatus; pakket: PakketStand | null } {
  if (m.soort !== 'bestand' && m.id !== 'win-winget') return { status: m.status, pakket: null };
  const p = pakketten?.[m.id] ?? null;
  if (p && p.status === 'beschikbaar' && p.file) return { status: 'beschikbaar', pakket: p };
  return { status: 'eigenaar-nodig', pakket: p };
}
/** Stappen na het downloaden van een pakket (de code komt van de site, nooit in het pakket zelf). */
export function pakketStappen(m: PcMethode, o: { server: string; code: string; naam: string; file: string }): Array<[string, string]> {
  const naam = veiligeNaam(o.naam);
  if (m.id === 'win-zip') return [
    ['Розпакуйте архів «' + o.file + '» у будь-яку теку.', 'Pak het archief «' + o.file + '» uit in een map naar keuze.'],
    ['Двічі клацніть «Koppelen-MijnRuimte.cmd».', 'Dubbelklik op «Koppelen-MijnRuimte.cmd».'],
    ['Введіть код ' + o.code + ' і назву «' + naam + '».', 'Typ de code ' + o.code + ' en de naam «' + naam + '».'],
  ];
  if (m.id === 'linux-deb') return [
    ['Встановіть пакет: sudo apt install ./' + o.file, 'Installeer het pakket: sudo apt install ./' + o.file],
    ['Від свого користувача (не root): printf ' + shQuote(o.code) + ' | mijn-ruimte-agent pair --server ' + shQuote(o.server) + ' --code - --name ' + shQuote(naam) + ' --root "$HOME/Mijn Ruimte"',
      'Als uw eigen gebruiker (niet root): printf ' + shQuote(o.code) + ' | mijn-ruimte-agent pair --server ' + shQuote(o.server) + ' --code - --name ' + shQuote(naam) + ' --root "$HOME/Mijn Ruimte"'],
    ['Автозапуск: systemctl --user enable --now mijn-ruimte-agent.service', 'Autostart: systemctl --user enable --now mijn-ruimte-agent.service'],
  ];
  return [['Запустіть завантажений файл і введіть код ' + o.code + '.', 'Start het gedownloade bestand en typ de code ' + o.code + '.']];
}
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

// ---------------------------------------------------------------------------------------------- ПАІ-БРАУЗЕР крок 4: власна модель на ПК
// Розширено наявне: стан локальних моделей (Ollama) береться з того, що pc-агент сам повідомляє у capabilities.llm (agent.mjs ≥ 0.9.0).
// Ніякої окремої таблиці: агенти — наявні app.agents, право — наявне ai_grants 'llm.run'. Лише приватний простір: технічний ПК сюди не входить.

export const PC_AGENT_VERSIE_LLM = '0.9.0';
export type PcModelAgent = {
  id: string; name?: string | null; platform: string | null; status: 'connected' | 'disconnected'; revoked_at?: unknown;
  agent_version?: string | null; capabilities?: Record<string, unknown> | null; ruimte?: string | null;
};
export type PcModelVoorwaarde = {
  id: 'agent' | 'versie' | 'llm-aan' | 'online';
  vervuld: boolean;
  uk: string; nl: string;
  /** Wat de mens doet: een plek op de site (pad) of één opdracht op de pc (opdracht). */
  actie?: { pad?: string; opdracht?: string; uk: string; nl: string };
};
export type PcModelStand = { code: 'werkt' | 'niet-ingericht' | 'geen-verbinding'; agentId: string | null; naam: string | null; url: string | null; voorwaarden: PcModelVoorwaarde[] };

const llmVan = (a: PcModelAgent): { aan: boolean; url: string | null } => {
  const l = (a.capabilities ?? {})['llm'] as { aan?: unknown; url?: unknown } | undefined;
  return { aan: l?.aan === true, url: typeof l?.url === 'string' ? l.url : null };
};

/** Pure regel: kan ПАІ nu een model op een eigen pc gebruiken? Elke niet-vervulde voorwaarde krijgt één gewone zin en één actie. */
export function pcModelStand(agents: readonly PcModelAgent[]): PcModelStand {
  const pcs = agents.filter((a) => !a.revoked_at && a.platform !== 'browser' && (a.ruimte ?? 'prive') === 'prive');
  const rang = (a: PcModelAgent) => (llmVan(a).aan ? 4 : 0) + (vergelijkVersie(a.agent_version, PC_AGENT_VERSIE_LLM) >= 0 ? 2 : 0) + (a.status === 'connected' ? 1 : 0);
  const beste = [...pcs].sort((x, y) => rang(y) - rang(x))[0] ?? null;
  const versieOk = !!beste && vergelijkVersie(beste.agent_version, PC_AGENT_VERSIE_LLM) >= 0;
  const llm = beste ? llmVan(beste) : { aan: false, url: null };
  const v: PcModelVoorwaarde[] = [
    { id: 'agent', vervuld: !!beste, uk: 'ПК підключено до приватного простору.', nl: 'Een pc is gekoppeld aan de privéruimte.',
      actie: { pad: '#apparaten', uk: 'Підключити ПК', nl: 'Pc koppelen' } },
    { id: 'versie', vervuld: versieOk, uk: 'Агент на ПК версії ' + PC_AGENT_VERSIE_LLM + ' або новішої.', nl: 'Agent op de pc versie ' + PC_AGENT_VERSIE_LLM + ' of nieuwer.',
      actie: { pad: beste ? '#apparaten/dev:' + beste.id : '#apparaten', uk: 'Оновити агента', nl: 'Agent bijwerken' } },
    { id: 'llm-aan', vervuld: llm.aan, uk: 'Локальні моделі ввімкнено на самому ПК (Ollama встановлено).', nl: 'Lokale modellen staan aan op de pc zelf (Ollama geïnstalleerd).',
      actie: { opdracht: 'node agent.mjs llm-config on', uk: 'На ПК у теці агента виконайте цю команду. Ollama: https://ollama.com, потім «ollama pull llama3.2».', nl: 'Voer op de pc in de map van de agent deze opdracht uit. Ollama: https://ollama.com, daarna «ollama pull llama3.2».' } },
    { id: 'online', vervuld: beste?.status === 'connected', uk: 'ПК увімкнено й агент на зв’язку.', nl: 'De pc staat aan en de agent is verbonden.',
      actie: { pad: beste ? '#apparaten/dev:' + beste.id : '#apparaten', uk: 'Переглянути пристрій', nl: 'Apparaat bekijken' } },
  ];
  const ingericht = v.slice(0, 3).every((x) => x.vervuld);
  return { code: !ingericht ? 'niet-ingericht' : beste!.status === 'connected' ? 'werkt' : 'geen-verbinding', agentId: beste?.id ?? null, naam: beste?.name ?? null, url: llm.url, voorwaarden: v };
}
