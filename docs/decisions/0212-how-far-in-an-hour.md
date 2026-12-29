# 0212. How far in an hour: the hour map from home or work

- Date: 2026-12-03
- Status: replaced by @@RECORD:most-switches-go@@

## Context
Phil wants the map shaded by how long it takes to get anywhere by train and tram, from home or from work (handoff section 17). He didn't answer the question on where from and when, so the default is taken: from home, for the next weekday at 08:00, with a setting for the time and one for starting from work.

Three things make it harder than it sounds. Realtime Trains (RTT, record 0206) is the only train source, its free plan allows 10 reads a minute, 100 an hour and 1,000 a day, the hub keeps itself to 8, 80 and 800, and the train explorer, the journey search and the rail radar already share that. An isochrone over every station by RTT would need a read per station and per train. TfGM stopped issuing live keys on 30 November, so trams can only come from the published timetable (record 0178 and the network kept by record 0205). And the map has to start from where home and work are, which are the most sensitive positions the hub holds (`places.json`, record 0163); the map tool (record 0204) is the only other reader of those positions.

## Options considered
- A grid of points shaded by the quickest time (a true isochrone area): needs a journey from every grid cell, so a full timetable, or a guess between stations. Rejected: costly to work out and it shows areas the hub never checked.
- Areas joined from walking circles around each reached stop, merged into bands: honest, but merging polygons needs a geometry package or a lot of hand-written code; the wall's map component draws overlapping circles well enough without merging.
- Coloured stop dots with soft halos (chosen): every stop reached within the hour is a glowing dot coloured by its band (15, 30, 45, 60 minutes), with a faint circle as far as you'd walk from it in the time left, at most 15 minutes. Only places the hub actually reached are drawn.
- Every train out of the nearest stations, read one by one: dozens of reads. Rejected for the budget.
- The first train each way out (chosen): the line-up at the nearest one or two stations, the run of the first train of each way out, then the line-up at one change station and the runs of up to two trains out of it that go somewhere new. At most 10 reads a map, paced so that it never takes the minute's last 2 reads and stops when 20 an hour or 160 a day are left (the rail radar's reserve). It's worked out only when the map is asked for or its page is open, and kept until midnight.
- A full timetable source (Network Rail's CIF/GTFS from the Rail Data Marketplace): the right answer for a complete map, but a new account, a large daily download and its own record. Not now; record 0207 lists it.
- Trams from TfGM's live feed: no new keys since 30 November. Trams from the timetable's network (chosen), at its average minutes between stops, joined to the trains by walking between a station and a tram stop within 8 minutes.

## Decision
`REACH_MAP` (needs `TRAIN_EXPLORER` and `TRAIN_JOURNEYS`, and `LOCATION` and `RAIL_STATIONS` unless the stand-in is on) works out the hour map with the journey search's Connection Scan Algorithm (`reachFrom`, given footpaths from the start and between stations and tram stops, and up to 3 trains and trams a journey) over at most 10 RTT reads and the tram timetable's network, walking at 80 metres a minute along 1.3 times the straight line, at most 20 minutes to the first stop. Home is the place `home` and work the place named by `REACH_WORK_PLACE` in `places.json`, read through `Location.spots()` and rounded to 3 decimals. Their positions go only to the wall's `reach` page details while the page is open and the hub isn't in guest mode, never to a route, a tool, Jarvis, Claude or a log.

## Confidence and the case against
Fairly sure of the privacy rule: it's 211's rule (names and times to Claude, positions only to the wall). Less sure of the map's completeness: from a real suburban station, 10 reads will miss later fast trains that overtake, branches past the one change station, and every bus, so somewhere can be quicker than shown (never shown as quicker than the timetable allows, apart from delays on the day). The strongest case against: an hour map that looks complete but was built from a handful of reads can mislead, and a full timetable would be better. So the page, the route and the tools say how it was worked out and what it can miss.

## Consequences
- No new outside connection: RTT through the explorer's client (record 0206) and the tram timetable the hub already downloads. A map costs at most 10 of the 800 reads a day, at most twice a day (home and work), and nothing while nobody asks.
- With `REACH_MAP` on and `TRAM_TIMETABLE` on, the weekly timetable file keeps the tram network too (as `TRAM_RADAR` does), so the next hourly check downloads it again once.
- Claude Code and Jarvis learn which stations are nearest home and work and the walk minutes to them: a rough area, not a position. That's the same as the commute's station names they already see.
- A new page, `reach`, open-only, Preact only, still (no animation), needing `WALL_MAP`.
- The kept maps (with home's and work's rounded positions) are in memory only, gone on restart; nothing new is written to disk.
