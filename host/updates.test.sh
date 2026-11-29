#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/apt-get" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" > "$APT_ARGS"
printf '%s\n' "${LC_ALL:-unset}" > "$APT_LOCALE"
[ -f "$APT_OUTPUT" ] && cat "$APT_OUTPUT"
if [ "$APT_EXIT" -ne 0 ]; then echo "E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)" >&2; fi
exit "$APT_EXIT"
FAKE
chmod +x "$work/bin/apt-get"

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

state="$work/state"
out="$state/updates.json"
reboot="$work/run/reboot-required"

header() {
  printf 'NOTE: This is only a simulation!\n      apt-get needs root privileges for real execution.\n      Keep also in mind that locking is deactivated,\n      so don'"'"'t depend on the relevance to the real current situation!\n'
  printf 'Reading package lists...\nBuilding dependency tree...\nReading state information...\nCalculating upgrade...\n'
}

none() {
  header
  printf '0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.\n'
}

normal() {
  header
  cat <<'APT'
The following packages will be REMOVED:
  linux-image-6.17.0-8-generic
The following NEW packages will be installed:
  linux-image-7.0.0-15-generic
The following packages will be upgraded:
  curl hub-security-notes libc6 libcurl4t64 tzdata
5 upgraded, 1 newly installed, 1 to remove and 0 not upgraded.
Remv linux-image-6.17.0-8-generic [6.17.0-8.8]
Inst libc6 [2.43-2ubuntu1] (2.43-2ubuntu1.1 Ubuntu:26.04/resolute-updates, Ubuntu:26.04/resolute-security [amd64])
Inst tzdata [2026a-1ubuntu1] (2026b-0ubuntu0.26.04 Ubuntu:26.04/resolute-updates [all])
Inst linux-image-7.0.0-15-generic (7.0.0-15.15 Ubuntu:26.04/resolute-updates, Ubuntu:26.04/resolute-security [amd64])
Inst curl [8.14.1-2ubuntu1] (8.14.1-2ubuntu1.2 Ubuntu:26.04/resolute-security [amd64]) []
Inst libcurl4t64 [8.14.1-2ubuntu1] (8.14.1-2ubuntu1.2 Ubuntu:26.04/resolute-security [amd64])
Inst hub-security-notes [1.0-1] (1.1-1 Ubuntu:26.04/resolute-updates [all])
Conf libc6 (2.43-2ubuntu1.1 Ubuntu:26.04/resolute-updates, Ubuntu:26.04/resolute-security [amd64])
Conf tzdata (2026b-0ubuntu0.26.04 Ubuntu:26.04/resolute-updates [all])
Conf linux-image-7.0.0-15-generic (7.0.0-15.15 Ubuntu:26.04/resolute-updates, Ubuntu:26.04/resolute-security [amd64])
Conf curl (8.14.1-2ubuntu1.2 Ubuntu:26.04/resolute-security [amd64])
Conf libcurl4t64 (8.14.1-2ubuntu1.2 Ubuntu:26.04/resolute-security [amd64])
Conf hub-security-notes (1.1-1 Ubuntu:26.04/resolute-updates [all])
APT
}

fresh() {
  rm -rf "$state" "$work/run" "$work/apt.args" "$work/apt.locale"
  mkdir -p "$state" "$work/run"
  "$1" > "$work/apt.output"
  apt_exit=0
}

run() {
  HOME_HUB_UPDATES_OUT="$out" HOME_HUB_REBOOT_FILE="$reboot" APT_OUTPUT="$work/apt.output" APT_ARGS="$work/apt.args" APT_LOCALE="$work/apt.locale" APT_EXIT="$apt_exit" LC_ALL=C.UTF-8 PATH="$work/bin:/usr/bin:/bin" bash "$here/updates.sh" 2>&1
}

field() {
  python3 -I -c 'import json, sys
body = json.load(open(sys.argv[1]))
value = body[sys.argv[2]]
print(json.dumps(value) if not isinstance(value, str) else value)' "$out" "$1"
}

shape() {
  python3 -I -c 'import json, re, sys
body = json.load(open(sys.argv[1]))
ok = list(body) == ["checkedAt", "total", "security", "reboot"]
ok = ok and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", body["checkedAt"]) is not None
ok = ok and all(type(body[k]) is int for k in ("total", "security")) and type(body["reboot"]) is bool
print("valid" if ok else "invalid")' "$out" 2>&1
}

fresh none
output=$(run)
check "nothing waiting runs fine" "0" "$?"
check "and says so in one line" "Updates: 0 waiting, 0 security, restart needed: no" "$output"
check "the file is valid JSON in the hub's shape" "valid" "$(shape)"
check "with no updates" "0 0 false" "$(field total) $(field security) $(field reboot)"
check "apt-get only simulates a dist-upgrade" "-s dist-upgrade" "$(cat "$work/apt.args")"
check "in the C locale, whatever the caller's, so its words are the ones counted" "C" "$(cat "$work/apt.locale")"
checked=$(date -u -d "$(field checkedAt)" +%s)
check "checkedAt is now, in UTC" "yes" "$([ $(( $(date -u +%s) - checked )) -le 5 ] && echo yes || echo no)"

fresh normal
output=$(run)
check "a normal list runs fine" "0" "$?"
check "counting upgrades of installed packages only, as Beszel does" "5" "$(field total)"
check "and security ones, even when -security is the second archive in the brackets" "3" "$(field security)"
check "and says so" "Updates: 5 waiting, 3 security, restart needed: no" "$output"
check "the file can be read by everyone, so the API's container can read it" "644" "$(stat -c %a "$out")"
check "no temp file is left behind" "updates.json" "$(ls -A "$state")"

fresh normal
grep -v '^Inst \(libc6\|curl\|libcurl4t64\|tzdata\|hub-security-notes\)' "$work/apt.output" > "$work/apt.new"
mv "$work/apt.new" "$work/apt.output"
run > /dev/null
check "a new dependency with no [old] version isn't counted, nor are Conf and Remv lines" "0 0" "$(field total) $(field security)"

fresh normal
grep -v '^Inst \(libc6\|curl\|libcurl4t64\)' "$work/apt.output" > "$work/apt.new"
mv "$work/apt.new" "$work/apt.output"
run > /dev/null
check "-security in a package's name, outside the brackets, isn't a security update" "2 0" "$(field total) $(field security)"

fresh none
touch "$reboot"
output=$(run)
check "the restart file there means a restart is needed" "true" "$(field reboot)"
check_has "and the line says so" "restart needed: yes" "$output"

fresh normal
printf '{"checkedAt":"2026-11-28T10:00:00Z","total":1,"security":0,"reboot":false}\n' > "$out"
before=$(cat "$out")
apt_exit=100
output=$(run)
check "when apt-get fails, so does the script" "1" "$?"
check_has "saying the count wasn't changed" "apt-get -s dist-upgrade failed, so the update count wasn't changed." "$output"
check_has "with apt-get's own error for the journal" "E: Could not open lock file" "$output"
check "and the old file is left as it was" "$before" "$(cat "$out")"
check "with nothing else left in the folder" "updates.json" "$(ls -A "$state")"

fresh none
rm -rf "$state"
run > /dev/null
check "a missing folder is made" "valid" "$(shape)"

fresh none
printf 'keep me\n' > "$work/elsewhere"
ln -s "$work/elsewhere" "$out"
run > /dev/null
check "a link at the file is replaced, never written through" "keep me" "$(cat "$work/elsewhere")"
check "by a plain file" "no" "$([ -L "$out" ] && echo yes || echo no)"


script=$(cat "$here/updates.sh")
check "the script stops on any error, unset name or failed pipe" "set -euo pipefail" "$(grep -x 'set -euo pipefail' <<< "$script")"
check "and has no comments" "" "$(sed 1d "$here/updates.sh" | grep -E '^\s*#')"

service=$(cat "$here/home-hub-updates.service")
check_has "the service runs once, from where the steps install it" "Type=oneshot
ExecStart=/usr/local/sbin/home-hub-updates" "$service"
for line in Nice=10 ProtectHome=yes PrivateTmp=yes NoNewPrivileges=yes PrivateNetwork=yes ProtectSystem=full; do check_has "the service has $line" "$line" "$service"; done
check_lacks "but not ProtectSystem=strict, which would stop apt-get writing its caches in /var/cache/apt" "ProtectSystem=strict" "$service"
check_lacks "and runs as root, which apt-get -s needs to read every list" "User=" "$service"
timer=$(cat "$here/home-hub-updates.timer")
for line in OnCalendar=hourly RandomizedDelaySec=5m Persistent=true OnBootSec=5m WantedBy=timers.target; do check_has "the timer has $line" "$line" "$timer"; done

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
