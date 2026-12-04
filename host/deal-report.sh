#!/bin/bash

most="${1:-8}"
case "$most" in
  [1-9] | [1-4][0-9] | 50) ;;
  *)
    echo "Usage: bash host/deal-report.sh [listings per search, 1 to 50, default 8]" >&2
    exit 1
    ;;
esac

{
  printf '{"status":'
  bash host/hub-get.sh /deals/status
  printf ',"searches":'
  bash host/hub-get.sh /deals/searches
  printf ',"matches":'
  bash host/hub-get.sh "/deals/matches?most=$most"
  printf '}'
} | docker run --rm -i -u node -v "$PWD/host:/host:ro" node:26-alpine node /host/deal-report.mjs
