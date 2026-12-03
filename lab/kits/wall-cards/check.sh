#!/bin/bash
command -v node > /dev/null || exit 1
exec node ../../wall-check/check.mjs "$PWD" "$1" "$2"
