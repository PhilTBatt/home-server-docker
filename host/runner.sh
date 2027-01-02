#!/bin/bash

set -u

hub="${HOME_HUB_DIR:-$HOME/docker}"
requests="$hub/chores/requests"
sessions="$hub/host/hub-sessions.conf"
results="$hub/chores/results"
kept_results=20
newest_only="memory-use disk-use"
output_lines=40
output_bytes=4000
stale_seconds=120
watched_images="adguard=adguard/adguardhome homepage=ghcr.io/gethomepage/homepage jellyfin=jellyfin/jellyfin qbittorrent=lscr.io/linuxserver/qbittorrent prowlarr=lscr.io/linuxserver/prowlarr sonarr=lscr.io/linuxserver/sonarr radarr=lscr.io/linuxserver/radarr byparr=ghcr.io/thephaseless/byparr seerr=ghcr.io/seerr-team/seerr"
restart_services="homepage kuma jellyfin qbittorrent prowlarr sonarr radarr byparr seerr beszel beszel-agent"
restart_settle="${HOME_HUB_RESTART_SETTLE:-20}"
bt_root="${HOME_HUB_BLUETOOTH_ROOT:-}"
bt_search="${HOME_HUB_BLUETOOTH_SEARCH:-60}"
bt_pause="${HOME_HUB_BLUETOOTH_PAUSE:-1}"
bt_limit="${HOME_HUB_BLUETOOTH_LIMIT:-}"
bt_ends=0
bt_last=0
bt_hangs=0
bt_list=""
bt_said=""
bt_scan=""
bt_agent=""
bt_name=""
bt_pad=""
bt_found=0
bt_others=0
bt_again=false
bt_on=false
bt_stuck=no
bt_held=""
bt_chosen=""
bt_scans=0
bt_shut=no
switches="DAILY_SUMMARY DEALS TRAIN_ALERTS CHORES SESSIONS TALK PROJECTOR MORNING SWITCHES"
apply_both="MORNING TRAIN_ALERTS WATCHERS_TRAINS JARVIS_LIGHT WALL_LOW_POWER WALL_CITY_STANDBY WALL_ROOM_TWIN PARTY_LIGHTS WLED DAILY_SUMMARY DEALS BENCH_CAMERA RAIL_RADAR TRAINS_HOME TRAINS_CHANGE_WATCH"
apply_off_only="REMINDERS_LATER GOOGLE_CALENDAR GMAIL RECAP_SUNDAY DIARY FORECAST_HERE TALK PATTERNS EXPLAIN TEACH HOUSE_SOUNDS GADGETS_TALK_BUTTON WALL_VOICE WALL_CAST_TALK MUSIC_BARS WALL_PROJECTS_BRAIN GUEST_WIFI MISSION LIBRARY_PLAY LIBRARY_PHONE LIBRARY_YOUTUBE LIBRARY_YOUTUBE_SUBS XBOX GAMES_FRIENDS FOOTBALL PARTY DEVICES_PING ROOM_TWIN PROJECTOR PROJECTOR_OPEN_HUB NOTIFY_BATCH UPDATE_WATCH NIGHTLY_TESTS MCP_CANVAS CANVAS_PICTURES CANVAS_PAGES CANVAS_JARVIS_PAGES SESSIONS GITHUB PROJECTS_BRAIN PARTS_DEALS FAULT_REPORTS DELIVERIES DAY_MAP DAY_MAP_MUSIC TRAMS TRAM_TIMETABLE TRAIN_EXPLORER TRAIN_SHARE PLANES WALL_DAY_MAP LOCATION WHO_HOME MCP_PLACES LOCATION_HOME"
use_apps="adguard=adguard homepage=homepage kuma=kuma caddy=caddy qbittorrent=media-stack/config/qbittorrent prowlarr=media-stack/config/prowlarr sonarr=media-stack/config/sonarr radarr=media-stack/config/radarr seerr=media-stack/config/seerr beszel=beszel whisper=whisper piper=piper ears=ears jarvis=jarvis jellyfin=jellyfin"
use_stats_most=20
use_docker_most=40
use_media_most=40
use_folder_most=30
use_all_most=100
phone_patches="$hub/host/phone-patches.py"
apply_most=20
apply_bytes=1024
apply_changes=()
apply_why=""

say() {
  echo "home-hub-runner: $*"
}

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

lock_state() {
  local key reply
  [ "$(setting LOCKDOWN "$hub/api/.env")" = on ] || { echo open; return; }
  key=$(setting API_TOKEN "$hub/api/.env")
  [ -n "$key" ] || { echo unsure; return; }
  reply=$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS --max-time 5 -H @- -H "Host: api.home" "http://localhost/lockdown" 2> /dev/null) || { echo unsure; return; }
  case "$reply" in
    *'"locked":false'*) echo open ;;
    *'"locked":true'*) echo locked ;;
    *) echo unsure ;;
  esac
}

hold_waiting() {
  local entry name held=0
  shopt -s nullglob
  for entry in "$requests"/*.job; do
    name="${entry##*/}"
    if [[ "$name" =~ ^[0-9a-f]{16}\.job$ ]] && [ -f "$entry" ] && [ ! -L "$entry" ] && mv -T -- "$entry" "$requests/.held-${name%.job}" 2> /dev/null; then held=$((held + 1)); fi
  done
  echo "$held"
}

now() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

limit_for() {
  if [[ "$1" =~ ^session-(start|stop)-[a-z0-9-]{1,20}$ ]]; then
    echo 30
    return
  fi
  if [[ "$1" =~ ^switch-(on|off)-[a-z-]{2,30}$ ]]; then
    echo 300
    return
  fi
  if [[ "$1" =~ ^update-[a-z0-9-]{2,30}$ ]]; then
    echo 1200
    return
  fi
  if [[ "$1" =~ ^restart-[a-z0-9-]{2,30}$ ]]; then
    echo 240
    return
  fi
  if [[ "$1" =~ ^bluetooth-forget-[0-9a-f]{12}$ ]]; then
    echo 90
    return
  fi
  case "$1" in
    runner-can) echo 30 ;;
    memory-use) echo 30 ;;
    disk-use) echo 120 ;;
    bluetooth-look) echo 90 ;;
    bluetooth-on) echo 90 ;;
    bluetooth-pair) echo 300 ;;
    image-digests) echo 120 ;;
    rebuild-api) echo 900 ;;
    run-tests) echo 2400 ;;
    pull-images) echo 1200 ;;
    explain) echo 300 ;;
    switches-apply) echo 300 ;;
    patches-offer) echo 120 ;;
    patches-proof | patches-undo | patches-no) echo 60 ;;
    *) echo 0 ;;
  esac
}

session_line() {
  local wanted="$1" name tmux folder extra
  [ -f "$sessions" ] && [ ! -L "$sessions" ] || return 1
  while read -r name tmux folder extra; do
    [ "$name" = "$wanted" ] || continue
    [[ "$tmux" =~ ^[A-Za-z0-9_-]{1,30}$ ]] || return 1
    [[ "$folder" =~ ^/[A-Za-z0-9._/-]+$ ]] || return 1
    [[ "$folder" != *..* ]] && [[ "$folder" == "$HOME"/* ]] && [ -d "$folder" ] && [ -z "$extra" ] || return 1
    echo "$tmux $folder"
    return 0
  done < <(head -n 10 -- "$sessions")
  return 1
}

session_job() {
  local action="$1" name="$2" line tmux folder claude
  line=$(session_line "$name") || { echo "that session isn't in host/hub-sessions.conf"; return 65; }
  tmux="${line%% *}"
  folder="${line#* }"
  if [ "$action" = start ]; then
    if tmux -L home-hub has-session -t "=$tmux" 2> /dev/null; then
      echo "the tmux session for $name is already running"
      return 0
    fi
    claude=$(PATH="$HOME/.local/bin:$PATH" command -v claude) || { echo "claude isn't installed for this user"; return 66; }
    timeout --kill-after=5 30 tmux -L home-hub new-session -d -s "$tmux" -c "$folder" "$claude" 9>&- && echo "started the tmux session for $name"
    return
  fi
  if ! tmux -L home-hub has-session -t "=$tmux" 2> /dev/null; then
    echo "the tmux session for $name isn't running"
    return 0
  fi
  timeout --kill-after=5 30 tmux -L home-hub kill-session -t "=$tmux" && echo "stopped the tmux session for $name"
}

lines_for() {
  LC_ALL=C grep -a -c -E "^[^A-Za-z0-9_#=:.-]*(export[^A-Za-z0-9_#=:.-]+)?$1[^A-Za-z0-9_#=:.-]*([=:]|\$)" api/.env
}

said_once() {
  [ "$(LC_ALL=C grep -c -x "$1=$2" api/.env)" = 1 ] && [ "$(lines_for "$1")" = 1 ]
}

switch_key() {
  local key
  key=$(printf '%s' "$1" | tr 'a-z-' 'A-Z_')
  [[ " $switches " == *" $key "* ]] || return 1
  printf '%s' "$key"
}

set_switch() {
  local key="$1" value="$2" part
  part=$(mktemp api/.env.switch.XXXXXX) || return 1
  if sed -E "s/^${key}=(on|off)\$/${key}=${value}/" api/.env > "$part" && chmod --reference=api/.env "$part" && mv -f "$part" api/.env; then
    return 0
  fi
  rm -f "$part"
  return 1
}

switch_job() {
  local value="$1" key was lines any
  key=$(switch_key "$2") || { echo "that isn't one of the hub's switches"; return 65; }
  rm -f api/.env.switch.*
  if [ ! -f api/.env ] || [ -L api/.env ]; then
    echo "api/.env isn't a plain file, so nothing was changed"
    return 66
  fi
  if ! said_once CHORES on || ! said_once SWITCHES on; then
    echo "api/.env doesn't say CHORES=on and SWITCHES=on, so switch chores are off and nothing was changed"
    return 71
  fi
  lines=$(grep -c -E "^${key}=(on|off)\$" api/.env)
  any=$(lines_for "$key")
  if [ "$lines" != 1 ] || [ "$any" != 1 ]; then
    echo "api/.env doesn't have exactly one ${key}=on or ${key}=off line, so nothing was changed"
    return 67
  fi
  was=$(sed -n -E "s/^${key}=(on|off)\$/\1/p" api/.env)
  if [ "$was" = "$value" ]; then
    echo "${key} is already ${value}, so nothing was changed"
    return 0
  fi
  if ! set_switch "$key" "$value"; then
    echo "couldn't write api/.env, so ${key} is still ${was}"
    return 68
  fi
  echo "set ${key}=${value} in api/.env, restarting the API"
  if timeout --kill-after=15 120 docker compose --ansi never up -d --no-deps --force-recreate --wait api; then
    echo "the API is back with ${key}=${value}"
    return 0
  fi
  set_switch "$key" "$was" || { echo "the API didn't come back with ${key}=${value}, and api/.env couldn't be put back: set ${key}=${was} by hand"; return 69; }
  echo "the API didn't come back with ${key}=${value}, so it was put back to ${key}=${was}"
  timeout --kill-after=15 120 docker compose --ansi never up -d --no-deps --force-recreate --wait api
  return 70
}

apply_read() {
  local copy status=1
  apply_changes=()
  apply_why="the list of changes couldn't be read"
  copy=$(mktemp "$results/.apply-XXXXXX") || return 1
  if head -c $((apply_bytes + 1)) -- "$1" > "$copy"; then
    if [ "$(stat -c %s -- "$copy")" -gt "$apply_bytes" ]; then
      apply_why="the list of changes was too long"
    else
      apply_parse "$copy"
      status=$?
    fi
  fi
  rm -f -- "$copy"
  return "$status"
}

apply_parse() {
  local LC_ALL=C held="$1" line key value seen=" " at=0
  if [ "$(LC_ALL=C tr -d 'A-Za-z0-9_=\n-' < "$held" | wc -c)" != 0 ]; then
    apply_why="the list of changes had a character that isn't a letter, a digit, _, = or -"
    return 1
  fi
  if [ "$(tail -c 1 -- "$held" | od -An -tx1 | tr -d ' \n')" != 0a ]; then
    apply_why="the list of changes didn't end with a whole line"
    return 1
  fi
  while IFS= read -r line; do
    at=$((at + 1))
    if [ "$at" = 1 ]; then
      [ "$line" = switches-apply ] || return 1
      continue
    fi
    if [ "$at" -gt $((apply_most + 1)) ]; then
      apply_why="the list had more than $apply_most changes"
      return 1
    fi
    if ! [[ "$line" =~ ^([A-Z][A-Z0-9_]{1,40})=(on|off)$ ]]; then
      apply_why="line $at of the list isn't NAME=on or NAME=off"
      return 1
    fi
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    if [[ " $apply_off_only " == *" $key "* ]]; then
      if [ "$value" = on ]; then
        apply_why="$key can only be switched off from the phone"
        return 1
      fi
    elif [[ " $apply_both " != *" $key "* ]]; then
      apply_why="line $at of the list names something the phone can't change"
      return 1
    fi
    if [[ "$seen" == *" $key "* ]]; then
      apply_why="$key is in the list twice"
      return 1
    fi
    seen+="$key "
    apply_changes+=("$key=$value")
  done < "$held"
  if [ "${#apply_changes[@]}" = 0 ]; then
    apply_why="the list had no changes in it"
    return 1
  fi
}

apply_job() {
  local pair key value exact any was keep part sum names="" filter="" already="" changed="" added=0
  local edits=() adds=()
  export LC_ALL=C
  rm -f api/.env.switch.*
  if [ ! -f api/.env ] || [ -L api/.env ]; then
    echo "api/.env isn't a plain file, so nothing was changed"
    return 66
  fi
  if [ "$(ls -A api | grep -c '^\.env\.kept\.')" != 0 ]; then
    echo "a copy of api/.env from a run that didn't finish is beside it (its name starts .env.kept.), so nothing was changed: check api/.env is as you want it, then delete the copy"
    return 68
  fi
  if grep -a -q -E "^[^#=\"']*=[^!-~]*(\"([^\"]|\\\\\")*|'([^']|\\\\')*)\$" api/.env; then
    echo "api/.env has a line that opens a quote and doesn't close it, so the runner can't tell which lines count and nothing was changed"
    return 67
  fi
  for key in CHORES SWITCHES SETTINGS_FLIP; do
    if ! said_once "$key" on; then
      echo "api/.env doesn't say CHORES=on, SWITCHES=on and SETTINGS_FLIP=on, each exactly once, so changing switches from the phone is off and nothing was changed"
      return 71
    fi
  done
  for pair in "${apply_changes[@]}"; do
    key="${pair%%=*}"
    value="${pair#*=}"
    if ! [[ "$key" =~ ^[A-Z][A-Z0-9_]{1,40}$ ]] || { [ "$value" != on ] && [ "$value" != off ]; }; then
      echo "the list of changes wasn't one the runner takes, so nothing was changed"
      return 65
    fi
    filter+="${filter:+|}$key"
    exact=$(grep -c -E "^$key=(on|off)\$" api/.env)
    any=$(lines_for "$key")
    if [ "$any" = 0 ]; then
      adds+=("$key=$value")
      changed+=" $key=$value"
      added=$((added + 1))
      continue
    fi
    if [ "$exact" != 1 ] || [ "$any" != 1 ]; then
      echo "api/.env has a $key line that isn't exactly $key=on or $key=off, or has it twice, so nothing was changed"
      return 67
    fi
    was=$(sed -n -E "s/^$key=(on|off)\$/\1/p" api/.env)
    if [ "$was" = "$value" ]; then
      already+=" $key"
      continue
    fi
    edits+=(-e "s/^$key=(on|off)\$/$key=$value/")
    changed+=" $key=$value"
  done
  if [ -n "$already" ]; then echo "already that way in api/.env:$already"; fi
  if [ -z "$changed" ]; then
    echo "every one was already that way, so nothing was changed"
    return 0
  fi
  keep=$(mktemp api/.env.kept.XXXXXX) || { echo "couldn't keep a copy of api/.env, so nothing was changed"; return 68; }
  part=$(mktemp api/.env.switch.XXXXXX) || { rm -f "$keep"; echo "couldn't write beside api/.env, so nothing was changed"; return 68; }
  if ! cat api/.env > "$keep" || ! { if [ "${#edits[@]}" -gt 0 ]; then sed -E "${edits[@]}" api/.env; else cat api/.env; fi; } > "$part"; then
    rm -f "$keep" "$part"
    echo "couldn't copy api/.env, so nothing was changed"
    return 68
  fi
  if [ "${#adds[@]}" -gt 0 ]; then
    if [ -s "$part" ] && [ "$(tail -c 1 -- "$part" | od -An -tx1 | tr -d ' \n')" != 0a ]; then printf '\n' >> "$part"; fi
    printf '%s\n' "${adds[@]}" >> "$part"
  fi
  if ! cmp -s <(grep -a -v -E "^($filter)=(on|off)\$" "$keep") <(grep -a -v -E "^($filter)=(on|off)\$" "$part"); then
    rm -f "$keep" "$part"
    echo "the new api/.env would have differed in more than the lines asked for, so nothing was changed"
    return 68
  fi
  for pair in "${apply_changes[@]}"; do
    if [ "$(grep -c -x "$pair" "$part")" != 1 ]; then
      rm -f "$keep" "$part"
      echo "the new api/.env wouldn't have had each line exactly once, so nothing was changed"
      return 68
    fi
  done
  if ! cmp -s api/.env "$keep"; then
    rm -f "$keep" "$part"
    echo "api/.env was changed by something else while the list was being worked out, so nothing was changed: ask again"
    return 68
  fi
  if ! chmod --reference=api/.env "$part" || ! mv -f "$part" api/.env; then
    rm -f "$keep" "$part"
    echo "couldn't write api/.env, so nothing was changed"
    return 68
  fi
  sum=$(sha256sum < api/.env)
  echo "set$changed in api/.env ($added of them as new lines), restarting the API"
  if timeout --kill-after=15 120 docker compose --ansi never up -d --no-deps --force-recreate --wait api; then
    rm -f "$keep"
    echo "the API is back with every change"
    return 0
  fi
  if [ "$(sha256sum < api/.env)" != "$sum" ]; then
    echo "the API didn't come back, and api/.env was changed by something else while it was restarting, so it wasn't put back: the file as it was before the list is kept beside it as ${keep#api/}"
    return 69
  fi
  if ! chmod --reference=api/.env "$keep" || ! mv -f "$keep" api/.env; then
    echo "the API didn't come back, and api/.env couldn't be put back: the file as it was is kept beside it as ${keep#api/}, to put back by hand"
    return 69
  fi
  echo "the API didn't come back, so api/.env was put back as it was, every line"
  timeout --kill-after=15 120 docker compose --ansi never up -d --no-deps --force-recreate --wait api
  return 70
}

watched_service() {
  local pair
  for pair in $watched_images; do
    if [ "${pair%%=*}" = "$1" ]; then
      printf '%s' "${pair%%=*}"
      return 0
    fi
  done
  return 1
}

watched_repo() {
  local pair
  for pair in $watched_images; do
    if [ "${pair%%=*}" = "$1" ]; then
      printf '%s' "${pair#*=}"
      return 0
    fi
  done
  return 1
}

image_gate() {
  if [ ! -f api/.env ] || [ -L api/.env ]; then
    echo "api/.env isn't a plain file, so the update watch is off and nothing was done"
    return 66
  fi
  if ! said_once CHORES on || ! said_once UPDATE_WATCH on; then
    echo "api/.env doesn't say CHORES=on and UPDATE_WATCH=on, so the update watch is off and nothing was done"
    return 71
  fi
  if ! compose_says_on; then
    echo "docker compose doesn't give the API exactly CHORES=on and UPDATE_WATCH=on, so the update watch is off and nothing was done"
    return 71
  fi
}

compose_says_on() {
  local statuses
  timeout --kill-after=5 60 docker compose --ansi never config --format json api 2> /dev/null | python3 -I -c 'import json, sys
try:
    e = json.load(sys.stdin)["services"]["api"]["environment"]
    ok = type(e) is dict and e.get("CHORES") == "on" and e.get("UPDATE_WATCH") == "on"
except Exception:
    ok = False
sys.exit(0 if ok else 1)' > /dev/null 2>&1
  statuses="${PIPESTATUS[*]}"
  [ "$statuses" = "0 0" ]
}

pinned_services() {
  (
    set -o pipefail
    timeout --kill-after=5 60 docker compose --ansi never config --format json 2> /dev/null | python3 -I -c 'import json, sys
try:
    s = json.load(sys.stdin)["services"]
    names = [pair.split("=", 1)[0] for pair in sys.argv[1].split()]
    print(" ".join(n for n in names if type(s.get(n)) is dict and type(s[n].get("image")) is str and "@sha256:" in s[n]["image"]))
except Exception:
    sys.exit(1)' "$watched_images" 2> /dev/null
  )
}

running_digest() {
  local service="$1" repo id image line
  repo=$(watched_repo "$service") || return 1
  id=$(timeout --kill-after=5 30 docker compose --ansi never ps -q "$service" 2> /dev/null | head -n 1)
  [[ "$id" =~ ^[0-9a-f]{12,64}$ ]] || return 1
  image=$(timeout --kill-after=5 30 docker inspect --format '{{.Image}}' "$id" 2> /dev/null)
  [[ "$image" =~ ^sha256:[0-9a-f]{64}$ ]] || return 1
  while read -r line; do
    if [ "${line%@*}" = "$repo" ] && [[ "${line#*@}" =~ ^sha256:[0-9a-f]{64}$ ]]; then
      printf '%s' "${line#*@}"
      return 0
    fi
  done < <(timeout --kill-after=5 30 docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image" 2> /dev/null | head -n 20)
  return 1
}

image_digests() {
  local pair service digest body="" known=0 pinned list=""
  pinned=$(pinned_services) || { echo "couldn't read the services' images from docker compose config, so no digests were written"; return 74; }
  for service in $pinned; do
    watched_service "$service" > /dev/null && list+="\"$service\","
  done
  for pair in $watched_images; do
    service="${pair%%=*}"
    if digest=$(running_digest "$service"); then
      body+="\"$service\":\"$digest\","
      known=$((known + 1))
    else
      body+="\"$service\":null,"
    fi
  done
  printf '{"checkedAt":"%s","running":{%s},"pinned":[%s]}\n' "$(now)" "${body%,}" "${list%,}" > "$results/.image-digests.json.tmp" && mv -f "$results/.image-digests.json.tmp" "$results/image-digests.json" || { echo "couldn't write the running digests"; return 72; }
  echo "wrote the running digests: $known of $(wc -w <<< "$watched_images") known, $(wc -w <<< "$pinned") pinned by digest"
}

digests_job() {
  image_gate || return
  image_digests
}

update_job() {
  local service status pinned
  service=$(watched_service "$1") || { echo "that container isn't on the update watch's list"; return 65; }
  image_gate || return
  pinned=$(pinned_services) || { echo "couldn't read the services' images from docker compose config, so $service wasn't touched"; return 74; }
  if [[ " $pinned " == *" $service "* ]]; then
    echo "$service's image is pinned by digest (its image: line has @sha256:), so nothing was pulled and $service wasn't touched"
    echo "to update it, move its pin by hand, as README's \"Pinned images\" says"
    image_digests
    return 75
  fi
  echo "pulling the newest image for $service"
  if ! timeout --kill-after=30 900 docker compose --ansi never pull "$service"; then
    echo "the pull failed, so $service wasn't touched"
    image_digests
    return 73
  fi
  echo "recreating $service with it"
  timeout --kill-after=30 240 docker compose --ansi never up -d --no-deps --wait "$service"
  status=$?
  if [ "$status" = 0 ]; then echo "$service is back up"; else echo "$service didn't come back up (exit $status): see docker compose ps"; fi
  image_digests
  return "$status"
}

patches_job() {
  [ -f "$phone_patches" ] && [ ! -L "$phone_patches" ] || { echo "this version of the hub can't put patches in from the phone"; return 66; }
  HOME_HUB_DIR="$hub" python3 -I -B "$phone_patches" "$@" 9>&-
}

restart_service() {
  local service
  for service in $restart_services; do
    if [ "$service" = "$1" ]; then
      printf '%s' "$service"
      return 0
    fi
  done
  return 1
}

restart_job() {
  local service status
  service=$(restart_service "$1") || { echo "that app isn't on the runner's list of ones it restarts"; return 65; }
  echo "restarting $service"
  timeout --kill-after=30 180 docker compose --ansi never restart "$service"
  status=$?
  if [ "$status" != 0 ]; then
    echo "the restart of $service failed (exit $status): see docker compose ps"
    return "$status"
  fi
  sleep "$restart_settle"
  if [ -z "$(timeout --kill-after=5 15 docker compose --ansi never ps --status running -q "$service" 2> /dev/null)" ]; then
    echo "$service was restarted but isn't running: see docker compose ps and its logs"
    return 76
  fi
  echo "$service is running again"
}

bt_begin() {
  local most="${bt_limit:-$limit}" spare=50
  if [ $((most / 2)) -lt "$spare" ]; then spare=$((most / 2)); fi
  bt_ends=$((SECONDS + most - spare))
  bt_last=$((SECONDS + most - spare / 4))
}

bt() {
  local most="$1" left=$((bt_ends - SECONDS)) raw status
  shift
  bt_said=""
  if [ "$left" -lt 1 ]; then
    bt_hangs=$((bt_hangs + 1))
    return 124
  fi
  if [ "$most" -gt "$left" ]; then most=$left; fi
  raw=$(timeout --kill-after=2 "$most" bluetoothctl "$@" < /dev/null 2>&1 9>&-)
  status=$?
  if [ "$status" = 124 ] || [ "$status" = 137 ]; then bt_hangs=$((bt_hangs + 1)); else bt_hangs=0; fi
  bt_said=$(LC_ALL=C sed -e 's/\x1b\[[0-9;?]*[A-Za-z]//g' -e 's/[\x01\x02\r]//g' <<< "$raw")
  return "$status"
}

bt_field() {
  local line got=""
  while IFS= read -r line; do
    if [[ "$line" == $'\t'"$1: "* ]]; then got="${line#*: }"; fi
  done <<< "$bt_said"
  printf '%s' "$got"
}

bt_devices() {
  bt 10 devices "$@"
  bt_list=$(LC_ALL=C sed -n -E 's/^Device (([0-9A-F]{2}:){5}[0-9A-F]{2})( .*)?$/\1/p' <<< "$bt_said" | LC_ALL=C sort -u | head -n 300)
}

bt_one_line_name() {
  local line named=no aliases=0
  while IFS= read -r line; do
    if [ "$named" = yes ] && [[ "$line" != $'\tAlias: '* ]]; then return 1; fi
    named=no
    if [[ "$line" == $'\tName: '* ]]; then named=yes; fi
    if [[ "$line" == $'\tAlias: '* ]]; then aliases=$((aliases + 1)); fi
  done <<< "$bt_said"
  [ "$aliases" -le 1 ]
}

bt_is_pad() {
  local icon class look sure=2
  bt_one_line_name || return 1
  icon=$(bt_field Icon)
  if [ -n "$icon" ]; then
    [ "$icon" = input-gaming ] || return 1
    sure=0
  fi
  if [[ "$(bt_field Class)" =~ ^0x([0-9a-fA-F]{1,8}) ]]; then
    class=$((16#${BASH_REMATCH[1]}))
    if [ "$class" -ne 0 ]; then
      [ $((class & 0x1fc0)) -eq $((0x0500)) ] && { [ $(((class & 0x3c) >> 2)) -eq 1 ] || [ $(((class & 0x3c) >> 2)) -eq 2 ]; } || return 1
      sure=0
    fi
  fi
  if [[ "$(bt_field Appearance)" =~ ^0x([0-9a-fA-F]{1,4}) ]]; then
    look=$((16#${BASH_REMATCH[1]}))
    if [ "$look" -ne 0 ]; then
      [ "$look" -eq $((0x03c3)) ] || [ "$look" -eq $((0x03c4)) ] || return 1
      sure=0
    fi
  fi
  return "$sure"
}

bt_strength() {
  if [[ "$(bt_field RSSI)" =~ (-?[0-9]{1,4})\)?$ ]]; then printf '%s' "${BASH_REMATCH[1]}"; fi
}

bt_called() {
  local name
  name=$(bt_field Name | LC_ALL=C tr -cd "A-Za-z0-9 ._()+&'-" | sed -E 's/ +/ /g; s/^ //' | head -c 40)
  if [[ "$name" =~ ([0-9A-Fa-f]{2}[-._\ ]?){5}[0-9A-Fa-f]{2} ]]; then name=""; fi
  printf '%s' "${name:-A controller with no name}"
}

bt_id() {
  local file="$HOME/.local/state/home-hub/bluetooth/key" key
  key=$(head -c 65 -- "$file" 2> /dev/null)
  if ! [[ "$key" =~ ^[0-9a-f]{64}$ ]]; then
    key=$(head -c 32 /dev/urandom | od -An -v -tx1 | tr -d ' \n')
    ( umask 077 && mkdir -p -- "${file%/*}" && printf '%s\n' "$key" > "$file.tmp" && mv -f -- "$file.tmp" "$file" ) || return 1
  fi
  printf '%s %s' "$key" "$1" | sha256sum | cut -c 1-12
}

bt_write() {
  ( umask 077 && rm -f -- "$results/.$1.tmp" && printf '%s\n' "$2" > "$results/.$1.tmp" ) && mv -f -- "$results/.$1.tmp" "$results/$1"
}

bt_tell() {
  local said=null name=null pad=null
  [ -z "${2:-}" ] || said="\"$2\""
  [ -z "$bt_name" ] || name="\"$bt_name\""
  [ -z "$bt_pad" ] || pad="\"$bt_pad\""
  bt_write bluetooth-step.json "{\"id\":\"$id\",\"step\":\"$1\",\"said\":$said,\"name\":$name,\"pad\":$pad,\"found\":$bt_found,\"others\":$bt_others,\"again\":$bt_again}"
}

bt_lines() {
  local conf="$bt_root/etc/bluetooth/main.conf"
  [ -r "$conf" ] || return 0
  LC_ALL=C awk '
    /^[ \t]*\[/ { here = ($0 ~ /^[ \t]*\[General\][ \t\r]*$/); next }
    here && /^[ \t]*(Privacy|JustWorksRepairing)[ \t]*=/ {
      key = $0; sub(/^[ \t]*/, "", key); sub(/[ \t]*=.*$/, "", key)
      value = $0; sub(/^[^=]*=[ \t]*/, "", value); sub(/[ \t\r]*$/, "", value)
      got[key] = value
    }
    END { exit !(got["Privacy"] == "device" && (got["JustWorksRepairing"] == "confirm" || got["JustWorksRepairing"] == "always")) }' "$conf"
}

bt_refused() {
  local said
  said=$(LC_ALL=C timeout --kill-after=2 6 busctl --system --timeout=4 call org.bluez / org.freedesktop.DBus.ObjectManager GetManagedObjects 2>&1 > /dev/null < /dev/null 9>&-)
  [[ "$said" == *"ccess denied"* || "$said" == *AccessDenied* || "$said" == *"Rejected send message"* ]]
}

bluetooth_look() {
  local one kind there=no soft=no hard=no slow=no on=false address pads="" list="" count=0 needs=()
  for one in "$bt_root"/sys/class/rfkill/*; do
    kind=$(cat "$one/type" 2> /dev/null)
    [ "$kind" = bluetooth ] || continue
    there=yes
    if [ "$(cat "$one/soft" 2> /dev/null)" = 1 ]; then soft=yes; fi
    if [ "$(cat "$one/hard" 2> /dev/null)" = 1 ]; then hard=yes; fi
  done
  for one in "$bt_root"/sys/class/bluetooth/hci*; do if [ -e "$one" ]; then there=yes; fi; done
  if [ "$there" = no ]; then needs+=(hardware); fi
  if [ "$hard" = yes ]; then needs+=(hard); fi
  if [ "$soft" = yes ]; then needs+=(switch); fi
  if ! command -v bluetoothctl > /dev/null; then
    needs+=(bluez)
  elif [ "$there" = yes ] && ! timeout --kill-after=2 5 systemctl is-active --quiet bluetooth.service 2> /dev/null; then
    needs+=(service)
  elif [ "$there" = yes ]; then
    if bt 8 show; then
      if [ "$(bt_field Powered)" = yes ]; then on=true; fi
      bt_devices Paired
      [ "$bt_hangs" = 0 ] || slow=yes
      for address in $bt_list; do
        bt 8 info "$address"
        [ "$bt_hangs" = 0 ] || slow=yes
        [ "$bt_hangs" = 0 ] && bt_is_pad && [ "$count" -lt 16 ] || continue
        count=$((count + 1))
        if [ "$(bt_field Connected)" = yes ]; then kind=true; else kind=false; fi
        pads+="{\"id\":\"$(bt_id "$address")\",\"name\":\"$(bt_called)\",\"connected\":$kind},"
      done
      if [ "$slow" = yes ]; then needs+=(quiet); fi
    elif [ "$soft" = no ] && [ "$hard" = no ]; then
      if bt_refused; then needs+=(refused); else needs+=(quiet); fi
    fi
  fi
  if ! bt_lines; then needs+=(lines); fi
  for one in "${needs[@]}"; do list+="\"$one\","; done
  bt_on="$on"
  bt_stuck=no
  for one in "${needs[@]}"; do if [ "$one" != lines ]; then bt_stuck=yes; fi; done
  bt_write bluetooth.json "{\"at\":\"$(now)\",\"on\":$on,\"needs\":[${list%,}],\"pads\":[${pads%,}]}" || { echo "couldn't write what the server's Bluetooth says"; return 72; }
  echo "looked at the server's Bluetooth: on $on, $count controller(s) paired, ${#needs[@]} thing(s) to set up"
}

bluetooth_on() {
  bluetooth_look || return
  if [ "$bt_stuck" = yes ]; then
    bt_tell ended needs
    echo "Bluetooth can't be turned on until what's missing is set up"
    return 77
  fi
  if [ "$bt_on" = false ]; then
    bt 15 power on
    bluetooth_look || return
  fi
  if [ "$bt_stuck" = yes ]; then
    bt_tell ended needs
    echo "the server's Bluetooth stopped answering while it was being turned on"
    return 77
  fi
  if [ "$bt_on" = true ]; then
    bt_tell ended on
    echo "Bluetooth is on"
    return 0
  fi
  bt_tell ended off
  echo "Bluetooth didn't turn on"
  return 77
}

bt_quiet() {
  local one
  for one in "$bt_scan" "$bt_agent"; do
    if [ -n "$one" ]; then kill "$one" 2> /dev/null; wait "$one" 2> /dev/null; fi
  done
  bt_scan=""
  bt_agent=""
  if [ "$bt_shut" = yes ]; then bt 8 pairable off; fi
  bt_shut=no
}

bt_finish() {
  bt_ends=$bt_last
  bt_quiet
  bluetooth_look > /dev/null
  bt_tell ended "$1"
  echo "$2"
}

bt_hold() {
  local most="$1"
  shift
  timeout --kill-after=2 "$((most + 5))" bluetoothctl --timeout "$most" "$@" < /dev/null > /dev/null 2>&1 9>&- &
  bt_held=$!
  ( while [ -d "/proc/$$" ] && [ -d "/proc/$bt_held" ]; do sleep 1; done; [ -d "/proc/$$" ] || kill "$bt_held" ) < /dev/null > /dev/null 2>&1 9>&- &
}

bt_scanning() {
  if [ -n "$bt_scan" ] && kill -0 "$bt_scan" 2> /dev/null; then return 0; fi
  bt_scans=$((bt_scans + 1))
  [ "$bt_scans" -le 4 ] || return 1
  bt_hold $((bt_search + 90)) scan on
  bt_scan=$bt_held
}

bt_find() {
  local ends=$((SECONDS + bt_search)) settled=0 turn=0 address before best="" last="" most strength verdict
  local -A old=() known=() looks=() away=() pads=()
  if [ "$ends" -gt "$bt_ends" ]; then ends=$bt_ends; fi
  bt_devices
  for address in $bt_list; do old[$address]=yes; done
  while [ "$SECONDS" -lt "$ends" ]; do
    [ -d "/proc/$$" ] || return 90
    turn=$((turn + 1))
    if [ $((turn % 5)) = 0 ] && [ "$(lock_state)" = locked ]; then return 91; fi
    bt_scanning || return 92
    best=""
    most=-999
    before="$bt_found $bt_others"
    bt_devices
    for address in $bt_list; do
      [ "$SECONDS" -lt "$ends" ] || break
      [ "${known[$address]:-}" != other ] || continue
      if [ "${looks[$address]:-0}" -ge 6 ] && [ -z "${known[$address]:-}" ]; then continue; fi
      bt 8 info "$address" || continue
      strength=$(bt_strength)
      [ -n "$strength" ] || [ -z "${old[$address]:-}" ] || continue
      bt_is_pad
      verdict=$?
      if [ "$verdict" != 0 ]; then
        if [ -z "${looks[$address]:-}" ]; then bt_others=$((bt_others + 1)); fi
        looks[$address]=$((${looks[$address]:-0} + 1))
        if [ "$verdict" = 1 ]; then known[$address]=other; fi
        continue
      fi
      if [ -n "${looks[$address]:-}" ]; then
        bt_others=$((bt_others - 1))
        unset "looks[$address]"
      fi
      if [ "$(bt_field Paired)" = yes ]; then
        [ "$(bt_field Connected)" != yes ] || continue
        away[$address]=$((${away[$address]:-0} + 1))
        if [ "${away[$address]}" -ge 5 ] && [ "${#pads[@]}" = 0 ]; then
          bt_name=$(bt_called)
          bt_again=true
          bt 10 remove "$address"
          unset "away[$address]" "old[$address]"
        fi
        continue
      fi
      known[$address]=pad
      pads[$address]=yes
      bt_found=${#pads[@]}
      if [ -z "$best" ] || [ "${strength:--998}" -gt "$most" ]; then
        best=$address
        most=${strength:--998}
      fi
    done
    if [ "$before" != "$bt_found $bt_others" ]; then bt_tell looking; fi
    if [ -n "$best" ] || [ "$SECONDS" -lt "$ends" ]; then last=$best; fi
    if [ -n "$best" ]; then
      settled=$((settled + 1))
      if [ "$settled" -ge 3 ]; then
        bt_chosen=$best
        return 0
      fi
    fi
    sleep "$bt_pause"
  done
  if [ -n "$last" ]; then
    bt_chosen=$last
    return 0
  fi
  [ "$bt_hangs" = 0 ] || return 94
  return 93
}

bluetooth_pair() {
  local address status why="" tries=0
  bluetooth_look || return
  if [ "$bt_stuck" = no ] && [ "$bt_on" = false ]; then
    bt 15 power on
    bluetooth_look > /dev/null || return
  fi
  if [ "$bt_stuck" = yes ]; then
    bt_tell ended needs
    echo "a controller can't be paired until what's missing is set up"
    return 77
  fi
  if [ "$bt_on" = false ]; then
    bt_tell ended off
    echo "Bluetooth didn't turn on, so nothing was looked for"
    return 77
  fi
  trap bt_quiet EXIT
  trap 'exit 143' TERM INT HUP
  bt_tell looking
  bt_hold $((bt_search + 240)) agent on
  bt_agent=$bt_held
  for tries in 1 2 3 4 5; do
    bt 8 show
    [ "$(bt_field Pairable)" != yes ] || break
    sleep "$bt_pause"
  done
  tries=0
  if [ "$(bt_field Pairable)" = no ]; then
    bt_shut=yes
    bt 8 pairable on
  fi
  bt_find
  case $? in
    0) ;;
    90) exit 143 ;;
    91) bt_finish locked "the hub was locked down, so it stopped looking"; return 77 ;;
    92) bt_finish stopped "the server's Bluetooth kept stopping the search"; return 77 ;;
    94) bt_finish unanswered "the server's Bluetooth stopped answering while it looked"; return 77 ;;
    *)
      if [ "$bt_again" = true ]; then
        bt_finish forgotten "a controller that was already paired was forgotten to pair it afresh, and then wasn't seen again"
      else
        bt_finish nothing "no controller was found: $bt_others other thing(s) nearby"
      fi
      return 77
      ;;
  esac
  address=$bt_chosen
  bt_name=$(bt 8 info "$address"; bt_called)
  bt_pad=$(bt_id "$address")
  bt_tell pairing
  while [ "$tries" -lt 3 ]; do
    tries=$((tries + 1))
    [ -d "/proc/$$" ] || exit 143
    if [ "$(lock_state)" != open ]; then
      bt_finish locked "the hub is locked down, or couldn't say it isn't, so nothing was paired"
      return 77
    fi
    bt_scanning || { why=stopped; break; }
    if bt 8 info "$address" && bt_is_pad; then
      bt 40 pair "$address"
      status=$?
      if { [ "$status" = 0 ] && [[ "$bt_said" == *"Pairing successful"* ]]; } || [[ "$bt_said" == *org.bluez.Error.AlreadyExists* ]]; then
        why=""
        break
      fi
      if [[ "$bt_said" == *org.bluez.Error.Authentication* ]]; then why=refused; else why=gone; fi
    elif [ "$bt_hangs" != 0 ]; then
      why=unanswered
    else
      why=gone
    fi
    sleep "$bt_pause"
  done
  [ -d "/proc/$$" ] || exit 143
  if [ -n "$why" ]; then
    bt_finish "$why" "a controller was found but it didn't pair, in $tries tries"
    return 77
  fi
  bt 8 info "$address"
  if [ "$bt_hangs" != 0 ]; then
    bt 15 remove "$address"
    bt_finish unanswered "the server's Bluetooth stopped answering before what was paired could be checked"
    return 77
  fi
  if ! bt_is_pad; then
    bt 15 remove "$address"
    bt_name=""
    bt_pad=""
    bt_finish other "what was paired turned out not to be a game controller, so it was forgotten again"
    return 77
  fi
  if [ "$(bt_field Bonded)" = no ]; then
    bt 15 remove "$address"
    bt_finish loose "it paired but the server wasn't given a key to keep, so it was forgotten again"
    return 77
  fi
  if [ -n "$bt_scan" ]; then
    kill "$bt_scan" 2> /dev/null
    wait "$bt_scan" 2> /dev/null
    bt_scan=""
  fi
  bt_tell connecting
  bt 10 trust "$address"
  bt 25 connect "$address"
  for tries in 1 2 3 4 5 6 7 8; do
    bt 8 info "$address"
    [ "$(bt_field Connected)" != yes ] || break
    sleep "$bt_pause"
  done
  if [ "$(bt_field Connected)" = yes ]; then
    bt_finish paired "paired a controller, and it's connected"
  else
    bt_finish apart "paired a controller, but it isn't connected"
  fi
}

bluetooth_forget() {
  local address missed=no
  bt_devices Paired
  [ "$bt_hangs" = 0 ] || missed=yes
  for address in $bt_list; do
    bt 8 info "$address"
    [ "$bt_hangs" = 0 ] || missed=yes
    [ "$bt_hangs" = 0 ] && bt_is_pad || continue
    [ "$(bt_id "$address")" = "$1" ] || continue
    bt_name=$(bt_called)
    bt_pad=$1
    bt 15 remove "$address"
    bt 8 info "$address"
    if [ "$bt_hangs" != 0 ]; then
      missed=yes
      break
    fi
    if [ "$(bt_field Paired)" = yes ]; then
      bt_finish kept "the controller couldn't be forgotten"
      return 77
    fi
    bt_finish away "forgot a controller"
    return 0
  done
  if [ "$missed" = yes ]; then
    bt_finish unanswered "the server's Bluetooth stopped answering, so what became of it isn't known"
    return 77
  fi
  bt_finish unknown "no paired controller goes by that id"
  return 77
}

write_can() {
  local service list=""
  for service in $restart_services; do list+="\"$service\","; done
  ( umask 077 && rm -f -- "$results/.runner-can.json.tmp" && printf '{"at":"%s","restart":[%s]}\n' "$(now)" "${list%,}" > "$results/.runner-can.json.tmp" ) && mv -f "$results/.runner-can.json.tmp" "$results/runner-can.json"
}

write_use() {
  ( umask 077 && rm -f -- "$results/.$1.tmp" && printf '%s\n' "$2" > "$results/.$1.tmp" ) && mv -f -- "$results/.$1.tmp" "$results/$1"
}

memory_use() {
  local body status
  body=$(timeout --kill-after=2 25 python3 -I -c 'import datetime, json, re, subprocess, sys

def stop(why):
    print(why, file=sys.stderr)
    sys.exit(78)

try:
    got = subprocess.run(["docker", "stats", "--no-stream", "--format", "json"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=int(sys.argv[1]))
except subprocess.TimeoutExpired:
    stop("Docker took too long to say what memory each app uses")
except OSError:
    stop("Docker could not be started")
if got.returncode != 0:
    stop("Docker could not say what memory each app uses")
units = {"B": 1, "KiB": 1024, "MiB": 1024 ** 2, "GiB": 1024 ** 3, "TiB": 1024 ** 4}
apps = {}
lines = got.stdout.splitlines()
for line in lines:
    try:
        one = json.loads(line)
        name, used = one["Name"], one["MemUsage"]
    except (ValueError, KeyError, TypeError, RecursionError):
        continue
    if type(name) is not str or type(used) is not str or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", name):
        continue
    size = re.fullmatch(r"([0-9]{1,7}(?:\.[0-9]{1,6})?)(B|KiB|MiB|GiB|TiB) / [0-9.]+[A-Za-z]+", used, re.ASCII)
    count = round(float(size[1]) * units[size[2]]) if size else 0
    if count > 0:
        apps[name] = count
if lines and not apps:
    stop("Docker answered with nothing that could be read as an app and its memory")
most = sorted(apps.items(), key=lambda app: (-app[1], app[0]))[:60]
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
print(json.dumps({"at": now, "apps": [{"name": name, "bytes": count} for name, count in most]}, separators=(",", ":")))
print("measured the memory of %d of %d running containers" % (len(most), len(lines)), file=sys.stderr)' "$use_stats_most")
  status=$?
  if [ "$status" != 0 ]; then
    echo "the memory each app uses couldn't be measured, so the last measure was left as it was"
    return "$status"
  fi
  write_use memory-use.json "$body" || { echo "couldn't write what uses the memory"; return 72; }
}

disk_use() {
  local body status home
  home=$(setting HUB_HOME "$hub/.env")
  [[ "$home" == /* ]] || home=$HOME
  body=$(LC_ALL=C timeout --kill-after=3 110 python3 -I -c 'import datetime, json, os, re, stat, subprocess, sys, time

docker_most, media_most, folder_most, all_most = map(int, sys.argv[4:8])
ends = time.monotonic() + all_most
missed = []

def ask(command, most):
    left = min(most, ends - time.monotonic())
    if left < 1:
        return None
    try:
        got = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=left)
        return got.returncode, got.stdout, got.stderr
    except subprocess.TimeoutExpired as slow:
        return None, slow.stdout or b"", slow.stderr or b""
    except OSError:
        return None

units = {"B": 1, "kB": 10 ** 3, "MB": 10 ** 6, "GB": 10 ** 9, "TB": 10 ** 12, "PB": 10 ** 15}

def count(text):
    size = re.fullmatch(r"([0-9]{1,7}(?:\.[0-9]{1,6})?)(B|kB|MB|GB|TB|PB)(?: \([0-9]{1,3}%\))?", text, re.ASCII) if type(text) is str else None
    return round(float(size[1]) * units[size[2]]) if size else None

def docker():
    got = ask(["docker", "system", "df", "--format", "json"], docker_most)
    kinds = {}
    for line in got[1].splitlines() if got and got[0] == 0 else []:
        try:
            one = json.loads(line)
            kinds[one["Type"]] = count(one["Size"]), count(one["Reclaimable"])
        except (ValueError, KeyError, TypeError, RecursionError):
            pass
    none = None, None
    size, spare = kinds.get("Images", none)
    images = max(0, size - spare) if size is not None and spare is not None else None
    old = spare if images is not None else None
    return {"images": images, "oldImages": old, "buildLeftovers": kinds.get("Build Cache", none)[1], "volumes": kinds.get("Local Volumes", none)[0]}

def folder(base, path):
    here = base
    try:
        for part in path.split("/"):
            here = os.path.join(here, part)
            seen = os.lstat(here)
            if not stat.S_ISDIR(seen.st_mode):
                return None
        return here if seen.st_dev == disk else None
    except OSError:
        return None

def du(pairs, most, skip=()):
    sizes, partly = {}, set()
    if not pairs:
        return
    out = ["--exclude=" + re.sub(r"[\\*?\[]", lambda found: "?" if found[0] == "\\" else "[" + found[0] + "]", path) for path in skip]
    got = ask(["nice", "-n", "19", "ionice", "-c", "2", "-n", "7", "du", "-x", "-s", "-B1", "-0", *out, "--", *(path for name, path in pairs)], most)
    code, said, wrong = got or (None, b"", b"")
    for line in said.split(b"\0")[:-1]:
        size, tab, path = line.partition(b"\t")
        if re.fullmatch(rb"[0-9]{1,16}", size):
            sizes[os.fsdecode(path)] = int(size)
    for line in os.fsdecode(wrong).splitlines():
        if line.endswith(": No such file or directory"):
            continue
        whose = [name for name, path in pairs if path in line]
        partly.update(whose[:1] or [name for name, path in pairs])
    if code not in (0, None) and not wrong:
        partly.update(name for name, path in pairs)
    for name in dict.fromkeys(name for name, path in pairs):
        mine = [path for other, path in pairs if other == name]
        if all(path in sizes for path in mine):
            folders.append({"id": name, "bytes": sum(sizes[path] for path in mine), "whole": name not in partly})
        else:
            missed.append(name)

hub, home = os.path.realpath(sys.argv[1]), os.path.realpath(sys.argv[2])
try:
    disk = os.lstat(hub).st_dev
except OSError:
    sys.exit(78)
folders = []
answer = docker()
missed += [name for name, size in answer.items() if size is None]
shows = [folder(home, "media/library/" + name) for name in ("shows", "Shows", "tv", "TV", "tv-shows", "tvshows", "TV Shows", "TV shows", "tv shows", "series", "Series", "programmes", "Programmes")]
media = [("shows", path) for path in shows] + [("films", folder(home, "media/library")), ("downloads", folder(home, "media/downloads"))]
media = [(name, path) for name, path in media if path]
du(media, media_most)
places = [pair.split("=", 1) for pair in sys.argv[3].split()]
du([("app-hub", hub)], folder_most, [os.path.join(hub, path) for name, path in places] + [path for name, path in media])
for name, path in places:
    here = folder(hub, path)
    if here:
        du([("app-" + name, here)], folder_most)
if not folders and all(size is None for size in answer.values()):
    print("neither Docker nor a folder could be measured", file=sys.stderr)
    sys.exit(78)
now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
print(json.dumps({"at": now, **answer, "folders": folders, "missed": missed}, separators=(",", ":")))
print("measured %d folders, %d of them only in part" % (len(folders), sum(not one["whole"] for one in folders)), file=sys.stderr)
if missed:
    print("not measured: " + ", ".join(missed), file=sys.stderr)' "$hub" "$home" "$use_apps" "$use_docker_most" "$use_media_most" "$use_folder_most" "$use_all_most")
  status=$?
  if [ "$status" != 0 ]; then
    echo "what uses the disk couldn't be measured, so the last measure was left as it was"
    return "$status"
  fi
  write_use disk-use.json "$body" || { echo "couldn't write what uses the disk"; return 72; }
}

test_package() {
  (
    set -o pipefail
    git -C "$hub" ls-files -z \
      | { grep -zvE '(^|/)\.env(\..*)?$' || true; } \
      | tar -C "$hub" --null --no-recursion -T - --ignore-failed-read -cf - \
      | timeout --kill-after=30 600 docker run --rm -i --init --user node --cap-drop ALL --security-opt no-new-privileges node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 sh -c 'mkdir /tmp/app && tar -C /tmp/app -xf - && cd "/tmp/app/$0" && npm ci --no-audit --no-fund > /dev/null 2>&1 && npm test > /tmp/test.txt 2>&1; status=$?; grep -E "^(ℹ|#) (tests|pass|fail|skipped)" /tmp/test.txt; exit $status' "$1"
  )
}

write_result() {
  local id="$1" body="$2"
  ( umask 077 && rm -f -- "$results/.$id.json.tmp" && printf '%s\n' "$body" > "$results/.$id.json.tmp" ) && mv -f "$results/.$id.json.tmp" "$results/$id.json"
}

run_job() {
  case "$1" in
    rebuild-api)
      timeout --kill-after=30 900 docker compose --ansi never up -d --build --wait api
      ;;
    run-tests)
      local status=0 package
      for package in api mcp jarvis ears; do
        echo "== $package"
        test_package "$package" || status=$?
      done
      return "$status"
      ;;
    pull-images)
      timeout --kill-after=30 1200 docker compose --ansi never pull --ignore-buildable
      ;;
    explain)
      rm -rf -- "$results/.facts-$id"
      mv -f -- "$requests/$id.facts" "$results/.facts-$id" 2> /dev/null
      timeout --kill-after=10 300 "${HOME_HUB_EXPLAIN:-/usr/local/bin/home-hub-explain}" "$results/.facts-$id"
      ;;
    image-digests)
      digests_job
      ;;
    update-*)
      update_job "${1#update-}"
      ;;
    restart-*)
      restart_job "${1#restart-}"
      ;;
    runner-can)
      write_can && echo "wrote which apps this runner can restart"
      ;;
    memory-use)
      memory_use
      ;;
    disk-use)
      disk_use
      ;;
    bluetooth-look)
      bt_begin
      bluetooth_look
      ;;
    bluetooth-on)
      bt_begin
      bluetooth_on
      ;;
    bluetooth-pair)
      bt_begin
      bluetooth_pair
      ;;
    bluetooth-forget-*)
      bt_begin
      bluetooth_forget "${1#bluetooth-forget-}"
      ;;
    session-start-*)
      session_job start "${1#session-start-}"
      ;;
    session-stop-*)
      session_job stop "${1#session-stop-}"
      ;;
    switch-on-*)
      switch_job on "${1#switch-on-}"
      ;;
    switch-off-*)
      switch_job off "${1#switch-off-}"
      ;;
    switches-apply)
      apply_job
      ;;
    patches-offer | patches-undo | patches-no)
      patches_job "${1#patches-}"
      ;;
    patches-proof)
      patches_job proof "$results/.proof-$id"
      ;;
    *)
      return 64
      ;;
  esac
}

tidy_output() {
  tail -n "$output_lines" "$1" | sed -e 's/\x1b\[[0-9;?]*[A-Za-z]//g' | tr -d '\000-\010\013-\037\177' | tail -c "$output_bytes"
}

prune() {
  local old all job only="" others
  rm -rf -- "$results"/.request-* "$results"/.facts-* "$results"/.apply-* "$results"/.proof-*
  all=$(cd "$results" && ls -t -- *.json 2>/dev/null | grep -E '^[0-9a-f]{16}\.json$')
  others=$all
  old=""
  for job in $newest_only; do
    [ -n "$others" ] || break
    only=$(cd "$results" && grep -l -F -- "\"job\":\"$job\"" $others /dev/null)
    [ -n "$only" ] || continue
    old+=" $(tail -n +2 <<< "$only")"
    others=$(grep -v -x -F -- "$only" <<< "$others")
  done
  old+=" $(tail -n +$((kept_results + 1)) <<< "$others")"
  for file in $old; do
    rm -f -- "$results/$file" "$results/${file%.json}.out"
  done
}

handle() {
  local file="$1" name id held job limit started start_seconds status timed_out seconds bytes service made size
  name=$(basename -- "$file")
  if ! [[ "$name" =~ ^[0-9a-f]{16}\.job$ ]]; then
    rm -f -- "$file"
    say "removed a request that isn't one (not a plain file named with 16 hex characters and .job)"
    return
  fi
  id="${name%.job}"
  held="$results/.request-$id"
  rm -rf -- "$held"
  if ! mv -f -- "$file" "$held" 2> /dev/null; then
    say "request $id was gone before it could be read"
    return
  fi
  if [ -L "$held" ] || [ ! -f "$held" ]; then
    rm -rf -- "$held"
    say "removed a request that isn't one (not a plain file named with 16 hex characters and .job)"
    return
  fi
  made=$(stat -c %Y -- "$held" 2> /dev/null || echo 0)
  if [[ "$made" =~ ^[0-9]+$ ]] && [ "$made" -gt 0 ] && [ $(($(date +%s) - made)) -gt "$stale_seconds" ]; then
    rm -f -- "$held"
    write_result "$id" "{\"id\":\"$id\",\"state\":\"refused\",\"why\":\"the request had waited more than 2 minutes before the runner saw it, so it wasn't run: ask again\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: it had waited more than $stale_seconds seconds"
    return
  fi
  size=$(stat -c %s -- "$held" 2> /dev/null || echo 0)
  job=$(head -c 65 -- "$held" | head -n 1 | tr -d '\r')
  if ! [[ "$size" =~ ^[0-9]+$ ]] || [ "$size" -gt "$apply_bytes" ] || { [ "$size" -gt 64 ] && [ "$job" != switches-apply ] && [ "$job" != patches-proof ]; }; then
    rm -f -- "$held"
    write_result "$id" "{\"id\":\"$id\",\"state\":\"refused\",\"why\":\"the request was too long\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: too long"
    return
  fi
  if [ "$job" = switches-apply ] && ! apply_read "$held"; then
    rm -f -- "$held"
    write_result "$id" "{\"id\":\"$id\",\"job\":\"switches-apply\",\"state\":\"refused\",\"why\":\"$apply_why\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: $apply_why"
    return
  fi
  if [ "$job" = patches-proof ]; then
    rm -rf -- "$results/.proof-$id"
    mv -f -- "$held" "$results/.proof-$id"
  fi
  rm -f -- "$held"
  limit=$(limit_for "$job")
  if [ "$limit" = 0 ]; then
    write_result "$id" "{\"id\":\"$id\",\"state\":\"refused\",\"why\":\"that job isn't on the runner's list\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: not a job on the list"
    return
  fi
  if [[ "$job" =~ ^switch-(on|off)-(.*)$ ]] && ! switch_key "${BASH_REMATCH[2]}" > /dev/null; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"that isn't one of the hub's switches\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: a switch that isn't one of the hub's"
    return
  fi
  if [[ "$job" =~ ^switch-on-(.*)$ ]] && [[ " $apply_both " != *" $(switch_key "${BASH_REMATCH[1]}") "* ]]; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"that switch is only switched on in api/.env on the server, never by a chore\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: a switch that's only switched on by hand"
    return
  fi
  if [[ "$job" =~ ^update-(.*)$ ]] && ! watched_service "${BASH_REMATCH[1]}" > /dev/null; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"that container isn't on the update watch's list\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: a container that isn't on the update watch's list"
    return
  fi
  if [[ "$job" =~ ^restart-(.*)$ ]] && ! restart_service "${BASH_REMATCH[1]}" > /dev/null; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"that app isn't on the runner's list of ones it restarts\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: an app that isn't on the list of ones it restarts"
    return
  fi
  if [[ "$job" =~ ^session-(start|stop)-(.*)$ ]] && ! session_line "${BASH_REMATCH[2]}" > /dev/null; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"that session isn't in the runner's settings\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: a session that isn't in the settings"
    return
  fi
  if ! [[ "$job" =~ ^(switch-(on|off)|update)- ]] && [ "$(setting CHORES "$hub/api/.env")" != on ]; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"chores are switched off: api/.env doesn't say CHORES=on\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: api/.env doesn't say CHORES=on"
    return
  fi
  if [[ "$job" =~ ^session- ]] && [ "$(setting SESSIONS "$hub/api/.env")" != on ]; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"sessions are switched off: api/.env doesn't say SESSIONS=on\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: api/.env doesn't say SESSIONS=on"
    return
  fi
  started=$(now)
  start_seconds=$(date +%s)
  write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"running\",\"startedAt\":\"$started\",\"limitSeconds\":$limit}"
  say "request $id: $job started, with $limit seconds at most"
  local output
  output=$(mktemp) || return
  ( cd "$hub" && run_job "$job" ) > "$output" 2>&1 < /dev/null
  status=$?
  timed_out=false
  if [ "$status" = 124 ] || [ "$status" = 137 ]; then timed_out=true; fi
  seconds=$(( $(date +%s) - start_seconds ))
  ( umask 077 && rm -f -- "$results/.$id.out.tmp" && tidy_output "$output" > "$results/.$id.out.tmp" ) && mv -f "$results/.$id.out.tmp" "$results/$id.out"
  bytes=$(wc -c < "$output")
  rm -f -- "$output"
  if [ "$status" = 75 ] && [[ "$job" =~ ^update-([a-z0-9-]{2,30})$ ]]; then
    service="${BASH_REMATCH[1]}"
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"$service is pinned by digest: move its pin by hand to update it (README, Pinned images)\",\"exit\":$status,\"timedOut\":false,\"seconds\":$seconds,\"startedAt\":\"$started\",\"endedAt\":\"$(now)\",\"limitSeconds\":$limit}"
    say "request $id refused: $service's image is pinned by digest, so nothing was pulled"
    return
  fi
  write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"done\",\"exit\":$status,\"timedOut\":$timed_out,\"seconds\":$seconds,\"startedAt\":\"$started\",\"endedAt\":\"$(now)\",\"limitSeconds\":$limit}"
  say "request $id: $job ended with exit $status after $seconds seconds (timed out: $timed_out, $bytes bytes of output, the last $output_lines lines kept)"
}

if [ "${1:-}" = measure ]; then
  [ $# -eq 3 ] && [ -d "$3" ] && [ ! -L "$3" ] || exit 64
  results=$3
  case "$2" in
    memory-use) memory_use ;;
    disk-use) disk_use ;;
    *) exit 64 ;;
  esac
  exit
fi

if [ ! -d "$requests" ] || [ ! -d "$results" ]; then
  say "no $requests or $results folder, so there's nothing to do"
  exit 1
fi

exec 9> "$results/.lock"
if ! flock -n 9; then
  say "another run is going, so this one leaves the requests to it"
  exit 0
fi

wait_seconds="${HOME_HUB_RUNNER_WAIT:-15}"
case "$(lock_state)" in
  locked)
    say "the hub is locked down, so no chore runs: $(hold_waiting) waiting request(s) were held, as the API holds them on a lock, and won't run later"
    sleep "$wait_seconds"
    exit 0
    ;;
  unsure)
    say "the hub couldn't say it isn't locked down, so no chore runs and the requests are left as they are; waiting $wait_seconds seconds before ending, so systemd doesn't start this over and over while a request waits"
    sleep "$wait_seconds"
    exit 0
    ;;
esac

write_can || say "couldn't write $results/runner-can.json"

shopt -s nullglob
count=0
next=""
for entry in "$requests"/*.job; do
  if [[ "${entry##*/}" =~ ^[0-9a-f]{16}\.job$ ]] && [ -f "$entry" ] && [ ! -L "$entry" ]; then
    if [ -z "$next" ] || [ "$entry" -ot "$next" ]; then next=$entry; fi
  elif mv -T -- "$entry" "$requests/.set-aside-$(date +%s%N)" 2> /dev/null; then
    say "set aside something in chores/requests that isn't a request (not a plain file named with 16 hex characters and .job): it's now a .set-aside- name there, and can be deleted"
  else
    rm -f -- "$entry"
  fi
done
if [ -n "$next" ]; then
  handle "$next"
  count=1
fi
prune
say "handled $count request(s)"
