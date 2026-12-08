# 0219. Jarvis says what's new after an update

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Patches add things Jarvis can do, and Phil only finds out by reading the steps. He wants Jarvis to tell him ("since yesterday I can undo things"), and the phrases page planned later should mark the new ones. Saying it by himself is something new Jarvis does unasked.

## Options considered
- A file in the repo, `jarvis/whats-new.md`, one plain line per new thing with the switch it needs, read at start; he says the ones not yet told, once, when he's quiet in normal or coding mode, and "what's new?" says them on request: chosen. The file is reviewed with each patch like the code.
- Reading git's commit messages: not chosen. They're written for the history, not to be spoken, and they'd mention switches that are off.
- Only on request, never unprompted: not chosen; Phil asked to be told.

## Decision
With `JARVIS_WHATS_NEW=on` (off by default), Jarvis reads `jarvis/whats-new.md` at start, keeps the lines whose switch is on, and, starting 15 seconds after start and then every minute while any are untold, says the untold ones (five at most) when he's quiet and the mode lets him speak like the Sunday recap (normal and coding); never in guest mode. "What's new?" says them, or the latest three when none are new. What's been told is kept by its words in `jarvis/data/whats-new.json` (mode 600). Each patch that adds something Phil can do adds a line.

## Confidence and the case against
Fairly sure. The case against: another thing he says by himself, which Phil may not want straight after a restart; and a line for a switch that's on but broken would be said anyway. The mode rules and "once only" keep it small.

## Consequences
Every later patch needs a line in the file, or Phil isn't told. The phrases page (later) can read the same file to mark new phrases.
