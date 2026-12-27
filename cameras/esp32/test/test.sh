#!/bin/bash

set -u

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
failed=0

same() {
  if [ "$2" != "$3" ]; then
    failed=$((failed + 1))
    echo "FAIL: $1"
    echo "  expected: $2"
    echo "  got: $3"
  fi
}

given=$(grep -o 'Object.entries({[^}]*})' "$repo/api/src/modules/gadgets/camera-file.ts" | grep -oE '\b[A-Z_]+:' | tr -d ':' | sort | tr '\n' ' ')
used=$(grep -oE '\b(WIFI_NAME|WIFI_PASSWORD|HUB|SERVER|ADDRESS|CAMERA|TOKEN|ROOT)\b' "$here/../esp32.ino" | sort -u | tr '\n' ' ')
same "the program uses what the phone's file gives, and nothing else" "$given" "$used"
same "git never takes the file with the key in it, nor a built program" "2" "$(git -C "$repo" check-ignore cameras/esp32/camera_key.h cameras/esp32/build/esp32.ino.bin | wc -l | tr -d ' ')"
same "nothing prints the key or the Wi-Fi's password" "" "$(grep -nE '(Serial\.print|say\().*(TOKEN|WIFI_PASSWORD|token)' "$here/../esp32.ino" "$here/../eye.h")"
same "the hub's certificate is always checked" "0 1" "$(grep -c 'setInsecure' "$here/../esp32.ino") $(grep -c 'client.connect(where, port, HUB, ROOT, nullptr, nullptr)' "$here/../esp32.ino")"

if ! command -v g++ > /dev/null; then
  echo "g++ isn't here, so the program's own rules weren't tried: sudo apt install g++"
  exit 1
fi
work=$(mktemp -d) || exit 1
trap 'rm -rf "$work"' EXIT
g++ -std=c++17 -Wall -Wextra -Werror -fsanitize=address,undefined -o "$work/eye" "$here/eye.test.cpp" || exit 1
"$work/eye" || failed=$((failed + 1))
[ "$failed" = 0 ] && echo "All good"
exit "$((failed > 0))"
