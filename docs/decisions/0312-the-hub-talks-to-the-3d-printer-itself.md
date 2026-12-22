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
The hub is the printer's only local client: its own MQTT client over one pinned TLS connection, one merged state everything else reads, and the mode found out by what the printer refuses. `PRINTER` is one switch, off unless set. The address, serial and access code live only in `api/.env`: they're never sent to a browser, never logged and never put in an error. Watching works in every mode and for the phone, the hub's token and Jarvis; anything that changes the printer needs the phone's login; the wall has no controls. Nothing starts a print without a tap on the phone answering "Is the plate clear?", and that tap is a two-step, one-use challenge tied to the login, so no single request can start one. Jarvis can't start a print, and stopping or pausing by voice needs a yes. Files reach the printer by FTPS with `curl`, the access code passed on its input and never on its command line, checked against the same certificate.

## Confidence and the case against
Fairly sure of the shape; unsure of the details until a real printer answers, since every message was written from community notes and tested against a stand-in. The strongest case against is Developer Mode itself: it makes the 8-character access code the only lock on a heater and moving axes for anything on my Wi-Fi, and guests use the same Wi-Fi, which I'm not going to split. Staying bound to the cloud keeps Bambu's own authorisation in front of every command and keeps Handy working, and the hub still watches and switches the light. That is a real choice and the hub works either way: Developer Mode is only needed for control and starting prints from the hub. Bambu could also remove Developer Mode in a firmware update; then the hub falls back to watching.

## Consequences
- The hub works in all three modes and says, per control, what this printer took and what it refused, with one line why.
- In Developer Mode the access code is the whole lock, so it stays server-side, every route needs a credential, guest mode hides the printer and a lockdown closes the connection. Anyone on the Wi-Fi who learns the code from the printer's own screen can still drive the printer directly; the hub can't prevent that.
- A changed certificate stops everything until I trust it again from my phone: a nuisance after a factory reset, on purpose.
- Nothing else may connect to the printer's local MQTT, so no Home Assistant integration beside the hub.
- Firmware has to be updated while the printer is cloud-bound, before choosing LAN Only.
- Every field name, code and reply stays unproven until the first-day recording is checked against the stand-in.
