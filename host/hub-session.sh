#!/bin/bash

name="$1"
state="$2"

[[ "$name" =~ ^[a-z0-9-]{1,20}$ ]] || exit 0
case "$state" in
  waiting | working | stopped) ;;
  *) exit 0 ;;
esac

env_file="$(cd "$(dirname "$0")/.." && pwd)/api/.env"
setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

[ "$(setting SESSIONS "$env_file")" = on ] || exit 0
token=$(setting API_TOKEN "$env_file")
[ -n "$token" ] || exit 0

cache="${HOME}/.cache/home-hub"
last="$cache/session-$name"
if [ "$(cat "$last" 2>/dev/null)" = "$state" ] && [ -n "$(find "$last" -mmin -5 2>/dev/null)" ]; then
  exit 0
fi

if printf 'Authorization: Bearer %s\n' "$token" | curl -sS -f -m 3 -o /dev/null -X POST -H @- -H "Host: api.home" -H "Content-Type: application/json" -d "{\"state\":\"$state\"}" "http://localhost/sessions/$name/state" > /dev/null 2>&1; then
  mkdir -p "$cache" 2> /dev/null && printf '%s\n' "$state" > "$last" 2> /dev/null
fi
exit 0
