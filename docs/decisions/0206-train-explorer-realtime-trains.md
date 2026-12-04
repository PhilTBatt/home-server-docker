# 0206. The train explorer, from Realtime Trains' new API

- Date: 2026-12-03
- Status: proposed

## Context
Phil wants to look at any train, not just his commute: "show me the 08:33 from" a station gives that train's whole run, every stop with booked and expected times and platforms, and a dot where it is now. The live board the hub already reads (National Rail's, record 0047) covers about two hours ahead at one station and has no whole runs, and tomorrow's trains (patch 63) were never built for want of a timetable source. Phil chose Realtime Trains (RTT) as the source on 3 December, will sign up for its free personal plan later, and asked for the hub to be built against a stand-in until then. It's a new outside connection with a new key, and Jarvis gets a new way to put something on the wall, so it gets a record.

What RTT publishes, checked on 3 December 2026 (its blog post of 27 March 2026, the OpenAPI specification in its public `realtimetrains/api-specification` repository at commit b8f23e8 of 2 December 2026, its developer page and its API terms):
- One server, `https://data.rtt.io`; a Bearer token, either a long-life access token or a refresh token traded at `/api/get_access_token` for a short-life access token with `validUntil`; a `Version` header with a date pins the API's version. The old `api.rtt.io` is closed; `secure.realtimetrains.co.uk` closes for free users on 31 December 2026.
- `GET /gb-nr/location?code=&timeFrom=&timeTo=` lists the trains at a station in a window (up to 23 hours 59 minutes; 204 when there are none); `GET /gb-nr/service?identity=&departureDate=` gives one train's every location with booked, forecast, actual and estimated times, the planned and actual platform, its display (call, pass, cancelled and so on) and its live status; `GET /data/stops` lists every stop's name and three-letter code.
- No positions for stations and no journey planning: nothing in the specification gives a latitude or longitude, and nothing searches for journeys with changes.
- Free plan: personal, non-commercial use only, up to 10 requests a minute; the blog's October 2026 update gives 10 a minute, 100 an hour and 1,000 a day. Every reply has `X-RateLimit-Remaining-Minute`, `-Hour`, `-Day` and `-Week`; over the limit, 429 with `Retry-After`.
- The terms: a token must never be in a user-facing app (requests go through a server, which the hub is); any public-facing use must credit Realtime Trains with a link; storing or redistributing data only as the plan grants; no unreasonable load or bulk extraction; for consumers, nothing that competes with an RTT product that's public or announced.

## Options considered
- **RTT's new API**: chosen (Phil's choice). Whole runs, real-time and timetabled, platforms, a free personal plan, a published specification.
- **National Rail's live boards only**: not chosen. Already used for the commute, but about two hours ahead at one station, no whole run of a train and no timetable for tomorrow.
- **Network Rail's open feeds (timetable and train movements)**: not chosen now. Free, but a stream and a large daily timetable file to keep and match on the server: much more to run than a few reads when asked.
- **Scraping RTT's or National Rail's web pages**: ruled out (never scrape).

Claude's picks, each easy to change:
- **The client is its own module** (`api/src/modules/rtt/`), so patch 214 (the connection search) and 221 (the train diagram and the map line) build on it: settings, the strict readers, the limits, the client and the stand-in each in their own file.
- **The network-specific endpoints** (`/gb-nr/...`), which add the headcode, rather than the generic `/rtt/...` ones. Free tokens get the `gb-nr` namespace.
- **Asked by identity and date** for a train, since the specification's two examples of `uniqueIdentity` disagree about the `gb-nr:` part.
- **The version pinned to 2026-07-25**, the newest dated release in the changelog that changed the API.
- **Strict reading**: every field is optional (the specification marks none as required) but each one present must have its documented type, or the whole reply is refused; names lose hidden characters and are cut to 60 characters; platforms, headcodes and operator codes that aren't the expected kind of thing are dropped; a status word the specification doesn't list is dropped. Replies over 2 MB (8 MB for the stops list) aren't read.
- **The hub's own limits under RTT's**: 8 a minute, 80 an hour and 800 a day, in memory, plus RTT's own `Remaining` zeros (a minute's hold for the minute, 15 minutes for the hour, an hour for the day or the week) and a 429's `Retry-After` (an hour without one).
- **Asked as little as possible, and only when read**: a train is found once with one line-up read (an hour round the time asked) and remembered for the day; the run is kept a minute while the train is running and ten minutes otherwise; the stops list a day; everyone who asks shares one read; a failure is kept 20 seconds. Nothing asks RTT in the background, and there's no live fact for Jarvis.
- **The wall page is cheap and the explorer leaves a reserve**: the wall polls its page every 3 seconds, but the page re-reads the shown train at most every 3 minutes (`pageRereadMs`, through `createKeptPage` in `rtt/kept-page.ts`, the one helper every wall page that reads RTT goes through), so a train left up on the wall for an hour costs about 21 reads (tested: an hour of polls on the stand-in, one line-up and 20 re-reads), and a failed re-read keeps the last train it had up. Everything the explorer reads (its routes, `get_train_run`, the wall page, and the searches built on it) goes through a client that stops when only the reserve is left of the hub's 80 reads in the hour: 20 (`pageReserve`), plus whatever other readers add to it with `addReserve` (or when RTT's own hour count says that few are left), saying why on the page; the reads left are kept for anything that reads without the reserve. A refusal at the reserve isn't kept, so a plain read of the same train straight after still goes out.
- **The stand-in is its own switch**, `TRAIN_EXPLORER_STANDIN`: an in-process fake of the documented replies with eight made-up stations named from the NATO alphabet (codes starting with X), trains every 15 or 30 minutes, made-up delays, a platform change and a cancelled stop; it needs no token, never makes a connection and its credit says the trains are made up.
- **Usual platforms are the explorer's own**: the commute module keeps no platforms (patch 137 keeps times and minutes only), so the explorer notes each stop's confirmed platform once a day, for trains Phil looks up, under a hash of the station's code and the train's time there (never the station's name), 60 days and 10 sightings a stop at most, in `api/data/train-explorer/platforms.json` (mode 600); "usually" needs the same platform seen on two days. It's on the privacy list, with a forget. The stand-in's go nowhere.
- **The weather when you get in is home's forecast** for that hour, and says so: RTT has no station positions yet.
- **The wall page is Preact only** (`trainrun`, a list down the side, 12 stops at most around the dot), opened by `show_train_run` or the phone's "On the wall", and reopened that day by "show me that train again".

## Decision
With `TRAIN_EXPLORER=on` (off by default), the hub reads RTT's new API at `data.rtt.io` with `RTT_TOKEN` (an access or refresh token, `RTT_TOKEN_KIND`), only when `GET /train-explorer/run`, `GET /train-explorer/stations`, `POST /train-explorer/show`, `get_train_run`, `show_train_run` or the open `trainrun` page read it, under the limits above; with `TRAIN_EXPLORER_STANDIN=on` it reads the stand-in instead and nothing leaves the server. Jarvis may put a train on the wall with `show_train_run` when asked, as he does a library title.

## Confidence and the case against
Medium. The address, auth, endpoints, shapes and limits come from RTT's own specification and posts as read on 3 December 2026; there's no token yet, so no live reply has been seen, and every shape is listed as unverified in `unverifiedShapes` until it has.

The case against:
- **A new outside connection and a new secret**: RTT learns which stations and trains are asked about and when, which says roughly where Phil travels. The token goes only in the `Authorization` header, never in an address, a reply, an error or a log.
- **The free plan's limits are tight and have already been cut once** (30 a minute at launch, 10 since October). Every look costs a read or two; the connection search (214) and the rail radar will need care or a paid plan.
- **The shapes might not be what the specification says**: strict reading means a changed field shows "Realtime Trains' reply didn't have the shape its documentation gives" until the reader is fixed, rather than a wrong train.
- **Usual platforms are a new store about Phil**: which trains he looked up, pseudonymous (a hash of code and time can be guessed against a timetable), 60 days.
- **RTT's terms forbid competing products for businesses and narrow it for consumers**: a home's own explorer isn't public-facing, but a journey planner (214) built on its data should be checked against clause 8 before it's shared beyond the house.

## Consequences
- Phil can see any train's whole run on the phone, the wall, through Jarvis and Claude Code, a day or two ahead as well as live.
- Patches 214 and 221 build on `createRttClient`'s `lineUp`, `service` and `stops`, and on the run's legs, without a new connection.
- Station positions (for the map line and the weather at a station) need another source: NaPTAN or another open dataset, with its own decision.
- A paid RTT plan, another RTT namespace, reading RTT in the background, or more ways for Jarvis to act on trains each need their own decision.
