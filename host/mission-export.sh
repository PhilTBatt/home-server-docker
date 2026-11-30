#!/bin/bash

set -u

marker=${HOME_HUB_LAB_MARKER:-/etc/home-hub-lab/marker}
marker_uid=${HOME_HUB_LAB_MARKER_UID:-0}
reports=${HOME_HUB_LAB_REPORTS:-$HOME/lab-reports}
nights=${OVERNIGHT_HOME:-$HOME/overnight}/reports
most_tries=20
most_nights=14
most_bytes=65536

export LC_ALL=C

refuse() {
  echo "mission-export 1 refused"
  exit 3
}

[ "${HOME_HUB_LAB_USER_ID:-$(id -u)}" != 0 ] || refuse
[ -f "$marker" ] && [ ! -L "$marker" ] || refuse
[ "$(cat "$marker" 2> /dev/null)" = "home-hub-lab" ] || refuse
[ "$(stat -c %u "$marker")" = "$marker_uid" ] || refuse
case "$(stat -c %A "$marker")" in
  ?????w????|????????w?) refuse ;;
esac

plain() {
  [ -f "$1" ] && [ ! -L "$1" ] || return 1
  [ "$(stat -c %s "$1")" -le "$most_bytes" ] || return 1
  [ "$(wc -l < "$1")" -le 1 ] || return 1
  ! grep -q '[^ -~]' "$1"
}

lines=()
if [ -d "$reports" ] && [ ! -L "$reports" ]; then
  while IFS= read -r id; do
    plain "$reports/$id/report.json" || continue
    [ "${#lines[@]}" -lt "$most_tries" ] || break
    lines+=("lab-try $id $(head -n 1 "$reports/$id/report.json")")
  done < <(find "$reports" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | grep -xE '[0-9]{8}T[0-9]{6}Z' | sort -r)
fi
tries=${#lines[@]}
if [ -d "$nights" ] && [ ! -L "$nights" ]; then
  while IFS= read -r day; do
    plain "$nights/$day.json" || continue
    [ $(( ${#lines[@]} - tries )) -lt "$most_nights" ] || break
    lines+=("night $day $(head -n 1 "$nights/$day.json")")
  done < <(find "$nights" -mindepth 1 -maxdepth 1 -type f -name '*.json' -printf '%f\n' | sed -n -E 's/^([0-9]{4}-[0-9]{2}-[0-9]{2})\.json$/\1/p' | sort -r)
fi

echo "mission-export 1"
[ "${#lines[@]}" -eq 0 ] || printf '%s\n' "${lines[@]}"
echo "end ${#lines[@]}"
