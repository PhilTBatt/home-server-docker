#!/bin/bash

case "$1" in
  "" | --no-titles) ;;
  *)
    echo "Usage: bash host/deal-audit.sh [--no-titles]" >&2
    exit 1
    ;;
esac

CDPATH= cd -- "$(dirname -- "$0")/.." || exit 1

hardened=(--rm -i --init --log-driver none --network none --cap-drop ALL --security-opt no-new-privileges --read-only)

node_run() {
  docker run "${hardened[@]}" -u node -v "$PWD/host:/host:ro" node:26-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 node /host/deal-audit.mjs "$@"
}

json_or() {
  local reply
  reply=$(bash host/hub-get.sh "$1")
  case "$reply" in
    "{"* | "["*) printf '%s' "$reply" ;;
    *) printf '%s' "$2" ;;
  esac
}

searches=$(json_or /deals/searches '{"error":"The API didn'"'"'t answer"}')
ids=$(printf '%s' "$searches" | node_run ids) || exit 1

{
  printf '{"searches":%s,"matches":' "$searches"
  json_or "/deals/matches?most=50" '{"error":"The API didn'"'"'t answer"}'
  printf ',"hidden":['
  sep=""
  for id in $ids; do
    printf '%s' "$sep"
    json_or "/deals/searches/$id/hidden" '{}'
    sep=","
  done
  printf ']}'
} | node_run report "$1"
