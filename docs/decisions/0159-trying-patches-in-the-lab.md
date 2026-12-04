# 0159. Trying a batch of patches in the lab, refusing anywhere else

- Date: 2026-11-30
- Status: accepted; since patch 194 it refuses unless the lab is walled off and has no way to write to GitHub (record 0192)

## Context
Phil wants each batch of patches tried on real hardware before the server gets them (ideas doc item 131): a fresh clone at the right commit, the patches applied in order, every suite, the page rehearsals and the performance numbers, with a report in a file, so a patch's steps can say "run it in the lab first". The lab is the old laptop, made ready by record 0158 and `docs/plans/lab-plan.md`. Trying a batch runs code from the patches, including their host tests, as Phil's user with the docker group, which is root on that machine. Run anywhere but the lab, the same command could act on the real stack. This is security-sensitive.

## Options considered
Phil's decisions (answers.md item 17): the lab is kept apart by Docker networks with no way out, a firewall and its own Tailscale tag; the docker group on the lab is acceptable because it holds nothing real.

Claude's picks:
- **How it knows it's the lab: a marker file, `/etc/home-hub-lab/marker`, owned by root, that nobody else can change, saying exactly `home-hub-lab`**, plus refusals that don't trust the marker alone: never as root, never with `/etc/home-hub` (the real server's backup settings, which the lab plan wipes) or `~/docker/api/.env` present, never with `DOCKER_HOST` or `DOCKER_CONTEXT` set (docker could be another machine's), never with a container called `api`, `caddy`, `adguard`, `jellyfin` or `beszel` (the real stack names its containers; the lab file never does). The other ways: a hostname check (anyone can rename a machine, and the plan's name is made up) or a Tailscale tag check (needs Tailscale's own command and its state, and a tag can be changed in the console). The case against: a marker made on the real server by mistake would pass its own check, which is why the other refusals stand beside it.
- **A bash script on the lab, `host/lab-try.sh`, with every Node step in throwaway `node:26-alpine` containers**, the same image the steps files already use, so the lab needs no Node. The case against: bash is harder to test than TypeScript. `host/lab-try.test.sh` runs it end to end with a fake docker and a fake Chrome.
- **Installs reach npm's registry; every suite runs with `--network none`.** A fresh clone has no `node_modules`, so `npm ci` needs the registry. The tests themselves get no network, so a test can't reach anything, and network tests show as cancelled as they do in the workspace. Every container runs as the user, with every capability dropped and `no-new-privileges`.
- **Patches applied with `git apply` in number order, as Phil applies them**, each committed in the clone so the next one applies on top, stopping at the first that doesn't apply, and counting invisible characters in each. The case against: `git am` would check the patch's commit too. The other way: suites after every patch would pin a failure to one patch, but would multiply the run time; run a shorter batch to narrow one down.
- **The page rehearsal is one container from the clone**: the clone's own API in lab mode with its stand-in (`lab/api.env`, never `api/.env`), and `api/src/modules/lab/rehearse.ts` serving `hub/` with the headers read from the clone's Caddyfile, so the pages get the real security policy. It refuses unless `LAB=on` with the stand-in's address and both tokens, and refuses if the Caddyfile has no policy for the hub. The container is read-only, drops every capability, has memory-only writable folders, and sits on an internal network of its own with no port published; Chrome on the lab reaches it at a fixed address on that network, which Docker's docs say the host can reach on an internal network unless its gateway mode is `isolated` (<https://docs.docker.com/engine/network/port-publishing/>, read 30 Nov 2026). The proxy adds the lab's own token, made for that run, given to the container only through its environment. The other way was running lab mode's whole compose file (record 0158) and a browser beside it, but its network is isolated from the host on purpose, and a browser in a container is a new image.
  - The case against: a container on an internal network can still reach services on the laptop listening on that bridge's address. The firewall doesn't cover that path, and nothing on the lab should listen there.
- **No browser is installed.** Chrome for the screenshots is a new package for Phil's yes; without it the report says `no-chrome` and everything else still runs.
- **The performance kit is a slot** (`perf=` in `batch.env`, a script in `host/`), because the performance review's kit isn't in the repo yet; it runs from the clone with a time limit and its output is kept beside the report. The script measures what needs nothing new itself: each suite's seconds, each page's time, the rehearsal container's CPU and memory, and the laptop's load, free memory and swap before and after.
- **The report is files on the lab, `~/lab-reports/<time>/report.json` and `report.md`**, holding numbers, ids, patch names and page paths only (`kind: "lab-try"`, `version: 1`), for 151's mission control to read. It isn't a hub source, so there's no route, Jarvis fact or MCP tool in this patch.

## Decision
`bash host/lab-try.sh <batch folder>` runs only on a machine with the lab's marker and none of the real server's signs. It clones fresh, applies the batch in order, runs every suite with no network, the host tests, the page rehearsals in lab mode and the kit if named, and writes a report. Nothing is pushed: the clone's remote is removed and the lab has no GitHub write token.

## Confidence and the case against
Medium-high for the script's refusals, its parsing and its report (tested with fakes, and every refusal broken by hand). Medium-high for the rehearsal server: it ran here with the real API in lab mode and real Chrome, and the phone page drew the stand-in's train. Medium for the Docker parts: this workspace has no Docker daemon, so the containers, the internal network's fixed address and `docker stats` haven't run for real.

The case against:
- **The host tests run on the lab itself**, as Phil with the docker group. A bad patch can do anything to the lab. Acceptable only because the lab holds nothing real and can't reach the server or his phone (record 0158).
- **Installs reach the registry**, so a patch that adds a package pulls it onto the lab. That's the point of trying it, but it's code from outside.
- **A clean report isn't proof for the server**: the lab is another machine, with its own Docker and Node 26, and the rehearsal uses made-up data.

## Consequences
- A patch's steps can say "run it in the lab first", with a batch folder and `bash host/lab-try.sh`.
- 151 can read `~/lab-reports/*/report.json`; changing its fields needs its `version` raised.
- Changing any refusal, letting it push, giving it a token, publishing the rehearsal's port or installing a browser each needs its own decision.
