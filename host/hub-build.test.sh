#!/bin/bash

set -u

script="$(cd "$(dirname "$0")" && pwd)/hub-build.sh"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $*" >> "$DOCKER_LOG"
if [ "$*" = "compose images -q api" ]; then
  [ -n "${API_IMAGE:-}" ] && echo "$API_IMAGE"
  exit 0
fi
if [ -n "${DOCKER_FAIL:-}" ] && [[ "$*" == *"$DOCKER_FAIL"* ]]; then exit 1; fi
if [[ "$*" == *" npm run build"* ]]; then
  out=$(sed -n 's/.* -v \([^ ]*\):\/hub\/dist .*/\1/p' <<< "$*")
  mkdir -p "$out/assets" && echo built > "$out/wall-room.js" && echo css > "$out/assets/a.css"
  [ -n "${FAKE_LINK:-}" ] && ln -s /data/caddy/pki/authorities/local/root.key "$out/assets/k.txt"
  [ -n "${FAKE_FIFO:-}" ] && mkfifo "$out/p"
fi
exit 0
FAKE
chmod +x "$work/bin/docker"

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

check_lacks() {
  if [[ "$3" != *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected not to find: $2"
  fi
}

fresh() {
  rm -rf "$work/docker" "$work/docker.log"
  mkdir -p "$work/docker/host" "$work/docker/hub"
  cp "$script" "$work/docker/host/hub-build.sh"
  echo "{}" > "$work/docker/hub/package.json"
  touch "$work/docker.log"
}

build() {
  (cd "$work" && PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" API_IMAGE="${API_IMAGE-sha256:0123abcd}" bash docker/host/hub-build.sh "$@" < /dev/null 2>&1)
}

base="docker run --rm --init --cap-drop ALL --security-opt no-new-privileges -u node -v $work/docker/hub:/hub:ro -w /hub"
install="$base -v $work/docker/hub/node_modules:/hub/node_modules sha256:0123abcd npm ci --ignore-scripts --no-audit --no-fund"
run="$base --network none -v $work/docker/hub/node_modules:/hub/node_modules:ro"

fresh
output=$(build)
check "it builds" "0" "$?"
check "with the API's own image, found by asking Compose, installing the pinned packages without their install scripts (only node_modules writable), then building with no network into a folder of its own outside hub/, as the node user with the hub folder read-only" "docker compose images -q api
$install
$run -v <a new folder>:/hub/dist sha256:0123abcd npm run build" "$(sed -E 's# -v /[^ ]*:/hub/dist # -v <a new folder>:/hub/dist #' "$work/docker.log")"
check_lacks "never into hub/ itself, where Caddy serves what's there" "-v $work/docker/hub/dist:/hub/dist" "$(cat "$work/docker.log")"
check "what it built is copied into hub/dist" "built|css" "$(cat "$work/docker/hub/dist/wall-room.js")|$(cat "$work/docker/hub/dist/assets/a.css")"
check "and its own folder is gone afterwards" "" "$(sed -n 's/.* -v \([^ ]*\):\/hub\/dist .*/\1/p' "$work/docker.log" | xargs -r ls -d 2> /dev/null)"
check_has "and says where it built" "Built the wall's Preact pages into hub/dist." "$output"
check "it makes node_modules and dist itself first, so Docker never makes them as root" "yes" "$([ -d "$work/docker/hub/node_modules" ] && [ -d "$work/docker/hub/dist" ] && echo yes)"

fresh
output=$(build --watch)
check "the watch installs, then runs the watch with a terminal so Ctrl+C stops it, writing straight into hub/dist (so only watch code you've read)" "docker compose images -q api
$install
$run -v $work/docker/hub/dist:/hub/dist -it sha256:0123abcd npm run watch" "$(cat "$work/docker.log")"
check_has "and says how to stop it" "Stop it with Ctrl+C." "$output"

fresh
output=$(API_IMAGE="" build)
check "with no API image, it stops" "1" "$?"
check "and runs nothing" "docker compose images -q api" "$(cat "$work/docker.log")"
check_has "and says how to start the API" "Start the API with: docker compose up --build --wait api" "$output"

fresh
output=$(DOCKER_FAIL="npm ci" build)
check "a failed install stops it" "1" "$?"
check "before the build" "docker compose images -q api
$install" "$(cat "$work/docker.log")"

fresh
output=$(DOCKER_FAIL="npm run build" build)
check "a failed build fails" "1" "$?"
check "and doesn't say it built" "" "$(grep -c "Built the wall" <<< "$output" | grep -v '^0$')"

fresh
rm "$work/docker/hub/package.json"
output=$(build)
check "with no hub/package.json there's nothing to build" "1" "$?"
check "and nothing runs" "" "$(cat "$work/docker.log")"

fresh
output=$(build --now)
check "anything else is refused" "1" "$?"
check_has "with the usage" "Usage: bash host/hub-build.sh [--watch]" "$output"
check "and nothing runs" "" "$(cat "$work/docker.log")"

fresh
build > /dev/null
build --watch > /dev/null
check "the build and the watch both run, and only the install reaches the network" "2 0" "$(grep -c 'npm run' "$work/docker.log") $(grep 'npm run' "$work/docker.log" | grep -vc -- '--network none')"
check "and the install never runs the packages' install scripts" "2" "$(grep -c 'npm ci --ignore-scripts' "$work/docker.log")"

check "it never gives the container Docker's socket, a privilege, or more than the hub folder" "0" "$(grep -cE 'docker\.sock|--privileged|--network host|-v "\$PWD:|\$PWD/api|\.env' "$script")"

fresh
mkdir -p "$work/docker/hub/dist" && echo old > "$work/docker/hub/dist/wall-room.js"
output=$(FAKE_LINK=yes build)
check "a build that makes a link fails" "1" "$?"
check_has "and says why" "isn't a plain file or folder (a link, say)" "$output"
check "and hub/dist is left as it was, with no link in it for Caddy to follow" "old|0" "$(cat "$work/docker/hub/dist/wall-room.js")|$(find "$work/docker/hub/dist" -type l | wc -l)"

fresh
mkdir -p "$work/docker/hub/dist" && echo old > "$work/docker/hub/dist/wall-room.js"
FAKE_FIFO=yes build > /dev/null
check "a build that makes a pipe fails too, leaving hub/dist as it was" "1|old" "$?|$(cat "$work/docker/hub/dist/wall-room.js")"

fresh
mkdir -p "$work/docker/hub/dist"
ln -s /data/caddy/pki/authorities/local/root.key "$work/docker/hub/dist/old-link.txt"
build > /dev/null
check "a good build replaces hub/dist, so nothing left in it from before, a link included, is still served" "0|0|built" "$?|$(find "$work/docker/hub/dist" -type l | wc -l)|$(cat "$work/docker/hub/dist/wall-room.js")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
