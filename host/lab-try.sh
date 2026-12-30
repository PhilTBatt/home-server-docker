#!/bin/bash

set -uo pipefail

marker=${HOME_HUB_LAB_MARKER:-/etc/home-hub-lab/marker}
marker_uid=${HOME_HUB_LAB_MARKER_UID:-0}
real_etc=${HOME_HUB_REAL_ETC:-/etc/home-hub}
real_repo=${HOME_HUB_REAL_REPO:-$HOME/docker}
reports=${HOME_HUB_LAB_REPORTS:-$HOME/lab-reports}
work_top=${HOME_HUB_LAB_WORK:-$HOME/lab-try}
limit=${HOME_HUB_LAB_LIMIT:-1800}
subnet_prefix=${HOME_HUB_LAB_SUBNET:-172.31.131}
node_image=node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
marker_text="home-hub-lab"
real_names="api caddy adguard jellyfin beszel"

refuse() {
  echo "lab-try: refused: $1" >&2
  exit 2
}

usage() {
  echo "usage: bash host/lab-try.sh [--keep] <batch folder>" >&2
  exit 2
}

lab_isolation_problem() {
  local gateway port checked
  if ! systemctl is-active --quiet lab-guard 2> /dev/null; then
    echo "the lab's firewall unit, lab-guard, isn't running (the lab plan's step 3)"
    return
  fi
  if ! tailscale status --json --peers=false 2> /dev/null | tr -d '[:space:]' | grep -qF '"Tags":["tag:'; then
    echo "Tailscale shows no tag on the lab (the lab plan's step 4)"
    return
  fi
  gateway=$(ip -4 route show default 2> /dev/null | awk '{ print $3; exit }')
  if [[ ! "$gateway" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; then
    echo "the lab has no default route, so the router can't be checked"
    return
  fi
  checked=0
  for port in ${HOME_HUB_LAB_ROUTER_PORTS-80 443}; do
    if [[ ! "$port" =~ ^[0-9]{1,5}$ ]]; then
      echo "HOME_HUB_LAB_ROUTER_PORTS must be port numbers"
      return
    fi
    checked=$((checked + 1))
    if timeout 3 bash -c "exec 3<> /dev/tcp/$gateway/$port" 2> /dev/null; then
      echo "the router answers on port $port, so the firewall isn't keeping the lab off the home network"
      return
    fi
  done
  [ "$checked" -gt 0 ] || echo "HOME_HUB_LAB_ROUTER_PORTS names no ports, so the router can't be checked"
}

lab_write_problem() {
  local name config="${XDG_CONFIG_HOME:-$HOME/.config}"
  for name in GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN GIT_ASKPASS SSH_ASKPASS SSH_AUTH_SOCK VSCODE_GIT_IPC_HANDLE GIT_SSH GIT_SSH_COMMAND GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT; do
    case "$name=${!name:-}" in
      *= | GIT_ASKPASS=/bin/false | GIT_ASKPASS=/usr/bin/false | SSH_ASKPASS=/bin/false | SSH_ASKPASS=/usr/bin/false) continue ;;
    esac
    echo "$name is set. The lab must have no way to write to GitHub."
    return
  done
  for name in "$HOME/.git-credentials" "$config/git/credentials" "$HOME/.netrc"; do
    if [ -e "$name" ]; then echo "$name exists. The lab must have no way to write to GitHub."; return; fi
  done
  if [ -e "${GH_CONFIG_DIR:-$config/gh}/hosts.yml" ]; then echo "The GitHub CLI has a login here. Run gh auth logout."; return; fi
  if [ -n "$(git config --includes --get-regexp '^credential\.|^url\..*\.pushinsteadof$|^http\..*extraheader$|^core\.sshcommand$' 2> /dev/null)" ]; then echo "git's settings name a credential helper, a push address, an extra header or an SSH command. The lab must have no way to write to GitHub."; return; fi
  if git config --includes --get-regexp '^url\..*\.insteadof$' 2> /dev/null | grep -qiE '^url\.[a-z+.-]+://[^/@[:space:]]+@'; then echo "git's settings rewrite an address to one with a name or token in it. The lab must have no way to write to GitHub."; return; fi
  if git config --get-regexp '^remote\..*\.(push)?url$' 2> /dev/null | grep -qE '://[^/@[:space:]]+@'; then echo "This folder's git remote has a name or token in its address. The lab must have no way to write to GitHub."; return; fi
  if [ -d "$HOME/.ssh" ] && [ -n "$(grep -rlsI -e 'PRIVATE KEY' "$HOME/.ssh" 2> /dev/null)" ]; then echo "There's a private key in $HOME/.ssh. The lab must have no key that reaches GitHub."; return; fi
}

keep=no
batch=""
for arg in "$@"; do
  case "$arg" in
    --keep) keep=yes ;;
    -*) usage ;;
    *) [ -z "$batch" ] || usage; batch=$arg ;;
  esac
done
[ -n "$batch" ] || usage

[ "${HOME_HUB_LAB_USER_ID:-$(id -u)}" != 0 ] || refuse "run it as your own user on the lab, not as root"
[ -e "$marker" ] || [ -L "$marker" ] || refuse "no lab marker at $marker, so this isn't the lab"
[ ! -L "$marker" ] || refuse "the lab marker is a link"
[ -f "$marker" ] || refuse "the lab marker isn't a file"
[ "$(stat -c %u "$marker")" = "$marker_uid" ] || refuse "the lab marker isn't owned by root"
case "$(stat -c %A "$marker")" in
  ?????w????|????????w?) refuse "the lab marker can be changed by others" ;;
esac
[ "$(cat "$marker")" = "$marker_text" ] || refuse "the lab marker doesn't say this is the lab"
[ ! -e "$real_etc" ] || refuse "$real_etc is here, so this looks like the real server"
[ ! -e "$real_repo/api/.env" ] || refuse "$real_repo/api/.env is here, so this looks like the real server"
[[ "$subnet_prefix" =~ ^172\.(1[6-9]|2[0-9]|3[01])\.[0-9]{1,3}$ ]] || refuse "HOME_HUB_LAB_SUBNET must be a private 172.16 to 172.31 prefix like 172.31.131"
[[ "$limit" =~ ^[0-9]{2,5}$ ]] || refuse "HOME_HUB_LAB_LIMIT must be seconds"

[ -z "${DOCKER_HOST:-}" ] && [ -z "${DOCKER_CONTEXT:-}" ] || refuse "DOCKER_HOST or DOCKER_CONTEXT is set, so docker might be another machine's"
command -v docker > /dev/null || refuse "docker isn't installed"
command -v git > /dev/null || refuse "git isn't installed"
names=$(docker ps -a --format '{{.Names}}') || refuse "docker isn't answering"
for name in $real_names; do
  if grep -qxF "$name" <<< "$names"; then refuse "a container called $name is here, so this looks like the real server"; fi
done
problem=$(lab_isolation_problem)
[ -z "$problem" ] || refuse "this lab isn't kept off the home network: $problem"
problem=$(lab_write_problem)
[ -z "$problem" ] || refuse "$problem"

[ -d "$batch" ] || refuse "no batch folder at $batch"
batch=$(cd "$batch" && pwd)
[ -f "$batch/batch.env" ] || refuse "the batch has no batch.env"

base=""
from=""
perf=""
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    ""|"#"*) continue ;;
    base=*) base=${line#base=} ;;
    from=*) from=${line#from=} ;;
    perf=*) perf=${line#perf=} ;;
    *) refuse "batch.env has a line it doesn't know (only base=, from= and perf=)" ;;
  esac
done < "$batch/batch.env"
[[ "$base" =~ ^[0-9a-f]{7,40}$ ]] || refuse "base= must be a commit hash"
if [ "$from" = bundle ]; then
  [ -f "$batch/repo.bundle" ] || refuse "from=bundle needs repo.bundle in the batch"
  source_kind=bundle
elif [[ "$from" =~ ^https://[A-Za-z0-9.-]+/[A-Za-z0-9._/-]+$ ]]; then
  source_kind=https
else
  refuse "from= must be bundle or an https address with no name or password in it"
fi
[ -z "$perf" ] || [[ "$perf" =~ ^host/[a-z0-9-]+(\.[a-z0-9-]+)*\.sh$ ]] || refuse "perf= must be a script in host/, like host/perf-kit.sh"

patches=()
while IFS= read -r name; do
  [ -n "$name" ] || continue
  [[ "$name" =~ ^[0-9]{1,4}[a-z0-9-]*\.patch$ ]] || refuse "patch names must be like 131.patch"
  patches+=("$name")
done < <(cd "$batch" && find . -maxdepth 1 -name '*.patch' -printf '%f\n' | sort -V)

pages=("/" "/wall.html")
if [ -f "$batch/pages.txt" ]; then
  pages=()
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ""|"#"*) continue ;; esac
    [[ "$line" =~ ^/[A-Za-z0-9._/?=\&,-]{0,200}$ ]] || refuse "pages.txt lines must be paths like /wall.html"
    pages+=("$line")
  done < "$batch/pages.txt"
  [ "${#pages[@]}" -le 30 ] || refuse "pages.txt has more than 30 pages"
fi

stamp=$(date -u +%Y%m%dT%H%M%SZ)
project="lab-try-$(tr 'A-Z' 'a-z' <<< "$stamp")"
out="$reports/$stamp"
work="$work_top/$stamp"
clone="$work/repo"
logs="$out/logs"
shots="$out/shots"
[ ! -e "$out" ] && [ ! -e "$work" ] || refuse "a run from the same second is already there; try again"
mkdir -p "$logs" "$shots" "$work/npm-cache" || refuse "couldn't make $out or $work"
chmod 0700 "$out" "$work"
uid=$(id -u)
gid=$(id -g)
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
started_s=$(date +%s)

cleanup() {
  docker rm -f "$project-rehearse" > /dev/null 2>&1
  docker network rm "$project-net" > /dev/null 2>&1
  if [ "$keep" = no ]; then rm -rf "$work"; fi
}
trap cleanup EXIT

mem_mb() {
  awk -v key="$1:" '$1 == key { printf "%d", $2 / 1024 }' /proc/meminfo
}

load1() {
  awk '{ printf "%d", $1 * 100 }' /proc/loadavg
}

host_before="{\"load1x100\":$(load1),\"memAvailableMb\":$(mem_mb MemAvailable),\"swapFreeMb\":$(mem_mb SwapFree)}"

json_patches=""
json_suites=""
json_hosttests=""
json_pages=""
stopped=""
all_ok=true

add() {
  local -n list=$1
  if [ -n "$list" ]; then list+=","; fi
  list+=$2
}

echo "lab-try: $stamp, base $base, ${#patches[@]} patches"

export GIT_TERMINAL_PROMPT=0
if [ "$source_kind" = bundle ]; then
  git clone --quiet --no-checkout "$batch/repo.bundle" "$clone" > "$logs/clone.log" 2>&1
else
  git -c credential.helper= clone --quiet --no-checkout "$from" "$clone" > "$logs/clone.log" 2>&1
fi
clone_status=$?
if [ "$clone_status" = 0 ]; then
  git -C "$clone" remote remove origin >> "$logs/clone.log" 2>&1
  git -C "$clone" -c advice.detachedHead=false checkout --quiet --detach "$base" >> "$logs/clone.log" 2>&1
  clone_status=$?
fi
if [ "$clone_status" != 0 ]; then
  stopped="clone"
  all_ok=false
fi

head="$base"
if [ -z "$stopped" ]; then
  head=$(git -C "$clone" rev-parse --short=7 HEAD)
  for name in "${patches[@]}"; do
    file="$batch/$name"
    invisible=$(LC_ALL=C.UTF-8 grep -cP '^\+.*[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\x{00a0}\x{00ad}\x{061c}\x{200b}-\x{200f}\x{2028}-\x{202e}\x{2060}-\x{206f}\x{feff}\x{e0000}-\x{e007f}]' "$file")
    [[ "$invisible" =~ ^[0-9]+$ ]] || invisible=1
    applied=false
    files=0
    if git -C "$clone" apply --check "$file" > "$logs/apply-$name.log" 2>&1 && git -C "$clone" apply "$file" >> "$logs/apply-$name.log" 2>&1; then
      git -C "$clone" add -A
      files=$(git -C "$clone" diff --cached --name-only | wc -l)
      git -C "$clone" -c user.name=lab -c user.email=lab@lab.invalid -c commit.gpgsign=false commit --quiet --no-verify -m "lab: $name" >> "$logs/apply-$name.log" 2>&1
      applied=true
      head=$(git -C "$clone" rev-parse --short=7 HEAD)
    fi
    add json_patches "{\"name\":\"$name\",\"applied\":$applied,\"files\":$files,\"invisible\":${invisible:-0}}"
    if [ "$applied" != true ]; then
      stopped=$name
      all_ok=false
      echo "lab-try: $name doesn't apply"
      break
    fi
    if [ "${invisible:-0}" != 0 ]; then all_ok=false; fi
  done
fi

in_node() {
  local name=$1 network=$2 dir=$3 command=$4
  timeout --kill-after=30 "$limit" docker run --rm --name "$project-$name" --network "$network" \
    -u "$uid:$gid" -e HOME=/tmp -e npm_config_cache=/cache -e CI=1 \
    --cap-drop ALL --security-opt no-new-privileges:true --memory 2g \
    -v "$clone:/repo" -v "$work/npm-cache:/cache" -w "/repo/$dir" \
    "$node_image" sh -c "$command"
  local status=$?
  docker rm -f "$project-$name" > /dev/null 2>&1
  return "$status"
}

counts_of() {
  awk '
    { sub(/^[^#a-z]*/, "") }
    /^# (tests|pass|fail|cancelled|skipped) [0-9]+$/ { sub(/^# /, ""); n[$1] = $2 }
    /^(tests|pass|fail|cancelled|skipped) [0-9]+$/ { n[$1] = $2 }
    END { printf "\"tests\":%d,\"pass\":%d,\"fail\":%d,\"cancelled\":%d,\"skipped\":%d", n["tests"], n["pass"], n["fail"], n["cancelled"], n["skipped"] }
  ' "$1"
}

suite() {
  local name=$1 kind=$2 dir=$3 install=$4 command=$5
  local log="$logs/suite-$name.log" begun ok=true
  begun=$(date +%s)
  echo "lab-try: $name"
  if [ -n "$install" ] && ! in_node "$name-install" bridge "$dir" "$install" > "$log" 2>&1; then
    ok=false
  elif ! in_node "$name" none "$dir" "$command" >> "$log" 2>&1; then
    ok=false
  fi
  [ "$ok" = true ] || all_ok=false
  add json_suites "{\"name\":\"$name\",\"kind\":\"$kind\",\"ok\":$ok,$(counts_of "$log"),\"seconds\":$(( $(date +%s) - begun ))}"
}

if [ -z "$stopped" ]; then
  for dir in api mcp jarvis ears; do
    if [ -f "$clone/$dir/package.json" ]; then
      suite "$dir" tests "$dir" "npm ci --no-audit --no-fund" "npm test"
    fi
  done
  if [ -f "$clone/hub/package.json" ]; then
    suite hub-build check hub "npm ci --no-audit --no-fund" "npm run build"
    if [ -f "$clone/hub/tsconfig.json" ]; then
      suite hub-views-types check . "" "api/node_modules/.bin/tsc -p hub"
    fi
  fi
  suite hub tests . "" 'node --test hub/*.test.js'
  suite hub-types check . "" "api/node_modules/.bin/tsc --noEmit --allowJs --checkJs --strict --target es2022 --module es2022 --lib es2022,dom hub/app.js hub/wall.js hub/wall-*.js"

  for test_file in "$clone"/host/*.test.sh; do
    [ -f "$test_file" ] || continue
    name=$(basename "$test_file")
    [[ "$name" =~ ^[a-z0-9-]+\.test\.sh$ ]] || continue
    echo "lab-try: host/$name"
    begun=$(date +%s)
    (cd "$clone" && env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 USER="${USER:-}" setsid --wait timeout --kill-after=30 900 bash "host/$name" < /dev/null) > "$logs/host-$name.log" 2>&1
    status=$?
    read -r passed failed < <(grep -oE '^[0-9]+ passed, [0-9]+ failed' "$logs/host-$name.log" | tail -1 | awk '{ print $1, $3 }')
    ok=true
    if [ "$status" != 0 ] || [ "${failed:-0}" != 0 ]; then ok=false; all_ok=false; fi
    add json_hosttests "{\"name\":\"$name\",\"ok\":$ok,\"passed\":${passed:-0},\"failed\":${failed:-0},\"seconds\":$(( $(date +%s) - begun ))}"
  done
fi

chrome=${HOME_HUB_LAB_CHROME:-}
if [ -z "$chrome" ]; then
  for candidate in google-chrome google-chrome-stable chromium chromium-browser; do
    if command -v "$candidate" > /dev/null; then chrome=$(command -v "$candidate"); break; fi
  done
fi

rehearsal_why=""
if [ -n "$chrome" ] && [ ! -x "$chrome" ]; then chrome=""; fi
if [ -n "$stopped" ]; then
  rehearsal_why="stopped"
elif [ -z "$chrome" ]; then
  rehearsal_why="no-chrome"
elif [ ! -f "$clone/api/dist/modules/lab/rehearse-run.js" ]; then
  rehearsal_why="no-rehearsal-server"
fi

rehearse_counts="null"
rehearse_memory=0
rehearse_cpu=0
if [ -z "$rehearsal_why" ]; then
  echo "lab-try: page rehearsals"
  ip="$subnet_prefix.10"
  API_TOKEN=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
  export API_TOKEN
  mounts=()
  for folder in /tmp /data /memory/inbox /deals /expiry /spotify /google /projector /chores/requests /chores/results /home/node /var/lib/home-hub/scout; do
    mounts+=(--tmpfs "$folder:uid=$uid,gid=$gid,mode=0700,size=64m")
  done
  if docker network create --internal --subnet "$subnet_prefix.0/24" "$project-net" > "$logs/rehearse.log" 2>&1 \
    && docker run -d --name "$project-rehearse" --network "$project-net" --ip "$ip" \
      -u "$uid:$gid" --read-only "${mounts[@]}" \
      --cap-drop ALL --security-opt no-new-privileges:true --memory 768m \
      --add-host lab-standin.invalid:127.0.0.1 \
      --env-file "$clone/lab/api.env" -e API_TOKEN -e TZ=Europe/London \
      -v "$clone/api:/app:ro" -v "$clone/hub:/srv/hub:ro" -v "$clone/caddy/Caddyfile:/srv/Caddyfile:ro" \
      -v "$clone/lab/brain:/brain:ro" -v "$clone/docs/decisions:/decisions:ro" \
      -w /app "$node_image" node dist/modules/lab/rehearse-run.js >> "$logs/rehearse.log" 2>&1; then
    ready=no
    for _ in $(seq 1 60); do
      if curl -fsS -o /dev/null --max-time 2 "http://$ip:8090/_rehearse/counts"; then ready=yes; break; fi
      sleep 1
    done
    if [ "$ready" = yes ]; then
      sleep 5
      number=0
      for path in "${pages[@]}"; do
        number=$((number + 1))
        shot="$shots/$(printf '%02d' "$number").png"
        begun=$(date +%s%N)
        timeout --kill-after=10 90 "$chrome" --headless=new --no-first-run --no-default-browser-check --disable-gpu --disable-extensions \
          --user-data-dir="$work/chrome" --window-size=1280,720 --hide-scrollbars --timeout=10000 \
          --enable-logging=stderr --v=0 --screenshot="$shot" "http://$ip:8090$path" > "$logs/chrome-$number.log" 2>&1
        status=$?
        millis=$(( ($(date +%s%N) - begun) / 1000000 ))
        csp=$(grep -c -E "Content Security Policy|Refused to (load|execute|apply|connect|frame)" "$logs/chrome-$number.log")
        errors=$(grep -c -E 'CONSOLE.*(Uncaught|Error)' "$logs/chrome-$number.log")
        shot_ok=false
        [ "$status" = 0 ] && [ -s "$shot" ] && shot_ok=true
        [ "$shot_ok" = true ] && [ "$csp" = 0 ] || all_ok=false
        add json_pages "{\"number\":$number,\"path\":\"$path\",\"shot\":$shot_ok,\"millis\":$millis,\"cspErrors\":$csp,\"scriptErrors\":$errors}"
      done
      rehearse_counts=$(curl -fsS --max-time 5 "http://$ip:8090/_rehearse/counts" 2> /dev/null | grep -E '^\{("[a-zA-Z]+":[0-9]+,?)+\}$' || echo null)
      read -r rehearse_cpu rehearse_memory < <(docker stats --no-stream --format '{{.CPUPerc}} {{.MemUsage}}' "$project-rehearse" 2> /dev/null | awk '
        {
          cpu = $1; sub(/%/, "", cpu)
          mem = $2; unit = mem; sub(/[0-9.]+/, "", unit); sub(/[A-Za-z]+/, "", mem)
          if (unit == "GiB") mem *= 1024; else if (unit == "KiB") mem /= 1024; else if (unit == "B") mem = 0
          printf "%d %d\n", cpu, mem
        }')
    else
      rehearsal_why="not-ready"
      all_ok=false
    fi
    docker logs "$project-rehearse" > "$logs/rehearse-container.log" 2>&1
  else
    rehearsal_why="did-not-start"
    all_ok=false
  fi
  docker rm -f "$project-rehearse" > /dev/null 2>&1
  docker network rm "$project-net" > /dev/null 2>&1
  unset API_TOKEN
fi

perf_json="{\"ran\":false}"
if [ -n "$perf" ] && [ -z "$stopped" ]; then
  if [ -f "$clone/$perf" ]; then
    echo "lab-try: $perf"
    begun=$(date +%s)
    (cd "$clone" && env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 USER="${USER:-}" setsid --wait timeout --kill-after=30 900 bash "$perf" < /dev/null) > "$out/perf.txt" 2>&1
    perf_json="{\"ran\":true,\"exit\":$?,\"seconds\":$(( $(date +%s) - begun ))}"
  else
    perf_json="{\"ran\":false,\"why\":\"missing\"}"
  fi
fi

host_after="{\"load1x100\":$(load1),\"memAvailableMb\":$(mem_mb MemAvailable),\"swapFreeMb\":$(mem_mb SwapFree)}"
finished=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if [ -z "$rehearsal_why" ]; then
  rehearsal_json="{\"ran\":true,\"pages\":[${json_pages}],\"counts\":${rehearse_counts:-null},\"cpuPercent\":${rehearse_cpu:-0},\"memoryMb\":${rehearse_memory:-0}}"
else
  rehearsal_json="{\"ran\":false,\"why\":\"$rehearsal_why\"}"
fi
stopped_json=null
[ -z "$stopped" ] || stopped_json="\"$stopped\""

cat > "$out/report.json" <<JSON
{"kind":"lab-try","version":1,"id":"$stamp","startedAt":"$started","finishedAt":"$finished","seconds":$(( $(date +%s) - started_s )),"ok":$all_ok,"base":"${base:0:7}","head":"$head","stoppedAt":$stopped_json,"patches":[${json_patches}],"suites":[${json_suites}],"hostTests":[${json_hosttests}],"rehearsal":$rehearsal_json,"perf":$perf_json,"hostBefore":$host_before,"hostAfter":$host_after}
JSON

{
  echo "# Lab try $stamp"
  echo
  echo "- Base: \`${base:0:7}\`, ended at \`$head\`"
  echo "- Result: $([ "$all_ok" = true ] && echo "everything passed" || echo "something needs a look")"
  [ -z "$stopped" ] || echo "- Stopped at: $stopped"
  echo "- Took: $(( $(date +%s) - started_s )) seconds"
  echo
  echo "## Patches"
  for name in "${patches[@]}"; do
    grep -q "\"name\":\"$name\",\"applied\":true" "$out/report.json" && echo "- $name: applied" || { [ "$name" = "$stopped" ] && echo "- $name: doesn't apply (logs/apply-$name.log)" || echo "- $name: not tried"; }
  done
  [ "${#patches[@]}" != 0 ] || echo "- none: the base on its own"
  echo
  echo "## Suites"
  grep -oE '\{"name":"[a-z0-9-]+","kind":"[a-z]+","ok":(true|false),"tests":[0-9]+,"pass":[0-9]+,"fail":[0-9]+,"cancelled":[0-9]+,"skipped":[0-9]+,"seconds":[0-9]+\}' "$out/report.json" \
    | sed -E 's/\{"name":"([^"]+)","kind":"([a-z]+)","ok":(true|false),"tests":([0-9]+),"pass":([0-9]+),"fail":([0-9]+),"cancelled":([0-9]+),"skipped":([0-9]+),"seconds":([0-9]+)\}/- \1 (\2): ok \3, tests \4, pass \5, fail \6, cancelled \7, skipped \8, \9 s/'
  echo
  echo "## Host tests"
  grep -oE '\{"name":"[a-z0-9-]+\.test\.sh","ok":(true|false),"passed":[0-9]+,"failed":[0-9]+,"seconds":[0-9]+\}' "$out/report.json" \
    | sed -E 's/\{"name":"([^"]+)","ok":(true|false),"passed":([0-9]+),"failed":([0-9]+),"seconds":([0-9]+)\}/- \1: ok \2, \3 passed, \4 failed, \5 s/'
  echo
  echo "## Page rehearsals"
  if [ -z "$rehearsal_why" ]; then
    grep -oE '\{"number":[0-9]+,"path":"[^"]*","shot":(true|false),"millis":[0-9]+,"cspErrors":[0-9]+,"scriptErrors":[0-9]+\}' "$out/report.json" \
      | sed -E 's/\{"number":([0-9]+),"path":"([^"]*)","shot":(true|false),"millis":([0-9]+),"cspErrors":([0-9]+),"scriptErrors":([0-9]+)\}/- \1 `\2`: screenshot \3, \4 ms, policy errors \5, script errors \6/'
    echo "- The rehearsal container: ${rehearse_cpu:-0}% CPU, ${rehearse_memory:-0} MB after the last page"
    echo "- Screenshots are in shots/, numbered as above"
  else
    echo "- Not run: $rehearsal_why"
  fi
  echo
  echo "## Performance"
  echo "- Before: $host_before"
  echo "- After: $host_after"
  echo "- Kit: $perf_json"
} > "$out/report.md"

echo "lab-try: $([ "$all_ok" = true ] && echo passed || echo "needs a look"), report in $out/report.md"
[ "$all_ok" = true ]
