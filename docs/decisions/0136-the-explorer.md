# 0136. The explorer: "what's out there?"

- Date: 2026-11-29
- Status: accepted

## Context
Phil wants to "explore stuff and send out like signals and then we can see what we can interact with and use". The device scout (record 0135) knows which devices are on the home network, but not what they offer. Devices on a home network already answer two standard questions: an mDNS (Bonjour, RFC 6762 and DNS-SD, RFC 6763) question for the services they run, and an SSDP (UPnP) search. Asking both, and listing what answered, shows what the hub could later use: things to cast to, speakers, printers, Spotify Connect, media players, TV launchers and the Xbox.

## Decision
- Two new probes in the scout, `mdns` and `ssdp`, behind `EXPLORER` (off by default, needs `DEVICES`). Each runs at most once an hour (its `every` in the scout's `probes` list), and `home-hub-scout --only mdns` (or `ssdp`) runs one now, by hand.
- The asking is done by a small helper in python3 with only the standard library (`host/explorer.py`, installed as `/usr/local/bin/home-hub-explorer`), called by the bash scout as `python3 -I`. It sends, from an ordinary port on the server's home address only:
  - one mDNS query to 224.0.0.251:5353 for `_services._dns-sd._udp.local` (PTR, query id 0, the unicast-response bit set), then one PTR query for each service type that came back, 8 types to a packet, at most 40 types. Because it doesn't send from port 5353, responders answer it by unicast (RFC 6762 sections 5.1 and 6.7);
  - one SSDP `M-SEARCH` to 239.255.255.250:1900 for `ssdp:all`, with `MX: 2` and the `CPFN.UPNP.ORG: home-hub` line UPnP Device Architecture 2.0 requires, sent twice half a second apart (UDA asks control points to send each search more than once, since UDP can lose one).
  It sends nothing else: no SRV, TXT or address questions, no second search, no fetch of a device's description (`LOCATION`), no connection to any port a device names.
- The DNS message reader is hand-written (no package): RFC 1035 names with compression (pointers only backwards into the packet, at most 32 jumps, no loops, 255 bytes a name, 63 a label, the two reserved label types refused), the header's counts capped at 200 records, PTR, SRV, TXT, A and AAAA read, anything else skipped, and every length checked against the packet. A record with TTL 0 (a goodbye) is ignored.
- Bounds: 2 seconds for the browse answers, 3 for the type answers, 3 more for SSDP after the half second between its two searches; at most 400 packets read, each at most 9,000 bytes (RFC 6762's limit); answers only from the home /24 and never from the server itself; at most 64 devices, 24 services each and 16 SSDP types each; text cut to 64 characters with every control and format character (Unicode Cc and Cf, plus line and paragraph separators) removed, by the helper and again by the API; only six TXT keys kept (`md`, `fn`, `ty`, `am`, `model`, `product`) and never `id`-like ones; SSDP's `uuid:` types, `USN` and `LOCATION` never kept. The part is at most 96 KB (mDNS) or 48 KB (SSDP), so the whole scout file stays under the API's 256 KB. The scout gives the helper 20 seconds (`timeout`), takes at most 128 KB of what it prints, and turns anything but a fixed word into `explorer-failed`.
- The API (`api/src/modules/explorer/`) reads both parts strictly again, joins each answer to the device tracker's names by address, and gives each device its uses and a short "could use" note. `GET /explorer`, the wall's "What's out there?" page, the hub app's card on the Server tab, Jarvis (hub tool `get_explorer`) and Claude Code (MCP `get_explorer`) read it.
- "On request": the dev chores runner (record 0073) only runs jobs from its fixed list, and none of them runs the scout. Adding one would run the scout outside its sandboxed unit, as a user in the `docker` group, which needs its own decision. So it isn't added: the explorer asks on its hourly timer, and every reader shows when it last looked. "Jarvis, what's out there?" reads the last report.

## Read-only by design
The explorer only asks the questions devices on a home network answer anyway. It never logs in, sends commands, changes a device, checks ports or reaches the internet (the scout's unit allows only private, link-local and multicast addresses). Using any device it finds comes later, one device at a time, each as its own patch with Phil's yes.

## Security and privacy
- It's a new kind of probe, from the scout running as Phil's user (record 0135's unit, unchanged: no capabilities, read-only system and home, only `/var/lib/home-hub/scout` writable).
- The parts hold device addresses, the names devices give themselves and models; they stay on the server (mode 600). Logs and the scout's journal line hold counts only, never an address or a name.
- In guest mode the page, `GET /explorer` and the tools carry names and uses only, never an address (Phil: the report shows in guest mode). Devices often put their MAC or IP address in their own names (`Chromecast-AABBCC001122`, `printer-10-0-0-71`), so in guest mode the API also takes MAC-like, 12-or-more-hex and IPv4-like text out of every name, detail and server line, and leaves out a service whose type holds one (and a device left with none, counted in `more`).
- Names, models and server lines come from the devices themselves: untrusted text, tidied and capped, and the tools say so.

## Consequences
- python3 must be on the server (Ubuntu Server ships it); without it, or without the helper installed, each part says why and the rest of the scout carries on.
- A device that only answers mDNS on IPv6, only multicasts its answers, or sleeps through the hour isn't heard. Some answers carry more than the hub keeps, marked as cut.
- Port checks stay out, as Phil chose; adding them would need their own decision.
