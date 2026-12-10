@echo off
rem Mijn Ruimte: pc-agent koppelen vanuit het draagbare archief (Windows). Geen beheerdersrechten nodig.
rem Mijn Ruimte: підключення агента ПК з переносного архіву (Windows). Права адміністратора не потрібні.
rem Kopieert agent.mjs uit deze map naar %LOCALAPPDATA%\MijnRuimte\agent, vraagt de eenmalige code van de site,
rem koppelt en laat de agent starten bij elke aanmelding (taak MijnRuimteAgent). Alles staat leesbaar hieronder. Versie @@VERSION@@.
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$env:MR_MAP='%~dp0'; $f=Get-Content -Raw -Encoding UTF8 '%~f0'; $i=$f.LastIndexOf([Environment]::NewLine+'#'+'PS#'); Invoke-Expression $f.Substring($i+[Environment]::NewLine.Length+4)"
echo.
pause
exit /b
#PS#
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$site = '@@SERVER@@'
$bron = Join-Path $env:MR_MAP 'agent.mjs'
Write-Host 'Mijn Ruimte: агент ПК / pc-agent' -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Node.js 22+ не знайдено. Встановіть його з https://nodejs.org і запустіть цей файл знову. / Node.js 22+ ontbreekt: installeer het via https://nodejs.org en start dit bestand opnieuw.'; return }
& node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)"
if ($LASTEXITCODE -ne 0) { Write-Host 'Node.js застарий, потрібна версія 22 або новіша. / Node.js is te oud, versie 22 of nieuwer is nodig.'; return }
if (-not (Test-Path $bron)) { Write-Host 'Поруч із цим файлом немає agent.mjs: розпакуйте весь архів. / agent.mjs staat niet naast dit bestand: pak het hele archief uit.'; return }
$verwacht = '@@AGENT_SHA256@@'
if ((Get-FileHash $bron -Algorithm SHA256).Hash -ne $verwacht) { Write-Host 'Контрольна сума agent.mjs не збігається; зупинено. / Controlesom van agent.mjs klopt niet; gestopt.'; return }
$dir = Join-Path $env:LOCALAPPDATA 'MijnRuimte\agent'
$deel = Join-Path $env:USERPROFILE 'Mijn Ruimte'
New-Item -ItemType Directory -Force $dir, $deel | Out-Null
Copy-Item $bron (Join-Path $dir 'agent.mjs') -Force
$code = (Read-Host 'Код із сайту (8 знаків) / Code van de site (8 tekens)').Trim().ToUpper()
if ($code -notmatch '^[A-Z0-9]{8}$') { Write-Host 'Код має 8 латинських літер або цифр. / De code heeft 8 letters of cijfers.'; return }
$naam = ((Read-Host 'Назва пристрою / Naam van het apparaat (Enter = Мій ПК)') -replace '["''$<>|&;\\]', '') -replace [string][char]96, ''
if (-not $naam) { $naam = 'Мій ПК' }
Set-Location $dir
$code | & node agent.mjs pair --server $site --code - --name $naam --root $deel
if ($LASTEXITCODE -ne 0) { Write-Host 'Підключення не вдалося: створіть на сайті новий код і спробуйте ще раз. / Koppelen mislukt: maak op de site een nieuwe code en probeer opnieuw.'; return }
$a = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument 'agent.mjs run' -WorkingDirectory $dir
$t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
Register-ScheduledTask -TaskName 'MijnRuimteAgent' -Action $a -Trigger $t -Force | Out-Null
Start-ScheduledTask -TaskName 'MijnRuimteAgent'
Write-Host 'Готово: агент працює й стартує при кожному вході. На сайті пристрій з’явиться за кілька секунд. / Klaar: de agent draait en start bij elke aanmelding.' -ForegroundColor Green
