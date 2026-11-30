#!/bin/bash

set -u

script="$(cd "$(dirname "$0")" && pwd)/hub-update.sh"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $*" >> "$DOCKER_LOG"
if [ "$*" = "compose images -q api" ]; then echo sha256:0123abcd; exit 0; fi
if [ -n "${DOCKER_FAIL:-}" ] && [[ "$*" == *"$DOCKER_FAIL"* ]]; then exit 1; fi
exit 0
FAKE
chmod +x "$work/bin/docker"
cat > "$work/bin/tmux" <<'FAKE'
#!/bin/bash
[ "$*" = "-L jarvis has-session -t jarvis" ] && [ -n "${ALWAYS_ON:-}" ]
FAKE
chmod +x "$work/bin/tmux"

passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got:      $3"
  fi
}

check_has() {
  if [[ "$3" == *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected to find: $2"
    echo "  in: $3"
  fi
}

fresh_repos() {
  rm -rf "$work/origin.git" "$work/laptop" "$work/server" "$work/docker.log"
  touch "$work/docker.log"
  git init -q --bare -b main "$work/origin.git"
  git clone -q "$work/origin.git" "$work/laptop" 2>/dev/null
  mkdir -p "$work/laptop/host" "$work/laptop/compose" "$work/laptop/api" "$work/laptop/mcp" "$work/laptop/jarvis/src"
  cp "$script" "$work/laptop/host/hub-update.sh"
  cp "$(dirname "$script")/hub-build.sh" "$work/laptop/host/hub-build.sh"
  echo one > "$work/laptop/api/server.ts"
  echo one > "$work/laptop/mcp/server.ts"
  echo one > "$work/laptop/jarvis/src/chat.ts"
  echo one > "$work/laptop/jarvis/package-lock.json"
  echo one > "$work/laptop/jarvis/package.json"
  echo one > "$work/laptop/docker-compose.yaml"
  echo one > "$work/laptop/compose/docker-compose.sound.yaml"
  echo one > "$work/laptop/jarvis/Dockerfile"
  mkdir -p "$work/laptop/caddy"
  echo one > "$work/laptop/caddy/Caddyfile"
  git -C "$work/laptop" add -A
  git -C "$work/laptop" commit -q -m start
  git -C "$work/laptop" push -q -u origin main 2>/dev/null
  git clone -q "$work/origin.git" "$work/server" 2>/dev/null
}

change() {
  for file in "$@"; do echo two >> "$work/laptop/$file"; done
  git -C "$work/laptop" commit -q -am change
  git -C "$work/laptop" push -q 2>/dev/null
}

update() {
  (cd "$work/server" && PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" bash host/hub-update.sh "$@" < /dev/null 2>&1)
}

in_node() {
  echo "docker run --rm -u node -v $work/server/$1:/app -w /app node:26-alpine npm $2"
}

fresh_repos
change mcp/server.ts
output=$(update)
check "a change in mcp/ rebuilds and tests the copy Jarvis runs, then Claude Code's MCP image" \
  "$(in_node mcp ci)
$(in_node mcp test)
docker compose build mcp" "$(cat "$work/docker.log")"
check_has "the steps are listed before they run" "  $(in_node mcp test)" "$output"

fresh_repos
change jarvis/src/chat.ts
output=$(update)
check "a change to Jarvis's code alone runs nothing, since he builds himself when he starts" "" "$(cat "$work/docker.log")"
check_has "and says so" "Nothing needs rebuilding." "$output"

fresh_repos
change jarvis/package.json
update > /dev/null
check "a change to Jarvis's package.json alone runs nothing, since only the lock file says what npm ci installs" "" "$(cat "$work/docker.log")"

fresh_repos
change jarvis/Dockerfile
update > /dev/null
check "a change to Jarvis's sound image runs nothing, since host/jarvis.sh builds it each time it's needed" "" "$(cat "$work/docker.log")"

fresh_repos
change compose/docker-compose.sound.yaml
update > /dev/null
check "a change to the sound file runs nothing, since only host/jarvis.sh uses it" "" "$(cat "$work/docker.log")"

fresh_repos
change jarvis/package-lock.json
update > /dev/null
check "a change to Jarvis's packages reinstalls them, then runs the engine check" \
  "$(in_node jarvis ci)
$(in_node jarvis "run engine-check")" "$(cat "$work/docker.log")"

fresh_repos
change mcp/server.ts jarvis/package-lock.json api/server.ts docker-compose.yaml caddy/Caddyfile
update > /dev/null
check "with everything changed, each step runs once, the quick ones first" \
  "docker compose up -d
docker compose up --build --wait api
docker compose restart caddy
$(in_node mcp ci)
$(in_node mcp test)
docker compose build mcp
$(in_node jarvis ci)
$(in_node jarvis "run engine-check")" "$(cat "$work/docker.log")"

fresh_repos
change mcp/server.ts jarvis/package-lock.json
before=$(git -C "$work/server" rev-parse HEAD)
output=$(update --dry-run)
check "a dry run runs nothing" "" "$(cat "$work/docker.log")"
check "and leaves the files alone" "$before" "$(git -C "$work/server" rev-parse HEAD)"
check_has "but lists the mcp/ build" "  $(in_node mcp test)" "$output"
check_has "and the engine check" "  $(in_node jarvis "run engine-check")" "$output"

fresh_repos
change jarvis/package-lock.json
output=$(DOCKER_FAIL="npm ci" update)
status=$?
check "a failed install stops the update" "1" "$status"
check "before the engine check runs" "$(in_node jarvis ci)" "$(cat "$work/docker.log")"
check_has "and says what to run once it's fixed" "Once it's fixed, run these yourself:
  $(in_node jarvis ci)
  $(in_node jarvis "run engine-check")" "$output"

fresh_repos
mkdir -p "$work/laptop/host"
echo one > "$work/laptop/host/runner.sh"
echo one > "$work/laptop/host/home-hub-runner@.path"
echo one > "$work/laptop/host/home-hub-runner@.service"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m runner
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check "new host files are never installed with no one there to answer" "" "$(cat "$work/docker.log")"
check_has "the runner script goes to /usr/local/bin, as your user runs it" "Skipped. To install it later: sudo install host/runner.sh /usr/local/bin/home-hub-runner" "$output"
check_has "its path unit goes with the other units, readable by all" "Skipped. To install it later: sudo install -m 644 host/home-hub-runner@.path /etc/systemd/system/home-hub-runner@.path" "$output"
check_has "and its service too" "Skipped. To install it later: sudo install -m 644 host/home-hub-runner@.service /etc/systemd/system/home-hub-runner@.service" "$output"

mkdir -p "$work/bin-sudo"
cat > "$work/bin-sudo/sudo" <<'FAKE'
#!/bin/bash
echo "sudo $*" >> "$DOCKER_LOG"
exit 0
FAKE
chmod +x "$work/bin-sudo/sudo"
fresh_repos
echo one > "$work/laptop/host/home-hub-runner@.path"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m runner
git -C "$work/laptop" push -q 2>/dev/null
output=$(cd "$work/server" && echo y | PATH="$work/bin-sudo:$work/bin:$PATH" DOCKER_LOG="$work/docker.log" bash host/hub-update.sh 2>&1)
check "a template path unit, once installed, is restarted for every user it's enabled for, never as the template itself" "sudo install -m 644 host/home-hub-runner@.path /etc/systemd/system/home-hub-runner@.path
sudo systemctl daemon-reload
sudo systemctl try-restart home-hub-runner@*.path" "$(cat "$work/docker.log")"

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/digest.sh"
printf '[Service]\n' > "$work/laptop/host/home-hub-digest@.service"
printf '[Timer]\n' > "$work/laptop/host/home-hub-digest@.timer"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m digest
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the digest script is offered for /usr/local/bin, and skipped with no one to answer" "Skipped. To install it later: sudo install host/digest.sh /usr/local/bin/home-hub-digest" "$output"
check_has "its template service goes to systemd's folder" "Skipped. To install it later: sudo install -m 644 host/home-hub-digest@.service /etc/systemd/system/home-hub-digest@.service" "$output"
check_has "and so does its template timer" "Skipped. To install it later: sudo install -m 644 host/home-hub-digest@.timer /etc/systemd/system/home-hub-digest@.timer" "$output"

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/explain.sh"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m explain
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the explain script is offered for /usr/local/bin, where the runner runs it from" "Skipped. To install it later: sudo install host/explain.sh /usr/local/bin/home-hub-explain" "$output"

fresh_repos
cat > "$work/bin/sudo" <<'FAKE'
#!/bin/bash
echo "sudo $*" >> "$SUDO_LOG"
FAKE
chmod +x "$work/bin/sudo"
printf '[Timer]\n' > "$work/laptop/host/home-hub-digest@.timer"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m timer
git -C "$work/laptop" push -q 2>/dev/null
touch "$work/sudo.log"
output=$(cd "$work/server" && printf 'y\n' | PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" SUDO_LOG="$work/sudo.log" bash host/hub-update.sh 2>&1)
check "an installed template timer restarts every one of its instances, since the template itself has no instance to restart" "sudo install -m 644 host/home-hub-digest@.timer /etc/systemd/system/home-hub-digest@.timer
sudo systemctl daemon-reload
sudo systemctl try-restart home-hub-digest@*.timer" "$(cat "$work/sudo.log")"
rm "$work/bin/sudo"

fresh_repos
change jarvis/package-lock.json
before=$(git -C "$work/server" rev-parse HEAD)
output=$(ALWAYS_ON=yes update)
status=$?
check "with Jarvis running always on, new packages for him stop the update before anything changes" "1" "$status"
check "so nothing runs" "" "$(cat "$work/docker.log")"
check "and the files are left alone" "$before" "$(git -C "$work/server" rev-parse HEAD)"
check_has "it says to stop him first, and how to start him after" "Jarvis is running always on, and his packages or the hub's tools he runs changed: rebuilding them would replace folders he's using. Stop him first with: home-hub-jarvis stop
Then run this again, and start him with: home-hub-jarvis start" "$output"
output=$(ALWAYS_ON=yes update --dry-run)
check "a dry run says the same and runs nothing" "0" "$?"
check_has "the dry run's note" "Stop him first with: home-hub-jarvis stop" "$output"

fresh_repos
change mcp/server.ts
output=$(ALWAYS_ON=yes update)
check "with Jarvis running always on, a change to the hub's tools he runs stops the update too" "1 " "$? $(cat "$work/docker.log")"

for file in jarvis/src/chat.ts compose/docker-compose.sound.yaml; do
  fresh_repos
  change "$file"
  output=$(ALWAYS_ON=yes update)
  check_has "with Jarvis running always on, a change to $file says to restart him" "Jarvis is running always on, with what he had when he started. To use these changes, restart him: home-hub-jarvis restart" "$output"
done
fresh_repos
change api/server.ts
output=$(ALWAYS_ON=yes update)
if [[ "$output" == *"restart him"* ]]; then failed=$((failed + 1)); echo "FAIL: a change only to the API doesn't ask to restart Jarvis"; else passed=$((passed + 1)); fi
fresh_repos
change jarvis/src/chat.ts
output=$(update)
if [[ "$output" == *"always on"* ]]; then failed=$((failed + 1)); echo "FAIL: with Jarvis not running always on, nothing is said about him"; else passed=$((passed + 1)); fi

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/jarvis-always.sh"
printf '[Service]\n' > "$work/laptop/host/home-hub-jarvis@.service"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m always
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the always-on script is offered for /usr/local/bin as home-hub-jarvis" "Skipped. To install it later: sudo install host/jarvis-always.sh /usr/local/bin/home-hub-jarvis" "$output"
check_has "and its template service for systemd's folder" "Skipped. To install it later: sudo install -m 644 host/home-hub-jarvis@.service /etc/systemd/system/home-hub-jarvis@.service" "$output"

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/morning-mic.sh"
printf '[Timer]\n' > "$work/laptop/host/home-hub-morning-mic@.timer"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m morning
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the morning's mic script is offered for /usr/local/bin as home-hub-morning-mic" "Skipped. To install it later: sudo install host/morning-mic.sh /usr/local/bin/home-hub-morning-mic" "$output"
check_has "and its timer for systemd's folder" "Skipped. To install it later: sudo install -m 644 host/home-hub-morning-mic@.timer /etc/systemd/system/home-hub-morning-mic@.timer" "$output"

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/updates.sh"
printf '[Timer]\n' > "$work/laptop/host/home-hub-updates.timer"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m updates
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the update counter is offered for /usr/local/sbin as home-hub-updates" "Skipped. To install it later: sudo install host/updates.sh /usr/local/sbin/home-hub-updates" "$output"
check_has "and its timer for systemd's folder" "Skipped. To install it later: sudo install -m 644 host/home-hub-updates.timer /etc/systemd/system/home-hub-updates.timer" "$output"

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/backup-drill.sh"
printf '[Timer]\n' > "$work/laptop/host/home-hub-backup-drill.timer"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m drill
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the restore drill is offered for /usr/local/sbin as home-hub-backup-drill" "Skipped. To install it later: sudo install host/backup-drill.sh /usr/local/sbin/home-hub-backup-drill" "$output"
check_has "and its timer for systemd's folder" "Skipped. To install it later: sudo install -m 644 host/home-hub-backup-drill.timer /etc/systemd/system/home-hub-backup-drill.timer" "$output"

fresh_repos
printf '#!/bin/bash\n' > "$work/laptop/host/devices-scout.sh"
printf '[Timer]\n' > "$work/laptop/host/home-hub-scout@.timer"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m scout
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the device scout is offered for /usr/local/bin as home-hub-scout" "Skipped. To install it later: sudo install host/devices-scout.sh /usr/local/bin/home-hub-scout" "$output"
check_has "and its timer for systemd's folder" "Skipped. To install it later: sudo install -m 644 host/home-hub-scout@.timer /etc/systemd/system/home-hub-scout@.timer" "$output"

fresh_repos
printf '#!/usr/bin/python3\n' > "$work/laptop/host/explorer.py"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m explorer
git -C "$work/laptop" push -q 2>/dev/null
output=$(update)
check_has "the explorer's helper is offered for /usr/local/bin as home-hub-explorer" "Skipped. To install it later: sudo install host/explorer.py /usr/local/bin/home-hub-explorer" "$output"

with_hub() {
  mkdir -p "$work/laptop/hub/src"
  echo "{}" > "$work/laptop/hub/package.json"
  echo one > "$work/laptop/hub/src/wall-pages-view.tsx"
  echo one > "$work/laptop/hub/wall.js"
  echo one > "$work/laptop/hub/wall.test.js"
  git -C "$work/laptop" add -A
  git -C "$work/laptop" commit -q -m hub
  git -C "$work/laptop" push -q 2>/dev/null
  echo "WALL_PREACT=${1:-on}" > "$work/server/api/.env"
}

in_api="docker run --rm --init --cap-drop ALL --security-opt no-new-privileges -u node -v $work/server/hub:/hub:ro -w /hub"
built_hub="docker compose images -q api
$in_api -v $work/server/hub/node_modules:/hub/node_modules sha256:0123abcd npm ci --ignore-scripts --no-audit --no-fund
$in_api --network none -v $work/server/hub/node_modules:/hub/node_modules:ro -v $work/server/hub/dist:/hub/dist sha256:0123abcd npm run build"

fresh_repos
with_hub
output=$(update)
check "the hub's Preact pages arriving builds them in the API's own image" "$built_hub" "$(cat "$work/docker.log")"
check_has "and the step is listed" "  bash host/hub-build.sh" "$output"

fresh_repos
with_hub
update > /dev/null
mkdir -p "$work/server/hub/dist"
: > "$work/docker.log"
change hub/wall.test.js
output=$(update)
check "a change to a hub test alone builds nothing" "" "$(cat "$work/docker.log")"
check_has "and says so" "Nothing needs rebuilding." "$output"
change hub/wall.js
update > /dev/null
check "a change to a hub page builds again, since a .tsx page may import it" "$built_hub" "$(cat "$work/docker.log")"
: > "$work/docker.log"
change hub/src/wall-pages-view.tsx
update > /dev/null
check "and so does a change to a .tsx page" "$built_hub" "$(cat "$work/docker.log")"

fresh_repos
with_hub
update > /dev/null
rm -rf "$work/server/hub/dist"
: > "$work/docker.log"
change api/server.ts
update > /dev/null
check "with the build never run, the next update builds it, after the API is rebuilt" "docker compose up --build --wait api
$built_hub" "$(cat "$work/docker.log")"

fresh_repos
mkdir -p "$work/laptop/hub"
echo one > "$work/laptop/hub/wall.js"
git -C "$work/laptop" add -A
git -C "$work/laptop" commit -q -m old-hub
git -C "$work/laptop" push -q 2>/dev/null
git -C "$work/server" pull -q 2>/dev/null
change hub/wall.js
update > /dev/null
check "without hub/package.json a hub change builds nothing, as before" "" "$(cat "$work/docker.log")"

fresh_repos
with_hub
output=$(update --dry-run)
check "a dry run builds nothing" "" "$(cat "$work/docker.log")"
check_has "but lists the build" "  bash host/hub-build.sh" "$output"

fresh_repos
with_hub
output=$(DOCKER_FAIL="npm run build" update)
check "a failed build stops the update" "1" "$?"
check_has "and says to run it once it's fixed" "Once it's fixed, run these yourself:
  bash host/hub-build.sh" "$output"

for setting in off "" "WALL_PREACT=on # no"; do
  fresh_repos
  with_hub
  if [ -z "$setting" ]; then rm "$work/server/api/.env"; else printf '%s\n' "$setting" > "$work/server/api/.env"; fi
  [ "$setting" = off ] && echo "WALL_PREACT=off" > "$work/server/api/.env"
  output=$(update)
  check "with WALL_PREACT not exactly on (${setting:-no api/.env}), the hub's pages arriving builds nothing and runs no npm ci" "" "$(cat "$work/docker.log")"
  check "and nothing about it is printed" "0" "$(grep -c 'hub-build\|WALL_PREACT' <<< "$output")"
done

fresh_repos
with_hub off
printf 'WALL_PREACT=off\nROOM_TWIN=on\n' > "$work/server/api/.env"
output=$(update)
check "with ROOM_TWIN on and WALL_PREACT off, the hub's pages are built too, since the Room in 3D page is built" "$built_hub" "$(cat "$work/docker.log")"
fresh_repos
with_hub
printf 'WALL_PREACT=off\nROOM_TWIN=on # no\n' > "$work/server/api/.env"
update > /dev/null
check "but only when it says exactly ROOM_TWIN=on" "" "$(cat "$work/docker.log")"

fresh_repos
with_hub off
update > /dev/null
echo "WALL_PREACT=on" > "$work/server/api/.env"
change api/server.ts
update > /dev/null
check "once it's switched on, the next update builds the missing dist" "docker compose up --build --wait api
$built_hub" "$(cat "$work/docker.log")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
