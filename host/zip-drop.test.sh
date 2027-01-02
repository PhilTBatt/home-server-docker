#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "${work:?}"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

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

mkdir -p "$work/in" "$work/work" "$work/patches/done" "$work/repo/host"
cp "$here/patches.sh" "$here/zip-drop.py" "$work/repo/host/"

make() {
  python3 -I - "$1" "$2" "${3:-}" << 'PY'
import json, sys, zipfile
path, name, more = sys.argv[1:4]
batch = {"format": 1, "name": name, "base": {"commit": "a" * 40, "tree": "b" * 40}, "patches": [{"name": "one", "file": "01-one.patch", "subject": "One plain line", "tree": "c" * 40}]}
if more == "long":
    batch["chat"] = " " * 1100000
with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as out:
    out.writestr("batch.json", json.dumps(batch))
    out.writestr("01-one.patch", "a patch " + more)
PY
}

checked() {
  bash "$work/repo/host/patches.sh" check "$1"
}

place() {
  sha=$(sha256sum "$1" | cut -d' ' -f1)
  cp "$1" "$work/work/zip"
  python3 -I "${4:-$here/zip-drop.py}" place "$work/work" "$work/patches" "$work/untold" "$sha" "$2" "A chat" "$3"
}

make "$work/one.zip" one
make "$work/long.zip" one long
echo no > "$work/no.zip"
check "the patch script says a zip's batch name" "0|one" "$(out=$(checked "$work/one.zip"); echo "$?|$out")"
check "or why it wouldn't take it" "1|it isn't a zip file" "$(out=$(checked "$work/no.zip"); echo "$?|$out")"
check "a batch.json over 1 MB is refused before it's read" "1|its batch.json is over 1 MB" "$(out=$(checked "$work/long.zip"); echo "$?|$out")"

check "a zip is put in place" "placed" "$(place "$work/one.zip" batch-one.zip one | cut -f1)"
check "with its line and the phone's" "1|placed|batch-one.zip" "$(grep -c "^$(sha256sum < "$work/one.zip" | cut -d" " -f1)" "$work/patches/.delivered.tsv")|$(cut -f1,2 "$work/untold" | tr '\t' '|')"
check "and nothing else is left in patches/" ".delivered.tsv batch-one.zip done" "$(ls -A "$work/patches" | LC_ALL=C sort | paste -sd' ')"
rm "$work/untold"
check "the same one again is the same, and the phone's line is there for a run that was cut off" "same|1" "$(place "$work/one.zip" batch-one.zip one | cut -f1)|$(wc -l < "$work/untold")"

rm -rf "$work/untold" "$work/patches"
mkdir -p "$work/patches"
sed 's/os.link(spare, goes)/raise OSError/' "$here/zip-drop.py" > "$work/fails.py"
check "one that couldn't be put in is never told to the phone as waiting, though its line is written first" "stuck|no|1|no" "$(place "$work/one.zip" batch-one.zip one "$work/fails.py" | cut -f1)|$([ -e "$work/untold" ] && echo yes || echo no)|$(wc -l < "$work/patches/.delivered.tsv")|$([ -e "$work/patches/batch-one.zip" ] && echo yes || echo no)"
sed 's/^spare_bytes = .*/spare_bytes = 1 << 62/' "$here/zip-drop.py" > "$work/full.py"
check "with the disk nearly full it waits" "stuck	there's less than 1 GB free on the server" "$(place "$work/one.zip" batch-one.zip one "$work/full.py")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
