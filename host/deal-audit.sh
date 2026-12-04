#!/bin/bash

case "$1" in
  "" | --no-titles) ;;
  *)
    echo "Usage: bash host/deal-audit.sh [--no-titles]" >&2
    exit 1
    ;;
esac

bash host/hub-get.sh "/deals/matches?most=50" |
  docker run --rm -i -u node -v "$PWD/host:/host:ro" node:26-alpine node /host/deal-audit.mjs $1
