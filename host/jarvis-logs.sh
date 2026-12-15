#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

usage="Usage: bash host/jarvis-logs.sh [hours back, 1 to 720, default 24] [--words]"
hours=24
words=off
seen_hours=no
for arg in "$@"; do
  if [ "$arg" = --words ] && [ "$words" = off ]; then
    words=on
  elif [[ "$arg" =~ ^[1-9][0-9]{0,2}$ ]] && [ "$arg" -le 720 ] && [ "$seen_hours" = no ]; then
    hours=$arg
    seen_hours=yes
  else
    echo "$usage" >&2
    exit 1
  fi
done

folder=jarvis-logs
out=$folder/logs-for-claude.txt
numbers_dir=$folder/hearing
numbers=$numbers_dir/numbers.txt
node_image=node:26-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216
hearing_names="JARVIS_EARS JARVIS_FOLLOW_UP JARVIS_NO_FOLLOW_AFTER_FULL JARVIS_CONVERSATION JARVIS_TURN_CHECK JARVIS_INTERRUPT JARVIS_VOICES JARVIS_CAREFUL_HEARING JARVIS_WAKE_WHY"
shown_values='on|off|wake|push|speech|silero|loudness|observe|require|card|pretend|beeps|answer|ignore|[0-9]{1,6}(\.[0-9]{1,4})?|([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-3]):[0-5][0-9]'
answer_keys="questions wake follow button talk phone typed failed full owner known unknown shortReplies recordedCount recordedMedianMs recordedMaxMs textCount textMedianMs textMaxMs textSlow"
answers_shape="^answers [0-9]{4}-[0-9]{2}-[0-9]{2}$(printf ' %s=[0-9]{1,9}' $answer_keys)\$"

for place in "$folder" "$numbers_dir" "$out" "$numbers"; do
  if [ -L "$place" ]; then
    echo "$place is a link, and this never writes through one. Nothing was written." >&2
    exit 1
  fi
done
for place in jarvis jarvis/data; do
  if [ -L "$place" ]; then
    echo "$place is a link, and this never reads through one. Nothing was written." >&2
    exit 1
  fi
done
if [ ! -d jarvis/data ]; then
  echo "There's no jarvis/data folder here, so Jarvis hasn't run from this folder yet. Nothing was written." >&2
  exit 1
fi
here=$(pwd -P)
if ! data_id=$(stat -c %d:%i jarvis/data); then
  echo "Couldn't look at jarvis/data. Nothing was written." >&2
  exit 1
fi

umask 077
now=$(date +%s)
since=$((now - hours * 3600))
if ! mkdir -p "$numbers_dir" || ! chmod 700 "$folder" "$numbers_dir" || ! part=$(mktemp "$folder/.logs-for-claude.XXXXXX") || ! numbers_part=$(mktemp "$numbers_dir/.numbers.XXXXXX"); then
  [ -n "${part-}" ] && rm -f "$part"
  echo "Couldn't make the files in $folder. Nothing was written." >&2
  exit 1
fi
trap 'rm -f "$part" "$numbers_part"' EXIT

settings() {
  local file=$1 text line name value
  [ -f "$file" ] || return 0
  text=$(timeout 5 head -c 65536 -- "$file" 2> /dev/null | tr -d '\0')
  while IFS= read -r line || [ -n "$line" ]; do
    [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Z][A-Z0-9_]{2,40})[[:space:]]*=(.*)$ ]] || continue
    name=${BASH_REMATCH[2]}
    value=${BASH_REMATCH[3]}
    if [[ "$name" == EARS_* ]] && [ "$file" = ears/.env ]; then :
    elif [ "$file" = jarvis/.env ] && [[ " $hearing_names " == *" $name "* ]]; then :
    else continue; fi
    [[ "$name" =~ TOKEN|KEY|SECRET|PASSWORD ]] && continue
    value=${value#"${value%%[![:space:]]*}"}
    value=${value%"${value##*[![:space:]]}"}
    if [[ "$value" =~ ^\"(.*)\"$ ]] || [[ "$value" =~ ^\'(.*)\'$ ]]; then value=${BASH_REMATCH[1]}; fi
    if [[ "$value" =~ ^($shown_values)$ ]]; then
      echo "setting $name $value"
    else
      echo "unshown $name"
    fi
  done <<< "$text"
}

node_run() {
  timeout --kill-after=10 60 docker run --rm -i --init --network none --log-driver none --cap-drop ALL --security-opt no-new-privileges --memory 256m -u node --mount "type=bind,source=$here/host/jarvis-logs.mjs,target=/host/jarvis-logs.mjs,readonly" "$@"
}

data_run() {
  node_run --mount "type=bind,source=$here/jarvis/data,target=/data,readonly" "$node_image" node /host/jarvis-logs.mjs "$1" /data "$data_id" "${@:2}" < /dev/null 2> /dev/null
}

section() {
  printf '\n== %s ==\n' "$1"
}

set_lines=$( { settings ears/.env; settings jarvis/.env; } )
answers_lines=$(data_run summary "$((since * 1000))" | grep -E "$answers_shape")
report=$(timeout --kill-after=10 300 bash host/ears.sh wake-report "$hours" 2>&1)
case $? in 124 | 137) report+=$'\n'"The wake report didn't finish within 5 minutes, so it stops here." ;; esac
counts_lines=""
if [ -f ears/report/counts ] && [ ! -L ears/report/counts ]; then
  counts_lines=$(awk -v from="$(date -u -d "@$since" +%Y%m%d)" '/^[0-9]{8} [0-9]+ [0-9]+( -?[0-9]+(\.[0-9]+)?)*$/ && $1 + 0 >= from + 0 { print "counts " $0 }' ears/report/counts)
fi

{
  echo "made $now"
  echo "hours $hours"
  grep '^setting ' <<< "$set_lines"
  [ -n "$counts_lines" ] && echo "$counts_lines"
  [ -n "$answers_lines" ] && echo "$answers_lines"
} > "$numbers_part"

{
  echo "Jarvis's hearing logs for Claude, made $(date -u -d "@$now" +%Y-%m-%dT%H:%MZ), covering the last $hours hours."
  if [ "$words" = on ]; then
    echo "Kind: WITH WORDS. It holds what was said to Jarvis and what he said: his window, his can't-do list, the saved chat's user lines and the answers log as written. Keep it private."
  else
    echo "Kind: without words. It holds settings, counts, timings and ears's own log; of what Jarvis writes, only numbers and a few fixed words, and not his window, his can't-do list, any chat or any other text."
  fi
  section "Hearing settings (only on, off, a number, hours or one of a few fixed words is shown)"
  if [ -z "$set_lines" ]; then
    echo "None found in ears/.env or jarvis/.env."
  else
    sed -E 's/^setting ([A-Z0-9_]+) (.*)$/\1=\2/; s/^unshown ([A-Z0-9_]+)$/\1 is set, to something not shown/' <<< "$set_lines"
  fi
  section "The wake report, bash host/ears.sh wake-report $hours"
  echo "$report"
  section "Ears's log, the last $hours hours"
  docker compose logs -t --no-log-prefix --since "${hours}h" ears 2> /dev/null || echo "Couldn't read ears's log."
  section "The wake report's saved counts, ears/report/counts (numbers only: day, log, code, figures)"
  if [ -n "$counts_lines" ]; then sed 's/^counts //' <<< "$counts_lines"; else echo "None saved for these hours."; fi
  section "The answers log by day (how each question was heard, recording lengths, Whisper waits, replies under 20 tokens)"
  if [ -n "$answers_lines" ]; then sed 's/^answers //' <<< "$answers_lines"; else echo "No questions logged in these hours, or the summary couldn't be made."; fi
  if [ "$words" = on ]; then
    section "The answers log, its last 3000 lines as written"
    data_run tail answers.jsonl 3000 || echo "jarvis/data/answers.jsonl couldn't be read."
    section "Jarvis's window"
    tmux -L jarvis capture-pane -p -J -S - -E - -t jarvis 2> /dev/null || echo "Jarvis's window couldn't be read: is he running under home-hub-jarvis?"
    section "The can't-do list, its last 300 lines"
    data_run tail cant-do.jsonl 300 || echo "jarvis/data/cant-do.jsonl couldn't be read."
    section "What reached Jarvis as your words in the saved chat (each line cut at 300 characters, the last 400)"
    said=$(data_run chat)
    if [ -n "$said" ]; then echo "$said"; else echo "No saved chat could be read."; fi
  else
    section "The answers log, its last 3000 lines with only its own keys whose value is a number, true, false or one of its fixed words (chat ids, model, persona, sign-in and version left out)"
    data_run answers 3000 || echo "jarvis/data/answers.jsonl couldn't be read."
  fi
} 2>&1 | node_run "$node_image" node /host/jarvis-logs.mjs clean > "$part" 2> /dev/null
if [ "${PIPESTATUS[1]}" -ne 0 ]; then
  echo "Couldn't clean the file's text of hidden characters. Nothing new was written." >&2
  exit 1
fi

if ! mv -f -T "$part" "$out" 2> /dev/null || ! mv -f -T "$numbers_part" "$numbers" 2> /dev/null; then
  echo "Couldn't put the files in place in $folder." >&2
  exit 1
fi
trap - EXIT

if [ "$words" = on ]; then kind="WITH WORDS: it holds what was said, so keep it private"; else kind="without words"; fi
echo "Wrote $out ($kind, $(wc -l < "$out") lines, the last $hours hours). Only your account can read it (Jarvis's container runs as the same user, but can't see $folder), git ignores it, and the next run writes over it."
echo "To download it, on a Windows laptop, in PowerShell:"
echo "  scp $(id -un)@$(hostname):$PWD/$out ."
echo "If the laptop doesn't know the server by that name, put the server's address in its place."
echo "The numbers-only part is also in $numbers, which Claude Code can read with the get_hearing_numbers tool once MCP_HEARING=on is in api/.env."
