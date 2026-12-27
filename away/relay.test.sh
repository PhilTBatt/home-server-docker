#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
folder="$(mktemp -d)"
trap 'rm -rf "$folder"' EXIT
passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got: $3"
  fi
}

has() {
  case "$3" in
    *"$2"*) check "$1" yes yes ;;
    *) check "$1" "something with: $2" "$3" ;;
  esac
}

mkdir "$folder/bin"
cat > "$folder/bin/ifconfig" <<'FAKE'
#!/bin/bash
echo "Warning: cannot open /proc/net/dev (Permission denied). Limited output." >&2
while read -r name address; do
  printf '%s: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500\n        inet %s  netmask 255.255.255.0  broadcast 0.0.0.0\n        unspec 00-00-00-00  txqueuelen 1000  (UNSPEC)\n\n' "$name" "$address"
done < "$PRETEND_ADDRESSES"
FAKE
cat > "$folder/bin/socat" <<'FAKE'
#!/bin/bash
echo "$*" >> "$PRETEND_SAID"
case "$*" in *"/dev/null"*) exit "${PRETEND_HUB:-0}" ;; esac
[ -z "${PRETEND_TAKEN:-}" ] || { echo "E bind: Address already in use" >&2; exit 1; }
echo $$ > "$PRETEND_RUNS"
bash -c 'echo $$ >> "$PRETEND_RUNS"; exec "$PRETEND_WAITS" 600'
FAKE
cat > "$folder/bin/sleep" <<'FAKE'
#!/bin/bash
echo "sleep $1" >> "$PRETEND_SAID"
"$PRETEND_WAITS" 0.1
[ "$(grep -c '^sleep 5' "$PRETEND_SAID")" -lt 3 ] || case "${PRETEND_ENDS:-hotspot}" in
  hotspot) : > "$PRETEND_ADDRESSES" ;;
  *) kill "-$PRETEND_ENDS" "$PPID" ;;
esac
FAKE
printf '#!/bin/bash\necho lock >> "$PRETEND_SAID"\n' > "$folder/bin/termux-wake-lock"
printf '#!/bin/bash\necho unlock >> "$PRETEND_SAID"\n' > "$folder/bin/termux-wake-unlock"
chmod +x "$folder/bin/"*
export PRETEND_ADDRESSES="$folder/addresses" PRETEND_SAID="$folder/said" PRETEND_RUNS="$folder/runs"
PRETEND_WAITS=$(command -v sleep)
export PRETEND_WAITS

phone() {
  printf '%s\n' "$1" > "$PRETEND_ADDRESSES"
  : > "$PRETEND_SAID"
  : > "$PRETEND_RUNS"
  shift
  PATH="$folder/bin:$PATH" timeout -k 2 10 bash "$here/relay.sh" "$@" > "$folder/out" 2>&1 <<< "${answer-y}"
  echo "code $?" >> "$folder/out"
  cat "$folder/out"
}

opened() {
  grep -c LISTEN "$PRETEND_SAID"
}

running() {
  local id
  while read -r id; do kill -0 "$id" 2> /dev/null && echo "$id"; done < "$PRETEND_RUNS" | wc -l
}

usual=$'lo 127.0.0.1\nrmnet1 10.20.30.40\ntun0 100.64.0.9\nwlan1 192.168.93.7'

out=$(phone "$usual")
has "it says it's on, and where" "ON. What's joined to this phone's hotspot can reach the hub through 192.168.93.7, port 8443." "$out"
has "with the hotspot gone it stops by itself and says why" "The hotspot went off, so this has stopped." "$out"
has "stopped, it says it's off" "OFF. This phone passes nothing on to the hub." "$out"
check "and nothing it started is left running, the relay or a connection through it" "2 0" "$(wc -l < "$PRETEND_RUNS") $(running)"
check "it looked for the hotspot more than once first" "3" "$(grep -c '^sleep 5' "$PRETEND_SAID")"
line=$(grep LISTEN "$PRETEND_SAID")
has "it listens on the hotspot's own address and no other" "TCP4-LISTEN:8443,bind=192.168.93.7," "$line"
has "only what's on the hotspot may use it" ",range=192.168.93.7/24," "$line"
has "it goes to the hub by name, on 443" " TCP4:hub.home:443," "$line"
check "the phone is kept awake while it runs, and let sleep after" "lock unlock" "$(grep lock "$PRETEND_SAID" | paste -s -d ' ')"
check "it never listens everywhere" "0" "$(grep LISTEN "$PRETEND_SAID" | grep -c -v 'bind=192\.168\.93\.7')"

for way in INT TERM HUP; do
  out=$(PRETEND_ENDS=$way phone "$usual")
  has "stopped with $way it says it's off" "OFF. This phone passes nothing on to the hub." "$out"
  check "stopped with $way it leaves nothing running, and lets the phone sleep" "2 0 lock unlock" "$(wc -l < "$PRETEND_RUNS") $(running) $(grep lock "$PRETEND_SAID" | paste -s -d ' ')"
done

out=$(PRETEND_TAKEN=1 phone "$usual")
has "when it can't listen it says so" "It couldn't start, so nothing was opened." "$out"
check "and never says ON" "0" "$(grep -c '^ON' <<< "$out")"

for answer in n "" yes; do
  out=$(phone $'lo 127.0.0.1\nwlan1 192.168.93.7')
  has "an address that could be a Wi-Fi it has joined needs a plain y, not '$answer'" "Nothing was opened. Turn Wi-Fi off" "$out"
  check "and nothing listened" "0" "$(opened)"
done
answer=n
out=$(phone $'ap0 192.168.93.7')
has "an address only a hotspot can have isn't asked about" "through 192.168.93.7," "$out"
unset answer

out=$(phone $'lo 127.0.0.1\ntun0 100.64.0.9\nwlan0 192.168.1.30')
has "on somebody else's Wi-Fi with no hotspot it opens nothing" "This phone's hotspot isn't on" "$out"
check "and nothing listened" "0" "$(opened)"
has "it exits with a fault" "code 1" "$out"

out=$(phone $'wlan0 192.168.1.30\nap0 192.168.93.7')
has "with both, it's the hotspot it uses" "through 192.168.93.7," "$out"

out=$(phone $'wlan1 192.168.93.7\nrndis0 192.168.42.129')
has "with two that could be the hotspot it asks which" "More than one of these could be the hotspot" "$out"
check "and opens neither" "0" "$(opened)"
out=$(phone $'wlan1 192.168.93.7\nrndis0 192.168.42.129' hub.home 192.168.93.7)
has "told which, it uses that" "through 192.168.93.7," "$out"

out=$(phone "$usual" hub.home 192.168.93.8)
has "an address the phone doesn't have is refused" "doesn't have the address 192.168.93.8" "$out"
check "and nothing listened" "0" "$(opened)"
out=$(phone "$usual" hub.home 100.64.0.9)
has "so is its Tailscale address" "isn't a hotspot's address" "$out"
check "nothing listened there" "0" "$(opened)"
out=$(phone "$usual" hub.home 0.0.0.0)
check "nor on every address at once" "0" "$(opened)"
out=$(phone "$usual" hub.home 10.20.30.40)
has "nor on the mobile network's, which looks like a hotspot's" "isn't a hotspot's address" "$out"
check "and nothing listened there" "0" "$(opened)"

cafe=$'lo 127.0.0.1\nrmnet1 10.20.30.40\nwlan0 192.168.1.30'
for answer in n "" yes; do
  out=$(phone "$cafe" hub.home 192.168.1.30)
  has "typed in, the address of a Wi-Fi it has joined still needs a plain y, not '$answer'" "Nothing was opened. Turn Wi-Fi off" "$out"
  check "so on somebody else's Wi-Fi nothing listened" "0" "$(opened)"
done
unset answer
out=$(phone "$cafe" hub.home 192.168.1.30)
has "a phone whose hotspot really has that name can still say so" "through 192.168.1.30," "$out"

out=$(PRETEND_HUB=1 phone "$usual")
has "with no way to the hub it says what to check" "can't reach hub.home" "$out"
check "and opens nothing" "0" "$(opened)"

out=$(phone "$usual" 100.64.0.2)
has "another address for the hub can be given" " TCP4:100.64.0.2:443," "$(grep LISTEN "$PRETEND_SAID")"

mv "$folder/bin/socat" "$folder/bin/hidden"
out=$(printf '%s\n' "$usual" > "$PRETEND_ADDRESSES"; PATH="$folder/bin:$(dirname "$(command -v awk)")" bash -c 'command -v socat > /dev/null && exit 9; bash "$0" 2>&1' "$here/relay.sh"; echo "code $?")
case "$out" in *"code 9"*) ;; *) has "without socat it says what to install" "pkg install socat" "$out" ;; esac

on=$(cat "$here/relay-on.ps1")
parts=$(cat "$here/relay-parts.ps1")
all=$(cat "$here"/relay-on.ps1 "$here"/relay-off.ps1 "$here"/relay-check.ps1 "$here"/relay-parts.ps1)
check "Windows is told to listen on the hotspot's address each time" "$(grep -c 'portproxy add' <<< "$all")" "$(grep 'portproxy add' <<< "$all" | grep -c 'listenaddress=\$(\$hotspot.IPAddress)')"
check "and never on every address" "0" "$(grep -c -E '0\.0\.0\.0"|listenaddress=\*|-LocalAddress Any|-RemoteAddress Any' <<< "$(sed '/DestinationPrefix/d' <<< "$all")")"
has "the firewall rule is for that address" "-LocalAddress \$hotspot.IPAddress -RemoteAddress \"\$(\$hotspot.IPAddress)/\$(\$hotspot.PrefixLength)\"" "$on"
check "both scripts that change something need an administrator" "2" "$(cat "$here/relay-on.ps1" "$here/relay-off.ps1" | grep -c '^#Requires -RunAsAdministrator$')"
check "the one that only looks doesn't" "0" "$(grep -c RunAsAdministrator "$here/relay-check.ps1")"
check "nothing resets what other programs set up" "0" "$(grep -c 'portproxy reset' <<< "$all")"
has "an adapter with a way out to the internet is never the hotspot" 'Get-NetRoute -InterfaceIndex $adapter.ifIndex -DestinationPrefix "0.0.0.0/0"' "$parts"
check "Windows PowerShell reads them: plain letters only" "" "$(LC_ALL=C grep -l -P '[^\x00-\x7F]' "$here"/*.ps1 "$here"/*.sh)"
check "no address, name or key of a real place is in any of them" "" "$(grep -n -E '192\.168\.[0-9]+\.[0-9]+|100\.[0-9]+\.[0-9]+\.[0-9]+|tskey' "$here"/relay.sh "$here"/relay-on.ps1 "$here"/relay-off.ps1 "$here"/relay-check.ps1 "$here"/relay-parts.ps1)"

if command -v pwsh > /dev/null; then
  out=$(pwsh -NoProfile -File "$here/relay-windows.test.ps1" 2>&1)
  has "the Windows scripts against pretend Windows commands" " 0 failed" "$out"
else
  echo "pwsh isn't here, so the Windows scripts were only read, not run."
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
