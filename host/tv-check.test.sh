#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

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

mkdir -p "$work/bin" "$work/repo/host" "$work/elsewhere"
cp "$here/tv-check.sh" "$work/repo/host/tv-check.sh"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
printf '%s|' "$PWD" "$@" >> "$DOCKER_LOG"
echo >> "$DOCKER_LOG"
case "$*" in
  *" true") exit "${API_UP:-0}" ;;
  *"test -f"*) exit "${API_NEW:-0}" ;;
  *tv-check.js*) echo "the check's own words"; exit "${CHECK_SAYS:-0}" ;;
esac
FAKE
chmod +x "$work/bin/docker"

run() {
  rm -f "$work/docker.log"
  (cd "$work/elsewhere" && PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" bash "$work/repo/host/tv-check.sh" "$@" 2>&1)
}

output=$(run)
check "a TV that's well ends with done" "0" "$?"
check "and prints the check's own words" "the check's own words Done." "$(paste -sd ' ' <<< "$output")"
check "the check runs inside the hub's own container, from the repo, wherever it's typed" "$work/repo|compose|exec|-T|api|node|dist/tv-check.js|" "$(tail -n 1 "$work/docker.log")"

output=$(run "front room")
check "a TV's name goes through whole" "$work/repo|compose|exec|-T|api|node|dist/tv-check.js|front room|" "$(tail -n 1 "$work/docker.log")"
output=$(run front room)
check "with or without quotes" "$work/repo|compose|exec|-T|api|node|dist/tv-check.js|front|room|" "$(tail -n 1 "$work/docker.log")"

output=$(CHECK_SAYS=1 run)
check "a check that stops part way is a failure" "1" "$?"
check_has "that says what to do with it" "Paste all of this into a chat" "$output"

output=$(API_UP=1 run)
check "with the hub down it's a failure" "1" "$?"
check_has "that says how to start it" "docker compose up -d --wait api, then run this again" "$output"
check "and nothing is asked of the TV" "0" "$(grep -c tv-check.js "$work/docker.log")"

output=$(API_NEW=1 run)
check "with an older image it's a failure" "1" "$?"
check_has "that says how to rebuild it" "docker compose up --build --wait api, then run this again" "$output"

check_has "it says how it's used" "Usage: bash host/tv-check.sh" "$(run --help)"
check "without asking docker anything" "no" "$([ -e "$work/docker.log" ] && echo yes || echo no)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
