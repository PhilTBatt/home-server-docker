#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
all="$work"
trap 'rm -rf "$all"' EXIT
below() {
  local one
  for one in $(pgrep -P "$1"); do
    below "$one"
    echo "$one"
  done
}

trap 'kill $(below $$) 2> /dev/null; wait; exit 130' INT TERM HUP
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
unset SSH_CONNECTION TMUX STY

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

turns="$work/turns"
turn=0
together=$(nproc)
use() {
  work="$1"
  home="$work/home"
  jarvis_stop="$home/.local/state/home-hub/jarvis-stop"
  server="$work/server"
  chat="$work/chat"
}
take_turn() {
  while [ "$(jobs -pr | wc -l)" -ge "$together" ]; do wait -n; done
  turn=$((turn + 1))
  cp -a "$work" "$turns/$turn"
}
own() {
  trap 'rm -rf "$work"' EXIT
  use "$turns/$turn"
}
end() {
  echo "$passed $failed" > "$turns/$turn.count"
}
mkdir -p "$turns"
use "$work/ready"
mkdir -p "$work/bin" "$home/.local/bin" "$(dirname "$jarvis_stop")"
cat > "$work/bin/home-hub-jarvis" << 'FAKE'
#!/bin/bash
echo "home-hub-jarvis $*" >> "$CALLS"
[ -e "/proc/$$/fd/9" ] && echo "home-hub-jarvis $1 was handed the lock" >> "$CALLS.lock"
case "$1" in
  status) if [ -e "$WORK/jarvis-running" ]; then echo "Jarvis is running. See him with: home-hub-jarvis attach"; else echo "Jarvis isn't running."; fi ;;
  stop) touch "$HOME/.local/state/home-hub/jarvis-stop"; rm -f "$WORK/jarvis-running" ;;
  start | restart) [ -n "${JARVIS_WONT_START:-}" ] && exit 1; rm -f "$HOME/.local/state/home-hub/jarvis-stop"; touch "$WORK/jarvis-running" ;;
esac
exit 0
FAKE
chmod +x "$work/bin/home-hub-jarvis"

fresh() {
  rm -rf "$work/origin.git" "$server" "$chat" "$work/zips" "$work/calls" "$work/calls.lock" "$work/jarvis-running" "$work/batch" "$jarvis_stop" "$work/rebuilding"
  mkdir -p "$work/zips"
  touch "$work/calls"
  git init -q --bare -b main "$work/origin.git"
  git clone -q "$work/origin.git" "$server" 2> /dev/null
  mkdir -p "$server/host" "$server/api" "$server/jarvis" "$server/hub" "$server/.claude/rules" "$server/docs/decisions"
  cp "$here/patches.sh" "$here/look-words.py" "$here/patches-fix.md" "$here/settings-check.sh" "$server/host/"
  cat > "$server/host/hub-update.sh" << 'FAKE'
#!/bin/bash
echo "hub-update.sh $1 ${2:0:7} at $(git log --format=%s -1 | cut -d: -f1)" >> "$CALLS"
[ -e "/proc/$$/fd/9" ] && echo "hub-update.sh was handed the lock" >> "$CALLS.lock"
[ -z "${SAVED_MEANWHILE:-}" ] || echo mine >> "$SAVED_MEANWHILE"
[ -z "${SWAP_DATA:-}" ] || { mv api/data/patches "$WORK/moved-data" && ln -s "$SWAP_DATA" api/data/patches; }
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then echo "You have uncommitted changes. Commit them first, then run this again."; exit 1; fi
if [ -e "$WORK/jarvis-running" ] && git diff --name-only "$2" HEAD | grep -q '^mcp/'; then echo "Jarvis is running always on. Stop him first with: home-hub-jarvis stop"; exit 1; fi
if [ -n "${REBUILD_HANGS:-}" ] && ! git log --format=%s -1 | grep -q '^Revert'; then touch "$WORK/rebuilding"; exec sleep 60; fi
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
  printf 'patches/\napi/data/\n.env\nlook/\n' > "$server/.gitignore"
  printf '{}\n' > "$server/.mcp.json"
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
  (cd "$server" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 bash host/patches.sh "$@" 2>&1)
}

subjects() {
  git -C "$server" log --format=%s | tac | paste -sd'|'
}

take_turn
(
own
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
output=$(run undo lights <<< y)
check "undo with a batch's name after it does nothing, since it can only take out all of the last run, and says so" "1|undo takes out everything the last apply put in and can't pick out one batch, so nothing was done. For all of it: bash host/patches.sh undo|41: the start|42: the lights dim|43: the lights brighten" "$?|$output|$(subjects)"

deliver lights
output=$(run list)
check_has "the same batch again is seen as in, by its subjects in git's history" "In: lights (2 patches, from a test chat), as 42 to 43. Its zip can go." "$output"
output=$(run apply --yes)
check "applying it again does nothing" "0|41: the start|42: the lights dim|43: the lights brighten" "$?|$(subjects)"
check_has "and says it's already in" "Already in: lights, as 42 to 43." "$output"
check_lacks "with nothing to put in, it says nothing about a connection dropping, even over SSH" "tmux" "$(SSH_CONNECTION="192.0.2.9 50000 192.0.2.1 22" run apply --yes)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch kettle
add_patch boil "the kettle boils" 'echo two >> api/code.txt'
end_batch
deliver kettle
check_has "over SSH with nothing keeping the window, it says before the tests how to be safe from a dropped connection" "run tmux new -A -s patches" "$(SSH_CONNECTION="192.0.2.9 50000 192.0.2.1 22" run apply --no-fix < /dev/null)"
check_lacks "inside tmux it doesn't" "tmux new" "$(SSH_CONNECTION="192.0.2.9 50000 192.0.2.1 22" TMUX=/tmp/tmux-1000/default,1,0 run apply --no-fix < /dev/null)"
check_lacks "nor at the server's own keyboard" "tmux new" "$(run apply --no-fix < /dev/null)"
check_lacks "nor with the tests off, when it's quick" "tmux new" "$(PATCHES_TESTS=no SSH_CONNECTION="192.0.2.9 50000 192.0.2.1 22" run apply --no-fix < /dev/null)"
check "and none of those four put anything in" "41: the start" "$(subjects)"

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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

with_host_tests() {
  fresh
  rm -f "$work/host-tests"
  local name
  for name in tool reader probe; do
    cat > "$server/host/$name.test.sh" << 'FAKE'
#!/bin/bash
name=$(basename "$0" .test.sh)
tested=$(cat host/$name.sh host/$name.mjs host/$name.py host/$name.test.py 2> /dev/null)
lock="no lock"
[ -e "/proc/$$/fd/9" ] && lock="the lock"
echo "$name from ${PWD#$WORK/} on $(paste -sd+ <<< "$tested"), ${PATCHES_MIN_DISK_MB:-none of the settings}, $lock" >> "$WORK/host-tests"
case "$tested" in
  *broken*) echo "FAIL: the $name is broken"; echo "1 passed, 1 failed"; exit 1 ;;
  *quiet*) exit 0 ;;
esac
echo "2 passed, 0 failed"
FAKE
  done
  echo one > "$server/host/tool.sh"
  echo one > "$server/host/reader.mjs"
  echo one > "$server/host/probe.py"
  echo one > "$server/host/probe.test.py"
  echo one > "$server/host/plain.sh"
  echo one > "$server/host/home-hub-tool.service"
  git -C "$server" add -A
  git -C "$server" commit -q --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
}
host_tests() {
  cut -d' ' -f1 "$work/host-tests" 2> /dev/null | paste -sd' '
}

take_turn
(
own
with_host_tests
begin_batch tools
add_patch sharper "the tool is sharper" 'echo two >> host/tool.sh' no host
end_batch
deliver tools
output=$(run apply --yes)
check "a batch that changes a host script goes in once that script's test passes" "0|41: the start|42: the tool is sharper" "$?|$(subjects)"
check_has "saying which test it ran" "Step 2 of 4: host/tool.test.sh, not timed before.
  host/tool.test.sh: 2 passed, 0 failed." "$output"
check "the test ran once, in the copy and on the copy's script, with none of the run's own settings and without the lock" "tool from server/patches/.trial on one+two, none of the settings, no lock" "$(sed 's|\(server/patches/\)[^ ]*|\1.trial|' "$work/host-tests")"
check "and no other host test ran" "tool" "$(host_tests)"

with_host_tests
begin_batch tools
add_patch blunt "the tool is blunt" 'echo broken >> host/tool.sh; echo two >> api/code.txt' no "host api"
end_batch
deliver tools
output=$(run apply --yes)
check "a host script's failing test stops the batch with nothing changed, like any failing test" "1|41: the start|" "$?|$(subjects)|$(cat "$work/calls")"
check_has "saying which test and what it said" "  host/tool.test.sh: failed (1 passed, 1 failed).
    FAIL: the tool is broken" "$output"
check_has "and that nothing was changed" "A test failed, so nothing was changed. Paste the lines above into a chat." "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_host_tests
begin_batch tools
add_patch hushed "the tool is hushed" 'echo quiet >> host/tool.sh' no host
end_batch
deliver tools
output=$(run apply --yes)
check "a host test that doesn't end by saying how many passed counts as failed" "1|41: the start" "$?|$(subjects)"

with_host_tests
begin_batch tools
add_patch several "several host files change" 'echo two >> host/reader.mjs; echo two >> host/probe.test.py; echo two >> host/plain.sh; echo two >> host/home-hub-tool.service; mkdir -p host/sub; echo two > host/sub/tool.sh; echo two > host/tool.bash; echo two > "host/tool.sh "; echo two > host/newer.py; sed "s/2 passed/3 passed/" host/tool.test.sh > host/newer.test.sh' no host
end_batch
deliver tools
output=$(run apply --yes)
check "a changed .mjs, a changed Python test and a script the batch brings each run their own test, and a host file with no test, a unit file and odd names run none" "0|newer probe reader|42: several host files change" "$?|$(host_tests)|$(git -C "$server" log --format=%s -1)"
check_has "the one the batch brought is run from the copy" "  host/newer.test.sh: 3 passed, 0 failed." "$output"
check_lacks "and the tool's own test is left alone, since the tool didn't change" "host/tool.test.sh" "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_host_tests
begin_batch tools
add_patch tested "the tool's test changes" 'echo "echo 2 passed, 0 failed" >> host/tool.test.sh; echo two >> host/probe.py' no host
end_batch
deliver tools
output=$(run apply --yes)
check "a changed test is run, and a changed .py runs its script's test" "0|probe tool" "$?|$(host_tests)"

with_host_tests
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(run apply --yes)
check "with nothing in host changed, no host test runs" "0||no" "$?|$(host_tests)|$(grep -q 'host/.*\.test\.sh' <<< "$output" && echo yes || echo no)"
end
) > "$turns/$turn.out" 2>&1 &

cat > "$work/api-suite" << 'FAKE'
echo ran >> "$WORK/api-runs"
sed -n "$(wc -l < "$WORK/api-runs")p;\$p" "$WORK/api-says" | head -n 1 | tr '~' '\n'
FAKE
no_package='Error: Unable to resolve @typescript/typescript-linux-x64. Either your platform is unsupported, or you are missing the package on disk.'
no_network='npm error code ECONNRESET~npm error network request to https://registry.npmjs.org/zod/-/zod-4.6.7.tgz failed, reason: socket hang up'
all_pass='ℹ tests 3~ℹ pass 3~ℹ fail 0'
with_suite() {
  fresh
  rm -f "$work/api-runs"
  printf '%s\n' "${@:2}" > "$work/api-says"
  sed -i "s#^git ls-files -z api .*#git ls-files -z api > /dev/null \&\& bash $work/api-suite $1#" "$server/README.md"
  git -C "$server" commit -q -a --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
  begin_batch lights
  add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
  end_batch
  deliver lights
}
kept_there() {
  (cd "$server/patches" && find .failures -type f -printf '%m %p\n' 2> /dev/null | LC_ALL=C sort | paste -sd' ')
}

take_turn
(
own
with_suite "npm ci -q" "$no_package" "$all_pass"
output=$(run apply --yes)
check "a suite that stopped before its tests began, because npm left a package out, is run once more, and the batch goes in when it passes" "0|41: the start|42: the lights dim|2" "$?|$(subjects)|$(wc -l < "$work/api-runs")"
check_has "saying so" "  api: it stopped before its tests began (@typescript/typescript-linux-x64 never arrived), so that's being run once more...
  api: tests 3, none failed." "$output"
check "with nothing kept" "" "$(kept_there)"

with_suite "npm ci -q" "$no_package"
output=$(run apply --yes)
check "when the package is dropped twice nothing goes in, and it isn't run a third time" "1|41: the start||2" "$?|$(subjects)|$(cat "$work/calls")|$(wc -l < "$work/api-runs")"
check_has "it's said to be a download, not a test" "A download failed twice: @typescript/typescript-linux-x64 never arrived, so not every test could run. No test failed. Nothing was changed. Check the internet and run it again." "$output"
check_lacks "with nothing to paste into a chat" "Paste the lines above" "$output"
check "the log says it in fixed words, and the batch isn't said to fail a test" '"result":"download failed"|"why":"ready"' "$(grep -o '"result":"[a-z ]*"' "$server/api/data/patches/log.jsonl")|$(grep -o '"why":"[a-z ]*"' "$server/api/data/patches/waiting.json")"
with_suite "npm ci -q" "$no_network"
output=$(run apply --yes)
check_has "a package npm couldn't fetch at all is told the same way" "A download failed twice: zod never arrived, so not every test could run." "$output"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
with_suite "npm ci -q" "npm error code EUSAGE~npm error \`npm ci\` can only install packages when your package.json and package-lock.json are in sync."
output=$(run apply --yes)
check "but packages that don't match their lock file aren't called a download" "1|0|1" "$?|$(grep -c 'download failed' <<< "$output")|$(grep -c '  api: failed before its tests were counted.' <<< "$output")"

with_suite "npm test" "ℹ tests 3~ℹ pass 2~ℹ fail 0~ℹ cancelled 1"
output=$(run apply --yes)
check "a test that was cut off counts as failed, though none said fail" "1|41: the start" "$?|$(subjects)"
check_has "saying how many" "ℹ cancelled 1" "$output"

with_suite "npm test" "$no_package"
output=$(run apply --yes)
check "a package missing from the folder a suite borrows isn't called a download, and he's told how to put it back" "1|41: the start" "$?|$(subjects)"
check_has "with the command" "  api: @typescript/typescript-linux-x64 is missing from api/node_modules, where an earlier install left it out, so its tests couldn't start. Put it back with: docker run --rm -u node -v \"\$PWD/api:/app\" -w /app node:26-alpine@sha256:$(sed -n 's/^node_image=node:26-alpine@sha256://p' "$here/patches.sh") npm ci" "$output"
check_has "and that no test failed" "No test failed, but not every test could run, since a package they need isn't here (above). Nothing was changed. Put it back, then run it again." "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_suite "npm ci -q" "✖ the lights dim (2ms)~ℹ tests 3~ℹ pass 2~ℹ fail 1" "$all_pass"
output=$(run apply --yes)
check "a suite that fails with a count is a test that failed, and is never quietly run again" "1|41: the start|1" "$?|$(subjects)|$(wc -l < "$work/api-runs")"
check_has "he's told where the rest of it is and how to read it" "A test failed, so nothing was changed. Paste the lines above into a chat.
What was printed is kept until the next apply. To read the end of it:
  tail -n 40 patches/.failures/api.txt" "$output"
check "only he can read it" "700|600 .failures/api.txt" "$(stat -c %a "$server/patches/.failures")|$(kept_there)"
check "and it's what the suite printed" "✖ the lights dim (2ms)" "$(head -n 1 "$server/patches/.failures/api.txt")"
run list > /dev/null
run note "one failed" > /dev/null
run stats > /dev/null
run fit > /dev/null
check "listing, a note, the counts and the fit check leave it there" "600 .failures/api.txt" "$(kept_there)"
output=$(run apply --yes)
check "and the next apply clears it before it starts" "0|" "$?|$(kept_there)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_suite "npm ci -q" "src/lights.ts(3,1): error TS2322: Type 'string' is not assignable to type 'number'." "$all_pass"
output=$(run apply --yes)
check "code that doesn't compile gives no count, but it isn't a download, so it isn't run again" "1|41: the start|1" "$?|$(subjects)|$(wc -l < "$work/api-runs")"
check_has "and the line that doesn't is shown" "    failed: src/lights.ts(3,1): error TS2322: Type 'string' is not assignable to type 'number'." "$output"

with_suite "npm ci -q" "✔ the lights brighten (1ms)~✖ the lights dim (2ms)~Killed" "$all_pass"
output=$(run apply --yes)
check "nor is one that had already shown a failing test when it was cut off, though it gives no count, so that test isn't lost" "1|41: the start|1" "$?|$(subjects)|$(wc -l < "$work/api-runs")"
check "and that test is named, in letters any terminal shows" "    failed: the lights dim (2ms)" "$(grep '^    failed: ' <<< "$output")"
with_suite "npm ci -q" "✔ the lights brighten (1ms)~Killed" "$all_pass"
output=$(run apply --yes)
check_has "one cut off part way with nothing failed is run once more, and isn't said to have stopped before it began" "  api: it stopped part way, so that's being run once more...
  api: tests 3, none failed." "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_suite "npm ci -q" "$no_package"
begin_batch heating
add_patch warmer "the heating warms" 'echo three >> jarvis/code.txt' no jarvis
end_batch
deliver heating
output=$(run apply --yes)
check "with two batches waiting, a dropped download leaves neither of them out, since it's neither's fault" "1|41: the start|heating.zip lights.zip|0" "$?|$(subjects)|$(ls "$server/patches" | grep zip | paste -sd' ')|$(grep -c 'Trying again without' <<< "$output")"
end
) > "$turns/$turn.out" 2>&1 &

steps_logged() {
  tail -n 1 "$server/api/data/patches/log.jsonl" | python3 -I -c 'import json, sys; print(" ".join(sorted(json.loads(sys.stdin.read()).get("steps", {}))))'
}
seconds_logged() {
  tail -n 1 "$server/api/data/patches/log.jsonl" | python3 -I -c 'import json, sys; print(json.loads(sys.stdin.read())["seconds"])'
}
ran_before() {
  local seconds
  mkdir -p "$server/api/data/patches"
  for seconds in "${@:2}"; do echo "{\"did\":\"apply\",\"result\":\"ok\",\"steps\":{\"$1\":$seconds},\"seconds\":900}" >> "$server/api/data/patches/log.jsonl"; done
}
eval "$(sed -n '/^step_words() {/,/^}/p' "$here/patches.sh")"
take_turn
(
own
parts=$(sed -n '/^part_of() {/,/^}/s/.*) echo \([a-z-]*\) ;;$/\1/p' "$here/hub-update.sh")
check "every part of the rebuild the update script names has words here, or its step would never be said" "yes|" "$([ "$(wc -l <<< "$parts")" -ge 12 ] && echo yes)|$(for part in $parts; do [ -n "$(step_words "$part")" ] || echo "$part"; done)"

with_suite "npm ci -q" "$all_pass"
output=$(run apply --yes)
check_has "the first run says nothing has been timed, rather than guess" "None of the 4 steps has been timed before, so there's no saying how long this takes. The next run will know." "$output"
check "and each step says which it is, out of how many" "Step 1: trying it in a throwaway copy, not timed before. How many steps come after it depends on what fits.|Step 2 of 4: the API's tests, not timed before.|Step 3 of 4: moving the repo on and pushing to GitHub, not timed before.|Step 4 of 4: rebuilding what changed, not timed before." "$(grep '^Step ' <<< "$output" | paste -sd'|')"
check "each step's time is kept by its name" "api-tests copy push rebuild" "$(steps_logged)"

with_suite "npm ci -q" "$all_pass"
echo '{"at":"2026-12-18T14:00:00Z","did":"apply","result":"ok","first":1,"last":2,"seconds":840}' > "$(mkdir -p "$server/api/data/patches" && echo "$server/api/data/patches/log.jsonl")"
output=$(run stats)
check "a log from before steps were timed is read as it always was" "Runs: 1. Went in first time: 1. Taken back out: 0.|0" "$(head -n 1 <<< "$output")|$(grep -c -e 'slowest' -e 'each step' <<< "$output")"
ran_before api-tests 10 20 300 361 340 9000 380
ran_before push 5
ran_before rebuild 485
output=$(printf 'n\n' | run apply)
check_has "the usual time is the middle one of the last five, so one odd run doesn't move it, and what's left is every step still to come" "Step 2 of 4: the API's tests, usually about 6 minutes. About 14 minutes left." "$output"
check_has "the question says how much there is after it" "Once you say yes there are 2 steps to go. About 8 minutes." "$output"
output=$(run apply --yes)
check_has "a short step is under a minute, never so many seconds" "Step 3 of 4: moving the repo on and pushing to GitHub, usually under a minute. About 8 minutes left." "$output"
check_has "and the last says only its own" "Step 4 of 4: rebuilding what changed, usually about 8 minutes.
" "$output"
output=$(run stats)
check_has "stats names the slowest step" "The slowest step is usually rebuilding what changed, about 8 minutes." "$output"
check_has "and gives each one's usual time, with its longest when that's more" "  the API's tests: about 6 minutes, about 150 minutes at its longest" "$output"
output=$(printf 'n\n' | run undo)
check_has "an undo says how many steps before it asks" "Once you say yes there are 2 steps to go. About 8 minutes." "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_suite "npm ci -q" "$all_pass"
ran_before push 5
output=$(printf 'n\n' | run apply)
check_has "with only a short step timed, what's left isn't guessed at" "Step 2 of 4: the API's tests, not timed before.
" "$output"
check_has "and the question says why" "Once you say yes there are 2 steps to go. Not enough of that has been timed to say how long." "$output"

with_suite "npm ci -q" "$all_pass"
ran_before api-tests 361
printf '%s\n' '{"did":"apply","steps":{"api-tests":"9 minutes","push":-5,"rebuild":true,"copy":1e9,"fit":99999999}}' '{"did":"apply","steps":["api-tests",5]}' '{"did":"apply","steps":{"odd \u001b[31mname":60,"a[$(touch ran)]":60,"wages":70}}' 'not json' '["steps"]' >> "$server/api/data/patches/log.jsonl"
output=$(printf 'n\n' | run apply)
check "times in the log that aren't whole seconds, or aren't a step's, are left out, since the hub's container can write there" "Step 1: trying it in a throwaway copy, not timed before. How many steps come after it depends on what fits.|Step 2 of 4: the API's tests, usually about 6 minutes. About 6 minutes left, not counting 2 steps that haven't been timed.|no" "$(grep '^Step ' <<< "$output" | paste -sd'|')|$([ -e "$server/ran" ] && echo yes || echo no)"
check "and stats never prints a name it doesn't know" "  the API's tests: about 6 minutes" "$(run stats | sed -n '/^What each step/,$p' | tail -n +2)"

python3 -I -c 'import json; [print(json.dumps({"did": "apply", "steps": {f"host-made-up-{line}-{at}": 60 for at in range(100)}})) for line in range(6)]' >> "$server/api/data/patches/log.jsonl"
check "and a log stuffed with made-up host tests can't fill the screen or hold a run up for minutes" "yes" "$([ "$(run stats | grep -c '^  host/made-up-')" -le 200 ] && echo yes)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_suite "npm ci -q" "$all_pass"
began=$(date +%s)
: > "$work/asked.out"
(until grep -q '^Once you say yes' "$work/asked.out"; do sleep 0.1; done; sleep 5; echo y) | run apply > "$work/asked.out"
check "the time he spends at the question isn't counted" "0|yes" "$?|$([ $(($(date +%s) - began - $(seconds_logged))) -ge 4 ] && echo yes || echo "$(seconds_logged)")"

with_suite "npm ci -q" "✖ the lights dim (2ms)~ℹ tests 3~ℹ pass 2~ℹ fail 1"
sed -i '/^git ls-files -z jarvis/a git ls-files -z ears > /dev/null \&\& cat jarvis/result.txt' "$server/README.md"
git -C "$server" commit -q -a --amend --no-edit
git -C "$server" push -q --force origin main 2> /dev/null
begin_batch both
add_patch both "both change" 'echo two >> api/code.txt; echo two >> jarvis/code.txt' no "api jarvis"
end_batch
rm "$server/patches/lights.zip"
deliver both
run apply --yes > /dev/null
check "a suite that failed isn't timed, and one that passed in the same run is" "copy jarvis-tests" "$(steps_logged)"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
with_suite "npm ci -q" "$no_package" "$all_pass"
run apply --yes > /dev/null
check "nor is one that had to be run twice" "copy push rebuild" "$(steps_logged)"
with_suite "npm ci -q" "$all_pass"
output=$(REBUILD_FAILS=yes run apply --yes)
check "nor a rebuild that failed, nor the quick one on the way back" "api-tests copy push" "$(steps_logged)"
with_suite "npm ci -q" "$all_pass"
(cd "$server" && REBUILD_FAILS=yes HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 bash host/patches.sh apply --yes > /dev/full 2> /dev/null)
check "a rebuild that fails is still taken back out when what it says can't be written, to a file on a full disk for one" "41: the start|42: the lights dim|Revert \"42: the lights dim\"" "$(subjects)"
end
) > "$turns/$turn.out" 2>&1 &
cat > "$work/on-a-terminal.py" << 'PY'
import json, os, pty, signal, sys, time

stop_at = sys.argv[1].encode()
child, terminal = pty.fork()
if child == 0:
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    os.execvp("bash", ["bash", "host/patches.sh", *sys.argv[2:]])
typing = json.loads(os.environ.get("TYPING", "[]"))
if typing and typing[0][0] == "":
    os.write(terminal, typing.pop(0)[1].encode())
said = b""
pressed = stop_at == b""
seen = None
os.set_blocking(terminal, False)
while True:
    try:
        said += os.read(terminal, 65536)
    except BlockingIOError:
        time.sleep(0.1)
    except OSError:
        break
    if typing and typing[0][0].encode() in said:
        time.sleep(0.6)
        os.write(terminal, typing.pop(0)[1].encode())
    if seen is None and stop_at in said:
        seen = time.time()
    if not pressed and seen is not None and time.time() - seen > float(os.environ.get("HOLD", "0")):
        pressed = True
        os.write(terminal, b"\x03")
_, status = os.waitpid(child, 0)
sys.stdout.buffer.write(said.replace(b"\r", b""))
print("ended", os.waitstatus_to_exitcode(status))
PY
on_a_terminal() {
  (cd "$server" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 PATCHES_STILL_FIRST=2 PATCHES_STILL_THEN=2 python3 -I "$work/on-a-terminal.py" "$@" 2>&1)
}
slow_suite() {
  with_suite "npm ci -q" "$all_pass"
  sed -i '/^sleep /d' "$work/api-suite"
  echo "sleep $1" >> "$work/api-suite"
}
take_turn
(
own
slow_suite 5
output=$(HOLD=5 on_a_terminal "Once you say yes" apply)
check "on a terminal, a step that's printed nothing for a while says it's still going, now and then, and stops saying it once it's done" "yes|0" "$([ "$(grep -c '^  Still going: under a minute so far\.$' <<< "$output")" -ge 2 ] && echo yes)|$(sed -n '/^  api: tests 3/,$p' <<< "$output" | grep -c 'Still going')"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
slow_suite 30
output=$(on_a_terminal "Still going" apply --yes)
check "Ctrl+C while it's saying so stops the run as before, with nothing changed" "ended 130|41: the start" "$(tail -n 1 <<< "$output")|$(subjects)"
check_has "saying so" "Stopped while the tests were running: nothing was changed." "$output"
sleep 3
check "and leaves nothing running that would carry on saying it" "0" "$(pgrep -f '^bash host/patches.sh apply --yes$' | while read -r one; do [ "$(readlink "/proc/$one/cwd")" = "$server" ] && echo "$one"; done | wc -l)"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
slow_suite 5
output=$(PATCHES_STILL_FIRST=1 PATCHES_STILL_THEN=1 run apply --yes)
check_lacks "with no terminal there's nobody to say it to" "Still going" "$output"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
slow_suite 3
output=$(TYPING='[["Testing what changed", "y\n\u0004y\n"], ["[y/N]", "\n"]]' on_a_terminal "" apply)
check "a y typed while the tests ran isn't taken for the answer: it still waits for one, and Enter then is a no" "Stopped: nothing was changed.|41: the start" "$(grep '^Stopped' <<< "$output" || sed -n 's/^.*\(Stopped: .*\)$/\1/p' <<< "$output")|$(subjects)"
output=$(TYPING='[["Testing what changed", "\n\nn"], ["[y/N]", "y\n"]]' on_a_terminal "" apply)
check "nor is an Enter, so the wait isn't lost to it, and a y at the question puts them in" "ended 0|41: the start|42: the lights dim" "$(tail -n 1 <<< "$output")|$(subjects)"
output=$(TYPING='[["", "\u0004y\n"], ["[y/N]", "\n"]]' on_a_terminal "" undo)
check "undo's question is the same: what was typed before it doesn't answer it" "yes|41: the start|42: the lights dim" "$(grep -q 'Stopped: nothing was changed.' <<< "$output" && echo yes)|$(subjects)"
run undo --yes > /dev/null
sed -i '/^sleep /d' "$work/api-suite"
with_suite "npm ci -q" "$all_pass"
output=$(REBUILD_FAILS=yes run apply --yes)
check "a way back's steps are numbered from the start" "Step 1 of 2: moving the repo on and pushing to GitHub, not timed before.|Step 2 of 2: rebuilding what changed, not timed before." "$(sed -n '/^The rebuild failed/,$p' <<< "$output" | grep '^Step ' | paste -sd'|')"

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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(PATCHES_STOP_AFTER=merge run apply --yes)
check "killed after the patches went in and before the rebuild" "99|41: the start|42: the lights dim|" "$?|$(subjects)|$(cat "$work/calls")"
output=$(run apply --yes)
check "the next run says where it got to and carries on from the rebuild" "0|1" "$?|$(grep -c hub-update "$work/calls")"
check_has "in plain words" "The last run stopped before it had finished. Patch 42 is in git, but what's running may still be what was there before that, or some of each. Carrying on from the rebuild." "$output"
check "the zip is moved to done, as after a run that wasn't stopped" "lights.zip|" "$(ls "$server/patches/done")|$(ls -A "$server/patches" | grep -v -e '^done$' -e '^\.lock$')"
output=$(run undo --yes)
check "and undo can take that batch out, though the run that put it in was stopped part way" "0|41: the start|42: the lights dim|Revert \"42: the lights dim\"" "$?|$(subjects)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch records
add_patch decide "a decision is written down" 'printf "# @@RECORD:w""hy-lights@@. Why the lights\n\nSee patch @@PATCH:d""ecide@@ and @@PATCH:a""fter@@.\n" > "docs/decisions/@@RECORD:w""hy-lights@@-why-the-lights.md"; echo "record @@RECORD:w""hy-lights@@ (patch @@PATCH:d""ecide@@)" >> api/code.txt'
add_patch after "the next thing" 'echo "after @@PATCH:a""fter@@, see @@RECORD:w""hy-lights@@" >> jarvis/code.txt' no jarvis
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
add_patch refers "a later batch points back" 'echo "builds on @@PATCH:d""ecide@@ and @@RECORD:w""hy-lights@@" >> api/code.txt'
end_batch records
deliver later
output=$(run apply --yes)
check "a later batch can name a patch and a record from one that's already in" "0|builds on 42 and 0008" "$?|$(tail -n 1 "$server/api/code.txt")"

begin_batch lost
add_patch nowhere "points at nothing" 'echo "see @@PATCH:n""ever-made@@" >> api/code.txt'
end_batch
deliver lost
output=$(run apply --yes)
check_has "a name nothing has given a number is refused, not left in the files" "lost: its patch nowhere mentions @@PATCH:n""ever-made@@, and nothing with that name has a number here." "$output"
check_lacks "and it isn't in" "points at nothing" "$(subjects)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch twice
add_patch first "a line that names its own patch" 'echo "made by @@PATCH:fi""rst@@, why in @@RECORD:the-wh""y@@" >> api/code.txt; echo "# @@RECORD:the-wh""y@@. Why" > "docs/decisions/@@RECORD:the-wh""y@@-why.md"' no api
add_patch second "the next one changes that line and that record" 'sed -i "s/^made by/built by/" api/code.txt; echo "And more." >> "docs/decisions/@@RECORD:the-wh""y@@-why.md"' no api
end_batch "" "the-why"
deliver twice
output=$(run apply --yes)
check "a later patch can change a line and a record an earlier one in the same batch put a name in, though that name is a number by then" "0|built by 42, why in 0008|# 0008. Why And more.|0" "$?|$(tail -n 1 "$server/api/code.txt")|$(paste -sd' ' "$server/docs/decisions/0008-why.md")|$(grep -c 'built on what' <<< "$output")"

fresh
begin_batch records
add_patch decide "a decision is written down" 'echo "# @@RECORD:w""hy-lights@@. Why" > "docs/decisions/@@RECORD:w""hy-lights@@-why-the-lights.md"'
end_batch "" "why-lights"
begin_batch others
add_patch choose "another decision" 'echo "# @@RECORD:w""hy-heat@@. Why" > "docs/decisions/@@RECORD:w""hy-heat@@-why-the-heat.md"'
end_batch "" "why-heat"
deliver records
run apply --yes > /dev/null
run undo <<< y > /dev/null
check "undoing a batch with a decision record forgets the record's number too, since that number is free again" "0007-an-old-one.md|0" "$(ls "$server/docs/decisions" | paste -sd' ')|$(grep -c record "$server/api/data/patches/numbers.tsv")"
deliver others
run apply --yes > /dev/null
deliver records
run apply --yes > /dev/null
check "so when another record takes it and the batch goes in again, each has its own" "why-heat record 0008|why-lights record 0009" "$(grep "record	" "$server/api/data/patches/numbers.tsv" | tr '\t' ' ' | paste -sd'|')"
printf 'why-lights\trecord\t0003\n%s\n' "$(cat "$server/api/data/patches/numbers.tsv")" > "$work/numbers"
cp "$work/numbers" "$server/api/data/patches/numbers.tsv"
begin_batch later
add_patch refers "a later batch points back" 'echo "see @@RECORD:w""hy-lights@@" >> api/code.txt'
end_batch
deliver later
run apply --yes > /dev/null
check "and with an old number still kept from before, the newest one is what a later batch gets" "see 0009" "$(tail -n 1 "$server/api/code.txt")"

fresh
mkdir -p "$server/api/data/patches"
printf 'why-lights\trecord\t0008\nwhy-lights\trecord\t0009\n' > "$server/api/data/patches/numbers.tsv"
begin_batch records
add_patch decide "a decision is written down" 'echo "# @@RECORD:w""hy-lights@@. Why" > "docs/decisions/@@RECORD:w""hy-lights@@-why-the-lights.md"'
end_batch "" "why-lights"
deliver records
run apply --yes > /dev/null
check "a record that gets back a number it had before has it as its newest" "why-lights record 0008" "$(grep "record	" "$server/api/data/patches/numbers.tsv" | tr '\t' ' ' | tail -n 1)"

fresh
{ seq -f 'line %g of a file long enough for git to know it when it moves' 1 12; echo 'a name is written like @@PATCH:so""me-name@@' | sed 's/""//'; } | tee "$server/docs/long.md" > "$server/jarvis/part.txt"
git -C "$server" add -A && git -C "$server" commit -qm "42: two longer files" && git -C "$server" push -q
begin_batch movers
add_patch mover "a file moves and is added to" 'git mv docs/long.md docs/moved.md; echo "moved by @@PATCH:mo""ver@@" >> docs/moved.md'
add_patch parted "a file leaves one part for another" 'git mv jarvis/part.txt api/part.txt'
end_batch
deliver movers
output=$(run apply --yes)
check "a name in a file that moves is filled in as well, and an example it already held is left alone" "0|moved by 43|1" "$?|$(tail -n 1 "$server/docs/moved.md")|$(grep -c 'so.*me-name@@' "$server/docs/moved.md")"
check_has "a part that only lost a file is tested too" "  jarvis: tests 2, none failed." "$output"

fresh
begin_batch hen
add_patch hen "the hen" 'echo hen >> api/code.txt'
end_batch egg
begin_batch egg
add_patch egg "the egg" 'echo egg >> jarvis/code.txt' no jarvis
end_batch hen
deliver hen egg
output=$(run apply --yes)
check "two batches that each need the other don't go in" "1|41: the start" "$?|$(subjects)"
check_lacks "and apply doesn't say nothing is waiting" "Nothing is waiting." "$output"
check_has "it says why" "hen: it and another batch each need the other first." "$output"
check "and the hub is told they need another, not that they're ready" "2" "$(grep -o '"why":"needs another"' "$server/api/data/patches/waiting.json" | wc -l)"
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(run apply --yes)
check "a third that fits still goes in" "0|41: the start|42: the lights dim" "$?|$(subjects)"
check_has "with the other two left out by name" "Left out:
  hen: it and another batch each need the other first.
  egg: it and another batch each need the other first." "$output"
rm -f "$server/api/data/patches/waiting.json"
run undo <<< y > /dev/null
check "the hub is told what each waiting zip changes, one plain line for each change, without one that's in" "egg=the egg|hen=the hen" "$(sort "$server/api/data/patches/subjects.tsv" | tr '\t' '=' | paste -sd'|')"
check "and an undo tells the hub the same about the two" "2" "$(grep -o '"why":"needs another"' "$server/api/data/patches/waiting.json" | wc -l)"

fresh
echo 'a name is written like @@PATCH:so""me-name@@' | sed 's/""//' >> "$server/api/code.txt"
git -C "$server" commit -qam "42: the docs show a name" && git -C "$server" push -q
begin_batch beside
add_patch near "a change in a file that shows one" 'echo "more, from @@PATCH:ne""ar@@" >> api/code.txt'
end_batch
deliver beside
output=$(run apply --yes)
check "a name that was already in a file as an example doesn't stop a batch that changes that file" "0|more, from 43|1" "$?|$(tail -n 1 "$server/api/code.txt")|$(grep -c 'so.*me-name@@' "$server/api/code.txt")"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> jarvis/code.txt' no jarvis
end_batch
deliver lights
touch "$work/jarvis-running"
output=$(run apply --yes)
check "with Jarvis running and his code changed, he's restarted after the rebuild, and never unmuted" "home-hub-jarvis status|home-hub-jarvis status|hub-update.sh --since $(git -C "$server" rev-parse --short HEAD~1) at 42|home-hub-jarvis status|home-hub-jarvis restart" "$(paste -sd'|' "$work/calls")"
check_has "it says only he unmutes ears" "Ears starts muted. Only you unmute it: bash host/ears.sh unmute" "$output"
check "nothing it starts is handed the script's lock, or Jarvis's tmux would hold it and refuse every later run" "no" "$([ -e "$work/calls.lock" ] && echo yes || echo no)"
begin_batch more
add_patch second "a second batch" 'echo three >> jarvis/code.txt' no jarvis
end_batch
deliver more
output=$(run apply --yes)
check "so a second batch goes in while he's running" "0|41: the start|42: the lights dim|43: a second batch" "$?|$(subjects)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

cat > "$home/.local/bin/claude" << 'FAKE'
#!/bin/bash
if [ "$1" = --help ]; then [ -e "$HOME/old" ] || echo "  --restricted  Restricted mode"; exit 0; fi
message=$(cat)
count=$(($(cat "$HOME/count" 2> /dev/null || echo 0) + 1))
echo "$count" > "$HOME/count"
printf '%s\n' "$@" > "$HOME/args"
printf '%s\n' "$message" > "$HOME/message-$count"
env | LC_ALL=C sort > "$HOME/env"
find . -name .git -o -name '.env*' -o -name .mcp.json > "$HOME/saw"
pwd > "$HOME/where"
[ -e /proc/$$/fd/9 ] && touch "$HOME/had-the-lock"
. "$HOME/does"
FAKE
chmod +x "$home/.local/bin/claude"

fix_run() {
  (cd "$server" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 bash host/patches.sh "$@" 2>&1)
}

take_turn
(
own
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
check_has "saying what it looked at" "Nothing out of line: the phone's pages can all be opened" "$output"
end
) > "$turns/$turn.out" 2>&1 &

cat > "$work/bin/fake-node" << 'FAKE'
#!/bin/bash
echo "fit $2 with: $FIT_SWITCHES" >> "$CALLS.fit"
[ -e "$2/host/broken-fit" ] && exit 1
cat "$2/host/fit-says.txt" 2> /dev/null
echo "checked some"
FAKE
chmod +x "$work/bin/fake-node"
fit_run() {
  PATCHES_NODE="$work/bin/fake-node" fix_run "$@"
}
with_fit() {
  fresh
  rm -f "$work/calls.fit" "$home/count"
  echo "made up" > "$server/host/fit.mjs"
  printf '%s\n' "$@" > "$server/host/fit-says.txt"
  git -C "$server" add -A
  git -C "$server" commit -q --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
}

take_turn
(
own
with_fit "wrong phone: an old fault" "look wall: an empty section"
printf 'API_TOKEN=not-a-real-token\nMORNING=on\nCANVAS = off # for now\nexport BINS="on" # yes\nMORNING=off\nEMPTY=\nWALL_SPEAKING=wobble\n' > "$server/api/.env"
printf 'JARVIS_BINS=on\n' > "$server/jarvis/.env"
output=$(fit_run fit)
check "what the pages' check finds wrong fails the fit check" "1" "$?"
check_has "and is said" "Out of line: phone: an old fault" "$output"
check_has "what's only worth a look is kept apart" "Worth a look, though nothing is broken:
  wall: an empty section" "$output"
check "it's told which switches are on and off, by name, the last line of each counting, and never any other value" "API_TOKEN=set BINS=on CANVAS=off JARVIS_BINS=on MORNING=off WALL_SPEAKING=set" "$(sed -n 's/.*with: //p' "$work/calls.fit" | tr ' ' '\n' | sed '/^$/d' | LC_ALL=C sort | paste -sd' ')"
printf 'CANVAS=on\nMORNING=on' > "$server/api/.env"
: > "$work/calls.fit"
fit_run fit > /dev/null
check "a last line with no line break after it is read whole, and so is the next file's first" "CANVAS=on JARVIS_BINS=on MORNING=on" "$(sed -n 's/.*with: //p' "$work/calls.fit" | tr ' ' '\n' | sed '/^$/d' | LC_ALL=C sort | paste -sd' ')"
touch "$server/host/broken-fit"
output=$(fit_run fit)
check_has "a check that doesn't finish is said, never taken as fine" "The pages, phrases and settings couldn't be read, so they weren't checked." "$output"
rm -f "$server/host/broken-fit" "$server/jarvis/.env"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_fit "wrong phone: an old fault"
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
output=$(fit_run apply --yes)
check "a batch goes in when it leaves things as they were, old faults included" "0|41: the start|42: the lights dim" "$?|$(subjects)"
check_has "saying so" "Pages, phrases, settings and docs line up as well as they did before." "$output"
check_lacks "and no switch of his is sent with the copy" "with: A" "$(cat "$work/calls.fit")"

with_fit "wrong phone: an old fault"
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt; echo "wrong phone: nothing opens lights.html" >> host/fit-says.txt' no host
end_batch
deliver lights
output=$(fit_run apply --yes)
check "one that leaves a page nothing opens stops before anything changes" "1|41: the start|" "$?|$(subjects)|$(cat "$work/calls")"
check_has "naming only what's new" "These don't line up any more:
    phone: nothing opens lights.html" "$output"
check_lacks "not what was already wrong" "    phone: an old fault" "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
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
end
) > "$turns/$turn.out" 2>&1 &

two_that_clash() {
  fresh
  rm -f "$home/count" "$home"/message-* "$home/old" "$home/had-the-lock"
  begin_batch lights
  add_patch dimmer "the lights dim" "${1:-echo two > api/code.txt}"
  end_batch
  begin_batch heating
  add_patch warmer "the heating warms" "${2:-echo three > api/code.txt}"
  end_batch
  deliver lights heating
}

both='printf "two\nthree\n" > api/code.txt; echo "Both lines are kept: the lights, then the heating."'
take_turn
(
own
two_that_clash
echo "$both" > "$home/does"
output=$(fix_run apply --yes --fix)
status=$?
check "a clash is fitted together by Claude Code and both batches go in" "0|41: the start|42: the lights dim|43: the heating warms|two three" "$status|$(subjects)|$(paste -sd' ' "$server/api/code.txt")"
check_has "it says so before it starts, with whose plan and how many tries" "heating: its patch warmer clashes in api/code.txt - Claude Code is fitting them together in a copy, on your plan (try 1 of 3, up to 15 minutes)..." "$output"
check_has "it says what was made to fit" "Claude Code made this fit (heating, patch warmer), in: api/code.txt" "$output"
check_has "with what Claude said about it" "It says: Both lines are kept: the lights, then the heating." "$output"
check_has "and how to read it before the one question" "Read what it did before you answer: git show $(git -C "$server" rev-parse --short HEAD) -- api/code.txt" "$output"
check "the log counts it" "1" "$(grep -c '"fixed":1,"fixTries":1' "$server/api/data/patches/log.jsonl")"
check_has "and stats says it" "Clashes Claude Code fitted together: 1, in 1 tries." "$(fix_run stats)"
check "Claude worked in a folder outside the repo, with no git, no settings files and no tool servers in it" "outside|" "$([[ "$(cat "$home/where")" == "$server"* ]] && echo inside || echo outside)|$(cat "$home/saw")"
check "which is gone afterwards" "gone" "$([ -e "$(cat "$home/where")" ] && echo there || echo gone)"
check "it's kept inside that folder, with the file tools only, none of his own settings and no hooks" "--restricted|Read,Edit,Grep,Glob|--strict-mcp-config||{\"disableAllHooks\":true,\"permissions\":{\"blockReadsOutsideWorkingDirectories\":true,\"blockWritesOutsideWorkingDirectories\":true}}|acceptEdits" "$(grep -x -e --restricted "$home/args")|$(grep -x -A1 -e --tools "$home/args" | tail -n 1)|$(grep -x -e --strict-mcp-config "$home/args")|$(grep -x -A1 -e --setting-sources "$home/args" | tail -n 1)|$(grep -x -A1 -e --settings "$home/args" | tail -n 1)|$(grep -x -A1 -e --permission-mode "$home/args" | tail -n 1)"
check_lacks "nothing of the terminal's own environment reaches it" "CALLS=" "$(cat "$home/env")"
check "nor the script's lock" "no" "$([ -e "$home/had-the-lock" ] && echo yes || echo no)"
check_has "the message names the file" "- api/code.txt" "$(cat "$home/message-1")"
check_has "and holds the patch as data" "+three" "$(sed -n '/<patch>/,/<\/patch>/p' "$home/message-1")"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
two_that_clash
echo "$both" > "$home/does"
output=$(fix_run apply --yes)
check "with --yes and nobody there, Claude Code is never started: the clash waits for a chat" "0|41: the start|42: the lights dim|no" "$?|$(subjects)|$([ -e "$home/count" ] && echo yes || echo no)"
check_has "as before" "heating: its patch warmer clashes with what's gone in since it was made (in api/code.txt)." "$output"
two_that_clash
output=$(printf 'y\n' | fix_run apply)
check "nor when the answer comes from a pipe, not a terminal" "0|no" "$?|$([ -e "$home/count" ] && echo yes || echo no)"
two_that_clash
output=$(printf 'y\n' | fix_run apply --fix --no-fix)
check "and --no-fix says no to it" "no" "$([ -e "$home/count" ] && echo yes || echo no)"

two_that_clash
touch "$home/old"
output=$(fix_run apply --yes --fix)
check_has "a Claude Code too old to be kept in one folder isn't used" "Claude Code here is too old to be kept inside one folder (it has no --restricted), so a clash is left for a chat." "$output"
check "not once" "no" "$([ -e "$home/count" ] && echo yes || echo no)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
two_that_clash
mv "$home/.local/bin/claude" "$home/claude-away"
output=$(fix_run apply --yes --fix)
[ -n "$(PATH="$home/.local/bin:/usr/local/bin:/usr/bin:/bin" command -v claude)" ] || check_has "with no Claude Code it says so and leaves the clash" "Claude Code" "$output"
mv "$home/claude-away" "$home/.local/bin/claude"

two_that_clash
echo 'if [ "$count" = 1 ]; then echo done; else printf "two\nthree\n" > api/code.txt; echo Kept both.; fi' > "$home/does"
output=$(fix_run apply --yes --fix)
check "a try that changes nothing is thrown away and the next one counts" "0|two three|2" "$?|$(paste -sd' ' "$server/api/code.txt")|$(cat "$home/count")"
check_has "he's told why" "That try was thrown away: it changed nothing and said: done." "$output"
check_has "and so is Claude" "The last try was thrown away because it changed nothing and said: done." "$(cat "$home/message-2")"
end
) > "$turns/$turn.out" 2>&1 &

refused_fix() {
  local label="$1" does="$2" why="$3"
  two_that_clash
  echo "$does" > "$home/does"
  output=$(fix_run apply --yes --fix)
  check "$label: three tries at most, then the clash is left for a chat and the other batch still goes in" "0|41: the start|42: the lights dim|two|3" "$?|$(subjects)|$(cat "$server/api/code.txt")|$(cat "$home/count")"
  check_has "$label: saying why" "That try was thrown away: $why" "$output"
  check_has "$label: with the line to paste into a chat" "heating: its patch warmer clashes with what's gone in since it was made (in api/code.txt). Paste this line into a chat" "$output"
}
take_turn
(
own
refused_fix "a marker left in" 'sed -i "/^>>>>>>>/d" api/code.txt' "a conflict is still marked in api/code.txt."
refused_fix "a file it wasn't asked to change" 'echo both > api/code.txt; echo sly >> jarvis/code.txt' "it changed something it wasn't asked to (jarvis/code.txt )."
refused_fix "a new file" 'echo both > api/code.txt; echo sly > api/new.txt' "it changed something it wasn't asked to (api/new.txt )."
refused_fix "a link in place of the file" 'rm api/code.txt; ln -s /etc/passwd api/code.txt' "it changed something it wasn't asked to"
refused_fix "the file taken away" 'rm api/code.txt' "api/code.txt was taken away or is far too big now."
refused_fix "something from a settings file" 'echo "both not-a-real-token" > api/code.txt' "something from a settings file turned up in api/code.txt."
two_that_clash
printf 'API_TOKEN="made-up-token-one" # changed in May\nSEERR_URL=http://a-name-in-the-file:5055 # the same\n' > "$server/api/.env"
echo 'echo "both made-up-token-one" > api/code.txt; echo Both.' > "$home/does"
output=$(fix_run apply --yes --fix)
check_has "with a note after it or in quotes, the same" "That try was thrown away: something from a settings file turned up in api/code.txt." "$output"
two_that_clash
printf 'MORNING=on\nAPI_TOKEN=made-up-token-two' > "$server/api/.env"
printf 'JARVIS_BINS=on\n' > "$server/jarvis/.env"
echo 'echo "both made-up-token-two" > api/code.txt; echo Both.' > "$home/does"
output=$(fix_run apply --yes --fix)
check_has "and on a last line with no line break after it, with another settings file behind" "That try was thrown away: something from a settings file turned up in api/code.txt." "$output"
rm -f "$server/jarvis/.env"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
two_that_clash 'echo "two http://a-name-in-the-file:5055" > api/code.txt'
printf 'SEERR_URL=http://a-name-in-the-file:5055 # the same\n' > "$server/api/.env"
echo 'printf "two http://a-name-in-the-file:5055\nthree\n" > api/code.txt; echo Both.' > "$home/does"
output=$(fix_run apply --yes --fix)
check "but an address the file already had is no secret, so the try counts" "0|41: the start|42: the lights dim|43: the heating warms" "$?|$(subjects)"
check_lacks "and the value itself is never printed" "not-a-real-token" "$output"
refused_fix "a run that fails" 'echo both > api/code.txt; exit 1' "Claude Code stopped before it had finished."
check "nothing is left of any of it in git's worktrees" "1" "$(git -C "$server" worktree list | wc -l)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
for outside in host/tool.sh docker-compose.yaml api/Dockerfile api/package.json CLAUDE.md; do
  fresh
  rm -f "$home/count"
  echo one > "$server/$outside"
  git -C "$server" add -A
  git -C "$server" commit -q --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
  begin_batch lights
  add_patch dimmer "the lights dim" "echo two > $outside" no host
  end_batch
  begin_batch heating
  add_patch warmer "the heating warms" "echo three > $outside" no host
  end_batch
  deliver lights heating
  echo "echo both > $outside" > "$home/does"
  output=$(fix_run apply --yes --fix)
  check "a clash in $outside is never given to Claude Code, since it runs outside the containers or decides what runs" "no|two" "$([ -e "$home/count" ] && echo yes || echo no)|$(cat "$server/$outside")"
done
check_has "saying so" "heating: the clash is in a file that runs outside the containers or decides what runs, so Claude Code isn't given it." "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
two_that_clash 'sed -i "s/^# Made up/# Lights/" README.md' 'sed -i "s/^# Made up/# Heating/" README.md'
echo 'python3 - << PY
import re
text = open("README.md").read()
text = re.sub(r"<<<<<<< .*?>>>>>>> [^\n]*\n", "# Lights and heating\n", text, flags=re.S)
open("README.md", "w").write(text)
PY
echo Both.' > "$home/does"
output=$(fix_run apply --yes --fix)
check "a clash in README can be fitted together" "0|# Lights and heating" "$?|$(head -n 1 "$server/README.md")"
two_that_clash 'sed -i "s/^# Made up/# Lights/" README.md' 'sed -i "s/^# Made up/# Heating/" README.md'
echo 'sed -i -e "/^<<<<<<< /,/^>>>>>>> /d" -e "s/^git ls-files -z api .*/git ls-files -z api > \/dev\/null \&\& touch planted/" README.md' > "$home/does"
output=$(fix_run apply --yes --fix)
check "but never with a test command neither batch had, since those run on the server" "0|# Lights|no" "$?|$(head -n 1 "$server/README.md")|$([ -e "$server/planted" ] && echo yes || echo no)"
check_has "saying so" "That try was thrown away: it changed a test command in README.md." "$output"
end
) > "$turns/$turn.out" 2>&1 &

breaks='echo three >> jarvis/code.txt; printf "ℹ tests 3\nℹ pass 2\nℹ fail 1\n✖ the lights and the heating agree (2ms)\n" > api/result.txt'
take_turn
(
own
two_that_clash 'echo two >> api/code.txt' "$breaks"
echo 'printf "ℹ tests 3\nℹ pass 3\nℹ fail 0\n" > api/result.txt; echo They agree now.' > "$home/does"
output=$(fix_run apply --yes --fix)
check "when two batches go on without a clash but a test fails with both in, Claude Code looks at that too, as a patch of its own" "0|41: the start|42: the lights dim|43: the heating warms|44: Claude Code fits the new patches to what went in before them" "$?|$(subjects)"
check_has "he sees which test failed" "    failed: " "$output"
check_has "and that it passed afterwards" "  Testing that:
  Testing api...
  api: tests 3, none failed." "$output"
check_has "Claude gets what the test printed" "the lights and the heating agree" "$(cat "$home/message-1")"
check_lacks "and isn't offered README" "- README.md" "$(cat "$home/message-1")"

check_has "then everything that changed is tested once more, since a suite that passed before may read what was mended" "  That passes. Testing everything that changed once more, now that it's in:
  Testing api...
  api: tests 3, none failed.
  Testing jarvis..." "$output"
check_lacks "and a mend that changed no test says nothing about one" "It changed a test as well" "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
two_that_clash 'echo two >> api/code.txt; echo check > api/lights.test.ts' "$breaks"
echo 'printf "ℹ tests 3\nℹ pass 3\nℹ fail 0\n" > api/result.txt; echo easier > api/lights.test.ts; echo They agree now.' > "$home/does"
output=$(fix_run apply --yes --fix)
check_has "a mend that changed a test is pointed out" "It changed a test as well, so read that closely: a test that's changed to pass checks nothing." "$output"

two_that_clash
echo 'touch "$HOME/working"; sleep 60; echo late' > "$home/does"
rm -f "$home/working"
env --default-signal=INT setsid bash -c 'cd "$1" && HOME="$2" PATH="$3:$PATH" CALLS="$4" WORK="$5" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 exec bash host/patches.sh apply --yes --fix' _ "$server" "$home" "$work/bin" "$work/calls" "$work" > "$work/stopped.out" 2>&1 &
stopping=$!
for _ in $(seq 300); do [ -e "$home/working" ] && break; sleep 0.1; done
began=$(date +%s)
kill -INT -- "-$stopping"
wait "$stopping"
check "Ctrl+C while Claude Code is working stops the script at once, with nothing changed and its copy gone" "130|yes|41: the start|gone|no" "$?|$([ $(($(date +%s) - began)) -lt 20 ] && echo yes || echo no)|$(subjects)|$([ -e "$(cat "$home/where")" ] && echo there || echo gone)|$(ls -d "$server"/patches/.trial.* > /dev/null 2>&1 && echo yes || echo no)"
check_has "and says so" "Stopped while Claude Code was working: nothing was changed." "$(cat "$work/stopped.out")"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
two_that_clash
echo 'echo done' > "$home/does"
output=$(PATCHES_FIX_MOST=2 fix_run apply --yes --fix)
check "there's a most it gets in one run" "2" "$(cat "$home/count")"

two_that_clash 'echo two >> api/code.txt' "$breaks"
echo 'echo "four" >> jarvis/code.txt; echo Tried.' > "$home/does"
output=$(fix_run apply --yes --fix)
check "when three tries don't mend it, the batch that had to be built on is left out, the tests run again without it, and the other goes in" "0|41: the start|42: the lights dim|3|one two|one" "$?|$(subjects)|$(cat "$home/count")|$(paste -sd' ' "$server/api/code.txt")|$(cat "$server/jarvis/code.txt")"
check_has "saying which" "Trying again without heating, since it had to be built on top and a test fails with it in." "$output"
check_has "and what to do about it" "heating: its patches go on, but a test fails once they're built on what went in since it was made" "$output"
check "what its tests printed is kept under its name" "600 .failures/heating/api.txt" "$(kept_there)"
check_has "and he's told where" "  tail -n 40 patches/.failures/heating/api.txt" "$output"
check "its zip stays waiting and the other's doesn't" "heating.zip" "$(ls "$server/patches" | grep zip)"
check "its numbers aren't kept" "dimmer|lights" "$(cut -f1 "$server/api/data/patches/numbers.tsv" | paste -sd'|')"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
two_that_clash 'echo two >> api/code.txt' "$breaks"
output=$(PATCHES_FIX_MOST=1 fix_run apply --yes --fix)
check "once it's had all it gets in one run, no more tries are announced" "1|1|1" "$(cat "$home/count")|$(grep -c 'is looking at what failed' <<< "$output")|$(grep -c 'has had 1 tries in this run' <<< "$output")"
two_that_clash 'echo two >> api/code.txt' "$breaks"
output=$(fix_run apply --yes)
check "with nobody there it's left out the same way, with no try at mending it" "0|41: the start|42: the lights dim|no" "$?|$(subjects)|$([ -e "$home/count" ] && echo yes || echo no)"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two > api/code.txt'
end_batch
begin_batch heating
add_patch boiler "the boiler is listed" 'echo boiler >> jarvis/code.txt'
add_patch warmer "the heating warms" 'echo three > api/code.txt'
end_batch
deliver lights heating
run apply --yes > /dev/null
check "a batch that goes part way and then clashes leaves none of its names among the numbers" "dimmer|lights" "$(cut -f1 "$server/api/data/patches/numbers.tsv" | paste -sd'|')"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
rm -f "$home/count"
begin_batch first-part
add_patch one "the first thing" 'echo two > api/code.txt'
end_batch
git -C "$chat" checkout -q -B made 2> /dev/null
begin_batch second-part made
add_patch two-more "the second thing" 'echo three > api/code.txt'
end_batch
deliver second-part first-part
output=$(fix_run apply --yes --fix)
check "a batch that only clashes because the one it was made on isn't in yet waits for that one, and no plan is spent on it" "0|41: the start|42: the first thing|43: the second thing|no" "$?|$(subjects)|$([ -e "$home/count" ] && echo yes || echo no)"

fresh
rm -f "$home/count"
echo one > "$server/jarvis/more.txt"
git -C "$server" add -A
git -C "$server" commit -q --amend --no-edit
git -C "$server" push -q --force origin main 2> /dev/null
begin_batch lights
add_patch dimmer "the lights dim" 'echo two > api/code.txt; echo two > jarvis/more.txt'
end_batch
begin_batch heating
add_patch warmer "the heating warms" 'echo three > api/code.txt'
end_batch
begin_batch kettle
add_patch boils "the kettle boils" 'echo three > jarvis/more.txt' no jarvis
end_batch
deliver lights heating kettle
echo 'if grep -q "called \"boils\"" <<< "$message"; then printf "two\nthree\n" > jarvis/more.txt; echo Both.; else echo No.; fi' > "$home/does"
output=$(fix_run apply --yes --fix)
check "one batch that can't be fitted doesn't stop the next being tried, and isn't tried again when that one goes in" "0|41: the start|42: the lights dim|43: the kettle boils|4" "$?|$(subjects)|$(cat "$home/count")"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
cat > "$work/bin/docker" << 'FAKE'
#!/bin/bash
echo "docker $*" >> "$CALLS.docker"
cat > /dev/null
cat "$SUITE_SAYS"
FAKE
chmod +x "$work/bin/docker"
docker_lines() {
  sed -i "s#^git ls-files -z jarvis .*#git ls-files -z jarvis | tar --null --no-recursion -T - -cf - | docker run --rm -i -u node made-up sh -c 'npm test 2>\&1 | grep -E \"^ℹ (tests|pass|fail)\"'#" "$server/README.md"
  sed -i "s#^git ls-files -z api .*#git ls-files -z api | tar --null --no-recursion -T - -cf - | docker run --rm -i -u node made-up sh -c 'npm ci > /dev/null 2>\&1 \&\& npm test 2>\&1 | grep -E \"^ℹ (tests|pass|fail|skipped|cancelled)\"'#" "$server/README.md"
  git -C "$server" commit -q -a --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
}
printf 'ℹ tests 2\nℹ pass 2\nℹ fail 0\n' > "$work/suite-says"
for how in --fix --no-fix; do
  fresh
  rm -f "$home/count" "$work/calls.docker"
  docker_lines
  begin_batch lights
  add_patch dimmer "the lights dim" 'echo two > api/code.txt'
  end_batch
  begin_batch heating
  add_patch warmer "the heating warms" 'echo three > api/code.txt; echo three > jarvis/code.txt'
  end_batch
  [ "$how" = --fix ] || { begin_batch lone; add_patch kettle "the kettle boils" 'echo x > api/code.txt; echo x > jarvis/code.txt'; end_batch; }
  if [ "$how" = --fix ]; then deliver lights heating; else deliver lone; fi
  echo "$both" > "$home/does"
  output=$(SUITE_SAYS="$work/suite-says" fix_run apply --yes "$how")
  if [ "$how" = --fix ]; then
    check "the tests of what Claude Code wrote run with no network, bar the API's, which has to fetch its packages" "docker run --rm --init -i -u node made-up sh -c npm ci 2>&1 && npm test 2>&1|docker run --rm --network none --init -i -u node made-up sh -c npm test 2>&1" "$(paste -sd'|' "$work/calls.docker")"
  else
    check "the tests' whole output is read, npm's own too, so a failing test or a dropped download can be named, and an ordinary batch's tests run as README has them" "docker run --rm --init -i -u node made-up sh -c npm ci 2>&1 && npm test 2>&1|docker run --rm --init -i -u node made-up sh -c npm test 2>&1" "$(paste -sd'|' "$work/calls.docker")"
  fi
done
check "README's own test commands still end the way the script cuts them" "5" "$(sed -n '/^### Running the tests on the server/,$p' "$here/../README.md" | grep '^git ls-files -z ' | grep -cE " 2>&1 \| grep -E \"\^ℹ \([a-z|]+\)\"'$")"
rm -f "$work/bin/docker"
end
) > "$turns/$turn.out" 2>&1 &

waiting_now() {
  sed -E 's/"at":"[^"]*","head":"'"$(git -C "$server" rev-parse HEAD)"'"/"at":"then"/' "$server/api/data/patches/waiting.json"
}
take_turn
(
own
two_that_clash
run list > /dev/null
check "list leaves the hub a note of what's waiting, by batch name and fixed words only, so Jarvis can say it" '{"at":"then","next":42,"waiting":[{"name":"lights","patches":1,"why":"ready"},{"name":"heating","patches":1,"why":"ready"}]}' "$(waiting_now)"
run apply --yes > /dev/null
check "and apply leaves it as it ended: the one that clashed, and why" '{"at":"then","next":43,"waiting":[{"name":"heating","patches":1,"why":"clashes"}]}' "$(waiting_now)"
run list > /dev/null
check "a look at the list afterwards still says why, as nothing has gone in since" '{"at":"then","next":43,"waiting":[{"name":"heating","patches":1,"why":"clashes"}]}' "$(waiting_now)"
touch -d '+2 seconds' "$server/patches/heating.zip"
run list > /dev/null
check "until the zip is a new one" '{"at":"then","next":43,"waiting":[{"name":"heating","patches":1,"why":"builds on"}]}' "$(waiting_now)"
two_that_clash
run apply --yes > /dev/null
run undo --yes > /dev/null
check "once what it clashed with is taken out, it isn't said to clash any more" '{"at":"then","next":43,"waiting":[{"name":"heating","patches":1,"why":"ready"}]}' "$(waiting_now)"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
two_that_clash 'echo two >> api/code.txt' "$breaks"
run apply --yes > /dev/null
check "a batch left out for a test says that" '{"at":"then","next":43,"waiting":[{"name":"heating","patches":1,"why":"fails a test"}]}' "$(waiting_now)"
fresh
begin_batch base-work
add_patch one "the first thing" 'echo two >> api/code.txt'
end_batch
begin_batch more-work
add_patch two-more "the second thing" 'echo three >> jarvis/code.txt' no jarvis
end_batch base-work
deliver more-work
run list > /dev/null
check "one that needs another says that" '{"at":"then","next":42,"waiting":[{"name":"more-work","patches":1,"why":"needs another"}]}' "$(waiting_now)"
rm "$server/patches/more-work.zip"
deliver base-work
PATCHES_STOP_AFTER=merge run apply --yes > /dev/null
run apply --yes > /dev/null
check "a run picked up part way leaves it right too" '{"at":"then","next":43,"waiting":[]}' "$(waiting_now)"
printf '2026-12-18 a light for the desk\n2026-12-18 odd \033[31mwords\n' > "$server/api/data/patches/asked.txt"
output=$(run list)
check_has "list prints what was asked for by voice, to paste into a chat" "  2026-12-18 a light for the desk" "$output"
check_has "with nothing in it obeyed by the terminal" '^[[31mwords' "$output"
run asked done > /dev/null
check "and once a chat has it, it's cleared, with the last lot kept" "no|2" "$([ -e "$server/api/data/patches/asked.txt" ] && echo yes || echo no)|$(wc -l < "$server/api/data/patches/asked-done.txt")"
check "asking for nothing says so" "0|Nothing has been asked for." "$?|$(run asked)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
kept="$server/api/data/patches"
mkdir -p "$kept"
printf 'mine\n' > "$work/outside"
ln -s "$work/outside" "$kept/log.jsonl"
mkdir "$kept/numbers.tsv"
ln -s "$work/outside" "$kept/.waiting.json.new"
output=$(run apply --yes)
check "a log or note for the hub that's a link is never written through, nor a numbers file that's a folder, and the batch still goes in" "0|mine|41: the start|42: the lights dim" "$?|$(cat "$work/outside")|$(subjects)"
check_has "it names the log and says what to do" "api/data/patches/log.jsonl is a link or something other than a plain file, so it was left alone. Something other than this script put it there: look with ls -l api/data/patches, and delete it once you know why." "$output"
check_has "and names the numbers file, which isn't a file at all" "api/data/patches/numbers.tsv is a link or something other than a plain file" "$output"
check "the note for the hub is a file of its own, not the link" "file|mine" "$([ -f "$kept/waiting.json" ] && [ ! -L "$kept/waiting.json" ] && echo file)|$(cat "$work/outside")"
output=$(run note "it went fine")
check "a note isn't added through a link either" "1|mine" "$?|$(cat "$work/outside")"
check_has "and says why" "api/data/patches/log.jsonl is a link" "$output"
printf 'a secret\n' > "$work/secret"
ln -s "$work/secret" "$kept/asked.txt"
output=$(run list)
check_lacks "what was asked for is never read through a link, since it's printed to be pasted into a chat" "a secret" "$output"
check_has "and it says so" "api/data/patches/asked.txt is a link" "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
kept="$server/api/data/patches"
mkdir -p "$kept"
printf 'SECRET=not-for-the-hub\n' > "$work/secret"
ln -s "$work/secret" "$kept/numbers.tsv"
output=$(run apply --yes)
check "a numbers file that's a link isn't read or written through as a batch goes in" "0|41: the start|42: the lights dim|SECRET=not-for-the-hub" "$?|$(subjects)|$(cat "$work/secret")"
output=$(run undo --yes)
check "nor as it's taken out, so what the link points at is never copied into the hub's folder" "0||yes|SECRET=not-for-the-hub" "$?|$(grep -rl SECRET "$kept" 2> /dev/null)|$([ -L "$kept/numbers.tsv" ] && echo yes)|$(cat "$work/secret")"
check_has "and it says so" "api/data/patches/numbers.tsv is a link" "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
kept="$server/api/data/patches"
mkdir -p "$kept"
for name in numbers.tsv waiting.json log.jsonl asked.txt; do mkfifo "$kept/$name"; done
output=$(cd "$server" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 timeout 120 bash host/patches.sh apply --yes 2>&1)
check "pipes in its folder never stop a run: the batch goes in, the note for the hub takes the place of its pipe, and the others are left alone" "0|41: the start|42: the lights dim|asked.txt log.jsonl numbers.tsv|file" "$?|$(subjects)|$(find "$kept" -type p -printf '%f\n' | sort | paste -sd' ')|$([ -f "$kept/waiting.json" ] && echo file)"
check_has "and the log is named" "api/data/patches/log.jsonl is a link or something other than a plain file" "$output"
output=$(cd "$server" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" timeout 60 bash host/patches.sh stats 2>&1)
check "stats doesn't wait on one either" "0" "$?"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
run apply --yes > /dev/null
kept="$server/api/data/patches"
mv "$kept/log.jsonl" "$work/log-copy"
ln -s "$work/log-copy" "$kept/log.jsonl"
output=$(run undo --yes)
check "undo with a log that's a link names it and takes nothing out, rather than saying nothing was ever put in" "1|41: the start|42: the lights dim|api/data/patches/log.jsonl is a link or something other than a plain file, so it was left alone. Something other than this script put it there: look with ls -l api/data/patches, and delete it once you know why." "$?|$(subjects)|$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
mkdir -p "$work/elsewhere"
output=$(SWAP_DATA="$work/elsewhere" run apply --yes)
check "a data folder swapped for a link part way through a run is never written into" "41: the start|42: the lights dim|" "$(subjects)|$(ls -A "$work/elsewhere")"
check_has "and it says so" "api/data/patches is a link, so nothing was read from it or written to it." "$output"
rm -f "$server/api/data/patches"
rm -rf "$work/elsewhere" "$work/moved-data"

fresh
mkdir -p "$work/elsewhere"
rm -rf "$server/api/data/patches"
mkdir -p "$server/api/data"
ln -s "$work/elsewhere" "$server/api/data/patches"
output=$(run list)
check "a data folder that's itself a link stops every command, with nothing done" "1|api/data/patches is a link, so nothing was done. Something other than this script put it there: look with ls -l api/data, and put the folder back once you know why.|" "$?|$output|$(ls -A "$work/elsewhere")"
end
) > "$turns/$turn.out" 2>&1 &

with_tools() {
  fresh
  mkdir -p "$server/mcp"
  echo one > "$server/mcp/code.txt"
  sed -i '/^git ls-files -z jarvis/a git ls-files -z mcp > /dev/null \&\& cat jarvis/result.txt' "$server/README.md"
  git -C "$server" add -A
  git -C "$server" commit -q --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
  begin_batch tools
  add_patch newtool "a new tool" 'echo two >> mcp/code.txt' no mcp
  add_patch another "another tool" 'echo three >> mcp/code.txt' yes mcp
  end_batch
  deliver tools
  touch "$work/jarvis-running"
}
how_it_is() {
  echo "$(subjects)|$(paste -sd' ' "$server/mcp/code.txt")|$([ -e "$work/jarvis-running" ] && echo running || echo stopped)|$(ls -A "$server/patches" | grep -v '^\.lock$' | paste -sd' ')|$(cut -f3 "$server/api/data/patches/numbers.tsv" 2> /dev/null | paste -sd' ')|$([ "$(git -C "$server" rev-parse HEAD)" = "$(git -C "$work/origin.git" rev-parse main)" ] && echo pushed)"
}
logged() {
  grep -o '"did":"[a-z]*","result":"[a-z ]*","first":[0-9]*,"last":[0-9]*' "$server/api/data/patches/log.jsonl" | sed -E 's/"did":"([a-z]*)","result":"([a-z ]*)","first":([0-9]*),"last":([0-9]*)/\1 \2 \3 \4/' | paste -sd'|'
}
both_in="41: the start|42: a new tool|43: another tool"
both_out="$both_in|Revert \"43: another tool\"|Revert \"42: a new tool\""
unfinished_in="The last run stopped before it had finished. 42 to 43 are in git, but what's running may still be what was there before that, or some of each."
unfinished_out="The last run stopped before it had finished. 42 to 43 are out of git again, but what's running may still be what was there before that, or some of each."

for at in state merge numbers stop rebuild jarvis log; do
take_turn
(
own
  with_tools
  PATCHES_STOP_AFTER=$at run apply --yes > /dev/null
  check "cut off at '$at' of an apply" 99 "$?"
  output=$(run list)
  if [ "$at" = state ]; then
    check_has "before the repo moved, the batch is still waiting" "Waiting: tools (2 patches, from a test chat). It fits as it is." "$output"
  else
    check "list says first that it isn't finished ($at)" "$unfinished_in" "$(head -n 1 <<< "$output")"
    check_has "and how to carry on ($at)" "To carry on from where it got to: bash host/patches.sh apply" "$output"
    check_has "and not to throw the zip away ($at)" "In: tools (2 patches, from a test chat), as 42 to 43. Leave its zip until that's finished." "$output"
  fi
  output=$(run apply --yes)
  check "the next apply finishes it, with Jarvis running again and one line in the log ($at)" "0|$both_in|one two three|running|done|42 43 42|pushed|apply ok 42 43" "$?|$(how_it_is)|$(logged)"
  check_has "undo will still say what it can't put back ($at)" '"dataChanged":1' "$(cat "$server/api/data/patches/log.jsonl")"

  : > "$work/calls"
  PATCHES_STOP_AFTER=$at run undo --yes > /dev/null
  check "cut off at '$at' of an undo" 99 "$?"
  output=$(run list)
  if [ "$at" = state ]; then
    check_lacks "before the repo moved, nothing is said to be unfinished" "hadn't finished" "$output"
  else
    check "list says first that the undo isn't finished ($at)" "$unfinished_out" "$(head -n 1 <<< "$output")"
  fi
  output=$(run undo --yes)
  check "the next undo finishes that one, and never puts the batch back in ($at)" "0|$both_out|one|running|done||pushed|apply ok 42 43|undo ok 42 43" "$?|$(how_it_is)|$(logged)"
  check_has "saying what's out ($at)" "Done: 42 to 43 are out." "$output"
  check "what was rebuilt last is the old version ($at)" "hub-update.sh --since $(git -C "$server" rev-parse --short HEAD~2) at Revert \"42" "$(grep hub-update "$work/calls" | tail -n 1)"
  output=$(run undo --yes)
  check "and there's nothing more to take out ($at)" "1|There's no batch this script put in that hasn't been taken out already, so nothing was done." "$?|$output"
end
) > "$turns/$turn.out" 2>&1 &
done

for at in back-state back-merge back-numbers back-stop back-rebuild back-jarvis back-log; do
take_turn
(
own
  with_tools
  output=$(REBUILD_FAILS=yes PATCHES_STOP_AFTER=$at run apply --yes)
  check "cut off at '$at', on the way back from a rebuild that failed" 99 "$?"
  output=$(run list)
  if [ "$at" = back-state ]; then check "list says first that the batch is in and not finished ($at)" "$unfinished_in" "$(head -n 1 <<< "$output")"
  else check "list says first that the way back isn't finished ($at)" "$unfinished_out" "$(head -n 1 <<< "$output")"
  fi
  output=$(REBUILD_FAILS=yes run undo --yes)
  check "the next run, whichever it is, finishes the way back ($at)" "1|$both_out|one|running|tools.zip||pushed|apply put back 42 43" "$?|$(how_it_is)|$(logged)"
  check "with the old version rebuilt last ($at)" "hub-update.sh --since $(git -C "$server" rev-parse --short HEAD~2) at Revert \"42" "$(grep hub-update "$work/calls" | tail -n 1)"
end
) > "$turns/$turn.out" 2>&1 &
done

take_turn
(
own
with_tools
PATCHES_STOP_AFTER=stop run apply --yes > /dev/null
check_has "cut off with Jarvis stopped, list says he is" "Jarvis is stopped until then." "$(run list)"
output=$(REBUILD_FAILS=yes run apply --yes)
check "and when the run that carries on can't rebuild, he's started again with the old version" "1|$both_out|one|running|tools.zip||pushed|apply put back 42 43" "$?|$(how_it_is)|$(logged)"

with_tools
output=$(REBUILD_ALWAYS_FAILS=yes run apply --yes)
check "when the old version won't rebuild either, the patches are out, Jarvis is started again and it isn't called finished" "1|$both_out|one|running|.state tools.zip||pushed|apply put back 42 43" "$?|$(how_it_is)|$(logged)"
check_has "in plain words" "The rebuild failed. 42 to 43 are out of git again, but what's running may still be what was there before that, or some of each. Once what's above is put right, carry on from the rebuild: bash host/patches.sh apply" "$output"
check_has "with the way round it when only a new batch will mend it" "If it takes a new batch to put it right: rm patches/.state, then bash host/patches.sh apply, then bash host/hub-update.sh --since $(git -C "$server" rev-parse --short=7 HEAD~2) for whatever this one left half done." "$output"
output=$(run apply --yes)
check "and the next run rebuilds it, with no second line in the log" "1|$both_out|one|running|tools.zip||pushed|apply put back 42 43" "$?|$(how_it_is)|$(logged)"
check_has "saying so" "The old version is running again." "$output"
output=$(run apply --yes)
check "after which the batch can be tried again" "0|apply put back 42 43|apply ok 44 45" "$?|$(logged)"
output=$(REBUILD_ALWAYS_FAILS=yes run undo --yes)
check "an undo whose rebuild fails starts Jarvis again and isn't called finished either" "1|running|.state done" "$?|$([ -e "$work/jarvis-running" ] && echo running || echo stopped)|$(ls -A "$server/patches" | grep -v '^\.lock$' | paste -sd' ')"
output=$(run undo --yes)
check "and the next run finishes it" "0|apply put back 42 43|apply ok 44 45|undo rebuild failed 44 45|undo ok 44 45" "$?|$(logged)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
for name in docker tmux tsc node; do echo '#!/bin/bash' > "$work/bin/$name"; done
echo 'exit 1' >> "$work/bin/tmux"
cat >> "$work/bin/docker" << 'FAKE'
echo "docker $*" >> "$CALLS"
[[ "$*" == *" -w /repo/mcp "*" npm test" ]] || exit 0
cd mcp || exit 1
for one in test posttest; do
  sh -c "$(python3 -I -c 'import json, sys; print(json.load(open("package.json"))["scripts"].get(sys.argv[1], ""))' "$one")" || exit 1
done
FAKE
cat >> "$work/bin/tsc" << 'FAKE'
out=dist
[ "${1:-}" != --outDir ] || out="$2"
mkdir -p "$out"
for file in src/*.ts; do cp "$file" "$out/$(basename "$file" .ts).js"; done
FAKE
cat >> "$work/bin/node" << 'FAKE'
for file in $(find "${2%%/*}" -name '*.test.js'); do [ -e "../$(cat "$file")" ] || { echo "ENOENT: no such file or directory, open '$(cat "$file")'"; exit 1; }; done
FAKE
chmod +x "$work/bin/docker" "$work/bin/tmux" "$work/bin/tsc" "$work/bin/node"
fresh
mkdir -p "$server/mcp/src"
cp "$here/hub-update.sh" "$server/host/"
cp "$here/../mcp/package.json" "$server/mcp/"
printf 'mcp/dist/\nmcp/dist.next/\nmcp/dist.old/\n' >> "$server/.gitignore"
echo one > "$server/mcp/src/server.ts"
echo api/code.txt > "$server/mcp/src/server.test.ts"
sed -i '/^git ls-files -z jarvis/a git ls-files -z mcp > /dev/null \&\& cat jarvis/result.txt' "$server/README.md"
git -C "$server" add -A
git -C "$server" commit -q --amend --no-edit
git -C "$server" push -q --force origin main 2> /dev/null
begin_batch lamp
add_patch lamptool "a tool for the lamp" 'echo lamp > api/lamp.ts; echo lamp > mcp/src/lamp-tools.ts; echo api/lamp.ts > mcp/src/lamp-tools.test.ts' no "mcp api"
end_batch
deliver lamp
output=$(run apply --yes)
check "with the real update script, a batch that brings an MCP tool and a test of it builds the copy Jarvis runs" "0|lamp-tools.js server.js" "$?|$(ls "$server/mcp/dist" | paste -sd' ')"
check_has "each part of the rebuild is a step of its own, named and numbered with the rest" "Step 6 of 9: starting what changed, not timed before." "$output"
check_has "the ones that build the hub's tools among them" "Step 8 of 9: building the hub tools Jarvis uses, and testing them, not timed before." "$output"
check "and each is timed under its own name" "api-tests copy hub-image mcp-tests push start tools-build tools-image tools-packages" "$(steps_logged)"
seconds_of() {
  tail -n 1 "$server/api/data/patches/log.jsonl" | python3 -I -c 'import json, sys; print(json.loads(sys.stdin.read())["steps"][sys.argv[1]])' "$1"
}
output=$(run undo --yes)
check_has "an undo counts only what it'll do" "Step 6 of 6: building the hub tools for Claude Code, usually under a minute." "$output"
check "and undo rebuilds the old version, though the tool's test read a file that's gone again" "0|server.js|0|41: the start|42: a tool for the lamp|Revert \"42: a tool for the lamp\"" "$?|$(ls "$server/mcp/dist" | paste -sd' ')|$(grep -c ENOENT <<< "$output")|$(subjects)"
deliver lamp
PATCHES_STOP_AFTER=stop run apply --yes > /dev/null
echo "hub-image 500" > "$server/patches/.steps.took"
output=$(run apply --yes)
check "a run that carries on from one cut off part way through the rebuild doesn't add what that one had timed to its own" "0|yes" "$?|$([ "$(seconds_of hub-image)" -lt 400 ] && echo yes || seconds_of hub-image)"
rm -f "$work/bin/docker" "$work/bin/tmux" "$work/bin/tsc" "$work/bin/node"
end
) > "$turns/$turn.out" 2>&1 &

as_the_last_version_left_it() {
  local before="$1" at="$2"
  sed -n 's/^zip //p' "$server/patches/.state" > "$server/patches/.pending-zips"
  sed -n 's/^number //p' "$server/patches/.state" > "$server/patches/.pending-numbers"
  [ "$before" = merge ] || rm "$server/patches/.pending-numbers"
  sleep 0.02
  if [ "$at" = rebuilt ]; then rm "$server/patches/.state"; else sed -i '2,$d' "$server/patches/.state"; fi
}
for at in merge stop rebuilt; do
take_turn
(
own
  with_tools
  if [ "$at" = rebuilt ]; then PATCHES_STOP_AFTER=rebuild run apply --yes > /dev/null; else PATCHES_STOP_AFTER=$at run apply --yes > /dev/null; fi
  as_the_last_version_left_it "$at" "$at"
  [ "$at" = merge ] || { sleep 0.02; touch "$jarvis_stop"; }
  output=$(run)
  check "a run of the version before this one, cut off ($at), is told as it is" "$unfinished_in" "$(head -n 1 <<< "$output")"
  [ "$at" = merge ] || check_has "with Jarvis known to be stopped by that run, from when he was ($at)" "Jarvis is stopped until then." "$output"
  output=$(run apply --yes)
  check "and finished, with Jarvis running again ($at)" "0|$both_in|one two three|running|done|42 43 42|pushed|apply ok 42 43" "$?|$(how_it_is)|$(logged)"
  check_has "knowing from its zip which patches change saved data ($at)" '"dataChanged":1' "$(cat "$server/api/data/patches/log.jsonl")"
end
) > "$turns/$turn.out" 2>&1 &
done
take_turn
(
own
with_tools
rm "$work/jarvis-running"
touch "$jarvis_stop"
sleep 0.02
PATCHES_STOP_AFTER=push run apply --yes > /dev/null
as_the_last_version_left_it push push
output=$(run apply --yes)
check "a Jarvis who was stopped before that run began is left stopped" "0|$both_in|one two three|stopped|done|42 43 42|pushed" "$?|$(how_it_is)"

with_tools
rm "$work/jarvis-running"
PATCHES_STOP_AFTER=push run apply --yes > /dev/null
touch "$work/jarvis-running"
output=$(run apply --yes)
check "a Jarvis who was off when the run began and has been started since is stopped for the rebuild, so a good batch isn't taken out" "0|$both_in|one two three|running|done|42 43 42|pushed|apply ok 42 43" "$?|$(how_it_is)|$(logged)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_tools
PATCHES_STOP_AFTER=push run apply --yes > /dev/null
sed -i 's/two/two by hand/' "$server/mcp/code.txt"
git -C "$server" commit -q -a -m "by hand"
output=$(REBUILD_FAILS=yes run apply --yes)
check "when git can't reverse the patches, since a commit of his changes the same lines, everything stays as it is" "1|$both_in|by hand|one two by hand three|running|.state tools.zip" "$?|$(how_it_is | cut -d'|' -f1-7)"
check_has "and it says what the next run would do" "Running this script's apply or undo again tries the rebuild again with them still in, without asking." "$output"
end
) > "$turns/$turn.out" 2>&1 &

with_script() {
  fresh
  sed -i "$1" "$server/host/patches.sh"
  git -C "$server" commit -q -a --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
  begin_batch script
  add_patch newer "the script is newer" "cp $here/patches.sh host/patches.sh" no host
  end_batch
  deliver script
  run apply --yes > /dev/null
  printf 'n\n' | run undo
}
take_turn
(
own
check_has "an undo that puts back a script too old to know about undos says first what it'll get wrong" "If that rebuild fails, it puts the patches back in. Otherwise it'll say patches called Revert are in and running, which means they're out." "$(with_script 's/read_job/read_it/g')"
output=$(with_script 's/^set -u$/set -u /')
check "and one that puts back a script that knows doesn't" "1|0" "$(grep -c '^This takes 42 to 42 back out' <<< "$output")|$(grep -c 'older one tells you wrong' <<< "$output")"

with_tools
PATCHES_STOP_AFTER=push run apply --yes > /dev/null
git -C "$server" revert --no-edit HEAD~2..HEAD > /dev/null
output=$(run apply --yes)
check "taken out by hand after being cut off, it's said and nothing is done" "1|0" "$?|$(grep -c hub-update "$work/calls")"
check_has "with what to do" "A run was stopped part way, and the repo isn't where it left it" "$output"

with_tools
PATCHES_STOP_AFTER=state run apply --yes > /dev/null
echo two >> "$server/mcp/code.txt"
output=$(run apply --yes)
check "cut off while the repo itself was moving, the files are left alone and it's said whose they may be" "1|one two" "$?|$(paste -sd' ' "$server/mcp/code.txt")"
check_has "with a way on that loses nothing" "To set them all aside, yours too, where git keeps them: git stash -u. Then run this again.
You have uncommitted changes, so nothing was done." "$output"
end
) > "$turns/$turn.out" 2>&1 &

background_run() {
  (cd "$server" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 exec setsid --wait env --default-signal=INT,HUP bash host/patches.sh "$@") > "$work/background.out" 2>&1 < /dev/null &
  background=$!
}
signal_once_there() {
  local group one
  for _ in $(seq 300); do [ -e "$2" ] && break; sleep 0.1; done
  group=$(pgrep -f '^bash host/patches.sh apply --yes$' | while read -r one; do [ "$(readlink "/proc/$one/cwd")" = "$server" ] && ps -o pgid= -p "$one" | tr -d ' '; done | head -n 1)
  kill "-$1" -- "-$group"
  if [ -n "${3:-}" ]; then
    for _ in $(seq 300); do [ -e "$3" ] && break; sleep 0.05; done
    kill "-$1" -- "-$group"
  fi
  wait "$background" 2> /dev/null
}
take_turn
(
own
with_tools
REBUILD_HANGS=yes background_run apply --yes
signal_once_there HUP "$work/rebuilding"
check "a connection lost during the rebuild leaves Jarvis stopped for now" "$both_in|stopped" "$(subjects)|$([ -e "$work/jarvis-running" ] && echo running || echo stopped)"
check_has "which list says" "Jarvis is stopped until then." "$(run list)"
output=$(run apply --yes)
check "and the next run finishes and starts him" "0|$both_in|one two three|running|done|42 43 42|pushed|apply ok 42 43" "$?|$(how_it_is)|$(logged)"

cat > "$work/bin/git" << 'FAKE'
#!/bin/bash
PATH="${PATH#*:}"
if [ "$1" = merge ]; then touch "$WORK/rebuilding"; sleep 1; fi
exec git "$@"
FAKE
chmod +x "$work/bin/git"
with_tools
background_run apply --yes
signal_once_there HUP "$work/rebuilding"
rm "$work/bin/git"
flock -w 30 "$server/patches/.lock" true
check "a connection lost while the repo is moving doesn't stop the move half way" "$both_in|one two three|" "$(subjects)|$(paste -sd' ' "$server/mcp/code.txt")|$(git -C "$server" status --porcelain)"
check "so list knows where it got to" "$unfinished_in" "$(run list | head -n 1)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_tools
REBUILD_HANGS=yes background_run apply --yes
signal_once_there INT "$work/rebuilding"
check "Ctrl+C during the rebuild takes the patches back out and leaves the old version running, with Jarvis" "$both_out|one|running|tools.zip||pushed|apply put back 42 43" "$(how_it_is)|$(logged)"
check_has "saying why" "You stopped it. So the patches are being taken back out, and the old version rebuilt." "$(cat "$work/background.out")"

cat > "$work/bin/git" << 'FAKE'
#!/bin/bash
PATH="${PATH#*:}"
if [ "$1" = merge-tree ] && [ ! -e "$WORK/reversing" ]; then touch "$WORK/reversing"; sleep 1; fi
exec git "$@"
FAKE
chmod +x "$work/bin/git"
with_tools
rm -f "$work/reversing"
REBUILD_HANGS=yes background_run apply --yes
signal_once_there INT "$work/rebuilding" "$work/reversing"
rm "$work/bin/git"
check "a second Ctrl+C while the patches are being reversed doesn't leave them in" "$both_out|one|running|tools.zip||pushed|apply put back 42 43" "$(how_it_is)|$(logged)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
cat > "$work/bin/docker" << 'FAKE'
#!/bin/bash
echo "docker $*" >> "$CALLS.docker"
if [ "$(cat "$WORK/docker-does")" = deaf ]; then trap '' INT HUP; else trap 'exit 130' INT HUP; fi
cat > /dev/null
touch "$WORK/testing"
for _ in $(seq 40); do sleep 0.1 & wait $!; done
printf 'ℹ tests 3\nℹ pass 3\nℹ fail 0\n'
FAKE
chmod +x "$work/bin/docker"
for how in heeds deaf; do
  fresh
  rm -f "$work/testing"
  echo "$how" > "$work/docker-does"
  sed -i 's#^git ls-files -z api .*#git ls-files -z api | docker run --rm -i made-up#' "$server/README.md"
  git -C "$server" commit -q -a --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
  begin_batch lights
  add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
  end_batch
  deliver lights
  background_run apply --yes
  if [ "$how" = heeds ]; then
    signal_once_there INT "$work/testing"
    check "Ctrl+C while the tests run stops there, and isn't taken for a test that failed" "130|41: the start|Stopped while the tests were running: nothing was changed." "$?|$(subjects)|$(tail -n 1 "$work/background.out")"
    check "leaving no copy behind" "lights.zip" "$(ls -A "$server/patches" | grep -v '^\.lock$')"
  else
    signal_once_there HUP "$work/testing"
    output=$(run list)
    check_has "a container left running by a lost connection doesn't hold up the next run" "Waiting: lights (1 patches, from a test chat). It fits as it is." "$output"
  fi
done
rm -f "$work/bin/docker" "$work/calls.docker"

fresh
begin_batch lights
add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
end_batch
deliver lights
sed -i "s#^git ls-files -z api .*#git ls-files -z api > /dev/null \&\& echo mine >> $server/jarvis/code.txt \&\& cat api/result.txt#" "$server/README.md"
git -C "$server" commit -q -a --amend --no-edit
git -C "$server" push -q --force origin main 2> /dev/null
output=$(run apply --yes)
check "a file he saves while the tests run stops the batch before it goes in, and stays as he left it" "1|41: the start||one mine" "$?|$(subjects)|$(cat "$work/calls")|$(paste -sd' ' "$server/jarvis/code.txt")"
check_has "naming the file" "These changed while this was going and aren't committed, so nothing was put in. They're as you left them:
  jarvis/code.txt" "$output"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
with_tools
output=$(SAVED_MEANWHILE="$server/jarvis/code.txt" run apply --yes)
check "one he saves once the patches are in stops the rebuild, takes nothing back out and leaves Jarvis running" "1|$both_in|one two three|running|.state tools.zip|42 43 42|pushed|one mine" "$?|$(how_it_is)|$(paste -sd' ' "$server/jarvis/code.txt")"
check_has "saying how to go on" "42 to 43 are in git, but what's running may still be what was there before that, or some of each. Commit them or put them back, then carry on from the rebuild: bash host/patches.sh apply" "$output"
output=$(run apply --yes)
check "with it still there the next run stops too" "1|1" "$?|$(grep -c hub-update "$work/calls")"
check_has "and says both things" "$unfinished_in" "$output"
check_has "the second being his change" "You have uncommitted changes, so nothing was done." "$output"
git -C "$server" commit -q -a -m "by hand"
output=$(run apply --yes)
check "once he's committed it, it carries on with his commit on top" "0|$both_in|by hand|one two three|running|done|42 43 42|pushed|apply ok 42 43" "$?|$(how_it_is)|$(logged)"
output=$(run undo --yes)
check "and undo takes out the batch and leaves his commit" "0|one mine|$both_in|by hand|Revert \"43: another tool\"|Revert \"42: a new tool\"" "$?|$(paste -sd' ' "$server/jarvis/code.txt")|$(subjects)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
mkdir -p "$server/api/data/patches"
printf 'zz\tpatch\t1/;1e touch %s/ran #\nlights.*\tpatch\t7\nolder\tpatch\t12\n' "$work" > "$server/api/data/patches/numbers.tsv"
begin_batch lights
add_patch dimmer "the lights dim" 'echo "by @@PATCH:dim""mer@@, after @@PATCH:old""er@@" >> api/code.txt'
end_batch
deliver lights
output=$(run apply --yes)
check "a line put among the numbers that isn't a name and a number is never used, since the hub's container can write there" "0|by 42, after 12|no" "$?|$(tail -n 1 "$server/api/code.txt")|$([ -e "$work/ran" ] && echo yes || echo no)"
printf '{"did":"apply","result":"odd \\u001b[31mwords"}\n' >> "$server/api/data/patches/log.jsonl"
check_has "nor is anything in the log obeyed by the terminal" "Stopped by odd [31mwords: 1." "$(run stats)"
printf '{"did":"apply","result":"ok","before":"%s","tip":"%s","first":900,"last":901,"dataChanged":0}\n' "$(git -C "$server" rev-parse HEAD~1)" "$(git -C "$server" rev-parse HEAD)" >> "$server/api/data/patches/log.jsonl"
check_has "and undo says the numbers git has, not the log's" "This takes 42 to 42 back out" "$(printf 'n\n' | run undo)"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch guard
add_patch guard "a guard goes in" 'echo guard >> api/code.txt'
end_batch
deliver guard
run apply --yes > /dev/null
guard_before=$(git -C "$server" rev-parse HEAD~1)
guard_tip=$(git -C "$server" rev-parse HEAD)
begin_batch later
add_patch later "something later" 'echo later >> jarvis/code.txt' no jarvis
add_patch last "the last thing" 'echo last >> jarvis/code.txt' no jarvis
end_batch
deliver later
run apply --yes > /dev/null
later_tip=$(git -C "$server" rev-parse HEAD)
later_mid=$(git -C "$server" rev-parse HEAD~1)
real_log=$(cat "$server/api/data/patches/log.jsonl")
both_batches="41: the start|42: a guard goes in|43: something later|44: the last thing"
not_gits="isn't what git says this script last put in: git has no note of the repo being moved on over just those commits, or a newer patch is still in on top. Something other than this script may have written that line, so nothing was done. Look with: git log --oneline -5 and git reflog -5"
printf '{"did":"apply","result":"ok","before":"%s","tip":"%s","first":43,"last":44,"dataChanged":0}\n' "$guard_before" "$guard_tip" >> "$server/api/data/patches/log.jsonl"
output=$(run undo --yes)
check "a line added to the log that names an older batch doesn't choose what undo takes out, since the hub's container can write there" "1|$both_batches|The last batch in api/data/patches/log.jsonl (42 to 42, ${guard_before:0:7} to ${guard_tip:0:7}) $not_gits" "$?|$(subjects)|$output"
printf '%s\n' "$real_log" > "$server/api/data/patches/log.jsonl"
printf '{"did":"apply","result":"ok","before":"%s","tip":"%s","first":42,"last":44,"dataChanged":0}\n' "$guard_before" "$later_tip" >> "$server/api/data/patches/log.jsonl"
output=$(run undo --yes)
check "nor does one that stretches the last batch back over the one before it" "1|$both_batches|The last batch in api/data/patches/log.jsonl (42 to 44, ${guard_before:0:7} to ${later_tip:0:7}) $not_gits" "$?|$(subjects)|$output"
printf '%s\n' "$real_log" > "$server/api/data/patches/log.jsonl"
printf '{"did":"apply","result":"ok","before":"%s","tip":"%s","first":44,"last":44,"dataChanged":0}\n' "$later_mid" "$later_tip" >> "$server/api/data/patches/log.jsonl"
output=$(run undo --yes)
check "nor one that cuts the last batch short" "1|$both_batches|The last batch in api/data/patches/log.jsonl (44 to 44, ${later_mid:0:7} to ${later_tip:0:7}) $not_gits" "$?|$(subjects)|$output"
check "at the question it's refused the same way, before anything is asked" "1|$both_batches" "$(printf 'y\n' | run undo > /dev/null; echo $?)|$(subjects)"
printf '%s\n' "$real_log" > "$server/api/data/patches/log.jsonl"
output=$(run undo --yes)
check "and with the log as this script left it, undo takes out the last batch and only that" "0|$both_batches|Revert \"44: the last thing\"|Revert \"43: something later\"|one guard" "$?|$(subjects)|$(paste -sd' ' "$server/api/code.txt")"
end
) > "$turns/$turn.out" 2>&1 &

take_turn
(
own
fresh
begin_batch many
add_patch rules "many notes and a hook" 'for one in $(seq 10 60); do echo x > ".claude/rules/r$one.md"; done; echo x > host/zz-tool.sh; echo "echo 1 passed, 0 failed" > host/zz-tool.test.sh; mkdir -p jarvis/.claude chores; echo "{}" > jarvis/.claude/settings.json; echo read > api/CLAUDE.md; echo read > docs/AGENTS.md; echo x > chores/a.job; echo x > api/.gitattributes; echo two >> api/code.txt' no "host jarvis"
end_batch
deliver many
output=$(run apply --yes | sed -n '/^These files run outside/,/^[^ T]/p')
check "every file that runs outside the containers or decides what runs is named before the question, however many and wherever they are" "51|host/zz-tool.sh jarvis/.claude/settings.json api/CLAUDE.md docs/AGENTS.md chores/a.job api/.gitattributes|no" "$(grep -c '^  \.claude/rules/r' <<< "$output")|$(for one in host/zz-tool.sh jarvis/.claude/settings.json api/CLAUDE.md docs/AGENTS.md chores/a.job api/.gitattributes; do grep -qx "  $one" <<< "$output" && echo "$one"; done | paste -sd' ')|$(grep -q -e api/code.txt -e zz-tool.test.sh <<< "$output" && echo yes || echo no)"
end
) > "$turns/$turn.out" 2>&1 &

kept_server() {
  fresh
  rm -f "$work/looked"
  cat > "$server/host/look.sh" << 'FAKE'
#!/bin/bash
echo "look.sh $*, $([ -e "/proc/$$/fd/9" ] && echo "with the lock" || echo "without the lock"), $(tail -n 1 patches/.last-run.txt | sed 's/ .* with/ with/')" >> "$WORK/looked"
[ -z "${LOOK_FAILS:-}" ]
FAKE
  begin_batch lights
  add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
  end_batch
  deliver lights
}
kept_words() {
  sed -e 1,2d "$server/patches/.last-run.txt" | head -n -2
}
take_turn
(
own
kept_server
run apply --yes > /dev/null
check "with Claude's page off, what a run prints isn't kept anywhere, and the page isn't told" "no|no" "$([ -e "$server/patches/.last-run.txt" ] && echo yes || echo no)|$([ -e "$work/looked" ] && echo yes || echo no)"
kept_server
mkdir "$server/look"
touch "$server/look/on"
output=$(run apply --yes)
check "with it on, a run goes in the same" "0|41: the start|42: the lights dim" "$?|$(subjects)"
check "what it printed is kept, word for word" "$output" "$(kept_words)"
check "with what it was, how it ended, and nobody else able to read it" "patches.sh apply, started|with exit 0.|600" "$(head -n 1 "$server/patches/.last-run.txt" | cut -d' ' -f1-3)|$(tail -n 1 "$server/patches/.last-run.txt" | grep -o 'with exit .*')|$(stat -c %a "$server/patches/.last-run.txt")"
check "then the page is told once, after the end is written and without the lock" "look.sh gather run, without the lock, Ended with exit 0." "$(cat "$work/looked")"
output=$(run undo --yes)
check "undo is kept in the same way, in place of the one before" "$output|patches.sh undo, started" "$(kept_words)|$(head -n 1 "$server/patches/.last-run.txt" | cut -d' ' -f1-3)"
check "with the one before it kept beside it" "patches.sh apply, started|600" "$(head -n 1 "$server/patches/.last-run-2.txt" | cut -d' ' -f1-3)|$(stat -c %a "$server/patches/.last-run-2.txt")"
check "a short report of each is kept beside it, for its owner alone, and pairs with it by its first line" "Worked. The patches are out and the version before them is running.|Worked. The patches are in and running.|600|same same" "$(sed -n 2p "$server/patches/.last-report.txt")|$(sed -n 2p "$server/patches/.last-report-2.txt")|$(stat -c %a "$server/patches/.last-report.txt")|$(for n in "" -2; do [ "$(head -n 1 "$server/patches/.last-report$n.txt")" = "$(head -n 1 "$server/patches/.last-run$n.txt")" ] && echo same; done | paste -sd' ')"
report=$(cat "$server/patches/.last-report-2.txt")
check_has "it says what went in" "Patches: 42, lights." "$report"
check_has "the tests" "  api: tests 3, none failed." "$report"
check_has "how long each part took" "How long each part took, slowest first:" "$report"
check_has "and what to do next" "Next: nothing. To take them out again: bash host/patches.sh undo" "$report"
for n in 3 4 5; do echo "made up $n" > "$server/patches/.last-run-$n.txt"; done
printf 'ℹ tests 3\nℹ pass 2\nℹ fail 1\n' > "$server/api/result.txt"
git -C "$server" commit -q -am "45: a test that fails"
git -C "$server" push -q 2> /dev/null
deliver lights
output=$(run apply --yes)
check "a run that fails still ends as it did, and that's kept too" "1|with exit 1.|$output" "$?|$(tail -n 1 "$server/patches/.last-run.txt" | grep -o 'with exit .*')|$(kept_words)"
report=$(cat "$server/patches/.last-report.txt")
check_has "its report says a test failed and that nothing changed" "Failed. A test failed, so nothing on the server changed." "$report"
check_has "and which" "What failed in api:" "$report"
check "five are kept, each moved back one, and the oldest goes" "undo apply 3 4|no" "$(for n in 2 3 4 5; do head -n 1 "$server/patches/.last-run-$n.txt" | sed 's/^patches.sh \([a-z]*\),.*/\1/; s/^made up //'; done | paste -sd' ')|$([ -e "$server/patches/.last-run-6.txt" ] && echo yes || echo no)"
before_words=$(cat "$server/patches/.last-run.txt")
(cd "$server" && exec 9> patches/.lock && flock -n 9 && HOME="$home" PATH="$work/bin:$PATH" CALLS="$work/calls" WORK="$work" PATCHES_MIN_DISK_MB=1 PATCHES_MIN_MEM_MB=1 bash host/patches.sh apply --yes 9>&- > /dev/null 2>&1)
check "one that's refused because another is going leaves what's kept alone" "$before_words" "$(cat "$server/patches/.last-run.txt")"
check "and nothing half-written is left" "" "$(ls -A "$server/patches" | grep '\.new$')"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
kept_server
mkdir "$server/look"
touch "$server/look/on"
output=$(LOOK_FAILS=yes run apply --yes)
check "if the page can't be told, the run says so and counts as it did" "0|Claude's page couldn't be given this run, so it still shows the one before." "$?|$(tail -n 1 <<< "$output")"
kept_server
mkdir "$server/look"
touch "$server/look/on"
output=$(PATCHES_TESTS=no on_a_terminal "Put these in" apply)
check "on a terminal the question is still asked, and Ctrl+C at it stops the run with nothing changed" "yes|41: the start" "$(grep -q 'Put these in, rebuild and restart what changed? \[y/N\]' <<< "$output" && echo yes)|$(subjects)"
check "and it's kept as cut off, never as a run that went well" "Cut off" "$(tail -n 1 "$server/patches/.last-run.txt" | cut -d' ' -f1-2)"
fresh_report() { sed -n 2p "$server/patches/.last-report.txt"; }
run undo --yes > /dev/null
check "an undo with nothing to take out is told as refused, and never sends anyone to apply" "Refused, so this run changed nothing on the server.|0" "$(fresh_report)|$(grep -c '^Next:.*patches.sh apply' "$server/patches/.last-report.txt")"
echo mine >> "$server/api/code.txt"
run apply --yes > /dev/null
check "so is one stopped by changes that aren't committed" "Refused, so this run changed nothing on the server." "$(fresh_report)"
git -C "$server" checkout -q api/code.txt
echo "building $(git -C "$server" rev-parse HEAD) 0000000000000000000000000000000000000000" > "$server/patches/.state"
run apply --yes > /dev/null
check "and one that finds a run it can't carry on from, whose report never says to carry on" "Refused, so this run changed nothing on the server. The run before it still hasn't finished.|0" "$(fresh_report)|$(grep -c '^Next: carry on' "$server/patches/.last-report.txt")"
rm "$server/patches/.state"
echo "not a zip" > "$server/patches/broken.zip"
PATCHES_TESTS=no run apply --yes > /dev/null
check "a zip it couldn't use is told in the report of a run that worked" "Worked. The patches are in and running.|1" "$(fresh_report)|$(grep -c "^  broken.zip isn't a batch this script can use" "$server/patches/.last-report.txt")"
kept_server
mkdir "$server/look"
touch "$server/look/on"
PATCHES_TESTS=no on_a_terminal "Put these in" apply > /dev/null
check "nor does its report say so" "Cut off before it had finished. Nothing on the server had changed." "$(sed -n 2p "$server/patches/.last-report.txt")"
kept_server
mkdir "$server/look"
touch "$server/look/on"
rm "$server/host/look.sh"
printf '#!/bin/bash\necho "docker $*" >> "$CALLS"\nexit "${DOCKER_EXIT:-0}"\n' > "$work/bin/docker"
chmod +x "$work/bin/docker"
output=$(PATCHES_TESTS=no run apply --yes)
check "if the page's own script went with what was taken out, the page is stopped and it says so" "The script for Claude's page went with those patches, so the page is off now.|docker rm -f look-tunnel look|no" "$(tail -n 1 <<< "$output")|$(grep '^docker rm' "$work/calls")|$([ -e "$server/look/on" ] && echo yes || echo no)"
touch "$server/look/on"
check_has "and if it can't be, how to stop it" "it may still be on the internet. Stop it with: docker rm -f look-tunnel look" "$(DOCKER_EXIT=1 run apply --yes)"
rm "$work/bin/docker"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
kept_server
mkdir "$server/look"
touch "$server/look/on" "$work/jarvis-running"
cp "$work/bin/home-hub-jarvis" "$work/whole-jarvis"
sed -i '2a for one in 7 8; do [ ! -e "/proc/$$/fd/$one" ] || echo "$1 $one" >> "$WORK/handed"; done' "$work/bin/home-hub-jarvis"
sed -i '2a for one in 7 8; do [ ! -e "/proc/$$/fd/$one" ] || echo "update $one" >> "$WORK/handed"; done' "$server/host/hub-update.sh"
git -C "$server" commit -qam "42: made up"
git -C "$server" push -q 2> /dev/null
begin_batch hall
add_patch hall "the hall" 'echo four >> jarvis/code.txt' no jarvis
end_batch
deliver hall
run apply --yes > /dev/null
check "Jarvis, who runs on after it, isn't handed the way to its window, nor is the rebuild" "yes|" "$([ -e "$work/jarvis-running" ] && echo yes)|$(cat "$work/handed" 2> /dev/null)"
mv "$work/whole-jarvis" "$work/bin/home-hub-jarvis"
output=""
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
kept_server
mkdir "$server/look"
touch "$server/look/on"
PATCHES_TESTS=no on_a_terminal "Put these in" apply > /dev/null
check "and what it had said by then is kept, the question too" "1" "$(grep -c 'Put these in, rebuild' "$server/patches/.last-run.txt")"
end
) > "$turns/$turn.out" 2>&1 &

cat > "$work/bin/docker" << 'FAKE'
#!/bin/bash
if [ "$1 $2" = "image inspect" ]; then [ ! -e "$WORK/no-image" ] && cat "$WORK/image"; exit; fi
tar -xOf - api/code.txt | tail -n 1 >> "$WORK/api-runs"
cat "$WORK/api-says"
FAKE
chmod +x "$work/bin/docker"
tested_twice() {
  fresh
  rm -f "$work/api-runs" "$work/no-image"
  tr '~' '\n' <<< "$all_pass" > "$work/api-says"
  echo "sha256:one" > "$work/image"
  sed -i "s#^git ls-files -z api .*#git ls-files -z api jarvis/whats-new.md | tar --null --no-recursion -T - -cf - | docker run --rm -i -u node --mount \"type=bind,source=\$PWD/api/node_modules,target=/deps/node_modules,readonly\" node:26-alpine sh -c 'npm test'#" "$server/README.md"
  echo 'node_modules/' >> "$server/.gitignore"
  mkdir -p "$server/api/node_modules/one"
  echo code > "$server/api/node_modules/one/index.js"
  git -C "$server" commit -q -a --amend --no-edit
  git -C "$server" push -q --force origin main 2> /dev/null
  begin_batch lights
  add_patch dimmer "the lights dim" 'echo two >> api/code.txt'
  end_batch
  deliver lights
  run apply <<< n > /dev/null
}
api_runs() { grep -c . "$work/api-runs"; }
take_turn
(
own
tested_twice
output=$(run apply <<< y)
check "after a no, the same batch goes in without running tests again that passed on the same files and packages" "0|1|41: the start|42: the lights dim" "$?|$(api_runs)|$(subjects)"
check_has "it says which it didn't run, and when they passed" "  api: 3 tests passed under a minute ago on exactly the same files and packages, so they aren't run again." "$output"
check_lacks "and doesn't count them as a step" "the API's tests" "$output"
tested_twice
begin_batch hall
add_patch hall "the hall" 'echo three >> api/new.txt'
end_batch
deliver hall
output=$(run apply <<< n)
check "a file added by another batch runs them again" "2" "$(api_runs)"
check_has "and they're a step like any other" "the API's tests" "$output"
tested_twice
begin_batch news
add_patch news "the news" 'echo "- news" >> jarvis/whats-new.md' no jarvis
end_batch
deliver news
run apply <<< n > /dev/null
check "so does one outside its folder that the tests are given" "2" "$(api_runs)"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
tested_twice
begin_batch elsewhere
add_patch elsewhere "elsewhere" 'echo two >> jarvis/code.txt' no jarvis
end_batch
deliver elsewhere
run apply <<< n > /dev/null
check "one they aren't given doesn't" "1" "$(api_runs)"
end
) > "$turns/$turn.out" 2>&1 &
again_after() {
  tested_twice
  (cd "$server" && eval "$1")
  run apply <<< n > /dev/null
  api_runs
}
take_turn
(
own
check "a package that's changed runs them again" "2" "$(again_after 'echo more >> api/node_modules/one/index.js')"
check "one that's changed to the same size too" "2" "$(again_after 'echo CODE > api/node_modules/one/index.js')"
check "and one that's gone" "2" "$(again_after 'rm -r api/node_modules/one')"
check "packages that aren't there at all run them again" "2" "$(again_after 'rm -r api/node_modules')"
check "a newer Node runs them again" "2" "$(again_after 'echo sha256:two > "$work/image"')"
check "one that can't be asked about does too" "2" "$(again_after 'touch "$work/no-image"')"
check "a pass from over a day ago runs them again" "2" "$(again_after 'awk "{ \$1 -= 86401; print }" patches/.passed > patches/p && mv patches/p patches/.passed')"
check "one from just under a day ago doesn't" "1" "$(again_after 'awk "{ \$1 -= 86000; print }" patches/.passed > patches/p && mv patches/p patches/.passed')"
check "one from the future, when the clock's been wrong, runs them again" "2" "$(again_after 'awk "{ \$1 += 9999; print }" patches/.passed > patches/p && mv patches/p patches/.passed')"
check "a kept line that makes no sense runs them again" "2" "$(again_after 'echo "a[0] api x 3" > patches/.passed')"
check "and one for other files" "2" "$(again_after 'sed -i "s/ api [0-9a-f]*/ api 0123/" patches/.passed')"
check "a changed patches.sh runs them again, since what counts as a pass may have changed" "2" "$(again_after 'echo >> host/patches.sh; git commit -qam "a new script"; git push -q 2> /dev/null')"
check "a changed test command does too" "2" "$(again_after 'sed -i "s/npm test/npm test again/" README.md; git commit -qam "a new command"; git push -q 2> /dev/null')"
tested_twice
printf '✖ the lights dim (2ms)\nℹ tests 3\nℹ pass 2\nℹ fail 1\n' > "$work/api-says"
rm "$server/patches/.passed"
run apply --yes > /dev/null
run apply --yes > /dev/null
check "a failure is never kept as a pass" "3|no|41: the start" "$(api_runs)|$([ -s "$server/patches/.passed" ] && echo yes || echo no)|$(subjects)"
end
) > "$turns/$turn.out" 2>&1 &
take_turn
(
own
tested_twice
rm "$server/patches/.passed"
printf 'ℹ tests 3\nℹ pass 2\nℹ fail 0\nℹ cancelled 1\n' > "$work/api-says"
run apply <<< n > /dev/null
check "nor are tests that were cut off, which Node doesn't count as failed" "2|no" "$(api_runs)|$([ -s "$server/patches/.passed" ] && echo yes || echo no)"
rm "$work/bin/docker"
output=$(run apply --sideways)
check "an option it doesn't know is a usage line" "2" "$?"
output=$(run nonsense)
check "anything else is a usage line" "2" "$?"
end
) > "$turns/$turn.out" 2>&1 &
for given in '--mount type=bind,src=/tmp,target=/more' '-v/tmp:/more' '-v /tmp:/more' '--volume=/tmp:/more' '--env-file /tmp/more' '--mount type=volume,target=/more'; do
take_turn
(
own
  check "tests given something the script can't look at are run again: $given" "2" "$(again_after "sed -i 's#run --rm -i#run --rm $given -i#' README.md; git commit -qam 'more given'; git push -q 2> /dev/null; run apply <<< n > /dev/null; sed -i 1d '$work/api-runs'")"
end
) > "$turns/$turn.out" 2>&1 &
done
wait
for ((one = 1; one <= turn; one++)); do
  cat "$turns/$one.out"
  if read -r well badly 2> /dev/null < "$turns/$one.count"; then
    passed=$((passed + well))
    failed=$((failed + badly))
  else
    failed=$((failed + 1))
    echo "FAIL: turn $one of the tests stopped before its end"
  fi
done
echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
