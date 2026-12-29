#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap 'chmod -R u+rwx "$work" 2> /dev/null; rm -rf "$work"' EXIT
passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    printf 'FAIL: %s\n  expected: %s\n  got:      %s\n' "$1" "$2" "$3"
  fi
}

check_has() {
  if [[ "$3" == *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    printf 'FAIL: %s\n  expected to find: %s\n  in: %s\n' "$1" "$2" "$3"
  fi
}

check_lacks() {
  if [[ "$3" != *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    printf 'FAIL: %s\n  expected not to find: %s\n  in: %s\n' "$1" "$2" "$3"
  fi
}

mkdir "$work/bin"
cat > "$work/bin/restic" << 'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$STAND/restic-log"
shift 2
case "$1" in
  snapshots)
    [ ! -e "$STAND/no-backup" ] || { echo '[]'; exit 0; }
    printf '[{"id":"%s","time":"2026-12-29T03:30:07Z"}]\n' "$(printf 'a%.0s' {1..64})"
    ;;
  stats) printf '{"total_size":%s}\n' "${SIZE:-2048}" ;;
  restore)
    while [ "$1" != --target ]; do shift; done
    printf '%s %s\n' "$2" "$(stat -c %a "$2")" > "$STAND/target"
    mkdir -p "$2$STAND" && cp -a "$STAND/home" "$2$STAND/home"
    exit "${RESTORE_EXIT:-0}"
    ;;
  *) exit 9 ;;
esac
FAKE
cat > "$work/bin/docker" << 'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$STAND/docker-log"
case "$1" in
  ps) cat "$STAND/api-up" 2> /dev/null; exit "${DOCKER_EXIT:-0}" ;;
  compose) pwd > "$STAND/compose-in"; exit "${COMPOSE_EXIT:-0}" ;;
esac
FAKE
cat > "$work/bin/systemctl" << 'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$STAND/systemctl-log"
FAKE
cat > "$work/bin/ss" << 'FAKE'
#!/bin/bash
cat "$STAND/port-53" 2> /dev/null
exit 0
FAKE
cat > "$work/bin/install" << 'FAKE'
#!/bin/bash
kept=()
while [ $# -gt 0 ]; do
  case "$1" in
    -o | -g) printf '%s %s\n' "$1" "$2" >> "$STAND/owners"; shift 2 ;;
    *) kept+=("$1"); shift ;;
  esac
done
exec "$REAL_INSTALL" "${kept[@]}"
FAKE
cat > "$work/bin/stat" << 'FAKE'
#!/bin/bash
if [ "$*" = "-c %u .env" ]; then echo "${OWNER:-1000}"; exit; fi
if [ "$*" = "-c %g .env" ]; then echo 1000; exit; fi
exec "$REAL_STAT" "$@"
FAKE
chmod +x "$work"/bin/*
REAL_INSTALL=$(command -v install)
REAL_STAT=$(command -v stat)
export REAL_INSTALL REAL_STAT STAND="$work"
from="$work/home"
hub="$from/docker"
sys="$work/sys"

fresh() {
  rm -rf "$from" "$sys" "$work/live" "$work/no-backup" "$work/api-up" "$work/port-53" "$work"/*-log "$work/target" "$work/compose-in" "$work/owners"
  mkdir -p "$hub/api/data" "$hub/jarvis/data" "$hub/caddy/data/caddy/pki/authorities/local" "$hub/adguard/conf" "$hub/adguard/work/data" "$from/hub-memory" "$from/.claude" "$sys/run" "$sys/var/tmp" "$sys/etc/home-hub" "$sys/dev/dri"
  cp -r "$here" "$hub/host"
  printf 'services: {}\n' > "$hub/docker-compose.yaml"
  printf 'HUB_HOME=/home/you\n' > "$hub/.env"
  printf 'API_TOKEN=made-up-words\n' > "$hub/api/.env"
  printf 'cert\n' > "$hub/caddy/data/caddy/pki/authorities/local/root.crt"
  printf 'conf\n' > "$hub/adguard/conf/AdGuardHome.yaml"
  printf 'stats\n' > "$hub/adguard/work/data/stats.db"
  printf 'who\n' > "$hub/adguard/work/data/sessions.db"
  printf '{"a":1}\n' > "$hub/api/data/lists.json"
  printf '{}\n' > "$from/.claude.json"
  python3 -I -c 'import sqlite3, sys
db = sqlite3.connect(sys.argv[1])
db.execute("create table a (b)")
db.executemany("insert into a values (?)", [("x" * 900,) for _ in range(40)])
db.commit()' "$hub/kuma.db"
  printf 'BACKUP_FROM=%s\nRESTIC_REPOSITORY=/somewhere\nRESTIC_PASSWORD_FILE=/nowhere\n' "$from" > "$sys/etc/home-hub/backup.env"
}

run() {
  PATH="$work/bin:$PATH" HOME_HUB_RESTORE_ROOT="$sys" bash "$hub/host/restore.sh" "$@" 2>&1 < /dev/null
}

fresh
output=$(run)
check "with nothing asked it says how to call it" 2 $?
check_has "naming both" "<try | set-up>" "$output"
run sideways > /dev/null
check "a word it doesn't know is refused" 2 $?

mkdir "$sys/var/tmp/home-hub-restore.abc123" "$sys/var/tmp/someone-else"
run try > /dev/null
check "a copy left by a try that was killed is cleared, and nothing else" someone-else "$(ls "$sys/var/tmp")"
rmdir "$sys/var/tmp/someone-else"
flock "$sys/run/home-hub-restore.lock" sleep 20 &
until ! flock -n "$sys/run/home-hub-restore.lock" true; do sleep 0.05; done
output=$(run try)
check_has "two tries don't run at once" "Another try is running" "$output"
pkill -P $! 2> /dev/null
kill $! 2> /dev/null
wait 2> /dev/null
rm "$work/restic-log" "$work/docker-log"
before=$(cd "$from" && find . -type f -exec sha256sum {} + | sort)
output=$(run try)
check "a whole backup passes" 0 $?
check_lacks "with no problem named" PROBLEM "$output"
check_has "having opened the database and the saved files" "opened 1 databases and 1 of the hub's saved files" "$output"
check_has "saying when the backup was made" "made 2026-12-29 03:30" "$output"
check "it restores that one backup, checked, and never to the live folders" 1 "$(grep -c -- "restore a\{64\} --quiet --verify --target $sys/var/tmp/home-hub-restore\.[A-Za-z0-9]*$" "$work/restic-log")"
check "into a folder only root can open" 700 "$(cut -d' ' -f2 "$work/target")"
check_has "and checks the compose file in the copy" "$sys/var/tmp/home-hub-restore." "$(cat "$work/compose-in")"
check "without its settings being printed" "compose config --quiet" "$(cat "$work/docker-log")"
check "the copy is gone after" "" "$(ls -A "$sys/var/tmp")"
check "and nothing live changed" "$before" "$(cd "$from" && find . -type f -exec sha256sum {} + | sort)"
check_lacks "no setting's value is shown" made-up-words "$output"

fresh
truncate -s 8192 "$hub/kuma.db"
printf '{"a":' > "$hub/api/data/lists.json"
rm "$hub/api/.env"
output=$(run try)
check "a damaged backup fails" 1 $?
check_has "naming a database that's cut short" "PROBLEM kuma.db is damaged" "$output"
check_has "a saved file that's cut short" "PROBLEM api/data/lists.json is damaged" "$output"
check_has "and a settings file that isn't there" "PROBLEM docker/api/.env is missing" "$output"
check "and the copy is gone all the same" "" "$(ls -A "$sys/var/tmp")"

fresh
output=$(RESTORE_EXIT=1 run try)
check "a restore restic isn't happy with fails" 1 $?
check_has "and says so" "PROBLEM restic couldn't bring everything back whole" "$output"
output=$(COMPOSE_EXIT=1 run try)
check_has "so does a compose file that can't be read with its settings" "PROBLEM the restored compose file" "$output"

fresh
output=$(SIZE=999999999999999 run try)
check "one too big for the disk isn't started" 1 $?
check "nothing is restored" 0 "$(grep -c ' restore ' "$work/restic-log")"
touch "$work/no-backup"
output=$(run try)
check "no backup at all is a failure" 1 $?
check_has "in words" "Couldn't find a backup of this server" "$output"
rm "$sys/etc/home-hub/backup.env"
output=$(run try)
check "and with backups never set up" 1 $?
check_has "it says that" "Backups aren't set up on this machine" "$output"

fresh
touch "$sys/dev/dri/renderD128"
mkdir -p "$sys/var/lib/home-hub"
printf '%s\n' home-hub-backup.timer 'home-hub-scout@you.timer' home-hub-overnight@you.timer home-hub-gone.timer wifi-watchdog.timer 'home-hub-x; rm -rf' ssh.service > "$sys/var/lib/home-hub/units-on"
output=$(run set-up)
check "a restored hub on a new machine is made ready" 0 $?
check "with the folders a backup leaves out" yes "$([ -d "$sys/home/you/media/library" ] && [ -d "$sys/home/you/media/downloads/torrents" ] && [ -d "$hub/jellyfin/cache" ] && [ -d "$sys/var/log/wifi-watchdog" ] && echo yes)"
check "made as you, never as root" "-g 1000 -o 1000" "$(sort -u "$work/owners" | tr '\n' ' ' | sed 's/ $//')"
check "AdGuard's two busy files are moved aside, not deleted" "sessions.db.from-backup stats.db.from-backup" "$(ls "$hub/adguard/work/data" | tr '\n' ' ' | sed 's/ $//')"
check "the backup command is in place and can be run" 755 "$(stat -c %a "$sys/usr/local/sbin/home-hub-backup")"
check "its timer is a plain file" 644 "$(stat -c %a "$sys/etc/systemd/system/home-hub-backup.timer")"
check "the lab's overnight units aren't put on a server" "" "$(ls "$sys/etc/systemd/system" | grep overnight)"
check "systemd reads them, Docker takes its settings, and nothing is turned on" "daemon-reload
restart docker" "$(cat "$work/systemctl-log")"
check_has "it says what was on, less the backup, the lab's and anything no longer there" "enable --now home-hub-scout@you.timer wifi-watchdog.timer
" "$output"
check_lacks "and never anything odd in that list" "rm -rf" "$output"
check_has "and the line to start with" "  docker compose up -d --build
" "$output"
check "the hub itself is left stopped" "ps -q --filter label=com.docker.compose.project.working_dir=$hub" "$(cat "$work/docker-log")"
printf 'mine\n' > "$sys/etc/docker/daemon.json"
printf 'new\n' > "$hub/adguard/work/data/stats.db"
output=$(run set-up)
check "it can be run twice" 0 $?
check "leaving Docker's own settings, and what was moved aside, as they are" "mine stats" "$(cat "$sys/etc/docker/daemon.json") $(cat "$hub/adguard/work/data/stats.db.from-backup")"

fresh
output=$(run set-up)
check_has "with no graphics device Jellyfin is left out of the line" "docker compose up -d --build --scale jellyfin=0" "$output"
check_has "and with no list of timers it says where to look" "doesn't say which timers were on" "$output"

fresh
echo here > "$work/port-53"
output=$(run set-up)
check "something on AdGuard's port isn't ready" 1 $?
check_has "and says how to see it" "sudo ss -lntup 'sport = :53'" "$output"

refused() {
  check "$1" "1 $2" "$? $([ -e "$sys/usr" ] || [ -e "$hub/jellyfin" ] && echo changed || echo untouched)"
}
fresh
echo abc > "$work/api-up"
run set-up > /dev/null
refused "a machine whose hub is running is refused, with nothing touched" untouched
fresh
DOCKER_EXIT=1 run set-up > /dev/null
refused "so is one with no Docker" untouched
fresh
OWNER=1001 run set-up > /dev/null
refused "and files that belong to another user" untouched
fresh
: > "$hub/.env"
run set-up > /dev/null
refused "and one that doesn't say where home is" untouched
fresh
rm "$hub/api/.env"
run set-up > /dev/null
refused "and one that isn't a restored hub" untouched

pairs() {
  sed -n '/^destination() {/,/^}/p' "$1" | grep 'echo /usr/local'
}
check "it installs each command where hub-update.sh does" "$(pairs "$here/hub-update.sh")" "$(pairs "$here/restore.sh" | grep -v mission-pull)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
