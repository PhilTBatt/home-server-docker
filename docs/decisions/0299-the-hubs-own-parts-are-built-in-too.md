# 0299. Most of the hub's own parts are just how it works

- Date: 2026-12-18
- Status: proposed

## Context
Record 0260 kept a switch only where it's worth one, and started with Jarvis. The hub had 211 settings on its switch list, and 23 of them each needed a line in `api/.env` before it would start at all. Phil has nearly all of the ones below on and never turns them off. Each still had its check at the start, its rule for the phone, its line in the runner's lists and its tests for both ways, and a chance of two needing each other with one left off.

## Options considered
- **Build in the ones that open no door, each on whenever what it needs is set**: chosen. The thing that's needed is the switch: no wall token, no wall.
- **Always on, with a missing key or address stopping the start**: not chosen. A hub with only the basics set should start, so nothing here may ask for more than before.
- **Turn them on by default and keep the switches**: not chosen, for the reasons in 0260.
- **Build in the rest too** (the morning, the train alerts, the 08:00 summary, Spotify, Steam and so on): not chosen. Phil would really flip the first three, and the others need an account, cost something or open a door.

## Decision
Sixty settings stop being switches. The list is `builtInHub` in `api/src/built-in.ts`. A line left for one in `api/.env` does nothing, whatever it says, and never stops a start. The hub names any it finds in its log when it starts, and so does `host/settings-check.sh`, so `host/patches.sh apply` shows them.

| Needs | What's there once it's set |
|---|---|
| nothing | the events feed, catch-up, modes, the brain's inbox and note uploads, countdowns, the phone inbox, routines, search, what you can say, the parts list, the lab notebook, connections, diagnostics, and the Switches and Settings pages |
| `NTFY_TOPIC` | reminders, find my phone, phone alerts, expiry alerts and watchers |
| `HEALTHCHECK_URL` | the heartbeat |
| `RAIL_DATA_KEY` | train times, and any station's board (with `TRAINS_BOARD_URL`) |
| `WALL_TOKEN` | the wall and 27 of its parts |
| `FORECAST_LATITUDE` and `FORECAST_LONGITUDE` | the forecast, and with the wall the night sky and the window over the city |
| `BINS_HOUSE`, `BINS_STREET` and `BINS_POSTCODE` | bin day |
| `TRAIN_ALERTS=on` | commute stats, and the buzz when it's time to leave once `LEAVE_TRAIN` and `LEAVE_WALK_MINUTES` are set |
| `STEAM=on` or `XBOX=on` | play time |
| `DEVICES=on` | the house map |
| `LIBRARY=on`, with the wall | the library's page |
| `WAND=on`, with the wall | touching the wall from the phone, which had a switch of its own and only worked with the wand |

Without what it needs a part is plainly off and the hub still starts. The server check, the Settings page and the How Jarvis works page say which setting it's waiting for, by name and never by value. Half of a pair still stops a start, as it did with the switch on: a latitude with no longitude, one of the three bin settings without the others, the rail key without the stations and the board's address. `WALL_SPEAKING` has a default now, the wobble, so its line isn't needed either.

Four settings can now only be switched off from the phone or by a chore, never on: `PROJECTOR`, `WALL_PINS`, `ACHIEVEMENTS` and `TIMINGS`. Jarvis's half of each has a switch of its own that was only ever turned on at the desk, and his switches are about to follow the hub's, so a tap would have opened something a tap could never open before. `GET /system/features` also says when nine more of the hub's switches are on (set for later, lockdown, keeping a page up, achievements, timings, spend, the Sunday recap, habits and teach me), which is what he'll go by.

## Confidence and the case against
Confident for Phil's own hub: its report on 18 December had every one of the 59 on, and the sixtieth, touching the wall, on with the wand. So nothing changes there until a line is taken out, and the old lines are worth keeping for a while: the hub from before this won't start without them, so taking them out and then undoing the batch would leave it down. The case against: what's built in can't be turned off from the phone any more. The wall, find my phone and the forecast each had an off button, and what's left is a lockdown, forgetting the paired screens, or taking the token, topic or place out of `api/.env`. One that misbehaves needs a patch, or `host/patches.sh undo`.

The other way round, a key that was set with its switch off now counts. Anyone running this with, say, `HEARTBEAT=off` and an address still in `HEALTHCHECK_URL` starts sending the heartbeat again.

## Consequences
The fewest lines the hub starts with go from 27 to 14: its three keys, `LOGIN_GUARD` and the ten main switches that are left (`switchKeys`). The Switches page loses the same sixty rows. The runner's lists are shorter, so it has to be installed again; until then the old one still works, since the hub says no first. Sorting the wall's pages was only for the desk to switch on, and is now there with the wall: binning a page can always be undone. Code that's handed a `Config` still takes each part on its own, so a test can build a small hub without them.

The old looks these switches chose between, the words a part that's off answers with, and Jarvis's own switches follow in the next patches.
