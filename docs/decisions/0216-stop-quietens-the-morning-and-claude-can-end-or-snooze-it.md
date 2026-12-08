# 0216. Stop quietens the morning, and Claude can end or snooze it

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
On 2 Dec Jarvis said "Time to get up" every 2 minutes and Phil couldn't stop him: "Hey Jarvis, stop the alarm" and "I'm awake" in other words went to Claude, which had no way to end or snooze the morning, and only the exact words I'm up and five more minutes worked, said out loud. Phil chose what stop should do: quieten Jarvis, check on him again after 5 minutes, and carry on until he says he's up, because falling back asleep is his worst daily annoyance.

## Options considered
- Stop quietens for 5 minutes, the same as five more minutes, with its own line saying he'll check back: chosen (Phil's option 1). The hub already has the snooze and its 5 minutes, so nothing changes there.
- Stop ends the morning like I'm up: not chosen. Half asleep, "stop" doesn't mean he's up.
- Stop quietens until a fixed later check that isn't a snooze: not chosen. It's a snooze in all but name, and one rule is easier to trust.
- Claude ends or snoozes the morning through tools with no yes: chosen, so any wording works, from the room or the phone. They're small, and they only act while the morning is waking him (the soft sound, the morning lines, or a snooze): the MCP server asks the hub's morning first and refuses otherwise, because the hub itself takes I'm up from two hours before the wake-up time.
- The same tools behind Phil's yes on the phone: not chosen. Half asleep with the phone across the room, a yes is the thing he can't do, and I'm up said out loud already ends it with no yes.

## Decision
While Jarvis is saying morning (or it's snoozed), stop, stop the alarm, be quiet, shut up, that's enough and the like count as five more minutes, with his own line saying he'll check back. With `JARVIS_MORNING=on`, Jarvis's copy of the hub's MCP server is started with `MCP_MORNING=on`, which adds `end_morning` and `snooze_morning`: they post the hub's I'm up and five more minutes with `by` voice, need no yes and don't depend on `JARVIS_HUB_ACTIONS`. Claude Code never gets them.

## Confidence and the case against
Fairly sure. The case against: Claude can now end the morning, so text Claude reads (a looked-up page, a note) could in principle steer it into ending Phil's alarm, and then nothing checks on him. The descriptions tell Claude to act only for Phil himself and to snooze when unsure, and the tools refuse unless the morning is already waking him, so nothing read the night before can end it early, but inside that window the guard is Claude's judgement, not a yes. And stop no longer stops a long answer the same way during the morning: it snoozes as well.

## Consequences
"I'm awake, you can stop now" from the phone or the room works, and stop never means he's up. A morning snoozed by stop starts again 5 minutes later, inside the hour after the wake-up time, as five more minutes always has. The yes rules stay as they were for every other tool.
