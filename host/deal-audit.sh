#!/bin/bash

case "$1" in
  "" | --no-titles) ;;
  *)
    echo "Usage: bash host/deal-audit.sh [--no-titles]" >&2
    exit 1
    ;;
esac

bash host/hub-get.sh "/deals/matches?most=50" |
  docker run --rm -i -u node -v "$PWD/host:/host:ro" node:26-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 node /host/deal-audit.mjs $1
