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

if [ ! -e hub/dist ] && [ -d hub/dist.old ]; then mv hub/dist.old hub/dist; fi
mkdir -p hub/node_modules hub/dist || exit 1
base=(docker run --rm --init --cap-drop ALL --security-opt no-new-privileges -u node -v "$PWD/hub:/hub:ro" -w /hub)
install=("${base[@]}" -v "$PWD/hub/node_modules:/hub/node_modules")
build=("${base[@]}" --network none -v "$PWD/hub/node_modules:/hub/node_modules:ro")

install_packages() {
  "${install[@]}" "$image" npm ci --ignore-scripts --no-audit --no-fund && "${build[@]}" "$image" npx --no-install esbuild --version > /dev/null
}

trap 'rmdir hub/dist 2> /dev/null; exit 130' INT
if ! install_packages; then
  echo "That didn't install (what went wrong is above), so it's being tried once more..."
  if ! install_packages; then
    rmdir hub/dist 2> /dev/null
    echo "The pages' packages couldn't be installed, and that was tried twice, so hub/dist wasn't changed. What went wrong is above: if it's about the network, check the internet. Then run: bash host/hub-build.sh" >&2
    exit 1
  fi
fi
trap - INT
if [ "$watch" = yes ]; then
  mkdir -p hub/dist || exit 1
  echo "Watching hub/src: every save rebuilds hub/dist. Stop it with Ctrl+C."
  exec "${build[@]}" -v "$PWD/hub/dist:/hub/dist" -it "$image" npm run watch
fi
out=$(mktemp -d) || exit 1
trap 'rm -rf -- "$out"; rmdir hub/dist 2> /dev/null' EXIT
"${build[@]}" -v "$out:/hub/dist" "$image" npm run build || exit 1
if [ -n "$(find "$out" ! -type f ! -type d -print -quit)" ]; then
  echo "The build made something that isn't a plain file or folder (a link, say), which Caddy would follow, so hub/dist wasn't changed." >&2
  exit 1
fi
if [ -z "$(find "$out" -type f -print -quit)" ]; then
  echo "The build made no files, so hub/dist wasn't changed." >&2
  exit 1
fi
if ! { rm -rf hub/dist.next hub/dist.old && mkdir hub/dist.next && cp -R "$out/." hub/dist.next/; }; then
  rm -rf hub/dist.next
  echo "The new pages couldn't be copied in (is the disk full?), so hub/dist wasn't changed." >&2
  exit 1
fi
if { [ ! -e hub/dist ] || mv hub/dist hub/dist.old; } && mv hub/dist.next hub/dist; then
  rm -rf hub/dist.old
else
  if [ ! -e hub/dist ] && [ -e hub/dist.old ]; then mv hub/dist.old hub/dist; fi
  rm -rf hub/dist.next
  echo "The new pages couldn't be put in place of the old ones, so hub/dist wasn't changed." >&2
  exit 1
fi
echo "Built the wall's Preact pages into hub/dist."
