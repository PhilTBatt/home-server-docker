# 0130. The night sky on the wall

- Date: 2026-11-29
- Status: accepted

## Context
Ideas doc 87: at bedtime the wall shows the real stars, moon, planets and constellation lines over home, worked out on the server with no outside connection. It needs a package (the hub has very few), a star list and constellation lines with licences that fit a public repo with no licence file of its own (all rights reserved), and the house's place, which the forecast already keeps rounded (record 0109).

## Options considered
- **`astronomy-engine` 2.1.19** (MIT, no dependencies, Phil approved it for this patch): chosen. One rotation matrix from J2000 to the horizon per page turns every star and line point; the moon, the sun and five planets use its own `Equator` and `Horizon`, and the moon's phase, lit fraction and next rise and set come from it too. Pinned exactly, in `api/package.json` and the lock file.
- **Own formulas** (sidereal time and a precession-free rotation): not chosen. Fine for stars, but the moon and planets need real ephemerides, which is what the package is for.
- **Stars from the Yale Bright Star Catalogue**, 904 stars to magnitude 4.5, as `api/src/modules/sky/stars.json` (22 KB), taken from Bretton Wade's MIT-licensed JSON conversion on GitHub: chosen. The catalogue is a compilation of measured facts; Harvard's page states no licence or terms, so its use rests on it being freely distributed facts, with the conversion's MIT notice kept.
- **Constellation lines from d3-celestial** (BSD-3-Clause), `lines.json` (15 KB): chosen; BSD-3 only asks that the notice is kept, which `DATA-LICENCES.txt` does. **Stellarium's lines** (GPL-2.0): ruled out, since this repo isn't GPL.
- **The sky drawn in the browser from the place**: ruled out. The wall would need the place, and the projector's chip is weak. The API sends azimuths and altitudes only, to a tenth of a degree.
- **SVG on the page**: not chosen. About 450 stars and 350 line pieces would be 800 DOM nodes; one canvas, drawn once a minute at most, is lighter.

## Decision
`WALL_SKY` (off by default, needs `WALL`) adds the sky page, `sky` ("show me the sky"), `GET /wall/sky` for the wall's token, `GET /sky` (a summary without stars or lines, its azimuths and altitudes rounded to whole degrees, since the places of the sun, moon and planets at a known time imply roughly where home is) for the hub's token, Jarvis and Claude Code (`get_sky`), and, in the bedtime look (`WALL_MODE_LOOKS`), a still sky behind the dimmed wall. The place is `FORECAST_LATITUDE`/`FORECAST_LONGITUDE`, read even with the forecast off, rounded to 2 decimal places, never logged and never sent anywhere: nothing leaves the server.

## Confidence and the case against
Fairly sure. The case against: a 42 KB data folder and a new package for something decorative; and the Bright Star Catalogue's terms rest on it being facts rather than on a written licence. Stars are J2000 positions turned to today's sky without proper motion, so a bright star can be off by a few tenths of a degree, which a wall can't show.

## Consequences
The sky page and the bedtime sky are unasked only in that the bedtime look draws the sky when the mode is bedtime; Jarvis does nothing new unasked. The API's image gains `astronomy-engine` (1.8 MB unpacked, most of it its browser builds). A sky at another place or time, labels for constellations, or star names would each need more data and its licence checked.
