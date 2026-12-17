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

problems() {
  local root="$1" file name path lines characters paths
  lines=$(wc -l < "$root/CLAUDE.md")
  characters=$(wc -m < "$root/CLAUDE.md")
  [ "$lines" -lt 200 ] || echo "CLAUDE.md has $lines lines"
  [ "$characters" -lt 10000 ] || echo "CLAUDE.md has $characters characters"
  for file in "$root"/.claude/rules/*.md; do
    name=$(basename "$file")
    characters=$(wc -m < "$file")
    [ "$characters" -lt 40000 ] || echo "$name has $characters characters"
    grep -q -F -- "\`$name\`" "$root/CLAUDE.md" || echo "$name isn't on the map in CLAUDE.md"
    paths=$(awk 'NR == 1 && $0 != "---" { exit } NR > 1 && $0 == "---" { exit } /^  - "/ { gsub(/^  - "|"$/, ""); print }' "$file")
    [ -n "$paths" ] || echo "$name has no paths"
    while IFS= read -r path; do
      [ -n "$path" ] || continue
      [ -n "$(git -C "$root" ls-files --cached --others --exclude-standard -- ":(glob)$path" | head -1)" ] || echo "$name: no file matches $path"
    done <<< "$paths"
  done
  while IFS= read -r name; do
    [ -f "$root/.claude/rules/$name" ] || echo "CLAUDE.md names $name, which isn't in .claude/rules"
  done < <(sed -n '/^## Where things are/,/^## Commands/p' "$root/CLAUDE.md" | grep '^|' | grep -o '`[a-z-]*\.md`' | tr -d '`' | sort -u)
}

check "this repo's notes are short, on the map, and about files that exist" "" "$(LC_ALL=C.UTF-8 problems "$repo")"

work=$(mktemp -d) || exit 1
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/.claude/rules" "$work/api"
git -C "$work" init -q
echo one > "$work/api/one.ts"
map() {
  printf '# Hub\n## Where things are\n| part | notes |\n| api | `api.md` |\n%s## Commands\n' "${1:-}" > "$work/CLAUDE.md"
}
note() {
  printf -- '---\npaths:\n%s---\n\n# Api\n\n- a note\n' "$1" > "$work/.claude/rules/api.md"
}
map
note $'  - "api/**"\n'
git -C "$work" add -A
check "a small repo in order has nothing to say" "" "$(problems "$work")"
note $'  - "api/two.ts"\n'
check "a path that matches nothing is named" "api.md: no file matches api/two.ts" "$(problems "$work")"
note ""
check "a file with no paths would load in every session, so it's named" "api.md has no paths" "$(problems "$work")"
printf '# Api\n\n  - "api/**"\n' > "$work/.claude/rules/api.md"
check "a list outside the top of the file isn't its paths" "api.md has no paths" "$(problems "$work")"
note $'  - "api/**"\n'
head -c 40000 /dev/zero | tr '\0' x >> "$work/.claude/rules/api.md"
check "a file Claude Code would cut is named" "1" "$(problems "$work" | grep -c '^api.md has 40[0-9]* characters$')"
note $'  - "api/**"\n'
map $'| gone | `gone.md` |\n'
check "a name on the map with no file is named" "CLAUDE.md names gone.md, which isn't in .claude/rules" "$(problems "$work")"
map
cp "$work/.claude/rules/api.md" "$work/.claude/rules/extra.md"
check "a file that isn't on the map is named" "extra.md isn't on the map in CLAUDE.md" "$(problems "$work")"
rm "$work/.claude/rules/extra.md"
for _ in $(seq 200); do echo >> "$work/CLAUDE.md"; done
check "a long CLAUDE.md is named" "CLAUDE.md has 205 lines" "$(problems "$work")"
map
head -c 10000 /dev/zero | tr '\0' x >> "$work/CLAUDE.md"
check "and so is one with a lot on each line" "1" "$(problems "$work" | grep -c '^CLAUDE.md has 10[0-9]* characters$')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
