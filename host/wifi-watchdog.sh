#!/bin/bash

wifi="wlp2s0"
log="/var/log/wifi-watchdog/reconnects.log"
hub=$(ip -4 route show default dev "$wifi" 2> /dev/null | awk '$1 == "default" && $2 == "via" && $3 ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ { print $3; exit }')

if [ -n "$hub" ] && ping -c 3 -W 2 "$hub" > /dev/null 2>&1; then
  exit 0
fi
hub="${hub:-(no default route)}"

echo "Hub $hub not answering, reconnecting $wifi"
echo "$(date -Iseconds) Hub $hub not answering, reconnecting $wifi" >> "$log"
tail -n 500 "$log" > "$log.tmp" && mv "$log.tmp" "$log"
ip link set "$wifi" down
sleep 2
ip link set "$wifi" up