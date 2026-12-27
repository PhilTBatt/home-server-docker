#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out=test/out
CHECKED=address,undefined bash test/build.sh "$out/checked"
node --test test/agree.test.mjs
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$out/shots"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -keyout "$work/key" -out "$work/root" -days 30 -subj "/CN=Made-up root" 2> /dev/null
root=$(grep -v -- ----- "$work/root" | tr -d '\n')
if [ -n "${KIT:-}" ]; then
  "$out/checked/check" ../../hub/drive-examples.json "$root" "$out/shots" "$KIT/tools/frames/robot/00.jpg"
  bash test/build.sh "$out"
  node test/drive.mjs --tools "$KIT/tools" --seconds "${SECONDS_TO_DRIVE:-300}"
else
  "$out/checked/check" ../../hub/drive-examples.json "$root" "$work"
  echo "Set KIT to the drive mode kit's folder to drive its pretend robot too."
fi
