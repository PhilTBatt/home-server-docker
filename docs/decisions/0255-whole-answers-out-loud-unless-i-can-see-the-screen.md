# 0255. Whole answers out loud, unless I've said I can see the screen

- Date: 2026-12-15
- Status: accepted; how long he can speak for, and what a guest hears, in 0261

## Context
With `JARVIS_SHORT_SPOKEN=on` and the wall switched on, Jarvis said only the part of an answer before its first blank line and left the rest to the wall. He can't tell whether the projector is on or whether Phil can see it, and usually neither was true: asked for a detailed description, he said one sentence of it. His instructions also told him Phil was "seeing them on screen".

## Options considered
- **Whole answers by default, with short ones while Phil says he can see the screen**: chosen (Phil). He says it however he likes ("I can see the screen for the next hour", "until 9", "I can't see the screen"), and it goes back by itself when the time's up.
- **Whole answers always**: not chosen. With the screen in view, a headline and the detail to read is better, and the server will have a screen of its own later.
- **Short by default, with "say all of it" to hear the rest**: not chosen. It's wrong most of the time today.
- **Working it out from the projector being on**: not chosen. The projector being on doesn't mean he's in the room or looking at it.

Phil's picks: the phone works the same as the room, and quick questions still get one to three sentences. Claude's picks, not discussed: with no time given it lasts until he says otherwise, but never past 4 in the morning or a restart, so a forgotten one can't last for days; it covers typed questions too; and a wording is only his code's when it's all he said, so "Tell me about the server. Keep it short." still goes to Claude whole.

## Decision
Every answer is said out loud in full, in the room and on the phone, and his instructions no longer say Phil can see them. `jarvis/src/screen.ts` catches the wordings above and keeps the time it ends in memory. Until then each question carries a line asking for the answer first, then a blank line, then the detail, and only the first part is said. `JARVIS_SHORT_SPOKEN` is gone: there's nothing to switch on.

## Confidence and the case against
Confident about the default, since it's what went wrong most. The case against: a long answer now takes as long as it takes to say, and cutting him off needs "Hey Jarvis" and interrupting switched on. Long lists are the worst of it, so his instructions ask for the few that matter, how many are left, and an offer of the rest.

## Consequences
The detail is never lost because a screen was off. When the server has a permanent screen, short could become the default again by starting with the setting on, which would be a new record.
