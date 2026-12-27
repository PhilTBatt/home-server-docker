#!/bin/bash

set -u

hub="${1:-hub.home}"
given="${2:-}"
port=8443
relay=
never='^(lo|eth|tun|tailscale|wg|ppp|rmnet|ccmni|v4-|clat|dummy|p2p|bt-)'

stop() {
  echo "$1"
  exit 1
}

seen() {
  ifconfig 2> /dev/null | awk '/^[^ \t]/ { name = $1; sub(/:$/, "", name) } $1 == "inet" { address = $2; sub(/^addr:/, "", address); print name, address }'
}

private() {
  [[ "$1" =~ ^(10|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.[0-9.]+$ ]]
}

hotspots() {
  local name address
  while read -r name address; do
    [[ "$name" == wlan0* || "$name" =~ $never ]] || ! private "$address" || echo "$name $address"
  done < <(seen)
}

there() {
  seen | awk '{ print $2 }' | grep -q -x -F "$1"
}

finish() {
  if [ -n "$relay" ]; then
    kill -INT -- "-$relay" 2> /dev/null
    wait "$relay" 2> /dev/null
  fi
  command -v termux-wake-unlock > /dev/null && termux-wake-unlock
  echo "OFF. This phone passes nothing on to the hub."
}

command -v socat > /dev/null || stop "One thing to install first, once: pkg install socat"

if [ -n "$given" ]; then
  there "$given" || stop "This phone doesn't have the address $given. It has: $(seen | awk '{ print $1 " " $2 }' | paste -s -d , | sed 's/,/, /g')."
  name=$(seen | awk -v own="$given" '$2 == own { print $1; exit }')
  private "$given" && [[ ! "$name" =~ $never ]] || stop "$given isn't a hotspot's address, so nothing was opened on it."
  own="$given"
else
  found=$(hotspots)
  [ -n "$found" ] || stop "This phone's hotspot isn't on, or has a name this doesn't know. Turn the hotspot on and run this again. If it's on already, find its address below and run: bash relay.sh $hub THE-ADDRESS
$(seen)"
  [ "$(wc -l <<< "$found")" -eq 1 ] || stop "More than one of these could be the hotspot. Pick the hotspot's and run: bash relay.sh $hub THE-ADDRESS
$(seen)"
  name="${found%% *}"
  own="${found#* }"
fi
if [[ "$name" == wlan* ]]; then
  read -r -p "$own is either this phone's hotspot or a Wi-Fi it has joined. Is Wi-Fi turned off on this phone, with only the hotspot on? y or n: " answer
  [ "$answer" = y ] || stop "Nothing was opened. Turn Wi-Fi off, leave the hotspot on, and run this again."
fi

socat -T 5 /dev/null "TCP4:$hub:443,connect-timeout=5" 2> /dev/null || stop "This phone can't reach $hub, so there's nothing to pass on to. Check Tailscale is on and that https://hub.home opens in Chrome, then run this again."

command -v termux-wake-lock > /dev/null && termux-wake-lock
trap finish EXIT
trap 'exit 0' INT TERM HUP
set -m
socat -T 120 "TCP4-LISTEN:$port,bind=$own,range=$own/24,reuseaddr,fork,max-children=24,nodelay" "TCP4:$hub:443,nodelay,connect-timeout=10" < /dev/null &
relay=$!
set +m
sleep 1
kill -0 "$relay" 2> /dev/null || stop "It couldn't start, so nothing was opened. The line above says why."
echo "ON. What's joined to this phone's hotspot can reach the hub through $own, port $port. Leave this open, and press Ctrl and C to stop it."
while kill -0 "$relay" 2> /dev/null; do
  there "$own" || stop "The hotspot went off, so this has stopped. Turn the hotspot on and run it again."
  sleep 5
done
stop "It stopped by itself. Run it again."
