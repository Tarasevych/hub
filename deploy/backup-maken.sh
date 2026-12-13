#!/usr/bin/env bash
# backup-maken.sh — maakt een consistente back-up van Mijn Ruimte voor ophalen door de host (pull-model).
#
# Resultaat: $BACKUP_DIR/<JJJJMMDD-UUMMSS>/
#   database.dump.age    pg_dump --format=custom (alle schema's, zonder eigenaar/rechten), age-versleuteld
#   uploads.tar.gz.age   inhoud van $UPLOADS_DIR, age-versleuteld
#   systeem.tar.gz.age   de rest van het systeem waarop de site draait (zonder geheimen): de actieve release (code), de systemd-units en timers,
#                        de tunnelconfiguratie (zonder inloggegevens), de MCP-brug en zijn overlay en de beheerconfiguratie; age-versleuteld
#   systeem-info.txt     versies (node, postgres, cloudflared, age, besturingssysteem), draaiende diensten en luisterende poorten (klare tekst, niets geheims)
#   info.txt             tijdstip, release, migraties, groottes, ontvanger (klare tekst, niets geheims)
#   SHA256SUMS           controlesommen van de bestanden hierboven (van de versleutelde vorm)
#   KLAAR                wordt als laatste geschreven: de host haalt alleen mappen met KLAAR op
# De VM bewaart $BACKUP_BEWAAR_DAGEN dagen (standaard 7); de host is verantwoordelijk voor de lange termijn.
#
# Versleuteling (publieke-sleutelmodel): pg_dump en tar worden direct door `age -R` gestuurd, er komt dus
# nooit klare tekst op schijf. Op de VM staat alleen de PUBLIEKE sleutel ($BACKUP_ONTVANGER, standaard
# /etc/mijn-ruimte/backup-ontvanger.age.pub); de privésleutel (herstelsleutel-age.txt) staat alleen offline
# bij de eigenaar. De VM kan zijn eigen back-ups dus niet ontsleutelen. Zonder `age` of zonder publieke
# sleutel weigert dit script (alleen met BACKUP_ONVERSLEUTELD=1 komt er klare tekst, bedoeld voor tests).
#
# Geheimen (geheimen.env) en de sleutels *_KEY_V1/RECOVERY_CODE_PEPPER zitten er bewust NIET in:
# daarvan bestaat een apart age-archief (zie deploy/HERSTEL.md). Zonder die sleutels zijn versleutelde
# velden in de database onleesbaar.
#
# Draait normaal via mijn-ruimte-backup.service (gebruiker mijnruimte, groep mijnruimte-backup).
# Handmatig: sudo systemctl start mijn-ruimte-backup.service
#
# Ophalen vanaf de host (voorbeeld, gebruiker 'backup' in groep mijnruimte-backup op de VM):
#   rsync -a --include='*/' --include='*' vm:/srv/backups/mijn-ruimte/ /pad/op/host/mijn-ruimte/
#   (daarna per map: sha256sum -c SHA256SUMS)
#   Windows-host: deploy/reservekopie-ophalen.ps1.
# Terugzetten: zie deploy/HERSTEL.md en deploy/LEESMIJ.md, sectie "Back-up terugzetten".
set -euo pipefail
umask 027

# Fase 2: app.records heeft RLS (FORCE). De dump moet alle rijen zien → systeemrol (BYPASSRLS) als die er is.
# Audit-fix 4: na env-splitsen staat DATABASE_URL niet meer in geheimen.env; de systeemrol volstaat.
DUMP_URL="${DATABASE_URL_SYSTEM:-${DATABASE_URL:-}}"
[ -n "$DUMP_URL" ] || { echo "[backup] DATABASE_URL_SYSTEM ontbreekt (EnvironmentFile /etc/mijn-ruimte/geheimen.env)" >&2; exit 1; }

# SEC-002 (server-uitrol-07): de verbindings-URL bevat het wachtwoord van de systeemrol (BYPASSRLS). Als ARGUMENT van pg_dump/psql
# stond ze minutenlang in de proceslijst: /proc/<pid>/cmdline is voor elke lokale gebruiker leesbaar (ook via `ps`, dat op de server
# als toestel een toegestane leesopdracht is). Daarom wordt de URL hier ontleed en gaat ze als PG*-omgevingsvariabelen naar libpq:
# de omgeving van een proces is alleen voor dezelfde gebruiker en root leesbaar. pg_dump en psql krijgen GEEN verbindingsreeks meer
# als argument. De ontleding volgt libpq (conninfo_uri_parse_options): gebruikersdeel tot de eerste '@' vóór de eerste '/',
# %XX-codering, host(s) met optionele poort (ook [IPv6]), databasenaam en bekende ?sleutel=waarde-parameters. Een onbekende
# parameter of een ander formaat → weigeren (zoals libpq zelf deed), nooit de URL of het wachtwoord in een melding.
pct_ontcijfer() {
  local s="$1" fout_re='%([^0-9A-Fa-f]|[0-9A-Fa-f]([^0-9A-Fa-f]|$)|$)'
  if [[ "$s" =~ $fout_re ]] || [[ "$s" == *%00* ]]; then return 1; fi
  s="${s//\\/\\\\}"
  printf '%b' "${s//%/\\x}"
}
zet_pg_omgeving() {
  local rest voor_schuin wie="" gezag hosts="" poorten="" heeft_poort=0 g h p w paar sleutel waarde var
  local -a lijst paren
  local re_url='^postgres(ql)?://(.*)$' re_v6='^\[([0-9A-Fa-f:.%]+)\](:([0-9]*))?$' re_host='^([^:]*)(:([0-9]*))?$'
  [[ "$1" =~ $re_url ]] || return 1
  rest="${BASH_REMATCH[2]}"
  voor_schuin="${rest%%/*}"
  if [[ "$voor_schuin" == *@* ]]; then wie="${rest%%@*}"; rest="${rest#*@}"; fi
  gezag="${rest%%[/?]*}"; rest="${rest:${#gezag}}"
  if [ -n "$wie" ]; then
    w="$(pct_ontcijfer "${wie%%:*}")" || return 1
    [ -n "$w" ] && export PGUSER="$w"
    if [[ "$wie" == *:* ]]; then w="$(pct_ontcijfer "${wie#*:}")" || return 1; export PGPASSWORD="$w"; fi
  fi
  if [ -n "$gezag" ]; then
    IFS=',' read -r -a lijst <<< "$gezag"
    for g in "${lijst[@]}"; do
      if [[ "$g" =~ $re_v6 ]]; then h="${BASH_REMATCH[1]}"; p="${BASH_REMATCH[3]}"
      elif [[ "$g" =~ $re_host ]]; then p="${BASH_REMATCH[3]}"; h="$(pct_ontcijfer "${BASH_REMATCH[1]}")" || return 1
      else return 1; fi
      [ -n "$p" ] && heeft_poort=1
      hosts="${hosts:+$hosts,}$h"; poorten="${poorten:+$poorten,}$p"
    done
    [ -n "${hosts//,/}" ] && export PGHOST="$hosts"
    [ "$heeft_poort" = 1 ] && export PGPORT="$poorten"
  fi
  if [[ "$rest" == /* ]]; then
    w="${rest#/}"; w="${w%%\?*}"
    if [ -n "$w" ]; then w="$(pct_ontcijfer "$w")" || return 1; export PGDATABASE="$w"; fi
  fi
  if [[ "$rest" == *\?* ]]; then
    IFS='&' read -r -a paren <<< "${rest#*\?}"
    for paar in "${paren[@]}"; do
      [ -n "$paar" ] || continue
      [[ "$paar" == *=* ]] || return 1
      sleutel="$(pct_ontcijfer "${paar%%=*}")" || return 1
      waarde="$(pct_ontcijfer "${paar#*=}")" || return 1
      case "$sleutel" in
        host) var=PGHOST ;; port) var=PGPORT ;; dbname) var=PGDATABASE ;; user) var=PGUSER ;; password) var=PGPASSWORD ;;
        sslmode) var=PGSSLMODE ;; sslrootcert) var=PGSSLROOTCERT ;; sslcert) var=PGSSLCERT ;; sslkey) var=PGSSLKEY ;; sslcrl) var=PGSSLCRL ;;
        sslnegotiation) var=PGSSLNEGOTIATION ;; channel_binding) var=PGCHANNELBINDING ;; gssencmode) var=PGGSSENCMODE ;; require_auth) var=PGREQUIREAUTH ;;
        application_name) var=PGAPPNAME ;; connect_timeout) var=PGCONNECT_TIMEOUT ;; options) var=PGOPTIONS ;; client_encoding) var=PGCLIENTENCODING ;;
        target_session_attrs) var=PGTARGETSESSIONATTRS ;; passfile) var=PGPASSFILE ;; service) var=PGSERVICE ;;
        # libpq (JDBC-compatibel): ssl=true betekent sslmode=require.
        ssl) [ "$waarde" = true ] || return 1; var=PGSSLMODE; waarde=require ;;
        *) return 1 ;;
      esac
      export "$var=$waarde"
    done
  fi
  return 0
}
zet_pg_omgeving "$DUMP_URL" || { echo "[backup] DATABASE_URL_SYSTEM heeft een onverwacht formaat (verwacht: postgres://gebruiker:wachtwoord@host:poort/database); de waarde wordt hier bewust niet getoond" >&2; exit 1; }
unset DUMP_URL

UPLOADS_DIR="${UPLOADS_DIR:-/srv/data/uploads}"
BACKUP_DIR="${BACKUP_DIR:-/srv/backups/mijn-ruimte}"
BEWAAR_DAGEN="${BACKUP_BEWAAR_DAGEN:-7}"
ONTVANGER="${BACKUP_ONTVANGER:-/etc/mijn-ruimte/backup-ontvanger.age.pub}"

if [ "${BACKUP_ONVERSLEUTELD:-0}" = "1" ]; then
  echo "[backup] WAARSCHUWING: BACKUP_ONVERSLEUTELD=1, back-up wordt NIET versleuteld" >&2
  ext=""
else
  command -v age >/dev/null || { echo "[backup] age ontbreekt (apt install age); geen onversleutelde back-up" >&2; exit 1; }
  [ -r "$ONTVANGER" ] || { echo "[backup] publieke sleutel $ONTVANGER ontbreekt of is onleesbaar" >&2; exit 1; }
  geldige_age_ontvanger() {
    local bestand="$1" regel aantal=0
    while IFS= read -r regel || [ -n "$regel" ]; do
      regel="${regel%$'\r'}"
      case "$regel" in ''|'#'*) continue ;; esac
      if [[ "$regel" =~ ^(age1[0-9a-z]{58}|age1pq1[0-9a-z]{1400,2600})$ ]]; then
        aantal=$(( aantal + 1 ))
      else
        return 1
      fi
    done < "$bestand"
    [ "$aantal" -ge 1 ]
  }
  geldige_age_ontvanger "$ONTVANGER" || { echo "[backup] $ONTVANGER bevat geen geldige age- of age1pq1-ontvanger" >&2; exit 1; }
  ext=".age"
fi
# Schrijft stdin naar $1 (versleuteld als ext=.age).
schrijf() { if [ -n "$ext" ]; then age --encrypt --recipients-file "$ONTVANGER" --output "$1"; else cat > "$1"; fi; }

stempel="$(date +%Y%m%d-%H%M%S)"
doel="$BACKUP_DIR/$stempel"
tmp="$BACKUP_DIR/.bezig-$stempel"
# Ruimtecontrole VOOR het schrijven (Оновлення 20261204): eerst oude, onvoltooide mappen van mislukte pogingen opruimen en dan
# vergelijken wat beschikbaar is met wat nodig is, zodat «geen ruimte» meteen met cijfers verschijnt in plaats van halverwege.
mkdir -p "$BACKUP_DIR"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '.bezig-*' -mmin +10 -exec rm -rf {} + || true
mb() { echo $(( $1 / 1048576 )); }
# Aantal begrenzen: de oudste datumcopieën vervallen zodra er meer zijn dan BACKUP_MAX_AANTAL (standaard 5); «behoud» = minimum dat nooit wordt gewist.
# Кількість обмежено: найстаріші датовані копії видаляються, коли їх більше за BACKUP_MAX_AANTAL (типово 5); найновіші завжди лишаються.
MAX_AANTAL="${BACKUP_MAX_AANTAL:-5}"
DOEL_CONFIG="${BACKUP_DOEL_CONFIG:-/etc/mijn-ruimte/backup-doel.env}"
# Regel: de 5 nieuwste mappen blijven, en daarbinnen minstens de 2 nieuwste GESLAAGDE (KLAAR + SHA256SUMS aanwezig).
# Is er een doelcomputer ingesteld ($DOEL_CONFIG), dan wordt een geslaagde kopie pas gewist als ze is doorgestuurd (marker DOORGESTUURD),
# Bij te weinig ruimte wordt NIET automatisch extra gewist: de back-up stopt met een duidelijke oorzaak (ONVOLDOENDE_RUIMTE) zodat de beheerder beslist.
# Правило: 5 найновіших каталогів лишаються, серед них щонайменше 2 найновіші ВДАЛІ (є KLAAR і SHA256SUMS).
# Якщо задано комп'ютер-приймач, вдала копія видаляється лише після надсилання (позначка DOORGESTUURD), Додаткового автоматичного видалення через нестачу місця нема: копія зупиняється з чіткою причиною, рішення приймає адміністратор.
snoei() { # $1 = aantal nieuwste dat blijft
  local n="$1" i=0 succes=0 d ok bewaren doel_aan=0
  [ -s "$DOEL_CONFIG" ] && doel_aan=1
  while read -r d; do
    i=$(( i + 1 )); bewaren=0; ok=0
    if [ -e "$d/KLAAR" ] && [ -s "$d/SHA256SUMS" ]; then ok=1; succes=$(( succes + 1 )); fi
    if [ "$i" -le "$n" ]; then bewaren=1; fi
    if [ "$ok" = 1 ] && [ "$succes" -le 2 ]; then bewaren=1; fi
    if [ "$bewaren" = 0 ] && [ "$doel_aan" = 1 ] && [ "$ok" = 1 ] && [ ! -e "$d/DOORGESTUURD" ]; then
      bewaren=1; echo "[backup] bewaard: nog niet doorgestuurd naar de doelcomputer / збережено: ще не надіслано: $d"
    fi
    if [ "$bewaren" = 0 ]; then echo "[backup] oude kopie verwijderd / стару копію видалено: $d"; rm -rf "$d"; fi
  done < <(ls -1d "$BACKUP_DIR"/20* 2>/dev/null | sort -r)
  return 0
}
snoei "$MAX_AANTAL" || true
uploads_bytes="$(du -sb "$UPLOADS_DIR" 2>/dev/null | cut -f1 || true)"
db_bytes="$(du -sb /var/lib/postgresql 2>/dev/null | cut -f1 || true)"
nodig=$(( (${uploads_bytes:-0} + ${db_bytes:-0}) * 12 / 10 + 104857600 ))
# Echte maat: de nieuwste bestaande kopie (+20%), want /var/lib/postgresql is voor deze dienst vaak onleesbaar of niet de databasemap.
# Реальна міра: найновіша наявна копія (+20%).
nieuwste="$(ls -1d "$BACKUP_DIR"/20* 2>/dev/null | sort -r | head -n1 || true)"
if [ -n "$nieuwste" ]; then
  nb="$(du -sb "$nieuwste" 2>/dev/null | cut -f1 || true)"
  [ -n "$nb" ] && [ $(( nb * 12 / 10 )) -gt "$nodig" ] && nodig=$(( nb * 12 / 10 ))
fi
beschikbaar="$(df -B1 --output=avail "$BACKUP_DIR" 2>/dev/null | tail -1 | tr -d ' ' || true)"
echo "[backup] ruimte: beschikbaar $(mb "$beschikbaar") MB, nodig ongeveer $(mb "$nodig") MB (uploads $(mb "${uploads_bytes:-0}") MB, database $(mb "${db_bytes:-0}") MB)"
if [ -n "$beschikbaar" ] && [ "$beschikbaar" -lt "$nodig" ]; then
  echo "[backup] ONVOLDOENDE_RUIMTE: beschikbaar $(mb "$beschikbaar") MB, nodig ongeveer $(mb "$nodig") MB in $BACKUP_DIR. Maak ruimte vrij (oude back-ups die de host al heeft opgehaald) en probeer opnieuw. / недостатньо місця: доступно $(mb "$beschikbaar") МБ, потрібно близько $(mb "$nodig") МБ" >&2
  exit 1
fi
mkdir -p "$tmp"
trap 'rm -rf "$tmp"' ERR

echo "[backup] database dumpen…"
# Verbinding via de PG*-omgeving (zet_pg_omgeving hierboven): geen URL met wachtwoord in de argumenten.
pg_dump --format=custom --compress=6 --no-owner --no-privileges | schrijf "$tmp/database.dump$ext"

echo "[backup] uploads archiveren…"
if [ -d "$UPLOADS_DIR" ]; then
  # mcp-archives (volledige archieven voor de pc, zie archief-maken.sh) en het brugtoken horen niet in de nachtelijke kopie: ze zijn zelf een kopie.
  tar --create --gzip --file=- --directory="$(dirname "$UPLOADS_DIR")" --exclude="$(basename "$UPLOADS_DIR")/mcp-archives" --exclude="$(basename "$UPLOADS_DIR")/mcp-bridge.token" "$(basename "$UPLOADS_DIR")" | schrijf "$tmp/uploads.tar.gz$ext"
else
  echo "[backup] waarschuwing: $UPLOADS_DIR bestaat niet; leeg archief" >&2
  tar --create --gzip --file=- --files-from=/dev/null | schrijf "$tmp/uploads.tar.gz$ext"
fi

# Systeem: alles wat nodig is om de server na een totaalverlies opnieuw op te bouwen, behalve de geheimen (die hebben een eigen age-archief).
# Elk pad is "best effort": wat de back-upgebruiker niet kan lezen wordt overgeslagen en in systeem-info.txt vermeld.
echo "[backup] systeem (code, units, tunnelconfig, versies) archiveren…"
release="$(readlink -f /srv/mijn-ruimte/current 2>/dev/null || echo onbekend)"
{
  echo "tijdstip=$(date --iso-8601=seconds)"
  echo "release=$release"
  echo "os=$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-onbekend}")"
  echo "kernel=$(uname -r)"
  echo "node=$(node --version 2>/dev/null || echo onbekend)"
  echo "postgres=$(psql --version 2>/dev/null | head -1 || echo onbekend)"
  echo "cloudflared=$(cloudflared --version 2>/dev/null | head -1 || echo onbekend)"
  echo "age=$(age --version 2>/dev/null | head -1 || echo onbekend)"
  echo "--- diensten (mijn-ruimte, cloudflared, postgresql) ---"
  systemctl list-units --type=service --type=timer --all --no-pager --plain --no-legend 'mijn-ruimte*' 'cloudflared*' 'postgresql*' 2>/dev/null | cut -c1-160 || true
  echo "--- luisterende poorten ---"
  ss -ltn 2>/dev/null | awk 'NR>1{print $4}' | sort -u || true
} > "$tmp/systeem-info.txt" 2>/dev/null || true
sys_paden=()
for p in "$release" /srv/mijn-ruimte/mcp /etc/cloudflared/config.yml /etc/mijn-ruimte; do
  if [ -r "$p" ]; then sys_paden+=("${p#/}"); else echo "overgeslagen (niet leesbaar of afwezig): $p" >> "$tmp/systeem-info.txt"; fi
done
for p in /etc/systemd/system/mijn-ruimte* /etc/systemd/system/cloudflared.service; do
  [ -r "$p" ] && sys_paden+=("${p#/}")
done
if [ "${#sys_paden[@]}" -gt 0 ]; then
  # Geheimen blijven eruit: geheimen.env, sleutels, certificaten en tunnel-inloggegevens. tar-code 1 (bestand veranderde) is geen fout.
  { tar --create --gzip --file=- --directory=/ --ignore-failed-read \
      --exclude='*geheimen*' --exclude='*.env' --exclude='*.pem' --exclude='*.key' --exclude='*herstelsleutel*' --exclude='*credentials*' --exclude='*.age.txt' --exclude='*.token' --exclude='*.secret' --exclude='mcp-state' --exclude='uitrol-inbox' \
      --exclude='*/node_modules' "${sys_paden[@]}" || [ $? -eq 1 ]; } | schrijf "$tmp/systeem.tar.gz$ext"
else
  echo "[backup] waarschuwing: geen systeempaden leesbaar; leeg systeemarchief" >&2
  tar --create --gzip --file=- --files-from=/dev/null | schrijf "$tmp/systeem.tar.gz$ext"
fi

migraties="$(psql -Atc "select string_agg(version, ',' order by version) from app.schema_migrations" 2>/dev/null || echo onbekend)"
{
  echo "tijdstip=$(date --iso-8601=seconds)"
  echo "release=$release"
  echo "migraties=$migraties"
  if [ -n "$ext" ]; then
    ontvanger_pq="nee"
    grep -Eq '^age1pq1[0-9a-z]{1400,2600}$' "$ONTVANGER" 2>/dev/null && ontvanger_pq="ja"
    echo "versleuteling=age"
    echo "ontvanger_postkwantum=$ontvanger_pq"
    echo "ontvanger=$(cat "$ONTVANGER")"
  else
    echo "versleuteling=GEEN"
  fi
  echo "database_bytes=$(stat -c %s "$tmp/database.dump$ext")"
  echo "uploads_bytes=$(stat -c %s "$tmp/uploads.tar.gz$ext")"
  echo "systeem_bytes=$(stat -c %s "$tmp/systeem.tar.gz$ext")"
} > "$tmp/info.txt"

( cd "$tmp" && sha256sum "database.dump$ext" "uploads.tar.gz$ext" "systeem.tar.gz$ext" systeem-info.txt info.txt > SHA256SUMS )
mv "$tmp" "$doel"
trap - ERR
date --iso-8601=seconds > "$doel/KLAAR"
echo "[backup] klaar: $doel"

# Oude back-ups op de VM opruimen (alleen volledige mappen met KLAAR; nooit de nieuwste).
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime +"$BEWAAR_DAGEN" ! -path "$doel" -print -exec rm -rf {} + || true
# Achtergebleven half-afgemaakte mappen (crash) opruimen.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '.bezig-*' -mmin +360 -exec rm -rf {} + || true
