#!/bin/bash

settings=${HOME_HUB_BACKUP_SETTINGS:-/etc/home-hub/backup.env}
status_dir=${HOME_HUB_BACKUP_STATUS:-/var/lib/home-hub}
lock=${HOME_HUB_BACKUP_LOCK:-/run/home-hub-backup.lock}
lock_wait=${HOME_HUB_BACKUP_LOCK_WAIT:-300}
units_dir=${HOME_HUB_BACKUP_UNITS:-/etc/systemd/system}
stopped_list="$status_dir/backup-stopped"
units_list="$status_dir/units-on"
apps=(jellyfin sonarr radarr prowlarr seerr kuma beszel qbittorrent)
keep=(--keep-daily 7 --keep-weekly 4 --keep-monthly 6)

dry_run=no
only_start=no
case "$1" in
  "") ;;
  --dry-run) dry_run=yes ;;
  --start-stopped) only_start=yes ;;
  *)
    echo "Usage: sudo home-hub-backup [--dry-run | --start-stopped]" >&2
    exit 1
    ;;
esac

if [ "$(id -u)" -ne 0 ] && { [ -z "${HOME_HUB_BACKUP_SETTINGS:-}" ] || [ -z "${HOME_HUB_BACKUP_STATUS:-}" ]; }; then
  echo "Run this as root: sudo home-hub-backup" >&2
  exit 1
fi
if [[ ! "$lock_wait" =~ ^[0-9]{1,4}$ ]]; then lock_wait=300; fi

problem="stopped before finishing"
finished=no
apps_down=no
listed=yes
to_stop=()
left=()

now() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

write_status() {
  mkdir -p "$status_dir"
  echo "$2" > "$status_dir/$1.tmp" && mv "$status_dir/$1.tmp" "$status_dir/$1"
}

quoted() {
  local value=${1//\\/\\\\}
  printf '%s' "${value//\"/\\\"}"
}

hold_lock() {
  local mask
  mask=$(umask)
  umask 077
  { exec 9>> "$lock"; } 2> /dev/null || { umask "$mask"; return 0; }
  umask "$mask"
  flock "$@" 9
}

hold_moves() {
  local moves="$docker_dir/app-copies/.lock"
  if [ ! -f "$moves" ] || [ -L "$moves" ]; then return 0; fi
  { exec 8< "$moves"; } 2> /dev/null || return 0
  flock -w "$lock_wait" 8
}

read_stopped() {
  left=()
  if [ ! -f "$stopped_list" ] || [ -L "$stopped_list" ]; then return; fi
  local text app
  text=$(head -c 4096 "$stopped_list" | tr -d '\000')
  for app in "${apps[@]}"; do
    if grep -qxF -- "$app" <<< "$text"; then left+=("$app"); fi
  done
}

note_stopped() {
  local app names=()
  for app in "${apps[@]}"; do
    if [[ " ${left[*]} ${to_stop[*]} " == *" $app "* ]]; then names+=("$app"); fi
  done
  if mkdir -p "$status_dir" && printf '%s\n' "${names[@]}" > "$stopped_list.tmp" && sync "$stopped_list.tmp" && mv -T "$stopped_list.tmp" "$stopped_list"; then
    sync "$status_dir"
    return 0
  fi
  rm -f -- "$stopped_list.tmp" 2> /dev/null
  return 1
}

note_units() {
  local names
  names=$(find "$units_dir" -path '*.wants/*' \( -name 'home-hub-*' -o -name 'wifi-watchdog*' \) 2> /dev/null | sed 's|.*/||' | grep -E '^[A-Za-z0-9@_.-]+$' | LC_ALL=C sort -u)
  if [ -z "$names" ] && [ -s "$units_list" ]; then return 0; fi
  mkdir -p "$status_dir" && printf '%s\n' "$names" > "$units_list.tmp" && mv -T "$units_list.tmp" "$units_list" && return 0
  rm -f -- "$units_list.tmp" 2> /dev/null
  echo "Couldn't note which timers are on ($units_list), so a restore won't be able to say." >&2
}

clear_stopped() {
  if [ ! -e "$stopped_list" ] && [ ! -L "$stopped_list" ]; then return; fi
  if ! rm -f -- "$stopped_list"; then
    echo "Couldn't remove $stopped_list, so the next run will start the apps it names again. Remove it yourself." >&2
  fi
}

start_left() {
  if [ ${#left[@]} -eq 0 ]; then
    clear_stopped
    return 0
  fi
  echo "Starting what a backup that was cut short left stopped: ${left[*]}"
  if (cd "$docker_dir" && docker compose start "${left[@]}"); then
    left=()
    clear_stopped
    return 0
  fi
  echo "They didn't all start. Run this yourself once whatever stops them is fixed: sudo home-hub-backup --start-stopped" >&2
  return 1
}

start_again() {
  local started=yes
  apps_down=no
  if [ ${#to_stop[@]} -gt 0 ]; then
    echo "Starting: ${to_stop[*]}"
    if ! docker compose start "${to_stop[@]}"; then started=no; fi
  fi
  if [ ${#left[@]} -gt 0 ]; then
    echo "Starting what an earlier run left stopped: ${left[*]}"
    if ! docker compose start "${left[@]}"; then started=no; fi
  fi
  if [ $started = no ]; then
    if [ "$listed" = yes ]; then
      echo "They didn't all start. Run this yourself once whatever stops them is fixed: sudo home-hub-backup --start-stopped" >&2
    else
      echo "They didn't all start. Run this yourself: cd $docker_dir && docker compose start ${to_stop[*]} ${left[*]}" >&2
    fi
    return 1
  fi
  clear_stopped
}

finish() {
  local code=$?
  if [ "$only_start" = yes ]; then return; fi
  if [ "$apps_down" = yes ] && ! start_again; then
    problem="$problem, and the apps didn't all start again"
  fi
  if [ "$dry_run" = no ]; then
    if [ "$finished" = yes ]; then
      problem=ok
    elif [ $code -eq 0 ]; then
      code=1
    fi
    write_status backup-last-run "$(now) $problem"
    if [ -n "$HEALTHCHECK_URL" ] && ! printf 'url = "%s"\n' "$(quoted "$HEALTHCHECK_URL/$code")" | curl -fsS -m 10 --retry 5 -o /dev/null --data-raw "$problem" -K -; then
      echo "Couldn't tell Healthchecks how the backup went." >&2
    fi
  fi
}

fail() {
  problem=$1
  if [ -n "$2" ]; then echo "$2" >&2; fi
  exit 1
}

trap finish EXIT
trap 'exit 1' INT TERM HUP
trap ':' PIPE

if [ ! -f "$settings" ]; then
  fail "it isn't set up yet" "Not set up yet: $settings is missing. It needs BACKUP_FROM, RESTIC_REPOSITORY and RESTIC_PASSWORD_FILE, and can have HEALTHCHECK_URL."
fi

set -a
. "$settings"
set +a

needed=(BACKUP_FROM RESTIC_REPOSITORY RESTIC_PASSWORD_FILE)
if [ "$only_start" = yes ]; then needed=(BACKUP_FROM); fi
for name in "${needed[@]}"; do
  if [ -z "${!name}" ]; then
    fail "a setting is missing: $name" "Missing setting in $settings: $name"
  fi
done

docker_dir="$BACKUP_FROM/docker"
if [ "$only_start" = yes ]; then
  if ! hold_lock -n; then
    echo "A backup is running, and it starts its own apps again when it's done, so nothing was started here."
    exit 0
  fi
elif [ "$dry_run" = no ] && ! hold_lock -w "$lock_wait"; then
  fail "another backup was still running" "Another backup is still running, so this one didn't start."
elif [ "$dry_run" = no ] && ! hold_moves; then
  fail "apps were being moved to newer versions" "Apps are being moved to newer versions (host/hub-apps.sh), so this backup didn't start."
fi
read_stopped
if [ "$only_start" = yes ]; then
  if [ ${#left[@]} -eq 0 ]; then echo "No app is listed as left stopped by a backup, so nothing was started."; fi
  start_left
  exit
fi
if [ "$dry_run" = yes ]; then
  if [ ${#left[@]} -gt 0 ]; then echo "Dry run: a backup that was cut short left these stopped, and a real run would start them first: ${left[*]}"; fi
else
  start_left
fi

paths=("$docker_dir" "$BACKUP_FROM/hub-memory" "$BACKUP_FROM/.claude" "$BACKUP_FROM/.claude.json")
for path in "${paths[@]}"; do
  if [ ! -e "$path" ]; then
    fail "something to back up is missing (the dry run says what)" "Missing: $path"
  fi
done

if ! restic cat config > /dev/null; then
  fail "couldn't open the backup repository" "Can't open the backup repository, so nothing was backed up. Check RESTIC_REPOSITORY and RESTIC_PASSWORD_FILE in $settings."
fi

skipped=(--exclude "$docker_dir/jellyfin/cache" --exclude "$docker_dir/hub/map/tiles" --exclude "$docker_dir/try/site" --exclude "$docker_dir/api/data/drive-films" --exclude "$docker_dir/api/data/explainer-clips" --exclude "$status_dir/backup-*")
if [ "$dry_run" = no ]; then note_units; fi
skipped=(--exclude "$docker_dir/api/data/flights/films" "${skipped[@]}")
if [ -d "$status_dir" ]; then paths+=("$status_dir"); fi

cd "$docker_dir" || fail "couldn't open the docker folder"
running=$(docker compose ps --status running --services) || fail "couldn't list the running apps"
for app in "${apps[@]}"; do
  if grep -qx "$app" <<< "$running"; then to_stop+=("$app"); fi
done

if [ "$dry_run" = yes ]; then
  echo "Dry run: would stop ${to_stop[*]:-nothing}, back up, then start them again."
  restic backup --dry-run "${skipped[@]}" "${paths[@]}" || exit
  restic forget --dry-run --group-by host "${keep[@]}"
  exit
fi

if [ ${#left[@]} -gt 0 ]; then apps_down=yes; fi
if [ ${#to_stop[@]} -gt 0 ]; then
  apps_down=yes
  if ! note_stopped; then
    listed=no
    echo "Couldn't write $stopped_list, so if this run is cut short the apps it stops won't be started again for it." >&2
  fi
  echo "Stopping: ${to_stop[*]}"
  if ! docker compose stop "${to_stop[@]}"; then
    fail "the apps didn't all stop" "They didn't all stop, so nothing was backed up."
  fi
fi

restic backup "${skipped[@]}" "${paths[@]}"
status=$?
if [ $status -ne 0 ]; then
  fail "restic backup exited with $status" "The backup failed: restic exited with $status, so no old backups were removed."
fi
write_status backup-last-success "$(now)"

if [ "$apps_down" = yes ] && ! start_again; then
  fail "the apps didn't all start again"
fi

restic --retry-lock 2h forget --prune --group-by host "${keep[@]}"
status=$?
if [ $status -ne 0 ]; then
  fail "removing old backups failed (restic exited with $status)" "Backed up, but removing old backups failed: restic exited with $status."
fi
finished=yes
