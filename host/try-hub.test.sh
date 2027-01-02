#!/bin/bash

set -u

repo="$(cd "$(dirname "$0")/.." && pwd)"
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

box=$(mktemp -d)
trap 'rm -rf "$box"' EXIT
mkdir -p "$box/bin" "$box/repo/host" "$box/repo/hub" "$box/repo/patches" "$box/repo/try"
cp "$repo/host/try-hub.sh" "$box/repo/host/"
cat > "$box/bin/docker" << 'SH'
#!/bin/bash
echo "$*" >> "$FAKE/calls"
for given in "$@"; do
  case "$given" in
    *:/repo) tree=${given%:/repo} ;;
    *:/out) out=${given%:/out} ;;
    *:/pages:ro) pages=${given%:/pages:ro} ;;
  esac
done
case "$*" in
  *"--network none"*)
    [ ! -e "$FAKE/broken" ] || { echo "error TS2322: it doesn't fit"; exit 1; }
    mkdir -p "$out/site"
    cp -P "$tree"/hub/* "$out/site/"
    tr '\0' ' ' < "$pages" > "$out/site/pages"
    ;;
esac
SH
chmod +x "$box/bin/docker"
export FAKE="$box" PATH="$box/bin:$PATH" GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=x GIT_AUTHOR_EMAIL=x@example.invalid GIT_COMMITTER_NAME=x GIT_COMMITTER_EMAIL=x@example.invalid
cd "$box/repo" || exit 1
git init -q .
printf 'one\ntwo\nthree\n' > hub/page.txt
printf 'try/*\npatches/\n' > .gitignore
git add -A && git commit -qm "0: start"

zip_of() {
  python3 -I - "$box/repo/patches/batch-$1.zip" "$2" "$3" << 'PY'
import json, sys, zipfile
path, name, change = sys.argv[1:]
with zipfile.ZipFile(path, "w") as out:
    out.writestr("batch.json", json.dumps({"patches": [{"file": name}]}))
    out.writestr(name, change)
PY
}
change() {
  printf 'one\n%s\nthree\n' "$1" > hub/page.txt
  git diff --binary
  git checkout -q hub/page.txt
}
zip_of first 01-first.patch "$(change 'two, changed')
"
zip_of clash 01-clash.patch "$(printf 'x\ny\nz\n' > hub/page.txt; git add hub; git stash -q; git stash show -p | sed 's/^-two/-nine/; s/^-one/-eight/; s/^index .*/index 1111111..2222222 100644/'; git stash drop -q)
"
zip_of sneaky ../../out.patch "nothing"
run() { bash host/try-hub.sh "$@" 2>&1; }

said=$(run)
check "with no zip it builds what's committed" "one two three" "$(paste -sd ' ' try/site/page.txt)"
check "and says where it is" "1" "$(grep -c 'https://try.home$' <<< "$said")"
check "it hands the build the list of pages git tracks, since the build has no git" "hub/page.txt" "$(tr -d ' ' < try/site/pages)"
check "the build itself has no network" "1" "$(grep -c -- '--network none' "$box/calls")"
check "and nothing it starts has more rights than it needs, or this repo's folder" "2|0" "$(grep -c -- '--cap-drop ALL --security-opt no-new-privileges --user' "$box/calls")|$(grep -cF "$box/repo:" "$box/calls")"

run first > /dev/null
check "a zip in patches/ goes in by its short name" "one two, changed three" "$(paste -sd ' ' try/site/page.txt)"
check "and nothing here has changed" "|one two three|1" "$(git status --porcelain)|$(paste -sd ' ' hub/page.txt)|$(git rev-list --count HEAD)"
check "no copy is left behind" "1" "$(git worktree list | wc -l)"

said=$(run clash)
check "a zip that clashes is refused, saying which patch" "1|1" "$?|$(grep -c 'batch-clash .*01-clash.patch clashes' <<< "$said")"
said=$(run nowhere)
check "a zip that isn't there is refused" "1|There's no zip called nowhere here or in patches/." "$?|$said"
said=$(run sneaky)
check "a zip whose patch names a place outside is refused" "1|1" "$?|$(grep -c "isn't a zip of patches" <<< "$said")"

ln -s /etc hub/away
git add -N hub/away
linked=$(git diff --binary)
git rm -qf --cached hub/away
rm hub/away
zip_of linked 01-linked.patch "$linked
"
said=$(run linked)
check "a zip that puts a link in the site is refused, since Caddy would follow it" "1|1|no" "$?|$(grep -c 'which Caddy would follow' <<< "$said")|$([ -L try/site/away ] && echo yes || echo no)"
printf 'one\ntwo, changed\nthree\n' > hub/page.txt
git commit -qam "1: for the next one"
second=$(change 'two, changed again')
git reset -q --hard HEAD~1
zip_of second 01-second.patch "$second
"
run first second > /dev/null
check "two zips go in, in the order they're named" "one two, changed again three" "$(paste -sd ' ' try/site/page.txt)"
run first > /dev/null

said=$(TRY_MEM_MB=900 run)
check "with too little memory free it does nothing" "1|1" "$?|$(grep -c 'nothing was done' <<< "$said")"
exec 7> patches/.lock
flock -n 7
said=$(run)
check "nor while patches.sh is going" "1|1" "$?|$(grep -c 'host/patches.sh is going' <<< "$said")"
exec 7>&-

touch "$box/broken"
said=$(run)
check "a build that fails says why" "1|1|1" "$?|$(grep -c 'TS2322' <<< "$said")|$(grep -c 'is as it was' <<< "$said")"
check "and leaves the last one up" "one two, changed three" "$(paste -sd ' ' try/site/page.txt)"
rm "$box/broken"

run --clear > /dev/null
check "--clear takes it away" "no" "$([ -e try/site ] && echo yes || echo no)"
run --odd > /dev/null
check "anything else is refused" "1" "$?"

echo "$passed passed, $failed failed"
[ "$failed" = 0 ]
