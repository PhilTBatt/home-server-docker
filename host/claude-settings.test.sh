#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
settings=$(cat "$here/../.claude/settings.json")
passed=0
failed=0

check() {
  if [ "$2" = "$3" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got: $3"
  fi
}

count() {
  grep -c -F -- "$1" <<< "$settings"
}

check "get_mail isn't allowed ahead, so Claude Code asks before reading email subjects" "0" "$(count '"mcp__hub__get_mail"')"
check "get_calendar is still allowed" "1" "$(count '"mcp__hub__get_calendar"')"
check "Claude Code is still told not to read the Google tokens" "1" "$(count '"Read(./google/**)"')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
