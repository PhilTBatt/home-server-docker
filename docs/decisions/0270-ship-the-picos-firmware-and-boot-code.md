# 0270. Ship the simulated Pico's firmware and boot code in the repo

- Date: 2026-12-16
- Status: proposed

## Context
The circuit studio runs a real Raspberry Pi Pico in the phone's browser: the `rp2040js` package (MIT, the one new package Phil said yes to on 15 Dec) simulates the chip, and the chip runs real MicroPython. That needs two files nobody here wrote: MicroPython's firmware for the Pico, and the RP2040's boot code, which MicroPython calls for its arithmetic and which isn't in the npm package. The repo is public, the hub's security policy lets pages load code and data only from the hub itself, and only the hand control chat may change the Caddyfile or the hub's build lines, so the files have to be plain files the hub serves.

## Options considered
1. **Commit both files under `hub/circuits/pico/`, with their licences, versions and SHA-256s beside them, and a script that rebuilds the firmware.** Nothing is fetched at run time, the studio works with no internet, and a test checks the bytes are the ones recorded.
2. **Fetch them from GitHub when the studio first needs them.** The security policy forbids it (`connect-src 'self'`), and it would make the studio depend on someone else's server.
3. **Have a setup script download them onto the server, outside git.** Keeps third-party binaries out of the repo, but adds a setup step, a way for the studio to be half-installed, and the same licence position, since the hub would still serve them.
4. **Write the Pico's programs in something that needs no firmware** (a made-up Python-like language in TypeScript). No third-party files, but then nothing he writes in the studio would run on a real Pico, which is the point of the lessons.

## Decision
Option 1. `micropython-rp2-pico-v1.29.0.bin` (341,216 bytes, built here from tag `v1.29.0`, byte-for-byte reproducible with `hub/circuits/pico/build.sh`) and `bootrom-b1.bin` (16,384 bytes, revision B1, as published in `rp2040js`'s own repository at `v1.4.3`) are committed with `LICENCES.md`, the licence texts and `SHA256SUMS`. They're loaded only when a Pico is on the board and he presses Run. `hub/circuits-pico.test.js` checks the SHA-256s.

## Confidence and the case against
Fairly confident about the firmware; less so about the boot code, and that part is Phil's call.

- **The boot code is not purely BSD-3-Clause.** Its licence file leaves out the floating-point routines in the same binary (`mufplib`), whose own notice allows use "solely on a Raspberry Pi RP2040 device" and says the same code can be had from its author under GPLv2. A simulator isn't an RP2040. `rp2040js` publishes this exact binary in its public repository on the same footing, and MicroPython doesn't run without those routines, so there's no build that avoids them. If Phil would rather not carry that in a public repo, option 3 moves the file out of git without changing what the hub serves, and option 4 is the only one that avoids it altogether.
- The firmware has mbedtls compiled in (Apache-2.0 or GPL-2.0-or-later; taken here under Apache-2.0), which MicroPython's own licence summary doesn't list. Its text is included.
- Two binary files in git are 357 KB that never shrink. A newer MicroPython means a new file and a new SHA-256, by hand.
- Nobody but the build script has checked the firmware's bytes against upstream's own release, because `micropython.org` couldn't be reached from where this was built. The script and its pinned commit are the evidence.

## Consequences
- `hub/package.json` gains `rp2040js` at exactly 1.4.3, so the server needs `bash host/hub-build.sh` (which installs it) before the studio's Pico works.
- A change to either file is a change to `SHA256SUMS` and `LICENCES.md` in the same patch.
- The simulator has no Wi-Fi chip, no second core and no way to type into `input()`: the studio says so, and anything that talks to the hub from a lesson is pretend and labelled as pretend.
- If this record is refused, remove `hub/circuits/pico/*.bin`; the studio then says the Pico's files are missing and everything else still works.
