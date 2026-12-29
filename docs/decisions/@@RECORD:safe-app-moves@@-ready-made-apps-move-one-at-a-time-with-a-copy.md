# @@RECORD:safe-app-moves@@. Ready-made apps move one at a time, with a copy, and are held at the version their data belongs to

- Date: 2026-12-29
- Status: accepted (Phil asked for the copy first, one at a time, Seerr first and Jellyfin last, and for an undo that never starts an old app on newer data)

## Context
The eleven ready-made apps were fixed to builds from summer 2026 (record 0194). Changing their digests and running `docker compose up -d` restarts them all at once, with no copy of their data. Several rewrite it the first time a newer version starts: Radarr's database goes from 242 to 243 and AdGuard's settings file from 34 to 35, and AdGuard's old version won't start on the new file. `host/patches.sh undo` puts the old `docker-compose.yaml` and the old `host/hub-update.sh` back and runs `docker compose up -d`, which would start exactly that.

## Options considered
- **A file that holds each app at the version its data belongs to, and a step that moves them one at a time**: chosen. `docker-compose.override.yaml` is read by every plain `docker compose` command, so it holds whichever script runs, the ones from before this patch included. `docker-compose.yaml` says what's wanted, the override says what's safe, and `host/hub-apps.sh` is the only thing that closes the gap.
- **Teach `host/patches.sh undo` about it**: not chosen. It would refuse or carry on, but anything else that runs `docker compose up -d` would still do the damage.
- **Have `undo` put the old data back too**: not chosen. It would throw away what the apps had saved since, without being asked. `bash host/hub-apps.sh back <app>` does it, one app at a time, after a question.
- **A tag for each version instead of `latest`**: not chosen here. The update watch, the runner and their tests go by `latest`. README's table names the versions.
- **Snapshots, or a copy made while the app runs**: not chosen. The disk is plain ext4, and a database copied while it's written to may not be whole.

## Decision
`host/hub-update.sh` holds the apps before it starts anything, and moves them last. Each is stopped, copied to `app-copies/`, checked file by file, started on the new version, and judged by the hub's own calls (`api/src/check-apps.ts`). One that isn't right goes back with its copy, and the ones after it wait.

## Confidence and the case against
Confident about the step: it was run on the real old and new builds of eight of them, with made-up data, and cut off, crashed and starved of disk on purpose. The case against: there are now two files that say which version an app is on, and the one git doesn't have wins. Somebody reading `docker-compose.yaml` can be wrong about what's running, and deleting the override by hand would start whatever `docker-compose.yaml` says. `bash host/hub-apps.sh` shows both. The other cost is disk: the copies stay until Phil deletes them.

## Consequences
- An undo leaves the apps on the versions they've moved to.
- A failed app doesn't fail the batch.
- The copies are made by a throwaway container that's root, because AdGuard's and Caddy's files belong to root. It has no network, four of Linux's powers, and the image the API is built on.
- A power cut in the moment a copy is being put back leaves that one app off until the next run.
