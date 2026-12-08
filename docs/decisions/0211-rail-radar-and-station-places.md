# 0211. The rail radar, and station places from NaPTAN

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Phil wants every train around home moving live on the map, for the wall's standby (handoff section 16). Two things stand in the way. Realtime Trains (RTT, record 0206) gives no positions at all, neither for trains nor for stations, and its free plan allows only 10 reads a minute, 100 an hour and 1,000 a day, of which the hub keeps itself to 8, 80 and 800 (`hubLimits`), shared with the train explorer. So the radar needs an open source of station positions (a new outside connection), and a way of showing "every train" that fits a budget that small. Phil didn't answer the area question, so the default is taken: the area is a box set in `api/.env`.

What NaPTAN publishes, checked on 3 December 2026: the Department for Transport's National Public Transport Access Nodes, under the Open Government Licence v3.0 (data.gov.uk's dataset page; the API's page on api.gov.uk), from `https://naptan.api.dft.gov.uk/v1/access-nodes` with `dataFormat` (`csv` or `xml`, required) and `atcoAreaCodes` (comma-separated; none means the whole country), per its Swagger file. Area `910` is "National - Rail". The CSV gives each stop's longitude and latitude but no station code; the old `RailReferences.csv` (with each station's CRS code) is not in the current download. The XML gives, for each `StopPoint`, its `Status` (active or inactive), `StopType` (`RLY` for a station), `Place/Location/Translation/Longitude` and `Latitude`, and `StopClassification/OffStreet/Rail/AnnotatedRailRef` with `TiplocRef`, `CrsRef` (the three-letter code RTT uses) and `StationName`. Area 910's XML is about 3.4 MB. No key or account is needed.

## Options considered
- Station positions from RTT: it has none.
- NaPTAN's CSV: has positions but no CRS code, so it can't be joined to RTT's line-ups without a second list.
- NaPTAN's XML for area 910 only (chosen): one file of about 3.4 MB with codes and positions, weekly, filtered on the server to the active stations inside the box, at most 400, kept as a small JSON file.
- A list of stations and positions from another site (for example a hand-made list on a wiki): not an official source, and copying it would be scraping.
- Train positions from RTT's service reads, one read per train: a busy area has dozens of trains an hour, far past 80 reads an hour.
- Positions from a GPS or train-describer feed (Network Rail's open data, TD berths): far richer, but a new account, a live stream and a much larger build; not for now.
- Line-ups at a few stations, interpolated (chosen): up to 6 stations in the box (`RAIL_RADAR_STATIONS`), each asked once every `RAIL_RADAR_EVERY_MINUTES` (10 unless set), for 40 minutes back to 40 minutes after the next ask. A train seen at two of them moves in a straight line between them by its times; one seen at one sits at it while it's there. Positions are estimates, and the page says so.

## Decision
`RAIL_STATIONS` downloads NaPTAN's area-910 XML weekly from `naptan.api.dft.gov.uk` and keeps the stations inside `RAIL_RADAR_BOX` (the trams timetable's pattern: a part file, read as a stream, a small file mode 600 in a 700 folder, the download deleted, limits on size and time, logs of counts). `RAIL_RADAR` reads line-ups at up to 6 stations through the train explorer's own RTT client, budget and cache, only when something reads the radar, at most once per station per `RAIL_RADAR_EVERY_MINUTES`, at most 36 reads an hour (checked when the API starts), and stops asking while the hub's share is nearly used up (20 an hour or 160 a day left), keeping the last known estimates, which fade on the wall.

## Confidence and the case against
Fairly sure of the source: NaPTAN is the government's own open data, and the shape was seen in the live file. Less sure of the radar's worth: with 4 stations it shows only trains calling at those stations, and passes and trains between other stations aren't seen at all; a straight line between two stations can cut corners. The strongest case against: "every train around the city" really needs a positions feed, and an estimate that looks like a live map can mislead, so the page and every reply say it's estimated.

## Consequences
- A new outbound connection, https only, GET only, no key, never following a redirect, to `naptan.api.dft.gov.uk`, on the connections page under `RAIL_STATIONS`. Nothing about Phil is sent: the box is applied on the server after the whole national rail file is downloaded.
- The radar adds no connection of its own: it reads RTT through the explorer's client (record 0206), so its reads count against the same 8, 80 and 800. An hour of the radar being read costs at most stations × 60 ÷ minutes reads (24 with 4 stations every 10 minutes), none while nothing reads it.
- The station places are reusable: `createRailStations` (`api/src/modules/railstations/stations.ts`) gives `places()`, a lookup by code (`positionOf`), for patch 221's map line. Only the box's stations are kept; a wider area is that patch's decision.
- No positions or corners go to Jarvis or Claude Code: the routes and tools give names, codes and counts only; only the wall's page details carry positions.
- Licence: OGL v3 needs the attribution "Contains public sector information licensed under the Open Government Licence v3.0", carried in every credit line.
