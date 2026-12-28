#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir -p "$work/bin" "$work/repo/api" "$work/repo/host"
cp "$here/hub-mcp.sh" "$work/repo/host/hub-mcp.sh"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
printf '%s\n' "$@" > "$DOCKER_ARGS"
printf 'MCP_ACTIONS=%s\nMCP_PLACES=%s\nMCP_HIDE_OFF=%s\nMCP_CANVAS=%s\nMCP_PICTURES=%s\nMCP_PAGES=%s\n' "$MCP_ACTIONS" "${MCP_PLACES-unset}" "${MCP_HIDE_OFF-unset}" "${MCP_CANVAS-unset}" "${MCP_PICTURES-unset}" "${MCP_PAGES-unset}" > "$DOCKER_ENV"
printf 'MCP_LOCKDOWN=%s\n' "${MCP_LOCKDOWN-unset}" >> "$DOCKER_ENV"
printf 'API_TOKEN=%s\n' "$API_TOKEN" >> "$DOCKER_ENV"
printf 'MCP_HEARING=%s\n' "${MCP_HEARING-unset}" >> "$DOCKER_ENV"
FAKE
chmod +x "$work/bin/docker"
export DOCKER_ARGS="$work/args" DOCKER_ENV="$work/env"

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

run() {
  rm -f "$DOCKER_ARGS" "$DOCKER_ENV"
  (PATH="$work/bin:$PATH" bash "$work/repo/host/hub-mcp.sh" "$@" < /dev/null 2>&1)
}

printf 'API_TOKEN=test-token\nLOCATION=on\n' > "$work/repo/api/.env"
run > /dev/null
check "without MCP_PLACES=on in api/.env, Claude Code's MCP server gets get_places off" "MCP_PLACES=off" "$(grep MCP_PLACES "$DOCKER_ENV")"
check "and the setting is passed into the container by name" "1" "$(grep -cx 'MCP_PLACES' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nLOCATION=on\nMCP_PLACES=on\n' > "$work/repo/api/.env"
run read-only > /dev/null
check "with MCP_PLACES=on, it's on" "MCP_PLACES=on" "$(grep MCP_PLACES "$DOCKER_ENV")"
check "and read-only still means no actions" "MCP_ACTIONS=off" "$(grep MCP_ACTIONS "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nMCP_PLACES=on\nXMCP_PLACES=on\nMCP_PLACES=off\n' > "$work/repo/api/.env"
run > /dev/null
check "the lowest MCP_PLACES line counts, as it does for the hub, so an off under an on is off" "MCP_PLACES=off" "$(grep MCP_PLACES "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\n' > "$work/repo/api/.env"
run > /dev/null
check "without MCP_HIDE_OFF=on in api/.env, Claude Code's MCP server offers every tool, as before" "MCP_HIDE_OFF=off" "$(grep MCP_HIDE_OFF "$DOCKER_ENV")"
check "and the setting is passed into the container by name" "1" "$(grep -cx 'MCP_HIDE_OFF' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nMCP_HIDE_OFF=on\n' > "$work/repo/api/.env"
run read-only > /dev/null
check "with MCP_HIDE_OFF=on, it's on, read-only too" "MCP_HIDE_OFF=on|MCP_ACTIONS=off" "$(grep MCP_HIDE_OFF "$DOCKER_ENV")|$(grep MCP_ACTIONS "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nMCP_HIDE_OFF=only\nXMCP_HIDE_OFF=on\n' > "$work/repo/api/.env"
run > /dev/null
check "only MCP_HIDE_OFF set to on counts" "MCP_HIDE_OFF=off" "$(grep MCP_HIDE_OFF "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nCANVAS=on\n' > "$work/repo/api/.env"
run > /dev/null
check "without MCP_CANVAS=on in api/.env, Claude Code's MCP server gets show_on_wall off" "MCP_CANVAS=off" "$(grep MCP_CANVAS "$DOCKER_ENV")"
check "and that setting is passed into the container by name too" "1" "$(grep -cx 'MCP_CANVAS' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\n' > "$work/repo/api/.env"
run read-only > /dev/null
check "with MCP_CANVAS=on, it's on, even read-only, where the MCP server gives only get_wall_answers, which reads" "MCP_CANVAS=on" "$(grep MCP_CANVAS "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nMCP_CANVAS=on\nMCP_CANVAS=jarvis\n' > "$work/repo/api/.env"
run > /dev/null
check "only MCP_CANVAS set to on counts, so Jarvis's own value can't be asked for here" "MCP_CANVAS=off" "$(grep MCP_CANVAS "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\n' > "$work/repo/api/.env"
mkdir -p "$work/repo/wall-images"
run > /dev/null
check "without CANVAS_PICTURES=on, the MCP server reads no pictures" "MCP_PICTURES=off" "$(grep MCP_PICTURES "$DOCKER_ENV")"
check "and the drop folder isn't mounted" "0" "$(grep -c 'wall-images' "$DOCKER_ARGS")"
check "the args end with the service, as before" "mcp" "$(tail -n 1 "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\nCANVAS_PICTURES=on\n' > "$work/repo/api/.env"
run read-only > /dev/null
check "with CANVAS_PICTURES=on and MCP_CANVAS=on, pictures are on" "MCP_PICTURES=on" "$(grep MCP_PICTURES "$DOCKER_ENV")"
check "and wall-images is mounted read-only at /wall-images, and nothing else of the repo" "$work/repo/wall-images:/wall-images:ro" "$(grep 'wall-images' "$DOCKER_ARGS")"
check "with -v, before the service" "-v" "$(grep -B1 'wall-images' "$DOCKER_ARGS" | head -n 1)"
check "and the setting is passed in by name" "1" "$(grep -cx 'MCP_PICTURES' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nCANVAS=on\nCANVAS_PICTURES=on\n' > "$work/repo/api/.env"
run > /dev/null
check "CANVAS_PICTURES=on without MCP_CANVAS=on reads nothing" "MCP_PICTURES=off|0" "$(grep MCP_PICTURES "$DOCKER_ENV")|$(grep -c 'wall-images' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\nCANVAS_PICTURES=yes\nXCANVAS_PICTURES=on\n' > "$work/repo/api/.env"
run > /dev/null
check "only CANVAS_PICTURES set to on counts" "MCP_PICTURES=off" "$(grep MCP_PICTURES "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\nCANVAS_PICTURES=on\n' > "$work/repo/api/.env"
rmdir "$work/repo/wall-images"
run > /dev/null
check "with no wall-images folder nothing is mounted, so Docker never makes one as root" "MCP_PICTURES=on|0" "$(grep MCP_PICTURES "$DOCKER_ENV")|$(grep -c 'wall-images' "$DOCKER_ARGS")"
mkdir -p "$work/elsewhere"
ln -s "$work/elsewhere" "$work/repo/wall-images"
run > /dev/null
check "a wall-images that's a link is never mounted" "0" "$(grep -c 'wall-images' "$DOCKER_ARGS")"
rm "$work/repo/wall-images"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\nCANVAS_PICTURES=on\n' > "$work/repo/api/.env"
run > /dev/null
check "without CANVAS_PAGES=on, Claude Code's MCP server has no show_page_on_wall" "MCP_PAGES=off" "$(grep MCP_PAGES "$DOCKER_ENV")"
check "and that setting is passed in by name too" "1" "$(grep -cx 'MCP_PAGES' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\nCANVAS_PAGES=on\n' > "$work/repo/api/.env"
run read-only > /dev/null
check "with CANVAS_PAGES=on and MCP_CANVAS=on, pages are on, and nothing new is mounted" "MCP_PAGES=on|0" "$(grep MCP_PAGES "$DOCKER_ENV")|$(grep -c -- '-v' "$DOCKER_ARGS")"

printf 'API_TOKEN=test-token\nCANVAS=on\nCANVAS_PAGES=on\n' > "$work/repo/api/.env"
run > /dev/null
check "CANVAS_PAGES=on without MCP_CANVAS=on leaves the MCP server's pages off" "MCP_PAGES=off" "$(grep MCP_PAGES "$DOCKER_ENV")"

printf 'API_TOKEN=test-token\nCANVAS=on\nMCP_CANVAS=on\nCANVAS_PAGES=#on\nXCANVAS_PAGES=on\n' > "$work/repo/api/.env"
run > /dev/null
check "only CANVAS_PAGES set to on counts" "MCP_PAGES=off" "$(grep MCP_PAGES "$DOCKER_ENV")"

printf 'API_TOKEN=an-old-one\nAPI_TOKEN=abc=def+/0123==\n' > "$work/repo/api/.env"
run > /dev/null
check "a token with equals signs in it reaches the MCP server whole, and the last API_TOKEN line wins" "API_TOKEN=abc=def+/0123==" "$(grep '^API_TOKEN=' "$DOCKER_ENV")"

mcp_service=$(awk '/^[^ \t\r#]/ {top = $0} top == "services:" && /^  mcp:$/ {on=1; next} on && /^ ? ?[^ \t\r#]/ {on=0} on' "$here/../docker-compose.yaml")
check "Docker keeps no log of what the MCP server sends Claude Code: the log driver is none" "    logging:
      driver: none" "$(grep -A1 '^    logging:$' <<< "$mcp_service")"
check "and that is the only logging setting the MCP service has" "1 1" "$(grep -c 'logging' <<< "$mcp_service") $(grep -c 'driver' <<< "$mcp_service")"
printf 'API_TOKEN=test-token\n' > "$work/repo/api/.env"
mkdir -p "$work/repo/jarvis-logs/hearing" "$work/repo/jarvis/data/chats"
run > /dev/null
check "without MCP_HEARING=on, nothing of jarvis-logs is mounted and the setting isn't passed, so the command is the one it always was" "MCP_HEARING=unset|0|0" "$(grep MCP_HEARING "$DOCKER_ENV")|$(grep -c 'jarvis' "$DOCKER_ARGS")|$(grep -c 'MCP_HEARING' "$DOCKER_ARGS")"
printf 'API_TOKEN=test-token\nMCP_HEARING=on\n' > "$work/repo/api/.env"
run read-only > /dev/null
check "with MCP_HEARING=on, only the numbers folder is mounted, read-only at /hearing, never jarvis-logs itself, where the file with words is, and nothing of jarvis/" "MCP_HEARING=on|$work/repo/jarvis-logs/hearing:/hearing:ro|1|0" "$(grep MCP_HEARING "$DOCKER_ENV")|$(grep 'jarvis' "$DOCKER_ARGS")|$(grep -cx 'MCP_HEARING' "$DOCKER_ARGS")|$(grep -c 'jarvis/' "$DOCKER_ARGS")"
check "with -v, before the service, which is still last" "-v|mcp" "$(grep -B1 'jarvis' "$DOCKER_ARGS" | head -n 1)|$(tail -n 1 "$DOCKER_ARGS")"
ln -s "$work/repo" "$work/linked-repo"
(PATH="$work/bin:$PATH" bash "$work/linked-repo/host/hub-mcp.sh" < /dev/null > /dev/null 2>&1)
check "the folder is looked up once and mounted by the path it really has, so the mount is the folder that was checked even when the repo was reached through a link" "$work/repo/jarvis-logs/hearing:/hearing:ro" "$(grep 'jarvis' "$DOCKER_ARGS")"
printf 'API_TOKEN=test-token\nMCP_HEARING=on\nXMCP_HEARING=on\nMCP_HEARING=yes\n' > "$work/repo/api/.env"
run > /dev/null
check "only MCP_HEARING set to on counts, and the lowest line at that" "MCP_HEARING=unset|0" "$(grep MCP_HEARING "$DOCKER_ENV")|$(grep -c 'jarvis' "$DOCKER_ARGS")"
printf 'API_TOKEN=test-token\nMCP_HEARING=on\n' > "$work/repo/api/.env"
rmdir "$work/repo/jarvis-logs/hearing"
run > /dev/null
check "with no numbers folder yet nothing is mounted, so Docker never makes one as root, and the tool isn't offered" "MCP_HEARING=unset|0" "$(grep MCP_HEARING "$DOCKER_ENV")|$(grep -c 'jarvis' "$DOCKER_ARGS")"
ln -s ../jarvis/data/chats "$work/repo/jarvis-logs/hearing"
run > /dev/null
check "a numbers folder that's a link, here to the saved chats, is never mounted" "MCP_HEARING=unset|0" "$(grep MCP_HEARING "$DOCKER_ENV")|$(grep -c 'jarvis' "$DOCKER_ARGS")"
rm "$work/repo/jarvis-logs/hearing"
mkdir -p "$work/elsewhere/hearing"
mv "$work/repo/jarvis-logs" "$work/repo/jarvis-logs-real"
ln -s "$work/elsewhere" "$work/repo/jarvis-logs"
run > /dev/null
check "nor one reached through a jarvis-logs folder that's a link" "MCP_HEARING=unset|0" "$(grep MCP_HEARING "$DOCKER_ENV")|$(grep -c 'hearing' "$DOCKER_ARGS")"
rm "$work/repo/jarvis-logs"

for way in "LOCKDOWN=on" "LOCKDOWN='on'" 'LOCKDOWN="on"' "LOCKDOWN=on\r" "LOCKDOWN='on'\r" "LOCKDOWN = on # locked" "export LOCKDOWN=on" "LOCKDOWN=off\nLOCKDOWN=on"; do
  printf "API_TOKEN=test-token\n$way\n" > "$work/repo/api/.env"
  run > /dev/null
  check "lockdown is on however the hub would read it as on: $way" "MCP_LOCKDOWN=on" "$(grep MCP_LOCKDOWN "$DOCKER_ENV")"
done
for way in "LOCKDOWN=off" "#LOCKDOWN=on" "LOCKDOWN=on\nLOCKDOWN=off" "XLOCKDOWN=on"; do
  printf "API_TOKEN=test-token\n$way\n" > "$work/repo/api/.env"
  run > /dev/null
  check "and off otherwise: $way" "MCP_LOCKDOWN=off" "$(grep MCP_LOCKDOWN "$DOCKER_ENV")"
done
printf 'API_TOKEN="test-token"\r\nCANVAS=on\r\nMCP_PLACES=on # yes\r\nMCP_HIDE_OFF="on"\r\nMCP_CANVAS=on\r\nCANVAS_PICTURES='"'on'"'\r\nexport CANVAS_PAGES=on\r\nMCP_HEARING=on\r\n' > "$work/repo/api/.env"
rm -rf "$work/repo/jarvis-logs"
mkdir -p "$work/repo/jarvis-logs/hearing"
run > /dev/null
check "a file with quotes, Windows line endings and a note after a value is read as the hub reads it, token and every switch" "API_TOKEN=test-token|MCP_PLACES=on|MCP_HIDE_OFF=on|MCP_CANVAS=on|MCP_PICTURES=on|MCP_PAGES=on|MCP_HEARING=on" "$(grep '^API_TOKEN=' "$DOCKER_ENV")|$(grep -E '^MCP_(PLACES|HIDE_OFF|CANVAS|PICTURES|PAGES|HEARING)=' "$DOCKER_ENV" | paste -sd '|')"

printf 'API_TOKEN=test-token\nMCP_CANVAS=on\n' > "$work/repo/api/.env"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
if [ "$1" = rm ]; then echo "$*" > "$DOCKER_ARGS.removed"; exit 1; fi
printf '%s\n' "$@" > "$DOCKER_ARGS"
printf 'MCP_ACTIONS=%s\nMCP_CANVAS=%s\n' "$MCP_ACTIONS" "$MCP_CANVAS" > "$DOCKER_ENV"
cat > "$DOCKER_ARGS.asked"
case "${ANSWERS_WITH:-}" in
  hello) echo '{"result":{"protocolVersion":"2025-06-18","serverInfo":{"name":"home-hub","version":"1.0.0"}},"jsonrpc":"2.0","id":1}' ;;
  "") ;;
  *) echo "$ANSWERS_WITH" >&2; exit 125 ;;
esac
FAKE
chmod +x "$work/bin/docker"
output=$(ANSWERS_WITH=hello run check)
check "check starts the same container the same way, says hello as Claude Code does and says it works" "0|The hub's tools for Claude Code start and answer.|initialize|run --rm mcp" "$?|$output|$(python3 -I -c 'import json, sys; print(json.loads(sys.stdin.read())["method"])' < "$DOCKER_ARGS.asked")|$(sed -n '2,3p;$p' "$DOCKER_ARGS" | paste -sd ' ')"
check "its container has a name of its own, so one that hangs is cleared away when the check gives up or is stopped" "1|1" "$(grep -cE '^hub-tools-check-[0-9]+$' "$DOCKER_ARGS")|$(grep -cxF "rm -f $(grep -E '^hub-tools-check-' "$DOCKER_ARGS")" "$DOCKER_ARGS.removed")"
check "it starts it with no actions, whatever the settings say, and the rest as they are" "MCP_ACTIONS=off|MCP_CANVAS=on" "$(paste -sd '|' "$DOCKER_ENV")"
output=$(ANSWERS_WITH="OCI runtime create failed: made-up reason" run check)
check "a container that can't be started fails the check, with Docker's reason" "1|1" "$?|$(grep -c 'made-up reason' <<< "$output")"
output=$(run check)
check "and so does one that starts and says nothing" "1|1" "$?|$(grep -c "didn't start" <<< "$output")"
check "neither prints the token" "0" "$(grep -c 'test-token' <<< "$output")"
check "the check gives up after 5 minutes rather than hold an update for ever, and the way Claude Code starts it has no limit" "1|1" "$(grep -c '^    within=(timeout --foreground --kill-after=10 300)$' "$here/hub-mcp.sh")|$(grep -c '^within=()$' "$here/hub-mcp.sh")"
output=$(run something-else)
check "any other word is refused" "1|Usage: bash host/hub-mcp.sh [read-only | check]" "$?|$output"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
