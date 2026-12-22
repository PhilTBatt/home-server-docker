#!/bin/bash

set -u

dir=${HOME_HUB_DIR:-$HOME/docker}
state_dir="$HOME/.local/state/home-hub"
state="$state_dir/morning-mic"
since="$state_dir/morning-mic-since"
open_minutes=60

if ! cd "$dir" 2> /dev/null; then
  echo "There's no Home Hub folder at $dir." >&2
  exit 1
fi

phase=""
day=""

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

ask_hub() {
  local key reply
  key=$(setting API_TOKEN api/.env)
  [ -n "$key" ] || return 1
  reply=$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS --max-time 5 -H @- -H "Host: api.home" "http://localhost/morning" 2> /dev/null) || return 1
  [[ "$reply" =~ \"phase\":\"([a-z]+)\" ]] || return 1
  phase=${BASH_REMATCH[1]}
  [[ "$reply" =~ \"day\":\"([0-9]{4}-[0-9]{2}-[0-9]{2})\" ]] || return 1
  day=${BASH_REMATCH[1]}
}

locked_down() {
  local key reply
  [ "$(setting LOCKDOWN api/.env)" = on ] || return 1
  key=$(setting API_TOKEN api/.env)
  [ -n "$key" ] || return 0
  reply=$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS --max-time 5 -H @- -H "Host: api.home" "http://localhost/lockdown" 2> /dev/null) || return 0
  [[ "$reply" == *'"locked":false'* ]] && return 1
  return 0
}

ears_state() {
  local said wait=${1:-15}
  if [ -z "$(timeout "$wait" docker compose ps --status running --quiet ears 2> /dev/null)" ]; then
    echo stopped
    return
  fi
  said=$(timeout "$wait" docker compose exec -T ears node dist/ask.js health 2> /dev/null)
  if [[ "$said" =~ ^200\ ([a-z]+)$ ]]; then
    echo "${BASH_REMATCH[1]}"
  else
    echo unknown
  fi
}

write_switch() {
  local part
  part=$(mktemp ears/switch/.mute.XXXXXX 2> /dev/null) || return 1
  if printf '%s\n' "$1" > "$part" && chmod 644 "$part" && mv -f "$part" ears/switch/mute; then
    return 0
  fi
  rm -f "$part"
  return 1
}

keep() {
  mkdir -p "$state_dir" && printf '%s\n' "$1" > "$state"
}

keep_since() {
  local part
  mkdir -p "$state_dir" || return 1
  part=$(mktemp "$state_dir/.morning-mic-since.XXXXXX" 2> /dev/null) || return 1
  if printf '%s\n' "$1" > "$part" && mv -f "$part" "$since"; then
    return 0
  fi
  rm -f "$part"
  return 1
}

today=""
hour=""
now=""
read -r today hour now <<< "$(TZ=Europe/London date '+%F %H %s' 2> /dev/null)"
if ! [[ "$today" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && "$hour" =~ ^[0-9]{2}$ && "$now" =~ ^[0-9]{1,12}$ ]]; then
  today=""
  hour=""
  now=""
fi

since_day=""
since_at=""
if [ -f "$since" ]; then
  read -r since_day since_at < "$since"
fi
spent=no
if [ -n "$today" ] && [ "$since_day" = "$today" ]; then
  if ! [[ "$since_at" =~ ^[0-9]{1,12}$ ]] || [ "$((10#$now / 60 - 10#$since_at / 60))" -ge "$open_minutes" ] || [ "$((10#$now))" -lt "$((10#$since_at))" ]; then
    spent=yes
  fi
fi

held_day=""
held_what=""
held_switch=""
if [ -f "$state" ]; then
  read -r held_day held_what held_switch < "$state"
fi
switch_now=$(head -n 1 ears/switch/mute 2> /dev/null)

lost=no
unread=no
if [ -e "$since" ] || [ -L "$since" ]; then
  if ! [[ "$since_day" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
    spent=yes
    lost=yes
    unread=yes
  fi
fi
if [ -n "$today" ] && [ "$held_day" = "$today" ] && [ -n "$held_what" ] && [ "$since_day" != "$today" ]; then
  spent=yes
  lost=yes
fi

if [[ "$switch_now" =~ ^unmuted\ morning-[0-9]{1,30}$ ]] && { [ "$held_what" != open ] || [ "$held_switch" != "$switch_now" ]; }; then
  if ! write_switch muted; then
    echo "Couldn't write ears/switch/mute to mute a room mic the morning left open with no note of it, so it's tried again in a minute. Mute it now with: bash host/ears.sh mute" >&2
    exit 1
  fi
  switch_now=muted
  held_day=$today
  held_what=left
  held_switch=""
  [ -n "$today" ] && keep "$today left"
  echo "The room mic was open from the morning with no note of it, so it's muted and stays muted today." >&2
fi

ask_hub || phase=""
case "$phase" in
  speaking | snoozed) waking=yes ;;
  *) waking=no ;;
esac
if [ "$waking" = yes ] && locked_down; then
  waking=no
  echo "The hub is locked down, or couldn't say it isn't, so the morning leaves the room mic muted."
fi
overran=no
closed=yes
if [ "$waking" = yes ]; then
  if [ -z "$today" ]; then
    waking=no
    echo "Couldn't read the server's own clock, so the morning leaves the room mic muted." >&2
  elif [ "$day" != "$today" ]; then
    waking=no
    echo "The hub's day isn't the server's own, so the morning leaves the room mic muted." >&2
  elif [ "$spent" = yes ]; then
    waking=no
    overran=yes
    if [ "$unread" = yes ] && [ "$held_what" != open ]; then
      echo "The note of when the room mic opened in $state_dir can't be read, so the morning leaves it muted." >&2
    fi
  elif [ "$((10#$hour))" -lt 3 ] || [ "$((10#$hour))" -ge 12 ]; then
    waking=no
    echo "It's outside the hours the morning can open the room mic and still mute it after, so it's left muted." >&2
  fi
fi
if [ -n "$today" ] && [ "$since_day" = "$today" ] && [ "$spent" = no ] && { [ "$phase" = up ] || [ "$phase" = over ]; }; then
  if ! keep_since "$today done"; then
    closed=no
    echo "Couldn't keep a note in $state_dir that the morning's over, so the room mic is left muted today." >&2
    [ "$held_what" = open ] || keep "$today left"
  fi
fi

if [ "$held_what" = open ] && { [ "$waking" = no ] || [ "$held_day" != "$today" ]; }; then
  after=""
  if [ -z "$phase" ]; then
    case "$(ears_state 5)" in
      idle | recording | working) after="$held_day paused" ;;
      *) after="$held_day left" ;;
    esac
  fi
  if [ "$switch_now" != "$held_switch" ]; then
    keep "$held_day left"
    echo "The room mic was changed by hand during the morning, so it's left as it is."
  elif write_switch muted; then
    if [ -n "$after" ]; then
      keep "$after"
      echo "Couldn't ask the hub about the morning, so the room mic is muted for now$([ "$after" = "$held_day paused" ] && echo ", and opened again if the morning's still on")."
    elif [ "$overran" = yes ]; then
      keep "$today left"
      if [ "$lost" = yes ]; then
        echo "The note of when the room mic opened this morning is gone or can't be read, so it's muted and stays muted today." >&2
      else
        echo "The room mic has been open for the morning's hour, so it's muted and stays muted today, though the hub still says it's morning." >&2
      fi
    elif [ "$closed" = no ]; then
      keep "$today left"
      echo "Muted the room mic again after the morning."
    else
      rm -f "$state"
      echo "Muted the room mic again after the morning."
    fi
  else
    echo "Couldn't write ears/switch/mute to mute the room mic after the morning, so it's tried again in a minute. Mute it now with: bash host/ears.sh mute" >&2
    exit 1
  fi
  held_what=""
fi

[ "$waking" = yes ] || exit 0

if [ "$held_day" = "$today" ] && [ "$held_what" = left ]; then
  exit 0
fi

if [ "$held_day" = "$today" ] && [ "$held_what" = open ]; then
  if [ "$switch_now" != "$held_switch" ]; then
    keep "$today left"
    echo "The room mic was changed by hand during the morning, so the morning leaves it as it is."
  fi
  exit 0
fi

case "$(ears_state)" in
  muted | failed)
    says="unmuted morning-$(date +%s%N)"
    if ! [[ "$says" =~ ^unmuted\ morning-[0-9]{1,30}$ ]]; then
      echo "Couldn't make a new mute switch for the morning, so the room mic stays muted." >&2
      exit 1
    fi
    if [ "$since_day" != "$today" ] && ! keep_since "$today $now"; then
      echo "Couldn't keep a note of when the morning opened the room mic in $state_dir, so it stays muted." >&2
      exit 1
    fi
    if ! keep "$today open $says"; then
      echo "Couldn't keep a note of the morning in $state_dir, so the room mic stays muted." >&2
      exit 1
    fi
    if write_switch "$says"; then
      echo "Opened the room mic for the morning."
    else
      rm -f "$state"
      echo "Couldn't write ears/switch/mute, so the room mic stays muted this morning." >&2
      exit 1
    fi
    ;;
  idle | recording | working)
    keep "$today left"
    echo "The room mic was already listening, so the morning leaves it as it is."
    ;;
  stopped) ;;
  *)
    echo "Ears didn't say whether it's muted, so the room mic wasn't opened; trying again in a minute." >&2
    ;;
esac
exit 0
