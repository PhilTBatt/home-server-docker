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
check "the workflows use actions" "8" "$(grep -c . <<< "$uses")"
check "every action is pinned by its full commit, so a moved tag can't change what runs" "" "$(grep -v -E 'uses: [A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+@[0-9a-f]{40}$' <<< "$uses")"
check "no workflow uses a version tag or branch" "0" "$(grep -c -E '@(v[0-9]|main|master)' <<< "$uses")"

dependabot=$(cat "$repo/.github/dependabot.yml")
for ecosystem in npm github-actions docker docker-compose pip; do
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
for wanted in "$repo"/*/requirements.txt; do
  folder=$(basename "$(dirname "$wanted")")
  check "Dependabot's pip entry covers $folder's packages" "1" "$(sed -n '/package-ecosystem: pip$/,/schedule:/p' <<< "$dependabot" | grep -c -x "    directory: /$folder")"
done
check "a newer Python than 3.13 is never proposed, as Blender's package only runs on that one" "python|semver-major|semver-minor" "$(sed -n '/package-ecosystem: docker$/,/package-ecosystem: docker-compose$/p' <<< "$dependabot" | sed -n -e 's/^      - dependency-name: //p' -e 's/^          - version-update://p' | paste -sd '|')"
check "and the compose files, at the top and in compose/, so the lab's pins move with the main file's" "    directories:|/|/compose" "$(sed -n '/package-ecosystem: docker-compose$/,/schedule:/p' <<< "$dependabot" | sed -n -e '/^    director/p' -e 's/^      - //p' | paste -sd '|')"
check "every entry waits a few days before proposing an update" "5" "$(grep -c -x '      default-days: 3' <<< "$dependabot")"
check "only npm and pip, the two of the five that GitHub says support it, wait longer for a major version" "npm|pip" "$(awk '/^  - package-ecosystem:/ { entry = $3 } /semver-major-days/ { print entry }' <<< "$dependabot" | paste -sd '|')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
