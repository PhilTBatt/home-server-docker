# 0106. Kuma's monitors and a count of waiting updates

- Date: 2026-11-29
- Status: accepted

## Context
The health page has an Uptime Kuma card, but the hub doesn't read Kuma: the card only points at `uptime.home`. Kuma already checks the sites and services Phil cares about, and it can publish a status page, which anyone who can reach it may read without a login. The security page says nothing about the server's own updates, though waiting security updates and a needed restart are the most ordinary thing on a home server that needs a look.

Beszel (record 0105) has a count of waiting updates, but its agent skips that check when it runs inside a container (`newPackageUpdatesManager` returns nothing when `/.dockerenv` exists), and Phil's agent runs in one, so `get_containers`'s `updates` is always empty here.

## Options considered
Chosen by Phil:
- **The health page reads Kuma's published status page, with no key**: chosen (queue item 58, the data-sources plan). The hub never gets a Kuma login or API key.
- **The security page shows how many updates are waiting**: chosen.
- **Every new source readable by the hub, Jarvis and Claude Code**, behind its switch: chosen. `GET /monitors` and `get_monitors`; `GET /updates` and `get_updates`.
- **Off by default**: chosen. With `HEALTH_KUMA` and `SECURITY_UPDATES` off the pages, the routes, Jarvis and the MCP server are as they were, apart from the new tools existing.

For the count of updates, Claude's pick among:
- **Beszel's count**: not chosen. It's skipped inside a container, and running Beszel's agent on the host instead would undo record 0088's pinned, contained agent.
- **update-notifier's file** (`/var/lib/update-notifier/updates-available`): not chosen. It comes from `update-notifier-common`, which wasn't checked to be on the server's Ubuntu 26.04, and its file is words meant for the login message, not something to read reliably.
- **A chore in the chores runner** (`host/runner.sh`, record 0073): not chosen. The runner runs as Phil's user, not root, and only when asked; counting updates is a job on a clock.
- **A host timer that simulates an upgrade**: chosen. A small script run hourly by systemd as root writes the count to `/var/lib/home-hub/updates.json`, which the API already mounts read-only.

Claude's picks, each easy to change:
- **The settings**: `HEALTH_KUMA` (`off` or `on`), `KUMA_URL` (`http://kuma:3001` unless set), `KUMA_STATUS_PAGE` (the status page's slug, needed while on), and `SECURITY_UPDATES` (`off` or `on`).
- **A monitor's state is its newest heartbeat's.** With no heartbeat it's unknown, which needs a look, and so is one whose newest heartbeat is over 2 hours old or has no readable time (paused, or a very long interval): Kuma's public JSON has no sign that a monitor is paused, and a paused one keeps its last beat. Kuma reports a 24-hour uptime of 0 for a monitor with no beats in that time, so the card's average leaves out unknown monitors. Maintenance counts as fine. The card is a problem when a monitor is down, needs a look when one is pending or unknown, and counts once in the headline.
- **A pinned incident's title replaces the card's note**, cut to fit, since it's what Phil wrote for that moment.
- **Kuma reads are kept 60 seconds**, on top of Kuma's own caching (the page's title, monitor list and incidents for 5 minutes, the heartbeats for 1 minute), so a state can be two minutes old, and a page change up to six.
- **The timer only simulates**: `apt-get -s dist-upgrade` with `LC_ALL=C`, every hour (up to 5 minutes later, at random, 5 minutes after boot and once after a missed run). It never runs `apt-get update`, which Ubuntu's `apt-daily` already does, and never installs anything.
- **Security updates are counted as Beszel counts them**: a package being upgraded whose archive includes `-security`.
- **Whether `/var/run/reboot-required` exists** is written too: it costs nothing, and a restart waiting belongs on the security page.
- **The file is written whole** (a new file in the same folder, then renamed), mode 0644, holding counts, a yes or no and the time only, never package names. If apt fails the old file stays and the run fails.
- **A count more than 3 hours old is stale**, needing a look, since the timer is hourly.
- **Fixed whys, at most 80 characters.** Logs hold counts and milliseconds only.

## Decision
With `HEALTH_KUMA=on`, the hub reads one Kuma status page, with no key, every 60 seconds at most, and shows its monitors on the health page's Kuma card, at `GET /monitors` and through `get_monitors`. With `SECURITY_UPDATES=on`, the security page shows an Updates card from the count `home-hub-updates.timer` writes every hour, also at `GET /updates` and through `get_updates`.

## Confidence and the case against
Medium-high. The Kuma reader is tested against stand-in servers built from Uptime Kuma 2.5.12's source, and the script against a stand-in apt; how both behave against the real Kuma and the real apt on the server is checked when they're switched on.

The case against:
- **A new timer running as root.** It's one more thing on the host run as root, though it only simulates: `apt-get -s` changes nothing, reads only what apt already has, and the script's only write is its own file. The run is still root, but with no capabilities: its service has an empty `CapabilityBoundingSet` and `NoNewPrivileges=yes`, `ProtectSystem=full` (`/usr`, `/boot` and `/etc` read-only), `ProtectHome=yes`, its own `/tmp` and devices (`PrivateTmp`, `PrivateDevices`), no network (`PrivateNetwork=yes`, and only `AF_UNIX` sockets), the kernel's tunables, modules, logs and control groups protected, no new namespaces, a locked personality, native system calls only with a `@system-service` filter, `Nice=10`, and a 10-minute limit (`TimeoutStartSec=10min`).
- **Kuma's status page is public to anyone who can reach `uptime.home`.** That's true already, since status pages need no login; the hub only reads what's there, so it adds no new way in. Anything Phil doesn't want on it shouldn't be on that page.
- **Monitor names go on the wall**, which anyone in the room can see, guests included. They're Phil's own words in Kuma, but a name that says too much shows on the health page. They're tidied and capped, and treated as untrusted text by Jarvis and Claude Code.
- **The count lags.** It's what apt knew at its last list refresh (about daily), plus up to an hour.
- **One more file to go quietly stale.** If the timer stops, the count stays; the stale mark after 3 hours is the only sign.

## Consequences
- The health page's Kuma card says what's up and down, and the security page says what's waiting, without new containers, packages or keys.
- Jarvis and Claude Code can answer "is anything down?" and "does the server need updating?".
- The timer has to be installed by hand on the server; until then the Updates card says the server hasn't counted its updates yet.
- Anything that would install updates, log in to Kuma or change it needs its own record.
