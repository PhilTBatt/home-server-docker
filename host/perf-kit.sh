#!/bin/bash

set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
proc=${PERF_KIT_PROC:-/proc}
sys=${PERF_KIT_SYS:-/sys}
top=${PERF_KIT_OUT:-$HOME/perf-kit}
every=${PERF_KIT_EVERY:-5}
summariser="$here/perf-kit-summary.awk"

usage() {
  echo "usage: bash host/perf-kit.sh [seconds, 30 to 3600, default 120]" >&2
  echo "       bash host/perf-kit.sh wifi-test [seconds each way, 30 to 420, default 180]" >&2
  echo "       bash host/perf-kit.sh summary <folder in $top>" >&2
  exit 2
}

[[ "$every" =~ ^[0-9]{1,2}$ ]] && [ "$every" -ge 1 ] && [ "$every" -le 60 ] || { echo "perf-kit: PERF_KIT_EVERY must be 1 to 60 seconds" >&2; exit 2; }

wifi_interface() {
  local dir name
  for dir in "$sys"/class/net/*/wireless; do
    [ -d "$dir" ] || continue
    name=$(basename "$(dirname "$dir")")
    if [[ "$name" =~ ^[A-Za-z0-9_.-]{1,15}$ ]]; then echo "$name"; return; fi
  done
  if command -v iw > /dev/null; then
    iw dev 2> /dev/null | awk '$1 == "Interface" && $2 ~ /^[A-Za-z0-9_.-]+$/ && length($2) <= 15 { print $2; exit }'
  fi
}

power_save_of() {
  command -v iw > /dev/null || return
  iw dev "$1" get power_save 2> /dev/null | awk '$1 == "Power" && $2 == "save:" && ($3 == "on" || $3 == "off") { print $3; exit }'
}

gateway_of() {
  local routes
  if [ -n "$1" ]; then
    routes=$(ip -4 route show default dev "$1" 2> /dev/null)
  fi
  [ -n "${routes:-}" ] || routes=$(ip -4 route show default 2> /dev/null)
  awk '$1 == "default" && $2 == "via" && $3 ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ { print $3; exit }' <<< "$routes"
}

cpu_ticks() {
  awk '$1 == "cpu" { total = 0; for (i = 2; i <= NF; i++) total += $i; print total, $5 + $6; exit }' "$proc/stat"
}

vmstat_pages() {
  awk '$1 == "pswpin" { i = $2 } $1 == "pswpout" { o = $2 } END { print i + 0, o + 0 }' "$proc/vmstat"
}

sample_host() {
  local at=$1 clock=$2
  awk -v at="$at" -v clock="$clock" '
    $1 == "MemAvailable:" { avail = $2 } $1 == "SwapTotal:" { total = $2 } $1 == "SwapFree:" { free = $2 }
    END {
      printf "%s\t%s\tmem_available_mb\t%d\n", at, clock, avail / 1024
      printf "%s\t%s\tswap_used_mb\t%d\n", at, clock, (total - free) / 1024
    }' "$proc/meminfo"
  awk -v at="$at" -v clock="$clock" '{ printf "%s\t%s\tload1\t%s\n", at, clock, $1 }' "$proc/loadavg"
  if command -v free > /dev/null; then
    free -m 2> /dev/null | awk -v at="$at" -v clock="$clock" '$1 == "Swap:" && $3 ~ /^[0-9]+$/ { printf "%s\t%s\tfree_swap_used_mb\t%d\n", at, clock, $3 }'
  fi
}

sample_containers() {
  local at=$1 clock=$2
  command -v docker > /dev/null || return
  timeout 20 docker stats --no-stream --format '{{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}' 2> /dev/null | awk -F '\t' -v at="$at" -v clock="$clock" '
    $1 ~ /^[A-Za-z0-9_.-]+$/ {
      split($2, parts, " ")
      mem = parts[1]; unit = mem; sub(/^[0-9.]+/, "", unit); sub(/[A-Za-z]+$/, "", mem)
      if (mem !~ /^[0-9.]+$/) next
      if (unit == "GiB" || unit == "GB") mem *= 1024; else if (unit == "KiB" || unit == "kB") mem /= 1024; else if (unit == "B") mem = 0
      cpu = $3; sub(/%$/, "", cpu)
      printf "%s\t%s\tmem_mb:%s\t%d\n", at, clock, $1, mem
      if (cpu ~ /^[0-9.]+$/) printf "%s\t%s\tcpu_percent:%s\t%s\n", at, clock, $1, cpu
    }'
}

sample_wifi() {
  local at=$1 clock=$2 iface=$3
  [ -n "$iface" ] && command -v iw > /dev/null || return
  iw dev "$iface" link 2> /dev/null | awk -v at="$at" -v clock="$clock" '
    $1 == "signal:" && $2 ~ /^-?[0-9]+$/ { printf "%s\t%s\twifi_signal_dbm\t%d\n", at, clock, $2 }
    $1 == "tx" && $2 == "bitrate:" && $3 ~ /^[0-9.]+$/ { printf "%s\t%s\twifi_tx_mbit\t%s\n", at, clock, $3 }
    $1 == "rx" && $2 == "bitrate:" && $3 ~ /^[0-9.]+$/ { printf "%s\t%s\twifi_rx_mbit\t%s\n", at, clock, $3 }'
}

sample_ping() {
  local at=$1 clock=$2 gateway=$3 ms
  [ -n "$gateway" ] && command -v ping > /dev/null || return
  ms=$(ping -n -c 1 -W 2 "$gateway" 2> /dev/null | awk -F 'time=' 'NF > 1 { split($2, parts, " "); print parts[1]; exit }')
  if [[ "$ms" =~ ^[0-9.]+$ ]]; then
    printf '%s\t%s\tping_ms\t%s\n%s\t%s\tping_lost\t0\n' "$at" "$clock" "$ms" "$at" "$clock"
  else
    printf '%s\t%s\tping_lost\t1\n' "$at" "$clock"
  fi
}

measure() {
  local seconds=$1 file=$2 iface=$3 gateway=$4
  local start end now clock ticks idle last_ticks last_idle pages_in pages_out last_in last_out last_at gap pause
  : > "$file"
  start=$(date +%s)
  end=$((start + seconds))
  read -r last_ticks last_idle < <(cpu_ticks)
  read -r last_in last_out < <(vmstat_pages)
  last_at=$start
  while :; do
    pause=$((last_at + every - $(date +%s)))
    [ "$pause" -le 0 ] || sleep "$pause"
    now=$(date +%s)
    clock=$(date -d "@$now" +%H:%M:%S 2> /dev/null || date +%H:%M:%S)
    read -r ticks idle < <(cpu_ticks)
    read -r pages_in pages_out < <(vmstat_pages)
    gap=$((now - last_at))
    [ "$gap" -ge 1 ] || gap=1
    awk -v at="$now" -v clock="$clock" -v t="$((ticks - last_ticks))" -v i="$((idle - last_idle))" -v pin="$((pages_in - last_in))" -v pout="$((pages_out - last_out))" -v gap="$gap" 'BEGIN {
      if (t > 0) printf "%s\t%s\tcpu_busy_percent\t%.1f\n", at, clock, 100 * (t - i) / t
      printf "%s\t%s\tswap_in_pages_per_s\t%.1f\n", at, clock, pin / gap
      printf "%s\t%s\tswap_out_pages_per_s\t%.1f\n", at, clock, pout / gap
    }' >> "$file"
    last_ticks=$ticks; last_idle=$idle; last_in=$pages_in; last_out=$pages_out; last_at=$now
    {
      sample_host "$now" "$clock"
      sample_containers "$now" "$clock"
      sample_wifi "$now" "$clock" "$iface"
      sample_ping "$now" "$clock" "$gateway"
    } >> "$file"
    [ "$(date +%s)" -lt "$end" ] || break
  done
}

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

read_timings() {
  local file=$1 reply
  : > "$file"
  if [ -z "$(setting API_TOKEN "$repo/api/.env")" ]; then
    echo "no-hub"
    return
  fi
  reply=$(cd "$repo" && timeout 15 bash host/hub-get.sh /timings 2> /dev/null)
  if ! grep -q '"answers":\[' <<< "$reply"; then
    if grep -q '"error"' <<< "$reply"; then echo "off"; else echo "no-answer"; fi
    return
  fi
  sed -e 's/^.*"answers":\[//' -e 's/\],"averages".*$//' <<< "$reply" | sed 's/},{/}\n{/g' | awk '
    {
      at = ""
      if (match($0, /"at":"[0-9T:.Z+-]+"/)) at = substr($0, RSTART + 6, RLENGTH - 7)
      line = at
      n = split("wake recording whisper claude sentence kokoro playback", stages, " ")
      for (s = 1; s <= n; s++) {
        value = "-"
        if (match($0, "\"" stages[s] "\":[0-9]+")) value = substr($0, RSTART + length(stages[s]) + 3, RLENGTH - length(stages[s]) - 3)
        line = line "\t" value
      }
      if (at != "") print line
    }' > "$file"
  echo "read"
}

summarise() {
  local folder=$1
  if [ -f "$folder/samples-off.tsv" ]; then
    awk -F '\t' -v part=compare -v first="$(cat "$folder/power-save-was" 2> /dev/null)" -f "$summariser" "$folder/samples-as-it-was.tsv" "$folder/samples-off.tsv"
    return
  fi
  awk -F '\t' -v part=host -f "$summariser" "$folder/samples.tsv"
  if [ -f "$folder/timings.tsv" ]; then
    awk -F '\t' -v part=timings -v since="$(cat "$folder/started" 2> /dev/null)" -v state="$(cat "$folder/timings-state" 2> /dev/null)" -f "$summariser" "$folder/timings.tsv"
  fi
}

new_folder() {
  local stamp folder
  case "$(cd "$(dirname "$top")" 2> /dev/null && pwd)/$(basename "$top")/" in
    "$repo"/*) echo "perf-kit: results must go outside the repo, and $top is inside it" >&2; exit 2 ;;
  esac
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  folder="$top/$stamp"
  [ ! -e "$folder" ] || { echo "perf-kit: a run from the same second is already there; try again" >&2; exit 2; }
  mkdir -p "$folder" && chmod 0700 "$top" "$folder" || { echo "perf-kit: couldn't make $folder" >&2; exit 2; }
  echo "$folder"
}

seconds_of() {
  local value=${1:-$2} low=$3 high=$4
  [[ "$value" =~ ^[0-9]{1,4}$ ]] && [ "$value" -ge "$low" ] && [ "$value" -le "$high" ] || usage
  echo "$value"
}

network_lines() {
  local iface=$1 gateway=$2
  if [ -n "$iface" ]; then
    echo "Wi-Fi: $iface, power saving ${3:-unknown}"
  else
    echo "Wi-Fi: none (this machine has no wireless interface, so it isn't on Wi-Fi)"
  fi
  if [ -n "$gateway" ]; then echo "Ping: the router (default gateway), once every sample"; else echo "Ping: none (no default route)"; fi
}

run_measure() {
  local seconds folder iface gateway state
  seconds=$(seconds_of "${1:-}" 120 30 3600) || exit 2
  folder=$(new_folder) || exit 2
  iface=$(wifi_interface)
  gateway=$(gateway_of "$iface")
  date -u +%Y-%m-%dT%H:%M:%S > "$folder/started"
  echo "perf-kit: measuring for $seconds seconds, a sample every $every seconds; reads only, changes nothing"
  network_lines "$iface" "$gateway" "$([ -z "$iface" ] || power_save_of "$iface")"
  echo "Results: $folder"
  measure "$seconds" "$folder/samples.tsv" "$iface" "$gateway"
  state=$(read_timings "$folder/timings.tsv")
  echo "$state" > "$folder/timings-state"
  echo
  summarise "$folder"
  echo
  echo "Saved in $folder; print this again with: bash host/perf-kit.sh summary $(basename "$folder")"
}

changed=no
wifi=""
was=""

restore() {
  [ "$changed" = yes ] || return 0
  changed=no
  if sudo iw dev "$wifi" set power_save "$was" && [ "$(power_save_of "$wifi")" = "$was" ]; then
    echo "perf-kit: power saving on $wifi is back to $was, as it was"
  else
    echo "perf-kit: couldn't put power saving on $wifi back to $was. Put it back with: sudo iw dev $wifi set power_save $was" >&2
  fi
}

run_wifi_test() {
  local seconds folder gateway now
  seconds=$(seconds_of "${1:-}" 180 30 420) || exit 2
  wifi=$(wifi_interface)
  if [ -z "$wifi" ]; then
    echo "perf-kit: this server isn't on Wi-Fi (it has no wireless interface), so there's no power saving to try. Nothing changed."
    exit 0
  fi
  command -v iw > /dev/null || { echo "perf-kit: iw isn't installed, so power saving on $wifi can't be read. Nothing changed." >&2; exit 1; }
  was=$(power_save_of "$wifi")
  [ -n "$was" ] || { echo "perf-kit: couldn't read power saving on $wifi. Nothing changed." >&2; exit 1; }
  if [ "$was" = off ]; then
    echo "perf-kit: power saving is already off on $wifi, so there's nothing to try. Nothing changed."
    exit 0
  fi
  gateway=$(gateway_of "$wifi")
  folder=$(new_folder) || exit 2
  date -u +%Y-%m-%dT%H:%M:%S > "$folder/started"
  echo "$was" > "$folder/power-save-was"
  echo "perf-kit: trying Wi-Fi power saving off on $wifi: $seconds seconds as it is ($was), then $seconds seconds off, then back to $was"
  network_lines "$wifi" "$gateway" "$was"
  echo "Results: $folder"
  echo "sudo is asked for now, once, for the two iw lines that turn power saving off and back on."
  trap restore EXIT
  trap 'restore; exit 130' INT
  trap 'restore; exit 143' TERM
  trap 'restore; exit 129' HUP
  sudo -v || { echo "perf-kit: no sudo, so nothing was measured or changed." >&2; exit 1; }
  echo "== Measuring with power saving $was"
  measure "$seconds" "$folder/samples-as-it-was.tsv" "$wifi" "$gateway"
  changed=yes
  if ! sudo iw dev "$wifi" set power_save off || [ "$(power_save_of "$wifi")" != off ]; then
    echo "perf-kit: couldn't turn power saving off on $wifi." >&2
    restore
    exit 1
  fi
  echo "== Measuring with power saving off"
  measure "$seconds" "$folder/samples-off.tsv" "$wifi" "$gateway"
  restore
  trap - EXIT INT TERM HUP
  echo
  summarise "$folder"
  echo
  echo "Saved in $folder; print this again with: bash host/perf-kit.sh summary $(basename "$folder")"
}

case "${1:-}" in
  wifi-test)
    [ "$#" -le 2 ] || usage
    run_wifi_test "${2:-}"
    ;;
  summary)
    [ "$#" = 2 ] && [[ "$2" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || usage
    [ -f "$top/$2/samples.tsv" ] || [ -f "$top/$2/samples-off.tsv" ] || { echo "perf-kit: no run called $2 in $top" >&2; exit 2; }
    summarise "$top/$2"
    ;;
  "" | [0-9]*)
    [ "$#" -le 1 ] || usage
    run_measure "${1:-}"
    ;;
  *) usage ;;
esac
