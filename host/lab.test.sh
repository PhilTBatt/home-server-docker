#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
lab="${LAB_COMPOSE:-$repo/compose/docker-compose.lab.yaml}"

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

count() {
  grep -cE "$1" "$lab"
}

check "the lab is its own project, never the real one" "1" "$(grep -cx 'name: home-hub-lab' "$lab")"
check "its services are the stand-in, the API and Caddy" "lab-standin api caddy" "$(awk '/^services:$/ { on = 1; next } /^[a-z]/ { on = 0 } on && /^  [a-z][a-z0-9-]*:$/ { print substr($1, 1, length($1) - 1) }' "$lab" | paste -sd ' ')"
check "it publishes no port" "0" "$(count '^[[:space:]]*(ports|expose):')"
check "no service sets a container name, which would clash with the real stack's" "0" "$(count '^[[:space:]]*container_name:')"
check "nothing uses the host's network, another container's, or extra rights" "0" "$(count '^[[:space:]]*(network_mode|privileged|cap_add|devices|pid|ipc|userns_mode|extra_hosts|group_add|sysctls):')"
check "nothing mounts Docker's socket" "0" "$(grep -c 'docker.sock' "$lab")"
check "every network is internal, with no way out" "lab:true" "$(awk '/^networks:$/ { on = 1; next } /^[a-z]/ { on = 0 } on && /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1); seen[name] = "false"; order[++n] = name } on && /^    internal: true$/ { seen[name] = "true" } END { for (i = 1; i <= n; i++) print order[i] ":" seen[order[i]] }' "$lab" | paste -sd ' ')"
check "and every service is on it and nothing else" "lab lab lab" "$(awk '/^    networks:$/ { on = 1; next } on && /^      - / { print $2; next } on && /^      [a-z][a-z0-9-]*:$/ { print substr($1, 1, length($1) - 1); next } on && /^        / { next } on { on = 0 }' "$lab" | paste -sd ' ')"
check "the stand-in is known on it by a name that can't resolve anywhere else, the one lab/api.env names" "lab-standin.invalid|LAB_STANDIN=http://lab-standin.invalid:8080" "$(awk '/^        aliases:$/ { on = 1; next } on && /^          - / { print $2; next } on { on = 0 }' "$lab" | paste -sd ' ')|$(grep '^LAB_STANDIN=' "$repo/lab/api.env")"
block_lines() {
  awk -v key="$1" '/^  [a-z][a-z0-9-]*:$/ { on = 0 } $0 == "    " key ":" { on = 1; next } on && /^    [a-z_]+:/ { on = 0 } on { print }' "$lab"
}
check "every volume is written in the long form, so the checks below can read it" "0" "$(block_lines volumes | grep -E '^      - ' | grep -vcE '^      - type: (bind|volume)$')"
check "every settings file is written in the long form, with a path" "0|0" "$(grep -cE '^[[:space:]]*env_file:[[:space:]]*[^[:space:]]' "$lab")|$(block_lines env_file | grep -E '^      - ' | grep -vcE '^      - path: ')"
unsafe=$(awk '
  function done() { if (kind == "bind" && !ro) bad++; kind = ""; ro = 0 }
  /^      - type: / { done(); kind = $3; next }
  /^        read_only: true$/ { ro = 1; next }
  /^      - / || /^    [a-z_]+:/ || /^  [a-z]/ { done() }
  END { done(); print bad + 0 }' "$lab")
check "every bind is read-only" "0" "$unsafe"
check "the stand-in and the API have read-only filesystems" "lab-standin api" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^    read_only: true$/ { print name }' "$lab" | paste -sd ' ')"
check "every service has no-new-privileges" "lab-standin api caddy" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^      - no-new-privileges:true$/ { print name }' "$lab" | paste -sd ' ')"
check "the stand-in and the API drop every capability" "lab-standin api" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^      - ALL$/ { print name }' "$lab" | paste -sd ' ')"
check "Caddy drops every default capability but binding its ports (its binary carries that one, so dropping it stops it starting)" "AUDIT_WRITE CHOWN DAC_OVERRIDE FOWNER FSETID KILL MKNOD NET_RAW SETFCAP SETGID SETPCAP SETUID SYS_CHROOT" "$(awk '/^  caddy:$/ { on = 1; next } /^  [a-z]/ { on = 0 } on && /^    cap_drop:$/ { c = 1; next } c && on && /^      - / { print $2; next } { c = 0 }' "$lab" | paste -sd ' ')"
check "the scout volume is the stand-in's home, which the image's node user owns, so a new volume takes that owner" "/home/node|/var/lib/home-hub/scout|/home/node/scout.json" "$(awk '/^        source: lab-scout$/ { getline; print $2 }' "$lab" | paste -sd '|')|$(sed -n 's/^const scoutPath = "\(.*\)";$/\1/p' "$repo/api/src/modules/lab/run.ts")"
check "COMPOSE_PROJECT_NAME isn't set, which would put the lab under another project's name" "" "${COMPOSE_PROJECT_NAME:-}"
binds=$(awk '/^        source: / { print $2 }' "$lab" | grep -v '^lab-' | sort | paste -sd ' ')
check "the only folders it takes from the repo are the lab's own, the API's code, the pages, the Caddyfile and the records, never a real .env or data folder" "../caddy/Caddyfile ../docs/decisions ../hub ../lab/brain ../lab/deals-searches.json ../lab/expiry-items.json" "$binds"
check "every bind from the repo never makes a missing folder" "6 6" "$(awk '/^      - type: bind$/ { b++ } END { print b + 0 }' "$lab") $(count '^          create_host_path: false$')"
check "the API's settings are the lab's own files, never api/.env" "../lab/api.env ../lab/token.env" "$(awk '/^      - path: / { print $3 }' "$lab" | paste -sd ' ')"
check "its images are the lab's own build of the API, never pulled, and the Caddy image the real stack uses" "caddy:2 home-hub-lab-api:lab home-hub-lab-api:lab" "$(awk '/^    image: / { print $2 }' "$lab" | sed -E 's/@sha256:[0-9a-f]{64}$//' | sort | paste -sd ' ')"
check "the stand-in's image is never pulled from anywhere, and the API's is always built here" "pull_policy: never|pull_policy: build" "$(grep -oE 'pull_policy: [a-z]+' "$lab" | paste -sd '|')"
check "the API's writable folders are memory-only and forgotten at each restart" "10" "$(count '^      - /[a-z/]+:uid=1000,gid=1000,mode=0700,size=[0-9]+m$')"
check "the real Caddy image matches the main file's" "$(awk '/^  caddy:$/ { on = 1 } on && /^    image: / { print $2; exit }' "$repo/docker-compose.yaml")" "$(awk '/^  caddy:$/ { on = 1 } on && /^    image: / { print $2; exit }' "$lab")"
settings="$repo/lab/api.env"
check "the lab's settings file says LAB=on and the stand-in's name" "LAB=on LAB_STANDIN=http://lab-standin.invalid:8080" "$(grep -E '^LAB(_STANDIN)?=' "$settings" | paste -sd ' ')"
check "and holds no API token, which is made on the lab" "0" "$(grep -c '^API_TOKEN=' "$settings")"
check "the lab's token file is git-ignored" "1" "$(grep -cx 'lab/token.env' "$repo/.gitignore")"
check "the main compose file never names the lab" "0" "$(grep -c 'lab' "$repo/docker-compose.yaml")"

if [ -z "${LAB_TEST_COPY:-}" ] && docker compose version > /dev/null 2>&1; then
  check "compose reads the lab file on its own, with no top-level .env or api/.env" "0" "$(cd "$repo/compose" && docker compose -p home-hub-lab -f docker-compose.lab.yaml config --quiet > /dev/null 2>&1; echo $?)"
  facts=$(cd "$repo/compose" && docker compose -p home-hub-lab -f docker-compose.lab.yaml config --format json 2> /dev/null | REPO="$repo" python3 -I -c '
import json, os, sys
config = json.load(sys.stdin)
repo = os.environ["REPO"]
allowed = {repo + "/" + one for one in ["lab/brain", "lab/deals-searches.json", "lab/expiry-items.json", "docs/decisions", "hub", "caddy/Caddyfile"]}
bad = []
for name, service in config["services"].items():
    if service.get("ports"): bad.append(name + " ports")
    if service.get("network_mode"): bad.append(name + " network_mode")
    if service.get("privileged"): bad.append(name + " privileged")
    if service.get("cap_add"): bad.append(name + " cap_add")
    for one in service.get("volumes", []):
        if one.get("type") == "bind" and (not one.get("read_only") or one["source"] not in allowed): bad.append(name + " bind " + one.get("target", ""))
        if one.get("type") not in ("bind", "volume"): bad.append(name + " " + str(one.get("type")))
    for one in service.get("env_file", []):
        path = one["path"] if isinstance(one, dict) else one
        if path not in (repo + "/lab/api.env", repo + "/lab/token.env"): bad.append(name + " env_file")
    for network in service.get("networks", {}):
        if not config["networks"][network].get("internal"): bad.append(name + " network " + network)
print(config["name"] + ":" + (" ".join(bad) if bad else "none"))')
  check "and as compose reads it: its own project, no ports or extra rights, every bind read-only and the lab's own, only internal networks" "home-hub-lab:none" "$facts"
  copy=$(mktemp -d)
  mkdir -p "$copy/compose"
  for case in 'ports:\n      - "8080:8080"' 'network_mode: host' 'container_name: api' 'volumes:\n      - ../api/.env:/x' 'env_file: ../api/.env'; do
    sed "0,/^    init: true$/s||    init: true\n    $case|" "$lab" > "$copy/compose/docker-compose.lab.yaml"
    check "the broken copy has the case in it" "1" "$(awk -v a="$(wc -l < "$lab")" -v b="$(wc -l < "$copy/compose/docker-compose.lab.yaml")" 'BEGIN { print (b > a) }')"
    out=$(LAB_COMPOSE="$copy/compose/docker-compose.lab.yaml" LAB_TEST_COPY=1 bash "$0" 2>&1)
    check "a lab file with $(head -1 <<< "$(printf '%b' "$case")") is caught" "1" "$(grep -c '^FAIL' <<< "$out" | awk '{ print ($1 > 0) }')"
  done
  sed 's/^    internal: true$/    internal: false/' "$lab" > "$copy/compose/docker-compose.lab.yaml"
  check "a lab network with a way out is caught" "1" "$(LAB_COMPOSE="$copy/compose/docker-compose.lab.yaml" LAB_TEST_COPY=1 bash "$0" 2>&1 | grep -c '^FAIL: every network is internal')"
  sed 's#source: ../lab/brain#source: ../../hub-memory#' "$lab" > "$copy/compose/docker-compose.lab.yaml"
  check "a lab mount of the real brain is caught" "1" "$(LAB_COMPOSE="$copy/compose/docker-compose.lab.yaml" LAB_TEST_COPY=1 bash "$0" 2>&1 | grep -c '^FAIL: the only folders')"
  awk '/^        source: \.\.\/hub$/ { hub = 1 } hub && /^        read_only: true$/ { hub = 0; next } { print }' "$lab" > "$copy/compose/docker-compose.lab.yaml"
  check "a bind that isn't read-only is caught" "1" "$(LAB_COMPOSE="$copy/compose/docker-compose.lab.yaml" LAB_TEST_COPY=1 bash "$0" 2>&1 | grep -c '^FAIL: every bind is read-only')"
  check "a COMPOSE_PROJECT_NAME left set is caught" "1" "$(COMPOSE_PROJECT_NAME=docker LAB_TEST_COPY=1 bash "$0" 2>&1 | grep -c "^FAIL: COMPOSE_PROJECT_NAME isn't set")"
  rm -rf "$copy"
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
