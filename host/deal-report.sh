#!/bin/bash

most="${1:-8}"
case "$most" in
  [1-9] | [1-4][0-9] | 50) ;;
  *)
    echo "Usage: bash host/deal-report.sh [listings per search, 1 to 50, default 8]" >&2
    exit 1
    ;;
esac

CDPATH= cd -- "$(dirname -- "$0")/.." || exit 1

hardened=(--rm -i --init --log-driver none --network none --cap-drop ALL --security-opt no-new-privileges --read-only)

json_or() {
  local reply
  reply=$(bash host/hub-get.sh "$1")
  case "$reply" in
    "{"* | "["*) printf '%s' "$reply" ;;
    *) printf '%s' '{"error":"The API didn'"'"'t answer"}' ;;
  esac
}

{
  printf '{"status":'
  json_or /deals/status
  printf ',"searches":'
  json_or /deals/searches
  printf ',"matches":'
  json_or "/deals/matches?most=$most"
  printf '}'
} | docker run "${hardened[@]}" -u node -v "$PWD/host:/host:ro" node:26-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 node /host/deal-report.mjs
