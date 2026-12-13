#!/bin/bash

set -u

here="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir -p "$work/host" "$work/bin"
cp "$here/deal-audit.sh" "$here/deal-audit.mjs" "$here/deal-report.sh" "$here/deal-report.mjs" "$work/host/"
chmod 755 "$work" "$work/host"
chmod 644 "$work/host/"*

cat > "$work/host/hub-get.sh" <<'FAKE'
#!/bin/bash
echo "$1" >> "$CALLS"
case "$1" in
  /deals/status) printf '%s' '{"lastRun":null,"callsToday":3,"callsPerDay":1000,"alertsToday":0,"alertsPerDay":60,"problems":[],"seen":"memory","ai":false}' ;;
  /deals/searches) printf '%s' "$SEARCHES" ;;
  "/deals/matches?most="*) [ -n "${FAIL_MATCHES:-}" ] && exit 0; printf '%s' "$MATCHES" ;;
  /deals/searches/*/hidden) [ -n "${FAIL_HIDDEN:-}" ] && exit 0; printf '{"id":"%s","examples":{"looks":["Made-up hidden title"]}}' "$(basename "$(dirname "$1")")" ;;
esac
echo
FAKE

real_docker=$(command -v docker || true)
if [ -n "$real_docker" ] && ! "$real_docker" info > /dev/null 2>&1; then real_docker=""; fi
if [ -n "$real_docker" ]; then echo "the containers run in real docker, with the scripts' own flags"; else echo "docker isn't reachable here, so the scripts run in plain node"; fi
cat > "$work/bin/docker" <<FAKE
#!/bin/bash
echo "docker \$*" >> "\$DOCKER_LOG"
[ -n "$real_docker" ] && exec "$real_docker" "\$@"
while [ "\$#" -gt 0 ] && [ "\${1%%@*}" != "node:26-alpine" ]; do shift; done
[ "\$#" -gt 0 ] || { echo "no node:26-alpine image in the docker command" >&2; exit 9; }
shift 2
script="\$1"
shift
exec node "$work/host/\$(basename "\$script")" "\$@"
FAKE
chmod +x "$work/bin/docker"

passed=0
failed=0
image=$(grep -oE 'node:26-alpine@sha256:[0-9a-f]{64}' "$here/deal-report.sh" | head -n 1)
check() {
  if [ "$2" = "$3" ]; then passed=$((passed + 1)); else failed=$((failed + 1)); echo "FAIL: $1 (wanted $2, got $3)"; fi
}
check_has() {
  case "$3" in *"$2"*) passed=$((passed + 1)) ;; *) failed=$((failed + 1)); echo "FAIL: $1 (no \"$2\" in: $3)" ;; esac
}
check_lacks() {
  case "$3" in *"$2"*) failed=$((failed + 1)); echo "FAIL: $1 (found \"$2\")" ;; *) passed=$((passed + 1)) ;; esac
}
run() {
  (cd "$work" && PATH="$work/bin:$PATH" CALLS="$work/calls" DOCKER_LOG="$work/docker" bash host/deal-audit.sh "$@" 2>&1)
}

export SEARCHES='[{"id":"ram-one","name":"RAM one","on":true,"matches":2,"hidden":{"looks":2}},{"id":"quiet","name":"Quiet","on":true,"matches":1,"hidden":{}},{"id":"off","name":"Off","on":false,"matches":0,"hidden":{"looks":1}}]'
export MATCHES='[{"id":"ram-one","listings":[{"id":"123","title":"Made-up cheap title","total":2500,"underGuide":75}]}]'

: > "$work/calls"
: > "$work/docker"
output=$(run)
check "it succeeds" "0" "$?"
check_has "it counts what the checks hid" "the title checks hid 2 listings in 1 of them" "$output"
check_has "with the hidden example" "Made-up hidden title" "$output"
check_has "and the far-under match" "75% under  ram-one  123" "$output"
calls=$(tr '\n' ' ' < "$work/calls")
check "it reads hidden examples only for the search with looks" "/deals/searches /deals/matches?most=50 /deals/searches/ram-one/hidden " "$calls"

hardened="run --rm -i --init --log-driver none --network none --cap-drop ALL --security-opt no-new-privileges --read-only -u node -v $work/host:/host:ro $image node /host/deal-audit.mjs"
check "both scripts run the same pinned node image" "$image" "$(grep -oE 'node:26-alpine@sha256:[0-9a-f]{64}' "$here/deal-audit.sh" | head -n 1)"
check "every container keeps no log, has no network and no extra rights" "2" "$(grep -c -F "docker $hardened" "$work/docker")"
check "and nothing else runs" "2" "$(wc -l < "$work/docker")"

export FAIL_HIDDEN=1
: > "$work/calls"
output=$(run)
check "a hidden read that fails doesn't stop the audit" "0" "$?"
check_has "the counts still show" "the title checks hid 2 listings in 1 of them" "$output"
check_lacks "and nothing says the replies weren't JSON" "weren't JSON" "$output"
unset FAIL_HIDDEN

output=$(run --no-titles)
check_lacks "--no-titles leaves titles out" "Made-up" "$output"

output=$(run --everything)
check "a wrong option stops it" "1" "$?"
check_has "with the usage line" "Usage: bash host/deal-audit.sh [--no-titles]" "$output"

export SEARCHES='{"error":"The deal watcher is switched off"}'
: > "$work/calls"
output=$(run)
check "the watcher being off stops it" "1" "$?"
check_has "saying so" "The deal watcher is switched off" "$output"

report() {
  (cd "$work" && PATH="$work/bin:$PATH" CALLS="$work/calls" DOCKER_LOG="$work/docker" bash host/deal-report.sh "$@" 2>&1)
}
export SEARCHES='[{"id":"ram-one","name":"RAM one","on":true,"everyMinutes":60,"matches":1,"total":5,"complete":true,"guidePrice":10000,"hidden":{"looks":2},"callsToday":1,"health":[]}]'
export MATCHES='[{"id":"ram-one","name":"RAM one","group":"ram","checkedAt":null,"count":1,"guidePrice":10000,"listings":[{"id":"123","title":"Made-up kit title","total":9000,"postage":0,"underGuide":10,"buying":["FIXED_PRICE"],"cautions":[]}]}]'
: > "$work/calls"
: > "$work/docker"
output=$(report 4)
check "the report succeeds" "0" "$?"
check_has "it shows the status" "eBay calls 3/1000" "$output"
check_has "the search" "ram-one | 1/5 | ok | 60m | £100.00" "$output"
check_has "and the match" "123 Made-up kit title" "$output"
check "it asks for 4 matches a search" "/deals/status /deals/searches /deals/matches?most=4 " "$(tr '\n' ' ' < "$work/calls")"
check "its container keeps no log, has no network and no extra rights" "1" "$(grep -c -F "docker run --rm -i --init --log-driver none --network none --cap-drop ALL --security-opt no-new-privileges --read-only -u node -v $work/host:/host:ro $image node /host/deal-report.mjs" "$work/docker")"
export FAIL_MATCHES=1
output=$(report)
check "a matches read that fails doesn't stop the report" "0" "$?"
check_has "it says so" "The API didn't answer" "$output"
unset FAIL_MATCHES
mkdir "$work/elsewhere"
: > "$work/docker"
output=$(cd "$work/elsewhere" && PATH="$work/bin:$PATH" CALLS="$work/calls" DOCKER_LOG="$work/docker" bash ../host/deal-report.sh 2>&1)
check "run from another folder, the report still works" "0" "$?"
check_has "and finds the match" "123 Made-up kit title" "$output"
check "it mounts the repo's host folder, not one beside where it was run" "1" "$(grep -c -F -- "-v $work/host:/host:ro" "$work/docker")"
output=$(cd "$work/elsewhere" && PATH="$work/bin:$PATH" CALLS="$work/calls" DOCKER_LOG="$work/docker" bash ../host/deal-audit.sh 2>&1)
check "and so does the audit" "0" "$?"
check "and nothing is made in the folder it was run from" "0" "$(find "$work/elsewhere" -mindepth 1 | wc -l)"
mkdir -p "$work/decoy/host"
output=$(cd "$work" && CDPATH="$work/decoy" PATH="$work/bin:$PATH" CALLS="$work/calls" DOCKER_LOG="$work/docker" bash host/deal-report.sh 2>&1)
check "a CDPATH set in the shell doesn't send it to another folder" "0" "$?"
check_lacks "nor print that folder's path" "$work/decoy" "$output"
output=$(report 51)
check "51 is refused" "1" "$?"
check_has "with the usage line" "Usage: bash host/deal-report.sh" "$output"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
