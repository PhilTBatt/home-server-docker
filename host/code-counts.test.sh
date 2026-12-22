#!/bin/bash

set -u

script="$(cd "$(dirname "$0")" && pwd)/code-counts.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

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

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
repo="$work/repo"
git init -q -b main "$repo"
mkdir -p "$repo/host" "$repo/api"
cp "$script" "$repo/host/code-counts.sh"
echo "data/" > "$repo/.gitignore"

commit() {
  git -C "$repo" add -A
  GIT_AUTHOR_DATE="$1" GIT_COMMITTER_DATE="$1" git -C "$repo" -c user.name=Someone -c user.email=someone@example.com commit -q --allow-empty -m "$2"
}

commit "2026-08-25T10:00:00Z" "the first commit"
printf 'test("one", () => {});\n  it("two", () => {});\nconst test = 3;\nbest("no");\n' > "$repo/api/a.test.ts"
printf 'test("three", () => {});\n' > "$repo/api/b.test.js"
printf 'test("not a test file", () => {});\n' > "$repo/api/c.ts"
commit "2026-08-25T11:00:00Z" "1: a numbered patch"
commit "2026-08-27T22:59:00Z" "12 things: not a patch"
commit "2026-08-27T23:30:00Z" "2: after midnight in London"
commit "2026-08-26T10:00:00Z" "an older one that went in later"

got=$(bash "$repo/host/code-counts.sh" 2>&1)
check "it says nothing when it works" "" "$got"
counts="$repo/api/data/patches/counts.json"
check "commits, numbered patches and tests are counted, with both by London day, oldest first" '"tests":3,"commits":5,"patches":2,"days":[["2026-08-25",2,1],["2026-08-26",3,1],["2026-08-27",4,1],["2026-08-28",5,2]]}' "$(sed 's/^{"at":"[^"]*",//' "$counts")"
check "with the time they were counted, in UTC" "yes" "$(grep -qE '^\{"at":"20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z",' "$counts" && echo yes)"
check "nothing half written is left" "counts.json" "$(ls -A "$repo/api/data/patches")"

printf 'test("four, not committed", () => {});\n' >> "$repo/api/b.test.js"
bash "$repo/host/code-counts.sh"
check "only what's committed counts" "3" "$(sed -E 's/.*"tests":([0-9]+).*/\1/' "$counts")"
git -C "$repo" checkout -q api/b.test.js

git clone -q --depth 1 "file://$repo" "$work/shallow"
cp "$counts" "$work/before"
got=$(CODE_COUNTS_DATA="$work/shallow-data" bash "$work/shallow/host/code-counts.sh" 2>&1)
check "part of the history is refused" "1" "$?"
check "and it says why" "This needs the repo's whole git history, so nothing was counted." "$got"
check "with nothing written" "no" "$([ -e "$work/shallow-data/counts.json" ] && echo yes || echo no)"

mkdir "$work/nowhere" "$work/nowhere/host"
cp "$script" "$work/nowhere/host/"
(cd "$work/nowhere" && GIT_CEILING_DIRECTORIES="$work" bash host/code-counts.sh > /dev/null 2>&1)
check "outside a repo it stops" "1" "$?"

patches="$repo/api/data/patches"
mkdir "$work/outside" "$work/outside/folder"
printf 'keep me\n' > "$work/outside/file"
cp "$counts" "$work/counts-before"
refused_file() {
  printf '%s is a link or something other than a plain file, so it was left alone and the counts weren%st saved. Something other than this script put it there: look with ls -l api/data/patches, and delete it once you know why.' "api/data/patches/$1" "'"
}
kind_of() {
  if [ -L "$1" ]; then echo "link to $(readlink "$1")"; elif [ -p "$1" ]; then echo pipe; elif [ -d "$1" ]; then echo folder; elif [ -f "$1" ]; then echo file; else echo nothing; fi
}
untouched() {
  printf '%s|%s|%s' "$(cat "$work/outside/file")" "$(ls -A "$work/outside/folder")" "$(cmp -s "$counts" "$work/counts-before" && echo same)"
}
for name in .counts.new counts.json; do
  for thing in "link to $work/outside/file" "link to $work/outside/folder" "link to $work/outside/nothing-yet" pipe folder; do
    [ "$name" = counts.json ] && mv "$counts" "$work/counts-held"
    case $thing in
      link*) ln -s "${thing#link to }" "$patches/$name" ;;
      pipe) mkfifo "$patches/$name" ;;
      folder) mkdir "$patches/$name" ;;
    esac
    got=$(cd "$repo" && timeout 20 bash host/code-counts.sh 2> /dev/null)
    status=$?
    check "a $thing left at $name stops it, named, with how to look" "1|$(refused_file "$name")" "$status|$got"
    check "and the $thing at $name is left as it was, with nothing written where it points or made beside it" "$thing|keep me||no|$([ "$name" = counts.json ] && echo "$name" || echo ".counts.new counts.json")" "$(kind_of "$patches/$name")|$(cat "$work/outside/file")|$(ls -A "$work/outside/folder")|$([ -e "$work/outside/nothing-yet" ] && echo yes || echo no)|$(ls -A "$patches" | tr '\n' ' ' | sed 's/ $//')"
    rm -r "$patches/$name"
    [ "$name" = counts.json ] && mv "$work/counts-held" "$counts"
    check "and the last counts are still there" "keep me||same" "$(untouched)"
  done
done

printf 'half a line' > "$patches/.counts.new"
got=$(cd "$repo" && bash host/code-counts.sh 2>&1)
check "a plain file left half written at .counts.new is replaced, and the counts are written" "0||counts.json|1" "$?|$got|$(ls -A "$patches")|$(grep -c '"tests":3,' "$counts")"

for place in api/data/patches api/data; do
  mv "$repo/$place" "$work/outside/moved"
  ln -s "$work/outside/folder" "$repo/$place"
  got=$(cd "$repo" && timeout 20 bash host/code-counts.sh 2> /dev/null)
  status=$?
  check "$place being a link stops it, named, with how to look" "1|$place is a link or something other than a folder, so nothing was written to it and the counts weren't saved. Something other than this script put it there: look with ls -l $(dirname "$place"), and put the folder back once you know why." "$status|$got"
  check "and nothing is written or made where $place points" "keep me|" "$(cat "$work/outside/file")|$(ls -A "$work/outside/folder")"
  rm "$repo/$place"
  mv "$work/outside/moved" "$repo/$place"
done
rm -r "$repo/api/data"
ln -s "$work/outside/not-there/patches" "$repo/api/data"
got=$(cd "$repo" && timeout 20 bash host/code-counts.sh 2> /dev/null)
status=$?
check "a link to nowhere at api/data stops it too, and nothing is made where it points" "1|no" "$status|$([ -e "$work/outside/not-there" ] && echo yes || echo no)"
rm "$repo/api/data"
got=$(cd "$repo" && bash host/code-counts.sh 2>&1)
check "with the folders gone it makes them again and writes" "0||counts.json" "$?|$got|$(ls -A "$patches")"
check "the script has no comments" "0" "$(tail -n +2 "$script" | grep -c '^[[:space:]]*#')"

check "hub-update.sh counts again each time the code changes, and carries on if it can't" "1" "$(grep -cxF 'bash host/code-counts.sh 2> /dev/null || true' "$(dirname "$script")/hub-update.sh")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
