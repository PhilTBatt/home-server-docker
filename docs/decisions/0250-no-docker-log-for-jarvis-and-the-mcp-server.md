# 0250. No Docker log for Jarvis and the MCP server

- Date: 2026-12-14
- Status: proposed

## Context
Docker's default log driver keeps a copy on disk of everything a container prints. Two of the hub's containers print things that shouldn't be kept that way:

- **Jarvis** runs with a terminal, under `docker compose run --rm` inside `tmux`. With a terminal, what the container prints is his whole window: what he heard, and what he answered. Docker keeps that until the container is removed, which with Jarvis always on (record 0079) can be days.
- **The MCP server** is started for each Claude Code session by `bash host/hub-mcp.sh`. What it prints is the hub's tools' replies to Claude Code.

Everything else the hub does with spoken words follows one rule: logs hold numbers, ids and short names. Docker's own log was the place that rule didn't reach.

What I read: `docker-compose.yaml` had no `logging:` anywhere, so every service used the engine's default (`host/daemon.json` sets it to `local`). `host/explain.sh` counts error lines with `docker compose logs`, which leaves out containers started with `docker compose run`, so it never read Jarvis's window. Nothing else in the repo reads either container's Docker log. I couldn't run a Docker engine here; `docker compose config` on a copy of the file (with empty stand-ins for the `.env` files) reads the two services back with `logging: driver: none`.

## Options considered
- **Leave it:** not chosen. The copy is readable only by root and by anyone in the `docker` group, and nothing uses it; but it's a record of what was said in the room that nobody chose to keep.
- **A smaller size limit for these two services:** not chosen. It still keeps the latest words, only fewer of them.
- **`driver: none` in the engine's settings (`host/daemon.json`):** not chosen. It would switch off every container's log, and `docker compose logs api`, which README leans on throughout, would be empty.
- **`driver: none` on the `jarvis` and `mcp` services only:** chosen. Two lines each, nothing else changes.
- **The same on `whisper` and `ears`:** not done here. Their logs hold counts and times, never words, and their sections say so; `docker compose logs ears` is used to see what ears did.

## Decision
The `jarvis` and `mcp` services in `docker-compose.yaml` each have `logging:` with `driver: none`. Two host tests hold the lines in place.

## Confidence and the case against
High that the lines do what Docker's documentation says (no log is kept, and `docker logs` gives none: an error saying the driver can't be read, or nothing, depending on Docker's version; counting what it prints with its errors thrown away gives 0 either way), and that a window or a pipe attached to the container still gets everything, since attaching doesn't go through the log driver. Not seen running: there is no Docker engine where this was built, so the steps file has a count-only check for the server.

The strongest case against: when Jarvis stops with an error and his `tmux` session has gone, `docker logs` on his container was one more place to look, and now it has nothing. His container is removed when he stops (`--rm`), so that place was already gone in nearly every case; his `tmux` scrollback is where to look, while the session lasts.

## Consequences
- `docker logs` on Jarvis's container and the MCP server's gives no log (an error or nothing, depending on Docker's version), on purpose.
- `home-hub-jarvis attach`, his `tmux` scrollback, his own logs in `jarvis/data/` and `docker compose logs` for every other service are as before.
- There's no switch: it's a compose-file change, undone by taking the two lines out of each service. It takes effect the next time each container starts.
- A new service that prints words needs the same two lines; nothing checks that for services that don't exist yet.
