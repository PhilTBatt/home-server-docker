#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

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

service() {
  awk -v name="$2" '$0 == "  " name ":" {on=1; next} on && /^  [a-z]/ {on=0} on && /^[a-z]/ {on=0} on' <(sed -n '/^services:$/,/^networks:$/p' "$1")
}

block() {
  awk -v key="$1" '$0 == "    " key ":" {on=1; next} on && /^    [a-z]/ {on=0} on' <<< "$2" | sed 's/^ *//' | paste -sd '|'
}

value() {
  sed -n "s/^    $1: //p" <<< "$2" | paste -sd '|'
}

faults() {
  local file="$1" evolver networks others
  evolver=$(service "$file" robots)
  networks=$(sed -n '/^networks:$/,$p' "$file")
  [ -n "$evolver" ] || { echo "there's no robots service"; return; }
  [ "$(value build "$evolver")" = "./robots" ] || echo "it isn't built from its own folder"
  [ "$(grep -c -e '^    image:' -e '^    pull_policy:' <<< "$evolver")" = 0 ] || echo "it names an image"
  [ "$(grep -c -e 'ports:' -e 'expose:' -e 'network_mode' <<< "$evolver")" = 0 ] || echo "it publishes a port or leaves its network"
  [ "$(grep -c -e 'volumes:' -e 'volumes_from:' -e 'source:' -e 'configs:' -e 'secrets:' -e 'tmpfs:' -e 'docker.sock' <<< "$evolver")" = 0 ] || echo "it's given a folder or a file"
  [ "$(grep -c -e 'env_file:' -e 'environment:' <<< "$evolver")" = 0 ] || echo "it's given settings"
  [ "$(grep -c -e 'devices:' -e 'privileged' -e 'cap_add' -e 'group_add' -e 'pid:' -e 'ipc:' -e 'extra_hosts' -e 'dns:' -e 'links:' -e 'depends_on:' -e 'sysctls:' -e 'profiles:' -e 'command:' -e 'entrypoint:' <<< "$evolver")" = 0 ] || echo "it has an extra right or setting"
  [ "$(value read_only "$evolver")" = "true" ] || echo "its filesystem can be written"
  [ "$(block cap_drop "$evolver")" = "- ALL" ] || echo "it keeps Linux capabilities"
  [ "$(block security_opt "$evolver")" = "- no-new-privileges:true" ] || echo "it could gain privileges"
  [ "$(value user "$evolver")" = "node" ] || echo "it doesn't run as node"
  [ "$(value init "$evolver")" = "true" ] || echo "it has no init to reap a stopped worker"
  grep -qE '^    mem_limit: (25[6-9]|2[6-9][0-9]|[3-4][0-9]{2}|50[0-9]|51[0-2])m$' <<< "$evolver" || echo "its memory limit isn't between 256 and 512 MB"
  [ "$(value memswap_limit "$evolver")" = "$(value mem_limit "$evolver")" ] || echo "it may use swap past its memory limit"
  [ "$(value cpus "$evolver")" = "1" ] || echo "it may use more than one processor"
  [ "$(value cpu_shares "$evolver")" = "2" ] || echo "it isn't at the lowest priority"
  grep -qE '^    pids_limit: [1-9][0-9]?$' <<< "$evolver" || echo "it has no limit on processes"
  [ "$(block networks "$evolver")" = "- evolver" ] || echo "it's on a network other than its own"
  [ "$(value restart "$evolver")" = "unless-stopped" ] || echo "it doesn't come back as the others do"
  [ "$(grep -A1 '^    healthcheck:$' <<< "$evolver" | tail -n 1)" = '      test: ["CMD", "node", "/app/dist/main.js", "health"]' ] || echo "its healthcheck isn't its own script run directly"
  [ "$(awk '$0 == "  evolver:" {on=1; print; next} on && /^  [^ ]/ {exit} on' <<< "$networks" | paste -sd '|')" = "  evolver:|    internal: true|    driver_opts:|      com.docker.network.bridge.gateway_mode_ipv4: isolated" ] || echo "its network has a way out"
  others=$(awk '/^  [a-z]/ {name=$1} /^    networks:$/ {net=1; next} /^    [a-z]/ {net=0} net && /^      - evolver$/ {print name}' <(sed -n '/^services:$/,/^networks:$/p' "$file") | paste -sd ' ')
  [ "$others" = "api: robots:" ] || echo "its network is shared with more than the API"
}

compose="$repo/docker-compose.yaml"
check "the evolver's service keeps every rule" "" "$(faults "$compose")"

broken() {
  cp "$compose" "$work/compose.yaml"
  python3 -I - "$work/compose.yaml" "$1" "$2" <<'PY'
import sys
path, old, new = sys.argv[1], sys.argv[2].replace("\\n", "\n"), sys.argv[3].replace("\\n", "\n")
text = open(path).read()
start = text.index("\n  robots:\n")
if old.startswith("@"):
    old = old[1:]
    start = 0
at = text.find(old, start)
if at < 0:
    sys.exit("nothing to break: " + old)
open(path, "w").write(text[:at] + new + text[at + len(old):])
PY
  faults "$work/compose.yaml"
}

check "an image line is caught" "it names an image" "$(broken '    build: ./robots\n' '    build: ./robots\n    image: node:latest\n')"
check "another build folder is caught" "it isn't built from its own folder" "$(broken '    build: ./robots\n' '    build: ./api\n')"
check "a published port is caught" "it publishes a port or leaves its network" "$(broken '    user: node\n' '    user: node\n    ports:\n      - "8080:8080"\n')"
check "the server's own network is caught" "it publishes a port or leaves its network" "$(broken '    user: node\n' '    user: node\n    network_mode: host\n')"
check "a mounted folder is caught" "it's given a folder or a file" "$(broken '    user: node\n' '    user: node\n    volumes:\n      - ./api/data:/data\n')"
check "a settings file is caught" "it's given settings" "$(broken '    user: node\n' '    user: node\n    env_file:\n      - ./api/.env\n')"
check "an added capability is caught" "it has an extra right or setting" "$(broken '    user: node\n' '    user: node\n    cap_add:\n      - SYS_NICE\n')"
check "a writable filesystem is caught" "its filesystem can be written" "$(broken '    read_only: true\n' '    read_only: false\n')"
check "kept capabilities are caught" "it keeps Linux capabilities" "$(broken '    cap_drop:\n      - ALL\n' '    cap_drop:\n      - NET_RAW\n')"
check "a way to gain privileges is caught" "it could gain privileges" "$(broken '      - no-new-privileges:true\n' '      - seccomp:unconfined\n')"
check "root is caught" "it doesn't run as node" "$(broken '    user: node\n' '    user: root\n')"
check "no init is caught" "it has no init to reap a stopped worker" "$(broken '    init: true\n' '')"
check "a bigger memory limit is caught" "its memory limit isn't between 256 and 512 MB|it may use swap past its memory limit" "$(broken '    mem_limit: 512m\n' '    mem_limit: 2048m\n' | paste -sd '|')"
check "no memory limit is caught" "its memory limit isn't between 256 and 512 MB|it may use swap past its memory limit" "$(broken '    mem_limit: 512m\n' '' | paste -sd '|')"
check "swap past the limit is caught" "it may use swap past its memory limit" "$(broken '    memswap_limit: 512m\n' '    memswap_limit: 2g\n')"
check "a second processor is caught" "it may use more than one processor" "$(broken '    cpus: 1\n' '    cpus: 2\n')"
check "an ordinary priority is caught" "it isn't at the lowest priority" "$(broken '    cpu_shares: 2\n' '')"
check "no limit on processes is caught" "it has no limit on processes" "$(broken '    pids_limit: 32\n' '')"
check "the default network is caught" "it's on a network other than its own" "$(broken '    networks:\n      - evolver\n' '    networks:\n      - evolver\n      - default\n')"
check "a network with a way out is caught" "its network has a way out" "$(broken '@  evolver:\n    internal: true\n' '  evolver:\n    internal: false\n')"
check "another service on its network is caught" "its network is shared with more than the API" "$(broken '@      - jarvis\n      - designer\n      - evolver\n' '      - jarvis\n      - designer\n      - evolver\n    labels:\n      - x\n\n  spare:\n    image: x\n    networks:\n      - evolver\n')"
check "a different healthcheck is caught" "its healthcheck isn't its own script run directly" "$(broken '      test: ["CMD", "node", "/app/dist/main.js", "health"]' '      test: ["CMD-SHELL", "wget -q localhost:8080/health"]')"

update="$repo/host/hub-update.sh"
check "an update builds the evolver's image when its folder changes, before anything running is touched, and starts the new one" "1|1" "$(grep -c "if grep -q '^robots/' <<< \"\$changed\"; then steps+=(\"docker compose build robots\"); fi" "$update")|$(grep -c "if grep -q '^robots/' <<< \"\$changed\"; then steps+=(\"docker compose up -d robots\"); fi" "$update")"
check "its build comes before the first step that starts anything" "yes" "$(awk '/docker compose build robots/ && !build { build = NR } /docker compose up -d"\)/ && !up { up = NR } END { print (build > 0 && up > 0 && build < up) ? "yes" : "no" }' "$update")"
check "git ignores what npm and the build leave in its folder" "2" "$(grep -c -x -e 'robots/node_modules/' -e 'robots/dist/' "$repo/.gitignore")"
check "its Dockerfile pulls the same pinned Node image as the API's, twice" "2" "$(grep -c -F "$(sed -n 's/^FROM \([^ ]*\).*/\1/p' "$repo/api/Dockerfile" | head -n 1)" "$repo/robots/Dockerfile")"

echo "$passed passed, $failed failed"
[ "$failed" = 0 ]
