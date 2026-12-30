# 0382. The containers give up what they don't use

- Date: 2026-12-28
- Status: proposed

## Context
Docker gives every container 14 of Linux's special powers (changing who owns a file, sending made-up network packets and so on), lets a program inside gain more, and lets it write over the image's own files. Ears, the designer, the evolver and Claude's page gave all of that up when they were built. The hub, the MCP server and Jarvis, which read far more from outside, hadn't. They run as the ordinary user `node`, so they hold no powers while all is well: what's being taken away is what somebody who had got into one could have used to get further.

## Options considered
- **The hub and the MCP server: every power dropped, no way to gain one, and a read-only filesystem, with no memory folder** (chosen). Neither writes anywhere but its mounted folders. Shown by running the real code locked: nearly every switch on and 789 of the hub's addresses called, and all 217 of the MCP server's tools, with nothing refused.
- **Jarvis: the same, with `/tmp` and his home folder in memory** (chosen). He doesn't start without `/tmp`. Without room in his home he answers as normal, but every large answer from a tool then goes to Claude whole instead of as a short preview, which costs credit without anything looking wrong. So both have 128 MB, which is only used as it's filled, and it empties each time he starts. 150 questions took his home from 88 to 128 kB.
- **Jarvis's own folder read-only to him, with only `dist`, `dist-check` and `data` writable** (chosen). Record 0262 left the whole of `jarvis/` writable because he builds himself and keeps his data there. Those are three folders, so they're mounted by name and the rest is closed. Before, a taken-over Jarvis could have changed his own code and packages for next time, or what `docker build` makes his sound image from. His packages are installed by a container of their own (`host/hub-update.sh`), which isn't affected.
- **A Docker volume for his home instead of memory**: it can't fill at 128 MB, but one is left behind on the disk each time the power goes. Not chosen.
- **The ready-made apps: only what each image's own code or docs prove** (chosen). None of them may gain powers. Those that start as an ordinary user (Jellyfin, Byparr, Seerr, Kokoro, Whisper and openWakeWord) drop every power. AdGuard, Caddy and Beszel's page stay root but can no longer make up network packets. Dropping everything would stop AdGuard, Caddy, Homepage, Sonarr, Radarr, Prowlarr and qBittorrent from starting, and lose Uptime Kuma its name cache, so they keep the rest.
- **Docker's own setting to stop every container gaining powers** (`no-new-privileges` in `daemon.json`): one line, but it's out of sight of the compose file, covers containers nobody checked, and needs Docker restarted. Not chosen.

## Decision
Every service in `docker-compose.yaml` that isn't a ready-made app has `read_only: true`, `cap_drop: ALL` and `no-new-privileges:true`, and runs as an ordinary user. `host/fit.mjs` holds the list of ready-made apps and calls anything else without those lines wrong, so a batch that adds or loses one is refused before it goes in.

## Confidence and the case against
High for the hub, the MCP server and Jarvis: their real images were built and started on a real Docker, on a stand-in for the Node image made from Alpine's and Node's own files, since the real one couldn't be downloaded there. Jarvis held a chat, searched the brain, used the hub's tools and saved the chat, and all 52 of his engine's checks passed. The sound card, ears and a real Claude weren't tried. The ready-made images were read, not run, apart from the parts of them that decide it (`su-exec`, `sudo`, and a program marked the way AdGuard's and Caddy's are).

The case against: the gain is what an attacker can do next, not whether they get in, and code that starts to use a temporary folder now fails on the server when its tests passed. `host/hub-update.sh` notices a container that stops coming up, but not a feature that fails quietly.

## Consequences
- New code in the hub or the MCP server that writes outside its mounted folders fails with `EROFS`. Write under a mounted folder, or add a small `tmpfs` in the same patch.
- A new folder Jarvis writes in needs its own mount, and its name in `host/jarvis.sh`, which makes them.
- Uptime Kuma kept the power its ping monitors use at first. Since the security check of 29 December it gives that up too: with it, somebody who had got into Kuma could have answered for the hub on Docker's shared network and read what Caddy and the hub say to each other. Its `command` takes the mark off its `ping` program, which then works without the power (tried on the pinned image). Beszel's agent stays as it was (record 0088).
