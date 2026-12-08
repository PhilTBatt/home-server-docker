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
switches="ALERTS HEARTBEAT DAILY_SUMMARY MEMORY_INBOX MEMORY_UPLOAD DEALS FIND_PHONE TRAINS TRAIN_ALERTS EXPIRY_ALERTS WATCHERS CATCH_UP MODES REMINDERS CHORES SESSIONS SPOTIFY TALK WALL PROJECTOR EVENTS MORNING SWITCHES"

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
  case "$1" in
    image-digests) echo 120 ;;
    rebuild-api) echo 900 ;;
    run-tests) echo 2400 ;;
    pull-images) echo 1200 ;;
    explain) echo 300 ;;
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
    timeout --kill-after=5 30 tmux -L home-hub new-session -d -s "$tmux" -c "$folder" "$claude" && echo "started the tmux session for $name"
    return
  fi
  if ! tmux -L home-hub has-session -t "=$tmux" 2> /dev/null; then
    echo "the tmux session for $name isn't running"
    return 0
  fi
  timeout --kill-after=5 30 tmux -L home-hub kill-session -t "=$tmux" && echo "stopped the tmux session for $name"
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
  if [ "$(grep -c -x 'CHORES=on' api/.env)" != 1 ] || [ "$(grep -c -x 'SWITCHES=on' api/.env)" != 1 ]; then
    echo "api/.env doesn't say CHORES=on and SWITCHES=on, so switch chores are off and nothing was changed"
    return 71
  fi
  lines=$(grep -c -E "^${key}=(on|off)\$" api/.env)
  any=$(grep -c -E "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=" api/.env)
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
  if [ "$(grep -c -E '^[[:space:]]*(export[[:space:]]+)?CHORES[[:space:]]*=' api/.env)" != 1 ] || [ "$(grep -c -E '^[[:space:]]*(export[[:space:]]+)?UPDATE_WATCH[[:space:]]*=' api/.env)" != 1 ] || [ "$(grep -c -x 'CHORES=on' api/.env)" != 1 ] || [ "$(grep -c -x 'UPDATE_WATCH=on' api/.env)" != 1 ]; then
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

test_package() {
  (
    set -o pipefail
    git -C "$hub" ls-files -z \
      | { grep -zvE '(^|/)\.env(\..*)?$' || true; } \
      | tar -C "$hub" --null --no-recursion -T - --ignore-failed-read -cf - \
      | timeout --kill-after=30 600 docker run --rm -i --init --user node --cap-drop ALL --security-opt no-new-privileges node:26-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 sh -c 'mkdir /tmp/app && tar -C /tmp/app -xf - && cd "/tmp/app/$0" && npm ci --no-audit --no-fund > /dev/null 2>&1 && npm test > /tmp/test.txt 2>&1; status=$?; grep -E "^(ℹ|#) (tests|pass|fail|skipped)" /tmp/test.txt; exit $status' "$1"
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
  rm -rf -- "$results"/.request-* "$results"/.facts-*
  old=$(cd "$results" && ls -t -- *.json 2>/dev/null | grep -E '^[0-9a-f]{16}\.json$' | tail -n +$((kept_results + 1)))
  for file in $old; do
    rm -f -- "$results/$file" "$results/${file%.json}.out"
  done
}

handle() {
  local file="$1" name id held job limit started start_seconds status timed_out seconds bytes service made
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
  if [ "$(stat -c %s -- "$held")" -gt 64 ]; then
    rm -f -- "$held"
    write_result "$id" "{\"id\":\"$id\",\"state\":\"refused\",\"why\":\"the request was too long\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: too long"
    return
  fi
  job=$(head -c 65 -- "$held" | head -n 1 | tr -d '\r')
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
  if [[ "$job" =~ ^update-(.*)$ ]] && ! watched_service "${BASH_REMATCH[1]}" > /dev/null; then
    write_result "$id" "{\"id\":\"$id\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"that container isn't on the update watch's list\",\"endedAt\":\"$(now)\"}"
    say "request $id refused: a container that isn't on the update watch's list"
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
