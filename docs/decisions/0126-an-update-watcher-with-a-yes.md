# 0126. An update watcher, with a yes

- Date: 2026-11-29
- Status: accepted; since patch 200 every watched image is pinned by digest, and the hub refuses to update a pinned one, saying how to move the pin, while the watch still tells the phone when a newer build is out (record 0194)

## Context
Nine of the server's containers run from `:latest` images (adguard, homepage, jellyfin, qbittorrent, prowlarr, sonarr, radarr, byparr, seerr), so they only change when someone pulls and recreates them, and Phil doesn't hear when a newer one is out. He asked for a daily check that tells him, links the release notes, and updates one container only after his yes. Two parts of that are security-sensitive: the hub reads two registries on the internet, a new outside connection, and updating a container needs Docker, which only the runner has (record 0073), and the runner's `docker` group makes it as powerful as root.

## Options considered
Where the running digest comes from (the hub has no Docker access, and must not get it):
- **Docker's socket, or a socket proxy, in the API**: not chosen. That's root for anything that reaches the API.
- **Beszel's container list** (record 0105): not chosen. It gives the image's name, not its digest.
- **A new runner job, `image-digests`**: chosen. It runs `docker compose ps -q`, `docker inspect` and `docker image inspect` for each service on its own fixed list, and writes `chores/results/image-digests.json` (each service's `sha256:` digest from its own repository's line, or null when it isn't running, and the time), which the API reads through its read-only mount, strictly (8 KB at most, only listed services, only `sha256:` and 64 hex). It only reads.

How the hub learns the latest digest:
- **Pull the images and compare**: not chosen. A daily pull of every image is gigabytes, counts against Docker Hub's pull limit, and leaves a newer image waiting to be picked up by any `docker compose up`.
- **A token-less HEAD of the manifest**: not possible. Both registries answer 401 without a token, even for public images (Docker Hub's own rate-limit check fetches an anonymous token from `auth.docker.io` first; GitHub's registry hands one out at `ghcr.io/token`).
- **An anonymous pull token for that one repository, then a HEAD of `/v2/<repo>/manifests/latest`, reading `Docker-Content-Digest`**: chosen. No account or secret, nothing downloaded, and Docker's docs say a HEAD doesn't count against the pull limit (100 per 6 hours for anonymous users). The hosts are fixed in `registry.ts` (`auth.docker.io`, `registry-1.docker.io`, `ghcr.io`), never taken from the registry's `WWW-Authenticate` challenge, so a reply can't send the hub somewhere else; redirects are never followed, and errors are fixed words. `lscr.io` is LinuxServer's redirector to `ghcr.io` (their FAQ), so their four images are asked of `ghcr.io/linuxserver/<name>`. The Accept header asks for the multi-arch index first, which is what `docker pull` records in `RepoDigests`.

Updating:
- **Anything on request, or `docker compose pull` for all**: not chosen.
- **`update-<service>`, a runner job for one service on the runner's own fixed list**: chosen. It pulls that service's image and recreates only it (`docker compose pull <service>`, then `up -d --no-deps --wait <service>`, 20 minutes in all), then writes the digests again. The service in the commands is the runner's own copy of the name from its list, never the request's text. The runner refuses it, and `image-digests`, unless `api/.env` says exactly `CHORES=on` and `UPDATE_WATCH=on`, as the switch chores do (record 0097), and `docker compose config --format json api` gives the API exactly `on` for both (only those two keys are read, and the config is never printed), so the runner and the API can't read `api/.env` differently, since the API container can write the requests folder. `POST /chores/<job>` and `run_chore` never take either job: only `POST /image-updates/<service>/update` does, and only for a service the last check found a newer image for. A failed pull leaves the container alone.
- **Pinned images**: never on the list. `host/image-watch.test.sh` fails unless the runner's list and the API's are exactly the compose files' `:latest` images, apart from Beszel's hub: its version has to match its agent's, which is pinned by digest (record 0088), so it's updated by hand with the agent, never alone.

The yes:
- The phone page's Server tab shows a Container updates card (only while `UPDATE_WATCH` is on), with each newer one's release notes and an Update button that asks `confirm()` first.
- Jarvis's `update_container` is in `hubActionTools`, so `needsHubYes` always asks, naming the one container and saying it restarts; Claude Code asks for MCP actions. A yes is one container: there is no "update all".

Telling Phil: one phone message per check that finds something new, naming only the containers (fixed compose names), through `sendToNtfy`, so bedtime and batching hold it like any other; each newer digest is told once, kept in `api/data/image-updates.json` (mode 600, with the last check's time and latest digests), so a restart doesn't repeat it.

## Decision
With `UPDATE_WATCH=on` (off by default, needs `CHORES=on`), the API checks once a day (2 minutes after it first starts, then 24 hours after each check, half an hour after a failed one): it asks the runner for `image-digests`, asks the registries for the latest tag's digest of each watched image, and tells the phone once about each newer one. `GET /image-updates` (the hub's token, never the wall's), `get_image_updates` (MCP and Jarvis) read it; an update is one container, after a yes, through `update-<service>`.

## Confidence and the case against
High that nothing changes with it off (no route but a 404, no timer, no outside call, and the runner refuses both jobs) and that nothing from a request reaches a shell. Medium on the registries' token endpoints, which were checked against Docker's docs and the distribution spec but couldn't be tried from here.

The case against: a `:latest` image can change for the worse, and a yes on the phone is quick; the release notes link is there, but nothing makes Phil read it, and there's no rollback (the old image stays on the server untagged until it's pruned, so going back is by hand). Pinning every image by digest and updating with Dependabot-style pull requests would be safer and reviewable, at the cost of nine more things to bump by hand. And the registry checks tell Docker Hub and GitHub, once a day, which nine images this address runs.

## Consequences
The runner's list grows by two job kinds, each fixed; a new watched image needs the runner's list, `watchedImages` in `api/src/modules/imagewatch/images.ts`, the MCP's and Jarvis's `imageServices` and the hub card's list changed together, which the shell test checks for the runner and the API. The installed runner has to be updated (`sudo install host/runner.sh /usr/local/bin/home-hub-runner`) before either job works. A new registry, or reading tags other than `latest`, needs its own decision.
