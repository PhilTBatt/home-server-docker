#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
script="${HUB_APPS_SCRIPT:-$here/hub-apps.sh}"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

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

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
box="$WORLD/containers"
folder_of() {
  case "$1" in
    kuma) echo kuma/data ;;
    adguard) echo adguard/conf ;;
    caddy) echo caddy/data ;;
    jellyfin) echo jellyfin/config ;;
    homepage) echo homepage/config ;;
    byparr) echo ;;
    *) echo "media-stack/config/$1" ;;
  esac
}
image_wanted() {
  local file found=""
  for file in docker-compose.yaml docker-compose.override.yaml; do
    [ ! -e "$file" ] || found=$(awk -v name="  $1:" '/^  [a-z]/ { on = ($0 == name) } on && /^    image:/ { print $2 }' "$file" | grep . || echo "$found")
  done
  echo "$found"
}
way_of() {
  sed -n "s/^$(cat "$box/$1/image" | sed 's/.*@sha256://') //p" "$WORLD/ways" | head -n 1
}
begin() {
  local way folder schema=0
  way=$(way_of "$1")
  folder=$(folder_of "$1")
  echo running > "$box/$1/state"
  echo 0 > "$box/$1/restarts"
  [ -z "$folder" ] || schema=$(sed -n 's/^schema=//p' "$folder/db" 2> /dev/null)
  if [[ "$(cat "$box/$1/image")" == *@sha256:a* ]]; then
    if [ "${schema:-1}" -gt 1 ]; then echo exited > "$box/$1/state"; fi
  elif [ -n "$folder" ]; then
    sed -i 's/^schema=.*/schema=2/' "$folder/db"
    [ "$way" != empties ] || sed -i 's/^things=.*/things=0/' "$folder/db"
    [ "$way" != loses ] || sed -i 's/^things=.*/things=3/' "$folder/db"
    echo made by the new one > "$folder/extra"
  fi
  [ "$way" != crash ] || echo exited > "$box/$1/state"
}
if [ -s "$WORLD/down" ]; then
  left=$(($(cat "$WORLD/down") - 1))
  if [ "$left" -gt 0 ]; then echo "$left" > "$WORLD/down"; else rm -f "$WORLD/down"; fi
  exit 1
fi
if [ -n "${DOWN_AFTER:-}" ] && [[ "$*" == $DOWN_AFTER ]] && [ ! -e "$WORLD/was-down" ]; then touch "$WORLD/was-down"; echo "$DOWN_FOR" > "$WORLD/down"; fi
echo "docker $*" >> "$WORLD/log"
[[ "$*" != "stop -t "* ]] || echo "room kept free: $([ -s app-copies/.kept-free ] && echo yes || echo no)" >> "$WORLD/log"
[ -z "${KILL_ON:-}" ] || [[ "$*" != $KILL_ON ]] || { kill -9 "$(cat "$WORLD/pid")"; exit 1; }
[ -z "${SIGNAL_ON:-}" ] || [[ "$*" != $SIGNAL_ON ]] || kill -"$SIGNAL" "$(cat "$WORLD/pid")"
[ -z "${DOCKER_FAIL:-}" ] || [[ "$*" != $DOCKER_FAIL ]] || exit 1
name="${!#}"
case "$*" in
  "inspect --type container --format {{.Config.Image}} "*) cat "$box/$name/image" 2> /dev/null ;;
  "inspect --type container --format {{.State.Status}} "*)
    [ -d "$box/$name" ] || exit 1
    if [ "$(way_of "$name")" = flaps ]; then echo $(($(cat "$box/$name/restarts") + 1)) > "$box/$name/restarts"; fi
    health=none
    [ "$(way_of "$name")" != unwell ] || health=unhealthy
    echo "$(cat "$box/$name/state") $(cat "$box/$name/restarts") $health"
    ;;
  "image inspect --format {{index .Config.Labels"*) case "$name" in *@sha256:a*) echo "1.$(expr "$name" : '.*@sha256:a*\([0-9]\)')" ;; *) echo 2.0 ;; esac ;;
  "image inspect --format {{.Size}}"*) echo 1024 ;;
  "image inspect --format {{.Created}}"*)
    grep -qxF "$name" "$WORLD/images" && [ ! -e "$WORLD/undated" ] || exit 1
    case "$name" in *@sha256:a*) echo 2026-06-01T10:00:00.5Z ;; *@sha256:b*) echo 2026-10-01T10:00:00Z ;; *) echo 2026-08-01T10:00:00Z ;; esac
    ;;
  info) ;;
  "image inspect "*) grep -qxF "$name" "$WORLD/images" ;;
  "info --format"*) echo / ;;
  "pull --quiet "*) echo "$name" >> "$WORLD/images" ;;
  "update --restart "*) echo "$3" > "$box/$name/policy" ;;
  "stop -t "*) echo exited > "$box/$name/state" ;;
  "start "*) [ -d "$box/$name" ] && begin "$name" ;;
  "rm -f "*) rm -rf "$box/$name" ;;
  "logs --tail "*) echo "what it said" ;;
  "compose up -d --no-deps --pull never "*)
    image=$(image_wanted "$name")
    mkdir -p "$box/$name"
    echo "$image" > "$box/$name/image"
    echo unless-stopped > "$box/$name/policy"
    begin "$name"
    ;;
  "run --rm -i --network none "*)
    while [ "$1" != -- ]; do shift; done
    shift
    PATH="$WORLD/tools:$PATH" sh -s -- "$@"
    ;;
  "exec prowlarr curl "*) [ "$(cat "$box/byparr/state")" = running ] ;;
  "exec api node dist/check-apps.js "*)
    way=$(way_of "$name")
    [ "$(cat "$box/$name/state" 2> /dev/null)" = running ] && [ "$way" != deaf ] || { echo "bad $name isn't answering"; exit 1; }
    folder=$(folder_of "$name")
    if [ -e "$WORLD/unset" ]; then echo unset; exit 0; fi
    names=2
    [ "$way" != forgets ] || names=1
    if [ "$name" = adguard ]; then echo "ok names=$names devices=4"; else echo "ok things=$(sed -n 's/^things=//p' "$folder/db")"; fi
    ;;
  *) echo "the pretend docker doesn't know: $*" >&2; exit 9 ;;
esac
FAKE
cat > "$work/bin/curl" <<'FAKE'
#!/bin/bash
echo "curl $*" >> "$WORLD/log"
[ "$(cat "$WORLD/containers/caddy/state")" = running ] && printf 200 || printf 000
FAKE
chmod +x "$work/bin/docker" "$work/bin/curl"

apps=(seerr homepage kuma byparr prowlarr sonarr radarr qbittorrent adguard caddy jellyfin)
folders=(media-stack/config/seerr homepage/config kuma/data media-stack/config/prowlarr media-stack/config/sonarr media-stack/config/radarr media-stack/config/qbittorrent adguard/work adguard/conf caddy/data caddy/config jellyfin/config)
old_of() { printf 'example/%s:latest@sha256:%s1%s' "$1" "$(printf 'a%.0s' $(seq 50))" "0000000000000"; }
new_of() { printf 'example/%s:latest@sha256:%s%s' "$1" "$(printf 'b%.0s' $(seq 50))" "$(printf '%014d' "$(($(printf '%s' "$1" | cksum | cut -d' ' -f1) % 1000000))")"; }

compose() {
  local app
  echo "services:"
  for app in "${apps[@]}"; do
    if [[ " $* " == *" $app "* ]]; then printf '  %s:\n    image: %s\n' "$app" "$(new_of "$app")"; else printf '  %s:\n    image: %s\n' "$app" "$(old_of "$app")"; fi
  done
}

fresh() {
  local app folder
  cd "$work" || exit 1
  rm -rf "$work/world" "$work/hub"
  mkdir -p "$work/world/containers" "$work/world/tools" "$work/hub/host" "$work/status"
  rm -f "$work/status/backup-stopped"
  cp "$script" "$work/hub/host/hub-apps.sh"
  cd "$work/hub" || exit 1
  for folder in "${folders[@]}"; do
    mkdir -p "$folder/deep"
    printf 'schema=1\nthings=40\n' > "$folder/db"
    echo "a file with an odd name" > "$folder/deep/what's this (1).txt"
    chmod 640 "$folder/db"
    ln -s db "$folder/link"
  done
  mkdir -p media/library
  echo film > media/library/film.mkv
  : > "$work/world/ways"
  sed -n 's/^tools=//p' "$script" > "$work/world/images"
  for app in "${apps[@]}"; do
    mkdir -p "$work/world/containers/$app"
    old_of "$app" > "$work/world/containers/$app/image"
    old_of "$app" >> "$work/world/images"
    echo >> "$work/world/images"
    echo running > "$work/world/containers/$app/state"
    echo 0 > "$work/world/containers/$app/restarts"
    echo unless-stopped > "$work/world/containers/$app/policy"
  done
  compose "$@" > docker-compose.yaml
  : > "$work/world/log"
}

way() {
  echo "$(new_of "$1" | sed 's/.*@sha256://') $2" >> "$work/world/ways"
}

run() {
  (
    cd "$work/hub" || exit 1
    export WORLD="$work/world" PATH="$work/bin:$PATH" HUB_APPS_SPARE_KB="${SPARE:-0}" HUB_APPS_SETTLE=0 HUB_APPS_PAUSE=0.05 HUB_APPS_PATIENCE="${PATIENCE:-1}" HUB_APPS_WAIT="${WAIT:-1}" HUB_APPS_DOCKER_WAIT="${DOCKER_WAIT:-2}" HOME_HUB_BACKUP_STATUS="$work/status"
    printf '%b' "${ANSWERS:-}" | bash -c 'echo $$ > "$WORLD/pid"; exec bash host/hub-apps.sh "$@"' run "$@" 2>&1
  )
}

runs() { sed 's/.*@sha256:\(.\).*/\1/; s/a/old/; s/b/new/' "$work/world/containers/$1/image" 2> /dev/null || echo gone; }
state() { cat "$work/world/containers/$1/state" 2> /dev/null || echo gone; }
pinned() { awk -v name="  $1:" '/^  [a-z]/ { on = ($0 == name) } on && /^    image:/ { print $2 }' "$work/hub/docker-compose.override.yaml" | sed 's/.*@sha256:\(.\).*/\1/; s/a/old/; s/b/new/'; }
db() { paste -sd' ' "$work/hub/$1/db" 2> /dev/null; }
did() { grep -E "$1" "$work/world/log" | sed 's/^docker //'; }
fingerprint() { (cd "$1" && find . -type f -exec sha256sum {} + | LC_ALL=C sort && find . -exec stat -c '%a %u %g %F %n' {} + | LC_ALL=C sort) | sha256sum; }

fresh seerr radarr
before=$(fingerprint "$work/hub/media-stack/config/radarr")
output=$(run hold)
check "holding pins every app at the version it runs, whatever docker-compose.yaml asks for" "$(for app in "${apps[@]}"; do echo old; done)" "$(for app in "${apps[@]}"; do pinned "$app"; done)"
check "and starts, stops and copies nothing" "" "$(did ' (stop|start|run|compose|pull|update|rm) ')"
check_has "it says which are held" "Held at the version they run now, so they don't all restart at once: Seerr, Radarr" "$output"
output=$(run move --after-update)
check "the ones with a newer version move, one at a time and in order" "compose up -d --no-deps --pull never seerr
compose up -d --no-deps --pull never radarr" "$(did 'compose up')"
check "each is stopped, copied and only then started new" "update --restart always radarr|stop -t 120 radarr|copy|copy done|compose up -d --no-deps --pull never radarr" "$(sed -n '/restart always radarr/,/up -d --no-deps --pull never radarr/p' "$work/world/log" | sed 's/^docker //; /^inspect/d; /^room kept/d; s/^run .*/copy/' | uniq | sed 's/^copy$/copy|copy done/' | paste -sd'|')"
check "it's downloaded before it's stopped, so it's away only for the copy and the start" "yes" "$([ "$(grep -n "pull --quiet $(new_of radarr)" "$work/world/log" | cut -d: -f1)" -lt "$(grep -n 'stop -t 120 radarr' "$work/world/log" | cut -d: -f1)" ] && echo yes)"
copy=$(echo "$work/hub/app-copies/radarr/"*/)
check "the copy is the app's folder as it was, byte for byte, with its owners, rights and links" "$before" "$(fingerprint "$copy/data/media-stack_config_radarr")"
check "with the old version it belongs to beside it" "$(old_of radarr)" "$(cat "$copy/image")"
check "the new version has the live data, and is held there from now on" "new|schema=2 things=40|new" "$(runs radarr)|$(db media-stack/config/radarr)|$(pinned radarr)"
check "the others weren't touched" "old|unless-stopped|old" "$(runs sonarr)|$(cat "$work/world/containers/sonarr/policy")|$(pinned sonarr)"
check_has "it says what moved, from what to what, and for how long it was away" "Radarr is on 2.0 now (it was on 1.1), and well. It was away for" "$output"
check "nothing is left of the work in hand" "" "$(ls -A "$work/hub/app-copies" | grep -E '^\.(now|pins-before|kept-free|new)$'; ls "$work/hub/app-copies/radarr" | grep -E 'part|back')"
check "the copies keep themselves out of git, even once this repo's own line for it is gone" "*" "$(cat "$work/hub/app-copies/.gitignore")"
check "only the owner can open them" "700" "$(stat -c %a "$work/hub/app-copies")"
check "a second run has nothing to do, and touches nothing" "No app has a newer version waiting.|" "$(: > "$work/world/log"; run move)|$(did ' (stop|start|run|compose|pull|update|rm) ')"

fresh "${apps[@]}"
run hold > /dev/null
output=$(run move --after-update)
check "all eleven go Seerr first, then the small ones, the download apps, AdGuard, Caddy, and Jellyfin last" "seerr homepage kuma byparr prowlarr sonarr radarr qbittorrent adguard caddy jellyfin" "$(did 'compose up' | sed 's/.* //' | paste -sd' ')"
check "AdGuard's two folders and Caddy's two are both copied" "adguard_conf adguard_work caddy_config caddy_data" "$(ls "$work/hub/app-copies/adguard/"*/data "$work/hub/app-copies/caddy/"*/data | grep _ | LC_ALL=C sort | paste -sd' ')"
check "nothing it runs is ever given the media folder" "" "$(did 'media/|/media')"
check "it says what's away before AdGuard and Caddy go" "2" "$(grep -c "While it's away" <<< "$output")"

fresh seerr radarr adguard jellyfin
way radarr crash
run hold > /dev/null
output=$(run move --after-update)
code=$?
check "a new version that won't stay up goes back to the old one with its own data, and the update carries on" "0|old|running|schema=1 things=40|old" "$code|$(runs radarr)|$(state radarr)|$(db media-stack/config/radarr)|$(pinned radarr)"
check "what the new one had written is set aside, not deleted" "schema=2 things=40" "$(paste -sd' ' "$work/hub/app-copies/radarr/"*-set-aside-*/media-stack_config_radarr/db)"
check "the copy is still there too" "schema=1 things=40" "$(paste -sd' ' "$work/hub/app-copies/radarr/"*[0-9a-f]/data/media-stack_config_radarr/db)"
check "the ones before it stay moved, and the ones after it wait" "new old old" "$(runs seerr) $(runs adguard) $(runs jellyfin)"
check "nothing of the ones that wait was touched" "" "$(did '(stop|compose up|update).*(adguard|jellyfin)')"
check "some room is kept free while an app moves, and given up to put it back with, in case the disk has filled" "yes no" "$(grep -A1 -E 'stop -t (120|60) radarr' "$work/world/log" | sed -n 's/^room kept free: //p' | paste -sd' ')"
check_has "it says which went back and why" "The new Radarr didn't work out: it wouldn't stay up." "$output"
check_has "and which wait" "Still on their old versions, and waiting for you: Radarr, AdGuard, Jellyfin" "$output"
: > "$work/world/log"
output=$(run move --after-update)
check "the next update doesn't try the one that went back again, or any after it, by itself" "Radarr went back to its old version last time, so it and the ones after it wait for you. Why, and what's waiting: bash host/hub-apps.sh|" "$output|$(did 'stop|compose up')"
check_has "the list says so too" "waiting. It went back on" "$(run list | grep Radarr)"
run move adguard jellyfin > /dev/null
check "naming the others moves them past it" "old new new" "$(runs radarr) $(runs adguard) $(runs jellyfin)"
: > "$work/world/ways"
run move > /dev/null
check "asked by hand it's tried again, and once it's well it's forgotten that it went back" "new|" "$(runs radarr)|$(grep radarr "$work/hub/app-copies/.went-back" 2> /dev/null)"

for case in "deaf|radarr isn't answering" "loses|it came back with 3 things, and had 40" "unwell|Docker's own check of it says it isn't well" "flaps|it"; do
  fresh radarr
  way radarr "${case%%|*}"
  run hold > /dev/null
  output=$(run move)
  check "a new version that ${case%%|*} goes back" "old|schema=1 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"
  check_has "and why is said (${case%%|*})" "The new Radarr didn't work out: ${case#*|}" "$output"
done

fresh adguard
way adguard forgets
run hold > /dev/null
output=$(run move)
check_has "AdGuard goes back if it looks up even one name fewer" "The new AdGuard didn't work out: it looked up 1 of the 2 names it could before." "$output"
check "with both its folders" "old|schema=1 things=40|schema=1 things=40" "$(runs adguard)|$(db adguard/conf)|$(db adguard/work)"

fresh homepage
way homepage crash
echo "mine: yes" > "$work/hub/homepage/config/services.yaml"
run hold > /dev/null
run move > /dev/null
check "Homepage goes back by its version alone, since its settings are git's" "old|yes|" "$(runs homepage)|$(sed -n 's/^mine: //p' "$work/hub/homepage/config/services.yaml")|$(ls "$work/hub/app-copies/homepage" | grep aside)"

untouched() {
  check "$1" "old|running|schema=1 things=40|" "$(runs radarr)|$(state radarr)|$(db media-stack/config/radarr)|$(did "(stop -t|compose up).*radarr")"
}

fresh radarr
run hold > /dev/null
output=$(SPARE=999999999999 run move)
untouched "with no room for a copy, the app isn't touched"
check_has "and it says how much is missing" "Radarr wasn't touched: its new version needs about" "$output"
new_of radarr >> "$work/world/images"
output=$(SPARE=999999999999 run move)
untouched "nor with no room once it's downloaded"
check_has "which it says is about the copy" "Radarr wasn't touched: there isn't room for a copy." "$output"

fresh radarr
run hold > /dev/null
output=$(DOCKER_FAIL="pull --quiet *" run move)
untouched "with no download, the app isn't touched"
check_has "and it says so" "Radarr wasn't touched: its new version couldn't be downloaded." "$output"

fresh radarr kuma
echo exited > "$work/world/containers/radarr/state"
run hold > /dev/null
output=$(run move)
check_has "one that isn't running is said to be, not called unwell" "Radarr isn't running, so it was left as it is." "$output"
check "one you've stopped yourself is left stopped, and the others carry on" "old|exited|new" "$(runs radarr)|$(state radarr)|$(runs kuma)"

fresh radarr kuma
run hold > /dev/null
output=$(DOCKER_FAIL="exec api node dist/check-apps.js radarr" run move)
untouched "one that isn't well to begin with isn't touched"
check_has "since nothing could be told from it after" "there'd be no telling whether the new one is" "$output"

for harm in "cp|echo broken >> \"\${!#}/db\"" "cp|rm -f \"\${!#}/link\"" "cp|chmod 600 \"\${!#}/db\""; do
  fresh radarr
  printf '#!/bin/bash\n/bin/cp "$@"\n%s\n' "${harm#*|}" > "$work/world/tools/cp"
  chmod +x "$work/world/tools/cp"
  run hold > /dev/null
  output=$(run move)
  check "a copy that isn't whole is thrown away, and the old one started again (${harm#*|})" "old|running|unless-stopped|schema=1 things=40|" "$(runs radarr)|$(state radarr)|$(cat "$work/world/containers/radarr/policy")|$(db media-stack/config/radarr)|$(ls "$work/hub/app-copies/radarr")"
  check "with nothing new started" "" "$(did 'compose up')"
  check_has "and it says so" "Radarr wasn't moved: a whole copy of its data couldn't be made, so the old one was started again." "$output"
done

fresh radarr
way radarr crash
printf '#!/bin/bash\n[[ "$*" != *.back/* ]] || exit 1\n/bin/cp "$@"\n' > "$work/world/tools/cp"
chmod +x "$work/world/tools/cp"
run hold > /dev/null
output=$(run move)
check "with no room for a second copy, the copy itself goes back in place" "old|running|schema=1 things=40|1" "$(runs radarr)|$(state radarr)|$(db media-stack/config/radarr)|$(ls "$work/hub/app-copies/radarr" | grep -c put-back)"

fresh radarr
way radarr crash
run hold > /dev/null
printf '#!/bin/bash\n[[ "$*" != *.back/* ]] || { echo bad >> "$(ls -d app-copies/radarr/*[0-9a-f])/data/media-stack_config_radarr/db"; exit 1; }\n/bin/cp "$@"\n' > "$work/world/tools/cp"
chmod +x "$work/world/tools/cp"
output=$(run move)
check_has "a copy that's been changed since isn't put back" "isn't as it was when it was made, so it wasn't put back." "$output"
check "and the live data is left alone" "schema=2 things=40" "$(db media-stack/config/radarr)"

fresh radarr
run hold > /dev/null
run move > /dev/null
compose > "$work/hub/docker-compose.yaml"
: > "$work/world/log"
output=$(run hold; run move --after-update)
check "taken back out of docker-compose.yaml, the app stays on the version its data belongs to" "new|new|schema=2 things=40|" "$(runs radarr)|$(pinned radarr)|$(db media-stack/config/radarr)|$(did 'stop|compose up')"
check_has "and it says how to go back properly" "To have an older version back with the copy of its own data: bash host/hub-apps.sh back radarr" "$output"
output=$(ANSWERS='n\n' run back radarr)
check "going back asks first" "new|Nothing was touched." "$(runs radarr)|$(tail -n 1 <<< "$output" | sed 's/.*Nothing/Nothing/')"
cat > "$work/typed-early.py" << 'PY'
import os, pty, sys

child, terminal = pty.fork()
if child == 0:
    os.execvp("bash", ["bash", "host/hub-apps.sh", "back", "radarr"])
os.write(terminal, b"y\n")
said = b""
answered = False
while True:
    try:
        said += os.read(terminal, 65536)
    except OSError:
        break
    if not answered and b"Go back?" in said:
        answered = True
        os.write(terminal, b"n\n")
os.waitpid(child, 0)
sys.stdout.buffer.write(said.replace(b"\r", b""))
PY
output=$(cd "$work/hub" && WORLD="$work/world" PATH="$work/bin:$PATH" HUB_APPS_SPARE_KB=0 HUB_APPS_SETTLE=0 HUB_APPS_PAUSE=0.05 HUB_APPS_PATIENCE=1 HUB_APPS_WAIT=1 HUB_APPS_DOCKER_WAIT=2 HOME_HUB_BACKUP_STATUS="$work/status" python3 -I "$work/typed-early.py" 2>&1)
check "a y typed before it asks isn't taken for the answer" "new|1" "$(runs radarr)|$(grep -c 'Nothing was touched.' <<< "$output")"
output=$(ANSWERS='y\n' run back radarr)
check "going back is the old version and its own data together, and what it had is kept" "old|old|schema=1 things=40|schema=2 things=40" "$(runs radarr)|$(pinned radarr)|$(db media-stack/config/radarr)|$(paste -sd' ' "$work/hub/app-copies/radarr/"*-set-aside-*/media-stack_config_radarr/db)"
compose radarr > "$work/hub/docker-compose.yaml"
check "and no update moves it again by itself, or holds the others up for it" "Radarr stays on 1.1, since you put it back. To move it: bash host/hub-apps.sh move radarr
No app has a newer version waiting." "$(run move --after-update)"
run move radarr > /dev/null
check "only you do" "new" "$(runs radarr)"
for one in "$work/hub/app-copies/radarr/"*[0-9a-f]/data/*/db; do echo touched >> "$one"; done
: > "$work/world/log"
output=$(ANSWERS='y\n' run back radarr)
check "a copy something has changed is refused before anything is stopped" "new|" "$(runs radarr)|$(did 'stop|rm -f')"
check_has "and that's what it says" "so it can't be trusted" "$output"
check "an app with no copy has nothing to go back to" "There's no copy of Seerr from an older version, so there's nothing to go back to. Nothing was touched." "$(run back seerr)"

fresh radarr kuma
run hold > /dev/null
KILL_ON="stop -t 120 radarr" run move radarr > /dev/null 2>&1
check "cut off as it stops the old one, Docker itself starts the old one again after a restart" "always" "$(cat "$work/world/containers/radarr/policy")"
echo exited > "$work/world/containers/radarr/state"
check_has "the list says it was cut short" "A move of Radarr was cut short." "$(run list)"
output=$(run hold)
check "the next update settles it first: the old one is up, with its data and its usual rules" "old|running|unless-stopped|schema=1 things=40" "$(runs radarr)|$(state radarr)|$(cat "$work/world/containers/radarr/policy")|$(db media-stack/config/radarr)"
run move > /dev/null
check "and then moves it" "new new" "$(runs radarr) $(runs kuma)"

cut_trying() {
  fresh radarr
  [ -z "${1:-}" ] || way radarr "$1"
  run hold > /dev/null
  sed 's/^  leave_behind "$app" "$old"$/&\n  start_app "$app"\n  kill -9 $$/' "$script" > "$work/hub/host/hub-apps.sh"
  run move radarr > /dev/null 2>&1
  cp "$script" "$work/hub/host/hub-apps.sh"
}
cut_trying
check "cut off with the new one just started, the note says so" "trying" "$(sed -n 's/^phase=//p' "$work/hub/app-copies/.now")"
output=$(run hold)
check "the next run looks at it, and keeps it if it's well" "new|new|" "$(runs radarr)|$(pinned radarr)|$(ls -A "$work/hub/app-copies" | grep now)"
cut_trying crash
output=$(run hold)
check "or puts the old one and its copy back if it isn't" "old|old|schema=1 things=40" "$(runs radarr)|$(pinned radarr)|$(db media-stack/config/radarr)"

for at in "app-copies\/radarr" "rm -rf -- \"\$copy.back\"\$"; do
  fresh radarr
  way radarr crash
  run hold > /dev/null
  sed "s/^  pin\[\$app\]=\"\$old\"\$/  [ \"\${4:-}\" = again ] || kill -9 \$\$\n&/" "$script" | awk -v at="$at" 'at ~ /back/ { print; next } /^  mkdir -p "\$aside" && / && !done { print "  kill -9 $$"; done = 1 } { print }' > "$work/hub/host/hub-apps.sh"
  run move radarr > /dev/null 2>&1
  cp "$script" "$work/hub/host/hub-apps.sh"
  check "cut off while it was being put back, nothing of it runs" "gone|returning" "$(state radarr)|$(sed -n 's/^phase=//p' "$work/hub/app-copies/.now")"
  output=$(run hold)
  check "the next run finishes putting it back" "old|old|running|schema=1 things=40|schema=2 things=40" "$(runs radarr)|$(pinned radarr)|$(state radarr)|$(db media-stack/config/radarr)|$(paste -sd' ' "$work/hub/app-copies/radarr/"*-set-aside-*/media-stack_config_radarr/db 2> /dev/null)"
done

fresh adguard
way adguard crash
run hold > /dev/null
sed 's/^  mv -- "$from" "$1"$/&\n  kill -9 $PPID/' "$script" > "$work/hub/host/hub-apps.sh"
run move adguard > /dev/null 2>&1
cp "$script" "$work/hub/host/hub-apps.sh"
[ -e "$work/hub/app-copies/.now" ] || echo "FAIL: the cut between AdGuard's two folders didn't happen"
run hold > /dev/null
check "cut off between an app's two folders, the one already back is left there" "old|schema=1 things=40|schema=1 things=40|0" "$(runs adguard)|$(db adguard/conf)|$(db adguard/work)|$(find "$work/hub/app-copies/adguard" -name '*.more' | grep -c .)"

fresh seerr kuma radarr
run hold > /dev/null
output=$(SIGNAL=INT SIGNAL_ON="stop -t 120 kuma" run move --after-update)
check "Ctrl+C finishes the app in hand and leaves the rest waiting, and the update isn't taken for a failure" "0|new new old" "$?|$(runs seerr) $(runs kuma) $(runs radarr)"
fresh seerr kuma radarr
run hold > /dev/null
output=$(SIGNAL=HUP SIGNAL_ON="stop -t 120 kuma" run move --after-update)
check "a closed window stops nothing" "new new new" "$(runs seerr) $(runs kuma) $(runs radarr)"

fresh radarr
run hold > /dev/null
touch "$work/status/backup-stopped"
output=$(run move)
untouched "nothing moves while a backup has apps stopped"
check_has "and it says why" "a backup has some of them stopped" "$output"

fresh radarr
run hold > /dev/null
(exec 8>> "$work/hub/app-copies/.lock"; flock 8; output=$(run move); echo "$?|$output" > "$work/second"; output=$(run move --after-update); echo "$?" >> "$work/second")
check_has "two runs can't move apps at once" "1|Apps are already being moved" "$(cat "$work/second")"
untouched "and the second one touches nothing"

fresh radarr
echo "services:" > "$work/hub/docker-compose.override.yaml"
check_has "a docker-compose.override.yaml of your own is never written over" "isn't the one this script writes, so nothing was touched" "$(run hold)"
run hold > /dev/null
check "and the update stops there" "1|services:" "$?|$(cat "$work/hub/docker-compose.override.yaml")"
fresh radarr
touch "$work/hub/compose.override.yaml"
run hold > /dev/null
check "nor is one Docker would read in its place let by" "1" "$?"
fresh radarr
echo "example/radarr:latest" > "$work/world/containers/radarr/image"
run hold > /dev/null
check "an app that runs from no fixed version can't be held, so the update stops" "1" "$?"

fresh radarr
touch "$work/world/unset"
run hold > /dev/null
check_has "an app the hub has no key for says only that it answers was checked" "The hub has no key for it, so only that it answers was checked" "$(run move)"
check "an app that isn't one is refused" "There's no app called beszel here. They are: ${apps[*]}" "$(run move beszel)"

middle() { printf 'example/%s:latest@sha256:%s' "$1" "$(printf 'c%.0s' $(seq 64))"; }
ask_middle() { sed -i "s#^    image: example/radarr:.*#    image: $(middle radarr)#" "$work/hub/docker-compose.yaml"; }

fresh radarr
run hold > /dev/null
run move > /dev/null
rm -rf "$work/hub/app-copies/radarr"
compose > "$work/hub/docker-compose.yaml"
sed -i "\#$(old_of radarr)#d" "$work/world/images"
output=$(run move)
check "with its copies deleted, an older version still isn't started on newer data" "new|schema=2 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"
check "and it doesn't offer a way back there isn't" "" "$(grep -o 'bash host/hub-apps.sh back' <<< "$output")"
rm -f "$work/hub/app-copies/.left-behind"
echo "$(old_of radarr)" >> "$work/world/images"
run move > /dev/null
check "nor with its notes deleted too, going by which was built first" "new|schema=2 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"
ask_middle
: > "$work/world/log"
output=$(run move)
check "nor is a version in between that was never run here" "new|" "$(runs radarr)|$(did 'stop|compose up')"
check_has "and it says why" "Radarr stays on 2.0. docker-compose.yaml asks for an older version" "$output"

fresh radarr
touch "$work/world/undated"
run hold > /dev/null
run move > /dev/null
rm -rf "$work/hub/app-copies/radarr"
compose > "$work/hub/docker-compose.yaml"
: > "$work/world/log"
run move > /dev/null
check "nor by the notes alone, when the builds carry no date" "new|schema=2 things=40|" "$(runs radarr)|$(db media-stack/config/radarr)|$(did 'stop|compose up')"

fresh radarr
printf '#!/bin/bash\nif [ "$1" = +%%Y-%%m-%%d-%%H%%M%%S ] && [ ! -e "$WORLD/later" ]; then touch "$WORLD/later"; echo 2026-12-29-050000; else exec /bin/date "$@"; fi\n' > "$work/bin/date"
chmod +x "$work/bin/date"
mkdir -p "$work/hub/app-copies/radarr/2026-12-29-050000-aaaaaaaaaaaa/data"
run hold > /dev/null
run move > /dev/null
rm -f "$work/bin/date"
check "a copy never goes by the name of one that's already there" "new|2" "$(runs radarr)|$(ls "$work/hub/app-copies/radarr" | grep -c aaaaaaaaaaaa)"

stale_note() {
  fresh radarr
  way radarr crash
  run hold > /dev/null
  run move > /dev/null
  copy=$(cd "$work/hub" && ls -d app-copies/radarr/*[0-9a-f] | head -n 1)
  printf 'app=radarr\nphase=%s\ncopy=%s\nold=%s\nnew=%s\nbase=ok things=40\nwhy=it would not stay up\nat=%s\n' "$1" "$copy" "$(old_of radarr)" "$(new_of radarr)" "$2" > "$work/hub/app-copies/.now"
}
stale_note returning "$(date +%s)"
printf 'schema=1\nthings=75\n' > "$work/hub/media-stack/config/radarr/db"
output=$(run hold)
check "a note left after an app was already back never puts the copy over what it's saved since" "old|running|schema=1 things=75|" "$(runs radarr)|$(state radarr)|$(db media-stack/config/radarr)|$(ls -A "$work/hub/app-copies" | grep now)"
fresh radarr
run hold > /dev/null
run move > /dev/null
way radarr deaf
copy=$(cd "$work/hub" && ls -d app-copies/radarr/*[0-9a-f] | head -n 1)
printf 'app=radarr\nphase=trying\ncopy=%s\nold=%s\nnew=%s\nbase=ok things=40\nwhy=\nat=%s\n' "$copy" "$(old_of radarr)" "$(new_of radarr)" "$(($(date +%s) - 90000))" > "$work/hub/app-copies/.now"
printf 'schema=2\nthings=75\n' > "$work/hub/media-stack/config/radarr/db"
output=$(run hold)
check "nor does one from long ago, even if the new one isn't well by then" "new|schema=2 things=75" "$(runs radarr)|$(db media-stack/config/radarr)"
check_has "which it says" "so its old data wasn't put back over what it's saved since" "$output"
twice_back() {
  fresh "$1"
  run hold > /dev/null
  run move > /dev/null
  copy=$(cd "$work/hub" && ls -d app-copies/"$1"/*[0-9a-f] | head -n 1)
  aside="$work/hub/app-copies/$1/$(date -d '26 hours ago' +%Y-%m-%d-%H%M%S)-set-aside-$(new_of "$1" | sed 's/.*sha256://' | cut -c1-12)"
  mv "$work/hub/$copy" "$work/hub/app-copies/$1/$(date -d '27 hours ago' +%Y-%m-%d-%H%M%S)-${copy##*-}"
  copy=$(cd "$work/hub" && ls -d app-copies/"$1"/*[0-9a-f] | head -n 1)
  printf 'app=%s\nphase=returning\ncopy=%s\nold=%s\nnew=%s\nbase=ok things=40\nwhy=\nat=%s\n' "$1" "$copy" "$(old_of "$1")" "$(new_of "$1")" "$(($(date +%s) - 90000))" > "$work/hub/app-copies/.now"
  (cd "$work/hub" && WORLD="$work/world" PATH="$work/bin:$PATH" docker rm -f "$1") > /dev/null
  mkdir -p "$aside"
  mv "$work/hub/$2" "$aside/${2//\//_}"
  cp -a "$work/hub/$copy/data/${2//\//_}" "$work/hub/$2"
}
twice_back radarr media-stack/config/radarr
run hold > /dev/null
check "one whose data was put back on an earlier try is finished too, however long ago the last try was" "old|schema=1 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"
twice_back adguard adguard/conf
run hold > /dev/null
check "and one with two folders, cut short between them" "old|schema=1 things=40|schema=1 things=40" "$(runs adguard)|$(db adguard/conf)|$(db adguard/work)"
for left in "returning yes" "returning no" "trying no"; do
  fresh radarr
  run hold > /dev/null
  run move > /dev/null
  copy=$(cd "$work/hub" && ls -d app-copies/radarr/*[0-9a-f] | head -n 1)
  printf 'app=radarr\nphase=%s\ncopy=%s\nold=%s\nnew=%s\nbase=ok things=40\nwhy=\nat=%s\n' "${left% *}" "$copy" "$(old_of radarr)" "$(new_of radarr)" "$(($(date +%s) - 90000))" > "$work/hub/app-copies/.now"
  printf 'schema=2\nthings=75\n' > "$work/hub/media-stack/config/radarr/db"
  [ "${left#* }" = yes ] || (cd "$work/hub" && WORLD="$work/world" PATH="$work/bin:$PATH" docker rm -f radarr) > /dev/null
  run hold > /dev/null
  check "nor does one from long ago that was going back or whose container is gone (${left})" "new|schema=2 things=75|" "$(runs radarr)|$(db media-stack/config/radarr)|$(ls -A "$work/hub/app-copies" | grep now)"
done
fresh radarr
run hold > /dev/null
run move > /dev/null
copy=$(cd "$work/hub" && ls -d app-copies/radarr/*[0-9a-f] | head -n 1)
printf 'app=radarr\nphase=returning\ncopy=%s\nold=%s\nnew=%s\nbase=ok things=40\nwhy=\nat=%s\n' "$copy" "$(old_of radarr)" "$(new_of radarr)" "$(($(date +%s) - 90000))" > "$work/hub/app-copies/.now"
(cd "$work/hub" && WORLD="$work/world" PATH="$work/bin:$PATH" docker rm -f radarr) > /dev/null
rm -rf "$work/hub/media-stack/config/radarr"
run hold > /dev/null
check "one cut short half way through the swap is still finished, however long ago" "old|schema=1 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"

fresh radarr
run hold > /dev/null
output=$(PATIENCE=20 DOWN_AFTER="compose up -d --no-deps --pull never radarr" DOWN_FOR=4 run move)
check "Docker being away for a moment isn't taken for the app being gone" "new|schema=2 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"
check_has "and the app is well once it's back" "Radarr is on 2.0 now" "$output"
fresh radarr kuma jellyfin
way radarr crash
run hold > /dev/null
output=$(DOCKER_WAIT=0 DOWN_AFTER="logs --tail 60 radarr" DOWN_FOR=9999 run move)
check "with Docker gone just as it goes back, nothing of it is changed and the note stays" "new|schema=2 things=40|returning" "$(runs radarr)|$(db media-stack/config/radarr)|$(sed -n 's/^phase=//p' "$work/hub/app-copies/.now")"
check_has "it says so" "Docker isn't answering, so Radarr was left as it is." "$output"
check "and doesn't call it one that's still on its old version" "Needs you, for the reason above: Radarr|Still on their old versions, and waiting for you: Jellyfin" "$(grep -E '^(Needs|Still)' <<< "$output" | paste -sd'|')"
rm -f "$work/world/down"
run move > /dev/null
check "the next run puts it back" "old|schema=1 things=40" "$(runs radarr)|$(db media-stack/config/radarr)"

fresh radarr
run hold > /dev/null
output=$(DOCKER_FAIL="compose up -d --no-deps --pull never radarr" run move)
check_has "one Docker won't start at all is said to be that" "The new Radarr didn't work out: Docker wouldn't start it" "$output"
fresh radarr
printf '#!/bin/bash\nexit 1\n' > "$work/world/tools/cp"
chmod +x "$work/world/tools/cp"
run hold > /dev/null
output=$(DOCKER_FAIL="start radarr" run move)
check_has "an old one that won't start again isn't said to have been" "The old one wouldn't start again either." "$output"
check "and the note stays, so the next run tries" "copying" "$(sed -n 's/^phase=//p' "$work/hub/app-copies/.now")"

for was in "1 yes" "0 no"; do
  fresh radarr
  way radarr empties
  printf 'schema=1\nthings=%s\n' "${was% *}" > "$work/hub/media-stack/config/radarr/db"
  run hold > /dev/null
  output=$(run move)
  check "an app that had ${was% *} and comes back with none goes back: ${was#* }" "$([ "${was#* }" = yes ] && echo old || echo new)" "$(runs radarr)"
done

fresh radarr
git -C "$work/hub" init -q
run hold > /dev/null
check "git keeps the file that holds the versions out by itself too, so an undo that takes this repo's own line away can't have it cleaned up" "docker-compose.override.yaml" "$(git -C "$work/hub" status --porcelain --ignored --untracked-files=all | sed -n 's/^!! \(docker-compose.override.yaml\)$/\1/p')"

compose_folders=$(awk '
  /^[^ ]/ { name = "" }
  /^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) }
  name ~ /^(seerr|homepage|kuma|byparr|prowlarr|sonarr|radarr|qbittorrent|adguard|caddy|jellyfin)$/ && /^      - \.\/[^:]*:/ { path = $2; sub(/^\.\//, "", path); sub(/:.*/, "", path); print name " " path }
' "$repo/docker-compose.yaml" | grep -vxE 'caddy caddy/Caddyfile|caddy hub|caddy try|jellyfin jellyfin/cache' | LC_ALL=C sort)
script_folders=$(sed -n '/^declare -A folders=(/,/^)/p' "$script" | sed -n 's/^  \[\([a-z]*\)\]="\(.*\)"$/\1 \2/p' | awk '{ for (at = 2; at <= NF; at++) print $1 " " $at }' | LC_ALL=C sort)
check "every folder docker-compose.yaml gives these apps to keep things in is copied, bar Jellyfin's cache, the hub's pages, the hub to try and the Caddyfile" "$compose_folders" "$script_folders"
check "git keeps the file that holds the versions out" "docker-compose.override.yaml" "$(grep -xF docker-compose.override.yaml "$repo/.gitignore")"
check "and the copies" "app-copies/" "$(grep -xF app-copies/ "$repo/.gitignore")"
check "each app the hub is asked about is one the API can check" "homepage jellyfin kuma prowlarr qbittorrent radarr seerr sonarr adguard" "$(for app in homepage jellyfin kuma prowlarr qbittorrent radarr seerr sonarr adguard; do grep -q "\"$app\"" "$repo/api/src/check-apps.ts" && echo "$app"; done | paste -sd' ')"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
