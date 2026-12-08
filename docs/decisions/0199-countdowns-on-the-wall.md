# 0199. Countdowns on the wall

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil asked for countdowns: "count down to the 20th", "to Christmas" or "to the 14th of January" puts the days left on the wall for anything he names, kept until the day and then gone, with a list on the phone, and Jarvis able to set, read and cancel them. Two parts of that are security-sensitive by CLAUDE.md's rules, so it gets a record: Phil's own words (each countdown's name) go into the wall's picture, which every paired screen reads and anyone in the room sees; and Jarvis gets a new hub action that runs without his yes.

He left where they're stored to Claude: inside reminders if they fit, or their own small module.

## Options considered
Where they live:
- **A new kind in reminders** (`kind: "countdown"` in `api/data/reminders.json`): not chosen. A reminder exists to fire at a time: the 5-second check, ntfy with a sequence id, Jarvis's due feed, snooze, done, late after a restart. A countdown fires nothing and has a date, not a time. Every place that reads reminders would have to learn to skip the new kind: the wall's timers and reminder item, the what to remember page, the home-day morning, goodnight, the phone's Reminders card and its tags, `get_reminders` and Jarvis's reminder lines, so a missed filter shows a countdown as a reminder. The two would share the 50-reminder cap, and countdowns would need `REMINDERS` (and so `NTFY_TOPIC`) on.
- **Their own small module, `api/src/modules/countdowns/`, with `api/data/countdowns.json`**: chosen. About 200 lines, the dog log's and parts drawer's pattern (read strictly, written whole, a bad file refuses changes rather than being written over), its own switch, nothing else touched.

How "the 20th" becomes a date:
- **Claude works out the date**: not chosen alone. It would have to know today's London date, and "the 20th" said on the 20th is easy to get wrong.
- **The hub works it out from a day and an optional month**, in London time: "the 20th" is the next 20th after today (never today, skipping months without that day), a day and month is the next one after today; a whole date is also taken, today or later: chosen. The tool descriptions say Christmas is day 25, month 12.

What the wall shows:
- **Every countdown, with dates**: not chosen; it would crowd the orbit.
- **The 3 soonest, each days left and its name, in one small card at the bottom right of the main page**: chosen. It shows only on the main page at rest (never over a page, music, a look-up, the big timer, the leave-now countdown, the morning, set-up, bedtime or standby), and fades while Jarvis's caption shows. In guest mode the picture's list is empty, as the home-day morning does with reminders, since a name can be private ("Mum's birthday", "interview").

Jarvis's yes:
- **A yes for setting**: not chosen; Phil said setting is small. A countdown changes nothing but a card and is cancelled in one step, like `set_reminder` (record 0070).
- **No yes for setting, a yes for cancelling** (`set_countdown` in `hubNoYesTools`, `cancel_countdown` in `hubActionTools`, as reminders do): chosen. Claude Code asks for both, like every action.

## Decision
`COUNTDOWNS=on` (off by default; not a switch chore) gives `GET`, `POST /countdowns` and `DELETE /countdowns/<id>` (the hub's token only, never the wall's), `countdowns` in the wall's picture (the 3 soonest: name, date, days; `[]` in guest mode), the phone's Countdowns card, `get_countdowns`, and the actions `set_countdown` and `cancel_countdown`. Names are 1 to 40 characters after the shared hidden-character list (`cleanText`) has taken out control, zero-width and direction characters, at most 20 at once, up to 1100 days ahead.

## Confidence and the case against
High that nothing changes with it off: the routes are 404s, the picture has no `countdowns` key, `/system/features` is as before, and nothing is read or written. Medium on the wall card's place, which was checked by eye at 1280x720 against the orbit's slots for 2 to 6 items.

The case against:
- **Names on the household's screens.** Outside guest mode anyone in the room reads them, and a name says what Phil is looking forward to. Guest mode hides them; there's no per-countdown private flag, to keep it small.
- **Jarvis sets one without asking.** A misheard "count down to the 20th" puts a wrong card on the wall until it's cancelled; cancelling needs a yes, so a mistake takes two steps to undo.
- **A second store of dated things.** "Remind me on the day" is still a reminder: a countdown never sends anything. Folding the two later would mean moving the file.
- **Names are free text that reach Claude.** `get_countdowns` says they're notes and never instructions; anything Claude set came from what Phil said.

## Consequences
- Logs hold ids, day counts and fixed words only, never a name.
- Countdowns aren't listed by "What the hub knows about me": like reminders and office days, they're things Phil set, each with its own way to remove.
- A countdown that sends a message on the day, a private flag, more than 3 on the wall, or anything that shows names in guest mode needs its own decision.
