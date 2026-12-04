# 0135. Every device, tracked

- Date: 2026-11-29
- Status: accepted; since patch 185 named devices are kept first, a look adds at most 16 new devices, and a flood sends one alert a day (the 30 Nov security review, LAN-1)

## Context
Phil asked for the hub to keep a record of every device on the home network: when each was first and last seen, whether it's here now, a new device buzzing his phone, and his own names for them. The network page (record 0101) can't do it: AdGuard only sees devices that use it for DNS, and most devices at home ask the router instead. Seeing them all needs something that looks at the home network itself. The API runs in a container on Docker's own network, where the home network's neighbour table can't be seen.

## Options considered
Where the looking happens (Phil chose C, 29 Nov):
- **A. The API on host networking**: ruled out. The whole API, which every device on the LAN and tailnet can reach, would sit on the server's own network.
- **B. A small separate container on host networking that only scouts**: not chosen. It can be locked down tightly, but it's a new container, and a container with host networking.
- **C. A script on the server, run by a systemd timer as Phil's user, writing a file into a folder the API already mounts read-only**: chosen. No new container, and no container gets host networking.

How the script is written:
- **Node, as the contract said ("the Node that Jarvis uses")**: not chosen. Node isn't installed on the server: Jarvis's Node is the `node:26-alpine` image, and running it so it can see the home network means a container on host networking, which C rules out. Installing Node on the server would be a new package.
- **Bash, with `ip` and `ping`, both already on Ubuntu Server**: chosen. The script only gathers what it saw and writes it down; the tracking, names and alerts are in the API, in TypeScript, with its tests.

What it reads (Phil: neighbour table, AdGuard and Tailscale; ping sweep as an option):
- **The neighbour table** (`ip -4 neigh show dev <home interface>`): read by any user, no sudo.
- **AdGuard and Tailscale in the scout**: not chosen. Their passwords and credential would have to be readable by the script as well as the API. The API already reads both for the network page (patch 54), so it joins their names to the scout's devices by address when it builds the page.
- **A ping sweep, behind `DEVICES_PING`, off by default**: one ping per address of the home /24 per run, 16 at a time with a second's pause between each 16. The scout's `ping` never has special rights (the unit's `NoNewPrivileges` stops Ubuntu 24.04's `cap_net_raw=ep` file capability taking effect; its bounding set keeps `CAP_NET_RAW` only so that `ping` can start at all), so it can ping only when `net.ipv4.ping_group_range` covers Phil's groups. Ubuntu 24.04 leaves it at `1 0`; newer releases' `linux-sysctl-defaults` set it to every group. Phil can widen it to his own group only. The script checks the range and says so if it can't, and a ping that can't run (exit 2) fails the sweep as `ping-failed` rather than reading as nobody answering.
- **An ARP sweep**: not done. It needs root.

Claude's picks, each easy to change:
- **Every 5 minutes**, 2 minutes after boot; the API looks at the file once a minute.
- **Here now** means a reachable neighbour entry or an answered ping. Stale and delay entries don't count, since the kernel keeps them after a device leaves; without the ping sweep, quiet devices show as away.
- **The file's shape**: one part per probe, each with its own time and `ok`, put together in one file, so the explorer (patch 100) adds its mDNS and SSDP parts to the same script without changing what's there.
- **Devices are known by MAC address**, with a random id of the hub's own for naming, so the id says nothing about the address. At most 300 kept; 14 days of hours seen.
- **New devices**: one ntfy message a look, with no name or address in it, never on the first look. Not urgent, so bedtime holds it.
- **Guest mode** (Phil: the page shows in guest mode): names, kinds and here-now only, in `GET /devices`, the wall's page and the tools. Names from AdGuard or Tailscale are often the ones devices give themselves, which often hold their MAC or IP address (`Chromecast-AABBCC001122`, `printer-10-0-0-71`), so in guest mode MAC-like, Cisco-dotted, 12-or-more-hex and IPv4-like text and a trailing run of 6 or more hex digits holding a digit is taken out of them first (matched after NFKC, with combining marks and Cc/Cf characters ignored, any script's digits, Cyrillic and Greek hex look-alikes folded, and parts split by any 1 to 3 non-alphanumerics, the same each time when they hold a space) (a name left empty is "Unnamed device"); Phil's own names are shown as he wrote them. The page isn't on `WALL_PRIVATE_PAGES` unless Phil puts it there.

## Decision
With `DEVICES=on`, a script on the server (`host/devices-scout.sh`, run by `home-hub-scout@<user>.timer` as Phil's user) writes what the server's neighbour table and an optional ping sweep saw to `/var/lib/home-hub/scout/scout.json`, and the API keeps first seen, last seen and hours seen for each device, buzzes the phone for a new one, and shows them on the wall, the phone page, `GET /devices` and `get_devices`.

## Confidence and the case against
Medium. The script is tested with a pretend `ip` and `ping`, and the API against made-up files; neither has run on the server yet, so the neighbour table's real entries and the ping range are checked when it's switched on.

The case against:
- **It runs as Phil's user, with everything that user can reach.** Phil's user is in the `docker` group, which is as powerful as root. A fault in the script, or a change to it, runs with that. Option B could be locked down further. The script runs no command from its input, the unit grants no capability (its bounding set keeps only `CAP_NET_RAW`, which `NoNewPrivileges` stops `ping` gaining), makes the system read-only except the scout's folder, gives it an empty home with only `~/docker/api/.env` bound in read-only, hides the Docker socket and other users' processes, allows no Unix sockets, and allows only private, link-local and multicast addresses, but the user itself stays powerful.
- **The files hold addresses.** The scout's file and the API's own file hold every device's MAC and IP address, and the names file what Phil calls them. They stay on the server, mode 600, out of the repo, the logs and ntfy; guests never get them; but anyone who reads the server's disk can see which devices are home and when.
- **It's one more thing outside the compose file**: a script and two units to install and keep up to date, which `hub-update.sh` offers when they change.
- **A ping sweep is noise on the network.** It's gentle (at most 16 pings, then a 1 second pause, so about 8 a second for half a minute, once every 5 minutes) and off by default, but some devices or routers log it.
- **Made-up MAC addresses.** Phones that change theirs show up as new devices again, and buzz again.
- **Location-like data.** When Phil's phone is here is now kept for 14 days. That's the point of it, and it stays on the server.

## Consequences
- The hub knows what's on the home network and when, and Phil can name things; the Xbox being on can come from here with no account (patch 103).
- The explorer (patch 100) adds its questions to the same scout and file; each new kind of probe needs its own decision.
- Changing the script or its units means installing them again by hand, as for the backup.
- Anything that logs in to a device, checks its ports or sends it a command needs its own record.
