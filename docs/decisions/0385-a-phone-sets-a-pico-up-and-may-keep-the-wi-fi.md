# 0385. A phone sets a Pico up over USB, and may keep the Wi-Fi's details

- Date: 2026-12-29
- Status: accepted

## Context
Setting up a gadget took a laptop, Thonny, two downloads and eleven steps, and the Wi-Fi's name and password typed each time. The steps are the same for every kind of gadget, and there will be more of them. I asked for the phone to do it in a tap or two.

## Options considered
- **WebUSB from the hub's own page, in Chrome on Android** (chosen): nothing to install, and the page already makes the set-up file. Chrome can take the Pico's serial port from Android only if the control interface is claimed before the data one.
- **Web Serial**: made for this, but Chrome on Android lists wired ports only on phones set up to show them, so it can't be counted on.
- **An Android app**: could do the same over Android's own USB, but it would be a second copy of the same work before anything needs it.
- **Keep the laptop**: still there, as the way round when a phone can't.

For the Wi-Fi's details: on the phone if a box is ticked (chosen), typed each time, or on the server, where the password would sit in a file and in its backups.

For MicroPython: the page may load nothing from outside the hub, so the hub fetches it. Keeping the two files in the repo would add 3.6 MB of someone else's work to git.

## Decision
The Gadgets page puts MicroPython and a gadget's set-up file on a Pico plugged into the phone. The Wi-Fi's name, password and the server's address are kept in that browser's storage only when the box is ticked, which it isn't to start with, and only once a Pico has joined with them. The page never shows the password again, and Forget them or logging out on that phone wipes all three. The hub fetches MicroPython from `micropython.org` only when the phone asks, and hands on only a file whose SHA-256 is the one in the code.

## Confidence and the case against
Fairly confident. The page's serial half was run against real MicroPython on a simulated Pico, and the MicroPython half against a stand-in that follows the boot code's rules. Neither has been run from a real phone to a real Pico as this is written.

The case against keeping the password: browser storage isn't encrypted by the page, so anything that ever ran as the hub's page could read it, and anyone with the phone unlocked can set a Pico up and read the password off the Pico. The same is true of a gadget already set up, which holds it as plain text.

## Consequences
- A new kind of gadget needs nothing here: whatever set-up file the hub makes goes on the same way.
- A new outside connection, outbound only, over https, to `micropython.org`, with nothing of mine in it. It has no switch, because it only follows a tap.
- A newer MicroPython is a new name and SHA-256 in `micropython.ts`, and new names in the laptop's steps.
- An iPhone, Firefox and a laptop keep the file and Thonny.
