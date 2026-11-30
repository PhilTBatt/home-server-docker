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
build=("${base[@]}" --network none -v "$PWD/hub/node_modules:/hub/node_modules:ro" -v "$PWD/hub/dist:/hub/dist")

"${install[@]}" "$image" npm ci --ignore-scripts --no-audit --no-fund || exit 1
if [ "$watch" = yes ]; then
  echo "Watching hub/src: every save rebuilds hub/dist. Stop it with Ctrl+C."
  exec "${build[@]}" -it "$image" npm run watch
fi
"${build[@]}" "$image" npm run build || exit 1
echo "Built the wall's Preact pages into hub/dist."
