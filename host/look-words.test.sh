#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "${work:?}"' EXIT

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

words() {
  python3 -I "$here/look-words.py" "$@"
}

run="$work/run.txt"
failures="$work/failures"
mkdir "$failures"
cat > "$run" << 'RUN'
patches.sh apply, started 2026-12-31T10:00:00Z

#7 [build 3/5] RUN npm ci
#7 12.1 added 40 packages
#7 13.0 ERROR: process "/bin/sh -c npm ci" did not complete
npm notice new version
  api: passed, 1200 tests
  hub: passed, 900 tests, that's being run once more
  hub: passed, 900 tests
Step 3 of 6: building the hub, usually 2 min
src/a.ts(1,2): error TS2345: made up
The rebuild failed, or the hub didn't come back. So the patches are being taken out.
Everything's back.
RUN
facts() {
  printf '%s\t%s\n' did apply exit 0 finished yes how in resumed no began 1767175200 ended 1767178680 waited 0 before aaa after bbb first 1229 last 1262 data 0
  printf 'step\thub\t1260\thub tests\nstep\tapi\t300\tapi tests\nin\tone\nin\ttwo\n'
}
report() {
  { facts; [ $# -eq 0 ] || printf '%s\t%s\n' "$@"; } | words report "$run" "$failures"
}

check "Docker's and npm's own progress goes and its errors stay, with how many lines went" "0|1|1" "$(words plain "$run" | grep -cE 'added 40|npm notice')|$(words plain "$run" | grep -c 'did not complete')|$(words plain "$run" | grep -c '^(3 lines of')"
output=$(report)
check "a run that worked opens with that" "Worked. The patches are in and running." "$(head -n 1 <<< "$output")"
check_has "says how long it took" "took 58 min" "$output"
check_has "what went in" "Patches: 1229 to 1262, one, two." "$output"
check_has "that nothing was left out" "Left out: nothing." "$output"
check "how each set of tests went, once each" "  api: passed, 1200 tests|  hub: passed, 900 tests" "$(grep -E '^  (api|hub): ' <<< "$output" | paste -sd'|')"
check "the slowest part first" "  21 min, hub tests|  5 min, api tests" "$(grep ' tests$' <<< "$output" | grep min | paste -sd'|')"
output=$(report how "put back" exit 1)
check_has "one that was put back says so" "Failed, and put itself right." "$output"
check_has "where it stopped" "Where it stopped: Step 3 of 6: building the hub." "$output"
check_has "and the error itself" "src/a.ts(1,2): error TS2345: made up" "$output"
check "and doesn't take what came after for the error" "0" "$(grep -c "Everything's back" <<< "$output")"
check "every way a run can end has its headline and what to do next" "" "$(python3 -I -c 'import re, sys
code = open(sys.argv[1]).read()
words = open(sys.argv[2]).read()
heads, nexts = (set(re.findall(r"^    \"([a-z ]+)\": ", re.search(name + r" = \{\n(.*?)\n\}", words, re.S).group(1), re.M)) for name in ("headlines", "nexts"))
used = {quoted or bare for quoted, bare in re.findall(r"\boutcome=(?:\"([a-z ]+)\"|([a-z]+)\b)", code)}
print(*sorted((used ^ heads) | (used ^ nexts)), end="")' "$here/patches.sh" "$here/look-words.py")"
output=$(report finished no)
check_has "one cut off after the code changed never says it worked" "Cut off before it had finished. The code had already changed" "$output"
check "nor does one that ended some other way" "Ended with exit 3.|0" "$(report how "odd" exit 3 | head -n 1)|$(report how "odd" exit 3 | grep -c Worked)"
output=$(report did undo how refused finished no exit 1 after aaa)
check "one that was refused says so, gives why, and never says to apply" "Refused, so this run changed nothing on the server.|0|1" "$(head -n 1 <<< "$output")|$(grep -c 'patches.sh apply$' <<< "$output")|$(grep -c '^The last thing it said' <<< "$output")"
check_has "refused after the code had changed, it's never called unchanged" "The code had already changed" "$(report how refused finished no)"
check_has "an undo cut off before anything changed says to run undo again" "run it again: bash host/patches.sh undo" "$(report did undo how "" finished no after aaa)"
check_has "a push that didn't work is told" "The push to GitHub didn't work" "$(report pushed no)"
output=$(report how half exit 1)
check_has "when the way back fails too, how it ended is there as well as the first error" "How it ended after that:
  The rebuild failed, or the hub didn't come back." "$output"
check "a run carried on from before doesn't claim nothing was left out" "0" "$(report resumed yes | grep -c 'Left out')"
long=$(printf 'x%.0s' $(seq 700))
check_has "a long line isn't cut here, where half a secret could be left before it's checked" "$long" "$(report left "$long")"
check_has "what was left out is there with why" "  porch: clashes with one" "$(report left "porch: clashes with one")"
printf 'lots of passes\n✖ failing tests:\n\ntest at a.test.ts:3\n✖ the lights dim\n  Expected 1, got 2\n' > "$failures/api.txt"
output=$(report how tests exit 1)
check_has "a failed test is there with what it said" "What failed in api:
  test at a.test.ts:3
  ✖ the lights dim
    Expected 1, got 2" "$output"
check "without the tests that passed" "0" "$(grep -c 'lots of passes' <<< "$output")"

kept="$work/kept"
mkdir "$kept"
now=1767178800
app() {
  printf '"%s":{"id":"%s","restarts":%s,"started":"%s","state":"%s","exit":%s,"oom":%s}' "$@"
}
remember() {
  printf '{"at":%s,"sample":["%s",%s,0,20000,"0.5"],"errors":{%s},"boot":%s,"apps":%s}' "$@" | words remember "$kept"
}
old=2025-12-01T10:00:00Z
remember $((now - 10800)) 60 900 '"api":2,"hub":0' 1767000000 "{$(app api a1 0 $old running 0 false),$(app kuma b1 0 $old running 0 false),$(app gone c1 0 $old running 0 false)}"
check "the first look tells of nothing, since there's nothing to compare" "0" "$(wc -l < "$kept/events.tsv")"
remember $((now - 300)) 82 400 '"api":5' 1767000000 "{$(app api a1 2 2025-12-31T10:50:00Z running 0 false),$(app kuma b1 0 $old exited 137 true),$(app new d1 0 2025-12-31T10:54:00Z running 0 false)}"
output=$(words history "$kept" "$now" 24 1)
check_has "Docker starting one again is told, with the time it started" "  2025-12-31 10:50, api stopped and was started again by Docker, 2 times" "$output"
check_has "one that stopped is told, with why" "kuma stopped, exit 137, out of memory" "$output"
check_has "so is one that's gone" "gone was taken away" "$output"
check_has "and one that's new" "new is new here" "$output"
check_has "each hour has its hottest, its least memory and its error lines" "2025-12-31 10:00 | 82 | 400 | 0 | 20000 | 0.5 | api 5" "$output"
check_has "an hour with nothing measured says so" "2025-12-31 09:00 | nothing was measured" "$output"
check "hours before anything was kept aren't made up" "0" "$(grep -c '2025-12-31 03:00' <<< "$output")"
remember $((now - 200)) 60 900 '' 1767178500 null
check_has "the server starting up is told" "the server started up" "$(words history "$kept" "$now" 24 1)"
check "and when Docker couldn't be asked nothing else is" "$(($(wc -l < "$kept/events.tsv")))" "5"
remember $((now + 9 * 86400)) 60 900 '' 1767178500 null
check "after 8 days it's let go" "1|0" "$(wc -l < "$kept/samples.tsv")|$(wc -l < "$kept/events.tsv")"

{ echo "2025-12-29T09:00:00.1Z error: no reply after 12 ms"; echo "2025-12-29T09:00:00.2Z   at old (a.ts:1)"; } | words keep-lines "$kept" api
{ echo "2025-12-31T09:00:00.1Z error: no reply after 340 ms"; echo "2025-12-31T09:00:00.2Z   at send (a.ts:1)"; echo "2025-12-31T10:00:00Z error: another"; echo "no time error"; } | words keep-lines "$kept" api
output=$(words errors "$kept" api "$now")
check_has "the same error is put together, with when it first and last came and how many each day" "2 times, first 2025-12-29 09:00, last 2025-12-31 09:00 (12-29: 1, 12-31: 1)
error: no reply after 340 ms
  at send (a.ts:1)" "$output"
check "newest first" "Once, 2025-12-31 10:00" "$(sed -n 3p <<< "$output")"
check "and none older than 7 days" "" "$(words errors "$kept" api $((now + 8 * 86400)))"

for n in $(seq 1100); do echo "2025-12-31T10:30:00Z error: flood $n"; done | words keep-lines "$kept" api
output=$(words errors "$kept" api "$now")
check "a flood of one error takes one place, never pushes out when another began, and says it may be short" "1100 times|1|1" "$(grep -o '1100 times' <<< "$output")|$(grep -c 'first 2025-12-29 09:00' <<< "$output")|$(grep -c 'the counts are at least these' <<< "$output")"

check "with nothing measured it still gives what's free" "2" "$(words space none none 8000000000 2000000000 250000000000 20000000000 | grep -c "couldn't be measured")"
check "a gadget of a kind it doesn't know, or that isn't one, is left out" "No gadgets have joined the hub." "$(echo '{"gadgets":[{"id":"a1","kind":"made up"},{"id":"../x","kind":"pad"}]}' | words gadgets "$kept" "$now")"
echo '{"gadgets":[{"id":"a1","kind":"robot","heardAt":"2025-12-31T10:00:00Z"}]}' | words gadgets "$kept" "$now" > /dev/null
check_has "when a gadget was last heard is remembered after the hub has forgotten" "Robot: off, last heard 2025-12-31 10:00 UTC (1 h 0 min before this)" "$(echo '{"gadgets":[{"id":"a1","kind":"robot","heardAt":null}]}' | words gadgets "$kept" "$now")"

answers() {
  printf '{"since":"%s","steps":[50,100,250,500,1000,2000,5000,10000,30000],"routes":{"GET /models/:id":{"steps":[0,0,0,0,0,%s,0,0,0,0],"most":1800},"GET /wall/look/server":{"steps":[%s,0,0,0,0,0,0,0,0,0],"most":12},"GET /wall/jarvis":{"steps":[0,0,0,0,0,0,0,0,9,0],"most":25000},"GET /bad <script>":{"steps":[9,0,0,0,0,0,0,0,0,0],"most":1}}}' "$1" "$2" "$2"
}
checked='{"at":"2025-12-30T20:00:00.000Z","end":"done","phone":null,"presses":[],"walls":[{"wide":1920,"tall":1080,"fps":58,"longestMs":90,"pages":[{"page":"home","openMs":120,"fps":60,"longestMs":20},{"page":"sky","openMs":2400,"fps":31,"longestMs":400}],"since":{"minutes":90,"stalls":2,"worstMs":700,"page":"sky"}}]}'
for given in one:5 one:7 two:2; do output=$(echo "{\"runs\":[$checked],\"answers\":$(answers "${given%:*}" "${given#*:}")}" | words speed "$kept" "$now"); done
check "the hub's answers are there slowest first, added up over the hub starting again and never counted twice" "  GET /models/:id: usually within 2 s, 9 in 10 within 2 s, slowest 1.8 s, asked 9 times|  GET /wall/look/server: usually within 50 ms, 9 in 10 within 50 ms, slowest 12 ms, asked 9 times" "$(grep '^  GET' <<< "$output" | paste -sd'|')"
check_has "one that waits for news isn't called slow" "so not slow: GET /wall/jarvis." "$output"
check "the wall's pages are there slowest first" "sky home" "$(grep -oE '^    [a-z]+' <<< "$output" | tr -d ' ' | paste -sd' ')"
check_has "with none run it says where the speed check is" "no speed check has been run" "$(echo '{"runs":[]}' | words speed "$kept" "$now")"
check_has "and if the hub didn't answer, that" "couldn't be read" "$(words speed "$kept" "$now" < /dev/null)"
check_has "and what it kept is still told" "asked 9 times" "$(words speed "$kept" "$now" < /dev/null)"

jpeg() {
  echo '{"page":"home"}'
  printf '\xff\xd8\xff\xe0picture\xff\xd9' | base64 -w0
}
mkdir "$work/shown"
check "the wall's picture is kept, with the page it shows" "The wall, showing: home.|picture" "$(jpeg | words picture "$work/shown")|$(grep -ao picture "$work/shown/picture.jpg")"
for given in '{"why":"camera"}|a camera' '{"why":["odd"]}|the hub gave no answer' '|the hub gave no answer' '{"page":"home"}|the screen couldn'"'"'t make one'; do
  jpeg | words picture "$work/shown" > /dev/null
  check "with none the last one goes, and it says why" "No picture now: ${given#*|}|gone" "$(echo "${given%|*}" | words picture "$work/shown" | sed -E 's/(a camera).*/\1/; s/\.$//')|$([ -e "$work/shown/picture.jpg" ] || echo gone)"
done

cat > "$work/faults.json" << 'FAULTS'
{"faults":[{"id":"0123abcd","at":"2025-12-31T18:30:05.000Z","from":"room","words":"the map's\nstuck","phone":{"page":"house","view":"map"},"wall":{"page":"map","tab":null},"patch":{"number":1228,"at":"2025-12-30T12:00:00Z"},
"turns":[{"at":"2025-12-31T18:30:00Z","where":"room","asked":"what's in my mail","said":null,"missing":"outside"},{"at":"2025-12-31T18:29:00Z","where":"phone","asked":"show me the map","said":"Here it is.","missing":null}],
"events":[{"at":"2025-12-31T18:20:00Z","title":"The map opened"}],"failed":[{"at":"2025-12-31T18:29:59Z","method":"GET","route":"/devices/:id","status":502,"ms":5010}],
"pageErrors":[{"at":"2025-12-31T18:29:58Z","what":"x is not a function","where":"house-map.js:10"}],"picture":"talk"},
{"id":"nothex00","at":"2025-12-31T18:30:05Z"},{"id":"0123abce","at":"never"},{"id":"0123abcf","at":"2025-12-31T18:00:00Z","picture":"yes","turns":"odd","events":[3]},null]}
FAULTS
check "the fault reports are listed by id, time and whether there's a picture, without the odd ones" "told|0123abcd 1767205805 no|0123abcf 1767204000 yes" "$(words fault-list < "$work/faults.json" | paste -sd'|')"
check "off, guest, locked and no answer are told apart" "off guest locked silent silent silent" "$(for one in '{"why":"off"}' '{"why":"guest"}' '{"why":"locked"}' '{}' '' '[1]'; do words fault-list <<< "$one"; done | paste -sd' ')"
output=$(words fault-words 0123abcd < "$work/faults.json")
check "one starts with when, how and the words, on one line" "2025-12-31 18:30:05 UTC, said in the room: the map's stuck" "$(head -n 1 <<< "$output")"
for given in "The wall was showing: map." "The phone was showing: house, map." "The newest patch then: 1228, put in 2025-12-30 12:00." "none, as it showed what's being said to Jarvis" "in the room. Asked: what's in my mail" "    Jarvis: left out, as it held words from outside" "18:20:00: The map opened" "GET /devices/:id answered 502 after 5010 ms" "x is not a function (house-map.js:10)"; do
  check_has "a fault report tells: $given" "$given" "$output"
done
check "what was asked is oldest first" "show what" "$(grep -oE 'Asked: [a-z]+' <<< "$output" | cut -d' ' -f2 | paste -sd' ')"
output=$(words fault-words 0123abcf < "$work/faults.json")
check_has "one with hardly anything in it still reads" "no words with it" "$output"
check_has "and says what isn't known" "The wall was showing: not known." "$output"
check "an id that isn't there gives nothing" "1|" "$(out=$(words fault-words ffffffff < "$work/faults.json"); echo "$?|$out")"
printf '\xff\xd8\xffx\xff\xd9' | base64 | words fault-picture "$work/shown" 0123abcd
check "a fault's picture is kept under its id" "6" "$(stat -c %s "$work/shown/fault-0123abcd.jpg")"
check "anything but a JPEG, or an id that isn't one, is refused" "1 1|1" "$(echo aGVsbG8= | words fault-picture "$work/shown" ffffffff; a=$?; printf '\xff\xd8\xffx\xff\xd9' | base64 | words fault-picture "$work/shown" ../x; echo "$a $?|$(ls "$work/shown" | grep -c fault)")"

past="$work/past"
mkdir "$past" "$work/runs"
hours_ago() { echo $((now - $1 * 3600)); }
for h in 100 50 5 1; do printf '%s\t50\t%s\t10\t%s\t0.5\n' "$(hours_ago "$h")" "$((3000 - h))" "$((20480 + h * 100))"; done > "$past/samples.tsv"
printf '%s\tradarr\tstopped, exit 137, out of memory\n%s\tsonarr\tstopped, exit 1\n%s\tapi\twas started again\n' "$(hours_ago 30)" "$(hours_ago 2)" "$(hours_ago 2)" > "$past/events.tsv"
echo '{"apps":{"api":{"state":"running"},"sonarr":{"state":"exited"}}}' > "$past/seen.json"
echo "{\"kinds\":{\"a\":{\"count\":4,\"first\":$(hours_ago 3),\"last\":$(hours_ago 1),\"days\":{\"$(date -u -d "@$now" +%F)\":4}},\"b\":{\"count\":9,\"first\":$(hours_ago 90),\"last\":$(hours_ago 1),\"days\":{}}},\"short\":0}" > "$past/kinds-api.json"
for when in 60:1000000000 2:4000000000; do
  printf '{"at":"%s","folders":[{"id":"films","bytes":%s,"whole":true}],"missed":[]}' "$(date -u -d "@$(hours_ago "${when%:*}")" +%Y-%m-%dT%H:%M:%SZ)" "${when#*:}" > "$work/disk.json"
  words keep-space "$past" "$work/disk.json"
  words keep-space "$past" "$work/disk.json"
done
check "each measure of the disk is kept once" "2" "$(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))))' "$past/space-days.json")"
echo "Worked." > "$work/runs/last-report.txt"
touch -d "@$(hours_ago 4)" "$work/runs/last-report.txt"
commits=$(printf '%s\t12: Newer\n%s\t11: Older\n' "$(hours_ago 4)" "$(hours_ago 40)")
output=$(words changes "$past" "$work/runs" "$(hours_ago 6)" "$now" "Last backup: worked (just now)." <<< "$commits")
since=$(sed -n '/^Since this was last asked/,/^Over the last 7 days/p' <<< "$output")
week=$(sed -n '/^Over the last 7 days/,$p' <<< "$output")
check "what went in since it was last asked is there, and only that" "a patch run: Worked.|1 change to the code|12: Newer" "$(grep -oE 'a patch run: .*|[0-9]+ changes? to the code|1[12]: .*' <<< "$since" | paste -sd'|')"
check "and the week has the rest" "11: Older" "$(grep -oE '11: .*' <<< "$week")"
check "what broke since is there: a stop, what's still down and a new kind of error, not one from before or a plain restart" "sonarr stopped, exit 1|api: 1 kind of error line not seen before in what's kept, 4 lines" "$(sed -n '/^Broke/,/^Filling/p' <<< "$since" | sed '1d;$d; s/^  //; s/^[0-9: -]*, //' | paste -sd'|')"
check "an error kind only counts as new once there's a day behind it to compare with" "1 kind" "$(words changes "$past" "$work/runs" "$(hours_ago 99)" "$now" "" < /dev/null | sed -n '/^Since/,/^Over/p' | grep -oE '[0-9]+ kinds?')"
check_has "how fast the disk is filling is worked out from what was measured" "GB less than then" "$week"
check_has "with what grew" "Films: 2.8 GB more" "$week"
check_has "a backup that failed is in what broke" "Last backup: didn't work" "$(words changes "$past" "$work/runs" 0 "$now" "Last backup: didn't work (now): no room." < /dev/null)"
check_has "a container that's down is told apart from what broke, as it may be on purpose" "Not running now, on purpose or not: sonarr." "$(head -n 2 <<< "$output")"
check_has "asked again straight away, it's too soon to tell what's filling up" "too soon after that to tell" "$(words changes "$past" "$work/runs" "$((now - 60))" "$now" "" < /dev/null)"
check "never asked before, it's only the week" "0" "$(words changes "$past" "$work/runs" 0 "$now" "" < /dev/null | grep -c 'Since this')"
mkdir "$work/none"
check "with nothing to tell it says nothing, not that all is well" "nothing|nothing|not known yet, it hasn't been measured for long enough" "$(words changes "$work/none" "$work/none" 0 "$now" "" < /dev/null | grep '^  ' | sed 's/^  //' | paste -sd'|')"

note() {
  printf '%s' "$1" > "$work/note.json"
  words note "$work/note.json"
  echo "$?"
}
check "a note comes out whole and timed" '{"title": "A", "text": "bé", "timed": true}|0' "$(LC_ALL=C note '{"title":"A","text":"bé"}' | paste -sd'|')"
check "a note as long as it may be stays under what the hub takes in" "yes" "$(note "{\"title\":\"A\",\"text\":\"$(printf 'é%.0s' $(seq 22500))\"}" | [ "$(wc -c)" -lt 131072 ] && echo yes)"
check "one that's broken, empty, too long or has no title isn't a note" "1 1 1 1" "$(for one in '{' '{"title":"A","text":" "}' "{\"title\":\"A\",\"text\":\"$(head -c 45001 /dev/zero | tr '\0' x)\"}" '{"title":"","text":"b"}'; do note "$one"; done | paste -sd' ')"
check "its words are taken from what was read, never from the file again" "A note|A|b" "$(echo '{"title":"A","text":"b","timed":true}' | words note-words | paste -sd'|')"
ln -s "$work/note.json" "$work/link.json"
check "a link is never followed" "1" "$(words note "$work/link.json" > /dev/null 2>&1; echo $?)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
