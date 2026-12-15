# 0249. Forwarded headers are believed only from Caddy

- Date: 2026-12-14
- Status: proposed

## Context
Caddy tells the API whether a request came over https and which device sent it, in `X-Forwarded-Proto`, `X-Forwarded-For` and `X-Forwarded-Host`. The API was built with Fastify's `trustProxy: true`, which believes those headers from whoever sends them. A review found that this lets a container on the API's Docker network write them itself, which gets past `LOGIN_GUARD`'s https rule (logins and wall pairing), the game's https rule, and the location route's two checks (https, and a Tailscale address). Each still needs its token.

What I read before building:

- **Who can reach the API's port.** The API publishes no port. In `docker-compose.yaml` it's on two networks, `default` and `jarvis`. On `default` are every service with no `networks:` of its own (AdGuard, Homepage, Kuma, Caddy, Jellyfin, qBittorrent, Prowlarr, Sonarr, Radarr, Byparr, Seerr, Beszel, and the MCP server when it runs); on `jarvis` is Jarvis. The speech and ears containers are on closed networks of their own and can't. Nothing outside the server can, except through Caddy.
- **Where Caddy's requests come from.** Caddy is on `default` only, so its requests to `api:3000` come from its one address there, and that's the address the name `caddy` has for the API. I couldn't run Docker here to see it; the steps file checks it on the server before anything depends on it.
- **How the server's own scripts reach the API.** Through Caddy: `host/hub-get.sh`, `hub-post.sh`, `hub-session.sh` and the lockdown checks in the other scripts all ask `http://localhost` with `Host: api.home`. Jarvis and the MCP server ask `http://api:3000` directly, with a token and no forwarded headers. The API's healthcheck asks `127.0.0.1:3000` from inside its own container, the same way.
- **What reads the headers.** `request.protocol` (logins, wall pairing, the game, positions, Claude's pages at `sandbox.home`), `request.ip` (only the request log's `remoteAddress`), and one place that reads `X-Forwarded-For` itself, not through Fastify: `location/tailnet.ts`. So a fix that only changed Fastify's setting would have left the location route's Tailscale check open.
- **The login pause isn't per address.** After 10 wrong tokens in a minute every login is refused, with one count for all devices (record 0083). So nothing about it changes here, whichever address the API sees.
- **Fastify 5.12.8** asks its trust function about the socket's address before believing `X-Forwarded-Proto` and `X-Forwarded-Host`, as well as for `request.ip` (I read `lib/request.js` in the installed package). The function can't wait for anything.

## Options considered
- **Leave it:** defensible, since a token is needed and every container on those networks is one Phil chose to run. Not chosen: those containers are other people's images that update themselves, and the https and Tailscale rules exist exactly so a token alone isn't enough.
- **Look `caddy` up once when the API starts, and trust that address:** not chosen. Caddy's address can change when its container is made again while the API keeps running. The API would then quietly stop believing Caddy: with `LOGIN_GUARD=on` every login would be refused as plain http until the API was restarted, with nothing to say why.
- **A network for Caddy and the API alone, and trust its subnet:** not chosen tonight. It's a change to `docker-compose.yaml` (a fixed subnet, two services moved), which Phil tries by hand one at a time, and it's the stronger fix only if nothing else ever joins that network. It could still be done later, and this setting would then be unnecessary but harmless.
- **A secret header Caddy adds and the API checks:** not chosen. One more secret, in the Caddyfile's environment and the API's, for what an address check does without one.
- **Look the name up, keep the answer a few seconds, and look again before judging a request when the answer is old:** chosen. A first hook, which can wait, runs before anything reads the headers. For a request carrying any forwarded header it makes sure the answer is at most 5 seconds old (waiting a second at most for the look-up), and if the request didn't come from that address it deletes the headers. Fastify's own trust function asks the same answer. A request with no forwarded headers, which is every call from Jarvis, the MCP server and the healthcheck, never causes a look-up.
- **When the look-up fails, keep the last address:** not chosen. A name with no address means Caddy's container is gone, and Docker hands a freed address to the next container that starts. Trusting nobody is the safe reading; nothing comes through Caddy while it's gone anyway.
- **Delete the headers, or only tell Fastify not to trust them:** both. Deleting covers `location/tailnet.ts` and any later code that reads a header itself; the trust function covers the one log line Fastify writes before any hook runs.
- **No switch, as a plain fix:** not chosen. If the name didn't resolve on the server, or Caddy's requests arrived from another address than the name has, Phil couldn't log in with `LOGIN_GUARD=on`, and I can't run Docker here to rule that out.
- **An on/off switch with `caddy` fixed in the code:** not chosen, narrowly. A name in `api/.env` says what is trusted where Phil can read it, and costs nothing more. Words that look like a switch (`on`, `off`, `true` and the like) are refused, so a slip can't become a name that never resolves.

## Decision
`TRUSTED_PROXY` in `api/.env`, unset unless set. Unset, the API believes forwarded headers from anyone, as before. Set to `caddy`, it believes them only from the address that name has on Docker's network, looked up again whenever the last answer is more than 5 seconds old, and drops them from every other sender before anything reads them.

## Confidence and the case against
High that the code does what it says: the tests run the real app with requests from a trusted and an untrusted address, over `inject` and over a real connection. Medium that it's right first time on the server, since the two facts it rests on (the name resolves from inside the API's container, and Caddy's requests come from that address) are read from the compose file and not seen running. That's why it's a setting with a check and a one-line way back.

The strongest case against: it adds a moving part (a look-up, a short memory, a hook on every request) to close a gap that needs a hostile container which already holds a token. If Docker's name service ever stalls, requests through Caddy wait up to a second each time the answer goes stale and logins are refused until it answers. The separate network does the same job with no code at all.

## Consequences
- With it right: nothing looks different. The log has `"proxy":{"addresses":1}` when the address is first found and each time it changes.
- With it wrong: with `LOGIN_GUARD=on`, logins and wall pairing are refused as plain http; the game's runs and positions are refused; Claude's pages at `sandbox.home` aren't served; the request log has Caddy's address for every device. Devices already logged in and everything using a token in a header keep working, so the hub stays usable while it's put right. The log says `"proxy":{"addresses":0}` or `"proxy":{"ignored":N}`.
- For up to 5 seconds after Caddy's container is made again, a request through it can be judged against the old address and refused. Caddy is restarting for most of that time anyway.
- The first request after the API starts is logged with Caddy's address, since Fastify writes that line before the first look-up.
- New code that reads a forwarded header directly is safe only while the hook runs first and the header is on its list. CLAUDE.md says so.
- Not covered: a container able to take Caddy's address on the same network (it would need `NET_ADMIN` or to be started in Caddy's place), and anything a container can do with a token and no forwarded headers, which is everything a token allows.
