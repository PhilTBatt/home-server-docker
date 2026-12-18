# 0262. Jarvis can't swap his own settings file

- Date: 2026-12-18
- Status: proposed

## Context
Jarvis's container mounts the whole of `jarvis/` so he can build himself and keep his data, and his settings file, `jarvis/.env`, sits in that folder. The 15 Dec review showed, with the real compose command, that a taken-over Jarvis could replace the file with a link to `../api/.env`, and compose would then hand him every one of the hub's secrets at his next start. Nothing reaches this today: he'd have to be taken over first, and no way to do that was found.

## Options considered
- **Mount the file over itself, read-only, and refuse a link**: chosen. Compose binds `./jarvis/.env` onto `/app/.env` read-only, on top of the folder's own mount. Inside the container the file is a mount point, so it can't be written, deleted or renamed, which is what a swap needs. `host/jarvis.sh` also stops before Docker is asked for anything if `jarvis/.env`, `api/.env` or `ears/.env` is a link, which covers a link made before this went in. The file stays where every note, script and message already says it is.
- **Move the file out of `jarvis/`** (the queue's pick, as written): not built. It closes the same hole, but `jarvis/.env` is named 237 times in 72 files, across the README, the notes, the scripts' messages and Jarvis's own lines, and Phil's real file would have to be moved by a script with no terminal to ask from. The risk of a missed name leaving him unable to start seemed worse than the hole.
- **Only refuse a link in `jarvis.sh`**: not enough alone. It's a check at one door, and anything else that reads the file (compose itself, another script) would still follow a link.
- **Mount `jarvis/` read-only**: not chosen. He compiles into `jarvis/dist` and keeps `jarvis/data` there, and his packages are installed there.

## Decision
The settings file is mounted read-only over itself in the `jarvis` service, with `create_host_path: false` so a missing file is an error rather than a new folder, and `jarvis.sh` refuses to start with a settings file that's a link.

## Confidence and the case against
Fairly confident in the mechanism: a file that is a mount point can't be unlinked or renamed from inside the same container (the kernel answers "busy"), and that's ordinary Linux behaviour rather than anything Docker adds. It hasn't been tried on the real server, only read and tested with a stand-in for Docker. The case against: this isn't what was asked for word for word, and a move would be simpler to explain. A file bind mount also follows the file it was given at start, so if an editor replaces `jarvis/.env` rather than writing into it, the running container keeps the old one until restart; nothing in the container reads it, so that changes nothing today.

## Consequences
A taken-over Jarvis can still change his own code and data, as before, but not what compose reads for him. If the file is missing, compose now says so instead of starting him. Moving the file out later is still open, and would replace this record.
