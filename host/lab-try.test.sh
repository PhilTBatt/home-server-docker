#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/lab-try.sh"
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

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
printf '%s\n' "$*" >> "$DOCKER_LOG"
case "$1" in
  ps) [ -f "$DOCKER_NAMES" ] && cat "$DOCKER_NAMES"; exit 0 ;;
  run)
    for arg in "$@"; do [ "$arg" = -d ] && { echo fake-container; exit 0; }; done
    name=""
    previous=""
    for arg in "$@"; do
      [ "$previous" = --name ] && name=$arg
      previous=$arg
    done
    last="${*: -1}"
    if [[ "$last" == *"npm test"* || "$last" == *"node --test"* ]]; then
      if [ -n "${FAKE_FAIL:-}" ] && [[ "$name" == *"-$FAKE_FAIL" ]]; then
        printf '# tests 5\n# pass 4\n# fail 1\n# cancelled 0\n# skipped 0\n'
        exit 1
      fi
      if [[ "$name" == *-api ]]; then
        printf 'ok 1 - a test\n# tests 7\n# pass 6\n# fail 0\n# cancelled 1\n# skipped 0\n'
      else
        printf '\342\204\271 tests 5\n\342\204\271 pass 4\n\342\204\271 fail 0\n\342\204\271 cancelled 0\n\342\204\271 skipped 1\n'
      fi
    fi
    exit 0 ;;
  stats) echo "1.50% 120.5MiB / 768MiB"; exit 0 ;;
  *) exit 0 ;;
esac
FAKE
cat > "$work/bin/curl" <<'FAKE'
#!/bin/bash
echo '{"pages":3,"missing":0,"api":4,"apiErrors":1,"apiFailed":0}'
FAKE
cat > "$work/bin/fake-chrome" <<'FAKE'
#!/bin/bash
shot=""
for arg in "$@"; do
  case "$arg" in --screenshot=*) shot=${arg#--screenshot=} ;; esac
done
url="${*: -1}"
printf '%s\n' "$url" >> "$CHROME_LOG"
printf '%s\n' "$*" >> "$CHROME_LOG.args"
printf 'png' > "$shot"
if [[ "$url" == *bad* ]]; then
  echo '[1:2:INFO:CONSOLE(0)] "Refused to load the script because it violates the following Content Security Policy directive"' >&2
fi
exit 0
FAKE
chmod +x "$work/bin/docker" "$work/bin/curl" "$work/bin/fake-chrome"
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

src="$work/src"
mkdir -p "$src"/{api/dist/modules/lab,mcp,jarvis,ears,hub,host,lab/brain,caddy,docs/decisions}
for dir in api mcp jarvis ears; do echo '{"scripts":{"test":"node --test"}}' > "$src/$dir/package.json"; done
echo "export {};" > "$src/api/dist/modules/lab/rehearse-run.js"
echo "export {};" > "$src/hub/a.test.js"
printf 'LAB=on\nWALL_TOKEN=lab-wall\n' > "$src/lab/api.env"
echo "# brain" > "$src/lab/brain/README.md"
echo "# records" > "$src/docs/decisions/README.md"
printf 'https://hub.home {\n}\n' > "$src/caddy/Caddyfile"
cat > "$src/host/demo.test.sh" <<'TEST'
#!/bin/bash
env | cut -d= -f1 | sort | paste -sd ' ' > "$HOME/host-test.env"
readlink /proc/self/fd/0 > "$HOME/host-test.stdin"
cut -d ' ' -f 6 /proc/$$/stat > "$HOME/host-test.session"
echo "3 passed, 0 failed"
TEST
printf 'line one\n' > "$src/one.txt"
git -C "$src" init --quiet
git -C "$src" -c user.name=t -c user.email=t@example.invalid add -A
git -C "$src" -c user.name=t -c user.email=t@example.invalid commit --quiet -m base
base=$(git -C "$src" rev-parse --short=7 HEAD)
printf 'line two\n' >> "$src/one.txt"
git -C "$src" -c user.name=t -c user.email=t@example.invalid commit --quiet -am nine
printf 'line three\n' >> "$src/one.txt"
git -C "$src" -c user.name=t -c user.email=t@example.invalid commit --quiet -am ten
git -C "$src" format-patch --quiet -1 HEAD~1 --stdout > "$work/9.patch"
git -C "$src" format-patch --quiet -1 HEAD --stdout > "$work/10.patch"
git -C "$src" reset --quiet --hard "$base"
git -C "$src" bundle create --quiet "$work/repo.bundle" HEAD

mkdir -p "$work/etc-lab"
printf 'home-hub-lab\n' > "$work/etc-lab/marker"
chmod 0644 "$work/etc-lab/marker"

new_batch() {
  local dir="$work/batch-$1"
  mkdir -p "$dir"
  cp "$work/repo.bundle" "$dir/repo.bundle"
  printf 'base=%s\nfrom=bundle\n' "$base" > "$dir/batch.env"
  echo "$dir"
}

case_no=0
run() {
  case_no=$((case_no + 1))
  home="$work/home-$case_no"
  mkdir -p "$home"
  DOCKER_LOG="$work/docker-$case_no.log"
  : > "$DOCKER_LOG"
  CHROME_LOG="$work/chrome-$case_no.log"
  : > "$CHROME_LOG"
  output=$(cd "$home" && env -u SSH_AUTH_SOCK -u GIT_ASKPASS -u SSH_ASKPASS -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u VSCODE_GIT_IPC_HANDLE -u GIT_SSH -u GIT_SSH_COMMAND -u GIT_CONFIG_PARAMETERS -u GIT_CONFIG_COUNT -u XDG_CONFIG_HOME -u GH_CONFIG_DIR GIT_CONFIG_NOSYSTEM=1 HOME_HUB_LAB_ROUTER_PORTS="${ROUTER_PORTS-1}" HOME="$home" PATH="$work/bin:$PATH" DOCKER_LOG="$DOCKER_LOG" DOCKER_NAMES="${NAMES_FILE:-$work/none}" CHROME_LOG="$CHROME_LOG" \
    HOME_HUB_LAB_MARKER="${MARKER:-$work/etc-lab/marker}" HOME_HUB_LAB_MARKER_UID="${MARKER_UID:-$(id -u)}" \
    HOME_HUB_LAB_USER_ID="${USER_ID:-1000}" HOME_HUB_REAL_ETC="$work/no-etc" HOME_HUB_REAL_REPO="$home/docker" \
    HOME_HUB_LAB_CHROME="${CHROME:-/nonexistent/chrome}" ${EXTRA_ENV:-} \
    bash "$script" "$@" 2>&1)
  status=$?
  report_dir=$(find "$home/lab-reports" -mindepth 1 -maxdepth 1 -type d 2> /dev/null | head -1)
  json=""
  [ -n "$report_dir" ] && [ -f "$report_dir/report.json" ] && json=$(cat "$report_dir/report.json")
}

refused() {
  check "$1: exit 2" 2 "$status"
  check_has "$1: refused" "lab-try: refused: " "$output"
  check_has "$1: says why" "$2" "$output"
  check "$1: nothing written" "" "$report_dir"
}

good=$(new_batch good)
cp "$work/9.patch" "$work/10.patch" "$good/"

run "$good"
check "a good batch passes" 0 "$status"
check_has "it says where the report is" "report in $home/lab-reports/" "$output"
check_has "the report is ok" '"ok":true' "$json"
check_has "the base is the one asked for" "\"base\":\"$base\"" "$json"
check_has "9 is applied before 10" '"patches":[{"name":"9.patch","applied":true,"files":1,"invisible":0},{"name":"10.patch","applied":true,"files":1,"invisible":0}]' "$json"
check_lacks "the head moved on from the base" "\"head\":\"$base\"" "$json"
check_has "the API's TAP counts are read" '{"name":"api","kind":"tests","ok":true,"tests":7,"pass":6,"fail":0,"cancelled":1,"skipped":0' "$json"
check_has "the spec reporter's counts are read" '{"name":"mcp","kind":"tests","ok":true,"tests":5,"pass":4,"fail":0,"cancelled":0,"skipped":1' "$json"
check_has "Jarvis's suite runs" '"name":"jarvis"' "$json"
check_has "ears's suite runs" '"name":"ears"' "$json"
check_has "the hub's tests run" '"name":"hub","kind":"tests"' "$json"
check_has "the hub's strict type check runs" '"name":"hub-types","kind":"check","ok":true' "$json"
check_has "the clone's host tests run and are counted" '{"name":"demo.test.sh","ok":true,"passed":3,"failed":0' "$json"
check_has "with no Chrome the rehearsal says so" '"rehearsal":{"ran":false,"why":"no-chrome"}' "$json"
check_has "with no kit named the kit doesn't run" '"perf":{"ran":false}' "$json"
check_has "the host's memory is measured" '"hostBefore":{"load1x100":' "$json"
check "the work folder is removed" "" "$(ls -A "$home/lab-try" 2> /dev/null)"
check "a host test from the patches gets only HOME, PATH, LANG and USER (and what bash adds)" "HOME LANG PATH PWD SHLVL USER _" "$(cat "$home/host-test.env")"
check "and no terminal to read from" "/dev/null" "$(cat "$home/host-test.stdin")"
own_session=$(cut -d ' ' -f 6 /proc/$$/stat)
check "in a session of its own" "yes" "$([ -s "$home/host-test.session" ] && [ "$(cat "$home/host-test.session")" != "$own_session" ] && echo yes)"
check "a report page is written" yes "$([ -f "$report_dir/report.md" ] && echo yes)"
check_has "the page lists the patches" "- 10.patch: applied" "$(cat "$report_dir/report.md")"
check_has "the page lists the suites" "- api (tests): ok true, tests 7, pass 6, fail 0, cancelled 1, skipped 0" "$(cat "$report_dir/report.md")"
check "installs reach the registry" 4 "$(grep -c -- '--network bridge .*npm ci' "$DOCKER_LOG")"
check "tests run with no network" 0 "$(grep -- '--name lab-try-[0-9a-z]*-\(api\|mcp\|jarvis\|ears\|hub\|hub-types\) ' "$DOCKER_LOG" | grep -vc -- '--network none')"
check "every test container drops its capabilities" 0 "$(grep '^run ' "$DOCKER_LOG" | grep -vc -- '--cap-drop ALL --security-opt no-new-privileges:true')"
check "tests use the same Node image as the server's steps" 0 "$(grep '^run ' "$DOCKER_LOG" | grep -vc ' node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 ')"
if command -v python3 > /dev/null; then
  check "the report is valid JSON" ok "$(python3 -c 'import json,sys; json.load(open(sys.argv[1])); print("ok")' "$report_dir/report.json" 2>&1)"
fi

MARKER="$work/nothing" run "$good"
refused "no marker" "no lab marker"
ln -s "$work/etc-lab/marker" "$work/marker-link"
MARKER="$work/marker-link" run "$good"
refused "a linked marker" "the lab marker is a link"
mkdir "$work/marker-dir"
MARKER="$work/marker-dir" run "$good"
refused "a folder for a marker" "the lab marker isn't a file"
printf 'not-the-lab\n' > "$work/marker-wrong"
chmod 0644 "$work/marker-wrong"
MARKER="$work/marker-wrong" run "$good"
refused "a marker that says something else" "doesn't say this is the lab"
MARKER_UID=12345 run "$good"
refused "a marker not owned by root" "isn't owned by root"
cp "$work/etc-lab/marker" "$work/marker-group"
chmod 0664 "$work/marker-group"
MARKER="$work/marker-group" run "$good"
refused "a marker the group can change" "can be changed by others"
cp "$work/etc-lab/marker" "$work/marker-other"
chmod 0646 "$work/marker-other"
MARKER="$work/marker-other" run "$good"
refused "a marker anyone can change" "can be changed by others"
USER_ID=0 run "$good"
refused "run as root" "not as root"

mkdir -p "$work/no-etc"
run "$good"
refused "the real server's settings folder" "looks like the real server"
rmdir "$work/no-etc"
mkdir -p "$work/home-$((case_no + 1))/docker/api"
touch "$work/home-$((case_no + 1))/docker/api/.env"
run "$good"
refused "the real stack's settings" "api/.env is here"

printf 'beszel\nhome-hub-lab-api-1\n' > "$work/names-real"
NAMES_FILE="$work/names-real" run "$good"
refused "a container of the real stack" "a container called beszel"
printf 'home-hub-lab-api-1\nhome-hub-lab-caddy-1\n' > "$work/names-lab"
NAMES_FILE="$work/names-lab" run "$good"
check "the lab's own containers are fine" 0 "$status"
EXTRA_ENV="DOCKER_HOST=ssh://example.invalid" run "$good"
refused "docker pointed somewhere else" "DOCKER_HOST or DOCKER_CONTEXT"

python3 -c 'import socket, time; s = socket.socket(); s.bind(("127.0.0.1", 0)); s.listen(8); print(s.getsockname()[1], flush=True); time.sleep(300)' > "$work/listener.port" &
listener=$!
for _ in $(seq 50); do [ -s "$work/listener.port" ] && break; sleep 0.1; done
open_port=$(cat "$work/listener.port")
EXTRA_ENV="FAKE_GUARD=off" run "$good"
refused "a lab whose firewall unit isn't running" "the lab's firewall unit, lab-guard, isn't running"
EXTRA_ENV="FAKE_TAGS=off" run "$good"
refused "a lab with no Tailscale tag" "Tailscale shows no tag on the lab"
EXTRA_ENV="FAKE_GATEWAY=none" run "$good"
refused "a lab with no route to check" "the lab has no default route"
ROUTER_PORTS=$open_port run "$good"
refused "a lab that can reach the router" "the router answers on port $open_port"
ROUTER_PORTS=eighty run "$good"
refused "router ports that aren't numbers" "HOME_HUB_LAB_ROUTER_PORTS must be port numbers"
ROUTER_PORTS=" " run "$good"
refused "router ports set to nothing, which would skip the check" "HOME_HUB_LAB_ROUTER_PORTS names no ports"
ROUTER_PORTS="1 $open_port" run "$good"
refused "any one of the router's ports answering" "the router answers on port $open_port"
kill "$listener" 2> /dev/null
EXTRA_ENV="SSH_AUTH_SOCK=/tmp/agent.fake" run "$good"
refused "an SSH agent the patches could use" "SSH_AUTH_SOCK is set"
EXTRA_ENV="GIT_ASKPASS=/bin/fake-askpass" run "$good"
refused "a git login helper, like VS Code's terminal sets" "GIT_ASKPASS is set"
EXTRA_ENV="VSCODE_GIT_IPC_HANDLE=/tmp/vscode-git.sock" run "$good"
refused "VS Code's git handle" "VSCODE_GIT_IPC_HANDLE is set"
EXTRA_ENV="GIT_ASKPASS=/bin/false SSH_ASKPASS=/usr/bin/false" run "$good"
check "askpass helpers that can only fail are fine" 0 "$status"
EXTRA_ENV="GIT_SSH_COMMAND=ssh" run "$good"
refused "an SSH command of its own for git" "GIT_SSH_COMMAND is set"
mkdir -p "$work/home-$((case_no + 1))"
printf '[credential]\n\thelper = store\n' > "$work/home-$((case_no + 1))/more.gitconfig"
printf '[include]\n\tpath = %s\n' "$work/home-$((case_no + 1))/more.gitconfig" > "$work/home-$((case_no + 1))/.gitconfig"
run "$good"
refused "a git credential helper brought in by an include" "git's settings name a credential helper"
mkdir -p "$work/xdg/git"
touch "$work/xdg/git/credentials"
EXTRA_ENV="XDG_CONFIG_HOME=$work/xdg" run "$good"
refused "saved git credentials where XDG_CONFIG_HOME points" "$work/xdg/git/credentials exists"
rm -rf "$work/xdg"
mkdir -p "$work/home-$((case_no + 1))"
printf '[http "https://github.example/"]\n\textraheader = AUTHORIZATION: basic bm90LXJlYWw=\n' > "$work/home-$((case_no + 1))/.gitconfig"
run "$good"
refused "an extra header for git's requests" "an extra header"
mkdir -p "$work/home-$((case_no + 1))"
printf '[core]\n\tsshCommand = ssh -i /tmp/key\n' > "$work/home-$((case_no + 1))/.gitconfig"
run "$good"
refused "an SSH command in git's settings" "an SSH command"
mkdir -p "$work/home-$((case_no + 1))"
printf '[url "https://someone:not-a-real-token@github.example/"]\n\tinsteadOf = https://github.example/\n' > "$work/home-$((case_no + 1))/.gitconfig"
run "$good"
refused "an address rewritten to one with a token in it" "rewrite an address to one with a name or token"
git init -q "$work/home-$((case_no + 1))"
git -C "$work/home-$((case_no + 1))" remote add origin "https://someone:not-a-real-token@example.invalid/repo.git"
run "$good"
refused "run from a clone whose remote holds a token" "git remote has a name or token in its address"
mkdir -p "$work/home-$((case_no + 1))/.ssh"
printf -- '-----BEGIN OPENSSH PRIVATE KEY-----\nnot a real key\n' > "$work/home-$((case_no + 1))/.ssh/lab"
run "$good"
refused "a private key on the lab" "There's a private key in"

run "$work/no-such-batch"
refused "no batch" "no batch folder"
bad=$(new_batch bad-base)
printf 'base=main\nfrom=bundle\n' > "$bad/batch.env"
run "$bad"
refused "a base that isn't a hash" "base= must be a commit hash"
bad=$(new_batch bad-from)
printf 'base=%s\nfrom=https://name:secret@example.invalid/repo.git\n' "$base" > "$bad/batch.env"
run "$bad"
refused "an address with a password" "from= must be bundle or an https address"
check_lacks "the password isn't printed" "secret" "$output"
printf 'base=%s\nfrom=http://example.invalid/repo.git\n' "$base" > "$bad/batch.env"
run "$bad"
refused "a plain http address" "from= must be bundle or an https address"
printf 'base=%s\nfrom=bundle\ntoken=abc\n' "$base" > "$bad/batch.env"
run "$bad"
refused "a line it doesn't know" "a line it doesn't know"
printf 'base=%s\nfrom=bundle\nperf=../outside.sh\n' "$base" > "$bad/batch.env"
run "$bad"
refused "a kit outside host/" "perf= must be a script in host/"
bad=$(new_batch bad-name)
cp "$work/9.patch" "$bad/9;rm.patch"
run "$bad"
refused "an odd patch name" "patch names must be like"
bad=$(new_batch bad-page)
printf '/wall.html\nhttp://example.invalid/\n' > "$bad/pages.txt"
run "$bad"
refused "a page that isn't a path" "pages.txt lines must be paths"

stuck=$(new_batch stuck)
cp "$work/10.patch" "$stuck/9.patch"
cp "$work/10.patch" "$stuck/10.patch"
run "$stuck"
check "a patch that doesn't apply fails the run" 1 "$status"
check_has "it stops at that patch" '"stoppedAt":"9.patch"' "$json"
check_has "the later patch isn't tried" '"patches":[{"name":"9.patch","applied":false,"files":0,"invisible":0}]' "$json"
check_has "no suite runs" '"suites":[]' "$json"
check_has "the rehearsal says why it didn't run" '"why":"stopped"' "$json"
check_has "the page says so" "- 9.patch: doesn't apply" "$(cat "$report_dir/report.md")"
check_has "and that 10 wasn't tried" "- 10.patch: not tried" "$(cat "$report_dir/report.md")"

hidden=$(new_batch hidden)
python3 -c 'import sys; sys.stdout.write(open(sys.argv[1]).read().replace("+line two", "+line\u200b two"))' "$work/9.patch" > "$hidden/9.patch"
run "$hidden"
check "a patch with an invisible character fails the run" 1 "$status"
check_has "and it's counted" '"invisible":1' "$json"

turned=$(new_batch turned)
python3 -c 'import sys; sys.stdout.write(open(sys.argv[1]).read().replace("+line two", "+line\u2066 two"))' "$work/9.patch" > "$turned/9.patch"
run "$turned"
check_has "a character that turns the text round is counted too" '"invisible":1' "$json"
plussed=$(new_batch plussed)
python3 -c 'import sys; sys.stdout.write(open(sys.argv[1]).read().replace("+line two", "+++line\u200b two"))' "$work/9.patch" > "$plussed/9.patch"
run "$plussed"
check_has "and one on a line that starts with two pluses of its own" '"invisible":1' "$json"

FAKE_FAIL=mcp EXTRA_ENV="FAKE_FAIL=mcp" run "$good"
check "a failing suite fails the run" 1 "$status"
check_has "its failure is counted" '{"name":"mcp","kind":"tests","ok":false,"tests":5,"pass":4,"fail":1' "$json"
check_has "the other suites still run" '"name":"hub-types"' "$json"

pages=$(new_batch pages)
cp "$work/9.patch" "$pages/"
printf '# the pages\n/\n/wall.html?bad=1\n' > "$pages/pages.txt"
printf 'base=%s\nfrom=bundle\nperf=host/demo.test.sh\n' "$base" > "$pages/batch.env"
CHROME="$work/bin/fake-chrome" run --keep "$pages"
check "a policy error fails the run" 1 "$status"
check_has "each page is rehearsed in order" '"pages":[{"number":1,"path":"/","shot":true' "$json"
check_has "the policy error is counted on its page" '"path":"/wall.html?bad=1","shot":true' "$json"
check_has "with its count" '"cspErrors":1' "$json"
check_has "the stand-in's counts are kept" '"counts":{"pages":3,"missing":0,"api":4,"apiErrors":1,"apiFailed":0}' "$json"
check_has "the container's memory is read" '"cpuPercent":1,"memoryMb":120' "$json"
check_has "the kit runs when it's in the clone" '"perf":{"ran":true,"exit":0' "$json"
check "the kit's output is kept" "3 passed, 0 failed" "$(cat "$report_dir/perf.txt")"
check "the kit gets the same clean settings as the host tests" "HOME LANG PATH PWD SHLVL USER _|/dev/null" "$(cat "$home/host-test.env")|$(cat "$home/host-test.stdin")"
check "chrome opened the rehearsal's own address" "http://172.31.131.10:8090/" "$(head -1 "$CHROME_LOG")"
check_has "chrome is headless at the wall's size" "--headless=new --no-first-run --no-default-browser-check --disable-gpu --disable-extensions" "$(head -1 "$CHROME_LOG.args")"
check_has "at 1280 by 720" "--window-size=1280,720" "$(head -1 "$CHROME_LOG.args")"
check "the screenshots are kept" 2 "$(find "$report_dir/shots" -name '*.png' | wc -l)"
rehearse_line=$(grep '^run -d ' "$DOCKER_LOG")
check_has "the rehearsal runs on its own internal network" "network create --internal --subnet 172.31.131.0/24" "$(cat "$DOCKER_LOG")"
check_has "on that network only" "--network lab-try-" "$rehearse_line"
check_has "read-only" "--read-only" "$rehearse_line"
check_has "with no capabilities" "--cap-drop ALL --security-opt no-new-privileges:true" "$rehearse_line"
check_has "with the stand-in's name kept inside it" "--add-host lab-standin.invalid:127.0.0.1" "$rehearse_line"
check_has "with the lab's own settings" "/lab/api.env -e API_TOKEN -e TZ" "$rehearse_line"
check_lacks "never the real settings" "api/.env " "$rehearse_line"
check_lacks "no port is published" " -p " "$rehearse_line"
check "the token never appears in a command" 0 "$(sed 's/@sha256:[0-9a-f]\{64\}//g' "$DOCKER_LOG" | grep -cE '[0-9a-f]{64}')"
check_has "the rehearsal is removed after" "rm -f lab-try-" "$(tail -3 "$DOCKER_LOG")"
check_has "--keep keeps the work folder" "repo" "$(ls "$home/lab-try/"*)"
check "the clone has no remote to push to" "" "$(git -C "$(echo "$home/lab-try/"*/repo)" remote)"

for checks in lab_isolation_problem lab_write_problem; do
  want=$(sed -n "/^$checks() {/,/^}/p" "$script")
  check "lab-try has $checks" yes "$([ -n "$want" ] && echo yes)"
  check "lab-ai's $checks is the same as lab-try's" "$want" "$(sed -n "/^$checks() {/,/^}/p" "$here/lab-ai.sh")"
  check "overnight's $checks is the same as lab-try's" "$want" "$(sed -n "/^$checks() {/,/^}/p" "$here/overnight.sh")"
done

echo "$passed passed, $failed failed"
[ "$failed" = 0 ]
