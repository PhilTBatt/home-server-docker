#!/bin/bash

set -u

hub="${HOME_HUB_DIR:-$HOME/docker}"
requests="$hub/chores/requests"
sessions="$hub/host/hub-sessions.conf"
results="$hub/chores/results"
kept_results=20
output_lines=40
output_bytes=4000
stale_seconds=120
watched_images="adguard=adguard/adguardhome homepage=ghcr.io/gethomepage/homepage jellyfin=jellyfin/jellyfin qbittorrent=lscr.io/linuxserver/qbittorrent prowlarr=lscr.io/linuxserver/prowlarr sonarr=lscr.io/linuxserver/sonarr radarr=lscr.io/linuxserver/radarr byparr=ghcr.io/thephaseless/byparr seerr=ghcr.io/seerr-team/seerr"
restart_services="homepage kuma jellyfin qbittorrent prowlarr sonarr radarr byparr seerr beszel beszel-agent"
restart_settle="${HOME_HUB_RESTART_SETTLE:-20}"
switches="DAILY_SUMMARY DEALS TRAIN_ALERTS CHORES SESSIONS SPOTIFY TALK PROJECTOR MORNING SWITCHES"
apply_both="MORNING GOODNIGHT RECAP WRAPPED TRAIN_ALERTS WATCHERS_TRAINS JARVIS_LIGHT BENCH_CAMERA WALL_GLOW_STATES WALL_LOW_POWER WALL_SURFACES WALL_CITY_STANDBY WALL_MAP WALL_ROOM_TWIN WALL_GAME_CARD NFC SPOTIFY LIBRARY PARTY_LIGHTS WLED NETWORK_ADGUARD DAILY_SUMMARY SERVER_BESZEL HEALTH_KUMA ROADMAP DEALS TRAIN_JOURNEYS TRAIN_DIAGRAM TRAIN_MAP_LINE RAIL_RADAR TRAINS_HOME TRAINS_CHANGE_WATCH MEDIA_JELLYFIN MEDIA_QBIT MEDIA_RADARR MEDIA_SONARR MEDIA_SEERR"
apply_off_only="REMINDERS_LATER GOOGLE_CALENDAR GMAIL RECAP_SUNDAY DIARY DOG_LOG FORECAST_HERE TALK PATTERNS EXPLAIN TEACH TIMINGS HOUSE_SOUNDS GADGETS_TALK_BUTTON WAND WALL_VOICE WALL_PINS WALL_TRACKPAD WALL_CAST_TALK MUSIC_BARS WALL_PROJECTS_BRAIN WALL_MAP_MARKS GUEST_WIFI MISSION SHARED DECK LIBRARY_PLAY LIBRARY_PHONE LIBRARY_YOUTUBE LIBRARY_YOUTUBE_SUBS STEAM XBOX ACHIEVEMENTS GAMES_FRIENDS FOOTBALL PARTY DEVICES DEVICES_PING EXPLORER ROOM_TWIN PROJECTOR PROJECTOR_OPEN_HUB NETWORK_TAILSCALE NOTIFY_BATCH WATCHERS_ACT UPDATE_WATCH API_QUIET_LOGS NIGHTLY_TESTS CANVAS MCP_CANVAS CANVAS_PICTURES CANVAS_PAGES CANVAS_JARVIS_PAGES SESSIONS GITHUB PROJECTS_BRAIN DEALS_PAGE PARTS_DEALS DECKBUILDER DELIVERIES DAY_MAP DAY_MAP_MUSIC TRAMS TRAM_TIMETABLE TRAIN_EXPLORER TRAIN_SHARE RAIL_STATIONS REACH_MAP DISRUPTIONS LEAVE_PLANNER PLANES WALL_DAY_MAP LOCATION WHO_HOME MEDIA_REQUESTS MCP_PLACES LOCATION_HOME"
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
  case "$1" in
    runner-can) echo 30 ;;
    image-digests) echo 120 ;;
    rebuild-api) echo 900 ;;
    run-tests) echo 2400 ;;
    pull-images) echo 1200 ;;
    explain) echo 300 ;;
    switches-apply) echo 300 ;;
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

write_can() {
  local service list=""
  for service in $restart_services; do list+="\"$service\","; done
  ( umask 077 && rm -f -- "$results/.runner-can.json.tmp" && printf '{"at":"%s","restart":[%s]}\n' "$(now)" "${list%,}" > "$results/.runner-can.json.tmp" ) && mv -f "$results/.runner-can.json.tmp" "$results/runner-can.json"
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
    *)
      return 64
      ;;
  esac
}

tidy_output() {
  tail -n "$output_lines" "$1" | sed -e 's/\x1b\[[0-9;?]*[A-Za-z]//g' | tr -d '\000-\010\013-\037\177' | tail -c "$output_bytes"
}

prune() {
  local old
  rm -rf -- "$results"/.request-* "$results"/.facts-* "$results"/.apply-*
  old=$(cd "$results" && ls -t -- *.json 2>/dev/null | grep -E '^[0-9a-f]{16}\.json$' | tail -n +$((kept_results + 1)))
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
  if ! [[ "$size" =~ ^[0-9]+$ ]] || [ "$size" -gt "$apply_bytes" ] || { [ "$size" -gt 64 ] && [ "$job" != switches-apply ]; }; then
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
