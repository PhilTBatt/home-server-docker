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

token=$(grep '^API_TOKEN=' api/.env | tail -n 1 | cut -d= -f2-)
if [ -z "$token" ]; then
  echo "No API_TOKEN found in api/.env." >&2
  exit 1
fi

lockdown=off
if grep -q -E '^[[:space:]]*(export[[:space:]]+)?LOCKDOWN[[:space:]]*=[[:space:]]*"?on"?[[:space:]]*$' api/.env; then
  lockdown=on
fi

places=off
if grep -qx 'MCP_PLACES=on' api/.env; then places=on; fi

hideoff=off
if grep -qx 'MCP_HIDE_OFF=on' api/.env; then hideoff=on; fi

canvas=off
if grep -qx 'MCP_CANVAS=on' api/.env; then canvas=on; fi

pictures=off
if [ "$canvas" = on ] && grep -qx 'CANVAS_PICTURES=on' api/.env; then pictures=on; fi

pages=off
if [ "$canvas" = on ] && grep -qx 'CANVAS_PAGES=on' api/.env; then pages=on; fi

mount=()
if [ "$pictures" = on ] && [ -d wall-images ] && [ ! -L wall-images ]; then mount=(-v "$PWD/wall-images:/wall-images:ro"); fi

hearing=()
if grep -qx 'MCP_HEARING=on' api/.env && hearing_dir=$(readlink -e jarvis-logs/hearing) && [ "$hearing_dir" = "$(pwd -P)/jarvis-logs/hearing" ] && [ -d "$hearing_dir" ]; then
  export MCP_HEARING=on
  hearing=(-e MCP_HEARING -v "$hearing_dir:/hearing:ro")
fi

API_TOKEN="$token" MCP_ACTIONS="$actions" MCP_LOCKDOWN="$lockdown" MCP_PLACES="$places" MCP_HIDE_OFF="$hideoff" MCP_CANVAS="$canvas" MCP_PICTURES="$pictures" MCP_PAGES="$pages" exec docker compose run --rm -T -e API_TOKEN -e MCP_ACTIONS -e MCP_LOCKDOWN -e MCP_PLACES -e MCP_HIDE_OFF -e MCP_CANVAS -e MCP_PICTURES -e MCP_PAGES "${mount[@]}" "${hearing[@]}" mcp
