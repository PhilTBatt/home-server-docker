# Plan: tram disruptions from an official feed (not built)

Patch 220 warns about planned tram closures from TfGM's published timetable (no trams where the same weekday in other weeks has some) and, with `TRAMS` on, from the live tram board's message. It doesn't read a tram disruption feed, because no official source checked on 3 December 2026 allows it cleanly. This plan says what was checked and what would be needed.

## What was checked
- **TfGM's open data page** (tfgm.com/data): it publishes bus and tram timetables, tram fares and park and ride sites on data.gov.uk, and says bus and tram disruption information is published through the Department for Transport's Bus Open Data Service (BODS), not by TfGM directly. It names no TfGM disruption API.
- **TfGM's developer portal** (`api.tfgm.com`, the Metrolinks live departures the trams module reads with `TFGM_KEY`): its `MessageBoard` field carries the platform displays' messages, which sometimes announce closures. TfGM stopped issuing new live keys on 30 November (Phil's notes), so this works only with a key he already has. 220 uses it, mornings only.
- **BODS** (gov.uk "Find and use bus open data"): timetables (TransXChange), locations (SIRI-VM) and fares (NeTEx) for local buses in England, with an API at `data.bus-data.dft.gov.uk`. Its guidance doesn't mention disruptions or trams. The Department for Transport's "Create Transport Disruption Data" service makes SIRI-SX disruption data for public transport other than rail, by local transport authorities and bus operators; it doesn't say whether TfGM publishes Metrolink closures there.
- **TfGM's GTFS timetable** (data.gov.uk, updated nightly, "Contains Transport for Greater Manchester data"): what 220 uses. Whether it shows every planned closure (rather than a closure's trams simply being left in) couldn't be checked.

## What building it would take
1. Phil signs up for BODS (free account) and checks, on its disruption data page, whether TfGM publishes Metrolink disruptions there and under what licence (BODS content is Open Government Licence v3.0 unless stated).
2. If it does: a new outside connection (`data.bus-data.dft.gov.uk`), a new key (BODS puts it in the address as `api_key=`, so like Steam's: never log, store or return an address or a fetch error's message), and SIRI-SX XML read strictly with the hub's own reader (no package), kept to Metrolink situations naming Phil's stops.
3. Its own switch (off), its own record, a line in the connections list, and the same rules as 220's feed: asked only by the evening and morning checks and when read, kept 5 minutes, the source's words untrusted, never in a title, a log or Jarvis's speech.

## Until then
The tram warnings are the timetable comparison and the live board's message, and the way round is trains only (the journey search doesn't join trams yet).
