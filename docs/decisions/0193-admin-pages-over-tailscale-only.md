# 0193. The admin pages can be reached over Tailscale only

- Date: 2026-12-02
- Status: accepted (behind `ADMIN_REACH`, `lan` by default; Phil said yes)

## Context
The 30 Nov security review found the admin pages (AdGuard, Uptime Kuma, Sonarr, Radarr, Prowlarr, qBittorrent, Beszel and Homepage) are plain `http` only, on the Wi-Fi guests share (EDGE-1), and that Homepage has no login at all (EDGE-4). A guest could reach every login page, and a password typed at home crosses the air unencrypted. An AdGuard session controls the house's DNS; a qBittorrent one can run a program in its container. Phil says the server can't be reached over the Wi-Fi alone at the moment; this keeps the admin pages that way if it changes.

## Options considered
- **Caddy answers the admin names only to Tailscale's addresses** (the review's pick): chosen. The house devices that need the LAN (the TV for Jellyfin and Seerr, the wall, the phone page) don't use these names.
- **`tls internal` on every admin site**: not chosen alone. Guests could still reach every login page, and the TV and Xbox can't trust the hub's own certificate authority.
- **A guest Wi-Fi network on the router**: the review's other half, and still worth doing; it's a router setting, not code, and which router there is isn't known.
- **Caddy's `basic_auth` on Homepage**: not chosen; another password over plain `http`.

## Decision
Two snippets at the top of `caddy/Caddyfile`, `admin_lan` (every address may) and `admin_tailnet` (only `100.64.0.0/10` and `fd7a:115c:a1e0::/48`, else a 403), and each of the eight admin sites imports `admin_{$ADMIN_REACH:lan}`. Caddy fills in `{$ADMIN_REACH}` before it reads the file, with `lan` when it's unset (<https://caddyserver.com/docs/caddyfile/concepts>, "Environment variables"); compose passes the top-level `.env`'s value. The guard reads the connection's own address, the way `api.home`'s positions guard already does, so a forged `X-Forwarded-For` doesn't count. AdGuard pointing the eight names at the server's Tailscale address is a step, not code.

## Confidence and the case against
Medium-high. The snippet is the review's, which it ran in Caddy 2.11.2. After the move onto 176, Caddy 2.10.2's `caddy adapt` was run on the whole file: unset and `lan` give the eight admin sites a guard that refuses nobody and leave every other site as it was (`sandbox.home` and the `HUB_HOSTNAME` site included), `tailnet` gives the eight the 403, and any other value stops Caddy with `File to import not found`. The server's Caddy wasn't run, so the steps still validate the file with Caddy's own image before switching. That Docker keeps a Tailscale client's address when it forwards to Caddy is what `api.home`'s positions guard already relies on. The case against: an admin page at home now needs Tailscale on, and a typo in `ADMIN_REACH` stops Caddy, taking every page down until it's fixed.

## Consequences
- Uptime Kuma monitors that use an admin name need the container's name instead (a step).
- `http://api.home` still answers the whole LAN in plain text (EDGE-9); nothing sends a token there today, and that's left for later.
- Homepage's "now playing" stays on; the review suggested turning it off, which is a separate change.
