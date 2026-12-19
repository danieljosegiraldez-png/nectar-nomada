#!/usr/bin/env bash
# Wrapper for the scheduled (launchd) backup. Not for interactive use —
# run `npm run backup:db` directly for that.
#
# Differences from an interactive run, all of them about surviving a laptop:
#   - Skips quietly when the destination is not mounted. A backup laptop
#     spends a lot of its life with Drive still starting up or the network
#     down, and a screaming failure every time trains you to ignore it.
#   - Verifies the set it just wrote. An unattended backup nobody restores
#     is exactly the thing ADR-055 exists to prevent.
#   - Says so when it fails. See below.
#
# ADR-089. This wrapper wrote its log to a file inside Google Drive, and on
# 2026-08-24 that append returned EDEADLK:
#
#   run-scheduled.sh: line 34: echo: write error: Resource deadlock avoided
#
# Which would be a lost log line, except the backup itself ran as
# `backup-db.sh >> "$LOG"` — and when a redirect cannot be opened, the command
# never runs at all. So a transient Drive condition silently skipped the
# backup, left an empty directory that looked like one, and exited 1 into
# /tmp where nothing reads it. The last successful scheduled run before that
# was 2026-08-20; nobody knew for six days.
#
# Three rules follow from it, and they are the whole design here:
#
#   1. The log lives on local disk. Drive is for artifacts, not for a file
#      appended to on every line.
#   2. Logging can never abort the run. Every write is best-effort.
#   3. Failure is announced where a person will see it, not returned as an
#      exit code to a daemon.
#
# All three announce *into this machine*, and that is the gap this wrapper
# could never close on its own: a laptop closed for a fortnight backs nothing
# up and says nothing, because there is nobody here to say it to. The ping
# below is the other half — a dead man's switch whose *silence* raises the
# alarm somewhere else. See PENDING_IMPLEMENTATIONS/001.

set -uo pipefail

REPO="/Users/danielsan/Developer/nectar-nomada-package"
cd "$REPO" || exit 1

export PATH="/Users/danielsan/.nvm/versions/node/v24.19.0/bin:$PATH"
: "${NN_BACKUP_DIR:=/Users/danielsan/Library/CloudStorage/GoogleDrive-danieljosegiraldez@gmail.com/My Drive/nectar-backups}"
export NN_BACKUP_DIR

# Local, always writable, and the conventional place for it on macOS. The
# previous location — inside NN_BACKUP_DIR — is what broke.
# The ping URL is a capability credential: anyone holding it can signal "the
# backup is fine" and mask a real failure. So it lives outside the repository
# and outside Drive, in a file only this user can read — never in a tracked
# file, where gitignoring it afterwards would not help.
# Absent file, or absent variable, means no ping and a backup that otherwise
# behaves exactly as before.
[ -r "$HOME/.config/nectar-nomada/backup.env" ] && . "$HOME/.config/nectar-nomada/backup.env"

LOG_DIR="$HOME/Library/Logs"
LOG="$LOG_DIR/nectar-nomada-backup.log"
mkdir -p "$LOG_DIR" 2>/dev/null

stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# Best-effort, like every other write here (rule 2): a monitoring service that
# is down must never be the reason a backup does not run. The URL is never
# logged — only whether the ping left.
ping_health() {
  local suffix="${1:-}"
  [ -n "${NN_HEALTHCHECK_URL:-}" ] || return 0
  if curl -fsS -m 10 --retry 2 -o /dev/null "${NN_HEALTHCHECK_URL}${suffix}" 2>/dev/null; then
    log "    ping ${suffix:-/success} enviado"
  else
    log "    ping ${suffix:-/success} NO salió (la máquina sigue con su backup hecho)"
  fi
}

# Rule 2: `|| true` on every write. A log that cannot be written is a thing to
# notice later, never a reason to skip the backup.
log() { echo "$*" >>"$LOG" 2>/dev/null || true; }

# Rule 3. launchd captures stderr to a file nobody opens, so a failure has to
# leave the process to be seen. Both channels are best-effort: a notification
# needs a logged-in session, and the status file needs Drive to be writable —
# neither is guaranteed, so neither is trusted alone.
announce_failure() {
  local message="$1"
  log "=== $(stamp) FAILED — $message ==="

  # Explicit failure, so the service says "failed" instead of waiting out the
  # grace period and saying "late". The two mean different things to whoever
  # reads the alert.
  ping_health "/fail"

  osascript -e "display notification \"$message\" with title \"Néctar Nómada backup FAILED\" sound name \"Basso\"" \
    >/dev/null 2>&1 || true

  # A file beside the backups, so the failure is visible to anyone looking at
  # the backups themselves — including from another machine, since Drive syncs
  # it. Removed on the next success, so its presence always means "the most
  # recent run failed".
  printf '%s\n%s\n\nSee %s\n' "$(stamp)" "$message" "$LOG" \
    >"$NN_BACKUP_DIR/BACKUP-FAILED.txt" 2>/dev/null || true
}

clear_failure_marker() {
  rm -f "$NN_BACKUP_DIR/BACKUP-FAILED.txt" 2>/dev/null || true
}

# Destination unavailable is a skip, not a failure: Drive not yet mounted,
# machine offline, external drive unplugged. Deliberately silent — this is the
# normal state of a laptop, and alerting on it would train the alert away.
if [ ! -d "$(dirname "$NN_BACKUP_DIR")" ]; then
  exit 0
fi
mkdir -p "$NN_BACKUP_DIR" 2>/dev/null || exit 0

log "=== $(stamp) scheduled backup starting ==="
# Marks the run as started, so a hung run is distinguishable from one that
# never began. The destination-unavailable skip above deliberately happens
# BEFORE this: a skipped run sends nothing, and its silence is the signal.
ping_health "/start"

# Reintenta, y eso vale una semana de respaldos.
#
# EL INCIDENTE, del 2026-11-23 al 2026-12-07. Cuatro lunes seguidos sin copia,
# y el registro dice lo mismo las tres ultimas veces:
#
#   psql: error: could not translate host name "ep-...-.neon.tech" to address:
#         nodename nor servname provided, or not known
#
# No era el servidor: ese nombre resolvia sin problema cuando se miro, el
# 2026-12-13. Era la red de esta maquina en el instante en que el trabajo
# corre. Y el Mac estaba DESPIERTO al menos el 7 de diciembre —hay actividad
# suya ocho minutos antes en el registro de energia—, asi que no es "arranco
# dormido": es que a las nueve en punto del lunes la resolucion de nombres no
# estaba lista, o una VPN la tenia tomada.
#
# Este guion ya tenia una salida silenciosa para "Drive no esta montado"
# —arriba, y por la razon que explica alli— pero NINGUNA para "la red no
# esta". Un intento unico convierte un hipo de treinta segundos en una semana
# perdida, y ese es el coste real: del 9 de noviembre al 13 de diciembre no
# hubo ni una copia.
#
# No hace falta saber la causa para arreglarlo. backup-db.sh borra su conjunto
# incompleto antes de rendirse —lo dice en su propio mensaje—, asi que
# reintentar es seguro: no deja restos ni cuenta como respaldo lo que no lo es.
#
# Tres intentos con dos minutos de espera. El limite es deliberado: si la red
# no vuelve en los cuatro minutos que esto espera, el fallo es real y debe anunciarse como hoy, no
# quedarse colgado hasta que alguien lo mire.
INTENTOS=3
ESPERA=120
intento=1
while :; do
  if bash scripts/backup/backup-db.sh >>"$LOG" 2>&1; then
    [ "$intento" -gt 1 ] && log "    el intento $intento funciono; los anteriores fallaron"
    break
  fi
  if [ "$intento" -ge "$INTENTOS" ]; then
    announce_failure "the dump did not complete after $INTENTOS attempts"
    exit 1
  fi
  log "    intento $intento de $INTENTOS fallo; esperando ${ESPERA}s antes de reintentar"
  sleep "$ESPERA"
  intento=$((intento + 1))
done

# Worse than a failed dump, and worth different wording: a set exists and
# cannot be restored, which is the state ADR-055 says must never pass unnoticed.
#
# **Y el código 2 es «no pude medir», que NO es «no restauró».** El 2026-10-05
# esta comprobación anunció «did NOT restore» sobre un backup que
# `verify-restore.sh` acababa de demostrar idéntico: murió formateando su
# mensaje de éxito, y aquí sólo se veía un código distinto de cero. La alarma
# sigue sonando en los dos casos —no poder comprobar un backup merece un `/fail`
# igual que no poder restaurarlo— pero deja de decir cuál de los dos fue cuando
# no lo sabe.
#
# **Y se captura con `|| CODIGO=$?`, NO con `$?` dentro de un `if !`.** La
# primera versión de este bloque hacía lo segundo, y dentro del `then` de un
# `if ! cmd` el `$?` vale **0** —la negación es lo que tuvo éxito—, así que
# habría caído SIEMPRE en el `else` y dicho «did NOT restore»: el defecto que
# este cambio viene a arreglar, reintroducido en su propio arreglo. Reproducido
# antes de corregirlo: `if ! bash -c "exit 2"` da `$? = 0`, y
# `bash -c "exit 2" || c=$?` da 2.
CODIGO_VERIFY=0
bash scripts/backup/verify-restore.sh >>"$LOG" 2>&1 || CODIGO_VERIFY=$?
if [ "$CODIGO_VERIFY" -ne 0 ]; then
  if [ "$CODIGO_VERIFY" -eq 2 ]; then
    announce_failure "a backup was written and RESTORED, but its census could not be computed — unverified, not broken"
  else
    announce_failure "a backup was written but did NOT restore"
  fi
  exit 1
fi

# The success ping goes here and nowhere earlier: after the restore was
# verified, not after the dump was written. A ping that only means "the script
# finished" would reproduce the exact failure this is meant to catch — a set
# that exists and cannot be restored.
log "=== $(stamp) OK — backup written and verified ==="
ping_health
clear_failure_marker
exit 0
