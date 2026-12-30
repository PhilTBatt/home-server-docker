#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

for settings_file in jarvis/.env api/.env ears/.env; do
  if [ -L "$settings_file" ]; then
    echo "$settings_file is a link, not a file, so Jarvis isn't starting. Nothing in this repo makes one: something that can write in that folder did. See where it points with: ls -l $settings_file, then remove it and put your settings file back." >&2
    exit 1
  fi
done

for folder in jarvis/dist jarvis/dist-check jarvis/data; do
  if [ -L "$folder" ] || { [ -e "$folder" ] && [ ! -d "$folder" ]; }; then
    echo "$folder is a link or something other than a folder, so Jarvis isn't starting. Nothing in this repo makes it that: something that can write in jarvis/ did. See what it is with: ls -ld $folder, then remove it. If it was jarvis/data, what he remembers is in the folder it stood in for." >&2
    exit 1
  fi
done
mkdir -p jarvis/dist jarvis/dist-check && mkdir -p -m 700 jarvis/data || exit 1

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "${2:-jarvis/.env}" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

not_shown="What it says now isn't shown, since a line with two settings stuck together can hold a key."

sound_card() {
  local dir=${SOUND_DIR:-/dev/snd} name target control number
  name=$(setting JARVIS_SOUND_CARD)
  if [ -z "$name" ]; then
    echo "No JARVIS_SOUND_CARD in jarvis/.env. Set it to the speakers' name from ls /dev/snd/by-path, like pci-0000:04:00.6." >&2
    return 1
  fi
  if [[ "$name" == */* ]] || ! target=$(readlink "$dir/by-path/$name"); then
    echo "JARVIS_SOUND_CARD in jarvis/.env isn't a name in /dev/snd/by-path. ls /dev/snd/by-path lists them. $not_shown" >&2
    return 1
  fi
  control=${target##*/}
  if [[ "$control" =~ ^controlC([0-9]+)$ ]] && [ -e "$dir/$control" ]; then
    number=${BASH_REMATCH[1]}
  else
    echo "/dev/snd/by-path/$name doesn't lead to a sound card's mixer." >&2
    return 1
  fi
  if [ ! -e "$dir/pcmC${number}D0p" ]; then
    echo "Sound card $number ($name) has no speakers at /dev/snd/pcmC${number}D0p." >&2
    return 1
  fi
  echo "$number $(stat -c %g "$dir/$control")"
}

piper_voice_pattern='^[a-z]{2,3}_[A-Z]{2}-[a-z0-9_]+-(x_low|low|medium|high)$'

piper_voice() {
  local name
  name=$(setting JARVIS_PIPER_VOICE)
  name=${name:-en_GB-alan-medium}
  if [[ ! "$name" =~ $piper_voice_pattern ]]; then
    echo "JARVIS_PIPER_VOICE in jarvis/.env must be a Piper voice name, its language, speaker and quality, like en_GB-alan-medium. $not_shown" >&2
    return 1
  fi
  echo "$name"
}

piper_rate() {
  case "$1" in
    *-x_low | *-low) echo 16000 ;;
    *) echo 22050 ;;
  esac
}

if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != sound-test ] && [ "$1" != piper-voice ] && [ "$1" != check ] && [ "$1" != start-check ]; }; then
  echo "Usage: bash host/jarvis.sh [sound-test | piper-voice | check | start-check]" >&2
  exit 1
fi

if [ "$1" = start-check ]; then
  room=$(awk '$1 == "MemAvailable:" { print int($2 / 1024) }' "${JARVIS_MEMINFO:-/proc/meminfo}" 2> /dev/null)
  size=whole
  [ "${room:-0}" -ge 2000 ] || size=small
  trap 'docker rm -f "jarvis-start-check-$$" > /dev/null 2>&1' EXIT
  echo "Starting Jarvis's container once, with none of his settings, so it costs nothing..."
  said=$(timeout --foreground --kill-after=10 600 docker compose run --rm -T --name "jarvis-start-check-$$" jarvis env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/node sh -s "$size" 2>&1 << 'TRY'
for place in /tmp "$HOME" dist dist-check data; do
  echo tried > "$place/.start-check" && rm "$place/.start-check" || { echo "He can't write in $place."; exit 1; }
done
echo "He can write everywhere he needs to."
[ "$1" = whole ] || exit 0
node_modules/.bin/tsc --noCheck --outDir dist-check < /dev/null && exec node dist-check/check-engine.js < /dev/null
TRY
  )
  status=$?
  if [ "$status" -eq 0 ] && [ "$size" = small ] && grep -qx "He can write everywhere he needs to\." <<< "$said"; then
    echo "Jarvis's container starts and he can write where he needs to. There wasn't the 2 GB of memory free that trying a chat takes, so his engine wasn't tried."
    exit 0
  fi
  if [ "$status" -eq 0 ] && grep -qE '^All [0-9]+ checks passed\.$' <<< "$said"; then
    echo "Jarvis can start, and his engine works in there."
    exit 0
  fi
  echo "Jarvis can't start as he should. What was said last:" >&2
  grep -v '^✓' <<< "$said" | tail -n 10 | cut -c1-300 | cat -v >&2
  exit 1
fi

if [ "$1" = piper-voice ]; then
  name=$(piper_voice) || exit 1
  language=${name%%-*}
  quality=${name##*-}
  speaker=${name#"$language"-}
  speaker=${speaker%-"$quality"}
  url="https://huggingface.co/rhasspy/piper-voices/resolve/main/${language%%_*}/$language/$speaker/$quality"
  mkdir -p piper/voices || exit 1
  part=$(mktemp -d piper/voices/.download.XXXXXX) || exit 1
  trap 'rm -rf "$part"' EXIT
  echo "Downloading Piper's voice $name from Hugging Face..."
  for file in "$name.onnx" "$name.onnx.json" MODEL_CARD; do
    if ! curl -fsS -L --proto =https --proto-redir =https -m 600 -o "$part/$file" "$url/$file"; then
      echo "Couldn't download $file from $url. Check the voice's name is right at https://huggingface.co/rhasspy/piper-voices/tree/main, and that the server can reach Hugging Face." >&2
      exit 1
    fi
    if [ ! -s "$part/$file" ]; then
      echo "$file came back empty from $url, so nothing was saved." >&2
      exit 1
    fi
  done
  rate=$(grep -o '"sample_rate": *[0-9]*' "$part/$name.onnx.json" | grep -o '[0-9]*$')
  if [ -z "$rate" ]; then
    echo "$name.onnx.json doesn't give its sound's sample rate, so nothing was saved." >&2
    exit 1
  fi
  if [ "$rate" != "$(piper_rate "$name")" ]; then
    echo "$name.onnx.json says its sound is $rate Hz, but Jarvis plays a $quality voice at $(piper_rate "$name") Hz, so nothing was saved." >&2
    exit 1
  fi
  mv -f "$part/$name.onnx" "$part/$name.onnx.json" piper/voices/ && mv -f "$part/MODEL_CARD" "piper/voices/$name.MODEL_CARD" || exit 1
  echo "Saved $name in piper/voices. Its MODEL_CARD there says where its recordings came from and their licence."
  exit 0
fi

if [ "$1" = sound-test ]; then
  card=$(sound_card) || exit 1
  read -r number group <<< "$card"
  echo "Getting Jarvis's sound image ready..."
  docker build -q -t home-hub-jarvis jarvis > /dev/null || exit 1
  SOUND_CARD_NUMBER="$number" AUDIO_GROUP_ID="$group" exec docker compose -f docker-compose.yaml -f compose/docker-compose.sound.yaml run --rm jarvis npm run sound-test
fi

voice=$(setting JARVIS_VOICE)
voice=${voice:-off}
if [ "$voice" != off ] && [ "$voice" != kokoro ] && [ "$voice" != piper ] && [ "$voice" != elevenlabs ]; then
  echo "JARVIS_VOICE in jarvis/.env must be off, kokoro, piper or elevenlabs, on a line of its own. $not_shown" >&2
  exit 1
fi
engine=$voice
if [ "$voice" = elevenlabs ]; then
  if [ -z "$(setting JARVIS_ELEVENLABS_KEY)" ]; then
    echo "JARVIS_VOICE is elevenlabs, but there's no JARVIS_ELEVENLABS_KEY in jarvis/.env. The README's voice settings say how to make one." >&2
    exit 1
  fi
  engine=kokoro
fi

piper_name=""
if [ "$voice" = piper ]; then
  piper_name=$(piper_voice) || exit 1
  if [ ! -s "piper/voices/$piper_name.onnx" ] || [ ! -s "piper/voices/$piper_name.onnx.json" ]; then
    echo "Piper's voice $piper_name isn't in piper/voices yet. Download it once with: bash host/jarvis.sh piper-voice" >&2
    exit 1
  fi
fi

ears=$(setting JARVIS_EARS)
ears=${ears:-off}
if [ "$ears" != off ] && [ "$ears" != push ] && [ "$ears" != wake ]; then
  echo "JARVIS_EARS in jarvis/.env must be off, push or wake, on a line of its own. $not_shown" >&2
  exit 1
fi

ears_token=""
if [ "$ears" != off ]; then
  ears_token=$(setting EARS_TOKEN ears/.env)
  if [ -z "$ears_token" ]; then
    echo "JARVIS_EARS is $ears, but there's no EARS_TOKEN in ears/.env. The README's ears section says how to make one." >&2
    exit 1
  fi
fi

token=$(setting JARVIS_API_TOKEN api/.env)
if [ -n "$token" ]; then
  echo "Jarvis is using his own token, JARVIS_API_TOKEN from api/.env."
else
  token=$(setting API_TOKEN api/.env)
  [ -z "$token" ] || echo "Jarvis is using the hub's main API_TOKEN, because JARVIS_API_TOKEN has no value in api/.env." >&2
fi
if [ -z "$token" ]; then
  echo "No API_TOKEN found in api/.env." >&2
  exit 1
fi

if [ "${1:-}" = check ]; then
  if [ "$ears" != off ]; then
    API_TOKEN="$token" EARS_TOKEN="$ears_token" exec docker compose run --rm -T -e API_TOKEN -e EARS_TOKEN jarvis npm run --silent check-settings
  fi
  API_TOKEN="$token" exec docker compose run --rm -T -e API_TOKEN jarvis npm run --silent check-settings
fi

projects="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects"
mounts=()
for session in docker:. brain:../hub-memory; do
  repo=$(cd "${session#*:}" 2>/dev/null && pwd -P) || continue
  notes="$projects/$(printf '%s' "$repo" | tr -c 'a-zA-Z0-9' '-')/memory"
  if [ -d "$notes" ]; then
    mounts+=(-v "$notes:/notes/${session%%:*}:ro")
  fi
done

if [ "$(setting JARVIS_PAGES)" = on ]; then
  if [ -f .claude/skills/wall/SKILL.md ] && [ ! -L .claude/skills/wall ]; then
    mounts+=(-v "$(pwd -P)/.claude/skills/wall:/skills/wall:ro")
  else
    echo "JARVIS_PAGES is on, but there's no wall skill in .claude/skills/wall, so Jarvis won't have make_wall_page." >&2
  fi
fi

if [ "$(setting EXPLAINER_FILMS api/.env)" = on ]; then
  if [ ! -d hub ] || [ -L hub ] || [ -L hub/dist ]; then
    echo "EXPLAINER_FILMS is on, but hub or hub/dist is missing or a link, so it isn't lent to Jarvis and he won't make films. See what they are with: ls -ld hub hub/dist" >&2
  else
    mounts+=(-v "$(pwd -P)/hub:/hub:ro")
    secrets=hub/circuits/boards/secrets.py
    if [ -f "$secrets" ] && [ ! -L "$secrets" ]; then mounts+=(-v "/dev/null:/$secrets:ro"); fi
    [ -f hub/dist/film-apart.js ] || echo "EXPLAINER_FILMS is on, but what Jarvis checks a film with, hub/dist/film-apart.js, isn't built yet, so he won't make any until it is. Build it with: bash host/hub-build.sh" >&2
  fi
fi

if [ "$voice" = off ]; then
  if [ "$ears" != off ]; then
    API_TOKEN="$token" EARS_TOKEN="$ears_token" exec docker compose -f docker-compose.yaml -f compose/docker-compose.talk.yaml run --rm -e API_TOKEN -e EARS_TOKEN "${mounts[@]}" jarvis
  fi
  API_TOKEN="$token" exec docker compose run --rm -e API_TOKEN "${mounts[@]}" jarvis
fi

card=$(sound_card) || exit 1
read -r number group <<< "$card"
echo "Getting Jarvis's sound image ready..."
docker build -q -t home-hub-jarvis jarvis > /dev/null || exit 1

started=""
stop_engine() {
  [ -n "$started" ] || return
  echo "Stopping $engine..."
  docker compose stop "$engine" > /dev/null 2>&1 || echo "Couldn't stop $engine. Stop it with: docker compose stop $engine" >&2
}
trap stop_engine EXIT
trap 'exit 130' INT

role="Jarvis's speech engine"
missing="Jarvis will say his voice is off"
if [ "$voice" = elevenlabs ]; then
  echo "Jarvis speaks with ElevenLabs, over the internet. Kokoro runs here too, as his spare voice for whenever that can't be used."
  role="Jarvis's spare voice"
  missing="Jarvis has no spare voice, and is silent whenever ElevenLabs can't be used"
fi

keep=()
if [ -z "$(docker compose ps --status running --quiet "$engine" 2> /dev/null)" ]; then
  started=yes
  echo "Starting $engine, $role..."
else
  keep=(--no-recreate)
  echo "$engine is already running, so this script will leave it as it is and won't stop it afterwards."
fi
PIPER_VOICE="$piper_name" docker compose up -d "${keep[@]}" --wait --wait-timeout 300 "$engine" || echo "$engine isn't ready, so $missing. If the lines above don't say why, try: docker compose logs --tail 20 $engine" >&2
trap - INT

if [ "$ears" != off ]; then
  SOUND_CARD_NUMBER="$number" AUDIO_GROUP_ID="$group" API_TOKEN="$token" EARS_TOKEN="$ears_token" docker compose -f docker-compose.yaml -f compose/docker-compose.sound.yaml -f compose/docker-compose.talk.yaml run --rm -e API_TOKEN -e EARS_TOKEN "${mounts[@]}" jarvis
else
  SOUND_CARD_NUMBER="$number" AUDIO_GROUP_ID="$group" API_TOKEN="$token" docker compose -f docker-compose.yaml -f compose/docker-compose.sound.yaml run --rm -e API_TOKEN "${mounts[@]}" jarvis
fi
exit $?
