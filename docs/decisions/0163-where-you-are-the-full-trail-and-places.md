# 0163. Where you are: the full trail and places

- Date: 2026-11-30
- Status: accepted

## Context
Phil wants the hub to know where he is: "The hub may as well [store] the full trail. I [want] full usage. It already has everything else." (29 Nov). It's the most sensitive thing the hub will hold: where he lives and works, where he goes, and when the house is empty. On 29 Nov he set the rules: it stays on the server, logs hold counts only, place names and coordinates live in a server file and never in the public repo, the location route is reachable over Tailscale only, nothing location-based on the wall in guest mode, backups through restic, and Jarvis and Claude Code's MCP tool get place names and times only, never coordinates, each behind its own switch. On 30 Nov (answers, item 14) he chose Colota as the stop-gap phone app until his own app's location part, posting with a bearer token, the raw trail kept 90 days and day summaries kept. This is security-sensitive.

## Options considered
Chosen by Phil:
- **Colota** (option B), over OwnTracks: it posts JSON to any server with a bearer token (https://colota.app/docs/configuration/authentication/).
- **The raw trail for 90 days, summaries kept.**

How "Tailscale only" is enforced (Claude's pick):
- A, **Caddy alone**, matching `remote_ip`: Caddy sees the real address of whoever connected, but a request that reaches the API without Caddy (another container on its network) would skip it.
- B, **the API alone**, reading the forwarded address: Fastify's `trustProxy` makes `request.ip` the *first* `X-Forwarded-For` address, which is whatever the sender wrote if a proxy appends; a LAN device could write `100.64.0.2` itself.
- C, **both** (chosen): Caddy refuses `/location/positions` off `100.64.0.0/10` and `fd7a:115c:a1e0::/48` by its own `remote_ip`, and the API believes only the *last* `X-Forwarded-For` hop, the one the nearest proxy (Caddy) wrote, whatever earlier hops say. Caddy trusts no proxy (no `trusted_proxies`), so it doesn't pass on a device's own header anyway (https://caddyserver.com/docs/caddyfile/directives/reverse_proxy). No header at all is refused.

Claude's picks, each easy to change:
- **A token of its own**, `LOCATION_TOKEN`, like `WALL_TOKEN` (records 0083 and 0107 keep the hub's token off devices): it opens `POST /location/positions` only, as a Bearer header, never a cookie, and reads nothing. A lost phone's token can only add positions, never read where he's been. Patch 59's per-device logins are for browsers (a cookie from a typed token); Colota sends a header, so a scoped token is the same idea for an app.
- **Reading routes aren't tailnet-only**: `GET /location` and `GET /location/places` take the hub's token or a login from anywhere, as every route does, since Jarvis reaches the API directly (not through Caddy) and they hold names and times only. No route gives a coordinate at all.
- **200 for any readable post**: Colota retries every answer outside 200 to 299 forever (https://colota.app/docs/api-reference/), so a position the hub ignores (too old, too far ahead, out of range, a geofence transition) is counted and answered 200; only a body that isn't a position or a list of up to 500 is a 400.
- **What's kept per position**: time, latitude and longitude (6 places, about 10 cm), accuracy, and height, speed and heading when sent. Never the battery, Colota's custom fields or its geofence names (`inregions`, `desc`).
- **Hysteresis**: positions decide places only at 100 m accuracy or better; arriving takes two inside the circle (150 m unless set, 25 to 5000) a minute apart; leaving takes two a minute apart beyond the circle plus a margin (half the radius, at least 50 m), after taking off the position's own doubt. Older positions than the last one counted are kept but move nothing.
- **Events with no details**, `place.arrived` and `place.left`, for Phil only: `get_events` reaches Jarvis and Claude Code without the places switches, and the diary counts kinds into the brain, so an event never says which place.
- **The switches**: `LOCATION` (off), `LOCATION_HOME` (off; the place `home` counts for who's home and stops the leave-now nudge, fresh changes only, arrivals never counted in guest mode or bedtime), `MCP_PLACES` (off; read by `host/hub-mcp.sh` for Claude Code) and `JARVIS_PLACES` (off; Jarvis passes `MCP_PLACES` to his own MCP server only with it on). None is a switch chore's.
- **Claude Code asks** before `get_places` (not allowed ahead), and `.claude/settings.json` denies reading `api/data/location`. A Bash `cat` of those files isn't denied, but no Bash command is allowed ahead, so Claude Code asks first.
- **Out of order and re-sent**: Colota sends up to ten at once and moves a refused position to the back of its queue. A position older than the newest counted, from today or yesterday, replays that day's trail in time order from where he was when the day began (kept in `state.json`); a change already posted isn't posted again. Older ones are kept and counted but change nothing. An exact re-send (a time already in the day's trail) is skipped.
- **https only**: Caddy refuses the positions path on plain http, and the API checks `X-Forwarded-Proto`, so the token is never taken in the clear.
- **Pruning whatever the switch**: old trail days are removed hourly even with `LOCATION` off, so a trail left behind doesn't outlive `LOCATION_KEEP_DAYS`.
- **Pruning** every hour and at start; summaries kept up to 10 years.

## Decision
With `LOCATION=on`, the API takes positions at `POST /location/positions` with `LOCATION_TOKEN`, only from Tailscale addresses (checked by Caddy and again by the API), keeps the full trail in `api/data/location` (mode 600) for `LOCATION_KEEP_DAYS` (90) and day summaries for good, turns positions into Phil's named places from his own server file, and posts arriving and leaving to the events feed without saying where. Names and times reach Jarvis and Claude Code only behind `JARVIS_PLACES` and `MCP_PLACES`; coordinates never leave the server.

## Confidence and the case against
Medium. The rules are tested against stand-ins; Colota's format comes from its own docs (checked 30 Nov 2026), not a real post.

The case against:
- **The trail is a map of his life.** Anyone who reads `api/data/location` or a backup with its password knows where he lives and works and when he's out. It's on one server's disk in plain JSON (only the backups are encrypted). Removed days stay in restic's older snapshots for up to about 6 months.
- **"Tailscale only" rests on Docker keeping the real source address** when it forwards Caddy's published ports. With Docker's usual iptables rules it does; if the userland proxy handled the traffic, every address would look like Docker's own and every post would be refused (safe, but nothing works). Checked on the server in the steps, not here.
- **At home, the phone may reach the hub over Wi-Fi rather than Tailscale**, depending on how `hub.home` resolves and whether the server's subnet is routed through the tailnet. Then posts at home are refused until the phone leaves (Colota keeps them and sends them later), and arriving home is late. The steps check which way it goes.
- **A container on the API's network** could write a tailnet `X-Forwarded-For` itself; it would still need `LOCATION_TOKEN`, and could only add positions.
- **The token sits in Colota**, encrypted on the phone; anyone with the phone unlocked could post false positions (false arrivals, a stopped nudge), never read them.
- **Place names reach Anthropic** whenever Jarvis or Claude Code reads them, as Phil decided, behind their switches.

## Consequences
- The hub knows his places and his day's visits, and keeps the trail the day map (patch 139) and his year (patch 141) will need. A route that gives coordinates, a new reader of the trail, or anything that sends it off the server needs its own record.
- Colota is set up once on the Pixel, with the token typed in.
- Switching `LOCATION` off stops taking positions; trail days still go after `LOCATION_KEEP_DAYS`, and the rest stays until deleted by hand (`rm -r api/data/location` for all of it).
