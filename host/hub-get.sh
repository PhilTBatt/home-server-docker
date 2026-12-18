#!/bin/bash

path="$1"

case "$path" in
  /*) ;;
  *)
    echo "Usage: bash host/hub-get.sh /path (the path must start with /)" >&2
    exit 1
    ;;
esac

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

token=$(setting API_TOKEN api/.env)
if [ -z "$token" ]; then
  echo "No API_TOKEN found in api/.env. Run this from ~/docker." >&2
  exit 1
fi

printf 'Authorization: Bearer %s\n' "$token" | curl -sS -H @- -H "Host: api.home" "http://localhost$path"
echo