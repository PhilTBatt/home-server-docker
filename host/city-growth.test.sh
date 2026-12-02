#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
growth="$repo/api/src/modules/wall/growth.ts"
map="$repo/api/src/modules/wall/server-map.ts"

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

if ! git -C "$repo" rev-parse --verify --quiet 6449d61^{commit} > /dev/null; then
  echo "FAIL: this needs the repo's whole git history (a full clone, not a shallow one)"
  echo "0 passed, 1 failed"
  exit 1
fi

services_at() {
  git -C "$repo" ls-tree -r --name-only "$1" | grep -E '(^|/)docker-compose(\.[a-z]+)?\.ya?ml$' | grep -vE '(^|/)docker-compose\.lab\.ya?ml$' | while read -r file; do
    git -C "$repo" show "$1:$file" | awk '/^services:/ { on = 1; next } /^[^ #]/ { on = 0 } on && /^  [a-zA-Z0-9_.-]+:[ \t]*$/ { sub(/^  /, ""); sub(/:.*/, ""); print }'
  done | sed 's/^uptime-kuma$/kuma/; s/^adguardhome$/adguard/' | sort -u | tr '\n' ' '
}

stages=$(grep -E '^  \{ commit: "[0-9a-f]{7}"' "$growth")
check "the page has five stages, one per line" "5" "$(printf '%s\n' "$stages" | grep -c .)"

built=""
while read -r line; do
  commit=$(sed -E 's/.*commit: "([0-9a-f]{7})".*/\1/' <<< "$line")
  date=$(sed -E 's/.*date: "([0-9-]{10})".*/\1/' <<< "$line")
  commits=$(sed -E 's/.*commits: ([0-9]+),.*/\1/' <<< "$line")
  records=$(sed -E 's/.*records: ([0-9]+),.*/\1/' <<< "$line")
  adds=$(grep -oE '\{ id: "[a-z0-9-]+"' <<< "$line" | sed -E 's/.*"(.*)"/\1/' | tr '\n' ' ')
  check "stage $commit is a commit in this repo" "yes" "$(git -C "$repo" rev-parse --verify --quiet "$commit^{commit}" > /dev/null && echo yes || echo no)"
  check "stage $commit is on the main line" "yes" "$(git -C "$repo" merge-base --is-ancestor "$commit" HEAD && echo yes || echo no)"
  check "stage $commit's date" "$date" "$(git -C "$repo" log -1 --format=%ad --date=short "$commit")"
  check "stage $commit's commit count" "$commits" "$(git -C "$repo" rev-list --count --first-parent "$commit")"
  check "stage $commit's decision records" "$records" "$(git -C "$repo" ls-tree --name-only "$commit" docs/decisions/ 2> /dev/null | grep -cE '/[0-9]{4}-[a-z0-9-]+\.md$')"
  built=$(printf '%s\n' $built $adds | sort -u | tr '\n' ' ')
  check "by stage $commit the compose files have exactly the buildings of every stage so far" "$built" "$(services_at "$commit")"
  if [ "$commits" -gt 1 ]; then
    check "just before stage $commit the stage wasn't complete yet, so it's the commit it was reached" "yes" "$([ "$(services_at "$commit^")" != "$built" ] && echo yes || echo no)"
  fi
done <<< "$stages"

containers=$(grep -E '^  \{ id: "[a-z0-9-]+", .*container: "(always|sometimes)"' "$map" | sed -E 's/^  \{ id: "([a-z0-9-]+)".*/\1/' | sort -u | tr '\n' ' ')
check "the stages together are the server map's containers" "$containers" "$built"
check "today's compose files have the server map's containers" "$containers" "$(services_at HEAD)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
