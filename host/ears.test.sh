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

fresh() {
  rm -rf "$work/repo"
  mkdir -p "$work/repo/host"
  cp "$here/ears.sh" "$work/repo/host/ears.sh"
}

run() {
  (cd "$work/repo" && bash host/ears.sh "$@" < /dev/null 2>&1)
}

switch="$work/repo/ears/switch/mute"

fresh
output=$(run mute)
status=$?
check "mute writes muted to ears/switch/mute, making the folder" "muted" "$(cat "$switch")"
check "and succeeds" "0" "$status"
check_has "saying what it means" "Muted. Ears ends any recording within about a second, and records nothing until it's unmuted." "$output"
check "the file can be read by ears's own user, and only written by its owner" "644" "$(stat -c %a "$switch")"
check "nothing else is left in the folder" "mute" "$(ls -A "$work/repo/ears/switch")"

fresh
output=$(run unmute)
status=$?
check "unmute writes unmuted and an id" "1" "$(grep -c '^unmuted [0-9]\{19\}$' "$switch")"
check "and succeeds" "0" "$status"
check_has "saying a restart mutes it again" "Unmuted. Ears notices within a second. If ears restarts, it comes back muted and needs this again." "$output"
check "it's one line" "1" "$(wc -l < "$switch")"
first=$(cat "$switch")
sleep 0.01
run unmute > /dev/null
check "each unmute writes a new id, so ears can tell it from one that was there when it started" "different" "$([ "$first" != "$(cat "$switch")" ] && echo different || echo same)"
run mute > /dev/null
check "mute after unmute" "muted" "$(cat "$switch")"
run mute > /dev/null
check "mute twice" "muted" "$(cat "$switch")"
check "nothing else is left in the folder" "mute" "$(ls -A "$work/repo/ears/switch")"

fresh
mkdir -p "$work/repo/ears/switch"
echo "unmuted 1" > "$switch"
ino_before=$(stat -c %i "$switch")
run mute > /dev/null
check "the file is replaced in one step, never rewritten in place, so ears can't read half of it" "replaced" "$([ "$(stat -c %i "$switch")" != "$ino_before" ] && echo replaced || echo "rewritten in place")"

for args in "" "on" "off" "Mute" "mute now" "unmute extra" "--help" "status"; do
  fresh
  read -r -a words <<< "$args"
  output=$(run "${words[@]}")
  check "an unknown or missing argument is refused: '$args'" "1" "$?"
  check "and nothing is written: '$args'" "no folder" "$([ -e "$work/repo/ears" ] && echo folder || echo "no folder")"
  check_has "with the usage: '$args'" "Usage: bash host/ears.sh mute|unmute" "$output"
done

if [ "$(id -u)" != 0 ]; then
  fresh
  mkdir -p "$work/repo/ears/switch"
  echo muted > "$switch"
  chmod 555 "$work/repo/ears/switch"
  output=$(run unmute)
  check "if the folder can't be written, unmute says so and fails" "1" "$?"
  check "and the file is as it was" "muted" "$(cat "$switch")"
  check_has "saying nothing changed" "nothing changed" "$output"
  echo "unmuted 5" > "$switch"
  output=$(run mute)
  check "if the folder can't be written, mute fails too, since the file can't be removed either" "1" "$?"
  check_has "saying ears may still be unmuted, and how to stop it" "Couldn't write or remove ears/switch/mute, so ears may still be unmuted. Stop it with: docker compose stop ears" "$output"
  chmod 755 "$work/repo/ears/switch"
  fresh
  mkdir -p "$work/repo/ears"
  chmod 555 "$work/repo/ears"
  output=$(run mute)
  check "if the switch's folder can't be made, mute fails" "1" "$?"
  check_has "saying so, and that ears won't start without it" "Couldn't make the folder ears/switch, so nothing was written. Ears won't start without it." "$output"
  check "rather than saying the switch was removed" "0" "$(grep -c "removed instead" <<< "$output")"
  chmod 755 "$work/repo/ears"
fi

fresh
mkdir -p "$work/bin"
printf '#!/bin/bash\nexit 1\n' > "$work/bin/mv"
chmod +x "$work/bin/mv"
mkdir -p "$work/repo/ears/switch"
echo muted > "$switch"
output=$(cd "$work/repo" && PATH="$work/bin:$PATH" bash host/ears.sh unmute 2>&1)
check "if the file can't be put in place, it fails" "1" "$?"
check "and leaves no half-written file behind, and the switch as it was" "mute|muted" "$(ls -A "$work/repo/ears/switch" | tr '\n' ' ' | sed 's/ $//')|$(cat "$switch")"
check_has "saying nothing changed" "Couldn't write ears/switch/mute, so nothing changed." "$output"
echo "unmuted 5" > "$switch"
output=$(cd "$work/repo" && PATH="$work/bin:$PATH" bash host/ears.sh mute 2>&1)
check "if a mute can't be written, as on a full disk, the switch is removed instead, which counts as muted" "0|gone|" "$?|$([ -e "$switch" ] && echo there || echo gone)|$(ls -A "$work/repo/ears/switch")"
check_has "saying so" "Couldn't write ears/switch/mute, so it was removed instead. Ears counts a missing switch as muted" "$output"
printf '#!/bin/bash\nexit 1\n' > "$work/bin/rm"
chmod +x "$work/bin/rm"
echo "unmuted 6" > "$switch"
output=$(cd "$work/repo" && PATH="$work/bin:$PATH" bash host/ears.sh mute 2>&1)
check "if a mute can be neither written nor removed, it fails" "1" "$?"
check "and the switch is as it was" "unmuted 6" "$(cat "$switch")"
check_has "saying ears may still be unmuted, and how to stop it" "Couldn't write or remove ears/switch/mute, so ears may still be unmuted. Stop it with: docker compose stop ears" "$output"
command rm -f "$work/repo/ears/switch/".mute.*
rm -rf "$work/bin"

fresh
cd "$work" || exit 1
output=$(bash "$work/repo/host/ears.sh" mute 2>&1)
check "it works from any folder, writing into the repo it's in" "muted" "$(cat "$switch")"
cd "$here" || exit 1

compose_file="$here/../docker-compose.yaml"
ears=$(awk '/^  ears:$/ {on=1; next} on && /^  [a-z]/ {on=0} on && /^[a-z]/ {on=0} on' <(sed -n '/^services:$/,/^networks:$/p' "$compose_file"))
check "ears is built from its own folder" "    build: ./ears" "$(grep '^    build:' <<< "$ears")"
check "ears publishes no port" "0" "$(grep -c -e 'ports:' -e 'expose:' -e 'network_mode' <<< "$ears")"
check "in the main file ears gets no devices and no extra rights: a microphone only comes with compose/docker-compose.mic.yaml" "0" "$(grep -c -e 'devices:' -e 'privileged' -e 'cap_add' -e 'docker.sock' -e 'group_add' -e 'user:' -e 'pid:' -e 'ipc:' -e 'extra_hosts' <<< "$ears")"
check "ears runs with a tiny init that reaps the recorder's leftovers, a read-only filesystem, no Linux capabilities, and no way to gain privileges, with nothing else under security_opt or cap_drop" "    init: true
    read_only: true
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    mem_limit: 256m" "$(grep -A6 '^    init:' <<< "$ears")"
check "and none of the four is set a second time" "4" "$(grep -c -e '^    security_opt:' -e '^    cap_drop:' -e '^    read_only:' -e '^    init:' <<< "$ears")"
check "its settings and token come from its own git-ignored file" "    env_file:
      - ./ears/.env" "$(grep -A1 '^    env_file:$' <<< "$ears")"
check "its one folder is the switch, read-only, and Docker won't make it if it's missing" "    volumes:
      - type: bind
        source: ./ears/switch
        target: /switch
        read_only: true
        bind:
          create_host_path: false" "$(grep -A6 '^    volumes:$' <<< "$ears")"
check "and it has no other" "1" "$(grep -c -e 'source:' -e '^      - [./~][^ ]*:' <<< "$ears")"
check "ears is on its own network and no other" "    networks:
      - ears" "$(grep -A2 '^    networks:$' <<< "$ears" | grep -e 'networks:' -e '^      - ')"
check "ears only starts when it's named" "    profiles:
      - ears" "$(grep -A1 '^    profiles:$' <<< "$ears")"
check "ears comes back by itself after it dies or Docker restarts, muted as after any start, and stays down once it's stopped" "    restart: unless-stopped" "$(grep 'restart:' <<< "$ears")"
check "ears has a memory limit" "1" "$(grep -c '^    mem_limit: [0-9]*m$' <<< "$ears")"
check "its healthcheck asks its own health with its own helper, which reads the token itself, so it's never on a command line, and prints only the state's word, so Docker never keeps the text" '    healthcheck:
      test: ["CMD", "node", "/app/dist/ask.js", "health"]
      interval: 1m
      timeout: 5s
      retries: 3
      start_period: 30s
      start_interval: 2s' "$(grep -A6 '^    healthcheck:$' <<< "$ears")"
check "the port is the one ears listens on" "1" "$(grep -c '^export const earsPort = 8090;$' "$here/../ears/src/server.ts")"
check "and the switch is where ears reads it" "1" "$(grep -c '^export const switchFile = "/switch/mute";$' "$here/../ears/src/mute.ts")"
networks=$(sed -n '/^networks:$/,$p' "$compose_file")
check "the ears network has no way out, and the server has no address on it" "  ears:
    internal: true
    driver_opts:
      com.docker.network.bridge.gateway_mode_ipv4: isolated" "$(grep -A3 '^  ears:$' <<< "$networks")"
check "and nothing else is set on it" "0" "$(grep -A4 '^  ears:$' <<< "$networks" | tail -n +5 | grep -c '^    ')"
others=$(awk '/^  ears:$/ {skip=1; next} skip && /^  [a-z]/ {skip=0} skip && /^[a-z]/ {skip=0} !skip' <(sed -n '/^services:$/,/^networks:$/p' "$compose_file"))
check "only Whisper and openWakeWord join ears on its network" "  whisper:
  openwakeword:" "$(awk '/^  [a-z]/ {name=$0; net=0} /^    networks:$/ {net=1; next} /^    [a-z]/ {net=0} net && /^      - ears$/ {print name}' <<< "$others")"
check "the sound file doesn't put Jarvis on it" "0" "$(grep -c 'ears' "$here/../compose/docker-compose.sound.yaml")"
check "the switch, the voiceprint's folder, ears's settings, its build and the hearing test's sentences are git-ignored" "ears/node_modules/ ears/dist/ ears/switch/ ears/voice/ ears/hear-test.txt " "$(grep -v '^ears/report/$' "$here/../.gitignore" | grep '^ears/' | tr '\n' ' ')"
check "and so are the wake report's saved counts" "1" "$(grep -c -x 'ears/report/' "$here/../.gitignore")"
check "and so is Whisper's model" "whisper/models/" "$(grep '^whisper/' "$here/../.gitignore")"
check "and .env files are too" "1" "$(grep -c '^\.env$' "$here/../.gitignore")"
check "the image runs as node, not root" "USER node" "$(grep '^USER' "$here/../ears/Dockerfile")"
check "the image doesn't get the test files" "1" "$(grep -c '^\*\*/\*\.test\.ts$' "$here/../ears/.dockerignore")"
check "and installs only alsa-utils, for arecord and amixer, in the image it runs from, not the one it's built in" "RUN apt-get update && apt-get install -y --no-install-recommends alsa-utils && rm -rf /var/lib/apt/lists/*|2" "$(grep -e 'apk' -e 'apt-get' "$here/../ears/Dockerfile")|$(awk '/^FROM/ { stage++ } /alsa-utils/ { print stage }' "$here/../ears/Dockerfile")"
check "ears runs with one package, onnxruntime-node, for the speech detector, and builds and tests with two more" '  "dependencies": {
    "onnxruntime-node": "^1.31.1"
  },
  "devDependencies": {
    "@types/node": "^26.6.6",
    "typescript": "^7.0.2"
  }' "$(sed -n '/"dependencies"/,$p' "$here/../ears/package.json" | head -n 7)"

check "ears waits for Whisper to be healthy, which also starts it" "    depends_on:
      whisper:
        condition: service_healthy" "$(grep -A2 '^    depends_on:$' <<< "$ears")"
whisper=$(awk '/^  whisper:$/ {on=1; next} on && /^  [a-z]/ {on=0} on && /^[a-z]/ {on=0} on' <(sed -n '/^services:$/,/^networks:$/p' "$compose_file"))
check "Whisper is pinned by version and digest" "    image: rhasspy/wyoming-whisper:3.8.1@sha256:ba6fcb6056ebe237d15a325381763a80af2fc8fcedaa04f6a714a7375eb20d80" "$(grep '^    image:' <<< "$whisper")"
check "it only starts with ears" "    profiles:
      - ears" "$(grep -A1 '^    profiles:$' <<< "$whisper")"
check "it runs as a user with no account on the server, not root and not mine" '    user: "10300:10300"' "$(grep '^    user:' <<< "$whisper")"
check "and with Docker's init as its first process, so a stop reaches it" '    init: true' "$(grep '^    init:' <<< "$whisper")"
check "it loads the model from its folder, in English, never downloading" '    command: ["--model", "/models/base-int8", "--stt-library", "faster-whisper", "--language", "en", "--local-files-only"]' "$(grep '^    command:' <<< "$whisper")"
check "Python loads the file that quietens its transcript line, and Hugging Face's library stays offline" '    environment:
      PYTHONPATH: /quiet
      HF_HUB_OFFLINE: "1"' "$(grep -A2 '^    environment:$' <<< "$whisper")"
check "its hint sentence comes from WHISPER_HINT in the top-level .env, empty unless set, which Whisper takes as no prompt" '      WYO_WHISPER_INITIAL_PROMPT: ${WHISPER_HINT:-}' "$(grep '^      WYO_WHISPER_INITIAL_PROMPT:' <<< "$whisper")"
check "its thread count and beam size come from WHISPER_THREADS and WHISPER_BEAM_SIZE in the top-level .env, empty unless set, which Whisper takes as its own defaults" '      WYO_WHISPER_CPU_THREADS: ${WHISPER_THREADS:-}
      WYO_WHISPER_BEAM_SIZE: ${WHISPER_BEAM_SIZE:-}' "$(grep -e '^      WYO_WHISPER_CPU_THREADS:' -e '^      WYO_WHISPER_BEAM_SIZE:' <<< "$whisper")"
check "and the command line sets neither, since it would win over the environment" "0" "$(grep '^    command:' <<< "$whisper" | grep -c -e 'threads' -e 'beam')"
check "and no compose file holds a prompt of its own, on the command line or anywhere else" "0" "$(cat "$compose_file" "$here"/../compose/*.yaml | grep -i -e 'initial.prompt' -e 'WHISPER_HINT' | grep -vcxF '      WYO_WHISPER_INITIAL_PROMPT: ${WHISPER_HINT:-}')"
if [ -z "${EARS_TEST_NO_COMPOSE:-}" ] && docker compose version > /dev/null 2>&1; then
  try=$(mktemp -d "$work/compose.XXXXXX")
  cp -r "$compose_file" "$here/../compose" "$try/"
  for dir in homepage beszel api jarvis ears; do mkdir -p "$try/$dir" && : > "$try/$dir/.env"; done
  whisper_env() {
    (cd "$try" && env -u WHISPER_HINT -u WHISPER_THREADS -u WHISPER_BEAM_SIZE HUB_HOME=/srv/someone docker compose --profile ears config --format json 2> /dev/null) | python3 -I -c '
import json, sys
environment = json.load(sys.stdin)["services"]["whisper"]["environment"]
print(" ".join(repr(environment.get(name)) for name in sys.argv[1:]))' "${@:-WYO_WHISPER_INITIAL_PROMPT}"
  }
  check "compose, with WHISPER_HINT unset, gives Whisper an empty prompt" "''" "$(whisper_env)"
  printf 'WHISPER_HINT=\n' > "$try/.env"
  check "and with it empty, the same" "''" "$(whisper_env)"
  printf 'WHISPER_HINT=Jarvis, the hub, Mapleford and Brindle Cross.\n' > "$try/.env"
  check "with a sentence in the top-level .env, Whisper gets it whole, commas and all" "'Jarvis, the hub, Mapleford and Brindle Cross.'" "$(whisper_env)"
  printf '' > "$try/.env"
  check "compose, with WHISPER_THREADS and WHISPER_BEAM_SIZE unset, gives Whisper empty values" "'' ''" "$(whisper_env WYO_WHISPER_CPU_THREADS WYO_WHISPER_BEAM_SIZE)"
  printf 'WHISPER_THREADS=6\nWHISPER_BEAM_SIZE=2\n' > "$try/.env"
  check "and with them set, their values" "'6' '2'" "$(whisper_env WYO_WHISPER_CPU_THREADS WYO_WHISPER_BEAM_SIZE)"
fi
check "its model and that file are mounted read-only, and Docker won't make them if they're missing" "    volumes:
      - type: bind
        source: ./whisper/models
        target: /models
        read_only: true
        bind:
          create_host_path: false
      - type: bind
        source: ./whisper/sitecustomize.py
        target: /quiet/sitecustomize.py
        read_only: true
        bind:
          create_host_path: false" "$(grep -A12 '^    volumes:$' <<< "$whisper")"
check "and it has no other" "2" "$(grep -c -e 'source:' -e '^      - [./~][^ ]*:' <<< "$whisper")"
check "its /tmp, where it writes each recording while it works, is in memory, never on disk" "    tmpfs:
      - /tmp" "$(grep -A1 '^    tmpfs:$' <<< "$whisper")"
check "it publishes no port, gets no devices and no extra rights" "0" "$(grep -c -e 'ports:' -e 'expose:' -e 'network_mode' -e 'devices:' -e 'privileged' -e 'cap_add' -e 'docker.sock' -e 'group_add' -e 'pid:' -e 'ipc:' -e 'extra_hosts' <<< "$whisper")"
check "Whisper drops every Linux power and can't gain one, with nothing else under security_opt" "    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    command:|1|1" "$(grep -A4 '^    cap_drop:$' <<< "$whisper" | sed -E 's/^(    [a-z_]+:).*/\1/')|$(grep -c '^    cap_drop:' <<< "$whisper")|$(grep -c '^    security_opt:' <<< "$whisper")"
check "it comes back by itself, as ears does" "    restart: unless-stopped" "$(grep 'restart:' <<< "$whisper")"
check "it has a 1 GiB memory limit, twice what it was measured using" "    mem_limit: 1g" "$(grep '^    mem_limit:' <<< "$whisper")"
check "its swap limit is a setting, WHISPER_MEMSWAP_LIMIT, read right after it" '    mem_limit: 1g
    memswap_limit: ${WHISPER_MEMSWAP_LIMIT:-2g}' "$(grep -A1 '^    mem_limit:' <<< "$whisper")"
check "whose default is twice the memory limit, Docker's own default, so nothing changes until it's set" "$(( 2 * $(grep -o '^    mem_limit: [0-9]*g$' <<< "$whisper" | grep -o '[0-9]*' ) ))" "$(grep -o 'WHISPER_MEMSWAP_LIMIT:-[0-9]*g' <<< "$whisper" | grep -o '[0-9]*g' | tr -d g)"
check "it's on the ears network and no other" "    networks:
      - ears" "$(grep -A2 '^    networks:$' <<< "$whisper" | grep -e 'networks:' -e '^      - ')"
check "its healthcheck asks it to describe itself, with its own check" '    healthcheck:
      test: ["CMD", "/usr/src/.venv/bin/python3", "-m", "wyoming_faster_whisper.health_check"]' "$(grep -A1 '^    healthcheck:$' <<< "$whisper")"
check "the quietening file only lifts that one logger to warnings" 'import logging

logging.getLogger("wyoming_faster_whisper.dispatch_handler").setLevel(logging.WARNING)' "$(cat "$here/../whisper/sitecustomize.py")"
check "ears asks Whisper by the service's name on Wyoming's usual port" "export const whisperHost = \"whisper\";
export const whisperPort = 10300;" "$(grep -e '^export const whisperHost' -e '^export const whisperPort' "$here/../ears/src/whisper.ts")"
wake=$(awk '/^  openwakeword:$/ {on=1; next} on && /^  [a-z]/ {on=0} on && /^[a-z]/ {on=0} on' <(sed -n '/^services:$/,/^networks:$/p' "$compose_file"))
check "openWakeWord is pinned by version and digest" "    image: rhasspy/wyoming-openwakeword:2.1.0@sha256:52cb1168731a1849fc28cf339c935fde58746bbabc94226668a40ef6ddf5d42b" "$(grep '^    image:' <<< "$wake")"
check "it only starts when it's named, which host/ears.sh does when EARS_WAKE is on" "    profiles:
      - wake" "$(grep -A1 '^    profiles:$' <<< "$wake")"
check "it runs as a user with no account on the server, not root and not mine" '    user: "10400:10400"' "$(grep '^    user:' <<< "$wake")"
check "and with Docker's init as its first process, so a stop reaches it" '    init: true' "$(grep '^    init:' <<< "$wake")"
check "its threshold comes from the script, and is openWakeWord's own 0.5 if it's run another way, and it can hear Hey Jarvis again half a second after a cough it took for one" '    command: ["--threshold", "${WAKE_THRESHOLD:-0.5}", "--refractory-seconds", "0.5"]' "$(grep '^    command:' <<< "$wake")"
check "its one file is its health check, mounted read-only, and Docker won't make it if it's missing" "    volumes:
      - type: bind
        source: ./openwakeword/health.py
        target: /health/health.py
        read_only: true
        bind:
          create_host_path: false" "$(grep -A6 '^    volumes:$' <<< "$wake")"
check "and it has no other" "1" "$(grep -c -e 'source:' -e '^      - [./~][^ ]*:' <<< "$wake")"
check "its /tmp is in memory" "    tmpfs:
      - /tmp" "$(grep -A1 '^    tmpfs:$' <<< "$wake")"
check "it comes back by itself, as ears does" "    restart: unless-stopped" "$(grep 'restart:' <<< "$wake")"
check "it publishes no port, gets no devices and no extra rights" "0" "$(grep -c -e 'ports:' -e 'expose:' -e 'network_mode' -e 'devices:' -e 'privileged' -e 'cap_add' -e 'docker.sock' -e 'group_add' -e 'pid:' -e 'ipc:' -e 'extra_hosts' -e 'environment:' -e 'env_file:' <<< "$wake")"
check "the wake word's container drops every Linux power and can't gain one, with nothing else under security_opt" "    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    command:|1|1" "$(grep -A4 '^    cap_drop:$' <<< "$wake" | sed -E 's/^(    [a-z_]+:).*/\1/')|$(grep -c '^    cap_drop:' <<< "$wake")|$(grep -c '^    security_opt:' <<< "$wake")"
check "it has a 256 MB memory limit" "    mem_limit: 256m" "$(grep '^    mem_limit:' <<< "$wake")"
check "it's on the ears network and no other" "    networks:
      - ears" "$(grep -A2 '^    networks:$' <<< "$wake" | grep -e 'networks:' -e '^      - ')"
check "its healthcheck runs that file with the image's own Python" '    healthcheck:
      test: ["CMD", "/usr/src/.venv/bin/python3", "/health/health.py"]' "$(grep -A1 '^    healthcheck:$' <<< "$wake")"
check "the health check asks the server to describe itself on its own port, and passes only if it has hey_jarvis" "1|1|1" "$(grep -c 'AsyncTcpClient("127.0.0.1", 10400)' "$here/../openwakeword/health.py")|$(grep -c 'return 0 if "hey_jarvis" in names else 1' "$here/../openwakeword/health.py")|$(grep -c 'asyncio.wait_for(check(), 5)' "$here/../openwakeword/health.py")"
check "ears asks openWakeWord by the service's name on Wyoming's usual wake port, for hey_jarvis" 'export const wakeWord = "hey_jarvis";
export const wakeHost = "openwakeword";
export const wakePort = 10400;' "$(grep -e '^export const wakeWord' -e '^export const wakeHost' -e '^export const wakePort' "$here/../ears/src/listener.ts")"
mic_file="$here/../compose/docker-compose.mic.yaml"
check "the mic file gives ears only the named card's mixer and microphone, and the audio group" 'services:
  ears:
    devices:
      - /dev/snd/controlC${MIC_CARD_NUMBER:?start it with bash host/ears.sh start}:/dev/snd/controlC${MIC_CARD_NUMBER:?}:rw
      - /dev/snd/pcmC${MIC_CARD_NUMBER:?}D0c:/dev/snd/pcmC${MIC_CARD_NUMBER:?}D0c:rw
    group_add:
      - "${AUDIO_GROUP_ID:?start it with bash host/ears.sh start}"
    environment:
      EARS_MIC_CHANNELS: "${MIC_CARD_CHANNELS:-}"' "$(cat "$mic_file")"
check "never a speaker" "0" "$(grep -c 'D[0-9]*p' "$mic_file")"
check "the voice file gives ears only the voiceprint's folder, read-only, and more memory for the voice model" 'services:
  ears:
    volumes:
      - type: bind
        source: ./ears/voice
        target: /voice
        read_only: true
        bind:
          create_host_path: false
    mem_limit: 384m' "$(cat "$here/../compose/docker-compose.voice.yaml")"
check "and the main file gives ears no voiceprint" "0" "$(grep -c 'ears/voice' "$here/../docker-compose.yaml")"

mkdir -p "$work/bin"
cat > "$work/bin/docker" <<'FAKE'
#!/bin/bash
echo "docker $* | MIC_CARD_NUMBER=${MIC_CARD_NUMBER:-} AUDIO_GROUP_ID=${AUDIO_GROUP_ID:-}${MIC_CARD_CHANNELS+ MIC_CARD_CHANNELS=$MIC_CARD_CHANNELS}" >> "$DOCKER_LOG"
if [ -n "${WAKE_THRESHOLD+set}" ]; then echo "WAKE_THRESHOLD=$WAKE_THRESHOLD for: docker $*" >> "$DOCKER_LOG.wake"; fi
if [ "$1 $2" = "compose ps" ] && [ -n "${FAKE_EARS_ID:-}" ] && ! { [ "$3 $4" = "--status running" ] && [ -n "${FAKE_EARS_STOPPED:-}" ]; }; then echo "$FAKE_EARS_ID"; fi
if [ "$1 $2" = "compose logs" ] && [ -n "${FAKE_EARS_LOG:-}" ]; then cat "$FAKE_EARS_LOG"; exit "${FAKE_LOGS_EXIT:-0}"; fi
if [ "$1 $2" = "compose exec" ] && [ -n "${FAKE_TALK+set}" ]; then [ -n "$FAKE_TALK" ] && echo "$FAKE_TALK"; exit "${FAKE_TALK_EXIT:-0}"; fi
exit "${DOCKER_EXIT:-0}"
FAKE
cat > "$work/bin/curl" <<'FAKE'
#!/bin/bash
echo "curl $*" >> "$CURL_LOG"
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  if [ "${args[$i]}" = -o ]; then out=${args[$((i + 1))]}; fi
done
url=${args[$((${#args[@]} - 1))]}
if [ -n "${CURL_FAIL_ON:-}" ] && [[ "$url" == *"$CURL_FAIL_ON" ]]; then
  echo "curl: (22) The requested URL returned error: 404" >&2
  exit 22
fi
case "$url" in
  */config.json) size=2020 ;;
  */model.bin) size=79120341 ;;
  */vocabulary.txt) size=459861 ;;
  */tokenizer.json) size=2480466 ;;
  *) size=1 ;;
esac
if [ -n "${CURL_SHORT_ON:-}" ] && [[ "$url" == *"$CURL_SHORT_ON" ]]; then size=$((size - 1)); fi
: > "$out"
truncate -s "$size" "$out"
FAKE
cat > "$work/bin/sha256sum" <<'FAKE'
#!/bin/bash
if [ -n "${SHA_WRONG:-}" ]; then echo "0000  $1"; else echo "ae13f74db4d23c2746863880e87f15bf780bd2ee0a8b9c7dd967b9343a227081  $1"; fi
FAKE
chmod +x "$work/bin/docker" "$work/bin/curl" "$work/bin/sha256sum"
export DOCKER_LOG="$work/docker.log" CURL_LOG="$work/curl.log"
asked="docker compose ps -a --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID="
nl=$'\n'

with_fakes() {
  : > "$DOCKER_LOG"
  : > "$DOCKER_LOG.wake"
  : > "$CURL_LOG"
  (cd "$work/repo" && PATH="$work/bin:$PATH" bash host/ears.sh "$@" < /dev/null 2>&1)
}

model="$work/repo/whisper/models/base-int8"

fresh
output=$(with_fakes whisper-model)
check "whisper-model downloads the model, and succeeds" "0" "$?"
check "the four files, from their pinned versions, over HTTPS only" "curl -fsS -L --proto =https --proto-redir =https -m 600 -o whisper/models/.download.XXXXXX/config.json https://huggingface.co/rhasspy/faster-whisper-base-int8/resolve/a9667415b1b62cc5f4bab65ec7a50f2f4035f7f4/config.json
curl -fsS -L --proto =https --proto-redir =https -m 600 -o whisper/models/.download.XXXXXX/model.bin https://huggingface.co/rhasspy/faster-whisper-base-int8/resolve/a9667415b1b62cc5f4bab65ec7a50f2f4035f7f4/model.bin
curl -fsS -L --proto =https --proto-redir =https -m 600 -o whisper/models/.download.XXXXXX/vocabulary.txt https://huggingface.co/rhasspy/faster-whisper-base-int8/resolve/a9667415b1b62cc5f4bab65ec7a50f2f4035f7f4/vocabulary.txt
curl -fsS -L --proto =https --proto-redir =https -m 600 -o whisper/models/.download.XXXXXX/tokenizer.json https://huggingface.co/openai/whisper-tiny/resolve/169d4a4341b33bc18d8881c4b69c2e104e1cc0af/tokenizer.json" "$(sed -E 's/\.download\.[A-Za-z0-9]{6}/.download.XXXXXX/' "$CURL_LOG")"
check "saved together in whisper/models/base-int8" "config.json model.bin tokenizer.json vocabulary.txt" "$(ls "$model" | tr '\n' ' ' | sed 's/ $//')"
check "readable by Whisper's own user" "755 644 644 644 644" "$(stat -c %a "$model" "$model"/* | tr '\n' ' ' | sed 's/ $//')"
check "with nothing half-downloaded left behind" "base-int8" "$(ls -A "$work/repo/whisper/models")"
check_has "saying where" "Saved Whisper's base-int8 model in whisper/models/base-int8." "$output"
output=$(with_fakes whisper-model)
check "a second time it downloads nothing and says it's already there" "0||Whisper's model is already in whisper/models/base-int8. To download it again, remove that folder first." "$?|$(cat "$CURL_LOG")|$output"

for broken in "CURL_FAIL_ON=model.bin|Couldn't download model.bin from https://huggingface.co/rhasspy/faster-whisper-base-int8/resolve/a9667415b1b62cc5f4bab65ec7a50f2f4035f7f4/model.bin. Check the server can reach Hugging Face." "CURL_SHORT_ON=tokenizer.json|tokenizer.json came back as 2480465 bytes, not the 2480466 it should be, so nothing was saved." "SHA_WRONG=1|model.bin isn't the file Hugging Face lists for this model, so nothing was saved."; do
  fresh
  output=$(export "${broken%%|*}"; with_fakes whisper-model)
  check "a bad download fails: ${broken%%|*}" "1" "$?"
  check_has "saying why: ${broken%%|*}" "${broken#*|}" "$output"
  check "and leaves nothing: ${broken%%|*}" "" "$(ls -A "$work/repo/whisper/models")"
done

fake_model() {
  mkdir -p "$model"
  truncate -s 2020 "$model/config.json"
  truncate -s 79120341 "$model/model.bin"
  truncate -s 459861 "$model/vocabulary.txt"
  truncate -s 2480466 "$model/tokenizer.json"
}

fresh
output=$(with_fakes start)
check "start without Whisper's model refuses, starting nothing" "1|" "$?|$(cat "$DOCKER_LOG")"
check_has "and says how to get it" "Whisper's model isn't in whisper/models yet. Download it once with: bash host/ears.sh whisper-model" "$output"

for half in "" "tokenizer.json" "model.bin=1"; do
  fresh
  if [ -n "$half" ]; then
    fake_model
    if [[ "$half" == *=* ]]; then truncate -s "${half#*=}" "$model/${half%%=*}"; else rm "$model/$half"; fi
  else
    mkdir -p "$model"
  fi
  output=$(with_fakes start)
  check "start with only part of the model refuses, starting nothing: '$half'" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying what to do: '$half'" "whisper/models/base-int8 isn't the whole model. Remove that folder, then run: bash host/ears.sh whisper-model" "$output"
  output=$(with_fakes whisper-model)
  check "whisper-model won't call part of the model done, and downloads nothing: '$half'" "1|" "$?|$(cat "$CURL_LOG")"
  check_has "saying what to do: '$half'" "whisper/models/base-int8 is there but isn't the whole model. Remove that folder, then run this again." "$output"
done

for setting in "" "EARS_MICROPHONE=pretend" "EARS_MICROPHONE=  " "EARS_MICROPHONE=card_not"; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\n%s\n' "$setting" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "without a card microphone ($setting), start starts ears and Whisper with no devices" "0|$asked${nl}docker compose up -d --build --wait ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying so ($setting)" "Starting ears and Whisper..." "$output"
done

snd="$work/snd"
fake_card() {
  rm -rf "${snd:?}"
  mkdir -p "$snd/by-path"
  : > "$snd/controlC1"
  : > "$snd/pcmC1D0c"
  : > "$snd/pcmC1D0p"
  ln -s ../controlC1 "$snd/by-path/pci-0000:04:00.6"
  : > "$snd/controlC0"
  ln -s ../controlC0 "$snd/by-path/pci-0000:04:00.1"
  ln -s ../pcmC1D0c "$snd/by-path/odd"
}

fresh
fake_card
fake_model
mkdir -p "$work/repo/ears"
printf 'EARS_TOKEN=x\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=pci-0000:04:00.6\n' > "$work/repo/ears/.env"
output=$(SOUND_DIR="$snd" with_fakes start)
check "with the card microphone, start adds the mic file, with the card's number and its group" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml up -d --build --wait ears | MIC_CARD_NUMBER=1 AUDIO_GROUP_ID=$(stat -c %g "$snd/controlC1")" "$?|$(cat "$DOCKER_LOG")"
check_has "saying which card" "Starting ears with sound card 1's microphone, and Whisper..." "$output"
output=$(SOUND_DIR="$snd" DOCKER_EXIT=7 with_fakes start)
check "Docker failing makes start fail" "7" "$?"

for case in "|No EARS_SOUND_CARD in ears/.env. Set it to the microphone's card from ls /dev/snd/by-path, like pci-0000:04:00.6." "pci-0000:09:00.0|EARS_SOUND_CARD in ears/.env isn't a name in /dev/snd/by-path. ls /dev/snd/by-path lists them. What it says now isn't shown, since a line with two settings stuck together can hold a key." "../controlC1|EARS_SOUND_CARD in ears/.env isn't a name in /dev/snd/by-path. ls /dev/snd/by-path lists them. What it says now isn't shown, since a line with two settings stuck together can hold a key." "../by-path/pci-0000:04:00.6|EARS_SOUND_CARD in ears/.env isn't a name in /dev/snd/by-path. ls /dev/snd/by-path lists them. What it says now isn't shown, since a line with two settings stuck together can hold a key." "pci-0000:04:00.1|Sound card 0 (pci-0000:04:00.1) has no microphone at /dev/snd/pcmC0D0c." "odd|/dev/snd/by-path/odd doesn't lead to a sound card's mixer."; do
  fresh
  fake_card
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=%s\n' "${case%%|*}" > "$work/repo/ears/.env"
  output=$(SOUND_DIR="$snd" with_fakes start)
  check "a card that can't be used stops start before Docker: '${case%%|*}'" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying why: '${case%%|*}'" "${case#*|}" "$output"
done

for setting in "EARS_MICROPHONE=pretend
EARS_WAKE=on" "EARS_MICROPHONE=pretend
EARS_WAKE=on
EARS_WAKE_THRESHOLD=" "EARS_MICROPHONE=pretend
EARS_WAKE= on  # listen for Hey Jarvis"; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\n%s\n' "$setting" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "with the wake word on ($(tr '\n' ' ' <<< "$setting")), start starts openWakeWord too" "0|$asked${nl}docker compose up -d --build --wait ears openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
  check "at openWakeWord's own threshold, passed to Docker by name ($(tr '\n' ' ' <<< "$setting"))" "WAKE_THRESHOLD=0.5 for: docker compose ps -a --quiet ears${nl}WAKE_THRESHOLD=0.5 for: docker compose up -d --build --wait ears openwakeword" "$(cat "$DOCKER_LOG.wake")"
  check_has "saying so ($(tr '\n' ' ' <<< "$setting"))" "Starting ears, Whisper and openWakeWord at threshold 0.5..." "$output"
done

for threshold in 0.65 0.999 0.1 0.01 "0.7  # fewer false wakes"; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_WAKE=on\nEARS_WAKE_THRESHOLD=%s\n' "$threshold" > "$work/repo/ears/.env"
  with_fakes start > /dev/null
  check "a threshold from 0.001 to 0.999 is passed on: $threshold" "WAKE_THRESHOLD=${threshold%% *} for: docker compose ps -a --quiet ears${nl}WAKE_THRESHOLD=${threshold%% *} for: docker compose up -d --build --wait ears openwakeword" "$(cat "$DOCKER_LOG.wake")"
done

for threshold in 1 0 0.0 0.000 .5 0.5x 0.1234 -0.5 1.0 50% "0. 5" 0,5; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_WAKE=on\nEARS_WAKE_THRESHOLD=%s\n' "$threshold" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "a threshold that isn't between 0 and 1 stops start before Docker: '$threshold'" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying what it must be: '$threshold'" "EARS_WAKE_THRESHOLD is $threshold in ears/.env, but it must be a number above 0 and below 1, with up to 3 decimal places, like 0.5 or 0.65." "$output"
done

fresh
fake_card
fake_model
mkdir -p "$work/repo/ears"
printf 'EARS_TOKEN=x\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=pci-0000:04:00.6\nEARS_WAKE=on\nEARS_WAKE_THRESHOLD=0.6\n' > "$work/repo/ears/.env"
output=$(SOUND_DIR="$snd" with_fakes start)
check "with the card microphone and the wake word, start adds the mic file and starts openWakeWord too" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml up -d --build --wait ears openwakeword | MIC_CARD_NUMBER=1 AUDIO_GROUP_ID=$(stat -c %g "$snd/controlC1")|WAKE_THRESHOLD=0.6 for: docker compose ps -a --quiet ears${nl}WAKE_THRESHOLD=0.6 for: docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml up -d --build --wait ears openwakeword" "$?|$(cat "$DOCKER_LOG")|$(cat "$DOCKER_LOG.wake")"
check_has "saying both" "Starting ears with sound card 1's microphone, Whisper, and openWakeWord at threshold 0.6..." "$output"

for voice in observe require; do
  fresh
  fake_card
  fake_model
  mkdir -p "$work/repo/ears/voice"
  : > "$work/repo/ears/voice/voiceprint.json"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=pci-0000:04:00.6\nEARS_VOICE_ID=%s\n' "$voice" > "$work/repo/ears/.env"
  output=$(SOUND_DIR="$snd" with_fakes start)
  check "with voice ID set to $voice and a voiceprint made, start adds the voice file after the mic file" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml -f compose/docker-compose.voice.yaml up -d --build --wait ears | MIC_CARD_NUMBER=1 AUDIO_GROUP_ID=$(stat -c %g "$snd/controlC1")" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying so ($voice)" "Starting ears with sound card 1's microphone, and Whisper, with your voiceprint..." "$output"
  fresh
  fake_model
  mkdir -p "$work/repo/ears/voice"
  : > "$work/repo/ears/voice/voiceprint.json"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_WAKE=on\nEARS_VOICE_ID=%s\n' "$voice" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "without a card microphone, voice ID set to $voice adds the voice file to the main one" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.voice.yaml up -d --build --wait ears openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying so ($voice, no card)" "Starting ears, Whisper and openWakeWord at threshold 0.5, with your voiceprint..." "$output"
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_VOICE_ID=%s\n' "$voice" > "$work/repo/ears/.env"
  output=$(with_fakes start 2>&1)
  check "voice ID set to $voice with no voiceprint stops start, saying how to make one, before Docker is asked anything" "1|EARS_VOICE_ID is $voice in ears/.env, but there's no voiceprint yet. Make one with: bash host/ears.sh voice-enrol|0" "$?|$output|$(wc -l < "$DOCKER_LOG" 2> /dev/null || echo 0)"
  mkdir -p "$work/repo/ears/voice"
  : > "$work/repo/ears/voice/voiceprint.json"
  printf 'EARS_TOKEN=x\nEARS_VOICE_ID=%s\nEARS_VOICE_OWNER=main\n' "$voice" > "$work/repo/ears/.env"
  output=$(with_fakes start 2>&1)
  check "with EARS_VOICE_OWNER set, start needs that voiceprint, not voiceprint.json ($voice)" "1|EARS_VOICE_ID is $voice in ears/.env, but there's no voiceprint for the owner, main, yet. Make one with: bash host/ears.sh voice-enrol|0" "$?|$output|$(wc -l < "$DOCKER_LOG" 2> /dev/null || echo 0)"
  printf 'EARS_TOKEN=x\nEARS_VOICE_ID=%s\nEARS_VOICE_OWNER=Main\n' "$voice" > "$work/repo/ears/.env"
  output=$(with_fakes start 2>&1)
  check "and refuses an owner that isn't a plain name ($voice)" "1" "$?"
  check_has "saying so ($voice)" "EARS_VOICE_OWNER is Main in ears/.env, but it must be the name of a voiceprint" "$output"
  rm -rf "$work/repo/ears/voice"
done
for voice in on yes REQUIRE; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_VOICE_ID=%s\n' "$voice" > "$work/repo/ears/.env"
  output=$(with_fakes start 2>&1)
  check "voice ID set to anything else ($voice) stops start, saying what it must be" "1|EARS_VOICE_ID is $voice in ears/.env, but it must be off, observe or require.|0" "$?|$output|$(wc -l < "$DOCKER_LOG" 2> /dev/null || echo 0)"
done
for voice in off ""; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_VOICE_ID=%s\n' "$voice" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "voice ID off ('$voice') starts ears as before, with no voice file and no voiceprint needed" "0|$asked${nl}docker compose up -d --build --wait ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
done

for setting in "EARS_WAKE=off" "EARS_WAKE=" ""; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\n%s\nEARS_WAKE_THRESHOLD=7\n' "$setting" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "with the wake word off ('$setting'), openWakeWord isn't started and the threshold isn't looked at" "0|$asked${nl}docker compose up -d --build --wait ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=|" "$?|$(cat "$DOCKER_LOG")|$(cat "$DOCKER_LOG.wake")"
done

for wake in On yes 1 true; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_WAKE=%s\n' "$wake" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "EARS_WAKE=$wake stops start before Docker" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying what it must be: $wake" "EARS_WAKE is $wake in ears/.env, but it must be on or off." "$output"
done

for stuck in "EARS_WAKE=onSOME_KEY=abc" "EARS_WAKE=onSOME_KEY: abcdefghijklmnop" "EARS_WAKE_THRESHOLD=0.5SOME_KEY=abc" "EARS_VOICE_ID=offSOME_KEY=abc" "EARS_VOICE_OWNER=mainSOME_KEY=abc" "EARS_NIGHT_VOICE=offSOME_KEY=abc"; do
  fresh
  fake_model
  mkdir -p "$work/repo/ears"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_WAKE=on\nEARS_VOICE_ID=%s\n%s\n' "$([[ "$stuck" == EARS_VOICE_OWNER* ]] && echo observe)" "$stuck" > "$work/repo/ears/.env"
  output=$(with_fakes start)
  check "a line with another setting stuck to it stops start before Docker: '$stuck'" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "naming the setting: '$stuck'" "${stuck%%=*} in ears/.env must be " "$output"
  check "and never what's stuck to it, which could be a key: '$stuck'" "0" "$(grep -c SOME_KEY <<< "$output")"
done

fresh
fake_model
mkdir -p "$work/repo/ears"
printf 'EARS_TOKEN=x\nEARS_WAKE=on\n' > "$work/repo/ears/.env"
output=$(with_fakes start)
check "the wake word with no microphone stops start before Docker" "1|" "$?|$(cat "$DOCKER_LOG")"
check_has "saying why" "EARS_WAKE is on, but EARS_MICROPHONE isn't set in ears/.env, so there's nothing to listen with. Set EARS_MICROPHONE=card, or pretend to try it out." "$output"

fresh
output=$(with_fakes stop)
check "stop stops ears, Whisper and openWakeWord, even when there's no wake report to print first" "0|docker compose ps -a --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose stop ears whisper openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
check "saying why there's no report" "Ears's wake report up to now, since its log can start again from empty when it's next started:
Ears has no log yet. Start it with bash host/ears.sh start." "$output"
check "start, stop and whisper-model write no switch" "no folder" "$([ -e "$work/repo/ears/switch" ] && echo folder || echo "no folder")"

report_log="$work/ears-log.txt"
cat > "$report_log" <<'LOG'
Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute.
The wake word is on: ears listens for it whenever it's unmuted and a Jarvis chat with JARVIS_EARS=wake is open. A recording after it ends when the speech detector hears no speech for 2.5 seconds after you speak.
Unmuted.
The microphone is open.
Heard the wake word. The room's background is 258, so speech is anything above 774.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 6.8 seconds: the speech detector heard no speech for 2.5 seconds after you spoke.
Speech in it: first heard after 1.3 seconds, 2.1 seconds of speech, longest pause between words 0.9 seconds.
Turned into text in 0.8 seconds.
Recording started to hear a follow-up.
Recording stopped after 5.1 seconds: the speech detector heard no speech within 5 seconds, so it wasn't sent to Whisper.
Heard the wake word. The room's background is 300, so speech is anything above 900.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper.
Heard the wake word. The room's background is 300, so speech is anything above 900.
Recording started by the wake word.
Recording stopped after 2 seconds: no Jarvis chat took it within 2 seconds.
Speech in it: first heard after 0.9 seconds, 0.5 seconds of speech, longest pause between words 0 seconds.
Heard the wake word, but too late to trust (2909 ms behind), so it was ignored.
Heard the wake word, but too late to trust (no time given), so it was ignored.
Heard the wake word, but too late to trust (its time is 995999 ms ahead of the sound sent), so it was ignored.
Heard the wake word while it wasn't being listened for, so it was ignored.
Heard the wake word, but the speech detector heard only 192 ms of speech in the 1.5 seconds before it, under the 300 ms a spoken wake word has, so it was taken as a noise, like a cough, and ignored.
Heard the wake word. The room's background is 250, so speech is anything above 750.
Couldn't record after the wake word: ears is already recording.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 7 seconds: the speech detector heard no speech for 2.5 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 2.9 seconds of speech, longest pause between words 0.3 seconds.
Couldn't turn it into text: Whisper sent no text.
Recording started to hear a follow-up.
Recording stopped after 4 seconds: the speech detector heard no speech for 2.5 seconds after you spoke.
Speech in it: first heard after 1 second, 0.4 seconds of speech, longest pause between words 0 seconds.
Turned into text in 0.9 seconds.
Recording started to hear a follow-up.
Recording stopped after 3 seconds: the speech detector heard no speech for 2.5 seconds after you spoke.
Speech in it: first heard after 1 second, 0.4 seconds of speech, longest pause between words 0 seconds.
Turned into text in 0.5 seconds.
Not turned into text: Whisper heard only sounds, like a cough, and no words.
Recording started to hear a follow-up.
Recording stopped after 1.2 seconds: asked to cancel.
Speech in it: first heard after 0.6 seconds, 0.4 seconds of speech, longest pause between words 0.2 seconds.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 2.4 seconds: muted.
Speech in it: first heard after 0.9 seconds, 1.2 seconds of speech, longest pause between words 0.3 seconds.
Muted.
The microphone is closed: ears is muted.
Unmuted.
The microphone is open.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording failed after 1.1 seconds: the microphone stopped (arecord exited with code 1).
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 4 seconds: the switch was flipped while it was recording, so a mute may have come and gone.
Recording started.
Recording stopped after 3 seconds: asked to stop.
Turned into text in 1 second.
Recording started.
Recording stopped after 1 second: asked to cancel.
Recording started.
Recording stopped after 4 seconds: asked to stop.
Not turned into text: it was cancelled before it was turned into text.
Recording started.
Recording stopped after 30 seconds: it reached the 30-second limit.
Not turned into text: it was muted before it was turned into text.
The talk button was pressed. The room's background is 200, so speech is anything above 600.
Recording started by the talk button.
A Jarvis chat took the talk-button recording.
Recording stopped after 3.5 seconds: it went quiet for 2.5 seconds after you spoke.
Speech in it: first heard after 0.7 seconds, 0.3 seconds of speech, longest pause between words 0.1 seconds.
Turned into text in 0.6 seconds.
The talk button was pressed. The room's background is 200, so speech is anything above 600.
Recording started by the talk button.
Recording stopped after 2 seconds: no Jarvis chat took it within 2 seconds.
The talk button was pressed. The room's background is 210, so speech is anything above 630.
Recording started by the talk button.
A Jarvis chat took the talk-button recording.
Recording stopped after 2.2 seconds: asked to stop.
Speech in it: first heard after 1.1 seconds, 0.9 seconds of speech, longest pause between words 0.3 seconds.
Turned into text in 0.7 seconds.
The talk button was pressed. The room's background is 210, so speech is anything above 630.
Recording failed to start: the recorder couldn't start: spawn arecord ENOENT.
Couldn't record after the talk button: ears failed (the recorder couldn't start: spawn arecord ENOENT).
The talk button was pressed. The room's background is 220, so speech is anything above 660.
Recording started by the talk button.
A Jarvis chat took the talk-button recording.
Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper.
The microphone is closed: no Jarvis chat is listening for the wake word.
LOG
unset_settings="- Settings in the files now, each used from that program's next start: EARS_WAKE=off (not set), EARS_INTERRUPT=off (not set), EARS_NOISE_CHECK=off (not set), EARS_NOISE_RUN=off (not set), EARS_INTERRUPT_CHECK=off (not set), EARS_WAKE_THRESHOLD=0.5 (not set), EARS_WHISPER_LIMIT=off (not set), EARS_MIC_REOPEN=off (not set), EARS_KEEP_WARM=off (not set), EARS_KEEP_WARM_MINUTES=5 (not set) in ears/.env; JARVIS_EARS=off (not set), JARVIS_INTERRUPT=off (not set) in jarvis/.env."
no_start="- Ears's last start isn't in this part of the log, so what it's using now can only be read from the files."
expected_report="$unset_settings
- Ears started 1 times in this log. The last time: the wake word on; interrupting off, so nothing you say reaches Jarvis while he thinks or speaks; the noise check off.
- When ears couldn't hear: muted 2 times, counting each start; the microphone failed 1 times, and still failed at the end of the log; the wake-word server stopped 0 times, 0 of them because it stopped taking the sound it was sent, and came back 0 times."'
- "Hey Jarvis" heard: 8. Ignored: 3 as too late to trust (or with no usable time), 1 that came after ears stopped listening, 1 as a noise with no speech in it, like a cough.
- Wake recordings: 7, and 1 that failed to start. A chat took 6, and no chat took 1 in time. Of them: no speech in time, so not sent to Whisper (a false wake, or nothing said after it), 1; cancelled, muted or failed, 3; turned into text, 1; not turned into text after all, 1.
- Follow-up windows: 4. Of them: no speech in time, 1; cancelled, muted or failed, 1; turned into text, 1; not turned into text after all, 1.
- Talk-button recordings: 4, and 1 that failed to start. A chat took 3, and no chat took 1 in time. Of them: no speech in time, so not sent to Whisper, 1; cancelled, muted or failed, 0; turned into text, 2; not turned into text after all, 0.
- Other recordings (/talk, or ask.js start): 4. Of them: cancelled, muted or failed, 1; turned into text, 1; not turned into text after all, 2.
- Whisper: turned 6 recordings into text, in a median of 750 ms, 500 to 1000. Slow (over 10 seconds, and ears hears at most a second "Hey Jarvis" meanwhile): 0. Given up at its limit: 0.
- Suggested: leave EARS_WHISPER_LIMIT off. Whisper was never slow here.
- Speech in wake recordings, from 2 with speech (leaving out any cut short): first heard after a median of 1.1 s (0.9 to 1.3 s); a median of 2.5 s of speech; longest pause between words a median of 0.6 s, at most 0.9 s.
- Speech in follow-up windows, from 2 with speech (leaving out any cut short): first heard after a median of 1.0 s (1.0 to 1.0 s); a median of 0.4 s of speech; longest pause between words a median of 0.0 s, at most 0.0 s.
- Speech in talk-button recordings, from 2 with speech (leaving out any cut short): first heard after a median of 0.9 s (0.7 to 1.1 s); a median of 0.6 s of speech; longest pause between words a median of 0.2 s, at most 0.3 s.'
fresh
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report)
check "wake-report counts what ears's log says about the wake word, its recordings and follow-ups, in the whole log" "0|In ears's whole log, which goes back to when its container was last made:
$expected_report" "$?|$output"
check "it only asks Docker whether ears has a container, whether it's running, and for its log, plain" "docker compose ps -a --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose ps --status running --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose logs -t --no-log-prefix ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$(cat "$DOCKER_LOG")"
check "and writes no switch" "no folder" "$([ -e "$work/repo/ears/switch" ] && echo folder || echo "no folder")"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report 6)
check "given hours, it reads only that far back" "0|In the last 6 hours of ears's log:" "$?|$(head -1 <<< "$output")"
check "with --since" "docker compose logs -t --no-log-prefix --since 6h ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$(sed -n 3p "$DOCKER_LOG")"
for hours in 0 721 06 1.5 -3 six 1000 "6h" "" " 6"; do
  output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report "$hours")
  check "hours that aren't a whole number from 1 to 720 are refused before Docker: '$hours'" "1|The hours must be a whole number from 1 to 720, like 6, not \"$hours\".|" "$?|$output|$(cat "$DOCKER_LOG")"
done
: > "$work/empty-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/empty-log.txt" with_fakes wake-report)
check "an empty log reports nothing heard" "0|In ears's whole log, which goes back to when its container was last made:
$unset_settings
$no_start
- When ears couldn't hear: muted 0 times, counting each start; the microphone failed 0 times; the wake-word server stopped 0 times, 0 of them because it stopped taking the sound it was sent, and came back 0 times.
- \"Hey Jarvis\" heard: 0. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough." "$?|$(head -5 <<< "$output")"
check "and says no speech has been measured yet" "- Speech in wake recordings: none measured yet.
- Speech in follow-up windows: none measured yet.
- Speech in talk-button recordings: none measured yet." "$(tail -3 <<< "$output")"
cat > "$work/words-log.txt" << 'LOG'
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 2.4 seconds: it went quiet for 0.7 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 0.8 seconds of speech, longest pause between words 0.1 seconds.
Judged by your words: finished, by the rules (1 look).
Turned into text in 0 seconds: the text made while you paused was used.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 6 seconds: it went quiet for 3.5 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 1.6 seconds of speech, longest pause between words 0.6 seconds.
Judged by your words: more to come, by a Jarvis chat (2 looks).
Turned into text in 0 seconds: the text made while you paused was used.
Recording started to hear a follow-up.
Recording stopped after 4 seconds: it went quiet for 2.5 seconds after you spoke.
Speech in it: first heard after 0.5 seconds, 1 second of speech, longest pause between words 0 seconds.
Judged by your words: unsure, by the rules (1 look).
Turned into text in 0 seconds: the text made while you paused was used.
The talk button was pressed. The room's background is 200, so speech is anything above 600.
Recording started by the talk button.
A Jarvis chat took the talk-button recording.
Recording stopped after 2.2 seconds: asked to stop.
Speech in it: first heard after 1.1 seconds, 0.9 seconds of speech, longest pause between words 0.3 seconds.
Your words weren't looked at: it ended before a pause long enough to look.
Turned into text in 0.7 seconds.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 3 seconds: it went quiet for 2.5 seconds after you spoke.
Speech in it: first heard after 0.4 seconds, 0.2 seconds of speech, longest pause between words 0 seconds.
Your words weren't judged in time (1 look).
Turned into text in 1.4 seconds.
Heard the wake word. The room's background is 200, so speech is anything above 600.
It came while Jarvis was speaking, so it cuts in.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper.
Heard speech while Jarvis was speaking. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 2.9 seconds: it went quiet for 2.5 seconds after you spoke.
Speech in it: first heard after 0 seconds, 0.4 seconds of speech, longest pause between words 0 seconds.
Voice: Speech was heard for only 0.4 seconds, under the 1 second a voice needs to be compared fairly.
Turned into text in 0.5 seconds.
LOG
cat > "$work/voice-log.txt" << 'LOG'
Voice: Best score of 2 voiceprints: 0.84, voiceprint's. At the threshold of 0.5, that counts as voiceprint, the owner.
Voice: Best score of 2 voiceprints: 0.61, voiceprint's. At the threshold of 0.5, that counts as voiceprint, the owner.
Voice: Best score of 2 voiceprints: 0.90, visitor's. At the threshold of 0.5, that counts as visitor.
Voice: Best score of 2 voiceprints: 0.12. At the threshold of 0.5, that counts as nobody's voiceprint.
Not turned into text: the voice in it didn't match any voiceprint.
Voice: Best score of 2 voiceprints: 0.30. At the threshold of 0.5, that counts as nobody's voiceprint.
Let through: guests are on, so every voice gets through.
Voice: Best score of 2 voiceprints: -0.07. At the threshold of 0.5, that counts as nobody's voiceprint.
Not turned into text: the voice in it didn't match any voiceprint.
Voice: No speech was heard, so there was nothing to compare.
Not turned into text: the speech in it was too quiet to check against the voiceprints, and voice ID is required.
Voice: Speech was heard for only 0.6 seconds, under the 1 second a voice needs to be compared fairly.
Voice: No speech was heard, so there was nothing to compare.
Voice: couldn't be checked (the model broke).
Not turned into text: the voice in it couldn't be checked against the voiceprints, and voice ID is required.
LOG
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/voice-log.txt" with_fakes wake-report)
check "with voice ID on, a last line counts recordings for each voiceprint's name and nobody, with the range of scores for each, how many it stopped and how many guests let through, never any words" "0|- Voice ID: counted as voiceprint (the owner), 2 (scores 0.61 to 0.84, median MEDIAN); visitor, 1 (scores 0.90 to 0.90, median 0.90); nobody, 3 (scores -0.07 to 0.30, median 0.12); too little speech to judge, 3; couldn't be checked, 1. Not turned into text because of the voice: 4. Let through because guests were on: 1." "$?|$(grep '^- Voice ID' <<< "$output" | sed 's/median 0\.7[0-9]/median MEDIAN/')"
cat > "$work/quiet-voice-log.txt" << 'LOG'
Voice: Best score of 3 voiceprints: 0.84. At the threshold of 0.5, that counts as the owner's voiceprint.
Voice: Best score of 3 voiceprints: 0.62. At the threshold of 0.5, that counts as the owner's voiceprint.
Voice: Best score of 3 voiceprints: 0.90. At the threshold of 0.5, that counts as another person's voiceprint.
Voice: Best score of 3 voiceprints: 0.70. At the threshold of 0.5, that counts as another person's voiceprint.
Voice: Best score: 0.55. At the threshold of 0.5, that counts as another person's voiceprint.
Voice: Best score of 3 voiceprints: 0.12. At the threshold of 0.5, that counts as nobody's voiceprint.
Not turned into text: the voice in it didn't match any voiceprint.
LOG
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/quiet-voice-log.txt" with_fakes wake-report)
check "with EARS_VOICE_QUIET_LOG on, the log's lines have no names, so the last line counts the owner, other people's voiceprints together, and nobody, each with its range of scores" "0|- Voice ID: counted as the owner, 2 (scores 0.62 to 0.84, median 0.73); another person's voiceprint, 3 (scores 0.55 to 0.90, median 0.70); nobody, 1 (scores 0.12 to 0.12, median 0.12); too little speech to judge, 0; couldn't be checked, 0. Not turned into text because of the voice: 1. Let through because guests were on: 0." "$?|$(grep '^- Voice ID' <<< "$output")"
cat "$work/voice-log.txt" "$work/quiet-voice-log.txt" > "$work/both-voice-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/both-voice-log.txt" with_fakes wake-report)
check "and a log from before and after the switch counts the named lines by name and the rest without one" "0|- Voice ID: counted as voiceprint (the owner), 2 (scores 0.61 to 0.84, median MEDIAN); visitor, 1 (scores 0.90 to 0.90, median 0.90); the owner, 2 (scores 0.62 to 0.84, median 0.73); another person's voiceprint, 3 (scores 0.55 to 0.90, median 0.70); nobody, 4 (scores -0.07 to 0.30, median 0.12); too little speech to judge, 3; couldn't be checked, 1. Not turned into text because of the voice: 5. Let through because guests were on: 1." "$?|$(grep '^- Voice ID' <<< "$output" | sed 's/0\.61 to 0\.84, median 0\.7[0-9]/0.61 to 0.84, median MEDIAN/')"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/voice-log.txt" with_fakes wake-report)
check "after the voice line, the scores are laid out lowest first in steps of 0.05, empty steps included, as numbers only" "- Voice scores to choose EARS_VOICE_ID_THRESHOLD from, 6 of them, each a recording's best score against the voiceprints (against yours alone when it's the only one), lowest first in steps of 0.05: -0.10 to -0.06, 1; -0.05 to -0.01, 0; 0.00 to 0.04, 0; 0.05 to 0.09, 0; 0.10 to 0.14, 1; 0.15 to 0.19, 0; 0.20 to 0.24, 0; 0.25 to 0.29, 0; 0.30 to 0.34, 1; 0.35 to 0.39, 0; 0.40 to 0.44, 0; 0.45 to 0.49, 0; 0.50 to 0.54, 0; 0.55 to 0.59, 0; 0.60 to 0.64, 1; 0.65 to 0.69, 0; 0.70 to 0.74, 0; 0.75 to 0.79, 0; 0.80 to 0.84, 1; 0.85 to 0.89, 0; 0.90 to 0.94, 1." "$(grep '^- Voice scores' <<< "$output")"
check "and with under 20 scores no threshold is suggested, but the owner's lowest and nobody's highest at the log's threshold are given" "- Suggested EARS_VOICE_ID_THRESHOLD: not enough yet. It needs at least 20 scored recordings, some of them other voices, like the TV or a visitor, and has 6. At the threshold in this log, 0.5, the lowest that counted as the owner's was 0.61 and the highest that counted as nobody's was 0.30." "$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"
check "the three voice lines come together, counts first" "- Voice ID: |- Voice scores|- Suggested EARS_VOICE_ID_THRESHOLD" "$(grep -A2 '^- Voice ID' <<< "$output" | cut -c1-12,13-36 | sed -n '1s/^\(- Voice ID: \).*/\1/p;2s/^\(- Voice scores\).*/\1/p;3s/^\(- Suggested EARS_VOICE_ID_THRESHOLD\).*/\1/p' | paste -sd'|')"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/quiet-voice-log.txt" with_fakes wake-report)
check "with names kept out of the log, the score lines read the same lines and hold no name" "- Voice scores to choose EARS_VOICE_ID_THRESHOLD from, 6 of them, each a recording's best score against the voiceprints (against yours alone when it's the only one), lowest first in steps of 0.05: 0.10 to 0.14, 1; 0.15 to 0.19, 0; 0.20 to 0.24, 0; 0.25 to 0.29, 0; 0.30 to 0.34, 0; 0.35 to 0.39, 0; 0.40 to 0.44, 0; 0.45 to 0.49, 0; 0.50 to 0.54, 0; 0.55 to 0.59, 1; 0.60 to 0.64, 1; 0.65 to 0.69, 0; 0.70 to 0.74, 1; 0.75 to 0.79, 0; 0.80 to 0.84, 1; 0.85 to 0.89, 0; 0.90 to 0.94, 1.|- Suggested EARS_VOICE_ID_THRESHOLD: not enough yet. It needs at least 20 scored recordings, some of them other voices, like the TV or a visitor, and has 6. At the threshold in this log, 0.5, the lowest that counted as the owner's was 0.62 and the highest that counted as nobody's was 0.12." "$(grep '^- Voice scores' <<< "$output")|$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"

voice_lines() {
  local score
  for score in "$@"; do
    if awk -v s="$score" 'BEGIN { exit !(s + 0 >= 0.45) }'; then
      echo "Voice: Best score of 1 voiceprint: $score. At the threshold of 0.45, that counts as the owner's voiceprint."
    else
      echo "Voice: Best score of 1 voiceprint: $score. At the threshold of 0.45, that counts as nobody's voiceprint."
    fi
  done
}

voice_lines 0.71 0.12 0.66 0.08 0.74 0.62 0.21 0.69 0.58 0.77 0.15 0.64 0.70 0.31 0.68 0.73 0.61 0.05 0.67 0.72 0.65 0.18 > "$work/two-groups-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/two-groups-log.txt" with_fakes wake-report)
check "with 20 scores in two groups, the widest gap is given with how many fall each side and a threshold inside it, said as something to check, not a fact" "- Suggested EARS_VOICE_ID_THRESHOLD: the report can't know who was speaking, so check this against what you remember. The widest gap between neighbouring scores is 0.31 to 0.58, with 7 below it and 15 above. If the ones above were you and the ones below weren't, a threshold inside it, like 0.45, tells them apart; try it with bash host/ears.sh voice-check, you first, then another voice. At the threshold in this log, 0.45, the lowest that counted as the owner's was 0.58 and the highest that counted as nobody's was 0.31." "$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"
check "and the steps show the gap as a run of empty ones" "0.30 to 0.34, 1; 0.35 to 0.39, 0; 0.40 to 0.44, 0; 0.45 to 0.49, 0; 0.50 to 0.54, 0; 0.55 to 0.59, 1;" "$(grep -o '0.30 to 0.34.*0.55 to 0.59, 1;' <<< "$output")"

voice_lines 0.71 0.66 0.74 0.62 0.69 0.58 0.77 0.64 0.70 0.68 0.73 0.61 0.67 0.72 0.65 0.75 0.63 0.60 0.59 0.76 0.12 0.78 > "$work/one-group-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/one-group-log.txt" with_fakes wake-report)
check "with scores nearly all in one group, it says other voices are needed and suggests nothing" "- Suggested EARS_VOICE_ID_THRESHOLD: none yet. The scores sit in one group (0.12 to 0.78, with 1 apart from the rest), so there's nothing to tell apart: it needs other voices too, like the TV or a visitor, while it observes. At the threshold in this log, 0.45, the lowest that counted as the owner's was 0.58 and the highest that counted as nobody's was 0.12." "$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"

voice_lines 0.10 0.14 0.18 0.22 0.26 0.30 0.34 0.38 0.42 0.46 0.50 0.54 0.58 0.62 0.66 0.70 0.74 0.78 0.82 0.86 0.90 > "$work/spread-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/spread-log.txt" with_fakes wake-report)
check "with scores spread evenly, it says no threshold tells them apart" "- Suggested EARS_VOICE_ID_THRESHOLD: none. The widest gap between neighbouring scores is only 0.10 to 0.14, so they don't fall into two groups here, and no threshold tells you from other voices on these figures. At the threshold in this log, 0.45, the lowest that counted as the owner's was 0.46 and the highest that counted as nobody's was 0.42." "$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"

voice_lines 0.71 0.66 0.74 > "$work/owner-only-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/owner-only-log.txt" with_fakes wake-report)
check "with no score on one side of the threshold, the line about the two nearest it is left out" "- Suggested EARS_VOICE_ID_THRESHOLD: not enough yet. It needs at least 20 scored recordings, some of them other voices, like the TV or a visitor, and has 3." "$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"
check "and a log with no scored voice has neither line" "0|0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'Voice scores')|$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'EARS_VOICE_ID_THRESHOLD')"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/words-log.txt" with_fakes wake-report)
check "with the word check on, a last line counts how recordings were judged and how often the text made at a pause was used" "0|- Judged by your words: finished, 1; more to come, 1; unsure, 1; not judged, 2. A Jarvis chat gave the answer for 1 of them. The text made at a pause was used for 3, so Whisper wasn't asked again.|4" "$?|$(tail -1 <<< "$output")|$(grep -o 'turned into text, [0-9]*' <<< "$output" | head -1 | grep -o '[0-9]*')"
check "and a line before it counts the times he was cut in on, by the wake word and by speech" "- Cut-ins while Jarvis was speaking: 1 by the wake word, 1 by speech (those start a wake recording with no wake word heard).|- \"Hey Jarvis\" heard: 4. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough." "$(tail -2 <<< "$output" | head -1)|$(grep '^- "Hey Jarvis" heard' <<< "$output")"
check "and a log with none of those lines has none of the three" "0|0|0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'Cut-ins')|$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'Judged by your words')|$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'Voice ID')"
cat > "$work/check-log.txt" << 'LOG'
Checked the wake word: 608 ms of speech in the 1.5 seconds before it, 608 ms in one run in its last second, so it counts as spoken.
The wake word reached ears 100 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 3.4 seconds: it went quiet for 1.5 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 1.2 seconds of speech, longest pause between words 0.3 seconds.
Turned into text in 0.8 seconds.
Checked the wake word: 96 ms of speech in the 1.5 seconds before it, 64 ms in one run in its last second, so it counts as a noise.
Heard the wake word, but the speech detector heard only 96 ms of speech in the 1.5 seconds before it, under the 300 ms a spoken wake word has, so it was taken as a noise, like a cough, and ignored.
Checked the wake word: 352 ms of speech in the 1.5 seconds before it, 224 ms in one run in its last second, so it counts as spoken.
The wake word reached ears 120 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper.
Checked the wake word: 704 ms of speech in the 1.5 seconds before it, 512 ms in one run in its last second, so it counts as spoken.
The wake word reached ears 140 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 4 seconds: it went quiet for 1.5 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 1.4 seconds of speech, longest pause between words 0.2 seconds.
Turned into text in 1 second.
Checked the wake word: 448 ms of speech in the 1.5 seconds before it, 288 ms in one run in its last second, so it counts as spoken.
The wake word reached ears 110 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 2.9 seconds: it went quiet for 1.5 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 0.3 seconds of speech, longest pause between words 0 seconds.
Turned into text in 0.5 seconds.
Not turned into text: Whisper heard only sounds, like a cough, and no words.
Checked the wake word: 128 ms of speech in the 1.5 seconds before it, 128 ms in one run in its last second, so it counts as a noise.
Heard the wake word, but the speech detector heard only 128 ms of speech in one run in the second before it, under the 400 ms it was set to need, so it was taken as a noise, like a cough, and ignored.
Checked the wake word: 640 ms of speech in the 1.5 seconds before it, 576 ms in one run in its last second, so it counts as spoken.
The wake word reached ears 130 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
Recording started by the wake word.
Recording stopped after 2 seconds: no Jarvis chat took it within 2 seconds.
Recording started to hear a follow-up.
Recording stopped after 2 seconds: it went quiet for 1.5 seconds after you spoke.
Turned into text in 0.4 seconds.
Not turned into text: Whisper heard only sounds, like a cough, and no words.
Heard the wake word, but too late to trust (2300 ms behind), so it was ignored.
Heard the wake word, but too late to trust (2600 ms behind), so it was ignored. It came while Jarvis was speaking, so a cut-in was lost.
Checked the cut-in: 64 ms of speech in the 1.5 seconds before it, 64 ms in one run in its last second, so it counts as a noise.
Heard the wake word, but the speech detector heard only 64 ms of speech in the 1.5 seconds before it, under the 300 ms a spoken wake word has, so it was taken as a noise, like a cough, and ignored.
It came while Jarvis was speaking, so he wasn't interrupted.
Checked the cut-in: 1472 ms of speech in the 1.5 seconds before it, 992 ms in one run in its last second, so it counts as spoken.
The wake word reached ears 900 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
It came while Jarvis was speaking, so it cuts in.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Jarvis stopped speaking 340 ms after the cut-in.
Recording stopped after 3 seconds: it went quiet for 1.5 seconds after you spoke.
Speech in it: first heard after 0.9 seconds, 0.6 seconds of speech, longest pause between words 0 seconds.
Turned into text in 0.6 seconds.
Checked the wake word: 800 ms of speech in the 1.5 seconds before it, 800 ms in one run in its last second, so it counts as spoken.
Heard the wake word, but listening had paused while it was checked, so it was ignored.
The wake word reached ears 180 ms after its own time.
Heard the wake word. The room's background is 200, so speech is anything above 600.
It came while Jarvis was speaking, so it cuts in.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Jarvis stopped speaking 520 ms after the cut-in.
Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper.
LOG
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/check-log.txt" with_fakes wake-report)
check "with the noise check on, the report still counts every wake word taken and ignored, cut-ins refused among the noises" "0|- \"Hey Jarvis\" heard: 7. Ignored: 2 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 3 as a noise with no speech in it, like a cough." "$?|$(grep '^- "Hey Jarvis" heard' <<< "$output")"
check "and adds what the check measured for wake words it counted as spoken and as a noise, in numbers only" "- Noise check on wake words: counted as spoken, 6 (speech in the 1.5 s before it a median of 624 ms, 352 to 800; longest unbroken run in its last second a median of 544 ms, 224 to 800); counted as a noise and ignored, 2 (speech in the 1.5 s before it a median of 112 ms, 96 to 128; longest unbroken run in its last second a median of 96 ms, 64 to 128)." "$(grep '^- Noise check on wake words' <<< "$output")"
check "and sets the runs of those that led to words beside those that led to nothing, a recording that was only sounds among the false wakes, and neither one no chat took, the follow-up after it, nor one ignored after its check in either" "- Of the wake words counted as spoken: 2 led to words (longest unbroken run a median of 560 ms, 512 to 608); 2 led to nothing said, a false wake (longest unbroken run a median of 256 ms, 224 to 288)." "$(grep '^- Of the wake words' <<< "$output")"
check "and the same for cut-ins, taken and refused" "- Cut-ins while Jarvis was speaking: 2 by the wake word, 0 by speech (those start a wake recording with no wake word heard).
- Noise check on cut-ins while Jarvis was speaking: counted as spoken, 1 (speech in the 1.5 s before it a median of 1472 ms, 1472 to 1472; longest unbroken run in its last second a median of 992 ms, 992 to 992); counted as a noise, so he wasn't interrupted, 1 (speech in the 1.5 s before it a median of 64 ms, 64 to 64; longest unbroken run in its last second a median of 64 ms, 64 to 64)." "$(grep -e '^- Cut-ins' -e '^- Noise check on cut-ins' <<< "$output")"
check "and how late the wake word reached ears, how many cut-ins were lost as too late, and how long he took to stop" "- How long \"Hey Jarvis\" took to reach ears after it was said, for the 7 taken: a median of 130 ms, 100 to 900. Ignored as too late while Jarvis was speaking, so a cut-in was lost: 1.
- After a cut-in, Jarvis stopped speaking in a median of 430 ms, 340 to 520, from 2 timed." "$(grep -e '^- How long' -e '^- After a cut-in' <<< "$output")"
check "and a log from before those lines were written has none of the five" "0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c -e 'Noise check on' -e 'Of the wake words' -e 'took to reach ears' -e 'After a cut-in')"
{
  for text in "Turned into text in 0.5 seconds." "Turned into text in 0.5 seconds.
Not turned into text: Whisper heard no words." "Not turned into text: you said Hey Jarvis again before it was turned into text, so the new one took its place."; do
    echo "Checked the wake word: 800 ms of speech in the 1.5 seconds before it, 800 ms in one run in its last second, so it counts as spoken.
Recording started by the wake word.
A Jarvis chat took the wake-word recording.
Recording stopped after 3 seconds: it went quiet for 1.5 seconds after you spoke.
$text"
  done
} > "$work/empty-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/empty-log.txt" with_fakes wake-report)
check "a recording Whisper heard no words in is a false wake, not one turned into text, and one a second Hey Jarvis dropped is neither" "- Wake recordings: 3, and 0 that failed to start. A chat took 3, and no chat took 0 in time. Of them: no speech in time, so not sent to Whisper (a false wake, or nothing said after it), 0; cancelled, muted or failed, 0; turned into text, 1; not turned into text after all, 2.
- Of the wake words counted as spoken: 1 led to words (longest unbroken run a median of 800 ms, 800 to 800); 1 led to nothing said, a false wake (longest unbroken run a median of 800 ms, 800 to 800)." "$(grep -e '^- Wake recordings' -e '^- Of the wake words' <<< "$output")"
check "the report reads those lines as ears writes them, word for word" "1|1|1" "$(grep -cF 'export const noWordsWhy = "Whisper heard no words";' "$here/../ears/src/ears.ts")|$(grep -cF 'deps.log(`Not turned into text: ${noWordsWhy}.`);' "$here/../ears/src/ears.ts")|$(grep -cF 'export const againBeforeText = "you said Hey Jarvis again before it was turned into text, so the new one took its place";' "$here/../ears/src/ears.ts")"
check "the report reads the lines ears writes, word for word: what the check measured" "1" "$(grep -c 'ms in one run in its last second, so it counts as \${aNoise ? "a noise" : "spoken"}\.' "$here/../ears/src/listener.ts")"
check "how late a wake word came" "1" "$(grep -cF 'The wake word reached ears ${Math.round(late)} ms after its own time.' "$here/../ears/src/listener.ts")"
check "a cut-in lost as too late" "1" "$(grep -cF 'It came while Jarvis was speaking, so a cut-in was lost.' "$here/../ears/src/listener.ts")"
check "a cut-in refused" "1" "$(grep -cF "It came while Jarvis was speaking, so he wasn't interrupted." "$here/../ears/src/listener.ts")"
check "and how long he took to stop" "1" "$(grep -cF 'Jarvis stopped speaking ${Math.round(now() - cutInAt)} ms after the cut-in.' "$here/../ears/src/listener.ts")"
cat > "$work/deaf-log.txt" << 'LOG'
The microphone is open.
The microphone has gone quiet: no sound for 5 seconds while it's open.
The microphone is sending sound again, after 12.4 seconds of none.
The microphone has gone quiet: no sound for 5 seconds while it's open.
Opening the microphone again (try 1 of 3).
The microphone is closed: it sent no sound for 5 seconds, so ears is opening it again.
The microphone is open.
The microphone is sending sound again, after 6.1 seconds of none.
The microphone has gone quiet: no sound for 5 seconds while it's open.
Opening the microphone again (try 1 of 3).
Opening the microphone again (try 2 of 3).
Opening the microphone again (try 3 of 3).
Opening the microphone again 3 times didn't bring the sound back, so ears has stopped trying.
Recording started.
Recording stopped after 3 seconds: asked to stop.
Whisper is slow: over 10 seconds on a recording of 3 seconds, and still going.
Turned into text in 14.5 seconds.
Recording started.
Recording stopped after 4 seconds: asked to stop.
Whisper is slow: over 10 seconds on a recording of 4 seconds, and still going.
Couldn't turn it into text: Whisper took longer than 20 seconds.
Recording started.
Recording stopped after 2 seconds: asked to stop.
Turned into text in 1 second.
Recording started.
Recording stopped after 2 seconds: asked to stop.
Turned into text in 0 seconds: the text made while you paused was used.
LOG
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/deaf-log.txt" with_fakes wake-report)
check "the report says how long Whisper took, how often it was slow and gave up, leaving out text it didn't have to make, and how often the microphone went quiet, came back and was opened again" "0|- Whisper: turned 2 recordings into text, in a median of 7750 ms, 1000 to 14500. Slow (over 10 seconds, and ears hears at most a second \"Hey Jarvis\" meanwhile): 2. Given up at its limit: 1.
- The microphone went quiet while it was open: 3 times, and sound came back 2 times (after 12.4 seconds at the longest). Ears opened it again 4 times, and gave up doing that 1 times." "$?|$(grep -e '^- Whisper' -e '^- The microphone' <<< "$output")"
check "and a log with no text made and a microphone that never went quiet has neither line" "0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/voice-log.txt" with_fakes wake-report | grep -c -e '^- Whisper' -e '^- The microphone')"
check "the report reads these lines word for word too: a quiet microphone" "1" "$(grep -cF 'The microphone has gone quiet: no sound for ${secondsOf(quietLimit)} while it'"'"'s open.' "$here/../ears/src/listener.ts")"
check "sound coming back" "1" "$(grep -cF 'The microphone is sending sound again, after ${secondsOf(soundAt - quietSince)} of none.' "$here/../ears/src/listener.ts")"
check "each time it's opened again, and giving up" "1|1" "$(grep -cF 'Opening the microphone again (try ${reopens} of ${micReopens}).' "$here/../ears/src/listener.ts")|$(grep -cF 'Opening the microphone again ${micReopens} times didn'"'"'t bring the sound back' "$here/../ears/src/listener.ts")"
check "a slow Whisper, and one given up on" "1|1" "$(grep -cF 'Whisper is slow: over ${secondsText(slowAfter)} on a recording of ' "$here/../ears/src/ears.ts")|$(grep -cF 'Whisper took longer than ${limitMs / 1000} seconds' "$here/../ears/src/whisper.ts")"
check "and the report's 10 seconds is ears's own" "1" "$(grep -c '^export const slowTextMs = 10_000;$' "$here/../ears/src/ears.ts")"
cat > "$work/bin/date" <<'FAKE'
#!/bin/bash
if [ -n "${FAKE_NOW:-}" ] && [ "$*" = +%s ]; then echo "$FAKE_NOW"; exit 0; fi
exec /usr/bin/date "$@"
FAKE
chmod +x "$work/bin/date"
cat > "$work/stamped-log.txt" << 'LOG'
2026-12-08T10:00:00.123456789Z Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute.
2026-12-08T10:00:00.200000000Z The wake word is on: ears listens for it whenever it's unmuted and a Jarvis chat with JARVIS_EARS=wake is open. A recording after it ends when it goes quiet for 1.5 seconds after you speak.
2026-12-08T10:00:00.300000000Z Jarvis can be interrupted: ears keeps listening for the wake word while he speaks.
2026-12-08T10:00:00.400000000Z The noise check is on: when the wake word is heard, the speech detector checks the 1.5 seconds before it for speech, and a wake word with no unbroken run of 400 ms of speech in its last second, like a cough, is ignored. Text that is only sounds, like [coughing], isn't passed on.
2026-12-08T10:00:00.500000000Z Cut-ins are checked too: a wake word heard while Jarvis speaks, or just after, goes through the noise check, and one that counts as a noise doesn't interrupt him. For that, ears keeps the last few seconds it heard while he speaks as well, in memory only.
2026-12-08T11:00:00.000000000Z Unmuted.
2026-12-08T12:00:00.000000000Z The wake word isn't working: it stopped taking the sound it was sent.
2026-12-08T12:00:30.000000000Z The wake word isn't working: the wake-word server can't be reached (ECONNREFUSED).
2026-12-08T12:00:45.000000000Z The wake word isn't working: it stopped taking the sound it was sent.
2026-12-08T12:01:00.000000000Z The wake word is working again.
2026-12-08T12:30:00.000000000+00:00 The wake word isn't working: it closed the connection.
2026-12-08T14:30:00.000000000+01:00 The wake word is working again.
2026-12-08T13:00:00.000000000Z The microphone failed: the microphone stopped (arecord exited with code 1).
2026-12-08T15:00:00.000000000Z Muted.
2026-12-08T16:00:00.000000000Z Unmuted.
2026-12-08T16:30:00.000000000Z The microphone failed: the microphone stopped (arecord exited with code 1).
2026-12-08T16:40:00.000000000Z Unmuted.
2026-12-08T17:00:00.000000000Z Muted: the hub is locked down.
2026-12-08T18:00:00.000000000Z Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute.
LOG
now=$(/usr/bin/date -d 2026-12-08T20:00:00Z +%s)
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/stamped-log.txt" with_fakes wake-report)
check "with Docker's times on each line, the report says how long its log covers, up to now" "0|In ears's whole log, which goes back to when its container was last made, covering 10.0 hours:" "$?|$(head -1 <<< "$output")"
check "what ears last started with, from its own start-up lines, the last start counting" "- Ears started 2 times in this log. The last time: the wake word off, so only the talk button and /talk work." "$(grep '^- Ears started' <<< "$output")"
check "and when ears couldn't hear and for how long: muted from its start and from each mute until now, failed until the mute, and each time the wake-word server stopped counted once until it came back, times with an offset read as UTC" "- When ears couldn't hear: muted 4 times, counting each start, for 5.0 hours in all, and still muted at the end of the log; the microphone failed 2 times, for 2.2 hours in all; the wake-word server stopped 2 times, 1 of them because it stopped taking the sound it was sent, for 61 minutes in all, and came back 2 times." "$(grep '^- When ears' <<< "$output")"
check "the rest of the report reads those lines as before" "- \"Hey Jarvis\" heard: 0. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough." "$(grep '^- "Hey Jarvis" heard' <<< "$output")"
sed -E 's/^([0-9T:.Z-]+) /\1  /' "$work/stamped-log.txt" > "$work/stamped-two-spaces.txt"
check "two spaces after Docker's time give the same report" "$output" "$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/stamped-two-spaces.txt" with_fakes wake-report)"
sed -i '/^2026-12-08T1[2-5]:/d' "$work/stamped-log.txt"
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/stamped-log.txt" with_fakes wake-report)
check "short times are in seconds, and a part that never happened has no time" "- When ears couldn't hear: muted 3 times, counting each start, for 4.0 hours in all, and still muted at the end of the log; the microphone failed 1 times, for 10 minutes in all; the wake-word server stopped 0 times, 0 of them because it stopped taking the sound it was sent, and came back 0 times." "$(grep '^- When ears' <<< "$output")"
printf '%s\n' "2026-12-08T19:59:30.000000000Z The microphone failed: the microphone stopped (arecord exited with code 1)." "2026-12-08T19:59:50.000000000Z The wake word isn't working: it stopped taking the sound it was sent." >> "$work/stamped-log.txt"
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/stamped-log.txt" with_fakes wake-report)
check "failed and stopped at the end are said too, counted until now" "- When ears couldn't hear: muted 3 times, counting each start, for 4.0 hours in all, and still muted at the end of the log; the microphone failed 2 times, for 11 minutes in all, and still failed at the end of the log; the wake-word server stopped 1 times, 1 of them because it stopped taking the sound it was sent, for 10 seconds in all, and still stopped at the end of the log, and came back 0 times." "$(grep '^- When ears' <<< "$output")"
echo "2026-12-08T19:59:55.000000000Z Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute." >> "$work/stamped-log.txt"
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/stamped-log.txt" with_fakes wake-report)
check "and a start ends both, and starts muted again" "- When ears couldn't hear: muted 4 times, counting each start, for 4.0 hours in all, and still muted at the end of the log; the microphone failed 2 times, for 10 minutes in all; the wake-word server stopped 1 times, 1 of them because it stopped taking the sound it was sent, for 5 seconds in all, and came back 0 times." "$(grep '^- When ears' <<< "$output")"
for case in "speech|Jarvis can be interrupted: ears keeps listening for the wake word, and for any speech, while he speaks. That only works with a microphone that doesn't hear him.|the wake word on; interrupting by \"Hey Jarvis\" or any speech, and cut-ins not checked; the noise check on" "old|Cut-ins are checked too: a wake word heard while Jarvis speaks, or just after, goes through the noise check, and one that counts as a noise doesn't interrupt him.|the wake word on; interrupting off, so nothing you say reaches Jarvis while he thinks or speaks; the noise check on" "new|EARS_INTERRUPT_CHECK is on, but EARS_INTERRUPT is off, so there are no cut-ins to check.|the wake word on; interrupting off, so nothing you say reaches Jarvis while he thinks or speaks; the noise check on"; do
  IFS='|' read -r name line said <<< "$case"
  printf '%s\n' "Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute." "Jarvis can be interrupted: ears keeps listening for the wake word while he speaks." "The noise check is on: when the wake word is heard, the speech detector checks the 1.5 seconds before it for speech, and a wake word with no unbroken run of 400 ms of speech in its last second, like a cough, is ignored." "Cut-ins are checked too: a wake word heard while Jarvis speaks, or just after, goes through the noise check." "Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute." "The wake word is on: ears listens for it whenever it's unmuted." "$line" "The noise check is on: when the wake word is heard, the speech detector checks the 1.5 seconds before it for speech, and a wake word with less than 0.3 seconds of speech, like a cough, is ignored." > "$work/start-log.txt"
  check "the last start counts, from its own lines only: $name" "- Ears started 2 times in this log. The last time: $said." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/start-log.txt" with_fakes wake-report | grep '^- Ears started')"
done
printf '%s\n' "Ears is ready and muted, with the pretend microphone. Unmute it with bash host/ears.sh unmute." > "$work/start-log.txt"
check "with the wake word off, it says only the talk button works" "- Ears started 1 times in this log. The last time: the wake word off, so only the talk button and /talk work." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/start-log.txt" with_fakes wake-report | grep '^- Ears started')"
mkdir -p "$work/repo/ears" "$work/repo/jarvis"
printf '%s\n' "EARS_TOKEN=$(printf 'k%.0s' {1..64})" "EARS_WAKE=on" "EARS_INTERRUPT=off" "EARS_INTERRUPT=wake" "EARS_NOISE_CHECK=on" "EARS_NOISE_RUN = 400" "EARS_WAKE_THRESHOLD=\"0.65\"" "EARS_WHISPER_LIMIT=20 # tried" "EARS_MIC_REOPEN=on secret" "EARS_INTERRUPT_CHECK=" "EARS_KEEP_WARM=on" "EARS_KEEP_WARM_MINUTES=45" > "$work/repo/ears/.env"
printf '%s\n' "JARVIS_EARS=wake" "JARVIS_INTERRUPT=yes" > "$work/repo/jarvis/.env"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/empty-log.txt" with_fakes wake-report)
check "the settings line reads both files as the scripts do, the last line counting, and shows a value only when it's one the setting takes, never anything else in them" "- Settings in the files now, each used from that program's next start: EARS_WAKE=on, EARS_INTERRUPT=wake, EARS_NOISE_CHECK=on, EARS_NOISE_RUN=400, EARS_INTERRUPT_CHECK=off (not set), EARS_WAKE_THRESHOLD=0.65, EARS_WHISPER_LIMIT=20, EARS_MIC_REOPEN=not a value it takes, EARS_KEEP_WARM=on, EARS_KEEP_WARM_MINUTES=not a value it takes in ears/.env; JARVIS_EARS=wake, JARVIS_INTERRUPT=not a value it takes in jarvis/.env.|0|1" "$(sed -n 2p <<< "$output")|$(grep -c -e kkkk -e secret -e yes <<< "$output")|$(grep -c '^- Ears.s last start isn.t in this part of the log' <<< "$output")"
rm -rf "$work/repo/ears" "$work/repo/jarvis"
spoken() {
  echo "Checked the wake word: 800 ms of speech in the 1.5 seconds before it, $1 ms in one run in its last second, so it counts as spoken."
  echo "Heard the wake word. The room's background is 200, so speech is anything above 600."
  echo "Recording started by the wake word."
  if [ "$2" = real ]; then echo "Turned into text in 1 second."; else echo "Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper."; fi
}
runs_log() {
  local real=$1 run
  shift
  for ((n = 0; n < real; n++)); do spoken 640 real; done
  for run in "$@"; do spoken "${run%:*}" "${run#*:}"; done
}
runs_log 19 448:real 224:false 288:false 400:false > "$work/runs-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report)
check "the report works out what each EARS_NOISE_RUN from 300 to 600 would have done to the wake words it saw, a run under the number being ignored" "- What EARS_NOISE_RUN would have done to them: 300 ignores 2 of 3 false wakes and loses 0 of 20 real ones; 400 ignores 2 of 3 false wakes and loses 0 of 20 real ones; 500 ignores 3 of 3 false wakes and loses 1 of 20 real ones; 600 ignores 3 of 3 false wakes and loses 1 of 20 real ones." "$(grep '^- What EARS_NOISE_RUN' <<< "$output")"
check "and suggests the lowest that ignores the most false wakes while losing no real one" "- Suggested: EARS_NOISE_RUN=300, the lowest that ignores 2 of the 3 false wakes here and loses no real one." "$(grep -i '^- Suggested.*EARS_NOISE_RUN' <<< "$output")"
runs_log 20 550:false 700:false 700:false > "$work/runs-log.txt"
check "the highest, when that's the one that ignores the most" "- Suggested: EARS_NOISE_RUN=600, the lowest that ignores 1 of the 3 false wakes here and loses no real one." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
runs_log 19 256:real 224:false 288:false 416:false > "$work/runs-log.txt"
check "and to leave it off when every one would lose a real wake word" "- Suggested: leave EARS_NOISE_RUN off. None of 300 to 600 would have ignored a false wake here without losing a real one." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
runs_log 20 700:false 700:false 700:false > "$work/runs-log.txt"
check "or when none would ignore a false wake" "- Suggested: leave EARS_NOISE_RUN off. None of 300 to 600 would have ignored a false wake here without losing a real one." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
for counts in "18 448:real 224:false 288:false 416:false|19 and 3" "19 448:real 224:false 288:false|20 and 2"; do
  read -r -a args <<< "${counts%|*}"
  runs_log "${args[@]}" > "$work/runs-log.txt"
  check "with under 20 real or under 3 false wake words, it says there isn't enough yet: ${counts#*|}" "- Suggested EARS_NOISE_RUN: not enough yet. It needs at least 20 wake words that led to words and 3 false wakes, and has ${counts#*|}." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
done
run_on="Ears is ready and muted, with the pretend microphone. Unmute it with bash host/ears.sh unmute.
The noise check is on: when the wake word is heard, the speech detector checks the 1.5 seconds before it for speech, and a wake word with no unbroken run of 400 ms of speech in its last second, like a cough, is ignored."
ignored_run="Checked the wake word: 320 ms of speech in the 1.5 seconds before it, 320 ms in one run in its last second, so it counts as a noise."
keep="- Suggested: keep EARS_NOISE_RUN=400, as it is now. 1 wake words here were ignored as noises, and these figures don't show another number doing better."
for case in "20 700:false 700:false 700:false|none of the false wakes left would be ignored by any of them" "20 448:false 448:false 700:false 448:real|a higher one would lose a real wake word" "2 700:false|there's too little to change it on" "0 700:false|there's nothing real yet"; do
  read -r -a args <<< "${case%|*}"
  { echo "$run_on"; echo "$ignored_run"; runs_log "${args[@]}"; } > "$work/runs-log.txt"
  check "with EARS_NOISE_RUN on and working, it says to keep it, never to leave it off: ${case#*|}" "$keep" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
done
{ echo "$run_on"; echo "$ignored_run"; runs_log 20 448:false 448:false 700:false; } > "$work/runs-log.txt"
check "and a higher one that would do better is still suggested" "- Suggested: EARS_NOISE_RUN=500, the lowest that ignores 2 of the 3 false wakes here and loses no real one." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
mkdir -p "$work/repo/ears"
echo "EARS_NOISE_RUN=400" > "$work/repo/ears/.env"
{ echo "$ignored_run"; runs_log 20 700:false 700:false 700:false; } > "$work/runs-log.txt"
check "a part of the log without ears's start goes by the setting in the file" "$keep" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report 6 | grep -i '^- Suggested.*EARS_NOISE_RUN')"
{ sed 's/ no unbroken run of 400 ms of speech in its last second/ under 300 ms of it/' <<< "$run_on"; runs_log 20 700:false 700:false 700:false; } > "$work/runs-log.txt"
check "and with it only in the file, ears's own last start counts, so it isn't called on before it is" "- Suggested: leave EARS_NOISE_RUN off. None of 300 to 600 would have ignored a false wake here without losing a real one." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/runs-log.txt" with_fakes wake-report | grep -i '^- Suggested.*EARS_NOISE_RUN')"
rm -rf "$work/repo/ears"
check "a log with no checked wake words suggests nothing for it" "0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'EARS_NOISE_RUN would\|Suggested.*EARS_NOISE_RUN')"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/deaf-log.txt" with_fakes wake-report)
check "with Whisper given up on, it suggests no limit from those figures" "- Suggested EARS_WHISPER_LIMIT: none from these figures, since Whisper was given up on 1 times. If there's a line for it, raise it or delete it." "$(grep '^- Suggested.*EARS_WHISPER_LIMIT' <<< "$output")"
grep -v 'took longer than' "$work/deaf-log.txt" > "$work/slow-log.txt"
check "with Whisper slow, about 3 times its slowest, in whole seconds" "- Suggested: EARS_WHISPER_LIMIT=44, about 3 times Whisper's slowest here, 14.5 seconds." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/slow-log.txt" with_fakes wake-report | grep '^- Suggested.*EARS_WHISPER_LIMIT')"
sed -i 's/^Turned into text in 14.5 seconds\.$/Turned into text in 20.1 seconds./' "$work/slow-log.txt"
check "and to leave it off when that would pass the usual minute" "- Suggested: leave EARS_WHISPER_LIMIT off. Whisper's slowest here, 20.1 seconds, is too close to its usual minute for a limit to help." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/slow-log.txt" with_fakes wake-report | grep '^- Suggested.*EARS_WHISPER_LIMIT')"
printf '%s\n' "Whisper is slow: over 10 seconds on a recording of 3 seconds, and still going." "Turned into text in 3 seconds." > "$work/slow-log.txt"
check "and never under 15 seconds" "- Suggested: EARS_WHISPER_LIMIT=15, about 3 times Whisper's slowest here, 3.0 seconds." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/slow-log.txt" with_fakes wake-report | grep '^- Suggested.*EARS_WHISPER_LIMIT')"
for ((n = 0; n < 5; n++)); do echo "Checked the cut-in: 1472 ms of speech in the 1.5 seconds before it, 992 ms in one run in its last second, so it counts as spoken."; done > "$work/cuts-log.txt"
check "with 5 or more cut-ins checked and every one counted as spoken, it says the check may not help" "- All 5 cut-ins checked counted as spoken. If some of them were really coughs, the microphone hears Jarvis, so EARS_INTERRUPT_CHECK can't help: switch it off." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/cuts-log.txt" with_fakes wake-report | grep '^- All')"
sed -i '1d' "$work/cuts-log.txt"
check "but not with fewer" "0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/cuts-log.txt" with_fakes wake-report | grep -c '^- All')"
echo "Checked the cut-in: 64 ms of speech in the 1.5 seconds before it, 64 ms in one run in its last second, so it counts as a noise." >> "$work/cuts-log.txt"
echo "Checked the cut-in: 1472 ms of speech in the 1.5 seconds before it, 992 ms in one run in its last second, so it counts as spoken." >> "$work/cuts-log.txt"
check "nor when one counted as a noise" "0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/cuts-log.txt" with_fakes wake-report | grep -c '^- All')"
fresh
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes stop)
check "stop prints the wake report first, on the terminal only, writing no file, then stops" "0|Ears's wake report up to now, since its log can start again from empty when it's next started:
In ears's whole log, which goes back to when its container was last made:
$expected_report|docker compose ps -a --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose ps --status running --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose logs -t --no-log-prefix ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose stop ears whisper openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=|host" "$?|$output|$(cat "$DOCKER_LOG")|$(ls -A "$work/repo")"
check "the report reads ears's start and its times it couldn't hear word for word: its start" "1|1" "$(grep -cF 'log(`Ears is ready and muted, with ${service.microphone}.' "$here/../ears/src/main.ts")|$(grep -cF 'if (config.wake) log(`The wake word is on: ' "$here/../ears/src/main.ts")"
check "interrupting by the wake word, and by speech" "1|1" "$(grep -cF 'log("Jarvis can be interrupted: ears keeps listening for the wake word while he speaks.")' "$here/../ears/src/main.ts")|$(grep -cF 'log("Jarvis can be interrupted: ears keeps listening for the wake word, and for any speech, while he speaks. ' "$here/../ears/src/main.ts")"
check "the noise check and its run, and checked cut-ins" "1|1|1" "$(grep -cF 'log(config.wake ? `The noise check is on: ' "$here/../ears/src/main.ts")|$(grep -cF 'no unbroken run of ${config.noiseRunMs} ms of speech in its last second' "$here/../ears/src/main.ts")|$(grep -cF 'return "Cut-ins are checked too: ' "$here/../ears/src/config.ts")"
check "a mute, an unmute and a failed microphone" "1|1|1" "$(grep -cF 'deps.log(why === null ? "Muted." : `Muted: ${why}.`);' "$here/../ears/src/ears.ts")|$(grep -cF 'deps.log("Unmuted.");' "$here/../ears/src/ears.ts")|$(grep -cF 'deps.log(`The microphone failed: ${why}.`);' "$here/../ears/src/ears.ts")"
check "and the wake-word server stopping, starved, and back" "1|1|1" "$(grep -cF 'deps.log(`The wake word isn'"'"'t working: ${text}.`);' "$here/../ears/src/listener.ts")|$(grep -cF 'lost(connection, "it stopped taking the sound it was sent");' "$here/../ears/src/listener.ts")|$(grep -cF 'deps.log("The wake word is working again.");' "$here/../ears/src/listener.ts")"
output=$(FAKE_EARS_LOG="$report_log" with_fakes wake-report)
check "with no ears container, it says to start ears, and doesn't ask for a log" "1|Ears has no log yet. Start it with bash host/ears.sh start.|1" "$?|$output|$(wc -l < "$DOCKER_LOG")"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" DOCKER_EXIT=1 with_fakes wake-report)
check "if Docker can't be asked about ears, it says so and how to see why, and doesn't ask for a log" "1|Couldn't ask Docker about ears, so there's no report. docker compose ps -a ears shows why.|1" "$?|$output|$(wc -l < "$DOCKER_LOG")"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" FAKE_LOGS_EXIT=1 with_fakes wake-report)
check "if the log can't be read, it says so and how to see why, and reports nothing" "1|Couldn't read ears's log, so there's no report. docker compose logs ears shows why." "$?|$output"

cat > "$work/days-log.txt" << 'LOG'
2026-12-08T10:00:00.100000000Z Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute.
2026-12-08T11:00:00.000000000Z Unmuted.
2026-12-08T11:10:00.000000000Z Heard the wake word. Recording.
2026-12-08T11:10:00.100000000Z Recording started by the wake word.
2026-12-08T11:10:05.000000000Z Recording stopped after 5 seconds: you stopped talking.
2026-12-08T11:10:05.100000000Z Speech in it: first heard after 0.4 seconds, 2.1 seconds of speech, longest pause between words 0.3 seconds.
2026-12-08T11:10:07.000000000Z Turned into text in 1.9 seconds.
2026-12-08T11:10:07.100000000Z Voice: Best score of 2 voiceprints: 0.71, at or above 0.5, so it counts as sam, the owner.
2026-12-08T11:20:00.000000000Z Voice: Best score of 2 voiceprints: 0.62, at or above 0.5, so it counts as guest.
2026-12-08T11:30:00.000000000Z Voice: Best score of 2 voiceprints: 0.21. That's below 0.5, so it counts as nobody's voiceprint.
2026-12-08T23:50:00.000000000Z Muted.
2026-12-08T23:59:58.000000000Z Recording started by the talk button.
2026-12-09T00:00:03.000000000Z Recording stopped after 5 seconds: you stopped talking.
2026-12-09T00:00:04.000000000Z Turned into text in 1.1 seconds.
2026-12-09T01:00:00.000000000Z Unmuted.
2026-12-09T01:10:00.000000000Z Heard the wake word. Recording.
2026-12-09T01:10:00.100000000Z Recording started by the wake word.
2026-12-09T01:10:05.000000000Z Recording stopped after 5 seconds: you stopped talking.
2026-12-09T01:10:05.100000000Z Speech in it: first heard after 0.6 seconds, 3.1 seconds of speech, longest pause between words 0.5 seconds.
2026-12-09T01:10:19.500000000Z Turned into text in 14.5 seconds.
2026-12-09T01:10:19.600000000Z Whisper is slow: over 10 seconds on a recording of 5 seconds.
LOG
days_counts="20261208 11256099 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 1 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 2 4200 0 0 0 0 0 0 0 0 0
20261208 11256099 1 0.4
20261208 11256099 2 2.1
20261208 11256099 3 0.3
20261208 11256099 25 1900
20261208 11256099 26 0.71
20261208 11256099 27 0.62
20261208 11256099 28 0.21
20261209 11256099 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 1 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 3600 0 0 0 0 0 0 0 0 0
20261209 11256099 1 0.6
20261209 11256099 2 3.1
20261209 11256099 3 0.5
20261209 11256099 25 1100 14500"
saved="$work/repo/ears/report/counts"
export FAKE_EARS_STOPPED=1
now=$(/usr/bin/date -d 2026-12-09T02:00:00Z +%s)
fresh
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-save)
check "wake-save saves the report's numbers for each day of ears's whole log, stopping nothing, and says where" "0|Saved the wake report's counts up to now in ears/report/counts: 2 days, numbers only.|docker compose ps -a --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose ps --status running --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose logs -t --no-log-prefix ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$output|$(cat "$DOCKER_LOG")"
check "a line of counts and a line for each list of measurements, by day and by the log's number, a recording over midnight counted on the day it ended and time muted split at midnight" "$days_counts" "$(cat "$saved")"
check "numbers only: no words, and no voiceprint's name" "0" "$(grep -c '[^-0-9. ]' "$saved")"
check "in a folder and a file only the owner can read, with nothing else left in it" "700|600|counts" "$(stat -c %a "$work/repo/ears/report")|$(stat -c %a "$saved")|$(ls -A "$work/repo/ears/report")"
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-save > /dev/null
check "saving the same log twice counts nothing twice" "$days_counts" "$(cat "$saved")"
head -8 "$work/days-log.txt" > "$work/days-short.txt"
fresh
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-short.txt" with_fakes wake-save > /dev/null
check "a save part of the way through the log holds what it has so far" "20261208 11256099 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 3600 0 0 0 0 0 0 0 0 0
20261208 11256099 1 0.4
20261208 11256099 2 2.1
20261208 11256099 3 0.3
20261208 11256099 25 1900
20261208 11256099 26 0.71" "$(cat "$saved")"
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-save > /dev/null
check "and a later save of the same log, grown, replaces those lines rather than adding to them" "$days_counts" "$(cat "$saved")"
head -14 "$work/days-log.txt" > "$work/days-less.txt"
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-less.txt" with_fakes wake-save > /dev/null
check "a save that sees less of the same log than before, as after Docker has dropped its oldest lines, loses nothing" "$days_counts" "$(cat "$saved")"
with_file=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-report)
rm -rf "$work/repo/ears/report"
without_file=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-report)
check "the report on the log the counts came from reads the log, not the file, so it prints what it printed with no file" "0|$without_file" "$(grep -c 'Counted in' <<< "$with_file")|$with_file"
check "and the report saves the counts too, without a word about it" "$days_counts" "$(cat "$saved")"
cat > "$work/next-log.txt" << 'LOG'
2026-12-09T03:00:00.100000000Z Ears is ready and muted, with sound card 1's microphone (Capture set to 100%). Unmute it with bash host/ears.sh unmute.
2026-12-09T03:30:00.000000000Z Unmuted.
2026-12-09T03:40:00.000000000Z Heard the wake word. Recording.
2026-12-09T03:40:00.100000000Z Recording started by the wake word.
2026-12-09T03:40:05.000000000Z Recording stopped after 5 seconds: you stopped talking.
2026-12-09T03:40:05.100000000Z Speech in it: first heard after 0.8 seconds, 1.1 seconds of speech, longest pause between words 0.1 seconds.
2026-12-09T03:40:08.000000000Z Turned into text in 2.9 seconds.
2026-12-09T03:40:08.100000000Z Voice: Best score of 2 voiceprints: 0.81, at or above 0.5, so it counts as sam, the owner.
LOG
now=$(/usr/bin/date -d 2026-12-09T04:00:00Z +%s)
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/next-log.txt" with_fakes wake-report)
check "after ears's container is made again, the report on its new log counts the saved days in, and says so on its second line" "0|In ears's whole log, which goes back to when its container was last made, covering 60 minutes:
- Counted in below, from ears/report/counts: the counts of 1 earlier log, saved on 2 days back to 2026-12-08. What ears last started with, and what was still so at the end, are this log's own." "$?|$(head -2 <<< "$output")"
check "its starts are the new log's own" "- Ears started 1 times in this log. The last time: the wake word off, so only the talk button and /talk work." "$(grep '^- Ears started' <<< "$output")"
check "the times it couldn't hear are added up" "- When ears couldn't hear: muted 3 times, counting each start, for 2.7 hours in all; the microphone failed 0 times; the wake-word server stopped 0 times, 0 of them because it stopped taking the sound it was sent, and came back 0 times." "$(grep '^- When ears' <<< "$output")"
check "so are the wake words and the recordings" "- \"Hey Jarvis\" heard: 3. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough.
- Wake recordings: 3, and 0 that failed to start. A chat took 0, and no chat took 0 in time. Of them: no speech in time, so not sent to Whisper (a false wake, or nothing said after it), 0; cancelled, muted or failed, 0; turned into text, 3; not turned into text after all, 0.
- Talk-button recordings: 1, and 0 that failed to start. A chat took 0, and no chat took 0 in time. Of them: no speech in time, so not sent to Whisper, 0; cancelled, muted or failed, 0; turned into text, 1; not turned into text after all, 0." "$(grep -e '^- "Hey Jarvis" heard' -e '^- Wake recordings' -e '^- Talk-button recordings' <<< "$output")"
check "Whisper's times and its suggestion come from all of them" "- Whisper: turned 4 recordings into text, in a median of 2400 ms, 1100 to 14500. Slow (over 10 seconds, and ears hears at most a second \"Hey Jarvis\" meanwhile): 1. Given up at its limit: 0.
- Suggested: EARS_WHISPER_LIMIT=44, about 3 times Whisper's slowest here, 14.5 seconds." "$(grep -e '^- Whisper' -e 'EARS_WHISPER_LIMIT=4' <<< "$output")"
check "and the speech measured" "- Speech in wake recordings, from 3 with speech (leaving out any cut short): first heard after a median of 0.6 s (0.4 to 0.8 s); a median of 2.1 s of speech; longest pause between words a median of 0.3 s, at most 0.5 s." "$(grep '^- Speech in wake' <<< "$output")"
check "saved voices have no names, so they're counted as the owner's or another voiceprint, beside the new log's names" "- Voice ID: counted as sam (the owner), 1 (scores 0.81 to 0.81, median 0.81); the owner in earlier logs, 1 (scores 0.71 to 0.71, median 0.71); another voiceprint in earlier logs, 1 (scores 0.62 to 0.62, median 0.62); nobody, 1 (scores 0.21 to 0.21, median 0.21); too little speech to judge, 0; couldn't be checked, 0. Not turned into text because of the voice: 0. Let through because guests were on: 0." "$(grep '^- Voice ID' <<< "$output")"
check "and that report saved the new log's counts beside the old log's" "2|3" "$(cut -d ' ' -f 2 "$saved" | sort -u | wc -l)|$(grep -c ' 0 ' <<< "$(grep -E '^[0-9]+ [0-9]+ 0 ' "$saved")")"
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/next-log.txt" with_fakes wake-report 3)
check "with hours, only the saved days that reach into them are counted in, whole days at a time, and the line says so" "- Counted in below, from ears/report/counts: the counts of 1 earlier log, saved on 1 day back to 2026-12-09. Saved days are counted whole, so some of what's below can be older than the last 3 hours. What ears last started with, and what was still so at the end, are this log's own.|- \"Hey Jarvis\" heard: 2. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough." "$(sed -n 2p <<< "$output")|$(grep '^- "Hey Jarvis" heard' <<< "$output")"
check "and the whole log is read as well, to save from" "docker compose ps -a --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose ps --status running --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose logs -t --no-log-prefix --since 3h ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose logs -t --no-log-prefix ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$(cat "$DOCKER_LOG")"
before=$(cat "$saved")
printf '20261209 99 0 500 words here\n20261209 99 25 1 2 ; rm\nnot a line\n20261209 77 25 600000\n' >> "$saved"
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/next-log.txt" with_fakes wake-report)
check "a line in the file that isn't only numbers is left out of the report, and a line of numbers is counted" "- \"Hey Jarvis\" heard: 3. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough.|- Whisper: turned 5 recordings into text, in a median of 2900 ms, 1100 to 600000. Slow (over 10 seconds, and ears hears at most a second \"Hey Jarvis\" meanwhile): 1. Given up at its limit: 0." "$(grep '^- "Hey Jarvis" heard' <<< "$output")|$(grep '^- Whisper' <<< "$output")"
check "and the save that follows drops it, keeping the rest" "$before
20261209 77 25 600000" "$(grep -v ' 77 ' "$saved")
$(grep ' 77 ' "$saved")"
now=$(/usr/bin/date -d 2027-01-09T04:00:00Z +%s)
FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/next-log.txt" with_fakes wake-save > /dev/null
check "days more than 31 days back are dropped at a save, so the file stays small" "20261209" "$(cut -d ' ' -f 1 "$saved" | sort -u | tr '\n' ' ' | sed 's/ $//')"
now=$(/usr/bin/date -d 2026-12-09T04:00:00Z +%s)
fresh
output=$(with_fakes wake-save)
check "wake-save with no ears container has nothing to save, and says so without failing" "0|Ears has no log yet, so there's nothing to save.|no folder" "$?|$output|$([ -e "$work/repo/ears" ] && echo folder || echo "no folder")"
output=$(FAKE_EARS_ID=abc123 DOCKER_EXIT=1 with_fakes wake-save)
check "if Docker can't be asked about ears, it fails and says how to see why" "1|Couldn't ask Docker about ears, so there's no report. docker compose ps -a ears shows why." "$?|$output"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" FAKE_LOGS_EXIT=1 with_fakes wake-save)
check "if the log can't be read, it fails and saves nothing" "1|Couldn't read ears's log, so nothing was saved. docker compose logs ears shows why.|no folder" "$?|$output|$([ -e "$work/repo/ears" ] && echo folder || echo "no folder")"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-save)
check "a log with no times on its lines has no days to save" "0|Ears's log has nothing to count yet, so nothing was saved.|no folder" "$?|$output|$([ -e "$work/repo/ears" ] && echo folder || echo "no folder")"
mkdir -p "$work/repo/ears"
: > "$work/repo/ears/report"
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-save)
check "if the file can't be written, wake-save fails and says what that means" "1|Couldn't save the wake report's counts in ears/report/counts, so they go when ears's log next starts again from empty." "$?|$(tail -1 <<< "$output")"
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes wake-report)
check "and the report still prints, then says the same" "0|In ears's whole log, which goes back to when its container was last made, covering 18.0 hours:|Couldn't save the wake report's counts in ears/report/counts, so they go when ears's log next starts again from empty." "$?|$(head -1 <<< "$output")|$(tail -1 <<< "$output")"
fresh
fake_model
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes start)
check "start saves the counts before it starts ears, since that can make its container again, and says nothing about it" "0|Starting ears and Whisper...|$asked
docker compose ps --status running --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose logs -t --no-log-prefix ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose up -d --build --wait ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=|$days_counts" "$?|$output|$(cat "$DOCKER_LOG")|$(cat "$saved")"
fresh
fake_model
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" FAKE_LOGS_EXIT=1 with_fakes start)
check "and a save that fails doesn't stop the start" "0|Couldn't read ears's log, so nothing was saved. docker compose logs ears shows why.
Starting ears and Whisper...|1" "$?|$output|$(grep -c 'up -d --build --wait ears' "$DOCKER_LOG")"
fresh
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/days-log.txt" with_fakes stop)
check "stop's report saves them before it stops" "0|$days_counts|docker compose stop ears whisper openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$saved")|$(tail -1 "$DOCKER_LOG")"

unset FAKE_EARS_STOPPED
fresh
mkdir -p "$work/repo/ears/switch"
echo muted > "$switch"
output=$(with_fakes unmute)
check "with ears not running, unmute says so and how to start it, and changes nothing" "1|Ears isn't running, so there's nothing to unmute, and nothing was changed. Start it with bash host/ears.sh start, then unmute it. If it won't stay up, docker compose logs --tail 20 ears says why.|muted" "$?|$output|$(cat "$switch")"
output=$(FAKE_EARS_ID=abc123 with_fakes unmute)
check "with ears running, it unmutes" "0|Unmuted. Ears notices within a second. If ears restarts, it comes back muted and needs this again.|1" "$?|$output|$(grep -c '^unmuted' "$switch")"
echo muted > "$switch"
output=$(DOCKER_EXIT=1 with_fakes unmute)
check "if Docker can't be asked, it still unmutes, and says it couldn't check" "0|Unmuted. Ears notices within a second. If ears restarts, it comes back muted and needs this again.
Docker couldn't say whether ears is running, though. If he doesn't hear you, docker compose ps ears shows it.|1" "$?|$output|$(grep -c '^unmuted' "$switch")"
check "a mute never asks Docker first, so nothing can hold it up" "0|" "$(with_fakes mute > /dev/null; echo $?)|$(cat "$DOCKER_LOG")"
printf '%s\n' "2026-12-06T20:00:00.000000000Z Ears is ready and muted, with sound card 1's microphone (Capture set to 100%)." "2026-12-06T21:00:00.000000000Z Unmuted." "2026-12-06T22:00:00.000000000Z Muted." > "$work/quiet-log.txt"
muted_rows() { awk '$3 == 0 { print $1, $(NF - 10), $(NF - 9) }' "$saved" | tr '\n' ';'; }
fresh
now=$(/usr/bin/date -d 2026-12-06T23:30:00Z +%s)
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/quiet-log.txt" with_fakes wake-save > /dev/null
check "a save while ears is running counts the time muted since its log's last line, up to now" "20261206 2 9000;" "$(muted_rows)"
now=$(/usr/bin/date -d 2026-12-08T06:00:00Z +%s)
output=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/quiet-log.txt" with_fakes wake-report)
check "over midnights, each day gets its own hours" "20261206 2 10800;20261207 0 86400;20261208 0 21600;" "$(muted_rows)"
check "and the report says the same in all" "muted 2 times, counting each start, for 33.0 hours in all, and still muted at the end of the log" "$(grep -o 'muted 2 times[^;]*' <<< "$output")"
echo "2026-12-08T08:00:00.000000000Z Unmuted." >> "$work/quiet-log.txt"
now=$(/usr/bin/date -d 2026-12-10T06:00:00Z +%s)
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/quiet-log.txt" with_fakes wake-save > /dev/null
check "and a later save of the same log counts none of it twice, nor days with nothing in them" "20261206 2 10800;20261207 0 86400;20261208 0 28800;" "$(muted_rows | cut -d ';' -f 1-3 );$(muted_rows | cut -d ';' -f 4- | sed -E 's/[0-9]+ 0 0;//g')"
head -3 "$work/quiet-log.txt" > "$work/quiet-stopped.txt"
fresh
output=$(FAKE_EARS_STOPPED=1 FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/quiet-stopped.txt" with_fakes wake-report)
check "with ears stopped, nothing after its log's last line counts as muted, in the report or the save" "muted 2 times, counting each start, for 60 minutes in all, and still muted at the end of the log|20261206 2 3600;" "$(grep -o 'muted 2 times[^;]*' <<< "$output")|$(muted_rows)"
printf '%s\n' "2026-12-06T20:00:00.000000000Z Unmuted." "2026-12-06T21:00:00.000000000Z Recording started by the wake word." "2026-12-06T21:00:03.000000000Z Recording failed after 3 seconds: the microphone stopped (arecord exited with code 1)." "2026-12-06T21:30:00.000000000Z Unmuted." "2026-12-06T22:00:00.000000000Z Recording failed to start: the recorder couldn't start: spawn arecord ENOENT." "2026-12-06T22:10:00.000000000Z Unmuted." > "$work/failed-log.txt"
output=$(FAKE_EARS_STOPPED=1 FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/failed-log.txt" with_fakes wake-report)
check "a microphone that fails while it's recording, or as a recording starts, is counted as failed until it's unmuted" "the microphone failed 2 times, for 40 minutes in all" "$(grep -o 'the microphone failed [^;]*' <<< "$output")"
check "the report reads those lines as ears writes them, word for word" "1|1" "$(grep -cF 'return `Recording ${stopped.failed ? "failed" : "stopped"} after ${secondsText(stopped.ms)}: ${stopped.reason}.`;' "$here/../ears/src/ears.ts")|$(grep -cF 'deps.log(`Recording failed to start: ${reason}.`);' "$here/../ears/src/ears.ts")"

check "the report reads Whisper's timed runs word for word too: a run that made text and one that didn't" "1|1" "$(grep -cF '`Whisper run: text in ${ms} ms, ${gap}.`' "$here/../ears/src/whisper.ts")|$(grep -cF '`Whisper run: no text after ${ms} ms, ${gap}.`' "$here/../ears/src/whisper.ts")"
check "the gap before each" "1" "$(grep -cF 'return gapMs === null ? "the first since ears started" : `${Math.round(gapMs / 1000)} seconds after the one before ended`;' "$here/../ears/src/whisper.ts")"
check "and keeping Whisper warm, and failing to" "1|1" "$(grep -cF '`Whisper kept warm in ${ms} ms, ${gap}.`' "$here/../ears/src/whisper.ts")|$(grep -cF '`Whisper wasn'"'"'t kept warm: no answer after ${ms} ms, ${gap}.`' "$here/../ears/src/whisper.ts")"
check "the report's long gap, 5 minutes, is how often Whisper is kept warm unless told otherwise" "1|1" "$(grep -c '^export const keepWarmMinutes = { least: 1, most: 30, usual: 5 };$' "$here/../ears/src/config.ts")|$(grep -c 'values\["run gap", i\] >= 300 ? "long"' "$here/ears.sh")"
check "ears times every Whisper run through the one wrapper, and keeps Whisper warm only when the setting gave a time, and only while ears is idle" "1|1" "$(grep -cF 'const service = await startService({ config, log, toText: whisper.toText });' "$here/../ears/src/main.ts")|$(grep -cF 'const warming = config.keepWarmMs === undefined ? null : keepWarm(whisper, { everyMs: config.keepWarmMs, idle: () => service.ears.view().state === "idle" });' "$here/../ears/src/main.ts")"
timed_log() {
  local i gap ms
  echo "Whisper run: text in 9000 ms, the first since ears started."
  for i in $(seq 1 "$1"); do
    gap=20
    ms=$((1500 + i * 10))
    if [ $((i % 4)) -eq 0 ]; then
      gap=900
      [ $((i % 8)) -eq 0 ] && [ "$2" != even ] && ms=9000
      [ "$i" -eq 24 ] && [ "$2" = two ] && ms=1500
    fi
    [ "$i" -eq 13 ] && ms=8000
    [ $((i % 5)) -eq 1 ] && [ "$2" = busy ] && ms=8000
    echo "Whisper run: text in $ms ms, $gap seconds after the one before ended."
    if [ "$i" -eq 5 ]; then
      echo "Whisper run: no text after 800 ms, 2 seconds after the one before ended."
      echo "Whisper run: text in 7000 ms, 1 seconds after the one before ended."
      echo "Whisper run: no text after 900 ms, 3 seconds after the one before ended."
      echo "Whisper run: text in 1600 ms, 31 seconds after the one before ended."
    fi
  done
}
fresh
timed_log 30 gaps > "$work/timed-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report)
check "the report counts every timed Whisper run, sets the slow ones against the gap before them, and suggests keeping Whisper warm when they follow long gaps" "- Whisper runs timed, the looks at each pause included: 33 made text, in a median of 1690 ms, 1510 to 9000; 2 ended with no text (given up, called off or failed).
- Slow runs, over twice the usual (over 3380 ms here): 3 of the 7 that came 5 minutes or more after the run before; 1 of the 1 within 30 seconds of a run that ended with no text; 1 of the 24 others. Left out: 1 that were the first after ears started.
- Suggested: EARS_KEEP_WARM=on. Whisper was slow after 3 of the 7 long gaps and in 1 of the 24 other runs, so a keep-warm would probably have helped. Why a gap makes it slow is still a guess until the server's memory graphs say so." "$(grep -e '^- Whisper runs timed' -e '^- Slow runs' -e 'EARS_KEEP_WARM' <<< "$output" | grep -v '^- Settings')"
timed_log 30 even > "$work/timed-log.txt"
check "and leaving it off when the slow runs don't follow long gaps" "- Suggested: leave EARS_KEEP_WARM off. Whisper was slow after 0 of the 7 long gaps and in 1 of the 24 other runs, so a keep-warm wouldn't have helped here." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report | grep 'Suggested.*EARS_KEEP_WARM')"
timed_log 30 two > "$work/timed-log.txt"
check "or when fewer than 3 of the long gaps were slow" "- Suggested: leave EARS_KEEP_WARM off. Whisper was slow after 2 of the 7 long gaps and in 1 of the 24 other runs, so a keep-warm wouldn't have helped here." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report | grep 'Suggested.*EARS_KEEP_WARM')"
timed_log 30 busy > "$work/timed-log.txt"
check "or when runs with no long gap were slow at least half as often" "- Suggested: leave EARS_KEEP_WARM off. Whisper was slow after 3 of the 7 long gaps and in 6 of the 24 other runs, so a keep-warm wouldn't have helped here." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report | grep 'Suggested.*EARS_KEEP_WARM')"
timed_log 18 gaps > "$work/timed-log.txt"
check "with under 20 timed runs or under 5 after a long gap, it says there isn't enough yet" "- Suggested EARS_KEEP_WARM: not enough yet. It needs at least 20 timed runs and 5 that came 5 minutes or more after the run before, and has 21 and 4." "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report | grep 'Suggested.*EARS_KEEP_WARM')"
timed_log 30 gaps > "$work/timed-log.txt"
printf '%s\n' "Whisper kept warm in 310 ms, 300 seconds after the one before ended." "Whisper kept warm in 2900 ms, 300 seconds after the one before ended." "Whisper wasn't kept warm: no answer after 60000 ms, 300 seconds after the one before ended." >> "$work/timed-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report)
check "with Whisper kept warm in the log it suggests nothing, and says how long keeping it warm took" "- Suggested EARS_KEEP_WARM: nothing from these figures, since Whisper was kept warm for some of them, so long gaps are rare. Compare the slow runs with a report from before it was on.
- Whisper kept warm: 2 times, in a median of 1605 ms, 310 to 2900; it didn't answer 1 times." "$(grep -e 'Suggested.*EARS_KEEP_WARM' -e '^- Whisper kept warm' <<< "$output")"
check "a log from before runs were timed has none of those lines" "0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c -e '^- Whisper runs timed' -e '^- Slow runs' -e 'Suggested.*EARS_KEEP_WARM' -e '^- Whisper kept warm')"
cat > "$work/timed-days.txt" << 'LOG'
2026-12-08T10:00:00.000000000Z Whisper run: text in 1500 ms, the first since ears started.
2026-12-08T10:10:00.000000000Z Whisper run: text in 6100 ms, 598 seconds after the one before ended.
2026-12-08T10:10:05.000000000Z Whisper run: no text after 700 ms, 4 seconds after the one before ended.
2026-12-08T10:10:07.000000000Z Whisper run: text in 1700 ms, 1 seconds after the one before ended.
2026-12-08T10:20:00.000000000Z Whisper kept warm in 310 ms, 300 seconds after the one before ended.
2026-12-08T10:25:00.000000000Z Whisper wasn't kept warm: no answer after 60000 ms, 300 seconds after the one before ended.
LOG
now=$(/usr/bin/date -d 2026-12-08T11:00:00Z +%s)
fresh
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/timed-days.txt" with_fakes wake-save > /dev/null
check "the saved counts keep each run's time, its gap (-1 for the first) and whether it came just after a run with no text, and the times kept warm, with the two counts on the first line, before the night's three" "0 0 0 0 0 0 0 0 1 1 0 0 0
20261208 11256099 29 1500 6100 1700
20261208 11256099 30 -1 598 1
20261208 11256099 31 0 0 1
20261208 11256099 32 310" "$(sed -n 1p "$saved" | cut -d ' ' -f 56-)
$(sed -n '2,$p' "$saved")"
timed_log 30 gaps > "$work/timed-log.txt"
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/timed-log.txt" with_fakes wake-report)
check "and a later log's report counts them in" "- Whisper runs timed, the looks at each pause included: 36 made text, in a median of 1695 ms, 1500 to 9000; 3 ended with no text (given up, called off or failed).
- Slow runs, over twice the usual (over 3390 ms here): 4 of the 8 that came 5 minutes or more after the run before; 1 of the 2 within 30 seconds of a run that ended with no text; 1 of the 24 others. Left out: 2 that were the first after ears started.
- Whisper kept warm: 1 times, in a median of 310 ms, 310 to 310; it didn't answer 1 times." "$(grep -e '^- Whisper runs timed' -e '^- Slow runs' -e '^- Whisper kept warm' <<< "$output")"

listening="Listening, and a Jarvis chat has taken it. Speak after his chime: ears sends it when you stop talking, or press again once you've spoken to send it now."
fresh
output=$(FAKE_EARS_ID=abc123 FAKE_TALK="$listening" with_fakes talk)
check "talk asks ears's own helper to start listening, and passes on what it says" "0|$listening" "$?|$output"
check "it checks ears is running, then runs the helper in it, with no microphone settings" "docker compose ps --status running --quiet ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=
docker compose exec -T ears node dist/ask.js talk | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$(cat "$DOCKER_LOG")"
check "and writes no switch" "no folder" "$([ -e "$work/repo/ears/switch" ] && echo folder || echo "no folder")"
output=$(FAKE_TALK="$listening" with_fakes talk)
check "with ears not running, it says so and how to start it, and asks nothing of ears" "1|Ears isn't running, so nothing is listening. Start it with bash host/ears.sh start.|1" "$?|$output|$(wc -l < "$DOCKER_LOG")"
output=$(FAKE_EARS_ID=abc123 DOCKER_EXIT=1 FAKE_TALK="$listening" with_fakes talk)
check "if Docker can't be asked about ears, it says so and how to see why" "1|Couldn't ask Docker about ears, so nothing is listening. docker compose ps ears shows why.|1" "$?|$output|$(wc -l < "$DOCKER_LOG")"
output=$(FAKE_EARS_ID=abc123 FAKE_TALK="Usage: node dist/ask.js state|start|stop|health" FAKE_TALK_EXIT=1 with_fakes talk)
check "an ears built before the talk button is told to rebuild" "1|This ears doesn't know the talk button yet, so start it again with bash host/ears.sh start, which rebuilds it." "$?|$output"
output=$(FAKE_EARS_ID=abc123 FAKE_TALK="WARN[0000] a warning from Docker
Usage: node dist/ask.js state|start|stop|health" FAKE_TALK_EXIT=1 with_fakes talk)
check "even after a warning from Docker" "1|This ears doesn't know the talk button yet, so start it again with bash host/ears.sh start, which rebuilds it." "$?|$output"
output=$(FAKE_EARS_ID=abc123 FAKE_TALK="Not listening: ears is muted, so unmute it with bash host/ears.sh unmute." FAKE_TALK_EXIT=1 with_fakes talk)
check "a refusal is passed on, and fails" "1|Not listening: ears is muted, so unmute it with bash host/ears.sh unmute." "$?|$output"
output=$(FAKE_EARS_ID=abc123 FAKE_TALK="" FAKE_TALK_EXIT=137 with_fakes talk)
check "a helper that says nothing and fails is reported, with its exit code" "137|Docker couldn't run the talk command in ears." "$?|$output"
fresh
output=$(FAKE_EARS_ID=abc123 FAKE_TALK="$listening" with_fakes talk now)
check "talk takes nothing after it" "1|0" "$?|$(wc -l < "$DOCKER_LOG")"
check_has "and shows the usage, which lists talk" "Usage: bash host/ears.sh mute|unmute|start|stop|talk|whisper-model" "$output"

for name in fillersBefore fillersAfter; do
  check "ears and Jarvis hear the same filler words around a code word: $name" "$(grep "^export const $name = " "$here/../ears/src/ears.ts")" "$(grep "^export const $name = " "$here/../jarvis/src/code-words.ts")"
done
check "Jarvis knows ears's reason for muting itself word for word" "1" "$(grep -cF "\"$(sed -n 's/^export const stoppedListening = "\(.*\)";$/\1/p' "$here/../ears/src/ears.ts")\"" "$here/../jarvis/src/code-words.ts")"

mkdir -p "$work/micbin"
cat > "$work/micbin/docker" <<'FAKE'
#!/bin/bash
if [ "$1 $2" = "compose ps" ]; then
  echo "docker $*" >> "$MIC_LOG"
  [ -n "${FAKE_PS:-}" ] && echo "$FAKE_PS"
  exit 0
fi
if [ "$1 $2" = "compose exec" ]; then
  echo "docker $*" >> "$MIC_LOG"
  [ "${FAKE_HEALTH-200 muted}" = fails ] && exit 1
  echo "${FAKE_HEALTH-200 muted}"
  exit 0
fi
if [ "$1 $2" = "build -q" ]; then
  echo "docker $*" >> "$MIC_LOG"
  if [ "${FAKE_BUILD_FAIL:-}" = "${*: -1}" ]; then echo "pretend build failure" >&2; exit 1; fi
  echo "sha256:0123"
  exit 0
fi
if [ "$1" = run ] && [[ " $* " == *" dist/voice-enrol-run.js "* ]]; then
  echo "enrol: docker $* | EARS_MIC_LEVEL=${EARS_MIC_LEVEL-unset} EARS_MIC_CONTROL=${EARS_MIC_CONTROL-unset} EARS_MIC_BOOST=${EARS_MIC_BOOST-unset} EARS_MIC_BOOST_CONTROL=${EARS_MIC_BOOST_CONTROL-unset} EARS_VOICE_ID_THRESHOLD=${EARS_VOICE_ID_THRESHOLD-unset} EARS_TOKEN=${EARS_TOKEN-unset}${EARS_MIC_CHANNEL+ EARS_MIC_CHANNEL=$EARS_MIC_CHANNEL}${EARS_MIC_CHANNELS+ EARS_MIC_CHANNELS=$EARS_MIC_CHANNELS}${EARS_MIC_TEST_CHANNELS+ EARS_MIC_TEST_CHANNELS=$EARS_MIC_TEST_CHANNELS}" >> "$MIC_LOG"
  echo "Sentence 1 of 5. Read it at your normal speed when it says Go:" >&2
  if [ -n "${FAKE_ENROL_FAIL:-}" ]; then echo "$FAKE_ENROL_FAIL" >&2; exit 1; fi
  if [ -n "${FAKE_ENROL_INT:-}" ]; then
    trap 'exit 130' INT
    : > "$STARTED"
    for _ in $(seq 1 100); do sleep 0.05; done
    exit 0
  fi
  if [ -n "${FAKE_ENROL_SAYS+set}" ]; then [ -n "$FAKE_ENROL_SAYS" ] && printf '%s\n' "$FAKE_ENROL_SAYS"; exit 0; fi
  printf 'voiceprint follows\n%s\n' "$(cat "$VOICEPRINT")"
  exit 0
fi
if [ "$1" = ps ]; then
  echo "docker $*" >> "$MIC_LOG"
  [ -n "${FAKE_WHISPER_NETS:-}" ] && echo "$FAKE_WHISPER_NETS"
  exit 0
fi
if [ "$1" = run ] && [[ " $* " == *" dist/hear-test-run.js "* ]]; then
  echo "hear: docker $* | EARS_MIC_LEVEL=${EARS_MIC_LEVEL-unset} EARS_MIC_CONTROL=${EARS_MIC_CONTROL-unset} EARS_TOKEN=${EARS_TOKEN-unset}${EARS_MIC_CHANNEL+ EARS_MIC_CHANNEL=$EARS_MIC_CHANNEL}${EARS_MIC_CHANNELS+ EARS_MIC_CHANNELS=$EARS_MIC_CHANNELS}${EARS_MIC_TEST_CHANNELS+ EARS_MIC_TEST_CHANNELS=$EARS_MIC_TEST_CHANNELS}" >> "$MIC_LOG"
  echo "Pass 1: 9 of 10 words right (90%), 0 extra words, Whisper took a median of 0.8 s."
  exit 0
fi
if [ "$1" = run ] && [[ " $* " == *" dist/voice-check-run.js "* ]]; then
  echo "check: docker $* | EARS_MIC_LEVEL=${EARS_MIC_LEVEL-unset} EARS_VOICE_ID_THRESHOLD=${EARS_VOICE_ID_THRESHOLD-unset} EARS_VOICE_CHECK_WAIT=${EARS_VOICE_CHECK_WAIT-unset} EARS_TOKEN=${EARS_TOKEN-unset}${EARS_MIC_CHANNEL+ EARS_MIC_CHANNEL=$EARS_MIC_CHANNEL}${EARS_MIC_CHANNELS+ EARS_MIC_CHANNELS=$EARS_MIC_CHANNELS}${EARS_MIC_TEST_CHANNELS+ EARS_MIC_TEST_CHANNELS=$EARS_MIC_TEST_CHANNELS}" >> "$MIC_LOG"
  echo "Score against the voiceprint: 0.73. At the threshold of 0.5, that counts as the voiceprint's voice."
  exit "${FAKE_CHECK_EXIT:-0}"
fi
if [ "$1" = run ] && [[ " $* " == *" home-hub-ears "* ]]; then
  echo "recorder: docker $* | EARS_MIC_LEVEL=${EARS_MIC_LEVEL-unset} EARS_MIC_CONTROL=${EARS_MIC_CONTROL-unset} EARS_MIC_BOOST=${EARS_MIC_BOOST-unset} EARS_MIC_BOOST_CONTROL=${EARS_MIC_BOOST_CONTROL-unset} EARS_WAKE_END=${EARS_WAKE_END-unset} EARS_WAKE_PAUSE=${EARS_WAKE_PAUSE-unset} EARS_MIC_TEST_WAIT=${EARS_MIC_TEST_WAIT-unset} EARS_TOKEN=${EARS_TOKEN-unset}${EARS_MIC_CHANNEL+ EARS_MIC_CHANNEL=$EARS_MIC_CHANNEL}${EARS_MIC_CHANNELS+ EARS_MIC_CHANNELS=$EARS_MIC_CHANNELS}${EARS_MIC_TEST_CHANNELS+ EARS_MIC_TEST_CHANNELS=$EARS_MIC_TEST_CHANNELS}" >> "$MIC_LOG"
  echo "The room's background is 41, so speech is anything above 300." >&2
  if [ -n "${FAKE_RECORDER_FAIL:-}" ]; then echo "$FAKE_RECORDER_FAIL" >&2; exit 1; fi
  if [ -n "${FAKE_RECORDER_SILENT:-}" ] || [ -n "${EARS_MIC_TEST_CHANNELS:-}" ]; then exit 0; fi
  if [ -n "${FAKE_RECORDER_SAYS:-}" ]; then echo "$FAKE_RECORDER_SAYS"; exit 0; fi
  if [ -n "${FAKE_RECORDER_INT:-}" ]; then
    if [ "$FAKE_RECORDER_INT" = sends ]; then trap 'printf "sound follows\n"; cat "$SOUND"; exit 0' INT; else trap 'exit 130' INT; fi
    : > "$STARTED"
    for _ in $(seq 1 100); do sleep 0.05; done
    exit 0
  fi
  printf 'sound follows\n'
  if [ -n "${FAKE_RECORDER_BIG:-}" ]; then
    (printf '%320000s' '') 2> /dev/null
    code=$?
    echo "recorder ended $code" >> "$MIC_LOG"
    exit "$code"
  fi
  cat "$SOUND"
  exit 0
fi
if [ "$1" = run ] && [[ " $* " == *" home-hub-jarvis "* ]]; then
  echo "player: docker $*" >> "$MIC_LOG"
  if [ "${FAKE_PLAYER_FAIL:-}" = early ]; then echo "aplay: main:850: audio open error: Device or resource busy" >&2; exit 1; fi
  cat > "$PLAYED"
  if [ -n "${FAKE_PLAYER_INT:-}" ]; then
    [ "$FAKE_PLAYER_INT" = die ] || trap 'exit "$FAKE_PLAYER_INT"' INT
    : > "$STARTED"
    for _ in $(seq 1 100); do sleep 0.05; done
    exit 0
  fi
  if [ -n "${FAKE_PLAYER_FAIL:-}" ]; then echo "aplay: main:850: audio open error: Device or resource busy" >&2; exit 1; fi
  exit 0
fi
echo "unexpected: docker $*" >> "$MIC_LOG"
exit 9
FAKE
chmod +x "$work/micbin/docker"
export MIC_LOG="$work/mic.log" PLAYED="$work/played" SOUND="$work/sound" STARTED="$work/started"
export VOICEPRINT="$work/voiceprint"
printf '{"model":"wespeaker_en_voxceleb_CAM++","clips":5,"made":"2026-11-20T10:00:00.000Z","vector":[%s]}' "$(printf '0.044194,%.0s' $(seq 1 511))0.044194" > "$VOICEPRINT"
printf 'ab\000\001\n\377sound follows\n' > "$SOUND"
head -c 3200 /dev/zero >> "$SOUND"

mic_cards() {
  rm -rf "${snd:?}"
  mkdir -p "$snd/by-path"
  : > "$snd/controlC1"
  : > "$snd/pcmC1D0c"
  : > "$snd/pcmC1D0p"
  ln -s ../controlC1 "$snd/by-path/pci-0000:04:00.6"
  : > "$snd/controlC0"
  : > "$snd/pcmC0D3p"
  ln -s ../controlC0 "$snd/by-path/pci-0000:04:00.1"
  : > "$snd/controlC2"
  : > "$snd/pcmC2D0c"
  ln -s ../controlC2 "$snd/by-path/usb-0000:00:14.0-1"
}

mic_setup() {
  fresh
  mic_cards
  mkdir -p "$work/repo/ears" "$work/repo/jarvis"
  printf 'EARS_TOKEN=a-secret-token\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=pci-0000:04:00.6\n' > "$work/repo/ears/.env"
  printf 'ANTHROPIC_API_KEY=another-secret\nJARVIS_SOUND_CARD=pci-0000:04:00.6\n' > "$work/repo/jarvis/.env"
}

mic_test() {
  : > "$MIC_LOG"
  rm -f "$PLAYED"
  rm -rf "${work:?}/tmp"
  mkdir -p "$work/tmp"
  local line
  line=$(printf '%q ' bash host/ears.sh "$@")
  (cd "$work/repo" && SOUND_DIR="$snd" TMPDIR="$work/tmp" PATH="$work/micbin:$PATH" script -qec "$line" /dev/null < /dev/null > "$work/out" 2>&1)
  mic_status=$?
  mic_output=$(tr -d '\r' < "$work/out")
}

mic_test_ctrl_c() {
  : > "$MIC_LOG"
  rm -f "$PLAYED" "$STARTED"
  rm -rf "${work:?}/tmp"
  mkdir -p "$work/tmp"
  (cd "$work/repo" && { for _ in $(seq 1 100); do [ -e "$STARTED" ] && break; sleep 0.05; done; sleep 0.2; printf '\003'; sleep 1; } | SOUND_DIR="$snd" TMPDIR="$work/tmp" PATH="$work/micbin:$PATH" script -qec "bash host/ears.sh mic-test" /dev/null > "$work/out" 2>&1)
  mic_status=$?
  mic_output=$(tr -d '\r' < "$work/out")
}

hardened="docker run --rm --init --log-driver none --network none --cap-drop ALL --security-opt no-new-privileges"

mic_setup
output=$(cd "$work/repo" && PATH="$work/micbin:$PATH" SOUND_DIR="$snd" bash host/ears.sh mic-test < /dev/null 2>&1)
check "mic-test without a terminal is refused, before Docker" "1|" "$?|$(cat "$MIC_LOG" 2> /dev/null)"
check_has "saying it only runs from a terminal someone types in" "mic-test records the room, so it only runs from a terminal someone is typing in, not from a script or an AI tool." "$output"

mic_setup
: > "$MIC_LOG"
(cd "$work/repo" && SOUND_DIR="$snd" PATH="$work/micbin:$PATH" script -qec "bash host/ears.sh mic-test < /dev/null" /dev/null < /dev/null > "$work/out" 2>&1)
check "mic-test with its output on a terminal but its input from elsewhere is refused too, before Docker" "1|" "$?|$(cat "$MIC_LOG")"
check_has "saying why" "mic-test records the room, so it only runs from a terminal someone is typing in" "$(tr -d '\r' < "$work/out")"

mic_setup
card_group=$(stat -c %g "$snd/controlC1")
mic_test mic-test
check "mic-test in a terminal records, then plays back, and succeeds" "0" "$mic_status"
check "it builds both images, then looks whether ears is running just before it records, then runs the recorder with only the microphone and its mixer, then the player with only the speakers and the mixer" "docker build -q -t home-hub-ears ears
docker build -q -t home-hub-jarvis jarvis
docker compose ps --status running --quiet ears
recorder: $hardened --group-add $card_group --device /dev/snd/controlC1:/dev/snd/controlC1:rw --device /dev/snd/pcmC1D0c:/dev/snd/pcmC1D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT home-hub-ears node dist/mic-test-run.js | EARS_MIC_LEVEL= EARS_MIC_CONTROL= EARS_MIC_BOOST= EARS_MIC_BOOST_CONTROL= EARS_WAKE_END= EARS_WAKE_PAUSE= EARS_MIC_TEST_WAIT=0 EARS_TOKEN=unset
player: $hardened -i --user node --group-add $card_group --device /dev/snd/controlC1:/dev/snd/controlC1:rw --device /dev/snd/pcmC1D0p:/dev/snd/pcmC1D0p:rw home-hub-jarvis sh -c amixer -q -c 1 sset Master 80% unmute && exec aplay -q -t raw -f S16_LE -r 16000 -c 1 -D plughw:1,0" "$(cat "$MIC_LOG")"
check "the player gets exactly the sound after the line that says it follows, byte for byte, with no line of its own" "same" "$(cmp -s "$SOUND" "$PLAYED" && echo same || echo different)"
check "the recorder never gets a speaker, and the player never gets a microphone" "0 0" "$(grep '^recorder:' "$MIC_LOG" | grep -c 'D0p') $(grep '^player:' "$MIC_LOG" | grep -c 'D0c')"
check "neither container gets the network or keeps a log, and no token or key is passed" "0 0" "$(grep -E '^(recorder|player):' "$MIC_LOG" | grep -v -e '--network none' -e '--log-driver none' | wc -l) $(grep -c -e 'a-secret-token' -e 'another-secret' "$MIC_LOG")"
check "nothing is written to a temporary folder or the repo" "|ears/.env jarvis/.env" "$(ls -A "$work/tmp")|$(cd "$work/repo" && find . -type f ! -path './host/*' | sed 's|^\./||' | sort | tr '\n' ' ' | sed 's/ $//')"
check_has "saying it's getting the images ready" "Getting ears's and Jarvis's images ready..." "$mic_output"
check_has "passing on what the check says" "The room's background is 41, so speech is anything above 300." "$mic_output"
check "saying where it'll play it back before it records, so nothing it prints can come between the report's lines" "When it's done, it plays the recording back on sound card 1's speakers.|1" "$(grep "plays the recording back" <<< "$mic_output")|$(awk '/plays the recording back/ { at = NR } /The room.s background is/ { print (at > 0 && at < NR) ? 1 : 0 }' <<< "$mic_output")"
check_has "and that it's done" "Done. Run it again from somewhere else to compare." "$mic_output"

mic_setup
printf 'EARS_TOKEN=a-secret-token\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=usb-0000:00:14.0-1\nEARS_MIC_LEVEL=100\nEARS_MIC_CONTROL=Mic\nEARS_MIC_BOOST=2\nEARS_MIC_BOOST_CONTROL="Mic Boost"\nEARS_WAKE_END=silero\nEARS_WAKE_PAUSE=2.5\n' > "$work/repo/ears/.env"
printf 'JARVIS_SOUND_CARD=pci-0000:04:00.6\nJARVIS_VOLUME=55\n' > "$work/repo/jarvis/.env"
mic_test mic-test 07
check "a USB microphone on its own card is recorded from that card, with ears's microphone settings, how a wake recording ends and the wait passed by name, and played on the speakers' card at Jarvis's volume" "0|recorder: $hardened --group-add $(stat -c %g "$snd/controlC2") --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT home-hub-ears node dist/mic-test-run.js | EARS_MIC_LEVEL=100 EARS_MIC_CONTROL=Mic EARS_MIC_BOOST=2 EARS_MIC_BOOST_CONTROL=Mic Boost EARS_WAKE_END=silero EARS_WAKE_PAUSE=2.5 EARS_MIC_TEST_WAIT=7 EARS_TOKEN=unset|player: $hardened -i --user node --group-add $(stat -c %g "$snd/controlC1") --device /dev/snd/controlC1:/dev/snd/controlC1:rw --device /dev/snd/pcmC1D0p:/dev/snd/pcmC1D0p:rw home-hub-jarvis sh -c amixer -q -c 1 sset Master 55% unmute && exec aplay -q -t raw -f S16_LE -r 16000 -c 1 -D plughw:1,0" "$mic_status|$(grep '^recorder:' "$MIC_LOG")|$(grep '^player:' "$MIC_LOG")"

for case in "0|0% mute" "007|7% unmute" "100|100% unmute" "|80% unmute"; do
  mic_setup
  printf 'JARVIS_SOUND_CARD=pci-0000:04:00.6\nJARVIS_VOLUME=%s\n' "${case%%|*}" > "$work/repo/jarvis/.env"
  mic_test mic-test
  check "JARVIS_VOLUME '${case%%|*}' plays it back at ${case#*|}" "0|1" "$mic_status|$(grep -c "sset Master ${case#*|} &&" "$MIC_LOG")"
done

for volume in 101 -1 loud 5.5 50%; do
  mic_setup
  printf 'JARVIS_SOUND_CARD=pci-0000:04:00.6\nJARVIS_VOLUME=%s\n' "$volume" > "$work/repo/jarvis/.env"
  mic_test mic-test
  check "JARVIS_VOLUME '$volume' stops mic-test before Docker" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "saying what it must be: '$volume'" "JARVIS_VOLUME in jarvis/.env must be a whole number from 0 to 100, like 80. What it says now isn't shown, since a line with two settings stuck together can hold a key." "$mic_output"
  check "and never what the line says: '$volume'" "0" "$(grep -c -F -- "is $volume" <<< "$mic_output")"
done

for wait_for in x 61 -1 1.5 100 060 5s; do
  mic_setup
  mic_test mic-test "$wait_for"
  check "a wait of '$wait_for' stops mic-test before Docker" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "saying what it must be: '$wait_for'" "The wait is $wait_for, but it must be a whole number of seconds from 0 to 60, like 10 to give you time to move away from the server." "$mic_output"
done

for wait_for in 0 60 10; do
  mic_setup
  mic_test mic-test "$wait_for"
  check "a wait of $wait_for is passed on" "0|1" "$mic_status|$(grep -c "EARS_MIC_TEST_WAIT=$wait_for EARS_TOKEN" "$MIC_LOG")"
done

for case in "ears|EARS_SOUND_CARD=|No EARS_SOUND_CARD in ears/.env. Set it to the microphone's card from ls /dev/snd/by-path, like pci-0000:04:00.6." "ears|EARS_SOUND_CARD=pci-0000:04:00.1|Sound card 0 (pci-0000:04:00.1) has no microphone at /dev/snd/pcmC0D0c." "jarvis|JARVIS_SOUND_CARD=|No JARVIS_SOUND_CARD in jarvis/.env. Set it to the speakers' name from ls /dev/snd/by-path, like pci-0000:04:00.6." "jarvis|JARVIS_SOUND_CARD=usb-0000:00:14.0-1|Sound card 2 (usb-0000:00:14.0-1) has no speakers at /dev/snd/pcmC2D0p." "jarvis|JARVIS_SOUND_CARD=nowhere|JARVIS_SOUND_CARD in jarvis/.env isn't a name in /dev/snd/by-path. ls /dev/snd/by-path lists them. What it says now isn't shown, since a line with two settings stuck together can hold a key."; do
  IFS='|' read -r which line said <<< "$case"
  mic_setup
  if [ "$which" = ears ]; then printf 'EARS_TOKEN=x\n%s\n' "$line" > "$work/repo/ears/.env"; else printf '%s\n' "$line" > "$work/repo/jarvis/.env"; fi
  mic_test mic-test
  check "a card that can't be used stops mic-test before Docker: $line" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "saying why: $line" "$said" "$mic_output"
done

mic_setup
rm "$work/repo/jarvis/.env"
mic_test mic-test
check "with no jarvis/.env there are no speakers named, so mic-test stops before Docker" "1|" "$mic_status|$(cat "$MIC_LOG")"
check_has "saying which setting it needs" "No JARVIS_SOUND_CARD in jarvis/.env." "$mic_output"

for state in idle recording working failed; do
  mic_setup
  mkdir -p "$work/repo/ears/switch"
  echo "unmuted 1763690000000000000" > "$work/repo/ears/switch/mute"
  FAKE_PS=abc123 FAKE_HEALTH="200 $state" mic_test mic-test
  check "with ears running and $state, mic-test asks ears after building and stops, without touching the switch" "1|docker compose ps --status running --quiet ears|docker compose exec -T ears node dist/ask.js health|unmuted 1763690000000000000" "$mic_status|$(sed -n 3p "$MIC_LOG")|$(sed -n 4p "$MIC_LOG")|$(cat "$work/repo/ears/switch/mute")"
  check_has "saying what ears said and to mute it first" "Ears is running and $state, not muted, so it may be using the microphone. Mute it with bash host/ears.sh mute, wait a second, run this again, then unmute it." "$mic_output"
done

for health in fails "" "404 {}" "401 muted" "200 (no state)"; do
  mic_setup
  FAKE_PS=abc123 FAKE_HEALTH="$health" mic_test mic-test
  check "with ears running and no clear answer ('$health'), mic-test stops, saying only that" "1|0|0" "$mic_status|$(grep -c '^recorder' "$MIC_LOG")|$(grep -c 'not muted' <<< "$mic_output")"
  check_has "saying ears didn't say" "Ears is running but didn't say whether it's muted, so it may be using the microphone. If it has only just started, wait a few seconds and run this again; otherwise stop it with bash host/ears.sh stop, run this again, then start it." "$mic_output"
done

mic_setup
mkdir -p "$work/repo/ears/switch"
echo "unmuted 1763690000000000000" > "$work/repo/ears/switch/mute"
FAKE_PS=abc123 FAKE_HEALTH="200 muted" mic_test mic-test
check "with ears running and muted, mic-test runs whatever the switch file says, as after a restart that left it saying unmuted" "0|1" "$mic_status|$(grep -c '^recorder' "$MIC_LOG")"

mic_setup
FAKE_HEALTH="200 idle" mic_test mic-test
check "with ears not running, mic-test doesn't ask it anything" "0|0" "$mic_status|$(grep -c 'compose exec' "$MIC_LOG")"

for image in ears jarvis; do
  mic_setup
  FAKE_BUILD_FAIL=$image mic_test mic-test
  check "an image that won't build ($image) stops mic-test before anything runs" "1|0" "$mic_status|$(grep -c -e '^recorder' -e '^player' "$MIC_LOG")"
done

mic_setup
FAKE_RECORDER_FAIL="The microphone is busy: something else has it open." mic_test mic-test
check "a recorder that fails makes mic-test fail with its code, and nothing is played" "1|0" "$mic_status|$(grep -c '^player:' "$MIC_LOG")"
check_has "with what the recorder said" "The microphone is busy: something else has it open." "$mic_output"
check "and nothing about it sending no sound or playing it back" "0" "$(grep -c -e 'ended without sending' -e "couldn't be played back" <<< "$mic_output")"
check "and no done line" "0" "$(grep -c 'Done.' <<< "$mic_output")"

mic_setup
FAKE_RECORDER_SILENT=1 mic_test mic-test
check "a recorder that ends well but sends nothing fails mic-test, and nothing is played" "1|0" "$mic_status|$(grep -c '^player:' "$MIC_LOG")"
check_has "saying so" "The check ended without sending any sound, so nothing was played." "$mic_output"

mic_setup
FAKE_RECORDER_SAYS="something else" mic_test mic-test
check "a recorder that sends anything but the sound line fails mic-test, and nothing is played" "1|0" "$mic_status|$(grep -c '^player:' "$MIC_LOG")"
check_has "saying so" "The check sent something other than sound, so nothing was played." "$mic_output"
check "and nothing about playing it back" "0" "$(grep -c "couldn't be played back" <<< "$mic_output")"

mic_setup
FAKE_PLAYER_FAIL=1 mic_test mic-test
check "a player that fails makes mic-test fail" "1" "$mic_status"
check_has "with what aplay said" "aplay: main:850: audio open error: Device or resource busy" "$mic_output"
check_has "and what to do" "The recording worked, but it couldn't be played back. If aplay says the device is busy, something else is playing, like Jarvis speaking: wait for it to finish and run this again." "$mic_output"
check "and no done line" "0" "$(grep -c 'Done.' <<< "$mic_output")"

mic_setup
FAKE_RECORDER_BIG=1 FAKE_PLAYER_FAIL=early mic_test mic-test
check "a player that fails before taking any sound fails mic-test with its own code, though the recorder then fails on the closed pipe" "1|failed" "$mic_status|$(grep '^recorder ended' "$MIC_LOG" | grep -qv 'ended 0$' && echo failed)"
check_has "and still says what to do" "The recording worked, but it couldn't be played back. If aplay says the device is busy, something else is playing, like Jarvis speaking: wait for it to finish and run this again." "$mic_output"

for code in 0 1 die; do
  mic_setup
  FAKE_PLAYER_INT=$code mic_test_ctrl_c
  check "Ctrl+C while it plays back ends mic-test as Ctrl+C does, with nothing about a busy device and no done line, whatever the player then does ($code)" "130|same|0|0" "$mic_status|$(cmp -s "$SOUND" "$PLAYED" && echo same || echo different)|$(grep -c "couldn't be played back" <<< "$mic_output")|$(grep -c 'Done.' <<< "$mic_output")"
done

mic_setup
FAKE_RECORDER_INT=1 mic_test_ctrl_c
check "Ctrl+C while it records ends mic-test as Ctrl+C does, playing nothing and saying nothing about sound that didn't come" "130|1|0|0" "$mic_status|$(grep -c '^recorder:' "$MIC_LOG")|$(grep -c '^player:' "$MIC_LOG")|$(grep -c -e 'ended without sending' -e "couldn't be played back" <<< "$mic_output")"

mic_setup
FAKE_RECORDER_INT=sends mic_test_ctrl_c
check "Ctrl+C before the sound comes plays nothing, even if the sound still comes after it" "130|0" "$mic_status|$(grep -c '^player:' "$MIC_LOG")"

mic_setup
: > "$MIC_LOG"
rm -f "$STARTED"
(cd "$work/repo" && SOUND_DIR="$snd" TMPDIR="$work/tmp" PATH="$work/micbin:$PATH" FAKE_PLAYER_INT=0 script -qec "bash -c 'bash host/ears.sh mic-test; echo after it'" /dev/null < <(for _ in $(seq 1 100); do [ -e "$STARTED" ] && break; sleep 0.05; done; sleep 0.2; printf '\003'; sleep 1) > "$work/out" 2>&1)
check "and a script that ran it is stopped by the same Ctrl+C while it plays back, as by any other command's" "1|0" "$(grep -c '^player:' "$MIC_LOG")|$(grep -c 'after it' "$work/out")"

for args in "mic-test 5 6" "mute 5" "start 5" "whisper-model x" "wake-report 5 6" "voice-enrol a b" "voice-check 5 6" "voice-forget" "voice-list x" "voice-forget a b" "wake-save 5"; do
  mic_setup
  read -r -a words <<< "$args"
  mic_test "${words[@]}"
  check "too many arguments are refused before anything runs: '$args'" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "with the usage: '$args'" "Usage: bash host/ears.sh mute|unmute|start|stop|talk|whisper-model|voice-list|wake-save, bash host/ears.sh voice-enrol [name], bash host/ears.sh voice-forget <name>, bash host/ears.sh mic-test [channels] [seconds to wait], bash host/ears.sh hear-test, bash host/ears.sh voice-check [seconds to wait], or bash host/ears.sh wake-report [hours]" "$mic_output"
done

voice_dir="$work/repo/ears/voice"
saved="$voice_dir/voiceprint.json"

mic_setup
output=$(cd "$work/repo" && PATH="$work/micbin:$PATH" SOUND_DIR="$snd" bash host/ears.sh voice-enrol < /dev/null 2>&1)
check "voice-enrol without a terminal is refused, before Docker, and writes nothing" "1||no folder" "$?|$(cat "$MIC_LOG" 2> /dev/null)|$([ -e "$voice_dir" ] && echo folder || echo "no folder")"
check_has "saying it only runs from a terminal someone types in" "voice-enrol records the room, so it only runs from a terminal someone is typing in, not from a script or an AI tool." "$output"
output=$(cd "$work/repo" && PATH="$work/micbin:$PATH" SOUND_DIR="$snd" bash host/ears.sh voice-check < /dev/null 2>&1)
check "voice-check without a terminal is refused too" "1|" "$?|$(cat "$MIC_LOG" 2> /dev/null)"
check_has "saying why" "voice-check records the room, so it only runs from a terminal someone is typing in" "$output"

mic_setup
printf 'EARS_TOKEN=a-secret-token\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=usb-0000:00:14.0-1\nEARS_MIC_LEVEL=100\nEARS_MIC_CONTROL=Mic\nEARS_MIC_BOOST=2\nEARS_MIC_BOOST_CONTROL="Mic Boost"\nEARS_VOICE_ID_THRESHOLD=0.45\n' > "$work/repo/ears/.env"
mic_test voice-enrol
check "voice-enrol builds ears's image, checks ears isn't listening, then records in a throwaway container with only the microphone and its mixer, no network and no log, and ears's microphone settings and threshold passed by name" "0|docker build -q -t home-hub-ears ears
docker compose ps --status running --quiet ears
enrol: $hardened --group-add $(stat -c %g "$snd/controlC2") --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_VOICE_ID_THRESHOLD home-hub-ears node dist/voice-enrol-run.js | EARS_MIC_LEVEL=100 EARS_MIC_CONTROL=Mic EARS_MIC_BOOST=2 EARS_MIC_BOOST_CONTROL=Mic Boost EARS_VOICE_ID_THRESHOLD=0.45 EARS_TOKEN=unset" "$mic_status|$(cat "$MIC_LOG")"
check "it saves exactly the voiceprint the enrolment sent, as one line" "same" "$(cmp -s <(cat "$VOICEPRINT"; echo) "$saved" && echo same || echo different)"
check "in a folder and a file only their owner can open" "700 600" "$(stat -c %a "$voice_dir") $(stat -c %a "$saved")"
check "with nothing else left in the folder" "voiceprint.json" "$(ls -A "$voice_dir")"
check "the enrolment gets no folder from the server and no token" "0|0" "$(grep '^enrol:' "$MIC_LOG" | grep -c -e '--mount' -e ' -v ' -e 'source=')|$(grep -c 'a-secret-token' "$MIC_LOG")"
check_has "passing on what the enrolment says" "Sentence 1 of 5. Read it at your normal speed when it says Go:" "$mic_output"
check_has "and saying where it saved it, and that it's private" "Saved your voiceprint in ears/voice/voiceprint.json. Only you can read it, and git ignores it." "$mic_output"
check_has "and how to try it" "Try it with bash host/ears.sh voice-check." "$mic_output"
check "and never prints the voiceprint" "0" "$(grep -c '0.044194' <<< "$mic_output")"

mic_test voice-enrol visitor-1
check "voice-enrol with a name saves that person's voiceprint beside the owner's" "0|visitor-1.json voiceprint.json" "$mic_status|$(ls "$voice_dir" | tr '\n' ' ' | sed 's/ $//')"
check_has "saying whose it is" "Saved visitor-1's voiceprint in ears/voice/visitor-1.json. Only you can read it, and git ignores it." "$mic_output"
check_has "and that it's biometric data about them, kept only while they agree, and how to delete it" "A voiceprint is biometric data about visitor-1: keep it only while they know and agree, and delete it with bash host/ears.sh voice-forget visitor-1." "$mic_output"
check "written only for its owner" "600" "$(stat -c %a "$voice_dir/visitor-1.json")"
for bad in "Visitor" "a_b" "../x" "$(printf 'x%.0s' {1..21})"; do
  mic_test voice-enrol "$bad"
  check "voice-enrol refuses a name that isn't plain, before anything records: $bad" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "saying what a name may be: $bad" "A voiceprint's name must be 1 to 20 of a to z, 0 to 9 and -, like sam or guest-1." "$mic_output"
done
output=$(cd "$work/repo" && bash host/ears.sh voice-list 2>&1)
check_has "voice-list names each voiceprint, when it was made and from how many clips, marking the owner" "voiceprint: made " "$output"
check_has "with the owner marked" ", the owner (EARS_VOICE_OWNER)" "$output"
check_has "and the others" "visitor-1: made " "$output"
check "and never prints the numbers" "0" "$(grep -c '0\.0' <<< "$output")"
output=$(cd "$work/repo" && bash host/ears.sh voice-forget visitor-1 < /dev/null 2>&1)
check "voice-forget without a terminal deletes nothing" "1|yes" "$?|$([ -f "$voice_dir/visitor-1.json" ] && echo yes)"
check_has "saying it needs someone to answer" "voice-forget deletes a voiceprint, so it only runs from a terminal someone is typing in, to answer its question." "$output"
mic_test voice-forget visitor-1
check "voice-forget with no yes keeps it" "0|yes" "$mic_status|$([ -f "$voice_dir/visitor-1.json" ] && echo yes)"
check_has "asking first and saying it was kept" "Kept visitor-1's voiceprint." "$mic_output"
(cd "$work/repo" && printf 'y\n' | script -qec "bash host/ears.sh voice-forget visitor-1" /dev/null > "$work/out" 2>&1)
check "voice-forget with y deletes that file only" "voiceprint.json" "$(ls "$voice_dir")"
check_has "after asking, saying it can't be undone" "Delete visitor-1's voiceprint, ears/voice/visitor-1.json? It can't be undone. [y/N]" "$(tr -d '\r' < "$work/out")"
mic_test voice-forget visitor-1
check_has "a voiceprint that isn't there can't be forgotten" "There's no voiceprint called visitor-1. bash host/ears.sh voice-list shows them." "$mic_output"
for bad in "../voiceprint" "*" "Voiceprint" ".voiceprint"; do
  mic_test voice-forget "$bad"
  check "voice-forget refuses anything that isn't a plain name, deleting nothing: $bad" "1|voiceprint.json" "$mic_status|$(ls "$voice_dir")"
  check_has "saying what a name may be: $bad" "A voiceprint's name must be 1 to 20 of a to z, 0 to 9 and -, like sam or guest-1." "$mic_output"
done
printf 'EARS_VOICE_OWNER=main\n' >> "$work/repo/ears/.env"
mic_test voice-check
check_has "with EARS_VOICE_OWNER naming a voiceprint that isn't there, voice-check says so" "There's no voiceprint for the owner, main, yet: make one with bash host/ears.sh voice-enrol" "$mic_output"
output=$(cd "$work/repo" && bash host/ears.sh voice-list 2>&1)
check_has "and so does voice-list" "There's no voiceprint for the owner, main, so voice ID won't start until there is: bash host/ears.sh voice-enrol" "$output"
mic_test voice-enrol
check "and voice-enrol with no name makes the owner's" "0|main.json voiceprint.json" "$mic_status|$(ls "$voice_dir" | tr '\n' ' ' | sed 's/ $//')"
check_has "calling it yours" "Saved your voiceprint in ears/voice/main.json." "$mic_output"
rm "$voice_dir/main.json"
sed -i '/^EARS_VOICE_OWNER=/d' "$work/repo/ears/.env"

mic_test voice-enrol
check_has "a second enrolment replaces the first, saying so" "Saved your new voiceprint in ears/voice/voiceprint.json, in place of the old one." "$mic_output"
check "still with nothing else in the folder" "0|voiceprint.json" "$mic_status|$(ls -A "$voice_dir")"

for case in "FAKE_ENROL_FAIL=Clip 3 sounds like a different voice|1|Clip 3 sounds like a different voice" "FAKE_ENROL_SAYS=|1|The enrolment ended without sending a voiceprint, so nothing was saved." "FAKE_ENROL_SAYS=something else|1|The enrolment sent something other than a voiceprint, so nothing was saved." "FAKE_ENROL_SAYS=voiceprint follows|1|The voiceprint didn't come through whole, so nothing was saved." "FAKE_ENROL_SAYS=voiceprint follows
{\"model\":\"other\",\"clips\":5,\"made\":\"2026-11-20T10:00:00.000Z\",\"vector\":[0.1]}|1|The voiceprint didn't come through whole, so nothing was saved." "FAKE_ENROL_SAYS=voiceprint follows
$(cat "$VOICEPRINT")
more|1|The voiceprint didn't come through whole, so nothing was saved." "FAKE_ENROL_SAYS=voiceprint follows
$(cat "$VOICEPRINT")
|1|The voiceprint didn't come through whole, so nothing was saved." "FAKE_ENROL_SAYS=voiceprint follows
{\"model\":\"wespeaker_en_voxceleb_CAM++\",\"clips\":5,\"made\":\"2026-11-20T10:00:00.000Z\",\"vector\":[\$(reboot)]}|1|The voiceprint didn't come through whole, so nothing was saved."; do
  IFS='|' read -r -d '' fake code said <<< "$case" || true
  said=${said%$'\n'}
  mic_setup
  mkdir -p "$voice_dir"
  echo "old voiceprint" > "$saved"
  (export "${fake%%=*}=${fake#*=}"; mic_test voice-enrol; printf '%s\n%s\n' "$mic_status" "$mic_output" > "$work/enrol-result")
  mic_status=$(head -n 1 "$work/enrol-result")
  mic_output=$(tail -n +2 "$work/enrol-result")
  check "an enrolment that fails or sends anything but one whole voiceprint saves nothing and keeps the old one: ${fake:0:60}" "$code|old voiceprint|voiceprint.json" "$mic_status|$(cat "$saved")|$(ls -A "$voice_dir")"
  check_has "saying why: ${fake:0:60}" "$said" "$mic_output"
  check "and no saved line: ${fake:0:60}" "0" "$(grep -c '^Saved your' <<< "$mic_output")"
done

mic_setup
FAKE_ENROL_FAIL="The voice model couldn't run: it broke." mic_test voice-enrol
check "an enrolment that fails ends with its own code and words, saying nothing about a missing voiceprint" "1|1|0" "$mic_status|$(grep -c "The voice model couldn't run: it broke." <<< "$mic_output")|$(grep -c 'ended without sending' <<< "$mic_output")"

mic_setup
: > "$MIC_LOG"
rm -f "$STARTED"
(cd "$work/repo" && { for _ in $(seq 1 100); do [ -e "$STARTED" ] && break; sleep 0.05; done; sleep 0.2; printf '\003'; sleep 1; } | SOUND_DIR="$snd" TMPDIR="$work/tmp" PATH="$work/micbin:$PATH" FAKE_ENROL_INT=1 script -qec "bash host/ears.sh voice-enrol" /dev/null > "$work/out" 2>&1)
check "Ctrl+C during the enrolment ends it as Ctrl+C does, saving nothing and saying nothing about it" "130|no voiceprint|0" "$?|$([ -e "$saved" ] && echo voiceprint || echo "no voiceprint")|$(grep -c -e 'nothing was saved' -e 'Saved your' "$work/out")"

mic_setup
: > "$MIC_LOG"
rm -f "$STARTED"
(cd "$work/repo" && SOUND_DIR="$snd" TMPDIR="$work/tmp" PATH="$work/micbin:$PATH" FAKE_ENROL_INT=1 script -qec "bash -c 'bash host/ears.sh voice-enrol; echo after it'" /dev/null < <(for _ in $(seq 1 100); do [ -e "$STARTED" ] && break; sleep 0.05; done; sleep 0.2; printf '\003'; sleep 1) > "$work/out" 2>&1)
check "and a script that ran it is stopped by the same Ctrl+C, as by any other command's" "0" "$(grep -c 'after it' "$work/out")"

for state in idle recording; do
  mic_setup
  FAKE_PS=abc123 FAKE_HEALTH="200 $state" mic_test voice-enrol
  check "with ears running and $state, voice-enrol stops before recording" "1|0" "$mic_status|$(grep -c '^enrol' "$MIC_LOG")"
  check_has "saying to mute it first" "Ears is running and $state, not muted, so it may be using the microphone. Mute it with bash host/ears.sh mute" "$mic_output"
done

mic_setup
FAKE_BUILD_FAIL=ears mic_test voice-enrol
check "an image that won't build stops voice-enrol before anything runs" "1|0" "$mic_status|$(grep -c '^enrol' "$MIC_LOG")"

mic_setup
printf 'EARS_TOKEN=x\nEARS_SOUND_CARD=pci-0000:04:00.1\n' > "$work/repo/ears/.env"
mic_test voice-enrol
check "a card with no microphone stops voice-enrol before Docker" "1|" "$mic_status|$(cat "$MIC_LOG")"

mic_setup
mic_test voice-check
check "voice-check with no voiceprint stops before Docker, saying how to make one" "1||There's no voiceprint yet: make one with bash host/ears.sh voice-enrol" "$mic_status|$(cat "$MIC_LOG")|$mic_output"

mic_setup
printf 'EARS_TOKEN=a-secret-token\nEARS_SOUND_CARD=pci-0000:04:00.6\nEARS_MIC_LEVEL=70\nEARS_VOICE_ID_THRESHOLD=0.55\n' > "$work/repo/ears/.env"
mkdir -p "$voice_dir"
cp "$VOICEPRINT" "$saved"
chmod 700 "$voice_dir"
chmod 600 "$saved"
mic_test voice-check 08
check "voice-check runs as you, so it can read your voiceprint, with only the microphone, its mixer and the voiceprint's folder read-only, the threshold and the wait passed by name" "0|check: $hardened --user $(id -u):$(id -g) --group-add $card_group --device /dev/snd/controlC1:/dev/snd/controlC1:rw --device /dev/snd/pcmC1D0c:/dev/snd/pcmC1D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_VOICE_ID_THRESHOLD -e EARS_VOICE_CHECK_WAIT -e EARS_VOICE_OWNER --mount type=bind,source=$work/repo/ears/voice,target=/voice,readonly home-hub-ears node dist/voice-check-run.js | EARS_MIC_LEVEL=70 EARS_VOICE_ID_THRESHOLD=0.55 EARS_VOICE_CHECK_WAIT=8 EARS_TOKEN=unset" "$mic_status|$(grep '^check:' "$MIC_LOG")"
check_has "and passes on the score" "Score against the voiceprint: 0.73." "$mic_output"
check "and leaves the voiceprint as it was" "same|600" "$(cmp -s "$VOICEPRINT" "$saved" && echo same || echo different)|$(stat -c %a "$saved")"

mic_setup
mkdir -p "$voice_dir"
cp "$VOICEPRINT" "$saved"
FAKE_CHECK_EXIT=1 mic_test voice-check
check "a check that fails fails voice-check with its code" "1" "$mic_status"

for wait_for in x 61 1.5; do
  mic_setup
  mic_test voice-check "$wait_for"
  check "a wait of '$wait_for' stops voice-check before Docker" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "saying what it must be: '$wait_for'" "The wait is $wait_for, but it must be a whole number of seconds from 0 to 60" "$mic_output"
done

dockerfile="$here/../ears/Dockerfile"
check "ears's image is built and run on Node 26's slim Debian image, which onnxruntime's ready-made files need" "2" "$(grep -c '^FROM node:26-trixie-slim@sha256:[0-9a-f]\{64\}\( \|$\)' "$dockerfile")"
check "it builds with npm ci, after copying in the .npmrc that keeps it from fetching onnxruntime's CUDA files, and keeps only this machine's onnxruntime files" "1|after|1|1" "$(grep -c '^RUN npm ci && npx tsc --version || (npm ci && npx tsc --version)$' "$dockerfile")|$(awk '/^COPY .*\.npmrc/ { copied = NR } /^RUN npm ci / { print (copied > 0 && copied < NR) ? "after" : "before" }' "$dockerfile")|$(grep -c 'npm prune --omit=dev' "$dockerfile")|$(grep -c 'rm -rf win32 darwin && find linux -mindepth 1 -maxdepth 1 ! -name \"\$(node -p process.arch)\" -exec rm -rf {} +' "$dockerfile")"
check "the speech detector's model is downloaded and checked while the image builds, and copied in beside the code" "1|1" "$(grep -c 'node dist/fetch-model-run.js /app/models/silero_vad.onnx' "$dockerfile")|$(grep -c '^COPY --from=build /app/models ./models$' "$dockerfile")"
check "and so is the voice model, by name, into the same folder" "1" "$(grep -c 'node dist/fetch-model-run.js /app/models/voice-id.onnx voice' "$dockerfile")"
check "with onnxruntime's telemetry to Microsoft switched off in the image it runs from" "ENV ORT_DISABLE_TELEMETRY=1|2" "$(grep 'TELEMETRY' "$dockerfile")|$(awk '/^FROM/ { stage++ } /ORT_DISABLE_TELEMETRY/ { print stage }' "$dockerfile")"

mic_setup
output=$(cd "$work/repo" && PATH="$work/micbin:$PATH" SOUND_DIR="$snd" bash host/ears.sh hear-test < /dev/null 2>&1)
check "hear-test without a terminal is refused, before Docker" "1|" "$?|$(cat "$MIC_LOG" 2> /dev/null)"
check_has "saying it only runs from a terminal someone types in" "hear-test records the room, so it only runs from a terminal someone is typing in, not from a script or an AI tool." "$output"

mic_setup
FAKE_WHISPER_NETS= mic_test hear-test
check "hear-test with Whisper not running and healthy stops before building or recording, after asking Docker only for Whisper's networks" "1|docker ps --filter name=^whisper$ --filter health=healthy --format {{.Networks}}" "$mic_status|$(cat "$MIC_LOG")"
check_has "saying how to start it" "Whisper isn't running and healthy, so nothing would hear the recordings. Start ears with bash host/ears.sh start, mute it with bash host/ears.sh mute, then run this again." "$mic_output"

mic_setup
card_group=$(stat -c %g "$snd/controlC1")
FAKE_WHISPER_NETS="docker_ears" mic_test hear-test
check "hear-test in a terminal builds ears's image, checks ears is muted, then runs on Whisper's network only, with only the microphone and its mixer, no log, no token, and the built-in sentences" "0|docker ps --filter name=^whisper$ --filter health=healthy --format {{.Networks}}
docker build -q -t home-hub-ears ears
docker compose ps --status running --quiet ears
hear: docker run --rm --init --log-driver none --network docker_ears --cap-drop ALL --security-opt no-new-privileges -it --group-add $card_group --device /dev/snd/controlC1:/dev/snd/controlC1:rw --device /dev/snd/pcmC1D0c:/dev/snd/pcmC1D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL home-hub-ears node dist/hear-test-run.js | EARS_MIC_LEVEL= EARS_MIC_CONTROL= EARS_TOKEN=unset" "$mic_status|$(cat "$MIC_LOG")"
check_has "saying it uses the built-in sentences" "Using the built-in sentences. Put your own in ears/hear-test.txt, one on each line, to test your words." "$mic_output"
check_has "and passing on what the test says" "Pass 1: 9 of 10 words right (90%)" "$mic_output"

mic_setup
printf 'Trains from Example Road.\n' > "$work/repo/ears/hear-test.txt"
FAKE_WHISPER_NETS="docker_default,docker_ears" mic_test hear-test
check "with ears/hear-test.txt, only that file is lent, read-only, and the ears network is picked from Whisper's networks" "0|1|1" "$mic_status|$(grep -c -- "--network docker_ears .*--mount type=bind,source=$work/repo/ears/hear-test.txt,target=/sentences/hear-test.txt,readonly home-hub-ears" "$MIC_LOG")|$(grep -c 'Using your sentences in ears/hear-test.txt.' <<< "$mic_output")"

mic_setup
FAKE_WHISPER_NETS="docker_ears" FAKE_PS="0123abcd" FAKE_HEALTH="200 idle" mic_test hear-test
check "with ears unmuted, hear-test stops before recording" "1|0" "$mic_status|$(grep -c '^hear:' "$MIC_LOG")"

asound="$work/asound"
usb_array() {
  rm -rf "${asound:?}"
  mkdir -p "$asound/card2" "$asound/card1"
  printf '%s\n' "Example Array at usb-0000:00:14.0-1, full speed : USB Audio" "" "Playback:" "  Status: Stop" "  Interface 1" "    Altset 1" "    Format: S16_LE" "    Channels: 2" "    Rates: 16000" "" "Capture:" "  Status: Stop" "  Interface 2" "    Altset 1" "    Format: S16_LE" "    Channels: ${1:-6}" "    Endpoint: 0x81 (1 IN) (ASYNC)" "    Rates: 16000" > "$asound/card2/stream0"
}
usb_env() {
  printf 'EARS_TOKEN=a-secret-token\nEARS_MICROPHONE=card\nEARS_SOUND_CARD=usb-0000:00:14.0-1\nEARS_MIC_LEVEL=keep\nEARS_MIC_BOOST=keep\n%s\n' "$1" > "$work/repo/ears/.env"
}
usb_group() {
  stat -c %g "$snd/controlC2"
}
export ASOUND_DIR="$asound"

mic_setup
usb_array
usb_env "EARS_MIC_CHANNEL=1"
mic_test mic-test
check "with EARS_MIC_CHANNEL, mic-test reads the card's channel count and passes the channel and the count by name, with the same devices and nothing else new" "0|recorder: $hardened --group-add $(usb_group) --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT -e EARS_MIC_CHANNEL -e EARS_MIC_CHANNELS home-hub-ears node dist/mic-test-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_MIC_BOOST=keep EARS_MIC_BOOST_CONTROL= EARS_WAKE_END= EARS_WAKE_PAUSE= EARS_MIC_TEST_WAIT=0 EARS_TOKEN=unset EARS_MIC_CHANNEL=1 EARS_MIC_CHANNELS=6|1" "$mic_status|$(grep '^recorder:' "$MIC_LOG")|$(grep -c '^player:' "$MIC_LOG")"

for line in "" "EARS_MIC_CHANNEL=" "EARS_MIC_CHANNEL=all"; do
  mic_setup
  rm -rf "${asound:?}"
  usb_env "$line"
  mic_test mic-test
  check "with no channel named ('$line'), mic-test's recorder is run exactly as before, with no channel passed and the card's channels never read" "0|recorder: $hardened --group-add $(usb_group) --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT home-hub-ears node dist/mic-test-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_MIC_BOOST=keep EARS_MIC_BOOST_CONTROL= EARS_WAKE_END= EARS_WAKE_PAUSE= EARS_MIC_TEST_WAIT=0 EARS_TOKEN=unset" "$mic_status|$(grep '^recorder:' "$MIC_LOG")"
done

for case in "one|EARS_MIC_CHANNEL is one in ears/.env, but it must be all, or one channel's number counting from 0, like 1." "-1|EARS_MIC_CHANNEL is -1 in ears/.env, but it must be all, or one channel's number counting from 0, like 1." "01|EARS_MIC_CHANNEL is 01 in ears/.env, but it must be all, or one channel's number counting from 0, like 1." "6|EARS_MIC_CHANNEL is 6 in ears/.env, but sound card 2's microphone has 6 channels, numbered from 0 to 5. bash host/ears.sh mic-test channels shows each one." "12|EARS_MIC_CHANNEL is 12 in ears/.env, but sound card 2's microphone has 6 channels, numbered from 0 to 5. bash host/ears.sh mic-test channels shows each one."; do
  for command in mic-test voice-enrol voice-check hear-test; do
    mic_setup
    usb_array
    usb_env "EARS_MIC_CHANNEL=${case%%|*}"
    mkdir -p "$work/repo/ears/voice"
    cp "$VOICEPRINT" "$work/repo/ears/voice/voiceprint.json"
    FAKE_WHISPER_NETS="docker_ears" mic_test "$command"
    check "a channel that can't be taken stops $command before Docker: '${case%%|*}'" "1|" "$mic_status|$(cat "$MIC_LOG")"
    check_has "saying why ($command): '${case%%|*}'" "${case#*|}" "$mic_output"
  done
done

mic_setup
usb_array
usb_env "EARS_MIC_CHANNEL=5"
mic_test mic-test
check "the last channel the card has is taken" "0|1" "$mic_status|$(grep -c 'EARS_MIC_CHANNEL=5 EARS_MIC_CHANNELS=6$' "$MIC_LOG")"

mic_setup
usb_array
printf '%s\n' "    Altset 2" "    Format: S16_LE" "    Channels: 2" >> "$asound/card2/stream0"
usb_env "EARS_MIC_CHANNEL=0"
mic_test mic-test
check "a card with more than one capture setting is asked for the most channels it gives" "0|1" "$mic_status|$(grep -c 'EARS_MIC_CHANNEL=0 EARS_MIC_CHANNELS=6$' "$MIC_LOG")"

for shape in missing playback-only none strange; do
  mic_setup
  usb_array
  case "$shape" in
    missing) rm "$asound/card2/stream0" ;;
    playback-only) printf '%s\n' "Example Speaker : USB Audio" "" "Playback:" "  Interface 1" "    Channels: 2" > "$asound/card2/stream0" ;;
    none) printf '%s\n' "Capture:" "  Interface 2" "    Channels: 0" > "$asound/card2/stream0" ;;
    strange) printf '%s\n' "Capture:" "  Interface 2" "    Channels: 64" > "$asound/card2/stream0" ;;
  esac
  usb_env "EARS_MIC_CHANNEL=1"
  mic_test mic-test
  check "a card that doesn't say how many channels it has ($shape) stops mic-test before Docker when a channel is named" "1|" "$mic_status|$(cat "$MIC_LOG")"
  check_has "saying why and how to go back ($shape)" "Sound card 2 doesn't say how many channels its microphone has, so one can't be picked out. A USB microphone says in /proc/asound/card2/stream0, under Capture. Take the line EARS_MIC_CHANNEL out of ears/.env to use this card as before." "$mic_output"
  usb_env ""
  mic_test mic-test channels
  check "and stops mic-test channels too ($shape)" "1|" "$mic_status|$(cat "$MIC_LOG")"
done

mic_setup
usb_array
usb_env ""
rm "$work/repo/jarvis/.env"
mic_test mic-test channels
check "mic-test channels builds only ears's image, checks ears isn't listening, then records every channel in one throwaway container with only the microphone and its mixer, the count passed by name, and no player" "0|docker build -q -t home-hub-ears ears
docker compose ps --status running --quiet ears
recorder: $hardened --group-add $(usb_group) --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT -e EARS_MIC_TEST_CHANNELS home-hub-ears node dist/mic-test-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_MIC_BOOST=keep EARS_MIC_BOOST_CONTROL= EARS_WAKE_END= EARS_WAKE_PAUSE= EARS_MIC_TEST_WAIT=0 EARS_TOKEN=unset EARS_MIC_TEST_CHANNELS=6" "$mic_status|$(cat "$MIC_LOG")"
check_has "saying what it will do" "It records all 6 of sound card 2's channels at once and gives each one's figures. Nothing is played back." "$mic_output"
check_has "passing on what the check says" "The room's background is 41, so speech is anything above 300." "$mic_output"
check_has "and that it's done" "Done. Run it again from somewhere else to compare." "$mic_output"
check "nothing is played or written" "missing|" "$([ -e "$PLAYED" ] && echo there || echo missing)|$(ls -A "$work/tmp")"

mic_setup
usb_array 2
usb_env "EARS_MIC_CHANNEL=1
EARS_WAKE_END=silero"
mic_test mic-test channels 09
check "mic-test channels takes a wait, and passes the channel ears takes now so the check can mark it" "0|1" "$mic_status|$(grep -c -- '-e EARS_MIC_TEST_WAIT -e EARS_MIC_TEST_CHANNELS -e EARS_MIC_CHANNEL -e EARS_MIC_CHANNELS home-hub-ears node dist/mic-test-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_MIC_BOOST=keep EARS_MIC_BOOST_CONTROL= EARS_WAKE_END=silero EARS_WAKE_PAUSE= EARS_MIC_TEST_WAIT=9 EARS_TOKEN=unset EARS_MIC_CHANNEL=1 EARS_MIC_CHANNELS=2 EARS_MIC_TEST_CHANNELS=2$' "$MIC_LOG")"

mic_setup
usb_array
usb_env ""
for channel in 6 one; do
  mic_setup
  usb_array
  usb_env "EARS_MIC_CHANNEL=$channel"
  mic_test mic-test channels
  check "mic-test channels still shows every channel when EARS_MIC_CHANNEL is one the card hasn't got, since that's how to find the right one: $channel" "0|1|0" "$mic_status|$(grep -c '^recorder:.*EARS_MIC_TEST_CHANNELS' "$MIC_LOG")|$(grep -c -- '-e EARS_MIC_CHANNEL ' "$MIC_LOG")"
  check_has "saying what's wrong with the setting first: $channel" "EARS_MIC_CHANNEL is $channel in ears/.env, but" "$mic_output"
done
mic_setup
usb_array
usb_env "EARS_MIC_CHANNEL=1"
mic_test mic-test channels 61
check "mic-test channels with a wait over a minute is refused before Docker" "1|" "$mic_status|$(cat "$MIC_LOG")"
check_has "saying what the wait must be" "The wait is 61, but it must be a whole number of seconds from 0 to 60" "$mic_output"
FAKE_RECORDER_FAIL="The check didn't start: no card." mic_test mic-test channels
check "a check of every channel that fails makes mic-test fail" "1|0" "$mic_status|$(grep -c 'Done\.' <<< "$mic_output")"
FAKE_PS="0123abcd" FAKE_HEALTH="200 idle" mic_test mic-test channels
check "with ears unmuted, mic-test channels stops before recording" "1|0" "$mic_status|$(grep -c '^recorder:' "$MIC_LOG")"
output=$(cd "$work/repo" && PATH="$work/micbin:$PATH" SOUND_DIR="$snd" bash host/ears.sh mic-test channels < /dev/null 2>&1)
check "mic-test channels without a terminal is refused" "1" "$?"
for words in "mic-test all 5" "mic-test 5 channels" "mic-test channels 5 6" "voice-check channels 5" "start channels 5"; do
  output=$(cd "$work/repo" && PATH="$work/micbin:$PATH" SOUND_DIR="$snd" bash host/ears.sh $words < /dev/null 2>&1)
  check "three words are only taken as mic-test channels and a wait: '$words'" "1|Usage: " "$?|${output:0:7}"
done
check_has "the usage names it" "bash host/ears.sh mic-test [channels] [seconds to wait]" "$output"

mic_setup
usb_array
usb_env "EARS_MIC_CHANNEL=1
EARS_VOICE_ID_THRESHOLD=0.45"
mic_test voice-enrol
check "voice-enrol records through the channel ears takes: the channel and the card's count are passed by name" "0|enrol: $hardened --group-add $(usb_group) --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_VOICE_ID_THRESHOLD -e EARS_MIC_CHANNEL -e EARS_MIC_CHANNELS home-hub-ears node dist/voice-enrol-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_MIC_BOOST=keep EARS_MIC_BOOST_CONTROL= EARS_VOICE_ID_THRESHOLD=0.45 EARS_TOKEN=unset EARS_MIC_CHANNEL=1 EARS_MIC_CHANNELS=6" "$mic_status|$(grep '^enrol:' "$MIC_LOG")"
check "and the voiceprint is saved as before" "same" "$(cmp -s <(cat "$VOICEPRINT"; echo) "$work/repo/ears/voice/voiceprint.json" && echo same || echo different)"
mic_test voice-check 5
check "voice-check records through the same channel" "0|1" "$mic_status|$(grep -c -- '-e EARS_VOICE_ID_THRESHOLD -e EARS_MIC_CHANNEL -e EARS_MIC_CHANNELS -e EARS_VOICE_CHECK_WAIT -e EARS_VOICE_OWNER --mount .* home-hub-ears node dist/voice-check-run.js | EARS_MIC_LEVEL=keep EARS_VOICE_ID_THRESHOLD=0.45 EARS_VOICE_CHECK_WAIT=5 EARS_TOKEN=unset EARS_MIC_CHANNEL=1 EARS_MIC_CHANNELS=6$' "$MIC_LOG")"
FAKE_WHISPER_NETS="docker_ears" mic_test hear-test
check "hear-test records through the same channel" "0|1" "$mic_status|$(grep -c -- '-e EARS_MIC_BOOST_CONTROL -e EARS_MIC_CHANNEL -e EARS_MIC_CHANNELS home-hub-ears node dist/hear-test-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_TOKEN=unset EARS_MIC_CHANNEL=1 EARS_MIC_CHANNELS=6$' "$MIC_LOG")"

mic_setup
rm -rf "${asound:?}"
usb_env "EARS_VOICE_ID_THRESHOLD=0.45"
mic_test voice-enrol
check "with no channel named, voice-enrol on a USB card is run exactly as before, and the card's channels are never read" "0|enrol: $hardened --group-add $(usb_group) --device /dev/snd/controlC2:/dev/snd/controlC2:rw --device /dev/snd/pcmC2D0c:/dev/snd/pcmC2D0c:rw -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_VOICE_ID_THRESHOLD home-hub-ears node dist/voice-enrol-run.js | EARS_MIC_LEVEL=keep EARS_MIC_CONTROL= EARS_MIC_BOOST=keep EARS_MIC_BOOST_CONTROL= EARS_VOICE_ID_THRESHOLD=0.45 EARS_TOKEN=unset" "$mic_status|$(grep '^enrol:' "$MIC_LOG")"

usb_start() {
  fresh
  mic_cards
  fake_model
  mkdir -p "$work/repo/ears"
  usb_env "$1"
}

usb_start "EARS_MIC_CHANNEL=1"
usb_array
output=$(SOUND_DIR="$snd" with_fakes start)
check "with EARS_MIC_CHANNEL, start reads the card's channel count and gives it to compose beside the card's number" "0|$asked MIC_CARD_CHANNELS=6${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml up -d --build --wait ears | MIC_CARD_NUMBER=2 AUDIO_GROUP_ID=$(usb_group) MIC_CARD_CHANNELS=6" "$?|$(cat "$DOCKER_LOG")"
check_has "saying which channel" "Starting ears with sound card 2's microphone, taking channel 1 of its 6, and Whisper..." "$output"

for line in "" "EARS_MIC_CHANNEL=all" "EARS_MIC_CHANNEL="; do
  usb_start "$line"
  rm -rf "${asound:?}"
  output=$(SOUND_DIR="$snd" with_fakes start)
  check "with no channel named ('$line'), start is exactly as before: no count is given and the card's channels are never read" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml up -d --build --wait ears | MIC_CARD_NUMBER=2 AUDIO_GROUP_ID=$(usb_group)" "$?|$(cat "$DOCKER_LOG")"
  check_has "and says what it did before ('$line')" "Starting ears with sound card 2's microphone, and Whisper..." "$output"
done

for case in "6|EARS_MIC_CHANNEL is 6 in ears/.env, but sound card 2's microphone has 6 channels, numbered from 0 to 5. bash host/ears.sh mic-test channels shows each one." "x|EARS_MIC_CHANNEL is x in ears/.env, but it must be all, or one channel's number counting from 0, like 1."; do
  usb_start "EARS_MIC_CHANNEL=${case%%|*}"
  usb_array
  output=$(SOUND_DIR="$snd" with_fakes start)
  check "a channel that can't be taken stops start before Docker: '${case%%|*}'" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying why: '${case%%|*}'" "${case#*|}" "$output"
done

usb_start "EARS_MIC_CHANNEL=1"
rm -rf "${asound:?}"
output=$(SOUND_DIR="$snd" with_fakes start)
check "a card that doesn't say its channels stops start before Docker when a channel is named" "1|" "$?|$(cat "$DOCKER_LOG")"
check_has "saying why" "Sound card 2 doesn't say how many channels its microphone has, so one can't be picked out." "$output"

fresh
fake_model
mkdir -p "$work/repo/ears"
printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_MIC_CHANNEL=1\n' > "$work/repo/ears/.env"
output=$(with_fakes start)
check "with the pretend microphone a named channel changes nothing about start" "0|$asked${nl}docker compose up -d --build --wait ears | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
unset ASOUND_DIR

night_start() {
  fresh
  fake_model
  mkdir -p "$work/repo/ears/voice"
  [ -n "${2:-}" ] || : > "$work/repo/ears/voice/voiceprint.json"
  printf 'EARS_TOKEN=x\nEARS_MICROPHONE=pretend\nEARS_WAKE=on\n%s\n' "$1" > "$work/repo/ears/.env"
}

night_start "EARS_VOICE_ID=observe
EARS_NIGHT_VOICE=23:00-07:00"
output=$(with_fakes start)
check "with the night rule set, voice ID on and a voiceprint made, start runs Docker exactly as for voice ID alone" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.voice.yaml up -d --build --wait ears openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=" "$?|$(cat "$DOCKER_LOG")"
check_has "and says the night's hours" "Starting ears, Whisper and openWakeWord at threshold 0.5, with your voiceprint, and the night rule from 23:00 to 07:00..." "$output"

for line in "" "EARS_NIGHT_VOICE=off" "EARS_NIGHT_VOICE="; do
  night_start "EARS_VOICE_ID=observe
$line"
  output=$(with_fakes start)
  check "with the night rule off ('$line'), start does and says what it did before" "0|$asked${nl}docker compose -f docker-compose.yaml -f compose/docker-compose.voice.yaml up -d --build --wait ears openwakeword | MIC_CARD_NUMBER= AUDIO_GROUP_ID=|Starting ears, Whisper and openWakeWord at threshold 0.5, with your voiceprint..." "$?|$(cat "$DOCKER_LOG")|$output"
done

for voice in "" "EARS_VOICE_ID=off" "EARS_VOICE_ID="; do
  night_start "$voice
EARS_NIGHT_VOICE=23:00-07:00"
  output=$(with_fakes start)
  check "the night rule without voice ID ('$voice') stops start before Docker" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying what it needs ('$voice')" "EARS_NIGHT_VOICE is set in ears/.env, but it's voice ID that tells whose voice it is, so it needs EARS_VOICE_ID=observe (or require) and a voiceprint too. Set that, or take the EARS_NIGHT_VOICE line out." "$output"
done

night_start "EARS_VOICE_ID=observe
EARS_NIGHT_VOICE=23:00-07:00" no-voiceprint
output=$(with_fakes start)
check "the night rule with voice ID on but no voiceprint stops start before Docker, as voice ID alone does" "1|" "$?|$(cat "$DOCKER_LOG")"
check_has "saying how to make one" "EARS_VOICE_ID is observe in ears/.env, but there's no voiceprint yet. Make one with: bash host/ears.sh voice-enrol" "$output"

for bad in on 23-7 24:00-07:00 23:60-07:00 7:00-9:00 07:00-07:00 "23:00-07:00-08:00"; do
  night_start "EARS_VOICE_ID=observe
EARS_NIGHT_VOICE=$bad"
  output=$(with_fakes start)
  check "night hours that can't be read stop start before Docker: '$bad'" "1|" "$?|$(cat "$DOCKER_LOG")"
  check_has "saying what they must be: '$bad'" "EARS_NIGHT_VOICE is $bad in ears/.env, but it must be off, or the night's hours on a 24-hour clock in London time, from-to, like 23:00-07:00." "$output"
done

cat > "$work/night-log.txt" << 'LOG'
Ears is ready and muted, with the pretend microphone. Unmute it with bash host/ears.sh unmute.
The night rule is on: from 23:00 to 07:00, London time, a recording after the wake word only goes on if its voice counts as the owner's at the threshold of 0.45. One in another voice, or with too little speech to judge, or that can't be checked, is ignored: it isn't turned into text and nothing of it reaches Jarvis. Follow-ups, the talk button and /talk aren't checked by it, and guests being on lets every voice through.
Recording started by the wake word.
Voice: Best score of 1 voiceprint: 0.71. At the threshold of 0.45, that counts as the owner's voiceprint.
Night rule: the owner's voice (score 0.71), so it goes on.
Turned into text in 0.5 seconds.
Recording started by the wake word.
Voice: Best score of 1 voiceprint: 0.63. At the threshold of 0.45, that counts as the owner's voiceprint.
Night rule: the owner's voice (score 0.63), so it goes on.
Turned into text in 0.5 seconds.
Recording started by the wake word.
Voice: Best score of 1 voiceprint: 0.41. At the threshold of 0.45, that counts as nobody's voiceprint.
Night rule: ignored, not the owner's voice (score 0.41).
Not turned into text: it's night, and the voice in it didn't count as the owner's, so it was ignored.
Recording started by the wake word.
Voice: Best score of 1 voiceprint: 0.08. At the threshold of 0.45, that counts as nobody's voiceprint.
Night rule: ignored, not the owner's voice (score 0.08).
Not turned into text: it's night, and the voice in it didn't count as the owner's, so it was ignored.
Recording started by the wake word.
Voice: Best score of 1 voiceprint: -0.02. At the threshold of 0.45, that counts as nobody's voiceprint.
Night rule: ignored, not the owner's voice (score -0.02).
Not turned into text: it's night, and the voice in it didn't count as the owner's, so it was ignored.
Recording started by the wake word.
Voice: Speech was heard for only 0.6 seconds, under the 1 second a voice needs to be compared fairly.
Night rule: ignored, too little speech to judge.
Not turned into text: it's night, and there was too little speech in it to tell whose voice it was, so it was ignored.
Recording started by the wake word.
Voice: couldn't be checked (the model broke).
Night rule: ignored, the voice couldn't be checked.
Not turned into text: it's night, and the voice in it couldn't be checked, so it was ignored.
Recording started by the wake word.
Voice: Best score of 1 voiceprint: 0.20. At the threshold of 0.45, that counts as nobody's voiceprint.
Night rule: let through, since guests are on.
Turned into text in 0.5 seconds.
LOG
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-log.txt" with_fakes wake-report)
check "the report counts the night's wake recordings: how many went on as the owner's with their scores, how many were ignored and why with their scores, and how many guests let through, in numbers only" "- Night rule (23:00 to 07:00 at ears's last start in this log): 8 wake recordings ended in the night's hours. Went on as the owner's voice, 2 (scores 0.63 to 0.71, median 0.67). Ignored, 5: not the owner's voice, 3 (scores -0.02 to 0.41, median 0.08); too little speech to judge, 1; couldn't be checked, 1. Let through because guests were on: 1." "$(grep '^- Night rule' <<< "$output")"
check "and says what to do if one of the ignored was his own" "- If one of the ignored was you: a score not far under the threshold means lowering EARS_VOICE_ID_THRESHOLD towards it, or making the voiceprint again from where you sleep; too little speech means saying more after \"Hey Jarvis\". The talk button is never checked." "$(grep '^- If one of the ignored' <<< "$output")"
check "the ignored ones count as wake recordings not turned into text after all, with the others" "8|3|5" "$(grep -o 'Wake recordings: [0-9]*' <<< "$output" | grep -o '[0-9]*')|$(grep '^- Wake recordings' <<< "$output" | grep -o 'turned into text, [0-9]*' | head -1 | grep -o '[0-9]*')|$(grep '^- Wake recordings' <<< "$output" | grep -o 'not turned into text after all, [0-9]*' | grep -o '[0-9]*')"
head -2 "$work/night-log.txt" > "$work/night-quiet-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-quiet-log.txt" with_fakes wake-report)
check "with the rule on and no night wake yet, the line says so with noughts, and gives no advice" "- Night rule (23:00 to 07:00 at ears's last start in this log): 0 wake recordings ended in the night's hours. Went on as the owner's voice, 0. Ignored, 0: not the owner's voice, 0; too little speech to judge, 0; couldn't be checked, 0. Let through because guests were on: 0.|0" "$(grep '^- Night rule' <<< "$output")|$(grep -c '^- If one of the ignored' <<< "$output")"
tail -n +3 "$work/night-log.txt" | head -8 > "$work/night-part-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-part-log.txt" with_fakes wake-report)
check "a part of the log without ears's start still counts the night's lines, without the hours" "- Night rule: 2 wake recordings ended in the night's hours. Went on as the owner's voice, 2 (scores 0.63 to 0.71, median 0.67). Ignored, 0: not the owner's voice, 0; too little speech to judge, 0; couldn't be checked, 0. Let through because guests were on: 0." "$(grep '^- Night rule' <<< "$output")"
check "and a log from ears with the rule off has no night line" "0|0" "$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$report_log" with_fakes wake-report | grep -c 'Night rule')|$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/voice-log.txt" with_fakes wake-report | grep -c 'Night rule')"

cat > "$work/night-days-log.txt" << 'LOG'
2026-12-08T23:00:00.000000000Z Ears is ready and muted, with the pretend microphone. Unmute it with bash host/ears.sh unmute.
2026-12-08T23:00:00.100000000Z The night rule is on: from 23:00 to 07:00, London time, a recording after the wake word only goes on if its voice counts as the owner's at the threshold of 0.45. One in another voice, or with too little speech to judge, or that can't be checked, is ignored: it isn't turned into text and nothing of it reaches Jarvis. Follow-ups, the talk button and /talk aren't checked by it, and guests being on lets every voice through.
2026-12-08T23:10:00.000000000Z Voice: Best score: 0.71. At the threshold of 0.45, that counts as the owner's voiceprint.
2026-12-08T23:10:00.100000000Z Night rule: the owner's voice (score 0.71), so it goes on.
2026-12-08T23:20:00.000000000Z Voice: Best score: 0.40. At the threshold of 0.45, that counts as nobody's voiceprint.
2026-12-08T23:20:00.100000000Z Night rule: ignored, not the owner's voice (score 0.40).
2026-12-08T23:30:00.000000000Z Night rule: ignored, too little speech to judge.
2026-12-09T01:00:00.000000000Z Voice: Best score: 0.08. At the threshold of 0.45, that counts as nobody's voiceprint.
2026-12-09T01:00:00.100000000Z Night rule: ignored, not the owner's voice (score 0.08).
2026-12-09T01:20:00.000000000Z Night rule: ignored, the voice couldn't be checked.
2026-12-09T01:30:00.000000000Z Night rule: let through, since guests are on.
2026-12-09T01:40:00.000000000Z Voice: Best score: 0.63. At the threshold of 0.45, that counts as the owner's voiceprint.
2026-12-09T01:40:00.100000000Z Night rule: the owner's voice (score 0.63), so it goes on.
LOG
night_line="- Night rule: 7 wake recordings ended in the night's hours. Went on as the owner's voice, 2 (scores 0.63 to 0.71, median 0.67). Ignored, 4: not the owner's voice, 2 (scores 0.08 to 0.40, median 0.24); too little speech to judge, 1; couldn't be checked, 1. Let through because guests were on: 1."
night_scores="- Voice scores to choose EARS_VOICE_ID_THRESHOLD from, 4 of them, each a recording's best score against the voiceprints (against yours alone when it's the only one), lowest first in steps of 0.05: 0.05 to 0.09, 1; 0.10 to 0.14, 0; 0.15 to 0.19, 0; 0.20 to 0.24, 0; 0.25 to 0.29, 0; 0.30 to 0.34, 0; 0.35 to 0.39, 0; 0.40 to 0.44, 1; 0.45 to 0.49, 0; 0.50 to 0.54, 0; 0.55 to 0.59, 0; 0.60 to 0.64, 1; 0.65 to 0.69, 0; 0.70 to 0.74, 1."
now=$(/usr/bin/date -d 2026-12-09T02:00:00Z +%s)
export FAKE_EARS_STOPPED=1
night_saved="$work/repo/ears/report/counts"
fresh
own=$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-days-log.txt" with_fakes wake-report)
rm -rf "$work/repo/ears/report"
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-days-log.txt" with_fakes wake-save > /dev/null
check "the night rule's counts are saved at the end of each day's line of counts, each day's its own, and its scores as two lines of their own beside the voice scores" "1 0 0|0 1 1|20261208 11256099 26 0.71
20261208 11256099 28 0.4
20261208 11256099 33 0.71
20261208 11256099 34 0.4
20261209 11256099 26 0.63
20261209 11256099 28 0.08
20261209 11256099 33 0.63
20261209 11256099 34 0.08" "$(grep '^20261208 [0-9]* 0 ' "$night_saved" | rev | cut -d ' ' -f 1-3 | rev)|$(grep '^20261209 [0-9]* 0 ' "$night_saved" | rev | cut -d ' ' -f 1-3 | rev)|$(grep -E '^[0-9]+ [0-9]+ (26|27|28|33|34) ' "$night_saved")"
check "still numbers only, with the night's lines in it" "0" "$(grep -c '[^-0-9. ]' "$night_saved")"
once=$(cat "$night_saved")
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-days-log.txt" with_fakes wake-save > /dev/null
check "saving the same night log twice counts none of it twice" "$once" "$(cat "$night_saved")"
check "and the report on that same log reads the log, not the file, so the night line and the scores are counted once" "$own" "$(FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/night-days-log.txt" with_fakes wake-report)"
cat > "$work/after-night-log.txt" << 'LOG'
2026-12-09T03:00:00.100000000Z Ears is ready and muted, with the pretend microphone. Unmute it with bash host/ears.sh unmute.
LOG
now=$(/usr/bin/date -d 2026-12-09T04:00:00Z +%s)
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/after-night-log.txt" with_fakes wake-report)
check "after ears's container is made again, the night rule's line is still there from the saved days, without the hours, which are a log's own" "$night_line" "$(grep '^- Night rule' <<< "$output")"
check "and its advice" "1" "$(grep -c '^- If one of the ignored was you' <<< "$output")"
check "the voice scores are still laid out to choose a threshold from, and still counted towards the 20 it needs, with no line about this log's threshold when the scores all come from earlier logs" "$night_scores|- Suggested EARS_VOICE_ID_THRESHOLD: not enough yet. It needs at least 20 scored recordings, some of them other voices, like the TV or a visitor, and has 4." "$(grep '^- Voice scores' <<< "$output")|$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"
cat >> "$work/after-night-log.txt" << 'LOG'
2026-12-09T03:10:00.000000000Z Voice: Best score: 0.80. At the threshold of 0.5, that counts as the owner's voiceprint.
2026-12-09T03:20:00.000000000Z Voice: Best score: 0.20. At the threshold of 0.5, that counts as nobody's voiceprint.
2026-12-09T03:30:00.000000000Z Night rule: ignored, too little speech to judge.
LOG
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/after-night-log.txt" with_fakes wake-report)
check "with scores of its own as well, the threshold sentence is about this log's own scores only, and says the rest may have been made with another" "- Suggested EARS_VOICE_ID_THRESHOLD: not enough yet. It needs at least 20 scored recordings, some of them other voices, like the TV or a visitor, and has 6. At the threshold in this log, 0.5, the lowest of this log's own that counted as the owner's was 0.80 and the highest that counted as nobody's was 0.20. The other 4 scores come from earlier logs, which may have been made with another threshold." "$(grep '^- Suggested EARS_VOICE_ID_THRESHOLD' <<< "$output")"
check "and the night's counts add up across the logs" "- Night rule: 8 wake recordings ended in the night's hours. Went on as the owner's voice, 2 (scores 0.63 to 0.71, median 0.67). Ignored, 5: not the owner's voice, 2 (scores 0.08 to 0.40, median 0.24); too little speech to judge, 2; couldn't be checked, 1. Let through because guests were on: 1." "$(grep '^- Night rule' <<< "$output")"
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/after-night-log.txt" with_fakes wake-report 1)
check "one hour is said as 1 hour, and the line about saved days as the last hour" "In the last 1 hour of ears's log, covering 60 minutes:|- Counted in below, from ears/report/counts: the counts of 1 earlier log, saved on 1 day back to 2026-12-09. Saved days are counted whole, so some of what's below can be older than the last hour. What ears last started with, and what was still so at the end, are this log's own." "$(sed -n 1p <<< "$output")|$(sed -n 2p <<< "$output")"
check "three logs' worth saved, still numbers only" "2|0" "$(cut -d ' ' -f 2 "$night_saved" | sort -u | wc -l)|$(grep -c '[^-0-9. ]' "$night_saved")"
fresh
mkdir -p "$work/repo/ears/report"
printf '%s\n' "20261208 11256099 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 1 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 2 4200 0 0 0 0 0 0" "20261208 11256099 26 0.71" "20261208 11256099 27 0.62" "20261208 11256099 28 0.21" > "$night_saved"
head -1 "$work/after-night-log.txt" > "$work/after-old-log.txt"
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/after-old-log.txt" with_fakes wake-report)
check "a line of counts saved before the night's three were added still loads, its voice scores are laid out, and there's no night line from it" "- \"Hey Jarvis\" heard: 1. Ignored: 0 as too late to trust (or with no usable time), 0 that came after ears stopped listening, 0 as a noise with no speech in it, like a cough.|- Voice scores to choose EARS_VOICE_ID_THRESHOLD from, 3 of them, each a recording's best score against the voiceprints (against yours alone when it's the only one), lowest first in steps of 0.05: 0.20 to 0.24, 1; 0.25 to 0.29, 0; 0.30 to 0.34, 0; 0.35 to 0.39, 0; 0.40 to 0.44, 0; 0.45 to 0.49, 0; 0.50 to 0.54, 0; 0.55 to 0.59, 0; 0.60 to 0.64, 1; 0.65 to 0.69, 0; 0.70 to 0.74, 1.|0" "$(grep '^- \"Hey Jarvis\" heard' <<< "$output")|$(grep '^- Voice scores' <<< "$output")|$(grep -c 'Night rule' <<< "$output")"
check "and the save after it keeps the old line as it was, beside the new log's" "20261208 11256099 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 1 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 2 4200 0 0 0 0 0 0|2" "$(grep '^20261208 11256099 0 ' "$night_saved")|$(cut -d ' ' -f 2 "$night_saved" | sort -u | wc -l)"
wake_lines() {
  local n
  for n in $(seq 1 "$2"); do
    printf '%s\n' "Checked the wake word: $1 ms of speech in the 1.5 seconds before it, $1 ms in one run in its last second, so it counts as spoken." "Heard the wake word. The room's background is 200, so speech is anything above 600." "Recording started by the wake word." "A Jarvis chat took the wake-word recording." "Recording stopped after 3 seconds: it went quiet for 1.5 seconds after you spoke." "$3"
  done
}
{
  wake_lines 512 1 "Turned into text in 1.2 seconds."
  wake_lines 608 1 "Turned into text in 1.1 seconds."
  echo "Marked as a false wake afterwards: it had led to words, with 512 ms of speech in one run in its last second, voice score 0.71, let through by the night rule."
  echo "Checked the wake word: 288 ms of speech in the 1.5 seconds before it, 288 ms in one run in its last second, so it counts as spoken."
  echo "Heard the wake word. The room's background is 200, so speech is anything above 600."
  echo "Recording started by the wake word."
  echo "Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper."
  echo "Marked as a false wake afterwards: it had led to nothing, unchecked by the noise check, no voice score."
  echo "Marked as a false wake afterwards: it had led to words and he said the bins go out on Tuesday."
} > "$work/marked-log.txt"
fresh
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/marked-log.txt" with_fakes wake-report)
check "a wake marked false afterwards is counted, and one that had passed the noise check and led to words moves from the real ones to the false wakes" "- Marked afterwards as false wakes, by saying \"that wasn't me\" or with the phone's button: 2. 1 of them had passed the noise check and led to words, so below they count as false wakes and not as real ones.
- Of the wake words counted as spoken: 1 led to words (longest unbroken run a median of 608 ms, 608 to 608); 2 led to nothing said, a false wake (longest unbroken run a median of 400 ms, 288 to 512)." "$(grep -e '^- Marked afterwards as false' -e '^- Of the wake words' <<< "$output")"
check "and one the night rule had let through as the owner's voice is set against the threshold, by its score" "- Marked afterwards as not you: 1 of the wakes the night rule let through as the owner's voice (scores 0.71 to 0.71, median 0.71). EARS_VOICE_ID_THRESHOLD above 0.71 would have ignored them all at night; check it against your own night scores before raising it." "$(grep '^- Marked afterwards as not you' <<< "$output")"
check "the report reads the mark's line as ears writes it, word for word" "1|1|1|1|1" "$(grep -cF 'return `Marked as a false wake afterwards: it had led to ${facts.words ? "words" : "nothing"}, ' "$here/../ears/src/ears.ts")|$(grep -cF '`with ${Math.round(facts.check.runMs)} ms of speech in one run in its last second`' "$here/../ears/src/ears.ts")|$(grep -cF '"unchecked by the noise check"' "$here/../ears/src/ears.ts")|$(grep -cF 'facts.check.cutIn === true ? "checked as a cut-in"' "$here/../ears/src/ears.ts")|$(grep -cF '`voice score ${facts.score.toFixed(2)}`}${facts.night ? ", let through by the night rule" : ""}.`' "$here/../ears/src/ears.ts")"
grep -v '^Marked as a false wake' "$work/marked-log.txt" > "$work/unmarked-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/unmarked-log.txt" with_fakes wake-report)
check "with nothing marked the report has neither line and counts as before" "0|- Of the wake words counted as spoken: 2 led to words (longest unbroken run a median of 560 ms, 512 to 608); 1 led to nothing said, a false wake (longest unbroken run a median of 288 ms, 288 to 288)." "$(grep -c 'Marked afterwards' <<< "$output")|$(grep '^- Of the wake words' <<< "$output")"
{
  wake_lines 450 1 "Turned into text in 1.2 seconds."
  wake_lines 600 1 "Turned into text in 1.2 seconds."
  echo "Checked the cut-in: 450 ms of speech in the 1.5 seconds before it, 450 ms in one run in its last second, so it counts as spoken."
  echo "Heard the wake word. The room's background is 200, so speech is anything above 600."
  echo "It came while Jarvis was speaking, so it cuts in."
  echo "Recording started by the wake word."
  echo "A Jarvis chat took the wake-word recording."
  echo "Recording stopped after 3 seconds: it went quiet for 1.5 seconds after you spoke."
  echo "Turned into text in 1.2 seconds."
  echo "Marked as a false wake afterwards: it had led to words, checked as a cut-in, no voice score."
} > "$work/cut-in-marked-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/cut-in-marked-log.txt" with_fakes wake-report)
check "a cut-in marked false afterwards moves no other wake's run: its mark says checked as a cut-in, with no run figure, and two genuine wakes of 450 and 600 ms both stay real" "1|- Marked afterwards as false wakes, by saying \"that wasn't me\" or with the phone's button: 1. 0 of them had passed the noise check and led to words, so below they count as false wakes and not as real ones.
- Of the wake words counted as spoken: 2 led to words (longest unbroken run a median of 525 ms, 450 to 600); 0 led to nothing said, a false wake." "$(grep -cF 'takeWake(held(), woke, late, heard === null ? null : cutIn ? { ...heard, cutIn: true } : heard);' "$here/../ears/src/listener.ts")|$(grep -e '^- Marked afterwards as false' -e '^- Of the wake words' <<< "$output")"
grep -v '^It came while Jarvis was speaking, so it cuts in\.$' "$work/cut-in-marked-log.txt" > "$work/cut-in-stopped-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/cut-in-stopped-log.txt" with_fakes wake-report)
check "nor does one checked as a cut-in that Jarvis had stopped speaking by the time it was taken" "- Marked afterwards as false wakes, by saying \"that wasn't me\" or with the phone's button: 1. 0 of them had passed the noise check and led to words, so below they count as false wakes and not as real ones.
- Of the wake words counted as spoken: 2 led to words (longest unbroken run a median of 525 ms, 450 to 600); 0 led to nothing said, a false wake." "$(grep -e '^- Marked afterwards as false' -e '^- Of the wake words' <<< "$output")"
{
  wake_lines 700 20 "Turned into text in 1.2 seconds."
  wake_lines 350 1 "Turned into text in 1.2 seconds."
  wake_lines 250 3 "Not turned into text: the voice in it wasn't yours."
  for run in 250 260 270; do
    echo "Checked the wake word: $run ms of speech in the 1.5 seconds before it, $run ms in one run in its last second, so it counts as spoken."
    echo "Recording started by the wake word."
    echo "Recording stopped after 5.8 seconds: nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper."
  done
} > "$work/suggest-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/suggest-log.txt" with_fakes wake-report)
check "before a mark, a short wake that led to words holds the suggestion down" "- Suggested: EARS_NOISE_RUN=300, the lowest that ignores 3 of the 3 false wakes here and loses no real one." "$(grep '^- Suggested: EARS_NOISE_RUN' <<< "$output")"
echo "Marked as a false wake afterwards: it had led to words, with 350 ms of speech in one run in its last second, no voice score." >> "$work/suggest-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/suggest-log.txt" with_fakes wake-report)
check "once it's marked false it's evidence the other way, and the suggestion rises to ignore it" "- What EARS_NOISE_RUN would have done to them: 300 ignores 3 of 4 false wakes and loses 0 of 20 real ones; 400 ignores 4 of 4 false wakes and loses 0 of 20 real ones; 500 ignores 4 of 4 false wakes and loses 0 of 20 real ones; 600 ignores 4 of 4 false wakes and loses 0 of 20 real ones.
- Suggested: EARS_NOISE_RUN=400, the lowest that ignores 4 of the 4 false wakes here and loses no real one." "$(grep -e '^- What EARS_NOISE_RUN' -e '^- Suggested: EARS_NOISE_RUN' <<< "$output")"
echo "Marked as a false wake afterwards: it had led to nothing, with 250 ms of speech in one run in its last second, voice score 0.20." >> "$work/suggest-log.txt"
output=$(FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/suggest-log.txt" with_fakes wake-report)
check "a marked wake that led to nothing is counted as marked and changes no run figures, since the report can't tell whether it was already among the false ones" "- Marked afterwards as false wakes, by saying \"that wasn't me\" or with the phone's button: 2. 1 of them had passed the noise check and led to words, so below they count as false wakes and not as real ones.|- Suggested: EARS_NOISE_RUN=400, the lowest that ignores 4 of the 4 false wakes here and loses no real one." "$(grep '^- Marked afterwards as false' <<< "$output")|$(grep '^- Suggested: EARS_NOISE_RUN' <<< "$output")"
cat > "$work/marked-days.txt" << 'LOG'
2026-12-08T23:10:00.000000000Z Checked the wake word: 512 ms of speech in the 1.5 seconds before it, 512 ms in one run in its last second, so it counts as spoken.
2026-12-08T23:10:00.050000000Z Heard the wake word. The room's background is 200, so speech is anything above 600.
2026-12-08T23:10:00.100000000Z Recording started by the wake word.
2026-12-08T23:10:05.000000000Z Recording stopped after 5 seconds: it went quiet for 1.5 seconds after you spoke.
2026-12-08T23:10:07.000000000Z Turned into text in 1.9 seconds.
2026-12-09T00:00:30.000000000Z Marked as a false wake afterwards: it had led to words, with 512 ms of speech in one run in its last second, voice score 0.71, let through by the night rule.
LOG
now=$(/usr/bin/date -d 2026-12-09T02:00:00Z +%s)
fresh
saved="$work/repo/ears/report/counts"
FAKE_NOW=$now FAKE_EARS_ID=abc123 FAKE_EARS_LOG="$work/marked-days.txt" with_fakes wake-save > /dev/null
check "a mark is saved with the day's counts as numbers only, on the day it was made: one more count at the end of the counts line, its run and its night score" "69|1|20261209 11256099 35 512|20261209 11256099 36 0.71|0" "$(grep '^20261209 11256099 0 ' "$saved" | wc -w)|$(grep '^20261209 11256099 0 ' "$saved" | grep -o '[0-9]*$')|$(grep ' 35 ' "$saved")|$(grep ' 36 ' "$saved")|$(grep -c '[^-0-9. ]' "$saved")"
check "and a day with no mark keeps the counts line it always had" "68" "$(grep '^20261208 11256099 0 ' "$saved" | wc -w)"
: > "$work/empty-log.txt"
output=$(FAKE_NOW=$now FAKE_EARS_ID=def456 FAKE_EARS_LOG="$work/empty-log.txt" with_fakes wake-report)
check "after ears's log starts again, the report still has the mark from the saved counts, though the wake and its mark fell on different days" "- Marked afterwards as not you: 1 of the wakes the night rule let through as the owner's voice (scores 0.71 to 0.71, median 0.71). EARS_VOICE_ID_THRESHOLD above 0.71 would have ignored them all at night; check it against your own night scores before raising it.
- Marked afterwards as false wakes, by saying \"that wasn't me\" or with the phone's button: 1. 1 of them had passed the noise check and led to words, so below they count as false wakes and not as real ones.
- Of the wake words counted as spoken: 0 led to words; 1 led to nothing said, a false wake (longest unbroken run a median of 512 ms, 512 to 512)." "$(grep -e '^- Marked afterwards' -e '^- Of the wake words' <<< "$output")"

echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
