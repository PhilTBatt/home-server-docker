# 0325. One log over two books

- Date: 2026-12-24
- Status: accepted

## Context
What had been made was written down in two places. The lab notebook (record 0171) held what was logged by hand: boards, prints, simulations and experiments, with photos, up to 4,000 characters of notes and a "Send to the brain" mark. The workshop log held what logged itself: every print the printer ended and every board built with a walk-through, with settings, cost, filament and whether it worked. Finding something meant knowing which of the two it was in. The Workshop now has one Log, and nothing already written may be lost.

## Options considered
- Move the notebook's entries into the workshop log's file: one store, and the simplest code from then on. It rewrites every entry and photo he has, changes the shape of a file the old version reads strictly, and drops the oldest entries when 1,000 are reached, where the notebook refuses new ones instead. Undoing the patch afterwards would leave the notebook empty. Not chosen.
- Move the workshop log's entries into the notebook: the notebook has no room for a print's settings, cost or filament, and the same undo problem. Not chosen.
- A third, new store that both are copied into: the entries would then be in two places and could disagree. Not chosen.
- Leave both files as they are and join them as they're read, with one small new file for the two things neither has a place for. Chosen.

## Decision
`GET /workshop-log/all` reads both books, puts them in one list by time, counts and narrows them by kind, and each row says which book it's from (`log` or `notebook`). A change goes back to the entry's own book. `workshop-log-marks.json` keeps whether a hand-logged entry worked and when a self-logged one went to the brain, by entry id and nothing else. A board logged by hand and marked counts in "What works best" with the rest. The + on the Log writes to the notebook, so there's one way to log something by hand; the workshop log's own "Log a build" box and its route went. `get_lab_notebook` reads what it always did, and so does `get_workshop_log`, but for its line on boards, which counts the ones marked by hand as the phone's does. Deleting a hand-logged entry moved from `/notebook` to the Log's routes, which take only the phone's own page.

## Confidence and the case against
Fairly sure. The strongest case against: two files behind one list is the kind of join that has to be remembered for good. Every later feature of the Log has to handle two shapes, two limits on notes (600 and 4,000 characters) and two answers to "what if it's full", where one move done once would have ended it. The answer is that the move can't be tested on the real entries before it runs on them, and it can't be undone by taking the patch out; this can. If the join gets in the way, one book can still be moved into the other later, with this list as the check that nothing went missing.

## Consequences
Nothing saved changes shape, so taking the patch out loses nothing from either book. The one thing the old version can't show is what the marks file holds: whether hand-logged entries worked, and which self-logged ones went to the brain. The file stays on disk, unused, and is read again if the patch goes back in. Two notes in the brain have two headings (`Lab notebook:` and `Workshop log:`), since notes already sent say the first. A search over the Log needs every word in the same entry, whichever book it's in.
