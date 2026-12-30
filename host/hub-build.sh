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

installed=hub/node_modules/.installed
older_seconds=$((14 * 24 * 60 * 60))

packages_now() {
  [ -s hub/package-lock.json ] && [ ! -L hub/node_modules ] && [ -n "$(find hub/node_modules -mindepth 1 -maxdepth 1 ! -name .installed -print -quit)" ] || return 1
  {
    cat hub/package.json hub/package-lock.json
    grep '^FROM ' api/Dockerfile 2> /dev/null
    uname -m
    find hub/node_modules -mindepth 1 ! -path "$installed" -printf '%P %y %m %s %T@ %l\0' | LC_ALL=C sort -z
  } | sha256sum
}

builder_works() {
  "${build[@]}" "$image" npx --no-install esbuild --version > /dev/null
}

packages_are_here() {
  local now
  [ -f "$installed" ] && [ ! -L "$installed" ] && now=$(packages_now) && [ "$(cat "$installed")" = "$now" ] && builder_works
}

install_packages() {
  local now
  rm -f "$installed"
  "${install[@]}" "$image" npm ci --ignore-scripts --no-audit --no-fund && builder_works || return 1
  if now=$(packages_now); then (umask 022 && echo "$now" > "$installed") 2> /dev/null || rm -f "$installed"; fi
}

trap 'rmdir hub/dist 2> /dev/null; exit 130' INT
if packages_are_here; then
  echo "The pages' packages are already here, just as they were installed for this package-lock.json, so they aren't installed again."
elif ! install_packages; then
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
if ! { rm -rf hub/dist.next hub/dist.old && mkdir hub/dist.next && cp -R --preserve=timestamps "$out/." hub/dist.next/; }; then
  rm -rf hub/dist.next
  echo "The new pages couldn't be copied in (is the disk full?), so hub/dist wasn't changed." >&2
  exit 1
fi
kept_from_before() {
  local file name now since
  local -A replaced=()
  now=$(date +%s)
  if [ -f hub/dist/.older ] && [ ! -L hub/dist/.older ]; then
    while read -r since name; do
      if [[ "$since" =~ ^[0-9]{1,12}$ && -n "$name" ]]; then replaced[$name]=$since; fi
    done < hub/dist/.older
  fi
  while IFS= read -r -d '' file; do
    name=${file##*/}
    [ -e "hub/dist.next/$name" ] && continue
    since=${replaced[$name]:-$now}
    [ $((now - since)) -lt "$older_seconds" ] || continue
    { cp --preserve=timestamps "$file" "hub/dist.next/$name" && echo "$since $name" >> hub/dist.next/.older; } || return 1
  done < <(find hub/dist -maxdepth 1 -type f -name 'chunk-*.js' -print0 2> /dev/null)
}
if ! kept_from_before; then
  rm -rf hub/dist.next
  echo "The old pages' files couldn't be copied across (is the disk full?), so hub/dist wasn't changed." >&2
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
