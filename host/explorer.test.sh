#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
if ! command -v python3 > /dev/null; then
  echo "python3 isn't installed, so the explorer's tests can't run"
  exit 1
fi
python3 -I -B "$here/explorer.test.py" "$@"
