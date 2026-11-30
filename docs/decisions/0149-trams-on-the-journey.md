# 0149. Trams on the journey

- Date: 2026-11-30
- Status: accepted

## Context
A journey that ends with a tram leg after the train, and a way home that starts with one, needs the tram on each journey row: when it leaves, its platform if there is one, and the minutes to catch it. The source is Transport for Greater Manchester's open data, with a free key from developer.tfgm.com. Phil said yes to that key on 30 November 2026, chose 8 minutes for the train-to-tram change, and said trams never count in "late" figures. It's a new outside connection with a new secret, so it gets a record.

## Options considered
Chosen by Phil:
- **TfGM's own open data with his free key**: chosen. Third-party pages disagree about TfGM's address and key header, so the hub takes TfGM's documented-looking defaults and lets both be changed (below).
- **8 minutes from the train to the tram**, as `TRAMS_CHANGE_MINUTES`: chosen.
- **Trams are not counted in late figures**: chosen. Nothing that counts lateness reads the tram.

Claude's picks, each easy to change:
- **One call for every stop**: the hub asks `TRAMS_URL` (default `https://api.tfgm.com/odata/Metrolinks`) once, with no query, and picks out the stops itself, so stop names never go in an address or a log. Kept 60 seconds and shared by everything that asks (`kept`, as the doctor's reads are); a failure is forgotten so the next ask tries again. The tram read starts alongside the train boards and is given at most 2 seconds, after which the tram is null, so a slow TfGM never makes the train times (or the doctor's train check) slow. A stop TfGM hasn't updated for over 10 minutes gives no tram.
- **The key header is a setting**: `TRAMS_KEY_HEADER`, default `Ocp-Apim-Subscription-Key` (Azure API Management's usual header, which TfGM's portal appears to use). It couldn't be confirmed from TfGM's own pages from where this was built, so it can be changed without a patch. Header names that would break the request (`Host`, `Cookie` and the like) are refused.
- **Address checks like `TRAINS_BOARD_URL`'s**: https, on `tfgm.com` or a name under it, no user, port, query, hash or `{}`; never following a redirect; 8 seconds, cut to 6 by `kept`.
- **Trams heading the right way**: a tram's destination is the end of its line, not the stop he wants, so `TRAMS_TOWARDS` (default `TRAMS_TO`) lists up to 5 destinations that reach his stop. A destination matches exactly, or with TfGM's " via ..." after it. "See Tram Front" and similar are never counted.
- **Which tram**: the first tram leaving at least `TRAMS_CHANGE_MINUTES` after the train's expected arrival (the best connection's, or the tight one's when there's no best); with none, the first leaving a minute or more after it, marked tight; with neither, null ("none on the board yet"). Live boards only show about half an hour ahead, so a journey's tram is usually null until he's on the train.
- **Where it shows**: each journey row of `GET /trains` gets `tram` (only when following a journey with `TRAINS_CHANGE_AT`, and only while `TRAMS` is on), so the phone's Next train card, the wall's train page and Jarvis's "train times" say it. `GET /trains/leave` gets `tram` for the nudge's train. The morning reminder adds a line per journey whose tram is known; the evening reminder ("Evening trains") adds the next three trams from `TRAMS_HOME_FROM`. Those lines name no stop and no destination, only times, a platform and minutes, as the trains' words never name stations.
- **The way home's stops** default to the morning's the other way round. A tram before the evening train can't be matched to a train without the ride's length, which TfGM's departures don't give, so the evening gets the next trams by time only.
- **No live fact for Jarvis**: he reads it through `get_trams` and the train times he already reads.
- **`TRAMS` isn't a switch chore**, like the other new sources.

## Decision
With `TRAMS=on`, the hub reads TfGM's Metrolink departures with `TFGM_KEY` in one header, at most once a minute, for `GET /trams`, `get_trams`, the tram on each journey row, the leave view and the train reminders. Off by default; with it off nothing is asked and every reply is as before.

## Confidence and the case against
Medium. TfGM's developer portal couldn't be read from where this was built, so the address, the key header and the reply's shape come from widely used community code and the OData convention (`value`, with `Value` accepted too), with fields `StationLocation`, `Dest0` to `Dest3`, `Wait0` to `Wait3`, `Status0` to `Status3`, `Carriages0` to `Carriages3`, `MessageBoard` and `LastUpdated`. A `Platform` field is read if TfGM sends one, which is a guess: the community copies show none. The first real read on the server shows whether they hold.

The case against:
- **One more secret** in `api/.env`, and one more outside host. The key only reads public timetable data, so a leak costs a key, not privacy.
- **The whole network's stops** come back in each read (a few hundred rows), more than needed; TfGM's query options weren't confirmed, so the hub doesn't use them.
- **Times are worked out** from TfGM's wait in minutes and the stop's update time, so they can be a minute out.
- **Usually null on the reminders and the nudge**, since the tram isn't on the live board that far ahead.

## Consequences
- The journey card, the wall's train rows, Jarvis's train times and the leave view show the tram once it's on TfGM's board.
- Using TfGM's timetable to see further ahead, matching the evening tram to a train, or any other TfGM data needs its own record.
