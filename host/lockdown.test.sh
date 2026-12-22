#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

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

mkdir -p "$work/bin"
cat > "$work/bin/ip" << 'FAKE'
#!/bin/bash
echo "ip $*" >> "$LOG"
FAKE
cat > "$work/bin/ping" << 'FAKE'
#!/bin/bash
echo "ping $*" >> "$LOG"
FAKE
cat > "$work/bin/curl" << 'FAKE'
#!/bin/bash
echo "curl $*" >> "$LOG"
timeout 2 cat > /dev/null
case "$*" in
  *"/lockdown") [ -n "${LOCK_FAIL:-}" ] && exit 7; printf '%s' "${LOCK_REPLY:-}" ;;
  *"/morning") printf '{"day":"2026-11-30","at":"06:45","upAt":null,"by":null,"snoozedUntil":null,"speakSlot":2,"phase":"speaking"}' ;;
esac
FAKE
cat > "$work/bin/docker" << 'FAKE'
#!/bin/bash
echo "docker $*" >> "$LOG"
case "$*" in
  "compose ps --status running --quiet ears") printf 'abc123' ;;
  "compose exec -T ears node dist/ask.js health") printf '200 muted\n' ;;
esac
exit 0
FAKE
cat > "$work/bin/date" << 'FAKE'
#!/bin/bash
case "$*" in
  "+%F %H %s") echo "2026-11-30 06 1764485100" ;;
  *) echo 1764488700000000000 ;;
esac
FAKE
chmod +x "$work/bin/"*

scout_case() {
  rm -rf "$work/scout"
  mkdir -p "$work/scout/out"
  chmod 700 "$work/scout/out"
  printf 'DEVICES=on\nDEVICES_PING=on\nEXPLORER=on\nAPI_TOKEN=test-token-123\n%s\n' "$1" > "$work/scout/env"
  : > "$work/log"
}

scout() {
  PATH="$work/bin:$PATH" LOG="$work/log" LOCK_REPLY="${LOCK_REPLY:-}" LOCK_FAIL="${LOCK_FAIL:-}" HOME_HUB_SCOUT_OUT="$work/scout/out" HOME_HUB_SCOUT_ENV="$work/scout/env" HOME_HUB_SCOUT_PACE=0 bash "$here/devices-scout.sh" 2>&1
}

locked_line="The hub is locked down, or couldn't say it isn't, so the scout did nothing."
locked_reply='{"locked":true,"since":"2026-11-30T21:00:00.000Z","by":"voice","unreadable":false}'
open_reply='{"locked":false,"since":null,"by":null,"unreadable":false}'

scout_case "LOCKDOWN=on"
out=$(LOCK_REPLY="$locked_reply" scout)
check "while locked down the scout does nothing and says so" "$locked_line" "$out"
check "it asked the hub at the API's own address, and nothing else" "curl -sS --max-time 5 -H @- -H Host: api.home http://localhost/lockdown" "$(cat "$work/log")"
check_lacks "the token is never on curl's command line" "test-token-123" "$(cat "$work/log")"
check "and writes nothing" "" "$(ls -A "$work/scout/out")"

: > "$work/log"
check "when the hub can't be asked, it counts as locked" "$locked_line" "$(LOCK_FAIL=1 scout)"
check "an answer it can't read counts as locked" "$locked_line" "$(LOCK_REPLY='{"error":"Lockdown is switched off"}' scout)"

: > "$work/log"
out=$(LOCK_REPLY="$open_reply" scout)
check_lacks "open, the scout runs as before" "locked down" "$out"
check_has "and looks at the network" "ip " "$(cat "$work/log")"

scout_case "LOCKDOWN=off"
out=$(LOCK_REPLY="$locked_reply" scout)
check_lacks "with LOCKDOWN off the hub isn't asked and the scout runs as before" "locked down" "$out"
check "no curl at all" "0" "$(grep -c '^curl' "$work/log")"

check "the scout's unit is unchanged: still only api/.env bound in" "1" "$(grep -c '^BindReadOnlyPaths=' "$here/home-hub-scout@.service")"

home="$work/home"
repo="$home/docker"
state="$home/.local/state/home-hub/morning-mic"

morning_case() {
  rm -rf "$home"
  mkdir -p "$repo/api" "$repo/ears/switch"
  printf 'API_TOKEN=test-token-123\n%s\n' "$1" > "$repo/api/.env"
  printf 'muted\n' > "$repo/ears/switch/mute"
  : > "$work/log"
}

morning() {
  out=$(cd "$work" && env -u HOME_HUB_DIR HOME="$home" PATH="$work/bin:$PATH" LOG="$work/log" LOCK_REPLY="${LOCK_REPLY:-}" LOCK_FAIL="${LOCK_FAIL:-}" bash "$here/morning-mic.sh" 2>&1)
  switch=$(cat "$repo/ears/switch/mute")
}

morning_case "LOCKDOWN=on"
LOCK_REPLY='{"locked":true,"since":"2026-11-30T21:00:00.000Z","by":"phone","unreadable":false}' morning
check "while locked down the morning never opens the room mic" "muted" "$switch"
check_has "and says why" "The hub is locked down, or couldn't say it isn't, so the morning leaves the room mic muted." "$out"
check_has "it asked the hub at the API's own address" "curl -sS --max-time 5 -H @- -H Host: api.home http://localhost/lockdown" "$(cat "$work/log")"
check_lacks "the token is never on curl's command line" "test-token-123" "$(cat "$work/log")"

LOCK_FAIL=1 morning
check "when the hub can't say, the mic stays muted" "muted" "$switch"

LOCK_REPLY='{"locked":false,"since":null,"by":null,"unreadable":false}' morning
check "open, the morning opens it as before" "unmuted morning-1764488700000000000" "$switch"

LOCK_REPLY='{"locked":true,"since":"2026-11-30T21:00:00.000Z","by":"voice","unreadable":false}' morning
check "a lockdown during the morning mutes it again" "muted" "$switch"
check "and forgets the morning's note" "" "$(cat "$state" 2> /dev/null)"

morning_case ""
morning
check "with LOCKDOWN off the lockdown isn't asked" "0" "$(grep -c '/lockdown' "$work/log")"
check "and the morning opens the mic as before" "unmuted morning-1764488700000000000" "$switch"


mkdir -p "$work/repo/host" "$work/repo/api" "$work/repo/ears/switch"
cp "$here/ears.sh" "$work/repo/host/ears.sh"
printf 'muted\n' > "$work/repo/ears/switch/mute"
printf 'API_TOKEN=test-token-123\nexport LOCKDOWN = "on"\n' > "$work/repo/api/.env"
: > "$work/log"
out=$(PATH="$work/bin:$PATH" LOG="$work/log" LOCK_REPLY="$locked_reply" bash "$work/repo/host/ears.sh" unmute 2>&1)
check "while locked down, ears.sh unmute refuses (the setting read the same way as the scout's)" "The hub is locked down, or couldn't say it isn't, so the room mic stays muted. Undo the lockdown from your phone first." "$out"
check "and the switch still says muted" "muted" "$(cat "$work/repo/ears/switch/mute")"
out=$(PATH="$work/bin:$PATH" LOG="$work/log" LOCK_FAIL=1 bash "$work/repo/host/ears.sh" unmute 2>&1)
check "and when the hub can't say" "muted" "$(cat "$work/repo/ears/switch/mute")"
PATH="$work/bin:$PATH" LOG="$work/log" bash "$work/repo/host/ears.sh" mute > /dev/null 2>&1
check "muting always works" "muted" "$(cat "$work/repo/ears/switch/mute")"
PATH="$work/bin:$PATH" LOG="$work/log" LOCK_REPLY="$open_reply" bash "$work/repo/host/ears.sh" unmute > /dev/null 2>&1
check_has "open, unmute works as before" "unmuted " "$(cat "$work/repo/ears/switch/mute")"
check_lacks "the token is never on curl's command line" "test-token-123" "$(cat "$work/log")"

mkdir -p "$work/hub/chores/requests" "$work/hub/chores/results" "$work/hub/api" "$work/home"
printf 'API_TOKEN=test-token-123\nLOCKDOWN=on\n' > "$work/hub/api/.env"
printf 'run-tests\n' > "$work/hub/chores/requests/0123456789abcdef.job"
cat > "$work/bin/sleep" <<'FAKE'
#!/bin/bash
echo "sleep $*" >> "$SLEEP_LOG"
FAKE
chmod +x "$work/bin/sleep"
export SLEEP_LOG="$work/sleep.log"
: > "$SLEEP_LOG"
unsure_line="home-hub-runner: the hub couldn't say it isn't locked down, so no chore runs and the requests are left as they are; waiting 15 seconds before ending, so systemd doesn't start this over and over while a request waits"
out=$(PATH="$work/bin:$PATH" LOG="$work/log" HOME="$work/home" HOME_HUB_DIR="$work/hub" LOCK_FAIL=1 bash "$here/runner.sh" 2>&1)
check "a hub that can't say counts as locked: the runner runs no chore" "$unsure_line" "$out"
check "and leaves the request, since the API may only be restarting" "0123456789abcdef.job" "$(ls -A "$work/hub/chores/requests")"
check "and writes no result" "" "$(ls "$work/hub/chores/results" | grep -v '^\.lock$')"
check "it waits before ending: the path unit starts the runner again at once while a request is there, and five quick starts would stop the unit watching for good" "sleep 15" "$(cat "$SLEEP_LOG")"
check "an answer it can't read is the same" "$unsure_line" "$(PATH="$work/bin:$PATH" LOG="$work/log" HOME="$work/home" HOME_HUB_DIR="$work/hub" LOCK_REPLY='{"error":"Lockdown is switched off"}' bash "$here/runner.sh" 2>&1)"
: > "$SLEEP_LOG"
printf 'not a request\n' > "$work/hub/chores/requests/notes.job"
out=$(PATH="$work/bin:$PATH" LOG="$work/log" HOME="$work/home" HOME_HUB_DIR="$work/hub" LOCK_REPLY="$locked_reply" bash "$here/runner.sh" 2>&1)
check "while locked down the runner runs no chore" "home-hub-runner: the hub is locked down, so no chore runs: 1 waiting request(s) were held, as the API holds them on a lock, and won't run later" "$out"
check "a request that slipped in as the lock went on is held under the name the API gives held ones, which nothing picks up, and anything else is left" ".held-0123456789abcdef notes.job" "$(ls -A "$work/hub/chores/requests" | tr '\n' ' ' | sed 's/ $//')"
check "and writes no result" "" "$(ls "$work/hub/chores/results" | grep -v '^\.lock$')"
check "and waits too" "sleep 15" "$(cat "$SLEEP_LOG")"
rm -f "$work/hub/chores/requests/notes.job"
printf 'API_TOKEN=test-token-123\nLOCKDOWN=off\n' > "$work/hub/api/.env"
out=$(PATH="$work/bin:$PATH" LOG="$work/log" HOME="$work/home" HOME_HUB_DIR="$work/hub" LOCK_REPLY="$locked_reply" bash "$here/runner.sh" 2>&1)
check_lacks "with LOCKDOWN off the runner goes on as before" "locked down" "$out"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
