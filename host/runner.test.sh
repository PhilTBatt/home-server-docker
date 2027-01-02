#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/runner.sh"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "$PWD :: $*" >> "$DOCKER_LOG"
if [[ " $* " == *" -i "* ]]; then
  n=$(find "$(dirname "$DOCKER_LOG")" -maxdepth 1 -name 'stdin.*' | wc -l)
  cat > "$(dirname "$DOCKER_LOG")/stdin.$n"
fi
if [ -n "${DOCKER_LINES:-}" ]; then for i in $(seq 1 "$DOCKER_LINES"); do printf '\033[1mline %s of the output\033[0m\n' "$i"; done; fi
if [ -n "${DOCKER_SLEEP:-}" ]; then sleep "$DOCKER_SLEEP"; fi
if [ -n "${DOCKER_FAIL:-}" ] && [[ "$*" == *"$DOCKER_FAIL"* ]]; then echo "it failed"; exit 3; fi
echo "fake docker ran"
exit 0
FAKE
chmod +x "$work/bin/docker"
cat > "$work/bin/tmux" <<'FAKE'
#!/bin/bash
echo "$PWD :: tmux $*" >> "$TMUX_LOG"
[ "$1" = -L ] && shift 2
if [ "$1" = new-session ] && [ -e "/proc/$$/fd/9" ]; then echo "the runner's lock is open in tmux" >> "$TMUX_LOG.lock"; fi
if [ "$1" = has-session ]; then [ -n "${TMUX_HAS:-}" ]; exit $?; fi
exit 0
FAKE
chmod +x "$work/bin/tmux"
mkdir -p "$work/home/.local/bin" "$work/home/docker-copy" "$work/home/brain-copy"
printf '#!/bin/bash\n' > "$work/home/.local/bin/claude"
chmod +x "$work/home/.local/bin/claude"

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

fresh() {
  rm -rf "$work/hub" "$work/docker.log" "$work/tmux.log" "$work/tmux.log.lock" "$work"/stdin.*
  mkdir -p "$work/hub/chores/requests" "$work/hub/chores/results" "$work/hub/host" "$work/hub/api"
  printf 'CHORES=on\nSESSIONS=on\n' > "$work/hub/api/.env"
  touch "$work/docker.log" "$work/tmux.log"
}

ask() {
  printf '%s\n' "$2" > "$work/hub/chores/requests/$1.job"
}

run() {
  (umask 022 && cd "$work" && PATH="$work/bin:${RUN_PATH:-$PATH}" HOME="${RUN_HOME:-$work/home}" HOME_HUB_DIR="$work/hub" DOCKER_LOG="$work/docker.log" TMUX_LOG="$work/tmux.log" bash "${RUNNER:-$script}" 2>&1)
}

result() {
  cat "$work/hub/chores/results/$1.json" 2>/dev/null
}

id1=0123456789abcdef
id2=fedcba9876543210

fresh
rm -rf "$work/hub/chores"
output=$(run)
check "with no chores folders it does nothing and says why" "1" "$?"
check_has "naming the folder" "chores/requests" "$output"

fresh
ask "$id1" rebuild-api
output=$(run)
check "rebuild-api rebuilds and restarts the API from the hub's folder, waiting for its health check, and nothing else" "$work/hub :: compose --ansi never up -d --build --wait api" "$(cat "$work/docker.log")"
check "the request is gone once it's read" "" "$(ls "$work/hub/chores/requests")"
check_has "the result says it's done, with its exit code" "\"id\":\"$id1\",\"job\":\"rebuild-api\",\"state\":\"done\",\"exit\":0,\"timedOut\":false,\"seconds\":" "$(result "$id1")"
check_has "and its time limit" "\"limitSeconds\":900}" "$(result "$id1")"
check "the output is kept beside it" "fake docker ran" "$(cat "$work/hub/chores/results/$id1.out")"
check "both are readable by their owner only" "600 600" "$(stat -c %a "$work/hub/chores/results/$id1.json" "$work/hub/chores/results/$id1.out" | tr '\n' ' ' | sed 's/ $//')"
check_has "the log says what ran and how it ended, in numbers" "request $id1: rebuild-api ended with exit 0 after" "$output"
check_has "and how many it handled" "handled 1 request(s)" "$output"

fresh
ask "$id1" rebuild-api
printf 'old\n' > "$work/hub/chores/results/.$id1.out.tmp"
chmod 644 "$work/hub/chores/results/.$id1.out.tmp"
run > /dev/null
check "half-written output a killed run left readable by everyone doesn't pass its mode on" "600" "$(stat -c %a "$work/hub/chores/results/$id1.out")"

fresh
ask "$id1" not-a-job
printf 'old\n' > "$work/hub/chores/results/.$id1.json.tmp"
chmod 644 "$work/hub/chores/results/.$id1.json.tmp"
run > /dev/null
check_has "nor does a half-written result, even when the result is written only once" '"state":"refused"' "$(result "$id1")"
check "so it's owner-only" "600" "$(stat -c %a "$work/hub/chores/results/$id1.json")"

packages() {
  local package
  git -C "$work/hub" init -q
  printf '.env\n*/.env\nnode_modules/\ndist/\ndata/\n' > "$work/hub/.gitignore"
  for package in api mcp jarvis ears; do
    mkdir -p "$work/hub/$package/src" "$work/hub/$package/node_modules/left-pad" "$work/hub/$package/dist" "$work/hub/$package/data"
    printf '{"name":"%s"}\n' "$package" > "$work/hub/$package/package.json"
    printf 'export const x = 1;\n' > "$work/hub/$package/src/main.ts"
    printf 'SECRET_TOKEN=fake-not-real-0000\nCHORES=on\n' > "$work/hub/$package/.env"
    printf 'SECRET_TOKEN=fake-not-real-1111\n' > "$work/hub/$package/.env.local"
    printf 'SECRET_TOKEN=\n' > "$work/hub/$package/.env.example"
    printf 'fake-not-real-2222\n' > "$work/hub/$package/data/tokens.json"
    printf 'built\n' > "$work/hub/$package/dist/main.js"
    printf 'module\n' > "$work/hub/$package/node_modules/left-pad/index.js"
  done
  git -C "$work/hub" add -A
  git -C "$work/hub" add -f api/.env.local api/.env.example
  mkdir -p "$work/hub/host"
  printf 'echo shared\n' > "$work/hub/host/shared.sh"
  git -C "$work/hub" add host/shared.sh
  printf 'not added yet\n' > "$work/hub/api/src/untracked.ts"
}

tracked=".gitignore api/package.json api/src/main.ts ears/package.json ears/src/main.ts host/shared.sh jarvis/package.json jarvis/src/main.ts mcp/package.json mcp/src/main.ts "

sent() {
  tar -tf "$work/stdin.$1" 2> /dev/null | LC_ALL=C sort | tr '\n' ' '
}

fresh
packages
ask "$id1" run-tests
run > /dev/null
log=$(cat "$work/docker.log")
check "run-tests runs each package's tests in its own throwaway container" "4" "$(grep -c 'run --rm -i --init' <<< "$log")"
check "as the image's node user, with every capability dropped and no new privileges" "4" "$(grep -c -- '--user node --cap-drop ALL --security-opt no-new-privileges node:26-alpine' <<< "$log")"
check_lacks "nothing from the server is mounted into it" " -v " "$log"
check_lacks "not even read-only" ":/src" "$log"
check "the package's files go in through stdin, once per package" "4" "$(find "$work" -maxdepth 1 -name 'stdin.*' | wc -l)"
check "only the files git tracks are sent, the whole repo's so tests can read shared files like host/" "$tracked" "$(sent 0)"
check "the same for every package" "$tracked$tracked$tracked" "$(sent 1)$(sent 2)$(sent 3)"
for package in api mcp jarvis ears; do
  check "and $package's tests run in its own folder inside" "1" "$(grep -c "cd \"/tmp/app/\$0\" && npm ci.* $package\$" <<< "$log")"
done
check_lacks "never the server's .env" ".env " "$(sent 0) $(sent 1) $(sent 2) $(sent 3)"
check_lacks "nor a .env.something, even one git tracks" ".env.local" "$(sent 0)"
check_lacks "nor saved data" "data/" "$(sent 0) $(sent 1) $(sent 2) $(sent 3)"
check_lacks "nor the server's packages or builds" "node_modules" "$(sent 0) $(sent 1) $(sent 2) $(sent 3)"
check_lacks "nor files git doesn't know about yet" "untracked" "$(sent 0)"
check "and no secret's value is in anything sent" "0" "$(cat "$work"/stdin.* | grep -ac fake-not-real)"
check_has "it unpacks the files inside the container" "tar -C /tmp/app -xf -" "$log"
check_has "each package is named in the output" "== jarvis" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
packages
ask "$id1" run-tests
DOCKER_FAIL='exit $status mcp' run > /dev/null
check_has "a package whose tests fail makes the whole run fail" "\"exit\":3" "$(result "$id1")"
check "and the others still run" "4" "$(grep -c 'run --rm' "$work/docker.log")"
check_has "and are still reported" "== ears" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
packages
git -C "$work/hub" update-index --add --cacheinfo "160000,$(printf '%040d' 1),api/vendor"
mkdir -p "$work/hub/api/vendor"
printf 'SECRET_TOKEN=fake-not-real-3333\n' > "$work/hub/api/vendor/.env"
printf 'not tracked\n' > "$work/hub/api/vendor/extra.ts"
rm -rf "$work/hub/mcp/src/main.ts"
mkdir -p "$work/hub/mcp/src/main.ts"
printf 'SECRET_TOKEN=fake-not-real-4444\n' > "$work/hub/mcp/src/main.ts/.env"
rm -f "$work/hub/ears/src/main.ts"
ask "$id1" run-tests
run > /dev/null
check_has "a tracked folder, like a submodule, goes in as an empty folder" "api/vendor/ " "$(sent 0)"
check_lacks "never with what's in it" "vendor/.env" "$(sent 0)"
check_lacks "nor its untracked files" "vendor/extra.ts" "$(sent 0)"
check_lacks "and a tracked file swapped for a folder doesn't carry the folder in" "main.ts/.env" "$(sent 0)"
check "and no secret's value is in anything sent" "0" "$(cat "$work"/stdin.* | grep -ac fake-not-real)"
check_lacks "a tracked file deleted from the folder is left out" "ears/src/main.ts" "$(sent 0)"
check_has "and the tests still run" "\"exit\":0" "$(result "$id1")"

fresh
packages
rm -rf "$work/hub/.git"
ask "$id1" run-tests
run > /dev/null
check_lacks "outside a git repo nothing can be listed, so the run fails" "\"exit\":0" "$(result "$id1")"

fresh
ask "$id1" pull-images
run > /dev/null
check "pull-images only downloads the images, leaving the ones it builds itself" "$work/hub :: compose --ansi never pull --ignore-buildable" "$(cat "$work/docker.log")"

fresh
ask "$id1" rebuild-api
DOCKER_FAIL="up -d" run > /dev/null
check_has "a failed job keeps its exit code" "\"state\":\"done\",\"exit\":3,\"timedOut\":false" "$(result "$id1")"
check_has "and its output" "it failed" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
for job in "reboot" "rm -rf ~" 'rebuild-api; touch '"$work"'/pwned' '$(touch '"$work"'/pwned)' "REBUILD-API" " rebuild-api" "rebuild-api "; do
  rm -f "$work/hub/chores/results/"*
  ask "$id1" "$job"
  output=$(run)
  check "a job that isn't on the list is refused: $job" '"state":"refused","why":"that job isn'"'"'t on the runner'"'"'s list"' "$(result "$id1" | grep -o '"state":"refused","why":"[^"]*"')"
done
check "and nothing ran" "" "$(cat "$work/docker.log")"
check "and nothing in it was run as a command" "no" "$([ -e "$work/pwned" ] && echo yes || echo no)"

fresh
printf 'rebuild-api\nrun-tests\n' > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check "only the first line names the job" "$work/hub :: compose --ansi never up -d --build --wait api" "$(cat "$work/docker.log")"

fresh
ask "$id1" rebuild-api
touch -d '3 hours ago' "$work/hub/chores/requests/$id1.job"
output=$(run)
check "a request that's waited more than 2 minutes isn't run when the runner next starts: a yes given hours ago can't act now" "" "$(cat "$work/docker.log")"
check_has "it's refused with the reason" '"state":"refused","why":"the request had waited more than 2 minutes before the runner saw it' "$(result "$id1")"
check_has "and the journal says so" "request $id1 refused: it had waited more than 120 seconds" "$output"
check "with nothing left behind" "" "$(ls -A "$work/hub/chores/requests")$(ls -A "$work/hub/chores/results" | grep '^\.request-')"
check "the runner's two minutes are the hub's two minutes" "$(grep -oE 'pickUpMs = [0-9]+ \* 60 \* 1000' "$here/../api/src/modules/chores/chores.ts" | grep -oE '[0-9]+' | head -n 1)" "$(($(grep -oE '^stale_seconds=[0-9]+' "$script" | grep -oE '[0-9]+') / 60))"

fresh
ask "$id1" rebuild-api
touch -d '100 seconds ago' "$work/hub/chores/requests/$id1.job"
run > /dev/null
check "one that's waited under 2 minutes still runs" "$work/hub :: compose --ansi never up -d --build --wait api" "$(cat "$work/docker.log")"

fresh
printf '%070d\n' 0 > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "a request over 64 bytes is refused unread" '"state":"refused","why":"the request was too long"' "$(result "$id1")"

real_stat=$(command -v stat)
mkdir -p "$work/racebin"
cat > "$work/racebin/stat" <<FAKE
#!/bin/bash
printf '%s\n' "\$*" >> "$work/stat.log"
"$real_stat" "\$@"
status=\$?
for arg in "\$@"; do
  case "\$arg" in
    */chores/requests/*.job) rm -f -- "\$arg"; mkfifo -- "\$arg" ;;
  esac
done
exit \$status
FAKE
chmod +x "$work/racebin/stat"

fresh
ask "$id1" rebuild-api
output=$(RUN_PATH="$work/racebin:$PATH" timeout 20 bash -c "$(declare -f run); work='$work'; script='$script'; run")
check "a request the API swaps for a pipe after it's picked up can't hang the runner: it reads its own moved copy" "$work/hub :: compose --ansi never up -d --build --wait api" "$(cat "$work/docker.log")"
check_has "and the job runs as asked" "\"job\":\"rebuild-api\",\"state\":\"done\",\"exit\":0" "$(result "$id1")"
check "the request is moved out of the API's folder before it's read" "" "$(ls "$work/hub/chores/requests" | grep -v '^\.' )"
check "and the moved copy is gone afterwards" "" "$(ls -A "$work/hub/chores/results" | grep '^\.request-')"
check_has "it's checked where the API can't write: the results folder, mounted read-only into the API" "-c %s -- $work/hub/chores/results/.request-$id1" "$(cat "$work/stat.log")"
rm -f "$work/stat.log"

real_mv=$(command -v mv)
mkdir -p "$work/racebin2"
cat > "$work/racebin2/mv" <<FAKE
#!/bin/bash
for arg in "\$@"; do
  case "\$arg" in
    */chores/requests/*.job) rm -f -- "\$arg"; mkfifo -- "\$arg" ;;
  esac
done
exec "$real_mv" "\$@"
FAKE
chmod +x "$work/racebin2/mv"

fresh
ask "$id1" rebuild-api
output=$(RUN_PATH="$work/racebin2:$PATH" timeout 20 bash -c "$(declare -f run); work='$work'; script='$script'; run")
check "a request swapped for a pipe just before it's moved is removed, never read" "" "$(cat "$work/docker.log")"
check_has "and the runner says so" "removed a request that isn't one" "$output"
check "with nothing left behind" "" "$(ls -A "$work/hub/chores/results" | grep '^\.request-')"

mkdir -p "$work/racebin3"
cat > "$work/racebin3/mv" <<FAKE
#!/bin/bash
for arg in "\$@"; do
  case "\$arg" in
    */chores/requests/*.job) rm -f -- "\$arg"; ln -s "$work/target" "\$arg" ;;
  esac
done
exec "$real_mv" "\$@"
FAKE
chmod +x "$work/racebin3/mv"

fresh
echo rebuild-api > "$work/target"
ask "$id1" rebuild-api
output=$(RUN_PATH="$work/racebin3:$PATH" timeout 20 bash -c "$(declare -f run); work='$work'; script='$script'; run")
check "a request swapped for a link just before it's moved is removed, never followed" "" "$(cat "$work/docker.log")"
check "and what it pointed to is left alone" "rebuild-api" "$(cat "$work/target")"
check "with nothing left behind" "" "$(ls -A "$work/hub/chores/results" | grep '^\.request-')"

fresh
ask "$id1" rebuild-api
rm -f "$work/hub/chores/requests/$id1.job"
mkfifo "$work/hub/chores/requests/$id1.job"
output=$(timeout 20 bash -c "$(declare -f run); work='$work'; script='$script'; run")
check "a pipe named like a request is set aside, never read" "" "$(cat "$work/docker.log")"
check "with no result for it" "" "$(ls -I runner-can.json "$work/hub/chores/results" | grep -v '^\.')"

fresh
printf 'rebuild-api' > "$work/hub/chores/requests/$id1.job"
head -c 100000 /dev/zero | tr '\0' 'x' >> "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "a long one-line request is still refused unread" '"state":"refused","why":"the request was too long"' "$(result "$id1")"

fresh
echo rebuild-api > "$work/hub/chores/requests/abc.job"
echo rebuild-api > "$work/hub/chores/requests/0123456789ABCDEF.job"
output=$(run)
check "a request whose name isn't 16 hex characters is set aside without running" "" "$(cat "$work/docker.log")$(ls "$work/hub/chores/requests")"
check "and gets no result" "" "$(ls -I runner-can.json "$work/hub/chores/results")"
check_has "and the log says so" "set aside something in chores/requests that isn't a request" "$output"

fresh
mkdir -p "$work/hub/chores/requests/$id1.job/inner"
echo rebuild-api > "$work/hub/chores/requests/$id1.job/inner/x"
echo rebuild-api > "$work/hub/chores/requests/$id2"$'\n'".job"
output=$(run)
check "a folder or a name with a newline in it is set aside, never run" "" "$(cat "$work/docker.log")"
check "so nothing is left for the path unit's *.job to keep starting the runner for" "" "$(cd "$work/hub/chores/requests" && compgen -G '*.job')"
check "and the set-aside folder keeps what was in it" "rebuild-api" "$(cat "$work/hub/chores/requests"/.set-aside-*/inner/x)"
check_has "and nothing is handled" "handled 0 request(s)" "$output"

fresh
echo rebuild-api > "$work/target"
ln -s "$work/target" "$work/hub/chores/requests/$id1.job"
run > /dev/null
check "a request that's a link is removed without running, and what it pointed to is left alone" "rebuild-api" "$(cat "$work/docker.log")$(cat "$work/target")"
check "the link is gone" "" "$(ls "$work/hub/chores/requests")"

fresh
echo pull-images > "$work/hub/chores/requests/notes.txt"
run > /dev/null
check "a file that isn't a .job is never read" "" "$(cat "$work/docker.log")"

fresh
ask "$id1" pull-images
DOCKER_LINES=60 run > /dev/null
out=$(cat "$work/hub/chores/results/$id1.out")
check "only the last 40 lines of output are kept" "40" "$(wc -l <<< "$out")"
check_has "the last ones" "line 60 of the output" "$out"
check_lacks "with colour codes taken out" $'\033' "$out"
check_lacks "whole, not leaving their letters behind" "[1m" "$out"

fresh
ask "$id1" pull-images
DOCKER_LINES=2000 run > /dev/null
check "and no more than 4,000 bytes" "yes" "$([ "$(wc -c < "$work/hub/chores/results/$id1.out")" -le 4000 ] && echo yes || echo no)"

fresh
sed -e 's/timeout --kill-after=30 900 /timeout --kill-after=1 1 /' "$script" > "$work/runner-quick.sh"
ask "$id1" rebuild-api
DOCKER_SLEEP=5 RUNNER="$work/runner-quick.sh" run > /dev/null
check_has "a job past its time limit is stopped and says it timed out" '"state":"done","exit":124,"timedOut":true' "$(result "$id1")"

fresh
ask "$id1" rebuild-api
sleep 1
ask "$id2" pull-images
output=$(run)
check "each start of the runner handles one request, the oldest" "$work/hub :: compose --ansi never up -d --build --wait api" "$(cat "$work/docker.log")"
check_has "and says so" "handled 1 request(s)" "$output"
run > /dev/null
check "and the next start, which the path unit makes while one is left, handles the next" "$work/hub :: compose --ansi never up -d --build --wait api
$work/hub :: compose --ansi never pull --ignore-buildable" "$(cat "$work/docker.log")"

fresh
exec 8> "$work/hub/chores/results/.lock"
flock -n 8
ask "$id1" rebuild-api
output=$(run)
check "while another run holds the lock, a second leaves the request alone" "" "$(cat "$work/docker.log")"
check_has "and says why" "another run is going" "$output"
check "the request is still there" "$id1.job" "$(ls "$work/hub/chores/requests")"
exec 8>&-

fresh
for i in $(seq 1 25); do
  printf '{"id":"%016x"}\n' "$i" > "$work/hub/chores/results/$(printf '%016x' "$i").json"
  echo out > "$work/hub/chores/results/$(printf '%016x' "$i").out"
  touch -d "@$((1700000000 + i))" "$work/hub/chores/results/$(printf '%016x' "$i").json"
done
echo keep > "$work/hub/chores/results/README.md"
run > /dev/null
check "it keeps the last 20 results and their output" "20 20" "$(ls -I runner-can.json "$work/hub/chores/results" | grep -c '\.json$') $(ls -I runner-can.json "$work/hub/chores/results" | grep -c '\.out$')"
check "the newest ones" "yes" "$([ -e "$work/hub/chores/results/$(printf '%016x' 25).json" ] && [ ! -e "$work/hub/chores/results/$(printf '%016x' 1).json" ] && echo yes || echo no)"
check "and never removes anything else" "keep" "$(cat "$work/hub/chores/results/README.md")"

sessions_ok() {
  printf 'docker hub-docker %s\nbrain hub-brain %s\n' "$work/home/docker-copy" "$work/home/brain-copy" > "$work/hub/host/hub-sessions.conf"
}

fresh
sessions_ok
ask "$id1" session-start-docker
output=$(run)
check "starting a session starts Claude Code in a detached tmux session named and placed as the settings say, on its own tmux server, so the runner's limits never reach my own tmux windows" "$work/hub :: tmux -L home-hub has-session -t =hub-docker
$work/hub :: tmux -L home-hub new-session -d -s hub-docker -c $work/home/docker-copy $work/home/.local/bin/claude" "$(cat "$work/tmux.log")"
check_has "and says so" "started the tmux session for docker" "$(cat "$work/hub/chores/results/$id1.out")"
check "the tmux server it starts isn't handed the runner's lock, so a session that stays up for days doesn't block every later chore" "no" "$([ -e "$work/tmux.log.lock" ] && echo yes || echo no)"
check_has "with its own short limit" '"job":"session-start-docker","state":"done","exit":0,"timedOut":false' "$(result "$id1")"
check_has "of 30 seconds" '"limitSeconds":30}' "$(result "$id1")"
check "and Docker isn't touched" "" "$(cat "$work/docker.log")"

fresh
sessions_ok
ask "$id1" session-start-brain
TMUX_HAS=1 run > /dev/null
check "starting one that's already running leaves it alone" "$work/hub :: tmux -L home-hub has-session -t =hub-brain" "$(cat "$work/tmux.log")"
check_has "and says so" "already running" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
sessions_ok
ask "$id1" session-stop-docker
TMUX_HAS=1 run > /dev/null
check "stopping one ends exactly that tmux session" "$work/hub :: tmux -L home-hub has-session -t =hub-docker
$work/hub :: tmux -L home-hub kill-session -t =hub-docker" "$(cat "$work/tmux.log")"

fresh
sessions_ok
ask "$id1" session-stop-docker
run > /dev/null
check "stopping one that isn't running does nothing" "$work/hub :: tmux -L home-hub has-session -t =hub-docker" "$(cat "$work/tmux.log")"

fresh
sessions_ok
ask "$id1" session-start-other
run > /dev/null
check_has "a session that isn't in the settings is refused" '"job":"session-start-other","state":"refused","why":"that session isn'"'"'t in the runner'"'"'s settings"' "$(result "$id1")"
check "and tmux isn't asked" "" "$(cat "$work/tmux.log")"

fresh
ask "$id1" session-start-docker
run > /dev/null
check_has "with no settings file, no session is known" '"state":"refused"' "$(result "$id1")"

for bad in "docker bad;name $work/home/docker-copy" "docker hub-docker relative/folder" "docker hub-docker $work/home/docker-copy/../../etc" "docker hub-docker /etc" "docker hub-docker $work/home/missing" "docker hub-docker $work/home/docker-copy extra"; do
  fresh
  printf '%s\n' "$bad" > "$work/hub/host/hub-sessions.conf"
  ask "$id1" session-start-docker
  run > /dev/null
  check_has "a settings line that isn't safe is refused: $bad" '"state":"refused"' "$(result "$id1")"
  check "and nothing ran: $bad" "" "$(cat "$work/tmux.log")"
done

fresh
sessions_ok
for job in "session-start-Docker" "session-start-" "session-start-docker;ls" "session-restart-docker"; do
  rm -f "$work/hub/chores/results/"*
  ask "$id1" "$job"
  run > /dev/null
  check "an odd session job is refused as not on the list: $job" '"state":"refused","why":"that job isn'"'"'t on the runner'"'"'s list"' "$(result "$id1" | grep -o '"state":"refused","why":"[^"]*"')"
done
check "and tmux was never asked" "" "$(cat "$work/tmux.log")"

fresh
sessions_ok
rm "$work/home/.local/bin/claude"
mkdir -p "$work/no-claude"
for tool in /usr/bin/* /bin/*; do
  [ "${tool##*/}" = claude ] || ln -sf "$tool" "$work/no-claude/${tool##*/}"
done
ask "$id1" session-start-docker
RUN_PATH="$work/no-claude" run > /dev/null
check_has "without Claude Code installed it says so, even on a machine where it's installed system-wide" "claude isn't installed for this user" "$(cat "$work/hub/chores/results/$id1.out")"
printf '#!/bin/bash\n' > "$work/home/.local/bin/claude"
chmod +x "$work/home/.local/bin/claude"

service=$(cat "$here/home-hub-runner@.service")
path=$(cat "$here/home-hub-runner@.path")
check_has "the service runs as the user it's enabled for, never root" "User=%i" "$service"
check_lacks "never as root" "User=root" "$service"
check_has "from that user's home folder" "WorkingDirectory=~" "$service"
check_has "with the hub's folder in that home" "Environment=HOME_HUB_DIR=/home/%i/docker" "$service"
check_lacks "and never %h, which a system unit takes as root's home" "%h" "$service$path"
check "and no user's home is written in either, only the one %i names" "" "$(grep -E '/home/[^%]' <<< "$service$path")"
check "and no user but %i" "User=%i" "$(grep '^User=' <<< "$service")"
check_has "the installed copy, where hub-update.sh puts it" "ExecStart=/usr/local/bin/home-hub-runner" "$service"
check_has "and can't gain rights it wasn't started with" "NoNewPrivileges=yes" "$service"
check_has "and leaves a tmux session it started running when it ends" "KillMode=process" "$service"
check "the example settings name no one" "" "$(grep -v '/home/you/' "$here/hub-sessions.example.conf")"
check_has "the path unit starts it when a request appears" "PathExistsGlob=/home/%i/docker/chores/requests/*.job" "$path"
check_has "and names the same user's service" "Unit=home-hub-runner@%i.service" "$path"

compose=$(sed -n '/^  api:/,/^  mcp:/p' "$here/../docker-compose.yaml")
check_has "the API can write requests" "source: ./chores/requests
        target: /chores/requests" "$compose"
check_has "and only read results" "source: ./chores/results
        target: /chores/results
        read_only: true" "$compose"
check_lacks "and never gets the Docker socket" "docker.sock" "$compose"

switch_env() {
  mkdir -p "$work/hub/api"
  printf 'CHORES=on\nSWITCHES=on\n%s' "$1" > "$work/hub/api/.env"
  chmod 600 "$work/hub/api/.env"
}

flat_env() {
  grep -v -x -e 'CHORES=on' -e 'SWITCHES=on' "$work/hub/api/.env" | tr '\n' ' ' | sed 's/ $//'
}

raw_env() {
  mkdir -p "$work/hub/api"
  printf '%s' "$1" > "$work/hub/api/.env"
  chmod 600 "$work/hub/api/.env"
}

fresh
switch_env $'API_TOKEN=secret-value-123\nDAILY_SUMMARY=off\nMORNING=on\n'
ask "$id1" switch-on-daily-summary
output=$(run)
check "switch-on-daily-summary changes only that one line of api/.env" "API_TOKEN=secret-value-123 DAILY_SUMMARY=on MORNING=on" "$(flat_env)"
check "and restarts only the API, recreated so it reads the new setting, waiting for its health check" "$work/hub :: compose --ansi never up -d --no-deps --force-recreate --wait api" "$(cat "$work/docker.log")"
check "api/.env keeps its permissions" "600" "$(stat -c %a "$work/hub/api/.env")"
check "and no copy of it is left beside it" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"

fresh
switch_env $'DAILY_SUMMARY=off\n'
printf 'API_TOKEN=left-from-a-killed-run\n' > "$work/hub/api/.env.switch.AbC123"
ask "$id1" switch-on-daily-summary
run > /dev/null
check "a copy left by a run that was killed part-way is cleared at the next switch chore" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"
check_has "the result says it's done" '"job":"switch-on-daily-summary","state":"done","exit":0,"timedOut":false' "$(result "$id1")"
check_has "with a 5-minute limit" '"limitSeconds":300}' "$(result "$id1")"
check_has "the output says what was set" "set DAILY_SUMMARY=on in api/.env, restarting the API" "$(cat "$work/hub/chores/results/$id1.out")"
check_lacks "nothing else from api/.env is ever in the output" "secret-value-123" "$(cat "$work/hub/chores/results/$id1.out") $output"

fresh
switch_env $'MORNING=off\nTRAIN_ALERTS=on\n'
ask "$id1" switch-off-train-alerts
run > /dev/null
check "a switch with an underscore is named with a dash" "MORNING=off TRAIN_ALERTS=off" "$(flat_env)"

fresh
switch_env $'MORNING=off\n'
ask "$id1" switch-off-morning
run > /dev/null
check "a switch already that way changes nothing" "MORNING=off" "$(flat_env)"
check "and restarts nothing" "" "$(cat "$work/docker.log")"
check_has "and says so" "MORNING is already off, so nothing was changed" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
switch_env $'DAILY_SUMMARY=off\n'
ask "$id1" switch-on-daily-summary
DOCKER_FAIL="up -d" run > /dev/null
check "if the API doesn't come back, the switch is put back" "DAILY_SUMMARY=off" "$(flat_env)"
check "and the API started again with it" "2" "$(grep -c 'up -d --no-deps --force-recreate --wait api' "$work/docker.log")"
check_has "the chore fails, saying why" '"exit":70' "$(result "$id1")"
check_has "in words" "the API didn't come back with DAILY_SUMMARY=on, so it was put back to DAILY_SUMMARY=off" "$(cat "$work/hub/chores/results/$id1.out")"

for case in "LOGIN_GUARD=off:switch-on-login-guard" "API_TOKEN=x:switch-on-api-token" "DEALS_AI=off:switch-on-deals-ai"; do
  fresh
  switch_env "${case%%:*}"$'\n'
  ask "$id1" "${case#*:}"
  run > /dev/null
  check "${case#*:} isn't one of the hub's feature switches, so it's refused" "${case%%:*}" "$(flat_env)"
  check_has "saying so" "\"state\":\"refused\",\"why\":\"that isn't one of the hub's switches\"" "$(result "$id1")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
done

for job in "switch-on-DAILY_SUMMARY" "switch-on-daily-summary;ls" 'switch-on-$(touch x)' "switch-maybe-daily-summary" "switch-on-" "switch-on-daily-summary "; do
  fresh
  switch_env $'DAILY_SUMMARY=off\n'
  ask "$id1" "$job"
  run > /dev/null
  check "$job is refused and changes nothing" "DAILY_SUMMARY=off" "$(flat_env)"
  check "with no docker" "" "$(cat "$work/docker.log")"
done

for env in $'DAILY_SUMMARY=off\nDAILY_SUMMARY=off\n' $'MORNING=on\n' $'DAILY_SUMMARY=off # off for now\n' $'DAILY_SUMMARY=no\n' $'DAILY_SUMMARY=off\nDAILY_SUMMARY="on"\n' $'DAILY_SUMMARY=off\n  DAILY_SUMMARY = on\n' $'DAILY_SUMMARY=off\r\n'; do
  fresh
  switch_env "$env"
  ask "$id1" switch-on-daily-summary
  run > /dev/null
  check "api/.env without exactly one DAILY_SUMMARY=on or off line is left as it was" "$(printf '%s' "$env" | tr '\n' ' ' | sed 's/ $//')" "$(flat_env)"
  check_has "and the chore says why" "doesn't have exactly one DAILY_SUMMARY=on or DAILY_SUMMARY=off line" "$(cat "$work/hub/chores/results/$id1.out")"
done

fresh
mkdir -p "$work/hub/api"
printf 'DAILY_SUMMARY=off\n' > "$work/elsewhere.env"
ln -sf "$work/elsewhere.env" "$work/hub/api/.env"
ask "$id1" switch-on-daily-summary
run > /dev/null
check "api/.env as a link isn't followed" "DAILY_SUMMARY=off" "$(cat "$work/elsewhere.env")"
check_has "and the chore says so" "api/.env isn't a plain file" "$(cat "$work/hub/chores/results/$id1.out")"

for env in $'CHORES=on\nSWITCHES=off\nDAILY_SUMMARY=off\n' $'CHORES=off\nSWITCHES=on\nDAILY_SUMMARY=off\n' $'DAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on # yes\nDAILY_SUMMARY=off\n' $'CHORES="on"\nSWITCHES=on\nDAILY_SUMMARY=off\n'; do
  fresh
  raw_env "$env"
  ask "$id1" switch-on-daily-summary
  run > /dev/null
  check "without CHORES=on and SWITCHES=on written plainly in api/.env, the runner itself refuses a switch chore" "$(printf '%s' "$env" | tr '\n' ' ')" "$(tr '\n' ' ' < "$work/hub/api/.env")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
  check_has "saying why" "api/.env doesn't say CHORES=on and SWITCHES=on, so switch chores are off" "$(cat "$work/hub/chores/results/$id1.out")"
done

for env in $'CHORES=on\nSWITCHES=on\nDAILY_SUMMARY=off\nCHORES=off\n' $'CHORES=on\nSWITCHES=on\nDAILY_SUMMARY=off\nSWITCHES=off\n' $'CHORES=on\nSWITCHES=on\nDAILY_SUMMARY=off\nexport CHORES=off\n' $'CHORES=on\nSWITCHES=on\nDAILY_SUMMARY=off\n\xc2\xa0SWITCHES: off\n'; do
  fresh
  raw_env "$env"
  ask "$id1" switch-on-daily-summary
  run > /dev/null
  check "a second line for CHORES or SWITCHES (compose takes the last one) makes the runner refuse a switch chore too" "$(printf '%s' "$env" | tr '\n' ' ')" "$(tr '\n' ' ' < "$work/hub/api/.env")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
  check_has "saying why" "api/.env doesn't say CHORES=on and SWITCHES=on, so switch chores are off" "$(cat "$work/hub/chores/results/$id1.out")"
done

fresh
raw_env $'CHORES=on\nSWITCHES=on\n'
ask "$id1" switch-off-switches
run > /dev/null
check "switching SWITCHES itself off works, since it's on beforehand" "CHORES=on SWITCHES=off" "$(tr '\n' ' ' < "$work/hub/api/.env" | sed 's/ $//')"

for name in chores sessions talk projector switches; do
  fresh
  raw_env $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\nSESSIONS=off\nTALK=off\nPROJECTOR=off\n'
  ask "$id1" "switch-on-$name"
  output=$(run)
  check "switch-on-$name is refused by the runner itself, whoever wrote the request, since the phone can't switch it on either" "CHORES=on SWITCHES=on SETTINGS_FLIP=on SESSIONS=off TALK=off PROJECTOR=off" "$(tr '\n' ' ' < "$work/hub/api/.env" | sed 's/ $//')"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
  check "saying why" "{\"id\":\"$id1\",\"job\":\"switch-on-$name\",\"state\":\"refused\",\"why\":\"that switch is only switched on in api/.env on the server, never by a chore\"," "$(result "$id1" | sed 's/"endedAt.*//')"
  check_has "and the log says so" "request $id1 refused: a switch that's only switched on by hand" "$output"
done

for name in sessions talk projector; do
  fresh
  raw_env $'CHORES=on\nSWITCHES=on\nSESSIONS=on\nTALK=on\nPROJECTOR=on\n'
  ask "$id1" "switch-off-$name"
  run > /dev/null
  check "switch-off-$name still works by chore" "off" "$(sed -n -E "s/^${name^^}=//p" "$work/hub/api/.env")"
done

fresh
switch_env $'PARTS_DEALS=off\nDEALS=off\nDEALS_AI=off\n'
ask "$id1" switch-on-deals
run > /dev/null
check "a switch whose name ends another's changes only its own line" "PARTS_DEALS=off DEALS=on DEALS_AI=off" "$(flat_env)"

fresh
switch_env $'DAILY_SUMMARY=off\n'
chmod 640 "$work/hub/api/.env"
ask "$id1" switch-on-daily-summary
run > /dev/null
check "api/.env keeps whatever permissions it had" "640" "$(stat -c %a "$work/hub/api/.env")"
check "and no copy of it, the runner's or sed's, is left beside it" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"

check "all four restarts, the switch chore's two and the list's two, have a 2-minute limit" "4" "$(grep -c 'timeout --kill-after=15 120 docker compose --ansi never up -d --no-deps --force-recreate --wait api' "$script")"
check "and nothing writes api/.env with sed -i, which leaves its own copy if killed" "0" "$(grep -c 'sed -i' "$script")"

fresh
cat > "$work/explain" <<'FAKE'
#!/bin/bash
printf '%s\n' "$PWD" "$@" > "$EXPLAIN_LOG"
[ -f "$1" ] && cat "$1" >> "$EXPLAIN_LOG"
rm -f -- "$1"
echo "The server looks fine."
FAKE
chmod +x "$work/explain"
printf 'check disk ok\n' > "$work/hub/chores/requests/$id1.facts"
ask "$id1" explain
output=$(HOME_HUB_EXPLAIN="$work/explain" EXPLAIN_LOG="$work/explain.log" run)
check "explain runs home-hub-explain from the hub's folder with that request's facts, moved first where the API can't write" "$work/hub
$work/hub/chores/results/.facts-$id1
check disk ok" "$(cat "$work/explain.log")"
check_has "with 5 minutes at most" "\"job\":\"explain\",\"state\":\"done\",\"exit\":0" "$(result "$id1")"
check_has "and its limit" "\"limitSeconds\":300}" "$(result "$id1")"
check "its answer is the output" "The server looks fine." "$(cat "$work/hub/chores/results/$id1.out")"
check "the facts are gone" "" "$(ls -A "$work/hub/chores/requests")"
check "from both folders" "" "$(ls -A "$work/hub/chores/results" | grep '^\.facts-')"
check "and Docker isn't asked by the runner itself" "" "$(cat "$work/docker.log")"
check_has "the installed one is the default, killed after 5 minutes whatever it does" 'timeout --kill-after=10 300 "${HOME_HUB_EXPLAIN:-/usr/local/bin/home-hub-explain}" "$results/.facts-$id"' "$(cat "$script")"

fresh
cat > "$work/explain" <<'FAKE'
#!/bin/bash
printf '%s\n' "$@" > "$EXPLAIN_LOG"
FAKE
chmod +x "$work/explain"
printf '%s\n' '#!/bin/bash' 'printf "%s\n" "$@" > "$TIMEOUT_LOG"' 'shift 2; exec "$@"' > "$work/bin/timeout"
chmod +x "$work/bin/timeout"
printf 'check disk ok\n' > "$work/hub/chores/requests/$id1.facts"
ask "$id1" explain
HOME_HUB_EXPLAIN="$work/explain" EXPLAIN_LOG="$work/explain.log" TIMEOUT_LOG="$work/timeout.log" run > /dev/null
check "explain goes through timeout with a 10-second kill after 300 seconds" "--kill-after=10
300
$work/explain
$work/hub/chores/results/.facts-$id1" "$(cat "$work/timeout.log")"
check "and facts it never removed, as when it's killed, are cleared before the run ends" "" "$(ls -A "$work/hub/chores/results" | grep '^\.facts-')"
rm -f "$work/bin/timeout"

fresh
cat > "$work/explain" <<'FAKE'
#!/bin/bash
if [ -p "$1" ]; then echo "a pipe" > "$EXPLAIN_LOG"; else echo "not a pipe" > "$EXPLAIN_LOG"; fi
rm -f -- "$1"
FAKE
chmod +x "$work/explain"
mkfifo "$work/hub/chores/requests/$id1.facts"
ask "$id1" explain
HOME_HUB_EXPLAIN="$work/explain" EXPLAIN_LOG="$work/explain.log" timeout 20 bash -c "$(declare -f run); work='$work'; script='$script'; run" > /dev/null
check "facts the API made a pipe are moved as they are, so home-hub-explain's own check sees the pipe and refuses it" "a pipe" "$(cat "$work/explain.log")"
check "and the API's folder is left empty" "" "$(ls -A "$work/hub/chores/requests")"

fresh
ask "$id1" explain
HOME_HUB_EXPLAIN="$work/explain" EXPLAIN_LOG="$work/explain.log" run > /dev/null
check_has "with no facts at all, home-hub-explain is still the one to say so" "\"job\":\"explain\"" "$(result "$id1")"
check "and nothing is left behind" "" "$(ls -A "$work/hub/chores/results" | grep '^\.facts-')"

fresh
: > "$work/hub/chores/results/.request-$id2"
: > "$work/hub/chores/results/.facts-$id2"
run > /dev/null
check "a moved request or facts file left by a killed run is removed on the next one" "" "$(ls -A "$work/hub/chores/results" | grep -E '^\.(request|facts)-')"

fresh
printf 'check disk ok\n' > "$work/hub/chores/requests/$id2.facts"
run > /dev/null
check "a facts file alone is never run or set aside" "$id2.facts" "$(ls -A "$work/hub/chores/requests")"

apply_env() {
  raw_env "$(printf 'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\n%s' "$1")"$'\n'
}

ask_apply() {
  printf 'switches-apply\n%s' "$2" > "$work/hub/chores/requests/$1.job"
}

apply_rest() {
  grep -v -x -e 'CHORES=on' -e 'SWITCHES=on' -e 'SETTINGS_FLIP=on' "$work/hub/api/.env" | tr '\n' ' ' | sed 's/ $//'
}

fresh
apply_env $'API_TOKEN=secret-value-123\nDAILY_SUMMARY=off\n#WALL_CITY_STANDBY=on\nMORNING=on\nWALL_LOW_POWER_MORE=off'
ask_apply "$id1" $'DAILY_SUMMARY=on\nWALL_CITY_STANDBY=on\nMORNING=off\nWALL_LOW_POWER=on\n'
output=$(run)
check "switches-apply changes each line that's there, adds a line for each that isn't, and touches nothing else: not a comment, not a longer name" "API_TOKEN=secret-value-123 DAILY_SUMMARY=on #WALL_CITY_STANDBY=on MORNING=off WALL_LOW_POWER_MORE=off WALL_CITY_STANDBY=on WALL_LOW_POWER=on" "$(apply_rest)"
check "with one restart of the API for the whole list" "$work/hub :: compose --ansi never up -d --no-deps --force-recreate --wait api" "$(cat "$work/docker.log")"
check "api/.env keeps its permissions" "600" "$(stat -c %a "$work/hub/api/.env")"
check "and neither the copy of the old file nor any other is left beside it" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"
check_has "the result says it's done" '"job":"switches-apply","state":"done","exit":0,"timedOut":false' "$(result "$id1")"
check_has "with a 5-minute limit" '"limitSeconds":300}' "$(result "$id1")"
check_has "the output names what was set" "set DAILY_SUMMARY=on WALL_CITY_STANDBY=on MORNING=off WALL_LOW_POWER=on in api/.env (2 of them as new lines), restarting the API" "$(cat "$work/hub/chores/results/$id1.out")"
check_lacks "and nothing else from api/.env is ever in the output or the journal" "secret-value-123" "$(cat "$work/hub/chores/results/$id1.out") $output"
check "the request is gone" "" "$(ls -A "$work/hub/chores/requests")$(ls -A "$work/hub/chores/results" | grep '^\.request-')"

fresh
printf 'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off' > "$work/hub/api/.env"
chmod 640 "$work/hub/api/.env"
ask_apply "$id1" $'WALL_CITY_STANDBY=on\n'
run > /dev/null
check "a file whose last line has no line end gets one before the new line, so the two can't run together" "CHORES=on|SWITCHES=on|SETTINGS_FLIP=on|DAILY_SUMMARY=off|WALL_CITY_STANDBY=on|" "$(tr '\n' '|' < "$work/hub/api/.env")"
check "whatever permissions it had are kept" "640" "$(stat -c %a "$work/hub/api/.env")"

fresh
apply_env $'API_TOKEN=secret-value-123\nDAILY_SUMMARY=off\nMORNING=on'
cp -p "$work/hub/api/.env" "$work/before.env"
ask_apply "$id1" $'DAILY_SUMMARY=on\nWALL_CITY_STANDBY=on\nMORNING=off\n'
DOCKER_FAIL="up -d" run > /dev/null
check "if the API doesn't come back, the whole old file is put back, byte for byte" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
check "with its permissions" "600" "$(stat -c %a "$work/hub/api/.env")"
check "and the API is started again with it" "2" "$(grep -c 'up -d --no-deps --force-recreate --wait api' "$work/docker.log")"
check_has "the chore fails with the put-back's exit code" '"job":"switches-apply","state":"done","exit":70' "$(result "$id1")"
check_has "saying so" "the API didn't come back, so api/.env was put back as it was, every line" "$(cat "$work/hub/chores/results/$id1.out")"
check "and the kept copy is gone" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"

fresh
apply_env $'DAILY_SUMMARY=off'
cat > "$work/bin/docker-peek" <<'FAKE'
#!/bin/bash
stat -c '%a %n' "$PWD"/api/.env.kept.* "$PWD"/api/.env.switch.* > "$(dirname "$DOCKER_LOG")/peek" 2> /dev/null
grep -c -x 'DAILY_SUMMARY=off' "$PWD"/api/.env.kept.* >> "$(dirname "$DOCKER_LOG")/peek" 2>&1
exit 0
FAKE
chmod +x "$work/bin/docker-peek"
mv "$work/bin/docker" "$work/bin/docker-real"
cp "$work/bin/docker-peek" "$work/bin/docker"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
mv "$work/bin/docker-real" "$work/bin/docker"
check_has "while the API restarts, the old file is kept beside the new one, readable by its owner only" "600 $work/hub/api/.env.kept." "$(cat "$work/peek")"
check "there is exactly that one copy, and it holds the old line" "2" "$(wc -l < "$work/peek" | tr -d ' ')"
check "holding the old line" "1" "$(tail -n 1 "$work/peek")"
check "and it's removed once the API is back" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"

fresh
apply_env $'DAILY_SUMMARY=off'
printf 'API_TOKEN=left-from-a-killed-run\n' > "$work/hub/api/.env.switch.AbC123"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
check "a copy left by a run that was killed part-way is cleared at the next one" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"

fresh
apply_env $'DAILY_SUMMARY=on\nMORNING=off'
ask_apply "$id1" $'DAILY_SUMMARY=on\nMORNING=off\n'
run > /dev/null
check "a list that's all already that way changes nothing" "DAILY_SUMMARY=on MORNING=off" "$(apply_rest)"
check "and restarts nothing" "" "$(cat "$work/docker.log")"
check_has "and says so" "every one was already that way, so nothing was changed" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
apply_env $'DAILY_SUMMARY=on\nMORNING=off'
ask_apply "$id1" $'DAILY_SUMMARY=on\nMORNING=on\n'
run > /dev/null
check "one that's already that way is left, the rest still change" "DAILY_SUMMARY=on MORNING=on" "$(apply_rest)"
check_has "and the output says which" "already that way in api/.env: DAILY_SUMMARY" "$(cat "$work/hub/chores/results/$id1.out")"
check "with one restart" "1" "$(grep -c 'up -d' "$work/docker.log")"

apply_refused() {
  local name="$1" list="$2" why="$3"
  fresh
  apply_env $'DAILY_SUMMARY=off\nTALK=off\nLOGIN_GUARD=on\nGMAIL=off'
  cp -p "$work/hub/api/.env" "$work/before.env"
  printf '%b' "switches-apply\n$list" > "$work/hub/chores/requests/$id1.job"
  (cd "$work/hub" && run > /dev/null)
  check "$name: api/.env is left exactly as it was" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
  check "$name: docker isn't touched" "" "$(cat "$work/docker.log")"
  check_has "$name: the runner refuses it and says why" "\"job\":\"switches-apply\",\"state\":\"refused\",\"why\":\"$why\"" "$(result "$id1")"
  check "$name: nothing is left behind" "" "$(ls -A "$work/hub/chores/requests")$(ls -A "$work/hub/chores/results" | grep '^\.request-')$(ls -A "$work/hub/api" | grep -v '^\.env$')$(ls "$work/hub" | grep -v -x -e api -e chores -e host)"
}

apply_refused "a name that isn't on the runner's list" 'DAILY_SUMMARY=on\nLOGIN_GUARD=off\n' "line 3 of the list names something the phone can't change"
for name in API_TOKEN CHORES SWITCHES SETTINGS SETTINGS_FLIP LOCKDOWN WALL_GLOW DEALS_AI NOT_A_THING; do
  apply_refused "$name" "$name=off\n" "line 2 of the list names something the phone can't change"
done
apply_refused "switching on one the phone only switches off" 'DAILY_SUMMARY=on\nTALK=on\n' "TALK can only be switched off from the phone"
apply_refused "switching on another of those" 'GMAIL=on\n' "GMAIL can only be switched off from the phone"
apply_refused "a name twice" 'DAILY_SUMMARY=on\nMORNING=off\nDAILY_SUMMARY=off\n' "DAILY_SUMMARY is in the list twice"
apply_refused "no changes at all" '' "the list had no changes in it"
phone_list() { { sed -n -E 's/^apply_both="([A-Z0-9_ ]+)"$/\1/p' "$script" | tr ' ' '\n' | sed 's/$/=on/'; sed -n -E 's/^apply_off_only="([A-Z0-9_ ]+)"$/\1/p' "$script" | tr ' ' '\n' | sed 's/$/=off/'; } | head -n "$1"; }
apply_refused "more than 20 changes" "$(phone_list 21 | sed 's/$/\\n/' | tr -d '\n')" "the list had more than 20 changes"
fresh
apply_env $'DAILY_SUMMARY=off'
printf 'switches-apply\n%s\n' "$(phone_list 20)" > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "exactly 20 changes are taken" '"job":"switches-apply","state":"done","exit":0' "$(result "$id1")"
check "and every one is in api/.env once" "20" "$(phone_list 20 | while read -r line; do [ "$(grep -c "^${line%%=*}=" "$work/hub/api/.env")" = 1 ] && grep -x "$line" "$work/hub/api/.env"; done | wc -l | tr -d ' ')"
apply_refused "a value that isn't on or off" 'DAILY_SUMMARY=maybe\n' "line 2 of the list isn't NAME=on or NAME=off"
apply_refused "a name in small letters" 'daily_summary=on\n' "line 2 of the list isn't NAME=on or NAME=off"
apply_refused "a name with nothing after it" 'DAILY_SUMMARY\n' "line 2 of the list isn't NAME=on or NAME=off"
apply_refused "a value with no name" '=on\n' "line 2 of the list isn't NAME=on or NAME=off"
apply_refused "an empty line in the middle" 'DAILY_SUMMARY=on\n\nMORNING=off\n' "line 3 of the list isn't NAME=on or NAME=off"
apply_refused "a second value on a line" 'DAILY_SUMMARY=on=off\n' "line 2 of the list isn't NAME=on or NAME=off"
apply_refused "a last line with no line end" 'DAILY_SUMMARY=on' "the list of changes didn't end with a whole line"
for bad in 'DAILY_SUMMARY = on\n' 'DAILY_SUMMARY=on;touch pwned\n' 'DAILY_SUMMARY=on$(touch pwned)\n' 'DAILY_SUMMARY=`touch pwned`\n' 'DAILY_SUMMARY=on\r\n' 'DAILY_SUMMARY=on\0\n' 'DAILY_SUMMARY=on\t\n' '../DAILY_SUMMARY=on\n' 'DAILY_SUMMARY=on|touch pwned\n' "DAILY_SUMMARY='on'\n" 'DAILY_SUMMARY="on"\n' 'DAILY_SUMMARY=on\\\n' 'DAILY_SUMMARY=on #\n' 'R\xc3\x89MINDERS=on\n' '*=on\n'; do
  apply_refused "a list with a character outside letters, digits, _, = and - ($bad)" "$bad" "the list of changes had a character that isn't a letter, a digit, _, = or -"
done
check "and nothing a list held was ever run" "" "$(find "$work" -name pwned)"

fresh
apply_env $'DAILY_SUMMARY=off'
{ printf 'switches-apply\n'; for i in $(seq 1 20); do printf 'DAILY_SUMMARY=on\n'; done; printf '%0800d\n' 0; } > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "a list over 1024 bytes is refused as too long, like any other request over its limit" '"state":"refused","why":"the request was too long"' "$(result "$id1")"
check "and changes nothing" "DAILY_SUMMARY=off" "$(apply_rest)"

fresh
apply_env $'DAILY_SUMMARY=off'
cat > "$work/bin/head" <<'FAKE'
#!/bin/bash
if [ "$1 $2" = "-c 1025" ]; then
  for held in "$HOME_HUB_DIR"/chores/results/.request-*; do
    [ -f "$held" ] && { printf 'switches-apply\nDAILY_SUMMARY=on\n'; for i in $(seq 1 100); do printf 'MORNING=off\n'; done; } > "$held"
  done
fi
PATH="${PATH#*:}" exec head "$@"
FAKE
chmod +x "$work/bin/head"
ask_apply "$id1" $'MORNING=off\n'
run > /dev/null
rm -f "$work/bin/head"
check_has "a list that grows past 1024 bytes after its size was checked (its writer can keep the file open) is refused as too long when it's copied, by the copy's own size" '"job":"switches-apply","state":"refused","why":"the list of changes was too long"' "$(result "$id1")"
check "and changes nothing" "DAILY_SUMMARY=off" "$(apply_rest)"
check "and the API isn't restarted" "" "$(cat "$work/docker.log" 2> /dev/null)"
check "and the copy is gone afterwards" "" "$(ls -A "$work/hub/chores/results" | grep '^\.apply-')"

fresh
apply_env $'DAILY_SUMMARY=off'
printf 'rebuild-api\n%s\n' "DAILY_SUMMARY=on DAILY_SUMMARY=on DAILY_SUMMARY=on DAILY_SUMMARY=on DAILY_SUMMARY=on DAILY_SUMMARY=on" > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "only this job gets the longer limit: any other job over 64 bytes is still refused" '"state":"refused","why":"the request was too long"' "$(result "$id1")"
check "and runs nothing" "" "$(cat "$work/docker.log")"

fresh
apply_env $'DAILY_SUMMARY=off'
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
touch -d '3 hours ago' "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "a list that's waited more than 2 minutes is refused like any other request" '"state":"refused","why":"the request had waited more than 2 minutes' "$(result "$id1")"
check "and changes nothing" "DAILY_SUMMARY=off" "$(apply_rest)"

for env in $'CHORES=on\nSWITCHES=on\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=off\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP="on"\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on # yes\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\nSETTINGS_FLIP=off\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\nexport SETTINGS_FLIP=off\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\n SETTINGS_FLIP : off\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=off\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n' $'CHORES=on\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n' $'CHORES=on\nCHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n' $'CHORES="on"\nSWITCHES=on\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n' $'CHORES=on\nSWITCHES=on\nSWITCHES\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n'; do
  fresh
  raw_env "$env"
  ask_apply "$id1" $'DAILY_SUMMARY=on\n'
  run > /dev/null
  check "unless api/.env says CHORES=on, SWITCHES=on and SETTINGS_FLIP=on, each exactly once and in no other spelling, the runner itself refuses the list ($(printf '%s' "$env" | tr '\n' ' '))" "$(printf '%s' "$env" | tr '\n' ' ')" "$(tr '\n' ' ' < "$work/hub/api/.env")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
  check_has "saying why" "api/.env doesn't say CHORES=on, SWITCHES=on and SETTINGS_FLIP=on, each exactly once" "$(cat "$work/hub/chores/results/$id1.out")"
  check_has "with its own exit code" '"exit":71' "$(result "$id1")"
done

fresh
raw_env $'SWITCHES=on\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n'
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
check_has "with no CHORES line at all it's refused before it starts, as every chore is" '"job":"switches-apply","state":"refused","why":"chores are switched off' "$(result "$id1")"
check "and changes nothing" "SWITCHES=on SETTINGS_FLIP=on DAILY_SUMMARY=off" "$(tr '\n' ' ' < "$work/hub/api/.env" | sed 's/ $//')"

for env in $'DAILY_SUMMARY=off\nDAILY_SUMMARY=off' $'DAILY_SUMMARY=off\nDAILY_SUMMARY=on' 'DAILY_SUMMARY=off # off for now' 'DAILY_SUMMARY=no' 'DAILY_SUMMARY="off"' ' DAILY_SUMMARY=off' 'export DAILY_SUMMARY=off' 'DAILY_SUMMARY: off' 'DAILY_SUMMARY = off' 'DAILY_SUMMARY' $'DAILY_SUMMARY=off\r' 'DAILY_SUMMARY=' $'DAILY_SUMMARY=off\n  DAILY_SUMMARY : on'; do
  fresh
  apply_env "MORNING=on"$'\n'"$env"
  cp -p "$work/hub/api/.env" "$work/before.env"
  ask_apply "$id1" $'MORNING=off\nDAILY_SUMMARY=on\nWALL_CITY_STANDBY=on\n'
  run > /dev/null
  check "a name that's in api/.env twice or in another spelling refuses the whole list, the good lines too ($(printf '%s' "$env" | tr '\n\r' ' ~'))" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
  check_has "the chore says which name" "api/.env has a DAILY_SUMMARY line that isn't exactly DAILY_SUMMARY=on or DAILY_SUMMARY=off, or has it twice, so nothing was changed" "$(cat "$work/hub/chores/results/$id1.out")"
  check_has "with its own exit code" '"exit":67' "$(result "$id1")"
  check "and no copy is left" "" "$(ls -A "$work/hub/api" | grep -v '^\.env$')"
done

fresh
mkdir -p "$work/hub/api"
printf 'CHORES=on\nSWITCHES=on\nSETTINGS_FLIP=on\nDAILY_SUMMARY=off\n' > "$work/elsewhere.env"
ln -sf "$work/elsewhere.env" "$work/hub/api/.env"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
check "api/.env as a link isn't followed by the list either" "CHORES=on SWITCHES=on SETTINGS_FLIP=on DAILY_SUMMARY=off " "$(tr '\n' ' ' < "$work/elsewhere.env")"
check_has "and the chore says so" "api/.env isn't a plain file" "$(cat "$work/hub/chores/results/$id1.out")"

fresh
apply_env $'DAILY_SUMMARY=off'
chmod 500 "$work/hub/api"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
chmod 700 "$work/hub/api"
if [ "$(id -u)" != 0 ]; then
  check "if nothing can be written beside api/.env, it's left as it was" "DAILY_SUMMARY=off" "$(apply_rest)"
  check "and the API isn't restarted" "" "$(cat "$work/docker.log")"
  check_has "with its own exit code" '"exit":68' "$(result "$id1")"
fi

fresh
apply_env $'DAILY_SUMMARY=off\nMORNING=on'
chmod 640 "$work/hub/api/.env"
cp -p "$work/hub/api/.env" "$work/before.env"
ask_apply "$id1" $'DAILY_SUMMARY=on\nWALL_CITY_STANDBY=on\n'
DOCKER_FAIL="up -d" run > /dev/null
check "the file that's put back has the permissions api/.env had, not the kept copy's owner-only ones" "640 same" "$(stat -c %a "$work/hub/api/.env") $(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"

fresh
apply_env $'DAILY_SUMMARY=off\nMORNING=on'
cat > "$work/bin/tr" <<'FAKE'
#!/bin/bash
if [[ "$*" == *'A-Za-z0-9_='* ]]; then
  for held in "$HOME_HUB_DIR"/chores/results/.request-*; do
    [ -f "$held" ] && printf 'switches-apply\nMORNING=off\n' > "$held"
  done
fi
PATH="${PATH#*:}" exec tr "$@"
FAKE
chmod +x "$work/bin/tr"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
rm -f "$work/bin/tr"
check "the list is copied once before any of it is checked, so a request rewritten while the checks run (its writer can keep the file open) changes nothing: what was checked is what's done" "DAILY_SUMMARY=on MORNING=on" "$(apply_rest)"
check "and the copy is gone afterwards" "" "$(ls -A "$work/hub/chores/results" | grep '^\.apply-')"

fresh
apply_env $'DAILY_SUMMARY=off'
printf 'left by a killed run\n' > "$work/hub/chores/results/.apply-AbC123"
ask "$id1" rebuild-api
run > /dev/null
check "a copy of a list left by a run that was killed is cleared at the end of the next run" "" "$(ls -A "$work/hub/chores/results" | grep '^\.apply-')"

for env in $'DAILY_SUMMARY=off\n\xc2\xa0DAILY_SUMMARY=on' $'DAILY_SUMMARY=off\nDAILY_SUMMARY\xc2\xa0=on' $'DAILY_SUMMARY=off\n\xe2\x80\x83DAILY_SUMMARY=on' $'DAILY_SUMMARY=off\n\xc2\x85export\xc2\xa0DAILY_SUMMARY=on'; do
  fresh
  apply_env "$env"
  cp -p "$work/hub/api/.env" "$work/before.env"
  ask_apply "$id1" $'DAILY_SUMMARY=on\n'
  run > /dev/null
  check "a second line for a name behind a space that isn't a plain one (a no-break space, an em space), which Docker would read as the line that counts, refuses the list" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
  check_has "with the other-spelling exit code" '"exit":67' "$(result "$id1")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
done

for extra in $'\xc2\xa0SETTINGS_FLIP=off' $'SETTINGS_FLIP\xc2\xa0=off' $'\xe2\x80\x83SETTINGS_FLIP=off' $'\xc2\xa0CHORES=off' $'SWITCHES\xc2\xa0: off'; do
  fresh
  apply_env "DAILY_SUMMARY=off"$'\n'"$extra"
  ask_apply "$id1" $'DAILY_SUMMARY=on\n'
  run > /dev/null
  check "a later line that switches one of the three off behind a space that isn't a plain one is seen, and the list refused" "DAILY_SUMMARY=off" "$(grep -x 'DAILY_SUMMARY=o[nf]*' "$work/hub/api/.env")"
  check_has "as the three not being on" '"exit":71' "$(result "$id1")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
done
check "the list's job gives grep and sed the same plain locale whatever the server's is, so a test and the server read api/.env alike" "1" "$(sed -n '/^apply_job() {/,/^}/p' "$script" | grep -c -x '  export LC_ALL=C')"

for line in 'WIFI_NOTE="it opens here' "WIFI_NOTE='it opens here" 'WIFI_NOTE = "it opens here' 'WIFI_NOTE="the last quote is escaped\"' $'WIFI_NOTE=\xc2\xa0"behind a no-break space' 'export WIFI_NOTE="it opens here'; do
  fresh
  apply_env "DAILY_SUMMARY=off"$'\n'"$line"$'\nand closes here"'
  cp -p "$work/hub/api/.env" "$work/before.env"
  ask_apply "$id1" $'DAILY_SUMMARY=on\n'
  run > /dev/null
  check "a line that opens a quote and doesn't close it (Docker reads the lines after it as part of one value) refuses the list" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
  check_has "saying so" "api/.env has a line that opens a quote and doesn't close it" "$(cat "$work/hub/chores/results/$id1.out")"
  check "and docker isn't touched" "" "$(cat "$work/docker.log")"
done
fresh
apply_env $'DAILY_SUMMARY=off\nWIFI_NOTE="closed on its own line"\nOTHER=\'closed too\'\nPLAIN=it\'s\nSOME_KEY="ends in equals=="\nSAID="he said \\"hi\\""\nLIST={"a":"b"}\nODD=(it\'s'
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
check_has "quotes that close on their own line (a value ending in = inside them, an escaped quote inside them), or an apostrophe inside a value that doesn't start with a quote, are fine" '"state":"done","exit":0' "$(result "$id1")"

fresh
apply_env $'DAILY_SUMMARY=off\nTRAINS_FROM=AAA'
cp -p "$work/hub/api/.env" "$work/before.env"
mv "$work/bin/docker" "$work/bin/docker-real"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "$PWD :: $*" >> "$DOCKER_LOG"
sed 's/^TRAINS_FROM=AAA$/TRAINS_FROM=BBB/' "$PWD/api/.env" > "$PWD/api/edited" && cat "$PWD/api/edited" > "$PWD/api/.env" && rm -f "$PWD/api/edited"
printf 'LOGIN_GUARD=on\n' >> "$PWD/api/.env"
exit 3
FAKE
chmod +x "$work/bin/docker"
ask_apply "$id1" $'DAILY_SUMMARY=on\nWALL_CITY_STANDBY=on\n'
run > /dev/null
mv "$work/bin/docker-real" "$work/bin/docker"
check "if something else changed api/.env while the API was restarting, the old file is not put back over that change" "CHORES=on SWITCHES=on SETTINGS_FLIP=on DAILY_SUMMARY=on TRAINS_FROM=BBB WALL_CITY_STANDBY=on LOGIN_GUARD=on" "$(tr '\n' ' ' < "$work/hub/api/.env" | sed 's/ $//')"
check_has "the chore says so" "api/.env was changed by something else while it was restarting, so it wasn't put back: the file as it was before the list is kept beside it as .env.kept." "$(cat "$work/hub/chores/results/$id1.out")"
check_has "with the exit code for a file that needs looking at" '"exit":69' "$(result "$id1")"
kept=$(ls -A "$work/hub/api" | grep '^\.env\.kept\.')
check "the file as it was is kept, readable by its owner only, and holds the old lines" "600 same" "$(stat -c %a "$work/hub/api/$kept") $(cmp -s "$work/before.env" "$work/hub/api/$kept" && echo same)"
check "and the API isn't started a second time on a file nobody checked" "1" "$(grep -c 'up -d' "$work/docker.log")"

: > "$work/docker.log"
cp -p "$work/hub/api/.env" "$work/before.env"
ask_apply "$id2" $'MORNING=on\n'
run > /dev/null
check "while a kept copy from a run that didn't finish is beside api/.env, the next list is refused, not run on top of it" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
check_has "saying what to do" "a copy of api/.env from a run that didn't finish is beside it (its name starts .env.kept.), so nothing was changed: check api/.env is as you want it, then delete the copy" "$(cat "$work/hub/chores/results/$id2.out")"
check_has "with its exit code" '"exit":68' "$(result "$id2")"
check "the copy is still there, not deleted without a word" "$kept" "$(ls -A "$work/hub/api" | grep '^\.env\.kept\.')"
check "and docker isn't touched" "" "$(cat "$work/docker.log")"
rm -f "$work/hub/chores/results/"*.json
ask "$id2" switch-off-daily-summary
run > /dev/null
check "a switch chore doesn't delete the kept copy either" "$kept" "$(ls -A "$work/hub/api" | grep '^\.env\.kept\.')"

fresh
apply_env $'DAILY_SUMMARY=off'
mv "$work/bin/docker" "$work/bin/docker-real"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "$PWD :: $*" >> "$DOCKER_LOG"
kill -9 "$(ps -o ppid= -p "$PPID" | tr -d ' ')"
exit 0
FAKE
chmod +x "$work/bin/docker"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
mv "$work/bin/docker-real" "$work/bin/docker"
kept=$(ls -A "$work/hub/api" | grep '^\.env\.kept\.')
check "a run killed while the API restarts leaves the new line and the kept copy, which holds the old one" "DAILY_SUMMARY=on 1" "$(apply_rest) $(grep -c -x 'DAILY_SUMMARY=off' "$work/hub/api/$kept")"
: > "$work/docker.log"
cp -p "$work/hub/api/.env" "$work/before.env"
ask_apply "$id2" $'MORNING=on\n'
run > /dev/null
check "the next list after a killed run is refused and the copy kept, so the unchecked change isn't buried under another" "same $kept" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same) $(ls -A "$work/hub/api" | grep '^\.env\.kept\.')"
check_has "saying what to do" "check api/.env is as you want it, then delete the copy" "$(cat "$work/hub/chores/results/$id2.out")"
check "and docker isn't touched" "" "$(cat "$work/docker.log")"

fresh
apply_env $'API_TOKEN=secret-value-123\nDAILY_SUMMARY=off'
cp -p "$work/hub/api/.env" "$work/before.env"
cat > "$work/bin/sed" <<'FAKE'
#!/bin/bash
if [ "$1" = -E ] && [ "$2" = -e ]; then
  PATH="${PATH#*:}" sed "$@" | PATH="${PATH#*:}" sed 's/^API_TOKEN=.*$/API_TOKEN=changed-by-a-fault/'
  exit 0
fi
PATH="${PATH#*:}" exec sed "$@"
FAKE
chmod +x "$work/bin/sed"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
rm -f "$work/bin/sed"
check "if the edit ever changed a line that wasn't asked for, the new file is thrown away and api/.env left as it was" "same" "$(cmp -s "$work/before.env" "$work/hub/api/.env" && echo same)"
check_has "saying so" "the new api/.env would have differed in more than the lines asked for, so nothing was changed" "$(cat "$work/hub/chores/results/$id1.out")"
check "with no restart and nothing left beside it" "" "$(cat "$work/docker.log")$(ls -A "$work/hub/api" | grep -v '^\.env$')"

fresh
apply_env $'DAILY_SUMMARY=off'
cat > "$work/bin/grep" <<'FAKE'
#!/bin/bash
last="${!#}"
if [[ " $* " == *" -x "* ]] && [[ "$last" == api/.env.switch.* ]] && [ ! -e "$PWD/api/edited-once" ]; then
  : > "$PWD/api/edited-once"
  printf 'LOGIN_GUARD=on\n' >> "$PWD/api/.env"
fi
PATH="${PATH#*:}" exec grep "$@"
FAKE
chmod +x "$work/bin/grep"
ask_apply "$id1" $'DAILY_SUMMARY=on\n'
run > /dev/null
rm -f "$work/bin/grep" "$work/hub/api/edited-once"
check "if something else changes api/.env between the runner reading it and writing it, the runner's copy isn't written over that change" "CHORES=on SWITCHES=on SETTINGS_FLIP=on DAILY_SUMMARY=off LOGIN_GUARD=on" "$(tr '\n' ' ' < "$work/hub/api/.env" | sed 's/ $//')"
check_has "saying so" "api/.env was changed by something else while the list was being worked out, so nothing was changed: ask again" "$(cat "$work/hub/chores/results/$id1.out")"
check "with no restart and nothing left beside it" "" "$(cat "$work/docker.log")$(ls -A "$work/hub/api" | grep -v '^\.env$')"

registry="$here/../api/src/modules/settings/registry.ts"
hub_both=$(grep 'phone: "both" },$' "$registry" | sed -n -E 's/^  \{ key: "([A-Z0-9_]+)",.*$/\1/p' | tr '\n' ' ' | sed 's/ $//')
hub_off_only=$(grep 'phone: "off-only" },$' "$registry" | sed -n -E 's/^  \{ key: "([A-Z0-9_]+)",.*$/\1/p' | tr '\n' ' ' | sed 's/ $//')
check "every setting in the hub's list has a rule for the phone" "$(grep -c '^  { key: "' "$registry")" "$(grep -c -E 'phone: "(both|off-only|desk)" \},$' "$registry")"
registry_both=$(grep -c '^  { key: ".* phone: "both"' "$registry")
check "the hub's list has settings the phone switches both ways, and every one of them was read" "$registry_both yes" "$(wc -w <<< "$hub_both" | tr -d ' ') $([ "$registry_both" -gt 0 ] && echo yes)"
check "and the runner's own list of them is the same, in the same order" "$hub_both" "$(sed -n -E 's/^apply_both="([A-Z0-9_ ]+)"$/\1/p' "$script")"
check "the hub's list has settings the phone only switches off" "yes" "$([ "$(wc -w <<< "$hub_off_only")" -gt 50 ] && echo yes)"
check "and the runner's own list of those is the same too" "$hub_off_only" "$(sed -n -E 's/^apply_off_only="([A-Z0-9_ ]+)"$/\1/p' "$script")"
for name in PROJECTOR; do
  check "$name is only ever switched off from the phone, since its other half is Jarvis's and was only switched on at the desk" "apply_off_only" "$(sed -n -E 's/^(apply_both|apply_off_only)="([A-Z0-9_ ]+)"$/\1 \2 /p' "$script" | grep " $name " | cut -d" " -f1)"
done
built_in=$(sed -n '/^export const builtInHub/,/^] as const;$/p' "$here/../api/src/built-in.ts" | grep -oE '"[A-Z0-9_]+"' | tr -d '"')
check "the hub has its list of what's built in" "107" "$(wc -w <<< "$built_in" | tr -d ' ')"
check "and nothing built in is in any of the runner's lists, so no chore writes a line that does nothing" "" "$(for name in $built_in; do sed -n -E 's/^(switches|apply_both|apply_off_only)="([A-Z0-9_ ]+)"$/ \2 /p' "$script" | grep -q " $name " && printf '%s ' "$name"; done)"
for name in CHORES SWITCHES SETTINGS_FLIP LOGIN_GUARD LOGIN_SESSIONS LOCKDOWN DEALS_AI LAB; do
  check "$name is in neither of the runner's lists" "0" "$(sed -n -E 's/^apply_(both|off_only)="([A-Z0-9_ ]+)"$/ \2 /p' "$script" | grep -c " $name ")"
done
check "no name is in both lists" "" "$(sed -n -E 's/^apply_(both|off_only)="([A-Z0-9_ ]+)"$/\2/p' "$script" | tr ' ' '\n' | sort | uniq -d)"
hub_most=$(sed -n -E 's/^export const applyMost = ([0-9]+);$/\1/p' "$here/../api/src/modules/chores/chores.ts")
check "the runner takes as many changes as the hub sends at most" "$hub_most" "$(sed -n -E 's/^apply_most=([0-9]+)$/\1/p' "$script")"
check "and its byte limit fits the longest list the hub could write" "yes" "$([ $((15 + hub_most * 46)) -le "$(sed -n -E 's/^apply_bytes=([0-9]+)$/\1/p' "$script")" ] && echo yes)"
check_has "the hub's name for the job is the runner's" 'export const applyJob = "switches-apply";' "$(cat "$here/../api/src/modules/chores/chores.ts")"

hub_switches=$(sed -n '/^export const switchKeys/,/^};/p' "$here/../api/src/config.ts" | sed -n -E 's/^  [a-zA-Z]+: "([A-Z_]+)",$/\1/p' | tr '\n' ' ' | sed 's/ $//')
check "the hub has its switch list" "9" "$(wc -w <<< "$hub_switches" | tr -d ' ')"
check "and the runner's list is the same, in the same order" "$hub_switches" "$(sed -n -E 's/^switches="([A-Z_ ]+)"$/\1/p' "$script")"
hub_by_hand=$(sed -n '/^export const switchKeys/,/^};/p' "$here/../api/src/config.ts" | sed -n -E 's/^  ([a-zA-Z]+): "([A-Z_]+)",$/\1 \2/p' | while read -r feature key; do
  way=$(sed -n '/^export const flipRules/,/^};/p' "$here/../api/src/modules/settings/flip.ts" | sed -n -E "s/^  ${feature}: \{ way: \"([a-z-]+)\".*$/\1/p")
  [ "$way" = both ] || printf '%s ' "$key"
done | sed 's/ $//')
check "the hub has main switches the phone can't switch on" "yes" "$([ "$(wc -w <<< "$hub_by_hand")" -ge 3 ] && echo yes)"
check "and the runner's main switches that aren't in its list of those the phone switches both ways are the same, in the same order" "$hub_by_hand" "$(runner_both=$(sed -n -E 's/^apply_both="([A-Z0-9_ ]+)"$/\1/p' "$script"); for key in $(sed -n -E 's/^switches="([A-Z_ ]+)"$/\1/p' "$script"); do [[ " $runner_both " == *" $key "* ]] || printf '%s ' "$key"; done | sed 's/ $//')"
check "and Jarvis's own list, which words his yes question, is the same" "$hub_by_hand" "$(sed -n -E 's/^export const switchesOnByHand = \[(.*)\];$/\1/p' "$here/../jarvis/src/hub-tools.ts" | tr -d '",')"
check "and each of the others is one the phone switches both ways" "" "$(for key in $hub_switches; do [[ " $hub_by_hand " == *" $key "* ]] || grep -q "^  { key: \"$key\",.* phone: \"both\" },$" "$registry" || printf '%s ' "$key"; done)"

for job in rebuild-api run-tests pull-images image-digests explain session-start-docker restart-jellyfin runner-can; do
  for env in '' 'CHORES=off\nSESSIONS=on\n' 'SESSIONS=on\n' '#CHORES=on\nSESSIONS=on\n'; do
    fresh
    sessions_ok
    printf "$env" > "$work/hub/api/.env"
    ask "$id1" "$job"
    output=$(run)
    check "$job is refused by the runner itself when api/.env doesn't say CHORES=on ($(printf "$env" | tr '\n' ' ')), so a request left in the folder, or written by an API that hasn't restarted since the switch went off, does nothing" "{\"id\":\"$id1\",\"job\":\"$job\",\"state\":\"refused\",\"why\":\"chores are switched off: api/.env doesn't say CHORES=on\",|||" "$(result "$id1" | sed 's/"endedAt.*//')|$(cat "$work/docker.log")|$(cat "$work/tmux.log")|$(ls "$work/hub/chores/requests")"
    check_has "and the log says why" "request $id1 refused: api/.env doesn't say CHORES=on" "$output"
  done
done
fresh
rm "$work/hub/api/.env"
ask "$id1" rebuild-api
run > /dev/null
check_has "with no api/.env at all, the same" '"state":"refused","why":"chores are switched off' "$(result "$id1")"
for env in 'CHORES=on\n' 'CHORES=on\nSESSIONS=off\n'; do
  fresh
  sessions_ok
  printf "$env" > "$work/hub/api/.env"
  ask "$id1" session-start-docker
  output=$(run)
  check "a session job needs SESSIONS=on in api/.env as well ($(printf "$env" | tr '\n' ' '))" "{\"id\":\"$id1\",\"job\":\"session-start-docker\",\"state\":\"refused\",\"why\":\"sessions are switched off: api/.env doesn't say SESSIONS=on\",|" "$(result "$id1" | sed 's/"endedAt.*//')|$(cat "$work/tmux.log")"
done
fresh
printf 'export CHORES = "on"\n' > "$work/hub/api/.env"
ask "$id1" rebuild-api
run > /dev/null
check_has "the line is read the way the lockdown check reads api/.env, so export, spaces and quotes are fine" '"state":"done"' "$(result "$id1")"

restart_ts="$here/../api/src/modules/chores/restart.ts"
restarts=$(sed -n 's/^restart_services="\(.*\)"$/\1/p' "$script")
check "the runner restarts only these" "homepage kuma jellyfin qbittorrent prowlarr sonarr radarr byparr seerr beszel beszel-agent" "$restarts"
check "the hub's list is the runner's, in the same order" "$restarts" "$(sed -n 's/^  { service: "\([a-z0-9-]*\)", name: ".*" },$/\1/p' "$restart_ts" | paste -sd ' ')"
check "the tools' list is the runner's too" "$restarts" "$(sed -n 's/^export const restartServices = \[\(.*\)\] as const;$/\1/p' "$here/../mcp/src/restart-tools.ts" | tr -d '",')"
check "and Jarvis's" "$restarts" "$(sed -n 's/^export const restartNames: .* = { \(.*\) };$/\1/p' "$here/../jarvis/src/restart-tools.ts" | grep -oE '(^|, )("[a-z-]+"|[a-z]+):' | tr -d '", :' | paste -sd ' ')"
services=$(awk '/^services:/ { on = 1; next } /^[a-z]/ { on = 0 } on && /^  [a-z][a-z0-9-]*:$/ { print substr($1, 1, length($1) - 1) }' "$here/../docker-compose.yaml")
never=$(sed -n 's/^export const neverRestarted = \[\(.*\)\] as const;$/\1/p' "$restart_ts" | tr -d '",')
check "every service in the compose file is on the list, or named in the hub as one that's never restarted" "$(sort <<< "$services" | paste -sd ' ')" "$(tr ' ' '\n' <<< "$restarts $never" | sort | paste -sd ' ')"
for service in $restarts; do
  fresh
  ask "$id1" "restart-$service"
  HOME_HUB_RESTART_SETTLE=0 run > /dev/null
  check "restart-$service restarts that one app and looks whether it's running, and nothing else" "$work/hub :: compose --ansi never restart $service
$work/hub :: compose --ansi never ps --status running -q $service" "$(cat "$work/docker.log")"
  check_has "and says so" "\"job\":\"restart-$service\",\"state\":\"done\",\"exit\":0" "$(result "$id1")"
  check_has "with 4 minutes at most" '"limitSeconds":240}' "$(result "$id1")"
done
for service in api caddy adguard jarvis ears whisper openwakeword kokoro piper mcp openscad blender; do
  fresh
  ask "$id1" "restart-$service"
  output=$(run)
  check "restart-$service is never run" "" "$(cat "$work/docker.log")"
  check_has "$service is refused, by name" "\"job\":\"restart-$service\",\"state\":\"refused\",\"why\":\"that app isn't on the runner's list of ones it restarts\"" "$(result "$id1")"
  check_has "and the log says why" "request $id1 refused: an app that isn't on the list of ones it restarts" "$output"
done
for job in 'restart-jellyfin;id' 'restart-$(id)' 'restart-JELLYFIN' 'restart-' 'restart-jellyfin api' 'restart-*' 'restart' 'restart---help' ' restart-jellyfin'; do
  fresh
  ask "$id1" "$job"
  run > /dev/null
  check "\"$job\" runs nothing" "" "$(cat "$work/docker.log")"
  check_has "and is refused" '"state":"refused"' "$(result "$id1")"
done
fresh
ask "$id1" restart-jellyfin
DOCKER_FAIL=" restart " HOME_HUB_RESTART_SETTLE=0 run > /dev/null
check "a restart that fails is passed on, and it isn't asked for again" "$work/hub :: compose --ansi never restart jellyfin" "$(cat "$work/docker.log")"
check_has "with its exit code" '"state":"done","exit":3' "$(result "$id1")"
cat > "$work/bin/sleep" <<'FAKE'
#!/bin/bash
echo "$*" >> "$(dirname "$DOCKER_LOG")/slept"
FAKE
chmod +x "$work/bin/sleep"
fresh
rm -f "$work/slept"
ask "$id1" restart-jellyfin
run > /dev/null
check "left to itself it waits 20 seconds before looking whether the app is running, so one that falls over at once isn't called back" "20" "$(cat "$work/slept" 2> /dev/null)"
check_has "and then says so" '"state":"done","exit":0' "$(result "$id1")"
rm -f "$work/bin/sleep" "$work/slept"
cat > "$work/bin/docker.quiet" <<'FAKE'
#!/bin/bash
echo "$PWD :: $*" >> "$DOCKER_LOG"
exit 0
FAKE
chmod +x "$work/bin/docker.quiet"
mv "$work/bin/docker" "$work/bin/docker.kept"
cp "$work/bin/docker.quiet" "$work/bin/docker"
fresh
ask "$id1" restart-sonarr
HOME_HUB_RESTART_SETTLE=0 run > /dev/null
check_has "an app that isn't running after its restart is a failure, never called back up" '"state":"done","exit":76' "$(result "$id1")"
check_has "in words" "sonarr was restarted but isn't running" "$(cat "$work/hub/chores/results/$id1.out")"
mv -f "$work/bin/docker.kept" "$work/bin/docker"
check "nothing in a restart ever starts, builds or recreates anything" "0" "$(sed -n '/^restart_job() {/,/^}/p' "$script" | grep -cE 'compose .* (up|run|build|pull|down|start|rm|exec)( |$)')"

can="$work/hub/chores/results/runner-can.json"
fresh
ask "$id1" runner-can
run > /dev/null
check "asked what it can do, the runner touches nothing" "" "$(cat "$work/docker.log")"
check "and writes the apps it can restart, for the hub" "$restarts" "$(python3 -I -c 'import json,sys; print(" ".join(json.load(sys.stdin)["restart"]))' < "$can")"
check_has "and the request ends well" '"job":"runner-can","state":"done","exit":0' "$(result "$id1")"
check "the file is its owner's only, as every result is" "600" "$(stat -c %a "$can")"
fresh
run > /dev/null
check "run by hand with nothing asked for, it writes it too, so the hub knows a new copy is in" "yes" "$([ -s "$can" ] && echo yes)"
ask "$id1" rebuild-api
run > /dev/null
check "and pruning old results leaves it" "yes" "$([ -s "$can" ] && echo yes)"

mem="$work/hub/chores/results/memory-use.json"
disk="$work/hub/chores/results/disk-use.json"
real_du=$(command -v du)
mv "$work/bin/docker" "$work/bin/docker.kept"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "$PWD :: $*" >> "$DOCKER_LOG"
if [ -e "/proc/$$/fd/9" ]; then echo "the runner's lock is open in docker" >> "$DOCKER_LOG.lock"; fi
if [ -n "${DOCKER_SLEEP:-}" ]; then sleep "$DOCKER_SLEEP"; fi
case "$*" in
  "stats --no-stream --format json") cat "$USE_SAYS/stats" ;;
  "system df --format json") cat "$USE_SAYS/df" ;;
  *) exit 9 ;;
esac
exit "${USE_EXIT:-0}"
FAKE
cat > "$work/bin/du" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$USE_SAYS/du.log"
if [ -n "${DU_SLOW:-}" ] && [[ "${*: -1}" == *"$DU_SLOW" ]]; then
  if [ -n "${DU_FIRST:-}" ]; then printf '4096\t%s\0' "$DU_FIRST"; fi
  sleep 8
fi
"$REAL_DU" "$@"
status=$?
if [ -n "${DU_UNREAD:-}" ] && [[ "$*" == *" $DU_UNREAD"* ]]; then
  echo "du: cannot read directory '$DU_UNREAD/private': ${DU_WHY:-Permission denied}" >&2
  exit 1
fi
exit "$status"
FAKE
chmod +x "$work/bin/docker" "$work/bin/du"
export USE_SAYS="$work/says" REAL_DU="$real_du"

use_fresh() {
  fresh
  rm -rf "$work/says" "$work/house" "$work/docker.log.lock"
  mkdir -p "$work/says" "$work/house/media/library/movies" "$work/house/media/library/tv" "$work/house/media/downloads/torrents"
  printf 'HUB_HOME=%s\n' "$work/house" > "$work/hub/.env"
  printf '%s\n' '{"Name":"api","MemUsage":"101.5MiB / 7.6GiB"}' '{"Name":"kokoro","MemUsage":"1.25GiB / 7.6GiB"}' '{"Name":"caddy","MemUsage":"512KiB / 7.6GiB"}' > "$work/says/stats"
  printf '%s\n' '{"Active":"2","Reclaimable":"30.12MB (18%)","Size":"163.2MB","TotalCount":"5","Type":"Images"}' '{"Active":"2","Reclaimable":"0B (0%)","Size":"8.192kB","TotalCount":"2","Type":"Containers"}' '{"Active":"0","Reclaimable":"0B","Size":"1.5GB","TotalCount":"0","Type":"Local Volumes"}' '{"Active":"0","Reclaimable":"145.1MB","Size":"299MB","TotalCount":"15","Type":"Build Cache"}' > "$work/says/df"
}

use_read() {
  python3 -I -c 'import json, sys
d = json.load(open(sys.argv[1]))
print(eval(sys.argv[2], {"d": d, "f": {one["id"]: one for one in d.get("folders", [])}}))' "$1" "$2" 2>&1
}

bytes_of() {
  "$real_du" -x -s -B1 "$@" | tail -n 1 | cut -f 1
}

fill() {
  mkdir -p "${1%/*}"
  head -c "$2" /dev/zero | tr '\0' 'x' > "$1"
}

use_fresh
ask "$id1" memory-use
run > /dev/null
check "memory-use asks Docker one fixed thing" "$work/hub :: stats --no-stream --format json" "$(cat "$work/docker.log")"
check "and writes each running app's memory in bytes, biggest first" "[('kokoro', 1342177280), ('api', 106430464), ('caddy', 524288)]" "$(use_read "$mem" '[(a["name"], a["bytes"]) for a in d["apps"]]')"
check "with when it was measured and nothing else" "['apps', 'at'] True" "$(use_read "$mem" 'sorted(d), len(d["at"]) == 20 and d["at"].endswith("Z")' | tr -d '()' | sed "s/, True/ True/")"
check "the file is its owner's only" "600" "$(stat -c %a "$mem")"
check_has "it ends well, inside 30 seconds" '"job":"memory-use","state":"done","exit":0' "$(result "$id1")"
check_has "which is its limit" '"limitSeconds":30}' "$(result "$id1")"
check_lacks "and no app's name is in the output" "kokoro" "$(cat "$work/hub/chores/results/$id1.out")"
check "and Docker isn't handed the runner's lock" "no" "$([ -e "$work/docker.log.lock" ] && echo yes || echo no)"

use_fresh
mkdir "$work/measured"
measure() {
  (cd "$work" && PATH="$work/bin:$PATH" HOME="$work/home" HOME_HUB_DIR="$work/hub" DOCKER_LOG="$work/docker.log" bash "$script" measure "$@" > /dev/null 2>&1)
  echo $?
}
check "asked by Claude's page's script, it measures into the folder it's given, with no request and no result" "0|0|600|no|no" "$(measure memory-use "$work/measured")|$(measure disk-use "$work/measured")|$(stat -c %a "$work/measured/memory-use.json" "$work/measured/disk-use.json" | sort -u)|$([ -e "$mem" ] && echo yes || echo no)|$([ -e "$disk" ] && echo yes || echo no)"
ln -s "$work/measured" "$work/measured-link"
check "and nothing but those two, or into a link" "64 64 64 64" "$(for one in "rebuild-api $work/measured" "memory-use" "memory-use $work/nowhere" "memory-use $work/measured-link"; do measure $one; done | paste -sd' ')"

use_fresh
printf '%s\n' '{"Name":"good","MemUsage":"2MiB / 7.6GiB"}' '{"Name":"quo\"te","MemUsage":"3MiB / 7.6GiB"}' '{"Name":"new\nline","MemUsage":"3MiB / 7.6GiB"}' '{"Name":"end\n","MemUsage":"3MiB / 7.6GiB"}' '{"Name":"bell\u0007","MemUsage":"3MiB / 7.6GiB"}' '{"Name":"caf\u00e9","MemUsage":"3MiB / 7.6GiB"}' "{\"Name\":\"\$(touch $work/pwned)\",\"MemUsage\":\"3MiB / 7.6GiB\"}" "{\"Name\":\"$(printf 'a%.0s' {1..65})\",\"MemUsage\":\"3MiB / 7.6GiB\"}" '{"Name":"-dash","MemUsage":"3MiB / 7.6GiB"}' '{"Name":["x"],"MemUsage":"3MiB / 7.6GiB"}' '{"Name":"gone","MemUsage":"-- / --"}' '{"Name":"zero","MemUsage":"0B / 0B"}' '{"Name":"decimal","MemUsage":"3MB / 7.6GiB"}' '{"Name":"minus","MemUsage":"-3MiB / 7.6GiB"}' '{"Name":"none"}' '[]' 'not json' > "$work/says/stats"
ask "$id1" memory-use
run > /dev/null
check "names with quotes, control characters or anything else odd are left out, and so is a size that can't be read" "[{'name': 'good', 'bytes': 2097152}]" "$(use_read "$mem" 'd["apps"]')"
check "and nothing in a name is run" "no" "$([ -e "$work/pwned" ] && echo yes || echo no)"

use_fresh
for i in $(seq 1 75); do echo "{\"Name\":\"app$i\",\"MemUsage\":\"${i}MiB / 7.6GiB\"}"; done > "$work/says/stats"
ask "$id1" memory-use
run > /dev/null
check "no more than 60 apps are kept, the biggest" "(60, 'app75', 'app16')" "$(use_read "$mem" 'len(d["apps"]), d["apps"][0]["name"], d["apps"][-1]["name"]')"

old_stays() {
  check "and the last measure stays as it was: $1" "old" "$(cat "$2")"
  check "with no half-written one: $1" "" "$(ls -A "$work/hub/chores/results" | grep -- '-use.json.tmp')"
  check_lacks "and the request says it failed: $1" '"exit":0' "$(result "$id1")"
}

for said in 'not json at all' '{"Name":"api","MemUsage":7}' '{"Name":"api"' '[[[]]]'; do
  use_fresh
  echo old > "$mem"
  printf '%s\n' "$said" > "$work/says/stats"
  ask "$id1" memory-use
  run > /dev/null
  old_stays "$said" "$mem"
done
use_fresh
echo old > "$mem"
ask "$id1" memory-use
USE_EXIT=1 run > /dev/null
old_stays "Docker failed" "$mem"

sed -e 's/^use_stats_most=.*/use_stats_most=1/' -e 's/^use_docker_most=.*/use_docker_most=1/' -e 's/^use_media_most=.*/use_media_most=2/' -e 's/^use_folder_most=.*/use_folder_most=2/' "$script" > "$work/runner-use.sh"
use_fresh
echo old > "$mem"
ask "$id1" memory-use
SECONDS=0
DOCKER_SLEEP=20 RUNNER="$work/runner-use.sh" run > /dev/null
check "a Docker that hangs is given up on" "yes" "$([ "$SECONDS" -lt 8 ] && echo yes || echo "$SECONDS seconds")"
old_stays "Docker hung" "$mem"

use_fresh
fill "$work/house/media/library/movies/film.mkv" 900000
fill "$work/house/media/library/tv/show.mkv" 500000
fill "$work/house/media/downloads/torrents/waiting.mkv" 300000
ln "$work/house/media/library/movies/film.mkv" "$work/house/media/downloads/torrents/film.mkv"
fill "$work/hub/jellyfin/config/a.db" 200000
fill "$work/hub/jellyfin/cache/b" 100000
fill "$work/hub/media-stack/config/sonarr/c.db" 70000
fill "$work/hub/api/data/d.json" 60000
fill "$work/elsewhere/big" 5000000
ln -s "$work/elsewhere" "$work/hub/kuma"
ln -s "$work/elsewhere" "$work/hub/api/data/link"
ln -s "$work/elsewhere" "$work/hub/media-stack/config/radarr"
ask "$id1" disk-use
run > /dev/null
check "disk-use asks Docker one fixed thing" "$work/hub :: system df --format json" "$(cat "$work/docker.log")"
check "images are only those a container uses, old images and leftovers what clearing would free, so what builds and images share is counted once" "[133080000, 30120000, 145100000, 1500000000]" "$(use_read "$disk" '[d[k] for k in ("images", "oldImages", "buildLeftovers", "volumes")]')"
check "a folder that isn't there, or is a link, is left out" "shows films downloads app-hub app-sonarr app-jellyfin" "$(use_read "$disk" '" ".join(f)')"
check "shows are the show folder" "$(bytes_of "$work/house/media/library/tv")" "$(use_read "$disk" 'f["shows"]["bytes"]')"
check "films are the rest of the library" "$(($(bytes_of "$work/house/media/library") - $(bytes_of "$work/house/media/library/tv")))" "$(use_read "$disk" 'f["films"]["bytes"]')"
check "downloads leave out a file that's also in the library" "$(($(bytes_of "$work/house/media/downloads") - $(bytes_of "$work/house/media/library/movies/film.mkv")))" "$(use_read "$disk" 'f["downloads"]["bytes"]')"
check "an app's folder is all of it" "$(bytes_of "$work/hub/jellyfin")" "$(use_read "$disk" 'f["app-jellyfin"]["bytes"]')"
check "the hub's own is the rest of its folder, with nothing counted twice and no link followed" "yes" "$(use_read "$disk" 'f["app-hub"]["bytes"]' | awk '{ print ($1 > 60000 && $1 < 160000) ? "yes" : $1 }')"
check "all of them whole" "[True]" "$(use_read "$disk" 'sorted({one["whole"] for one in f.values()})')"
check "each du stays on its own disk" "0" "$(grep -vc -- '^-x -s -B1 -0 ' "$work/says/du.log")"
check "the file is its owner's only" "600" "$(stat -c %a "$disk")"
check "the hub knows how long each measure may take" '{ "memory-use": 30, "disk-use": 120 }' "$(sed -n 's/^export const useLimitSeconds.* = \({.*}\);$/\1/p' "$here/../api/src/modules/use/jobs.ts")"
check_has "it has 120 seconds" '"limitSeconds":120}' "$(result "$id1")"
check "and Docker isn't handed the runner's lock" "no" "$([ -e "$work/docker.log.lock" ] && echo yes || echo no)"

use_fresh
mkdir -p "$work/hub/kuma" "$work/hub/caddy"
ask "$id1" disk-use
DU_UNREAD="$work/hub/caddy" run > /dev/null
check "a folder with something in it that can't be read says so, and the others don't" "['app-caddy']" "$(use_read "$disk" '[i for i, one in f.items() if not one["whole"]]')"
ask "$id1" disk-use
DU_UNREAD="$work/house/media/library/tv" run > /dev/null
check "in the media too" "['shows']" "$(use_read "$disk" '[i for i, one in f.items() if not one["whole"]]')"
ask "$id1" disk-use
DU_UNREAD="$work/hub/caddy" DU_WHY="No such file or directory" run > /dev/null
check "a file that went while it was being counted doesn't make it a part" "[]" "$(use_read "$disk" '[i for i, one in f.items() if not one["whole"]]')"

use_fresh
mkdir -p "$work/hub/kuma" "$work/hub/caddy"
ask "$id1" disk-use
DU_SLOW="/hub/kuma" RUNNER="$work/runner-use.sh" run > /dev/null
check "a slow folder is given up on without losing the rest" "shows films downloads app-hub app-caddy" "$(use_read "$disk" '" ".join(f)')"
check "and the measure says which" "['app-kuma']" "$(use_read "$disk" 'd["missed"]')"
check_has "and the output says which" "not measured: app-kuma" "$(cat "$work/hub/chores/results/$id1.out")"
ask "$id1" disk-use
DU_SLOW="/media/downloads" DU_FIRST="$work/house/media/library/tv" RUNNER="$work/runner-use.sh" run > /dev/null
check "and so are slow downloads, keeping what was already counted" "shows app-hub app-kuma app-caddy" "$(use_read "$disk" '" ".join(f)')"
ask "$id1" disk-use
DOCKER_SLEEP=20 RUNNER="$work/runner-use.sh" run > /dev/null
check "when Docker hangs the folders are still measured" "(None, None, None, None, True)" "$(use_read "$disk" 'd["images"], d["oldImages"], d["buildLeftovers"], d["volumes"], "films" in f')"

for said in 'not json' '{"Type":"Images","Size":"lots","Reclaimable":"0B"}' '{"Type":"Images","Size":"12GiB","Reclaimable":"0B"}' '{"Type":"Images","Size":"-12GB","Reclaimable":"0B"}' '{"Type":["Images"],"Size":"12GB","Reclaimable":"0B"}' '[]'; do
  use_fresh
  printf '%s\n' "$said" > "$work/says/df"
  ask "$id1" disk-use
  run > /dev/null
  check "what Docker says that can't be read is nothing, never a guess: $said" "(None, None, None, None)" "$(use_read "$disk" 'd["images"], d["oldImages"], d["buildLeftovers"], d["volumes"]')"
done

use_fresh
echo old > "$disk"
mv "$work/bin/du" "$work/bin/du.kept"
printf '#!/bin/bash\nexit 1\n' > "$work/bin/du"
chmod +x "$work/bin/du"
ask "$id1" disk-use
USE_EXIT=1 run > /dev/null
old_stays "neither Docker nor du answered" "$disk"
mv -f "$work/bin/du.kept" "$work/bin/du"

use_fresh
mv "$work/house" "$work/ho[u]se*"
mv "$work/hub" "$work/hub.kept"
odd="$work/hu\\b [x]*?"
mv "$work/hub.kept" "$odd"
fill "$odd/kuma/data/a" 400000
printf 'HUB_HOME=%s\n' "$work/ho[u]se*" > "$odd/.env"
rm -f "$work/says/du.log"
ask_odd=$(printf 'disk-use\n' > "$odd/chores/requests/$id1.job"; cd "$work" && PATH="$work/bin:$PATH" HOME="$work/home" HOME_HUB_DIR="$odd" DOCKER_LOG="$work/docker.log" bash "$script" 2>&1)
check "a folder's name with pattern characters in it is only a name: an app is still counted once" "yes" "$(use_read "$odd/chores/results/disk-use.json" '"yes" if f["app-hub"]["bytes"] < 200000 and f["app-kuma"]["bytes"] >= 400000 and "films" in f else d')"
check "and no backslash stands in front of one of them, which Ubuntu's own du takes as part of the name" "1 0" "$(grep -c -- '--exclude=' "$work/says/du.log") $(grep -c -- '--exclude=.*\\[][*?]' "$work/says/du.log")"
rm -rf "$odd" "$work/ho[u]se*"

use_fresh
other=$(mktemp -d -p /dev/shm 2> /dev/null)
if [ -n "$other" ] && [ "$(stat -c %d "$other")" != "$(stat -c %d "$work")" ]; then
  mkdir -p "$other/media/library/movies" "$other/media/downloads"
  printf 'HUB_HOME=%s\n' "$other" > "$work/hub/.env"
  ask "$id1" disk-use
  run > /dev/null
  check "a folder on another disk isn't part of this one, so it's left out" "app-hub" "$(use_read "$disk" '" ".join(f)')"
else
  echo "SKIP: no second disk here to try a folder on another one"
fi
[ -z "$other" ] || rm -rf "$other"

for job in memory-use disk-use; do
  use_fresh
  printf 'SESSIONS=on\n' > "$work/hub/api/.env"
  ask "$id1" "$job"
  run > /dev/null
  check_has "$job needs CHORES=on, as every job does" "chores are switched off" "$(result "$id1")"
  check "and measures nothing without it" "" "$(cat "$work/docker.log")$(ls "$work/hub/chores/results" | grep -- '-use.json')"
done
for job in 'memory-use x' 'memory-use-api' 'disk-use /etc' 'disk-use;id' 'disk-use-/' 'disk' 'memory'; do
  use_fresh
  ask "$id1" "$job"
  run > /dev/null
  check_has "\"$job\" isn't a job: neither takes anything" '"state":"refused","why":"that job isn'"'"'t on the runner'"'"'s list"' "$(result "$id1")"
  check "and touches nothing: $job" "" "$(cat "$work/docker.log")"
done

use_fresh
for i in $(seq 1 45); do
  job=run-tests
  if [ $((i % 9)) != 0 ]; then job=$([ $((i % 2)) = 0 ] && echo memory-use || echo disk-use); fi
  one=$(printf '%016x' "$i")
  printf '{"id":"%s","job":"%s","state":"done"}\n' "$one" "$job" > "$work/hub/chores/results/$one.json"
  echo out > "$work/hub/chores/results/$one.out"
  touch -d "@$((1700000000 + i))" "$work/hub/chores/results/$one.json"
done
echo '{}' > "$mem"
echo '{}' > "$disk"
run > /dev/null
kept=$(cd "$work/hub/chores/results" && ls | grep -E '^[0-9a-f]{16}\.json$' | sed 's/^0*//; s/\.json$//' | paste -sd ' ')
check "only the newest result of each measure is kept, so measuring never pushes another job's out" "12 1b 24 2b 2c 2d 9" "$(tr ' ' '\n' <<< "$kept" | LC_ALL=C sort | paste -sd ' ')"
check "with the output of the others gone too" "7" "$(ls "$work/hub/chores/results" | grep -c '\.out$')"
check "and what they measured is left" "yes" "$([ -s "$mem" ] && [ -s "$disk" ] && echo yes)"

check "every app whose folder is measured is one docker-compose.yaml runs from that folder" "" "$(python3 -I -c 'import re, sys
text = open(sys.argv[1]).read().split("\nnetworks:\n", 1)[0]
parts = dict(re.findall(r"^  ([a-z0-9-]+):\n((?:(?:    .*)?\n)+)", text, re.M))
for pair in sys.argv[2].split():
    name, path = pair.split("=")
    if name not in parts or not re.search(r"(?:- |source: )\./" + re.escape(path) + r"(?:/|:|\n)", parts[name]): print(pair)' "$here/../docker-compose.yaml" "$(sed -n -E 's/^use_apps="(.*)"$/\1/p' "$script")")"
check "neither measure can change anything: Docker is only asked for stats and system df" '"docker", "stats", "--no-stream", "--format", "json" "docker", "system", "df", "--format", "json"' "$(sed -n '/^memory_use() {/,/^}/p; /^disk_use() {/,/^}/p' "$script" | grep -oE '"docker"(, "[^"]*")*' | paste -sd ' ')"
rm -f "$work/bin/du"
mv -f "$work/bin/docker.kept" "$work/bin/docker"
unset USE_SAYS REAL_DU

mkdir -p "$work/btbin"
cat > "$work/btbin/bluetoothctl" <<'FAKE'
#!/bin/bash
shopt -s nullglob
most=""
if [ "$1" = --timeout ]; then most="$2"; shift 2; fi
echo "${most:+--timeout }$*" >> "$BT/log"
alive() { [ -s "$BT/$1" ] && kill -0 "$(cat "$BT/$1")" 2> /dev/null; }
get() { sed -n "s/^$2=//p" "$BT/devices/$1" 2> /dev/null | tail -n 1; }
put() { echo "$2=$3" >> "$BT/devices/$1"; }
near() { [ "$(get "$1" Air)" = yes ] && alive scan && [ $(($(date +%s%N) / 1000000 - $(cat "$BT/scan.at"))) -ge "$(get "$1" After)" ]; }
there() { [ -f "$BT/devices/$1" ] && { [ "$(get "$1" Paired)" = yes ] || near "$1"; }; }
missing() { there "$1" || { echo "Device $1 not available"; exit 1; }; }
hold() {
  held="$BT/$1"
  date +%s%N | cut -c 1-13 > "$held.at"
  echo $$ > "$held"
  trap ': > "$held"; exit 0' TERM INT
  for _ in $(seq 1 $(($2 * 20))); do sleep 0.05; done
  : > "$held"
}
[ -s "$BT/hangs" ] && exec sleep 100
[ "$1" = info ] && [ -s "$BT/info-hangs" ] && exec sleep 100
[ "$1" = info ] && [ -s "$BT/info-slow" ] && sleep "$(cat "$BT/info-slow")"
[ -s "$BT/silent" ] && { echo "No default controller available"; exit 1; }
case "$1" in
  show)
    printf 'Controller 00:00:5E:00:53:01 (public)\n\tManufacturer: 0x0002 (2)\n\tName: home-server\n\tAlias: home-server\n\tPowered: %s\n\tDiscoverable: no\n' "$(cat "$BT/powered")"
    if [ -s "$BT/pairable" ] || alive agent; then printf '\tPairable: yes\n'; else printf '\tPairable: no\n'; fi
    ;;
  power)
    [ ! -s "$BT/power-hangs" ] || { echo yes > "$BT/hangs"; exec sleep 100; }
    if grep -qx 1 "$HOME_HUB_BLUETOOTH_ROOT"/sys/class/rfkill/rfkill[12]/soft || [ -s "$BT/stuck" ]; then echo "Failed to set power on: org.bluez.Error.Failed"; exit 1; fi
    echo yes > "$BT/powered"
    echo "Changing power on succeeded"
    ;;
  pairable) if [ "$2" = on ]; then echo on > "$BT/pairable"; else : > "$BT/pairable"; fi; echo "Changing pairable $2 succeeded" ;;
  agent) [ -n "$most" ] || exit 0; [ -s "$BT/no-agent" ] && exit 0; hold agent "$most" ;;
  scan)
    [ -n "$most" ] || exit 0
    if [ -s "$BT/scan-dies" ]; then sleep 0.3; exit 1; fi
    if [ -s "$BT/scan-short" ]; then most=$(cat "$BT/scan-short"); : > "$BT/scan-short"; fi
    hold scan "$most"
    ;;
  devices)
    for file in "$BT/devices"/*; do
      address=${file##*/}
      there "$address" || continue
      [ "$2" != Paired ] || [ "$(get "$address" Paired)" = yes ] || continue
      printf '\033[1;30mDevice %s %b\033[0m\n' "$address" "$(get "$address" Name)"
    done
    ;;
  info)
    missing "$2"
    printf 'Device %s (public)\n' "$2"
    if [ -n "$(get "$2" Name)" ]; then printf '\tName: %b\n\tAlias: %b\n' "$(get "$2" Name)" "$(get "$2" Name)"; else printf '\tAlias: %s\n' "${2//:/-}"; fi
    for field in Class Appearance Icon Paired Bonded Trusted Connected; do
      value=$(get "$2" "$field")
      [ -z "$value" ] || printf '\t%s: %b\n' "$field" "$value"
    done
    printf '\tUUID: Human Interface Device    (00001812-0000-1000-8000-00805f9b34fb)\n'
    if near "$2" && [ -n "$(get "$2" RSSI)" ]; then printf '\tRSSI: 0xffffffff (%s)\n' "$(get "$2" RSSI)"; fi
    ;;
  pair)
    missing "$2"
    alive scan || { echo "Device $2 not available"; exit 1; }
    echo "Attempting to pair with $2"
    if [ -n "$(get "$2" Slow)" ]; then echo yes > "$BT/pairing"; sleep "$(get "$2" Slow)"; fi
    if [ "$(get "$2" Paired)" = yes ]; then echo "Failed to pair: org.bluez.Error.AlreadyExists"; exit 1; fi
    if [ -n "$(get "$2" Fails)" ]; then
      echo "Failed to pair: org.bluez.Error.$(get "$2" Fails)"
      [ "$(get "$2" Once)" != yes ] || put "$2" Fails ""
      exit 1
    fi
    printf '[\033[0;93mCHG\033[0m] Device %s Connected: yes\n' "$2"
    put "$2" Paired yes
    if { [ -s "$BT/pairable" ] || alive agent; } && [ "$(get "$2" Loose)" != yes ]; then put "$2" Bonded yes; else put "$2" Bonded no; fi
    [ "$(get "$2" Apart)" = yes ] || put "$2" Connected yes
    [ -z "$(get "$2" Turns)" ] || put "$2" Icon "$(get "$2" Turns)"
    [ ! -s "$BT/pair-breaks" ] || echo yes > "$BT/info-hangs"
    echo "Pairing successful"
    ;;
  trust) missing "$2"; put "$2" Trusted yes; echo "Changing $2 trust succeeded" ;;
  connect)
    missing "$2"
    [ "$(get "$2" Apart)" != yes ] || { echo "Failed to connect: org.bluez.Error.Failed br-connection-create-socket"; exit 1; }
    put "$2" Connected yes
    echo "Connection successful"
    ;;
  remove)
    missing "$2"
    [ ! -s "$BT/keeps" ] || { echo "Failed to remove device: org.bluez.Error.Failed"; exit 1; }
    for field in Paired Bonded Trusted Connected; do put "$2" "$field" no; done
    [ "$(get "$2" Shy)" != yes ] || put "$2" Air no
    [ ! -s "$BT/remove-breaks" ] || echo yes > "$BT/info-hangs"
    echo "Device has been removed"
    ;;
  *) echo "Invalid command in menu main: $1"; exit 1 ;;
esac
FAKE
cat > "$work/btbin/systemctl" <<'FAKE'
#!/bin/bash
[ ! -s "$BT/stopped" ]
FAKE
cat > "$work/btbin/busctl" <<'FAKE'
#!/bin/bash
[ ! -s "$BT/refuses" ] || { echo "Call failed: Access denied" >&2; exit 1; }
FAKE
cat > "$work/btbin/curl" <<'FAKE'
#!/bin/bash
cat > /dev/null
n=$(($(cat "$BT/asked" 2> /dev/null || echo 0) + 1))
echo "$n" > "$BT/asked"
if [ "$n" -gt "$(cat "$BT/open-for" 2> /dev/null || echo 1)" ]; then echo '{"locked":true}'; else echo '{"locked":false}'; fi
FAKE
chmod +x "$work/btbin/"*

pad_a=00:00:5E:00:53:A1
pad_b=00:00:5E:00:53:B2
early=00:00:5E:00:53:02
headset=00:00:5E:00:53:C3
handset=00:00:5E:00:53:D4
beacon=00:00:5E:00:53:E5
state="$work/hub/chores/results/bluetooth.json"
step="$work/hub/chores/results/bluetooth-step.json"
bt_turn=0

bluetooth() {
  local one
  fresh
  bt_turn=$((bt_turn + 1))
  export BT="$work/bt.$bt_turn"
  bt_home="$work/home.$bt_turn"
  bt_sys="$BT/root"
  mkdir -p "$bt_home" "$BT/devices" "$bt_sys/etc/bluetooth" "$bt_sys/sys/class/bluetooth/hci0"
  for one in 0 1 2; do
    mkdir -p "$bt_sys/sys/class/rfkill/rfkill$one"
    echo bluetooth > "$bt_sys/sys/class/rfkill/rfkill$one/type"
    echo 0 > "$bt_sys/sys/class/rfkill/rfkill$one/soft"
    echo 0 > "$bt_sys/sys/class/rfkill/rfkill$one/hard"
  done
  echo wlan > "$bt_sys/sys/class/rfkill/rfkill0/type"
  echo 1 > "$bt_sys/sys/class/rfkill/rfkill0/soft"
  main_conf '[General]\n#Privacy = off\nPrivacy = device\nJustWorksRepairing = confirm\n\n[LE]\n'
  echo yes > "$BT/powered"
  : > "$BT/log"
}

main_conf() {
  printf "$1" > "$bt_sys/etc/bluetooth/main.conf"
}

soft() {
  echo 1 > "$bt_sys/sys/class/rfkill/rfkill$1/soft"
}

device() {
  local address="$1"
  shift
  printf '%s\n' Air=yes After=0 Paired=no Bonded=no Trusted=no Connected=no "$@" > "$BT/devices/$address"
}

a_pad() {
  local address="$1"
  shift
  device "$address" "Name=Example Pad" Appearance='0x03c4 (964)' Icon=input-gaming RSSI=-55 "$@"
}

crowd() {
  device "$headset" "Name=Example Headset" Class='0x00240404 (2360324)' Icon=audio-headset RSSI=-30
  device "$handset" "Name=Somebody's phone" Class='0x005a020c (5898764)' Icon=phone RSSI=-20
  device "$beacon" RSSI=-80
}

bt_run() {
  RUN_PATH="${BT_PATH:-$work/btbin:$PATH}" HOME_HUB_BLUETOOTH_ROOT="$bt_sys" HOME_HUB_BLUETOOTH_SEARCH="${SEARCH:-20}" HOME_HUB_BLUETOOTH_PAUSE="${PAUSE:-0.05}" HOME_HUB_BLUETOOTH_LIMIT="${LIMIT:-}" RUN_HOME="$bt_home" run
}

in_json() {
  python3 -I -c 'import json, sys
value = json.load(open(sys.argv[1]))
for key in sys.argv[2].split("."):
    value = value[int(key)] if key.isdigit() else value[key]
print(json.dumps(value))' "$1" "$2" 2> /dev/null
}

no_address() {
  check "$1: no device's address is in a result, its output or the log, with colons, dashes or nothing between" "0" "$({ cat "$work/hub/chores/results/"*.json "$work/hub/chores/results/"*.out; echo "$2"; } | tr -d ':_-' | grep -ci '00005e0053')"
}

nothing_left() {
  sleep 0.2
  check "$1: nothing is left looking, or ready to pair with whoever asks" "||" "$(cat "$BT/scan" 2> /dev/null)|$(cat "$BT/agent" 2> /dev/null)|$(cat "$BT/pairable" 2> /dev/null)"
}

pairs() {
  ask "$id1" bluetooth-pair
  output=$(bt_run)
}

bluetooth
a_pad "$pad_a" Paired=yes Bonded=yes Trusted=yes Connected=yes
device "$headset" "Name=Example Headset" Icon=audio-headset Paired=yes Connected=yes
ask "$id1" bluetooth-look
output=$(bt_run)
check "a look says Bluetooth is on and nothing needs setting up" "true []" "$(in_json "$state" on) $(in_json "$state" needs)"
check "and names the paired controller, whether it's connected, and nothing else that's paired" '1 "Example Pad" true' "$(in_json "$state" pads | grep -o '"id"' | wc -l) $(in_json "$state" pads.0.name) $(in_json "$state" pads.0.connected)"
pad_id=$(in_json "$state" pads.0.id | tr -d '"')
check "a controller goes by an id the server makes up" "12" "$(printf '%s' "$pad_id" | tr -cd '0-9a-f' | wc -c)"
check "which the address alone doesn't give away" "no" "$([ "$pad_id" = "$(printf '%s' "$pad_a" | sha256sum | cut -c 1-12)" ] && echo yes || echo no)"
check "because its secret is made on the server and is only its owner's" "600 700" "$(stat -c %a "$bt_home/.local/state/home-hub/bluetooth/key" "$bt_home/.local/state/home-hub/bluetooth" | paste -sd ' ')"
check "what it found is only its owner's to read" "600" "$(stat -c %a "$state")"
check_has "the request ends well" '"job":"bluetooth-look","state":"done","exit":0' "$(result "$id1")"
no_address "a look" "$output"
check "a look never searches, pairs, connects, forgets or turns anything on" "0" "$(grep -cE '^(--timeout )?(scan|pair|pairable|trust|connect|remove|power|agent)( |$)' "$BT/log")"
ask "$id2" bluetooth-look
bt_run > /dev/null
check "the same controller has the same id next time" "$pad_id" "$(in_json "$state" pads.0.id | tr -d '"')"

needs() {
  ask "$id1" bluetooth-look
  bt_run > /dev/null
  check "$1" "$2" "$(in_json "$state" needs)"
}
bluetooth
echo no > "$BT/powered"
soft 1
needs "one of the two Bluetooth switches off in software is named, and the Wi-Fi's own switch isn't counted" '["switch"]'
bluetooth
echo 1 > "$bt_sys/sys/class/rfkill/rfkill2/hard"
needs "a switch off by a key or a slider is told apart, since no command turns it on" '["hard"]'
bluetooth
mv "$bt_sys/sys/class/bluetooth" "$BT/none"
echo nfc | tee "$bt_sys/sys/class/rfkill/rfkill1/type" > "$bt_sys/sys/class/rfkill/rfkill2/type"
needs "a server with no Bluetooth that Linux can see says so" '["hardware"]'
bluetooth
echo yes > "$BT/stopped"
needs "Ubuntu's Bluetooth service not running is named" '["service"]'
bluetooth
echo yes > "$BT/silent"
needs "a service that has no Bluetooth to offer isn't answering" '["quiet"]'
bluetooth
echo yes | tee "$BT/silent" > "$BT/refuses"
needs "and one that refuses this user is told apart" '["refused"]'
for lines in '[General]\nPrivacy = device\n' '[General]\n#Privacy = device\n#JustWorksRepairing = confirm\n' '[LE]\nPrivacy = device\nJustWorksRepairing = confirm\n' '[General]\nPrivacy = device\nJustWorksRepairing = confirm\nPrivacy = off\n' '[General]\nPrivacy = device\nJustWorksRepairing = never\n'; do
  bluetooth
  main_conf "$lines"
  needs "the two lines an Xbox pad needs aren't both there ($(printf "$lines" | paste -sd '/'))" '["lines"]'
done
for lines in '[General]\nJustWorksRepairing=always\nPrivacy=device\n' '[Policy]\nAutoEnable=true\n [General] \n  Privacy  =  device  \r\n\tJustWorksRepairing = confirm\n'; do
  bluetooth
  main_conf "$lines"
  needs "however they're written, the two lines count ($(printf "$lines" | tr -d '\r' | paste -sd '/'))" '[]'
done
if command -v bluetoothctl > /dev/null; then
  echo "bluez is installed here, so what the runner says without it wasn't checked"
else
  bluetooth
  mv "$bt_sys/etc/bluetooth/main.conf" "$BT/none"
  BT_PATH="$PATH" needs "bluez not being installed is named" '["bluez"]'
  ask "$id1" bluetooth-pair
  BT_PATH="$PATH" bt_run > /dev/null
  check "and then nothing can be paired, in words" '"ended" "needs"' "$(in_json "$step" step) $(in_json "$step" said)"
fi

bluetooth
echo no > "$BT/powered"
ask "$id1" bluetooth-on
output=$(bt_run)
check "Bluetooth is turned on" 'true "ended" "on"' "$(in_json "$state" on) $(in_json "$step" step) $(in_json "$step" said)"
check_has "and the request ends well" '"job":"bluetooth-on","state":"done","exit":0' "$(result "$id1")"
bluetooth
echo no > "$BT/powered"
soft 2
ask "$id1" bluetooth-on
bt_run > /dev/null
check "with a switch off it isn't tried, and says what's missing" 'false "needs" ["switch"] 0' "$(in_json "$state" on) $(in_json "$step" said) $(in_json "$state" needs) $(grep -c power "$BT/log")"
bluetooth
echo no > "$BT/powered"
echo yes > "$BT/stuck"
ask "$id1" bluetooth-on
bt_run > /dev/null
check "and one that won't turn on says so" 'false "off"' "$(in_json "$state" on) $(in_json "$step" said)"

bluetooth
crowd
a_pad "$pad_a" After=400
pairs
check "a controller asking to pair is found, paired and connected" '"ended" "paired" "Example Pad" 1' "$(in_json "$step" step) $(in_json "$step" said) $(in_json "$step" name) $(in_json "$step" found)"
check "the answer names this request, and the controller by its id" "\"$id1\" $(in_json "$state" pads.0.id)" "$(in_json "$step" id) $(in_json "$step" pad)"
check "in the order it has to be: something answering for pairing and a search, both held open, then paired while it still looks, then trusted, then connected" "--timeout agent on|--timeout scan on|pair $pad_a|trust $pad_a|connect $pad_a" "$(grep -E '^(--timeout )?(agent|scan|pair|trust|connect) ' "$BT/log" | paste -sd '|')"
check "so it comes back by itself, with a key the server keeps" "Bonded=yes Trusted=yes Connected=yes" "$(for field in Bonded Trusted Connected; do grep "^$field=" "$BT/devices/$pad_a" | tail -n 1; done | paste -sd ' ')"
check "the headset, the phone and the thing with no kind beside it are never paired, trusted, connected or forgotten" "0" "$(grep -cE "^(pair|trust|connect|remove) ($headset|$handset|$beacon)" "$BT/log")"
check "they're counted" "3" "$(in_json "$step" others)"
check "and never named, anywhere" "0" "$({ find "$work/hub/chores/results" -type f -exec cat {} +; echo "$output"; } | grep -ciE 'headset|phone|somebody')"
check_has "the request ends well" '"job":"bluetooth-pair","state":"done","exit":0' "$(result "$id1")"
check_has "and says its limit" '"limitSeconds":300}' "$(result "$id1")"
no_address "pairing" "$output"
nothing_left "after pairing"

for kind in 'Class=0x00002508 (9480)' 'Class=0x00000504 (1284)' 'Appearance=0x03c3 (963)' 'Icon=input-gaming'; do
  bluetooth
  device "$pad_a" "Name=Example Pad" "$kind"
  pairs
  check "one of its kinds saying it's a controller is enough, and it needn't say how near it is ($kind)" '"paired"' "$(in_json "$step" said)"
done
bluetooth
at=10
for kind in 'Icon=input-keyboard' 'Class=0x00000540 (1344)' 'Class=0x000005c8 (1480)' 'Class=0x0000050c (1292)' 'Class=0x00000408 (1032)' 'Appearance=0x03c1 (961)' 'Appearance=0x0040 (64)'; do
  at=$((at + 1))
  device "00:00:5E:00:53:$at" "Name=Xbox Wireless Controller" "$kind" RSSI=-10
done
a_pad "$pad_a" 'Class=0x00000540 (1344)'
a_pad "$pad_b" 'Appearance=0x03c1 (961)' 'Class=0x00002508 (9480)'
SEARCH=5 pairs
check "a controller's name isn't enough, and nor is saying it's a controller one way and a keyboard another: a keyboard, a mouse, a remote, a headset and a phone by that name are only counted" '"nothing" 9 0' "$(in_json "$step" said) $(in_json "$step" others) $(grep -c '^pair ' "$BT/log")"

bluetooth
at=10
for name in 'x\n\tIcon: input-gaming' 'x\n\tAlias: y\n\tIcon: input-gaming' 'x\n\tClass: 0x00002508 (9480)' 'x\n\tAppearance: 0x03c4 (964)' 'x\n\tAlias: y\n\tAppearance: 0x03c4 (964)\n\tIcon: input-gaming\n\tPaired: no' 'Icon: input-gaming'; do
  at=$((at + 1))
  device "00:00:5E:00:53:$at" "Name=$name" RSSI=-10
done
a_pad "$pad_a" 'Name=two\nlines'
SEARCH=5 pairs
check "nor is a name with a line break in it that writes itself a line saying so: a name that isn't one line is never paired, whatever else is true of it" '"nothing" 7 0' "$(in_json "$step" said) $(in_json "$step" others) $(grep -c '^pair ' "$BT/log")"

bluetooth
a_pad "$pad_a" RSSI=-70 "Name=Far Pad"
a_pad "$pad_b" RSSI=-40 "Name=Near Pad"
pairs
check "of two asking at once the nearest is paired, and it says there were two" '"paired" "Near Pad" 2 0' "$(in_json "$step" said) $(in_json "$step" name) $(in_json "$step" found) $(grep -c "^pair $pad_a" "$BT/log")"

bluetooth
crowd
a_pad "$pad_a" Paired=yes Bonded=yes Connected=yes
a_pad "$pad_b" "Name=Other Pad" Paired=yes Bonded=yes Connected=no Air=no
SEARCH=8 pairs
check "with no controller found it says so, with how many other things were near" '"ended" "nothing" 3 null' "$(in_json "$step" step) $(in_json "$step" said) $(in_json "$step" others) $(in_json "$step" name)"
check "nothing was paired, and one that's connected already and one that's switched off are both left as they were" "0" "$(grep -cE '^(pair|remove) ' "$BT/log")"
check_has "the request says it didn't work" '"state":"done","exit":77' "$(result "$id1")"
no_address "nothing found" "$output"
nothing_left "after nothing was found"
check "left to itself it looks for a minute" "60" "$(sed -n -E 's/^bt_search="\$\{HOME_HUB_BLUETOOTH_SEARCH:-([0-9]+)\}"$/\1/p' "$script")"

bluetooth
a_pad "$pad_a" Fails=AuthenticationFailed
pairs
check "a controller that refuses to pair is tried three times, then says so" '"refused" "Example Pad" 3 0' "$(in_json "$step" said) $(in_json "$step" name) $(grep -c '^pair ' "$BT/log") $(grep -cE '^(trust|connect)' "$BT/log")"
no_address "a refusal" "$output"
nothing_left "after a refusal"
bluetooth
a_pad "$pad_a" Fails=ConnectionAttemptFailed Once=yes
pairs
check "one that misses the first try is tried again" '"paired" 2' "$(in_json "$step" said) $(grep -c '^pair ' "$BT/log")"
bluetooth
a_pad "$pad_a" Fails=ConnectionAttemptFailed
pairs
check "and one that never answers has gone quiet, not refused" '"gone"' "$(in_json "$step" said)"

bluetooth
a_pad "$pad_a" Paired=yes Bonded=yes Trusted=yes Connected=no
pairs
check "a controller that's paired already but asking again, its light flashing, is forgotten and paired afresh" "\"paired\" true remove $pad_a|pair $pad_a" "$(in_json "$step" said) $(in_json "$step" again) $(grep -E '^(remove|pair) ' "$BT/log" | paste -sd '|')"
bluetooth
a_pad "$pad_a" Paired=yes Bonded=yes Connected=no Shy=yes
SEARCH=6 pairs
check "if it isn't seen again after that, it says it was forgotten" '"forgotten" "Example Pad" []' "$(in_json "$step" said) $(in_json "$step" name) $(in_json "$state" pads)"
bluetooth
a_pad "$pad_a" Turns=input-keyboard
pairs
check "one that turns out to be something else once it's paired is forgotten again, and not named" "\"other\" null remove $pad_a 0" "$(in_json "$step" said) $(in_json "$step" name) $(grep '^remove' "$BT/log") $(grep -cE '^(trust|connect)' "$BT/log")"
bluetooth
a_pad "$pad_a" Loose=yes
pairs
check "one that pairs without leaving a key, so it could never come back, is forgotten again" "\"loose\" remove $pad_a" "$(in_json "$step" said) $(grep '^remove' "$BT/log")"
bluetooth
echo yes > "$BT/no-agent"
a_pad "$pad_a"
pairs
check "the server is made ready to keep a key even when nothing is left answering for pairing" '"paired"' "$(in_json "$step" said)"
nothing_left "and it's put back after"
bluetooth
echo on > "$BT/pairable"
a_pad "$pad_a"
pairs
check "a server that was always ready to pair is left as it was" "on" "$(cat "$BT/pairable")"
bluetooth
a_pad "$pad_a" Apart=yes
pairs
check "one that pairs and doesn't connect says so" '"apart"' "$(in_json "$step" said)"

bluetooth
a_pad "$pad_a"
SEARCH=1 PAUSE=1 pairs
check "one that's seen just as the minute runs out is still paired" '"paired"' "$(in_json "$step" said)"
bluetooth
echo 1 > "$BT/info-slow"
device "$early" RSSI=-80
a_pad "$pad_a"
SEARCH=3 pairs
check "one that was seen before a last look that ran out of time part way is still paired" '"paired"' "$(in_json "$step" said)"
bluetooth
echo 1 > "$BT/scan-short"
a_pad "$pad_a" After=300
PAUSE=0.3 pairs
check "a search that stops early is started again" '"paired"' "$(in_json "$step" said)"
bluetooth
echo yes > "$BT/scan-dies"
pairs
check "and one that keeps stopping is given up on, in words" '"stopped" 4' "$(in_json "$step" said) $(grep -c 'scan on' "$BT/log")"
bluetooth
echo no > "$BT/powered"
a_pad "$pad_a"
pairs
check "Bluetooth that's off is turned on first" 'true "paired"' "$(in_json "$state" on) $(in_json "$step" said)"
bluetooth
echo no > "$BT/powered"
soft 1
a_pad "$pad_a"
pairs
check "with a switch off nothing is looked for" '"needs" 0' "$(in_json "$step" said) $(grep -c 'scan on' "$BT/log")"
bluetooth
main_conf '[General]\n'
a_pad "$pad_a"
pairs
check "the two lines missing doesn't stop another make of controller pairing" '"paired" ["lines"]' "$(in_json "$step" said) $(in_json "$state" needs)"

for name in '00-00-5E-00-53-A1' 'Pad 00:00:5E:00:53:A1' '00005e0053a1' '!?*'; do
  bluetooth
  a_pad "$pad_a" "Name=$name"
  pairs
  check "a name that's an address, or nothing that can be read, isn't used ($name)" '"A controller with no name"' "$(in_json "$step" name)"
  no_address "a name that's an address" "$output"
done
bluetooth
a_pad "$pad_a" "Name=Pad\"},{\"x\":\"\$(id)\\\\ \`id\` $(printf 'n%.0s' {1..60})"
pairs
check "a name with anything else in it is plain letters by the time it's kept, and 40 at most" "\"Padx(id) id $(printf 'n%.0s' {1..28})\"" "$(in_json "$step" name)"

bluetooth
a_pad "$pad_a"
printf 'CHORES=on\nLOCKDOWN=on\nAPI_TOKEN=made-up\n' > "$work/hub/api/.env"
pairs
check "a lockdown that starts while it looks stops it before anything is paired" '"locked" 0' "$(in_json "$step" said) $(grep -c '^pair ' "$BT/log")"
nothing_left "after a lockdown"
bluetooth
printf 'CHORES=on\nLOCKDOWN=on\nAPI_TOKEN=made-up\n' > "$work/hub/api/.env"
started=$SECONDS
SEARCH=60 pairs
check "and it doesn't look on for the rest of the minute" '"locked" yes' "$(in_json "$step" said) $([ $((SECONDS - started)) -lt 25 ] && echo yes)"

stop_midway() {
  local main tries
  for tries in $(seq 1 150); do
    pgrep -f "^bash ${RUNNER:-$script}\$" > /dev/null || break
    sleep 0.2
  done
  bt_run > /dev/null 2>&1 &
  for tries in $(seq 1 100); do
    [ ! -s "$BT/$1" ] || break
    sleep 0.05
  done
  main=$(pgrep -o -f "^bash ${RUNNER:-$script}\$")
  kill "-$2" "$main"
  wait 2> /dev/null
  for tries in $(seq 1 80); do
    [ -s "$BT/scan" ] || [ -s "$BT/agent" ] || break
    sleep 0.05
  done
}
for signal in TERM KILL; do
  bluetooth
  ask "$id1" bluetooth-pair
  stop_midway scan "$signal" 2> /dev/null
  nothing_left "the runner stopped with $signal while it looks"
done
bluetooth
a_pad "$pad_a" Slow=8
ask "$id1" bluetooth-pair
stop_midway pairing TERM 2> /dev/null
check "the runner stopped while it's pairing ends the search at once, without waiting for the controller to answer" "|" "$(cat "$BT/scan")|$(cat "$BT/agent")"
for tries in $(seq 1 100); do
  pgrep -f "^bash ${RUNNER:-$script}\$" > /dev/null || break
  sleep 0.2
done
check "and what it was pairing isn't trusted, connected or forgotten behind its back" "0" "$(grep -cE '^(trust|connect|remove)' "$BT/log")"
nothing_left "and once that's over"

bluetooth
echo yes > "$BT/hangs"
started=$SECONDS
needs "a Bluetooth service that never answers is said not to be answering" '["quiet"]'
check "and isn't waited for long" "yes" "$([ $((SECONDS - started)) -lt 40 ] && echo yes)"

ends_inside() {
  check "$1" "yes" "$([ "$(in_json "$work/hub/chores/results/$id1.json" seconds)" -le "$2" ] && echo yes)"
}
many() {
  local at
  for at in $(seq 10 49); do device "00:00:5E:00:53:$at" "$@"; done
}
bluetooth
echo yes > "$BT/info-hangs"
a_pad "$pad_a" Paired=yes Bonded=yes Connected=yes
LIMIT=12 needs "a service that stops answering part-way through a look is said not to be answering, never that nothing's paired" '["quiet"]'
ends_inside "inside its limit" 12
bluetooth
echo 1 > "$BT/info-slow"
many Icon=input-gaming Paired=yes
LIMIT=16 needs "one that answers too slowly to get through the list is stopped in time" '["quiet"]'
ends_inside "so it never keeps the runner past its limit" 16
bluetooth
echo 1 > "$BT/info-slow"
many Icon=phone
SEARCH=2 pairs
check "a search is a minute at most even when each thing nearby takes a while to ask about" '"nothing"' "$(in_json "$step" said)"
ends_inside "and isn't finished off one by one" 20
bluetooth
a_pad "$pad_a"
echo yes > "$BT/info-hangs"
LIMIT=16 SEARCH=2 pairs
check "a service that stops answering while it looks isn't taken for nothing being there" '"unanswered" 0' "$(in_json "$step" said) $(grep -c '^pair ' "$BT/log")"
ends_inside "and lets the runner go in time" 16
nothing_left "after a service that stopped answering"
bluetooth
a_pad "$pad_a"
echo yes > "$BT/pair-breaks"
LIMIT=30 pairs
check "nor is one that stops before what was paired could be checked: it's forgotten if it can be, and never trusted" "\"unanswered\" remove $pad_a 0" "$(in_json "$step" said) $(grep '^remove' "$BT/log") $(grep -cE '^(trust|connect)' "$BT/log")"
bluetooth
echo no > "$BT/powered"
echo yes > "$BT/power-hangs"
ask "$id1" bluetooth-on
LIMIT=12 bt_run > /dev/null
check "one that stops answering as Bluetooth is turned on says that, not that it wouldn't turn on" '"needs" ["quiet"]' "$(in_json "$step" said) $(in_json "$state" needs)"
ends_inside "in time" 12
for how in info-hangs remove-breaks; do
  bluetooth
  a_pad "$pad_a" Paired=yes Connected=yes
  ask "$id1" bluetooth-look
  bt_run > /dev/null
  pad_id=$(in_json "$state" pads.0.id | tr -d '"')
  echo yes > "$BT/$how"
  ask "$id1" "bluetooth-forget-$pad_id"
  LIMIT=16 bt_run > /dev/null
  check "and Forget says it isn't known what became of it, never that it's gone or was never there ($how)" '"unanswered"' "$(in_json "$step" said)"
  ends_inside "in time" 16
done
check "left to themselves the jobs stop asking 50 seconds before their limits, which leaves time to finish" "50" "$(sed -n -E 's/^  local most="\$\{bt_limit:-\$limit\}" spare=([0-9]+)$/\1/p' "$script")"

bluetooth
a_pad "$pad_a" Paired=yes Connected=yes
a_pad "$pad_b" Paired=yes "Name=Other Pad"
device "$headset" "Name=Example Headset" Icon=audio-headset Paired=yes
ask "$id1" bluetooth-look
bt_run > /dev/null
pad_id=$(in_json "$state" pads.1.id | tr -d '"')
ask "$id2" "bluetooth-forget-$pad_id"
output=$(bt_run)
check "Forget takes the one controller with that id and leaves the rest" "\"away\" \"Other Pad\" \"Example Pad\" remove $pad_b" "$(in_json "$step" said) $(in_json "$step" name) $(in_json "$state" pads.0.name) $(grep '^remove' "$BT/log")"
no_address "forgetting" "$output"
ask "$id1" "bluetooth-forget-$pad_id"
bt_run > /dev/null
check "a second time there's nothing by that id, and it says so" '"unknown" 1' "$(in_json "$step" said) $(grep -c '^remove' "$BT/log")"
headset_id=$(printf '%s %s' "$(cat "$bt_home/.local/state/home-hub/bluetooth/key")" "$headset" | sha256sum | cut -c 1-12)
ask "$id2" "bluetooth-forget-$headset_id"
bt_run > /dev/null
check "and a paired thing that isn't a controller can't be forgotten from here" '"unknown" 1' "$(in_json "$step" said) $(grep -c '^remove' "$BT/log")"
echo yes > "$BT/keeps"
ask "$id1" "bluetooth-forget-$(in_json "$state" pads.0.id | tr -d '"')"
bt_run > /dev/null
check "one the server won't let go of says so" '"kept"' "$(in_json "$step" said)"

for job in 'bluetooth-forget-' "bluetooth-forget-$pad_a" 'bluetooth-forget-0123456789ab;id' 'bluetooth-forget-0123456789AB' 'bluetooth-forget-0123456789abc' 'bluetooth-forget-*' 'bluetooth-pair x' "bluetooth-pair-$pad_a" 'bluetooth-off' 'bluetooth' 'bluetooth-connect' ' bluetooth-pair'; do
  bluetooth
  ask "$id1" "$job"
  bt_run > /dev/null
  check_has "\"$job\" isn't a job" '"state":"refused","why":"that job isn'"'"'t on the runner'"'"'s list"' "$(result "$id1")"
  check "and touches nothing" "" "$(cat "$BT/log")"
done
for job in bluetooth-look bluetooth-on bluetooth-pair bluetooth-forget-0123456789ab; do
  bluetooth
  printf 'SESSIONS=on\n' > "$work/hub/api/.env"
  ask "$id1" "$job"
  bt_run > /dev/null
  check_has "$job needs CHORES=on, as every job does" "chores are switched off" "$(result "$id1")"
  check "and touches nothing without it" "" "$(cat "$BT/log")"
done
unset BT

bt_ts="$here/../api/src/modules/gadgets/bluetooth.ts"
hub_words() {
  sed -n -E "s/^export const $1 = \[(.*)\] as const;$/\1/p" "$bt_ts" | grep -oE '[a-z]+' | LC_ALL=C sort -u | paste -sd ' '
}
check "the hub's four jobs are the runner's" "forget $(hub_words bluetoothAsks)" "$(sed -n -E 's/^    bluetooth-([a-z]+)(-\*)?\)$/\1/p' "$script" | LC_ALL=C sort -u | paste -sd ' ')"
check "every way it can end is one the hub knows, and the hub knows no other" "$(hub_words bluetoothEnds)" "$({ grep -oE '(bt_finish|bt_tell ended) [a-z]+' "$script" | awk '{ print $NF }'; grep -oE 'why=[a-z]+' "$script" | cut -d= -f2; } | LC_ALL=C sort -u | paste -sd ' ')"
check "and so is everything that can be missing" "$(hub_words bluetoothNeeds)" "$(grep -oE 'needs\+=\([a-z]+\)' "$script" | sed -E 's/.*\((.*)\)/\1/' | LC_ALL=C sort -u | paste -sd ' ')"
check "and every step" "$(hub_words bluetoothSteps)" "$(grep -oE 'bt_tell [a-z]+' "$script" | awk '{ print $2 }' | LC_ALL=C sort -u | paste -sd ' ')"
check "the hub waits longer for pairing than the runner's limit and the time it may wait to be picked up" "yes" "$([ $(($(sed -n -E 's/^export const mostFollowMs = ([0-9]+) \* 60_000;$/\1/p' "$bt_ts") * 60)) -gt $(($(sed -n -E 's/^    bluetooth-pair\) echo ([0-9]+) ;;$/\1/p' "$script") + $(sed -n -E 's/^stale_seconds=([0-9]+)$/\1/p' "$script"))) ] && echo yes)"
cat > "$work/phone.py" << 'FAKE'
import os, sys
print("phone-patches", *sys.argv[1:2], os.environ["HOME_HUB_DIR"])
if len(sys.argv) > 2:
    print(open(sys.argv[2]).read().replace("\n", "|"))
if os.path.exists("/proc/self/fd/9"):
    print("it was handed the lock")
sys.exit(65 if sys.argv[1] == "no" else 0)
FAKE
for what in offer undo no; do
  fresh
  mkdir -p "$work/hub/host"
  cp "$work/phone.py" "$work/hub/host/phone-patches.py"
  ask "$id1" "patches-$what"
  run > /dev/null
  check "patches-$what asks the phone's own script for that and nothing more, without the runner's lock" "phone-patches $what $work/hub" "$(cat "$work/hub/chores/results/$id1.out")"
done
check_has "and a no from it is the job's own ending, for the hub to read" '"state":"done","exit":65' "$(result "$id1")"
fresh
mkdir -p "$work/hub/host"
cp "$work/phone.py" "$work/hub/host/phone-patches.py"
printf 'patches-proof\n%s\n%s\n%s\n' "$(printf 'a%.0s' $(seq 400))" bb cc > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check "a fingerprint's answer is handed over as it came, though it's over 64 bytes" "phone-patches proof $work/hub|patches-proof|$(printf 'a%.0s' $(seq 400))|bb|cc|" "$(paste -sd'|' "$work/hub/chores/results/$id1.out")"
check "and it isn't kept" "" "$(ls -A "$work/hub/chores/results" | grep '^\.proof-')"
fresh
mkdir -p "$work/hub/host"
cp "$work/phone.py" "$work/hub/host/phone-patches.py"
printf 'patches-proof\n%s\n' "$(printf 'a%.0s' $(seq 1100))" > "$work/hub/chores/requests/$id1.job"
run > /dev/null
check_has "one over 1024 bytes is refused unread" '"state":"refused","why":"the request was too long"' "$(result "$id1")"
fresh
ask "$id1" patches-offer
run > /dev/null
check "on a version of the hub without it, it says so" "this version of the hub can't put patches in from the phone" "$(cat "$work/hub/chores/results/$id1.out")"

check "nothing in the runner asks for root" "0" "$(grep -cE '(^|[^a-z])(sudo|su|pkexec|doas)( |$)' "$script")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
