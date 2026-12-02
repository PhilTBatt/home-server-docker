# 0178. Scheduled tram times from TfGM's published timetable

- Date: 2026-11-30
- Status: accepted

## Context
Patch 116 (record 0149) reads TfGM's live Metrolink departures with a key from developer.tfgm.com, but TfGM has stopped issuing those keys, so `TRAMS` can't be switched on. Phil said on 30 November 2026 that scheduled (timetable) times are fine instead. TfGM publishes the timetable for every bus and tram in Greater Manchester as one GTFS zip, with no key, under the Open Database Licence. Downloading it is a new outside connection, and record 0149 said using the timetable needs its own record.

## Options considered
Where the times come from:
- **TfGM's GTFS zip** (`https://odata.tfgm.com/opendata/downloads/TfGMgtfsnew.zip`, listed on data.gov.uk as "GM Public Transport Schedules", ODbL, "updated nightly"): chosen. No key, no account, one file.
- **TfGM's TransXChange zip** (same page): not chosen. It's XML, harder to read in a stream, and needs a parser the hub doesn't have.
- **A third-party mirror of the feed** (Transitland and others): not chosen. Another outside host, and the data is TfGM's anyway.
- **Typing the times into `api/.env` by hand**: not chosen. They change with every timetable and on bank holidays.

Where the download runs:
- **Inside the API, once a week** (a minute after it starts when there's no timetable yet, then checked every hour): chosen. The API already reaches TfGM for 116, the lockdown already stops its outside reads, and it can stream and filter the zip itself.
- **A host script with a systemd timer** (`curl` and `unzip`): not chosen. It needs `unzip` on the server, a new timer to install, and a way into `api/data`.
- **Adding a zip or GTFS package**: not chosen. No package was approved; Node's own `zlib` reads a zip's entries, and the hub's reader is about 100 lines with tests.

Claude's picks, each easy to change:
- **Stream and filter, never unpack**: the zip is saved to `api/data/tram-timetable/download.zip.part` (refused past 500 MB), each file inside is inflated as a stream and read line by line, and only tram routes (GTFS route type 0 or 900 to 906) and the four stops in `api/.env` are kept. The whole of Greater Manchester's stop times (the biggest file) passes through without being held. What's kept is `timetable.json` (mode 600, at most 20 MB): for each way, every tram that calls at the first stop and later at the second, as a service, a time and a destination, plus the services' days and the names of the tram stops. The zip is deleted straight after.
- **Strict reading**: the zip must not claim more than 200 entries or be encrypted or ZIP64; an entry that inflates to more than it says (a zip bomb) or a line over 20,000 characters stops the read. The stored file is checked before it's used, and a broken one counts as none.
- **Stops matched by name**: TfGM's stop names can end in "(Manchester Metrolink)" or "Metrolink"; that ending is ignored, a station's platforms count as the station, and a stop not found is said on the board (`message`), naming the setting, not the stop. `GET /trams/stops` lists the names TfGM's timetable uses, so `TRAMS_FROM` and the rest can be copied from it. With no stop settings at all, the timetable is still downloaded for that list, so Phil picks his stops from TfGM's own names rather than a guess.
- **Direction from the timetable**, not from destinations: a tram counts if it calls at `TRAMS_FROM` and then at `TRAMS_TO`, so `TRAMS_TOWARDS` isn't needed.
- **The same shape as the live read**, marked: `GET /trams` gives the next trams in the next 3 hours (up to 20, to cover the reminders, which look further ahead than the live board did) with `scheduled: true` on the reply and on each board, no platform, status or carriages, and `timetable` (when it was built, the last try and why it failed). A journey's tram has `scheduled: true`; the phone, the wall, Jarvis and the reminders say "scheduled".
- **Both switches on**: live first, the timetable only when the live read fails.
- **London time, GTFS's way**: a time in the timetable counts from noon less 12 hours on its service day in Europe/London, so trams on the days of the clock changes (and just after midnight then) land at the right minute. Yesterday's, today's and tomorrow's services are all looked at.
- **"No scheduled tram"**, not "none on the board yet", for a journey the timetable has no tram for.
- **Weekly, with a 6-hour wait after a failure**, and a new download straight away when the stops in `api/.env` change. A timetable over 15 days old is `stale`, which gives no journey tram.
- **No new Jarvis live fact**: he reads it through `get_trams` and the train times, as with 116.

## Decision
With `TRAM_TIMETABLE=on` (off by default, not a switch chore), the API downloads TfGM's GTFS timetable weekly with no key, keeps only the trams between the stops in `api/.env`, and serves them where 116 used live data, marked scheduled, through `GET /trams`, `GET /trams/stops`, the journey rows, the leave view, the reminders and `get_trams`.

## Confidence and the case against
Medium. The address and licence come from data.gov.uk's page for the dataset, checked again on 2 December 2026. That page says "updated nightly", but its GTFS entry still shows a "data last updated" date of 13 November 2020 (the TransXChange entry shows 5 February 2025), and tfgm.com/data only points to data.gov.uk. So how fresh the file really is couldn't be confirmed: `runsUntil` on `GET /trams` shows the last day its services run, and a past date there means the file has stopped being updated. The file couldn't be downloaded from where this was built, so its size, whether it really changes nightly, and how TfGM names Metrolink stops and routes inside it weren't seen. The reader follows the GTFS reference, and the first download on the server shows what it found (`found` counts on each board, and the stop list).

The case against:
- **A big download every week** for a few hundred rows. A whole city's buses in GTFS is usually tens of megabytes zipped (a guess for this one: its size wasn't seen); reading it costs the API a few seconds of one CPU once a week, and it's streamed: on a made-up feed of 3 million stop times the API grew by about 75 MB at its peak while reading.
- **Scheduled isn't live**: a late or cancelled tram shows as on time. The words say "scheduled" everywhere so it isn't mistaken for live.
- **The ODbL asks for credit** if the data is shared on; the hub only shows it to Phil, and the README credits TfGM.
- **An outside file is parsed**: everything read from it is size-capped and checked, and only times, service ids and stop names come out.

## Consequences
- With `TRAM_TIMETABLE` off, nothing is downloaded or read, `GET /trams/stops` is a 404 and every reply is as before.
- Logs hold a step word, bytes, counts and milliseconds, never a stop name.
- The lockdown stops the download like every other outside read; the stored timetable can still be read.
- Buses from the same file, matching the evening tram to a train, or any other TfGM data need their own record.
