#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
timeline="$repo/api/src/modules/wall/timeline.ts"
decisions="$repo/docs/decisions"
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

named=$(grep -o 'record: "[0-9]\{4\}-[a-z0-9-]*"' "$timeline" | sed 's/^record: "//; s/"$//')
check "the timeline names its milestones' records" "9" "$(printf '%s\n' "$named" | grep -c .)"
for name in $named; do
  check "the milestone record $name is in docs/decisions" "yes" "$([ -f "$decisions/$name.md" ] && echo yes || echo no)"
  heading=$(grep -c "^# ${name:0:4}\. " "$decisions/$name.md" 2>/dev/null)
  dated=$(grep -c '^- Date: [0-9]\{4\}-[0-9][0-9]-[0-9][0-9]$' "$decisions/$name.md" 2>/dev/null)
  check "the milestone record $name has its number heading and a date" "1 1" "${heading:-0} ${dated:-0}"
done

unreadable=0
for file in "$decisions"/[0-9][0-9][0-9][0-9]-*.md; do
  base=$(basename "$file")
  if ! grep -q "^# ${base:0:4}\. " "$file" || ! grep -q '^- Date: [0-9]\{4\}-[0-9][0-9]-[0-9][0-9]$' "$file" || ! printf '%s' "$base" | grep -q '^[0-9]\{4\}-[a-z0-9-]\{1,120\}\.md$'; then
    unreadable=$((unreadable + 1))
    echo "  can't read the number heading, date or name of $base"
  fi
done
check "every record has a number heading, a date and a plain name, so the page can read it" "0" "$unreadable"

mount=$(awk '
  /^  api:$/ { inapi = 1; next }
  /^  [a-z][a-z0-9-]*:$/ { inapi = 0 }
  inapi && /source: \.\/docs\/decisions$/ { found = 1; next }
  found && /target:/ { target = $2; next }
  found && /read_only:/ { ro = $2; next }
  found && /create_host_path:/ { print target " " ro " " $2; found = 0 }
' "$compose")
check "the API gets the records read-only, at /decisions, and only if the folder is there" "/decisions true false" "$mount"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
