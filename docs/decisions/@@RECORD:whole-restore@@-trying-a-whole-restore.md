# @@RECORD:whole-restore@@. Trying a whole restore, and setting up a new machine

- Date: 2026-12-29
- Status: accepted

## Context
The monthly drill (record 0120) proves one file comes back. Nothing had tried a whole server. Following `docs/restore.md` on made-up data on 29 Dec 2026, every file came back and nothing started: compose refuses without the media folders and Jellyfin's graphics device, Docker makes Jellyfin's cache folder as root, a copy of AdGuard's `stats.db` or `sessions.db` cut short stops the house's DNS, and most of the hub's own commands and timers weren't in the steps.

## Options considered
- **One script with two words, run by hand as root**: chosen. `try` on the server, `set-up` on a new machine.
- **Only better written steps**: dropped. There are thirteen commands to install and it would be read on a bad day.
- **`set-up` also starts the hub**: dropped. Two hubs must never act at once, so starting it stays with the person.
- **Stopping AdGuard for the backup**: dropped. It would take the house's DNS away every night to save statistics.
- **A whole try on a timer**: left out. It needs room for a second copy of everything, on a disk that's mostly full.

## Decision
`host/restore.sh`, never installed, never on a timer, and never asked for by Jarvis, the phone or a chore. The backup also keeps `/var/lib/home-hub` with the names of the units that are on. Old backups are grouped by machine only (`--group-by host`), so ones made before that folder was added still get removed, and the drill asks for the one newest backup whatever folders older ones hold.

## Confidence and the case against
Fairly sure. It ran for real on made-up data in a container, with five of the real apps, but not on a second machine or with systemd. `try` puts a whole copy of every secret on the disk for as long as it runs, in a folder only root can open. One killed outright leaves that copy until the next try clears it.

## Consequences
- A command added to `host/hub-update.sh`'s list goes in `host/restore.sh`'s too. A test compares them.
- Grouping by machine means a backup of something else, from the same machine into the same repository, would be thinned out along with these.
