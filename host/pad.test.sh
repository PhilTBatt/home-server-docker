#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
if ! command -v python3 > /dev/null; then
  echo "python3 isn't installed, so the pad's tests can't run"
  exit 1
fi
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

said=$(python3 -I -B "$here/pad.test.py" "$@" 2>&1)
last=$(tail -n 1 <<< "$said")
if [[ "$last" =~ ^([0-9]+)\ passed,\ ([0-9]+)\ failed$ ]]; then
  passed=$((passed + BASH_REMATCH[1]))
  failed=$((failed + BASH_REMATCH[2]))
  [ "${BASH_REMATCH[2]}" -eq 0 ] || echo "$said"
else
  failed=$((failed + 1))
  echo "FAIL: the service's own tests didn't finish"
  echo "$said"
fi
grep '^pad latency' <<< "$said"

unit="$here/home-hub-pad@.service"
unit_line() {
  sed -n -E "s/^$1=//p" "$unit"
}
check "the service runs as you, never root" "%i" "$(unit_line User)"
check "it gets the two groups it needs itself, input for pads and dialout for a USB serial port, so your login never needs them" "input dialout" "$(unit_line SupplementaryGroups)"
check "no device but the ones it's given" "closed" "$(unit_line DevicePolicy)"
check "and it's given input devices to read and USB serial ports to read and write, and nothing else" "char-input r|char-ttyACM rw" "$(unit_line DeviceAllow | paste -sd '|')"
check "the driver for USB serial ports is loaded first, because a unit is only given kinds of device Linux already knows when it starts" "modprobe@cdc_acm.service|modprobe@cdc_acm.service" "$(unit_line Wants)|$(unit_line After)"
check "PrivateDevices would hide the pad, so it isn't set" "" "$(unit_line PrivateDevices)"
check "it keeps no capability at all" "" "$(unit_line CapabilityBoundingSet)$(unit_line AmbientCapabilities)"
check "the bounding set is there, and empty" "1" "$(grep -c '^CapabilityBoundingSet=$' "$unit")"
check "NoNewPrivileges" "yes" "$(unit_line NoNewPrivileges)"
check "home is an empty tmpfs" "tmpfs" "$(unit_line ProtectHome)"
check "with only the pad's own folder in it, read-only: never api/.env, so the hub's own token is out of its reach" "/home/%i/.local/state/home-hub/pad" "$(unit_line BindReadOnlyPaths)"
check "nothing is writable" "" "$(unit_line ReadWritePaths)"
check "the system is read-only" "strict" "$(unit_line ProtectSystem)"
check "the docker socket and the hub's other state are out of reach" "-/run/docker.sock -/var/run/docker.sock -/var/lib/home-hub" "$(unit_line InaccessiblePaths)"
check "it may only reach this machine" "any|localhost" "$(unit_line IPAddressDeny)|$(unit_line IPAddressAllow)"
check "by IP sockets alone: no unix, netlink or raw ones" "AF_INET AF_INET6" "$(unit_line RestrictAddressFamilies)"
check "the clock is protected (reading a pad's timestamps needs nothing from it)" "yes" "$(unit_line ProtectClock)"
check "no writable memory that runs: plain Python needs none" "yes" "$(unit_line MemoryDenyWriteExecute)"
check "it comes back whatever stops it" "always" "$(unit_line Restart)"
check "however often" "0" "$(unit_line StartLimitIntervalSec)"
check "a stop gives it time to say up" "10" "$(unit_line TimeoutStopSec)"
check "it starts with the server" "multi-user.target" "$(unit_line WantedBy)"
check "it runs the installed copy with nothing from the folder it's in" "/usr/bin/python3 -I -B /usr/local/bin/home-hub-pad run" "$(unit_line ExecStart)"
scout="$here/home-hub-scout@.service"
for line in PrivateTmp ProtectProc ProtectKernelTunables ProtectKernelModules ProtectKernelLogs ProtectControlGroups ProtectHostname RestrictNamespaces RestrictRealtime RestrictSUIDSGID LockPersonality SystemCallArchitectures; do
  check "$line is as tight as the scout's" "$(sed -n -E "s/^$line=//p" "$scout")" "$(unit_line "$line")"
done
check_has "the system calls are the scout's" "@system-service" "$(unit_line SystemCallFilter)"
if command -v systemd-analyze > /dev/null 2>&1; then
  mkdir "$work/unit"
  cp "$unit" "$work/unit/home-hub-pad@.service"
  cp "$scout" "$work/unit/home-hub-scout@.service"
  check "systemd-analyze verify finds nothing wrong with the unit" "" "$(systemd-analyze verify "$work/unit/home-hub-pad@you.service" 2>&1 | grep -F 'home-hub-pad@' | grep -v -E 'ExecStart=.*home-hub-pad|is not executable|No such file')"
  exposure() {
    systemd-analyze security --offline=yes "$work/unit/$1@you.service" 2> /dev/null | sed -n -E 's/.*Overall exposure level for [^:]+: ([0-9]+)\.([0-9]).*/\1\2/p'
  }
  ours=$(exposure home-hub-pad)
  theirs=$(exposure home-hub-scout)
  if [[ "$ours" =~ ^[0-9]+$ && "$theirs" =~ ^[0-9]+$ ]]; then
    check "systemd-analyze security scores it no more exposed than the scout" "yes" "$([ "$ours" -le "$theirs" ] && echo yes || echo "$ours against $theirs")"
  fi
fi

desk="$here/../api/src/modules/gadgets/jarvis-desk.ts"
if [ -f "$desk" ]; then
  desk_ms() {
    sed -n -E "s/^export const $1 = ([0-9_]+);$/\1/p" "$desk" | tr -d _
  }
  longest=$(( $(desk_ms pickUpMs) + $(desk_ms answerMs) ))
  ours=$(sed -n -E 's/^HELD_WAIT = ([0-9]+)\.([0-9])$/\1\200/p' "$here/pad.py")
  check "the hub can take a while to answer a hold while it waits on Jarvis, and the service waits at least half a second longer than that" "yes" "$([ "$longest" -gt 0 ] && [ -n "$ours" ] && [ "$ours" -ge $((longest + 500)) ] && echo yes || echo "the hub $longest ms, the service ${ours:-unread} ms")"
  within=$(desk_ms pressWithinMs)
  wait_ms=$(sed -n -E 's/^HUB_WAIT = ([0-9]+)\.([0-9])$/\1\200/p' "$here/pad.py")
  if [ -n "$within" ]; then
    check "a press on one of Jarvis's moves is dropped by the hub at least 400 ms before the service stops waiting for it, so what the pad is told is what happened" "yes" "$([ -n "$wait_ms" ] && [ "$wait_ms" -ge $((within + 400)) ] && echo yes || echo "the hub $within ms, the service $wait_ms ms")"
  fi
fi

lead="$here/../hub/circuits/boards/gadget_cable.py"
if [ -f "$lead" ]; then
  pico_ms() {
    sed -n -E "s/^$1 = ([0-9]+)$/\1/p" "$lead"
  }
  service_ms() {
    sed -n -E "s/^$1 = ([0-9]+)\.([0-9])$/\1\200/p" "$here/pad.py" | sed -E 's/^0+([0-9])/\1/'
  }
  longer() {
    [ -n "$1" ] && [ -n "$2" ] && [ "$1" -ge $(($2 + $3)) ] && echo yes || echo "${1:-unread} ms against ${2:-unread} ms"
  }
  check "a press the controller has given up on is never passed to the hub: the service stops passing one on 100 ms before the controller stops waiting to hear it was read" "yes" "$(longer "$(pico_ms GOT)" "$(service_ms GIVEN_UP)" 100)"
  check "and the controller waits at least half a second longer for the hub's answer than the service does" "yes" "$(longer "$(pico_ms WAIT)" "$(service_ms HUB_WAIT)" 500)"
  check "for a hold too" "yes" "$(longer "$(pico_ms HELD)" "$(service_ms HELD_WAIT)" 500)"
  check "the two ends mark their lines the same way" '"@hub "' "$(sed -n -E 's/^MARK = b(.*)$/\1/p' "$lead" "$here/pad.py" | sort -u)"
fi

mkdir -p "$work/trace/host" "$work/trace/api" "$work/tbin"
cp "$here/pad.sh" "$work/trace/host/pad.sh"
touch "$work/trace/host/pad.py"
printf '#!/bin/bash\ncat > /dev/null\n' > "$work/tbin/python3"
chmod +x "$work/tbin/python3"
printf 'API_TOKEN=trace-me-hub-key-0123456789\n' > "$work/trace/api/.env"
trace=$(PATH="$work/tbin:$PATH" bash -x "$work/trace/host/pad.sh" join 2>&1)
check_has "bash -x really traced the join" "pad join" "$trace"
check_lacks "and the trace never shows the hub's token" "trace-me-hub-key" "$trace"

reach="$here/../api/src/modules/gadgets/reach.ts"
if [ -f "$reach" ]; then
  check "every word the hub's door answers a known token with is one the service reads as already joined, so a second join makes no second pad" "elsewhere plain" "$(grep -o 'door: "[a-z]*" }' "$reach" | sed -E 's/door: "([a-z]*)" }/\1/' | sort -u | tr '\n' ' ' | sed 's/ $//')"
  check "and they are the service's own list" 'DOORS = ("plain", "elsewhere")' "$(grep '^DOORS = ' "$here/pad.py")"
fi
pads="$here/../api/src/modules/gadgets/pads.ts"
if [ -f "$pads" ]; then
  believed=$(sed -n -E 's/^export const believeMs = ([0-9_]+);$/\1/p' "$pads" | tr -d _)
  every=$(sed -n -E 's/^TELL_EVERY = ([0-9]+)\.([0-9])$/\1\200/p' "$here/pad.py")
  check "the service says what's plugged in at least twice in the time the hub believes it, so one missed answer changes nothing" "yes" "$([ -n "$every" ] && [ "${believed:-0}" -ge $((every * 2 + 5000)) ] && echo yes || echo "the hub $believed ms, the service $every ms")"
  check "and never names more than the hub takes" "$(sed -n -E 's/^export const mostTold = ([0-9]+);$/\1/p' "$pads")" "$(sed -n -E 's/^MOST_PADS = ([0-9]+)$/\1/p' "$here/pad.py")"
fi
recorder="$here/../ears/src/recorder.ts"
said_s="$here/../api/src/modules/gadgets/jarvis-moves.ts"
if [ -f "$recorder" ] && [ -f "$said_s" ]; then
  check "the longest the hub says ears keeps a recording open is ears's own limit" "$(sed -n -E 's/^export const recordingLimitMs = ([0-9]+)_000;$/\1/p' "$recorder")" "$(sed -n -E 's/^export const earsLongestS = ([0-9]+);$/\1/p' "$said_s")"
fi

check "the service's code never names the hub's own token setting but to say it's missing or refused" "" "$(grep -n 'API_TOKEN' "$here/pad.py" | grep -v 'print(')"
check "and reads no settings file" "" "$(grep -n -E '\.env[^i]|\.env$' "$here/pad.py" | grep -v 'print(')"
check "the only settings it takes from its surroundings are its own three" "HOME_HUB_PAD_HUB HOME_HUB_PAD_ROOT HOME_HUB_PAD_TOKEN" "$(grep -o 'environ.get("[A-Z_]*"' "$here/pad.py" | sed -E 's/.*"([A-Z_]*)"/\1/' | sort -u | tr '\n' ' ' | sed 's/ $//')"
drive="$here/../api/src/modules/robots/drive.ts"
if [ -r "$drive" ]; then
  wait_ms=$(sed -n -E 's/^STICKS_WAIT = ([0-9]+)\.([0-9])$/\1\200/p' "$here/pad.py")
  asked_ms=$(sed -n -E 's/^export const askWaitMs = ([0-9_]+);$/\1/p' "$drive" | tr -d _)
  check "a question about driving is waited for longer than the hub ever holds it" yes "$([ -n "$asked_ms" ] && [ "$wait_ms" -gt $((asked_ms + 5000)) ] && echo yes || echo no)"
  idle_ms=$(sed -n -E 's/^STICKS_IDLE = 0\.([0-9]{2})$/\10/p' "$here/pad.py")
  heard_ms=$(sed -n -E 's/^export const heardMs = ([0-9_]+);$/\1/p' "$drive" | tr -d _)
  check "and sticks at rest are still sent at least five times before the hub thinks the controller has gone" yes "$([ -n "$heard_ms" ] && [ $((idle_ms * 5)) -lt "$heard_ms" ] && echo yes || echo no)"
fi
check "standard library only" "" "$(sed -n -E 's/^(import|from) ([a-z_.]+).*/\2/p' "$here/pad.py" | grep -v -x -E 'fcntl|http\.client|json|os|re|secrets|select|signal|socket|stat|struct|sys|termios|threading|time')"
check "no comments in either Python file" "" "$(grep -n -E '^[[:space:]]*#' "$here/pad.py" "$here/pad.test.py" | grep -v ':1:#!/usr/bin/python3$')"

mkdir -p "$work/repo/host" "$work/repo/api" "$work/bin"
cp "$here/pad.sh" "$work/repo/host/pad.sh"
touch "$work/repo/host/pad.py"
cat > "$work/bin/python3" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$PY_ARGS"
[ "${*: -1}" = join ] && cat > "$PY_STDIN"
exit "${PY_EXIT:-0}"
FAKE
cat > "$work/bin/sudo" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$SUDO_ARGS"
exit 0
FAKE
cat > "$work/bin/systemctl" <<'FAKE'
#!/bin/bash
exit "${SYSTEMCTL_EXIT:-3}"
FAKE
chmod +x "$work/bin/python3" "$work/bin/sudo" "$work/bin/systemctl"
run() {
  : > "$work/py.args"
  : > "$work/py.stdin"
  : > "$work/sudo.args"
  PATH="$work/bin:$PATH" PY_ARGS="$work/py.args" PY_STDIN="$work/py.stdin" SUDO_ARGS="$work/sudo.args" bash "$work/repo/host/pad.sh" "$@" 2>&1
}

for words in "" "fly" "join now" "run"; do
  out=$(run $words)
  check "pad.sh with '$words' is the usage and exit 1" "1 Usage: bash host/pad.sh join|watch|status" "$? $out"
done
check "and nothing ran" "" "$(cat "$work/py.args")"

printf 'OTHER=1\nAPI_TOKEN="test-hub-key" # note\n' > "$work/repo/api/.env"
out=$(run join)
check "join hands the hub's token to the helper on its input" "test-hub-key" "$(cat "$work/py.stdin")"
check "never as a word on its command line, where other programs could see it" "-I -B host/pad.py join" "$(cat "$work/py.args")"
check_lacks "and never prints it" "test-hub-key" "$out"
PY_EXIT=1 run join > /dev/null
check "join's own exit is the helper's" "1" "$?"
mv "$work/repo/api/.env" "$work/repo/api/real.env"
ln -s real.env "$work/repo/api/.env"
out=$(run join)
check "a settings file that's a link isn't read" "1 api/.env is a link, so it isn't read." "$? $out"
check "and the helper never starts" "" "$(cat "$work/py.args")"
rm "$work/repo/api/.env"

out=$(run watch)
check "watch reads the pad as you" "-I -B host/pad.py watch" "$(cat "$work/py.args")"
check "with no sudo when that works" "" "$(cat "$work/sudo.args")"
check_lacks "and says nothing about the service when it isn't running" "The pad service is running too" "$out"
out=$(PY_EXIT=3 run watch)
check "when your login can't read it, watch asks sudo for the input group alone, still as you" "-g input python3 -I -B host/pad.py watch" "$(cat "$work/sudo.args")"
check_has "and says why your password is asked for" "Reading it as the input group instead, for this one command. sudo asks for your password." "$out"
out=$(SYSTEMCTL_EXIT=0 run watch)
check_has "with the service running, watch says the wall will move too and how to stop that" "The pad service is running too. It doesn't keep the pad to itself, so this still sees every press, and so does the hub: the wall will move as you try buttons. To stop that while you look: sudo systemctl stop home-hub-pad@$(id -un).service, and afterwards sudo systemctl start home-hub-pad@$(id -un).service" "$out"

out=$(run status)
check "status asks the helper" "-I -B host/pad.py status" "$(cat "$work/py.args")"
if [ ! -e /etc/systemd/system/home-hub-pad@.service ]; then
  check_has "and says when the service isn't installed" "The pad service isn't installed. README's \"A game controller\" has the steps." "$out"
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
