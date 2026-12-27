#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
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

check_has() {
  if [[ "$3" == *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected to find: $2"
    echo "  in: $3"
  fi
}

image=$(sed -n 's/^node_image=//p' "$here/patches.sh")
copy="$work/repo"
mkdir "$copy"
(cd "$repo" && git ls-files -z -- api hub jarvis mcp ears host docs caddy compose .claude README.md CLAUDE.md docker-compose.yaml ':!hub/map' ':!*.wasm' ':!*.task' ':!*.bin' ':!*.png' | tar --null --no-recursion --ignore-failed-read -T - -cf - 2> /dev/null) | tar -C "$copy" -xf -
cp "$here/fit.mjs" "$copy/host/"
mkdir "$work/pristine"
cp -r "$copy/." "$work/pristine/"

use_docker=no
if command -v docker > /dev/null 2>&1 && docker info > /dev/null 2>&1; then use_docker=yes; fi

fit() {
  if [ "$use_docker" = yes ]; then
    tar -C "$copy" -cf - . | docker run --rm -i --network none -u node --cap-drop ALL -e FIT_SWITCHES="${1:-}" "$image" sh -c 'mkdir /tmp/r && tar -C /tmp/r -xf - && cd /tmp/r && node host/fit.mjs /tmp/r' 2>&1
  else
    FIT_SWITCHES="${1:-}" node "$copy/host/fit.mjs" "$copy" 2>&1
  fi
}

restore() {
  local file
  for file in "$@"; do cp "$work/pristine/$file" "$copy/$file"; done
}

change() {
  python3 -I - "$copy/$1" "$2" "$3" << 'PY'
import sys
path, old, new = sys.argv[1:4]
text = open(path, encoding="utf-8").read()
if old not in text:
    sys.exit("not in " + path + ": " + old)
open(path, "w", encoding="utf-8").write(text.replace(old, new, 1))
PY
}

output=$(fit)
check "the repo as it is has nothing wrong" "" "$(grep '^wrong ' <<< "$output")"
check_has "and it says it got to the end" "checked 0 wrong," "$output"

change hub/room.html 'href="/#house/room"' 'href="/"'
check_has "a side page that goes back to Home, not to the page it's opened from, as before patch 505" "wrong phone: room.html is opened from house and goes back to home" "$(fit)"
restore hub/room.html

change hub/room.html 'href="/#house/room"' 'href="#nowhere"'
check_has "a side page with no way back" "wrong phone: room.html has no way back to the app" "$(fit)"
restore hub/room.html

echo '<!doctype html><title>Lost</title>' > "$copy/hub/lost.html"
check_has "a page nothing opens" "wrong phone: nothing opens lost.html" "$(fit)"
rm "$copy/hub/lost.html"

change hub/sections.js 'tab: "more", place: "security"' 'tab: "more", place: "safety"'
check_has "a page of the app nothing leads to" "wrong phone: nothing opens the page What the hub knows about me" "$(fit)"
restore hub/sections.js

change hub/index.html 'data-doors="workshop"' 'data-doors="workshops"'
check_has "a studio, once the Workshop has no tiles" "wrong phone: nothing opens the page Circuit studio" "$(fit)"
restore hub/index.html

change hub/src/circuits/ui/top-bar.tsx 'href="/#workshop"' 'href="/#more"'
check "a studio that goes back to the tab its tile's page is under" "" "$(fit | grep '^wrong ')"
restore hub/src/circuits/ui/top-bar.tsx

change hub/sections.js 'icon: "bin"' 'icon: "dustbin"'
check_has "a page whose picture doesn't exist" "wrong phone: the page Bins has no picture called dustbin" "$(fit)"
restore hub/sections.js

change api/src/modules/opens/ids.ts '"countdowns", "lists"' '"lists"'
check_has "a page the hub doesn't know can be opened" "wrong phone: the hub's list of what can be opened hasn't got lists/countdowns" "$(fit)"
restore api/src/modules/opens/ids.ts

change hub/sections.js 'file: "circuits.html"' 'file: "circuit.html"'
output=$(fit)
check_has "a tile that opens a file that isn't there" "wrong phone: the page Circuit studio opens circuit.html, which isn't there" "$output"
restore hub/sections.js

change hub/src/circuits/ui/top-bar.tsx 'href="/#workshop"' 'href="/#circuits"'
check_has "a file a tile opens, whose way back only opens it again" "wrong phone: circuits.html is opened from more and goes back to circuits" "$(fit)"
restore hub/src/circuits/ui/top-bar.tsx

change hub/index.html 'id="page-bins"' 'id="page-dustbins"'
check_has "a page on the map and not in the app" "wrong phone: the page Bins is on the map but not in index.html" "$(fit)"
restore hub/index.html

change api/src/modules/wall/pages.ts '"weather", "sky"' '"weather"'
check_has "a wall page in no folder" "wrong wall: the page Night sky isn't in a folder" "$(fit)"
restore api/src/modules/wall/pages.ts

change api/src/modules/wall/pages.ts '"weather", "sky"' '"weather", "sky", "mail"'
check_has "a wall page in two" "wrong wall: the page Your email is in Your day > Weather and Your day > Mail" "$(fit)"
restore api/src/modules/wall/pages.ts

change api/src/modules/wall/pages.ts 'say: ["show me the football", "show me the fixtures", "show me the league table"]' 'say: []'
check_has "a wall page no words open" "wrong wall: no words open the page Football" "$(fit)"
restore api/src/modules/wall/pages.ts

change api/src/modules/wall/pages.ts 'say: ["show me the football", "show me the fixtures", "show me the league table"]' 'say: ["show me the football", "show me my email"]'
check_has "words that are meant to open two" "wrong wall: \"show me my email\" is meant to open two pages, football and mail" "$(fit)"
restore api/src/modules/wall/pages.ts

change api/src/modules/wall/pages.ts '{ id: "football", title: "Football"' '{ id: "zebra", title: "The zebra"'
output=$(fit)
check_has "a wall page nothing draws" "wrong wall: nothing draws the page The zebra" "$output"
restore api/src/modules/wall/pages.ts

change api/src/modules/settings/registry.ts '{ key: "PLANES",' '{ key: "PLANES_BY_POST",'
check_has "a setting README never mentions" "wrong settings: README never mentions PLANES_BY_POST" "$(fit)"
restore api/src/modules/settings/registry.ts

change docs/patches.md '`host/settings-check.sh`' '`host/settings-checker.sh`'
check_has "a doc that names a file that's gone" "wrong docs: docs/patches.md names a file that isn't there: host/settings-checker.sh" "$(fit)"
restore docs/patches.md

change api/src/modules/wall/pages.ts 'export const wallPages' 'export const wallPages = ; export const other'
output=$(fit)
check_has "a file that can't be read is said, not skipped" "wrong wall: couldn't be checked" "$output"
check_has "and the other checks still run" "checked " "$output"
restore api/src/modules/wall/pages.ts

change api/src/modules/settings/registry.ts 'export const jarvisNames: Readonly<Record<string, string>> = {' 'export const jarvisNames: Readonly<Record<string, string>> = { JARVIS_WRAPPED: "made up, for this test",'
change README.md '`WRAPPED`' '`WRAPPED` and `JARVIS_WRAPPED`'
check_has "a setting of Jarvis's that's one of the hub's over again is wrong, whatever either is set to" "wrong settings: JARVIS_WRAPPED is the hub's WRAPPED over again, and Jarvis follows the hub's own switches now (jarvis/src/twins.ts)" "$(fit)"
restore api/src/modules/settings/registry.ts README.md

output=$(fit "CANVAS=on")
check_has "one he keeps a switch of his own for, on in the hub and off in Jarvis, is worth a look" "look settings: CANVAS is on in the hub and JARVIS_CANVAS is off, so Jarvis does nothing with it" "$output"
check "but isn't wrong" "" "$(grep '^wrong ' <<< "$output")"
check_has "and the other way round" "look settings: JARVIS_CANVAS is on and CANVAS is off in the hub, so Jarvis has nothing to ask it for" "$(fit "JARVIS_CANVAS=on")"
check "with both on there's nothing to say" "" "$(fit "CANVAS=on JARVIS_CANVAS=on" | grep CANVAS)"
check "and with no switches given, as for a batch being tried, nothing is guessed" "" "$(fit | grep CANVAS)"
check "a value that isn't on, off or set is never taken in" "" "$(fit "CANVAS=on JARVIS_CANVAS=a-secret" | grep secret)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
