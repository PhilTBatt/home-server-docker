# 0158. Lab mode: the hub with a stand-in for everything outside it

- Date: 2026-11-30
- Status: accepted

## Context
Phil wants a safe place to test patches, skills and AI features before the server gets them, on the old laptop once the new server takes over (ideas doc items 130 to 133). The first part is lab mode: the whole hub running with made-up data and no real accounts, where nothing it does reaches a real service or a real device at home. Getting this wrong would let a test post to his phone, spend his eBay or GitHub limits, change his lights or reach the real server. It also needs a switch in the API that changes where every request goes. This is security-sensitive.

## Options considered
Chosen by Phil (answers.md item 17):
- **Docker networks with no outside access, a firewall (nftables) on the lab, and the lab's own Tailscale tag** with rules so it can't reach the real server or his phone: chosen. A separate Wi-Fi for the lab wasn't chosen.
- **The docker group on the lab**: acceptable, because the lab holds nothing real and can't reach the server.

Claude's picks, each easy to change:
- **One switch in the API that sends every request to the stand-in** (`LAB=on` with `LAB_STANDIN`, `api/src/modules/lab/fetch.ts`), instead of a lab-only address setting for each module. Each module keeps its real address and its own host check (only `raildata.org.uk` for the trains board, only `api.github.com` for catch-up, a private address for WLED), so no check is loosened; only where the request is sent changes, and the target's name goes in an `x-lab-target` header. The case against: it replaces Node's `fetch` for the whole process while it's on, which is broader than a per-module setting. With it off, `fetch` is left exactly as it was (tested).
- **`LAB_STANDIN` takes the stand-in's internal name only** (`http://lab-standin.invalid` with an optional port), and is refused unless `LAB=on`, so neither can sit in a real `api/.env` by accident. The name is a network alias on the lab's network only, and `.invalid` is reserved never to resolve, so `LAB=on` anywhere else makes every request fail rather than go somewhere. `LAB` isn't a switch chore: the runner can't flip it.
- **A stand-in built from the API's own code and image** (`lab-standin`, `api/src/modules/lab/standin.ts` and `fixtures.ts`), no new image or package. Fixtures for the trains board, Open-Meteo, Steam, GitHub's commits, eBay, ntfy and Healthchecks, each read by the module's real reader in a test; every other address gets "not in the lab yet" (a 404), so it's covered in the sense that nothing real is reached, without fake data yet. A made-up device scout file every 5 minutes.
- **Its own Compose project, not an add-on to the real one**: `compose/docker-compose.lab.yaml`, used on its own with `-f`, `name: home-hub-lab`, no container names (the real stack's `api` would clash), no published ports, one internal and isolated network, read-only filesystems with every capability dropped for the stand-in and the API, Caddy dropping all but binding its ports (the image's binary carries that capability, so dropping it would stop Caddy starting, and `host/ports.test.sh` refuses `cap_add`), every command with `-p home-hub-lab`, memory-only writable folders, and binds only to the lab's own files, the API's code, the pages, the Caddyfile and the decision records. Its settings are `lab/api.env` (made-up values in the repo) and `lab/token.env` (git-ignored), never `api/.env`. `host/lab.test.sh` checks all of that.
- **Lab mode never runs on the real server**; only `config --quiet` does. The case against: as built it's separate enough to run there. But it shares the server's Docker and memory, its safety rests on one file staying right, and 132's Jarvis will need a way out that only the lab's firewall limits.
- **No running lab container reaches the internet in 130.** Only the image build reaches Docker Hub and npm's registry, through Docker's build, as on the server. Anthropic's API comes with 132.
- **Not covered yet**: the projector (its remote doesn't use `fetch`, so lab mode keeps it off), Jarvis, ears and the MCP server.

## Decision
With `LAB=on` and `LAB_STANDIN=http://lab-standin.invalid:8080`, the API sends every request it makes to the lab's stand-in, whatever the address. Lab mode runs as its own Compose project with no way in or out, on the laptop only, kept off the home network by nftables and off the tailnet by a tag that's never a source.

## Confidence and the case against
Medium-high for the API's side: the switch, the refusals and the fixtures are tested, and the API was run in lab mode against the stand-in here (every request reached the stand-in and nothing else). Medium for the Compose file: `config --quiet` reads it, but it hasn't been brought up on Docker here (the parts most likely to need a fix on the laptop: memory-only folders with a file bound inside them, Caddy with its dropped capabilities, and the scout volume taking `/home/node`'s owner). The firewall and Tailscale rules are written from Docker's and Tailscale's docs and haven't been tried.

The case against:
- **A new module that talks over its own connection** (like the projector's remote) isn't caught by the switch. The internal network still drops it, but the API wouldn't know.
- **The docker group is root on the lab.** Anything that runs as Phil there can do anything on the lab. Acceptable only while the lab holds nothing real and can't reach the server or his phone; adding a real key to the lab breaks that.
- **The firewall can't limit the internet by name.** The laptop itself can reach any site; only its containers can't. An allow-list needs a proxy, a new container, which wasn't asked for.
- **Tailscale's default allow-all rule** makes the tag do nothing until it's replaced: the plan says so, and the policy's tests catch it.

## Consequences
- Patches, skills and AI features can be tried against the whole hub with made-up data, and a test can check from the stand-in's counts that nothing went anywhere else.
- Every new outside address a module asks reaches the stand-in in lab mode with no change; a fixture for it goes in `fixtures.ts`.
- `LAB` and `LAB_STANDIN` must never be set on the real server, and never become switch chores. Giving the lab a real key, a GitHub write token, a way to the home network or the tailnet, or running lab mode on the real server each needs its own decision.
