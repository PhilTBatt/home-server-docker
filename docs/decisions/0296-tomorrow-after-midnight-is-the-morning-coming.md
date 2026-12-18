# 0296. "Tomorrow", said after midnight, is the morning coming

- Date: 2026-12-18
- Status: proposed

## Context
"I'm off tomorrow", said at half past midnight, turned off the alarm for the day after the one Phil was about to wake up to, so that morning's alarm still went off. The answer only said "tomorrow", so nothing gave it away. The wall's goodnight page already counts the night as going on until 4am.

## Options considered
- **Between midnight and 4am, "tomorrow" is the day he's about to wake up to, and every answer names the day**: chosen. It matches goodnight, and "Got it, Friday's a day off" shows at once if it got the wrong one.
- **Keep the calendar's tomorrow, and name the day**: the mistake would be heard, but he'd have to notice it half asleep and say it again.
- **Ask which day he means after midnight**: always right, but it's one more question at the worst time for one.

## Decision
The hub decides: Jarvis sends the word he heard with `said: true`, and the hub's morning and office days read it with the same 4am as goodnight. A button on the phone doesn't send `said`, because it changes the day written on it. Jarvis keeps the same rule only for what he asks before the hub is told.

## Confidence and the case against
Fairly confident: it's the pick in the 18 December queue, which Phil may still change. The case against: someone still up at 3am who hasn't been to bed may mean the day after. The day's name in the answer is what catches that.

## Consequences
Any new phrase with "tomorrow" in it that sets a day has to send `said` and name the day it gets back. Where Claude works the day out (a reminder, "I'm away until tomorrow evening"), the line with the time in it says which day "tomorrow" means until 4am.
