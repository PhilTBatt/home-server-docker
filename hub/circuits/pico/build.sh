#!/usr/bin/env bash
set -euo pipefail
tag="v1.29.0"
commit="0fd6c573ea815774668bbb16b8e197c8822368b2"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="${1:-$(mktemp -d)}"
mkdir -p "$work"
if [ ! -d "$work/micropython/.git" ]; then
  git clone --depth 1 --branch "$tag" https://github.com/micropython/micropython.git "$work/micropython"
fi
got="$(git -C "$work/micropython" rev-parse HEAD)"
if [ "$got" != "$commit" ]; then
  echo "tag $tag is at $got, expected $commit" >&2
  exit 1
fi
SOURCE_DATE_EPOCH="$(git -C "$work/micropython" log -1 --format=%ct)"
export SOURCE_DATE_EPOCH
make -C "$work/micropython/mpy-cross" -j"$(nproc)"
make -C "$work/micropython/ports/rp2" BOARD=RPI_PICO submodules
make -C "$work/micropython/ports/rp2" BOARD=RPI_PICO -j"$(nproc)"
built="$work/micropython/ports/rp2/build-RPI_PICO/firmware.bin"
cp "$built" "$here/micropython-rp2-pico-v1.29.0.bin"
wc -c < "$built"
sha256sum "$built" | cut -d' ' -f1
(cd "$here" && sha256sum --check SHA256SUMS)
