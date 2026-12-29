#!/bin/bash

cd "$(dirname "$0")/.." || exit 1
umask 077

copies=app-copies
pins=docker-compose.override.yaml
job="$copies/.now"
went_back="$copies/.went-back"
left_behind="$copies/.left-behind"
log="$copies/.log"
kept_free="$copies/.kept-free"
kept_free_kb=65536
tools=node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
spare_kb=${HUB_APPS_SPARE_KB:-1048576}
settle=${HUB_APPS_SETTLE:-30}
backup_status=${HOME_HUB_BACKUP_STATUS:-/var/lib/home-hub}
image_form='^[a-z0-9][a-z0-9._/:-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*@sha256:[0-9a-f]{64}$'
ours="x-why: Written by host/hub-apps.sh. It holds each ready-made app at the version its saved data belongs to, so nothing starts an old version on a newer one's data. Don't edit or delete it (README, Newer versions of the ready-made apps)."

order=(seerr homepage kuma byparr prowlarr sonarr radarr qbittorrent adguard caddy jellyfin)
declare -A called=([seerr]=Seerr [homepage]=Homepage [kuma]="Uptime Kuma" [byparr]=Byparr [prowlarr]=Prowlarr [sonarr]=Sonarr [radarr]=Radarr [qbittorrent]=qBittorrent [adguard]=AdGuard [caddy]=Caddy [jellyfin]=Jellyfin)
declare -A folders=(
  [seerr]="media-stack/config/seerr"
  [homepage]="homepage/config"
  [kuma]="kuma/data"
  [byparr]=""
  [prowlarr]="media-stack/config/prowlarr"
  [sonarr]="media-stack/config/sonarr"
  [radarr]="media-stack/config/radarr"
  [qbittorrent]="media-stack/config/qbittorrent"
  [adguard]="adguard/work adguard/conf"
  [caddy]="caddy/data caddy/config"
  [jellyfin]="jellyfin/config"
)
declare -A patience=([seerr]=600 [homepage]=300 [kuma]=600 [byparr]=300 [prowlarr]=600 [sonarr]=900 [radarr]=900 [qbittorrent]=300 [adguard]=120 [caddy]=90 [jellyfin]=3600)
declare -A meanwhile=(
  [adguard]="While it's away nothing at home can look a name up, so pages won't open."
  [caddy]="While it's away every .home page is gone, the hub and the wall included."
  [jellyfin]="Nothing can be watched while it's away. It goes through its whole database the first time it starts, so it can take a while."
)
asks_more="  If it asks you to sign in now where it didn't before, that's new in this version (README, Newer versions of the ready-made apps, says why)."
by_you="you put it back"
in_git=(homepage)
rarely_looked_at=(byparr)
declare -A pin=() wanted=()
stopping=no
why=""

forget_early_keys() {
  local early
  [ ! -t 0 ] || IFS= read -r -s -t 0.2 -N 100000 early || true
}

usage() {
  echo "Usage: bash host/hub-apps.sh [list | move [app ...] | back <app>]" >&2
  exit 1
}

note() {
  { [ -d "$copies" ] && [ ! -L "$log" ] && printf '%s\n' "$*" >> "$log"; } 2> /dev/null || true
}

say() {
  note "$*"
  { printf '%s\n' "$*"; } 2> /dev/null || true
}

stop() {
  say "$1" >&2
  exit 1
}

apart() {
  setsid --wait "$@" < /dev/null
}

known() {
  [ -n "${1:-}" ] && [ -n "${called[$1]+set}" ]
}

short() {
  local digest="${1##*@sha256:}"
  printf '%s' "${digest:0:12}"
}

version_of() {
  local version
  version=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2> /dev/null | tr -cd 'A-Za-z0-9._+-' | cut -c1-40)
  [ -n "$version" ] && [ "$version" != no ] && [[ "$version" =~ [0-9] ]] || version="build $(short "$1")"
  printf '%s' "$version"
}

images_of() {
  awk '
    /^[^ ]/ { inside = ($0 ~ /^services:/); name = ""; next }
    inside && /^  [a-z0-9][a-z0-9-]*:[ \t]*$/ { name = substr($1, 1, length($1) - 1); next }
    inside && name != "" && /^    image: / { print name, $2; name = "" }
  '
}

read_images() {
  local -n into="$1"
  local name image
  while read -r name image; do
    if known "$name" && [[ "$image" =~ $image_form ]]; then into[$name]="$image"; fi
  done
}

container_image() {
  docker inspect --type container --format '{{.Config.Image}}' "$1" 2> /dev/null
}

docker_answers() {
  local until=$(($(date +%s) + ${HUB_APPS_DOCKER_WAIT:-120}))
  until docker info > /dev/null 2>&1; do
    [ "$(date +%s)" -lt "$until" ] || return 1
    sleep "${HUB_APPS_PAUSE:-3}" || true
  done
}

keep_whole() {
  local text="$1" into="$2" fresh="$copies/.new"
  rm -f -- "$fresh" 2> /dev/null
  printf '%s\n' "$text" > "$fresh" 2> /dev/null && sync "$fresh" && mv -T -- "$fresh" "$into" && sync .
}

write_pins() {
  local app text="$ours"$'\nservices:'
  for app in "${order[@]}"; do
    [ -z "${pin[$app]:-}" ] || text+=$'\n'"  $app:"$'\n'"    image: ${pin[$app]}"
  done
  [ "$(cat "$pins" 2> /dev/null)" = "$text" ] || { keep_whole "$text" "$pins" && chmod 644 "$pins"; }
}

ready() {
  mkdir -p "$copies" && [ -d "$copies" ] && [ ! -L "$copies" ] || stop "Couldn't make $copies/, where the copies go. No app was touched."
  if [ -d .git/info ] && ! grep -qxF "$pins" .git/info/exclude 2> /dev/null; then printf '%s\n' "$pins" >> .git/info/exclude; fi
  [ -e "$copies/.gitignore" ] || printf '*\n' > "$copies/.gitignore" || stop "Couldn't write in $copies/, where the copies go. No app was touched."
}

take_turn() {
  exec 8>> "$copies/.lock" || stop "Couldn't open $copies/.lock. No app was touched."
  flock -n 8 && return
  [ "$1" = wait ] || stop "Apps are already being moved, or a backup is running. See how far a move is with: tail $log"
  echo "Apps are still being moved by a run that began earlier, or a backup is running. Waiting for that to finish. See how far a move is with: tail $log"
  flock -w "${HUB_APPS_WAIT:-7200}" 8 || stop "That still hasn't finished, so nothing was done. See how far it is with: tail $log"
}

know_images() {
  local other
  for other in compose.override.yml compose.override.yaml docker-compose.override.yml; do
    [ ! -e "$other" ] || stop "There's a file called $other here, which Docker would read in place of the one that holds the apps at their versions. Nothing was touched. Move what's in it somewhere else first."
  done
  if [ -e "$pins" ] || [ -L "$pins" ]; then
    { [ -f "$pins" ] && [ ! -L "$pins" ] && [ "$(head -n 1 "$pins")" = "$ours" ]; } || stop "$pins isn't the one this script writes, so nothing was touched. Move what's in it somewhere else first."
    read_images pin < <(images_of < "$pins")
  fi
  read_images wanted < <(images_of < docker-compose.yaml)
}

free_kb() {
  df -Pk "$1" 2> /dev/null | awk 'NR == 2 { print $4 }'
}

plain_size() {
  awk -v kb="$1" 'BEGIN { if (kb >= 1048576) printf "%.1f GB", kb / 1048576; else if (kb >= 1024) printf "%.0f MB", kb / 1024; else print "under 1 MB" }'
}

plain_time() {
  if [ "$1" -eq 1 ]; then echo "1 second"; elif [ "$1" -lt 120 ]; then echo "$1 seconds"; else echo "$((($1 + 30) / 60)) minutes"; fi
}

in_tools() {
  local how="$1"
  shift
  setsid --wait docker run --rm -i --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add FSETID --security-opt no-new-privileges:true --pull never -v "$PWD:/hub:$how" -w /hub "$tools" sh -s -- "$@" 2>> "$log"
}

pairs() {
  local folder
  for folder in ${folders[$1]}; do printf '%s\n%s\n' "$folder" "${folder//\//_}"; done
}

sums='sums() { (cd "$1" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum && find . -print0 | sort -z | xargs -0 -r stat -c "%a %u %g %F %n"); }
whole() { [ -d "$1" ] && [ -s "$2" ] && [ "$(sums "$1" | sha256sum)" = "$(sha256sum < "$2")" ]; }
'

size_kb() {
  local list
  mapfile -t list < <(pairs "$1")
  [ ${#list[@]} -gt 0 ] || { echo 0; return; }
  in_tools ro "${list[@]}" <<< 'set -e
total=0
while [ $# -gt 1 ]; do [ -d "$1" ]; total=$((total + $(du -sk "$1" | cut -f1))); shift 2; done
echo "$total"'
}

make_copy() {
  local app="$1" into="$2" list
  mapfile -t list < <(pairs "$app")
  mkdir -p "$into.part/data" && printf '%s\n' "${pin[$app]}" > "$into.part/image" || return 1
  if [ ${#list[@]} -gt 0 ]; then
    in_tools rw "$into.part" "$(id -u):$(id -g)" "${list[@]}" <<< "$sums"'set -e
umask 077
part=$1 owner=$2
shift 2
while [ $# -gt 1 ]; do
  cp -a "$1" "$part/data/$2"
  sums "$1" > "$part/files-$2.txt"
  whole "$part/data/$2" "$part/files-$2.txt"
  chown "$owner" "$part/files-$2.txt"
  shift 2
done
sync' || return 1
  fi
  sync "$into.part/image" && mv -T -- "$into.part" "$into" && sync "$copies/$app"
}

drop_parts() {
  local part
  for part in "$copies/$1"/*.part "$copies/$1"/*.back; do
    [ -d "$part" ] || continue
    in_tools rw "$part" <<< 'case "$1" in app-copies/*.part | app-copies/*.back) rm -rf -- "$1" ;; esac' || true
  done
}

copy_whole() {
  local app="$1" copy="$2" list
  mapfile -t list < <(pairs "$app")
  [ ${#list[@]} -gt 0 ] || return 0
  in_tools ro "$copy" "${list[@]}" <<< "$sums"'copy=$1
shift
while [ $# -gt 1 ]; do whole "$copy/data/$2" "$copy/files-$2.txt" || exit 3; shift 2; done'
}

ready_to_put_back() {
  local app="$1" copy="$2" list
  mapfile -t list < <(pairs "$app")
  [ ${#list[@]} -gt 0 ] || return 0
  in_tools rw "$copy" "${list[@]}" <<< "$sums"'set -e
copy=$1
shift
mkdir -p "$copy.back"
while [ $# -gt 1 ]; do
  rm -rf -- "$copy.back/$2"
  cp -a "$copy/data/$2" "$copy.back/$2"
  whole "$copy.back/$2" "$copy/files-$2.txt"
  shift 2
done
sync'
}

swap_back() {
  local app="$1" copy="$2" aside="$3" list
  mapfile -t list < <(pairs "$app")
  [ ${#list[@]} -gt 0 ] || return 0
  mkdir -p "$aside" && printf '%s\n' "$4" > "$aside/image" 2> /dev/null
  in_tools rw "$copy" "$aside" "$5" "${list[@]}" <<< "$sums"'set -e
copy=$1 aside=$2 again=$3
shift 3
while [ $# -gt 1 ]; do
  if [ "$again" = again ] && whole "$1" "$copy/files-$2.txt"; then shift 2; continue; fi
  from="$copy.back/$2"
  if [ "$again" = again ]; then
    whole "$from" "$copy/files-$2.txt" || from="$copy/data/$2"
    whole "$from" "$copy/files-$2.txt"
  fi
  [ -d "$from" ] || from="$copy/data/$2"
  [ -d "$from" ]
  if [ -e "$1" ]; then
    to="$aside/$2"
    while [ -e "$to" ]; do to="$to.more"; done
    mv -- "$1" "$to"
  fi
  mv -- "$from" "$1"
  shift 2
done
rm -rf -- "$copy.back"
sync'
}

fingers() {
  curl -sS -o /dev/null -m 10 -w '%{http_code}' "$@" 2> /dev/null
}

ask() {
  local app="$1" said code trust=(-k)
  case "$app" in
    byparr)
      if docker exec prowlarr curl -fsS -m 60 -o /dev/null http://byparr:8191/health 2> /dev/null; then echo ok; else echo "bad Prowlarr can't reach it"; return 1; fi
      ;;
    caddy)
      [ ! -r caddy/root.crt ] || trust=(--cacert caddy/root.crt)
      code=$(fingers "${trust[@]}" --resolve hub.home:443:127.0.0.1 https://hub.home/)
      [ "$code" = 200 ] || { echo "bad the hub's page didn't open through it (${code:-no answer})"; return 1; }
      code=$(fingers -H "Host: api.home" http://127.0.0.1/health)
      [ "$code" = 200 ] || [ "$code" = 401 ] || { echo "bad the hub's API didn't answer through it (${code:-no answer})"; return 1; }
      echo ok
      ;;
    *)
      said=$(docker exec api node dist/check-apps.js "$app" 2> /dev/null | head -n 1 | cat -v | cut -c1-200)
      case "$said" in
        "ok"* | unset) echo "$said" ;;
        "bad "*) echo "$said"; return 1 ;;
        *) echo "bad the hub couldn't be asked about it"; return 1 ;;
      esac
      ;;
  esac
}

fewer() {
  local one name was now
  for one in $1; do
    [[ "$one" =~ ^([a-z]+)=([0-9]+)$ ]] || continue
    name="${BASH_REMATCH[1]}" was="${BASH_REMATCH[2]}"
    now=$(tr ' ' '\n' <<< "$2" | sed -n "s/^$name=\([0-9][0-9]*\)$/\1/p" | head -n 1)
    [ -n "$now" ] || now=0
    if [ "$name" = names ]; then
      [ "$now" -ge "$was" ] || { echo "it looked up $now of the $was names it could before"; return 0; }
    elif [ "$now" -eq 0 ] && [ "$was" -gt 0 ] && [ "$name" != downloads ]; then
      echo "it came back with no $name, and had $was"
      return 0
    elif [ $((was - now)) -gt 1 ] && [ $(((was - now) * 10)) -gt "$was" ]; then
      echo "it came back with $now $name, and had $was"
      return 0
    fi
  done
  return 1
}

seen() {
  docker inspect --type container --format '{{.State.Status}} {{.RestartCount}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$1" 2> /dev/null
}

comes_up() {
  local app="$1" base="$2" until state restarts again health said last="it didn't answer"
  until=$(($(date +%s) + ${HUB_APPS_PATIENCE:-${patience[$app]}}))
  while :; do
    read -r state restarts health < <(seen "$app") || true
    if [ -z "$state" ]; then
      if docker info > /dev/null 2>&1 && [ -z "$(seen "$app")" ]; then why="its container isn't there"; return 1; fi
      last="Docker wasn't answering"
    elif [ "${restarts:-0}" -ge 3 ] || [ "$state" = exited ] || [ "$state" = dead ]; then why="it wouldn't stay up"; return 1
    elif [ "$state" = running ] && { [ "$health" = healthy ] || [ "$health" = none ] || { [ "$health" = starting ] && [[ " ${rarely_looked_at[*]} " == *" $app "* ]]; }; }; then
      if said=$(ask "$app"); then
        if last=$(fewer "$base" "$said"); then :; else
          sleep "$settle"
          read -r state again health < <(seen "$app") || true
          if [ "$state" = running ] && [ "$again" = "$restarts" ] && [ "$health" != unhealthy ] && said=$(ask "$app") && ! last=$(fewer "$base" "$said"); then why=""; return 0; fi
          [ -n "$last" ] || last="it was up, then stopped"
        fi
      else
        last="${said#bad }"
      fi
    elif [ -n "$state" ] && [ "$state" = running ]; then last="Docker's own check of it says it isn't well"
    fi
    if [ "$(date +%s)" -ge "$until" ]; then why="$last"; return 1; fi
    sleep "${HUB_APPS_PAUSE:-3}" || true
  done
}

write_job() {
  keep_whole "app=$1
phase=$2
copy=$3
old=$4
new=$5
base=$6
why=$7
at=$(date +%s)" "$job"
}

job_line() {
  sed -n "s/^$1=//p" "$job" 2> /dev/null | head -n 1
}

let_go() {
  rm -f -- "$kept_free" 2> /dev/null
}

forget_job() {
  let_go
  rm -f -- "$job" "$copies/.pins-before" 2> /dev/null
}

start_app() {
  apart docker compose up -d --no-deps --pull never "$1" >> "$log" 2>&1
}

old_starts_again() {
  docker update --restart unless-stopped "$1" >> "$log" 2>&1
  apart docker start "$1" >> "$log" 2>&1
  [ "$(seen "$1" | cut -d' ' -f1)" = running ]
}

leave_behind() {
  { grep -vxF "$1 $2" "$left_behind" 2> /dev/null; echo "$1 $2"; } > "$copies/.new-list" 2> /dev/null && mv -T -- "$copies/.new-list" "$left_behind"
}

data_is_from() {
  [ -s "$left_behind" ] || return 0
  { grep -vxF "$1 $2" "$left_behind" || true; } > "$copies/.new-list" 2> /dev/null && mv -T -- "$copies/.new-list" "$left_behind"
}

made_on() {
  docker image inspect --format '{{.Created}}' "$1" 2> /dev/null | grep -oE '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}' | grep -vE '^(0001|19)'
}

remember_back() {
  local rest
  rest=$(grep -v "^$1 " "$went_back" 2> /dev/null)
  keep_whole "${rest:+$rest
}$1 $2 $(date +%Y-%m-%dT%H:%M) $3" "$went_back" || true
}

forget_back() {
  local rest
  [ -s "$went_back" ] || return 0
  rest=$(grep -v "^$1 " "$went_back")
  if [ -n "$rest" ]; then keep_whole "$rest" "$went_back" || true; else rm -f -- "$went_back"; fi
}

put_app_back() {
  local app="$1" copy="$2" old="$3" new="$4" base="$5" reason="$6" again="${7:-}" name="${called[$1]}" aside given=no result
  let_go
  write_job "$app" returning "$copy" "$old" "$new" "$base" "$reason" || true
  if ! docker_answers; then
    say "  Docker isn't answering, so $name was left as it is. Once it does, this settles it: bash host/hub-apps.sh move $app"
    return 1
  fi
  [ -z "$(container_image "$app")" ] || again=""
  if [[ " ${in_git[*]} " != *" $app "* ]] && ! ready_to_put_back "$app" "$copy"; then
    drop_parts "$app"
    if [ -z "$again" ]; then
      copy_whole "$app" "$copy"
      result=$?
      if [ "$result" -eq 3 ]; then
        forget_job
        say "  The copy in $copy isn't as it was when it was made, so it wasn't put back. The new $name was left as it is, with its data. This one needs you or a chat to look at it."
        return 1
      elif [ "$result" -ne 0 ]; then
        say "  The copy in $copy couldn't be checked, so the new $name was left as it is. What was said is in $log. To try again: bash host/hub-apps.sh move $app"
        return 1
      fi
    fi
    given=yes
    say "  There wasn't room for a second copy, so the copy itself goes back in place."
  fi
  apart docker stop -t 60 "$app" >> "$log" 2>&1
  apart docker rm -f "$app" >> "$log" 2>&1
  if ! docker_answers || [ -n "$(container_image "$app")" ]; then
    say "  Docker wouldn't take the new $name away, so its data was left as it is. Once Docker answers again: bash host/hub-apps.sh move $app"
    return 1
  fi
  if [[ " ${in_git[*]} " != *" $app "* ]]; then
    aside="$copies/$app/$(date +%Y-%m-%d-%H%M%S)-set-aside-$(short "$new")"
    if ! swap_back "$app" "$copy" "$aside" "$new" "$again"; then
      say "  $name's old data couldn't be put back, so $name is stopped and nothing of it was deleted. The copy is in $copy. Once there's room, or whatever $log says is put right: bash host/hub-apps.sh move $app"
      return 1
    fi
    [ "$given" = no ] || mv -T -- "$copy" "$copy-put-back" 2> /dev/null
  fi
  pin[$app]="$old"
  write_pins || mv -T -- "$copies/.pins-before" "$pins"
  data_is_from "$app" "$old"
  start_app "$app"
  if comes_up "$app" "$base"; then
    forget_job
    return 0
  fi
  if [ -z "$(container_image "$app")" ]; then
    say "  $name has its old data back, but Docker wouldn't start it. What Docker said is in $log. To try again: bash host/hub-apps.sh move $app"
    return 1
  fi
  forget_job
  say "  The old $name has its old data back but isn't well either: $why. See why with: docker logs --tail 40 $app"
  return 1
}

goes_back() {
  local app="$1" copy="$2" old="$3" new="$4" base="$5" reason="$6" name="${called[$1]}"
  say "  The new $name didn't work out: $reason. Putting the old version and its copy back..."
  docker logs --tail 60 "$app" > "$copy-new-one-said.txt" 2>&1 || true
  remember_back "$app" "$new" "$reason"
  if put_app_back "$app" "$copy" "$old" "$new" "$base" "$reason" "${7:-}"; then
    say "  $name is back as it was, on $(version_of "$old"). What the new one said is in $copy-new-one-said.txt"
  fi
}

latest_copy() {
  local app="$1" but="$2" one found=""
  for one in "$copies/$app"/*/; do
    one="${one%/}"
    [[ "$one" =~ /[0-9]{4}(-[0-9]{2}){2}-[0-9]{6}-[0-9a-f]{12}$ ]] && [ -f "$one/image" ] && [ "$(cat "$one/image")" != "$but" ] || continue
    found="$one"
  done
  printf '%s' "$found"
}

is_older() {
  local asked runs
  grep -qxF "$1 $2" "$left_behind" 2> /dev/null && return 0
  asked=$(made_on "$2")
  runs=$(made_on "${pin[$1]:-}")
  [ -n "$asked" ] && [ -n "$runs" ] && [[ "$asked" < "$runs" ]]
}

stays() {
  say "${called[$1]} stays on $(version_of "${pin[$1]}"). docker-compose.yaml asks for an older version, which can't be trusted with the data this one has written.$([ -z "$(latest_copy "$1" "${pin[$1]}")" ] || echo " To have an older version back with the copy of its own data: bash host/hub-apps.sh back $1")"
}

swap_begun() {
  local app="$1" new="$2" since="${3##*/}" list each aside
  mapfile -t list < <(pairs "$app")
  [ ${#list[@]} -gt 0 ] || return 0
  for ((each = 0; each < ${#list[@]}; each += 2)); do [ -d "${list[each]}" ] || return 0; done
  for aside in "$copies/$app"/*-set-aside-"$(short "$new")"; do
    [[ "${aside##*/}" > "$since" ]] || continue
    for ((each = 1; each < ${#list[@]}; each += 2)); do [ ! -e "$aside/${list[each]}" ] || return 0; done
  done
  return 1
}

finish_cut_short() {
  [ -e "$job" ] || return 0
  local app phase copy old new base reason name now at stale=no later=no
  app=$(job_line app) phase=$(job_line phase) copy=$(job_line copy) old=$(job_line old) new=$(job_line new) base=$(job_line base) reason=$(job_line why)
  if ! known "$app" || [[ ! "$phase" =~ ^(copying|trying|returning)$ ]] || [[ ! "$copy" =~ ^$copies/$app/[0-9-]+[0-9a-f]+$ ]] || [[ ! "$old" =~ $image_form ]] || [[ ! "$new" =~ $image_form ]]; then
    stop "$job, this script's note of a move that was cut short, can't be read. Nothing was touched. It needs you or a chat to look at it."
  fi
  name="${called[$app]}"
  if ! docker_answers; then
    say "Docker isn't answering, so the move of $name that was cut short can't be settled yet."
    return 1
  fi
  now=$(container_image "$app")
  at=$(job_line at)
  [[ "$at" =~ ^[0-9]{9,11}$ ]] && [ $(($(date +%s) - at)) -lt "${HUB_APPS_STALE:-3600}" ] || stale=yes
  say "The last run was cut short while it was moving $name. Settling that first."
  if [ "$phase" = returning ] && [ "$now" = "$old" ]; then
    remember_back "$app" "$new" "${reason:-the move was cut short}"
    pin[$app]="$old"
    write_pins
    data_is_from "$app" "$old"
    old_starts_again "$app"
    forget_job
    say "  $name was already back as it was, on $(version_of "$old")."
    return 0
  fi
  if [ "$stale" = yes ] && [ "$phase" != copying ]; then
    if [ "$now" = "$new" ] || { [ -z "$now" ] && ! swap_begun "$app" "$new" "$copy"; }; then later=yes; fi
    if [ -z "$(pairs "$app")" ] || [[ " ${in_git[*]} " == *" $app "* ]]; then later=no; fi
  fi
  if [ "$later" = no ] && { [ "$phase" = returning ] || { [ "$phase" = trying ] && [ -z "$now" ]; }; }; then
    [ "$phase" = trying ] || remember_back "$app" "$new" "${reason:-the move was cut short}"
    if put_app_back "$app" "$copy" "$old" "$new" "$base" "${reason:-the move was cut short}" again; then say "  $name is back as it was, on $(version_of "$old")."; else return 1; fi
  elif [ "$later" = yes ] || { [ "$phase" = trying ] && [ "$now" = "$new" ]; }; then
    pin[$app]="$new"
    write_pins
    if [ -n "$now" ]; then
      docker update --restart unless-stopped "$app" >> "$log" 2>&1
      apart docker start "$app" >> "$log" 2>&1
    else
      start_app "$app"
    fi
    leave_behind "$app" "$old"
    [ "$stale" = no ] || base=""
    if comes_up "$app" "$base"; then
      forget_job
      forget_back "$app"
      say "  $name is on $(version_of "$new") and well."
    elif [ "$stale" = yes ]; then
      forget_job
      say "  $name is on $(version_of "$new") and isn't well: $why. That was a while ago, so its old data wasn't put back over what it's saved since. To do that: bash host/hub-apps.sh back $app"
      return 1
    else
      goes_back "$app" "$copy" "$old" "$new" "$base" "$why"
      return 1
    fi
  else
    pin[$app]="$old"
    write_pins
    data_is_from "$app" "$old"
    drop_parts "$app"
    if ! old_starts_again "$app"; then
      say "  Nothing of it had changed yet, but the old one wouldn't start. See why with: docker logs --tail 40 $app"
      return 1
    fi
    forget_job
    say "  Nothing of it had changed yet, so the old one was started again."
  fi
}

hold() {
  local app image before="${1:-}"
  local -A earlier=()
  ready
  take_turn wait
  know_images
  finish_cut_short || true
  [ -z "$before" ] || read_images earlier < <(git show "$before:docker-compose.yaml" 2> /dev/null | images_of)
  for app in "${order[@]}"; do
    [ -n "${wanted[$app]:-}" ] || stop "docker-compose.yaml has no pinned image for ${called[$app]}, so it can't be held at its version. Nothing was started or stopped."
    image=$(container_image "$app")
    if [ -n "$image" ]; then
      [[ "$image" =~ $image_form ]] || stop "${called[$app]}'s container runs from $image, which isn't one fixed version, so it can't be held there. Nothing was started or stopped."
      pin[$app]="$image"
    elif [ -z "${pin[$app]:-}" ]; then
      pin[$app]="${earlier[$app]:-${wanted[$app]}}"
    fi
  done
  write_pins || stop "Couldn't write $pins, which holds each app at its version. Nothing was started or stopped."
  local held=()
  for app in "${order[@]}"; do [ "${pin[$app]}" = "${wanted[$app]}" ] || held+=("${called[$app]}"); done
  [ ${#held[@]} -eq 0 ] || say "Held at the version they run now, so they don't all restart at once: $(listed "${held[@]}")"
}

listed() {
  local all
  printf -v all '%s, ' "$@"
  printf '%s' "${all%, }"
}

move_one() {
  local app="$1" old="${pin[$1]}" new="${wanted[$1]}" name="${called[$1]}" base size need room root began copy gone
  if [ "$(seen "$app" | cut -d' ' -f1)" != running ]; then
    say "  $name isn't running, so it was left as it is."
    return 1
  fi
  if ! base=$(ask "$app"); then
    say "  $name wasn't touched: it isn't well now, before anything was done to it (${base#bad }), so there'd be no telling whether the new one is."
    return 1
  fi
  if ! docker image inspect "$new" > /dev/null 2>&1; then
    root=$(docker info --format '{{.DockerRootDir}}' 2> /dev/null)
    room=$(free_kb "${root:-.}")
    need=$(($(docker image inspect --format '{{.Size}}' "$old" 2> /dev/null | grep -E '^[0-9]+$' || echo 0) / 1024 * 2 + spare_kb))
    if [ -n "$room" ] && [ "$room" -lt "$need" ]; then
      say "  $name wasn't touched: its new version needs about $(plain_size "$need") free to download, and there's $(plain_size "$room")."
      return 1
    fi
    say "  Downloading it. $name stays up meanwhile..."
    if ! apart docker pull --quiet "$new" >> "$log" 2>&1; then
      say "  $name wasn't touched: its new version couldn't be downloaded. What Docker said is in $log"
      return 1
    fi
  fi
  if is_older "$app" "$new"; then
    stays "$app"
    return 4
  fi
  size=$(size_kb "$app")
  room=$(free_kb "$copies")
  if [[ ! "$size" =~ ^[0-9]+$ ]] || [[ ! "$room" =~ ^[0-9]+$ ]]; then
    say "  $name wasn't touched: its data couldn't be measured, so there's no knowing whether a copy fits. What was said is in $log"
    return 1
  fi
  need=$((size * 2 + spare_kb + kept_free_kb))
  if [ "$room" -lt "$need" ]; then
    say "  $name wasn't touched: there isn't room for a copy. It needs $(plain_size "$need") free (its data twice over, and some to spare), and there's $(plain_size "$room")."
    return 1
  fi
  [ "$stopping" = no ] || return 1
  drop_parts "$app"
  while copy="$copies/$app/$(date +%Y-%m-%d-%H%M%S)-$(short "$old")"; compgen -G "$copy*" > /dev/null; do sleep 0.3; done
  if ! mkdir -p "$copies/$app" || ! fallocate -l "${kept_free_kb}K" "$kept_free" 2>> "$log" || ! cp -- "$pins" "$copies/.pins-before" || ! write_job "$app" copying "$copy" "$old" "$new" "$base"; then
    forget_job
    say "  $name wasn't touched: nothing could be written in $copies/."
    return 1
  fi
  [ -z "${meanwhile[$app]:-}" ] || say "  ${meanwhile[$app]}"
  began=$(date +%s)
  docker update --restart always "$app" >> "$log" 2>&1
  if ! apart docker stop -t 120 "$app" >> "$log" 2>&1 || ! make_copy "$app" "$copy" 2>> "$log"; then
    drop_parts "$app"
    let_go
    if ! old_starts_again "$app"; then
      say "  $name wasn't moved: a whole copy of its data couldn't be made. The old one wouldn't start again either. See why with: docker logs --tail 40 $app"
      return 3
    fi
    forget_job
    say "  $name wasn't moved: a whole copy of its data couldn't be made, so the old one was started again. It was away for $(plain_time $(($(date +%s) - began)))."
    comes_up "$app" "$base" || say "  It isn't well since, though: $why. See why with: docker logs --tail 40 $app"
    return 1
  fi
  [ -z "${folders[$app]}" ] || say "  Copied its data ($(plain_size "$size")) to $copy"
  pin[$app]="$new"
  if ! write_job "$app" trying "$copy" "$old" "$new" "$base" || ! write_pins; then
    pin[$app]="$old"
    write_pins || mv -T -- "$copies/.pins-before" "$pins"
    old_starts_again "$app"
    forget_job
    say "  $name wasn't moved: nothing more could be written in $copies/, so the old one was started again."
    return 1
  fi
  leave_behind "$app" "$old"
  if ! start_app "$app" && [ "$(container_image "$app")" != "$new" ]; then why="Docker wouldn't start it (what it said is in $log)"; else why=""; comes_up "$app" "$base"; fi
  if [ -n "$why" ]; then
    goes_back "$app" "$copy" "$old" "$new" "$base" "$why"
    [ "${pin[$app]}" = "$old" ] || return 3
    say "  It was away for $(plain_time $(($(date +%s) - began)))."
    return 2
  fi
  gone=$(($(date +%s) - began - settle))
  forget_job
  forget_back "$app"
  say "  $name is on $(version_of "$new") now (it was on $(version_of "$old")), and well$([ "$base" = unset ] && echo ". The hub has no key for it, so only that it answers was checked"). It was away for $(plain_time "$((gone > 0 ? gone : 0))")."
  if grep -qs '<AuthenticationRequired>DisabledForLocalAddresses<' "media-stack/config/$app/config.xml" && [[ " prowlarr sonarr radarr " == *" $app "* ]]; then say "$asks_more"; fi
}

move() {
  local after=no app at=0 names=() todo=() moved=() left=() waiting=() trouble=() result
  if [ "${1:-}" = --after-update ]; then after=yes; shift; fi
  for app in "$@"; do
    known "$app" || stop "There's no app called $app here. They are: ${order[*]}"
    names+=("$app")
  done
  ready
  if [ "$after" = yes ]; then take_turn wait; else take_turn now; fi
  if [ -s "$log" ] && [ "$(wc -c < "$log")" -gt 1000000 ]; then : > "$log"; fi
  note "--- $(date +%Y-%m-%dT%H:%M:%S)"
  know_images
  [ ! -e "$backup_status/backup-stopped" ] || { say "No app was touched: a backup has some of them stopped, or one was cut short. Once it's done: bash host/hub-apps.sh move"; return 0; }
  trap 'stopping=yes; say "Stopping once the app in hand is settled."' INT
  trap '' HUP PIPE
  if ! finish_cut_short; then
    say "So nothing else was moved. See how things stand with: bash host/hub-apps.sh"
    return 0
  fi
  for app in "${order[@]}"; do
    [ -n "${pin[$app]:-}" ] && [ -n "${wanted[$app]:-}" ] && [ "${pin[$app]}" != "${wanted[$app]}" ] || continue
    [ ${#names[@]} -eq 0 ] || [[ " ${names[*]} " == *" $app "* ]] || continue
    if is_older "$app" "${wanted[$app]}"; then
      stays "$app"
      continue
    fi
    if [ "$after" = yes ] && grep "^$app " "$went_back" 2> /dev/null | grep -q " $by_you\$"; then
      say "${called[$app]} stays on $(version_of "${pin[$app]}"), since you put it back. To move it: bash host/hub-apps.sh move $app"
      continue
    fi
    todo+=("$app")
  done
  if [ ${#todo[@]} -eq 0 ]; then
    say "No app has a newer version waiting."
    return 0
  fi
  if [ "$after" = yes ]; then
    for app in "${todo[@]}"; do
      if grep -qF "$app ${wanted[$app]} " "$went_back" 2> /dev/null; then
        say "${called[$app]} went back to its old version last time, so it and the ones after it wait for you. Why, and what's waiting: bash host/hub-apps.sh"
        return 0
      fi
    done
  fi
  docker image inspect "$tools" > /dev/null 2>&1 || apart docker pull --quiet "$tools" >> "$log" 2>&1 || { say "No app was touched: the image that makes the copies couldn't be downloaded. What Docker said is in $log"; return 0; }
  say "Moving ${#todo[@]} of the ready-made apps to newer versions, one at a time, each with a copy of its data first. If this window closes, it carries on by itself."
  for app in "${todo[@]}"; do
    at=$((at + 1))
    if [ "$stopping" = yes ] || [ ${#waiting[@]} -gt 0 ] || [ ${#trouble[@]} -gt 0 ]; then waiting+=("${called[$app]}"); continue; fi
    say
    say "$at of ${#todo[@]}: ${called[$app]}"
    move_one "$app"
    result=$?
    case "$result" in
      0) moved+=("${called[$app]}") ;;
      2) waiting+=("${called[$app]}") ;;
      3) trouble+=("${called[$app]}") ;;
      4) ;;
      *) if [ "$stopping" = yes ]; then waiting+=("${called[$app]}"); else left+=("${called[$app]}"); fi ;;
    esac
  done
  say
  [ ${#moved[@]} -eq 0 ] || say "On their new versions: $(listed "${moved[@]}")"
  [ ${#trouble[@]} -eq 0 ] || say "Needs you, for the reason above: $(listed "${trouble[@]}")"
  [ ${#left[@]} -eq 0 ] || say "Not touched, for the reasons above: $(listed "${left[@]}")"
  [ ${#waiting[@]} -eq 0 ] || say "Still on their old versions, and waiting for you: $(listed "${waiting[@]}")"
  [ ${#left[@]} -eq 0 ] && [ ${#waiting[@]} -eq 0 ] || say "To try them again: bash host/hub-apps.sh move (or name the ones you want: bash host/hub-apps.sh move ${todo[-1]})"
}

back() {
  local app="$1" copy old new name base answer size room need
  known "$app" || usage
  name="${called[$app]}"
  ready
  take_turn now
  know_images
  [ ! -e "$backup_status/backup-stopped" ] || stop "Nothing was touched: a backup has some apps stopped, or one was cut short."
  trap 'stopping=yes' INT
  trap '' HUP PIPE
  finish_cut_short || exit 1
  new="${pin[$app]:-}"
  copy=$(latest_copy "$app" "$new")
  [ -n "$new" ] && [ -n "$copy" ] || stop "There's no copy of $name from an older version, so there's nothing to go back to. Nothing was touched."
  old=$(cat "$copy/image")
  [[ "$old" =~ $image_form ]] || stop "$copy doesn't say which version it's from, so nothing was touched."
  docker image inspect "$old" > /dev/null 2>&1 || { echo "Downloading the old version..."; apart docker pull --quiet "$old" >> "$log" 2>&1; } || stop "The old version couldn't be downloaded, so nothing was touched. What Docker said is in $log"
  docker image inspect "$tools" > /dev/null 2>&1 || apart docker pull --quiet "$tools" >> "$log" 2>&1 || stop "The image that handles the copies couldn't be downloaded, so nothing was touched."
  if [[ " ${in_git[*]} " != *" $app "* ]]; then
    copy_whole "$app" "$copy"
    case $? in
      0) ;;
      3) stop "Nothing was touched: the copy in $copy isn't as it was when it was made (something has changed a file in it), so it can't be trusted." ;;
      *) stop "Nothing was touched: the copy in $copy couldn't be checked. What was said is in $log" ;;
    esac
  fi
  size=$(size_kb "$app")
  room=$(free_kb "$copies")
  need=$((${size:-0} + spare_kb))
  [ "${room:-0}" -ge "$need" ] || stop "Nothing was touched: this needs $(plain_size "$need") free, and there's $(plain_size "${room:-0}")."
  echo "$name goes back to $(version_of "$old"), with its data as it was at $(basename "$copy" | cut -c1-10) $(basename "$copy" | cut -c12-13):$(basename "$copy" | cut -c14-15). Anything it's saved since then won't be in it. What it has now is set aside in $copies/$app, not deleted."
  forget_early_keys
  read -r -p "Go back? [y/N] " answer || answer=""
  if [ "$answer" != y ] && [ "$answer" != Y ]; then echo "Nothing was touched."; exit 1; fi
  cp -- "$pins" "$copies/.pins-before"
  remember_back "$app" "$new" "$by_you"
  if put_app_back "$app" "$copy" "$old" "$new" "" "$by_you"; then say "$name is on $(version_of "$old") again, and well. It stays there until you run: bash host/hub-apps.sh move $app"; else exit 1; fi
}

list() {
  local app line now held
  know_images
  if [ -e "$job" ]; then
    if [ -e "$copies/.lock" ] && ! flock -n "$copies/.lock" true; then echo "Being moved right now: ${called[$(job_line app)]:-an app}. See how far it is with: tail $log"
    else echo "A move of ${called[$(job_line app)]:-an app} was cut short. To settle it and carry on: bash host/hub-apps.sh move"
    fi
    echo
  fi
  for app in "${order[@]}"; do
    now="${pin[$app]:-$(container_image "$app")}"
    line=$(printf '%-12s %s' "${called[$app]}" "$(version_of "${now:-none}")")
    held=$(sed -n "s/^$app //p" "$went_back" 2> /dev/null | tail -n 1)
    if [ -n "$now" ] && [ -n "${wanted[$app]:-}" ] && [ "$now" != "${wanted[$app]}" ]; then
      if is_older "$app" "${wanted[$app]}"; then line+=", newer than docker-compose.yaml asks for, as its data belongs to this one"
      elif [ -n "$held" ] && { [ "${held%% *}" = "${wanted[$app]}" ] || [[ "$held" == *" $by_you" ]]; }; then
        held="${held#* }"
        line+=", with $(short "${wanted[$app]}") waiting. It went back on ${held%% *}: ${held#* }"
      else line+=", with $(short "${wanted[$app]}") waiting"
      fi
    fi
    echo "$line"
  done
  echo
  if compgen -G "$copies/*/*/image" > /dev/null; then
    echo "Copies of their data from before each move ($copies/, never deleted by themselves):"
    for line in "$copies"/*/*/image; do echo "  $(dirname "$line")"; done
  else
    echo "No copies yet: each app's data is copied to $copies/ just before its version moves."
  fi
}

case "${1:-list}" in
  list) [ $# -le 1 ] || usage; list ;;
  hold) [ $# -le 2 ] || usage; hold "${2:-}" ;;
  move) shift; move "$@" ;;
  back) [ $# -eq 2 ] || usage; back "$2" ;;
  *) usage ;;
esac
