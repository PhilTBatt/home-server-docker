#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && chmod -R u+rwx "$work" 2>/dev/null; [ -n "$work" ] && rm -rf "$work"' EXIT
export TZ=Europe/London

mkdir "$work/bin"
cat > "$work/bin/restic" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$RESTIC_ARGS"
[ "$1" = --retry-lock ] && shift 2
id=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
case "$1" in
  snapshots)
    [ "${RESTIC_SNAPSHOTS_EXIT:-0}" -eq 0 ] || exit "$RESTIC_SNAPSHOTS_EXIT"
    printf '%s\n' "${RESTIC_SNAPSHOTS_JSON-[{\"time\":\"2026-12-01T03:30:02.123456789Z\",\"tree\":\"fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210\",\"paths\":[\"$BACKUP_FROM/docker\"],\"hostname\":\"host\",\"username\":\"root\",\"id\":\"$id\",\"short_id\":\"01234567\"}]}"
    exit 0
    ;;
  cat)
    exit "${RESTIC_CAT_EXIT:-0}"
    ;;
  ls)
    [ "$3" = "$id" ] || exit 4
    [ "${RESTIC_LS_EXIT:-0}" -eq 0 ] || { echo "Fatal: no snapshot found in $BACKUP_FROM" >&2; exit "$RESTIC_LS_EXIT"; }
    echo "snapshot 1a2b3c4d of [$BACKUP_FROM] at 2026-12-01 03:30:02.123456789 +0000 GMT):"
    find "$BACKUP_FROM" -mindepth 1 | sort | while IFS= read -r path; do
      mode=$(stat -c %A "$path")
      size=$(stat -c %s "$path")
      when=$(date -d "@$(( $(stat -c %Y "$path") - ${RESTIC_LS_SHIFT:-0} ))" '+%Y-%m-%d %H:%M:%S')
      if [ -L "$path" ]; then
        mode="L${mode:1}"
        printf '%s %5d %5d %6d %s %s -> %s\n' "$mode" 1000 1000 0 "$when" "$path" "$(readlink "$path")"
      else
        printf '%s %5d %5d %6d %s %s\n' "$mode" 1000 1000 "$size" "$when" "$path"
      fi
    done
    [ -n "${RESTIC_LS_EXTRA:-}" ] && printf '%s\n' "$RESTIC_LS_EXTRA"
    exit 0
    ;;
  restore)
    [ "$2" = "$id" ] || exit 4
    shift 2
    target= include=
    while [ $# -gt 0 ]; do
      case "$1" in
        --target) target=$2; shift 2 ;;
        --include) include=$2; shift 2 ;;
        *) shift ;;
      esac
    done
    stat -c %a "$target" > "$RESTIC_TARGET_MODE"
    printf '%s\n' "$target" > "$RESTIC_TARGET"
    [ "${RESTIC_RESTORE_EXIT:-0}" -eq 0 ] || { echo "Fatal: couldn't restore $include" >&2; exit "$RESTIC_RESTORE_EXIT"; }
    mkdir -p "$target$(dirname "$include")"
    cp -p "$RESTIC_SNAPSHOT$include" "$target$include"
    exit 0
    ;;
esac
exit 3
FAKE
chmod +x "$work/bin/restic"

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
snap="$work/snapshot"
state="$work/state"
out="$state/backup-drill.json"
scratch_root="$work/scratch"
settings="$work/etc/backup.env"

fresh() {
  rm -rf "$work/home" "$snap" "$state" "$scratch_root" "$work/etc"
  mkdir -p "$from/docker/api" "$scratch_root" "$work/etc"
  printf 'listen 3000\n' > "$from/docker/api/settings.conf"
  printf 'BACKUP_FROM=%s\nRESTIC_REPOSITORY=/srv/backup-test\nRESTIC_PASSWORD_FILE=/etc/home-hub/restic-password\n' "$from" > "$settings"
  : > "$work/args"
  unset RESTIC_SNAPSHOTS_EXIT RESTIC_SNAPSHOTS_JSON RESTIC_CAT_EXIT RESTIC_LS_EXIT RESTIC_RESTORE_EXIT RESTIC_LS_SHIFT RESTIC_LS_EXTRA
}

freeze() {
  mkdir -p "$snap$work"
  cp -a "$work/home" "$snap$work/"
}

drill() {
  PATH="$work/bin:$PATH" RESTIC_ARGS="$work/args" RESTIC_SNAPSHOT="$snap" RESTIC_TARGET_MODE="$work/target-mode" RESTIC_TARGET="$work/target" \
    HOME_HUB_BACKUP_SETTINGS="$settings" HOME_HUB_DRILL_OUT="$out" HOME_HUB_DRILL_SCRATCH="$scratch_root" HOME_HUB_DRILL_MOST_BYTES="${MOST:-1000}" \
    bash "$here/backup-drill.sh" "$@"
}

field() {
  sed -n "s/.*\"$1\":\([^,}]*\).*/\1/p" "$out"
}

fresh
freeze
output=$(drill 2>&1)
code=$?
check "a good restore passes" 0 "$code"
check "the result says pass" '"pass"' "$(field result)"
check "the bytes compared are the file's size" 12 "$(field bytes)"
check "a pass has no failed step" null "$(field step)"
check_has "and says when, in UTC" '"checkedAt":"20' "$(cat "$out")"
check "the file is the four fields only" 1 "$(grep -c '^{"checkedAt":"[0-9T:Z-]*","result":"pass","bytes":12,"step":null}$' "$out")"
check "the result is readable by the API (0644)" 644 "$(stat -c %a "$out")"
check "it says what it did, in numbers" "Restore drill: passed, 12 bytes compared" "$output"
check_lacks "never the file's name on its output" settings.conf "$output"
check_lacks "or in the result" settings.conf "$(cat "$out")"
check "the scratch folder was private (0700)" 700 "$(cat "$work/target-mode")"
check_has "and made under the scratch root" "$scratch_root/home-hub-drill." "$(cat "$work/target")"
check "and is gone afterwards" "" "$(ls -A "$scratch_root")"
check "no temporary result is left behind" "backup-drill.json" "$(ls -A "$state")"
snapshot=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
check "every call waits up to 30 minutes for a lock, as the night's backup or prune can hold one" 4 "$(grep -c '^--retry-lock 30m ' "$work/args")"
check "the repository is opened first" "--retry-lock 30m cat config" "$(head -1 "$work/args")"
check "the newest backup of this server's backed-up folders is found once" "--retry-lock 30m snapshots --json --host $(uname -n) --path $from/docker --path $from/hub-memory --path $from/.claude --path $from/.claude.json latest" "$(sed -n 2p "$work/args")"
check "and that one snapshot is listed" "--retry-lock 30m ls --long $snapshot" "$(sed -n 3p "$work/args")"
check_has "and the one file is restored from the same snapshot" "--retry-lock 30m restore $snapshot --quiet --target $scratch_root/home-hub-drill." "$(sed -n 4p "$work/args")"
check_has "by its exact path" "--include $from/docker/api/settings.conf" "$(sed -n 4p "$work/args")"
check "latest is only asked for once, and never to list or restore, so a newer backup made mid-drill can't change which one is read" "1 snapshots" "$(grep -E ' latest( |$)' "$work/args" | awk '{ print $3 }' | sort | uniq -c | awk '{ print $1, $2 }')"
check "the folders asked for are the ones the backup backs up" "$(grep -E '^(docker_dir|paths)=' "$here/backup.sh")" "$(grep -E '^(docker_dir|paths)=' "$here/backup-drill.sh")"

fresh
freeze
printf 'RESTIC_HOST=the-box\n' >> "$settings"
drill > /dev/null 2>&1
check "a host name set for restic in the settings is the one asked for" 1 "$(grep -c -- '--host the-box --path' "$work/args")"
check "the live file is untouched" "listen 3000" "$(cat "$from/docker/api/settings.conf")"

fresh
freeze
printf 'listen 3001\n' > "$snap$from/docker/api/settings.conf"
touch -r "$from/docker/api/settings.conf" "$snap$from/docker/api/settings.conf"
output=$(drill 2>&1)
code=$?
check "a restored copy that differs fails" 1 "$code"
check "as a failed compare" '"compare"' "$(field step)"
check "with the bytes it read" 12 "$(field bytes)"
check "and fail" '"fail"' "$(field result)"
check "it says so in fixed words" "Restore drill: failed at compare" "$output"
check "the copy is still deleted" "" "$(ls -A "$scratch_root")"

fresh
freeze
printf 'listen 30000\n' > "$snap$from/docker/api/settings.conf"
output=$(drill 2>&1)
check "a restored copy of another size fails the compare" '"compare"' "$(field step)"

fresh
freeze
export RESTIC_RESTORE_EXIT=1
output=$(drill 2>&1)
code=$?
check "a failed restore fails" 1 "$code"
check "at the restore step" '"restore"' "$(field step)"
check "with no bytes" null "$(field bytes)"
check_lacks "restic's own error, which names the file, isn't passed on" settings.conf "$output"
check "and the scratch folder is gone" "" "$(ls -A "$scratch_root")"

fresh
freeze
export RESTIC_CAT_EXIT=1
output=$(drill 2>&1)
check "a repository that won't open fails before anything is listed" '"repository"' "$(field step)"
check "with only that one call" 1 "$(wc -l < "$work/args")"

for json in '[]' 'null' '[{"id":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"},{"id":"1123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}]' '[{"id":"0123456789abcdef"}]' '[{"id":"../0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab"}]'; do
  fresh
  freeze
  export RESTIC_SNAPSHOTS_JSON="$json"
  drill > /dev/null 2>&1
  check "anything but exactly one full snapshot id fails at list: $json" '"list"' "$(field step)"
  check "and lists nothing: $json" 0 "$(grep -c -E ' (ls|restore) ' "$work/args")"
done

fresh
freeze
export RESTIC_SNAPSHOTS_EXIT=1
drill > /dev/null 2>&1
check "a failed search for the snapshot fails at list" '"list"' "$(field step)"

fresh
freeze
export RESTIC_LS_EXIT=1
output=$(drill 2>&1)
check "a listing that fails" '"list"' "$(field step)"
check_lacks "never says restic's words" "no snapshot" "$output"

fresh
rm "$settings"
output=$(drill 2>&1)
code=$?
check "no settings file fails" 1 "$code"
check "at settings" '"settings"' "$(field step)"
check "and never calls restic" 0 "$(wc -l < "$work/args")"

fresh
printf 'BACKUP_FROM=%s\nRESTIC_REPOSITORY=/srv/backup-test\n' "$from" > "$settings"
drill > /dev/null 2>&1
check "a missing setting fails at settings" '"settings"' "$(field step)"

fresh
freeze
export RESTIC_LS_SHIFT=60
drill > /dev/null 2>&1
check "a file changed since the snapshot is never compared, so with nothing unchanged it fails to pick" '"pick"' "$(field step)"
check "and restores nothing" 0 "$(grep -c '^restore' "$work/args")"

fresh
rm "$from/docker/api/settings.conf"
mkdir -p "$from/docker/odd" "$work/elsewhere"
printf 'x\n' > "$from/docker/odd/star*.conf"
printf 'x\n' > "$from/docker/odd/glob?.conf"
printf 'x\n' > "$from/docker/odd/[set].conf"
printf 'x\n' > "$from/docker/odd/back\\slash.conf"
printf 'x\n' > "$from/docker/odd/caf$(printf '\xc3\xa9').conf"
printf 'x\n' > "$work/elsewhere/outside.conf"
ln -s "$work/elsewhere/outside.conf" "$from/docker/odd/link.conf"
: > "$from/docker/odd/empty.conf"
head -c 2000 /dev/zero > "$from/docker/odd/big.bin"
export RESTIC_LS_EXTRA="-rw-r--r--  1000  1000      2 2026-11-01 03:00:00 $work/elsewhere/outside.conf"
freeze
drill > /dev/null 2>&1
check "glob characters, non-ASCII names, links, empty and too-big files and anything outside the backup are never picked" '"pick"' "$(field step)"
printf 'good one\n' > "$from/docker/odd/plain name.conf"
rm -rf "$snap"
freeze
for run in 1 2 3 4 5; do
  : > "$work/args"
  drill > /dev/null 2>&1
  check "so the one good file is picked, run $run" "--include $from/docker/odd/plain name.conf" "$(grep -o -- "--include .*" "$work/args")"
done
check "a name with a space is fine" '"pass"' "$(field result)"
MOST=2000 drill > /dev/null 2>&1
check "the size limit is a setting for the tests" '"pass"' "$(field result)"

fresh
freeze
output=$(drill --now 2>&1)
code=$?
check "any argument is refused" 1 "$code"
check_has "with its usage" "Usage: sudo home-hub-backup-drill" "$output"
check "and writes no result" no "$( [ -e "$out" ] && echo yes || echo no )"

fresh
freeze
drill > /dev/null 2>&1
printf 'listen 3002\n' > "$snap$from/docker/api/settings.conf"
touch -r "$from/docker/api/settings.conf" "$snap$from/docker/api/settings.conf"
drill > /dev/null 2>&1
check "a later run replaces the earlier result" '"fail"' "$(field result)"
check "with one line" 1 "$(wc -l < "$out")"

timer="$here/home-hub-backup-drill.timer"
service="$here/home-hub-backup-drill.service"
check "the timer fires on the 1st of the month at 05:00 London time" "OnCalendar=*-*-01 05:00:00 Europe/London" "$(grep '^OnCalendar=' "$timer")"
check "and runs a missed drill when the server comes back" "Persistent=true" "$(grep '^Persistent=' "$timer")"
check "the service runs the installed script" "ExecStart=/usr/local/sbin/home-hub-backup-drill" "$(grep '^ExecStart=' "$service")"
check "with a private /tmp and /var/tmp" "PrivateTmp=yes" "$(grep '^PrivateTmp=' "$service")"
check "and every folder read-only" "ProtectSystem=strict" "$(grep '^ProtectSystem=' "$service")"
check "but the result's folder and restic's cache" "ReadWritePaths=/var/lib/home-hub -/root/.cache/restic" "$(grep '^ReadWritePaths=' "$service")"
check "the home folders read-only" "ProtectHome=read-only" "$(grep '^ProtectHome=' "$service")"
check "only the root capabilities a restore needs" "CapabilityBoundingSet=CAP_DAC_READ_SEARCH CAP_DAC_OVERRIDE CAP_CHOWN CAP_FOWNER" "$(grep '^CapabilityBoundingSet=' "$service")"
for line in PrivateDevices=yes ProtectKernelTunables=yes ProtectKernelModules=yes ProtectKernelLogs=yes ProtectControlGroups=yes RestrictSUIDSGID=yes LockPersonality=yes NoNewPrivileges=yes UMask=0077; do
  check "and $line" 1 "$(grep -c -x "$line" "$service")"
done
check "with time for three 30-minute waits for a lock and the restore" "TimeoutStartSec=2h" "$(grep '^TimeoutStartSec=' "$service")"
if command -v systemd-analyze > /dev/null; then
  check "systemd reads the service without a complaint" "" "$(systemd-analyze verify --man=no "$service" 2>&1 | grep -F 'home-hub-backup-drill' | grep -v 'Command /usr/local/sbin/home-hub-backup-drill is not executable')"
fi

fresh
mkdir -p "$from/docker/shared"
chmod 2775 "$from/docker/shared"
mv "$from/docker/api/settings.conf" "$from/docker/shared/settings.conf"
freeze
drill > /dev/null 2>&1
check "a file under a set-group-ID folder is never picked, since the service can't restore that folder's mode" '"pick"' "$(field step)"
printf 'other\n' > "$from/docker/api/other.conf"
rm -rf "$snap"
freeze
for run in 1 2 3; do
  : > "$work/args"
  drill > /dev/null 2>&1
  check "so the other file is picked, run $run" "--include $from/docker/api/other.conf" "$(grep -o -- "--include .*" "$work/args")"
done

fresh
rm "$from/docker/api/settings.conf"
mkdir -p "$from/docker/jarvis" "$from/docker/google" "$from/docker/spotify" "$from/docker/certs" "$from/.claude/projects" "$from$work/etc/home-hub"
for name in docker/api/.env docker/api/.env.local docker/jarvis/.env docker/jarvis/.ENV.backup docker/google/tokens.json docker/spotify/tokens.json docker/api/refresh-Token.txt .claude/settings.json .claude/projects/notes.md .claude.json docker/certs/hub.pem docker/certs/hub.key docker/certs/HUB.KEY docker/api/db-password docker/api/client_secret.json "$work/etc/home-hub/backup.env"; do
  printf 'not-a-real-secret\n' > "$from/$name"
done
freeze
drill > /dev/null 2>&1
check "secret-looking files (.env, tokens, Claude's folder and file, keys, passwords, secrets, /etc/home-hub) are never picked, so with nothing else it fails to pick" '"pick"' "$(field step)"
check "and restores nothing" 0 "$(grep -c -- ' restore ' "$work/args")"
printf 'plain\n' > "$from/docker/api/settings.conf"
rm -rf "$snap"
freeze
for run in 1 2 3 4 5; do
  : > "$work/args"
  drill > /dev/null 2>&1
  check "so the one plain file is picked, run $run" "--include $from/docker/api/settings.conf" "$(grep -o -- "--include .*" "$work/args")"
done

sandbox=()
if unshare --mount --propagation private true 2> /dev/null; then
  sandbox=(unshare --mount --propagation private)
elif unshare --map-root-user --mount --propagation private true 2> /dev/null; then
  sandbox=(unshare --map-root-user --mount --propagation private)
fi
if [ ${#sandbox[@]} -eq 0 ]; then
  echo "skipped: the run with every folder read-only but the service's own (no mount namespaces here)"
else
  fresh
  freeze
  rw="$work/rw"
  mkdir -p "$rw/tmp" "$state"
  : > "$rw/args"
  PATH="$work/bin:$PATH" RESTIC_ARGS="$rw/args" RESTIC_SNAPSHOT="$snap" RESTIC_TARGET_MODE="$rw/target-mode" RESTIC_TARGET="$rw/target" \
    HOME_HUB_BACKUP_SETTINGS="$settings" HOME_HUB_DRILL_OUT="$out" HOME_HUB_DRILL_SCRATCH="$scratch_root" HOME_HUB_DRILL_MOST_BYTES=1000 TMPDIR="$rw/tmp" \
    "${sandbox[@]}" bash -c '
      set -e
      for dir in "$1" "$2/state" "$2/scratch" "$2/rw"; do mount --bind "$dir" "$dir"; done
      mount -o remount,bind,ro "$1"
      mount --bind / / 2> /dev/null && mount -o remount,bind,ro / 2> /dev/null || true
      if touch "$2/home/hub/x" 2> /dev/null; then exit 9; fi
      exec bash "$3"
    ' sandbox "$work" "$work" "$here/backup-drill.sh" > "$rw/output" 2>&1
  code=$?
  check "with every folder read-only but the result's and a private scratch, as the service runs it, the drill passes" 0 "$code"
  check "and writes its result" '"pass"' "$(field result)"
  check "and the backed-up files are untouched" "listen 3000" "$(cat "$from/docker/api/settings.conf")"
fi
check "the result file is where the API reads it" 1 "$(grep -c '^out=${HOME_HUB_DRILL_OUT:-/var/lib/home-hub/backup-drill.json}$' "$here/backup-drill.sh")"
check "the settings are the backup's own" 1 "$(grep -c '^settings=${HOME_HUB_BACKUP_SETTINGS:-/etc/home-hub/backup.env}$' "$here/backup-drill.sh")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
