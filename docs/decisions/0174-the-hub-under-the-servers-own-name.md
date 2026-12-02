# 0174. The hub under the server's own name

- Date: 2026-11-30
- Status: accepted

## Context
Screens on the home network without Tailscale (the Xbox's Edge, Fully Kiosk on the projector) ask the home router for names, and the router can't be changed: it says `hub.home` doesn't exist, but it does answer the server's own short hostname with its home address. So those screens can't open the wall at `https://hub.home/wall.html`. Phil chose to have Caddy answer to the server's own name too, not the bare address. The name is already in `api/.env` as `HUB_HOSTNAME` (patch 110), but Caddy reads only its own environment, and a site address in a Caddyfile can't be empty.

## Options considered
Where Caddy gets the name:
- **Write the name into the Caddyfile**: not chosen. The repo is public and the name is the server's own.
- **Give Caddy `api/.env` as its `env_file`**: not chosen. Caddy would hold every secret the API has.
- **`HUB_HOSTNAME` in the top-level `.env`, which compose reads itself (like `HUB_HOME`), passed into Caddy's environment and read in the Caddyfile as `{$HUB_HOSTNAME}`**: chosen. Caddy gets that one line and nothing else.

What Caddy serves with it unset:
- **A separate Caddyfile snippet written by a script when the name is set**: not chosen. One more file and script to keep in step, and the lab's Caddy and the tests would read a different Caddyfile from the server's.
- **`hub.home` as the default, so the site line names it twice**: not chosen. Whether Caddy accepts the same address twice in one site couldn't be checked here.
- **`hub-hostname-unset.invalid` as the default, in compose (`${HUB_HOSTNAME:-...}`, so an empty line counts as unset) and in the Caddyfile (`{$HUB_HOSTNAME:...}`, for the lab's Caddy, which gets no such line)**: chosen. `.invalid` is reserved and never resolves, so nothing can reach that name.

How the name is served:
- **A site of its own with a copy of the hub's settings**: not chosen. Two copies of the policy and the positions rule would drift.
- **Added to the `https://hub.home` site's address line, plus a plain http site of its own that only redirects to https on the same name**: chosen. The same policy, headers, `/api/` proxy, hidden files, certificate refusal and positions rule apply, from one block. `http://hub.home` is left exactly as it was.

## Decision
With `HUB_HOSTNAME` in the top-level `.env`, Caddy serves the hub's https site under that name as well as `hub.home`, with its own `tls internal` certificate from the same authority, and plain http on that name redirects to https. Without it, Caddy serves what it did, plus a name nobody can resolve.

## Confidence and the case against
High that the API and pages need nothing: every page asks for `/api/...` on its own address, never `api.home`; the login and wall cookies have no domain, so they belong to whichever name set them; and the API checks no host or origin. Medium on Caddy itself: the Caddyfile couldn't be checked with the real Caddy in the workspace, so the guide has Caddy check it on the server before it restarts.

The case against:
- **Every device on the home Wi-Fi can now find the hub by a name.** It could already reach Caddy's ports by the server's address; the name only makes it easy. The login (with `LOGIN_GUARD` and `LOGIN_SESSIONS`), the wall's pairing and the positions rule are the same as on `hub.home`, and the positions rule still refuses posts that don't come over Tailscale.
- **Screens click past a certificate warning**, once per screen and name, since the Xbox and Fully Kiosk can't be told to trust Caddy's authority. Past it the connection is encrypted but the screen can't check it's the server. Telling Fully Kiosk to ignore certificate errors trusts any certificate for any page it opens, so it should open only the wall.
- **A wrong value breaks Caddy for every site.** The name goes into the Caddyfile as text before Caddy reads it, so a value with spaces or braces would stop Caddy starting, or add to its settings. The guide copies it from `api/.env` in small letters, checks it's 1 to 63 of a to z, 0 to 9 and -, as the API does for its own copy, and recreates Caddy only after Caddy has said the file is valid.
- **Two copies of the name** (in `api/.env` and the top-level `.env`); the guide writes the top-level one from `api/.env`, and a later change to one has to be made to the other by hand.
- **Logins and pairings are per name**: a screen paired under the server's name is a separate pairing from one under `hub.home`.

## Consequences
- With `HUB_HOSTNAME` unset or empty in the top-level `.env`, `hub.home`, `api.home` and every other site are served as before.
- The name has no dot, so it can never be another `.home` site's name.
- Serving the hub under any other name, the bare address, or loosening the policy for a screen each need their own decision.
