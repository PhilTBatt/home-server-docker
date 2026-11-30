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
printf 'MCP_ACTIONS=%s\nMCP_PLACES=%s\n' "$MCP_ACTIONS" "${MCP_PLACES-unset}" > "$DOCKER_ENV"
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

printf 'API_TOKEN=test-token\nMCP_PLACES=on # not quite\nXMCP_PLACES=on\n' > "$work/repo/api/.env"
run > /dev/null
check "only the exact line MCP_PLACES=on counts" "MCP_PLACES=off" "$(grep MCP_PLACES "$DOCKER_ENV")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
