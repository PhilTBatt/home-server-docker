# 0213. When do I need to leave: a day's train for the leave-now nudge, from a plan worked backwards

- Date: 2026-12-03
- Status: proposed

## Context
Phil wants "I need to be at work for 9" to work backwards (walk, train, the change, tram) and set the leave-now nudge. The nudge (record 0134) follows one fixed train, `LEAVE_TRAIN`, on office mornings. Record 0134 says anything that uses the nudge's state for something else, or Jarvis acting on it, needs its own record, and record 0206 says anything more Jarvis does with trains needs one too. TfGM stopped issuing live tram keys on 30 November, so the tram leg has to come from the published timetable (`TRAM_TIMETABLE`, record 0178), which until now kept only Phil's own tram journey. The train leg comes from the journey search (record 0207) over Realtime Trains, whose free plan allows 10 reads a minute.

## Options considered
Where the places come from:
- **A short list of names in `api/.env` (`LEAVE_PLACES`, up to 8, each a name, its tram stop and an optional walk from the stop)**: chosen. Places are only ever said by name; the repo, logs and tests never hold a real one.
- **Any tram stop by name, or free text**: not chosen. It would let anything Jarvis heard choose a stop, and a typo would quietly plan to the wrong place.

The tram leg:
- **From the timetable file, keeping each place's trams from `TRAMS_FROM` (leaving and arriving minutes, service, destination)**: chosen. No key, no new connection; the weekly download is the same file, filtered for a few more stops, and downloaded again once when the places change.
- **TfGM's live departures**: not chosen. No new keys are issued, and the live board gives waits at one stop, not when a tram reaches another.

Working backwards:
- **The latest tram that gets there in time, then the latest train that gets in with the tram change minutes to spare (one arrive-by search, at most 6 reads, kept 2 minutes), then the walk and spare minutes**: chosen. It leaves as late as it can and costs one search.
- **Trying every tram and every train for the best total**: not chosen. More reads for no later leaving time.

Setting the nudge:
- **Give the nudge that day's train by its booked time, in place of `LEAVE_TRAIN`, the way `LEAVE_TRAIN` itself works**: chosen. The nudge keeps every rule it has: office days in `TRAIN_ALERT_DAYS` only, nothing in away or guest mode, through bedtime, following a late train and the next one after a cancelled one, the countdown on the wall, and On my way or leaving home stopping it. It's refused (with why) once today's nudge has buzzed or stopped, for a train outside `TRAIN_ALERT_WINDOW`, or when the leave time has gone. Today or tomorrow only; the next day goes back to `LEAVE_TRAIN`.
- **The change watch follows the chosen train too** (`TRAINS_CHANGE_WATCH` with `LEAVE_TRAIN`): it asks the nudge for its train each time it checks (`usualOf`), so on a day with a chosen train, with no tap, he's taken to be on that train, not `LEAVE_TRAIN`. Against: one more thing reading the nudge's state; with the planner off it's `LEAVE_TRAIN` exactly as before.
- **A second nudge just for planned journeys**: not chosen. Two buzzes could disagree, and every rule would need copying.

Who may set it:
- **Jarvis with Phil's yes every time (`hubActionTools`), Claude Code asking each time (`ask` in `.claude/settings.json`), and the phone's button, which is Phil's own tap**: chosen. Setting it changes when his phone buzzes.
- **No yes, like setting a reminder**: not chosen. A misheard place or time would move an urgent buzz that bedtime doesn't hold.

## Decision
With `LEAVE_PLANNER=on` (off by default; needs `LEAVE_NUDGE`, `TRAIN_JOURNEYS` and `TRAM_TIMETABLE` with `TRAMS_FROM`) and `LEAVE_PLACES`, the hub works out when to leave for a named place by a time from the tram timetable and one journey search, and on Phil's yes gives the leave-now nudge that train for today or tomorrow. The only thing kept is each chosen day and train time, in `api/data/leave-plan.json` (mode 600, at most two, dropped once the day has gone).

## Confidence and the case against
Medium. Tested with the stand-in trains, a made-up timetable, clocks and the real nudge; no real Realtime Trains reply, tram timetable with the places, or phone. The case against: trams are scheduled, not live, so a late tram isn't seen (the plan says so). The search sees changes only at the stations it reads, so the latest train it finds may not be the latest that exists. The nudge reads Phil's commute board, so a chosen train has to leave from `TRAINS_FROM` towards `TRAINS_TO` (or via `TRAINS_CHANGE_AT`): a plan that starts elsewhere can't be set. The nudge still only buzzes inside `TRAIN_ALERT_WINDOW`, so an afternoon appointment is planned but not nudged.

## Consequences
Jarvis can now change when Phil's phone buzzes, always with his yes. The tram timetable file is a little bigger (each place's trams from one stop). A new action that changes the nudge some other way (a different day range, another start station, a buzz outside the window) needs its own record.
