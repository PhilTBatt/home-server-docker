#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

if [ "${1:-}" = "--help" ] || [ "${1:-}" = "-h" ]; then
  echo "Usage: bash host/tv-check.sh [the LG TV's name]"
  exit 0
fi

if ! docker compose exec -T api true > /dev/null 2>&1; then
  echo "The hub's API isn't running, so there's nothing to check the TV with: docker compose up -d --wait api, then run this again."
  exit 1
fi

if ! docker compose exec -T api test -f dist/tv-check.js > /dev/null 2>&1; then
  echo "The hub's image was built before it could check an LG TV: docker compose up --build --wait api, then run this again."
  exit 1
fi

if docker compose exec -T api node dist/tv-check.js "$@"; then
  echo "Done."
else
  echo "Stopped there. Paste all of this into a chat if the line above doesn't sort it."
  exit 1
fi
