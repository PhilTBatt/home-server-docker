# 0228. Routines run only Jarvis's code words

- Date: 2026-12-08
- Status: proposed; starting one at a set time is decided in 0298

## Context
Phil wants routines by voice: "when I say I'm off, end the morning, keep the trains up and put the wall on standby", with a page listing them all (2 Dec, "yeah handy"). A routine is several things done on one phrase. Done by Claude, each run would cost a Claude answer and could do anything Claude can; done by Jarvis's code, it's quick and only does what his code words already do.

## Options considered
- Steps as tool calls Claude makes when the name is said: not chosen. Every run costs a Claude answer, and a saved step could make Claude do anything, outside the yes Phil gave when it was saved.
- Steps as Jarvis's spoken code words, run in turn by his code: chosen. Each step runs by its own rules, exactly as if Phil had said it, and a step that isn't a code word is skipped rather than sent to Claude.
- Starting routines at set times: not chosen for now. Do it later (record 0223) can start one thing at a time; a timed routine is a later step.

## Decision
With `ROUTINES=on` in the hub and `JARVIS_ROUTINES=on`, the hub keeps up to 20 routines, each a name and 1 to 5 steps of Phil's own words. Claude saves and removes them only after Phil's yes, with the steps read back. Said in the room, on its own and not as a question, a routine's name makes Jarvis's code run each step that's one of his code words in turn, skipping the rest, never in guest mode or page-making mode, never typed, and only for Phil's voice when voice ID is on, checked as his (a voice too short to check doesn't count). While a step runs, nothing can be sent to Claude: a step his code turns down when it comes to it is skipped too. From the phone, it says routines run in the room.

## Confidence and the case against
Fairly sure. The strongest case against is that a routine's name could be said by accident, or by someone on the TV, and set off several things at once. Each step still follows its own rules (anything that asks first still asks), voice ID limits it to Phil's voice when it's on, and a question never runs one.

## Consequences
Anything new that becomes a code word can be a step with no more code. The phone page's Routines card lists them. A routine can't do what only Claude can, like a look-up; that's on purpose.
