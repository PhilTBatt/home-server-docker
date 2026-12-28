#!/bin/bash
command -v node > /dev/null || exit 1
exec node check.mjs "${1:-}" "${2:-}"
