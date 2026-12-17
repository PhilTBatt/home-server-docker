# The Pico's files and their licences

These are served as plain files and loaded only when a Pico is on the board. `SHA256SUMS` holds their SHA-256s; `hub/circuits-pico.test.js` checks them.

| File | What it is | Upstream | Version | Licence |
|---|---|---|---|---|
| `micropython-rp2-pico-v1.29.0.bin` | MicroPython firmware for the Raspberry Pi Pico (`RPI_PICO`), 341,216 bytes | https://github.com/micropython/micropython | tag `v1.29.0`, commit `0fd6c573ea815774668bbb16b8e197c8822368b2` | MIT: `LICENCE-micropython.txt` |
| `bootrom-b1.bin` | The RP2040's boot code, revision B1, 16,384 bytes | https://github.com/raspberrypi/pico-bootrom-rp2040 at `00a4a19114195e20fb817bdfbca1165e157eef37`, taken from `demo/bootrom.ts` in https://github.com/wokwi/rp2040js at `a4068f7b65aafd313a9bf41c1256252f7a0df0c6` (tag `v1.4.3`) | B1 | BSD-3-Clause: `LICENCE-pico-bootrom.txt`, **except** its floating-point routines: `LICENCE-pico-bootrom-mufplib.txt` |

The simulator itself is the npm package `rp2040js` 1.4.3 (MIT: `LICENCE-rp2040js.txt`), bundled into `hub/dist/circuits-pico-worker.js`.

## Inside the firmware

The firmware is built from MicroPython and the libraries it pins as submodules. Going by the object files of the build, these are compiled in:

- MicroPython itself, with its `lib/libm` maths: MIT, `LICENCE-micropython.txt`.
- `lib/pico-sdk` 2.3.0 (`98a542c1a62fb549ffb5d66a3e5892b06276b670`): BSD-3-Clause, `LICENCE-pico-sdk.txt`.
- `lib/tinyusb` 0.21.0-micropython1 (`b549ac1d84cbbe550c9590951e2290098b3fb16c`): MIT, `LICENCE-tinyusb.txt`.
- `lib/mbedtls` 3.6.6 (`0bebf8b8c7f07abe3571ded48a11aa907a1ffb20`): Apache-2.0 or GPL-2.0-or-later, taken here under Apache-2.0, `LICENCE-mbedtls.txt`.
- `lib/littlefs`: BSD-3-Clause, copyright (c) 2022 the littlefs authors and (c) 2017 Arm Limited.
- `lib/oofatfs` (FatFs R0.13c): BSD-1-Clause, copyright (C) 2018 ChaN.

## One thing to decide about the boot code

The boot code's own licence file says it does not cover `bootrom/mufplib.S` and `bootrom/mufplib-double.S`, the floating-point routines inside the same binary. Their notice (copied in `LICENCE-pico-bootrom-mufplib.txt`) grants use "solely on a Raspberry Pi RP2040 device", and says the same code is available from its author under GPLv2. A simulator is not an RP2040 device, so shipping `bootrom-b1.bin` in a public repo rests on the same footing as `rp2040js`, which publishes this binary in its own repository. MicroPython calls these routines for its arithmetic, so the Pico does not run without them. This is for the decision record on shipping the firmware and boot code.

## Rebuilding

`bash hub/circuits/pico/build.sh [work-folder]` clones MicroPython at the pinned tag, checks the commit, builds `RPI_PICO`, copies the result here, prints its size and SHA-256 and checks `SHA256SUMS`. It needs `gcc-arm-none-eabi libnewlib-arm-none-eabi libstdc++-arm-none-eabi-newlib cmake build-essential git python3`.

The build is byte-for-byte reproducible: built twice on 16 Dec 2026 in two different folders with `arm-none-eabi-gcc` 13.2.1 and CMake 3.28.3, both gave the SHA-256 in `SHA256SUMS`. The script sets `SOURCE_DATE_EPOCH` to the tag's commit time, because MicroPython stamps the build date into the firmware; without it the bytes change every day (the first build here, without it, differed). A different compiler version will likely give different bytes.

`bootrom-b1.bin` is the 4,096 32-bit words of `bootromB1` in `demo/bootrom.ts`, written little-endian.
