#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
for needed in python3 openssl git; do
  if ! command -v "$needed" > /dev/null; then
    echo "$needed isn't installed, so these tests can't run"
    exit 1
  fi
done
unset SSH_CONNECTION TMUX STY "${!PATCHES_@}" "${!HOME_HUB_@}"
python3 -I -B "$here/phone-patches.test.py" "$@"
