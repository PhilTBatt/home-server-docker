# 0300. Thirteen more of Jarvis's switches are how he works, and one log switch covers both logs

- Date: 2026-12-18
- Status: proposed

## Context
Record 0260 built in the first 30 of Jarvis's switches and left the rest for later, one area at a time. Phil's report of 18 December has all 13 of these on. Each of the hub's parts they ask for is built in, or is off at the hub when it's off, so a second switch on his side only gave two places to turn the same thing off.

## Options considered
- **Build them in, with the hub's tools as the one switch they need**: chosen. Without `JARVIS_HUB_TOOLS=on` he has no token for the hub, so none of them could work anyway.
- **Leave them until the hub's own switches are joined with his**: not chosen. These 13 have no choice left in them, so they don't need that work.
- **Keep `words` for the wall's pages and slideshows** (your words open them, he can't by himself): not chosen. Phil has both on, nothing he opens needs a yes, and a page closes by itself.

## Decision
Built in: session notes, brain questions, guest mode, the hub's modes, reminders said aloud, the bins line, what he's doing on the wall, the wall's pages, slideshows, the brain's summary for the wall, days off, routines and the page review by voice. Guest mode needs nothing. Session notes are there whenever the Claude Code sessions have kept any. The other 11 come with `JARVIS_HUB_TOOLS=on`, and without it they aren't there at all: no words, no tools, nothing asked of the hub.

Look-ups are now logged with `JARVIS_LOG`, instead of their own `JARVIS_WEB_LOG`.

A line left in `jarvis/.env` for any of these 14 does nothing, whatever it says, and never stops him starting. He lists them when he starts, as with the first 30.

When the hub says one of them is switched off, he says nothing about it. Before, he printed a line telling you which switch to set. He still says, once, when the hub can't be reached or is too old.

## Confidence and the case against
Confident for Phil: his instructions, his list of tools, what his tool server is told and the phrases on his phone were compared before and after with his settings, in his own chat and a guest's, and nothing differed. The case against: none of the 13 can be turned off by itself any more, and two do something unasked. The bins line is said aloud once, the evening before, and reminders are said when they're due. Both stop if their part of the hub is off. For anyone who had `JARVIS_LOG` on and `JARVIS_WEB_LOG` off, the questions he looks up are now kept on the server, in `jarvis/data/look-ups.jsonl`.

## Consequences
The page review bins pages, so binning by voice can't be switched off in his settings; only Phil's spoken words do it, a guest can't, and "bring that page back" undoes it. The lab's experiments can't try session notes on and off any more. `Config` keeps a field for each of these, so a test can still build a small chat without them, and the switches that only repeat one of the hub's can be joined the same way next.
