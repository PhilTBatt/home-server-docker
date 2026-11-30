# 0133. A small dog log

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for a dog log, saying he mostly doesn't handle the dogs, so it isn't needed much: keep it small. Buttons on the phone and Jarvis's code words log that the dogs were fed or walked, "has anyone fed the dogs?" answers from it, there are no reminders, and no names (personal things belong in the brain, not the code). It adds two kinds to the events feed, which CLAUDE.md calls security-sensitive, so it gets a record.

## Options considered
Where the log lives:
- **The events feed alone**: not chosen. The feed keeps only today and drops it at midnight, so "were the dogs fed?" at 00:30 or "when were they last walked?" the next morning would have nothing.
- **Its own small file, `api/data/dogs.json`** (mode 600, written whole), the last 8 days and at most 100 entries, plus an event for each: chosen.

What an entry holds:
- **Who did it**: not chosen. That's a name, and Phil said no names.
- **What, when, and how it was logged (`phone` or `voice`)**: chosen. Fixed words only, so nothing anyone says can get in. The events hold nothing at all.

Who may see the events:
- **`room`**: not chosen; guests at the wall don't need the household's routine.
- **`home`**: chosen, as Phil asked. The wall shows them outside guest mode, and the hub's token gets them.

The voice side:
- **Leave it to Claude with a read tool**: not chosen alone. It's slower, costs a question, and the logging would need a new hub action.
- **Code words matched in Jarvis's code**, behind `JARVIS_DOG_LOG`, spoken only, refused in guest mode like the other hub code words, plus `get_dog_log` for anything the words don't catch: chosen. There's no tool that writes to the log, for Claude Code or for Jarvis's Claude.

## Decision
`DOG_LOG=on` (off by default; not a switch chore) gives `GET /dogs` and `POST /dogs` (the hub's token, never the wall's), a Dogs card on the phone's Home tab, and `dogs.fed` and `dogs.walked` events (home, no details). `JARVIS_DOG_LOG=on` (needs `JARVIS_HUB_TOOLS=on`) adds the code words. The same thing within a minute counts once.

## Confidence and the case against
High that nothing changes with both off; medium on the code words, which are Claude's list of ways to say it.

The case against:
- **A second copy of the same facts.** The file and the feed both hold the times; they can't disagree in a way that matters, since the feed only adds a title, but it is one more file in `api/data`.
- **No undo.** A mistaken tap stays for 8 days, and "has anyone fed the dogs?" would then say yes. Adding a delete was left out to keep it small.
- **Guests can't log.** Someone looking after the dogs while guest mode is on can't use the code words; the phone is Phil's, so they'd ask him.
- **The routine is on disk and on the household's screens.** When the dogs eat and go out says when the house is likely empty, a little. It never leaves the server, and the wall shows it only outside guest mode.
- **Code words can misfire.** "I've fed the dogs" said about yesterday logs now. Questions are matched before statements, and a statement said as a question isn't logged.

## Consequences
- With `DOG_LOG` off, `/system/features` is exactly as before, both routes are 404s, nothing is read or written, and the card stays hidden.
- Logs hold the fixed words `fed`, `walked`, `phone` and `voice` only.
- Adding names, reminders, a write tool for Claude, or a wider audience for the events needs its own decision.
