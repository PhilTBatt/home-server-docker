# The 3D printer on the hub: the plan (not built)

What was built instead: the printer is a Bambu Lab A1, so only option 4 here was built, starting with our own MQTT client, a pinned certificate and one merged state for the rest of the hub to read. `.claude/rules/printer.md` says how it works; where this plan and that file differ, that file is right. README's "The 3D printer" says how to set it up.

Written on 29 Nov 2026 for patch 93 (ideas doc 91). **Plan only**: there's no code in this patch, and you haven't said which printer you'll get. Your project brief lists a 3D printer as one of the interfaces that plugs into the hub, so this plan covers the four ways printers talk to other software, what each gives, how each signs in, and what the hub would build for each. Nothing here has been checked against a real printer.

## What the hub would show
The same for every printer, so the choice of printer only changes the reader behind it:
- **Progress**: percent done and time left, on a wall card and the phone.
- **Done**: when a print finishes, fails or is cancelled, an event in the feed and a phone alert (not urgent, so patch 70's batching and bedtime hold it).
- **Temperatures**: the nozzle and the bed, now and target, so "is it still hot?" has an answer.
- **State**: idle, printing, paused, done, error, offline.

Jarvis would read it with a hub tool and Claude Code with an MCP tool (`get_printer`), behind the same switch, like every source. Read-only first: pausing or cancelling a print is a bigger thing, so that would ask for your yes every time and need its own decision record.

## The options

### 1. Moonraker (printers running Klipper)
Klipper is open firmware many printers ship with or can run, and Moonraker is the web API that sits in front of it (Mainsail and Fluidd use it).
- **What it gives:** one HTTP request, `GET /printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed`, returns all four things. `print_stats` has `state`, `filename`, `print_duration` and the current and total layer; `virtual_sdcard.progress` is the progress estimate; `extruder` and `heater_bed` each have `temperature` and `target`. A websocket (`/websocket`, `printer.objects.subscribe`) pushes changes as `notify_status_update`, and with Moonraker's history turned on, `notify_history_changed` says when a job is `finished`, with its status. Its default port is 7125.
- **Auth:** an API key in the `X-Api-Key` header (or a login that gives a one-hour token). It also has `trusted_clients`, a list of addresses that get full access with no key at all. The docs I read don't show a read-only key: the key can do everything, including starting and cancelling prints and running G-code.
- **What the hub would build:** a reader that polls the one query above (every 30 seconds while printing, every 5 minutes otherwise), `PRINTER_URL` and `PRINTER_KEY` in `api/.env`. The websocket isn't needed for a card that changes every 30 seconds; polling is simpler to test against a stand-in.
- **Case against:** the key is full control, so the hub holding it is the hub holding the printer. Don't use `trusted_clients` for the server's address: then anything on the server could control it without a key.

### 2. OctoPrint (a Raspberry Pi in front of almost any printer)
- **What it gives:** `GET /api/job` has `state` and `progress.completion`, `printTime` and `printTimeLeft`. `GET /api/printer` has the temperatures (`temperature.tool0` and `temperature.bed`, each `actual` and `target`) and state flags (`printing`, `paused`, `error`, `ready` and more); it answers 409 when the printer isn't connected. Its events include `PrintDone`, `PrintFailed` (with a reason, `cancelled` or `error`) and `PrintCancelled`, pushed over a SockJS connection.
- **Auth:** an API key in `X-Api-Key` (or `Authorization: Bearer`). Keys are a user's key or an app key for a user (the Application Keys flow), and the global key is deprecated. Both reads above need only the `STATUS` permission, so a user of its own with only that permission gives the hub a read-only key. That's the best of the four for security.
- **What the hub would build:** the same reader shape, two GETs per poll.
- **Case against:** it's an extra computer (a Pi) to keep running and updated, unless the printer comes with it. It's the slowest-moving option, but also the most widely used.

### 3. PrusaLink (Prusa's own printers)
- **What it gives:** `GET /api/v1/status` has everything in one reply: `printer.state` (`IDLE`, `BUSY`, `PRINTING`, `PAUSED`, `FINISHED`, `STOPPED`, `ERROR`, `ATTENTION`, `READY`), `temp_nozzle`, `target_nozzle`, `temp_bed`, `target_bed`, and `job.progress` (percent), `job.time_remaining` and `job.time_printing` (seconds). `GET /api/v1/job` gives the job, or 204 when there isn't one. There's no push; you poll (Home Assistant's integration polls every 30 seconds).
- **Auth:** HTTP Digest, with the username `maker` and the password shown in the printer's settings (on the MINI, MK4, XL and CORE One). The v1 API needs firmware 4.7.0 or later (5.1.0 on the MINI). The password is full control, like Moonraker's key.
- **What the hub would build:** the same reader, one GET per poll. Digest auth is a challenge and a hashed answer: about 40 lines with `node:crypto`, no package.
- **Case against:** Prusa printers only. Digest uses MD5, which is weak; on your LAN only, it's what the printer offers.

### 4. Bambu Lab (LAN mode, over MQTT)
- **What it gives:** the printer is an MQTT server on port 8883, TLS only. The hub would subscribe to `device/<serial>/report` and get a status object with `gcode_state`, `mc_percent` (progress), `mc_remaining_time`, `nozzle_temper`, `nozzle_target_temper`, `bed_temper` and `bed_target_temper`. A `pushall` request asks for everything at once; the P1 series sends only what changed after that, and the write-up warns against asking more than every 5 minutes on a P1P.
- **Auth:** username `bblp`, password the printer's LAN access code (on its screen in LAN mode). The access code is full control, and it opens FTP and the camera too.
- **Bambu's own rules:** since its 2025 "Authorization" update, some commands in LAN mode need Bambu Connect. Its Developer Mode (on the X1, P1, A1 and A1 Mini, turned on at the printer) leaves MQTT, the live stream and FTP open, but can't use Bambu's cloud, and Bambu doesn't support it. I couldn't confirm from Bambu's own pages whether only reading the status works without Developer Mode. The MQTT format isn't documented by Bambu at all: the fields above come from a community write-up (OpenBambuAPI), so a firmware update can change them.
- **What the hub would build:** an MQTT client, which is the catch. The options are a package (needs your yes) or a small hand-written MQTT 3.1.1 client over `node:tls` (connect, subscribe, ping: a few hundred lines with tests). The printer's TLS certificate is its own, not one any browser trusts, so the hub would pin that one certificate rather than turn checking off.
- **Case against:** the most work, the least documented, and the one whose maker has already changed what outside software may do. Pick a Bambu for the printer, not for the hub.

## What all four would share
- One module, `api/src/modules/printer/`, with one reader per kind behind `PRINTER=off|moonraker|octoprint|prusalink|bambu` (off by default; off means nothing changes and `GET /printer` is a 404). The rest (the card, the events, the tools) doesn't care which reader.
- `GET /printer` with the hub's token, never the wall's; the wall gets only the trimmed card it shows, through `wallReads` like the weather.
- Events `printer.done`, `printer.failed` and `printer.cancelled` (owner audience, no facts beyond the state and minutes taken), and a phone alert through patch 70.
- Logs: the state, percent and milliseconds only. Never the key, the URL with the key, or the file name (file names are your words). The card would show the file name only if you want it.
- Tests: a stand-in server on `127.0.0.1:0` replaying each kind's real replies, a pasted fixture for the wall card, and an API test pinning keys and types, like patch 62's weather.
- **Security:** this is a new LAN connection from the API's container to the printer, and the hub would hold a secret that controls a hot machine. Read-only is the default; the key goes in `api/.env` only (git-ignored, never logged); and anything that moves, heats or stops the printer needs its own decision record and a yes each time.

## Later, not in the first build
- **The camera:** most of these can give a snapshot. A camera in the house sending pictures to the hub (and maybe the wall) is personal and needs its own record. Left out.
- **Moonraker's own notifiers** fire on events like `complete` and `error` with no hub at all. My understanding (not checked) is that they send through Apprise, which can post to ntfy. It's a fallback if you only want "done" on the phone, but then the hub and Jarvis don't know.

## Recommendation
Wait for the printer: build before buying works the other way here, since the reader depends on it. If the hub's link is part of the choice, Klipper/Moonraker or OctoPrint are the easiest and best documented, with OctoPrint the only one with a read-only key; PrusaLink is just as easy on a Prusa. A Bambu works, but over an undocumented protocol whose rules have changed once already. Confidence: high on the first three's APIs (from their own docs); medium on Bambu's (community docs, and Bambu's own pages don't say what reading needs now).

## What it would need from you
- Which printer, and which of the four it speaks (some speak two: Klipper printers can also run OctoPrint).
- Its LAN address fixed in the router, and the key, password or access code put in `api/.env` yourself.
- A yes to a package if Bambu's MQTT client isn't hand-written.
- A new decision record for the LAN connection and the secret, and another before the hub ever controls the printer.

## Sources
Checked on 29 Nov 2026:
- Moonraker's web API (the object query, websocket, `X-Api-Key`, one-shot tokens, `notify_history_changed`): https://moonraker.readthedocs.io/en/latest/web_api/
- Moonraker's configuration (`[authorization]`, `trusted_clients`): https://moonraker.readthedocs.io/en/latest/configuration/
- Moonraker's default port 7125: https://moonraker.readthedocs.io/en/latest/installation/
- Klipper's status reference (`print_stats`, `virtual_sdcard`, heaters): https://www.klipper3d.org/Status_Reference.html
- OctoPrint's job and printer APIs (`STATUS` permission, fields, 409): https://docs.octoprint.org/en/master/api/job.html and https://docs.octoprint.org/en/master/api/printer.html
- OctoPrint's auth (`X-Api-Key`, app keys, global key deprecated): https://docs.octoprint.org/en/master/api/general.html
- OctoPrint's push updates and events: https://docs.octoprint.org/en/master/api/push.html and https://docs.octoprint.org/en/master/events/index.html
- PrusaLink's OpenAPI spec (`/api/v1/status` fields, Digest auth): https://github.com/prusa3d/Prusa-Link-Web/blob/master/spec/openapi.yaml
- Home Assistant's PrusaLink integration (`maker`, firmware 4.7.0, 30-second polling): https://www.home-assistant.io/integrations/prusalink
- Bambu's LAN mode: https://wiki.bambulab.com/en/knowledge-sharing/enable-lan-mode
- Bambu's Developer Mode and third-party integration: https://wiki.bambulab.com/en/knowledge-sharing/enable-developer-mode, https://wiki.bambulab.com/en/software/third-party-integration and https://blog.bambulab.com/updates-and-third-party-integration-with-bambu-connect
- Bambu's MQTT (community, not Bambu's): https://github.com/Doridian/OpenBambuAPI/blob/main/mqtt.md

Not checked: OctoPrint's SockJS path (the push page doesn't give it), Moonraker's notifier options (past the part of the page read), and whether a Bambu in plain LAN mode still lets software read its status.
