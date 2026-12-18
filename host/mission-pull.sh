#!/bin/bash

set -u

repo=${HOME_HUB_REPO:-$PWD}
out=${HOME_HUB_MISSION_OUT:-/var/lib/home-hub/mission}
key=${HOME_HUB_MISSION_KEY:-$HOME/.ssh/home-hub-mission}
known=${HOME_HUB_MISSION_KNOWN:-$HOME/.ssh/home-hub-mission.known_hosts}
settings=$repo/host/mission.env
most_bytes=2097152
most_line=65600
most_tries=20
most_nights=14
wait_seconds=${HOME_HUB_MISSION_WAIT:-60}

export LC_ALL=C

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

[ "$(setting MISSION "$repo/api/.env")" = on ] || exit 0

if [ ! -d "$out" ] || [ -L "$out" ]; then
  echo "home-hub-mission-pull: $out isn't a folder. Make it with: sudo install -d -o \"\$USER\" -g \"\$USER\" -m 700 $out" >&2
  exit 1
fi

umask 077
temp=""
trap '[ -n "$temp" ] && rm -rf "$temp"' EXIT

stamp() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

noted() {
  printf '%s\n' "$1" > "$out/.pulled.part" && mv -fT "$out/.pulled.part" "$out/pulled.json"
}

fail() {
  noted "{\"at\":\"$(stamp)\",\"ok\":false,\"why\":\"$1\"}"
  echo "home-hub-mission-pull: $1" >&2
  exit 1
}

[ -f "$settings" ] && [ ! -L "$settings" ] || fail no-settings
lab=$(sed -n -E 's/^MISSION_LAB=([a-z_][a-z0-9_-]{0,31}@[A-Za-z0-9][A-Za-z0-9.-]{0,252})$/\1/p' "$settings" | tail -n 1)
[ -n "$lab" ] || fail no-settings
[ -f "$key" ] && [ ! -L "$key" ] || fail no-key
[ -s "$known" ] && [ ! -L "$known" ] || fail no-known-host

temp=$(mktemp -d "$out/.pull.XXXXXX") || fail no-room
timeout --kill-after=5 "$wait_seconds" ssh -F /dev/null -T -n -i "$key" -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" -o GlobalKnownHostsFile=/dev/null -o UpdateHostKeys=no -o ForwardAgent=no -o ForwardX11=no -o ClearAllForwardings=yes -o PermitLocalCommand=no -o ConnectTimeout=15 -o ServerAliveInterval=10 -o ServerAliveCountMax=2 -o LogLevel=ERROR -- "$lab" 2> /dev/null | head -c $((most_bytes + 1)) > "$temp/export"
status=("${PIPESTATUS[@]}")
[ "$(stat -c %s "$temp/export")" -le "$most_bytes" ] || fail too-big
[ "${status[0]}" -ne 124 ] && [ "${status[0]}" -ne 137 ] || fail timed-out
[ "$(head -n 1 "$temp/export")" != "mission-export 1 refused" ] || fail lab-refused
[ "${status[0]}" -ne 255 ] || fail unreachable
[ "${status[0]}" -eq 0 ] || fail bad-export

mkdir "$temp/lab-try" "$temp/overnight" || fail no-room
tries=0
nights=0
first=""
last=""
count=0
while IFS= read -r line || [ -n "$line" ]; do
  if [ -z "$first" ]; then
    first=$line
    [ "$first" = "mission-export 1" ] || fail bad-export
    continue
  fi
  [ -z "$last" ] || fail bad-export
  [ "${#line}" -le "$most_line" ] || fail bad-export
  if [[ "$line" =~ ^lab-try\ ([0-9]{8}T[0-9]{6}Z)\ (\{[\ -~]*\})$ ]]; then
    [ "$tries" -lt "$most_tries" ] && [ ! -e "$temp/lab-try/${BASH_REMATCH[1]}.json" ] || fail bad-export
    printf '%s\n' "${BASH_REMATCH[2]}" > "$temp/lab-try/${BASH_REMATCH[1]}.json" || fail no-room
    tries=$((tries + 1))
  elif [[ "$line" =~ ^night\ ([0-9]{4}-[0-9]{2}-[0-9]{2})\ (\{[\ -~]*\})$ ]]; then
    [ "$nights" -lt "$most_nights" ] && [ ! -e "$temp/overnight/${BASH_REMATCH[1]}.json" ] || fail bad-export
    printf '%s\n' "${BASH_REMATCH[2]}" > "$temp/overnight/${BASH_REMATCH[1]}.json" || fail no-room
    nights=$((nights + 1))
  elif [[ "$line" =~ ^end\ ([0-9]{1,3})$ ]]; then
    last=$line
    count=${BASH_REMATCH[1]}
  else
    fail bad-export
  fi
done < "$temp/export"
[ -n "$last" ] && [ "$count" -eq $((tries + nights)) ] || fail bad-export

for folder in lab-try overnight; do
  rm -rf "${out:?}/.$folder.old"
  if [ -e "$out/$folder" ] || [ -L "$out/$folder" ]; then mv -fT "$out/$folder" "$out/.$folder.old" || fail no-room; fi
  mv -fT "$temp/$folder" "$out/$folder" || fail no-room
  rm -rf "${out:?}/.$folder.old"
done
noted "{\"at\":\"$(stamp)\",\"ok\":true,\"tries\":$tries,\"nights\":$nights}" || fail no-room
echo "home-hub-mission-pull: $tries lab tries and $nights nights copied"
