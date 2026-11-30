# 0123. Jarvis notices patterns, and offers

- Date: 2026-11-29
- Status: accepted

## Context
Ideas doc 78: Jarvis notices patterns in what the hub already keeps and offers to help: a reminder snoozed again and again ("shall I move it to tomorrow?"), the usual train late four days running, switching to bedtime around the same time most nights ("shall I do it for you?"), and missed backups or checks. Phil's rules: he only suggests, nothing changes without Phil's yes, at most one suggestion a day (Claude's pick), never in bedtime or guest mode, never the same one twice in a week, and the data comes from what the hub already keeps. This is something Jarvis does unasked, and a new way for a timed mode switch to be set, so it gets a record.

What the hub keeps today doesn't reach back far enough on its own: the events feed keeps only today's day file and removes earlier days, the mode file holds only the current mode, the reminders file doesn't count snoozes, and the train alerts keep today's change lines in memory.

## Options considered
Where the days come from:
- **Keep the feed's day files longer**: not chosen. Those are whole events for the wall and the logs; keeping two weeks of them is a bigger change than this needs, and touches every kind.
- **Each module counts for itself** (snoozes in `reminders.json`, a mode history in `mode.json`): not chosen. It changes two saved files other patches also change, and spreads one feature over three modules.
- **A tally made from the events feed**: chosen. Every minute, and before each read, the API reads the feed's new events (the hub's own reach, by `seq`) and keeps, per London day, only: the minute of Phil's first own switch to bedtime that evening (by voice, typing, the phone or the owner; never a timed one), how many times each reminder id was snoozed, how many times a watched train changed, and how many backups ran well or failed. 14 days, in `api/data/patterns.json` (mode 600). No words, no reminder text, no station or train. Snoozes weren't in the feed, so a new kind `reminder.snoozed` (`owner`, the id only) is posted by the reminders module, only while `PATTERNS` is on.

How Jarvis offers it:
- **Jarvis's code says it aloud on a timer**: not chosen. He'd be speaking into the room unasked, maybe to no one, and it wouldn't be Claude's pick.
- **A line added to the next message he answers**: chosen. With `JARVIS_PATTERNS=on` Jarvis asks `GET /patterns` every 10 minutes; while the hub says one can be offered, the next message he answers (not a guest chat) first has his own code post `POST /patterns/offered` for the first pattern the hub lists, and only if the hub takes it gets a bracketed line from his code with that one pattern, at most once an hour. Claude offers it or not, as one short yes-or-no question at the end of the answer, and doesn't call `offer_pattern` itself. Posting before the line is added means a line is never added for an offer the hub refused, and the one-a-day rule doesn't depend on Claude calling a tool; the cost is that the hub counts it as offered even when Claude decides it doesn't fit.
- **The rules kept by Jarvis**: not chosen. The hub keeps them, so they hold across restarts and for Claude Code too: `POST /patterns/offered` is refused once one was offered that London day, in bedtime or guest mode, for a key offered in the last 7 days, and for a key that isn't a pattern now.

What a yes does:
- **Claude uses his usual tools**: not chosen. A nightly bedtime switch is a timed mode switch, which `set_reminder` can't set on purpose, and Claude could change the details.
- **A fixed action per pattern, done by the hub**: chosen. `POST /patterns/accept` works out what and when itself from the pattern: a one-off snoozed reminder moves to tomorrow at its first time; a repeating one skips to its next time; bedtime becomes a daily timed switch to bedtime at the time found; trains become a reminder 10 minutes before `TRAIN_ALERT_REMINDER` on weekdays or every day (only when `TRAIN_ALERT_DAYS` is exactly one of those); a missed backup becomes a reminder at 10:00 to look. Only for a key offered in the last 12 hours, once, never in guest mode. `accept_pattern` is a hub action, so Jarvis's code asks Phil's yes again with the fixed words for that key (and Claude Code asks), even after he said yes to Claude.

Claude's picks, each easy to change: 3 snoozes in a day (today or yesterday); 5 of the last 7 evenings, every one within 30 minutes of the middle one, rounded to 15 minutes, and not while `BEDTIME_FROM` or a repeating bedtime switch already does it; "late" means any change the train alerts sent (late, cancelled or moved), on each of the last 4 train days, today counted only once it has one; a missed backup is none good on the last 2 whole days, when one failed or backups ran well earlier in the 14 days; the switches `PATTERNS` (API) and `JARVIS_PATTERNS` (which needs `JARVIS_HUB_TOOLS=on` and `JARVIS_HUB_ACTIONS=on`); `offer_pattern` needs no yes, since it only notes the offer.

## Decision
With `PATTERNS=on` (which needs `EVENTS=on`) the API keeps a 14-day tally of counts and minutes from the events feed, finds the four patterns, and serves them at `GET /patterns` (`get_patterns`) with the one-a-day, mode and week rules; `POST /patterns/offered` and `POST /patterns/accept` record an offer and do its one fixed action. With `JARVIS_PATTERNS=on` Jarvis's code tells the hub it's offering the first pattern and, if the hub takes it, adds it to the next message he answers, Claude may offer it, and nothing changes until Phil says yes twice: to Claude, then to the code's question.

## Confidence and the case against
Medium that the patterns are the useful ones; high that nothing changes without a yes, and that nothing but counts and ids is kept.

The case against:
- **Two yeses.** Phil says yes to Claude's question and is then asked again by Jarvis's code. It's the only way the yes can't be skipped by what Claude writes; the cost is a second, short question.
- **Claude might not offer, or offer badly.** The line asks for one short question only when it fits; a model can still ignore it or word it oddly. The hub enforces the rules, not Claude.
- **The line costs tokens.** It's added at most once an hour while something can be offered, and only to a message he's already answering.
- **"Late" is broad.** A platform change counts as a change, so four days of moved platforms can look like four late trains. The words say "late, cancelled or moved".
- **Gaps lose days.** If the API is down across midnight, that evening's events weren't counted, since the feed removes earlier days. A missing day only makes a pattern less likely. Events from the last minute before midnight, after the last count, are still counted from the day before's events the feed keeps in memory.
- **A new event kind.** `reminder.snoozed` is `owner` only, with the reminder's id, so it never reaches the wall.
- **A new way to set a timed mode switch.** Only the bedtime pattern's accept sets one, to bedtime, at the time the hub found, after both yeses, and it's an ordinary reminder that `cancel_reminder` removes.
- **Anything with the hub's token can offer and accept.** It can already set and cancel reminders; accept is limited to the fixed actions of a pattern offered in the last 12 hours.

## Consequences
- With either switch off, Jarvis, the API, the wall and the MCP output are as before, apart from the new tools existing (404s while off), and `JARVIS_PATTERNS` on the switches page. `reminder.snoozed` is posted only while `PATTERNS` is on, so with it off the feed is as before.
- "Missed checks" beyond the backup (the nightly tests, the doctor) aren't counted yet: they post nothing to the feed. Adding one is a new pattern and needs only a line in this record's spirit, not a new decision, as long as it keeps to counts.
- A new pattern, a pattern that changes something other than a reminder or a timed switch, or Jarvis saying one aloud unprompted needs its own decision.
