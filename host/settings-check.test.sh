#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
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

mkdir "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $*" >> "$DOCKER_LOG"
refusal="The hub wouldn't start with these settings. Settings in api/.env that must be on or off: MORNING."
if [ -n "${DOCKER_FAIL:-}" ] && [[ "$*" == *"$DOCKER_FAIL"* ]]; then echo "${DOCKER_SAYS:-$refusal}"; exit 1; fi
printf '%b' "${DOCKER_PRINTS:-}"
exit 0
FAKE
chmod +x "$work/bin/docker"

fresh() {
  rm -rf "$work/repo" "$work/docker.log"
  mkdir -p "$work/repo/host" "$work/repo/api/src/modules/settings" "$work/repo/jarvis/src" "$work/repo/ears/src"
  touch "$work/docker.log"
  cp "$here/settings-check.sh" "$work/repo/host/settings-check.sh"
  echo 'const names = ["MCP_HEARING", "CANVAS", "MORNING", "API_TOKEN"];' > "$work/repo/api/src/modules/settings/check.ts"
  echo 'export const builtInHub = ["COUNTDOWNS", "WALL_SKY"] as const;' > "$work/repo/api/src/built-in.ts"
  echo 'const names = ["JARVIS_INTERRUPT", "JARVIS_RESEARCH", "ANTHROPIC_API_KEY"];' > "$work/repo/jarvis/src/config.ts"
  echo 'const twins = [{ hub: "LISTS", was: "JARVIS_LISTS" }];' > "$work/repo/jarvis/src/twins.ts"
  printf '#!/bin/bash\necho "jarvis.sh $*" >> "$DOCKER_LOG"\n[ -z "${JARVIS_CHECK_FAILS:-}" ]\n' > "$work/repo/host/jarvis.sh"
  printf 'API_TOKEN=not-a-real-token\nMORNING=on\n' > "$work/repo/api/.env"
  printf 'ANTHROPIC_API_KEY=not-a-real-key\nJARVIS_INTERRUPT=on\n' > "$work/repo/jarvis/.env"
}

run() {
  (cd "$work" && PATH="$work/bin:$PATH" DOCKER_LOG="$work/docker.log" bash "$work/repo/host/settings-check.sh" "$@" 2>&1)
}

fresh
output=$(run)
check "tidy settings files pass" "0" "$?"
check "and nothing is said" "" "$output"
check "and Docker isn't asked for anything by the plain check" "" "$(cat "$work/docker.log")"

fresh
printf 'ANTHROPIC_API_KEY=not-a-real-key\nJARVIS_INTERRUPT=onJARVIS_RESEARCH=on\n' > "$work/repo/jarvis/.env"
output=$(run)
check "two settings stuck on one line fail it, as on 18 December" "1" "$?"
check "both are named, with the file and the line, and nothing else" "jarvis/.env, line 2: JARVIS_INTERRUPT and JARVIS_RESEARCH are stuck together on one line. Put JARVIS_RESEARCH on a line of its own." "$output"

fresh
printf 'ANTHROPIC_API_KEY=not-a-real-key\nJARVIS_LISTS=onJARVIS_RESEARCH=on\n' > "$work/repo/jarvis/.env"
check "a line he follows the hub for now is still known, so one stuck to it is caught" "jarvis/.env, line 2: JARVIS_LISTS and JARVIS_RESEARCH are stuck together on one line. Put JARVIS_RESEARCH on a line of its own." "$(run)"

fresh
printf 'API_TOKEN=not-a-real-token\nMCP_HEARING=onCANVAS=on\n' > "$work/repo/api/.env"
output=$(run)
check "the same in the hub's file, as on 17 December" "1|api/.env, line 2: MCP_HEARING and CANVAS are stuck together on one line. Put CANVAS on a line of its own." "$?|$output"

fresh
printf 'API_TOKEN=not-a-real-token\nMCP_HEARING=onWALL_SKY=on\nCOUNTDOWNS=onCANVAS=on\n' > "$work/repo/api/.env"
output=$(run)
check "a name that's built in now is still known, so a line stuck to one, or to its end, is caught" "1|api/.env, line 2: MCP_HEARING and WALL_SKY are stuck together on one line. Put WALL_SKY on a line of its own. api/.env, line 3: COUNTDOWNS and CANVAS are stuck together on one line. Put CANVAS on a line of its own." "$?|$(tr '\n' ' ' <<< "$output" | sed 's/ $//')"

fresh
printf 'API_TOKEN=not-a-real-token\nCOUNTDOWNS=maybe\nWALL_SKY=off\n' > "$work/repo/api/.env"
output=$(run)
check "and a line left for one, whatever it says, is fine" "0|" "$?|$output"

fresh
printf 'API_TOKEN=not-a-real-token\nWALL_GAMES=on\nMORNING=on\n' > "$work/repo/api/.env"
output=$(run)
check "a line left for a setting the hub no longer has at all is fine too, and nothing is said about it" "0|" "$?|$output"
output=$(run hub)
check "and the check before a restart passes with it there" "0" "$?"
printf 'WALL_GAMES=on\n' > "$work/left.env"
output=$(bash "$here/settings-check.sh" files "$work/left.env" 2>&1)
check "the same against the real lists of names: the wall game's old line passes and nothing is said" "0|" "$?|$output"
check "and none of the files the check takes its names from has that name" "0" "$(cd "$here/.." && cat api/src/modules/settings/check.ts api/src/modules/settings/registry.ts api/src/config.ts api/src/built-in.ts | grep -c 'WALL_GAMES\b')"
printf 'WALL_GAME_CARD=on\n' > "$work/left.env"
output=$(bash "$here/settings-check.sh" files "$work/left.env" 2>&1)
check "a line left for the old look's card of what's being played is no mistake either, against the real lists of names" "0|" "$?|$output"
printf 'DECK=on\nDECK_KEYS=maybe\n' > "$work/left.env"
output=$(bash "$here/settings-check.sh" files "$work/left.env" 2>&1)
check "a line left for the old Stream Deck counter is no mistake either, against the real lists of names" "0|" "$?|$output"
printf 'NFC=on\n' > "$work/left.env"
output=$(bash "$here/settings-check.sh" files "$work/left.env" 2>&1)
check "a line left for the Tags card is no mistake either, against the real lists of names" "0|" "$?|$output"

fresh
printf 'MORNING=on\nAPI_TOKEN=sk-not-a-real-keyMORNING=on\n' > "$work/repo/api/.env"
output=$(run)
check "a key with a setting stuck on its end fails it" "1" "$?"
check "and the key is never printed" "no" "$([[ "$output" == *sk-not-a-real-key* ]] && echo yes || echo no)"
check_has "only the names are" "API_TOKEN and MORNING are stuck together on one line." "$output"

fresh
printf 'API_TOKEN=q9ZZTOP=secretpart\n' > "$work/repo/api/.env"
output=$(run)
check "something that looks stuck but isn't a setting it knows is only a warning, without the look-alike name, since it may be part of a key and a guess mustn't block a restart" "0|api/.env, line 1: API_TOKEN may have another setting stuck on the end of its line. If it has, put each on a line of its own. This one is only a warning, since it could be part of the value." "$?|$output"

fresh
printf 'MORNING=on\n# MORNING=off\n\nAPI_TOKEN=not-a-real-token\nMORNING=off\n' > "$work/repo/api/.env"
output=$(run)
check "a setting written twice is named with both lines, and doesn't fail it, since the hub still starts" "0|api/.env: MORNING is written twice, on lines 1 and 5. The lower one is the one that counts, so delete the other." "$?|$output"

fresh
printf 'API_TOKEN=abcDEFG=\nHEALTHCHECK_URL=https://hc.example/ping/x?a=1&TOKEN=abc\nTZ=Europe/London\nPROJECTS="one=two"\nexport MORNING=on\r\n' > "$work/repo/api/.env"
output=$(run)
check "a token that ends in =, a web address with its own names, a quoted value, export and Windows line endings are all fine" "0|" "$?|$output"

fresh
printf 'MORNING=on\nthis is not a setting\n' > "$work/repo/api/.env"
output=$(run)
check "a line with no name is pointed at by number, never repeated" "0|api/.env, line 2: this line isn't a setting. Each setting is NAME=value on a line of its own." "$?|$output"

fresh
rm "$work/repo/jarvis/.env"
echo "SECRET=not-a-real-secret" > "$work/elsewhere.env"
ln -s "$work/elsewhere.env" "$work/repo/jarvis/.env"
output=$(run)
check "a settings file that's a link fails it" "1" "$?"
check_has "and says so" "jarvis/.env is a link, not a file." "$output"
check "without reading through it" "no" "$([[ "$output" == *not-a-real-secret* ]] && echo yes || echo no)"

fresh
rm "$work/repo/jarvis/.env"
output=$(run)
check "a file that isn't there is left to whatever needs it" "0|" "$?|$output"

fresh
output=$(run files api/.env)
check "named files are the only ones checked" "0|" "$?|$output"

fresh
output=$(run hub)
check "for the hub it then asks the new image to read the settings with the hub's own code" "0|docker compose run --rm --no-deps -T api node dist/check-settings.js" "$?|$(cat "$work/docker.log")"

fresh
output=$(DOCKER_PRINTS="The hub's settings are fine.\\nBuilt in now, so this line in api/.env does nothing. It can go once you're sure you won't undo this: WALL_SKY\\n" run hub)
check "and what it says is shown whole: that they're fine, and any lines that do nothing now" "0|The hub's settings are fine.|Built in now, so this line in api/.env does nothing. It can go once you're sure you won't undo this: WALL_SKY|" "$?|$(tr '\n' '|' <<< "$output")"

fresh
output=$(DOCKER_FAIL=check-settings.js run hub)
check "if the hub's own reading refuses them, it fails" "1" "$?"
check_has "with the hub's words" "Settings in api/.env that must be on or off: MORNING." "$output"
check_has "and says nothing was restarted" "Nothing was restarted: what's running was left as it is. Fix the line above in your editor, then run this again." "$output"

fresh
output=$(DOCKER_FAIL=check-settings.js DOCKER_SAYS="Error: Cannot find module '/app/dist/check-settings.js'" run hub)
check "an image built before the check existed doesn't block the update that brings it: the lines are checked and it says so" "0|The hub's image was built before it could check its own settings, so only the lines were checked this time." "$?|$output"

fresh
printf 'API_TOKEN=not-a-real-token\nMCP_HEARING=onCANVAS=on\n' > "$work/repo/api/.env"
output=$(run hub)
check "a stuck line stops it before Docker is asked" "1|" "$?|$(cat "$work/docker.log")"
check_has "and says nothing was restarted" "Nothing was restarted" "$output"

fresh
output=$(run jarvis)
check "for Jarvis it asks his own start script to check, which reads them with his code" "0|jarvis.sh check" "$?|$(cat "$work/docker.log")"

fresh
output=$(JARVIS_CHECK_FAILS=yes run jarvis)
check "and fails when he'd refuse them" "1" "$?"
check_has "saying what's running was left" "Nothing was restarted" "$output"

fresh
printf 'ANTHROPIC_API_KEY=not-a-real-key\nJARVIS_INTERRUPT=onJARVIS_RESEARCH=on\n' > "$work/repo/jarvis/.env"
output=$(run jarvis)
check "a stuck line in his file stops it before his script is asked" "1|" "$?|$(cat "$work/docker.log")"

fresh
rm -rf "$work/repo/api/src" "$work/repo/jarvis/src" "$work/repo/ears/src"
printf 'API_TOKEN=not-a-real-token\nMCP_HEARING=onCANVAS=on\n' > "$work/repo/api/.env"
output=$(run)
check "with no list of setting names to go by, a stuck line is still pointed at, without naming the second half" "0|api/.env, line 2: MCP_HEARING may have another setting stuck on the end of its line. If it has, put each on a line of its own. This one is only a warning, since it could be part of the value." "$?|$output"

output=$(run nonsense)
check "anything else is a usage line" "2" "$?"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
