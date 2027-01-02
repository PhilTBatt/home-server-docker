#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
compose="$repo/docker-compose.yaml"
services="$repo/homepage/config/services.yaml"
shopt -s nullglob
addons=("$repo"/compose/*.yaml "$repo"/compose/*.yml)
others=()
for file in "$repo"/compose.yaml "$repo"/compose.yml; do [ -f "$file" ] && others+=("$file"); done
everyfile=("$compose" "${others[@]}" "${addons[@]}")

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

published() {
  awk -v want="$1" '
    /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1); inports = 0; next }
    name == want && /^    ports:$/ { inports = 1; next }
    inports && /^      - / { line = $0; sub(/^      - /, "", line); gsub(/"/, "", line); print line; next }
    inports && !/^      - / { inports = 0 }
  ' "$compose" | paste -sd ' '
}

check "AdGuard publishes DNS only, not its admin page" "53:53/tcp 53:53/udp" "$(published adguard)"
check "Caddy publishes 80 and 443" "80:80 443:443" "$(published caddy)"
check "Jellyfin keeps 8096 for TV apps" "8096:8096" "$(published jellyfin)"
check "qBittorrent publishes only the torrent port, not its web page" "6881:6881 6881:6881/udp" "$(published qbittorrent)"
check "Beszel's page is only on the server itself, for its agent" "127.0.0.1:8090:8090" "$(published beszel)"
for name in homepage kuma prowlarr sonarr radarr seerr byparr api beszel-agent; do
  check "$name publishes nothing, so it's only reached through Caddy" "" "$(published "$name")"
done

all=$(awk '/^    ports:$/ { on = 1; next } on && /^      - / { line = $0; sub(/^      - /, "", line); gsub(/"/, "", line); print line; next } on { on = 0 }' "$compose" | LC_ALL=C sort | paste -sd ' ')
check "nothing else in the compose file publishes a port" "127.0.0.1:8090:8090 443:443 53:53/tcp 53:53/udp 6881:6881 6881:6881/udp 8096:8096 80:80" "$all"
check "Beszel's links point at its .home name" "1" "$(grep -cx '      APP_URL: http://metrics.home' "$compose")"
check "only those five services have a ports list, each written as a list" "5" "$(grep -cE '^[[:space:]]*ports:' "$compose")"
check "no ports list is written on one line, where the check above can't read it" "0" "$(grep -cE '^[[:space:]]*ports:[[:space:]]*[^[:space:]#]' "$compose")"
check "no port uses the long form" "0" "$(grep -cE '^[[:space:]]*(- )?(published|host_ip):' "$compose")"
hosts=$(for file in "${everyfile[@]}"; do awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^    network_mode: *"?host"?$/ { print name }' "$file"; done | paste -sd ' ')
check "only the Beszel agent uses the server's own network" "beszel-agent" "$hosts"
written=0
for file in "${everyfile[@]}"; do written=$((written + $(grep -cE "^[[:space:]]*network_mode:[[:space:]]*['\"]?host" "$file"))); done
check "and only one service does, however its network_mode is written" "1" "$written"
overlays=0
for file in "${others[@]}" "${addons[@]}"; do overlays=$((overlays + $(grep -cE '^[[:space:]]*ports:' "$file"))); done
check "the add-on compose files, and any compose.yaml or compose.yml, publish nothing" "0" "$overlays"
check "the add-on compose files are the eight in compose/, and none is left beside the main one" "docker-compose.lab-ai.yaml docker-compose.lab.yaml docker-compose.look-notes.yaml docker-compose.look-zips.yaml docker-compose.mic.yaml docker-compose.sound.yaml docker-compose.talk.yaml docker-compose.voice.yaml|" "$(cd "$repo/compose" && ls *.yaml *.yml 2> /dev/null | paste -sd ' ')|$(cd "$repo" && ls docker-compose.*.yaml docker-compose.*.yml compose.yaml compose.yml 2> /dev/null | paste -sd ' ')"

joined() {
  awk '
    /^networks:$/ { exit }
    /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1); innet = 0; next }
    /^    networks:$/ { innet = 1; next }
    innet && /^      / { line = $0; sub(/^ +(- )?/, "", line); sub(/:.*/, "", line); print name, line; next }
    { innet = 0 }
  ' "$1"
}
networks=$(for file in "${everyfile[@]}"; do joined "$file"; done)
check "Byparr, which opens other people's web pages, is on its own network and no other" "byparr" "$(awk '$1 == "byparr" { print $2 }' <<< "$networks" | paste -sd ' ')"
check "Prowlarr, which asks it, is on that one and the usual one" "default byparr" "$(awk '$1 == "prowlarr" { print $2 }' <<< "$networks" | paste -sd ' ')"
check "and nothing else in any compose file joins it" "byparr prowlarr" "$(awk '$2 == "byparr" { print $1 }' <<< "$networks" | sort -u | paste -sd ' ')"
check "the hub's tools for Claude Code, which hold the hub's token, are on their own network and no other, so they can't reach the internet, the home network or another app" "tools" "$(awk '$1 == "mcp" { print $2 }' <<< "$networks" | paste -sd ' ')"
check "and only the hub joins it" "api mcp" "$(awk '$2 == "tools" { print $1 }' <<< "$networks" | sort -u | paste -sd ' ')"
check "which has no way out" "  tools:|    internal: true|    driver_opts:|      com.docker.network.bridge.gateway_mode_ipv4: isolated" "$(awk '/^networks:$/ { on = 1; next } on && /^  [a-z]/ { inside = ($0 == "  tools:") } on && inside' "$compose" | paste -sd '|')"
check "and the only address the tools' code asks is the hub's" "export const apiUrl = \"http://api:3000\";|1" "$(grep '^export const apiUrl' "$repo/mcp/src/api.ts")|$(grep -rhE '[^.]fetch\(' "$repo/mcp/src" --include='*.ts' --exclude='*.test.ts' | wc -l | tr -d ' ')"
check "the hub, its tools and Jarvis can each start only so many processes, several times what they were measured using, so none can stop the server by starting them without end" "256 64 512" "$(for name in api mcp jarvis; do awk -v want="  $name:" '/^  [a-z][a-z0-9-]*:$/ { on = ($0 == want) } on && /^    pids_limit: / { print $2 }' "$compose"; done | paste -sd ' ')"
check "every networks list is written as a list, where the checks above can read it" "0" "$(cat "${everyfile[@]}" | grep -cE '^ +networks:[[:space:]]*[^[:space:]#]')"
check "Byparr's network has the internet, which it's for, and nothing else set" "1" "$(awk '/^networks:$/ { on = 1; next } on && last == "  byparr:" && /^  [a-z]/ { print "bare" } { last = $0 }' "$compose" | grep -c bare)"

check "Claude's page is on its own network and no other" "look" "$(awk '$1 == "look" { print $2 }' <<< "$networks" | paste -sd ' ')"
check "its tunnel is on that one and one of its own that has the internet" "look look-out" "$(awk '$1 == "look-tunnel" { print $2 }' <<< "$networks" | paste -sd ' ')"
check "and nothing else in any compose file joins either" "look look-tunnel" "$(awk '$2 ~ /^look/ { print $1 }' <<< "$networks" | sort -u | paste -sd ' ')"
block() {
  awk -v want="  $1:" '/^  [a-z][a-z0-9-]*:$/ || /^[a-z]/ { on = ($0 == want) } on' "$compose"
}
hard='    read_only: true|    cap_drop:|      - ALL|    security_opt:|      - no-new-privileges:true|    mem_limit: 160m|    memswap_limit: 160m'
for name in look look-tunnel; do
  check "$name starts only when it's asked for by its profile, can't write to itself, and has no powers to add to" "      - look|$hard" "$(block "$name" | grep -A1 '^    profiles:$' | tail -n 1)|$(block "$name" | grep -A6 '^    read_only: true$' | paste -sd '|')"
  check "$name is given no settings file" "0" "$(block "$name" | grep -cE '^    env_file:|\.env')"
done
check "neither runs as root" "    user: node|    user: \"1000:1000\"" "$(block look | grep '^    user:')|$(block look-tunnel | grep '^    user:')"

mounts() {
  awk -v want="$1" '
    /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1); invol = 0; next }
    name == want && /^    volumes:$/ { invol = 1; next }
    invol && /^      / { line = $0; sub(/^ +/, "", line); print line; next }
    invol { invol = 0 }
  ' "$compose" | paste -sd ' '
}

closed='bind: create_host_path: false'
check "Claude's page is given what it shows and its key's hash, both read-only, and nothing else of the server's" "- type: bind source: ./look/shown target: /look/shown read_only: true $closed - type: bind source: ./look/key target: /look/key read_only: true $closed" "$(mounts look)"
check "turning brain notes on adds one folder it can write to and nothing else, and it isn't the brain's inbox" "services: look: volumes: - type: bind source: ./look/notes/in target: /look/notes $closed" "$(sed 's/^ *//' "$repo/compose/docker-compose.look-notes.yaml" | paste -sd ' ')"
check "turning zips on adds one folder it can write to and nothing else, and it isn't patches/" "services: look: volumes: - type: bind source: ./look/zips/in target: /look/zips $closed" "$(sed 's/^ *//' "$repo/compose/docker-compose.look-zips.yaml" | paste -sd ' ')"
check "its tunnel waits half an hour for you to approve its login, as look.sh says, not Tailscale's own minute" "TS_BOOT_TIMEOUT: 30m|1" "$(block look-tunnel | grep -o 'TS_BOOT_TIMEOUT: .*')|$(grep -c 'it lasts half an hour at most' "$repo/host/look.sh" 2> /dev/null)"
check "and its tunnel only its own Tailscale login and what to pass on" "- type: bind source: ./look/tunnel target: /state $closed - ./mcp/look-serve.json:/serve/look-serve.json:ro" "$(mounts look-tunnel)"
check "which is one address, over https, to that page alone" '{"AllowFunnel":{"${TS_CERT_DOMAIN}:443":true},"TCP":{"443":{"HTTPS":true}},"Web":{"${TS_CERT_DOMAIN}:443":{"Handlers":{"/":{"Proxy":"http://look:8080"}}}}}' "$(python3 -I -c 'import json, sys; print(json.dumps(json.load(open(sys.argv[1])), sort_keys=True, separators=(",", ":")))' "$repo/mcp/look-serve.json")"

given_up() {
  awk '
    /^networks:$/ { exit }
    /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1); part = ""; next }
    /^    [a-z_]+:/ { part = $1; next }
    /^      - / && part == "cap_drop:" { drops[name] = drops[name] "," $2 }
    /^      - / && part == "security_opt:" { opts[name] = opts[name] "," $2 }
    END { for (name in opts) if (!(name in drops)) drops[name] = ",nothing"; for (name in drops) print name, substr(drops[name], 2), substr(opts[name], 2) }
  ' "$1" | LC_ALL=C sort
}
nnp=no-new-privileges:true
check "what each container gives up: ours everything, a ready-made app what its image's own code or docs were checked for, and the Beszel agent nothing, which is decided (record 0088)" "adguard NET_RAW $nnp|api ALL $nnp|beszel NET_RAW $nnp|blender ALL $nnp|byparr ALL $nnp|caddy NET_RAW $nnp|ears ALL $nnp|homepage nothing $nnp|jarvis ALL $nnp|jellyfin ALL $nnp|kokoro ALL $nnp|kuma NET_RAW $nnp|look ALL $nnp|look-tunnel ALL $nnp|mcp ALL $nnp|openscad ALL $nnp|openwakeword ALL $nnp|piper nothing $nnp|prowlarr nothing $nnp|qbittorrent nothing $nnp|radarr nothing $nnp|robots ALL $nnp|seerr ALL $nnp|sonarr nothing $nnp|whisper ALL $nnp" "$(given_up "$compose" | paste -sd '|')"
check "Kuma's ping is unmarked as it starts, since without that its ping monitors can't start once the power's gone" "1" "$(sed -n '/^  kuma:$/,/^  caddy:$/p' "$compose" | grep -cxF '    command: ["sh", "-c", "setcap -r /usr/bin/ping; exec node server/server.js"]')"
check "no compose file turns off Docker's own list of allowed system calls or its AppArmor rules" "0" "$(cat "${everyfile[@]}" | grep -cE '(seccomp|apparmor|label|systempaths)[:=]')"

media='${HUB_HOME:?set HUB_HOME in .env}/media'
fixed='bind: create_host_path: false'
check "Jellyfin's media folder comes from HUB_HOME, and a wrong path fails instead of making an empty folder" "- ./jellyfin/config:/config - ./jellyfin/cache:/cache - type: bind source: $media/library target: /media $fixed" "$(mounts jellyfin)"
check "so does qBittorrent's" "- ./media-stack/config/qbittorrent:/config - type: bind source: $media/downloads/torrents target: /data/downloads/torrents $fixed" "$(mounts qbittorrent)"
check "and Sonarr's" "- ./media-stack/config/sonarr:/config - type: bind source: $media target: /data $fixed" "$(mounts sonarr)"
check "and Radarr's" "- ./media-stack/config/radarr:/config - type: bind source: $media target: /data $fixed" "$(mounts radarr)"
check "no compose file takes a folder from HOME, which sudo or a root job would make root's" "0" "$(cat "${everyfile[@]}" | grep -cE '\$\{?HOME([^A-Z_]|$)')"
check "and HUB_HOME is only ever the media folders' one place" "4" "$(cat "${everyfile[@]}" | grep -c 'HUB_HOME')"

if [ -z "${PORTS_TEST_COPY:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$compose" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  unset_out=$(cd "$try" && env -u HUB_HOME docker compose config --quiet 2>&1)
  unset_rc=$?
  check "compose refuses to start without HUB_HOME, naming the four services and where to set it" "failed|jellyfin qbittorrent radarr sonarr" "$( [ "$unset_rc" -ne 0 ] && echo failed)|$(grep -F 'set HUB_HOME in .env' <<< "$unset_out" | grep -oE 'services\.[a-z]+' | cut -d. -f2 | sort -u | paste -sd ' ')"
  printf 'HUB_HOME=/srv/someone\n' > "$try/.env"
  binds=$(cd "$try" && env -u HUB_HOME docker compose config --format json 2> /dev/null | python3 -I -c '
import json, sys
services = json.load(sys.stdin)["services"]
for name in ["jellyfin", "qbittorrent", "sonarr", "radarr"]:
    for v in services[name].get("volumes", []):
        if v.get("type") == "bind" and v["source"].startswith("/srv/"):
            print(name, v["source"], v.get("bind", {}).get("create_host_path"))' | paste -sd ' ')
  check "with HUB_HOME in the top-level .env, the four mounts are its media folders and never create them" "jellyfin /srv/someone/media/library False qbittorrent /srv/someone/media/downloads/torrents False sonarr /srv/someone/media False radarr /srv/someone/media False" "$binds"
  rm -rf "$try"
fi

check "Homepage never links to a numbered address, only to .home names" "0" "$(grep -cE 'href: *"?https?://[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+' "$services")"

image() {
  awk -v want="$1" '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } name == want && /^    image: / { print $2; exit }' "$compose"
}

pinned='^[a-z0-9./_-]+:v?[0-9][0-9A-Za-z.]*@sha256:[0-9a-f]{64}$'
for name in beszel-agent kokoro piper whisper openwakeword; do
  check "$name is pinned by version and digest" "1" "$(image "$name" | grep -cE "$pinned")"
done
check "the Beszel agent is the version and digest checked on 28 Nov" "henrygd/beszel-agent:0.21.2@sha256:343254226ae57a5cc6f8c23c755b1464730aba2abc7043116a2e222711ec6e1a" "$(image beszel-agent)"
agentversion=$(image beszel-agent | sed -E 's/^[^:]+:([^@]+).*$/\1/')
check "the Beszel hub is pinned to the agent's version (record 0116)" "henrygd/beszel:$agentversion" "$(image beszel | sed -E 's/@sha256:[0-9a-f]{64}$//')"

security="$repo/api/src/modules/wall/security.ts"
fact() {
  sed -n -E "s/^export const $1(: string\[\])? = \[(.*)\];$/\2/p" "$security" | tr -d '"' | sed 's/, / /g'
}
lan=$(awk '/^    ports:$/ { on = 1; next } on && /^      - / { line = $0; sub(/^      - /, "", line); gsub(/"/, "", line); print line; next } on { on = 0 }' "$compose" | grep -v '^127\.0\.0\.1:' | sed -E 's/^([0-9]+):.*/\1/' | sort -nu | paste -sd ' ')
check "the security page's ports on the home network are the compose file's" "$lan" "$(fact lanPorts)"
serveronly=$(awk '/^    ports:$/ { on = 1; next } on && /^      - / { line = $0; sub(/^      - /, "", line); gsub(/"/, "", line); print line; next } on { on = 0 }' "$compose" | sed -n -E 's/^127\.0\.0\.1:([0-9]+):.*/\1/p' | sort -nu | paste -sd ' ')
check "and its ports only on the server itself" "$serveronly" "$(fact serverOnlyPorts)"
sockets=$(for file in "${everyfile[@]}"; do awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /docker\.sock/ { print name }' "$file"; done | sort -u | paste -sd ' ')
check "its services with the Docker socket are the compose files'" "$sockets" "$(fact dockerSocket)"
check "its services on the server's own network are the compose files'" "$hosts" "$(fact hostNetwork)"
privileged=$(for file in "${everyfile[@]}"; do awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^    privileged: *true/ { print name }' "$file"; done | sort -u | paste -sd ' ')
check "its privileged services are the compose files'" "$privileged" "$(fact privileged)"
check "and no compose file says privileged in any other way" "$(wc -w <<< "$privileged" | tr -d ' ')" "$(cat "${everyfile[@]}" | grep -cE "^[[:space:]]*privileged:[[:space:]]*['\"]?(true|yes)")"
internal=$(awk '/^networks:$/ { on = 1; next } on && /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } on && /^    internal: true$/ { print name }' "$compose" | paste -sd ' ')
check "no compose file mounts the folder the Docker socket lives in, which would hand over the socket without the page knowing" "0" "$(cat "${everyfile[@]}" | grep -cE '^[[:space:]]*-[[:space:]]*"?(/var)?/run(/docker)?/?(:|"|$)')"
check "no compose file adds Linux capabilities, which the page's risky settings don't show" "0" "$(cat "${everyfile[@]}" | grep -cE '^[[:space:]]*cap_add:')"
check "no compose file shares the server's processes or other namespaces, which the page doesn't show either" "0" "$(cat "${everyfile[@]}" | grep -cE "^[[:space:]]*(pid|ipc|uts|userns_mode|cgroup):[[:space:]]*['\"]?host")"
check "the devices passed in are the GPU for Jellyfin and the sound card's, as the security review left them" "1 1 1" "$(for file in docker-compose.yaml compose/docker-compose.mic.yaml compose/docker-compose.sound.yaml; do grep -cE '^[[:space:]]*devices:' "$repo/$file"; done | paste -sd ' ')"
check "its isolated networks are the compose file's internal ones" "$internal" "$(fact isolatedNetworks)"
check "the .env files it says git ignores are ignored" "1" "$(grep -cx '\.env' "$repo/.gitignore")"
check "and every push it says is scanned for secrets is" "1" "$(grep -c 'gitleaks' "$repo/.github/workflows/safety.yaml")"
check "safety.yaml runs on every push" "1" "$(grep -cx '  push:' "$repo/.github/workflows/safety.yaml")"

api_health='    healthcheck:
      test: ["CMD", "node", "-e", "fetch('"'"'http://127.0.0.1:3000/health'"'"',{headers:{authorization:'"'"'Bearer '"'"'+process.env.API_TOKEN}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
      interval: 1m
      timeout: 5s
      retries: 3
      start_period: 30s
      start_interval: 2s'
api_block() {
  awk '/^  [a-z][a-z0-9-]*:$/ { on = ($1 == "api:") ; next } on' "$1" | grep -A6 '^    healthcheck:$'
}
check "the API's healthcheck asks its health with node, which reads API_TOKEN from the container's own environment, so the token is never on a command line that ps shows every account on the server" "$api_health" "$(api_block "$compose")"
check "and the lab's API does the same" "$api_health" "$(api_block "$repo/compose/docker-compose.lab.yaml")"
check "every healthcheck in every compose file runs its command directly, never through a shell, and fills in no variable and has no backtick, so no secret can be put on its command line" "$(cat "${everyfile[@]}" | grep -cE '^[[:space:]]*test:')|0" "$(cat "${everyfile[@]}" | grep -cE '^[[:space:]]*test: \["CMD", ')|$(cat "${everyfile[@]}" | grep -E '^[[:space:]]*test:' | grep -c '[$`]')"

if [ -z "${PORTS_TEST_COPY:-}" ]; then
  copy=$(mktemp -d)
  mkdir -p "$copy/host" "$copy/homepage/config" "$copy/api/src/modules/wall" "$copy/.github/workflows"
  cp "$0" "$copy/host/ports.test.sh"
  cp -r "$compose" "$repo/compose" "$repo/.gitignore" "$copy/"
  cp "$services" "$copy/homepage/config/"
  cp "$security" "$copy/api/src/modules/wall/"
  mkdir "$copy/mcp" && cp -r "$repo/mcp/look-serve.json" "$repo/mcp/src" "$copy/mcp/"
  cp "$repo/.github/workflows/safety.yaml" "$copy/.github/workflows/"
  printf 'services:\n  extra:\n    ports:\n      - "9000:9000"\n    privileged: true\n    healthcheck:\n      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:9000/health?token=`cat /run/token`"]\n' > "$copy/compose/docker-compose.extra.yml"
  printf 'services:\n  other:\n    network_mode: host\n    cap_add:\n      - NET_ADMIN\n' > "$copy/compose.yml"
  out=$(PORTS_TEST_COPY=1 bash "$copy/host/ports.test.sh")
  rm -rf "$copy"
  seen=0
  for want in "FAIL: the add-on compose files, and any compose.yaml or compose.yml, publish nothing" "FAIL: the add-on compose files are the eight in compose/, and none is left beside the main one" "FAIL: only the Beszel agent uses the server's own network" "FAIL: its privileged services are the compose files'" "FAIL: no compose file adds Linux capabilities, which the page's risky settings don't show" "FAIL: every healthcheck in every compose file runs its command directly, never through a shell, and fills in no variable and has no backtick, so no secret can be put on its command line"; do
    grep -qxF "$want" <<< "$out" && seen=$((seen + 1))
  done
  check "a .yml add-on in compose/ and a compose.yml beside the main file are read too, and a made-up healthcheck with a backtick in one is refused" "6" "$seen"
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
