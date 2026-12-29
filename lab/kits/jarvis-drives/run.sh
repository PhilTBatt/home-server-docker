#!/bin/bash

cd "$(dirname "$0")/../../.." || exit 1

kit=lab/kits/jarvis-drives
mounts=(-v "$PWD/$kit:/kit:ro")
clean=()
kept=""
for word in "$@"; do
  case "$word" in
    --stand-in) clean=(env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/node) ;;
    --keep) kept="lab/reports/$(date -u +%Y%m%d-%H%M%S)-jarvis-drives" ;;
  esac
done
[ ${#clean[@]} -eq 0 ] || kept=""

for folder in jarvis/dist jarvis/dist-check jarvis/data; do
  if [ -L "$folder" ] || [ ! -d "$folder" ]; then
    echo "There's no $folder folder yet. Start Jarvis once (home-hub-jarvis start), which makes it, then run this again. Nothing was sent." >&2
    exit 1
  fi
done

if [ -n "$kept" ]; then
  mkdir -p lab/reports && chmod 700 lab/reports && mkdir -m 700 "$kept" || exit 1
  mounts+=(-v "$PWD/$kept:/kept")
fi

docker compose run --rm "${mounts[@]}" jarvis "${clean[@]}" sh -c 'node_modules/.bin/tsc --noCheck --outDir dist-check < /dev/null && exec node /kit/run.mjs /app/dist-check "$@"' sh "$@"
status=$?
if [ -n "$kept" ]; then
  if [ -s "$kept/answers.json" ]; then echo "Kept in $kept"; else rmdir "$kept" 2> /dev/null; fi
fi
exit "$status"
