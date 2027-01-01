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
if [ -n "${DOCKER_WAITS:-}" ] && [[ "$*" == *"$DOCKER_WAITS"* ]]; then
  trap 'exit 1' INT
  touch "$DOCKER_LOG.waiting"
  for _ in $(seq 50); do sleep 0.1 & wait $!; done
fi
if [[ -n "${PACKAGES:-}" && "$*" == *" npm ci "* ]]; then
  kept=$(sed -n 's/.* -v \([^ ]*\):\/hub\/node_modules .*/\1/p' <<< "$*")
  find "$kept" -mindepth 1 -delete
  mkdir -p "$kept/esbuild" "$kept/preact"
  echo code > "$kept/esbuild/index.js"
  [ "$PACKAGES" = half ] && exit 1
  echo code > "$kept/preact/index.js"
fi
if [ -s "${FAIL_ONCE:-/dev/null}" ] && [[ "$*" == *"$(cat "$FAIL_ONCE")"* ]]; then : > "$FAIL_ONCE"; exit 1; fi
if [[ "$*" == *":/hub:ro "* && "$*" == *":/hub/dist "* ]]; then
  pages=$(sed -n 's/.* -v \([^ ]*\):\/hub:ro .*/\1/p' <<< "$*")
  [ -d "$pages/dist" ] || { echo "mkdirat /hub/dist: read-only file system" >&2; exit 127; }
fi
if [[ "$*" == *" npm run build"* ]]; then
  out=$(sed -n 's/.* -v \([^ ]*\):\/hub\/dist .*/\1/p' <<< "$*")
  [ -n "${FAKE_EMPTY:-}" ] && exit 0
  mkdir -p "$out/assets" && echo built > "$out/wall-room.js" && echo css > "$out/assets/a.css" && touch -d "2026-12-01 08:00:00.123456 UTC" "$out/assets/a.css"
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
whole="$run sha256:0123abcd npx --no-install esbuild --version"

fresh
output=$(build)
check "it builds" "0" "$?"
check "with the API's own image, found by asking Compose, installing the pinned packages without their install scripts (only node_modules writable), then building with no network into a folder of its own outside hub/, as the node user with the hub folder read-only" "docker compose images -q api
$install
$whole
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
$whole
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
check "once it's been tried twice, before the build" "docker compose images -q api
$install
$install" "$(cat "$work/docker.log")"
check_has "saying so" "The pages' packages couldn't be installed, and that was tried twice, so hub/dist wasn't changed. What went wrong is above: if it's about the network, check the internet. Then run: bash host/hub-build.sh" "$output"

fresh
echo "esbuild --version" > "$work/fail-once"
output=$(FAIL_ONCE="$work/fail-once" build)
check "an install npm calls fine, but that left esbuild's own package out, is done once more and the build carries on" "0|docker compose images -q api
$install
$whole
$install
$whole
$run -v <a new folder>:/hub/dist sha256:0123abcd npm run build" "$?|$(sed -E 's# -v /[^ ]*:/hub/dist # -v <a new folder>:/hub/dist #' "$work/docker.log")"
fresh
output=$(DOCKER_FAIL="esbuild --version" build)
check "and when it's still missing, nothing is built and hub/dist is left alone" "1|0|no" "$?|$(grep -c 'npm run build' "$work/docker.log")|$([ -e "$work/docker/hub/dist" ] && echo yes || echo no)"
fresh
rm -f "$work/docker.log.waiting"
(cd "$work" && PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" API_IMAGE=sha256:0123abcd DOCKER_WAITS="npm ci" exec setsid --wait env --default-signal=INT bash docker/host/hub-build.sh) > "$work/stopped.out" 2>&1 < /dev/null &
stopping=$!
for _ in $(seq 300); do [ -e "$work/docker.log.waiting" ] && break; sleep 0.1; done
kill -INT -- "-$(pgrep -f '^bash docker/host/hub-build.sh$' | while read -r one; do [ "$(readlink "/proc/$one/cwd")" = "$work/docker" ] && echo "$one"; done | head -n 1)"
wait "$stopping"
check "Ctrl+C while they're being installed stops there, and isn't taken for a package that didn't arrive" "130|1|" "$?|$(grep -c ' npm ci ' "$work/docker.log")|$(cat "$work/stopped.out")"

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
check "and each file keeps the time the build gave it, which is how Caddy knows a small copy is of the file as it is now" "$(date -d "2026-12-01 08:00:00 UTC" +%s).123456" "$(stat -c %.6Y "$work/docker/hub/dist/assets/a.css")"

old_pages() {
  fresh
  mkdir -p "$work/docker/hub/dist" && echo old > "$work/docker/hub/dist/wall-room.js"
}
now_served() {
  echo "$(cat "$work/docker/hub/dist/wall-room.js" 2> /dev/null)|$(ls "$work/docker/hub" | paste -sd ' ')"
}

old_pages
output=$(DOCKER_FAIL="npm run build" build)
check "a build that fails leaves the old pages up" "old|dist node_modules package.json" "$(now_served)"
old_pages
output=$(FAKE_EMPTY=yes build)
check "so does one that makes nothing" "1|The build made no files, so hub/dist wasn't changed.|old|dist node_modules package.json" "$?|$(tail -n 1 <<< "$output")|$(now_served)"
cat > "$work/bin/cp" <<'FAKE'
#!/bin/bash
[ -n "${CP_FAIL:-}" ] || exec /bin/cp "$@"
echo half > "${@: -1}/wall-room.js"
exit 1
FAKE
cat > "$work/bin/mv" <<'FAKE'
#!/bin/bash
if [ -n "${MV_LOG:-}" ]; then echo "$* with $(ls hub | paste -sd ' ')" >> "$MV_LOG"; fi
if [ -n "${MV_FAIL:-}" ] && [ "$1" = "$MV_FAIL" ]; then exit 1; fi
exec /bin/mv "$@"
FAKE
chmod +x "$work/bin/cp" "$work/bin/mv"
old_pages
output=$(CP_FAIL=yes build)
check "a disk that fills part way through the copy leaves the old pages up, and nothing half-copied behind" "1|The new pages couldn't be copied in (is the disk full?), so hub/dist wasn't changed.|old|dist node_modules package.json" "$?|$(tail -n 1 <<< "$output")|$(now_served)"
for step in hub/dist hub/dist.next; do
  old_pages
  output=$(MV_FAIL="$step" build)
  check "and so does a swap that fails ($step)" "1|The new pages couldn't be put in place of the old ones, so hub/dist wasn't changed.|old|dist node_modules package.json" "$?|$(tail -n 1 <<< "$output")|$(now_served)"
done
old_pages
mkdir -p "$work/docker/hub/dist.next" "$work/docker/hub/dist.old"
echo stale > "$work/docker/hub/dist.next/stale.js"
MV_LOG="$work/mv.log" build > /dev/null
check "a good build is whole beside the old pages before it takes their place, which is two renames" "built|dist node_modules package.json|hub/dist hub/dist.old with dist dist.next node_modules package.json;hub/dist.next hub/dist with dist.next dist.old node_modules package.json;" "$(now_served)|$(tr '\n' ';' < "$work/mv.log")"
check "with nothing in it from a build that was cut short before" "assets wall-room.js" "$(ls "$work/docker/hub/dist" | paste -sd ' ')"
open_pages() {
  old_pages
  echo "the 3D view as it was" > "$work/docker/hub/dist/chunk-OLD.js"
  touch -d "2026-01-01 08:00 UTC" "$work/docker/hub/dist/chunk-OLD.js"
  echo older > "$work/docker/hub/dist/chunk-link-target"
  ln -s chunk-link-target "$work/docker/hub/dist/chunk-LINK.js"
}
kept() { ls "$work/docker/hub/dist" | grep -c '^chunk-OLD.js$'; }
open_pages
build > /dev/null
check "a part an open page may still ask for by its old name is kept when an update replaces it, however long ago it was built, and nothing else is" "0|the 3D view as it was|built|assets chunk-OLD.js wall-room.js" "$?|$(cat "$work/docker/hub/dist/chunk-OLD.js")|$(cat "$work/docker/hub/dist/wall-room.js")|$(ls "$work/docker/hub/dist" | paste -sd ' ')"
noted=$(cat "$work/docker/hub/dist/.older")
sed -i -E 's/^[0-9]+/'"$(($(date +%s) - 13 * 86400))"'/' "$work/docker/hub/dist/.older"
aged=$(cat "$work/docker/hub/dist/.older")
build > /dev/null
check "it's still there 13 days after it was replaced, with the day it was replaced unchanged by another build" "1|$aged" "$(kept)|$(cat "$work/docker/hub/dist/.older")"
sed -i -E 's/^[0-9]+/'"$(($(date +%s) - 15 * 86400))"'/' "$work/docker/hub/dist/.older"
build > /dev/null
check "and gone 15 days after, with no note left" "0|no" "$(kept)|$([ -e "$work/docker/hub/dist/.older" ] && echo yes || echo no)"
check "the note says when it was replaced and its name" "1" "$(grep -cE '^[0-9]{10} chunk-OLD\.js$' <<< "$noted")"
open_pages
echo "nonsense chunk-OLD.js" > "$work/docker/hub/dist/.older"
build > /dev/null
check "a note that can't be read keeps the file" "0|1" "$?|$(kept)"
open_pages
cat > "$work/bin/cp" <<'FAKE'
#!/bin/bash
[[ -n "${CP_OLD_FAIL:-}" && "$*" == *chunk-OLD.js* ]] && exit 1
exec /bin/cp "$@"
FAKE
output=$(CP_OLD_FAIL=yes build)
check "a disk that fills while they're copied leaves the old pages up" "1|The old pages' files couldn't be copied across (is the disk full?), so hub/dist wasn't changed.|old|dist node_modules package.json" "$?|$(tail -n 1 <<< "$output")|$(now_served)"

fresh
mkdir -p "$work/docker/hub/dist.old" && echo old > "$work/docker/hub/dist.old/wall-room.js"
output=$(DOCKER_FAIL="npm ci" build)
check "if the server went off between the two renames, the next build puts the old pages back first" "old|dist node_modules package.json" "$(now_served)"
fresh
output=$(DOCKER_FAIL="npm ci" build)
check "with nothing built before, a build that fails leaves no empty hub/dist, so the next update tries again" "|node_modules package.json" "$(now_served)"
check "git leaves both folders alone if one is ever left behind" "2" "$(git -C "$(dirname "$script")" check-ignore ../hub/dist.next/x ../hub/dist.old/x | wc -l)"

installs_after() {
  fresh
  echo '{"lockfileVersion":3}' > "$work/docker/hub/package-lock.json"
  mkdir -p "$work/docker/api"
  echo 'FROM node:26-alpine@sha256:one' > "$work/docker/api/Dockerfile"
  PACKAGES=yes build > /dev/null
  : > "$work/docker.log"
  (cd "$work/docker" && eval "$1")
  output=$(PACKAGES=yes build)
  echo "$?|$(grep -c ' npm ci ' "$work/docker.log")|$(grep -c ' npm run build' "$work/docker.log")"
}
check "packages that are here just as they were installed aren't installed again, and the pages are still built" "0|0|1" "$(installs_after true)"
installs_after true > /dev/null
check "though the builder is still started first, to see that it works" "docker compose images -q api
$whole
$run -v <a new folder>:/hub/dist sha256:0123abcd npm run build" "$(sed -E 's# -v /[^ ]*:/hub/dist # -v <a new folder>:/hub/dist #' "$work/docker.log")"
output=$(PACKAGES=yes build)
check_has "it says so" "The pages' packages are already here, just as they were installed for this package-lock.json, so they aren't installed again." "$output"
check_has "and that it built" "Built the wall's Preact pages into hub/dist." "$output"
check "a changed lock file installs them again" "0|1|1" "$(installs_after 'echo more >> hub/package-lock.json')"
check "so does a changed package.json" "0|1|1" "$(installs_after 'echo more >> hub/package.json')"
check "and a newer Node" "0|1|1" "$(installs_after 'echo "FROM node:26-alpine@sha256:two" > api/Dockerfile')"
check "a package that's gone installs them again" "0|1|1" "$(installs_after 'rm -r hub/node_modules/preact')"
check "so does one file that's gone" "0|1|1" "$(installs_after 'rm hub/node_modules/preact/index.js')"
check "one that's changed to the same size" "0|1|1" "$(installs_after 'echo CODE > hub/node_modules/preact/index.js')"
check "and one that wasn't there" "0|1|1" "$(installs_after 'echo x > hub/node_modules/preact/more.js')"
check "with no lock file it's always installed" "0|1|1" "$(installs_after 'rm hub/package-lock.json')"
check "and with the note gone" "0|1|1" "$(installs_after 'rm hub/node_modules/.installed')"
check "a note that's a link isn't believed" "0|1|1" "$(installs_after 'mv hub/node_modules/.installed hub/note; ln -s ../note hub/node_modules/.installed')"
installs_after true > /dev/null
: > "$work/docker.log"
echo "esbuild --version" > "$work/fail-once"
FAIL_ONCE="$work/fail-once" PACKAGES=yes build > /dev/null
check "packages that look right but can't start the builder are installed again" "0|1|1" "$?|$(grep -c ' npm ci ' "$work/docker.log")|$(grep -c ' npm run build' "$work/docker.log")"
installs_after true > /dev/null
echo more >> "$work/docker/hub/package-lock.json"
PACKAGES=half build > /dev/null
check "an install that stops half way leaves no note, so what it left is never taken for whole" "1|no|1" "$?|$([ -e "$work/docker/hub/node_modules/.installed" ] && echo yes || echo no)|$(ls "$work/docker/hub/node_modules" | grep -c esbuild)"
: > "$work/docker.log"
PACKAGES=yes build > /dev/null
check "and the next build installs them" "0|1" "$?|$(grep -c ' npm ci ' "$work/docker.log")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
