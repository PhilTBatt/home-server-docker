# 0165. The map of your day

- Date: 2026-11-30
- Status: accepted

## Context
Phil said "yes" to DayMap (design round 9): a hand-drawn map of the whole day with rewind, 1×, 8× and 60×, a strip of what he was doing and a 24-hour scrub bar, built from the trail and places (patch 135), trains, Jarvis's chats (counts), music, games, commits, pages opened and mode changes, kept on the server, with nothing in guest mode. On map tiles he wasn't sure, so Claude's pick (answers, item 16) is no tiles: a hand-drawn trail like the board, tiles left as a later switch. Record 0163 said a route giving coordinates (the day map) or a new reader of the trail needs its own record. This is security-sensitive: it's the first thing that turns the trail into a picture, and the first location-based page on the wall.

## Options considered
How the trail leaves the location module:
- A, **raw coordinates to the page**, drawn in the browser: simplest, but every screen that opens it (the wall's token, which anyone at the screen holds) would carry latitude and longitude.
- B, **a drawing made on the server** (chosen): the API projects the day's fixes (100 m accuracy or better) onto a 1000 by 560 box, fitted to that day's own extent with no origin, no scale and no north arrow given, whole numbers only, at most 800 points, each with its minute of the day and walk, ride or gap. Nothing in any reply is a coordinate. The shape of a commute could still be matched to a real map by someone who knows the area, so it's treated as private anyway.
- C, **map tiles** under the trail: needs an outside tile server (a new connection, and every tile asked reveals the area) or tiles kept on the server. Not built: a later switch with its own decision.

Where it shows:
- `GET /daymap` (the hub's token or a login, never the wall's token or the location token) for the phone, `GET /daymap/summary` for Jarvis and Claude Code (names, times and counts only, no drawing), and the wall's page `daymap` only with `WALL_DAY_MAP` on, as a private page whose details the wall's token reads only while it's open, and never in guest mode. In guest mode every route answers `guest: true` and nothing else.

Claude's picks, each easy to change:
- **Switches**: `DAY_MAP` (off; needs `LOCATION`), `WALL_DAY_MAP` (off; needs `DAY_MAP` and `WALL`; adds `daymap` to the private pages), `DAY_MAP_MUSIC` (off; needs `DAY_MAP` and `SPOTIFY`). Jarvis's `get_day_map` comes with `JARVIS_PLACES` and Claude Code's with `MCP_PLACES`, the same switches as `get_places`, since it carries the same place names. None is a switch chore's.
- **Sources**: the trail and visits (135); legs are walk or ride by speed (7 m/s or more is a ride; the phone's own speed first), standing still and time inside a place aren't legs, and over 20 minutes without a fix is a gap; game sessions from play time (104); commits from the project repos (106); mode changes from today's events feed; and three counts per London hour kept by the day map itself in `api/data/daymap/tally.json` (mode 600, numbers only, 31 days): Jarvis's chats (each time he starts thinking from rest, counted from what he already posts to the wall, never words), wall pages opened, and songs.
- **Songs**: Spotify's Get Recently Played Tracks, which the February 2026 changelog lists as still available (https://developer.spotify.com/documentation/web-api/references/changes/february-2026). It needs the `user-read-recently-played` scope, asked only with `DAY_MAP_MUSIC` on, so Phil signs in to Spotify once more after switching it on. Asked every 20 minutes, one page of 50 after the last song counted; only each song's played time is kept, as a count per hour, never a name.
- **Trains**: shown as ride legs from the trail. Planned against taken trains are patch 137's (commute stats, built in parallel); the day map leaves that slot.
- **The wall plays itself**: full pages take no pointer, so the wall replays the day from just before he first moved to now in its first 12 seconds and then sits at now (1×). Rewind, 1×, 8×, 60× and the scrub bar are the phone's controls. Low power and reduced motion show now at once.

## Decision
With `DAY_MAP=on` (and `LOCATION=on`), the API reads the trail to make a day's drawing, its places, legs, games, commits, modes and hourly counts for today or yesterday, for the hub's token only. The wall shows it only with `WALL_DAY_MAP`, as a private page. Jarvis and Claude Code get names, times and counts through `get_day_map`, behind `JARVIS_PLACES` and `MCP_PLACES`. No coordinate leaves the location module, nothing is shown in guest mode, and nothing new goes off the server except Spotify's recently played, asked only with `DAY_MAP_MUSIC`.

## Confidence and the case against
Medium. The drawing, the strip and the routes are tested against made-up days; nothing was tried with a real phone's trail, real Spotify or a real projector.

The case against:
- **A drawing is still a map.** A day's shape, with place names on it, tells anyone who sees it where he lives and works. The wall's token can read it while the page is open (anyone at the screen can see it anyway), so the page is private, off by default and refused in guest mode; a guest who walks in after it opened sees it for up to two minutes, as with every private page.
- **The walk total gives the drawing a scale.** The drawing itself has no scale, but `totals.walkMetres` (shown as "km on foot") is a real distance along the drawn walk legs, so anyone with both can work out how far apart the places are, which makes the shape easier to match to a real map.
- **The wall's token** is a second token kept in the wall's browser; anyone who copies it can read the day map's details only while the page is open on the wall.
- **Counts reach Anthropic** when Jarvis or Claude Code reads `get_day_map`, with place names and game names, as Phil decided for places.
- **Speed decides train or walk**: a bus, a car or a bike over 7 m/s is a ride, and a slow train in a station is a walk. It's a picture, not a record.
- **The chat count is a guess** from Jarvis's activity: a question that goes straight to speaking (a code word) isn't counted, and a typed one is.

## Consequences
- The phone's Home tab gets a "Your day" card while `DAY_MAP` is on; "show me my day" opens the wall's page with `WALL_DAY_MAP` on.
- Map tiles, a year of day maps (patch 141) and the spoken recap (patch 140) read from here or the summaries; tiles need their own decision.
- Switching `DAY_MAP` off stops the counts; `api/data/daymap/tally.json` stays until deleted by hand.
