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
  local file="$1" designer networks others
  designer=$(service "$file" openscad)
  networks=$(sed -n '/^networks:$/,$p' "$file")
  [ -n "$designer" ] || { echo "there's no openscad service"; return; }
  [ "$(value build "$designer")" = "./openscad" ] || echo "it isn't built from its own folder"
  [ "$(grep -c -e '^    image:' -e '^    pull_policy:' <<< "$designer")" = 0 ] || echo "it names an image"
  [ "$(grep -c -e 'ports:' -e 'expose:' -e 'network_mode' <<< "$designer")" = 0 ] || echo "it publishes a port or leaves its network"
  [ "$(grep -c -e 'volumes:' -e 'volumes_from:' -e 'source:' -e 'configs:' -e 'secrets:' -e 'docker.sock' <<< "$designer")" = 0 ] || echo "it's given a folder or a file"
  [ "$(grep -c -e 'env_file:' -e 'environment:' <<< "$designer")" = 0 ] || echo "it's given settings"
  [ "$(grep -c -e 'devices:' -e 'privileged' -e 'cap_add' -e 'group_add' -e 'pid:' -e 'ipc:' -e 'extra_hosts' -e 'dns:' -e 'links:' -e 'depends_on:' -e 'sysctls:' -e 'profiles:' -e 'command:' -e 'entrypoint:' <<< "$designer")" = 0 ] || echo "it has an extra right or setting"
  [ "$(value read_only "$designer")" = "true" ] || echo "its filesystem can be written"
  [ "$(block cap_drop "$designer")" = "- ALL" ] || echo "it keeps Linux capabilities"
  [ "$(block security_opt "$designer")" = "- no-new-privileges:true" ] || echo "it could gain privileges"
  [ "$(value user "$designer")" = "node" ] || echo "it doesn't run as node"
  [ "$(value init "$designer")" = "true" ] || echo "it has no init to reap what a killed render leaves"
  grep -qE '^    mem_limit: [1-9][0-9]{0,3}m$' <<< "$designer" || echo "it has no memory limit"
  [ "$(value memswap_limit "$designer")" = "$(value mem_limit "$designer")" ] || echo "it may use swap past its memory limit"
  grep -qE '^    cpus: [0-9](\.[0-9]+)?$' <<< "$designer" || echo "it has no CPU limit"
  grep -qE '^    pids_limit: [1-9][0-9]{0,2}$' <<< "$designer" || echo "it has no limit on processes"
  grep -qxE -e '- /scratch:size=[1-9][0-9]{0,2}m,mode=0700,uid=1000,gid=1000,noexec,nosuid,nodev' <<< "$(block tmpfs "$designer")" || echo "its scratch folder isn't one small memory-only folder nothing can be run from"
  [ "$(block networks "$designer")" = "- designer" ] || echo "it's on a network other than its own"
  [ "$(value restart "$designer")" = "unless-stopped" ] || echo "it doesn't come back as the others do"
  [ "$(grep -A1 '^    healthcheck:$' <<< "$designer" | tail -n 1)" = '      test: ["CMD", "node", "/app/server.mjs", "health"]' ] || echo "its healthcheck isn't its own script run directly"
  [ "$(awk '$0 == "  designer:" {on=1; print; next} on && /^  [^ ]/ {exit} on' <<< "$networks" | paste -sd '|')" = "  designer:|    internal: true|    driver_opts:|      com.docker.network.bridge.gateway_mode_ipv4: isolated" ] || echo "its network has a way out"
  others=$(awk '/^  [a-z]/ {name=$1} /^    networks:$/ {net=1; next} /^    [a-z]/ {net=0} net && /^      - designer$/ {print name}' <(sed -n '/^services:$/,/^networks:$/p' "$file") | paste -sd ' ')
  [ "$others" = "api: openscad:" ] || echo "its network is shared with more than the API"
}

compose="$repo/docker-compose.yaml"
check "the designer's service keeps every rule" "" "$(faults "$compose")"

broken() {
  cp "$compose" "$work/compose.yaml"
  python3 -I - "$work/compose.yaml" "$1" "$2" <<'PY'
import sys
path, old, new = sys.argv[1], sys.argv[2].replace("\\n", "\n"), sys.argv[3].replace("\\n", "\n")
text = open(path).read()
start = text.index("\n  openscad:\n")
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

check "an image line is caught" "it names an image" "$(broken '    build: ./openscad\n' '    build: ./openscad\n    image: openscad/openscad:latest\n')"
check "another build folder is caught" "it isn't built from its own folder" "$(broken '    build: ./openscad\n' '    build: ./api\n')"
check "a published port is caught" "it publishes a port or leaves its network" "$(broken '    user: node\n' '    user: node\n    ports:\n      - "8080:8080"\n')"
check "the server's own network is caught" "it publishes a port or leaves its network" "$(broken '    user: node\n' '    user: node\n    network_mode: host\n')"
check "a mounted folder is caught" "it's given a folder or a file" "$(broken '    user: node\n' '    user: node\n    volumes:\n      - ./api/data:/data\n')"
check "a settings file is caught" "it's given settings" "$(broken '    user: node\n' '    user: node\n    env_file:\n      - ./api/.env\n')"
check "an added capability is caught" "it has an extra right or setting" "$(broken '    user: node\n' '    user: node\n    cap_add:\n      - SYS_ADMIN\n')"
check "a profile, which would leave it out of an ordinary start, is caught" "it has an extra right or setting" "$(broken '    user: node\n' '    user: node\n    profiles:\n      - designer\n')"
check "a writable filesystem is caught" "its filesystem can be written" "$(broken '    read_only: true\n' '    read_only: false\n')"
check "and so is the line gone" "its filesystem can be written" "$(broken '    read_only: true\n' '')"
check "kept capabilities are caught" "it keeps Linux capabilities" "$(broken '    cap_drop:\n      - ALL\n' '    cap_drop:\n      - NET_RAW\n')"
check "a way to gain privileges is caught" "it could gain privileges" "$(broken '      - no-new-privileges:true\n' '      - seccomp:unconfined\n')"
check "root is caught" "it doesn't run as node" "$(broken '    user: node\n' '    user: root\n')"
check "no init is caught" "it has no init to reap what a killed render leaves" "$(broken '    init: true\n' '')"
check "no memory limit is caught, and with it the swap line that no longer matches" "it has no memory limit|it may use swap past its memory limit" "$(broken '    mem_limit: 768m\n' '' | paste -sd '|')"
check "swap past the limit is caught" "it may use swap past its memory limit" "$(broken '    memswap_limit: 768m\n' '    memswap_limit: 4g\n')"
check "no CPU limit is caught" "it has no CPU limit" "$(broken '    cpus: 1.5\n' '')"
check "no process limit is caught" "it has no limit on processes" "$(broken '    pids_limit: 64\n' '')"
check "a scratch folder things can be run from is caught" "its scratch folder isn't one small memory-only folder nothing can be run from" "$(broken ',noexec,nosuid,nodev' ',nosuid,nodev')"
check "a scratch folder with no size is caught" "its scratch folder isn't one small memory-only folder nothing can be run from" "$(broken '/scratch:size=96m,' '/scratch:')"
check "a second memory folder is caught" "its scratch folder isn't one small memory-only folder nothing can be run from" "$(broken '    tmpfs:\n' '    tmpfs:\n      - /tmp\n')"
check "the default network is caught" "it's on a network other than its own" "$(broken '      - designer\n' '      - designer\n      - default\n')"
check "no restart is caught" "it doesn't come back as the others do" "$(broken '    restart: unless-stopped\n' '')"
check "a healthcheck through a shell is caught" "its healthcheck isn't its own script run directly" "$(broken 'test: ["CMD", "node", "/app/server.mjs", "health"]' 'test: ["CMD-SHELL", "node /app/server.mjs health"]')"
check "a network that isn't internal is caught" "its network has a way out" "$(broken '  designer:\n    internal: true\n' '  designer:\n    internal: false\n')"
check "a network without the isolated gateway is caught" "its network has a way out" "$(broken '  designer:\n    internal: true\n    driver_opts:\n      com.docker.network.bridge.gateway_mode_ipv4: isolated' '  designer:\n    internal: true')"
check "another service on its network is caught" "its network is shared with more than the API" "$(broken '@    networks:\n      - speech\n' '    networks:\n      - speech\n      - designer\n')"
check "the API off its network is caught" "its network is shared with more than the API" "$(broken '@      - jarvis\n      - designer\n' '      - jarvis\n')"
check "no service at all is caught" "there's no openscad service" "$(sed 's/^  openscad:$/  designer-gone:/' "$compose" > "$work/compose.yaml"; faults "$work/compose.yaml")"

dockerfile="$repo/openscad/Dockerfile"
node_pin=$(grep -m1 -o 'node:26-alpine@sha256:[0-9a-f]\{64\}' "$repo/api/Dockerfile")
check "the image is built from the same pinned Node image as the API, so there's no new image to pin" "FROM $node_pin" "$(grep '^FROM' "$dockerfile")"
check "it adds one package, OpenSCAD 2021.01 from Alpine, keeping no package list" "RUN apk add --no-cache 'openscad=~2021.01'" "$(grep -e 'apk' -e 'apt-get' -e 'npm' -e 'curl' -e 'wget' "$dockerfile")"
check "it copies in its one script and nothing else" "COPY server.mjs ./" "$(grep -e '^COPY' -e '^ADD' "$dockerfile")"
check "it runs as node, with the script as its command and no shell" 'USER node|CMD ["node", "/app/server.mjs"]' "$(grep -e '^USER' -e '^CMD' -e '^ENTRYPOINT' "$dockerfile" | paste -sd '|')"
check "the folder holds the Dockerfile, its ignore file and the script, so nothing else can reach the image" ".dockerignore Dockerfile server.mjs" "$(git -C "$repo" ls-files --cached --others --exclude-standard openscad | sed 's|^openscad/||' | sort | paste -sd ' ')"
check "the script takes no package" "0" "$(grep -cE "from \"[^n.]|require\(" "$repo/openscad/server.mjs")"
check "and listens on the port the API asks" "1|1" "$(grep -c '^export const designerPort = 8080;$' "$repo/openscad/server.mjs")|$(grep -c '^export const designerUrl = "http://openscad:8080";$' "$repo/api/src/modules/design/render.ts")"
check "the script starts OpenSCAD with spawn and a list of arguments, never a shell" 'import { spawn } from "node:child_process";|0' "$(grep 'child_process' "$repo/openscad/server.mjs")|$(grep -cE 'shell:|"sh"|/bin/sh|bash' "$repo/openscad/server.mjs")"
check "the wall's security page counts its network among the isolated ones" "1" "$(grep -c '^export const isolatedNetworks = \[.*"designer".*\];$' "$repo/api/src/modules/wall/security.ts")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
