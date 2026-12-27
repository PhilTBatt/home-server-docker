# 0367. Byparr has its own Docker network, shared only with Prowlarr

- Date: 2026-12-27
- Status: accepted

## Context
Byparr opens web pages in a real browser for Prowlarr, to get past a site's "checking your browser" page. So it's the one container whose job is to run other people's code from the internet, and it has no login. It was on Compose's default network with nearly everything else, so a page that broke out of its browser could have opened a connection straight to the hub, qBittorrent, Homepage and the rest by name, past Caddy. Only Prowlarr ever asks it anything.

## Options considered
- **A network of its own, `byparr`, that Prowlarr also joins** (chosen): the same shape as Jarvis's (record 0013). Prowlarr reaches it by the same name as before, so nothing in Prowlarr changes.
- **An internal network, with no internet**: it couldn't open the pages, which is all it does. Not possible.
- **Take Byparr out**: whatever indexers need it would stop working. Not asked for.
- **A firewall rule on the server** (`DOCKER-USER`) to stop it reaching the server's published ports as well: it would close what's left. It changes the server's own firewall, so it's left as a separate decision, as in 0013.

## Decision
In `docker-compose.yaml`, `byparr` is on the `byparr` network only, and `prowlarr` is on `default` and `byparr`.

## Confidence and the case against
High that it does what it says: it was tried on a real Docker with stand-ins for the apps. Before, Byparr's container reached the hub, qBittorrent, Homepage and Sonarr by name. After, it reached none of them by name, nor qBittorrent by its address, and Prowlarr still reached Byparr. The two real images weren't run there.

The case against: it's a smaller wall than it sounds. Byparr can still reach Prowlarr, the internet, and what the server publishes to the Wi-Fi, Caddy included, the same as any phone in the house. Those have their own logins and keys.

## Consequences
- `docker compose up -d` makes Prowlarr and Byparr again, so searches stop for a few seconds, once.
- Anything else that asks Byparr directly has to join `byparr`. An Uptime Kuma monitor on `http://byparr:8191` stops working; the hub sees whether the container is running on its own.
- `host/ports.test.sh` fails if anything else joins that network, or Byparr joins another.
