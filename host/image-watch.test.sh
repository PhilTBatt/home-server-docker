#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/.." && pwd)"
script="$here/runner.sh"
images_ts="$repo/api/src/modules/imagewatch/images.ts"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "$*" >> "$DOCKER_LOG"
if [ -n "${DOCKER_FAIL:-}" ] && [[ "$*" == *"$DOCKER_FAIL"* ]]; then [[ "$*" == *" config "* ]] && cat "$COMPOSE_JSON"; echo "it failed"; exit 3; fi
case "$*" in
  "compose --ansi never config --format json api")
    cat "$COMPOSE_JSON"
    ;;
  "compose --ansi never config --format json")
    cat "$COMPOSE_ALL"
    ;;
  "compose --ansi never ps -q "*)
    service="${@: -1}"
    [[ " ${DOCKER_DOWN:-} " == *" $service "* ]] && exit 0
    printf '%064d\n' 7
    ;;
  "inspect --format {{.Image}} "*)
    printf 'sha256:%s\n' "$(printf 'c%.0s' $(seq 1 64))"
    ;;
  "image inspect "*)
    for repo in evil/thing adguard/adguardhome ghcr.io/gethomepage/homepage jellyfin/jellyfin lscr.io/linuxserver/qbittorrent lscr.io/linuxserver/prowlarr lscr.io/linuxserver/sonarr lscr.io/linuxserver/radarr ghcr.io/thephaseless/byparr ghcr.io/seerr-team/seerr; do
      printf '%s@sha256:%s\n' "$repo" "$(printf "${DIGEST_CHAR:-d}%.0s" $(seq 1 64))"
    done
    echo "jellyfin/jellyfin@sha256:short"
    ;;
  *) echo "fake docker ran" ;;
esac
exit 0
FAKE
chmod +x "$work/bin/docker"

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

fresh() {
  rm -rf "$work/hub" "$work/docker.log"
  mkdir -p "$work/hub/chores/requests" "$work/hub/chores/results" "$work/hub/api"
  touch "$work/docker.log"
  printf 'CHORES=on\nUPDATE_WATCH=%s\n' "${1:-on}" > "$work/hub/api/.env"
  compose_env "{\"CHORES\": \"on\", \"UPDATE_WATCH\": \"${1:-on}\", \"API_TOKEN\": \"tok-zq9x\"}"
  compose_all ""
}

compose_all() {
  local pair service image body=""
  for pair in $(sed -n 's/^watched_images="\(.*\)"$/\1/p' "$script"); do
    service="${pair%%=*}"
    image="${pair#*=}:latest"
    [[ " $1 " == *" $service "* ]] && image+="@$digest_d"
    body+="\"$service\": {\"image\": \"$image\"}, "
  done
  printf '{"name": "hub", "services": {%s"api": {"environment": {"API_TOKEN": "tok-zq9x"}}, "beszel": {"image": "henrygd/beszel:0.21.2@%s"}}}\n' "$body" "$digest_d" > "$work/compose-all.json"
}

compose_env() {
  printf '{"name": "hub", "services": {"api": {"environment": %s, "image": "x"}}}\n' "$1" > "$work/compose.json"
}

acts() {
  grep -v -x 'compose --ansi never config --format json api' "$work/docker.log"
}

ask() {
  printf '%s\n' "$2" > "$work/hub/chores/requests/$1.job"
}

run() {
  (cd "$work" && PATH="$work/bin:$PATH" HOME="$work/home" HOME_HUB_DIR="$work/hub" DOCKER_LOG="$work/docker.log" COMPOSE_JSON="$work/compose.json" COMPOSE_ALL="$work/compose-all.json" bash "$script" 2>&1)
}

id1=0123456789abcdef
digest_d="sha256:$(printf 'd%.0s' $(seq 1 64))"

latest_in_compose=$(for file in "$repo/docker-compose.yaml" "$repo"/compose/*.yaml; do awk '/^  [a-z][a-z0-9-]*:$/ { name = substr($1, 1, length($1) - 1) } /^    image: / && $2 ~ /:latest(@sha256:[0-9a-f]+)?$/ { print name "=" substr($2, 1, index($2, ":latest") - 1) }' "$file"; done | sort)
untagged=$(for file in "$repo/docker-compose.yaml" "$repo"/compose/*.yaml; do awk '/^    image: / && $2 !~ /:/ { print $2 }' "$file"; done | grep -v -x 'home-hub-jarvis' | paste -sd ' ')
runner_list=$(sed -n 's/^watched_images="\(.*\)"$/\1/p' "$script" | tr ' ' '\n' | sort)
api_list=$(sed -n 's/^  { service: "\([a-z0-9-]*\)", image: "\([^"]*\):latest".*/\1=\2/p' "$images_ts" | sort)
never=$(sed -n 's/^export const neverWatched = \[\(.*\)\] as const;$/\1/p' "$images_ts" | tr -d '" ' | tr ',' ' ')

check "no image in the compose files floats without a tag" "" "$untagged"
check "the API's never-watched list is Beszel's hub only, whose version must match its pinned agent" "beszel" "$never"
check "the runner's list is every :latest image in the compose files, apart from the never-watched ones" "$(grep -v -E "^($(tr ' ' '|' <<< "$never"))=" <<< "$latest_in_compose")" "$runner_list"
check "the API's list is the runner's list, service for service and image for image" "$runner_list" "$api_list"
for service in kokoro piper whisper openwakeword beszel-agent caddy kuma api jarvis; do
  check "a pinned or tagged image ($service) is never on the list" "" "$(grep -x "$service=.*" <<< "$runner_list")"
done

fresh off
ask "$id1" image-digests
run > /dev/null
check "with UPDATE_WATCH off the digests chore does nothing" "" "$(acts)"
check_has "and fails saying why" "\"exit\":71" "$(cat "$work/hub/chores/results/$id1.json")"
check_has "in plain words" "doesn't say CHORES=on and UPDATE_WATCH=on" "$(cat "$work/hub/chores/results/$id1.out")"
check "and writes no digests" "no" "$([ -e "$work/hub/chores/results/image-digests.json" ] && echo yes || echo no)"

fresh on
ask "$id1" image-digests
DOCKER_DOWN="seerr" run > /dev/null
written=$(cat "$work/hub/chores/results/image-digests.json")
check_has "the digests chore ends well" "\"job\":\"image-digests\",\"state\":\"done\",\"exit\":0" "$(cat "$work/hub/chores/results/$id1.json")"
check_has "and has two minutes" "\"limitSeconds\":120}" "$(cat "$work/hub/chores/results/$id1.json")"
check "it writes JSON with each service's running digest, from its own repository's line, and null for one not running" "$digest_d $digest_d None 9" "$(python3 -I -c 'import json,sys; d=json.load(sys.stdin); r=d["running"]; print(r["jellyfin"], r["sonarr"], r["seerr"], len(r))' <<< "$written" 2> /dev/null)"
check_has "with when it looked" "{\"checkedAt\":\"20" "$written"
check "it only reads: compose config, ps, inspect and image inspect, nothing else" "" "$(grep -v -E '^(compose --ansi never config --format json( api)?|compose --ansi never ps -q [a-z]+|inspect --format \{\{\.Image\}\} 0+7|image inspect --format \{\{range \.RepoDigests\}\}\{\{println \.\}\}\{\{end\}\} sha256:c+)$' "$work/docker.log")"
check_has "the output counts them" "wrote the running digests: 8 of 9 known" "$(cat "$work/hub/chores/results/$id1.out")"
check "with nothing pinned it lists none pinned" "[]" "$(python3 -I -c 'import json,sys; print(json.load(sys.stdin)["pinned"])' <<< "$written" 2> /dev/null)"

fresh on
compose_all "sonarr jellyfin"
ask "$id1" image-digests
run > /dev/null
check "it lists the watched services whose image docker compose config gives pinned by digest, in the list's order, never one off the list (beszel)" "['jellyfin', 'sonarr']" "$(python3 -I -c 'import json,sys; print(json.load(sys.stdin)["pinned"])' < "$work/hub/chores/results/image-digests.json" 2> /dev/null)"
check_has "and counts them" "9 known, 2 pinned by digest" "$(cat "$work/hub/chores/results/$id1.out")"
check "and never prints the config" "" "$(grep -l -e tok-zq9x -e '"services"' "$work/hub/chores/results/$id1".* "$work/hub/chores/results/image-digests.json" 2> /dev/null)"

fresh on
printf 'not json tok-zq9x\n' > "$work/compose-all.json"
ask "$id1" image-digests
run > /dev/null
check_has "when it can't read which images are pinned the digests chore fails" "\"exit\":74" "$(cat "$work/hub/chores/results/$id1.json")"
check "and writes no digests, rather than ones that say nothing is pinned" "no" "$([ -e "$work/hub/chores/results/image-digests.json" ] && echo yes || echo no)"
check "and never prints what it read" "" "$(grep -l tok-zq9x "$work/hub/chores/results/$id1".* 2> /dev/null)"

fresh on
ask "$id1" update-jellyfin
DIGEST_CHAR=e run > /dev/null
log=$(grep -v -E '^(ps|inspect|image inspect|compose --ansi never ps|compose --ansi never config)' "$work/docker.log" | grep -v '^inspect\|^image inspect')
check "an update pulls that one service's image, then recreates only it, waiting for it" "compose --ansi never pull jellyfin
compose --ansi never up -d --no-deps --wait jellyfin" "$log"
check_has "it ends well, with 20 minutes" "\"job\":\"update-jellyfin\",\"state\":\"done\",\"exit\":0" "$(cat "$work/hub/chores/results/$id1.json")"
check_has "and the digests are written again, so the hub sees the new one" "sha256:eeee" "$(cat "$work/hub/chores/results/image-digests.json")"

fresh on
compose_all "adguard homepage qbittorrent prowlarr sonarr radarr byparr seerr"
ask "$id1" update-jellyfin
DIGEST_CHAR=e run > /dev/null
log=$(grep -E ' (pull|up) ' "$work/docker.log")
check "an update for a service that isn't pinned still pulls and recreates only it when the others are pinned" "compose --ansi never pull jellyfin
compose --ansi never up -d --no-deps --wait jellyfin" "$log"
check_has "and ends well" "\"job\":\"update-jellyfin\",\"state\":\"done\",\"exit\":0" "$(cat "$work/hub/chores/results/$id1.json")"

fresh on
compose_all "jellyfin"
ask "$id1" update-jellyfin
said=$(run)
result=$(cat "$work/hub/chores/results/$id1.json")
check "an update for a service whose image docker compose config gives pinned by digest pulls nothing and recreates nothing" "" "$(grep -E ' (pull|up) ' "$work/docker.log")"
check "its result is a refusal with a non-zero exit and a why the API keeps whole" "refused 75 True" "$(python3 -I -c 'import json,sys; d=json.load(sys.stdin); print(d["state"], d["exit"], len(d["why"]) <= 100)' <<< "$result" 2> /dev/null)"
check_has "the why says it's pinned and how to move the pin" "\"why\":\"jellyfin is pinned by digest: move its pin by hand to update it (README, Pinned images)\"" "$result"
check_has "the output says so too, pointing at the README's section" "jellyfin's image is pinned by digest (its image: line has @sha256:), so nothing was pulled and jellyfin wasn't touched
to update it, move its pin by hand, as README's \"Pinned images\" says" "$(cat "$work/hub/chores/results/$id1.out")"
check_has "the runner's own line calls it a refusal" "request $id1 refused: jellyfin's image is pinned by digest, so nothing was pulled" "$said"
check "and the digests are written again, so the hub knows it's pinned" "['jellyfin']" "$(python3 -I -c 'import json,sys; print(json.load(sys.stdin)["pinned"])' < "$work/hub/chores/results/image-digests.json" 2> /dev/null)"
check "and never prints the config" "" "$(grep -l -e tok-zq9x -e '"services"' "$work/hub/chores/results/$id1".* 2> /dev/null)"

fresh on
printf 'not json tok-zq9x\n' > "$work/compose-all.json"
ask "$id1" update-jellyfin
run > /dev/null
check "when it can't read which images are pinned an update pulls nothing" "" "$(grep -E ' (pull|up) ' "$work/docker.log")"
check_has "and fails saying why" "\"state\":\"done\",\"exit\":74" "$(cat "$work/hub/chores/results/$id1.json")"
check_has "in plain words" "couldn't read the services' images from docker compose config, so jellyfin wasn't touched" "$(cat "$work/hub/chores/results/$id1.out")"
check "and never prints what it read" "" "$(grep -l tok-zq9x "$work/hub/chores/results/$id1".* 2> /dev/null)"

fresh off
compose_all "jellyfin"
ask "$id1" update-jellyfin
run > /dev/null
check "with UPDATE_WATCH off a pinned service's update is refused as before, for the watch being off, without reading the images" "" "$(acts)"
check_has "with the same exit as before" "\"state\":\"done\",\"exit\":71" "$(cat "$work/hub/chores/results/$id1.json")"

fresh on
ask "$id1" update-jellyfin
DOCKER_FAIL="pull jellyfin" run > /dev/null
check "when the pull fails the container isn't touched" "" "$(grep -- 'up -d' "$work/docker.log")"
check_has "and it says so" "the pull failed, so jellyfin wasn't touched" "$(cat "$work/hub/chores/results/$id1.out")"

fresh off
ask "$id1" update-jellyfin
run > /dev/null
check "with UPDATE_WATCH off an update does nothing" "" "$(acts)"

for env_text in 'CHORES=on\nUPDATE_WATCH=on\nUPDATE_WATCH=off' 'CHORES=on\nUPDATE_WATCH=off\nUPDATE_WATCH=on' 'CHORES=on\nCHORES=off\nUPDATE_WATCH=on' 'CHORES=on\nUPDATE_WATCH=on\n  UPDATE_WATCH = off' 'CHORES=on\nUPDATE_WATCH=on\nexport UPDATE_WATCH=off' 'CHORES=on\nUPDATE_WATCH="on"'; do
  fresh on
  printf "$env_text\n" > "$work/hub/api/.env"
  ask "$id1" update-jellyfin
  run > /dev/null
  check "a second or odd UPDATE_WATCH or CHORES line ($(tr '\n' ' ' <<< "$env_text")) refuses an update" "" "$(acts)"
  check_has "and says why" "\"exit\":71" "$(cat "$work/hub/chores/results/$id1.json")"
done

bom=$(printf '\xef\xbb\xbf')
while IFS='|' read -r what env_text environment; do
  fresh on
  printf "$env_text\n" > "$work/hub/api/.env"
  compose_env "${environment//@BOM@/$bom}"
  ask "$id1" update-jellyfin
  run > /dev/null
  check "when compose doesn't give the API exactly on ($what) an update does nothing" "" "$(acts)"
  check_has "and says why" "\"exit\":71" "$(cat "$work/hub/chores/results/$id1.json")"
  check "and never prints the config" "" "$(grep -l -e tok-zq9x -e '"services"' "$work/hub/chores/results/$id1".* 2> /dev/null)"
done <<'CASES'
a KEY: value line after it|CHORES=on\nUPDATE_WATCH=on\nUPDATE_WATCH: off|{"CHORES": "on", "UPDATE_WATCH": "off", "API_TOKEN": "tok-zq9x"}
a multiline quote round it|CHORES=on\nNOTE="\nUPDATE_WATCH=on\n"|{"CHORES": "on", "NOTE": "\\nUPDATE_WATCH=on\\n", "API_TOKEN": "tok-zq9x"}
CRLF kept|CHORES=on\nUPDATE_WATCH=on|{"CHORES": "on", "UPDATE_WATCH": "on\r", "API_TOKEN": "tok-zq9x"}
a BOM in the key|CHORES=on\nUPDATE_WATCH=on|{"@BOM@UPDATE_WATCH": "on", "CHORES": "on", "API_TOKEN": "tok-zq9x"}
quotes kept|CHORES=on\nUPDATE_WATCH=on|{"CHORES": "\"on\"", "UPDATE_WATCH": "on", "API_TOKEN": "tok-zq9x"}
a trailing space|CHORES=on\nUPDATE_WATCH=on|{"CHORES": "on", "UPDATE_WATCH": "on ", "API_TOKEN": "tok-zq9x"}
on#|CHORES=on\nUPDATE_WATCH=on|{"CHORES": "on", "UPDATE_WATCH": "on#", "API_TOKEN": "tok-zq9x"}
On|CHORES=on\nUPDATE_WATCH=on|{"CHORES": "On", "UPDATE_WATCH": "on", "API_TOKEN": "tok-zq9x"}
null|CHORES=on\nUPDATE_WATCH=on|{"CHORES": "on", "UPDATE_WATCH": null, "API_TOKEN": "tok-zq9x"}
true|CHORES=on\nUPDATE_WATCH=on|{"CHORES": true, "UPDATE_WATCH": "on", "API_TOKEN": "tok-zq9x"}
no environment|CHORES=on\nUPDATE_WATCH=on|null
environment as a list|CHORES=on\nUPDATE_WATCH=on|["CHORES=on", "UPDATE_WATCH=on"]
CASES

fresh on
printf 'not json tok-zq9x\n' > "$work/compose.json"
ask "$id1" update-jellyfin
run > /dev/null
check "config that isn't JSON refuses an update" "" "$(acts)"
check_has "and says why" "\"exit\":71" "$(cat "$work/hub/chores/results/$id1.json")"
check "and never prints it" "" "$(grep -l tok-zq9x "$work/hub/chores/results/$id1".* 2> /dev/null)"

fresh on
printf '{"services": {"api": {"environment": {"CHORES": "on", "UPDATE_WATCH": "on"}}}}\n' > "$work/compose.json"
ask "$id1" update-jellyfin
DOCKER_FAIL="config" run > /dev/null
check "compose config failing refuses an update, even with good JSON before it failed" "" "$(acts)"
check_has "and says why" "\"exit\":71" "$(cat "$work/hub/chores/results/$id1.json")"

fresh on
ask "$id1" image-digests
run > /dev/null
check_has "with compose giving exactly on the digests chore runs" "\"exit\":0" "$(cat "$work/hub/chores/results/$id1.json")"
check "and never prints the config" "" "$(grep -l -e tok-zq9x -e '"services"' "$work/hub/chores/results/$id1".* 2> /dev/null)"

for job in update-beszel update-kokoro update-api update-jellyfin2; do
  fresh on
  ask "$id1" "$job"
  run > /dev/null
  check "$job isn't on the list, so nothing runs" "" "$(cat "$work/docker.log")"
  check_has "$job is refused" "\"state\":\"refused\"" "$(cat "$work/hub/chores/results/$id1.json")"
done

for job in 'update-jellyfin;id' 'update-$(id)' 'update-JELLYFIN' 'update-' 'image-digests-x'; do
  fresh on
  ask "$id1" "$job"
  run > /dev/null
  check "$job isn't a job at all" "" "$(cat "$work/docker.log")"
  check_has "$job is refused as not on the list" "that job isn't on the runner's list" "$(cat "$work/hub/chores/results/$id1.json")"
done

fresh on
ask "$id1" image-digests
run > /dev/null
check "the digests file survives the results' pruning, which only takes chore ids" "yes" "$([ -f "$work/hub/chores/results/image-digests.json" ] && echo yes || echo no)"

echo "$passed passed, $failed failed"
[ "$failed" = 0 ]
