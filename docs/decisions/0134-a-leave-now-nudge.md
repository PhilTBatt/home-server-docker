# 0134. A leave-now nudge

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for his phone to buzz on office days when it's time to walk to the station for his usual train, moving with a late or cancelled train, with patch 67's big countdown on the wall, and stopped by an "On my way" tap or by who's home (record 0124) seeing his phone leave the Wi-Fi. It's a phone alert at a time nobody set by hand, it's let through bedtime, it opens the app with an action, and it uses who's home in a new way, which record 0124 said would need a record.

## Options considered
Which train:
- **The first train in the alert window**: not chosen. Phil chose a set time, `LEAVE_TRAIN`.
- **The set time, or the next running train after it when it's cancelled**: chosen. Once it has told him to go it sticks with that train, so its leaving the board isn't read as a cancellation.

The button on the notification:
- **An ntfy `http` action posting to the API**: not chosen. The API's token would sit in a notification on ntfy.sh's servers.
- **A `view` action opening the hub app at `#on-my-way`**: chosen. The app sends `POST /trains/on-board` with its own login once it's open; ntfy only ever holds the hub's address. Anyone who gets Phil to open that address can only stop the nudge for the day.

Who's home:
- **Any leave counts**: not chosen. A phone making no lookups for 15 minutes counts as away (record 0124), so a quiet phone before the buzz would silence it, and a missed nudge is worse than an extra one.
- **Only a leave seen after the first buzz**: chosen. It stops the last call and the countdown.

How it's sent:
- **Like the train alerts, held in bedtime**: not chosen. A "leave now" held until bedtime ends is no use.
- **Skipped in away and guest mode** (added after review): chosen, like Jarvis's other unprompted words: no buzz, last call or wall countdown then; the day reads `off today` then, and it picks up again if the mode changes back in time. Bedtime still doesn't hold it.
- **Urgent and high priority, one sequence a day**: chosen. The last call replaces the first buzz.

## Decision
With `LEAVE_NUDGE=on` (off by default, needs `TRAIN_ALERTS`), on the days the train alerts run, the API sends "Time to go" at the train's expected time less `LEAVE_WALK_MINUTES` and `LEAVE_SPARE_MINUTES`, and "Last call" at the time less the walk alone when there are spare minutes. It says only that one train. It reads the boards the alerts read, and asks the board itself only when they're over 2.5 minutes old, from half an hour before. "On my way" or a leave seen by who's home after the buzz stops it for the day. The wall gets the countdown in the picture's timers. `GET /trains/leave` and `get_leave_nudge` read it. With `LEAVE_TRAIN` set, the change watch takes that train as the one he's on once it leaves (patch 96's tap still wins). Only today's day, whether the buzz and last call went and what stopped it are kept, in `api/data/leave-nudge.json` (mode 600), so a restart doesn't buzz again; the log never has a time or a train.

## Confidence and the case against
Medium. Tested with stand-in boards, clocks and who's home only; no real board, ntfy app or phone here. The case against: the buzz goes through bedtime, so a bedtime left on by mistake on an office morning doesn't hold it (that's the point, but it's the one alert that does it unasked). With a change of trains set, the times come from the change station's arrival board, which shows no platform at his station and may not list the train until it's on its way there. A leave seen by who's home lags by up to 15 minutes, so it mostly stops the last call, not the first buzz. The last call is a second buzz Phil didn't ask for by name; it only comes with spare minutes set.

## Consequences
Phil's phone gets up to two time-critical buzzes on office mornings that bedtime never holds. Who's home is now also asked, at most once a minute, after the buzz until the train goes, even with no screen on. Anything that uses the nudge's state for something else (a mode, Jarvis saying it aloud, a reminder) needs its own record.
