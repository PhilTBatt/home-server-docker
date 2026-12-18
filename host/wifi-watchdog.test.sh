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

mkdir -p "$work/bin"
sed "s|/var/log/wifi-watchdog/reconnects.log|$work/reconnects.log|" "$here/wifi-watchdog.sh" > "$work/watchdog.sh"
cat > "$work/bin/ip" <<'FAKE'
#!/bin/bash
if [ "$*" = "-4 route show default" ]; then printf '%s' "$FAKE_ROUTE"; exit 0; fi
if [ "$1 $2 $3 $4 $5" = "-4 route show default dev" ] && [ "$#" -eq 6 ]; then printf '%s' "$FAKE_ROUTE" | grep -F " dev $6" | sed "s/ dev $6//"; exit 0; fi
echo "ip $*" >> "$FAKE_CALLS"
FAKE
cat > "$work/bin/ping" <<'FAKE'
#!/bin/bash
echo "ping ${*: -1}" >> "$FAKE_CALLS"
exit "$FAKE_PING"
FAKE
printf '#!/bin/bash\n' > "$work/bin/sleep"
printf '#!/bin/bash\necho 2026-11-29T10:00:00+00:00\n' > "$work/bin/date"
chmod +x "$work/bin/"*

run() {
  rm -f "$work/calls" "$work/reconnects.log"
  touch "$work/calls"
  FAKE_ROUTE="$1" FAKE_PING="$2" FAKE_CALLS="$work/calls" PATH="$work/bin:$PATH" bash "$work/watchdog.sh" > /dev/null
  echo "exit $?"
}

route=$'default via 192.168.1.1 dev wlp2s0 proto dhcp src 192.168.1.10 metric 600\n'

check "an answering router: nothing else happens" "exit 0|ping 192.168.1.1" "$(run "$route" 0)|$(paste -sd ' ' "$work/calls")"
check "it pings the default gateway, whatever it is" "ping 10.0.0.1" "$(run $'default via 10.0.0.1 dev wlp2s0\ndefault via 172.16.0.1 dev eth0\n' 0 > /dev/null; paste -sd ' ' "$work/calls")"
check "with Ethernet's default route first, it still pings the Wi-Fi's router" "ping 192.168.1.1" "$(run $'default via 10.0.0.1 dev eth0 proto dhcp metric 100\ndefault via 192.168.1.1 dev wlp2s0 proto dhcp metric 600\n' 0 > /dev/null; paste -sd ' ' "$work/calls")"
check "and only Ethernet's route, with none for the Wi-Fi, counts as no route" "ip link set wlp2s0 down ip link set wlp2s0 up" "$(run $'default via 10.0.0.1 dev eth0 proto dhcp metric 100\n' 0 > /dev/null; paste -sd ' ' "$work/calls")"
check "a silent router: the Wi-Fi goes down and up" "exit 0|ping 192.168.1.1 ip link set wlp2s0 down ip link set wlp2s0 up" "$(run "$route" 1)|$(paste -sd ' ' "$work/calls")"
check "and the log says which address didn't answer" "2026-11-29T10:00:00+00:00 Hub 192.168.1.1 not answering, reconnecting wlp2s0" "$(cat "$work/reconnects.log")"
check "no default route: no ping, and the Wi-Fi goes down and up" "ip link set wlp2s0 down ip link set wlp2s0 up" "$(run "" 0 > /dev/null; paste -sd ' ' "$work/calls")"
check "and the log says there was no route" "2026-11-29T10:00:00+00:00 Hub (no default route) not answering, reconnecting wlp2s0" "$(cat "$work/reconnects.log")"
check "a default route with no address isn't pinged" "ip link set wlp2s0 down ip link set wlp2s0 up" "$(run $'default dev wlp2s0 scope link\n' 0 > /dev/null; paste -sd ' ' "$work/calls")"
for step in tail mv; do
  printf '#!/bin/bash\n[ "$(basename "$0")" = tail ] && printf cut\nexit 1\n' > "$work/bin/$step"
  chmod +x "$work/bin/$step"
  run "$route" 1 > /dev/null
  printf 'an old line\n' > "$work/reconnects.log"
  FAKE_ROUTE="$route" FAKE_PING=1 FAKE_CALLS="$work/calls" PATH="$work/bin:$PATH" bash "$work/watchdog.sh" > /dev/null
  check "with no room to shorten the log ($step fails), the log is left whole, and the Wi-Fi is still put back" "an old line|2|ip link set wlp2s0 up" "$(head -n 1 "$work/reconnects.log")|$(wc -l < "$work/reconnects.log")|$(tail -n 1 "$work/calls")"
  rm -f "$work/bin/$step"
done
check "the script holds no fixed address" "0" "$(grep -cE '(^|[^0-9])[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}([^0-9]|$)' "$here/wifi-watchdog.sh")"

echo
echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
