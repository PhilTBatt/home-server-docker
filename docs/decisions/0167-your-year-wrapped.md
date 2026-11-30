# 0167. Your year, wrapped

- Date: 2026-11-30
- Status: accepted

## Context
Phil picked "your year, wrapped" on 29 Nov (part 3, item 111, now patch 141): a wall and app page with trains taken, games played, commits, songs and places, from a year of day maps and logs, "built early with whatever data exists, so it fills up as the year goes". The two questions in the brief (what goes in it, and when it appears) weren't answered on 30 Nov, so Claude picked, behind one switch that's off. It's security-sensitive because it puts a year of place names and distance on the wall and into Jarvis's and Claude Code's chats, and because record 0163 says a new reader of the location data needs its own decision.

## Options considered
Where the numbers come from:
- A, **a new store of its own**, written each night: would keep a year even after the sources forget, but it's a second copy of personal data with its own retention and forget story.
- B, **read the modules' own readers each time** (chosen): play time's sessions (`PlayTime.year`), location's day summaries (`Location.year`) and the GitHub page's weekly counts (`GithubRead.year`). Nothing new on disk; it shows only what the hub already keeps, and forgets when they do.

Places on the wall:
- A, **never** (as patch 135 chose for its own pages): the page would have no places.
- B, **on the private page, never in guest mode** (chosen): Phil's rule (29 Nov) is "nothing location-based on the wall in guest mode". `WRAPPED=on` always makes `wrapped` private, and even its details in guest mode are only the year.

Places for Jarvis and Claude Code:
- A, **always in `get_wrapped`**: would give place names without the places switches.
- B, **only with `MCP_PLACES` or `JARVIS_PLACES`** (chosen): `GET /wrapped` leaves places out unless asked with `places=on`, and the MCP server asks that only with its places switch on. The default is the safe one, so a reader that forgets the flag gets no names. In guest mode `GET /wrapped` leaves places out even with `places=on`.

Claude's picks, each easy to change:
- **What goes in**: games (minutes, sessions, days, top five, longest session, best week), places (days with positions, distance, how many places, top six, home left out), commits (total, days, longest run, best day), and month-by-month bars. Trains, songs and Jarvis chats are shown as "not kept yet": the hub keeps no journeys (patch 137 will), no listening history (Spotify's recently played isn't stored) and no chat counts.
- **When it appears**: only when asked ("show me my year", the app's Home card). Never by itself. From 1 to 14 January it shows the year just gone.
- **Only this year or last** can be asked for, since nothing older is kept.
- **Home is left out** of the places: it would top every list, and it's the most sensitive name.

## Decision
With `WRAPPED=on`, `GET /wrapped` adds up the year from play time, location's day summaries and GitHub's weekly counts, each only while its own switch is on, reading their readers each time and storing nothing. The wall's "Your year" page is always private; the app's card asks with `places=on`; `get_wrapped` gives place names only behind `MCP_PLACES` or `JARVIS_PLACES`. No coordinate, raw trail point or home visit ever leaves the module.

## Confidence and the case against
Medium-high for the sums (tested against made-up years); medium for usefulness until more sources are kept.

The case against:
- **A year of where he goes, on the wall.** Anyone in the room outside guest mode sees his most visited places and how far he travelled. Guest mode is a switch Phil sets; if he forgets it, the page is visible. Keeping places off the wall entirely would be safer.
- **Place names reach Anthropic** whenever Jarvis or Claude Code reads `get_wrapped` with the places switch on, as with `get_places` (record 0163).
- **It isn't a full year yet**: play time keeps 366 days, GitHub's counts about 52 weeks and location started with patch 135, so early January and anything before 30 Nov 2026 is thin or missing. The page says what it covers rather than guessing.
- **Game names** come from Steam and Xbox and are shown as they are (already tidied by those modules).

## Consequences
- Adding a source (trains from patch 137, songs, Jarvis chats) is a reader in `WrappedSources` and its id out of `waitingSources`; a new source that holds personal data needs its own record if it adds a new reader of private data.
- Switching `WRAPPED` off removes the route, the page and the card; nothing to delete.
