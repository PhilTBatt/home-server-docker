# 0182. Jarvis's own token, and knowing who's asking

- Date: 2026-12-01
- Status: accepted (Phil, 8 Dec 2026)

## Context
Jarvis and Claude Code's MCP server both reach the API with `API_TOKEN`, so the hub can't tell which of them is asking. The wall's cards, next, need to: a card says who sent it, and an answer goes back only to its sender. Phil: "we can add a second token. effort but good in the long run". It's security-sensitive: a new credential that opens everything `API_TOKEN` opens.

## Options considered
- **One token per caller** (`JARVIS_API_TOKEN` beside `API_TOKEN`, each with the same reach, the hub marking each request with whose token it was): chosen. The hub works out who's asking from the key itself, so nothing a caller writes can claim to be someone else, and either key can be changed without touching the other.
- **A scoped token for Jarvis** (only the routes his tools use): not chosen yet. It's the stronger lock, since a leaked Jarvis token would open less, but his tools reach almost every read route and a good many actions through the MCP server, so the list would be long, would need changing with every new tool, and a route left off would quietly break him. It can come later on top of this, now that the hub knows which requests are his.
- **Trusting a `from` field in the request** (one token, the caller saying who it is): not chosen. Anyone holding `API_TOKEN` could write `"from": "jarvis"`, so the wall would show and answer on a claim, not a key.
- **The wall's token or a login cookie for Jarvis**: not chosen. The wall's token only reads, and a cookie is for a browser.

## Decision
An optional `JARVIS_API_TOKEN` in `api/.env`: 32 to 200 printable characters, different from `API_TOKEN`, `WALL_TOKEN`, `DECKBUILDER_TOKEN` and `LOCATION_TOKEN`, or the API won't start. The auth hook takes it as a Bearer header only, with `API_TOKEN`'s reach, and never as the `hub_token` cookie, the wall's cookie or at `POST /auth/login`. Every request the hook lets in gets `request.caller`: `hub`, `jarvis`, `login` (the `hub_token` or `hub_session` cookie), `wall`, `deckbuilder`, `location`, or `none` on the routes that need no token. `host/jarvis.sh` hands Jarvis `JARVIS_API_TOKEN` as his `API_TOKEN` when it's set, without printing it, so his code doesn't change. The security page's Keys card says when it's set. Unset, everything is as before.

## Confidence and the case against
High that unset changes nothing and that the token is only ever taken as a Bearer header; medium that one token per caller is right for the long run rather than a scoped one.

The case against:
- **Two keys to everything instead of one.** Either leaking is as bad as `API_TOKEN` leaking, and there are now two lines to keep secret. A scoped token would be safer, and is the natural next step.
- **Jarvis's container gets a different key from Claude Code's, but the same reach**, so this tells the hub who's asking; it doesn't stop Jarvis doing anything he could do before.
- **A caller is only as true as the key**: whoever holds Jarvis's token is "jarvis" to the hub. The wall must treat it as "sent with Jarvis's token", never proof it was Jarvis himself.
- **The same token copied into both lines would make Jarvis "hub"** (`API_TOKEN` is checked first); that's refused at start.
- **`host/jarvis.sh` reads the line as it's written** (`JARVIS_API_TOKEN=` at the start of the line); a line Docker reads differently (quoted, or with spaces before it) would leave Jarvis on `API_TOKEN`, which still works, as `hub`.

## Consequences
- The wall's cards can say who sent one and answer only that sender.
- A scoped Jarvis token, or a token per Claude Code session, can build on `request.caller` later, each with its own decision.
- Anything new that lets a request in must set its own caller; a caller is never taken from a request's body or headers.
