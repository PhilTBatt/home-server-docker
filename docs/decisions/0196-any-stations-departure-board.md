# 0196. Any station's departure board, and a wall tool that names a station

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil wants "show me the [station] board": any station's live departures in the classic orange dot-matrix look, on the wall and the phone, through Jarvis and Claude Code too. Train times (record 0047) already read National Rail's Live Departure Board through the Rail Data Marketplace with `RAIL_DATA_KEY`, but only for `TRAINS_FROM` to `TRAINS_TO`, both fixed in `api/.env`. Two things are new and need a record. A station code from a request (the phone, Jarvis or Claude Code) now becomes part of the address the hub asks, where before only `api/.env` chose it. And Jarvis gets a new wall tool, `show_station_board`, which he may use without a yes like `open_wall_page` and `show_library_title`; CLAUDE.md says anything new he does on the wall needs its own decision.

## Options considered
How the board is asked:
- **The same Live Departure Board call with a different station code**: chosen. The request builder in `trains/board.ts` is `TRAINS_BOARD_URL/<code>?numRows=..&filterCrs=..&filterType=to`; the board takes any station's three-letter code (CRS), and the filter is optional, so `TRAINS_BOARD_URL/<code>?numRows=10` is the whole board. Same host (`raildata.org.uk`), same product, same key, same `x-apikey` header, same 8 seconds, no redirects: no new outside connection, so the connections page's existing Rail Data entry only gains this switch. Rows 1 to 150 are allowed according to a third-party description of the same service (nrewebservices' LDBWS docs); National Rail's own specification is behind the marketplace's login and wasn't read, so `numRows=10` and the reply's shape are unverified until Phil's first `bash host/hub-get.sh` test.
- **The detailed board (`GetDepBoardWithDetails`) for calling points**: not chosen. The classic look's scrolling "calling at" line would need it, and it comes with the same subscription, but it's a bigger reply and a second shape to check; it can be added later behind its own switch.
- **Realtime Trains**: not chosen here. It's the train explorer's source (patches 11 to 13), not keyed yet.

Where station names come from:
- **Codes, plus a short list of Phil's own names in `api/.env` (`STATION_BOARD_NAMES`, `Name:CODE` pairs, at most 30)**: chosen. A code works for every station with no list at all, the board's reply gives the station's own name, and Claude (Jarvis and Claude Code) knows most codes already; the reply's name lets him check he picked the right one. Nothing large is kept, nothing new is downloaded, and no station name enters the public repo.
- **National Rail's Knowledgebase stations feed** (every station's name and code, on the Rail Data Marketplace): not chosen. It's a separate marketplace product with its own key, polled daily, its XML or JSON is far bigger than a name list needs, and whether its licence lets it be shown and kept is disputed in OpenStreetMap's community forum (checked 3 December 2026); National Rail's page only says the feeds are "free to registered users".
- **NaPTAN's rail references** (Department for Transport, Open Government Licence v3.0): not chosen now. Open data with codes and names, but a new download from a new host and a store to keep in step, for something a ten-line list does. It's the better choice if a full list is ever wanted (the train explorer may need NaPTAN for station positions anyway).

How the station is checked:
- A code is exactly three letters (any case, made capitals), a name must match a listed one (spaces and case ignored, an ending " station" allowed), at most 60 characters asked, and `stationBoardUrl` refuses anything but three capitals before an address is built. The reply must name that same code (`crs`) or it's refused, so a board never shows under the wrong name.

How often National Rail is asked:
- Only when something reads a board: `GET /stations/board`, `get_station_board`, `POST /stations/show` and the departures page's details (which the wall reads every 30 seconds, only while the page is open). Each station's answer is kept 30 seconds and shared, at most 8 stations are kept, and at most 240 boards are asked in any hour (then 429). No timer and no live fact asks it.

## Decision
`STATION_BOARDS` (off by default, not a switch chore) reads any station's board through the train times' own key and address, by three-letter code or one of the names in `STATION_BOARD_NAMES`. `show_station_board` is a wall tool like `show_library_title`: only with `MCP_WALL_PAGES=on`, no yes, posting `POST /stations/show` with `by: "jarvis"`; it shows a public board for two minutes and changes nothing else. `get_station_board` is a read tool for Jarvis and Claude Code.

## Confidence and the case against
Fairly confident on the call (the builder is the same one patch 47's tests pin) and on the code check. Less on the reply's exact fields (`via`, `platformAvailable`), which come from community copies of the JSON, not the specification. The case against the wall tool: Jarvis can now put a station's name on the wall unasked under `JARVIS_WALL_PAGES=on`. It's National Rail's public board, the code is checked strictly and the name is the board's own, so the worst case is the wrong station's public board for two minutes; `departures` can go on `WALL_PRIVATE_PAGES` to keep it off in guest mode. The case against codes over a full list: the phone needs a code or one of Phil's names, since it has no Claude to know codes.

## Consequences
Any station's board is one switch away, with no new key, host or download. The wall's `departures` page (Preact only, needs `WALL` and `WALL_PREACT`) shows the station last asked for, for 15 minutes, then `TRAINS_FROM`'s; in guest mode it never falls back to `TRAINS_FROM`, so only a station someone asked for shows. The page gets names, times and platforms only: never National Rail's reasons or notices, only how many. Logs hold outcome words, counts and milliseconds, never a code, a name or the key. A calling-points line, a full station list or another rail source each need their own record.
