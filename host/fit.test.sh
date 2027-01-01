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

change hub/index.html 'data-doors="studios"' 'data-doors="studio"'
check_has "a studio, once the Studios page has no tiles" "wrong phone: nothing opens the page Circuit studio" "$(fit)"
restore hub/index.html

change hub/index.html 'data-doors="workshop"' 'data-doors="workshops"'
check_has "the Studios page, once the Workshop has no tiles" "wrong phone: nothing opens the page Studios" "$(fit)"
restore hub/index.html

change hub/index.html '<h1>Workshop</h1>' '<h1>Workshop</h1><a href="tiny.html">x</a>'
check_has "a way to the tiny AI, which is hidden for now" "wrong phone: tiny.html is meant to be hidden for now, and the app has a way to it" "$(fit)"
restore hub/index.html

change hub/sections.js 'id: "circuits", tab: "workshop"' 'id: "circuits", tab: "more"'
check "a studio that goes back to the place its tile is in, with its tab another" "" "$(fit | grep '^wrong ')"
restore hub/sections.js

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

change hub/src/circuits/ui/top-bar.tsx 'href="/#studios"' 'href="/#circuits"'
check_has "a file a tile opens, whose way back only opens it again" "wrong phone: circuits.html is opened from workshop and goes back to circuits" "$(fit)"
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

for one in api mcp jarvis ears openscad blender robots look; do
  python3 -I - "$copy/docker-compose.yaml" "$one" << 'PY'
import sys
path, name = sys.argv[1:3]
text = open(path, encoding="utf-8").read()
at = text.index(f"\n  {name}:\n")
old = "    cap_drop:\n      - ALL\n"
found = text.index(old, at)
open(path, "w", encoding="utf-8").write(text[:found] + text[found + len(old):])
PY
  check "a container of ours that keeps Linux's special powers: $one" "wrong containers: $one is one of ours and keeps Linux's special powers (cap_drop: ALL)" "$(fit | grep '^wrong ')"
  restore docker-compose.yaml
done

change docker-compose.yaml $'    init: true\n    read_only: true\n    cap_drop:\n      - ALL\n    security_opt:\n      - no-new-privileges:true\n    pids_limit: 256' $'    init: true\n    pids_limit: 256'
check "the hub's container without any of the three says all three" "wrong containers: api is one of ours and can write its own files (read_only: true), keeps Linux's special powers (cap_drop: ALL), could gain more (no-new-privileges)" "$(fit | grep '^wrong ')"
restore docker-compose.yaml

sed -i '1s/^services:$/services:\n  greeter:\n    build: .\/api\n/' "$copy/docker-compose.yaml"
check_has "a new container of ours added without them" "wrong containers: greeter is one of ours and can write its own files" "$(fit)"
restore docker-compose.yaml

sed -i '1s/^services:$/services:\n  helper:\n    image: python:3.14-slim\n    read_only: true\n    cap_drop:\n      - ALL\n    security_opt:\n      - no-new-privileges:true\n/' "$copy/docker-compose.yaml"
check "a new container that isn't on the list of ready-made apps counts as ours, whatever its image is, and one that says no user runs as root" "wrong containers: helper is one of ours and runs as root" "$(fit | grep '^wrong ')"
restore docker-compose.yaml

change mcp/Dockerfile $'\nUSER node\n' $'\n'
check "one built here whose Dockerfile never leaves root" "wrong containers: mcp is one of ours and runs as root" "$(fit | grep '^wrong ')"
restore mcp/Dockerfile

change docker-compose.yaml '    container_name: robots' $'    container_name: robots\n    cap_add:\n      - NET_ADMIN'
check "one that's handed a power back" "wrong containers: robots is one of ours and has a line that loosens it" "$(fit | grep '^wrong ')"
restore docker-compose.yaml

change compose/docker-compose.sound.yaml $'  jarvis:\n' $'  jarvis:\n    read_only: false\n'
check "and an add-on file that undoes it, which docker compose would let win" "wrong containers: compose/docker-compose.sound.yaml loosens jarvis" "$(fit | grep '^wrong ')"
restore compose/docker-compose.sound.yaml

python3 -I - "$copy/docker-compose.yaml" << 'PY'
import sys
path = sys.argv[1]
text = open(path, encoding="utf-8").read()
old = "    security_opt:\n      - no-new-privileges:true\n"
at = text.index(old, text.index("\n  sonarr:\n"))
open(path, "w", encoding="utf-8").write(text[:at] + text[at + len(old):])
PY
check "a ready-made app that could gain powers" "wrong containers: sonarr is a ready-made app that could gain more of Linux's special powers (no-new-privileges)" "$(fit | grep '^wrong ')"
restore docker-compose.yaml

printf 'nothing: here\n' > "$copy/docker-compose.yaml"
check_has "a compose file it can't read is said, not passed" "wrong containers: no service could be read in docker-compose.yaml" "$(fit)"
restore docker-compose.yaml

change api/src/modules/wall/pages.ts 'export const wallPages' 'export const wallPages = ; export const other'
output=$(fit)
check_has "a file that can't be read is said, not skipped" "wrong wall: couldn't be checked" "$output"
check_has "and the other checks still run" "checked " "$output"
restore api/src/modules/wall/pages.ts

change api/src/modules/settings/registry.ts 'export const jarvisNames: Readonly<Record<string, string>> = {' 'export const jarvisNames: Readonly<Record<string, string>> = { JARVIS_WALL_LOW_POWER: "made up, for this test",'
change README.md '`WALL_LOW_POWER`' '`WALL_LOW_POWER` and `JARVIS_WALL_LOW_POWER`'
check_has "a setting of Jarvis's that's one of the hub's over again is wrong, whatever either is set to" "wrong settings: JARVIS_WALL_LOW_POWER is the hub's WALL_LOW_POWER over again, and Jarvis follows the hub's own switches now (jarvis/src/twins.ts)" "$(fit)"
restore api/src/modules/settings/registry.ts README.md

output=$(fit "TEACH=on")
check_has "one he keeps a switch of his own for, on in the hub and off in Jarvis, is worth a look" "look settings: TEACH is on in the hub and JARVIS_TEACH is off, so Jarvis does nothing with it" "$output"
check "but isn't wrong" "" "$(grep '^wrong ' <<< "$output")"
check_has "and the other way round" "look settings: JARVIS_TEACH is on and TEACH is off in the hub, so Jarvis has nothing to ask it for" "$(fit "JARVIS_TEACH=on")"
check "with both on there's nothing to say" "" "$(fit "TEACH=on JARVIS_TEACH=on" | grep TEACH)"
check "and with no switches given, as for a batch being tried, nothing is guessed" "" "$(fit | grep TEACH)"
check "a value that isn't on, off or set is never taken in" "" "$(fit "TEACH=on JARVIS_TEACH=a-secret" | grep secret)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
