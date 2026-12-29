#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
compose="$repo/docker-compose.yaml"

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

api=$(awk '$0 == "  api:" { on = 1; print; next } on && /^  [a-z][a-z0-9-]*:$/ { exit } on { print }' "$compose")

check "the API's memory limit comes from API_MEM_LIMIT in the top-level .env, 0 when it's unset or empty, which compose reads as no limit" "1" "$(grep -cxF '    mem_limit: ${API_MEM_LIMIT:-0}' <<< "$api")"
check "the API has that one memory limit and no other" "1" "$(grep -c 'mem_limit' <<< "$api")"
check "and no swap limit, so Docker keeps its own default" "0" "$(grep -c 'memswap_limit' <<< "$api")"
check "the API runs under Docker's init, so a stop reaches it at once, where Node as the first process would ignore it and be killed 10 seconds later" "    init: true" "$(grep '^    init:' <<< "$api")"
check "the API starts with a small space for new things, which Node otherwise lets grow to 64 MB and keeps" 'CMD ["node", "--max-semi-space-size=8", "dist/server.js"]' "$(grep '^CMD' "$repo/api/Dockerfile")"
check "and nothing in the compose file starts it another way" "0" "$(grep -cE '^    (command|entrypoint):' <<< "$api")"
check "no other service reads API_MEM_LIMIT" "api" "$(awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /API_MEM_LIMIT/ { print name }' "$compose")"

if [ -z "${API_MEMORY_TEST_NO_COMPOSE:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d)
  cp -r "$compose" "$repo/compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  limit() {
    printf 'HUB_HOME=/srv/someone\n%s' "$1" > "$try/.env"
    (cd "$try" && env -u HUB_HOME -u API_MEM_LIMIT docker compose config --format json 2> /dev/null) | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["services"]["api"].get("mem_limit", "none"))'
  }
  check "compose, with API_MEM_LIMIT not in the top-level .env: the API has no memory limit, as before" "none" "$(limit '')"
  check "with it empty, the same" "none" "$(limit $'API_MEM_LIMIT=\n')"
  check "with API_MEM_LIMIT=512m, a limit of 512 MiB" "536870912" "$(limit $'API_MEM_LIMIT=512m\n')"
  check "with API_MEM_LIMIT=1g, 1 GiB" "1073741824" "$(limit $'API_MEM_LIMIT=1g\n')"
  check "and the other services' limits don't change with it" "$(limit '' > /dev/null; cd "$try" && env -u HUB_HOME -u API_MEM_LIMIT docker compose config --format json 2> /dev/null | python3 -I -c 'import json, sys; s = json.load(sys.stdin)["services"]; print(sorted((k, v.get("mem_limit")) for k, v in s.items() if k != "api"))')" "$(limit $'API_MEM_LIMIT=512m\n' > /dev/null; cd "$try" && env -u HUB_HOME -u API_MEM_LIMIT docker compose config --format json 2> /dev/null | python3 -I -c 'import json, sys; s = json.load(sys.stdin)["services"]; print(sorted((k, v.get("mem_limit")) for k, v in s.items() if k != "api"))')"
  rm -rf "$try"
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
