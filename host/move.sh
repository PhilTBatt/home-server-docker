#!/bin/bash

cd "$(dirname "$0")/.." || exit 1
root=$PWD
sysroot=${HOME_HUB_MOVE_ROOT:-}
store="$root/move"
staging="$store/staging"
state_file="$store/state"
ssh_options=(-o BatchMode=yes -o ConnectTimeout=10)
ssh_words="ssh -o BatchMode=yes -o ConnectTimeout=10"
data=(api/data jarvis/data deals expiry spotify google projector piper/voices whisper/models ears/voice ears/switch adguard/conf adguard/work caddy/data caddy/config kuma/data beszel/data beszel/agent_data jellyfin/config media-stack/config homepage/config chores)
hub_ports_tcp=(53 80 443 6881 8090 8096)
hub_ports_udp=(53 6881)
margin_kb=$((20 * 1024 * 1024))
keys=(new first checked copied handed started compared switch back old_name old_address old_tail)
declare -A state=()
declare -A seen=()
dry_run=no
with_media=no
lab_plan="docs/plans/lab-plan.md"

usage() {
  cat >&2 << 'WORDS'
Usage: bash host/move.sh <step> [new server]
  status               where the move has got to, and what's next
  check <user@host>    look at the new machine over SSH (changes nothing)
  plan                 what to install or do by hand on the new machine
  copy [--dry-run] [--media] [user@host]   copy the hub, its data and settings over
  start                start the hub there, on the new machine's own address
  compare              containers, data and the hub's own health, side by side
  switch               the checklist that makes the new machine the server
  back                 the way back to the laptop being the server
The new server is remembered after the first step that names it.
WORDS
  exit 2
}

say() {
  printf '%s\n' "$*"
}

stop() {
  say "$*" >&2
  exit 1
}

plain() {
  LC_ALL=C tr -cd ' -~' | cut -c1-200
}

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

read_state() {
  local key value
  for key in "${keys[@]}"; do state[$key]=""; done
  state[switch]=0
  state[back]=0
  [ -f "$state_file" ] && [ ! -L "$state_file" ] || return 0
  while IFS='=' read -r key value; do
    [[ " ${keys[*]} " == *" $key "* ]] || continue
    [[ "$value" =~ ^[A-Za-z0-9_.@:-]{0,200}$ ]] || continue
    state[$key]=$value
  done < <(head -c 4096 "$state_file")
  [[ "${state[switch]}" =~ ^(10|[0-9])$ ]] || state[switch]=0
  [[ "${state[back]}" =~ ^[0-9]$ ]] || state[back]=0
}

save_state() {
  local key
  mkdir -p "$store" || stop "Couldn't make $store."
  (
    umask 077
    for key in "${keys[@]}"; do printf '%s=%s\n' "$key" "${state[$key]}"; done > "$state_file.new"
  ) && mv -f "$state_file.new" "$state_file" || stop "Couldn't save where the move has got to ($state_file)."
}

note() {
  mkdir -p "$store" && printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >> "$store/log"
}

hold() {
  mkdir -p "$store" || stop "Couldn't make $store."
  exec 8> "$store/.lock"
  flock -n 8 || stop "Another run of this script is going, so nothing was done."
}

only_me() {
  [ "$(id -u)" -ne 0 ] || stop "Run this as yourself, never as root or with sudo: nothing was done."
  [ ! -e "$sysroot/.dockerenv" ] || stop "This is inside a container, and the move only runs on the server itself: nothing was done."
  [ -z "${INVOCATION_ID:-}" ] || stop "This was started by a service or a timer, and only you run the move, from your own terminal: nothing was done."
  case "${TMUX:-}" in
    */jarvis,* | */jarvis) stop "This was started from Jarvis's own window, and only you run the move, from your own terminal: nothing was done." ;;
  esac
}

by_hand() {
  only_me
  { [ -t 0 ] && [ -t 1 ]; } || stop "This step changes things, so it only runs from your own terminal (over SSH, typed by you): nothing was done."
}

name_new() {
  local given=$1
  if [ -n "$given" ]; then
    [[ "$given" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}@[A-Za-z0-9][A-Za-z0-9.-]{0,200}$ ]] || stop "The new server is written user@address, such as you@its-address, with plain letters, digits, dots and dashes."
    if [ -n "${state[new]}" ] && [ "${state[new]}" != "$given" ] && [ "${state[switch]}" -gt 0 ]; then
      stop "The switch has started with another new server, so the name can't change now. Leave the name off, or go back first: bash host/move.sh back"
    fi
    if [ "${state[new]}" != "$given" ]; then
      state[new]=$given
      state[first]=$given
      state[checked]=""
      state[copied]=""
      state[handed]=""
      state[started]=""
      state[compared]=""
      rm -f "$store/check"
    fi
  fi
  [ -n "${state[new]}" ] || stop "Which machine is the new server? Name it once: bash host/move.sh check you@its-address"
  new=${state[new]}
}

placed() {
  case "$root" in
    "$HOME"/*) rel=${root#"$HOME"/} ;;
    *) stop "This repo isn't inside your home folder, so the same place can't be found on the new machine." ;;
  esac
  [[ "$rel" =~ ^[A-Za-z0-9_./-]+$ ]] || stop "This folder's path has something other than plain letters, digits, dots and dashes in it, so it can't be named safely on the new machine."
}

on_new() {
  ssh -n "${ssh_options[@]}" -- "$new" "$@"
}

feed_new() {
  ssh "${ssh_options[@]}" -- "$new" "$@"
}

reach() {
  on_new true 2> /dev/null && return 0
  say "Couldn't reach $new over SSH without being asked for anything. From this machine, run these two yourself, then this step again:"
  say "  ssh-copy-id $new"
  say "  ssh $new true"
  say "The first puts this machine's key there (it asks for that machine's password once); the second asks you to accept its key the first time."
  return 1
}

there() {
  on_new "cd \"\$HOME\"/$rel && $1"
}

feed_there() {
  feed_new "cd \"\$HOME\"/$rel && $1"
}

gb() {
  awk -v kb="${1:-0}" 'BEGIN { printf "%.1f GB", kb / 1048576 }'
}

media_folder() {
  local home
  home=$(setting HUB_HOME .env)
  [ -n "$home" ] || home=$HOME
  printf '%s/media' "$home"
}

size_kb() {
  du -sk "$@" 2> /dev/null | awk '{ total += $1 } END { print total + 0 }'
}

look_there() {
  feed_new 'bash -s' << 'THERE'
sysroot=${HOME_HUB_MOVE_ROOT:-}
show() { printf '%s=%s\n' "$1" "$2"; }
show arch "$(uname -m)"
show os "$(sed -n 's/^ID=//p' "$sysroot/etc/os-release" 2> /dev/null | tr -d '"')"
show version "$(sed -n 's/^VERSION_ID=//p' "$sysroot/etc/os-release" 2> /dev/null | tr -d '"')"
show uid "$(id -u)"
show home "${HOME#"${sysroot%/*}"}"
show disk_kb "$(df -Pk "$HOME" 2> /dev/null | awk 'NR == 2 { print $4 }')"
show mem_kb "$(awk '/^MemTotal:/ { print $2 }' "$sysroot/proc/meminfo" 2> /dev/null)"
if command -v docker > /dev/null 2>&1; then
  show docker yes
  docker compose version > /dev/null 2>&1 && show compose yes || show compose no
  docker ps -q > /dev/null 2>&1 && show docker_mine yes || show docker_mine no
  show containers "$(docker ps -q 2> /dev/null | wc -l)"
else
  show docker no
fi
if command -v tailscale > /dev/null 2>&1; then
  show tailscale yes
  show tailnet "$(tailscale status --json 2> /dev/null | sed -n 's/^ *"MagicDNSSuffix": *"\([^"]*\)".*$/\1/p' | head -n 1)"
else
  show tailscale no
fi
show clock "$(timedatectl show -p NTPSynchronized --value 2> /dev/null)"
show sound "$(ls "$sysroot/dev/snd/by-path" 2> /dev/null | paste -sd, -)"
[ -e "$sysroot/dev/dri/renderD128" ] && show render yes || show render no
show render_group "$(getent group render 2> /dev/null | cut -d: -f3)"
show tcp "$(ss -Hltn 2> /dev/null | awk '{ print $4 }' | sed 's/.*://' | sort -un | paste -sd, -)"
show udp "$(ss -Hlun 2> /dev/null | awk '{ print $4 }' | sed 's/.*://' | sort -un | paste -sd, -)"
for tool in rsync tmux git curl python3 restic flock; do
  command -v "$tool" > /dev/null 2>&1 && show "has_$tool" yes || show "has_$tool" no
done
show shell "${SHELL##*/}"
show reached yes
THERE
}

read_seen() {
  local key value
  seen=()
  while IFS='=' read -r key value; do
    [[ "$key" =~ ^[a-z_0-9]{1,30}$ ]] || continue
    seen[$key]=$(plain <<< "$value")
  done
}

todo=()
line() {
  local kind=$1 key=$2
  shift 2
  case "$kind" in
    ok) say "  ok      $*" ;;
    note) say "  note    $*" ;;
    todo)
      say "  TO DO   $*"
      todo+=("$key")
      ;;
  esac
}

taken() {
  local list=",$1," port found=()
  shift
  for port in "$@"; do
    [[ "$list" == *",$port,"* ]] && found+=("$port")
  done
  printf '%s' "${found[*]}"
}

check() {
  local need_kb media_kb used_kb mine tcp udp tool
  only_me
  name_new "${1:-}"
  placed
  save_state
  say "Looking at $new over SSH. Nothing is changed on either machine."
  reach || exit 1
  read_seen < <(look_there 2> /dev/null)
  [ "${seen[reached]:-}" = yes ] || stop "It answered over SSH but couldn't finish the look. Is bash there? Nothing was changed."
  need_kb=$(size_kb --exclude="$store" "$root" "$HOME/hub-memory" "$HOME/.claude" "$HOME/.claude.json")
  media_kb=$(size_kb "$(media_folder)")
  used_kb=$(awk '/^MemTotal:/ { total = $2 } /^MemAvailable:/ { free = $2 } END { print total - free }' "$sysroot/proc/meminfo" 2> /dev/null)
  mine=$(tailscale status --json 2> /dev/null | sed -n 's/^ *"MagicDNSSuffix": *"\([^"]*\)".*$/\1/p' | head -n 1)

  command -v rsync > /dev/null 2>&1 || line todo here_rsync "rsync isn't installed on this server: sudo apt install rsync"
  if [ "${seen[arch]:-}" = x86_64 ]; then line ok arch "The processor is x86-64."; else line todo arch "The processor is ${seen[arch]:-unknown}, and the hub's pinned images are for x86-64 only. This machine can't be the server."; fi
  if [ "${seen[os]:-}" = ubuntu ]; then line ok os "Ubuntu ${seen[version]:-}."; else line todo os "It runs ${seen[os]:-something unknown}, not Ubuntu. Install Ubuntu Server first."; fi
  if [ "${seen[os]:-}" = ubuntu ] && [ "${seen[version]:-}" != "$(sed -n 's/^VERSION_ID=//p' "$sysroot/etc/os-release" 2> /dev/null | tr -d '"')" ]; then line note version "This server runs another Ubuntu version than that one. Newer is fine; older hasn't been tried."; fi
  if [ "${seen[uid]:-}" = 1000 ]; then line ok uid "You are user 1000 there, which the containers expect."; else line todo uid "Your user there is number ${seen[uid]:-unknown}, and the containers write as user 1000. Make the first user with your name here."; fi
  [ "${seen[shell]:-bash}" = bash ] || line todo shell "Your login shell there is ${seen[shell]}, and the steps this script runs there are written for bash: chsh -s /bin/bash"
  if [ "${seen[home]:-}" = "${HOME#"${sysroot%/*}"}" ]; then line ok home "Your home folder has the same path, so the copied files land where the settings expect."; else line todo home "Your home folder there has another path than here. Make the user with the same name as here, so the paths match."; fi
  if [ "${seen[disk_kb]:-0}" -ge $((need_kb + margin_kb)) ] 2> /dev/null; then
    line ok disk "$(gb "${seen[disk_kb]}") free there; the hub's own files are $(gb "$need_kb") and the images want about $(gb "$margin_kb")."
  else
    line todo disk "Only $(gb "${seen[disk_kb]:-0}") free there, and the hub's own files are $(gb "$need_kb") with about $(gb "$margin_kb") for the images. It needs a bigger disk."
  fi
  if [ "$media_kb" -gt 0 ]; then
    if [ "${seen[disk_kb]:-0}" -ge $((need_kb + margin_kb + media_kb)) ] 2> /dev/null; then line ok media "The media folder ($(gb "$media_kb")) fits too: copy --media brings it."; else line note media "The media folder is $(gb "$media_kb") and doesn't fit beside the rest, so copy --media would fill the disk."; fi
  fi
  if [ "${seen[mem_kb]:-0}" -ge "${used_kb:-0}" ] 2> /dev/null && [ "${seen[mem_kb]:-0}" -gt 0 ] 2> /dev/null; then
    line ok memory "$(gb "${seen[mem_kb]}") of memory there; this server is using $(gb "$used_kb") now."
  else
    line todo memory "$(gb "${seen[mem_kb]:-0}") of memory there, and this server is using $(gb "${used_kb:-0}") now. It needs more."
  fi
  if [ "${seen[docker]:-}" != yes ]; then
    line todo docker "Docker isn't installed."
  elif [ "${seen[compose]:-}" != yes ]; then
    line todo compose "Docker is there, without its compose plugin."
  elif [ "${seen[docker_mine]:-}" != yes ]; then
    line todo docker_mine "Docker is there, and your user can't use it without sudo yet."
  else
    line ok docker "Docker and its compose plugin work for your user."
    [ "${seen[containers]:-0}" = 0 ] || line note containers "${seen[containers]} containers are already running there."
  fi
  if [ "${seen[tailscale]:-}" != yes ]; then
    line todo tailscale "Tailscale isn't installed."
  elif [ -z "${seen[tailnet]:-}" ]; then
    line todo tailnet "Tailscale is installed and not signed in."
  elif [ "${seen[tailnet]}" != "$mine" ]; then
    line todo tailnet "Tailscale is signed in to another tailnet than this server's."
  else
    line ok tailscale "Tailscale is signed in to the same tailnet as this server."
  fi
  if [ "${seen[clock]:-}" = yes ]; then line ok clock "Its clock is kept right from the network."; else line todo clock "Its clock isn't being kept right from the network."; fi
  tcp=$(taken "${seen[tcp]:-}" "${hub_ports_tcp[@]}")
  udp=$(taken "${seen[udp]:-}" "${hub_ports_udp[@]}")
  if [ -z "$tcp$udp" ]; then
    line ok ports "Nothing is listening where the hub needs to (53, 80, 443, 6881, 8090, 8096)."
  else
    [[ " $tcp $udp " == *" 53 "* ]] && line todo port53 "Something already listens on port 53, which AdGuard needs. On a fresh Ubuntu that's its own name service."
    [ -z "$(taken "${seen[tcp]:-}" 80 443 6881 8090 8096)$(taken "${seen[udp]:-}" 6881)" ] || line todo ports "Something already listens on a port the hub needs: ${tcp:+TCP $tcp }${udp:+UDP $udp}"
  fi
  for tool in rsync tmux git curl python3 flock restic; do
    [ "${seen[has_$tool]:-}" = yes ] || line todo "tool_$tool" "$tool isn't installed."
  done
  if [ -n "${seen[sound]:-}" ]; then line note sound "Sound cards there, by the names Jarvis's and ears's sound card settings take: ${seen[sound]}"; else line note sound "No sound card shows there, so Jarvis would have no speakers or microphone until one is plugged in."; fi
  if [ "${seen[render]:-}" = yes ]; then
    line note render "The graphics device Jellyfin is given (renderD128) is there${seen[render_group]:+, and its group is number ${seen[render_group]}}. The compose file adds group 991: if the number differs, Jellyfin plays without the graphics chip until that line matches."
  else
    line note render "There is no renderD128 graphics device, and the compose file hands Jellyfin one: Jellyfin won't start there until that line is taken out or the machine has one."
  fi

  mkdir -p "$store" && printf '%s\n' "${todo[@]}" > "$store/check"
  if [ ${#todo[@]} -eq 0 ]; then
    state[checked]=ok
    save_state
    note check ok
    say "Done when: every line says ok or note. It does. Next: bash host/move.sh plan, then bash host/move.sh copy --dry-run"
    return 0
  fi
  state[checked]=failed
  save_state
  note check failed "${#todo[@]}"
  say "Done when: every line says ok or note. ${#todo[@]} still to do: bash host/move.sh plan says how, then run this check again."
  say "The way back: nothing was changed, so there is nothing to undo."
  return 1
}

mark() {
  local key
  [ -f "$store/check" ] || { printf '      '; return; }
  for key in "$@"; do
    if grep -qx -- "$key" "$store/check"; then printf 'TO DO '; return; fi
  done
  printf 'done  '
}

plan() {
  only_me
  placed
  say "What the new machine needs before the copy. Every line is for you to run there: this script runs nothing with sudo and installs nothing."
  [ -f "$store/check" ] && say "The marks are from the last check: run bash host/move.sh check again after each one." || say "No check has run yet, so nothing is marked: bash host/move.sh check you@its-address"
  say ""
  say "$(mark arch os uid home)1. Ubuntu Server on an x86-64 machine, the first user made with the same name as here (so it is user 1000 and its home folder has the same path), with OpenSSH server ticked in the installer."
  say "        Done when, on the new machine: uname -m prints x86_64, and id -u prints 1000."
  say "$(mark)2. This server's SSH key on it, from here: ssh-copy-id you@its-address, then ssh you@its-address true"
  say "        Done when: the second prints nothing and asks nothing."
  say "$(mark tool_rsync tool_tmux tool_git tool_curl tool_python3 tool_flock tool_restic)3. The small tools: sudo apt update && sudo apt install rsync tmux git curl python3 util-linux restic"
  say "        Done when: restic version prints 0.16.0 or newer."
  say "$(mark docker compose docker_mine)4. Docker Engine with the compose plugin, from Docker's own apt repository (the steps are at https://docs.docker.com/engine/install/ubuntu/), then: sudo usermod -aG docker \"\$USER\", and log out and in."
  say "        Security: the docker group makes your user as powerful as root there, as it is here."
  say "        Done when: docker compose version prints a version without sudo."
  say "$(mark clock)5. The clock from the network: sudo timedatectl set-ntp true"
  say "        Done when: timedatectl show -p NTPSynchronized --value prints yes."
  say "$(mark tailscale tailnet)6. Tailscale (https://tailscale.com/download/linux), signed in to your tailnet: sudo tailscale up"
  say "        Leave its DNS as it comes. Never run tailscale set --accept-dns=false, there or here: it broke every name lookup on this server once."
  say "        Done when: tailscale status lists this server."
  say "$(mark port53)7. Port 53 free for AdGuard. See what holds it: sudo ss -lntup 'sport = :53'. If it is systemd-resolved, do there what was done here: compare ls -l /etc/resolv.conf and resolvectl status on both machines first."
  say "        Done when: bash host/move.sh check no longer names port 53."
  say "$(mark ports)8. Nothing else on the hub's ports (80, 443, 6881, 8090, 8096): stop or remove whatever the check names."
  say "$(mark disk memory)9. Enough disk and memory: the check says how much the hub uses here."
  say ""
  say "After the copy (bash host/move.sh copy says these again with the real file names):"
  say "  - the files only root can read (Caddy's certificates, AdGuard's, /etc/home-hub and /var/lib/home-hub) go over in two archives you make and unpack with sudo;"
  say "  - the installed commands and units are staged in $rel/move/staging/host on the new machine, with the sudo install lines;"
  say "  - Jarvis's and ears's sound card settings name this machine's card: change them there to one of the names the check lists, in jarvis/.env and ears/.env, with your editor;"
  say "  - Docker's own settings: sudo install -m 644 host/daemon.json /etc/docker/daemon.json && sudo systemctl restart docker"
  say ""
  say "Done when: bash host/move.sh check $([ -n "${state[new]}" ] && printf '%s ' "${state[new]}")ends with every line ok or note."
  say "The way back: nothing here touches this server, so there is nothing to undo."
}

settings_files() {
  {
    find . -xdev \( -name node_modules -o -name .git -o -path ./move -o -path ./media-stack -o -path ./jellyfin \) -prune -o \( -type f -o -type l \) \( -name '.env' -o -name '.env.*' -o -name '*.env' \) -print 2> /dev/null
    for one in ./host/hub-sessions.conf ./CLAUDE.local.md ./.claude/settings.local.json; do
      { [ -e "$one" ] || [ -L "$one" ]; } && printf '%s\n' "$one"
    done
  } | sed 's|^\./||' | LC_ALL=C sort -u
}

counted() {
  local file
  while IFS= read -r file; do
    [ -f "$file" ] && [ -r "$file" ] && printf '%s %s %s\n' "$(wc -l < "$file")" "$(sha256sum < "$file" | cut -c1-64)" "$file"
  done
}

settings_match() {
  local mine theirs file lines sum other bad=0 count=0
  mine=$(settings_files | counted)
  theirs=$(settings_files | feed_there "$(declare -f counted); counted" 2> /dev/null)
  while read -r lines sum file; do
    [ -n "$file" ] || continue
    count=$((count + 1))
    other=$(awk -v file="$file" '{ name = $0; sub(/^[^ ]+ [^ ]+ /, "", name) } name == file { print $1 " " $2 }' <<< "$theirs")
    if [ -z "$other" ]; then
      say "  $(cat -v <<< "$file"): $lines lines here, not there yet"
      bad=1
    elif [ "$other" != "$lines $sum" ]; then
      say "  $(cat -v <<< "$file"): $lines lines here, ${other%% *} there, and they differ"
      bad=1
    else
      say "  $(cat -v <<< "$file"): $lines lines, the same on both"
    fi
  done <<< "$mine"
  say "  ($count settings files, compared by name, line count and a fingerprint that is never shown; no value is read out)"
  return "$bad"
}

not_mine() {
  local owner
  owner=$(stat -c %u "$root") || return 1
  mkdir -p "$staging" || return 1
  (
    cd "$HOME" || exit 1
    for one in "$rel" hub-memory .claude; do
      [ -e "$one" ] && find "$one" -xdev -path "$rel/move" -prune -o \( ! -uid "$owner" -o ! -readable \) -prune -print0 2> /dev/null
    done
  ) > "$staging/not-mine.list"
}

send() {
  local what=$1 status
  shift
  (cd "$HOME" && rsync -aH --partial --delete --relative --from0 --exclude-from="$staging/not-mine.excludes" --exclude="/$rel/move/" --exclude="/$rel/jellyfin/cache/*" "${rsync_more[@]}" -e "$ssh_words" --stats "$@" "$new:" 2>&1) | cat -v | grep -E '^(Number of (regular )?files( transferred)?:|Number of deleted files:|Total transferred file size:|rsync|skipping|IO error|file has vanished)' | sed 's/^/    /'
  status=${PIPESTATUS[0]}
  case "$status" in
    0) return 0 ;;
    23 | 24)
      say "    $what: some files couldn't be read or changed while they were copied (rsync said $status). Run the copy again; files only root can read go in the archives below."
      return 1
      ;;
    *)
      say "    $what: the copy stopped part way (rsync said $status). Nothing is lost: run bash host/move.sh copy again and it carries on."
      return 1
      ;;
  esac
}

stage_host() {
  local folder file
  rm -rf "$staging/host"
  mkdir -p "$staging/host/bin" "$staging/host/sbin" "$staging/host/units" "$staging/host/docker" || return 1
  for file in "$sysroot"/usr/local/bin/home-hub-*; do
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] && cp -p "$file" "$staging/host/bin/"
  done
  for file in "$sysroot"/usr/local/sbin/home-hub-* "$sysroot/usr/local/sbin/wifi-watchdog"; do
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] && cp -p "$file" "$staging/host/sbin/"
  done
  for file in "$sysroot"/etc/systemd/system/home-hub-* "$sysroot"/etc/systemd/system/wifi-watchdog.*; do
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] && cp -p "$file" "$staging/host/units/"
  done
  file="$sysroot/etc/docker/daemon.json"
  [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] && cp -p "$file" "$staging/host/docker/"
  if [ "${state[switch]}" = 0 ]; then
    find "$sysroot/etc/systemd/system" -path '*.wants/*' \( -name 'home-hub-*' -o -name 'wifi-watchdog*' \) 2> /dev/null | sed 's|.*/||' | grep -E '^[A-Za-z0-9@_.-]+$' | LC_ALL=C sort -u > "$store/enabled.list"
  fi
  [ -f "$store/enabled.list" ] && cp "$store/enabled.list" "$staging/host/enabled.list"
  return 0
}

has_files() {
  [ -n "$(ls -A "$1" 2> /dev/null)" ]
}

host_words() {
  say "  The installed commands and units are in $rel/move/staging/host on the new machine. Put them in place there, in ~/$rel:"
  has_files "$staging/host/bin" && say "    sudo install -m 755 move/staging/host/bin/* /usr/local/bin/"
  has_files "$staging/host/sbin" && say "    sudo install -m 755 move/staging/host/sbin/* /usr/local/sbin/"
  has_files "$staging/host/units" && say "    sudo install -m 644 move/staging/host/units/* /etc/systemd/system/ && sudo systemctl daemon-reload"
  has_files "$staging/host/docker" && say "    sudo install -m 644 move/staging/host/docker/daemon.json /etc/docker/daemon.json && sudo systemctl restart docker"
  say "    Nothing is switched on by these: the switch step says which units to turn on, and when. Leave wifi-watchdog out unless the new server is on Wi-Fi."
  say "    Done when, there: ls /usr/local/bin/home-hub-* lists the same names as here."
}

archives_wanted() {
  [ -s "$staging/not-mine.list" ] || [ -d "$sysroot/etc/home-hub" ] || [ -d "$sysroot/var/lib/home-hub" ]
}

system_folders() {
  local folders=()
  [ -d "$sysroot/etc/home-hub" ] && folders+=(etc/home-hub)
  [ -d "$sysroot/var/lib/home-hub" ] && folders+=(var/lib/home-hub)
  printf '%s' "${folders[*]}"
}

archive_lines() {
  local folders
  folders=$(system_folders)
  [ -s "$staging/not-mine.list" ] && say "$1( umask 077; sudo tar --numeric-owner -C \"\$HOME\" --null -T move/staging/not-mine.list -cpf - > move/staging/not-mine.tar )"
  [ -n "$folders" ] && say "$1( umask 077; sudo tar --numeric-owner -C ${sysroot:-/} --exclude=var/lib/home-hub/backup-stopped -cpf - $folders > move/staging/system.tar )"
  return 0
}

archive_words() {
  say "  Some files are root's own (Caddy's certificates and AdGuard's files in the repo, the backup's settings and results outside it), so only you can copy them. Here, in ~/$rel:"
  archive_lines "    "
  say "    bash host/move.sh copy"
  say "  The archives hold secrets, so they are made readable by you alone, sent, and deleted here by the copy that sends them."
  say "  Done when: that copy says the archives were sent."
}

unpack_words() {
  say "  On the new machine, in ~/$rel, unpack what only root can place, then delete the archives:"
  [ "$1" != system ] && say "    sudo tar --numeric-owner -C \"\$HOME\" -xpf move/staging/not-mine.tar"
  [ "$1" != mine ] && say "    sudo tar --numeric-owner -C ${sysroot:-/} -xpf move/staging/system.tar"
  say "    rm -f move/staging/not-mine.tar move/staging/system.tar"
  say "  Done when, there: sudo ls /etc/home-hub lists the same names as here, and ls move/staging shows no .tar file."
}

copy() {
  local given="" option
  for option in "$@"; do
    case "$option" in
      --dry-run) dry_run=yes ;;
      --media) with_media=yes ;;
      -*) usage ;;
      *) given=$option ;;
    esac
  done
  if [ "$dry_run" = yes ]; then only_me; else by_hand; fi
  name_new "$given"
  placed
  [ "$dry_run" = yes ] || hold
  [ "${state[checked]}" = ok ] || stop "The check of the new machine hasn't passed, so nothing was copied. Run: bash host/move.sh check"
  reach || exit 1
  [ "${state[back]}" = 0 ] || stop "The way back is part done. Finish it first: bash host/move.sh back"
  [ "${state[switch]}" = 0 ] || [ "$dry_run" = yes ] || stop "The switch has started, and its own step makes the last copy. Carry on with: bash host/move.sh switch"
  copy_all
}

copy_all() {
  local media bad=0 file link="" which=both keep=()
  rsync_more=()
  [ "$dry_run" = yes ] && rsync_more=(--dry-run)
  while IFS= read -r file; do
    if [ -L "$file" ]; then
      link=yes
      say "$(cat -v <<< "$file") is a link, not a file. Nothing here makes one: see where it points with ls -l, remove it and put your settings file back. Nothing was copied."
    fi
  done < <(settings_files)
  [ -z "$link" ] || return 1
  not_mine || { say "Couldn't list the files that aren't yours, so nothing was copied."; return 1; }
  tr '\0' '\n' < "$staging/not-mine.list" | sed 's|^|/|' | tr '\n' '\0' > "$staging/not-mine.excludes"

  if [ "$dry_run" = yes ]; then
    say "Dry run: this is what a copy to $new would send. Nothing is changed on either machine."
  else
    state[copied]=part
    save_state
    note copy started
    say "Copying to $new. Nothing on this server changes."
    on_new "mkdir -p \"\$HOME\"/$rel/move/staging \"\$HOME\"/$rel/jellyfin/cache && printf 'new\n' > \"\$HOME\"/$rel/move/new-side" || { say "Couldn't make the folders on the new machine."; return 1; }
  fi
  say "  The repo, with its data and every settings file (as files, never read out):"
  send "The repo" "./$rel" || bad=1
  if [ "$bad" = 0 ] && [ -e "$HOME/hub-memory" ]; then
    say "  The brain's notes (hub-memory):"
    send "The brain's notes" ./hub-memory || bad=1
  fi
  if [ "$bad" = 0 ] && [ -e "$HOME/.claude" ]; then
    say "  Claude Code's folder and file:"
    if [ -e "$HOME/.claude.json" ]; then send "Claude Code's files" ./.claude ./.claude.json || bad=1; else send "Claude Code's files" ./.claude || bad=1; fi
  fi
  media=$(media_folder)
  if [ "$bad" = 0 ] && [ "$with_media" = yes ]; then
    case "$media" in
      "$HOME"/*)
        say "  The media folder:"
        send "The media" "./${media#"$HOME"/}" || bad=1
        ;;
      *) say "  The media folder isn't inside your home folder, so it isn't copied by this: move it yourself." ;;
    esac
  elif [ "$bad" = 0 ] && [ "$dry_run" = no ]; then
    case "$media" in
      "$HOME"/*) on_new "mkdir -p \"\$HOME\"/$(printf '%q' "${media#"$HOME"/}")/library \"\$HOME\"/$(printf '%q' "${media#"$HOME"/}")/downloads/torrents" || bad=1 ;;
    esac
    say "  The media isn't copied (the films and programmes can be big): its folders are made empty there so Jellyfin starts. bash host/move.sh copy --media brings them."
  fi
  if [ "$dry_run" = yes ]; then
    say "Done when: the lines above count what would go, with no line starting rsync. Next: bash host/move.sh copy"
    say "The way back: a dry run changes nothing."
    return "$bad"
  fi
  if [ "$bad" != 0 ]; then
    note copy cut
    say "The copy isn't whole yet. Run it again: it only sends what's missing or changed."
    say "The way back: nothing on this server changed. What reached the new machine can stay or be deleted there."
    return 1
  fi

  stage_host || { say "Couldn't stage the installed commands and units."; return 1; }
  if [ -f "$staging/not-mine.tar" ] || [ -f "$staging/system.tar" ]; then
    [ -f "$staging/not-mine.tar" ] && [ ! -f "$staging/system.tar" ] && which=mine
    [ ! -f "$staging/not-mine.tar" ] && [ -f "$staging/system.tar" ] && which=system
  else
    which=none
    keep=(--exclude='/*.tar')
  fi
  say "  What is installed outside the repo, staged for you to install:"
  rsync -aH --partial --delete "${keep[@]}" -e "$ssh_words" "$staging/" "$new:$rel/move/staging/" 2>&1 | cat -v | sed 's/^/    /'
  if [ "${PIPESTATUS[0]}" -ne 0 ]; then
    note copy cut
    say "The staged files didn't all arrive. Run the copy again."
    return 1
  fi
  if [ "$which" != none ]; then
    rm -f "$staging/not-mine.tar" "$staging/system.tar"
    state[handed]=sent
    save_state
    say "  The archives were sent and deleted here."
    unpack_words "$which"
  elif archives_wanted; then
    archive_words
  fi
  host_words
  say "  The settings files, by name and line count only:"
  settings_match || bad=1
  if [ "$bad" != 0 ]; then
    note copy differs
    say "A settings file isn't the same on both. Run the copy again; if it still differs, something on the new machine is changing it."
    return 1
  fi
  state[copied]=whole
  save_state
  note copy whole
  say "Done when: this ends with no line starting rsync and every settings file the same on both. It has."
  if [ "${state[switch]}" != 0 ]; then
    :
  elif archives_wanted && [ "${state[handed]}" != sent ]; then
    say "Next: the archive lines above, then bash host/move.sh start"
  else
    say "Next: bash host/move.sh start"
  fi
  say "The way back: nothing on this server changed. To clear the new machine, delete ~/$rel, ~/hub-memory and ~/.claude there."
}

start() {
  local status
  by_hand
  name_new "${1:-}"
  placed
  hold
  reach || exit 1
  [ "${state[copied]}" = whole ] || stop "The copy isn't whole yet, so nothing was started. Run: bash host/move.sh copy"
  [ "${state[switch]}" = 0 ] || stop "The switch has started, and its own steps start the hub there. Carry on with: bash host/move.sh switch"
  say "Starting the hub on $new, on that machine's own address. This server is left alone and stays the server."
  say "  Checking the settings files there first:"
  there "bash host/settings-check.sh" 2>&1 | cat -v | sed 's/^/    /'
  if [ "${PIPESTATUS[0]}" -ne 0 ]; then
    say "A settings file there has a line that isn't right, so nothing was started. Fix it in the file here, then bash host/move.sh copy, then this again."
    return 1
  fi
  say "  Building and starting the containers there (the first time pulls every image, so it takes a while):"
  there "docker compose up -d --build --wait" 2>&1 | cat -v | tail -n 15 | sed 's/^/    /'
  status=${PIPESTATUS[0]}
  if [ "$status" -ne 0 ]; then
    note start failed
    say "The containers didn't all start there. bash host/move.sh compare says which. This server wasn't touched."
    say "The way back: bash host/move.sh back stops them there."
    return 1
  fi
  state[started]=yes
  save_state
  note start ok
  say "  Started. Ears wasn't started, so its microphone stays closed there, and Jarvis wasn't started, because he costs API credits."
  say "  To hear him on the new machine, there: home-hub-jarvis start (after the install lines from the copy; fix his sound card setting first)."
  say "  Both hubs are running now, so a phone alert can arrive twice until the switch or the way back. Keep this trial short."
  say "Done when, on the new machine: docker compose ps shows api as healthy. Next: bash host/move.sh compare"
  say "The way back: bash host/move.sh back stops the hub there and leaves this server as it is."
}

services() {
  docker compose ps -a --format '{{.Service}} {{.State}} {{.Health}}' 2> /dev/null | plain_lines | LC_ALL=C sort
}

plain_lines() {
  LC_ALL=C tr -cd ' -~\n' | cut -c1-120
}

running() {
  local out
  out=$(docker compose ps --status running --services 2> /dev/null) || return 1
  [ -z "$out" ] || plain_lines <<< "$out"
}

manifest() {
  local folder base=$1
  shift
  (
    cd "$base" || exit 0
    for folder in "$@"; do
      [ -e "$folder" ] && find "$folder" -xdev -type f -readable -print0 2> /dev/null
    done | LC_ALL=C sort -z | xargs -0 -r sha256sum 2> /dev/null
  )
}

hidden() {
  local folder base=$1
  shift
  (
    cd "$base" || exit 0
    for folder in "$@"; do
      [ -e "$folder" ] && find "$folder" -xdev \( -type f -o -type d \) ! -readable -print 2> /dev/null
    done | wc -l
  )
}

data_match() {
  local scratch missing differ extra mine theirs unread
  scratch=$(umask 077 && mktemp -d) || return 2
  manifest "$root" "${data[@]}" > "$scratch/old"
  manifest "$HOME" hub-memory >> "$scratch/old"
  {
    there "$(declare -f manifest); manifest . ${data[*]}"
    on_new "$(declare -f manifest); manifest \"\$HOME\" hub-memory"
  } > "$scratch/new" 2> /dev/null
  awk '{ sum = $1; sub(/^[^ ]+  ?/, ""); print $0 "\t" sum }' "$scratch/old" | LC_ALL=C sort > "$scratch/old.by-name"
  awk '{ sum = $1; sub(/^[^ ]+  ?/, ""); print $0 "\t" sum }' "$scratch/new" | LC_ALL=C sort > "$scratch/new.by-name"
  cut -f1 "$scratch/old.by-name" > "$scratch/old.names"
  cut -f1 "$scratch/new.by-name" > "$scratch/new.names"
  LC_ALL=C comm -23 "$scratch/old.names" "$scratch/new.names" > "$scratch/missing"
  LC_ALL=C comm -13 "$scratch/old.names" "$scratch/new.names" > "$scratch/extra"
  LC_ALL=C comm -23 "$scratch/old.by-name" "$scratch/new.by-name" | cut -f1 | LC_ALL=C comm -23 - "$scratch/missing" > "$scratch/differ"
  mine=$(wc -l < "$scratch/old.names")
  theirs=$(wc -l < "$scratch/new.names")
  missing=$(wc -l < "$scratch/missing")
  differ=$(wc -l < "$scratch/differ")
  extra=$(wc -l < "$scratch/extra")
  unread=$(hidden "$root" "${data[@]}")
  say "  $mine data files here, $theirs there: $missing missing there, $differ different, $extra only there."
  [ "$missing" -gt 0 ] && { say "  Missing there:"; head -n 10 "$scratch/missing" | cat -v | sed 's/^/    /'; }
  [ "$differ" -gt 0 ] && { say "  Different:"; head -n 10 "$scratch/differ" | cat -v | sed 's/^/    /'; }
  [ "$extra" -gt 0 ] && { say "  Only there:"; head -n 10 "$scratch/extra" | cat -v | sed 's/^/    /'; }
  [ "$unread" -gt 0 ] && say "  $unread files or folders here are root's own and weren't compared: they travel in the archives."
  rm -rf "$scratch"
  [ "$missing" = 0 ] && [ "$differ" = 0 ] && [ "$mine" -gt 0 ]
}

doctor_lines() {
  grep -oE '"name":"[A-Za-z0-9 ./'"'"'-]{1,60}","state":"(ok|warn|problem|off)"' | sed -E 's/^"name":"([^"]*)","state":"([a-z]*)"$/\2 \1/'
}

suite_lines() {
  awk '/^### Running the tests on the server$/ { on = 1; next } on && /^```$/ { if (inside) exit; inside = 1; next } inside' README.md
}

compare() {
  local here_services there_services service state_here state_there bad=0 here_doctor there_doctor result
  only_me
  name_new "${1:-}"
  placed
  reach || exit 1
  say "Comparing this server with $new. Nothing is changed on either machine."
  say ""
  say "Containers (this server, then the new one):"
  here_services=$(services)
  there_services=$(there "$(declare -f services plain_lines); services" 2> /dev/null)
  while read -r service state_here; do
    [ -n "$service" ] || continue
    state_there=$(awk -v name="$service" '$1 == name { $1 = ""; sub(/^ /, ""); print }' <<< "$there_services")
    if [ -z "$state_there" ]; then
      state_there="not there"
      [[ "$state_here" == running* ]] && [ "${state[started]}" = yes ] && bad=1
    elif [[ "$state_here" == running* ]] && { [[ "$state_there" != running* ]] || [[ "$state_there" == *unhealthy* ]]; } && [ "${state[started]}" = yes ]; then
      bad=1
    fi
    printf '  %-14s %-22s %s\n' "$service" "$state_here" "$state_there"
  done <<< "$here_services"
  [ -n "$here_services" ] || say "  Nothing is running here."
  [ "${state[started]}" = yes ] || say "  The hub hasn't been started there yet (bash host/move.sh start), so its side is empty on purpose."
  say ""
  say "Settings files:"
  settings_match || bad=1
  say ""
  say "Data (every file is read on both sides, so this can take a few minutes):"
  if ! data_match; then
    bad=1
    say "  A file both hubs are writing differs until the last copy, which the switch makes with both stopped. A missing file means the copy isn't whole: bash host/move.sh copy"
  fi
  say ""
  say "The hub's own check of the server (anything not ok):"
  here_doctor=$(bash host/hub-get.sh /system/doctor 2> /dev/null | doctor_lines)
  there_doctor=$(there "bash host/hub-get.sh /system/doctor" 2> /dev/null | doctor_lines)
  if [ -z "$here_doctor" ]; then say "  Here: the hub didn't answer."; else say "  Here: $(grep -c '^ok ' <<< "$here_doctor") ok$(grep -v -e '^ok ' -e '^off ' <<< "$here_doctor" | sed 's/^/; /' | tr -d '\n')"; fi
  if [ -z "$there_doctor" ]; then
    say "  There: the hub didn't answer."
    [ "${state[started]}" = yes ] && bad=1
  else
    say "  There: $(grep -c '^ok ' <<< "$there_doctor") ok$(grep -v -e '^ok ' -e '^off ' <<< "$there_doctor" | sed 's/^/; /' | tr -d '\n')"
    grep -q '^problem ' <<< "$there_doctor" && bad=1
  fi
  say ""
  say "The test suites, to run yourself on the new machine in ~/$rel (README, Running the tests on the server). fail 0 on each line is what you want:"
  suite_lines | cut -c1-100 | sed 's/$/ .../; s/^/  /'
  say "  The whole lines are in README there. The host scripts' own: for one in host/*.test.sh; do bash \"\$one\" | tail -n 1; done"
  say ""
  if [ "$bad" != 0 ]; then result=differs; elif [ "${state[started]}" = yes ]; then result=ok; else result=""; fi
  state[compared]=$result
  save_state 2> /dev/null
  note compare "${result:-early}"
  if [ "$bad" = 0 ] && [ -z "$result" ]; then
    say "Done when: the settings and data match. They do, and the hub isn't running there yet. Next: bash host/move.sh start, then this again."
  elif [ "$bad" = 0 ]; then
    say "Done when: every container running here is running there, the settings and data match, and the hub's check there has no problem. They do. Next: bash host/move.sh switch"
  else
    say "Done when: every container running here is running there, the settings and data match, and the hub's check there has no problem. Not yet: see the lines above."
  fi
  say "The way back: comparing changes nothing."
  return "$bad"
}

ask() {
  local answer
  while :; do
    printf '%s ' "$1" >&2
    IFS= read -r answer || { say "" >&2; answer=stop; }
    case "$answer" in
      done | stop) printf '%s' "$answer"; return ;;
      b) [ "${2:-}" = b ] && { printf b; return; } ;;
    esac
    say "Type done once it is, or stop to leave it here and carry on later." >&2
  done
}

addresses() {
  ip -4 -o addr show scope global 2> /dev/null | awk '{ print $4 }' | cut -d/ -f1 | plain_lines
}

old_down() {
  local out
  out=$(running) || return 1
  [ -z "$out" ] && ! tmux -L jarvis has-session -t jarvis 2> /dev/null
}

new_down() {
  local theirs
  theirs=$(there "$(declare -f running plain_lines); out=\$(running) && [ -z \"\$out\" ] && echo down" 2> /dev/null)
  [ "$theirs" = down ]
}

swapped() {
  printf '%s@%s' "${state[first]%%@*}" "${state[old_address]}"
}

units_to() {
  local unit list=()
  [ -f "$store/enabled.list" ] || return 0
  while IFS= read -r unit; do
    case "$unit" in
      home-hub-backup.timer | wifi-watchdog*) continue ;;
      home-hub-*) [[ "$unit" =~ ^[A-Za-z0-9@_.-]+$ ]] && list+=("$unit") ;;
    esac
  done < "$store/enabled.list"
  [ ${#list[@]} -eq 0 ] || printf '%s' "${list[*]}"
}

forward() {
  local units
  units=$(units_to)
  case "$1" in
    1)
      say "1. On this server (the old one), in ~/$rel: stop Jarvis, ears and every container, and turn off what would start them again."
      say "     home-hub-jarvis stop"
      say "     bash host/ears.sh stop"
      say "     docker compose stop"
      [ -n "$units" ] && say "     sudo systemctl disable --now $units"
      say "   From here until step 8 nothing answers at hub.home, so the phone and the TVs show nothing. Two hubs must never answer on one address, which is why the old one stops first."
      say "   Done when: docker compose ps --status running --services prints nothing."
      ;;
    2)
      say "2. On the new server, in ~/$rel: stop the trial hub, so no file changes while the last copy is made."
      say "     docker compose stop"
      say "   Done when, there: docker compose ps --status running --services prints nothing."
      ;;
    3)
      say "3. The last copy, with both stopped. First make the archives of root's own files again, on this server, in ~/$rel (a second terminal is easiest: this one waits here):"
      not_mine > /dev/null 2>&1
      archive_lines "     "
      archives_wanted || say "     (nothing here is root's own, so there is nothing to make)"
      say "   When you type done, this script makes the copy itself, archives included, and deletes them here."
      say "   Done when: ls -l move/staging shows the .tar files, readable by you alone."
      ;;
    4)
      say "4. On the new server, in ~/$rel: unpack what only root can place, then delete the archives."
      say "     sudo tar --numeric-owner -C \"\$HOME\" -xpf move/staging/not-mine.tar"
      say "     sudo tar --numeric-owner -C ${sysroot:-/} -xpf move/staging/system.tar"
      say "     rm -f move/staging/not-mine.tar move/staging/system.tar"
      say "   Leave out a line whose archive isn't there. This script then compares every data file and settings file on both sides, which must match exactly now that nothing is running."
      say "   Done when, there: ls move/staging shows no .tar file."
      ;;
    5)
      say "5. Move this server (the old one) out of the way: a new address and a new name, so the new server can take ${state[old_address]} and ${state[old_name]}."
      say "   a. Its address. If your router hands this machine its address (a reservation), change the reservation there to an address nothing else uses, then restart this machine's network: sudo networkctl renew <its network device> (ip -br link lists them)."
      say "      If the address is set on the machine itself, it is in a file in /etc/netplan/: change the address there with sudo and your editor, then sudo netplan try (it puts the old one back unless you confirm, in case you lose the connection)."
      say "   b. Its name: sudo hostnamectl set-hostname lab   (any name but ${state[old_name]})"
      say "   c. Its Tailscale name: sudo tailscale set --hostname=lab"
      say "   Your SSH connection drops when the address changes. Connect again at the new address, come back to ~/$rel and run bash host/move.sh switch: it carries on from here."
      say "   Done when, here: hostname no longer prints ${state[old_name]}, and ip -4 -br addr no longer shows ${state[old_address]}."
      ;;
    6)
      say "6. Hand over the Tailscale address ${state[old_tail]:-(this server had none)}, which the phone and the TVs use to find the hub and its DNS. In the admin console's Machines page (https://login.tailscale.com/admin/machines; how addresses work is at https://tailscale.com/kb/1033/ip-and-dns-addresses):"
      say "   a. this old machine: the three dots, Edit machine IPv4, and give it any other free address;"
      say "   b. the new machine: Edit machine IPv4, and give it ${state[old_tail]:-the old address}."
      say "   If your console doesn't offer Edit machine IPv4, do it the other way and type b here instead of done: in the console's DNS page put the new machine's Tailscale address in place of the old one as the nameserver, and after step 8 change AdGuard's DNS rewrites to it."
      say "   Never run tailscale set --accept-dns=false on either machine: this server's own lookups go through Tailscale's resolver to AdGuard, and turning that off broke every lookup once."
      say "   Done when, on the new server: tailscale ip -4 prints ${state[old_tail]:-the old address}."
      ;;
    7)
      say "7. On the new server: take this server's old address and name."
      say "   a. Its address becomes ${state[old_address]}: the router's reservation for that machine, or its file in /etc/netplan/ with sudo netplan try, as in step 5."
      say "   b. Its name: sudo hostnamectl set-hostname ${state[old_name]}"
      say "   c. Its Tailscale name: sudo tailscale set --hostname=${state[old_name]}"
      say "   d. On your own computer, and on this old machine, forget the old key for that address, then connect once and accept the new one:"
      say "        ssh-keygen -R ${state[old_address]}"
      say "        ssh $(swapped) true"
      say "   Done when, from here: ssh $(swapped) hostname prints ${state[old_name]}."
      ;;
    8)
      say "8. On the new server, in ~/$rel: start the hub as the server."
      say "     bash host/settings-check.sh && docker compose up -d --wait"
      [ -n "$units" ] && say "     sudo systemctl daemon-reload && sudo systemctl enable --now $units"
      say "     home-hub-jarvis start        (when you want him: he costs API credits, so only you start him)"
      say "     bash host/ears.sh start      (it starts muted, and only you unmute it: bash host/ears.sh unmute)"
      say "   The units are the ones that were on here; the install lines from the copy come first if you haven't run them, and Jarvis's and ears's sound card settings must name that machine's card."
      say "   Done when, on your phone: hub.home opens and shows today's page."
      ;;
    9)
      say "9. On the new server: turn the backups on. They were off on purpose until now. docs/restore.md says what a backup holds and how one comes back."
      say "   a. Where they go: RESTIC_REPOSITORY in /etc/home-hub/backup.env (sudo and your editor), on a drive or a place that isn't this machine's own disk. Check the name is there without showing it: sudo grep -c RESTIC_REPOSITORY /etc/home-hub/backup.env prints 1."
      say "   b. A new place needs starting once: sudo restic init --repo <that place> --password-file /etc/home-hub/restic-password"
      say "   c. Try it: sudo home-hub-backup --dry-run, then the first real one: sudo home-hub-backup"
      say "   d. Every night from now on: sudo systemctl enable --now home-hub-backup.timer"
      say "   e. Make a missing backup loud. grep -c BACKUP_EXPECTED api/.env says whether the line is there (0 or 1, never its value). If 0: [ -z \"\$(tail -c 1 api/.env)\" ] || echo >> api/.env; echo 'BACKUP_EXPECTED=on' >> api/.env. If 1, change it to on in your editor. Then: bash host/settings-check.sh hub && docker compose up -d --wait api"
      say "   Done when, there: systemctl is-enabled home-hub-backup.timer prints enabled, and cat /var/lib/home-hub/backup-last-success prints a time."
      ;;
  esac
}

proved() {
  local their
  case "$1" in
    1)
      old_down && return 0
      say "   Not yet: something is still running here ($(running | paste -sd' ' -)$(tmux -L jarvis has-session -t jarvis 2> /dev/null && printf ' Jarvis'))."
      ;;
    2)
      old_down || { say "   Not yet: something is running here again. Stop it first (step 1)."; return 1; }
      new_down && return 0
      say "   Not yet: containers are still running on the new server, or it can't be reached."
      ;;
    3)
      old_down || { say "   Not yet: something is running here again. Stop it first (step 1)."; return 1; }
      new_down || { say "   Not yet: containers are running on the new server again. Stop them first (step 2)."; return 1; }
      not_mine || { say "   Couldn't list the files that aren't yours."; return 1; }
      if [ -s "$staging/not-mine.list" ] && [ ! -f "$staging/not-mine.tar" ]; then say "   Not yet: move/staging/not-mine.tar isn't there."; return 1; fi
      if [ -n "$(system_folders)" ] && [ ! -f "$staging/system.tar" ]; then say "   Not yet: move/staging/system.tar isn't there."; return 1; fi
      copy_all && return 0
      say "   The last copy didn't finish. Type done to run it again."
      ;;
    4)
      old_down || { say "   Not yet: something is running here again. Stop it first (step 1)."; return 1; }
      new_down || { say "   Not yet: containers are running on the new server again. Stop them first (step 2)."; return 1; }
      there "[ ! -e move/staging/not-mine.tar ] && [ ! -e move/staging/system.tar ]" 2> /dev/null || { say "   Not yet: an archive is still waiting to be unpacked on the new server."; return 1; }
      if settings_match > /dev/null && data_match; then return 0; fi
      say "   Not yet: the two sides aren't the same. In a second terminal, bash host/move.sh compare says what differs."
      ;;
    5)
      old_down || { say "   Not yet: something is running here again. Stop it first (step 1)."; return 1; }
      if [ "$(hostname | plain)" != "${state[old_name]}" ] && ! addresses | grep -qxF -- "${state[old_address]}"; then return 0; fi
      say "   Not yet: this machine still has the old name or the old address."
      ;;
    6)
      their=$(on_new "tailscale ip -4" 2> /dev/null | head -n 1 | plain)
      [ -n "${state[old_tail]}" ] && [ "$their" = "${state[old_tail]}" ] && return 0
      [ "${2:-}" = b ] && { say "   Taken as done the other way: the tailnet's DNS and AdGuard's rewrites are to point at the new machine's own Tailscale address. This script can't see either."; return 0; }
      say "   Not yet: the new server's Tailscale address isn't the old one."
      ;;
    7)
      old_down || { say "   Not yet: something is running here again. Stop it first (step 1)."; return 1; }
      if addresses | grep -qxF -- "${state[old_address]}"; then say "   Not yet: this old machine has ${state[old_address]} again. Two machines must never share it."; return 1; fi
      state[new]=$(swapped)
      new=${state[new]}
      if [ "$(on_new hostname 2> /dev/null | plain)" = "${state[old_name]}" ] && there "[ -f move/new-side ]" 2> /dev/null; then
        save_state
        return 0
      fi
      state[new]=${state[first]}
      new=${state[new]}
      say "   Not yet: $(swapped) doesn't answer as the new server with the name ${state[old_name]}."
      ;;
    8)
      old_down || { say "   Not yet: something is running on this old machine again. Two hubs must never run at once: stop it (step 1)."; return 1; }
      if there "$(declare -f running plain_lines); running | grep -qx api && curl -fsS -m 10 -o /dev/null -H 'Host: api.home' http://localhost/health" 2> /dev/null; then
        their=$(getent hosts hub.home 2> /dev/null | awk '{ print $1; exit }' | plain)
        if [ -n "$their" ] && addresses | grep -qxF -- "$their"; then
          say "   Not yet: hub.home still leads to this old machine."
          return 1
        fi
        say "   The hub answers on the new server${their:+, and hub.home leads to $their from here}."
        return 0
      fi
      say "   Not yet: the hub doesn't answer on the new server."
      ;;
    9)
      if [ "$(on_new "systemctl is-enabled home-hub-backup.timer" 2> /dev/null | plain)" = enabled ] && on_new '[ -s "${HOME_HUB_MOVE_ROOT:-}/var/lib/home-hub/backup-last-success" ]' 2> /dev/null; then return 0; fi
      say "   Not yet: the timer isn't on there, or no backup has finished."
      ;;
  esac
  return 1
}

switch() {
  local step answer
  by_hand
  name_new "${1:-}"
  placed
  hold
  [ "${state[back]}" = 0 ] || stop "The way back is part done. Finish it first: bash host/move.sh back"
  if [ "${state[switch]}" = 10 ]; then
    say "The switch is done: the new server is the server. bash host/move.sh status says what's left for the old laptop."
    return 0
  fi
  if [ "${state[switch]}" = 0 ]; then
    [ "${state[copied]}" = whole ] || stop "The copy isn't whole yet, so the switch can't start. Run: bash host/move.sh copy"
    [ "${state[started]}" = yes ] || stop "The hub has never been started on the new machine, so nothing shows it works there. Run: bash host/move.sh start, then bash host/move.sh compare"
    [ "${state[compared]}" = ok ] || say "The last compare found differences, or none has run. Step 4 compares again with both stopped and won't pass until they match, so this can go on."
    reach || exit 1
    state[old_name]=$(hostname | plain)
    state[old_address]=$(ip -4 route get 1.1.1.1 2> /dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1)
    [ -n "${state[old_address]}" ] || state[old_address]=$(addresses | head -n 1)
    state[old_tail]=$(tailscale ip -4 2> /dev/null | head -n 1 | plain)
    { [[ "${state[old_name]}" =~ ^[A-Za-z0-9.-]+$ ]] && [[ "${state[old_address]}" =~ ^[0-9.]+$ ]]; } || stop "Couldn't read this server's own name and address, so the switch didn't start."
    [[ "${state[old_tail]}" =~ ^[0-9.]*$ ]] || state[old_tail]=""
    save_state
  fi
  say "The switch: nine steps, each one yours to do. This script changes no network setting, stops nothing and starts nothing: it shows the step, waits, then checks what it can see. The one thing it does itself is the last copy, in step 3."
  say "It can be left at any step (type stop, or lose the connection): bash host/move.sh switch carries on, and bash host/move.sh back undoes the steps done so far."
  say ""
  for step in 1 2 3 4 5 6 7 8 9; do
    [ "$step" -gt "${state[switch]}" ] || continue
    forward "$step"
    while :; do
      answer=$(ask "   Step $step: type done once it is, or stop:" "$([ "$step" = 6 ] && printf b)")
      if [ "$answer" = stop ]; then
        say "Left at step $step. Carry on with: bash host/move.sh switch. Undo with: bash host/move.sh back"
        return 1
      fi
      proved "$step" "$answer" && break
    done
    state[switch]=$step
    save_state
    note switch "$step"
    say "   Step $step is done and checked."
    say ""
  done
  state[switch]=10
  save_state
  note switch done
  say "The new server is the server now. What's left is the old laptop, and it is only for when you are sure:"
  say "  - Until you wipe it, bash host/move.sh back (run here, on the old laptop) is the way back. Once it is wiped, the way back is a restore from the backups (docs/restore.md)."
  say "  - Making it the lab is $lab_plan: wipe every secret first (its step 1), a fresh Ubuntu, the firewall and its own Tailscale tag, then lab mode (README, Lab mode)."
  say "Done when: the phone and the TVs show the hub, systemctl is-enabled home-hub-backup.timer prints enabled on the new server, and this old laptop runs nothing."
}

backward() {
  local units
  units=$(units_to)
  case "$1" in
    1)
      say "Back 1. On the new server: turn the nightly backups off again, since it is about to stop being the server."
      say "     sudo systemctl disable --now home-hub-backup.timer"
      say "   Done when, there: systemctl is-enabled home-hub-backup.timer prints disabled."
      ;;
    2)
      say "Back 2. On the new server, in ~/$rel: stop Jarvis, ears and every container, and what would start them."
      say "     home-hub-jarvis stop"
      say "     bash host/ears.sh stop"
      say "     docker compose stop"
      [ -n "$units" ] && say "     sudo systemctl disable --now $units"
      say "   Done when, there: docker compose ps --status running --services prints nothing."
      ;;
    3)
      say "Back 3. Bring back what changed while the new server was the server. When you type done, this script copies the hub's data folders and the brain's notes from there to here (rsync, the same folders the compare checks)."
      say "   Root's own files (Caddy's, AdGuard's, the backup's) stay as they were here at the switch."
      say "   Done when: the copy ends with no line starting rsync."
      ;;
    4)
      say "Back 4. On the new server: give the address and the name back."
      say "   a. Its address: back to the one it had (${state[first]#*@}), by the router's reservation or its file in /etc/netplan/ with sudo netplan try."
      say "   b. Its name: sudo hostnamectl set-hostname new-server   (any name but ${state[old_name]})"
      say "   c. Its Tailscale name: sudo tailscale set --hostname=new-server"
      say "   Done when, from here: ssh ${state[first]} hostname prints its new name."
      ;;
    5)
      say "Back 5. In the Tailscale admin console's Machines page: give the new machine any other free address (Edit machine IPv4), then give this old machine ${state[old_tail]:-its old address} back."
      say "   If you did it the other way (the DNS page and AdGuard's rewrites), put the old address back in both and type b instead of done."
      say "   Done when, here: tailscale ip -4 prints ${state[old_tail]:-the old address}."
      ;;
    6)
      say "Back 6. On this machine (the old server): take the address and the name back."
      say "   a. Its address becomes ${state[old_address]} again: the router's reservation, or its file in /etc/netplan/ with sudo netplan try."
      say "   b. Its name: sudo hostnamectl set-hostname ${state[old_name]}"
      say "   c. Its Tailscale name: sudo tailscale set --hostname=${state[old_name]}"
      say "   d. On your own computer: ssh-keygen -R ${state[old_address]}, then connect again and accept the key."
      say "   Your SSH connection drops when the address changes. Connect again, come back to ~/$rel and run bash host/move.sh back: it carries on from here."
      say "   Done when, here: hostname prints ${state[old_name]}, and ip -4 -br addr shows ${state[old_address]}."
      ;;
    7)
      say "Back 7. On this machine, in ~/$rel: start the hub again as the server."
      say "     bash host/settings-check.sh && docker compose up -d --wait"
      [ -n "$units" ] && say "     sudo systemctl enable --now $units"
      say "     home-hub-jarvis start        (when you want him)"
      say "     bash host/ears.sh start      (muted; only you unmute it)"
      say "   Done when, on your phone: hub.home opens and shows today's page."
      ;;
  esac
}

fetch_back() {
  local folder list=() owner
  owner=$(stat -c %u "$root") || return 1
  for folder in "${data[@]}"; do
    there "[ -e $folder ]" 2> /dev/null || continue
    [ -z "$(find "$root/$folder" -maxdepth 0 ! -uid "$owner" 2> /dev/null)" ] || continue
    list+=("$new:$rel/./$folder")
  done
  not_mine || return 1
  tr '\0' '\n' < "$staging/not-mine.list" | sed -n "s|^$rel/|/|p" | tr '\n' '\0' > "$staging/not-mine.excludes"
  if [ ${#list[@]} -gt 0 ]; then
    rsync -aH --partial --delete --relative --from0 --exclude-from="$staging/not-mine.excludes" -e "$ssh_words" "${list[@]}" "$root/" 2>&1 | cat -v | sed 's/^/     /'
    [ "${PIPESTATUS[0]}" = 0 ] || return 1
  fi
  on_new '[ -d "$HOME/hub-memory" ]' 2> /dev/null || return 0
  rsync -aH --partial --delete -e "$ssh_words" "$new:hub-memory/" "$HOME/hub-memory/" 2>&1 | cat -v | sed 's/^/     /'
  [ "${PIPESTATUS[0]}" = 0 ]
}

unproved() {
  case "$1" in
    1)
      [ "$(on_new "systemctl is-enabled home-hub-backup.timer; echo reached" 2> /dev/null | plain_lines | paste -sd' ' -)" = "disabled reached" ] && return 0
      say "   Not yet: the backup timer is still on there, or the new server can't be reached."
      ;;
    2)
      new_down && return 0
      say "   Not yet: containers are still running on the new server, or it can't be reached."
      ;;
    3)
      new_down || { say "   Not yet: containers are running on the new server again. Stop them first (Back 2)."; return 1; }
      old_down || { say "   Not yet: something is running here, and its files would be written over. Stop it first."; return 1; }
      fetch_back && return 0
      say "   The copy back stopped part way. Type done to try it again."
      ;;
    4)
      state[new]=${state[first]}
      new=${state[new]}
      if on_new true 2> /dev/null && [ "$(on_new hostname 2> /dev/null | plain)" != "${state[old_name]}" ]; then
        save_state
        return 0
      fi
      state[new]=$(swapped)
      new=${state[new]}
      say "   Not yet: ${state[first]} doesn't answer with another name than ${state[old_name]}."
      ;;
    5)
      [ -n "${state[old_tail]}" ] && [ "$(tailscale ip -4 2> /dev/null | head -n 1 | plain)" = "${state[old_tail]}" ] && return 0
      [ "${2:-}" = b ] && { say "   Taken as done the other way. This script can't see the DNS page or AdGuard's rewrites."; return 0; }
      say "   Not yet: this machine's Tailscale address isn't the old one."
      ;;
    6)
      if [ "$(hostname | plain)" = "${state[old_name]}" ] && addresses | grep -qxF -- "${state[old_address]}"; then return 0; fi
      say "   Not yet: this machine doesn't have its old name and address back."
      ;;
    7)
      if [ "${state[switch]}" -ge 2 ] && ! new_down; then say "   Not yet: containers are running on the new server, or it can't be reached. Two hubs must never run at once: stop them there."; return 1; fi
      running | grep -qx api && return 0
      say "   Not yet: the hub isn't running here."
      ;;
  esac
  return 1
}

needed_back() {
  local reached=${state[switch]}
  case "$1" in
    1) [ "$reached" -ge 9 ] ;;
    2 | 3) [ "$reached" -ge 8 ] ;;
    4) [ "$reached" -ge 7 ] ;;
    5) [ "$reached" -ge 6 ] ;;
    6) [ "$reached" -ge 5 ] ;;
    7) [ "$reached" -ge 1 ] ;;
  esac
}

back() {
  local step answer
  by_hand
  if [ -z "${state[new]}" ]; then
    say "No move has started, so there is nothing to undo: this machine is the server."
    return 0
  fi
  name_new "${1:-}"
  placed
  hold
  if [ "${state[switch]}" = 0 ]; then
    if [ "${state[started]}" != yes ]; then
      say "The switch hasn't started and the hub isn't running on the new machine, so there is nothing to undo: this machine is the server."
      say "Done when: bash host/move.sh status says the switch hasn't started."
      return 0
    fi
    say "The switch hasn't started, so this machine is still the server and nothing here needs undoing. The trial hub is running on $new."
    answer=$(ask "Type done to stop the trial hub there now, or stop to leave it running:")
    if [ "$answer" != done ]; then
      say "Left running there."
      return 0
    fi
    reach || exit 1
    there "docker compose stop" 2>&1 | cat -v | tail -n 5 | sed 's/^/  /'
    new_down || stop "It didn't all stop there. On the new machine, in ~/$rel: docker compose stop"
    state[started]=""
    state[compared]=""
    save_state
    note back trial-stopped
    say "Done when, on the new machine: docker compose ps --status running --services prints nothing. It does."
    return 0
  fi
  say "The way back: the steps of the switch that were done (as far as step ${state[switch]}), undone in reverse. The new server stops before this one starts, so two hubs never answer at once."
  say ""
  for step in 1 2 3 4 5 6 7; do
    [ "$step" -gt "${state[back]}" ] || continue
    if needed_back "$step"; then
      backward "$step"
      while :; do
        answer=$(ask "   Back $step: type done once it is, or stop:" "$([ "$step" = 5 ] && printf b)")
        if [ "$answer" = stop ]; then
          say "Left at Back $step. Carry on with: bash host/move.sh back"
          return 1
        fi
        unproved "$step" "$answer" && break
      done
      say "   Back $step is done and checked."
      say ""
    fi
    state[back]=$step
    save_state
    note back "$step"
  done
  if [ "${state[switch]}" -ge 2 ]; then
    state[started]=""
    state[compared]=""
  fi
  state[switch]=0
  state[back]=0
  state[new]=${state[first]}
  state[handed]=""
  save_state
  note back done
  say "This machine is the server again. The new machine still has its copy: bash host/move.sh copy, start and compare can be run again when you want another go."
  say "Done when: the phone and the TVs show the hub, and docker compose ps here shows api as healthy."
}

status() {
  local next
  if [ -z "${state[new]}" ]; then
    say "No move has started: this machine is the server."
    say "Next: bash host/move.sh check you@the-new-machine"
    return 0
  fi
  say "The new server: ${state[new]}"
  case "${state[checked]}" in
    ok) say "  check    done: the new machine has what the hub needs" ;;
    failed) say "  check    things still to do there: bash host/move.sh plan" ;;
    *) say "  check    not run yet" ;;
  esac
  case "${state[copied]}" in
    whole) say "  copy     done: everything is there$([ "${state[handed]}" = sent ] || { archives_wanted 2> /dev/null && printf ' bar the files only root can read (the copy says how)'; })" ;;
    part) say "  copy     cut off part way: bash host/move.sh copy carries on" ;;
    *) say "  copy     not run yet" ;;
  esac
  if [ "${state[started]}" = yes ]; then say "  start    done: the hub is running there on its own address"; else say "  start    not run yet"; fi
  case "${state[compared]}" in
    ok) say "  compare  done: the two match" ;;
    differs) say "  compare  found differences: bash host/move.sh compare" ;;
    *) say "  compare  not run yet" ;;
  esac
  case "${state[switch]}" in
    0) say "  switch   not started: this machine is still the server" ;;
    10) say "  switch   done: the new server is the server" ;;
    *) say "  switch   part way: step ${state[switch]} of 9 is done" ;;
  esac
  [ "${state[back]}" = 0 ] || say "  back     part way: Back ${state[back]} of 7 is done"
  if [ "${state[back]}" != 0 ]; then next="bash host/move.sh back"
  elif [ "${state[switch]}" = 10 ]; then next="the old laptop becomes the lab ($lab_plan), once you're sure"
  elif [ "${state[switch]}" != 0 ]; then next="bash host/move.sh switch"
  elif [ "${state[checked]}" != ok ]; then next="bash host/move.sh check"
  elif [ "${state[copied]}" != whole ]; then next="bash host/move.sh copy"
  elif [ "${state[started]}" != yes ]; then next="bash host/move.sh start"
  elif [ "${state[compared]}" != ok ]; then next="bash host/move.sh compare"
  else next="bash host/move.sh switch"
  fi
  say "Next: $next"
  say "The way back from here: bash host/move.sh back"
}

read_state
command=${1:-status}
[ $# -gt 0 ] && shift
case "$command" in
  status) status ;;
  check) check "$@" ;;
  plan) plan ;;
  copy) copy "$@" ;;
  start) start "$@" ;;
  compare) compare "$@" ;;
  switch) switch "$@" ;;
  back) back "$@" ;;
  *) usage ;;
esac
