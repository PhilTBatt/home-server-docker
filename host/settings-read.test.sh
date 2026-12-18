#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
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

mkdir -p "$work/jarvis" "$work/ears"
cat > "$work/.env" <<'ENV'
PLAIN=one
QUOTED="two words" # note
SINGLE='three'
NOTED=four # note
export EXPORTED=five
  SPACED = six
COLON: seven
TWICE=old
TWICE=new
EQUALS=abc=def==
#OFF=no
EMPTY=
MY_PLAIN=other
ENV
printf 'WINDOWS=eight\r\nWINQUOTED="nine"\r\n' >> "$work/.env"
cp "$work/.env" "$work/jarvis/.env"
cp "$work/.env" "$work/ears/.env"
names="PLAIN QUOTED SINGLE NOTED EXPORTED SPACED COLON TWICE EQUALS OFF EMPTY MISSING WINDOWS WINQUOTED"
expected="one|two words|three|four|five|six|seven|new|abc=def==||||eight|nine|"

scripts=()
for file in "$here"/*.sh; do
  [[ "$file" == *.test.sh ]] || scripts+=("$file")
done
mapfile -t readers < <(grep -l '^setting() {$' "${scripts[@]}")
check "the scripts that read settings are found" "yes" "$([ "${#readers[@]}" -ge 16 ] && echo yes || echo "only ${#readers[@]}")"
for file in "${readers[@]}"; do
  got=$(cd "$work" && env_file="$work/.env" settings="$work/.env" dir="$work" bash -c "$(sed -n '/^setting() {$/,/^}$/p' "$file")"'; for name in $2; do printf "%s|" "$(setting "$name" "$1")"; done' - "$work/.env" "$names")
  check "${file##*/} reads every setting as Compose does: quotes, notes, export, spaces, the lowest line of two, and Windows line endings" "$expected" "$got"
done

raw=$(grep -nE "(grep|sed|awk|cut)[^|]*['\"]\^?[A-Z][A-Z0-9_]+=[^|]*\.env|(grep|sed|awk)[^|]*['\"]\^?[A-Z][A-Z0-9_]+=[^|]*\"\\\$(env_file|settings)\"|\. [^ ]*\.env" "${scripts[@]}" | sed "s|^$here/||" | grep -vE '^(jellyfin-user\.sh:[0-9]+:kept=|lab-ai\.sh:[0-9]+:.*lab/anthropic\.env|hub-update\.sh:)')
check "and none of them reads one straight from a settings file, where quotes, a note or a Windows line ending would stay in it" "" "$raw"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
