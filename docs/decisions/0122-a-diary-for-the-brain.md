# 0122. A diary for the brain

- Date: 2026-11-29
- Status: accepted (Phil, 8 Dec 2026)

## Context
Ideas doc 77: "a diary for the brain", so that "what did I do last Tuesday?" works later. The events feed (records 0093 and 0108) already lists what happened on the hub each day, but keeps only today: earlier days' files are removed after midnight. The brain's inbox (`/memory/inbox`) is where new notes land, and Jarvis can search the whole brain, inbox included. Until now the hub wrote a note only when Phil asked (a voice note, an upload, brain questions); the diary writes one into his notes every morning unasked, so it gets a record.

## Options considered
What the note says:
- **Each event's title, or its facts** (where a mode went, a container's or session's name, a reminder's id, the time): not chosen. Facts like a session's name are the owner's, the contract asks for counts and kinds only, and a time line per event is the feed again.
- **The total and each kind's count, every audience counted (owner reach)**: chosen. It's only ever in Phil's own notes, so nothing he may see is held back, but no fact's value or time is written.

Where yesterday comes from:
- **A running tally the diary keeps itself**, polled from the feed in memory or saved to its own file: not chosen. It loses the minutes before midnight or across a restart, and duplicates what the feed already saves.
- **The feed's own file, kept one day longer while `DIARY` is on** (`keepYesterday` in `createEventStore`): chosen. Read through the feed's strict `readEvent`, so a damaged or edited line is left out. With the switch off the feed removes it as before.

How it's written:
- **Through `POST /memory/inbox`**: not chosen. It needs `MEMORY_UPLOAD` and the hub's token inside the API.
- **`saveNote` straight into the inbox folder**: chosen. The same naming and never-overwrite rule as an upload.

## Decision
With `DIARY=on` (needs `EVENTS=on`; off by default, not a switch chore), the API checks every minute and, from 06:00 London time, writes one note for yesterday into the brain's inbox, `<today>-diary-<yesterday>-<weekday>.md`: the day in words, the total and `kind: count` lines. The day last written, and when the last note was saved, are kept in `api/data/diary/written.json` (mode 600) so it's written once. The diary's own note shows up the next day as a `note.arrived` event; the first one counting a single note within 15 minutes of that time is left out of the next diary, so a quiet day after a diary gets no diary, rather than every day writing one about the last.

## Confidence and the case against
High that nothing changes with it off and that no event's words reach the note.

The case against:
- **Counts alone may be too thin** to answer "what did I do": "mode.switched: 2" says modes changed, not to what or when. Adding which modes or times is easy later but writes more of his day into notes, so it needs its own decision.
- **One more note every morning** lands in an inbox Phil sorts by hand; quiet days are skipped, but a busy week is seven notes.
- **Yesterday's events file stays on disk a day longer** (until the next midnight), with the same mode 600 and the same facts.
- **A day is lost** if the API is down from before midnight until after the next midnight, or if the file can't be read; it never writes older days. An unreadable `written.json` stops the diary rather than risk a second note.
- **A crash between the note and `written.json`** writes that day's note twice.

## Consequences
- The brain gains a dated, searchable trail of the hub's days, readable by Jarvis's brain tools and Claude Code with no new tool or route.
- Logs hold the day, counts and an error's code, never the note.
- A diary with words, facts or times in it, one written anywhere but the inbox, or one that reads anything but the events feed, needs its own decision.
