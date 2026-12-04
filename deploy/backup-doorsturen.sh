#!/usr/bin/env bash
# backup-doorsturen.sh — stuurt voltooide back-ups van de VM door naar de doelcomputer (R:\Mijn ruimte - reservekopieën).
# Надсилає завершені запасні копії з сервера на комп'ютер-приймач (R:\Mijn ruimte - reservekopieën).
#
# Instelling (NIET in Git) in /etc/mijn-ruimte/backup-doel.env, bijvoorbeeld:
#   DOEL_HOST=10.77.0.1
#   DOEL_GEBRUIKER=t
#   DOEL_MAP=R:\Mijn ruimte - reservekopieën
#   DOEL_SLEUTEL=/etc/mijn-ruimte/backup-doel.key        (eigen sleutel, alleen voor deze taak; eigenaar mijnruimte, modus 0600)
#   DOEL_BEKENDE_HOSTS=/etc/mijn-ruimte/backup-doel.known_hosts
# Wordt alleen gestart door de uitrol (installeer-app.sh, direct na de back-up), niet door een timer. Zonder dit bestand doet het script niets.
# Запускається лише встановленням, без таймера. Nooit een sleutel of wachtwoord in dit bestand of in Git.
# Een kopie krijgt de marker DOORGESTUURD pas als de grootte aan beide kanten exact gelijk is; mislukt iets, dan blijft ze op de VM staan.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/srv/backups/mijn-ruimte}"
CONFIG="${BACKUP_DOEL_CONFIG:-/etc/mijn-ruimte/backup-doel.env}"
[ -s "$CONFIG" ] || { echo "[doorsturen] geen doel ingesteld ($CONFIG) — niets te doen / приймач не задано"; exit 0; }
# shellcheck disable=SC1090
. "$CONFIG"
: "${DOEL_HOST:?DOEL_HOST ontbreekt}" "${DOEL_GEBRUIKER:?DOEL_GEBRUIKER ontbreekt}" "${DOEL_MAP:?DOEL_MAP ontbreekt}"
SLEUTEL="${DOEL_SLEUTEL:-/etc/mijn-ruimte/backup-doel.key}"
BEKEND="${DOEL_BEKENDE_HOSTS:-/etc/mijn-ruimte/backup-doel.known_hosts}"
[ -r "$SLEUTEL" ] || { echo "[doorsturen] sleutel $SLEUTEL ontbreekt of is onleesbaar / ключа нема" >&2; exit 1; }
[ -r "$BEKEND" ] || { echo "[doorsturen] $BEKEND ontbreekt: eerst de hostsleutel van de doelcomputer vastleggen / відбиток вузла не задано" >&2; exit 1; }
SSH=(ssh -F /dev/null -i "$SLEUTEL" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$BEKEND" -o ConnectTimeout=15 "$DOEL_GEBRUIKER@$DOEL_HOST")

if ! "${SSH[@]}" "cd /d \"$DOEL_MAP\" && echo ok" >/dev/null 2>&1; then
  echo "[doorsturen] doelcomputer onbereikbaar of map ontbreekt; later opnieuw / приймач недоступний, спробую пізніше"; exit 0
fi

verzonden=0
# Oudste eerst, alleen voltooide kopieën zonder marker.
while read -r d; do
  naam="$(basename "$d")"
  [ -e "$d/KLAAR" ] && [ -s "$d/SHA256SUMS" ] && [ ! -e "$d/DOORGESTUURD" ] || continue
  echo "[doorsturen] $naam …"
  lokaal="$(find "$d" -type f ! -name DOORGESTUURD -printf '%s\n' | awk '{s+=$1} END {print s+0}')"
  if ! tar -C "$BACKUP_DIR" --exclude=DOORGESTUURD -cf - "$naam" | "${SSH[@]}" "tar -xf - -C \"$DOEL_MAP\""; then
    echo "[doorsturen] overdracht mislukt voor $naam; blijft op de VM / помилка передачі" >&2; continue
  fi
  extern="$("${SSH[@]}" "powershell -NoProfile -Command \"(Get-ChildItem -LiteralPath '$DOEL_MAP\\$naam' -Recurse -File | Measure-Object Length -Sum).Sum\"" 2>/dev/null | tr -d '\r[:space:]' || true)"
  if [ -n "$extern" ] && [ "$extern" = "$lokaal" ]; then
    date --iso-8601=seconds > "$d/DOORGESTUURD"
    echo "[doorsturen] $naam gecontroleerd ($lokaal bytes) en gemarkeerd DOORGESTUURD / перевірено й позначено"
    verzonden=$(( verzonden + 1 ))
  else
    echo "[doorsturen] GROOTTE KOMT NIET OVEREEN voor $naam (VM $lokaal, doel ${extern:-onbekend}); NIET gemarkeerd / розміри не збігаються" >&2
  fi
done < <(ls -1d "$BACKUP_DIR"/20* 2>/dev/null | sort)
echo "[doorsturen] klaar: $verzonden kopie(ën) doorgestuurd / готово"
