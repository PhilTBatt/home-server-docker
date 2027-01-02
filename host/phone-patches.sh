#!/bin/bash

cd "$(dirname "$0")/.." || exit 1

exec python3 -I -B host/phone-patches.py "$@"
