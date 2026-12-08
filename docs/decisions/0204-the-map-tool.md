# 0204. The map tool: Jarvis and Claude Code put pins, labels, routes and areas on the wall's map, naming Phil's places but never placing them

- Date: 2026-12-03
- Status: accepted (Phil, 8 Dec 2026)

## Context
Patch 210 put a dark map of the UK on the wall (record 0203). The handoff's section 9 asks for the map's version of `show_cards`: Jarvis and Claude Code can put pins, routes, areas and labels on it, with the wall tools' rules: who called is marked, guest mode applies, the API checks everything strictly, and, Phil's rule, no coordinates of his own places go to Claude: place names and times only, with the hub turning names into positions itself. Two things are new: Jarvis may put something on the wall unasked that isn't one of the hub's own pages or cards, and the positions of Phil's own places (from `api/data/location/places.json`) now reach a screen, since a real map can't draw a place without its position.

## Options considered
How a mark names a place:
- **Claude gives coordinates for everything**: ruled out. Claude would have to know where Phil lives and works, which breaks his rule, and anything it guessed would be drawn as if it were true.
- **Names for Phil's places, resolved by the hub (chosen)**: `{ "place": "home" }`, matched by id or by name in any case against his places file, the same names `get_places` already gives. Only with the places switch (`MCP_PLACES` for Claude Code, `JARVIS_PLACES` for Jarvis), which the MCP server tells the hub as `places: true`; without it a place name is refused before the hub is asked, and by the hub too. A name the hub doesn't know is refused without listing his places.
- **Coordinates from Claude for public places (chosen, with limits)**: `{ "lon", "lat" }` for a station, landmark or town Claude names. Allowed because the rule is about his places going to Claude, and these go the other way: nothing about his places is in the reply. Limits: inside the map file's box (the UK: lon -8.65 to 1.77, lat 49.86 to 60.86), which also catches lon and lat given the wrong way round; and the hub treats them exactly the same wherever they are, never comparing them with his places, so neither a refusal nor a reply could tell Claude how close a guess is (no oracle).
- **Stations by name** (`{ "station": name }`): a seam (`PlaceBook` in `map-marks.ts`) for patch 221's public station data. Until then a station name is refused, saying to give lon and lat, and the MCP tool doesn't offer it.

What goes back:
- **The reply carries counts only** (`open`, `marks`, `seconds`, `by`), never a position: not his places' (rounded or not), not even Claude's own coordinates echoed back, so no code path can return one. `GET /wall/map/marks` (the hub's token, used by Jarvis's start-up check) gives counts, who and the title only. No MCP tool reads the map page's details.

What reaches the wall:
- **Positions of his places, rounded to 3 decimals** (about 100 m north-south, 70 m east-west at 53 degrees north), only in the map page's details (`GET /wall/pages/map`, open-only, the wall's token), and only while marks are up (10 to 600 seconds). The rest is in memory only, never on disk or in a log.

Guest mode:
- **His places are refused in guest mode (403), and marks put up before guest mode lose his places at once** (the details leave them out and say how many were held back); coordinates and later stations still work, since they're public. If `map` is in `WALL_PRIVATE_PAGES`, everything is refused in guest mode, as for `show_cards`. A guest chat has no hub tools at all.

Strictness:
- **Nothing changed or dropped**: an unknown field anywhere refuses the whole ask, as does a string where a number goes, a decimal of seconds or an unknown tone (no fallback). Caps: 20 marks, 2 to 12 stops in a route, areas 0.1 to 50 km, labels 32 and titles 40 code points, 32 KB a body. Labels and titles lose hidden characters (format, private-use and surrogate characters, line breaks become spaces) and are refused with markup or links; names of places are refused with hidden characters rather than cleaned.

## Decision
With `WALL_MAP_MARKS=on` (needs `WALL_MAP`), `POST /wall/map/marks` puts up to 20 marks on the wall's map and opens it, marked as put up by Jarvis or Claude Code; Claude Code gets `show_on_map` and `clear_map` with its action tools, and Jarvis gets them with `JARVIS_WALL_PAGES=on` when the hub answers the marks route as he starts, with no yes, like `show_cards`. Phil's places are given by name and placed by the hub; public places may be given as coordinates inside the UK.

## Confidence and the case against
Medium. The case against:
- **Another thing Jarvis does on the wall by himself, with his own words on it.** Labels and the title are Claude's text in front of guests; they're short, plain and cleaned, but could still say something odd, and something read in a look-up could steer them.
- **Claude's coordinates can be wrong.** A pin for a station Claude misremembers is drawn where it says. The box catches gross errors only. Patch 221's station data should replace coordinates for stations.
- **His places' positions now reach a screen.** Anyone with a paired screen's token could read them while marks are up. Rounding and the guest rules limit it; a future feature that hands page details to Claude ("what am I looking at?") must never hand over the map's.
- **Name matching is loose on purpose** (any case); two places with names differing only in case would match the first.

## Consequences
Anything with a place can put it on the map through one route. Patch 221 plugs station positions into the `PlaceBook` seam. Anything new that sends positions to Claude, or reads the map page's details for Claude, needs its own decision.
