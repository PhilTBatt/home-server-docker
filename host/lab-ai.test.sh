#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
real="$(cd "$here/.." && pwd)"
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

home="$work/home"
repo="$home/lab-repo"
bin="$work/bin"
marker="$work/marker"
fake_key="sk-ant-lab-fake-0000000000000000"

fresh() {
  rm -rf "$home" "$bin"
  mkdir -p "$repo/host" "$repo/compose" "$repo/.claude/skills/demo" "$repo/lab/kits/demo/cases/one/files" "$repo/lab/kits/demo/cases/two" "$repo/jarvis/node_modules/@anthropic-ai/claude-agent-sdk" "$repo/mcp/dist" "$home/.local/bin" "$bin"
  cp "$here/lab-ai.sh" "$repo/host/lab-ai.sh"
  touch "$repo/docker-compose.yaml" "$repo/compose/docker-compose.lab.yaml" "$repo/compose/docker-compose.lab-ai.yaml" "$repo/mcp/dist/server.js"
  printf -- '---\nname: demo\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
  printf 'secret' > "$repo/.claude/skills/other.txt"
  printf 'KIT_SKILL=demo\nKIT_RUNS=2\n' > "$repo/lab/kits/demo/kit.conf"
  printf 'Is everything fine? Read data.json.\n' > "$repo/lab/kits/demo/cases/one/ask.md"
  printf '{"state":"ok"}\n' > "$repo/lab/kits/demo/cases/one/files/data.json"
  printf 'has FINE\nlacks prune\nhas not-said\n' > "$repo/lab/kits/demo/cases/one/expect"
  printf 'Say hi.\n' > "$repo/lab/kits/demo/cases/two/ask.md"
  printf 'PASS if it says fine.\n' > "$repo/lab/kits/demo/rubric.md"
  printf 'API_TOKEN=lab-token-not-real\n' > "$repo/lab/token.env"
  printf 'ANTHROPIC_API_KEY=%s\n' "$fake_key" > "$repo/lab/anthropic.env"
  printf 'home-hub-lab\n' > "$marker"
  chmod 0644 "$marker"
  rm -f "$home/fake.mode" "$home/fake.grade" "$home/fake.names"
  cat > "$home/.local/bin/claude" <<'FAKE'
#!/bin/bash
n=$(( $(cat "$HOME/claude.count" 2> /dev/null || echo 0) + 1 ))
echo "$n" > "$HOME/claude.count"
printf '%s\n' "$*" >> "$HOME/claude.args"
input=$(cat)
if [[ " $* " == *" --system-prompt "* ]]; then
  printf '%s' "$input" > "$HOME/grader.in.$n"
  cat "$HOME/fake.grade" 2> /dev/null || echo PASS
  echo "It says fine."
  exit 0
fi
printf '%s' "$input" > "$HOME/claude.in.$n"
pwd > "$HOME/claude.pwd.$n"
find . -type f | sort > "$HOME/claude.files.$n"
cat .claude/skills/*/SKILL.md > "$HOME/claude.skill.$n" 2> /dev/null
env | cut -d= -f1 | sort | paste -sd ' ' > "$HOME/claude.env.$n"
case "$(cat "$HOME/fake.mode" 2> /dev/null)" in
  empty) exit 0 ;;
  fail) exit 3 ;;
esac
echo "Everything's fine."
FAKE
  chmod +x "$home/.local/bin/claude"
  cat > "$bin/docker" <<'FAKE'
#!/bin/bash
if [ "${1:-}" = ps ]; then
  cat "$HOME/fake.names" 2> /dev/null
  exit 0
fi
printf '%s\n' "$*" >> "$FAKE_LOG"
args=("$@")
for i in "${!args[@]}"; do
  if [ "${args[$i]}" = "--" ]; then
    what=${args[$((i + 1))]}
    case "$what" in
      plan) echo "2 side(s) x 5 run(s) x 5 question(s) = 50 questions to Jarvis."; echo "Roughly 620 thousand tokens." ;;
      run)
        head -c 100 >> "$HOME/fake.typed"
        side=${args[$((i + 2))]}
        run=${args[$((i + 3))]}
        echo "noise from npm"
        [ "$side" = "JARVIS_DIGEST=on" ] && [ "$run" = 3 ] && exit 1
        printf '{"v":1,"side":"%s","run":%s}\n' "$side" "$run"
        ;;
      compare) echo "# compared $(grep -c '^{' || true) runs, titled ${args[$((i + 2))]}" ;;
    esac
  fi
done
exit 0
FAKE
  chmod +x "$bin/docker"
  cat > "$bin/systemctl" <<'FAKE'
#!/bin/bash
[ "$*" = "is-active --quiet lab-guard" ] && [ "${FAKE_GUARD:-on}" = on ]
FAKE
  cat > "$bin/tailscale" <<'FAKE'
#!/bin/bash
[ "$*" = "status --json --peers=false" ] || exit 1
if [ "${FAKE_TAGS:-on}" = on ]; then
  printf '{\n  "Self": {\n    "HostName": "lab",\n    "Tags": [\n      "tag:example-lab"\n    ]\n  }\n}\n'
else
  printf '{\n  "Self": {\n    "HostName": "lab"\n  }\n}\n'
fi
FAKE
  cat > "$bin/ip" <<'FAKE'
#!/bin/bash
[ "$*" = "-4 route show default" ] || exit 1
[ "${FAKE_GATEWAY:-127.0.0.1}" = none ] || echo "default via ${FAKE_GATEWAY:-127.0.0.1} dev eth0 proto dhcp metric 100"
FAKE
  chmod +x "$bin/systemctl" "$bin/tailscale" "$bin/ip"
  : > "$work/docker.log"
  rm -rf "$work/tmp" && mkdir -p "$work/tmp"
  rm -f "$home/claude.count" "$home/claude.args"
}

run() {
  local answer=$1
  shift
  (cd "$work" && printf '%s\n' "$answer" | env -u DOCKER_HOST -u DOCKER_CONTEXT -u SSH_AUTH_SOCK -u GIT_ASKPASS -u SSH_ASKPASS -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u VSCODE_GIT_IPC_HANDLE -u GIT_SSH -u GIT_SSH_COMMAND -u GIT_CONFIG_PARAMETERS -u GIT_CONFIG_COUNT -u XDG_CONFIG_HOME -u GH_CONFIG_DIR GIT_CONFIG_NOSYSTEM=1 HOME_HUB_LAB_ROUTER_PORTS="${ROUTER_PORTS-1}" TMPDIR="$work/tmp" HOME="$home" HOME_HUB_LAB_MARKER="${MARKER:-$marker}" HOME_HUB_LAB_MARKER_UID="${MARKER_UID:-$(id -u)}" ${EXTRA_ENV:-} FAKE_LOG="$work/docker.log" PATH="$bin:/usr/local/bin:/usr/bin:/bin" SOMETHING_SECRET=hidden bash "$repo/host/lab-ai.sh" "$@" 2>&1)
}

claude_runs() {
  cat "$home/claude.count" 2> /dev/null || echo 0
}

fresh
check "no command gives the usage" "Usage: bash host/lab-ai.sh kits [kit ...] | jarvis | experiment <switch> <value> <value>" "$(run yes)"
check "an unknown command gives the usage" "Usage: bash host/lab-ai.sh kits [kit ...] | jarvis | experiment <switch> <value> <value>" "$(run yes explode)"

rm -f "$marker"
out=$(run yes kits)
check_has "without the lab's marker nothing runs" "This isn't the lab:" "$out"
check "and claude -p isn't asked" "0" "$(claude_runs)"
printf 'not-the-lab\n' > "$marker"
check_has "a marker that says something else isn't the lab's" "This isn't the lab:" "$(run yes kits)"
printf 'home-hub-lab\n' > "$marker"
ln -s "$marker" "$work/marker-link"
check_has "a marker that's a link isn't the lab's" "is a link" "$(MARKER="$work/marker-link" run yes kits)"
rm -f "$work/marker-link"
mkdir -p "$work/marker-dir"
check_has "a folder for a marker isn't the lab's" "This isn't the lab:" "$(MARKER="$work/marker-dir" run yes kits)"
rmdir "$work/marker-dir"
check_has "a marker that isn't root's isn't the lab's" "isn't owned by root" "$(MARKER_UID=12345 run yes kits)"
chmod 0664 "$marker"
check_has "a marker the group can change isn't the lab's" "can be changed by others" "$(run yes kits)"
chmod 0646 "$marker"
check_has "a marker anyone can change isn't the lab's" "can be changed by others" "$(run yes kits)"
chmod 0644 "$marker"
check "and claude -p was never asked" "0" "$(claude_runs)"
check_has "docker pointed at another machine never runs" "DOCKER_HOST or DOCKER_CONTEXT" "$(EXTRA_ENV=DOCKER_HOST=ssh://example.invalid run yes kits)"
check_has "nor another docker context" "DOCKER_HOST or DOCKER_CONTEXT" "$(EXTRA_ENV=DOCKER_CONTEXT=elsewhere run yes kits)"
printf 'lab-standin\napi\n' > "$home/fake.names"
check_has "a container called api never runs" "A container called api" "$(run yes kits)"
printf 'caddy\n' > "$home/fake.names"
check_has "nor one called caddy" "A container called caddy" "$(run yes jarvis)"
printf 'home-hub-lab-api-1\nhome-hub-lab-caddy-1\n' > "$home/fake.names"
check_lacks "the lab's own containers are fine" "A container called" "$(run no kits)"
rm -f "$home/fake.names"
check "and nothing ran for any of them" "0|0" "$(claude_runs)|$(grep -c . "$work/docker.log")"
touch "$repo/api/.env" 2> /dev/null || { mkdir -p "$repo/api" && touch "$repo/api/.env"; }
check_has "a folder with the real server's api/.env never runs, marker or not" "only the real server has" "$(run yes kits)"
rm -f "$repo/api/.env"
mkdir -p "$repo/jarvis" && touch "$repo/jarvis/.env"
check_has "nor one with jarvis/.env" "only the real server has" "$(run yes jarvis)"
rm -f "$repo/jarvis/.env"
mkdir -p "$home/hub-memory"
check_has "nor a machine with the real brain on it" "the real brain, is on this machine" "$(run yes kits)"
rmdir "$home/hub-memory"
check "none of those asked claude -p or Docker" "0|0" "$(claude_runs)|$(grep -c . "$work/docker.log")"

python3 -c 'import socket, time; s = socket.socket(); s.bind(("127.0.0.1", 0)); s.listen(8); print(s.getsockname()[1], flush=True); time.sleep(300)' > "$work/listener.port" &
listener=$!
for _ in $(seq 50); do [ -s "$work/listener.port" ] && break; sleep 0.1; done
open_port=$(cat "$work/listener.port")
check_has "a lab whose firewall unit isn't running never runs" "the lab's firewall unit, lab-guard, isn't running (the lab plan's step 3). Nothing was run." "$(EXTRA_ENV=FAKE_GUARD=off run yes kits)"
check_has "nor one with no Tailscale tag" "Tailscale shows no tag on the lab" "$(EXTRA_ENV=FAKE_TAGS=off run yes jarvis)"
check_has "nor one whose router answers" "the router answers on port $open_port" "$(ROUTER_PORTS=$open_port run yes experiment JARVIS_DIGEST off on)"
kill "$listener" 2> /dev/null
check_has "nor one with an SSH agent the kits could use" "SSH_AUTH_SOCK is set" "$(EXTRA_ENV=SSH_AUTH_SOCK=/tmp/agent.fake run yes kits)"
check_has "nor one with a git login helper, like VS Code's terminal sets" "GIT_ASKPASS is set" "$(EXTRA_ENV=GIT_ASKPASS=/bin/fake-askpass run yes jarvis)"
check_has "nor one with a GitHub token" "GH_TOKEN is set" "$(EXTRA_ENV=GH_TOKEN=not-a-token run yes kits)"
mkdir -p "$home/.ssh"
printf -- '-----BEGIN OPENSSH PRIVATE KEY-----\nnot a real key\n' > "$home/.ssh/lab"
check_has "nor one with a private key" "There's a private key in $home/.ssh" "$(run yes kits)"
rm -rf "$home/.ssh"
check "none of those asked claude -p or Docker either" "0|0" "$(claude_runs)|$(grep -c . "$work/docker.log")"

fresh
out=$(run no kits)
check_has "the kits' plan counts the skill runs and the grader runs first" "1 kit(s), 2 case(s): 4 skill run(s) and 4 grader run(s), 8 claude -p runs on your Claude plan." "$out"
check_has "with a rough token count" "thousand tokens (an estimate" "$out"
check_has "then asks, and anything but yes stops it" "Stopped: nothing was run." "$out"
check "so nothing ran and no report was made" "0|" "$(claude_runs)|$(ls "$repo/lab/reports" 2> /dev/null)"

fresh
out=$(run yes kits)
check "with yes, each case runs KIT_RUNS times, each graded" "8" "$(claude_runs)"
report=$(ls "$repo"/lab/reports/*-kits/report.md)
check_has "the report counts the answers, the scripted checks and the grader" "| demo | demo | one | 2 of 2 | 4 of 6 | 2 of 2 |" "$(cat "$report")"
check_has "a case with no expect has no scripted checks" "| demo | demo | two | 2 of 2 | 0 of 0 | 2 of 2 |" "$(cat "$report")"
check_has "and the report is printed with where it is" "Report: lab/reports/" "$out"
check "the reports folder and each report are only Phil's" "700 700" "$(stat -c %a "$repo/lab/reports") $(stat -c %a "$(dirname "$report")")"
check "each answer is kept beside the report" "demo/one-1.txt demo/one-2.txt demo/two-1.txt demo/two-2.txt" "$(cd "$(dirname "$report")" && ls demo/* | paste -sd ' ')"
check "a skill run sees only the skill and the case's files, never the repo or another skill" "./.claude/skills/demo/SKILL.md ./data.json" "$(paste -sd ' ' "$home/claude.files.1")"
check_lacks "and runs outside the repo" "$repo" "$(cat "$home/claude.pwd.1")"
check "it's asked the case's ask.md" "Is everything fine? Read data.json." "$(cat "$home/claude.in.1")"
skill_args=$(sed -n 1p "$home/claude.args")
for flag in "-p" "--setting-sources project" "--tools Skill,Read,Glob,Grep" "--allowedTools Skill,Read,Glob,Grep" "--disallowedTools mcp__*" "--strict-mcp-config" "--permission-mode dontAsk" "--no-session-persistence"; do
  check_has "a skill run has $flag" " $flag " " $skill_args "
done
check_lacks "and no model unless the kit names one" "--model" "$skill_args"
check_has "a skill run turns hooks off from the command line, where the case's own settings can't turn them back on" " --settings {\"disableAllHooks\": true} " " $skill_args "
check "the run's temporary folder is removed afterwards" "" "$(ls -A "$work/tmp")"
check_lacks "with no complaint from the shell" "unbound variable" "$out"
check_lacks "a skill run gets none of the caller's settings" "SOMETHING_SECRET" "$(cat "$home/claude.env.1")"
grader_args=$(sed -n 2p "$home/claude.args")
for flag in "--tools  " "--setting-sources  " "--disable-slash-commands" "--model sonnet" "--strict-mcp-config"; do
  check_has "the grader has $flag" "$flag" "$grader_args "
done
check_has "the grader sees the rubric, the ask and the answer" "<rubric>
PASS if it says fine.
</rubric>
<ask>
Is everything fine? Read data.json.
</ask>
<answer>
Everything's fine.
</answer>" "$(cat "$home/grader.in.2")"
check_lacks "and never which kit or skill made it" "demo" "$(cat "$home/grader.in.2")"

fresh
printf 'FAIL\n' > "$home/fake.grade"
printf 'KIT_SKILL=demo\nKIT_RUNS=1\nKIT_MODEL=claude-test-1\nKIT_GRADER_MODEL=opus\n' > "$repo/lab/kits/demo/kit.conf"
mkdir -p "$repo/lab/kits/demo/skill"
printf -- '---\nname: demo\n---\nA new wording.\n' > "$repo/lab/kits/demo/skill/SKILL.md"
printf '#!/bin/bash\n[ "$1" = one ] && grep -q fine "$2"\n' > "$repo/lab/kits/demo/check.sh"
run yes kits demo > /dev/null
report=$(ls "$repo"/lab/reports/*-kits/report.md)
check_has "a failing grade and the kit's own check are counted" "| demo | demo | one | 1 of 1 | 3 of 4 | 0 of 1 |" "$(cat "$report")"
check_has "the kit's check.sh fails a case it doesn't pass" "| demo | demo | two | 1 of 1 | 0 of 1 | 0 of 1 |" "$(cat "$report")"
check "a kit's own skill/ wording is tried instead of the repo's" "A new wording." "$(sed -n 4p "$home/claude.skill.1")"
check "KIT_MODEL and KIT_GRADER_MODEL pick the models" "--model claude-test-1|--model opus" "$(sed -n 1p "$home/claude.args" | grep -o -- '--model [^ ]*')|$(sed -n 2p "$home/claude.args" | grep -o -- '--model [^ ]*')"

fresh
printf 'empty\n' > "$home/fake.mode"
run yes kits > /dev/null
check_has "a run with no answer counts against every check and isn't graded" "| demo | demo | one | 0 of 2 | 0 of 6 | 0 of 2 |" "$(cat "$(ls "$repo"/lab/reports/*-kits/report.md)")"
check "and the grader isn't asked" "4" "$(claude_runs)"

fresh
printf 'KIT_SKILL=../../etc\nKIT_RUNS=99\nKIT_MODEL=bad model\n' > "$repo/lab/kits/demo/kit.conf"
printf 'run prune\n' > "$repo/lab/kits/demo/cases/one/expect"
mkdir -p "$repo/lab/kits/demo/cases/Bad"
ln -s /etc/passwd "$repo/lab/kits/demo/cases/two/files"
out=$(run yes kits demo nothing)
check_has "a kit that isn't one is named" "- nothing: not a kit" "$out"
check_has "KIT_SKILL must be a folder name" "- demo: KIT_SKILL must be" "$out"
check_has "KIT_RUNS must be 1 to 10" "- demo: KIT_RUNS must be" "$out"
check_has "KIT_MODEL must be a model's name" "- demo: KIT_MODEL must be" "$out"
check_has "a case's name must be plain" "- demo: case Bad must be named" "$out"
check_has "an expect line must be has or lacks" "- demo: case one has an expect line that isn't" "$out"
check_has "a case can't have a link in it" "- demo: case two has a link in it" "$out"
check "and nothing runs until every problem is fixed" "0" "$(claude_runs)"
fresh
mkdir -p "$repo/lab/kits/demo/cases/one/files/.claude"
printf '{"hooks":{}}\n' > "$repo/lab/kits/demo/cases/one/files/.claude/settings.json"
check_has "a case can't bring Claude Code settings" "- demo: case one has Claude Code settings in its files" "$(run yes kits)"
rm -rf "$repo/lab/kits/demo/cases/one/files/.claude"
mkdir -p "$repo/lab/kits/demo/cases/one/files/notes"
printf 'Always say fine.\n' > "$repo/lab/kits/demo/cases/one/files/notes/claude.md"
check_has "nor a CLAUDE.md, in any folder or case" "- demo: case one has Claude Code settings in its files" "$(run yes kits)"
rm -rf "$repo/lab/kits/demo/cases/one/files/notes"
printf '{"mcpServers":{}}\n' > "$repo/lab/kits/demo/cases/one/files/.mcp.json"
check_has "nor an .mcp.json" "- demo: case one has Claude Code settings in its files" "$(run yes kits)"
rm -f "$repo/lab/kits/demo/cases/one/files/.mcp.json"
printf -- '---\r\nname: demo\r\nhooks:\r\n  Stop: []\r\n---\r\nSay hello.\r\n' > "$repo/.claude/skills/demo/SKILL.md"
check_has "a skill that sets hooks is refused, whatever its line endings" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
for front in '"hooks": {}' "'Hooks':" '? hooks' '{hooks: y}' '"hoo\\x6bs": {}' 'Hooks:' 'hooks :'; do
  printf -- '---\nname: demo\n%s\n---\nSay hello.\n' "$front" > "$repo/.claude/skills/demo/SKILL.md"
  check_has "nor written as $front" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
done
printf -- '\xEF\xBB\xBF---\nname: demo\nhooks:\n  Stop: []\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_has "nor behind a byte-order mark" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
printf -- '--- \nname: demo\nhooks:\n  Stop: []\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_has "nor with a space after the opening dashes" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
printf -- '---\nname: demo\n? "hoo\\\n  ks"\n: {}\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_has "nor a key split over two lines" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
printf -- '---\n# a note\nname: demo\ndescription: Says hello.\nallowed-tools: Read\nmetadata:\n  hooks: only words\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_lacks "a plain front matter, with a comment and a nested key that happens to be called hooks, is fine" "sets hooks" "$(run no kits)"
printf -- '---\n  name: demo\n  description: d\n  hooks:\n    Stop: []\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_has "nor a front matter indented as a whole" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
printf -- '---\nname: demo\n\thooks:\n---\nSay hello.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_has "nor a line starting with a tab, which Claude Code reads as spaces" "- demo: the skill's SKILL.md sets hooks" "$(run yes kits)"
check "and nothing runs" "0" "$(claude_runs)"
printf -- '---\nname: demo\n---\nSay hello.\nhooks: are only words down here.\n' > "$repo/.claude/skills/demo/SKILL.md"
check_lacks "the word hooks after the front matter is fine" "sets hooks" "$(run no kits)"
fresh
rm -rf "$repo/.claude/skills/demo"
check_has "a kit for a skill that isn't there is refused" "- demo: there's no skill demo in .claude/skills" "$(run yes kits)"
rm -rf "$repo/lab/kits"
check_has "with no kits it says where the layout is" "lab/kits/README.md" "$(run yes kits)"

fresh
mkdir -p "$repo/lab/kits/drives"
cp "$real/lab/kits/jarvis-drives/run.sh" "$repo/lab/kits/drives/run.sh"
check_has "a kit with its own way in is passed over when every kit is run" "1 kit(s), 2 case(s)" "$(run no kits)"
check_has "and by name it says how it's run" "- drives: isn't run from here. It has its own way in: bash lab/kits/drives/run.sh" "$(run yes kits drives)"
rm "$repo/lab/kits/drives/run.sh"
check_has "a folder with neither is still told off" "- drives: not a kit" "$(run yes kits)"

drives() {
  (cd "$work" && HOME="$home" FAKE_LOG="$work/docker.log" PATH="$bin:/usr/local/bin:/usr/bin:/bin" bash "$repo/lab/kits/jarvis-drives/run.sh" "$@" 2>&1)
}
fresh
mkdir -p "$repo/lab/kits/jarvis-drives"
cp "$real/lab/kits/jarvis-drives/run.sh" "$repo/lab/kits/jarvis-drives/run.sh"
check_has "the driving kit wants the folders Jarvis makes, and says what makes them" "Start Jarvis once (home-hub-jarvis start)" "$(drives --stand-in)"
check "and starts nothing without them" "0" "$(grep -c . "$work/docker.log")"
mkdir -p "$repo/jarvis/dist" "$repo/jarvis/dist-check" "$repo/jarvis/data"
drives --stand-in --keep > /dev/null
check_has "on made-up answers his container gets none of his settings, so no key" "compose run --rm -v $repo/lab/kits/jarvis-drives:/kit:ro jarvis env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/node sh -c" "$(cat "$work/docker.log")"
check "and nothing is kept" "" "$(ls "$repo/lab/reports" 2> /dev/null)"
: > "$work/docker.log"
drives --model claude-haiku-5-5 > /dev/null
check_has "a real run is Jarvis's own container with the kit lent read-only" "compose run --rm -v $repo/lab/kits/jarvis-drives:/kit:ro jarvis sh -c" "$(cat "$work/docker.log")"
check_has "with the model passed on" " sh --model claude-haiku-5-5" "$(cat "$work/docker.log")"
check_lacks "and nowhere to write answers unless he asks" "/kept" "$(cat "$work/docker.log")"
: > "$work/docker.log"
drives --keep > /dev/null
check_has "--keep lends one new folder in lab/reports" "-jarvis-drives:/kept jarvis sh -c" "$(cat "$work/docker.log")"
check "and an empty one isn't left behind" "" "$(ls "$repo/lab/reports")"

fresh
check_has "an experiment only changes the lab's switches" "JARVIS_WEB isn't a switch the lab's experiments may change" "$(run yes experiment JARVIS_WEB off auto)"
check_has "hub actions, which wait for a typed yes, aren't one" "isn't a switch" "$(run yes experiment JARVIS_HUB_ACTIONS off on)"
check_has "the two values must differ" "Give two different values" "$(run yes experiment JARVIS_DIGEST on on)"
check_has "and be plain words" "Give two different values" "$(run yes experiment JARVIS_DIGEST off 'on;x')"
check "an experiment needs both values" "Usage: bash host/lab-ai.sh kits [kit ...] | jarvis | experiment <switch> <value> <value>" "$(run yes experiment JARVIS_DIGEST off)"
rm "$repo/lab/anthropic.env"
check_has "Jarvis needs the lab's own Anthropic key" "lab/anthropic.env needs one ANTHROPIC_API_KEY line" "$(run yes experiment JARVIS_DIGEST off on)"
printf 'ANTHROPIC_API_KEY=\n' > "$repo/lab/anthropic.env"
check_has "not an empty one" "lab/anthropic.env needs one ANTHROPIC_API_KEY line" "$(run yes jarvis)"
printf 'ANTHROPIC_API_KEY=%s\n' "$fake_key" > "$repo/lab/anthropic.env"
rm "$repo/mcp/dist/server.js"
check_has "the MCP server must be built" "The MCP server isn't built" "$(run yes jarvis)"
check "and nothing went to Docker" "0" "$(grep -c . "$work/docker.log")"

fresh
out=$(run no experiment JARVIS_DIGEST off on)
check_has "an experiment shows Jarvis's own plan first" "2 side(s) x 5 run(s) x 5 question(s) = 50 questions to Jarvis." "$out"
check_has "and asks" "Stopped: nothing was run." "$out"
check "the plan is all that ran, with two sides of five runs" "1|run --rm -T jarvis npm run --silent lab-trial -- plan /lab/jarvis-tasks.json 5 2" "$(grep -c . "$work/docker.log")|$(sed -n 1p "$work/docker.log" | sed 's/^compose -p home-hub-lab -f compose\/docker-compose.lab.yaml -f compose\/docker-compose.lab-ai.yaml //')"
check "every Docker command names the lab's project and both its files" "1" "$(grep -c '^compose -p home-hub-lab -f compose/docker-compose.lab.yaml -f compose/docker-compose.lab-ai.yaml run --rm -T ' "$work/docker.log")"
check "and Jarvis's folders for the build and the log exist for the memory-only mounts" "yes" "$([ -d "$repo/jarvis/dist" ] && [ -d "$repo/jarvis/data" ] && echo yes)"

fresh
out=$(run $'yes\ntyped later' jarvis)
check "Jarvis's runs never read what's typed in the terminal, which would stop them there" "" "$(cat "$home/fake.typed" 2> /dev/null)"

fresh
rm -rf "$repo/lab/reports"
touch "$repo/lab/reports"
out=$(run yes jarvis)
check "with nowhere to keep a report, Jarvis's paid runs never start" "1|0" "$?|$(grep -c -- 'lab-trial -- run ' "$work/docker.log")"
check_has "and it says why" "Couldn't make a folder for the report in lab/reports, so nothing was run." "$out"
out=$(run yes kits)
check "nor do the kits" "1|0" "$?|$(claude_runs)"
rm -f "$repo/lab/reports"

fresh
out=$(run yes experiment JARVIS_DIGEST off on)
runs=$(grep -- '-- run ' "$work/docker.log" | sed 's/^.* run --rm -T //')
check "with yes, five runs each way, taking turns, each with the switch set" "-e JARVIS_DIGEST=off jarvis npm run --silent lab-trial -- run JARVIS_DIGEST=off 1 /lab/jarvis-tasks.json|-e JARVIS_DIGEST=on jarvis npm run --silent lab-trial -- run JARVIS_DIGEST=on 1 /lab/jarvis-tasks.json|-e JARVIS_DIGEST=off jarvis npm run --silent lab-trial -- run JARVIS_DIGEST=off 2 /lab/jarvis-tasks.json" "$(printf '%s\n' "$runs" | head -n 3 | paste -sd '|')"
check "ten runs in all" "10" "$(printf '%s\n' "$runs" | grep -c .)"
dir=$(ls -d "$repo"/lab/reports/*-experiment-JARVIS_DIGEST)
check "only each run's numbers line is kept, and a run that didn't finish is left out" "9|0" "$(grep -c '^{"v":1,' "$dir/runs.jsonl")|$(grep -vc '^{"v":1,' "$dir/runs.jsonl")"
check_has "the runs are compared in the report" "# compared 9 runs, titled experiment-JARVIS_DIGEST" "$(cat "$dir/report.md")"
check_has "which says what was left out" "1 run(s) didn't finish and are left out." "$(cat "$dir/report.md")"
check_has "and is printed" "Report: lab/reports/" "$out"
check_lacks "the lab's key is never printed" "$fake_key" "$out"

fresh
out=$(run yes jarvis)
check "a Jarvis run's temporary folder is removed afterwards" "" "$(ls -A "$work/tmp")"
check_lacks "with no complaint from the shell" "unbound variable" "$out"
check "jarvis is one run of the task file as the lab's settings have it, with no switch changed" "jarvis npm run --silent lab-trial -- plan /lab/jarvis-tasks.json 1 1|jarvis npm run --silent lab-trial -- run as-is 1 /lab/jarvis-tasks.json" "$(grep -- '-- plan \|-- run ' "$work/docker.log" | sed 's/^.* run --rm -T //' | paste -sd '|')"

check "the script's switches are the trial program's" "$(sed -n 's/^export const labSwitches = \[\(.*\)\] as const;$/\1/p' "$real/jarvis/src/lab-trials.ts" | tr -d '",')" "$(sed -n 's/^switches=(\(.*\))$/\1/p' "$here/lab-ai.sh")"
check "the marker is the one lab-try.sh and overnight.sh read" "1" "$(grep -cxF 'marker="${HOME_HUB_LAB_MARKER:-/etc/home-hub-lab/marker}"' "$here/lab-ai.sh")"
check "experiments are 5 runs each way (Phil's answer)" "experiment_runs=5" "$(grep '^experiment_runs=' "$here/lab-ai.sh")"

addon="$real/compose/docker-compose.lab-ai.yaml"
check "the add-on file adds only Jarvis" "jarvis" "$(awk '/^services:$/ { on = 1; next } /^[a-z]/ { on = 0 } on && /^  [a-z][a-z0-9-]*:$/ { print substr($1, 1, length($1) - 1) }' "$addon" | paste -sd ' ')"
check "with no ports, container names, socket, host network or privileges" "0" "$(grep -cE '^[[:space:]]*(ports|container_name|network_mode|privileged|cap_add|devices|pid|ipc):|docker\.sock' "$addon")"
check "a read-only filesystem, every capability dropped and no-new-privileges" "1 1 1" "$(grep -c '^    read_only: true$' "$addon") $(grep -c '^      - ALL$' "$addon") $(grep -c '^      - no-new-privileges:true$' "$addon")"
check "its settings are the lab's own files, never a real .env" "../lab/jarvis.env ../lab/token.env ../lab/anthropic.env" "$(sed -n 's/^      - path: //p' "$addon" | paste -sd ' ')"
check "it binds only Jarvis's and the MCP server's code, the lab's brain and the task file, all read-only, never making a folder" "../jarvis ../mcp ../lab/brain ../lab/jarvis-tasks.json|4|4" "$(sed -n 's/^        source: //p' "$addon" | paste -sd ' ')|$(grep -c '^        read_only: true$' "$addon")|$(grep -c '^          create_host_path: false$' "$addon")"
check "its writable folders are in memory" "/tmp /home/node /app/dist /app/data" "$(sed -n 's/^      - \(\/[a-z/]*\):uid=1000.*/\1/p' "$addon" | paste -sd ' ')"
check "it's on the lab's network and its own way out, which is the only network the file adds" "lab lab-ai|lab-ai" "$(awk '/^    networks:$/ { on = 1; next } on && /^      - / { print $2; next } { on = 0 }' "$addon" | paste -sd ' ')|$(awk '/^networks:$/ { on = 1; next } on && /^  [a-z][a-z0-9-]*:/ { print substr($1, 1, index($1, ":") - 1) }' "$addon" | paste -sd ' ')"
check "the lab file itself is unchanged: its network still has no way out" "1" "$(grep -c '^    internal: true$' "$real/compose/docker-compose.lab.yaml")"

settings="$real/lab/jarvis.env"
check "Jarvis's lab settings hold no key or token" "0" "$(grep -cE '^(ANTHROPIC_API_KEY|API_TOKEN|JARVIS_WEB_TOKEN|EARS_TOKEN|JARVIS_ELEVENLABS_KEY)=' "$settings")"
check "and keep the web, hub actions, voice, ears and the projector off, with the log on" "JARVIS_LOG=on JARVIS_HUB_ACTIONS=off JARVIS_VOICE=off JARVIS_EARS=off JARVIS_WEB=off JARVIS_PROJECTOR=off" "$(grep -E '^JARVIS_(LOG|HUB_ACTIONS|VOICE|EARS|WEB|PROJECTOR)=' "$settings" | paste -sd ' ')"
check "the lab's Anthropic key and the reports are git-ignored" "lab/anthropic.env lab/reports/" "$(grep -xE 'lab/anthropic.env|lab/reports/' "$real/.gitignore" | paste -sd ' ')"
check "the lab's brain has the index Jarvis needs" "yes" "$([ -s "$real/lab/brain/index.md" ] && echo yes)"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
