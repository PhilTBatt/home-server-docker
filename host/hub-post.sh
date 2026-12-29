#!/bin/bash

path="$1"
body="$2"

case "$path" in
  /*) ;;
  *)
    echo "Usage: bash host/hub-post.sh /path ['{\"some\":\"json\"}'] (the path must start with /)" >&2
    exit 1
    ;;
esac

if [[ "$body" == @* ]]; then
  echo "The body has to be JSON, so it can't start with @." >&2
  exit 1
fi

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

token=$(setting API_TOKEN api/.env)
if [ -z "$token" ]; then
  echo "No API_TOKEN found in api/.env. Run this from ~/docker." >&2
  exit 1
fi

if [ -z "$body" ]; then
  printf 'Authorization: Bearer %s\n' "$token" | curl -sS -X POST -H @- -H "Host: api.home" "http://localhost$path"
else
  printf 'Authorization: Bearer %s\n' "$token" | curl -sS -X POST -H @- -H "Host: api.home" -H "Content-Type: application/json" -d "$body" "http://localhost$path"
fi
echo