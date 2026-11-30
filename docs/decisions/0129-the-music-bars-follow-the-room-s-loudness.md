# 0129. The music bars follow the room's loudness

- Date: 2026-11-29
- Status: accepted

## Context
The wall's now playing look (`WALL_MUSIC`) draws 64 bars round Jarvis that pulse at random, because Spotify doesn't give the sound. Phil asked for the bars to follow the real sound in the room, from the room's microphone. That is a new use of the microphone, which ears owns (records 0035 onwards) and which stays muted until Phil unmutes it by hand (record 0079), so it gets a record.

## Options considered
What leaves ears:
- **The sound, or a spectrum of it, for the wall to draw**: not chosen. Sound would leave ears for the first time, cross Jarvis and the hub, and reach every screen.
- **One loudness number, 0 to 100**: chosen. `ears/src/loudness.ts` turns each 100 ms frame's level (the same RMS `levels.ts` already works out for the room's background) into a number on a decibel scale from -60 dB to -12 dB, and gives the average of the last three frames heard in the last half second. Nothing else is kept: no sound, no history beyond half a second of numbers.

When ears measures it:
- **Always, with its own `arecord`**: not chosen. It would open the microphone when nothing else has it open.
- **Only while ears already listens for the wake word**: chosen. The number comes from the frames the listener already reads while it's unmuted and a chat waits with `JARVIS_EARS=wake`, and only while no chat holds the wake word (so never during Jarvis's own voice, the same rule as the room's background level). Muted, failed, recording or working, ears answers `null`, and its meter is cleared whenever listening stops. `EARS_LOUDNESS=on` needs `EARS_WAKE=on`.

How it reaches the wall:
- **Ears posts to the hub**: not possible. Ears is on its own isolated network with no published port, and the API must stay off it.
- **Jarvis passes it on**: chosen. Jarvis already talks to both. With `JARVIS_MUSIC_BARS=on` (needs `JARVIS_WALL=on` and `JARVIS_EARS=wake`) he posts `{ "level": null }` to `POST /wall/loudness` every 5 seconds; the hub answers `wanted: true` only while a screen has read `GET /wall/loudness` in the last 5 seconds, and only then does he read ears's `GET /loudness`, passing its number on every 250 ms. A 404 from the hub (switched off) waits a minute.
- **In `GET /wall/jarvis`'s long poll**: not chosen. Four changes a second would wake every screen's main read and redraw.

What the hub does:
- `MUSIC_BARS=on` (needs `WALL=on` and `WALL_MUSIC=on`; a wall setting, not a switch chore) adds the two routes and `musicBars: true` to the picture. `POST /wall/loudness` takes the hub's token only, a body of exactly `{ level }` (whole 0 to 100 or null, 64 bytes at most), 20 a second at most. `GET /wall/loudness` is added to `wallReads`. The hub keeps one number for one second, in memory, and gives `null` unless the last thing Jarvis reported to the wall was `muted: false` (unknown counts as muted), and a mute drops the number it had. Both routes log warnings only; one line a minute holds counts, and only in a minute a screen read (Jarvis's every-5-seconds `null` isn't counted as a post).
- The wall reads it every 250 ms only while the now playing look is up, the picture says `musicBars`, Jarvis says ears is unmuted, the page is in view and reduced motion isn't asked for. With a number the bars take its height (`mb-live`, one CSS variable on the ring, each bar's own share set once); with `null`, a failure or any of those false, the old random beat comes back.

Tools: none. The rule that every new source is readable by Jarvis's hub tool and Claude Code's MCP is set aside: this isn't a source the hub reads but a number passing through for the bars, and giving an AI a live reading of how loud the room is would be a new use of the microphone in itself.

## Decision
Ears gives one loudness number while it's already listening and unmuted, Jarvis carries it to the hub only while a screen is showing the bars, and the hub gives it to the wall only while ears is known to be unmuted. Off by default on all three sides (`EARS_LOUDNESS`, `JARVIS_MUSIC_BARS`, `MUSIC_BARS`); with any off, the bars beat at random as before.

## Confidence and the case against
High that no sound leaves ears and that muted means muted: ears, the hub and the wall each check. Medium on the scale (-60 to -12 dB) and the 250 ms cadence, which are guesses until it's tried on the projector with music playing.

The case against:
- A loudness number is still something about the room: in guest mode anyone at the screen sees the bars follow their voices as well as the music. It's a number with no words in it, so guest mode doesn't change it, but Phil may want it off then.
- The bars follow the microphone, not the song, so they jump when someone speaks and lag the music by about half a second.
- Four small requests a second from the projector and from Jarvis while music plays, on a weak chip. They stop when the look isn't up.
- Without the wake word (`JARVIS_EARS=push`) there's no number at all, and while Jarvis speaks or a recording runs the bars fall back to the beat.

## Consequences
The first number derived from the microphone that leaves ears. Anything more (a spectrum, a beat, a longer history, a tool that reads it) needs its own record. Ears's route list and its view are unchanged apart from `GET /loudness`, which exists only with `EARS_LOUDNESS=on`.
