#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/overnight.sh"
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

mkdir -p "$work/bin" "$work/source"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $*" >> "$HOME/docker.log"
if [ "$1" = ps ]; then
  [ -f "$HOME/real-stack" ] && [[ "$*" == *"label=com.docker.compose.project=docker"* ]] && echo 0123456789ab
  exit 0
fi
echo "ℹ tests 3"
exit 0
FAKE
chmod +x "$work/bin/docker"

git -C "$work/source" init --quiet -b main
git -C "$work/source" config user.name test
git -C "$work/source" config user.email test@example.invalid
echo one > "$work/source/one.txt"
git -C "$work/source" add one.txt
git -C "$work/source" commit --quiet -m one
base=$(git -C "$work/source" rev-parse HEAD)

fresh() {
  rm -rf "$work/home" "$work/root"
  mkdir -p "$work/home/.local/bin" "$work/home/overnight/queue" "$work/root/etc/home-hub-lab"
  echo home-hub-lab > "$work/root/etc/home-hub-lab/marker"
  chmod 0644 "$work/root/etc/home-hub-lab/marker"
  printf '[url "%s"]\n\tinsteadOf = https://github.com/example/home-hub\n' "$work/source" > "$work/home/.gitconfig"
  cat > "$work/home/overnight/overnight.env" <<'SETTINGS'
OVERNIGHT=on
OVERNIGHT_REPO=https://github.com/example/home-hub
OVERNIGHT_TASKS=3
OVERNIGHT_TASK_MINUTES=10
OVERNIGHT_HOURS=1
OVERNIGHT_BUDGET_USD=5
OVERNIGHT_WEB=off
SETTINGS
  cat > "$work/home/.local/bin/claude" <<'FAKE'
#!/bin/bash
if [ "${1:-}" = --help ]; then
  for flag in --print --output-format --permission-mode --setting-sources --strict-mcp-config --allowedTools --disallowedTools --append-system-prompt --max-budget-usd; do
    grep -qx -- "$flag" "$HOME/missing-flag" 2> /dev/null || echo "  $flag   something"
  done
  exit 0
fi
printf '%s\n' "$@" > "$HOME/claude-args.$$"
env > "$HOME/claude-env.$$"
cat > "$HOME/claude-stdin.$$"
mode=$(cat "$HOME/fake-mode" 2> /dev/null)
case "$mode" in
  nothing) ;;
  fail) exit 1 ;;
  slow) exit 124 ;;
  invisible) printf 'a\302\240b\n' > made.txt; git add made.txt; git commit --quiet -m made ;;
  two) echo a > a.txt; git add a.txt; git commit --quiet -m a; echo b > b.txt; git add b.txt; git commit --quiet -m b ;;
  *)
    echo made > made.txt
    git add made.txt
    git commit --quiet -m "made it"
    git push origin HEAD > "$HOME/push.out" 2>&1; echo "$?" > "$HOME/push.exit"
    git remote | wc -l > "$HOME/remotes"
    echo "the steps" > OVERNIGHT-STEPS.md
    ;;
esac
printf '{"type":"result","is_error":false,"num_turns":7,"total_cost_usd":1.234,"session_id":"0a1b2c3d-0000-4000-8000-000000000001","result":"Done\\u001b[31m and \\u0007committed."}\n'
FAKE
  chmod +x "$work/home/.local/bin/claude"
}

queue() {
  printf 'base %s\nBuild patch %s: the secret word is %s.\n' "$base" "$1" "${2:-xylophone}" > "$work/home/overnight/queue/$1.task"
}

run() {
  (cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/local/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" "$@" bash "$script" 2>&1)
}

status_of() {
  (cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/local/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" "$@" bash "$script" > /dev/null 2>&1; echo $?)
}

ran_claude() {
  ls "$work/home" | grep -c '^claude-args\.'
}

fresh
rm "$work/root/etc/home-hub-lab/marker"
queue 201
out=$(run)
check_has "with no lab marker it refuses" "refused (not-lab)" "$out"
check "and Claude never runs" "0" "$(ran_claude)"
check "and it exits 3" "3" "$(status_of)"
mkdir -p "$work/home/overnight/reports"
run > /dev/null
check_has "a refusal is written as the night's report, with its reason only" '"result":"refused","why":"not-lab"' "$(cat "$work/home/overnight/reports/"*.json)"

fresh
echo lab > "$work/root/etc/home-hub-lab/marker"
chmod 0644 "$work/root/etc/home-hub-lab/marker"
check_has "a marker that says anything else is refused" "refused (not-lab)" "$(run)"
fresh
rm "$work/root/etc/home-hub-lab/marker"
ln -s "$work/home/overnight.env" "$work/root/etc/home-hub-lab/marker"
check_has "a marker that's a link is refused" "refused (not-lab)" "$(run)"
fresh
chmod 0664 "$work/root/etc/home-hub-lab/marker"
check_has "a marker the group can change is refused" "must not be changeable by anyone but root" "$(run)"
fresh
chmod 0646 "$work/root/etc/home-hub-lab/marker"
check_has "a marker anyone can change is refused" "must not be changeable by anyone but root" "$(run)"
fresh
check_has "a marker that isn't root's is refused" "must be owned by root" "$(run HOME_HUB_LAB_MARKER_UID=12345)"

fresh
mkdir -p "$work/root/etc/home-hub"
touch "$work/root/etc/home-hub/backup.env"
check_has "the real server's backup settings make it refuse" "refused (real-server)" "$(run)"
fresh
mkdir -p "$work/home/docker/api"
touch "$work/home/docker/api/.env"
check_has "the real stack's api/.env makes it refuse" "refused (real-server)" "$(run)"
fresh
mkdir -p "$work/home/hub-memory"
check_has "a copy of the brain makes it refuse" "refused (real-server)" "$(run)"
fresh
touch "$work/home/real-stack"
check_has "containers of the real stack's project make it refuse" "refused (real-server)" "$(run)"

fresh
queue 201
check_has "a GitHub token in the environment makes it refuse" "refused (write-token)" "$(run GH_TOKEN=x)"
check_has "GITHUB_TOKEN too" "refused (write-token)" "$(run GITHUB_TOKEN=x)"
check_has "an SSH agent too" "refused (write-token)" "$(run SSH_AUTH_SOCK=/tmp/agent)"
check "and Claude never ran for any of them" "0" "$(ran_claude)"
fresh
touch "$work/home/.git-credentials"
check_has "git's saved credentials make it refuse" "refused (write-token)" "$(run)"
fresh
mkdir -p "$work/home/.config/git"
touch "$work/home/.config/git/credentials"
check_has "git's saved credentials in ~/.config/git make it refuse" "refused (write-token)" "$(run)"
fresh
touch "$work/home/.netrc"
check_has "a ~/.netrc makes it refuse" "refused (write-token)" "$(run)"
fresh
mkdir -p "$work/home/.config/gh"
touch "$work/home/.config/gh/hosts.yml"
check_has "a GitHub CLI login makes it refuse" "refused (write-token)" "$(run)"
fresh
printf '[credential]\n\thelper = store\n' >> "$work/home/.gitconfig"
check_has "a git credential helper makes it refuse" "refused (write-token)" "$(run)"
fresh
printf '[url "git@github.com:"]\n\tpushInsteadOf = https://github.com/\n' >> "$work/home/.gitconfig"
check_has "a push address rewritten to SSH makes it refuse" "refused (write-token)" "$(run)"
fresh
mkdir -p "$work/home/.ssh"
printf -- '-----BEGIN OPENSSH PRIVATE KEY-----\nfake\n' > "$work/home/.ssh/work_key"
check_has "a private key in ~/.ssh, whatever its name, makes it refuse" "refused (write-token)" "$(run)"
fresh
mkdir -p "$work/home/.ssh"
echo "ssh-ed25519 AAAA example" > "$work/home/.ssh/authorized_keys"
queue 201
check_lacks "authorized_keys alone is fine: it lets Phil in, it reaches nothing" "refused" "$(run)"

fresh
sed -i 's/^OVERNIGHT=on$/OVERNIGHT=off/' "$work/home/overnight/overnight.env"
queue 201
out=$(run)
check_has "with OVERNIGHT off nothing runs" "OVERNIGHT isn't on" "$out"
check "and Claude never runs" "0" "$(ran_claude)"
check "and the task stays queued" "1" "$(ls "$work/home/overnight/queue" | wc -l)"
fresh
sed -i '/^OVERNIGHT=on$/d' "$work/home/overnight/overnight.env"
check_has "with OVERNIGHT missing it's off" "OVERNIGHT isn't on" "$(run)"
fresh
rm "$work/home/overnight/overnight.env"
check_has "with no settings file it refuses" "refused (no-settings)" "$(run)"

fresh
sed -i 's#^OVERNIGHT_REPO=.*#OVERNIGHT_REPO=https://someone:token@github.com/example/home-hub#' "$work/home/overnight/overnight.env"
check_has "a repo address with a name or token in it is refused" "isn't allowed: OVERNIGHT_REPO" "$(run)"
fresh
sed -i 's#^OVERNIGHT_REPO=.*#OVERNIGHT_REPO=git@github.com:example/home-hub.git#' "$work/home/overnight/overnight.env"
check_has "an SSH repo address is refused" "isn't allowed: OVERNIGHT_REPO" "$(run)"
fresh
sed -i 's#^OVERNIGHT_TASKS=.*#OVERNIGHT_TASKS=9#' "$work/home/overnight/overnight.env"
check_has "more than 8 tasks is refused" "OVERNIGHT_TASKS" "$(run)"
fresh
sed -i 's#^OVERNIGHT_WEB=.*#OVERNIGHT_WEB=yes#' "$work/home/overnight/overnight.env"
check_has "OVERNIGHT_WEB takes only on or off" "OVERNIGHT_WEB" "$(run)"

fresh
echo --disallowedTools > "$work/home/missing-flag"
queue 201
check_has "a Claude Code without one of the lock-down options is refused" "refused (claude-changed)" "$(run)"
check "and Claude never ran" "0" "$(ran_claude)"

fresh
echo "sk-ant-oat01-abcdefghijklmnopqrstuvwxyz" > "$work/home/overnight/token"
chmod 644 "$work/home/overnight/token"
check_has "a token file others can read is refused" "refused (token-file)" "$(run)"

fresh
queue 201 xylophone
queue 202 trombone
echo "sk-ant-oat01-abcdefghijklmnopqrstuvwxyz" > "$work/home/overnight/token"
chmod 600 "$work/home/overnight/token"
out=$(run)
check_has "a task with a commit makes a patch" "task 201 patch, 1 commit(s), 1 file(s)" "$out"
check "both tasks ran" "2" "$(ran_claude)"
check "the patch is written" "1" "$(grep -c '^+made$' "$work/home/overnight/out/201/201.patch")"
check "the steps file is kept" "the steps" "$(cat "$work/home/overnight/out/201/steps.md")"
check "and left out of the commit and the loose count" '"loose":0' "$(grep -o '"loose":[0-9]*' "$work/home/overnight/out/201/result.json")"
check "the clone has no remote left to push to" "0" "$(tr -d ' ' < "$work/home/remotes")"
check_lacks "and a push fails" "0" "$(cat "$work/home/push.exit")"
check "the copy has a pre-push hook that refuses" "1" "$(grep -c 'exit 1' "$work/home/overnight/work/201/repo/.git/hooks/pre-push")"
check "the mirror's push address goes nowhere" "no-push.invalid" "$(git -C "$work/home/overnight/mirror.git" config remote.origin.pushurl)"
check "the tasks moved to done" "201.task 202.task" "$(ls "$work/home/overnight/done" | paste -sd ' ')"
args=$(cat "$work/home/"claude-args.* | sort -u)
check_has "Claude runs in print mode" "--print" "$args"
check_has "with nothing that would ask allowed" "dontAsk" "$args"
check_has "with no settings files, so no hooks from the repo" "--setting-sources" "$args"
check_has "with no MCP servers" "--strict-mcp-config" "$args"
check_has "git push is denied" "Bash(git push *)" "$args"
check_has "the GitHub CLI is denied" "Bash(gh *)" "$args"
check_has "the token file is denied, by its absolute path" "Read(//" "$args"
check_has "the reports can't be edited" "Edit(/$work/home/overnight/reports/**)" "$args"
check_has "the web is denied with OVERNIGHT_WEB off" "WebFetch" "$(sed -n '/--disallowedTools/,/--append-system-prompt/p' "$work/home/"claude-args.* | sort -u)"
check_lacks "and isn't allowed" "WebSearch" "$(sed -n '/--allowedTools/,/--disallowedTools/p' "$work/home/"claude-args.* | sort -u)"
check_has "the budget is passed" "5" "$(sed -n '/--max-budget-usd/{n;p}' "$work/home/"claude-args.* | sort -u)"
env_seen=$(cat "$work/home/"claude-env.* | sort -u)
check_has "the plan's token reaches Claude Code" "CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-abcdefghijklmnopqrstuvwxyz" "$env_seen"
check_has "with telemetry off" "DISABLE_TELEMETRY=1" "$env_seen"
check_has "and the non-essential traffic off" "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1" "$env_seen"
check_lacks "and nothing else from the caller's environment" "OVERNIGHT_ROOT" "$env_seen"
check_has "the task's words are its prompt" "trombone" "$(cat "$work/home/"claude-stdin.*)"
report=$(cat "$work/home/overnight/reports/"*.json)
check_has "the night's report lists each task" '"task":"201","result":"patch"' "$report"
check_has "with Claude's numbers" '"turns":7,"costUsd":1.23' "$report"
check_lacks "and never the task's words" "xylophone" "$report"
check_lacks "or the token" "sk-ant" "$report"
check_lacks "or Claude's answer" "committed" "$report"
check "the report is JSON" "ok" "$(python3 -I -c 'import json,sys; json.load(open(sys.argv[1])); print("ok")' "$work/home/overnight/reports/"*.json)"
check "Claude's answer is kept for Phil with control characters taken out" "Done[31m and committed." "$(cat "$work/home/overnight/out/201/answer.txt")"
check "Claude's raw output isn't kept" "0" "$(ls "$work/home/overnight/out/201" | grep -c claude.json)"
check_lacks "the console never shows the token" "sk-ant" "$out"

fresh
queue 203
echo nothing > "$work/home/fake-mode"
check_has "a run that commits nothing says so" "task 203 no-commit" "$(run)"
fresh
queue 204
echo fail > "$work/home/fake-mode"
check_has "a Claude Code that fails says so" "task 204 claude-failed" "$(run)"
fresh
queue 205
echo slow > "$work/home/fake-mode"
check_has "a run past its time says so" "task 205 timed-out" "$(run)"
fresh
queue 206
echo invisible > "$work/home/fake-mode"
run > /dev/null
check_has "invisible characters in a patch are counted" '"invisible":1' "$(cat "$work/home/overnight/out/206/result.json")"
fresh
queue 207
echo two > "$work/home/fake-mode"
check_has "more than one commit is flagged" "task 207 patch-commits, 2 commit(s)" "$(run)"

fresh
printf 'no base line\nBuild it.\n' > "$work/home/overnight/queue/208.task"
check_has "a task with no base line isn't run" "task 208 no-base" "$(run)"
check "and Claude never ran" "0" "$(ran_claude)"
fresh
printf 'base 0123456789abcdef0123456789abcdef01234567\nBuild it.\n' > "$work/home/overnight/queue/209.task"
check_has "a base that isn't in the repo isn't run" "task 209 no-base" "$(run)"
fresh
queue 210
printf 'base %s\n' "$base" > "$work/home/overnight/queue/notes.task"
ln -s "$work/home/overnight/queue/210.task" "$work/home/overnight/queue/211.task"
out=$(run)
check_has "only number-named plain task files are read" "1 task(s) waiting" "$out"

fresh
queue 212
queue 213
queue 214
sed -i 's#^OVERNIGHT_TASKS=.*#OVERNIGHT_TASKS=2#' "$work/home/overnight/overnight.env"
run > /dev/null
check "only OVERNIGHT_TASKS tasks run in a night" "2" "$(ran_claude)"
check_has "and the rest are counted as waiting" '"waiting":1' "$(cat "$work/home/overnight/reports/"*.json)"
check "and stay queued" "214.task" "$(ls "$work/home/overnight/queue")"

fresh
queue 215
out=$(cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/local/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" bash "$script" --dry-run 2>&1)
check_has "a dry run says what it would build" "would build 215" "$out"
check "and runs nothing" "0" "$(ran_claude)"

fresh
queue 216
mkdir -p "$work/home/overnight"
exec 8> "$work/home/overnight/.lock"
flock 8
check_has "a second run while one is going does nothing" "already going" "$(run)"
flock -u 8
exec 8>&-

fresh
sed -i 's#^OVERNIGHT_WEB=.*#OVERNIGHT_WEB=on#' "$work/home/overnight/overnight.env"
queue 217
run > /dev/null
check_has "with OVERNIGHT_WEB on the web is allowed" "WebSearch" "$(sed -n '/--allowedTools/,/--disallowedTools/p' "$work/home/"claude-args.* | sort -u)"

fresh
queue 218
run > /dev/null
mkdir -p "$work/home/overnight/work/218/repo/api"
echo '{}' > "$work/home/overnight/work/218/repo/api/package.json"
rm -f "$work/home/docker.log"
out=$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" bash "$script" test api 2>&1)
check_has "the tests run in a throwaway container" "ℹ tests 3" "$out"
log=$(cat "$work/home/docker.log" | grep ' run ')
check_has "as the image's own user" "--user node" "$log"
check_has "with no capabilities" "--cap-drop ALL" "$log"
check_has "and the package read-only" "/work/218/repo/api:/src:ro" "$log"
check_has "from the image the runner uses" "node:26-alpine" "$log"
check_lacks "never with Docker's socket" "docker.sock" "$log"
check_has "the tests can't run outside tonight's copies" "refused (not-work)" "$(cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" bash "$script" test api 2>&1)"
check "an unknown package is refused" "2" "$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" bash "$script" test anything > /dev/null 2>&1; echo $?)"
rm "$work/root/etc/home-hub-lab/marker"
check_has "and the tests refuse off the lab too" "refused (not-lab)" "$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" bash "$script" test api 2>&1)"

unit=$(cat "$here/home-hub-overnight@.service")
check_has "the unit only starts where the lab's marker is" "ConditionPathExists=/etc/home-hub-lab/marker" "$unit"
check_has "the unit runs as the user named after @, never root" "User=%i" "$unit"
check_has "with no new privileges" "NoNewPrivileges=yes" "$unit"
check "the script's marker is the unit's" "1" "$(grep -c '^marker="$root/etc/home-hub-lab/marker"$' "$script")"
check "the example settings start off" "OVERNIGHT=off" "$(grep '^OVERNIGHT=' "$here/overnight.example.env")"
check "the example repo address is made up" "https://github.com/example/home-hub.git" "$(sed -n 's/^OVERNIGHT_REPO=//p' "$here/overnight.example.env")"
check "the main compose file never names it" "0" "$(grep -c overnight "$here/../docker-compose.yaml")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
