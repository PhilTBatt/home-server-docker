#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

usage="Usage: bash host/pad.sh join|watch|status"
if [ $# -ne 1 ] || { [ "$1" != join ] && [ "$1" != watch ] && [ "$1" != status ]; }; then
  echo "$usage" >&2
  exit 1
fi

setting() {
  sed -n -E "s/^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*[=:][[:space:]]*//p" "$2" 2> /dev/null | tail -n 1 | sed -E "/^\"[^\"]*\"/{s/^\"([^\"]*)\".*$/\1/;b}; /^'[^']*'/{s/^'([^']*)'.*$/\1/;b}; s/ #.*$//; s/[[:space:]]+$//"
}

if ! command -v python3 > /dev/null; then
  echo "python3 isn't installed, so the pad can't be read." >&2
  exit 1
fi

pad() {
  python3 -I -B host/pad.py "$@"
}

unit="home-hub-pad@$(id -un).service"

running() {
  command -v systemctl > /dev/null && systemctl is-active --quiet "$unit" 2> /dev/null
}

case "$1" in
  join)
    if [ -L api/.env ]; then
      echo "api/.env is a link, so it isn't read." >&2
      exit 1
    fi
    setting API_TOKEN api/.env | pad join
    ;;
  watch)
    if running; then
      echo "The pad service is running too. It doesn't keep the pad to itself, so this still sees every press, and so does the hub: the wall will move as you try buttons. To stop that while you look: sudo systemctl stop $unit, and afterwards sudo systemctl start $unit"
    fi
    pad watch
    code=$?
    if [ "$code" -eq 3 ]; then
      echo "Reading it as the input group instead, for this one command. sudo asks for your password."
      sudo -g input python3 -I -B host/pad.py watch
      code=$?
    fi
    exit "$code"
    ;;
  status)
    if ! command -v systemctl > /dev/null || [ ! -e "/etc/systemd/system/home-hub-pad@.service" ]; then
      echo "The pad service isn't installed. README's \"A game controller\" has the steps."
    elif running; then
      echo "The pad service is running."
    else
      echo "The pad service is installed but not running. Start it with: sudo systemctl enable --now $unit"
    fi
    pad status
    ;;
esac
