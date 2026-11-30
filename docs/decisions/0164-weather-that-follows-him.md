# 0164. Weather that follows him: a rounded position sent for a forecast

- Date: 2026-11-30
- Status: accepted

## Context
Phil wants the forecast for where he is, on the phone and in Jarvis ("will it rain where I am?"). Record 0163 keeps his trail on the server and says anything that sends it off the server needs its own record: this is that record. Asking Open-Meteo or the Met Office for a forecast sends them a position, so the brief (ideas, item 106; briefs, item 136) set the rules: round it to about 1 km first, and never send it while he's at home, using home's forecast instead. Phil decided (answers, item 16) that the wall keeps showing home's weather. This is security-sensitive.

## Options considered
When to ask (Claude's pick):
- A, **in the background on every new position**: always ready, but a position leaves the server every 15 minutes he's out, whether or not he looks.
- B, **only when it's read** (chosen): a position leaves only when Phil opens the phone card or Jarvis or Claude Code reads `GET /forecast/here`, at most once every 2 minutes and 60 times a London day, and the answer is kept 15 minutes per cell. The phone card reads it every 5 minutes while it's open.

How to round (Claude's pick):
- A, **2 decimal places each way**, as home's forecast already does: about 1.1 km north to south but only about 0.7 km east to west in Britain.
- B, **a cell at least 1 km each way** (chosen): latitude to 0.01 degrees (about 1.1 km), longitude to a multiple of 0.01 degrees wide enough to be at least 1 km at that latitude (0.02 degrees, about 1.3 km, across Britain). Every spot in a cell sends the same two numbers, never anything finer.

What counts as home (Claude's pick): the place `home` from his places file (record 0163) while he's at it, or any position within 2 km of home's forecast point (`FORECAST_LATITUDE` and `FORECAST_LONGITUDE`) or of the `home` circle, or whose cell is. A position older than 2 hours, or none, counts as unknown, and is never sent either: the answer is home's forecast and says why.

Which source: Open-Meteo, even with `FORECAST_SOURCE=both`, so only one outside party sees positions; the Met Office only when it's the only source.

## Decision
With `FORECAST_HERE=on` (off by default; it needs `FORECAST=on` and `LOCATION=on`), `GET /forecast/here` gives the forecast for where Phil's phone last was, as above, or home's forecast with the reason. It takes the hub's token only (never the wall's or `LOCATION_TOKEN`), and is not in `wallReads`. It never returns, logs or keeps on disk a coordinate or a cell: the cell lives only in memory with its answer, and logs hold the source, the state, milliseconds and fixed words. In guest mode it gives home's forecast only and says nothing of where he is. Jarvis and Claude Code read it with `get_forecast_here`; Claude Code asks first, since it says whether he's at home.

## Confidence and the case against
Medium. The rules are tested with a stand-in fetcher; the real sources answered no request from this workspace.

The case against:
- **A cell still says roughly where he is**, to about a kilometre, to Open-Meteo (or the Met Office, which also has his key), alongside the server's own address. Seen over days, cells could show his office or his habits. What either source keeps of the requests it's sent wasn't checked here.
- **2 km around home is a gap**: the weather there is home's, which is fine for rain, but a walk just past 2 km is the first time a cell leaves, and that cell is near home. A wider ring would hide home better and make the answer less local.
- **The phone card asks every 5 minutes while it's open**, so leaving the phone page open while travelling sends a cell up to every 5 minutes (at most 60 a day).
- **After a restart** the hub knows only the last position it saved (the trail's anchor), until the phone posts again.

## Consequences
- The phone shows "Weather where you are", and Jarvis can answer "will it rain where I am?". The wall is unchanged: home's weather.
- Switching `FORECAST_HERE` off stops every ask at once; nothing about it is kept to delete.
