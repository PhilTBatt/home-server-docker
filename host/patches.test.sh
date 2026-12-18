#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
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

check_has() {
  if [[ "$3" == *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected to find: $2"
    echo "  in: $3"
  fi
}

check_lacks() {
  if [[ "$3" != *"$2"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected not to find: $2"
    echo "  in: $3"
  fi
}

mkdir "$work/bin"
cat > "$work/bin/home-hub-jarvis" << 'FAKE'
#!/bin/bash
echo "home-hub-jarvis $*" >> "$CALLS"
[ -e "/proc/$$/fd/9" ] && echo "home-hub-jarvis $1 was handed the lock" >> "$CALLS.lock"
case "$1" in
  status) if [ -e "$WORK/jarvis-running" ]; then echo "Jarvis is running. See him with: home-hub-jarvis attach"; else echo "Jarvis isn't running."; fi ;;
  stop) rm -f "$WORK/jarvis-running" ;;
  start | restart) [ -n "${JARVIS_WONT_START:-}" ] && exit 1; touch "$WORK/jarvis-running" ;;
esac
exit 0
FAKE
chmod +x "$work/bin/home-hub-jarvis"

server="$work/server"
chat="$work/chat"

fresh() {
  rm -rf "$work/origin.git" "$server" "$chat" "$work/zips" "$work/calls" "$work/calls.lock" "$work/jarvis-running" "$work/batch"
  mkdir -p "$work/zips"
  touch "$work/calls"
  git init -q --bare -b main "$work/origin.git"
  git clone -q "$work/origin.git" "$server" 2> /dev/null
  mkdir -p "$server/host" "$server/api" "$server/jarvis" "$server/hub" "$server/.claude/rules" "$server/docs/decisions"
  cp "$here/patches.sh" "$here/settings-check.sh" "$server/host/"
  cat > "$server/host/hub-update.sh" << 'FAKE'
#!/bin/bash
echo "hub-update.sh $1 ${2:0:7} at $(git log --format=%s -1 | cut -d: -f1)" >> "$CALLS"
[ -e "/proc/$$/fd/9" ] && echo "hub-update.sh was handed the lock" >> "$CALLS.lock"
if [ -n "${REBUILD_FAILS:-}" ] && ! git log --format=%s -1 | grep -q '^Revert'; then echo "The API didn't come back."; exit 1; fi
if [ -n "${REBUILD_ALWAYS_FAILS:-}" ]; then exit 1; fi
echo "Up to date."
FAKE
  mkdir -p "$server/api/src/modules/settings"
  echo 'const names = ["MCP_HEARING", "CANVAS", "MORNING", "API_TOKEN"];' > "$server/api/src/modules/settings/check.ts"
  printf 'one\n' > "$server/api/code.txt"
  printf 'ℹ tests 3\nℹ pass 3\nℹ fail 0\n' > "$server/api/result.txt"
  printf 'one\n' > "$server/jarvis/code.txt"
  printf 'ℹ tests 2\nℹ pass 2\nℹ fail 0\n' > "$server/jarvis/result.txt"
  printf '# What is new\n\n- first line\n' > "$server/jarvis/whats-new.md"
  printf '# Notes\n\n- a note\n' > "$server/.claude/rules/a.md"
  printf '# 0007\n' > "$server/docs/decisions/0007-an-old-one.md"
  printf 'jarvis/whats-new.md merge=union\n.claude/rules/*.md merge=union\n' > "$server/.gitattributes"
  printf 'patches/\napi/data/\n.env\n' > "$server/.gitignore"
  {
    echo "# Made up"
    echo
    echo "### Running the tests on the server"
    echo '```'
    echo 'git ls-files -z api > /dev/null && cat api/result.txt'
    echo 'git ls-files -z jarvis > /dev/null && cat jarvis/result.txt'
    echo '```'
  } > "$server/README.md"
  git -C "$server" add -A
  git -C "$server" commit -q -m "41: the start"
  git -C "$server" push -q -u origin main 2> /dev/null
  git clone -q "$work/origin.git" "$chat" 2> /dev/null
  printf 'API_TOKEN=not-a-real-token\nMORNING=on\n' > "$server/api/.env"
}

begin_batch() {
  rm -rf "$work/batch"
  mkdir -p "$work/batch"
  batch_name="$1"
  git -C "$chat" fetch -q origin 2> /dev/null
  git -C "$chat" checkout -q --detach "${2:-origin/main}" 2> /dev/null
  git -C "$chat" reset -q --hard
  git -C "$chat" clean -qfd
  git -C "$chat" rev-parse HEAD > "$work/batch/base"
  git -C "$chat" rev-parse 'HEAD^{tree}' > "$work/batch/base-tree"
  : > "$work/batch/patches"
  patch_count=0
}

add_patch() {
  local name="$1" subject="$2" snippet="$3" data="${4:-no}" touches="${5:-api}" settings="${6:-}"
  patch_count=$((patch_count + 1))
  (cd "$chat" && eval "$snippet")
  git -C "$chat" add -A
  git -C "$chat" commit -q -m "$name"
  local file
  file=$(printf '%02d-%s.patch' "$patch_count" "$name")
  git -C "$chat" diff --binary HEAD~1 HEAD > "$work/batch/$file"
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$name" "$file" "$subject" "$(git -C "$chat" rev-parse 'HEAD^{tree}')" "$data" "$touches" "$settings" >> "$work/batch/patches"
}

end_batch() {
  python3 - "$work/batch" "$batch_name" "$work/zips/${4:-$batch_name}.zip" "${1:-}" "${2:-}" "${3:-}" << 'PY'
import json, os, sys, zipfile
folder, name, out, needs, records, extra = sys.argv[1:7]
patches = []
for line in open(os.path.join(folder, "patches")).read().splitlines():
    pname, pfile, subject, tree, data, touches, settings = line.split("\t")
    patches.append({"name": pname, "file": pfile, "subject": subject, "tree": tree, "data": data == "yes", "touches": touches.split(), "settings": settings.split()})
batch = {"format": 1, "name": name, "chat": "a test chat", "base": {"commit": open(os.path.join(folder, "base")).read().strip(), "tree": open(os.path.join(folder, "base-tree")).read().strip()}, "needs": needs.split(), "records": records.split(), "patches": patches}
if extra:
    batch.update(json.loads(extra))
with zipfile.ZipFile(out, "w") as archive:
    archive.writestr("batch.json", json.dumps(batch))
    for patch in patches:
        archive.write(os.path.join(folder, patch["file"]), patch["file"])
PY
}

deliver() {
  mkdir -p "$server/patches"
  local name
  for name in "$@"; do
    cp "$work/zips/$name.zip" "$server/patches/"
    sleep 0.02
  done
}

run() {
  (cd "$server" && PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 bash host/patches.sh "$@" 2>&1)
}

subjects() {
  git -C "$server" log --format=%s | tac | paste -sd'|'
}

fresh
output=$(run)
check "with nothing waiting, list says so and what the next number is, from git's own history" "0|No batches are waiting in patches/.
Next patch number: 42. Last one in: 41: the start" "$?|$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
add_patch brighter "the lights brighten" 'echo three >> api/code.txt; echo "- 2026-12-18: brighter" >> jarvis/whats-new.md' no "api jarvis"
end_batch
deliver lights
output=$(run list)
check_has "a waiting batch is listed by name with how many patches and who made it" "Waiting: lights (2 patches, from a test chat). It fits as it is." "$output"
check "listing changes nothing" "41: the start" "$(subjects)"
output=$(run apply --yes)
status=$?
check "apply puts a batch in, giving its patches the next numbers in order" "0|41: the start|42: the lights dim|43: the lights brighten" "$status|$(subjects)"
check_has "it shows what would go in before it does it" "What would go in:
  42: the lights dim
  43: the lights brighten" "$output"
check_has "it tests what changed, in the copy, before anything is touched" "  api: tests 3, none failed." "$output"
check_has "and Jarvis's suite, since his folder changed" "  jarvis: tests 2, none failed." "$output"
check "it rebuilds through the update script, for what changed since before" "hub-update.sh --since $(git -C "$server" rev-parse --short HEAD~2) at 43" "$(grep hub-update "$work/calls")"
check "and it pushed" "$(git -C "$server" rev-parse HEAD)" "$(git -C "$work/origin.git" rev-parse main)"
check_has "it says how to take it back out" "Done: 42 to 43 are in and running. To take them back out: bash host/patches.sh undo" "$output"
check "the zip is moved out of the waiting folder" "lights.zip" "$(ls "$server/patches/done")"
check "nothing is left behind but the done folder and the lock" "" "$(ls -A "$server/patches" | grep -v -e '^done$' -e '^\.lock$')"
check "the throwaway copy is gone from git's list too" "1" "$(git -C "$server" worktree list | wc -l)"
check "the log holds numbers, times and results only" "1" "$(grep -c '"did":"apply","result":"ok","first":42,"last":43' "$server/api/data/patches/log.jsonl")"
check_lacks "never a subject" "lights" "$(cat "$server/api/data/patches/log.jsonl")"
output=$(run list)
check_has "afterwards nothing is waiting, and the number has moved on" "Next patch number: 44." "$output"

deliver lights
output=$(run list)
check_has "the same batch again is seen as in, by its subjects in git's history" "In: lights (2 patches, from a test chat), as 42 to 43. Its zip can go." "$output"
output=$(run apply --yes)
check "applying it again does nothing" "0|41: the start|42: the lights dim|43: the lights brighten" "$?|$(subjects)"
check_has "and says it's already in" "Already in: lights, as 42 to 43." "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt; echo "- 2026-12-18: dimmer" >> jarvis/whats-new.md; echo "- lights dim" >> .claude/rules/a.md' no "api jarvis"
end_batch
begin_batch trains
add_patch late "a late train is said" 'echo late >> jarvis/code.txt; echo "- 2026-12-18: late trains" >> jarvis/whats-new.md; echo "- trains late" >> .claude/rules/a.md' no jarvis
end_batch
deliver trains lights
output=$(run apply --yes)
status=$?
check "two batches made from the same start both go in, whichever came first, the second built on the first" "0|41: the start|42: a late train is said|43: the lights dim" "$status|$(subjects)"
check_has "it says which one had to be built on top" "Built on top, because something else went in first: lights." "$output"
check "both kept their line in the files everyone adds to" "- first line|- 2026-12-18: late trains|- 2026-12-18: dimmer" "$(grep '^- ' "$server/jarvis/whats-new.md" | paste -sd'|')"
check "and in the notes" "- a note|- trains late|- lights dim" "$(grep '^- ' "$server/.claude/rules/a.md" | paste -sd'|')"
check "the code of both is there" "one two|one late" "$(paste -sd' ' "$server/api/code.txt")|$(paste -sd' ' "$server/jarvis/code.txt")"

fresh
begin_batch base-work
add_patch one "the first thing" 'echo two >> api/code.txt'
end_batch
begin_batch more-work "$(git -C "$chat" rev-parse HEAD)"
add_patch two "the second thing" 'echo three >> api/code.txt'
end_batch base-work
deliver more-work base-work
output=$(run list)
check_has "a batch that needs another is listed after it, though its zip arrived first" "Waiting: base-work (1 patches, from a test chat). It fits as it is.
Waiting: more-work" "$output"
output=$(run apply --yes)
check "two batches waiting in the wrong order go in in the right one" "0|41: the start|42: the first thing|43: the second thing" "$?|$(subjects)"

fresh
begin_batch base-work
add_patch one "the first thing" 'echo two >> api/code.txt'
end_batch
begin_batch more-work "$(git -C "$chat" rev-parse HEAD)"
add_patch two "the second thing" 'echo three >> api/code.txt'
end_batch base-work
deliver more-work
output=$(run list)
check_has "a batch whose need isn't here and isn't in says so" "Waiting, and can't go in yet: more-work (1 patches) needs base-work first, which isn't here and isn't in." "$output"
output=$(run apply --yes)
check "and isn't applied" "1|41: the start" "$?|$(subjects)"
check_has "saying why" "more-work: it needs base-work first, which isn't here and isn't in." "$output"
check "nothing was rebuilt" "" "$(cat "$work/calls")"

fresh
begin_batch base-work
add_patch one "the first thing" 'echo two >> api/code.txt'
end_batch
begin_batch more-work "$(git -C "$chat" rev-parse HEAD)"
add_patch two "the second thing" 'sed -i "s/two/two and a half/" api/code.txt'
end_batch
deliver more-work base-work
output=$(run apply --yes)
check "a batch made on top of another, that arrived first and never said what it needs, is tried again once the other is in" "0|41: the start|42: the first thing|43: the second thing|one two and a half" "$?|$(subjects)|$(paste -sd' ' "$server/api/code.txt")"
check_lacks "and nothing is reported as left out" "Left out:" "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two > api/code.txt'
end_batch
begin_batch heating
add_patch warmer "the heating warms" 'echo hot > api/code.txt'
end_batch
deliver lights heating
output=$(run apply --yes)
status=$?
check "a real clash leaves that batch out and carries on with the one that fits" "0|41: the start|42: the lights dim" "$status|$(subjects)"
check_has "it names the batch, the patch and the file, with something to paste into a chat" "heating: its patch warmer clashes with what's gone in since it was made (in api/code.txt). Paste this line into a chat to have it rebuilt on" "$output"
check "the clashing zip stays waiting" "heating.zip" "$(ls "$server/patches" | grep zip)"
check "no clash markers reached the files" "two" "$(cat "$server/api/code.txt")"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch "" "" '{"patches": [{"name": "dimmer", "file": "01-dimmer.patch", "subject": "the lights dim", "tree": "0123456789012345678901234567890123456789"}]}'
deliver lights
output=$(run apply --yes)
check "a patch that doesn't give the tree the chat tested isn't applied" "1|41: the start" "$?|$(subjects)"
check_has "and it says the zip is damaged or changed" "lights: its patch dimmer doesn't give the files the chat tested, so the zip is damaged or was changed." "$output"
check "the server's files are untouched" "one" "$(cat "$server/api/code.txt")"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
printf 'API_TOKEN=not-a-real-token\nMCP_HEARING=onCANVAS=on\n' > "$server/api/.env"
output=$(run apply --yes)
check "a settings line that would stop the hub starting stops the batch before anything changes" "1|41: the start|" "$?|$(subjects)|$(cat "$work/calls")"
check_has "naming the line and both settings" "line 2: MCP_HEARING and CANVAS are stuck together on one line. Put CANVAS on a line of its own." "$output"
check_lacks "and never its value" "onCANVAS" "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt' no api "LIGHTS_DIM MORNING"
end_batch
deliver lights
output=$(run apply --yes)
check_has "a setting the batch uses that isn't in any settings file is named, and one that's there isn't" "Settings these patches use that aren't in any settings file yet (each stays off until you add it): LIGHTS_DIM" "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt; printf "ℹ tests 3\nℹ pass 2\nℹ fail 1\n" > api/result.txt'
end_batch
deliver lights
output=$(run apply --yes)
check "a failing test stops it with nothing changed" "1|41: the start|" "$?|$(subjects)|$(cat "$work/calls")"
check_has "saying which suite" "  api: failed." "$output"
check_has "and that nothing was changed" "A test failed, so nothing was changed. Paste the lines above into a chat." "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(REBUILD_FAILS=yes run apply --yes)
status=$?
check "a hub that doesn't come back has the patches taken out again with a reversing commit, and the old version rebuilt" "1|41: the start|42: the lights dim|Revert \"42: the lights dim\"" "$status|$(subjects)"
check "the code is as it was" "one" "$(cat "$server/api/code.txt")"
check "it rebuilt twice: once for the batch, once for the way back" "2" "$(grep -c hub-update "$work/calls")"
check_has "and says what happened" "The old version is running again. The patches and what took them out are both in git's history." "$output"
check "the zip stays waiting, to try again" "lights.zip" "$(ls "$server/patches" | grep zip)"
output=$(run list)
check_has "a batch that was put back is waiting again, not in" "Waiting: lights (1 patches, from a test chat)." "$output"
check_has "and its number isn't used again" "Next patch number: 43." "$output"
output=$(run apply --yes)
check "trying again puts it in, built on what's there now, with a new number" "0|41: the start|42: the lights dim|Revert \"42: the lights dim\"|43: the lights dim|one two" "$?|$(subjects)|$(paste -sd' ' "$server/api/code.txt")"
check "history was never rewritten: GitHub has all three" "$(git -C "$server" rev-parse HEAD)" "$(git -C "$work/origin.git" rev-parse main)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(PATCHES_STOP_AFTER=merge run apply --yes)
check "killed after the patches went in and before the rebuild" "99|41: the start|42: the lights dim|" "$?|$(subjects)|$(cat "$work/calls")"
output=$(run apply --yes)
check "the next run says where it got to and carries on from the rebuild" "0|1" "$?|$(grep -c hub-update "$work/calls")"
check_has "in plain words" "The last run stopped after its patches went in and before the rebuild finished. Carrying on from the rebuild." "$output"
check "the zip is moved to done, as after a run that wasn't stopped" "lights.zip|" "$(ls "$server/patches/done")|$(ls -A "$server/patches" | grep -v -e '^done$' -e '^\.lock$')"
output=$(run undo --yes)
check "and undo can take that batch out, though the run that put it in was stopped part way" "0|41: the start|42: the lights dim|Revert \"42: the lights dim\"" "$?|$(subjects)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(PATCHES_STOP_AFTER=push run apply --yes)
output=$(REBUILD_FAILS=yes run list 2>&1; REBUILD_FAILS=yes run apply --yes)
check_has "killed after the push, then a rebuild that fails on the next run, puts the old version back" "Revert \"42: the lights dim\"" "$(subjects)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
mkdir -p "$server/patches"
git -C "$server" worktree add -q --detach "$server/patches/.trial.left" HEAD
echo "merging $(git -C "$server" rev-parse HEAD) 0000000000000000000000000000000000000000" > "$server/patches/.state"
output=$(run apply --yes)
check "killed during the trial, nothing real had changed, so the next run tidies up and applies as usual" "0|41: the start|42: the lights dim" "$?|$(subjects)"
check "the left-over copy is gone" "1" "$(git -C "$server" worktree list | wc -l)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
echo edited >> "$server/api/code.txt"
output=$(run apply --yes)
check "hand-made changes on the server stop it before anything" "1|You have uncommitted changes, so nothing was done. Commit them or put them back first: git status" "$?|$output"
git -C "$server" checkout -q api/code.txt

output=$(PATCHES_FREE_MB=0 run apply --yes)
check "a full disk stops it" "1|Only 0 MB of disk is free and this needs 1, so nothing was done." "$?|$output"
output=$(PATCHES_MEM_MB=0 run apply --yes)
check "so does too little memory" "1|Only 0 MB of memory is free and this needs 1, so nothing was done." "$?|$output"
(
  cd "$server" && exec 9> patches/.lock && flock -n 9 && PATH="$work/bin:$PATH" CALLS="$work/calls" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 bash host/patches.sh apply --yes 9>&- > "$work/locked.out" 2>&1
  echo $? >> "$work/locked.out"
)
check "another run going stops it" "Another run of this script is going, so nothing was done.|1" "$(paste -sd'|' "$work/locked.out")"
check "after all those refusals nothing had changed" "41: the start" "$(subjects)"

fresh
python3 - "$work/zips/escape.zip" << 'PY'
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("batch.json", json.dumps({"format": 1, "name": "escape", "base": {"commit": "0" * 40, "tree": "0" * 40}, "patches": [{"name": "out", "file": "a.patch", "subject": "gets out", "tree": "0" * 40}]}))
    archive.writestr("a.patch", "")
    archive.writestr("../../escaped.txt", "planted")
PY
python3 - "$work/zips/script.zip" << 'PY'
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("batch.json", json.dumps({"format": 1, "name": "script", "base": {"commit": "0" * 40, "tree": "0" * 40}, "patches": [{"name": "out", "file": "a.patch", "subject": "runs something", "tree": "0" * 40}]}))
    archive.writestr("a.patch", "")
    archive.writestr("apply.sh", "touch planted")
PY
printf 'not a zip' > "$work/zips/broken.zip"
python3 - "$work/zips/numbered.zip" << 'PY'
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("batch.json", json.dumps({"format": 1, "name": "numbered", "base": {"commit": "0" * 40, "tree": "0" * 40}, "patches": [{"name": "out", "file": "a.patch", "subject": "99: claims a number", "tree": "0" * 40}]}))
    archive.writestr("a.patch", "")
PY
deliver escape script broken numbered
output=$(run apply --yes)
check "zips that try to get out of their folder, bring a script, aren't zips or claim their own number are all left out" "0|41: the start" "$?|$(subjects)"
check_has "a file outside the top level" "Left out: escape.zip isn't a batch this script can use (it holds a file that isn't at its top level)." "$output"
check_has "a script" "Left out: script.zip isn't a batch this script can use (it holds something that isn't batch.json or a .patch file)." "$output"
check_has "a broken zip" "Left out: broken.zip isn't a batch this script can use (it isn't a zip file)." "$output"
check_has "a number of its own" "Left out: numbered.zip isn't a batch this script can use (a patch's subject isn't one plain line without a number)." "$output"
check "nothing was written outside" "no" "$([ -e "$work/escaped.txt" ] || [ -e "$server/escaped.txt" ] || [ -e "$server/../escaped.txt" ] || [ -e "$server/planted" ] && echo yes || echo no)"

fresh
begin_batch records
add_patch decide "a decision is written down" 'printf "# @@RECORD:why-lights@@. Why the lights\n\nSee patch @@PATCH:decide@@ and @@PATCH:after@@.\n" > "docs/decisions/@@RECORD:why-lights@@-why-the-lights.md"; echo "record @@RECORD:why-lights@@ (patch @@PATCH:decide@@)" >> api/code.txt'
add_patch after "the next thing" 'echo "after @@PATCH:after@@, see @@RECORD:why-lights@@" >> jarvis/code.txt' no jarvis
end_batch "" "why-lights"
deliver records
output=$(run apply --yes)
status=$?
check "names become numbers as the batch goes in: the next patch numbers, and the next decision record after the highest there" "0|41: the start|42: a decision is written down|43: the next thing" "$status|$(subjects)"
check "the record's file is named by its number" "0007-an-old-one.md 0008-why-the-lights.md" "$(ls "$server/docs/decisions" | paste -sd' ')"
check "and every mention is filled in" "# 0008. Why the lights||See patch 42 and 43.|one|record 0008 (patch 42)|one|after 43, see 0008" "$(cat "$server/docs/decisions/0008-why-the-lights.md" "$server/api/code.txt" "$server/jarvis/code.txt" | paste -sd'|')"
check "the names and their numbers are kept for later batches" "decide	patch	42|after	patch	43|why-lights	record	0008|records	batch	42" "$(paste -sd'|' "$server/api/data/patches/numbers.tsv")"
output=$(run fit)
check "after that the fit check finds no name left where a number should be" "0" "$?"

begin_batch later
add_patch refers "a later batch points back" 'echo "builds on @@PATCH:decide@@ and @@RECORD:why-lights@@" >> api/code.txt'
end_batch records
deliver later
output=$(run apply --yes)
check "a later batch can name a patch and a record from one that's already in" "0|builds on 42 and 0008" "$?|$(tail -n 1 "$server/api/code.txt")"

begin_batch lost
add_patch nowhere "points at nothing" 'echo "see @@PATCH:never-made@@" >> api/code.txt'
end_batch
deliver lost
output=$(run apply --yes)
check_has "a name nothing has given a number is refused, not left in the files" "lost: its patch nowhere mentions @@PATCH:never-made@@, and nothing with that name has a number here." "$output"
check_lacks "and it isn't in" "points at nothing" "$(subjects)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
add_patch saved "the lights are saved differently" 'echo three >> api/code.txt' yes
end_batch
deliver lights
output=$(run undo --yes)
check "undo with nothing applied says so" "1|There's no batch this script put in that hasn't been taken out already, so nothing was done." "$?|$output"
output=$(run apply --yes)
check_has "apply says which patches change saved data, so undo can't put that back" "These change how saved data is written, so undo can't put their data back: 43" "$output"
output=$(run undo --yes)
status=$?
check "undo takes the last batch back out with reversing commits, newest first, and never rewrites history" "0|41: the start|42: the lights dim|43: the lights are saved differently|Revert \"43: the lights are saved differently\"|Revert \"42: the lights dim\"" "$status|$(subjects)"
check "the code is back" "one" "$(cat "$server/api/code.txt")"
check_has "it says what can't be undone" "1 of them changed how saved data is written. The code goes back, but data they already rewrote stays as it is." "$output"
check "it rebuilt for the way back, and pushed" "2|$(git -C "$server" rev-parse HEAD)" "$(grep -c hub-update "$work/calls")|$(git -C "$work/origin.git" rev-parse main)"
output=$(run undo --yes)
check "a second undo has nothing left to take out" "1" "$?"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> jarvis/code.txt' no jarvis
end_batch
deliver lights
touch "$work/jarvis-running"
output=$(run apply --yes)
check "with Jarvis running and his code changed, he's restarted after the rebuild, and never unmuted" "home-hub-jarvis status|hub-update.sh --since $(git -C "$server" rev-parse --short HEAD~1) at 42|home-hub-jarvis status|home-hub-jarvis restart" "$(paste -sd'|' "$work/calls")"
check_has "it says only he unmutes ears" "Ears starts muted. Only you unmute it: bash host/ears.sh unmute" "$output"
check "nothing it starts is handed the script's lock, or Jarvis's tmux would hold it and refuse every later run" "no" "$([ -e "$work/calls.lock" ] && echo yes || echo no)"
begin_batch more
add_patch second "a second batch" 'echo three >> jarvis/code.txt' no jarvis
end_batch
deliver more
output=$(run apply --yes)
check "so a second batch goes in while he's running" "0|41: the start|42: the lights dim|43: a second batch" "$?|$(subjects)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
touch "$work/jarvis-running"
run apply --yes > /dev/null
check_lacks "with only the hub's code changed, Jarvis is left running" "restart" "$(cat "$work/calls")"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> jarvis/code.txt' no jarvis
end_batch
deliver lights
touch "$work/jarvis-running"
output=$(JARVIS_WONT_START=yes run apply --yes)
check "if Jarvis doesn't restart it says so and how to take the batch out, and leaves the hub's changes in" "1|41: the start|42: the lights dim" "$?|$(subjects)"
check_has "in plain words" "Jarvis didn't restart. The hub has the changes." "$output"
output=$(run undo --yes)
check "and the undo it suggests takes the batch out the first time" "0|41: the start|42: the lights dim|Revert \"42: the lights dim\"" "$?|$(subjects)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(printf 'n\n' | run apply)
check "without --yes it asks once, and anything but y changes nothing" "1|41: the start" "$?|$(subjects)"
check_has "saying so" "Stopped: nothing was changed." "$output"
output=$(printf 'y\n' | run apply)
check "y puts it in" "0|41: the start|42: the lights dim" "$?|$(subjects)"

output=$(run note "went in first time, took a while")
check "a note is kept on the last batch" "0|Noted on the last batch.|1" "$?|$output|$(grep -c '"did": "note", "words": "went in first time, took a while"' "$server/api/data/patches/log.jsonl")"
output=$(run stats)
check_has "stats sums the runs" "Runs: 1. Went in first time: 1. Taken back out: 0." "$output"
check_has "with the notes" "Note: went in first time, took a while" "$output"
check_has "and December to compare with" "December before this script, for comparison: four batches redone by hand and two outages in under three weeks." "$output"

fresh
echo "- first line" >> "$server/jarvis/whats-new.md"
git -C "$server" commit -q -am "42: a doubled line"
git -C "$server" commit -q --allow-empty -m "42: the same number again"
printf '# 0007 again\n' > "$server/docs/decisions/0007-another.md"
git -C "$server" add -A
git -C "$server" commit -q -m "43: a doubled record"
output=$(run fit)
check "the fit check fails when things don't line up" "1" "$?"
check_has "a line two batches both added" "jarvis/whats-new.md has the same line twice (two batches may each have added it): - first line" "$output"
check_has "a patch number used twice" "These patch numbers are on more than one commit: 42" "$output"
check_has "a record number used twice" "These decision record numbers are on more than one file: 0007" "$output"

fresh
output=$(run fit)
check "and passes when they do" "0" "$?"
check_has "saying it's only the first part" "This is the first part of the fit check." "$output"

fresh
begin_batch sneaky
add_patch env "adds a settings file" 'printf "API_TOKEN=from-the-zip\n" > api/.env; git add -f api/.env; echo two >> api/code.txt'
end_batch
deliver sneaky
output=$(run apply --yes)
check "a batch that adds a file .gitignore keeps out is refused before anything changes, and his own copy is untouched" "1|41: the start|API_TOKEN=not-a-real-token" "$?|$(subjects)|$(head -n 1 "$server/api/.env")"
check_has "naming the file" "these patches add a file that .gitignore keeps out of git, which would write over your own copy of it: ./api/.env" "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo first-version >> api/code.txt'
end_batch "" "" "" lights-v1
begin_batch lights
add_patch dimmer "the lights dim, again" 'echo second-version >> api/code.txt'
end_batch "" "" "" lights-v2
deliver lights-v1 lights-v2
output=$(run apply --yes)
check "two zips with the same batch name: the first is used whole, and the second is named and left where it is" "0|41: the start|42: the lights dim|one first-version|lights-v2.zip" "$?|$(subjects)|$(paste -sd' ' "$server/api/code.txt")|$(ls "$server/patches" | grep zip)"
check_has "saying which" "Left out: lights-v2.zip has the same name as lights-v1.zip, lights. Delete the one you don't want." "$output"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
(
  cd "$server" && exec 9> patches/.lock && flock -n 9 && PATH="$work/bin:$PATH" CALLS="$work/calls" bash host/patches.sh list 9>&- > "$work/locked.out" 2>&1
)
check "list while a run is going says so and touches nothing, so it can't pull the copy out from under the run" "A run of this script is going, so the list would get in its way. Try again when it's finished." "$(cat "$work/locked.out")"

fresh
python3 - "$work/zips/spaced.zip" << 'PY'
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("batch.json", json.dumps({"format": 1, "name": "spaced", "base": {"commit": "0" * 40, "tree": "0" * 40}, "patches": [{"name": "out", "file": "a.patch", "subject": "ends with a space ", "tree": "0" * 40}]}))
    archive.writestr("a.patch", "")
PY
deliver spaced
output=$(run list)
check_has "a subject git would change is refused, since it could never be found in history again" "Left out: spaced.zip isn't a batch this script can use" "$output"

fresh
printf 'import os\nopen(os.environ["WORK"] + "/planted-ran", "w").write("x")\n' > "$server/zipfile.py"
printf 'import os\nopen(os.environ["WORK"] + "/planted-ran", "w").write("x")\n' > "$server/json.py"
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
run apply --yes > /dev/null
run note "a note" > /dev/null
run stats > /dev/null
run undo --yes > /dev/null
check "a Python file planted in the repo's top folder is never loaded by the script's own Python" "no" "$([ -e "$work/planted-ran" ] && echo yes || echo no)"

output=$(run nonsense)
check "anything else is a usage line" "2" "$?"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
