# 0101. The network page reads AdGuard and Tailscale

- Date: 2026-11-28
- Status: accepted

## Context
Phil wanted "show me the network": a wall page of the devices at home. The hub had no list of devices. Two things on the server already know about them. AdGuard Home is the ad blocker that answers the home network's DNS (the look-ups that turn names into addresses), so it sees each device that asks it. Tailscale is the private network between Phil's devices, and its API lists every device on it. Neither can be read without a login. AdGuard has no read-only users. Tailscale's API is out on the internet, so reading it is a new outside connection.

## Options considered
Chosen by Phil, 28 Nov:
- **Read both AdGuard and Tailscale**: chosen. "We want all the information we can. Just make it safe."
- **A second AdGuard user just for the hub**, its login in `api/.env`: chosen. Reusing Phil's own login wasn't, so the hub's can be changed or removed on its own. It still has full rights, since AdGuard has no read-only users.
- **A read-only Tailscale trust credential** (an OAuth client) with only the `devices:core:read` scope: chosen. An API key wasn't, since a key has all of its owner's rights. The hub swaps the client id and secret for a short-lived token, and only reads the device list.
- **As much as possible for each device**, top blocked sites included: chosen. "We can always turn them off in guest mode."
- **The page shows in guest mode**, like every page, unless it's put on `WALL_PRIVATE_PAGES`: chosen.
- **A switch for each source, both off**: chosen. With both off nothing changes.

Claude's picks:
- **Guest mode drops the top blocked sites.** Phil said they could be turned off in guest mode; this is Claude's reading of that. In the hub's `guest` mode each device's `topBlocked` is empty. The sites say what's used on a device, so they're the most private part. Names, addresses and counts still show.
- **Reads are kept for 60 seconds**, so several screens, the phone and Jarvis share one read of each source.
- **Devices are joined by address.** A phone on Tailscale that uses AdGuard through the tailnet shows in AdGuard by its `100.x` address, so one shared address makes one device.
- **Counts say what they're over.** Lookups, for the network and for each device, are over AdGuard's own statistics period, read from `GET /control/stats/config` (its `interval`, in milliseconds) and shown on the page as hours. Blocked counts and top sites for each device come from the query log's blocked entries in the last 24 hours, rolling, not since midnight. The hub reads at most 4,000 of them; when it reaches that, the page says the blocked counts are "at least". The log is asked only for blocked entries with its `reason` filter, which needs AdGuard Home v0.107.77 or later; older versions ignore it, so the 4,000 fill with other lookups and the blocked counts come out low.
- **Clients set up by MAC, address range or ClientID show once.** AdGuard's query log names the client each lookup came from, so those entries join it by that name, and its stats by the addresses learnt that way or by its address range.
- **Online comes from Tailscale.** Its connected flag is used when it's there. Without it, a device seen in the last 5 minutes counts as online. A device only AdGuard sees has no online state.
- **Each outside call has 5 seconds and never follows a redirect**, and one source failing never stops the other. Domain names are checked before they're shown, and anything that doesn't look like a plain name is dropped.
- **Secrets stay in `api/.env`.** They're never logged, never in an error, and never sent to the wall. The log has counts only.

## Decision
With `NETWORK_ADGUARD` or `NETWORK_TAILSCALE` on, the hub reads that source's devices, joins them by address, and shows them on the wall's network page and at `GET /network`, for the phone, Jarvis and Claude Code (`get_network`). In guest mode the top blocked sites are left out.

## Confidence and the case against
Medium. The case against:
- The AdGuard login can change AdGuard's settings. If the API were broken into, so could whoever did it: turn off blocking, or change where DNS goes. The hub only ever reads with it, but AdGuard can't make that a rule. Leaving AdGuard out would remove that risk, along with the blocked counts and sites.
- Tailscale is a new outside connection. The API now talks to `api.tailscale.com` and holds a credential for it. The scope is read-only, so a leaked credential could only list devices, but that list is still private: names, addresses and systems.
- Device names and addresses show to guests. A name like a person's phone says who lives here. Dropping the top blocked sites covers the most private part, not all of it. Putting `network` on `WALL_PRIVATE_PAGES` hides the whole page, and only works while the hub is in guest mode.
- "Guest mode drops the sites" is Claude's reading of Phil's words. He may have meant a switch of its own.
- The 5-minute fallback for online is a guess at what counts as online.
- On AdGuard Home older than v0.107.77 the blocked counts are low, since the log can't be asked for blocked entries only. A client set up by MAC address that blocked nothing in the last day can show twice: once by name, once by its address with its lookups.

## Consequences
- The hub can say what's on the network and which sites each device has had blocked most in the last 24 hours.
- It can't tell the Wi-Fi from the booster, since neither source knows. A device that uses neither AdGuard nor Tailscale isn't seen at all.
- A third source, like the router, would need its own switch and its own record.
- Anything else that reads AdGuard should use the same read-only habits, since the login can't enforce them.
