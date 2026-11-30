# 0169. Jarvis hears the house: labels only, while the microphone is unmuted

- Date: 2026-11-30
- Status: accepted

## Context
Phil wants Jarvis to notice sounds around the house (an appliance finishing, the doorbell) and tell him. That is a new use of the room's microphone, which ears owns (records 0035 onwards) and which stays muted until Phil unmutes it by hand (record 0079), and it makes Jarvis say something nobody asked for, so it gets a record. Phil's answer (30 Nov, Claude's pick he accepted): it works only while the microphone is unmuted, with no yes of its own, and any sound model or package still needs his own yes. So this record covers the plumbing and one model-free detector; the model is planned in `docs/plans/house-sounds-model-plan.md`.

## Options considered
When ears listens:
- **Always, with its own `arecord`, or with its own yes**: not chosen. Phil chose unmuted only.
- **Only while ears already listens for the wake word**: chosen, the same rule as the loudness number (record 0129). The sound comes from the frames the wake-word listener already reads while ears is unmuted and a chat waits with `JARVIS_EARS=wake`, and only while no chat holds the wake word, so Jarvis's own voice is never looked at. `EARS_SOUNDS` needs `EARS_WAKE=on`. Stopping listening clears the detector; a mute (the switch, or ears asked while muted or failed) forgets every label kept.

What ears makes:
- **Sound, a spectrum or an embedding**: not chosen. Nothing about the sound leaves ears.
- **A label from a fixed list and the time**: chosen. The list is `beeping`, `doorbell`, `knocking`, `alarm` and `dog`, the same in ears, Jarvis and the hub, each checking it.
- **Which detector today**: a sound model needs Phil's yes, so `EARS_SOUNDS=beeps` is the only setting besides `off`: `ears/src/sounds.ts` looks at each 32 ms window (a 512-point FFT in TypeScript, no package) for one note between 400 Hz and 5 kHz holding at least 60% of the window's power at a level above a floor, and calls three beeps of 0.1 to 2 seconds on the same note (within two FFT bins) inside 12 seconds `beeping`, then waits a minute before calling it again. The other four labels wait for the model.

Ears keeps at most 20 labels for 10 minutes, in memory, each a number, the label and the time; `GET /sounds?after=<n>` (ears's token, only with `EARS_SOUNDS` set) gives them, and gives none while muted or failed. Ears logs the number and the label, never the sound.

How it reaches the hub:
- **Ears posts to the hub**: not possible. Ears is on its own isolated network and the API must stay off it.
- **Jarvis passes it on**: chosen, as with the loudness number. `JARVIS_HOUSE_SOUNDS=on` or `say` (needs `JARVIS_EARS=wake` and `JARVIS_HUB_TOOLS=on`) asks ears every 2 seconds, skips what ears already had when he starts (and after ears restarts), and posts each new label to the hub's `POST /sounds`. A 404 from either side is said once and waits a minute.

What the hub does:
- `HOUSE_SOUNDS=on` (not a switch chore) adds `POST /sounds` and `GET /sounds`, the hub's token only (never the wall's). A post is exactly `{ label }`, 64 bytes at most. The hub keeps a label and its time for 24 hours, at most 50, in memory only. It refuses (kept: false, nothing posted) in guest mode, while the last thing Jarvis told the wall was that ears is muted, the same label again within 30 seconds, and over 30 an hour.
- A kept label posts the events kind `sound.heard`, audience `home` (never guests' screens), with only `{ label }`; the wall's Today page shows it as "House sounds". Logs hold the label's index and why one was refused, never words.
- Readers: `GET /sounds`, Claude Code's and Jarvis's `get_house_sounds`, and the events feed.

What Jarvis says:
- **Nothing, only the events feed**: `JARVIS_HOUSE_SOUNDS=on`.
- **A fixed line, unasked**: `JARVIS_HOUSE_SOUNDS=say`. Only labels the hub kept, within the last 2 minutes, at most 5 waiting, said when he's quiet: "Something's beeping.", "I think that was the doorbell." and so on. Said in normal, coding and gaming mode (a doorbell matters mid-game); shown, not said, in bedtime and away; in guest mode not even named. Never an alert to the phone.

## Decision
Ears labels sounds only while it's already listening and unmuted, with a model-free beep detector until Phil says yes to a model; Jarvis carries labels to the hub and, with `say`, says a fixed line; the hub keeps labels in memory, refuses them in guest mode or while ears is muted, and posts `sound.heard` to the household's events. Off by default on all three sides (`EARS_SOUNDS`, `JARVIS_HOUSE_SOUNDS`, `HOUSE_SOUNDS`).

## Confidence and the case against
High that no sound leaves ears and that muted means muted: ears gives nothing while muted and forgets on a mute, and the hub refuses while Jarvis says it's muted. Medium-low on the beep detector's numbers: they're tuned on made-up tones in tests, not on a real washing machine through the real microphone.

The case against:
- The beep detector will be fooled: music, the TV, a game and a phone all beep. It never says which appliance.
- Listening to the room for anything but the wake word is a step further than ears has gone, even as labels. A label with a time ("doorbell, 14:02") is still something about the household.
- Jarvis speaking unasked about a beep may annoy more than help; `on` keeps it to the events feed.
- Without the wake word (`JARVIS_EARS=push`) nothing is heard, and while Jarvis speaks or a recording runs nothing is looked at.

## Consequences
The second thing derived from the microphone that leaves ears, after the loudness number. A new label, a sound model, keeping labels on disk, a phone alert, or listening while muted each needs its own record and Phil's yes.
