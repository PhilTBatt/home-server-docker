#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-test/out}"
mkdir -p "$out"
flags=(-std=gnu11 -O1 -g -Wall -Wextra -Werror -DLETTERS="\"$PWD/data/letters.bin\"")
[ "${CHECKED:-no}" = no ] || flags+=("-fsanitize=$CHECKED" -fno-omit-frame-pointer)
libs=(-lmbedtls -lmbedx509 -lmbedcrypto -ljpeg -lz -lpthread -lm)
gcc "${flags[@]}" shared/*.c test/plat_here.c test/png.c test/play.c -o "$out/play" "${libs[@]}"
gcc "${flags[@]}" shared/*.c test/plat_here.c test/png.c test/check.c -o "$out/check" "${libs[@]}"
