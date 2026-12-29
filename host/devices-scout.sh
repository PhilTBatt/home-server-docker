#!/bin/bash

set -uo pipefail

out=${HOME_HUB_SCOUT_OUT:-/var/lib/home-hub/scout}
env_file=${HOME_HUB_SCOUT_ENV:-api/.env}
group_range=${HOME_HUB_SCOUT_PING_RANGE:-/proc/sys/net/ipv4/ping_group_range}
pace=${HOME_HUB_SCOUT_PACE:-1}
explorer=${HOME_HUB_SCOUT_EXPLORER:-/usr/local/bin/home-hub-explorer}
most_heard=131072
batch=16
most_neighbours=512

probes=(ping neigh mdns ssdp)
declare -A every=([ping]=0 [neigh]=0 [mdns]=3600 [ssdp]=3600)

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$env_file" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

now_iso() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

home_net=""
home_dev=""
home_ip=""

private_ipv4() {
  local a b
  IFS=. read -r a b _ _ <<< "$1"
  [ "$a" = 10 ] || { [ "$a" = 172 ] && [ "$b" -ge 16 ] && [ "$b" -le 31 ]; } || { [ "$a" = 192 ] && [ "$b" = 168 ]; }
}

find_home() {
  local dev addr
  dev=$(ip -4 route show default 2> /dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); exit } }')
  [[ "$dev" =~ ^[A-Za-z0-9_.-]{1,15}$ ]] || return 1
  addr=$(ip -4 -o addr show dev "$dev" 2> /dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "inet") { print $(i + 1); exit } }')
  addr=${addr%%/*}
  [[ "$addr" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
  local part
  for part in "${BASH_REMATCH[@]:1}"; do [ "$part" -le 255 ] || return 1; done
  private_ipv4 "$addr" || return 1
  home_dev=$dev
  home_ip=$addr
  home_net=${addr%.*}
}

wanted_ping() {
  [ "$(setting DEVICES_PING)" = on ]
}

wanted_neigh() {
  true
}

wanted_mdns() {
  true
}

wanted_ssdp() {
  wanted_mdns
}

ping_allowed() {
  local low high group
  read -r low high < "$group_range" 2> /dev/null || return 1
  [[ "$low" =~ ^[0-9]+$ && "$high" =~ ^[0-9]+$ ]] || return 1
  for group in $(id -G); do
    if [ "$group" -ge "$low" ] && [ "$group" -le "$high" ]; then return 0; fi
  done
  return 1
}

probe_ping() {
  if [ -z "$home_net" ]; then echo no-home-network; return 1; fi
  if ! ping_allowed; then echo ping-not-allowed; return 1; fi
  local answers broken host sent=0 running=0
  answers=$(mktemp) || { echo no-temp-file; return 1; }
  broken=$(mktemp) || { rm -f "$answers"; echo no-temp-file; return 1; }
  for host in $(seq 1 254); do
    [ "$home_net.$host" = "$home_ip" ] && continue
    {
      ping -c 1 -W 1 -n -q "$home_net.$host" > /dev/null 2>&1
      case $? in
        0) echo "$host" >> "$answers" ;;
        1) ;;
        *) echo "$host" >> "$broken" ;;
      esac
    } &
    sent=$((sent + 1))
    running=$((running + 1))
    if [ "$running" -ge "$batch" ]; then
      wait
      running=0
      sleep "$pace"
    fi
  done
  wait
  if [ -s "$broken" ]; then
    rm -f "$answers" "$broken"
    echo ping-failed
    return 1
  fi
  rm -f "$broken"
  local answered
  answered=$(sort -n -u "$answers" | awk -v net="$home_net" '/^[0-9]+$/ { printf "%s\"%s.%s\"", (n++ ? "," : ""), net, $1 }')
  rm -f "$answers"
  printf '"sent":%d,"answered":[%s]' "$sent" "$answered"
}

probe_neigh() {
  if [ -z "$home_net" ]; then echo no-home-network; return 1; fi
  local table
  if ! table=$(ip -4 neigh show dev "$home_dev" 2> /dev/null); then echo neigh-unreadable; return 1; fi
  local seen
  seen=$(awk -v net="$home_net" -v own="$home_ip" -v most="$most_neighbours" '
    BEGIN { n = 0; out = "" }
    {
      ip = $1
      if (index(ip, net ".") != 1 || ip == own) next
      rest = substr(ip, length(net) + 2)
      if (rest !~ /^[0-9]+$/ || rest + 0 < 1 || rest + 0 > 254) next
      mac = ""
      for (i = 2; i < NF; i++) if ($i == "lladdr") mac = tolower($(i + 1))
      if (mac !~ /^[0-9a-f][0-9a-f](:[0-9a-f][0-9a-f])(:[0-9a-f][0-9a-f])(:[0-9a-f][0-9a-f])(:[0-9a-f][0-9a-f])(:[0-9a-f][0-9a-f])$/) next
      if (mac == "00:00:00:00:00:00" || mac == "ff:ff:ff:ff:ff:ff") next
      state = tolower($NF)
      if (state != "reachable" && state != "delay" && state != "probe" && state != "stale") next
      if (n >= most) next
      out = out (n > 0 ? "," : "") "{\"ip\":\"" ip "\",\"mac\":\"" mac "\",\"state\":\"" state "\"}"
      n++
    }
    END { print n " " out }
  ' <<< "$table")
  printf '"seen":[%s]' "${seen#* }"
}

ask_explorer() {
  if [ -z "$home_ip" ]; then echo no-home-network; return 1; fi
  if ! command -v python3 > /dev/null 2>&1; then echo no-python; return 1; fi
  if [ ! -f "$explorer" ]; then echo no-explorer; return 1; fi
  local said
  if ! said=$(timeout --kill-after=2 20 python3 -I "$explorer" "$1" "$home_ip" 2> /dev/null | head -c "$most_heard"); then
    [[ "$said" =~ ^[a-z-]{1,40}$ ]] && echo "$said" || echo explorer-failed
    return 1
  fi
  if [[ "$said" != '"asked":'* || "$said" == *$'\n'* || ${#said} -ge $most_heard ]]; then echo explorer-failed; return 1; fi
  printf '%s' "$said"
}

probe_mdns() {
  ask_explorer mdns
}

probe_ssdp() {
  ask_explorer ssdp
}

write_atomically() {
  local target=$1 temp
  temp=$(mktemp "$out/.write.XXXXXX") || return 1
  cat > "$temp" && chmod 0600 "$temp" && mv -fT "$temp" "$target" || { rm -f "$temp"; return 1; }
}

run_probe() {
  local name=$1 at body
  at=$(now_iso)
  if body=$("probe_$name"); then
    printf '{"at":"%s","ok":true,%s}\n' "$at" "$body" | write_atomically "$out/parts/$name.json"
  else
    [[ "$body" =~ ^[a-z-]{1,40}$ ]] || body=failed
    printf '{"at":"%s","ok":false,"why":"%s"}\n' "$at" "$body" | write_atomically "$out/parts/$name.json"
  fi
}

due() {
  local name=$1 file="$out/parts/$1.json" age
  [ "${every[$name]:-0}" -eq 0 ] && return 0
  [ -f "$file" ] || return 0
  age=$(($(date +%s) - $(stat -c %Y "$file")))
  [ "$age" -ge "${every[$name]}" ] || [ "$age" -lt 0 ]
}

assemble() {
  local name first=1 line
  {
    printf '{"scout":1,"at":"%s","parts":{' "$(now_iso)"
    for name in "${probes[@]}"; do
      [ -f "$out/parts/$name.json" ] || continue
      line=$(head -c 262144 "$out/parts/$name.json" | head -n 1)
      [ -n "$line" ] || continue
      [ "$first" = 1 ] || printf ','
      printf '"%s":%s' "$name" "$line"
      first=0
    done
    printf '}}\n'
  } | write_atomically "$out/scout.json"
}

only=""
if [ $# -eq 2 ] && [ "$1" = --only ]; then
  only=$2
  if [[ ! " ${probes[*]} " == *" $only "* ]]; then
    echo "Usage: home-hub-scout [--only <$(IFS='|'; echo "${probes[*]}")>]" >&2
    exit 1
  fi
elif [ $# -ne 0 ]; then
  echo "Usage: home-hub-scout [--only <$(IFS='|'; echo "${probes[*]}")>]" >&2
  exit 1
fi

if [ ! -f "$env_file" ] || [ ! -r "$env_file" ]; then
  echo "Couldn't read $env_file, which says whether to ping and whether there's a lockdown to ask about, so the scout did nothing."
  exit 0
fi

locked_down() {
  local key reply
  [ "$(setting LOCKDOWN)" = on ] || return 1
  key=$(setting API_TOKEN)
  [ -n "$key" ] || return 0
  reply=$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS --max-time 5 -H @- -H "Host: api.home" "http://localhost/lockdown" 2> /dev/null) || return 0
  [[ "$reply" == *'"locked":false'* ]] && return 1
  return 0
}

if locked_down; then
  echo "The hub is locked down, or couldn't say it isn't, so the scout did nothing."
  exit 0
fi

if [ ! -d "$out" ] || [ -L "$out" ]; then
  echo "$out isn't a folder. Make it with: sudo install -d -o \"\$USER\" -g \"\$USER\" -m 700 $out" >&2
  exit 1
fi
umask 077
mkdir -p "$out/parts" || exit 1

exec 9> "$out/.lock"
if ! flock -n 9; then
  echo "Another scout run is still going, so this one did nothing."
  exit 0
fi

find_home
ran=0
for name in "${probes[@]}"; do
  if ! "wanted_$name"; then
    rm -f "$out/parts/$name.json"
    continue
  fi
  if [ -n "$only" ]; then
    [ "$name" = "$only" ] || continue
  elif ! due "$name"; then
    continue
  fi
  run_probe "$name"
  ran=$((ran + 1))
done

if ! assemble; then
  echo "The scout couldn't write $out/scout.json." >&2
  exit 1
fi
neighbours=0
if [ -f "$out/parts/neigh.json" ]; then neighbours=$(grep -o '"mac":' "$out/parts/neigh.json" | wc -l); fi
heard=0
for name in mdns ssdp; do
  if [ -f "$out/parts/$name.json" ]; then heard=$((heard + $(grep -o '"ip":' "$out/parts/$name.json" | wc -l))); fi
done
echo "Scout: $ran probes run, $neighbours neighbours seen, $heard answers kept from the explorer."
