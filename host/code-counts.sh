#!/bin/bash

set -u -o pipefail

cd "$(dirname "$0")/.." || exit 1
data=${CODE_COUNTS_DATA:-api/data/patches}

stop() {
  echo "$1" >&2
  exit 1
}

[ "$(git rev-parse --is-shallow-repository 2> /dev/null)" = false ] || stop "This needs the repo's whole git history, so nothing was counted."

history=$(TZ=Europe/London git log --date=format-local:%Y-%m-%d --format='%cd %s') || stop "Git's history couldn't be read, so nothing was counted."
counted=$(LC_ALL=C sort -s -k1,1 <<< "$history" | LC_ALL=C awk '
  { commits++; if ($2 ~ /^[0-9]+:$/) patches++ }
  $1 != day { if (day != "") days = days sprintf("[\"%s\",%d,%d],", day, before, numbered); day = $1 }
  { before = commits; numbered = patches + 0 }
  END { printf "\"commits\":%d,\"patches\":%d,\"days\":[%s[\"%s\",%d,%d]]", commits, patches + 0, days, day, commits, patches + 0 }
')
tests=$(git grep -hE '^[[:space:]]*(test|it)\(' HEAD -- '*.test.ts' '*.test.js' | wc -l)

mkdir -p "$data" || exit 1
printf '{"at":"%s","tests":%d,%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$tests" "$counted" > "$data/.counts.new" && mv -f "$data/.counts.new" "$data/counts.json"
