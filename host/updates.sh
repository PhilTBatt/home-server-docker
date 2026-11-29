#!/bin/bash

set -euo pipefail

out=${HOME_HUB_UPDATES_OUT:-/var/lib/home-hub/updates.json}
reboot_file=${HOME_HUB_REBOOT_FILE:-/var/run/reboot-required}
dir=$(dirname "$out")

if ! plan=$(LC_ALL=C apt-get -s dist-upgrade); then
  echo "apt-get -s dist-upgrade failed, so the update count wasn't changed." >&2
  exit 1
fi

read -r total security < <(awk '
  $1 == "Inst" && NF >= 4 && substr($3, 1, 1) == "[" && substr($4, 1, 1) == "(" {
    total++
    rest = substr($0, index($0, "("))
    close_at = index(rest, ")")
    if (close_at > 0 && index(substr(rest, 1, close_at), "-security") > 0) security++
  }
  END { printf "%d %d\n", total, security }
' <<< "$plan")

reboot=false
if [ -e "$reboot_file" ]; then reboot=true; fi

mkdir -p "$dir"
temp=$(mktemp "$dir/.updates.json.XXXXXX")
trap 'rm -f "$temp"' EXIT
printf '{"checkedAt":"%s","total":%d,"security":%d,"reboot":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$total" "$security" "$reboot" > "$temp"
chmod 0644 "$temp"
mv -fT "$temp" "$out"
trap - EXIT

restart=no
if [ "$reboot" = true ]; then restart=yes; fi
echo "Updates: $total waiting, $security security, restart needed: $restart"
