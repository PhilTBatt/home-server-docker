#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap 'left_running=$(jobs -p); [ -n "$left_running" ] && kill -KILL $left_running 2> /dev/null; [ -n "$work" ] && chmod -R u+rwx "$work" 2> /dev/null; [ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
printf 'docker %s\n' "$*" >> "$STAND/log"
pwd > "$STAND/docker-cwd"
[ "$1" = compose ] || exit 9
shift
case "$1" in
  ps)
    [ "${DOCKER_PS_EXIT:-0}" -eq 0 ] || exit "$DOCKER_PS_EXIT"
    cat "$STAND/running"
    ;;
  stop)
    shift
    cp "$HOME_HUB_BACKUP_STATUS/backup-stopped" "$STAND/list-at-stop" 2> /dev/null
    [ "${DOCKER_STOP_EXIT:-0}" -eq 0 ] || exit "$DOCKER_STOP_EXIT"
    for app in "$@"; do
      grep -vxF -- "$app" "$STAND/running" > "$STAND/running.new"
      mv "$STAND/running.new" "$STAND/running"
    done
    ;;
  start)
    shift
    if [ -e "$STAND/hold-start" ]; then
      touch "$STAND/in-start"
      while [ -e "$STAND/hold-start" ]; do sleep 0.05; done
    fi
    for app in "$@"; do
      if grep -qxF -- "$app" "$STAND/wont-start" 2> /dev/null; then exit 1; fi
    done
    for app in "$@"; do
      grep -qxF -- "$app" "$STAND/running" || printf '%s\n' "$app" >> "$STAND/running"
    done
    ;;
  *) exit 9 ;;
esac
exit 0
FAKE
cat > "$work/bin/restic" <<'FAKE'
#!/bin/bash
printf 'restic %s\n' "$*" >> "$STAND/log"
if [ "$1" = --retry-lock ]; then shift 2; fi
case "$1" in
  cat) exit "${RESTIC_CAT_EXIT:-0}" ;;
  backup)
    if [ "$2" = --dry-run ]; then exit "${RESTIC_DRY_EXIT:-0}"; fi
    cp "$STAND/running" "$STAND/running-at-backup"
    trap -p PIPE > "$STAND/restic-pipe"
    if [ -e "$STAND/mend" ]; then rm -f "$STAND/wont-start"; fi
    if [ -e "$STAND/hold-restic" ]; then
      echo $$ > "$STAND/restic-pid"
      touch "$STAND/in-restic"
      while [ -e "$STAND/hold-restic" ]; do sleep 0.05; done
    fi
    exit "${RESTIC_BACKUP_EXIT:-0}"
    ;;
  forget) exit "${RESTIC_FORGET_EXIT:-0}" ;;
esac
exit 9
FAKE
cat > "$work/bin/curl" <<'FAKE'
#!/bin/bash
printf 'curl\n' >> "$STAND/log"
printf '%s\n' "$*" >> "$STAND/curl-args"
cat >> "$STAND/curl-stdin"
exit "${CURL_EXIT:-0}"
FAKE
cat > "$work/bin/sync" <<'FAKE'
#!/bin/bash
printf 'sync %s\n' "$*" >> "$STAND/log"
FAKE
cat > "$work/bin/id" <<'FAKE'
#!/bin/bash
if [ "$*" = -u ]; then echo "${FAKE_UID:-1000}"; else exit 9; fi
FAKE
chmod +x "$work/bin/docker" "$work/bin/restic" "$work/bin/curl" "$work/bin/sync" "$work/bin/id"

passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got:      $3"
  fi
}

check_has() {
  if [[ "$3" == *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected to find: $2"
    echo "  in: $3"
  fi
}

check_lacks() {
  if [[ "$3" != *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected not to find: $2"
    echo "  in: $3"
  fi
}

from="$work/home/hub"
state="$work/state"
settings="$work/etc/backup.env"
list="$state/backup-stopped"
ping_url="https://hc.example/ping/0000-test-check"
eight="jellyfin sonarr radarr prowlarr seerr kuma beszel qbittorrent"
excludes="--exclude $from/docker/jellyfin/cache --exclude $from/docker/hub/map/tiles --exclude $from/docker/try/site --exclude $from/docker/api/data/drive-films --exclude $from/docker/api/data/explainer-clips --exclude $state/backup-*"
homes="$from/docker $from/hub-memory $from/.claude $from/.claude.json"
excludes="--exclude $from/docker/api/data/flights/films $excludes"
paths="$homes $state"
units="$work/units"
a_time='20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'

fresh() {
  rm -rf "$work/home" "$state" "$work/etc" "$units"
  rm -f "$work/log" "$work/curl-args" "$work/curl-stdin" "$work/out" "$work/err" "$work/docker-cwd" "$work/list-at-stop" "$work/running-at-backup" \
    "$work/wont-start" "$work/mend" "$work/hold-restic" "$work/hold-start" "$work/in-restic" "$work/in-start" "$work/restic-pid" "$work/pwned" "$work/backup.lock"
  mkdir -p "$from/docker" "$from/hub-memory" "$from/.claude" "$work/etc"
  : > "$from/.claude.json"
  printf 'BACKUP_FROM=%s\nRESTIC_REPOSITORY=/srv/backup-test\nRESTIC_PASSWORD_FILE=/etc/home-hub/restic-password\nHEALTHCHECK_URL=%s\n' "$from" "$ping_url" > "$settings"
  printf '%s\n' adguard $eight caddy api > "$work/running"
  : > "$work/log"
  unset DOCKER_PS_EXIT DOCKER_STOP_EXIT RESTIC_CAT_EXIT RESTIC_DRY_EXIT RESTIC_BACKUP_EXIT RESTIC_FORGET_EXIT CURL_EXIT FAKE_UID LOCK_WAIT
}

backup() {
  PATH="$work/bin:$PATH" STAND="$work" HOME_HUB_BACKUP_SETTINGS="${SETTINGS_AT-$settings}" HOME_HUB_BACKUP_UNITS="$units" HOME_HUB_BACKUP_STATUS="${STATUS_AT-$state}" HOME_HUB_BACKUP_LOCK="$work/backup.lock" HOME_HUB_BACKUP_LOCK_WAIT="${LOCK_WAIT:-1}" \
    bash "$here/backup.sh" "$@" < /dev/null
}

begin() {
  (
    export PATH="$work/bin:$PATH" STAND="$work" HOME_HUB_BACKUP_SETTINGS="$settings" HOME_HUB_BACKUP_UNITS="$units" HOME_HUB_BACKUP_STATUS="$state" HOME_HUB_BACKUP_LOCK="$work/backup.lock" HOME_HUB_BACKUP_LOCK_WAIT="${LOCK_WAIT:-1}"
    exec bash "$here/backup.sh" "$@" < /dev/null > "$work/out" 2> "$work/err"
  ) &
  pid=$!
}

until_there() {
  local tries=0
  while [ ! -e "$1" ]; do
    tries=$((tries + 1))
    [ "$tries" -le 200 ] || return 1
    sleep 0.05
  done
}

until_free() {
  local tries=0
  until flock -n "$work/backup.lock" true 2> /dev/null; do
    tries=$((tries + 1))
    [ "$tries" -le 200 ] || return 1
    sleep 0.05
  done
}

held() {
  touch "$work/hold-restic"
  begin "$@"
  until_there "$work/in-restic"
  restic_pid=$(cat "$work/restic-pid")
}

ended() {
  wait "$pid"
  code=$?
} 2> /dev/null

sent() {
  kill "$@"
  ended
} 2> /dev/null

log() {
  cat "$work/log"
}

docker_log() {
  grep '^docker ' "$work/log"
}

up() {
  sort "$work/running" | tr '\n' ' ' | sed 's/ $//'
}

all_up=$(printf '%s\n' adguard $eight caddy api | sort | tr '\n' ' ' | sed 's/ $//')
last_run() {
  cat "$state/backup-last-run" 2> /dev/null
}

fresh
output=$(backup --sideways 2>&1)
check "an option it doesn't know stops it" 1 $?
check "with how to call it" "Usage: sudo home-hub-backup [--dry-run | --start-stopped]" "$output"
check "before anything is run" "" "$(log)"
check "or written" no "$([ -e "$state" ] && echo yes || echo no)"

fresh
output=$(STATUS_AT="" backup --dry-run 2>&1)
check "not root, with only the settings pointed elsewhere, it refuses" "1 Run this as root: sudo home-hub-backup" "$? $output"
output=$(SETTINGS_AT="" backup --dry-run 2>&1)
check "and with only the status folder pointed elsewhere" "1 Run this as root: sudo home-hub-backup" "$? $output"
output=$(SETTINGS_AT="" backup --start-stopped 2>&1)
check "and the put-back alone needs root the same" "1 Run this as root: sudo home-hub-backup" "$? $output"
check "having run nothing" "" "$(log)"
check "the settings are root's own unless both are pointed elsewhere" 1 "$(grep -c '^settings=${HOME_HUB_BACKUP_SETTINGS:-/etc/home-hub/backup.env}$' "$here/backup.sh")"
check "and the status folder is the one the API reads" 1 "$(grep -c '^status_dir=${HOME_HUB_BACKUP_STATUS:-/var/lib/home-hub}$' "$here/backup.sh")"
check "the apps it may stop are these eight, in this order" "apps=($eight)" "$(grep '^apps=' "$here/backup.sh")"

fresh
output=$(backup 2> "$work/err")
code=$?
check "a good run ends well" 0 "$code"
check "and with both folders pointed elsewhere it runs without being root" "" "$(cat "$work/err")"
check "it opens the repository, lists what's running, notes what it's about to stop, stops the eight in order, backs up, starts them, then removes old backups" "restic cat config
docker compose ps --status running --services
sync $list.tmp
sync $state
docker compose stop $eight
restic backup $excludes $paths
docker compose start $eight
restic --retry-lock 2h forget --prune --group-by host --keep-daily 7 --keep-weekly 4 --keep-monthly 6
curl" "$(log)"
check "it says what it stops and starts" "Stopping: $eight
Starting: $eight" "$output"
check "docker is run from the docker folder" "$from/docker" "$(cat "$work/docker-cwd")"
check "the eight were down while restic copied, and nothing else was" "adguard api caddy" "$(sort "$work/running-at-backup" | tr '\n' ' ' | sed 's/ $//')"
check "and everything is up afterwards" "$all_up" "$(up)"
check "restic is left to deal with a broken pipe its own way" "$(trap -p PIPE)" "$(cat "$work/restic-pipe")"
check "the last run is a time and ok" 1 "$(grep -c -x "$a_time ok" "$state/backup-last-run")"
check "the last good backup is a time" 1 "$(grep -c -x "$a_time" "$state/backup-last-success")"
check "nothing else is left in the status folder" "backup-last-run backup-last-success units-on" "$(ls -A "$state" | tr '\n' ' ' | sed 's/ $//')"
check "Healthchecks is told once, with the result as the body and the address on stdin" "-fsS -m 10 --retry 5 -o /dev/null --data-raw ok -K -" "$(cat "$work/curl-args")"
check "the address ends with the exit code" "url = \"$ping_url/0\"" "$(cat "$work/curl-stdin")"
check_lacks "and is never on curl's command line" "hc.example" "$(cat "$work/curl-args")"
check "the list was whole before the first stop" "$(printf '%s\n' $eight)" "$(cat "$work/list-at-stop")"

fresh
mkdir -p "$units/timers.target.wants" "$units/multi-user.target.wants" "$state"
: > "$units/timers.target.wants/home-hub-updates.timer"
: > "$units/timers.target.wants/home-hub-scout@you.timer"
: > "$units/timers.target.wants/apt-daily.timer"
: > "$units/timers.target.wants/home-hub bad.timer"
: > "$units/multi-user.target.wants/wifi-watchdog.timer"
: > "$units/home-hub-look@.timer"
backup > /dev/null 2>&1
check "a backup notes which of the hub's own timers and services are on, and nothing else" "home-hub-scout@you.timer home-hub-updates.timer wifi-watchdog.timer" "$(tr '\n' ' ' < "$state/units-on" | sed 's/ $//')"
check_has "and keeps the status folder, less this machine's own backup results" "--exclude $state/backup-* $homes $state" "$(log)"
rm -r "$units"
backup > /dev/null 2>&1
check "a machine with none on yet doesn't wipe the list a restore brought back" 3 "$(grep -c . "$state/units-on")"
backup --dry-run > /dev/null 2>&1
check_has "a dry run counts the status folder too when it's there" "restic backup --dry-run $excludes $paths" "$(log)"

fresh
printf '%s\n' adguard jellyfin kuma api > "$work/running"
output=$(backup 2>&1)
check "only the apps that are running are stopped and started" "docker compose ps --status running --services
docker compose stop jellyfin kuma
docker compose start jellyfin kuma" "$(docker_log)"
check "so one stopped by hand beforehand stays stopped" "adguard api jellyfin kuma" "$(up)"
check "and the list held only what the script stopped itself" "jellyfin
kuma" "$(cat "$work/list-at-stop")"

fresh
printf '%s\n' adguard caddy api > "$work/running"
output=$(backup 2>&1)
check "with none of the eight running nothing is stopped, started or noted, and the backup still runs" "0 restic cat config
docker compose ps --status running --services
restic backup $excludes $paths
restic --retry-lock 2h forget --prune --group-by host --keep-daily 7 --keep-weekly 4 --keep-monthly 6
curl" "$? $(log)"
check "and counts as ok" 1 "$(grep -c -x "$a_time ok" "$state/backup-last-run")"

fresh
sed -i '/^HEALTHCHECK_URL=/d' "$settings"
backup > /dev/null 2>&1
check "with no Healthchecks address nothing is sent" 0 "$(grep -c '^curl$' "$work/log")"
check "and the run is still recorded" 1 "$(grep -c -x "$a_time ok" "$state/backup-last-run")"

fresh
printf "HEALTHCHECK_URL='%s'\n" 'https://hc.example/a"b\c' >> "$settings"
backup > /dev/null 2>&1
check "an address with a quote or a backslash can't end the line it's given to curl on" 'url = "https://hc.example/a\"b\\c/0"' "$(cat "$work/curl-stdin")"

fresh
CURL_EXIT=22 backup > /dev/null 2> "$work/err"
check "when Healthchecks can't be told, it says so and the run still counts" "0 Couldn't tell Healthchecks how the backup went." "$? $(cat "$work/err")"

fresh
output=$(backup --dry-run 2>&1)
check "a dry run ends well and says what it would stop" "0 Dry run: would stop $eight, back up, then start them again." "$? $output"
check "it only asks restic what it would do" "restic cat config
docker compose ps --status running --services
restic backup --dry-run $excludes $homes
restic forget --dry-run --group-by host --keep-daily 7 --keep-weekly 4 --keep-monthly 6" "$(log)"
check "and writes nothing, not even the status folder" no "$([ -e "$state" ] && echo yes || echo no)"
check "and everything stays up" "$all_up" "$(up)"

fresh
printf '%s\n' adguard api > "$work/running"
check "a dry run with none of them running says nothing would stop" "Dry run: would stop nothing, back up, then start them again." "$(backup --dry-run 2>&1)"
fresh
RESTIC_DRY_EXIT=7 backup --dry-run > /dev/null 2>&1
check "a dry run restic refuses ends with restic's code and goes no further" "7 0" "$? $(grep -c '^restic forget' "$work/log")"

fresh
rm "$settings"
backup > /dev/null 2> "$work/err"
check "with no settings file it stops" 1 $?
check_has "saying what's needed" "Not set up yet: $settings is missing. It needs BACKUP_FROM, RESTIC_REPOSITORY and RESTIC_PASSWORD_FILE, and can have HEALTHCHECK_URL." "$(cat "$work/err")"
check "and records why" 1 "$(grep -c -x "$a_time it isn't set up yet" "$state/backup-last-run")"
check "having run nothing" "" "$(log)"

for name in BACKUP_FROM RESTIC_REPOSITORY RESTIC_PASSWORD_FILE; do
  fresh
  sed -i "/^$name=/d" "$settings"
  backup > /dev/null 2> "$work/err"
  check "a missing $name is named" "1 Missing setting in $settings: $name" "$? $(cat "$work/err")"
  check "and recorded by name" 1 "$(grep -c -x "$a_time a setting is missing: $name" "$state/backup-last-run")"
  check "with nothing stopped" 0 "$(grep -c 'compose stop' "$work/log")"
done

fresh
rmdir "$from/hub-memory"
backup > /dev/null 2> "$work/err"
check "a missing folder to back up stops it, by name on the terminal" "1 Missing: $from/hub-memory" "$? $(cat "$work/err")"
check "and without the name in the status" 1 "$(grep -c -x "$a_time something to back up is missing (the dry run says what)" "$state/backup-last-run")"
check "Healthchecks is told it failed, with the same words" "url = \"$ping_url/1\" -fsS -m 10 --retry 5 -o /dev/null --data-raw something to back up is missing (the dry run says what) -K -" "$(cat "$work/curl-stdin") $(cat "$work/curl-args")"

fresh
RESTIC_CAT_EXIT=1 backup > /dev/null 2> "$work/err"
check "a repository that won't open stops it before anything is stopped" "1 restic cat config
curl" "$? $(log)"
check "and is recorded" 1 "$(grep -c -x "$a_time couldn't open the backup repository" "$state/backup-last-run")"

fresh
DOCKER_PS_EXIT=1 backup > /dev/null 2>&1
check "when the running apps can't be listed nothing is stopped or backed up" "1 0 0" "$? $(grep -c 'compose stop' "$work/log") $(grep -c '^restic backup' "$work/log")"
check "and that's recorded" 1 "$(grep -c -x "$a_time couldn't list the running apps" "$state/backup-last-run")"

fresh
DOCKER_STOP_EXIT=1 backup > /dev/null 2> "$work/err"
check "when they don't all stop, nothing is backed up and they're started again" "1 docker compose ps --status running --services
docker compose stop $eight
docker compose start $eight" "$? $(docker_log)"
check "with no backup tried" 0 "$(grep -c '^restic backup' "$work/log")"
check "and that's recorded" 1 "$(grep -c -x "$a_time the apps didn't all stop" "$state/backup-last-run")"
check "and the list is gone once they're started" no "$([ -e "$list" ] && echo yes || echo no)"

fresh
RESTIC_BACKUP_EXIT=3 backup > /dev/null 2> "$work/err"
check "when restic fails, the apps are started again and no old backups are removed" "1 docker compose start $eight 0" "$? $(grep 'compose start' "$work/log") $(grep -c '^restic forget' "$work/log")"
check "with restic's code recorded" 1 "$(grep -c -x "$a_time restic backup exited with 3" "$state/backup-last-run")"
check "and no good backup claimed" no "$([ -e "$state/backup-last-success" ] && echo yes || echo no)"
check_has "and said" "The backup failed: restic exited with 3, so no old backups were removed." "$(cat "$work/err")"
check "Healthchecks is told it failed" "url = \"$ping_url/1\"" "$(cat "$work/curl-stdin")"
check "everything is up again" "$all_up" "$(up)"

fresh
RESTIC_FORGET_EXIT=5 backup > /dev/null 2> "$work/err"
check "when removing old backups fails, the backup itself still counts as made" "1 yes" "$? $([ -e "$state/backup-last-success" ] && echo yes || echo no)"
check "and the run says what failed" 1 "$(grep -c -x "$a_time removing old backups failed (restic exited with 5)" "$state/backup-last-run")"
check "with the apps already up" "$all_up" "$(up)"

fresh
printf 'sonarr\n' > "$work/wont-start"
backup > /dev/null 2> "$work/err"
check "when they don't all start again it stops there, before removing old backups" "1 0" "$? $(grep -c '^restic forget' "$work/log")"
check "the backup still counts as made" yes "$([ -e "$state/backup-last-success" ] && echo yes || echo no)"
check "the run says so" 1 "$(grep -c -x "$a_time the apps didn't all start again" "$state/backup-last-run")"
check_has "with the command to do it by hand" "They didn't all start. Run this yourself once whatever stops them is fixed: sudo home-hub-backup --start-stopped" "$(cat "$work/err")"
check "they're tried once, not again on the way out" 1 "$(grep -c 'compose start' "$work/log")"
check "and the list stays, so the put-back can try again" "$(printf '%s\n' $eight)" "$(cat "$list")"
rm "$work/wont-start"
by_hand=$(sed -n 's/^.*Run this yourself once whatever stops them is fixed: sudo home-hub-backup \(.*\)$/\1/p' "$work/err")
output=$(backup $by_hand 2>&1)
check "which, run as it says, starts them and removes the list" "0 no $all_up" "$? $([ -e "$list" ] && echo yes || echo no) $(up)"
grep -vx qbittorrent "$work/running" > "$work/running.new" && mv "$work/running.new" "$work/running"
: > "$work/log"
output=$(backup 2>&1)
check "so an app stopped by hand after that stays stopped the next night" "0 docker compose stop jellyfin sonarr radarr prowlarr seerr kuma beszel
docker compose start jellyfin sonarr radarr prowlarr seerr kuma beszel" "$? $(grep -E 'compose (start|stop)' "$work/log")"
check "and isn't running" 0 "$(grep -cx qbittorrent "$work/running")"

fresh
mkdir -p "$list.tmp"
printf 'sonarr\n' > "$work/wont-start"
output=$(backup 2>&1)
check_has "when there's no list to start them from, the command to do it by hand is the plain one" "They didn't all start. Run this yourself: cd $from/docker && docker compose start $eight" "$output"
check_lacks "never the put-back, which would find nothing to start" "--start-stopped" "$output"
rmdir "$list.tmp"

fresh
held
kill -HUP "$pid"
sleep 0.7
check "after a hang-up nothing is started while restic is still copying" 0 "$(grep -c 'compose start' "$work/log")"
check "and nothing is recorded yet" no "$([ -e "$state/backup-last-run" ] && echo yes || echo no)"
rm "$work/hold-restic"
ended
check "then it ends as a failure" 1 "$code"
check "recorded as stopped before finishing, never ok" 1 "$(grep -c -x "$a_time stopped before finishing" "$state/backup-last-run")"
check "with no good backup claimed" no "$([ -e "$state/backup-last-success" ] && echo yes || echo no)"
check "Healthchecks is told it failed, not that it went well" "url = \"$ping_url/1\" -fsS -m 10 --retry 5 -o /dev/null --data-raw stopped before finishing -K -" "$(cat "$work/curl-stdin") $(cat "$work/curl-args")"
check "the apps are started again, and old backups are left alone" "docker compose start $eight 0" "$(grep 'compose start' "$work/log") $(grep -c '^restic forget' "$work/log")"
check "and the list is gone" no "$([ -e "$list" ] && echo yes || echo no)"

fresh
held
sent -HUP "$pid" "$restic_pid"
check "a hang-up that reaches restic too, as a closed terminal does, starts the apps without waiting" "1 $all_up" "$code $(up)"
check "and is recorded as stopped before finishing" 1 "$(grep -c -x "$a_time stopped before finishing" "$state/backup-last-run")"

for signal in ALRM USR1 USR2; do
  fresh
  held
  sent "-$signal" "$pid"
  check "ended by $signal, the run is never recorded as ok" 1 "$(grep -c -x "$a_time stopped before finishing" "$state/backup-last-run")"
  check "and Healthchecks is told it failed" "url = \"$ping_url/1\"" "$(cat "$work/curl-stdin")"
  check "and the apps are started again" "$all_up" "$(up)"
  kill -KILL "$restic_pid" 2> /dev/null
done

fresh
held
kill -PIPE "$pid"
sleep 0.3
check "a broken-pipe signal doesn't end the run" yes "$(kill -0 "$pid" 2> /dev/null && echo yes || echo no)"
rm "$work/hold-restic"
ended
check "which goes on to finish and is recorded as it went" "0 1" "$code $(grep -c -x "$a_time ok" "$state/backup-last-run")"
check "with old backups removed and everything up" "1 $all_up" "$(grep -c '^restic --retry-lock 2h forget --prune' "$work/log") $(up)"

fresh
touch "$work/hold-restic"
PATH="$work/bin:$PATH" STAND="$work" HOME_HUB_BACKUP_SETTINGS="$settings" HOME_HUB_BACKUP_UNITS="$units" HOME_HUB_BACKUP_STATUS="$state" HOME_HUB_BACKUP_LOCK="$work/backup.lock" HOME_HUB_BACKUP_LOCK_WAIT=1 \
  bash "$here/backup.sh" < /dev/null 2> "$work/err" | { read -r first; exec <&-; echo "$first" > "$work/first-line"; until_there "$work/in-restic"; rm "$work/hold-restic"; }
check "its output going away after the first line" "Stopping: $eight" "$(cat "$work/first-line")"
check "doesn't leave the apps stopped" "docker compose start $eight $all_up" "$(grep 'compose start' "$work/log") $(up)"
check "and the run is recorded as it went" 1 "$(grep -c -x "$a_time ok" "$state/backup-last-run")"
check "with the list gone" no "$([ -e "$list" ] && echo yes || echo no)"
rm -f "$work/first-line"

fresh
held
kill -TERM "$pid"
sleep 0.7
check "told to stop on its own, it waits for restic before starting anything" 0 "$(grep -c 'compose start' "$work/log")"
rm "$work/hold-restic"
ended
check "then starts the apps and records that it was stopped" "1 1 $all_up" "$code $(grep -c -x "$a_time stopped before finishing" "$state/backup-last-run") $(up)"

fresh
held
sent -TERM "$pid" "$restic_pid"
check "told to stop along with a restic that hangs, as the unit's time limit does, the apps are started again at once" "1 $all_up" "$code $(up)"
check "and it's recorded as stopped before finishing" 1 "$(grep -c -x "$a_time stopped before finishing" "$state/backup-last-run")"
check "and Healthchecks is told it failed" "url = \"$ping_url/1\"" "$(cat "$work/curl-stdin")"
check "and the list is gone" no "$([ -e "$list" ] && echo yes || echo no)"
check "restic was still held, so it was the signal that ended it" yes "$([ -e "$work/hold-restic" ] && echo yes || echo no)"

fresh
printf '%s\n' adguard jellyfin sonarr kuma api > "$work/running"
held
sent -KILL "$pid"
check "killed outright, nothing can be started or recorded by the run itself" "0 no" "$(grep -c 'compose start' "$work/log") $([ -e "$state/backup-last-run" ] && echo yes || echo no)"
check "but the list of what it stopped is still there" "jellyfin
sonarr
kuma" "$(cat "$list")"
output=$(backup --start-stopped 2>&1)
check "while that run's restic is still going, the put-back leaves things alone" "0 A backup is running, and it starts its own apps again when it's done, so nothing was started here." "$? $output"
check "starting nothing and keeping the list" "0 yes" "$(grep -c 'compose start' "$work/log") $([ -e "$list" ] && echo yes || echo no)"
kill -KILL "$restic_pid"
until_free
: > "$work/log"
output=$(backup --start-stopped 2>&1)
check "once it's gone, the put-back starts exactly what was stopped" "0 docker compose start jellyfin sonarr kuma" "$? $(log)"
check "saying so" "Starting what a backup that was cut short left stopped: jellyfin sonarr kuma" "$output"
check "the apps that weren't running before the backup stay stopped" "adguard api jellyfin kuma sonarr" "$(up)"
check "the list is removed" no "$([ -e "$list" ] && echo yes || echo no)"
check "and the put-back records nothing and tells Healthchecks nothing" "no no" "$([ -e "$state/backup-last-run" ] && echo yes || echo no) $([ -e "$work/curl-args" ] && echo yes || echo no)"

fresh
printf '%s\n' adguard jellyfin sonarr kuma api > "$work/running"
held
sent -KILL "$pid" "$restic_pid"
until_free
rm "$work/hold-restic"
: > "$work/log"
output=$(backup 2>&1)
check "after a kill, the next run starts what was left stopped first, then runs as usual" "0 docker compose start jellyfin sonarr kuma
restic cat config
docker compose ps --status running --services
sync $list.tmp
sync $state
docker compose stop jellyfin sonarr kuma
restic backup $excludes $paths
docker compose start jellyfin sonarr kuma
restic --retry-lock 2h forget --prune --group-by host --keep-daily 7 --keep-weekly 4 --keep-monthly 6
curl" "$? $(log)"
check_has "saying what it found" "Starting what a backup that was cut short left stopped: jellyfin sonarr kuma" "$output"
check "they were down again for the copy" "adguard api" "$(sort "$work/running-at-backup" | tr '\n' ' ' | sed 's/ $//')"
check "and are up afterwards, with the ones stopped by hand still stopped" "adguard api jellyfin kuma sonarr" "$(up)"
check "the run is ok and the list is gone" "1 no" "$(grep -c -x "$a_time ok" "$state/backup-last-run") $([ -e "$list" ] && echo yes || echo no)"

fresh
output=$(backup --start-stopped 2>&1)
check "with no list, the put-back starts nothing and says so" "0 No app is listed as left stopped by a backup, so nothing was started." "$? $output"
check "running nothing" "" "$(log)"
check "and writing nothing" "" "$(ls -A "$state" 2> /dev/null)"

fresh
mkdir -p "$state"
printf '%s\n' adguard api > "$work/running"
printf 'qbittorrent\nkuma\njellyfin\n' > "$list"
output=$(backup --start-stopped 2>&1)
check "a good list is started in the script's own order, whatever order the file has" "0 docker compose start jellyfin kuma qbittorrent" "$? $(log)"
check "from the docker folder" "$from/docker" "$(cat "$work/docker-cwd")"
check "and removed" "" "$(ls -A "$state")"

fresh
mkdir -p "$state"
printf 'seerr\nbeszel\n' > "$list"
output=$(backup --start-stopped 2>&1)
check "a stale list, naming apps that are running again, is started harmlessly and removed" "0 docker compose start seerr beszel $all_up no" "$? $(log) $(up) $([ -e "$list" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
: > "$list"
output=$(backup --start-stopped 2>&1)
check "an empty list starts nothing and is removed" "0 No app is listed as left stopped by a backup, so nothing was started.  no" "$? $output $(log) $([ -e "$list" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
printf '%s\n' adguard > "$work/running"
{
  printf '%s\n' 'jellyfin; touch '"$work"'/pwned' '$(touch '"$work"'/pwned)' '`touch '"$work"'/pwned`' '--project-directory /tmp' '-f' '/etc/passwd' '../../etc' 'api' 'caddy' 'adguard' 'JELLYFIN' 'kuma ' ' sonarr' 'radarr prowlarr' 'seerr*' '*' ''
  head -c 3000 /dev/zero | tr '\000' 'a'
  printf '\nkuma\nkuma\nbeszel\000\n'
  head -c 6000 /dev/zero | tr '\000' 'b'
  printf '\nqbittorrent\n'
} > "$list"
output=$(backup --start-stopped 2> "$work/err")
check "a hostile list can only start names from the script's own eight, each matched whole" "0 docker compose start kuma beszel" "$? $(log)"
check "nothing in it is ever run" no "$([ -e "$work/pwned" ] && echo yes || echo no)"
check "nothing past the first 4096 bytes is read" 0 "$(grep -c qbittorrent "$work/log")"
check_lacks "and none of its other text is printed" "pwned" "$output"
check "or complained about" "" "$(cat "$work/err")"
check "and it's removed" no "$([ -e "$list" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
printf 'api\ncaddy\n-f\n' > "$list"
output=$(backup --start-stopped 2>&1)
check "a list naming none of the eight starts nothing and is removed" "0  no" "$? $(log) $([ -e "$list" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
printf 'kuma\n' > "$work/elsewhere"
ln -s "$work/elsewhere" "$list"
output=$(backup --start-stopped 2>&1)
check "a link where the list should be isn't followed: nothing is started" "0 " "$? $(log)"
check "the link is removed and what it pointed at is untouched" "no kuma" "$([ -L "$list" ] && echo yes || echo no) $(cat "$work/elsewhere")"
rm -f "$work/elsewhere"

fresh
mkdir -p "$list"
output=$(backup --start-stopped 2>&1)
check "a folder where the list should be starts nothing" "0 " "$? $(log)"
check_has "and says it couldn't be removed" "Couldn't remove $list" "$output"
output=$(backup 2>&1)
check "and a run with the folder still there goes ahead, saying the list couldn't be written" "0 1" "$? $(grep -c -x "$a_time ok" "$state/backup-last-run")"
check_has "in plain words" "Couldn't write $list, so if this run is cut short the apps it stops won't be started again for it." "$output"
check "nothing is moved into the folder, and no half-written list is left beside it" " no" "$(ls -A "$list") $([ -e "$list.tmp" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
printf 'kuma\nsonarr\n' > "$list"
printf '%s\n' adguard > "$work/running"
printf 'sonarr\n' > "$work/wont-start"
output=$(backup --start-stopped 2>&1)
check "when the listed apps don't all start, the put-back fails" 1 $?
check_has "says how to do it by hand" "They didn't all start. Run this yourself once whatever stops them is fixed: sudo home-hub-backup --start-stopped" "$output"
check "and keeps the list for the next try" "kuma
sonarr" "$(cat "$list")"

fresh
mkdir -p "$state"
printf 'kuma\n' > "$list"
rm "$settings"
output=$(backup --start-stopped 2>&1)
check "with no settings file the put-back can't know where the docker folder is, so it fails" 1 $?
check "keeping the list and recording nothing" "backup-stopped" "$(ls -A "$state")"
check "and telling Healthchecks nothing" no "$([ -e "$work/curl-args" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
printf 'kuma\n' > "$list"
printf 'BACKUP_FROM=%s\nHEALTHCHECK_URL=%s\n' "$from" "$ping_url" > "$settings"
output=$(backup --start-stopped 2>&1)
check "the put-back needs only BACKUP_FROM, never restic's settings" "0 docker compose start kuma" "$? $(log)"
check "and never tells Healthchecks or writes a result" "no " "$([ -e "$work/curl-args" ] && echo yes || echo no) $(ls -A "$state")"

fresh
mkdir -p "$state"
printf 'kuma\nseerr\n' > "$list"
printf '%s\n' adguard jellyfin api > "$work/running"
output=$(backup --dry-run 2>&1)
check_has "a dry run says what a real run would start first" "Dry run: a backup that was cut short left these stopped, and a real run would start them first: seerr kuma" "$output"
check "but starts nothing" 0 "$(grep -c 'compose start' "$work/log")"
check "and leaves the list as it was, writing nothing" "backup-stopped kuma seerr" "$(ls -A "$state" | tr '\n' ' ')$(tr '\n' ' ' < "$list" | sed 's/ $//')"

fresh
mkdir -p "$state"
printf 'sonarr\nkuma\n' > "$list"
printf '%s\n' adguard jellyfin api > "$work/running"
printf 'sonarr\n' > "$work/wont-start"
output=$(backup 2>&1)
check "when what was left stopped won't start, the backup goes ahead anyway" "1 1 0" "$? $(grep -c '^restic backup' "$work/log") $(grep -c '^restic forget' "$work/log")"
check "the list keeps those names beside what this run stops, in the script's order" "jellyfin
sonarr
kuma" "$(cat "$work/list-at-stop")"
check "they're tried again after the backup, apart from the run's own" "docker compose start sonarr kuma
docker compose ps --status running --services
docker compose stop jellyfin
docker compose start jellyfin
docker compose start sonarr kuma" "$(docker_log)"
check "the run's own app is up again" "adguard api jellyfin" "$(up)"
check "the run is recorded as not having started them all" 1 "$(grep -c -x "$a_time the apps didn't all start again" "$state/backup-last-run")"
check "with the backup itself counted" yes "$([ -e "$state/backup-last-success" ] && echo yes || echo no)"
check "and the list is kept" yes "$([ -e "$list" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
printf 'sonarr\n' > "$list"
printf '%s\n' adguard jellyfin api > "$work/running"
printf 'sonarr\n' > "$work/wont-start"
touch "$work/mend"
output=$(backup 2>&1)
check "and when they do start at the second try, the run is ok and the list goes" "0 1 no adguard api jellyfin sonarr" "$? $(grep -c -x "$a_time ok" "$state/backup-last-run") $([ -e "$list" ] && echo yes || echo no) $(up)"

fresh
mkdir -p "$state"
printf 'sonarr\n' > "$list"
printf '%s\n' adguard api > "$work/running"
printf 'sonarr\n' > "$work/wont-start"
touch "$work/mend"
output=$(backup 2>&1)
check "the same with nothing of its own to stop" "0 no adguard api sonarr" "$? $([ -e "$list" ] && echo yes || echo no) $(up)"

fresh
mkdir -p "$list.tmp"
output=$(backup 2>&1)
check "when the list can't be written the backup still runs, as it did before there was a list" "0 1 $all_up" "$? $(grep -c -x "$a_time ok" "$state/backup-last-run") $(up)"
check_has "and says what that means" "Couldn't write $list" "$output"
rmdir "$list.tmp"

fresh
held
: > "$work/log"
output=$(LOCK_WAIT=1 backup 2>&1)
check "a second run while one is going doesn't start" "1 Another backup is still running, so this one didn't start." "$? $output"
check "and touches no app and no repository" "curl" "$(log)"
check "it's recorded as a run that didn't happen" 1 "$(grep -c -x "$a_time another backup was still running" "$state/backup-last-run")"
check "the first run's list is untouched" "$(printf '%s\n' $eight)" "$(cat "$list")"
output=$(backup --start-stopped 2>&1)
check "nor does the put-back start the apps the running backup has stopped" "0 curl" "$? $(log)"
output=$(backup --dry-run 2>&1)
check "a dry run still works beside it" 0 $?
rm "$work/hold-restic"
ended
check "and the first run ends as usual" "0 $all_up" "$code $(up)"
check "its result replacing the other's" 1 "$(grep -c -x "$a_time ok" "$state/backup-last-run")"

fresh
mkdir -p "$state"
printf 'kuma\n' > "$list"
printf '%s\n' adguard jellyfin api > "$work/running"
touch "$work/hold-start"
begin --start-stopped
until_there "$work/in-start"
first=$pid
(sleep 0.7; rm "$work/hold-start") &
output=$(LOCK_WAIT=20 backup 2>&1)
code=$?
wait "$first" 2> /dev/null
check "a run that starts during a put-back waits for it, then runs as usual" "0 docker compose start kuma
restic cat config
docker compose ps --status running --services
sync $list.tmp
sync $state
docker compose stop jellyfin kuma
restic backup $excludes $paths
docker compose start jellyfin kuma
restic --retry-lock 2h forget --prune --group-by host --keep-daily 7 --keep-weekly 4 --keep-monthly 6
curl" "$code $(log)"
check "and the list is gone at the end" no "$([ -e "$list" ] && echo yes || echo no)"

fresh
mkdir -p "$state"
flock "$state" sleep 30 &
holder=$!
output=$(backup 2>&1)
check "something else holding a lock on the status folder doesn't stop a run" "0 1" "$? $(grep -c -x "$a_time ok" "$state/backup-last-run")"
output=$(backup --start-stopped 2>&1)
check_lacks "nor the put-back" "A backup is running" "$output"
kill "$holder" 2> /dev/null
wait "$holder" 2> /dev/null
check "the lock file is root's alone" 600 "$(stat -c %a "$work/backup.lock")"

fresh
mkdir -p "$from/docker/app-copies"
: > "$from/docker/app-copies/.lock"
output=$(exec 8>> "$from/docker/app-copies/.lock"; flock 8; LOCK_WAIT=1 backup 2>&1)
check "a backup waits for apps that are being moved to newer versions, then gives up with nothing stopped" "1 Apps are being moved to newer versions (host/hub-apps.sh), so this backup didn't start.|" "$? $output|$(log | grep -E 'stop|restic')"
output=$(backup 2>&1)
check "and runs once they're done" 0 "$?"

check "the wait for another run is 5 minutes unless a test says otherwise" 1 "$(grep -c '^lock_wait=${HOME_HUB_BACKUP_LOCK_WAIT:-300}$' "$here/backup.sh")"
fresh
output=$(LOCK_WAIT="1 -n" backup 2>&1)
check "a wait that isn't a plain number of seconds is never passed on" "0 1" "$? $(grep -c -x "$a_time ok" "$state/backup-last-run")"

service=$(cat "$here/home-hub-backup.service")
recover=$(cat "$here/home-hub-backup-recover.service")
timer=$(cat "$here/home-hub-backup.timer")
default_list="$(sed -n 's/^status_dir=${HOME_HUB_BACKUP_STATUS:-\(.*\)}$/\1/p' "$here/backup.sh")/$(sed -n 's/^stopped_list="$status_dir\/\(.*\)"$/\1/p' "$here/backup.sh")"
check "the list's real place" /var/lib/home-hub/backup-stopped "$default_list"
check "the lock is in root's own folder, outside the status folder the API has mounted" /run/home-hub-backup.lock "$(sed -n 's/^lock=${HOME_HUB_BACKUP_LOCK:-\(.*\)}$/\1/p' "$here/backup.sh")"
check "the backup's unit runs the installed script once" "Type=oneshot
ExecStart=/usr/local/sbin/home-hub-backup" "$(grep -E '^(Type|ExecStart)=' <<< "$service")"
check "where hub-update.sh installs it" 1 "$(grep -c 'host/backup.sh) echo /usr/local/sbin/home-hub-backup ;;' "$here/hub-update.sh")"
check "it has a time limit, of the kind that counts for a unit that runs once, in whole minutes or hours" 1 "$(grep -c -x -E 'TimeoutStartSec=[1-9][0-9]{0,3}(min|h)' <<< "$service")"
check_lacks "never the kind that doesn't" "RuntimeMaxSec" "$service"
check "and long enough after being told to stop to start the apps again" 1 "$(grep -c -x 'TimeoutStopSec=5min' <<< "$service")"
check "afterwards, however it ended, the put-back runs, and its own result never changes the backup's" 1 "$(grep -c -x 'ExecStopPost=-/usr/local/sbin/home-hub-backup --start-stopped' <<< "$service")"
check_lacks "everything in the unit is told to stop together, so restic gets the signal too" "KillMode" "$service"
check_lacks "no unit points the script anywhere but its real settings and status folder" "HOME_HUB_" "$service$recover"
check "the put-back at boot runs the same script once" "Type=oneshot
ExecStart=/usr/local/sbin/home-hub-backup --start-stopped" "$(grep -E '^(Type|ExecStart)=' <<< "$recover")"
check "only when a list is there" "ConditionPathExists=$default_list" "$(grep '^ConditionPathExists=' <<< "$recover")"
check "once Docker is up" 1 "$(grep -c -x 'After=docker.service' <<< "$recover")"
check "before a backup that was missed while the server was off" 1 "$(grep -c -x 'Before=home-hub-backup.service' <<< "$recover")"
check "at every boot" "[Install]
WantedBy=multi-user.target" "$(grep -A1 -x '\[Install\]' <<< "$recover")"
check "with a time limit of its own" 1 "$(grep -c -x 'TimeoutStartSec=10min' <<< "$recover")"
check "both as root's home expects" "2" "$(grep -c -x 'Environment=HOME=/root' <<< "$service
$recover")"
check "the timer is as it was" "OnCalendar=*-*-* 03:30:00 Europe/London
Persistent=true" "$(grep -E '^(OnCalendar|Persistent)=' <<< "$timer")"

timing=$(sed -n 's/^.*`journalctl -u home-hub-backup\.service --since "-30 days" -o short-iso | grep -E "\([^"]*\)"`.*$/\1/p' "$here/../README.md")
journal='2026-12-07T03:30:01+0000 hub systemd[1]: Starting home-hub-backup.service - Back up Home Hub with restic...
2026-12-07T03:30:02+0000 hub home-hub-backup[4100]: Stopping: jellyfin kuma
2026-12-07T04:12:40+0000 hub home-hub-backup[4100]: Starting: jellyfin kuma
2026-12-07T04:13:30+0000 hub systemd[1]: home-hub-backup.service: Deactivated successfully.
2026-12-07T04:13:30+0000 hub systemd[1]: Finished home-hub-backup.service - Back up Home Hub with restic.
2026-12-08T03:30:00+0000 hub systemd[1]: Starting home-hub-backup.service - Back up Home Hub with restic...
2026-12-08T03:30:01+0000 hub home-hub-backup[5200]: Starting what a backup that was cut short left stopped: seerr
2026-12-08T04:20:15+0000 hub systemd[1]: home-hub-backup.service: Main process exited, code=exited, status=1/FAILURE
2026-12-08T04:21:00+0000 hub systemd[1]: home-hub-backup.service: Failed with result '"'exit-code'"'.
2026-12-08T04:21:00+0000 hub systemd[1]: Failed to start home-hub-backup.service - Back up Home Hub with restic.'
check "README's command for timing past runs gives one start and one end for each, never the script's own lines" "2026-12-07T03:30:01+0000 Starting
2026-12-07T04:13:30+0000 Finished
2026-12-08T03:30:00+0000 Starting
2026-12-08T04:21:00+0000 Failed" "$(grep -E "${timing:-no command found}" <<< "$journal" | sed 's/^\([^ ]*\) hub systemd\[1\]: \([A-Za-z]*\) .*$/\1 \2/')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
