#!/bin/bash

case "$1" in
  "") actions=on ;;
  read-only) actions=off ;;
  *)
    echo "Usage: bash host/hub-mcp.sh [read-only]" >&2
    exit 1
    ;;
esac

cd "$(dirname "$0")/.." || exit 1

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

token=$(setting API_TOKEN api/.env)
if [ -z "$token" ]; then
  echo "No API_TOKEN found in api/.env." >&2
  exit 1
fi

lockdown=off
if [ "$(setting LOCKDOWN api/.env)" = on ]; then lockdown=on; fi

places=off
if [ "$(setting MCP_PLACES api/.env)" = on ]; then places=on; fi

hideoff=off
if [ "$(setting MCP_HIDE_OFF api/.env)" = on ]; then hideoff=on; fi

canvas=off
if [ "$(setting MCP_CANVAS api/.env)" = on ]; then canvas=on; fi

pictures=off
if [ "$canvas" = on ] && [ "$(setting CANVAS_PICTURES api/.env)" = on ]; then pictures=on; fi

pages=off
if [ "$canvas" = on ] && [ "$(setting CANVAS_PAGES api/.env)" = on ]; then pages=on; fi

mount=()
if [ "$pictures" = on ] && [ -d wall-images ] && [ ! -L wall-images ]; then mount=(-v "$PWD/wall-images:/wall-images:ro"); fi

hearing=()
if [ "$(setting MCP_HEARING api/.env)" = on ] && hearing_dir=$(readlink -e jarvis-logs/hearing) && [ "$hearing_dir" = "$(pwd -P)/jarvis-logs/hearing" ] && [ -d "$hearing_dir" ]; then
  export MCP_HEARING=on
  hearing=(-e MCP_HEARING -v "$hearing_dir:/hearing:ro")
fi

API_TOKEN="$token" MCP_ACTIONS="$actions" MCP_LOCKDOWN="$lockdown" MCP_PLACES="$places" MCP_HIDE_OFF="$hideoff" MCP_CANVAS="$canvas" MCP_PICTURES="$pictures" MCP_PAGES="$pages" exec docker compose run --rm -T -e API_TOKEN -e MCP_ACTIONS -e MCP_LOCKDOWN -e MCP_PLACES -e MCP_HIDE_OFF -e MCP_CANVAS -e MCP_PICTURES -e MCP_PAGES "${mount[@]}" "${hearing[@]}" mcp
