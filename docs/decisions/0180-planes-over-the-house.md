# 0180. Planes over the house, from an online feed

- Date: 2026-11-30
- Status: accepted

## Context
The window over the city (patch 124) left a slot for planes. The first plan (patch 112's idea, 29 November) was a radio dongle on the server and a decoding container. On 30 November Phil chose an online feed instead, with no hardware, and said yes in principle to a new outside connection, as long as the feed's terms allow this use and it's behind its own switch, off. It's a new outside connection that sends a version of home's place off the server, so it gets a record.

## Options considered
The free live feeds, as checked on 30 November 2026:
- **adsb.lol** (`api.adsb.lol`): chosen. Its data is under the Open Database License (ODbL 1.0) (its API's code is BSD-3-Clause), so use is allowed for anything as long as the source is credited and shared data stays open. No key is needed for 500 reads a day from one address; a month-long key without an account also gives 500, a key asked for by form 1,000. Over the limit it answers 429 with `Retry-After`. `GET /v2/point/<lat>/<lon>/<nm>` gives the planes within a radius (up to 250 nautical miles) in the ADS-B Exchange v2 shape (`ac`, each with `flight`, `t`, `category`, `lat`, `lon`, `alt_baro`, `alt_geom`, `gs`, `track`, `seen_pos`). Run by volunteers, with no uptime promise.
- **OpenSky Network** (`opensky-network.org`): not chosen. Anonymous use gives 400 credits a day (one per small-box read, 10-second resolution); an account gives 4,000 but needs OAuth2 client credentials, a new secret that expires every 30 minutes. Its terms want a written licence for commercial and "operational" use of the REST API, which is a grey area for a home that reads it every evening.
- **airplanes.live** (`api.airplanes.live`): not chosen. 1 read a second and no daily limit, no key, but its page says only "Non-commercial use", "No SLA", that a feeder may be needed in future, and gives no licence for the data.
- **adsb.fi** (`opendata.adsb.fi`): not chosen. 1 read a second, "personal, non-commercial use only", citation required, no licence stated, and wrong requests count towards a temporary block.
- **ADS-B Exchange**: not chosen. Paid ($10 a month on RapidAPI for 10,000 reads).
- **A receiver of our own** (the old plan): not chosen now. Phil said no hardware.

Claude's picks, each easy to change:
- **Home's place is rounded to 1 decimal place** (about 10 km) before it's sent, and the circle widened by 8 km so nothing inside the radius is lost; the hub cuts it back to the radius itself. The forecast already sends a 2-place place to Open-Meteo; this sends less.
- **Asked only when read**: by `GET /planes`, `get_planes` and the window's details (which the wall gets only while that page is open). No timer, and no live fact for Jarvis, since a live fact would be read every time he answers.
- **At most once every 20 seconds** whoever asks, a failure kept as long as an answer; **at most 450 reads in any 24 hours**, with or without `PLANES_KEY` (the month-long key adsb.lol gives without an account allows only 500 a day; `PLANES_KEY` is there for if it stops answering without one), counted in memory; **nothing before a 429's `Retry-After`** (an hour without one, a day at most). The wall reads the window every 30 seconds, so an open window costs 2 reads a minute.
- **The window waits 3 seconds at most** for the planes and draws none rather than fail or slow the page.
- **Rounded for the AI tools**: `GET /planes` gives whole kilometres and degrees and heights to 100 ft. The window, which only the wall's token reads, gets tenths of a degree so the dots sit right.
- **The radius is `PLANES_RADIUS_KM`**, 5 to 40, 20 unless set.
- **`PLANES` isn't a switch chore**, like the other new sources.

## Decision
With `PLANES=on` (off by default), the hub reads adsb.lol's planes within `PLANES_RADIUS_KM` of home, only when `GET /planes`, `get_planes` or the open window over the city read it, under the limits above, and fills the window's `planes` slot with the ones in its view. With it off nothing is asked and every reply is as before.

## Confidence and the case against
Medium. The terms, limits and reply shape come from adsb.lol's own API description and docs as read on 30 November and 2 December 2026; the live API couldn't be called from where this was built, so the first read on the server shows whether the reply is as described.

The case against:
- **Home's rough place leaves the server**, to a volunteer-run service, every time the planes are read: a 10 km square, which with the radius says "somewhere round here". Anyone watching that address's reads would learn the area, not the house.
- **The AI provider learns the area too**: a plane's call sign, distance and bearing at a known time, given to Jarvis or Claude Code, imply where home is to within a few kilometres even rounded. The sky's answers already imply it to about 100 km.
- **500 reads a day is a tight limit**: about 3 hours 45 minutes of an open window a day. A key asked for by form would allow 1,000, but the hub keeps to 450 either way.
- **No uptime promise**, and adsb.lol's limits are moving: its API description has key tiers and its API's GitHub repository was archived on 19 November 2026 (the API kept running, and its description changed again on 30 November). It was down for about 14 hours on 30 November 2026. If it closes or changes its terms, the planes stop and the window carries on without them.
- **Heights are above sea level**, and home is taken to be at sea level, so a plane's angle above the horizon is a little high for a house on a hill.
- **Call signs are other people's broadcasts**: kept to capital letters and digits, never logged, and described to the AI tools as untrusted.

## Consequences
- The window over the city shows planes as orange dots with labels (up to 12), moved each time its details are read rather than animated, and its credit names adsb.lol.
- Jarvis answers "what's that plane?" through `get_planes`; Claude Code can read it too.
- Another feed, a receiver of our own, sharing data with a feed, planes on another page, or reading the feed in the background each need their own decision.
