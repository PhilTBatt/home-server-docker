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
  "logs --since 1h -- "*) [ ! -f "$CASE/refused-${*: -1}" ] || { cat "$CASE/refused-${*: -1}"; echo "Error response from daemon: configured logging driver does not support reading"; exit 1; } >&2; if [ -f "$CASE/logs-${*: -1}" ]; then cat "$CASE/logs-${*: -1}"; else printf '{"level":50,"msg":"a line that must never be shown"}\nfine\n'; fi ;;
  "logs look") cat "$CASE/look-says" 2> /dev/null ;;
  "compose build look") [ -z "${BUILD_FAILS:-}" ] || { echo "no such image"; exit 1; }; [ -z "${OFF_MEANWHILE:-}" ] || rm -f "$CASE/home/docker/look/on" ;;
  "compose up -d look look-tunnel" | "compose up -d --force-recreate look look-tunnel") touch "$CASE/up"; rm -f "$CASE/look-says"; [ -z "${OFF_AS_IT_STARTS:-}" ] || rm -f "$CASE/home/docker/look/on" ;;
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
  mkdir -p "$server/host" "$server/api" "$server/google" "$server/patches"
  : > "$calls"
  cp "$here/look.sh" "$server/host/"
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
  (cd "$work" && HOME="$home" PATH="$work/bin:$PATH" CALLS="$calls" CASE="$case_dir" LOOK_LOGIN_SECONDS="${LOOK_LOGIN_SECONDS:-1}" bash "$server/host/look.sh" "$@" 2>&1)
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

check "off stops both and deletes what was shown, and keeps the Tailscale login" "0|Off. Nothing of it is running, and what it was showing is deleted.|no|no|yes" "$(out=$(run off); echo "$?|$out|$(there "$shown")|$(there "$server/look/on")|$(there "$server/look/tunnel")")"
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
check "it writes the run, each failure, the repo, the health, the switches and the error lines of the containers whose lines can be shown, and takes away a failure that's gone" "errors-api.txt errors-kuma.txt errors-sonarr.txt failed-api.txt failed-other-host-some-test-sh.txt health.txt last-run.txt repo.txt switches.txt" "$(ls "$shown" | paste -sd' ')"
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
check "a long one with none keeps its end and says so" "(The start was cut off.)|end|yes" "$(head -n 1 "$shown/last-run.txt")|$(tail -n 1 "$shown/last-run.txt")|$([ "$(stat -c %s "$shown/last-run.txt")" -le 60100 ] && echo yes)"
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
check "each container's log is asked for by its name, without reading every compose file again for each one" "0|4" "$(grep -c 'compose .*logs' "$calls")|$(grep -c '^docker logs --since 1h -- [a-z]*$' "$calls")"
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

unit="$here/home-hub-look@.service"
check "the timer's job runs as you, does nothing while it's off, and can write only in look/" "%i|/usr/bin/test -f look/on|strict|read-only|-/home/%i/docker/look|yes" "$(for one in User ExecCondition ProtectSystem ProtectHome ReadWritePaths NoNewPrivileges; do sed -n "s/^$one=//p" "$unit"; done | paste -sd'|')"
if command -v systemd-analyze > /dev/null 2>&1; then
  mkdir "$work/unit"
  cp "$unit" "$here/home-hub-look@.timer" "$work/unit/"
  check "systemd finds nothing wrong with either file" "" "$(systemd-analyze verify "$work/unit/home-hub-look@you.service" "$work/unit/home-hub-look@you.timer" 2>&1 | grep -F 'home-hub-look@' | grep -v 'No such file')"
fi

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
