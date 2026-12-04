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

check "the README shows the guest example in the voice line" "1" "$(count '`(voice: guest, 0.71)`' "$repo/README.md")"
check "the README shows the guest example in the Said by line" "1" "$(count '`[Said by guest, going by their voice, not Phil.]`' "$repo/README.md")"
check "CLAUDE.md keeps work out of this repo" "1" "$(grep -c -x -F -- '- Anything from work stays out of this repo.' "$repo/CLAUDE.md")"
check "CLAUDE.md doesn't give the server's hostname or username" "0" "$(grep -c -e 'hostname `' -e 'user `' "$repo/CLAUDE.md")"
check "CLAUDE.md says where the server's details live" "1" "$(count 'Its address, hostname and username live in `CLAUDE.local.md` (git-ignored' "$repo/CLAUDE.md")"
check "CLAUDE.local.md is git-ignored" "1" "$(grep -c -x -F 'CLAUDE.local.md' "$repo/.gitignore")"

work=$(mktemp -d) || exit 1
trap 'rm -rf "$work"' EXIT
git -C "$work" init -q
printf 'const zorblatExplained = 1;\nclass PlinkZorblat {}\n' > "$work/code.js"
git -C "$work" add -A
personal() {
  (cd "$work" && PERSONAL_WORDS="$1" bash "$repo/.github/scripts/personal-details.sh" 2>&1)
}
check "the personal-details check doesn't match a word inside a longer name, so a short first name can go in the secret" "No personal details found in the tracked files." "$(personal "zorblat")"
printf 'Ask Zorblat about it.\n' > "$work/note.md"
printf 'zorblat@example.invalid\n' > "$work/mail.txt"
git -C "$work" add -A
out=$(personal "Zorblat")
check "it matches the word on its own, in any case, and next to an @" "  mail.txt|  note.md" "$(grep '^  ' <<< "$out" | paste -sd '|')"
check "and never prints the word" "0" "$(grep -ci zorblat <<< "$out")"
check "a phrase of several words is matched whole" "  note.md" "$(personal "about it" | grep '^  ')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
