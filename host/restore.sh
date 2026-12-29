#!/bin/bash

cd "$(dirname "$0")/.." || exit 1
root=$PWD
sysroot=${HOME_HUB_RESTORE_ROOT:-}
settings="$sysroot/etc/home-hub/backup.env"
status_dir="$sysroot/var/lib/home-hub"
units_dir="$sysroot/etc/systemd/system"
scratch_in="$sysroot/var/tmp"
spare_kb=$((2 * 1024 * 1024))
scratch=
bad=0

usage() {
  cat >&2 << 'WORDS'
Usage: sudo bash host/restore.sh <try | set-up>
  try      on the server: bring the whole newest backup back into a private folder, check it, delete it. Nothing live is touched.
  set-up   on a new machine, once the backup has been restored there: make the folders a backup leaves out and install the hub's own commands and timers. It starts nothing.
WORDS
  exit 2
}

say() {
  printf '%s\n' "$*"
}

stop() {
  say "$*" >&2
  exit 1
}

line() {
  say "  $(printf '%-7s' "$1") $2"
  if [ "$1" = PROBLEM ]; then bad=$((bad + 1)); fi
}

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

destination() {
  case "$1" in
    host/wifi-watchdog.sh) echo /usr/local/sbin/wifi-watchdog ;;
    host/backup.sh) echo /usr/local/sbin/home-hub-backup ;;
    host/updates.sh) echo /usr/local/sbin/home-hub-updates ;;
    host/backup-drill.sh) echo /usr/local/sbin/home-hub-backup-drill ;;
    host/mission-pull.sh) echo /usr/local/bin/home-hub-mission-pull ;;
    host/runner.sh) echo /usr/local/bin/home-hub-runner ;;
    host/digest.sh) echo /usr/local/bin/home-hub-digest ;;
    host/explain.sh) echo /usr/local/bin/home-hub-explain ;;
    host/jarvis-always.sh) echo /usr/local/bin/home-hub-jarvis ;;
    host/morning-mic.sh) echo /usr/local/bin/home-hub-morning-mic ;;
    host/devices-scout.sh) echo /usr/local/bin/home-hub-scout ;;
    host/explorer.py) echo /usr/local/bin/home-hub-explorer ;;
    host/pad.py) echo /usr/local/bin/home-hub-pad ;;
    host/home-hub-overnight*) ;;
    host/*.service | host/*.timer | host/*.path) echo "/etc/systemd/system/${1#host/}" ;;
  esac
}

clean() {
  if [ -n "$scratch" ]; then rm -rf -- "$scratch"; fi
}

look_inside() {
  python3 -I - "$1" << 'PYTHON'
import json, os, sqlite3, sys

top = sys.argv[1]
databases = files = 0
wrong = []
for folder, inner, names in os.walk(top):
    inner[:] = [name for name in inner if name not in ("node_modules", ".git") and not os.path.islink(os.path.join(folder, name))]
    for name in names:
        path = os.path.join(folder, name)
        if os.path.islink(path) or not os.path.isfile(path):
            continue
        short = os.path.relpath(path, top)
        with open(path, "rb") as opened:
            start = opened.read(16)
        if start == b"SQLite format 3\0":
            databases += 1
            try:
                db = sqlite3.connect(path)
                answer = db.execute("PRAGMA integrity_check(1)").fetchone()[0]
                db.close()
            except sqlite3.Error as error:
                answer = str(error)
            if answer != "ok":
                wrong.append(short)
        elif name.endswith(".json") and short.startswith(("api/data/", "jarvis/data/")):
            files += 1
            try:
                with open(path, encoding="utf-8") as opened:
                    json.load(opened)
            except ValueError:
                wrong.append(short)
print(databases, files)
for one in wrong:
    print(ascii(one)[1:-1])
PYTHON
}

try_it() {
  local name docker_dir id size free copy found counts one
  [ -f "$settings" ] || stop "Backups aren't set up on this machine ($settings is missing), so there is nothing to try yet. docs/restore.md says how to set them up."
  set -a
  . "$settings"
  set +a
  for name in BACKUP_FROM RESTIC_REPOSITORY RESTIC_PASSWORD_FILE; do
    [ -n "${!name}" ] || stop "Missing setting in $settings: $name"
  done
  docker_dir="$BACKUP_FROM/docker"
  id=$(restic --retry-lock 30m snapshots --json --host "${RESTIC_HOST:-$(uname -n)}" --path "$docker_dir" latest 2> /dev/null | python3 -I -c '
import json, sys
found = json.load(sys.stdin) or []
found.sort(key=lambda one: one["time"])
print(found[-1]["id"], found[-1]["time"][:16].replace("T", " ") if found else "")') 2> /dev/null
  [[ "$id" =~ ^([0-9a-f]{64})\ ([0-9:\ -]+)$ ]] || stop "Couldn't find a backup of this server. Is the drive plugged in? Try: sudo home-hub-backup --dry-run"
  id=${BASH_REMATCH[1]}
  say "Trying the newest backup, made ${BASH_REMATCH[2]}. Nothing live is touched."
  size=$(restic --retry-lock 30m stats "$id" --mode restore-size --json 2> /dev/null | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["total_size"] // 1024)' 2> /dev/null)
  free=$(df -Pk "$scratch_in" | awk 'NR == 2 { print $4 }')
  [[ "$size" =~ ^[0-9]+$ ]] || stop "Couldn't tell how big the backup is, so nothing was restored."
  [ "$free" -ge $((size + spare_kb)) ] || stop "It needs $((size / 1024)) MB and 2 GB to spare, and only $((free / 1024)) MB is free. Nothing was restored."
  umask 077
  exec 9>> "$sysroot/run/home-hub-restore.lock" && flock -n 9 || stop "Another try is running, so this one didn't start."
  find "$scratch_in" -mindepth 1 -maxdepth 1 -type d -user "$(id -u)" -name 'home-hub-restore.??????' -exec rm -rf -- {} +
  scratch=$(mktemp -d "$scratch_in/home-hub-restore.XXXXXX") || stop "Couldn't make a private folder in $scratch_in."
  say "Bringing back $((size / 1024)) MB into a private folder:"
  if restic --retry-lock 30m restore "$id" --quiet --verify --target "$scratch" > /dev/null; then
    line ok "every file came back, and reading each one again matched the backup"
  else
    line PROBLEM "restic couldn't bring everything back whole"
  fi
  copy="$scratch$docker_dir"
  for one in docker/docker-compose.yaml docker/.env docker/api/.env docker/caddy/data/caddy/pki/authorities/local/root.crt docker/adguard/conf/AdGuardHome.yaml hub-memory .claude .claude.json; do
    if [ -s "$scratch$BACKUP_FROM/$one" ]; then line ok "$one is there"; else line PROBLEM "$one is missing or empty"; fi
  done
  if found=$(look_inside "$copy"); then
    counts=$(head -n 1 <<< "$found")
    found=$(tail -n +2 <<< "$found")
    line ok "opened ${counts% *} databases and ${counts#* } of the hub's saved files"
    while IFS= read -r one; do
      [ -z "$one" ] || line PROBLEM "$one is damaged in the backup"
    done <<< "$found"
  else
    line PROBLEM "the databases and saved files couldn't be looked at"
  fi
  if (cd "$copy" 2> /dev/null && docker compose config --quiet > /dev/null 2>&1); then
    line ok "the compose file and its settings files read as a whole hub"
  else
    line PROBLEM "the restored compose file and settings don't read as a whole hub"
  fi
  clean
  scratch=
  say "The copy has been deleted."
  [ "$bad" -eq 0 ] || stop "Done, with $bad to look at. This backup would not bring everything back as it is."
  say "Done when: every line says ok. It does, so this backup would bring the hub's files back. The machine around them is docs/restore.md."
}

make_folder() {
  local path=$1 made=() one
  while [ ! -e "$path" ]; do
    made=("$path" "${made[@]}")
    path=$(dirname "$path")
  done
  for one in "${made[@]}"; do
    install -d -o "$owner" -g "$group" -m 755 "$one" || return 1
  done
}

set_up() {
  local home media file to one units up on=() mode before
  for one in docker-compose.yaml .env api/.env api/data; do
    [ -e "$one" ] || stop "$root/$one isn't here, so this isn't a restored hub yet. Restore the backup first: docs/restore.md"
  done
  one=$(docker ps -q --filter "label=com.docker.compose.project.working_dir=$root" 2> /dev/null) || stop "Docker isn't answering here. Install it first: docs/restore.md"
  [ -z "$one" ] || stop "Some of the hub is already running on this machine, and this is only for a new one before it's started. Nothing was changed."
  owner=$(stat -c %u .env)
  group=$(stat -c %g .env)
  [ "$owner" = 1000 ] || stop "The restored files belong to user number $owner, and the containers write as user 1000. Nothing was changed."
  home=$(setting HUB_HOME .env)
  [[ "$home" == /* ]] || stop "HUB_HOME isn't in $root/.env. Add it as your home folder, then run this again. Nothing was changed."
  media="$sysroot$home/media"

  say "Folders a backup leaves out:"
  for one in "$media/library" "$media/downloads/torrents" "$root/jellyfin/cache" "$root/hub/map/tiles"; do
    if [ -d "$one" ]; then line ok "$one is there"; elif make_folder "$one"; then line made "$one"; else line PROBLEM "couldn't make $one"; fi
  done
  for one in "$status_dir" "$sysroot/var/log/wifi-watchdog"; do
    install -d -m 755 "$one" || line PROBLEM "couldn't make $one"
  done
  for one in stats sessions; do
    file="adguard/work/data/$one.db"
    if [ -f "$file" ] && [ ! -e "$file.from-backup" ]; then
      if mv -T "$file" "$file.from-backup"; then line moved "$file aside: it's copied while AdGuard writes to it, and a torn one stops the house's DNS"; else line PROBLEM "couldn't move $file aside"; fi
    fi
  done

  say "The hub's own commands and timers:"
  before=$bad
  for file in host/*; do
    to=$(destination "$file")
    [ -n "$to" ] || continue
    mode=755
    [[ "$to" == /etc/* ]] && mode=644
    install -D -m "$mode" "$file" "$sysroot$to" || line PROBLEM "couldn't install $to"
  done
  systemctl daemon-reload || line PROBLEM "systemd didn't read the new files"
  if [ "$bad" -eq "$before" ]; then line ok "installed, and none turned on"; fi
  if [ ! -e "$sysroot/etc/docker/daemon.json" ]; then
    if install -D -m 644 host/daemon.json "$sysroot/etc/docker/daemon.json" && systemctl restart docker; then line ok "Docker has the hub's log settings"; else line PROBLEM "Docker didn't take the hub's log settings"; fi
  else
    line note "Docker already has settings of its own here, so host/daemon.json wasn't put over them"
  fi

  say "This machine:"
  up="docker compose up -d --build"
  if [ ! -e "$sysroot/dev/dri/renderD128" ]; then
    up+=" --scale jellyfin=0"
    line note "no graphics device (renderD128), which Jellyfin is given, so the line below leaves Jellyfin out"
  else
    one=$(stat -c %g "$sysroot/dev/dri/renderD128")
    if [ "$one" != 991 ]; then line note "the graphics device's group is $one here, and docker-compose.yaml gives Jellyfin 991: change that number"; fi
  fi
  if ! command -v ss > /dev/null; then
    line note "couldn't look for something on port 53, which AdGuard needs: install iproute2 to check"
  elif [ -n "$(ss -Hlntu 'sport = :53' 2> /dev/null)" ]; then line PROBLEM "something already has port 53, which AdGuard needs: sudo ss -lntup 'sport = :53'"; fi

  units="$status_dir/units-on"
  if [ -f "$units" ] && [ ! -L "$units" ]; then
    while IFS= read -r one; do
      [[ "$one" =~ ^(home-hub-|wifi-watchdog)[A-Za-z0-9@_.-]+$ ]] || continue
      case "$one" in
        home-hub-backup.timer | home-hub-backup-drill.timer | home-hub-backup-recover.service) ;;
        *) if [ -f "$units_dir/$(sed -E 's/@.*(\.[a-z]+)$/@\1/' <<< "$one")" ]; then on+=("$one"); fi ;;
      esac
    done < <(head -c 8192 "$units")
  fi
  [ "$bad" -eq 0 ] || stop "Not ready: $bad to put right above, then run this again. Nothing was started."
  say "Ready. Nothing was started. Next, as yourself and not with sudo, in $root:"
  say "  $up"
  if [ ${#on[@]} -gt 0 ]; then
    say "Then what was on when the backup was made (leave wifi-watchdog.timer out on a cable):"
    say "  sudo systemctl enable --now ${on[*]}"
  else
    say "This backup doesn't say which timers were on. docs/restore.md lists them."
  fi
  say "Last, once the hub answers, back this machine up and turn the nightly backup on:"
  say "  sudo home-hub-backup && sudo systemctl enable home-hub-backup-recover.service && sudo systemctl enable --now home-hub-backup.timer"
}

[ "$#" -eq 1 ] || usage
case "$1" in
  try | set-up) ;;
  *) usage ;;
esac
if [ "$(id -u)" -ne 0 ] && [ -z "$sysroot" ]; then stop "Run this as root: sudo bash host/restore.sh $1"; fi
trap clean EXIT
trap 'exit 1' INT TERM HUP
if [ "$1" = try ]; then try_it; else set_up; fi
