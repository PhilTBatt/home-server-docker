#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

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

has() {
  if grep -qF -- "$2" <<< "$3"; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  wanted a line with: $2"
  fi
}

start=1796112000
repo="$work/repo"
mkdir -p "$repo/host" "$repo/api" "$work/bin" "$work/proc" "$work/sys/class/net/wlx0/wireless" "$work/sys/class/net/lo" "$work/nowifi/class/net/eno9"
cp "$here/perf-kit.sh" "$here/perf-kit-summary.awk" "$repo/host/"

cat > "$repo/host/hub-get.sh" <<'FAKE'
#!/bin/bash
echo "hub-get $*" >> "$FAKE_CALLS"
cat "$FAKE_TIMINGS"
FAKE

cat > "$work/scene.sh" <<'SCENE'
#!/bin/bash
step=$1
busy=0; idle=0; pin=0; pout=0
for k in $(seq 1 "$step"); do
  b=50; [ "$k" = 3 ] && b=90
  busy=$((busy + b)); idle=$((idle + 100 - b))
  [ "$k" = 5 ] && pin=$((pin + 500))
  pout=$((pout + 50))
done
echo "cpu  $((1000 + busy)) 0 0 $((1000 + idle)) 0 0 0 0 0 0" > "$FAKE_PROC/stat"
echo "cpu0 1 0 0 1 0 0 0 0 0 0" >> "$FAKE_PROC/stat"
avail=$((2000 - 100 * step)); [ "$step" = 4 ] && avail=512
used=$((100 + 10 * step)); [ "$step" = 5 ] && used=900
printf 'MemTotal: 16000000 kB\nMemAvailable: %d kB\nSwapTotal: 2097152 kB\nSwapFree: %d kB\n' "$((avail * 1024))" "$(((2048 - used) * 1024))" > "$FAKE_PROC/meminfo"
printf 'pgfault 1\npswpin %d\npswpout %d\n' "$((7000 + pin))" "$((3000 + pout))" > "$FAKE_PROC/vmstat"
echo "0.5$step 0.40 0.30 1/200 999" > "$FAKE_PROC/loadavg"
echo "$step" > "$FAKE_STEP"
SCENE

cat > "$work/bin/date" <<'FAKE'
#!/bin/bash
for arg in "$@"; do [ "$arg" = -d ] && exec /bin/date -u "$@"; done
exec /bin/date -u -d "@$(cat "$FAKE_CLOCK")" "$@"
FAKE
cat > "$work/bin/sleep" <<'FAKE'
#!/bin/bash
now=$(( $(cat "$FAKE_CLOCK") + $1 ))
echo "$now" > "$FAKE_CLOCK"
bash "$FAKE_SCENE" $(( (now - FAKE_START) / 5 ))
if [ -n "${FAKE_SIGNAL_AT:-}" ] && [ "$(( (now - FAKE_START) / 5 ))" = "$FAKE_SIGNAL_AT" ]; then kill "-$FAKE_SIGNAL" "$PPID"; fi
FAKE
cat > "$work/bin/sudo" <<'FAKE'
#!/bin/bash
echo "sudo $*" >> "$FAKE_CALLS"
if [ "$1" = -v ]; then exit "${FAKE_SUDO:-0}"; fi
exec "$@"
FAKE
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $*" >> "$FAKE_CALLS"
[ "$1 $2" = "stats --no-stream" ] || exit 1
step=$(cat "$FAKE_STEP")
api="150MiB"; [ "$step" = 5 ] && api="1.2GiB"
printf 'api\t%s / 15.5GiB\t1.5%%\n' "$api"
printf 'kokoro\t760MiB / 2GiB\t3.0%%\n'
printf 'not a name\t1MiB / 1GiB\t0%%\n'
FAKE
cat > "$work/bin/iw" <<'FAKE'
#!/bin/bash
echo "iw $*" >> "$FAKE_CALLS"
step=$(cat "$FAKE_STEP")
case "$*" in
  dev) [ -n "${FAKE_IW_DEV:-}" ] && printf 'phy#0\n\tInterface %s\n\t\ttype managed\n' "$FAKE_IW_DEV" ;;
  "dev wlx0 get power_save") [ -f "$FAKE_PS" ] && echo "Power save: $(cat "$FAKE_PS")" ;;
  "dev wlx0 set power_save on"|"dev wlx0 set power_save off") [ -z "${FAKE_IW_SET_FAIL:-}" ] || exit 1; echo "${*: -1}" > "$FAKE_PS" ;;
  "dev wlx0 link"|"dev wlan7 link") printf 'Connected to 00:00:00:00:00:00 (on wlx0)\n\tSSID: example\n\tsignal: -6%d dBm\n\trx bitrate: 72.2 MBit/s\n\ttx bitrate: 144.4 MBit/s MCS 15\n' "$step" ;;
  *) exit 1 ;;
esac
FAKE
cat > "$work/bin/ping" <<'FAKE'
#!/bin/bash
echo "ping $*" >> "$FAKE_CALLS"
[ "$(cat "$FAKE_STEP")" = 2 ] && exit 1
whole=3; [ "$(cat "$FAKE_PS" 2> /dev/null)" = on ] && whole=40
echo "64 bytes from ${*: -1}: icmp_seq=1 ttl=64 time=$whole.$(( $(cat "$FAKE_STEP") % 10 )) ms"
FAKE
cat > "$work/bin/ip" <<'FAKE'
#!/bin/bash
if [ "$*" = "-4 route show default" ]; then printf '%s' "$FAKE_ROUTE"; exit 0; fi
if [ "$1 $2 $3 $4 $5" = "-4 route show default dev" ]; then printf '%s' "$FAKE_ROUTE" | grep -F " dev $6" | sed "s/ dev $6//"; exit 0; fi
exit 1
FAKE
cat > "$work/bin/free" <<'FAKE'
#!/bin/bash
step=$(cat "$FAKE_STEP")
used=$((100 + 10 * step)); [ "$step" = 5 ] && used=901
printf '               total        used        free\nMem:           15625        4000        2000\nSwap:           2047        %d        %d\n' "$used" "$((2047 - used))"
FAKE
chmod +x "$work/bin/"*

cat > "$work/timings.json" <<'JSON'
{"answers":[{"at":"2026-12-01T07:50:00.000Z","wake":300,"recording":2500,"whisper":900,"claude":1800,"sentence":400,"kokoro":500,"playback":100},{"at":"2026-12-01T08:00:10.000Z","wake":null,"recording":null,"whisper":null,"claude":2000,"sentence":300,"kokoro":null,"playback":null},{"at":"2026-12-01T08:00:20.000Z","wake":350,"recording":3000,"whisper":4600,"claude":2600,"sentence":500,"kokoro":700,"playback":200},{"at":"2026-12-01T08:00:25.000Z","wake":320,"recording":2000,"whisper":1200,"claude":1700,"sentence":350,"kokoro":600,"playback":150}],"averages":{"answers":4},"toldAt":"2026-12-01T08:00:26.000Z","stale":false}
JSON
echo '{"error":"Jarvis'"'"'s timings are switched off: set TIMINGS to on in api/.env"}' > "$work/timings-off.json"

export FAKE_PS="$work/power-save" FAKE_PROC="$work/proc" FAKE_STEP="$work/step" FAKE_CLOCK="$work/clock" FAKE_SCENE="$work/scene.sh" FAKE_START=$start FAKE_CALLS="$work/calls"
route=$'default via 192.168.1.1 dev wlx0 proto dhcp src 192.168.1.10 metric 600\n'

kit() {
  local sysdir=$1 timings=$2
  shift 2
  [ "${1:-}" = summary ] || rm -rf "$work/results"
  echo "$start" > "$FAKE_CLOCK"
  bash "$FAKE_SCENE" 0
  : > "$FAKE_CALLS"
  (cd "$repo" && FAKE_ROUTE="${FAKE_ROUTE-$route}" FAKE_TIMINGS="$timings" PERF_KIT_PROC="$work/proc" PERF_KIT_SYS="$sysdir" PERF_KIT_OUT="$work/results" PERF_KIT_EVERY=5 PATH="$work/bin:$PATH" bash host/perf-kit.sh "$@" 2>&1)
  echo "exit $?"
}

echo "API_TOKEN=fake-token-for-tests" > "$repo/api/.env"
before=$(cd "$repo" && find . -type f | LC_ALL=C sort | xargs md5sum)
output=$(kit "$work/sys" "$work/timings.json" 30)
after=$(cd "$repo" && find . -type f | LC_ALL=C sort | xargs md5sum)

check "a run ends well" "exit 0" "$(tail -n 1 <<< "$output")"
has "it says it only reads" "perf-kit: measuring for 30 seconds, a sample every 5 seconds; reads only, changes nothing" "$output"
check "it changes nothing in the repo" "$before" "$after"
folder=$(ls -d "$work/results"/*/ | head -n 1)
check "results go to a folder of their own outside the repo, only for you" "700" "$(stat -c %a "$folder")"
check "six samples in 30 seconds, one every 5" "6" "$(grep -c $'\tmem_available_mb\t' "$folder/samples.tsv")"
has "the Wi-Fi interface is found from /sys, not assumed, and its power saving read" "Wi-Fi: wlx0, power saving unknown" "$output"
check "a normal run never sets anything or asks for sudo" "0" "$(grep -cE '^sudo|set power_save' "$FAKE_CALLS")"
has "CPU's highest, with its time" "CPU busy (%): lowest 50 at 08:00:05, median 50, highest 90 at 08:00:15 (6 samples)" "$output"
has "memory's lowest, with its time" "Memory available (MB): lowest 512 at 08:00:20, median 1600, highest 1900 at 08:00:05 (6 samples)" "$output"
has "swap from /proc/meminfo, peak and time, first and last" "Swap used, /proc/meminfo (MB): lowest 110 at 08:00:05, median 135, highest 900 at 08:00:25 (6 samples), first 110, last 160" "$output"
has "swap from free -m too" "Swap used, free -m (MB): lowest 110 at 08:00:05, median 135, highest 901 at 08:00:25" "$output"
has "pages read back from swap, from /proc/vmstat" "Pages read back from swap a second, /proc/vmstat: lowest 0 at 08:00:05, median 0, highest 100 at 08:00:25" "$output"
has "pages written to swap" "Pages written to swap a second, /proc/vmstat: lowest 10 at 08:00:05, median 10, highest 10 at 08:00:05" "$output"
has "the Wi-Fi signal" "Signal (dBm): lowest -66 at 08:00:30, median -63.5, highest -61 at 08:00:05" "$output"
has "the Wi-Fi sending rate" "Sending rate (Mbit/s): lowest 144.4 at 08:00:05" "$output"
has "the router's ping" "Ping to the router (ms): lowest 3.1 at 08:00:05, median 3.4, highest 3.6 at 08:00:30 (5 samples)" "$output"
has "lost pings are counted, not hidden" "Pings lost: 1 of 6" "$output"
check "it pings the Wi-Fi's own router" "ping -n -c 1 -W 2 192.168.1.1" "$(grep -m 1 '^ping' "$FAKE_CALLS")"
check "containers are listed highest first, odd names left out" "api|kokoro" "$(sed -n '/^== Containers/,/^==/p' <<< "$output" | sed -n 's/^  \([a-z]*\): lowest.*/\1/p' | paste -sd '|')"
has "a container's memory with its peak time and CPU" "api: lowest 150 at 08:00:05, median 150, highest 1228 at 08:00:25 (6 samples); CPU % median 1.5, highest 1.5" "$output"
has "the API's peak, for choosing its memory limit" "The API's highest: 1228 MB (the number to choose its memory limit from)" "$output"
check "docker is only asked for its stats, never to inspect" "docker stats --no-stream --format {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}" "$(grep '^docker' "$FAKE_CALLS" | LC_ALL=C sort -u)"
check "the hub is read once, with the existing script" "hub-get /timings" "$(grep '^hub-get' "$FAKE_CALLS")"
has "Jarvis's timings: how many, and how many in this run" "== Jarvis's stage timings (ms), his last 4 answers, 3 during this run" "$output"
has "each stage with its lowest, median and highest" "Whisper: lowest 900 at 07:50:00, median 1200, highest 4600 at 08:00:20 (3 samples)" "$output"
has "a stage over the answers that had it" "Claude's first words: lowest 1700 at 08:00:25, median 1900, highest 2600 at 08:00:20 (4 samples)" "$output"
has "the wait from stopping talking to his first sound, only over answers with all five" "You stopping talking to his first sound (Whisper to playback): lowest 3700 at 07:50:00, median 4000, highest 8600 at 08:00:20 (3 samples)" "$output"
check "the timings file keeps numbers and times only" "0" "$(grep -cvE '^[0-9T:.Z-]+(	([0-9]+|-)){7}$' "$folder/timings.tsv")"
check "no verdict words, only numbers" "0" "$(grep -ciE '\b(good|bad|healthy|slow|fast|fine|poor|great|excellent|normal)\b' <<< "$output")"
again=$(kit "$work/sys" "$work/timings.json" summary "$(basename "$folder")")
check "summary prints an earlier run again, the same" "$(sed -n '/^== The server/,/in UTC)$/p' <<< "$output")" "$(sed -n '/^== The server/,/in UTC)$/p' <<< "$again")"

output=$(kit "$work/sys" "$work/timings-off.json" 30)
has "timings switched off says so, in its own words" "== Jarvis's stage timings: not read (TIMINGS is off in api/.env)" "$output"
check "and never repeats the hub's text" "0" "$(grep -c 'switched off: set' <<< "$output")"

echo "export API_TOKEN='fake-token-for-tests'" > "$repo/api/.env"
output=$(kit "$work/sys" "$work/timings.json" 30)
check "a token written any way the hub reads it still counts as one" "0" "$(grep -c 'no api/.env with API_TOKEN' <<< "$output")"

rm "$repo/api/.env"
: > "$FAKE_CALLS"
output=$(kit "$work/sys" "$work/timings.json" 30)
has "away from the server it skips the timings" "not read (no api/.env with API_TOKEN beside the kit" "$output"
check "and never runs hub-get" "0" "$(grep -c '^hub-get' "$FAKE_CALLS")"
check "and still measures" "exit 0" "$(tail -n 1 <<< "$output")"

output=$(FAKE_ROUTE=$'default via 10.0.0.1 dev eno9 proto dhcp metric 100\n' kit "$work/nowifi" "$work/timings.json" 30)
has "not on Wi-Fi: it says so" "Wi-Fi: none (this machine has no wireless interface, so it isn't on Wi-Fi)" "$output"
has "and has no link readings" "Wi-Fi link: no readings (not on Wi-Fi, or iw isn't installed)" "$output"
check "and pings the default gateway instead" "ping -n -c 1 -W 2 10.0.0.1" "$(grep -m 1 '^ping' "$FAKE_CALLS")"
check "and asks iw nothing about a link" "0" "$(grep -c 'link$' "$FAKE_CALLS")"

output=$(FAKE_IW_DEV=wlan7 FAKE_ROUTE=$'default via 10.0.0.1 dev wlan7\n' kit "$work/nowifi" "$work/timings.json" 30)
has "with nothing in /sys, iw dev finds it" "Wi-Fi: wlan7" "$output"

output=$(FAKE_ROUTE="" kit "$work/nowifi" "$work/timings.json" 30)
has "no default route: no ping" "Ping: none (no default route)" "$output"

check "a duration under 30 seconds is refused" "exit 2" "$(kit "$work/sys" "$work/timings.json" 29 | tail -n 1)"
check "and over an hour" "exit 2" "$(kit "$work/sys" "$work/timings.json" 3601 | tail -n 1)"
check "and anything else" "exit 2" "$(kit "$work/sys" "$work/timings.json" soon | tail -n 1)"
check "summary takes only a run's name" "exit 2" "$(kit "$work/sys" "$work/timings.json" summary ../x | tail -n 1)"
inside=$(cd "$repo" && echo "$start" > "$FAKE_CLOCK" && PERF_KIT_OUT="$repo/perf" PATH="$work/bin:$PATH" bash host/perf-kit.sh 30 2>&1; echo "exit $?")
check "results inside the repo are refused" "exit 2" "$(tail -n 1 <<< "$inside")"
check "and nothing is made there" "no" "$([ -e "$repo/perf" ] && echo yes || echo no)"
check "a bad sample gap is refused" "exit 2" "$(cd "$repo" && PERF_KIT_EVERY=0 bash host/perf-kit.sh 30 > /dev/null 2>&1; echo "exit $?")"

power() {
  echo "$1" > "$FAKE_PS"
}
calls() {
  grep -E '^sudo|power_save' "$FAKE_CALLS" | paste -sd '|'
}

power on
output=$(kit "$work/sys" "$work/timings.json" wifi-test 30)
check "the Wi-Fi test ends well" "exit 0" "$(tail -n 1 <<< "$output")"
check "it reads power saving, asks sudo once, turns it off, checks, then puts it back and checks" "iw dev wlx0 get power_save|sudo -v|sudo iw dev wlx0 set power_save off|iw dev wlx0 set power_save off|iw dev wlx0 get power_save|sudo iw dev wlx0 set power_save on|iw dev wlx0 set power_save on|iw dev wlx0 get power_save" "$(calls)"
check "and it's back as it was" "on" "$(cat "$FAKE_PS")"
has "it says it's back" "perf-kit: power saving on wlx0 is back to on, as it was" "$output"
has "it measures with it on first" "== Measuring with power saving on" "$output"
has "both sets of pings side by side" "Ping to the router (ms)
  power saving on:  lowest 40.1 at 08:00:05, median 40.4, highest 40.6 at 08:00:30 (5 samples)
  power saving off: lowest 3.7 at 08:00:35, median 3.9, highest 3.9 at 08:00:45 (5 samples)" "$output"
has "lost pings each way" "Pings lost
  power saving on:  1 of 6 lost
  power saving off: 1 of 6 lost" "$output"
has "the signal each way" "Signal (dBm)" "$output"
check "no verdict words in the comparison" "0" "$(grep -ciE '\b(good|bad|better|worse|healthy|slow|fast|fine|poor|great|excellent|normal|gain)\b' <<< "$output")"
folder=$(ls -d "$work/results"/*/ | head -n 1)
again=$(kit "$work/sys" "$work/timings.json" summary "$(basename "$folder")")
check "summary prints the comparison again" "$(sed -n '/^== Wi-Fi power saving/,/^Compare/p' <<< "$output")" "$(sed -n '/^== Wi-Fi power saving/,/^Compare/p' <<< "$again")"

for signal in INT TERM HUP; do
  power on
  output=$(FAKE_SIGNAL=$signal FAKE_SIGNAL_AT=8 kit "$work/sys" "$work/timings.json" wifi-test 30)
  check "stopped with $signal while off: it puts power saving back" "on" "$(cat "$FAKE_PS")"
  check "and the last thing it did was put it back and check" "sudo iw dev wlx0 set power_save on|iw dev wlx0 set power_save on|iw dev wlx0 get power_save" "$(calls | tr '|' '\n' | tail -n 3 | paste -sd '|')"
done
check "a Ctrl+C ends it with 130" "exit 130" "$(power on; FAKE_SIGNAL=INT FAKE_SIGNAL_AT=8 kit "$work/sys" "$work/timings.json" wifi-test 30 | tail -n 1)"

power on
output=$(FAKE_SIGNAL=INT FAKE_SIGNAL_AT=3 kit "$work/sys" "$work/timings.json" wifi-test 30)
check "stopped before it changed anything: nothing is set" "iw dev wlx0 get power_save|sudo -v" "$(calls)"
check "and it's still on" "on" "$(cat "$FAKE_PS")"

power off
output=$(kit "$work/sys" "$work/timings.json" wifi-test 30)
has "already off: nothing to try" "perf-kit: power saving is already off on wlx0, so there's nothing to try. Nothing changed." "$output"
check "and nothing is set or asked" "iw dev wlx0 get power_save" "$(calls)"

rm -f "$FAKE_PS"
output=$(kit "$work/sys" "$work/timings.json" wifi-test 30)
check "power saving that can't be read: stops" "exit 1" "$(tail -n 1 <<< "$output")"
check "and nothing is set" "iw dev wlx0 get power_save" "$(calls)"

power on
output=$(FAKE_SUDO=1 kit "$work/sys" "$work/timings.json" wifi-test 30)
check "no sudo: stops before measuring" "exit 1" "$(tail -n 1 <<< "$output")"
check "and nothing is set" "iw dev wlx0 get power_save|sudo -v" "$(calls)"

power on
output=$(FAKE_IW_SET_FAIL=1 kit "$work/sys" "$work/timings.json" wifi-test 30)
check "a set that fails stops it" "exit 1" "$(tail -n 1 <<< "$output")"
has "and says how to put it back when that fails too" "Put it back with: sudo iw dev wlx0 set power_save on" "$output"

output=$(kit "$work/nowifi" "$work/timings.json" wifi-test 30)
has "not on Wi-Fi: it says so and stops" "perf-kit: this server isn't on Wi-Fi (it has no wireless interface), so there's no power saving to try. Nothing changed." "$output"
check "and asks nothing of sudo" "0" "$(grep -c '^sudo' "$FAKE_CALLS")"
check "a Wi-Fi test longer than 7 minutes each way is refused" "exit 2" "$(kit "$work/sys" "$work/timings.json" wifi-test 421 | tail -n 1)"
check "sudo is only asked once, and used only for the two iw lines" "sudo -v|sudo iw dev \"\$wifi\" set power_save \"\$was\"|sudo iw dev \"\$wifi\" set power_save off" "$(sed 's/echo "[^"]*"//g' "$here/perf-kit.sh" | grep -oE 'sudo (-v|[a-z][^|;&)]*[a-z"])' | LC_ALL=C sort | paste -sd '|')"

check "the kit never assumes an interface name" "0" "$(grep -c 'wlp2s0' "$here/perf-kit.sh")"
check "the kit holds no fixed address" "0" "$(grep -cE '(^|[^0-9])[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}([^0-9]|$)' "$here/perf-kit.sh")"
check "the kit serves no page" "0" "$(grep -ciE 'http\.server|socat|nc -l|ncat|httpd|--listen' "$here/perf-kit.sh")"
check "the kit never inspects a container" "0" "$(grep -c 'inspect' "$here/perf-kit.sh")"

echo
echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
