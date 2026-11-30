#!/bin/bash

settings=${HOME_HUB_BACKUP_SETTINGS:-/etc/home-hub/backup.env}
out=${HOME_HUB_DRILL_OUT:-/var/lib/home-hub/backup-drill.json}
scratch_in=${HOME_HUB_DRILL_SCRATCH:-/var/tmp}
most_bytes=${HOME_HUB_DRILL_MOST_BYTES:-268435456}
tries=20

if [ "$#" -ne 0 ]; then
  echo "Usage: sudo home-hub-backup-drill" >&2
  exit 1
fi

result=fail
step=started
bytes=null
scratch=

write_result() {
  local dir temp
  dir=$(dirname "$out")
  mkdir -p "$dir" || return 1
  temp=$(mktemp "$dir/.backup-drill.json.XXXXXX") || return 1
  printf '{"checkedAt":"%s","result":"%s","bytes":%s,"step":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$result" "$bytes" "$1" > "$temp" && chmod 0644 "$temp" && mv -fT "$temp" "$out"
}

finish() {
  local code=$?
  if [ -n "$scratch" ]; then rm -rf -- "$scratch"; fi
  if [ "$result" = pass ]; then
    write_result null
    echo "Restore drill: passed, $bytes bytes compared"
    exit 0
  fi
  write_result "\"$step\""
  echo "Restore drill: failed at $step" >&2
  if [ $code -eq 0 ]; then exit 1; fi
  exit $code
}

trap finish EXIT
trap 'exit 1' INT TERM

fail() {
  step=$1
  exit 1
}

step=settings
[ -f "$settings" ] || fail settings
set -a
. "$settings" || fail settings
set +a
for name in BACKUP_FROM RESTIC_REPOSITORY RESTIC_PASSWORD_FILE; do
  [ -n "${!name}" ] || fail settings
done

docker_dir="$BACKUP_FROM/docker"
paths=("$docker_dir" "$BACKUP_FROM/hub-memory" "$BACKUP_FROM/.claude" "$BACKUP_FROM/.claude.json")
host=${RESTIC_HOST:-$(uname -n)}

restic() {
  command restic --retry-lock 30m "$@"
}

restic cat config > /dev/null 2>&1 || fail repository

step=list
filter=(--host "$host")
for path in "${paths[@]}"; do filter+=(--path "$path"); done
found=$(restic snapshots --latest 1 --json "${filter[@]}" 2>/dev/null) || fail list
ids=$(grep -o -E '"id":"[^"]*"' <<< "$found")
[ "$(grep -c '' <<< "$ids")" -eq 1 ] || fail list
snapshot=${ids#\"id\":\"}
snapshot=${snapshot%\"}
[[ "$snapshot" =~ ^[0-9a-f]{64}$ ]] || fail list

listing=$(restic ls --long "$snapshot" 2>/dev/null) || fail list

candidates=$(LC_ALL=C awk -v from="$BACKUP_FROM/" -v most="$most_bytes" '
  /^d..[sS]|^d.....[sS]/ && match($0, /^d[-rwxsStT]+ +[0-9]+ +[0-9]+ +[0-9]+ [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9] /) {
    odd[substr($0, RLENGTH + 1)] = 1
    next
  }
  match($0, /^-[-rwx]+ +[0-9]+ +[0-9]+ +[0-9]+ [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9] /) {
    path = substr($0, RLENGTH + 1)
    if (substr(path, 1, length(from)) != from) next
    if (index(path, "*") || index(path, "?") || index(path, "[") || index(path, "]") || index(path, "\\") || index(path, " -> ")) next
    if (path ~ /[^ -~]/) next
    if (index(path, "/.claude/") || index(path, "/etc/home-hub/")) next
    name = tolower(path)
    sub(/.*\//, "", name)
    if (name ~ /^\.env/ || name == ".claude.json" || name ~ /token|password|secret/ || name ~ /\.(pem|key)$/) next
    up = path
    while (sub(/\/[^\/]*$/, "", up) && up != "") if (up in odd) next
    split(substr($0, 1, RLENGTH - 1), f, / +/)
    if (f[4] + 0 < 1 || f[4] + 0 > most + 0) next
    print f[4] "\t" f[5] " " f[6] "\t" path
  }
' <<< "$listing" | shuf -n "$tries")
[ -n "$candidates" ] || fail pick

picked=
picked_size=
while IFS=$'\t' read -r size when path; do
  [ -f "$path" ] && [ ! -L "$path" ] || continue
  live_size=$(stat -c %s -- "$path" 2>/dev/null) || continue
  live_when=$(date -d "@$(stat -c %Y -- "$path" 2>/dev/null)" '+%Y-%m-%d %H:%M:%S' 2>/dev/null) || continue
  if [ "$live_size" = "$size" ] && [ "$live_when" = "$when" ]; then
    picked=$path
    picked_size=$size
    break
  fi
done <<< "$candidates"
[ -n "$picked" ] || fail pick

step=restore
umask 077
scratch=$(mktemp -d "$scratch_in/home-hub-drill.XXXXXX") || fail restore
chmod 0700 "$scratch" || fail restore
restic restore "$snapshot" --quiet --target "$scratch" --include "$picked" > /dev/null 2>&1 || fail restore
copy="$scratch$picked"
[ -f "$copy" ] && [ ! -L "$copy" ] || fail restore

step=compare
bytes=$(stat -c %s -- "$copy" 2>/dev/null) || { bytes=null; fail compare; }
[ "$bytes" = "$picked_size" ] || fail compare
want=$(sha256sum -- "$picked" 2>/dev/null) || fail compare
got=$(sha256sum -- "$copy" 2>/dev/null) || fail compare
[ "${want%% *}" = "${got%% *}" ] || fail compare

result=pass
