# 0109. The forecast tracker

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for a forecast: "Add a forecast tracker... hopefully you can get like the BBC/Met Office one. I can always sign up for an API thing. Build it and then I can just add it in later." The hub had no weather at all; the morning board's design has a weather card waiting for one. He also said he's not sure which forecast is the most accurate. Any forecast means asking a service out on the internet, so it's a new outside connection, and the question has to say roughly where the house is.

## Options considered
Chosen by Phil, 28 Nov:
- **Both sources, behind a source switch** (`FORECAST_SOURCE`: `openmeteo`, `metoffice` or `both`): chosen. Open-Meteo works today with no key; the Met Office's own works once he has a key.
- **Open-Meteo only**: not chosen on its own. It serves the Met Office's models (UKMO) with no key, but it isn't the Met Office's own forecast, which is what he asked for.
- **The Met Office's Weather DataHub only** (Site Specific Global Spot): not chosen on its own. It needs a key Phil hasn't made yet, so nothing would work until then, and there'd be nothing to compare it with.
- **The BBC's forecast**: not possible. The BBC has no public weather API; its pages' own undocumented one is out, since it can change or stop without warning and isn't offered for use.
- **The location and any key only in `api/.env`**, never in a log: chosen.
- **The hub, Jarvis and Claude Code all read it**: `GET /forecast` and `GET /forecast/compare`, the hub tools and the MCP tools `get_forecast` and `get_forecast_compare`.

Claude's picks, each easy to change:
- **The settings**: `FORECAST` (`off` or `on`, off by default), `FORECAST_SOURCE` (`openmeteo` unless set), `FORECAST_LATITUDE` and `FORECAST_LONGITUDE` (needed when on), and `METOFFICE_API_KEY` (needed only when the source includes the Met Office).
- **The location is rounded to 2 decimal places, about 1 km, before anything is sent.** The house's exact spot never leaves the server; a forecast doesn't need it, and both services only ever learn the square kilometre. The rounded numbers still never go in a log, and neither does a URL, since the URL holds them.
- **Every 15 minutes, in the background.** A timer started with the server asks each source; requests only read the last good forecast, so nobody waits on an outside call and a busy wall can't spend the calls. That's 96 a day to Open-Meteo, and 192 of the Met Office's 360 free calls a day, since it takes an hourly and a daily call. A source that fails keeps its last good forecast, marked stale after an hour. A 429 leaves that source alone for an hour, and the time of each source's last good fetch is kept in `/data/forecast/last.json` (only the hub can read it), so a start within 15 minutes of it skips that source: an API stuck restarting can't spend the Met Office's 360 calls.
- **One shape for both sources**: temperatures in °C, wind in mph, rain chance in %, each source's weather code turned into one of a few sky words, and `null` for anything a source didn't give.
- **With both, the summary comes from Open-Meteo unless it failed**, because it works today; the Met Office's own is the other.
- **The credit goes with the forecast.** Anything that shows it carries "Weather data by Open-Meteo.com", "Contains Met Office data", or both.
- **The tracker.** With `both`, each fetch keeps both sources' temperature and rain chance for 1, 3, 6, 12 and 24 hours ahead (30 days kept), and `GET /forecast/compare` says how far apart they were at each lead time once those hours have passed. A lead counts from the fetch, and is kept only when the fetch is within 15 minutes of the hour it stands for. It shows how much they disagree, not which is right. It doesn't set either source against Open-Meteo's own current reading: that's Open-Meteo's forecast checked against Open-Meteo, so it would favour Open-Meteo.
- **Times from Open-Meteo**: its docs say the reply's UTC offset is fixed when asked and holds for the whole reply, even across a clock change (local times that follow the clock need `timeformat=unixtime`). So its times are fixed-offset labels, and turning each back with that one offset gives the right UTC hour. Its daily days are its fixed-offset days, so near a clock change a day's edge is an hour off. Claude couldn't fetch a live reply to confirm the labels; this rests on Open-Meteo's docs.
- **Fixed whys, at most 80 characters**, and logs with the source, state, milliseconds and counts only.

## Decision
With `FORECAST=on`, the hub asks Open-Meteo, the Met Office's Weather DataHub, or both, every 15 minutes for the forecast at the house's location rounded to about 1 km, keeps the last good one, and gives it at `GET /forecast` and through `get_forecast`. With both sources on, it also keeps what each said ahead of time and shows how far apart they were at `GET /forecast/compare`.

## Confidence and the case against
Medium. Open-Meteo's terms and request were checked; its answer's shape comes from its main docs and is read defensively. The Met Office's was not read directly.

The case against:
- **A new outbound connection that says roughly where the house is**, to two services. Rounding keeps it to about a square kilometre, but both learn that a home in that square asks for a forecast every 15 minutes, from the house's address on the internet. With the switch off nothing is asked.
- **Open-Meteo's free API is for non-commercial use only.** A home's own automation fits; anything else built on this wouldn't, and the data's CC BY 4.0 licence means the credit must always go with it.
- **Claude couldn't open the DataHub's own spec.** The Met Office's request, header and answer come from its FAQ and from Home Assistant's and openHAB's integrations, so they may differ from the real thing; the reader is tested only against stand-ins with that shape. It's checked when Phil adds his key.
- **The tracker can't say which forecast is more accurate.** It compares two forecasts with each other, and neither is a measurement. Real accuracy needs observations, like the Met Office's Land Observations, a separate subscription: a plan, not built.
- **One more key in `api/.env`**, once the Met Office is on.

## Consequences
- Jarvis and Claude Code can answer "will it rain later?" and "what's the weather this week?".
- The wall's weather (patch 62) and the morning board's weather card can read the same forecast, and must carry its credit.
- Any other weather host, or sending the location unrounded, needs its own record.
- An accuracy check against observations needs its own record and its own subscription.
- The Met Office's reply names a nearby place; the hub drops it, so it never reaches the wall or a log.
