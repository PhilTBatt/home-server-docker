# 0105. The health page and server map read Beszel

- Date: 2026-11-29
- Status: accepted

## Context
The health page and the server map draw every container on the server, but most of them say "not checked": the hub has no Docker access, so it only knows what the server check already asks (qBittorrent, Jellyfin and a few services outside), and the health page says the CPU and heat aren't read. Beszel already watches the server at `metrics.home`. Its agent (pinned, record 0088) has Docker's socket and the host's network, and writes each running container's state and the server's CPU, memory, disk, load and temperatures to Beszel about once a minute. Beszel has read-only users. Reading Beszel's API would fill in those tiles without giving the hub anything new on the server.

## Options considered
Chosen by Phil:
- **Read Beszel's API with a read-only Beszel user**: chosen. The hub never gets Docker's socket, and no container or package is added.
- **Every new source readable by the hub, Jarvis and Claude Code**, behind its switch: chosen. `GET /containers`, the hub tool and the MCP tool `get_containers`.
- **Off by default**: chosen. With `SERVER_BESZEL` off the pages, the routes, Jarvis and the MCP server are as they were, apart from the new tool existing.
- **A Docker socket proxy** (a container that passes on only Docker's read calls): not chosen. It's a new container with Docker's socket, and a proxy's rules are one more thing to get right; Beszel's agent already has the socket and already reads the containers.
- **A file written by the chores runner** (`host/runner.sh` writing `docker ps` to a file the API reads): not chosen. It keeps the socket on the host, but it's a new job running all the time, its file goes stale silently when the runner stops, and it would read the same things Beszel already does.

Claude's picks, each easy to change:
- **The settings**: `SERVER_BESZEL` (`off` or `on`), `BESZEL_URL` (`http://beszel:8090` unless set), `BESZEL_USER` (the read-only user's email), `BESZEL_PASSWORD`, and `BESZEL_SYSTEM` (the server's name in Beszel), needed only when Beszel shares more than one system with that user.
- **The hub refuses a Beszel user whose role isn't `readonly`.** After signing in it checks the role Beszel gives back, and with any other it drops the token and says "Beszel's user for the hub must be read-only". An admin's or ordinary user's login in `api/.env` would let a break-in change Beszel; this makes that a mistake the hub won't make quietly.
- **GET only after the sign-in.** The hub never writes to Beszel.
- **Few sign-ins.** Beszel limits them, so the token is kept, the hub signs in again only after a 401 or 403 (at most once a minute), and after a failed sign-in waits 5 minutes, answering with that failure meanwhile. With Beszel's `DISABLE_PASSWORD_AUTH=true` the sign-in fails, and the why says so.
- **Reads are kept for 30 seconds**, shared by the health page, the server map, `GET /containers`, Jarvis and Claude Code. Records more than 3 minutes old are dropped and counted.
- **A stopped container is "Not running".** For one that should always be up (Caddy, the API, the media services, Kuma, Beszel and its agent, and the rest) that's a problem; for one in a compose profile (Jarvis, the voices, ears, Whisper, the wake word, the MCP server) it's off. Joined with the server check, the worse state wins.
- **The server's CPU and hottest temperature** show on the health page's vitals and as a chip on the server map. 90% CPU or more needs a look; 75°C needs a look and 85°C is a problem.
- **Fixed whys, at most 80 characters.** The email, password and token never reach a log, an error, a why, a reply or the wall. The log has counts, milliseconds and the state only.

## Decision
With `SERVER_BESZEL=on`, the hub signs in to Beszel as a read-only user, reads the server's system and its containers every 30 seconds at most, and shows them on the health page and the server map, at `GET /containers` and through `get_containers`. The hub still has no Docker access.

## Confidence and the case against
Medium-high. The reading is small and tested against stand-in servers built from Beszel v0.21.2's source; how it behaves against Beszel's real data on the server is checked when it's switched on.

The case against:
- **A Beszel password in `api/.env`.** If the API were broken into, whoever did it could read what Beszel shows: the containers, their images and the server's numbers. The role check keeps it read-only, but it's one more secret.
- **Read-only users can still make alerts in Beszel.** Beszel allows them that write, so a leaked login could add or change its own alerts (and their notifications). It can't change systems or settings. The hub itself never writes.
- **The health page now leans on Beszel being up.** With Beszel down, the tiles fall back to what the server check knows and the page says Beszel couldn't be read.
- **Stopped containers are known only by being absent.** Beszel's agent lists running containers only, and Beszel deletes a container's record 10 minutes after its last update. A container that's missing could be stopped, renamed, or simply not reported yet; the page can't say which, and says "Not running".
- **States are up to a minute old**, since the agent writes about once a minute, plus the 30 seconds kept.
- **An expired token looks like an empty answer.** Beszel is built on PocketBase, which answers an expired or unknown token as a guest rather than refusing it, so the hub treats an empty system list as a reason to sign in again (at most once a minute, then 5 minutes' wait if a fresh sign-in still sees nothing). This comes from how PocketBase behaves, not from Beszel's own source, and wasn't checked against a real Beszel.
- **The heat and CPU lines are guesses.** 85°C or more counts as a problem and 75°C or more, or CPU at 90% or more, as something to look at, and both count in the headline. They're picked for a laptop, not taken from Beszel.

## Consequences
- The health page and the server map show every container's state, and the server's CPU and heat, without Docker access.
- Jarvis and Claude Code can answer "is Sonarr running?" and "how hot is the server?".
- Anything that would write to Beszel, or a second source of container states, needs its own record.
- The health page's tile lines are cut at 40 characters with the switch off too, the wall's own limit, which a longer server check line used to break.
- A new service in `docker-compose.yaml` needs its `container` kind on the server map (`always` or `sometimes`), or a stopped one won't be noticed.
