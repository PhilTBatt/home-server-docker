# The API's own data

The API keeps small files of its own here, mounted into its container at `/data`. Only this README is tracked; everything else is git-ignored.

- `mode.json`: the mode the hub is in (`MODES`, record 0068), so a restart keeps it. It holds the mode, when it started and ends, how it was set, how many phone alerts were being held (a count only, never the alerts) and the London day bedtime last started on its timer.
- `reminders.json`: the reminders, timers and timed mode switches (`REMINDERS`, record 0070), and the last day of reminders that went off, for Jarvis's feed. It holds what each reminder says, so keep it general. An unreadable one is moved aside to `reminders.json.bad`.
- `events/`: today's events feed (`EVENTS`, record 0093), one file per London day (`<date>.jsonl`), each line an event's number, time, kind and details: mode names, a reminder's id, counts, a session's name, whether the projector is on. Never anyone's words. Readable only by the API; earlier days' files are removed with the first event or read after midnight, or when the API next starts, apart from yesterday's while `DIARY` is on.
- `leave-nudge.json`: what the leave-now nudge has done today (`LEAVE_NUDGE`, record 0134): the London day, whether the buzz and the last call went, and whether On my way or who's home stopped it. Never a time or a train. Mode 600; another day's file is ignored.
- `dogs.json`: the dog log (`DOG_LOG`, record 0133): for the last 8 days, at most 100 entries, each whether the dogs were fed or walked, when, and whether from the phone or by voice. Never a name. Readable only by the API.
- `deckbuilder/runs.jsonl` and `deckbuilder/cards.json`: the deckbuilder's database (`DECKBUILDER`, record 0162): one run of the game a line as the game sent it (its id, seed, version, times, card ids, choices, floor, act, won and what ended it) plus when it came, the newest 1,000; and the card table, which Phil writes and the phone or Claude Code can tweak. Game data only, never anything personal. Readable only by the API.
- `notebook/entries.json` and `notebook/photos/`: the lab notebook (`LAB_NOTEBOOK`, record 0171): each entry's kind, title, notes, time, photo ids and when it was sent to the brain, and the photos as JPEGs with their location and camera details taken out, at most 1000 entries and 6 photos each, kept until deleted on the phone. Mode 600, the folders 700. Readable only by the API.
- `notify/held.jsonl`: the phone alerts held to be sent together (`NOTIFY_BATCH`, record 0115), one line each with when it was held and its title, never its message, link or the topic, and a count past 200. Readable only by the API; emptied when they're sent.
- `nightly-tests.json`: the last night's tests (`NIGHTLY_TESTS`, record 0118): the London day, the run-tests chore's id, its state, which suites failed (fixed ids), whether it timed out, why it was missed (fixed words) and whether the phone was told. Never the tests' output. Readable only by the API.
- `diary/written.json`: the last day the diary wrote (`DIARY`, record 0122), mode 600.
- `patterns.json`: 14 days of counts, minutes and ids, and the last 8 days' offers (`PATTERNS`, record 0123), mode 600.
- `memory-watch/sent.json`: the London day the swap warning last went (`MEMORY_WATCH`, record 0125).
- `backup-watch/sent.json`: the London day the missing-backups alert last went and the time of the last failed restore drill it said (`BACKUP_EXPECTED`, record 0144), mode 600.
- `image-updates.json`: the last check's digests and what the phone was told (`UPDATE_WATCH`, record 0126), mode 600.
- `deck/presses.json`: press counts per button id (`DECK`), mode 600.
- `office-days.json`: one-off office or home days (`OFFICE_DAYS`): dates and yes or no only, mode 600.
- `devices/devices.json` and `devices/names.json`: devices seen (MAC and IP addresses) and your names for them (`DEVICES`, record 0135), mode 600.
- `house-map.json`: the house map's rooms (names you typed and their squares) and each placed device's id and square (`HOUSE_MAP`), mode 600. Never an address.
- `room-twin.json`: the room in 3D: its size, up to 8 layouts of furniture, placed device ids and the projector, with your names for things (`ROOM_TWIN`, record 0170), mode 600. Never an address or a device's own name.
- `xbox/budget.json` and `xbox/kept.json`: the hour's call budget, and the XUID and any wait (`XBOX`, record 0138), mode 600 in a 700 folder.
- `playtime/sessions.json`: a year of play sessions (`PLAY_TIME`), mode 600.
- `commute.json`: office-day journeys for commute stats (`COMMUTE_STATS`): day, way, train times, minutes late and lost, and yes or no for the change, 400 days, mode 600. Never a station.
- `projects/next.json`, `projects/last.json` and `projects/last-read.json`: typed next steps, GitHub's waits and the last good read (`PROJECTS`, record 0140), mode 600.
- `football/watched.json`: the ids of matches unlocked by I've watched it and when (`FOOTBALL`, record 0154), mode 600 in a 700 folder.
- `location/`: where you are (`LOCATION`, record 0163), mode 700 with files of mode 600: `places.json` (yours, the only one you write; see `api/places.example.json`), `trail/<date>.jsonl` (every position the phone sent: time, coordinates, accuracy, and height, speed and heading when sent; days older than `LOCATION_KEEP_DAYS`, 90 unless set, are removed, even with `LOCATION` off), `state.json` (where you are, the last counted position, and where you were when today and yesterday began) and `days.json` (each day's positions, metres and visits, kept). The most sensitive files the hub has: they say where you live, work and go, and when the house is empty. They're in the restic backup, which is encrypted.
- `daymap/tally.json`: the day map's counts per London hour for 31 days: Jarvis's chats, wall pages opened and songs played, and the last song's time (`DAY_MAP`, record 0165), mode 600 in a 700 folder. Numbers only.
- `recap/said.json`: the date of the last Sunday recap Jarvis said (`RECAP_SUNDAY`, record 0166), mode 600 in a 700 folder. Nothing else: the recap itself is made fresh each time and never kept.
