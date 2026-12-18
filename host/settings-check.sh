#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

known_names() {
  cat api/src/modules/settings/check.ts api/src/modules/settings/registry.ts api/src/config.ts api/src/built-in.ts jarvis/src/config.ts jarvis/src/switches.ts jarvis/src/twins.ts ears/src/config.ts 2> /dev/null | grep -oE '[A-Z][A-Z0-9_]{3,}' | LC_ALL=C sort -u
}

check_file() {
  local file="$1"
  if [ -L "$file" ]; then
    echo "$file is a link, not a file. Nothing here makes one: see where it points with ls -l $file, remove it and put your settings file back."
    return 1
  fi
  [ -e "$file" ] || return 0
  if [ ! -r "$file" ]; then
    echo "$file can't be read, so its lines weren't checked."
    return 0
  fi
  awk -v file="$file" -v names="$(known_names | tr '\n' ' ')" '
    BEGIN {
      count = split(names, list, " ")
      for (i = 1; i <= count; i++) known[list[i]] = 1
    }
    {
      line = $0
      sub(/\r$/, "", line)
      at++
    }
    line ~ /^[ \t]*(#|$)/ { next }
    {
      if (!match(line, /^[ \t]*(export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*[=:]/)) {
        printf "%s, line %d: this line isn%ct a setting. Each setting is NAME=value on a line of its own.\n", file, at, 39
        next
      }
      name = substr(line, RSTART, RLENGTH)
      value = substr(line, RSTART + RLENGTH)
      sub(/^[ \t]*(export[ \t]+)?/, "", name)
      sub(/[ \t]*[=:]$/, "", name)
      if (name in seen) printf "%s: %s is written twice, on lines %d and %d. The lower one is the one that counts, so delete the other.\n", file, name, seen[name], at
      seen[name] = at
      rest = value
      while (match(rest, /(^|[a-z0-9"\047])[A-Z][A-Z0-9_][A-Z0-9_][A-Z0-9_]+=[^= \t]/)) {
        other = substr(rest, RSTART, RLENGTH - 2)
        if (other !~ /^[A-Z]/) other = substr(other, 2)
        rest = substr(rest, RSTART + RLENGTH)
        if (other in known) {
          printf "%s, line %d: %s and %s are stuck together on one line. Put %s on a line of its own.\n", file, at, name, other, other
          stuck = 1
        } else if (!(name in warned)) {
          printf "%s, line %d: %s may have another setting stuck on the end of its line. If it has, put each on a line of its own. This one is only a warning, since it could be part of the value.\n", file, at, name
          warned[name] = 1
        }
      }
    }
    END { exit stuck ? 1 : 0 }
  ' "$file"
}

files_ok() {
  local file bad=0
  for file in "$@"; do
    check_file "$file" || bad=1
  done
  return "$bad"
}

left_alone() {
  echo "Nothing was restarted: what's running was left as it is. Fix the line above in your editor, then run this again."
}

case "${1:-files}" in
  files)
    shift 2> /dev/null
    [ $# -gt 0 ] || set -- api/.env jarvis/.env ears/.env
    files_ok "$@" || exit 1
    ;;
  hub)
    files_ok api/.env || { left_alone; exit 1; }
    out=$(docker compose run --rm --no-deps -T api node dist/check-settings.js 2>&1)
    status=$?
    if [ "$status" -ne 0 ] && grep -q "Cannot find module" <<< "$out"; then
      echo "The hub's image was built before it could check its own settings, so only the lines were checked this time."
    elif [ "$status" -ne 0 ]; then
      printf '%s\n' "$out" | tail -n 5 | cat -v
      left_alone
      exit 1
    else
      printf '%s\n' "$out" | tail -n 2 | cat -v
    fi
    ;;
  jarvis)
    files_ok jarvis/.env api/.env ears/.env || { left_alone; exit 1; }
    if ! bash host/jarvis.sh check; then
      left_alone
      exit 1
    fi
    ;;
  *)
    echo "Usage: bash host/settings-check.sh [files [file ...] | hub | jarvis]" >&2
    exit 2
    ;;
esac
