#!/bin/bash

case "${1:-}" in
  "") watch=no ;;
  --watch) watch=yes ;;
  *)
    echo "Usage: bash host/hub-build.sh [--watch]" >&2
    exit 1
    ;;
esac

cd "$(dirname "$0")/.." || exit 1

if [ ! -f hub/package.json ]; then
  echo "There's no hub/package.json, so there's nothing to build." >&2
  exit 1
fi

image=$(docker compose images -q api 2> /dev/null | head -n 1)
if [ -z "$image" ]; then
  echo "The API's image isn't there to build with. Start the API with: docker compose up --build --wait api" >&2
  echo "Then run this again." >&2
  exit 1
fi

mkdir -p hub/node_modules hub/dist || exit 1
base=(docker run --rm --init --cap-drop ALL --security-opt no-new-privileges -u node -v "$PWD/hub:/hub:ro" -w /hub)
install=("${base[@]}" -v "$PWD/hub/node_modules:/hub/node_modules")
build=("${base[@]}" --network none -v "$PWD/hub/node_modules:/hub/node_modules:ro")

"${install[@]}" "$image" npm ci --ignore-scripts --no-audit --no-fund || exit 1
if [ "$watch" = yes ]; then
  echo "Watching hub/src: every save rebuilds hub/dist. Stop it with Ctrl+C."
  exec "${build[@]}" -v "$PWD/hub/dist:/hub/dist" -it "$image" npm run watch
fi
out=$(mktemp -d) || exit 1
trap 'rm -rf -- "$out"' EXIT
"${build[@]}" -v "$out:/hub/dist" "$image" npm run build || exit 1
if [ -n "$(find "$out" ! -type f ! -type d -print -quit)" ]; then
  echo "The build made something that isn't a plain file or folder (a link, say), which Caddy would follow, so hub/dist wasn't changed." >&2
  exit 1
fi
rm -rf hub/dist && mkdir hub/dist && cp -R "$out/." hub/dist/ || exit 1
echo "Built the wall's Preact pages into hub/dist."
