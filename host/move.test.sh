#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
real_rsync=$(command -v rsync || true)
if [ -z "$real_rsync" ] || ! command -v python3 > /dev/null 2>&1; then
  echo "rsync or python3 isn't installed here, so the move can't be rehearsed (sudo apt install rsync python3)."
  echo "0 passed, 0 failed"
  exit 0
fi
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

secret="plantedSecret8472value"
old="$work/old"
new="$work/new"
repo="$old/home/docker"
copy="$new/home/docker"
first="me@192.0.2.20"
taken="me@192.0.2.10"
all="$work/everything-printed"

mkdir -p "$work/bin" "$work/base" "$old/bin" "$new/bin" "$old/facts" "$new/facts"
for tool in bash sh sed awk grep find sort xargs sha256sum wc cut tr head tail cat mkdir rm cp mv ls paste stat du date flock tar env dirname basename comm mktemp sleep touch chmod ln python3 tee true false printf readlink timeout cmp diff; do
  for folder in /usr/bin /bin /usr/local/bin; do
    [ -x "$folder/$tool" ] && [ ! -e "$work/base/$tool" ] && ln -s "$folder/$tool" "$work/base/$tool"
  done
done

fact() {
  printf '%s\n' "$3" > "$work/$1/facts/$2"
}

cat > "$work/bin/ssh" << 'FAKE'
#!/bin/bash
quiet=no
while [ $# -gt 0 ]; do
  case "$1" in
    -n) quiet=yes; shift ;;
    -o) shift 2 ;;
    --) shift; break ;;
    *) break ;;
  esac
done
host=$1
shift
printf 'ssh %s\n' "$*" | head -c 300 | head -n 1 >> "$WORLD/calls-ssh"
[ "$host" = "$(cat "$WORLD/new/facts/answers-at")" ] || { echo "ssh: connect to host: no route" >&2; exit 255; }
cd "$WORLD/new/home" || exit 255
if [ -e "$WORLD/new/facts/drops-on-folders" ] && [[ "$*" == *"beszel/data"* || "$*" == *"[ -e "* || "$*" == *"hub-memory"* ]]; then exit 255; fi
if [ "$quiet" = yes ]; then exec < /dev/null; fi
exec env -i SHELL="$(cat "$WORLD/new/facts/shell" 2> /dev/null || echo /bin/bash)" HOME="$WORLD/new/home" PATH="$WORLD/new/bin:$WORLD/bin:$WORLD/base" WORLD="$WORLD" MACHINE=new HOME_HUB_MOVE_ROOT="$WORLD/new/root" REAL_RSYNC="$REAL_RSYNC" bash -c "$*"
FAKE
cat > "$work/bin/rsync" << 'FAKE'
#!/bin/bash
args=()
skip=no
for one in "$@"; do
  if [ "$skip" = yes ]; then skip=no; continue; fi
  case "$one" in
    -e) skip=yes ;;
    *@*:*)
      [ "${one%%:*}" = "$(cat "$WORLD/new/facts/answers-at")" ] || { echo "rsync: connection unexpectedly closed" >&2; exit 255; }
      args+=("$WORLD/new/home/${one#*:}")
      ;;
    *) args+=("$one") ;;
  esac
done
printf '%s rsync %s\n' "$MACHINE" "${args[*]}" >> "$WORLD/calls-rsync"
cut=$(cat "$WORLD/rsync-cut" 2> /dev/null)
if [ -n "$cut" ] && [[ "$*" == *"$cut"* ]]; then
  echo "rsync error: received SIGINT, SIGTERM, or SIGHUP (code 20)" >&2
  exit 20
fi
exec "$REAL_RSYNC" "${args[@]}"
FAKE
cat > "$work/docker" << 'FAKE'
#!/bin/bash
facts="$WORLD/$MACHINE/facts"
printf '%s docker %s\n' "$MACHINE" "$*" >> "$WORLD/calls-docker"
case "$*" in
  "compose version") [ -e "$facts/no-compose" ] && exit 1; echo "Docker Compose version v5" ;;
  "ps -q") [ -e "$facts/docker-needs-sudo" ] && exit 1; exit 0 ;;
  "compose ps --status running --services") [ -e "$facts/docker-broken" ] && exit 1; cat "$facts/running" 2> /dev/null; [ ! -e "$facts/running-next" ] || mv "$facts/running-next" "$facts/running" ;;
  "compose ps -a --format"*) while read -r name; do [ -n "$name" ] && echo "$name running $([ -e "$facts/unhealthy" ] && [ "$name" = api ] && echo unhealthy || echo healthy)"; done < "$facts/running" ;;
  "compose stop") : > "$facts/running" ;;
  "compose up -d --build --wait"*)
    [ -e "$facts/up-fails" ] && exit 1
    [[ "$*" != *"jellyfin=0"* ]] && [ ! -e "$WORLD/$MACHINE/root/dev/dri/renderD128" ] && exit 1
    for name in adguard api caddy jellyfin kuma qbittorrent; do [[ "$*" == *"--scale $name=0"* ]] || echo "$name"; done > "$facts/running"
    printf '%s TRIAL=%s\n' "$MACHINE" "${TRIAL:-}" >> "$WORLD/calls-trial"
    if [ "${TRIAL:-}" = on ]; then touch "$facts/trial"; else rm -f "$facts/trial"; fi
    ;;
  "compose pull --quiet kuma qbittorrent sonarr radarr seerr") exit 0 ;;
  *) exit 1 ;;
esac
FAKE
cat > "$work/tailscale" << 'FAKE'
#!/bin/bash
facts="$WORLD/$MACHINE/facts"
printf '%s tailscale %s\n' "$MACHINE" "$*" >> "$WORLD/calls-tailscale"
case "$*" in
  "ip -4") cat "$facts/tail-address" ;;
  "status --json") printf '{\n  "MagicDNSSuffix": "%s",\n}\n' "$(cat "$facts/tailnet")" ;;
  *) exit 1 ;;
esac
FAKE
cat > "$work/bin/systemctl" << 'FAKE'
#!/bin/bash
printf '%s systemctl %s\n' "$MACHINE" "$*" >> "$WORLD/calls-systemctl"
if [ "$1" = is-active ]; then grep -qx -- "$3" "$WORLD/$MACHINE/facts/active" 2> /dev/null; exit; fi
[ "$1" = is-enabled ] || exit 1
if grep -qx -- "$2" "$WORLD/$MACHINE/facts/enabled" 2> /dev/null; then echo enabled; else echo disabled; exit 1; fi
FAKE
cat > "$work/bin/ip" << 'FAKE'
#!/bin/bash
facts="$WORLD/$MACHINE/facts"
printf '%s ip %s\n' "$MACHINE" "$*" >> "$WORLD/calls-ip"
case "$*" in
  "-4 -o addr show scope global") while read -r address; do echo "2: eth0    inet $address/24 brd 192.0.2.255 scope global eth0"; done < "$facts/addresses" ;;
  "-4 route get 1.1.1.1") echo "1.1.1.1 via 192.0.2.1 dev eth0 src $(head -n 1 "$facts/addresses") uid 1000" ;;
  *) exit 1 ;;
esac
FAKE
cat > "$work/bin/id" << 'FAKE'
#!/bin/bash
cat "$WORLD/$MACHINE/facts/uid"
FAKE
cat > "$work/bin/hostname" << 'FAKE'
#!/bin/bash
cat "$WORLD/$MACHINE/facts/hostname"
FAKE
cat > "$work/bin/uname" << 'FAKE'
#!/bin/bash
cat "$WORLD/$MACHINE/facts/arch"
FAKE
cat > "$work/bin/df" << 'FAKE'
#!/bin/bash
echo "Filesystem 1024-blocks Used Available Capacity Mounted on"
echo "/dev/sda1 999999999 1 $(cat "$WORLD/$MACHINE/facts/disk-kb") 1% /"
FAKE
cat > "$work/bin/timedatectl" << 'FAKE'
#!/bin/bash
cat "$WORLD/$MACHINE/facts/clock"
FAKE
cat > "$work/bin/ss" << 'FAKE'
#!/bin/bash
case "$1" in
  -Hltn) kind=tcp ;;
  *) kind=udp ;;
esac
for port in $(cat "$WORLD/$MACHINE/facts/$kind" 2> /dev/null); do echo "LISTEN 0 128 0.0.0.0:$port 0.0.0.0:*"; done
FAKE
cat > "$work/bin/getent" << 'FAKE'
#!/bin/bash
case "$*" in
  "hosts hub.home") echo "$(cat "$WORLD/hub-home") hub.home" ;;
  "group render") echo "render:x:991:" ;;
esac
FAKE
cat > "$work/bin/tmux" << 'FAKE'
#!/bin/bash
[ -e "$WORLD/$MACHINE/facts/jarvis-running" ]
FAKE
cat > "$work/bin/curl" << 'FAKE'
#!/bin/bash
facts="$WORLD/$MACHINE/facts"
printf '%s curl\n' "$MACHINE" >> "$WORLD/calls-curl"
case "$*" in
  *"/system/doctor"*) cat > /dev/null; cat "$facts/doctor" 2> /dev/null ;;
  *"/system/features"*) cat > /dev/null; if [ -e "$facts/trial" ]; then echo '{"wall":true,"trial":true}'; else echo '{"wall":true}'; fi ;;
  *"/printer") cat > /dev/null; cat "$facts/printer" 2> /dev/null ;;
  *"/health"*) grep -qx api "$facts/running" 2> /dev/null ;;
  *) exit 1 ;;
esac
FAKE
cat > "$work/bin/sudo" << 'FAKE'
#!/bin/bash
printf '%s sudo %s\n' "$MACHINE" "$*" >> "${SUDO_LOG:-/dev/null}"
exec "$@"
FAKE
printf '#!/bin/bash\nexit 0\n' > "$work/bin/restic"
cat > "$work/bin/git" << 'FAKE'
#!/bin/bash
[ "$1" = ls-files ] || exit 0
while read -r name; do case "$name" in "$3" | "$3"/*) echo "$name" ;; esac; done < "$WORLD/$MACHINE/facts/tracked" 2> /dev/null
exit 0
FAKE
chmod +x "$work/bin"/* "$work/docker" "$work/tailscale"
cp "$work/docker" "$work/tailscale" "$old/bin/"
cp "$work/docker" "$work/tailscale" "$new/bin/"

cat > "$work/tty.py" << 'PY'
import os, pty, sys
answers, argv = sys.argv[1], sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(argv[0], argv)
os.write(fd, answers.replace("\\n", "\n").encode() + b"\x04")
out = b""
while True:
    try:
        chunk = os.read(fd, 4096)
    except OSError:
        break
    if not chunk:
        break
    out += chunk
status = os.waitpid(pid, 0)[1]
sys.stdout.buffer.write(out.replace(b"\r\n", b"\n"))
sys.exit(os.waitstatus_to_exitcode(status))
PY

as_old() {
  env -i HOME="$old/home" PATH="$old/bin:$work/bin:$work/base" WORLD="$work" MACHINE=old HOME_HUB_MOVE_ROOT="$old/root" REAL_RSYNC="$real_rsync" SUDO_LOG="$work/sudo-by-the-script" "$@"
}

as_new() {
  (cd "$copy" && env -i HOME="$new/home" PATH="$new/bin:$work/bin:$work/base" WORLD="$work" MACHINE=new HOME_HUB_MOVE_ROOT="$new/root" "$@")
}

plain() {
  local status
  as_old bash "$repo/host/move.sh" "$@" < /dev/null 2>&1 | tee -a "$all"
  status=${PIPESTATUS[0]}
  return "$status"
}

typed() {
  local answers=$1 status
  shift
  as_old timeout 120 python3 -I "$work/tty.py" "$answers" bash "$repo/host/move.sh" "$@" 2>&1 | tee -a "$all"
  status=${PIPESTATUS[0]}
  return "$status"
}

where() {
  sed -n "s/^$1=//p" "$repo/move/state" 2> /dev/null
}

listing() {
  (cd "$1" && find . -path ./docker/move -prune -o -print | LC_ALL=C sort | sha256sum | cut -c1-16)
}

mkdir -p "$repo/host" "$repo/api/data" "$repo/api/src" "$repo/jarvis/data" "$repo/ears/switch" "$repo/ears/voice" "$repo/deals" "$repo/expiry" "$repo/spotify" "$repo/google" "$repo/projector" "$repo/piper/voices" "$repo/whisper/models" "$repo/caddy/data" "$repo/adguard/conf" "$repo/jellyfin/cache" "$repo/jellyfin/config" "$repo/kuma/data" "$repo/.git" "$old/home/hub-memory/inbox" "$old/home/.claude" "$old/home/media/library" "$old/home/media/downloads/torrents"
cp "$here/move.sh" "$here/settings-check.sh" "$here/hub-get.sh" "$repo/host/"
echo 'const names = ["API_TOKEN", "CANVAS", "MORNING"];' > "$repo/api/src/config.ts"
printf 'MORNING=on\nAPI_TOKEN=%s\n' "$secret" > "$repo/api/.env"
chmod 600 "$repo/api/.env"
printf 'JARVIS_KEY=%s\nJARVIS_SOUND_CARD=old-card\n' "$secret" > "$repo/jarvis/.env"
printf 'EARS_WAKE=off\n' > "$repo/ears/.env"
printf 'HUB_HOME=%s\n' "$old/home" > "$repo/.env"
printf 'KEPT=%s\n' "$secret" > "$repo/api/.env.switch.1"
printf '{"a":1}\n' > "$repo/api/data/lists.json"
printf 'answers\n' > "$repo/jarvis/data/log.jsonl"
printf 'muted\n' > "$repo/ears/switch/state"
printf 'print\n' > "$repo/ears/voice/me.bin"
printf '{"refresh":"%s"}\n' "$secret" > "$repo/spotify/tokens.json"
printf 'voice\n' > "$repo/piper/voices/en.onnx"
printf 'model\n' > "$repo/whisper/models/small.bin"
printf 'cert %s\n' "$secret" > "$repo/caddy/data/root.key"
printf 'dns\n' > "$repo/adguard/conf/AdGuardHome.yaml"
printf 'thumb\n' > "$repo/jellyfin/cache/thumb.jpg"
mkdir -p "$repo/app-copies/radarr"
printf 'key %s\n' "$secret" > "$repo/app-copies/radarr/config.xml"
printf 'library\n' > "$repo/jellyfin/config/library.db"
printf 'ref\n' > "$repo/.git/HEAD"
printf 'a note\n' > "$old/home/hub-memory/note.md"
printf '{"login":"%s"}\n' "$secret" > "$old/home/.claude.json"
printf 'session\n' > "$old/home/.claude/history"
printf 'film\n' > "$old/home/media/library/film.mkv"
cat > "$repo/README.md" << 'README'
## Tests
### Running the tests on the server
Words.
```
git ls-files -z api | tar the api suite
git ls-files -z ears | tar the ears suite
```
README
for machine in old new; do
  root="$work/$machine/root"
  mkdir -p "$root/etc/systemd/system/multi-user.target.wants" "$root/etc/systemd/system/timers.target.wants" "$root/usr/local/bin" "$root/usr/local/sbin" "$root/proc" "$root/dev/snd/by-path" "$root/dev/dri" "$root/var/lib"
  printf 'ID=ubuntu\nVERSION_ID="26.04"\n' > "$root/etc/os-release"
  printf 'MemTotal:        8000000 kB\nMemAvailable:    3000000 kB\n' > "$root/proc/meminfo"
  fact "$machine" uid 1000
  fact "$machine" arch x86_64
  fact "$machine" clock yes
  fact "$machine" tailnet "made-up.ts.net"
  fact "$machine" disk-kb 900000000
  : > "$work/$machine/facts/running"
  : > "$work/$machine/facts/enabled"
done
mkdir -p "$old/root/etc/home-hub" "$old/root/var/lib/home-hub"
printf 'RESTIC_REPOSITORY=%s\n' "$secret" > "$old/root/etc/home-hub/backup.env"
printf '2026-12-01T03:30:00Z ok\n' > "$old/root/var/lib/home-hub/backup-last-run"
printf '2026-12-01T03:30:00Z\n' > "$old/root/var/lib/home-hub/backup-last-success"
printf 'jellyfin\n' > "$old/root/var/lib/home-hub/backup-stopped"
printf '#!/bin/bash\n' > "$old/root/usr/local/bin/home-hub-jarvis"
printf '#!/bin/bash\n' > "$old/root/usr/local/sbin/home-hub-backup"
printf '[Unit]\n' > "$old/root/etc/systemd/system/home-hub-jarvis@.service"
printf '[Timer]\n' > "$old/root/etc/systemd/system/home-hub-backup.timer"
printf '[Timer]\n' > "$old/root/etc/systemd/system/home-hub-digest@.timer"
ln -s ../home-hub-jarvis@.service "$old/root/etc/systemd/system/multi-user.target.wants/home-hub-jarvis@me.service"
ln -s ../home-hub-digest@.timer "$old/root/etc/systemd/system/timers.target.wants/home-hub-digest@me.timer"
touch "$new/root/dev/dri/renderD128" "$new/root/dev/snd/by-path/pci-0000:00:1f.3"
mkdir -p "$new/home"
fact old hostname hub
fact new hostname fresh
fact old addresses 192.0.2.10
fact new addresses 192.0.2.20
fact old tail-address 100.64.0.1
fact new tail-address 100.64.0.2
fact new answers-at "$first"
printf 'adguard\napi\ncaddy\njellyfin\n' > "$old/facts/running"
printf '192.0.2.10\n' > "$work/hub-home"
printf '{"state":"ok","checks":[{"name":"Disk","state":"ok","detail":"fine","next":null},{"name":"Backups","state":"off","detail":"off on purpose","next":null}]}\n' > "$old/facts/doctor"
cp "$old/facts/doctor" "$new/facts/doctor"
: > "$all"

output=$(plain status)
check_has "before anything, status says no move has started" "No move has started" "$output"
output=$(typed "" back)
check_has "and the way back says there is nothing to undo" "nothing to undo" "$output"

for step in copy start switch back; do
  output=$(plain "$step" "$first")
  check "$step refuses without a terminal" "1" "$?"
  check_has "$step says only you run it" "only runs from your own terminal" "$output"
done
check "and nothing reached the new machine" "" "$(ls -A "$new/home")"
fact old uid 0
output=$(typed "" copy "$first")
check_has "as root, it refuses" "never as root" "$output"
output=$(plain check "$first")
check_has "as root, even the look is refused" "never as root" "$output"
fact old uid 1000
output=$(as_old env INVOCATION_ID=abc timeout 60 python3 -I "$work/tty.py" "" bash "$repo/host/move.sh" copy "$first" 2>&1)
check_has "started by a service or a timer (a chore), it refuses" "started by a service or a timer" "$output"
output=$(as_old env TMUX=/tmp/tmux-1000/jarvis,4242,0 timeout 60 python3 -I "$work/tty.py" "" bash "$repo/host/move.sh" copy "$first" 2>&1)
check_has "from Jarvis's own window, it refuses" "Jarvis's own window" "$output"
touch "$old/root/.dockerenv"
output=$(typed "" copy "$first")
check_has "inside a container, it refuses" "inside a container" "$output"
rm "$old/root/.dockerenv"
check "none of those refusals left anything on the new machine" "" "$(ls -A "$new/home")"
for bad in "-oProxyCommand=touch$work/owned" "me@192.0.2.20;touch $work/owned" "192.0.2.20" 'me@$(touch owned)'; do
  output=$(plain check "$bad")
  check_has "a new server's name that isn't user@address is refused" "written user@address" "$output"
done
for tail in "me@100.64.0.2" "me@100.127.255.1" "me@fresh.made-up.ts.net" "me@Fresh.Other.TS.net"; do
  output=$(plain check "$tail")
  check_has "a new server named by its Tailscale address or name is refused, since step 6 moves that address" "Name it by its address on your own network" "$output"
done
check "and it isn't remembered" "" "$(where new)"
output=$(plain check "me@100.63.0.2")
check_lacks "an address just outside Tailscale's range isn't taken for one" "Tailscale address or name" "$output"
rm -rf "$repo/move"
check "and nothing it named was run" "no" "$([ -e "$work/owned" ] || [ -e "$repo/owned" ] && echo yes || echo no)"

callers=$(cd "$here/.." && grep -rl --include='*.ts' --include='*.js' --include='*.mjs' --include='*.py' --include='*.yaml' --include='*.service' --include='*.timer' --include='*.path' -e 'move\.sh' api/src jarvis/src mcp/src ears/src hub/*.js host/runner.sh host/jarvis.sh host/jarvis-always.sh host/explain.sh host/hub-post.sh host/hub-mcp.sh host/hub-session.sh host/overnight.sh host/digest.sh host/*.service host/*.timer host/*.path chores docker-compose.yaml compose .claude/settings.json 2> /dev/null | paste -sd' ' -)
check "nothing the hub, Jarvis, the tools, a chore, a unit or a compose file runs names the move script" "" "$callers"
jobs=$(sed -n '/^run_job() {$/,/^}$/p' "$here/runner.sh")
check "the runner's fixed list of chores is still there to be read" "yes" "$(grep -q 'rebuild-api)' <<< "$jobs" && echo yes || echo no)"
check_lacks "and no chore in it is the move" "move" "$jobs"

fact new arch aarch64
fact new disk-kb 1000
rm "$new/bin/docker"
before=$(listing "$new/home")
before_old=$(listing "$old/home")
output=$(plain check "$first")
check "a check of a machine that can't be the server fails" "1" "$?"
check_has "an ARM processor is named" "The processor is aarch64" "$output"
check_has "missing Docker is named" "Docker isn't installed" "$output"
check_has "a small disk is named" "It needs a bigger disk" "$output"
check_has "and it says what's left" "still to do" "$output"
check "the check changed nothing on the new machine" "$before" "$(listing "$new/home")"
check "nor on this one, outside its own notes" "$before_old" "$(listing "$old/home")"
check "where it got to is kept" "failed|$first" "$(where checked)|$(where new)"
output=$(plain plan)
check_has "the plan marks what the check found" "TO DO 4. Docker Engine" "$output"
check_has "and what is already right" "done  5. The clock" "$output"
check_has "every sudo step is printed for you" "sudo usermod -aG docker" "$output"
check_has "and it warns about Tailscale's DNS" "Never run tailscale set --accept-dns=false" "$output"
output=$(typed "" copy)
check_has "the copy refuses until the check has passed" "The check of the new machine hasn't passed" "$output"
check "and sends nothing" "" "$(ls -A "$new/home")"
fact new arch x86_64
fact new disk-kb 900000000
cp "$work/docker" "$new/bin/docker"
fact new uid 1001
output=$(plain check)
check_has "a user that isn't 1000 is named" "the containers write as user 1000" "$output"
fact new uid 1000
fact new shell /usr/bin/fish
output=$(plain check)
check_has "a login shell that isn't bash is named" "Your login shell there is fish" "$output"
rm "$new/facts/shell"
fact new tcp "22 53"
output=$(plain check)
check_has "something already on port 53 is named" "already listens on port 53" "$output"
fact new tcp "22"
fact new clock no
output=$(plain check)
check_has "a clock that isn't synced is named" "clock isn't being kept right" "$output"
fact new clock yes
fact new tailnet "another.ts.net"
output=$(plain check)
check_has "another tailnet is named, without saying which" "another tailnet than this server's" "$output"
check_lacks "the tailnet's name isn't printed" "ts.net" "$output"
fact new tailnet "made-up.ts.net"
touch "$new/facts/docker-needs-sudo"
output=$(plain check)
check_has "Docker that needs sudo is named" "can't use it without sudo yet" "$output"
rm "$new/facts/docker-needs-sudo"
for round in first second; do
  output=$(plain check)
  check "the $round check of a good machine passes" "0|ok" "$?|$(where checked)"
done
check_has "the sound cards are only reported" "note    Sound cards there" "$output"
check_has "the graphics device is only reported" "note    The graphics device Jellyfin is given" "$output"
check "the look ran nothing with sudo" "" "$(cat "$work/sudo-by-the-script" 2> /dev/null)"
output=$(plain plan)
check_lacks "after a good check the plan has nothing to do" "TO DO" "$output"

output=$(plain start)
check_has "start refuses without a terminal even once the machine is known" "only runs from your own terminal" "$output"
output=$(typed "" start)
check_has "start refuses before the copy is whole" "The copy isn't whole yet" "$output"
output=$(typed "" switch)
check_has "the switch refuses before the copy is whole" "The copy isn't whole yet" "$output"

before=$(listing "$new/home")
output=$(plain copy --dry-run)
check "a dry run works with no terminal and succeeds" "0" "$?"
check_has "it says it is one" "Dry run" "$output"
check "and leaves the new machine as it was" "$before" "$(listing "$new/home")"

ln -s /etc/passwd "$repo/ears/.env.link"
mv "$repo/ears/.env" "$repo/ears/.env.real"
ln -s .env.real "$repo/ears/.env"
output=$(typed "" copy)
check "a settings file that's a link stops the copy" "1" "$?"
check_has "and the link is named" "ears/.env is a link" "$output"
check "with nothing sent" "no" "$([ -e "$copy/api/.env" ] && echo yes || echo no)"
rm "$repo/ears/.env" "$repo/ears/.env.link"
mv "$repo/ears/.env.real" "$repo/ears/.env"

strangers=no
if [ "$(command id -u)" = 0 ]; then
  strangers=yes
  chown -R 4242 "$repo/caddy/data"
fi
printf 'hub-memory\n' > "$work/rsync-cut"
output=$(typed "" copy)
check "a copy cut off half-way fails" "1" "$?"
check_has "and says how to carry on" "run bash host/move.sh copy again and it carries on" "$output"
check "the repo arrived and the notes didn't" "yes|no|part" "$([ -f "$copy/api/data/lists.json" ] && echo yes || echo no)|$([ -e "$new/home/hub-memory/note.md" ] && echo yes || echo no)|$(where copied)"
output=$(plain status)
check_has "status says the copy was cut off" "cut off part way" "$output"
rm "$work/rsync-cut"
mv "$repo/ears/.env" "$work/ears.env"
output=$(typed "" copy)
check "a copy finishes when ears has no settings file" "0|whole" "$?|$(where copied)"
mv "$work/ears.env" "$repo/ears/.env"
for round in first second; do
  output=$(typed "" copy)
  check "the $round copy after that finishes" "0|whole" "$?|$(where copied)"
done
check_has "it ends with its done-when and its way back" "Done when: this ends with no line starting rsync" "$output"
check_has "the way back is said" "The way back: nothing on this server changed" "$output"
check "the notes, Claude Code's files and the data are there" "a note|session|answers|muted|model|voice" "$(cat "$new/home/hub-memory/note.md")|$(cat "$new/home/.claude/history")|$(cat "$copy/jarvis/data/log.jsonl")|$(cat "$copy/ears/switch/state")|$(cat "$copy/whisper/models/small.bin")|$(cat "$copy/piper/voices/en.onnx")"
check "a settings file arrives byte for byte with its mode kept" "same|600" "$(cmp -s "$repo/api/.env" "$copy/api/.env" && echo same)|$(stat -c %a "$copy/api/.env")"
check "a kept copy of a settings file and Claude Code's login file go too" "same|same" "$(cmp -s "$repo/api/.env.switch.1" "$copy/api/.env.switch.1" && echo same)|$(cmp -s "$old/home/.claude.json" "$new/home/.claude.json" && echo same)"
check_has "settings files are compared by name and line count" "api/.env: 2 lines, the same on both" "$output"
check "Jellyfin's cache isn't copied, and its folder is made" "yes|no" "$([ -d "$copy/jellyfin/cache" ] && echo yes || echo no)|$([ -e "$copy/jellyfin/cache/thumb.jpg" ] && echo yes || echo no)"
check "the media isn't copied unless asked, and its folders are made" "yes|no" "$([ -d "$new/home/media/library" ] && [ -d "$new/home/media/downloads/torrents" ] && echo yes || echo no)|$([ -e "$new/home/media/library/film.mkv" ] && echo yes || echo no)"
check "the installed commands and units are staged, not installed" "home-hub-jarvis|home-hub-backup|home-hub-backup.timer home-hub-digest@.timer home-hub-jarvis@.service|" "$(ls "$copy/move/staging/host/bin")|$(ls "$copy/move/staging/host/sbin")|$(ls "$copy/move/staging/host/units" | paste -sd' ' -)|$(ls "$new/root/usr/local/bin")"
check "what was switched on here is listed for the switch" "home-hub-digest@me.timer home-hub-jarvis@me.service" "$(paste -sd' ' "$repo/move/enabled.list")"
check_has "the sudo install lines are printed" "sudo install -m 755 move/staging/host/bin/* /usr/local/bin/" "$output"
check_has "root's own files are left for you, with the archive line" "sudo tar --numeric-owner -C $old/root --exclude=var/lib/home-hub/backup-stopped --exclude=var/lib/home-hub/backup-last-run --exclude=var/lib/home-hub/backup-last-success -cpf - etc/home-hub var/lib/home-hub > move/staging/system.tar" "$output"
check "the copy itself ran nothing with sudo" "" "$(cat "$work/sudo-by-the-script" 2> /dev/null)"
check "the state file is yours alone" "600" "$(stat -c %a "$repo/move/state")"
if [ "$strangers" = yes ]; then
  check "a folder that isn't yours is left out of the plain copy" "no" "$([ -e "$copy/caddy/data/root.key" ] && echo yes || echo no)"
  check_has "and its archive line is printed" "sudo tar --numeric-owner -C \"\$HOME\" --null -T move/staging/not-mine.list -cpf - > move/staging/not-mine.tar" "$output"
fi

archive() {
  local line
  while IFS= read -r line; do
    (cd "$repo" && as_old env SUDO_LOG=/dev/null bash -c "$line")
  done < <(grep -E '^ +\( umask 077; sudo tar ' <<< "$1" | sed 's/^ *//' | LC_ALL=C sort -u)
}

unpack() {
  [ ! -f "$copy/move/staging/not-mine.tar" ] || tar --numeric-owner -C "$new/home" -xpf "$copy/move/staging/not-mine.tar"
  [ ! -f "$copy/move/staging/system.tar" ] || tar --numeric-owner -C "$new/root" -xpf "$copy/move/staging/system.tar"
  rm -f "$copy/move/staging/not-mine.tar" "$copy/move/staging/system.tar"
}

output_start=$(typed "" start)
check "start refuses while root's own files haven't gone over" "1||" "$?|$(cat "$new/facts/running")|$(where started)"
check_has "and says why" "Root's own files" "$output_start"
archive "$output"
check "an archive is readable by you alone" "600" "$(stat -c %a "$repo/move/staging/system.tar")"
output=$(typed "" copy)
check "the copy that finds the archives sends them and deletes them here" "0|sent|" "$?|$(where handed)|$(ls "$repo/move/staging" | grep '\.tar$')"
check_has "and prints how to unpack them there" "sudo tar --numeric-owner -C $old/root -xpf move/staging/system.tar" "$output"
check "they wait on the new machine" "yes" "$([ -f "$copy/move/staging/system.tar" ] && echo yes || echo no)"
output=$(typed "" copy)
check "a later copy doesn't delete an archive that hasn't been unpacked" "yes" "$([ -f "$copy/move/staging/system.tar" ] && echo yes || echo no)"
output=$(typed "" start)
check "start refuses while an archive waits to be unpacked there" "1||" "$?|$(cat "$new/facts/running")|$(where started)"
check_has "and says so" "still waiting to be unpacked on the new machine" "$output"
unpack
check "unpacked, the backup's settings are in place and the list of stopped apps stayed behind" "same|no" "$(cmp -s "$old/root/etc/home-hub/backup.env" "$new/root/etc/home-hub/backup.env" && echo same)|$([ -e "$new/root/var/lib/home-hub/backup-stopped" ] && echo yes || echo no)"
[ "$strangers" = no ] || check "and the folder that wasn't yours arrived with its owner" "4242" "$(stat -c %u "$copy/caddy/data/root.key")"

output=$(typed "" copy --media)
check "copy --media brings the media" "film" "$(cat "$new/home/media/library/film.mkv" 2> /dev/null)"

sed -i 's/^JARVIS_SOUND_CARD=.*/JARVIS_SOUND_CARD=new-card/' "$copy/jarvis/.env"
printf 'EARS_SOUND_CARD=new-card\n' >> "$copy/ears/.env"
output=$(plain compare)
check_has "a sound card setting changed on the new machine is reported as kept, not as a difference" "jarvis/.env: 2 lines here, 2 there: changed on the new machine for that machine, and kept as it is there" "$output"
check_lacks "and it isn't called a difference" "jarvis/.env: 2 lines here, 2 there, and they differ" "$output"
output=$(typed "" copy)
check "a copy keeps what was changed there for that machine" "0|JARVIS_SOUND_CARD=new-card|EARS_SOUND_CARD=new-card" "$?|$(grep SOUND "$copy/jarvis/.env")|$(grep SOUND "$copy/ears/.env")"
check_has "and says which files it kept" "jarvis/.env was changed on the new machine since the last copy, so it is kept as it is there" "$output"
check_lacks "the kept setting's value is never printed" "new-card" "$output"
printf 'JARVIS_EXTRA=1\n' >> "$repo/jarvis/.env"
output=$(plain compare)
check_has "changed here as well, it is a difference again" "jarvis/.env: 3 lines here, 2 there, and they differ" "$output"
output=$(typed "" copy)
check "changed on both, the new machine's is still kept and the copy says to make the change there by hand" "0|JARVIS_SOUND_CARD=new-card|0" "$?|$(grep SOUND "$copy/jarvis/.env")|$(grep -c EXTRA "$copy/jarvis/.env")"
check_has "in those words" "jarvis/.env was changed on the new machine AND here since the last copy" "$output"
sed -i '$d' "$repo/jarvis/.env"
typed "" copy > /dev/null
printf 'MORNING=on1CANVAS=on\n' >> "$repo/api/.env"
typed "" copy > /dev/null
output=$(typed "" start)
check "a bad settings line stops the start" "1|" "$?|$(cat "$new/facts/running")"
check_has "and says nothing was started" "nothing was started" "$output"
sed -i '$d' "$repo/api/.env"
typed "" copy > /dev/null
: > "$work/calls-docker"
for round in first second; do
  output=$(typed "" start)
  check "the $round start brings the hub up on the new machine" "0|adguard api caddy jellyfin|yes" "$?|$(paste -sd' ' "$new/facts/running")|$(where started)"
done
check_has "Jarvis isn't started, and it says to leave him and ears off until the switch" "don't start any of them there until step 8 of the switch" "$output"
check "the trial's start carries TRIAL=on, every time" "new TRIAL=on" "$(LC_ALL=C sort -u "$work/calls-trial")"
check_has "in the command the new machine is given, and nowhere in a settings file" "TRIAL=on docker compose up -d --build --wait --scale kuma=0 --scale qbittorrent=0 --scale sonarr=0 --scale radarr=0 --scale seerr=0 && docker compose pull --quiet kuma qbittorrent sonarr radarr seerr" "$(cat "$work/calls-ssh")"
check "no settings file on either machine was given it" "" "$(grep -rl --include='.env*' TRIAL "$repo" "$copy" 2> /dev/null)"
check_has "it names what is turned off" "the printer and its camera and plug, the door, the lights and scenes, the sensors, the wake-up light, reminders and timers, the watchers and the deal watcher, phone pings, Spotify, the TVs, the chores and Jarvis's part" "$output"
check_has "and what is left out because it pings or downloads by itself" "kuma qbittorrent sonarr radarr seerr. Their images are fetched" "$output"
check_has "and the done-when is said" "Done when, on the new machine" "$output"
check "the old server's containers were never touched by it" "" "$(grep '^old docker compose \(up\|stop\)' "$work/calls-docker")"
check "ears and Jarvis were started nowhere" "" "$(grep -e 'ears.sh' -e 'home-hub-jarvis' "$work/calls-ssh" | grep -v -e declare -e 'systemctl is-active --quiet')"
touch "$new/facts/up-fails"
: > "$new/facts/running"
sed -i 's/^started=.*/started=/' "$repo/move/state"
output=$(typed "" start)
check "a start that fails says so and is recorded as part done" "1|part" "$?|$(where started)"
rm "$new/facts/up-fails"
check_has "status says the start didn't finish" "start    didn't finish" "$(plain status)"
printf 'adguard\napi\n' > "$new/facts/running"
output=$(typed "" switch)
check_has "a start that didn't finish isn't enough for the switch" "The hub has never been started on the new machine" "$output"
output=$(typed "done\n" back)
check "the way back stops what a failed start left running" "0||" "$?|$(cat "$new/facts/running")|$(where started)"
printf '{"live":true,"printer":{"state":"printing","word":"Printing"},"camera":{"state":"live"}}\n' > "$old/facts/printer"
output=$(typed "" start)
check "a print running on the old hub doesn't stop a trial, which never touches the printer" "0|yes" "$?|$(where started)"
output=$(typed "" switch)
check "but it does stop the switch, whose first step stops the hub that watches it" "1|0" "$?|$(where switch)"
check_has "and says why" "A print is running" "$output"
printf '{"live":true,"printer":{"state":"idle","word":"Idle"},"camera":{"state":"live"}}\n' > "$old/facts/printer"
rm "$new/root/dev/dri/renderD128"
output=$(plain check)
check_has "a machine with no graphics device is only told Jellyfin is left out" "note    There is no renderD128 graphics device" "$output"
output=$(typed "" start)
check "a machine with no graphics device still starts, without Jellyfin" "0|adguard api caddy|yes|out" "$?|$(paste -sd' ' "$new/facts/running")|$(where started)|$(where jellyfin)"
check_has "and says Jellyfin was left out" "Jellyfin is left out and everything else is started" "$output"
check_has "start says two servers never act at once" "Two servers never act at once, so the trial has everything that acts turned off" "$output"
printf '{"checks":[{"name":"Disk","state":"ok","detail":"fine","next":null},{"name":"Jellyfin","state":"problem","detail":"no answer","next":"x"}]}\n' > "$new/facts/doctor"
output=$(plain compare)
check "and the compare doesn't count Jellyfin against it" "0|ok" "$?|$(where compared)"
check_has "it shows Jellyfin as left out" "left out (no graphics device there)" "$output"
cp "$old/facts/doctor" "$new/facts/doctor"
fact new tcp "22 53 80 443 8096"
fact new udp "53"
fact new disk-kb 10
output=$(plain check)
check "a check after the start passes, with the trial hub's own ports and the used disk only noted" "0|ok" "$?|$(where checked)"
check_has "the ports are a note" "note    The hub's ports are in use there, by the trial hub" "$output"
fact new tcp "22"
rm "$new/facts/udp"
fact new disk-kb 900000000
touch "$new/root/dev/dri/renderD128"
output=$(typed "" start)
check "with the graphics device back, Jellyfin starts with the rest" "0|adguard api caddy jellyfin|" "$?|$(paste -sd' ' "$new/facts/running")|$(where jellyfin)"

for round in first second; do
  output=$(plain compare)
  check "the $round compare of two matching machines passes" "0|ok" "$?|$(where compared)"
done
check_has "each container is shown for both" "api            running healthy        running healthy" "$output"
printf 'adguard\napi\ncaddy\njellyfin\nkuma\nqbittorrent\n' > "$old/facts/running"
printf '{"checks":[{"name":"Disk","state":"ok","detail":"fine","next":null},{"name":"qBittorrent","state":"problem","detail":"no answer","next":"x"}]}\n' > "$new/facts/doctor"
output=$(plain compare)
check "what the trial leaves out on purpose isn't counted against it" "0|ok" "$?|$(where compared)"
check_has "and shows as that" "kuma           running healthy        left out of the trial on purpose" "$output"
check_has "the compare says it is a trial" "The hub there is running as a trial" "$output"
printf 'adguard\napi\ncaddy\njellyfin\n' > "$old/facts/running"
cp "$old/facts/doctor" "$new/facts/doctor"
rm "$new/facts/trial"
output=$(plain compare)
check "a hub there that isn't a trial fails the compare" "1|differs" "$?|$(where compared)"
check_has "because both may be acting" "NOT running as a trial" "$output"
touch "$new/facts/trial"
touch "$new/facts/jarvis-running"
printf 'home-hub-digest@me.timer\n' > "$new/facts/active"
printf 'adguard\napi\ncaddy\njellyfin\nears\n' > "$new/facts/running"
output=$(plain compare)
check "so does Jarvis, ears or a unit running there before step 8" "1|differs" "$?|$(where compared)"
check_has "each by name" "Running on the new machine before its time: Jarvis ears home-hub-digest@me.timer." "$output"
rm "$new/facts/jarvis-running" "$new/facts/active"
printf 'adguard\napi\ncaddy\n' > "$new/facts/running"
output=$(plain compare)
check "a container running here and not there fails the compare when it wasn't left out on purpose" "1" "$?"
printf 'adguard\napi\ncaddy\njellyfin\n' > "$new/facts/running"
check_has "the hub's own check is read on both" "There: 1 ok" "$output"
check_has "the suites' own commands from README are printed" "git ls-files -z ears | tar the ears suite" "$output"
rm "$copy/api/data/lists.json"
printf 'changed\n' > "$copy/jarvis/data/log.jsonl"
output=$(plain compare)
check "a compare that finds a missing file fails" "1|differs" "$?|$(where compared)"
check_has "and names it" "Missing there:
    api/data/lists.json" "$output"
check_has "and names a file that differs" "Different:
    jarvis/data/log.jsonl" "$output"
printf 'EXTRA=1\n' >> "$copy/api/.env"
output=$(plain compare)
check_has "a settings file that differs is named with its line counts only" "api/.env: 2 lines here, 3 there, and they differ" "$output"
touch "$new/facts/unhealthy"
output=$(plain compare)
check_has "an unhealthy container there shows" "running unhealthy" "$output"
rm "$new/facts/unhealthy"
printf '{"checks":[{"name":"Disk","state":"problem","detail":"full","next":"x"}]}\n' > "$new/facts/doctor"
typed "" copy > /dev/null
output=$(plain compare)
check "a problem in the new hub's own check fails the compare" "1" "$?"
check_has "and names the check" "There: 0 ok; problem Disk" "$output"
cp "$old/facts/doctor" "$new/facts/doctor"
output=$(plain compare)
check "after another copy the two match again" "0|ok" "$?|$(where compared)"

: > "$work/calls-docker"
: > "$work/calls-tailscale"
: > "$work/calls-systemctl"
: > "$work/sudo-by-the-script"
output=$(typed "done\n" switch)
check "the switch won't pass step 1 while the old hub is running" "1|0" "$?|$(where switch)"
check_has "it says what is still running" "Not yet: something is still running here (adguard api caddy jellyfin)" "$output"
check_has "step 1 stops the old hub first, with the units that were on" "sudo systemctl disable --now home-hub-digest@me.timer home-hub-jarvis@me.service" "$output"
: > "$old/facts/running"
touch "$old/facts/jarvis-running"
output=$(typed "done\n" switch)
check_has "nor while Jarvis is" "Jarvis)" "$output"
rm "$old/facts/jarvis-running"
printf 'home-hub-backup.timer\n' >> "$repo/move/enabled.list"
printf 'home-hub-backup.timer\n' > "$old/facts/enabled"
output=$(typed "done\n" switch)
check "nor while this machine would still make its own backups" "0" "$(where switch)"
check_has "it says to turn the backup timer off here" "sudo systemctl disable --now home-hub-backup.timer" "$output"
check_has "and names what is still on" "still on here: home-hub-backup.timer" "$output"
check_has "going back turns it on again" "sudo systemctl enable --now home-hub-backup.timer" "$(typed "stop\n" back)"
printf 'home-hub-digest@me.timer\n' > "$old/facts/enabled"
output=$(typed "done\n" switch)
check_has "nor while a unit would start something again" "still on here: home-hub-digest@me.timer" "$output"
: > "$old/facts/enabled"
touch "$old/facts/docker-broken"
output=$(typed "done\n" switch)
check "nor when Docker can't say what is running" "0" "$(where switch)"
rm "$old/facts/docker-broken"
output=$(plain status)
check_has "with step 1 left half done, status says nothing is running here and points at the way back" "nothing is running on this machine: bash host/move.sh back" "$output"
output=$(typed "stop\n" back)
check "the way back from a half-done step 1 can be left" "1|0" "$?|$(where switch)"
check_has "it says how to start the hub here again" "Back 7. On this machine" "$output"
check_has "with the command" "docker compose up -d --wait" "$output"
check_has "and the units step 1 turned off" "sudo systemctl enable --now home-hub-digest@me.timer home-hub-jarvis@me.service" "$output"
check_lacks "it never says there is nothing to undo while the hub is stopped" "nothing here needs undoing" "$output"
output=$(typed "done\nstop\n" back)
check_has "it isn't done until the hub runs here" "Not yet: the hub isn't running here" "$output"
printf 'adguard\napi\ncaddy\njellyfin\n' > "$old/facts/running-next"
output=$(typed "done\nstop\n" back)
check "with the hub running here again it is, and the trial hub can be left running" "0|adguard api caddy jellyfin" "$?|$(paste -sd' ' "$new/facts/running")"
check_has "it says this machine is the server again" "this machine is the server again" "$output"
: > "$old/facts/running"
output=$(typed "done\ndone\n" switch)
check "with the old hub stopped step 1 is recorded, and step 2 waits for the new one to stop" "1|1" "$?|$(where switch)"
check_has "it says so" "containers are still running on the new server" "$output"
output=$(plain status)
check_has "status says how far the switch has got" "step 1 of 9 is done" "$output"
output=$(typed "" copy)
check_has "a plain copy is refused once the switch has started" "its own step makes the last copy" "$output"
output=$(typed "" start)
check_has "and so is a start" "Carry on with: bash host/move.sh switch" "$output"
: > "$new/facts/running"
printf '{"a":2}\n' > "$repo/api/data/lists.json"
output=$(typed "done\ndone\n" switch)
check "step 3 won't copy until the archives are made" "2" "$(where switch)"
check_has "it names the one that's missing" ".tar isn't there" "$output"
archive "$output"
mv "$repo/move/staging/system.tar" "$work/system.tar"
output=$(typed "done\n" switch)
check "nor with only one of the two made" "2" "$(where switch)"
check_has "it names that one" "move/staging/system.tar isn't there" "$output"
mv "$work/system.tar" "$repo/move/staging/system.tar"
output=$(typed "done\ndone\n" switch)
check "with them made, the script makes the last copy itself and step 4 waits for the unpacking" "3|{\"a\":2}" "$(where switch)|$(cat "$copy/api/data/lists.json")"
check "the last copy keeps the sound card settings changed on the new machine" "JARVIS_SOUND_CARD=new-card|EARS_SOUND_CARD=new-card" "$(grep SOUND "$copy/jarvis/.env")|$(grep SOUND "$copy/ears/.env")"
check_has "it says an archive is waiting" "an archive is still waiting to be unpacked" "$output"
unpack
printf 'late\n' > "$copy/jarvis/data/log.jsonl"
output=$(typed "done\n" switch)
check "step 4 won't pass while a data file differs" "3" "$(where switch)"
check_has "and says the sides aren't the same" "the two sides aren't the same" "$output"
cp "$repo/jarvis/data/log.jsonl" "$copy/jarvis/data/log.jsonl"
output=$(typed "done\ndone\n" switch)
check "with both the same step 4 is recorded, and step 5 waits for the old machine to move away" "4" "$(where switch)"
check_has "step 5 names the address and name to give up" "so the new server can take 192.0.2.10 and hub" "$output"
check_has "and never tells you to turn Tailscale's DNS off" "hostnamectl set-hostname lab" "$output"
check_has "it isn't done while the old machine keeps its name and address" "still has the old name or the old address" "$output"
fact old hostname lab
output=$(typed "done\n" switch)
check "a new name alone isn't enough" "4" "$(where switch)"
fact old addresses 192.0.2.30
output=$(typed "done\ndone\n" switch)
check "moved away, step 5 is recorded and step 6 waits for the Tailscale address" "5" "$(where switch)"
check_has "step 6 warns about Tailscale's DNS" "Never run tailscale set --accept-dns=false on either machine" "$output"
check_has "and isn't done until the new machine has the address" "Tailscale address isn't the old one" "$output"
fact old tail-address 100.64.0.9
fact new tail-address 100.64.0.1
output=$(typed "done\ndone\n" switch)
check "handed over, step 6 is recorded and step 7 waits for the new machine to take the address" "6|$first" "$(where switch)|$(where new)"
check_has "step 7 says to forget the old key" "ssh-keygen -R 192.0.2.10" "$output"
fact new answers-at "$taken"
fact new addresses 192.0.2.10
output=$(typed "done\n" switch)
check "the address alone isn't enough: the name must answer from the new machine" "6" "$(where switch)"
fact new hostname hub
fact old addresses "192.0.2.30
192.0.2.10"
output=$(typed "done\n" switch)
check "nor while the old machine has the address again" "6" "$(where switch)"
fact old addresses 192.0.2.30
output=$(typed "done\ndone\n" switch)
check "taken, step 7 is recorded with where the new server now answers, and step 8 waits for the hub" "7|$taken" "$(where switch)|$(where new)"
check_has "it says the hub doesn't answer yet" "the hub doesn't answer on the new server" "$output"
printf 'adguard\napi\ncaddy\n' > "$new/facts/running"
printf 'api\n' > "$old/facts/running"
output=$(typed "done\n" switch)
check "step 8 won't pass with the old hub running too" "7" "$(where switch)"
check_has "it says two hubs must never run at once" "Two hubs must never run at once" "$output"
: > "$old/facts/running"
printf '192.0.2.30\n' > "$work/hub-home"
output=$(typed "done\n" switch)
check "nor while hub.home still leads to the old machine" "7" "$(where switch)"
printf '192.0.2.10\n' > "$work/hub-home"
output=$(typed "done\n" switch)
check "nor while the hub there still runs as a trial" "7" "$(where switch)"
check_has "it says so" "still running as a trial" "$output"
check_has "step 8 starts it the ordinary way" "bash host/settings-check.sh && docker compose up -d --wait
" "$output"
check_lacks "with no TRIAL on the command" "TRIAL=on" "$output"
rm "$new/facts/trial"
output=$(typed "done\ndone\n" switch)
check "with the hub answering there, step 8 is recorded and step 9 waits for the backups" "8" "$(where switch)"
check_has "step 9 turns on the timer that's already there" "sudo systemctl enable --now home-hub-backup.timer" "$output"
check_has "and points at the restore doc" "docs/restore.md" "$output"
check_has "it says what a backup holds and that restic encrypts it" "restic encrypts all of it (file names too) before it is written" "$output"
check_has "who can read one" "Only root on the server can read that file, and anyone who has the password and the place can read everything" "$output"
check_has "and where they go" "on a drive that stays in the house, or a place outside it, which only ever sees the encrypted files" "$output"
check_has "it isn't done until the timer is on and a backup has finished" "the timer isn't on there, or no backup has finished" "$output"
check "the old laptop's own backup times never reach the new server" "" "$(ls "$new/root/var/lib/home-hub" | grep backup)"
check "the time the new server took over is kept, by its own clock" "yes" "$([[ "$(where live)" =~ ^20[0-9-]+T[0-9:]+Z$ ]] && echo yes || echo no)"
output=$(typed "a backup exists\n" wipe)
check_has "what to delete here isn't printed before the switch is finished" "The switch isn't finished" "$output"
printf 'home-hub-backup.timer\n' > "$new/facts/enabled"
output=$(typed "done\n" switch)
check "the timer alone isn't enough" "8" "$(where switch)"
for early in "2026-12-01T03:30:00Z" "$(where live)" "tomorrow"; do
  printf '%s\n' "$early" > "$new/root/var/lib/home-hub/backup-last-success"
  output=$(typed "done\n" switch)
  check "nor is a backup from before the new server took over ($early)" "8" "$(where switch)"
done
backed=$(date -u -d '+1 hour' +%Y-%m-%dT%H:%M:%SZ)
printf '%s\n' "$backed" > "$new/root/var/lib/home-hub/backup-last-success"
output=$(typed "done\n" switch)
check "with a backup done, the switch is finished" "0|10" "$?|$(where switch)"
check_has "it points at the lab plan for the old laptop" "docs/plans/lab-plan.md" "$output"
check_has "and says the way back" "bash host/move.sh back" "$output"
output=$(typed "" switch)
check "run again, the switch says it's done and asks nothing" "0" "$?"
check_has "in those words" "The switch is done" "$output"
output=$(plain status)
check_has "status agrees" "switch   done: the new server is the server" "$output"
output=$(plain compare)
check "a compare after the switch looks at nothing and leaves the last one as it was" "1|ok" "$?|$(where compared)"
check_has "it says why" "compare is only for the trial" "$output"
check "through the whole switch the script stopped and started nothing itself" "" "$(grep -e 'compose stop' -e 'compose up' "$work/calls-docker")"
check "it only ever read Tailscale" "ip -4" "$(sed 's/^[a-z]* tailscale //' "$work/calls-tailscale" | LC_ALL=C sort -u | paste -sd'|' -)"
check "it only ever read systemd" "is-active|is-enabled" "$(awk '{ print $3 }' "$work/calls-systemctl" | LC_ALL=C sort -u | paste -sd'|' -)"
check "it only ever read the addresses" "-4 -o addr show scope global|-4 route get 1.1.1.1" "$(sed 's/^[a-z]* ip //' "$work/calls-ip" | LC_ALL=C sort -u | paste -sd'|' -)"
check "and it ran nothing with sudo" "" "$(cat "$work/sudo-by-the-script")"

mkdir -p "$old/home/.ssh"
printf 'key %s\n' "$secret" > "$old/home/.ssh/id_ed25519"
printf 'new me\n' > "$old/home/.ssh/authorized_keys"
printf 'made up\n' > "$repo/lab-made-up.env"
mkdir -p "$repo/expiry"
printf 'readme\n' > "$repo/expiry/README.md"
printf 'lab-made-up.env\nexpiry/README.md\n' > "$old/facts/tracked"
before_old=$(listing "$old/home")
sed -i 's/^compared=.*/compared=differs/' "$repo/move/state"
output=$(typed "a backup exists\n" wipe)
check_has "nor when no compare passed" "No compare has passed" "$output"
sed -i 's/^compared=.*/compared=ok/' "$repo/move/state"
printf 'api\n' > "$old/facts/running"
output=$(typed "a backup exists\n" wipe)
check_has "nor while something runs here" "Something is running here" "$output"
: > "$old/facts/running"
mv "$new/root/var/lib/home-hub/backup-last-success" "$work/last-success"
output=$(typed "a backup exists\n" wipe)
check_has "nor with no backup finished on the new server" "The backups aren't running on the new server" "$output"
mv "$work/last-success" "$new/root/var/lib/home-hub/backup-last-success"
output=$(plain wipe)
check_has "nor without a terminal" "only runs from your own terminal" "$output"
for words in "done" "yes" "a backup"; do
  output=$(typed "$words\n" wipe)
  check "nor for any words but the ones asked for ($words)" "1|" "$?|$(where wipe)"
  check_lacks "nothing is printed to run" "rm -rf" "$output"
done
check_has "it says when the last good backup finished" "finished at $backed" "$output"
check_has "and that back can't undo this" "bash host/move.sh back can't make this laptop the server again" "$output"
wiping=$(typed "a backup exists\n" wipe)
check "with the words typed, the commands are printed" "0|shown" "$?|$(where wipe)"
check "and nothing at all was deleted or changed by the script" "$before_old" "$(listing "$old/home")"
check_has "the containers go first" "docker compose down --remove-orphans --volumes --rmi local" "$wiping"
check_has "every settings file is in the command" " rm -f .env api/.env api/.env.switch.1 ears/.env jarvis/.env
" "$wiping"
check_has "so are the sign-ins, the voiceprints, the trail and all the data, bar a folder with only the repo's own file in it" " sudo rm -rf api/data jarvis/data spotify ears/voice ears/switch adguard/conf caddy/data jellyfin/config jellyfin/cache app-copies move/staging
" "$wiping"
check_has "the notes, Claude Code's files and this machine's keys" "cd ~ && rm -rf hub-memory .claude .claude.json .ssh/id_ed25519 && cd" "$wiping"
check_has "and what the backup kept outside" "sudo rm -rf $old/root/etc/home-hub $old/root/var/lib/home-hub /root/.cache/restic" "$wiping"
check_has "the tokens to change are listed by name only" "     api/.env: API_TOKEN
" "$wiping"
check_has "from every settings file" "     jarvis/.env: JARVIS_KEY
" "$wiping"
check_lacks "never a setting that isn't a secret" "JARVIS_SOUND_CARD" "$wiping"
check_has "with what no settings file holds" "Spotify and Google: disconnect the hub on their own pages" "$wiping"
check_has "this machine's own name and address are above the list" "This old laptop: lab, at 192.0.2.30
" "$wiping"
check_has "beside the new server's" "The new server:  hub, at 192.0.2.10
" "$wiping"
check_has "its keys go after everything that still needs the new server's word" "5. The brain's notes" "$wiping"
to_run=$(sed -n '/^This script deletes nothing/,/^Done when/p' <<< "$wiping" | grep '^     ')
check "eight lines are printed to run, and each one looks for this laptop's own notes first" "8|8" "$(wc -l <<< "$to_run")|$(grep -c '^     \[ -f ~/docker/move/state \] && \[ ! -e ~/docker/move/new-side \] && cd ~/docker && ' <<< "$to_run")"
mkdir -p "$new/home/elsewhere"
before=$(listing "$new/home")
before_root=$(listing "$new/root")
: > "$work/sudo-there"
calls=$(wc -l < "$work/calls-docker")
while IFS= read -r line; do
  as_new env SUDO_LOG="$work/sudo-there" bash -c "$line"
  as_new env SUDO_LOG="$work/sudo-there" bash -c "cd ~/elsewhere && $line"
done <<< "$to_run"
check "pasted on the new server by mistake, not one of them does anything" "$before|$before_root||$calls" "$(listing "$new/home")|$(listing "$new/root")|$(cat "$work/sudo-there")|$(wc -l < "$work/calls-docker")"
printf 'switch=10\n' > "$copy/move/state"
while IFS= read -r line; do as_new env SUDO_LOG="$work/sudo-there" bash -c "$line"; done <<< "$to_run"
rm "$copy/move/state"
check "nor even with the old laptop's notes copied there" "$before|" "$(listing "$new/home")|$(cat "$work/sudo-there")"
mv "$new/root/var/lib/home-hub/backup-last-success" "$work/last-success"
output=$(typed "" wipe)
check "shown once, the list still isn't printed again without a backup on the new server" "1" "$?"
check_lacks "not a line of it" "rm -rf" "$output"
mv "$work/last-success" "$new/root/var/lib/home-hub/backup-last-success"
printf 'adguard\n' > "$new/facts/running"
output=$(typed "" wipe)
check_has "nor while the hub doesn't answer there" "The hub doesn't answer as the server" "$output"
check_lacks "not a line of it either" "rm -rf" "$output"
printf 'adguard\napi\ncaddy\n' > "$new/facts/running"
check_has "status says it is next" "bash host/move.sh wipe says what to delete here" "$(plain status)"
mv "$repo/spotify" "$work/spotify-kept"
output=$(typed "done\n" back)
check "once anything on the list is gone, back refuses" "1|0|10" "$?|$(where back)|$(where switch)"
check_has "and says the way back is a restore" "it can't be the server again and nothing was done" "$output"
check_has "status says so too" "The way back from here: a restore from a backup" "$(plain status)"
mv "$work/spotify-kept" "$repo/spotify"
rm "$old/facts/tracked" "$repo/lab-made-up.env" "$repo/expiry/README.md" "$old/home/.ssh/id_ed25519"
sed -i '/id_ed25519$/d' "$repo/move/wipe.list"

printf 'made on the new server\n' > "$copy/api/data/after.json"
printf 'new note\n' > "$new/home/hub-memory/new.md"
printf 'held at the new one\n' > "$copy/docker-compose.override.yaml"
output=$(typed "done\n" back)
check "the way back starts by turning the new server's backups off" "1|0" "$?|$(where back)"
check_has "with its command" "sudo systemctl disable --now home-hub-backup.timer" "$output"
: > "$new/facts/enabled"
output=$(typed "done\ndone\n" back)
check "then waits for the new hub to stop" "1" "$(where back)"
output=$(typed "" switch)
check_has "the switch can't be carried on while the way back is part done" "The way back is part done" "$output"
: > "$new/facts/running"
touch "$new/facts/jarvis-running"
output=$(typed "done\n" back)
check "and for Jarvis there to stop" "1" "$(where back)"
check_has "by name" "still running on the new server: Jarvis." "$output"
rm "$new/facts/jarvis-running"
typed "done\n" back > /dev/null
check "with everything there stopped, Back 2 is done" "2" "$(where back)"
touch "$new/facts/drops-on-folders"
output=$(typed "done\n" back)
check "a connection lost while asking which folders are there isn't a finished copy back" "2" "$(where back)"
check_has "it says so" "couldn't be asked which folders it has" "$output"
rm "$new/facts/drops-on-folders"
output=$(typed "done\n" back)
check_has "a folder that isn't there is named" "beszel/data isn't on the new server" "$output"
check "with it stopped, what changed there is brought back, and it waits for the address" "3|made on the new server|new note" "$(where back)|$(cat "$repo/api/data/after.json" 2> /dev/null)|$(cat "$old/home/hub-memory/new.md" 2> /dev/null)"
check "with it comes which version each ready-made app's data belongs to, so an older one isn't started on it here" "held at the new one" "$(cat "$repo/docker-compose.override.yaml" 2> /dev/null)"
[ "$strangers" = no ] || check "what isn't yours here is left as it was" "4242|cert $secret" "$(stat -c %u "$repo/caddy/data/root.key")|$(cat "$repo/caddy/data/root.key")"
fact new answers-at "$first"
fact new addresses 192.0.2.20
fact new hostname fresh
output=$(typed "done\ndone\n" back)
check "the new machine gives the address back, and it waits for the Tailscale address" "4|$first" "$(where back)|$(where new)"
fact new tail-address 100.64.0.2
fact old tail-address 100.64.0.1
output=$(typed "done\ndone\n" back)
check "then for this machine to take its address and name back" "5" "$(where back)"
check_has "it says so" "doesn't have its old name and address back" "$output"
fact old hostname hub
fact old addresses 192.0.2.10
output=$(typed "done\ndone\n" back)
check "then for the hub to start here" "6" "$(where back)"
printf 'adguard\napi\ncaddy\n' > "$new/facts/running"
printf 'adguard\napi\ncaddy\n' > "$old/facts/running"
output=$(typed "done\n" back)
check "which doesn't count while the new one is running too" "6" "$(where back)"
: > "$new/facts/running"
output=$(typed "done\n" back)
check "with only this one running, this machine is the server again" "0|0|0|$first" "$?|$(where switch)|$(where back)|$(where new)"
check "and the list of what to delete is forgotten with it, and when the new one took over" "||no" "$(where live)|$(where wipe)|$([ -e "$repo/move/wipe.list" ] && echo yes || echo no)"
check_has "in those words" "This machine is the server again" "$output"
output=$(typed "" back)
check "run again, the way back has nothing to undo" "0" "$?"
check_has "and says so" "nothing to undo" "$output"
output=$(plain status)
check_has "status says the switch hasn't started" "switch   not started" "$output"

archive "$(typed "" copy)"
typed "" copy > /dev/null
unpack
typed "" start > /dev/null
check "after the way back, root's files go over again before the trial hub starts" "yes" "$(where started)"
output=$(typed "done\n" back)
check "before the switch, the way back only stops the trial hub on the new machine" "0||" "$?|$(cat "$new/facts/running")|$(where started)"
check "and leaves this server running" "adguard api caddy" "$(paste -sd' ' "$old/facts/running")"
typed "" start > /dev/null
: > "$old/facts/running"
: > "$new/facts/running"
fact new tail-address 100.64.0.7
typed "done\ndone\n" switch > /dev/null
archive "$(typed "done\n" switch)"
typed "done\n" switch > /dev/null
unpack
fact old hostname lab
fact old addresses 192.0.2.30
output=$(typed "done\ndone\nb\n" switch)
check "the other way round Tailscale (typing b) is taken on your word and said plainly" "6" "$(where switch)"
check_has "in those words" "This script can't see either" "$output"
fact old hostname hub
fact old addresses 192.0.2.10
fact old tail-address 100.64.0.1
printf 'adguard\napi\ncaddy\n' > "$old/facts/running"
output=$(typed "done\ndone\ndone\ndone\n" back)
check "a switch left part way is undone from where it got to" "0|0" "$?|$(where switch)"
check_lacks "without the steps it never reached" "Back 1." "$output"
check_lacks "nor the copy back, since the new hub never started" "Back 3." "$output"
check_has "with the step that may have been left half done (7, the new machine taking the address)" "Back 4." "$output"
check_has "and this machine's address" "Back 6." "$output"

sed -i 's/^switch=.*/switch=10/; s/^compared=.*/compared=ok/; s/^wipe=.*/wipe=shown/' "$repo/move/state"
: > "$old/facts/running"
printf 'adguard\napi\ncaddy\n' > "$new/facts/running"
printf 'home-hub-backup.timer\n' > "$new/facts/enabled"
rm -f "$new/facts/trial"
fact old addresses 192.0.2.30
printf '2026-12-01T03:30:00Z\n' > "$new/root/var/lib/home-hub/backup-last-success"
output=$(typed "" wipe)
check "with no note of when the new server took over, it counts from now and an older backup isn't enough" "1|yes" "$?|$([ -n "$(where live)" ] && echo yes || echo no)"
printf '%s\n' "$backed" > "$new/root/var/lib/home-hub/backup-last-success"
output=$(typed "" wipe)
output=$(typed "" wipe)
while IFS= read -r line; do
  (cd "$repo" && as_old env SUDO_LOG=/dev/null bash -c "$line")
done < <(grep -E '^     \[ -f .* && (rm -f|sudo rm -rf|git checkout|cd ~ && rm -rf) ?' <<< "$output" | sed -e 's/^ *//' -e 's| /root/.cache/restic$||')
output=$(typed "" wipe)
check_has "once the printed commands are run, nothing of the house is left" "Nothing of the house that this script knows of is left" "$output"
check "not one file holds the planted secret" "" "$(grep -rl -F "$secret" "$old/home" "$old/root" 2> /dev/null)"
check "and the films, the way you sign in here and the kit itself are left" "film|new me|yes" "$(cat "$old/home/media/library/film.mkv")|$(cat "$old/home/.ssh/authorized_keys")|$([ -f "$repo/host/move.sh" ] && echo yes || echo no)"

check "the secret planted in the settings files, the tokens, the certificate and the backup's settings is in nothing the script printed" "0" "$(grep -c -F "$secret" "$all")"
check "nor in its own notes of where it got to" "" "$(grep -l -F "$secret" "$repo/move/state" "$repo/move/log" "$repo/move/check" "$repo/move/enabled.list" 2> /dev/null)"
check "nor in what it asked the new machine to run" "0" "$(grep -c -F "$secret" "$work/calls-ssh")"
check "its log holds times and fixed words only" "" "$(grep -vE '^[0-9TZ:-]+ (check|copy|start|compare|switch|back|wipe) [a-z0-9 -]+$' "$repo/move/log")"

real="$here/.."
check "README names every step" "9" "$(for step in status check plan copy start compare switch back wipe; do grep -q "bash host/move.sh $step" "$real/README.md" && echo "$step"; done | wc -l)"
check "the compose file hands TRIAL to the API and to nothing else, off unless the command says so" "      TRIAL: \${TRIAL:-off}|1" "$(sed -n '/^  api:$/,/^  mcp:$/p' "$real/docker-compose.yaml" | grep TRIAL)|$(grep -c TRIAL "$real/docker-compose.yaml")"
check "the API reads it, and puts the trial's wall on its requests before anything else" "1|1" "$(grep -c 'env.TRIAL === "on" ? trialConfig(config) : config' "$real/api/src/config.ts")|$(grep -A2 '^const config = readConfig(process.env);$' "$real/api/src/server.ts" | grep -c '^const onTrial = startTrial(config);$')"
check "git keeps the script's own notes out" "/move/" "$(grep -x '/move/' "$real/.gitignore")"
check "no address or name of a real server is in the script" "" "$(grep -nE '192\.168\.|10\.0\.0\.|@[0-9]' "$here/move.sh")"
check "the script never reads a settings file but through setting" "" "$(grep -nE "(grep|sed|awk|cut)[^|]*['\"]\^?[A-Z][A-Z0-9_]+=[^|]*\.env|\. [^ ]*\.env" "$here/move.sh" | grep -v '^[0-9]*: *say ')"
check "and never runs sudo, docker inspect, compose config or env itself" "" "$(grep -nE '(^|[;&|(] *)(sudo|env)( |$)|docker inspect|compose config' "$here/move.sh" | grep -vE '^[0-9]+: *(say|[a-z_]+ .*&& say|\[.*&& say) ')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
