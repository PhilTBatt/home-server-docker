# 0124. The wall wakes when Phil's phone comes home

- Date: 2026-11-29
- Status: accepted

## Context
Phil asked for "who's home": when his phone joins the home network, the wall wakes from standby (record 0099), and nothing else. Whether a phone is at home is location-like data about Phil, so it gets a record, even though the hub already reads both sources for the network page (record 0101).

## Options considered
How to tell "home":
- **AdGuard's client list**: not enough alone. It has no last-seen time, and with Tailscale's DNS on, the phone's lookups reach AdGuard from its `100.x` address wherever it is.
- **Tailscale's "connected" or last seen**: not chosen. The phone is connected on the train too.
- **A recent lookup from a home network address in AdGuard's query log, or Tailscale's endpoints showing the phone and the server behind the same public address**: chosen. Each is strict search of the log for the phone's addresses and name (`"..."`, 20 entries), and Tailscale's `?fields=all` device list with the existing `devices:core:read` credential. Either one saying home counts.
- **Most recent source wins**, as first asked: not chosen. Only the arrival matters, and Tailscale's verdict is always "now" while connected, so it would always win, and a phone on the home Wi-Fi whose endpoints don't show the shared address would never count.

How the wall hears it:
- **A wake message or a new route**: not chosen.
- **`arrived`, a count in the wall's picture, only with it on**: chosen. A new count is one more sign in `signKey` (`hub/wall-standby.js`), so each screen wakes itself as it already does.

When to look:
- **A timer every minute**: not chosen. It would ask AdGuard and Tailscale all day with no screen on.
- **While a screen reads the picture, at most once a minute, never making the picture wait**: chosen.

## Decision
With `WHO_HOME=on` (off by default, needs `NETWORK_ADGUARD` or `NETWORK_TAILSCALE`) and `HOME_PHONE` naming the phone as the network page does, the hub counts the phone's arrivals (away to home, never the first look, never in bedtime mode; a look where any source that's on can't be read changes nothing unless another says home; away after 15 quiet minutes) and puts the count in the picture. In away mode, which rests at once, a new count wakes the wall for a minute, then it rests again. `HOME_PHONE` is never logged or sent anywhere; the log says only `home: true` or `false`, on a change. No Jarvis or MCP tool: nothing new is shown or said, and `get_network` already reads the sources.

## Confidence and the case against
Medium. Tested with stand-in sources only; no real phone, AdGuard or tailnet here. The case against: a sleeping phone with Tailscale off may make no lookups for 15 minutes, so Phil can count as away while at home and wake the wall when he picks it up (harmless: the wall wakes). Tailscale's endpoints need the server and the phone to share a public IPv4 address; behind carrier-grade NAT at home, or IPv6 only, that half never says home. AdGuard's search may also match a domain spelled like the phone's name; only entries from the phone's address or name are counted.

## Consequences
The hub now works out, every minute a screen is on, whether Phil's phone is at home, and keeps a count of arrivals in memory. Showing that anywhere, telling Jarvis, using it for a mode or a greeting, or keeping it on disk would each need a new record.
