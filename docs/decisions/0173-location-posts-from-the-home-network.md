# 0173. Location posts from the home network too

- Date: 2026-11-30
- Status: accepted

## Context
Record 0163 takes Colota's posts to `POST /location/positions` only over Tailscale: Caddy refuses them off `100.64.0.0/10` and `fd7a:115c:a1e0::/48` on `api.home` and `hub.home`, and the API checks the last `X-Forwarded-For` hop again. At home the phone can reach the server by its home address on Wi-Fi instead, and then every post is refused (403) and only sent later from outside. On 30 Nov Phil chose option A: also accept posts from the home network, the server's own private /24, still https only and still with `LOCATION_TOKEN`. This is security-sensitive: it widens who can reach the route that writes the most sensitive data the hub holds.

## Options considered
How Caddy learns the /24 (it can't work out the server's own network itself):
- **The range written in the Caddyfile**: not chosen. The repo is public and the home network's address stays out of it.
- **Caddy works it out from the interface**: not possible. Caddy runs in its own container on Docker's network and only sees Docker's addresses.
- **`LOCATION_LAN` in the top-level `.env`, like `HUB_HOME`, handed by compose to Caddy and to the API** (chosen). Caddy reads it as `{$LOCATION_LAN:100.64.0.0/10}` on the two positions matchers; compose gives Caddy Tailscale's own range when it's unset or empty, and the Caddyfile has the same default, so with it unset the matchers allow exactly what they did. The API gets the same value and refuses to start unless it's unset or a /24 in 10.x or 192.168.x, which also catches a wrong value Caddy would take.
- **A switch in `api/.env` plus a range in the top-level `.env`**: not chosen. Two settings to keep in step, and Caddy can't read `api/.env`.

Which ranges:
- **Any private range**: not chosen. 172.16.0.0/12 is where Docker puts its own networks, so allowing it could let containers (or Docker's gateway, which stands in for home devices when Docker's userland proxy handles a connection) through. Only 10.x and 192.168.x, exactly one /24.
- **IPv6 home addresses**: not chosen. They change with the router's prefix, and Docker doesn't keep the real IPv6 source for a published port without extra setup.

## Decision
`LOCATION_LAN`, unset by default and only in the top-level `.env`, adds the server's own home /24 to both checks on the positions route: Caddy's `remote_ip` on `api.home` and `hub.home`, and the API's last-hop check (`lanAddress` in `tailnet.ts`). Plain http is still refused by both, and the route still needs `LOCATION_TOKEN`. With it unset everything is as record 0163 left it.

## Confidence and the case against
Medium-high on the rule itself, which is tested against the file and the API; lower on whether Caddy sees the phone's real home address, which depends on how Docker forwards the server's ports and is checked on the server.

The case against:
- **Anyone on the home Wi-Fi can now reach the route.** A guest's phone, a smart plug or a compromised TV could try tokens on it. The token is long and random and only posts positions, and the login guard doesn't slow guesses on this route, though wrong tokens are counted with the rest on the security page. A guest Wi-Fi on its own network keeps guests out of the /24.
- **The server itself is in the /24.** Any process or container on the server's own network (the Beszel agent) reaches Caddy from the home address. They still need the token.
- **It relies on Docker keeping the source address.** If Docker showed home devices as its own gateway, posts from home stay refused (safe, but nothing changes), since 172.16/12 is never allowed.
- **The phone has to reach the server at home at all.** With Tailscale off, `hub.home` doesn't resolve through the router; that needs the server's own name (a separate patch).

## Consequences
- With `LOCATION_LAN` unset nothing changes: the Caddyfile's matchers allow Tailscale only, the API's config has no `lan`, and refusals read "Positions are only taken over Tailscale".
- With it set, a refused post says "Positions are only taken over Tailscale or from the home network". Logs still hold the fixed word `not-tailnet`, never an address.
- Changing it needs Caddy's container recreated (`docker compose up -d caddy`), not a reload.
- A wider range, a second range, IPv6, or taking positions over plain http each need their own decision.
