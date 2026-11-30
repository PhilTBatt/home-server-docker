#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/ip" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$IP_ARGS"
case "$*" in
  "-4 route show default") [ -f "$IP_ROUTE" ] && cat "$IP_ROUTE" ;;
  "-4 -o addr show dev "*) [ -f "$IP_ADDR" ] && cat "$IP_ADDR" ;;
  "-4 neigh show dev "*) [ -f "$IP_NEIGH" ] && cat "$IP_NEIGH"; exit "${IP_NEIGH_EXIT:-0}" ;;
  *) exit 2 ;;
esac
FAKE
cat > "$work/bin/ping" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$PING_ARGS"
[ -n "${PING_EXIT:-}" ] && exit "$PING_EXIT"
for answer in $PING_ANSWERS; do
  [ "${*: -1}" = "$answer" ] && exit 0
done
exit 1
FAKE
cat > "$work/bin/python3" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$PY_ARGS"
case "$3" in
  mdns) if [ -n "${PY_MDNS_FILE:-}" ]; then cat "$PY_MDNS_FILE"; else printf '%s\n' "$PY_MDNS"; fi; exit "${PY_EXIT:-0}" ;;
  ssdp) printf '%s\n' "$PY_SSDP"; exit "${PY_EXIT:-0}" ;;
esac
exit 2
FAKE
chmod +x "$work/bin/ip" "$work/bin/ping" "$work/bin/python3"
touch "$work/explorer.py"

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

fresh() {
  rm -rf "$work/case"
  mkdir -p "$work/case/out"
  chmod 700 "$work/case/out"
  printf 'DEVICES=on\nDEVICES_PING=off\n' > "$work/case/env"
  printf 'default via 192.168.50.1 dev wlx0 proto dhcp src 192.168.50.20 metric 600\n' > "$work/case/route"
  printf '3: wlx0    inet 192.168.50.20/24 brd 192.168.50.255 scope global dynamic wlx0\\       valid_lft 80000sec preferred_lft 80000sec\n' > "$work/case/addr"
  cat > "$work/case/neigh" <<'TABLE'
192.168.50.1 lladdr 02:00:5e:10:00:01 REACHABLE
192.168.50.31 lladdr AA:BB:CC:00:11:22 STALE
192.168.50.32 lladdr aa:bb:cc:00:11:33 DELAY
192.168.50.33 FAILED
192.168.50.34 INCOMPLETE
192.168.50.35 lladdr aa:bb:cc:00:11:44 PROBE
192.168.50.20 lladdr aa:bb:cc:00:11:55 REACHABLE
192.168.51.9 lladdr aa:bb:cc:00:11:66 REACHABLE
192.168.50.36 lladdr 00:00:00:00:00:00 REACHABLE
192.168.50.37 lladdr "aa:bb";touch-x REACHABLE
192.168.50.38 lladdr aa:bb:cc:00:11:77 PERMANENT
192.168.50.255 lladdr aa:bb:cc:00:11:88 REACHABLE
TABLE
  printf '0 2147483647\n' > "$work/case/range"
  : > "$work/case/ip-args"
  : > "$work/case/ping-args"
  : > "$work/case/py-args"
}

run() {
  PATH="$work/bin:$PATH" HOME_HUB_SCOUT_OUT="$work/case/out" HOME_HUB_SCOUT_ENV="$work/case/env" HOME_HUB_SCOUT_PING_RANGE="$work/case/range" HOME_HUB_SCOUT_PACE=0 \
    IP_ARGS="$work/case/ip-args" IP_ROUTE="$work/case/route" IP_ADDR="$work/case/addr" IP_NEIGH="$work/case/neigh" PING_ARGS="$work/case/ping-args" PING_ANSWERS="${PING_ANSWERS:-}" PING_EXIT="${PING_EXIT:-}" \
    HOME_HUB_SCOUT_EXPLORER="${EXPLORER_FILE:-$work/explorer.py}" PY_ARGS="$work/case/py-args" PY_MDNS="${PY_MDNS:-$mdns_said}" PY_SSDP="${PY_SSDP:-$ssdp_said}" PY_EXIT="${PY_EXIT:-0}" \
    bash "$here/devices-scout.sh" "$@" 2>&1
  echo "exit=$?"
}

mdns_said='"asked":3,"types":2,"packets":4,"dropped":0,"ignored":0,"cut":false,"heard":[{"ip":"192.168.50.40","services":[{"type":"_googlecast._tcp","name":"Front Room TV","port":8009,"txt":{"md":"Example TV"}}]}]'
ssdp_said='"asked":1,"packets":2,"dropped":0,"ignored":0,"cut":false,"heard":[{"ip":"192.168.50.40","server":"Linux UPnP/1.0","types":["urn:dial-multiscreen-org:service:dial:1"]},{"ip":"192.168.50.41","server":"","types":["roku:ecp"]}]'

fresh
printf 'DEVICES=off\n' > "$work/case/env"
said=$(run)
check "with DEVICES off the scout does nothing and says so" "DEVICES isn't on in $work/case/env, so the scout did nothing.
exit=0" "$said"
check "with DEVICES off nothing is written" "" "$(ls -A "$work/case/out")"
check "with DEVICES off ip is never run" "" "$(cat "$work/case/ip-args")"

fresh
rm -f "$work/case/env"
said=$(run)
check_has "with no api/.env the scout does nothing" "so the scout did nothing" "$said"

fresh
said=$(run)
check "a run reads only the default route, the home address and the home interface's neighbours" "-4 route show default
-4 -o addr show dev wlx0
-4 neigh show dev wlx0" "$(cat "$work/case/ip-args")"
check_has "a run says counts only" "Scout: 1 probes run, 4 neighbours seen," "$said"
check_has "a run exits 0" "exit=0" "$said"
file=$(cat "$work/case/out/scout.json")
check_has "the file names its own format" '{"scout":1,"at":"' "$file"
check_has "the neighbour part has the fresh and stale entries of the home /24, MACs lowercase" '"neigh":{"at":"' "$file"
check_has "the router is kept" '{"ip":"192.168.50.1","mac":"02:00:5e:10:00:01","state":"reachable"}' "$file"
check_has "a stale entry is kept with its state" '{"ip":"192.168.50.31","mac":"aa:bb:cc:00:11:22","state":"stale"}' "$file"
check_has "a delay entry is kept" '"state":"delay"' "$file"
check_has "a probe entry is kept" '"state":"probe"' "$file"
check_lacks "failed and incomplete entries are dropped" "192.168.50.33" "$file"
check_lacks "an incomplete entry is dropped" "192.168.50.34" "$file"
check_lacks "the server's own address is dropped" "192.168.50.20\"" "$file"
check_lacks "another subnet is dropped" "192.168.51.9" "$file"
check_lacks "an all-zero MAC is dropped" "00:00:00:00:00:00" "$file"
check_lacks "an odd MAC never reaches the file" "touch" "$file"
check_lacks "a permanent entry is dropped" "192.168.50.38" "$file"
check_lacks "the broadcast address is dropped" "192.168.50.255" "$file"
check_lacks "with DEVICES_PING off there's no ping part" '"ping"' "$file"
check "with DEVICES_PING off ping is never run" "" "$(cat "$work/case/ping-args")"
check "the file is one line" "1" "$(wc -l < "$work/case/out/scout.json")"
check "the file is readable only by its owner" "600" "$(stat -c %a "$work/case/out/scout.json")"
check "the part is readable only by its owner" "600" "$(stat -c %a "$work/case/out/parts/neigh.json")"
check "no temporary files are left" "" "$(find "$work/case/out" -name '.write.*')"
if command -v python3 > /dev/null; then
  check "the file is valid JSON" "ok" "$(python3 -c 'import json,sys; json.load(open(sys.argv[1])); print("ok")' "$work/case/out/scout.json" 2>&1)"
fi

fresh
printf 'DEVICES=on\nDEVICES_PING=on\n' > "$work/case/env"
said=$(PING_ANSWERS="192.168.50.1 192.168.50.77" run)
check "the sweep pings each address of the home /24 once, but not the server" "253" "$(wc -l < "$work/case/ping-args")"
check_lacks "the sweep skips the server's own address" "192.168.50.20
" "$(cat "$work/case/ping-args")
"
check_has "each ping is one packet with a 1 second wait, numeric and quiet" "-c 1 -W 1 -n -q 192.168.50.254" "$(cat "$work/case/ping-args")"
file=$(cat "$work/case/out/scout.json")
check_has "the ping part is there" '"ping":{"at":"' "$file"
check_has "the ping part counts what was sent and lists the addresses that answered, in order" '"ok":true,"sent":253,"answered":["192.168.50.1","192.168.50.77"]}' "$file"
check_has "ping comes before the neighbour read, so the table is fresh" '"parts":{"ping":' "$file"
check_has "two probes ran" "Scout: 2 probes run" "$said"
if command -v python3 > /dev/null; then
  check "the file with both parts is valid JSON" "ok" "$(python3 -c 'import json,sys; json.load(open(sys.argv[1])); print("ok")' "$work/case/out/scout.json" 2>&1)"
fi

fresh
printf 'DEVICES=on\nDEVICES_PING=on\n' > "$work/case/env"
printf '1 0\n' > "$work/case/range"
run > /dev/null
file=$(cat "$work/case/out/scout.json")
check_has "when ping_group_range leaves out the scout's groups the ping part says why" '"ping":{"at":"' "$file"
check_has "the why is a fixed word" '"ok":false,"why":"ping-not-allowed"}' "$file"
check "no ping is tried then" "" "$(cat "$work/case/ping-args")"
check_has "the neighbour part is still written" '"neigh":{"at":"' "$file"

for code in 2 126; do
  fresh
  printf 'DEVICES=on\nDEVICES_PING=on\n' > "$work/case/env"
  PING_EXIT=$code run > /dev/null
  check_has "a ping that can't run (exit $code) fails the sweep with a fixed why, rather than reading as nobody answering" '"ping":{"at":"' "$(cat "$work/case/out/scout.json")"
  check_has "the why for exit $code is ping-failed" '"ok":false,"why":"ping-failed"}' "$(cat "$work/case/out/scout.json")"
done

unit="$here/home-hub-scout@.service"
unit_line() {
  sed -n -E "s/^$1=//p" "$unit"
}
check "the scout's unit keeps CAP_NET_RAW in its bounding set, so Ubuntu 24.04's ping (cap_net_raw=ep) can still start" "CAP_NET_RAW" "$(unit_line CapabilityBoundingSet)"
check "and grants nothing: no ambient capabilities" "" "$(unit_line AmbientCapabilities)"
check "and NoNewPrivileges, so ping never gains the capability and uses a ping socket" "yes" "$(unit_line NoNewPrivileges)"
check "the docker socket is out of reach, though Phil's user is in the docker group" "-/run/docker.sock -/var/run/docker.sock" "$(unit_line InaccessiblePaths)"
check "home is an empty tmpfs" "tmpfs" "$(unit_line ProtectHome)"
check "with only api/.env bound in, read-only" "-/home/%i/docker/api/.env" "$(unit_line BindReadOnlyPaths)"
check "other users' processes are hidden" "invisible" "$(unit_line ProtectProc)"
check "a missing scout folder doesn't stop the unit, so the scout can say how to make it" "-/var/lib/home-hub/scout" "$(unit_line ReadWritePaths)"
check "no AF_UNIX: the scout only needs netlink for ip and inet for ping and the explorer" "AF_NETLINK AF_INET" "$(unit_line RestrictAddressFamilies)"
if command -v systemd-analyze > /dev/null 2>&1; then
  mkdir "$work/unit"
  cp "$unit" "$work/unit/home-hub-scout@.service"
  check "systemd-analyze verify finds nothing wrong with the unit" "" "$(systemd-analyze verify "$work/unit/home-hub-scout@you.service" 2>&1 | grep -F 'home-hub-scout@' | grep -v -E 'ExecStart=.*home-hub-scout|is not executable|No such file' )"
fi

fresh
printf 'DEVICES=on\nDEVICES_PING=on\n' > "$work/case/env"
run > /dev/null
printf 'DEVICES=on\nDEVICES_PING=off\n' > "$work/case/env"
run > /dev/null
check_lacks "turning DEVICES_PING off removes the old ping part" '"ping"' "$(cat "$work/case/out/scout.json")"
check "and its file" "no" "$([ -e "$work/case/out/parts/ping.json" ] && echo yes || echo no)"

fresh
printf 'default via 10.0.0.1 dev eth0\n' > "$work/case/route"
printf '2: eth0    inet 8.8.8.20/24 brd 8.8.8.255 scope global eth0\n' > "$work/case/addr"
run > /dev/null
check_has "a public address is never treated as home, so nothing is read" '"neigh":{"at":"' "$(cat "$work/case/out/scout.json")"
check_has "and the part says why" '"ok":false,"why":"no-home-network"}' "$(cat "$work/case/out/scout.json")"

fresh
: > "$work/case/route"
run > /dev/null
check_has "with no default route the part says so" '"why":"no-home-network"' "$(cat "$work/case/out/scout.json")"

fresh
printf 'default via 192.168.50.1 dev $(touch-x) proto dhcp\n' > "$work/case/route"
run > /dev/null
check_has "an odd interface name is refused" '"why":"no-home-network"' "$(cat "$work/case/out/scout.json")"
check "and never passed to ip" "-4 route show default" "$(cat "$work/case/ip-args")"

fresh
said=$(IP_NEIGH_EXIT=1 run)
check_has "an unreadable neighbour table is a fixed why" '"why":"neigh-unreadable"' "$(cat "$work/case/out/scout.json")"

fresh
rm -rf "$work/case/out"
said=$(run)
check_has "a missing folder is never made by the scout, which says how" "sudo install -d" "$said"
check_has "a missing folder fails" "exit=1" "$said"

fresh
rm -rf "$work/case/out"
mkdir "$work/case/real"
ln -s "$work/case/real" "$work/case/out"
said=$(run)
check_has "a linked folder is refused" "exit=1" "$said"
check "nothing is written through the link" "" "$(ls -A "$work/case/real")"

fresh
said=$(run --only neigh)
check_has "--only runs just that probe" "Scout: 1 probes run" "$said"
said=$(run --only nothing)
check_has "--only with an unknown probe is refused" "Usage: home-hub-scout" "$said"
check_has "and fails" "exit=1" "$said"
said=$(run extra)
check_has "an unknown argument is refused" "exit=1" "$said"

fresh
mkdir -p "$work/case/out/parts"
printf '{"at":"x","ok":true,"bad":1}\n' > "$work/case/out/parts/stray.json"
run > /dev/null
check_lacks "a part that isn't in the probe list is never put in the file" "stray" "$(cat "$work/case/out/scout.json")"

fresh
exec 8> "$work/case/out/.lock"
flock -n 8
said=$(run)
check_has "a second run while one is going does nothing" "Another scout run is still going" "$said"
check_has "and exits 0" "exit=0" "$said"
exec 8>&-

fresh
lines=""
for i in $(seq 1 600); do lines+="10.9.8.$((i % 250 + 1)) lladdr aa:bb:cc:dd:$(printf '%02x' $((i / 256))):$(printf '%02x' $((i % 256))) REACHABLE"$'\n'; done
printf 'default via 10.9.8.1 dev eth0\n' > "$work/case/route"
printf '2: eth0    inet 10.9.8.251/24 brd 10.9.8.255 scope global eth0\n' > "$work/case/addr"
printf '%s' "$lines" > "$work/case/neigh"
said=$(run)
check_has "at most 512 neighbours are kept" "512 neighbours seen" "$said"

fresh
said=$(run)
check "with EXPLORER left out the explorer is never asked" "" "$(cat "$work/case/py-args")"
check_lacks "and there's no mdns part" '"mdns"' "$(cat "$work/case/out/scout.json")"
check_has "and the line says no answers were kept" "4 neighbours seen, 0 answers kept from the explorer." "$said"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
said=$(run)
check "with EXPLORER on the explorer is asked for mDNS and SSDP once each, isolated, with the server's home address only" "-I $work/explorer.py mdns 192.168.50.20
-I $work/explorer.py ssdp 192.168.50.20" "$(cat "$work/case/py-args")"
file=$(cat "$work/case/out/scout.json")
check_has "the mdns part is the explorer's answer with the time and ok" '"mdns":{"at":"' "$file"
check_has "with what it heard" '"ok":true,"asked":3,"types":2' "$file"
check_has "and the ssdp part" '"ssdp":{"at":"' "$file"
check_has "the parts come after the neighbour table" '"neigh":{' "$file"
check_has "three probes ran" "Scout: 3 probes run" "$said"
check_has "the line counts the answers kept, never what they said" "3 answers kept from the explorer." "$said"
check_lacks "and never a name" "Front Room" "$said"
check "the explorer's parts are readable only by their owner" "600 600" "$(stat -c %a "$work/case/out/parts/mdns.json") $(stat -c %a "$work/case/out/parts/ssdp.json")"
if command -v /usr/bin/python3 > /dev/null; then
  check "the file with the explorer's parts is valid JSON" "ok" "$(/usr/bin/python3 -c 'import json,sys; json.load(open(sys.argv[1])); print("ok")' "$work/case/out/scout.json" 2>&1)"
fi
: > "$work/case/py-args"
said=$(run)
check "the explorer asks at most once an hour, so the next run leaves it alone" "" "$(cat "$work/case/py-args")"
check_has "and its parts stay in the file" '"mdns":{"at":"' "$(cat "$work/case/out/scout.json")"
check_has "one probe ran" "Scout: 1 probes run" "$said"
touch -d '61 minutes ago' "$work/case/out/parts/mdns.json"
: > "$work/case/py-args"
run > /dev/null
check "after an hour mDNS is asked again, and SSDP waits its own hour" "-I $work/explorer.py mdns 192.168.50.20" "$(cat "$work/case/py-args")"
: > "$work/case/py-args"
said=$(run --only ssdp)
check "--only ssdp asks it now" "-I $work/explorer.py ssdp 192.168.50.20" "$(cat "$work/case/py-args")"
check_has "and only it" "Scout: 1 probes run" "$said"
printf 'DEVICES=on\nEXPLORER=off\n' > "$work/case/env"
run > /dev/null
check_lacks "turning EXPLORER off removes the explorer's parts from the file" '"mdns"' "$(cat "$work/case/out/scout.json")"
check "and their files" "no no" "$([ -e "$work/case/out/parts/mdns.json" ] && echo yes || echo no) $([ -e "$work/case/out/parts/ssdp.json" ] && echo yes || echo no)"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
PY_MDNS="no-multicast" PY_SSDP="no-multicast" PY_EXIT=1 run > /dev/null
check_has "an explorer that fails with a fixed word gives that why" '"mdns":{"at":"' "$(cat "$work/case/out/scout.json")"
check_has "the why" '"ok":false,"why":"no-multicast"}' "$(cat "$work/case/out/scout.json")"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
PY_MDNS='Traceback (most recent call last): 192.168.50.40' PY_SSDP='x' PY_EXIT=1 run > /dev/null
check_lacks "anything else it says on failing never reaches the file" "Traceback" "$(cat "$work/case/out/scout.json")"
check_has "it's a fixed why instead" '"why":"explorer-failed"' "$(cat "$work/case/out/scout.json")"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
PY_MDNS='"heard":[],"bad":1}, "x":{' PY_SSDP='"asked":1,"heard":[]
"asked":1' run > /dev/null
check_lacks "an answer that doesn't start the way the explorer's do never reaches the file" '"bad"' "$(cat "$work/case/out/scout.json")"
check_has "nor one over two lines" '"ssdp":{"at":"' "$(cat "$work/case/out/scout.json")"
check "both are fixed whys" "2" "$(grep -o '"why":"explorer-failed"' "$(echo "$work/case/out/scout.json")" | wc -l)"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
EXPLORER_FILE="$work/not-there.py" run > /dev/null
check_has "a missing explorer says so" '"why":"no-explorer"' "$(cat "$work/case/out/scout.json")"
check "and nothing is run" "" "$(cat "$work/case/py-args")"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
: > "$work/case/route"
run > /dev/null
check_has "with no home network the explorer isn't asked" '"mdns":{"at":"' "$(cat "$work/case/out/scout.json")"
check "and nothing is run" "" "$(cat "$work/case/py-args")"

fresh
printf 'DEVICES=on\nEXPLORER=on\n' > "$work/case/env"
printf '"asked":1,"heard":["%s"]\n' "$(head -c 140000 /dev/zero | tr '\0' a)" > "$work/case/big"
PY_MDNS_FILE="$work/case/big" run > /dev/null
check_has "an answer over 128 KB is refused" '"why":"explorer-failed"' "$(cat "$work/case/out/scout.json")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
