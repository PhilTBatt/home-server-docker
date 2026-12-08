# 0208. The train diagram, the train on the map, and a wider box of stations for routes

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
The third part of the train explorer (handoff section 11 to 13): a train diagram page (stations down the side, time along the bottom, every train a line, a change where two lines meet at one station), comparing two or three of the journey search's options (record 0207), and on the map a train's route as a line with its live dot (Phil: "the line on a map is good enough"), for the explorer's train and for watched trains (record 0209). Realtime Trains (record 0206) gives no positions, so the map line needs the station places from NaPTAN (record 0211). Those keep only the stations inside `RAIL_RADAR_BOX`, at most 2 degrees by 1.5 and 400 stations, so a route that leaves the box has stops with no place. Three things here need a decision: how the map gets places beyond the box, new things Jarvis can put on the wall (a new wall tool), and station places reaching the map's marks (record 0204's `PlaceBook` seam).

## Options considered
- Draw only the known part of a route and say so: works with nothing new, but a commute that leaves the box draws only its first few stops.
- Keep the stations along routes Phil looks up: small, but it's a new store of where he travels (personal data, on the privacy list), and a route not looked up before has no places the first time.
- Keep every station in Great Britain (about 2,600): no box needed, about 200 KB, but more than the map needs and against keeping the NaPTAN file small.
- A second, wider box for routes (chosen), plus drawing only the known part beyond it: `RAIL_ROUTE_BOX`, at most 6 degrees by 4.5 and 1,200 stations (a file of about 80 KB), kept in its own file from the same weekly download, and stops outside both boxes left out, with the page saying how many.
- For the diagram's trains: read every train's run each time (up to six reads a look, past the hub's 8 a minute with the search's own 6), or draw from the journey's own times only (no reads, but no stops between), or read at most 4 runs a look, keep them 2 minutes today (30 for another day), and draw any not read yet from where he gets on and off, filling in on the next look (chosen).
- For watched trains on the map: read each watched train every look (up to 3 more reads a look), or take the dot from the watcher's own readings (record 0209's `now.dot`) and read each train's stops once a day for the line (chosen).

## Decision
`TRAIN_DIAGRAM` adds the `traindiagram` page and `TRAIN_MAP_LINE` the `trainmap` page, both off by default, open-only, Preact only, read only while open, through the explorer's own client, budget and cache, holding off while 2 or fewer reads are left this minute, the shared reserve this hour (20, plus 12 for each watched train, record 0209) or 160 this day. Both pages go through the same kept page as the explorer's (`createKeptPage`, record 0206): the map and a shown train re-read at most every 3 minutes; journeys are searched once, then only the shown options' trains are re-read every 10 minutes, and while a diagram is still drawing some trains from their ends it reads more runs a minute apart (`fillMs`); each run is kept 3 minutes. Tested on the stand-in: an hour of 3-second polls costs the diagram about 41 reads and the map about 21. `RAIL_ROUTE_BOX` (optional, with `TRAIN_MAP_LINE` and `RAIL_STATIONS`) keeps a second, wider box of stations in `api/data/rail-routes/stations.json` from the same NaPTAN address. Jarvis gets `show_train_lines` (a wall tool like `show_train_run`, only with `MCP_WALL_PAGES`, no yes, never in a live fact) and `get_train_lines` (a read tool). With `TRAIN_MAP_LINE` on, the map's marks take `{ station: name }`, found in those station places.

## Confidence and the case against
Fairly sure of the shape; less sure of the sizes. The route box is a guess at how far Phil's trains go: a day trip past it draws only part of the route, and the page says so. The strongest case against the second box is that keeping all of Great Britain is simpler (one setting fewer) and still small; it was kept to a box because the handoff asks for a small file and a box he sets himself says plainly what's kept. Against the diagram's read cap: the first look at three new options often shows straight lines between where he gets on and off, filling in over the next minute or two.

## Consequences
- No new host, though the same file is fetched twice a week: the route box is a second weekly download of the same NaPTAN file (about 3.4 MB, a minute after the radar's own first try, then weekly), under the same `RAIL_STATIONS` connection, never following a redirect. Nothing about Phil is sent: the box is applied on the server.
- Positions still go only to the wall's page details (the `trainmap` page), never to a route, a tool, Jarvis or a log; `GET /train-lines/map` and `get_train_lines` give names and counts only, and the map's marks reply with counts only, as record 0204 has it.
- The diagram costs up to 4 Realtime Trains reads a look for runs not read in the last 2 minutes; the map up to 2 a look for watched trains' stops, once a day each. Both share the explorer's 8, 80 and 800.
- Watched trains are on the map only outside guest mode, as on the wall's watch card. The explorer's own train shows in guest mode, as on its own page.
- New unasked Jarvis behaviour on the wall is limited to putting these two pages up with `show_train_lines`; anything more needs its own decision.
