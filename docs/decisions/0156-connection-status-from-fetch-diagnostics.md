# 0156. The connections page sees every outside call through fetch's diagnostics channels

- Date: 2026-11-30
- Status: accepted (Phil, 8 Dec 2026)

## Context
Patch 128 adds a connections page: for each outside account and service the hub talks to (Steam, OpenXBL, Google, GitHub, Spotify, the train times, the forecast, eBay, ntfy, Healthchecks, Tailscale and the rest), is it working, its last success and failure, how much of its limit is used, whether its key is near expiry, and which switch it's behind. Never the keys. Each of those modules calls out on its own, many with a key in a header or the address, and patches 116, 126 and 127 are adding more connections at the same time. The recorder sits next to every call that carries a key, so how it hears about calls is security-sensitive.

## Options considered
- **Listen to Node's own diagnostics channels for `fetch`** (`undici:request:create`, `undici:request:headers`, `undici:request:error`): chosen (Claude's pick). They're Node's documented way to observe requests; a subscriber can only read, never change a request. Every module already uses the built-in `fetch`, so nothing in them changes, and a new connection is one line in a list.
- **Hand each module a wrapped `fetch`** (most readers already take `fetcher`): not chosen. It needs a change at every place a reader is made, misses the ones that call `fetch` directly (ntfy, Healthchecks, eBay, the deals feed), and each parallel patch would need its own wiring, which is what the brief asked to avoid.
- **Replace `globalThis.fetch` with a wrapper**: rejected. It would sit in the path of every request, with the request's address and headers in hand, and could change or break them.
- **Have each module report its own outcome** (`note(id, outcome)`): kept only for a module that doesn't use `fetch`; none does today.

## Decision
With `CONNECTIONS=on` (off by default), `server.ts` subscribes once to the three channels. From each request the subscriber takes the origin's host only, never the path, query, headers or body, and matches it to `connectionList` in `api/src/modules/connections/list.ts`. Per connection it keeps in memory only counts, times, a fixed reason word, the last HTTP status number and, for a limit, recent call times. Outside hosts not on the list are only counted. `GET /connections` (hub token only), `get_connections` and the wall's page (also needs `WALL_PREACT=on`, nothing in guest mode) read it; expiry comes from the expiry list by name, as days left only.

## Confidence and the case against
Fairly confident: the channels were checked in this workspace on Node 22 with a real `fetch` against a local server, and tests cover the request, the answer, a timeout, an unreachable host, an abort and late events for a finished request. Node 26's built-in `fetch` is the same undici, but the channel names weren't checked on Node 26 itself.

The case against:
- **It sees every outside request.** The subscriber is handed the whole request object, key-bearing headers included, even though it reads only the origin. A later change that read more would see keys. The rule is in `CLAUDE.md`, and the tests check that a key in a path or header never reaches what's kept.
- **It depends on Node internals staying put.** The channel names are documented by undici, but if a Node release renamed them the page would go quiet (every connection "Not asked yet") rather than fail loudly. `status.test.ts` makes a real `fetch` through the channels, so the tests would catch it on the next run.
- **Memory only.** A restart forgets everything, so "Not asked yet" right after a restart says nothing about the service, and the OpenXBL count can be lower than the Xbox reader's own budget, which is kept on disk.
- **A redirect counts as a failure,** since no module follows one; a module that did would show "an answer the hub didn't expect".

## Consequences
- Adding a connection is one line in `connectionList`; `list.test.ts` fails while any `https://` host in the API's code isn't listed, or when two lines' hosts overlap.
- Keeping anything more from a request (its path, a header, an error's words) or writing any of it to disk needs its own record.
- The connections page gives no key, no address and no way to change a connection; adding a test call or a reconnect button needs its own decision.
