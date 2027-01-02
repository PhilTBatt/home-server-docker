#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d) || exit 1
trap '[ -n "$work" ] && rm -rf "${work:?}"' EXIT
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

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
cat > "$work/bin/docker" << 'FAKE'
#!/bin/bash
echo "docker $*" >> "$CALLS"
[ -z "${DOCKER_DOWN:-}" ] || exit 1
case "$*" in
  "compose --ansi never ps -a "*) printf 'api|running|healthy|0|api\nlook|running||0|look\nkuma|exited||137|kuma\n$(touch x)|running||0|x\nsonarr|<script>|odd|x|sonarr\n' ;;
  "logs --timestamps --since "*" -- "*)
    stamped() { awk -v at="$(date -u -d "${LOGGED:-30 seconds ago}" +%Y-%m-%dT%H:%M:%S.123456789Z)" '{ print at " " $0 }' "$@"; }
    [ ! -f "$CASE/refused-${*: -1}" ] || { stamped "$CASE/refused-${*: -1}"; echo "Error response from daemon: configured logging driver does not support reading"; exit 1; } >&2
    if [ -f "$CASE/logs-${*: -1}" ]; then stamped "$CASE/logs-${*: -1}"; else printf '{"level":50,"msg":"a line that must never be shown"}\nfine\n' | stamped; fi ;;
  "inspect "*) cat "$CASE/inspect" 2> /dev/null ;;
  "exec api node "*wall/picture/stop*) ;;
  "exec api node "*3000/faults/claude*) cat "$CASE/faults.json" 2> /dev/null ;;
  "exec api node "*3000/faults/*) cat "$CASE/fault-picture" 2> /dev/null ;;
  "exec api node "*wall/picture*) [ ! -f "$CASE/slow-picture" ] || { touch "$CASE/taking"; sleep 2; }; cat "$CASE/picture" 2> /dev/null ;;
  "exec api node "*"/lockdown"*) cat "$CASE/lock-says" 2> /dev/null ;;
  "exec api node "*"/zips/told"*) shift 5; echo "$*" >> "$CASE/told"; cat "$CASE/phone-says" 2> /dev/null ;;
  "exec api node "*) cat "$CASE/gadgets.json" 2> /dev/null ;;
  "exec -i api node "*) cat > "$CASE/sent-$(date +%s%N)"; cat "$CASE/hub-says" 2> /dev/null ;;
  "logs look") cat "$CASE/look-says" 2> /dev/null ;;
  "compose build look") [ -z "${BUILD_FAILS:-}" ] || { echo "no such image"; exit 1; }; [ -z "${OFF_MEANWHILE:-}" ] || rm -f "$CASE/home/docker/look/on" ;;
  "compose up -d look look-tunnel" | "compose up -d --force-recreate look look-tunnel" | "compose -f docker-compose.yaml -f compose/docker-compose.look-"*" up -d "*"look look-tunnel") [ -z "${UP_FAILS:-}" ] || exit 1; touch "$CASE/up"; rm -f "$CASE/look-says"; [ -z "${OFF_AS_IT_STARTS:-}" ] || rm -f "$CASE/home/docker/look/on" ;;
  "exec look node "*) [ -z "${PAGE_DOWN:-}" ] || exit 1 ;;
  "exec look-tunnel tailscale "*) cat "$CASE/tailscale.json" 2> /dev/null ;;
  "rm -f look-tunnel look") rm -f "$CASE/look-says"; [ -n "${STAYS:-}" ] || rm -f "$CASE/up" ;;
  "ps -a --filter name=^look(-tunnel)?$ "*) [ ! -e "$CASE/up" ] || printf 'look\nlook-tunnel\n' ;;
esac
exit 0
FAKE
cat > "$work/bin/systemctl" << 'FAKE'
#!/bin/bash
echo "systemctl $*" >> "$CALLS"
[ -n "${TIMER_ON:-}" ]
FAKE
cat > "$work/bin/id" << 'FAKE'
#!/bin/bash
case "$1" in -u) echo "${FAKE_UID:-1000}" ;; -un) echo you ;; *) exec /usr/bin/id "$@" ;; esac
FAKE
chmod +x "$work/bin/docker" "$work/bin/systemctl" "$work/bin/id"

token="made-up-$(printf 'x%.0s' $(seq 24))"
address='["look.example.ts.net"]'
cases=0

fresh() {
  cases=$((cases + 1))
  case_dir="$work/case-$cases"
  home="$case_dir/home"
  server="$home/docker"
  shown="$server/look/shown"
  calls="$case_dir/calls"
  mkdir -p "$server/host" "$server/api" "$server/google" "$server/patches" "$case_dir/units"
  : > "$calls"
  cp "$here/look.sh" "$here/look-words.py" "$here/zip-drop.py" "$here/patches.sh" "$here/home-hub-look@.service" "$server/host/"
  cat > "$server/host/runner.sh" << 'RUNNER'
echo "runner $*" >> "$CALLS"
[ ! -f "$CASE/$2.json" ] || cp "$CASE/$2.json" "$3/$2.json"
RUNNER
  git init -q --bare -b main "$case_dir/origin.git"
  git -C "$server" init -q -b main
  printf 'patches/\nlook/\n.env\ngoogle/\n' > "$server/.gitignore"
  echo one > "$server/code.txt"
  git -C "$server" add -A
  git -C "$server" commit -q -m "41: the start"
  git -C "$server" remote add origin "$case_dir/origin.git"
  git -C "$server" push -q -u origin main 2> /dev/null
  printf 'API_TOKEN=%s\nDEALS=on\n' "$token" > "$server/api/.env"
}

turned_on() {
  fresh
  mkdir -p "$server/look/key"
  touch "$server/look/on"
}

run() {
  (cd "$work" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$calls" CASE="$case_dir" LOOK_SYS="$case_dir/sys" LOOK_BACKUP="$case_dir/backup" LOOK_UNITS="$case_dir/units" LOOK_LOGIN_SECONDS="${LOOK_LOGIN_SECONDS:-1}" bash "$server/host/look.sh" "$@" 2>&1)
}

there() {
  if [ -e "$1" ]; then echo yes; else echo no; fi
}

tailscale_says() {
  printf '{"BackendState":"%s","CertDomains":%s,"AuthURL":"%s","Self":{"CapMap":%s}}' "$1" "$2" "$3" "$4" > "$case_dir/tailscale.json"
}

fresh
check "with nothing set up it's off, and says so" "0|Off. Nothing is open to the internet." "$(out=$(run); echo "$?|$out")"
: > "$calls"
check "while it's off, gathering writes nothing and asks Docker nothing" "0|||no" "$(out=$(run gather); echo "$?|$out|$(cat "$calls")|$(there "$server/look")")"
check "nor does a refresh" "0|||no" "$(out=$(run refresh); echo "$?|$out|$(cat "$calls")|$(there "$server/look")")"
check "an unknown word is a usage line" "2" "$(run sideways > /dev/null; echo $?)"
check "and it isn't turned on as root, which would make root's files" "1|no" "$(FAKE_UID=0 run on > /dev/null; echo "$?|$(there "$server/look/on")")"

fresh
tailscale_says NeedsLogin null https://login.example/a/1 '{}'
output=$(run on)
check_has "the first time on, it gives the link that puts it on your Tailscale" "Open this link and approve it (it lasts half an hour at most): https://login.example/a/1" "$output"
key=$(cat "$server/look/new-key.txt")
check "the key is 43 random characters, only its hash is where the page can read it, and neither file is anyone else's to read" "43|$(printf %s "$key" | sha256sum | cut -d' ' -f1)|600 600" "${#key}|$(cat "$server/look/key/sha256")|$(stat -c %a "$server/look/new-key.txt" "$server/look/key/sha256" | paste -sd' ')"
check "nobody else on the server can look in the folder it shows" "700" "$(stat -c %a "$shown")"
check "and the key is never printed" "0" "$(grep -cF -- "$key" <<< "$output")"
check "it's built, then only those two are started" "docker compose build look|docker compose up -d look look-tunnel" "$(grep -E ' (build|up) ' "$calls" | paste -sd'|')"
tailscale_says Running null "" '{}'
check_has "on Tailscale with no https name, it says what to turn on" "turn on MagicDNS and HTTPS Certificates" "$(run on)"
tailscale_says Running "$address" "" '{}'
check_has "with a name but no leave to be public, it says that instead of claiming to be on" "give tag:look the funnel attribute" "$(run on)"
tailscale_says Running "$address" "" '{"funnel":null}'
output=$(run on)
check_has "and with everything in place it gives the address" "On. Claude's address is https://look.example.ts.net/mcp" "$output"
check_has "and where the key is, though it was made the time before" "The key Claude needs is in look/new-key.txt" "$output"
check "a page that isn't answering is never called on, only its tunnel" "1|0" "$(PAGE_DOWN=yes run > "$case_dir/down"; grep -c "On, but the page itself isn't answering" "$case_dir/down")|$(grep -c '^On, at' "$case_dir/down")"
check_has "and turning it on says so too" "The page itself isn't answering" "$(PAGE_DOWN=yes run on)"
check_has "saying the timer isn't running, with all it takes to put it in place and start it" "sudo install -m 644 host/home-hub-look@.service host/home-hub-look@.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now home-hub-look@you.timer" "$output"
check "turning it on again keeps the same key" "$key" "$(cat "$server/look/new-key.txt")"
check "with the timer running it doesn't mention it" "0" "$(TIMER_ON=yes run on | grep -c timer)"
check_has "status gives the address" "On, at https://look.example.ts.net/mcp" "$(run)"
check_has "and says the key is still lying about" "The key is still written in look/new-key.txt" "$(run)"
output=$(run key)
newer=$(cat "$server/look/new-key.txt")
check "a new key replaces the old one, and isn't printed either" "different|$(printf %s "$newer" | sha256sum | cut -d' ' -f1)|0" "$([ "$newer" = "$key" ] && echo same || echo different)|$(cat "$server/look/key/sha256")|$(grep -cF -- "$newer" <<< "$output")"

check "off stops both and deletes what was shown, and keeps the Tailscale login" "0|Off. Nothing of it is running, and what it was showing and had kept is deleted.|no|no|yes" "$(out=$(run off); echo "$?|$out|$(there "$shown")|$(there "$server/look/on")|$(there "$server/look/tunnel")")"
run on > /dev/null
output=$(STAYS=yes run off)
check "off never says off while one is still there" "1|1|0" "$?|$(grep -c 'may still be open to the internet' <<< "$output")|$(grep -c '^Off' <<< "$output")"
check_has "and status says so too" "one of its containers is still there" "$(run)"
output=$(DOCKER_DOWN=yes run off)
check "nor when Docker can't be asked" "1|0" "$?|$(grep -c '^Off' <<< "$output")"
check "nor does status" "0" "$(DOCKER_DOWN=yes run | grep -c '^Off')"

fresh
output=$(BUILD_FAILS=yes run on)
check "if it can't be built it's off again, and says so" "1|no|1" "$?|$(there "$server/look/on")|$(grep -c "It didn't start, so it's off again" <<< "$output")"
turned_on
OFF_MEANWHILE=yes run refresh > /dev/null
check "turned off while an update was building it, it isn't started again" "0|no" "$(grep -c ' up ' "$calls")|$(there "$case_dir/up")"
turned_on
OFF_AS_IT_STARTS=yes run refresh > /dev/null
check "and turned off just as it starts, it's taken down again" "no" "$(there "$case_dir/up")"
turned_on
run refresh > /dev/null
check "an update makes both again, so a changed list of what the tunnel passes on is read" "1" "$(grep -c 'up -d --force-recreate look look-tunnel' "$calls")"
output=$(FAKE_UID=1001 run on)
check "a user the containers couldn't read for is told, and nothing starts" "1|1" "$?|$(grep -c "run as user 1000 and you're 1001" <<< "$output")"
turned_on
output=$(BUILD_FAILS=yes run refresh)
check "a refresh that fails says so and never fails the update it's part of" "0|1" "$?|$(grep -c "couldn't be brought up to date" <<< "$output")"

turned_on
printf 'patches.sh apply\n\033[31mIn: a batch\033[0m\n' > "$server/patches/.last-run.txt"
touch -d '2026-12-20T10:00:00Z' "$server/patches/.last-run.txt"
mkdir -p "$server/patches/.failures/other" "$shown"
echo 'not ok 3' > "$server/patches/.failures/api.txt"
echo 'not ok 4' > "$server/patches/.failures/other/host-Some.test.sh.txt"
echo old > "$server/code.txt"
echo stale > "$shown/failed-gone.txt"
touch "$server/patches/batch-one.zip" "$server/mystery.txt"
git -C "$server" commit -q --allow-empty -m "42: not on GitHub yet"
run gather
check "it writes the run, each failure, the repo, the health, the switches and the error lines of the containers whose lines can be shown, and takes away a failure that's gone" "changes.txt errors-api.txt errors-kuma.txt errors-sonarr.txt failed-api.txt failed-other-host-some-test-sh.txt faults.txt gadgets.txt health.txt history-day.txt history-week.txt last-run.txt repo.txt space.txt speed.txt switches.txt week-api.txt week-kuma.txt week-sonarr.txt" "$(ls "$shown" | paste -sd' ')"
check "the run keeps its words and loses its colours" "patches.sh apply|In: a batch" "$(paste -sd'|' "$shown/last-run.txt")"
check "and its own time, not the time it was copied" "2026-12-20" "$(date -u -r "$shown/last-run.txt" +%F)"
repo=$(cat "$shown/repo.txt")
check_has "the repo part says what it's on" "42: not on GitHub yet" "$repo"
check_has "how far ahead of GitHub" "GitHub's main hasn't got: 1. Commits there that aren't here: 0." "$repo"
touch -d '2026-12-05T12:00:00Z' "$server/.git/FETCH_HEAD"
sed -i -E "s/ [0-9]+ [+-][0-9]{4}\t/ $(date -d '2026-12-28T00:36:00Z' +%s) +0000\t/" "$server/.git/logs/refs/remotes/origin/main"
git -C "$server" gc -q 2> /dev/null
run gather run
check_has "and when it last heard from GitHub, a push counting as much as a fetch" "it last pushed or fetched 2026-12-28T00:36:00Z" "$(cat "$shown/repo.txt")"
touch -d '2026-12-28T00:40:00Z' "$server/.git/FETCH_HEAD"
run gather run
check_has "whichever was later" "it last pushed or fetched 2026-12-28T00:40:00Z" "$(cat "$shown/repo.txt")"
check_has "which tracked files are changed, by name only" "   M code.txt" "$repo"
check_has "how many files git doesn't know" "besides the ignored ones: 1." "$repo"
check "but never their names" "0" "$(grep -c mystery <<< "$repo")"
check_has "and the zips waiting" " batch-one.zip" "$repo"
health=$(cat "$shown/health.txt")
check_has "health has each container's state and how many error lines" "  api: running, healthy, exit 0, 1 errors, 2 lines" "$health"
check_has "a stopped one is shown as stopped" "  kuma: exited, no check, exit 137" "$health"
check_has "anything odd in a state is unknown" "  sonarr: unknown, no check, exit unknown" "$health"
check "health never copies a log line, and an odd name is left out" "0|0" "$(grep -c 'must never be shown' <<< "$health")|$(grep -c touch <<< "$health")"
check_has "with the disk" "Disk: " "$health"
check_has "and the memory" "Memory: " "$health"
: > "$calls"
run gather run
check "after a patch run only the run and the repo are written again, so nothing waits on Docker" "" "$(cat "$calls")"
check "nothing half-written is left" "" "$(find "$shown" -name '.new-*')"

turned_on
said() {
  printf '%s\n' "$1" > "$server/patches/.last-run.txt"
  run gather run
  cat "$shown/last-run.txt"
}
held() {
  local out
  out=$(said "before $2 after")
  if [[ "$out" == "Held back: "* ]] && [[ "$out" != *"$2"* ]]; then check "$1" held held; else check "$1" held "$out"; fi
}
check_has "a run with a secret in it is held back whole, naming the setting" "Held back: it holds the value of API_TOKEN, which is a secret." "$(said "x $token y")"
check "and nothing of the secret or the words round it is kept" "0|0" "$(grep -cF -- "$token" "$shown/last-run.txt")|$(grep -c '^x' "$shown/last-run.txt")"
held "even with a colour in the middle of it" "$(printf '%s\033[1m%s' "${token:0:9}" "${token:9}")"
held "or cut over two lines" "$(printf '%s\n%s' "${token:0:9}" "${token:9}")"
cat > "$server/api/.env" << 'ENV'
export PLUG_PASSWORD="it's a secret" # a note
SHORT_KEY='abc123'
NTFY_TOPIC = made-up-topic
HEALTHCHECK_URL=https://ping.example/11111111-2222-3333-4444-555555555555
CAMERA_URL=rtsp://me:hunter22@192.0.2.9/live
RADARR_URL=http://radarr:7878
RTT_TOKEN_KIND=refresh
SPOTIFY_KEY=on
HOME_PHONE=07700900123
ESCAPED_PASSWORD="ab\"cdefgh"
DOLLAR_PASSWORD="ij$$klmnop"
DOTTED.TOKEN=qrstuvwx
SHORT_URL=//me:yzabcdef@192.0.2.9
SLASH_URL=http://me:gh/ijklm@192.0.2.9
FEED_URL=https://feed.example/1010-live-disruptions/incidents.xml
ENV
printf 'WINDOWS_TOKEN=line-ending-value\r\n' >> "$server/api/.env"
printf 'BRAIN_SECRET=in-another-file\n' > "$server/.env"
held "a value in double quotes with a note after it" "it's a secret"
held "one in single quotes" "abc123"
held "one with spaces round the equals" "made-up-topic"
held "one from a file with Windows line endings" "line-ending-value"
held "one from another settings file" "in-another-file"
held "the secret part of an address, without the rest of it" "11111111-2222-3333-4444-555555555555"
held "and an address's password" "hunter22"
held "one with a quote escaped in it" 'ab"cdefgh'
held "one with a doubled dollar, as Compose reads it" 'ij$klmnop'
held "one whose name has a dot in it" "qrstuvwx"
held "a password in an address with no http" "yzabcdef"
held "and one with a slash in it" "gh/ijklm"
check "plain words in a public address hold nothing back" "asked for 1010-live-disruptions" "$(said "asked for 1010-live-disruptions")"
held "a private key, whoever's it is" "-----BEGIN PRIVATE KEY-----"
held "a GitHub token that's in no settings file" "ghp_$(printf 'a%.0s' $(seq 36))"
check "a plain address, a switch and a word that only says what kind of token it is hold nothing back" "asks http://radarr:7878 to refresh, on" "$(said "asks http://radarr:7878 to refresh, on")"
check "a phone number is taken out, and the rest is shown" "rang [HOME_PHONE] twice" "$(said "rang 07700900123 twice")"
check "so is a login in any address, and the name of your home folder" "from https://[login]@example.invalid/x in ~/docker" "$(said "from https://a:b@example.invalid/x in $server")"
cp "$server/api/.env" "$case_dir/whole.env"
printf 'BROKEN_TOKEN abcdefghijkl\n' >> "$server/api/.env"
check_has "a line that isn't a setting holds everything back, since what's on it could be a secret, and it's named by number only" "Held back: line 17 of api/.env isn't a setting on one line" "$(said "bad line: BROKEN_TOKEN abcdefghijkl")"
cp "$case_dir/whole.env" "$server/api/.env"
printf 'LONG_KEY="first\nsecond"\n' >> "$server/api/.env"
check_has "so does a value that goes on to the next line" "Held back: line 17 of api/.env" "$(said second)"
cp "$case_dir/whole.env" "$server/api/.env"
printf '{"accounts":[{"refresh":"made-up-google-refresh-token"}]}' > "$server/google/tokens.json"
held "a sign-in the API keeps in its own folder" "made-up-google-refresh-token"
run key > /dev/null
held "and this page's own new key" "$(cat "$server/look/new-key.txt")"
echo '{broken' > "$server/google/tokens.json"
check_has "if a sign-in can't be read, nothing is shown, since it couldn't be checked" "Held back: a sign-in kept in google/ couldn't be read" "$(said plain)"
mv "$server/google/tokens.json" "$case_dir/broken"
mkfifo "$server/google/tokens.json"
check_has "a pipe left in its place holds it back too, and doesn't hang it" "Held back: a sign-in kept in google/" "$(said plain)"
mv "$server/google/tokens.json" "$case_dir/pipe"
{ echo; head -c 1100000 /dev/zero | tr '\0' 'a'; } >> "$server/api/.env"
check_has "nor is it shown when a settings file is too big to check" "Held back: api/.env couldn't be read" "$(said plain)"

turned_on
ln -s "$server/api/.env" "$server/patches/.last-run.txt"
run gather run
check "a link in place of the run is never followed" "no" "$(there "$shown/last-run.txt")"
turned_on
{ echo "first $token"; seq 1 20000; echo end; } > "$server/patches/.last-run.txt"
run gather run
check_has "a long run is checked before it's cut, so a secret in the part that's cut is still found" "Held back" "$(cat "$shown/last-run.txt")"
{ echo first; seq 1 20000; echo end; } > "$server/patches/.last-run.txt"
run gather run
check "a long one with none keeps both ends and says so between them" "first|1|end|yes" "$(head -n 1 "$shown/last-run.txt")|$(grep -c '^(The middle was cut out.)$' "$shown/last-run.txt")|$(tail -n 1 "$shown/last-run.txt")|$([ "$(stat -c %s "$shown/last-run.txt")" -le 60100 ] && echo yes)"
mkdir -p "$server/patches/.failures"
{ printf '%s and half a line\n' "${token:10}"; yes 'a line of a failed test' | head -n 3000; } | head -c 60000 > "$server/patches/.failures/api.txt"
run gather run
check "a failure that was cut to fit loses its first line, which could hold half a secret" "0|yes" "$(grep -cF -- "${token:10}" "$shown/failed-api.txt")|$(grep -q 'a line of a failed test' "$shown/failed-api.txt" && echo yes)"

turned_on
for n in 2 3 4 5 6; do echo "run $n" > "$server/patches/.last-run-$n.txt"; done
echo "run 1 $token" > "$server/patches/.last-run.txt"
mkdir -p "$shown"
run gather run
check "the four runs before the last are shown too and no more, each checked by itself" "Held back|run 2|run 3|run 4|run 5|no" "$(cut -d: -f1 "$shown/last-run.txt")|$(cat "$shown/last-run-2.txt" "$shown/last-run-3.txt" "$shown/last-run-4.txt" "$shown/last-run-5.txt" | paste -sd'|')|$(there "$shown/last-run-6.txt")"
rm "$server/patches/.last-run-5.txt"
run gather run
check "and one that's gone from patches/ goes from there" "no" "$(there "$shown/last-run-5.txt")"

turned_on
mkdir -p "$server/api/src/modules/settings" "$server/jarvis/src"
cat > "$server/api/src/modules/settings/registry.ts" << 'CODE'
  { key: "DEALS", name: "deals", category: "building", phone: "both" },
  { key: "WALL_GLOW", name: "glow", category: "wall", words: ["off", "dim", "on"], phone: "desk" },
  { key: "WALL_LOOK", name: "look", category: "wall", words: ["new", "old"], unset: "old", phone: "desk" },
  { key: "FORECAST_SOURCE", name: "source", category: "day", words: ["both"], phone: "desk" },
  { key: "FIND_PHONE_RING", name: "ring", category: "phone", words: ["until", "once"], phone: "desk" },
  { key: "MORNING", name: "morning", category: "day", phone: "both" },
CODE
printf '    JARVIS_VOICES: onOff(config.voices),\n    JARVIS_EARS: config.ears,\n' > "$server/jarvis/src/switches.ts"
printf 'API_TOKEN=%s\nDEALS=on\nTALK="off" # not yet\nWALL_GLOW=dim\nMORNING=\nFORECAST_SOURCE=my-own-words\nHOME_PHONE=07700900123\nPLAIN=also-private\nFIND_PHONE_RING=until\nDEALS=off\n' "$token" > "$server/api/.env"
printf 'JARVIS_VOICES=on\n' > "$server/jarvis/.env"
printf 'OLD_ONE=on\n' > "$server/api/.env.bak"
run gather
switches=$(cat "$shown/switches.txt")
check "each switch is under its file and how it's set, the lower line counting, with a word only if it's one the hub lists" "api/.env, off: DEALS, TALK|api/.env, dim: WALL_GLOW|api/.env, until: FIND_PHONE_RING|api/.env, set to something that isn't shown here: FORECAST_SOURCE, MORNING|jarvis/.env, on: JARVIS_VOICES" "$(grep '\.env' <<< "$switches" | paste -sd'|')"
check_has "the ones in no file are named, with how one starts when the hub says" "most start off): JARVIS_EARS, WALL_LOOK (old)" "$switches"
check "no other setting is there, by name or by value" "0" "$(grep -cE 'API_TOKEN|HOME_PHONE|PLAIN|OLD_ONE|private|my-own|0770|made-up' <<< "$switches")"

turned_on
printf 'API_TOKEN=%s\nHOME_PHONE=07700900123\n' "$token" > "$server/api/.env"
cat > "$case_dir/logs-api" << 'LOG'
a quiet line about a film
[Error] no reply from 192.0.2.7:8080 for you@example.com
   at Sender.send (/app/src/send.ts:41:10)
2026-12-27T18:20:04 fatal: GET http://sonarr:8989/api?apikey=abcdefabcdef&title=x failed
error {"token":"zyxwvu","authorization": "Bearer abcdefghijkl","msg":"rang 07700900123"}
error id 0f8fad5b-d9cb-469f-a165-70867728950e from fe80::1c2a:3bff:fe4d:5e6f and aa:bb:cc:dd:ee:ff at 18:20:04
error {\"token\":\"tok3nvalue\"} "X-Api-Key":["k3yvalue"] Authorization: Token abcxyz
error at x\n192.0.2.7:80 and 2a00:23c5:1::/64 for /find?my+film and /near/ZZ99%209ZZ, std::string
LOG
printf 'HOME_POSTCODE=ZZ99 9ZZ\n' >> "$server/api/.env"
run gather
errors=$(cat "$shown/errors-api.txt")
check "only lines that look like errors are kept, with the indented ones under them" "7|0|1" "$(grep -c . <<< "$errors")|$(grep -c film <<< "$errors")|$(grep -c 'at Sender.send (/app/src/send.ts:41:10)' <<< "$errors")"
check_has "addresses and emails are taken out" "[Error] no reply from [address]:8080 for [email]" "$errors"
check_has "so is everything after the question mark in an address, and not the time" "2026-12-27T18:20:04 fatal: GET http://sonarr:8989/api?[left out] failed" "$errors"
check "and what follows a word like token, though it's in no settings file, and a personal setting" "0|1" "$(grep -cE 'zyxwvu|abcdef|07700' <<< "$errors")|$(grep -c 'rang \[HOME_PHONE\]' <<< "$errors")"
check_has "and long codes and device addresses" "error id [code] from [address] and [address] at 18:20:04" "$errors"
check "nor is anything when it's written the ways logs write it" 'error {\"token\":[left out]} "X-Api-Key":[[left out]] Authorization: [left out]|error at x\n[address]:80 and [address]/64 for /find?[left out] and /near/[HOME_POSTCODE], std::string' "$(tail -n 2 <<< "$errors" | paste -sd'|')"
{ printf 'error http://x/?a=%s %s\n' "$(printf 'b%.0s' $(seq 19950))" "$token"; } > "$case_dir/logs-api"
run gather
check_has "a secret far along a long line is still found, not cut in two" "Held back: it holds the value of API_TOKEN" "$(cat "$shown/errors-api.txt")"
printf 'error http://x/?a=%s the end\n' "$(printf 'b%.0s' $(seq 3000))" > "$case_dir/logs-api"
run gather
check "what's past the first 2,000 characters of a line is left out" "error http://x/?[left out]" "$(cat "$shown/errors-api.txt")"
for one in a a- 1- token= 1: '?'; do printf 'error %s\n' "$(yes "$one" | head -n 20000 | tr -d '\n')"; done > "$case_dir/logs-api"
SECONDS=0
run gather
check "very long lines of any shape don't hold it up" "yes" "$([ "$SECONDS" -lt 6 ] && echo yes || echo "$SECONDS seconds")"
echo "error with $token in it" > "$case_dir/logs-api"
run gather
check_has "error lines with a secret in them are held back whole" "Held back: it holds the value of API_TOKEN" "$(cat "$shown/errors-api.txt")"
{ seq -f 'error %g' 1 60; printf 'error %s\n' "$(printf 'word %.0s' $(seq 400))"; } > "$case_dir/logs-api"
run gather
check "only the last 40 are kept, and a long one is cut" "40|error 22|yes" "$(grep -c . "$shown/errors-api.txt")|$(head -n 1 "$shown/errors-api.txt")|$(tail -n 1 "$shown/errors-api.txt" | grep -q ' (cut)$' && echo yes)"
check_has "though all of them are counted" "api: running, healthy, exit 0, 61 errors, 61 lines" "$(cat "$shown/health.txt")"
echo fine > "$case_dir/logs-api"
run gather
check "once there are none the file goes" "no" "$(there "$shown/errors-api.txt")"
{ seq -f 'error %g' 1 41; } > "$case_dir/refused-api"
: > "$calls"
run gather
check "Docker's own word that it can't read a container's log isn't counted or shown as that container's error" "api: running, healthy, exit 0, 41 errors, 41 lines|40|error 2|error 41" "$(grep -o 'api: .*' "$shown/health.txt")|$(grep -c . "$shown/errors-api.txt")|$(head -n 1 "$shown/errors-api.txt")|$(tail -n 1 "$shown/errors-api.txt")"
check "each container's log is asked for by its name, without reading every compose file again for each one" "0|4" "$(grep -c 'compose .*logs' "$calls")|$(grep -cE '^docker logs --timestamps --since [0-9]+ -- [a-z]+$' "$calls")"
listed=$(sed -n 's/^errors_of="\(.*\)"$/\1/p' "$here/look.sh")
check "what's heard or said aloud, the names looked up on your network, and the page's own login are never in the lines it can show" "" "$(for one in ears whisper openwakeword piper kokoro jarvis adguard look look-tunnel mcp; do [[ "$listed" != *" $one "* ]] || echo "$one"; done)"
check "and every one that is, is a service here" "" "$(for one in $listed; do grep -q "^  $one:$" "$here/../docker-compose.yaml" || echo "$one"; done)"

turned_on
check_has "before anything has asked, status says so" "Claude hasn't asked anything yet." "$(run)"
visit() {
  printf 'Since %s: asked %s, last %s, refused %s by address, %s by key, %s for another path.\n' "$@"
}
{ visit 2026-12-27T12:00:00Z 0 never 0 0 0; echo 'something else'; visit 2026-12-27T12:00:00Z 4 'get_repo at 2026-12-27T13:00:00Z' 1 2 3; visit 2026-12-27T14:00:00Z 0 never 0 0 5; } > "$case_dir/look-says"
output=$(run)
check_has "status says when Claude last asked, for what and how often, over every time it's started" "Claude last asked at 2026-12-27T13:00:00Z (get_repo), and has asked 4 in all since 2026-12-27T12:00:00Z." "$output"
check_has "and how many were turned away" "Turned away since then: 1 from an address that isn't Claude's, 2 with no key or a wrong one, 8 for a page that isn't there." "$output"
visit 2026-12-28T09:00:00Z 2 'get_health at 2026-12-28T10:00:00Z' 0 1 0 > "$case_dir/look-says"
run gather
check_has "the count carries on when the container is made again, and nothing is counted twice" "Claude last asked at 2026-12-28T10:00:00Z (get_health), and has asked 6 in all since 2026-12-27T12:00:00Z." "$(run)"
visit 2026-12-28T09:00:00Z 7 'get_health at 2026-12-28T11:00:00Z' 0 1 0 > "$case_dir/look-says"
sed -i 's/&& gather ||/||/' "$server/host/look.sh"
run refresh > /dev/null
cp "$here/look.sh" "$server/host/"
check_has "and it's saved before an update makes the container again" "asked 11 in all" "$(run)"
check "none of that is where Claude can read it" "0" "$(grep -l 'asked 11\|^Since ' "$shown"/* | wc -l)"
visit 2026-12-29T09:00:00Z 0 never 0 0 0 > "$case_dir/look-says"
rm "$server/look/visits.txt"
check_has "with refusals or none and no question, it says nothing was asked" "Claude has asked nothing since 2026-12-29T09:00:00Z." "$(run)"

turned_on
{ visit 2026-12-27T12:00:00Z 50 'get_repo at 2026-12-27T13:00:00Z' 0 0 0; for n in $(seq -w 0 59); do visit "2026-12-27T14:$n:00Z" 0 never 0 0 0; done; } > "$case_dir/look-says"
run gather
visit 2026-12-27T12:00:00Z 1 'get_repo at 2026-12-27T12:01:00Z' 0 0 0 > "$case_dir/look-says"
run gather
check_has "a log that's cut short never takes the count down" "has asked 50 in all" "$(run)"
check "and starts with nothing asked don't pile up" "2" "$(wc -l < "$server/look/visits.txt")"
visit 2026-12-28T09:00:00Z 3 'get_repo at 2026-12-28T10:00:00Z' 0 0 0 > "$case_dir/look-says"
FAKE_UID=0 run > /dev/null
check "looking as root doesn't touch the count, which would leave it root's" "0" "$(grep -c '^Since 2026-12-28' "$server/look/visits.txt")"
: > "$calls"
run off > /dev/null
check "off takes it off the internet first, then saves the count, then removes the rest" "docker rm -f look-tunnel|docker logs look|docker rm -f look-tunnel look|53" "$(grep -E '^docker (rm|logs) ' "$calls" | paste -sd'|')|$(awk '{ all += $4 } END { print all }' "$server/look/visits.txt")"
turned_on
mkdir -p "$shown"
echo 'error old' > "$shown/errors-api.txt"
DOCKER_DOWN=yes run gather
check "when Docker can't be asked, old error lines go rather than pass for new ones" "no" "$(there "$shown/errors-api.txt")"

history_tests() {
  local at
  turned_on
  mkdir -p "$case_dir/sys/class/thermal/thermal_zone0" "$case_dir/sys/class/thermal/thermal_zone1"
  echo acpitz > "$case_dir/sys/class/thermal/thermal_zone0/type"; echo 27000 > "$case_dir/sys/class/thermal/thermal_zone0/temp"
  echo x86_pkg_temp > "$case_dir/sys/class/thermal/thermal_zone1/type"; echo 71000 > "$case_dir/sys/class/thermal/thermal_zone1/temp"
  app() { printf '%s|%s|%s|%s|%s|%s|%s\n' "$@"; }
  { app api aaaaaaaaaaaaaaaa 0 2026-12-01T10:00:00.5Z running 0 false; app kuma bbbbbbbbbbbbbbbb 0 2026-12-01T10:00:00.5Z running 0 false; } > "$case_dir/inspect"
  printf 'error: no reply after 12 ms\nfine\nerror: no reply after 9 ms\nerror: a full disk\n' > "$case_dir/logs-api"
  echo fine > "$case_dir/logs-kuma"
  run gather
  check_has "health has how hot the processor is, not the first sensor it comes to" "Heat: 71 C." "$(cat "$shown/health.txt")"
  check "lines already counted aren't counted again five minutes on" "3|3" "$(run gather; awk -F'\t' '$2 == "api" { all += $3 } END { print all }' "$server/look/history/errors.tsv")|$(python3 -I -c 'import json, sys; print(sum(one["count"] for one in json.load(open(sys.argv[1]))["kinds"].values()))' "$server/look/history/kinds-api.json")"
  check_has "the same error with another number in it is put together, with how many there were" "2 times, first " "$(cat "$shown/week-api.txt")"
  check "one that hears or speaks is counted, and none of its lines are kept" "yes|no" "$(cp "$case_dir/logs-api" "$case_dir/look-says"; echo $(($(date +%s) - 600)) > "$server/look/history/until"; run gather; cut -f2 "$server/look/history/errors.tsv" | grep -q '^look$' && echo yes)|$(there "$server/look/history/kinds-look.json")"
  check_has "the day is there by the hour" " | 71 | " "$(cat "$shown/history-day.txt")"
  at=$(date -u -d '-30 seconds' +%Y-%m-%dT%H:%M:%S.5Z)
  { app api cccccccccccccccc 0 "$at" running 0 false; app kuma bbbbbbbbbbbbbbbb 0 2026-12-01T10:00:00.5Z exited 137 true; } > "$case_dir/inspect"
  run gather
  check "what was made again and what stopped are told, and that it ran out of memory" "1|1" "$(grep -c 'api was made again' "$shown/history-week.txt")|$(grep -c 'kuma stopped, exit 137, out of memory' "$shown/history-week.txt")"
  : > "$calls"
  run gather
  check "Docker is only asked for the few facts that hold no setting" "docker inspect --type container --format {{slice .Name 1}}|{{.Id}}|{{.RestartCount}}|{{.State.StartedAt}}|{{.State.Status}}|{{.State.ExitCode}}|{{.State.OOMKilled}} api look kuma x sonarr" "$(grep '^docker inspect' "$calls")"
  printf 'error with %s in it\n' "$token" > "$case_dir/logs-api"
  echo $(($(date +%s) - 600)) > "$server/look/history/until"
  run gather
  check_has "a secret in any of the week's lines holds that container's week back whole" "Held back: it holds the value of API_TOKEN" "$(cat "$shown/week-api.txt")"
  DOCKER_DOWN=yes run gather
  check "when Docker can't be asked, nothing is said to have been taken away" "0" "$(grep -c 'was taken away' "$shown/history-week.txt")"
  run off > /dev/null
  check "off deletes what was kept too" "no|no" "$(there "$server/look/history")|$(there "$server/look/use")"
}
history_tests

report_tests() {
  turned_on
  printf 'patches.sh apply, started 2026-12-31T10:00:00Z\n\n#12 0.3 npm progress\nIn: one\n' > "$server/patches/.last-run.txt"
  printf 'patches.sh apply, started 2026-12-31T10:00:00Z\nWorked, with %s\n' plain > "$server/patches/.last-report.txt"
  printf 'patches.sh apply, started 2026-12-30T10:00:00Z\n\nIn: older\n' > "$server/patches/.last-run-2.txt"
  printf 'patches.sh undo, started 2026-12-29T10:00:00Z\nWrong one\n' > "$server/patches/.last-report-2.txt"
  run gather run
  check "a run's report is shown without the line that pairs them, and Docker's progress is left out of the run" "Worked, with plain|0|1" "$(cat "$shown/last-report.txt")|$(grep -c 'npm progress' "$shown/last-run.txt")|$(grep -c "were left out" "$shown/last-run.txt")"
  check "a report that belongs to another run is never shown as this one's" "no" "$(there "$shown/last-report-2.txt")"
  printf 'patches.sh apply, started 2026-12-31T10:00:00Z\nWorked, with %s\n' "$token" > "$server/patches/.last-report.txt"
  run gather run
  { sed -n 1p "$server/patches/.last-run.txt"; printf 'Failed\n%s%s\n' "$(printf 'x%.0s' $(seq 380))" "$token"; } > "$server/patches/.last-report.txt"
  run gather run
  check "a secret across where a long line is cut is found before it's cut" "0" "$(grep -c 'made-up' "$shown/last-report.txt")"
  { sed -n 1p "$server/patches/.last-run.txt"; echo 'Failed. The headline'; seq 1 20000; } > "$server/patches/.last-report.txt"
  run gather run
  check "a long report keeps its headline" "Failed. The headline|(The end was cut off.)" "$(head -n 1 "$shown/last-report.txt")|$(tail -n 1 "$shown/last-report.txt")"
  printf 'patches.sh apply, started 2026-12-31T10:00:00Z\n\nIn: one %s\n' "$token" > "$server/patches/.last-run.txt"
  printf 'patches.sh apply, started 2026-12-31T10:00:00Z\nWorked\n' > "$server/patches/.last-report.txt"
  run gather run
  check_has "when the run is held back its report is too" "Held back: it holds the value of API_TOKEN" "$(cat "$shown/last-report.txt")"
  printf 'patches.sh apply, started 2026-12-31T10:00:00Z\n\nIn: one\n' > "$server/patches/.last-run.txt"
  check_has "a report is checked for secrets like everything else" "Held back: it holds the value of API_TOKEN" "$(cat "$shown/last-report.txt")"
  rm "$server/patches/.last-report.txt"
  run gather run
  check "and it goes when its own is gone" "no" "$(there "$shown/last-report.txt")"
}
report_tests

space_tests() {
  turned_on
  printf '{"at":"2026-12-31T10:00:00Z","apps":[{"name":"jellyfin","bytes":734003200},{"name":"api","bytes":104857600}]}' > "$case_dir/memory-use.json"
  printf '{"at":"2026-12-31T06:00:00Z","folders":[{"id":"films","bytes":107374182400,"whole":true},{"id":"app-api","bytes":2097152,"whole":true}],"images":5368709120,"oldImages":2147483648,"buildLeftovers":1073741824,"volumes":0,"missed":[]}' > "$case_dir/disk-use.json"
  run gather
  check "what uses the memory and disk is there, biggest first" "  700 MB, jellyfin|  100 MB, api|  100.0 GB, Films" "$(grep -E '^  .*(jellyfin|api$|Films|Docker images)' "$shown/space.txt" | grep -v Docker | paste -sd'|')"
  check_has "with what could be cleared" "About 3.0 GB of that is old images and build leftovers" "$(cat "$shown/space.txt")"
  : > "$calls"
  run gather
  check "memory is measured each time, and the disk, which takes longer, isn't again so soon" "runner measure memory-use $server/look/use" "$(grep '^runner' "$calls")"
  touch -d '7 hours ago' "$server/look/use/disk-use.json" "$server/look/use/.disk-tried"
  : > "$calls"
  run gather
  check "after 6 hours it is" "1" "$(grep -c '^runner measure disk-use' "$calls")"
  rm "$case_dir/disk-use.json" "$server/look/use/disk-use.json"
  touch -d '7 hours ago' "$server/look/use/.disk-tried"
  run gather
  : > "$calls"
  run gather
  check "one that couldn't be measured isn't tried again every 5 minutes" "0" "$(grep -c '^runner measure disk-use' "$calls")"
}
space_tests

gadget_tests() {
  local at
  turned_on
  at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
  printf '{"gadgets":[{"id":"ab12","kind":"pad","heardAt":"%s","plugged":false,"runs":"0123456789ab","wants":"0123456789ab","board":"Raspberry Pi Pico 2 W","last":"done"},{"id":"cd34","kind":"robot","name":"Made up name","ip":"192.0.2.9","heardAt":null,"plugged":false,"runs":null,"wants":"0123456789ab"}]}' "$at" > "$case_dir/gadgets.json"
  run gather
  check_has "each gadget is there by what it is, on or not, with its version" "  Game pad: on now; runs version 0123456789ab, which is the newest" "$(cat "$shown/gadgets.txt")"
  check "never by the name it was given or an address" "1|0" "$(grep -c '^  Robot: ' "$shown/gadgets.txt")|$(grep -cE 'Made up|192|ab12|cd34' "$shown/gadgets.txt")"
  printf '{"why":"locked"}' > "$case_dir/gadgets.json"
  run gather
  check_has "locked down, it says so and lists none" "The hub is locked down" "$(cat "$shown/gadgets.txt")"
}
gadget_tests

notes_tests() {
  local output key name
  fresh
  check "notes can't be turned on while the page is off" "1|no" "$(run notes on > /dev/null; echo "$?|$(there "$server/look/key/notes-sha256")")"
  turned_on
  tailscale_says Running "$address" "" '{"funnel":null}'
  run on > /dev/null
  check "the page on by itself takes no notes: no key for them, and nothing it can write to" "no|0|Brain notes: Claude can't leave any (switched off)." "$(there "$server/look/key/notes-sha256")|$(grep -c 'look-notes.yaml' "$calls")|$(run notes)"
  output=$(run notes on)
  key=$(cat "$server/look/new-notes-key.txt")
  check_has "turned on, it gives the notes' own address" "https://look.example.ts.net/notes" "$output"
  check "with its own key, never printed, and only its hash where the page reads" "different|0|$(printf %s "$key" | sha256sum | cut -d' ' -f1)|600" "$([ "$key" = "$(cat "$server/look/new-key.txt")" ] && echo same || echo different)|$(grep -cF -- "$key" <<< "$output")|$(cat "$server/look/key/notes-sha256")|$(stat -c %a "$server/look/new-notes-key.txt")"
  check "and only then is the page made with the folder it can write to" "1" "$(grep -c 'compose -f docker-compose.yaml -f compose/docker-compose.look-notes.yaml up -d --force-recreate look look-tunnel' "$calls")"
  name=$(printf 'a%.0s' $(seq 32)).json
  drop() { printf '{"title":"%s","text":"%s"}' "$1" "$2" > "$server/look/notes/in/${3:-$name}"; }
  drop "A made up note" "Source: here\\nmore"
  echo 201 > "$case_dir/hub-says"
  run gather
  check "a note goes to the hub, which puts it in the inbox, and is gone from the page's folder" '{"title": "A made up note", "text": "Source: here\nmore", "timed": true}|no' "$(cat "$case_dir"/sent-*)|$(there "$server/look/notes/in/$name")"
  check_has "and health says it went in" "0 waiting to go into the inbox, 1 put there in the last day." "$(cat "$shown/health.txt")"
  rm "$case_dir"/sent-*
  drop "Another" "holds $token"
  run gather
  check "a note with one of the server's secrets in it never reaches the inbox and isn't kept" "0|no" "$(find "$case_dir" -name 'sent-*' | wc -l)|$(there "$server/look/notes/in/$name")"
  check_has "and health says why, without the secret" "Turned away in the last day: 1 it held something that looks like a secret." "$(cat "$shown/health.txt")"
  drop "A third" "fine"
  echo '{"a":[' > "$server/google/broken.json"
  run gather
  check "one that can't be checked waits" "0|yes" "$(find "$case_dir" -name 'sent-*' | wc -l)|$(there "$server/look/notes/in/$name")"
  rm "$server/google/broken.json"
  for said in locked unsure "no answer" 503 409; do
    echo "$said" > "$case_dir/hub-says"
    run gather
    check "with the hub saying $said it waits too" "yes" "$(there "$server/look/notes/in/$name")"
  done
  mv "$server/look/notes/.check" "$case_dir/check-kept" 2> /dev/null
  echo "in the way" > "$server/look/notes/.check"
  run gather > /dev/null
  check "nor is a note lost when the check itself can't be made" "yes" "$(there "$server/look/notes/in/$name")"
  rm "$server/look/notes/.check"
  echo 404 > "$case_dir/hub-says"
  run gather
  check_has "and health says what they're waiting for" "1 waiting to go into the inbox, 1 put there in the last day. They're waiting because note uploads are switched off on the hub (MEMORY_UPLOAD)." "$(cat "$shown/health.txt")"
  echo 400 > "$case_dir/hub-says"
  run gather
  check "one the hub refuses isn't tried for ever" "no" "$(there "$server/look/notes/in/$name")"
  rm -f "$case_dir"/sent-*
  echo 201 > "$case_dir/hub-says"
  drop "Held back: a page couldn't be checked for secrets" text
  run gather
  check "a title in the check's own words neither blocks the notes nor loses one" "1|no" "$(find "$case_dir" -name 'sent-*' | wc -l)|$(there "$server/look/notes/in/$name")"
  rm -f "$case_dir"/sent-*
  ln -s "$server/api/.env" "$server/look/notes/in/$name"
  echo '{"title":"x"}' > "$server/look/notes/in/$(printf 'b%.0s' $(seq 32)).json"
  drop "Odd name" text "../in/odd.json"
  run gather
  check "a link, a broken note and any other name are never sent" "0" "$(find "$case_dir" -name 'sent-*' | wc -l)"
  rm -f "$server/look/notes/in/"*
  for n in $(seq 20); do echo "$(date +%s) filed"; done > "$server/look/notes/log.txt"
  drop "Too many" text
  run gather
  check "after 20 in a day the next waits" "0|yes" "$(find "$case_dir" -name 'sent-*' | wc -l)|$(there "$server/look/notes/in/$name")"
  output=$(run notes key)
  check "a new notes key leaves the page's own key alone" "different|same" "$([ "$(cat "$server/look/new-notes-key.txt")" = "$key" ] && echo same || echo different)|$([ "$(printf %s "$(cat "$server/look/new-key.txt")" | sha256sum | cut -d' ' -f1)" = "$(cat "$server/look/key/sha256")" ] && echo same)"
  drop "Holds the key" "$(cat "$server/look/new-notes-key.txt")"
  : > "$server/look/notes/log.txt"
  run gather
  check "a note with the notes key itself in it is turned away" "0" "$(find "$case_dir" -name 'sent-*' | wc -l)"
  drop "Left over" text
  echo locked > "$case_dir/hub-says"
  : > "$calls"
  check "root is refused, whose files the page's own user couldn't write to" "1|1" "$(FAKE_UID=0 run notes off > /dev/null; echo $?)|$(FAKE_UID=0 run notes key > /dev/null; echo $?)"
  : > "$calls"
  output=$(run notes off)
  check "off, its key is gone, the page is made again without the folder, and a note still waiting is kept and named" "no|no|1|0|yes" "$(there "$server/look/key/notes-sha256")|$(there "$server/look/new-notes-key.txt")|$(grep -c '^docker compose up -d --force-recreate look look-tunnel' "$calls")|$(grep -c look-notes.yaml "$calls")|$(there "$server/look/notes/in/$name")"
  check_has "with what to do about it" "Off. 1 of its notes hadn't gone into the inbox yet." "$output"
  run gather
  check "and while it's off nothing is sent" "yes" "$(there "$server/look/notes/in/$name")"
  output=$(UP_FAILS=yes run notes on)
  check "if it can't start with notes, they're off again" "1|no" "$?|$(there "$server/look/key/notes-sha256")"
}
notes_tests

zips_tests() {
  local output key name sha old
  make_zip() {
    python3 -I - "$1" "$2" "${3:-}" << 'PY'
import json, sys, zipfile
path, name, more = sys.argv[1:4]
batch = {"format": 1, "name": name, "base": {"commit": "a" * 40, "tree": "b" * 40}, "patches": [{"name": "one", "file": "01-one.patch", "subject": "One plain line", "tree": "c" * 40}]}
with zipfile.ZipFile(path, "w") as out:
    out.writestr("batch.json", json.dumps(batch))
    out.writestr("01-one.patch", "a patch " + more)
    if more == "sneaky":
        out.writestr("run.sh", "echo no")
PY
  }
  arrive() {
    local made="$case_dir/made.zip"
    [ -z "${3:-}" ] || cp "$3" "$made"
    [ -n "${3:-}" ] || make_zip "$made" "$2" "${4:-$1}"
    sha=$(sha256sum "$made" | cut -d' ' -f1)
    cp "$made" "$server/look/zips/in/$sha.zip"
    printf '{"file":"%s","chat":"%s"}' "$1" "${5:-A made up chat}" > "$server/look/zips/in/$sha.json"
  }
  in_store() { find "$server/patches" -maxdepth 1 -name '*.zip' -printf '%f\n' | LC_ALL=C sort | paste -sd' '; }
  told() { cat "$case_dir/told" 2> /dev/null | paste -sd';'; }
  fresh
  check "zips can't be turned on while the page is off" "1|Claude's page is off, and zips come in through it. Turn it on first: bash host/look.sh on|no" "$(out=$(run zips on); echo "$?|$out|$(there "$server/look/key/zips-sha256")")"
  turned_on
  tailscale_says Running "$address" "" '{"funnel":null}'
  echo open > "$case_dir/lock-says"
  echo 200 > "$case_dir/phone-says"
  run on > /dev/null
  check "the page on by itself takes no zips: no key for them, and nothing it can write to" "no|0|Zips: Claude can't send any (switched off)." "$(there "$server/look/key/zips-sha256")|$(grep -c 'look-zips.yaml' "$calls")|$(run zips)"
  mkdir -p "$server/look/zips/in"
  arrive batch-early.zip early
  run gather
  check "and one that's in its folder anyway goes nowhere" "" "$(in_store)"
  rm "$server/look/zips/in/"*
  output=$(run zips on)
  key=$(cat "$server/look/new-zips-key.txt")
  check_has "turned on, it gives the zips' own address" "https://look.example.ts.net/zips" "$output"
  check_has "and says the timer's new file has to be installed while it isn't" "sudo install -m 644 host/home-hub-look@.service" "$output"
  cp "$server/host/home-hub-look@.service" "$case_dir/units/"
  check "but not once it is" "0" "$(run zips on | grep -c 'sudo install')"
  check "its own key is never printed, and only its hash is where the page reads" "different|0|$(printf %s "$key" | sha256sum | cut -d' ' -f1)|600" "$([ "$key" = "$(cat "$server/look/new-key.txt")" ] && echo same || echo different)|$(grep -cF -- "$key" <<< "$output")|$(cat "$server/look/key/zips-sha256")|$(stat -c %a "$server/look/new-zips-key.txt")"
  check "and only then is the page made with the folder it can write to" "2" "$(grep -c 'compose -f docker-compose.yaml -f compose/docker-compose.look-zips.yaml up -d --force-recreate look look-tunnel' "$calls")"
  check "with notes on too it has both folders" "1" "$(run notes on > /dev/null; grep -c -- '-f compose/docker-compose.look-notes.yaml -f compose/docker-compose.look-zips.yaml up -d --force-recreate' "$calls")"
  run notes off > /dev/null

  arrive batch-made-up.zip made-up
  run gather
  check "a zip goes into patches/ exactly as it was sent, and is gone from the page's folder" "$sha|0" "$(sha256sum "$server/patches/batch-made-up.zip" | cut -d' ' -f1)|$(find "$server/look/zips/in" -type f | wc -l)"
  check "with one line saying what it is, when, and who says they sent it" "$sha|batch-made-up.zip|A made up chat|1" "$(cut -f1,3,4 "$server/patches/.delivered.tsv" | tr '\t' '|')|$(grep -cE $'\t20[0-9-]{8}T[0-9:]{8}Z\t' "$server/patches/.delivered.tsv")"
  check "the phone is told once, with both" "placed batch-made-up.zip A made up chat" "$(told)"
  run gather
  check "and not again" "placed batch-made-up.zip A made up chat" "$(told)"
  check "nothing is ever applied by it" "0" "$(grep -cE 'patches.sh (apply|undo)' "$server/host/look.sh")"
  check_has "health counts it" "Zips: switched on. 0 waiting to be checked, 1 put in patches/ in the last day." "$(cat "$shown/health.txt")"
  check_has "and the list says it came by itself, and from whom" "Who it says it's from: A made up chat" "$(bash "$server/host/patches.sh" list)"
  echo more >> "$server/patches/batch-made-up.zip"
  check "but not of a file that's been changed since" "0" "$(bash "$server/host/patches.sh" list | grep -c 'Who it says')"

  old=$(sha256sum "$server/patches/batch-made-up.zip")
  arrive batch-made-up.zip other-name "" different
  run gather
  check "another with the same file name never replaces the one there" "$old|0" "$(sha256sum "$server/patches/batch-made-up.zip")|$(find "$server/look/zips/in" -type f | wc -l)"
  check_has "and health says it was turned away and why" "Turned away in the last day: batch-made-up.zip (a different zip with that file name is already waiting" "$(cat "$shown/health.txt")"
  check_has "as the phone is told" "refused batch-made-up.zip a different zip" "$(told)"
  arrive batch-second.zip made-up "" different
  run gather
  check "nor does one with the same batch name go in beside it" "batch-made-up.zip" "$(in_store)"
  mkdir -p "$server/patches/done"
  mv "$server/patches/batch-made-up.zip" "$server/patches/done/"
  arrive batch-made-up.zip made-up "" again
  run gather
  check "nor one named like a zip that has gone in" "" "$(in_store)"
  arrive batch-sneaky.zip sneaky "" sneaky
  run gather
  check "nor one the patch script itself wouldn't take" "|1" "$(in_store)|$(run zips | grep -c "batch-sneaky.zip (it holds something that isn't batch.json or a .patch file)")"
  echo "not a zip" > "$case_dir/other"
  arrive batch-other.zip x "$case_dir/other"
  run gather
  check "nor something that isn't a zip" "" "$(in_store)"
  ln -s /etc/hostname "$server/patches/batch-link.zip"
  arrive batch-link.zip linked
  run gather
  check "a link waiting under that name is left alone, and nothing is written through it" "/etc/hostname" "$(readlink "$server/patches/batch-link.zip")"
  rm "$server/patches/batch-link.zip"

  : > "$server/look/zips/log.txt"
  arrive batch-wrong.zip wrong
  echo x >> "$server/look/zips/in/$sha.zip"
  arrive ../batch-out.zip out
  arrive batch-chat.zip chat "" "" 'bad\u0007words'
  arrive batch-big.zip big
  truncate -s 9M "$server/look/zips/in/$sha.zip"
  ln -s "$server/api/.env" "$server/look/zips/in/$(printf 'd%.0s' $(seq 64)).zip"
  cp "$case_dir/made.zip" "$server/look/zips/in/odd.zip"
  run gather
  check "changed bytes, an odd name, hidden characters, a file over the most, a link and any other file all go nowhere" "|no|4" "$(in_store)|$(there "$server/batch-out.zip")|$(grep -c refused "$server/look/zips/log.txt")"
  rm -f "$server/look/zips/in/"*

  : > "$server/look/zips/log.txt"
  arrive batch-unsure.zip unsure
  mv "$server/host/patches.sh" "$case_dir/patches-kept"
  run gather
  check "one the patch script couldn't check is kept, not turned away" "|yes|0" "$(in_store)|$(there "$server/look/zips/in/$sha.zip")|$(grep -c refused "$server/look/zips/log.txt")"
  mv "$case_dir/patches-kept" "$server/host/patches.sh"
  rm -f "$case_dir/told"
  cp "$case_dir/made.zip" "$server/patches/batch-unsure.zip"
  run gather
  check "one a run put in before it was cut off is told to the phone by the next, and counted" "placed batch-unsure.zip A made up chat|0|1" "$(told)|$(find "$server/look/zips/in" -type f | wc -l)|$(grep -c placed "$server/look/zips/log.txt")"
  rm "$server/patches/batch-unsure.zip"
  for said in 400 404; do
    echo "$said" > "$case_dir/phone-says"
    printf 'placed\tbatch-x.zip\tA chat\n' > "$server/look/zips/untold.txt"
    run gather
    check "a phone message the hub answers with $said isn't tried for ever" "0" "$(wc -l < "$server/look/zips/untold.txt")"
  done
  echo 200 > "$case_dir/phone-says"

  : > "$server/look/zips/log.txt"
  arrive batch-later.zip later
  for said in locked unsure ""; do
    echo "$said" > "$case_dir/lock-says"
    run gather
    check "with the hub's lock '$said' it waits" "|yes" "$(in_store)|$(there "$server/look/zips/in/$sha.zip")"
  done
  echo locked > "$case_dir/lock-says"
  run gather
  check_has "and says why" "1 waiting to be checked, 0 put in patches/ in the last day. They're waiting because the hub is locked down." "$(cat "$shown/health.txt")"
  touch -d '61 minutes ago' "$server/look/zips/in/"*
  printf x > "$server/look/zips/in/.$sha.part"
  printf '{}' > "$server/look/zips/in/$(printf alone | sha256sum | cut -d' ' -f1).json"
  touch -d '61 minutes ago' "$server/look/zips/in/.$sha.part" "$server/look/zips/in/$(printf alone | sha256sum | cut -d' ' -f1).json"
  run gather
  check "one that waits over an hour keeps the file that says whose it is, and only leftovers are cleared" "$sha.json $sha.zip" "$(ls -A "$server/look/zips/in" | LC_ALL=C sort | paste -sd' ')"
  echo open > "$case_dir/lock-says"
  for n in $(seq 20); do printf '%s\trefused\tx\ty\n' "$(date +%s)"; done > "$server/look/zips/log.txt"
  run gather
  check "after 20 in a day, turned away ones counted, the next waits" "|yes" "$(in_store)|$(there "$server/look/zips/in/$sha.zip")"
  : > "$server/look/zips/log.txt"
  rm -f "$case_dir/told"
  echo 502 > "$case_dir/phone-says"
  run gather
  check "with the phone not reached the zip still goes in" "batch-later.zip" "$(in_store)"
  check_has "and Claude's page lists it straight away" "batch-later.zip" "$(cat "$shown/repo.txt")"
  echo 200 > "$case_dir/phone-says"
  rm -f "$case_dir/told"
  run gather
  check "and the phone is told the next time" "placed batch-later.zip A made up chat" "$(told)"
  if [ "$(/usr/bin/id -u)" -ne 0 ]; then
    arrive batch-shut.zip shut
    chmod 500 "$server/patches"
    run gather
    chmod 700 "$server/patches"
    check_has "if the timer can't write in patches/ the zip is kept, and that's said" "They're waiting because the timer isn't allowed to write in patches/ yet." "$(cat "$shown/health.txt")"
    rm -f "$server/look/zips/in/"*
  fi

  arrive batch-thief.zip thief
  check "root is refused" "1|1" "$(FAKE_UID=0 run zips off > /dev/null; echo $?)|$(FAKE_UID=0 run zips key > /dev/null; echo $?)"
  run zips key > /dev/null
  check "a new zips key throws away what the old one sent and hadn't got in, and leaves the page's own alone" "0|different|same" "$(find "$server/look/zips/in" -type f | wc -l)|$([ "$(cat "$server/look/new-zips-key.txt")" = "$key" ] && echo same || echo different)|$([ "$(printf %s "$(cat "$server/look/new-key.txt")" | sha256sum | cut -d' ' -f1)" = "$(cat "$server/look/key/sha256")" ] && echo same)"
  arrive batch-thief.zip thief
  : > "$calls"
  run zips off > /dev/null
  check "off, its key and what was waiting are gone, and the page is made again without the folder" "no|no|0|1|0" "$(there "$server/look/key/zips-sha256")|$(there "$server/look/new-zips-key.txt")|$(find "$server/look/zips/in" -type f | wc -l)|$(grep -c '^docker compose up -d --force-recreate look look-tunnel' "$calls")|$(grep -c look-zips.yaml "$calls")"
  check "and what's already in patches/ is left" "batch-later.zip" "$(in_store)"
  arrive batch-left.zip left
  : > "$calls"
  output=$(UP_FAILS=yes run zips on)
  check "if it can't start with zips, they're off again, the page is made without them, and one from before is gone" "1|no|1|0" "$?|$(there "$server/look/key/zips-sha256")|$(grep -c '^docker compose up -d --force-recreate look look-tunnel' "$calls")|$(find "$server/look/zips/in" -type f | wc -l)"
  run zips on > /dev/null
  output=$(UP_FAILS=yes run zips on)
  check "but if they were on already, a failed second go leaves the key that works" "1|yes" "$?|$(there "$server/look/key/zips-sha256")"
  cp "$server/look/new-zips-key.txt" "$server/patches/.last-run.txt"
  run gather
  check "and the key itself is never shown on the page" "0" "$(grep -rcF -- "$(cat "$server/look/new-zips-key.txt")" "$shown" | awk -F: '{ n += $2 } END { print n + 0 }')"
}
zips_tests

backup_and_merge_tests() {
  local held brain
  turned_on
  mkdir "$case_dir/backup"
  run gather
  check_has "with no backup recorded, health says so" "Last backup: none has been recorded." "$(cat "$shown/health.txt")"
  echo "$(date -u -d '3 hours ago' +%Y-%m-%dT%H:%M:%SZ) ok" > "$case_dir/backup/backup-last-run"
  run gather
  check "a backup that worked is told with when" "Last backup: worked, 3 hours ago." "$(grep '^Last backup' "$shown/health.txt" | sed -E 's/ \([^,]*, (.*)\)\./, \1./')"
  echo "$(date -u -d '3 hours ago' +%Y-%m-%dT%H:%M:%SZ) the copy failed" > "$case_dir/backup/backup-last-run"
  date -u -d '30 hours ago' +%Y-%m-%dT%H:%M:%SZ > "$case_dir/backup/backup-last-success"
  run gather
  check "one that didn't is never passed off as one that did" "didn't work|the copy failed|30 hours ago" "$(grep '^Last backup' "$shown/health.txt" | grep -oE "didn't work|the copy failed|30 hours ago" | paste -sd'|')"
  check "with no brain here, nothing is said of it" "0" "$(grep -c "brain's inbox" "$shown/health.txt")"
  brain="$home/hub-memory"
  mkdir -p "$brain/inbox" "$home/merge-log"
  git init -q -b main "$brain"
  touch "$brain/inbox/README.md" "$brain/inbox/2026-01-01-a-private-title.md"
  for one in "Add note: secret-one.md" "Merge note: secret-one.md" "Merge note: secret-two.md"; do git -C "$brain" commit -q --allow-empty -m "$one"; done
  run gather
  check_has "how the merge is going is told in numbers" "The brain's inbox: 1 waiting to be merged. No merge is running. Merged in a row up to now: 2," "$(cat "$shown/health.txt")"
  check "and never by a note's name" "0" "$(grep -rcE 'secret-|private-title' "$shown" | awk -F: '{ n += $2 } END { print n }')"
  mkdir "$home/trial-brain"
  run gather
  check_has "one that stopped part way is told" "No merge is running." "$(grep "The last one it tried didn't finish" "$shown/health.txt")"
  (exec 9> "$home/merge-log/.lock"; flock -n 9; sleep 20 & echo $! > "$case_dir/holder"; wait) &
  while [ ! -s "$case_dir/holder" ]; do sleep 0.1; done
  run gather
  check "while one runs it says so, and not that it stopped" "1|0" "$(grep -c 'A merge is running' "$shown/health.txt")|$(grep -c "didn't finish" "$shown/health.txt")"
  held=$(cat "$case_dir/holder")
  kill "$held"
  wait
  check "and it never takes the merge's own lock, which would turn away one just starting" "0" "$(sed -n '/^merging() {/,/^}/p; /^merge_words() {/,/^}/p' "$here/look.sh" | grep -cE 'flock|exec [0-9]')"
}
backup_and_merge_tests

picture_tests() {
  turned_on
  mkdir "$shown"
  echo old > "$shown/picture.jpg"
  run gather
  check "the wall's picture is off until it's turned on: none is asked for and none is kept" "0|no|no" "$(grep -c 'wall/picture' "$calls")|$(there "$shown/picture.jpg")|$(there "$shown/picture.txt")"
  check_has "and health says so" "Claude can't see it (switched off)" "$(cat "$shown/health.txt")"
  output=$(run picture on)
  check_has "turned on it says what that means" "your calendar too" "$output"
  check_has "one is asked for" "wall/picture" "$(cat "$calls")"
  check_has "and with no answer it says there's none" "No picture now: the hub gave no answer." "$(cat "$shown/picture.txt")"
  check_has "health says it's on" "The wall's picture: switched on" "$(cat "$shown/health.txt")"
  echo picture > "$shown/picture.jpg"
  run picture off > /dev/null
  check "turned off, the last one is deleted there and then" "no|no|no" "$(there "$shown/picture.jpg")|$(there "$shown/picture.txt")|$(there "$server/look/picture-on")"
  check "anything else is refused" "2" "$(run picture sideways > /dev/null; echo $?)"
  touch "$server/look/picture-on"
  { echo '{"page":"home"}'; printf '\xff\xd8\xffx\xff\xd9' | base64 | tr -d '\n'; } > "$case_dir/picture"
  run gather
  check "one that comes is kept, with the page's name" "yes|The wall, showing: home." "$(there "$shown/picture.jpg")|$(cat "$shown/picture.txt")"
  for how in "picture off" off; do
    touch "$server/look/on" "$server/look/picture-on" "$case_dir/slow-picture"
    { echo '{"page":"home"}'; printf '\xff\xd8\xffx\xff\xd9' | base64 | tr -d '\n'; } > "$case_dir/picture"
    rm -f "$case_dir/taking"
    run gather > /dev/null &
    tries=100
    while [ ! -e "$case_dir/taking" ] && [ "$tries" -gt 0 ]; do sleep 0.1; tries=$((tries - 1)); done
    run $how > /dev/null
    wait $!
    check "one being taken as you say $how doesn't stay either" "yes|no|no" "$(there "$case_dir/taking")|$(there "$shown/picture.jpg")|$(there "$server/look/picture-on")"
  done
  touch "$server/look/on"
  rm -f "$case_dir/taking"
  (exec 9> "$server/look/.lock"; flock 9; touch "$case_dir/taking"; sleep 1.5; mkdir -p "$server/look/history" "$shown"; echo late > "$server/look/history/late"; echo late > "$shown/late.txt") &
  tries=100
  while [ ! -e "$case_dir/taking" ] && [ "$tries" -gt 0 ]; do sleep 0.1; tries=$((tries - 1)); done
  run off > /dev/null
  wait $!
  check "off waits for a run that's still writing, so nothing it writes last is left behind" "yes|no|no" "$(there "$case_dir/taking")|$(there "$server/look/history")|$(there "$shown")"
  rm -f "$server/look/on"
  run picture on > /dev/null
  check "it can't be turned on while the page is off" "no" "$(there "$server/look/picture-on")"
}
picture_tests

fault() {
  printf '{"id":"%s","at":"%s","from":"room","words":"%s","phone":null,"wall":{"page":"map","tab":null},"patch":null,"turns":[],"events":[],"failed":[],"pageErrors":[],"picture":"%s"}' "$1" "$(date -u -d "$2" +%Y-%m-%dT%H:%M:%S.000Z)" "$3" "${4:-off}"
}

faults_are() {
  local IFS=,
  echo "{\"faults\":[$*]}" > "$case_dir/faults.json"
}

fault_files() {
  (cd "$shown" && ls | grep '^fault-' | paste -sd' ')
}

fault_tests() {
  turned_on
  faults_are "$(fault aaaaaaaa "1 hour ago" "the map is stuck, mail someone@example.com" yes)" "$(fault bbbbbbbb "2 hours ago" "it said $token")" "$(fault ../../x "1 hour ago" odd)"
  printf '\xff\xd8\xffx\xff\xd9' | base64 | tr -d '\n' > "$case_dir/fault-picture"
  run gather
  check "each fault report gets a file of its own, and only a proper id names one" "fault-aaaaaaaa.txt fault-bbbbbbbb.txt" "$(fault_files)"
  check_has "with an address in it taken out" "the map is stuck, mail [email]" "$(cat "$shown/fault-aaaaaaaa.txt")"
  check_has "a secret in one holds that one back" "Held back: it holds the value of API_TOKEN" "$(cat "$shown/fault-bbbbbbbb.txt")"
  check "and its file is as old as the fault" "yes" "$(age=$(($(date +%s) - $(stat -c %Y "$shown/fault-aaaaaaaa.txt"))); [ "$age" -ge 3590 ] && [ "$age" -le 3700 ] && echo yes)"
  check "no picture is asked for while the wall's picture is off" "0" "$(grep -c '3000/faults/"' "$calls")"
  touch "$server/look/picture-on"
  faults_are "$(fault aaaaaaaa "1 hour ago" stuck yes)" "$(fault bbbbbbbb "2 hours ago" "$token" yes)" "$(fault cccccccc "2 hours ago" stuck camera)"
  run gather
  run gather
  check "with it on, the picture comes too, but never for one held back or with none" "fault-aaaaaaaa.jpg fault-aaaaaaaa.txt fault-bbbbbbbb.txt fault-cccccccc.txt" "$(fault_files)"
  check "and it's only fetched once" "1" "$(grep -c '3000/faults/"' "$calls")"
  rm "$case_dir/faults.json"
  touch -d "8 days ago" "$shown/fault-cccccccc.txt"
  run gather
  check "with no answer from the hub they stay, but not past their week" "fault-aaaaaaaa.jpg fault-aaaaaaaa.txt fault-bbbbbbbb.txt" "$(fault_files)"
  check_has "and it says it couldn't ask" "couldn't be asked" "$(cat "$shown/faults.txt")"
  faults_are "$(fault aaaaaaaa "1 hour ago" "$token" yes)"
  run gather
  check "a deleted one goes, and so does the picture of one that's held back now" "fault-aaaaaaaa.txt" "$(fault_files)"
  faults_are "$(fault aaaaaaaa "1 hour ago" stuck yes)"
  run gather
  : > "$calls"
  run picture off > /dev/null
  check "turning the wall's picture off deletes the faults' pictures, and tells the hub to stop" "fault-aaaaaaaa.txt|1" "$(fault_files)|$(grep -c 'wall/picture/stop' "$calls")"
  echo old > "$shown/fault-aaaaaaaa.jpg"
  rm "$case_dir/faults.json"
  run gather
  check "and one left behind goes the next time, even with no answer from the hub" "fault-aaaaaaaa.txt" "$(fault_files)"
  for why in off guest locked; do
    faults_are "$(fault aaaaaaaa "1 hour ago" stuck)"
    run gather
    echo "{\"why\":\"$why\"}" > "$case_dir/faults.json"
    run gather
    check "while they're $why, none are left" "" "$(fault_files)"
  done
  : > "$calls"
  run off > /dev/null
  check "turning the page off says nothing to the hub about pictures if they were off" "0" "$(grep -c 'wall/picture/stop' "$calls")"
  touch "$server/look/on" "$server/look/picture-on"
  run off > /dev/null
  check "and tells it to stop if they were on" "1" "$(grep -c 'wall/picture/stop' "$calls")"
}
fault_tests

changes_tests() {
  turned_on
  echo "Since 2025-12-31T09:00:00Z: asked 3, last get_changes at 2025-12-31T09:30:00Z, refused 0 by address, 0 by key, 0 for another path." > "$case_dir/look-says"
  run gather
  check "when Claude last asked what's changed comes from the page's own log, and is kept" "$(date -u -d 2025-12-31T09:30:00Z +%s)" "$(cat "$server/look/history/changes-asked")"
  rm "$case_dir/look-says"
  run gather
  check "and outlives the container being made again" "$(date -u -d 2025-12-31T09:30:00Z +%s)" "$(cat "$server/look/history/changes-asked")"
  check_has "what's changed is written from then" "Since this was last asked" "$(cat "$shown/changes.txt")"
}
changes_tests

asked_for_real() {
  local port tries=50 name
  turned_on
  mkdir -p "$server/look/notes/in"
  echo x > "$server/look/key/notes-sha256"
  cat > "$case_dir/hub.mjs" << 'HUB'
import { createServer } from "node:http";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const [folder] = process.argv.slice(2);
const server = createServer((request, response) => {
  const parts = [];
  request.on("data", (part) => parts.push(part)).on("end", () => {
    if (request.headers.authorization !== "Bearer in-the-container") return response.writeHead(401).end();
    if (request.method === "POST") appendFileSync(`${folder}/posted`, `${request.url} ${request.headers["save-key"]} ${Buffer.concat(parts)}`);
    const say = (code, body) => response.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (request.url === "/lockdown") return say(200, { locked: readFileSync(`${folder}/locked`, "utf8") === "yes" });
    if (request.url === "/diagnostics/answers") return say(200, { since: "x", steps: [50], routes: { "GET /wall/look/home": { steps: [6, 0], most: 9 } } });
    if (request.url === "/diagnostics/speed") return say(200, { running: null, runs: [], titles: {} });
    if (request.url === "/faults/claude") {
      const how = readFileSync(`${folder}/faults`, "utf8");
      if (how !== "told") return how === "guest" ? say(200, { guest: true, faults: [] }) : say(Number(how), {});
      return say(200, { faults: [{ id: "0123abcd", at: new Date().toISOString(), from: "phone", words: "for real", picture: "yes" }] });
    }
    if (request.url === "/faults/0123abcd/picture") return response.writeHead(200, { "content-type": "image/jpeg" }).end(Buffer.from([255, 216, 255, 1, 255, 217]));
    if (request.url === "/gadgets") return say(200, { gadgets: [{ id: "ab12", kind: "robot", name: "Made up name", room: "made up room", address: "192.0.2.9", heardAt: new Date().toISOString(), plugged: 0, version: "0123456789ab", update: { runs: "0123456789ab", board: "Pico 2 W" } }] });
    return say(201, {});
  });
});
server.listen(0, "127.0.0.1", () => writeFileSync(`${folder}/port`, String(server.address().port)));
HUB
  printf no > "$case_dir/locked"
  printf told > "$case_dir/faults"
  node "$case_dir/hub.mjs" "$case_dir" &
  local hub=$!
  while [ ! -s "$case_dir/port" ] && [ "$tries" -gt 0 ]; do sleep 0.1; tries=$((tries - 1)); done
  port=$(cat "$case_dir/port")
  cat > "$case_dir/docker" << 'REAL'
#!/bin/bash
[ "$1" = exec ] || exit 1
shift
[ "$1" != -i ] || shift
[ "$1 $2 $3" = "api node -e" ] || exit 1
code=${4//127.0.0.1:3000/127.0.0.1:$HUB_PORT}
shift 4
API_TOKEN=in-the-container exec node -e "$code" "$@"
REAL
  chmod +x "$case_dir/docker"
  mkdir "$case_dir/bin"
  mv "$case_dir/docker" "$work/bin/docker-real"
  mv "$work/bin/docker" "$case_dir/docker-fake"
  mv "$work/bin/docker-real" "$work/bin/docker"
  export HUB_PORT=$port
  name=$(printf 'c%.0s' $(seq 32))
  printf '{"title":"For real","text":"é"}' > "$server/look/notes/in/$name.json"
  printf yes > "$case_dir/locked"
  run gather
  check "run for real against a made-up hub, a note waits while it's locked down" "no|yes" "$(there "$case_dir/posted")|$(there "$server/look/notes/in/$name.json")"
  printf no > "$case_dir/locked"
  run gather
  check "then goes to the inbox alone, with a key that stops it going in twice" "/memory/inbox $name {\"title\": \"For real\", \"text\": \"é\", \"timed\": true}|no" "$(cat "$case_dir/posted")|$(there "$server/look/notes/in/$name.json")"
  check "and a gadget's name, room and address never leave the container" "1|0" "$(grep -c 'Robot: on now; runs version 0123456789ab, which is the newest' "$shown/gadgets.txt")|$(grep -cE 'Made|made up|192' "$shown/gadgets.txt")"
  check_has "the hub's own answer times are asked for and told" "GET /wall/look/home: usually within 50 ms" "$(cat "$shown/speed.txt")"
  check_has "the hub's own speed checks are asked for the same way" "no speed check has been run" "$(cat "$shown/speed.txt")"
  touch "$server/look/picture-on"
  run gather
  check "a fault report and its picture come from the hub" "ffd8ff01ffd9|1" "$(od -An -tx1 "$shown/fault-0123abcd.jpg" | tr -d ' ')|$(grep -c 'on the phone: for real' "$shown/fault-0123abcd.txt")"
  for how in 404:"switched off" 423:"locked down" guest:"guest mode" 500:"couldn't be asked"; do
    printf %s "${how%%:*}" > "$case_dir/faults"
    run gather
    check_has "the hub's ${how%%:*} is understood" "${how#*:}" "$(cat "$shown/faults.txt")"
  done
  : > "$case_dir/posted"
  run picture off > /dev/null
  check_has "and it's told to stop taking pictures" "/wall/picture/stop" "$(cat "$case_dir/posted")"
  kill "$hub"
  mv "$case_dir/docker-fake" "$work/bin/docker"
}
if command -v node > /dev/null 2>&1; then asked_for_real
else echo "Not run: the two questions asked inside the hub's container, as there's no node here to run them with"
fi

unit="$here/home-hub-look@.service"
check "the timer's job runs as you, does nothing while it's off, and can write only in look/ and patches/" "%i|/usr/bin/test -f look/on|strict|read-only|-/home/%i/docker/look -/home/%i/docker/patches|yes" "$(for one in User ExecCondition ProtectSystem ProtectHome ReadWritePaths NoNewPrivileges; do sed -n "s/^$one=//p" "$unit"; done | paste -sd'|')"
if command -v systemd-analyze > /dev/null 2>&1; then
  mkdir "$work/unit"
  cp "$unit" "$here/home-hub-look@.timer" "$work/unit/"
  check "systemd finds nothing wrong with either file" "" "$(systemd-analyze verify "$work/unit/home-hub-look@you.service" "$work/unit/home-hub-look@you.timer" 2>&1 | grep -F 'home-hub-look@' | grep -v 'No such file')"
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
