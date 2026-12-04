# 0207. The journey search: the hub's own connection search over Realtime Trains

- Date: 2026-12-03
- Status: proposed

## Context
Phil wants "from A to B, arriving by 7 tomorrow": journeys side by side, with changes, and to tap any stop and see what else calls there soon, so he can chain trains by hand, each change checked against his change minutes. The train explorer (record 0206) reads Realtime Trains (RTT), which gives a station's trains in a window and one train's whole run, but doesn't plan journeys with changes. Its free plan allows 10 reads a minute, 100 an hour and 1,000 a day, and the hub keeps itself to 8, 80 and 800. Record 0206 says anything more Jarvis does with trains, or keeping more than platforms, needs its own decision: this adds two Jarvis tools and keeps stopping patterns in memory for the day.

Phil didn't answer the batch's question (one change or two, trams in the search), so the defaults are taken: one change searched, trams joined later, and the live board stays the source for his own commute alerts (nothing in the commute or alerts modules changes).

## Options considered
- **The hub's own Connection Scan Algorithm over a few RTT reads a search**: chosen. Each search reads the trains at the start and the end, one train's run per group of trains whose stops it doesn't know yet (kept for the day), and the trains at up to four candidate change stations: at most 6 reads, which fits a minute's share. It sees every direct train and every one-change journey through the stations it read, and says which those were.
- **Reading each train's whole run**: not chosen. A three-hour window at a busy station has dozens of trains: dozens of reads a search, over the free plan's minute and soon its hour.
- **A full timetable on the server** (Network Rail's open CIF timetable, or a GTFS conversion of it): not chosen now. It would find every journey, with no reads per search, but it's a large daily download to keep, parse and match (hundreds of MB), a new outside connection and a new account; worth its own decision if the limited search proves too narrow.
- **A journey planner API** (National Rail's or a third party's): not chosen. National Rail's journey planner isn't among the hub's Rail Data Marketplace products, and a third party is a new connection and a new set of terms; Phil chose RTT as the source.
- **RAPTOR instead of CSA**: not chosen. Both are standard and fast; CSA is one loop over a sorted list, which is easier to learn and to check, and Phil asked to learn it.

Claude's picks, each easy to change:
- **No train's run read when there are direct trains**: a change could still be quicker, but with direct trains the reads are better kept. Against: a faster change behind a direct route is found only if its station is already known that day.
- **Six reads a search** (`defaultMostReads`), with a plain sentence saying how many stations it read and whether it ran out. Against: a station it didn't read can hide a better change.
- **One change** (a cap of two trains), the default taken. Against: some journeys need two changes; the scan takes a bigger cap (`mostTrips`) when wanted.
- **Three hours searched** from the time leaving or up to the time arriving. Against: a longer journey isn't seen.
- **Stopping patterns kept in memory for the London day** (which stations a group of trains calls at, by station codes, never on disk). Against: a group's other trains may stop differently; the stations' own line-ups confirm every change used, so it can miss a change but never invent one.
- **A search kept 2 minutes today and 30 for another day**, so repeats cost nothing. Against: a delay in those two minutes isn't seen until it's asked again.
- **The wall's page never searches again on its own**: journeys put up on the wall are searched once; after that the page re-reads only the trains of the options it shows (up to three options, a run read per train), every 10 minutes (`journeysRereadMs`), updating their expected times, platforms and change checks, and keeps showing the last options it had if a re-read fails. Tested on the stand-in: an hour on the wall costs about 35 reads (a 6-read search, then the shown trains every 10 minutes). These reads go through the explorer's client, so they stop when only 20 of the hour's 80 reads are left (record 0206). Against: a train newly added or cancelled outright isn't swapped in until the journeys are asked for again.
- **Change minutes from `TRAINS_CHANGE_MINUTES`** when set (his commute's), otherwise 5, and per search when asked. Against: the same at every station.
- **Journeys on the existing `trainrun` page**, not a new page. Against: the page's title says "A train's journey"; a new page would be another in the list and another guard.

## Decision
With `TRAIN_JOURNEYS=on` (off by default, needs `TRAIN_EXPLORER=on`), the hub searches journeys with its own Connection Scan Algorithm over at most 6 RTT reads a search, through the explorer's client and limits, only when asked: `GET /train-explorer/journeys`, `GET /train-explorer/journeys/soon`, `POST /train-explorer/journeys/show`, `get_journeys`, `show_journeys` and the open `trainrun` page. Jarvis may read journeys when asked and put them on the wall with `show_journeys` (with `MCP_WALL_PAGES`), as he does a train.

## Confidence and the case against
Medium. The algorithm is checked against brute force on 300 made-up timetables; the gathering is rehearsed only on the stand-in's eight stations and four lines, never on RTT's real replies.

The case against:
- **It misses journeys**: only changes at the stations read, one change, no walks between stations, no trams. It says so on every answer, but a missed better journey looks like no better journey.
- **Reads add up**: six reads a search is most of a minute's share; three new searches in a minute hit the hub's limit (the search then stops early and says so).
- **RTT's terms** (clause 8) bar consumers from building a substitute for a public or announced RTT product. A journey planner for the house isn't public-facing, but check it before sharing it beyond the house.
- **More about Phil goes to RTT**: which stations he looks between, and when.

## Consequences
- Phil can plan with changes on the phone, the wall, Jarvis and Claude Code, today or a few days ahead.
- Patches 221 (the train diagram), 218 (how far in an hour), 219 (when do I need to leave) and 220 (disruptions, the way round) build on `api/src/modules/journeys/` (`scanEarliest`, `scanLatest`, `reachFrom`, `search` with avoided trains and stations).
- A full timetable source, two changes by default, trams in the search, or Jarvis acting on journeys unasked each need their own decision.
