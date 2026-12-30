#!/bin/bash

set -u
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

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
cat > "$work/bin/systemctl" <<'FAKE'
#!/bin/bash
[ "$*" = "is-active --quiet lab-guard" ] && [ "${FAKE_GUARD:-on}" = on ]
FAKE
cat > "$work/bin/tailscale" <<'FAKE'
#!/bin/bash
[ "$*" = "status --json --peers=false" ] || exit 1
if [ "${FAKE_TAGS:-on}" = on ]; then
  printf '{\n  "Self": {\n    "HostName": "lab",\n    "Tags": [\n      "tag:example-lab"\n    ]\n  }\n}\n'
else
  printf '{\n  "Self": {\n    "HostName": "lab"\n  }\n}\n'
fi
FAKE
cat > "$work/bin/ip" <<'FAKE'
#!/bin/bash
[ "$*" = "-4 route show default" ] || exit 1
[ "${FAKE_GATEWAY:-127.0.0.1}" = none ] || echo "default via ${FAKE_GATEWAY:-127.0.0.1} dev eth0 proto dhcp metric 100"
FAKE
chmod +x "$work/bin/systemctl" "$work/bin/tailscale" "$work/bin/ip"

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
  printf '[url "%s"]\n\tinsteadOf = https://github.com/example/home-hub\n[safe]\n\tbareRepository = explicit\n' "$work/source" > "$work/home/.gitconfig"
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
tr '\0' '\n' < "/proc/$$/environ" > "$HOME/claude-handed.$$"
cat > "$HOME/claude-stdin.$$"
mode=$(cat "$HOME/fake-mode" 2> /dev/null)
case "$mode" in
  nothing) ;;
  fail) exit 1 ;;
  slow) exit 124 ;;
  invisible) printf 'a\302\240b\n' > made.txt; git add made.txt; git commit --quiet -m made ;;
  reordered) printf 'a\342\201\246b\n\363\240\201\201c\n++d\302\255\n++plain\n' > made.txt; git add made.txt; git commit --quiet -m made ;;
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
  (cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/local/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 "$@" bash "$script" 2>&1)
}

status_of() {
  (cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/local/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 "$@" bash "$script" > /dev/null 2>&1; echo $?)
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
queue 201
check_has "it says what the hours do: no task starts after them, and one that's going is left to finish" "10 minutes each, no new one after 1 hours, web off." "$(run)"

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
queue 205
python3 -c 'import socket, time; s = socket.socket(); s.bind(("127.0.0.1", 0)); s.listen(8); print(s.getsockname()[1], flush=True); time.sleep(300)' > "$work/listener.port" &
listener=$!
for _ in $(seq 50); do [ -s "$work/listener.port" ] && break; sleep 0.1; done
open_port=$(cat "$work/listener.port")
check_has "a lab whose firewall unit isn't running refuses" "refused (not-isolated). This lab isn't kept off the home network: the lab's firewall unit, lab-guard, isn't running" "$(run FAKE_GUARD=off)"
check_has "as does one with no Tailscale tag" "refused (not-isolated)" "$(run FAKE_TAGS=off)"
check_has "or one that can reach the router" "the router answers on port $open_port" "$(run HOME_HUB_LAB_ROUTER_PORTS=$open_port)"
kill "$listener" 2> /dev/null
check "and Claude never ran for any of them" "0" "$(ran_claude)"
mkdir -p "$work/home/overnight/reports"
run FAKE_GUARD=off > /dev/null
check_has "the refusal is the night's report" '"result":"refused","why":"not-isolated"' "$(cat "$work/home/overnight/reports/"*.json)"

fresh
queue 201
check_has "a GitHub token in the environment makes it refuse" "refused (write-token)" "$(run GH_TOKEN=x)"
check_has "GITHUB_TOKEN too" "refused (write-token)" "$(run GITHUB_TOKEN=x)"
check_has "an SSH agent too" "refused (write-token)" "$(run SSH_AUTH_SOCK=/tmp/agent)"
check_has "VS Code's git handle too" "refused (write-token)" "$(run VSCODE_GIT_IPC_HANDLE=/tmp/vscode-git.sock)"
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
printf '[credential]\n\thelper = store\n' > "$work/home/more.gitconfig"
printf '[include]\n\tpath = %s\n' "$work/home/more.gitconfig" >> "$work/home/.gitconfig"
check_has "even one brought in by an include" "refused (write-token)" "$(run)"
fresh
printf '[url "https://someone:not-a-real-token@github.example/"]\n\tinsteadOf = https://github.example/\n' >> "$work/home/.gitconfig"
check_has "an address rewritten to one with a token in it" "refused (write-token)" "$(run)"
fresh
printf '[http "https://github.example/"]\n\textraheader = AUTHORIZATION: basic bm90LXJlYWw=\n' >> "$work/home/.gitconfig"
check_has "an extra header for git's requests" "refused (write-token)" "$(run)"
fresh
printf '[core]\n\tsshCommand = ssh -i /tmp/key\n' >> "$work/home/.gitconfig"
check_has "an SSH command in git's settings" "refused (write-token)" "$(run)"
fresh
printf '[url "https://github.example/"]\n\tinsteadOf = gh:\n' >> "$work/home/.gitconfig"
check_lacks "a rewrite with no name or token in it is fine" "refused (write-token)" "$(run)"
fresh
check_has "or set through the environment" "refused (write-token). GIT_CONFIG_COUNT is set" "$(run GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0=store)"
check_has "an SSH command of its own too" "refused (write-token). GIT_SSH_COMMAND is set" "$(run 'GIT_SSH_COMMAND=ssh -i /tmp/key')"
check_has "an askpass that isn't false too" "refused (write-token). GIT_ASKPASS is set" "$(run GIT_ASKPASS=/usr/bin/true)"
mkdir -p "$work/home/xdg/git"
touch "$work/home/xdg/git/credentials"
check_has "and saved credentials where XDG_CONFIG_HOME points" "refused (write-token)" "$(run XDG_CONFIG_HOME="$work/home/xdg")"
rm -rf "$work/home/xdg"
mkdir -p "$work/home/gh"
touch "$work/home/gh/hosts.yml"
check_has "or a GitHub CLI login where GH_CONFIG_DIR points" "refused (write-token). The GitHub CLI has a login here" "$(run GH_CONFIG_DIR="$work/home/gh")"
rm -rf "$work/home/gh"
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
cat > "$work/bin/env" <<'FAKE'
#!/bin/bash
printf 'env %s\n' "$*" >> "$HOME/command-lines.log"
PATH="${PATH#*:}" exec env "$@"
FAKE
cat > "$work/home/.local/bin/timeout" <<'FAKE'
#!/bin/bash
printf 'timeout %s\n' "$*" >> "$HOME/command-lines.log"
PATH="${PATH#*:}" exec timeout "$@"
FAKE
printf '#!/bin/bash\nprintf '"'"'python3 %%s\\n'"'"' "$*" >> "$HOME/command-lines.log"\nexec %q "$@"\n' "$(command -v python3)" > "$work/home/.local/bin/python3"
chmod +x "$work/bin/env" "$work/home/.local/bin/timeout" "$work/home/.local/bin/python3"
out=$(run)
rm -f "$work/bin/env"
check_has "a task with a commit makes a patch" "task 201 patch, 1 commit(s), 1 file(s)" "$out"
check "both tasks ran" "2" "$(ran_claude)"
check "the patch is written" "1" "$(grep -c '^+made$' "$work/home/overnight/out/201/201.patch")"
check "the steps file is kept" "the steps" "$(cat "$work/home/overnight/out/201/steps.md")"
check "and left out of the commit and the loose count" '"loose":0' "$(grep -o '"loose":[0-9]*' "$work/home/overnight/out/201/result.json")"
check "the clone has no remote left to push to" "0" "$(tr -d ' ' < "$work/home/remotes")"
check_lacks "and a push fails" "0" "$(cat "$work/home/push.exit")"
check "the copy has a pre-push hook that refuses" "1" "$(grep -c 'exit 1' "$work/home/overnight/work/201/repo/.git/hooks/pre-push")"
check "the mirror's push address goes nowhere" "no-push.invalid" "$(git --git-dir="$work/home/overnight/mirror.git" config remote.origin.pushurl)"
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
check_has "Claude's own command line is among those recorded" "--print" "$(grep '^timeout ' "$work/home/command-lines.log")"
check "the command that empties the environment is among those recorded, once a task" "2" "$(grep -c '^env -i ' "$work/home/command-lines.log")"
check "and so is the one that takes the token in, once a task" "2" "$(grep -c '^python3 -I ' "$work/home/command-lines.log")"
check_lacks "the token is never on a command line, where ps would show it: not env's, not python3's, not timeout's" "sk-ant" "$(cat "$work/home/command-lines.log")"
check_lacks "nor Claude's own" "sk-ant" "$args"
check "Claude Code gets exactly the environment it's given, nothing more" "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC CLAUDE_CODE_OAUTH_TOKEN DISABLE_AUTOUPDATER DISABLE_ERROR_REPORTING DISABLE_TELEMETRY ENABLE_CLAUDEAI_MCP_SERVERS GIT_ASKPASS GIT_TERMINAL_PROMPT HOME LANG PATH SSH_ASKPASS TERM" "$(printf '%s\n' "$env_seen" | sed -n -E 's/^([A-Z_]+)=.*/\1/p' | grep -v -x -e PWD -e SHLVL -e _ -e OLDPWD | sort -u | paste -sd ' ')"
check "the token it was started with is the file's" "CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-abcdefghijklmnopqrstuvwxyz" "$(cat "$work/home/"claude-handed.* | grep '^CLAUDE_CODE_OAUTH_TOKEN=' | sort -u)"
check "no file holding the token is left behind: in the whole home folder only the token file has it, beside the stand-in Claude Code's own records of what it was handed" "overnight/token" "$(grep -rl 'sk-ant' "$work/home" | sed "s#^$work/home/##" | grep -v -e '^claude-env\.' -e '^claude-handed\.' | sort -u | paste -sd ' ')"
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
queue 215
echo "sk-ant-oat01-abcdefghijklmnopqrstuvwxyz" > "$work/home/overnight/token"
chmod 600 "$work/home/overnight/token"
out=$(run SHELLOPTS=braceexpand:hashall:interactive-comments SNEAKED_IN=yes 'BASH_FUNC_x%%=() { echo swapped; }' 'odd.name=leak' 'lower_case=leak')
check_has "a caller's environment holding a read-only variable, an exported function and names bash can't hold still runs the task" "task 215 patch" "$out"
check "and Claude ran once" "1" "$(ran_claude)"
check "started with exactly the listed names and nothing else, read from the kernel's own copy: no PWD, SHLVL or _ either" "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC CLAUDE_CODE_OAUTH_TOKEN DISABLE_AUTOUPDATER DISABLE_ERROR_REPORTING DISABLE_TELEMETRY ENABLE_CLAUDEAI_MCP_SERVERS GIT_ASKPASS GIT_TERMINAL_PROMPT HOME LANG PATH SSH_ASKPASS TERM" "$(cat "$work/home/"claude-handed.* | sed 's/=.*//' | sort -u | paste -sd ' ')"
check_lacks "so the exported function never reaches it" "BASH_FUNC" "$(cat "$work/home/"claude-handed.*)"
check_lacks "nor its body" "swapped" "$(cat "$work/home/"claude-handed.*)"
check_lacks "nor the oddly named entry" "leak" "$(cat "$work/home/"claude-handed.*)"
check_lacks "nor the caller's other variables" "SNEAKED_IN" "$(cat "$work/home/"claude-handed.*)"
fresh
queue 216
run CLAUDE_CONFIG_DIR="$work/home/config" > /dev/null
check "CLAUDE_CONFIG_DIR, when the caller has one, is the only name added, and with no token file there's no token name" "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC CLAUDE_CONFIG_DIR DISABLE_AUTOUPDATER DISABLE_ERROR_REPORTING DISABLE_TELEMETRY ENABLE_CLAUDEAI_MCP_SERVERS GIT_ASKPASS GIT_TERMINAL_PROMPT HOME LANG PATH SSH_ASKPASS TERM" "$(cat "$work/home/"claude-handed.* | sed 's/=.*//' | sort -u | paste -sd ' ')"
fresh
queue 206
echo invisible > "$work/home/fake-mode"
run > /dev/null
check_has "invisible characters in a patch are counted" '"invisible":1' "$(cat "$work/home/overnight/out/206/result.json")"
fresh
queue 206
echo reordered > "$work/home/fake-mode"
run > /dev/null
check_has "so are the ones that reorder text, the hidden tag letters, and any on a line that starts with ++" '"invisible":3' "$(cat "$work/home/overnight/out/206/result.json")"
fresh
queue 208
run > /dev/null
rm -f "$work/home/overnight/overnight.token"
queue 209
out=$(run)
report=$(cat "$work/home/overnight/reports/"*.json)
check "a second run the same night adds to the report instead of replacing it" "208 209" "$(python3 -I -c 'import json,sys; print(*[one["task"] for one in json.load(open(sys.argv[1]))["tasks"]])' "$work/home/overnight/reports/"*.json)"
check_has "and says only how many it did itself" "done, 1 task(s) tried" "$out"
run > /dev/null
check "nor does a run with nothing queued empty it" "208 209" "$(python3 -I -c 'import json,sys; print(*[one["task"] for one in json.load(open(sys.argv[1]))["tasks"]])' "$work/home/overnight/reports/"*.json)"
report=$(cat "$work/home/overnight/reports/"*.json)
run GH_TOKEN=x > /dev/null
check "and a refused run leaves it alone" "$report" "$(cat "$work/home/overnight/reports/"*.json)"
fresh
queue 217
cat > "$work/bin/git" <<'FAKE'
#!/bin/bash
[[ "$*" == *" remote.origin.pushurl "* ]] && exit 1
PATH="${PATH#*:}" exec git "$@"
FAKE
chmod +x "$work/bin/git"
check_has "a copy whose push address can't be turned off stops the night" "refused (fetch). The copy's push address couldn't be turned off." "$(run)"
rm -f "$work/bin/git"
check "and Claude never ran" "0" "$(ran_claude)"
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
out=$(cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/local/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 bash "$script" --dry-run 2>&1)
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
out=$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 bash "$script" test api 2>&1)
check_has "the tests run in a throwaway container" "ℹ tests 3" "$out"
log=$(cat "$work/home/docker.log" | grep ' run ')
check_has "as the image's own user" "--user node" "$log"
check_has "with no capabilities" "--cap-drop ALL" "$log"
check_has "and the package read-only" "/work/218/repo/api:/src:ro" "$log"
check_has "from the image the runner uses" "node:26-alpine" "$log"
out=$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/false SSH_ASKPASS=/bin/false bash "$script" test api 2>&1)
check_has "the tests still run with the askpass helpers overnight gives Claude, which can only fail" "ℹ tests 3" "$out"
check_lacks "never with Docker's socket" "docker.sock" "$log"
check_has "the tests can't run outside tonight's copies" "refused (not-work)" "$(cd "$work/home" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 bash "$script" test api 2>&1)"
check "an unknown package is refused" "2" "$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 bash "$script" test anything > /dev/null 2>&1; echo $?)"
rm "$work/root/etc/home-hub-lab/marker"
check_has "and the tests refuse off the lab too" "refused (not-lab)" "$(cd "$work/home/overnight/work/218/repo" && env -i HOME="$work/home" PATH="$work/bin:/usr/bin:/bin" OVERNIGHT_ROOT="$work/root" HOME_HUB_LAB_MARKER_UID="$(id -u)" HOME_HUB_LAB_ROUTER_PORTS=1 bash "$script" test api 2>&1)"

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
