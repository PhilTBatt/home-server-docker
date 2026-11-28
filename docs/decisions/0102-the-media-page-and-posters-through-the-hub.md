# 0102. The media page, and posters through the hub

- Date: 2026-11-28
- Status: accepted

## Context
Phil asked "what's new to watch?": a wall page with Jellyfin's newest and what's playing, Sonarr's and Radarr's calendars, qBittorrent's downloads and Seerr's requests, "really insane and handy and cool to look at". The hub already reads Jellyfin and qBittorrent with keys it has. Sonarr, Radarr and Seerr need keys of their own. A page of films and series wants posters, but the wall loads nothing from outside the hub (its content security policy), and the posters live in those services on the LAN.

## Options considered
Chosen by Phil, 28 Nov:
- **All five sources, each with its own switch, all off**: chosen. With all off nothing changes.
- **Sonarr, Radarr and Seerr keys in `api/.env`**, with addresses inside Docker's network: chosen.
- **Posters fetched by the hub from Jellyfin, Sonarr and Radarr and served to the wall through the API**: chosen. Loading them from TMDB or another site wasn't, since the wall loads nothing from outside, and pointing the wall straight at the services wasn't, since that would put their keys or their own pages in front of the screen.
- **As much as possible, and the page shows in guest mode**, like every page unless it's on `WALL_PRIVATE_PAGES`: chosen.
- **Requests by voice through Seerr**: chosen, in its own record (0103).

Claude's picks:
- **A poster is known by an opaque id**, `jellyfin-item-<32 hex>`, `sonarr-series-<number>` or `radarr-movie-<number>`, and the poster route takes that pattern and nothing else, for a source that's switched on. No address, path or query from the screen ever reaches a source.
- **The wall's token reads the posters and nothing else of the media page's routes.** `GET /media/poster/:id` is added to `wallReads`, since a screen's `<img>` has only the wall's cookie. `GET /media` stays the hub's token's; the wall gets the page through its page details, only while it's open.
- **Only raster pictures**: the hub takes JPEG, PNG, WebP, GIF or AVIF of at most 2 MB, and refuses SVG, which can carry script, even though it starts `image/`. Each poster goes out with `nosniff`, a sandbox content security policy and an hour's private cache.
- **Posters are kept in memory**, up to 200 or 30 MB, for an hour, least recently used dropped first, and a poster a source didn't give is remembered for a minute so a screen can't make the hub ask again and again. Nothing is written to disk.
- **The page is kept 60 seconds** for every screen, the phone, Jarvis and Claude Code. Each call has 5 seconds, never follows a redirect and reads at most 8 MB, and one source failing never stops another.
- **Every item is checked on its own.** One odd field drops that item and is counted in the log; the page still comes. Every text from a source is tidied of hidden characters and cut to 80 UTF-16 units (40 for who's watching, the device and who asked) without splitting a surrogate pair, since names are set by people.
- **Every reason is fixed wording**, at most 80 plain characters, never a key or a raw reply; anything else shows "couldn't check".
- **Time windows are said as they are**: "the next 7 days from now" for the calendars, and the newest things added with no window claimed.
- **Logs have each source's state and counts only**, never a title, a name or a key.

## Decision
With any of `MEDIA_JELLYFIN`, `MEDIA_SONARR`, `MEDIA_RADARR`, `MEDIA_QBIT` or `MEDIA_SEERR` on, the hub reads those sources, builds one media page and serves it at `GET /media` (hub's token) and as the wall's `media` page's details while it's open, with posters through `GET /media/poster/:id`, the one media route the wall's token reads.

## Confidence and the case against
Medium-high. The case against:
- The wall's token now reaches the LAN's media services, indirectly. Anyone at a paired screen can make the hub fetch any poster by id from a source that's on. The id pattern, the image-only rule, the size cap and the miss memory keep that narrow, but it's still a new way in for the wall's token; restricting ids to ones the page has shown would be tighter, and was left out because a screen can hold a page longer than the hub keeps it.
- Who's watching and who asked show to guests. Those are names people set. Putting `media` on `WALL_PRIVATE_PAGES` hides the page, but only while the hub is in guest mode.
- Three more keys live in `api/.env`. Sonarr's and Radarr's keys have full rights in those apps: the hub only reads with them, but the apps can't make that a rule.
- Keeping posters in memory costs up to 30 MB of the API's memory on an 8 GB server.

## Consequences
- The wall can show what's on, what's new and what's coming, with pictures, without loading anything from outside.
- Another source, or anything that changes something in one of these services other than a Seerr request (record 0103), needs its own switch and its own record.
- Anything else that wants a picture from the LAN should go through the same kind of id-only route.
