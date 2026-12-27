# 0366. Bank holidays are days off by themselves

- Date: 2026-12-27
- Status: accepted

## Context
The hub plans a morning around two lists: the days Phil goes in (`OFFICE_DAYS`) and the days he's woken (`MORNING_DAYS`). Both go by the weekday alone, so on a bank holiday it woke him and watched his trains unless he'd said he was off the night before. When office days were built, "I'm not going in" was meant to cover it, because a list of bank holidays would have been a new thing to ask outside. Since then the wall's calendar works them out on the server. A pretend week over New Year showed the wake-up on New Year's Day, and Phil said bank holidays are days off.

## Options considered
- **Leave it to him to say so**: it's the one day he's least likely to think of it. Not chosen.
- **Ask him the evening before**: another question to answer, for something with one usual answer. Not chosen.
- **Read them from his calendar**: only there when the calendar is on and holds them. Not chosen.
- **Count them as days off, and let him say otherwise** (chosen).
- **A switch**: nobody would flip it more than once, so by record 0260 it doesn't get one.

## Decision
A bank holiday in England is a home day and a day off: no office day, train alerts, leave-now nudge, good morning or wake-up light. Saying he's going in makes it an ordinary office day, and cancelling the day off puts just the morning back. A day off he's said himself still wins over both.

What he set for particular weekdays himself (reminders, routines on weekdays) is left alone.

## Confidence and the case against
High for the dates: they're worked out, and `holidays.test.ts` holds them. The case against: a bank holiday he works from home isn't woken for unless he says so, which is the opposite of before, and a one-off bank holiday isn't known.

## Consequences
- `usuallyIn` in `api/src/modules/office/days.ts`, `goesIn` in `api/src/modules/trains/alerts.ts` and `isOff` in `api/src/modules/morning/morning.ts` hold the rule.
- `api/data/morning.json` can hold one more list, `on`. A version from before this ignores it, so taking the patch out is safe.
