# 0237. The commute log: one journey a day and way, kept for 400 days

- Date: 2026-12-08
- Status: proposed

## Context
Commute stats (`COMMUTE_STATS`, off by default, needs `TRAIN_ALERTS=on`) have kept a log of Phil's journeys on the server since they were built, and no record was written for it. The records audit of 8 Dec found the gap: README and CLAUDE.md describe the log, and it's on the privacy page, but nothing says why it's kept, for how long, or who may read it. A year of which mornings he went in, and on which train, is personal: it shows when the house is usually empty. This record writes down what the code does today so Phil can say yes to it or pick something else. It changes no code.

What's kept, exactly (`api/src/modules/commute/log.ts` and `record.ts`):
- One file, `api/data/commute.json`, mode 600, written whole each time.
- One journey for each day and way (`morning`, and `evening` only with `TRAINS_HOME`), written once the alert window's end plus an hour has passed. Writing the same day and way again replaces it.
- Each journey holds: the day's date; the way; the usual train's time (from `LEAVE_TRAIN`, or none); the time of the train taken and how the hub knows it (`tap`, from On my way on the phone, or `usual`), or none; minutes late; whether the usual train was cancelled; with a change, the planned and caught connections' times, whether the change was made and the connection's minutes late; minutes lost; a `tram` slot that is always empty; and up to 12 trains the board showed in the window that day, each with its timetabled time, minutes late and whether it was cancelled.
- Times, minutes (0 to 600) and yes or no only. Never a station, an operator, a platform, a reason or where he was.
- Kept for 400 days, and at most 1,000 journeys (`keptDays`, `keptMost`); older ones are dropped at the next write. A file over 2 MB or of the wrong shape isn't written over: the hub shows nothing and records nothing until it's fixed or moved.
- Until a journey is written, that day's board reads and the time of an On my way tap are in memory only, so a restart mid-morning loses them.
- The log lines hold the way, counts and minutes only.

Who can read it:
- `GET /commute` (one month's journeys and figures, and six months' totals): the phone's login, the hub's token and Jarvis's token. The wall's token never reads it.
- The phone's "Commute this month" card.
- The wall's `commute` page, only while it's open, and never in guest mode: the switch itself marks the page private.
- Jarvis and Claude Code through `get_commute`, which only reads. Jarvis asks no yes for a read, and Claude Code is allowed it ahead in `.claude/settings.json`. It isn't in Jarvis's live facts, so he reads it only when asked.
- The goodnight page and `get_goodnight` show today's journeys (the train's time, and on time or minutes late), never in guest mode.
- The nightly backup copies `api/data`, and backups are kept for up to six months (7 daily, 4 weekly, 6 monthly).

How it's forgotten: with `PRIVACY=on` it's listed on the phone's privacy card as "Commute stats", with how many journeys and the oldest day; with `PRIVACY_FORGET=on` the Forget button there empties the file and drops today's notes so far. Copies already in a backup stay until that backup ages out.

## Options considered
- **Keep it as built**: proposed. The log is what makes "how late were my trains this month?" answerable at all: the live board only shows trains still to come, so what isn't written down is gone once the train has left. It holds no place names, it's already listed and forgettable from the phone, and the wall's page is kept from guests.
- **Keep it for less time**: possible with one number. The page and the tool show the month asked for and six months of totals, so nothing on screen needs more than about 190 days; the days from there to 400 are only reached by asking for an older month by name. Why 400 was picked isn't written anywhere; it's a little over a year, enough to set a month against the same month a year before. Not proposed, but it's the cheapest way to hold less.
- **Keep less of each day**: the list of every train in the window is the biggest part of each journey, and it's only used to name the most reliable train. Dropping it would keep the late and lost figures and lose that one line. Not proposed.
- **Keep monthly totals only, no days**: not proposed. The journeys list on the page would go, a wrong day couldn't be seen, and the most reliable train couldn't be worked out.
- **Add it to the privacy page**: already done; nothing to add.
- **Stop keeping it**: `COMMUTE_STATS=off` stops the noting and the writing. The file stays where it is until it's forgotten or deleted (see the open points).

## Decision
Proposed: keep the commute log as it's built today, for 400 days and at most 1,000 journeys, in times, minutes and yes or no only, read by the phone, the hub's and Jarvis's tokens and the private wall page, listed on the privacy page and forgettable from the phone. It stays behind `COMMUTE_STATS`, off by default. It never becomes a Delay Repay helper without Phil's decision (he ruled that out).

## Confidence and the case against
High that the description is right: every line above was read in the code at patch 301, and the caps and the 400 days are the constants the privacy card prints. Medium that 400 days is the length Phil would pick, since nothing shown needs more than about six months.

The case against:
- **It's a diary of when the house is empty.** No station is named, but the dates, the train's time and the time of the tap together say which days he went in and roughly when he left, for over a year. That's the most useful thing in the hub's data to someone planning to call when he's out.
- **It's read without asking.** Jarvis's token and Claude Code can read every journey with no yes. A reminder or a mail subject that got Claude to read it out, or put it in a look-up's question, would be an injection with something worth taking. Record 0188's rule covers look-ups after outside text, when that switch is on.
- **Forgetting doesn't reach the backups.** The Forget button empties today's file; the last six months of nightly copies still hold it.
- **The train taken is partly a guess.** With no tap it's the usual train, or the next one running, so the log can say he was on a train he wasn't on. That matters if it were ever used as proof of anything, which is one reason the Delay Repay helper stays ruled out.

## Consequences
- Anything new that reads the log (a wall card, a line in the morning, a place in the recap or the year's wrapped), a longer keep, station names in the file, or the tram leg being counted needs its own decision.
- Open points for Phil, none of them changed here:
  - `GET /commute` doesn't look at guest mode. The wall's page and the goodnight page hide the journeys from guests, but the route still answers the phone's login and both tokens, where `GET /privacy` and the Settings page refuse everyone in guest mode and the phone inbox answers with an empty list. The phone is his and the card is on his own screen, so this may be right as it is; it should be a choice.
  - With `COMMUTE_STATS=off` the file stays on disk but leaves the privacy card, because the card only lists stores that are switched on. To be rid of it, forget it first and then switch off, or delete `api/data/commute.json` by hand.
  - Claude Code is allowed `get_commute` ahead, where `get_mail` and `get_deliveries` aren't, so it asks before each of those. If the log is as sensitive as this record says, it may belong with those.
  - 400 days against the six months anything shows.
