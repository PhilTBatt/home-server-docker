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

uses=$(grep -h -E '^[[:space:]]*-?[[:space:]]*uses:' "$repo"/.github/workflows/*.yaml)
check "the workflows use actions" "6" "$(grep -c . <<< "$uses")"
check "every action is pinned by its full commit, so a moved tag can't change what runs" "" "$(grep -v -E 'uses: [A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+@[0-9a-f]{40}$' <<< "$uses")"
check "no workflow uses a version tag or branch" "0" "$(grep -c -E '@(v[0-9]|main|master)' <<< "$uses")"

dependabot=$(cat "$repo/.github/dependabot.yml")
for ecosystem in npm github-actions docker docker-compose; do
  check "Dependabot watches $ecosystem" "1" "$(grep -c -x "  - package-ecosystem: $ecosystem" <<< "$dependabot")"
done
for dockerfile in "$repo"/*/Dockerfile; do
  folder=$(basename "$(dirname "$dockerfile")")
  check "Dependabot's docker entry covers $folder's Dockerfile" "1" "$(sed -n '/package-ecosystem: docker$/,/schedule:/p' <<< "$dependabot" | grep -c -x "      - /$folder")"
done
for manifest in "$repo"/*/package.json; do
  folder=$(basename "$(dirname "$manifest")")
  check "Dependabot's npm entry covers $folder's packages" "1" "$(sed -n '/package-ecosystem: npm$/,/schedule:/p' <<< "$dependabot" | grep -c -x "      - /$folder")"
done
check "and the compose files, at the top and in compose/, so the lab's pins move with the main file's" "    directories:|/|/compose" "$(sed -n '/package-ecosystem: docker-compose$/,/schedule:/p' <<< "$dependabot" | sed -n -e '/^    director/p' -e 's/^      - //p' | paste -sd '|')"
check "every entry waits a few days before proposing an update" "4" "$(grep -c -x '      default-days: 3' <<< "$dependabot")"
check "only npm, the one of the four that GitHub says supports it, waits longer for a major version" "  - package-ecosystem: npm" "$(awk '/^  - package-ecosystem:/ { entry = $0 } /semver-major-days/ { print entry }' <<< "$dependabot")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
