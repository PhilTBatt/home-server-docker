#!/bin/bash
set -euo pipefail

usage() {
  echo "Usage: bash host/try-hub.sh [zip ...]   build a hub to try, with these zips in it, at https://try.home"
  echo "       bash host/try-hub.sh --clear     take it away"
}

cd "$(dirname "$0")/.."
repo=$PWD
image=node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
case "${1:-}" in
  -h | --help)
    usage
    exit 0
    ;;
  --clear)
    rm -rf try/site try/site.next
    echo "Cleared. https://try.home has nothing on it now."
    exit 0
    ;;
  -*)
    usage >&2
    exit 1
    ;;
esac

free=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo)
if [ "${TRY_MEM_MB:-$free}" -lt 2500 ]; then
  echo "Only ${TRY_MEM_MB:-$free} MB of memory is free and this can use 2500, so nothing was done." >&2
  exit 1
fi
mkdir -p try patches
exec 8> try/.lock 9> patches/.lock
flock -n 8 || { echo "This is already building one, so nothing was done." >&2; exit 1; }
flock -n 9 || { echo "host/patches.sh is going, and both at once is too much for the server. Run this when it's done." >&2; exit 1; }

zips=()
for asked in "$@"; do
  found=""
  for place in "$asked" "patches/$asked" "patches/$asked.zip" "patches/batch-$asked.zip"; do
    if [ -f "$place" ]; then
      found=$(realpath "$place")
      break
    fi
  done
  [ -n "$found" ] || { echo "There's no zip called $asked here or in patches/." >&2; exit 1; }
  zips+=("$found")
done

began=$(date +%s)
work=$(mktemp -d)
clean_up() {
  git worktree remove --force "$work/tree" 2> /dev/null || true
  rm -rf "$work"
  git worktree prune 2> /dev/null || true
}
trap clean_up EXIT
trap 'exit 130' INT TERM

git worktree add -q --detach "$work/tree" HEAD
names=""
for zip in "${zips[@]}"; do
  name=$(basename "$zip" .zip)
  files=$(python3 -I - "$zip" "$work/in/$name" << 'PY'
import json, os, re, sys, zipfile
path, to = sys.argv[1:]
named = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.patch")
with zipfile.ZipFile(path) as held:
    wanted = [one["file"] for one in json.loads(held.read("batch.json"))["patches"]]
    if not wanted or not all(isinstance(one, str) and named.fullmatch(one) for one in wanted) or sum(one.file_size for one in held.infolist()) > 200_000_000:
        sys.exit(1)
    os.makedirs(to)
    for one in wanted:
        with open(os.path.join(to, one), "wb") as out:
            out.write(held.read(one))
print("\n".join(wanted))
PY
  ) 2> /dev/null || { echo "$name isn't a zip of patches that can be read." >&2; exit 1; }
  while IFS= read -r file; do
    if ! git -C "$work/tree" apply --index --3way --exclude='*.md' "$work/in/$name/$file" > /dev/null 2>&1; then
      echo "$name doesn't go on what's here: $file clashes. If it needs another zip first, name that one before it." >&2
      exit 1
    fi
  done <<< "$files"
  names="$names${names:+, }$name"
done

git -C "$work/tree" ls-files -z hub > "$work/pages"
rm -f "$work/tree/.git"
mkdir "$work/out"
echo "Building it${names:+ with $names}. It takes a few minutes, and nothing that's running changes..."
in_it() {
  docker run --rm --init --memory 3g --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" -e HOME=/tmp -e DEMO_PAGES=/pages -v "$work/tree:/repo" -v "$work/pages:/pages:ro" -v "$work/out:/out" -w /repo "$@"
}
{
  in_it "$image" sh -c 'for part in api hub jarvis; do (cd "$part" && { npm ci --ignore-scripts --no-audit --no-fund --silent || npm ci --ignore-scripts --no-audit --no-fund --silent; }) || exit 1; done'
  in_it --network none "$image" sh -c '(cd api && npx --no-install tsc) && (cd jarvis && npx --no-install tsc) && (cd hub && npm run build --silent) && node lab/demo/build.mjs --out=/out/site'
} > "$work/log" 2>&1 || {
  tail -n 15 "$work/log" | cat -v >&2
  echo "It didn't build, so https://try.home is as it was. What went wrong is above." >&2
  exit 1
}

if [ ! -d "$work/out/site" ] || [ -L "$work/out/site" ] || [ -n "$(find "$work/out/site" ! -type f ! -type d -print -quit)" ]; then
  echo "The build made something that isn't a plain file or folder (a link, say), which Caddy would follow, so https://try.home is as it was." >&2
  exit 1
fi
rm -rf try/site.next
cp -R "$work/out/site" try/site.next
rm -rf try/site
mv try/site.next try/site
took=$(($(date +%s) - began))
echo "Ready in $((took / 60)) min $((took % 60)) s, $(du -sm try/site | cut -f1) MB: https://try.home"
