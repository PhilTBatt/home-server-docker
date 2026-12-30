#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

usage="Usage: bash host/ears.sh mute|unmute|start|stop|talk|whisper-model|voice-list|wake-save, bash host/ears.sh voice-enrol [name], bash host/ears.sh voice-forget <name>, bash host/ears.sh mic-test [channels] [seconds to wait], bash host/ears.sh hear-test, bash host/ears.sh voice-check [seconds to wait], or bash host/ears.sh wake-report [hours]"
if [ $# -eq 0 ] || { [ $# -gt 2 ] && ! { [ $# -eq 3 ] && [ "$1" = mic-test ] && [ "$2" = channels ]; }; } || { [ $# -eq 2 ] && [ "$1" != mic-test ] && [ "$1" != wake-report ] && [ "$1" != voice-check ] && [ "$1" != voice-enrol ] && [ "$1" != voice-forget ]; } || { [ $# -eq 1 ] && [ "$1" = voice-forget ]; } || { [ "$1" != mute ] && [ "$1" != unmute ] && [ "$1" != start ] && [ "$1" != stop ] && [ "$1" != talk ] && [ "$1" != whisper-model ] && [ "$1" != mic-test ] && [ "$1" != hear-test ] && [ "$1" != wake-report ] && [ "$1" != voice-enrol ] && [ "$1" != voice-check ] && [ "$1" != voice-list ] && [ "$1" != voice-forget ] && [ "$1" != wake-save ]; }; then
  echo "$usage" >&2
  exit 1
fi

setting() {
  timeout 5 head -c 65536 -- "${2:-ears/.env}" 2> /dev/null | sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

not_shown="What it says now isn't shown, since a line with two settings stuck together can hold a key."

wrong_value() {
  if [ ${#2} -gt 20 ] || [[ "$2" == *=* ]]; then
    echo "$1 in ears/.env must be $3. $not_shown" >&2
  else
    echo "$1 is $2 in ears/.env, but it must be $3." >&2
  fi
}

card_of() {
  local dir=${SOUND_DIR:-/dev/snd} name target control number
  name=$(setting "$1" "$2")
  if [ -z "$name" ]; then
    echo "No $1 in $2. Set it to $4 from ls /dev/snd/by-path, like pci-0000:04:00.6." >&2
    return 1
  fi
  if [[ "$name" == */* ]] || ! target=$(readlink "$dir/by-path/$name"); then
    echo "$1 in $2 isn't a name in /dev/snd/by-path. ls /dev/snd/by-path lists them. $not_shown" >&2
    return 1
  fi
  control=${target##*/}
  if [[ "$control" =~ ^controlC([0-9]+)$ ]] && [ -e "$dir/$control" ]; then
    number=${BASH_REMATCH[1]}
  else
    echo "/dev/snd/by-path/$name doesn't lead to a sound card's mixer." >&2
    return 1
  fi
  if [ ! -e "$dir/pcmC${number}D0$3" ]; then
    echo "Sound card $number ($name) has no $5 at /dev/snd/pcmC${number}D0$3." >&2
    return 1
  fi
  echo "$number $(stat -c %g "$dir/$control")"
}

mic_card() {
  card_of EARS_SOUND_CARD ears/.env c "the microphone's card" microphone
}

card_channels() {
  local count
  count=$(awk '/^Capture:/ { on = 1; next } /^[^ \t]/ { on = 0 } on && $1 == "Channels:" && $2 + 0 > most { most = $2 + 0 } END { print most + 0 }' "${ASOUND_DIR:-/proc/asound}/card$1/stream0" 2> /dev/null)
  if [[ ! "$count" =~ ^[1-9][0-9]?$ ]] || [ "$count" -gt 16 ]; then
    echo "Sound card $1 doesn't say how many channels its microphone has, so one can't be picked out. A USB microphone says in /proc/asound/card$1/stream0, under Capture. Take the line EARS_MIC_CHANNEL out of ears/.env to use this card as before." >&2
    return 1
  fi
  echo "$count"
}

channel_args=()

mic_channel() {
  local channel count
  channel=$(setting EARS_MIC_CHANNEL)
  channel_args=()
  if [ -z "$channel" ] || [ "$channel" = all ]; then
    return 0
  fi
  if [[ ! "$channel" =~ ^(0|[1-9][0-9]?)$ ]]; then
    wrong_value EARS_MIC_CHANNEL "$channel" "all, or one channel's number counting from 0, like 1"
    return 1
  fi
  count=$(card_channels "$1") || return 1
  if [ "$channel" -ge "$count" ]; then
    echo "EARS_MIC_CHANNEL is $channel in ears/.env, but sound card $1's microphone has $count channels, numbered from 0 to $((count - 1)). bash host/ears.sh mic-test channels shows each one." >&2
    return 1
  fi
  export EARS_MIC_CHANNEL="$channel" EARS_MIC_CHANNELS="$count"
  channel_args=(-e EARS_MIC_CHANNEL -e EARS_MIC_CHANNELS)
}

hardened=(--rm --init --log-driver none --network none --cap-drop ALL --security-opt no-new-privileges)

ears_muted() {
  local state
  if [ -n "$(docker compose ps --status running --quiet ears 2> /dev/null)" ]; then
    state=$(docker compose exec -T ears node dist/ask.js health 2> /dev/null)
    if [[ ! "$state" =~ ^200\ [a-z]+$ ]]; then
      echo "Ears is running but didn't say whether it's muted, so it may be using the microphone. If it has only just started, wait a few seconds and run this again; otherwise stop it with bash host/ears.sh stop, run this again, then start it." >&2
      return 1
    fi
    if [ "$state" != "200 muted" ]; then
      echo "Ears is running and ${state#200 }, not muted, so it may be using the microphone. Mute it with bash host/ears.sh mute, wait a second, run this again, then unmute it." >&2
      return 1
    fi
  fi
}

voiceprint_line='^\{"model":"wespeaker_en_voxceleb_CAM\+\+","clips":[0-9]{1,2},"made":"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{3})?Z","vector":\[-?[0-9][-0-9.e,]*\]\}$'

voice_owner() {
  local owner
  owner=$(setting EARS_VOICE_OWNER)
  owner=${owner:-voiceprint}
  if [[ ! "$owner" =~ ^[a-z0-9-]{1,20}$ ]]; then
    wrong_value EARS_VOICE_OWNER "$owner" "the name of a voiceprint, 1 to 20 of a to z, 0 to 9 and -"
    return 1
  fi
  printf '%s' "$owner"
}

plain_name() {
  if [[ ! "$1" =~ ^[a-z0-9-]{1,20}$ ]]; then
    echo "A voiceprint's name must be 1 to 20 of a to z, 0 to 9 and -, like sam or guest-1." >&2
    return 1
  fi
}

save_voiceprint() {
  local name=$1 ready line extra part
  IFS= read -r ready || return 3
  if [ "$ready" != "voiceprint follows" ]; then
    echo "The enrolment sent something other than a voiceprint, so nothing was saved." >&2
    return 1
  fi
  if ! IFS= read -r line || IFS= read -r extra || [ -n "$extra" ] || [ "${#line}" -gt 20000 ] || [[ ! "$line" =~ $voiceprint_line ]]; then
    echo "The voiceprint didn't come through whole, so nothing was saved." >&2
    return 1
  fi
  if ! { mkdir -p ears/voice && chmod 700 ears/voice && part=$(umask 077 && mktemp ears/voice/.voiceprint.XXXXXX) && printf '%s\n' "$line" > "$part" && chmod 600 "$part" && mv -f "$part" "ears/voice/$name.json"; }; then
    [ -n "$part" ] && rm -f "$part"
    echo "Couldn't write ears/voice/$name.json, so nothing was saved." >&2
    return 1
  fi
}

play_back() {
  local ready interrupted=
  trap 'interrupted=1' INT
  IFS= read -r ready || return 3
  [ -z "$interrupted" ] || return 130
  if [ "$ready" != "sound follows" ]; then
    echo "The check sent something other than sound, so nothing was played." >&2
    return 1
  fi
  docker run "${hardened[@]}" -i --user node --group-add "$speakers_group" --device "/dev/snd/controlC$speakers:/dev/snd/controlC$speakers:rw" --device "/dev/snd/pcmC${speakers}D0p:/dev/snd/pcmC${speakers}D0p:rw" home-hub-jarvis sh -c "amixer -q -c $speakers sset Master $volume% $switch_to && exec aplay -q -t raw -f S16_LE -r 16000 -c 1 -D plughw:$speakers,0" || {
    local code=$?
    if [ -z "$interrupted" ]; then
      echo "The recording worked, but it couldn't be played back. If aplay says the device is busy, something else is playing, like Jarvis speaking: wait for it to finish and run this again." >&2
    fi
    return "$code"
  }
}

if [ "$1" = talk ]; then
  if ! running=$(docker compose ps --status running --quiet ears 2> /dev/null); then
    echo "Couldn't ask Docker about ears, so nothing is listening. docker compose ps ears shows why." >&2
    exit 1
  fi
  if [ -z "$running" ]; then
    echo "Ears isn't running, so nothing is listening. Start it with bash host/ears.sh start." >&2
    exit 1
  fi
  said=$(docker compose exec -T ears node dist/ask.js talk 2>&1)
  code=$?
  if [[ "$said" == *"Usage: node dist/ask.js"* ]]; then
    echo "This ears doesn't know the talk button yet, so start it again with bash host/ears.sh start, which rebuilds it." >&2
    exit 1
  fi
  if [ "$code" -ne 0 ]; then
    [ -z "$said" ] && said="Docker couldn't run the talk command in ears."
    echo "$said" >&2
    exit "$code"
  fi
  echo "$said"
  exit 0
fi

if [ "$1" = wake-report ] || [ "$1" = wake-save ]; then
  counts=ears/report/counts
  hours=${2-}
  if [ $# -eq 2 ] && { [[ ! "$hours" =~ ^[1-9][0-9]{0,2}$ ]] || [ "$hours" -gt 720 ]; }; then
    echo "The hours must be a whole number from 1 to 720, like 6, not \"$hours\"." >&2
    exit 1
  fi
  if ! container=$(docker compose ps -a --quiet ears 2> /dev/null); then
    echo "Couldn't ask Docker about ears, so there's no report. docker compose ps -a ears shows why." >&2
    exit 1
  fi
  if [ -z "$container" ] && [ "$1" = wake-save ]; then
    echo "Ears has no log yet, so there's nothing to save."
    exit 0
  fi
  if [ -z "$container" ]; then
    echo "Ears has no log yet. Start it with bash host/ears.sh start." >&2
    exit 1
  fi
  container=${container%%$'\n'*}
  running=0
  [ -n "$(docker compose ps --status running --quiet ears 2> /dev/null)" ] && running=1
  log_number=0
  [[ "$container" =~ ^[0-9a-f]{6,64}$ ]] && log_number=$((16#${container:0:12}))
  now=$(date +%s)
  from_day=0
  since=()
  span="In ears's whole log, which goes back to when its container was last made"
  if [ -n "$hours" ]; then
    since=(--since "${hours}h")
    from_day=$(date -u -d "@$((now - hours * 3600))" +%Y%m%d)
    span="In the last $hours hours of ears's log"
    [ "$hours" = 1 ] && span="In the last 1 hour of ears's log"
  fi
  if [ "$1" = wake-save ]; then
    if ! whole=$(docker compose logs -t --no-log-prefix ears 2> /dev/null); then
      echo "Couldn't read ears's log, so nothing was saved. docker compose logs ears shows why." >&2
      exit 1
    fi
  elif ! log=$(docker compose logs -t --no-log-prefix "${since[@]}" ears 2> /dev/null); then
    echo "Couldn't read ears's log, so there's no report. docker compose logs ears shows why." >&2
    exit 1
  fi
  files=""
  for pair in "EARS_WAKE off on|off" "EARS_INTERRUPT off off|wake|speech" "EARS_NOISE_CHECK off on|off" "EARS_NOISE_RUN off off|[1-9][0-9]{2,3}" "EARS_INTERRUPT_CHECK off on|off" "EARS_WAKE_THRESHOLD 0.5 0\.[0-9]{1,3}" "EARS_WHISPER_LIMIT off off|[1-9][0-9]?" "EARS_MIC_REOPEN off on|off" "EARS_KEEP_WARM off on|off" "EARS_KEEP_WARM_MINUTES 5 [1-9]|[12][0-9]|30" "JARVIS_EARS off off|push|wake" "JARVIS_INTERRUPT off on|off"; do
    read -r name usual allowed <<< "$pair"
    file=ears/.env
    [[ "$name" == JARVIS_* ]] && file=jarvis/.env
    value=$(setting "$name" "$file")
    if [ -z "$value" ]; then
      value="$usual (not set)"
    elif [[ ! "$value" =~ ^($allowed)$ ]]; then
      value="not a value it takes"
    fi
    if [ "$name" = JARVIS_EARS ]; then
      files="$files in ears/.env; $name=$value"
    else
      files="$files${files:+, }$name=$value"
    fi
  done
  wake_awk() {
  awk -v mode="$1" -v saved="$counts" -v logNumber="$log_number" -v fromDay="$from_day" -v hours="$hours" -v span="$span" -v files="$files in jarvis/.env." -v now="$now" -v running="$running" '
    function dayOf(seconds,   z, era, doe, yoe, doy, mp, d, m) {
      z = int(seconds / 86400) + 719468
      era = int(z / 146097); doe = z - era * 146097
      yoe = int((doe - int(doe / 1460) + int(doe / 36524) - int(doe / 146096)) / 365)
      doy = doe - (365 * yoe + int(yoe / 4) - int(yoe / 100))
      mp = int((5 * doy + 2) / 153)
      d = doy - int((153 * mp + 2) / 5) + 1
      m = mp < 10 ? mp + 3 : mp - 9
      return (yoe + era * 400 + (m <= 2 ? 1 : 0)) * 10000 + m * 100 + d
    }
    function series(d, code, name, count,   i, row) {
      if (count + 0 < 1) return
      row = d " " logNumber " " code
      for (i = 1; i <= count; i++) row = row " " (values[name, i] + 0)
      print row
    }
    function emit(d,   row, i, j, k, n, who) {
      if (!d) return
      row = d " " logNumber " 0 " (heard + 0) " " (late + 0) " " (unlistened + 0) " " (noise + 0) " " (unstarted + 0) " " (taken + 0) " " (unpressed + 0) " " (pressTaken + 0) " " (starved + 0) " " (back + 0)
      row = row " " (unjudgedVoice + 0) " " (uncheckedVoice + 0) " " (blockedVoice + 0) " " (guestPassed + 0) " " (cutWake + 0) " " (cutSpeech + 0) " " (finished + 0) " " (more + 0) " " (unsure + 0) " " (chat + 0)
      row = row " " (unjudged + 0) " " (reused + 0) " " (lostCut + 0) " " (slowText + 0) " " (gaveUpText + 0) " " (micQuiet + 0) " " (micOpened + 0) " " (micGaveUp + 0) " " (micBack + 0) " " (micLongest + 0)
      for (i = 1; i <= 4; i++) { k = kinds[i]; row = row " " (started[k] + 0) " " (quiet[k] + 0) " " (untaken[k] + 0) " " (off[k] + 0) " " (text[k] + 0) " " (untext[k] + 0) }
      for (i = 1; i <= 3; i++) { k = states[i]; row = row " " (times[k] + 0) " " int(spent[k] + 0) }
      print row " " (noTextRuns + 0) " " (warmFailed + 0) " " (nightShort + 0) " " (nightUnchecked + 0) " " (nightGuests + 0) (marked > 0 ? " " marked : "")
      for (i = 1; i <= 4; i++) {
        k = kinds[i]
        for (j = 1; j <= measured[k]; j++) { values["m1", j] = first[k, j]; values["m2", j] = amount[k, j]; values["m3", j] = pause[k, j] }
        for (j = 1; j <= 3; j++) series(d, (i - 1) * 3 + j, "m" j, measured[k])
      }
      for (i = 1; i <= 13; i++) series(d, 12 + i, kept[i], held[kept[i]])
      n = 0; j = 0
      for (i = 1; i <= namecount; i++) {
        who = names[i]
        for (k = 1; k <= named[who]; k++) {
          if ((who in owned) || who == "the owner") values["v1", ++n] = score["name " who, k]
          else values["v2", ++j] = score["name " who, k]
        }
      }
      series(d, 26, "v1", n)
      series(d, 27, "v2", j)
      for (i = 1; i <= others; i++) values["v3", i] = score["others", i]
      series(d, 28, "v3", others)
      for (i = 1; i <= 4; i++) series(d, 28 + i, timed[i], held[timed[i]])
      for (i = 1; i <= 2; i++) series(d, 32 + i, nights[i], held[nights[i]])
      series(d, 35, "marked run", held["marked run"])
      series(d, 36, "night marked", held["night marked"])
    }
    function clear() {
      heard = late = unlistened = noise = unstarted = taken = unpressed = pressTaken = starved = back = 0
      unjudgedVoice = uncheckedVoice = blockedVoice = guestPassed = cutWake = cutSpeech = finished = more = unsure = chat = 0
      unjudged = reused = lostCut = slowText = gaveUpText = micQuiet = micOpened = micGaveUp = micBack = micLongest = others = namecount = noTextRuns = warmFailed = nightShort = nightUnchecked = nightGuests = marked = 0
      split("", started); split("", quiet); split("", untaken); split("", off); split("", text); split("", untext); split("", times); split("", spent)
      split("", measured); split("", first); split("", amount); split("", pause); split("", held); split("", values)
      split("", named); split("", names); split("", score); split("", owned)
    }
    function roll(edge,   k) {
      for (k in since) { spent[k] += edge - since[k]; since[k] = edge }
      emit(day)
      clear()
    }
    function reach(time,   k, open) {
      while (dayEnd && time >= dayEnd) {
        roll(dayEnd)
        open = 0
        for (k in since) open = 1
        if (!open) dayEnd = 0
        else { day = dayOf(dayEnd); dayEnd += 86400 }
      }
      if (!dayEnd) { day = dayOf(time); dayEnd = time - time % 86400 + 86400 }
    }
    function voice(who, value) {
      if (!(who in named)) { named[who] = 0; names[++namecount] = who }
      named[who]++
      score["name " who, named[who]] = value
    }
    function load(   line, part, n, i, j, k, code) {
      while ((getline line < saved) > 0) {
        if (line !~ /^[0-9]+ [0-9]+ [0-9]+( -?[0-9]+(\.[0-9]+)?)*$/) continue
        n = split(line, part, " ")
        if (part[1] + 0 < fromDay || part[2] == logNumber) continue
        if (!(part[1] in savedDay)) { savedDay[part[1]] = 1; savedDays++ }
        if (!(part[2] in savedLog)) { savedLog[part[2]] = 1; savedLogs++ }
        if (savedFrom == 0 || part[1] + 0 < savedFrom) savedFrom = part[1] + 0
        code = part[3] + 0
        if (code == 0) {
          heard += part[4]; late += part[5]; unlistened += part[6]; noise += part[7]; unstarted += part[8]; taken += part[9]; unpressed += part[10]; pressTaken += part[11]; starved += part[12]; back += part[13]
          unjudgedVoice += part[14]; uncheckedVoice += part[15]; blockedVoice += part[16]; guestPassed += part[17]; cutWake += part[18]; cutSpeech += part[19]; finished += part[20]; more += part[21]; unsure += part[22]; chat += part[23]
          unjudged += part[24]; reused += part[25]; lostCut += part[26]; slowText += part[27]; gaveUpText += part[28]; micQuiet += part[29]; micOpened += part[30]; micGaveUp += part[31]; micBack += part[32]
          if (part[33] + 0 > micLongest) micLongest = part[33] + 0
          for (i = 1; i <= 4; i++) { k = kinds[i]; j = 28 + i * 6; started[k] += part[j]; quiet[k] += part[j + 1]; untaken[k] += part[j + 2]; off[k] += part[j + 3]; text[k] += part[j + 4]; untext[k] += part[j + 5] }
          for (i = 1; i <= 3; i++) { k = states[i]; j = 56 + i * 2; times[k] += part[j]; spent[k] += part[j + 1] }
          noTextRuns += part[64]; warmFailed += part[65]; nightShort += part[66]; nightUnchecked += part[67]; nightGuests += part[68]; marked += part[69]
        } else if (code <= 12) {
          k = kinds[int((code - 1) / 3) + 1]
          j = (code - 1) % 3
          for (i = 4; i <= n; i++) {
            if (j == 0) first[k, ++loaded[code]] = part[i] + 0
            else if (j == 1) amount[k, ++loaded[code]] = part[i] + 0
            else pause[k, ++loaded[code]] = part[i] + 0
          }
        } else if (code <= 25) {
          for (i = 4; i <= n; i++) add(kept[code - 12], part[i] + 0)
        } else if (code == 26) {
          for (i = 4; i <= n; i++) { voice("the owner in earlier logs", part[i] + 0); add("voice all", part[i] + 0); earlierScores++ }
        } else if (code == 27) {
          for (i = 4; i <= n; i++) { voice("another voiceprint in earlier logs", part[i] + 0); add("voice all", part[i] + 0); earlierScores++ }
        } else if (code == 28) {
          for (i = 4; i <= n; i++) { score["others", ++others] = part[i] + 0; add("voice all", part[i] + 0); earlierScores++ }
        } else if (code <= 32) {
          for (i = 4; i <= n; i++) add(timed[code - 28], part[i] + 0)
        } else if (code <= 34) {
          for (i = 4; i <= n; i++) add(nights[code - 32], part[i] + 0)
        } else if (code == 35) {
          for (i = 4; i <= n; i++) add("marked run", part[i] + 0)
        } else if (code == 36) {
          for (i = 4; i <= n; i++) add("night marked", part[i] + 0)
        }
      }
      close(saved)
    }
    BEGIN {
      split("wake follow button other", kinds, " ")
      split("muted failed down", states, " ")
      split("wake spoken speech|wake spoken run|wake noise speech|wake noise run|cut spoken speech|cut spoken run|cut noise speech|cut noise run|false run|real run|behind|quiet|whisper", kept, "|")
      split("run ms|run gap|run after|warm", timed, "|")
      split("night went|night other", nights, "|")
    }
    function epoch(stamp,   y, m, d, era, yoe, doy, seconds) {
      y = substr(stamp, 1, 4) + 0; m = substr(stamp, 6, 2) + 0; d = substr(stamp, 9, 2) + 0
      seconds = substr(stamp, 12, 2) * 3600 + substr(stamp, 15, 2) * 60 + substr(stamp, 18, 2)
      if (m <= 2) y--
      era = int(y / 400); yoe = y - era * 400
      doy = int((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1
      if (match(stamp, /[+-][0-9][0-9]:[0-9][0-9]$/)) seconds -= (substr(stamp, RSTART, 1) "1") * (substr(stamp, RSTART + 1, 2) * 3600 + substr(stamp, RSTART + 4, 2) * 60)
      return (era * 146097 + yoe * 365 + int(yoe / 4) - int(yoe / 100) + doy - 719468) * 86400 + seconds
    }
    /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9][.0-9]*(Z|[+-][0-9][0-9]:[0-9][0-9]) / {
      at = epoch(substr($0, 1, index($0, " ") - 1))
      if (mode == "rows") reach(at)
      if (!stamped) firstAt = at
      stamped = 1
      $0 = substr($0, index($0, " ") + 1); sub(/^ +/, "")
    }
    function begin(k) { if (!(k in since)) { since[k] = at; times[k]++ } }
    function end(k) { if (k in since) { spent[k] += at - since[k]; delete since[k] } }
    /^Ears is ready and muted, / { starts++; end("muted"); end("failed"); end("down"); begin("muted"); sWake = 0; sInterrupt = "off"; sNoise = 0; sRun = 0; sCut = 0 }
    /^The wake word is on: / { sWake = 1 }
    /^Jarvis can be interrupted: ears keeps listening for the wake word while he speaks\.$/ { sInterrupt = "wake" }
    /^Jarvis can be interrupted: ears keeps listening for the wake word, and for any speech, while he speaks\. / { sInterrupt = "speech" }
    /^The noise check is on: / { sNoise = 1; if (/ no unbroken run of [0-9]+ ms of speech /) { sRun = $0; sub(/^.* no unbroken run of /, "", sRun); sub(/ ms .*$/, "", sRun) } }
    /^Cut-ins are checked too: / { sCut = 1 }
    /^Muted(\.|: )/ { end("failed"); begin("muted") }
    /^Unmuted\.$/ { end("muted"); end("failed") }
    /^(The microphone failed: |Recording failed (after|to start))/ { begin("failed") }
    /^The wake word isn.t working: / { if (!("down" in since) && /: it stopped taking the sound it was sent\.$/) starved++; begin("down") }
    /^The wake word is working again\.$/ { end("down"); back++ }
    /^Recording started by the wake word\.$/ { kind = "wake"; started[kind]++ }
    /^Recording started to hear a follow-up\.$/ { kind = "follow"; started[kind]++ }
    /^Recording started by the talk button\.$/ { kind = "button"; started[kind]++ }
    /^Couldn.t record after the talk button: / { unpressed++ }
    /^A Jarvis chat took the talk-button recording\.$/ { pressTaken++ }
    /^Recording started\.$/ { kind = "other"; started[kind]++ }
    /^Heard the wake word\. / { heard++ }
    /^Heard the wake word, but too late to trust/ { late++ }
    /^Heard the wake word while it wasn.t being listened for/ { unlistened++ }
    /^Heard the wake word, but the speech detector heard only / { noise++ }
    /^Couldn.t record after the wake word: / { unstarted++ }
    /^A Jarvis chat took the wake-word recording\.$/ { taken++ }
    /^Recording (stopped|failed) after / && kind != "" {
      cut = 0
      if (/, so it wasn.t sent to Whisper\.$/) quiet[kind]++
      else if (/: no Jarvis chat took it within /) { untaken[kind]++; cut = 1 }
      else if (/^Recording failed after / || /: asked to cancel\.$/ || /: muted\.$/ || /: the switch was flipped while it was recording/) { off[kind]++; cut = 1 }
    }
    /^Speech in it: first heard after [0-9.]+ seconds?, [0-9.]+ seconds? of speech, longest pause between words [0-9.]+ seconds?\.$/ && kind != "" && !cut {
      measured[kind]++
      first[kind, measured[kind]] = $7 + 0
      amount[kind, measured[kind]] = $9 + 0
      pause[kind, measured[kind]] = $17 + 0
    }
    /^Turned into text in / && kind != "" { text[kind]++ }
    /^(Not turned into text|Couldn.t turn it into text): / && kind != "" { untext[kind]++ }
    /^Not turned into text: Whisper heard (only sounds, |no words\.$)/ && kind != "" { text[kind]-- }
    /^Voice: Best score( of [0-9]+ voiceprints?)?: -?[0-9.]+, .* counts as [a-z0-9-]+(, the owner)?\.$/ {
      line = $0
      value = line; sub(/^Voice: Best score( of [0-9]+ voiceprints?)?: /, "", value); sub(/,.*$/, "", value)
      who = line; sub(/^.* counts as /, "", who); sub(/(, the owner)?\.$/, "", who)
      if (!(who in named)) { named[who] = 0; names[++namecount] = who }
      named[who]++
      score["name " who, named[who]] = value + 0
      if (line ~ /, the owner\.$/) owned[who] = 1
    }
    /^Voice: Best score( of [0-9]+ voiceprints?)?: -?[0-9.]+\. .* counts as (the owner|another person).s voiceprint\.$/ {
      line = $0
      value = line; sub(/^Voice: Best score( of [0-9]+ voiceprints?)?: /, "", value); sub(/\. .*$/, "", value)
      who = line ~ / counts as the owner.s voiceprint\.$/ ? "the owner" : "another person\047s voiceprint"
      if (!(who in named)) { named[who] = 0; names[++namecount] = who }
      named[who]++
      score["name " who, named[who]] = value + 0
    }
    /^Voice: Best score( of [0-9]+ voiceprints?)?: -?[0-9.]+\. .* counts as nobody.s voiceprint\.$/ { value = $0; sub(/^Voice: Best score( of [0-9]+ voiceprints?)?: /, "", value); sub(/\. .*$/, "", value); others++; score["others", others] = value + 0 }
    /^Voice: Best score( of [0-9]+ voiceprints?)?: -?[0-9.]+[,.] / {
      value = $0; sub(/^Voice: Best score( of [0-9]+ voiceprints?)?: /, "", value); sub(/[,.] .*$/, "", value)
      add("voice all", value + 0)
      if (/, the owner\.$/ || / counts as the owner.s voiceprint\.$/) add("voice owner", value + 0)
      else if (/ counts as nobody.s voiceprint\.$/) add("voice nobody", value + 0)
      if (match($0, / At the threshold of 0\.[0-9]+, /)) voiceThreshold = substr($0, RSTART + 21, RLENGTH - 23)
    }
    /^The night rule is on: from [0-9][0-9]:[0-9][0-9] to [0-9][0-9]:[0-9][0-9], / { nightHours = $7 " to " substr($9, 1, 5) }
    /^Night rule: the owner.s voice \(score -?[0-9.]+\), so it goes on\.$/ { value = $0; sub(/^.*\(score /, "", value); sub(/\).*$/, "", value); add("night went", value + 0) }
    /^Night rule: ignored, not the owner.s voice \(score -?[0-9.]+\)\.$/ { value = $0; sub(/^.*\(score /, "", value); sub(/\).*$/, "", value); add("night other", value + 0) }
    /^Night rule: ignored, too little speech to judge\.$/ { nightShort++ }
    /^Night rule: ignored, the voice couldn.t be checked\.$/ { nightUnchecked++ }
    /^Night rule: let through, since guests are on\.$/ { nightGuests++ }
    function scoreRange(name,   count, i, j, value) {
      count = held[name] + 0
      if (count == 0) return ""
      for (i = 1; i <= count; i++) {
        value = values[name, i]
        for (j = i - 1; j >= 1 && list[j] > value; j--) list[j + 1] = list[j]
        list[j + 1] = value
      }
      return sprintf(" (scores %.2f to %.2f, median %.2f)", list[1], list[count], median(count))
    }
    /^Voice: (Speech was heard for only|No speech was heard)/ { unjudgedVoice++ }
    /^Voice: couldn.t be checked/ { uncheckedVoice++ }
    /^Not turned into text: the (voice|speech) in it / { blockedVoice++ }
    /^Let through: guests are on/ { guestPassed++ }
    /^It came while Jarvis was speaking, so it cuts in\.$/ { cutWake++ }
    /^Heard speech while Jarvis was speaking\. / { cutSpeech++ }
    /^Judged by your words: finished, / { finished++ }
    /^Judged by your words: more to come, / { more++ }
    /^Judged by your words: unsure, / { unsure++ }
    /^Judged by your words: .*, by a Jarvis chat \(/ { chat++ }
    /^Your words weren.t (judged in time|looked at)/ { unjudged++ }
    /^Turned into text in 0 seconds: the text made while you paused was used\.$/ { reused++ }
    function add(name, value) {
      held[name]++
      values[name, held[name]] = value
    }
    /^Checked the (wake word|cut-in): [0-9]+ ms of speech in the [0-9.]+ seconds before it, [0-9]+ ms in one run in its last second, so it counts as (spoken|a noise)\.$/ {
      line = $0
      what = (line ~ /^Checked the cut-in: /) ? "cut" : "wake"
      verdict = (line ~ / so it counts as spoken\.$/) ? "spoken" : "noise"
      speechMs = line; sub(/^Checked the (wake word|cut-in): /, "", speechMs); sub(/ ms of speech.*$/, "", speechMs)
      runMs = line; sub(/^.* before it, /, "", runMs); sub(/ ms in one run.*$/, "", runMs)
      add(what " " verdict " speech", speechMs + 0)
      add(what " " verdict " run", runMs + 0)
      pending = (what == "wake" && verdict == "spoken")
      pendingRun = runMs + 0
    }
    /^Heard the wake word, but / || /^Heard speech while Jarvis was speaking\. / { pending = 0 }
    /^Recording started( to hear a follow-up| by the talk button)?\.$/ { checked = 0; wordsNow = 0 }
    /^Recording started by the wake word\.$/ { checked = pending; checkedRun = pendingRun; pending = 0; wordsNow = 0 }
    /^Recording stopped after .*, so it wasn.t sent to Whisper\.$/ && checked { add("false run", checkedRun) }
    /^Turned into text in / && checked { add("real run", checkedRun); wordsNow = 1 }
    /^Not turned into text: Whisper heard (only sounds, |no words\.$)/ && wordsNow { held["real run"]--; add("false run", checkedRun); wordsNow = 0 }
    /^Marked as a false wake afterwards: it had led to (words|nothing), (with [0-9]+ ms of speech in one run in its last second|unchecked by the noise check|checked as a cut-in), (voice score -?[0-9.]+|no voice score)(, let through by the night rule)?\.$/ {
      marked++
      if (/ it had led to words, with [0-9]+ ms /) { value = $0; sub(/^.* it had led to words, with /, "", value); sub(/ ms .*$/, "", value); add("marked run", value + 0) }
      if (/, voice score -?[0-9.]+, let through by the night rule\.$/) { value = $0; sub(/^.*, voice score /, "", value); sub(/, let through .*$/, "", value); add("night marked", value + 0) }
    }
    /^The wake word reached ears [0-9]+ ms after its own time\.$/ { add("behind", $6 + 0) }
    /^Heard the wake word, but too late to trust .* It came while Jarvis was speaking, so a cut-in was lost\.$/ { lostCut++ }
    /^Jarvis stopped speaking [0-9]+ ms after the cut-in\.$/ { add("quiet", $4 + 0) }
    /^Turned into text in [0-9.]+ seconds?\.$/ { add("whisper", $5 * 1000) }
    /^Whisper is slow: over / { slowText++ }
    /^Couldn.t turn it into text: Whisper took longer than / { gaveUpText++ }
    /^Whisper run: text in [0-9]+ ms, (the first since ears started|[0-9]+ seconds after the one before ended)\.$/ {
      gap = $7 == "the" ? -1 : $7 + 0
      add("run ms", $5 + 0)
      add("run gap", gap)
      add("run after", gaveUpBefore && gap >= 0 && gap <= 30 ? 1 : 0)
      gaveUpBefore = 0
    }
    /^Whisper run: no text after [0-9]+ ms, / { noTextRuns++; gaveUpBefore = 1 }
    /^Whisper kept warm in [0-9]+ ms, / { add("warm", $5 + 0); gaveUpBefore = 0 }
    /^Whisper wasn.t kept warm: no answer after [0-9]+ ms, / { warmFailed++ }
    /^The microphone has gone quiet: / { micQuiet++ }
    /^Opening the microphone again \(try / { micOpened++ }
    /^Opening the microphone again [0-9]+ times didn.t / { micGaveUp++ }
    /^The microphone is sending sound again, after [0-9.]+ seconds? of none\.$/ { micBack++; if ($8 + 0 > micLongest) micLongest = $8 + 0 }
    function sort(k, which, count,   i, j, value) {
      for (i = 1; i <= count; i++) {
        value = which == "first" ? first[k, i] : which == "amount" ? amount[k, i] : pause[k, i]
        for (j = i - 1; j >= 1 && list[j] > value; j--) list[j + 1] = list[j]
        list[j + 1] = value
      }
    }
    function median(count) {
      return count % 2 == 1 ? list[(count + 1) / 2] : (list[count / 2] + list[count / 2 + 1]) / 2
    }
    function speech(k, name,   count, line) {
      count = measured[k] + 0
      if (count == 0) return sprintf("- Speech in %s: none measured yet.", name)
      sort(k, "first", count)
      line = sprintf("- Speech in %s, from %d with speech (leaving out any cut short): first heard after a median of %.1f s (%.1f to %.1f s)", name, count, median(count), list[1], list[count])
      sort(k, "amount", count)
      line = line sprintf("; a median of %.1f s of speech", median(count))
      sort(k, "pause", count)
      return line sprintf("; longest pause between words a median of %.1f s, at most %.1f s.", median(count), list[count])
    }
    function scores(which, count,   i, j, value) {
      if (count == 0) return ""
      for (i = 1; i <= count; i++) {
        value = score[which, i]
        for (j = i - 1; j >= 1 && list[j] > value; j--) list[j + 1] = list[j]
        list[j + 1] = value
      }
      return sprintf(" (scores %.2f to %.2f, median %.2f)", list[1], list[count], median(count))
    }
    function spread(name,   count, i, j, value) {
      count = held[name] + 0
      if (count == 0) return "none measured"
      for (i = 1; i <= count; i++) {
        value = values[name, i]
        for (j = i - 1; j >= 1 && list[j] > value; j--) list[j + 1] = list[j]
        list[j + 1] = value
      }
      return sprintf("a median of %.0f ms, %d to %d", median(count), list[1], list[count])
    }
    function figures(name) {
      if (held[name " run"] + 0 == 0) return ""
      return sprintf(" (speech in the 1.5 s before it %s; longest unbroken run in its last second %s)", spread(name " speech"), spread(name " run"))
    }
    function runs(name) {
      if (held[name] + 0 == 0) return ""
      return sprintf(" (longest unbroken run %s)", spread(name))
    }
    function outcomes(k) {
      return sprintf("cancelled, muted or failed, %d; turned into text, %d; not turned into text after all, %d.", off[k], text[k], untext[k])
    }
    function duration(seconds) {
      if (seconds < 120) return sprintf("%d seconds", seconds)
      if (seconds < 7200) return sprintf("%d minutes", int(seconds / 60 + 0.5))
      return sprintf("%.1f hours", seconds / 3600)
    }
    function took(k) {
      return (stamped && times[k] > 0 ? ", for " duration(spent[k]) " in all" : "") (still[k] ? ", and still " (k == "down" ? "stopped" : k) " at the end of the log" : "")
    }
    function lastStart(   line) {
      if (!sWake) return "the wake word off, so only the talk button and /talk work"
      if (sInterrupt == "off") line = "the wake word on; interrupting off, so nothing you say reaches Jarvis while he thinks or speaks"
      else if (sInterrupt == "wake") line = "the wake word on; interrupting by \"Hey Jarvis\" only, so a bare \"stop\" isn\047t heard"
      else line = "the wake word on; interrupting by \"Hey Jarvis\" or any speech"
      if (sInterrupt != "off") line = line (sCut ? ", and cut-ins checked" : ", and cut-ins not checked")
      return line "; the noise check " (sNoise ? "on" (sRun ? ", needing an unbroken run of " sRun " ms" : "") : "off")
    }
    function below(name, under,   i, n) {
      for (i = 1; i <= held[name]; i++) if (values[name, i] < under) n++
      return n + 0
    }
    function highest(name,   i, top) {
      for (i = 1; i <= held[name]; i++) if (values[name, i] > top) top = values[name, i]
      return top + 0
    }
    END {
      if (running && stamped) {
        at = now > at ? now : at
        if (mode == "rows") reach(at)
      }
      if (mode == "rows") {
        for (k in since) spent[k] += at - since[k]
        emit(day)
        exit
      }
      for (k in since) {
        still[k] = 1
        if (stamped) spent[k] += at - since[k]
      }
      for (i = 1; i <= 4; i++) for (j = 1; j <= 3; j++) loaded[(i - 1) * 3 + j] = measured[kinds[i]]
      load()
      markedReal = held["marked run"] + 0
      for (i = 1; i <= markedReal; i++) {
        value = values["marked run", i]
        for (j = 1; j <= held["real run"]; j++) {
          if (values["real run", j] != value) continue
          values["real run", j] = values["real run", held["real run"]]
          held["real run"]--
          break
        }
        add("false run", value)
      }
      for (i = 1; i <= 4; i++) {
        if (loaded[i * 3 - 2] != loaded[i * 3 - 1] || loaded[i * 3 - 2] != loaded[i * 3]) continue
        measured[kinds[i]] = loaded[i * 3 - 2]
      }
      print span (stamped ? ", covering " duration(now - firstAt) : "") ":"
      if (savedLogs > 0) printf "- Counted in below, from %s: the counts of %d earlier log%s, saved on %d day%s back to %s.%s What ears last started with, and what was still so at the end, are this log\047s own.\n", saved, savedLogs, savedLogs == 1 ? "" : "s", savedDays, savedDays == 1 ? "" : "s", substr(savedFrom, 1, 4) "-" substr(savedFrom, 5, 2) "-" substr(savedFrom, 7, 2), hours == "" ? "" : sprintf(" Saved days are counted whole, so some of what\047s below can be older than the last %s.", hours == 1 ? "hour" : hours " hours")
      print "- Settings in the files now, each used from that program\047s next start: " files
      if (starts == 0) print "- Ears\047s last start isn\047t in this part of the log, so what it\047s using now can only be read from the files."
      else printf "- Ears started %d times in this log. The last time: %s.\n", starts, lastStart()
      printf "- When ears couldn\047t hear: muted %d times, counting each start%s; the microphone failed %d times%s; the wake-word server stopped %d times, %d of them because it stopped taking the sound it was sent%s, and came back %d times.\n", times["muted"], took("muted"), times["failed"], took("failed"), times["down"], starved, took("down"), back
      printf "- \"Hey Jarvis\" heard: %d. Ignored: %d as too late to trust (or with no usable time), %d that came after ears stopped listening, %d as a noise with no speech in it, like a cough.\n", heard, late, unlistened, noise
      printf "- Wake recordings: %d, and %d that failed to start. A chat took %d, and no chat took %d in time. Of them: no speech in time, so not sent to Whisper (a false wake, or nothing said after it), %d; %s\n", started["wake"], unstarted, taken, untaken["wake"], quiet["wake"], outcomes("wake")
      printf "- Follow-up windows: %d. Of them: no speech in time, %d; %s\n", started["follow"], quiet["follow"], outcomes("follow")
      printf "- Talk-button recordings: %d, and %d that failed to start. A chat took %d, and no chat took %d in time. Of them: no speech in time, so not sent to Whisper, %d; %s\n", started["button"], unpressed, pressTaken, untaken["button"], quiet["button"], outcomes("button")
      printf "- Other recordings (/talk, or ask.js start): %d. Of them: %s\n", started["other"], outcomes("other")
      if (held["whisper"] + slowText + gaveUpText > 0) {
        printf "- Whisper: turned %d recordings into text, in %s. Slow (over 10 seconds, and ears hears at most a second \"Hey Jarvis\" meanwhile): %d. Given up at its limit: %d.\n", held["whisper"], spread("whisper"), slowText, gaveUpText
        limit = int(3 * highest("whisper") / 1000 + 0.999)
        if (limit < 15) limit = 15
        if (gaveUpText > 0) printf "- Suggested EARS_WHISPER_LIMIT: none from these figures, since Whisper was given up on %d times. If there\047s a line for it, raise it or delete it.\n", gaveUpText
        else if (slowText == 0) print "- Suggested: leave EARS_WHISPER_LIMIT off. Whisper was never slow here."
        else if (limit > 60) printf "- Suggested: leave EARS_WHISPER_LIMIT off. Whisper\047s slowest here, %.1f seconds, is too close to its usual minute for a limit to help.\n", highest("whisper") / 1000
        else printf "- Suggested: EARS_WHISPER_LIMIT=%d, about 3 times Whisper\047s slowest here, %.1f seconds.\n", limit, highest("whisper") / 1000
      }
      runCount = held["run ms"] + 0
      if (held["run gap"] + 0 < runCount) runCount = held["run gap"] + 0
      if (held["run after"] + 0 < runCount) runCount = held["run after"] + 0
      if (runCount + noTextRuns > 0) {
        held["run ms"] = runCount
        printf "- Whisper runs timed, the looks at each pause included: %d made text, in %s; %d ended with no text (given up, called off or failed).\n", runCount, spread("run ms"), noTextRuns
      }
      if (runCount > 0) {
        usual = median(runCount)
        split("", slowIn); split("", allIn)
        for (i = 1; i <= runCount; i++) {
          where = values["run gap", i] < 0 ? "first" : values["run after", i] ? "after" : values["run gap", i] >= 300 ? "long" : "rest"
          allIn[where]++
          if (values["run ms", i] > 2 * usual) slowIn[where]++
        }
        printf "- Slow runs, over twice the usual (over %d ms here): %d of the %d that came 5 minutes or more after the run before; %d of the %d within 30 seconds of a run that ended with no text; %d of the %d others.%s\n", 2 * usual, slowIn["long"], allIn["long"], slowIn["after"], allIn["after"], slowIn["rest"], allIn["rest"], (allIn["first"] > 0 ? sprintf(" Left out: %d that were the first after ears started.", allIn["first"]) : "")
        if (held["warm"] > 0) print "- Suggested EARS_KEEP_WARM: nothing from these figures, since Whisper was kept warm for some of them, so long gaps are rare. Compare the slow runs with a report from before it was on."
        else if (runCount < 20 || allIn["long"] < 5) printf "- Suggested EARS_KEEP_WARM: not enough yet. It needs at least 20 timed runs and 5 that came 5 minutes or more after the run before, and has %d and %d.\n", runCount, allIn["long"]
        else if (slowIn["long"] >= 3 && slowIn["long"] * allIn["rest"] >= 2 * slowIn["rest"] * allIn["long"]) printf "- Suggested: EARS_KEEP_WARM=on. Whisper was slow after %d of the %d long gaps and in %d of the %d other runs, so a keep-warm would probably have helped. Why a gap makes it slow is still a guess until the server\047s memory graphs say so.\n", slowIn["long"], allIn["long"], slowIn["rest"], allIn["rest"]
        else printf "- Suggested: leave EARS_KEEP_WARM off. Whisper was slow after %d of the %d long gaps and in %d of the %d other runs, so a keep-warm wouldn\047t have helped here.\n", slowIn["long"], allIn["long"], slowIn["rest"], allIn["rest"]
      }
      if (held["warm"] + warmFailed > 0) printf "- Whisper kept warm: %d times, in %s; it didn\047t answer %d times.\n", held["warm"], spread("warm"), warmFailed
      if (micQuiet > 0) printf "- The microphone went quiet while it was open: %d times, and sound came back %d times (after %.1f seconds at the longest). Ears opened it again %d times, and gave up doing that %d times.\n", micQuiet, micBack, micLongest, micOpened, micGaveUp
      print speech("wake", "wake recordings")
      print speech("follow", "follow-up windows")
      print speech("button", "talk-button recordings")
      matchedAll = 0
      matched = ""
      for (n = 1; n <= namecount; n++) { who = names[n]; matchedAll += named[who]; matched = matched sprintf("%s%s, %d%s; ", who, (who in owned) ? " (the owner)" : "", named[who], scores("name " who, named[who])) }
      if (matchedAll + others + unjudgedVoice + uncheckedVoice > 0) printf "- Voice ID: counted as %snobody, %d%s; too little speech to judge, %d; couldn\047t be checked, %d. Not turned into text because of the voice: %d. Let through because guests were on: %d.\n", matched, others, scores("others", others), unjudgedVoice, uncheckedVoice, blockedVoice, guestPassed
      if (held["voice all"] > 0) {
        count = held["voice all"]
        for (i = 1; i <= count; i++) {
          value = values["voice all", i]
          for (j = i - 1; j >= 1 && list[j] > value; j--) list[j + 1] = list[j]
          list[j + 1] = value
        }
        delete bucket
        for (i = 1; i <= count; i++) { step = int(list[i] * 20 + 1000.000001) - 1000; bucket[step]++ }
        low = int(list[1] * 20 + 1000.000001) - 1000
        high = int(list[count] * 20 + 1000.000001) - 1000
        steps = ""
        for (step = low; step <= high; step++) steps = steps sprintf("%s%.2f to %.2f, %d", step == low ? "" : "; ", step * 0.05, step * 0.05 + 0.04, bucket[step])
        printf "- Voice scores to choose EARS_VOICE_ID_THRESHOLD from, %d of them, each a recording\047s best score against the voiceprints (against yours alone when it\047s the only one), lowest first in steps of 0.05: %s.\n", count, steps
        widest = 0
        for (i = 2; i <= count; i++) if (list[i] - list[i - 1] > widest + 0.000001) { widest = list[i] - list[i - 1]; gapFrom = list[i - 1]; gapTo = list[i]; lower = i - 1 }
        edge = ""
        if (held["voice owner"] > 0 && held["voice nobody"] > 0) {
          lowest = values["voice owner", 1]
          for (i = 2; i <= held["voice owner"]; i++) if (values["voice owner", i] < lowest) lowest = values["voice owner", i]
          edge = sprintf(" At the threshold in this log, %s, the lowest %sthat counted as the owner\047s was %.2f and the highest that counted as nobody\047s was %.2f.%s", voiceThreshold, earlierScores > 0 ? "of this log\047s own " : "", lowest, highest("voice nobody"), earlierScores > 0 ? sprintf(" The other %d scores come from earlier logs, which may have been made with another threshold.", earlierScores) : "")
        }
        if (count < 20) printf "- Suggested EARS_VOICE_ID_THRESHOLD: not enough yet. It needs at least 20 scored recordings, some of them other voices, like the TV or a visitor, and has %d.%s\n", count, edge
        else if (widest < 0.095) printf "- Suggested EARS_VOICE_ID_THRESHOLD: none. The widest gap between neighbouring scores is only %.2f to %.2f, so they don\047t fall into two groups here, and no threshold tells you from other voices on these figures.%s\n", gapFrom, gapTo, edge
        else if (lower < 3 || count - lower < 3) printf "- Suggested EARS_VOICE_ID_THRESHOLD: none yet. The scores sit in one group (%.2f to %.2f, with %d apart from the rest), so there\047s nothing to tell apart: it needs other voices too, like the TV or a visitor, while it observes.%s\n", list[1], list[count], lower < 3 ? lower : count - lower, edge
        else printf "- Suggested EARS_VOICE_ID_THRESHOLD: the report can\047t know who was speaking, so check this against what you remember. The widest gap between neighbouring scores is %.2f to %.2f, with %d below it and %d above. If the ones above were you and the ones below weren\047t, a threshold inside it, like %.2f, tells them apart; try it with bash host/ears.sh voice-check, you first, then another voice.%s\n", gapFrom, gapTo, lower, count - lower, int((gapFrom + gapTo) * 50 + 0.500001) / 100, edge
      }
      nightIgnored = held["night other"] + nightShort + nightUnchecked
      nightAll = held["night went"] + nightIgnored + nightGuests
      if (nightAll > 0 || nightHours != "") {
        printf "- Night rule%s: %d wake recordings ended in the night\047s hours. Went on as the owner\047s voice, %d%s. Ignored, %d: not the owner\047s voice, %d%s; too little speech to judge, %d; couldn\047t be checked, %d. Let through because guests were on: %d.\n", nightHours == "" ? "" : " (" nightHours " at ears\047s last start in this log)", nightAll, held["night went"], scoreRange("night went"), nightIgnored, held["night other"], scoreRange("night other"), nightShort, nightUnchecked, nightGuests
        if (nightIgnored > 0) print "- If one of the ignored was you: a score not far under the threshold means lowering EARS_VOICE_ID_THRESHOLD towards it, or making the voiceprint again from where you sleep; too little speech means saying more after \"Hey Jarvis\". The talk button is never checked."
      }
      if (cutWake + cutSpeech > 0) printf "- Cut-ins while Jarvis was speaking: %d by the wake word, %d by speech (those start a wake recording with no wake word heard).\n", cutWake, cutSpeech
      if (held["wake spoken run"] + held["wake noise run"] > 0) printf "- Noise check on wake words: counted as spoken, %d%s; counted as a noise and ignored, %d%s.\n", held["wake spoken run"], figures("wake spoken"), held["wake noise run"], figures("wake noise")
      if (held["night marked"] > 0) printf "- Marked afterwards as not you: %d of the wakes the night rule let through as the owner\047s voice%s. EARS_VOICE_ID_THRESHOLD above %.2f would have ignored them all at night; check it against your own night scores before raising it.\n", held["night marked"], scoreRange("night marked"), highest("night marked")
      if (marked > 0) printf "- Marked afterwards as false wakes, by saying \"that wasn\047t me\" or with the phone\047s button: %d. %d of them had passed the noise check and led to words, so below they count as false wakes and not as real ones.\n", marked, markedReal
      if (held["real run"] + held["false run"] > 0) {
        printf "- Of the wake words counted as spoken: %d led to words%s; %d led to nothing said, a false wake%s.\n", held["real run"], runs("real run"), held["false run"], runs("false run")
        table = ""
        best = 0
        most = 0
        for (run = 300; run <= 600; run += 100) {
          table = table sprintf("%s%d ignores %d of %d false wakes and loses %d of %d real ones", run == 300 ? "" : "; ", run, below("false run", run), held["false run"], below("real run", run), held["real run"])
          if (below("real run", run) == 0 && below("false run", run) > most) { best = run; most = below("false run", run) }
        }
        print "- What EARS_NOISE_RUN would have done to them: " table "."
        runSet = sRun + 0
        if (starts == 0 && match(files, /EARS_NOISE_RUN=[0-9]+/)) runSet = substr(files, RSTART + 15, RLENGTH - 15) + 0
        if (runSet && (best <= runSet || held["real run"] < 20 || held["false run"] < 3)) printf "- Suggested: keep EARS_NOISE_RUN=%d, as it is now. %d wake words here were ignored as noises, and these figures don\047t show another number doing better.\n", runSet, held["wake noise run"]
        else if (held["real run"] < 20 || held["false run"] < 3) printf "- Suggested EARS_NOISE_RUN: not enough yet. It needs at least 20 wake words that led to words and 3 false wakes, and has %d and %d.\n", held["real run"], held["false run"]
        else if (best == 0) print "- Suggested: leave EARS_NOISE_RUN off. None of 300 to 600 would have ignored a false wake here without losing a real one."
        else printf "- Suggested: EARS_NOISE_RUN=%d, the lowest that ignores %d of the %d false wakes here and loses no real one.\n", best, most, held["false run"]
      }
      if (held["cut spoken run"] + held["cut noise run"] > 0) printf "- Noise check on cut-ins while Jarvis was speaking: counted as spoken, %d%s; counted as a noise, so he wasn\047t interrupted, %d%s.\n", held["cut spoken run"], figures("cut spoken"), held["cut noise run"], figures("cut noise")
      if (held["cut spoken run"] >= 5 && held["cut noise run"] == 0) printf "- All %d cut-ins checked counted as spoken. If some of them were really coughs, the microphone hears Jarvis, so EARS_INTERRUPT_CHECK can\047t help: switch it off.\n", held["cut spoken run"]
      if (held["behind"] + lostCut > 0) printf "- How long \"Hey Jarvis\" took to reach ears after it was said, for the %d taken: %s. Ignored as too late while Jarvis was speaking, so a cut-in was lost: %d.\n", held["behind"], spread("behind"), lostCut
      if (held["quiet"] > 0) printf "- After a cut-in, Jarvis stopped speaking in %s, from %d timed.\n", spread("quiet"), held["quiet"]
      if (finished + more + unsure + unjudged > 0) printf "- Judged by your words: finished, %d; more to come, %d; unsure, %d; not judged, %d. A Jarvis chat gave the answer for %d of them. The text made at a pause was used for %d, so Whisper wasn\047t asked again.\n", finished, more, unsure, unjudged, chat, reused
    }'
  }
  if [ "$1" = wake-report ]; then
    wake_awk report <<< "$log"
    if [ -n "$hours" ]; then
      whole=$(docker compose logs -t --no-log-prefix ears 2> /dev/null) || whole=""
    else
      whole=$log
    fi
  fi
  rows=""
  [ "$log_number" -gt 0 ] && rows=$(wake_awk rows <<< "$whole")
  if [ -z "$rows" ]; then
    [ "$1" = wake-save ] && echo "Ears's log has nothing to count yet, so nothing was saved."
    exit 0
  fi
  part=""
  if ! { mkdir -p ears/report && chmod 700 ears/report && part=$(umask 077 && mktemp ears/report/.counts.XXXXXX) && awk -v keep="$(date -u -d "@$((now - 31 * 86400))" +%Y%m%d)" '
    !/^[0-9]+ [0-9]+ [0-9]+( -?[0-9]+(\.[0-9]+)?)*$/ || $1 + 0 < keep { next }
    {
      key = $1 " " $2 " " $3
      if (!(key in row)) { row[key] = $0; next }
      if ($3 == 0) {
        n = split(row[key], old, " ")
        line = key
        for (i = 4; i <= (NF > n ? NF : n); i++) line = line " " ($i + 0 > old[i] + 0 ? $i + 0 : old[i] + 0)
        row[key] = line
      } else if (NF >= split(row[key], old, " ")) row[key] = $0
    }
    END { for (key in row) print row[key] }' "$([ -f "$counts" ] && echo "$counts" || echo /dev/null)" - <<< "$rows" | sort -n -k1,1 -k2,2 -k3,3 > "$part" && [ -s "$part" ] && mv -f "$part" "$counts"; }; then
    [ -n "$part" ] && rm -f "$part"
    echo "Couldn't save the wake report's counts in $counts, so they go when ears's log next starts again from empty." >&2
    [ "$1" = wake-save ] && exit 1
    exit 0
  fi
  [ "$1" = wake-save ] && echo "Saved the wake report's counts up to now in $counts: $(cut -d ' ' -f 1 "$counts" | sort -u | wc -l) days, numbers only."
  exit 0
fi

if [ "$1" = mic-test ]; then
  if [ ! -t 0 ]; then
    echo "mic-test records the room, so it only runs from a terminal someone is typing in, not from a script or an AI tool." >&2
    exit 1
  fi
  wait_for=${2:-0}
  every=
  if [ "${2-}" = channels ]; then
    every=1
    wait_for=${3:-0}
  fi
  if [[ ! "$wait_for" =~ ^[0-9]{1,2}$ ]] || [ "$((10#$wait_for))" -gt 60 ]; then
    echo "The wait is $wait_for, but it must be a whole number of seconds from 0 to 60, like 10 to give you time to move away from the server." >&2
    exit 1
  fi
  card=$(mic_card) || exit 1
  read -r number group <<< "$card"
  mic_channel "$number" || [ -n "$every" ] || exit 1
  if [ -n "$every" ]; then
    count=$(card_channels "$number") || exit 1
    echo "Getting ears's image ready..."
    docker build -q -t home-hub-ears ears > /dev/null || exit 1
    ears_muted || exit 1
    echo "It records all $count of sound card $number's channels at once and gives each one's figures. Nothing is played back."
    export EARS_MIC_LEVEL EARS_MIC_CONTROL EARS_MIC_BOOST EARS_MIC_BOOST_CONTROL EARS_WAKE_END EARS_WAKE_PAUSE EARS_MIC_TEST_WAIT EARS_MIC_TEST_CHANNELS
    EARS_MIC_LEVEL=$(setting EARS_MIC_LEVEL)
    EARS_MIC_CONTROL=$(setting EARS_MIC_CONTROL)
    EARS_MIC_BOOST=$(setting EARS_MIC_BOOST)
    EARS_MIC_BOOST_CONTROL=$(setting EARS_MIC_BOOST_CONTROL)
    EARS_WAKE_END=$(setting EARS_WAKE_END)
    EARS_WAKE_PAUSE=$(setting EARS_WAKE_PAUSE)
    EARS_MIC_TEST_WAIT=$((10#$wait_for))
    EARS_MIC_TEST_CHANNELS=$count
    docker run "${hardened[@]}" --group-add "$group" --device "/dev/snd/controlC$number:/dev/snd/controlC$number:rw" --device "/dev/snd/pcmC${number}D0c:/dev/snd/pcmC${number}D0c:rw" -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT -e EARS_MIC_TEST_CHANNELS "${channel_args[@]}" home-hub-ears node dist/mic-test-run.js || exit $?
    echo "Done. Run it again from somewhere else to compare."
    exit 0
  fi
  card=$(card_of JARVIS_SOUND_CARD jarvis/.env p "the speakers' name" speakers) || exit 1
  read -r speakers speakers_group <<< "$card"
  volume=$(setting JARVIS_VOLUME jarvis/.env)
  volume=${volume:-80}
  if [[ ! "$volume" =~ ^[0-9]{1,3}$ ]] || [ "$((10#$volume))" -gt 100 ]; then
    echo "JARVIS_VOLUME in jarvis/.env must be a whole number from 0 to 100, like 80. $not_shown" >&2
    exit 1
  fi
  volume=$((10#$volume))
  switch_to=unmute
  [ "$volume" -eq 0 ] && switch_to=mute
  echo "Getting ears's and Jarvis's images ready..."
  docker build -q -t home-hub-ears ears > /dev/null || exit 1
  docker build -q -t home-hub-jarvis jarvis > /dev/null || exit 1
  ears_muted || exit 1
  echo "When it's done, it plays the recording back on sound card $speakers's speakers."
  export EARS_MIC_LEVEL EARS_MIC_CONTROL EARS_MIC_BOOST EARS_MIC_BOOST_CONTROL EARS_WAKE_END EARS_WAKE_PAUSE EARS_MIC_TEST_WAIT
  EARS_MIC_LEVEL=$(setting EARS_MIC_LEVEL)
  EARS_MIC_CONTROL=$(setting EARS_MIC_CONTROL)
  EARS_MIC_BOOST=$(setting EARS_MIC_BOOST)
  EARS_MIC_BOOST_CONTROL=$(setting EARS_MIC_BOOST_CONTROL)
  EARS_WAKE_END=$(setting EARS_WAKE_END)
  EARS_WAKE_PAUSE=$(setting EARS_WAKE_PAUSE)
  EARS_MIC_TEST_WAIT=$((10#$wait_for))
  interrupted=
  trap 'interrupted=1' INT
  docker run "${hardened[@]}" --group-add "$group" --device "/dev/snd/controlC$number:/dev/snd/controlC$number:rw" --device "/dev/snd/pcmC${number}D0c:/dev/snd/pcmC${number}D0c:rw" -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_WAKE_END -e EARS_WAKE_PAUSE -e EARS_MIC_TEST_WAIT "${channel_args[@]}" home-hub-ears node dist/mic-test-run.js | play_back
  codes=("${PIPESTATUS[@]}")
  if [ -n "$interrupted" ]; then
    trap - INT
    kill -INT "$$"
  fi
  if [ "${codes[1]}" -ne 0 ] && [ "${codes[1]}" -ne 3 ]; then
    exit "${codes[1]}"
  fi
  if [ "${codes[0]}" -ne 0 ]; then
    exit "${codes[0]}"
  fi
  if [ "${codes[1]}" -eq 3 ]; then
    echo "The check ended without sending any sound, so nothing was played." >&2
    exit 1
  fi
  echo "Done. Run it again from somewhere else to compare."
  exit 0
fi

if [ "$1" = voice-list ]; then
  owner=$(voice_owner) || exit 1
  found=0
  for file in ears/voice/*.json; do
    [ -f "$file" ] || continue
    name=$(basename "$file" .json)
    [[ "$name" =~ ^[a-z0-9-]{1,20}$ ]] || continue
    found=$((found + 1))
    made=$(grep -o '"made":"[0-9T:.Z-]*"' "$file" 2> /dev/null | head -n 1 | cut -d'"' -f4)
    clips=$(grep -o '"clips":[0-9]*' "$file" 2> /dev/null | head -n 1 | cut -d: -f2)
    if [ -z "$made" ] || [ -z "$clips" ]; then
      echo "$name: not one ears made (make it again with bash host/ears.sh voice-enrol $name)"
    else
      echo "$name: made ${made:0:10} from $clips clips$([ "$name" = "$owner" ] && echo ", the owner (EARS_VOICE_OWNER)")"
    fi
  done
  if [ "$found" -eq 0 ]; then
    echo "No voiceprints yet. Make the owner's with bash host/ears.sh voice-enrol, and someone else's with bash host/ears.sh voice-enrol <name>."
  elif [ ! -f "ears/voice/$owner.json" ]; then
    echo "There's no voiceprint for the owner, $owner, so voice ID won't start until there is: bash host/ears.sh voice-enrol"
  fi
  exit 0
fi

if [ "$1" = voice-forget ]; then
  plain_name "$2" || exit 1
  if [ ! -t 0 ]; then
    echo "voice-forget deletes a voiceprint, so it only runs from a terminal someone is typing in, to answer its question." >&2
    exit 1
  fi
  if [ ! -f "ears/voice/$2.json" ]; then
    echo "There's no voiceprint called $2. bash host/ears.sh voice-list shows them." >&2
    exit 1
  fi
  owner=$(voice_owner) || exit 1
  note=""
  [ "$2" = "$owner" ] && note=" It's the owner's, so voice ID won't start without it until you make a new one."
  read -r -p "Delete $2's voiceprint, ears/voice/$2.json?$note It can't be undone. [y/N] " answer || answer=""
  if [ "$answer" != y ] && [ "$answer" != Y ]; then
    echo "Kept $2's voiceprint."
    exit 0
  fi
  rm -f "ears/voice/$2.json" || exit 1
  echo "Deleted $2's voiceprint. If ears is running with voice ID, restart it with bash host/ears.sh start so it stops using it."
  exit 0
fi

if [ "$1" = hear-test ]; then
  if [ ! -t 0 ]; then
    echo "hear-test records the room, so it only runs from a terminal someone is typing in, not from a script or an AI tool." >&2
    exit 1
  fi
  card=$(mic_card) || exit 1
  read -r number group <<< "$card"
  mic_channel "$number" || exit 1
  network=$(docker ps --filter name=^whisper$ --filter health=healthy --format '{{.Networks}}' 2> /dev/null | tr ',' '\n' | grep -m 1 '_ears$')
  if [ -z "$network" ]; then
    echo "Whisper isn't running and healthy, so nothing would hear the recordings. Start ears with bash host/ears.sh start, mute it with bash host/ears.sh mute, then run this again." >&2
    exit 1
  fi
  echo "Getting ears's image ready..."
  docker build -q -t home-hub-ears ears > /dev/null || exit 1
  ears_muted || exit 1
  export EARS_MIC_LEVEL EARS_MIC_CONTROL EARS_MIC_BOOST EARS_MIC_BOOST_CONTROL
  EARS_MIC_LEVEL=$(setting EARS_MIC_LEVEL)
  EARS_MIC_CONTROL=$(setting EARS_MIC_CONTROL)
  EARS_MIC_BOOST=$(setting EARS_MIC_BOOST)
  EARS_MIC_BOOST_CONTROL=$(setting EARS_MIC_BOOST_CONTROL)
  sentences=()
  if [ -f ears/hear-test.txt ]; then
    sentences=(--mount "type=bind,source=$PWD/ears/hear-test.txt,target=/sentences/hear-test.txt,readonly")
    echo "Using your sentences in ears/hear-test.txt."
  else
    echo "Using the built-in sentences. Put your own in ears/hear-test.txt, one on each line, to test your words."
  fi
  exec docker run --rm --init --log-driver none --network "$network" --cap-drop ALL --security-opt no-new-privileges -it --group-add "$group" --device "/dev/snd/controlC$number:/dev/snd/controlC$number:rw" --device "/dev/snd/pcmC${number}D0c:/dev/snd/pcmC${number}D0c:rw" -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL "${channel_args[@]}" "${sentences[@]}" home-hub-ears node dist/hear-test-run.js
fi

if [ "$1" = voice-enrol ] || [ "$1" = voice-check ]; then
  if [ ! -t 0 ]; then
    echo "$1 records the room, so it only runs from a terminal someone is typing in, not from a script or an AI tool." >&2
    exit 1
  fi
  owner=$(voice_owner) || exit 1
  target=$owner
  wait_for=0
  if [ "$1" = voice-enrol ] && [ $# -eq 2 ]; then
    plain_name "$2" || exit 1
    target=$2
  elif [ "$1" = voice-check ]; then
    wait_for=${2:-0}
  fi
  if [[ ! "$wait_for" =~ ^[0-9]{1,2}$ ]] || [ "$((10#$wait_for))" -gt 60 ]; then
    echo "The wait is $wait_for, but it must be a whole number of seconds from 0 to 60, like 10 to give you time to get where you'll talk from." >&2
    exit 1
  fi
  if [ "$1" = voice-check ] && [ ! -f "ears/voice/$owner.json" ]; then
    if [ "$owner" = voiceprint ]; then echo "There's no voiceprint yet: make one with bash host/ears.sh voice-enrol" >&2; else echo "There's no voiceprint for the owner, $owner, yet: make one with bash host/ears.sh voice-enrol" >&2; fi
    exit 1
  fi
  card=$(mic_card) || exit 1
  read -r number group <<< "$card"
  mic_channel "$number" || exit 1
  echo "Getting ears's image ready..."
  docker build -q -t home-hub-ears ears > /dev/null || exit 1
  ears_muted || exit 1
  export EARS_MIC_LEVEL EARS_MIC_CONTROL EARS_MIC_BOOST EARS_MIC_BOOST_CONTROL EARS_VOICE_ID_THRESHOLD EARS_VOICE_CHECK_WAIT EARS_VOICE_OWNER
  EARS_VOICE_OWNER=$owner
  EARS_MIC_LEVEL=$(setting EARS_MIC_LEVEL)
  EARS_MIC_CONTROL=$(setting EARS_MIC_CONTROL)
  EARS_MIC_BOOST=$(setting EARS_MIC_BOOST)
  EARS_MIC_BOOST_CONTROL=$(setting EARS_MIC_BOOST_CONTROL)
  EARS_VOICE_ID_THRESHOLD=$(setting EARS_VOICE_ID_THRESHOLD)
  EARS_VOICE_CHECK_WAIT=$((10#$wait_for))
  microphone=(--group-add "$group" --device "/dev/snd/controlC$number:/dev/snd/controlC$number:rw" --device "/dev/snd/pcmC${number}D0c:/dev/snd/pcmC${number}D0c:rw" -e EARS_MIC_LEVEL -e EARS_MIC_CONTROL -e EARS_MIC_BOOST -e EARS_MIC_BOOST_CONTROL -e EARS_VOICE_ID_THRESHOLD "${channel_args[@]}")
  if [ "$1" = voice-check ]; then
    exec docker run "${hardened[@]}" --user "$(id -u):$(id -g)" "${microphone[@]}" -e EARS_VOICE_CHECK_WAIT -e EARS_VOICE_OWNER --mount "type=bind,source=$PWD/ears/voice,target=/voice,readonly" home-hub-ears node dist/voice-check-run.js
  fi
  had=
  [ -f "ears/voice/$target.json" ] && had=1
  interrupted=
  trap 'interrupted=1' INT
  docker run "${hardened[@]}" "${microphone[@]}" home-hub-ears node dist/voice-enrol-run.js | save_voiceprint "$target"
  codes=("${PIPESTATUS[@]}")
  if [ -n "$interrupted" ]; then
    trap - INT
    kill -INT "$$"
  fi
  if [ "${codes[0]}" -ne 0 ]; then
    exit "${codes[0]}"
  fi
  if [ "${codes[1]}" -eq 3 ]; then
    echo "The enrolment ended without sending a voiceprint, so nothing was saved." >&2
    exit 1
  fi
  if [ "${codes[1]}" -ne 0 ]; then
    exit "${codes[1]}"
  fi
  whose="your"
  [ "$target" = "$owner" ] || whose="$target's"
  if [ -n "$had" ]; then
    echo "Saved $whose new voiceprint in ears/voice/$target.json, in place of the old one. Only you can read it, and git ignores it."
  else
    echo "Saved $whose voiceprint in ears/voice/$target.json. Only you can read it, and git ignores it."
  fi
  [ "$target" = "$owner" ] || echo "A voiceprint is biometric data about $target: keep it only while they know and agree, and delete it with bash host/ears.sh voice-forget $target."
  echo "Try it with bash host/ears.sh voice-check."
  exit 0
fi

whisper_model=base-int8
whisper_files=(config.json model.bin vocabulary.txt tokenizer.json)
whisper_sizes=(2020 79120341 459861 2480466)
whisper_model_sha256=ae13f74db4d23c2746863880e87f15bf780bd2ee0a8b9c7dd967b9343a227081

model_ready() {
  local index
  for index in "${!whisper_files[@]}"; do
    [ "$(stat -c %s "whisper/models/$whisper_model/${whisper_files[$index]}" 2> /dev/null)" = "${whisper_sizes[$index]}" ] || return 1
  done
}

whisper_url() {
  if [ "$1" = tokenizer.json ]; then
    echo "https://huggingface.co/openai/whisper-tiny/resolve/169d4a4341b33bc18d8881c4b69c2e104e1cc0af/tokenizer.json"
  else
    echo "https://huggingface.co/rhasspy/faster-whisper-base-int8/resolve/a9667415b1b62cc5f4bab65ec7a50f2f4035f7f4/$1"
  fi
}

if [ "$1" = whisper-model ]; then
  if [ -d "whisper/models/$whisper_model" ]; then
    if model_ready; then
      echo "Whisper's model is already in whisper/models/$whisper_model. To download it again, remove that folder first."
      exit 0
    fi
    echo "whisper/models/$whisper_model is there but isn't the whole model. Remove that folder, then run this again." >&2
    exit 1
  fi
  mkdir -p whisper/models || exit 1
  part=$(mktemp -d whisper/models/.download.XXXXXX) || exit 1
  trap 'rm -rf "$part"' EXIT
  echo "Downloading Whisper's $whisper_model model from Hugging Face..."
  for index in "${!whisper_files[@]}"; do
    file=${whisper_files[$index]}
    url=$(whisper_url "$file")
    if ! curl -fsS -L --proto =https --proto-redir =https -m 600 -o "$part/$file" "$url"; then
      echo "Couldn't download $file from $url. Check the server can reach Hugging Face." >&2
      exit 1
    fi
    size=$(stat -c %s "$part/$file")
    if [ "$size" != "${whisper_sizes[$index]}" ]; then
      echo "$file came back as $size bytes, not the ${whisper_sizes[$index]} it should be, so nothing was saved." >&2
      exit 1
    fi
  done
  if [ "$(sha256sum "$part/model.bin" | cut -d ' ' -f 1)" != "$whisper_model_sha256" ]; then
    echo "model.bin isn't the file Hugging Face lists for this model, so nothing was saved." >&2
    exit 1
  fi
  chmod 755 "$part" && chmod 644 "$part"/* && mv "$part" "whisper/models/$whisper_model" || exit 1
  echo "Saved Whisper's $whisper_model model in whisper/models/$whisper_model."
  exit 0
fi

if [ "$1" = start ]; then
  if [ ! -d "whisper/models/$whisper_model" ]; then
    echo "Whisper's model isn't in whisper/models yet. Download it once with: bash host/ears.sh whisper-model" >&2
    exit 1
  fi
  if ! model_ready; then
    echo "whisper/models/$whisper_model isn't the whole model. Remove that folder, then run: bash host/ears.sh whisper-model" >&2
    exit 1
  fi
  microphone=$(setting EARS_MICROPHONE)
  wake=$(setting EARS_WAKE)
  services=(ears)
  with_card="and Whisper"
  without_card=" and Whisper"
  if [ "$wake" = on ]; then
    if [ -z "$microphone" ]; then
      echo "EARS_WAKE is on, but EARS_MICROPHONE isn't set in ears/.env, so there's nothing to listen with. Set EARS_MICROPHONE=card, or pretend to try it out." >&2
      exit 1
    fi
    threshold=$(setting EARS_WAKE_THRESHOLD)
    threshold=${threshold:-0.5}
    if [[ ! "$threshold" =~ ^0\.[0-9]{1,3}$ ]] || [[ "$threshold" =~ ^0\.0+$ ]]; then
      wrong_value EARS_WAKE_THRESHOLD "$threshold" "a number above 0 and below 1, with up to 3 decimal places, like 0.5 or 0.65"
      exit 1
    fi
    export WAKE_THRESHOLD="$threshold"
    services+=(openwakeword)
    with_card="Whisper, and openWakeWord at threshold $threshold"
    without_card=", Whisper and openWakeWord at threshold $threshold"
  elif [ -n "$wake" ] && [ "$wake" != off ]; then
    wrong_value EARS_WAKE "$wake" "on or off"
    exit 1
  fi
  voice=$(setting EARS_VOICE_ID)
  voice_file=()
  if [ "$voice" = observe ] || [ "$voice" = require ]; then
    owner=$(voice_owner) || exit 1
    if [ ! -f "ears/voice/$owner.json" ]; then
      if [ "$owner" = voiceprint ]; then echo "EARS_VOICE_ID is $voice in ears/.env, but there's no voiceprint yet. Make one with: bash host/ears.sh voice-enrol" >&2; else echo "EARS_VOICE_ID is $voice in ears/.env, but there's no voiceprint for the owner, $owner, yet. Make one with: bash host/ears.sh voice-enrol" >&2; fi
      exit 1
    fi
    voice_file=(-f compose/docker-compose.voice.yaml)
    with_card="$with_card, with your voiceprint"
    without_card="$without_card, with your voiceprint"
  elif [ -n "$voice" ] && [ "$voice" != off ]; then
    wrong_value EARS_VOICE_ID "$voice" "off, observe or require"
    exit 1
  fi
  night=$(setting EARS_NIGHT_VOICE)
  if [ -n "$night" ] && [ "$night" != off ]; then
    if [[ ! "$night" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || [ "${night%-*}" = "${night#*-}" ]; then
      wrong_value EARS_NIGHT_VOICE "$night" "off, or the night's hours on a 24-hour clock in London time, from-to, like 23:00-07:00"
      exit 1
    fi
    if [ "$voice" != observe ] && [ "$voice" != require ]; then
      echo "EARS_NIGHT_VOICE is set in ears/.env, but it's voice ID that tells whose voice it is, so it needs EARS_VOICE_ID=observe (or require) and a voiceprint too. Set that, or take the EARS_NIGHT_VOICE line out." >&2
      exit 1
    fi
    with_card="$with_card, and the night rule from ${night%-*} to ${night#*-}"
    without_card="$without_card, and the night rule from ${night%-*} to ${night#*-}"
  fi
  if [ "$microphone" = card ]; then
    card=$(mic_card) || exit 1
    read -r number group <<< "$card"
    mic_channel "$number" || exit 1
    if [ ${#channel_args[@]} -gt 0 ]; then
      export MIC_CARD_CHANNELS="$EARS_MIC_CHANNELS"
      with_card="taking channel $EARS_MIC_CHANNEL of its $EARS_MIC_CHANNELS, $with_card"
    fi
    bash host/ears.sh wake-save > /dev/null
    echo "Starting ears with sound card $number's microphone, $with_card..."
    MIC_CARD_NUMBER="$number" AUDIO_GROUP_ID="$group" exec docker compose -f docker-compose.yaml -f compose/docker-compose.mic.yaml "${voice_file[@]}" up -d --build --wait "${services[@]}"
  fi
  bash host/ears.sh wake-save > /dev/null
  echo "Starting ears$without_card..."
  if [ ${#voice_file[@]} -gt 0 ]; then
    exec docker compose -f docker-compose.yaml "${voice_file[@]}" up -d --build --wait "${services[@]}"
  fi
  exec docker compose up -d --build --wait "${services[@]}"
fi

if [ "$1" = stop ]; then
  echo "Ears's wake report up to now, since its log can start again from empty when it's next started:"
  bash host/ears.sh wake-report
  exec docker compose stop ears whisper openwakeword
fi

locked_down() {
  local key reply
  [ "$(setting LOCKDOWN api/.env)" = on ] || return 1
  key=$(setting API_TOKEN api/.env)
  [ -n "$key" ] || return 0
  reply=$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS --max-time 5 -H @- -H "Host: api.home" "http://localhost/lockdown" 2> /dev/null) || return 0
  [[ "$reply" == *'"locked":false'* ]] && return 1
  return 0
}

unsure=""
if [ "$1" = mute ]; then
  says=muted
else
  if ! running=$(docker compose ps --status running --quiet ears 2> /dev/null); then
    unsure=1
  elif [ -z "$running" ]; then
    echo "Ears isn't running, so there's nothing to unmute, and nothing was changed. Start it with bash host/ears.sh start, then unmute it. If it won't stay up, docker compose logs --tail 20 ears says why." >&2
    exit 1
  fi
  if locked_down; then
    echo "The hub is locked down, or couldn't say it isn't, so the room mic stays muted. Undo the lockdown from your phone first." >&2
    exit 1
  fi
  says="unmuted $(date +%s%N)"
fi

part=""
if ! { mkdir -p ears/switch && part=$(mktemp ears/switch/.mute.XXXXXX) && printf '%s\n' "$says" > "$part" && chmod 644 "$part" && mv -f "$part" ears/switch/mute; }; then
  [ -n "$part" ] && rm -f "$part"
  if [ ! -d ears/switch ]; then
    echo "Couldn't make the folder ears/switch, so nothing was written. Ears won't start without it." >&2
    exit 1
  fi
  if [ "$1" = unmute ]; then
    echo "Couldn't write ears/switch/mute, so nothing changed." >&2
    exit 1
  fi
  if rm -f ears/switch/mute 2> /dev/null && [ ! -e ears/switch/mute ]; then
    echo "Couldn't write ears/switch/mute, so it was removed instead. Ears counts a missing switch as muted, and ends any recording within about a second."
    exit 0
  fi
  echo "Couldn't write or remove ears/switch/mute, so ears may still be unmuted. Stop it with: docker compose stop ears" >&2
  exit 1
fi

if [ "$1" = mute ]; then
  echo "Muted. Ears ends any recording within about a second, and records nothing until it's unmuted."
else
  echo "Unmuted. Ears notices within a second. If ears restarts, it comes back muted and needs this again."
  [ -n "$unsure" ] && echo "Docker couldn't say whether ears is running, though. If he doesn't hear you, docker compose ps ears shows it." >&2
  exit 0
fi
