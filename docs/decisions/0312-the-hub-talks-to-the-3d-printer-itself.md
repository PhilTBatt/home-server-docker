# 0312. The hub talks to the 3D printer itself, over the home network

- Date: 2026-12-22
- Status: accepted

## Context
A Bambu Lab A1 is arriving. I want the hub to watch it (status, progress, layers, time, temperatures, filament, faults), control it (pause, resume, stop, light, speed) and start prints I've sliced, on the phone, the wall and through Jarvis, whether the printer is bound to Bambu's cloud or in LAN Only with Developer Mode. The printer's local interface is MQTT over TLS on port 8883 with a certificate from Bambu's own authority, FTPS on 990 for files, and a login that is the 8-character access code on its screen. None of it is officially documented, and since 2025 the printer refuses commands from anything but Bambu's own software unless it's in Developer Mode.

## Options considered
- Home Assistant with the ha-bambulab integration: a whole new system and container for one device, and a second local client beside anything else. Not chosen.
- The `mqtt` package: about 15 dependencies and a 2026 advisory batch (an unexpected packet could crash the process), for a protocol the printer speaks only a small part of. Not chosen: the hub has its own MQTT 3.1.1 client instead, a few hundred lines with tests that split the byte stream at every offset.
- Bambu's cloud API: needs my Bambu account on the server and stops working the day I choose LAN Only. Not chosen.
- Switching certificate checking off: the usual community answer, and it would let anything on the Wi-Fi pretend to be the printer and be handed the access code. Not chosen: the hub keeps the SHA-256 of the certificate it's shown the first time and refuses any other before sending a byte. Trusting a changed one again is a tap on the phone, behind a question, by the phone's own login only.
- Guessing or remembering the printer's mode: no report field says Developer Mode is on, and the mode can change at the printer's screen. Not chosen: each thing (the light, pause/resume/stop, speed, starting) is unknown until the printer answers that kind of command, and it's all forgotten at every reconnect.
- Controls on the wall, or Jarvis starting prints: not chosen. A print heats a nozzle and moves a bed with nobody checking the plate.

## Decision
The hub is the printer's only local client: its own MQTT client over one pinned TLS connection, one merged state everything else reads, and the mode found out by what the printer refuses. `PRINTER` is one switch, off unless set. The address, serial and access code live only in `api/.env`: they're never sent to a browser, never logged and never put in an error. Watching works in every mode and for the phone, the hub's token and Jarvis; anything that changes the printer needs the phone's login; the wall has no controls. Nothing starts a print without a tap on the phone answering "Is the plate clear?", and that tap is a two-step, one-use challenge tied to the login, so no single request can start one. Jarvis can't start a print, and stopping or pausing by voice needs a yes. Files reach the printer by FTPS with `curl` (the one addition to the API's image), the access code passed on its input and never on its command line. curl can't check a bare certificate fingerprint, so the hub also keeps the SHA-256 of the pinned certificate's public key and gives curl that (`--pinnedpubkey`), with TLS required; a different key stops the upload before anything is sent, and with no key kept nothing is sent at all.

## Confidence and the case against
Fairly sure of the shape; unsure of the details until a real printer answers, since every message was written from community notes and tested against a stand-in. The strongest case against is Developer Mode itself: it makes the 8-character access code the only lock on a heater and moving axes for anything on my Wi-Fi, and guests use the same Wi-Fi, which I'm not going to split. Staying bound to the cloud keeps Bambu's own authorisation in front of every command and keeps Handy working, and the hub still watches and switches the light. That is a real choice and the hub works either way: Developer Mode is only needed for control and starting prints from the hub. Bambu could also remove Developer Mode in a firmware update; then the hub falls back to watching.

## Consequences
- The hub works in all three modes and says, per control, what this printer took and what it refused, with one line why.
- In Developer Mode the access code is the whole lock, so it stays server-side, every route needs a credential, guest mode hides the printer and a lockdown closes the connection. Anyone on the Wi-Fi who learns the code from the printer's own screen can still drive the printer directly; the hub can't prevent that.
- A changed certificate stops everything until I trust it again from my phone: a nuisance after a factory reset, on purpose.
- Nothing else may connect to the printer's local MQTT, so no Home Assistant integration beside the hub.
- Firmware has to be updated while the printer is cloud-bound, before choosing LAN Only.
- Starting a print is two requests from the phone's own login, the second carrying a one-use answer from the first, after the question "Is the plate clear?". There is no other way to start one: not Jarvis, not Claude Code, not the wall, not the hub's token.
- What is and isn't verified on the file upload: the public key of the certificate on the control connection is checked by curl against the one the hub pinned over MQTT. Not yet checked on a real printer: that the printer shows the same certificate on port 990 as on 8883 (if it doesn't, uploads are refused with a plain line and nothing is sent, and this needs another look), and that curl applies the same check to the data connection.
- Sliced files are kept on the hub (up to 1 GB, oldest trimmed first), private and under Forget. Files sent to the printer stay on its card.
- Every field name, code and reply stays unproven until the first-day recording is checked against the stand-in.
- The hub pings my phone when a print finishes or fails, and Jarvis says it aloud by himself in normal and coding mode (the same rule as a game's achievement: never in bedtime, away or guest mode). A finished print waits for the morning if I'm asleep; a failed one wakes me only if the printer still has a heater on. The ping names the file and never carries the camera's picture, since pings go through a public service. The hub's feed gets only that a print started, finished or failed.
