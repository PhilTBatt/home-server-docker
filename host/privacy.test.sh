#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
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
  grep -c -F -- "$1" "$2"
}

check "the README's other-voice example is a made-up guest, not a friend's name" "0" "$(grep -c -w 'alex' "$repo/README.md")"
check "the README shows the guest example in the voice line" "1" "$(count '`(voice: guest, 0.71)`' "$repo/README.md")"
check "the README shows the guest example in the Said by line" "1" "$(count '`[Said by guest, going by their voice, not Phil.]`' "$repo/README.md")"
check "CLAUDE.md names no work project" "0" "$(count 'Starboard' "$repo/CLAUDE.md")"
check "CLAUDE.md keeps work out of this repo" "1" "$(grep -c -x -F -- '- Anything from work stays out of this repo.' "$repo/CLAUDE.md")"
check "CLAUDE.md doesn't give the server's address" "0" "$(count '192.168.0.200' "$repo/CLAUDE.md")"
check "CLAUDE.md doesn't give the server's hostname or username" "0" "$(grep -c -e 'hostname `' -e 'user `' "$repo/CLAUDE.md")"
check "CLAUDE.md says where the server's details live" "1" "$(count 'Its address, hostname and username live in `CLAUDE.local.md` (git-ignored' "$repo/CLAUDE.md")"
check "CLAUDE.local.md is git-ignored" "1" "$(grep -c -x -F 'CLAUDE.local.md' "$repo/.gitignore")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
