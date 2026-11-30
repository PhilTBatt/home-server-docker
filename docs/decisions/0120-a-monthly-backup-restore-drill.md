# 0120. A monthly backup restore drill

- Date: 2026-11-29
- Status: accepted

## Context
The nightly backup (`host/backup.sh`) says whether restic finished, but nothing checks that a file can come back. `docs/restore.md` was tested by hand once, on 15 Nov 2026. A backup that can't be restored is found out on the worst day. The drill has to run as root, since it reads the backup's password file and restores files that keep their owners, so it is security-sensitive: a root job on a clock that handles every backed-up secret.

## Options considered
Chosen by Phil (ideas doc 74, queue item 77):
- **A drill on the 1st of the month at 05:00**: chosen. After that night's 03:30 backup, outside the night's other timers.
- **One random file from the latest snapshot, into a private scratch folder, compared by SHA-256, then deleted**: chosen. Reported as pass or fail and a size in bytes, never a file name.
- **Root, with the backup's password file, as a systemd service and timer in `host/`**: chosen.
- **A failure goes to the phone, and the result shows on the security page through a status file**: chosen.
- **`BACKUP_DRILL=off|on` on the API side**: chosen. The timer itself is switched by enabling it, like the backup's.

Claude's picks, each easy to change:
- **Only files unchanged since the backup are tried** (same size and time on the server as in the snapshot), up to 20 at random. Otherwise a database written since 03:30 would fail the compare though the backup is fine. With none unchanged, the drill fails at "pick", since nothing was proved.
- **One snapshot ID for the whole drill**: `restic snapshots --latest 1 --json` with this host and the backup's four paths, then `ls` and `restore` by that ID, rather than `latest` twice, which could read two different backups if one finished in between, or a backup from another machine into the same repository. Anything but exactly one full ID fails at "list". Every call has `--retry-lock 30m` (restic 0.16.0 or newer; the steps check `restic version`), so a backup or prune still holding the lock delays the drill rather than failing it.
- **`restic restore --include` over `restic dump`**: `restore` is the command a real restore uses, so the drill tests that path. `--include` takes patterns, so only names with no `*`, `?`, `[`, `]` or `\` and plain ASCII are picked.
- **Secret-looking files are never picked**, by a fixed list of patterns: names starting `.env`, names with `token`, `password` or `secret` in them, `.pem` and `.key` files, anything in `.claude/`, `.claude.json`, and anything under `/etc/home-hub/`. The picked path shows in the list of running programs as `restic restore --include <path>` and its copy sits in the scratch folder for a moment, so a pick that could be a secret would put the secret's path on show and a copy of it on disk. The drill still proves the repository opens and decrypts, since every file is encrypted the same way; it just never proves those files in particular. A secret named some other way can still be picked: the list is a net, not a guarantee.
- **The scratch folder is `mktemp -d` in `/var/tmp` with `PrivateTmp=yes`**, so it is mode 700 and visible to no other process, rather than under `/var/lib/home-hub`, which the API's container mounts. Files are capped at 256 MB so a drill can't fill the disk.
- **A locked-down service**: `ProtectSystem=strict` with only `/var/lib/home-hub` and `/root/.cache/restic` writable, `ProtectHome=read-only`, `PrivateDevices`, the kernel and control-group protections, `RestrictSUIDSGID`, `LockPersonality`, `UMask=0077`, and a bounding set of `CAP_DAC_READ_SEARCH CAP_DAC_OVERRIDE CAP_CHOWN CAP_FOWNER`, so a root job holding every backed-up secret can write almost nowhere. The cost: files inside set-group-ID folders are never picked (their folder's mode can't be restored), and a repository in a folder on the server needs its own `ReadWritePaths=` for restic's lock files, added by Phil with `systemctl edit`.
- **restic's own messages go to `/dev/null`**: they can name the file. The journal and the result file hold fixed step words and numbers only.
- **The failure reaches the phone through the API's alerts** (a `backup-drill-failed` problem), not by the script posting to ntfy itself, so the script needs no topic and bedtime holds it like any alert that isn't urgent.
- **Stale after 35 days**: shown as needing a look on the card, but not an alert.
- **A row in the existing backups card**, not a new card, so the page's layout and the hub's validator are unchanged.

## Decision
A root systemd timer restores one random unchanged file that isn't secret-looking from the newest backup each month into a private folder, compares it by SHA-256, deletes it and writes pass or fail, a byte count and a step word to `/var/lib/home-hub/backup-drill.json`. Behind `BACKUP_DRILL`, the API shows it on the security page, at `GET /backup-drill` and through `get_backup_drill`, and a failure is an alert.

## Confidence and the case against
Fairly sure. One file a month proves the repository opens, the password works, the newest snapshot lists and restic can restore and decrypt data. It doesn't prove every file, or that a whole-server restore works, and a random pick can land on the same small config files most months. A full `restic check --read-data` would prove more, but it reads the whole repository and takes far longer. A stopped timer only shows on the card, not on the phone: a dead drill is quiet until Phil looks. Making staleness an alert would be a one-line change.

## Consequences
- A root job now restores one backed-up file once a month, never a secret-looking one. The copy lives only in the service's private `/var/tmp`, for the seconds until the compare is done, and is deleted, and systemd removes the private folder when the service stops even if the script is killed.
- The drill reads the live files to compare them, but never writes to them, to the repository, or anywhere outside its scratch folder and its result file. A drill that restores over a live file, or runs `restic check`, `forget` or `prune`, needs its own decision.
- The API gets no new access: it reads one more small file through its existing read-only mount.
